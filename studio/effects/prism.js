/* Prism: the picture split into its colours, as through glass (from the gallery's Prism layer, kit glitch prPass): 21 copies along
   a line or outward from the middle, each weighted by the spectrum, so edges fringe red to violet. See-through parts fringe too. */
import { program, draw } from '../core/gl.js';
import { HEAD, SPECTRUM, pct, offOr, px, deg, sway } from './common.js';

const FS = HEAD + 'uniform vec4 uK;\n' + SPECTRUM +
  'void main(){ vec2 p=gl_FragCoord.xy/uRes, c=p-0.5; c.x*=uRes.x/uRes.y; float r=length(c);\n' +
  '  vec2 d=uK.y>0.5?c/max(r,1e-4):vec2(cos(uK.z),sin(uK.z)); d*=uK.x*mix(1.,min(r*r*4.,2.),uK.w)/uRes;\n' +
  '  vec3 a=vec3(0.), w=vec3(0.); float al=0.; for(int i=0;i<21;i++){ float t=float(i)/20.; vec3 s=spectrum(t); vec4 x=texture(uTex,p+d*(t-0.5)); a+=x.rgb*s; w+=s; al+=x.a; }\n' +
  '  a/=w; o=vec4(a, clamp(max(al/21., max(a.r,max(a.g,a.b))),0.,1.)); }';

export default {
  kind: 'prism', name: 'Prism', group: 'Light',
  level: (v, x) => ({ amt: v.amt * x }),
  rows: [
    { k: 'amt', label: 'Spread', min: 0, max: 300, step: 0.5, value: 24, format: px, tip: 'How far red and violet land apart, in pixels at 1080 high.' },
    { k: 'way', type: 'chips', seg: true, label: 'Splits', value: 'line', options: [['line', 'Along a line'], ['out', 'Out from the middle']] },
    { k: 'dir', label: 'Direction', min: -180, max: 180, step: 1, value: 0, format: deg, when: (v) => v.way !== 'out' },
    { k: 'edge', label: 'More at the edges', min: 0, max: 1, step: 0.01, value: 0, format: offOr(pct), tip: 'Like a lens: little split in the middle, more toward the edges.' },
    { k: 'move', label: 'Moves', min: 0, max: 1, step: 0.01, value: 0, format: offOr(pct), tip: 'The spread and direction drift slowly on their own.' },
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'prism');
    return {
      render(src, dst, f, v) {
        const mv = v.move, t = f.t;
        draw(gl, prog, dst, { uTex: { tex: src.tex }, uRes: [src.w, src.h],
          uK: [v.amt * f.unit * (1 + mv * 0.5 * sway(t, 0.9, 0)), v.way === 'out' ? 1 : 0, v.dir * Math.PI / 180 + mv * 0.8 * sway(t, 0.53, 1), v.edge] });
      },
    };
  },
};
