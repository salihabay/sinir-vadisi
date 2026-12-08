import { map, type Point } from '../simulation/battlefield'
import { buildable, unitTypes, type Buildable, type Resource, type UnitType } from '../simulation/catalog'
import { civilizations, type CivilizationId } from '../simulation/civilizations'
import type { ControlPoint } from '../simulation/controlPoints'
import type { Building, MatchEvent, ResourceNode, Side, Strike, Unit } from '../simulation/entities'
import { technologies, type Technology } from '../simulation/research'

export const protocolVersion = 1
export const roomCodePattern = /^[A-HJ-NP-Z2-9]{6}$/
export const reconnectMs = 30_000
export const snapshotMs = 100
export const otherSide = (side: Side): Side => side === 'player' ? 'rival' : 'player'

export interface MatchSetup {
  seed: number
  factions: Record<Side, CivilizationId>
  side: Side
}

export type Command =
  | { kind: 'order'; ids: number[]; point: Point; entity?: number; resource?: number }
  | { kind: 'stop'; ids: number[] }
  | { kind: 'build'; ids: number[]; point: Point; type: Buildable }
  | { kind: 'train'; building: number; type: UnitType }
  | { kind: 'upgrade'; building: number }
  | { kind: 'research'; building: number; tech: Technology }

export type Hello =
  | { kind: 'create'; civ: CivilizationId }
  | { kind: 'join'; code: string; civ: CivilizationId }
  | { kind: 'resume'; code: string; token: string }

export type ClientMessage =
  | (Hello & { version: number })
  | { kind: 'command'; command: Command }
  | { kind: 'leave' | 'ping' | 'ready' }

export interface Snapshot {
  tick: number
  units: Unit[]
  buildings: Building[]
  bases: Building[]
  remembered: Building[]
  resources: ResourceNode[]
  points: ControlPoint[]
  sight: number[]
  stock: Record<Resource, number>
  research: Technology[]
  strikes: Strike[]
  events: MatchEvent[]
  result?: 'victory' | 'defeat'
  finish?: 'left' | 'timeout'
}

export type ServerMessage =
  | { kind: 'room'; code: string; token: string }
  | { kind: 'start'; setup: MatchSetup; state: Snapshot }
  | { kind: 'state'; state: Snapshot }
  | { kind: 'presence'; opponent: boolean; running: boolean }
  | { kind: 'error'; message: string }
  | { kind: 'rejected' | 'pong' }

export function matchRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const id = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0
const ids = (value: unknown): value is number[] => Array.isArray(value) && value.length > 0 && value.length <= 64 && value.every(id)
const point = (value: unknown): value is Point => object(value) && typeof value.x === 'number' && typeof value.y === 'number' &&
  Number.isFinite(value.x) && Number.isFinite(value.y) && value.x >= 0 && value.x <= map.width && value.y >= 0 && value.y <= map.height
const civilization = (value: unknown) => civilizations.some(({ id }) => id === value)

function validCommand(value: unknown): value is Command {
  if (!object(value)) return false
  switch (value.kind) {
    case 'order': return ids(value.ids) && point(value.point) && (value.entity === undefined || id(value.entity)) &&
      (value.resource === undefined || value.resource === 0 || id(value.resource))
    case 'stop': return ids(value.ids)
    case 'build': return ids(value.ids) && point(value.point) && buildable.some((type) => type === value.type)
    case 'train': return id(value.building) && typeof value.type === 'string' && Object.hasOwn(unitTypes, value.type)
    case 'upgrade': return id(value.building)
    case 'research': return id(value.building) && typeof value.tech === 'string' && Object.hasOwn(technologies, value.tech)
    default: return false
  }
}

export function readClientMessage(text: string): ClientMessage | undefined {
  let value: unknown
  try { value = JSON.parse(text) } catch { return }
  if (!object(value)) return
  switch (value.kind) {
    case 'create':
    case 'join':
      if (typeof value.version === 'number' && civilization(value.civ) &&
        (value.kind === 'create' || (typeof value.code === 'string' && roomCodePattern.test(value.code)))) return value as ClientMessage
      return
    case 'resume':
      if (typeof value.version === 'number' && typeof value.code === 'string' && roomCodePattern.test(value.code) &&
        typeof value.token === 'string' && /^[a-f0-9]{48}$/.test(value.token)) return value as ClientMessage
      return
    case 'command': return validCommand(value.command) ? { kind: 'command', command: value.command } : undefined
    case 'leave': return { kind: 'leave' }
    case 'ping': return { kind: 'ping' }
    case 'ready': return { kind: 'ready' }
  }
}
