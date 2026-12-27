import type { AnimalConfig, Dog, Point } from './types';
import { turnBetween } from './view';

export type Vec = [number, number, number];

/** Number of rounded limbs passed to the shader. The order is set in pose() and read in the animal's art. */
export const LIMBS = 13;
/** Radius of the ball, in art units. */
export const BALL = 9.5;
/** The middle of a ball in its mouth, in the head's own directions: forward, up, sideways. */
const HOLD: Vec = [27, -16, 0];
/** Seconds to lower the head to the grass. */
const DIP = 0.14;

/**
 * Everything the shader needs. Positions are in art units around the point on the ground under the dog:
 * x is right, y is up and z is towards the viewer.
 */
export interface Pose {
  /** Each limb is a line from a to b with a thickness at each end: x, y, z, radius */
  a: Float32Array; b: Float32Array;
  /** Forward, up and sideways directions of the head and the body, and where they are */
  head: Float32Array; headAt: Vec;
  body: Float32Array; bodyAt: Vec;
  /** How far the ear tips are blown back, and pushed down */
  ears: [number, number];
  /** 0 open, 1 closed */
  blink: number;
  /** 0 normal eyes, 1 smiling eyes */
  joy: number;
  /** How far the mouth is open: 0 closed, 1 the middle of a yawn */
  yawn: number;
  /** 0 mouth closed, 1 tongue out */
  pant: number;
  /** The ball it is picking up or carrying: x, y, z and radius, which is 0 without a ball. The stripe runs round this direction. */
  ball: Float32Array; stripe: Float32Array;
  /** Where the middle of a ball in its mouth would be */
  mouthAt: Vec;
}

/** A ball it has or is just picking up: where it lay, around the point under the dog, and the direction its stripe runs round. */
export interface Held { at: Vec; stripe: Vec }

/** What the pose has to remember from one frame to the next. */
export interface PoseMemory {
  time: number; phase: number; sit: number; yaw: number; lean: number;
  lookYaw: number; lookUp: number; ears: number; earSpeed: number; wag: number; pant: number;
  sleep: number; joy: number; roll: number; dip: number; hold: number;
}
export const newMemory = (): PoseMemory => ({
  time: 0, phase: 0, sit: 0, yaw: 0, lean: 0, lookYaw: 0, lookUp: 0, ears: 0, earSpeed: 0, wag: 0, pant: 0,
  sleep: 0, joy: 0, roll: 0, dip: 0, hold: 0,
});

/** Seconds a yawn lasts. */
const YAWN = 1.5;
const LYING_OR_SITTING = new Set(['sit', 'sleep', 'wake']);

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
const ease = (t: number) => t * t * (3 - 2 * t);
/** Share of the remaining distance to cover this frame, the same at any frame rate. */
const toward = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Share of a step each paw spends on the ground, from walking to full speed. */
const DUTY = [0.62, 0.3] as const;
/** When each paw lands within a step: diagonal pairs at a trot, front and back pairs at a gallop. */
const TROT = [0, 0.5, 0.5, 0] as const;
const GALLOP = [0, 0.12, 0.5, -0.38] as const;

/** Where a paw is within its step: distance along the ground from its resting place, and height above it. */
export function paw(phase: number, duty: number, stride: number): { along: number; up: number } {
  const p = phase - Math.floor(phase);
  if (p < duty) return { along: stride * (0.5 - p / duty), up: 0 };
  const t = (p - duty) / (1 - duty);
  return { along: stride * (ease(t) - 0.5), up: Math.sin(t * Math.PI) };
}

export function pose(m: PoseMemory, dog: Dog, cursor: Point | null, dt: number, cfg: AnimalConfig, k: number, held: Held | null = null): Pose {
  m.time += dt;
  const turned = turnBetween(m.yaw, dog.yaw);
  m.yaw = dog.yaw;
  const turnRate = dt > 0 ? turned / dt : 0;

  // Speed over the ground. Turning on the spot counts too, so it steps round instead of spinning.
  const speed = Math.hypot(dog.vx, dog.vy * 1.25) / k + Math.abs(turnRate) * 14;
  const fast = clamp(speed / cfg.topSpeed, 0, 1);
  const moving = clamp(speed / 60, 0, 1);
  const gallop = ease(clamp((fast - 0.35) / 0.35, 0, 1));
  m.sit = clamp(m.sit + (LYING_OR_SITTING.has(dog.state) ? dt / 0.28 : -dt / 0.12), 0, 1);
  m.sleep = clamp(m.sleep + (dog.state === 'sleep' ? dt / 0.9 : -dt / cfg.rest.wake), 0, 1);
  const happy = dog.state === 'happy';
  // Toys: the head goes down to pick up, put down and eat. While it chews, the head comes up a little and the eyes smile.
  const eating = dog.state === 'eat', chewing = eating && dog.time > 0.36;
  const low = chewing ? 0.45 : eating || dog.state === 'give' || (dog.state === 'pick' && dog.time < cfg.pickFor * 0.65) ? 1 : 0;
  m.dip += clamp(low - m.dip, -dt / (DIP * 1.6), dt / DIP);
  const dip = ease(clamp(m.dip, 0, 1));
  m.hold = !held ? 0 : dog.state === 'pick' ? clamp((dog.time / cfg.pickFor - 0.4) / 0.25, 0, 1) : 1;
  const chew = chewing ? 0.16 * (1 - Math.cos((dog.time - 0.36) * 24)) * clamp((cfg.eatFor - dog.time) * 8, 0, 1) : 0;
  const glad = happy || chewing;
  m.joy = mix(m.joy, glad ? 1 : 0, toward(happy ? 30 : 9, dt));
  m.lean = mix(m.lean, clamp(turnRate * 0.035, -0.3, 0.3) * fast, toward(10, dt));
  const sit = ease(m.sit), sleep = ease(m.sleep);
  const yawned = dog.state === 'sit' ? dog.time - cfg.rest.yawn : -1;
  const yawn = yawned > 0 && yawned < YAWN ? Math.sin((yawned / YAWN) * Math.PI) ** 0.7 : 0;
  const hop = happy ? 17 * Math.abs(Math.sin((dog.time / cfg.happyFor) * Math.PI * 2)) : 0;

  // Steps are counted by distance covered, so a paw on the ground stays where it landed
  const duty = mix(DUTY[0], DUTY[1], fast);
  const stride = mix(12, cfg.stride, fast) * moving;
  const back = dog.state === 'fetch' && dog.vx * Math.cos(dog.yaw) + dog.vy * 1.25 * Math.sin(dog.yaw) < 0; // shuffling into place
  m.phase = (m.phase + ((back ? -speed : speed) * dt) / Math.max(stride / duty, 10)) % 1;
  const beat = m.phase * Math.PI * 2;
  const trotBob = moving * (1 - gallop) * 1.5 * (1 - Math.cos(beat * 2));
  const bob = (shift: number) => trotBob + moving * gallop * 5.5 * (0.5 + Math.sin(beat + shift));
  const stretch = moving * gallop * 4 * Math.sin(beat - 0.4);
  const breath = (1 - moving) * mix(Math.sin(m.time * 2.4) * 0.7, Math.sin(m.time * 1.7) * 1.5, sleep);

  // Points in the dog's own directions: forward, up, sideways
  const cos = Math.cos(dog.yaw), sin = Math.sin(dog.yaw);
  const put = (f: number, u: number, s: number): Vec => {
    const side = s - u * m.lean;
    return [f * cos - side * sin, u + hop, f * sin + side * cos];
  };
  /** Blends between standing, sitting and lying flat. */
  const blend = (stand: number, sitting: number, lying: number) => mix(mix(stand, sitting, sit), lying, sleep);
  const at = (stand: [number, number], sitting: [number, number], lying: [number, number]): [number, number] =>
    [blend(stand[0], sitting[0], lying[0]), blend(stand[1], sitting[1], lying[1])];
  const wag = Math.sin(m.wag) * mix(6, 4, fast) * (1 - sleep) * (1 + m.joy * 0.5);
  const sway = Math.sin(m.wag) * 4 * m.joy; // the whole back end wags
  const rump = at([-26 - stretch, 33 + bob(2.6)], [-17, 19], [-21, 15 + breath]);
  const chest = at([14 + stretch + 3 * dip, 34 + bob(0) + breath - 8 * dip], [9, 43 + breath], [13, 16 + breath]);
  const neck = at([18 + 4 * gallop + 1 * dip, 31 - 7 * gallop - 26 * dip], [11, 31], [25, 5 - breath]);
  const headAt = put(chest[0] + neck[0], chest[1] + neck[1], 0);

  // Look at the cursor, with the face turned a little towards the viewer. At full speed look where it is going.
  let lookYaw = 0, lookUp = 0;
  if (cursor) {
    const dx = (cursor.x - dog.x) / k - headAt[0];
    const dy = (cursor.y - dog.y) / k + headAt[1] * 0.82 - headAt[2] * 0.57;
    if (Math.hypot(dx, dy) > 14) {
      const facing = Math.atan2(Math.max(dy, -30) * 0.8 + Math.abs(dx) * 0.35 + 14, dx);
      const calm = 1 - fast * 0.75;
      lookYaw = clamp(turnBetween(dog.yaw, facing), -1.25, 1.25) * calm;
      lookUp = clamp(Math.atan2(-dy, Math.hypot(dx, 70)), -0.4, 0.65) * (1 - fast);
    }
  }
  if (happy) { lookYaw = turnBetween(dog.yaw, Math.PI / 2) * 0.6; lookUp = 0.3; }
  if (dog.state === 'sleep') { lookYaw = clamp(turnBetween(dog.yaw, Math.PI / 2) * 0.3, -0.35, 0.35); lookUp = 0; }
  lookYaw *= 1 - dip;
  lookUp = mix(lookUp, -0.35, dip);
  // Now and then it tilts its head, first one way and then the other
  const tilting = dog.state === 'sit' && dog.time < cfg.rest.yawn && m.time % 5.3 > 3.6;
  m.roll = mix(m.roll, tilting ? (m.time % 10.6 > 5.3 ? 0.3 : -0.3) : 0, toward(9, dt));
  m.lookYaw = mix(m.lookYaw, lookYaw + clamp(turnRate * 0.05, -0.5, 0.5), toward(11, dt));
  m.lookUp = mix(m.lookUp, lookUp + 0.4 * yawn + 0.22 * Math.min(0, sin) * fast + 0.08 * gallop * Math.sin(beat + 1), toward(dip > 0 ? 24 : 11, dt));
  const hy = dog.yaw + m.lookYaw, cp = Math.cos(m.lookUp);
  const headF: Vec = [Math.cos(hy) * cp, Math.sin(m.lookUp), Math.sin(hy) * cp];
  const level: Vec = [-Math.sin(hy), 0, Math.cos(hy)];
  const upright = cross(level, headF);
  const headS = level.map((v, n) => v * Math.cos(m.roll) + upright[n] * Math.sin(m.roll)) as Vec;

  // Ears trail behind on a small spring
  m.earSpeed += ((13 * fast + (trotBob - 1.5) * moving + 5 * gallop * Math.sin(beat + 2.4) - m.ears) * 240 - m.earSpeed * 15) * dt;
  m.ears = clamp(m.ears + m.earSpeed * dt, -8, 24);
  m.wag += dt * (happy ? 38 : glad || held ? 28 : mix(13, 24, fast));
  const full = !!held || eating; // no room for the tongue
  const panting = !full && (fast > 0.35 || happy);
  m.pant = mix(m.pant, panting ? 1 : 0, toward(panting ? 8 : full ? 22 : 1.6, dt));

  const a = new Float32Array(LIMBS * 4), b = new Float32Array(LIMBS * 4);
  let i = 0;
  const limb = (p: Vec, pr: number, q: Vec, qr: number) => { a.set([...p, pr], i * 4); b.set([...q, qr], i * 4); i++; };

  // 0 body, 1 neck, 2 tail
  limb(put(rump[0], rump[1], sway), 19.5 - 3 * sleep, put(chest[0], chest[1], 0), 18.5 - 2 * sleep);
  limb(put(chest[0] + 5, chest[1] + mix(5, 0, sleep), 0), 15, put(chest[0] + neck[0] - 5, chest[1] + neck[1] - mix(10, 4, Math.max(sleep, dip)), 0), 14.5);
  const tail = at([-16, 7], [-15, -3], [-16, 6]);
  limb(put(rump[0] + tail[0], rump[1] + tail[1], sway + wag * 0.3), 6.5, put(rump[0] + tail[0] - 7, rump[1] + tail[1] + 6, sway + wag), 5);
  // 3, 4 haunches
  for (const s of [1, -1]) {
    limb(put(rump[0] + blend(2, 6, -3), rump[1] - blend(6, 4, 3), sway + mix(10, 11, sleep) * s), 13 - sleep,
      put(rump[0] + blend(3, 11, -9), rump[1] - blend(9, 5, 5), sway + blend(10, 13, 13) * s), 12 - 2 * sleep);
  }
  // 5 to 8 legs: front right, front left, back right, back left. Asleep, all four stretch out flat.
  const feet: Vec[] = [];
  for (let n = 0; n < 4; n++) {
    const front = n < 2, s = n % 2 ? -1 : 1;
    const step = paw(m.phase + mix(TROT[n], GALLOP[n], gallop), duty, stride);
    const f = (front ? blend(20, 20, 47) : blend(-26, 0, -52)) + step.along;
    const u = 6 + step.up * mix(7, 15, fast) * moving;
    const w = (front ? blend(9, 9, 19) : blend(10, 15, 15)) * s;
    const hip = front ? put(chest[0] + blend(3, 3, 6), chest[1] - blend(10, 10, 6), blend(9, 9, 13) * s)
      : put(rump[0] + blend(2, 10, -8), rump[1] - blend(12, 9, 7), sway + blend(10, 14, 13) * s);
    limb(hip, front ? 8 : 8.5, put(f, u, w), 6.3);
    feet.push(put(f + (front ? 3.5 : mix(3.5, -3.5, sleep)), u - 0.5, w));
  }
  // 9 to 12 paws
  for (const f of feet) limb(f, 7, f, 7);

  const backAt = put(rump[0], rump[1], 0), frontAt = put(chest[0], chest[1], 0);
  const along = frontAt.map((v, n) => v - backAt[n]) as Vec;
  const length = Math.hypot(...along);
  const bodyF = along.map((v) => v / length) as Vec;
  const bodyS: Vec = [-sin, 0, cos];
  const headU = cross(headS, headF);
  const inHead = (v: Vec): Vec => [0, 1, 2].map((n) => headF[n] * v[0] + headU[n] * v[1] + headS[n] * v[2]) as Vec;
  const mouthAt = inHead(HOLD).map((v, n) => v + headAt[n]) as Vec;
  const grip = ease(m.hold);
  const stripe = held ? inHead([0.35, 0.8, 0.48]).map((v, n) => mix(held.stripe[n], v, grip)) : [0, 1, 0];
  return {
    a, b,
    head: new Float32Array([...headF, ...headU, ...headS]), headAt,
    body: new Float32Array([...bodyF, ...cross(bodyS, bodyF), ...bodyS]), bodyAt: backAt.map((v, n) => (v + frontAt[n]) / 2) as Vec,
    ears: [m.ears, Math.max(0, m.ears) * 0.45],
    blink: Math.max(sleep, Math.min(1, yawn * 1.8), m.time % 3.7 < 0.13 ? 1 : 0),
    joy: m.joy,
    yawn: Math.max(yawn, chew, m.hold * 0.3),
    pant: m.pant,
    ball: new Float32Array(held ? [...held.at.map((v, n) => mix(v, mouthAt[n], grip)), BALL] : [0, 0, 0, 0]),
    stripe: new Float32Array(stripe.map((v) => v / (Math.hypot(...stripe) || 1))),
    mouthAt,
  };
}
