/* Particle Field: the gallery's Particle Field as a layer (from experiments/particle-field): a round sheet of glowing dust riding slow waves,
   with ripples running out from its middle. [studio]: drawn by the studio itself, without the 3D library; the dust is placed by numbers from
   Seed, and the waves, the turning and the ripples that come on the beat are read from the clock, so any moment always looks the same.
   Ground can be see-through. In Interact, a drag turns the view. */
import { target, bindTarget, program, draw, hexRGB } from '../core/gl.js';
import { phase, hash1, lens } from './util.js';

const MAX = 200000, RIPS = 12;
const VS = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aR;                      // four chances of a grain
uniform mat4 uView; uniform vec2 uProj;
uniform vec4 uRip[${RIPS}];                           // how far a ripple has run, how strong
uniform float uTime, uSpin, uR, uK, uHeight, uSize, uFog, uH;
uniform vec3 uIn, uOut;
out vec3 vC;
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
vec3 scr(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main() {
  float m = pow(aR.x, .6), r = 1.2 + m * (uR - 1.2), a = aR.y * 6.2831853;
  vec3 p = vec3(cos(a) * r, (aR.z - .5) * 1.6 * exp(-r * .25), sin(a) * r);
  p.y += (sin(p.x * 1.3 * uK + uTime) + cos(p.z * 1.1 * uK + uTime * .7)) * uHeight;
  for (int i = 0; i < ${RIPS}; i++) { float d = r - uRip[i].x; p.y += uRip[i].y * exp(-d * d * 2.) * max(0., 1. - uRip[i].x / (uR + 2.)); }
  float c = cos(uSpin), s = sin(uSpin);
  p.xz = vec2(p.x * c + p.z * s, -p.x * s + p.z * c);
  vec4 v = uView * vec4(p, 1.);
  float z = -v.z;
  gl_Position = vec4(v.xy * uProj, z * 1.001 - .2, z);
  float px = uSize * uH * .5 / max(z, .001);
  gl_PointSize = max(px, 1.);
  vC = scr(mix(lin(uIn), lin(uOut), m)) * exp(-uFog * uFog * z * z) * min(1., px * px);   // under a pixel: fainter instead of smaller
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vC; out vec4 o;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  float a = d < .3 ? mix(1., .6, d / .3) : mix(.6, 0., min(1., (d - .3) / .7));
  o = vec4(vC * a, 0.);
}`;
const END = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec3 uBg; uniform float uSee;
void main() {
  vec3 c = min(texture(uTex, vUv).rgb, 1.);
  o = uSee > .5 ? vec4(c, max(c.r, max(c.g, c.b))) : vec4(min(uBg + c, 1.), 1.);
}`;

const deg = v => Math.round(v) + '°';
const TABS = [
  { id: 'dust', name: 'Dust', groups: [
    { name: 'Particles', rows: [
      { k: 'count', label: 'Particles', min: 5000, max: MAX, step: 1000, value: 40000, format: v => Math.round(v / 1000) + 'k', lfo: false },
      { k: 'size', label: 'Size', min: .005, max: .1, step: .001, value: .035, format: v => v.toFixed(3) },
      { k: 'radius', label: 'Spread', min: 2, max: 10, step: .1, value: 5.5, format: v => v.toFixed(1), tip: 'How far the field reaches.' },
      { k: 'fog', label: 'Fog', min: 0, max: .3, step: .005, value: .09, format: v => v ? v.toFixed(3) : 'off' },
      { k: 'seed', label: 'Seed', min: 1, max: 999, step: 1, value: 1, format: v => String(Math.round(v)), lfo: false, tip: 'Another scatter of the same dust.' },
    ] },
    { name: 'Colour', rows: [
      { type: 'color', colors: [{ k: 'inner', label: 'Inner', value: '#4f7cff' }, { k: 'outer', label: 'Outer', value: '#e05cd2' }, { k: 'bg', label: 'Ground', value: '#000000' }] },
      { k: 'ground', type: 'chips', label: 'Ground', options: [['own', 'Its colour'], ['clear', 'See-through']], value: 'own', seg: true, tip: 'See-through: only the dust, over what lies under this layer.' },
    ] },
  ] },
  { id: 'waves', name: 'Waves', groups: [
    { name: 'Waves', rows: [
      { k: 'speed', label: 'Moves at', min: 0, max: 2, step: .01, value: .6, format: v => v ? v.toFixed(2) + '×' : 'still' },
      { k: 'height', label: 'Wave height', min: 0, max: 1, step: .01, value: .25, format: v => v ? v.toFixed(2) : 'flat' },
      { k: 'length', when: { height: '>0' }, label: 'Wavelength', min: .3, max: 4, step: .01, value: 1.2, format: v => v.toFixed(2), tip: 'Longer makes broader, slower swells.' },
      { k: 'spin', label: 'Spin', min: -.5, max: .5, step: .01, value: .08, format: v => (v * 57.3).toFixed(1) + '°/s' },
    ] },
    { name: 'Ripples', rows: [
      { k: 'rip', type: 'chips', label: 'Come', options: [['off', 'When asked'], ['beat', 'Each beat'], ['bar', 'Each bar'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat']], value: 'off', tip: 'When asked: only from the Ripple button, or from a reaction (a note, a hit).' },
      { k: 'rippleSize', label: 'Height', min: 0, max: 2, step: .01, value: .8, format: v => v ? v.toFixed(2) : 'off', tip: 'How high a ripple lifts the dust as it passes.' },
      { k: 'ripspeed', label: 'Run at', min: .5, max: 12, step: .1, value: 4, format: v => v.toFixed(1), lfo: false },
      { type: 'buttons', buttons: [] },
    ] },
  ] },
  { id: 'camera', name: 'Camera', groups: [
    { name: 'Camera', rows: [
      { k: 'yaw', label: 'Turned', min: 0, max: 360, step: .5, value: 0, format: deg },
      { k: 'pitch', label: 'Looks down', min: 2, max: 88, step: .5, value: 11, format: deg },
      { k: 'dist', label: 'Distance', min: 2, max: 20, step: .05, value: 7.1, format: v => v.toFixed(1) },
      { k: 'fov', label: 'Lens', min: 20, max: 100, step: 1, value: 55, format: deg },
      { type: 'sub', text: 'Looks at' },
      { k: 'tx', label: 'Across', min: -10, max: 10, step: .01, value: 0, format: v => v.toFixed(2) },
      { k: 'ty', label: 'Up', min: -5, max: 5, step: .01, value: 0, format: v => v.toFixed(2) },
      { k: 'tz', label: 'Along', min: -10, max: 10, step: .01, value: 0, format: v => v.toFixed(2) },
    ] },
  ] },
];
const PRESETS = [
  { name: 'Drift', values: {} },
  { name: 'Calm sea', values: { speed: .25, height: .12, length: 2.4, spin: .02, inner: '#3aa6c9', outer: '#2c3e8f', pitch: 6, dist: 6 } },
  { name: 'Storm', values: { speed: 1.5, height: .7, length: .7, spin: .2, fog: .05, inner: '#e8e6df', outer: '#5c6cff' } },
  { name: 'From above', values: { pitch: 72, dist: 11, spin: .05, height: .4 } },
  { name: 'Ripples', values: { rip: 'beat', height: .08, pitch: 26, dist: 9, spin: .03, rippleSize: .9 } },
];

export default {
  kind: 'particles', name: 'Particle Field',
  create(host) {
    const gl = host.gl;
    const pDust = program(gl, FS, 'particle field', VS), pEnd = program(gl, END, 'particle ground');
    const vao = gl.createVertexArray(), buf = gl.createBuffer(), T = target(gl, 4, 4, { float: true });
    const wave = phase(), turn = phase(), rip = new Float32Array(RIPS * 4);
    let made = null, asked = [], shots = [], hitWas = null, grab = null;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    function scatter(seed) {
      let a = Math.imul(Math.round(seed) + 1, 2654435761) >>> 0; const d = new Float32Array(MAX * 4);
      for (let i = 0; i < d.length; i++) { a = (a + 0x6D2B79F5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; d[i] = ((x ^ (x >>> 14)) >>> 0) / 4294967296; }
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, null);
      made = seed;
    }
    const ask = (s) => asked.push(typeof s === 'number' ? s : 1);
    return {
      tabs: TABS.map(t => ({ ...t, groups: t.groups.map(g => ({ ...g, rows: g.rows.map(r => (r.type === 'buttons' ? { ...r, buttons: [{ label: 'Ripple', onClick: () => ask(1) }] } : r)) })) })),
      presets: PRESETS, keep: ['count'], heavyKeys: ['seed'],
      actions: [['ripple', 'Ripple', ask], ['seed', 'New seed', () => host.set('seed', 1 + Math.floor(hash1((+host.values.seed || 1) * 3.7 + 5) * 998))]],
      pointer(e) {
        if (!e || !e.buttons || e.x == null) { grab = null; return; }
        if (grab) {
          const V = host.values, w = ((+V.yaw - (e.x - grab[0]) * 200) % 360 + 360) % 360;
          host.set('yaw', Math.round(w * 10) / 10); host.set('pitch', Math.max(2, Math.min(88, Math.round((+V.pitch + (e.y - grab[1]) * 120) * 10) / 10)));
        }
        grab = [e.x, e.y];
      },
      render(out, f) {
        const V = host.values, W = f.W, H = f.H, R = +V.radius, life = (R + 2) / V.ripspeed;
        if (made !== V.seed) scatter(V.seed);
        // ripples: the ones on the beat are read from the clock, the others remembered
        if (f.jumped) { shots = []; hitWas = null; }
        for (const s of asked) shots.push([f.t, s]); asked = [];
        const C = window.Confluence && window.Confluence.sound, hits = C && C.hits ? C.hits()[V.rip] : undefined;
        if (hits !== undefined) { if (hitWas !== null && hits > hitWas) shots.push([f.t, 1]); hitWas = hits; } else hitWas = null;
        shots = shots.filter(s => f.t - s[0] < life);
        const all = shots.slice(-RIPS).map(s => [(f.t - s[0]) * V.ripspeed, s[1]]);
        if (V.rip === 'beat' || V.rip === 'bar') {
          const len = V.rip === 'bar' ? 4 : 1, sec = 60 / (f.tempo || 120);
          for (let b = Math.floor(f.beats / len + 1e-4) * len; b >= 0 && all.length < RIPS; b -= len) { const age = Math.max(0, (f.beats - b) * sec); if (age > life) break; all.push([age * V.ripspeed, 1]); }
        }
        rip.fill(0); all.slice(0, RIPS).forEach((r, i) => { rip[i * 4] = r[0]; rip[i * 4 + 1] = r[1] * V.rippleSize; });

        // the camera, looking at the target from Distance away
        const y = V.yaw * Math.PI / 180, p = V.pitch * Math.PI / 180, cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p);
        const X = [cy, 0, -sy], Z = [cp * sy, sp, cp * cy], Y = [-sp * sy, cp, -sp * cy], at = [+V.tx, +V.ty, +V.tz], dot = (a) => a[0] * at[0] + a[1] * at[1] + a[2] * at[2];
        const view = new Float32Array([X[0], Y[0], Z[0], 0, X[1], Y[1], Z[1], 0, X[2], Y[2], Z[2], 0, -dot(X), -dot(Y), -dot(Z) - V.dist, 1]);
        const q = 1 / Math.tan(lens(V.fov, H, f.ref) * Math.PI / 360);
        T.resize(W, H);
        bindTarget(gl, T, true);
        gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
        pDust.use().setAll({ uView: view, uProj: [q * H / W, q], uRip: { v4: rip }, uTime: wave.step(f, +V.speed), uSpin: turn.step(f, +V.spin), uR: R, uK: 1 / V.length, uHeight: +V.height, uSize: +V.size, uFog: +V.fog, uH: f.ref, uIn: hexRGB(V.inner), uOut: hexRGB(V.outer) });
        gl.bindVertexArray(vao); gl.drawArrays(gl.POINTS, 0, Math.min(MAX, Math.round(V.count))); gl.bindVertexArray(null);
        gl.disable(gl.BLEND);
        draw(gl, pEnd, out, { uTex: { tex: T.tex }, uBg: hexRGB(V.bg), uSee: V.ground === 'clear' ? 1 : 0 });
      },
      dispose() { gl.deleteVertexArray(vao); gl.deleteBuffer(buf); T.dispose(); },
    };
  },
};
