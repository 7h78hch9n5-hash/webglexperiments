/* Mosaic: one uneven grid over the picture, dealt again each cut. Blocks: cells filled with the average colour under them, some split
   into bundles of strips. Outlines: only the cells' edges, drawing themselves round. Negative panels: slabs of the grid shown in
   negative, the rest dimmed, moving in and drifting; and a network of lines joining them. From the gallery's Mosaic & panels
   (kit/glitch.js FS_MZ, mzMake). A cut's layout comes from its number; only "Follows the picture" reads the picture, at the cut. */
import { program, target, draw, hexRGB } from '../core/gl.js';
import { pct, offOr, sl, ch, seg, sub, times, px, secs } from './common.js';
import { cutter, cutRows, rng } from './when.js';

const FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uRes;
uniform float uGX[49]; uniform float uGY[49];   // the grid's column and row edges, 0-1
uniform vec4 uA;   // columns, rows, seed, follows the picture
uniform vec4 uM;   // mosaic on, coverage, share of cells that subdivide, depth
uniform vec4 uM2;  // splits up to, direction (0 mixed, 1 upright strips, 2 flat strips), outlines, brightness
uniform vec4 uP;   // panels, negative strength, dim the rest, grid lines
uniform vec4 uPan[24];
uniform vec4 uN;   // segments, line width px, opacity, style (0 solid, 1 dashed, 2 dotted)
uniform vec4 uSeg[40];
uniform vec4 uNd[24];
uniform vec4 uN2;  // nodes
uniform vec3 uTc; uniform vec3 uIce;
uniform float uWrap;   // panels that drift come round the other side
  uniform vec4 uO, uO2, uO3;   // outlines: on, age, draw, stagger (beats); after (0 erase, 1 hold, 2 fade), hold, out, width px; opacity
out vec4 o;
float h1(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
// the mean of the picture over a rectangle (uv), from the picture's own smaller copies
vec4 avg(vec2 a,vec2 b){
  vec2 sz=(b-a)*uRes; float lod=max(0.,log2(sqrt(max(sz.x*sz.y,1.))/3.));
  vec4 c=vec4(0.);
  for(int y=0;y<3;y++) for(int x=0;x<3;x++) c+=textureLod(uTex,mix(a,b,(vec2(float(x),float(y))+0.5)/3.),lod);
  return c/9.;
}
float lumOf(vec2 a,vec2 b){ vec2 sz=(b-a)*uRes; return dot(textureLod(uTex,(a+b)*0.5,max(0.,log2(max(sz.x,sz.y)))).rgb,vec3(0.3,0.6,0.1)); }
float edgePx(vec2 uv,vec2 a,vec2 b){ vec2 d=min(uv-a,b-uv)*uRes; return min(d.x,d.y); }
bool inR(vec2 p, vec4 r){ return p.x>=r.x&&p.y>=r.y&&p.x<r.z&&p.y<r.w; }
void main(){
  vec2 uv=gl_FragCoord.xy/uRes, px=gl_FragCoord.xy;
  vec4 col=texture(uTex,uv);
  int C=int(uA.x+0.5), R=int(uA.y+0.5), ci=0, rj=0;
  for(int i=1;i<48;i++){ if(i>=C) break; if(uv.x>=uGX[i]) ci=i; }
  for(int j=1;j<48;j++){ if(j>=R) break; if(uv.y>=uGY[j]) rj=j; }
  vec2 a=vec2(uGX[ci],uGY[rj]), b=vec2(uGX[ci+1],uGY[rj+1]);
  float gridLine=1.-smoothstep(0.4,1.3,edgePx(uv,a,b));
  if(uM.x>0.5){
    float id=float(ci)*57.+float(rj)*131.+1.;
    float l0=lumOf(a,b), w0=mix(1.,2.*smoothstep(0.02,0.3,l0),uA.w);
    if(uM.y>0.995||h1(vec3(id,91.,uA.z))<uM.y*w0){
      vec2 ca=a, cb=b; float sub=0.; int D=int(uM.w+0.5);
      for(int l=0;l<4;l++){
        if(l>=D) break;
        float lm=lumOf(ca,cb);
        float pr=uM.z*mix(1.,2.*smoothstep(0.02,0.3,lm),uA.w)*(l==0?1.:0.75);
        if(h1(vec3(id,float(l),uA.z))>=pr) break;
        vec2 sz=(cb-ca)*uRes;
        bool up=uM2.y<0.5?h1(vec3(id,float(l)+7.,uA.z))<0.5:uM2.y<1.5;        // upright strips: split along x
        float n=floor(2.+h1(vec3(id,float(l)+13.,uA.z))*max(uM2.x-1.,0.)+0.0001);
        float len=up?sz.x:sz.y;
        n=min(n,floor(len/1.5)); if(n<2.) break;
        if(up){ float t=(uv.x-ca.x)/(cb.x-ca.x), k=min(floor(t*n),n-1.), x0=ca.x, x1=cb.x; ca.x=mix(x0,x1,k/n); cb.x=mix(x0,x1,(k+1.)/n); id=id*1.7+k+float(l)*19.3+2.; }
        else  { float t=(uv.y-ca.y)/(cb.y-ca.y), k=min(floor(t*n),n-1.), y0=ca.y, y1=cb.y; ca.y=mix(y0,y1,k/n); cb.y=mix(y0,y1,(k+1.)/n); id=id*1.3+k+float(l)*23.7+5.; }
        sub+=1.;
      }
      if(uO.x>0.5){                                                  // Outlines: the cell's edge, drawn round from a corner
          vec2 q=(uv-ca)*uRes, S=max((cb-ca)*uRes,vec2(1.)); float dl=q.x, dr=S.x-q.x, db=q.y, dt=S.y-q.y, e=min(min(dl,dr),min(db,dt));
          float aa=1.-smoothstep(uO2.w*0.5,uO2.w*0.5+1.,e);
          if(aa>0.){
            float Pm=2.*(S.x+S.y), sp=e==db?q.x:e==dr?S.x+q.y:e==dt?S.x+S.y+(S.x-q.x):2.*S.x+S.y+(S.y-q.y);
            float u=fract(sp/Pm+h1(vec3(id,5.,uA.z))); if(h1(vec3(id,6.,uA.z))<0.5) u=1.-u;
            float t0=uO.y-uO.w*h1(vec3(id,8.,uA.z)), k=clamp(t0/max(uO.z,1e-3),0.,1.), g=clamp((t0-uO.z-uO2.y)/max(uO2.z,1e-3),0.,1.);
            aa*=step(u,k)*(uO2.x<0.5?step(g,u)*step(g,0.999):uO2.x>1.5?1.-g:1.);
            col=mix(col,vec4(uTc,1.),aa*uO3.x);
          }
        } else {
        vec4 mc=avg(ca,cb); mc.rgb*=uM2.w;
      float ol=1.-smoothstep(0.3,1.1,edgePx(uv,ca,cb));
      float show=sub>0.5?1.:step(h1(vec3(id,3.,uA.z)),0.3);
      mc.rgb+=(0.07*mc.a+0.8*mc.rgb)*ol*show*uM2.z*1.6;
      col=mc; }
    }
  }
  col=mix(col,vec4(uTc,1.),gridLine*uP.w*0.22);
  int np=int(uP.x+0.5);
  if(np>0){
    float inP=0.;
    for(int k=0;k<24;k++){ if(k>=np) break; vec4 r=uPan[k]; if(inR(uv,r)||(uWrap>0.5&&(inR(uv+vec2(1.,0.),r)||inR(uv+vec2(0.,1.),r)))) inP=1.; }
    vec3 neg=max(col.a-clamp(col.rgb,0.,1.),0.)*mix(vec3(1.),uIce,0.3);
    col.rgb=inP>0.5?mix(col.rgb,neg,uP.y):col.rgb*(1.-uP.z);
  }
  int ns=int(uN.x+0.5); float ln=0.;
  for(int s=0;s<40;s++){
    if(s>=ns) break;
    vec4 sg=uSeg[s]; vec2 pa=px-sg.xy, ba=sg.zw-sg.xy; float L=max(length(ba),0.001), t=clamp(dot(pa,ba)/(L*L),0.,1.), d=length(pa-ba*t);
    float aa=1.-smoothstep(uN.y*0.5,uN.y*0.5+1.,d);
    if(uN.w>1.5) aa*=step(fract(t*L/(uN.y*5.+3.)),0.35); else if(uN.w>0.5) aa*=step(fract(t*L/(uN.y*10.+6.)),0.55);
    ln=max(ln,aa);
  }
  int nn=int(uN2.x+0.5);
  for(int k=0;k<24;k++){ if(k>=nn) break; vec2 q=abs(px-uNd[k].xy); ln=max(ln,1.-smoothstep(uNd[k].z,uNd[k].z+1.,max(q.x,q.y))); }
  col=mix(col,vec4(uTc,1.),ln*uN.z);
  o=col;
}`;

const beatsF = (v) => v.toFixed(2) + (Math.abs(v - 1) < 0.005 ? ' beat' : ' beats'), n0 = (v) => String(Math.round(v));
const mos = (v) => v.mos > 0, blk = (v) => v.mos > 0 && v.look === 'blocks', lin = (v) => v.mos > 0 && v.look === 'lines', pan = (v) => v.pan > 0, net = (v) => v.pan > 0 && v.net > 0;
const L = 24;

export default {
  kind: 'mosaic', name: 'Mosaic', marks: true, group: 'Glitch', timed: true, cuts: true,
  rows: [
    ...cutRows({ sync: 'beat', every: '1', hold: 0 }),
    sl('seed', 'Variation', 0, 99, 1, 0, n0, 'Another run of layouts.'),
    sub('Grid'),
    sl('cols', 'Columns', 2, 48, 1, 9, n0, 'Rows follow, so cells come out roughly square before Unevenness.'),
    sl('uneven', 'Unevenness', 0, 1, 0.01, 0.7, pct, 'Higher: some columns and rows become wide slabs and others thin slivers.'),
    sl('grid', 'Grid lines', 0, 1, 0.01, 0.12, offOr(pct), 'The grid itself, drawn faintly.'),
    sl('follow', 'Follows the picture', 0, 1, 0.01, 0.5, pct, 'At 100% panels and finely split cells go where the picture is brightest.'),
    sub('Blocks'),
    sl('mos', 'Mosaic', 0, 1, 0.01, 1, offOr(pct), 'The chance a cut turns the picture into cells.'),
    seg('look', 'Looks like', 'blocks', [['blocks', 'Blocks'], ['lines', 'Outlines']], 'Blocks: each cell filled with the colour under it. Outlines: only the cells\' edges, drawing themselves in.', mos),
    sl('cover', 'Coverage', 0, 1, 0.01, 1, pct, 'The share of the grid that becomes mosaic.', mos),
    sl('part', 'Cells that split', 0, 1, 0.01, 0.3, offOr(pct), 'The rest stay giant, and the contrast is the look.', mos),
    sl('depth', 'Depth', 1, 4, 1, 2, (v) => Math.round(v) + (v > 1 ? ' levels' : ' level'), 'How many times a cell can split again.', mos),
    sl('strips', 'Splits up to', 2, 32, 1, 10, n0, 'A cell is cut into between 2 and this many strips.', mos),
    seg('way', 'Strips run', 'mixed', [['mixed', 'Mixed'], ['vertical', 'Upright'], ['horizontal', 'Flat']], '', mos),
    sl('edge', 'Light edges', 0, 1, 0.01, 0.4, offOr(pct), '', blk), sl('lift', 'Brightness', 0.5, 5, 0.01, 1.3, times, 'An average of a mostly dark picture is dark. This lifts the blocks.', blk),
    sl('ldraw', 'Draw time', 0.05, 8, 0.01, 1, beatsF, 'How long each outline takes to draw itself round.', lin), sl('lstag', 'Stagger', 0, 8, 0.01, 0.5, beatsF, 'The cells start one after another over this long.', lin),
    seg('lafter', 'After drawing', 'erase', [['erase', 'Erase'], ['hold', 'Hold'], ['fade', 'Fade']], '', lin),
    sl('lhold', 'Drawn for', 0, 16, 0.01, 1, beatsF, '', lin), sl('lout', 'Out time', 0.05, 8, 0.01, 1, beatsF, '', (v) => lin(v) && v.lafter !== 'hold'),
    sl('lw', 'Outline width', 0.5, 12, 0.1, 1.5, px, '', lin), sl('lop', 'Outline opacity', 0.05, 1, 0.01, 0.9, pct, '', lin),
    sub('Negative panels'),
    sl('pan', 'Negative panels', 0, 1, 0.01, 0, offOr(pct), 'The chance a cut shows slabs of the grid in negative.'),
    sl('pn', 'How many', 1, 24, 1, 9, (v) => 'about ' + Math.round(v), '', pan),
    seg('bias', 'They run', 'vertical', [['vertical', 'Upright'], ['horizontal', 'Flat'], ['mixed', 'Mixed']], '', pan),
    sl('plen', 'Up to', 1, 12, 1, 4, (v) => Math.round(v) + (v > 1 ? ' cells long' : ' cell long'), '', pan),
    sl('neg', 'Negative strength', 0, 1, 0.01, 1, pct, '', pan), sl('dim', 'Dim the rest', 0, 1, 0.01, 0.35, offOr(pct), '', pan),
    ch('move', 'Panels move', 'cut', [['cut', 'Jump'], ['wipe', 'Wipe open'], ['land', 'Land'], ['fly', 'Fly in'], ['mix', 'Mixed']], '', pan),
    sl('movet', 'Move time', 0.05, 1.5, 0.01, 0.35, secs, '', (v) => pan(v) && v.move !== 'cut'), sl('stagger', 'One by one', 0, 1, 0.01, 0.5, offOr(pct), '', (v) => pan(v) && v.move !== 'cut'),
    sl('over', 'Overshoot', 0, 1, 0.01, 0.3, offOr(pct), '', (v) => pan(v) && v.move !== 'cut'),
    sl('drift', 'Panels drift', 0, 2, 0.01, 0, offOr(times), 'They keep moving along their length and come round the other side; the network moves with them.', pan),
    sl('driftvar', 'Drift variety', 0, 1, 0.01, 0.6, offOr(pct), '', (v) => pan(v) && v.drift > 0),
    seg('driftway', 'Drift way', 'own', [['own', 'Each its own'], ['same', 'All one way']], '', (v) => pan(v) && v.drift > 0),
    sub('Panel network'),
    sl('net', 'Network', 0, 1, 0.01, 0.8, offOr(pct), 'The chance a cut with panels also joins them with lines.', pan),
    sl('lk', 'Links each', 1, 4, 1, 2, n0, '', net), sl('off', 'Lines off the picture', 0, 1, 0.01, 0.25, offOr(pct), 'The share of panels that also send a line out past the top or bottom.', net),
    sl('nw', 'Network width', 0.5, 12, 0.1, 1.5, px, '', net), sl('nop', 'Network opacity', 0.05, 1, 0.01, 0.75, pct, '', net),
    seg('dash', 'Line style', 'solid', [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']], '', net),
    { type: 'color', colors: [{ k: 'col', label: 'Lines', value: '#ffffff' }, { k: 'ice', label: 'Negative tint', value: '#cfe2ff' }] },
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'mosaic'), next = cutter();
    const GX = new Float32Array(49), GY = new Float32Array(49), PAN = new Float32Array(96), SEG = new Float32Array(160), ND = new Float32Array(96);
    let mip = null, small = null, lum = null, made = null, key = '';
    /* a small copy of the picture, so panels can favour its bright parts */
    function readLum(src) {
      if (!small) small = target(gl, L, L, {});
      host.engine.blit(src, small);
      const b = new Uint8Array(L * L * 4), out = new Float32Array(L * L); let mx = 1;
      gl.bindFramebuffer(gl.FRAMEBUFFER, small.fb); gl.readPixels(0, 0, L, L, gl.RGBA, gl.UNSIGNED_BYTE, b); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      for (let i = 0; i < L * L; i++) { out[i] = b[i * 4] * 0.3 + b[i * 4 + 1] * 0.6 + b[i * 4 + 2] * 0.1; mx = Math.max(mx, out[i]); }
      return out.map((x) => x / mx);
    }
    function make(v, id, w, h, u) {
      let R = rng(id * 16 + 1 + v.seed * 7919);
      const c = { seed: R() * 97, pan: [], link: [], nf: [], C: Math.max(2, Math.min(48, Math.round(v.cols))) }, C = c.C, N = c.R = Math.max(2, Math.min(48, Math.round(C * h / w)));
      const edges = (arr, n) => { const ws = []; let s = 0, a = 0; for (let i = 0; i < n; i++) { ws.push(Math.exp((R() - 0.5) * 3.4 * v.uneven)); s += ws[i]; } arr.fill(1); for (let i = 0; i < n; i++) { arr[i] = a / s; a += ws[i]; } };
      edges(GX, C); edges(GY, N);
      R = rng(id * 16 + 2 + v.seed * 7919); c.mos = R() < v.mos;
      const F = lum ? v.follow : 0, at = (x, y) => lum[Math.min(L - 1, Math.floor(y * L)) * L + Math.min(L - 1, Math.floor(x * L))];
      R = rng(id * 16 + 3 + v.seed * 7919);
      if (R() < v.pan) {
        const n = Math.min(24, Math.max(1, Math.round(v.pn * (0.5 + R())))), occ = new Uint8Array(C * N);
        for (let p = 0; p < n; p++) {
          let best = null, bs = -1;
          for (let t = 0; t < 7; t++) {
            const up = v.bias === 'vertical' || (v.bias === 'mixed' && R() < 0.5), len = 1 + Math.floor(R() * Math.max(1, v.plen)), i = Math.floor(R() * C), j = Math.floor(R() * N), i1 = up ? i : Math.min(C - 1, i + len - 1), j1 = up ? Math.min(N - 1, j + len - 1) : j;
            const luck = R(); let free = true;
            for (let a = i; a <= i1 && free; a++) for (let b = j; b <= j1; b++) if (occ[b * C + a]) { free = false; break; }
            if (!free) continue;
            const s = luck * (1 - F) + (F > 0 ? at((GX[i] + GX[i1 + 1]) / 2, (GY[j] + GY[j1 + 1]) / 2) * F : 0) + luck * 0.02;
            if (s > bs) { bs = s; best = [i, j, i1, j1, up]; }
          }
          const k = 0.35 + 0.65 * R(), o = R() * (1 - k); if (!best) continue;                    // a slab is often narrower than its cells
          const [i, j, i1, j1, up] = best; for (let a = i; a <= i1; a++) for (let b = j; b <= j1; b++) occ[b * C + a] = 1;
          let x0 = GX[i], x1 = GX[i1 + 1], y0 = GY[j], y1 = GY[j1 + 1];
          if (up) { const d = x1 - x0; x0 += d * o; x1 = x0 + d * k; } else { const d = y1 - y0; y0 += d * o; y1 = y0 + d * k; }
          c.pan.push([x0, y0, x1, y1]);
        }
      }
      R = rng(id * 16 + 4 + v.seed * 7919);
      if (c.pan.length > 1 && R() < v.net) {
        c.nf = c.pan.map(() => [0.2 + 0.6 * R(), 0.2 + 0.6 * R()]);                               // where on its panel each node sits
        const nodes = c.pan.map((r, i) => [(r[0] + (r[2] - r[0]) * c.nf[i][0]) * w, (r[1] + (r[3] - r[1]) * c.nf[i][1]) * h]), seen = new Set();
        nodes.forEach((a, ai) => nodes.map((b, bi) => [Math.hypot(a[0] - b[0], a[1] - b[1]), bi]).filter((x) => x[1] !== ai).sort((x, y) => x[0] - y[0]).slice(0, Math.max(1, Math.round(v.lk))).forEach(([, bi]) => {
          const q = Math.min(ai, bi) + ':' + Math.max(ai, bi); if (!seen.has(q) && c.link.length < 40) { seen.add(q); c.link.push([ai, bi]); } }));
        nodes.forEach((a, ai) => { const r = R(), dx = R(), y = R(); if (r < v.off && c.link.length < 40) c.link.push([ai, -1, (dx - 0.5) * w * 0.35, y < 0.7 ? -20 : h + 20]); });
      }
      R = rng(id * 16 + 5 + v.seed * 7919);
      const all = R() < 0.5 ? -1 : 1;
      c.dr = c.pan.map((r) => { const q = R(), s = R() < 0.5 ? -1 : 1; return [v.drift * 0.15 * (1 - v.driftvar * q) * (v.driftway === 'same' ? all : s), (r[3] - r[1]) * h >= (r[2] - r[0]) * w ? 1 : 0]; });
      c.mv = c.pan.map(() => { const q = R(); return [v.move === 'mix' ? 1 + Math.min(2, Math.floor(q * 3)) : { cut: 0, wipe: 1, land: 2, fly: 3 }[v.move] || 0, R() < 0.5 ? -1 : 1, R()]; });
      return c;
    }
    const ease = (k, o) => { if (o <= 0) return 1 - Math.pow(1 - k, 3); const s = o * 2.5, q = k - 1; return 1 + (s + 1) * q * q * q + s * q * q; };
    /* a panel on its way in: m = [1 wipes open, 2 lands, 3 flies in; which end; its turn 0..1] */
    function panAt(r, m, k, o, w, h) {
      if (!m[0] || k >= 1) return r.slice(); if (k <= 0) return [0, 0, 0, 0];
      const e = ease(k, o), [x0, y0, x1, y1] = r, up = (y1 - y0) * h >= (x1 - x0) * w;
      if (m[0] === 1) return up ? (m[1] > 0 ? [x0, y0, x1, y0 + (y1 - y0) * e] : [x0, y1 - (y1 - y0) * e, x1, y1]) : (m[1] > 0 ? [x0, y0, x0 + (x1 - x0) * e, y1] : [x1 - (x1 - x0) * e, y0, x1, y1]);
      if (m[0] === 2) { const s = 1 + (1 - e) * 0.9, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = (x1 - x0) / 2 * s, hy = (y1 - y0) / 2 * s; return [cx - hx, cy - hy, cx + hx, cy + hy]; }
      const d = (1 - e) * (up ? (m[1] > 0 ? 1.02 - y0 : -y1 - 0.02) : (m[1] > 0 ? 1.02 - x0 : -x1 - 0.02));
      return up ? [x0, y0 + d, x1, y1 + d] : [x0 + d, y0, x1 + d, y1];
    }
    return {
      render(src, dst, f, v) {
        const lines = v.look === 'lines', w = src.w, h = src.h, u = f.unit, life = v.lstag + v.ldraw + v.lhold + (v.lafter === 'hold' ? 0 : v.lout);
        const cut = next(f, v, lines && v.mos > 0 ? life : 0);                    // outlines get the time they need to draw and go
        if (!cut || !(v.mos > 0 || v.pan > 0)) { made = null; host.engine.blit(src, dst); return; }
        const k = [cut.id, w, h, v.seed, v.cols, v.uneven, v.follow, v.mos, v.pan, v.pn, v.bias, v.plen, v.net, v.lk, v.off, v.drift, v.driftvar, v.driftway, v.move].join();
        if (k !== key || !made || f.jumped) {
          if (!made || made.id !== cut.id || f.jumped) lum = v.follow > 0 && v.pan > 0 ? readLum(src) : null;
          key = k; made = make(v, cut.id, w, h, u); made.id = cut.id;
        }
        const c = made;
        if (!c.mos && !c.pan.length) { host.engine.blit(src, dst); return; }
        // the picture with its smaller copies, for the averages
        if (!mip) mip = target(gl, w, h, { float: true }); mip.resize(w, h); host.engine.blit(src, mip);
        gl.bindTexture(gl.TEXTURE_2D, mip.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        const T = Math.max(0.02, v.movet);
        const cur = c.pan.map((r, i) => {
          const q0 = (cut.age - v.stagger * T * 2 * c.mv[i][2]) / T, q = panAt(r, c.mv[i], q0, v.over, w, h), d = c.dr[i];
          if (d[0] && q[2] > q[0]) { const a = d[1]; let o = d[0] * cut.age; q[a] += o; q[a + 2] += o; if (q0 >= 1 || !c.mv[i][0]) { o = Math.floor(q[a]); q[a] -= o; q[a + 2] -= o; } }
          return q;
        });
        PAN.fill(0); SEG.fill(0); ND.fill(0); let ns = 0, nn = 0;
        cur.forEach((q, i) => PAN.set(q, i * 4));
        if (c.link.length) {
          const fr = (x) => x - Math.floor(x), on = cur.map((r) => r[2] - r[0] > 1e-5 && r[3] - r[1] > 1e-5), P = cur.map((r, i) => [fr(r[0] + (r[2] - r[0]) * c.nf[i][0]) * w, fr(r[1] + (r[3] - r[1]) * c.nf[i][1]) * h]);
          c.link.forEach((l) => { if (!on[l[0]]) return; const a = P[l[0]]; if (l[1] < 0) SEG.set([a[0], a[1], a[0] + l[2], l[3]], ns++ * 4); else if (on[l[1]]) SEG.set([a[0], a[1], ...P[l[1]]], ns++ * 4); });
          P.forEach((a, i) => { if (on[i]) ND.set([a[0], a[1], 2.5 * u + v.nw * u * 0.5, 0], nn++ * 4); });
        }
        draw(gl, prog, dst, { uTex: { tex: mip.tex }, uRes: [w, h], uGX: { f1: GX }, uGY: { f1: GY }, uA: [c.C, c.R, c.seed, lines ? 0 : v.follow],
          uM: [c.mos ? 1 : 0, v.cover * cut.lv, v.part, Math.round(v.depth)], uM2: [Math.round(v.strips), v.way === 'vertical' ? 1 : v.way === 'horizontal' ? 2 : 0, v.edge, v.lift],
          uP: [c.pan.length, v.neg, v.dim, v.grid], uPan: { v4: PAN }, uN: [ns, Math.max(1, v.nw * u), v.nop, v.dash === 'dashed' ? 1 : v.dash === 'dotted' ? 2 : 0], uSeg: { v4: SEG }, uNd: { v4: ND }, uN2: [nn, 0, 0, 0],
          uTc: hexRGB(v.col), uIce: hexRGB(v.ice), uWrap: v.drift > 0 ? 1 : 0,
          uO: [lines ? 1 : 0, cut.beats, Math.max(0.01, v.ldraw), v.lstag], uO2: [{ erase: 0, hold: 1, fade: 2 }[v.lafter] || 0, v.lhold, Math.max(0.01, v.lout), Math.max(1, v.lw * u)], uO3: [v.lop, 0, 0, 0] });
      },
      dispose() { [mip, small].forEach((t) => t && t.dispose()); },
    };
  },
};
