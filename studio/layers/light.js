/* Light: a floating glow (a point, a ring or a bar of light) with a hot core and soft falloff, laid on with Add by default.
   Level is its on/off: 0 is dark, 1 is lit (made to be driven by a MIDI note or a hit later). Sizes in pixels at 1080 high. */
import { program, draw, hexRGB } from '../core/gl.js';

const FS = `#version 300 es
precision highp float;
uniform mat3 uInv;
uniform vec2 uRes;
uniform int uShape;      // 0 point, 1 ring, 2 bar
uniform vec4 uA;         // core radius, glow radius, falloff, ring radius / bar half length
uniform vec4 uB;         // level × brightness, white core, glow strength, rays
uniform vec4 uC;         // ray count, ray length, ray turn (rad), -
uniform vec3 uCol;
out vec4 o;
void main() {
  vec2 pix = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = (uInv * vec3(pix, 1.0)).xy;
  float d;
  if (uShape == 1) d = abs(length(p) - uA.w);
  else if (uShape == 2) { vec2 q = p; q.x -= clamp(q.x, -uA.w, uA.w); d = length(q); }
  else d = length(p);
  float core = 1.0 - smoothstep(uA.x * 0.6, uA.x, d);
  float g = pow(uA.y / (d + uA.y), uA.z);
  float rays = 0.0;
  if (uB.w > 0.0 && uC.x > 0.5) {
    float a = atan(p.y, p.x) + uC.z, n = uC.x;
    float spoke = pow(abs(cos(a * n * 0.5)), 60.0);
    rays = uB.w * spoke * pow(uA.y * uC.y / (length(p) + uA.y * uC.y), 1.6);
  }
  vec3 c = uCol * (g * uB.z + rays) + mix(uCol, vec3(1.0), uB.y) * core;
  c *= uB.x;
  o = vec4(c, clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0));
}`;

const hash = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const vnoise = (t) => { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; };

export default {
  kind: 'light', name: 'Light', ownsTransform: true, blend: 'add',
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'light');
    return {
      tabs: [{ id: 'light', name: 'Light', groups: [
        { name: 'Light', open: true, rows: [
          { k: 'level', label: 'Level', min: 0, max: 1, step: 0.001, value: 1, format: (v) => Math.round(v * 100) + '%', tip: 'How lit it is: 0 is dark. Made for a MIDI note or a sound hit to drive.' },
          { k: 'bright', label: 'Brightness', min: 0, max: 8, step: 0.01, value: 1.5, format: (v) => v.toFixed(2) + '×' },
          { k: 'form', type: 'chips', label: 'Form', value: 'point', options: [['point', 'Point'], ['ring', 'Ring'], ['bar', 'Bar']] },
          { k: 'core', label: 'Core', min: 0, max: 400, step: 0.5, value: 18, format: (v) => v.toFixed(1) + ' px', tip: 'The size of the hot middle.' },
          { k: 'reach', label: 'Ring size', min: 1, max: 1200, step: 1, value: 160, format: (v) => Math.round(v) + ' px', when: (v) => v.form !== 'point', tip: 'The ring\'s radius, or half the bar\'s length.' },
          { k: 'glow', label: 'Glow size', min: 1, max: 800, step: 0.5, value: 60, format: (v) => v.toFixed(1) + ' px' },
          { k: 'gstr', label: 'Glow strength', min: 0, max: 3, step: 0.01, value: 0.8, format: (v) => v.toFixed(2) },
          { k: 'fall', label: 'Falloff', min: 0.5, max: 6, step: 0.05, value: 2, format: (v) => v.toFixed(2), tip: 'Low: the glow fills the frame. High: it hugs the core.' },
          { k: 'white', label: 'White core', min: 0, max: 1, step: 0.01, value: 0.7, format: (v) => Math.round(v * 100) + '%' },
        ] },
        { name: 'Colour', open: true, rows: [
          { type: 'color', colors: [{ k: 'col', label: 'Colour', value: '#ffb06a' }] },
        ] },
        { name: 'Rays', rows: [
          { k: 'rays', label: 'Rays', min: 0, max: 3, step: 0.01, value: 0, format: (v) => (v ? v.toFixed(2) : 'off') },
          { k: 'rayN', label: 'How many', min: 2, max: 16, step: 2, value: 4, format: (v) => String(Math.round(v)) },
          { k: 'rayL', label: 'Length', min: 0.5, max: 20, step: 0.1, value: 6, format: (v) => v.toFixed(1) + '×' },
          { k: 'rayT', label: 'Turn', min: 0, max: 180, step: 1, value: 0, format: (v) => Math.round(v) + '°' },
        ] },
        { name: 'Flicker', rows: [
          { k: 'flick', label: 'Flicker', min: 0, max: 1, step: 0.01, value: 0, format: (v) => (v ? Math.round(v * 100) + '%' : 'off') },
          { k: 'flickHz', label: 'Speed', min: 0.5, max: 40, step: 0.5, value: 9, format: (v) => v.toFixed(1) + ' Hz' },
        ] },
      ] }],
      render(out, f) {
        const v = host.values, c = hexRGB(v.col);
        const fl = v.flick > 0 ? 1 - v.flick * vnoise(f.t * v.flickHz) : 1;
        const shape = v.form === 'ring' ? 1 : v.form === 'bar' ? 2 : 0;
        draw(gl, prog, out, {
          uInv: f.inv, uRes: [f.W, f.H], uShape: { i: shape },
          uA: [Math.max(0.5, v.core), Math.max(0.5, v.glow), v.fall, v.reach],
          uB: [Math.max(0, v.level) * v.bright * fl, v.white, v.gstr, v.rays],
          uC: [v.rayN, v.rayL, v.rayT * Math.PI / 180, 0], uCol: c,
        });
      },
    };
  },
};
