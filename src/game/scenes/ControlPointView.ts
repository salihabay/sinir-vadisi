import Phaser from 'phaser'
import { controlRadius, type ControlPoint } from '../simulation/controlPoints'
import type { Side } from '../simulation/entities'
import type { Vision } from '../simulation/vision'
import { painterlyFrame, preparePainterlySprite, sourceTextureKey } from './painterlySprites'

const key = 'ancient-obelisk'
const green = 0xbce6cf
const red = 0xf29a83
const neutral = 0xe9ca8b
const color = (side?: Side) => side === 'player' ? green : side === 'rival' ? red : neutral

export function loadControlPointArt(scene: Phaser.Scene): void {
  scene.load.image(sourceTextureKey(key), `${import.meta.env.BASE_URL}art/ancient-obelisk.webp`)
}

export function prepareControlPointArt(scene: Phaser.Scene): boolean {
  if (!scene.textures.exists(sourceTextureKey(key))) return false
  const source = scene.textures.get(sourceTextureKey(key)).getSourceImage()
  preparePainterlySprite(scene.textures, key, [0, 0, source.width, source.height], 512)
  return true
}

export class ControlPointView {
  private readonly ring: Phaser.GameObjects.Graphics
  private readonly art: Phaser.GameObjects.Image
  private readonly label: Phaser.GameObjects.Text
  private readonly container: Phaser.GameObjects.Container
  private revision = -1

  constructor(scene: Phaser.Scene, private readonly point: ControlPoint) {
    this.ring = scene.add.graphics()
    this.art = scene.add.image(0, 18, key, painterlyFrame).setOrigin(0.5, 1)
    this.art.setScale(Math.min(78 / this.art.width, 110 / this.art.height))
    this.label = scene.add.text(0, 29, '', {
      font: '600 13px system-ui', color: '#fff0d4', backgroundColor: '#172119', padding: { x: 6, y: 3 },
    }).setOrigin(0.5)
    this.container = scene.add.container(point.x, point.y, [this.ring, this.art, this.label]).setDepth(1.15).setVisible(false)
  }

  update(vision: Vision): void {
    if (this.revision === vision.revision) return
    this.revision = vision.revision
    const memory = vision.controlPoints.get(this.point.id)
    this.container.setVisible(!!memory)
    if (!memory) return
    const lit = vision.sees(memory)
    this.container.setAlpha(lit ? 1 : 0.55)
    const tint = lit && memory.contested ? 0xffe0ac : color(memory.owner)
    this.ring.clear().fillStyle(tint, 0.08).fillCircle(0, 0, controlRadius)
      .lineStyle(2, tint, 0.70).strokeCircle(0, 0, controlRadius)
      .fillStyle(0x141e16, 0.45).fillEllipse(0, 9, 73, 32)
    if (lit && memory.progress > 0) {
      this.ring.lineStyle(5, color(memory.capturing), 0.95).beginPath()
        .arc(0, 0, controlRadius, -Math.PI / 2, (memory.progress * 2 - 0.5) * Math.PI).strokePath()
    }
    const status = lit && memory.contested ? 'Çekişmeli' : memory.owner === 'player' ? 'Bizim' :
      memory.owner === 'rival' ? 'Rakip' : 'Tarafsız'
    const text = `${memory.name} · ${status}`
    if (this.label.text !== text) this.label.setText(text)
  }
}
