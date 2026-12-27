import { fading, whereIs, type Ball, type Toys, type Treat } from './play';
import { BALL, type Held, type Vec } from './pose';
import { fragment, rgb, startProgram } from './shader';
import type { Dog, Point } from './types';
import { PITCH, SQUASH } from './view';

/** Space around the point under a toy, in art units. */
const HALF = 18, ABOVE = 24, BELOW = 14;
const WIDTH = HALF * 2, HEIGHT = ABOVE + BELOW;
/** Spinning as fast as it really would, the stripe is only a flicker. */
const SPIN = 0.3;

/** A biscuit in the shape of a bone, lying flat. */
const TREAT = /* glsl */ `
uniform float uTurn;
float shape(vec3 p) {
  if (uBall.w > 0.) return 1e3;
  float c = cos(uTurn), s = sin(uTurn);
  vec3 b = abs(vec3(c * p.x + s * p.z, p.y - 3.6, c * p.z - s * p.x));
  float knobs = length((b - vec3(9., 0., 3.7)) * vec3(1., 1.2, 1.)) - 4.6;
  return smin(limb(b, vec4(0., 0., 0., 3.5), vec4(9., 0., 0., 3.5)), knobs, 2.) * .9;
}
vec3 paint(vec3 p, vec3 n) { return mix(vec3(.72, .43, .20), vec3(.93, .66, .36), smoothstep(.1, .9, n.y)); }
`;

/** The direction the ball's stripe runs round, after rolling this far from where it was thrown. */
export function stripeOf(ball: Ball, k: number): Vec {
  const dx = ball.to.x - ball.from.x, dy = (ball.to.y - ball.from.y) / SQUASH;
  const far = Math.hypot(dx, dy) || 1;
  const f: Vec = [dx / far, 0, dy / far];
  const now = whereIs(ball);
  const angle = 1 + (SPIN * Math.hypot(now.x - ball.from.x, (now.y - ball.from.y) / SQUASH)) / (BALL * k);
  const c = Math.cos(angle) * 0.9, s = Math.sin(angle) * 0.9;
  return [f[0] * c - f[2] * 0.44, s, f[2] * c + f[0] * 0.44];
}

/** The ball in the dog's mouth, or on its way there. */
export function heldBy(dog: Dog, { ball }: Toys, k: number): Held | null {
  if (ball?.phase !== 'held') return null;
  return { at: [(ball.to.x - dog.x) / k, BALL, (ball.to.y - dog.y) / k / SQUASH], stripe: stripeOf(ball, k) };
}
/** Where on the screen the toy is that the dog is running to. */
export function watched({ place }: Dog, { ball }: Toys): Point | null {
  if (!place || !ball || ball.to.x !== place.spot.x || ball.to.y !== place.spot.y) return place?.spot ?? null;
  const { x, y, up } = whereIs(ball);
  return { x, y: y - up * Math.cos(PITCH) };
}

/** Draws the ball and the treats that lie on the grass or fly over it. A ball in the mouth is drawn with the dog. */
export function createToys(host: HTMLElement) {
  const press = document.createElement('canvas'); // every picture is made here and then copied
  const shown = new Map<number, { el: HTMLElement; canvas: HTMLCanvasElement; picture: string }>();
  const program = startProgram(press, fragment(TREAT, false), () => { for (const toy of shown.values()) toy.picture = ''; });
  if (!program) return null;
  const { gl, at } = program;
  let color = '#ffffff';

  const add = (id: number) => {
    const el = document.createElement('div'), canvas = document.createElement('canvas');
    el.className = 'toy';
    el.innerHTML = '<i></i>';
    el.append(canvas);
    host.append(el);
    const toy = { el, canvas, picture: '' };
    shown.set(id, toy);
    return toy;
  };

  function place(toy: Ball | Treat, dog: Point, k: number) {
    const { el, canvas, picture } = shown.get(toy.used) ?? add(toy.used);
    const ball = 'phase' in toy, { x, y, up } = whereIs(toy);
    el.style.transform = `translate(${x}px,${y}px)`;
    el.style.zIndex = y > dog.y ? '2' : '0'; // the dog is 1
    el.style.opacity = ball ? String(fading(toy)) : '';
    canvas.style.transform = `translate(${-HALF * k}px,${-ABOVE * k - up * Math.cos(PITCH)}px)`;
    // The higher it is, the farther away, the larger and the fainter its shadow, with the light from the upper left
    const shadow = el.firstElementChild as HTMLElement, high = up / k;
    shadow.style.cssText = `width:${(ball ? 22 : 30) * k}px;height:${(ball ? 13 : 17) * k}px;opacity:${1 / (1 + high * 0.02)};`
      + `transform:translate(-50%,-50%) translate(${(4 + high * 0.5) * k}px,${(-1 - high * 0.27) * k}px) scale(${1 + high * 0.006})`;

    const scale = Math.max(1, Math.min(devicePixelRatio, 2)) * 1.5;
    const stripe = ball ? stripeOf(toy, k) : null;
    const wanted = [k, scale, ...(stripe ? [color, ...stripe.map((v) => v.toFixed(2))] : [])].join();
    if (picture === wanted) return; // a treat never changes, and neither does a ball at rest
    shown.get(toy.used)!.picture = wanted;
    const w = Math.ceil(WIDTH * k * scale), h = Math.ceil(HEIGHT * k * scale);
    for (const c of [press, canvas]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    canvas.style.width = `${w / scale}px`; canvas.style.height = `${h / scale}px`;
    gl.viewport(0, 0, w, h);
    gl.uniform2f(at('uOrigin'), HALF * k * scale, h - ABOVE * k * scale);
    gl.uniform1f(at('uUnit'), 1 / (k * scale));
    gl.uniform3fv(at('uCollar'), rgb(color));
    gl.uniform4f(at('uBall'), 0, BALL, 0, ball ? BALL : 0);
    if (stripe) gl.uniform3fv(at('uStripe'), stripe);
    else gl.uniform1f(at('uTurn'), (toy as Treat).turn);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const to = canvas.getContext('2d')!;
    to.clearRect(0, 0, w, h);
    to.drawImage(press, 0, 0);
  }

  return {
    /** The ball has the colour of the collar. */
    wear(collar: string) { color = collar; },
    draw({ ball, treats }: Toys, dog: Point, k: number) {
      const out: (Ball | Treat)[] = ball && ball.phase !== 'held' ? [ball, ...treats] : [...treats];
      for (const [id, { el }] of shown) if (!out.some((toy) => toy.used === id)) { el.remove(); shown.delete(id); }
      for (const toy of out) place(toy, dog, k);
    },
  };
}
