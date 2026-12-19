// Turns raw pointer events on the canvas into game gestures.
//   one finger / left-drag  pan        tap / click   select or preview
//   pinch / wheel           zoom       two-finger twist   rotate 90°
export interface GestureHandlers {
  tap(x: number, y: number): void;
  pan(x0: number, y0: number, x1: number, y1: number): void;
  zoom(factor: number): void;
  rotate(steps: number): void;
  hover(x: number, y: number): void;
  hoverEnd(): void;
  cancel(): void;
}

const TAP_SLOP = 10;
const TAP_MS = 500;
const TWIST = (28 * Math.PI) / 180;

export function attachGestures(el: HTMLElement, h: GestureHandlers): void {
  const pts = new Map<number, { x: number; y: number }>();
  let start = { x: 0, y: 0, t: 0 };
  let dragging = false;
  /** Once a second finger lands, nothing in this touch sequence can be a tap. */
  let multi = false;
  let spread = 0;
  let angle = 0;
  let twisted = 0;

  const pair = () => {
    const [a, b] = [...pts.values()];
    return { d: Math.hypot(b!.x - a!.x, b!.y - a!.y), a: Math.atan2(b!.y - a!.y, b!.x - a!.x) };
  };

  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    el.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) {
      start = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      dragging = false;
      multi = false;
    } else if (pts.size === 2) {
      multi = true;
      ({ d: spread, a: angle } = pair());
      twisted = 0;
    }
  });

  el.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) {
      if (e.pointerType === 'mouse') h.hover(e.clientX, e.clientY);
      return;
    }
    const prev = { ...p };
    p.x = e.clientX;
    p.y = e.clientY;
    if (pts.size === 1 && !multi) {
      if (!dragging && Math.hypot(p.x - start.x, p.y - start.y) > TAP_SLOP) {
        dragging = true;
        h.hoverEnd();
      }
      if (dragging) h.pan(prev.x, prev.y, p.x, p.y);
    } else if (pts.size === 2) {
      const now = pair();
      if (spread > 0 && now.d > 0) h.zoom(now.d / spread);
      spread = now.d;
      let da = now.a - angle;
      if (da > Math.PI) da -= 2 * Math.PI;
      if (da < -Math.PI) da += 2 * Math.PI;
      angle = now.a;
      twisted += da;
      if (Math.abs(twisted) > TWIST) {
        h.rotate(Math.sign(twisted));
        twisted = -Math.sign(twisted) * TWIST; // needs a further 2x twist for the next snap
      }
    }
  });

  const end = (e: PointerEvent, cancelled: boolean) => {
    if (!pts.delete(e.pointerId)) return;
    if (pts.size > 0) return;
    if (!cancelled && !multi && !dragging && e.timeStamp - start.t < TAP_MS) h.tap(e.clientX, e.clientY);
  };
  el.addEventListener('pointerup', (e) => end(e, false));
  el.addEventListener('pointercancel', (e) => end(e, true));
  el.addEventListener('pointerleave', () => h.hoverEnd());
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (pts.size === 0) h.cancel();
  });
  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      h.zoom(Math.exp(-e.deltaY * 0.0015));
    },
    { passive: false },
  );
}
