import Phaser from 'phaser'
import type { BattleAudio } from '../battleAudio'
import { FogMask } from '../fogMask'
import { distance, map, type Point } from '../simulation/battlefield'
import { resourceKeys } from '../simulation/catalog'
import type { RtsMatch } from '../simulation/RtsMatch'
import { BattlefieldView } from './BattlefieldView'
import { loadControlPointArt, prepareControlPointArt } from './ControlPointView'
import { buildingKinds, buildingSpriteKey, prepareBuildingSprite } from './buildingSprites'
import { sourceTextureKey } from './painterlySprites'
import { forestTreeKey, prepareForestTree, prepareResourceSprite, resourceSpriteKey } from './resourceSprites'
import { TerrainView } from './TerrainView'
import { basicUnitTypes, prepareUnitAtlas, ramSpriteKey, unitAtlasKey, unitAtlasUrl, unitSpriteKey } from './unitSprites'

const clamp = Phaser.Math.Clamp
const minimumZoom = 0.55
const maximumZoom = 1.7

export class ValleyScene extends Phaser.Scene {
  private keys!: Record<'up' | 'left' | 'down' | 'right', Phaser.Input.Keyboard.Key>
  private world!: BattlefieldView
  private terrain!: TerrainView
  private fog!: FogMask
  private fogTexture!: Phaser.Textures.CanvasTexture
  private selectionBox!: Phaser.GameObjects.Graphics
  private drag: { screen: Point; world: Point; extend: boolean } | undefined
  private pointerOverCanvas = false
  private cameraCenter: Point

  constructor(
    private readonly simulation: RtsMatch,
    private readonly onReady: () => void,
    private readonly onUpdate: (seconds: number) => void,
    private readonly onAssetError: () => void,
    private readonly audio: BattleAudio,
  ) {
    super('valley')
    this.cameraCenter = simulation.home
  }

  preload(): void {
    TerrainView.preload(this)
    for (const civilization of this.activeCivilizations) {
      for (const type of buildingKinds) {
        this.load.image(sourceTextureKey(buildingSpriteKey(civilization, type)),
          `${import.meta.env.BASE_URL}art/buildings/${civilization}/${type}.png`)
        this.load.image(sourceTextureKey(buildingSpriteKey(civilization, type, 2)),
          `${import.meta.env.BASE_URL}art/buildings/${civilization}/${type}-level2.webp`)
      }
    }
    for (const type of resourceKeys) {
      this.load.image(sourceTextureKey(resourceSpriteKey(type)), `${import.meta.env.BASE_URL}art/resources/${type}.png`)
    }
    this.load.image(sourceTextureKey(forestTreeKey), `${import.meta.env.BASE_URL}art/resources/forest-tree.png`)
    loadControlPointArt(this)
    for (const { set } of this.unitArt) this.load.image(unitAtlasKey(set), unitAtlasUrl(set))
  }

  create(): void {
    const keys = [...this.activeCivilizations].flatMap((civilization) => buildingKinds.flatMap((type) =>
      [buildingSpriteKey(civilization, type), buildingSpriteKey(civilization, type, 2)]))
    const unitArt = this.unitArt
    const sources = [...keys.map(sourceTextureKey), ...unitArt.map(({ set }) => unitAtlasKey(set)),
      ...resourceKeys.map((type) => sourceTextureKey(resourceSpriteKey(type))), sourceTextureKey(forestTreeKey)]
    if (!TerrainView.ready(this) || sources.some((key) => !this.textures.exists(key)) || !prepareControlPointArt(this)) {
      this.onAssetError()
      return
    }
    for (const key of keys) prepareBuildingSprite(this.textures, key)
    for (const type of resourceKeys) prepareResourceSprite(this.textures, type)
    prepareForestTree(this.textures)
    for (const { set, sprites } of unitArt) prepareUnitAtlas(this, set, sprites)
    this.terrain = new TerrainView(this)
    this.fog = new FogMask()
    this.fog.update(this.simulation.vision.player)
    this.fogTexture = this.textures.addCanvas('valley-fog', this.fog.canvas)!
    this.add.image(0, 0, 'valley-fog').setOrigin(0).setDepth(0.7).setDisplaySize(map.width, map.height)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.textures.remove('valley-fog'))
    this.world = new BattlefieldView(this, this.simulation)
    this.selectionBox = this.add.graphics().setDepth(10)

    this.keys = this.input.keyboard!.addKeys({
      up: 'W', left: 'A', down: 'S', right: 'D',
    }, false) as typeof this.keys
    this.input.mouse?.disableContextMenu()
    this.input.on(Phaser.Input.Events.GAME_OVER, () => { this.pointerOverCanvas = true })
    this.input.on(Phaser.Input.Events.GAME_OUT, () => { this.pointerOverCanvas = false })
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.handlePointer, this)
    this.input.on(Phaser.Input.Events.POINTER_UP, this.handleRelease, this)
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, () => {
      this.drag = undefined
      this.selectionBox.clear()
    })
    this.input.on(Phaser.Input.Events.POINTER_WHEEL, this.handleWheel, this)
    this.input.keyboard!.on('keydown-ESC', () => this.simulation.cancelPlacement())
    this.input.keyboard!.on('keydown-H', this.focusHome, this)

    this.setCamera(this.cameraCenter, 0.94)
    this.terrain.update(this.cameraCenter, this.cameras.main)
    this.world.update(0)
    this.onReady()
  }

  update(_time: number, delta: number): void {
    if (!this.keys) return
    const seconds = Math.min(delta / 1000, 0.05)
    this.simulation.step(seconds)
    if (this.fog.update(this.simulation.vision.player)) this.fogTexture.refresh()
    this.panCamera(seconds)
    this.terrain.update(this.cameraCenter, this.cameras.main)
    const { width, height, zoom } = this.cameras.main
    this.audio.update({ at: this.cameraCenter, width, height, zoom }, this.simulation.visibleStrikes, this.simulation.visibleEvents)
    const pointer = this.input.activePointer
    const cursor = this.screenToWorld(pointer.x, pointer.y)
    this.world.update(seconds, this.pointerOverCanvas ? cursor : undefined)
    this.drawSelection(cursor, pointer)
    this.onUpdate(seconds)
  }

  focusHome(): void {
    this.simulation.selectHome()
    this.focusMap(this.simulation.home)
  }

  focusMap(point: Point): void {
    this.setCamera(point, this.cameras.main.zoom)
  }

  get mapPreview(): HTMLCanvasElement {
    return this.terrain.overview
  }

  get cameraBounds() {
    const { width, height, zoom } = this.cameras.main
    return { x: this.cameraCenter.x - width / (2 * zoom), y: this.cameraCenter.y - height / (2 * zoom),
      width: width / zoom, height: height / zoom }
  }

  private get activeCivilizations() {
    return new Set([this.simulation.civilizationFor('player').id, this.simulation.civilizationFor('rival').id])
  }

  private get unitArt() {
    const specials = new Set([this.simulation.specialUnitFor('player'), this.simulation.specialUnitFor('rival')])
    return [
      ...Array.from(this.activeCivilizations, (civilization) => {
        const set = ramSpriteKey(civilization)
        return { set, sprites: [set] }
      }),
      ...Array.from(this.activeCivilizations, (set) => ({ set, sprites: basicUnitTypes.map((type) => unitSpriteKey(set, type)) })),
      ...Array.from(specials, (set) => ({ set, sprites: [set] })),
    ]
  }

  private handlePointer(pointer: Phaser.Input.Pointer): void {
    if (this.simulation.result) return
    const point = this.screenToWorld(pointer.x, pointer.y)
    if (pointer.rightButtonDown()) {
      const target = this.world.pickUnit(point, 'rival') ?? this.world.pickStructure(point)
      const command = this.simulation.issueOrder(point, target?.id, this.world.pickResource(point)?.id)
      if (command) {
        this.world.confirm(command)
        this.audio.confirm()
      }
    } else if (pointer.leftButtonDown()) {
      this.drag = {
        screen: { x: pointer.x, y: pointer.y },
        world: point,
        extend: (pointer.event as MouseEvent | TouchEvent).shiftKey,
      }
    }
  }

  private handleRelease(pointer: Phaser.Input.Pointer): void {
    if (!this.drag || !pointer.leftButtonReleased()) return
    const { screen, world, extend } = this.drag
    this.drag = undefined
    this.selectionBox.clear()
    const point = this.screenToWorld(pointer.x, pointer.y)
    if (this.simulation.placement) this.simulation.place(point)
    else if (distance(screen, pointer) > 6) this.simulation.selectBox(world, point, extend)
    else {
      const target = this.world.pickUnit(point, 'player') ?? this.world.pickStructure(point)
      this.simulation.selectPoint(point, extend, target?.id)
    }
  }

  private drawSelection(cursor: Point, pointer: Phaser.Input.Pointer): void {
    const box = this.selectionBox.clear()
    if (!this.drag || this.simulation.placement || this.simulation.result || distance(this.drag.screen, pointer) <= 6) return
    const start = this.drag.world
    const x = Math.min(start.x, cursor.x)
    const y = Math.min(start.y, cursor.y)
    const width = Math.abs(start.x - cursor.x)
    const height = Math.abs(start.y - cursor.y)
    box.fillStyle(0xd9e9b1, 0.16).fillRect(x, y, width, height)
      .lineStyle(1.4 / this.cameras.main.zoom, 0xe6edb4).strokeRect(x, y, width, height)
  }

  private handleWheel(pointer: Phaser.Input.Pointer, _objects: unknown[], _dx: number, dy: number): void {
    const camera = this.cameras.main
    const before = this.screenToWorld(pointer.x, pointer.y)
    const zoom = this.clampZoom(camera.zoom * Math.exp(-clamp(dy, -150, 150) * 0.0017))
    this.setCamera({
      x: before.x - (pointer.x - camera.width / 2) / zoom,
      y: before.y - (pointer.y - camera.height / 2) / zoom,
    }, zoom)
  }

  private panCamera(seconds: number): void {
    const camera = this.cameras.main
    const pointer = this.input.activePointer
    const edge = this.pointerOverCanvas && pointer.wasTouch === false
    const margin = 24
    const left = this.keys.left.isDown || (edge && pointer.x < margin)
    const right = this.keys.right.isDown || (edge && pointer.x > camera.width - margin)
    const up = this.keys.up.isDown || (edge && pointer.y < margin)
    const down = this.keys.down.isDown || (edge && pointer.y > camera.height - margin)
    const x = Number(right) - Number(left)
    const y = Number(down) - Number(up)
    const travel = 590 * seconds / (camera.zoom * (Math.hypot(x, y) || 1))
    this.setCamera({
      x: this.cameraCenter.x + x * travel,
      y: this.cameraCenter.y + y * travel,
    }, camera.zoom)
  }

  private screenToWorld(x: number, y: number): Point {
    const camera = this.cameras.main
    return {
      x: this.cameraCenter.x + (x - camera.width / 2) / camera.zoom,
      y: this.cameraCenter.y + (y - camera.height / 2) / camera.zoom,
    }
  }

  private clampZoom(zoom: number): number {
    const camera = this.cameras.main
    const viewportZoom = Math.max(camera.width / (map.width * 0.8), camera.height / (map.height * 0.8))
    return clamp(zoom, Math.min(maximumZoom, Math.max(minimumZoom, viewportZoom)), maximumZoom)
  }

  private setCamera(center: Point, requestedZoom: number): void {
    const camera = this.cameras.main
    const zoom = this.clampZoom(requestedZoom)
    const halfWidth = Math.min(map.width / 2, camera.width / (2 * zoom))
    const halfHeight = Math.min(map.height / 2, camera.height / (2 * zoom))
    this.cameraCenter = {
      x: clamp(center.x, halfWidth, map.width - halfWidth),
      y: clamp(center.y, halfHeight, map.height - halfHeight),
    }
    camera.setZoom(zoom).centerOn(this.cameraCenter.x, this.cameraCenter.y)
  }
}
