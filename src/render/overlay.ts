// Tactical overlays: range colours, path, destination marker, cover shields, blast area.
import {
  BufferGeometry,
  CanvasTexture,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
} from 'three';
import type { CoverLevel, MapGrid, Vec2 } from '../core';
import { groundY } from './terrain';

const DIRS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

type FlatMesh = Mesh<BufferGeometry, MeshBasicMaterial>;

function flatMesh(color: number, opacity: number, geo = new BufferGeometry()): FlatMesh {
  return new Mesh(geo, new MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false }));
}

const diamond = (inner: number, outer: number): BufferGeometry =>
  new RingGeometry(inner, outer, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2);

class Quads {
  private v: number[] = [];

  rect(x0: number, z0: number, x1: number, z1: number, y: number): void {
    this.v.push(x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0);
  }

  /** Straight strip between two points (may slope), facing up. */
  strip(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number): void {
    const l = Math.hypot(bx - ax, bz - az) || 1;
    const nx = (-(bz - az) / l) * w;
    const nz = ((bx - ax) / l) * w;
    this.v.push(ax - nx, ay, az - nz, ax + nx, ay, az + nz, bx + nx, by, bz + nz);
    this.v.push(ax - nx, ay, az - nz, bx + nx, by, bz + nz, bx - nx, by, bz - nz);
  }

  into(mesh: FlatMesh): void {
    mesh.geometry.dispose();
    mesh.geometry = new BufferGeometry();
    mesh.geometry.setAttribute('position', new Float32BufferAttribute(this.v, 3));
    mesh.visible = this.v.length > 0;
  }
}

function shieldTexture(level: 1 | 2): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const path = new Path2D('M32 5 L55 13 V31 C55 45 45 54 32 60 C19 54 9 45 9 31 V13 Z');
  g.fillStyle = '#12181c';
  g.fill(path);
  g.save();
  g.clip(path);
  g.fillStyle = level === 2 ? '#8fc9ff' : '#ffd46b';
  if (level === 2) g.fillRect(0, 0, 64, 64);
  else g.fillRect(0, 33, 64, 31);
  g.restore();
  g.lineWidth = 5;
  g.strokeStyle = '#f4efe2';
  g.stroke(path);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export class Overlay {
  readonly group = new Group();
  private yellowFill = flatMesh(0xffc94a, 0.1);
  private blueFill = flatMesh(0x4aa3ff, 0.18);
  private yellowLine = flatMesh(0xffc94a, 0.85);
  private blueLine = flatMesh(0x7cc0ff, 0.95);
  private zoneFill = flatMesh(0x58c9a0, 0.12);
  private zoneLine = flatMesh(0x7be0b4, 0.9);
  private blast = flatMesh(0xff6a45, 0.4);
  private path = flatMesh(0xffffff, 0.95);
  private cursor = flatMesh(0xffffff, 1, diamond(0.42, 0.58));
  private hover = flatMesh(0xffffff, 0.45, diamond(0.6, 0.67));
  private shields: Sprite[] = [];
  private half = shieldTexture(1);
  private full = shieldTexture(2);

  constructor(private map: MapGrid) {
    const order = [this.yellowFill, this.blueFill, this.yellowLine, this.blueLine, this.zoneFill, this.zoneLine, this.blast, this.path, this.cursor, this.hover];
    order.forEach((m, k) => {
      m.renderOrder = 2 + k;
      m.visible = false;
      m.frustumCulled = false;
      this.group.add(m);
    });
    for (let d = 0; d < 4; d++) {
      const s = new Sprite(new SpriteMaterial({ map: this.half, depthTest: false, transparent: true }));
      s.renderOrder = 18;
      s.visible = false;
      this.shields.push(s);
      this.group.add(s);
    }
  }

  private y(p: Vec2, lift: number): number {
    return groundY(this.map, p.x, p.y) + lift;
  }

  setRange(blue: Vec2[], yellow: Vec2[], origin: Vec2 | null): void {
    const w = this.map.width;
    const key = (p: Vec2) => p.y * w + p.x;
    const blueSet = new Set(blue.map(key));
    if (origin && blue.length) blueSet.add(key(origin));
    const allSet = new Set([...blueSet, ...yellow.map(key)]);
    const draw = (tiles: Vec2[], region: Set<number>, fill: FlatMesh, line: FlatMesh) => {
      const f = new Quads();
      const l = new Quads();
      for (const p of tiles) f.rect(p.x, p.y, p.x + 1, p.y + 1, this.y(p, 0.015));
      const t = 0.055;
      for (const i of region) {
        const p = { x: i % w, y: Math.floor(i / w) };
        const y = this.y(p, 0.025);
        const out = (dx: number, dy: number) =>
          p.x + dx < 0 || p.x + dx >= w || !region.has(key({ x: p.x + dx, y: p.y + dy }));
        if (out(0, -1)) l.rect(p.x, p.y, p.x + 1, p.y + t, y);
        if (out(0, 1)) l.rect(p.x, p.y + 1 - t, p.x + 1, p.y + 1, y);
        if (out(-1, 0)) l.rect(p.x, p.y, p.x + t, p.y + 1, y);
        if (out(1, 0)) l.rect(p.x + 1 - t, p.y, p.x + 1, p.y + 1, y);
      }
      f.into(fill);
      l.into(line);
    };
    draw(blue, blueSet, this.blueFill, this.blueLine);
    draw(yellow, yellow.length ? allSet : new Set(), this.yellowFill, this.yellowLine);
  }

  /** Path ribbon, destination cursor and the cover the unit would have there. */
  setPreview(path: Vec2[] | null, dash: boolean, shields: CoverLevel[] | null): void {
    const q = new Quads();
    if (path) {
      for (let k = 1; k < path.length; k++) {
        const a = path[k - 1]!;
        const b = path[k]!;
        q.strip(a.x + 0.5, this.y(a, 0.06), a.y + 0.5, b.x + 0.5, this.y(b, 0.06), b.y + 0.5, 0.055);
      }
    }
    q.into(this.path);
    const color = dash ? 0xffc94a : 0x9fd2ff;
    this.path.material.color.setHex(color);
    this.cursor.material.color.setHex(color);
    const end = path?.[path.length - 1];
    this.cursor.visible = !!end;
    if (end) this.cursor.position.set(end.x + 0.5, this.y(end, 0.065), end.y + 0.5);
    this.shields.forEach((s, d) => {
      const level = end && shields ? shields[d]! : 0;
      s.visible = level > 0;
      if (!end || !level) return;
      s.material.map = level === 2 ? this.full : this.half;
      s.position.set(end.x + 0.5 + DIRS[d]![0] * 0.5, this.y(end, 0.55), end.y + 0.5 + DIRS[d]![1] * 0.5);
    });
  }

  /** Marks the mission's goal on the ground, for as long as the mission lasts. */
  setZone(tiles: Vec2[]): void {
    const set = new Set(tiles.map((p) => p.y * this.map.width + p.x));
    const has = (x: number, y: number) => x >= 0 && x < this.map.width && set.has(y * this.map.width + x);
    const fill = new Quads();
    const line = new Quads();
    const t = 0.11;
    for (const p of tiles) {
      const y = this.y(p, 0.012);
      fill.rect(p.x, p.y, p.x + 1, p.y + 1, y);
      const e = y + 0.02;
      if (!has(p.x, p.y - 1)) line.rect(p.x, p.y, p.x + 1, p.y + t, e);
      if (!has(p.x, p.y + 1)) line.rect(p.x, p.y + 1 - t, p.x + 1, p.y + 1, e);
      if (!has(p.x - 1, p.y)) line.rect(p.x, p.y, p.x + t, p.y + 1, e);
      if (!has(p.x + 1, p.y)) line.rect(p.x + 1 - t, p.y, p.x + 1, p.y + 1, e);
    }
    fill.into(this.zoneFill);
    line.into(this.zoneLine);
  }

  setBlast(at: Vec2 | null, radius: number): void {
    const q = new Quads();
    if (at) {
      for (let y = at.y - radius; y <= at.y + radius; y++) {
        for (let x = at.x - radius; x <= at.x + radius; x++) {
          if (x < 0 || y < 0 || x >= this.map.width || y >= this.map.height) continue;
          if (Math.hypot(x - at.x, y - at.y) > radius) continue;
          q.rect(x + 0.04, y + 0.04, x + 0.96, y + 0.96, this.y({ x, y }, 0.05));
        }
      }
    }
    q.into(this.blast);
  }

  setHover(p: Vec2 | null): void {
    this.hover.visible = !!p;
    if (p) this.hover.position.set(p.x + 0.5, this.y(p, 0.04), p.y + 0.5);
  }

  update(time: number, shieldScale: number): void {
    const k = 1 + Math.sin(time * 5) * 0.08;
    this.cursor.scale.set(k, 1, k);
    for (const s of this.shields) s.scale.set(shieldScale, shieldScale, 1);
  }

  dispose(): void {
    for (const o of this.group.children) {
      if (o instanceof Mesh) o.geometry.dispose();
      (o as FlatMesh).material.dispose();
    }
    this.half.dispose();
    this.full.dispose();
  }
}
