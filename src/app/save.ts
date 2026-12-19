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

export function loadGame(missionId: string): GameState | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as GameState | null;
    for (const u of Object.values(s?.units ?? {})) u.weapon = RENAMED[u.weapon] ?? u.weapon;
    return s && s.version === 1 && s.missionId === missionId && s.phase !== 'ended' ? s : null;
  } catch {
    return null;
  }
}
