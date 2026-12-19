// Hit chance, shot resolution and damage.
import { coverAgainst } from './cover';
import { getWeapon, maxRange } from './data/weapons';
import { chebyshev, edgeRaw, isWalkable, rangeTiles, toIndex } from './grid';
import { randInt, rollD100 } from './rng';
import { unitCanSee } from './visibility';
import { hasStatus } from './units';
import { Cover } from './types';
import type {
  CoverLevel,
  Dir4,
  GameEvent,
  GameState,
  HitBreakdown,
  MapGrid,
  ShotResult,
  Unit,
} from './types';

export const COVER_PENALTY: Record<CoverLevel, number> = { 0: 0, 1: 20, 2: 40 };
export const HUNKER_COVER_MULT = 2;
export const HUNKER_DEFENCE = 15;
export const HEIGHT_BONUS = 20;
export const SUPPRESSED_PENALTY = 30;
export const REACTION_PENALTY = 15;
export const FLANK_CRIT = 30;
export const STEADY_AIM = 15;
export const STEADY_CRIT = 10;

const clamp = (v: number) => Math.max(0, Math.min(100, v));

/**
 * Melee reach: adjacent (including diagonals) and not through a full wall.
 * A diagonal attack needs at least one open way round the corner.
 */
export function meleeReachable(map: MapGrid, s: GameState, a: Unit, b: Unit): boolean {
  if (chebyshev(a.pos, b.pos) !== 1) return false;
  const dx = b.pos.x - a.pos.x;
  const dy = b.pos.y - a.pos.y;
  const hx: Dir4 = dx > 0 ? 1 : 3;
  const vy: Dir4 = dy > 0 ? 2 : 0;
  const t = s.terrain;
  if (dx === 0) return edgeRaw(map, t, a.pos.x, a.pos.y, vy) !== Cover.Full;
  if (dy === 0) return edgeRaw(map, t, a.pos.x, a.pos.y, hx) !== Cover.Full;
  const viaX =
    isWalkable(map, t, a.pos.x + dx, a.pos.y) &&
    edgeRaw(map, t, a.pos.x, a.pos.y, hx) !== Cover.Full &&
    edgeRaw(map, t, a.pos.x + dx, a.pos.y, vy) !== Cover.Full;
  const viaY =
    isWalkable(map, t, a.pos.x, a.pos.y + dy) &&
    edgeRaw(map, t, a.pos.x, a.pos.y, vy) !== Cover.Full &&
    edgeRaw(map, t, a.pos.x, a.pos.y + dy, hx) !== Cover.Full;
  return viaX || viaY;
}

export interface HitOptions {
  reaction?: boolean;
}

/** The full breakdown the UI shows before the player confirms a shot. */
export function hitChance(
  map: MapGrid,
  s: GameState,
  shooter: Unit,
  target: Unit,
  opts: HitOptions = {},
): HitBreakdown {
  const w = getWeapon(shooter.weapon);
  const distance = rangeTiles(shooter.pos, target.pos);
  const hunkered = hasStatus(target, 'hunkered');

  let coverLevel: CoverLevel = Cover.None;
  if (!w.melee) coverLevel = coverAgainst(map, s.terrain, target.pos, shooter.pos);
  const flanked = coverLevel === Cover.None;
  let cover = 0 - COVER_PENALTY[coverLevel]; // "0 -" avoids negative zero
  if (hunkered) cover *= HUNKER_COVER_MULT;

  const defence = 0 - (target.defence + (hunkered ? HUNKER_DEFENCE : 0));
  const se = map.elevation[toIndex(map, shooter.pos.x, shooter.pos.y)]!;
  const te = map.elevation[toIndex(map, target.pos.x, target.pos.y)]!;
  const height = se > te ? HEIGHT_BONUS : 0;
  const range = w.rangeMods[Math.min(distance, w.rangeMods.length - 1)]!;
  const suppression = hasStatus(shooter, 'suppressed') ? -SUPPRESSED_PENALTY : 0;
  const reaction = opts.reaction ? -REACTION_PENALTY : 0;
  const steady = !opts.reaction && hasStatus(shooter, 'steady');
  const ability = steady ? STEADY_AIM : 0;

  const total = clamp(shooter.aim + cover + defence + height + range + suppression + reaction + ability);
  // Reaction shots never crit.
  const crit = opts.reaction
    ? 0
    : clamp(w.critBase + (flanked && !w.melee ? FLANK_CRIT : 0) + (steady ? STEADY_CRIT : 0));

  return {
    aim: shooter.aim,
    cover,
    defence,
    height,
    range,
    suppression,
    reaction,
    ability,
    total,
    crit,
    flanked,
    coverLevel,
    distance,
  };
}

/** Why `shooter` can't target `target` (ignoring AP/ammo), or null if it can. */
export function targetError(map: MapGrid, s: GameState, shooter: Unit, target: Unit): string | null {
  if (target.faction === shooter.faction) return 'Cannot target an ally';
  if (target.life !== 'ok') return 'Target is not active';
  const w = getWeapon(shooter.weapon);
  if (w.melee) return meleeReachable(map, s, shooter, target) ? null : 'Target not adjacent';
  if (rangeTiles(shooter.pos, target.pos) > maxRange(w)) return 'Out of range';
  if (!unitCanSee(map, s, shooter, target)) return 'No line of sight';
  return null;
}

/** All enemies `shooter` could fire at right now, with hit chances (for target cycling). */
export function targetsFor(map: MapGrid, s: GameState, shooter: Unit): { target: Unit; hit: HitBreakdown }[] {
  return Object.keys(s.units)
    .sort()
    .map((id) => s.units[id]!)
    .filter((t) => targetError(map, s, shooter, t) === null)
    .map((t) => ({ target: t, hit: hitChance(map, s, shooter, t) }));
}

/** Counts a kill once an enemy has just died by `by`'s hand. */
export function creditKill(by: Unit, target: Unit): void {
  if (target.life === 'dead' && target.faction !== by.faction) by.kills = (by.kills ?? 0) + 1;
}

/**
 * Applies damage, handling downed/killed. Player units go down at 0 HP and bleed out;
 * enemies (and units already down) die.
 */
export function applyDamage(s: GameState, target: Unit, amount: number, events: GameEvent[]): void {
  if (target.life === 'dead') return;
  if (target.life === 'downed') {
    target.life = 'dead';
    target.bleedOut = null;
    events.push({ type: 'killed', unitId: target.id });
    return;
  }
  target.hp = Math.max(0, target.hp - amount);
  events.push({ type: 'damaged', unitId: target.id, amount, hp: target.hp });
  if (target.hp > 0) return;

  clearStatusesOnIncapacitate(s, target, events);
  if (target.faction === 'player') {
    target.life = 'downed';
    target.bleedOut = 3;
    events.push({ type: 'downed', unitId: target.id });
  } else {
    target.life = 'dead';
    events.push({ type: 'killed', unitId: target.id });
  }
}

/** Drops overwatch/suppression etc. when a unit goes down or dies. */
export function clearStatusesOnIncapacitate(s: GameState, u: Unit, events: GameEvent[]): void {
  for (const st of u.statuses) {
    if (st.kind === 'suppressing') {
      const victim = s.units[st.target];
      if (victim) {
        victim.statuses = victim.statuses.filter((x) => !(x.kind === 'suppressed' && x.by === u.id));
        events.push({ type: 'statusChanged', unitId: victim.id, statuses: victim.statuses.slice() });
      }
    }
  }
  if (u.statuses.length) {
    u.statuses = [];
    events.push({ type: 'statusChanged', unitId: u.id, statuses: [] });
  }
}

/**
 * Rolls and applies one shot (ammo is the caller's job).
 * RNG draw order is fixed: hit roll, then crit roll (on hit), then damage roll (on hit).
 */
export function resolveShot(
  map: MapGrid,
  s: GameState,
  shooter: Unit,
  target: Unit,
  events: GameEvent[],
  opts: HitOptions = {},
): ShotResult {
  const hit = hitChance(map, s, shooter, target, opts);
  const w = getWeapon(shooter.weapon);
  const roll = rollD100(s.rng);
  let result: ShotResult = 'miss';
  let damage = 0;
  if (roll < hit.total) {
    const crit = rollD100(s.rng) < hit.crit;
    result = crit ? 'crit' : 'hit';
    const raw = randInt(s.rng, w.damage[0], w.damage[1]) + (crit ? w.critDamage : 0);
    damage = Math.max(1, raw - target.armour);
  }
  events.push({
    type: 'shot',
    unitId: shooter.id,
    targetId: target.id,
    hit,
    roll,
    result,
    damage,
    ...(opts.reaction ? { reaction: true } : {}),
  });
  if (damage > 0) applyDamage(s, target, damage, events);
  creditKill(shooter, target);
  return result;
}
