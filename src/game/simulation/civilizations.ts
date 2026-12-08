export type CivilizationId = 'zirve' | 'yesil' | 'kum'

export interface Civilization {
  id: CivilizationId
  name: string
  description: string
  color: string
  speed: number
  power: number
  economy: number
}

export const civilizations: readonly Civilization[] = [
  {
    id: 'zirve',
    name: 'Zirve Hanedanı',
    description: 'Dağ geçitlerini taş kalelerle tutan, disiplinli bir sınır halkı.',
    color: '#aacae5',
    speed: 0.82,
    power: 1.3,
    economy: 1.1,
  },
  {
    id: 'yesil',
    name: 'Yeşil Muhafızlar',
    description: 'Kadim ormanların patikalarında ustalaşmış çevik bir birlik.',
    color: '#b5cb87',
    speed: 1.25,
    power: 1.1,
    economy: 0.85,
  },
  {
    id: 'kum',
    name: 'Kum Konfederasyonu',
    description: 'Vahaları ve ticaret yollarını birbirine bağlayan gezgin şehirler.',
    color: '#eab58b',
    speed: 1.12,
    power: 0.8,
    economy: 1.3,
  },
]

export const modifiers = [
  { key: 'speed', label: 'Birlik hızı' },
  { key: 'power', label: 'Saldırı gücü' },
  { key: 'economy', label: 'Stok, toplama ve üretim hızı' },
] as const
