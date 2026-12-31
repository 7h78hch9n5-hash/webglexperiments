/* Colour flip and Rainbow: the whole picture recoloured by its brightness, all the time or in hits; from the gallery's layers of
   the same names (kit/glitch.js FS_LAY). See-through parts stay see-through. */
import { program, draw, hexRGB } from '../core/gl.js';
import { HEAD, pct, offOr, sl, ch, seg } from './common.js';
import { gate, hash } from './when.js';

const FS = HEAD + 'uniform vec4 uA, uB, uC, uD, uE;\nuniform float uInk;\n' +
  'float hh(vec2 p){ vec3 p3=fract(vec3(p.x,p.y,p.x)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }\n' +
  'float lum(vec3 c){ return dot(c,vec3(0.2126,0.7152,0.0722)); }\n' +
  'vec3 hsv(float h){ return clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.); }\n' +
  // uA: look (0 rainbow, 1 crushed dark, 2 negative, 3 blue, 4 black, 5 white), amount, time or seed, size of one px at 1080 | uB: bands, dither, drift, into the darks; or flip block px
  'void main(){ vec2 uv=gl_FragCoord.xy/uRes, px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uA.w; vec4 T=texture(uTex,uv); float al=clamp(T.a,0.,1.); vec3 c=clamp(T.rgb/max(al,1e-4),0.,1.); float l=lum(c), m=uA.x; vec3 r; float k=uA.y;\n' +
  '  if(m<0.5){ float dth=(sin(px.x*1.7+px.y*0.9)*0.5+hh(floor(px/vec2(3.,1.))+floor(uA.z*20.+1e-3))-0.5)*uB.y;\n' +
  '    vec3 rc=hsv(l*uB.x+dth*0.35+uB.z)*(0.3+0.95*l); r=mix(rc,vec3(1.),smoothstep(0.82,1.,l)); if(uInk>0.5) r=hsv((uv.x+uv.y*0.35)*uB.x*0.5+dth*0.35+uB.z); else k*=smoothstep(0.08*(1.-uB.w),0.35*(1.-0.8*uB.w)+0.01,l); }\n' +
  '  else {\n' +
  '    if(m<1.5){ float q=smoothstep(0.18+0.5*uC.w,1.,l); r=c*q*0.9+uC.rgb*0.12; }\n' +
  '    else if(m<2.5){ float n=1.-clamp(l*(1.4+uD.w),0.,1.); r=vec3(n)*mix(vec3(1.),uE.rgb,0.18); }\n' +
  '    else if(m<3.5) r=mix(uD.rgb*0.82,uE.rgb,smoothstep(0.08,0.85,l))*(0.85+0.15*smoothstep(0.,0.2,l));\n' +
  '    else if(m<4.5) r=uC.rgb*0.18;\n' +
  '    else r=vec3(0.97,0.975,1.)-vec3(l*0.35);\n' +
  '    if(uB.x>0.5) k=step(hh(floor(px/uB.x)+vec2(uA.z*7.13,uA.z*3.17)),k); }\n' +
  '  o=mix(T,vec4(clamp(r,0.,1.)*al,al),clamp(k,0.,1.)); }';

const LOOKS = ['crush', 'neg', 'blue', 'black', 'white'];

export const flip = {
  kind: 'flip', name: 'Colour flip', group: 'Colour', timed: true,
  rows: [
    ch('look', 'Turns to', 'neg', [['crush', 'Crushed dark'], ['neg', 'Negative'], ['blue', 'Blue'], ['black', 'Black'], ['white', 'White'], ['mix', 'A new one each time']], 'Flashing between light and dark can be uncomfortable, and can trigger seizures in people with photosensitive epilepsy: keep White and Negative to a few a second.'),
    sl('amt', 'Amount', 0, 1, 0.01, 1, pct, 'How much of the picture flips.'),
    seg('how', 'Partly, as', 'blocks', [['blocks', 'Blocks'], ['fade', 'A mix']], 'Below 100%: whole blocks of the picture flip, or all of it a little.', (v) => v.amt < 1),
    sl('size', 'Block size', 8, 600, 1, 180, (v) => Math.round(v) + ' px', '', (v) => v.amt < 1 && v.how === 'blocks'),
    sl('crush', 'Crush depth', 0, 1, 0.01, 0.4, pct, '', (v) => v.look === 'crush' || v.look === 'mix'),
    sl('neg', 'Negative strength', 0, 1, 0.01, 0.3, pct, '', (v) => v.look === 'neg' || v.look === 'mix'),
    { type: 'color', colors: [{ k: 'deep', label: 'Deep', value: '#03050e' }, { k: 'blue', label: 'Blue', value: '#1d35f2' }, { k: 'ice', label: 'Ice', value: '#cfe2ff' }] },
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'flip'), when = gate();
    return {
      render(src, dst, f, v) {
        const g = when(f, v), a = v.amt * g.e;
        if (!(a > 0)) { host.engine.blit(src, dst); return; }
        const n = v.look === 'mix' ? (v.when === 'always' ? Math.floor(f.beats + 1e-4) : g.n) : 0;
        const look = v.look === 'mix' ? 1 + Math.floor(hash(n, 21) * 5) : 1 + LOOKS.indexOf(v.look);
        const C = hexRGB(v.deep), D = hexRGB(v.blue), E = hexRGB(v.ice);
        draw(gl, prog, dst, { uTex: { tex: src.tex }, uRes: [src.w, src.h], uInk: 0, uA: [Math.max(1, look), a, (g.n % 97) + 0.5, f.unit],
          uB: [v.how === 'blocks' && v.amt < 1 ? Math.max(2, v.size) : 0, 0, 0, 0], uC: [...C, v.crush], uD: [...D, v.neg], uE: [...E, 1] });
      },
    };
  },
};

export const rainbow = {
  kind: 'rainbow', name: 'Rainbow', group: 'Colour', timed: true,
  rows: [
    sl('amt', 'Strength', 0, 1, 0.01, 0.8, pct),
    sl('bands', 'Bands', 0.5, 12, 0.1, 3, (v) => v.toFixed(1), 'How many times the spectrum runs from dark to bright.'),
    sl('dark', 'Into the darks', 0, 1, 0.01, 0.6, pct, 'Lets the spectrum reach darker parts of the picture.'),
    sl('dither', 'Dither', 0, 1, 0.01, 0.5, offOr(pct), 'Breaks the bands up into specks.'),
    sl('shift', 'Shift', 0, 1, 0.001, 0, pct, 'Turns the whole spectrum round. For an LFO or the sound.'),
    sl('speed', 'Drift', -5, 5, 0.05, 1, (v) => v.toFixed(2), 'The colours run by themselves.'),
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'rainbow'), when = gate();
    return {
      render(src, dst, f, v) {
        const a = v.amt * when(f, v).e;
        if (!(a > 0)) { host.engine.blit(src, dst); return; }
        draw(gl, prog, dst, { uTex: { tex: src.tex }, uRes: [src.w, src.h], uInk: f.ink ? 1 : 0, uA: [0, a, f.t % 1000, f.unit], uB: [v.bands, v.dither, (v.shift + f.t * v.speed * 0.1) % 1, v.dark], uC: [0, 0, 0, 0], uD: [0, 0, 0, 0], uE: [0, 0, 0, 0] });
      },
    };
  },
};
