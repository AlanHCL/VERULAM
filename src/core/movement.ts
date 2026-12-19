// Executes a (validated) move step by step, interleaving reaction fire.
import { spottedPods } from './pods';
import { triggerReactions } from './reactions';
import type { GameEvent, GameState, MapGrid, Unit, Vec2 } from './types';

export interface MoveOptions {
  /** Free scramble move on pod activation: no pod-spotting interruptions. */
  free?: boolean;
}

/**
 * Moves `u` along `path` (path[0] is its current tile). Emits `moved` events in
 * segments so reaction shots can be animated mid-move. Movement stops early if the
 * unit goes down, or (for non-free moves) if a dormant pod is spotted.
 * Returns the index of the tile the unit ended on.
 */
export function moveAlong(
  map: MapGrid,
  s: GameState,
  u: Unit,
  path: Vec2[],
  events: GameEvent[],
  opts: MoveOptions = {},
): number {
  const free = opts.free ? { free: true } : {};
  let segStart = 0;
  let end = path.length - 1;
  for (let k = 1; k < path.length; k++) {
    u.pos = { x: path[k]!.x, y: path[k]!.y };
    const reactions: GameEvent[] = [];
    triggerReactions(map, s, u, reactions);
    if (reactions.length) {
      events.push({ type: 'moved', unitId: u.id, path: path.slice(segStart, k + 1), ...free });
      segStart = k;
      events.push(...reactions);
    }
    if (u.life !== 'ok') {
      end = k;
      break;
    }
    if (!opts.free && k < path.length - 1 && spottedPods(map, s).length > 0) {
      end = k;
      break;
    }
  }
  if (segStart < end) {
    events.push({ type: 'moved', unitId: u.id, path: path.slice(segStart, end + 1), ...free });
  }
  return end;
}
