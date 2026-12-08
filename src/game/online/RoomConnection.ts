import { protocolVersion, reconnectMs, type ClientMessage, type Command, type Hello, type MatchSetup,
  type ServerMessage, type Snapshot } from './protocol'

interface RoomCallbacks {
  change(): void
  start(setup: MatchSetup, state: Snapshot): void
  state(state: Snapshot): void
  rejected(): void
}

export class RoomConnection {
  code = ''
  connected = false
  opponent = false
  running = false
  error = ''
  result?: Snapshot['result']
  finish?: Snapshot['finish']
  private token = ''
  private socket?: WebSocket
  private retry?: number
  private attempts = 0
  private deadline = performance.now() + 75_000
  private lastHeard = performance.now()
  private closed = false
  private sceneReady = false
  private matchPrepared = false
  private readonly heartbeat = window.setInterval(() => this.check(), 4_000)

  constructor(private readonly hello: Hello, private readonly callbacks: RoomCallbacks) {
    queueMicrotask(() => this.open())
  }

  get status(): string {
    if (this.error) return this.error
    if (this.finish === 'left') return 'Rakip odadan ayrıldı.'
    if (this.finish === 'timeout') return 'Rakibin yeniden bağlanma süresi doldu.'
    if (this.result) return 'Maç tamamlandı.'
    if (!this.connected) return this.code ? 'Bağlantı koptu. Yeniden bağlanılıyor…' : 'Oda sunucusuna bağlanılıyor…'
    if (!this.opponent) return this.matchPrepared ? 'Rakibin bağlantısı koptu. Yeniden bağlanması bekleniyor…' : 'Rakip bekleniyor. Oda kodunu paylaş.'
    return this.running ? 'Online maç' : 'İki oyuncunun vadiyi yüklemesi bekleniyor…'
  }

  private open(): void {
    if (this.closed) return
    try {
      const configured = import.meta.env.VITE_ROOM_URL?.trim()
      const url = configured ? new URL(configured) : new URL('/online', location.href)
      if (!configured) url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      if (!['ws:', 'wss:'].includes(url.protocol) || (location.protocol === 'https:' && url.protocol !== 'wss:')) {
        this.fail('Oda bağlantı adresi geçersiz. HTTPS sitelerde wss:// adresi kullanılır.')
        return
      }
      const socket = this.socket = new WebSocket(url)
      const request: Hello = this.token ? { kind: 'resume', code: this.code, token: this.token } : this.hello
      socket.onopen = () => {
        this.lastHeard = performance.now()
        this.send({ ...request, version: protocolVersion })
      }
      socket.onmessage = ({ data }) => {
        if (socket !== this.socket || this.closed) return
        this.lastHeard = performance.now()
        let message: ServerMessage
        try { message = JSON.parse(data) as ServerMessage } catch { this.fail('Oda sunucusu geçersiz bir yanıt gönderdi.'); return }
        this.receive(message)
      }
      socket.onclose = () => this.interrupted(socket)
    } catch { this.fail('Oda bağlantı adresi açılamadı.') }
  }

  private receive(message: ServerMessage): void {
    switch (message.kind) {
      case 'room':
        this.code = message.code
        this.token = message.token
        this.connected = true
        this.attempts = 0
        this.callbacks.change()
        break
      case 'presence':
        this.opponent = message.opponent
        this.running = message.running
        this.callbacks.change()
        break
      case 'start':
        this.matchPrepared = true
        this.result = message.state.result
        this.finish = message.state.finish
        this.callbacks.start(message.setup, message.state)
        if (this.sceneReady && !this.result) this.send({ kind: 'ready' })
        break
      case 'state':
        this.result = message.state.result
        this.finish = message.state.finish
        this.callbacks.state(message.state)
        break
      case 'error': this.fail(message.message); break
      case 'rejected': this.callbacks.rejected(); break
    }
  }

  ready(): void {
    this.sceneReady = true
    if (this.connected && !this.result) this.send({ kind: 'ready' })
  }

  command(command: Command): boolean {
    return this.connected && this.running && !this.result && this.send({ kind: 'command', command })
  }

  private send(message: ClientMessage): boolean {
    const socket = this.socket
    if (!socket || socket.readyState !== WebSocket.OPEN || socket.bufferedAmount > 64_000) return false
    socket.send(JSON.stringify(message))
    return true
  }

  private check(): void {
    const now = performance.now()
    if (!this.connected && now >= this.deadline) {
      this.fail(this.code ? 'Yeniden bağlanılamadı. Menüden yeni bir oda aç.' : 'Oda sunucusuna ulaşılamadı. Yeniden dene.')
    } else if (this.connected && this.socket && now - this.lastHeard > 12_000) {
      this.socket.close()
      this.interrupted(this.socket)
    } else if (this.connected) this.send({ kind: 'ping' })
  }

  private interrupted(socket: WebSocket): void {
    if (this.closed || socket !== this.socket || this.result) return
    this.socket = undefined
    if (this.connected) this.deadline = performance.now() + reconnectMs
    this.connected = false
    this.opponent = false
    this.callbacks.change()
    if (performance.now() >= this.deadline) { this.check(); return }
    this.retry = window.setTimeout(() => this.open(), Math.min(4000, 650 * 2 ** this.attempts++))
  }

  private fail(message: string): void {
    this.error = message
    this.close(false)
    this.callbacks.change()
  }

  close(leave = true): void {
    if (this.closed) return
    if (leave && this.connected) this.send({ kind: 'leave' })
    this.closed = true
    this.connected = false
    window.clearTimeout(this.retry)
    window.clearInterval(this.heartbeat)
    this.socket?.close()
    this.socket = undefined
  }
}
