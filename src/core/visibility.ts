// Fog of war and who-can-see-whom.
import { canSeePos, canSeeTile } from './los';
import { activeUnits, otherFaction } from './units';
import type { Faction, GameState, MapGrid, Unit } from './types';

/** Can `viewer` see `target` (both peeking from cover where possible)? */
export function unitCanSee(map: MapGrid, s: GameState, viewer: Unit, target: Unit): boolean {
  if (viewer.life !== 'ok' || target.life === 'dead') return false;
  return canSeePos(map, s.terrain, viewer.pos, target.pos, viewer.sight);
}

/** Enemies this unit can personally see. */
export function enemiesSeenBy(map: MapGrid, s: GameState, viewer: Unit): Unit[] {
  return activeUnits(s, otherFaction(viewer.faction)).filter((e) => unitCanSee(map, s, viewer, e));
}

/** Enemies seen by anyone on `faction` (shared squad vision). */
export function visibleEnemies(map: MapGrid, s: GameState, faction: Faction): Unit[] {
  const viewers = activeUnits(s, faction);
  return activeUnits(s, otherFaction(faction)).filter((e) =>
    viewers.some((v) => unitCanSee(map, s, v, e)),
  );
}

/** 1 for every tile currently visible to `faction`. */
export function visibleTiles(map: MapGrid, s: GameState, faction: Faction): Uint8Array {
  const out = new Uint8Array(map.width * map.height);
  for (const u of activeUnits(s, faction)) {
    const r = u.sight;
    const x0 = Math.max(0, Math.floor(u.pos.x - r));
    const x1 = Math.min(map.width - 1, Math.ceil(u.pos.x + r));
    const y0 = Math.max(0, Math.floor(u.pos.y - r));
    const y1 = Math.min(map.height - 1, Math.ceil(u.pos.y + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * map.width + x;
        if (out[i]) continue;
        if (canSeeTile(map, s.terrain, u.pos, { x, y }, r)) out[i] = 1;
      }
    }
  }
  return out;
}

/** Marks the player's currently visible tiles as explored (mutates `s`). */
export function updateExplored(map: MapGrid, s: GameState): void {
  const vis = visibleTiles(map, s, 'player');
  for (let i = 0; i < vis.length; i++) if (vis[i]) s.explored[i] = 1;
}
