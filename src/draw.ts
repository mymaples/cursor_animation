import { LIMBS, type Pose } from './pose';
import type { Point } from './types';
import { PITCH } from './view';

/** Space around the point under the dog, in art units: enough for any direction plus the shadow. */
const BOX = { left: 88, right: 140, up: 142, down: 66 };
const WIDTH = BOX.left + BOX.right, HEIGHT = BOX.up + BOX.down;

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`;

/** For every pixel, walk along the line of sight until it meets the dog, or else the ground and its shadow. */
const fragment = (art: string) => `#version 300 es
precision highp float;
uniform vec2 uOrigin;   // the point under the dog, in pixels from the bottom left
uniform float uUnit;    // art units per pixel
uniform vec4 uA[${LIMBS}], uB[${LIMBS}];
uniform mat3 uHead, uBody;
uniform vec3 uHeadAt, uBodyAt;
uniform vec2 uEars;
uniform vec3 uCollar;
uniform float uBlink, uPant, uJoy, uYawn;
out vec4 result;

float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float limb(vec3 p, vec4 a, vec4 b) {
  vec3 pa = p - a.xyz, ba = b.xyz - a.xyz;
  float t = clamp(dot(pa, ba) / max(dot(ba, ba), .001), 0., 1.);
  return length(pa - ba * t) - mix(a.w, b.w, t);
}
${art}

const float S = ${Math.sin(PITCH).toFixed(5)}, C = ${Math.cos(PITCH).toFixed(5)};
const vec3 VIEW = vec3(0., -S, -C), UP = vec3(0., C, -S), LIGHT = normalize(vec3(-.42, .82, .38));

/** 1 in full light, 0 in full shadow. */
float lit(vec3 p, int steps, float soft) {
  float light = 1., t = 3.;
  for (int i = 0; i < steps && t < 130.; i++) {
    float d = shape(p + LIGHT * t);
    light = min(light, soft * d / t);
    if (light < .02) return 0.;
    t += clamp(d * .8, 2.5, 14.);
  }
  return light;
}

void main() {
  vec2 s = (gl_FragCoord.xy - uOrigin) * uUnit;
  vec3 start = vec3(s.x, 0., 0.) + UP * s.y - VIEW * 110.;
  float t = 0., nearest = 1e3, nearestT = 0.;
  for (int i = 0; i < 44 && t < 230.; i++) {
    float d = shape(start + VIEW * t);
    if (d < nearest) { nearest = d; nearestT = t; }
    if (d < .12) break;
    t += d * .92;
  }

  // Shadow on the grass
  vec3 ground = vec3(s.x, 0., -s.y / S);
  float dark = (1. - lit(ground, 22, 6.)) * .30;
  dark = max(dark, .34 * smoothstep(9., 0., shape(ground + vec3(0., 2., 0.))));
  vec4 back = vec4(vec3(.13, .22, .10) * dark, dark);

  float cover = clamp(1. - (nearest - .12) / uUnit, 0., 1.); // solid where it hit (within .12), then a soft edge one pixel wide
  if (cover <= 0.) { result = back; return; }
  vec3 p = start + VIEW * nearestT;
  p += VIEW * shape(p); p += VIEW * shape(p); // settle exactly on the surface, or rings show up in the shading
  vec2 e = vec2(.35, -.35);
  vec3 n = normalize(e.xyy * shape(p + e.xyy) + e.yyx * shape(p + e.yyx) + e.yxy * shape(p + e.yxy) + e.xxx * shape(p + e.xxx));

  float facing = dot(n, LIGHT) * .5 + .5;
  float light = smoothstep(.18, .92, facing) * mix(.55, 1., lit(p + n * 2., 12, 7.));
  vec3 color = paint(p, n) * mix(vec3(.66, .58, .64), vec3(1.05, 1.03, 1.), light);
  color *= mix(.84, 1., smoothstep(0., 20., p.y));                       // darker near the ground
  color += .10 * pow(1. - max(dot(n, -VIEW), 0.), 3.);                   // soft light round the edge
  result = mix(back, vec4(min(color, 1.), 1.), cover);
}`;

/** Sharpness steps: pixels drawn per screen pixel. It drops a step when the device cannot keep up. */
const SHARPNESS = [2, 1.5, 1];

/** Returns null when the browser has no WebGL 2. */
export function createDrawing(host: HTMLElement, art: string) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false, premultipliedAlpha: true });
  if (!gl) return null;
  host.append(canvas);

  let at: (name: string) => WebGLUniformLocation | null;
  const build = () => {
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment(art)]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      if (import.meta.env.DEV && !gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader));
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    const found = new Map<string, WebGLUniformLocation | null>();
    at = (name) => { if (!found.has(name)) found.set(name, gl.getUniformLocation(program, name)); return found.get(name)!; };
  };
  build();
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', build);

  let collar = [1, 1, 1];
  /** The collar colour as #rrggbb, and the description for people who cannot see the picture. */
  const wear = (color: string, label: string) => {
    collar = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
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
    gl.uniform1f(at('uBlink'), p.blink);
    gl.uniform1f(at('uPant'), p.pant);
    gl.uniform1f(at('uJoy'), p.joy);
    gl.uniform1f(at('uYawn'), p.yawn);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  return { draw, wear, keepUp, get sharpness() { return SHARPNESS[level]; } };
}
