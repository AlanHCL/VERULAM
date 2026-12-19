// Builds a MapGrid from ASCII art. Used by the unit tests and the phase 2 test grid.
//
//   .  open ground          #  building (blocks LOS, full cover)
//   h  half-cover prop      H  full-cover prop (blocks LOS for units on the ground)
//   ^  raised ground (+1)   ~  water (impassable, no cover, doesn't block LOS)
//   P  player spawn (open)  X  evac zone (open)   O  objective zone (open)
//
// Edge cover (low walls, hedges, fences along tile boundaries) can't be drawn in one
// character per tile, so it goes in `opts.edges`.
import { setEdge } from './grid';
import { Cover, Tile } from './types';
import type { CoverLevel, Dir4, MapGrid, PodSpawn, Terrain, TileKind, Vec2 } from './types';

export interface AsciiEdge {
  x: number;
  y: number;
  dir: 'N' | 'E' | 'S' | 'W';
  cover: CoverLevel;
}

export interface AsciiOptions {
  id?: string;
  name?: string;
  edges?: AsciiEdge[];
  pods?: PodSpawn[];
  /** Storeys for '#' tiles (default 2). */
  buildingHeight?: number;
}

const DIR_OF: Record<AsciiEdge['dir'], Dir4> = { N: 0, E: 1, S: 2, W: 3 };

export function parseAscii(rows: string[], opts: AsciiOptions = {}): MapGrid {
  const height = rows.length;
  const width = Math.max(...rows.map((r) => r.length));
  const n = width * height;
  const terrain: Terrain = {
    kind: new Array<TileKind>(n).fill(Tile.Open),
    propCover: new Array<CoverLevel>(n).fill(Cover.None),
    edgeN: new Array<CoverLevel>(n).fill(Cover.None),
    edgeW: new Array<CoverLevel>(n).fill(Cover.None),
  };
  const elevation = new Array<number>(n).fill(0);
  const blockHeight = new Array<number>(n).fill(0);
  const player: Vec2[] = [];
  const zones: Record<string, Vec2[]> = {};
  const addZone = (name: string, p: Vec2) => (zones[name] ??= []).push(p);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ch = rows[y]![x] ?? '.';
      const i = y * width + x;
      switch (ch) {
        case '.':
          break;
        case '#':
          terrain.kind[i] = Tile.Impassable;
          blockHeight[i] = opts.buildingHeight ?? 2;
          break;
        case 'h':
          terrain.kind[i] = Tile.Prop;
          terrain.propCover[i] = Cover.Half;
          break;
        case 'H':
          terrain.kind[i] = Tile.Prop;
          terrain.propCover[i] = Cover.Full;
          blockHeight[i] = 1;
          break;
        case '^':
          elevation[i] = 1;
          break;
        case '~':
          terrain.kind[i] = Tile.Impassable;
          break;
        case 'P':
          player.push({ x, y });
          break;
        case 'X':
          addZone('evac', { x, y });
          break;
        case 'O':
          addZone('objective', { x, y });
          break;
        default:
          throw new Error(`parseAscii: unknown tile '${ch}' at ${x},${y}`);
      }
    }
  }

  const map: MapGrid = {
    id: opts.id ?? 'ascii',
    name: opts.name ?? 'ASCII map',
    width,
    height,
    tileSize: 1.5,
    elevation,
    blockHeight,
    terrain,
    spawns: { player, pods: opts.pods ?? [] },
    zones,
  };
  for (const e of opts.edges ?? []) setEdge(map, terrain, e.x, e.y, DIR_OF[e.dir], e.cover);
  return map;
}
