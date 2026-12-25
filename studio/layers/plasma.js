/* Plasma: the gallery's Plasma Drift as a layer. Domain-warped fBm noise through a cosine palette, over the whole picture.
   Its time is Speed added up over the clock; a jump of the clock (scrub, loop, a render's start) sets it to clock time × Speed,
   so a moment always looks the same (a keyframed Speed is taken at the moment landed on). Surge sends a ring of light out from
   the middle (an action: a note or a hit can fire it); New seed moves to another part of the noise, picked from the clock's time,
   so a render repeats it. */
import { program, draw } from '../core/gl.js';
import { hash1, follower } from './util.js';

const FS = `#version 300 es
precision highp float;
uniform vec2 uRes, uMouse; uniform float uRef;
uniform float uTime, uScale, uWarp, uHue, uSpread, uContrast, uVignette, uSeed, uRipple, uBright;
uniform int uOct;
out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 8; i++) { if (i >= uOct) break; v += a * noise(p); p = r * p * 2.0; a *= 0.5; }
  return v;
}
vec3 palette(float t) { return 0.5 + 0.5 * cos(6.2831 * (t + vec3(0.0, 0.15, 0.35) + uHue / 360.0)); }
void main() {
  vec2 uv = (gl_FragCoord.xy - uRes * 0.5) / uRes.y;
  float t = uTime * 0.08;
  vec2 s = uv * uRes.y / uRef * uScale + uSeed;
  vec2 q = vec2(fbm(s + t), fbm(s - t + 5.2));
  vec2 r = vec2(fbm(s + uWarp * q + vec2(1.7, 9.2) + uMouse + t * 1.5), fbm(s + uWarp * q + vec2(8.3, 2.8) - uMouse - t));
  float f = fbm(s + uWarp * r);
  vec3 col = palette(f * uSpread + length(q) * 0.6 + t);
  col *= mix(1.0, 0.35 + 0.9 * f * f, uContrast);
  col += uRipple * 0.5 * smoothstep(0.12, 0.0, abs(length(uv) - (1.0 - uRipple) * 1.2)) * palette(f + 0.5);
  col *= 1.0 - uVignette * dot(uv, uv);
  o = vec4(max(col, 0.0) * uBright, 1.0);
}`;

export default {
  kind: 'plasma', name: 'Plasma',
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'plasma');
    let time = 0, ripple = 0, seed = 0, wantSeed = false;
    const lean = follower();
    const pct = (v) => (v ? Math.round(v * 100) + '%' : 'off');
    return {
      tabs: [{ id: 'plasma', name: 'Plasma', groups: [
        { name: 'Flow', open: true, rows: [
          { k: 'speed', label: 'Drifts at', min: 0, max: 3, step: 0.01, value: 1, format: (v) => (v ? v.toFixed(2) + '×' : 'still') },
          { k: 'scale', label: 'Zoom', min: 0.5, max: 6, step: 0.05, value: 2, format: (v) => v.toFixed(2) + '×', tip: 'Higher shows more, smaller swirls.' },
          { k: 'warp', label: 'Warp', min: 0, max: 6, step: 0.05, value: 3, format: (v) => (v ? v.toFixed(2) : 'off'), tip: 'How far the noise folds back on itself.' },
          { k: 'detail', label: 'Detail', min: 1, max: 8, step: 1, value: 6, format: (v) => v + ' oct', tip: 'Layers of noise. Fewer is softer and faster.' },
          { k: 'follow', label: 'Follows the pointer', min: 0, max: 1, step: 0.01, value: 0.6, format: pct, tip: 'In Interact mode (key I) the swirls lean toward the pointer.' },
        ] },
        { name: 'Colour', open: true, rows: [
          { k: 'hue', label: 'Hue', min: 0, max: 360, step: 1, value: 0, format: (v) => Math.round(v) + '°' },
          { k: 'spread', label: 'Colour spread', min: 0, max: 3, step: 0.01, value: 1.4, format: (v) => v.toFixed(2) },
          { k: 'contrast', label: 'Contrast', min: 0, max: 2, step: 0.01, value: 0.9, format: (v) => v.toFixed(2) },
          { k: 'bright', label: 'Brightness', min: 0, max: 3, step: 0.01, value: 1, format: (v) => Math.round(v * 100) + '%' },
          { k: 'vignette', label: 'Vignette', min: 0, max: 1, step: 0.01, value: 0.35, format: pct },
        ] },
        { name: 'Surge', rows: [
          { k: 'surge', label: 'Surge size', min: 0, max: 1, step: 0.01, value: 1, format: (v) => Math.round(v * 100) + '%', tip: 'How strong a Surge is (an action: a note or a sound hit can fire it in Reactions).' },
        ] },
      ] }],
      presets: [
        { name: 'Plasma', values: {} },
        { name: 'Slow tide', values: { speed: 0.35, scale: 1.2, warp: 2.2, hue: 190, spread: 0.8, contrast: 0.7 } },
        { name: 'Marble', values: { speed: 0.15, scale: 3.5, warp: 5.2, detail: 8, hue: 30, spread: 0.5, contrast: 1.3 } },
        { name: 'Embers', values: { speed: 1.6, scale: 2.6, warp: 4, hue: 300, spread: 2.2, contrast: 1.6, vignette: 0.7 } },
      ],
      actions: [['surge', 'Surge', (s) => { ripple = Math.max(ripple, typeof s === 'number' ? s : 1); }], ['seed', 'New seed', () => { wantSeed = true; }]],
      pointer(e) { lean.pointer(e); },
      render(out, f) {
        const v = host.values;
        if (f.jumped) { time = f.t * v.speed; ripple = 0; }
        else time += f.dt * v.speed;
        if (wantSeed) { seed = hash1(f.t * 7.31 + 1) * 100; wantSeed = false; }
        ripple = Math.max(0, ripple - f.dt * 0.8);
        const m = lean.step(f, v.follow);
        draw(gl, prog, out, {
          uRes: [f.W, f.H], uRef: f.ref, uMouse: m, uTime: time, uScale: v.scale, uWarp: v.warp, uHue: v.hue, uSpread: v.spread,
          uContrast: v.contrast, uVignette: v.vignette, uSeed: seed, uRipple: ripple * v.surge, uBright: v.bright, uOct: { i: Math.round(v.detail) },
        });
      },
    };
  },
};
