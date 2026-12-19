// Where the board sits in the room, and the arithmetic for moving it by hand.
// Pure functions on plain numbers; the board always stays level.

export interface P3 {
  x: number;
  y: number;
  z: number;
}

/** `centre` is the middle of the board's ground in metres; `scale` is metres per tile. */
export interface BoardPose {
  centre: P3;
  /** Rotation about the vertical axis, radians (three.js sense). */
  yaw: number;
  scale: number;
}

export const MIN_SCALE = 0.008;
export const MAX_SCALE = 0.12;

/** Rotates a horizontal vector by `yaw` about +y. */
export function turn(x: number, z: number, yaw: number): { x: number; z: number } {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  return { x: x * c + z * s, z: -x * s + z * c };
}

/** Yaw that turns direction (ax, az) into direction (bx, bz). */
export function yawBetween(ax: number, az: number, bx: number, bz: number): number {
  return Math.atan2(bx, bz) - Math.atan2(ax, az);
}

/** One hand: the board follows it without turning. */
export function dragOne(p: BoardPose, from: P3, to: P3): BoardPose {
  const { centre: c } = p;
  return { ...p, centre: { x: c.x + to.x - from.x, y: c.y + to.y - from.y, z: c.z + to.z - from.z } };
}

/** Two hands: the points held stay under the hands, as far as a level board allows. */
export function dragTwo(p: BoardPose, from: [P3, P3], to: [P3, P3]): BoardPose {
  const [a0, b0] = from;
  const [a1, b1] = to;
  const gap = (a: P3, b: P3) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  const flat = (a: P3, b: P3) => Math.hypot(b.x - a.x, b.z - a.z);
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, (p.scale * gap(a1, b1)) / Math.max(0.02, gap(a0, b0))));
  const k = scale / p.scale;
  // With one hand above the other there is no telling which way they turned.
  const steady = flat(a0, b0) > 0.05 && flat(a1, b1) > 0.05;
  const dyaw = steady ? yawBetween(b0.x - a0.x, b0.z - a0.z, b1.x - a1.x, b1.z - a1.z) : 0;
  const mid = (a: P3, b: P3): P3 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
  const m0 = mid(a0, b0);
  const m1 = mid(a1, b1);
  const off = turn((p.centre.x - m0.x) * k, (p.centre.z - m0.z) * k, dyaw);
  return { centre: { x: m1.x + off.x, y: p.centre.y + m1.y - m0.y, z: m1.z + off.z }, yaw: p.yaw + dyaw, scale };
}

/** Room position of a point on the board, given in tiles. */
export function toRoom(p: BoardPose, w: number, h: number, t: P3): P3 {
  const r = turn((t.x - w / 2) * p.scale, (t.z - h / 2) * p.scale, p.yaw);
  return { x: p.centre.x + r.x, y: p.centre.y + t.y * p.scale, z: p.centre.z + r.z };
}

/**
 * Yaw that puts one side of the board nearest the viewer: the side the squad starts on.
 * `side` points from the middle of the board to the squad, in tiles.
 */
export function yawFacing(side: { x: number; z: number }, toViewer: { x: number; z: number }): number {
  const along = Math.abs(side.x) > Math.abs(side.z);
  return yawBetween(along ? Math.sign(side.x) : 0, along ? 0 : Math.sign(side.z) || 1, toViewer.x, toViewer.z);
}

/**
 * Life-size view: the board posed so the viewer's head is over tile point `stand`,
 * looking along `facing`, with the ground `eye` metres below.
 */
export function lifeSize(
  w: number,
  h: number,
  stand: P3,
  facing: { x: number; z: number },
  head: P3,
  forward: { x: number; z: number },
  tileM: number,
  eye: number,
): BoardPose {
  const yaw = yawBetween(facing.x, facing.z, forward.x, forward.z);
  const off = turn((stand.x - w / 2) * tileM, (stand.z - h / 2) * tileM, yaw);
  return { centre: { x: head.x - off.x, y: head.y - eye - stand.y * tileM, z: head.z - off.z }, yaw, scale: tileM };
}
