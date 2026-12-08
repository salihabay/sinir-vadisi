import type { CivilizationId } from './civilizations'

export const resourceNames = { food: 'Yiyecek', wood: 'Odun', gold: 'Altın' } as const
export type Resource = keyof typeof resourceNames
export type Cost = Partial<Record<Resource, number>>
export const resourceKeys = Object.keys(resourceNames) as Resource[]

export const unitTypes = {
  worker: {
    name: 'İşçi', description: 'Kaynak taşır ve bina kurar.',
    health: 60, speed: 119, power: 4, damageReduction: 0, range: 22, interval: 1.18, time: 7, cost: { food: 48 },
  },
  guard: {
    name: 'Muhafız', description: 'Yakın dövüş birliği.',
    health: 114, speed: 122, power: 17, damageReduction: 0, range: 24, interval: 1.08, time: 11, cost: { food: 52, gold: 24 },
  },
  archer: {
    name: 'Okçu', description: 'Uzaktan saldırır.',
    health: 73, speed: 112, power: 13, damageReduction: 0, range: 135, interval: 1.31, time: 13, cost: { wood: 46, gold: 32 },
  },
  'rock-guard': {
    name: 'Kaya Kalkanlı', description: 'Ağır piyade. Yüksek canı ve hasar azaltmasıyla cepheyi tutar.',
    health: 198, speed: 87, power: 15, damageReduction: 0.20, range: 24, interval: 1.35, time: 16, cost: { food: 76, gold: 42 },
  },
  'grove-raider': {
    name: 'Koruluk Akıncısı', description: 'Çevik orman birliği. Hızlı vurur ve çabuk mevzi değiştirir.',
    health: 86, speed: 151, power: 12, damageReduction: 0, range: 25, interval: 0.73, time: 12, cost: { food: 58, wood: 25, gold: 27 },
  },
  'sand-rider': {
    name: 'Kum Atlısı', description: 'Süvari. Yüksek hızı ve güçlü vuruşuyla baskın yapar, hat yarar.',
    health: 132, speed: 164, power: 30, damageReduction: 0, range: 31, interval: 1.24, time: 15, cost: { food: 80, gold: 45 },
  },
  ram: {
    name: 'Kuşatma Koçbaşı', description: 'Sv. 2 Kışlada üretilir. Yavaş ilerler ve yapılara ağır hasar verir.',
    health: 235, speed: 64, power: 7, damageReduction: 0.12, range: 31, interval: 2.35, time: 28, cost: { wood: 150, gold: 95 },
  },
} as const

export type UnitType = keyof typeof unitTypes

export const specialUnits = {
  zirve: 'rock-guard',
  yesil: 'grove-raider',
  kum: 'sand-rider',
} as const satisfies Record<CivilizationId, UnitType>

export type SpecialUnitType = (typeof specialUnits)[CivilizationId]

export function isSpecialUnit(type: UnitType): type is SpecialUnitType {
  return Object.values(specialUnits).some((special) => special === type)
}

export const buildingTypes = {
  town: { name: 'Köy Merkezi', description: 'İşçi üretir ve kaynak teslim alır.', radius: 52, health: 1800, time: 0, cost: {}, accepts: true, trains: ['worker'] },
  barracks: { name: 'Kışla', description: 'Muhafız, okçu ve medeniyete özel birlik üretir.', radius: 46, health: 850, time: 11, cost: { wood: 105 }, accepts: false, trains: ['guard', 'archer'] },
  depot: { name: 'Depo', description: 'Kaynakları yakında teslim alır.', radius: 37, health: 500, time: 8, cost: { wood: 65 }, accepts: true, trains: [] },
  tower: { name: 'Savunma Kulesi', description: 'Menziline giren rakip birliklere otomatik ok atar.', radius: 38, health: 760, time: 14, cost: { wood: 105, gold: 42 }, accepts: false, trains: [] },
  workshop: { name: 'Atölye', description: 'Toplama ve asker eğitimini geliştiren araştırmalar yapar.', radius: 42, health: 675, time: 12, cost: { wood: 95, gold: 30 }, accepts: false, trains: [] },
} as const satisfies Record<string, {
  name: string; description: string; radius: number; health: number; time: number; cost: Cost; accepts: boolean; trains: readonly UnitType[]
}>

export type BuildingType = keyof typeof buildingTypes
export type Buildable = Exclude<BuildingType, 'town'>
export const buildable = ['barracks', 'depot', 'tower', 'workshop'] as const
export const populationLimit = 36

export const towerAttack = { range: 220, interval: 1.35, damage: 20 }
