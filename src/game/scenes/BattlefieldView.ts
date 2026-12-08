import Phaser from 'phaser'
import { buildingTypes, resourceNames, unitTypes } from '../simulation/catalog'
import { distance, type Point } from '../simulation/battlefield'
import type { Building, CommandConfirmation, ResourceNode, Side, Unit } from '../simulation/entities'
import type { RtsMatch } from '../simulation/RtsMatch'
import { BattleEffects } from './BattleEffects'
import { ControlPointView } from './ControlPointView'
import { buildingLevelScale, buildingSizes, buildingSpriteKey } from './buildingSprites'
import { painterlyFrame } from './painterlySprites'
import { forestTreeKey, resourceSizes, resourceSpriteKey } from './resourceSprites'
import { ramWheelOrigin, unitAnimationKey, unitSpriteKey, unitSpriteSizes, type UnitMotion, type UnitSpriteKey } from './unitSprites'

const rivalColor = 0xe49a80
const ramWheelY = 11
const resourceColors = { food: 0xec9d7d, wood: 0xc4db88, gold: 0xffd98c } as const
const labelStyle = {
  fontFamily: 'system-ui, sans-serif', fontSize: '13px', color: '#fff0d4',
  backgroundColor: '#172119', padding: { x: 6, y: 3 },
}

interface StructureView {
  building: Building
  level: Building['level']
  container: Phaser.GameObjects.Container
  art: Phaser.GameObjects.Image
  scaffold: Phaser.GameObjects.Graphics
  selection: Phaser.GameObjects.Graphics
  status: Phaser.GameObjects.Graphics
}

interface UnitView {
  unit: Unit
  key: UnitSpriteKey
  container: Phaser.GameObjects.Container
  selection: Phaser.GameObjects.Graphics
  body: Phaser.GameObjects.Sprite
  overlay: Phaser.GameObjects.Graphics
  motion: UnitMotion
  motionTime: number
  bob: number
  lunge: number
}

interface ResourceView {
  node: ResourceNode
  container: Phaser.GameObjects.Container
  art: Phaser.GameObjects.Image
  label?: Phaser.GameObjects.Text
  scale: number
  remaining: number
}

interface ForestView {
  nodes: ResourceNode[]
  center: Point
  label: Phaser.GameObjects.Text
}

export class BattlefieldView {
  private readonly structures = new Map<number, StructureView>()
  private readonly troops = new Map<number, UnitView>()
  private readonly resourceViews: ResourceView[]
  private readonly forests: ForestView[]
  private readonly effects: BattleEffects
  private readonly controlViews: ControlPointView[]
  private readonly resourceBars: Phaser.GameObjects.Graphics
  private readonly towerRange: Phaser.GameObjects.Graphics
  private readonly placement: Phaser.GameObjects.Graphics
  private readonly teamColor: number

  constructor(private readonly scene: Phaser.Scene, private readonly match: RtsMatch) {
    this.teamColor = Phaser.Display.Color.HexStringToColor(match.civilization.color).color
    this.resourceBars = scene.add.graphics().setDepth(2)
    this.towerRange = scene.add.graphics().setDepth(1)
    this.placement = scene.add.graphics().setDepth(2)
    this.effects = new BattleEffects(scene, (point) => match.vision.player.sees(point))
    this.controlViews = match.controlPoints.map((point) => new ControlPointView(scene, point))
    this.resourceViews = match.nodes.map((node) => this.createResource(node))
    this.forests = this.createForestLabels()
  }

  update(seconds: number, cursor?: Point): void {
    this.effects.update(seconds, this.match.visibleStrikes, this.match.visibleEvents)
    this.drawResources()
    for (const view of this.controlViews) view.update(this.match.vision.player)
    this.drawBuildings()
    this.drawUnits(seconds)
    this.drawPlacement(cursor)
  }

  confirm(command: CommandConfirmation): void {
    this.effects.confirm(command)
  }

  pickStructure(point: Point): Building | undefined {
    let picked: Building | undefined
    for (const { building, art } of this.structures.values()) {
      if (building.health <= 0 || (building.side === 'rival' && !this.match.vision.player.sees(building))) continue
      if (picked && picked.y > building.y) continue
      if (this.hitsArt(point, building, art)) picked = building
    }
    return picked
  }

  pickUnit(point: Point, side: Side): Unit | undefined {
    let picked: Unit | undefined
    for (const { unit, body } of this.troops.values()) {
      if (unit.side === side && (side === 'player' || this.match.vision.player.sees(unit)) &&
        this.hitsArt(point, unit, body)) picked = unit
    }
    return picked
  }

  pickResource(point: Point): ResourceNode | undefined {
    let picked: ResourceNode | undefined
    const known = this.match.vision.player.resources
    for (const { node, art, container } of this.resourceViews) {
      const memory = known.get(node.id)
      if (!container.visible || !memory?.remaining || (picked && picked.y > node.y)) continue
      if (this.hitsArt(point, node, art)) picked = memory
    }
    if (picked) return picked
    const forest = this.forests.find(({ nodes, label }) => label.visible &&
      (nodes.some((node) => known.get(node.id)?.remaining && distance(node, point) < 62) ||
        label.getBounds().contains(point.x, point.y)))
    return forest?.nodes.reduce<ResourceNode | undefined>((nearest, node) => {
      const memory = known.get(node.id)
      if (!memory?.remaining) return nearest
      return !nearest || distance(node, point) < distance(nearest, point) ? memory : nearest
    }, undefined)
  }

  private hitsArt(point: Point, anchor: Point, artwork: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): boolean {
    const x = Math.floor((point.x - anchor.x - artwork.x) / artwork.scaleX + artwork.displayOriginX)
    const y = Math.floor((point.y - anchor.y - artwork.y) / artwork.scaleY + artwork.displayOriginY)
    const sampleX = artwork.flipX ? artwork.width - 1 - x : x
    return (this.scene.textures.getPixelAlpha(sampleX, y, artwork.texture.key, artwork.frame.name) ?? 0) >= 48
  }

  private createResource(node: ResourceNode): ResourceView {
    const tree = node.forest !== undefined
    const color = resourceColors[node.resource]
    const art = this.scene.add.image(0, tree ? 9 : 17, tree ? forestTreeKey : resourceSpriteKey(node.resource), painterlyFrame)
      .setOrigin(0.5, 1).setFlipX(node.id % 2 === 1)
    const { width, height } = tree ? { width: 63, height: 95 + (node.id % 4) * 5 } : resourceSizes[node.resource]
    const scale = Math.min(width / art.width, height / art.height)
    art.setScale(scale)
    const ground = this.scene.add.graphics().fillStyle(0x1b2417, tree ? 0.29 : 0.45)
      .fillEllipse(0, 7, node.radius * 2.26, node.radius * 1.31)
    if (!tree) ground.lineStyle(1.5, color, 0.76).strokeEllipse(0, 7, node.radius * 2.16, node.radius * 1.22)
    const container = this.scene.add.container(node.x, node.y, [ground, art]).setDepth(1.2 + node.y / 5200)
    const label = tree ? undefined : this.scene.add.text(node.x, node.y + 37, `${resourceNames[node.resource]} · ${node.name}`, labelStyle)
      .setOrigin(0.5).setDepth(2)
    return { node, art, container, label, scale, remaining: node.remaining }
  }

  private createForestLabels(): ForestView[] {
    const groups = new Map<number, ResourceNode[]>()
    for (const node of this.match.nodes) {
      if (node.forest === undefined) continue
      const group = groups.get(node.forest)
      if (group) group.push(node)
      else groups.set(node.forest, [node])
    }
    return [...groups.values()].map((nodes) => {
      const center = { x: 0, y: 0 }
      for (const node of nodes) {
        center.x += node.x / nodes.length
        center.y += node.y / nodes.length
      }
      const label = this.scene.add.text(center.x, Math.max(...nodes.map((node) => node.y)) + 27, 'Orman · Odun', labelStyle)
        .setOrigin(0.5).setDepth(2)
      return { nodes, center, label }
    })
  }

  private drawResources(): void {
    const viewport = this.scene.cameras.main.worldView
    const visible = (point: Point) => point.x >= viewport.left - 110 && point.x <= viewport.right + 110 &&
      point.y >= viewport.top - 110 && point.y <= viewport.bottom + 125
    this.resourceBars.clear()
    const vision = this.match.vision.player
    for (const view of this.resourceViews) {
      const { node, art, container, label, scale } = view
      const known = vision.resources.get(node.id)
      const show = !!known && visible(node) && (known.remaining > 0 || node.resource !== 'wood')
      if (container.visible !== show) {
        container.setVisible(show)
        label?.setVisible(show)
      }
      if (!show || !known) continue
      const lit = vision.sees(node)
      container.setAlpha(lit ? 1 : 0.52)
      label?.setAlpha(lit ? 1 : 0.58)
      const tree = node.forest !== undefined
      const ratio = known.remaining / known.total
      if (view.remaining !== known.remaining) {
        view.remaining = known.remaining
        if (node.resource === 'wood') art.setScale(scale * (0.68 + ratio * 0.32)).setAlpha(0.58 + ratio * 0.42)
        else if (!known.remaining) art.setAlpha(0.38)
      }
      if (lit && (!tree || ratio < 1)) {
        this.bar(this.resourceBars, node.x, node.y + (tree ? 14 : 50), tree ? 23 : 47, ratio, resourceColors[node.resource])
      }
    }
    for (const { nodes, center, label } of this.forests) {
      const known = nodes.filter((node) => (vision.resources.get(node.id)?.remaining ?? 0) > 0)
      const show = visible(center) && known.length > 0
      if (label.visible !== show) label.setVisible(show)
      if (show) {
        label.setPosition(known.reduce((x, node) => x + node.x / known.length, 0),
          Math.max(...known.map((node) => node.y)) + 27)
        label.setAlpha(known.some((node) => vision.sees(node)) ? 1 : 0.58)
      }
    }
  }

  private createStructure(building: Building): StructureView {
    const color = building.side === 'player' ? this.teamColor : rivalColor
    const level = building.level
    const visualScale = buildingLevelScale[level]
    const texture = buildingSpriteKey(this.match.civilizationFor(building.side).id, building.type, level)
    const art = this.scene.add.image(0, 22, texture, painterlyFrame).setOrigin(0.5, 1)
    const { width, height } = buildingSizes[building.type]
    art.setScale(Math.min(width / art.width, height / art.height) * visualScale)
    if (building.side === 'rival') art.setTint(0xffd1bd)

    const name = building.id === this.match.rivalBase.id ? 'Rakip Karakol' :
      (building.side === 'rival' ? 'Rakip ' : '') + buildingTypes[building.type].name
    const ringY = 10
    const ringXRadius = building.radius * 1.27 * visualScale
    const ringYRadius = building.radius * 0.68 * visualScale
    const baseRing = this.scene.add.graphics()
      .lineStyle(2, color, 0.84).strokeEllipse(0, ringY, ringXRadius * 2, ringYRadius * 2)
    const scaffold = this.scene.add.graphics()
    const selection = this.scene.add.graphics()
    const frontArc = Array.from({ length: 19 }, (_, index) => {
      const angle = index * Math.PI / 18
      return { x: Math.cos(angle) * ringXRadius, y: ringY + Math.sin(angle) * ringYRadius }
    })
    selection.lineStyle(5, 0x2a291e, 0.84).strokePoints(frontArc)
      .lineStyle(2.5, 0xffe5a1).strokePoints(frontArc).setVisible(false)
    const label = this.scene.add.text(0, ringYRadius + 17, level === 2 ? `${name} · Sv. 2` : name, {
      ...labelStyle, color: building.side === 'rival' ? '#ffd4be' : labelStyle.color,
    }).setOrigin(0.5)
    const status = this.scene.add.graphics()
    const container = this.scene.add.container(building.x, building.y, [baseRing, art, scaffold, selection, label, status])
      .setDepth(3 + building.y / 3500)
    return { building, level, container, art, scaffold, selection, status }
  }

  private drawBuildings(): void {
    this.towerRange.clear()
    const vision = this.match.vision.player
    const visible = this.match.buildings.filter((building) => building.side === 'player' || vision.sees(building))
    const known = [...visible, ...[...vision.buildings.values()].filter((building) => !vision.sees(building))]
    const live = new Set(known.map(({ id }) => id))
    for (const [id, view] of this.structures) {
      if (live.has(id)) continue
      if (this.effects.keepsBuilding(id) && vision.sees(view.building)) {
        const motion = this.effects.buildingMotion(id)
        view.art.setPosition(motion.x, 22 + motion.y).setAngle(motion.angle).setAlpha(motion.alpha)
        view.status.setVisible(false)
        view.selection.setVisible(false)
        view.scaffold.setVisible(false)
        if (this.effects.isFlashing(id)) view.art.setTint(0xffe1ba)
        continue
      }
      view.container.destroy()
      this.structures.delete(id)
    }
    for (const building of known) {
      let view = this.structures.get(building.id)
      if (!view || view.level !== building.level) {
        view?.container.destroy()
        view = this.createStructure(building)
        this.structures.set(building.id, view)
      }
      view.building = building
      const { art, scaffold, selection, status } = view
      const lit = building.side === 'player' || vision.sees(building)
      view.container.setAlpha(lit ? 1 : 0.5)
      if (lit) this.flash(art, building.id, building.side === 'rival' ? 0xffd1bd : 0xffffff)
      else if (art.tintFill) art.setTint(0xffd1bd)
      const ready = building.progress === 1
      const motion = lit ? this.effects.buildingMotion(building.id) : undefined
      art.setPosition(motion?.x ?? 0, 22 + (motion?.y ?? 0)).setAngle(motion?.angle ?? 0)
        .setAlpha(ready ? 1 : 0.32 + building.progress * 0.54)
      scaffold.clear()
      if (!ready) {
        const width = building.radius * 1.32
        scaffold.fillStyle(0x4e3c2a, 0.66).fillRoundedRect(-width / 2, -4, width, 23, 3)
        scaffold.lineStyle(2, 0xd9bc86).strokeRoundedRect(-width / 2, -4, width, 23, 3)
        scaffold.lineBetween(-width / 2, 18, width / 2, -4).lineBetween(-width / 2, -4, width / 2, 18)
      }
      status.clear()
      const selected = this.match.selection.has(building.id)
      selection.setVisible(selected)
      if (selected && ready && building.type === 'tower') {
        const { range } = this.match.towerStats(building)
        this.towerRange.fillStyle(0xf2d692, 0.09).fillCircle(building.x, building.y, range)
          .lineStyle(2, 0xf2d692, 0.72).strokeCircle(building.x, building.y, range)
      }
      if (lit) {
        const scale = buildingLevelScale[building.level]
        const y = building.radius * 0.68 * scale + 30
        this.bar(status, 0, y, 63 * scale, ready ? building.health / building.maxHealth : building.progress,
          !ready ? 0xf0d399 : building.side === 'rival' ? rivalColor : this.teamColor)
        if (building.upgrade && building.side === 'player') {
          this.bar(status, 0, y + 7, 63, 1 - building.upgrade.left / building.upgrade.duration, 0xf6cf78)
        }
      }
      if (selected && building.rally) {
        const x = building.rally.x - building.x
        const y = building.rally.y - building.y
        status.lineStyle(2, 0xf5d89d, 0.56).lineBetween(0, 6, x, y)
        status.fillStyle(0xf5d89d).fillTriangle(x, y, x + 13, y - 10, x, y - 17)
      }
    }
  }

  private createUnit(unit: Unit): UnitView {
    const color = unit.side === 'player' ? this.teamColor : rivalColor
    const key = unitSpriteKey(unit.civilization, unit.type)
    const size = unitSpriteSizes[unit.type]
    const isRam = unit.type === 'ram'
    const body = this.scene.add.sprite(0, isRam ? ramWheelY : 8, key, 'idle').setOrigin(0.5, isRam ? ramWheelOrigin : 1)
    body.setScale(size / (isRam ? body.width : body.height))
    const ringWidth = isRam ? 79 : unit.type === 'sand-rider' ? 47 : 32
    const base = this.scene.add.graphics()
    if (isRam) {
      base.fillStyle(0x111a12, 0.16).fillEllipse(0, 3, 69, 15)
        .fillStyle(0x111a12, 0.17).fillEllipse(0, 4, 55, 12)
    } else base.fillStyle(0x111a12, 0.59).fillEllipse(0, 5, ringWidth + 4, 22)
    base.lineStyle(2, color, 0.94).strokeEllipse(0, isRam ? 0 : 4, ringWidth, isRam ? 23 : 19)
    const selection = this.scene.add.graphics().lineStyle(2, 0xffeac0)
      .strokeEllipse(0, isRam ? 0 : 5, ringWidth + 9, isRam ? 31 : 28)
    const overlay = this.scene.add.graphics()
    const container = this.scene.add.container(unit.x, unit.y, [base, selection, body, overlay]).setDepth(5)
    return { unit, key, container, selection, body, overlay, motion: 'idle', motionTime: 0, bob: 0, lunge: 0 }
  }

  private animateUnit(view: UnitView, seconds: number, struck: boolean): void {
    const { unit, body, key } = view
    const striking = struck || (view.motion === 'strike' && body.anims.isPlaying)
    const motion = striking ? 'strike' : this.match.result ? 'idle' :
      unit.activity === 'moving' ? 'walk' : unit.activity === 'working' ? 'work' : 'idle'
    if (motion !== view.motion || struck) {
      view.motion = motion
      view.motionTime = 0
      if (motion === 'idle') {
        body.anims.stop()
        body.setFrame('idle')
      } else {
        body.play(unitAnimationKey(key, motion))
      }
    }
    view.motionTime += seconds
    const horizontal = Math.cos(unit.facing)
    if (Math.abs(horizontal) > 0.1) body.setFlipX(horizontal < 0)
    const strideRate = Phaser.Math.Clamp(unit.speed / unitTypes.guard.speed, 0.73, 1.55)
    body.anims.timeScale = motion === 'walk' ? strideRate : 1
    if (unit.type === 'ram') {
      // Compress the painted suspension around the wheel anchor instead of lifting the cart.
      const compression = motion === 'walk' ? Math.sin(view.motionTime * strideRate * Math.PI * 4) ** 2 * 0.010 :
        motion === 'strike' ? Math.sin(Math.min(1, view.motionTime * 4) * Math.PI) * 0.012 : 0
      body.setScale(body.scaleX, body.scaleX * (1 - compression))
      return
    }
    const bob = motion === 'walk' ? Math.sin(view.motionTime * strideRate * Math.PI * 4) ** 2 *
      (unit.type === 'sand-rider' ? 3 : 1.8) : 0
    const hit = motion === 'strike' ? Math.sin(Math.min(1, view.motionTime * 3.7) * Math.PI) *
      (unit.type === 'archer' ? -2 : 4.5) : 0
    const work = motion === 'work' ? Math.sin(view.motionTime * Math.PI * 3.5) ** 2 * 2 : 0
    const blend = 1 - Math.exp(-seconds * 27)
    view.bob = Phaser.Math.Linear(view.bob, bob, blend)
    view.lunge = Phaser.Math.Linear(view.lunge, hit + work, blend)
    body.setPosition(horizontal * view.lunge, 8 - view.bob + Math.sin(unit.facing) * view.lunge * 0.55)
  }

  private drawUnits(seconds: number): void {
    const live = new Set<number>()
    const struck = new Set(this.match.visibleStrikes.map(({ sourceId }) => sourceId))
    for (const unit of this.match.units) {
      if (unit.side === 'rival' && !this.match.vision.player.sees(unit)) continue
      live.add(unit.id)
      let view = this.troops.get(unit.id)
      if (!view) {
        view = this.createUnit(unit)
        this.troops.set(unit.id, view)
      }
      const selected = this.match.selection.has(unit.id)
      const { container, selection, body, overlay } = view
      container.setPosition(unit.x, unit.y)
      selection.setVisible(selected)
      this.animateUnit(view, seconds, struck.has(unit.id))
      this.flash(body, unit.id, 0xffffff)
      overlay.clear()
      if (selected || unit.health < unit.maxHealth) {
        this.bar(overlay, 0, 3 - body.displayHeight, 28, unit.health / unit.maxHealth, unit.side === 'player' ? this.teamColor : rivalColor)
      }
      if (unit.cargo) overlay.fillStyle(resourceColors[unit.cargo.resource]).fillCircle(10, -9, 4)
    }
    for (const [id, view] of this.troops) {
      if (live.has(id)) continue
      view.container.destroy()
      this.troops.delete(id)
    }
  }

  private drawPlacement(cursor?: Point): void {
    this.placement.clear()
    if (!cursor || !this.match.placement) return
    const radius = buildingTypes[this.match.placement].radius
    const color = this.match.canPlace(cursor) ? 0xd0e899 : 0xef9a80
    this.placement.fillStyle(color, 0.22).fillCircle(cursor.x, cursor.y, radius)
      .lineStyle(2, color, 0.92).strokeCircle(cursor.x, cursor.y, radius)
  }

  private flash(art: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, id: number, normal: number): void {
    const hit = this.effects.isFlashing(id)
    if (hit && !art.tintFill) art.setTintFill(0xf2cfa2)
    else if (!hit && art.tintFill) art.setTint(normal)
  }

  private bar(g: Phaser.GameObjects.Graphics, x: number, y: number, width: number, ratio: number, color: number): void {
    g.fillStyle(0x141d14, 0.95).fillRect(x - width / 2, y, width, 5)
    g.fillStyle(color, 0.96).fillRect(x - width / 2 + 1, y + 1, (width - 2) * ratio, 3)
  }
}
