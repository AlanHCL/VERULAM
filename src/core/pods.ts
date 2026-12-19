// Enemy pods: dormant groups that activate when they spot the squad (or are attacked),
// then make a free "scramble" move to cover.
import { coverAgainst } from './cover';
import { distance, toIndex } from './grid';
import { canSeePos } from './los';
import { moveAlong } from './movement';
import { canEndOn, computeReach, pathTo } from './pathfinding';
import { activeUnits, isDormant } from './units';
import type { GameEvent, GameState, MapGrid, Unit, Vec2 } from './types';

/** While the squad is concealed, enemies only notice it within this many tiles. */
export const DETECTION_RANGE = 4;

/** Dormant pods that can currently see (or be seen by) the squad, in id order. */
export function spottedPods(map: MapGrid, s: GameState): string[] {
  const players = activeUnits(s, 'player');
  const out: string[] = [];
  for (const id of Object.keys(s.pods).sort()) {
    const pod = s.pods[id]!;
    if (pod.activated) continue;
    const members = pod.unitIds.map((uid) => s.units[uid]!).filter((m) => m && m.life === 'ok');
    const spotted = members.some((m) =>
      players.some((p) => {
        const range = s.squadConcealed ? DETECTION_RANGE : Math.max(m.sight, p.sight);
        return canSeePos(map, s.terrain, m.pos, p.pos, range);
      }),
    );
    if (spotted) out.push(id);
  }
  return out;
}

export function breakConcealment(s: GameState, events: GameEvent[]): void {
  if (!s.squadConcealed) return;
  s.squadConcealed = false;
  events.push({ type: 'concealmentBroken' });
}

/** Activates the pod that `u` belongs to, if it is still dormant. */
export function alertPod(map: MapGrid, s: GameState, u: Unit, events: GameEvent[]): void {
  if (u.podId !== undefined && isDormant(s, u)) activatePod(map, s, u.podId, events);
}

/** Groups whose turn has come set off for the squad: no scramble, they simply march. */
export function wakePods(s: GameState, events: GameEvent[]): void {
  for (const id of Object.keys(s.pods).sort()) {
    const pod = s.pods[id]!;
    if (pod.activated || pod.wakes === undefined || s.turn < pod.wakes) continue;
    const unitIds = pod.unitIds.filter((u) => s.units[u]?.life === 'ok');
    pod.activated = true;
    if (!unitIds.length) continue;
    events.push({ type: 'podActivated', podId: id, unitIds, marching: true });
    breakConcealment(s, events);
  }
}

export function activatePod(map: MapGrid, s: GameState, podId: string, events: GameEvent[]): void {
  const pod = s.pods[podId];
  if (!pod || pod.activated) return;
  pod.activated = true;
  const members = pod.unitIds
    .slice()
    .sort()
    .map((id) => s.units[id]!)
    .filter((m) => m && m.life === 'ok');
  events.push({ type: 'podActivated', podId, unitIds: members.map((m) => m.id) });
  breakConcealment(s, events);
  for (const m of members) {
    if (m.life !== 'ok') continue;
    const path = chooseScramble(map, s, m);
    if (path) moveAlong(map, s, m, path, events, { free: true });
    // Activated mid-enemy-turn: the scramble is all they get this turn.
    if (s.phase === 'enemy') m.ap = 0;
  }
}

/**
 * Picks the scramble destination within blue range. Drudges rush the nearest soldier;
 * everything else takes the tile with the best cover against the whole squad.
 * Deterministic: ties go to the cheaper tile, then the lower tile index.
 */
export function chooseScramble(map: MapGrid, s: GameState, u: Unit): Vec2[] | null {
  const players = activeUnits(s, 'player');
  if (players.length === 0) return null;
  const reach = computeReach(map, s, u, u.mobility * 2);
  let bestIdx = -1;
  let bestScore = -Infinity;
  let bestCost = Infinity;
  for (const [i, node] of reach.nodes) {
    const p = { x: i % map.width, y: Math.floor(i / map.width) };
    if (!canEndOn(s, u, p)) continue;
    let score: number;
    if (u.archetype === 'drudge') {
      score = -Math.min(...players.map((pl) => distance(p, pl.pos)));
    } else {
      const covers = players.map((pl) => coverAgainst(map, s.terrain, p, pl.pos));
      score = 100 * Math.min(...covers) + 10 * covers.reduce<number>((a, b) => a + b, 0);
    }
    if (
      score > bestScore ||
      (score === bestScore && (node.cost < bestCost || (node.cost === bestCost && i < bestIdx)))
    ) {
      bestScore = score;
      bestCost = node.cost;
      bestIdx = i;
    }
  }
  if (bestIdx < 0 || bestIdx === toIndex(map, u.pos.x, u.pos.y)) return null;
  return pathTo(map, reach, { x: bestIdx % map.width, y: Math.floor(bestIdx / map.width) });
}
