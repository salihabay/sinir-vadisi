import { clamp, distance, map, mapCenter, minimumBaseDistance, position, type Point } from './battlefield'
import { unitTypes } from './catalog'
import { controlRadius } from './controlPoints'
import type { Building, Entity, Unit } from './entities'
import { planEconomy, toward } from './opponentEconomy'
import type { OpponentProfile } from './opponentTempo'
import type { RtsMatch } from './RtsMatch'
import { sight, type Vision } from './vision'

interface Sortie {
  members: Set<number>
  launchStrength: number
  returning: boolean
}

const isSoldier = (unit: Unit) => unit.type !== 'worker'
const strength = (units: readonly Unit[]) => units.reduce((sum, unit) =>
  sum + unit.health * unit.power / (1400 * unitTypes[unit.type].interval * (1 - (unit.damageReduction ?? 0))), 0)
const isTower = (building: Building) => building.type === 'tower' && building.progress === 1

function closest(point: Point, targets: readonly Entity[], limit = Infinity): Entity | undefined {
  let best: Entity | undefined
  for (const target of targets) {
    const range = distance(point, target) - target.radius
    if (range >= limit) continue
    best = target
    limit = range
  }
  return best
}

const lookoutPoints: Point[] = []
for (let y = 224; y < map.height; y += 320) {
  for (let x = 224; x < map.width; x += 320) lookoutPoints.push({ x, y })
}

function frontier(scout: Unit, base: Point, vision: Vision): Point | undefined {
  const unexplored = lookoutPoints.filter((point) => vision.state(point) === sight.unknown)
  // Sweep the distant part of the valley first, then search any remaining gaps.
  const distant = unexplored.filter((point) => distance(base, point) >= minimumBaseDistance - 220)
  let next: Point | undefined
  let score = Infinity
  for (const point of distant.length ? distant : unexplored) {
    const rank = distance(scout, point)
    if (rank >= score) continue
    next = point
    score = rank
  }
  return next
}

export class Opponent {
  private decisionIn: number
  private sortie?: Sortie
  private scoutId?: number
  private checkedMidfield = false
  private readonly posts = new Map<number, Point>()
  private readonly patrols = new Map<number, number>()

  constructor(private readonly profile: OpponentProfile) {
    this.decisionIn = profile.decisionEvery
  }

  step(match: RtsMatch, seconds: number): void {
    this.decisionIn -= seconds
    if (this.decisionIn > 1e-8) return
    this.decisionIn += this.profile.decisionEvery

    const own = match.units.filter((unit) => unit.side === 'rival' && unit.health > 0)
    const workers = own.filter((unit) => unit.type === 'worker')
    const army = own.filter(isSoldier)
    const buildings = match.buildings.filter((building) => building.side === 'rival' && building.health > 0)
    const vision = match.vision.rival
    const enemy = match.units.filter((unit) => unit.side === 'player' && unit.health > 0 && vision.sees(unit))
    const enemyArmy = enemy.filter(isSoldier)
    const enemyBuildings = match.buildings.filter((building) => building.side === 'player' && building.health > 0 && vision.sees(building))
    const enemyBase = [...vision.buildings.values()].find(({ type }) => type === 'town')
    const enemyTowers = enemyBuildings.filter(isTower)
    const militaryTargets = [...enemyTowers, ...enemyArmy]
    const otherTargets = [...enemy, ...enemyBuildings]
    const assets = [...buildings, ...workers]
    const local = (point: Point) => distance(point, match.rivalBase) < 320 ||
      assets.some((asset) => distance(asset, match.rivalBase) < 540 && distance(point, asset) < 175)
    const danger = militaryTargets.filter(local)
    const localTargets = danger.length ? danger : enemy.filter(local)

    const living = new Set(army.map(({ id }) => id))
    for (const id of this.posts.keys()) if (!living.has(id)) this.posts.delete(id)
    for (const unit of army) if (!this.posts.has(unit.id)) this.posts.set(unit.id, position(unit))

    planEconomy(match, workers, army, buildings, danger, enemyArmy.filter(({ type }) => type === 'archer').length, enemyBase)
    const frontArmy = enemyBase ? enemyArmy.filter((unit) => distance(unit, enemyBase) < 780) : []
    const frontTowers = enemyBase ? [...vision.buildings.values()].filter((tower) =>
      isTower(tower) && distance(tower, enemyBase) < 650) : []
    const scout = this.scout(match, vision, army, militaryTargets, danger, enemyBase)
    const available = army.filter((unit) => unit !== scout)
    this.assignPatrols(match, available, danger, vision)
    this.chooseStance(match, workers, available.filter((unit) => !this.patrols.has(unit.id)), buildings,
      frontArmy, frontTowers, danger, enemyBase)

    for (const unit of army) {
      if (unit === scout) continue
      const patrol = this.patrols.get(unit.id)
      const point = patrol === undefined ? undefined : vision.controlPoints.get(patrol)
      if (point) {
        const threat = closest(point, enemyArmy, controlRadius + 35)
        if (threat) this.attack(match, unit, threat)
        else if (distance(unit, point) > controlRadius * 0.55) this.move(match, unit, point)
        else if (unit.order) match.setOrder(unit, undefined)
        continue
      }
      const active = this.sortie?.members.has(unit.id) && !this.sortie.returning
      if (active && enemyBase) {
        const target = (unit.type === 'ram' ? closest(unit, enemyBuildings) : closest(unit, militaryTargets, 235)) ??
          (unit.type === 'ram' ? undefined : closest(unit, otherTargets, 110)) ??
          enemyBuildings.find(({ id }) => id === enemyBase.id)
        if (target) this.attack(match, unit, target)
        else this.move(match, unit, toward(enemyBase, unit, 170))
      } else {
        const target = closest(unit, localTargets)
        if (target) this.attack(match, unit, target)
        else this.fallBack(match, unit, this.posts.get(unit.id)!)
      }
    }
  }

  private assignPatrols(match: RtsMatch, army: readonly Unit[], danger: readonly Entity[], vision: Vision): void {
    const points = [...vision.controlPoints.values()]
    for (const [id, point] of this.patrols) {
      if (danger.length || !army.some((unit) => unit.id === id) || !vision.controlPoints.has(point)) this.patrols.delete(id)
    }
    if (danger.length || army.length < 4) return
    const taken = new Set(this.patrols.values())
    const ordered = points.sort((a, b) => Number(a.owner === 'rival') - Number(b.owner === 'rival') ||
      distance(a, match.rivalBase) - distance(b, match.rivalBase))
    const maximum = Math.min(3, Math.floor(army.length / 4))
    for (const point of ordered) {
      if (this.patrols.size >= maximum) return
      if (taken.has(point.id)) continue
      const unit = army.filter((item) => item.type !== 'ram' && item.health >= item.maxHealth * 0.65 &&
        !this.patrols.has(item.id) && !this.sortie?.members.has(item.id))
        .sort((a, b) => distance(a, point) / a.speed - distance(b, point) / b.speed)[0]
      if (!unit) return
      this.patrols.set(unit.id, point.id)
      taken.add(point.id)
    }
  }

  private scout(match: RtsMatch, vision: Vision, army: readonly Unit[], hostiles: readonly Entity[],
    danger: readonly Entity[], enemyBase?: Building): Unit | undefined {
    if (danger.length || (enemyBase && this.sortie && !this.sortie.returning)) return
    const existing = army.find(({ id }) => id === this.scoutId)
    if (enemyBase) {
      if (!existing || this.patrols.has(existing.id)) return
      const threat = closest(existing, hostiles, 145)
      if (threat) {
        const retreat = toward(existing, threat, -195)
        this.move(match, existing, { x: clamp(retreat.x, 80, map.width - 80), y: clamp(retreat.y, 80, map.height - 80) })
      }
      else if (existing.order?.kind !== 'move') {
        const middle = toward(match.rivalBase, enemyBase, distance(match.rivalBase, enemyBase) / 2)
        const survey = vision.controlPoints.size < 3 ? lookoutPoints.filter((point) =>
          distance(point, middle) < 1240 && Math.abs(distance(point, enemyBase) - distance(point, match.rivalBase)) < 430 &&
          vision.state(point) === sight.unknown).sort((a, b) => distance(existing, a) - distance(existing, b))[0] : undefined
        if (survey) this.move(match, existing, survey)
        else if (distance(existing, enemyBase) <= 650 && !vision.sees(enemyBase)) this.move(match, existing, toward(enemyBase, existing, 240))
        else return
      }
      return existing
    }
    const scout = existing ?? army.filter((unit) => unit.type !== 'ram' && unit.health > unit.maxHealth * 0.66)
      .sort((a, b) => (b.type === 'archer' ? 20 : 0) + b.speed - (a.type === 'archer' ? 20 : 0) - a.speed)[0]
    if (!scout) return
    this.scoutId = scout.id
    if (scout.order?.kind !== 'move') {
      const next = !this.checkedMidfield
        ? toward(mapCenter, match.rivalBase, -250)
        : frontier(scout, match.rivalBase, vision)
      this.checkedMidfield = true
      if (next) this.move(match, scout, next)
    }
    return scout
  }

  private chooseStance(match: RtsMatch, workers: readonly Unit[], army: readonly Unit[], buildings: readonly Building[],
    frontArmy: readonly Unit[], frontTowers: readonly Building[], danger: readonly Entity[], enemyBase?: Building): void {
    const base = match.rivalBase
    const attack = this.sortie
    if (attack) {
      const remaining = army.filter(({ id }) => attack.members.has(id))
      if (!remaining.length || (attack.returning && remaining.every((unit) => distance(unit, base) < 300))) {
        this.sortie = undefined
        return
      }
      const engaged = enemyBase && remaining.some((unit) => distance(unit, enemyBase) < 440)
      const nearbyArmy = frontArmy.filter((enemy) => remaining.some((unit) => distance(unit, enemy) < 230))
      const nearbyTowers = frontTowers.filter((enemy) => remaining.some((unit) => distance(unit, enemy) < 245))
      const resistance = strength(nearbyArmy) + 2.2 * nearbyTowers.length
      const force = strength(remaining)
      if (!enemyBase || danger.length >= 2 || (danger.length && base.health < base.maxHealth * 0.68) ||
        force < attack.launchStrength * 0.48 || (engaged && resistance > force * 1.35)) {
        attack.returning = true
      }
      if (!attack.returning && !remaining.some((unit) => unit.type === 'ram')) {
        const reinforcement = army.find((unit) => unit.type === 'ram' && distance(unit, base) < 380)
        if (reinforcement) {
          attack.members.add(reinforcement.id)
          attack.launchStrength += strength([reinforcement])
        }
      }
      return
    }

    const stock = match.economy.rival
    const established = buildings.some((building) => building.type === 'depot' && building.progress === 1) ||
      stock.canAfford({ food: 120, wood: 100, gold: 65 })
    const workshop = buildings.some((building) => building.type === 'workshop' && building.progress === 1)
    if (!enemyBase || danger.length || base.health < base.maxHealth * 0.55 || workers.length < 6 || !established || !workshop ||
      (workers.length < 7 && !stock.canAfford(unitTypes.worker.cost))) return

    const reserve = Math.max(2, Math.ceil(army.length * 0.36))
    const force = [...army].filter((unit) => unit.health >= unit.maxHealth * 0.63 && distance(unit, base) < 355)
      .sort((a, b) => Number(b.type === 'ram') - Number(a.type === 'ram') ||
        distance(a, enemyBase) - distance(b, enemyBase)).slice(0, Math.max(0, army.length - reserve))
    const power = strength(force)
    const opposition = strength(frontArmy) + frontTowers.length * 2.2
    if (force.length < 4 || power < 3.3 || power < opposition * 1.15 + 0.8 ||
      (frontTowers.length >= 2 && !force.some(({ type }) => type === 'ram'))) return

    this.sortie = { members: new Set(force.map(({ id }) => id)), launchStrength: power, returning: false }
    match.events.push({ kind: 'raid-started', count: force.length, at: position(force[0]) })
  }

  private attack(match: RtsMatch, unit: Unit, target: Entity): void {
    if (unit.order?.kind !== 'attack' || unit.order.target !== target.id) {
      match.setOrder(unit, { kind: 'attack', target: target.id })
    }
  }

  private fallBack(match: RtsMatch, unit: Unit, post: Point): void {
    if (distance(unit, post) <= 14) {
      if (unit.order) match.setOrder(unit, undefined)
    } else this.move(match, unit, post)
  }

  private move(match: RtsMatch, unit: Unit, point: Point): void {
    if (unit.order?.kind !== 'move' || distance(unit.order.point, point) > 12) {
      match.setOrder(unit, { kind: 'move', point })
    }
  }
}
