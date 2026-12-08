import type Phaser from 'phaser'
import { isSpecialUnit, type SpecialUnitType, type UnitType } from '../simulation/catalog'
import type { CivilizationId } from '../simulation/civilizations'
import { sourceTextureKey, type SpriteFrame } from './painterlySprites'
import { ramWheelBaselines, unitAtlasFrames } from './unitAtlasFrames'

export const basicUnitTypes = ['worker', 'guard', 'archer'] as const
export type BasicUnitType = (typeof basicUnitTypes)[number]
export type RamSpriteKey = `${CivilizationId}-ram`
export type UnitArtSet = CivilizationId | SpecialUnitType | RamSpriteKey
export type UnitSpriteKey = `${CivilizationId}-${BasicUnitType | 'ram'}` | SpecialUnitType

export const unitSpriteKey = (civilization: CivilizationId, type: UnitType): UnitSpriteKey =>
  isSpecialUnit(type) ? type : `${civilization}-${type}`
export const ramSpriteKey = (civilization: CivilizationId): RamSpriteKey => `${civilization}-ram`
export const unitAtlasKey = (set: UnitArtSet) => sourceTextureKey(`units-${set}`)
export const unitAtlasUrl = (set: UnitArtSet) => {
  const filename = set === 'zirve-ram' ? 'ram.webp' : set.endsWith('-ram') ? `${set}.webp` : `${set}.png`
  return `${import.meta.env.BASE_URL}art/units/animation/${filename}`
}

const atlasCell = 256
const atlasPadding = 9
const ramCell = 512
const ramPadding = 18
const ramGroundRow = ramCell - 2 * ramPadding
const ramEdgePadding = 3
const ramFrameHeight = ramGroundRow + ramEdgePadding
export const ramWheelOrigin = ramGroundRow / ramFrameHeight

export const unitSpriteSizes: Record<UnitType, number> = {
  worker: 45, guard: 51, archer: 48,
  'rock-guard': 54, 'grove-raider': 53, 'sand-rider': 66, ram: 102,
}

const poses = ['idle', 'stride-a', 'stride-b', 'action'] as const
export type UnitMotion = 'idle' | 'walk' | 'work' | 'strike'
export type UnitPoseFrames = readonly [SpriteFrame, SpriteFrame, SpriteFrame, SpriteFrame]

export const unitAnimationKey = (key: UnitSpriteKey, motion: UnitMotion) => `${key}-${motion}`

export function prepareUnitAtlas(scene: Phaser.Scene, set: UnitArtSet, keys: readonly UnitSpriteKey[]): void {
  const sourceKey = unitAtlasKey(set)
  const source = scene.textures.get(sourceKey).getSourceImage() as HTMLImageElement
  for (const key of keys) {
    const crops = unitAtlasFrames[key]
    const wheelBaselines = key.endsWith('-ram') ? ramWheelBaselines[key as RamSpriteKey] : undefined
    const cell = wheelBaselines ? ramCell : atlasCell
    const pad = wheelBaselines ? ramPadding : atlasPadding
    const box = cell - pad * 2
    const scale = box / Math.max(...crops.map(([, , width, height]) => Math.max(width, height)))
    const atlas = scene.textures.createCanvas(key, cell * 2, cell * 2)!
    const context = atlas.getContext()
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    poses.forEach((pose, index) => {
      const [sx, sy, width, height] = crops[index]
      const frameX = (index % 2) * cell
      const frameY = Math.floor(index / 2) * cell
      const outputWidth = Math.round(width * scale)
      const outputX = frameX + Math.round((cell - outputWidth) / 2)
      if (wheelBaselines) {
        const baseline = wheelBaselines[index]
        const outputBaseline = baseline * scale
        const sourceHeight = baseline + ramEdgePadding / scale
        context.drawImage(source, sx, sy, width, sourceHeight, outputX, frameY + ramGroundRow - outputBaseline,
          outputWidth, outputBaseline + ramEdgePadding)
        atlas.add(pose, 0, frameX, frameY, cell, ramFrameHeight)
        return
      }
      const outputHeight = Math.round(height * scale)
      context.drawImage(source, sx, sy, width, height,
        outputX, frameY + cell - pad - outputHeight, outputWidth, outputHeight)
      atlas.add(pose, 0, frameX, frameY, cell, cell)
    })
    atlas.refresh()
    registerUnitAnimations(scene, key)
  }
  scene.textures.remove(sourceKey)
}

function registerUnitAnimations(scene: Phaser.Scene, key: UnitSpriteKey): void {
  const isRam = key.endsWith('-ram')
  const clips: Record<Exclude<UnitMotion, 'idle'>, { poses: readonly (typeof poses)[number][]; rate: number; repeat: number }> = {
    walk: { poses: ['stride-a', 'idle', 'stride-b', 'idle'], rate: isRam ? 5 : 8, repeat: -1 },
    work: { poses: ['idle', 'action', 'action', 'idle'], rate: 7, repeat: -1 },
    strike: { poses: ['action', 'action', 'idle'], rate: isRam ? 7 : 11, repeat: 0 },
  }
  for (const motion of ['walk', 'work', 'strike'] as const) {
    const clip = clips[motion]
    scene.anims.create({
      key: unitAnimationKey(key, motion),
      frames: clip.poses.map((frame) => ({ key, frame })),
      frameRate: clip.rate,
      repeat: clip.repeat,
    })
  }
}
