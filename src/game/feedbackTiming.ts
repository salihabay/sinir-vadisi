import { clamp, distance } from './simulation/battlefield'
import type { Strike } from './simulation/entities'

export function strikeFlight(strike: Strike): number {
  return strike.sourceType === 'archer' || strike.sourceType === 'tower' ?
    clamp(distance(strike.from, strike.to) / 760, 0.075, 0.29) : 0
}
