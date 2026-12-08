import { RtsMatch } from '../simulation/RtsMatch'
import type { Point } from '../simulation/battlefield'
import type { UnitType } from '../simulation/catalog'
import type { Building, CommandConfirmation, Unit } from '../simulation/entities'
import type { Technology } from '../simulation/research'
import { matchRandom, snapshotMs, type MatchSetup, type Snapshot } from './protocol'
import type { RoomConnection } from './RoomConnection'
import { faction } from './state'

interface Motion {
  unit: Unit
  from: Point
  to: Point
  elapsed: number
  duration: number
}

export class OnlineMatch extends RtsMatch {
  private readonly motion = new Map<number, Motion>()
  private tick = -1
  private pending?: Snapshot
  private readonly pendingStrikes: Snapshot['strikes'] = []
  private readonly pendingEvents: Snapshot['events'] = []
  private noticeLeft = 0

  constructor(setup: MatchSetup, initial: Snapshot, readonly connection: RoomConnection) {
    super(faction(setup.factions.player), undefined, matchRandom(setup.seed),
      { rival: faction(setup.factions.rival), perspective: setup.side })
    this.apply(initial, true)
  }

  receive(state: Snapshot): void {
    if (state.tick < (this.pending?.tick ?? this.tick)) return
    this.pending = state
    this.pendingStrikes.push(...state.strikes)
    this.pendingEvents.push(...state.events)
    if (this.pendingStrikes.length > 100) this.pendingStrikes.splice(0, this.pendingStrikes.length - 100)
    if (this.pendingEvents.length > 80) this.pendingEvents.splice(0, this.pendingEvents.length - 80)
  }

  override step(seconds: number): void {
    this.strikes.length = 0
    this.events.length = 0
    if (this.pending) {
      this.apply(this.pending)
      this.pending = undefined
      this.strikes.push(...this.pendingStrikes.splice(0))
      this.events.push(...this.pendingEvents.splice(0))
    }
    for (const motion of this.motion.values()) {
      motion.elapsed += seconds
      const weight = Math.min(1, motion.elapsed / motion.duration)
      motion.unit.x = motion.from.x + (motion.to.x - motion.from.x) * weight
      motion.unit.y = motion.from.y + (motion.to.y - motion.from.y) * weight
      if (weight === 1) this.motion.delete(motion.unit.id)
    }
    if (this.noticeLeft > 0) {
      this.noticeLeft -= seconds
      if (this.noticeLeft <= 0) this.notice = ''
    }
  }

  private apply(state: Snapshot, initial = false): void {
    const duration = Math.min(0.28, Math.max(snapshotMs / 1000, (state.tick - this.tick) * 0.05))
    this.tick = state.tick
    const previous = new Map(this.units.map((unit) => [unit.id, unit]))
    const buildings = new Map(this.buildings.map((building) => [building.id, building]))
    this.motion.clear()
    this.units.length = this.buildings.length = 0
    for (const next of state.units) {
      const unit = previous.get(next.id)
      if (!unit || initial) { this.units.push(next); continue }
      const from = { x: unit.x, y: unit.y }
      const to = { x: next.x, y: next.y }
      Object.assign(unit, { cargo: undefined }, next, from)
      if (from.x !== to.x || from.y !== to.y) this.motion.set(unit.id, { unit, from, to, elapsed: 0, duration })
      this.units.push(unit)
    }
    for (const next of state.bases) {
      const base = next.side === 'player' ? this.home : this.rivalBase
      this.copyBuilding(base, next)
    }
    for (const next of state.buildings) {
      const building = next.id === this.home.id ? this.home : next.id === this.rivalBase.id ? this.rivalBase : buildings.get(next.id)
      this.buildings.push(building ? this.copyBuilding(building, next) : next)
    }
    const vision = this.vision.player
    let offset = 0
    for (const run of state.sight) {
      const end = Math.floor(run / 3)
      vision.grid.fill(run % 3, offset, end)
      offset = end
    }
    vision.grid.fill(0, offset)
    vision.buildings.clear()
    vision.resources.clear()
    vision.controlPoints.clear()
    for (const entry of state.remembered) vision.buildings.set(entry.id, entry)
    for (const entry of state.resources) vision.resources.set(entry.id, entry)
    for (const entry of state.points) vision.controlPoints.set(entry.id, entry)
    vision.revision++
    for (const node of this.nodes) node.remaining = vision.resources.get(node.id)?.remaining ?? node.remaining
    Object.assign(this.economy.player.stock, state.stock)
    this.research.restore('player', state.research)
    this.refreshObstacles()
    const ownIds = new Set([...this.units, ...this.buildings].filter(({ side }) => side === 'player').map(({ id }) => id))
    for (const id of this.selection) if (!ownIds.has(id)) this.selection.delete(id)
    this.result = state.result
    if (this.result || (this.placement && !this.selectedUnits.some(({ type }) => type === 'worker'))) this.cancelPlacement()
  }

  private copyBuilding(building: Building, next: Building): Building {
    // Optional jobs are omitted from JSON when they finish.
    return Object.assign(building, { upgrade: undefined, research: undefined, rally: undefined }, next)
  }

  override get visibleEvents() { return this.events }
  override get visibleStrikes() { return this.strikes }

  override issueOrder(point: Point, entity?: number, resource?: number): CommandConfirmation | undefined {
    if (this.placement) { this.cancelPlacement(); return }
    const ids = [...this.selection]
    if (!ids.length || !this.connection.command({ kind: 'order', ids, point, entity, resource })) return
    const hostile = this.units.some((unit) => unit.id === entity && unit.side === 'rival') ||
      this.buildings.some((building) => building.id === entity && building.side === 'rival')
    const kind = this.selectedBuilding ? 'rally' : hostile ? 'attack' : resource !== undefined ? 'gather' : 'move'
    return { kind, at: point }
  }

  override stop(): void {
    const ids = this.selectedUnits.map(({ id }) => id)
    if (ids.length) this.connection.command({ kind: 'stop', ids })
  }

  override place(point: Point): boolean {
    if (!this.placement || this.result) return false
    if (!this.canPlace(point)) { this.showNotice('Bina için açık ve boş bir alan seç.'); return false }
    const ids = this.selectedUnits.map(({ id }) => id)
    if (!ids.length || !this.connection.command({ kind: 'build', ids, point, type: this.placement })) return false
    this.cancelPlacement()
    return true
  }

  override train(type: UnitType): boolean {
    const building = this.selectedBuilding
    return !!building && this.connection.command({ kind: 'train', building: building.id, type })
  }

  override startUpgrade(building = this.selectedBuilding): boolean {
    return !!building && this.connection.command({ kind: 'upgrade', building: building.id })
  }

  override startResearch(tech: Technology): boolean {
    const building = this.selectedBuilding
    return !!building && this.connection.command({ kind: 'research', building: building.id, tech })
  }

  showNotice(text: string): void {
    this.notice = text
    this.noticeLeft = 3
  }
}
