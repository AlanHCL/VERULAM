// Tilted 3/4 camera that orbits a point on the board, rotating in 90° snaps.
import { PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from 'three';

const PITCH = (52 * Math.PI) / 180;
const MIN_DIST = 12;
const MAX_DIST = 62;

export class CameraRig {
  readonly camera = new PerspectiveCamera(28, 1, 1, 220);
  /** tan(pitch): how far a wall's height hides the ground behind it. */
  readonly slope = Math.tan(PITCH);
  private target = new Vector3();
  private goal = new Vector3();
  private dist = 30;
  private goalDist = 30;
  private turn = 0;
  private yaw = Math.PI / 4;
  private width = 1;
  private height = 1;
  private ray = new Raycaster();

  constructor(private boardW: number, private boardH: number) {}

  resize(w: number, h: number, hudShift: number): void {
    this.width = w;
    this.height = h;
    this.camera.aspect = w / h;
    // Shift the view up a little so the action bar doesn't cover the focus point.
    this.camera.setViewOffset(w, h, 0, hudShift, w, h);
    this.camera.updateProjectionMatrix();
  }

  /** Sets the zoom so about `tiles` tiles fit across the narrower screen side. */
  fit(tiles: number): void {
    const half = Math.tan((this.camera.fov * Math.PI) / 360) * Math.min(1, this.camera.aspect);
    this.goalDist = this.clampDist(tiles / 2 / half);
    this.dist = this.goalDist;
  }

  private clampDist(d: number): number {
    return Math.max(MIN_DIST, Math.min(MAX_DIST, d));
  }

  private get goalYaw(): number {
    return Math.PI / 4 + (this.turn * Math.PI) / 2;
  }

  /** Ground-plane direction from the board towards the camera. */
  get toCamera(): { x: number; z: number } {
    return { x: Math.sin(this.goalYaw), z: Math.cos(this.goalYaw) };
  }

  focus(x: number, z: number, snap = false): void {
    this.goal.set(x, 0, z);
    this.clampGoal();
    if (snap) this.target.copy(this.goal);
  }

  /** Moves the view only if the point is outside the comfortable middle of the screen. */
  nudge(x: number, z: number): void {
    const v = new Vector3(x, 0.5, z).project(this.camera);
    if (Math.abs(v.x) > 0.6 || Math.abs(v.y) > 0.5) this.focus(x, z);
  }

  rotate(steps: number): void {
    this.turn += steps;
  }

  zoom(factor: number): void {
    this.goalDist = this.clampDist(this.goalDist / factor);
  }

  /** Drags the board so the ground under (x0,y0) follows the finger to (x1,y1). */
  pan(x0: number, y0: number, x1: number, y1: number): void {
    const a = this.groundAt(x0, y0, 0);
    const b = this.groundAt(x1, y1, 0);
    if (!a || !b) return;
    this.goal.copy(this.target);
    this.goal.x += a.x - b.x;
    this.goal.z += a.z - b.z;
    this.clampGoal();
    this.target.copy(this.goal);
    this.place();
  }

  private clampGoal(): void {
    this.goal.x = Math.max(0, Math.min(this.boardW, this.goal.x));
    this.goal.z = Math.max(0, Math.min(this.boardH, this.goal.z));
  }

  /** Board units covered by `px` CSS pixels at the focus point, for constant-size labels. */
  unitsFor(px: number): number {
    return (px * 2 * this.dist * Math.tan((this.camera.fov * Math.PI) / 360)) / this.height;
  }

  /** Where the ray through a screen point meets the horizontal plane at height y. */
  groundAt(sx: number, sy: number, y: number): Vector3 | null {
    this.ray.setFromCamera(new Vector2((sx / this.width) * 2 - 1, 1 - (sy / this.height) * 2), this.camera);
    return this.ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -y), new Vector3());
  }

  /** Screen position of a board point, in CSS pixels. */
  toScreen(x: number, y: number, z: number): { x: number; y: number } {
    const v = new Vector3(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.width, y: ((1 - v.y) / 2) * this.height };
  }

  update(dt: number): void {
    const k = 1 - Math.exp(-dt * 8);
    this.target.lerp(this.goal, k);
    this.dist += (this.goalDist - this.dist) * k;
    this.yaw += (this.goalYaw - this.yaw) * k;
    this.place();
  }

  private place(): void {
    const flat = Math.cos(PITCH) * this.dist;
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * flat,
      Math.sin(PITCH) * this.dist,
      this.target.z + Math.cos(this.yaw) * flat,
    );
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }
}
