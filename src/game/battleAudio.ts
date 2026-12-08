import { createNoise, makeMaster, synthesize } from './audio/synthesis'
import type { Cue, NoiseColor } from './audio/soundBank'
import { strikeFlight } from './feedbackTiming'
import { clamp, type Point } from './simulation/battlefield'
import type { MatchEvent, Strike } from './simulation/entities'

const attackCues: Record<Strike['sourceType'], Cue> = {
  worker: 'worker-hit', guard: 'sword', archer: 'bow', tower: 'tower-shot',
  'rock-guard': 'shield', 'grove-raider': 'blade', 'sand-rider': 'cavalry', ram: 'ram',
}
const workCues: Record<Extract<MatchEvent, { kind: 'work-stroke' }>['material'], Cue> = {
  wood: 'wood', gold: 'ore', food: 'forage', construction: 'hammer',
}
const voiceLimit = 16
const ambientLimit = 11
const masterLevel = 0.72

interface Listener {
  at: Point
  width: number
  height: number
  zoom: number
}

interface Request {
  cue: Cue
  gain: number
  pan: number
  priority: number
  delay?: number
}

export function spatialMix(point: Point, listener: Listener): { gain: number; pan: number } {
  const dx = point.x - listener.at.x
  const dy = point.y - listener.at.y
  const halfX = Math.max(220, listener.width / (2 * listener.zoom))
  const halfY = Math.max(185, listener.height / (2 * listener.zoom))
  const ratio = Math.hypot(dx / halfX, dy / halfY)
  const edge = clamp((1.65 - ratio) / 0.7, 0, 1)
  const zoomGain = clamp(0.63 + listener.zoom * 0.24, 0.73, 1)
  return {
    gain: edge * zoomGain / (1 + ratio * ratio * 1.9),
    pan: clamp(dx / halfX * 0.75, -0.82, 0.82),
  }
}

export class BattleAudio {
  readonly available = typeof AudioContext !== 'undefined'
  enabled = this.available
  private context?: AudioContext
  private master?: GainNode
  private bank?: Record<NoiseColor, AudioBuffer>
  private readonly voices = new Map<() => void, number>()
  private readonly last = new Map<Cue, number>()

  wake(): void {
    if (!this.enabled || !this.available || this.context?.state === 'running') return
    try {
      if (!this.context) {
        const context = new AudioContext()
        const master = makeMaster(context)
        const bank = createNoise(context)
        master.gain.value = masterLevel
        this.context = context
        this.master = master
        this.bank = bank
      }
      void this.context.resume().catch(() => undefined)
    } catch {
      // Keep the game playable if this device cannot open audio.
    }
  }

  toggle(): boolean {
    if (!this.available) return false
    this.enabled = !this.enabled
    if (this.context && this.master) {
      const now = this.context.currentTime
      this.master.gain.cancelScheduledValues(now)
      this.master.gain.setTargetAtTime(this.enabled ? masterLevel : 0, now, 0.012)
    }
    if (this.enabled) this.wake()
    else this.stopAll()
    return this.enabled
  }

  confirm(): void {
    this.play({ cue: 'command', gain: 0.32, pan: 0, priority: 2 })
  }

  update(listener: Listener, strikes: readonly Strike[], events: readonly MatchEvent[]): void {
    if (!this.ready() || (!strikes.length && !events.length)) return
    const requests: Request[] = []
    const impactDelays = new Map<number, number>()
    for (const strike of strikes) {
      const flight = strikeFlight(strike)
      if (events.length) impactDelays.set(strike.targetId, flight)
      const impact = spatialMix(strike.to, listener)
      requests.push({
        cue: attackCues[strike.sourceType], ...(flight ? spatialMix(strike.from, listener) : impact),
        priority: strike.sourceType === 'ram' ? 2 : 1,
      })
      if (strike.targetKind === 'building' && strike.sourceType !== 'ram') {
        requests.push({ cue: 'structure-hit', ...impact, gain: impact.gain * (strike.sourceType === 'tower' ? 0.9 : 0.66),
          delay: flight, priority: 2 })
      } else if (flight) requests.push({ cue: 'arrow-hit', ...impact, delay: flight, priority: 1 })
    }
    for (const event of events) {
      const mix = spatialMix(event.at, listener)
      switch (event.kind) {
        case 'raid-started':
          requests.push({ cue: 'raid', gain: Math.max(0.53, mix.gain * 0.88), pan: mix.pan * 0.42, priority: 3 })
          break
        case 'work-stroke':
          requests.push({ cue: workCues[event.material], gain: mix.gain * 0.61, pan: mix.pan, priority: 0 })
          break
        case 'unit-defeated':
          requests.push({
            cue: 'fall', gain: mix.gain * (event.type === 'sand-rider' ? 0.96 : 0.72), pan: mix.pan,
            delay: (impactDelays.get(event.id) ?? 0) + 0.025, priority: 1,
          })
          break
        case 'building-destroyed':
          requests.push({
            cue: 'collapse', gain: event.side === 'player' ? Math.max(0.18, mix.gain) : mix.gain, pan: mix.pan,
            delay: (impactDelays.get(event.id) ?? 0) + 0.025, priority: 4,
          })
          break
        case 'building-completed':
        case 'building-upgraded':
        case 'point-captured':
        case 'research-completed':
          if (event.side === 'player') requests.push({ cue: 'complete', gain: Math.max(0.24, mix.gain * 0.72), pan: mix.pan, priority: 2 })
          break
      }
    }
    requests.sort((a, b) => b.priority - a.priority || b.gain - a.gain)
    for (const request of requests) this.play(request)
  }

  stopAll(): void {
    for (const stop of this.voices.keys()) stop()
    this.voices.clear()
    this.last.clear()
  }

  dispose(): void {
    this.stopAll()
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => undefined)
    this.context = undefined
    this.master = undefined
    this.bank = undefined
  }

  private ready(): boolean {
    return this.enabled && this.context?.state === 'running' && !document.hidden
  }

  private play({ cue, gain, pan, priority, delay = 0 }: Request): void {
    if (!this.ready() || gain < 0.028 || (priority <= 1 && this.voices.size >= ambientLimit)) return
    const context = this.context!
    const start = context.currentTime + delay
    const interval = cue === 'raid' || cue === 'collapse' ? 0.24 : cue === 'command' ? 0.05 :
      cue === 'structure-hit' || cue === 'arrow-hit' ? 0.074 : 0.085
    if (context.currentTime - (this.last.get(cue) ?? -1) < interval) return
    if (this.voices.size >= voiceLimit) {
      const quieter = [...this.voices].find(([, value]) => value < priority)
      if (!quieter) return
      quieter[0]()
      this.voices.delete(quieter[0])
    }
    this.last.set(cue, context.currentTime)
    const stop = synthesize(context, this.master!, this.bank!, cue, start, gain, pan, () => this.voices.delete(stop))
    this.voices.set(stop, priority)
  }
}
