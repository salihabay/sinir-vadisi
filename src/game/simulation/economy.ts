import { buildingTypes, resourceKeys, type Cost, type Resource } from './catalog'
import { distance } from './battlefield'
import type { Building, ResourceNode, Unit } from './entities'

export const carryLimit = 12
export const harvestRate = 9

export class Stockpile {
  readonly stock: Record<Resource, number>

  constructor(economy: number) {
    this.stock = { food: Math.round(150 * economy), wood: Math.round(122 * economy), gold: Math.round(52 * economy) }
  }

  canAfford(cost: Cost): boolean {
    return resourceKeys.every((key) => this.stock[key] + 1e-8 >= (cost[key] ?? 0))
  }

  spend(cost: Cost): boolean {
    if (!this.canAfford(cost)) return false
    for (const key of resourceKeys) this.stock[key] -= cost[key] ?? 0
    return true
  }
}

export function dropOff(unit: Unit, buildings: readonly Building[]): Building | undefined {
  return buildings.reduce<Building | undefined>((nearest, building) => {
    if (building.side !== unit.side || building.health <= 0 || building.progress < 1 ||
      !buildingTypes[building.type].accepts) return nearest
    return !nearest || distance(unit, building) < distance(unit, nearest) ? building : nearest
  }, undefined)
}

export function collect(unit: Unit, node: ResourceNode, seconds: number, multiplier: number, capacity = carryLimit): void {
  const take = Math.min(node.remaining, capacity - (unit.cargo?.amount ?? 0), harvestRate * multiplier * seconds)
  if (take <= 0) return
  if (!unit.cargo) unit.cargo = { resource: node.resource, amount: 0 }
  unit.cargo.amount += take
  node.remaining = Math.max(0, node.remaining - take)
}

