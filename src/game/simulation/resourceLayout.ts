import { clamp, distance, landscape, map, type Footprint, type Point } from './battlefield'
import type { Resource } from './catalog'
import type { ResourceNode } from './entities'

const types = {
  food: { name: 'Yemişlik', radius: 32 },
  wood: { name: 'Koru', radius: 37 },
  gold: { name: 'Altın Damarı', radius: 31 },
} as const

const opening = [
  { resource: 'food', total: 620 },
  { resource: 'wood', total: 920 },
  { resource: 'gold', total: 680 },
] as const
const flanks = [
  { resource: 'food', total: 460 }, { resource: 'food', total: 460 },
  { resource: 'wood', total: 620 }, { resource: 'wood', total: 620 },
  { resource: 'gold', total: 440 }, { resource: 'gold', total: 440 },
] as const
const midfield = [
  { resource: 'food', total: 480 }, { resource: 'gold', total: 560 },
] as const
const forestCount = 6
const treeOffsets = [{ x: -49, y: -30 }, { x: 27, y: -39 }, { x: -28, y: 39 }, { x: 48, y: 28 }]

export function nearbyWood(nodes: readonly ResourceNode[], depleted: ResourceNode,
  available: (node: ResourceNode) => boolean): ResourceNode | undefined {
  let best: ResourceNode | undefined
  let score = Infinity
  for (const node of nodes) {
    if (node.resource !== 'wood' || node.remaining <= 1e-8 || node.id === depleted.id || !available(node)) continue
    const gap = distance(node, depleted)
    if (gap > 640) continue
    const rank = gap + (depleted.forest !== undefined && depleted.forest === node.forest ? 0 : 220)
    if (rank < score) {
      score = rank
      best = node
    }
  }
  return best
}

type Deposit = Omit<ResourceNode, 'id'>

function materialize(resource: Resource, total: number, point: Point): Deposit {
  return { ...types[resource], ...point, resource, total, remaining: total }
}

export function createNodes(home: Point, rival: Point, footprints: readonly Footprint[], random: () => number): ResourceNode[] {
  const center = { x: (home.x + rival.x) / 2, y: (home.y + rival.y) / 2 }
  const reflect = ({ x, y }: Point): Point => ({ x: 2 * center.x - x, y: 2 * center.y - y })
  const vector = { x: rival.x - home.x, y: rival.y - home.y }
  const length = distance(home, rival)
  const nodes: Deposit[] = []

  const clear = (node: Deposit) => {
    const t = clamp(((node.x - home.x) * vector.x + (node.y - home.y) * vector.y) / length ** 2, 0, 1)
    return node.x >= 88 + node.radius && node.x <= map.width - 88 - node.radius &&
      node.y >= 88 + node.radius && node.y <= map.height - 88 - node.radius &&
      distance(node, { x: home.x + vector.x * t, y: home.y + vector.y * t }) >= node.radius + 54 &&
      landscape.every((feature) => distance(node, feature) >= node.radius + feature.radius + 56) &&
      footprints.every((feature) => distance(node, feature) >= node.radius + feature.radius + 39) &&
      nodes.every((other) => distance(node, other) >= node.radius + other.radius + 77)
  }

  // Reserve the shared gold vein before placing paired deposits and forests.
  const side = random() < 0.5 ? -1 : 1
  for (let gap = 155; !nodes.length && gap <= 1250; gap += 29) {
    const across = gap + random() * 25
    for (const sign of [side, -side]) {
      const neutral = { ...materialize('gold', 560, {
        x: center.x - sign * vector.y / length * across,
        y: center.y + sign * vector.x / length * across,
      }), name: 'Vadi Altını' }
      if (clear(neutral)) {
        nodes.push(neutral)
        break
      }
    }
  }
  if (!nodes.length) throw new Error('No room for the neutral valley deposit.')

  function pair(make: (point: Point, angle: number) => Deposit[],
    sample: () => Point, fallback: Iterable<Point>, suitable: (point: Point) => boolean): void {
    const initialAngle = random() * Math.PI * 2
    const place = (point: Point, angle: number) => {
      if (!suitable(point) || distance(point, home) >= distance(point, rival)) return false
      const first = make(point, angle)
      const second = first.map((node) => ({ ...node, ...reflect(node), forest: node.forest === undefined ? undefined : node.forest + forestCount }))
      if (first.some((node) => distance(node, home) >= distance(node, rival))) return false
      if (![...first, ...second].every(clear) || first.some((a) => second.some((b) => distance(a, b) < a.radius + b.radius + 77))) return false
      nodes.push(...first, ...second)
      return true
    }
    for (let attempt = 0; attempt < 65; attempt++) if (place(sample(), initialAngle)) return
    for (const point of fallback) if (place(point, initialAngle)) return
    throw new Error('No room for a paired valley resource.')
  }

  const polar = (radius: number, angle: number): Point =>
    ({ x: home.x + Math.cos(angle) * radius, y: home.y + Math.sin(angle) * radius })
  const openingFallback = [238, 264, 288, 310].flatMap((radius) =>
    Array.from({ length: 36 }, (_, step) => polar(radius, step * Math.PI / 18)))
  for (const slot of opening) {
    pair((point) => [materialize(slot.resource, slot.total, point)],
      () => polar(238 + random() * 62, random() * Math.PI * 2), openingFallback, () => true)
  }
  // Only use the rectangle where a point and its match-centered counterpart both fit.
  const left = Math.max(140, 2 * center.x - map.width + 140)
  const right = Math.min(map.width - 140, 2 * center.x - 140)
  const top = Math.max(140, 2 * center.y - map.height + 140)
  const bottom = Math.min(map.height - 140, 2 * center.y - 140)
  const sample = (): Point => ({ x: left + random() * (right - left), y: top + random() * (bottom - top) })
  function* grid(): Iterable<Point> {
    for (let y = top; y <= bottom; y += 78) {
      for (let x = left; x <= right; x += 78) yield { x, y }
    }
  }
  for (const [slots, maximumCenterDistance] of [[flanks, Infinity], [midfield, 1080]] as const) {
    for (const slot of slots) {
      pair((point) => [materialize(slot.resource, slot.total, point)], sample, grid(),
        (point) => distance(point, home) >= 475 && distance(point, center) <= maximumCenterDistance)
    }
  }
  for (let forest = 0; forest < forestCount; forest++) {
    pair((point, angle) => treeOffsets.map((tree, index) => {
      const x = point.x + tree.x * Math.cos(angle) - tree.y * Math.sin(angle)
      const y = point.y + tree.x * Math.sin(angle) + tree.y * Math.cos(angle)
      return { ...materialize('wood', 135 + 15 * index, { x, y }), name: 'Orman', forest, radius: 18 }
    }), sample, grid(), (point) => distance(point, home) >= 390 &&
      (forest !== 0 || distance(point, home) <= 910) &&
      (forest !== forestCount - 1 || distance(point, center) <= 1120))
  }
  return [...nodes.slice(1), nodes[0]].map((node, id) => ({ ...node, id }))
}
