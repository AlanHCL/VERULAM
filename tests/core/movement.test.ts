import { describe, expect, it } from 'vitest';
import {
  apply,
  computeReach,
  grid,
  moveTargets,
  parseAscii,
  pathCost,
  RuleError,
  stepCost,
  validate,
} from '../../src/core';
import { game, line, OPEN, unit } from './helpers';

const has = (list: { x: number; y: number }[], x: number, y: number) => list.some((p) => p.x === x && p.y === y);

describe('movement ranges', () => {
  it('splits reachable tiles into blue (1 AP) and yellow (2 AP)', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0)]); // mobility 7
    const { blue, yellow } = moveTargets(map, s, s.units.r!);
    expect(has(blue, 7, 0)).toBe(true); // 7 orthogonal steps = cost 14
    expect(has(blue, 8, 0)).toBe(false);
    expect(has(yellow, 8, 0)).toBe(true);
    expect(has(blue, 4, 4)).toBe(true); // 4 diagonals = cost 12
    expect(has(yellow, 5, 5)).toBe(true); // cost 15
    expect(has(yellow, 11, 11)).toBe(false); // cost 33 > 28
    expect(has(blue, 0, 0)).toBe(false); // own tile isn't a destination
  });

  it('scouts get further', () => {
    const { map, s } = game(OPEN, [unit('scout', 's', 0, 0)]); // mobility 10
    expect(has(moveTargets(map, s, s.units.s!).blue, 10, 0)).toBe(true);
  });

  it('only offers blue range with 1 AP left', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0, { ap: 1 })]);
    const { blue, yellow } = moveTargets(map, s, s.units.r!);
    expect(blue.length).toBeGreaterThan(0);
    expect(yellow.length).toBe(0);
  });
});

describe('terrain', () => {
  it('full-cover edges block movement', () => {
    const map = parseAscii(OPEN, {
      edges: Array.from({ length: 11 }, (_, y) => ({ x: 4, y, dir: 'E' as const, cover: 2 as const })),
    });
    expect(stepCost(map, map.terrain, { x: 4, y: 0 }, { x: 5, y: 0 })).toBeNull();
    // and diagonals can't slip past the end of the wall's edge
    expect(stepCost(map, map.terrain, { x: 4, y: 10 }, { x: 5, y: 11 })).toBeNull();
    expect(stepCost(map, map.terrain, { x: 4, y: 11 }, { x: 5, y: 11 })).toBe(2);
  });

  it('vaulting half cover costs an extra step', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0)], {
      ascii: { edges: [{ x: 2, y: 0, dir: 'E', cover: 1 }] },
    });
    expect(pathCost(map, s, s.units.r!, line({ x: 0, y: 0 }, { x: 4, y: 0 }))).toBe(10);
  });

  it('cannot cut corners round buildings', () => {
    const { map, s } = game(['.#..', '....'], [unit('rifle', 'r', 0, 0)]);
    expect(stepCost(map, s.terrain, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeNull();
    const reach = computeReach(map, s, s.units.r!);
    expect(reach.nodes.get(grid.toIndex(map, 1, 1))!.cost).toBe(4);
  });

  it('cannot walk into buildings or props', () => {
    const { map, s } = game(['.#h'], [unit('rifle', 'r', 0, 0)]);
    expect(stepCost(map, s.terrain, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeNull();
    expect(stepCost(map, s.terrain, { x: 1, y: 0 }, { x: 2, y: 0 })).toBeNull();
  });

  it('climbing one level costs extra, two levels is impassable', () => {
    const map = parseAscii(['..^']);
    expect(stepCost(map, map.terrain, { x: 1, y: 0 }, { x: 2, y: 0 })).toBe(4);
    expect(stepCost(map, map.terrain, { x: 2, y: 0 }, { x: 1, y: 0 })).toBe(2);
    map.elevation[2] = 2;
    expect(stepCost(map, map.terrain, { x: 1, y: 0 }, { x: 2, y: 0 })).toBeNull();
  });
});

describe('occupancy', () => {
  const corridor = ['#####', '.....', '#####'];

  it('enemies block the way', () => {
    const { map, s } = game(corridor, [unit('rifle', 'r', 0, 1), unit('lanceman', 'e', 2, 1)]);
    const reach = computeReach(map, s, s.units.r!);
    expect(reach.nodes.has(grid.toIndex(map, 3, 1))).toBe(false);
  });

  it('allies can be passed but not stood on', () => {
    const { map, s } = game(corridor, [unit('rifle', 'r', 0, 1), unit('medic', 'm', 2, 1)]);
    const { blue } = moveTargets(map, s, s.units.r!);
    expect(has(blue, 3, 1)).toBe(true);
    expect(has(blue, 2, 1)).toBe(false);
  });
});

describe('move command', () => {
  it('costs 1 AP inside blue range and 2 AP for a dash', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0)]);
    const walked = apply(map, s, { type: 'move', unitId: 'r', path: line({ x: 0, y: 0 }, { x: 5, y: 0 }) });
    expect(walked.state.units.r!.ap).toBe(1);
    expect(walked.state.units.r!.pos).toEqual({ x: 5, y: 0 });

    const dashed = apply(map, s, { type: 'move', unitId: 'r', path: line({ x: 0, y: 0 }, { x: 10, y: 0 }) });
    expect(dashed.state.units.r!.ap).toBe(0);
  });

  it('rejects a dash with only 1 AP', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0, { ap: 1 })]);
    const cmd = { type: 'move' as const, unitId: 'r', path: line({ x: 0, y: 0 }, { x: 10, y: 0 }) };
    expect(validate(map, s, cmd)).toBe('Too far');
    expect(() => apply(map, s, cmd)).toThrow(RuleError);
  });

  it('rejects broken paths and paths not starting at the unit', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0)]);
    expect(validate(map, s, { type: 'move', unitId: 'r', path: [{ x: 0, y: 0 }, { x: 2, y: 0 }] })).toMatch(/Illegal/);
    expect(validate(map, s, { type: 'move', unitId: 'r', path: [{ x: 1, y: 0 }, { x: 2, y: 0 }] })).toMatch(/start/);
  });

  it('does not mutate the input state', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0)]);
    const before = JSON.stringify(s);
    apply(map, s, { type: 'move', unitId: 'r', path: line({ x: 0, y: 0 }, { x: 3, y: 0 }) });
    expect(JSON.stringify(s)).toBe(before);
  });

  it('enemies cannot move during the player phase', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0), unit('lanceman', 'e', 11, 11)]);
    expect(validate(map, s, { type: 'move', unitId: 'e', path: line({ x: 11, y: 11 }, { x: 11, y: 10 }) })).toBe(
      'Unit cannot act',
    );
  });
});
