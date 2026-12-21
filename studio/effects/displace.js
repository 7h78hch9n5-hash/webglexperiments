/* Displace: the picture pushes itself around by its own brightness, from the gallery's Self displacement (kit/glitch.js sdPass).
   Brightness: each pixel is taken from a spot moved along Direction by how bright it is round there. Melt: the last frame drawn,
   pushed a little and laid over the new one, so it runs and drips. Glass: moved along the slope of the brightness, like ribbed
   glass. Fringe splits red and blue along the move. See-through parts move with the colour. */
import { program, target, draw } from '../core/gl.js';

const FS = `#version 300 es
precision highp float;
uniform sampler2D uTex, uPrev;
uniform vec2 uRes;
uniform vec4 uA, uB;     // mode, amount px, direction rad, scale px | -, twist, trail, fringe
out vec4 o;
float L(sampler2D t, vec2 p){ return dot(texture(t,p).rgb,vec3(0.2126,0.7152,0.0722)); }
float Ls(sampler2D t, vec2 p, vec2 s){ return (L(t,p)*2.+L(t,p+vec2(s.x,0.))+L(t,p-vec2(s.x,0.))+L(t,p+vec2(0.,s.y))+L(t,p-vec2(0.,s.y)))/6.; }
vec4 fr(sampler2D t, vec2 p, vec2 d, float f){ vec4 r=texture(t,p-d*(1.+f)), g=texture(t,p-d), b=texture(t,p-d*(1.-f)); return vec4(r.r,g.g,b.b,max(g.a,max(r.a,b.a))); }
vec2 dv(float a){ return vec2(cos(a),-sin(a)); }
void main(){ vec2 uv=gl_FragCoord.xy/uRes, px=1./uRes, s=px*max(uA.w,1.); float m=uA.x;
  if(m<0.5){ float l=Ls(uTex,uv,s); vec2 d=dv(uA.z+uB.y*6.2832*l)*(l-0.5)*2.*uA.y*px; o=fr(uTex,uv,d,uB.w); return; }
  if(m<1.5){ float l=Ls(uPrev,uv,s); vec2 d=dv(uA.z+uB.y*6.2832*l)*(0.15+l)*uA.y*0.06*px; o=mix(texture(uTex,uv),fr(uPrev,uv,d,uB.w),uB.z); return; }
  vec2 g=vec2(Ls(uTex,uv+vec2(s.x,0.),s)-Ls(uTex,uv-vec2(s.x,0.),s),Ls(uTex,uv+vec2(0.,s.y),s)-Ls(uTex,uv-vec2(0.,s.y),s));
  o=fr(uTex,uv,g*uA.y*2.*px,uB.w); }`;

export default {
  kind: 'displace', name: 'Displace',
  rows: [
    { k: 'mode', type: 'chips', label: 'How', value: 'bright', options: [['bright', 'Brightness'], ['melt', 'Melt'], ['glass', 'Glass']] },
    { k: 'amt', label: 'Amount', min: 0, max: 200, step: 0.5, value: 24, format: (v) => v.toFixed(1) + ' px' },
    { k: 'dir', label: 'Direction', min: 0, max: 360, step: 1, value: 90, format: (v) => Math.round(v) + '°' },
    { k: 'spin', label: 'Direction turns', min: -180, max: 180, step: 1, value: 0, format: (v) => Math.round(v) + '°/s' },
    { k: 'scale', label: 'Scale', min: 1, max: 60, step: 0.5, value: 6, format: (v) => v.toFixed(1) + ' px', tip: 'How wide an area the brightness is read over.' },
    { k: 'twist', label: 'Twist', min: 0, max: 2, step: 0.01, value: 0, format: (v) => v.toFixed(2) },
    { k: 'feed', label: 'Trail', min: 0, max: 0.995, step: 0.005, value: 0.9, format: (v) => Math.round(v * 100) + '%', when: (v) => v.mode === 'melt' },
    { k: 'fringe', label: 'Fringe', min: 0, max: 1, step: 0.01, value: 0, format: (v) => (v ? v.toFixed(2) : 'off') },
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'displace');
    let A = null, B = null, live = false;
    return {
      render(src, dst, f, v) {
        const m = v.mode === 'melt' ? 1 : v.mode === 'glass' ? 2 : 0;
        if (!A || A.w !== src.w || A.h !== src.h) { [A, B].forEach((t) => t && t.dispose()); A = target(gl, src.w, src.h, { float: true }); B = target(gl, src.w, src.h, { float: true }); live = false; }
        if (f.jumped) live = false;                       // a scrub or a render starts the trail afresh
        if (m === 1 && !live) host.engine.blit(src, B);
        const dir = (v.dir + f.t * v.spin) * Math.PI / 180;
        draw(gl, prog, A, { uTex: { tex: src.tex }, uPrev: { tex: B.tex }, uRes: [src.w, src.h],
          uA: [m, v.amt * f.unit, dir, v.scale * f.unit], uB: [0, v.twist, Math.min(0.995, v.feed), v.fringe] });
        live = m === 1;
        host.engine.blit(A, dst);
        [A, B] = [B, A];
      },
      dispose() { [A, B].forEach((t) => t && t.dispose()); },
    };
  },
};
