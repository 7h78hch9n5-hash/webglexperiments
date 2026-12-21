/* Grid and Slices: the picture cut into pieces, each showing its own shifted, squeezed or repeated part of it. From the
   gallery's Grid tab (Spectrogram's grid repeater, kit/glitch.js FS_GRID and FS_SLICES), as two effects. Grid: even cells, with
   waves, scrolling, uneven sizes and breathing. Slices: a few rows of uneven height, each cut into upright slices of its own, fine
   at the sides and wide in the middle. Both can be on all the time or come in on the beat or a hit and unfold out of the clean
   picture. The layout comes from numbers, so it repeats. */
import { program, draw } from '../core/gl.js';
import { pct, offOr, sl, ch, seg, sub, px, times, secs } from './common.js';
import { gate, gateRows, hash } from './when.js';
import { phase } from '../layers/util.js';

const FS_GRID = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uRes;
uniform vec4 G0;   // cells across, cells down, shift x, shift y
uniform vec4 G1;   // squeeze, compression y, -, -
uniform vec4 G2;   // -, seed, stagger, mix
uniform vec4 G3;   // outside (0 black, 1 white, 2 wrap, 3 mirror, 4 original, 5 nothing), turn mode (0 all, 1 checker, 2 random), flip (0 none, 1 alternate, 2 random), empty cells
uniform vec4 G4;   // repeat (pull to centre), random shift, random scale, cell gap px
uniform vec4 G5;   // wave: direction, waves across, clock, shape
uniform vec4 G6;   // wave: shift, -, squeeze, size
uniform vec4 G8;   // uneven sizes: row growth (top to bottom), column growth (left to right), row swell, column swell
uniform vec4 G10;   // squeeze spread (0 even, 1 from the middle out)
uniform vec4 G9;   // row swell clock, column swell clock, swells across the picture, cells widen row by row
float warpT(float t, float grow, float amt, float clk, float sw, out float D){
  float k=grow*4., u=t, du=1.;
  if(abs(k)>1e-3){ float e=1.-exp(-k); u=(1.-exp(-k*t))/e; du=k*exp(-k*t)/e; }   // above 0: thin at the start, wide at the end
  float f1=max(sw,0.1), f2=f1*2.31, w1=6.2832*f1, w2=6.2832*f2;
  float v=u+amt*(0.6*sin(w1*u+clk)/w1+0.4*sin(w2*u-clk*1.3+1.7)/w2);
  float dv=1.+amt*(0.6*cos(w1*u+clk)+0.4*cos(w2*u-clk*1.3+1.7));
  D=du*dv; return v;
}
uniform vec4 G7;   // scroll: rows clock, columns clock, pattern (0 same, 1 alternate, 2 each its own), flags (1 rows, 2 columns, 4 carry the picture)
out vec4 o;
float hb(vec2 p){ vec3 p3=fract(vec3(p.x,p.y,p.x)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec4 bg(vec2 uv, vec4 orig){
  if(G3.x<0.5) return vec4(0.,0.,0.,1.);
  if(G3.x<1.5) return vec4(1.);
  if(G3.x<2.5) return texture(uTex,fract(uv));
  if(G3.x<3.5){ vec2 m=abs(mod(uv,2.)-1.); return texture(uTex,1.-m); }
  if(G3.x<4.5) return orig;
  return vec4(0.);
}
void main(){
  vec2 px=gl_FragCoord.xy/uRes, n=G0.xy;
  vec4 orig=texture(uTex,px);
  vec2 t=vec2(px.x,1.-px.y);                                 // 0..1 from the top-left
  float Dy, Dx;
  float ty=warpT(t.y,G8.x,G8.z,G9.x,G9.z,Dy);
  float rowT=(floor((ty-0.5)*n.y)+0.5)/n.y+0.5;              // where this row sits, top to bottom
  n.x*=exp2(-G9.w*(rowT-0.5)*2.);                             // fewer, wider cells row by row
  float tx=warpT(t.x,G8.y,G8.w,G9.y,G9.z,Dx);
  vec2 D=vec2(Dx,Dy);
  vec2 g=vec2(tx-0.5, ty-0.5)*n;                              // centred, so the grid grows and shrinks from the middle
  float fl7=G7.w; bool scR=mod(fl7,2.)>0.5, scC=mod(floor(fl7/2.),2.)>0.5, carry=fl7>3.5;
  vec2 off=vec2(0.);
  if(scR){ float r=floor(g.y); float k=G7.z<0.5?1.:(G7.z<1.5?(mod(r,2.)>0.5?-1.:1.):(hb(vec2(r,4.2))*1.6-0.8+(hb(vec2(r,8.1))<0.5?-0.4:0.4))); off.x=G7.x*k; }
  float row=floor(g.y);
  float st=G2.z*(mod(row,2.)>0.5?0.5:0.);
  g.x+=st+off.x;
  if(scC){ float cI=floor(g.x); float k=G7.z<0.5?1.:(G7.z<1.5?(mod(cI,2.)>0.5?-1.:1.):(hb(vec2(cI,5.3))*1.6-0.8+(hb(vec2(cI,9.7))<0.5?-0.4:0.4))); off.y=G7.y*k; }
  g.y+=off.y;
  vec2 cell=floor(g), f=fract(g)-0.5;
  vec2 hc=cell;                                               // the cell's identity: fixed, so breathing never reshuffles it
  float h1=hb(hc+G2.y), h2=hb(hc*1.7+G2.y+3.1), h3=hb(hc*2.3+G2.y+7.7), h4=hb(hc*3.1+G2.y+11.3);
  vec2 cs=1./max(n*D,vec2(1e-4));                            // this cell's size, as a share of the picture
  vec2 cellPx=uRes*cs;
  if(G4.w>0.){ vec2 e=(0.5-abs(f))*cellPx; if(min(e.x,e.y)<G4.w*0.5){ o=mix(orig,bg(vec2(-9.),orig),G2.w); return; } }
  if(h4<G3.w){ o=mix(orig,bg(vec2(-9.),orig),G2.w); return; }   // an empty cell
  vec2 ct=t-f*cs+(carry?off*cs:vec2(0.));     // the cell's centre on the picture (the piece it carries, when travelling)
  vec2 cc=vec2(ct.x,1.-ct.y);
  if(carry) cc=fract(cc);
  // WAVES across the grid
  float wv=0.;
  if(G5.y>0.){
    vec2 q=(cell+0.5)/n; q.x*=uRes.x/uRes.y;
    float d=G5.x<0.5?q.x:(G5.x<1.5?-q.y:(G5.x<2.5?(q.x-q.y)*0.7071:(G5.x<3.5?length(q):atan(q.y,q.x)/6.2832+length(q)*0.5)));
    float ph=d*G5.y-G5.z;
    float s=sin(ph*6.2832);
    wv=G5.w<0.5?s:(G5.w<1.5?pow(0.5+0.5*s,6.)*2.-0.2:(G5.w<2.5?floor(s*2.5+0.5)/2.:fract(ph)*2.-1.));
  }
  vec2 centre=cc+(cc-0.5)*vec2(-G0.z,-G0.w);
  centre+=vec2(wv*G6.x*0.12,0.);
  centre=mix(centre,vec2(0.5),G4.x);
  centre+=(vec2(h1,h2)-0.5)*G4.y;                            // a fixed random shift for each cell
  // inside the cell: squeeze, compress, flip, turn (in pixels, so turns stay square)
  vec2 l=f*cellPx;
  l.y=-l.y;
  float sc=exp2(-G4.z*(h3-0.5)*2.);
  float sqk=mix(1.,2.*clamp(abs(ct.x-0.5)*2.,0.,1.),G10.x);   // the squeeze grows from the middle to the sides
  l*=vec2(exp2((G1.x*sqk+wv*G6.z)*2.), exp2(G1.y*2.))*sc*exp2(-wv*G6.w);
  float fl=G3.z<0.5?1.:(G3.z<1.5?(mod(cell.x+cell.y,2.)>0.5?-1.:1.):(h2<0.5?-1.:1.));
  l.x*=fl;
  vec2 uv=centre+l/uRes;
  vec4 c=(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)?bg(uv,orig):texture(uTex,uv);
  o=mix(orig,c,G2.w);
}`;

const FS_SLICES = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uRes;
uniform vec4 S0;   // slices across, width variety, seed, share affected
uniform vec4 S1;   // rows, row variety, finer at the sides, drift
uniform vec4 S2;   // shift sideways, shift up/down, squeeze, squeeze spread
uniform vec4 S3;   // smear, smear way (0 sideways, 1 up/down, 2 mixed), blur, -
uniform vec4 S4;   // opacity, soft edges, -, clock
uniform vec4 S5;   // mix, unfold, in and out (0 unfold, 1 grow, 2 whole), envelope
uniform vec4 S6;   // slide (how far it has run), slide way (0 each its own, 1 rows take turns, 2 all together), travel (how far the cuts have run, picture widths)
out vec4 o;
float hb(vec2 p){ vec3 p3=fract(vec3(p.x,p.y,p.x)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 mir(vec2 q){ return 1.-abs(1.-mod(q,2.)); }
vec4 tx(vec2 t){ vec2 q=mir(t); return texture(uTex,vec2(q.x,1.-q.y)); }
float edg(float i, float n, float j, float sd){ return i+((i>0.5&&i<n-0.5)?(hb(vec2(i,sd))-0.5)*j:0.); }
vec3 locate(float x, float n, float j, float sd){ float i=clamp(floor(x),0.,n-1.); float a=edg(i,n,j,sd), b=edg(i+1.,n,j,sd);
  if(x<a&&i>0.){ b=a; i-=1.; a=edg(i,n,j,sd); } else if(x>b&&i<n-1.){ a=b; i+=1.; b=edg(i+1.,n,j,sd); } return vec3(i,a,b); }
float wp(float t, float p){ float s=t*2.-1.; return 0.5+0.5*sign(s)*pow(abs(s),p); }
float iwp(float v, float p){ float s=v*2.-1.; return 0.5+0.5*sign(s)*pow(abs(s),1./p); }
vec4 piece(vec2 t, vec2 id, vec2 lo, vec2 hi, out float al){ al=0.;
  float h1=hb(id+S0.z), h2=hb(id*1.7+S0.z+3.1), h3=hb(id*2.3+S0.z+7.7), h4=hb(id*3.1+S0.z+11.3);
  vec2 sz=hi-lo, c=(lo+hi)*0.5, f=(t-lo)/sz;
  float u=1.; if(S5.z<0.5) u=smoothstep(0.,1.,clamp(S5.w*1.7-hb(id+S0.z+31.)*0.7,0.,1.));
  else if(S5.z<1.5){ float d=max(abs(c.x*2.-1.),abs(c.y*2.-1.)*0.6); u=smoothstep(d,d+0.2,S5.w*1.25); }
  if(u<0.001) return vec4(0.);
  float side=abs(c.x*2.-1.);
  bool sw=S3.y<0.5||(S3.y>1.5&&h3<0.6);
  vec2 ts=t; float sm=S3.x*u;
  if(sm>0.001&&hb(id+S0.z+21.)<0.25+0.75*sm){
    float l0=sw?lo.x:lo.y, l1=sw?hi.x:hi.y, tt=sw?t.x:t.y;
    float len=(l1-l0)*min(1.,sm*(0.35+0.9*hb(id+S0.z+23.)));
    bool fwd=hb(id+S0.z+25.)<0.5;
    float s0=fwd?l1-len:l0+len;
    if(fwd?tt>s0:tt<s0){ s0=(floor(s0*(sw?uRes.x:uRes.y))+0.5)/(sw?uRes.x:uRes.y); if(sw) ts.x=s0; else ts.y=s0; }
  }
  float z=exp2(S2.z*2.*u*mix(1.,2.*side,S2.w)*(0.7+0.6*h3));      // squeeze: the slice holds more (or less) of the picture
  vec2 q=vec2(c.x+(ts.x-c.x)*z, ts.y);
  q+=vec2((h1-0.5)*2.*S2.x, (h2-0.5)*2.*S2.y)*u;
  q+=vec2(S2.x, S2.y*0.5)*S1.w*u*sin(S4.w*(0.4+h3)+h4*6.283);
  float sv=S6.y<0.5?(hb(id+S0.z+41.)-0.5)*2.:S6.y<1.5?(mod(id.y,2.)<0.5?1.:-1.)*(0.7+0.3*h4):1.;
  q.x+=S6.x*sv*u;
  vec4 col;
  if(S3.z>0.001){ vec2 bl=(sw?vec2(0.,sz.y):vec2(sz.x,0.))*S3.z*u*0.15; col=vec4(0.); for(int i=0;i<7;i++) col+=tx(q+bl*(float(i)/6.-0.5)); col/=7.; }
  else col=tx(q);
  vec2 e=min(f,1.-f)*sz*uRes; float soft=S4.y*min(sz.x*uRes.x,sz.y*uRes.y)*0.5;
  al=S4.x*mix(1.,mix(0.55,1.,h2),step(S4.x,0.999))*(soft>0.5?smoothstep(0.,soft,min(e.x,e.y)):1.);
  return col;
}
void main(){
  vec2 px=gl_FragCoord.xy/uRes, t=vec2(px.x,1.-px.y); vec4 orig=texture(uTex,px), col=orig;
  float R=max(S1.x,1.); vec3 rw=locate(t.y*R,R,S1.y*0.45,S0.z+17.);   // the row
  float r=rw.x, y0=rw.y/R, y1=rw.z/R;
  float n=max(S0.x,1.), P=1.+2.5*S1.z, ph=(hb(vec2(r,5.)+S0.z)-0.5)*0.9*step(1.5,R);
  float gx=wp(t.x,P)*n+ph;
  float tv=S6.z*n*(hb(vec2(r,61.)+S0.z)-0.5)*2.; float gw=mod(gx-tv,n+1.), gd=gx-gw;
  vec3 sl=locate(gw,n+1.,S0.y*0.45,S0.z+r*13.);
  float c=sl.x, a=sl.y+gd, b=sl.z+gd;
  float k=1.; if(hb(vec2(c,r)+S0.z+2.)<S0.y*0.5) k=2.+floor(hb(vec2(c,r)+S0.z+3.)*3.);   // some slices split into slivers
  float sub=clamp(floor((gx-a)/(b-a)*k),0.,k-1.); float a2=a+(b-a)*sub/k, b2=a+(b-a)*(sub+1.)/k;
  float x0=iwp(clamp((a2-ph)/n,0.,1.),P), x1=iwp(clamp((b2-ph)/n,0.,1.),P);
  vec2 id=vec2(c*8.+sub,r);
  if(x1>x0&&hb(id*0.71+S0.z+5.)<S0.w){ float al; vec4 p=piece(t,id,vec2(x0,y0),vec2(x1,y1),al); col=mix(col,p,al); }
  o=mix(orig,col,S5.x);
}`;

const TRANS = (v) => v.when !== 'always';
const transRow = ch('trans', 'In and out', 'unfold', [['unfold', 'Unfold'], ['grow', 'Grow'], ['fade', 'Fade']], 'Unfold: the clean picture splits and every shift and squeeze grows out of nothing, then folds back. Grow: from one big piece to the full grid (Slices: from the middle outward). Fade: it fades over the picture. For a hard cut set In and Out to 0.', TRANS);
const NEW = ch('deal', 'New layout', 'each', [['each', 'Each time'], ['0', 'Never'], ['1', 'Each beat'], ['4', 'Each bar'], ['16', 'Each 4 bars']], 'How often the random parts are dealt anew. Each time: whenever it comes in.');
/* how far in it is, the mix, and the layout's number */
function state(f, v, g) {
  const e = g.e * g.e * (3 - 2 * g.e), whole = v.when === 'always' || v.trans === 'fade';
  const n = v.deal === 'each' ? g.n : +v.deal ? Math.floor(f.beats / +v.deal + 1e-4) : 0;
  return { e: v.when === 'always' ? 1 : e, u: whole ? 1 : e, mix: v.when !== 'always' && v.trans === 'fade' ? e : 1, seed: 3.7 + hash(n, 41) * 90 + (v.seed || 0) * 1.37, whole };
}
const f2s = (v) => v.toFixed(2);
const grows = (a, b) => (v) => (Math.abs(v) < 0.005 ? 'Even' : (v > 0 ? a : b) + ' ' + Math.round(Math.abs(v) * 100) + '%');
const on = (k) => (v) => v[k] !== 'off';

export const grid = {
  kind: 'grid', name: 'Grid', group: 'Glitch',
  rows: [
    sl('cols', 'Cells across', 1, 64, 1, 12, (v) => String(Math.round(v))),
    seg('downm', 'Cells down', 'square', [['square', 'Follow the shape'], ['set', 'Set']]),
    sl('cellar', 'Cell shape', 0.2, 5, 0.01, 1, f2s, 'Width over height of each cell: 1 square, above 1 wide, below 1 tall.', (v) => v.downm === 'square'),
    sl('rows', 'Cells down', 1, 64, 1, 12, (v) => String(Math.round(v)), '', (v) => v.downm === 'set'),
    sl('stagger', 'Stagger', 0, 1, 0.01, 0, offOr(pct), 'Every other row slides along by up to half a cell, like brickwork.'),
    sl('gap', 'Gap', 0, 40, 0.1, 0, offOr(px), 'A line of the Outside colour between cells.'),
    ch('out', 'Outside', 'black', [['black', 'Black'], ['white', 'White'], ['wrap', 'Repeat'], ['mirror', 'Mirror'], ['orig', 'Original'], ['clear', 'See-through']], 'What a cell shows where its piece runs past the picture\'s edge, and in gaps and empty cells.'),
    sub('Shift and shape'),
    sl('shx', 'Shift across', -1, 1, 0.01, 0.35, f2s, 'Above 0: every cell is pulled toward the same piece, so the picture repeats along each row. Below 0: cells push apart.'),
    sl('shy', 'Shift down', -1, 1, 0.01, 0, f2s, 'The same, down the columns.'),
    sl('repeat', 'Repeat one piece', 0, 1, 0.01, 0, offOr(pct), 'Pulls every cell to the centre of the picture, until every cell shows the same piece.'),
    sl('squeeze', 'Squeeze', -1, 1, 0.01, 0.3, f2s, 'Above 0: each cell squeezes more of the picture in across. Below 0: it zooms in.'),
    sl('sqspread', 'Squeeze spread', 0, 1, 0.01, 1, (v) => (v < 0.005 ? 'Even' : pct(v)), 'Up: none in the middle column, growing toward the sides, twice as strong at the edges.'),
    sl('compy', 'Squeeze down', -1, 1, 0.01, 0, f2s, 'The same, top to bottom.'),
    seg('flip', 'Flip', 'none', [['none', 'None'], ['alt', 'Alternate'], ['random', 'Random']]),
    sl('rshift', 'Random shift', 0, 1, 0.01, 0, offOr(pct), 'Each cell is shifted by its own amount.'),
    sl('rscale', 'Random size', 0, 1, 0.01, 0, offOr(pct), 'Each cell zooms by its own amount.'),
    sl('empty', 'Empty cells', 0, 1, 0.01, 0, offOr(pct), 'The share of cells left as the Outside colour.'),
    sub('Waves'),
    seg('wave', 'Waves', 'off', [['off', 'Off'], ['on', 'On']], 'A wave travels across the grid, shifting, squeezing or sizing each cell a moment after its neighbour.'),
    ch('wdir', 'Direction', 'across', [['across', 'Left to right'], ['down', 'Top to bottom'], ['diag', 'Diagonal'], ['centre', 'From the centre'], ['spiral', 'Spiral']], '', on('wave')),
    ch('wshape', 'Shape', 'sine', [['sine', 'Smooth'], ['pulse', 'Pulse'], ['steps', 'Steps'], ['saw', 'Sweep']], '', on('wave')),
    sl('wlen', 'Waves across', 0.1, 6, 0.01, 1, f2s, '', on('wave')),
    sl('wshift', 'Wave shift', -1, 1, 0.01, 0, f2s, '', on('wave')),
    sl('wsq', 'Wave squeeze', -1, 1, 0.01, 0, f2s, '', on('wave')),
    sl('wsize', 'Wave size', -1, 1, 0.01, 0.4, f2s, 'Zooms each cell in and out as the wave passes.', on('wave')),
    sl('wspeed', 'Wave speed', -3, 3, 0.01, 0.4, times, 'Below 0 the wave runs the other way.', on('wave')),
    sub('Scroll'),
    seg('scroll', 'Scroll', 'off', [['off', 'Off'], ['rows', 'Rows'], ['cols', 'Columns'], ['both', 'Both']]),
    seg('scpat', 'Pattern', 'alt', [['same', 'All together'], ['alt', 'Alternate ways'], ['own', 'Each its own']], '', on('scroll')),
    sl('scspeed', 'Scroll speed', -4, 4, 0.01, 0.6, (v) => v.toFixed(2) + ' cells/s', '', on('scroll')),
    seg('carry', 'Picture', 'off', [['off', 'Stays put'], ['on', 'Travels along']], 'Stays put: the grid slides over a still picture. Travels along: each cell carries its piece, like a ticker.', on('scroll')),
    sub('Uneven sizes'),
    sl('rowgrow', 'Rows grow', -1, 1, 0.01, 0, grows('Thin at top', 'Thin at bottom')),
    sl('colgrow', 'Columns grow', -1, 1, 0.01, 0, grows('Thin at left', 'Thin at right')),
    sl('widen', 'Widen row by row', -2, 2, 0.01, 0, (v) => (Math.abs(v) < 0.005 ? 'Off' : '×' + Math.pow(2, Math.abs(v) * 2).toFixed(1) + (v > 0 ? ' at the bottom' : ' at the top')), 'Each row has fewer, wider cells than the one above, or the other way round.'),
    seg('swell', 'Swells', 'off', [['off', 'Off'], ['rows', 'Rows'], ['cols', 'Columns'], ['both', 'Both']], 'Sizes roll through the grid: one row or column grows while its neighbours shrink.'),
    sl('swamt', 'Swell depth', 0, 0.95, 0.01, 0.6, pct, '', on('swell')),
    sl('swn', 'Swells across', 0.3, 8, 0.01, 1.5, f2s, '', on('swell')),
    sl('swspeed', 'Swell speed', -2, 2, 0.01, 0.2, times, '', on('swell')),
    sub('Breathing'),
    seg('breath', 'Breathing', 'off', [['off', 'Off'], ['free', 'Steady'], ['beat', 'New size on the beat']], 'The grid gets finer and coarser, growing from the centre.'),
    sl('bamt', 'Range', 0, 3, 0.01, 1, (v) => '×' + Math.pow(2, v).toFixed(1), '', on('breath')),
    sl('brate', 'One breath', 0.01, 2, 0.01, 0.1, (v) => (1 / v).toFixed(1) + ' s', '', (v) => v.breath === 'free'),
    ch('bevery', 'New size every', '4', [['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar'], ['8', '2 bars'], ['16', '4 bars']], '', (v) => v.breath === 'beat'),
    sl('bglide', 'Glide', 0.05, 4, 0.01, 0.8, secs, 'How long it takes to ease to each new size.', (v) => v.breath === 'beat'),
    sub('Comes and goes'),
  ].concat(gateRows({ gin: 0.25, ghold: 0.6, gout: 0.4, every: '4' }), [transRow, NEW]),
  create(host) {
    const gl = host.gl, prog = program(gl, FS_GRID, 'grid'), when = gate(), W = phase(), SC = phase(), SW = phase(), B = phase();
    return { render(src, dst, f, v) {
      const s = state(f, v, when(f, v)), u = s.u, w = src.w, h = src.h;
      const wt = W.step(f, v.wspeed), sc = SC.step(f, v.scspeed), sw = SW.step(f, v.swspeed) * 6.2832, bt = B.step(f, v.brate);
      if (!(s.e > 0)) { host.engine.blit(src, dst); return; }
      let bk = 0;
      if (v.breath === 'free') bk = Math.sin(bt * 6.2832);
      else if (v.breath === 'beat') {
        const ev = +v.bevery || 4, n = Math.floor(f.beats / ev + 1e-4), size = (k) => (k % 2 ? 1 : -1) * (0.2 + 0.8 * hash(k, 43)), age = (f.beats - n * ev) * 60 / (f.tempo || 120);
        bk = size(n - 1) + (size(n) - size(n - 1)) * (1 - Math.exp(-age * 4 / Math.max(0.05, v.bglide)));
      }
      const bz = Math.pow(2, bk * v.bamt), cols = Math.max(1, Math.round(v.cols)) * bz;
      const grow = !s.whole && v.trans === 'grow' ? Math.pow(Math.max(1, cols), s.e - 1) : 1, across = Math.max(1, cols * grow);
      const down = v.downm === 'square' ? Math.max(1, across * h / w * Math.max(0.1, v.cellar)) : Math.max(1, Math.round(v.rows) * bz * grow);
      const rows = v.scroll === 'rows' || v.scroll === 'both', co = v.scroll === 'cols' || v.scroll === 'both', sr = v.swell === 'rows' || v.swell === 'both', sl2 = v.swell === 'cols' || v.swell === 'both';
      draw(gl, prog, dst, { uTex: { tex: src.tex }, uRes: [w, h],
        G0: [across, down, v.shx * u, v.shy * u], G10: [v.sqspread, 0, 0, 0], G1: [v.squeeze * u, v.compy * u, 0, 0], G2: [0, s.seed, v.stagger, s.mix],
        G3: [['black', 'white', 'wrap', 'mirror', 'orig', 'clear'].indexOf(v.out), 0, u > 0.5 ? { none: 0, alt: 1, random: 2 }[v.flip] || 0 : 0, v.empty * u],
        G4: [v.repeat * u, v.rshift * u, v.rscale * u, v.gap * u * f.unit],
        G5: [{ across: 0, down: 1, diag: 2, centre: 3, spiral: 4 }[v.wdir] || 0, v.wave === 'on' ? v.wlen : 0, wt, { sine: 0, pulse: 1, steps: 2, saw: 3 }[v.wshape] || 0], G6: [v.wshift * u, 0, v.wsq * u, v.wsize * u],
        G7: [rows ? sc : 0, co ? sc * 0.7 : 0, { same: 0, alt: 1, own: 2 }[v.scpat] || 0, (rows ? 1 : 0) + (co ? 2 : 0) + (v.carry === 'on' ? 4 : 0)],
        G8: [v.rowgrow, v.colgrow, sr ? v.swamt : 0, sl2 ? v.swamt : 0], G9: [sw, sw * 0.83 + 2.1, v.swn, v.widen] });
    } };
  },
};

const share = (v) => (v * 100).toFixed(1) + '%';
export const slices = {
  kind: 'slices', name: 'Slices', group: 'Glitch',
  rows: [
    sl('rows', 'Rows', 1, 8, 1, 4, (v) => String(Math.round(v)), 'How many bands the picture is cut into. Each has its own slices, so they don\'t line up.'),
    sl('rowvar', 'Row variety', 0, 1, 0.01, 0.6, offOr(pct), 'Off: rows of equal height. Up: some tall, some short.'),
    sl('n', 'Slices across', 2, 60, 1, 16, (v) => String(Math.round(v))),
    sl('sides', 'Finer at the sides', 0, 1, 0.01, 0.6, offOr(pct), 'Up: wide slices in the middle, thinner and thinner toward the sides.'),
    sl('vary', 'Width variety', 0, 1, 0.01, 0.5, offOr(pct), 'Up: uneven widths, and some slices split into thin slivers.'),
    sl('share', 'Share affected', 0, 1, 0.01, 0.85, pct, 'The rest show the picture as it is.'),
    sub('Pieces'),
    sl('dx', 'Shift sideways', 0, 0.2, 0.001, 0.03, share, 'How far each slice\'s piece moves, as a share of the picture.'),
    sl('dy', 'Shift up and down', 0, 0.2, 0.001, 0.01, share),
    sl('sq', 'Squeeze', -1, 1, 0.01, 0.35, f2s, 'Above 0: each slice holds more of the picture, squeezed in. Below 0: it zooms in.'),
    sl('sqspread', 'Squeeze spread', 0, 1, 0.01, 1, (v) => (v < 0.005 ? 'Even' : pct(v)), 'Up: none in the middle, growing toward the sides.'),
    sl('alpha', 'Opacity', 0, 1, 0.01, 1, pct, 'Below 100% slices are see-through over the picture, each a little different.'),
    sl('soft', 'Soft edges', 0, 1, 0.01, 0, offOr(pct)),
    sub('Smear'),
    sl('smear', 'Smear', 0, 1, 0.01, 0, offOr(pct), 'In each slice one line of pixels is held and stretched to the slice\'s edge, so that part turns to hard streaks.'),
    seg('sdir', 'Smear way', 'up', [['side', 'Sideways'], ['up', 'Up and down'], ['mixed', 'Mixed']], '', (v) => v.smear > 0),
    sl('blur', 'Blur', 0, 1, 0.01, 0, offOr(pct), 'Softens the streaks across their direction.'),
    sub('Motion'),
    sl('drift', 'Drift', 0, 1, 0.01, 0.05, offOr(pct), 'The pieces slowly slide around their place.'),
    sl('speed', 'Drift speed', 0, 3, 0.01, 0.4, times, '', (v) => v.drift > 0),
    sl('travel', 'Travel', 0, 1, 0.01, 0, offOr(pct), 'The slices themselves run sideways, each row at its own speed and way; the picture stays put under them.'),
    sl('slide', 'Slide', 0, 1, 0.01, 0, offOr(pct), 'The pieces run sideways through their slices, like moving strips.'),
    seg('way', 'Slide way', 'own', [['own', 'Each its own'], ['rows', 'Rows take turns'], ['same', 'All together']], '', (v) => v.slide > 0),
    sub('Comes and goes'),
  ].concat(gateRows({ gin: 0.15, ghold: 0.4, gout: 0.3, every: '4' }), [transRow, NEW]),
  create(host) {
    const gl = host.gl, prog = program(gl, FS_SLICES, 'slices'), when = gate(), D = phase(), X = phase(), T = phase();
    return { render(src, dst, f, v) {
      const s = state(f, v, when(f, v)), d = D.step(f, v.speed * 3), x = X.step(f, v.slide * 0.4), t = T.step(f, v.travel * 0.25);
      if (!(s.e > 0)) { host.engine.blit(src, dst); return; }
      draw(gl, prog, dst, { uTex: { tex: src.tex }, uRes: [src.w, src.h], S0: [Math.round(v.n), v.vary, s.seed, v.share], S1: [Math.round(v.rows), v.rowvar, v.sides, v.drift],
        S2: [v.dx, v.dy, v.sq, v.sqspread], S3: [v.smear, { side: 0, up: 1, mixed: 2 }[v.sdir] || 0, v.blur, 0], S4: [v.alpha, v.soft, 0, d],
        S5: [s.mix, s.u, s.whole ? 2 : v.trans === 'grow' ? 1 : 0, s.whole ? 1 : s.e], S6: [x % 1000, { own: 0, rows: 1, same: 2 }[v.way] || 0, t, 0] });
    } };
  },
};
