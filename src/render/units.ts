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

function hollow(kind: UnitArchetype): Model {
  const b = new GeoBuilder();
  const bone = 0xcfc8b4;
  const bone2 = 0xa9a28d;
  const glow = 0x6fe0bd;
  const dark = 0x3d4340;
  if (kind === 'drudge') {
    b.box(0, 0.36, -0.06, 0.34, 0.4, 0.24, bone2, { pitch: 0.5, top: [1.25, 1.1] })
      .box(0, 0.64, 0.2, 0.2, 0.18, 0.24, bone, { top: 0.75 })
      .box(0, 0.7, 0.325, 0.14, 0.04, 0.02, glow)
      .box(-0.26, 0.2, 0.22, 0.1, 0.42, 0.1, bone, { top: 0.8 })
      .box(0.26, 0.2, 0.22, 0.1, 0.42, 0.1, bone, { top: 0.8 })
      .box(-0.26, 0.16, 0.4, 0.14, 0.05, 0.34, dark, { top: 0.5 })
      .box(0.26, 0.16, 0.4, 0.14, 0.05, 0.34, dark, { top: 0.5 });
    const leg = new GeoBuilder().box(0, -0.38, 0, 0.12, 0.38, 0.14, dark).build();
    return { body: b.build(), leg, hip: 0.38, stance: 0.11, height: 0.95 };
  }
  if (kind === 'lanceman') {
    b.box(0, 0.5, 0, 0.3, 0.44, 0.2, bone, { top: [1.3, 1.1] })
      .box(0, 0.52, 0.1, 0.12, 0.3, 0.06, dark)
      .box(0, 1.0, 0, 0.19, 0.25, 0.21, bone, { top: 0.7 })
      .box(0, 1.1, 0.1, 0.12, 0.035, 0.03, glow)
      .box(0, 1.22, -0.03, 0.04, 0.16, 0.26, bone2, { top: [1, 0.5] })
      .box(-0.21, 0.82, 0, 0.18, 0.13, 0.24, bone2, { top: 0.7 })
      .box(0.21, 0.82, 0, 0.18, 0.13, 0.24, bone2, { top: 0.7 })
      .box(0.2, 0.66, 0.3, 0.05, 0.06, 1.0, 0x6d6a5a)
      .box(0.2, 0.64, 0.84, 0.1, 0.1, 0.14, glow, { top: 0.6 });
    const leg = new GeoBuilder().box(0, -0.52, 0, 0.11, 0.52, 0.14, bone2, { top: 1.2 }).build();
    return { body: b.build(), leg, hip: 0.52, stance: 0.09, height: 1.4 };
  }
  b.box(0, 0.5, 0, 0.5, 0.56, 0.36, bone, { top: [1.3, 1.1] })
    .box(0, 0.6, 0.2, 0.26, 0.34, 0.06, dark)
    .box(0, 0.7, 0.235, 0.1, 0.14, 0.02, glow)
    .box(0, 1.08, 0.04, 0.26, 0.24, 0.26, bone2, { top: 0.8 })
    .box(0, 1.17, 0.165, 0.18, 0.045, 0.03, glow)
    .box(-0.4, 0.88, 0, 0.3, 0.26, 0.42, bone2, { top: 0.65 })
    .box(0.4, 0.88, 0, 0.3, 0.26, 0.42, bone2, { top: 0.65 })
    .box(-0.42, 0.4, 0.04, 0.16, 0.48, 0.18, bone)
    .box(0.42, 0.56, 0.24, 0.24, 0.24, 0.74, dark)
    .box(0.42, 0.6, 0.61, 0.16, 0.16, 0.04, glow);
  const leg = new GeoBuilder().box(0, -0.5, 0, 0.2, 0.5, 0.24, bone2, { top: 1.1 }).build();
  return { body: b.build(), leg, hip: 0.5, stance: 0.15, height: 1.45 };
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
  walking = false;
  /** 0 standing, 1 lying on the ground. */
  fallen = 0;
  private phase = Math.random() * 6;

  constructor(readonly id: string, u: Unit) {
    const m = modelFor(u.archetype);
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
    this.rig.rotation.y = u.faction === 'player' ? Math.PI : 0;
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
