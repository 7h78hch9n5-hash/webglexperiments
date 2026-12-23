/* Displace: the picture pushes itself around by its own brightness, from the gallery's Self displacement (kit/glitch.js sdPass).
   Brightness: each pixel is taken from a spot moved along Direction by how bright it is round there. Melt: the last frame drawn,
   pushed a little and laid over the new one, so it runs and drips. Glass: moved along the slope of the brightness, like ribbed
   glass. Smoke: the last frame carried along slow swirls and round the picture's own bright edges, the new one laid in where it is
   brighter, so light trails off like smoke (its speed is per second, whatever the frame rate). Fringe splits red and blue along the move. See-through parts move with the colour. */
import { program, target, draw } from '../core/gl.js';

const FS = `#version 300 es
precision highp float;
uniform sampler2D uTex, uPrev;
uniform vec2 uRes;
uniform vec4 uA, uB;     // mode, amount px, direction rad, scale px | clock (Smoke), twist, trail, fringe
uniform float uK;        // Smoke: this frame's length in sixtieths of a second
out vec4 o;
float L(sampler2D t, vec2 p){ return dot(texture(t,p).rgb,vec3(0.2126,0.7152,0.0722)); }
float Ls(sampler2D t, vec2 p, vec2 s){ return (L(t,p)*2.+L(t,p+vec2(s.x,0.))+L(t,p-vec2(s.x,0.))+L(t,p+vec2(0.,s.y))+L(t,p-vec2(0.,s.y)))/6.; }
vec4 fr(sampler2D t, vec2 p, vec2 d, float f){ vec4 r=texture(t,p-d*(1.+f)), g=texture(t,p-d), b=texture(t,p-d*(1.-f)); return vec4(r.r,g.g,b.b,max(g.a,max(r.a,b.a))); }
float hN(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hN(i),hN(i+vec2(1.,0.)),f.x),mix(hN(i+vec2(0.,1.)),hN(i+1.),f.x),f.y); }
float fN(vec2 p){ return vN(p)*.6+vN(p*2.1+7.)*.3+vN(p*4.3+3.)*.1; }
vec2 dv(float a){ return vec2(cos(a),-sin(a)); }
void main(){ vec2 uv=gl_FragCoord.xy/uRes, px=1./uRes, s=px*max(uA.w,1.); float m=uA.x;
  if(m<0.5){ float l=Ls(uTex,uv,s); vec2 d=dv(uA.z+uB.y*6.2832*l)*(l-0.5)*2.*uA.y*px; o=fr(uTex,uv,d,uB.w); return; }
  if(m<1.5){ float l=Ls(uPrev,uv,s); vec2 d=dv(uA.z+uB.y*6.2832*l)*(0.15+l)*uA.y*0.06*px; o=mix(texture(uTex,uv),fr(uPrev,uv,d,uB.w),uB.z); return; }
  if(m>2.5){ vec2 q=gl_FragCoord.xy/(max(uA.w,1.)*24.); float tt=uB.x*0.15, e=0.35, n0=fN(q+vec2(0.,tt));
    vec2 cu=vec2(fN(q+vec2(0.,e+tt))-n0,n0-fN(q+vec2(e,tt)))/e;
    vec2 gp=vec2(Ls(uPrev,uv+vec2(s.x,0.),s)-Ls(uPrev,uv-vec2(s.x,0.),s),Ls(uPrev,uv+vec2(0.,s.y),s)-Ls(uPrev,uv-vec2(0.,s.y),s));
    vec2 d=(cu+dv(uA.z)*0.6+vec2(gp.y,-gp.x)*uB.y*8.)*uA.y*0.06*uK*px;
    vec2 b=px*1.5*min(uK,1.), c=uv-d; vec4 pv=(fr(uPrev,uv,d,uB.w)*2.+texture(uPrev,c+vec2(b.x,0.))+texture(uPrev,c-vec2(b.x,0.))+texture(uPrev,c+vec2(0.,b.y))+texture(uPrev,c-vec2(0.,b.y)))/6.;
    o=max(texture(uTex,uv),pv*uB.z); return; }
  vec2 g=vec2(Ls(uTex,uv+vec2(s.x,0.),s)-Ls(uTex,uv-vec2(s.x,0.),s),Ls(uTex,uv+vec2(0.,s.y),s)-Ls(uTex,uv-vec2(0.,s.y),s));
  o=fr(uTex,uv,g*uA.y*2.*px,uB.w); }`;

export default {
  kind: 'displace', name: 'Displace',
  level: (v, x) => ({ amt: v.amt * x }),
  rows: [
    { k: 'mode', type: 'chips', label: 'How', value: 'bright', options: [['bright', 'Brightness'], ['melt', 'Melt'], ['smoke', 'Smoke'], ['glass', 'Glass']] },
    { k: 'amt', label: 'Amount', min: 0, max: 200, step: 0.5, value: 24, format: (v) => v.toFixed(1) + ' px' },
    { k: 'dir', label: 'Direction', min: 0, max: 360, step: 1, value: 90, format: (v) => Math.round(v) + '°' },
    { k: 'spin', label: 'Direction turns', min: -180, max: 180, step: 1, value: 0, format: (v) => Math.round(v) + '°/s' },
    { k: 'scale', label: 'Scale', min: 1, max: 60, step: 0.5, value: 6, format: (v) => v.toFixed(1) + ' px', tip: 'How wide an area the brightness is read over.' },
    { k: 'twist', label: 'Twist', min: 0, max: 2, step: 0.01, value: 0, format: (v) => v.toFixed(2) },
    { k: 'feed', label: 'Trail', min: 0, max: 0.995, step: 0.005, value: 0.9, format: (v) => Math.round(v * 100) + '%', when: (v) => v.mode === 'melt' || v.mode === 'smoke' },
    { k: 'fringe', label: 'Fringe', min: 0, max: 1, step: 0.01, value: 0, format: (v) => (v ? v.toFixed(2) : 'off') },
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'displace');
    let A = null, B = null, live = false;
    return {
      render(src, dst, f, v) {
        const m = { melt: 1, glass: 2, smoke: 3 }[v.mode] || 0, runs = m === 1 || m === 3;
        if (!A || A.w !== src.w || A.h !== src.h) { [A, B].forEach((t) => t && t.dispose()); A = target(gl, src.w, src.h, { float: true }); B = target(gl, src.w, src.h, { float: true }); live = false; }
        if (f.jumped) live = false;                       // a scrub or a render starts the trail afresh
        if (runs && !live) host.engine.blit(src, B);
        const dir = (v.dir + f.t * v.spin) * Math.PI / 180;
        const k = m === 3 ? Math.min(4, (f.dt || 0) * 60) : 1, trail = Math.min(0.995, v.feed);
        draw(gl, prog, A, { uTex: { tex: src.tex }, uPrev: { tex: B.tex }, uRes: [src.w, src.h],
          uA: [m, v.amt * f.unit, dir, v.scale * f.unit], uB: [f.t % 3600, v.twist, m === 3 ? Math.pow(trail, k) : trail, v.fringe], uK: k });
        live = runs;
        host.engine.blit(A, dst);
        [A, B] = [B, A];
      },
      dispose() { [A, B].forEach((t) => t && t.dispose()); },
    };
  },
};
