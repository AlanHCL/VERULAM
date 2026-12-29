// The reducer: validate(command) and apply(state, command) → { state, events }.
// apply() never mutates its input; it works on a structured clone.
import { applyDamage, creditKill, resolveShot, targetError } from './combat';
import { ABILITY_COOLDOWN } from './data/units';
import { getWeapon, GRENADE } from './data/weapons';
import { ALL_DIRS, chebyshev, distance, inBounds, setEdge, toIndex } from './grid';
import { moveAlong } from './movement';
import { checkObjectives } from './objectives';
import { moveAllowance, pathCost } from './pathfinding';
import { activatePod, alertPod, breakConcealment, spottedPods } from './pods';
import { endPhase } from './turn';
import { canAct, hasStatus, unitList, hasMedkit, unlimitedMedkits } from './units';
import { randInt } from './rng';
import { updateExplored, visibleTiles } from './visibility';
import { Cover, Tile } from './types';
import type { ApplyResult, Command, GameEvent, GameState, MapGrid, StatusEffect, Unit, Vec2 } from './types';

export const HEAL_AMOUNT = 4;
export const SUPPRESS_AMMO = 2;

export class RuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RuleError';
  }
}

/** Returns why `cmd` is illegal in `s`, or null if it is legal. */
export function validate(map: MapGrid, s: GameState, cmd: Command): string | null {
  if (s.phase === 'ended') return 'Mission is over';
  if (cmd.type === 'endTurn') return null;
  const u = s.units[cmd.unitId];
  if (!u) return 'Unknown unit';
  if (!canAct(s, u)) return 'Unit cannot act';
  const w = getWeapon(u.weapon);

  switch (cmd.type) {
    case 'move': {
      const cost = pathCost(map, s, u, cmd.path);
      if (typeof cost === 'string') return cost;
      const { blue, yellow } = moveAllowance(u);
      if (cost > Math.max(blue, yellow)) return 'Too far';
      return null;
    }
    case 'shoot': {
      const t = s.units[cmd.targetId];
      if (!t) return 'Unknown target';
      if (!w.melee && u.ammo <= 0) return 'Out of ammo';
      return targetError(map, s, u, t);
    }
    case 'overwatch':
      if (w.melee) return 'Cannot overwatch with a melee weapon';
      if (u.ammo <= 0) return 'Out of ammo';
      return null;
    case 'hunker':
      return null;
    case 'reload':
      if (w.melee) return 'Nothing to reload';
      if (u.ammo >= w.clipSize) return 'Already fully loaded';
      return null;
    case 'grenade': {
      if (u.grenades <= 0) return 'No grenades';
      const p = cmd.target;
      if (!inBounds(map, p.x, p.y)) return 'Off the map';
      if (distance(u.pos, p) > GRENADE.range) return 'Out of range';
      if (!visibleTiles(map, s, u.faction)[toIndex(map, p.x, p.y)]) return 'Target not visible';
      return null;
    }
    case 'heal': {
      if (!hasMedkit(s, u)) return 'No medkits';
      const t = s.units[cmd.targetId];
      if (!t || t.faction !== u.faction) return 'Invalid target';
      if (chebyshev(u.pos, t.pos) > 1) return 'Target not adjacent';
      if (t.life === 'ok' && t.hp < t.maxHp) return null;
      if (t.life === 'downed' && t.bleedOut !== null) return null;
      return 'Target does not need healing';
    }
    case 'ability': {
      if (!u.abilities.includes(cmd.ability)) return 'Unit lacks that ability';
      if ((u.cooldowns[cmd.ability] ?? 0) > 0) return 'Ability on cooldown';
      switch (cmd.ability) {
        case 'steady':
          return hasStatus(u, 'steady') ? 'Already steadied' : null;
        case 'snapshot':
          return hasStatus(u, 'snapshot') ? 'Already active' : null;
        case 'suppress': {
          const t = cmd.targetId ? s.units[cmd.targetId] : undefined;
          if (!t) return 'Needs a target';
          if (w.melee) return 'Cannot suppress with a melee weapon';
          if (u.ammo < SUPPRESS_AMMO) return `Needs ${SUPPRESS_AMMO} ammo`;
          return targetError(map, s, u, t);
        }
        case 'revive': {
          if (!hasMedkit(s, u)) return 'No medkits';
          const t = cmd.targetId ? s.units[cmd.targetId] : undefined;
          if (!t || t.faction !== u.faction || t.life !== 'downed') return 'Needs a downed ally';
          if (chebyshev(u.pos, t.pos) > 1) return 'Target not adjacent';
          return null;
        }
      }
    }
  }
  return 'Unknown command';
}

export function isLegal(map: MapGrid, s: GameState, cmd: Command): boolean {
  return validate(map, s, cmd) === null;
}

export function apply(map: MapGrid, state: GameState, cmd: Command): ApplyResult {
  const err = validate(map, state, cmd);
  if (err) throw new RuleError(err);
  const s = structuredClone(state);
  const events: GameEvent[] = [];

  if (cmd.type === 'endTurn') {
    endPhase(map, s, events);
  } else {
    const u = s.units[cmd.unitId]!;
    switch (cmd.type) {
      case 'move': {
        const cost = pathCost(map, s, u, cmd.path) as number;
        u.ap -= cost <= moveAllowance(u).blue ? 1 : 2;
        moveAlong(map, s, u, cmd.path, events);
        break;
      }
      case 'shoot': {
        const t = s.units[cmd.targetId]!;
        breakConcealment(s, events);
        if (!getWeapon(u.weapon).melee) u.ammo -= 1;
        resolveShot(map, s, u, t, events);
        if (hasStatus(u, 'steady')) setStatuses(u, u.statuses.filter((x) => x.kind !== 'steady'), events);
        if (hasStatus(u, 'snapshot')) {
          setStatuses(u, u.statuses.filter((x) => x.kind !== 'snapshot'), events);
          u.ap -= 1;
        } else {
          endUnitTurn(u);
        }
        alertPod(map, s, t, events);
        break;
      }
      case 'overwatch':
        setStatuses(u, [...u.statuses, { kind: 'overwatch' }], events);
        endUnitTurn(u);
        break;
      case 'hunker':
        setStatuses(u, [...u.statuses, { kind: 'hunkered' }], events);
        endUnitTurn(u);
        break;
      case 'reload':
        u.ammo = getWeapon(u.weapon).clipSize;
        u.ap -= 1;
        events.push({ type: 'reloaded', unitId: u.id });
        break;
      case 'grenade':
        breakConcealment(s, events);
        u.grenades -= 1;
        explode(map, s, u, cmd.target, events);
        endUnitTurn(u);
        break;
      case 'heal': {
        const t = s.units[cmd.targetId]!;
        if (!unlimitedMedkits(s, u)) u.medkits -= 1;
        u.ap -= 1;
        if (t.life === 'downed') {
          t.bleedOut = null;
          events.push({ type: 'stabilised', unitId: t.id });
        } else {
          const before = t.hp;
          t.hp = Math.min(t.maxHp, t.hp + HEAL_AMOUNT);
          events.push({ type: 'healed', unitId: t.id, amount: t.hp - before, hp: t.hp });
        }
        break;
      }
      case 'ability': {
        events.push({
          type: 'abilityUsed',
          unitId: u.id,
          ability: cmd.ability,
          ...(cmd.targetId ? { targetId: cmd.targetId } : {}),
        });
        switch (cmd.ability) {
          case 'steady':
            setStatuses(u, [...u.statuses, { kind: 'steady' }], events);
            u.ap -= 1;
            break;
          case 'snapshot':
            // Free action: the next shot this turn doesn't end the unit's turn.
            setStatuses(u, [...u.statuses, { kind: 'snapshot' }], events);
            break;
          case 'suppress': {
            const t = s.units[cmd.targetId!]!;
            breakConcealment(s, events);
            u.ammo -= SUPPRESS_AMMO;
            setStatuses(t, [...t.statuses, { kind: 'suppressed', by: u.id }], events);
            setStatuses(u, [...u.statuses, { kind: 'suppressing', target: t.id }], events);
            endUnitTurn(u);
            alertPod(map, s, t, events);
            break;
          }
          case 'revive': {
            const t = s.units[cmd.targetId!]!;
            if (!unlimitedMedkits(s, u)) u.medkits -= 1;
            u.ap -= 1;
            t.life = 'ok';
            t.bleedOut = null;
            t.hp = Math.max(1, Math.floor(t.maxHp / 3));
            t.ap = 0;
            t.turnEnded = true;
            events.push({ type: 'revived', unitId: t.id, hp: t.hp });
            break;
          }
        }
        const cd = ABILITY_COOLDOWN[cmd.ability];
        if (cd > 0) u.cooldowns[cmd.ability] = cd;
        break;
      }
    }
  }

  settle(map, s, events);
  return { state: s, events };
}

function endUnitTurn(u: Unit): void {
  u.ap = 0;
  u.turnEnded = true;
}

function setStatuses(u: Unit, statuses: StatusEffect[], events: GameEvent[]): void {
  u.statuses = statuses;
  events.push({ type: 'statusChanged', unitId: u.id, statuses: statuses.slice() });
}

/** Grenade blast: damages everyone in radius (ignores armour and cover), destroys props and edge cover. */
function explode(map: MapGrid, s: GameState, thrower: Unit, at: Vec2, events: GameEvent[]): void {
  const r = GRENADE.radius;
  const destroyedTiles: Vec2[] = [];
  const t = s.terrain;
  for (let y = Math.max(0, at.y - r); y <= Math.min(map.height - 1, at.y + r); y++) {
    for (let x = Math.max(0, at.x - r); x <= Math.min(map.width - 1, at.x + r); x++) {
      if (distance(at, { x, y }) > r) continue;
      const i = toIndex(map, x, y);
      if (t.kind[i] === Tile.Prop) {
        t.kind[i] = Tile.Open;
        t.propCover[i] = Cover.None;
        destroyedTiles.push({ x, y });
      }
      for (const d of ALL_DIRS) setEdge(map, t, x, y, d, Cover.None);
    }
  }
  events.push({ type: 'explosion', unitId: thrower.id, at: { ...at }, radius: r, destroyedTiles });

  const hit: Unit[] = [];
  for (const u of unitList(s)) {
    if (u.life === 'dead' || distance(at, u.pos) > r) continue;
    const dmg = randInt(s.rng, GRENADE.damage[0], GRENADE.damage[1]);
    applyDamage(s, u, dmg, events);
    creditKill(thrower, u);
    hit.push(u);
  }
  for (const u of hit) alertPod(map, s, u, events);
}

/** After every command: activate any pods that can now see the squad, update fog, check the mission. */
function settle(map: MapGrid, s: GameState, events: GameEvent[]): void {
  if (s.phase !== 'ended') {
    for (let guard = 0; guard < 16; guard++) {
      const spotted = spottedPods(map, s);
      if (spotted.length === 0) break;
      for (const id of spotted) activatePod(map, s, id, events);
    }
  }
  updateExplored(map, s);
  checkObjectives(map, s, events, 'action');
}
