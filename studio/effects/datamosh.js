/* Datamosh: the picture behaves like a video file with its keyframes torn out: the old picture sticks and is dragged along by the
   new motion, melting into the next shot. From the gallery (kit/glitch.js dmPass, from Spectrogram): the motion between two frames is
   found block by block, the stale picture is pushed along it, and blocks snap back clean now and then.
   It remembers frames, so a jump of the clock starts it clean; a render from the start matches playing from the start. Best with motion. */
import { program, target, draw } from '../core/gl.js';
import { HEAD, pct, offOr, sl, seg, times } from './common.js';
import { hash, gate } from './when.js';

const FS_LUM = '#version 300 es\nprecision highp float;\nuniform sampler2D uSrc; uniform vec2 uSrcRes; uniform float uB, uInk; out vec4 o;\n' +
  'void main(){ vec2 base=floor(gl_FragCoord.xy)*uB; float s=0.;\n' +
  '  for(int j=0;j<4;j++) for(int i=0;i<4;i++){ vec2 p=base+(vec2(i,j)+0.5)*uB*0.25; vec4 c=texture(uSrc,p/uSrcRes); s+=uInk>0.5?c.a:dot(c.rgb,vec3(0.299,0.587,0.114)); }\n' +
  '  o=vec4(s/16.,0.,0.,1.); }';
// for each block, the step (-3..3 blocks each way) that best explains it from the frame before
const FS_FLOW = '#version 300 es\nprecision highp float;\nuniform sampler2D uCurL, uPrevL; out vec4 o;\n' +
  'float L(sampler2D t, ivec2 q){ ivec2 s=textureSize(t,0); return texelFetch(t,clamp(q,ivec2(0),s-1),0).r; }\n' +
  'void main(){ ivec2 q=ivec2(gl_FragCoord.xy); float c[9]; int n=0;\n' +
  '  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ c[n]=L(uCurL,q+ivec2(i,j)); n++; }\n' +
  '  float best=1e9; vec2 bd=vec2(0.); float s0=0.;\n' +
  '  for(int dy=-3;dy<=3;dy++) for(int dx=-3;dx<=3;dx++){ float s=0.; n=0;\n' +
  '    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ s+=abs(c[n]-L(uPrevL,q+ivec2(i+dx,j+dy))); n++; }\n' +
  '    if(dx==0&&dy==0) s0=s; s+=0.012*length(vec2(dx,dy)); if(s<best){ best=s; bd=vec2(dx,dy); } }\n' +
  '  if(s0-best<0.01) bd=vec2(0.);\n' +
  '  o=vec4((bd+4.)/8.,0.,1.); }';
const FS_MOSH = '#version 300 es\nprecision highp float;\nuniform sampler2D uCur, uPrev, uMosh, uFlow; uniform vec2 uRes;\nuniform vec4 uP, uQ; out vec4 o;\n' +
  'float hb(vec2 p){ vec3 p3=fract(vec3(p.x,p.y,p.x)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }\n' +
  'vec2 F(ivec2 q){ ivec2 fs=textureSize(uFlow,0); return texelFetch(uFlow,clamp(q,ivec2(0),fs-1),0).xy*8.-4.; }\n' +
  'void main(){ vec2 px=gl_FragCoord.xy, blk=floor(px/uP.w); vec2 d=vec2(0.); float ws=0.;\n' +
  '  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ float w=(i==0&&j==0)?3.:1.; d+=F(ivec2(blk)+ivec2(i,j))*w; ws+=w; }\n' +
  '  d=floor(d/ws+0.5)*uP.w; if(hb(blk+uQ.z)<uQ.y) d=vec2(0.);\n' +
  '  vec4 m=texture(uMosh,(px+d*uP.x)/uRes), cur=texture(uCur,px/uRes);\n' +
  '  m+=(cur-texture(uPrev,(px+d)/uRes))*uP.y;\n' +
  '  if(hb(blk*1.37+uQ.x)<uP.z) m=cur;\n' +
  '  m=clamp(m,0.,4.); m.a=min(1.,max(m.a,max(m.r,max(m.g,m.b)))); o=m; }';
const FS_MIX = HEAD + 'uniform sampler2D uB; uniform float uK;\nvoid main(){ vec2 p=gl_FragCoord.xy/uRes; o=mix(texture(uTex,p),texture(uB,p),uK); }';

export default {
  kind: 'datamosh', name: 'Datamosh', group: 'Glitch', timed: true, play: { m: 'hits', src: ['beat'], every: 8, stay: 1.6, out: 0.7 },
  rows: [
    sl('amt', 'Amount', 0, 1, 0.01, 1, pct),
    sl('gain', 'Push', 0, 4, 0.01, 1.5, times, 'How hard the stale picture is dragged by the motion. Above 1 it overshoots and smears.'),
    sl('bleed', 'Bleed', 0, 1, 0.01, 0.12, offOr(pct), 'How much of the real new picture leaks in each frame. Low: the old picture lingers.'),
    sl('refresh', 'Blocks clear', 0, 1, 0.01, 0.05, offOr(pct), 'The share of blocks a second that snap back clean.'),
    sl('stick', 'Stuck blocks', 0, 1, 0.01, 0.15, offOr(pct), 'Blocks that never move during a mosh.'),
    seg('block', 'Block size', '16', [['8', '8 px'], ['16', '16 px'], ['32', '32 px'], ['64', '64 px']], 'The size of the squares motion is found in. Bigger: chunkier.'),
  ],
  create(host) {
    const gl = host.gl, P = { lum: program(gl, FS_LUM, 'mosh-lum'), flow: program(gl, FS_FLOW, 'mosh-flow'), mosh: program(gl, FS_MOSH, 'mosh'), mix: program(gl, FS_MIX, 'mosh-mix') }, when = gate();
    let T = null, key = '', was = null, seen = false;                      // was: the appearance now moshing; seen: prev holds a frame
    const drop = () => { if (T) Object.values(T).forEach((t) => t.dispose()); T = null; };
    const near = (t) => { gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return t; };
    return {
      render(src, dst, f, v) {
        const w = src.w, h = src.h, B = Math.max(2, Math.round(+v.block * f.unit)), k = w + 'x' + h + ':' + B, bw = Math.ceil(w / B), bh = Math.ceil(h / B), step = f.dt > 0;
        if (k !== key || !T) { drop(); key = k; const big = () => target(gl, w, h, { float: true }), sm = () => near(target(gl, bw, bh, { float: true })); T = { prev: big(), a: near(big()), b: near(big()), lc: sm(), lp: sm(), fl: sm() }; seen = false; was = null; }
        if (f.jumped) { seen = false; was = null; }
        if (!seen) { host.engine.blit(src, T.prev); seen = true; }
        const g = when(f, v), on = g.e > 0 && v.amt > 0, run = g.run || g.n;
        if (!on) { was = null; host.engine.blit(src, dst); }
        else {
          const first = was !== run; if (first) { host.engine.blit(T.prev, T.a); was = run; }                 // the keyframe is dropped: the last clean frame lives on
          if (step) {
            draw(gl, P.lum, T.lc, { uSrc: { tex: src.tex }, uSrcRes: [w, h], uB: B, uInk: f.ink ? 1 : 0 }); draw(gl, P.lum, T.lp, { uSrc: { tex: T.prev.tex }, uSrcRes: [w, h], uB: B, uInk: f.ink ? 1 : 0 });
            draw(gl, P.flow, T.fl, { uCurL: { tex: T.lc.tex }, uPrevL: { tex: T.lp.tex } });
            draw(gl, P.mosh, T.b, { uCur: { tex: src.tex }, uPrev: { tex: T.prev.tex }, uMosh: { tex: T.a.tex }, uFlow: { tex: T.fl.tex }, uRes: [w, h],
              uP: [first ? 0 : v.gain, first ? 0 : v.bleed, 1 - Math.pow(1 - Math.min(0.999, v.refresh), f.dt), B], uQ: [hash(Math.round(f.t * 240), 51) * 100, v.stick, hash(g.n, 52) * 100, 0] });
            [T.a, T.b] = [T.b, T.a];
          }
          draw(gl, P.mix, dst, { uTex: { tex: src.tex }, uB: { tex: T.a.tex }, uRes: [w, h], uK: v.amt * g.e * g.e * (3 - 2 * g.e) });
        }
        if (step) host.engine.blit(src, T.prev);
      },
      dispose: drop,
    };
  },
};
