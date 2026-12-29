// The list of missions and how each one is loaded.
import { setupMission } from '../core';
import { DISTRICTS } from '../campaign/districts';
import type { GameState, MapGrid, Objective, SquadMember } from '../core';
import { decodeMission } from './format';
import type { MissionFile } from './format';
import { buildTestGrid, SQUAD } from './testGrid';

export const ATTRIBUTION = 'Map data © OpenStreetMap contributors (ODbL)';

export interface Mission {
  id: string;
  name: string;
  brief: string;
  goal?: string;
  win: string;
  lose: string;
  map: MapGrid;
  objective: Objective;
  /** Played in easy mode even when the option is off. */
  easy?: boolean;
}

interface Entry {
  id: string;
  name: string;
  load: () => Promise<Mission>;
}

const fromFile = (id: string, name: string): Entry => ({
  id,
  name,
  load: async () => {
    const res = await fetch(`${import.meta.env.BASE_URL}maps/${id}.json`);
    if (!res.ok) throw new Error(`${id}: ${res.status}`);
    const f = (await res.json()) as MissionFile;
    return { id, name: f.name, brief: f.brief, ...(f.goal ? { goal: f.goal } : {}), win: f.win, lose: f.lose, map: decodeMission(f), objective: f.objective };
  },
});

export const MISSIONS: Entry[] = [
  ...DISTRICTS.map((d) => fromFile(d.id, d.name)),
  {
    id: 'test-cordon',
    name: 'Practice skirmish',
    load: async () => ({
      id: 'test-cordon',
      name: 'Practice skirmish',
      brief: 'A small checkpoint on the cordon, good for learning the ropes. Clear out the Hollow. Easy mode is always on here.',
      easy: true,
      win: 'The checkpoint is clear.',
      lose: 'The Hollow move on into the city.',
      map: buildTestGrid(),
      objective: { kind: 'eliminateAll' },
    }),
  },
];

const cache = new Map<string, Promise<Mission>>();

/** Loads a mission by its id, or by the map id stored in a save ("st-peters-street@5d90dd82"). */
export function loadMission(mapId: string): Promise<Mission> {
  const id = mapId.split('@')[0]!;
  const entry = MISSIONS.find((m) => m.id === id);
  if (!entry) return Promise.reject(new Error(`Unknown mission ${id}`));
  let p = cache.get(id);
  if (!p) {
    p = entry.load();
    p.catch(() => cache.delete(id)); // so that trying again really does try again
    cache.set(id, p);
  }
  return p;
}

export function newGame(m: Mission, seed: number, squad: SquadMember[] = SQUAD): GameState {
  return setupMission(m.map, { seed, squad, objective: m.objective });
}
