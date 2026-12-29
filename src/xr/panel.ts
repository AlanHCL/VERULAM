// The interface in the headset: one floating panel, drawn on a canvas. It shows the same
// HudModel and Dialog as the DOM version and sends back the same actions.
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import type { Ray } from 'three';
import { Matrix4, Vector3 } from 'three';
import type { Dialog, HudMirror, HudModel } from '../ui/hud';
import { ICONS } from '../ui/icons';
import { CITY_H, CITY_LAYERS, CITY_W } from '../ui/cityMap';
import type { MapNode } from '../ui/cityMap';
import type { IconName } from '../ui/icons';

const W = 1024;
const H = 720;
const M = 24;
/** Width in metres at full size. */
export const PANEL_W = 0.78;

const C = {
  bg: '#161d21',
  box: '#232d33',
  hover: '#35434b',
  line: '#4d5a62',
  chalk: '#ece6d8',
  muted: '#b4bbbb',
  brick: '#b9523a',
  lamp: '#ffd46b',
  ink: '#15191b',
  sky: '#8fc9ff',
  red: '#ff8f75',
};
const SERIF = '"Palatino Linotype", Palatino, "Noto Serif", Georgia, serif';
const SANS = 'system-ui, Roboto, sans-serif';

export interface Hot {
  x: number;
  y: number;
  w: number;
  h: number;
  act: string;
  arg: string;
  /** Shown but can't be pressed. */
  off?: boolean;
}

/** Buttons that only exist in the headset. */
export interface PanelTools {
  placing: boolean;
  life: boolean;
  wrist: boolean;
  /** There is a soldier to stand behind. */
  canDrop: boolean;
}

const sameHot = (a: Hot | null, b: Hot | null) => a === b || (!!a && !!b && a.act === b.act && a.arg === b.arg);

export class Panel implements HudMirror {
  readonly mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  /** What can be pressed right now. */
  hot: Hot[] = [];
  private canvas = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private tex: CanvasTexture;
  private model: HudModel | null = null;
  private dlg: Dialog | null = null;
  private tools: PanelTools = { placing: false, life: false, wrist: false, canDrop: false };
  private banner = '';
  private bannerTimer = 0;
  private hover: Hot | null = null;
  private dirty = true;
  private icons = new Map<string, HTMLImageElement>();

  constructor() {
    this.canvas.width = W;
    this.canvas.height = H;
    this.g = this.canvas.getContext('2d')!;
    this.tex = new CanvasTexture(this.canvas);
    this.tex.colorSpace = SRGBColorSpace;
    this.tex.minFilter = LinearMipmapLinearFilter;
    this.tex.magFilter = LinearFilter;
    this.tex.anisotropy = 4;
    this.mesh = new Mesh(
      new PlaneGeometry(PANEL_W, (PANEL_W * H) / W),
      // Drawn over the board's labels, so it can always be read.
      new MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }),
    );
    this.mesh.renderOrder = 50;
    this.mesh.frustumCulled = false;
  }

  render(m: HudModel): void {
    this.model = m;
    this.dirty = true;
  }

  dialog(d: Dialog | null): void {
    this.dlg = d;
    this.dirty = true;
  }

  announce(text: string): void {
    this.banner = text;
    this.dirty = true;
    clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => {
      this.banner = '';
      this.dirty = true;
    }, 2200);
  }

  setTools(t: PanelTools): void {
    if (JSON.stringify(t) === JSON.stringify(this.tools)) return;
    this.tools = t;
    this.dirty = true;
  }

  /** Returns true if the highlighted button changed to a new one. */
  setHover(h: Hot | null): boolean {
    if (sameHot(h, this.hover)) return false;
    this.hover = h;
    this.dirty = true;
    return h !== null;
  }

  /** Where a ray in room space meets the panel. */
  hit(ray: Ray): { distance: number; point: Vector3; hot: Hot | null } | null {
    const local = ray.clone().applyMatrix4(new Matrix4().copy(this.mesh.matrixWorld).invert());
    if (local.direction.z >= 0) return null; // from behind
    const t = -local.origin.z / local.direction.z;
    if (t <= 0) return null;
    const p = local.at(t, new Vector3());
    const { width, height } = this.mesh.geometry.parameters;
    const x = (p.x / width + 0.5) * W;
    const y = (0.5 - p.y / height) * H;
    if (x < 0 || y < 0 || x > W || y > H) return null;
    const hot = this.hot.find((b) => !b.off && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) ?? null;
    const point = p.applyMatrix4(this.mesh.matrixWorld);
    return { distance: point.distanceTo(ray.origin), point, hot };
  }

  dispose(): void {
    clearTimeout(this.bannerTimer);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.tex.dispose();
  }

  // ---------- Drawing ----------

  /** Redraws if anything changed. Call once a frame. */
  refresh(): void {
    if (!this.dirty) return;
    this.dirty = false;
    this.hot = [];
    const { g } = this;
    g.clearRect(0, 0, W, H);
    g.globalAlpha = 0.95;
    this.box(0, 0, W, H, C.bg, C.line, 22);
    g.globalAlpha = 1;
    if (this.tools.placing) this.drawPlacing();
    else if (this.dlg) this.drawDialog(this.dlg);
    else if (this.model) this.drawHud(this.model);
    this.drawTools();
    this.tex.needsUpdate = true;
  }

  private box(x: number, y: number, w: number, h: number, fill: string, stroke?: string, r = 10): void {
    const { g } = this;
    g.beginPath();
    g.roundRect(x + 2, y + 2, w - 4, h - 4, r);
    g.fillStyle = fill;
    g.fill();
    if (stroke) {
      g.lineWidth = 3;
      g.strokeStyle = stroke;
      g.stroke();
    }
  }

  private text(s: string, x: number, y: number, size: number, color: string, o: { font?: string; align?: CanvasTextAlign; max?: number; weight?: number } = {}): void {
    const { g } = this;
    g.font = `${o.weight ?? 600} ${size}px ${o.font ?? SANS}`;
    g.textAlign = o.align ?? 'left';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(s, x, y, o.max);
  }

  /** Wrapped text. Returns the y below the last line. */
  private para(s: string, x: number, y: number, w: number, size: number, color: string, font = SANS, draw = true): number {
    const { g } = this;
    g.font = `500 ${size}px ${font}`;
    let line = '';
    const step = size * 1.32;
    for (const word of s.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && g.measureText(next).width > w) {
        if (draw) this.text(line, x, y + step / 2, size, color, { font, weight: 500 });
        y += step;
        line = word;
      } else line = next;
    }
    if (draw) this.text(line, x, y + step / 2, size, color, { font, weight: 500 });
    return y + step;
  }

  private button(b: Hot, label: string, o: { fill?: string; color?: string; size?: number; icon?: IconName; badge?: string; on?: boolean } = {}): void {
    this.hot.push(b);
    const over = !b.off && sameHot(b, this.hover);
    const { g } = this;
    g.globalAlpha = b.off ? 0.4 : 1;
    this.box(b.x, b.y, b.w, b.h, o.fill ?? (over ? C.hover : C.box), over ? C.chalk : o.on ? C.lamp : C.line);
    const color = o.color ?? C.chalk;
    const size = o.size ?? 28;
    const mid = b.x + b.w / 2;
    if (o.icon) {
      const img = this.icon(o.icon, color);
      if (img) g.drawImage(img, mid - 26, b.y + 12, 52, 52);
      this.text(label, mid, b.y + b.h - 24, 24, color, { align: 'center', max: b.w - 10 });
    } else this.text(label, mid, b.y + b.h / 2 + 2, size, color, { align: 'center', max: b.w - 16, weight: 700 });
    if (o.badge) this.text(o.badge, b.x + b.w - 12, b.y + 22, 24, color, { align: 'right' });
    g.globalAlpha = 1;
  }

  private icon(name: IconName, color: string): HTMLImageElement | null {
    const key = `${name}${color}`;
    let img = this.icons.get(key);
    if (!img) {
      img = new Image();
      img.onload = () => (this.dirty = true);
      const svg = ICONS[name].replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" ').replaceAll('currentColor', color);
      img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      this.icons.set(key, img);
    }
    return img.complete && img.naturalWidth ? img : null;
  }

  private drawPlacing(): void {
    this.text('Place the board', M + 8, 84, 60, C.chalk, { font: SERIF, weight: 700 });
    const y = this.para('Point at a table, or any clear surface, then pull the trigger. With bare hands, pinch finger and thumb.', M + 8, 140, W - 2 * M - 16, 36, C.chalk);
    this.para('Afterwards you can grab the board to move it: hold both grips, or pinch with both hands, to turn it and change its size.', M + 8, y + 28, W - 2 * M - 16, 32, C.muted);
  }

  private drawDialog(d: Dialog): void {
    if (d.map) {
      this.drawMap(d, d.map);
      return;
    }
    const w = W - 2 * M - 16;
    const list = d.buttons.filter((b) => b.act !== 'table' && b.act !== 'install');
    const foot = d.foot ? 34 : 0;
    // One or two main buttons get a row each; any more share rows.
    const main = list.filter((b) => b.primary);
    const wide = main.length > 2 ? [] : main;
    const rest = list.filter((b) => !wide.includes(b));
    const rows = wide.length + Math.ceil(rest.length / 2);
    const bh = rows > 2 ? 64 : 80;
    const gap = 12;
    let by = H - 108 - foot - rows * (bh + gap);

    this.text(d.title, M + 8, 70, d.hero ? 72 : 56, C.chalk, { font: SERIF, weight: 700, max: w });
    const y = this.para(d.lead, M + 8, 116, w, 32, C.chalk, SERIF) + 10;
    if (d.body) {
      const doc = new DOMParser().parseFromString(d.body.replaceAll('<br>', ' '), 'text/html');
      const parts = [...doc.querySelectorAll('li, p')].map((el) => ({ text: el.textContent!.trim(), bullet: el.tagName === 'LI' }));
      const lay = (size: number, draw: boolean) =>
        parts.reduce((at, { text, bullet }) => {
          if (bullet && draw) this.text('•', M + 12, at + size * 0.66, size, C.muted);
          return this.para(text, M + (bullet ? 36 : 8), at, w - (bullet ? 28 : 0), size, C.muted, SANS, draw) + 5;
        }, y);
      let size = 27;
      while (size > 19 && lay(size, false) > by) size--;
      lay(size, true);
    }
    for (const b of wide) {
      this.button({ x: M, y: by, w: W - 2 * M, h: bh, act: b.act, arg: b.arg ?? '' }, b.label, { fill: C.lamp, color: C.ink, size: 34 });
      by += bh + gap;
    }
    const bw = (W - 2 * M - gap) / 2;
    rest.forEach((b, k) => {
      const alone = k === rest.length - 1 && k % 2 === 0;
      this.button(
        { x: M + (k % 2) * (bw + gap), y: by + Math.floor(k / 2) * (bh + gap), w: alone ? W - 2 * M : bw, h: bh, act: b.act, arg: b.arg ?? '' },
        b.label,
        { size: 30, ...(b.primary ? { fill: C.lamp, color: C.ink } : {}) },
      );
    });
    if (d.foot) this.text(d.foot, M + 8, H - 122, 24, C.muted, { max: w });
  }

  /** The city map on the left, with its buttons beside it. */
  private drawMap(d: Dialog, nodes: MapNode[]): void {
    const { g } = this;
    this.text(d.title, M + 8, 48, 46, C.chalk, { font: SERIF, weight: 700 });
    const [mx, my] = [M, 84];
    const k = Math.min(700 / CITY_W, 500 / CITY_H); // clear of the buttons along the bottom
    const mw = CITY_W * k;
    const mh = CITY_H * k;
    g.save();
    g.beginPath();
    g.rect(mx, my, mw, mh);
    g.clip();
    g.fillStyle = '#1a2226';
    g.fillRect(mx, my, mw, mh);
    g.translate(mx, my);
    g.scale(k, k);
    g.lineJoin = g.lineCap = 'round';
    for (const l of CITY_LAYERS) {
      const p = new Path2D(l.d);
      if (l.fill) {
        g.fillStyle = l.fill;
        g.fill(p);
      } else {
        g.strokeStyle = l.stroke!;
        g.lineWidth = l.width!;
        g.stroke(p);
      }
    }
    g.restore();
    const size = 74;
    for (const n of nodes) {
      const cx = mx + n.x * mw + n.nudge[0] * size;
      const cy = my + n.y * mh + n.nudge[1] * size;
      if (n.state === 'open') this.button({ x: cx - 82, y: cy - 36, w: 164, h: 72, act: 'brief', arg: n.id }, n.name, { fill: '#8e3f2c', size: 25 });
      else {
        this.box(cx - 78, cy - 24, 156, 48, n.state === 'held' ? C.lamp : '#39444a');
        this.text(n.name, cx, cy + 2, 21, n.state === 'held' ? C.ink : C.muted, { align: 'center', max: 144, weight: 700 });
      }
    }
    const x = mx + mw + 20;
    const w = W - M - x;
    let y = this.para(d.lead, x, my, w, 28, C.chalk, SERIF) + 16;
    for (const b of d.buttons) {
      this.button({ x, y, w, h: 78, act: b.act, arg: b.arg ?? '' }, b.label, { size: 26, ...(b.primary ? { fill: C.lamp, color: C.ink } : {}) });
      y += 90;
    }
    if (d.foot) this.text(d.foot, M + 8, my + mh + 22, 22, C.muted);
  }

  private drawHud(m: HudModel): void {
    const busy = m.busy || m.enemyTurn;
    this.text(m.enemyTurn ? 'Hollow turn' : `Turn ${m.turn}`, M + 8, 52, 44, m.enemyTurn ? C.red : C.chalk, { font: SERIF, weight: 700 });
    this.text(`${m.objective}${m.concealed ? ' · Concealed' : ''}`, M + 8, 98, 28, m.concealed ? C.sky : C.muted, { max: 620 });
    if (m.enemyTurn) {
      this.button({ x: W - M - 396, y: 20, w: 120, h: 84, act: 'speed', arg: '' }, `${m.speed}×`);
      this.button({ x: W - M - 264, y: 20, w: 124, h: 84, act: 'skip', arg: '' }, 'Skip');
    }
    this.button({ x: W - M - 128, y: 20, w: 128, h: 84, act: 'menu', arg: '' }, 'Menu');

    // The middle: what is being lined up, or the latest news.
    const top = 122;
    const mid = 228;
    const p = m.panel;
    if (p) {
      this.box(M, top, W - 2 * M, mid, '#1c252a', C.line);
      const left = M + (p.cycle ? 104 : 20);
      const right = W - M - (p.cycle ? 104 : 20);
      const room = right - left - (p.figure ? 190 : 0);
      this.text(p.title, left, top + 38, 38, C.chalk, { weight: 700, max: room });
      if (p.sub) this.para(p.sub, left, top + 60, room, 26, C.muted);
      if (p.figure) this.text(p.figure, right, top + 58, 84, C.lamp, { align: 'right', weight: 800, max: 200 });
      if (p.cycle) {
        this.button({ x: M + 8, y: top + 10, w: 84, h: 100, act: 'cycle', arg: '-1' }, '‹', { size: 60 });
        this.button({ x: W - M - 92, y: top + 10, w: 84, h: 100, act: 'cycle', arg: '1' }, '›', { size: 60 });
      }
      const rows = (p.rows ?? []).slice(0, 4);
      rows.forEach(([k, v], i) => {
        const x = M + 20 + (i % 2) * 215;
        const y = top + 152 + Math.floor(i / 2) * 42;
        this.text(k, x, y, 25, C.muted, { max: 110 });
        this.text(v, x + 198, y, 25, C.chalk, { align: 'right', max: 84 });
      });
      const cx = rows.length ? 476 : M + 12;
      this.button({ x: cx, y: top + mid - 98, w: 170, h: 88, act: 'cancel', arg: '' }, 'Cancel');
      this.button({ x: cx + 180, y: top + mid - 98, w: W - M - 12 - cx - 180, h: 88, act: 'confirm', arg: '', off: !p.canConfirm }, p.confirm, { fill: C.lamp, color: C.ink, size: 34 });
    } else {
      const idle = m.enemyTurn ? 'The Hollow are moving.' : m.busy ? '' : 'Point at a tile to move, or at an enemy to shoot.';
      this.text(this.banner || idle, W / 2, top + mid / 2, this.banner ? 44 : 30, this.banner ? C.lamp : C.muted, { align: 'center', font: SERIF, max: W - 2 * M - 20 });
    }
    if (p && this.banner) {
      this.box(M, 14, 620, 96, C.ink, C.lamp);
      this.text(this.banner, M + 24, 62, 32, C.lamp, { font: SERIF, max: 570 });
    }

    const gap = 10;
    const cy = top + mid + 12;
    const cw = (W - 2 * M - gap * (m.cards.length - 1)) / m.cards.length;
    m.cards.forEach((c, k) => {
      const x = M + k * (cw + gap);
      const b: Hot = { x, y: cy, w: cw, h: 118, act: 'select', arg: c.id, off: c.state === 'dead' || c.state === 'downed' };
      this.hot.push(b);
      const { g } = this;
      g.globalAlpha = c.state === 'spent' || b.off ? 0.6 : 1;
      this.box(b.x, b.y, b.w, b.h, sameHot(b, this.hover) ? C.hover : C.box, c.selected ? C.lamp : C.line);
      this.text(c.name, x + 16, cy + 26, 29, C.chalk, { weight: 700, max: cw - 100 });
      this.text(c.role + (c.rank ? ` ${'★'.repeat(c.rank)}` : ''), x + cw - 14, cy + 27, 22, C.muted, { align: 'right' });
      const pip = (cw - 32) / c.maxHp;
      for (let i = 0; i < c.maxHp; i++) {
        g.fillStyle = i < c.hp ? C.sky : '#3f4a51';
        g.fillRect(x + 16 + i * pip, cy + 50, pip - 4, 14);
      }
      if (b.off) this.text(c.note, x + 16, cy + 92, 26, C.red);
      else {
        this.text('●'.repeat(c.ap) + '○'.repeat(2 - c.ap), x + 14, cy + 92, 30, C.lamp);
        this.text(`${c.ammo}/${c.clip}`, x + cw - 14, cy + 92, 26, C.chalk, { align: 'right' });
      }
      g.globalAlpha = 1;
    });

    const ay = cy + 130;
    const n = m.actions.length + 1;
    const aw = (W - 2 * M - gap * (n - 1)) / n;
    m.actions.forEach((a, k) =>
      this.button({ x: M + k * (aw + gap), y: ay, w: aw, h: 108, act: 'action', arg: a.id, off: busy || !a.enabled }, a.label, { icon: a.icon, on: a.active, ...(a.badge ? { badge: a.badge } : {}) }),
    );
    this.button({ x: W - M - aw, y: ay, w: aw, h: 108, act: 'endTurn', arg: '', off: busy }, 'End turn', { fill: m.allDone && !busy ? C.brick : '#6e3a2d', size: 24 });
  }

  /** The strip along the bottom: things that only make sense in the headset. */
  private drawTools(): void {
    const t = this.tools;
    const items: [string, string, boolean][] = t.placing
      ? [['xr-here', 'Put it in front of me', true]]
      : [
          ['xr-place', 'Move board', !t.life],
          ['xr-life', t.life ? 'Back to the table' : 'Street view', t.life || t.canDrop],
          ['xr-wrist', t.wrist ? 'Panel: wrist' : 'Panel: room', true],
        ];
    items.push(['xr-exit', 'Leave', true]);
    const gap = 10;
    const w = (W - 2 * M - gap * (items.length - 1)) / items.length;
    items.forEach(([act, label, on], k) => this.button({ x: M + k * (w + gap), y: H - 86, w, h: 70, act, arg: '', off: !on }, label, { size: 25, color: C.sky }));
  }
}
