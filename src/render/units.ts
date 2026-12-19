// Low-poly soldiers and Hollow. Models face +z and stand on y = 0.
import {
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  RingGeometry,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
} from 'three';
import type { BufferGeometry } from 'three';
import type { Faction, Unit, UnitArchetype } from '../core';
import { GeoBuilder } from './geo';

interface Model {
  body: BufferGeometry;
  leg: BufferGeometry;
  hip: number;
  stance: number;
  height: number;
}

const CLOTH: Record<string, number> = { rifle: 0x4d5d46, scout: 0x8a6a3f, heavy: 0x4a5563, medic: 0x77705f };

function soldier(kind: UnitArchetype): Model {
  const b = new GeoBuilder();
  const cloth = CLOTH[kind]!;
  const skin = 0xc08d6c;
  const gun = 0x24282b;
  const bulk = kind === 'heavy' ? 1.2 : kind === 'scout' ? 0.92 : 1;
  b.box(0, 0.42, 0, 0.34 * bulk, 0.4, 0.22 * bulk, cloth, { top: [1.15, 1] })
    .box(0, 0.5, 0.1 * bulk, 0.28 * bulk, 0.24, 0.08, 0x31393a) // vest
    .box(0, 0.82, 0, 0.1, 0.06, 0.1, skin)
    .box(0, 0.87, 0.01, 0.19, 0.2, 0.2, skin)
    .box(-0.17 * bulk, 0.56, 0.12, 0.1, 0.1, 0.3, cloth)
    .box(0.17 * bulk, 0.56, 0.12, 0.1, 0.1, 0.3, cloth);
  if (kind === 'rifle') {
    b.box(0, 1.0, 0, 0.25, 0.12, 0.27, 0x39443a, { top: 0.75 }).box(0.08, 0.6, 0.34, 0.06, 0.09, 0.62, gun);
  } else if (kind === 'scout') {
    b.box(0, 0.94, -0.03, 0.24, 0.17, 0.24, 0xa5452f, { top: 0.7 }).box(0.08, 0.6, 0.3, 0.08, 0.08, 0.46, 0x5b3d27);
  } else if (kind === 'heavy') {
    b.box(0, 0.98, 0, 0.27, 0.15, 0.28, 0x2f3740, { top: 0.85 })
      .box(0.08, 0.56, 0.36, 0.1, 0.13, 0.72, gun)
      .box(0.08, 0.44, 0.3, 0.14, 0.14, 0.16, 0x6b6338)
      .box(0, 0.5, -0.2, 0.3, 0.32, 0.16, 0x39424c);
  } else {
    b.box(0, 1.03, 0, 0.23, 0.08, 0.25, 0x7a2f2a, { top: 0.8 })
      .box(0.08, 0.6, 0.26, 0.06, 0.1, 0.36, gun)
      .box(0, 0.48, -0.19, 0.32, 0.34, 0.16, 0xe6e0d0)
      .box(0, 0.61, -0.275, 0.2, 0.06, 0.02, 0xb23b2e)
      .box(0, 0.54, -0.275, 0.06, 0.2, 0.02, 0xb23b2e);
  }
  const leg = new GeoBuilder().box(0, -0.44, 0, 0.13, 0.44, 0.15, 0x33382f, { top: 1.1 }).build();
  return { body: b.build(), leg, hip: 0.44, stance: 0.09 * bulk, height: 1.2 };
}

const BONE = 0xd6ccb0;
const BONE_DARK = 0x9c927a;
const IRON = 0x8b9290;
const IRON_DARK = 0x5f6664;
const BRONZE = 0xa8803f;
const RED = 0x9c2f27;
const RED_DARK = 0x6b231f;
const WOOD = 0x6d4d30;
const GLOW = 0x7dffd2;

/** The Hollow: the legionary dead of Verulamium, still in their kit. */
function hollow(kind: UnitArchetype): Model {
  const b = new GeoBuilder();

  const skull = (y: number, z = 0) => {
    b.box(0, y - 0.08, z, 0.07, 0.1, 0.07, BONE_DARK)
      .box(0, y + 0.05, z, 0.19, 0.15, 0.2, BONE, { top: 0.88 })
      .box(0, y, z + 0.03, 0.12, 0.07, 0.13, BONE_DARK)
      .box(-0.048, y + 0.085, z + 0.095, 0.052, 0.05, 0.02, GLOW)
      .box(0.048, y + 0.085, z + 0.095, 0.052, 0.05, 0.02, GLOW);
  };
  /** Bowl, brow band, cheek guards and the flared neck guard of a legionary helmet. */
  const helmet = (y: number, z = 0) => {
    b.box(0, y + 0.19, z - 0.02, 0.25, 0.12, 0.25, IRON, { top: 0.6 })
      .box(0, y + 0.165, z - 0.03, 0.27, 0.035, 0.25, BRONZE)
      .box(-0.115, y + 0.01, z + 0.01, 0.03, 0.17, 0.1, IRON_DARK)
      .box(0.115, y + 0.01, z + 0.01, 0.03, 0.17, 0.1, IRON_DARK)
      .box(0, y + 0.02, z - 0.16, 0.27, 0.03, 0.13, IRON);
  };
  /** Banded plate armour over a red tunic, with a studded leather apron. */
  const armour = (hip: number, w: number, h: number, d: number) => {
    b.box(0, hip - 0.16, 0, w * 1.12, 0.22, d * 1.2, RED, { top: 0.86 })
      .box(0, hip + 0.04, 0, w * 0.96, 0.06, d * 1.1, WOOD)
      .box(0, hip - 0.15, d * 0.58, 0.1, 0.2, 0.03, BRONZE);
    const bands = 4;
    for (let k = 0; k < bands; k++) {
      b.box(0, hip + 0.1 + (k * (h - 0.1)) / bands, 0, w * (1 + k * 0.05), (h - 0.1) / bands, d * (1.02 + k * 0.03), k % 2 ? IRON : IRON_DARK);
    }
    for (const side of [-1, 1]) {
      b.box(side * (w * 0.6), hip + h - 0.09, 0, w * 0.36, 0.06, d * 1.15, IRON, { top: 0.8 }).box(
        side * (w * 0.66), hip + h - 0.16, 0, w * 0.3, 0.08, d * 1.05, IRON_DARK);
    }
  };
  /** Curved rectangular shield, centred on (x, z) and facing +z. */
  const scutum = (x: number, y: number, z: number, w: number, h: number) => {
    for (const k of [-1, 0, 1]) {
      const cx = x + k * w * 0.32;
      const cz = z - Math.abs(k) * 0.045;
      const yaw = k * 0.4;
      b.box(cx, y, cz, w * 0.36, h, 0.04, k ? RED_DARK : RED, { yaw })
        .box(cx, y, cz, w * 0.37, 0.035, 0.055, BRONZE, { yaw })
        .box(cx, y + h - 0.035, cz, w * 0.37, 0.035, 0.055, BRONZE, { yaw });
    }
    b.box(x, y + h * 0.4, z + 0.02, 0.13, h * 0.2, 0.07, BRONZE, { top: 0.8 })
      .box(x, y + h * 0.66, z + 0.015, 0.035, h * 0.22, 0.025, BRONZE)
      .box(x, y + h * 0.12, z + 0.015, 0.035, h * 0.22, 0.025, BRONZE);
  };
  const leg = (hip: number, w: number) =>
    new GeoBuilder()
      .box(0, -hip + 0.04, 0, w * 0.62, hip - 0.04, w * 0.7, BONE)
      .box(0, -hip + 0.1, w * 0.3, w * 0.85, hip * 0.36, w * 0.3, BRONZE, { top: 1.1 }) // greave
      .box(0, -hip, 0.03, w, 0.06, w * 1.9, WOOD)
      .build();

  if (kind === 'drudge') {
    // Bare-skulled, ribs showing through a rotted tunic, shortsword up and lurching forward.
    b.box(0, 0.3, 0, 0.32, 0.24, 0.23, RED_DARK, { top: 0.82 })
      .box(0, 0.5, 0, 0.28, 0.05, 0.2, WOOD)
      .box(0, 0.52, 0, 0.07, 0.36, 0.07, BONE_DARK, { pitch: 0.28 });
    for (let k = 0; k < 4; k++) b.box(0, 0.57 + k * 0.075, 0.04 + k * 0.02, 0.24 + k * 0.025, 0.04, 0.17, BONE);
    b.box(0.07, 0.56, 0.06, 0.15, 0.3, 0.21, RED_DARK, { top: 0.8, pitch: 0.25 }) // rag over one shoulder
      .box(0, 0.86, 0.11, 0.4, 0.06, 0.13, BONE_DARK);
    skull(0.96, 0.15);
    b.box(0.2, 0.52, 0.15, 0.065, 0.36, 0.065, BONE) // trailing arm
      .box(0.2, 0.48, 0.27, 0.06, 0.06, 0.26, BONE)
      .box(-0.21, 0.84, 0.2, 0.07, 0.07, 0.28, BONE)
      .box(-0.21, 0.85, 0.33, 0.065, 0.24, 0.065, BONE)
      .box(-0.21, 1.08, 0.33, 0.16, 0.035, 0.07, BRONZE)
      .box(-0.21, 1.11, 0.33, 0.085, 0.4, 0.028, 0xb9beb9, { top: [0.45, 1], pitch: 0.45 });
    return { body: b.build(), leg: leg(0.42, 0.12), hip: 0.42, stance: 0.09, height: 1.3 };
  }

  if (kind === 'lanceman') {
    armour(0.5, 0.32, 0.42, 0.21);
    skull(1.0);
    helmet(1.0);
    b.box(0, 1.28, -0.02, 0.05, 0.14, 0.34, RED, { top: [1, 0.75] }) // crest, front to back
      .box(0.24, 0.6, 0.08, 0.07, 0.28, 0.07, BONE)
      .box(-0.26, 0.86, -0.02, 0.07, 0.3, 0.07, BONE) // throwing arm, cocked back
      .box(-0.26, 1.14, 0.02, 0.09, 0.08, 0.09, BONE_DARK)
      .box(-0.26, 1.15, -0.2, 0.045, 0.045, 0.75, WOOD)
      .box(-0.26, 1.14, 0.16, 0.07, 0.07, 0.1, WOOD)
      .box(-0.26, 1.16, 0.44, 0.025, 0.025, 0.5, IRON_DARK)
      .box(-0.26, 1.145, 0.72, 0.06, 0.06, 0.12, 0xb9beb9);
    for (const dx of [0.02, 0.1]) {
      b.box(dx, 0.46, -0.2, 0.04, 0.72, 0.04, WOOD, { pitch: -0.16 }).box(dx, 1.16, -0.31, 0.025, 0.3, 0.025, IRON_DARK); // spares
    }
    b.box(0.06, 0.72, -0.17, 0.2, 0.05, 0.12, WOOD);
    return { body: b.build(), leg: leg(0.5, 0.125), hip: 0.5, stance: 0.09, height: 1.45 };
  }

  // Warden: an armoured centurion behind a tower shield, levelling a siege crossbow.
  armour(0.52, 0.44, 0.5, 0.3);
  b.box(0, 0.36, -0.2, 0.5, 0.68, 0.05, RED_DARK, { top: [0.8, 1] }); // cloak
  for (const dx of [-0.09, 0.09]) b.box(dx, 0.8, 0.18, 0.09, 0.09, 0.03, BRONZE); // medals
  skull(1.12);
  helmet(1.12);
  b.box(0, 1.4, -0.01, 0.46, 0.17, 0.06, RED, { top: [0.6, 1] }); // centurion's sideways crest
  scutum(0.38, 0.12, 0.26, 0.46, 0.92);
  b.box(-0.3, 0.68, 0.14, 0.1, 0.1, 0.34, BONE)
    .box(-0.22, 0.74, 0.3, 0.1, 0.09, 0.72, WOOD) // stock
    .box(-0.22, 0.79, 0.62, 0.62, 0.055, 0.06, BRONZE) // bow
    .box(-0.5, 0.79, 0.56, 0.05, 0.05, 0.14, IRON_DARK, { yaw: 0.5 })
    .box(0.06, 0.79, 0.56, 0.05, 0.05, 0.14, IRON_DARK, { yaw: -0.5 })
    .box(-0.22, 0.83, 0.48, 0.03, 0.03, 0.5, 0xe8ddc0)
    .box(-0.22, 0.82, 0.74, 0.06, 0.05, 0.1, GLOW, { top: 0.6 });
  return { body: b.build(), leg: leg(0.52, 0.17), hip: 0.52, stance: 0.13, height: 1.6 };
}

const models = new Map<UnitArchetype, Model>();
function modelFor(kind: UnitArchetype): Model {
  let m = models.get(kind);
  if (!m) {
    m = kind === 'drudge' || kind === 'lanceman' || kind === 'warden' ? hollow(kind) : soldier(kind);
    models.set(kind, m);
  }
  return m;
}

let shadowMat: MeshBasicMaterial | null = null;
const shadowGeo = new PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2);
function blobShadow(): MeshBasicMaterial {
  if (shadowMat) return shadowMat;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,.55)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  shadowMat = new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false });
  return shadowMat;
}

const ringGeo = new RingGeometry(0.36, 0.43, 24).rotateX(-Math.PI / 2);
const ringMat: Record<Faction, MeshBasicMaterial> = {
  player: new MeshBasicMaterial({ color: 0x7cc0ff, transparent: true, opacity: 0.9, depthWrite: false }),
  hollow: new MeshBasicMaterial({ color: 0xe0583f, transparent: true, opacity: 0.9, depthWrite: false }),
};
const selectGeo = new RingGeometry(0.46, 0.56, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2);
const selectMat = new MeshBasicMaterial({ color: 0xfff1c9, transparent: true, depthWrite: false });

/** Slightly larger than life, so soldiers read on a phone. */
const SCALE = 1.22;
const LABEL_W = 160;
const LABEL_H = 64;

const STATUS_TAG: Record<string, string> = {
  overwatch: 'WATCH',
  hunkered: 'HUNKER',
  steady: 'STEADY',
  snapshot: 'SNAP',
  suppressed: 'PINNED',
  suppressing: 'PINNING',
};

export class UnitView {
  readonly group = new Group();
  private rig = new Group();
  private material = new MeshLambertMaterial({ vertexColors: true, transparent: true });
  private legs: [Mesh, Mesh];
  private ring: Mesh;
  private select: Mesh;
  private label: Sprite;
  private canvas = document.createElement('canvas');
  private tex: CanvasTexture;
  private labelKey = '';
  readonly height: number;
  readonly faction: Faction;
  walking = false;
  /** 0 standing, 1 lying on the ground. */
  fallen = 0;
  private phase = Math.random() * 6;

  constructor(readonly id: string, u: Unit) {
    const m = modelFor(u.archetype);
    this.faction = u.faction;
    this.height = m.height * SCALE;
    this.rig.scale.setScalar(SCALE);
    const leg = (side: number) => {
      const l = new Mesh(m.leg, this.material);
      l.position.set(side * m.stance, m.hip, 0);
      return l;
    };
    this.legs = [leg(-1), leg(1)];
    this.rig.add(new Mesh(m.body, this.material), ...this.legs);
    this.rig.rotation.order = 'YXZ';
    this.ring = new Mesh(ringGeo, ringMat[u.faction]);
    this.ring.position.y = 0.03;
    this.select = new Mesh(selectGeo, selectMat);
    this.select.position.y = 0.04;
    this.select.visible = false;
    const shadow = new Mesh(shadowGeo, blobShadow());
    shadow.position.y = 0.02;
    this.canvas.width = LABEL_W;
    this.canvas.height = LABEL_H;
    this.tex = new CanvasTexture(this.canvas);
    this.tex.colorSpace = SRGBColorSpace;
    this.label = new Sprite(new SpriteMaterial({ map: this.tex, depthTest: false, transparent: true }));
    this.label.center.set(0.5, 0);
    this.label.position.y = this.height + 0.1;
    this.label.renderOrder = 20;
    this.group.add(this.rig, shadow, this.ring, this.select, this.label);
  }

  face(dx: number, dz: number): void {
    if (dx || dz) this.rig.rotation.y = Math.atan2(dx, dz);
  }

  /** Direction the model faces, on the board. */
  get facing(): { x: number; z: number } {
    const a = this.rig.rotation.y;
    return { x: Math.sin(a), z: Math.cos(a) };
  }

  set selected(v: boolean) {
    this.select.visible = v;
  }

  /** 0–1 white-hot flash when hit. */
  flash(v: number): void {
    this.material.emissive.setRGB(v, v * 0.55, v * 0.4);
  }

  fade(v: number): void {
    this.material.opacity = v;
    this.label.material.opacity = v;
  }

  /** Pushes the model forwards (lunges) or back (recoil). */
  lunge(v: number): void {
    const a = this.rig.rotation.y;
    this.rig.position.x = Math.sin(a) * v;
    this.rig.position.z = Math.cos(a) * v;
  }

  /** HP pips, status tag and (while targeting) the hit chance. */
  setLabel(u: Unit, hit: number | null, targeted: boolean): void {
    const tag =
      u.life === 'downed'
        ? u.bleedOut === null
          ? 'STABLE'
          : `DOWN ${u.bleedOut}`
        : u.statuses.map((s) => STATUS_TAG[s.kind]).join(' ');
    const key = [u.hp, tag, hit, targeted, u.life].join('|');
    if (key === this.labelKey) return;
    this.labelKey = key;
    const g = this.canvas.getContext('2d')!;
    g.clearRect(0, 0, LABEL_W, LABEL_H);
    g.textAlign = 'center';
    g.lineJoin = 'round';
    const text = (s: string, y: number, size: number, color: string) => {
      g.font = `700 ${size}px system-ui, sans-serif`;
      g.lineWidth = 6;
      g.strokeStyle = 'rgba(12,15,17,.9)';
      g.strokeText(s, LABEL_W / 2, y, LABEL_W - 8);
      g.fillStyle = color;
      g.fillText(s, LABEL_W / 2, y, LABEL_W - 8);
    };
    if (hit !== null) text(`${hit}%`, 40, targeted ? 42 : 30, targeted ? '#ffd46b' : '#ece6d8');
    else if (tag) text(tag, 38, 22, u.life === 'downed' ? '#ff8f75' : '#ffd46b');
    if (u.life === 'ok') {
      const gap = 2;
      const w = Math.min(12, (LABEL_W - 8) / u.maxHp - gap);
      const x0 = (LABEL_W - u.maxHp * (w + gap)) / 2;
      g.fillStyle = 'rgba(12,15,17,.85)';
      g.fillRect(x0 - 3, 46, u.maxHp * (w + gap) + 4, 16);
      for (let k = 0; k < u.maxHp; k++) {
        g.fillStyle = k < u.hp ? (u.faction === 'player' ? '#8fc9ff' : '#f0745a') : '#3a4147';
        g.fillRect(x0 + k * (w + gap), 49, w, 10);
      }
    }
    this.tex.needsUpdate = true;
  }

  update(time: number, dt: number, labelScale: number): void {
    const beat = Math.sin(time * 16 + this.phase);
    const swing = this.walking ? beat * 0.7 : 0;
    this.legs[0].rotation.x = swing;
    this.legs[1].rotation.x = -swing;
    if (this.walking) this.rig.position.y = Math.abs(beat) * 0.05;
    else if (this.fallen) this.rig.position.y = this.fallen * 0.14;
    else this.rig.position.y = Math.sin(time * 2 + this.phase) * 0.008;
    this.rig.rotation.x = (-this.fallen * Math.PI) / 2;
    if (this.select.visible) this.select.rotation.y += dt * 0.9;
    this.ring.visible = !this.fallen;
    this.label.scale.set(labelScale, (labelScale * LABEL_H) / LABEL_W, 1);
  }

  dispose(): void {
    this.material.dispose();
    this.tex.dispose();
    this.label.material.dispose();
  }
}
