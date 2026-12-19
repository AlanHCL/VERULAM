import { describe, expect, it } from 'vitest';
import { grid, hasStatus, Tile, validate } from '../../src/core';
import { game, line, ofType, OPEN, run, unit } from './helpers';

describe('shooting', () => {
  it('uses ammo and ends the unit’s turn', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0), unit('lanceman', 'e', 0, 5, { hp: 50 })]);
    const r = run(map, s, { type: 'shoot', unitId: 'r', targetId: 'e' });
    const u = r.s.units.r!;
    expect(u.ammo).toBe(3);
    expect(u.ap).toBe(0);
    expect(u.turnEnded).toBe(true);
    expect(validate(map, r.s, { type: 'move', unitId: 'r', path: line(u.pos, { x: 1, y: 0 }) })).toBe(
      'Unit cannot act',
    );
  });

  it('can shoot after moving (move then fire)', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0), unit('lanceman', 'e', 0, 9, { hp: 50 })]);
    const r = run(
      map,
      s,
      { type: 'move', unitId: 'r', path: line({ x: 0, y: 0 }, { x: 0, y: 3 }) },
      { type: 'shoot', unitId: 'r', targetId: 'e' },
    );
    expect(ofType(r.events, 'shot')).toHaveLength(1);
  });

  it('needs ammo; reload refills for 1 AP', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0, { ammo: 0 }), unit('lanceman', 'e', 0, 5)]);
    expect(validate(map, s, { type: 'shoot', unitId: 'r', targetId: 'e' })).toBe('Out of ammo');
    const r = run(map, s, { type: 'reload', unitId: 'r' });
    expect(r.s.units.r!.ammo).toBe(4);
    expect(r.s.units.r!.ap).toBe(1);
    expect(validate(map, r.s, { type: 'reload', unitId: 'r' })).toBe('Already fully loaded');
  });

  it('armour reduces damage but at least 1 gets through', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0, { aim: 200 }), unit('warden', 'w', 0, 5)], { seed });
      const r = run(map, s, { type: 'shoot', unitId: 'r', targetId: 'w' });
      const shot = ofType(r.events, 'shot')[0]!;
      expect(shot.damage).toBeGreaterThanOrEqual(1);
      expect(shot.damage).toBeLessThanOrEqual(5); // max 5 + 2 crit - 2 armour
      expect(r.s.units.w!.hp).toBe(12 - shot.damage);
    }
  });

  it('player units go down at 0 HP; enemies die', () => {
    const { map, s } = game(OPEN, [
      unit('rifle', 'r', 0, 0, { hp: 1 }),
      unit('rifle', 'r2', 11, 11, { aim: 200 }),
      unit('lanceman', 'e', 0, 5, { aim: 200 }),
      unit('drudge', 'd', 11, 6, { hp: 1 }),
    ]);
    let r = run(map, s, { type: 'shoot', unitId: 'r2', targetId: 'd' });
    expect(r.s.units.d!.life).toBe('dead');
    expect(ofType(r.events, 'killed')[0]!.unitId).toBe('d');

    r = run(map, r.s, { type: 'endTurn' }, { type: 'shoot', unitId: 'e', targetId: 'r' });
    expect(r.s.units.r!.life).toBe('downed');
    expect(r.s.units.r!.bleedOut).toBe(3);
    expect(ofType(r.events, 'downed')[0]!.unitId).toBe('r');
    // downed units can't be targeted
    expect(validate(map, r.s, { type: 'shoot', unitId: 'e', targetId: 'r' })).not.toBeNull();
  });

  it('is deterministic for the same seed and commands', () => {
    const play = () => {
      const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0), unit('scout', 's', 1, 0), unit('lanceman', 'e', 0, 6, { hp: 50 })], {
        seed: 777,
      });
      return run(
        map,
        s,
        { type: 'shoot', unitId: 'r', targetId: 'e' },
        { type: 'shoot', unitId: 's', targetId: 'e' },
      ).events;
    };
    expect(play()).toEqual(play());
  });
});

describe('abilities', () => {
  it('Steady: +aim on the next shot, then expires', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0), unit('lanceman', 'e', 0, 6, { hp: 50 })]);
    let r = run(map, s, { type: 'ability', unitId: 'r', ability: 'steady' });
    expect(r.s.units.r!.ap).toBe(1);
    r = run(map, r.s, { type: 'shoot', unitId: 'r', targetId: 'e' });
    expect(ofType(r.events, 'shot')[0]!.hit.ability).toBe(15);
    expect(hasStatus(r.s.units.r!, 'steady')).toBe(false);
  });

  it('Snapshot: the next shot does not end the turn; then cools down', () => {
    const { map, s } = game(OPEN, [unit('scout', 'sc', 0, 0), unit('lanceman', 'e', 0, 4, { hp: 50 })]);
    let r = run(map, s, { type: 'ability', unitId: 'sc', ability: 'snapshot' });
    expect(r.s.units.sc!.ap).toBe(2);
    r = run(map, r.s, { type: 'shoot', unitId: 'sc', targetId: 'e' });
    expect(r.s.units.sc!.ap).toBe(1);
    expect(r.s.units.sc!.turnEnded).toBe(false);
    r = run(map, r.s, { type: 'move', unitId: 'sc', path: line({ x: 0, y: 0 }, { x: 3, y: 0 }) });
    expect(r.s.units.sc!.pos).toEqual({ x: 3, y: 0 });
    // cooldown 3: unavailable on turns 2 and 3, back on turn 4
    r = run(map, r.s, { type: 'endTurn' }, { type: 'endTurn' });
    expect(validate(map, r.s, { type: 'ability', unitId: 'sc', ability: 'snapshot' })).toBe('Ability on cooldown');
    r = run(map, r.s, { type: 'endTurn' }, { type: 'endTurn' }, { type: 'endTurn' }, { type: 'endTurn' });
    expect(r.s.turn).toBe(4);
    expect(validate(map, r.s, { type: 'ability', unitId: 'sc', ability: 'snapshot' })).toBeNull();
  });

  it('only the right class has each ability', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0)]);
    expect(validate(map, s, { type: 'ability', unitId: 'r', ability: 'revive' })).toBe('Unit lacks that ability');
  });
});

describe('grenades', () => {
  const rows = OPEN.slice();
  rows[4] = '.....h......';

  it('hits everything in the radius, ignores armour and destroys cover', () => {
    const { map, s } = game(
      rows,
      [
        unit('heavy', 'h', 0, 5),
        unit('warden', 'w', 5, 5),
        unit('lanceman', 'near', 6, 6),
        unit('lanceman', 'far', 8, 5),
      ],
      { ascii: { edges: [{ x: 6, y: 5, dir: 'E', cover: 2 }] } },
    );
    expect(s.terrain.kind[grid.toIndex(map, 5, 4)]).toBe(Tile.Prop);
    const r = run(map, s, { type: 'grenade', unitId: 'h', target: { x: 5, y: 5 } });
    const w = r.s.units.w!;
    expect(12 - w.hp).toBeGreaterThanOrEqual(3);
    expect(12 - w.hp).toBeLessThanOrEqual(4);
    expect(r.s.units.near!.hp).toBeLessThan(6);
    expect(r.s.units.far!.hp).toBe(6);
    expect(r.s.terrain.kind[grid.toIndex(map, 5, 4)]).toBe(Tile.Open);
    expect(grid.edgeRaw(map, r.s.terrain, 6, 5, 1)).toBe(0);
    expect(ofType(r.events, 'explosion')[0]!.destroyedTiles).toEqual([{ x: 5, y: 4 }]);
    expect(r.s.units.h!.grenades).toBe(1);
    expect(r.s.units.h!.turnEnded).toBe(true);
    // the original map is untouched
    expect(map.terrain.kind[grid.toIndex(map, 5, 4)]).toBe(Tile.Prop);
  });

  it('hurts friends too', () => {
    const { map, s } = game(OPEN, [unit('heavy', 'h', 0, 5), unit('rifle', 'r', 5, 6)]);
    const r = run(map, s, { type: 'grenade', unitId: 'h', target: { x: 5, y: 5 } });
    expect(r.s.units.r!.hp).toBeLessThan(7);
  });

  it('needs range and a visible target tile', () => {
    const walled = OPEN.slice();
    walled[3] = '############';
    const { map, s } = game(walled, [unit('heavy', 'h', 0, 5)]);
    expect(validate(map, s, { type: 'grenade', unitId: 'h', target: { x: 11, y: 5 } })).toBe('Out of range');
    expect(validate(map, s, { type: 'grenade', unitId: 'h', target: { x: 2, y: 1 } })).toBe('Target not visible');
    expect(validate(map, s, { type: 'grenade', unitId: 'h', target: { x: 4, y: 7 } })).toBeNull();
  });
});

describe('medic', () => {
  it('heals wounded allies next to them', () => {
    const { map, s } = game(OPEN, [unit('medic', 'm', 0, 0), unit('rifle', 'r', 1, 1, { hp: 2 })]);
    const r = run(map, s, { type: 'heal', unitId: 'm', targetId: 'r' });
    expect(r.s.units.r!.hp).toBe(6);
    expect(r.s.units.m!.medkits).toBe(2);
    expect(r.s.units.m!.ap).toBe(1);
  });

  it('refuses healing at full health or at a distance', () => {
    const { map, s } = game(OPEN, [unit('medic', 'm', 0, 0), unit('rifle', 'r', 1, 0), unit('rifle', 'x', 5, 5, { hp: 1 })]);
    expect(validate(map, s, { type: 'heal', unitId: 'm', targetId: 'r' })).toBe('Target does not need healing');
    expect(validate(map, s, { type: 'heal', unitId: 'm', targetId: 'x' })).toBe('Target not adjacent');
  });

  it('stabilises and revives downed allies', () => {
    const { map, s } = game(OPEN, [
      unit('medic', 'm', 0, 0),
      unit('rifle', 'r', 1, 0, { hp: 0, life: 'downed', bleedOut: 2 }),
      unit('lanceman', 'e', 11, 11),
    ]);
    let r = run(map, s, { type: 'heal', unitId: 'm', targetId: 'r' });
    expect(r.s.units.r!.bleedOut).toBeNull();
    expect(r.s.units.r!.life).toBe('downed');
    r = run(map, r.s, { type: 'ability', unitId: 'm', ability: 'revive', targetId: 'r' });
    expect(r.s.units.r!.life).toBe('ok');
    expect(r.s.units.r!.hp).toBe(2);
    expect(r.s.units.r!.turnEnded).toBe(true);
  });
});
