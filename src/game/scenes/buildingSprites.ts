import type Phaser from 'phaser'
import type { BuildingType } from '../simulation/catalog'
import type { CivilizationId } from '../simulation/civilizations'
import { preparePainterlySprite, type SpriteFrame } from './painterlySprites'

export const buildingKinds = ['town', 'barracks', 'depot', 'tower', 'workshop'] as const
export const buildingSizes: Record<BuildingType, { width: number; height: number }> = {
  town: { width: 155, height: 154 },
  barracks: { width: 128, height: 123 },
  depot: { width: 105, height: 91 },
  tower: { width: 88, height: 152 },
  workshop: { width: 124, height: 109 },
}
export const buildingLevelScale = { 1: 1, 2: 1.2 } as const

type BaseSpriteKey = `${CivilizationId}-${BuildingType}`
type BuildingSpriteKey = BaseSpriteKey | `${BaseSpriteKey}-level2`
export const buildingSpriteKey = (civilization: CivilizationId, type: BuildingType, level: 1 | 2 = 1): BuildingSpriteKey =>
  level === 2 ? `${civilization}-${type}-level2` : `${civilization}-${type}`

// The frame excludes the transparent margins of each original illustration.
const buildingFrames: Record<BaseSpriteKey, SpriteFrame> = {
  'zirve-town': [189, 8, 1150, 993],
  'zirve-barracks': [133, 49, 1046, 1046],
  'zirve-depot': [114, 143, 1312, 816],
  'zirve-tower': [340, 59, 503, 1233],
  'zirve-workshop': [26, 1, 1470, 1014],
  'yesil-town': [233, 0, 1092, 1002],
  'yesil-barracks': [159, 9, 985, 1170],
  'yesil-depot': [250, 16, 1031, 985],
  'yesil-tower': [223, 1, 580, 1510],
  'yesil-workshop': [13, 6, 1510, 1002],
  'kum-town': [169, 15, 1066, 1061],
  'kum-barracks': [90, 56, 1314, 881],
  'kum-depot': [95, 14, 1359, 941],
  'kum-tower': [261, 10, 493, 1516],
  'kum-workshop': [61, 3, 1411, 989],
}

export function prepareBuildingSprite(textures: Phaser.Textures.TextureManager, key: BuildingSpriteKey): void {
  if (key.endsWith('-level2')) {
    const source = textures.get(`${key}-source`).getSourceImage() as HTMLImageElement
    preparePainterlySprite(textures, key, [0, 0, source.width, source.height])
  } else preparePainterlySprite(textures, key, buildingFrames[key as BaseSpriteKey])
}
