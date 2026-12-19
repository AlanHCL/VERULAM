// Movement. Costs are in half-steps so they stay integers:
// orthogonal step = 2, diagonal step = 3, vaulting half cover +2, climbing up a level +2.
// Blue range = mobility * 2, yellow (dash) range = mobility * 4.
import { edgeRaw, isWalkable, toIndex } from './grid';
import { unitAt } from './units';
import { Cover } from './types';
import type { Dir4, GameState, MapGrid, Terrain, Unit, Vec2 } from './types';

export const ORTHO_COST = 2;
export const DIAG_COST = 3;
export const VAULT_COST = 2;
export const CLIMB_COST = 2;

function dirOf(dx: number, dy: number): Dir4 {
  if (dy < 0) return 0;
  if (dx > 0) return 1;
  if (dy > 0) return 2;
  return 3;
}

/** Terrain-only cost of one step between adjacent tiles, or null if the step is illegal. */
export function stepCost(map: MapGrid, t: Terrain, from: Vec2, to: Vec2): number | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) > 1 || Math.abs(dy) > 1 || (dx === 0 && dy === 0)) return null;
  if (!isWalkable(map, t, to.x, to.y)) return null;
  const e0 = map.elevation[toIndex(map, from.x, from.y)]!;
  const e1 = map.elevation[toIndex(map, to.x, to.y)]!;
  if (Math.abs(e1 - e0) > 1) return null;

  if (dx === 0 || dy === 0) {
    const edge = edgeRaw(map, t, from.x, from.y, dirOf(dx, dy));
    if (edge === Cover.Full) return null;
    let cost = ORTHO_COST;
    if (edge === Cover.Half) cost += VAULT_COST;
    if (e1 > e0) cost += CLIMB_COST;
    return cost;
  }

  // Diagonal: no corner cutting. Both orthogonal neighbours must be walkable,
  // level, and every edge on both L-shaped routes must be clear.
  const a = { x: from.x + dx, y: from.y };
  const b = { x: from.x, y: from.y + dy };
  if (!isWalkable(map, t, a.x, a.y) || !isWalkable(map, t, b.x, b.y)) return null;
  if (
    e1 !== e0 ||
    map.elevation[toIndex(map, a.x, a.y)] !== e0 ||
    map.elevation[toIndex(map, b.x, b.y)] !== e0
  ) {
    return null;
  }
  const hx = dirOf(dx, 0);
  const vy = dirOf(0, dy);
  if (
    edgeRaw(map, t, from.x, from.y, hx) !== Cover.None ||
    edgeRaw(map, t, a.x, a.y, vy) !== Cover.None ||
    edgeRaw(map, t, from.x, from.y, vy) !== Cover.None ||
    edgeRaw(map, t, b.x, b.y, hx) !== Cover.None
  ) {
    return null;
  }
  return DIAG_COST;
}

export interface ReachNode {
  cost: number;
  prev: number; // tile index, -1 for the origin
}

export interface Reach {
  origin: Vec2;
  /** Every tile the unit could path through within `maxCost`. */
  nodes: Map<number, ReachNode>;
  /** Max cost for a 1-AP move. */
  blue: number;
  /** Max cost for a 2-AP dash (0 if the unit can't dash). */
  yellow: number;
}

/** Cost limits for a unit given its remaining AP. */
export function moveAllowance(u: Unit): { blue: number; yellow: number } {
  const blue = u.ap >= 1 ? u.mobility * ORTHO_COST : 0;
  const yellow = u.ap >= 2 ? u.mobility * ORTHO_COST * 2 : 0;
  return { blue, yellow };
}

/** Can the mover pass through `pos`? Friendly units can be passed; enemies can't. */
function passable(s: GameState, mover: Unit, pos: Vec2): boolean {
  const o = unitAt(s, pos);
  return !o || o.id === mover.id || o.faction === mover.faction;
}

/** Can the mover stop on `pos`? */
export function canEndOn(s: GameState, mover: Unit, pos: Vec2): boolean {
  const o = unitAt(s, pos);
  return !o || o.id === mover.id;
}

/** Dijkstra over the grid (bucket queue: costs are small integers). */
export function computeReach(
  map: MapGrid,
  s: GameState,
  u: Unit,
  maxCost: number = Math.max(moveAllowance(u).blue, moveAllowance(u).yellow),
): Reach {
  const { blue, yellow } = moveAllowance(u);
  const nodes = new Map<number, ReachNode>();
  const start = toIndex(map, u.pos.x, u.pos.y);
  nodes.set(start, { cost: 0, prev: -1 });
  const buckets: number[][] = [[start]];
  for (let c = 0; c < buckets.length && c <= maxCost; c++) {
    const bucket = buckets[c];
    if (!bucket) continue;
    for (const i of bucket) {
      const node = nodes.get(i)!;
      if (node.cost !== c) continue; // stale entry
      const from = { x: i % map.width, y: Math.floor(i / map.width) };
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const to = { x: from.x + dx, y: from.y + dy };
          const sc = stepCost(map, s.terrain, from, to);
          if (sc === null) continue;
          const nc = c + sc;
          if (nc > maxCost) continue;
          if (!passable(s, u, to)) continue;
          const ni = toIndex(map, to.x, to.y);
          const prev = nodes.get(ni);
          if (prev && prev.cost <= nc) continue;
          nodes.set(ni, { cost: nc, prev: i });
          (buckets[nc] ??= []).push(ni);
        }
      }
    }
  }
  return { origin: { ...u.pos }, nodes, blue, yellow };
}

/** Path from the reach origin to `target` (inclusive), or null if unreachable. */
export function pathTo(map: MapGrid, reach: Reach, target: Vec2): Vec2[] | null {
  let i = toIndex(map, target.x, target.y);
  if (!reach.nodes.has(i)) return null;
  const out: Vec2[] = [];
  while (i !== -1) {
    out.push({ x: i % map.width, y: Math.floor(i / map.width) });
    i = reach.nodes.get(i)!.prev;
  }
  return out.reverse();
}

/** Tiles the unit can end a move on, split into blue (1 AP) and yellow (2 AP). */
export function moveTargets(map: MapGrid, s: GameState, u: Unit): { blue: Vec2[]; yellow: Vec2[] } {
  const reach = computeReach(map, s, u);
  const blue: Vec2[] = [];
  const yellow: Vec2[] = [];
  for (const [i, n] of reach.nodes) {
    if (n.cost === 0) continue;
    const p = { x: i % map.width, y: Math.floor(i / map.width) };
    if (!canEndOn(s, u, p)) continue;
    if (n.cost <= reach.blue) blue.push(p);
    else if (n.cost <= reach.yellow) yellow.push(p);
  }
  return { blue, yellow };
}

/**
 * Validates a path for `u` (must start at its position) and returns its cost,
 * or an error string.
 */
export function pathCost(map: MapGrid, s: GameState, u: Unit, path: Vec2[]): number | string {
  if (path.length < 2) return 'Path too short';
  if (path[0]!.x !== u.pos.x || path[0]!.y !== u.pos.y) return 'Path must start at the unit';
  let cost = 0;
  for (let k = 1; k < path.length; k++) {
    const sc = stepCost(map, s.terrain, path[k - 1]!, path[k]!);
    if (sc === null) return `Illegal step to ${path[k]!.x},${path[k]!.y}`;
    if (!passable(s, u, path[k]!)) return 'Path blocked by an enemy';
    cost += sc;
  }
  if (!canEndOn(s, u, path[path.length - 1]!)) return 'Destination occupied';
  return cost;
}

