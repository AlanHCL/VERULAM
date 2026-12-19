// Line of sight on the tile grid.
//
// The ray runs from tile centre to tile centre. We walk every tile the segment touches
// (a "supercover" walk) using exact integer arithmetic, so results are deterministic
// and symmetric: clearLine(a, b) === clearLine(b, a).
//
// Blocking rules:
//  - An intermediate tile blocks if its top (floor + obstruction) is above the lowest
//    point of the ray inside that tile.
//  - A full-cover edge blocks if the ray passes below its top (one level above the
//    higher floor). Edges that belong to either endpoint tile never block: a unit
//    can always lean over or around its own cover, and you can always shoot at a
//    unit hiding behind cover (the cover penalty applies instead).
//  - Where the ray passes exactly through a tile corner it is only blocked if both
//    ways around the corner are blocked.
import { ALL_DIRS, coverOnEdge, DIRS, edgeRaw, inBounds, isWalkable, samePos, tileTop, toIndex } from './grid';
import type { Dir4, MapGrid, Terrain, Vec2 } from './types';
import { Cover } from './types';

/** Eye height above the floor, in levels. */
export const EYE = 0.6;

export function clearLine(map: MapGrid, t: Terrain, a: Vec2, b: Vec2): boolean {
  if (samePos(a, b)) return true;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  const dirX: Dir4 = sx > 0 ? 1 : 3;
  const dirY: Dir4 = sy > 0 ? 2 : 0;
  const h0 = map.elevation[toIndex(map, a.x, a.y)]! + EYE;
  const h1 = map.elevation[toIndex(map, b.x, b.y)]! + EYE;
  const rayAt = (tt: number) => h0 + (h1 - h0) * tt;

  const isEnd = (x: number, y: number) => (x === a.x && y === a.y) || (x === b.x && y === b.y);

  const tileBlocks = (x: number, y: number, tt: number): boolean => {
    if (isEnd(x, y)) return false;
    return tileTop(map, t, toIndex(map, x, y)) > rayAt(tt);
  };

  const edgeBlocks = (x: number, y: number, dir: Dir4, tt: number): boolean => {
    const nx = x + DIRS[dir]!.x;
    const ny = y + DIRS[dir]!.y;
    if (isEnd(x, y) || isEnd(nx, ny)) return false;
    if (edgeRaw(map, t, x, y, dir) !== Cover.Full) return false;
    const wallTop =
      Math.max(map.elevation[toIndex(map, x, y)]!, map.elevation[toIndex(map, nx, ny)]!) + 1;
    return wallTop > rayAt(tt);
  };

  let x = a.x;
  let y = a.y;
  let i = 0; // vertical grid lines crossed
  let j = 0; // horizontal grid lines crossed
  let tin = 0; // time the ray entered the current tile
  // Crossing i happens at t = (2i+1)/(2*ax); crossing j at t = (2j+1)/(2*ay).
  // Compare by cross-multiplying to stay in integers.
  while (x !== b.x || y !== b.y) {
    const kx = ax === 0 ? Infinity : (2 * i + 1) * ay;
    const ky = ay === 0 ? Infinity : (2 * j + 1) * ax;
    const tt = kx <= ky ? (2 * i + 1) / (2 * ax) : (2 * j + 1) / (2 * ay);
    // The current tile spans [tin, tt]: test against the lowest point of the ray
    // inside it, so the result is the same in both directions.
    if (!isEnd(x, y) && tileTop(map, t, toIndex(map, x, y)) > Math.min(rayAt(tin), rayAt(tt))) {
      return false;
    }
    if (kx === ky) {
      // Exactly through a corner: blocked only if both ways round are blocked.
      const viaX =
        edgeBlocks(x, y, dirX, tt) || tileBlocks(x + sx, y, tt) || edgeBlocks(x + sx, y, dirY, tt);
      const viaY =
        edgeBlocks(x, y, dirY, tt) || tileBlocks(x, y + sy, tt) || edgeBlocks(x, y + sy, dirX, tt);
      if (viaX && viaY) return false;
      x += sx;
      y += sy;
      i++;
      j++;
    } else if (kx < ky) {
      if (edgeBlocks(x, y, dirX, tt)) return false;
      x += sx;
      i++;
    } else {
      if (edgeBlocks(x, y, dirY, tt)) return false;
      y += sy;
      j++;
    }
    tin = tt;
  }
  return true;
}

/**
 * Tiles a unit can see or shoot from: its own tile, plus — if it is in cover — the open
 * orthogonal neighbours it could step out to (peeking round corners).
 */
export function viewOrigins(map: MapGrid, t: Terrain, pos: Vec2): Vec2[] {
  const out: Vec2[] = [pos];
  let inCover = false;
  for (const d of ALL_DIRS) {
    if (coverOnEdge(map, t, pos.x, pos.y, d) !== Cover.None) {
      inCover = true;
      break;
    }
  }
  if (!inCover) return out;
  for (const d of ALL_DIRS) {
    const nx = pos.x + DIRS[d]!.x;
    const ny = pos.y + DIRS[d]!.y;
    if (!inBounds(map, nx, ny) || !isWalkable(map, t, nx, ny)) continue;
    if (edgeRaw(map, t, pos.x, pos.y, d) !== Cover.None) continue;
    if (map.elevation[toIndex(map, nx, ny)] !== map.elevation[toIndex(map, pos.x, pos.y)]) continue;
    out.push({ x: nx, y: ny });
  }
  return out;
}

/** Unit-to-unit visibility with peeking on both ends, within `range` tiles. */
export function canSeePos(map: MapGrid, t: Terrain, from: Vec2, to: Vec2, range: number): boolean {
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  if (dx * dx + dy * dy > range * range) return false;
  const oa = viewOrigins(map, t, from);
  const ob = viewOrigins(map, t, to);
  for (const p of oa) for (const q of ob) if (clearLine(map, t, p, q)) return true;
  return false;
}

/** Can a unit at `from` see the tile `to` (no peeking at the far end)? Used for fog of war. */
export function canSeeTile(map: MapGrid, t: Terrain, from: Vec2, to: Vec2, range: number): boolean {
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  if (dx * dx + dy * dy > range * range) return false;
  for (const p of viewOrigins(map, t, from)) if (clearLine(map, t, p, to)) return true;
  return false;
}
