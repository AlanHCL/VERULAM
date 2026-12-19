// The campaign: which districts are held, and the squad that carries over between missions.
// Plain data and pure functions; nothing here touches the screen or storage.
import type { GameState, PlayerClass, SquadMember, UnitMods } from '../core';

export interface Soldier {
  /** Place in the squad, and the unit id in a mission. */
  id: string;
  name: string;
  archetype: PlayerClass;
  xp: number;
  kills: number;
  missions: number;
  /** One per promotion taken, in order. */
  perks: string[];
}

export interface Campaign {
  version: 1;
  /** Districts taken, with the number of turns each one took. */
  held: Record<string, number>;
  squad: Soldier[];
  fallen: { name: string; archetype: PlayerClass; rank: number; mission: string }[];
  /** How many names from the recruit list have been used. */
  recruits: number;
}

export interface Perk {
  id: string;
  label: string;
  text: string;
  mods: UnitMods;
}

const perk = (id: string, label: string, text: string, mods: UnitMods): Perk => ({ id, label, text, mods });

const P = {
  sharp: perk('sharp', 'Sharp Eye', '+8 aim', { aim: 8 }),
  dead: perk('dead', 'Dead Shot', '+10 aim', { aim: 10 }),
  tough: perk('tough', 'Tough', '+2 health', { maxHp: 2 }),
  light: perk('light', 'Light Kit', 'Moves 2 tiles further', { mobility: 2 }),
  vest: perk('vest', 'Plate Vest', '+1 armour', { armour: 1 }),
  wary: perk('wary', 'Wary', '+8 defence', { defence: 8 }),
  ghost: perk('ghost', 'Hard to Hit', '+10 defence', { defence: 10 }),
  pouch: perk('pouch', 'Extra Pouch', '+1 grenade', { grenades: 1 }),
  kit: perk('kit', 'Field Kit', '+1 medkit', { medkits: 1 }),
};

/** The two choices at each promotion. */
const CHOICES: Record<PlayerClass, [Perk, Perk][]> = {
  rifle: [[P.sharp, P.pouch], [P.tough, P.light], [P.dead, P.vest]],
  scout: [[P.light, P.wary], [P.sharp, P.tough], [P.ghost, P.vest]],
  heavy: [[P.pouch, P.sharp], [P.vest, P.tough], [P.dead, P.light]],
  medic: [[P.kit, P.sharp], [P.light, P.tough], [P.ghost, P.vest]],
};

export const RANKS = ['Recruit', 'Regular', 'Sergeant', 'Captain'];
/** Experience needed for each rank. */
export const RANK_XP = [0, 4, 10, 17];
export const MISSION_XP = 3;
const AIM_PER_RANK = 2;

const RECRUITS = ['Marlowe', 'Adeyemi', 'Kowalska', 'Finch', 'Nair', 'Hollis', 'Tran', 'Ashby', 'Osei', 'Varga', 'Lindqvist', 'Bello', 'Crane', 'Haddad', 'Whitlock', 'Duarte'];

const recruit = (id: string, archetype: PlayerClass, name: string, xp = 0): Soldier => ({ id, name, archetype, xp, kills: 0, missions: 0, perks: [] });

export function newCampaign(): Campaign {
  return {
    version: 1,
    held: {},
    squad: [
      recruit('a1', 'rifle', 'Okafor'),
      recruit('a2', 'scout', 'Pell'),
      recruit('a3', 'heavy', 'Brandt'),
      recruit('a4', 'medic', 'Sethi'),
    ],
    fallen: [],
    recruits: 0,
  };
}

export function rankOf(s: Soldier): number {
  return RANK_XP.filter((x) => s.xp >= x).length - 1;
}

/** The promotion waiting to be chosen, if any. */
export function promotion(s: Soldier): [Perk, Perk] | null {
  return s.perks.length < rankOf(s) ? (CHOICES[s.archetype][s.perks.length] ?? null) : null;
}

export function perksOf(s: Soldier): Perk[] {
  return s.perks.flatMap((id, k) => CHOICES[s.archetype][k]?.find((p) => p.id === id) ?? []);
}

export function promote(c: Campaign, soldierId: string, perkId: string): Campaign {
  return {
    ...c,
    squad: c.squad.map((s) => (s.id === soldierId && promotion(s)?.some((p) => p.id === perkId) ? { ...s, perks: [...s.perks, perkId] } : s)),
  };
}

/** The squad as the rules engine wants it, with promotions worked in. */
export function squadFor(c: Campaign): SquadMember[] {
  return c.squad.map((s) => {
    const mods: UnitMods = { aim: rankOf(s) * AIM_PER_RANK };
    for (const p of perksOf(s)) {
      for (const [k, v] of Object.entries(p.mods) as [keyof UnitMods, number][]) mods[k] = (mods[k] ?? 0) + v;
    }
    return { id: s.id, archetype: s.archetype, name: s.name, rank: rankOf(s), mods };
  });
}

export interface Debrief {
  campaign: Campaign;
  /** Ids of soldiers with a new promotion to choose. */
  promoted: string[];
  lost: { name: string; by: string }[];
}

/**
 * Works a won mission into the campaign. Soldiers who were down but alive are carried home.
 * The dead are replaced by recruits with some experience, so a bad day can be recovered from.
 * Losing a mission changes nothing: it is simply tried again.
 */
export function settle(c: Campaign, missionId: string, s: GameState): Debrief {
  if (s.outcome !== 'victory' || c.held[missionId] !== undefined) return { campaign: c, promoted: [], lost: [] };
  const held = { ...c.held, [missionId]: s.turn };
  const fallen = c.fallen.slice();
  const promoted: string[] = [];
  const lost: Debrief['lost'] = [];
  let { recruits } = c;
  const squad = c.squad.map((m) => {
    const u = s.units[m.id];
    if (!u) return m;
    if (u.life === 'dead') {
      const name = RECRUITS[recruits++ % RECRUITS.length]!;
      fallen.push({ name: m.name, archetype: m.archetype, rank: rankOf(m), mission: missionId });
      lost.push({ name: m.name, by: name });
      const fresh = recruit(m.id, m.archetype, name, (Object.keys(held).length - 1) * MISSION_XP);
      if (promotion(fresh)) promoted.push(m.id);
      return fresh;
    }
    const kills = u.kills ?? 0;
    const next = { ...m, xp: m.xp + MISSION_XP + kills, kills: m.kills + kills, missions: m.missions + 1 };
    if (promotion(next)) promoted.push(m.id);
    return next;
  });
  return { campaign: { version: 1, held, squad, fallen, recruits }, promoted, lost };
}

/** Reads a stored campaign, or null if it is missing or damaged. */
export function parseCampaign(json: string | null): Campaign | null {
  try {
    const c = JSON.parse(json ?? 'null') as Campaign | null;
    const ok = c?.version === 1 && Array.isArray(c.squad) && c.squad.length === 4 && Array.isArray(c.fallen) && typeof c.held === 'object' && c.held !== null &&
      c.squad.every((s) => s.archetype in CHOICES && Array.isArray(s.perks) && Number.isFinite(s.xp));
    return ok ? c : null;
  } catch {
    return null;
  }
}
