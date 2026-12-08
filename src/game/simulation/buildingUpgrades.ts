import type { BuildingType, Cost } from './catalog'
import type { Building } from './entities'

export const buildingUpgrades = {
  town: { cost: { food: 120, wood: 125, gold: 65 }, seconds: 22, health: 2350, trainingTime: 0.8, income: 1.05, population: 12 },
  barracks: { cost: { wood: 110, gold: 70 }, seconds: 17, health: 1120, trainingTime: 0.75, power: 1.12, unitHealth: 1.1 },
  depot: { cost: { wood: 90, gold: 45 }, seconds: 14, health: 680, delivery: 1.3 },
  tower: { cost: { wood: 130, gold: 85 }, seconds: 18, health: 1010, range: 270, damage: 28, interval: 1.15 },
  workshop: { cost: { wood: 110, gold: 65 }, seconds: 16, health: 915, researchTime: 0.7 },
} as const satisfies Record<BuildingType, { cost: Cost; seconds: number; health: number } & Record<string, unknown>>

export function stepUpgrade(building: Building, seconds: number): boolean {
  const job = building.upgrade
  if (!job) return false
  job.left = Math.max(0, job.left - seconds)
  if (job.left > 1e-8) return false
  building.upgrade = undefined
  building.level = 2
  const max = buildingUpgrades[building.type].health
  building.health += max - building.maxHealth
  building.maxHealth = max
  return true
}
