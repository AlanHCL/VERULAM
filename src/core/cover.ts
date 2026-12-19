// Directional cover and flanking.
import { ALL_DIRS, coverOnEdge, DIRS } from './grid';
import { Cover } from './types';
import type { CoverLevel, Dir4, MapGrid, Terrain, Vec2 } from './types';

/** Directions whose outward normal points (at least partly) towards `from`. */
export function facingDirs(target: Vec2, from: Vec2): Dir4[] {
  const vx = from.x - target.x;
  const vy = from.y - target.y;
  return ALL_DIRS.filter((d) => DIRS[d]!.x * vx + DIRS[d]!.y * vy > 0);
}

/** Best cover the target has against an attacker at `from`. None = flanked. */
export function coverAgainst(map: MapGrid, t: Terrain, target: Vec2, from: Vec2): CoverLevel {
  let best: CoverLevel = Cover.None;
  for (const d of facingDirs(target, from)) {
    const c = coverOnEdge(map, t, target.x, target.y, d);
    if (c > best) best = c;
  }
  return best;
}

/** Cover on each of the four sides of a tile (for the UI shield icons). */
export function coverShields(map: MapGrid, t: Terrain, pos: Vec2): [CoverLevel, CoverLevel, CoverLevel, CoverLevel] {
  return [
    coverOnEdge(map, t, pos.x, pos.y, 0),
    coverOnEdge(map, t, pos.x, pos.y, 1),
    coverOnEdge(map, t, pos.x, pos.y, 2),
    coverOnEdge(map, t, pos.x, pos.y, 3),
  ];
}

export function bestCover(map: MapGrid, t: Terrain, pos: Vec2): CoverLevel {
  return Math.max(...coverShields(map, t, pos)) as CoverLevel;
}
