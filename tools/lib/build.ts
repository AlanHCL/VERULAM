// Mission recipe + OpenStreetMap extract -> the mission file the game loads.
import { createHash } from 'node:crypto';
import type { EnemyType, LandmarkKind, Objective, SurfaceKind } from '../../src/core/types.ts';
import { BUILDING_CHARS, SURFACE_CHARS } from '../../src/missions/format.ts';
import type { MissionFile } from '../../src/missions/format.ts';
import type { LatLon, OsmExtract } from './osm.ts';
import { placeProps } from './props.ts';
import type { PropCounts } from './props.ts';
import { project, rasterise, TILE_M } from './rasterise.ts';
import type { Raster } from './rasterise.ts';

export interface Recipe {
  id: string;
  name: string;
  brief: string;
  goal?: string;
  win: string;
  lose: string;
  centre: LatLon;
  bearing: number;
  width: number;
  height: number;
  seed: number;
  objective: Objective;
  player: [number, number][];
  pods: { id: string; at: [number, number]; units: EnemyType[]; wakes?: number }[];
  /** Named areas, as the corners of a rectangle. Only its open tiles count. */
  zones?: Record<string, [x0: number, y0: number, x1: number, y1: number]>;
  props: PropCounts;
  paths?: boolean;
  ground?: SurfaceKind;
  /** Metres to a tile, where a whole large site has to fit. */
  scale?: number;
  /** Big things that are not on the real map: a train at a platform, the breach. */
  blocks?: { kind: LandmarkKind; at: [number, number]; size: [number, number]; levels: number }[];
  /** Buildings, by OpenStreetMap name, that get a hand-made model. */
  landmarks?: {
    kind: LandmarkKind;
    name: string;
    /** Real height in storeys, where OpenStreetMap does not say. */
    levels?: number;
    /** Where the model stands, if not in the middle of the building. */
    at?: LatLon;
  }[];
}

export const ATTRIBUTION = 'Map data © OpenStreetMap contributors (ODbL)';

/** Closes open pockets nobody can reach (light wells, yards cut off by the map edge). */
export function sealPockets(r: Raster, [sx, sy]: [number, number]): void {
  const { width: W, height: H } = r;
  const open = (i: number) => r.building[i] === -1 && r.surface[i] !== 'water';
  const near = (i: number) =>
    [i - W, i + W, i % W > 0 ? i - 1 : -1, i % W < W - 1 ? i + 1 : -1].filter((j) => j >= 0 && j < W * H);
  const seen = new Set([sy * W + sx]);
  for (const i of seen) for (const j of near(i)) if (open(j)) seen.add(j);
  let left = r.building.flatMap((_, i) => (open(i) && !seen.has(i) ? [i] : []));
  // A few yards are normal. More than that means the squad itself is boxed in.
  if (left.length > seen.size * 0.15) {
    throw new Error(`Only ${seen.size} tiles can be reached from ${sx},${sy} and ${left.length} cannot: move the squad or the map`);
  }
  while (left.length) {
    const next = left.filter((i) => {
      const b = near(i).map((j) => r.building[j]!).find((k) => k !== -1);
      if (b !== undefined) r.building[i] = b;
      return b === undefined;
    });
    if (next.length === left.length) throw new Error('Part of the map is cut off by water');
    left = next;
  }
}

export function buildMission(recipe: Recipe, osm: OsmExtract): MissionFile {
  const r = rasterise(osm, recipe);
  const { width: W, height: H } = r;
  for (const { kind, at: [bx, by], size: [bw, bh], levels } of recipe.blocks ?? []) {
    for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) r.building[y * W + x] = r.buildings.length;
    r.buildings.push({ block: kind, levels, shop: false });
  }
  const spawns = [...recipe.player, ...recipe.pods.map((p) => p.at)];
  for (const [x, y] of spawns) {
    if (r.building[y * W + x] !== -1 || r.surface[y * W + x] === 'water') throw new Error(`Spawn ${x},${y} is not on open ground`);
  }
  sealPockets(r, recipe.player[0]!);
  const { props, walls } = placeProps(r, recipe.props, recipe.seed, spawns);

  // Renumber the buildings that made it onto the map.
  const used = [...new Set(r.building)].filter((b) => b !== -1);
  if (used.length > BUILDING_CHARS.length) throw new Error(`Too many buildings (${used.length}) for one map`);
  for (const l of recipe.landmarks ?? []) {
    if (!used.some((b) => r.buildings[b]!.name === l.name)) throw new Error(`Landmark "${l.name}" is not on this map`);
  }
  const rows = <T>(cells: T[], to: (c: T) => string) =>
    Array.from({ length: H }, (_, y) => cells.slice(y * W, y * W + W).map(to).join(''));

  const taken = new Set(props.map((p) => p.y * W + p.x));
  const zones = Object.fromEntries(
    Object.entries(recipe.zones ?? {}).map(([name, [x0, y0, x1, y1]]) => {
      const tiles: [number, number][] = [];
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const i = y * W + x;
          if (r.building[i] === -1 && r.surface[i] !== 'water' && !taken.has(i)) tiles.push([x, y]);
        }
      }
      if (tiles.length < 6) throw new Error(`Zone "${name}" has only ${tiles.length} open tiles`);
      return [name, tiles];
    }),
  );

  const file: Omit<MissionFile, 'rev'> = {
    format: 1,
    id: recipe.id,
    name: recipe.name,
    brief: recipe.brief,
    ...(recipe.goal ? { goal: recipe.goal } : {}),
    win: recipe.win,
    lose: recipe.lose,
    attribution: ATTRIBUTION,
    ...(osm.osm3s?.timestamp_osm_base ? { mapDate: osm.osm3s.timestamp_osm_base.slice(0, 10) } : {}),
    centre: recipe.centre,
    bearing: recipe.bearing,
    tileSize: recipe.scale ?? TILE_M,
    objective: recipe.objective,
    player: recipe.player,
    pods: recipe.pods,
    zones,
    surface: rows(r.surface, (s: SurfaceKind) => SURFACE_CHARS[s]),
    building: rows(r.building, (b) => (b === -1 ? '.' : BUILDING_CHARS[used.indexOf(b)]!)),
    // Business names stay out of the game; only the shape and type of building are used.
    buildings: used.map((b) => {
      const { levels, shop, name, block } = r.buildings[b]!;
      const mark = recipe.landmarks?.find((l) => name !== undefined && l.name === name);
      const at = mark?.at && project(recipe, mark.at).map((v) => Math.round(v * 10) / 10);
      return {
        levels: mark?.levels ?? levels,
        ...(shop ? { shop } : {}),
        ...(mark || block ? { landmark: mark?.kind ?? block! } : {}),
        ...(at ? { at: [at[0]!, at[1]!] as [number, number] } : {}),
      };
    }),
    props: props.map((p) => [p.x, p.y, p.style, p.turn, p.full ? 2 : 1]),
    edges: [...r.edges, ...walls].map(([x, y, dir]) => [x, y, dir, 1]),
  };
  const rev = createHash('sha256').update(JSON.stringify(file)).digest('hex').slice(0, 8);
  return { ...file, rev };
}

/** JSON with one grid row or prop per line, so changes are easy to read in a diff. */
export function stringify(file: MissionFile): string {
  const body = Object.entries(file).map(([k, v]) => {
    const list = Array.isArray(v) && v.length ? `[\n${v.map((r) => `    ${JSON.stringify(r)}`).join(',\n')}\n  ]` : JSON.stringify(v);
    return `  ${JSON.stringify(k)}: ${list}`;
  });
  return `{\n${body.join(',\n')}\n}\n`;
}
