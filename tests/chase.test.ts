import { describe, expect, it } from 'vitest';
import { corgi } from '../src/animals/corgi/config';
import { gapTo, lawnFor, newDog, step } from '../src/movement';
import { paw } from '../src/pose';
import type { Signals } from '../src/behaviour';
import type { Dog, Point } from '../src/types';
import { groundAngle, turnBetween } from '../src/view';

const DT = 1 / 120;
const SIZES = [[1440, 900, 1], [360, 640, 88 / 120]] as const;

/** Same numbers every run, so a failure can be repeated. */
function random(seed: number) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}
function setup(w: number, h: number, k: number) {
  const cfg = structuredClone(corgi);
  const lawn = lawnFor(w, h, cfg, k);
  const dog: Dog = { ...newDog(lawn, cfg, k), state: 'sit', x: w / 2, y: h / 2 };
  return { cfg, lawn, dog, go: (d: Dog, c: Point | null, dt = DT, did?: Signals) => step(d, c, lawn, dt, cfg, k, did) };
}

describe('chase', () => {
  it('sets off within 100 ms of the cursor getting too far away', () => {
    const { dog, go } = setup(1440, 900, 1);
    let d = dog, t = 0;
    while (Math.hypot(d.vx, d.vy) < 30 && t < 1) { d = go(d, { x: 1200, y: 450 }); t += DT; }
    expect(t).toBeLessThan(0.1);
  });

  it('ignores a cursor that is close enough', () => {
    const { dog, cfg, go } = setup(1440, 900, 1);
    const cursor = { x: dog.x + 54 + 110, y: dog.y - 40 };
    expect(gapTo(cursor, dog, cfg, 1)).toBeCloseTo(110);
    let d = dog;
    for (let i = 0; i < 240; i++) d = go(d, cursor);
    expect([d.x, d.y, d.state]).toEqual([dog.x, dog.y, 'sit']);
  });

  for (const [w, h, k] of SIZES) {
    it(`stops once and then stays still, wherever the cursor is (${w}x${h})`, () => {
      const r = random(7);
      for (let n = 0; n < 200; n++) {
        const { dog, lawn, go } = setup(w, h, k);
        let d: Dog = { ...dog, x: lawn.left + r() * (lawn.right - lawn.left), y: lawn.top + r() * (lawn.bottom - lawn.top) };
        const edge = (v: number, size: number) => (v < 0.15 ? 0 : v > 0.85 ? size : v * size); // plenty of corners and edges
        const cursor = { x: edge(r(), w), y: edge(r(), h) };
        let stops = 0, turnsAfterStop = 0, offLawn = 0; // counted, because calling expect every step is very slow
        for (let i = 0; i < 6 / DT; i++) {
          const next = go(d, cursor);
          if (d.state === 'run' && next.state !== 'run') stops++;
          if (d.state === 'sit' && i > 3 / DT && next.yaw !== d.yaw) turnsAfterStop++;
          if (!(next.x >= lawn.left && next.x <= lawn.right && next.y >= lawn.top && next.y <= lawn.bottom)) offLawn++;
          d = next;
        }
        expect(offLawn).toBe(0);
        expect(stops).toBeLessThanOrEqual(1);
        expect(turnsAfterStop).toBe(0);
        expect([d.state, d.vx, d.vy]).toEqual(['sit', 0, 0]);
      }
    });
  }

  it('stops with the cursor within reach in the open', () => {
    const { dog, cfg, go } = setup(1440, 900, 1);
    let d = dog;
    for (let i = 0; i < 3 / DT; i++) d = go(d, { x: 1100, y: 300 });
    expect(gapTo({ x: 1100, y: 300 }, d, cfg, 1)).toBeLessThanOrEqual(cfg.chase.stop + 4);
  });

  it('ends up in the same place at 30, 60 and 144 frames per second', () => {
    const ends = [1 / 30, 1 / 60, 1 / 144].map((dt) => {
      const { dog, go } = setup(1440, 900, 1);
      let d = dog;
      for (let t = 0; t < 3; t += dt) d = go(d, { x: 1200, y: 200 }, dt);
      return d;
    });
    for (const d of ends) expect(Math.hypot(d.x - ends[2].x, d.y - ends[2].y)).toBeLessThan(12);
  });

  it('faces the way it runs, in every direction', () => {
    for (let n = 0; n < 8; n++) {
      const { dog, go } = setup(3000, 3000, 1);
      const a = (n * Math.PI) / 4;
      let d = dog, backwards = 0;
      for (let i = 0; i < 0.8 / DT; i++) {
        d = go(d, { x: 1500 + 1300 * Math.cos(a), y: 1500 + 1300 * Math.sin(a) });
        const speed = Math.hypot(d.vx, d.vy);
        if (speed > 200 && Math.abs(turnBetween(d.yaw, groundAngle(d.vx, d.vy))) > Math.PI / 2) backwards++;
      }
      expect(Math.abs(turnBetween(d.yaw, groundAngle(d.vx, d.vy)))).toBeLessThan(0.1);
      expect(backwards).toBe(0);
    }
  });

  it('walks in and waits in the middle when there is no cursor', () => {
    const { cfg, lawn, go } = setup(1440, 900, 1);
    let d = newDog(lawn, cfg, 1);
    for (let i = 0; i < 4 / DT; i++) d = go(d, null);
    expect(d.state).toBe('sit');
    expect(Math.abs(d.x - 720)).toBeLessThan(6);
  });

  it('turns its face to the visitor when there is no cursor to look at', () => {
    const { dog, lawn, go } = setup(1440, 900, 1);
    for (const from of [{ x: 200, y: 410 }, { x: 1200, y: 410 }, { x: 720, y: lawn.bottom }, { x: 720, y: lawn.top }]) {
      let d: Dog = { ...dog, ...from, state: 'run' };
      for (let t = 0; t < 3; t += DT) d = go(d, null);
      expect(d.state).toBe('sit');
      expect(Math.sin(d.yaw)).toBeGreaterThan(0.7); // a quarter turn, where this is 1, is straight at the visitor
    }
  });
});

describe('when the controls take part of the lawn', () => {
  const { cfg, dog } = setup(1440, 900, 1);
  const smaller = lawnFor(1440, 640, cfg, 1);
  const behind: Dog = { ...dog, y: 880 };
  const cursor = { x: 720, y: 860 }; // still over the button that was clicked

  for (const state of ['sit', 'stand', 'sleep', 'happy'] as const) {
    it(`runs out of the way without jumping, from ${state}`, () => {
      let d: Dog = { ...behind, state }, biggestStep = 0;
      for (let t = 0; t < 2.5; t += DT) {
        const next = step(d, cursor, smaller, DT, cfg, 1);
        biggestStep = Math.max(biggestStep, Math.hypot(next.x - d.x, next.y - d.y));
        d = next;
      }
      expect(biggestStep).toBeLessThan(cfg.topSpeed * DT * 1.01);
      expect(d.y).toBeLessThanOrEqual(smaller.bottom);
      expect([d.state, d.vx, d.vy]).toEqual(['sit', 0, 0]);
    });
  }

  it('is clear of them within a second', () => {
    let d: Dog = { ...behind, state: 'sit' };
    for (let t = 0; t < 1; t += DT) d = step(d, cursor, smaller, DT, cfg, 1);
    expect(d.y).toBeLessThanOrEqual(smaller.bottom);
  });
});

it('still settles when the window is too small for the dog', () => {
  const cfg = structuredClone(corgi), lawn = lawnFor(100, 60, cfg, 1);
  let d = newDog(lawn, cfg, 1);
  for (let t = 0; t < 3; t += DT) d = step(d, { x: 50, y: 30 }, lawn, DT, cfg, 1);
  expect(d.state).toBe('sit');
});

it('walks all the way in when the cursor waits at the edge it comes from', () => {
  const { cfg, lawn, go } = setup(1440, 900, 1);
  let d = newDog(lawn, cfg, 1);
  for (let t = 0; t < 3; t += DT) d = go(d, { x: 0, y: d.y - 40 });
  expect(d.x).toBeGreaterThanOrEqual(lawn.left);
  expect(d.state).toBe('sit');
});

describe('rest', () => {
  const NEAR = { x: 720 + 54 + 80, y: 410 }; // close enough that it stays put
  const MOVED: Signals = { input: true, petted: false };
  /** Runs for some seconds and lists the states it went through. */
  const watch = (go: ReturnType<typeof setup>['go'], start: Dog, cursor: Point | null, seconds: number, first?: Signals) => {
    let d = go(start, cursor, DT, first);
    const states = [d.state];
    for (let t = DT; t < seconds; t += DT) { d = go(d, cursor); if (d.state !== states.at(-1)) states.push(d.state); }
    return { d, states };
  };

  it('falls asleep 8 seconds after sitting down, not before', () => {
    const { dog, lawn, go } = setup(1440, 900, 1);
    expect(watch(go, dog, NEAR, 7.9).d.state).toBe('sit');
    expect(watch(go, dog, NEAR, 8.1).d.state).toBe('sleep');
    const middle = { ...dog, y: (lawn.top + lawn.bottom) / 2 }; // where it waits when there is no cursor yet
    expect(watch(go, middle, null, 8.1).d.state).toBe('sleep');
  });

  it('starts counting again when the cursor moves', () => {
    const { dog, go } = setup(1440, 900, 1);
    const half = watch(go, dog, NEAR, 5).d;
    expect(watch(go, half, NEAR, 7.9, MOVED).d.state).toBe('sit');
  });

  it('wakes within half a second, and chases only when the cursor is far away', () => {
    const { dog, go } = setup(1440, 900, 1);
    const asleep = watch(go, dog, NEAR, 9).d;
    expect(watch(go, asleep, NEAR, 0.5, MOVED)).toMatchObject({ states: ['wake', 'sit'] });
    expect(watch(go, asleep, { x: 1200, y: 200 }, 0.5, MOVED)).toMatchObject({ states: ['wake', 'sit', 'run'] });
  });

  it('sleeps on while nothing happens', () => {
    const { dog, go } = setup(1440, 900, 1);
    expect(watch(go, dog, NEAR, 60).states).toEqual(['sit', 'sleep']);
  });
});

describe('click on the dog', () => {
  const PET: Signals = { input: true, petted: true };
  const ON = { x: 720, y: 410 };

  it('is happy whatever it was doing, then carries on', () => {
    const { dog, go } = setup(1440, 900, 1);
    for (const state of ['sit', 'stand', 'run', 'sleep', 'wake'] as const) {
      let d = go({ ...dog, state, vx: state === 'run' ? 500 : 0 }, ON, DT, PET);
      expect(d.state).toBe('happy');
      for (let t = 0; t < 1.5; t += DT) d = go(d, ON);
      expect(d.state).toBe('sit');
    }
  });

  it('plays one reaction for ten quick clicks', () => {
    const { dog, go } = setup(1440, 900, 1);
    let d = dog, reactions = 0;
    for (let i = 0; i < 3 / DT; i++) {
      const next = go(d, ON, DT, i % 9 === 0 && i < 90 ? PET : undefined); // ten clicks in 0.75 s
      if (next.state === 'happy' && d.state !== 'happy') reactions++;
      d = next;
    }
    expect(reactions).toBe(1);
    expect(d.state).toBe('sit');
  });

  it('does not make it spin while the cursor is on it', () => {
    const { dog, go } = setup(1440, 900, 1);
    let d = dog;
    for (let i = 0; i < 240; i++) d = go(d, { x: 720 + 20 * Math.sin(i), y: 410 + 20 * Math.cos(i) }, DT, { input: true, petted: false });
    expect(d.yaw).toBe(dog.yaw);
  });
});

it('a paw on the ground does not slide', () => {
  for (const [duty, stride] of [[0.62, 12], [0.45, 24], [0.3, 36]]) {
    const cycle = stride / duty; // ground covered in one step
    for (let p = 0.01; p < duty - 0.02; p += 0.01) {
      const a = paw(p, duty, stride), b = paw(p + 0.01, duty, stride);
      expect(b.along - a.along + 0.01 * cycle).toBeCloseTo(0);
      expect(a.up).toBe(0);
    }
  }
});
