// Hand-modelled, simplified St Albans landmarks, built from boxes in board units.
import type { GeoBuilder } from './geo';
import { shade } from './geo';

const FLINT = 0x8d8f88;
const STONE = 0xc9bea2;
const BRICK = 0xa35d46;
const LEAD = 0x5c666b;
const DARK = 0x2a3236;
const STUCCO = 0xe2d6b8;

/** Battlements round the top of a square tower. */
function battlements(b: GeoBuilder, cx: number, cz: number, size: number, y: number, n: number, color: number): void {
  const step = size / (n * 2 - 1);
  const half = size / 2;
  for (let k = 0; k < n; k++) {
    const o = -half + step * (k * 2 + 0.5);
    for (const side of [-1, 1]) {
      b.box(cx + o, y, cz + side * (half - 0.06), step, 0.2, 0.12, color);
      b.box(cx + side * (half - 0.06), y, cz + o, 0.12, 0.2, step, color);
    }
  }
}

/** The same small box on all four faces of a square tower. */
function onFaces(b: GeoBuilder, cx: number, cz: number, size: number, along: number, y: number, w: number, h: number, color: number): void {
  const e = size / 2 + 0.015;
  for (const side of [-1, 1]) {
    b.box(cx + along, y, cz + side * e, w, h, 0.04, color);
    b.box(cx + side * e, y, cz + along, 0.04, h, w, color);
  }
}

/** The Clock Tower: a slender medieval flint belfry. Returns its height. */
export function clockTower(b: GeoBuilder, cx: number, cz: number, size: number): number {
  const h = 8;
  b.box(cx, 0, cz, size, h, size, FLINT);
  b.box(cx, 0, cz, size + 0.16, 0.3, size + 0.16, STONE);
  for (const y of [2.1, 4.1, 6.3]) b.box(cx, y, cz, size + 0.1, 0.1, size + 0.1, STONE);
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(cx + (x * size) / 2, 0, cz + (z * size) / 2, 0.26, h, 0.26, STONE);
  onFaces(b, cx, cz, size, 0, 0, size * 0.3, 1, DARK);
  onFaces(b, cx, cz, size, 0, 2.75, size * 0.18, 0.85, DARK);
  onFaces(b, cx, cz, size, 0, 4.2 + (2.1 - size * 0.52) / 2, size * 0.52, size * 0.52, STONE);
  onFaces(b, cx, cz, size + 0.03, 0, 4.2 + (2.1 - size * 0.4) / 2, size * 0.4, size * 0.4, 0x1f2c38);
  onFaces(b, cx, cz, size + 0.07, 0, 5.23, 0.07, size * 0.16, 0xe3c169); // three o'clock
  onFaces(b, cx, cz, size + 0.07, size * 0.06, 5.21, size * 0.13, 0.07, 0xe3c169);
  onFaces(b, cx, cz, size, 0, 6.65, size * 0.22, 0.95, DARK);
  battlements(b, cx, cz, size + 0.1, h, 4, STONE);
  b.box(cx, h, cz, size * 0.26, 0.7, size * 0.26, LEAD).box(cx, h + 0.7, cz, size * 0.32, 1.3, size * 0.32, LEAD, { top: 0.05 });
  return h + 2;
}

/** The Cathedral's Norman crossing tower, rising from a roof at height `base`. Returns the top. */
export function cathedralTower(b: GeoBuilder, cx: number, cz: number, size: number, base: number): number {
  const h = base + 4.6;
  b.box(cx, 0, cz, size, h, size, BRICK); // reused Roman brick
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      const [px, pz] = [cx + (x * (size - 0.2)) / 2, cz + (z * (size - 0.2)) / 2];
      b.box(px, 0, pz, 0.6, h + 0.35, 0.6, shade(BRICK, 1.12)).box(px, h + 0.35, pz, 0.6, 0.5, 0.6, LEAD, { top: 0.05 });
    }
  }
  for (const y of [base + 1.3, base + 2.8]) b.box(cx, y, cz, size + 0.14, 0.12, size + 0.14, STONE);
  for (const k of [-1.5, -0.5, 0.5, 1.5]) onFaces(b, cx, cz, size, (k * size) / 5, base + 1.65, size * 0.11, 0.85, DARK);
  for (const k of [-1, 1]) {
    onFaces(b, cx, cz, size, (k * size) / 5, base + 3.1, size * 0.24, 1.05, STONE);
    onFaces(b, cx, cz, size + 0.03, (k * size) / 5, base + 3.15, size * 0.16, 0.9, DARK);
  }
  battlements(b, cx, cz, size, h, 6, shade(BRICK, 1.12));
  b.box(cx, h, cz, size * 0.7, 0.6, size * 0.7, LEAD, { top: 0.1 });
  return h + 0.9;
}

/** St Peter's flint tower with its little spire, above a roof at height `base`. Returns the top. */
export function churchTower(b: GeoBuilder, cx: number, cz: number, size: number, base: number): number {
  const h = base + 5.2;
  b.box(cx, 0, cz, size, h, size, FLINT);
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(cx + (x * size) / 2, 0, cz + (z * size) / 2, 0.34, h + 0.35, 0.34, STONE);
  b.box(cx, base + 1, cz, size + 0.12, 0.12, size + 0.12, STONE);
  for (const k of [-1, 1]) onFaces(b, cx, cz, size, (k * size) / 6, base + 1.5, size * 0.16, 1.15, DARK);
  onFaces(b, cx, cz, size + 0.03, 0, base + 0.25, size * 0.3, 0.62, 0xe3c169); // the clock
  battlements(b, cx, cz, size, h, 5, STONE);
  b.box(cx, h, cz, size * 0.3, 0.6, size * 0.3, LEAD).box(cx, h + 0.6, cz, size * 0.34, 1.5, size * 0.34, LEAD, { top: 0.04 });
  return h + 2.1;
}

/** The cemetery chapel's bellcote, on the ridge at one end of a roof that peaks at `ridge`. */
export function bellcote(b: GeoBuilder, cx: number, cz: number, ridge: number): number {
  b.box(cx, ridge - 0.25, cz, 0.42, 0.55, 0.3, STONE)
    .box(cx - 0.16, ridge + 0.3, cz, 0.1, 0.5, 0.3, STONE)
    .box(cx + 0.16, ridge + 0.3, cz, 0.1, 0.5, 0.3, STONE)
    .box(cx, ridge + 0.8, cz, 0.52, 0.34, 0.36, LEAD, { top: 0.05 });
  return ridge + 1.14;
}

/** A stone cross on steps. Returns its height. */
export function memorial(b: GeoBuilder, cx: number, cz: number): number {
  b.box(cx, 0, cz, 0.96, 0.16, 0.96, 0x8d8a80)
    .box(cx, 0.16, cz, 0.66, 0.18, 0.66, STONE)
    .box(cx, 0.34, cz, 0.4, 0.3, 0.4, STONE)
    .box(cx, 0.64, cz, 0.18, 1.5, 0.18, 0xe4dcc6)
    .box(cx, 1.62, cz, 0.72, 0.17, 0.17, 0xe4dcc6);
  return 2.14;
}

/** Columns and pediment on the old town hall's front, which faces north between x0 and x1. */
export function townHallFront(b: GeoBuilder, x0: number, x1: number, z: number, depth: number, h: number): number {
  const cx = (x0 + x1) / 2;
  const w = x1 - x0 + 0.5;
  b.box(cx, 0, z - 0.02, w, 0.14, 0.62, STONE); // steps
  for (let k = 0; k < 4; k++) {
    const x = cx + ((k - 1.5) * (w - 0.36)) / 3;
    b.box(x, 0.14, z - 0.14, 0.32, 0.12, 0.32, STONE)
      .box(x, 0.26, z - 0.14, 0.24, h - 0.5, 0.24, 0xf1e8d0, { top: 0.86 })
      .box(x, h - 0.24, z - 0.14, 0.34, 0.14, 0.32, STONE);
  }
  // Entablature, then the triangular pediment running back over the porch.
  const front = z - 0.34;
  const back = z + depth;
  b.box(cx, h - 0.1, (front + back) / 2, w + 0.1, 0.3, back - front, STUCCO);
  const y = h + 0.2;
  const top = y + w * 0.2;
  const [l, r] = [cx - w / 2 - 0.12, cx + w / 2 + 0.12];
  b.tri([r, y, front], [l, y, front], [cx, top, front], STONE)
    .tri([r - 0.4, y + 0.06, front - 0.01], [l + 0.4, y + 0.06, front - 0.01], [cx, top - 0.14, front - 0.01], STUCCO)
    .tri([l, y, back], [r, y, back], [cx, top, back], STONE)
    .quad([l, y, front], [l, y, back], [cx, top, back], [cx, top, front], LEAD)
    .quad([r, y, back], [r, y, front], [cx, top, front], [cx, top, back], shade(LEAD, 0.9));
  return top;
}

/** Two coaches of a stopped train, filling the rectangle x0..x1 by z0..z1. Returns its height. */
export function train(b: GeoBuilder, x0: number, z0: number, x1: number, z1: number): number {
  const along = z1 - z0 >= x1 - x0;
  const len = along ? z1 - z0 : x1 - x0;
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const box = (t: number, y: number, side: number, l: number, h: number, w: number, color: number, o = {}) =>
    along ? b.box(cx + side, y, cz + t, w, h, l, color, o) : b.box(cx + t, y, cz + side, l, h, w, color, o);
  const cars = Math.max(1, Math.round(len / 7));
  const l = len / cars;
  for (let k = 0; k < cars; k++) {
    const t = -len / 2 + l * (k + 0.5);
    for (const e of [-1, 1]) box(t + e * l * 0.32, 0, 0, l * 0.16, 0.3, 1.3, 0x24282b);
    box(t, 0.26, 0, l - 0.22, 1.36, 1.64, 0xd9d6cc);
    box(t, 0.3, 0, l - 0.2, 0.34, 1.68, 0x2f4a5c);
    box(t, 0.84, 0, l - 0.6, 0.42, 1.69, 0x1f2a31);
    box(t, 1.62, 0, l - 0.22, 0.2, 1.64, 0x6b7478, { top: 0.82 });
    for (const e of [-1, 1]) box(t + e * l * 0.2, 0.3, 0, 0.5, 1.1, 1.72, 0xc79a3a);
    if (k < cars - 1) box(t + l / 2, 0.3, 0, 0.3, 1.1, 1.1, 0x2b3033);
  }
  return 1.82;
}

/** The dig: a broken Roman vault with something glowing down inside. */
export function breach(b: GeoBuilder, x0: number, z0: number, x1: number, z1: number): number {
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const [w, d] = [x1 - x0, z1 - z0];
  b.box(cx, 0, cz, w - 0.1, 0.16, d - 0.1, 0x57493a);
  b.box(cx, 0.17, cz, w * 0.62, 0.02, d * 0.62, 0x0d1512);
  b.box(cx, 0.19, cz, w * 0.34, 0.02, d * 0.34, 0x58c9a0);
  // Ragged courses of flint and tile round the hole.
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    const h = 0.45 + ((k * 7) % 5) * 0.2;
    const [x, z] = [cx + Math.cos(a) * w * 0.4, cz + Math.sin(a) * d * 0.4];
    b.box(x, 0.1, z, 0.62, h, 0.5, k % 3 ? FLINT : shade(FLINT, 0.85), { yaw: -a + Math.PI / 2 });
    b.box(x, 0.1 + h * 0.5, z, 0.65, 0.07, 0.53, BRICK, { yaw: -a + Math.PI / 2 });
  }
  // What is left of the arch.
  for (const e of [-1, 1]) b.box(cx + e * w * 0.26, 0.1, cz - d * 0.36, 0.5, 1.7, 0.5, STONE);
  b.box(cx, 1.8, cz - d * 0.36, w * 0.52 + 0.6, 0.32, 0.56, STONE).box(cx, 2.12, cz - d * 0.36, 0.5, 0.2, 0.6, BRICK);
  return 2.3;
}

export const LANDMARK_WALL = { clockTower: FLINT, cathedralTower: 0xb08468, townHall: STUCCO, train: 0x2f4a5c, breach: 0x4a4640, churchTower: 0x9b998f, chapel: 0x9a8b74, memorial: STONE };
