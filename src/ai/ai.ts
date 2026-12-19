// Utility AI. chooseCommand() returns the next command for whichever side's phase it is;
// the caller applies it and asks again until it gets 'endTurn'. Pure and deterministic.
//
// Every option is scored as   value of the tile it ends on + value of what can be done from there.
import {
  activeUnits,
  canAct,
  computeReach,
  coverAgainst,
  getWeapon,
  grid,
  hasStatus,
  hitChance,
  isDormant,
  moveAllowance,
  pathTo,
  targetError,
  unitCanSee,
} from '../core';
import type { Command, GameState, MapGrid, Unit, Vec2 } from '../core';

const W = {
  /** Per average cover level (0–2) against nearby foes. */
  cover: 12,
  /** Standing where somebody flanks you. */
  exposed: -14,
  /** Per tile away from the preferred distance (ranged units). */
  spacing: 0.9,
  /** Per tile still to cover when nobody is in sight: strong enough to leave good cover. */
  hunting: 2.5,
  /** Per tile away from the place to be held, or the way out, while there are foes about. */
  holdGround: 4,
  headForExit: 2.5,
  /** Per tile away from the prey (melee units). */
  rush: 3,
  /** A full-damage, 100% shot is worth this. */
  shot: 100,
  kill: 35,
  wounded: 12,
  flank: 10,
  overwatch: 20,
  /** Overwatch when there is already somebody to shoot at. */
  overwatchInContact: 6,
  wardenOverwatch: 34,
  suppress: 42,
  hunker: 30,
  reload: 16,
};
const PREFERRED_DISTANCE = 8;
/** With nobody in sight, ranged units close in instead of sitting at their ideal distance. */
const HUNTING_DISTANCE = 1;
const UNREACHABLE = 200;
/** After this many turns nobody sits and waits any more, so a stand-off always ends. */
const PATIENCE = 15;
/** Foes further away than this don't influence cover choice. */
const THREAT_RANGE = 20;

/** Wardens pin, Lancemen shoot, Drudges charge last. */
const ORDER: Partial<Record<Unit['archetype'], number>> = { warden: 0, lanceman: 1, drudge: 3 };

export function chooseCommand(map: MapGrid, s: GameState): Command {
  const mine = s.phase === 'player' ? 'player' : 'hollow';
  const foes = activeUnits(s, mine === 'player' ? 'hollow' : 'player');
  // With the field clear there may still be somewhere to get to.
  if (foes.length === 0 && !(mine === 'player' && s.objective.kind === 'reachEvac')) return { type: 'endTurn' };
  const ready = activeUnits(s, mine)
    .filter((u) => canAct(s, u) && !isDormant(s, u))
    .sort((a, b) => (ORDER[a.archetype] ?? 2) - (ORDER[b.archetype] ?? 2));
  const u = ready[0];
  return u ? planUnit(map, s, u, foes) : { type: 'endTurn' };
}

interface Followup {
  value: number;
  /** The command, valid only when the unit is already standing on the tile. */
  cmd: Command | null;
}

function planUnit(map: MapGrid, s: GameState, u: Unit, foes: Unit[]): Command {
  const w = getWeapon(u.weapon);
  if (!w.melee && u.ammo <= 0) return { type: 'reload', unitId: u.id };

  const fields = foes.map((f) => walkingDistance(map, s, u, f));
  const here = grid.toIndex(map, u.pos.x, u.pos.y);
  const contact = foes.some((f) => unitCanSee(map, s, u, f));
  let ideal = contact ? PREFERRED_DISTANCE : HUNTING_DISTANCE;
  // With nobody to fight, or a blade in hand, the mission's goal pulls as well.
  const goal = goalField(map, s, u);
  if (goal && u.faction === 'player' && !contact) {
    fields.splice(0, fields.length, goal);
    ideal = 0;
  } else if (goal && u.faction === 'hollow' && (!contact || w.melee)) fields.push(goal);

  // Fighting for a place, the squad does not stray far from it.
  const leash = goal && u.faction === 'player' && contact ? (s.objective.kind === 'defend' ? W.holdGround : W.headForExit) : 0;
  const pull = (i: number) => (leash ? goal![i]! * leash : 0);

  const stay = bestFollowup(map, s, u, foes);
  let best = tileValue(map, s, u, u.pos, here, foes, fields, ideal) + stay.value - pull(here);
  let bestCmd: Command = stay.cmd ?? { type: 'hunker', unitId: u.id };

  if (!w.melee && u.ammo === 1 && W.reload + best - stay.value > best) {
    best = W.reload + best - stay.value;
    bestCmd = { type: 'reload', unitId: u.id };
  }

  const reach = computeReach(map, s, u);
  const { blue } = moveAllowance(u);
  let target: Vec2 | null = null;
  for (const [i, node] of reach.nodes) {
    if (i === here) continue;
    const p = grid.fromIndex(map, i);
    if (Object.values(s.units).some((o) => o.life !== 'dead' && grid.samePos(o.pos, p))) continue;
    let score = tileValue(map, s, u, p, i, foes, fields, ideal) - node.cost * 0.05 - pull(i);
    // Moving under suppression draws fire.
    if (hasStatus(u, 'suppressed')) score -= 15;
    if (node.cost <= blue && u.ap >= 2) score += bestFollowup(map, s, { ...u, pos: p }, foes).value;
    if (score > best + 1e-9) {
      best = score;
      target = p;
    }
  }
  if (target) return { type: 'move', unitId: u.id, path: pathTo(map, reach, target)! };
  return bestCmd;
}

/** Best non-move action for `u` at u.pos (which may be hypothetical). */
function bestFollowup(map: MapGrid, s: GameState, u: Unit, foes: Unit[]): Followup {
  const w = getWeapon(u.weapon);
  let best: Followup = { value: 0, cmd: null };
  const offer = (value: number, cmd: Command) => {
    if (value > best.value) best = { value, cmd };
  };

  let contact = false;
  for (const f of foes) {
    if (targetError(map, s, u, f) !== null) continue;
    contact = true;
    const h = hitChance(map, s, u, f);
    const avg = Math.max(1, (w.damage[0] + w.damage[1]) / 2 + (h.crit / 100) * w.critDamage - f.armour);
    const p = h.total / 100;
    let v = p * W.shot * Math.min(1, avg / Math.min(f.hp, 6));
    if (avg >= f.hp) v += p * W.kill;
    v += p * W.wounded * (1 - f.hp / f.maxHp);
    if (h.flanked) v += p * W.flank;
    offer(v, { type: 'shoot', unitId: u.id, targetId: f.id });
    if (u.abilities.includes('suppress') && !u.cooldowns.suppress && !hasStatus(u, 'suppressed') && u.ammo >= 2 && !hasStatus(f, 'suppressed') && h.total < 55 && s.turn <= PATIENCE) {
      offer(W.suppress, { type: 'ability', unitId: u.id, ability: 'suppress', targetId: f.id });
    }
  }
  if (!w.melee && u.ammo > 0 && s.turn <= PATIENCE) {
    const ow = contact ? W.overwatchInContact : u.archetype === 'warden' ? W.wardenOverwatch : W.overwatch;
    offer(ow, { type: 'overwatch', unitId: u.id });
  }
  // The squad only takes cover from something: hiding from nobody would never end.
  if (u.hp <= u.maxHp / 3 && !w.melee && s.turn <= PATIENCE && (contact || u.faction === 'hollow')) offer(W.hunker, { type: 'hunker', unitId: u.id });
  return best;
}

function tileValue(
  map: MapGrid,
  s: GameState,
  u: Unit,
  p: Vec2,
  index: number,
  foes: Unit[],
  fields: Float32Array[],
  ideal: number,
): number {
  let near = UNREACHABLE;
  for (const f of fields) near = Math.min(near, f[index]!);
  if (getWeapon(u.weapon).melee) return -near * W.rush;

  let sum = 0;
  let n = 0;
  let exposed = false;
  for (const f of foes) {
    if (grid.distance(p, f.pos) > THREAT_RANGE) continue;
    const c = coverAgainst(map, s.terrain, p, f.pos);
    sum += c;
    n++;
    if (c === 0) exposed = true;
  }
  let v = n ? (sum / n) * W.cover : 0;
  if (exposed) v += W.exposed;
  if (s.turn > PATIENCE) v /= 3;
  return v - Math.abs(near - ideal) * (ideal <= HUNTING_DISTANCE ? W.hunting : W.spacing);
}

/** Walking distance to the ground this side wants: the way out, or the place being held. */
function goalField(map: MapGrid, s: GameState, u: Unit): Float32Array | null {
  const o = s.objective;
  if (o.kind === 'eliminateAll' || (o.kind === 'reachEvac' && u.faction === 'hollow')) return null;
  const tiles = map.zones[o.zone] ?? [];
  const mid = tiles[Math.floor(tiles.length / 2)];
  if (!mid) return null;
  const out = walkingDistance(map, s, u, { ...u, pos: mid });
  for (const p of tiles) out[grid.toIndex(map, p.x, p.y)] = 0;
  return out;
}

/** Walking distance in tiles from every tile to foe `f`, for a unit on u's side. */
function walkingDistance(map: MapGrid, s: GameState, u: Unit, f: Unit): Float32Array {
  const out = new Float32Array(map.width * map.height).fill(UNREACHABLE);
  const ghost: Unit = { ...f, faction: u.faction };
  for (const [i, node] of computeReach(map, s, ghost, UNREACHABLE * 2).nodes) out[i] = node.cost / 2;
  return out;
}
