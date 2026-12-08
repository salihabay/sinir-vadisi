import { clamp, map, type Point } from '../game/simulation/battlefield'
import { FogMask } from '../game/fogMask'
import type { RtsMatch } from '../game/simulation/RtsMatch'

export interface CameraBounds extends Point {
  width: number
  height: number
}

export interface MinimapCamera {
  terrain: HTMLCanvasElement
  bounds(): CameraBounds
  focus(point: Point): void
}

export function mountMinimap(canvas: HTMLCanvasElement, match: RtsMatch, camera: MinimapCamera): (seconds: number) => void {
  const fog = new FogMask()
  const ctx = canvas.getContext('2d')!
  let pointer: number | undefined
  const navigate = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect()
    camera.focus({
      x: clamp((event.clientX - rect.left) / rect.width, 0, 1) * map.width,
      y: clamp((event.clientY - rect.top) / rect.height, 0, 1) * map.height,
    })
  }
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || pointer !== undefined) return
    pointer = event.pointerId
    canvas.setPointerCapture(pointer)
    navigate(event)
  })
  canvas.addEventListener('pointermove', (event) => { if (event.pointerId === pointer) navigate(event) })
  canvas.addEventListener('lostpointercapture', () => { pointer = undefined })
  canvas.addEventListener('keydown', (event) => {
    const step: Record<string, Point> = {
      ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
    }
    const direction = step[event.key]
    if (!direction) return
    event.preventDefault()
    const bounds = camera.bounds()
    camera.focus({ x: bounds.x + bounds.width * (0.5 + direction.x * 0.33),
      y: bounds.y + bounds.height * (0.5 + direction.y * 0.33) })
  })

  const vision = match.vision.player
  let refreshIn = 0
  let lastCamera: CameraBounds | undefined
  return (seconds) => {
    const bounds = camera.bounds()
    const moved = !lastCamera || bounds.x !== lastCamera.x || bounds.y !== lastCamera.y ||
      bounds.width !== lastCamera.width || bounds.height !== lastCamera.height
    refreshIn -= seconds
    if (!moved && refreshIn > 0) return
    refreshIn = 0.09
    lastCamera = bounds
    const width = canvas.width, height = canvas.height
    const toX = (x: number) => x / map.width * width
    const toY = (y: number) => y / map.height * height
    fog.update(vision)
    ctx.drawImage(camera.terrain, 0, 0, width, height)
    ctx.drawImage(fog.canvas, 0, 0, width, height)

    const marker = (point: Point, color: string, size: number, square: boolean) => {
      const x = toX(point.x), y = toY(point.y)
      ctx.fillStyle = color
      if (square) {
        ctx.strokeStyle = '#131911'
        ctx.lineWidth = 1.6
        ctx.strokeRect(x - size / 2, y - size / 2, size, size)
        ctx.fillRect(x - size / 2, y - size / 2, size, size)
      } else {
        ctx.beginPath()
        ctx.arc(x, y, size / 2, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    for (const building of vision.buildings.values()) {
      marker(building, vision.sees(building) ? '#f7a48f' : '#ac746a', building.type === 'town' ? 10 : 6, true)
    }
    for (const point of vision.controlPoints.values()) {
      ctx.save()
      ctx.translate(toX(point.x), toY(point.y))
      ctx.rotate(Math.PI / 4)
      ctx.fillStyle = point.owner === 'player' ? '#bce6cf' : point.owner === 'rival' ? '#f29a83' : '#e9ca8b'
      ctx.strokeStyle = '#17201b'
      ctx.lineWidth = 3
      ctx.strokeRect(-4, -4, 8, 8)
      ctx.fillRect(-4, -4, 8, 8)
      ctx.restore()
    }
    for (const building of match.buildings) {
      if (building.side === 'player') marker(building, building.type === 'town' ? '#fff1ad' : '#b9e4f2', building.type === 'town' ? 11 : 6, true)
    }
    for (const unit of match.units) {
      if (unit.side === 'player' || vision.sees(unit)) marker(unit, unit.side === 'player' ? '#b9e4f2' : '#f7a48f', 4, false)
    }
    ctx.strokeStyle = '#fff2d3'
    ctx.lineWidth = 2
    const x = Math.max(1, toX(bounds.x)), y = Math.max(1, toY(bounds.y))
    ctx.strokeRect(x, y, Math.min(width - 1, toX(bounds.x + bounds.width)) - x,
      Math.min(height - 1, toY(bounds.y + bounds.height)) - y)
  }
}
