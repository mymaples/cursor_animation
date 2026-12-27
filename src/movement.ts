import { ARRIVED, decide, type Signals } from './behaviour';
import type { AnimalConfig, Dog, Errand, Lawn, Place, Point, Side, State } from './types';
import { groundAngle, SQUASH, turnBetween } from './view';

const NOTHING: Signals = { input: false, petted: false };
/** At rest it turns this far away from the cursor and towards the viewer, so its face can be seen. */
const TOWARDS_VIEWER = 0.6;
/** Putting the ball down it aims at the cursor, so it turns away less. */
const WHEN_GIVING = 0.25;
/** Facing the visitor, but not quite straight on: this far round from the right, or the same from the left. */
const TO_VISITOR = 0.95;
/** At rest it only turns its body when the cursor is this far round; for less, it turns its head. */
const WORTH_TURNING = 0.9;
/** States in which it turns its body to follow the cursor. */
const AWAKE = new Set(['stand', 'sit', 'give']);
/** States in which it runs somewhere. */
const MOVING: ReadonlySet<State> = new Set<State>(['run', 'fetch', 'carry']);
/** This close to a toy it faces the toy and shuffles into place, backwards if it has to, instead of turning round twice. */
const SHUFFLE = 40;
const BACKWARDS = 220;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

export function lawnFor(width: number, height: number, cfg: AnimalConfig, k: number): Lawn {
  const pad = 8;
  const half = (cfg.width.desktop / 2) * k + pad;
  const top = (cfg.hit.up + cfg.hit.ry + 24) * k + pad;
  return { left: half, right: Math.max(half, width - half), top, bottom: Math.max(top, height - pad - 4) }; // at least one point, even in a tiny window
}

/** Allows for rounding, so a dog that stops exactly on the edge counts as inside. */
const ALMOST = 0.5;
export const isOn = (lawn: Lawn, p: Point) =>
  p.x >= lawn.left - ALMOST && p.x <= lawn.right + ALMOST && p.y >= lawn.top - ALMOST && p.y <= lawn.bottom + ALMOST;
export const nearestOn = (lawn: Lawn, p: Point): Point => ({ x: clamp(p.x, lawn.left, lawn.right), y: clamp(p.y, lawn.top, lawn.bottom) });

/** Starts just outside the window, on the left. */
export function newDog(lawn: Lawn, cfg: AnimalConfig, k: number): Dog {
  return {
    x: -cfg.width.desktop * k, y: (lawn.top + lawn.bottom) / 2, vx: 0, vy: 0,
    state: 'run', time: 0, yaw: 0, turning: false, side: 1, place: null,
  };
}

/** Distance from the cursor to the nearest edge of the clickable area; 0 when the cursor is on the dog. */
export function gapTo(cursor: Point, dog: Point, cfg: AnimalConfig, k: number): number {
  const dx = cursor.x - dog.x;
  const dy = cursor.y - (dog.y - cfg.hit.up * k);
  const d = Math.hypot(dx, dy);
  if (d === 0) return 0;
  const radius = k / Math.hypot(dx / d / cfg.hit.rx, dy / d / cfg.hit.ry);
  return Math.max(0, d - radius);
}

/** Where to stop: beside the cursor, with the cursor in front of the nose, and always on the lawn. */
export function goalFor(cursor: Point | null, dog: Dog, lawn: Lawn, cfg: AnimalConfig, k: number): Point {
  if (!cursor) return { x: (lawn.left + lawn.right) / 2, y: (lawn.top + lawn.bottom) / 2 };
  const reach = (cfg.chase.stop + cfg.hit.rx) * k;
  const fits = (s: Side) => { const x = cursor.x - s * reach; return x >= lawn.left && x <= lawn.right; };
  const other = -dog.side as Side;
  const side = !fits(dog.side) && fits(other) ? other : dog.side;
  return {
    x: clamp(cursor.x - side * reach, lawn.left, lawn.right),
    y: clamp(cursor.y + cfg.noseUp * k, lawn.top, lawn.bottom),
  };
}

/** Where to stand so that its mouth reaches the spot: close by, without much turning, and rather not with its back to the viewer. */
export function placeFor(spot: Point, dog: Dog, lawn: Lawn, cfg: AnimalConfig, k: number): Place {
  const reach = cfg.reach * k;
  const inward = nearestOn(lawn, spot);
  const angles = [groundAngle(spot.x - dog.x, spot.y - dog.y), dog.yaw, groundAngle(spot.x - inward.x, spot.y - inward.y)];
  for (let i = 0; i < 16; i++) angles.push((i * Math.PI) / 8);
  let best: Place | null = null, least = Infinity;
  for (const yaw of angles) {
    const at = { x: spot.x - Math.cos(yaw) * reach, y: spot.y - Math.sin(yaw) * SQUASH * reach };
    if (!isOn(lawn, at)) continue;
    const away = Math.hypot(at.x - dog.x, (at.y - dog.y) / SQUASH) / k;
    const heading = away > SHUFFLE ? groundAngle(at.x - dog.x, at.y - dog.y) : dog.yaw;
    const cost = away + 25 * Math.abs(turnBetween(heading, yaw)) + 30 * Math.max(0, -Math.sin(yaw));
    if (cost < least) { least = cost; best = { ...nearestOn(lawn, at), yaw, spot }; }
  }
  return best ?? { ...inward, yaw: dog.yaw, spot }; // no room in a tiny window, so it eats where it stands
}

/** Faces the cursor, but swung round towards the viewer. */
function restingAngle(cursor: Point, dog: Dog, cfg: AnimalConfig, k: number): number {
  const giving = dog.state === 'give';
  const direct = groundAngle(cursor.x - dog.x, cursor.y - (giving ? dog.y : dog.y - cfg.noseUp * k));
  const most = giving ? WHEN_GIVING : TOWARDS_VIEWER;
  return direct + clamp(turnBetween(direct, Math.PI / 2), -most, most);
}

/** Moves the dog on by dt seconds. k is the size of the animal: 1 on desktops, less on phones. */
export function step(prev: Dog, cursor: Point | null, lawn: Lawn, dt: number, cfg: AnimalConfig, k: number, did: Signals = NOTHING, errand: Errand | null = null): Dog {
  const dog = { ...prev };
  const dx = cursor ? cursor.x - dog.x : 0;
  if (Math.abs(dx) > 60 * k) dog.side = Math.sign(dx) as Side;

  if (!errand || errand.kind === 'bring') dog.place = null;
  else if (!dog.place || dog.place.spot.x !== errand.spot.x || dog.place.spot.y !== errand.spot.y || !isOn(lawn, dog.place)) dog.place = placeFor(errand.spot, dog, lawn, cfg, k);
  const { place } = dog;
  const goal = place ?? goalFor(cursor, dog, lawn, cfg, k);
  const gx = goal.x - dog.x;
  const gy = goal.y - dog.y;
  const toGoal = Math.hypot(gx, gy);
  const gap = cursor ? gapTo(cursor, dog, cfg, k) / k : Infinity;
  Object.assign(dog, decide(dog, {
    ...did,
    gap,
    toGoal: toGoal / k,
    speed: Math.hypot(dog.vx, dog.vy) / k,
    outside: !isOn(lawn, prev),
    errand: errand?.kind ?? null,
    there: !!place && errand!.ready && toGoal <= ARRIVED * k && Math.abs(turnBetween(dog.yaw, place.yaw)) < 0.06,
    turning: dog.turning,
  }, dt, cfg));
  if (dog.state !== prev.state) dog.turning = dog.state === 'happy' || dog.state === 'give' || (dog.state === 'stand' && MOVING.has(prev.state));
  const moving = MOVING.has(dog.state);
  const shuffling = dog.state === 'fetch' && toGoal < SHUFFLE * k;

  // Turn to face the way it is going, or the cursor once it has stopped. When petted, or with no cursor yet, turn to the visitor.
  let facing = dog.yaw;
  if (shuffling) facing = place!.yaw;
  else if (moving) { if (toGoal > 6 * k) facing = groundAngle(gx, gy); }
  else if (dog.state === 'happy' || (!cursor && AWAKE.has(dog.state))) facing = Math.cos(dog.yaw) >= 0 ? TO_VISITOR : Math.PI - TO_VISITOR;
  else if (cursor && gap > 0 && AWAKE.has(dog.state)) facing = restingAngle(cursor, dog, cfg, k);
  const off = turnBetween(dog.yaw, facing);
  if (!moving && Math.abs(off) > WORTH_TURNING) dog.turning = true;
  if (moving || dog.turning) {
    const most = cfg.turnSpeed * dt;
    dog.yaw = turnBetween(0, dog.yaw + Math.min(Math.max(off * Math.min(1, 16 * dt), -most), most));
    if (!moving && Math.abs(off) < 0.03) dog.turning = false;
  }

  // The speed it wants, and how quickly it can get there. It turns first and then runs, so it never runs backwards.
  let wx = 0, wy = 0;
  if (moving && toGoal > 0) {
    const ready = 0.15 + 0.85 * Math.max(0, Math.cos(off));
    const top = !shuffling ? cfg.topSpeed * ready : Math.cos(groundAngle(gx, gy) - dog.yaw) > 0 ? cfg.topSpeed : BACKWARDS;
    const speed = Math.min(top * k, Math.sqrt(2 * cfg.brake * k * toGoal), toGoal / dt);
    wx = (gx / toGoal) * speed;
    wy = (gy / toGoal) * speed;
  }
  const ex = wx - dog.vx;
  const ey = wy - dog.vy;
  const change = Math.hypot(ex, ey);
  const most = cfg.grip * k * dt;
  const f = change > most ? most / change : 1;
  dog.vx += ex * f;
  dog.vy += ey * f;
  dog.x += dog.vx * dt;
  dog.y += dog.vy * dt;

  // Once on the lawn it cannot leave. From outside it runs in, see decide().
  if (isOn(lawn, prev)) {
    const { x, y } = nearestOn(lawn, dog);
    if (x !== dog.x) { dog.x = x; dog.vx = 0; }
    if (y !== dog.y) { dog.y = y; dog.vy = 0; }
  }
  return dog;
}
