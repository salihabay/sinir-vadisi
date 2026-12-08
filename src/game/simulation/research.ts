import type { Cost } from './catalog'
import type { Stockpile } from './economy'
import type { Building, Side } from './entities'
import { buildingUpgrades } from './buildingUpgrades'

export const metallurgyPower = 1.1
export const logisticsCapacity = 16
export const fortification = { range: 20, damage: 1.15 } as const

export const technologies = {
  tools: { level: 1, name: 'Gelişmiş Aletler', description: '%20 daha hızlı kaynak toplama.', seconds: 24, cost: { food: 85, gold: 42 } },
  drill: { level: 1, name: 'Talim Düzeni', description: 'Kışlada %15 daha kısa eğitim.', seconds: 27, cost: { food: 62, gold: 65 } },
  metallurgy: { level: 2, name: 'Dövme Çelik', description: 'Mevcut ve yeni askerlere +%10 saldırı.', seconds: 34, cost: { food: 95, gold: 95 } },
  logistics: { level: 2, name: 'Yük Ustalığı', description: 'İşçiler 16 kaynak taşıyabilir.', seconds: 30, cost: { wood: 90, gold: 70 } },
  fortification: { level: 2, name: 'Tahkimat', description: 'Tüm kulelere +20 menzil ve +%15 hasar.', seconds: 38, cost: { wood: 120, gold: 95 } },
} as const satisfies Record<string, { level: 1 | 2; name: string; description: string; seconds: number; cost: Cost }>

export type Technology = keyof typeof technologies
export const technologyKeys = Object.keys(technologies) as Technology[]

export class Research {
  private readonly unlocked: Record<Side, Set<Technology>> = { player: new Set(), rival: new Set() }

  complete(side: Side, tech: Technology): boolean {
    return this.unlocked[side].has(tech)
  }

  restore(side: Side, technologies: readonly Technology[]): void {
    this.unlocked[side] = new Set(technologies)
  }

  active(buildings: readonly Building[], side: Side, tech: Technology): boolean {
    return buildings.some((building) => building.side === side && building.health > 0 && building.research?.tech === tech)
  }

  canStart(buildings: readonly Building[], workshop: Building, tech: Technology, stock: Stockpile): boolean {
    return workshop.type === 'workshop' && workshop.health > 0 && workshop.progress === 1 &&
      workshop.level >= technologies[tech].level && !workshop.research &&
      !this.complete(workshop.side, tech) && !this.active(buildings, workshop.side, tech) &&
      stock.canAfford(technologies[tech].cost)
  }

  start(buildings: readonly Building[], workshop: Building, tech: Technology, stock: Stockpile): boolean {
    if (!this.canStart(buildings, workshop, tech, stock) || !stock.spend(technologies[tech].cost)) return false
    const duration = this.duration(workshop, tech)
    workshop.research = { tech, left: duration, duration }
    return true
  }

  duration(workshop: Building, tech: Technology): number {
    return technologies[tech].seconds * (workshop.level === 2 ? buildingUpgrades.workshop.researchTime : 1)
  }

  step(workshop: Building, seconds: number): Technology | undefined {
    const job = workshop.research
    if (!job) return
    job.left = Math.max(0, job.left - seconds)
    if (job.left > 1e-8) return
    workshop.research = undefined
    this.unlocked[workshop.side].add(job.tech)
    return job.tech
  }
}
