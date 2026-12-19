import { Cover, Tile } from './types';
import type { CoverLevel, Dir4, MapGrid, Terrain, Vec2 } from './types';

export const N = 0 as const;
export const E = 1 as const;
export const S = 2 as const;
export const W = 3 as const;
export const ALL_DIRS: readonly Dir4[] = [0, 1, 2, 3];
export const DIRS: readonly Vec2[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

export function inBounds(map: MapGrid, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < map.width && y < map.height;
}

export function toIndex(map: MapGrid, x: number, y: number): number {
  return y * map.width + x;
}

export function fromIndex(map: MapGrid, i: number): Vec2 {
  return { x: i % map.width, y: Math.floor(i / map.width) };
}

export function samePos(a: Vec2, b: Vec2): boolean {
  return a.x === b.x && a.y === b.y;
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Distance in whole tiles, used for weapon range tables. */
export function rangeTiles(a: Vec2, b: Vec2): number {
  return Math.round(distance(a, b));
}

export function chebyshev(a: Vec2, b: Vec2): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

/** Cover stored on the edge between (x,y) and its neighbour in `dir`. Ignores neighbouring tiles. */
export function edgeRaw(map: MapGrid, t: Terrain, x: number, y: number, dir: Dir4): CoverLevel {
  switch (dir) {
    case N:
      return t.edgeN[toIndex(map, x, y)]!;
    case W:
      return t.edgeW[toIndex(map, x, y)]!;
    case S:
      return y + 1 < map.height ? t.edgeN[toIndex(map, x, y + 1)]! : Cover.None;
    case E:
      return x + 1 < map.width ? t.edgeW[toIndex(map, x + 1, y)]! : Cover.None;
  }
}

export function setEdge(map: MapGrid, t: Terrain, x: number, y: number, dir: Dir4, c: CoverLevel): void {
  switch (dir) {
    case N:
      t.edgeN[toIndex(map, x, y)] = c;
      return;
    case W:
      t.edgeW[toIndex(map, x, y)] = c;
      return;
    case S:
      if (y + 1 < map.height) t.edgeN[toIndex(map, x, y + 1)] = c;
      return;
    case E:
      if (x + 1 < map.width) t.edgeW[toIndex(map, x + 1, y)] = c;
      return;
  }
}

/**
 * Cover a unit standing on (x,y) gets from direction `dir`:
 * the stored edge, a building or raised ground next to it (full), or a prop next to it.
 */
export function coverOnEdge(map: MapGrid, t: Terrain, x: number, y: number, dir: Dir4): CoverLevel {
  let c: CoverLevel = edgeRaw(map, t, x, y, dir);
  const nx = x + DIRS[dir]!.x;
  const ny = y + DIRS[dir]!.y;
  if (!inBounds(map, nx, ny)) return c;
  const n = toIndex(map, nx, ny);
  const kind = t.kind[n];
  if (kind === Tile.Impassable && map.blockHeight[n]! > 0) return Cover.Full;
  if (map.elevation[n]! > map.elevation[toIndex(map, x, y)]!) return Cover.Full;
  if (kind === Tile.Prop && t.propCover[n]! > c) c = t.propCover[n]!;
  return c;
}

export function isWalkable(map: MapGrid, t: Terrain, x: number, y: number): boolean {
  return inBounds(map, x, y) && t.kind[toIndex(map, x, y)] === Tile.Open;
}

/** Top of whatever stands on tile i, in levels. */
export function tileTop(map: MapGrid, t: Terrain, i: number): number {
  return map.elevation[i]! + (t.kind[i] !== Tile.Open ? map.blockHeight[i]! : 0);
}

export function cloneTerrain(t: Terrain): Terrain {
  return {
    kind: t.kind.slice(),
    propCover: t.propCover.slice(),
    edgeN: t.edgeN.slice(),
    edgeW: t.edgeW.slice(),
  };
}
