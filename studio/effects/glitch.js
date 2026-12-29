/* Glitch cut: the picture cut into inside and outside of a frame, each side with its own look (crushed, negative, blue, held, bars…),
   torn slices, stretched bars, warps, smears, strips, rainbow, stipple and blocks; a new state each cut. The gallery's Glitch
   (kit/glitch.js: FS_GLITCH and its cut engine, from Spectrogram).
   Each cut is made from its number, one run of random numbers per part, so the same moment always shows the same cut and changing
   one control does not deal the others anew. Sizes are pixels at 1080 high.
   Safe flashing: a cut that lights a big field (white, negative) is only let through as the first cut of a half second. */
import { program, target, draw, hexRGB } from '../core/gl.js';
import { pct, offOr, sl, ch, seg, sub, times, px, px0, deg, secs } from './common.js';
import { cutter, cutRows, rng, hash } from './when.js';

const FS = `#version 300 es
precision highp float;
uniform vec4 Q[33];
uniform sampler2D t0, t1;
uniform vec2 uRes;
uniform float uUnit, uInk;
out vec4 o;
float gA=0.;     // the most see-through part read so far: what is drawn is at least that solid
vec3 S0(vec2 p){ vec4 t=texture(t0,p); gA=max(gA,t.a); return clamp(t.rgb,0.,1.); }
vec3 S1(vec2 p){ vec4 t=texture(t1,p); gA=max(gA,t.a); return clamp(t.rgb,0.,1.); }
float hh(vec2 p){ vec3 p3=fract(vec3(p.x,p.y,p.x)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float lum(vec3 c){ return dot(c,vec3(0.2126,0.7152,0.0722)); }
vec3 hsv(float h){ return clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.); }
vec2 gPx;
float W(){ return Q[6].x; } float H(){ return Q[6].y; } float seed(){ return Q[4].z; } float now(){ return Q[10].w; }
float gCs=1.;   // the colour split here: Q[28].w inside the frame, Q[30].x outside
float sdB(vec2 p, vec2 b){ vec2 q=abs(p)-b; return length(max(q,vec2(0.)))+min(max(q.x,q.y),0.); }
// the frame's shape, as a distance in pixels (< 0 inside). Q[27]: shape (0 rectangle, 1 circle, 2 pill across, 3 pill upright, 4 cross), turn, cross arm width, only the slices
// Q[28]: rectangle split into bars, gap, bars lying flat, -
float frameSd(vec2 iuv, vec2 ctr, vec2 hs){
  vec2 PX=vec2(W(),H()), p=(iuv-ctr)*PX, b=hs*PX; float sh=Q[27].x;
  if(sh<0.5){
    float n=max(floor(Q[28].x+0.5),1.); if(n<1.5) return sdB(p,b);
    bool up=Q[28].z<0.5; float L=up?b.x:b.y, f=((up?p.x:p.y)+L)/(2.*L);
    float w=1./(n+(n-1.)*Q[28].y), per=w*(1.+Q[28].y), i=clamp(floor(f/per),0.,n-1.), d=1e9;
    for(int k=0;k<2;k++){ float j=min(i+float(k),n-1.), cc=(-1.+(j*per+w*0.5)*2.)*L; if(mod(floor(Q[32].x/exp2(j)),2.)>0.5) continue; d=min(d,up?sdB(p-vec2(cc,0.),vec2(w*L,b.y)):sdB(p-vec2(0.,cc),vec2(b.x,w*L))); }
    return d;
  }
  if(sh<1.5) return length(p)-min(b.x,b.y);
  if(sh<2.5){ float r=min(b.x,b.y); return sdB(p,vec2(max(b.x,b.y)-r,0.))-r; }
  if(sh<3.5){ float r=min(b.x,b.y); return sdB(p,vec2(0.,max(b.x,b.y)-r))-r; }
  float a=Q[27].y, cs=cos(a), sn=sin(a); vec2 q=vec2(cs*p.x+sn*p.y,-sn*p.x+cs*p.y); float t=Q[27].z*min(b.x,b.y);
  return min(sdB(q,vec2(b.x,t)),sdB(q,vec2(t,b.y)));
}
// what the inside shows. Q[29]: mode (0 as it is, 1 zoomed, 2 whole picture, 3 mirrored, 4 upside down, 5 tiled, 6 from elsewhere), zoom, offset; Q[30].y tiles
vec2 inUV(vec2 uv, vec2 ctr, vec2 hs){
  float m=Q[29].x; vec2 L=uv-ctr; float k=2.*max(max(hs.x,hs.y),1e-3);
  if(m<0.5) return uv;
  if(m<1.5) return ctr+L/max(Q[29].y,0.05);
  if(m<2.5) return 0.5+L/k;
  if(m<3.5) return ctr+vec2(-L.x,L.y);
  if(m<4.5) return ctr+vec2(L.x,-L.y);
  if(m<5.5) return fract(0.5+L/k*max(Q[30].y,1.));
  return uv+Q[29].zw;
}
bool gIn=false;   // this pixel is inside the frame's shape
float whr(int k){ const float P3[8]=float[8](1.,3.,9.,27.,81.,243.,729.,2187.); float d=mod(floor(Q[30].z/P3[k]+0.001),3.); return d<0.5?1.:(((d<1.5)==gIn)?1.:0.); }
// what the outside shows. Q[31]: mode (0 as it is, 1 zoomed, 2 mirrored, 3 upside down, 4 tiled, 5 from elsewhere), zoom, offset; Q[30].w tiles
vec2 outUV(vec2 uv, vec2 ctr){
  float m=Q[31].x; vec2 L=uv-ctr;
  if(m<0.5) return uv;
  if(m<1.5) return ctr+L/max(Q[31].y,0.05);
  if(m<2.5) return ctr+vec2(-L.x,L.y);
  if(m<3.5) return ctr+vec2(L.x,-L.y);
  if(m<4.5) return fract(0.5+(uv-0.5)*max(Q[30].w,1.));
  return uv+Q[31].zw;
}
vec3 tap(vec2 p){ float s=Q[16].y*gCs/W(); if(s<=0.) return S0(p); return vec3(S0(p+vec2(s,0.)).r,S0(p).g,S0(p-vec2(s,0.)).b); }
vec3 SRC(vec2 p){
  float sm=Q[15].z*whr(5); vec3 c;
  if(sm>0.5){ float ws=0.; c=vec3(0.); for(int i=-4;i<=4;i++){ float f=float(i)/4.; float w=1.-abs(f)*0.7; c+=tap(p+vec2(f*sm/W(),0.))*w; ws+=w; } c/=ws; }
  else c=tap(p);
  if(Q[15].w*whr(5)>0.001) c=mix(c,max(c,tap(p-vec2(Q[16].x/W(),0.))),Q[15].w*0.6);
  return c;
}
vec3 stip(vec3 c){
  float sa=Q[2].y*whr(3); if(sa<0.001) return c;
  float l=lum(c); float n=hh(floor(gPx)+vec2(seed()*17.,0.)); float d=step(n,pow(l,0.85)*1.15);
  return mix(c,c/max(l,0.02)*d*min(l*1.6+0.25,1.),sa);
}
vec3 ramp(float v){
  vec3 deep=Q[8].rgb, blue=Q[9].rgb, ice=Q[10].rgb;
  if(v<0.3) return mix(deep,blue*0.5,v/0.3);
  if(v<0.55) return mix(blue*0.5,blue,(v-0.3)/0.25);
  if(v<0.8) return mix(blue,ice,(v-0.55)/0.25);
  return mix(ice,vec3(1.),(v-0.8)/0.2);
}
vec4 bars(float band, bool strobe){
  vec4 e=Q[4], fl=Q[13]; float t=now();
  float grp=floor(gPx.x/37.);
  float cw=mix(e.x,e.y,hh(vec2(grp,seed()*3.1)));
  float ci=floor(gPx.x/cw);
  float sx=(ci+0.5)*cw/W();
  float ry=Q[3].z;
  vec3 col=S0(vec2(sx,ry)); float lb=lum(col);
  vec3 c2=S0(vec2(sx,ry+0.07)); if(lum(c2)>lb){ col=c2; lb=lum(c2); }
  vec3 c3=S0(vec2(sx,ry-0.07)); if(lum(c3)>lb){ col=c3; lb=lum(c3); }
  col=col*e.w*(1.+1.5*(1.-smoothstep(0.,0.5,lb)));
  col=mix(col,ramp(clamp(lum(col)*1.4,0.,1.)),Q[11].z);
  if(hh(vec2(ci+7.3,seed()+1.))<0.2) col*=0.1;
  float edge=fract(gPx.x/cw); col*=mix(0.55,1.,smoothstep(0.,0.15,edge)*smoothstep(1.,0.85,edge));
  float vis=1.;
  if(fl.x>0.001){
    float r=fl.y*(0.4+1.2*hh(vec2(ci,5.)));
    float k=floor(t*r+hh(vec2(ci,6.)));
    if(hh(vec2(ci+k*13.1,seed()))<fl.x*0.75) vis=0.;
    else vis=mix(1.,0.6+0.4*hh(vec2(ci,k)),fl.x);
  }
  if(strobe&&fl.z>0.001){ float k=floor(t*fl.w); if(hh(vec2(band*7.7+k,seed()+4.))<fl.z) vis=0.; }
  return vec4(clamp(col,0.,1.),vis);
}
vec3 look(float mode, vec2 uv){
  if(mode>6.5){ vec4 b=bars(0.,false); return b.rgb*b.a+Q[8].rgb*0.15*(1.-b.a); }
  if(mode>5.5) return stip(S1(uv));
  if(mode>1.5&&mode<5.5&&uInk<0.5) gA=1.;                              // these looks fill the whole field
  if(mode>4.5){ float l=lum(stip(SRC(uv))); return Q[12].www*vec3(0.97,0.975,1.)-vec3(l*0.35); }
  if(mode>3.5) return Q[8].rgb*0.18;
  vec3 c=stip(SRC(uv)); float l=lum(c);
  if(mode>2.5) return mix(Q[9].rgb*0.82,Q[10].rgb,smoothstep(0.08,0.85,l))*(0.85+0.15*smoothstep(0.,0.2,l));
  if(mode>1.5){ float n=1.-clamp(l*(1.4+Q[9].w),0.,1.); return vec3(n)*mix(vec3(1.),Q[10].rgb,0.18); }
  if(mode>0.5){ float k=smoothstep(0.18+0.5*Q[8].w,1.,l); return c*k*0.9+Q[8].rgb*0.12; }
  return c;
}
void main(){
  vec2 iuv=gl_FragCoord.xy/uRes;
  gPx=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uUnit;    // from the top, in pixels of a picture 1080 high: the same look at any size
  vec2 uv=iuv; vec4 orig=texture(t0,uv);
  gIn=frameSd(iuv,Q[0].xy,Q[0].zw)<0.;                // for each effect's Where
  float gm=0.;
  vec4 hs4=Q[16], hr=Q[17];
  if(hs4.z>0.001&&whr(0)>0.5){
    float rh=max(hr.x,1.)*(0.35+1.3*hh(vec2(floor(gPx.y/max(hr.x,1.)),seed()+3.)));
    float r=floor(gPx.y/rh);
    if(hh(vec2(r,seed()+11.))<hs4.z){ uv.x+=(hh(vec2(r,seed()+13.))-0.5)*2.*hs4.w/W(); gm=1.; }
  }
  vec4 wp=Q[14], wq=Q[15]; wp.x*=whr(1);
  if(wp.x>0.001&&Q[18].w>1.5){                          // wave: a band of rows bent side to side
    float yv=iuv.y, band=smoothstep(0.32,0.,abs(yv-wp.y));
    float fq=18.+40.*wp.w, sh=sin(yv*fq+now()*(2.+3.*wp.w))+0.45*sin(yv*fq*2.7-now()*5.);
    uv.x+=sh*band*wp.x*0.07*wq.y; uv.y+=cos(iuv.x*9.+now()*1.7)*band*wp.x*wq.x*0.02;
    gm=max(gm,band*wp.x*1.4);
  } else if(wp.x>0.001&&Q[18].w>0.5){                   // pinch or bulge round a point
    vec2 asp=vec2(W()/H(),1.), ctr0=vec2(wp.z,wp.y), dv=(iuv-ctr0)*asp; float r=length(dv), R=0.3+0.35*wp.x;
    float f=smoothstep(R,0.,r);
    float k=wq.y>0.?1.-f*0.92*wp.x:1.+f*2.6*wp.x;      // in or out
    uv=ctr0+dv*k/asp+vec2(sin(r*30.-now()*3.)*wp.w*f*0.01,0.);
    gm=max(gm,f*wp.x*1.6);
  } else if(wp.x>0.001){
    float yv=wq.y>0.?iuv.y:1.-iuv.y; float st=wp.y; float soft=0.08;
    float wm=smoothstep(st+soft,st-soft,yv)*clamp((st+soft-yv)/max(st+soft,0.05)*1.6,0.,1.);
    wm*=wp.x;
    float row=floor(gPx.y);
    float wob=1.+wp.w*(sin(iuv.y*37.+now()*1.3)*0.5+(hh(vec2(floor(row/2.),9.))-0.5));
    float sc=1./(1.+wm*10.*max(wob,0.05));
    uv.x=wp.z+(uv.x-wp.z)*sc;
    uv.y+=wm*wq.x*0.12*(1.-pow((iuv.x-wp.z)*2.,2.))*wq.y;
    gm=max(gm,wm*1.6);
  }
  if(Q[2].z>0.001&&whr(2)>0.5){
    vec2 bc=floor(gPx/18.);
    if(hh(bc+vec2(seed()*5.,3.))<Q[2].z*0.5){ uv=(bc*18.+9.)/vec2(W(),H()); uv.y=1.-uv.y; gm=max(gm,0.5); }
  }
  vec2 ctr=Q[0].xy, hs=Q[0].zw;
  vec2 dd=abs(iuv-ctr);
  float fsd=frameSd(iuv,ctr,hs);                       // the frame's shape
  bool inside=fsd<0.;
  vec2 uvI=inUV(uv,ctr,hs)-Q[7].xy;
  int n=int(Q[7].z);
  bool only=Q[27].w>0.5&&n>0, hit=false;              // only the slices: the frame itself is gone
  if(inside){
    for(int i=0;i<8;i++){
      if(i>=n) break;
      vec4 s=Q[19+i];
      bool fl=s.z>3.5; float m=fl?s.z-4.:s.z, q=fl?iuv.y:iuv.x;   // flat slices run across, spread up and down
      if(q>s.x&&q<s.y){
        gm=1.; hit=true;
        if(m<0.5&&!only) inside=false;
        else if(m<1.5){ if(fl) uvI.y=s.w+(q-s.x); else uvI.x=s.w+(q-s.x); }
        else { if(fl) uvI.y+=s.w*0.5; else uvI.x+=s.w; }
        break;
      }
    }
  }
  if(only) inside=inside&&hit;
  gCs=inside?Q[28].w:Q[30].x;
  vec3 c=inside?look(Q[1].x,uvI):look(Q[1].y,outUV(uv,ctr));   // Outside shows
  if(Q[1].x>6.5&&inside) gm=1.;
  if(Q[18].z>0.5&&inside) gm=1.;
  if(Q[1].y>6.5&&!inside) gm=1.;
  float wh=Q[3].w;
  if(wh>0.5){
    float x=iuv.x;
    bool b0=x>Q[3].x&&x<Q[3].y, b1=x>Q[11].x&&x<Q[11].y;
    bool ok=b0||b1;
    if(wh<1.5) ok=ok&&!inside;
    else if(wh>2.5) ok=ok&&dd.y>hs.y;
    if(ok){ vec4 b=bars(b0?0.:1.,true); c=mix(c,b.rgb,b.a); gm=max(gm,b.a); }
  }
  vec4 f=Q[5];
  if(f.x>0.001&&iuv.y>f.y&&iuv.y<f.z&&iuv.x<f.w&&!inside){
    float r=floor(gPx.y/2.);
    if(hh(vec2(r,seed()+9.))<0.16){ vec3 lc=S0(vec2(f.w,iuv.y))*2.5+vec3(0.12); c=max(c,lc*f.x*(0.5+0.5*hh(vec2(r,2.)))); gm=1.; }
  }
  vec4 rb=Q[17]; rb.y*=whr(6);
  if(rb.y>0.001&&gm>0.001){
    float l=lum(c);
    float dth=(sin(gPx.x*1.7+gPx.y*0.9)*0.5+hh(floor(gPx/vec2(3.,1.))+floor(now()*20.))-0.5)*rb.w;
    vec3 rc=hsv(l*rb.z+dth*0.35+now()*Q[18].x*0.1)*(0.3+0.95*l);
    rc=mix(rc,vec3(1.),smoothstep(0.82,1.,l));
    float dk=Q[18].y; c=mix(c,rc,rb.y*clamp(gm,0.,1.)*smoothstep(0.08*(1.-dk),0.35*(1.-0.8*dk)+0.01,l));
  }
  if(Q[1].z>0.001&&!only){
    float sd=fsd;                                        // the edge follows the shape
    c+=Q[12].rgb*(exp(-abs(sd)/max(Q[1].w,0.5))*0.9+exp(-abs(sd)/(Q[1].w*6.))*0.07)*Q[1].z;
  }
  if(Q[2].w>0.001) c+=(hh(floor(gPx)+floor(fract(now()*7.3)*311.))-0.5)*Q[2].w*0.25*whr(4);
  c=mix(c,vec3(1.),Q[6].w);
  if(gPx.y<Q[6].z&&uInk<0.5){ c=vec3(0.); gA=1.; }
  float shw=Q[2].x; if(Q[32].y>0.5&&shw<0.999){ vec2 bc=floor(gPx/Q[32].y); shw=step(hh(bc+vec2(Q[32].z*7.13,Q[32].z*3.17)),shw); }   // Show: whole blocks of glitch, not a fade
  c=clamp(c,0.,1.); if(uInk>0.5){ gA=clamp(gA,0.,1.); o=mix(orig,vec4(min(c,vec3(gA)),gA),shw); return; }   // on captions alone: only where some of them ended up, so the picture stays as it is
  o=mix(orig,vec4(c,clamp(max(gA,max(c.r,max(c.g,c.b))),0.,1.)),shw);
}`;

const has = (k) => (v) => v[k] > 0.001, isSh = (v, s) => v.shape === s || v.shape === 'mix', bars = (v) => isSh(v, 'rect') && v.barsn > 1.5;
const WHERE = [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside it'], ['swap', 'Taking turns'], ['alt', 'Each cut picks']];
const where = (k, name, by) => ch(k, name, 'all', WHERE, '', has(by));
const chance = (k, label, value, tip) => sl(k, label, 0, 1, 0.01, value, offOr(pct), tip);
const lookRow = (k, label, value) => sl(k, label, 0, 1, 0.01, value, offOr(pct));
const count = (v) => String(Math.round(v)), grow = (v) => (v > 0 ? secs(v) : 'at once');

const rows = [
  { type: 'note', text: 'A frame splits the picture into inside and outside, and every cut gives each side a new look. Flashing can be uncomfortable, and can trigger seizures in people with photosensitive epilepsy: leave Safe flashing on for anything others will see.' },
  ...cutRows({ sync: 'beat', every: '0.25', hold: 0.25 }),
  sl('break', 'Break', 0, 2, 0.01, 1, times, 'How hard every part hits: warp depth, smear and split distances, strip shifts, how many slices. For the sound or an LFO.'),
  sl('show', 'Show', 0, 1, 0.01, 1, pct, 'How much of the glitch shows. Below full it breaks through in blocks, or see-through.'),
  seg('showhow', 'Shows as', 'blocks', [['blocks', 'Blocks'], ['fade', 'Fade']], '', (v) => v.show < 1),
  sl('disspx', 'Block size', 1, 64, 1, 6, px0, '', (v) => v.show < 1 && v.showhow === 'blocks'),
  seg('safe', 'Safe flashing', 'on', [['off', 'Off'], ['on', 'On']], 'On: no more than three bright cuts (a white or negative field) a second.'),
  sl('seed', 'Variation', 0, 99, 1, 0, count, 'Another run of cuts.'),
  sub('Looks'),
  { type: 'note', text: 'How often each look is picked for the inside and the outside of the frame.' },
  lookRow('wsrc', 'Picture as it is', 0.3), lookRow('wcrush', 'Crushed dark', 0.9), lookRow('wneg', 'Negative', 0.5), lookRow('wblue', 'Blue', 0.5), lookRow('wblack', 'Black', 0.8), lookRow('wwhite', 'White', 0.15),
  sl('wheld', 'Held frame', 0, 1, 0.01, 0.2, offOr(pct), 'A frame caught at the start of the cut, frozen while the rest moves on.'), lookRow('wbars', 'Bars', 0.25),
  chance('outline', 'Outline only', 0.12, 'The chance a cut is all black but the frame\'s glowing edge.'),
  sl('crush', 'Crush depth', 0, 1, 0.01, 0.4, pct, '', has('wcrush')), sl('neg', 'Negative strength', 0, 1, 0.01, 0.3, pct, '', has('wneg')),
  { type: 'color', colors: [{ k: 'deep', label: 'Deep', value: '#03050e' }, { k: 'blue', label: 'Blue', value: '#1d35f2' }, { k: 'ice', label: 'Ice', value: '#cfe2ff' }, { k: 'edgecol', label: 'Edge', value: '#dfeaff' }] },
  sub('Frame'),
  ch('shape', 'Shape', 'rect', [['rect', 'Rectangle'], ['circle', 'Circle'], ['pillx', 'Pill across'], ['pilly', 'Pill upright'], ['cross', 'Cross shape'], ['mix', 'Mixed']], 'Mixed: each cut picks one, at its own size.'),
  sl('rw', 'Width', 20, 2400, 1, 1100, px0, '', (v) => isSh(v, 'rect') && !(v.barsn > 1.5 && v.barsdir !== 'flat')),
  sl('rh', 'Height', 20, 1600, 1, 700, px0, '', (v) => isSh(v, 'rect') && !(v.barsn > 1.5 && v.barsdir === 'flat')),
  sl('cd', 'Diameter', 20, 1600, 1, 700, px0, '', (v) => isSh(v, 'circle')),
  sl('pl', 'Pill length', 40, 2400, 1, 1100, px0, '', (v) => isSh(v, 'pillx') || isSh(v, 'pilly')), sl('pt', 'Pill thickness', 10, 800, 1, 300, px0, '', (v) => isSh(v, 'pillx') || isSh(v, 'pilly')),
  sl('xs', 'Cross size', 40, 1600, 1, 800, px0, '', (v) => isSh(v, 'cross')), sl('xa', 'Arm width', 10, 800, 1, 240, px0, '', (v) => isSh(v, 'cross')),
  sl('turn', 'Turn', 0, 90, 1, 0, deg, 'The cross turned.', (v) => isSh(v, 'cross')), sl('turnrnd', 'Random turn', 0, 1, 0.01, 0, offOr(pct), '', (v) => isSh(v, 'cross')),
  sl('barsn', 'Split into', 1, 12, 1, 1, (v) => (v < 1.5 ? 'Whole' : Math.round(v) + ' bars'), 'The rectangle as a row of bars.', (v) => isSh(v, 'rect')),
  seg('barsdir', 'Bars run', 'up', [['up', 'Upright'], ['flat', 'Lying flat']], '', bars), sl('barw', 'Bar width', 4, 600, 1, 80, px0, '', bars), sl('bargap', 'Gap', 0, 600, 1, 60, px0, '', bars),
  sl('barblink', 'Bars blink', 0, 0.9, 0.01, 0, offOr(pct), 'Bars switch off and on by themselves, on the beat: how many are off at a time.', bars),
  ch('barblinkr', 'Blink every', '0.5', [['0.25', '¼ beat'], ['0.5', '½ beat'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar']], '', (v) => bars(v) && v.barblink > 0),
  seg('barblinkway', 'Blink way', 'rnd', [['rnd', 'Each its own'], ['chase', 'Chase'], ['alt', 'Odd and even']], '', (v) => bars(v) && v.barblink > 0),
  sl('x', 'Across', 0, 100, 0.1, 50, (v) => v.toFixed(1) + '%'), sl('y', 'Down', 0, 100, 0.1, 50, (v) => v.toFixed(1) + '%'),
  sl('jit', 'Jitter', 0, 1, 0.01, 0.3, offOr(pct), 'Each cut nudges the frame and changes its size a little.'),
  chance('noframe', 'No frame', 0, 'The chance a cut has no frame: the whole picture is the outside.'),
  ch('inside', 'Inside shows', 'as', [['as', 'As it is'], ['zoom', 'Zoomed in'], ['whole', 'The whole picture'], ['mirror', 'Mirrored'], ['flip', 'Upside down'], ['tile', 'Tiled'], ['away', 'From elsewhere'], ['mix', 'Mixed']]),
  sl('zoom', 'Zoom', 1.2, 8, 0.1, 2, (v) => v.toFixed(1) + '×', '', (v) => v.inside === 'zoom' || v.inside === 'mix'), sl('tiles', 'Tiles across', 2, 8, 1, 3, count, '', (v) => v.inside === 'tile' || v.inside === 'mix'),
  ch('outside', 'Outside shows', 'as', [['as', 'As it is'], ['zoom', 'Zoomed in'], ['mirror', 'Mirrored'], ['flip', 'Upside down'], ['tile', 'Tiled'], ['away', 'From elsewhere'], ['mix', 'Mixed']]),
  sl('outzoom', 'Outside zoom', 1.2, 8, 0.1, 2, (v) => v.toFixed(1) + '×', '', (v) => v.outside === 'zoom' || v.outside === 'mix'), sl('outtiles', 'Outside tiles', 2, 8, 1, 3, count, '', (v) => v.outside === 'tile' || v.outside === 'mix'),
  ch('move', 'Moves', 'cut', [['cut', 'Jumps'], ['slide', 'Slides'], ['land', 'Lands'], ['fly', 'Flies in'], ['mix', 'Mixed']], 'How a new frame gets to its place. Slides: from where the last one was. Lands: drops in from bigger. Flies in: from off the picture.'),
  sl('movet', 'Move time', 0.05, 1.5, 0.01, 0.3, secs, '', (v) => v.move !== 'cut'), sl('moveover', 'Overshoot', 0, 1, 0.01, 0.3, offOr(pct), '', (v) => v.move !== 'cut'),
  sl('edge', 'Edge glow', 0, 3, 0.01, 0.45, offOr(times)), sl('edgew', 'Edge width', 0, 12, 0.1, 1.5, offOr(px), '', has('edge')),
  sl('box', 'Letterbox', 0, 0.12, 0.001, 0, offOr((v) => (v * 100).toFixed(1) + '%'), 'A black bar across the top.'),
  chance('shift', 'Shifted copy', 0.2, 'The chance the picture inside the frame is shifted against the outside.'),
  sub('Slices'),
  chance('split', 'Torn slices', 0.35, 'The chance a cut tears narrow slices out of the frame.'),
  sl('slices', 'Up to', 1, 8, 1, 5, count, '', has('split')),
  ch('slicemode', 'Slices show', 'mix', [['mix', 'Mixed'], ['through', 'The outside'], ['same', 'One crop, repeated'], ['elsewhere', 'Crops from elsewhere']], '', has('split')),
  seg('slicedir', 'Slices run', 'up', [['up', 'Upright'], ['flat', 'Lying flat'], ['mix', 'Mixed']], '', has('split')),
  sl('slicew', 'Slice width', 0.003, 0.2, 0.001, 0.047, (v) => (v * 100).toFixed(1) + '%', '', has('split')), sl('slicevar', 'Width variety', 0, 1, 0.01, 0.75, (v) => (v < 0.005 ? 'All the same' : pct(v)), '', has('split')),
  seg('sliceonly', 'The frame', 'stays', [['stays', 'Stays'], ['only', 'Only the slices']], 'Only the slices: when a cut tears slices, the frame itself disappears.', has('split')),
  sub('Bars'),
  chance('stretch', 'Bars', 0.65, 'The chance a cut lays bars over part of the picture: one row of it stretched to its full height.'),
  ch('bandwhere', 'Where', 'mix', [['mix', 'Mixed'], ['outside', 'Outside the frame'], ['abovebelow', 'Above and below it'], ['all', 'Everywhere']], '', has('stretch')),
  sl('bandw', 'Band width', 0.1, 1, 0.01, 0.55, pct, '', has('stretch')),
  sl('colmin', 'Thinnest bar', 1, 24, 0.5, 2, px), sl('colmax', 'Widest bar', 2, 120, 0.5, 12, px),
  sl('barbright', 'Bar brightness', 0.2, 3, 0.01, 1.3, times), sl('bartint', 'Blue tint', 0, 1, 0.01, 0, offOr(pct)),
  sl('flick', 'Flicker', 0, 1, 0.01, 0.5, offOr(pct), 'Each bar blinks on and off on its own.'), sl('flickrate', 'Flicker rate', 0.5, 30, 0.1, 9, (v) => v.toFixed(1) + ' /s', '', has('flick')),
  sl('strobe', 'Band strobe', 0, 1, 0.01, 0.3, offOr(pct), 'How often a whole band of bars blinks out together.', has('stretch')),
  sl('stroberate', 'Strobe rate', 0.5, 20, 0.1, 6, (v) => v.toFixed(1) + ' /s', 'With Safe flashing on, at most three a second.', (v) => v.stretch > 0 && v.strobe > 0),
  chance('hlines', 'Sideways lines', 0.2, 'The chance a cut adds a few rows stretched sideways beside the frame.'),
  sub('Warp and smear'),
  chance('warp', 'Warp', 0.4, 'The chance a cut bends the picture.'),
  ch('warpshape', 'Warp shape', 'mix', [['mix', 'Mixed'], ['rows', 'Rows pulled sideways'], ['pinch', 'Pinch and bulge'], ['wave', 'Wave']], '', has('warp')),
  sl('warpamt', 'Warp depth', 0, 1, 0.01, 0.7, pct, '', has('warp')), sl('warpwob', 'Warp wobble', 0, 1.5, 0.01, 0.6, offOr(times), '', has('warp')), sl('warpbend', 'Warp bend', 0, 1, 0.01, 0.5, offOr(pct), '', has('warp')),
  sl('warpin', 'Warp grows in', 0, 2, 0.01, 0, grow, '', has('warp')), sl('warpmove', 'Warp keeps moving', 0, 1, 0.01, 0, offOr(pct), '', has('warp')), where('warpwhere', 'Warp where', 'warp'),
  chance('smear', 'Smear', 0.3, 'The chance a cut blurs the picture along its lines, with a ghost copy beside it.'),
  sl('smearpx', 'Smear length', 2, 200, 1, 40, px0, '', has('smear')), sl('ghost', 'Ghost', 0, 1, 0.01, 0.6, offOr(pct), '', has('smear')), sl('ghostd', 'Ghost distance', 0, 320, 1, 50, px0, '', has('smear')),
  sl('smearin', 'Smear grows in', 0, 2, 0.01, 0, grow, '', has('smear')), sl('smearmove', 'Smear keeps moving', 0, 1, 0.01, 0, offOr(pct), '', has('smear')), where('smearwhere', 'Smear where', 'smear'),
  chance('csplit', 'Colour split', 0.35, 'The chance a cut pulls red and blue apart.'), sl('csplitpx', 'Split distance', 0, 80, 0.5, 10, px, '', has('csplit')), where('csplitwhere', 'Split where', 'csplit'),
  chance('hsl', 'Sideways strips', 0.3, 'The chance a cut pushes strips of rows left and right.'),
  sl('hslh', 'Strip height', 2, 120, 1, 22, px0, '', has('hsl')), sl('hslpx', 'Strip shift', 0, 600, 1, 110, px0, '', has('hsl')), where('hslwhere', 'Strips where', 'hsl'),
  sub('Rainbow'),
  chance('rb', 'Rainbow', 0.45, 'The chance a cut turns its glitched parts to spectrum.'), sl('rbamt', 'Strength', 0, 1, 0.01, 0.8, pct, '', has('rb')),
  seg('rbon', 'Rainbow on', 'glitched', [['glitched', 'Torn parts'], ['inside', 'Inside the frame too']], '', has('rb')), where('rbwhere', 'Rainbow where', 'rb'),
  sl('rbdark', 'Into the darks', 0, 1, 0.01, 0.6, pct, '', has('rb')), sl('rbbands', 'Bands', 0.5, 12, 0.1, 3, (v) => v.toFixed(1), '', has('rb')), sl('rbdither', 'Dither', 0, 1, 0.01, 0.5, offOr(pct), '', has('rb')),
  sl('rbspeed', 'Rainbow drift', -5, 5, 0.05, 1, (v) => v.toFixed(2), '', has('rb')), sl('rbin', 'Rainbow grows in', 0, 2, 0.01, 0, grow, '', has('rb')),
  sub('Texture'),
  sl('stip', 'Stipple', 0, 1, 0.01, 0.35, offOr(pct), 'Breaks the picture into specks, like a point scan.'), where('stipwhere', 'Stipple where', 'stip'),
  chance('blocks', 'Blocks', 0.15, 'The chance a cut breaks parts of the picture into stuck blocks, like a damaged stream.'), where('blockswhere', 'Blocks where', 'blocks'),
  sl('grain', 'Grain', 0, 1, 0.01, 0.15, offOr(pct)), where('grainwhere', 'Grain where', 'grain'),
];

const BREAK = ['warpamt', 'warpwob', 'warpbend', 'smearpx', 'ghostd', 'csplitpx', 'hslpx', 'rbamt', 'jit', 'edge', 'slices', 'stip', 'grain', 'bandw', 'colmax'];
const CAP = { warpamt: 1.5, warpwob: 2, warpbend: 1.5, rbamt: 1.5, jit: 2, slices: 8, stip: 1.5, grain: 2, bandw: 1 };
const pickW = (r, ws) => { let s = 0; ws.forEach((w) => { s += Math.max(0, w[1]); }); if (s <= 0) return ws[0][0]; let q = r * s; for (const w of ws) { q -= Math.max(0, w[1]); if (q <= 0) return w[0]; } return ws[ws.length - 1][0]; };
const even = (r, n) => Math.min(n - 1, Math.floor(r * n));
const lit = (m) => m === 2 || m === 5;                       // looks that light a field: negative, white
const SHAPE = ['rect', 'circle', 'pillx', 'pilly', 'cross'], INS = ['as', 'zoom', 'whole', 'mirror', 'flip', 'tile', 'away'], OUTS = ['as', 'zoom', 'mirror', 'flip', 'tile', 'away'];
const oneOf = (r, v, list) => (v === 'mix' ? even(r, list.length) : Math.max(0, list.indexOf(v)));

/* a cut from its number: W, H the picture in pixels at 1080 high; turn counts cuts, for "taking turns"; flash: may it light a big field */
function make(P, id, turn, flash, W, H) {
  const part = (n) => rng(id * 64 + n + (P.seed || 0) * 7919), c = { id }, j = P.jit;
  let R = part(1);
  const LOOK = [[0, P.wsrc], [1, P.wcrush], [2, P.wneg], [3, P.wblue], [4, P.wblack], [5, P.wwhite], [6, P.wheld], [7, P.wbars]];
  const r0 = R(), r1 = R(), r2 = R(), r3 = R(), r4 = R();
  if (r0 < P.outline) { c.in = 4; c.out = 4; c.edge = 1.5; }          // everything black but the frame's own edge
  else { c.in = pickW(r1, LOOK); c.out = pickW(r2, LOOK); if (c.in === c.out && c.in !== 4) c.out = pickW(r3, LOOK); c.edge = 0.35 + 0.65 * r4; }
  R = part(2);
  c.cx = P.x / 100 + (R() - 0.5) * 0.3 * j; c.cy = 1 - P.y / 100 + (R() - 0.5) * 0.08 * j;
  const jx = 1 + (R() - 0.5) * 0.3 * j, jy = 1 + (R() - 0.5) * 0.12 * j;
  c.shape = oneOf(R(), P.shape, SHAPE);
  { const n = Math.round(P.barsn), tot = n * P.barw + (n - 1) * P.bargap; let a = P.rw, b = P.rh; c.gap = P.bargap / Math.max(1, P.barw); c.arm = 0.34;
    if (c.shape === 0 && n > 1) { if (P.barsdir === 'flat') b = tot; else a = tot; }
    else if (c.shape === 1) a = b = P.cd; else if (c.shape === 2) { a = P.pl; b = P.pt; } else if (c.shape === 3) { a = P.pt; b = P.pl; }
    else if (c.shape === 4) { a = b = P.xs; c.arm = Math.min(1, P.xa / Math.max(1, P.xs)); }
    c.hw = a / W / 2 * jx; c.hh = b / H / 2 * jy; }
  c.turn = (P.turn + (R() - 0.5) * 90 * P.turnrnd) * Math.PI / 180;
  c.inside = oneOf(R(), P.inside, INS); c.away = [(R() - 0.5) * 0.7, (R() - 0.5) * 0.5];
  c.outside = oneOf(R(), P.outside, OUTS); c.oaway = [(R() - 0.5) * 0.7, (R() - 0.5) * 0.5];
  c.noframe = R() < P.noframe; if (c.noframe) { c.hw = 0; c.hh = 0; c.edge = 0; }
  c.mv = P.move === 'mix' ? 1 + even(R(), 3) : { cut: 0, slide: 1, land: 2, fly: 3 }[P.move] || 0; c.side = even(R(), 4);
  // Safe flashing: a bright field turns black (or crushed, inside)
  if (!flash) { if (lit(c.out)) c.out = 4; if (lit(c.in)) c.in = 1; }
  R = part(3);
  c.where = 0; c.b0 = [2, 2]; c.b1 = [2, 2];
  if (R() < P.stretch) {
    c.where = P.bandwhere === 'mix' ? pickW(R(), [[1, 0.4], [3, 0.4], [2, 0.2]]) : { outside: 1, abovebelow: 3, all: 2 }[P.bandwhere] || 1;
    const bw = Math.min(1, (0.2 + 0.8 * R()) * P.bandw);
    if (R() < 0.45) { const a = Math.max(0, c.cx - c.hw * (0.1 + 0.8 * R())); c.b0 = [a, Math.min(1.01, a + bw * 1.4)]; } else { const a = R() * (1 - bw); c.b0 = [a, a + bw]; }   // often from inside the frame out to its side
    if (R() < 0.35) { const w = bw * (0.15 + 0.4 * R()), a = R() * (1 - w); c.b1 = [a, a + w]; }
  }
  R = part(4); c.row = 0.2 + 0.6 * R(); c.lines = [0, 0, 0, 0];
  if (R() < P.hlines) { const y = 0.08 + 0.35 * R(); c.lines = [0.7 + 0.6 * R(), y, y + 0.15 + 0.25 * R(), 0.25 + 0.45 * R()]; }
  R = part(5); c.slices = [];
  if (R() < P.split && !c.noframe) {
    const n = Math.min(8, 1 + Math.floor(R() * Math.max(1, P.slices))), m = P.slicemode === 'mix' ? pickW(R(), [[0, 0.4], [1, 0.35], [2, 0.25]]) : { through: 0, same: 1, elsewhere: 2 }[P.slicemode] || 0;
    const wide = (r) => Math.max(0.002, P.slicew) * (1 + (r - 0.5) * 2 * P.slicevar), same = wide(R()), crop = R() * (1 - same);
    for (let i = 0; i < n; i++) {
      const w = m === 1 ? same : wide(R()), r = R(), flat = P.slicedir === 'flat' || (P.slicedir === 'mix' && R() < 0.5), q = R();
      if (!flat) { const a = c.cx - c.hw + r * Math.max(0, 2 * c.hw - w); c.slices.push([a, a + w, m, m === 1 ? crop : (q - 0.5) * 0.5]); }
      else { const wf = Math.min(w * W / H, 2 * c.hh), a = c.cy - c.hh + r * Math.max(0, 2 * c.hh - wf); c.slices.push([a, a + wf, m + 4, m === 1 ? Math.min(crop, 1 - wf) : (q - 0.5) * 0.5]); }
    }
  }
  R = part(6); c.shift = R() < P.shift ? [(R() - 0.5) * 0.14, (R() - 0.5) * 0.05] : [0, 0]; c.blocks = R() < P.blocks ? 0.3 + 0.6 * R() : 0;
  R = part(7);
  c.wmode = P.warpshape === 'mix' ? even(R(), 3) : { rows: 0, pinch: 1, wave: 2 }[P.warpshape] || 0;
  c.warp = R() < P.warp ? [P.warpamt * (0.5 + 0.5 * R()), 0.3 + 0.45 * R(), 0.3 + 0.4 * R(), P.warpwob, (R() - 0.5) * 2 * P.warpbend, R() < 0.5 ? 1 : -1] : [0, 0.5, 0.5, 0, 0, 1];
  R = part(8); c.smear = R() < P.smear ? [P.smearpx * (0.4 + 0.6 * R()), P.ghost, P.ghostd * (0.5 + R())] : [0, 0, 0];
  c.csplit = R() < P.csplit ? P.csplitpx * (0.4 + 0.6 * R()) : 0;
  R = part(9); c.hsl = R() < P.hsl ? [0.15 + 0.45 * R(), P.hslh * (0.5 + R()), P.hslpx * (0.4 + 0.6 * R())] : [0, 8, 0];
  c.rb = R() < P.rb ? P.rbamt : 0; c.sd = R() * 97;
  R = part(10);
  const at = (k) => { const w = P[k], r = R(); return w === 'inside' ? 1 : w === 'outside' ? 2 : w === 'swap' ? 2 - (turn % 2) : w === 'alt' ? (r < 0.5 ? 1 : 2) : 0; };
  c.wh = ['hslwhere', 'warpwhere', 'blockswhere', 'stipwhere', 'grainwhere', 'smearwhere', 'rbwhere'].reduce((n, k, i) => n + at(k) * Math.pow(3, i), 0);
  c.cs = [[1, 1], [1, 0], [0, 1]][at('csplitwhere')];
  return c;
}
const ease = (k, over) => { if (over <= 0) return 1 - Math.pow(1 - k, 3); const s = over * 2.5, q = k - 1; return 1 + (s + 1) * q * q * q + s * q * q; };
/* the frame on its way to its place: from the last cut's (Slides), from bigger (Lands) or from off the picture (Flies in) */
function frameAt(c, prev, age, P) {
  const to = [c.cx, c.cy, c.hw, c.hh, c.turn], k = age / Math.max(0.02, P.movet);
  if (!c.mv || c.noframe || k >= 1) return to;
  const e = ease(Math.max(0, k), P.moveover), s = c.side;
  const f = c.mv === 1 ? (prev && prev.hw > 0 ? [prev.cx, prev.cy, prev.hw, prev.hh, prev.turn] : [c.cx, c.cy, 0, 0, c.turn])
    : c.mv === 2 ? [c.cx, c.cy, c.hw * 1.9, c.hh * 1.9, c.turn + 0.35]
      : [s === 0 ? -c.hw - 0.02 : s === 1 ? 1 + c.hw + 0.02 : c.cx, s === 2 ? -c.hh - 0.02 : s === 3 ? 1 + c.hh + 0.02 : c.cy, c.hw, c.hh, c.turn];
  return to.map((v, i) => f[i] + (v - f[i]) * e);
}
/* which bars of the frame are off this step, one bit each */
function blink(P, c, beats) {
  const n = c.shape === 0 ? Math.round(P.barsn) : 1, amt = P.barblink; if (n < 2 || !(amt > 0)) return 0;
  const st = Math.floor(beats / Math.max(0.0625, +P.barblinkr) + 1e-4); let m = 0;
  for (let i = 0; i < n; i++) {
    const off = P.barblinkway === 'chase' ? (((i - st) % n) + n) % n >= Math.max(1, Math.round((1 - amt) * n)) : P.barblinkway === 'alt' ? (((i + st) % 2) + 2) % 2 === 1 : hash(c.id, i, st) < amt;
    if (off) m += 1 << i;
  }
  return m === (1 << n) - 1 ? m - (1 << (((st % n) + n) % n)) : m;   // never all of them off
}

export default {
  kind: 'glitch', name: 'Glitch cut', marks: true, group: 'Glitch', timed: true, cuts: true, rows,
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'glitch'), next = cutter(), U = new Float32Array(33 * 4);
    let held = null, heldAt = null;
    return {
      render(src, dst, f, v) {
        const cut = next(f, v);
        if (!cut || !(v.show > 0)) { heldAt = null; host.engine.blit(src, dst); return; }
        let P = v;
        const brk = v.break * cut.lv;
        if (brk !== 1) { P = Object.assign({}, v); BREAK.forEach((k) => { const x = v[k] * brk; P[k] = CAP[k] ? Math.min(Math.max(CAP[k], v[k]), x) : x; }); }
        const W = src.w / f.unit, H = src.h / f.unit, safe = v.safe === 'on';
        // the first cut of each half second may light a field
        const half = (t) => Math.floor(t * 2 + 1e-3), flash = !safe || !cut.prev || half(cut.start) !== half(cut.prev.start);
        const c = make(P, cut.id, cut.turn, flash, W, H), prev = c.mv === 1 && cut.prev ? make(P, cut.prev.id, 0, true, W, H) : null, FR = frameAt(c, prev, cut.age, P);
        const heldLook = c.in === 6 || c.out === 6;
        if (heldLook && (heldAt !== cut.id || f.jumped || !held || held.w !== src.w || held.h !== src.h)) {
          if (!held) held = target(gl, src.w, src.h, { float: true }); held.resize(src.w, src.h);
          host.engine.blit(src, held); heldAt = cut.id;
        }
        const a = cut.age, ph = c.sd * 6.2832, wm = v.warpmove, sm = v.smearmove, t = f.t % 1000;
        const g = (T) => { if (!(T > 0)) return 1; const q = Math.min(1, a / T); return 1 - Math.pow(1 - q, 3); }, gw = g(v.warpin), gs = g(v.smearin);
        const C = hexRGB(v.deep), D = hexRGB(v.blue), I = hexRGB(v.ice), E = hexRGB(v.edgecol), nb = c.shape === 0 ? Math.round(v.barsn) : 1;
        U.fill(0);
        U.set([FR[0], FR[1], FR[2], FR[3], c.in, c.out, v.edgew < 0.05 ? 0 : P.edge * c.edge, Math.max(0.5, v.edgew), v.show, P.stip, c.blocks, P.grain,
          c.b0[0], c.b0[1], c.row, c.where, Math.max(1, v.colmin), Math.max(v.colmin + 1, P.colmax), c.sd, v.barbright, ...c.lines, W, H, v.box * H, 0,
          c.shift[0], c.shift[1], c.slices.length, 0, ...C, v.crush, ...D, v.neg, ...I, t, c.b1[0], c.b1[1], v.bartint, 0, ...E, 1,
          v.flick, v.flickrate, v.strobe, safe ? Math.min(v.stroberate, 3) : v.stroberate,
          c.warp[0] * gw * (1 + 0.35 * wm * Math.sin(a * 5.1 + ph)), c.warp[1] + wm * 0.12 * Math.sin(a * 2.3 + ph), c.warp[2] + wm * 0.1 * Math.sin(a * 1.7 + ph * 1.7), c.warp[3], c.warp[4], c.warp[5],
          c.smear[0] * gs * (1 + 0.5 * sm * Math.sin(a * 6.3 + ph)), c.smear[1] * gs, c.smear[2] * gs * (1 + sm * a * 1.5), c.csplit,
          c.hsl[0], c.hsl[2], c.hsl[1], c.rb * g(v.rbin), v.rbbands, v.rbdither, v.rbspeed, v.rbdark, v.rbon === 'inside' ? 1 : 0, c.wmode]);
        const dX = FR[0] - c.cx, dY = FR[1] - c.cy;                    // torn slices travel with the frame
        c.slices.forEach((s, i) => { const d = s[2] >= 4 ? dY : dX; U.set([s[0] + d, s[1] + d, s[2], s[3]], (19 + i) * 4); });
        U.set([c.shape, FR[4], c.arm, v.sliceonly === 'only' ? 1 : 0, nb, c.gap, v.barsdir === 'flat' ? 1 : 0, c.cs[0], c.inside, v.zoom, ...(c.inside === 6 ? c.away : [0, 0]),
          c.cs[1], Math.round(v.tiles), c.wh, Math.round(v.outtiles), c.outside, v.outzoom, ...(c.outside === 5 ? c.oaway : [0, 0]),
          blink(v, c, f.beats), v.showhow === 'fade' ? 0 : Math.max(1, v.disspx), (c.sd * 1.37 + Math.floor(f.beats * 4 + 1e-3) * 0.611) % 97, 0], 27 * 4);
        draw(gl, prog, dst, { t0: { tex: src.tex }, t1: { tex: heldLook ? held.tex : src.tex }, uRes: [src.w, src.h], uUnit: f.unit, uInk: f.ink ? 1 : 0, Q: { v4: U } });
      },
      dispose() { if (held) held.dispose(); },
    };
  },
};
