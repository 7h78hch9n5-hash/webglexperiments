/* Shape: a rectangle, ellipse, line, polygon, star or cross, drawn from its distance field so its edge stays crisp at any size
   and any turn. Sizes in pixels at 1080 high. */
import { program, draw, hexRGB } from '../core/gl.js';

const FS = `#version 300 es
precision highp float;
uniform mat3 uInv;
uniform vec2 uRes;
uniform vec4 uSize;    // half width, half height, corner radius, sides / points
uniform vec4 uMore;    // star inner ratio, cross arm width, softness, -
uniform int uShape;
uniform vec4 uFill;    // rgb, on
uniform vec4 uLine;    // rgb, width
out vec4 o;
const float PI = 3.14159265;
float box(vec2 p, vec2 b, float r) { r = min(r, min(b.x, b.y)); vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float ellipse(vec2 p, vec2 b) { float k = length(p / b); return (k - 1.0) * min(b.x, b.y); }
float seg(vec2 p, float l, float r) { p.x -= clamp(p.x, -l, l); return length(p) - r; }
float ngon(vec2 p, float r, float n) {
  float a = atan(p.x, -p.y) + PI, s = 2.0 * PI / n;
  float d = cos(floor(0.5 + a / s) * s - a) * length(p);
  return d - r * cos(PI / n);
}
float star(vec2 p, float r, float n, float m) {
  float an = PI / n, en = PI / m; vec2 acs = vec2(cos(an), sin(an)), ecs = vec2(cos(en), sin(en));
  float bn = mod(atan(p.x, p.y), 2.0 * an) - an;
  p = length(p) * vec2(cos(bn), abs(sin(bn)));
  p -= r * acs; p += ecs * clamp(-dot(p, ecs), 0.0, r * acs.y / ecs.y);
  return length(p) * sign(p.x);
}
float cross2(vec2 p, vec2 b, float w) { return min(box(p, vec2(b.x, w), 0.0), box(p, vec2(w, b.y), 0.0)); }
void main() {
  vec2 pix = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = (uInv * vec3(pix, 1.0)).xy;
  vec2 b = max(uSize.xy, vec2(0.5));
  float d;
  if (uShape == 1) d = ellipse(p, b);
  else if (uShape == 2) d = seg(p, max(b.x - b.y, 0.0), b.y);
  else if (uShape == 3) { float s = b.y / b.x; d = ngon(p * vec2(s, 1.0), b.y, max(uSize.w, 3.0)) / max(s, 1.0); }
  else if (uShape == 4) { float s = b.y / b.x; d = star(p * vec2(s, 1.0), b.y, max(uSize.w, 3.0), mix(2.0, max(uSize.w, 3.0), clamp(uMore.x, 0.0, 1.0))) / max(s, 1.0); }
  else if (uShape == 5) d = cross2(p, b, max(uMore.y * 0.5, 0.5));
  else d = box(p, b, uSize.z);
  float aa = max(fwidth(d), 1e-4) * 0.7 + uMore.z;
  float fa = uFill.a * (1.0 - smoothstep(-aa, aa, d));
  float la = uLine.a > 0.0 ? 1.0 - smoothstep(-aa, aa, abs(d) - uLine.a * 0.5) : 0.0;
  vec3 c = uFill.rgb * fa * (1.0 - la) + uLine.rgb * la;
  o = vec4(c, fa * (1.0 - la) + la);
}`;

const SHAPES = [['rect', 'Rectangle'], ['ellipse', 'Ellipse'], ['line', 'Line'], ['polygon', 'Polygon'], ['star', 'Star'], ['cross', 'Cross']];
const SID = { rect: 0, ellipse: 1, line: 2, polygon: 3, star: 4, cross: 5 };

export default {
  kind: 'shape', name: 'Shape', ownsTransform: true,
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'shape');
    const is = (...s) => (v) => s.includes(v.shape);
    return {
      /* the click test for selecting on the picture: inside the shape's box (layer pixels at 1080, round its middle) */
      hit(x, y) { const v = host.values, pad = (+v.outline || 0) + (+v.soft || 0) + 8; return Math.abs(x) <= v.w / 2 + pad && Math.abs(y) <= v.h / 2 + pad; },
      tabs: [{ id: 'shape', name: 'Shape', groups: [
        { name: 'Shape', open: true, rows: [
          { k: 'shape', type: 'chips', label: 'Shape', value: 'rect', options: SHAPES },
          { k: 'w', label: 'Width', min: 1, max: 3000, step: 1, value: 420, format: (v) => Math.round(v) + ' px', tip: 'In pixels at 1080 high. For a line, its length.' },
          { k: 'h', label: 'Height', min: 1, max: 3000, step: 1, value: 420, format: (v) => Math.round(v) + ' px', tip: 'For a line, its thickness.' },
          { k: 'round', label: 'Corners', min: 0, max: 600, step: 1, value: 0, format: (v) => Math.round(v) + ' px', when: is('rect') },
          { k: 'sides', label: 'Sides', min: 3, max: 16, step: 1, value: 6, format: (v) => String(Math.round(v)), when: is('polygon', 'star') },
          { k: 'inner', label: 'Point depth', min: 0, max: 1, step: 0.01, value: 0.5, format: (v) => Math.round(v * 100) + '%', when: is('star') },
          { k: 'arm', label: 'Arm width', min: 1, max: 1000, step: 1, value: 80, format: (v) => Math.round(v) + ' px', when: is('cross') },
          { k: 'soft', label: 'Soft edge', min: 0, max: 200, step: 0.5, value: 0, format: (v) => (v ? v.toFixed(1) + ' px' : 'crisp') },
        ] },
        { name: 'Colour', open: true, rows: [
          { type: 'color', colors: [{ k: 'fill', label: 'Fill', value: '#ffffff' }, { k: 'line', label: 'Outline', value: '#ffffff' }] },
          { k: 'fillOn', type: 'chips', label: 'Fill', value: true, options: [[true, 'On'], [false, 'Off']] },
          { k: 'outline', label: 'Outline', min: 0, max: 80, step: 0.25, value: 0, format: (v) => (v ? v.toFixed(2) + ' px' : 'off') },
        ] },
      ] }],
      render(out, f) {
        const v = host.values, fc = hexRGB(v.fill), lc = hexRGB(v.line);
        draw(gl, prog, out, {
          uInv: f.inv, uRes: [f.W, f.H], uShape: { i: SID[v.shape] || 0 },
          uSize: [v.w / 2, v.h / 2, v.round, v.sides], uMore: [v.inner, v.arm, +v.soft, 0],
          uFill: [fc[0], fc[1], fc[2], v.fillOn === false ? 0 : 1], uLine: [lc[0], lc[1], lc[2], +v.outline || 0],
        });
      },
    };
  },
};
