// Turns OpenStreetMap shapes into tiles. Pure functions: no files, no network.
import type { LandmarkKind, SurfaceKind } from '../../src/core/types.ts';
import type { Bounds, LatLon, OsmElement, OsmExtract } from './osm.ts';

export const TILE_M = 1.5;
const DEFAULT_LEVELS = 2;

export interface Frame {
  centre: LatLon;
  /** Compass bearing that points to the top of the grid, so a slanting street can run straight. */
  bearing: number;
  width: number;
  height: number;
  /** Draw footpaths across the grass. */
  paths?: boolean;
  /** What unmapped ground is made of. Paving unless told otherwise. */
  ground?: SurfaceKind;
  /** Metres to a tile. Raise it to fit a large site on one map; TILE_M unless told otherwise. */
  scale?: number;
}

type Pt = [x: number, y: number];
export type Seg = [Pt, Pt];

const rad = Math.PI / 180;
const M_PER_LAT = 111_260;
const mPerLon = (lat: number) => 111_320 * Math.cos(lat * rad);

/** Latitude/longitude to tile coordinates. */
export function project(f: Frame, p: LatLon): Pt {
  const e = (p.lon - f.centre.lon) * mPerLon(f.centre.lat);
  const n = (p.lat - f.centre.lat) * M_PER_LAT;
  const [c, s] = [Math.cos(f.bearing * rad), Math.sin(f.bearing * rad)];
  const m = f.scale ?? TILE_M;
  return [(e * c - n * s) / m + f.width / 2, -(e * s + n * c) / m + f.height / 2];
}

/** Area to download: a box round the grid's circumscribed circle. */
export function bounds(f: Frame): Bounds {
  const r = (Math.hypot(f.width, f.height) / 2) * (f.scale ?? TILE_M) + 15;
  const dLat = r / M_PER_LAT;
  const dLon = r / mPerLon(f.centre.lat);
  return { south: f.centre.lat - dLat, north: f.centre.lat + dLat, west: f.centre.lon - dLon, east: f.centre.lon + dLon };
}

const line = (f: Frame, g: LatLon[]): Seg[] => {
  const p = g.map((q) => project(f, q));
  return p.slice(1).map((q, i) => [p[i]!, q]);
};

/** All boundary segments of an area. Holes need no special care: the even-odd test handles them. */
function outline(f: Frame, e: OsmElement): Seg[] {
  if (e.geometry) return line(f, e.geometry);
  return (e.members ?? [])
    .filter((m) => m.type === 'way' && (m.role === 'outer' || m.role === 'inner') && m.geometry)
    .flatMap((m) => line(f, m.geometry!));
}

export function inside(segs: Seg[], x: number, y: number): boolean {
  let hit = false;
  for (const [[ax, ay], [bx, by]] of segs) {
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}

function distanceTo(segs: Seg[], x: number, y: number): number {
  let best = Infinity;
  for (const [[ax, ay], [bx, by]] of segs) {
    const [dx, dy] = [bx - ax, by - ay];
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

/** Share of tile (x, y) covered by an area, from a 5×5 sample. */
function coverage(segs: Seg[], x: number, y: number): number {
  let n = 0;
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) if (inside(segs, x + (i + 0.5) / 5, y + (j + 0.5) / 5)) n++;
  }
  return n / 25;
}

export function levelsOf(tags: Record<string, string>): number {
  const n = Number.parseFloat(tags['building:levels'] ?? '');
  if (n > 0) return Math.max(1, Math.min(8, Math.round(n)));
  const h = Number.parseFloat(tags.height ?? '');
  return h > 0 ? Math.max(1, Math.min(8, Math.round(h / 3.2))) : DEFAULT_LEVELS;
}

/** Carriageway width in metres. 0 = not a road cars use. */
export function roadWidth(tags: Record<string, string>): number {
  const typical: Record<string, number> = {
    trunk: 8, primary: 7, secondary: 7, tertiary: 6.5, unclassified: 5.5, residential: 5.5, living_street: 5, service: 3.5,
  };
  const base = typical[(tags.highway ?? '').replace('_link', '')];
  if (!base) return 0;
  const width = Number.parseFloat(tags.width ?? '');
  const lanes = Number.parseInt(tags.lanes ?? '', 10);
  return width > 0 ? width : lanes > 0 ? Math.max(3.5, lanes * 3.3) : base;
}

export interface RasterBuilding {
  name?: string;
  /** Something placed by the recipe rather than found on the map. */
  block?: LandmarkKind;
  levels: number;
  shop: boolean;
}

export interface Raster {
  width: number;
  height: number;
  surface: SurfaceKind[];
  /** Index into `buildings` per tile, or -1. */
  building: number[];
  buildings: RasterBuilding[];
  /** Tiles on pedestrian squares and markets, where stalls can stand. */
  market: boolean[];
  /** Tiles inside a mapped cemetery. */
  graveyard: boolean[];
  /** Tile indices of mapped trees. */
  trees: number[];
  /** Mapped walls, fences and hedges along tile edges. */
  edges: [x: number, y: number, dir: 'N' | 'W'][];
}

const GRASS = new Set([
  'park', 'garden', 'pitch', 'grass', 'meadow', 'recreation_ground', 'village_green', 'cemetery', 'wood', 'scrub', 'grassland',
]);
const SHOPLIKE = new Set(['restaurant', 'cafe', 'fast_food', 'bank', 'pub', 'bar', 'post_office', 'pharmacy']);
const PATHS = new Set(['footway', 'path', 'cycleway', 'pedestrian', 'track']);
const BARRIERS = new Set(['wall', 'fence', 'hedge', 'retaining_wall', 'guard_rail']);

export function rasterise(osm: OsmExtract, f: Frame): Raster {
  const { width, height } = f;
  const n = width * height;
  const r: Raster = {
    width,
    height,
    surface: new Array<SurfaceKind>(n).fill(f.ground ?? 'paving'),
    building: new Array<number>(n).fill(-1),
    buildings: [],
    market: new Array<boolean>(n).fill(false),
    graveyard: new Array<boolean>(n).fill(false),
    trees: [],
    edges: [],
  };
  const each = (fn: (x: number, y: number, i: number) => void) => {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) fn(x, y, y * width + x);
  };
  const els = osm.elements.filter((e) => e.tags);

  for (const e of els) {
    const t = e.tags!;
    if (t.building || (e.type !== 'relation' && !closed(e))) continue;
    const water = t.natural === 'water';
    const grass = [t.leisure, t.landuse, t.natural].some((v) => v && GRASS.has(v));
    const square = t.place === 'square' || (t.highway === 'pedestrian' && (t.area === 'yes' || e.type === 'relation'));
    if (!water && !grass && !square) continue;
    const segs = outline(f, e);
    each((x, y, i) => {
      if (!inside(segs, x + 0.5, y + 0.5) || r.surface[i] === 'water') return;
      if (water) r.surface[i] = 'water';
      else if (square) r.market[i] = true;
      else if (!r.market[i]) r.surface[i] = 'grass';
      if (t.landuse === 'cemetery') r.graveyard[i] = true;
      if (square && !water) r.surface[i] = 'paving';
    });
  }

  for (const e of els) {
    const t = e.tags!;
    const w = e.type === 'way' && t.area !== 'yes' && !t.tunnel ? roadWidth(t) : 0;
    if (!w || !e.geometry) continue;
    const segs = line(f, e.geometry);
    each((x, y, i) => {
      if (distanceTo(segs, x + 0.5, y + 0.5) > (f.scale ? Math.max(0.6, w / 2 / f.scale) : w / 2 / TILE_M)) return; // never broken up when shrunk
      r.surface[i] = 'road';
      r.market[i] = false;
    });
  }

  for (const e of els) {
    const t = e.tags!;
    if (e.type !== 'way' || !e.geometry || t.tunnel) continue;
    const rail = t.railway === 'rail';
    if (!rail && !(f.paths && PATHS.has(t.highway ?? ''))) continue;
    const segs = line(f, e.geometry);
    each((x, y, i) => {
      if (r.surface[i] === 'water' || distanceTo(segs, x + 0.5, y + 0.5) > (rail ? 0.85 : 0.6)) return;
      if (rail) r.surface[i] = 'rail';
      else if (r.surface[i] === 'grass') r.surface[i] = 'paving';
    });
  }
  for (const e of els) {
    if (e.tags!.railway !== 'platform') continue;
    const segs = outline(f, e);
    const area = e.type === 'relation' || closed(e);
    each((x, y, i) => {
      if (area ? inside(segs, x + 0.5, y + 0.5) : distanceTo(segs, x + 0.5, y + 0.5) < 1) r.surface[i] = 'paving';
    });
  }

  // Each tile goes to the building that covers most of it.
  const best = new Array<number>(n).fill(0.45);
  for (const e of els) {
    const t = e.tags!;
    if (!t.building || t.building === 'roof' || e.type === 'node') continue;
    const segs = outline(f, e);
    if (!segs.length) continue;
    const span = (k: 0 | 1, max: number): [number, number] => {
      const v = segs.map((s) => s[0][k]);
      return [Math.max(0, Math.floor(Math.min(...v))), Math.min(max - 1, Math.floor(Math.max(...v)))];
    };
    const [x0, x1] = span(0, width);
    const [y0, y1] = span(1, height);
    const k = r.buildings.length;
    let used = false;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const c = coverage(segs, x, y);
        const i = y * width + x;
        if (c <= best[i]!) continue;
        best[i] = c;
        r.building[i] = k;
        used = true;
      }
    }
    if (!used) continue;
    r.buildings.push({ levels: levelsOf(t), shop: !!t.shop || SHOPLIKE.has(t.amenity ?? ''), ...(t.name ? { name: t.name } : {}) });
  }

  for (const e of els) {
    if (e.type === 'node' && e.tags!.natural === 'tree') {
      const p = project(f, { lat: e.lat!, lon: e.lon! });
      const [x, y] = [Math.floor(p[0]), Math.floor(p[1])];
      if (x >= 0 && y >= 0 && x < width && y < height && r.building[y * width + x] === -1) r.trees.push(y * width + x);
    }
    if (e.type === 'way' && e.geometry && BARRIERS.has(e.tags!.barrier ?? '')) r.edges.push(...edgesAlong(line(f, e.geometry), r));
  }
  const seen = new Set<string>();
  r.edges = r.edges.filter((e) => {
    const key = e.join();
    return !seen.has(key) && seen.add(key);
  });
  return r;
}

function closed(e: OsmElement): boolean {
  const g = e.geometry;
  if (!g || g.length < 4) return false;
  const [a, b] = [g[0]!, g[g.length - 1]!];
  return a.lat === b.lat && a.lon === b.lon;
}

/** Tile edges nearest to a line, only where there is open ground on both sides. */
function edgesAlong(segs: Seg[], r: Raster): Raster['edges'] {
  const out: Raster['edges'] = [];
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < r.width && y < r.height && r.building[y * r.width + x] === -1;
  for (const [[ax, ay], [bx, by]] of segs) {
    const flat = Math.abs(bx - ax) >= Math.abs(by - ay);
    const [from, to] = flat ? [Math.min(ax, bx), Math.max(ax, bx)] : [Math.min(ay, by), Math.max(ay, by)];
    for (let k = Math.round(from); k < Math.round(to); k++) {
      const t = flat ? (k + 0.5 - ax) / (bx - ax) : (k + 0.5 - ay) / (by - ay);
      const c = Math.round(flat ? ay + t * (by - ay) : ax + t * (bx - ax));
      if (flat && open(k, c) && open(k, c - 1)) out.push([k, c, 'N']);
      if (!flat && open(c, k) && open(c - 1, k)) out.push([c, k, 'W']);
    }
  }
  return out;
}
