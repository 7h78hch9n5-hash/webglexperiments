/* Stipple: the picture broken into specks, dense where it is bright, like a point scan. From the gallery's Glitch › Texture. */
import { program, draw } from '../core/gl.js';
import { HEAD, pct, sl, px } from './common.js';

const FS = HEAD + 'uniform vec4 uK;\n' +
  'float hh(vec2 p){ vec3 p3=fract(vec3(p.x,p.y,p.x)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }\n' +
  'void main(){ vec4 c=texture(uTex,gl_FragCoord.xy/uRes); float l=dot(c.rgb,vec3(0.2126,0.7152,0.0722)); float n=hh(floor(gl_FragCoord.xy/uK.y)+vec2(uK.z*17.,uK.z*5.3));\n' +
  '  float d=step(n,pow(max(l,0.),0.85)*uK.w); vec4 s=c/max(l,0.02)*d*min(l*1.6+0.25,1.); s.a=min(s.a,1.); s.a=max(s.a,min(1.,max(s.r,max(s.g,s.b)))); o=mix(c,s,uK.x); }';

export default {
  kind: 'stipple', name: 'Stipple', group: 'Texture',
  level: (v, x) => ({ amt: v.amt * x }),
  rows: [
    sl('amt', 'Amount', 0, 1, 0.01, 0.8, pct),
    sl('size', 'Speck size', 1, 12, 0.1, 1.5, px),
    sl('dense', 'Density', 0.1, 3, 0.01, 1.15, (v) => v.toFixed(2) + '×', 'How many specks a part of the same brightness gets.'),
    sl('rate', 'New specks', 0, 30, 0.5, 12, (v) => (v ? v.toFixed(1) + ' /s' : 'held still'), 'How often the specks are dealt anew.'),
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'stipple');
    return { render(src, dst, f, v) {
      const n = v.rate > 0 ? Math.floor(f.t * v.rate + 1e-4) % 997 : 0;
      draw(gl, prog, dst, { uTex: { tex: src.tex }, uRes: [src.w, src.h], uK: [v.amt, Math.max(1, v.size * f.unit), n * 0.173 + 0.31, v.dense] });
    } };
  },
};
