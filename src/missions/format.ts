// The mission files in public/maps, written by tools/build-map.ts, and how they become a MapGrid.
// Imports carry .ts extensions because the map tool runs this file directly in Node.
import { Cover, Tile } from '../core/types.ts';
import type { BuildingInfo, CoverLevel, EnemyType, MapGrid, Objective, PropLook, SurfaceKind, Vec2 } from '../core/types.ts';

type XY = [x: number, y: number];

export interface MissionFile {
  format: 1;
  /** Fingerprint of the contents: a save made on a different version of the map is not resumed. */
  rev: string;
  id: string;
  name: string;
  brief: string;
  /** What to do, in a few words. Left out when it is simply clearing the map. */
  goal?: string;
  win: string;
  lose: string;
  attribution: string;
  /** Date of the OpenStreetMap data. */
  mapDate?: string;
  centre: { lat: number; lon: number };
  bearing: number;
  tileSize: number;
  objective: Objective;
  player: XY[];
  pods: { id: string; at: XY; units: EnemyType[]; wakes?: number }[];
  zones: Record<string, XY[]>;
  /** One character per tile, see SURFACE_CHARS. */
  surface: string[];
  /** One character per tile: an index into `buildings` through BUILDING_CHARS, or '.'. */
  building: string[];
  buildings: BuildingInfo[];
  props: [x: number, y: number, style: PropLook['style'], turn: number, cover: CoverLevel][];
  edges: [x: number, y: number, dir: 'N' | 'W', cover: CoverLevel][];
}

export const SURFACE_CHARS: Record<SurfaceKind, string> = { road: 'r', paving: 'p', grass: 'g', water: 'w', rail: 't' };
export const BUILDING_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

const SURFACE_OF = new Map(Object.entries(SURFACE_CHARS).map(([k, c]) => [c, k as SurfaceKind]));

export function decodeMission(f: MissionFile): MapGrid {
  if (f.format !== 1) throw new Error(`Unknown mission format ${String(f.format)}`);
  const height = f.surface.length;
  const width = f.surface[0]!.length;
  if (f.building.length !== height || [...f.surface, ...f.building].some((row) => row.length !== width)) {
    throw new Error(`${f.id}: grid rows do not line up`);
  }
  const n = width * height;
  const vec = ([x, y]: XY): Vec2 => ({ x, y });

  const surface = [...f.surface.join('')].map((c) => SURFACE_OF.get(c)!);
  const buildingId = [...f.building.join('')].map((c) => (c === '.' ? -1 : BUILDING_CHARS.indexOf(c)));
  const map: MapGrid = {
    id: `${f.id}@${f.rev}`,
    name: f.name,
    width,
    height,
    tileSize: f.tileSize,
    elevation: new Array<number>(n).fill(0),
    blockHeight: buildingId.map((b) => (b < 0 ? 0 : f.buildings[b]!.levels)),
    terrain: {
      kind: buildingId.map((b, i) => (b >= 0 || surface[i] === 'water' ? Tile.Impassable : Tile.Open)),
      propCover: new Array<CoverLevel>(n).fill(Cover.None),
      edgeN: new Array<CoverLevel>(n).fill(Cover.None),
      edgeW: new Array<CoverLevel>(n).fill(Cover.None),
    },
    spawns: { player: f.player.map(vec), pods: f.pods.map((p) => ({ id: p.id, at: vec(p.at), units: p.units, ...(p.wakes ? { wakes: p.wakes } : {}) })) },
    zones: Object.fromEntries(Object.entries(f.zones).map(([k, v]) => [k, v.map(vec)])),
    surface,
    buildings: { id: buildingId, info: f.buildings },
    props: f.props.map(([x, y, style, turn]) => ({ x, y, style, turn, full: false })),
  };
  f.props.forEach(([x, y, , , cover], k) => {
    const i = y * width + x;
    const full = cover === Cover.Full;
    map.terrain.kind[i] = Tile.Prop;
    map.terrain.propCover[i] = cover;
    if (full) map.blockHeight[i] = 1;
    map.props![k]!.full = full;
  });
  for (const [x, y, dir, cover] of f.edges) map.terrain[dir === 'N' ? 'edgeN' : 'edgeW'][y * width + x] = cover;
  return map;
}
