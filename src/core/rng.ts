// Seeded, serialisable PRNG (sfc32). The state lives in GameState.rng so that
// saving and reloading mid-mission continues the exact same sequence.
import type { RngState } from './types';

function splitmix32(seed: number): () => number {
  let x = seed | 0;
  return () => {
    x = (x + 0x9e3779b9) | 0;
    let z = x;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    z ^= z >>> 16;
    return z | 0;
  };
}

export function seedRng(seed: number): RngState {
  const sm = splitmix32(seed);
  const s: RngState = [sm(), sm(), sm(), sm()];
  for (let i = 0; i < 12; i++) nextU32(s);
  return s;
}

/** Advances `s` in place and returns an unsigned 32-bit integer. */
export function nextU32(s: RngState): number {
  let [a, b, c, d] = s;
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  s[0] = a;
  s[1] = b;
  s[2] = c;
  s[3] = d;
  return t >>> 0;
}

/** Uniform integer in [min, max] inclusive. */
export function randInt(s: RngState, min: number, max: number): number {
  return min + Math.floor((nextU32(s) / 4294967296) * (max - min + 1));
}

/** Uniform integer 0–99. A shot hits when roll < hit chance. */
export function rollD100(s: RngState): number {
  return randInt(s, 0, 99);
}
