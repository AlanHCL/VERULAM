import { describe, expect, it } from 'vitest';
import { nextU32, randInt, rollD100, seedRng } from '../../src/core';

describe('rng', () => {
  it('is deterministic for a seed', () => {
    const a = seedRng(42);
    const b = seedRng(42);
    const sa = Array.from({ length: 20 }, () => nextU32(a));
    const sb = Array.from({ length: 20 }, () => nextU32(b));
    expect(sa).toEqual(sb);
  });

  it('differs between seeds', () => {
    const a = seedRng(1);
    const b = seedRng(2);
    expect(nextU32(a)).not.toEqual(nextU32(b));
  });

  it('survives a JSON round trip mid-sequence', () => {
    const a = seedRng(7);
    for (let i = 0; i < 5; i++) nextU32(a);
    const b = JSON.parse(JSON.stringify(a));
    expect(Array.from({ length: 10 }, () => nextU32(a))).toEqual(Array.from({ length: 10 }, () => nextU32(b)));
  });

  it('randInt stays in bounds and covers the range', () => {
    const s = seedRng(3);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const v = randInt(s, 3, 6);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(6);
      seen.add(v);
    }
    expect([...seen].sort()).toEqual([3, 4, 5, 6]);
  });

  it('rollD100 is roughly uniform', () => {
    const s = seedRng(99);
    const buckets = new Array(10).fill(0);
    const n = 20000;
    for (let i = 0; i < n; i++) buckets[Math.floor(rollD100(s) / 10)]++;
    for (const b of buckets) expect(Math.abs(b - n / 10)).toBeLessThan(n / 10 * 0.1);
  });
});
