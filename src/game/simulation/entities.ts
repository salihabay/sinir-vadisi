import type { Footprint, Point } from './battlefield'
import type { BuildingType, Resource, UnitType } from './catalog'
import type { CivilizationId } from './civilizations'
import type { Technology } from './research'

export type Side = 'player' | 'rival'

export interface Target extends Footprint {
  id: number
  side: Side
  health: number
  maxHealth: number
  damageReduction?: number
}

export type Order =
  | { kind: 'move'; point: Point }
  | { kind: 'gather'; target: number; returning: boolean }
  | { kind: 'build'; target: number }
  | { kind: 'attack'; target: number; lastSeen?: Point }

export interface Travel {
  goal: Point
  reach: number
  revision: number
  points: Point[]
}

export interface Unit extends Target {
  type: UnitType
  civilization: CivilizationId
  activity: 'idle' | 'moving' | 'working'
  speed: number
  power: number
  veteran?: boolean
  facing: number
  cooldown: number
  workStrokeIn?: number
  cargo?: { resource: Resource; amount: number }
  order?: Order
  travel?: Travel
}

export interface Strike {
  sourceId: number
  targetId: number
  sourceType: UnitType | 'tower'
  targetKind: 'unit' | 'building'
  damage: number
  from: Point
  to: Point
  side: Side
}

export type MatchEvent =
  | { kind: 'raid-started'; count: number; at: Point }
  | { kind: 'point-captured'; id: number; name: string; side: Side; previous?: Side; at: Point }
  | { kind: 'work-stroke'; id: number; material: Resource | 'construction'; at: Point }
  | { kind: 'research-completed'; id: number; tech: Technology; side: Side; at: Point }
  | { kind: 'building-completed' | 'building-destroyed' | 'building-upgraded'; id: number; type: BuildingType; side: Side; at: Point }
  | { kind: 'unit-defeated'; id: number; type: UnitType; at: Point }

export interface CommandConfirmation {
  kind: Order['kind'] | 'rally'
  at: Point
}

export interface Building extends Target {
  type: BuildingType
  level: 1 | 2
  progress: number
  upgrade?: { left: number; duration: number }
  queue: { type: UnitType; left: number; duration: number }[]
  shotCooldown?: number
  research?: { tech: Technology; left: number; duration: number }
  rally?: Point
}

export interface ResourceNode extends Footprint {
  id: number
  name: string
  resource: Resource
  remaining: number
  total: number
  forest?: number
}

export type Entity = Unit | Building

