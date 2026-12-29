/* Smear and Rays (from the gallery's layers of the same names, kit glitch smPass / ryPass). Both take only the bright parts of the
   picture and lay them back over it as light, so the picture itself stays sharp underneath. Two passes each, so no steps show:
   32 even steps over the whole length into a picture of its own, then that spread over one step with 12 jittered taps. */
import { program, target, draw, hexRGB } from '../core/gl.js';
import { HEAD, LAY, INK, HASH, pct, offOr, px, deg, f2, sway } from './common.js';

const LK = HEAD + 'uniform sampler2D uB;\nuniform vec4 uK, uL;\nuniform vec3 uC;\n' + HASH + LAY + INK +
  'vec4 br(vec2 q){ vec4 x=texture(uTex,q); float l=uInk>0.5?x.a:max(x.r,max(x.g,x.b)); return x*smoothstep(uL.x-0.12,uL.x+0.12,l+0.001); }\n';
const FS_SM = LK +
  'void main(){ vec2 p=gl_FragCoord.xy/uRes, d=uK.yz*uK.x/uRes; float one=step(0.5,uL.y); vec4 a=vec4(0.);\n' +
  '  if(uL.w<0.5){ float ws=0.; for(int i=0;i<32;i++){ float t=(float(i)+0.5)/32., s=mix(t*2.-1.,t,one), w=pow(1.-abs(s),uL.z); a+=br(p-d*s)*w; ws+=w; } o=a/ws; return; }\n' +
  '  float j=hh(gl_FragCoord.xy), st=mix(2.,1.,one)/32.; for(int i=0;i<12;i++){ a+=texture(uB,p-d*st*((float(i)+j)/12.-0.5)); }\n' +
  '  if(uInk>0.5) o=layInk(texture(uTex,p),a/12.*uK.w,uC); else o=layLight(texture(uTex,p),a.rgb/12.*uK.w*uC); }';
const FS_RY = LK +
  'vec2 at(vec2 v, float s){ float an=uL.z*s, c=cos(an), n=sin(an); return vec2(v.x*c-v.y*n,v.x*n+v.y*c)*(1.-uK.x*s); }\n' +
  'void main(){ vec2 p=gl_FragCoord.xy/uRes, as=vec2(uRes.x/uRes.y,1.), v=(p-uK.yz)*as; float way=uL.y; vec4 a=vec4(0.);\n' +
  '  if(uL.w<0.5){ float ws=0.; for(int i=0;i<32;i++){ float t=(float(i)+0.5)/32., s=way>1.5?t*2.-1.:way>0.5?-t:t, w=1.-abs(s); w*=w; a+=br(uK.yz+at(v,s)/as)*w; ws+=w; } o=a/ws; return; }\n' +
  '  float j=hh(gl_FragCoord.xy), st=(way>1.5?2.:1.)/32.; for(int i=0;i<12;i++){ a+=texture(uB,uK.yz+at(v,st*((float(i)+j)/12.-0.5))/as); }\n' +
  '  if(uInk>0.5) o=layInk(texture(uTex,p),a/12.*uK.w,uC); else o=layLight(texture(uTex,p),a.rgb/12.*uK.w*uC); }';

const MORE = 2;                                            // small type is thin: spread as far as a whole picture's light it would hardly show
function twoPass(host, fs, name, uniforms) {
  const gl = host.gl, prog = program(gl, fs, name);
  let mid = null;
  return {
    render(src, dst, f, v) {
      if (!mid || mid.w !== src.w || mid.h !== src.h) { if (mid) mid.dispose(); mid = target(gl, src.w, src.h, { float: true }); }
      const u = uniforms(f, v), tint = hexRGB(v.tint);
      const base = { uTex: { tex: src.tex }, uRes: [src.w, src.h], uK: f.ink ? [u.K[0], u.K[1], u.K[2], u.K[3] * MORE] : u.K, uC: tint, uInk: f.ink ? 1 : 0 };
      // (uB = the picture here: the texture being written must not stay bound, or the browser drops the draw)
      draw(gl, prog, mid, Object.assign({}, base, { uB: { tex: src.tex }, uL: [u.L[0], u.L[1], u.L[2], 0] }));
      draw(gl, prog, dst, Object.assign({}, base, { uB: { tex: mid.tex }, uL: [u.L[0], u.L[1], u.L[2], 1] }));
    },
    dispose() { if (mid) mid.dispose(); },
  };
}

export const smear = {
  kind: 'smear', name: 'Smear', group: 'Light',
  level: (v, x) => ({ amt: v.amt * x }),
  rows: [
    { k: 'amt', label: 'Amount', min: 0, max: 3, step: 0.01, value: 1, format: f2 },
    { k: 'len', label: 'Length', min: 0, max: 2000, step: 1, value: 240, format: px, tip: 'How far the bright parts are dragged, in pixels at 1080 high.' },
    { k: 'dir', label: 'Direction', min: -180, max: 180, step: 1, value: 90, format: deg, tip: '90° is up and down.' },
    { k: 'way', type: 'chips', seg: true, label: 'Drags', value: 'both', options: [['both', 'Both ways'], ['one', 'One way']] },
    { k: 'soft', label: 'Fades along', min: 0, max: 1, step: 0.01, value: 0.5, format: pct, tip: 'How fast it fades along its length.' },
    { k: 'thr', label: 'Threshold', min: 0, max: 1.5, step: 0.01, value: 0.3, format: f2, tip: 'Only what is brighter than this is dragged.' },
    { type: 'color', colors: [{ k: 'tint', label: 'Tint', value: '#ffffff' }] },
    { k: 'move', label: 'Moves', min: 0, max: 1, step: 0.01, value: 0, format: offOr(pct), tip: 'The direction sways and the length breathes on their own.' },
  ],
  create(host) {
    return twoPass(host, FS_SM, 'smear', (f, v) => {
      const t = f.t * 2.2, an = v.dir * Math.PI / 180 + v.move * 0.3 * sway(t, 0.31, 0);
      return { K: [v.len * f.unit * (1 + v.move * 0.45 * sway(t, 0.23, 1)), Math.cos(an), Math.sin(an), v.amt * v.amt * 10], L: [v.thr, v.way === 'one' ? 1 : 0, 0.5 + v.soft * 3] };
    });
  },
};

export const rays = {
  kind: 'rays', name: 'Rays', group: 'Light',
  level: (v, x) => ({ amt: v.amt * x }),
  rows: [
    { k: 'amt', label: 'Amount', min: 0, max: 3, step: 0.01, value: 1, format: f2 },
    { k: 'len', label: 'Length', min: 0, max: 1, step: 0.01, value: 0.5, format: pct, tip: 'A share of the way to the point.' },
    { k: 'way', type: 'chips', seg: true, label: 'Streaks', value: 'out', options: [['out', 'Outward'], ['in', 'Inward'], ['both', 'Both']] },
    { k: 'twist', label: 'Twist', min: -360, max: 360, step: 1, value: 0, format: deg, tip: 'The streaks curl round the point.' },
    { k: 'cx', label: 'Point across', min: -1, max: 1, step: 0.01, value: 0, format: f2 },
    { k: 'cy', label: 'Point up', min: -1, max: 1, step: 0.01, value: 0, format: f2 },
    { k: 'thr', label: 'Threshold', min: 0, max: 1.5, step: 0.01, value: 0.3, format: f2 },
    { type: 'color', colors: [{ k: 'tint', label: 'Tint', value: '#ffffff' }] },
    { k: 'move', label: 'Moves', min: 0, max: 1, step: 0.01, value: 0, format: offOr(pct), tip: 'The twist sways, the length breathes and the point wanders.' },
  ],
  create(host) {
    return twoPass(host, FS_RY, 'rays', (f, v) => {
      const t = f.t * 2.2, mv = v.move;
      return { K: [Math.min(1, v.len * (1 + mv * 0.3 * sway(t, 0.27, 2))), 0.5 + v.cx * 0.5 + mv * 0.05 * sway(t, 0.13, 0), 0.5 + v.cy * 0.5 + mv * 0.05 * Math.cos(t * 0.11), v.amt * v.amt * 8],
        L: [v.thr, v.way === 'both' ? 2 : v.way === 'in' ? 1 : 0, v.twist * Math.PI / 180 + mv * 0.8 * sway(t, 0.19, 0)] };
    });
  },
};
