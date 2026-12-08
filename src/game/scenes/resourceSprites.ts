import type Phaser from 'phaser'
import type { Resource } from '../simulation/catalog'
import { preparePainterlySprite, type SpriteFrame } from './painterlySprites'

export const resourceSpriteKey = (type: Resource) => `resource-${type}`
export const forestTreeKey = 'forest-tree'

export const resourceSizes: Record<Resource, { width: number; height: number }> = {
  food: { width: 75, height: 60 },
  wood: { width: 82, height: 98 },
  gold: { width: 79, height: 63 },
}

const frames: Record<Resource, SpriteFrame> = {
  food: [143, 140, 1240, 700],
  wood: [168, 1, 974, 1110],
  gold: [285, 124, 934, 766],
}

export function prepareResourceSprite(textures: Phaser.Textures.TextureManager, type: Resource): void {
  const key = resourceSpriteKey(type)
  preparePainterlySprite(textures, key, frames[type], 256)
}

export function prepareForestTree(textures: Phaser.Textures.TextureManager): void {
  preparePainterlySprite(textures, forestTreeKey, [76, 40, 871, 1362], 256)
}
