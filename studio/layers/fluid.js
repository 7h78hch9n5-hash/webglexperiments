/* Fluid Noise: the gallery's Fluid Noise as a layer (from experiments/fluid-noise): strands born on a bright line and carried outward,
   one 3D noise field whose third axis is time, delayed by the distance from the line. Passes: the flow and a soft back layer (a
   quarter of the size), the strands with their trails, a small bloom, the tones. [studio]: GLSL 3, half-float; Ground can be
   see-through; time is added up from the clock and set from it on a jump; trails and Recovery follow the clock instead of the
   frame rate, and after a jump the last 1.3 seconds are run first; its own grain (there is a Grain effect), the instrument readout and the automatic
   quality went. Stir it in Interact mode, or with the Stir action. */
import { program, draw, target, hexRGB } from '../core/gl.js';
import { hash1, phase, watch } from './util.js';

const HEAD = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 oc;
`;
const COMMON = HEAD + `uniform vec2  u_res; uniform float u_ref;
uniform float u_time;
uniform vec2  u_seed;
uniform float u_delay, u_warp, u_evolve, u_scale, u_angle, u_swirl, u_swirlScale, u_fray, u_zscale;
uniform float u_core, u_coreWidth, u_ragged, u_body, u_hotspots, u_hotSpeed, u_wander, u_depth;
uniform float u_stretch, u_veinPow, u_veinAmt, u_hairAmt, u_hairFine, u_octaves, u_edges, u_edgeWidth;
uniform float u_exposure;
const float VEL_RANGE = 0.4;

// ---- 3D simplex noise (Ashima / Gustavson) ----
vec3 mod289(vec3 x){ return x - floor(x * (1.0/289.0)) * 289.0; }
vec4 mod289(vec4 x){ return x - floor(x * (1.0/289.0)) * 289.0; }
vec4 permute(vec4 x){ return mod289(((x*34.0)+1.0)*x); }
vec4 taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
            i.z + vec4(0.0, i1.z, i2.z, 1.0))
          + i.y + vec4(0.0, i1.y, i2.y, 1.0))
          + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2.0 + 1.0;
  vec4 s1 = floor(b1)*2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}
const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);
float fbm(vec3 p, float oct) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 7; i++) { if (float(i) >= oct) break; v += a * snoise(p); p.xy = ROT * p.xy * 2.03 + vec2(0.31, -0.17); p.z *= 1.3; a *= 0.5; }
  return v;
}
float ridged(vec3 p, float oct) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 7; i++) { if (float(i) >= oct) break; v += a * (1.0 - abs(snoise(p))); p.xy = ROT * p.xy * 2.1 + vec2(-0.2, 0.41); p.z *= 1.25; a *= 0.5; }
  return v;
}

// screen -> rotated, wandered field coordinates (and the numbers needed to invert it)
float g_wander, g_tilt, g_ca, g_sa;
void setupFrame(float t) {
  g_ca = cos(u_angle); g_sa = sin(u_angle);
  g_wander = fbm(vec3(t * 0.35 * u_evolve, 3.1, 0.0), 3.0) * 1.6 * u_wander;
  g_tilt   = fbm(vec3(t * 0.25 * u_evolve + 7.0, 5.3, 0.0), 3.0) * 0.9 * u_wander;
}
vec2 toField(vec2 suv) {
  vec2 uv = (suv * 2.0 - 1.0) * vec2(u_res.x, u_res.y) / u_ref;
  vec2 r = mat2(g_ca, -g_sa, g_sa, g_ca) * uv;
  r.y -= g_wander + r.x * g_tilt;
  return r;
}
vec2 toScreen(vec2 a) {
  vec2 r = vec2(a.x, a.y + g_wander + a.x * g_tilt);
  vec2 uv = mat2(g_ca, g_sa, -g_sa, g_ca) * r;
  return (uv * u_ref / u_res) * 0.5 + 0.5;
}

// The volume coordinate. The third axis is time, delayed by distance from the
// core: a point far from the center shows what the center showed a moment ago,
// so every feature is born on the core line and propagates outward on both sides.
// Nothing is translated or mirrored; it is one continuous 3D noise field.
vec3 volume(vec2 a, float t, vec2 seedOff) {
  float z = t * u_evolve - abs(a.y) * u_delay;
  return vec3(a * u_scale + u_seed * 0.37 + seedOff, z * u_zscale);
}

// One evaluation of the strand field at a volume coordinate
float strandsAt(vec3 p, float oct, out float bodyOut) {
  float oq = max(oct - 2.0, 2.0), orr = max(oct - 1.0, 2.0);
  vec3 b = p * 1.4;
  vec2 q = vec2(fbm(b, oq), fbm(b + vec3(5.2, 1.3, 2.0), oq));
  vec2 r = vec2(fbm(b + vec3(u_warp * q, 0.0) + vec3(1.7, 9.2, 4.1), orr),
                fbm(b + vec3(u_warp * q, 0.0) + vec3(8.3, 2.8, 7.7), orr));
  vec3  fp    = vec3(p.x * u_stretch + r.x * 4.0, p.y * 1.3 + r.y * 2.2, p.z);
  float veins = pow(ridged(fp, oct), u_veinPow);
  vec3  hp    = vec3(p.x * u_stretch * u_hairFine + r.x * 3.0, p.y * 2.6 + r.y * 1.5, p.z * 1.1);
  float hairs = pow(ridged(hp, min(oct, 4.0)), 5.0) * u_hairAmt;
  float ridge = ridged(fp * vec3(0.7, 0.7, 1.0), 2.0) / 0.75;
  float crest = smoothstep(1.0 - u_edgeWidth, 1.0, ridge); crest *= crest;
  bodyOut = 0.5 + 0.5 * fbm(p * 2.0 + vec3(r * 2.5, 0.0), max(oct - 2.0, 2.0));
  return 0.18 + veins * u_veinAmt + hairs + crest * u_edges;
}
`;
const AUX = COMMON + `uniform vec4 u_vort[6];
float pot(vec3 p) { return snoise(p) + 0.5 * snoise(p * 2.13 + 3.7); }
vec2 velocity(vec2 a, float t) {
  vec3 p = vec3(a * u_swirlScale + u_seed * 0.1, t * u_evolve * 0.5);
  const float e = 0.02;
  float dx = pot(p + vec3(e, 0, 0)) - pot(p - vec3(e, 0, 0));
  float dy = pot(p + vec3(0, e, 0)) - pot(p - vec3(0, e, 0));
  vec2 c = vec2(dy, -dx) / (2.0 * e);
  float far = smoothstep(0.0, 1.3, abs(a.y));
  vec2 v = c * u_swirl * 0.05 * mix(0.35, 1.0 + u_fray, far);
  for (int i = 0; i < 6; i++) {
    vec2 d = a - u_vort[i].xy;
    float rr = length(d);
    float fall = exp(-(rr * rr) / max(u_vort[i].w * u_vort[i].w, 1e-4));
    vec2 n = d / max(rr, 0.03);
    v += (vec2(-n.y, n.x) * u_vort[i].z + n * abs(u_vort[i].z) * 0.35) * fall;
  }
  return v;
}
void main() {
  float t = u_time;
  setupFrame(t);
  vec2 ruv = toField(vUv);
  vec2 v = velocity(ruv, t);
  float ds = 0.0, db = 0.5;
  if (u_depth > 0.001) {
    vec2 a = ruv;
    for (int i = 0; i < 2; i++) a -= velocity(a, t) * 0.5;
    ds = strandsAt(volume(mix(ruv, a, 0.5) * 0.55, t * 0.6, vec2(61.3, 17.9)), max(u_octaves - 2.0, 2.0), db);
  }
  oc = vec4(clamp(v / VEL_RANGE * 0.5 + 0.5, 0.0, 1.0), clamp(ds * 0.25, 0.0, 1.0), db);
}`;
const FIELD = COMMON + `uniform sampler2D u_aux, u_prev;
uniform float u_persist, u_smear;
vec2 sampleVel(vec2 a) { return (texture(u_aux, toScreen(a)).rg - 0.5) * 2.0 * VEL_RANGE; }
void main() {
  float t = u_time;
  setupFrame(t);
  vec2 ruv = toField(vUv);

  // trails: previous frame, dragged outward
  float e2 = exp(6.0 * ruv.y); float outward = (e2 - 1.0) / (e2 + 1.0);
  vec2 dir = mat2(g_ca, g_sa, -g_sa, g_ca) * vec2(0.0, outward);
  vec2 prevUV = vUv - dir * u_smear * vec2(u_res.y / u_res.x, 1.0) * 0.5;
  float prev = texture(u_prev, prevUV).r;

  // early out where the plume cannot be visible anyway
  float d = abs(ruv.y);
  float edgeMin = sqrt(d * d + u_coreWidth * u_coreWidth) - 0.5 * u_ragged;
  float lumMax = exp(-edgeMin * u_core) * (1.0 + u_hotspots * 2.7) * u_exposure * (0.18 + u_veinAmt + u_hairAmt + u_edges + 0.5 * u_depth);
  if (lumMax < 0.004) { oc = vec4(prev * u_persist, 0.0, 0.0, 1.0); return; }

  // vorticity: trace back through the (precomputed) flow
  vec2 a = ruv;
  for (int i = 0; i < 3; i++) a -= sampleVel(a) * 0.35;

  float body;
  float strands = strandsAt(volume(a, t, vec2(0.0)), u_octaves, body);

  vec4 aux = texture(u_aux, vUv);
  strands += aux.b * 4.0 * 0.45 * u_depth;
  body = mix(body, aux.a, 0.35 * u_depth);

  float h = fbm(vec3(ruv.x * 0.8 + u_seed.x * 0.3, 2.0, t * u_hotSpeed), 3.0);
  float hot = mix(1.0, 1.0 + u_hotspots * (h * 2.4 + 0.3), exp(-d * 2.0));
  float far = smoothstep(0.3, 1.5, d);
  float dissolve = mix(1.0, 0.5 + 0.5 * body, far * u_fray * 0.6);

  float edge = sqrt(d * d + u_coreWidth * u_coreWidth) + (body - 0.5) * u_ragged;
  float mask = exp(-edge * u_core) * mix(1.0, body, u_body) * hot * dissolve;

  float lum = 1.0 - exp(-mask * strands * u_exposure);
  oc = vec4(mix(lum, prev, u_persist), 0.0, 0.0, 1.0);
}`;
const BRIGHT = HEAD + `uniform sampler2D u_tex; uniform float u_thresh;
void main() { float l = texture(u_tex, vUv).r; oc = vec4(max(l - u_thresh, 0.0) / max(1.0 - u_thresh, 0.05), 0.0, 0.0, 1.0); }`;
const BLUR = HEAD + `uniform sampler2D u_tex; uniform vec2 u_dir;
void main() {
  float s = texture(u_tex, vUv).r * 0.227;
  s += (texture(u_tex, vUv + u_dir).r + texture(u_tex, vUv - u_dir).r) * 0.195;
  s += (texture(u_tex, vUv + u_dir * 2.0).r + texture(u_tex, vUv - u_dir * 2.0).r) * 0.122;
  s += (texture(u_tex, vUv + u_dir * 3.0).r + texture(u_tex, vUv - u_dir * 3.0).r) * 0.054;
  s += (texture(u_tex, vUv + u_dir * 4.0).r + texture(u_tex, vUv - u_dir * 4.0).r) * 0.016;
  oc = vec4(s, 0.0, 0.0, 1.0);
}`;
const FINAL = HEAD + `uniform sampler2D u_tex, u_bloomTex;
uniform vec2 u_res, u_texel; uniform float u_gamma, u_lift, u_vignette, u_bloom, u_rim;
uniform vec3 u_dark, u_light;
uniform float u_see;
void main() {
  float l = texture(u_tex, vUv).r;
  float b = texture(u_bloomTex, vUv).r;
  // rim light: brighten where the density changes fastest (the visible edges of every wisp)
  float gx = texture(u_tex, vUv + vec2(u_texel.x, 0.0)).r - texture(u_tex, vUv - vec2(u_texel.x, 0.0)).r;
  float gy = texture(u_tex, vUv + vec2(0.0, u_texel.y)).r - texture(u_tex, vUv - vec2(0.0, u_texel.y)).r;
  l += length(vec2(gx, gy)) * u_rim * 3.0;
  l = pow(l, u_gamma);
  l += b * u_bloom;
  vec2 uv = (vUv * 2.0 - 1.0) * vec2(max(u_res.x / u_res.y, 16.0 / 9.0), 1.0);
  l *= smoothstep(1.9 * u_vignette + 0.3, 0.6, abs(uv.x));
  l = clamp(l, 0.0, 1.0);
  l = u_lift + (1.0 - u_lift) * l;
  if (u_see > 0.5) { oc = vec4(u_light * l, l); return; }     // see-through: only the strands, premultiplied
  oc = vec4(mix(u_dark, u_light, l), 1.0);
}`;

const P = [
  { k:'speed',      g:'Motion', l:'Speed',        min:0,    max:0.2, st:0.001, d:0.045, h:'Overall pace of everything' },
  { k:'delay',      g:'Motion', l:'Propagation',  min:0,    max:6,   st:0.01,  d:2.2,   h:'Features appear on the core first and reach the edges later (0 = whole field changes at once)' },
  { k:'zscale',     g:'Motion', l:'Morph depth',  min:0.2,  max:3,   st:0.01,  d:1.0,   h:'How far a step in time moves through the 3D noise volume' },
  { k:'warp',       g:'Motion', l:'Warp',         min:0,    max:8,   st:0.05,  d:3.2,   h:'Strength of the fluid folding' },
  { k:'evolve',     g:'Motion', l:'Evolve',       min:0,    max:3,   st:0.01,  d:1.0,   h:'Speed of travel through the noise volume' },
  { k:'swirl',      g:'Motion', l:'Vorticity',    min:0,    max:3,   st:0.01,  d:0.8,   h:'Eddies and curls in the flow' },
  { k:'swirlScale', g:'Motion', l:'Eddy size',    min:0.3,  max:4,   st:0.01,  d:1.2,   h:'Frequency of the eddies (high = smaller)' },
  { k:'fray',       g:'Motion', l:'Fray',         min:0,    max:3,   st:0.01,  d:1.0,   h:'Strands break up and dissolve further from the core' },
  { k:'angle',      g:'Motion', l:'Orientation',  min:0,    max:360, st:1,     d:0,     h:'Rotate the whole field (degrees)' },

  { k:'scale',      g:'Source', l:'Scale',        min:0.3,  max:3,   st:0.01,  d:1.0,   h:'Zoom of the noise (high = finer detail)' },
  { k:'core',       g:'Source', l:'Core falloff', min:0.2,  max:4,   st:0.01,  d:1.25,  h:'How quickly brightness fades away from the center' },
  { k:'coreWidth',  g:'Source', l:'Core width',   min:0,    max:0.8, st:0.005, d:0.14,  h:'Width of the flat bright band in the middle' },
  { k:'ragged',     g:'Source', l:'Raggedness',   min:0,    max:1.2, st:0.01,  d:0.35,  h:'How torn the edge of the plume is' },
  { k:'body',       g:'Source', l:'Body',         min:0,    max:1,   st:0.01,  d:0.45,  h:'Cloudy mass inside the plume' },
  { k:'hotspots',   g:'Source', l:'Hotspots',     min:0,    max:1.5, st:0.01,  d:0.5,   h:'Brighter, pulsing regions along the source line' },
  { k:'hotSpeed',   g:'Source', l:'Pulse speed',  min:0,    max:1,   st:0.01,  d:0.15,  h:'How fast the hotspots move and breathe' },
  { k:'wander',     g:'Source', l:'Wander',       min:0,    max:1,   st:0.01,  d:0.25,  h:'The source line drifts and tilts over time' },
  { k:'depth',      g:'Source', l:'Depth',        min:0,    max:1,   st:0.01,  d:0.5,   h:'A slower, softer layer behind the main one' },
  { k:'vignette',   g:'Source', l:'Side fade',    min:0,    max:1,   st:0.01,  d:1.0,   h:'Darkening at the left and right edges' },

  { k:'stretch',    g:'Filaments', l:'Stretch',       min:1, max:14, st:0.1,  d:5.5,  h:'Elongation of the strands (high = thin streaks)' },
  { k:'veinPow',    g:'Filaments', l:'Vein contrast', min:1, max:8,  st:0.1,  d:3.2,  h:'Sharpness of the main strands' },
  { k:'veinAmt',    g:'Filaments', l:'Vein amount',   min:0, max:3,  st:0.01, d:1.15, h:'Brightness of the main strands' },
  { k:'hairAmt',    g:'Filaments', l:'Hair amount',   min:0, max:2,  st:0.01, d:0.55, h:'Fine secondary strands' },
  { k:'hairFine',   g:'Filaments', l:'Hair fineness', min:1, max:8,  st:0.1,  d:3.4,  h:'How thin the secondary strands are' },
  { k:'edges',      g:'Filaments', l:'Edges',         min:0, max:3,  st:0.01, d:0.9,  h:'Bright lit edges along the crests of the plume' },
  { k:'edgeWidth',  g:'Filaments', l:'Edge width',    min:0.05, max:0.6, st:0.01, d:0.22, h:'Thickness of those edges' },
  { k:'octaves',    g:'Filaments', l:'Detail',        min:2, max:7,  st:1,    d:5,    h:'Noise octaves (lower = smoother and faster)' },

  { k:'exposure',   g:'Look', l:'Exposure',     min:0.2, max:3,    st:0.01,  d:1.0,   h:'Overall brightness' },
  { k:'gamma',      g:'Look', l:'Contrast',     min:0.5, max:3,    st:0.01,  d:1.35,  h:'Gamma curve (high = deeper blacks)' },
  { k:'lift',       g:'Look', l:'Black lift',   min:0,   max:0.4,  st:0.005, d:0,     h:'Raise the darkest tone' },
  { k:'persist',    g:'Look', l:'Trails',       min:0,   max:0.98, st:0.005, d:0.85,  h:'How long each moment lingers (motion trails)' },
  { k:'smear',      g:'Look', l:'Trail drift',  min:0,   max:0.02, st:0.0005,d:0.004, h:'Trails are dragged outward from the core' },
  { k:'rim',        g:'Look', l:'Rim light',    min:0,   max:2,    st:0.01,  d:0.35,  h:'Brighten the outline of every wisp' },
  { k:'bloom',      g:'Look', l:'Bloom',        min:0,   max:2,    st:0.01,  d:0.6,   h:'Glow around the brightest strands' },
  { k:'bloomThresh',g:'Look', l:'Bloom threshold', min:0, max:1,   st:0.01,  d:0.55,  h:'Only tones above this glow' },

  { k:'touchStrength', g:'Touch', l:'Strength', min:0,   max:3,    st:0.01,  d:1.0,   h:'How hard a drag disturbs the flow' },
  { k:'touchRadius',   g:'Touch', l:'Radius',   min:0.05,max:1,    st:0.01,  d:0.3,   h:'Size of the disturbance' },
  { k:'touchDecay',    g:'Touch', l:'Recovery', min:0.9, max:0.995,st:0.001, d:0.975, h:'How quickly the flow settles again (high = slower)' },

];
const PRESETS = {
  'Reference':  {},
  'Calm':       { speed:0.03, delay:1.4, swirl:0.35, fray:0.4, warp:2.4, hotspots:0.3, persist:0.9, bloom:0.4 },
  'Violent':    { speed:0.09, delay:3.5, swirl:2.2, swirlScale:1.8, fray:2.0, warp:5.0, evolve:1.8, hotspots:1.0, hotSpeed:0.4, persist:0.7, zscale:1.6 },
  'Sparse':     { edges:1.4, rim:0.5, veinAmt:0.7, hairAmt:0.25, body:0.15, core:2.0, gamma:1.9, exposure:0.8, stretch:8, veinPow:4.5, depth:0.2 },
  'Dense':      { veinAmt:1.8, hairAmt:1.0, body:0.7, core:0.8, coreWidth:0.3, exposure:1.3, gamma:1.1, depth:0.8 },
  'Ember':      { dark:'#050203', light:'#ffb070', bloom:1.2, bloomThresh:0.45, gamma:1.5, hotspots:0.9, lift:0.02 },
  'Ice':        { dark:'#020408', light:'#d8ecff', bloom:0.8, gamma:1.25, swirl:0.5, fray:0.5, persist:0.92 },
  'Ink':        { dark:'#f2efe8', light:'#101010', bloom:0, gamma:1.1, veinAmt:1.4, persist:0.8 },
};
const fmt = (v) => (Number.isInteger(v) ? String(v) : Math.abs(v) < 1 ? v.toFixed(3) : v.toFixed(2));
const UNIT = { angle: (v) => Math.round(v) + '°', octaves: (v) => String(Math.round(v)) };
const rows = (g) => P.filter((p) => p.g === g).map((p) => ({ k: p.k, label: p.l, min: p.min, max: p.max, step: p.st, value: p.d, tip: p.h, format: UNIT[p.k] || fmt }));
const TABS = [
  { id: 'motion', name: 'Motion', groups: [{ name: 'Motion', rows: rows('Motion') }] },
  { id: 'source', name: 'Source', groups: [{ name: 'Source', rows: rows('Source') }] },
  { id: 'filaments', name: 'Filaments', groups: [{ name: 'Filaments', rows: rows('Filaments') }] },
  { id: 'look', name: 'Look', groups: [
    { name: 'Tone', rows: rows('Look') },
    { name: 'Colour', rows: [
      { k: 'see', type: 'chips', seg: true, label: 'Ground', value: 'colour', options: [['colour', 'Its colour'], ['clear', 'See-through']], tip: 'See-through: only the strands are drawn, to lay over the layers under it.' },
      { type: 'color', colors: [{ k: 'dark', label: 'Shadow', value: '#000000' }, { k: 'light', label: 'Highlight', value: '#ffffff' }] },
    ] },
  ] },
  { id: 'touch', name: 'Stir', groups: [{ name: 'Stir', rows: [
    { type: 'note', text: 'Drag on the picture in Interact mode (key I), or let a note or a hit fire Stir in Reactions: it spins a whirl that the strands wrap around.' },
  ].concat(rows('Touch')) }] },
];
const FIELD_KEYS = ['delay', 'zscale', 'warp', 'evolve', 'scale', 'swirl', 'swirlScale', 'fray', 'core', 'coreWidth', 'ragged', 'body', 'hotspots', 'hotSpeed', 'wander', 'depth',
  'stretch', 'veinPow', 'veinAmt', 'hairAmt', 'hairFine', 'octaves', 'edges', 'edgeWidth', 'exposure'];
const N = 6;          // whirls at once

export default {
  kind: 'fluid', name: 'Fluid Noise',
  create(host) {
    const gl = host.gl, T = () => target(gl, 8, 8, { float: true });
    const aux = program(gl, AUX, 'fluid flow'), field = program(gl, FIELD, 'fluid strands'), bright = program(gl, BRIGHT, 'fluid bright'), blur = program(gl, BLUR, 'fluid blur'), final = program(gl, FINAL, 'fluid tone');
    const tAux = T(), tA = T(), tB = T(), time = phase(), whirl = new Float32Array(N * 4); let tf = [T(), T()], next = 0, last = null, seed = [0, 0], wantSeed = false, stir = [];
    /* a whirl at u, v (0..1 across the picture from the top left) */
    const add = (u, v, spin) => {
      const V = host.values, x = (u * 2 - 1) * aspect, y = (1 - v * 2) * tall, a = V.angle * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
      whirl.set([ca * x - sa * y, sa * x + ca * y, spin * 0.06 * V.touchStrength, V.touchRadius], (next++ % N) * 4);
    };
    let aspect = 16 / 9, tall = 1; const RUN = 40, edited = watch();
    return {
      tabs: TABS, presets: Object.keys(PRESETS).map((name) => ({ name, values: PRESETS[name] })),
      actions: [['stir', 'Stir', (s) => stir.push(typeof s === 'number' ? s : 1)], ['seed', 'New seed', () => { wantSeed = true; }]],
      pointer(e) {
        if (!e || e.type === 'pointerup' || e.type === 'pointercancel' || !e.buttons || e.x == null) { last = null; return; }
        if (!last) { last = [e.x, e.y]; return; }
        const dx = (e.x - last[0]) * 2 * aspect, dy = -(e.y - last[1]) * 2 * tall, sp = Math.hypot(dx, dy); if (sp < 0.04) return;
        add(e.x, e.y, (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : -1) : dy > 0 ? -1 : 1) * Math.min(1, sp * 8)); last = [e.x, e.y];
      },
      render(out, f) {
        const V = host.values, W = f.W, H = f.H, dt = f.dt || 0; aspect = W / f.ref; tall = H / f.ref;
        if (f.jumped) { whirl.fill(0); next = 0; }
        if (wantSeed) { seed = [hash1(f.t * 5.13 + 2) * 100, hash1(f.t * 5.13 + 9) * 100]; wantSeed = false; }
        // stirred by an action: somewhere that the moment decides, so a render repeats it
        stir.forEach((s, i) => { const n = f.t * 11.7 + i * 3.1; add(0.15 + 0.7 * hash1(n), 0.25 + 0.5 * hash1(n + 1), (hash1(n + 2) < 0.5 ? -1 : 1) * s); }); stir = [];
        const t = time.step(f, V.speed), fade = Math.pow(V.touchDecay, dt * 60);
        for (let i = 0; i < N; i++) { whirl[i * 4 + 2] *= fade; whirl[i * 4 + 3] += 0.09 * dt; }
        tAux.resize(W >> 2, H >> 2); tA.resize(W >> 2, H >> 2); tB.resize(W >> 2, H >> 2);
        const touched = edited(V), fresh = f.jumped || (touched && !(dt > 0)) || tf[0].w !== W || tf[0].h !== H; tf[0].resize(W, H); tf[1].resize(W, H);
        const U = { u_res: [W, H], u_ref: f.ref, u_seed: seed, u_angle: V.angle * Math.PI / 180 }; for (const k of FIELD_KEYS) U['u_' + k] = V[k];
        const flow = (at, d, first) => {
          U.u_time = at;
          draw(gl, aux, tAux, Object.assign({ u_vort: { v4: whirl } }, U));
          draw(gl, field, tf[1], Object.assign({ u_aux: { tex: tAux.tex }, u_prev: { tex: tf[0].tex }, u_persist: first ? 0 : Math.pow(V.persist, d * 60), u_smear: V.smear * d * 60 }, U));
          tf.reverse();
        };
        // the picture is made of its own trails: after a jump the last second and a bit is run first, so any moment comes up drawn out
        if (fresh) for (let i = RUN; i >= 0; i--) flow(t - i / 30 * V.speed, 1 / 30, i === RUN);
        else if (dt > 0) flow(t, dt, false);           // (paused, the trails stand still)
        if (V.bloom > 0.001) {
          draw(gl, bright, tA, { u_tex: { tex: tf[0].tex }, u_thresh: V.bloomThresh });
          draw(gl, blur, tB, { u_tex: { tex: tA.tex }, u_dir: [1.5 / tA.w, 0] }); draw(gl, blur, tA, { u_tex: { tex: tB.tex }, u_dir: [0, 1.5 / tA.h] });
        }
        draw(gl, final, out, { u_tex: { tex: tf[0].tex }, u_bloomTex: { tex: tA.tex }, u_res: [W, H], u_texel: [1 / W, 1 / H], u_gamma: V.gamma, u_lift: V.lift, u_vignette: V.vignette,
          u_bloom: V.bloom > 0.001 ? V.bloom : 0, u_rim: V.rim, u_dark: hexRGB(V.dark), u_light: hexRGB(V.light), u_see: V.see === 'clear' ? 1 : 0 });
      },
      dispose() { [tAux, tA, tB, ...tf].forEach((x) => x.dispose()); },
    };
  },
};
