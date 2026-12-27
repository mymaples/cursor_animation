/**
 * The corgi's shape and colours, in GLSL. Draft for the prototype.
 *
 * shape(p) returns the distance from a point to the surface, and paint(p, n) the colour there.
 * The limbs arrive in the order set in pose.ts. The head is described in its own directions:
 * x is forward, y is up and z is sideways, measured from the middle of the skull.
 */
export const art = /* glsl */ `
const vec3 ORANGE = vec3(.93, .60, .29), RUST = vec3(.82, .45, .20), WHITE = vec3(1., .965, .91);
const vec3 INK = vec3(.20, .14, .12), PINK = vec3(.96, .68, .62);

float skull(vec3 h) {
  vec3 m = vec3(h.xy, abs(h.z)); // both sides are the same
  float d = length(h * vec3(1., 1.05, .9)) - 21.;
  d = smin(d, length(m - vec3(5., -7.5, 10.)) - 12., 7.);                                  // cheeks
  d = smin(d, limb(h, vec4(12., -8., 0., 10.), vec4(23., -9.5, 0., 7.4)), 6.);              // muzzle
  vec3 e = vec3((m.x + uEars.x * smoothstep(12., 38., m.y)) * 1.9, m.yz);                   // ears, thin from front to back
  return smin(d, limb(e, vec4(-3., 13., 12.5, 11.), vec4(-3., 35. - uEars.y, 19.5, 4.6)) * .65, 4.);
}
float nose(vec3 h) { return length((h - vec3(29.5, -5.5, 0.)) * vec3(1., 1.15, .82)) - 4.3; }
float tongue(vec3 h) {
  float out_ = uPant * 6.5;
  return uPant < .05 ? 1e3 : limb(vec3(h.xy, h.z * .75), vec4(17., -15.5, 0., 2.8), vec4(22., -17. - out_, 0., 3.2));
}

// Yawning: the lower jaw drops and shows a dark mouth
float jaw(vec3 h) { return uYawn < .02 ? 1e3 : limb(h, vec4(10., -15., 0., 7.), vec4(21. - 2. * uYawn, -15. - 12. * uYawn, 0., 5.6)); }
float mouth(vec3 h) { return uYawn < .02 ? 1e3 : limb(h, vec4(11., -13., 0., 6.), vec4(17.5, -14. - 5. * uYawn, 0., 1. + 5.5 * uYawn)); }

float torso(vec3 p) {
  float d = limb(p, uA[0], uB[0]);
  d = smin(d, limb(p, uA[1], uB[1]), 9.);
  d = smin(d, limb(p, uA[2], uB[2]), 4.);
  d = smin(d, limb(p, uA[3], uB[3]), 6.);
  return smin(d, limb(p, uA[4], uB[4]), 6.);
}
float legs(vec3 p) {
  float d = 1e3;
  for (int i = 5; i < 9; i++) d = min(d, smin(limb(p, uA[i], uB[i]), length(p - uA[i + 4].xyz) - uA[i + 4].w, 3.));
  return d;
}

float shape(vec3 p) {
  float d = torso(p);
  if (p.y < 48.) d = smin(d, legs(p), 5.);
  if (length(p - uHeadAt) - 48. < d) { // skip the head when it is further away than what we already have
    vec3 h = (p - uHeadAt) * uHead;
    d = min(smin(d, skull(h), 6.), min(min(nose(h), tongue(h)), min(jaw(h), mouth(h))));
  }
  return d;
}

vec3 paint(vec3 p, vec3 n) {
  vec3 h = (p - uHeadAt) * uHead, hn = n * uHead, b = (p - uBodyAt) * uBody;
  if (nose(h) < .4) return INK;
  if (tongue(h) < .4) return vec3(.95, .47, .47);
  if (min(jaw(h), mouth(h)) < min(.4, skull(h))) return jaw(h) < mouth(h) ? WHITE : vec3(.55, .20, .22);
  float side = abs(h.z);

  if (skull(h) < min(torso(p), legs(p))) {
    vec3 c = mix(ORANGE, RUST, smoothstep(12., 30., h.y) * .5);
    float blaze = mix(2.2, 11., smoothstep(13., -6., h.y));
    c = mix(c, WHITE, smoothstep(1., -1., side - blaze) * smoothstep(2., 6., h.x));        // stripe down the face
    c = mix(c, WHITE, smoothstep(-5., -8., h.y + .18 * h.x));                               // cheeks and chin
    c = mix(c, PINK, smoothstep(.35, .6, hn.x) * smoothstep(18., 22., h.y) * smoothstep(7., 4.5, abs(side - 8.6 - h.y * .3))); // inner ear
    vec2 eye = vec2(side - 10., h.y - 1.4);
    float open = mix(5.3, .8, uBlink);
    c = mix(c, PINK, .55 * smoothstep(4.5, 1.5, length(vec2(side - 16.5, h.y + 6.))) * step(0., h.x)); // blush
    eye.y -= uBlink * (eye.x * eye.x * .09 - 1.);                                         // closed lids curve down
    float soft = uUnit * .8;
    float smile = abs(eye.y + .17 * eye.x * eye.x - 1.6) - 1.1;                             // happy eyes curve up
    c = mix(c, INK, smoothstep(soft, -soft, smile) * smoothstep(5.4, 4.8, abs(eye.x)) * step(6., h.x) * uJoy);
    c = mix(c, INK, smoothstep(soft, -soft, (length(eye / vec2(4.4, open)) - 1.) * min(4.4, open)) * step(6., h.x) * (1. - uJoy));
    c = mix(c, vec3(1.), smoothstep(soft, -soft, length(vec2(h.z - sign(h.z) * 10. + 1.4, h.y - 3.4)) - 1.5) * step(6., h.x) * (1. - max(uBlink, uJoy)));
    return c;
  }
  if (legs(p) < torso(p)) { // white socks, measured from the paw so they stay white in the air
    float sock = 1e3;
    for (int i = 9; i < 13; i++) sock = min(sock, length(p - uA[i].xyz));
    return mix(WHITE, ORANGE, smoothstep(13., 16., sock));
  }

  // Collar: a band round the neck. It hangs lower in front, or the chin would hide it when the dog sits facing you.
  vec3 na = p - uA[1].xyz, nb = uB[1].xyz - uA[1].xyz;
  float len = length(nb);
  vec3 up = nb / len, front = uBody[0] - up * dot(uBody[0], up);
  float ahead = max(dot(na, front), 0.), sag = 1.1 * smoothstep(.65, .97, up.y) * ahead * ahead / (ahead + 5.); // none while it runs
  if (abs(dot(na, up) - .55 * len + sag) < 2.9 && b.x > 8.) return uCollar;

  vec3 c = mix(ORANGE, RUST, smoothstep(4., 17., b.y) * .55);
  c = mix(c, WHITE, smoothstep(-9., -12., b.y));                                            // belly
  c = mix(c, WHITE, smoothstep(24., 28., b.x + max(0., -b.y) * .5));                        // chest
  c = mix(c, WHITE, smoothstep(-33., -36., b.x + b.y * .35) * smoothstep(13., 10., abs(b.z))); // fluffy rump
  return c;
}`;
