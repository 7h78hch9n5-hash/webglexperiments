/* Colour split: red and blue pulled apart from green, along a line or out from the middle. Jitter: the split jumps to a new
   direction and size a few times a second, picked from the clock's time (so a render repeats it). */
import { program, draw } from '../core/gl.js';
import { HEAD, HASH, pct, offOr, px, deg } from './common.js';

const FS = HEAD + 'uniform vec4 uK;\n' + HASH +
  'void main(){ vec2 p=gl_FragCoord.xy/uRes, c=p-0.5; c.x*=uRes.x/uRes.y; float r=length(c);\n' +
  '  vec2 d=uK.y>0.5?c/max(r,1e-4)*min(r*2.,1.):vec2(cos(uK.z),sin(uK.z)); d*=uK.x/uRes;\n' +
  '  vec4 R=texture(uTex,p+d), G=texture(uTex,p), B=texture(uTex,p-d);\n' +
  '  o=vec4(R.r,G.g,B.b,max(G.a,max(R.a,B.a))); }';

export default {
  kind: 'split', name: 'Colour split', group: 'Colour',
  level: (v, x) => ({ amt: v.amt * x }),
  rows: [
    { k: 'amt', label: 'Split', min: 0, max: 200, step: 0.5, value: 8, format: px },
    { k: 'way', type: 'chips', seg: true, label: 'Splits', value: 'line', options: [['line', 'Along a line'], ['out', 'Out from the middle']] },
    { k: 'dir', label: 'Direction', min: -180, max: 180, step: 1, value: 0, format: deg, when: (v) => v.way !== 'out' },
    { k: 'jit', label: 'Jitter', min: 0, max: 1, step: 0.01, value: 0, format: offOr(pct), tip: 'The split jumps to a new size and direction now and then.' },
    { k: 'rate', label: 'Jumps', min: 0.5, max: 30, step: 0.5, value: 8, format: (v) => v.toFixed(1) + ' /s', when: (v) => v.jit > 0 },
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'split');
    const h = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
    return {
      render(src, dst, f, v) {
        const n = Math.floor(f.t * v.rate + 1e-4), j = v.jit;
        const amt = v.amt * (1 - j + j * 2 * h(n)), dir = v.dir * Math.PI / 180 + j * (h(n + 0.5) - 0.5) * 6.283;
        draw(gl, prog, dst, { uTex: { tex: src.tex }, uRes: [src.w, src.h], uK: [amt * f.unit, v.way === 'out' ? 1 : 0, dir, 0] });
      },
    };
  },
};
