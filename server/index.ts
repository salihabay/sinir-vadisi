import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, resolve, sep } from 'node:path'
import { WebSocketServer } from 'ws'
import { Rooms } from './rooms'

const port = Number(process.env.PORT ?? 8787)
const root = resolve('dist')
const allowedOrigins = new Set(process.env.ONLINE_ORIGINS?.split(',').map((value) => value.trim()).filter(Boolean))
const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
}

const server = createServer(async (request, response) => {
  const path = request.url?.split('?')[0] ?? '/'
  if (path === '/healthz') { response.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok'); return }
  if (request.method !== 'GET' && request.method !== 'HEAD') { response.writeHead(405).end(); return }
  try {
    const file = resolve(root, '.' + decodeURIComponent(path === '/' ? '/index.html' : path))
    if (!file.startsWith(root + sep)) { response.writeHead(404).end(); return }
    const info = await stat(file)
    const contentType = contentTypes[extname(file)]
    if (!info.isFile() || !contentType) { response.writeHead(404).end(); return }
    response.writeHead(200, { 'Content-Type': contentType, 'Content-Length': info.size,
      'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff' })
    if (request.method === 'HEAD') response.end()
    else createReadStream(file).on('error', () => response.destroy()).pipe(response)
  } catch { response.writeHead(404).end() }
})

const sockets = new WebSocketServer({ noServer: true, maxPayload: 4096,
  perMessageDeflate: { serverNoContextTakeover: true, clientNoContextTakeover: true, threshold: 1024 } })
const rooms = new Rooms()
sockets.on('connection', (socket) => rooms.connect(socket))

server.on('upgrade', (request, socket, head) => {
  const origin = request.headers.origin
  let sameOrigin = false
  try { sameOrigin = !!origin && new URL(origin).host === request.headers.host } catch {}
  if (request.url !== '/online' || (origin && !sameOrigin && !allowedOrigins.has(origin)) || sockets.clients.size >= 140) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    return
  }
  sockets.handleUpgrade(request, socket, head, (client) => sockets.emit('connection', client, request))
})

server.listen(port, '0.0.0.0', () => console.log(`Sınır Vadisi listening on port ${port}`))
process.on('SIGTERM', () => {
  rooms.close()
  for (const socket of sockets.clients) socket.close(1012, 'Server restarting')
  sockets.close()
  server.close()
})
