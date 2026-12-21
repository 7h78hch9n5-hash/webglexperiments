/* Grain: film grain (from the gallery's Grain layer, kit glitch gnPass). Grey or coloured, new 60 or 24 times a second or still,
   picked from the clock's time, so a render repeats it. Only where the picture is: see-through parts stay see-through. */
import { program, draw } from '../core/gl.js';
import { HEAD, pct, offOr, px } from './common.js';

const FS = HEAD + 'uniform vec4 uK;\nuniform float uT;\n' +
  'vec3 h3(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }\n' +
  'vec3 gr(vec2 p){ p+=uT*vec2(37.,17.); if(uK.y<=1.) return h3(floor(p)); p/=uK.y; vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);\n' +
  '  return mix(mix(h3(i),h3(i+vec2(1.,0.)),f.x),mix(h3(i+vec2(0.,1.)),h3(i+vec2(1.,1.)),f.x),f.y); }\n' +
  'void main(){ vec4 c=texture(uTex,gl_FragCoord.xy/uRes); vec3 n=gr(gl_FragCoord.xy)+gr(gl_FragCoord.xy+vec2(71.,113.))-1.;\n' +
  '  if(uK.z<0.5) n=vec3(n.x); if(uK.y>1.) n*=1.6; vec3 u=c.a>1e-4?c.rgb/c.a:vec3(0.); float l=dot(u,vec3(.299,.587,.114));\n' +
  '  o=vec4(max(c.rgb+n*uK.x*mix(smoothstep(0.,.35,l),1.,uK.w)*c.a,0.),c.a); }';

export default {
  kind: 'grain', name: 'Grain', group: 'Texture',
  level: (v, x) => ({ amt: v.amt * x }),
  rows: [
    { k: 'amt', label: 'Amount', min: 0, max: 1, step: 0.01, value: 0.35, format: offOr(pct) },
    { k: 'size', label: 'Grain size', min: 1, max: 8, step: 0.1, value: 1.5, format: px, tip: 'Over 1 px the grains are soft.' },
    { k: 'dark', label: 'In the dark', min: 0, max: 1, step: 0.01, value: 0.5, format: pct, tip: 'How much grain shows in the dark parts. 100%: the same everywhere.' },
    { k: 'col', type: 'chips', seg: true, label: 'Grain', value: 'grey', options: [['grey', 'Grey'], ['colour', 'Colour']] },
    { k: 'mv', type: 'chips', seg: true, label: 'Changes', value: 'frame', options: [['frame', 'Every frame'], ['film', 'Like film'], ['still', 'Still']], tip: 'Every frame: 60 times a second. Like film: 24.' },
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'grain');
    return {
      render(src, dst, f, v) {
        const t = v.mv === 'still' ? 0 : Math.floor(f.t * (v.mv === 'film' ? 24 : 60) + 1e-4) % 4096;
        draw(gl, prog, dst, { uTex: { tex: src.tex }, uRes: [src.w, src.h], uT: t, uK: [v.amt * 0.4, Math.max(1, v.size * f.unit), v.col === 'colour' ? 1 : 0, v.dark] });
      },
    };
  },
};
