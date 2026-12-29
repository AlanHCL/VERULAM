import { ARCHETYPES } from './data/units';
import { getWeapon } from './data/weapons';
import type { Faction, GameState, StatusEffect, Unit, UnitArchetype, Vec2 } from './types';

export interface CreateUnitOptions {
  name?: string;
  podId?: string;
  rank?: number;
  mods?: UnitMods;
}

/** What promotions add to a soldier. */
export type UnitMods = Partial<Record<'maxHp' | 'aim' | 'defence' | 'armour' | 'mobility' | 'grenades' | 'medkits', number>>;

export function createUnit(
  archetype: UnitArchetype,
  id: string,
  pos: Vec2,
  opts: CreateUnitOptions = {},
): Unit {
  const a = ARCHETYPES[archetype];
  const plus = (k: keyof UnitMods) => opts.mods?.[k] ?? 0;
  return {
    id,
    name: opts.name ?? `${a.label} ${id}`,
    faction: a.faction,
    archetype,
    rank: opts.rank ?? 0,
    pos: { x: pos.x, y: pos.y },
    hp: a.hp + plus('maxHp'),
    maxHp: a.hp + plus('maxHp'),
    armour: a.armour + plus('armour'),
    aim: a.aim + plus('aim'),
    defence: a.defence + plus('defence'),
    mobility: a.mobility + plus('mobility'),
    sight: a.sight,
    weapon: a.weapon,
    ammo: getWeapon(a.weapon).clipSize,
    grenades: a.grenades + plus('grenades'),
    medkits: a.medkits + plus('medkits'),
    abilities: a.abilities.slice(),
    cooldowns: {},
    ap: 2,
    turnEnded: false,
    life: 'ok',
    bleedOut: null,
    statuses: [],
    ...(opts.podId !== undefined ? { podId: opts.podId } : {}),
  };
}

/** Medkits are only counted outside easy mode. */
export function hasMedkit(s: GameState, u: Unit): boolean {
  return u.medkits > 0 || unlimitedMedkits(s, u);
}

export function unlimitedMedkits(s: GameState, u: Unit): boolean {
  return s.easy === true && u.archetype === 'medic';
}

export function otherFaction(f: Faction): Faction {
  return f === 'player' ? 'hollow' : 'player';
}

/** Units in a stable order (by id) so every loop over units is deterministic. */
export function unitList(s: GameState): Unit[] {
  return Object.keys(s.units)
    .sort()
    .map((id) => s.units[id]!);
}

export function activeUnits(s: GameState, faction: Faction): Unit[] {
  return unitList(s).filter((u) => u.faction === faction && u.life === 'ok');
}

export function unitAt(s: GameState, pos: Vec2): Unit | undefined {
  for (const u of Object.values(s.units)) {
    if (u.life !== 'dead' && u.pos.x === pos.x && u.pos.y === pos.y) return u;
  }
  return undefined;
}

export function hasStatus(u: Unit, kind: StatusEffect['kind']): boolean {
  return u.statuses.some((st) => st.kind === kind);
}

export function removeStatus(u: Unit, kind: StatusEffect['kind']): void {
  u.statuses = u.statuses.filter((st) => st.kind !== kind);
}

/** Is this enemy still dormant (in a pod that hasn't been activated)? */
export function isDormant(s: GameState, u: Unit): boolean {
  return u.podId !== undefined && s.pods[u.podId]?.activated === false;
}

export function canAct(s: GameState, u: Unit): boolean {
  if (s.phase === 'ended') return false;
  const want = s.phase === 'player' ? 'player' : 'hollow';
  return u.faction === want && u.life === 'ok' && u.ap > 0 && !u.turnEnded;
}
