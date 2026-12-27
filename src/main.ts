import { art } from './animals/corgi/art';
import { corgi } from './animals/corgi/config';
import { BUSY, type Signals } from './behaviour';
import { startControls } from './controls';
import { createDrawing } from './draw';
import { createEffects } from './effects';
import { collarOf } from './identity';
import { listen } from './input';
import { gapTo, isOn, lawnFor, nearestOn, newDog } from './movement';
import { advance, dropTreat, landing, newToys, refit, throwBall, type Spot } from './play';
import { BALL, newMemory, pose } from './pose';
import { startToybar, type ToyKind } from './toybar';
import { createToys, heldBy, watched } from './toys';
import { SQUASH } from './view';
import '@fontsource/dynapuff/500.css';
import './style.css';
import type { Point } from './types';

const $ = (id: string) => document.getElementById(id)!;
const cfg = structuredClone(corgi);
const drawing = createDrawing($('dog'), art);
const toyDrawing = drawing && createToys($('lawn'));
if (!drawing) {
  $('hint').textContent = 'This browser cannot show the 3D drawing.';
  $('toys').hidden = true; // nobody would fetch the ball
}
startControls(({ name, collar }) => {
  const { color, label } = collarOf(collar);
  toyDrawing?.wear(color);
  drawing?.wear(color, `${name}, a ${cfg.label} with a ${label.toLowerCase()} collar`);
});
const effects = createEffects($('lawn'));
/** Fingers are less exact than a mouse, so a touch may land just outside the dog. */
const onDog = (p: Point, touch = false) => gapTo(p, dog, cfg, k) <= (touch ? 10 : 0);
const readInput = listen($('lawn'), $('marker'), onDog);

const sizeNow = () => (Math.min(innerWidth, innerHeight) < 600 ? cfg.width.phone / cfg.width.desktop : 1);
let k = sizeNow();
/** The lawn ends where the controls begin. */
const lawnNow = () => lawnFor(innerWidth, $('controls').getBoundingClientRect().top, cfg, k);
let lawn = lawnNow();
const measure = () => { lawn = lawnNow(); toys = refit(toys, lawn, cfg, k); };
let dog = newDog(lawn, cfg, k);
let toys = newToys();
let cursor: Point | null = null;
const memory = newMemory();
addEventListener('resize', () => {
  const wasOn = isOn(lawn, dog);
  k = sizeNow();
  measure();
  if (wasOn) dog = { ...dog, ...nearestOn(lawn, dog) }; // it may be far outside a smaller window, so do not make it run back
});
new ResizeObserver(measure).observe($('controls')); // a panel opened or closed: the dog walks out of its way

/** Uses a toy at a place on the grass, or from its button. */
function use(kind: ToyKind, from: Point, onGrass: boolean) {
  if (!drawing) return;
  const before = toys;
  if (kind === 'ball') toys = throwBall(toys, from, cursor, lawn, Math.min(innerWidth, innerHeight), k);
  else toys = dropTreat(toys, from, onGrass ? from : landing(lawn, dog, 120 * k, 320 * k), lawn, cfg, k);
  if (toys === before && kind === 'treat') toybar.refuse(kind);
  hints = 'done';
  $('hint').classList.add('gone');
  $('play-hint').classList.add('gone');
}
const toybar = startToybar((kind, from) => use(kind, from, false));
/** First how to lead the dog, then, after the first chase, how to throw the ball. */
let hints: 'lead' | 'chasing' | 'play' | 'done' = 'lead';

const LONGEST_FRAME = 0.05; // after a hidden tab or a stall, carry on from where it was
const STEP = 1 / 120;
let last = performance.now();
let nextSnore = 1; // seconds into a sleep
let mouth: Spot | null = null;
let lastHearts = -Infinity;
let onFrame: ((seconds: number) => void) | undefined;

function frame(now: number) {
  const real = (now - last) / 1000;
  const dt = Math.min(Math.max(real, 0), LONGEST_FRAME);
  last = now;
  const input = readInput(dt);
  cursor = input.cursor;
  for (const at of input.used) use(toybar.picked, at, true);
  const before = dog.state;
  let did: Signals | undefined = input.did;
  for (let left = dt; left > 1e-6 || did; left -= STEP) {
    ({ dog, toys } = advance({ dog, toys }, cursor, lawn, Math.max(0, Math.min(left, STEP)), cfg, k, did, mouth));
    did = undefined;
  }
  const naming = !$('naming').hidden; // it looks up at the visitor then, so the collar can be seen
  const look = dog.state === 'fetch' ? watched(dog, toys) : naming ? null : cursor;
  const shape3d = pose(memory, dog, look, dt, cfg, k, heldBy(dog, toys, k));
  const [mx, my, mz] = shape3d.mouthAt;
  mouth = { x: dog.x + mx * k, y: dog.y + mz * SQUASH * k, up: Math.max(0, my - BALL) * k };
  drawing?.draw(dog, shape3d, k);
  toyDrawing?.draw(toys, dog, k);

  const petted = dog.state === 'happy' ? before !== 'happy' : input.did.petted && BUSY.has(dog.state) && now - lastHearts > cfg.happyFor * 1000;
  if (petted) { effects.hearts(dog, shape3d, k); lastHearts = now; }
  if (dog.state === 'sleep' && dog.time > nextSnore) { effects.snore(dog, shape3d, k); nextSnore = dog.time + 1.7; }
  if (dog.state !== 'sleep') nextSnore = 1;
  const pointer = cursor && onDog(cursor) ? 'pointer' : '';
  if ($('lawn').style.cursor !== pointer) $('lawn').style.cursor = pointer;
  drawing?.keepUp(real);
  if (hints === 'lead' && cursor && drawing && dog.state === 'run') { hints = 'chasing'; $('hint').classList.add('gone'); }
  if (hints === 'chasing' && (dog.state === 'sit' || dog.state === 'happy')) { hints = 'play'; $('play-hint').hidden = false; }
  onFrame?.(real);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Add ?tune to the address for the settings panel. It is left out of the normal page so testers see only the dog.
if (new URLSearchParams(location.search).has('tune')) {
  import('./tune').then(({ openPanel }) => { onFrame = openPanel(cfg, corgi, () => dog, () => drawing?.sharpness ?? 0); });
}
if (import.meta.env.DEV) Object.assign(window, { dbg: { get dog() { return dog; }, get lawn() { return lawn; }, get toys() { return toys; }, cfg, memory, drawing } });
