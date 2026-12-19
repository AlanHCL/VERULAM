import { describe, expect, it } from 'vitest';
import { coverAgainst, coverShields, hitChance, parseAscii, targetError, targetsFor } from '../../src/core';
import { game, OPEN, unit } from './helpers';

const P = (x: number, y: number) => ({ x, y });

// Target at (5,5) behind a half-cover prop at (5,4) (a bench to its north).
const BENCH = OPEN.slice();
BENCH[4] = '.....h......';

describe('directional cover', () => {
  const map = parseAscii(BENCH);
  const t = map.terrain;

  it('applies only against attackers on that side', () => {
    expect(coverAgainst(map, t, P(5, 5), P(5, 0))).toBe(1); // north
    expect(coverAgainst(map, t, P(5, 5), P(8, 1))).toBe(1); // north-east still counts
    expect(coverAgainst(map, t, P(5, 5), P(9, 5))).toBe(0); // same row: flanked
    expect(coverAgainst(map, t, P(5, 5), P(5, 9))).toBe(0); // behind: flanked
  });

  it('reports shields per side for the UI', () => {
    expect(coverShields(map, t, P(5, 5))).toEqual([1, 0, 0, 0]);
  });

  it('buildings and raised ground give full cover', () => {
    const m = parseAscii(['.#.', '...', '..^']);
    expect(coverAgainst(m, m.terrain, P(1, 1), P(1, 0))).toBe(2);
    expect(coverAgainst(m, m.terrain, P(2, 1), P(2, 2))).toBe(2);
  });

  it('edge cover (walls, hedges) works from both sides', () => {
    const m = parseAscii(OPEN, { edges: [{ x: 3, y: 3, dir: 'E', cover: 2 }] });
    expect(coverAgainst(m, m.terrain, P(3, 3), P(9, 3))).toBe(2);
    expect(coverAgainst(m, m.terrain, P(4, 3), P(0, 3))).toBe(2);
  });

  it('takes the best cover when two sides face the attacker', () => {
    const m = parseAscii(OPEN, {
      edges: [
        { x: 5, y: 5, dir: 'N', cover: 1 },
        { x: 5, y: 5, dir: 'E', cover: 2 },
      ],
    });
    expect(coverAgainst(m, m.terrain, P(5, 5), P(9, 1))).toBe(2);
  });
});

describe('hit chance', () => {
  // Rifle: aim 70, carbine range mod 0 at 4–12 tiles. Lanceman defence 0.
  it('subtracts cover', () => {
    const { map, s } = game(BENCH, [unit('rifle', 'r', 5, 0), unit('lanceman', 'e', 5, 5)]);
    const h = hitChance(map, s, s.units.r!, s.units.e!);
    expect(h).toMatchObject({ aim: 70, cover: -20, range: 0, total: 50, flanked: false, coverLevel: 1, crit: 0 });
  });

  it('full cover is -40', () => {
    const rows = OPEN.slice();
    rows[4] = '.....H......';
    const { map, s } = game(rows, [unit('rifle', 'r', 8, 1), unit('lanceman', 'e', 5, 5)]);
    expect(hitChance(map, s, s.units.r!, s.units.e!)).toMatchObject({ cover: -40, total: 30 });
  });

  it('flanked targets lose cover and are easier to crit', () => {
    const { map, s } = game(BENCH, [unit('rifle', 'r', 9, 5), unit('lanceman', 'e', 5, 5)]);
    const h = hitChance(map, s, s.units.r!, s.units.e!);
    expect(h).toMatchObject({ cover: 0, flanked: true, total: 70, crit: 30 });
  });

  it('adds range modifiers', () => {
    const { map, s } = game(OPEN, [unit('scout', 'sc', 5, 3), unit('lanceman', 'e', 5, 5)]);
    // shotgun +30 at 2 tiles, scout aim 68, target in the open
    expect(hitChance(map, s, s.units.sc!, s.units.e!)).toMatchObject({ range: 30, total: 98 });
  });

  it('gives a height bonus from high ground', () => {
    const rows = BENCH.slice();
    rows[0] = '.....^......';
    const { map, s } = game(rows, [unit('rifle', 'r', 5, 0), unit('lanceman', 'e', 5, 5)]);
    expect(hitChance(map, s, s.units.r!, s.units.e!)).toMatchObject({ height: 20, total: 70 });
  });

  it('includes target defence (Warden 10)', () => {
    const { map, s } = game(BENCH, [unit('rifle', 'r', 5, 0), unit('warden', 'w', 5, 5)]);
    expect(hitChance(map, s, s.units.r!, s.units.w!)).toMatchObject({ defence: -10, total: 40 });
  });

  it('hunkering doubles cover and adds defence', () => {
    const { map, s } = game(BENCH, [
      unit('rifle', 'r', 5, 0),
      unit('lanceman', 'e', 5, 5, { statuses: [{ kind: 'hunkered' }] }),
    ]);
    expect(hitChance(map, s, s.units.r!, s.units.e!)).toMatchObject({ cover: -40, defence: -15, total: 15 });
  });

  it('suppression, reaction and steady modifiers', () => {
    const { map, s } = game(OPEN, [
      unit('rifle', 'r', 5, 0, { statuses: [{ kind: 'suppressed', by: 'x' }] }),
      unit('rifle', 'st', 6, 0, { statuses: [{ kind: 'steady' }] }),
      unit('lanceman', 'e', 5, 5),
    ]);
    expect(hitChance(map, s, s.units.r!, s.units.e!)).toMatchObject({ suppression: -30, total: 40 });
    expect(hitChance(map, s, s.units.st!, s.units.e!)).toMatchObject({ ability: 15, total: 85, crit: 40 });
    const reaction = hitChance(map, s, s.units.st!, s.units.e!, { reaction: true });
    expect(reaction).toMatchObject({ reaction: -15, ability: 0, total: 55, crit: 0 });
  });

  it('clamps to 0–100', () => {
    const { map, s } = game(OPEN, [
      unit('rifle', 'hi', 5, 0, { aim: 250 }),
      unit('rifle', 'lo', 6, 0, { aim: -50 }),
      unit('lanceman', 'e', 5, 5),
    ]);
    expect(hitChance(map, s, s.units.hi!, s.units.e!).total).toBe(100);
    expect(hitChance(map, s, s.units.lo!, s.units.e!).total).toBe(0);
  });

  it('melee ignores cover', () => {
    const { map, s } = game(BENCH, [unit('rifle', 'r', 5, 5), unit('drudge', 'd', 4, 4)]);
    expect(targetError(map, s, s.units.d!, s.units.r!)).toBeNull();
    expect(hitChance(map, s, s.units.d!, s.units.r!)).toMatchObject({ cover: 0, total: 80 });
  });

  it('melee needs adjacency and cannot reach through a full wall', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 5, 5), unit('drudge', 'd', 5, 7)], {
      ascii: { edges: [{ x: 5, y: 5, dir: 'S', cover: 2 }] },
    });
    expect(targetError(map, s, s.units.d!, s.units.r!)).toBe('Target not adjacent');
    s.units.d!.pos = { x: 5, y: 6 };
    expect(targetError(map, s, s.units.d!, s.units.r!)).toBe('Target not adjacent');
    s.units.d!.pos = { x: 4, y: 6 };
    expect(targetError(map, s, s.units.d!, s.units.r!)).toBeNull();
  });
});

describe('targeting', () => {
  it('lists only enemies in range and in sight', () => {
    const rows = OPEN.slice();
    rows[2] = '..####......';
    const { map, s } = game(rows, [
      unit('rifle', 'r', 3, 0),
      unit('lanceman', 'seen', 11, 4),
      unit('lanceman', 'hidden', 3, 5),
    ]);
    const ids = targetsFor(map, s, s.units.r!).map((t) => t.target.id);
    expect(ids).toEqual(['seen']);
    expect(targetError(map, s, s.units.r!, s.units.hidden!)).toBe('No line of sight');
  });
});
