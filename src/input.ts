import type { Signals } from './behaviour';
import type { Point } from './types';

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};
const MARKER_SPEED = 520;
/** A mouse lying on a desk can report tiny movements. They should not keep the dog awake. */
const REAL_MOVE = 3;

/** Turns mouse, touch and keyboard into one cursor position and what the visitor did. */
export function listen(lawn: HTMLElement, marker: HTMLElement, onAnimal: (p: Point, touch: boolean) => boolean) {
  let cursor: Point | null = null;
  let noticed: Point | null = null;
  let did: Signals = { input: false, petted: false };
  const held = new Set<string>();

  const point = (e: PointerEvent) => {
    if (!e.isPrimary) return;
    cursor = { x: e.clientX, y: e.clientY };
    marker.hidden = true;
    if (e.type === 'pointerdown' || !noticed || Math.hypot(cursor.x - noticed.x, cursor.y - noticed.y) > REAL_MOVE) {
      noticed = cursor;
      did.input = true;
    }
    if (e.type === 'pointerdown' && e.button === 0 && onAnimal(cursor, e.pointerType === 'touch')) did.petted = true;
  };
  lawn.addEventListener('pointerdown', point);
  lawn.addEventListener('pointermove', point);

  lawn.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.toLowerCase() === 'p' && !e.repeat) did = { input: true, petted: true };
    if (!(e.key in ARROWS)) return;
    e.preventDefault();
    held.add(e.key);
    cursor ??= { x: innerWidth / 2, y: innerHeight / 2 };
    marker.hidden = false;
  });
  lawn.addEventListener('keyup', (e) => held.delete(e.key));
  lawn.addEventListener('blur', () => held.clear());

  /** Call once a frame. */
  return (dt: number): { cursor: Point | null; did: Signals } => {
    if (cursor && held.size) {
      let x = 0, y = 0;
      for (const key of held) { x += ARROWS[key][0]; y += ARROWS[key][1]; }
      const d = Math.hypot(x, y) || 1;
      cursor = {
        x: Math.min(Math.max(cursor.x + (x / d) * MARKER_SPEED * dt, 0), innerWidth),
        y: Math.min(Math.max(cursor.y + (y / d) * MARKER_SPEED * dt, 0), innerHeight),
      };
      did.input = true;
    }
    if (cursor && !marker.hidden) marker.style.transform = `translate(${cursor.x}px,${cursor.y}px)`;
    const now = did;
    did = { input: false, petted: false };
    return { cursor, did: now };
  };
}
