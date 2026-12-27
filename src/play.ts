import type { Signals } from './behaviour';
import { nearestOn, step } from './movement';
import type { AnimalConfig, Dog, Errand, Lawn, Point, State } from './types';
import { SQUASH } from './view';

/** A place on the ground, and a height above it in window pixels. */
export interface Spot extends Point { up: number }

interface Toy {
  /** Counts up with every toy used. The dog sees to the lowest number first. */
  used: number;
  from: Spot;
  /** Where it comes to rest. The mouth can always reach it. */
  to: Point;
  /** How high it flies on the way, and seconds until it first touches the grass */
  high: number;
  lasts: number;
  /** Seconds since it was thrown or dropped */
  time: number;
}
export interface Ball extends Toy { phase: 'thrown' | 'held' | 'dropped' }
export interface Treat extends Toy {
  /** Which way it lies, in radians */
  turn: number;
}
export interface Toys { ball: Ball | null; treats: readonly Treat[]; count: number }
export interface World { dog: Dog; toys: Toys }

export const MOST_TREATS = 5;
/** Seconds a dropped ball lies there, then how long it takes to fade */
const LIES = 3, FADES = 0.5;
/** Seconds into a meal when the treat is gone from the grass */
const BITE = 0.3;
/** A throw and two small bounces: how much of the way each covers, and how long it lasts compared with the throw */
const COVERS = [0.8, 0.15, 0.05], LASTS = [1, 0.4, 0.22];
const TOTAL = LASTS.reduce((a, b) => a + b);

const HOLDING: ReadonlySet<State> = new Set<State>(['pick', 'carry', 'give']);

export const newToys = (): Toys => ({ ball: null, treats: [], count: 0 });

const landed = (toy: Toy) => toy.time >= toy.lasts * TOTAL;

/** Where a flying, bouncing or resting toy is now. */
export function whereIs(toy: Toy): Spot {
  if (landed(toy)) return { ...toy.to, up: 0 };
  let t = toy.time / toy.lasts, i = 0, way = 0;
  while (t > LASTS[i]) { t -= LASTS[i]; way += COVERS[i]; i++; }
  t /= LASTS[i];
  way += COVERS[i] * t;
  const arc = 4 * t * (1 - t);
  return {
    x: toy.from.x + (toy.to.x - toy.from.x) * way,
    y: toy.from.y + (toy.to.y - toy.from.y) * way,
    up: i === 0 ? toy.high * arc + toy.from.up * (1 - t * t) : (toy.high + toy.from.up) * LASTS[i] ** 2 * arc,
  };
}
/** 1 until a dropped ball starts to fade, 0 when it is gone. */
export const fading = (ball: Ball) => (ball.phase === 'dropped' ? Math.min(Math.max(1 - (ball.time - LIES) / FADES, 0), 1) : 1);

/** The nearest place on the grass that the mouth can reach from the lawn. */
export function reachable(p: Point, lawn: Lawn, cfg: AnimalConfig, k: number): Point {
  const feet = nearestOn(lawn, p);
  const dx = p.x - feet.x, dy = p.y - feet.y;
  const f = Math.min(1, (cfg.reach * k) / (Math.hypot(dx, dy / SQUASH) || 1));
  return { x: feet.x + dx * f, y: Math.min(feet.y + dy * f, lawn.bottom) };
}

/** A random place on the lawn between `least` and `most` from a point, or the farthest there is when the lawn is too small. */
export function landing(lawn: Lawn, from: Point, least: number, most: number, random = Math.random): Point {
  const { left, right, top, bottom } = lawn;
  const far = (p: Point) => Math.hypot(p.x - from.x, p.y - from.y);
  let best: Point = { x: from.x < (left + right) / 2 ? right : left, y: from.y < (top + bottom) / 2 ? bottom : top };
  for (let i = 0; i < 60; i++) {
    const p = { x: left + random() * (right - left), y: top + random() * (bottom - top) };
    if (far(p) >= least && far(p) <= most) return p;
    if (far(p) >= least && far(p) < far(best)) best = p;
  }
  return best;
}

/** Throws the ball away from `back`, where the dog will bring it, or from the middle of the lawn. Changes nothing while a ball is in play. */
export function throwBall(toys: Toys, from: Point, back: Point | null, lawn: Lawn, shorterSide: number, k: number, random = Math.random): Toys {
  if (toys.ball && toys.ball.phase !== 'dropped') return toys;
  const to = landing(lawn, back ?? { x: (lawn.left + lawn.right) / 2, y: (lawn.top + lawn.bottom) / 2 }, 0.4 * shorterSide, 0.8 * shorterSide, random);
  const far = Math.hypot(to.x - from.x, to.y - from.y);
  const ball: Ball = {
    phase: 'thrown', used: toys.count, from: { ...from, up: 0 }, to, time: 0,
    high: 50 * k + far * 0.15, lasts: Math.min(Math.max(far / 1000, 0.45), 0.8),
  };
  return { ...toys, ball, count: toys.count + 1 };
}

/** Drops a treat, or tosses it when the two places are apart. Changes nothing when the lawn has enough of them. */
export function dropTreat(toys: Toys, from: Point, to: Point, lawn: Lawn, cfg: AnimalConfig, k: number, random = Math.random): Toys {
  if (toys.treats.length >= MOST_TREATS) return toys;
  const spot = reachable(to, lawn, cfg, k);
  const far = Math.hypot(spot.x - from.x, spot.y - from.y);
  const treat: Treat = {
    used: toys.count, from: { ...from, up: 30 * k }, to: spot, time: 0,
    high: far * 0.2, lasts: Math.min(0.16 + far / 1200, 0.7), turn: random() * Math.PI,
  };
  return { ...toys, treats: [...toys.treats, treat], count: toys.count + 1 };
}

/** The lawn has changed size: move the toys to where the dog can still reach them. */
export function refit(toys: Toys, lawn: Lawn, cfg: AnimalConfig, k: number): Toys {
  const fit = <T extends Toy>(toy: T): T => ({ ...toy, to: reachable(toy.to, lawn, cfg, k) });
  return { ...toys, ball: toys.ball && fit(toys.ball), treats: toys.treats.map(fit) };
}

/** What the dog has to see to first. */
function errandOf({ ball, treats }: Toys): Errand | null {
  const treat = treats[0];
  if (ball && ball.phase !== 'dropped' && !(treat && treat.used < ball.used)) return { kind: ball.phase === 'held' ? 'bring' : 'ball', spot: ball.to, ready: landed(ball) };
  return treat ? { kind: 'treat', spot: treat.to, ready: landed(treat) } : null;
}

/** Moves the dog and the toys on by dt seconds. `mouth` is where the ball was last drawn in its mouth, so that it falls from there. */
export function advance({ dog: before, toys }: World, cursor: Point | null, lawn: Lawn, dt: number, cfg: AnimalConfig, k: number, did?: Signals, mouth?: Spot | null): World {
  const dog = step(before, cursor, lawn, dt, cfg, k, did, errandOf(toys));
  let { ball, treats } = toys;
  if (!ball && !treats.length) return { dog, toys };

  if (ball) {
    ball = { ...ball, time: ball.time + dt };
    if (ball.phase === 'thrown' && dog.state === 'pick') ball = { ...ball, phase: 'held' };
    else if (ball.phase === 'held' && !HOLDING.has(dog.state)) {
      const ahead = (d: number, from: Point) => ({ x: from.x + Math.cos(dog.yaw) * d * k, y: from.y + Math.sin(dog.yaw) * SQUASH * d * k });
      const from = mouth ?? { ...ahead(cfg.reach, dog), up: 0 };
      ball = { ...ball, phase: 'dropped', time: 0, from, to: reachable(ahead(14, from), lawn, cfg, k), high: 0, lasts: 0.16 };
    } else if (ball.phase === 'dropped' && fading(ball) === 0) ball = null;
  }
  treats = treats.map((treat) => ({ ...treat, time: treat.time + dt }));
  if (dog.state === 'eat' && dog.time >= BITE && before.time < BITE) treats = treats.slice(1);
  return { dog, toys: { ...toys, ball, treats } };
}
