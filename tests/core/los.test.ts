import { describe, expect, it } from 'vitest';
import { canSeePos, clearLine, parseAscii, seedRng, randInt, viewOrigins } from '../../src/core';
import type { MapGrid } from '../../src/core';
import { OPEN } from './helpers';

const P = (x: number, y: number) => ({ x, y });

describe('clearLine', () => {
  it('is clear across open ground', () => {
    const map = parseAscii(OPEN);
    expect(clearLine(map, map.terrain, P(0, 0), P(11, 7))).toBe(true);
  });

  it('is blocked by a building in between', () => {
    const map = parseAscii(['.....', '..#..', '.....']);
    expect(clearLine(map, map.terrain, P(0, 1), P(4, 1))).toBe(false);
    expect(clearLine(map, map.terrain, P(0, 0), P(4, 0))).toBe(true);
  });

  it('is not blocked by low props or water', () => {
    const map = parseAscii(['.h.~.']);
    expect(clearLine(map, map.terrain, P(0, 0), P(4, 0))).toBe(true);
  });

  it('is blocked by full-height props', () => {
    const map = parseAscii(['..H..']);
    expect(clearLine(map, map.terrain, P(0, 0), P(4, 0))).toBe(false);
  });

  it('full-cover edges block in the middle but not at the endpoints', () => {
    const map = parseAscii(OPEN, { edges: [{ x: 5, y: 3, dir: 'N', cover: 2 }] });
    expect(clearLine(map, map.terrain, P(5, 6), P(5, 0))).toBe(false);
    // the shooter owns the edge: leans over its own cover
    expect(clearLine(map, map.terrain, P(5, 3), P(5, 0))).toBe(true);
    // the target owns the edge: you can shoot at someone hiding behind it
    expect(clearLine(map, map.terrain, P(5, 6), P(5, 2))).toBe(true);
  });

  it('half-cover edges never block', () => {
    const map = parseAscii(OPEN, { edges: [{ x: 5, y: 3, dir: 'N', cover: 1 }] });
    expect(clearLine(map, map.terrain, P(5, 6), P(5, 0))).toBe(true);
  });

  it('high ground sees over walls', () => {
    const rows = OPEN.slice();
    rows[5] = '.....^......';
    const map = parseAscii(rows, { edges: [{ x: 5, y: 3, dir: 'N', cover: 2 }] });
    expect(clearLine(map, map.terrain, P(5, 5), P(5, 0))).toBe(true);
    const flat = parseAscii(OPEN, { edges: [{ x: 5, y: 3, dir: 'N', cover: 2 }] });
    expect(clearLine(flat, flat.terrain, P(5, 5), P(5, 0))).toBe(false);
  });

  it('passes a corner if either side is open, not if both are blocked', () => {
    const oneSide = parseAscii(['.#', '..']);
    expect(clearLine(oneSide, oneSide.terrain, P(0, 0), P(1, 1))).toBe(true);
    const bothSides = parseAscii(['.#', '#.']);
    expect(clearLine(bothSides, bothSides.terrain, P(0, 0), P(1, 1))).toBe(false);
  });

  it('is symmetric on random maps', () => {
    const rng = seedRng(1234);
    for (let m = 0; m < 20; m++) {
      const rows = Array.from({ length: 16 }, () =>
        Array.from({ length: 16 }, () => ['.', '.', '.', '.', '#', 'h', 'H', '^'][randInt(rng, 0, 7)]).join(''),
      );
      const edges = Array.from({ length: 20 }, () => ({
        x: randInt(rng, 0, 15),
        y: randInt(rng, 0, 15),
        dir: (['N', 'E', 'S', 'W'] as const)[randInt(rng, 0, 3)]!,
        cover: randInt(rng, 1, 2) as 1 | 2,
      }));
      const map: MapGrid = parseAscii(rows, { edges });
      for (let k = 0; k < 100; k++) {
        const a = P(randInt(rng, 0, 15), randInt(rng, 0, 15));
        const b = P(randInt(rng, 0, 15), randInt(rng, 0, 15));
        expect(clearLine(map, map.terrain, a, b)).toBe(clearLine(map, map.terrain, b, a));
      }
    }
  });
});

describe('peeking', () => {
  // Building occupies x 1..4, y 0..2. A soldier tucked against its south wall at (4,3)
  // can lean out east to (5,3) and see round the corner to (6,0).
  const rows = ['.####.....', '.####.....', '.####.....', '..........'];

  it('lets a unit in cover see round a corner', () => {
    const map = parseAscii(rows);
    expect(clearLine(map, map.terrain, P(4, 3), P(6, 0))).toBe(false);
    expect(viewOrigins(map, map.terrain, P(4, 3))).toContainEqual(P(5, 3));
    expect(canSeePos(map, map.terrain, P(4, 3), P(6, 0), 18)).toBe(true);
  });

  it('cannot peek into a blocked tile', () => {
    const blocked = rows.slice();
    blocked[3] = '.....#....';
    const map = parseAscii(blocked);
    expect(canSeePos(map, map.terrain, P(4, 3), P(6, 0), 18)).toBe(false);
  });

  it('units in the open do not peek', () => {
    const map = parseAscii(OPEN);
    expect(viewOrigins(map, map.terrain, P(5, 5))).toEqual([P(5, 5)]);
  });

  it('respects sight range', () => {
    const map = parseAscii(OPEN);
    expect(canSeePos(map, map.terrain, P(0, 0), P(11, 0), 10)).toBe(false);
    expect(canSeePos(map, map.terrain, P(0, 0), P(10, 0), 10)).toBe(true);
  });
});
