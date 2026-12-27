import { LIMBS, type Pose } from './pose';
import type { Point } from './types';
import { fragment, rgb, startProgram } from './shader';

/** Space around the point under the dog, in art units: enough for any direction plus the shadow. */
const BOX = { left: 88, right: 140, up: 142, down: 66 };
const WIDTH = BOX.left + BOX.right, HEIGHT = BOX.up + BOX.down;

/** The parts of the dog that move, from pose.ts. The rest is in the animal's art. */
const PARTS = `
uniform vec4 uA[${LIMBS}], uB[${LIMBS}];
uniform mat3 uHead, uBody;
uniform vec3 uHeadAt, uBodyAt;
uniform vec2 uEars;
uniform float uBlink, uPant, uJoy, uYawn;
`;

/** Sharpness steps: pixels drawn per screen pixel. It drops a step when the device cannot keep up. */
const SHARPNESS = [2, 1.5, 1];

/** Returns null when the browser has no WebGL 2. */
export function createDrawing(host: HTMLElement, art: string) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  const program = startProgram(canvas, fragment(PARTS + art, true));
  if (!program) return null;
  const { gl, at } = program;
  host.append(canvas);

  let collar = [1, 1, 1];
  /** The collar colour as #rrggbb, and the description for people who cannot see the picture. */
  const wear = (color: string, label: string) => {
    collar = rgb(color);
    canvas.setAttribute('aria-label', label);
  };

  let level = 0, late = 0;
  /** Give it the real time since the last frame. */
  const keepUp = (seconds: number) => {
    if (seconds > 0.25) return; // the tab was hidden
    late = Math.max(0, late + (seconds > 0.021 ? 1 : -0.35));
    if (late > 24 && level < SHARPNESS.length - 1) { level++; late = 0; }
  };

  const draw = (dog: Point, p: Pose, k: number) => {
    const ratio = Math.max(1, Math.min(devicePixelRatio, 2));
    const scale = level === 0 ? 2 : Math.min(ratio, SHARPNESS[level]);
    const w = Math.ceil(WIDTH * k * scale), h = Math.ceil(HEIGHT * k * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
      canvas.style.width = `${w / scale}px`; canvas.style.height = `${h / scale}px`;
      gl.viewport(0, 0, w, h);
    }
    // Keep the canvas on whole screen pixels and move the dog inside it, so it stays sharp while moving
    const left = Math.round((dog.x - BOX.left * k) * devicePixelRatio) / devicePixelRatio;
    const top = Math.round((dog.y - BOX.up * k) * devicePixelRatio) / devicePixelRatio;
    canvas.style.transform = `translate(${left}px,${top}px)`;
    gl.uniform2f(at('uOrigin'), (dog.x - left) * scale, h - (dog.y - top) * scale);
    gl.uniform1f(at('uUnit'), 1 / (k * scale));
    gl.uniform4fv(at('uA'), p.a);
    gl.uniform4fv(at('uB'), p.b);
    gl.uniformMatrix3fv(at('uHead'), false, p.head);
    gl.uniformMatrix3fv(at('uBody'), false, p.body);
    gl.uniform3fv(at('uHeadAt'), p.headAt);
    gl.uniform3fv(at('uBodyAt'), p.bodyAt);
    gl.uniform2fv(at('uEars'), p.ears);
    gl.uniform3fv(at('uCollar'), collar);
    gl.uniform4fv(at('uBall'), p.ball);
    gl.uniform3fv(at('uStripe'), p.stripe);
    gl.uniform1f(at('uBlink'), p.blink);
    gl.uniform1f(at('uPant'), p.pant);
    gl.uniform1f(at('uJoy'), p.joy);
    gl.uniform1f(at('uYawn'), p.yawn);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  return { draw, wear, keepUp, get sharpness() { return SHARPNESS[level]; } };
}
