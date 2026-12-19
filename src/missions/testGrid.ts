// Phase 2 hand-authored skirmish map. Not a real place: a cordon checkpoint used to
// exercise every rule (buildings, props, edge walls, raised ground, three pods).
import { parseAscii, setupMission } from '../core';
import type { AsciiEdge, GameState, MapGrid, SquadMember, SurfaceKind } from '../core';

export const TEST_ROWS = [
  '........................',
  '..####....hh....######..',
  '..####..........######..',
  '..####...h......######..',
  '..####......H...........',
  '............H....h......',
  '....h...................',
  '..........####......H...',
  '.hh.......####......H...',
  '..........####..........',
  '......H...####...hh.....',
  '......H.................',
  '..............h.........',
  '^^^^......h.........####',
  '^^^^...............h####',
  '^^^^..h.....hh......####',
  '^^^^................####',
  '........H...............',
  '..####.......H....h.....',
  '..####.......H..........',
  '..####..h............h..',
  '..####......####........',
  '............####...H....',
  '.....hh.....####...H....',
  '..h.................h...',
  '........h...............',
  '.........PPPP...........',
  '........................',
];

const run = (x0: number, x1: number, y: number, cover: 1 | 2): AsciiEdge[] =>
  Array.from({ length: x1 - x0 + 1 }, (_, k) => ({ x: x0 + k, y, dir: 'N' as const, cover }));

const EDGES: AsciiEdge[] = [
  ...run(5, 8, 22, 1),
  ...run(16, 18, 16, 1),
  ...run(14, 16, 7, 2),
  ...run(4, 7, 13, 1),
  ...run(19, 21, 11, 1),
  ...run(7, 8, 6, 2),
];

function surfaces(width: number, height: number): SurfaceKind[] {
  const out: SurfaceKind[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const road = (x >= 8 && x <= 10 && y > 10) || (y >= 11 && y <= 12) || (x >= 14 && x <= 16 && y < 12);
      const grass = (x < 5 && y > 12 && y < 18) || y > 25 || (x > 17 && y > 16 && y < 25);
      out.push(road ? 'road' : grass ? 'grass' : 'paving');
    }
  }
  return out;
}

export function buildTestGrid(): MapGrid {
  const map = parseAscii(TEST_ROWS, {
    id: 'test-cordon',
    name: 'Cordon Checkpoint',
    edges: EDGES,
    pods: [
      { id: 'p1', at: { x: 11, y: 12 }, units: ['lanceman', 'drudge'] },
      { id: 'p2', at: { x: 7, y: 4 }, units: ['warden', 'lanceman'] },
      { id: 'p3', at: { x: 19, y: 5 }, units: ['drudge', 'lanceman'] },
    ],
  });
  map.surface = surfaces(map.width, map.height);
  return map;
}

export const SQUAD: SquadMember[] = [
  { id: 'a1', archetype: 'rifle', name: 'Okafor' },
  { id: 'a2', archetype: 'scout', name: 'Pell' },
  { id: 'a3', archetype: 'heavy', name: 'Brandt' },
  { id: 'a4', archetype: 'medic', name: 'Sethi' },
];

export function newSkirmish(map: MapGrid, seed: number): GameState {
  return setupMission(map, { seed, squad: SQUAD, objective: { kind: 'eliminateAll' } });
}
