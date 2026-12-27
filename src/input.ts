import type { Signals } from './behaviour';
import type { Point } from './types';

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};
const MARKER_SPEED = 520;
/** A mouse lying on a desk can report tiny movements. They should not keep the dog awake. */
const REAL_MOVE = 3;
/** A touch that is longer (ms) or moves farther (px) leads the dog. A shorter one is a tap. */
const TAP = { time: 300, move: 10 };

/** Turns mouse, touch and keyboard into one cursor position, what the visitor did, and where they want to use a toy. */
export function listen(lawn: HTMLElement, marker: HTMLElement, onAnimal: (p: Point, touch: boolean) => boolean) {
  let cursor: Point | null = null;
  let noticed: Point | null = null;
  let did: Signals = { input: false, petted: false };
  /** Places on the grass where a toy is to be used */
  let used: Point[] = [];
  let touched: { at: Point; time: number } | null = null;
  const held = new Set<string>();

  const point = (e: PointerEvent) => {
    if (!e.isPrimary) return;
    cursor = { x: e.clientX, y: e.clientY };
    marker.hidden = true;
    if (e.type === 'pointerdown' || !noticed || Math.hypot(cursor.x - noticed.x, cursor.y - noticed.y) > REAL_MOVE) {
      noticed = cursor;
      did.input = true;
    }
    if (e.type !== 'pointerdown' || e.button !== 0) return;
    touched = null;
    if (onAnimal(cursor, e.pointerType === 'touch')) did.petted = true;
    else if (e.pointerType === 'mouse') used.push(cursor);
    else touched = { at: cursor, time: e.timeStamp };
  };
  lawn.addEventListener('pointerdown', point);
  lawn.addEventListener('pointermove', point);
  lawn.addEventListener('pointerup', (e) => {
    if (!e.isPrimary || !touched) return;
    const { at, time } = touched;
    touched = null;
    if (e.timeStamp - time <= TAP.time && Math.hypot(e.clientX - at.x, e.clientY - at.y) <= TAP.move) used.push(at);
  });
  lawn.addEventListener('pointercancel', () => { touched = null; });

  lawn.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.toLowerCase() === 'p' && !e.repeat) did = { input: true, petted: true };
    const use = e.key === 'Enter' || e.key === ' ';
    if (!use && !(e.key in ARROWS)) return;
    e.preventDefault();
    cursor ??= { x: innerWidth / 2, y: innerHeight / 2 };
    marker.hidden = false;
    if (!use) held.add(e.key);
    else if (!e.repeat) { used.push(cursor); did.input = true; }
  });
  lawn.addEventListener('keyup', (e) => held.delete(e.key));
  lawn.addEventListener('blur', () => held.clear());

  /** Call once a frame. */
  return (dt: number): { cursor: Point | null; did: Signals; used: Point[] } => {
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
    const now = { cursor, did, used };
    did = { input: false, petted: false };
    used = [];
    return now;
  };
}
