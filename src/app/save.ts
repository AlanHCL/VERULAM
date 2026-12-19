// Autosave. The core state is plain JSON (including the RNG), so it is stored verbatim.
import type { GameState } from '../core';

const KEY = 'verulam.mission';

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
    return s && s.version === 1 && s.missionId === missionId && s.phase !== 'ended' ? s : null;
  } catch {
    return null;
  }
}
