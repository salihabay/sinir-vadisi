import Phaser from 'phaser'
import { clamp, map, type Point } from '../simulation/battlefield'
import { TerrainMaterials, terrainMaterialKeys, terrainOverviewScale } from './terrainMaterials'

const tileSize = 384
const detailDensity = 2
const gutter = 2
const minimumDetailZoom = 0.58
const cacheSize = 24
const terrainUrl = `${import.meta.env.BASE_URL}art/terrain/`
const overviewKey = 'valley-terrain-overview'

interface Tile {
  key: string
  x: number
  y: number
}

export class TerrainView {
  readonly overview: HTMLCanvasElement
  private readonly materials: TerrainMaterials
  private readonly tiles = new Map<string, Phaser.GameObjects.Image>()
  private desired = new Set<string>()
  private pending: Tile[] = []
  private lastBounds = ''

  static preload(scene: Phaser.Scene): void {
    for (const key of terrainMaterialKeys) scene.load.image(key, `${terrainUrl}${key}.webp`)
  }

  static ready(scene: Phaser.Scene): boolean {
    return terrainMaterialKeys.every((key) => scene.textures.exists(key))
  }

  constructor(private readonly scene: Phaser.Scene) {
    const [grass, earth] = terrainMaterialKeys.map((key) => scene.textures.get(key).getSourceImage() as HTMLImageElement)
    this.materials = new TerrainMaterials(grass, earth, detailDensity)
    this.overview = this.materials.paint(0, 0, map.width, map.height, terrainOverviewScale)
    scene.textures.addCanvas(overviewKey, this.overview)
    scene.add.image(0, 0, overviewKey).setOrigin(0).setDepth(-2).setDisplaySize(map.width, map.height)

    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const key of this.tiles.keys()) scene.textures.remove(key)
      scene.textures.remove(overviewKey)
      this.tiles.clear()
    })
  }

  update(center: Point, camera: Phaser.Cameras.Scene2D.Camera): void {
    const detailed = camera.zoom >= minimumDetailZoom
    const halfWidth = camera.width / (2 * camera.zoom) + 36
    const halfHeight = camera.height / (2 * camera.zoom) + 36
    const left = clamp(Math.floor((center.x - halfWidth) / tileSize), 0, map.width / tileSize - 1)
    const right = clamp(Math.floor((center.x + halfWidth) / tileSize), 0, map.width / tileSize - 1)
    const top = clamp(Math.floor((center.y - halfHeight) / tileSize), 0, map.height / tileSize - 1)
    const bottom = clamp(Math.floor((center.y + halfHeight) / tileSize), 0, map.height / tileSize - 1)
    const bounds = detailed ? `${left},${right},${top},${bottom}` : 'overview'
    if (bounds !== this.lastBounds) {
      this.lastBounds = bounds
      this.desired.clear()
      this.pending = []
      if (detailed) {
        for (let row = top; row <= bottom; row++) {
          for (let col = left; col <= right; col++) {
            const key = `valley-terrain-${col}-${row}`
            this.desired.add(key)
            const existing = this.tiles.get(key)
            if (existing) {
              this.tiles.delete(key)
              this.tiles.set(key, existing)
            } else {
              this.pending.push({ key, x: col * tileSize, y: row * tileSize })
            }
          }
        }
        const distanceToCenter = ({ x, y }: Tile) => (x + tileSize / 2 - center.x) ** 2 + (y + tileSize / 2 - center.y) ** 2
        this.pending.sort((a, b) => distanceToCenter(a) - distanceToCenter(b))
      }
      for (const [key, image] of this.tiles) image.setVisible(this.desired.has(key))
      this.trimCache()
    }

    const tile = this.pending.shift()
    if (tile) {
      this.addTile(tile)
      this.trimCache()
    }
  }

  private trimCache(): void {
    const limit = Math.max(cacheSize, this.desired.size)
    for (const [key, image] of this.tiles) {
      if (this.tiles.size <= limit) break
      if (this.desired.has(key)) continue
      image.destroy()
      this.scene.textures.remove(key)
      this.tiles.delete(key)
    }
  }

  private addTile(tile: Tile): void {
    // Overlap by a few texels so subpixel camera movement cannot expose tile edges.
    const x = Math.max(0, tile.x - gutter)
    const y = Math.max(0, tile.y - gutter)
    const width = Math.min(map.width, tile.x + tileSize + gutter) - x
    const height = Math.min(map.height, tile.y + tileSize + gutter) - y
    const art = this.materials.paint(x, y, width, height, detailDensity)
    this.scene.textures.addCanvas(tile.key, art)
    const image = this.scene.add.image(x, y, tile.key).setOrigin(0).setDepth(-1).setDisplaySize(width, height)
    this.tiles.set(tile.key, image)
  }
}
