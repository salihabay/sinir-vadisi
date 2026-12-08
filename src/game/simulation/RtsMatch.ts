import { clamp, distance, map, mapCenter, position, startingBases, type Point } from './battlefield'
import { buildingTypes, populationLimit, specialUnits, unitTypes, type Buildable, type SpecialUnitType, type UnitType } from './catalog'
import { buildingUpgrades, stepUpgrade } from './buildingUpgrades'
import { capturePoint, controlRadius, createControlPoints, goldPerSecond, type ControlPoint } from './controlPoints'
import type { Civilization } from './civilizations'
import type { Building, CommandConfirmation, Entity, MatchEvent, Order, ResourceNode, Side, Strike, Target, Unit } from './entities'
import { towerStats, towerTarget } from './defense'
import { carryLimit, collect, dropOff, Stockpile } from './economy'
import { Navigation } from './navigation'
import { Opponent } from './opponent'
import { defaultOpponentTempo, opponentTempos, type OpponentTempo } from './opponentTempo'
import { buildProgress, createBuilding, createUnit, unitPower } from './production'
import { logisticsCapacity, metallurgyPower, Research, type Technology } from './research'
import { createNodes, nearbyWood } from './resourceLayout'
import { Vision } from './vision'

const rivalCivilization: Omit<Civilization, 'economy'> = {
  id: 'zirve', name: 'Vadi Karakolu', description: '', color: '#e7a083',
  speed: 0.94, power: 0.85,
}
const rivalEconomy = 0.9

const near = (origin: Point, dx: number, dy: number): Point => ({
  x: origin.x + (origin.x < mapCenter.x ? dx : -dx),
  y: origin.y + (origin.y < mapCenter.y ? dy : -dy),
})

export class RtsMatch {
  readonly civilization: Civilization
  readonly units: Unit[] = []
  readonly buildings: Building[] = []
  readonly nodes: ResourceNode[]
  readonly controlPoints: ControlPoint[]
  readonly selection = new Set<number>()
  readonly economy: Record<Side, Stockpile>
  readonly home: Building
  readonly rivalBase: Building
  readonly strikes: Strike[] = []
  readonly events: MatchEvent[] = []
  readonly research = new Research()
  readonly vision = { player: new Vision('player'), rival: new Vision('rival') }
  private visionIn = 0.1
  result: 'victory' | 'defeat' | undefined
  placement: Buildable | undefined
  notice = ''
  private noticeSeconds = 0
  private nextId = 1
  private readonly navigation = new Navigation()
  private readonly opponent?: Opponent
  private readonly rivalFaction: Civilization

  constructor(civilization: Civilization, tempo: OpponentTempo = defaultOpponentTempo, random: () => number = Math.random,
    online?: { rival: Civilization; perspective?: Side }) {
    this.civilization = civilization
    this.rivalFaction = online?.rival ?? { ...rivalCivilization, economy: rivalEconomy }
    if (!online) this.opponent = new Opponent(opponentTempos[tempo])
    const [home, rival] = startingBases(random)
    this.home = this.addBuilding('town', home, 'player')
    this.rivalBase = this.addBuilding('town', rival, 'rival')
    this.addUnit('worker', near(home, -51, -84), 'player')
    this.addUnit('worker', near(home, 15, -94), 'player')
    this.addUnit('worker', near(home, 69, -13), 'player')
    this.addUnit('guard', near(home, 100, 23), 'player')
    if (online) {
      this.addUnit('worker', near(rival, -51, -84), 'rival')
      this.addUnit('worker', near(rival, 15, -94), 'rival')
      this.addUnit('worker', near(rival, 69, -13), 'rival')
      this.addUnit('guard', near(rival, 100, 23), 'rival')
    } else {
      this.addUnit('worker', near(rival, -20, -80), 'rival')
      this.addUnit('worker', near(rival, 81, -59), 'rival')
      this.addUnit('worker', near(rival, -14, 75), 'rival')
      this.addUnit('guard', near(rival, -116, 30), 'rival')
      this.addUnit('guard', near(rival, -62, 97), 'rival')
      this.addUnit('archer', near(rival, -37, 147), 'rival')
    }
    this.controlPoints = createControlPoints(home, rival)
    const monuments = this.controlPoints.map((point) => ({ ...point, radius: 74 }))
    this.nodes = createNodes(home, rival, [...this.buildings, ...this.units, ...monuments], random)
    if (online?.perspective === 'rival') {
      this.civilization = online.rival
      this.rivalFaction = civilization
      const firstBase = this.home
      this.home = this.rivalBase
      this.rivalBase = firstBase
      for (const entity of [...this.buildings, ...this.units]) entity.side = entity.side === 'player' ? 'rival' : 'player'
    }
    this.economy = { player: new Stockpile(this.civilization.economy), rival: new Stockpile(this.rivalFaction.economy) }
    this.selection.add(this.home.id)
    this.refreshObstacles()
    this.refreshVision()
  }

  get selectedUnits(): Unit[] {
    return this.units.filter((unit) => this.selection.has(unit.id))
  }

  get visibleEvents(): MatchEvent[] {
    return this.events.filter((event) => ('side' in event && event.side === 'player') ||
      (event.kind === 'point-captured' && event.previous === 'player') || this.vision.player.sees(event.at))
  }

  get visibleStrikes(): Strike[] {
    return this.strikes.filter((strike) => this.vision.player.sees(strike.from) && this.vision.player.sees(strike.to))
  }

  get selectedBuilding(): Building | undefined {
    return this.buildings.find((building) => this.selection.has(building.id))
  }

  get population(): number {
    return this.units.filter(({ side }) => side === 'player').length
  }

  populationCapacity(side: Side): number {
    const town = side === 'player' ? this.home : this.rivalBase
    return populationLimit + (town.level === 2 && town.health > 0 ? buildingUpgrades.town.population : 0)
  }

  towerStats(building: Building) {
    const stats = towerStats(building, this.research.complete(building.side, 'fortification'))
    return { ...stats, damage: Math.round(stats.damage * this.civilizationFor(building.side).power) }
  }

  carryCapacity(side: Side): number {
    return this.research.complete(side, 'logistics') ? logisticsCapacity : carryLimit
  }

  controlCount(side: Side): number {
    const points = this.vision[side].controlPoints
    return [...points.values()].filter((point) => point.owner === side).length
  }

  structureDamage(unit: Unit): number {
    if (unit.type === 'ram') return unit.power * 19
    return Math.max(1, Math.round(unit.power * (unit.type === 'archer' ? 0.48 : 0.65)))
  }

  private incomeMultiplier(side: Side): number {
    const town = side === 'player' ? this.home : this.rivalBase
    return town.level === 2 && town.health > 0 ? buildingUpgrades.town.income : 1
  }

  get queued(): number {
    return this.buildings.reduce((total, building) => total + (building.side === 'player' ? building.queue.length : 0), 0)
  }

  selectPoint(point: Point, extend: boolean, entityId?: number): void {
    if (this.result) return
    const unit = this.nearestUnit(point, 'player', entityId)
    const building = unit ? undefined : this.buildingAt(point, 'player', entityId)
    if (!extend || building) this.selection.clear()
    if (unit) {
      this.buildings.forEach(({ id }) => this.selection.delete(id))
      if (this.selection.has(unit.id)) this.selection.delete(unit.id)
      else this.selection.add(unit.id)
    } else if (building) {
      this.selection.add(building.id)
    }
  }

  selectBox(from: Point, to: Point, extend: boolean): void {
    if (this.result) return
    if (!extend) this.selection.clear()
    this.buildings.forEach(({ id }) => this.selection.delete(id))
    for (const unit of this.units) {
      if (unit.side === 'player' && unit.x >= Math.min(from.x, to.x) && unit.x <= Math.max(from.x, to.x) &&
        unit.y >= Math.min(from.y, to.y) && unit.y <= Math.max(from.y, to.y)) this.selection.add(unit.id)
    }
  }

  selectHome(): void {
    if (this.result) return
    this.cancelPlacement()
    this.selection.clear()
    this.selection.add(this.home.id)
  }

  selectArmy(): void {
    if (this.result) return
    this.cancelPlacement()
    this.selection.clear()
    for (const unit of this.units) {
      if (unit.side === 'player' && unit.type !== 'worker') this.selection.add(unit.id)
    }
  }

  stop(): void {
    if (this.result) return
    this.selectedUnits.forEach((unit) => this.setOrder(unit, undefined))
  }

  order(point: Point, entityId?: number): boolean {
    return !!this.issueOrder(point, entityId)
  }

  issueOrder(point: Point, entityId?: number, resourceId?: number): CommandConfirmation | undefined {
    if (this.result) return
    if (this.placement) {
      this.cancelPlacement()
      return
    }
    return this.commandOrder('player', this.selectedUnits, this.selectedBuilding, point, entityId, resourceId)
  }

  commandOrder(side: Side, selected: readonly Unit[], building: Building | undefined, point: Point,
    entityId?: number, resourceId?: number): CommandConfirmation | undefined {
    if (this.result) return
    if (building && building.progress === 1 && buildingTypes[building.type].trains.length > 0) {
      building.rally = this.bound(point)
      return { kind: 'rally', at: position(building.rally) }
    }

    if (!selected.length) return
    const enemy = side === 'player' ? 'rival' : 'player'
    const hostile = this.nearestUnit(point, enemy, entityId, side) ?? this.buildingAt(point, enemy, entityId, side)
    const workers = !hostile && selected.some(({ type }) => type === 'worker')
    const foundation = workers ? this.buildingAt(point, side, entityId, side) : undefined
    const site = foundation && foundation.progress < 1 ? foundation : undefined
    const known = this.vision[side].resources
    const picked = resourceId === undefined ? undefined : known.get(resourceId)
    const resource = !workers || site ? undefined : picked && picked.remaining > 0 ? picked :
      [...known.values()].find((node) => node.remaining > 0 && distance(node, point) <= node.radius + 12)
    const columns = Math.ceil(Math.sqrt(selected.length))
    selected.forEach((unit, index) => {
      if (hostile) this.setOrder(unit, { kind: 'attack', target: hostile.id })
      else if (unit.type === 'worker' && site) {
        this.setOrder(unit, { kind: 'build', target: site.id })
      } else if (unit.type === 'worker' && resource) {
        this.setOrder(unit, { kind: 'gather', target: resource.id, returning: false })
      } else {
        const row = Math.floor(index / columns)
        const rowLength = Math.min(columns, selected.length - row * columns)
        this.setOrder(unit, { kind: 'move', point: this.bound({
          x: point.x + (index % columns - (rowLength - 1) / 2) * 30,
          y: point.y + row * 30,
        }) })
      }
    })
    if (hostile) return { kind: 'attack', at: position(hostile) }
    if (site) return { kind: 'build', at: position(site) }
    if (resource) return { kind: 'gather', at: position(resource) }
    return { kind: 'move', at: this.bound(point) }
  }

  beginPlacement(type: Buildable): void {
    if (this.result || !this.selectedUnits.some(({ type }) => type === 'worker')) return
    this.placement = this.economy.player.canAfford(buildingTypes[type].cost) ? type : undefined
  }

  cancelPlacement(): void {
    this.placement = undefined
  }

  canPlace(point: Point): boolean {
    return !!this.placement && this.vision.player.sees(point) && this.canBuildAt(this.placement, point)
  }

  canBuildAt(type: Buildable, point: Point): boolean {
    const footprint = buildingTypes[type].radius
    return this.navigation.walkable(point, footprint + 12) &&
      !this.controlPoints.some((site) => distance(site, point) < controlRadius + footprint + 12) &&
      !this.units.some((unit) => distance(point, unit) < footprint + unit.radius + 5)
  }

  place(point: Point): boolean {
    if (this.result || !this.placement) return false
    if (!this.canPlace(point)) {
      this.notify('Bina için açık ve boş bir alan seç.')
      return false
    }
    if (!this.build('player', this.placement, point, this.selectedUnits)) return false
    this.cancelPlacement()
    this.notice = ''
    return true
  }

  build(side: Side, type: Buildable, point: Point, units: readonly Unit[]): boolean {
    if (this.result || !this.vision[side].sees(point) || !this.canBuildAt(type, point)) return false
    const workers = units.filter((unit) => unit.side === side && unit.type === 'worker' && unit.health > 0)
    if (!workers.length || !this.economy[side].spend(buildingTypes[type].cost)) return false
    const site = this.addBuilding(type, point, side, false)
    this.refreshObstacles()
    for (const worker of workers) this.setOrder(worker, { kind: 'build', target: site.id })
    return true
  }

  train(type: UnitType): boolean {
    const building = this.selectedBuilding
    return !!building && this.queueUnit(building, type)
  }

  specialUnitFor(side: Side): SpecialUnitType {
    return specialUnits[this.civilizationFor(side).id]
  }

  civilizationFor(side: Side): Civilization {
    return side === 'player' ? this.civilization : this.rivalFaction
  }

  trainingOptions(building: Building): readonly UnitType[] {
    const basic = buildingTypes[building.type].trains
    return building.type === 'barracks' ?
      [...basic, this.specialUnitFor(building.side), ...(building.level === 2 ? ['ram'] as const : [])] : basic
  }

  trainingDuration(building: Building, type: UnitType): number {
    const bonus = building.type === 'barracks' && this.research.complete(building.side, 'drill') ? 0.85 : 1
    const levelBonus = building.level === 2 && (building.type === 'town' || building.type === 'barracks')
      ? buildingUpgrades[building.type].trainingTime : 1
    return unitTypes[type].time / this.civilizationFor(building.side).economy * bonus * levelBonus
  }

  canUpgrade(building: Building): boolean {
    return !this.result && this.buildings.includes(building) && building.health > 0 && building.progress === 1 &&
      building.level === 1 && !building.upgrade && this.economy[building.side].canAfford(buildingUpgrades[building.type].cost)
  }

  startUpgrade(building = this.selectedBuilding): boolean {
    if (!building || !this.canUpgrade(building)) return false
    const upgrade = buildingUpgrades[building.type]
    if (!this.economy[building.side].spend(upgrade.cost)) return false
    building.upgrade = { left: upgrade.seconds, duration: upgrade.seconds }
    return true
  }

  startResearch(tech: Technology): boolean {
    const building = this.selectedBuilding
    return !!building && this.queueResearch(building, tech)
  }

  queueResearch(building: Building, tech: Technology): boolean {
    return !this.result && this.research.start(this.buildings, building, tech, this.economy[building.side])
  }

  canQueue(building: Building, type: UnitType): boolean {
    const { side } = building
    const trains = this.trainingOptions(building)
    const count = side === 'player' ? this.population + this.queued :
      this.units.filter((unit) => unit.side === side).length + this.buildings.reduce((sum, item) =>
        sum + (item.side === side ? item.queue.length : 0), 0)
    return !this.result && building.health > 0 && building.progress === 1 && trains.includes(type) &&
      building.queue.length < 5 && count < this.populationCapacity(side) && this.economy[side].canAfford(unitTypes[type].cost)
  }

  queueUnit(building: Building, type: UnitType): boolean {
    if (!this.canQueue(building, type) || !this.economy[building.side].spend(unitTypes[type].cost)) return false
    const duration = this.trainingDuration(building, type)
    building.queue.push({ type, duration, left: duration })
    return true
  }

  setOrder(unit: Unit, order: Order | undefined): void {
    if (order?.kind === 'attack') {
      const target = this.target(order.target)
      if (!target || !this.vision[unit.side].sees(target)) return
      order.lastSeen = position(target)
    }
    unit.order = order
    unit.travel = undefined
    unit.workStrokeIn = undefined
  }

  step(seconds: number): void {
    this.strikes.length = 0
    this.events.length = 0
    if (this.result) return
    this.noticeSeconds = Math.max(0, this.noticeSeconds - seconds)
    if (this.noticeSeconds === 0) this.notice = ''
    this.opponent?.step(this, seconds)
    for (const unit of this.units) {
      if (unit.health <= 0) continue
      const { x, y } = unit
      this.stepUnit(unit, seconds)
      if (unit.activity === 'idle' && (unit.x !== x || unit.y !== y)) unit.activity = 'moving'
      if (unit.activity !== 'working') unit.workStrokeIn = undefined
    }
    for (const building of this.buildings) {
      if (building.type !== 'tower') continue
      const stats = this.towerStats(building)
      const target = towerTarget(building, this.units, seconds, stats)
      if (target) this.strike(building, target, 'tower', stats.damage)
    }
    this.prune()
    for (const point of this.controlPoints) {
      if (point.owner) this.economy[point.owner].stock.gold += seconds * goldPerSecond * this.incomeMultiplier(point.owner)
      const previous = point.owner
      const side = capturePoint(point, this.units, seconds)
      if (side) this.events.push({ kind: 'point-captured', id: point.id, name: point.name, side, previous, at: position(point) })
    }
    this.visionIn -= seconds
    if (this.visionIn <= 1e-8 || this.events.some((event) => event.kind === 'point-captured')) {
      this.visionIn = 0.1
      this.refreshVision()
    }
    if (this.home.health <= 0 || this.rivalBase.health <= 0) {
      this.result = this.home.health <= 0 ? 'defeat' : 'victory'
      this.cancelPlacement()
      return
    }
    for (const building of this.buildings) {
      this.stepProduction(building, seconds)
      const tech = this.research.step(building, seconds)
      if (tech) {
        if (tech === 'metallurgy') {
          const civilization = this.civilizationFor(building.side)
          for (const unit of this.units) {
            if (unit.side === building.side && unit.type !== 'worker') {
              unit.power = unitPower(unit.type, civilization, !!unit.veteran, metallurgyPower)
            }
          }
        }
        this.events.push({ kind: 'research-completed', id: building.id, tech, side: building.side, at: position(building) })
      }
      if (stepUpgrade(building, seconds)) {
        this.events.push({ kind: 'building-upgraded', id: building.id, type: building.type, side: building.side, at: position(building) })
      }
    }
  }

  private stepUnit(unit: Unit, seconds: number): void {
    unit.activity = 'idle'
    unit.cooldown = Math.max(0, unit.cooldown - seconds)
    const order = unit.order
    if (order?.kind === 'move') {
      if (this.navigation.move(unit, order.point, 0, seconds)) this.setOrder(unit, undefined)
      return
    }
    if (order?.kind === 'gather') {
      this.gather(unit, order, seconds)
      return
    }
    if (order?.kind === 'build') {
      const site = this.buildings.find((building) => building.id === order.target && building.health > 0)
      if (!site || site.progress === 1) this.setOrder(unit, undefined)
      else if (this.navigation.move(unit, site, site.radius + 31, seconds)) {
        this.work(unit, site, 'construction', seconds)
        buildProgress(site, seconds)
        if (site.progress === 1) {
          this.events.push({ kind: 'building-completed', id: site.id, type: site.type, side: site.side, at: position(site) })
        }
      }
      return
    }
    if (order?.kind === 'attack') {
      const target = this.target(order.target)
      if (target && this.vision[unit.side].sees(target)) {
        order.lastSeen = position(target)
        this.fight(unit, target, seconds)
        return
      }
      this.setOrder(unit, order.lastSeen && !this.vision[unit.side].sees(order.lastSeen)
        ? { kind: 'move', point: order.lastSeen } : undefined)
    }
    if (unit.type === 'worker' || unit.side === 'rival') return
    const range = unitTypes[unit.type].range
    const target = this.closestHostile(unit, range + 38)
    if (target) this.fight(unit, target, seconds)
  }

  private gather(unit: Unit, order: Extract<Order, { kind: 'gather' }>, seconds: number): void {
    const resource = this.nodes[order.target]
    const cargo = unit.cargo
    const capacity = this.carryCapacity(unit.side)
    if (cargo && (cargo.amount >= capacity - 1e-8 || resource.remaining <= 1e-8 || cargo.resource !== resource.resource)) {
      order.returning = true
    }
    if (cargo && order.returning) {
      const site = dropOff(unit, this.buildings)
      if (!site || !this.navigation.move(unit, site, site.radius + 30, seconds)) return
      const delivery = site.type === 'depot' && site.level === 2 ? buildingUpgrades.depot.delivery : 1
      this.economy[unit.side].stock[cargo.resource] += cargo.amount * delivery * this.incomeMultiplier(unit.side)
      unit.cargo = undefined
      order.returning = false
    } else if (resource.remaining <= 1e-8) {
      const known = this.vision[unit.side].resources
      if (!this.vision[unit.side].sees(resource) && !this.navigation.move(unit, resource, resource.radius + 29, seconds)) return
      const next = resource.resource === 'wood' ? nearbyWood(this.nodes, resource, (node) => !!known.get(node.id)?.remaining) : undefined
      this.setOrder(unit, next ? { kind: 'gather', target: next.id, returning: false } : undefined)
    } else if (this.navigation.move(unit, resource, resource.radius + 29, seconds)) {
      this.work(unit, resource, resource.resource, seconds)
      const bonus = this.research.complete(unit.side, 'tools') ? 1.2 : 1
      collect(unit, resource, seconds, this.civilizationFor(unit.side).economy * bonus, capacity)
      if (resource.resource === 'wood' && resource.remaining <= 1e-8) this.navigation.removeObstacle(resource)
    }
  }

  private work(unit: Unit, target: Point, material: Extract<MatchEvent, { kind: 'work-stroke' }>['material'], seconds: number): void {
    unit.activity = 'working'
    unit.facing = Math.atan2(target.y - unit.y, target.x - unit.x)
    unit.workStrokeIn = (unit.workStrokeIn ?? 1 / 7) - seconds
    if (unit.workStrokeIn > 0) return
    this.events.push({ kind: 'work-stroke', id: unit.id, material, at: position(target) })
    unit.workStrokeIn += 4 / 7
  }

  private fight(unit: Unit, target: Entity, seconds: number): void {
    const stats = unitTypes[unit.type]
    if (!this.navigation.move(unit, target, target.radius + stats.range, seconds)) return
    if (unit.cooldown > 0) return
    unit.facing = Math.atan2(target.y - unit.y, target.x - unit.x)
    unit.cooldown = stats.interval
    this.strike(unit, target, unit.type, 'queue' in target ? this.structureDamage(unit) : unit.power)
  }

  private strike(source: Target, target: Entity, sourceType: Strike['sourceType'], power: number): void {
    const damage = Math.max(1, Math.round(power * (1 - (target.damageReduction ?? 0))))
    target.health = Math.max(0, target.health - damage)
    this.strikes.push({
      sourceId: source.id, targetId: target.id, sourceType, targetKind: 'queue' in target ? 'building' : 'unit',
      damage, from: position(source), to: position(target), side: source.side,
    })
  }

  private stepProduction(building: Building, seconds: number): void {
    const entry = building.queue[0]
    if (!entry) return
    entry.left = Math.max(0, entry.left - seconds)
    if (entry.left > 0) return
    const origin = this.spawnPoint(building)
    if (!origin) return
    building.queue.shift()
    const unit = this.addUnit(entry.type, origin, building.side, building.type === 'barracks' && building.level === 2)
    if (building.rally) this.setOrder(unit, { kind: 'move', point: position(building.rally) })
  }

  private spawnPoint(building: Building): Point | undefined {
    for (const extra of [32, 62, 94]) {
      for (let index = 0; index < 12; index++) {
        const angle = Math.PI / 2 + index * Math.PI / 6
        const at = {
          x: building.x + Math.cos(angle) * (building.radius + extra),
          y: building.y + Math.sin(angle) * (building.radius + extra),
        }
        if (this.navigation.walkable(at, 13) && !this.units.some((unit) => distance(unit, at) < 25)) return at
      }
    }
  }

  private prune(): void {
    for (let index = this.units.length - 1; index >= 0; index--) {
      const unit = this.units[index]
      if (unit.health > 0) continue
      this.events.push({ kind: 'unit-defeated', id: unit.id, type: unit.type, at: position(unit) })
      this.selection.delete(unit.id)
      this.units.splice(index, 1)
    }
    let dirty = false
    for (let index = this.buildings.length - 1; index >= 0; index--) {
      const building = this.buildings[index]
      if (building.health > 0) continue
      this.events.push({ kind: 'building-destroyed', id: building.id, type: building.type, side: building.side, at: position(building) })
      this.selection.delete(building.id)
      this.buildings.splice(index, 1)
      dirty = true
    }
    if (this.placement && !this.selectedUnits.some(({ type }) => type === 'worker')) this.cancelPlacement()
    if (dirty) this.refreshObstacles()
  }

  protected refreshObstacles(): void {
    this.navigation.setObstacles([...this.buildings, ...this.nodes.filter((node) => node.resource !== 'wood' || node.remaining > 1e-8)])
  }

  private refreshVision(): void {
    for (const vision of Object.values(this.vision)) vision.update(this.units, this.buildings, this.nodes, this.controlPoints)
  }

  private target(id: number): Entity | undefined {
    return this.units.find((unit) => unit.id === id && unit.health > 0) ??
      this.buildings.find((building) => building.id === id && building.health > 0)
  }

  private nearestUnit(point: Point, side: Side, entityId?: number, viewer: Side = 'player'): Unit | undefined {
    if (entityId !== undefined) {
      const picked = this.units.find((unit) => unit.id === entityId && unit.side === side && unit.health > 0)
      if (picked && (side === viewer || this.vision[viewer].sees(picked))) return picked
    }
    let best: Unit | undefined
    let closest = 23
    for (const unit of this.units) {
      if (unit.side !== side || unit.health <= 0 || (side !== viewer && !this.vision[viewer].sees(unit))) continue
      const length = distance(unit, point)
      if (length < closest) {
        best = unit
        closest = length
      }
    }
    return best
  }

  private closestHostile(unit: Unit, range: number): Entity | undefined {
    let best: Entity | undefined
    let closest = range
    for (const entity of [...this.units, ...this.buildings]) {
      if (entity.side === unit.side || entity.health <= 0 || !this.vision[unit.side].sees(entity)) continue
      const length = distance(entity, unit) - entity.radius
      if (length < closest) {
        best = entity
        closest = length
      }
    }
    return best
  }

  private buildingAt(point: Point, side: Side, buildingId?: number, viewer: Side = 'player'): Building | undefined {
    const viewable = (building: Building) => building.side === side && building.health > 0 &&
      (side === viewer || this.vision[viewer].sees(building))
    const picked = this.buildings.find((building) => building.id === buildingId && viewable(building))
    if (picked) return picked
    return this.buildings.find((building) => viewable(building) &&
      distance(building, point) <= building.radius + 5)
  }

  private addBuilding(type: Building['type'], at: Point, side: Side, finished = true): Building {
    const building = createBuilding(this.nextId++, type, at, side, finished)
    this.buildings.push(building)
    return building
  }

  private addUnit(type: UnitType, at: Point, side: Side, veteran = false): Unit {
    const metallurgy = this.research.complete(side, 'metallurgy') ? metallurgyPower : 1
    const unit = createUnit(this.nextId++, type, at, side, this.civilizationFor(side), veteran, metallurgy)
    this.units.push(unit)
    return unit
  }

  private bound(point: Point): Point {
    return { x: clamp(point.x, 12, map.width - 12), y: clamp(point.y, 12, map.height - 12) }
  }

  private notify(message: string): void {
    this.notice = message
    this.noticeSeconds = 2.6
  }
}

