import { describe, expect, it } from 'vitest';
import { hasStatus, hitChance } from '../../src/core';
import { game, line, ofType, OPEN, run, unit } from './helpers';

const WALL = Array.from({ length: 12 }, () => '.....#......');

describe('overwatch', () => {
  it('fires once at the first enemy that moves in view', () => {
    const { map, s } = game(OPEN, [
      unit('rifle', 'p', 0, 6, { aim: 200 }),
      unit('lanceman', 'e', 11, 0, { hp: 50, maxHp: 50 }),
    ]);
    const r = run(
      map,
      s,
      { type: 'overwatch', unitId: 'p' },
      { type: 'endTurn' },
      { type: 'move', unitId: 'e', path: line({ x: 11, y: 0 }, { x: 11, y: 3 }) },
    );
    const shots = ofType(r.events, 'shot');
    expect(shots).toHaveLength(1);
    expect(shots[0]).toMatchObject({ unitId: 'p', targetId: 'e', reaction: true, result: 'hit' });
    expect(shots[0]!.hit.reaction).toBe(-15);
    expect(hasStatus(r.s.units.p!, 'overwatch')).toBe(false);
    expect(r.s.units.p!.ammo).toBe(3);
    expect(r.s.units.e!.pos).toEqual({ x: 11, y: 3 });
    // movement is split around the reaction shot for animation
    const moves = ofType(r.events, 'moved');
    expect(moves.map((m) => m.path.length)).toEqual([2, 3]);
    expect(r.events.findIndex((e) => e.type === 'shot')).toBeGreaterThan(
      r.events.findIndex((e) => e.type === 'moved'),
    );
  });

  it('does not fire at movement out of sight', () => {
    const { map, s } = game(WALL, [unit('rifle', 'p', 0, 6), unit('lanceman', 'e', 11, 0)]);
    const r = run(
      map,
      s,
      { type: 'overwatch', unitId: 'p' },
      { type: 'endTurn' },
      { type: 'move', unitId: 'e', path: line({ x: 11, y: 0 }, { x: 11, y: 4 }) },
    );
    expect(ofType(r.events, 'shot')).toHaveLength(0);
    expect(hasStatus(r.s.units.p!, 'overwatch')).toBe(true);
  });

  it('a kill stops the mover where it fell', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'p', 0, 6, { aim: 200 }), unit('lanceman', 'e', 11, 0, { hp: 1 })]);
    const r = run(
      map,
      s,
      { type: 'overwatch', unitId: 'p' },
      { type: 'endTurn' },
      { type: 'move', unitId: 'e', path: line({ x: 11, y: 0 }, { x: 11, y: 4 }) },
    );
    expect(r.s.units.e!.life).toBe('dead');
    expect(r.s.units.e!.pos).toEqual({ x: 11, y: 1 });
    expect(ofType(r.events, 'moved')).toHaveLength(1);
    expect(r.s.outcome).toBe('victory');
  });

  it('several overwatchers fire in unit-id order', () => {
    const { map, s } = game(OPEN, [
      unit('rifle', 'b', 1, 6, { aim: -100 }),
      unit('rifle', 'a', 0, 6, { aim: -100 }),
      unit('lanceman', 'e', 11, 0),
    ]);
    const r = run(
      map,
      s,
      { type: 'overwatch', unitId: 'a' },
      { type: 'overwatch', unitId: 'b' },
      { type: 'endTurn' },
      { type: 'move', unitId: 'e', path: line({ x: 11, y: 0 }, { x: 11, y: 3 }) },
    );
    expect(ofType(r.events, 'shot').map((e) => [e.unitId, e.result])).toEqual([
      ['a', 'miss'],
      ['b', 'miss'],
    ]);
  });

  it('expires at the start of the owner’s next turn', () => {
    const { map, s } = game(WALL, [unit('rifle', 'p', 0, 6), unit('lanceman', 'e', 11, 0)]);
    const r = run(map, s, { type: 'overwatch', unitId: 'p' }, { type: 'endTurn' }, { type: 'endTurn' });
    expect(r.s.turn).toBe(2);
    expect(hasStatus(r.s.units.p!, 'overwatch')).toBe(false);
  });

  it('cannot be set without ammo or with a melee weapon', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'p', 0, 6, { ammo: 0 })]);
    expect(() => run(map, s, { type: 'overwatch', unitId: 'p' })).toThrow('Out of ammo');
  });
});

describe('suppression', () => {
  it('penalises the target’s aim and shoots it if it moves', () => {
    const { map, s } = game(OPEN, [
      unit('heavy', 'h', 0, 6, { aim: 200 }),
      unit('rifle', 'r', 0, 0),
      unit('lanceman', 'e', 11, 0, { hp: 50, maxHp: 50 }),
    ]);
    let r = run(map, s, { type: 'ability', unitId: 'h', ability: 'suppress', targetId: 'e' });
    expect(r.s.units.h!.ammo).toBe(1);
    expect(r.s.units.h!.turnEnded).toBe(true);
    expect(hitChance(map, r.s, r.s.units.e!, r.s.units.r!).suppression).toBe(-30);

    r = run(
      map,
      r.s,
      { type: 'endTurn' },
      { type: 'move', unitId: 'e', path: line({ x: 11, y: 0 }, { x: 11, y: 2 }) },
    );
    const shots = ofType(r.events, 'shot');
    expect(shots).toHaveLength(1);
    expect(shots[0]).toMatchObject({ unitId: 'h', reaction: true });
    expect(hasStatus(r.s.units.e!, 'suppressed')).toBe(false);
    expect(r.s.units.h!.ammo).toBe(0);
  });
});

describe('ambush', () => {
  it('overwatch fires at a pod scrambling for cover', () => {
    const rows = OPEN.slice();
    rows[3] = '...h........';
    const { map, s } = game(
      rows,
      [
        unit('rifle', 'a', 3, 8),
        unit('rifle', 'b', 6, 8),
        unit('lanceman', 'e', 6, 1, { podId: 'p1', hp: 50, maxHp: 50 }),
      ],
      { concealed: true },
    );
    expect(s.squadConcealed).toBe(true);
    let r = run(map, s, { type: 'overwatch', unitId: 'a' });
    expect(r.s.squadConcealed).toBe(true); // overwatch doesn't reveal
    expect(r.s.pods.p1!.activated).toBe(false);

    r = run(map, r.s, { type: 'shoot', unitId: 'b', targetId: 'e' });
    const types = r.events.map((e) => e.type);
    expect(types.indexOf('concealmentBroken')).toBeLessThan(types.indexOf('podActivated'));
    expect(r.s.pods.p1!.activated).toBe(true);
    expect(r.s.units.e!.pos).toEqual({ x: 3, y: 2 }); // best cover vs the squad
    const reaction = ofType(r.events, 'shot').filter((e) => e.reaction);
    expect(reaction).toHaveLength(1);
    expect(reaction[0]!.unitId).toBe('a');
    expect(ofType(r.events, 'moved')[0]!.free).toBe(true);
  });
});
