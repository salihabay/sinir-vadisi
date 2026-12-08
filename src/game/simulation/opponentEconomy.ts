import { distance, mapCenter, type Point } from './battlefield'
import { buildingTypes, resourceKeys, unitTypes, type Buildable, type Resource, type UnitType } from './catalog'
import { buildingUpgrades } from './buildingUpgrades'
import { technologies, type Technology } from './research'
import type { Building, ResourceNode, Unit } from './entities'
import type { RtsMatch } from './RtsMatch'

const workerGoal = 7
const reserves: Record<Resource, number> = { food: 130, wood: 125, gold: 120 }

export function toward(from: Point, to: Point, length: number): Point {
  const fraction = length / Math.max(1, distance(from, to))
  return { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction }
}

export function planEconomy(match: RtsMatch, workers: readonly Unit[], army: readonly Unit[],
  buildings: readonly Building[], danger: readonly Point[], enemyRanged: number, enemyBase?: Point): void {
  const stock = match.economy.rival
  const base = match.rivalBase
  const barracks = buildings.filter((building) => building.type === 'barracks').sort((a, b) => b.level - a.level)
  const workshop = buildings.find((building) => building.type === 'workshop')
  const towers = buildings.filter((building) => building.type === 'tower')
  const front = toward(base, enemyBase ?? mapCenter, 177)
  const pressured = danger.length > 0
  const ongoing = buildings.find((building) => building.progress < 1)

  if (ongoing && !workers.some(({ order }) => order?.kind === 'build' && order.target === ongoing.id)) {
    const worker = builderFor(workers, ongoing)
    if (worker) match.setOrder(worker, { kind: 'build', target: ongoing.id })
  }
  assignGatherers(match, workers, buildings, danger)

  const towerPoint = danger.find((point) => distance(base, point) <= 460 &&
    !towers.some((tower) => distance(point, tower) <= match.towerStats(tower).range))
  if (!ongoing && pressured && towers.length < 2 && towerPoint &&
    construct(match, 'tower', toward(base, towerPoint, Math.min(295, distance(base, towerPoint) * 0.72)), workers)) return

  const workforce = workers.length + base.queue.length
  const workforceGoal = base.level === 2 ? workerGoal + 3 : workerGoal
  if (workforce < (pressured ? 4 : workforceGoal) && !base.queue.length && match.queueUnit(base, 'worker')) return

  if (!ongoing && !barracks.length && (workforce >= 5 || pressured)) {
    if (construct(match, 'barracks', toward(base, enemyBase ?? mapCenter, -112), workers)) return
    // Preserve wood for the replacement barracks.
    if (!stock.canAfford(buildingTypes.barracks.cost)) return
  }

  if (!ongoing && workforce >= 5 && !pressured) {
    const deposit = depotLocation(match, workers, buildings)
    if (deposit && buildings.filter((building) => building.type === 'depot').length < 2 &&
      construct(match, 'depot', deposit, workers)) return
    if (!workshop && construct(match, 'workshop', { x: base.x + 28, y: base.y - 145 }, workers)) return
    if (!towers.length && construct(match, 'tower', front, workers)) return
    if (barracks.length === 1 && army.length >= 8 && match.research.complete('rival', 'drill') && stock.stock.wood >= 210 &&
      construct(match, 'barracks', { x: base.x + 48, y: base.y + 155 }, workers)) return
  }

  if (workshop && (!pressured || army.length >= 6)) {
    if (match.queueResearch(workshop, 'tools')) return
    if (match.research.complete('rival', 'tools') && barracks.some((item) => item.progress === 1) &&
      match.queueResearch(workshop, 'drill')) return
  }
  if (workshop?.level === 2 && !workshop.research) {
    const advanced: Technology[] = pressured ? ['fortification', 'metallurgy', 'logistics'] :
      ['logistics', 'metallurgy', 'fortification']
    for (const tech of advanced) {
      const cost = technologies[tech].cost as Partial<Record<Resource, number>>
      if (resourceKeys.every((key) => stock.stock[key] >= (cost[key] ?? 0) + (pressured ? 45 : 20)) &&
        match.queueResearch(workshop, tech)) return
    }
  }

  const available = barracks.find((item) => item.progress === 1 && !item.queue.length)
  const queued = barracks.flatMap((item) => item.queue.map(({ type }) => type))
  const armyCapacity = base.level === 2 ? match.populationCapacity('rival') - workforce - 5 : 20
  const seasoned = army.filter((unit) => unit.veteran).length +
    barracks.reduce((total, item) => total + (item.level === 2 ? item.queue.length : 0), 0)
  const armyGoal = Math.min(armyCapacity, 7 + Math.max(0, workforce - 3) + (pressured ? 4 : 0) +
    Math.floor(Math.max(0, stock.stock.food - 120) / 140))
  const armySize = army.length + queued.length
  const reinforceWithVeterans = available?.level === 2 && seasoned < 2 && armySize < armyCapacity
  const siegeCount = army.filter(({ type }) => type === 'ram').length + queued.filter((type) => type === 'ram').length
  const needsSiege = available?.level === 2 && !pressured && army.length >= 6 && armySize < armyCapacity &&
    siegeCount < (armySize >= 13 ? 2 : 1)
  if (needsSiege && (match.queueUnit(available, 'ram') || stock.stock.gold >= 60)) return
  if (available && (armySize < armyGoal || reinforceWithVeterans)) {
    recruit(match, available, [...army.map(({ type }) => type), ...queued], enemyRanged, pressured)
  }
  if (workforce >= 6 && !ongoing && !buildings.some((building) => building.upgrade)) {
    const candidates = pressured ? towers : [base, ...barracks.slice(0, 1), ...buildings.filter((building) =>
      building.type === 'depot' || building.type === 'workshop'), ...towers, ...barracks.slice(1)]
    const candidate = candidates.find((building) => {
      const cost = buildingUpgrades[building.type].cost as Partial<Record<Resource, number>>
      return match.canUpgrade(building) && resourceKeys.every((key) =>
        !cost[key] || stock.stock[key] >= cost[key] + reserves[key])
    })
    if (candidate) match.startUpgrade(candidate)
  }
}

function assignGatherers(match: RtsMatch, workers: readonly Unit[], buildings: readonly Building[],
  danger: readonly Point[]): void {
  const seekers = workers.filter(({ order }) => order?.kind !== 'build')
  const dropOffs = buildings.filter((building) => building.progress === 1 && buildingTypes[building.type].accepts)
  if (!dropOffs.length) return
  const stock = match.economy.rival.stock
  const known = match.vision.rival.resources
  const sources = [...known.values()].filter((node) => node.remaining > 0).map((node) => ({
    node,
    delivery: Math.min(...dropOffs.map((building) => distance(building, node))),
    hostile: danger.some((point) => distance(point, node) < 155),
  }))
  const nodeLoads = new Map<number, number>()
  const assignments: Record<Resource, number> = { food: 0, wood: 0, gold: 0 }
  const count = (node: ResourceNode, amount: number) => {
    assignments[node.resource] += amount
    nodeLoads.set(node.id, (nodeLoads.get(node.id) ?? 0) + amount)
  }
  for (const worker of seekers) {
    const order = worker.order
    const node = order?.kind === 'gather' ? known.get(order.target) : undefined
    if (node && node.remaining > 0) count(node, 1)
  }
  for (const worker of seekers) {
    const order = worker.order
    const current = order?.kind === 'gather' ? known.get(order.target) : undefined
    const currentDanger = current && danger.some((point) => distance(point, current) < 155)
    if (worker.cargo && order?.kind === 'gather') {
      if (currentDanger) order.returning = true
      continue
    }
    const need = (type: Resource) => Math.min(1.2, Math.max(-0.6, (reserves[type] - stock[type]) / 100))
    if (current?.remaining && assignments[current.resource] <= 1 && !currentDanger) continue
    if (current?.remaining) count(current, -1)
    const materialOrder = [...resourceKeys].sort((a, b) =>
      (need(b) - assignments[b] * 0.84) - (need(a) - assignments[a] * 0.84))
    let best: ResourceNode | undefined
    let cost = Infinity
    for (const { node, delivery, hostile } of sources) {
      const ranking = materialOrder.indexOf(node.resource) * 270 + delivery * 1.5 + distance(worker, node) * 0.42 +
        (nodeLoads.get(node.id) ?? 0) * 36 + (hostile ? 900 : 0) - (node === current ? 55 : 0)
      if (ranking >= cost) continue
      cost = ranking
      best = node
    }
    if (best) {
      count(best, 1)
      if (best.id !== current?.id) match.setOrder(worker, { kind: 'gather', target: best.id, returning: false })
    }
  }
}

function depotLocation(match: RtsMatch, workers: readonly Unit[], buildings: readonly Building[]): Point | undefined {
  const dropOffs = buildings.filter((building) => buildingTypes[building.type].accepts)
  let best: ResourceNode | undefined
  let value = 145
  for (const worker of workers) {
    if (worker.order?.kind !== 'gather') continue
    const node = match.vision.rival.resources.get(worker.order.target)
    if (!node || node.remaining < 115 || distance(match.rivalBase, node) > 570) continue
    const trip = Math.min(...dropOffs.map((building) => distance(node, building) - building.radius))
    if (trip <= value) continue
    value = trip
    best = node
  }
  return best && toward(best, match.rivalBase, best.radius + 59)
}

function builderFor(workers: readonly Unit[], point: Point): Unit | undefined {
  return workers.filter(({ order }) => order?.kind !== 'build')
    .reduce<Unit | undefined>((best, worker) => !best || builderCost(worker, point) < builderCost(best, point) ? worker : best, undefined)
}

function builderCost(worker: Unit, point: Point): number {
  return distance(worker, point) + (worker.cargo ? 110 : 0)
}

function construct(match: RtsMatch, type: Buildable, center: Point, workers: readonly Unit[]): boolean {
  if (!match.economy.rival.canAfford(buildingTypes[type].cost)) return false
  const worker = builderFor(workers, center)
  if (!worker) return false
  if (match.build('rival', type, center, [worker])) return true
  for (const radius of [34, 68, 102]) {
    for (let index = 0; index < 12; index++) {
      const angle = index * Math.PI / 6
      const point = { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius }
      if (match.build('rival', type, point, [worker])) return true
    }
  }
  return false
}

function recruit(match: RtsMatch, barracks: Building, roster: readonly UnitType[], enemyRanged: number, pressured: boolean): void {
  const special = match.specialUnitFor('rival')
  const weights: Partial<Record<UnitType, number>> = {
    guard: pressured ? 0.55 : 0.43, archer: enemyRanged > 1 ? 0.27 : 0.34, [special]: 0.23,
  }
  const stock = match.economy.rival.stock
  const score = (type: UnitType) => {
    const balance = (weights[type] ?? 0) * (roster.length + 1) -
      roster.filter((item) => item === type).length
    const cost = unitTypes[type].cost as Partial<Record<Resource, number>>
    return balance + resourceKeys.reduce((value, key) => value + (cost[key] ?? 0) * (stock[key] - reserves[key]) / 24000, 0)
  }
  const options = match.trainingOptions(barracks).filter((type) => type !== 'ram').sort((a, b) => score(b) - score(a))
  options.some((type) => match.queueUnit(barracks, type))
}
