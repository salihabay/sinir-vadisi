import { RtsMatch } from '../simulation/RtsMatch'
import { civilizations } from '../simulation/civilizations'
import type { Building, MatchEvent, Side, Strike } from '../simulation/entities'
import { technologyKeys } from '../simulation/research'
import { matchRandom, otherSide, type Command, type MatchSetup, type Snapshot } from './protocol'

export function createOnlineSimulation(seed: number, factions: MatchSetup['factions'], perspective?: Side): RtsMatch {
  return new RtsMatch(faction(factions.player), undefined, matchRandom(seed), { rival: faction(factions.rival), perspective })
}

export const faction = (id: MatchSetup['factions'][Side]) => civilizations.find((entry) => entry.id === id)!

export function applyCommand(match: RtsMatch, side: Side, command: Command): boolean {
  if (match.result) return false
  if ('ids' in command) {
    const selection = new Set(command.ids)
    const units = match.units.filter((unit) => unit.side === side && unit.health > 0 && selection.has(unit.id))
    if (command.kind === 'stop') {
      for (const unit of units) match.setOrder(unit, undefined)
      return units.length > 0
    }
    if (command.kind === 'build') return match.build(side, command.type, command.point, units)
    const building = match.buildings.find((entry) => entry.side === side && entry.health > 0 && selection.has(entry.id))
    return !!match.commandOrder(side, units, building, command.point, command.entity, command.resource)
  }
  const building = match.buildings.find((entry) => entry.id === command.building && entry.side === side && entry.health > 0)
  if (!building) return false
  if (command.kind === 'train') return match.queueUnit(building, command.type)
  if (command.kind === 'research') return match.queueResearch(building, command.tech)
  return match.startUpgrade(building)
}

// Each integer encodes the end index of a run and its fog state (0, 1 or 2).
function packSight(grid: Uint8Array): number[] {
  const runs: number[] = []
  let value = grid[0]
  for (let index = 1; index < grid.length; index++) {
    if (grid[index] === value) continue
    runs.push(index * 3 + value)
    value = grid[index]
  }
  runs.push(grid.length * 3 + value)
  return runs
}

export function snapshot(match: RtsMatch, side: Side, tick: number, strikes: Strike[], events: MatchEvent[],
  finish?: Snapshot['finish']): Snapshot {
  const vision = match.vision[side]
  const relative = (owner: Side) => owner === side ? 'player' as const : 'rival' as const
  const projectBuilding = (building: Building): Building => ({ ...building, side: relative(building.side),
    ...(building.side !== side ? { queue: [], research: undefined, upgrade: undefined, rally: undefined } : {}) })
  const ownBase = side === 'player' ? match.home : match.rivalBase
  const enemyBase = side === 'player' ? match.rivalBase : match.home
  const bases = [projectBuilding(ownBase)]
  if (match.result || vision.sees(enemyBase)) bases.push(projectBuilding(enemyBase))
  return {
    tick, finish, bases,
    units: match.units.filter((unit) => unit.side === side || vision.sees(unit))
      .map(({ travel: _travel, order: _order, ...unit }) => ({ ...unit, side: relative(unit.side) })),
    buildings: match.buildings.filter((building) => building.side === side || vision.sees(building)).map(projectBuilding),
    remembered: [...vision.buildings.values()].map(projectBuilding),
    resources: [...vision.resources.values()],
    points: [...vision.controlPoints.values()].map((point) => ({ ...point,
      owner: point.owner && relative(point.owner), capturing: point.capturing && relative(point.capturing) })),
    sight: packSight(vision.grid),
    stock: match.economy[side].stock,
    research: technologyKeys.filter((tech) => match.research.complete(side, tech)),
    strikes: strikes.map((strike) => ({ ...strike, side: relative(strike.side) })),
    events: events.map((event) => {
      if (event.kind === 'point-captured') return { ...event, side: relative(event.side), previous: event.previous && relative(event.previous) }
      return 'side' in event ? { ...event, side: relative(event.side) } : event
    }),
    result: match.result && (side === 'player' ? match.result : match.result === 'victory' ? 'defeat' : 'victory'),
  }
}

export function visibleFeedback(match: RtsMatch, side: Side) {
  const vision = match.vision[side]
  return {
    strikes: match.strikes.filter((strike) => vision.sees(strike.from) && vision.sees(strike.to)),
    events: match.events.filter((event) => ('side' in event && event.side === side) ||
      (event.kind === 'point-captured' && event.previous === side) || vision.sees(event.at)),
  }
}

export function forfeit(match: RtsMatch, side: Side): void {
  match.result = otherSide(side) === 'player' ? 'victory' : 'defeat'
}
