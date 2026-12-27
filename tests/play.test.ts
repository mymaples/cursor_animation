import { describe, expect, it } from 'vitest';
import { corgi } from '../src/animals/corgi/config';
import type { Signals } from '../src/behaviour';
import { gapTo, lawnFor, newDog } from '../src/movement';
import { advance, dropTreat, landing, MOST_TREATS, newToys, reachable, refit, throwBall, whereIs, type World } from '../src/play';
import type { Dog, Lawn, Point, State } from '../src/types';
import { SQUASH } from '../src/view';

const DT = 1 / 120;
const BAR = 80; // height of the controls
const SIZES = [[1440, 900, 1], [360, 640, 88 / 120]] as const;
const MOVED: Signals = { input: true, petted: false };
const PET: Signals = { input: true, petted: true };

/** Same numbers every run, so a failure can be repeated. */
function random(seed: number) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}
function setup(w: number, h: number, k: number) {
  const cfg = structuredClone(corgi);
  const lawn = lawnFor(w, h - BAR, cfg, k);
  const dog: Dog = { ...newDog(lawn, cfg, k), state: 'sit', x: (lawn.left + lawn.right) / 2, y: (lawn.top + lawn.bottom) / 2 };
  const world: World = { dog, toys: newToys() };
  const next = (now: World, cursor: Point | null, did?: Signals, on = lawn) => advance(now, cursor, on, DT, cfg, k, did);
  /** Runs until `done`, or for `most` seconds, and calls `see` after every step. */
  const until = (now: World, cursor: Point | null, done: (s: World) => boolean, most = 12, see?: (s: World, before: World) => void, on = lawn) => {
    let t = 0;
    while (!done(now) && t < most) { const after = next(now, cursor, undefined, on); see?.(after, now); now = after; t += DT; }
    return { now, t };
  };
  const thrown = (from: Point, back: Point | null = from, rnd = random(5)): World =>
    ({ ...world, toys: throwBall(world.toys, from, back, lawn, Math.min(w, h), k, rnd) });
  const treat = (s: World, at: Point): World => ({ ...s, toys: dropTreat(s.toys, at, at, lawn, cfg, k) });
  /** Where the mouth touches the grass when the head is down. */
  const mouth = (d: Dog): Point => ({ x: d.x + Math.cos(d.yaw) * cfg.reach * k, y: d.y + Math.sin(d.yaw) * SQUASH * cfg.reach * k });
  return { cfg, lawn, dog, world, next, until, thrown, treat, mouth };
}
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const inside = (l: Lawn, p: Point) => p.x >= l.left && p.x <= l.right && p.y >= l.top && p.y <= l.bottom;
const dropped = (s: World) => s.toys.ball?.phase === 'dropped';
const noTreats = (s: World) => s.toys.treats.length === 0;

describe('ball', () => {
  for (const [w, h, k] of SIZES) {
    it(`lands on the lawn, far enough away, and comes back to a still cursor (${w}x${h})`, () => {
      const r = random(7);
      for (let n = 0; n < 50; n++) {
        const { cfg, lawn, until, thrown, mouth } = setup(w, h, k);
        const edge = (v: number, size: number) => (v < 0.2 ? 0 : v > 0.8 ? size : v * size); // plenty of corners and edges
        const cursor = { x: edge(r(), w), y: edge(r(), h - BAR) };
        const start = thrown(cursor, cursor, r);
        const { to } = start.toys.ball!;
        expect(inside(lawn, to)).toBe(true);
        expect(apart(to, cursor)).toBeGreaterThanOrEqual(0.4 * Math.min(w, h));

        let missedBy = -1;
        const { now } = until(start, cursor, dropped, 8, (s, before) => {
          if (s.dog.state === 'pick' && before.dog.state !== 'pick') missedBy = apart(mouth(s.dog), to);
        });
        expect(missedBy).toBeGreaterThanOrEqual(0);
        expect(missedBy).toBeLessThan(8 * k);
        expect(dropped(now)).toBe(true);
        expect(apart(now.toys.ball!.to, reachable(cursor, lawn, cfg, k))).toBeLessThan(100 * k);
      }
    });
  }

  it('is brought to where the cursor is now, not where it was thrown from', () => {
    const { until, thrown } = setup(1440, 900, 1);
    const carrying = until(thrown({ x: 200, y: 700 }), { x: 200, y: 700 }, (s) => s.dog.state === 'carry').now;
    const { now } = until(carrying, { x: 1200, y: 200 }, dropped);
    expect(apart(now.toys.ball!.to, { x: 1200, y: 200 })).toBeLessThan(100);
  });

  it('is brought to the middle when there is no cursor yet', () => {
    const { lawn, until, thrown } = setup(1440, 900, 1);
    const { now } = until(thrown({ x: 600, y: 860 }, null), null, dropped);
    expect(apart(now.toys.ball!.to, { x: 720, y: (lawn.top + lawn.bottom) / 2 })).toBeLessThan(80);
  });

  it('is dropped after 5 seconds when the cursor keeps moving away', () => {
    const { cfg, next, until, thrown } = setup(1440, 900, 1);
    let s = until(thrown({ x: 200, y: 200 }), { x: 200, y: 200 }, (x) => x.dog.state === 'carry').now, t = 0;
    while (!dropped(s) && t < 8) { s = next(s, { x: s.dog.x < 720 ? 1400 : 40, y: s.dog.y < 450 ? 780 : 60 }, MOVED); t += DT; }
    expect(t).toBeGreaterThan(cfg.carryFor - 0.1);
    expect(t).toBeLessThan(cfg.carryFor + 0.1);
    for (let i = 0; i < 1 / DT; i++) s = next(s, { x: s.dog.x < 720 ? 1400 : 40, y: 60 }, MOVED);
    expect(s.dog.state).toBe('run'); // back to the chase
  });

  it('is put down even when the cursor keeps circling the dog', () => {
    const { next, until, thrown } = setup(1440, 900, 1);
    const cursor = { x: 300, y: 500 };
    let s = until(thrown(cursor), cursor, (x) => x.dog.state === 'give').now, t = 0;
    while (!dropped(s) && t < 4) {
      const a = t * 9; // about one and a half laps a second
      s = next(s, { x: s.dog.x + 90 * Math.cos(a), y: s.dog.y - 40 + 80 * Math.sin(a) }, MOVED);
      t += DT;
    }
    expect(t).toBeLessThan(1.1);
  });

  it('is thrown one at a time, and again once it is back', () => {
    const { lawn, until, thrown } = setup(1440, 900, 1);
    const again = (s: World) => throwBall(s.toys, { x: 300, y: 300 }, null, lawn, 900, 1);
    const cursor = { x: 300, y: 500 };
    let s = thrown(cursor);
    expect(again(s)).toBe(s.toys);
    s = until(s, cursor, (x) => x.dog.state === 'carry').now;
    expect(again(s)).toBe(s.toys);
    s = until(s, cursor, dropped).now;
    expect(again(s).ball).toMatchObject({ phase: 'thrown', time: 0 });
  });

  it('lies there for 3 seconds after it is dropped, then fades and is gone', () => {
    const { until, thrown } = setup(1440, 900, 1);
    const cursor = { x: 300, y: 500 };
    const { now } = until(thrown(cursor), cursor, dropped);
    const gone = until(now, cursor, (s) => !s.toys.ball);
    expect(gone.t).toBeGreaterThan(3);
    expect(gone.t).toBeLessThan(3.6);
  });

  it('flies in one smooth curve, from the cursor to its spot, and never under the grass', () => {
    const { until, thrown } = setup(1440, 900, 1);
    const start = thrown({ x: 200, y: 700 });
    expect(whereIs(start.toys.ball!)).toMatchObject({ x: 200, y: 700, up: 0 });
    let jump = 0, lowest = 0, highest = 0;
    const { now } = until(start, { x: 200, y: 700 }, (s) => s.toys.ball!.phase !== 'thrown', 12, (s, before) => {
      if (s.toys.ball!.phase !== 'thrown') return;
      const a = whereIs(before.toys.ball!), b = whereIs(s.toys.ball!);
      jump = Math.max(jump, Math.hypot(b.x - a.x, b.y - a.y, b.up - a.up));
      lowest = Math.min(lowest, b.up); highest = Math.max(highest, b.up);
    });
    expect(jump).toBeLessThan(20);
    expect(lowest).toBe(0);
    expect(highest).toBeGreaterThan(50);
    expect(now.dog.state).toBe('pick');
  });

  it('is only picked up once it has landed', () => {
    const { lawn, dog, until, thrown } = setup(1440, 900, 1);
    const start = thrown({ x: 200, y: 700 });
    const { to } = start.toys.ball!;
    const near: Dog = { ...dog, x: Math.min(to.x + 60, lawn.right), y: to.y };
    const picked = until({ ...start, dog: near }, { x: 200, y: 700 }, (s) => s.dog.state === 'pick').t;
    expect(picked).toBeGreaterThan(0.4);
  });

  it('takes the farthest place there is on a lawn too small for the full distance', () => {
    const lawn: Lawn = { left: 50, right: 250, top: 80, bottom: 140 };
    for (const from of [{ x: 150, y: 110 }, { x: 0, y: 0 }, { x: 250, y: 140 }]) {
      const spot = landing(lawn, from, 1000, 2000, random(3));
      expect(inside(lawn, spot)).toBe(true);
      expect(apart(spot, from)).toBeGreaterThan(100);
    }
  });
});

describe('treat', () => {
  it('is eaten in the order it was dropped, and a sixth is refused', () => {
    const { until, treat, world } = setup(1440, 900, 1);
    let s = world;
    for (const x of [1300, 200, 900, 300, 1100]) s = treat(s, { x, y: 300 + x / 5 });
    expect(MOST_TREATS).toBe(5);
    expect(treat(s, { x: 700, y: 700 }).toys).toBe(s.toys);
    const order = s.toys.treats.map((t) => t.used), eaten: number[] = [];
    const { now } = until(s, { x: 720, y: 400 }, noTreats, 25, (after, before) => {
      for (const t of before.toys.treats) if (!after.toys.treats.includes(t) && !after.toys.treats.some((u) => u.used === t.used)) eaten.push(t.used);
    });
    expect(noTreats(now)).toBe(true);
    expect(eaten).toEqual(order);
  });

  for (const [w, h, k] of SIZES) {
    it(`can be reached wherever it is dropped (${w}x${h})`, () => {
      const { cfg, lawn, until, treat, world, mouth } = setup(w, h, k);
      for (const x of [0, w * 0.1, w * 0.5, w * 0.9, w]) {
        for (const y of [0, h * 0.2, h * 0.5, h - BAR]) {
          const start = treat(world, { x, y });
          const { to } = start.toys.treats[0];
          expect(to.y).toBeLessThanOrEqual(lawn.bottom);
          if (inside(lawn, { x, y })) expect(to).toMatchObject({ x, y });
          let missedBy = -1;
          const { now, t } = until(start, { x: w / 2, y: h / 2 }, noTreats, 6, (s, before) => {
            if (s.dog.state === 'eat' && before.dog.state !== 'eat') missedBy = apart(mouth(s.dog), to);
          });
          expect(noTreats(now), `${x},${y}`).toBe(true);
          expect(t).toBeLessThan(4);
          expect(missedBy).toBeGreaterThanOrEqual(0);
          expect(missedBy, `${x},${y}`).toBeLessThan(8 * k);
          expect(now.dog.state).toBe('eat');
        }
      }
      expect(cfg.eatFor).toBe(1);
    });
  }

  it('right under the dog is eaten without spinning round', () => {
    const { dog, until, treat, world } = setup(1440, 900, 1);
    for (const yaw of [0, 1, 2.5, -1.5]) {
      for (const [dx, dy] of [[0, 0], [20, 6], [-20, 6], [0, 14], [40, 4], [-45, -8], [0, -12]]) {
        let turned = 0;
        const start = treat({ ...world, dog: { ...dog, yaw } }, { x: dog.x + dx, y: dog.y + dy });
        const { now, t } = until(start, { x: 720, y: 300 }, noTreats, 6, (s, before) => {
          turned += Math.abs(Math.atan2(Math.sin(s.dog.yaw - before.dog.yaw), Math.cos(s.dog.yaw - before.dog.yaw)));
        });
        expect(noTreats(now), `${yaw} ${dx},${dy}`).toBe(true);
        expect(t).toBeLessThan(2);
        expect(turned).toBeLessThan(Math.PI * 1.2);
      }
    }
  });

  it('takes a second to eat, and then the dog carries on', () => {
    const { until, treat, world } = setup(1440, 900, 1);
    const cursor = { x: 720, y: 300 };
    const { now } = until(treat(world, { x: 1000, y: 500 }), cursor, (s) => s.dog.state === 'eat');
    const { now: after, t } = until(now, cursor, (s) => s.dog.state !== 'eat');
    expect(t).toBeCloseTo(1, 1);
    expect(until(after, cursor, (s) => s.dog.state === 'sit', 3).now.dog.state).toBe('sit');
  });

  it('is still eaten in a window too small for the dog', () => {
    const cfg = structuredClone(corgi), lawn = lawnFor(100, 60, cfg, 1);
    let s: World = { dog: { ...newDog(lawn, cfg, 1), state: 'sit', x: lawn.left, y: lawn.top }, toys: dropTreat(newToys(), { x: 50, y: 30 }, { x: 50, y: 30 }, lawn, cfg, 1) };
    for (let t = 0; t < 4; t += DT) s = advance(s, { x: 50, y: 30 }, lawn, DT, cfg, 1);
    expect(noTreats(s)).toBe(true);
  });
});

describe('playing', () => {
  it('handles the ball and treats in the order they were used', () => {
    const { until, treat, thrown, world, lawn } = setup(1440, 900, 1);
    const cursor = { x: 300, y: 600 };
    const ballFirst = until(treat(thrown(cursor), { x: 400, y: 500 }), cursor, noTreats).now;
    expect(dropped(ballFirst) || !ballFirst.toys.ball).toBe(true);
    const fed = treat(world, { x: 400, y: 500 });
    const treatFirst = until({ ...fed, toys: throwBall(fed.toys, cursor, cursor, lawn, 900, 1, random(3)) }, cursor, (s) => s.toys.ball?.phase === 'held').now;
    expect(noTreats(treatFirst)).toBe(true);
  });

  it('is not interrupted by petting the dog', () => {
    const { until, thrown, treat, world, next } = setup(1440, 900, 1);
    const cursor = { x: 300, y: 600 };
    for (const [start, state] of [[thrown(cursor), 'fetch'], [thrown(cursor), 'pick'], [thrown(cursor), 'carry'], [thrown(cursor), 'give'], [treat(world, cursor), 'eat']] as [World, State][]) {
      const { now } = until(start, cursor, (s) => s.dog.state === state);
      expect(now.dog.state).toBe(state);
      expect(next(now, cursor, PET).dog.state).toBe(state);
    }
  });

  it('waits for the end of the happy reaction', () => {
    const { until, treat, world } = setup(1440, 900, 1);
    const happy: World = { ...world, dog: { ...world.dog, state: 'happy' } };
    const states: State[] = [];
    until(treat(happy, { x: 1000, y: 500 }), null, noTreats, 6, (s) => { if (s.dog.state !== states.at(-1)) states.push(s.dog.state); });
    expect(states).toEqual(['happy', 'stand', 'fetch', 'eat']);
  });

  it('wakes a sleeping dog within half a second', () => {
    const { until, thrown, dog } = setup(1440, 900, 1);
    const asleep: World = { ...thrown({ x: 300, y: 600 }), dog: { ...dog, state: 'sleep', time: 20 } };
    expect(until(asleep, null, (s) => s.dog.state === 'fetch').t).toBeLessThan(0.5);
  });

  it('never lets the dog leave the lawn or go to sleep on the job', () => {
    const { until, thrown, treat, lawn } = setup(360, 640, 88 / 120);
    let off = 0, slept = 0;
    let s = thrown({ x: 0, y: 0 });
    for (const [x, y] of [[0, 0], [360, 0], [360, 560], [0, 560]]) s = treat(s, { x, y });
    s = until(s, { x: 0, y: 0 }, noTreats, 20, (after) => { if (!inside(lawn, after.dog)) off++; if (after.dog.state === 'sleep') slept++; }).now;
    expect([off, slept, noTreats(s)]).toEqual([0, 0, true]);
  });

  it('goes on when the controls take part of the lawn', () => {
    const { cfg, until, thrown, treat } = setup(1440, 900, 1);
    const smaller = lawnFor(1440, 560, cfg, 1);
    const cursor = { x: 720, y: 600 };
    let s = treat(treat(thrown({ x: 720, y: 60 }, { x: 720, y: 60 }, random(11)), { x: 100, y: 800 }), { x: 1400, y: 780 });
    s = { ...s, toys: refit(s.toys, smaller, cfg, 1) };
    for (const toy of [s.toys.ball!, ...s.toys.treats]) expect(toy.to.y).toBeLessThanOrEqual(smaller.bottom);
    expect(noTreats(until(s, cursor, noTreats, 20, undefined, smaller).now)).toBe(true);
  });

  it('leaves the chase alone when no toy is out', () => {
    const { until, world, cfg } = setup(1440, 900, 1);
    const cursor = { x: 1200, y: 300 };
    const { now } = until(world, cursor, (s) => s.dog.state === 'stand');
    expect(gapTo(cursor, now.dog, cfg, 1)).toBeLessThanOrEqual(cfg.chase.stop + 4);
    expect(now.toys).toBe(world.toys);
  });
});
