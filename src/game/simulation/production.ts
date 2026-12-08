import { position, type Point } from './battlefield'
import { buildingTypes, unitTypes, type BuildingType, type UnitType } from './catalog'
import type { Civilization } from './civilizations'
import type { Building, Side, Unit } from './entities'
import { buildingUpgrades } from './buildingUpgrades'

export function unitPower(type: UnitType, civilization: Civilization, veteran: boolean, metallurgy: number): number {
  const base = Math.round(unitTypes[type].power * civilization.power)
  return type === 'worker' ? base : Math.round(base * (veteran ? buildingUpgrades.barracks.power : 1) * metallurgy)
}

export function createBuilding(id: number, type: BuildingType, at: Point, side: Side, finished: boolean): Building {
  const stats = buildingTypes[type]
  return {
    ...position(at), id, type, side, level: 1, radius: stats.radius, progress: finished ? 1 : 0,
    health: finished ? stats.health : Math.round(stats.health * 0.22), maxHealth: stats.health, queue: [],
  }
}

export function createUnit(id: number, type: UnitType, at: Point, side: Side, civilization: Civilization,
  veteran = false, metallurgy = 1): Unit {
  const stats = unitTypes[type]
  const health = veteran ? Math.round(stats.health * buildingUpgrades.barracks.unitHealth) : stats.health
  return {
    ...position(at), id, type, side, radius: type === 'ram' ? 19 : 12, health, maxHealth: health, veteran,
    civilization: civilization.id, activity: 'idle',
    damageReduction: stats.damageReduction,
    speed: Math.round(stats.speed * civilization.speed), power: unitPower(type, civilization, veteran, metallurgy),
    facing: side === 'player' ? -0.8 : 2.3, cooldown: 0,
  }
}

export function buildProgress(building: Building, seconds: number): void {
  const progress = Math.min(1, building.progress + seconds / buildingTypes[building.type].time)
  building.health = Math.min(building.maxHealth,
    building.health + (progress - building.progress) * (building.maxHealth - Math.round(building.maxHealth * 0.22)))
  building.progress = progress
}
