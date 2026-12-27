import { art } from './animals/corgi/art';
import { corgi } from './animals/corgi/config';
import { startControls } from './controls';
import { createDrawing } from './draw';
import { createEffects } from './effects';
import { collarOf } from './identity';
import { listen } from './input';
import { gapTo, isOn, lawnFor, nearestOn, newDog, step } from './movement';
import { newMemory, pose } from './pose';
import '@fontsource/dynapuff/500.css';
import './style.css';
import type { Point } from './types';

const $ = (id: string) => document.getElementById(id)!;
const cfg = structuredClone(corgi);
const drawing = createDrawing($('dog'), art);
if (!drawing) $('hint').textContent = 'This browser cannot show the 3D drawing.';
startControls(({ name, collar }) => {
  const { color, label } = collarOf(collar);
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
let dog = newDog(lawn, cfg, k);
const memory = newMemory();
addEventListener('resize', () => {
  const wasOn = isOn(lawn, dog);
  k = sizeNow();
  lawn = lawnNow();
  if (wasOn) dog = { ...dog, ...nearestOn(lawn, dog) }; // it may be far outside a smaller window, so do not make it run back
});
new ResizeObserver(() => { lawn = lawnNow(); }).observe($('controls')); // a panel opened or closed: the dog walks out of its way

const LONGEST_FRAME = 0.05; // after a hidden tab or a stall, carry on from where it was
const STEP = 1 / 120;
let last = performance.now();
let nextSnore = 1; // seconds into a sleep
let onFrame: ((seconds: number) => void) | undefined;

function frame(now: number) {
  const real = (now - last) / 1000;
  const dt = Math.min(Math.max(real, 0), LONGEST_FRAME);
  last = now;
  const { cursor, did } = readInput(dt);
  const before = dog.state;
  dog = step(dog, cursor, lawn, Math.min(dt, STEP), cfg, k, did);
  for (let left = dt - STEP; left > 1e-6; left -= STEP) dog = step(dog, cursor, lawn, Math.min(left, STEP), cfg, k);
  const naming = !$('naming').hidden; // it looks up at the visitor then, so the collar can be seen
  const shape3d = pose(memory, dog, naming ? null : cursor, dt, cfg, k);
  drawing?.draw(dog, shape3d, k);

  if (dog.state === 'happy' && before !== 'happy') effects.hearts(dog, shape3d, k);
  if (dog.state === 'sleep' && dog.time > nextSnore) { effects.snore(dog, shape3d, k); nextSnore = dog.time + 1.7; }
  if (dog.state !== 'sleep') nextSnore = 1;
  const pointer = cursor && onDog(cursor) ? 'pointer' : '';
  if ($('lawn').style.cursor !== pointer) $('lawn').style.cursor = pointer;
  drawing?.keepUp(real);
  if (cursor && drawing && dog.state === 'run') $('hint').classList.add('gone');
  onFrame?.(real);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Add ?tune to the address for the settings panel. It is left out of the normal page so testers see only the dog.
if (new URLSearchParams(location.search).has('tune')) {
  import('./tune').then(({ openPanel }) => { onFrame = openPanel(cfg, corgi, () => dog, () => drawing?.sharpness ?? 0); });
}
if (import.meta.env.DEV) Object.assign(window, { dbg: { get dog() { return dog; }, get lawn() { return lawn; }, cfg, memory, drawing } });
