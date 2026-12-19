import { describe, expect, it } from 'vitest';
import { chooseCommand } from '../../src/ai/ai';
import { apply, computeReach, coverAgainst, grid, validate } from '../../src/core';
import type { GameState, MapGrid } from '../../src/core';
import { buildTestGrid, newSkirmish, TEST_ROWS } from '../../src/missions/testGrid';
import { game, OPEN, run, unit } from '../core/helpers';

/** Plays the enemy phase to its end. */
function enemyPhase(map: MapGrid, s: GameState): GameState {
  s = apply(map, s, { type: 'endTurn' }).state;
  for (let n = 0; s.phase === 'enemy'; n++) {
    expect(n).toBeLessThan(60);
    s = apply(map, s, chooseCommand(map, s)).state;
  }
  return s;
}

describe('enemy AI', () => {
  it('Drudges charge and attack in one turn', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 5, 9, { hp: 50 }), unit('drudge', 'd', 5, 2)]);
    const r = run(map, s, { type: 'endTurn' });
    const first = chooseCommand(map, r.s);
    expect(first.type).toBe('move');
    const next = apply(map, r.s, first).state;
    expect(chooseCommand(map, next)).toEqual({ type: 'shoot', unitId: 'd', targetId: 'r' });
  });

  it('Lancemen fight from cover rather than the open', () => {
    const rows = OPEN.slice();
    rows[3] = '.......h....';
    const { map, s } = game(rows, [unit('rifle', 'r', 7, 11, { hp: 50 }), unit('lanceman', 'e', 5, 2)]);
    const after = enemyPhase(map, s);
    expect(coverAgainst(map, after.terrain, after.units.e!.pos, after.units.r!.pos)).toBeGreaterThan(0);
  });

  it('prefers finishing a wounded soldier', () => {
    const { map, s } = game(OPEN, [
      unit('rifle', 'full', 3, 9),
      unit('rifle', 'hurt', 7, 9, { hp: 2 }),
      unit('lanceman', 'e', 5, 2, { ap: 1 }),
    ]);
    const es = { ...s, phase: 'enemy' as const };
    expect(chooseCommand(map, es)).toMatchObject({ type: 'shoot', targetId: 'hurt' });
  });

  it('Wardens hold overwatch when nothing is in sight', () => {
    const rows = OPEN.slice();
    rows[6] = '############';
    const { map, s } = game(rows, [unit('rifle', 'r', 5, 11), unit('warden', 'w', 5, 1)]);
    const after = enemyPhase(map, s);
    expect(after.units.w!.statuses).toContainEqual({ kind: 'overwatch' });
  });

  it('dormant pods do nothing', () => {
    const map = buildTestGrid();
    const s = newSkirmish(map, 1);
    const after = enemyPhase(map, s);
    for (const u of Object.values(after.units)) expect(u.pos).toEqual(s.units[u.id]!.pos);
  });
});

describe('test grid', () => {
  it('has rows of equal width and every open tile connected', () => {
    expect(new Set(TEST_ROWS.map((r) => r.length))).toEqual(new Set([24]));
    const map = buildTestGrid();
    const s = newSkirmish(map, 1);
    const ghost = { ...s, units: { a1: s.units.a1! } };
    const reach = computeReach(map, ghost, s.units.a1!, 1000);
    const open = map.terrain.kind.filter((k) => k === 0).length;
    expect(reach.nodes.size).toBe(open);
    expect(grid.isWalkable(map, map.terrain, s.units.a1!.pos.x, s.units.a1!.pos.y)).toBe(true);
  });

  it('AI vs AI plays legally and reaches a result', () => {
    const map = buildTestGrid();
    const results: string[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      let s = newSkirmish(map, seed);
      let n = 0;
      while (s.phase !== 'ended' && n++ < 1500) {
        const cmd = chooseCommand(map, s);
        expect(validate(map, s, cmd)).toBeNull();
        s = apply(map, s, cmd).state;
      }
      results.push(s.outcome ?? 'stalemate');
    }
    const count = (r: string) => results.filter((x) => x === r).length;
    expect(count('victory')).toBeGreaterThan(0);
    expect(count('defeat')).toBeGreaterThan(0);
    // The stand-in player can hunker behind cover forever, so tolerate the odd standoff.
    expect(count('stalemate')).toBeLessThanOrEqual(2);
  }, 120_000);
});
