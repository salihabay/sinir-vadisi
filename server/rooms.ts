import { randomBytes, randomInt } from 'node:crypto'
import type { WebSocket } from 'ws'
import type { RtsMatch } from '../src/game/simulation/RtsMatch'
import type { CivilizationId } from '../src/game/simulation/civilizations'
import type { MatchEvent, Side, Strike } from '../src/game/simulation/entities'
import { otherSide, protocolVersion, readClientMessage, reconnectMs, snapshotMs,
  type Command, type Hello, type MatchSetup, type ServerMessage, type Snapshot } from '../src/game/online/protocol'
import { applyCommand, createOnlineSimulation, forfeit, snapshot, visibleFeedback } from '../src/game/online/state'

const stepMs = 50
const sides = ['player', 'rival'] as const
const codeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const lobbyMs = 10 * 60_000
const loadingMs = 120_000
const finishedMs = 120_000

interface Seat {
  civilization: CivilizationId
  token: string
  socket?: WebSocket
  ready: boolean
  expires?: number
  commands: Command[]
  strikes: Strike[]
  events: MatchEvent[]
}

function send(socket: WebSocket | undefined, message: ServerMessage): void {
  if (!socket || socket.readyState !== socket.OPEN) return
  if (socket.bufferedAmount > 256_000) { socket.terminate(); return }
  socket.send(JSON.stringify(message))
}

class Room {
  readonly seats: Partial<Record<Side, Seat>> = {}
  readonly openedAt = Date.now()
  private setup?: Omit<MatchSetup, 'side'>
  private match?: RtsMatch
  private preparedAt = 0
  private running = false
  private nextTickAt = 0
  private tick = 0
  private finish?: Snapshot['finish']
  private finishedAt?: number

  constructor(readonly code: string) {}

  add(side: Side, civilization: CivilizationId, socket: WebSocket): void {
    this.seats[side] = { civilization, token: randomBytes(24).toString('hex'), socket,
      ready: false, commands: [], strikes: [], events: [] }
    if (side === 'rival') {
      const factions = { player: this.seats.player!.civilization, rival: civilization }
      // Extremely constrained resource layouts can fail to generate. Choose a new seed for both clients.
      for (let attempt = 0; attempt < 5; attempt++) {
        const seed = randomBytes(4).readUInt32LE()
        try {
          this.match = createOnlineSimulation(seed, factions)
          this.setup = { seed, factions }
          break
        } catch (error) {
          if (attempt === 4) throw error
        }
      }
      this.preparedAt = Date.now()
      for (const participant of sides) this.welcome(participant)
    } else this.welcome(side)
    this.presence()
  }

  resume(token: string, socket: WebSocket): Side | undefined {
    const side = sides.find((entry) => this.seats[entry]?.token === token)
    const seat = side && this.seats[side]
    if (!side || !seat || (seat.expires !== undefined && seat.expires <= Date.now())) return
    seat.socket?.close(4001, 'Replaced')
    seat.socket = socket
    seat.expires = undefined
    this.welcome(side)
    this.presence()
    return side
  }

  private welcome(side: Side): void {
    const seat = this.seats[side]!
    send(seat.socket, { kind: 'room', code: this.code, token: seat.token })
    if (this.match && this.setup) {
      send(seat.socket, { kind: 'start', setup: { ...this.setup, side },
        state: snapshot(this.match, side, this.tick, [], [], this.finish) })
    }
  }

  ready(side: Side): void {
    if (!this.match || this.finishedAt !== undefined) return
    this.seats[side]!.ready = true
    if (!this.running && sides.every((entry) => this.seats[entry]?.ready && this.seats[entry]?.socket)) {
      this.running = true
      this.nextTickAt = performance.now() + stepMs
      this.presence()
    }
  }

  enqueue(side: Side, command: Command): void {
    const seat = this.seats[side]!
    if (!this.running || this.finishedAt !== undefined || seat.commands.length >= 8) {
      send(seat.socket, { kind: 'rejected' })
      return
    }
    seat.commands.push(command)
  }

  disconnect(side: Side, socket: WebSocket, leave: boolean): void {
    const seat = this.seats[side]!
    if (seat.socket !== socket) return
    seat.socket = undefined
    seat.commands.length = 0
    seat.expires = Date.now() + (leave ? 0 : reconnectMs)
    if (leave && this.match) this.end(side, 'left')
    else this.presence()
  }

  advance(now: number, realTime: number): boolean {
    if (this.finishedAt !== undefined) return realTime - this.finishedAt < finishedMs
    const gone = sides.filter((side) => (this.seats[side]?.expires ?? Infinity) <= realTime)
    if (gone.length) {
      if (!this.match || gone.length === 2) return false
      this.end(gone[0], 'timeout')
      return true
    }
    if (!this.match) return realTime - this.openedAt < lobbyMs
    if (!this.running) {
      if (realTime - this.preparedAt < loadingMs) return true
      for (const side of sides) send(this.seats[side]?.socket, { kind: 'error', message: 'Maç zamanında yüklenemedi. Yeni bir oda aç.' })
      return false
    }
    // Bound catch-up work if the host stalls. Client input never controls the clock.
    this.nextTickAt = Math.max(this.nextTickAt, now - 4 * stepMs)
    while (now >= this.nextTickAt) {
      this.nextTickAt += stepMs
      this.tick++
      for (const side of sides) {
        const seat = this.seats[side]!
        for (const command of seat.commands.splice(0)) {
          if (!applyCommand(this.match, side, command)) send(seat.socket, { kind: 'rejected' })
        }
      }
      this.match.step(stepMs / 1000)
      for (const side of sides) {
        const seat = this.seats[side]!
        if (!seat.socket) continue
        const feedback = visibleFeedback(this.match, side)
        seat.strikes.push(...feedback.strikes)
        seat.events.push(...feedback.events)
      }
      if (this.match.result) {
        this.finishedAt = realTime
        this.broadcast()
        break
      }
      if (this.tick % (snapshotMs / stepMs) === 0) this.broadcast()
    }
    return true
  }

  private end(side: Side, finish: Snapshot['finish']): void {
    if (!this.match || this.finishedAt !== undefined) return
    forfeit(this.match, side)
    this.finish = finish
    this.finishedAt = Date.now()
    this.broadcast()
  }

  private presence(): void {
    for (const side of sides) send(this.seats[side]?.socket, { kind: 'presence', opponent: !!this.seats[otherSide(side)]?.socket,
      running: this.running })
  }

  private broadcast(): void {
    for (const side of sides) {
      const seat = this.seats[side]!
      const strikes = seat.strikes.splice(0)
      const events = seat.events.splice(0)
      if (seat.socket) send(seat.socket, { kind: 'state', state: snapshot(this.match!, side, this.tick, strikes, events, this.finish) })
    }
  }

  close(): void {
    for (const side of sides) this.seats[side]?.socket?.close(1000, 'Room closed')
  }
}

export class Rooms {
  private readonly rooms = new Map<string, Room>()
  private readonly timer = setInterval(() => this.update(), 25).unref()

  connect(socket: WebSocket): void {
    let room: Room | undefined
    let side: Side | undefined
    let lastMessage = Date.now()
    let windowStart = lastMessage
    let messageCount = 0
    const heartbeat = setInterval(() => {
      if (Date.now() - lastMessage > (side ? 16_000 : 8_000)) socket.terminate()
      else if (socket.readyState === socket.OPEN) socket.ping()
    }, 4_000).unref()
    socket.on('pong', () => { if (side) lastMessage = Date.now() })
    socket.on('error', () => socket.terminate())
    socket.on('close', () => {
      clearInterval(heartbeat)
      if (side) room?.disconnect(side, socket, false)
    })
    socket.on('message', (body, binary) => {
      if (binary) { socket.close(1003); return }
      lastMessage = Date.now()
      if (lastMessage - windowStart >= 1000) { windowStart = lastMessage; messageCount = 0 }
      if (++messageCount > 40) { socket.close(1008, 'Too many messages'); return }
      const message = readClientMessage(body.toString())
      if (!message) { socket.close(1008, 'Invalid message'); return }
      if (!room || !side) {
        if (!('version' in message)) { socket.close(1008); return }
        const joined = this.enter(socket, message)
        if (joined) ({ room, side } = joined)
        return
      }
      if (room.seats[side]?.socket !== socket) return
      switch (message.kind) {
        case 'ping': send(socket, { kind: 'pong' }); break
        case 'ready': room.ready(side); break
        case 'command': room.enqueue(side, message.command); break
        case 'leave': room.disconnect(side, socket, true); socket.close(1000); break
      }
    })
  }

  private enter(socket: WebSocket, message: Hello & { version: number }): { room: Room; side: Side } | undefined {
    const reject = (message: string) => {
      send(socket, { kind: 'error', message })
      socket.close(1008)
      return undefined
    }
    if (message.version !== protocolVersion) return reject('Oyun sürümü farklı. Sayfayı yenile.')
    if (message.kind === 'create') {
      if (this.rooms.size >= 60) return reject('Oda sunucusu dolu. Biraz sonra tekrar dene.')
      let code: string
      do { code = Array.from({ length: 6 }, () => codeAlphabet[randomInt(codeAlphabet.length)]).join('') } while (this.rooms.has(code))
      const room = new Room(code)
      this.rooms.set(code, room)
      room.add('player', message.civ, socket)
      return { room, side: 'player' }
    }
    const room = this.rooms.get(message.code)
    if (!room) return reject('Oda bulunamadı veya süresi doldu.')
    if (message.kind === 'resume') {
      const side = room.resume(message.token, socket)
      return side ? { room, side } : reject('Odaya yeniden bağlanılamadı. Bağlantı süresi doldu.')
    }
    if (room.seats.rival) return reject('Oda dolu veya maç başladı.')
    if (!room.seats.player?.socket) return reject('Odayı kuran oyuncu şu anda bağlı değil.')
    try {
      room.add('rival', message.civ, socket)
      return { room, side: 'rival' }
    } catch (error) {
      console.error(error)
      for (const side of sides) send(room.seats[side]?.socket, { kind: 'error', message: 'Vadi oluşturulamadı. Yeni bir oda aç.' })
      room.close()
      this.rooms.delete(room.code)
    }
  }

  private update(): void {
    const now = performance.now()
    const realTime = Date.now()
    for (const room of this.rooms.values()) {
      try {
        if (room.advance(now, realTime)) continue
      } catch (error) {
        console.error(error)
        for (const side of sides) send(room.seats[side]?.socket, { kind: 'error', message: 'Maç sunucusu durdu. Yeni bir oda aç.' })
      }
      room.close()
      this.rooms.delete(room.code)
    }
  }

  close(): void {
    clearInterval(this.timer)
    for (const room of this.rooms.values()) room.close()
  }
}
