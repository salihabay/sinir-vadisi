import type Phaser from 'phaser'

export const painterlyFrame = 'artwork'
export const sourceTextureKey = (key: string) => `${key}-source`
export type SpriteFrame = readonly [x: number, y: number, width: number, height: number]

export function preparePainterlySprite(textures: Phaser.Textures.TextureManager, key: string, frame: SpriteFrame, size = 512): void {
  const sourceKey = sourceTextureKey(key)
  const source = textures.get(sourceKey).getSourceImage() as HTMLImageElement
  const [x, y, width, height] = frame
  // A power-of-two texture keeps mipmaps available when zoomed out.
  const sheet = textures.createCanvas(key, size, size)!
  const padding = size / 32
  const scale = (size - 2 * padding) / Math.max(width, height)
  const targetWidth = Math.round(width * scale)
  const targetHeight = Math.round(height * scale)
  const context = sheet.getContext()
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, x, y, width, height, padding, padding, targetWidth, targetHeight)
  sheet.add(painterlyFrame, 0, padding, padding, targetWidth, targetHeight)
  sheet.refresh()
  textures.remove(sourceKey)
}
