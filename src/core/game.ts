import { cloneTerrain, fromIndex, isWalkable, toIndex } from './grid';
import { seedRng } from './rng';
import { createUnit } from './units';
import type { UnitMods } from './units';
import { updateExplored } from './visibility';
import type { GameState, MapGrid, Objective, PlayerClass, Pod, Unit, Vec2 } from './types';

export interface GameSetup {
  missionId?: string;
  seed: number;
  units: Unit[];
  /** Defaults to grouping enemy units by their podId (all dormant). */
  pods?: Pod[];
  objective?: Objective;
  /** Squad starts concealed (default true). */
  concealed?: boolean;
}

export function createGame(map: MapGrid, setup: GameSetup): GameState {
  const units: Record<string, Unit> = {};
  for (const u of setup.units) {
    if (units[u.id]) throw new Error(`Duplicate unit id ${u.id}`);
    units[u.id] = structuredClone(u);
  }
  const pods: Record<string, Pod> = {};
  if (setup.pods) {
    for (const p of setup.pods) pods[p.id] = structuredClone(p);
  } else {
    for (const u of setup.units) {
      if (u.podId === undefined) continue;
      (pods[u.podId] ??= { id: u.podId, unitIds: [], activated: false }).unitIds.push(u.id);
    }
  }
  const s: GameState = {
    version: 1,
    missionId: setup.missionId ?? map.id,
    turn: 1,
    phase: 'player',
    rng: seedRng(setup.seed),
    units,
    pods,
    squadConcealed: setup.concealed ?? true,
    objective: setup.objective ?? { kind: 'eliminateAll' },
    terrain: cloneTerrain(map.terrain),
    explored: new Array<number>(map.width * map.height).fill(0),
  };
  updateExplored(map, s);
  return s;
}

/**
 * Turns easy mode on or off, at the start of a mission or part way through. The squad's
 * health doubles, or halves again, keeping the same share of it. The Hollow's stays put.
 */
export function withEasy(state: GameState, easy: boolean): GameState {
  if ((state.easy === true) === easy) return state;
  const s = structuredClone(state);
  const scale = (n: number) => (easy ? n * 2 : Math.ceil(n / 2));
  for (const u of Object.values(s.units)) {
    if (u.faction !== 'player') continue;
    u.maxHp = scale(u.maxHp);
    u.hp = scale(u.hp);
  }
  if (easy) s.easy = true;
  else delete s.easy;
  return s;
}

export interface SquadMember {
  id: string;
  archetype: PlayerClass;
  name?: string;
  rank?: number;
  mods?: UnitMods;
}

/** Sets up a mission from the map's spawn points: squad on player spawns, pods around pod spawns. */
export function setupMission(
  map: MapGrid,
  opts: { seed: number; squad: SquadMember[]; objective: Objective; missionId?: string },
): GameState {
  const taken = new Set<number>();
  const units: Unit[] = [];
  opts.squad.forEach((m, k) => {
    const want = map.spawns.player[k] ?? map.spawns.player[0];
    if (!want) throw new Error('Map has no player spawns');
    const pos = nearestFree(map, want, taken);
    units.push(
      createUnit(m.archetype, m.id, pos, {
        ...(m.name !== undefined ? { name: m.name } : {}),
        ...(m.rank !== undefined ? { rank: m.rank } : {}),
        ...(m.mods ? { mods: m.mods } : {}),
      }),
    );
  });
  for (const pod of map.spawns.pods) {
    pod.units.forEach((type, k) => {
      const pos = nearestFree(map, pod.at, taken);
      units.push(createUnit(type, `${pod.id}-${k}`, pos, { podId: pod.id }));
    });
  }
  const s = createGame(map, {
    seed: opts.seed,
    units,
    objective: opts.objective,
    concealed: true,
    ...(opts.missionId !== undefined ? { missionId: opts.missionId } : {}),
  });
  for (const p of map.spawns.pods) if (p.wakes !== undefined) s.pods[p.id]!.wakes = p.wakes;
  return s;
}

/** Breadth-first search for the nearest walkable tile not already taken. */
function nearestFree(map: MapGrid, start: Vec2, taken: Set<number>): Vec2 {
  const seen = new Set<number>([toIndex(map, start.x, start.y)]);
  const queue = [toIndex(map, start.x, start.y)];
  while (queue.length) {
    const i = queue.shift()!;
    const p = fromIndex(map, i);
    if (isWalkable(map, map.terrain, p.x, p.y) && !taken.has(i)) {
      taken.add(i);
      return p;
    }
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
      const nx = p.x + dx;
      const ny = p.y + dy;
      if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
      const ni = toIndex(map, nx, ny);
      if (!seen.has(ni)) {
        seen.add(ni);
        queue.push(ni);
      }
    }
  }
  throw new Error('No free tile for spawn');
}
