// Static and destructible scenery for one map, in board space: tile (x, y) spans
// [x, x+1] × [y, y+1] on the X/Z plane, so 1 unit = 1 tile.
import { Group, InstancedMesh, Matrix4, Mesh } from 'three';
import type { BufferGeometry } from 'three';
import { Cover, Tile } from '../core';
import type { MapGrid, SurfaceKind, Terrain, Vec2 } from '../core';
import { buildingGroups, Fog } from './fog';
import { GeoBuilder, hash01, shade } from './geo';
import { bellcote, breach, cathedralTower, churchTower, clockTower, LANDMARK_WALL, memorial, townHallFront, train } from './landmarks';

/** Height of one elevation level, in board units. */
export const LEVEL = 0.8;
const STOREY = 1.1;

const SURFACE: Record<SurfaceKind, number> = {
  road: 0x4a4e52,
  paving: 0x8a867a,
  grass: 0x5d7348,
  water: 0x2f5566,
  rail: 0x5f5a55,
};
const FASCIAS = [0x2f5a4e, 0x7a2f2c, 0x2b3f5c, 0xc49a3c, 0x40363f, 0x5b7a6d]; // shop signs
const WALLS = [0x9c5a42, 0xa89a82, 0x8b8d88, 0xb06a4a]; // brick, render, flint, red brick
const ROOFS = [0x4c4a4d, 0x6e3f33, 0x554a42];

/** Warm colours, so cars stand out from blue range tiles and grey roads. */
const CAR_PAINT = [0x9a3f33, 0xc7a14a, 0xd8d0bd];

/** Market stall awnings: stripe and goods. */
const AWNINGS = [[0xb5412f, 0xd9792b], [0x2f6b58, 0xb23a48], [0x35557d, 0xd8b04a], [0xc08a2e, 0x6f8f3d]] as const;

interface Building {
  mesh: Mesh;
  tiles: Set<number>;
  height: number;
  cut: boolean;
}

export function groundY(map: MapGrid, x: number, y: number): number {
  return (map.elevation[y * map.width + x] ?? 0) * LEVEL;
}

export class TerrainView {
  readonly group = new Group();
  readonly fog: Fog;
  private buildings: Building[] = [];
  private dynamic = new Group();
  private geos: BufferGeometry[] = [];

  constructor(private map: MapGrid, terrain: Terrain) {
    const groups = buildingGroups(map);
    this.fog = new Fog(map, groups);
    this.group.add(new Mesh(this.keep(this.groundGeometry()), this.fog.material));
    groups.forEach((g, k) => this.addBuilding(g, k));
    this.group.add(this.dynamic);
    this.setTerrain(terrain);
  }

  private keep<T extends BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  private groundGeometry(): BufferGeometry {
    const { map } = this;
    const b = new GeoBuilder();
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const i = y * map.width + x;
        const water = map.terrain.kind[i] === Tile.Impassable && map.blockHeight[i] === 0;
        const surface = water ? 'water' : (map.surface?.[i] ?? 'paving');
        const color = shade(SURFACE[surface], 0.93 + hash01(x, y) * 0.12 + ((x + y) % 2 ? 0.035 : 0));
        const h = groundY(map, x, y) - (water ? 0.12 : 0);
        b.flat(x, y, x + 1, y + 1, h, color);
        if (surface === 'rail') {
          for (const s of [0.25, 0.75]) b.flat(x + 0.06, y + s - 0.09, x + 0.94, y + s + 0.09, h + 0.006, 0x4b3f35);
          for (const s of [0.2, 0.8]) b.flat(x + s - 0.035, y, x + s + 0.035, y + 1, h + 0.012, 0xa9b0b3);
        }
        // Skirts down to lower neighbours (and round the edge of the board).
        const side = 0x6d5a48;
        const drop = (nx: number, ny: number) => {
          const inside = nx >= 0 && ny >= 0 && nx < map.width && ny < map.height;
          return inside ? groundY(map, nx, ny) : -0.5;
        };
        let d = drop(x, y + 1);
        if (d < h) b.quad([x, d, y + 1], [x + 1, d, y + 1], [x + 1, h, y + 1], [x, h, y + 1], side);
        d = drop(x, y - 1);
        if (d < h) b.quad([x + 1, d, y], [x, d, y], [x, h, y], [x + 1, h, y], side);
        d = drop(x + 1, y);
        if (d < h) b.quad([x + 1, d, y + 1], [x + 1, d, y], [x + 1, h, y], [x + 1, h, y + 1], side);
        d = drop(x - 1, y);
        if (d < h) b.quad([x, d, y], [x, d, y + 1], [x, h, y + 1], [x, h, y], side);
      }
    }
    return b.build();
  }

  private addBuilding(tiles: number[], k: number): void {
    const { map } = this;
    const set = new Set(tiles);
    const b = new GeoBuilder();
    const info = map.buildings?.info[k];
    const mark = info?.landmark;
    const wall = mark ? LANDMARK_WALL[mark] : WALLS[k % WALLS.length]!;
    const roof = ROOFS[k % ROOFS.length]!;
    const xs = tiles.map((i) => i % map.width);
    const ys = tiles.map((i) => Math.floor(i / map.width));
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs) + 1;
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys) + 1;
    const storeys = Math.max(...tiles.map((i) => map.blockHeight[i]!));
    const h = storeys * STOREY;

    // The Clock Tower's model stands in for the whole building.
    const solid = mark === 'clockTower' || mark === 'train' || mark === 'breach' || mark === 'memorial';
    for (const i of solid ? [] : tiles) {
      const x = i % map.width;
      const y = Math.floor(i / map.width);
      const has = (nx: number, ny: number) =>
        nx >= 0 && ny >= 0 && nx < map.width && ny < map.height && set.has(ny * map.width + nx);
      const heightAt = (nx: number, ny: number) =>
        nx >= 0 && ny >= 0 && nx < map.width && ny < map.height && map.terrain.kind[ny * map.width + nx] === Tile.Impassable
          ? map.blockHeight[ny * map.width + nx]!
          : 0;
      // Each face runs from p to q with its outward normal n.
      const face = (px: number, py: number, qx: number, qy: number, nx: number, ny: number) => {
        b.quad([px, 0, py], [qx, 0, qy], [qx, h, qy], [px, h, py], wall);
        const e = 0.012;
        const lerp = (t: number, up: number): [number, number, number] => [
          px + (qx - px) * t + nx * e,
          up,
          py + (qy - py) * t + ny * e,
        ];
        for (let s = heightAt(x + nx, y + ny); s < storeys; s++) { // none on walls shared with a neighbour
          const base = s * STOREY;
          if (s === 0 && info?.shop) {
            const sign = FASCIAS[k % FASCIAS.length]!;
            const door = hash01(x + nx, y + ny, 9 + k) > 0.7;
            const pane = hash01(x, y, 4 + k) > 0.8 ? 0xd9b06a : 0x2c3840;
            b.quad(lerp(door ? 0.25 : 0.06, door ? 0 : 0.14), lerp(door ? 0.75 : 0.94, door ? 0 : 0.14), lerp(door ? 0.75 : 0.94, 0.74), lerp(door ? 0.25 : 0.06, 0.74), door ? shade(sign, 0.7) : pane);
            b.quad(lerp(0, 0.8), lerp(1, 0.8), lerp(1, 1.02), lerp(0, 1.02), sign);
            continue;
          }
          const lit = hash01(x + nx * 3, y + ny * 5, s + k) > 0.86;
          const glass = lit ? 0xe0b566 : 0x2c3840;
          const door = s === 0 && hash01(x + nx, y + ny, 9 + k) > 0.72;
          const lo = base + (door ? 0 : 0.38);
          const hi = base + 0.84;
          b.quad(lerp(0.28, lo), lerp(0.72, lo), lerp(0.72, hi), lerp(0.28, hi), door ? 0x3b4a45 : glass);
        }
      };
      if (!has(x, y + 1)) face(x, y + 1, x + 1, y + 1, 0, 1);
      if (!has(x, y - 1)) face(x + 1, y, x, y, 0, -1);
      if (!has(x + 1, y)) face(x + 1, y + 1, x + 1, y, 1, 0);
      if (!has(x - 1, y)) face(x, y, x, y + 1, -1, 0);
    }

    const cx = info?.at?.[0] ?? (x0 + x1) / 2;
    const cy = info?.at?.[1] ?? (y0 + y1) / 2;
    let top = h;
    const w = x1 - x0;
    const d = y1 - y0;
    if (mark === 'clockTower') {
      top = clockTower(b, cx, cy, Math.sqrt(tiles.length));
    } else if (mark === 'train') {
      top = train(b, x0, y0, x1, y1);
    } else if (mark === 'breach') {
      top = breach(b, x0, y0, x1, y1);
    } else if (mark === 'memorial') {
      top = memorial(b, cx, cy);
    } else if (tiles.length === w * d && Math.min(w, d) >= 2) {
      // Plain rectangle: pitched roof with gable ends.
      const rise = Math.min(1.1, Math.min(w, d) * 0.3);
      top = h + rise;
      const o = 0.12;
      const [X0, X1, Y0, Y1] = [x0 - o, x1 + o, y0 - o, y1 + o];
      if (w >= d) {
        const m = (y0 + y1) / 2;
        b.quad([X0, h, Y1], [X1, h, Y1], [X1, top, m], [X0, top, m], roof);
        b.quad([X1, h, Y0], [X0, h, Y0], [X0, top, m], [X1, top, m], shade(roof, 0.9));
        b.tri([X1, h, Y1], [X1, h, Y0], [X1, top, m], wall);
        b.tri([X0, h, Y0], [X0, h, Y1], [X0, top, m], wall);
      } else {
        const m = (x0 + x1) / 2;
        b.quad([X1, h, Y1], [X1, h, Y0], [m, top, Y0], [m, top, Y1], roof);
        b.quad([X0, h, Y0], [X0, h, Y1], [m, top, Y1], [m, top, Y0], shade(roof, 0.9));
        b.tri([X0, h, Y1], [X1, h, Y1], [m, top, Y1], wall);
        b.tri([X1, h, Y0], [X0, h, Y0], [m, top, Y0], wall);
      }
    } else top = h + this.hippedRoof(b, set, h, roof);

    if (mark === 'cathedralTower') top = cathedralTower(b, cx, cy, 5.4, h);
    if (mark === 'chapel') top = bellcote(b, x0 + 0.4, (y0 + y1) / 2, top);
    if (mark === 'churchTower') top = churchTower(b, cx, cy, 4.4, h);
    if (mark === 'townHall') {
      // The porch is the part that sticks out furthest north.
      const porch = tiles.filter((i) => Math.floor(i / map.width) === y0).map((i) => i % map.width);
      top = Math.max(top, townHallFront(b, Math.min(...porch), Math.max(...porch) + 1, y0, 1.2, h));
    }
    const mesh = new Mesh(this.keep(b.build()), this.fog.material);
    this.group.add(mesh);
    this.buildings.push({ mesh, tiles: set, height: top, cut: false });
  }

  /** Roof for an irregular footprint: a sloping edge round a flat top. Returns its height. */
  private hippedRoof(b: GeoBuilder, set: Set<number>, h: number, color: number): number {
    const { width: W, height: H } = this.map;
    const RISE = 0.42;
    // The board's edge cuts straight through buildings, so it doesn't count as a wall.
    const has = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H || set.has(y * W + x);
    const at = (x: number, y: number): [number, number, number] => {
      const inner = has(x - 1, y - 1) && has(x, y - 1) && has(x - 1, y) && has(x, y);
      return [x, h + (inner ? RISE : 0), y];
    };
    for (const i of set) {
      const x = i % W;
      const y = Math.floor(i / W);
      const [nw, sw, se, ne] = [at(x, y), at(x, y + 1), at(x + 1, y + 1), at(x + 1, y)];
      // Split along the crease, so hips and valleys stay crisp.
      if (Math.abs(nw[1] - se[1]) <= Math.abs(ne[1] - sw[1])) b.tri(nw, sw, se, color).tri(nw, se, ne, color);
      else b.tri(nw, sw, ne, color).tri(sw, se, ne, color);
      // Close the gable where the board's edge slices the roof open.
      if (x === 0) b.quad([x, h, y], [x, h, y + 1], sw, nw, color);
      if (x === W - 1) b.quad([x + 1, h, y + 1], [x + 1, h, y], ne, se, color);
      if (y === 0) b.quad([x + 1, h, y], [x, h, y], nw, ne, color);
      if (y === H - 1) b.quad([x, h, y + 1], [x + 1, h, y + 1], se, sw, color);
    }
    return RISE;
  }

  /** Rebuilds props and walls; called at start and whenever a grenade changes the terrain. */
  setTerrain(t: Terrain): void {
    const { map } = this;
    for (const c of this.dynamic.children) (c as InstancedMesh).dispose();
    this.dynamic.clear();
    const buckets = new Map<string, Matrix4[]>();
    const put = (style: string, x: number, y: number, yaw: number, gy: number) => {
      const m = new Matrix4().makeRotationY(yaw).setPosition(x, gy, y);
      const list = buckets.get(style);
      if (list) list.push(m);
      else buckets.set(style, [m]);
    };
    // Styles come from the ORIGINAL layout so half a wrecked car doesn't turn into a bench.
    const orig = map.terrain;
    const half = (x: number, y: number) => {
      const i = y * map.width + x;
      return x >= 0 && y >= 0 && x < map.width && y < map.height && orig.kind[i] === Tile.Prop && orig.propCover[i] === Cover.Half;
    };
    const looks = new Map((map.props ?? []).map((p) => [p.y * map.width + p.x, p]));
    const paint = (x: number, y: number) => `car${Math.floor(hash01(x, y, 5) * CAR_PAINT.length)}`;
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const i = y * map.width + x;
        const gy = groundY(map, x, y);
        if (orig.kind[i] === Tile.Prop && t.kind[i] === Tile.Open) put('rubble', x + 0.5, y + 0.5, hash01(x, y) * 6, gy);
        const look = looks.get(i);
        if (t.kind[i] === Tile.Prop && look) {
          // Both halves of a car or stall take their colour from the same tile.
          const ax = look.turn === 2 ? x - 1 : x;
          const ay = look.turn === 1 ? y - 1 : y;
          const style =
            look.style === 'car' ? paint(ax, ay) : look.style === 'stall' ? `stall${Math.floor(hash01(ax, ay, 6) * AWNINGS.length)}` : look.style === 'ruin' && t.propCover[i] === Cover.Full ? 'ruinFull' : look.style;
          put(style, x + 0.5, y + 0.5, (look.turn * Math.PI) / 2, gy);
        } else if (t.kind[i] === Tile.Prop) {
          if (t.propCover[i] === Cover.Full) put('crates', x + 0.5, y + 0.5, 0, gy);
          else if (half(x + 1, y)) put(paint(x, y), x + 0.5, y + 0.5, 0, gy);
          else if (half(x - 1, y)) put(paint(x - 1, y), x + 0.5, y + 0.5, Math.PI, gy);
          else if (half(x, y + 1)) put(paint(x, y), x + 0.5, y + 0.5, -Math.PI / 2, gy);
          else if (half(x, y - 1)) put(paint(x, y - 1), x + 0.5, y + 0.5, Math.PI / 2, gy);
          else put(['bins', 'planter', 'bench'][Math.floor(hash01(x, y, 3) * 3)]!, x + 0.5, y + 0.5, 0, gy);
        }
        const n = t.edgeN[i]!;
        const w = t.edgeW[i]!;
        if (n) put(n === Cover.Full ? 'wall' : 'lowWall', x + 0.5, y, 0, gy);
        if (w) put(w === Cover.Full ? 'wall' : 'lowWall', x, y + 0.5, Math.PI / 2, gy);
      }
    }
    for (const [style, list] of buckets) {
      const mesh = new InstancedMesh(this.prop(style), this.fog.material, list.length);
      list.forEach((m, k) => mesh.setMatrixAt(k, m));
      this.dynamic.add(mesh);
    }
  }

  private props = new Map<string, BufferGeometry>();
  private prop(style: string): BufferGeometry {
    let g = this.props.get(style);
    if (!g) {
      g = this.keep(propGeometry(style));
      this.props.set(style, g);
    }
    return g;
  }

  /**
   * Cuts down buildings standing between the camera and any point of interest.
   * `toCam` is the ground-plane direction towards the camera; `slope` is tan(camera pitch).
   */
  setFocus(points: Vec2[], toCam: { x: number; z: number }, slope: number): void {
    for (const b of this.buildings) {
      const reach = b.height / slope;
      b.cut = points.some((p) => {
        for (let d = 0.4; d < reach; d += 0.4) {
          const x = Math.floor(p.x + 0.5 + toCam.x * d);
          const y = Math.floor(p.y + 0.5 + toCam.z * d);
          if (x >= 0 && x < this.map.width && y >= 0 && b.tiles.has(y * this.map.width + x)) return true;
        }
        return false;
      });
    }
  }

  update(dt: number): void {
    this.fog.update(dt);
    const k = 1 - Math.exp(-dt * 10);
    for (const b of this.buildings) b.mesh.scale.y += ((b.cut ? 0.14 : 1) - b.mesh.scale.y) * k;
  }

  dispose(): void {
    for (const c of this.dynamic.children) (c as InstancedMesh).dispose();
    for (const g of this.geos) g.dispose();
    this.fog.dispose();
  }
}

function propGeometry(style: string): BufferGeometry {
  const b = new GeoBuilder();
  const paint = CAR_PAINT[Number(style.slice(3))] ?? 0;
  switch (style.replace(/\d+$/, '')) {
    case 'car': // half a car, nose pointing to -x; two of these back to back make a whole one
      b.box(0.04, 0.14, 0, 0.92, 0.3, 0.8, paint)
        .box(0.2, 0.44, 0, 0.6, 0.26, 0.7, 0x27323a, { top: [0.8, 0.82] })
        .box(0.22, 0.7, 0, 0.5, 0.03, 0.58, paint)
        .box(-0.16, 0, 0.36, 0.26, 0.28, 0.14, 0x1c1e20)
        .box(-0.16, 0, -0.36, 0.26, 0.28, 0.14, 0x1c1e20)
        .box(-0.42, 0.27, 0.27, 0.04, 0.09, 0.16, 0xe8dcae)
        .box(-0.42, 0.27, -0.27, 0.04, 0.09, 0.16, 0xe8dcae);
      break;
    case 'crates':
      b.box(0, 0, 0, 0.9, 0.66, 0.9, 0x7c6444)
        .box(-0.05, 0.66, 0.04, 0.72, 0.56, 0.7, 0x8f7650, { yaw: 0.2 })
        .box(0, 0.28, 0, 0.93, 0.08, 0.93, 0x4d3f2c);
      break;
    case 'stall': { // half a stall, its end at -x
      const [stripe, goods] = AWNINGS[Number(style.slice(5))]!;
      const cream = 0xe9dfc4;
      b.box(0.06, 0, 0, 0.88, 0.5, 0.66, 0x7a5c3c)
        .box(0.06, 0.5, 0, 0.92, 0.05, 0.74, 0x96754d)
        .box(-0.14, 0.55, 0.14, 0.34, 0.12, 0.28, goods)
        .box(0.26, 0.55, 0.14, 0.34, 0.1, 0.28, shade(goods, 0.75))
        .box(0.06, 0.55, -0.18, 0.7, 0.14, 0.24, 0x6d8a45)
        .box(-0.44, 0, 0.42, 0.06, 1.2, 0.06, 0x4b4a46)
        .box(-0.44, 0, -0.42, 0.06, 1.2, 0.06, 0x4b4a46);
      for (let k = 0; k < 4; k++) {
        const x0 = -0.5 + k / 4;
        const x1 = x0 + 0.25;
        const c = k % 2 ? cream : stripe;
        b.quad([x0, 1.18, 0.52], [x1, 1.18, 0.52], [x1, 1.52, 0], [x0, 1.52, 0], c)
          .quad([x1, 1.18, -0.52], [x0, 1.18, -0.52], [x0, 1.52, 0], [x1, 1.52, 0], c)
          .quad([x0, 1.05, 0.52], [x1, 1.05, 0.52], [x1, 1.18, 0.52], [x0, 1.18, 0.52], c)
          .quad([x1, 1.05, -0.52], [x0, 1.05, -0.52], [x0, 1.18, -0.52], [x1, 1.18, -0.52], c);
      }
      b.tri([-0.5, 1.18, -0.52], [-0.5, 1.18, 0.52], [-0.5, 1.52, 0], cream);
      break;
    }
    case 'barrier':
      b.box(0, 0, 0, 0.94, 0.16, 0.4, 0xa8a59b)
        .box(-0.31, 0.16, 0, 0.31, 0.42, 0.2, 0xb5412f)
        .box(0, 0.16, 0, 0.31, 0.42, 0.2, 0xe9e2d0)
        .box(0.31, 0.16, 0, 0.31, 0.42, 0.2, 0xb5412f);
      break;
    case 'tree':
      b.box(0, 0, 0, 0.8, 0.08, 0.8, 0x6a5a44)
        .box(0, 0.08, 0, 0.22, 1.2, 0.22, 0x5f4a35)
        .box(0, 1.1, 0, 1, 0.5, 1, 0x587545, { top: 1.15 })
        .box(0, 1.6, 0, 1.15, 0.7, 1.15, 0x638350, { top: 0.45, yaw: 0.3 });
      break;
    case 'hedge':
      b.box(0, 0, 0, 1.02, 0.62, 0.56, 0x3f5f36, { top: 0.94 })
        .box(-0.2, 0.5, 0.02, 0.5, 0.24, 0.48, 0x4c7040, { top: 0.7 })
        .box(0.28, 0.48, -0.03, 0.46, 0.2, 0.46, 0x476a3c, { top: 0.7 });
      break;
    case 'ruin': // half: worn stump
    case 'ruinFull': {
      const tall = style === 'ruinFull';
      b.box(0, 0, 0, 1.02, tall ? 1.15 : 0.5, 0.42, 0x8d8f88)
        .box(0, 0.22, 0, 1.04, 0.07, 0.45, 0xa35d46)
        .box(tall ? -0.2 : 0.22, tall ? 1.15 : 0.5, 0, 0.5, tall ? 0.26 : 0.14, 0.38, 0x989a92);
      if (tall) b.box(0, 0.72, 0, 1.04, 0.07, 0.45, 0xa35d46);
      break;
    }
    case 'grave':
      b.box(0, 0, 0.04, 0.6, 0.07, 0.42, 0x77746a)
        .box(0, 0.07, -0.08, 0.46, 0.5, 0.14, 0xb4b1a6)
        .box(0, 0.57, -0.08, 0.34, 0.12, 0.14, 0xb4b1a6, { top: 0.6 });
      break;
    case 'bunker': // half of one: sand behind a raised lip
      b.box(0, 0, 0, 1.02, 0.08, 0.9, 0xd8c48c)
        .box(0, 0, -0.38, 1.02, 0.46, 0.24, 0x6f8a46, { top: 0.82 })
        .box(0, 0.08, -0.2, 0.98, 0.2, 0.14, 0xc9b378);
      break;
    case 'bins':
      b.box(-0.22, 0, 0, 0.38, 0.6, 0.42, 0x3f5a45, { top: 1.12 })
        .box(-0.22, 0.6, 0, 0.46, 0.06, 0.5, 0x2c3f31)
        .box(0.23, 0, 0.04, 0.38, 0.6, 0.42, 0x44505c, { top: 1.12 })
        .box(0.23, 0.6, 0.04, 0.46, 0.06, 0.5, 0x2f3841);
      break;
    case 'planter':
      b.box(0, 0, 0, 0.86, 0.34, 0.86, 0x9a958a, { top: 1.06 })
        .box(0, 0.34, 0, 0.76, 0.34, 0.76, 0x4f6b3c, { top: 0.7 })
        .box(0.14, 0.52, 0.1, 0.34, 0.28, 0.34, 0x628149, { top: 0.5, yaw: 0.6 });
      break;
    case 'bench':
      b.box(0, 0.3, 0.06, 0.92, 0.07, 0.4, 0x83603c)
        .box(0, 0.4, -0.18, 0.92, 0.28, 0.07, 0x916b44)
        .box(-0.36, 0, 0, 0.08, 0.34, 0.42, 0x33373a)
        .box(0.36, 0, 0, 0.08, 0.34, 0.42, 0x33373a);
      break;
    case 'wall':
      b.box(0, 0, 0, 1.02, 1.15, 0.16, 0x87837a).box(0, 1.15, 0, 1.04, 0.09, 0.24, 0xa39d90);
      break;
    case 'lowWall':
      b.box(0, 0, 0, 1.02, 0.46, 0.18, 0x9c6a52).box(0, 0.46, 0, 1.04, 0.07, 0.26, 0xb5ab98);
      break;
    default: // rubble
      b.box(-0.16, 0, 0.1, 0.34, 0.12, 0.28, 0x3a3835, { top: 0.6, yaw: 0.5 })
        .box(0.2, 0, -0.12, 0.28, 0.1, 0.34, 0x47433e, { top: 0.5, yaw: 1.1 })
        .box(0.1, 0, 0.26, 0.2, 0.08, 0.18, 0x2d2b29, { top: 0.6 });
  }
  return b.build();
}
