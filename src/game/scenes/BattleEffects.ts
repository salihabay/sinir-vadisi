import Phaser from 'phaser'
import { strikeFlight } from '../feedbackTiming'
import type { Point } from '../simulation/battlefield'
import type { CommandConfirmation, MatchEvent, Strike } from '../simulation/entities'

const commandColors: Record<CommandConfirmation['kind'], number> = {
  move: 0xeed7a0, gather: 0xaad98e, attack: 0xf7a394, rally: 0x9ccfe6, build: 0xeab877,
}
const strikeColors: Record<Strike['sourceType'], number> = {
  worker: 0xe5c79d, guard: 0xffe0a7, archer: 0xffe3a4, tower: 0xfbd4a2,
  'rock-guard': 0xb8d9ee, 'grove-raider': 0xd7f4a0, 'sand-rider': 0xffae68, ram: 0xf0c380,
}
const brushKey = 'battle-soft-brush'
const dustKey = 'battle-dust-brush'
const maxTrails = 72
const renderedImpacts = 16
const renderedArrows = 20
const maxBursts = 14
const maxCommands = 4
const maxStamps = 128
const maxCollapses = 8
const collapseLife = 7
const collapseBodyLife = 0.56
const tau = Math.PI * 2
const lerp = Phaser.Math.Linear

type Trail = { strike: Strike; age: number; flight: number; impacted: boolean }
type Burst = { at: Point; age: number; life: number; scale: number; seed: number; complete: boolean; upgrade: boolean }
type Marker = CommandConfirmation & { age: number }
type Collapse = { id: number; at: Point; age: number; scale: number; seed: number }
type BuildingHit = { age: number; strength: number; angle: number }

function append<T>(items: T[], item: T, limit: number): void {
  if (items.length === limit) items.shift()
  items.push(item)
}

export class BattleEffects {
  private readonly lines: Phaser.GameObjects.Graphics
  private readonly debris: Phaser.GameObjects.Graphics
  private readonly heavy: Phaser.GameObjects.Text
  private readonly stamps: Phaser.GameObjects.Image[] = []
  private readonly trails: Trail[] = []
  private readonly bursts: Burst[] = []
  private readonly commands: Marker[] = []
  private readonly flashes = new Set<number>()
  private readonly buildingHits = new Map<number, BuildingHit>()
  private readonly collapses: Collapse[] = []
  private heavyAge = 0
  private heavyY = 0
  private heavyPoint?: Point
  private stampCount = 0
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(private readonly scene: Phaser.Scene, private readonly inSight: (point: Point) => boolean) {
    this.lines = scene.add.graphics().setDepth(7.5)
    this.debris = scene.add.graphics().setDepth(1.05)
    this.heavy = scene.add.text(0, 0, 'Ağır darbe', {
      font: '600 13px system-ui', color: '#ffe1a8', stroke: '#382a1c', strokeThickness: 3,
    }).setOrigin(0.5, 1).setDepth(9).setVisible(false)

    const brush = scene.textures.createCanvas(brushKey, 64, 64)!
    const context = brush.getContext()
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(255,255,255,0.96)')
    gradient.addColorStop(0.36, 'rgba(255,255,255,0.63)')
    gradient.addColorStop(0.72, 'rgba(255,255,255,0.19)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 64, 64)
    brush.refresh()
    const dust = scene.textures.createCanvas(dustKey, 128, 128)!
    const wash = dust.getContext()
    for (let i = 0; i < 24; i++) {
      const angle = i * 2.39996
      const spread = 5 + i % 7 * 4
      const x = 64 + Math.cos(angle) * spread, y = 63 + Math.sin(angle) * spread * 0.84
      const radius = 19 + i % 5 * 4
      const puff = wash.createRadialGradient(x, y, 0, x, y, radius)
      puff.addColorStop(0, 'rgba(255,255,255,0.36)')
      puff.addColorStop(0.52, 'rgba(255,255,255,0.24)')
      puff.addColorStop(1, 'rgba(255,255,255,0)')
      wash.fillStyle = puff
      wash.fillRect(x - radius, y - radius, radius * 2, radius * 2)
    }
    dust.refresh()
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.textures.remove(brushKey)
      scene.textures.remove(dustKey)
    })
  }

  confirm(command: CommandConfirmation): void {
    append(this.commands, { ...command, age: 0 }, maxCommands)
  }

  isFlashing(id: number): boolean {
    return !this.reduced && this.flashes.has(id)
  }

  buildingMotion(id: number): { x: number; y: number; angle: number; alpha: number } {
    const fall = this.collapses.find((collapse) => collapse.id === id)
    const hit = this.buildingHits.get(id)
    if (fall && fall.age >= 0) {
      const t = Math.min(1, fall.age / collapseBodyLife)
      return { x: this.reduced ? 0 : Math.sin(t * 32) * (1 - t) * 6, y: this.reduced ? 0 : t * t * 43,
        angle: this.reduced ? 0 : t * 12, alpha: 1 - t ** 1.45 }
    }
    if (!hit || this.reduced) return { x: 0, y: 0, angle: 0, alpha: 1 }
    const decay = 1 - hit.age / 0.24
    const shake = Math.cos(hit.age * 53) * decay ** 2 * hit.strength
    return { x: Math.cos(hit.angle) * shake, y: Math.sin(hit.angle) * shake * 0.55, angle: shake * 0.48, alpha: 1 }
  }

  keepsBuilding(id: number): boolean {
    return this.collapses.some((fall) => fall.id === id && fall.age < collapseBodyLife)
  }

  update(seconds: number, strikes: readonly Strike[], events: readonly MatchEvent[]): void {
    if (!strikes.length && !events.length && !this.trails.length && !this.bursts.length && !this.commands.length &&
      !this.heavyAge && !this.stampCount && !this.lines.commandBuffer.length && !this.collapses.length &&
      !this.debris.commandBuffer.length && !this.buildingHits.size) return
    this.lines.clear()
    this.debris.clear()
    const previousStampCount = this.stampCount
    this.stampCount = 0
    this.flashes.clear()
    for (const [id, hit] of this.buildingHits) {
      hit.age += seconds
      if (hit.age >= 0.24) this.buildingHits.delete(id)
    }
    for (const strike of strikes) {
      if (!this.visible(strike.from) && !this.visible(strike.to)) continue
      const flight = strikeFlight(strike)
      append(this.trails, { strike, age: 0, flight, impacted: false }, maxTrails)
    }
    events.forEach((event) => this.onEvent(event, strikes))
    // Give large collapse clouds first access to the pooled brush sprites.
    for (let i = this.collapses.length - 1; i >= 0; i--) {
      const fall = this.collapses[i]
      fall.age += seconds
      if (fall.age >= collapseLife) this.collapses.splice(i, 1)
      else if (fall.age >= 0 && this.visible(fall.at) && this.inSight(fall.at)) this.drawCollapse(fall)
    }
    this.drawTrails(seconds)
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const burst = this.bursts[i]
      burst.age += seconds
      if (burst.age >= burst.life) this.bursts.splice(i, 1)
      else if (this.visible(burst.at) && this.inSight(burst.at)) this.drawBurst(burst)
    }
    for (let i = this.commands.length - 1; i >= 0; i--) {
      const command = this.commands[i]
      command.age += seconds
      if (command.age >= 0.65) this.commands.splice(i, 1)
      else this.drawCommand(command)
    }
    for (let i = this.stampCount; i < previousStampCount; i++) this.stamps[i].setVisible(false)
    this.heavyAge = Math.max(0, this.heavyAge - seconds)
    this.heavy.setVisible(this.heavyAge > 0 && !!this.heavyPoint && this.inSight(this.heavyPoint))
    if (this.heavyAge > 0) this.heavy.setY(this.heavyY - (this.reduced ? 0 : (1 - this.heavyAge / 0.68) * 15))
      .setAlpha(Math.min(1, this.heavyAge * 4))
  }

  private onEvent(event: MatchEvent, strikes: readonly Strike[]): void {
    if (event.kind === 'raid-started' || event.kind === 'work-stroke') return
    const upgrade = event.kind === 'building-upgraded' || event.kind === 'point-captured'
    const complete = upgrade || event.kind === 'building-completed' || event.kind === 'research-completed'
    const building = event.kind !== 'unit-defeated'
    const visible = this.visible(event.at)
    if (!visible || !this.inSight(event.at)) return
    if (event.kind === 'building-destroyed') {
      let fatal: Strike | undefined
      for (const strike of strikes) if (strike.targetId === event.id) fatal = strike
      const scale = event.type === 'town' ? 1.28 : event.type === 'depot' ? 0.85 : 1
      append(this.collapses, {
        id: event.id, at: event.at, age: fatal ? -strikeFlight(fatal) : 0, scale, seed: event.id * 2.39,
      }, maxCollapses)
      return
    }
    append(this.bursts, {
      at: event.at, age: 0, life: upgrade ? 0.9 : complete ? 0.6 : building ? 0.95 : 0.48,
      scale: upgrade ? 88 : complete ? 35 : building ? 58 : 22, seed: event.id * 2.3, complete, upgrade,
    }, maxBursts)
  }

  private drawTrails(seconds: number): void {
    const impacts: Trail[] = []
    let arrows = 0
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const trail = this.trails[i]
      const { strike, flight } = trail
      trail.age += seconds
      const age = trail.age - flight
      const duration = strike.targetKind === 'building' ? 0.49 : 0.33
      if (age >= duration) {
        this.trails.splice(i, 1)
        continue
      }
      const color = strikeColors[strike.sourceType]
      if (age < 0) {
        if (arrows < renderedArrows && this.inSight(strike.from) && this.inSight(strike.to)) {
          this.drawArrow(strike, trail.age / flight, color)
          arrows++
        }
        continue
      }
      if (!this.inSight(strike.to)) continue
      if (!trail.impacted) {
        trail.impacted = true
        if (strike.targetKind === 'building') {
          const strength = strike.sourceType === 'ram' ? 7.8 : strike.sourceType === 'tower' ? 4.3 : 3.1
          const angle = Math.atan2(strike.to.y - strike.from.y, strike.to.x - strike.from.x)
          this.buildingHits.set(strike.targetId, {
            age: 0, strength: Math.max(strength, this.buildingHits.get(strike.targetId)?.strength ?? 0), angle,
          })
        }
        if (this.visible(strike.to)) {
          if (strike.damage >= 24 && strike.side === 'player' && this.heavyAge === 0) {
            this.heavyAge = 0.68
            this.heavyPoint = strike.to
            this.heavyY = strike.to.y - (strike.targetKind === 'building' ? 60 : 43)
            this.heavy.setPosition(strike.to.x, this.heavyY)
          }
        }
      }
      if (age < (strike.targetKind === 'building' ? 0.15 : 0.105)) this.flashes.add(strike.targetId)
      if (this.visible(strike.to)) impacts.push(trail)
    }
    // Preserve the strongest impacts when the screen fills up, while every hit still updates its target.
    if (impacts.length > renderedImpacts) {
      const priority = ({ strike }: Trail) => (strike.sourceType === 'ram' ? 4 : 0) +
        (strike.targetKind === 'building' ? 2 : 0) + (strike.damage >= 24 ? 1 : 0)
      impacts.sort((a, b) => priority(b) - priority(a))
    }
    for (let i = 0; i < Math.min(renderedImpacts, impacts.length); i++) {
      const trail = impacts[i]
      const { strike, flight } = trail
      const duration = strike.targetKind === 'building' ? 0.49 : 0.33
      const age = trail.age - flight
      const alpha = 1 - age / duration
      const size = strike.sourceType === 'ram' && strike.targetKind === 'building' ? 77 : strike.targetKind === 'building' ? 49 : 29
      const x = strike.to.x
      const y = strike.to.y - (strike.targetKind === 'building' ? 12 : 16)
      this.drawImpact(strike, { x, y }, age / duration, size, strikeColors[strike.sourceType], alpha, !!flight)
    }
  }

  private drawImpact(strike: Strike, at: Point, t: number, size: number, color: number, alpha: number, ranged: boolean): void {
    const { x, y } = at
    const heading = Math.atan2(strike.to.y - strike.from.y, strike.to.x - strike.from.x)
    const heavy = strike.sourceType === 'ram' || strike.sourceType === 'tower' || strike.damage >= 24
    const fade = alpha ** 1.5
    this.stamp(x, y, size * (1.18 + t * 0.85), color, fade * 0.62)
    this.stamp(x + Math.cos(heading) * size * 0.16, y - 4, size * 0.62, 0xffeed0, fade * 0.72)
    for (let ring = 0; ring < (heavy ? 3 : 2); ring++) {
      const width = size * (0.32 + t * (1.7 + ring * 0.22) + ring * 0.16)
      this.lines.lineStyle(2.2 - ring * 0.45, color, fade * (0.74 - ring * 0.16))
        .strokeEllipse(x, y + ring * 4, width, width * (0.35 + ring * 0.06))
    }
    const count = this.reduced ? 6 : this.trails.length > 38 ? 18 : heavy ? 32 : 20
    for (let group = 0; group < 3; group++) {
      this.lines.lineStyle(group === 0 ? 1.9 : 1, group === 0 ? 0xfff1d1 : color, fade * (0.56 + group * 0.14)).beginPath()
      for (let i = group; i < count; i += 3) {
        const seed = strike.sourceId * 0.79 + i * 2.39996
        const angle = heading + seed
        const travel = size * (0.07 + 0.68 * t) * (0.48 + 0.52 * Math.abs(Math.sin(seed * 2.7)))
        const dx = Math.cos(angle), dy = Math.sin(angle)
        const px = x + dx * travel
        const py = y + dy * travel * 0.7 - t * (4 + i % 5 * 2)
        this.lines.moveTo(px, py).lineTo(px + dx * (3 + i % 6) * alpha, py + dy * (3 + i % 5) * alpha)
      }
      this.lines.strokePath()
    }
    if (!ranged && !this.reduced && t < 0.64) {
      for (let arc = 0; arc < (heavy ? 4 : 3); arc++) {
        this.lines.lineStyle(3.5 - arc * 0.6, arc ? color : 0xffefd4, fade * (0.79 - arc * 0.13))
          .beginPath().arc(x - Math.cos(heading) * 10, y - Math.sin(heading) * 8, size * (0.36 + arc * 0.13 + t * 0.24),
            heading - 0.94 + arc * 0.09, heading + 0.92 - arc * 0.07).strokePath()
      }
    }
  }

  private drawArrow(strike: Strike, t: number, color: number): void {
    const x = lerp(strike.from.x, strike.to.x, t)
    const fromY = strike.from.y - (strike.sourceType === 'tower' ? 76 : 18)
    const y = lerp(fromY, strike.to.y - 16, t) - Math.sin(t * Math.PI) * 13
    const angle = Math.atan2(strike.to.y - 16 - fromY, strike.to.x - strike.from.x)
    const dx = Math.cos(angle)
    const dy = Math.sin(angle)
    const strong = strike.sourceType === 'tower'
    const length = strong ? 48 : 33
    const w = strong ? 1.45 : 1
    for (let i = 1; i <= (this.reduced ? 3 : 11); i++) {
      const trail = i * (length / 10)
      const sway = Math.sin(i * 2.4 + t * 7) * i * 0.44
      const px = x - dx * trail + dy * sway, py = y - dy * trail - dx * sway
      this.lines.lineStyle((2.8 - i * 0.14) * w, i % 3 ? color : 0xffedc4, 0.71 * (1 - i / 13))
        .lineBetween(px, py, px + dx * (5 + i % 3), py + dy * (5 + i % 3))
    }
    if (this.trails.length < 45) this.stamp(x - dx * 12, y - dy * 12, strong ? 34 : 22, color, 0.46)
    this.lines.lineStyle(3.2, 0x846038, 0.55).lineBetween(x - dx * 23, y - dy * 23, x, y)
      .lineStyle(1.5, color, 0.93).lineBetween(x - dx * 16, y - dy * 16, x, y)
      .fillStyle(0xfff0c1, 0.92).fillCircle(x, y, 1.7)
  }

  private drawCollapse(fall: Collapse): void {
    const { x, y } = fall.at
    const time = fall.age
    const size = fall.scale
    const debrisFade = Math.min(1, (collapseLife - time) / 2)
    this.debris.fillStyle(0x342717, debrisFade * 0.37).fillEllipse(x, y + 7, 116 * size, 70 * size)
    this.debris.fillStyle(0x47382a, debrisFade * 0.23).fillEllipse(x + 13, y - 10, 155 * size, 81 * size)
    const dustFade = Math.max(0, 1 - time / 2.9)
    if (time < 1.2) {
      const energy = 1 - time / 1.2
      for (let i = 0; i < 4; i++) {
        const spread = size * (62 + time * (116 + 18 * i) + i * 14)
        this.lines.lineStyle(3 - i * 0.5, i % 2 ? 0xceac78 : 0xffdfa3, energy ** 2 * (0.83 - i * 0.13))
          .strokeEllipse(x, y + 12, spread, spread * 0.52)
      }
    }
    if (dustFade > 0) {
      const clouds = this.reduced ? 7 : Math.min(24, Math.floor(96 / this.collapses.length))
      for (let i = 0; i < clouds; i++) {
        const seed = fall.seed + i * 2.39996
        const lift = i % 3
        const spread = size * (13 + (24 + 12 * lift) * (1 - Math.exp(-time * 3))) * (0.72 + (i % 7) * 0.12)
        const cx = x + Math.cos(seed) * spread + time * (lift - 1) * 5
        const cy = y + Math.sin(seed) * spread * 0.57 - size * lift * (12 + time * 11)
        const width = size * (42 + (i % 6) * 9 + time * (12 + lift * 8))
        const tint = lift === 0 ? 0x8e7966 : lift === 1 ? 0xc1a480 : 0xe8c89b
        this.stamp(cx, cy, width, tint, dustFade ** 1.36 * (lift === 1 ? 0.39 : 0.29), dustKey)
      }
      if (time < 0.38) {
        this.stamp(x, y - 32 * size, 160 * size, 0xffda9a, (1 - time / 0.38) ** 2 * 0.76)
      }
    }
    for (let i = 0; i < (this.reduced ? 13 : 38); i++) {
      const seed = fall.seed + i * 2.39996
      const stop = 0.42 + (i % 9) * 0.085
      const t = Math.min(1, time / stop)
      const scatter = size * (16 + (i % 11) * 7) * (1 - (1 - t) ** 2)
      const px = x + Math.cos(seed) * scatter, ground = y + Math.sin(seed) * scatter * 0.68
      const lift = this.reduced ? 0 : 4 * t * (1 - t) * (18 + i % 9 * 6) * size
      const py = ground - lift
      const width = size * (1.8 + i % 5 * 0.85)
      const tint = i % 4 === 0 ? 0xd8b388 : i % 3 === 0 ? 0x725741 : 0xa4896e
      const layer = t < 1 ? this.lines : this.debris
      layer.fillStyle(tint, debrisFade * 0.95).fillTriangle(px - width, py + width * 0.48,
        px + width * 0.35, py - width, px + width, py + width * 0.7)
      if (lift > 3 && i % 2 === 0) {
        this.lines.lineStyle(1.5, 0xffdb9d, (1 - t) * 0.86)
          .lineBetween(px, py, px - Math.cos(seed) * 8, py + 5)
      }
    }
  }

  private drawBurst(burst: Burst): void {
    const t = burst.age / burst.life
    const fade = (1 - t) ** 1.8
    const count = this.reduced ? 2 : burst.scale > 40 ? 6 : 4
    const color = burst.upgrade ? 0xffdc85 : burst.complete ? 0xf3d498 : 0xccad80
    for (let i = 0; i < count; i++) {
      const angle = burst.seed + tau * i / count
      const spread = burst.scale * (0.19 + (this.reduced ? 0.14 : t * 0.72))
      const x = burst.at.x + Math.cos(angle) * spread
      const y = burst.at.y + Math.sin(angle) * spread * 0.55 - t * 13
      this.stamp(x, y, burst.scale * (0.55 + t * 0.74), color, fade * (burst.complete ? 0.31 : 0.49))
      if (burst.upgrade && !this.reduced) {
        const sparkY = y - Math.sin(t * Math.PI / 2) * (35 + i * 5)
        this.lines.lineStyle(1.6, 0xffebba, fade * 0.94).lineBetween(x, sparkY, x + 2, sparkY - 4)
      }
    }
    this.lines.lineStyle(1.4, color, fade * 0.52)
      .strokeEllipse(burst.at.x, burst.at.y, burst.scale * (0.45 + t * 1.7), burst.scale * (0.25 + t * 0.75))
    if (burst.upgrade) {
      this.stamp(burst.at.x, burst.at.y - 45, 115, color, fade * 0.66)
      this.lines.lineStyle(2.4, color, fade * 0.84).strokeEllipse(burst.at.x, burst.at.y + 8, 75 + t * 106, 26 + t * 44)
    }
  }

  private drawCommand(marker: Marker): void {
    const { x, y } = marker.at
    const t = marker.age / 0.65
    const alpha = 1 - t ** 1.65
    const radius = this.reduced ? 16 : 12 + 13 * (1 - (1 - t) ** 2)
    const color = commandColors[marker.kind]
    this.lines.fillStyle(0x302816, alpha * 0.25).fillEllipse(x, y, radius * 2, radius * 1.1)
      .lineStyle(2, color, alpha).strokeEllipse(x, y, radius * 2, radius * 1.1)
    if (marker.kind === 'attack') {
      this.lines.lineBetween(x - 6, y - 6, x + 6, y + 6).lineBetween(x - 6, y + 6, x + 6, y - 6)
    } else if (marker.kind === 'gather') {
      this.lines.strokePoints([{ x, y: y - 6 }, { x: x + 6, y }, { x, y: y + 6 }, { x: x - 6, y }], true)
    } else {
      this.lines.strokePoints([{ x: x - 5, y: y - 2 }, { x, y: y + 3 }, { x: x + 5, y: y - 2 }])
    }
  }

  private stamp(x: number, y: number, size: number, color: number, alpha: number, texture = brushKey): void {
    if (this.stampCount >= maxStamps) return
    let image = this.stamps[this.stampCount]
    if (!image) {
      image = this.scene.add.image(0, 0, texture).setDepth(7)
      this.stamps.push(image)
    } else if (image.texture.key !== texture) image.setTexture(texture)
    this.stampCount++
    image.setPosition(x, y).setDisplaySize(size, size * 0.82).setTint(color).setAlpha(alpha).setVisible(true)
  }

  private visible(point: Point): boolean {
    const view = this.scene.cameras.main.worldView
    return point.x >= view.left - 90 && point.x <= view.right + 90 &&
      point.y >= view.top - 90 && point.y <= view.bottom + 90
  }
}
