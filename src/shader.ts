import { PITCH } from './view';

/** The camera, the light and the ball, shared by the dog and the toys so that they look alike. */

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`;

/**
 * For every pixel, walk along the line of sight until it meets something, or else the ground and the shadow on it.
 * `art` provides shape(p), the distance from a point to the surface, and paint(p, n), the colour there.
 */
export const fragment = (art: string, shadow: boolean) => `#version 300 es
precision highp float;
uniform vec2 uOrigin;   // the point on the ground in the middle, in pixels from the bottom left
uniform float uUnit;    // art units per pixel
uniform vec3 uCollar;
uniform vec4 uBall;     // middle and radius, which is 0 without a ball
uniform vec3 uStripe;   // the stripe runs round this direction
out vec4 result;

float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float limb(vec3 p, vec4 a, vec4 b) {
  vec3 pa = p - a.xyz, ba = b.xyz - a.xyz;
  float t = clamp(dot(pa, ba) / max(dot(ba, ba), .001), 0., 1.);
  return length(pa - ba * t) - mix(a.w, b.w, t);
}
float ball(vec3 p) { return uBall.w > 0. ? length(p - uBall.xyz) - uBall.w : 1e3; }
vec3 ballColor(vec3 p) { return mix(vec3(1., .965, .91), uCollar, smoothstep(-.6, .6, abs(dot(p - uBall.xyz, uStripe)) - uBall.w * .27)); }
${art}
float scene(vec3 p) { return min(shape(p), ball(p)); }

const float S = ${Math.sin(PITCH).toFixed(5)}, C = ${Math.cos(PITCH).toFixed(5)};
const vec3 VIEW = vec3(0., -S, -C), UP = vec3(0., C, -S), LIGHT = normalize(vec3(-.42, .82, .38));

/** 1 in full light, 0 in full shadow. */
float lit(vec3 p, int steps, float soft) {
  float light = 1., t = 3.;
  for (int i = 0; i < steps && t < 130.; i++) {
    float d = scene(p + LIGHT * t);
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
    float d = scene(start + VIEW * t);
    if (d < nearest) { nearest = d; nearestT = t; }
    if (d < .12) break;
    t += d * .92;
  }

  vec4 back = vec4(0.);
  ${shadow ? `// Shadow on the grass
  vec3 ground = vec3(s.x, 0., -s.y / S);
  float dark = (1. - lit(ground, 22, 6.)) * .30;
  dark = max(dark, .34 * smoothstep(9., 0., scene(ground + vec3(0., 2., 0.))));
  back = vec4(vec3(.13, .22, .10) * dark, dark);` : ''}

  float cover = clamp(1. - (nearest - .12) / uUnit, 0., 1.); // solid where it hit (within .12), then a soft edge one pixel wide
  if (cover <= 0.) { result = back; return; }
  vec3 p = start + VIEW * nearestT;
  p += VIEW * scene(p); p += VIEW * scene(p); // settle exactly on the surface, or rings show up in the shading
  vec2 e = vec2(.35, -.35);
  vec3 n = normalize(e.xyy * scene(p + e.xyy) + e.yyx * scene(p + e.yyx) + e.yxy * scene(p + e.yxy) + e.xxx * scene(p + e.xxx));

  float facing = dot(n, LIGHT) * .5 + .5;
  float light = smoothstep(.18, .92, facing) * mix(.55, 1., lit(p + n * 2., 12, 7.));
  vec3 color = (ball(p) < shape(p) ? ballColor(p) : paint(p, n)) * mix(vec3(.66, .58, .64), vec3(1.05, 1.03, 1.), light);
  color *= mix(.84, 1., smoothstep(0., 20., p.y));                       // darker near the ground
  color += .10 * pow(1. - max(dot(n, -VIEW), 0.), 3.);                   // soft light round the edge
  result = mix(back, vec4(min(color, 1.), 1.), cover);
}`;

/** Builds a drawing program on a canvas, again if the graphics card loses it. Returns null when the browser has no WebGL 2. */
export function startProgram(canvas: HTMLCanvasElement, source: string, onRebuilt?: () => void) {
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false, premultipliedAlpha: true });
  if (!gl) return null;
  let found = new Map<string, WebGLUniformLocation | null>();
  const build = () => {
    const program = gl.createProgram()!;
    for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, source]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      if (import.meta.env.DEV && !gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader));
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    found = new Map();
    at = (name) => { if (!found.has(name)) found.set(name, gl.getUniformLocation(program, name)); return found.get(name)!; };
  };
  let at: (name: string) => WebGLUniformLocation | null = () => null;
  build();
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { build(); onRebuilt?.(); });
  return { gl, at: (name: string) => at(name) };
}

/** #rrggbb as three numbers from 0 to 1. */
export const rgb = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
