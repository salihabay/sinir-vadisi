export interface OpponentProfile {
  label: string
  decisionEvery: number
  description: string
}

export const opponentTempos = {
  relaxed: { label: 'Basit', decisionEvery: 10, description: 'Daha seyrek karar alır ve daha yavaş gelişir.' },
  standard: { label: 'Standart', decisionEvery: 5, description: 'Orta tempoda gelişir ve tehditlere karşılık verir.' },
  hard: { label: 'Zor', decisionEvery: 2.5, description: 'Daha sık karar alır ve tehditlere daha çabuk karşılık verir.' },
} as const satisfies Record<string, OpponentProfile>

export type OpponentTempo = keyof typeof opponentTempos
export const defaultOpponentTempo: OpponentTempo = 'standard'
