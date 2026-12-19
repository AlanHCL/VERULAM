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

export const LANDMARK_WALL = { clockTower: FLINT, cathedralTower: 0xb08468, townHall: STUCCO };
