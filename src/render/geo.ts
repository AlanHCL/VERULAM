// Tiny builder for flat-shaded, vertex-coloured, merged low-poly geometry.
import { BufferGeometry, Color, Float32BufferAttribute } from 'three';

type V3 = [number, number, number];

export interface BoxOptions {
  /** Scale of the top face relative to the bottom (tapered boxes). */
  top?: number | [x: number, z: number];
  /** Rotation about the vertical axis through the box centre, radians. */
  yaw?: number;
  /** Tilt about the x axis through the bottom centre, radians (positive leans towards +z). */
  pitch?: number;
}

export class GeoBuilder {
  private pos: number[] = [];
  private col: number[] = [];
  private tmp = new Color();

  tri(a: V3, b: V3, c: V3, color: number): this {
    this.tmp.setHex(color);
    this.pos.push(...a, ...b, ...c);
    for (let k = 0; k < 3; k++) this.col.push(this.tmp.r, this.tmp.g, this.tmp.b);
    return this;
  }

  /** Counter-clockwise quad seen from its front. */
  quad(a: V3, b: V3, c: V3, d: V3, color: number): this {
    return this.tri(a, b, c, color).tri(a, c, d, color);
  }

  /** Upward-facing rectangle. */
  flat(x0: number, z0: number, x1: number, z1: number, y: number, color: number): this {
    return this.quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], color);
  }

  /** Box centred on (cx, cz) standing on y. */
  box(cx: number, y: number, cz: number, sx: number, sy: number, sz: number, color: number, o: BoxOptions = {}): this {
    const [tx, tz] = Array.isArray(o.top) ? o.top : [o.top ?? 1, o.top ?? 1];
    const cyaw = Math.cos(o.yaw ?? 0);
    const syaw = Math.sin(o.yaw ?? 0);
    const cp = Math.cos(o.pitch ?? 0);
    const sp = Math.sin(o.pitch ?? 0);
    const at = (lx: number, ly: number, lz: number): V3 => {
      const py = ly * cp - lz * sp;
      const pz = ly * sp + lz * cp;
      return [cx + lx * cyaw + pz * syaw, y + py, cz - lx * syaw + pz * cyaw];
    };
    const hx = sx / 2;
    const hz = sz / 2;
    const b = [at(-hx, 0, -hz), at(hx, 0, -hz), at(hx, 0, hz), at(-hx, 0, hz)] as const;
    const t = [
      at(-hx * tx, sy, -hz * tz),
      at(hx * tx, sy, -hz * tz),
      at(hx * tx, sy, hz * tz),
      at(-hx * tx, sy, hz * tz),
    ] as const;
    return this.quad(t[0], t[3], t[2], t[1], color)
      .quad(b[0], b[1], b[2], b[3], color)
      .quad(b[3], b[2], t[2], t[3], color)
      .quad(b[1], b[0], t[0], t[1], color)
      .quad(b[2], b[1], t[1], t[2], color)
      .quad(b[0], b[3], t[3], t[0], color);
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals(); // non-indexed, so this gives flat normals
    return g;
  }
}

/** Deterministic 0–1 noise per tile, for colour jitter and prop variety. */
export function hash01(x: number, y: number, salt = 0): number {
  let h = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + salt * 1013 + 1274126177, 2147483647 ^ 0x5bd1e995);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function shade(color: number, f: number): number {
  const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((color >> s) & 255) * f)));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
