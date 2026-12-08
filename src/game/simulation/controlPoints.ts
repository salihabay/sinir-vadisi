import { distance, map, type Point } from './battlefield'
import type { Side, Unit } from './entities'

export const controlRadius = 112
export const controlSight = 460
export const captureSeconds = 8
export const goldPerSecond = 0.8

export interface ControlPoint extends Point {
  id: number
  name: string
  owner?: Side
  capturing?: Side
  progress: number
  contested: boolean
}

export function createControlPoints(home: Point, rival: Point): ControlPoint[] {
  const middle = { x: (home.x + rival.x) / 2, y: (home.y + rival.y) / 2 }
  const length = distance(home, rival)
  const axis = { x: (rival.y - home.y) / length, y: (home.x - rival.x) / length }
  const margin = controlRadius + 125
  const spread = Math.min(980,
    (Math.min(middle.x, map.width - middle.x) - margin) / Math.max(0.001, Math.abs(axis.x)),
    (Math.min(middle.y, map.height - middle.y) - margin) / Math.max(0.001, Math.abs(axis.y)))
  const north = axis.y < 0 ? spread : -spread
  return [0, north, -north].map((offset, id) => ({
    id, name: ['Vadi Dikilitaşı', 'Kuzey Nöbet Taşı', 'Güney Nöbet Taşı'][id],
    x: middle.x + axis.x * offset, y: middle.y + axis.y * offset, progress: 0, contested: false,
  }))
}

export function capturePoint(point: ControlPoint, units: readonly Unit[], seconds: number): Side | undefined {
  let player = false
  let rival = false
  for (const unit of units) {
    if (unit.health <= 0 || distance(unit, point) > controlRadius) continue
    if (unit.side === 'player') player = true
    else rival = true
  }
  point.contested = player && rival
  if (point.contested) return
  const side = player ? 'player' : rival ? 'rival' : undefined
  if (!side || side === point.owner) {
    point.capturing = undefined
    point.progress = 0
    return
  }
  if (side !== point.capturing) {
    point.capturing = side
    point.progress = 0
  }
  point.progress = Math.min(1, point.progress + seconds / captureSeconds)
  if (point.progress < 1 - 1e-8) return
  point.owner = side
  point.capturing = undefined
  point.progress = 0
  return side
}
