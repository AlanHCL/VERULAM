import { describe, expect, it } from 'vitest';
import { apply } from '../../src/core';
import { game, OPEN, unit } from './helpers';

describe('waves', () => {
  const rows = OPEN;
  const setup = () => {
    const g = game(rows, [unit('rifle', 'a1', 0, 0), unit('drudge', 'w1-0', 11, 11, { podId: 'w1' })], {
      objective: { kind: 'defend', zone: 'z', turns: 4 },
      concealed: true,
    });
    g.s.pods.w1!.wakes = 2;
    return g;
  };
  it('march on their turn, not before', () => {
    const { map, s } = setup();
    const one = apply(map, s, { type: 'endTurn' });
    expect(one.state.pods.w1!.activated).toBe(false);
    const two = apply(map, apply(map, one.state, { type: 'endTurn' }).state, { type: 'endTurn' });
    expect(two.state.turn).toBe(2);
    expect(two.state.pods.w1!.activated).toBe(true);
    expect(two.events).toContainEqual({ type: 'podActivated', podId: 'w1', unitIds: ['w1-0'], marching: true });
    expect(two.state.units['w1-0']!.ap).toBe(2); // free to act straight away
    expect(two.state.squadConcealed).toBe(false);
  });

  it('credit kills to whoever made them', () => {
    const { map, s } = game(rows, [unit('rifle', 'a1', 0, 0, { aim: 500 }), unit('drudge', 'e1', 3, 0, { hp: 1 })]);
    expect(apply(map, s, { type: 'shoot', unitId: 'a1', targetId: 'e1' }).state.units.a1!.kills).toBe(1);
    const boom = game(rows, [unit('heavy', 'a1', 0, 0), unit('drudge', 'e1', 6, 0, { hp: 1 }), unit('drudge', 'e2', 7, 0, { hp: 1 })]);
    expect(apply(boom.map, boom.s, { type: 'grenade', unitId: 'a1', target: { x: 6, y: 0 } }).state.units.a1!.kills).toBe(2);
  });
});
