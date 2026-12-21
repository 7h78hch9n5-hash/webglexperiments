/* Pixelate: the picture in blocks, or as a halftone of dots whose size follows the brightness. Turnable grid. */
import { program, draw } from '../core/gl.js';
import { HEAD, px, deg, pct } from './common.js';

const FS = HEAD + 'uniform vec4 uK;\n' +
  'void main(){ vec2 f=gl_FragCoord.xy, c=uRes*0.5; float an=uK.z, co=cos(an), si=sin(an); mat2 R=mat2(co,si,-si,co), Ri=mat2(co,-si,si,co);\n' +
  '  vec2 g=Ri*(f-c)/uK.x, cell=floor(g)+0.5, cp=R*(cell*uK.x)+c; vec4 s=texture(uTex,cp/uRes);\n' +
  '  if(uK.y<0.5){ o=s; return; }\n' +
  '  vec3 u=s.a>1e-4?s.rgb/s.a:vec3(0.); float l=uK.y>1.5?1.:max(u.r,max(u.g,u.b)); float r=0.5*sqrt(clamp(l,0.,1.))*uK.w, d=length(g-cell);\n' +
  '  float m=1.-smoothstep(r-1.2/uK.x,r,d); o=vec4(u*m*s.a, m*s.a); }';

export default {
  kind: 'pixelate', name: 'Pixelate', group: 'Texture',
  level: (v, x) => ({ size: 1 + (v.size - 1) * x }),
  rows: [
    { k: 'look', type: 'chips', seg: true, label: 'Looks like', value: 'blocks', options: [['blocks', 'Blocks'], ['dots', 'Halftone'], ['even', 'Even dots']] },
    { k: 'size', label: 'Size', min: 2, max: 200, step: 0.5, value: 16, format: px, tip: 'One block, in pixels at 1080 high.' },
    { k: 'fill', label: 'Dot size', min: 0.2, max: 1.6, step: 0.01, value: 1.1, format: pct, when: (v) => v.look !== 'blocks' },
    { k: 'turn', label: 'Grid turn', min: -90, max: 90, step: 1, value: 0, format: deg },
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'pixelate');
    return {
      render(src, dst, f, v) {
        draw(gl, prog, dst, { uTex: { tex: src.tex }, uRes: [src.w, src.h], uK: [Math.max(1, v.size * f.unit), v.look === 'dots' ? 1 : v.look === 'even' ? 2 : 0, v.turn * Math.PI / 180, v.fill] });
      },
    };
  },
};
