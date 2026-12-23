/* Blur: Soft (a gaussian, two passes, across and down), Zoom (streaked out from a point, like a fast push in) or Motion (along a
   line). Works on see-through parts too (the colour is premultiplied, so edges stay clean). */
import { program, target, draw } from '../core/gl.js';
import { HEAD, HASH, px, deg, f2 } from './common.js';

const FS = HEAD + 'uniform vec4 uK;\nuniform vec2 uD;\n' + HASH +
  'void main(){ vec2 p=gl_FragCoord.xy/uRes; vec4 a=vec4(0.); float ws=0., j=hh(gl_FragCoord.xy)-0.5;\n' +
  '  if(uK.x<0.5){ for(int i=-12;i<=12;i++){ float t=float(i)/12., w=exp(-t*t*4.); a+=texture(uTex,p+uD*t)*w; ws+=w; } o=a/ws; return; }\n' +
  '  vec2 c=uK.yz; for(int i=0;i<32;i++){ float t=(float(i)+j)/31.;\n' +
  '    vec2 q=uK.x<1.5?c+(p-c)*(1.-uK.w*t):p+uD*(t-0.5); float w=1.-t*0.5; a+=texture(uTex,q)*w; ws+=w; } o=a/ws; }';

export default {
  kind: 'blur', name: 'Blur', group: 'Distort',
  level: (v, x) => ({ amt: v.amt * x, zoom: v.zoom * x }),
  rows: [
    { k: 'mode', type: 'chips', seg: true, label: 'Blur', value: 'soft', options: [['soft', 'Soft'], ['zoom', 'Zoom'], ['motion', 'Motion']] },
    { k: 'amt', label: 'Amount', min: 0, max: 200, step: 0.5, value: 12, format: px, when: (v) => v.mode !== 'zoom', tip: 'How far it spreads, in pixels at 1080 high.' },
    { k: 'zoom', label: 'Zoom', min: 0, max: 0.8, step: 0.005, value: 0.1, format: f2, when: (v) => v.mode === 'zoom' },
    { k: 'dir', label: 'Direction', min: -180, max: 180, step: 1, value: 0, format: deg, when: (v) => v.mode === 'motion' },
    { k: 'cx', label: 'Point across', min: -1, max: 1, step: 0.01, value: 0, format: f2, when: (v) => v.mode === 'zoom' },
    { k: 'cy', label: 'Point up', min: -1, max: 1, step: 0.01, value: 0, format: f2, when: (v) => v.mode === 'zoom' },
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'blur');
    let mid = null;
    return {
      render(src, dst, f, v) {
        const R = [src.w, src.h], a = v.amt * f.unit;
        if (v.mode === 'soft') {
          if (!mid || mid.w !== src.w || mid.h !== src.h) { if (mid) mid.dispose(); mid = target(gl, src.w, src.h, { float: true }); }
          draw(gl, prog, mid, { uTex: { tex: src.tex }, uRes: R, uK: [0, 0, 0, 0], uD: [a / src.w, 0] });
          draw(gl, prog, dst, { uTex: { tex: mid.tex }, uRes: R, uK: [0, 0, 0, 0], uD: [0, a / src.h] });
          return;
        }
        const an = v.dir * Math.PI / 180;
        draw(gl, prog, dst, { uTex: { tex: src.tex }, uRes: R, uK: [v.mode === 'zoom' ? 1 : 2, 0.5 + v.cx * 0.5, 0.5 + v.cy * 0.5, v.zoom], uD: [Math.cos(an) * a / src.w, Math.sin(an) * a / src.h] });
      },
      dispose() { if (mid) mid.dispose(); },
    };
  },
};
