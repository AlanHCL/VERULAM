// Table mode: the battlefield as a diorama on a real surface (passthrough AR), or in a plain
// virtual room where the headset has no passthrough. Controllers and bare hands both work
// as rays; a tap here goes through exactly the same preview and confirm steps as on a phone.
import {
  BackSide,
  BoxGeometry,
  Color,
  CylinderGeometry,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PerspectiveCamera,
  Quaternion,
  Ray,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Vec2 } from '../core';
import type { Stage, XrView } from '../render/stage';
import type { Hud } from '../ui/hud';
import { dragOne, dragTwo, lifeSize, turn, yawFacing } from './boardPose';
import type { BoardPose, P3 } from './boardPose';
import { Panel } from './panel';
import type { Hot } from './panel';

export type TableKind = 'immersive-ar' | 'immersive-vr';

/** What the headset needs from the running game. */
export interface TableHost {
  act(act: string, arg: string): void;
  /** A press on the board: the unit and/or tile under the ray. */
  tap(unit: string | null, tile: Vec2 | null): void;
  hover(tile: Vec2 | null): void;
  /** The soldier to stand behind in street view; null while nothing can be shown. */
  viewpoint(): { id: string; pos: Vec2; busy: boolean } | null;
  /** The viewer has moved: work out again which buildings hide the action. */
  recut(): void;
}

const BOARD_M = 1; // longest side of the board when first placed
const TILE_M = 1.5;
const EYE_M = 1.7;
const VR_TABLE_Y = 0.78;

type Target = { kind: 'panel'; hot: Hot | null } | { kind: 'board'; unit: string | null; tile: Vec2 | null } | null;

interface Hand {
  ray: Group;
  line: Mesh<BoxGeometry, MeshBasicMaterial>;
  dot: Mesh<SphereGeometry, MeshBasicMaterial>;
  source: XRInputSource | null;
  origin: Vector3;
  dir: Vector3;
  /** Not pointing anywhere useful yet. */
  fresh: boolean;
  select: boolean;
  squeeze: boolean;
  /** This press turned into a grab, so letting go is not a tap. */
  used: boolean;
  pressed: Target;
  target: Target;
  hits: XRHitTestSource | null;
  asked: boolean;
}

export async function tableSupport(): Promise<TableKind | null> {
  const xr = navigator.xr;
  if (!xr) return null;
  for (const kind of ['immersive-ar', 'immersive-vr'] as const) {
    if (await xr.isSessionSupported(kind).catch(() => false)) return kind;
  }
  return null;
}

export class TableMode implements XrView {
  readonly camera = new PerspectiveCamera(70, 1, 0.03, 160);
  pxToBoard = 0.02;
  slope = 1;
  toCamera = { x: 0, z: 1 };
  private panel = new Panel();
  private root = new Group();
  private hands: Hand[] = [];
  private active: Hand | null = null;
  private pose: BoardPose = { centre: { x: 0, y: VR_TABLE_Y, z: -0.8 }, yaw: 0, scale: BOARD_M / 44 };
  private size = { w: 40, h: 44 };
  private placing = true;
  /** A surface has been chosen at least once. */
  private placed = false;
  private life = false;
  private lifeKey = '';
  private wrist = false;
  private held: { hand: Hand; at: P3 }[] = [];
  private head = new Vector3(0, 1.6, 0);
  private forward = { x: 0, z: -1 };
  private headKnown = false;
  private panelAt = new Vector3();
  private panelSet = false;
  private cutYaw = 99;
  private fade = { v: 0, mid: null as (() => void) | null };
  private veil: Mesh<SphereGeometry, MeshBasicMaterial>;
  private sky: Mesh<SphereGeometry, MeshBasicMaterial>;
  private ghost: LineSegments<EdgesGeometry, LineBasicMaterial>;
  private stand: Mesh;
  private session: XRSession | null = null;
  /** Undoes the listeners on three's controller groups, which outlive this visit. */
  private undo: (() => void)[] = [];

  constructor(private stage: Stage, private hud: Hud, private host: TableHost, private kind: TableKind) {
    this.sky = new Mesh(skyGeometry(), new MeshBasicMaterial({ vertexColors: true, side: BackSide, depthWrite: false }));
    this.sky.renderOrder = -10;
    this.veil = new Mesh(new SphereGeometry(0.2, 12, 8), new MeshBasicMaterial({ color: 0, side: BackSide, transparent: true, depthTest: false }));
    this.veil.renderOrder = 100;
    this.ghost = new LineSegments(new EdgesGeometry(new BoxGeometry(1, 0.02, 1)), new LineBasicMaterial({ color: 0xffd46b }));
    this.stand = new Mesh(new CylinderGeometry(0.75, 0.6, 0.06, 40), new MeshLambertMaterial({ color: 0x4a3a2c }));
    this.root.add(this.sky, this.veil, this.ghost, this.stand, this.panel.mesh);
    this.root.traverse((o) => (o.frustumCulled = false));
    for (const k of [0, 1]) this.hands.push(this.makeHand(k));
  }

  /** Must be called straight from a tap or click: browsers insist on it. */
  async enter(onEnd: () => void): Promise<void> {
    const { renderer, scene } = this.stage;
    const session = await navigator.xr!.requestSession(this.kind, {
      requiredFeatures: ['local-floor'],
      optionalFeatures: ['hit-test', 'hand-tracking'],
    });
    this.session = session;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local-floor');
    session.addEventListener('end', () => {
      this.leave();
      onEnd();
    });
    scene.add(this.root);
    this.hud.attach(this.panel);
    this.stage.xr = this;
    await renderer.xr.setSession(session);
  }

  exit(): void {
    void this.session?.end();
  }

  private leave(): void {
    const { stage } = this;
    this.session = null;
    for (const off of this.undo) off();
    for (const h of this.hands) this.dropHits(h);
    stage.xr = null;
    stage.renderer.xr.enabled = false;
    stage.scene.remove(this.root);
    stage.board.position.set(0, 0, 0);
    stage.board.rotation.set(0, 0, 0);
    stage.board.scale.setScalar(1);
    stage.board.visible = true;
    this.hud.attach(null);
    this.panel.dispose();
    for (const m of [this.sky, this.veil, this.ghost, this.stand, ...this.hands.flatMap((h) => [h.line, h.dot])]) {
      m.geometry.dispose();
      (m.material as MeshBasicMaterial).dispose();
    }
    this.host.hover(null);
    this.host.recut();
    // three.js puts the page's canvas back in its own end-of-session handler, after this one.
    setTimeout(() => stage.resize());
  }

  // ---------- Hands ----------

  private makeHand(k: number): Hand {
    const ray = this.stage.renderer.xr.getController(k);
    const line = new Mesh(new BoxGeometry(0.003, 0.003, 1).translate(0, 0, 0.5), new MeshBasicMaterial({ color: 0xece6d8, transparent: true, opacity: 0.55, depthTest: false }));
    const dot = new Mesh(new SphereGeometry(0.006, 10, 8), new MeshBasicMaterial({ color: 0xffd46b, depthTest: false, transparent: true }));
    line.renderOrder = 60;
    dot.renderOrder = 61;
    line.frustumCulled = dot.frustumCulled = false;
    const h: Hand = {
      ray, line, dot, source: null, origin: new Vector3(), dir: new Vector3(0, 0, -1), fresh: true,
      select: false, squeeze: false, used: false, pressed: null, target: null, hits: null, asked: false,
    };
    this.root.add(ray, line, dot);
    type Name = 'connected' | 'disconnected' | 'selectstart' | 'selectend' | 'squeezestart' | 'squeezeend';
    const on = (name: Name, f: (e: unknown) => void) => {
      ray.addEventListener(name, f);
      this.undo.push(() => ray.removeEventListener(name, f));
    };
    on('connected', (e) => {
      h.source = (e as unknown as { data: XRInputSource }).data;
      h.fresh = true;
      h.asked = false;
    });
    on('disconnected', () => {
      h.source = null;
      h.select = h.squeeze = false;
      this.dropHits(h);
      this.regrip();
    });
    on('selectstart', () => {
      h.select = true;
      h.used = false;
      h.pressed = h.target;
      this.active = h;
      this.regrip();
    });
    on('selectend', () => {
      h.select = false;
      const tap = !h.used;
      this.regrip();
      if (tap) this.press(h);
    });
    on('squeezestart', () => {
      h.squeeze = true;
      this.regrip();
    });
    on('squeezeend', () => {
      h.squeeze = false;
      this.regrip();
    });
    return h;
  }

  private dropHits(h: Hand): void {
    try {
      h.hits?.cancel();
    } catch {
      // The session that owned it has already ended.
    }
    h.hits = null;
  }

  private buzz(h: Hand | null, strength: number, ms: number): void {
    const pad = h?.source?.gamepad as (Gamepad & { hapticActuators?: { pulse(v: number, ms: number): Promise<boolean> }[] }) | undefined;
    void pad?.hapticActuators?.[0]?.pulse(strength, ms)?.catch(() => {});
  }

  /** Feedback for hits in the fight, on both controllers. */
  pulse(ms: number): void {
    for (const h of this.hands) this.buzz(h, 0.6, ms);
  }

  /** Who is holding the board? Either grip; or both triggers or both pinches together. */
  private regrip(): void {
    const free = !this.life && !this.placing;
    const both = this.hands.every((h) => h.select && h.pressed?.kind !== 'panel');
    const holding = free ? this.hands.filter((h) => h.squeeze || both) : [];
    if (both && free) for (const h of this.hands) h.used = true;
    if (holding.length > this.held.length) for (const h of holding) this.buzz(h, 0.3, 25);
    this.held = holding.map((hand) => ({ hand, at: { ...hand.origin } }));
  }

  private press(h: Hand): void {
    const t = h.pressed;
    h.pressed = null;
    if (t?.kind === 'panel') {
      // Letting go somewhere else cancels, as with any button.
      if (!t.hot || h.target?.kind !== 'panel' || h.target.hot?.act !== t.hot.act || h.target.hot.arg !== t.hot.arg) return;
      this.buzz(h, 0.5, 30);
      this.command(t.hot.act, t.hot.arg);
      return;
    }
    if (this.placing) {
      this.place();
      return;
    }
    if (t?.kind === 'board') {
      this.buzz(h, 0.4, 20);
      this.host.tap(t.unit, t.tile);
    }
  }

  private command(act: string, arg: string): void {
    switch (act) {
      case 'xr-exit':
        this.exit();
        return;
      case 'xr-place':
        this.placing = true;
        this.regrip();
        return;
      case 'xr-here':
        this.inFront();
        this.place();
        return;
      case 'xr-wrist':
        this.wrist = !this.wrist;
        this.panelSet = false;
        return;
      case 'xr-life':
        this.blink(() => {
          this.life = !this.life;
          this.lifeKey = '';
          this.panelSet = false;
          this.regrip();
          if (!this.life) this.cutYaw = 99;
        });
        return;
      default:
        this.host.act(act, arg);
    }
  }

  // ---------- Placing ----------

  private place(): void {
    this.placing = false;
    this.placed = true;
    this.panelSet = false;
    this.cutYaw = 99;
    this.pulse(40);
  }

  private inFront(): void {
    this.pose.centre = { x: this.head.x + this.forward.x * 0.75, y: Math.min(VR_TABLE_Y, this.head.y - 0.45), z: this.head.z + this.forward.z * 0.75 };
    this.squareUp();
  }

  /** Turns the squad's side of the board towards the viewer. */
  private squareUp(): void {
    const squad = this.stage.squadCentre();
    const side = squad ? { x: squad.x - this.size.w / 2, z: squad.y - this.size.h / 2 } : { x: 0, z: -1 };
    this.pose.yaw = yawFacing(side, { x: this.head.x - this.pose.centre.x, z: this.head.z - this.pose.centre.z });
  }

  /** Moves the board to whatever the active hand is pointing at. */
  private aimBoard(frame: XRFrame): void {
    const h = this.active?.source ? this.active : (this.hands.find((x) => x.source?.handedness === 'right') ?? this.hands.find((x) => x.source));
    const space = this.stage.renderer.xr.getReferenceSpace();
    if (!h || !space || h.target?.kind === 'panel') return;
    this.requestHits(h);
    let at: P3 | null = null;
    const hits = h.hits ? frame.getHitTestResults(h.hits) : [];
    for (const hit of hits) {
      const pose = hit.getPose(space);
      // Only surfaces that face up: tables and floors, not walls.
      if (!pose || 1 - 2 * (pose.transform.orientation.x ** 2 + pose.transform.orientation.z ** 2) < 0.85) continue;
      at = pose.transform.position;
      break;
    }
    if (!hits.length && h.dir.y < -0.05) {
      // The headset knows of no surfaces here: use table height.
      const y = Math.min(VR_TABLE_Y, this.head.y - 0.35);
      const t = (y - h.origin.y) / h.dir.y;
      if (t > 0) at = h.origin.clone().addScaledVector(h.dir, Math.min(t, 2.5)).setY(y);
    }
    if (!at) return;
    const c = this.pose.centre;
    this.pose.centre = { x: c.x + (at.x - c.x) * 0.35, y: c.y + (at.y - c.y) * 0.35, z: c.z + (at.z - c.z) * 0.35 };
    this.squareUp();
  }

  private requestHits(h: Hand): void {
    if (h.asked || !h.source || !this.session?.requestHitTestSource) return;
    h.asked = true;
    const { source } = h;
    this.session
      .requestHitTestSource({ space: source.targetRaySpace })
      ?.then((s) => {
        if (h.source === source && this.session) h.hits = s;
        else s.cancel();
      })
      .catch(() => {}); // not granted: the fallback height is used instead
  }

  // ---------- Every frame ----------

  update(time: number, dt: number, frame: XRFrame): void {
    const { stage } = this;
    this.readHead(frame);
    this.fit();

    const step = this.fade.mid ? dt / 0.14 : -dt / 0.25;
    this.fade.v = Math.max(0, Math.min(1, this.fade.v + step));
    if (this.fade.v >= 1 && this.fade.mid) {
      this.fade.mid();
      this.fade.mid = null;
    }
    this.veil.position.copy(this.head);
    this.veil.material.opacity = this.fade.v;
    this.veil.visible = this.fade.v > 0;

    for (const h of this.hands) this.readHand(h, dt);
    if (this.placing) this.aimBoard(frame);
    else this.dragBoard();

    if (this.life) this.followSoldier();
    const pose = this.life ? this.lifePose : this.pose;
    const ready = stage.loaded;
    const off = turn((-this.size.w / 2) * pose.scale, (-this.size.h / 2) * pose.scale, pose.yaw);
    stage.board.visible = ready && (this.placed || this.placing);
    stage.board.scale.setScalar(pose.scale);
    stage.board.rotation.y = pose.yaw;
    // The board is half a tile thick, and stands on the surface rather than in it.
    stage.board.position.set(pose.centre.x + off.x, pose.centre.y + (this.life ? 0 : 0.5 * pose.scale), pose.centre.z + off.z);
    stage.board.updateMatrixWorld(true);

    this.ghost.visible = this.placing;
    this.ghost.position.set(pose.centre.x, pose.centre.y + 0.01, pose.centre.z);
    this.ghost.rotation.y = pose.yaw;
    this.ghost.scale.set(this.size.w * pose.scale, 1 + Math.sin(time * 4) * 0.2, this.size.h * pose.scale);
    this.sky.visible = this.life || this.kind === 'immersive-vr';
    this.sky.position.set(this.head.x, this.life ? pose.centre.y : 0, this.head.z);
    this.stand.visible = this.kind === 'immersive-vr' && !this.life && !this.placing;
    this.stand.position.set(pose.centre.x, pose.centre.y - 0.032, pose.centre.z);
    const span = Math.hypot(this.size.w, this.size.h) * pose.scale;
    this.stand.scale.set(span / 1.4, 1, span / 1.4);

    this.pxToBoard = (this.life ? 0.0042 : 0.0006) / pose.scale;
    this.viewAngle(pose);
    this.placePanel(pose, dt);

    const drop = this.host.viewpoint();
    this.panel.setTools({ placing: this.placing, life: this.life, wrist: this.wrist, canDrop: !!drop });
    this.point();
    this.panel.refresh();
  }

  private readHead(frame: XRFrame): void {
    const space = this.stage.renderer.xr.getReferenceSpace();
    const pose = space && frame.getViewerPose(space);
    if (!pose) return;
    const { position: p, orientation: q } = pose.transform;
    this.head.set(p.x, p.y, p.z);
    const f = new Vector3(0, 0, -1).applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w));
    const l = Math.hypot(f.x, f.z);
    if (l > 0.2) this.forward = { x: f.x / l, z: f.z / l };
    if (!this.headKnown) {
      this.headKnown = true;
      this.inFront();
    }
  }

  /** Keeps the board the same size in the room when a mission with another map loads. */
  private fit(): void {
    const { w, h } = this.stage.boardSize ?? this.size;
    if (w === this.size.w && h === this.size.h) return;
    this.pose.scale *= Math.max(this.size.w, this.size.h) / Math.max(w, h);
    this.size = { w, h };
    this.squareUp();
  }

  private readHand(h: Hand, dt: number): void {
    const on = h.source !== null && h.ray.visible;
    if (!on) {
      h.fresh = true;
      h.target = null;
      return;
    }
    h.ray.updateMatrixWorld(true);
    const o = new Vector3().setFromMatrixPosition(h.ray.matrixWorld);
    const d = new Vector3(0, 0, -1).transformDirection(h.ray.matrixWorld);
    // Hand tracking jitters, so follow it with a little lag.
    const k = h.fresh || !h.source!.hand ? 1 : 1 - Math.exp(-dt * 16);
    h.origin.lerp(o, k);
    h.dir.lerp(d, k).normalize();
    h.fresh = false;
  }

  private dragBoard(): void {
    const [a, b] = this.held;
    if (!a) return;
    const at = (x: { hand: Hand }): P3 => ({ x: x.hand.origin.x, y: x.hand.origin.y, z: x.hand.origin.z });
    const [na, nb] = [at(a), b && at(b)];
    this.pose = b && nb ? dragTwo(this.pose, [a.at, b.at], [na, nb]) : dragOne(this.pose, a.at, na);
    a.at = na;
    if (b && nb) b.at = nb;
  }

  /** Direction and steepness of the view, for cutting away buildings in front of soldiers. */
  private viewAngle(pose: BoardPose): void {
    const dx = this.head.x - pose.centre.x;
    const dz = this.head.z - pose.centre.z;
    const l = Math.hypot(dx, dz) || 1;
    this.toCamera = turn(dx / l, dz / l, -pose.yaw);
    this.slope = this.life ? Infinity : Math.max(0.35, (this.head.y - pose.centre.y) / l);
    const yaw = Math.atan2(this.toCamera.x, this.toCamera.z) + (this.life ? 50 : 0);
    if (Math.abs(yaw - this.cutYaw) < 0.12) return;
    this.cutYaw = yaw;
    if (this.stage.loaded) this.host.recut();
  }

  // ---------- Street view ----------

  private lifePose: BoardPose = { ...this.pose };

  private blink(mid: () => void): void {
    this.fade.mid ??= mid;
  }

  /** Stands the viewer behind the selected soldier, and moves along once they have moved. */
  private followSoldier(): void {
    const v = this.host.viewpoint();
    if (!v) {
      if (!this.lifeKey) this.life = false;
      return;
    }
    const key = `${v.id}:${v.pos.x},${v.pos.y}`;
    if (v.busy || key === this.lifeKey || this.fade.mid) return;
    const go = () => {
      const spot = this.stage.overShoulder(v.id);
      this.lifePose = lifeSize(this.size.w, this.size.h, spot.stand, spot.facing, this.head, this.forward, TILE_M, EYE_M);
      this.panelSet = false;
    };
    if (this.lifeKey) this.blink(go);
    else go();
    this.lifeKey = key;
  }

  // ---------- Panel and pointing ----------

  private placePanel(pose: BoardPose, dt: number): void {
    const { mesh } = this.panel;
    const left = this.wrist ? this.hands.find((h) => h.source?.handedness === 'left') : undefined;
    if (left) {
      mesh.scale.setScalar(0.4);
      mesh.position.copy(left.origin).add(new Vector3(0, 0.17, 0)).addScaledVector(left.dir, 0.05);
      mesh.lookAt(this.head);
      mesh.updateMatrixWorld(true);
      return;
    }
    // Beyond the board, like a screen at the back of the table, but never too far to read.
    let dx = this.forward.x;
    let dz = this.forward.z;
    let reach = 0.95;
    let y = this.head.y - 0.32;
    if (this.life) {
      // Low and to the right, clear of the soldier's back.
      const r = turn(dx, dz, -0.62);
      [dx, dz, reach, y] = [r.x, r.z, 1.05, this.head.y - 0.42];
    }
    if (!this.life && !this.placing) {
      dx = pose.centre.x - this.head.x;
      dz = pose.centre.z - this.head.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      const far = l + (Math.max(this.size.w, this.size.h) * pose.scale) / 2 + 0.05;
      reach = Math.max(0.75, Math.min(1.35, far));
      // Its lower edge sits just above the far side of the board, as seen from here.
      const sight = this.head.y + (pose.centre.y - this.head.y) * (reach / far);
      y = Math.max(this.head.y - 0.5, Math.min(this.head.y + 0.05, sight + 0.33));
    }
    const want = new Vector3(this.head.x + dx * reach, y, this.head.z + dz * reach);
    // Stays put while you look around it; comes along when you walk away or turn right round.
    const to = this.panelAt.clone().sub(this.head).setY(0).normalize();
    const astray = this.panelAt.distanceTo(want) > 0.3 && (!this.life || to.x * this.forward.x + to.z * this.forward.z < 0.6);
    if (!this.panelSet) this.panelAt.copy(want);
    else if (astray || this.held.length) this.panelAt.lerp(want, 1 - Math.exp(-dt * 4));
    this.panelSet = true;
    mesh.scale.setScalar(1);
    mesh.position.copy(this.panelAt);
    mesh.lookAt(this.head);
    mesh.updateMatrixWorld(true);
  }

  /** Works out what each hand points at, and draws its ray. */
  private point(): void {
    let hot: Hot | null = null;
    let over: Hand | null = null;
    let tile: Vec2 | null = null;
    const carrier = this.wrist ? this.hands.find((h) => h.source?.handedness === 'left') : null;
    for (const h of this.hands) {
      const show = h.source !== null && !h.fresh;
      h.line.visible = h.dot.visible = show;
      h.target = null;
      if (!show) continue;
      const ray = new Ray(h.origin, h.dir);
      const p = h === carrier ? null : this.panel.hit(ray);
      let end: Vector3 | null = null;
      if (p) {
        h.target = { kind: 'panel', hot: p.hot };
        end = p.point;
        if (p.hot && (!over || h === this.active)) {
          hot = p.hot;
          over = h;
        }
      } else if (!this.placing && this.stage.loaded && this.stage.board.visible) {
        const tip = this.touching(h);
        const hit = this.stage.pickRay(tip ?? ray, this.life ? 0 : 0.014);
        if (hit) {
          h.target = { kind: 'board', unit: hit.unit, tile: hit.tile };
          end = hit.point;
          if (hit.tile && (!tile || h === this.active)) tile = hit.tile;
        }
      }
      const len = end ? h.origin.distanceTo(end) : 0.6;
      h.line.position.copy(h.origin);
      h.line.lookAt(h.origin.clone().add(h.dir));
      h.line.scale.set(1, 1, len);
      h.line.material.opacity = h === this.active || end ? 0.6 : 0.2;
      h.dot.visible = !!end;
      if (end) h.dot.position.copy(end);
    }
    if (this.panel.setHover(hot)) this.buzz(over, 0.15, 12);
    this.host.hover(tile);
  }

  /** A bare hand right over the board points straight down from its fingertip. */
  private touching(h: Hand): Ray | null {
    if (!h.source?.hand || this.life) return null;
    const tip = (this.stage.renderer.xr.getHand(this.hands.indexOf(h)) as unknown as { joints: Record<string, Group | undefined> }).joints['index-finger-tip'];
    if (!tip?.visible) return null;
    const p = tip.position.clone();
    const { centre: c, yaw, scale } = this.pose;
    const q = turn(p.x - c.x, p.z - c.z, -yaw);
    const inside = Math.abs(q.x) < (this.size.w * scale) / 2 && Math.abs(q.z) < (this.size.h * scale) / 2;
    const above = p.y - c.y;
    return inside && above > -0.03 && above < 0.1 ? new Ray(p.setY(c.y + 0.12), new Vector3(0, -1, 0)) : null;
  }
}

/** Dusk overhead, dark ground below. */
function skyGeometry(): SphereGeometry {
  const g = new SphereGeometry(140, 24, 24);
  const pos = g.getAttribute('position');
  const stops: [number, number][] = [[-1, 0x0c1114], [-0.02, 0x1a2124], [0.02, 0xc07a4c], [0.16, 0x7d5047], [0.4, 0x27434d], [1, 0x0f1b24]];
  const out: number[] = [];
  const a = new Color();
  const b = new Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 140;
    const k = Math.max(1, stops.findIndex(([s]) => s >= y));
    const [s0, c0] = stops[k - 1]!;
    const [s1, c1] = stops[k]!;
    a.setHex(c0).lerp(b.setHex(c1), Math.max(0, Math.min(1, (y - s0) / (s1 - s0))));
    out.push(a.r, a.g, a.b);
  }
  g.setAttribute('color', new Float32BufferAttribute(out, 3));
  return g;
}
