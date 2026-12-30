'use strict';
/* Time Trails: the made-up dancer that stands in until a video is chosen. Drawn once, frame by frame, straight into the same two texture arrays a clip fills
   (its picture; nearness of the person, nearness of what is behind, person?). 1 unit = 1 m, the camera at 0 looks along +z, y down as in a picture. */
(() => {
const N = 112, W = 384, H = 640, F = H / 4 / Math.tan(27 * Math.PI / 180);        // F: the lens in pixels of the half-size picture
const FRAG = `#version 300 es
precision highp float; uniform vec2 uSize; uniform float uF, uT, uGeo; out vec4 o;
const float P2 = 6.2831853; vec3 J[16]; vec3 root; float spin;
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float cap(vec3 p, vec3 a, vec3 b, float r, float q) { vec3 d = p - a, e = b - a; float h = clamp(dot(d, e) / dot(e, e), 0., 1.); return length(d - e * h) - mix(r, q, h); }
vec3 bodyTurn(vec3 v, float a) { v.xz = rot(a) * v.xz; return v; }
void pose() {
  float p = uT * P2; spin = p * 2. + .8 * sin(p * 2.); root = vec3(.52 * sin(p), .02 * cos(p * 8.), 3.1 + .38 * cos(p)); float lean = .16 * sin(p * 2. + .6);
  vec3 hip = vec3(0, -.02, 0), chest = vec3(lean * .5, -.5, .03), neck = vec3(lean * .8, -.68, .02), head = vec3(lean * 1.1, -.86, .05 * sin(p * 4.));
  float s = p * 4.;
  J[0] = hip; J[1] = chest; J[2] = neck; J[3] = head;
  for (int i = 0; i < 2; i++) { float e = i == 0 ? -1. : 1., a = s + (i == 0 ? 0. : 3.14159), up = .5 + .5 * sin(p * 3. + e * 1.1);
    vec3 sh = chest + vec3(e * .16, -.1, 0), el = sh + vec3(e * (.17 + .08 * up), .17 - .36 * up, .1 * sin(a)), ha = el + vec3(e * (.1 + .12 * (1. - up)), .13 - .38 * up, .14 * sin(a + .8));
    vec3 th = hip + vec3(e * .085, .02, 0), kn = th + vec3(e * .03, .38 - .06 * max(0., sin(a)), .2 * sin(a)), fo = kn + vec3(0, .4 - .1 * max(0., cos(a)), .16 * sin(a - .9));
    J[4 + i * 6] = sh; J[5 + i * 6] = el; J[6 + i * 6] = ha; J[7 + i * 6] = th; J[8 + i * 6] = kn; J[9 + i * 6] = fo; }
}
vec2 body(vec3 q) {        // distance, and which part: 1 skin, 2 dress, 3 hair, 4 tights, 5 shoes
  vec3 p = bodyTurn(q - root, -spin); vec2 r = vec2(1e3, 0);
  float skin = min(length((p - J[3]) * vec3(1.12, .95, 1.05)) - .098, cap(p, J[2], J[3], .045, .045)), tights = 1e3, shoes = 1e3;
  for (int i = 0; i < 2; i++) { int k = 4 + i * 6; skin = min(skin, smin(cap(p, J[k], J[k + 1], .046, .036), cap(p, J[k + 1], J[k + 2], .036, .024), .03)); skin = min(skin, length(p - J[k + 2]) - .036);
    tights = min(tights, smin(cap(p, J[k + 3], J[k + 4], .078, .052), cap(p, J[k + 4], J[k + 5], .052, .034), .03)); shoes = min(shoes, cap(p, J[k + 5] + vec3(0, .02, .02), J[k + 5] + vec3(0, .035, -.11), .04, .03)); }
  float y = clamp((p.y + .3) / .62, 0., 1.), a = atan(p.z, p.x), flare = .1 + .33 * pow(y, 1.35), fold = .035 * y * sin(a * 9. + sin(uT * P2 * 2.) * 2.) + .03 * y * sin(a * 4. - uT * P2 * 4.);
  float skirt = max((length(p.xz) - flare - fold) * .62, max(p.y - .32 - .05 * sin(a * 3. + uT * P2 * 2.), -.34 - p.y)), top = smin(cap(p, J[0] + vec3(0, -.24, 0), J[1], .1, .13), cap(p, J[4], J[10], .06, .06), .08), dress = smin(skirt, top, .05);
  vec3 h = p - J[3]; float hair = smin(length((h - vec3(0, -.015, .03)) * vec3(1., 1., .95)) - .112, cap(h, vec3(0, .02, .08), vec3(.05 * sin(uT * P2 * 4.), .3, .15 + .03 * cos(uT * P2 * 6.)), .085, .03), .06); hair = max(hair, -(length(h - vec3(0, .02, -.09)) - .095));
  r = vec2(skin, 1); if (tights < r.x) r = vec2(tights, 4); if (shoes < r.x) r = vec2(shoes, 5); if (dress < r.x) r = vec2(dress, 2); if (hair < r.x) r = vec2(hair, 3); return r;
}
void main() {
  vec2 px = gl_FragCoord.xy / uSize * vec2(${W / 2}., ${H / 2}.); vec3 d = normalize(vec3((px - vec2(${W / 4}., ${H / 4}.)) / uF, 1)); pose();
  float t = 2.1, near = 1e3, tn = 3.1, id = 0.; bool hit = false;
  for (int i = 0; i < 90; i++) { vec2 b = body(d * t); float k = b.x / t; if (k < near) { near = k; tn = t; } if (b.x < .0015) { hit = true; id = b.y; break; } t += b.x * .8; if (t > 4.6) break; }
  // the room: a floor and a curtain
  float floorY = .86, tf = d.y > 0. ? floorY / d.y : 1e3, zc = 6. + .12 * sin(d.x / d.z * 60.) + .06 * sin(d.x / d.z * 143. + 1.), tb = min(tf, zc / d.z); vec3 g = d * tb;
  if (uGeo > .5) { float m = hit ? 1. : clamp(.5 - near * uF * .5, 0., 1.); o = vec4(1. / ((hit ? t : tn) * d.z), 1. / g.z, m, 1); return; }
  vec3 key = normalize(vec3(-.6, -.75, -.5)), c;
  float pool = exp(-dot(g.xz - vec2(root.x * .5, 3.2), g.xz - vec2(root.x * .5, 3.2)) * .32), sh = 0.;
  if (tb == tf) { float s = 1.; for (int i = 1; i < 14; i++) { float k = float(i) * .11; s = min(s, clamp(body(g + key * k).x / k * 5., 0., 1.)); } c = vec3(.30, .36, .42) * (.1 + 1.1 * pool * mix(.15, 1., s)) * (.85 + .3 * noise(g.xz * vec2(3., 40.))); }
  else { float u = d.x / d.z; c = mix(vec3(.16, .07, .045), vec3(.5, .33, .12), smoothstep(.45, .5, abs(fract(u * 2.3 + .1) - .5))) * (.22 + .5 * pow(.5 + .5 * cos(u * 60.), 2.)) * smoothstep(-2.4, .6, g.y) * .9; }
  if (hit) {
    vec3 q = d * t, e = vec3(.002, 0, 0), n = normalize(vec3(body(q + e.xyy).x - body(q - e.xyy).x, body(q + e.yxy).x - body(q - e.yxy).x, body(q + e.yyx).x - body(q - e.yyx).x)), p = bodyTurn(q - root, -spin), a;
    if (id < 1.5) a = vec3(.86, .52, .38); else if (id < 2.5) { float k = noise(vec2(atan(p.z, p.x) * 2.2, p.y * 5.) + 3.); a = mix(vec3(.56, .40, .085), vec3(.60, .33, .40), smoothstep(.5, .54, k)); }
    else if (id < 3.5) a = vec3(.16, .085, .05) * (1. + .8 * noise(p.xy * vec2(90., 8.))); else if (id < 4.5) { float k = fract(p.y * 13.); a = k < .3 ? vec3(.85, .82, .78) : k < .6 ? vec3(.16, .32, .5) : vec3(.75, .28, .3); } else a = vec3(.8);
    float l = max(0., dot(n, key)), r = pow(1. - max(0., dot(n, -d)), 3.), back = max(0., dot(n, normalize(vec3(.8, -.3, .5)))); c = a * (.07 + 1.25 * l + .5 * back * back) + r * vec3(.16, .15, .13) * back; }
  o = vec4(c, 1);
}`;
Trails.figure = { N, W, H, F, FRAG, clip() {
  const frames = [], h = []; for (let i = 0; i < N; i++) { const p = i / N * 2 * Math.PI, x = .52 * Math.sin(p), z = 3.1 + .38 * Math.cos(p), y = .02 * Math.cos(p * 8); frames.push({ R: [1, 0, 0, 0, 1, 0, 0, 0, 1], T: [0, 0, 0], scale: 1, c: [x / z * F + W / 4, y / z * F + H / 4, z] }); }
  return { name: '', figure: true, w: W, h: H, gw: W / 2, gh: H / 2, n: N, fps: 30, f: F, half: [.42, .33], frames, loops: true }; } };
})();
