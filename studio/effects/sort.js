/* Pixel sort: along one direction the picture is cut into runs (where it is brighter, or darker, than the threshold; a run is at
   most Length long) and each run's pixels are put in order, dark to bright or round the colour wheel, so it streaks. From the
   gallery (kit/glitch.js FS_PS): one pass; a pixel finds its run on a lattice of 33 steps at most, ranks the run's samples and
   takes the one whose rank is its own place in the run. On type alone (f.ink) every run counts, and ink goes to one end of it. */
import { program, draw } from '../core/gl.js';
import { pct, sl, seg, px0, deg } from './common.js';
import { gate } from './when.js';

const FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform vec4 uA, uB, uC;
uniform float uInk;
out vec4 o;
float hh(float n){ return fract(sin(n*91.345+uC.z*17.13)*43758.5453); }
float lum(vec3 c){ return dot(c,vec3(0.2126,0.7152,0.0722)); }
float key(vec4 t){ if(uInk>0.5) return t.a; vec3 c=t.rgb; if(uB.y<0.5) return lum(c); float mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b)), d=mx-mn; if(d<1e-4) return 0.;
  return (mx==c.r ? mod((c.g-c.b)/d,6.) : mx==c.g ? (c.b-c.r)/d+2. : (c.r-c.g)/d+4.)/6.; }
bool tk(vec2 p, out vec4 c){ c=vec4(0.); if(p.x<0.||p.y<0.||p.x>uRes.x||p.y>uRes.y) return false; c=texture(uTex,p/uRes); float l=lum(c.rgb);
  return uB.x>1.5||uInk>0.5 ? true : uB.x<0.5 ? l>uA.w : l<uA.w; }
void main(){ vec2 p=gl_FragCoord.xy, d=uA.xy, n=vec2(-d.y,d.x); float s=uA.z; vec4 own=texture(uTex,p/uRes); o=own;
  float row=floor(dot(p,n)/uC.x); vec4 c; if(hh(row)>uB.w||!tk(p,c)) return;
  float L=max(2.,floor(uC.w*mix(1.-uC.y,1.,hh(row+7.7)))), u=dot(p,d)/s+floor(hh(row+3.1)*L), i0=floor(u), lo=floor(i0/L)*L;
  vec2 b=p+d*((i0+0.5-u)*s); int at=int(i0-lo), a=at, e=at, top=int(L)-1; vec4 cs[33]; float ks[33];
  if(!tk(b,c)) return; cs[at]=c;
  for(int k=1;k<33;k++){ if(at-k<0||!tk(b-d*s*float(k),c)) break; cs[at-k]=c; a=at-k; }
  for(int k=1;k<33;k++){ if(at+k>top||!tk(b+d*s*float(k),c)) break; cs[at+k]=c; e=at+k; }
  if(e==a) return;
  for(int i=0;i<33;i++){ ks[i]=(i<a||i>e)?0.:key(cs[i]); }
  float r=clamp(u-lo-0.5-float(a),0.,float(e-a)); int k0=int(floor(r)), k1=min(k0+1,e-a); vec4 A=own, B=own;
  for(int i=0;i<33;i++){ if(i<a||i>e) continue; int rk=0; float ki=ks[i];
    for(int j=0;j<33;j++){ if(j<a||j>e) continue; if(ks[j]<ki||(ks[j]==ki&&j<i)) rk++; }
    if(rk==k0) A=cs[i]; if(rk==k1) B=cs[i]; }
  o=mix(own,mix(A,B,fract(r)),uB.z); }`;

export default {
  kind: 'sort', name: 'Pixel sort', group: 'Distort', timed: true,
  rows: [
    seg('mode', 'Sorts', 'bright', [['bright', 'Bright parts'], ['dark', 'Dark parts'], ['all', 'Everything']], 'Which parts streak: what is brighter than the threshold, what is darker, or the whole picture in even runs.'),
    sl('thr', 'Threshold', 0, 1, 0.01, 0.45, pct, 'Where bright and dark part.', (v) => v.mode !== 'all'),
    sl('len', 'Length', 8, 800, 1, 160, px0, 'The longest a streak gets.'),
    sl('vary', 'Length varies', 0, 1, 0.01, 0.5, pct, 'How much the length differs from line to line.'),
    sl('dir', 'Direction', 0, 360, 1, 90, deg, 'Which way the streaks run: the bright end points this way. 90°: down, 0°: right.'),
    seg('by', 'In order of', 'bright', [['bright', 'Brightness'], ['hue', 'Colour']]),
    sl('share', 'Lines sorted', 0, 1, 0.01, 1, pct, 'The share of lines that streak.'),
    sl('lw', 'Line height', 1, 64, 1, 2, px0, 'How thick the lines are that share a length and a starting point. Higher: bands.'),
    sl('rate', 'New streaks', 0, 24, 0.5, 0, (v) => (v ? v.toFixed(1) + ' /s' : 'held'), 'How often the lines get new lengths and starting points.'),
    sl('amt', 'Amount', 0, 1, 0.01, 1, pct),
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'sort'), when = gate();
    return { render(src, dst, f, v) {
      const g = when(f, v), len = Math.max(2, v.len * f.unit * g.e), cells = Math.min(33, Math.round(len)), d = v.dir * Math.PI / 180;
      if (!(g.e > 0 && v.amt > 0)) { host.engine.blit(src, dst); return; }
      const seed = (g.n % 89) * 0.61 + (v.rate > 0 ? (Math.floor(f.t * v.rate + 1e-4) % 997) * 0.173 : 0);
      draw(gl, prog, dst, { uTex: { tex: src.tex }, uRes: [src.w, src.h], uInk: f.ink ? 1 : 0, uA: [Math.cos(d), -Math.sin(d), len / cells, v.thr],
        uB: [{ dark: 1, all: 2 }[v.mode] || 0, v.by === 'hue' ? 1 : 0, v.amt, v.share], uC: [Math.max(1, v.lw * f.unit), v.vary, seed, cells] });
    } };
  },
};
