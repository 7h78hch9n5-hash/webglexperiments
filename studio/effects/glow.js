/* Glow: a bloom, from the gallery's Glow layer (kit/glitch.js gwPass). The parts brighter than Threshold (with a soft knee)
   are taken at half size, halved six more times (dual Kawase, weighted against single bright pixels), added back up with each
   size weighted round the Radius, and laid over the picture times Amount and Tint. On a layer with see-through parts the glow
   spreads into them. */
import { program, target, draw, hexRGB } from '../core/gl.js';
import { INK } from './common.js';

const N = 7, HEAD = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex;\nuniform vec2 uRes, uPx;\nuniform vec4 uK;\nout vec4 o;\n';
const FS_PRE = HEAD + 'uniform float uInk;\nvec4 thr(vec4 c){ float b=uInk>0.5?c.a:max(c.r,max(c.g,c.b)); float s=clamp(b-uK.x+uK.y,0.,2.*uK.y); s=s*s/(4.*uK.y+1e-4); return c*max(s,b-uK.x)/max(b,1e-4); }\n' +
  'vec4 tap(vec2 p, float k, inout float n){ vec4 c=thr(texture(uTex,p)); float w=uInk>0.5?k:k/(1.+max(c.r,max(c.g,c.b))); n+=w; return c*w; }\n' +
  'void main(){ vec2 p=gl_FragCoord.xy/uRes, h=uPx; float n=0.; vec4 s=tap(p,4.,n)+tap(p-h,1.,n)+tap(p+h,1.,n)+tap(p+vec2(h.x,-h.y),1.,n)+tap(p+vec2(-h.x,h.y),1.,n); o=s/n; }';
const FS_DOWN = HEAD + 'void main(){ vec2 p=gl_FragCoord.xy/uRes, h=uPx; o=(texture(uTex,p)*4.+texture(uTex,p-h)+texture(uTex,p+h)+texture(uTex,p+vec2(h.x,-h.y))+texture(uTex,p+vec2(-h.x,h.y)))/8.; }';
const UP = 'vec4 up(vec2 p, vec2 h){ return (texture(uTex,p+vec2(-2.*h.x,0.))+texture(uTex,p+vec2(2.*h.x,0.))+texture(uTex,p+vec2(0.,-2.*h.y))+texture(uTex,p+vec2(0.,2.*h.y))+' +
  '2.*(texture(uTex,p+h)+texture(uTex,p-h)+texture(uTex,p+vec2(h.x,-h.y))+texture(uTex,p+vec2(-h.x,h.y))))/12.; }\n';
const FS_UP = HEAD + 'uniform sampler2D uB;\n' + UP + 'void main(){ vec2 p=gl_FragCoord.xy/uRes; o=up(p,uPx*0.5)*uK.y+texture(uB,p)*uK.x; }';
// [studio] the glow is light: it adds to the colour and, where the picture was see-through, makes it as opaque as it is bright
const FS_MIX = HEAD + 'uniform sampler2D uB;\nuniform vec3 uC;\n' + INK + UP +
  'void main(){ vec2 p=gl_FragCoord.xy/uRes; vec4 b=texture(uB,p), a=up(p,uPx*0.5)*uK.x; if(uInk>0.5){ o=layInk(b,a,uC); return; } vec3 g=a.rgb*uC; o=vec4(b.rgb+g, clamp(b.a+max(g.r,max(g.g,g.b)),0.,1.)); }';
const MORE = 30;                                           // on type alone (f.ink): small letters are little light

export default {
  kind: 'glow', name: 'Glow',
  level: (v, x) => ({ amt: v.amt * x }),
  rows: [
    { k: 'amt', label: 'Amount', min: 0, max: 4, step: 0.01, value: 0.8, format: (v) => v.toFixed(2) },
    { k: 'rad', label: 'Radius', min: 2, max: 400, step: 1, value: 40, format: (v) => Math.round(v) + ' px', tip: 'How far the glow spreads, in pixels at 1080 high.' },
    { k: 'thr', label: 'Threshold', min: 0, max: 2, step: 0.01, value: 0.6, format: (v) => v.toFixed(2), tip: 'Only what is brighter than this glows.' },
    { k: 'knee', label: 'Softness', min: 0, max: 1, step: 0.01, value: 0.5, format: (v) => Math.round(v * 100) + '%' },
    { type: 'color', colors: [{ k: 'tint', label: 'Tint', value: '#ffffff' }] },
  ],
  create(host) {
    const gl = host.gl;
    const P = { pre: program(gl, FS_PRE, 'glow-pre'), down: program(gl, FS_DOWN, 'glow-down'), up: program(gl, FS_UP, 'glow-up'), mix: program(gl, FS_MIX, 'glow-mix') };
    let D = [], U = [], w = 0, h = 0;
    const alloc = (W, H) => {
      D.concat(U).forEach((t) => t.dispose()); D = []; U = []; w = W; h = H;
      for (let i = 0; i < N; i++) {
        const a = Math.max(1, Math.ceil(W / Math.pow(2, i + 1))), b = Math.max(1, Math.ceil(H / Math.pow(2, i + 1)));
        D.push(target(gl, a, b, { float: true })); U.push(target(gl, a, b, { float: true }));
      }
    };
    return {
      render(src, dst, f, v) {
        if (src.w !== w || src.h !== h) alloc(src.w, src.h);
        const thr = +v.thr, knee = Math.max(0.002, v.knee * 0.5), R = Math.max(1, v.rad * f.unit), c = Math.log2(R) - 1;
        let ws = 0; const wt = D.map((_, i) => { const x = Math.exp(-0.5 * (i - c) * (i - c)); ws += x; return x; });
        draw(gl, P.pre, D[0], { uTex: { tex: src.tex }, uRes: [D[0].w, D[0].h], uPx: [1 / w, 1 / h], uK: [thr, knee, 0, 0], uInk: f.ink ? 1 : 0 });
        for (let i = 1; i < N; i++) draw(gl, P.down, D[i], { uTex: { tex: D[i - 1].tex }, uRes: [D[i].w, D[i].h], uPx: [1 / D[i - 1].w, 1 / D[i - 1].h] });
        for (let i = N - 1; i >= 0; i--) {
          const a = i === N - 1 ? D[i] : U[i + 1];
          draw(gl, P.up, U[i], { uTex: { tex: a.tex }, uB: { tex: D[i].tex }, uRes: [U[i].w, U[i].h], uPx: [1 / a.w, 1 / a.h], uK: [wt[i] / ws, i === N - 1 ? 0 : 1, 0, 0] });
        }
        draw(gl, P.mix, dst, { uTex: { tex: U[0].tex }, uB: { tex: src.tex }, uRes: [w, h], uPx: [1 / U[0].w, 1 / U[0].h], uK: [v.amt * (f.ink ? MORE : 1), 0, 0, 0], uC: hexRGB(v.tint), uInk: f.ink ? 1 : 0 });
      },
      dispose() { D.concat(U).forEach((t) => t.dispose()); },
    };
  },
};
