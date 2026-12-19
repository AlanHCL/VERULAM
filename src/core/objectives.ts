import { activeUnits } from './units';
import type { GameEvent, GameState, MapGrid, Vec2 } from './types';

/** When the check runs: after any command, at the start of a phase, or as the enemy phase ends. */
export type CheckMoment = 'action' | 'phaseStart' | 'enemyEnd';

export function inZone(zone: Vec2[] | undefined, p: Vec2): boolean {
  return !!zone && zone.some((z) => z.x === p.x && z.y === p.y);
}

export function evaluateOutcome(
  map: MapGrid,
  s: GameState,
  moment: CheckMoment,
): 'victory' | 'defeat' | undefined {
  const players = activeUnits(s, 'player');
  const enemies = activeUnits(s, 'hollow');
  if (players.length === 0) return 'defeat';
  const o = s.objective;
  switch (o.kind) {
    case 'eliminateAll':
      if (enemies.length === 0) return 'victory';
      break;
    case 'reachEvac':
      if (players.every((p) => inZone(map.zones[o.zone], p.pos))) return 'victory';
      break;
    case 'defend': {
      const zone = map.zones[o.zone];
      if (
        moment === 'enemyEnd' &&
        enemies.some((e) => inZone(zone, e.pos)) &&
        !players.some((p) => inZone(zone, p.pos))
      ) {
        return 'defeat';
      }
      if (moment === 'phaseStart' && s.phase === 'player' && s.turn > o.turns) return 'victory';
      break;
    }
  }
  if (
    moment === 'phaseStart' &&
    s.phase === 'player' &&
    o.kind !== 'defend' &&
    o.turnLimit !== undefined &&
    s.turn > o.turnLimit
  ) {
    return 'defeat';
  }
  return undefined;
}

/** Ends the mission if an outcome has been reached. Returns true if it ended. */
export function checkObjectives(map: MapGrid, s: GameState, events: GameEvent[], moment: CheckMoment): boolean {
  if (s.phase === 'ended') return true;
  const outcome = evaluateOutcome(map, s, moment);
  if (!outcome) return false;
  s.outcome = outcome;
  s.phase = 'ended';
  events.push({ type: 'missionEnded', outcome });
  return true;
}
