/* Echo: what was drawn lingers and fades, each frame laid under the new one a little moved (zoomed, turned, drifted), so trails
   and tunnels grow out of anything moving. It remembers, so a jump of the clock (scrub, loop, a render's start) starts it empty:
   a render from the start matches playing from the start. */
import { program, target, draw } from '../core/gl.js';
import { HEAD, pct, deg, f2, px } from './common.js';

const FS = HEAD + 'uniform sampler2D uPrev;\nuniform vec4 uK, uM;\n' +
  'void main(){ vec2 p=gl_FragCoord.xy/uRes, as=vec2(uRes.x/uRes.y,1.); vec4 s=texture(uTex,p);\n' +
  '  vec2 v=(p-0.5)*as; float c=cos(uM.y), n=sin(uM.y); v=vec2(v.x*c-v.y*n,v.x*n+v.y*c)/uM.x; vec2 q=v/as+0.5-uM.zw;\n' +
  '  vec4 b=(q.x<0.||q.y<0.||q.x>1.||q.y>1.)?vec4(0.):texture(uPrev,q)*uK.x;\n' +
  '  if(uK.y>1.5) { o=s+b; o.a=min(o.a,1.); }\n' +
  '  else if(uK.y>0.5) o=max(s,b);\n' +
  '  else o=s+b*(1.-s.a); }';

export default {
  kind: 'echo', name: 'Echo', feeds: true, group: 'Time',
  rows: [
    { k: 'keep', label: 'Lingers', min: 0, max: 0.995, step: 0.005, value: 0.85, format: pct, tip: 'How much of the last frame stays each frame. High: long trails.' },
    { k: 'how', type: 'chips', seg: true, label: 'Laid', value: 'under', options: [['under', 'Under'], ['bright', 'Brightest'], ['add', 'Added']] },
    { k: 'zoom', label: 'Zoom', min: -5, max: 5, step: 0.05, value: 0, format: (v) => (v ? v.toFixed(2) + '%' : 'none'), tip: 'Each echo a little larger (or smaller): a tunnel.' },
    { k: 'turn', label: 'Turn', min: -10, max: 10, step: 0.05, value: 0, format: (v) => (v ? v.toFixed(2) + '°' : 'none') },
    { k: 'dx', label: 'Drift across', min: -20, max: 20, step: 0.1, value: 0, format: px },
    { k: 'dy', label: 'Drift up', min: -20, max: 20, step: 0.1, value: 0, format: px },
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'echo');
    let A = null, B = null, live = false;
    return {
      render(src, dst, f, v) {
        if (!A || A.w !== src.w || A.h !== src.h) { [A, B].forEach((t) => t && t.dispose()); A = target(gl, src.w, src.h, { float: true }); B = target(gl, src.w, src.h, { float: true }); live = false; }
        if (f.jumped) live = false;
        // per frame at 60 a second, so a slower or faster frame rate keeps the same trails
        const k = Math.min(1, (f.dt || 1 / 60) * 60), keep = live ? Math.pow(v.keep, k) : 0;
        draw(gl, prog, A, { uTex: { tex: src.tex }, uPrev: { tex: B.tex }, uRes: [src.w, src.h],
          uK: [keep, v.how === 'add' ? 2 : v.how === 'bright' ? 1 : 0, 0, 0],
          uM: [1 + v.zoom / 100 * k, v.turn * Math.PI / 180 * k, v.dx * f.unit / src.w * k, v.dy * f.unit / src.h * k] });
        live = true;
        host.engine.blit(A, dst);
        [A, B] = [B, A];
      },
      dispose() { [A, B].forEach((t) => t && t.dispose()); },
    };
  },
};
