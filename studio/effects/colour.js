/* Colour: the picture's colour changed in one place. Exposure, contrast, saturation, a turn of every hue, a wash of one colour,
   negative, and steps (posterize). See-through parts stay see-through. */
import { program, draw, hexRGB } from '../core/gl.js';
import { HEAD, pct, offOr, deg, f2 } from './common.js';

const FS = HEAD + 'uniform vec4 uA, uB;\nuniform vec3 uTint;\n' +
  'vec3 hue(vec3 c, float a){ const vec3 k=vec3(0.57735); float co=cos(a); return c*co+cross(k,c)*sin(a)+k*dot(k,c)*(1.-co); }\n' +
  'void main(){ vec4 s=texture(uTex,gl_FragCoord.xy/uRes); if(s.a<1e-5){ o=vec4(0.); return; } vec3 c=s.rgb/s.a;\n' +
  '  c*=uA.x; c=(c-0.5)*uA.y+0.5; float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,uA.z); c=hue(c,uA.w);\n' +
  '  c=mix(c,uTint*max(l,0.)*1.6,uB.x); c=mix(c,1.-c,uB.y); if(uB.z>1.5) c=floor(max(c,0.)*uB.z+0.5)/uB.z;\n' +
  '  o=vec4(max(c,0.)*s.a,s.a); }';

export default {
  kind: 'colour', name: 'Colour', group: 'Colour',
  level: (v, x) => ({ expo: v.expo * x, con: 1 + (v.con - 1) * x, sat: 1 + (v.sat - 1) * x, hue: v.hue * x, wash: v.wash * x, neg: v.neg * x }),
  rows: [
    { k: 'expo', label: 'Exposure', min: -4, max: 4, step: 0.05, value: 0, format: (v) => (v > 0 ? '+' : '') + v.toFixed(2) + ' stops' },
    { k: 'con', label: 'Contrast', min: 0, max: 3, step: 0.01, value: 1, format: f2 },
    { k: 'sat', label: 'Saturation', min: 0, max: 3, step: 0.01, value: 1, format: pct },
    { k: 'hue', label: 'Hue turn', min: -180, max: 180, step: 1, value: 0, format: deg },
    { type: 'color', colors: [{ k: 'tint', label: 'Wash', value: '#ff5a2a' }] },
    { k: 'wash', label: 'Wash', min: 0, max: 1, step: 0.01, value: 0, format: offOr(pct), tip: 'Turns the picture to shades of the Wash colour.' },
    { k: 'neg', label: 'Negative', min: 0, max: 1, step: 0.01, value: 0, format: offOr(pct) },
    { k: 'steps', label: 'Steps', min: 0, max: 16, step: 1, value: 0, format: (v) => (v >= 2 ? Math.round(v) + ' a colour' : 'off'), tip: 'Cuts each colour into a few flat steps, like a screen print.' },
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'colour');
    return {
      render(src, dst, f, v) {
        draw(gl, prog, dst, { uTex: { tex: src.tex }, uRes: [src.w, src.h], uTint: hexRGB(v.tint),
          uA: [Math.pow(2, v.expo), v.con, v.sat, v.hue * Math.PI / 180], uB: [v.wash, v.neg, v.steps >= 2 ? Math.round(v.steps) : 0, 0] });
      },
    };
  },
};
