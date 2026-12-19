// Autosave. The core state is plain JSON (including the RNG), so it is stored verbatim.
import type { GameState, WeaponId } from '../core';

const KEY = 'verulam.mission';

/** Weapon ids used by saves from before the Hollow were re-armed. */
const RENAMED: Record<string, WeaponId> = { claws: 'gladius', lance: 'pilum', tombCannon: 'crossbow' };

export function saveGame(s: GameState): void {
  try {
    if (s.phase === 'ended') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Private browsing or full storage: play on without saving.
  }
}

function read(): GameState | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as GameState | null;
    return s && s.version === 1 && s.phase !== 'ended' ? s : null;
  } catch {
    return null;
  }
}

/** Map id of the mission in progress, if there is one. */
export function savedMapId(): string | null {
  return read()?.missionId ?? null;
}

/** The saved mission, as long as it was played on exactly this map. */
export function loadGame(mapId: string): GameState | null {
  const s = read();
  if (s?.missionId !== mapId) return null;
  for (const u of Object.values(s.units)) u.weapon = RENAMED[u.weapon] ?? u.weapon;
  return s;
}
