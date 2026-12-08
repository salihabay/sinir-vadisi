export interface Point {
  x: number
  y: number
}

export interface Footprint extends Point {
  radius: number
}

export const map = {
  width: 4608, height: 3072,
}
export const mapCenter = { x: map.width / 2, y: map.height / 2 }
export const minimumBaseDistance = 3200
export const baseMargin = 320
export const landscape: readonly Footprint[] = []

export function startingBases(random: () => number): [Point, Point] {
  const spacing = 200
  const firstCell = (size: number) => baseMargin + ((size - 2 * baseMargin) % spacing + spacing) / 2
  const pool: Point[] = []
  for (let y = firstCell(map.height); y <= map.height - baseMargin - spacing / 2; y += spacing) {
    for (let x = firstCell(map.width); x <= map.width - baseMargin - spacing / 2; x += spacing) {
      const point = { x: x + Math.floor((random() - 0.5) * spacing), y: y + Math.floor((random() - 0.5) * spacing) }
      if (landscape.every((feature) => distance(point, feature) >= feature.radius + 310)) pool.push(point)
    }
  }
  // Leave enough shared north–south space for the paired forests and deposits.
  const canPair = (first: Point, second: Point) => Math.abs(first.y + second.y - map.height) <= 1500 &&
    (first.x - second.x) ** 2 + (first.y - second.y) ** 2 >= minimumBaseDistance ** 2
  const homes = pool.filter((home) => pool.some((rival) => canPair(home, rival)))
  const home = homes[Math.floor(random() * homes.length)]
  const rivals = pool.filter((rival) => canPair(home, rival))
  const rival = rivals[Math.floor(random() * rivals.length)]
  return random() < 0.5 ? [home, rival] : [rival, home]
}

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))
export const position = ({ x, y }: Point): Point => ({ x, y })
