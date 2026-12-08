import type { SpecialUnitType } from './simulation/catalog'

export function specialUnitArtUrl(type: SpecialUnitType): string {
  return `${import.meta.env.BASE_URL}art/units/${type}.png`
}
