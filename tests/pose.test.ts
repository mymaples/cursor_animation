import { describe, expect, it } from 'vitest';
import { corgi as cfg } from '../src/animals/corgi/config';
import { lawnFor, newDog } from '../src/movement';
import { BALL, newMemory, pose, type Vec } from '../src/pose';
import type { Dog, State } from '../src/types';

const DT = 1 / 60;
/** The pose after some seconds in a state, starting from standing still. */
function after(state: State, seconds: number, yaw = 0, held: { at: Vec; stripe: Vec } | null = null) {
  const dog: Dog = { ...newDog(lawnFor(1440, 900, cfg, 1), cfg, 1), x: 700, y: 400, yaw, state: 'stand' };
  const m = newMemory();
  for (let t = 0; t < 1; t += DT) pose(m, dog, null, DT, cfg, 1);
  let p = pose(m, dog, null, DT, cfg, 1);
  for (let t = 0; t <= seconds + 1e-6; t += DT) p = pose(m, { ...dog, state, time: t }, null, DT, cfg, 1, held);
  return p;
}
const lying = (yaw: number): { at: Vec; stripe: Vec } => ({ at: [Math.cos(yaw) * cfg.reach, BALL, Math.sin(yaw) * cfg.reach], stripe: [1, 0, 0] });
const apart = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('the mouth', () => {
  for (const yaw of [0, 1.2, Math.PI, -1.8]) {
    it(`gets to a ball in front of it, facing ${yaw.toFixed(1)}`, () => {
      expect(apart(after('pick', cfg.pickFor * 0.6, yaw).mouthAt, lying(yaw).at)).toBeLessThan(6);
      expect(apart(after('give', cfg.pickFor, yaw).mouthAt, lying(yaw).at)).toBeLessThan(6);
    });
    it(`gets to a treat before it is gone, facing ${yaw.toFixed(1)}`, () => {
      expect(apart(after('eat', 0.28, yaw).mouthAt, lying(yaw).at)).toBeLessThan(8);
    });
  }
  it('takes the ball from where it lies, and then holds it well above the grass', () => {
    const start = after('pick', 0, 0, lying(0)).ball;
    expect(apart(start, lying(0).at)).toBeLessThan(2);
    const p = after('carry', 0.6, 0, lying(0));
    expect(apart(p.ball, p.mouthAt)).toBeLessThan(0.01);
    expect(p.ball[1]).toBeGreaterThan(BALL + 15);
    expect(p.pant).toBeLessThan(0.05);
  });
  it('is empty without a ball', () => {
    expect(after('carry', 0.6).ball[3]).toBe(0);
  });
});

it('walks backwards when it backs up to reach a toy', () => {
  const dog: Dog = { ...newDog(lawnFor(1440, 900, cfg, 1), cfg, 1), x: 700, y: 400, yaw: 0, state: 'fetch' };
  for (const [vx, way] of [[100, 1], [-100, -1]]) {
    const m = { ...newMemory(), phase: 0.5 };
    pose(m, { ...dog, vx }, null, DT, cfg, 1);
    expect(Math.sign(m.phase - 0.5)).toBe(way);
  }
});
