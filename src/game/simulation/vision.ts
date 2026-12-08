import { clamp, map, type Point } from './battlefield'
import type { Building, ResourceNode, Side, Unit } from './entities'
import { controlSight, type ControlPoint } from './controlPoints'

export const sightCell = 16
export const sightColumns = map.width / sightCell
export const sightRows = map.height / sightCell
export const sight = { unknown: 0, explored: 1, visible: 2 } as const

const unitSight = { worker: 235, guard: 280, archer: 340,
  'rock-guard': 270, 'grove-raider': 355, 'sand-rider': 365, ram: 240 } as const
const buildingSight = { town: 380, barracks: 210, depot: 195, tower: 335, workshop: 195 } as const

export class Vision {
  readonly grid = new Uint8Array(sightColumns * sightRows)
  readonly buildings = new Map<number, Building>()
  readonly resources = new Map<number, ResourceNode>()
  readonly controlPoints = new Map<number, ControlPoint>()
  revision = 0
  private readonly lit: number[] = []

  constructor(private readonly side: Side) {}

  state({ x, y }: Point): number {
    if (x < 0 || x > map.width || y < 0 || y > map.height) return sight.unknown
    return this.grid[Math.min(sightRows - 1, Math.floor(y / sightCell)) * sightColumns +
      Math.min(sightColumns - 1, Math.floor(x / sightCell))]
  }

  sees(point: Point): boolean {
    return this.state(point) === sight.visible
  }

  update(units: readonly Unit[], buildings: readonly Building[], nodes: readonly ResourceNode[], points: readonly ControlPoint[]): void {
    for (const index of this.lit) this.grid[index] = sight.explored
    this.lit.length = 0
    for (const unit of units) {
      if (unit.side === this.side && unit.health > 0) this.reveal(unit, unitSight[unit.type])
    }
    for (const building of buildings) {
      if (building.side === this.side && building.health > 0) {
        this.reveal(building, building.progress === 1 ? buildingSight[building.type] : 90)
      }
    }
    for (const point of points) {
      if (point.owner === this.side) this.reveal(point, controlSight)
    }
    for (const point of points) {
      if (this.sees(point)) this.controlPoints.set(point.id, { ...point })
      else {
        const known = this.controlPoints.get(point.id)
        if (known?.owner === this.side) this.controlPoints.set(point.id, { ...known, owner: point.owner,
          capturing: undefined, contested: false, progress: 0 })
      }
    }
    // Replace memories in visible areas only. Hidden changes leave the last sighting intact.
    for (const [id, memory] of this.buildings) {
      if (this.sees(memory)) this.buildings.delete(id)
    }
    for (const building of buildings) {
      if (building.side !== this.side && building.health > 0 && this.sees(building)) {
        this.buildings.set(building.id, { ...building, queue: [], upgrade: undefined, research: undefined, rally: undefined })
      }
    }
    for (const node of nodes) {
      if (this.sees(node)) this.resources.set(node.id, { ...node })
    }
    this.revision++
  }

  private reveal(point: Point, radius: number): void {
    const left = clamp(Math.floor((point.x - radius) / sightCell), 0, sightColumns - 1)
    const right = clamp(Math.floor((point.x + radius) / sightCell), 0, sightColumns - 1)
    const top = clamp(Math.floor((point.y - radius) / sightCell), 0, sightRows - 1)
    const bottom = clamp(Math.floor((point.y + radius) / sightCell), 0, sightRows - 1)
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const index = row * sightColumns + col
        if (this.grid[index] === sight.visible ||
          ((col + 0.5) * sightCell - point.x) ** 2 + ((row + 0.5) * sightCell - point.y) ** 2 > radius ** 2) continue
        this.grid[index] = sight.visible
        this.lit.push(index)
      }
    }
  }
}
