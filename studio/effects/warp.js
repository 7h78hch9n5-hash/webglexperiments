/* Warp: rows pulled out sideways from a centre, the picture pinched or blown up round a point, or a band of rows waving.
   The three warps of the gallery's Glitch, as an effect that holds still, so its controls can be moved. */
import { program, draw } from '../core/gl.js';
import { HEAD, pct, offOr, sl, ch, seg, times } from './common.js';
import { gate, gateRows } from './when.js';

const FS = HEAD + 'uniform vec4 uA, uB, uC;\n' +      // uA: shape, depth, centre x, y (from the bottom) | uB: wobble, bend, way, clock | uC: soft, sway, size, px size
  'float hh(vec2 p){ vec3 p3=fract(vec3(p.x,p.y,p.x)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }\n' +
  'void main(){ vec2 i=gl_FragCoord.xy/uRes, uv=i; float t=uB.w, a=uA.y, y0=uA.w;\n' +
  '  if(uA.x>1.5){ float band=smoothstep(uC.z,0.,abs(i.y-y0)), fq=18.+40.*uB.x, sh=sin(i.y*fq+t*(2.+3.*uB.x))+0.45*sin(i.y*fq*2.7-t*5.);\n' +
  '    uv.x+=sh*band*a*0.07*uB.z; uv.y+=cos(i.x*9.+t*1.7)*band*a*uB.y*0.02; }\n' +
  '  else if(uA.x>0.5){ vec2 as=vec2(uRes.x/uRes.y,1.), c=uA.zw, d=(i-c)*as; float r=length(d), f=smoothstep(uC.z,0.,r), k=uB.z>0.?1.-f*0.92*a:1.+f*2.6*a;\n' +
  '    uv=c+d*k/as+vec2(sin(r*30.-t*3.)*uB.x*f*0.01,0.); }\n' +
  '  else { float yv=uB.z>0.?i.y:1.-i.y, st=uB.z>0.?y0:1.-y0, s=0.08; float wm=smoothstep(st+s,st-s,yv)*clamp((st+s-yv)/max(st+s,0.05)*1.6,0.,1.)*a;\n' +
  '    float wob=1.+uB.x*(sin(i.y*37.+t*1.3)*0.5+(hh(vec2(floor(gl_FragCoord.y/(2.*uC.w)),9.))-0.5)), sc=1./(1.+wm*10.*max(wob,0.05));\n' +
  '    uv.x=uA.z+(uv.x-uA.z)*sc; uv.y+=wm*uB.y*0.12*(1.-pow((i.x-uA.z)*2.,2.))*uB.z; }\n' +
  '  if(uC.x>0.5) uv=1.-abs(1.-mod(uv,2.)); o=(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)?vec4(0.):texture(uTex,uv); }';
const rows = (v) => v.shape === 'rows', pinch = (v) => v.shape === 'pinch';

export default {
  kind: 'warp', name: 'Warp', group: 'Distort',
  rows: [
    ch('shape', 'Shape', 'rows', [['rows', 'Rows pulled sideways'], ['pinch', 'Pinch and bulge'], ['wave', 'Wave']], 'Rows pulled sideways: past a line, the rows stretch out from the centre, harder the further they go. Pinch and bulge: sucked in or blown up round a point. Wave: a band of rows bent side to side.'),
    sl('amt', 'Depth', 0, 1, 0.01, 0.6, pct),
    seg('way', 'Way', 'a', [['a', 'One way'], ['b', 'The other']], 'Rows: the lower or the upper part. Pinch and bulge: bulge or pinch.'),
    sl('x', 'Centre across', 0, 100, 0.1, 50, (v) => v.toFixed(1) + '%', '', (v) => v.shape !== 'wave'),
    sl('y', 'Centre down', 0, 100, 0.1, 50, (v) => v.toFixed(1) + '%'),
    sl('size', 'Reach', 0.05, 1.2, 0.01, 0.5, pct, 'How far from the centre it reaches.', (v) => !rows(v)),
    sl('wob', 'Wobble', 0, 1.5, 0.01, 0.4, offOr(times)),
    sl('bend', 'Bend', -1, 1, 0.01, 0.3, (v) => v.toFixed(2), '', (v) => !pinch(v)),
    sl('move', 'Keeps moving', 0, 1, 0.01, 0.2, offOr(pct), 'Its depth breathes and its centre wanders by itself.'),
    seg('edge', 'Past the edge', 'mirror', [['mirror', 'Mirrored'], ['clear', 'Empty']]),
  ].concat(gateRows({ gin: 0.15, ghold: 0.2, gout: 0.3, every: '4' })),
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'warp'), when = gate();
    return { render(src, dst, f, v) {
      const e = when(f, v).e, t = f.t, m = v.move, a = v.amt * e * e * (3 - 2 * e) * (1 + 0.35 * m * Math.sin(t * 2.1));
      if (!(a > 0)) { host.engine.blit(src, dst); return; }
      draw(gl, prog, dst, { uTex: { tex: src.tex }, uRes: [src.w, src.h], uA: [rows(v) ? 0 : pinch(v) ? 1 : 2, a, v.x / 100 + m * 0.1 * Math.sin(t * 0.7), 1 - v.y / 100 + m * 0.12 * Math.sin(t * 0.9 + 1)],
        uB: [v.wob, v.bend, v.way === 'a' ? 1 : -1, t % 1000], uC: [v.edge === 'mirror' ? 1 : 0, 0, Math.max(0.01, v.size), f.unit] });
    } };
  },
};
