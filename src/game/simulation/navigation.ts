import { clamp, distance, landscape, map, position, type Footprint, type Point } from './battlefield'
import type { Unit } from './entities'

const cell = 32
const columns = map.width / cell
const rows = map.height / cell
const bucketSize = 128
const bucketColumns = Math.ceil(map.width / bucketSize)
const bucketRows = Math.ceil(map.height / bucketSize)
const clearance = 10
const neighbors = [
  [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1],
] as const

interface FrontierEntry {
  index: number
  cost: number
  score: number
}

class Frontier {
  private readonly heap: FrontierEntry[] = []

  push(entry: FrontierEntry): void {
    const heap = this.heap
    let index = heap.length
    heap.push(entry)
    while (index > 0) {
      const parent = (index - 1) >> 1
      if (heap[parent].score <= entry.score) break
      heap[index] = heap[parent]
      index = parent
    }
    heap[index] = entry
  }

  pop(): FrontierEntry | undefined {
    const heap = this.heap
    const best = heap[0]
    const tail = heap.pop()
    if (!tail || !heap.length) return best
    let index = 0
    while (index * 2 + 1 < heap.length) {
      const left = index * 2 + 1
      const right = left + 1
      const next = right < heap.length && heap[right].score < heap[left].score ? right : left
      if (tail.score <= heap[next].score) break
      heap[index] = heap[next]
      index = next
    }
    heap[index] = tail
    return best
  }
}

export class Navigation {
  private readonly footprints = new Set<Footprint>()
  private readonly buckets = new Map<number, Set<Footprint>>()
  private readonly blocked = new Uint16Array(columns * rows)
  private readonly costs = new Float64Array(columns * rows)
  private readonly links = new Int32Array(columns * rows)
  private readonly visits = new Uint32Array(columns * rows)
  private search = 0
  private revision = 0

  setObstacles(footprints: readonly Footprint[]): void {
    const next = new Set([...landscape, ...footprints])
    for (const footprint of this.footprints) {
      if (!next.has(footprint)) this.removeObstacle(footprint)
    }
    for (const footprint of next) {
      if (this.footprints.has(footprint)) continue
      this.footprints.add(footprint)
      this.mark(footprint, 1)
      this.revision++
    }
  }

  removeObstacle(footprint: Footprint): void {
    if (!this.footprints.delete(footprint)) return
    this.mark(footprint, -1)
    this.revision++
  }

  walkable(point: Point, margin = clearance): boolean {
    return this.clearLine(point, point, margin)
  }

  move(unit: Unit, goal: Point, reach: number, seconds: number): boolean {
    if (distance(unit, goal) <= reach + 0.1) {
      unit.travel = undefined
      return true
    }
    const travel = unit.travel
    if (!travel || travel.revision !== this.revision || travel.reach !== reach ||
      distance(travel.goal, goal) > (travel.points.length ? Math.max(12, reach / 5) : 0.1)) {
      unit.travel = { goal: position(goal), reach, revision: this.revision, points: this.route(unit, goal, reach) }
    }
    const points = unit.travel!.points
    let movement = unit.speed * seconds
    while (points.length > 0 && movement > 0) {
      const next = points[0]
      const remaining = distance(unit, next)
      if (remaining > 0) unit.facing = Math.atan2(next.y - unit.y, next.x - unit.x)
      if (movement < remaining) {
        unit.x += Math.cos(unit.facing) * movement
        unit.y += Math.sin(unit.facing) * movement
        break
      }
      unit.x = next.x
      unit.y = next.y
      points.shift()
      movement -= remaining
    }
    if (distance(unit, goal) <= reach + 0.1) {
      unit.travel = undefined
      return true
    }
    return reach === 0 && points.length === 0
  }

  private mark(footprint: Footprint, delta: -1 | 1): void {
    const { x, y, radius } = footprint
    const reach = radius + clearance
    for (let row = Math.max(0, Math.floor((y - reach) / cell)); row <= Math.min(rows - 1, Math.floor((y + reach) / cell)); row++) {
      for (let col = Math.max(0, Math.floor((x - reach) / cell)); col <= Math.min(columns - 1, Math.floor((x + reach) / cell)); col++) {
        if (((col + 0.5) * cell - x) ** 2 + ((row + 0.5) * cell - y) ** 2 < reach ** 2) {
          this.blocked[row * columns + col] += delta
        }
      }
    }
    for (let row = Math.max(0, Math.floor((y - radius) / bucketSize)); row <= Math.min(bucketRows - 1, Math.floor((y + radius) / bucketSize)); row++) {
      for (let col = Math.max(0, Math.floor((x - radius) / bucketSize)); col <= Math.min(bucketColumns - 1, Math.floor((x + radius) / bucketSize)); col++) {
        const key = row * bucketColumns + col
        const bucket = this.buckets.get(key)
        if (delta === 1) {
          if (bucket) bucket.add(footprint)
          else this.buckets.set(key, new Set([footprint]))
        } else if (bucket) {
          bucket.delete(footprint)
          if (!bucket.size) this.buckets.delete(key)
        }
      }
    }
  }

  private center(index: number): Point {
    return { x: (index % columns + 0.5) * cell, y: (Math.floor(index / columns) + 0.5) * cell }
  }

  private nearestCell(point: Point, reachable = false): number {
    const column = clamp(Math.floor(point.x / cell), 0, columns - 1)
    const row = clamp(Math.floor(point.y / cell), 0, rows - 1)
    const base = row * columns + column
    if (!this.blocked[base] && (!reachable || this.clearLine(point, this.center(base)))) return base
    let best = -1
    let bestDistance = Infinity
    for (let y = Math.max(0, row - 8); y <= Math.min(rows - 1, row + 8); y++) {
      for (let x = Math.max(0, column - 8); x <= Math.min(columns - 1, column + 8); x++) {
        const candidate = y * columns + x
        if (this.blocked[candidate]) continue
        const center = this.center(candidate)
        const score = distance(center, point)
        if (score >= bestDistance || (reachable && !this.clearLine(point, center))) continue
        bestDistance = score
        best = candidate
      }
    }
    return best
  }

  private clearLine(from: Point, to: Point, margin = clearance): boolean {
    const left = Math.min(from.x, to.x) - margin
    const right = Math.max(from.x, to.x) + margin
    const top = Math.min(from.y, to.y) - margin
    const bottom = Math.max(from.y, to.y) + margin
    if (left < 0 || top < 0 || right > map.width || bottom > map.height) return false

    const dx = to.x - from.x, dy = to.y - from.y, length = dx * dx + dy * dy
    for (let row = Math.floor(top / bucketSize); row <= Math.min(bucketRows - 1, Math.floor(bottom / bucketSize)); row++) {
      for (let col = Math.floor(left / bucketSize); col <= Math.min(bucketColumns - 1, Math.floor(right / bucketSize)); col++) {
        const bucket = this.buckets.get(row * bucketColumns + col)
        if (!bucket) continue
        for (const obstacle of bucket) {
          const x = obstacle.x - from.x, y = obstacle.y - from.y
          const t = length ? clamp((x * dx + y * dy) / length, 0, 1) : 0
          if ((x - dx * t) ** 2 + (y - dy * t) ** 2 < (obstacle.radius + margin) ** 2) return false
        }
      }
    }
    return true
  }

  private route(from: Point, goal: Point, reach: number): Point[] {
    const direct = this.approach(from, goal, reach)
    if (this.clearLine(from, direct)) return [direct]

    const start = this.nearestCell(from, true)
    const end = reach === 0 ? this.nearestCell(goal) : -1
    if (start < 0 || (reach === 0 && end < 0)) return []
    const destination = end >= 0 ? this.center(end) : goal
    const score = (point: Point) => Math.max(0, distance(point, destination) - reach) / cell
    const frontier = new Frontier()
    const search = ++this.search
    this.costs[start] = 0
    this.visits[start] = search
    frontier.push({ index: start, cost: 0, score: score(this.center(start)) })

    for (let entry = frontier.pop(); entry; entry = frontier.pop()) {
      const { index, cost } = entry
      if (cost !== this.costs[index]) continue
      const point = this.center(index)
      const contact = reach > 0 && distance(point, goal) <= reach + cell
        ? this.approach(point, goal, reach)
        : undefined
      if (index === end || (contact && this.clearLine(point, contact))) {
        let current = index
        const route = [point]
        while (current !== start) {
          current = this.links[current]
          route.push(this.center(current))
        }
        route.reverse()
        if (contact) route.push(contact)
        else if (this.clearLine(point, goal)) route.push(position(goal))
        return route
      }
      const x = index % columns
      const y = Math.floor(index / columns)
      for (const [dx, dy] of neighbors) {
        if (x + dx < 0 || x + dx >= columns || y + dy < 0 || y + dy >= rows) continue
        const next = index + dx + dy * columns
        const nextCost = cost + (dx && dy ? Math.SQRT2 : 1)
        if (this.blocked[next] || (this.visits[next] === search && nextCost >= this.costs[next])) continue
        const nextPoint = this.center(next)
        if (!this.clearLine(point, nextPoint)) continue
        this.visits[next] = search
        this.costs[next] = nextCost
        this.links[next] = index
        frontier.push({ index: next, cost: nextCost, score: nextCost + score(nextPoint) })
      }
    }
    return []
  }

  private approach(from: Point, goal: Point, reach: number): Point {
    if (reach === 0) return position(goal)
    const length = distance(from, goal)
    if (length <= reach) return position(from)
    const ratio = (length - reach + 1) / length
    return { x: from.x + (goal.x - from.x) * ratio, y: from.y + (goal.y - from.y) * ratio }
  }
}
