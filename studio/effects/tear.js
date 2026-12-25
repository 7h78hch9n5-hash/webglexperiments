/* Tear: a signal glitch. The picture is cut into bands that slide sideways by uneven amounts, some with their colours pulled
   apart; a new pattern a few times a second. The pattern comes from the clock's time, so a render repeats it. Put a sound hit
   or a note on Amount to tear on the beat. */
import { program, draw } from '../core/gl.js';
import { HEAD, HASH, pct, offOr, px } from './common.js';

const FS = HEAD + 'uniform vec4 uK, uL;\n' + HASH +
  'void main(){ vec2 p=gl_FragCoord.xy/uRes; float y=p.y, band=floor(y*uK.y+h1(floor(y*uK.y*0.37)+uK.z)*0.999), r=h1(band*1.7+uK.z);\n' +
  '  float on=step(1.-uK.w,h1(band*3.1+uK.z*1.3)); float sh=(r-0.5)*2.*uK.x*on/uRes.x; float cs=uL.x*on*h1(band+7.7+uK.z)/uRes.x;\n' +
  '  vec2 q=vec2(p.x+sh,y); if(uL.y>0.5) q.x=fract(q.x); vec4 G=texture(uTex,q), R=texture(uTex,q+vec2(cs,0.)), B=texture(uTex,q-vec2(cs,0.));\n' +
  '  o=vec4(R.r,G.g,B.b,max(G.a,max(R.a,B.a))); }';

export default {
  kind: 'tear', name: 'Tear', group: 'Distort',
  level: (v, x) => ({ amt: v.amt * x, split: v.split * x }),
  rows: [
    { k: 'amt', label: 'Amount', min: 0, max: 600, step: 1, value: 60, format: offOr(px), tip: 'How far the bands slide, in pixels at 1080 high.' },
    { k: 'bands', label: 'Bands', min: 2, max: 120, step: 1, value: 24, format: (v) => String(Math.round(v)) },
    { k: 'share', label: 'Torn', min: 0, max: 1, step: 0.01, value: 0.35, format: pct, tip: 'The share of bands that slide.' },
    { k: 'rate', label: 'New pattern', min: 0, max: 30, step: 0.5, value: 8, format: (v) => (v ? v.toFixed(1) + ' /s' : 'held') },
    { k: 'split', label: 'Colour split', min: 0, max: 80, step: 0.5, value: 6, format: offOr(px) },
    { k: 'wrap', type: 'chips', seg: true, label: 'At the edge', value: 'wrap', options: [['wrap', 'Wraps round'], ['stop', 'Stops']] },
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'tear');
    return {
      render(src, dst, f, v) {
        const n = v.rate > 0 ? Math.floor(f.t * v.rate + 1e-4) : 0;
        draw(gl, prog, dst, { uTex: { tex: src.tex }, uRes: [src.w, src.h], uK: [v.amt * f.unit, Math.round(v.bands), (n % 997) * 0.731 + 0.13, v.share], uL: [v.split * f.unit, v.wrap === 'wrap' ? 1 : 0, 0, 0] });
      },
    };
  },
};
