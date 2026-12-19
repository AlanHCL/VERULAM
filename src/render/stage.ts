// Owns the WebGL renderer and everything drawn for the current mission.
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  SRGBColorSpace,
  Scene,
  Sprite,
  SpriteMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { BufferGeometry, PerspectiveCamera, Ray } from 'three';
import { grid } from '../core';
import type { GameState, MapGrid, Vec2 } from '../core';
import { CameraRig } from './camera';
import { Clock } from './clock';
import { GeoBuilder } from './geo';
import { Overlay } from './overlay';
import { groundY, LEVEL, TerrainView } from './terrain';
import { UnitView } from './units';

type FxMesh = Mesh<BufferGeometry, MeshBasicMaterial>;

/** Takes over the camera while the game is shown in a headset (see src/xr). */
export interface XrView {
  readonly camera: PerspectiveCamera;
  /** Board units per CSS pixel, for labels. */
  readonly pxToBoard: number;
  /** Ground-plane direction from the board to the viewer, and how steeply they look down. */
  readonly toCamera: { x: number; z: number };
  readonly slope: number;
  update(time: number, dt: number, frame: XRFrame): void;
  pulse(ms: number): void;
}

export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  /** Everything on the board hangs off this group, so XR table mode can scale and move it. */
  readonly board = new Group();
  readonly clock = new Clock();
  rig!: CameraRig;
  terrain!: TerrainView;
  overlay!: Overlay;
  units = new Map<string, UnitView>();
  /** Set while the main menu hides the board, so phones don't waste battery drawing it. */
  covered = false;
  /** Set while in a headset. */
  xr: XrView | null = null;
  private map!: MapGrid;
  private last = 0;
  private pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  private slow = 0;
  private popups = new Map<string, number>();

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.pixelRatio);
    this.scene.background = new Color(0x161b1f);
    const sun = new DirectionalLight(0xffe2b8, 2.4);
    sun.position.set(-6, 12, 5);
    this.scene.add(new HemisphereLight(0xbfd4e0, 0x5a4a3a, 1.8), sun, this.board);
    window.addEventListener('resize', () => this.resize());
  }

  load(map: MapGrid, s: GameState): void {
    for (const v of this.units.values()) v.dispose();
    this.units.clear();
    this.popups.clear();
    this.terrain?.dispose();
    this.overlay?.dispose();
    this.board.clear();
    this.map = map;
    this.terrain = new TerrainView(map, s.terrain);
    this.overlay = new Overlay(map);
    this.board.add(this.terrain.group, this.overlay.group);
    for (const u of Object.values(s.units)) {
      if (u.life === 'dead') continue;
      const v = new UnitView(u.id, u);
      this.units.set(u.id, v);
      this.placeUnit(u.id, u.pos);
      // Everyone starts out facing across the map, not off its edge.
      v.face(0, u.pos.y < map.height / 2 ? 1 : -1);
      v.fallen = u.life === 'downed' ? 1 : 0;
      this.board.add(v.group);
    }
    this.rig = new CameraRig(map.width, map.height);
    this.resize();
    this.rig.fit(12);
  }

  resize(): void {
    if (this.renderer.xr.isPresenting) return; // the headset decides
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.rig?.resize(w, h, h > 500 ? Math.round(h * 0.06) : 24);
  }

  placeUnit(id: string, p: Vec2): void {
    this.units.get(id)?.group.position.set(p.x + 0.5, groundY(this.map, p.x, p.y), p.y + 0.5);
  }

  start(onFrame: () => void): void {
    this.renderer.setAnimationLoop((ms, frame) => {
      const dt = this.last ? (ms - this.last) / 1000 : 0.016;
      this.last = ms;
      if (!this.xr) this.adapt(dt);
      const step = Math.min(dt, 0.1);
      const time = ms / 1000;
      this.clock.update(step);
      if (this.xr && frame) this.xr.update(time, step, frame);
      if (this.loaded) {
        this.rig.update(step);
        this.terrain.update(step);
        const labelScale = this.unitsFor(78);
        this.overlay.update(time, this.unitsFor(30));
        for (const v of this.units.values()) if (v.group.visible) v.update(time, step, labelScale);
      }
      onFrame();
      if (this.xr) this.renderer.render(this.scene, this.xr.camera);
      else if (this.loaded && !this.covered) this.renderer.render(this.scene, this.rig.camera);
    });
  }

  get loaded(): boolean {
    return !!this.map;
  }

  get boardSize(): { w: number; h: number } | null {
    return this.map ? { w: this.map.width, h: this.map.height } : null;
  }

  /** Board units covered by `px` CSS pixels, or the headset's equivalent. */
  private unitsFor(px: number): number {
    return this.xr ? px * this.xr.pxToBoard : this.rig.unitsFor(px);
  }

  /** Where the viewer is, for cutting away buildings. */
  get viewer(): { toCamera: { x: number; z: number }; slope: number } {
    return this.xr ?? this.rig;
  }

  /** Left–right position of a point on the board as the player sees it, -1 to 1. */
  panOf(p: Vector3): number {
    if (!this.xr) return (this.rig.toScreen(p.x, p.y, p.z).x / window.innerWidth) * 2 - 1;
    const v = this.board.localToWorld(p.clone()).applyMatrix4(this.xr.camera.matrixWorldInverse);
    return v.x / (Math.hypot(v.x, v.z) || 1);
  }

  /** Average position of the squad, in tiles. */
  squadCentre(): Vec2 | null {
    const all = [...this.units.values()].filter((v) => v.faction === 'player');
    if (!all.length) return null;
    const sum = all.reduce((a, v) => ({ x: a.x + v.group.position.x, y: a.y + v.group.position.z }), { x: 0, y: 0 });
    return { x: sum.x / all.length, y: sum.y / all.length };
  }

  /** A clear spot just behind a soldier's shoulder, and the way they face, in tiles. */
  overShoulder(id: string): { stand: { x: number; y: number; z: number }; facing: { x: number; z: number } } {
    const v = this.units.get(id)!;
    const { x, y, z } = v.group.position;
    const f = v.facing;
    const { map } = this;
    for (const [back, side] of [[1.1, 0.5], [1.1, -0.5], [0.7, 0.5], [0.7, -0.5], [0.3, 0.55], [0.3, -0.55]] as const) {
      const px = x - f.x * back - f.z * side;
      const pz = z - f.z * back + f.x * side;
      const [tx, ty] = [Math.floor(px), Math.floor(pz)];
      // Standing just off the edge of the board is fine; inside a wall or a stall is not.
      const off = !grid.inBounds(map, tx, ty);
      if (off || map.terrain.kind[grid.toIndex(map, tx, ty)] === 0) return { stand: { x: px, y, z: pz }, facing: f };
    }
    return { stand: { x, y, z }, facing: f };
  }

  /** Drops the resolution a notch if the device keeps missing ~50 fps. */
  private adapt(dt: number): void {
    if (dt > 0.25) return; // tab was in the background
    this.slow = Math.max(0, this.slow + (dt > 0.021 ? 1 : -1));
    if (this.slow > 90 && this.pixelRatio > 1) {
      this.pixelRatio = Math.max(1, this.pixelRatio - 0.5);
      this.renderer.setPixelRatio(this.pixelRatio);
      this.slow = 0;
    }
  }

  // ---------- Picking ----------

  pickTile(sx: number, sy: number): Vec2 | null {
    // Try raised ground first, since it is drawn in front of what's behind it.
    for (let e = Math.max(...this.map.elevation); e >= 0; e--) {
      const p = this.rig.groundAt(sx, sy, e * LEVEL);
      if (!p) continue;
      const x = Math.floor(p.x);
      const y = Math.floor(p.z);
      if (grid.inBounds(this.map, x, y) && this.map.elevation[grid.toIndex(this.map, x, y)] === e) return { x, y };
    }
    return null;
  }

  /** Nearest visible unit whose body is under the finger. */
  pickUnit(sx: number, sy: number): string | null {
    let best: string | null = null;
    let bestD = Infinity;
    for (const [id, v] of this.units) {
      if (!v.group.visible) continue;
      const p = v.group.position;
      const foot = this.rig.toScreen(p.x, p.y, p.z);
      const head = this.rig.toScreen(p.x, p.y + v.height, p.z);
      const r = Math.max(14, (foot.y - head.y) * 0.45);
      const cy = Math.max(head.y, Math.min(foot.y, sy));
      const d = Math.hypot(sx - foot.x, sy - cy);
      if (d < r && d < bestD) {
        best = id;
        bestD = d;
      }
    }
    return best;
  }

  /**
   * What a ray in room space points at. `slack` widens soldiers, in metres, because on a
   * table-top board they are only a couple of centimetres tall.
   */
  pickRay(world: Ray, slack: number): { unit: string | null; tile: Vec2 | null; point: Vector3 } | null {
    const inv = this.board.matrixWorld.clone().invert();
    const ray = world.clone().applyMatrix4(inv);
    const toM = this.board.scale.x;
    let unit: string | null = null;
    let nearest = Infinity;
    let point: Vector3 | null = null;
    const onRay = new Vector3();
    for (const [id, v] of this.units) {
      if (!v.group.visible) continue;
      const p = v.group.position;
      const d = Math.sqrt(ray.distanceSqToSegment(p, new Vector3(p.x, p.y + v.height, p.z), onRay));
      const along = onRay.distanceTo(ray.origin);
      if (d > Math.max(0.36, slack / toM) || d + along * 0.02 > nearest) continue;
      nearest = d + along * 0.02;
      unit = id;
      point = onRay.clone();
    }
    let tile: Vec2 | null = null;
    for (let e = Math.max(...this.map.elevation); e >= 0 && !tile; e--) {
      const t = (e * LEVEL - ray.origin.y) / ray.direction.y;
      if (!(t > 0) || ray.direction.y >= 0) continue;
      const p = ray.at(t, new Vector3());
      const x = Math.floor(p.x);
      const y = Math.floor(p.z);
      if (!grid.inBounds(this.map, x, y) || this.map.elevation[grid.toIndex(this.map, x, y)] !== e) continue;
      tile = { x, y };
      point ??= p;
    }
    return point && { unit, tile, point: this.board.localToWorld(point) };
  }

  // ---------- Effects ----------

  private chest(id: string): Vector3 {
    const v = this.units.get(id)!;
    return v.group.position.clone().add(new Vector3(0, v.height * 0.55, 0));
  }

  private removeFx(mesh: FxMesh): void {
    this.board.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
  }

  async tracer(from: string, to: string, miss: boolean, color: number): Promise<void> {
    const a = this.chest(from);
    const b = this.chest(to);
    const aim = b.clone().sub(a).normalize();
    if (miss) b.add(new Vector3(0.45, 0.35, -0.3)).addScaledVector(aim, 1.5);
    const len = a.distanceTo(b);
    const mesh: FxMesh = new Mesh(new BoxGeometry(0.05, 0.05, 1), new MeshBasicMaterial({ color }));
    mesh.scale.z = Math.min(1.6, len * 0.5);
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), b.clone().sub(a).normalize());
    this.board.add(mesh);
    await this.clock.tween(60 + len * 12, (k) => mesh.position.lerpVectors(a, b, k));
    this.removeFx(mesh);
  }

  /** A thrown spear (high arc, tips over in flight) or a crossbow bolt (fast and flat). */
  async missile(from: string, to: string, miss: boolean, kind: 'pilum' | 'bolt'): Promise<void> {
    const spear = kind === 'pilum';
    const a = this.chest(from).add(new Vector3(0, spear ? 0.6 : 0.15, 0));
    const b = this.chest(to);
    const level = b.clone().sub(a).setY(0).normalize();
    if (miss) b.add(new Vector3(0.4, -0.5, -0.25)).addScaledVector(level, 1.1);
    const g = new GeoBuilder();
    if (spear) g.box(0, 0, -0.25, 0.05, 0.05, 0.75, 0x8a6440).box(0, 0.01, 0.35, 0.03, 0.03, 0.5, 0x7d8482).box(0, -0.01, 0.64, 0.07, 0.07, 0.13, 0xd5dad4);
    else g.box(0, 0, 0, 0.045, 0.045, 0.6, 0xe0c898).box(0, -0.01, 0.34, 0.07, 0.07, 0.12, 0x7dffd2).box(0, -0.03, -0.26, 0.11, 0.11, 0.12, 0x9c2f27);
    const mesh = new Mesh(g.build(), new MeshBasicMaterial({ vertexColors: true }));
    this.board.add(mesh);
    const span = b.clone().sub(a);
    const rise = spear ? 0.35 + span.length() * 0.11 : 0.12;
    const forward = new Vector3(0, 0, 1);
    const heading = new Vector3();
    await this.clock.tween(spear ? 260 + span.length() * 26 : 70 + span.length() * 16, (k) => {
      mesh.position.lerpVectors(a, b, k);
      mesh.position.y += Math.sin(k * Math.PI) * rise;
      heading.copy(span).setY(span.y + Math.cos(k * Math.PI) * Math.PI * rise).normalize();
      mesh.quaternion.setFromUnitVectors(forward, heading);
    });
    this.removeFx(mesh);
  }

  async lob(from: string, at: Vec2): Promise<void> {
    const a = this.chest(from);
    const b = new Vector3(at.x + 0.5, groundY(this.map, at.x, at.y), at.y + 0.5);
    const mesh: FxMesh = new Mesh(new IcosahedronGeometry(0.1, 0), new MeshBasicMaterial({ color: 0x20262a }));
    this.board.add(mesh);
    await this.clock.tween(480, (k) => {
      mesh.position.lerpVectors(a, b, k);
      mesh.position.y += Math.sin(k * Math.PI) * 2.2;
    });
    this.removeFx(mesh);
  }

  async explosion(at: Vec2, radius: number): Promise<void> {
    const mesh: FxMesh = new Mesh(
      new IcosahedronGeometry(1, 1),
      new MeshBasicMaterial({ color: 0xffb35c, transparent: true, depthWrite: false }),
    );
    mesh.position.set(at.x + 0.5, groundY(this.map, at.x, at.y) + 0.2, at.y + 0.5);
    this.board.add(mesh);
    await this.clock.tween(380, (k) => {
      mesh.scale.setScalar(0.2 + radius * (1 - (1 - k) ** 3));
      mesh.material.opacity = 0.85 * (1 - k);
      mesh.material.color.setRGB(1, 0.65 - k * 0.45, 0.3 - k * 0.25);
    });
    this.removeFx(mesh);
  }

  /** Rising text over a unit. Runs on its own; no need to await. */
  async popup(id: string, text: string, color: string): Promise<void> {
    const v = this.units.get(id);
    if (!v?.group.visible || this.clock.skip) return;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const g = c.getContext('2d')!;
    g.font = '800 44px system-ui, sans-serif';
    g.textAlign = 'center';
    g.lineJoin = 'round';
    g.lineWidth = 8;
    g.strokeStyle = 'rgba(12,15,17,.9)';
    g.strokeText(text, 128, 48, 240);
    g.fillStyle = color;
    g.fillText(text, 128, 48, 240);
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    const mat = new SpriteMaterial({ map: tex, depthTest: false, transparent: true });
    const s = new Sprite(mat);
    s.renderOrder = 30;
    const w = this.unitsFor(165);
    s.scale.set(w, w / 4, 1);
    const p = v.group.position.clone();
    const lift = this.popups.get(id) ?? 0; // stack popups that appear together
    this.popups.set(id, lift + 1);
    this.board.add(s);
    await this.clock.tween(1000, (k) => {
      s.position.set(p.x, p.y + v.height + w * (0.4 + lift * 0.24) + k * 0.5, p.z);
      mat.opacity = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
    });
    this.popups.set(id, (this.popups.get(id) ?? 1) - 1);
    this.board.remove(s);
    tex.dispose();
    mat.dispose();
  }
}
