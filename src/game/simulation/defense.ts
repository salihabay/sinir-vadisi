import { distance } from './battlefield'
import { towerAttack } from './catalog'
import type { Building, Unit } from './entities'
import { buildingUpgrades } from './buildingUpgrades'
import { fortification } from './research'

const upgradedAttack = {
  range: buildingUpgrades.tower.range, damage: buildingUpgrades.tower.damage, interval: buildingUpgrades.tower.interval,
}

export function towerStats(tower: Building, fortified = false) {
  const stats = tower.level === 2 ? upgradedAttack : towerAttack
  return fortified ? { ...stats, range: stats.range + fortification.range, damage: stats.damage * fortification.damage } : stats
}

export function towerTarget(tower: Building, units: readonly Unit[], seconds: number, stats = towerStats(tower)): Unit | undefined {
  if (tower.type !== 'tower' || tower.progress !== 1 || tower.health <= 0) return
  tower.shotCooldown = Math.max(0, (tower.shotCooldown ?? 0) - seconds)
  if (tower.shotCooldown > 0) return

  let nearest: Unit | undefined
  let range = stats.range
  for (const unit of units) {
    if (unit.side === tower.side || unit.health <= 0) continue
    const gap = distance(tower, unit)
    if (gap > range) continue
    nearest = unit
    range = gap
  }
  if (nearest) tower.shotCooldown = stats.interval
  return nearest
}
