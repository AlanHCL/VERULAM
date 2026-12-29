import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chooseCommand } from '../../src/ai/ai';
import { apply, computeReach, grid, setupMission, validate } from '../../src/core';
import type { GameState, MapGrid, SquadMember } from '../../src/core';
import { newCampaign, promote, promotion, squadFor } from '../../src/campaign/campaign';
import { DISTRICTS } from '../../src/campaign/districts';
import { decodeMission } from '../../src/missions/format';
import type { MissionFile } from '../../src/missions/format';
import { SQUAD } from '../../src/missions/testGrid';
import { buildMission } from '../../tools/lib/build';
import type { Recipe } from '../../tools/lib/build';
import { overpassQuery } from '../../tools/lib/osm';
import type { LatLon, OsmElement } from '../../tools/lib/osm';
import { bounds, levelsOf, project, rasterise, roadWidth } from '../../tools/lib/rasterise';
import type { Frame } from '../../tools/lib/rasterise';

const FRAME: Frame = { centre: { lat: 51.75, lon: -0.34 }, bearing: 0, width: 20, height: 20 };

/** Inverse of `project` for an unrotated frame. */
const ll = (x: number, y: number): LatLon => ({
  lon: FRAME.centre.lon + ((x - 10) * 1.5) / (111_320 * Math.cos((FRAME.centre.lat * Math.PI) / 180)),
  lat: FRAME.centre.lat - ((y - 10) * 1.5) / 111_260,
});
const ring = (x0: number, y0: number, x1: number, y1: number): LatLon[] => [ll(x0, y0), ll(x1, y0), ll(x1, y1), ll(x0, y1), ll(x0, y0)];
let id = 1;
const way = (tags: Record<string, string>, geometry: LatLon[]): OsmElement => ({ type: 'way', id: id++, tags, geometry });

describe('OSM rasteriser', () => {
  it('projects with north up, and turns the grid by the bearing', () => {
    expect(project(FRAME, FRAME.centre)).toEqual([10, 10]);
    const north = { lat: FRAME.centre.lat + 15 / 111_260, lon: FRAME.centre.lon };
    const [x, y] = project(FRAME, north);
    expect(x).toBeCloseTo(10);
    expect(y).toBeCloseTo(0);
    // Looking along a bearing of 90 (east), north is off to the left.
    const [rx, ry] = project({ ...FRAME, bearing: 90 }, north);
    expect(rx).toBeCloseTo(0);
    expect(ry).toBeCloseTo(10);
  });

  it('fills building footprints, leaves courtyards open, and reads storeys', () => {
    const r = rasterise(
      {
        elements: [
          way({ building: 'yes', 'building:levels': '4' }, ring(2, 2, 6, 5)),
          {
            type: 'relation', id: 99, tags: { building: 'yes', type: 'multipolygon' },
            members: [
              { type: 'way', role: 'outer', geometry: ring(10, 10, 18, 18) },
              { type: 'way', role: 'inner', geometry: ring(13, 13, 15, 15) },
            ],
          },
        ],
      },
      FRAME,
    );
    const at = (x: number, y: number) => r.building[y * 20 + x];
    expect(r.building.filter((b) => b === 0)).toHaveLength(12);
    expect([at(2, 2), at(5, 4), at(6, 4), at(1, 2)]).toEqual([0, 0, -1, -1]);
    expect([at(10, 10), at(13, 13), at(14, 14), at(15, 15)]).toEqual([1, -1, -1, 1]);
    expect(r.buildings.map((b) => b.levels)).toEqual([4, 2]);
  });

  it('draws roads at their real width, over squares and grass', () => {
    const r = rasterise(
      {
        elements: [
          way({ leisure: 'park' }, ring(0, 0, 20, 20)),
          way({ highway: 'pedestrian', area: 'yes' }, ring(0, 0, 10, 20)),
          way({ highway: 'primary', width: '6' }, [ll(8, -5), ll(8, 25)]),
        ],
      },
      FRAME,
    );
    expect(r.surface.slice(0, 20).map((s) => s[0]).join('')).toBe('pppppprrrrgggggggggg');
    expect(r.market.slice(0, 11)).toEqual([...Array(6).fill(true), ...Array(5).fill(false)]);
  });

  it('puts mapped walls on tile edges', () => {
    const r = rasterise({ elements: [way({ barrier: 'wall' }, [ll(3, 7), ll(6, 7)])] }, FRAME);
    expect(r.edges).toEqual([[3, 7, 'N'], [4, 7, 'N'], [5, 7, 'N']]);
  });

  it('understands heights and road classes', () => {
    expect([levelsOf({}), levelsOf({ 'building:levels': '3' }), levelsOf({ height: '13 m' }), levelsOf({ 'building:levels': '40' })]).toEqual([2, 3, 4, 8]);
    expect([roadWidth({ highway: 'footway' }), roadWidth({ highway: 'primary', lanes: '1' }), roadWidth({ highway: 'residential' })]).toEqual([0, 3.5, 5.5]);
  });

  it('asks Overpass only for the area around the map', () => {
    const b = bounds({ ...FRAME, bearing: 45 });
    expect(b.north - b.south).toBeLessThan(0.001);
    expect(overpassQuery(b)).toContain(`way[building](${b.south.toFixed(5)},`);
  });
});

describe('mission builder', () => {
  const recipe: Recipe = {
    id: 't', name: 'T', brief: '', win: '', lose: '', ...FRAME, seed: 5,
    objective: { kind: 'eliminateAll' }, player: [[1, 18]], pods: [{ id: 'p', at: [18, 1], units: ['drudge'] }],
    props: { stalls: 4, cars: 2, street: 6, walls: 1 },
  };
  const osm = {
    elements: [
      // A ring of building with a yard nobody can get into.
      way({ building: 'yes', name: 'Shop Ltd' }, ring(3, 3, 9, 5)),
      way({ building: 'yes' }, ring(3, 5, 5, 9)),
      way({ building: 'yes' }, ring(7, 5, 9, 9)),
      way({ building: 'yes' }, ring(3, 9, 9, 11)),
      way({ highway: 'pedestrian', area: 'yes' }, ring(10, 0, 20, 20)),
    ],
  };

  it('gives the same file every time, and a different one for another seed', () => {
    const a = buildMission(recipe, osm);
    expect(buildMission(recipe, osm)).toEqual(a);
    expect(buildMission({ ...recipe, seed: 6 }, osm).rev).not.toBe(a.rev);
  });

  it('seals unreachable yards and leaves business names out', () => {
    const f = buildMission(recipe, osm);
    expect(f.building[6]!.slice(3, 9)).not.toContain('.');
    expect(JSON.stringify(f)).not.toContain('Shop Ltd');
  });

  it('refuses to start the squad in a closed yard', () => {
    expect(() => buildMission({ ...recipe, player: [[6, 7]] }, osm)).toThrow(/move the squad/);
  });

  it('rejects spawns inside buildings', () => {
    expect(() => buildMission({ ...recipe, player: [[4, 4]] }, osm)).toThrow(/open ground/);
  });
});

const DIR = new URL('../../public/maps/', import.meta.url);
const files = readdirSync(DIR).map((f) => JSON.parse(readFileSync(new URL(f, DIR), 'utf8')) as MissionFile);

/** A squad with the experience it would have by the time each district opens. */
const XP: Record<string, number> = {
  'st-peters-street': 0, 'st-peters-church': 4, 'clock-tower': 5, 'cathedral-grounds': 8, 'victoria-playing-fields': 8,
  'verulam-golf-course': 11, 'verulamium-park': 14, 'clarence-park': 13, 'hatfield-road-cemetery': 16, 'city-station': 19,
};
function seasoned(id: string): SquadMember[] {
  let c = newCampaign();
  c = { ...c, squad: c.squad.map((s) => ({ ...s, xp: XP[id]! })) };
  for (let k = 0; k < 12; k++) {
    const s = c.squad[k % 4]!;
    const choice = promotion(s);
    if (choice) c = promote(c, s.id, choice[s.perks.length % 2]!.id);
  }
  return squadFor(c);
}

function botGame(map: MapGrid, f: MissionFile, seed: number): GameState {
  let s = setupMission(map, { seed, squad: seasoned(f.id), objective: f.objective });
  for (let n = 0; s.phase !== 'ended' && n < 2000; n++) {
    const cmd = chooseCommand(map, s);
    expect(validate(map, s, cmd)).toBeNull();
    s = apply(map, s, cmd).state;
  }
  return s;
}

it('ships a map for every district', () => {
  expect(files.map((f) => f.id).sort()).toEqual(DISTRICTS.map((d) => d.id).sort());
});

describe.each(files.map((f) => [f.id, f] as const))('shipped map %s', (_, f) => {
  const map = decodeMission(f);
  const start = setupMission(map, { seed: 1, squad: SQUAD, objective: f.objective });
  const units = Object.values(start.units);

  it('credits OpenStreetMap', () => {
    expect(f.attribution).toBe('Map data © OpenStreetMap contributors (ODbL)');
  });

  it('has every open tile within reach', () => {
    const u = start.units.a1!;
    const reach = computeReach(map, { ...start, units: { a1: u } }, u, 10_000);
    expect(reach.nodes.size).toBe(map.terrain.kind.filter((k) => k === 0).length);
  });

  it('has cover close to every open tile', () => {
    const { kind, propCover, edgeN, edgeW } = map.terrain;
    const gives = (i: number) => propCover[i]! > 0 || edgeN[i]! > 0 || edgeW[i]! > 0 || (kind[i] === 1 && map.blockHeight[i]! > 0);
    const bare: string[] = [];
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (kind[grid.toIndex(map, x, y)] !== 0) continue;
        let near = false;
        for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (grid.inBounds(map, x + dx, y + dy) && gives(grid.toIndex(map, x + dx, y + dy))) near = true;
        if (!near) bare.push(`${x},${y}`);
      }
    }
    expect(bare).toEqual([]);
  });

  it('marks its goal on open ground', () => {
    const o = f.objective;
    if (o.kind === 'eliminateAll') return;
    expect(f.goal).toBeTruthy();
    const zone = map.zones[o.zone]!;
    expect(zone.length).toBeGreaterThanOrEqual(6);
    for (const p of zone) expect(map.terrain.kind[grid.toIndex(map, p.x, p.y)]).toBe(0);
    // Something has to come and take it.
    if (o.kind === 'defend') expect(map.spawns.pods.every((p) => p.wakes && p.wakes < o.turns)).toBe(true);
  });

  it('starts the squad unseen, with the Hollow at a distance', () => {
    const gap = Math.min(...units.filter((u) => u.faction === 'hollow').flatMap((h) => units.filter((u) => u.faction === 'player').map((p) => grid.distance(h.pos, p.pos))));
    expect(gap).toBeGreaterThan(10);
  });

  it('can be won and lost, and does not stall', () => {
    const results = Array.from({ length: 12 }, (_, k) => botGame(map, f, k + 1).outcome ?? 'stalemate');
    const count = (r: string) => results.filter((x) => x === r).length;
    console.log(`${f.id}: ${count('victory')} won, ${count('defeat')} lost, ${count('stalemate')} stalled`);
    expect(count('victory')).toBeGreaterThan(0);
    expect(count('defeat')).toBeGreaterThan(0);
    expect(count('stalemate')).toBeLessThanOrEqual(2);
  }, 300_000);
});
