// Autosave. The core state is plain JSON (including the RNG), so it is stored verbatim.
import { newCampaign, parseCampaign } from '../campaign/campaign';
import type { Campaign } from '../campaign/campaign';
import { ARCHETYPES } from '../core';
import type { GameState, WeaponId } from '../core';

const KEY = 'verulam.mission';
const CAMPAIGN = 'verulam.campaign';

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

export function saveCampaign(c: Campaign): void {
  try {
    localStorage.setItem(CAMPAIGN, JSON.stringify(c));
  } catch {
    // As above.
  }
}

export function loadCampaign(): Campaign {
  try {
    return parseCampaign(localStorage.getItem(CAMPAIGN)) ?? newCampaign();
  } catch {
    return newCampaign();
  }
}

export function dropGame(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // As above.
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
  for (const u of Object.values(s.units)) {
    u.weapon = RENAMED[u.weapon] ?? u.weapon;
    // Easy mode first doubled the Hollow as well. They get no promotions, so theirs is the standard health.
    const usual = ARCHETYPES[u.archetype].hp;
    if (u.faction === 'hollow' && u.maxHp > usual) {
      u.maxHp = usual;
      u.hp = Math.ceil(u.hp / 2);
    }
  }
  return s;
}
