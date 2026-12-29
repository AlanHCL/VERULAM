import { describe, expect, it } from 'vitest';
import { validate, withEasy } from '../../src/core';
import { game, OPEN, run, unit } from './helpers';

const heal = { type: 'heal', unitId: 'm', targetId: 'r' } as const;

describe('easy mode', () => {
  const setup = () => game(OPEN, [unit('medic', 'm', 1, 1, { medkits: 0 }), unit('rifle', 'r', 2, 1, { hp: 3 }), unit('warden', 'w', 10, 10)]);

  it('doubles the health of everybody, the Hollow too', () => {
    const s = withEasy(setup().s, true);
    expect([s.units.m!.hp, s.units.r!.hp, s.units.r!.maxHp, s.units.w!.maxHp]).toEqual([12, 6, 14, 24]);
    expect(withEasy(s, true)).toBe(s); // never doubled twice
  });

  it('gives the health back when turned off', () => {
    const { s } = setup();
    const back = withEasy(withEasy(s, true), false);
    expect(back).toEqual(s);
  });

  it('never runs the medic out of medkits', () => {
    const { map, s } = setup();
    expect(validate(map, s, heal)).toBe('No medkits');
    const after = run(map, withEasy(s, true), heal, heal).s;
    expect([after.units.r!.hp, after.units.m!.medkits]).toEqual([14, 0]);
  });
});
