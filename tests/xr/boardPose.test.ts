import { describe, expect, it } from 'vitest';
import { dragOne, dragTwo, lifeSize, MAX_SCALE, toRoom, turn, yawBetween, yawFacing } from '../../src/xr/boardPose';
import type { BoardPose, P3 } from '../../src/xr/boardPose';

const pose: BoardPose = { centre: { x: 0.2, y: 0.7, z: -0.8 }, yaw: 0.4, scale: 0.025 };
const p3 = (x: number, y: number, z: number): P3 => ({ x, y, z });
const close = (a: P3, b: P3) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
  expect(a.z).toBeCloseTo(b.z, 6);
};

describe('board pose', () => {
  it('yawBetween turns one direction into the other', () => {
    const r = turn(1, 0, yawBetween(1, 0, 0, -1));
    expect(r.x).toBeCloseTo(0);
    expect(r.z).toBeCloseTo(-1);
  });

  it('one hand carries the board without turning it', () => {
    const q = dragOne(pose, p3(0, 0.8, 0), p3(0.1, 0.9, -0.2));
    close(q.centre, p3(0.3, 0.8, -1));
    expect([q.yaw, q.scale]).toEqual([pose.yaw, pose.scale]);
  });

  it('two hands keep hold of the same points while turning and stretching', () => {
    const tiles = [p3(5, 0, 8), p3(30, 0, 25)];
    const from = tiles.map((t) => toRoom(pose, 40, 44, t)) as [P3, P3];
    const to: [P3, P3] = [p3(-0.4, 0.75, -0.6), p3(0.5, 0.75, -0.9)];
    const q = dragTwo(pose, from, to);
    const held = tiles.map((t) => toRoom(q, 40, 44, t));
    close(held[0]!, to[0]);
    close(held[1]!, to[1]);
  });

  it('limits the size and ignores turning when hands are stacked', () => {
    const big = dragTwo(pose, [p3(0, 0.7, 0), p3(0.1, 0.7, 0)], [p3(-2, 0.7, 0), p3(2, 0.7, 0)]);
    expect(big.scale).toBe(MAX_SCALE);
    const stacked = dragTwo(pose, [p3(0, 0.7, 0), p3(0.01, 1, 0)], [p3(0, 0.7, 0), p3(-0.01, 1, 0)]);
    expect(stacked.yaw).toBe(pose.yaw);
  });

  it('puts the squad’s side nearest the viewer', () => {
    const yaw = yawFacing({ x: 2, z: -20 }, { x: 0, z: 1 });
    const r = turn(0, -1, yaw);
    expect(r.x).toBeCloseTo(0);
    expect(r.z).toBeCloseTo(1);
  });

  it('stands the viewer at street level, facing the right way', () => {
    const head = p3(0.5, 1.2, 0.3);
    const q = lifeSize(40, 44, p3(19.5, 0, 2.5), { x: 0, z: 1 }, head, { x: 0, z: -1 }, 1.5, 1.7);
    close(toRoom(q, 40, 44, p3(19.5, 0, 2.5)), p3(0.5, -0.5, 0.3));
    close(toRoom(q, 40, 44, p3(19.5, 0, 4.5)), p3(0.5, -0.5, -2.7)); // two tiles ahead is 3 m ahead
  });
});
