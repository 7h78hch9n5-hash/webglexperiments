/* Mirror: the picture folded onto itself. Left to right, top to bottom, four ways, or a kaleidoscope of wedges round a point that
   can turn on its own (on the clock, so it repeats). */
import { program, draw } from '../core/gl.js';
import { HEAD, deg, f2 } from './common.js';

const FS = HEAD + 'uniform vec4 uK, uC;\n' +
  'void main(){ vec2 p=gl_FragCoord.xy/uRes, c=uC.xy, as=vec2(uRes.x/uRes.y,1.); float m=uK.x;\n' +
  '  vec2 q=p;\n' +
  '  if(m<0.5){ q.x=c.x-abs(p.x-c.x)*uC.z; }\n' +
  '  else if(m<1.5){ q.y=c.y+abs(p.y-c.y)*uC.z; }\n' +
  '  else if(m<2.5){ q=vec2(c.x-abs(p.x-c.x)*uC.z, c.y+abs(p.y-c.y)*uC.z); }\n' +
  '  else { vec2 v=(p-c)*as; float r=length(v), a=atan(v.y,v.x)-uK.z, s=6.2831853/uK.y; a=mod(a,s); a=min(a,s-a)+uK.w; q=c+vec2(cos(a),sin(a))*r/as; }\n' +
  '  q=1.-abs(1.-mod(q,2.)); o=texture(uTex,q); }';

export default {
  kind: 'mirror', name: 'Mirror', group: 'Distort',
  rows: [
    { k: 'mode', type: 'chips', label: 'Folds', value: 'lr', options: [['lr', 'Left to right'], ['tb', 'Top to bottom'], ['four', 'Four ways'], ['kal', 'Kaleidoscope']] },
    { k: 'flip', type: 'chips', seg: true, label: 'Keeps', value: 'a', options: [['a', 'First half'], ['b', 'Other half']], when: (v) => v.mode !== 'kal' },
    { k: 'n', label: 'Wedges', min: 2, max: 24, step: 1, value: 6, format: (v) => String(Math.round(v)), when: (v) => v.mode === 'kal' },
    { k: 'turn', label: 'Turn', min: -180, max: 180, step: 1, value: 0, format: deg, when: (v) => v.mode === 'kal' },
    { k: 'spin', label: 'Turns', min: -90, max: 90, step: 0.5, value: 0, format: (v) => (v ? Math.round(v) + '°/s' : 'still'), when: (v) => v.mode === 'kal' },
    { k: 'look', label: 'Looks at', min: -180, max: 180, step: 1, value: 0, format: deg, when: (v) => v.mode === 'kal', tip: 'Which part of the picture the wedges show.' },
    { k: 'cx', label: 'Middle across', min: -1, max: 1, step: 0.01, value: 0, format: f2 },
    { k: 'cy', label: 'Middle up', min: -1, max: 1, step: 0.01, value: 0, format: f2 },
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'mirror');
    return {
      render(src, dst, f, v) {
        const m = { lr: 0, tb: 1, four: 2, kal: 3 }[v.mode] || 0, R = Math.PI / 180;
        draw(gl, prog, dst, { uTex: { tex: src.tex }, uRes: [src.w, src.h], uK: [m, Math.max(2, Math.round(v.n)), (v.turn + f.t * v.spin) * R, v.look * R], uC: [0.5 + v.cx * 0.5, 0.5 + v.cy * 0.5, v.flip === 'b' ? -1 : 1, 0] });
      },
    };
  },
};
