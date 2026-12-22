/* ======================================================================== glitch.js
   The Glitch tab: Confluence Spectrogram's glitch (from Confluence Glitch), over any experiment.
   Appended to kit/confluence.js by `npm run kit`, after render.js. Edit this file, not kit/confluence.js.

   WHAT IS SPECTROGRAM'S, UNCHANGED
     The cut engine (Glitch), its shader (FS_GLITCH), its controls (Cuts, Build, Frame, Treatments,
     Stretch bars, Warp and smear, Rainbow, Texture, Colour), the Effects switches and Datamosh were
     copied from experiments/spectrogram/index.html by a script, with every control key given a gx_
     prefix (gx_glon, gx_dmgain…) so they never meet an experiment's own names. Not brought across:
     Mosaic & panels (tied to Spectrogram's tracking layer) and its sound-driven kicks.

   WHAT IS ADDED
     Pads (keys 1–8): tap for a burst of cuts lasting "A tap lasts", hold to keep cuts coming. Each pad
     features one look in the cuts it brings (Slices, Bars, Smear…); Cut is a plain cut; Datamosh moshes.
     The bar's Glitch button (G, or 0 where the page uses G) and Glitch cut / Datamosh / Glitch kick as
     trigger reactions ("Glitch kick" stands in for Spectrogram's kicks: Cuts come → On kicks).
     Glitch → On keeps it cutting all the time, as in Spectrogram.
     Takes: each cut is recorded with its seed (and each mosh), so a render shows exactly the cuts played.
     Grid (only on pages that ask with createPanel({ grid: true })): Spectrogram's Grid repeater, its own tab
     (keys gx_gr…), a Grid switch on the bar (B), and Grid in as a trigger reaction. Glitch kick also kicks it.
     Spectrogram's "Jumps with kicks" clocks aren't brought across (the grid runs on a steady clock here).

   HOW IT DRAWS
     A WebGL2 canvas over the experiment's own. Straight after each experiment frame (the frame callback
     that ticks the panel), while the glitch or a mosh is running: the finished picture is copied in,
     moshed if a mosh runs, cut into the grid if it is in, then drawn through FS_GLITCH with the held frame.
     Part of renders.
   ======================================================================================= */
(function () {
  'use strict';
  var C = window.Confluence;
  if (!C || C.__glitch || window.CFX_HOST) return;
  C.__glitch = true;
  if (C.clean) return;
  const W = window, D = document, RND = C.render || null;
  const reduceMotion = !!(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ------------------------------------------------ from Spectrogram: helpers */
  function hexRGB(h) { const n = parseInt(String(h).slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
  const pct = (v) => Math.round(v * 100) + '%';
  const sub = (text) => ({ type: 'sub', text });
  const sl = (k, label, min, max, step, value, format, tip, extra) => Object.assign({ k, label, min, max, step, value, format, tip }, extra);
  const ch = (k, label, value, options, tip) => ({ k, type: 'chips', label, value, options, tip });
  const f2 = (v) => v.toFixed(2), deg = (v) => Math.round(v) + '°', secs = (v) => v.toFixed(2) + ' s';
  const offOr = (f) => (v) => (Math.abs(v) < 0.0005 ? 'off' : f(v)), times = (v) => v.toFixed(2) + '×';

  /* ------------------------------------------------ from Spectrogram: the Effects switches (glitch ones) */
  const GFX = [
    ['edge', 'Frame edge', { gx_gledge: 0 }, ['gx_gledge', 'gx_gledgew']],
    ['crush', 'Crushed', { gx_glwcrush: 0 }, ['gx_glwcrush', 'gx_glcrush']],
    ['black', 'Black', { gx_glwblack: 0 }, ['gx_glwblack']],
    ['neg', 'Negative', { gx_glwneg: 0 }, ['gx_glwneg', 'gx_glneg']],
    ['blue', 'Blue', { gx_glwblue: 0 }, ['gx_glwblue']],
    ['white', 'White', { gx_glwwhite: 0 }, ['gx_glwwhite']],
    ['held', 'Held frame', { gx_glwheld: 0 }, ['gx_glwheld']],
    ['outline', 'Outline only', { gx_gloutline: 0 }, ['gx_gloutline']],
    ['slices', 'Torn slices', { gx_glsplit: 0 }, ['gx_glsplit', 'gx_glslices', 'gx_glslicemode', 'gx_glslicedir', 'gx_glslicew', 'gx_glslicevar', 'gx_glsliceonly']],
    ['shift', 'Shifted copy', { gx_glshift: 0 }, ['gx_glshift']],
    ['bars', 'Stretch bars', { gx_glstretch: 0, gx_glwbars: 0 }, ['gx_glstretch', 'gx_glwbars', 'gx_glbandwhere', 'gx_glbandw', 'gx_glcolmin', 'gx_glcolmax', 'gx_glbarbright', 'gx_glbartint', 'gx_glflick', 'gx_glflickrate', 'gx_glstrobe', 'gx_glstroberate']],
    ['lines', 'Sideways lines', { gx_glhlines: 0 }, ['gx_glhlines']],
    ['warp', 'Warp', { gx_glwarp: 0 }, ['gx_glwarp', 'gx_glwarpamt', 'gx_glwarpwob', 'gx_glwarpbend', 'gx_glwarpshape', 'gx_glwarpbuild', 'gx_glwarpwhere', 'gx_glwarpin', 'gx_glwarpmove']],
    ['smear', 'Smear & ghost', { gx_glsmear: 0 }, ['gx_glsmear', 'gx_glsmearpx', 'gx_glghost', 'gx_glghostd', 'gx_glsmearwhere', 'gx_glsmearin', 'gx_glsmearmove']],
    ['split', 'Colour split', { gx_glcsplit: 0 }, ['gx_glcsplit', 'gx_glcsplitpx', 'gx_glcsplitwhere']],
    ['strips', 'Sideways strips', { gx_glhsl: 0 }, ['gx_glhsl', 'gx_glhslh', 'gx_glhslpx', 'gx_glhslwhere']],
    ['rainbow', 'Rainbow', { gx_glrb: 0 }, ['gx_glrb', 'gx_glrbamt', 'gx_glrbbands', 'gx_glrbdither', 'gx_glrbspeed', 'gx_glrbbuild', 'gx_glrbdark', 'gx_glrbon', 'gx_glrbwhere', 'gx_glrbin']],
    ['blocks', 'Blocks', { gx_glblocks: 0 }, ['gx_glblocks', 'gx_glblockswhere']],
    ['stipple', 'Stipple', { gx_glstip: 0 }, ['gx_glstip', 'gx_glstipwhere']],
    ['grain', 'Grain', { gx_glgrain: 0 }, ['gx_glgrain', 'gx_glgrainwhere']],
    ['letterbox', 'Letterbox', { gx_glbox: 0 }, ['gx_glbox']],
    ['mosaic', 'Mosaic', { gx_mzmos: 0 }, ['gx_mzmos', 'gx_mzcover', 'gx_mzsub', 'gx_mzdepth', 'gx_mzsplit', 'gx_mzsubdir', 'gx_mzout', 'gx_mzlift', 'gx_mzwhere', 'gx_mzlook', 'gx_mzldraw', 'gx_mzlstag', 'gx_mzlafter', 'gx_mzlhold', 'gx_mzlout', 'gx_mzlw', 'gx_mzlop']],
    ['panels', 'Negative panels', { gx_mzpan: 0 }, ['gx_mzpan', 'gx_mzpn', 'gx_mzbias', 'gx_mzplen', 'gx_mzneg', 'gx_mzdim', 'gx_mzpanwhere', 'gx_mzmove', 'gx_mzmovet', 'gx_mzstagger', 'gx_mzmoveover', 'gx_mzdrift', 'gx_mzdriftvar', 'gx_mzdriftway']],
    ['pnet', 'Panel network', { gx_mznet: 0 }, ['gx_mznet', 'gx_mzlk', 'gx_mzoff']],
  ];
  const gfxKey = (id) => 'gx_fx_' + id;
  function gfxMask(P) {                                       // the panel's values with every switched-off effect at 0
    let Q = null;
    for (const [id, , zero] of GFX) if (P[gfxKey(id)] === 'off') { if (!Q) Q = Object.create(P); Object.assign(Q, zero); }
    return Q || P;
  }
  function gfxSetAll(api, fn) { GFX.forEach(([id], i) => api.set(gfxKey(id), fn(i) ? 'on' : 'off')); }
  const GFX_GROUP = { name: 'Effects', rows: [
    { type: 'note', text: 'Each effect can be switched off; its own settings are kept while it is off.', when: { gx_glon: 'on' } },
    { type: 'buttons', when: { gx_glon: 'on' }, buttons: [
      { label: 'All on', onClick: (p) => gfxSetAll(p, () => true) },
      { label: 'All off', onClick: (p) => gfxSetAll(p, () => false) },
      { label: 'Random', onClick: (p) => { let on; do { on = GFX.map(() => Math.random() < 0.5); } while (on.filter(Boolean).length < 3); gfxSetAll(p, (i) => on[i]); } }] },
    ...GFX.map(([id, label]) => ch(gfxKey(id), label, /^(mosaic|panels|pnet)$/.test(id) ? 'off' : 'on',   /* [gallery] these three came later: off, so older pages look as before */ [['on', 'On'], ['off', 'Off']])),
  ] };

  /* ------------------------------------------------ shaders */
  const VS_TRI = '#version 300 es\nvoid main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }';
  const FS_GLITCH = `#version 300 es
  precision highp float;
  uniform vec4 Q[33];
  uniform sampler2D t0, t1;
  uniform vec2 uRes;
  out vec4 o;
  vec3 S0(vec2 p){ return clamp(texture(t0,p).rgb,0.,1.); }
  vec3 S1(vec2 p){ return clamp(texture(t1,p).rgb,0.,1.); }
  float hh(vec2 p){ vec3 p3=fract(vec3(p.x,p.y,p.x)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
  float lum(vec3 c){ return dot(c,vec3(0.2126,0.7152,0.0722)); }
  vec3 hsv(float h){ return clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.); }
  vec2 gPx;
  float W(){ return Q[6].x; } float H(){ return Q[6].y; } float seed(){ return Q[4].z; } float now(){ return Q[10].w; }
  float gCs=1.;   // [gallery] the colour split here: Q[28].w inside the frame, Q[30].x outside
  float sdB(vec2 p, vec2 b){ vec2 q=abs(p)-b; return length(max(q,vec2(0.)))+min(max(q.x,q.y),0.); }
  // [gallery] the frame's shape, as a distance in pixels (< 0 inside). Q[27]: shape (0 rectangle, 1 circle, 2 pill across, 3 pill upright, 4 cross), turn, cross arm width, only the slices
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
  // [gallery] what the inside shows. Q[29]: mode (0 as it is, 1 zoomed, 2 whole picture, 3 mirrored, 4 upside down, 5 tiled, 6 from elsewhere), zoom, offset; Q[30].y tiles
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
  bool gIn=false;   // [gallery] this pixel is inside the frame's shape
  float whr(int k){ const float P3[8]=float[8](1.,3.,9.,27.,81.,243.,729.,2187.); float d=mod(floor(Q[30].z/P3[k]+0.001),3.); return d<0.5?1.:(((d<1.5)==gIn)?1.:0.); }
  // [gallery] what the outside shows. Q[31]: mode (0 as it is, 1 zoomed, 2 mirrored, 3 upside down, 4 tiled, 5 from elsewhere), zoom, offset; Q[30].w tiles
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
    float l=lum(c); float n=hh(gPx+vec2(seed()*17.,0.)); float d=step(n,pow(l,0.85)*1.15);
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
    gPx=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);          // pixels from the top, as in the original
    vec2 uv=iuv; vec3 orig=S0(uv);
    gIn=frameSd(iuv,Q[0].xy,Q[0].zw)<0.;                // [gallery] for each effect's Where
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
    float fsd=frameSd(iuv,ctr,hs);                       // [gallery] the frame's shape
    bool inside=fsd<0.;
    vec2 uvI=inUV(uv,ctr,hs)-Q[7].xy;
    int n=int(Q[7].z);
    bool only=Q[27].w>0.5&&n>0, hit=false;              // [gallery] only the slices: the frame itself is gone
    if(inside){
      for(int i=0;i<8;i++){
        if(i>=n) break;
        vec4 s=Q[19+i];
        bool fl=s.z>3.5; float m=fl?s.z-4.:s.z, q=fl?iuv.y:iuv.x;   // [gallery] flat slices run across, spread up and down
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
    vec3 c=inside?look(Q[1].x,uvI):look(Q[1].y,outUV(uv,ctr));   // [gallery] Outside shows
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
      float sd=fsd;                                        // [gallery] the edge follows the shape
      c+=Q[12].rgb*(exp(-abs(sd)/max(Q[1].w,0.5))*0.9+exp(-abs(sd)/(Q[1].w*6.))*0.07)*Q[1].z;
    }
    if(Q[2].w>0.001) c+=(hh(gPx+fract(now()*7.3)*311.)-0.5)*Q[2].w*0.25*whr(4);
    c=mix(c,vec3(1.),Q[6].w);
    if(gPx.y<Q[6].z) c=vec3(0.);
    float shw=Q[2].x; if(Q[32].y>0.5&&shw<0.999){ vec2 bc=floor(gl_FragCoord.xy/Q[32].y); shw=step(hh(bc+vec2(Q[32].z*7.13,Q[32].z*3.17)),shw); }   // [gallery] Show: whole blocks of glitch, not a fade
      o=vec4(mix(orig,clamp(c,0.,1.),shw),1.);
  }`;
  // Datamosh (as Spectrogram's; the flow is stored as 0..1 here, where Spectrogram keeps signed floats)
  const HB = 'float hb(vec2 p){ vec3 p3=fract(vec3(p.x,p.y,p.x)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }\n';
  const FS_LUMB = '#version 300 es\nprecision highp float;\nuniform sampler2D uSrc; uniform vec2 uSrcRes; uniform float uB; out vec4 o;\n' +
    'void main(){ vec2 base=floor(gl_FragCoord.xy)*uB; float s=0.;\n' +
    '  for(int j=0;j<4;j++) for(int i=0;i<4;i++){ vec2 p=base+(vec2(i,j)+0.5)*uB*0.25; s+=dot(texture(uSrc,p/uSrcRes).rgb,vec3(0.299,0.587,0.114)); }\n' +
    '  o=vec4(s/16.,0.,0.,1.); }';
  const FS_FLOW = '#version 300 es\nprecision highp float;\nuniform sampler2D uCurL, uPrevL; out vec4 o;\n' +
    'float L(sampler2D t, ivec2 q){ ivec2 s=textureSize(t,0); return texelFetch(t,clamp(q,ivec2(0),s-1),0).r; }\n' +
    'void main(){ ivec2 q=ivec2(gl_FragCoord.xy); float c[9]; int n=0;\n' +
    '  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ c[n]=L(uCurL,q+ivec2(i,j)); n++; }\n' +
    '  float best=1e9; vec2 bd=vec2(0.); float s0=0.;\n' +
    '  for(int dy=-3;dy<=3;dy++) for(int dx=-3;dx<=3;dx++){ float s=0.; n=0;\n' +
    '    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ s+=abs(c[n]-L(uPrevL,q+ivec2(i+dx,j+dy))); n++; }\n' +
    '    if(dx==0&&dy==0) s0=s; s+=0.012*length(vec2(dx,dy)); if(s<best){ best=s; bd=vec2(dx,dy); } }\n' +
    '  if(s0-best<0.01) bd=vec2(0.);\n' +
    '  o=vec4((bd+4.)/8.,0.,1.); }';
  const FS_MOSH = '#version 300 es\nprecision highp float;\nuniform sampler2D uCur, uPrev, uMosh, uFlow; uniform vec2 uRes;\n' +
    'uniform vec4 uP; uniform vec4 uQ; out vec4 o;\n' + HB +
    'vec2 F(ivec2 q){ ivec2 fs=textureSize(uFlow,0); return texelFetch(uFlow,clamp(q,ivec2(0),fs-1),0).xy*8.-4.; }\n' +
    'void main(){ vec2 px=gl_FragCoord.xy, blk=floor(px/uP.w); vec2 d=vec2(0.); float ws=0.;\n' +
    '  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ float w=(i==0&&j==0)?3.:1.; d+=F(ivec2(blk)+ivec2(i,j))*w; ws+=w; }\n' +
    '  d=floor(d/ws+0.5)*uP.w;\n' +
    '  if(hb(blk+uQ.z)<uQ.y) d=vec2(0.);\n' +
    '  vec3 m=texture(uMosh,(px+d*uP.x)/uRes).rgb; vec3 cur=texture(uCur,px/uRes).rgb;\n' +
    '  m+=(cur-texture(uPrev,(px+d)/uRes).rgb)*uP.y;\n' +
    '  if(hb(blk*1.37+uQ.x)<uP.z) m=cur;\n' +
    '  o=vec4(clamp(m,0.,1.),1.); }';
  const FS_MIXT = '#version 300 es\nprecision highp float;\nuniform sampler2D uA, uB; uniform vec2 uRes; uniform float uK; out vec4 o;\n' +
    'void main(){ vec2 uv=gl_FragCoord.xy/uRes; o=vec4(mix(texture(uA,uv).rgb,texture(uB,uv).rgb,uK),1.); }';
  const FS_GRID = `#version 300 es
  precision highp float;
  uniform sampler2D t0; uniform vec2 uRes;
  uniform vec4 G0;   // cells across, cells down, shift x, shift y
  uniform vec4 G1;   // squeeze, compression y, rotation (rad), random motion
  uniform vec4 G2;   // clock, seed, stagger, mix
  uniform vec4 G3;   // outside (0 black, 1 white, 2 wrap, 3 mirror, 4 original), turn mode (0 all, 1 checker, 2 random), flip (0 none, 1 alternate, 2 random), empty cells
  uniform vec4 G4;   // repeat (pull to centre), random shift, random scale, cell gap px
  uniform vec4 G5;   // wave: direction, waves across, clock, shape
  uniform vec4 G6;   // wave: shift, turn (rad), squeeze, size
  uniform vec4 G8;   // uneven sizes: row growth (top to bottom), column growth (left to right), row swell, column swell
  uniform vec4 G10;  // [gallery] squeeze spread (0 even, 1 from the middle out)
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
  vec3 bg(vec2 uv, vec3 orig){
    if(G3.x<0.5) return vec3(0.);
    if(G3.x<1.5) return vec3(1.);
    if(G3.x<2.5) return texture(t0,fract(uv)).rgb;
    if(G3.x<3.5){ vec2 m=abs(mod(uv,2.)-1.); return texture(t0,1.-m).rgb; }
    return orig;
  }
  void main(){
    vec2 px=gl_FragCoord.xy/uRes, n=G0.xy;
    vec3 orig=texture(t0,px).rgb;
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
    if(G4.w>0.){ vec2 e=(0.5-abs(f))*cellPx; if(min(e.x,e.y)<G4.w*0.5){ o=vec4(mix(orig,bg(vec2(-9.),orig),G2.w),1.); return; } }
    if(h4<G3.w){ o=vec4(mix(orig,bg(vec2(-9.),orig),G2.w),1.); return; }   // an empty cell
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
    float tt=G2.x;
    centre+=vec2(sin(tt*(0.6+h1)+h2*6.283)+0.5*sin(tt*(1.7+h3)*1.3+h1*9.),
                 cos(tt*(0.5+h2)+h3*6.283)+0.5*cos(tt*(1.3+h1)*1.1+h2*7.))*G1.w*0.12;
    // inside the cell: squeeze, compress, flip, turn (in pixels, so turns stay square)
    vec2 l=f*cellPx;
    l.y=-l.y;
    float sc=exp2(-G4.z*(h3-0.5)*2.);
    float sqk=mix(1.,2.*clamp(abs(ct.x-0.5)*2.,0.,1.),G10.x);   // [gallery] the squeeze grows from the middle to the sides
    l*=vec2(exp2((G1.x*sqk+wv*G6.z)*2.), exp2(G1.y*2.))*sc*exp2(-wv*G6.w);
    float fl=G3.z<0.5?1.:(G3.z<1.5?(mod(cell.x+cell.y,2.)>0.5?-1.:1.):(h2<0.5?-1.:1.));
    l.x*=fl;
    float a=wv*G6.y+G1.z*(G3.y<0.5?1.:(G3.y<1.5?(mod(cell.x+cell.y,2.)>0.5?-1.:1.):(h1*2.-1.)));
    float ca=cos(a), sa=sin(a); l=vec2(ca*l.x-sa*l.y, sa*l.x+ca*l.y);
    vec2 uv=centre+l/uRes;
    vec3 c=(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)?bg(uv,orig):texture(t0,uv).rgb;
    o=vec4(mix(orig,c,G2.w),1.);
  }`;
  // [gallery] Slices: the Grid's second style. A few rows of uneven height, each cut into vertical slices of its own,
  // fine at the sides and wide in the middle. Each slice shows a crisp piece of the picture, nudged and squeezed
  // (more toward the sides), so the picture stutters and repeats. Smear, blur, see-through and lines are extras.
  const FS_SLICES = '#version 300 es\nprecision highp float;\nuniform sampler2D t0; uniform vec2 uRes;\n' +
    'uniform vec4 S0;   // slices across, width variety, seed, share affected\n' +
    'uniform vec4 S1;   // rows, row variety, finer at the sides, drift\n' +
    'uniform vec4 S2;   // shift sideways, shift up/down, squeeze, squeeze spread\n' +
    'uniform vec4 S3;   // smear, smear way (0 sideways, 1 up/down, 2 mixed), blur, lines\n' +
    'uniform vec4 S4;   // opacity, soft edges, blocks, clock\n' +
    'uniform vec4 S5;   // mix, unfold, in and out (0 unfold, 1 grow, 2 whole), envelope\n' +
    'uniform vec4 S6;   // slide (how far it has run), slide way (0 each its own, 1 rows take turns, 2 all together), travel (how far the cuts have run, picture widths)\nout vec4 o;\n' + HB +
    'vec2 mir(vec2 q){ return 1.-abs(1.-mod(q,2.)); }\n' +
    'vec3 tx(vec2 t){ vec2 q=mir(t); return texture(t0,vec2(q.x,1.-q.y)).rgb; }\n' +       // t: 0..1 from the top left
    'float edg(float i, float n, float j, float sd){ return i+((i>0.5&&i<n-0.5)?(hb(vec2(i,sd))-0.5)*j:0.); }\n' +
    // which uneven cell of n a coordinate x (0..n) falls in: index, low and high edges
    'vec3 locate(float x, float n, float j, float sd){ float i=clamp(floor(x),0.,n-1.); float a=edg(i,n,j,sd), b=edg(i+1.,n,j,sd);\n' +
    '  if(x<a&&i>0.){ b=a; i-=1.; a=edg(i,n,j,sd); } else if(x>b&&i<n-1.){ a=b; i+=1.; b=edg(i+1.,n,j,sd); } return vec3(i,a,b); }\n' +
    'float wp(float t, float p){ float s=t*2.-1.; return 0.5+0.5*sign(s)*pow(abs(s),p); }\n' +           // wide in the middle, fine at the sides
    'float iwp(float v, float p){ float s=v*2.-1.; return 0.5+0.5*sign(s)*pow(abs(s),1./p); }\n' +
    'vec4 piece(vec2 t, vec2 id, vec2 lo, vec2 hi){\n' +
    '  float h1=hb(id+S0.z), h2=hb(id*1.7+S0.z+3.1), h3=hb(id*2.3+S0.z+7.7), h4=hb(id*3.1+S0.z+11.3);\n' +
    '  vec2 sz=hi-lo, c=(lo+hi)*0.5, f=(t-lo)/sz;\n' +
    // [gallery] in and out, slice by slice. Unfold: each slice grows out of the clean picture at its own moment. Grow: from the middle outward
    '  float u=1.; if(S5.z<0.5) u=smoothstep(0.,1.,clamp(S5.w*1.7-hb(id+S0.z+31.)*0.7,0.,1.));\n' +
    '  else if(S5.z<1.5){ float d=max(abs(c.x*2.-1.),abs(c.y*2.-1.)*0.6); u=smoothstep(d,d+0.2,S5.w*1.25); }\n' +
    '  if(u<0.001) return vec4(0.);\n' +
    '  float side=abs(c.x*2.-1.);\n' +
    '  bool sw=S3.y<0.5||(S3.y>1.5&&h3<0.6);\n' +
    // smear: a pixel stretch. One line of the slice is held and repeated to the slice's edge (hard streaks), the rest stays sharp
    '  vec2 ts=t; float sm=S3.x*u;\n' +
    '  if(sm>0.001&&hb(id+S0.z+21.)<0.25+0.75*sm){\n' +
    '    float l0=sw?lo.x:lo.y, l1=sw?hi.x:hi.y, tt=sw?t.x:t.y;\n' +
    '    float len=(l1-l0)*min(1.,sm*(0.35+0.9*hb(id+S0.z+23.)));\n' +
    '    bool fwd=hb(id+S0.z+25.)<0.5;\n' +
    '    float s0=fwd?l1-len:l0+len;\n' +
    '    if(fwd?tt>s0:tt<s0){ s0=(floor(s0*(sw?uRes.x:uRes.y))+0.5)/(sw?uRes.x:uRes.y); if(sw) ts.x=s0; else ts.y=s0; }\n' +
    '  }\n' +
    '  float z=exp2(S2.z*2.*u*mix(1.,2.*side,S2.w)*(0.7+0.6*h3));      // squeeze: the slice holds more (or less) of the picture\n' +
    '  vec2 q=vec2(c.x+(ts.x-c.x)*z, ts.y);\n' +
    '  q+=vec2((h1-0.5)*2.*S2.x, (h2-0.5)*2.*S2.y)*u;\n' +
    '  q+=vec2(S2.x, S2.y*0.5)*S1.w*u*sin(S4.w*(0.4+h3)+h4*6.283);\n' +
    '  float sv=S6.y<0.5?(hb(id+S0.z+41.)-0.5)*2.:S6.y<1.5?(mod(id.y,2.)<0.5?1.:-1.)*(0.7+0.3*h4):1.;\n' +   // slide: the piece runs sideways through the picture
    '  q.x+=S6.x*sv*u;\n' +
    '  vec3 col;\n' +
    '  if(S3.z>0.001){ vec2 bl=(sw?vec2(0.,sz.y):vec2(sz.x,0.))*S3.z*u*0.15; col=vec3(0.); for(int i=0;i<7;i++) col+=tx(q+bl*(float(i)/6.-0.5)); col/=7.; }\n' +
    '  else col=tx(q);\n' +
    '  vec2 e=min(f,1.-f)*sz*uRes; float soft=S4.y*min(sz.x*uRes.x,sz.y*uRes.y)*0.5;\n' +
    '  float al=S4.x*mix(1.,mix(0.55,1.,h2),step(S4.x,0.999))*(soft>0.5?smoothstep(0.,soft,min(e.x,e.y)):1.);\n' +
    '  return vec4(col,al);\n' +
    '}\n' +
    'void main(){\n' +
    '  vec2 px=gl_FragCoord.xy/uRes, t=vec2(px.x,1.-px.y); vec3 orig=texture(t0,px).rgb, col=orig;\n' +
    '  float R=max(S1.x,1.); vec3 rw=locate(t.y*R,R,S1.y*0.45,S0.z+17.);   // the row\n' +
    '  float r=rw.x, y0=rw.y/R, y1=rw.z/R;\n' +
    '  float n=max(S0.x,1.), P=1.+2.5*S1.z, ph=(hb(vec2(r,5.)+S0.z)-0.5)*0.9*step(1.5,R);\n' +
    '  float gx=wp(t.x,P)*n+ph;\n' +
    // [gallery] Travel: the cut lines run sideways, each row its own speed and way, round and round (the picture stays put)
    '  float tv=S6.z*n*(hb(vec2(r,61.)+S0.z)-0.5)*2.; float gw=mod(gx-tv,n+1.), gd=gx-gw;\n' +
    '  vec3 sl=locate(gw,n+1.,S0.y*0.45,S0.z+r*13.);\n' +   // each row its own slices
    '  float c=sl.x, a=sl.y+gd, b=sl.z+gd;\n' +
    '  float k=1.; if(hb(vec2(c,r)+S0.z+2.)<S0.y*0.5) k=2.+floor(hb(vec2(c,r)+S0.z+3.)*3.);   // some slices split into slivers\n' +
    '  float sub=clamp(floor((gx-a)/(b-a)*k),0.,k-1.); float a2=a+(b-a)*sub/k, b2=a+(b-a)*(sub+1.)/k;\n' +
    '  float x0=iwp(clamp((a2-ph)/n,0.,1.),P), x1=iwp(clamp((b2-ph)/n,0.,1.),P);\n' +
    '  vec2 id=vec2(c*8.+sub,r);\n' +
    '  if(x1>x0&&hb(id*0.71+S0.z+5.)<S0.w){ vec4 p=piece(t,id,vec2(x0,y0),vec2(x1,y1)); col=mix(col,p.rgb,p.a); }\n' +
    '  for(int bk=0;bk<8;bk++){ if(float(bk)>=S4.z) break;     // loose blocks on top\n' +
    '    vec2 q=vec2(float(bk)*7.31,9.2)+S0.z; vec2 cc=vec2(hb(q),hb(q+1.3)), sz=vec2(0.08+0.32*hb(q+2.1),0.06+0.3*hb(q+3.7));\n' +
    '    vec2 lo2=cc-sz*0.5, hi2=cc+sz*0.5;\n' +
    '    if(all(greaterThan(t,lo2))&&all(lessThan(t,hi2))){ vec4 p=piece(t,vec2(40.+float(bk),7.),lo2,hi2); col=mix(col,p.rgb,p.a); }\n' +
    '  }\n' +
    '  float ln=hb(vec2(floor(gl_FragCoord.y),S0.z))-0.5;   // fine streak lines, row by row\n' +
    '  col*=1.+ln*S3.w*0.35*S5.w;\n' +
    '  o=vec4(mix(orig,col,S5.x),1.);\n' +
    '}';
  const FS_MZ = `#version 300 es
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
  uniform vec4 uF[3];   // [gallery] the glitch frame as drawn: centre, half size; shape, turn, arm width; bars, gap, flat
  uniform vec4 uW;      // [gallery] where: mosaic, panels (0 everywhere, 1 in the frame, 2 outside)
    uniform vec4 uO, uO2, uO3;   // [gallery] outlines: on, age, draw, stagger (beats); after (0 erase, 1 hold, 2 fade), hold, out, width px; opacity
  out vec4 o;
  float h1(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
  // the mean of the picture over a rectangle (uv), from the picture's own smaller copies
  vec3 avg(vec2 a,vec2 b){
    vec2 sz=(b-a)*uRes; float lod=max(0.,log2(sqrt(max(sz.x*sz.y,1.))/3.));
    vec3 c=vec3(0.);
    for(int y=0;y<3;y++) for(int x=0;x<3;x++) c+=textureLod(uTex,mix(a,b,(vec2(float(x),float(y))+0.5)/3.),lod).rgb;
    return c/9.;
  }
  float lumOf(vec2 a,vec2 b){ vec2 sz=(b-a)*uRes; return dot(textureLod(uTex,(a+b)*0.5,max(0.,log2(max(sz.x,sz.y)))).rgb,vec3(0.3,0.6,0.1)); }
  float edgePx(vec2 uv,vec2 a,vec2 b){ vec2 d=min(uv-a,b-uv)*uRes; return min(d.x,d.y); }
  float sdB(vec2 p, vec2 b){ vec2 q=abs(p)-b; return length(max(q,vec2(0.)))+min(max(q.x,q.y),0.); }
  // [gallery] the frame's shape, as a distance in pixels (< 0 inside). uF[1]: shape (0 rectangle, 1 circle, 2 pill across, 3 pill upright, 4 cross), turn, cross arm width, only the slices
  // uF[2]: rectangle split into bars, gap, bars lying flat, -
  float frameSd(vec2 iuv, vec2 ctr, vec2 hs){
  vec2 PX=vec2(uRes.x,uRes.y), p=(iuv-ctr)*PX, b=hs*PX; float sh=uF[1].x;
  if(sh<0.5){
    float n=max(floor(uF[2].x+0.5),1.); if(n<1.5) return sdB(p,b);
    bool up=uF[2].z<0.5; float L=up?b.x:b.y, f=((up?p.x:p.y)+L)/(2.*L);
    float w=1./(n+(n-1.)*uF[2].y), per=w*(1.+uF[2].y), i=clamp(floor(f/per),0.,n-1.), d=1e9;
    for(int k=0;k<2;k++){ float j=min(i+float(k),n-1.), cc=(-1.+(j*per+w*0.5)*2.)*L; if(mod(floor(uF[2].w/exp2(j)),2.)>0.5) continue; d=min(d,up?sdB(p-vec2(cc,0.),vec2(w*L,b.y)):sdB(p-vec2(0.,cc),vec2(b.x,w*L))); }
    return d;
  }
  if(sh<1.5) return length(p)-min(b.x,b.y);
  if(sh<2.5){ float r=min(b.x,b.y); return sdB(p,vec2(max(b.x,b.y)-r,0.))-r; }
  if(sh<3.5){ float r=min(b.x,b.y); return sdB(p,vec2(0.,max(b.x,b.y)-r))-r; }
  float a=uF[1].y, cs=cos(a), sn=sin(a); vec2 q=vec2(cs*p.x+sn*p.y,-sn*p.x+cs*p.y); float t=uF[1].z*min(b.x,b.y);
  return min(sdB(q,vec2(b.x,t)),sdB(q,vec2(t,b.y)));
  }
  bool inFrame(vec2 uv){ return uF[0].z>0.&&uF[0].w>0.&&frameSd(uv,uF[0].xy,uF[0].zw)<0.; }
  bool inR(vec2 p, vec4 r){ return p.x>=r.x&&p.y>=r.y&&p.x<r.z&&p.y<r.w; }
    float whereOk(float m, bool fin){ return m<0.5?1.:((m<1.5)==fin?1.:0.); }
  void main(){
    vec2 uv=gl_FragCoord.xy/uRes, px=gl_FragCoord.xy;
    vec3 col=texture(uTex,uv).rgb;
    int C=int(uA.x+0.5), R=int(uA.y+0.5), ci=0, rj=0;
    for(int i=1;i<48;i++){ if(i>=C) break; if(uv.x>=uGX[i]) ci=i; }
    for(int j=1;j<48;j++){ if(j>=R) break; if(uv.y>=uGY[j]) rj=j; }
    vec2 a=vec2(uGX[ci],uGY[rj]), b=vec2(uGX[ci+1],uGY[rj+1]);
    float gridLine=1.-smoothstep(0.4,1.3,edgePx(uv,a,b));
    bool fin=inFrame(uv);
    if(uM.x>0.5&&whereOk(uW.x,fin)>0.5){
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
        if(uO.x>0.5){                                                  // [gallery] Outlines: the cell's edge, drawn round from a corner
            vec2 q=(uv-ca)*uRes, S=max((cb-ca)*uRes,vec2(1.)); float dl=q.x, dr=S.x-q.x, db=q.y, dt=S.y-q.y, e=min(min(dl,dr),min(db,dt));
            float aa=1.-smoothstep(uO2.w*0.5,uO2.w*0.5+1.,e);
            if(aa>0.){
              float Pm=2.*(S.x+S.y), sp=e==db?q.x:e==dr?S.x+q.y:e==dt?S.x+S.y+(S.x-q.x):2.*S.x+S.y+(S.y-q.y);
              float u=fract(sp/Pm+h1(vec3(id,5.,uA.z))); if(h1(vec3(id,6.,uA.z))<0.5) u=1.-u;
              float t0=uO.y-uO.w*h1(vec3(id,8.,uA.z)), k=clamp(t0/max(uO.z,1e-3),0.,1.), g=clamp((t0-uO.z-uO2.y)/max(uO2.z,1e-3),0.,1.);
              aa*=step(u,k)*(uO2.x<0.5?step(g,u)*step(g,0.999):uO2.x>1.5?1.-g:1.);
              col=mix(col,uTc,aa*uO3.x);
            }
          } else {
          vec3 mc=avg(ca,cb)*uM2.w;
        float ol=1.-smoothstep(0.3,1.1,edgePx(uv,ca,cb));
        float show=sub>0.5?1.:step(h1(vec3(id,3.,uA.z)),0.3);
        mc+=(0.07+0.8*mc)*ol*show*uM2.z*1.6;
        col=mc; }
      }
    }
    col+=vec3(0.22)*gridLine*uP.w;
    int np=int(uP.x+0.5);
    if(np>0&&whereOk(uW.y,fin)>0.5){
      float inP=0.;
      for(int k=0;k<24;k++){ if(k>=np) break; vec4 r=uPan[k]; if(inR(uv,r)||(uW.z>0.5&&(inR(uv+vec2(1.,0.),r)||inR(uv+vec2(0.,1.),r)))) inP=1.; }
      vec3 neg=(1.-clamp(col,0.,1.))*mix(vec3(1.),uIce,0.3);
      col=inP>0.5?mix(col,neg,uP.y):col*(1.-uP.z);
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
    col=mix(col,uTc,ln*uN.z);
    o=vec4(col,1.);
  }`;
  const FS_COPY = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex; uniform vec2 uRes; out vec4 o;\nvoid main(){ o=texture(uTex,gl_FragCoord.xy/uRes); }';

  /* ------------------------------------------------ playing: pads, keys, takes */
  let panel = null, P = {}, isPaused = () => false;
  // [gallery] the effect chain: the order the layer's effects are drawn in (gx_chain), and which drew this frame
  let CHAIN = false;
  const CHAIN_DEF = ['mosh', 'grid', 'glitch'];
  const CHAIN_NAMES = { mosh: 'Datamosh', grid: 'Grid', glitch: 'Glitch' };
  const LIVE = { mosh: false, grid: false, glitch: false };

  // a cut's randomness comes from its own seed, so a take can bring the same cut back in a render
  let rngState = 1;
  const rng = () => { rngState = (rngState + 0x6D2B79F5) >>> 0; let t = rngState; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const FEATS = [['cut', 'Cut'], ['slices', 'Slices'], ['bars', 'Bars'], ['smear', 'Smear'], ['split', 'Colour split'], ['warp', 'Warp'], ['neg', 'Negative'], ['mosh', 'Datamosh']];
  const G = {
    presses: {},            // key -> { feat, t, held }
    until: 0,               // a tap or a kick keeps cutting until then
    feat: null,             // the look the latest press features
    replayCuts: [], replay: null,
    now() { return performance.now(); },
    active() { return Object.keys(G.presses).some((k) => G.presses[k].feat !== 'mosh') || G.now() < G.until; },   // a held Datamosh pad only moshes
    replaying() {           // rendering a take that has cuts in it: the cuts come from the take
      if (G.replay == null) { const ev = RND && RND.rendering && RND.take; G.replay = !!(ev && ev.some((e) => e[1] === 'a' && e[2] === 'gl:cut')); }
      return G.replay;
    },
    takeCut() { return G.replayCuts.length ? G.replayCuts.shift() : false; },
    seedCut(want) {
      const seed = want && want.seed ? want.seed : (Math.floor(Math.random() * 4294967295) >>> 0) || 1;
      const feat = want && want.seed ? want.feat || null : G.feat;
      rngState = seed; G.cutFeat = feat;
      if (RND && RND.recording && !(want && want.seed)) RND.note('gl:cut', { seed, feat });
    },
    feature(PI) {           // a pad's look, guaranteed in this cut (the rest is the cut's own roll)
      const f = G.cutFeat; if (!f || f === 'cut' || f === 'neg' || f === 'mosh') return PI;
      const Q = Object.create(PI);
      if (f === 'slices') Q.gx_glsplit = 1;
      if (f === 'bars') { Q.gx_glstretch = 1; Q.gx_glwbars = Math.max(PI.gx_glwbars, 0.6); }
      if (f === 'smear') Q.gx_glsmear = 1;
      if (f === 'split') Q.gx_glcsplit = 1;
      if (f === 'warp') Q.gx_glwarp = 1;
      return Q;
    },
    after(c) { if (G.cutFeat === 'neg' && c.in !== 2 && c.out !== 2) { if (rng() < 0.5) c.in = 2; else c.out = 2; } return c; },
    cutMade() {
      try { panel.trigger('gx-hit'); } catch (e) {}
      if (P.gx_dmon === 'on' && P.gx_dmwhen === 'cut') dmTrigger();
    },
  };
  function press(key, feat, by) {
    if (G.presses[key]) return;
    G.presses[key] = { feat, t: G.now() };
    if (by === 'hand' && RND) RND.note('gx:down', { key, feat });
    if (feat === 'mosh') { dmTrigger(true); return; }
    G.feat = feat; Glitch.fire();
  }
  function lift(key, by) {
    const p = G.presses[key]; if (!p) return;
    delete G.presses[key];
    if (by === 'hand' && RND) RND.note('gx:up', { key });
    if (p.feat === 'mosh') DM.release = true;                    // [gallery] let go: the mosh runs out (a tap too: it was held from the press, so it never ended)
    else if (G.now() - p.t < 220) G.until = Math.max(G.until, G.now() + Math.max(0.05, +P.gx_tap || 0.5) * 1000);   // a tap: a burst of "A tap lasts"
    if (!Object.keys(G.presses).length && G.now() >= G.until) G.feat = null;
  }
  if (RND) {
    RND.action('gx:down', (p, a) => { if (a) press(a.key, a.feat, 'replay'); });
    RND.action('gx:up', (p, a) => { if (a) lift(a.key, 'replay'); });
    RND.action('gl:cut', (p, a) => { if (a) G.replayCuts.push(a); });
    RND.action('gl:mosh', (p, a) => { if (a) dmStart(a.epoch, a.held); });
    RND.action('gx:first:cut', () => { G.feat = 'cut'; G.until = G.now() + Math.max(0.05, +P.gx_tap || 0.5) * 1000; Glitch.fire(); }, 'Glitch cut');
    RND.action('gx:first:mosh', () => dmTrigger(true), 'Datamosh');
  }

  /* ------------------------------------------------ from Spectrogram: the cut engine */
  const Glitch = (() => {
    const S = { burst: 0, lastStep: -9, restOn: false, idx: null, t: 0, cut: null, force: false, lastFlash: -9, clock: 0, u: new Float32Array(132), b0: null, beats: 0, I: 1, jump: false };
    /* BUILD: intensity 0..1 unlocks the layers in stages, so a set can start with just the frame and climb to everything.
       Each layer opens at its threshold at about a third of its chance and reaches its full chance at the peak. */
    const STAGES = [[0, 'Frame'], [0.15, 'Negative and blue'], [0.3, 'Slices'], [0.45, 'Bars'], [0.6, 'Smear and split'], [0.75, 'Warp and rainbow'], [0.85, 'White']];
    const gate = (I, t) => (I < t - 1e-4 ? 0 : Math.min(1, 0.35 + 0.65 * (I - t) / Math.max(1 - t, 0.01)));
    function intensity(P, beats) {
      if (P.gx_glbuild === 'full') return 1;
      if (P.gx_glbuild === 'manual') return P.gx_glint;
      const len = Math.max(1, P.gx_glbuildlen) * 4;
      if (S.b0 == null) S.b0 = beats;
      if (S.jump) { S.b0 = beats - len * (P.gx_glbuildshape === 'drop' ? 0.999 : 1); S.jump = false; }
      const ph = Math.max(0, (beats - S.b0) / len);
      let f;
      if (P.gx_glbuildshape === 'wave') { const t = (ph * 0.5 - Math.floor(ph * 0.5)) * 2; f = t < 1 ? t : 2 - t; }   // up over the length, down over the next
      else if (P.gx_glbuildshape === 'hold') f = Math.min(ph, 1);
      else f = ph - Math.floor(ph);                                  // rise, then drop back to the frame
      if (P.gx_glbuildsteps === 'steps') f = Math.min(1, Math.floor(f * 6 + 1e-6) / 5);
      return f;
    }
    function scaled(P, I) {                                          // the panel's chances, gated by the intensity
      if (I >= 0.9999) return P;
      const Q = Object.create(P), g = (t) => gate(I, t);
      Q.gx_glwneg = P.gx_glwneg * g(0.15); Q.gx_glwblue = P.gx_glwblue * g(0.15);
      Q.gx_glwheld = P.gx_glwheld * g(0.3); Q.gx_glsplit = P.gx_glsplit * g(0.3); Q.gx_glshift = P.gx_glshift * g(0.3); Q.gx_glhlines = P.gx_glhlines * g(0.3);
      Q.gx_glwbars = P.gx_glwbars * g(0.45); Q.gx_glstretch = P.gx_glstretch * g(0.45);
      Q.gx_glcsplit = P.gx_glcsplit * g(0.6); Q.gx_glsmear = P.gx_glsmear * g(0.6); Q.gx_glhsl = P.gx_glhsl * g(0.6);
      Q.gx_glwarp = P.gx_glwarpbuild === 'build' ? P.gx_glwarp * g(0.75) : P.gx_glwarp; Q.gx_glrb = P.gx_glrbbuild === 'build' ? P.gx_glrb * g(0.75) : P.gx_glrb; Q.gx_glblocks = P.gx_glblocks * g(0.75);
      Q.gx_glwwhite = P.gx_glwwhite * g(0.85);
      return Q;
    }
    const R = () => rng();                                          // [gallery] each cut's own seeded randomness
    const pick = (ws) => { let s = 0; ws.forEach((w) => { s += Math.max(0, w[1]); }); if (s <= 0) return ws[0][0]; let r = R() * s; for (const w of ws) { r -= Math.max(0, w[1]); if (r <= 0) return w[0]; } return ws[ws.length - 1][0]; };
    const lit = (m) => m === 2 || m === 5;                          // treatments that light a field: negative, white
    const bright = (c) => !!c && (lit(c.out) || (lit(c.in) && c.hw * c.hh * 4 > 0.3));
    const BREAK = [['gx_glwarpamt', 1.5], ['gx_glwarpwob', 2], ['gx_glwarpbend', 1.5], ['gx_glsmearpx', 200], ['gx_glghostd', 320], ['gx_glcsplitpx', 60],
        ['gx_glhslpx', 600], ['gx_glrbamt', 1.5], ['gx_gljit', 2], ['gx_gledge', 6], ['gx_glslices', 8], ['gx_glstip', 1.5], ['gx_glgrain', 2], ['gx_glbandw', 1], ['gx_glcolmax', 80]];   // [gallery] what Break turns up or down, and how far it may go
      let altN = 0, FSZ = [1920, 1080, 1];   // [gallery] the picture in device pixels and its pixel ratio, for sizes in px                                                  // [gallery] cuts so far: Alternate goes frame, outside, frame...
    function make(P) {
      altN++;
      const W = [[0, P.gx_glwsrc], [1, P.gx_glwcrush], [2, P.gx_glwneg], [3, P.gx_glwblue], [4, P.gx_glwblack], [5, P.gx_glwwhite], [6, P.gx_glwheld], [7, P.gx_glwbars]];
      const c = {}, j = P.gx_gljit;
      if (R() < P.gx_gloutline) { c.in = 4; c.out = 4; c.edge = 1.5; }   // everything black but the frame's own edge
      else { c.in = pick(W); c.out = pick(W); if (c.in === c.out && c.in !== 4) c.out = pick(W); c.edge = 0.35 + 0.65 * R(); }
      c.cx = P.gx_glx + (R() - 0.5) * 0.3 * j; c.cy = P.gx_gly + (R() - 0.5) * 0.08 * j;
      c.hw = P.gx_glw / 2 * (1 + (R() - 0.5) * 0.3 * j); c.hh = P.gx_glh / 2 * (1 + (R() - 0.5) * 0.12 * j);
      c.where = 0; c.b0 = [2, 2]; c.b1 = [2, 2];
      if (R() < P.gx_glstretch) {
        c.where = P.gx_glbandwhere === 'mix' ? pick([[1, 0.4], [3, 0.4], [2, 0.2]]) : ({ outside: 1, abovebelow: 3, all: 2 }[P.gx_glbandwhere] || 1);
        const bw = Math.min(1, (0.2 + 0.8 * R()) * P.gx_glbandw);
        if (R() < 0.45) { const a = Math.max(0, c.cx - c.hw * (0.1 + 0.8 * R())); c.b0 = [a, Math.min(1.01, a + bw * 1.4)]; }   // bands often start inside the frame and run out to its side
        else { const a = R() * (1 - bw); c.b0 = [a, a + bw]; }
        if (R() < 0.35) { const w2 = bw * (0.15 + 0.4 * R()), a = R() * (1 - w2); c.b1 = [a, a + w2]; }
      }
      c.row = 0.2 + 0.6 * R();
      if (R() < P.gx_glhlines) { const y0 = 0.08 + 0.35 * R(); c.lines = [0.7 + 0.6 * R(), y0, y0 + 0.15 + 0.25 * R(), 0.25 + 0.45 * R()]; } else c.lines = [0, 0, 0, 0];
      c.slices = []; c.smode = 0;
      if (R() < P.gx_glsplit) {                                         // torn slices, up to the panel's count, one kind per cut
        const n0 = 1 + Math.floor(R() * Math.max(1, P.gx_glslices)), n = P.gx_glslices < 0.5 ? 0 : n0;   // [gallery] up to 0: none
        c.smode = P.gx_glslicemode === 'mix' ? pick([[0, 0.4], [1, 0.35], [2, 0.25]]) : ({ through: 0, same: 1, elsewhere: 2 }[P.gx_glslicemode] || 0);
        const sw = Math.max(0.002, +P.gx_glslicew || 0.047), sv = P.gx_glslicevar == null ? 0.75 : +P.gx_glslicevar, sw1 = (r) => sw * (1 + (r - 0.5) * 2 * sv);   // [gallery] Slice width, Width variety
          const wSame = sw1(R()), crop = R() * (1 - wSame);
        for (let i = 0; i < n; i++) {
          const w = c.smode === 1 ? wSame : sw1(R()), r = R();
          // [gallery] Slices run: upright (as Spectrogram), lying flat (as thick in pixels, spread over the frame's height) or mixed
          const flat = P.gx_glslicedir === 'flat' || (P.gx_glslicedir === 'mix' && rng() < 0.5);
          if (!flat) { const a = c.cx - c.hw + r * Math.max(0, 2 * c.hw - w); c.slices.push([a, a + w, c.smode, c.smode === 1 ? crop : (R() - 0.5) * 0.5]); }
          else {
            const asp = Math.max(0.3, Math.min(3, (globalThis.innerWidth || 1) / (globalThis.innerHeight || 1))), wf = Math.min(w * asp, 2 * c.hh), a = c.cy - c.hh + r * Math.max(0, 2 * c.hh - wf);
            c.slices.push([a, a + wf, c.smode + 4, c.smode === 1 ? Math.min(crop, 1 - wf) : (R() - 0.5) * 0.5]);
          }
        }
      }
      c.shift = R() < P.gx_glshift ? [(R() - 0.5) * 0.14, (R() - 0.5) * 0.05] : [0, 0];
      c.blocks = R() < P.gx_glblocks ? 0.3 + 0.6 * R() : 0;
      // the Pixel sort glitches, each with its own chance per cut
      c.wmode = P.gx_glwarpshape === 'mix' ? pick([[0, 1], [1, 1], [2, 1]]) : ({ rows: 0, pinch: 1, wave: 2 }[P.gx_glwarpshape] || 0);
      c.warp = R() < P.gx_glwarp ? [P.gx_glwarpamt * (0.5 + 0.5 * R()), 0.3 + 0.45 * R(), 0.3 + 0.4 * R(), P.gx_glwarpwob, (R() - 0.5) * 2 * P.gx_glwarpbend, R() < 0.5 ? 1 : -1] : [0, 0.5, 0.5, 0, 0, 1];
      c.smear = R() < P.gx_glsmear ? [P.gx_glsmearpx * (0.4 + 0.6 * R()), P.gx_glghost, P.gx_glghostd * (0.5 + R())] : [0, 0, 0];
      c.csplit = R() < P.gx_glcsplit ? P.gx_glcsplitpx * (0.4 + 0.6 * R()) : 0;
      c.hsl = R() < P.gx_glhsl ? [0.15 + 0.45 * R(), P.gx_glhslh * (0.5 + R()), P.gx_glhslpx * (0.4 + 0.6 * R())] : [0, 8, 0];
      c.rb = R() < P.gx_glrb ? P.gx_glrbamt : 0;
      c.seed = R() * 97; c.grab = c.in === 6 || c.out === 6;
      // [gallery] Frame: its shape, what the inside shows, where the colour split lands (drawn last, so the draws above stay as they were)
      const SH = { rect: 0, circle: 1, pillx: 2, pilly: 3, cross: 4 };
      c.shape = P.gx_glshape === 'mix' ? pick([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]]) : (SH[P.gx_glshape] || 0);
        {                                                               // [gallery] each shape its own size, in pixels (Jitter's spread kept)
          const sz = (k, v) => (P[k] == null || isNaN(+P[k]) ? v : +P[k]), X = (v) => v * FSZ[2] / FSZ[0] / 2, Y = (v) => v * FSZ[2] / FSZ[1] / 2;
          const jx = c.hw / Math.max(1e-4, (P.gx_glw == null ? 0.7 : P.gx_glw) / 2), jy = c.hh / Math.max(1e-4, (P.gx_glh == null ? 0.67 : P.gx_glh) / 2);
          const n = Math.round(+P.gx_glbarsn || 1), bw = Math.max(1, sz('gx_glbarw', 80)), g = Math.max(0, sz('gx_glbargap', 60)), tot = n * bw + (n - 1) * g;
          let a = sz('gx_glrw', 960), b = sz('gx_glrh', 600); c.gapr = g / bw; c.armr = 0.34;
          if (c.shape === 0 && n > 1) { if (P.gx_glbarsdir === 'flat') b = tot; else a = tot; }
          else if (c.shape === 1) a = b = sz('gx_glcd', 560);
          else if (c.shape === 2) { a = sz('gx_glpl', 900); b = sz('gx_glpt', 240); }
          else if (c.shape === 3) { b = sz('gx_glpl', 900); a = sz('gx_glpt', 240); }
          else if (c.shape === 4) { a = b = sz('gx_glxs', 640); c.armr = Math.min(1, sz('gx_glxa', 200) / Math.max(1, a)); }
          c.hw = X(a) * jx; c.hh = Y(b) * jy;
        }
      c.turn = ((+P.gx_glturn || 0) + (R() - 0.5) * 90 * (+P.gx_glturnrnd || 0)) * Math.PI / 180;
      const IN = { as: 0, zoom: 1, whole: 2, mirror: 3, flip: 4, tile: 5, away: 6 };
      c.inside = P.gx_glinside === 'mix' ? pick([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1]]) : (IN[P.gx_glinside] || 0);
      c.away = [(R() - 0.5) * 0.7, (R() - 0.5) * 0.5];
      const OUT = { as: 0, zoom: 1, mirror: 2, flip: 3, tile: 4, away: 5 };   // [gallery] Outside shows
      c.outside = P.gx_gloutside === 'mix' ? pick([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1]]) : (OUT[P.gx_gloutside] || 0);
      c.oaway = [(R() - 0.5) * 0.7, (R() - 0.5) * 0.5];
      if (R() < (+P.gx_glnoframe || 0)) { c.hw = 0; c.hh = 0; c.edge = 0; c.slices = []; c.noframe = true; }   // [gallery] No frame
      const cw = P.gx_glcsplitwhere || 'both';
      c.cs = cw === 'inside' ? [1, 0] : cw === 'outside' ? [0, 1] : cw === 'swap' ? (altN % 2 ? [1, 0] : [0, 1]) : cw === 'alt' ? (R() < 0.5 ? [1, 0] : [0, 1]) : [1, 1];
      const WH = (k) => { const v = P[k] || 'all'; return v === 'inside' ? 1 : v === 'outside' ? 2 : v === 'swap' ? 2 - (altN % 2) : v === 'alt' ? (R() < 0.5 ? 1 : 2) : 0; };   // [gallery] Where
      c.wh = ['gx_glhslwhere', 'gx_glwarpwhere', 'gx_glblockswhere', 'gx_glstipwhere', 'gx_glgrainwhere', 'gx_glsmearwhere', 'gx_glrbwhere'].reduce((n, k, i) => n + WH(k) * Math.pow(3, i), 0);
      const MVF = { cut: 0, slide: 1, land: 2, fly: 3 };                // [gallery] how the frame gets to its place (drawn last: older cuts keep their draws)
      c.mvk = P.gx_glmove === 'mix' ? 1 + Math.floor(R() * 3) : (MVF[P.gx_glmove] || 0);
      c.mvs = Math.floor(R() * 4);
      return c;
    }
    // [gallery] the frame on its way: from the last frame shown (Slide), from bigger (Land) or from off the picture (Fly in), eased over Move time
    function frEase(k, ov) { if (ov <= 0) return 1 - Math.pow(1 - k, 3); const s = ov * 2.5, q = k - 1; return 1 + (s + 1) * q * q * q + s * q * q; }
    function frameAt(c, P) {
      const to = [c.cx, c.cy, c.hw, c.hh, c.turn || 0];
      const T = Math.max(0.02, +P.gx_glmovet || 0.3), k = (S.clock - (c.t0 || 0)) / T;
      if (!c.mvk || c.noframe || k >= 1) return to;
      const e = frEase(Math.max(0, k), +P.gx_glmoveover || 0);
      let f;
      if (c.mvk === 1) f = c.from && c.from[2] > 0 ? c.from : [c.cx, c.cy, 0, 0, to[4]];
      else if (c.mvk === 2) f = [c.cx, c.cy, c.hw * 1.9, c.hh * 1.9, to[4] + 0.35];
      else { const sd = c.mvs || 0; f = [sd === 0 ? -c.hw - 0.02 : sd === 1 ? 1 + c.hw + 0.02 : c.cx, sd === 2 ? -c.hh - 0.02 : sd === 3 ? 1 + c.hh + 0.02 : c.cy, c.hw, c.hh, to[4]]; }
      return to.map((v, i) => f[i] + (v - f[i]) * e);
    }
    function frame(P, rawDt, beats, w, h, PR, paused) {
        FSZ = [w || 1920, h || 1080, PR || 1];
        { const bk = P.gx_glbreak == null ? 1 : +P.gx_glbreak; if (bk !== 1) { const Q = Object.create(P); BREAK.forEach(([k, mx]) => { if (P[k] != null) Q[k] = Math.min(Math.max(mx, +P[k]), +P[k] * bk); }); P = Q; } }   // [gallery] Break
      P = gfxMask(P);
      S.fr = null;                                                      // [gallery] the frame as drawn this frame (Mosaic's Where reads it)
      if (P.gx_glon !== 'on' && !G.active()) { S.idx = null; return null; }   // [gallery] or while a pad, key or burst plays
      const dt = paused ? 0 : Math.min(rawDt, 0.25); S.clock += dt; S.beats = beats;
      const I = S.I = intensity(P, beats), PI = scaled(P, I);
      const calm = (1 - I) * P.gx_glcalm;                               // calm stretches of the build cut less often
      let idx;
      if (P.gx_glsync === 'kick') {                                       // ON KICK: each kick releases a burst of cuts at the rate
        const per = 1 / Math.min(Math.max(P.gx_glrate, 0.5), reduceMotion ? 1.5 : 60);
        if (S.burst > 0 && S.clock - S.lastStep >= per) { S.burst--; S.lastStep = S.clock; S.force = true; S.restOn = false; }
        if (S.burst <= 0 && P.gx_glkickrest === 'clean' && S.clock - S.lastStep >= per * (1 + P.gx_glkicktail * 8)) { S.restOn = true; }
        if (S.restOn) return null;                                     // between kicks: the clean picture
        idx = S.idx == null ? 0 : S.idx;
      }
      else if (P.gx_glsync === 'beat' && !reduceMotion) idx = Math.floor(beats / (Math.max(1 / 64, +P.gx_glevery) * Math.pow(2, Math.round(calm))));
      else { S.t += dt * Math.min(P.gx_glrate, reduceMotion ? 1.5 : 60) / Math.pow(2, calm); idx = Math.floor(S.t); }
      let grab = false;
      const step = idx !== S.idx; S.idx = idx;
      // [gallery] rendering a take: its cuts come from the take, seeds and all; otherwise each new cut is seeded (and recorded)
      const want = G.replaying() ? G.takeCut() : (P.gx_glfreeze !== 'on' && (S.force || !S.cut || (step && Math.random() >= P.gx_glhold)));
      if (want) {
        G.seedCut(want);
        let c = G.after(make(G.feature(PI)));
        if (P.gx_glsafe === 'on' || reduceMotion) {                     // at most three bright cuts a second
          const was = bright(S.cut);
          if (!was && bright(c) && S.clock - S.lastFlash < 0.34) {
            for (let k = 0; k < 6 && bright(c); k++) c = G.after(make(G.feature(PI)));
            if (bright(c)) { if (lit(c.out)) c.out = 4; if (lit(c.in)) c.in = 1; }
          }
          if (!was && bright(c)) S.lastFlash = S.clock;
        }
        S.cut = c; grab = c.grab; S.force = false; G.cutMade();
        c.t0 = S.clock; c.from = S.last ? S.last.slice(0, 5) : null;   // [gallery] where its move starts
      }
      if (!S.cut) return null;                                         // [gallery] nothing cut yet
      const c = S.cut, u = S.u, deep = hexRGB(P.gx_gldeep), blue = hexRGB(P.gx_glblue), ice = hexRGB(P.gx_glice), ec = hexRGB(P.gx_gledgecol);
      const safe = P.gx_glsafe === 'on' || reduceMotion;
      const FR = frameAt(c, P);                                         // [gallery] the frame where it is now
      u.fill(0);
      const AN = (() => {
          const a = Math.max(0, S.clock - (c.t0 || 0)), ph = (c.seed || 0) * 6.2832, wm = +P.gx_glwarpmove || 0, sm = +P.gx_glsmearmove || 0;
          const g = (k) => { const T = +P[k] || 0; if (!(T > 0) || reduceMotion) return 1; const q = Math.min(1, a / T); return 1 - Math.pow(1 - q, 3); };
          const gw = g('gx_glwarpin'), gs = g('gx_glsmearin');
          return { w: gw * (1 + 0.35 * wm * Math.sin(a * 5.1 + ph)), wy: wm * 0.12 * Math.sin(a * 2.3 + ph), wx: wm * 0.1 * Math.sin(a * 1.7 + ph * 1.7),
            s: gs * (1 + 0.5 * sm * Math.sin(a * 6.3 + ph)), g: gs, gd: gs * (1 + sm * a * 1.5), r: g('gx_glrbin') };
        })();
        u.set([FR[0], FR[1], FR[2], FR[3], c.in, c.out, (P.gx_gledgew < 0.05 ? 0 : P.gx_gledge * c.edge), Math.max(0.5, P.gx_gledgew * PR), P.gx_glamt, P.gx_glstip, c.blocks, P.gx_glgrain,
        c.b0[0], c.b0[1], c.row, c.where, Math.max(1, P.gx_glcolmin * PR), Math.max(P.gx_glcolmin + 1, P.gx_glcolmax) * PR, c.seed, P.gx_glbarbright,
        ...c.lines, w, h, P.gx_glbox * h, 0, c.shift[0], c.shift[1], c.slices.length, 0,
        deep[0], deep[1], deep[2], P.gx_glcrush, blue[0], blue[1], blue[2], P.gx_glneg, ice[0], ice[1], ice[2], S.clock,
        c.b1[0], c.b1[1], P.gx_glbartint, 0, ec[0], ec[1], ec[2], 1,
        P.gx_glflick, P.gx_glflickrate, P.gx_glstrobe, safe ? Math.min(P.gx_glstroberate, 3) : P.gx_glstroberate,
        c.warp[0] * AN.w, c.warp[1] + AN.wy, c.warp[2] + AN.wx, c.warp[3], c.warp[4], c.warp[5], c.smear[0] * PR * AN.s, c.smear[1] * AN.g,
        c.smear[2] * PR * AN.gd, c.csplit * PR, c.hsl[0], c.hsl[2] * PR, c.hsl[1] * PR, c.rb * AN.r, P.gx_glrbbands, P.gx_glrbdither, P.gx_glrbspeed, P.gx_glrbdark, P.gx_glrbon === 'inside' ? 1 : 0, c.wmode || 0]);
      const dX = FR[0] - c.cx, dY = FR[1] - c.cy;                       // [gallery] torn slices travel with the frame
      c.slices.forEach((sl, i) => u.set(dX || dY ? [sl[0] + (sl[2] >= 4 ? dY : dX), sl[1] + (sl[2] >= 4 ? dY : dX), sl[2], sl[3]] : sl, (19 + i) * 4));
      const cs = c.cs || [1, 1];                                        // [gallery] Frame: shape, bars, inside, colour split
      u.set([c.shape || 0, FR[4], c.armr == null ? 0.34 : c.armr, P.gx_glsliceonly === 'only' ? 1 : 0,
        (c.shape || 0) === 0 ? Math.round(+P.gx_glbarsn || 1) : 1, c.gapr == null ? +P.gx_glbarsgap || 0 : c.gapr, P.gx_glbarsdir === 'flat' ? 1 : 0, cs[0],
        c.inside || 0, +P.gx_glzoom || 2, ...(c.inside === 6 ? c.away : [0, 0]),
        cs[1], Math.round(+P.gx_gltiles || 3), c.wh || 0, Math.round(+P.gx_glouttiles || 3),
        c.outside || 0, +P.gx_gloutzoom || 2, ...(c.outside === 5 ? c.oaway : [0, 0])], 27 * 4);
        {                                                               // [gallery] bars blinking: which are off this step (one bit each)
          const bn = (c.shape || 0) === 0 ? Math.round(+P.gx_glbarsn || 1) : 1, amt = +P.gx_glbarblink || 0; let bm = 0;
          if (bn > 1 && amt > 0) {
            const st = Math.floor(beats / Math.max(0.0625, +P.gx_glbarblinkr || 1)), way = P.gx_glbarblinkway || 'rnd', sd = (c.seed || 1) % 997;
            for (let j = 0; j < bn; j++) {
              let off;
              if (way === 'chase') { const on = Math.max(1, Math.round((1 - amt) * bn)); off = ((j - st) % bn + bn) % bn >= on; }
              else if (way === 'alt') off = (j + st) % 2 === 1;
              else { const x = Math.sin(sd * 12.9898 + j * 78.233 + st * 37.719) * 43758.5453; off = x - Math.floor(x) < amt; }
              if (off) bm += 1 << j;
            }
            if (bm === (1 << bn) - 1) bm -= 1 << (((st % bn) + bn) % bn);   // never all of them off
          }
          c.bm = bm; u[128] = bm;
          u[129] = P.gx_glshowhow === 'fade' ? 0 : Math.max(1, (+P.gx_gldisspx || 6) * PR); u[130] = ((c.seed || 1) * 0.137 + Math.floor(beats * 4) * 0.611) % 97;   // [gallery] Show: blocks, a new scatter each sixteenth
        }
      S.fr = S.last = [...FR, c.shape || 0, c.armr == null ? 0.34 : c.armr, (c.shape || 0) === 0 ? Math.round(+P.gx_glbarsn || 1) : 1, c.gapr == null ? +P.gx_glbarsgap || 0 : c.gapr, P.gx_glbarsdir === 'flat' ? 1 : 0, c.bm || 0];
      return { u, grab };
    }
    return { frame, fire() { S.force = true; if (S.restOn) { S.restOn = false; S.lastStep = S.clock; } }, state: S,
      kick(P) { if (P.gx_glsync !== 'kick') return; S.burst = Math.max(1, Math.round(P.gx_glkickn)); S.lastStep = -9; },
      restart() { S.b0 = S.beats; S.force = true; }, peak() { S.jump = true; S.force = true; },
      label(P) { if (P.gx_glon !== 'on') return ''; let n = STAGES[0][1]; STAGES.forEach((s) => { if (S.I >= s[0] - 1e-4) n = s[1]; }); return ' · glitch ' + Math.round(S.I * 100) + '% ' + n; } };
  })();

  /* ------------------------------------------------ Datamosh (Spectrogram's timing) */
  const DM = { s: 1, active: false, t: 0, start: false, epoch: 0, kickN: 0, release: false, held: false };
  function dmStart(epoch, held) { DM.active = true; DM.t = 0; DM.start = true; DM.epoch = epoch; DM.held = !!held; DM.release = false; }
  function dmTrigger(byHand, sg) {
    if (!byHand && P.gx_dmon !== 'on') return;
    DM.s = sg == null ? 1 : sg;                                  // [gallery] as strong as the hit that started it
    if (G.replaying()) return;                                   // in a render of a take, moshes come from the take
    const epoch = Math.random() * 100, held = !!byHand && Object.keys(G.presses).some((k) => G.presses[k].feat === 'mosh');
    dmStart(epoch, held);
    if (RND && RND.recording) RND.note('gl:mosh', { epoch, held });
  }
  function dmKick(sg) { if (P.gx_dmon !== 'on' || P.gx_dmwhen !== 'kick') return; DM.kickN++; if (DM.kickN % Math.max(1, Math.round(P.gx_dmevery)) === 0) dmTrigger(false, sg); }
  function glitchKick(sg) {                                         // what a kick does: a burst of cuts, and maybe a mosh
    Glitch.kick(P);
    const per = 1 / Math.min(Math.max(+P.gx_glrate || 11, 0.5), 60);
    G.until = Math.max(G.until, G.now() + (Math.max(1, Math.round(+P.gx_glkickn || 3)) + 1 + (+P.gx_glkicktail || 0) * 8) * per * 1000);
    dmKick(sg);
    if (GRID) { GS.kAge = 0; GS.kS = sg == null ? 1 : sg; gridKick(); }
  }

  /* ------------------------------------------------ from Spectrogram: the grid repeater */
  let GRID = false;
  const GS = { kAge: 99, kS: 1 };                                         // the grid's clocks, and the age of the last kick
  const GR = { tg: null, seed: 3.7 };
  function gridReshuffle() { GR.seed = Math.random() * 97; }
  function gridKick() { if (P.gx_gron !== 'on') return; if (P.gx_grwhen === 'kick') { GR.kickN++; if (GR.kickN % Math.max(1, Math.round(P.gx_grevery)) === 0 && Math.random() < P.gx_grchance) gridIn(); } if (P.gx_grshuffle === 'on') gridReshuffle(); if (P.gx_grbmode === 'kick') gridBreathNew(); }
  GR.bk = 0; GR.bt = 0; GR.beatN = null; GR.env = 0; GR.age = 99; GR.hold = 0; GR.lastCut = null; GR.layBeat = null; GR.kickN = 0;
  function gridIn() {                                          // the grid comes in (or stays longer if it is already in)
    if (P.gx_gron !== 'on' || P.gx_grwhen === 'always') return;
    const live = GR.age < GR.hold + P.gx_grin;
    if (!live || P.gx_grreshuf === 'each') { if (!live && P.gx_grreshuf === 'each') gridReshuffle(); }
    const hold = P.gx_grhold * (1 + (Math.random() * 2 - 1) * P.gx_grholdvar);
    if (live) { GR.hold = Math.max(GR.hold, GR.age + hold); }
    else { GR.age = Math.min(GR.age, 0) ; GR.age = 0; GR.hold = P.gx_grin + hold; GR.from = GR.env; }
  }
  function gridBreathNew() { let t; do { t = Math.random() * 2 - 1; } while (Math.abs(t - GR.bt) < 0.35); GR.bt = t; }
  function gridTick(dt, beats) {
    if (P.gx_gron !== 'on') { GR.env = 0; return; }
    /* the envelope: in over In, held, out over Out */
    const w = P.gx_grwhen;
    if (w === 'glitch') { const c = Glitch.state.cut; if (c && c !== GR.lastCut && (P.gx_glon === 'on' || G.active()))   /* [gallery] or while pads play */ { if (Math.random() < P.gx_grchance) gridIn(); } GR.lastCut = c; }
    if (w === 'beat') { const n = Math.floor(beats / Math.max(1, P.gx_grevery)); if (GR.layBeat != null && n !== GR.layBeat && Math.random() < P.gx_grchance) gridIn(); GR.layBeat = n; } else GR.layBeat = null;
    if (w === 'random' && dt > 0 && Math.random() < 1 - Math.exp(-dt * P.gx_grrate)) gridIn();
    if (w === 'always') GR.env = 1;
    else {
      GR.age += dt;
      const tin = Math.max(0.001, P.gx_grin), tout = Math.max(0.001, P.gx_grout2);
      if (GR.age < tin) GR.env = (GR.from || 0) + (1 - (GR.from || 0)) * (GR.age / tin);
      else if (GR.age < GR.hold) GR.env = 1;
      else GR.env = Math.max(0, 1 - (GR.age - GR.hold) / tout);
    }
    if (P.gx_grbmode === 'beat') { const n = Math.floor(beats / Math.max(1, P.gx_grbevery)); if (GR.beatN != null && n !== GR.beatN) gridBreathNew(); GR.beatN = n; } else GR.beatN = null;
    if (P.gx_grbmode === 'free') GR.bk = Math.sin((GS.grBT || 0) * 6.2832);
    else GR.bk += (GR.bt - GR.bk) * (1 - Math.exp(-dt * 4 / Math.max(0.05, P.gx_grbglide)));
    if (P.gx_grbmode === 'off') { GR.bk = 0; GR.bt = 0; }
  }
  function gridClocks(dt) {                                       // as Spectrogram's, on a steady clock
    GS.kAge += dt;
    const eL = (GS.kAge < 0.03 ? GS.kAge / 0.03 : Math.exp(-(GS.kAge - 0.03) / 0.35)) * (GS.kS == null ? 1 : GS.kS);   // the kick surge, as strong as its hit
    GS.grT = (GS.grT || 0) + dt * P.gx_grspeed * (1 + P.gx_grkick * eL) * 3;
    GS.grWT = (GS.grWT || 0) + dt * P.gx_grwspeed * (P.gx_grwkick > 0 ? 1 + P.gx_grwkick * eL : 1);
    const sck = dt * P.gx_grscspeed * (1 + P.gx_grsckick * eL);
    if (P.gx_grscroll === 'rows' || P.gx_grscroll === 'both') GS.grSR = (GS.grSR || 0) + sck;
    if (P.gx_grscroll === 'cols' || P.gx_grscroll === 'both') GS.grSC = (GS.grSC || 0) + sck * 0.7;
    GS.grBT = (GS.grBT || 0) + dt * P.gx_grbrate;
    GS.grSW = (GS.grSW || 0) + dt * P.gx_grswspeed * (1 + P.gx_grswkick * eL);
    GS.slX = ((GS.slX || 0) + dt * (+P.gx_slslide || 0) * 0.4 * (1 + P.gx_grkick * eL)) % 1000;   // [gallery] Slices › Slide, picture widths a second at 100%
    GS.slT = (GS.slT || 0) + dt * (+P.gx_sltravel || 0) * 0.25 * (1 + P.gx_grkick * eL);   // [gallery] Slices › Travel, picture widths a second at 100% (the fastest row)
  }
  // [gallery] the chain's Grid (Always, or on lit steps) eases in over In and out over Out, as a hit does
  function gridHold(dt) {
    if (P.gx_grwhen !== 'hold') { GR.henv = 0; return; }
    const tin = Math.max(0.001, P.gx_grin), tout = Math.max(0.001, P.gx_grout2);
    GR.henv = GR.want ? Math.min(1, (GR.henv || 0) + dt / tin) : Math.max(0, (GR.henv || 0) - dt / tout);
    GR.env = Math.max(GR.env, GR.henv);
  }
  function gridPass(eg, src, out) {                        // [gallery] this layer's textures
    const gl = eg.gl, w = eg.w, h = eg.h;
    const bz = Math.pow(2, GR.bk * P.gx_grbamt);                   // breathing: the grid grows finer and coarser
    /* as a glitch layer, the envelope brings the grid in and out */
    const env = P.gx_grwhen === 'always' ? 1 : GR.env, tr = P.gx_grtrans;
    const ease = (x) => x * x * (3 - 2 * x);
    const e = tr === 'cut' ? (env > 0.5 ? 1 : 0) : ease(env);
    const u = tr === 'fade' || tr === 'cut' ? 1 : e;            // unfold: every pull, turn and squeeze grows from nothing, so it comes out of the clean picture
    const mixA = P.gx_gramt * (tr === 'fade' ? e : (tr === 'cut' ? e : 1));
    const gscale = tr === 'grow' ? Math.pow(Math.max(1, Math.round(P.gx_grcols) * bz), e - 1) : 1;   // grow: from one big cell to the full grid
    const across = Math.max(1, Math.round(P.gx_grcols) * bz * gscale);
    const down = P.gx_grrowsmode === 'square' ? Math.max(1, across * h / w / Math.max(0.1, P.gx_grcellar)) : Math.max(1, Math.round(P.gx_grrows) * bz * gscale);
    const pr2 = { p: eg.P.grid, u: eg.P.grid.u }; gl.useProgram(pr2.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb); gl.viewport(0, 0, w, h); gl.bindVertexArray(eg.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(pr2.u.t0, 0);
    gl.uniform2f(pr2.u.uRes, w, h);
    gl.uniform4f(pr2.u.G0, across, down, P.gx_grshx * u, P.gx_grshy * u);
    gl.uniform4f(pr2.u.G10, P.gx_grsqspread, 0, 0, 0);   // [gallery]
    gl.uniform4f(pr2.u.G1, P.gx_grsqueeze * u, P.gx_grcompy * u, P.gx_grrot * Math.PI / 180 * u, P.gx_grrand * u);
    gl.uniform4f(pr2.u.G2, GS.grT || 0, GR.seed, P.gx_grstagger, mixA);
    gl.uniform4f(pr2.u.G3, { black: 0, white: 1, wrap: 2, mirror: 3, orig: 4 }[P.gx_grout] || 0, { all: 0, checker: 1, random: 2 }[P.gx_grrotmode] || 0, u > 0.5 ? ({ none: 0, alt: 1, random: 2 }[P.gx_grflip] || 0) : 0, P.gx_grempty * u);
    gl.uniform4f(pr2.u.G5, { across: 0, down: 1, diag: 2, centre: 3, spiral: 4 }[P.gx_grwdir] || 0, P.gx_grwon === 'on' ? P.gx_grwlen : 0, GS.grWT || 0, { sine: 0, pulse: 1, steps: 2, saw: 3 }[P.gx_grwshape] || 0);
    gl.uniform4f(pr2.u.G6, P.gx_grwshift * u, P.gx_grwrot * Math.PI / 180 * u, P.gx_grwsq * u, P.gx_grwsize * u);
    const scOn = P.gx_grscroll;
    gl.uniform4f(pr2.u.G7, GS.grSR || 0, GS.grSC || 0, { same: 0, alt: 1, own: 2 }[P.gx_grscpat] || 0,
      (scOn === 'rows' || scOn === 'both' ? 1 : 0) + (scOn === 'cols' || scOn === 'both' ? 2 : 0) + (P.gx_grsccarry === 'on' ? 4 : 0));
    gl.uniform4f(pr2.u.G8, P.gx_grrowgrow, P.gx_grcolgrow, P.gx_grswell === 'rows' || P.gx_grswell === 'both' ? P.gx_grswamt : 0, P.gx_grswell === 'cols' || P.gx_grswell === 'both' ? P.gx_grswamt : 0);
    gl.uniform4f(pr2.u.G9, (GS.grSW || 0) * 6.2832, (GS.grSW || 0) * 6.2832 * 0.83 + 2.1, P.gx_grswn, P.gx_grwiden);
    gl.uniform4f(pr2.u.G4, P.gx_grrepeat * u, P.gx_grrshift * u, P.gx_grrscale * u, P.gx_grgap * u * (w / innerWidth));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return out;
  }
  function slicesPass(eg, src, out) {                             // [gallery] the Slices style, with the grid's Shows / In and out / Mix
    const gl = eg.gl, w = eg.w, h = eg.h, p = eg.P.slices;
    const env = P.gx_grwhen === 'always' ? 1 : GR.env, tr = P.gx_grtrans;
    const e = tr === 'cut' ? (env > 0.5 ? 1 : 0) : env * env * (3 - 2 * env);
    const u = tr === 'fade' || tr === 'cut' ? 1 : e;
    const mixA = P.gx_gramt * (tr === 'fade' || tr === 'cut' ? e : 1);
    gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb); gl.viewport(0, 0, w, h); gl.bindVertexArray(eg.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(p.u.t0, 0);
    gl.uniform2f(p.u.uRes, w, h);
    gl.uniform4f(p.u.S0, Math.round(P.gx_sln), P.gx_slvar, GR.seed, P.gx_slshare);
    gl.uniform4f(p.u.S1, Math.round(P.gx_slrows), P.gx_slrowvar, P.gx_slsides, P.gx_sldrift);
    gl.uniform4f(p.u.S2, P.gx_sldx, P.gx_sldy, P.gx_slsq, P.gx_slsqspread);
    gl.uniform4f(p.u.S3, P.gx_slsmear, { side: 0, up: 1, mixed: 2 }[P.gx_sldir] || 0, P.gx_slblur, 0);   // [gallery] Lines removed (2026-12-05)
    gl.uniform4f(p.u.S4, P.gx_slalpha, P.gx_slsoft, 0, GS.grT || 0);
    gl.uniform4f(p.u.S5, mixA, u, tr === 'grow' ? 1 : tr === 'unfold' ? 0 : 2, tr === 'fade' || tr === 'cut' ? 1 : e);
    gl.uniform4f(p.u.S6, GS.slX || 0, { own: 0, rows: 1, same: 2 }[P.gx_slslideway] || 0, GS.slT || 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return out;
  }

  /* ------------------------------------------------ the layer */
  let eng = null, failed = false, lastT = 0, holdLive = false;
  function findCanvas() {
    let best = null, area = 0;
    D.querySelectorAll('canvas').forEach((c) => {
      if (c.__gx || (c.closest && c.closest('.ctl-panel, .ctl-bar, .ctl-fab, .cfx-ui'))) return;
      const a = (c.width || 0) * (c.height || 0); if (a > area) { area = a; best = c; }
    });
    return best;
  }
  function engine() {
    const src = findCanvas(); if (!src) return null;
    const cv = D.createElement('canvas'); cv.__gx = true; cv.setAttribute('aria-hidden', 'true');
    const z = parseInt(getComputedStyle(src).zIndex, 10);
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;visibility:hidden;z-index:' + ((isNaN(z) ? 0 : z) + 1);
    src.after(cv);
    const gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, premultipliedAlpha: false });
    if (!gl) { cv.remove(); return null; }
    const prog = (fs, name) => {
      const p = gl.createProgram();
      [[gl.VERTEX_SHADER, VS_TRI], [gl.FRAGMENT_SHADER, fs]].forEach(([type, src2]) => {
        const sh = gl.createShader(type); gl.shaderSource(sh, src2); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('glitch shader ' + name + ': ' + gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
      });
      gl.linkProgram(p); p.u = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ''); p.u[nm] = gl.getUniformLocation(p, nm); }
      return p;
    };
    return { gl, cv, src, w: 0, h: 0, vao: gl.createVertexArray(),
      P: { grid: GRID ? prog(FS_GRID, 'grid') : null, slices: GRID ? prog(FS_SLICES, 'slices') : null, glitch: prog(FS_GLITCH, 'glitch'), mz: prog(FS_MZ, 'mz'), lum: prog(FS_LUMB, 'lum'), flow: prog(FS_FLOW, 'flow'), mosh: prog(FS_MOSH, 'mosh'), mix: prog(FS_MIXT, 'mix'), copy: prog(FS_COPY, 'copy'), over: prog(FS_HUD, 'hud'), tkb: prog(FS_TKB, 'tkb'), tkm: prog(FS_TKM, 'tkm'), lay: prog(FS_LAY, 'lay'), gwpre: prog(FS_GWPRE, 'gwpre'), gwdown: prog(FS_GWDOWN, 'gwdown'), gwup: prog(FS_GWUP, 'gwup'), gwmix: prog(FS_GWMIX, 'gwmix'), sd: prog(FS_SD, 'sd'), ps: prog(FS_PS, 'ps'), ggo: prog(FS_GGO, 'ggo'), gn: prog(FS_GN, 'gn'), pr: prog(FS_PR, 'pr'), sm: prog(FS_SM, 'sm'), ry: prog(FS_RY, 'ry') } };
  }
  // [gallery] the tracker's boxes laid into the picture (its canvas comes in premultiplied), so the layers after it glitch them too
  const FS_HUD = '#version 300 es\nprecision highp float;\nuniform sampler2D uA, uB;\nuniform vec2 uRes;\nout vec4 o;\nvoid main(){ vec2 p=gl_FragCoord.xy/uRes; vec4 b=texture(uB,p); o=vec4(texture(uA,p).rgb*(1.-b.a)+b.rgb,1.); }';
  // [gallery] Tracker › Outside the boxes: the picture blurred (and darkened) everywhere but the tracker's boxes
  const FS_TKB = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex;\nuniform vec2 uRes, uDir;\nout vec4 o;\nvoid main(){ vec2 p=gl_FragCoord.xy/uRes; vec3 c=vec3(0.); float s=0.; for(int i=-6;i<=6;i++){ float f=float(i)/6.; float w=exp(-2.*f*f); c+=w*texture(uTex,p+uDir*float(i)).rgb; s+=w; } o=vec4(c/s,1.); }';
  const FS_TKM = '#version 300 es\nprecision highp float;\nuniform sampler2D uA, uB;\nuniform vec2 uRes;\nuniform vec4 uBox[64];\nuniform int uN;\nuniform vec4 uK;\nout vec4 o;\nvoid main(){ vec2 p=gl_FragCoord.xy/uRes, y=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y); float m=0.; for(int k=0;k<64;k++){ if(k>=uN) break; vec4 b=uBox[k]; vec2 d=abs(y-b.xy)-b.zw; float sd=length(max(d,0.))+min(max(d.x,d.y),0.); m=max(m,1.-smoothstep(0.,uK.x,sd)); } vec3 sharp=texture(uA,p).rgb, soft=texture(uB,p).rgb; soft=uK.y<0.?soft*(1.+uK.y):soft+(1.-soft)*uK.y; o=vec4(mix(soft,sharp,m),1.); }';
  /* [gallery] Rainbow and Colour flip as layers of their own (2026-12-07): over the whole picture, on their own Plays, no cut needed.
     uA: look (0 rainbow, 1 crushed dark, 2 negative, 3 blue, 4 black, 5 white), amount, time, seed; uB: bands, dither, drift, into the darks;
     uC/uD/uE: the Colour group's deep / blue / ice (and crush, negative); uF.x: flip block size in px (0 = the whole picture at once) */
  const FS_LAY = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex;\nuniform vec2 uRes;\nuniform vec4 uA, uB, uC, uD, uE, uF;\nout vec4 o;\n' +
    'float hh(vec2 p){ vec3 p3=fract(vec3(p.x,p.y,p.x)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }\n' +
    'float lum(vec3 c){ return dot(c,vec3(0.2126,0.7152,0.0722)); }\n' +
    'vec3 hsv(float h){ return clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.); }\n' +
    'void main(){ vec2 uv=gl_FragCoord.xy/uRes, px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y); vec3 c=clamp(texture(uTex,uv).rgb,0.,1.); float l=lum(c), m=uA.x; vec3 r;\n' +
    '  if(m<0.5){ float dth=(sin(px.x*1.7+px.y*0.9)*0.5+hh(floor(px/vec2(3.,1.))+floor(uA.z*20.))-0.5)*uB.y;\n' +
    '    vec3 rc=hsv(l*uB.x+dth*0.35+uA.z*uB.z*0.1)*(0.3+0.95*l); rc=mix(rc,vec3(1.),smoothstep(0.82,1.,l));\n' +
    '    float dk=uB.w; o=vec4(mix(c,rc,clamp(uA.y,0.,1.)*smoothstep(0.08*(1.-dk),0.35*(1.-0.8*dk)+0.01,l)),1.); return; }\n' +
    '  if(m<1.5){ float k=smoothstep(0.18+0.5*uC.w,1.,l); r=c*k*0.9+uC.rgb*0.12; }\n' +
    '  else if(m<2.5){ float n=1.-clamp(l*(1.4+uD.w),0.,1.); r=vec3(n)*mix(vec3(1.),uE.rgb,0.18); }\n' +
    '  else if(m<3.5) r=mix(uD.rgb*0.82,uE.rgb,smoothstep(0.08,0.85,l))*(0.85+0.15*smoothstep(0.,0.2,l));\n' +
    '  else if(m<4.5) r=uC.rgb*0.18;\n' +
    '  else r=vec3(0.97,0.975,1.)-vec3(l*0.35);\n' +
    '  float k=uA.y; if(uF.x>0.5) k=step(hh(floor(gl_FragCoord.xy/uF.x)+vec2(uA.w*7.13,uA.w*3.17)),uA.y);\n' +
    '  o=vec4(mix(c,clamp(r,0.,1.),k),1.); }';
  const LAY = { rainbow: 0, flip: 0, glow: 0, grain: 0, prism: 0, smear: 0, rays: 0, disp: 0, sort: 0, gg: 0, look: 1, seed: 0, rk: null };
  const LAYERS = ['lrb', 'lflip', 'ldisp', 'lsort', 'ltype', 'lgg', 'lsmear', 'lrays', 'lprism', 'lglow', 'lgrain'];  // [gallery] Rainbow, Colour flip, Self displacement and Glow as layers of their own, always in the stack (like Datamosh, Grid)
  const LAYK = { lrb: 'rainbow', lflip: 'flip', ldisp: 'disp', lsort: 'sort', ltype: 'type', lgg: 'gg', lglow: 'glow', lgrain: 'grain', lprism: 'prism', lsmear: 'smear', lrays: 'rays' };
  /* [gallery] Grid lines (2026-12-08): a graphic grid over the picture, like a drawing's guides. Drawn with the 2D canvas (lines, dotted
     lines, dots or crosses at the crossings, a frame, ticks and numbers along the edges) into GG.cv, then laid over the picture (FS_GGO:
     over, or Invert = the difference, so it shows on any colour). Full picture or inset by a margin. Moves: it drifts (Drift, Direction),
     and on each of its hits (its steps or hits in Rhythm; Always or without the chain: each beat) the cell size can jump and the
     style or inset/full can switch. GG.n counts the hits (chainTick), GG.seen the last one acted on. */
  const FS_GGO = '#version 300 es\nprecision highp float;\nuniform sampler2D uA, uB;\nuniform vec2 uRes;\nuniform float uM, uO;\nout vec4 o;\n' +
    'void main(){ vec2 p=gl_FragCoord.xy/uRes; vec3 a=texture(uA,p).rgb; vec4 b=texture(uB,p)*uO; vec3 c=b.a>0.?b.rgb/b.a:vec3(0.);\n' +
    '  o=vec4(uM<0.5?a*(1.-b.a)+b.rgb:mix(a,abs(a-c),b.a),1.); }';
  const GG = { n: 0, seen: -1, hc: 0, mult: 1, style: null, st0: null, area: null, ar0: null, ox: 0, oy: 0, t: null, cv: null };
  const GG_STYLES = ['lines', 'dotted', 'dots', 'crosses'];
  function ggDraw(w, h, PR) {
    const cv = GG.cv || (GG.cv = document.createElement('canvas'));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const g = cv.getContext('2d'), sw = P.gx_ggswitch || 'off';
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    if (!CHAIN) GG.n = Math.floor(panel && panel.beats ? panel.beats() : performance.now() / 500);
    if (P.gx_ggstyle !== GG.st0) { GG.st0 = P.gx_ggstyle; GG.style = GG.st0; }        // a choice made in the panel always wins
    if (P.gx_ggarea !== GG.ar0) { GG.ar0 = P.gx_ggarea; GG.area = GG.ar0; }
    if (GG.n !== GG.seen) {                                                            // a hit: the size jumps, the look switches
      const ev = Math.max(1, +P.gx_ggevery || 1), ch = P.gx_ggchance == null ? 1 : +P.gx_ggchance;   // Changes: every Nth hit, at a chance
      if (GG.seen !== -1 && ++GG.hc % ev === 0 && Math.random() < ch) {
        const j = gwv('gx_ggjump', 0); GG.mult = j > 0 ? Math.max(0.25, 1 - 0.5 * j + Math.random() * 1.5 * j) : 1;
        if (sw === 'style' || sw === 'both') { const o = GG_STYLES.filter((x) => x !== GG.style); GG.style = o[Math.floor(Math.random() * o.length)]; }
        if (sw === 'area' || sw === 'both') GG.area = GG.area === 'inset' ? 'full' : 'inset';
      }
      GG.seen = GG.n;
    }
    if (!(gwv('gx_ggjump', 0) > 0)) GG.mult = 1;
    const style = sw === 'style' || sw === 'both' ? GG.style : P.gx_ggstyle || 'lines', area = sw === 'area' || sw === 'both' ? GG.area : P.gx_ggarea || 'full';
    const now = performance.now() / 1000, dt = GG.t == null || isPaused() ? 0 : Math.min(0.1, now - GG.t); GG.t = now;
    const sp = gwv('gx_ggdrift', 0) * PR, an = gwv('gx_ggdir', 0) * Math.PI / 180;
    GG.ox += Math.cos(an) * sp * dt; GG.oy += Math.sin(an) * sp * dt;
    const ins = area === 'inset' ? gwv('gx_gginset', 48) * PR : 0, ax = ins, ay = ins, aw = w - 2 * ins, ah = h - 2 * ins;
    if (aw < 4 || ah < 4) return cv;
    const cs = Math.max(4, gwv('gx_ggsize', 80) * PR * GG.mult);
    let cx = cs, cy = cs;
    if (P.gx_ggfit === 'fit') { cx = aw / Math.max(1, Math.round(aw / cs)); cy = ah / Math.max(1, Math.round(ah / cs)); }
    const md = (a, n) => ((a % n) + n) % n, bx = ax + md(aw, cx) / 2, by = ay + md(ah, cy) / 2;   // the grid centred in its area
    const x0 = ax + md(bx - ax + GG.ox, cx), y0 = ay + md(by - ay + GG.oy, cy), xs = [], ys = [];
    for (let x = x0; x <= ax + aw + 0.5; x += cx) xs.push(x);
    for (let y = y0; y <= ay + ah + 0.5; y += cy) ys.push(y);
    const col = P.gx_ggcol || '#ffffff', lw = Math.max(0.5, gwv('gx_gglw', 1) * PR), mk = Math.max(0.5, gwv('gx_ggdot', 2.5) * PR);
    g.globalAlpha = Math.max(0, Math.min(1, gwv('gx_ggop', 0.6) * LAY.gg));
    g.strokeStyle = g.fillStyle = col; g.lineWidth = lw; g.lineCap = 'butt';
    g.save(); g.beginPath(); g.rect(ax, ay, aw, ah); g.clip();
    if (style === 'lines' || style === 'dotted') {
      if (style === 'dotted') { g.setLineDash([0.01, gwv('gx_gggap', 6) * PR + lw]); g.lineCap = 'round'; }
      g.beginPath();
      xs.forEach((x) => { g.moveTo(x, ay); g.lineTo(x, ay + ah); });
      ys.forEach((y) => { g.moveTo(ax, y); g.lineTo(ax + aw, y); });
      g.stroke(); g.setLineDash([]); g.lineCap = 'butt';
    } else if (style === 'dots') {
      g.beginPath();
      xs.forEach((x) => ys.forEach((y) => { g.moveTo(x + mk, y); g.arc(x, y, mk, 0, 6.2832); }));
      g.fill();
    } else {
      const a = mk * 2.5; g.beginPath();
      xs.forEach((x) => ys.forEach((y) => { g.moveTo(x - a, y); g.lineTo(x + a, y); g.moveTo(x, y - a); g.lineTo(x, y + a); }));
      g.stroke();
    }
    g.restore();
    if (P.gx_ggframe === 'on') { const f = Math.max(lw, 1); g.lineWidth = f; g.strokeRect(ax + f / 2, ay + f / 2, aw - f, ah - f); g.lineWidth = lw; }
    const tk = P.gx_ggticks || 'none';
    if (tk !== 'none') {                                     // ticks and numbers along the edges: outside an inset grid, inside a full one
      const tl = 6 * PR, out = ins > 0 ? -1 : 1, fs = gwv('gx_ggnum', 10) * PR;
      const ix = (x) => Math.round((x - bx - GG.ox) / cx), iy = (y) => Math.round((y - by - GG.oy) / cy), lab = (k) => String(((k % 100) + 100) % 100).padStart(2, '0');
      if (tk === 'ticks' || tk === 'both') {
        g.beginPath();
        xs.forEach((x) => { g.moveTo(x, ay); g.lineTo(x, ay + out * tl); g.moveTo(x, ay + ah); g.lineTo(x, ay + ah - out * tl); });
        ys.forEach((y) => { g.moveTo(ax, y); g.lineTo(ax + out * tl, y); g.moveTo(ax + aw, y); g.lineTo(ax + aw - out * tl, y); });
        g.stroke();
      }
      if (tk === 'numbers' || tk === 'both') {
        g.font = Math.round(fs) + 'px Menlo, Monaco, "Courier New", monospace';
        const gap = (tk === 'both' ? tl : 0) + 3 * PR;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        xs.forEach((x) => { if (x > ax + fs && x < ax + aw - fs) g.fillText(lab(ix(x)), x, ay + out * (gap + fs * 0.6)); });
        g.textAlign = out < 0 ? 'right' : 'left';
        ys.forEach((y) => { if (y > ay + fs && y < ay + ah - fs) g.fillText(lab(iy(y)), ax + out * gap, y); });
      }
    }
    g.globalAlpha = 1;
    return cv;
  }
  function ggPass(src, to, PR) {
    const e = eng, gl = e.gl, w = e.w, h = e.h, cv = ggDraw(w, h, PR);
    if (!e.ggT) { e.ggT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, e.ggT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
    gl.bindTexture(gl.TEXTURE_2D, e.ggT);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    pass(e, e.P.ggo, to, w, h, (T, u) => { T('uA', src); T('uB', e.ggT); gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uM, P.gx_ggblend === 'invert' ? 1 : 0); gl.uniform1f(u.uO, 1); });
  }
  /* [gallery] Type layer (2026-12-09): Word Field's words (kit/words.js) on a see-through canvas, laid into the picture at its place in
     the Layers order (first, under everything, until moved: so Datamosh, Grid and Glitch work on the words too). Its settings are Word
     Field's, renamed gx_ty_<key>; its hits (TY.n: lit steps / hits, or each beat when Always) bring a new look every gx_tyevery hits. */
  const TY = { eng: null, cv: null, n: 0, seen: -1, hc: 0, t: 0, def: null };
  const tyGet = (k) => { const v = P['gx_ty_' + k]; return v === undefined ? (TY.def || {})[k] : v; };
  function tyDraw(w, h, PR) {
    const WD = C.words; if (!WD) return null;
    const cv = TY.cv || (TY.cv = D.createElement('canvas'));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; if (TY.eng) TY.eng.resized(); }
    if (!TY.eng) {
      TY.eng = WD.engine({ canvas: cv, get: tyGet, set: (k, v) => panel.set('gx_ty_' + k, v), beats: () => (panel.beats ? panel.beats() : performance.now() / 500),
        inset: () => 0, clear: () => P.gx_tybg !== 'page' });
      TY.eng.dpr(PR); TY.eng.ready = true; TY.eng.cut(false); TY.seen = TY.n;
    }
    TY.eng.dpr(PR);
    if (!CHAIN) TY.n = Math.floor(panel && panel.beats ? panel.beats() : performance.now() / 500);
    if (TY.n !== TY.seen) { if (++TY.hc % Math.max(1, +P.gx_tyevery || 4) === 0) TY.eng.cut(false); TY.seen = TY.n; }
    const now = performance.now(), dt = TY.t ? Math.min(0.1, (now - TY.t) / 1000) : 0; TY.t = now;
    TY.eng.step(panel.beats ? panel.beats() : now / 500, dt, isPaused(), false);
    return cv;
  }
  function tyPass(src, to, PR) {
    const e = eng, gl = e.gl, w = e.w, h = e.h, cv = tyDraw(w, h, PR);
    if (!cv) { if (to) blit(src, to); return; }
    if (!e.tyT) { e.tyT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, e.tyT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
    gl.bindTexture(gl.TEXTURE_2D, e.tyT);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const op = Math.max(0, Math.min(1, (P.gx_tyop == null ? 1 : +P.gx_tyop) * LAY.type));
    pass(e, e.P.ggo, to, w, h, (T, u) => { T('uA', src); T('uB', e.tyT); gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uM, P.gx_tyblend === 'invert' ? 1 : 0); gl.uniform1f(u.uO, op); });
  }
  /* [gallery] Self displacement (2026-12-08): the picture pushes itself around by its own brightness.
     Brightness: each pixel is taken from a spot moved along Direction by how bright it is round there (Scale), bright one way, dark the other;
     Twist turns the direction with the brightness. Melt: the last frame drawn, pushed a little along Direction (brighter parts faster) and
     laid over the new one (Trail), so it runs and drips. Glass: moved along the slope of the brightness, like looking through ribbed glass.
     Fringe splits red and blue along the move. uA: mode, amount px, direction rad, scale px; uB: -, twist, trail, fringe. */
  const FS_SD = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex, uPrev;\nuniform vec2 uRes;\nuniform vec4 uA, uB;\nout vec4 o;\n' +
    'float L(sampler2D t, vec2 p){ return dot(texture(t,p).rgb,vec3(0.2126,0.7152,0.0722)); }\n' +
    'float Ls(sampler2D t, vec2 p, vec2 s){ return (L(t,p)*2.+L(t,p+vec2(s.x,0.))+L(t,p-vec2(s.x,0.))+L(t,p+vec2(0.,s.y))+L(t,p-vec2(0.,s.y)))/6.; }\n' +
    'vec3 fr(sampler2D t, vec2 p, vec2 d, float f){ return vec3(texture(t,p-d*(1.+f)).r,texture(t,p-d).g,texture(t,p-d*(1.-f)).b); }\n' +
    'vec2 dv(float a){ return vec2(cos(a),-sin(a)); }\n' +
    'float hN(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }\n' +
    'float vN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hN(i),hN(i+vec2(1.,0.)),f.x),mix(hN(i+vec2(0.,1.)),hN(i+1.),f.x),f.y); }\n' +
    'float fN(vec2 p){ return vN(p)*.6+vN(p*2.1+7.)*.3+vN(p*4.3+3.)*.1; }\n' +
    'void main(){ vec2 uv=gl_FragCoord.xy/uRes, px=1./uRes, s=px*max(uA.w,1.); float m=uA.x;\n' +
    '  if(m<0.5){ float l=Ls(uTex,uv,s); vec2 d=dv(uA.z+uB.y*6.2832*l)*(l-0.5)*2.*uA.y*px; o=vec4(fr(uTex,uv,d,uB.w),1.); return; }\n' +
    '  if(m<1.5){ float l=Ls(uPrev,uv,s); vec2 d=dv(uA.z+uB.y*6.2832*l)*(0.15+l)*uA.y*0.06*px; o=vec4(mix(texture(uTex,uv).rgb,fr(uPrev,uv,d,uB.w),uB.z),1.); return; }\n' +
    /* [gallery] Smoke (2026-12-20): the last frame carried along a slowly changing field of swirls (uB.x: its clock), a steady pull one way, and round the picture's own bright edges (Twist); the new frame is laid in where it is brighter, so light trails off like smoke */
    '  if(m>2.5){ vec2 q=gl_FragCoord.xy/(max(uA.w,1.)*24.); float tt=uB.x*0.15, e=0.35, n0=fN(q+vec2(0.,tt));\n' +
    '    vec2 cu=vec2(fN(q+vec2(0.,e+tt))-n0,n0-fN(q+vec2(e,tt)))/e;\n' +
    '    vec2 gp=vec2(Ls(uPrev,uv+vec2(s.x,0.),s)-Ls(uPrev,uv-vec2(s.x,0.),s),Ls(uPrev,uv+vec2(0.,s.y),s)-Ls(uPrev,uv-vec2(0.,s.y),s));\n' +
    '    vec2 d=(cu+dv(uA.z)*0.6+vec2(gp.y,-gp.x)*uB.y*8.)*uA.y*0.06*px;\n' +
    '    vec2 b=px*1.5, c=uv-d; vec3 pv=(fr(uPrev,uv,d,uB.w)*2.+texture(uPrev,c+vec2(b.x,0.)).rgb+texture(uPrev,c-vec2(b.x,0.)).rgb+texture(uPrev,c+vec2(0.,b.y)).rgb+texture(uPrev,c-vec2(0.,b.y)).rgb)/6.;\n' +
    '    o=vec4(max(texture(uTex,uv).rgb,pv*uB.z),1.); return; }\n' +
    '  vec2 g=vec2(Ls(uTex,uv+vec2(s.x,0.),s)-Ls(uTex,uv-vec2(s.x,0.),s),Ls(uTex,uv+vec2(0.,s.y),s)-Ls(uTex,uv-vec2(0.,s.y),s));\n' +
    '  o=vec4(fr(uTex,uv,g*uA.y*2.*px,uB.w),1.); }';
  /* [gallery] Mosaic › Outlines: a line grid lives on after its cut, until it has drawn, held and gone (Hold: until a new grid comes) */
  const mzBeats = () => (panel && panel.beats ? panel.beats() : performance.now() / 500);
  function mzLinesLive() {
    const c = typeof MZ !== 'undefined' && MZ.c; if (!c || !c.ln || !c.mos) return false;
    if (P.gx_mzlook !== 'lines' || P[gfxKey('mosaic')] === 'off') return false;
    if (CHAIN) { const s = cst(); if (s.off.includes('glitch')) return false; } else if (P.gx_glon !== 'on') return false;
    return c.ln.after === 'hold' || mzBeats() - c.ln.b0 < c.ln.life;
  }
  let sdUsed = false;
  function sdPass(src, PR) {               // into its own pair of textures (Melt reads the one it drew last frame); returns what it drew
    const e = eng, gl = e.gl, w = e.w, h = e.h;
    if (!e.sdA || e.sdA.w !== w || e.sdA.h !== h) { ['sdA', 'sdB'].forEach((k) => { if (e[k]) { gl.deleteFramebuffer(e[k].fb); gl.deleteTexture(e[k]); } }); e.sdA = tex(gl, w, h); e.sdB = tex(gl, w, h); e.sdLive = false; }
    const m = { melt: 1, glass: 2, smoke: 3 }[P.gx_sdmode] || 0, to = e.sdA, prev = e.sdB;
    if ((m === 1 || m === 3) && !e.sdLive) blit(src, prev);
    const dir = (gwv('gx_sddir', 90) + performance.now() / 1000 * gwv('gx_sdspeed', 0)) * Math.PI / 180;
    pass(e, e.P.sd, to, w, h, (T, u) => { T('uTex', src); T('uPrev', prev); gl.uniform2f(u.uRes, w, h);
      gl.uniform4f(u.uA, m, gwv('gx_sdamt', 24) * PR * LAY.disp, dir, gwv('gx_sdscale', 6) * PR);
      gl.uniform4f(u.uB, performance.now() / 1000 % 3600, gwv('gx_sdtwist', 0), Math.min(0.995, gwv('gx_sdfeed', 0.9)), gwv('gx_sdfringe', 0)); });
    e.sdA = prev; e.sdB = to; sdUsed = true;
    return to;
  }
  /* [gallery] Pixel sort (2026-12-10): along one direction the picture is cut into runs (where it is brighter, or darker, than the
     threshold; a run is at most Length long) and each run's pixels are put in order, dark to bright (or by hue), so it streaks.
     One pass: a pixel finds its run on a lattice of 33 steps at most (so every pixel of a run agrees on it), ranks the run's samples
     and takes the one whose rank is its own place in the run. uA: direction xy, step px, threshold; uB: mode (0 bright, 1 dark,
     2 all), by (0 brightness, 1 hue), amount, share of lines; uC: line height px, length variation, seed, cells. */
  const FS_PS = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex;\nuniform vec2 uRes;\nuniform vec4 uA, uB, uC;\nout vec4 o;\n' +
    'float hh(float n){ return fract(sin(n*91.345+uC.z*17.13)*43758.5453); }\n' +
    'float lum(vec3 c){ return dot(c,vec3(0.2126,0.7152,0.0722)); }\n' +
    'float key(vec3 c){ if(uB.y<0.5) return lum(c); float mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b)), d=mx-mn; if(d<1e-4) return 0.;\n' +
    '  return (mx==c.r ? mod((c.g-c.b)/d,6.) : mx==c.g ? (c.b-c.r)/d+2. : (c.r-c.g)/d+4.)/6.; }\n' +
    'bool tk(vec2 p, out vec3 c){ c=vec3(0.); if(p.x<0.||p.y<0.||p.x>uRes.x||p.y>uRes.y) return false; c=texture(uTex,p/uRes).rgb; float l=lum(c);\n' +
    '  return uB.x>1.5 ? true : uB.x<0.5 ? l>uA.w : l<uA.w; }\n' +
    'void main(){ vec2 p=gl_FragCoord.xy, d=uA.xy, n=vec2(-d.y,d.x); float s=uA.z; vec3 own=texture(uTex,p/uRes).rgb; o=vec4(own,1.);\n' +
    '  float row=floor(dot(p,n)/uC.x); vec3 c; if(hh(row)>uB.w||!tk(p,c)) return;\n' +
    '  float L=max(2.,floor(uC.w*mix(1.-uC.y,1.,hh(row+7.7)))), u=dot(p,d)/s+floor(hh(row+3.1)*L), i0=floor(u), lo=floor(i0/L)*L;\n' +
    '  vec2 b=p+d*((i0+0.5-u)*s); int at=int(i0-lo), a=at, e=at, top=int(L)-1; vec3 cs[33]; float ks[33];\n' +
    '  if(!tk(b,c)) return; cs[at]=c;\n' +
    '  for(int k=1;k<33;k++){ if(at-k<0||!tk(b-d*s*float(k),c)) break; cs[at-k]=c; a=at-k; }\n' +
    '  for(int k=1;k<33;k++){ if(at+k>top||!tk(b+d*s*float(k),c)) break; cs[at+k]=c; e=at+k; }\n' +
    '  if(e==a) return;\n' +
    '  for(int i=0;i<33;i++){ ks[i]=(i<a||i>e)?0.:key(cs[i]); }\n' +
    '  float r=clamp(u-lo-0.5-float(a),0.,float(e-a)); int k0=int(floor(r)), k1=min(k0+1,e-a); vec3 A=own, B=own;\n' +
    '  for(int i=0;i<33;i++){ if(i<a||i>e) continue; int rk=0; float ki=ks[i];\n' +
    '    for(int j=0;j<33;j++){ if(j<a||j>e) continue; if(ks[j]<ki||(ks[j]==ki&&j<i)) rk++; }\n' +
    '    if(rk==k0) A=cs[i]; if(rk==k1) B=cs[i]; }\n' +
    '  o=vec4(mix(own,mix(A,B,fract(r)),uB.z),1.); }';
  function psTex() { const e = eng; if (!e.psT || e.psT.w !== e.w || e.psT.h !== e.h) { if (e.psT) { e.gl.deleteFramebuffer(e.psT.fb); e.gl.deleteTexture(e.psT); } e.psT = tex(e.gl, e.w, e.h); } return e.psT; }   // without the chain: a texture of its own
  function psPass(src, to, PR) {
    const e = eng, gl = e.gl, w = e.w, h = e.h;
    const len = Math.max(2, gwv('gx_pslen', 160) * PR * Math.min(1.5, LAY.sort)), cells = Math.min(33, Math.round(len)), dir = gwv('gx_psdir', 90) * Math.PI / 180;
    pass(e, e.P.ps, to, w, h, (T, u) => { T('uTex', src); gl.uniform2f(u.uRes, w, h);
      gl.uniform4f(u.uA, Math.cos(dir), -Math.sin(dir), len / cells, gwv('gx_psthr', 0.45));
      gl.uniform4f(u.uB, { dark: 1, all: 2 }[P.gx_psmode] || 0, P.gx_psby === 'hue' ? 1 : 0, gwv('gx_psamt', 1), gwv('gx_psrows', 1));
      gl.uniform4f(u.uC, Math.max(1, gwv('gx_psrw', 2) * PR), gwv('gx_psvar', 0.5), gwv('gx_psseed', 0), cells); });
  }
  /* [gallery] Glow (2026-12-08): a bloom over the picture as it is at its place in the stack (on top of everything until moved).
     The parts brighter than Threshold (a soft knee of Softness) are taken at half size, halved six more times (dual Kawase, weighted
     against single bright pixels), then added back up, each size weighted round the Radius; the sum is added to the picture,
     times Amount and Tint. Half-float textures where the browser can draw into them. */
  const GW_N = 7, GW_HEAD = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex;\nuniform vec2 uRes, uPx;\nuniform vec4 uK;\nout vec4 o;\n';
  const FS_GWPRE = GW_HEAD + 'vec3 thr(vec3 c){ float b=max(c.r,max(c.g,c.b)); float s=clamp(b-uK.x+uK.y,0.,2.*uK.y); s=s*s/(4.*uK.y+1e-4); return c*max(s,b-uK.x)/max(b,1e-4); }\n' +
    'vec3 tap(vec2 p, float k, inout float n){ vec3 c=thr(texture(uTex,p).rgb); float w=k/(1.+max(c.r,max(c.g,c.b))); n+=w; return c*w; }\n' +
    'void main(){ vec2 p=gl_FragCoord.xy/uRes, h=uPx; float n=0.; vec3 s=tap(p,4.,n)+tap(p-h,1.,n)+tap(p+h,1.,n)+tap(p+vec2(h.x,-h.y),1.,n)+tap(p+vec2(-h.x,h.y),1.,n); o=vec4(s/n,1.); }';
  const FS_GWDOWN = GW_HEAD + 'void main(){ vec2 p=gl_FragCoord.xy/uRes, h=uPx; o=vec4((texture(uTex,p).rgb*4.+texture(uTex,p-h).rgb+texture(uTex,p+h).rgb+texture(uTex,p+vec2(h.x,-h.y)).rgb+texture(uTex,p+vec2(-h.x,h.y)).rgb)/8.,1.); }';
  const GW_UP = 'vec3 up(vec2 p, vec2 h){ return (texture(uTex,p+vec2(-2.*h.x,0.)).rgb+texture(uTex,p+vec2(2.*h.x,0.)).rgb+texture(uTex,p+vec2(0.,-2.*h.y)).rgb+texture(uTex,p+vec2(0.,2.*h.y)).rgb+' +
    '2.*(texture(uTex,p+h).rgb+texture(uTex,p-h).rgb+texture(uTex,p+vec2(h.x,-h.y)).rgb+texture(uTex,p+vec2(-h.x,h.y)).rgb))/12.; }\n';
  // uK.x: this size's weight, uK.y: 1 to add the smaller sizes' sum (0 for the smallest)
  const FS_GWUP = GW_HEAD + 'uniform sampler2D uB;\n' + GW_UP + 'void main(){ vec2 p=gl_FragCoord.xy/uRes; o=vec4(up(p,uPx*0.5)*uK.y+texture(uB,p).rgb*uK.x,1.); }';
  // uTex: the glow (half size), uB: the picture; uK.x amount, uC: tint
  const FS_GWMIX = GW_HEAD + 'uniform sampler2D uB;\nuniform vec3 uC;\n' + GW_UP + 'void main(){ vec2 p=gl_FragCoord.xy/uRes; o=vec4(texture(uB,p).rgb+up(p,uPx*0.5)*uC*uK.x,1.); }';
  function gwAlloc(e) {                    // the glow's sizes, made the first time it draws (and again when the picture's size changes)
    const gl = e.gl;
    if (e.gw) e.gw.d.concat(e.gw.u).forEach((t) => { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t); });
    if (e.gwF == null) e.gwF = !!gl.getExtension('EXT_color_buffer_float');
    const mk = (w, h) => {
      if (e.gwF) {
        const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        t.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) { t.w = w; t.h = h; return t; }
        gl.deleteFramebuffer(t.fb); gl.deleteTexture(t); e.gwF = false;
      }
      return tex(gl, w, h);
    };
    const d = [], u = [];
    for (let i = 0; i < GW_N; i++) { const w = Math.max(1, Math.ceil(e.w / Math.pow(2, i + 1))), h = Math.max(1, Math.ceil(e.h / Math.pow(2, i + 1))); d.push(mk(w, h)); u.push(mk(w, h)); }
    e.gw = { d, u, w: e.w, h: e.h };
  }
  const gwv = (k, d) => { const v = +P[k]; return isFinite(v) && P[k] !== '' && P[k] != null ? v : d; };
  /* [gallery] 2026-12-20 the finishing layers on the beat (Smear gx_sm, Rays gx_ry, Prism gx_pr, Glow gx_gw): <pre>kick = a kick at
     each beat that falls away again, <pre>jump = each beat its own random size and direction, held till the next, <pre>every = beats
     between them. bt(pre) gives { k: the kick now (0..Kicks), r(i): this beat's i-th random, -Jumps..Jumps }. Both default 0. */
  const BEVERY = [['0.5', '\u00bd beat'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar']];
  function bt(pre) {
    const kk = gwv(pre + 'kick', 0), jj = gwv(pre + 'jump', 0); if (!kk && !jj) return { k: 0, r: () => 0 };
    const b = (panel && panel.beats ? panel.beats() : performance.now() / 500) / (+P[pre + 'every'] || 1), n = Math.floor(b), f = b - n, s = pre.charCodeAt(3) * 7.1 + pre.charCodeAt(4) * 3.3;
    return { k: kk * Math.exp(-f * 4.5), r: (i) => { const x = Math.sin(n * 127.1 + i * 311.7 + s) * 43758.5453; return jj * ((x - Math.floor(x)) * 2 - 1); } };
  }
  const beatRows = (pre, what) => [{ type: 'sub', text: 'On the beat' },
    sl(pre + 'kick', 'Kicks', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'off'), 'Each beat ' + what + ' shoots out and falls back.'),
    sl(pre + 'jump', 'Jumps', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'off'), 'Each beat ' + what + ' takes a new random size and direction and holds it till the next.'),
    Object.assign(ch(pre + 'every', 'Every', '1', BEVERY, 'How often it kicks and jumps, in beats of the Tempo.'), { steps: false, when: (v) => +v[pre + 'kick'] > 0 || +v[pre + 'jump'] > 0 })];
  function gwPass(src, to, PR) {
    const e = eng, gl = e.gl, w = e.w, h = e.h;
    if (!e.gw || e.gw.w !== w || e.gw.h !== h) gwAlloc(e);
    const D2 = e.gw.d, U2 = e.gw.u, thr = gwv('gx_gwthr', 0.75), knee = Math.max(0.002, gwv('gx_gwknee', 0.5) * 0.5);
    const R = Math.max(1, gwv('gx_gwrad', 24) * PR), c = Math.log2(R) - 1;            // the size whose blur is about the Radius
    let wsum = 0; const wt = D2.map((_, i) => { const x = Math.exp(-0.5 * (i - c) * (i - c)); wsum += x; return x; });
    pass(e, e.P.gwpre, D2[0], D2[0].w, D2[0].h, (T, u) => { T('uTex', src); gl.uniform2f(u.uRes, D2[0].w, D2[0].h); gl.uniform2f(u.uPx, 1 / w, 1 / h); gl.uniform4f(u.uK, thr, knee, 0, 0); });
    for (let i = 1; i < GW_N; i++) { const a = D2[i - 1], b = D2[i];
      pass(e, e.P.gwdown, b, b.w, b.h, (T, u) => { T('uTex', a); gl.uniform2f(u.uRes, b.w, b.h); gl.uniform2f(u.uPx, 1 / a.w, 1 / a.h); }); }
    for (let i = GW_N - 1; i >= 0; i--) { const a = i === GW_N - 1 ? D2[i] : U2[i + 1], b = U2[i], k = wt[i] / wsum;
      pass(e, e.P.gwup, b, b.w, b.h, (T, u) => { T('uTex', a); T('uB', D2[i]); gl.uniform2f(u.uRes, b.w, b.h); gl.uniform2f(u.uPx, 1 / a.w, 1 / a.h); gl.uniform4f(u.uK, k, i === GW_N - 1 ? 0 : 1, 0, 0); }); }
    const tint = hexRGB(P.gx_gwtint || '#ffffff'), gb = bt('gx_gw'), amt = gwv('gx_gwamt', 0.5) * LAY.glow * (1 + 1.5 * gb.k) * (1 + 0.5 * gb.r(0));
    pass(e, e.P.gwmix, to, w, h, (T, u) => { T('uTex', U2[0]); T('uB', src); gl.uniform2f(u.uRes, w, h); gl.uniform2f(u.uPx, 1 / U2[0].w, 1 / U2[0].h); gl.uniform4f(u.uK, amt, 0, 0, 0); gl.uniform3f(u.uC, tint[0], tint[1], tint[2]); });
  }
  /* [gallery] Grain (2026-12-16): film grain over the finished picture, the one grain every page shares (pages keep none of their own
     from here on). The last layer, over Glow, until moved. Each grain is gx_gnsize px (x PR), soft between neighbours when larger than
     a pixel; grey or coloured (gx_gncol); new every frame, 24 times a second, or still (gx_gnmove); gx_gndark = how much of it shows
     in the dark parts (1: the same everywhere). Amount x the layer's level. */
  const FS_GN = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex;\nuniform vec2 uRes;\nuniform vec4 uK;\nuniform float uT;\nout vec4 o;\n' +
    'vec3 h3(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }\n' +
    'vec3 gr(vec2 p){ p+=uT*vec2(37.,17.); if(uK.y<=1.) return h3(floor(p)); p/=uK.y; vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);\n' +
    '  return mix(mix(h3(i),h3(i+vec2(1.,0.)),f.x),mix(h3(i+vec2(0.,1.)),h3(i+vec2(1.,1.)),f.x),f.y); }\n' +
    'void main(){ vec3 c=texture(uTex,gl_FragCoord.xy/uRes).rgb; vec3 n=gr(gl_FragCoord.xy)+gr(gl_FragCoord.xy+vec2(71.,113.))-1.;\n' +
    '  if(uK.z<0.5) n=vec3(n.x); if(uK.y>1.) n*=1.6; float l=dot(c,vec3(.299,.587,.114));\n' +
    '  o=vec4(clamp(c+n*uK.x*mix(smoothstep(0.,.35,l),1.,uK.w),0.,1.),1.); }';
  function gnPass(src, to, PR) {
    const e = eng, gl = e.gl, mv = P.gx_gnmove || 'frame', now = performance.now() / 1000;
    const t = mv === 'still' ? 0 : mv === 'film' ? Math.floor(now * 24) % 4096 : Math.floor(now * 240) % 4096;
    pass(e, e.P.gn, to, e.w, e.h, (T, u) => { T('uTex', src); gl.uniform2f(u.uRes, e.w, e.h);
      gl.uniform4f(u.uK, gwv('gx_gnamt', 0.35) * 0.4 * LAY.grain, Math.max(1, gwv('gx_gnsize', 1.5) * PR), P.gx_gncol === 'colour' ? 1 : 0, gwv('gx_gndark', 0.5)); gl.uniform1f(u.uT, t); });
  }
  /* [gallery] Prism (2026-12-17): the finished picture split into its colours, as through glass: 21 copies along a line (seven until 2026-12-19: on thin lines a wide spread showed them one by one), each
     weighted by the kit's one spectrum (C.glsl.spectrum, gallery.js), so edges fringe red to violet. Under Glow and Grain until moved.
     gx_pramt px (x PR x level), gx_prway line (along gx_prdir) / out (outward from the middle), gx_predge (how much more toward the
     picture's edges, like a lens). */
  const FS_PR = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex;\nuniform vec2 uRes;\nuniform vec4 uK;\nout vec4 o;\n' + C.glsl.spectrum + '\n' +
    'void main(){ vec2 p=gl_FragCoord.xy/uRes, c=p-0.5; c.x*=uRes.x/uRes.y; float r=length(c);\n' +
    '  vec2 d=uK.y>0.5?c/max(r,1e-4):vec2(cos(uK.z),sin(uK.z)); d*=uK.x*mix(1.,min(r*r*4.,2.),uK.w)/uRes;\n' +
    '  vec3 a=vec3(0.), w=vec3(0.); for(int i=0;i<21;i++){ float t=float(i)/20.; vec3 s=spectrum(t); a+=texture(uTex,p+d*(t-0.5)).rgb*s; w+=s; }\n' +
    '  o=vec4(a/w,1.); }';
  function prPass(src, to, PR) {
    const e = eng, gl = e.gl, B = bt('gx_pr'), mv = gwv('gx_prmove', 0), tt = performance.now() / 1000;
    pass(e, e.P.pr, to, e.w, e.h, (T, u) => { T('uTex', src); gl.uniform2f(u.uRes, e.w, e.h);
      gl.uniform4f(u.uK, gwv('gx_pramt', 24) * PR * LAY.prism * (1 + 2.5 * B.k) * (1 + 0.9 * B.r(0)) * (1 + mv * 0.5 * Math.sin(tt * 0.9)), P.gx_prway === 'out' ? 1 : 0, gwv('gx_prdir', 0) * Math.PI / 180 + B.r(1) * 1.6 + mv * 0.8 * Math.sin(tt * 0.53), gwv('gx_predge', 0)); });
  }
  /* [gallery] Smear and Rays (2026-12-19, for Light Leaks; any page can use them). Both take only the bright parts of the picture so far
     and lay them back over it as light (a screen), so the picture itself stays sharp underneath. Under Prism, Glow and Grain until moved.
     Smear: the bright parts dragged along a line, like a long exposure or a light leak. gx_smlen px (x PR), gx_smdir deg (90 = up),
     gx_smway both / one (dragged one way only), gx_smamt (x level), gx_smthr (how bright a part must be), gx_smtint, gx_smsoft (how fast it fades
     along its length), gx_smmove (it sways and breathes on its own).
     Rays: the bright parts streaked away from a point, like light through dust (god-rays). gx_rylen (share of the way to the point),
     gx_ryway out / in / both, gx_rytwist deg (the streaks curl round the point), gx_rycx / gx_rycy (the point, -1..1, 0 = the middle),
     gx_ryamt (x level), gx_rythr, gx_rytint, gx_rymove (the twist, length and point move on their own). */
  const FS_LK = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex, uB;\nuniform vec2 uRes;\nuniform vec4 uK, uL;\nuniform vec3 uC;\nout vec4 o;\n' +
    'float hh(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }\n' +
    'vec3 br(vec2 q){ vec3 x=texture(uTex,q).rgb; float l=max(x.r,max(x.g,x.b)); return x*smoothstep(uL.x-0.12,uL.x+0.12,l+0.001); }\n' +
    'vec3 lay(vec3 c, vec3 a){ return 1.-(1.-c)*exp(-a); }\n';
  // two passes each, so the steps never show: uL.w 0 = 32 even steps over the whole length (the bright parts only, into a texture of
  // its own), uL.w 1 = that texture spread over one step (12 taps, each pixel at its own offset) and laid over the picture
  const FS_SM = FS_LK +
    'void main(){ vec2 p=gl_FragCoord.xy/uRes, d=uK.yz*uK.x/uRes; float one=step(0.5,uL.y); vec3 a=vec3(0.);\n' +
    '  if(uL.w<0.5){ float ws=0.; for(int i=0;i<32;i++){ float t=(float(i)+0.5)/32., s=mix(t*2.-1.,t,one), w=pow(1.-abs(s),uL.z); a+=br(p-d*s)*w; ws+=w; } o=vec4(a/ws,1.); return; }\n' +
    '  float j=hh(gl_FragCoord.xy), st=mix(2.,1.,one)/32.; for(int i=0;i<12;i++){ a+=texture(uB,p-d*st*((float(i)+j)/12.-0.5)).rgb; }\n' +
    '  o=vec4(lay(texture(uTex,p).rgb,a/12.*uK.w*uC),1.); }';
  const FS_RY = FS_LK +
    'vec2 at(vec2 v, float s){ float an=uL.z*s, c=cos(an), n=sin(an); return vec2(v.x*c-v.y*n,v.x*n+v.y*c)*(1.-uK.x*s); }\n' +
    'void main(){ vec2 p=gl_FragCoord.xy/uRes, as=vec2(uRes.x/uRes.y,1.), v=(p-uK.yz)*as; float way=uL.y; vec3 a=vec3(0.);\n' +
    '  if(uL.w<0.5){ float ws=0.; for(int i=0;i<32;i++){ float t=(float(i)+0.5)/32., s=way>1.5?t*2.-1.:way>0.5?-t:t, w=1.-abs(s); w*=w; a+=br(uK.yz+at(v,s)/as)*w; ws+=w; } o=vec4(a/ws,1.); return; }\n' +
    '  float j=hh(gl_FragCoord.xy), st=(way>1.5?2.:1.)/32.; for(int i=0;i<12;i++){ a+=texture(uB,uK.yz+at(v,st*((float(i)+j)/12.-0.5))/as).rgb; }\n' +
    '  o=vec4(lay(texture(uTex,p).rgb,a/12.*uK.w*uC),1.); }';
  function lkTex() { const e = eng; if (!e.lkT || e.lkT.w !== e.w || e.lkT.h !== e.h) { if (e.lkT) { e.gl.deleteFramebuffer(e.lkT.fb); e.gl.deleteTexture(e.lkT); } e.lkT = tex(e.gl, e.w, e.h); } return e.lkT; }
  function smPass(src, to, PR) {
    const mv = gwv('gx_smmove', 0), tt = performance.now() / 1000 * 2.2, B = bt('gx_sm');   // Moves: the direction sways and the length breathes, slowly
    const e = eng, gl = e.gl, an = gwv('gx_smdir', 90) * Math.PI / 180 + mv * 0.3 * Math.sin(tt * 0.31) + B.r(1) * 0.45, am = gwv('gx_smamt', 1) * LAY.smear * (1 + 0.4 * B.k), tint = hexRGB(P.gx_smtint || '#ffffff'), mid = lkTex();
    const set = (k) => (T, u) => { T('uTex', src); T('uB', k ? mid : src); gl.uniform2f(u.uRes, e.w, e.h);
      gl.uniform4f(u.uK, gwv('gx_smlen', 240) * PR * (1 + mv * 0.45 * Math.sin(tt * 0.23 + 1)) * (1 + 1.6 * B.k) * (1 + 0.8 * B.r(0)), Math.cos(an), Math.sin(an), am * am * 10);
      gl.uniform4f(u.uL, gwv('gx_smthr', 0.3), P.gx_smway === 'one' ? 1 : 0, 0.5 + gwv('gx_smsoft', 0.5) * 3, k);
      gl.uniform3f(u.uC, tint[0], tint[1], tint[2]); };
    pass(e, e.P.sm, mid, e.w, e.h, set(0));   // the first pass must not have the texture it writes bound at all (uB = the picture): else the browser drops the draw and the smear keeps an old frame
    pass(e, e.P.sm, to, e.w, e.h, set(1));
  }
  function ryPass(src, to, PR) {
    const mv = gwv('gx_rymove', 0), tt = performance.now() / 1000 * 2.2, B = bt('gx_ry');   // Moves: the twist sways, the length breathes and the point wanders, slowly
    const e = eng, gl = e.gl, am = gwv('gx_ryamt', 1) * LAY.rays * (1 + 0.5 * B.k), tint = hexRGB(P.gx_rytint || '#ffffff'), way = P.gx_ryway || 'out', mid = lkTex();
    const set = (k) => (T, u) => { T('uTex', src); T('uB', k ? mid : src); gl.uniform2f(u.uRes, e.w, e.h);
      gl.uniform4f(u.uK, Math.min(1, gwv('gx_rylen', 0.5) * (1 + mv * 0.3 * Math.sin(tt * 0.27 + 2)) * (1 + 0.7 * B.k) * (1 + 0.5 * B.r(0))), 0.5 + gwv('gx_rycx', 0) * 0.5 + mv * 0.05 * Math.sin(tt * 0.13), 0.5 + gwv('gx_rycy', 0) * 0.5 + mv * 0.05 * Math.cos(tt * 0.11), am * am * 8);
      gl.uniform4f(u.uL, gwv('gx_rythr', 0.3), way === 'both' ? 2 : way === 'in' ? 1 : 0, gwv('gx_rytwist', 0) * Math.PI / 180 + mv * 0.8 * Math.sin(tt * 0.19) + B.r(1) * 1.1, k);
      gl.uniform3f(u.uC, tint[0], tint[1], tint[2]); };
    pass(e, e.P.ry, mid, e.w, e.h, set(0));   // as the smear: uB = the picture in the first pass
    pass(e, e.P.ry, to, e.w, e.h, set(1));
  }
  function layPass(src, to, id, PR) {
    const e = eng, gl = e.gl, w = e.w, h = e.h, deep = hexRGB(P.gx_gldeep), blue = hexRGB(P.gx_glblue), ice = hexRGB(P.gx_glice);
    id = LAYK[id] || id;
    pass(e, e.P.lay, to, w, h, (T, u) => { T('uTex', src); gl.uniform2f(u.uRes, w, h);
      gl.uniform4f(u.uA, id === 'rainbow' ? 0 : LAY.look, id === 'rainbow' ? LAY.rainbow * (+P.gx_glrbamt || DEFV.gx_glrbamt || 0.8) : LAY.flip, performance.now() / 1000, LAY.seed);
      gl.uniform4f(u.uB, +P.gx_glrbbands || 3, +P.gx_glrbdither || 0, +P.gx_glrbspeed || 0, +P.gx_glrbdark || 0);
      gl.uniform4f(u.uC, deep[0], deep[1], deep[2], +P.gx_glcrush || 0); gl.uniform4f(u.uD, blue[0], blue[1], blue[2], +P.gx_glneg || 0); gl.uniform4f(u.uE, ice[0], ice[1], ice[2], 1);
      gl.uniform4f(u.uF, LAY.flip >= 0.999 ? 0 : Math.max(8, Math.round(Math.min(w, h) / 6)), 0, 0, 0); });
  }
  const TKB = new Float32Array(256);
  function tkBlurPass(src, to, TB, PR) {
    const e = eng, gl = e.gl, w = e.w, h = e.h, R = TB.px * PR;
    let bl = src;
    if (R > 0.5) {                         // blurred small: half size, or a quarter for big blurs, then 13 taps each way
      const down = (a, b) => pass(e, e.P.copy, b, b.w, b.h, (T, u) => { T('uTex', a); gl.uniform2f(u.uRes, b.w, b.h); });
      const q = R >= 12, s = q ? 4 : 2; down(src, e.h1);
      let a = e.h1, b = e.h2;
      if (q) { down(e.h1, e.q1); a = e.q1; b = e.q2; }
      const r = R / s / 6;
      pass(e, e.P.tkb, b, b.w, b.h, (T, u) => { T('uTex', a); gl.uniform2f(u.uRes, b.w, b.h); gl.uniform2f(u.uDir, r / a.w, 0); });
      pass(e, e.P.tkb, a, a.w, a.h, (T, u) => { T('uTex', b); gl.uniform2f(u.uRes, a.w, a.h); gl.uniform2f(u.uDir, 0, r / b.h); });
      bl = a;
    }
    const n = Math.min(64, TB.boxes.length); TKB.fill(0);
    for (let i = 0; i < n; i++) { const b = TB.boxes[i]; TKB.set([b[0], b[1], b[2] * TB.win, b[3] * TB.win], i * 4); }
    pass(e, e.P.tkm, to, w, h, (T, u) => { T('uA', src); T('uB', bl); gl.uniform2f(u.uRes, w, h); gl.uniform4fv(u.uBox, TKB); gl.uniform1i(u.uN, n); gl.uniform4f(u.uK, Math.max(0.5, TB.soft * PR), TB.light, 0, 0); });
  }
  let HUD = null;                          // the tracker's own canvas (the kit's, or one a page hands over: Spectrogram's)
  const hudCanvas = () => { if (!HUD || !HUD.isConnected) HUD = Array.prototype.find.call(D.querySelectorAll('canvas'), (c) => c.__tk) || (HUD && HUD.isConnected ? HUD : null); return HUD; };
  function hudShow(on) { const h = hudCanvas(); if (h && h.__gxHid !== !on) { h.__gxHid = !on; h.style.visibility = on ? '' : 'hidden'; } }
  function tex(gl, w, h, nearest) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const f = nearest ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    t.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    t.w = w; t.h = h; return t;
  }
  function alloc(e, w, h, B) {
    const gl = e.gl;
    ['cur', 'prev', 'mA', 'mB', 'disp', 'hold', 'grd', 'gtx', 'mzo', 'lc', 'lp', 'fl', 'h1', 'h2', 'q1', 'q2'].forEach((k) => { if (e[k]) { gl.deleteFramebuffer(e[k].fb); gl.deleteTexture(e[k]); } });
    const bw = Math.ceil(w / B), bh = Math.ceil(h / B);
    e.cur = tex(gl, w, h); e.prev = tex(gl, w, h); e.mA = tex(gl, w, h, true); e.mB = tex(gl, w, h, true); e.disp = tex(gl, w, h); e.hold = tex(gl, w, h); e.grd = GRID ? tex(gl, w, h) : null; e.gtx = CHAIN ? tex(gl, w, h) : null; e.gtx2 = CHAIN ? tex(gl, w, h) : null; e.mzo = tex(gl, w, h);
    e.h1 = tex(gl, Math.ceil(w / 2), Math.ceil(h / 2)); e.h2 = tex(gl, e.h1.w, e.h1.h); e.q1 = tex(gl, Math.ceil(w / 4), Math.ceil(h / 4)); e.q2 = tex(gl, e.q1.w, e.q1.h);
    e.lc = tex(gl, bw, bh, true); e.lp = tex(gl, bw, bh, true); e.fl = tex(gl, bw, bh, true);
    e.w = w; e.h = h; e.B = B; e.cv.width = w; e.cv.height = h; e.prevLive = false; holdLive = false;
  }
  function pass(e, p, target, w, h, set) {
    const gl = e.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
    gl.viewport(0, 0, w, h); gl.useProgram(p); gl.bindVertexArray(e.vao);
    let unit = 0;
    set((name, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(p.u[name], unit); unit++; }, p.u, gl);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const blit = (from, to) => pass(eng, eng.P.copy, to, eng.w, eng.h, (T, u, gl) => { T('uTex', from); gl.uniform2f(u.uRes, eng.w, eng.h); });

  // Spectrogram's dmPass, on this layer's textures
  function dmPass(dt, inp) {          // [gallery] inp: the picture so far (the clean frame unless the chain puts something first)
    const e = eng, gl = e.gl, w = e.w, h = e.h, B = e.B;
    if (!e.prevLive) { blit(inp, e.prev); e.prevLive = true; }
    if (P.gx_dmon === 'on' && P.gx_dmwhen === 'always' && !DM.active) dmTrigger();
    let out = inp;
    if (DM.active) {
      DM.t += dt;
      const len = Math.max(0.1, P.gx_dmlen), always = P.gx_dmon === 'on' && P.gx_dmwhen === 'always';
      if (DM.held && !DM.release) DM.t = Math.min(DM.t, len * (1 - Math.max(0.001, P.gx_dmfade)) - 1e-3);   // held: stays moshing
      if (!always && DM.t >= len) DM.active = false;
      else {
        const first = DM.start;
        if (DM.start) { blit(e.prev, e.mA); DM.start = false; }      // the keyframe is dropped: the last clean frame lives on
        pass(e, e.P.lum, e.lc, e.lc.w, e.lc.h, (T, u) => { T('uSrc', inp); gl.uniform2f(u.uSrcRes, w, h); gl.uniform1f(u.uB, B); });
        pass(e, e.P.lum, e.lp, e.lp.w, e.lp.h, (T, u) => { T('uSrc', e.prev); gl.uniform2f(u.uSrcRes, w, h); gl.uniform1f(u.uB, B); });
        pass(e, e.P.flow, e.fl, e.fl.w, e.fl.h, (T) => { T('uCurL', e.lc); T('uPrevL', e.lp); });
        pass(e, e.P.mosh, e.mB, w, h, (T, u) => {
          T('uCur', inp); T('uPrev', e.prev); T('uMosh', e.mA); T('uFlow', e.fl);
          gl.uniform2f(u.uRes, w, h);
          gl.uniform4f(u.uP, dt > 0 && !first ? P.gx_dmgain : 0, dt > 0 && !first ? P.gx_dmres : 0, 1 - Math.pow(1 - P.gx_dmrefresh, dt), B);
          gl.uniform4f(u.uQ, Math.random() * 100, P.gx_dmstick, DM.epoch, 0);
        });
        [e.mA, e.mB] = [e.mB, e.mA];
        const fade = always ? 0 : Math.max(0.001, P.gx_dmfade) * len;
        const k = P.gx_dmamt * (always ? 1 : DM.s) * (always ? 1 : 1 - Math.min(1, Math.max(0, (DM.t - (len - fade)) / fade)));
        pass(e, e.P.mix, e.disp, w, h, (T, u) => { T('uA', inp); T('uB', e.mA); gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uK, k * k * (3 - 2 * k)); });
        out = e.disp;
      }
    }
    if (dt > 0) blit(inp, e.prev);                                    // this frame, clean, for the next step
    return out;
  }

  // Spectrogram's mosaic, negative panels and panel network
  const MZ = { tg: null, lumT: null, lumF: null, lum: null, lumAt: -9, cut: null, c: null, bytes: new Uint8Array(24 * 24 * 4),
    gx: new Float32Array(49), gy: new Float32Array(49), pan: new Float32Array(96), seg: new Float32Array(160), nd: new Float32Array(96) };
  const MZL = 24;
  /* a small copy of the picture, read back so the panels can favour its bright parts (at most about seven times a second) */
  function mzLum(src) {
    const gl = eng.gl;                                       // [gallery]
    if (!MZ.lumT) {
      MZ.lumT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, MZ.lumT);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, MZL, MZL, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      MZ.lumF = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, MZ.lumF);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, MZ.lumT, 0);
      MZ.lum = new Float32Array(MZL * MZL);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, MZ.lumF); gl.viewport(0, 0, MZL, MZL);
    const pr = { p: eng.P.copy, u: eng.P.copy.u }; gl.useProgram(pr.p); gl.bindVertexArray(eng.vao);   // [gallery] gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(pr.u.uTex, 0); gl.uniform2f(pr.u.uRes, MZL, MZL);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, MZL, MZL, gl.RGBA, gl.UNSIGNED_BYTE, MZ.bytes);
    let mx = 1;
    for (let i = 0; i < MZL * MZL; i++) { const v = MZ.bytes[i * 4] * 0.3 + MZ.bytes[i * 4 + 1] * 0.6 + MZ.bytes[i * 4 + 2] * 0.1; MZ.lum[i] = v; if (v > mx) mx = v; }
    for (let i = 0; i < MZL * MZL; i++) MZ.lum[i] /= mx;
    MZ.lumAt = (performance.now() / 1000);
  }
  let mzN = 0;                                                  // [gallery] mosaic cuts so far, for Alternate
  function mvEase(k, ov) { if (ov <= 0) return 1 - Math.pow(1 - k, 3); const s = ov * 2.5, q = k - 1; return 1 + (s + 1) * q * q * q + s * q * q; }
  /* [gallery] a negative panel on its way in: m = [how (1 wipes open, 2 lands, 3 flies in), which end, its turn 0-1]; k = 0..1 of its move */
  function panAt(r, m, k, ov, cw, chh) {
    if (!m || !m[0] || k >= 1) return r;
    if (k <= 0) return [0, 0, 0, 0];
    const e = mvEase(k, ov), [x0, y0, x1, y1] = r, up = (y1 - y0) * chh >= (x1 - x0) * cw;
    if (m[0] === 1) {
      if (up) return m[1] > 0 ? [x0, y0, x1, y0 + (y1 - y0) * e] : [x0, y1 - (y1 - y0) * e, x1, y1];
      return m[1] > 0 ? [x0, y0, x0 + (x1 - x0) * e, y1] : [x1 - (x1 - x0) * e, y0, x1, y1];
    }
    if (m[0] === 2) { const s = 1 + (1 - e) * 0.9, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = (x1 - x0) / 2 * s, hy = (y1 - y0) / 2 * s; return [cx - hx, cy - hy, cx + hx, cy + hy]; }
    const d = (1 - e) * (up ? (m[1] > 0 ? 1.02 - y0 : -y1 - 0.02) : (m[1] > 0 ? 1.02 - x0 : -x1 - 0.02));
    return up ? [x0, y0 + d, x1, y1 + d] : [x0 + d, y0, x1 + d, y1];
  }
  /* [gallery] the network drawn between the panels where they are now (nodes ride their panels; a panel not in yet has none) */
    function mzNet(c, cur, w, h) {
      if (!c.nf || !c.link) return { seg: c.seg, nd: c.nd };
      const on = cur.map((r) => r[2] - r[0] > 1e-5 && r[3] - r[1] > 1e-5), fr = (v) => v - Math.floor(v);
      const nodes = cur.map((r, i) => [fr(r[0] + (r[2] - r[0]) * c.nf[i][0]) * w, fr(r[1] + (r[3] - r[1]) * c.nf[i][1]) * h]);
      const seg = [], nd = [];
      c.link.forEach((l) => { if (!on[l[0]]) return; const a = nodes[l[0]]; if (l[1] < 0) seg.push([a[0], a[1], a[0] + l[2], l[3]]); else if (on[l[1]]) seg.push([a[0], a[1], nodes[l[1]][0], nodes[l[1]][1]]); });
      if (c.nd.length) nodes.forEach((a, i) => { if (on[i]) nd.push([a[0], a[1], c.ndz, 0]); });
      return { seg, nd };
    }
  function mzMake(Q, w, h, px) {
    const R = Math.random, c = { seed: R() * 97, pan: [], seg: [], nd: [], link: [] };
    const C = c.C = Math.max(2, Math.min(48, Math.round(Q.gx_mzcols))), Rw = c.R = Math.max(2, Math.min(48, Math.round(C * h / w)));
    const edges = (arr, n) => {                                  // uneven: some columns are slabs, some slivers
      const ws = []; let s = 0;
      for (let i = 0; i < n; i++) { const v = Math.exp((R() - 0.5) * 3.4 * Q.gx_mzuneven); ws.push(v); s += v; }
      let acc = 0; arr.fill(1); for (let i = 0; i < n; i++) { arr[i] = acc / s; acc += ws[i]; } arr[n] = 1;
    };
    edges(MZ.gx, C); edges(MZ.gy, Rw);
    c.mos = R() < Q.gx_mzmos;
    const f = MZ.lum ? Q.gx_mzfollow : 0;
    const lumAt = (u, v) => MZ.lum[Math.min(MZL - 1, Math.floor(v * MZL)) * MZL + Math.min(MZL - 1, Math.floor(u * MZL))];
    if (R() < Q.gx_mzpan) {
      const n = Math.min(24, Math.max(1, Math.round(Q.gx_mzpn * (0.5 + R())))), occ = new Uint8Array(C * Rw);
      for (let p = 0; p < n; p++) {
        let best = null, bs = -1;
        for (let t = 0; t < 7; t++) {
          const up = Q.gx_mzbias === 'vertical' || (Q.gx_mzbias === 'mixed' && R() < 0.5), len = 1 + Math.floor(R() * Math.max(1, Q.gx_mzplen));
          const i = Math.floor(R() * C), j = Math.floor(R() * Rw), i1 = up ? i : Math.min(C - 1, i + len - 1), j1 = up ? Math.min(Rw - 1, j + len - 1) : j;
          let free = true;
          for (let a = i; a <= i1 && free; a++) for (let b = j; b <= j1; b++) if (occ[b * C + a]) { free = false; break; }
          if (!free) continue;
          const u = (MZ.gx[i] + MZ.gx[i1 + 1]) / 2, v = (MZ.gy[j] + MZ.gy[j1 + 1]) / 2, s = R() * (1 - f) + (f > 0 ? lumAt(u, v) : 0) * f + R() * 0.02;
          if (s > bs) { bs = s; best = [i, j, i1, j1, up]; }
        }
        if (!best) continue;
        const [i, j, i1, j1, up] = best;
        for (let a = i; a <= i1; a++) for (let b = j; b <= j1; b++) occ[b * C + a] = 1;
        let x0 = MZ.gx[i], x1 = MZ.gx[i1 + 1], y0 = MZ.gy[j], y1 = MZ.gy[j1 + 1];
        const k = 0.35 + 0.65 * R(), off = R() * (1 - k);          // a slab is often narrower than its cells
        if (up) { const d = x1 - x0; x0 += d * off; x1 = x0 + d * k; } else { const d = y1 - y0; y0 += d * off; y1 = y0 + d * k; }
        c.pan.push([x0, y0, x1, y1]);
      }
    }
    if (c.pan.length > 1 && R() < Q.gx_mznet) {                      // lines between the panels, as the tracking network joins its targets
      const nf = c.nf = c.pan.map(() => [0.2 + 0.6 * R(), 0.2 + 0.6 * R()]), nodes = c.pan.map((r, i) => [(r[0] + (r[2] - r[0]) * nf[i][0]) * w, (r[1] + (r[3] - r[1]) * nf[i][1]) * h]);   // [gallery] where on its panel each node sits
      const seen = new Set(), k = Math.max(1, Math.round(Q.gx_mzlk));
      nodes.forEach((a, ai) => {
        const near = nodes.map((b, bi) => [Math.hypot(a[0] - b[0], a[1] - b[1]), bi]).filter((x) => x[1] !== ai).sort((x, y) => x[0] - y[0]).slice(0, k);
        near.forEach(([, bi]) => { const key = Math.min(ai, bi) + ':' + Math.max(ai, bi); if (!seen.has(key) && c.seg.length < 40) { seen.add(key); c.seg.push([a[0], a[1], nodes[bi][0], nodes[bi][1]]); c.link.push([ai, bi]); } });
      });
      nodes.forEach((a, ai) => { if (R() < Q.gx_mzoff && c.seg.length < 40) { const dx = (R() - 0.5) * w * 0.35, ey = R() < 0.7 ? -20 : h + 20; c.seg.push([a[0], a[1], a[0] + dx, ey]); c.link.push([ai, -1, dx, ey]); } });
      c.nd = nodes.map((a) => [a[0], a[1], 2.2 * px, 0]); c.ndz = 2.2 * px;
    }
    if (Q.gx_mzlook === 'lines') {                                 // [gallery] Outlines: how it draws and goes, kept with the grid (it outlives its cut)
        const n = (k, d0) => { const v = +Q[k]; return isFinite(v) && Q[k] !== '' && Q[k] != null ? v : d0; };
        const L = c.ln = { after: Q.gx_mzlafter || 'erase', draw: n('gx_mzldraw', 1), stag: n('gx_mzlstag', 0.5), hold: n('gx_mzlhold', 1), out: n('gx_mzlout', 1), b0: mzBeats() };
        L.life = L.stag + L.draw + L.hold + (L.after === 'hold' ? 0 : L.out);
        c.q = {}; for (const k in Q) if (k.startsWith('gx_mz')) c.q[k] = Q[k];
      }
      mzN++;                                                       // [gallery] Where and moves (drawn last: the draws above stay as they were)
    const WHm = (k) => { const v = Q[k] || 'all'; return v === 'inside' ? 1 : v === 'outside' ? 2 : v === 'swap' ? 2 - (mzN % 2) : v === 'alt' ? (R() < 0.5 ? 1 : 2) : 0; };
    c.wm = WHm('gx_mzwhere'); c.wp = WHm('gx_mzpanwhere');
    const MVP = { cut: 0, wipe: 1, land: 2, fly: 3 };
    const dSign = R() < 0.5 ? -1 : 1, dv = +Q.gx_mzdriftvar || 0;   // [gallery] Panels drift: along its length, picture sizes a second
      c.dr = c.pan.map((r) => { const up = (r[3] - r[1]) * h >= (r[2] - r[0]) * w, sp = (+Q.gx_mzdrift || 0) * 0.15 * (1 - dv * R()), sg = Q.gx_mzdriftway === 'same' ? dSign : (R() < 0.5 ? -1 : 1); return [sp * sg, up ? 1 : 0]; });
      c.mv = c.pan.map(() => [Q.gx_mzmove === 'mix' ? 1 + Math.floor(R() * 3) : (MVP[Q.gx_mzmove] || 0), R() < 0.5 ? -1 : 1, R()]);
    return c;
  }
  function mzPass(eg, src, out) {                         // [gallery] this layer's textures
    const gl = eg.gl;
    let Q = gfxMask(P);
    const LL = mzLinesLive(), between = !Glitch.state.cut || !LIVE.glitch;   // [gallery] an outline grid still drawing, holding or going; no cut showing now
    if (LL && (between || !(Q.gx_mzmos > 0 || Q.gx_mzpan > 0) || mzBeats() - MZ.c.ln.b0 < MZ.c.ln.life - (MZ.c.ln.after === 'hold' ? 0 : MZ.c.ln.out))) Q = Object.assign(Object.create(Q), MZ.c.q, { keep: 1 });   // it goes on as it was made
    else if (!(Q.gx_mzmos > 0 || Q.gx_mzpan > 0)) { MZ.c = null; MZ.cut = null; return src; }
    const I = Glitch.state.I;                                       // the build opens these in stages, like the other layers
    if (I < 0.9999) { const g = (t) => (I < t - 1e-4 ? 0 : Math.min(1, 0.35 + 0.65 * (I - t) / Math.max(1 - t, 0.01))), Q2 = Object.create(Q); Q2.mzpan = Q.gx_mzpan * g(0.3); Q2.mzmos = Q.gx_mzmos * g(0.6); Q = Q2; }
    const cw = eg.w, chh = eg.h, px = cw / Math.max(1, eg.src.clientWidth || W.innerWidth);
    let mipped = false;
    const mip = () => { if (mipped) return; mipped = true; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); };
    const unmip = () => { if (!mipped) return; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); };
    const cut = Glitch.state.cut;
    if ((cut !== MZ.cut && !Q.keep) || !MZ.c) {
      MZ.cut = cut;
      if (Q.gx_mzfollow > 0 && Q.gx_mzpan > 0 && (performance.now() / 1000) - MZ.lumAt > 0.14) { mip(); mzLum(src); }
      MZ.c = mzMake(Q, cw, chh, px); MZ.c.t0 = performance.now() / 1000;
    }
    const c = MZ.c;
    if (!c.mos && !c.pan.length) { unmip(); return src; }
    mip();
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb); gl.viewport(0, 0, cw, chh); gl.bindVertexArray(eg.vao);
    const pr = { p: eg.P.mz, u: eg.P.mz.u }; gl.useProgram(pr.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(pr.u.uTex, 0);
    gl.uniform2f(pr.u.uRes, cw, chh);
    gl.uniform1fv(pr.u.uGX, MZ.gx); gl.uniform1fv(pr.u.uGY, MZ.gy);
    gl.uniform4f(pr.u.uA, c.C, c.R, c.seed, c.ln ? 0 : Q.gx_mzfollow);   // [gallery] outlines keep their layout: not read from the moving picture
      const ln = c.ln, lw = Math.max(1, (+Q.gx_mzlw || 1) * px);
      gl.uniform4f(pr.u.uO, ln ? 1 : 0, ln ? mzBeats() - ln.b0 : 0, ln ? Math.max(0.01, ln.draw) : 1, ln ? ln.stag : 0);
      gl.uniform4f(pr.u.uO2, ln ? { erase: 0, hold: 1, fade: 2 }[ln.after] || 0 : 0, ln ? ln.hold : 0, ln ? Math.max(0.01, ln.out) : 1, lw);
      gl.uniform4f(pr.u.uO3, Q.gx_mzlop == null ? 0.9 : +Q.gx_mzlop, 0, 0, 0);
    gl.uniform4f(pr.u.uM, c.mos ? 1 : 0, Q.gx_mzcover, Q.gx_mzsub, Q.gx_mzdepth);
    gl.uniform4f(pr.u.uM2, Q.gx_mzsplit, Q.gx_mzsubdir === 'vertical' ? 1 : Q.gx_mzsubdir === 'horizontal' ? 2 : 0, Q.gx_mzout, Q.gx_mzlift);
    gl.uniform4f(pr.u.uP, between ? 0 : c.pan.length, Q.gx_mzneg, Q.gx_mzdim, Q.gx_mzgrid);   // [gallery] between cuts only the outlines stay
    MZ.pan.fill(0);                                              // [gallery] panels move in, one after another with Stagger
    const mT = Math.max(0.02, +Q.gx_mzmovet || 0.35), mAge = performance.now() / 1000 - (c.t0 || 0), mSt = +Q.gx_mzstagger || 0;
    const cur = c.pan.map((r, i) => {                            // [gallery] its move in, then its drift (round and round the picture)
      const k = (mAge - mSt * mT * 2 * (c.mv && c.mv[i] ? c.mv[i][2] : 0)) / mT, q = panAt(r, c.mv && c.mv[i], k, +Q.gx_mzmoveover || 0, cw, chh).slice(), d = c.dr && c.dr[i];
      if (d && d[0] && q[2] > q[0]) { const a = d[1] ? 1 : 0; let o = d[0] * mAge; q[a] += o; q[a + 2] += o; if (k >= 1) { o = Math.floor(q[a]); q[a] -= o; q[a + 2] -= o; } }
      return q;
    });
    cur.forEach((q, i) => MZ.pan.set(q, i * 4)); gl.uniform4fv(pr.u.uPan, MZ.pan);
    const net = mzNet(c, cur, cw, chh);
    const F = Glitch.state.fr;                                   // [gallery] Where: the glitch frame as drawn
    gl.uniform4fv(pr.u.uF, F ? [F[0], F[1], F[2], F[3], F[5], F[4], F[6], 0, F[7], F[8], F[9], F[10] || 0] : new Float32Array(12));
    gl.uniform4f(pr.u.uW, between && !F ? 0 : c.wm || 0, c.wp || 0, c.dr && c.dr.some((d) => d[0]) ? 1 : 0, 0);
    MZ.seg.fill(0); net.seg.forEach((r, i) => MZ.seg.set(r, i * 4)); gl.uniform4fv(pr.u.uSeg, MZ.seg);
    MZ.nd.fill(0); net.nd.forEach((r, i) => MZ.nd.set(r, i * 4)); gl.uniform4fv(pr.u.uNd, MZ.nd);
    if (between) { net.seg = []; net.nd = []; }
      gl.uniform4f(pr.u.uN, net.seg.length, Math.max(1, (P.tk_linkw == null ? 1 : P.tk_linkw) * px), P.tk_linkop == null ? 0.75 : P.tk_linkop, P.tk_dash === 'dashed' ? 1 : P.tk_dash === 'dotted' ? 2 : 0);   // [gallery] the Tracker tab's lines
    gl.uniform4f(pr.u.uN2, net.nd.length, 0, 0, 0);
    gl.uniform3fv(pr.u.uTc, hexRGB(P.tk_col || '#ffffff')); gl.uniform3fv(pr.u.uIce, hexRGB(P.gx_glice));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    unmip();
    return out;
  }

  // [gallery] glitch effects that can leave the Glitch box: their places in the cut's uniforms (Q[i].xyzw = 4i..4i+3)
  const SOLO = { warp: [56, 57, 58, 59, 60, 61, 75], smear: [62, 63, 64], split: [65], strips: [66, 67, 68] };
  const SOLO_QUIET = [4, 5, 6, 9, 10, 11, 15, 20, 26, 27, 28, 29, 30, 69, 74];   // the frame's looks, edge, texture, bars, lines, letterbox, white, shift, slices, rainbow
  const soloBuf = { main: new Float32Array(128), one: new Float32Array(128) };
  function soloU(u, solo, only) {          // only = null: the Glitch box without the effects that have their own; else just that effect on the picture as it is
    const v = only ? soloBuf.one : soloBuf.main; v.set(u);
    solo.forEach((id) => { if (id !== only) (SOLO[id] || []).forEach((i) => { v[i] = 0; }); });
    if (only) { SOLO_QUIET.forEach((i) => { v[i] = 0; }); Object.keys(SOLO).forEach((id) => { if (id !== only && !solo.includes(id)) SOLO[id].forEach((i) => { v[i] = 0; }); }); }
    return v;
  }
  // straight after the experiment's frame
  function frame() {                       // [gallery] with a chain, the layer draws with the chain's values on top of the panel's
    if (!CHAIN || !panel) return frameInner();
    const P0 = P; P = chainTick(P0);
    try { return frameInner(); } finally { P = P0; }
  }
  function frameInner() {
    const t = performance.now(), rawDt = lastT ? Math.min(0.25, (t - lastT) / 1000) : 1 / 60; lastT = t;
    updatePads();
    const paused = !!isPaused();
    const src0 = (eng && eng.src.isConnected) ? eng.src : findCanvas();
    if (!src0 || !src0.width) return;
    const PR = src0.width / Math.max(1, src0.clientWidth || W.innerWidth);
    const beats = panel.beats ? panel.beats() : t / 500;
    const GQ = Glitch.frame(P, rawDt, beats, src0.width, src0.height, PR, paused);
    let GRon = false;
    if (GRID) { const dt = paused ? 0 : rawDt; gridClocks(dt); gridTick(dt, beats); gridHold(dt); GRon = P.gx_gron === 'on' && (P.gx_grwhen === 'always' || GR.env > 0.002); }
    LIVE.mosh = DM.active; LIVE.grid = GRon; LIVE.glitch = !!GQ;
    const TB = C.tracker && C.tracker.blur ? C.tracker.blur() : null;   // [gallery] Tracker › Outside the boxes
    if (!CHAIN) { LAY.glow = P.gx_gwon === 'on' ? 1 : 0; LAY.disp = P.gx_sdon === 'on' ? 1 : 0; LAY.sort = P.gx_pson === 'on' ? 1 : 0; LAY.gg = P.gx_ggon === 'on' ? 1 : 0; LAY.type = P.gx_tyon === 'on' ? 1 : 0; LAY.grain = P.gx_gnon === 'on' ? 1 : 0; LAY.prism = P.gx_pron === 'on' ? 1 : 0; LAY.smear = P.gx_smon === 'on' ? 1 : 0; LAY.rays = P.gx_ryon === 'on' ? 1 : 0; }   // [gallery] Glow, Self displacement: without the chain, their own switches
    const LAYon = (CHAIN && (LAY.rainbow > 0 || LAY.flip > 0)) || LAY.glow > 0 || LAY.grain > 0 || LAY.prism > 0 || LAY.smear > 0 || LAY.rays > 0 || LAY.disp > 0 || LAY.sort > 0 || LAY.gg > 0 || LAY.type > 0;
    if (!GQ && !DM.active && !GRon && !TB && !LAYon && !mzLinesLive()) { hudShow(true); if (eng) { if (eng.cv.style.visibility !== 'hidden') eng.cv.style.visibility = 'hidden'; eng.prevLive = false; eng.sdLive = false; } return; }
    if (!eng) { if (failed) return; try { eng = engine(); } catch (e) { console.error(e); failed = true; } if (!eng) return; }
    eng.src = src0;
    const gl = eng.gl, B = +P.gx_dmblock || 16;
    if (eng.w !== src0.width || eng.h !== src0.height || eng.B !== B) alloc(eng, src0.width, src0.height, B);
    const w = eng.w, h = eng.h;
    gl.bindTexture(gl.TEXTURE_2D, eng.cur);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src0);
    // [gallery] the effects in the chain's order (Spectrogram's: mosh, grid, glitch); the last one draws straight to the screen
    let order = CHAIN ? chainOrder() : ['ltype'].concat(CHAIN_DEF.filter((x) => GRID || x !== 'grid'));   // [gallery] without the chain, Type goes under everything
    // [gallery] the Tracker layer: laid into the picture only when a layer after it draws this frame; else its canvas stays on top
    const tki = order.indexOf('tracker'), act = (x) => (x === 'mosh' ? DM.active : x === 'grid' ? GRon : x === 'lrb' ? LAY.rainbow > 0 : x === 'lflip' ? LAY.flip > 0 : x === 'lglow' ? LAY.glow > 0 : x === 'lgrain' ? LAY.grain > 0 : x === 'lprism' ? LAY.prism > 0 : x === 'lsmear' ? LAY.smear > 0 : x === 'lrays' ? LAY.rays > 0 : x === 'ldisp' ? LAY.disp > 0 : x === 'lsort' ? LAY.sort > 0 : x === 'lgg' ? LAY.gg > 0 : x === 'ltype' ? LAY.type > 0 : x === 'glitch' ? !!GQ || mzLinesLive() : !!GQ);
    const under = tki >= 0 && !!hudCanvas() && order.slice(tki + 1).some(act);
    if (tki >= 0) order = order.slice(0, tki).concat(TB ? ['tkblur'] : [], under ? ['tracker'] : [], order.slice(tki + 1));   // the blur goes where the Tracker sits, under its boxes
    else if (TB) order = order.concat(['tkblur']);
    if (!CHAIN) order = order.concat(['ldisp', 'lsort', 'lgg', 'lsmear', 'lrays', 'lprism', 'lglow', 'lgrain']);                        // [gallery] without the chain, Self displacement then Glow are drawn last
    hudShow(!under);
    const solo = order.filter((x) => x.startsWith('fx:')).map((x) => x.slice(3)), nextT = (x) => (x === eng.gtx ? eng.gtx2 : eng.gtx);
    let src = eng.cur, drawn = false; sdUsed = false;
    order.forEach((fx, i) => {
      const last = i === order.length - 1;
      if (fx === 'mosh') src = dmPass(paused ? 0 : rawDt, src);
      else if (fx === 'tkblur') { const to = last ? null : nextT(src); tkBlurPass(src, to, TB, PR); if (to) src = to; else drawn = true; }
      else if (fx === 'tracker') {
        const hc = hudCanvas(), to = nextT(src);
        if (!eng.hud) { eng.hud = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, eng.hud); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
        gl.bindTexture(gl.TEXTURE_2D, eng.hud);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, hc);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        const s0 = src; pass(eng, eng.P.over, to, w, h, (T, u) => { T('uA', s0); T('uB', eng.hud); gl.uniform2f(u.uRes, w, h); });
        src = to;
      }
      else if (fx === 'grid') { if (GRon) { if (P.gx_grstyle === 'slices') src = slicesPass(eng, src, eng.grd); else {
        const p0 = P; P = Object.create(p0); P.gx_grrot = 0; P.gx_grwrot = 0; P.gx_grrand = 0;   // [gallery] rotation and random motion are gone from the grid
        try { src = gridPass(eng, src, eng.grd); } finally { P = p0; } } } }
      else if (fx === 'glitch' && GQ) {
        src = mzPass(eng, src, eng.mzo);                                       // mosaic, negative panels and their network, before the cut tears the picture
        if (GQ.grab || !holdLive) { blit(src, eng.hold); holdLive = true; }      // a frame to hold for the cut
        const to = last || !eng.gtx ? null : nextT(src), s0 = src, U = solo.length ? soloU(GQ.u, solo, null) : GQ.u;
        pass(eng, eng.P.glitch, to, w, h, (T, u) => { T('t0', s0); T('t1', eng.hold); gl.uniform2f(u.uRes, w, h); gl.uniform4fv(u.Q, U); });
        if (to) src = to; else drawn = true;
      } else if (fx === 'glitch' && mzLinesLive()) {                       // [gallery] no cut now, but the mosaic's outlines are still drawing or going
        src = mzPass(eng, src, eng.mzo);
      } else if (fx === 'ldisp') {                                             // [gallery] Self displacement over the picture so far
        if (!(LAY.disp > 0)) return;
        src = sdPass(src, PR);
      } else if (fx === 'lsort') {                                             // [gallery] Pixel sort over the picture so far
        if (!(LAY.sort > 0)) return;
        const to = last ? null : eng.gtx ? nextT(src) : psTex(); psPass(src, to, PR);
        if (to) src = to; else drawn = true;
      } else if (fx === 'ltype') {                                             // [gallery] Type: the words over the picture so far
        if (!(LAY.type > 0)) return;
        const to = last || !eng.gtx ? null : nextT(src); tyPass(src, to, PR);
        if (to) src = to; else drawn = true;
      } else if (fx === 'lgg') {                                               // [gallery] Grid lines over the picture so far
        if (!(LAY.gg > 0)) return;
        const to = last || !eng.gtx ? null : nextT(src); ggPass(src, to, PR);
        if (to) src = to; else drawn = true;
      } else if (fx === 'lglow') {                                             // [gallery] Glow: a bloom over the picture so far
        if (!(LAY.glow > 0)) return;
        const to = last || !eng.gtx ? null : nextT(src); gwPass(src, to, PR);
        if (to) src = to; else drawn = true;
      } else if (fx === 'lsmear' || fx === 'lrays') {                        // [gallery] Smear, Rays: the bright parts of the picture so far, dragged out as light
        const sm = fx === 'lsmear'; if (!((sm ? LAY.smear : LAY.rays) > 0)) return;
        const to = last || !eng.gtx ? null : nextT(src); (sm ? smPass : ryPass)(src, to, PR);
        if (to) src = to; else drawn = true;
      } else if (fx === 'lprism') {                                            // [gallery] Prism: the picture so far split into its colours
        if (!(LAY.prism > 0)) return;
        const to = last || !eng.gtx ? null : nextT(src); prPass(src, to, PR);
        if (to) src = to; else drawn = true;
      } else if (fx === 'lgrain') {                                            // [gallery] Grain: film grain over the picture so far
        if (!(LAY.grain > 0)) return;
        const to = last || !eng.gtx ? null : nextT(src); gnPass(src, to, PR);
        if (to) src = to; else drawn = true;
      } else if (fx === 'lrb' || fx === 'lflip') {                            // [gallery] a layer: over the whole picture, cut or no cut
        const id = fx; if (!(LAY[LAYK[id]] > 0)) return;
        const to = last ? null : nextT(src); layPass(src, to, id, PR);
        if (to) src = to; else drawn = true;
      } else if (fx.startsWith('fx:') && GQ) {                                 // [gallery] a glitch effect in a box of its own: the same cut, only that effect
        const to = last ? null : nextT(src), s0 = src, U = soloU(GQ.u, solo, fx.slice(3));
        pass(eng, eng.P.glitch, to, w, h, (T, u) => { T('t0', s0); T('t1', eng.hold); gl.uniform2f(u.uRes, w, h); gl.uniform4fv(u.Q, U); });
        if (to) src = to; else drawn = true;
      }
    });
    if (!drawn) pass(eng, eng.P.copy, null, w, h, (T, u) => { T('uTex', src); gl.uniform2f(u.uRes, w, h); });
    eng.sdLive = sdUsed;
    eng.cv.style.visibility = 'visible';
  }

  /* ------------------------------------------------ pads */
  let padsEl = null, padState = '';
  function updatePads() {
    updateChain();
    if (!padsEl) return;
    const on = (f) => Object.keys(G.presses).some((k) => G.presses[k].feat === f) || (f === 'mosh' ? DM.active : G.now() < G.until && G.feat === f);
    const s = FEATS.map((f) => (on(f[0]) ? '1' : '0')).join('');
    if (s === padState) return;
    padState = s;
    padsEl.querySelectorAll('.gx-pad').forEach((b, i) => b.setAttribute('aria-pressed', String(s[i] === '1')));
  }
  /* ------------------------------------------------ [gallery] the effect chain: a library of effects, each its own box with a one-bar pattern
     The stages (Datamosh, Grid, Glitch) are drawn in the chain's order; the glitch's own effects sit together in the Glitch box,
     in a fixed order (they are drawn in one go). Each box has 16 steps, a sixteenth note each: off, or a level 1-3. A lit step
     brings that effect in for the step (a glitch effect: a new cut with only the lit effects; Datamosh: a mosh starts; Grid:
     shown while its steps are lit). What a level means is each effect's own (LV). Pads, keys and kicks still play on top. */
  const NSTEP = 16, LVF = [0, 0.35, 0.65, 1];
  const LV = {   // c: chance = level; one: chance 1 while lit; s: the user's value scaled by the level
    edge: { s: ['gx_gledge'], h: 'glow' }, letterbox: { s: ['gx_glbox'], h: 'size' },
    slices: { one: ['gx_glsplit'], s: ['gx_glslices'], h: 'how many' }, shift: { c: ['gx_glshift'], h: 'how often' },
    strips: { one: ['gx_glhsl'], s: ['gx_glhslpx'], h: 'shift' }, lines: { c: ['gx_glhlines'], h: 'how often' },
    bars: { one: ['gx_glstretch'], s: ['gx_glbandw'], h: 'width' },   // the bands over the picture (not the Bars look, which fills a side)
    warp: { one: ['gx_glwarp'], s: ['gx_glwarpamt'], h: 'depth' }, smear: { one: ['gx_glsmear'], s: ['gx_glsmearpx'], h: 'length' },
    split: { one: ['gx_glcsplit'], s: ['gx_glcsplitpx'], h: 'distance' }, rainbow: { one: ['gx_glrb'], s: ['gx_glrbamt'], h: 'strength' },
    blocks: { c: ['gx_glblocks'], h: 'how often' }, stipple: { s: ['gx_glstip'], h: 'amount' }, grain: { s: ['gx_glgrain'], h: 'amount' },
    mosaic: { one: ['gx_mzmos'], s: ['gx_mzcover'], h: 'coverage' }, panels: { one: ['gx_mzpan'], s: ['gx_mzpn'], h: 'how many' },
    pnet: { c: ['gx_mznet'], h: 'how often' }, flip: { h: 'how much is flipped' }, lrb: { h: 'strength' }, lflip: { h: 'how much is flipped' }, ldisp: { h: 'amount' }, lsort: { h: 'how long the streaks' }, lgg: { h: 'how strong' }, ltype: { h: 'how strong' }, lglow: { h: 'amount' }, lgrain: { h: 'amount' }, lprism: { h: 'how far apart' }, lsmear: { h: 'how strong' }, lrays: { h: 'how strong' },
    mosh: { s: ['gx_dmamt'], h: 'amount' }, grid: { s: ['gx_gramt'], h: 'mix' },
  };
  /* [gallery] Colour flip: Spectrogram's treatments (each cut picks a look for the inside and the outside of the frame) as one effect.
     Its looks are chips; when it plays, each cut draws one of the lit looks, with equal odds. Its level: how much of the picture flips. */
  const FLIP_LOOKS = [['crush', 'Crushed dark', 'gx_glwcrush'], ['neg', 'Negative', 'gx_glwneg'], ['blue', 'Blue', 'gx_glwblue'], ['black', 'Black', 'gx_glwblack'],
    ['white', 'White', 'gx_glwwhite'], ['held', 'Held frame', 'gx_glwheld'], ['outline', 'Outline only', 'gx_gloutline']];
  const FLIP_IDS = FLIP_LOOKS.map((x) => x[0]), FLIP_DEF = ['crush', 'neg', 'blue', 'black'];
  // [gallery] the glitch's effects by family: each family is a tab of its own (its settings), and a row of chips under the Glitch layer
  const FAMS = [['Frame', ['edge', 'letterbox', 'slices', 'shift']], ['Colour flip', ['flip']],
    ['Bars', ['bars', 'lines']], ['Warp', ['warp', 'smear', 'split', 'strips']], ['Rainbow', ['rainbow']],
    ['Texture', ['blocks', 'stipple', 'grain']], ['Mosaic', ['mosaic', 'panels', 'pnet']]];
  const famTab = (fam) => 'cfx-gl-' + fam.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const famOf = (id) => (FAMS.find((f) => f[1].includes(id)) || ['Frame'])[0];
  const GFX_IDS = GFX.map((g) => g[0]);
  const CHIP_IDS = GFX_IDS.map((x) => (FLIP_IDS.includes(x) ? 'flip' : x)).filter((x, i, a) => a.indexOf(x) === i);   // the effects as chips: the looks are one
  const fxName = (id) => (id === 'mosh' ? 'Datamosh' : id === 'grid' ? 'Grid' : id === 'lrb' ? 'Rainbow' : id === 'lflip' ? 'Colour flip' : id === 'lglow' ? 'Glow' : id === 'lgrain' ? 'Grain' : id === 'lprism' ? 'Prism' : id === 'lsmear' ? 'Smear' : id === 'lrays' ? 'Rays' : id === 'ldisp' ? 'Self displacement' : id === 'lsort' ? 'Pixel sort' : id === 'lgg' ? 'Grid lines' : id === 'ltype' ? 'Type' : id === 'flip' ? 'Colour flip' : (GFX.find((g) => g[0] === id) || [, id])[1]);
  /* [gallery] how each effect plays: Off, Always (at its level), Steps (its one-bar pattern) or Hits (for a while after each of its hits:
     a sound hit, one of the page's own events, the beat or the bar). The one rule for Datamosh, Grid and every glitch effect. */
  const MODES = [['off', 'Off'], ['always', 'Always'], ['steps', 'Steps'], ['hits', 'Hits']];
  let HITS = [['beat', 'Beat'], ['bar', 'Bar']];                 // filled in by createPanel: the page's own events and the sound's
  const defHit = () => (['snd-kick', 'kick', 'beat'].find((e) => HITS.some((h) => h[0] === e)) || 'beat');
  const CH_DEF = { fx: ['bars', 'rainbow', 'slices'], m: { mosh: 'off', grid: 'steps', bars: 'steps', rainbow: 'steps', slices: 'steps' }, lv: {}, src: {}, draw: FLIP_DEF,
    p: { mosh: '0000000000000000', grid: '0000000033330000', bars: '3000002000003000', rainbow: '0000300000000020', slices: '0010000010001000' }, off: [] };
  const DEFV = {};                                   // each control's default, for a level when the control itself is at 0
  let chainSt = null, chainRaw = null, chainOrd = null, chainStep = -1, chainHits = {}, chainQ = null;
  const chainClk = { ph: 0, b: null, t: 0, bs: 0, bt: null, br: null, rk: null, sig: '' };       // bs: where the build started (Restart build)
  const pat = (s, id) => { const v = String(s.p[id] || ''); return Array.from({ length: NSTEP }, (_, i) => Math.max(0, Math.min(3, +v[i] || 0))); };
  const obj = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {}), arr = (a) => (Array.isArray(a) ? a : []);
  function cst() {                                   // the chain's state, read from gx_pat (and kept tidy; older states brought up to date)
    const raw = P.gx_pat;
    if (raw === chainRaw && chainSt && chainOrd === P.gx_chain) return chainSt;
    let s = null; try { s = JSON.parse(raw); } catch (e) {}
    if (!s || typeof s !== 'object') s = JSON.parse(JSON.stringify(CH_DEF));
    s.p = obj(s.p); s.off = arr(s.off); s.lv = obj(s.lv); s.src = obj(s.src); s.was = obj(s.was);
    const fresh = !s.m || typeof s.m !== 'object'; s.m = obj(s.m);
    let fx = arr(s.fx).filter((x) => !s.off.includes(x));
    // the colour treatments were effects of their own: now they are the looks of one Colour flip, its pattern all of theirs
    const tr = fx.filter((x) => FLIP_IDS.includes(x));
    if (tr.length) {
      if (!Array.isArray(s.draw)) s.draw = tr;
      const p = pat(s, 'flip'); tr.forEach((x) => pat(s, x).forEach((v, i) => { p[i] = Math.max(p[i], v); })); s.p.flip = p.join('');
      tr.forEach((x) => { delete s.p[x]; if (!s.m.flip && s.m[x]) s.m.flip = s.m[x]; delete s.m[x]; });
      fx = fx.filter((x) => !FLIP_IDS.includes(x)).concat(['flip']);
    }
    s.fx = fx.filter((x, i, a) => CHIP_IDS.includes(x) && a.indexOf(x) === i).sort((a, b) => CHIP_IDS.indexOf(a) - CHIP_IDS.indexOf(b));
    s.draw = arr(s.draw).filter((x, i, a) => FLIP_IDS.includes(x) && a.indexOf(x) === i);
    if (fresh) {                                     // before Plays: a layer in the order played its steps; Datamosh and Grid had switches of their own
      const o = String(P.gx_chain || '').split(',');
      ['mosh', 'grid'].forEach((st) => { s.m[st] = o.includes(st) && !s.off.includes(st) ? 'steps' : 'off'; });
      if (s.m.grid === 'off' && P.gx_gron === 'on' && P.gx_grwhen === 'always') s.m.grid = 'always';
      if (s.m.mosh === 'off' && P.gx_dmon === 'on') s.m.mosh = P.gx_dmwhen === 'always' ? 'always' : P.gx_dmwhen === 'kick' ? 'hits' : 'off';
      if (P.gx_chain && !o.includes('glitch') && !s.off.includes('glitch')) s.off.push('glitch');
    }
    s.fx.forEach((x) => { if (!/^(always|steps|hits)$/.test(s.m[x])) s.m[x] = 'steps'; });
    // [gallery] a Rainbow or Colour flip that was its own layer (the 'Own layer' step, 2026-12-07) is that layer now
    arr(s.solo).forEach((x) => { const L = x === 'rainbow' ? 'lrb' : x === 'flip' ? 'lflip' : null; if (!L) return;
      s.m[L] = s.m[x] || 'steps'; if (s.p[x]) s.p[L] = s.p[x]; if (s.lv[x]) s.lv[L] = s.lv[x]; if (s.src[x]) s.src[L] = s.src[x];
      s.fx = s.fx.filter((y) => y !== x); s.solo = s.solo.filter((y) => y !== x); });
    ['mosh', 'grid'].concat(LAYERS).forEach((x) => { if (!/^(off|always|steps|hits)$/.test(s.m[x])) s.m[x] = 'off'; });
    s.off = s.off.filter((x, i, a) => x === 'glitch' && a.indexOf(x) === i);
    s.solo = arr(s.solo).filter((x, i, a) => SOLO[x] && s.fx.includes(x) && a.indexOf(x) === i);
    chainRaw = raw; chainOrd = P.gx_chain; chainSt = s; return s;
  }
  function cset(s) { chainSt = null; panel.set('gx_pat', JSON.stringify({ fx: s.fx, m: s.m, lv: s.lv, src: s.src, draw: s.draw, p: s.p, off: s.off, solo: s.solo || [], was: s.was || {} })); }
  const mode = (s, id) => (id === 'mosh' || id === 'grid' || LAYERS.includes(id) ? s.m[id] || 'off' : s.fx.includes(id) ? s.m[id] || 'steps' : 'off');
  const level = (s, id) => Math.max(1, Math.min(3, Math.round(+s.lv[id] || 2)));
  const srcOf = (s, id) => (Array.isArray(s.src[id]) ? s.src[id] : [defHit()]);
  /* [gallery] the layers: Datamosh, Grid, Glitch and the Tracker (when the page has one), and the glitch effects in a box of their own.
     gx_chain holds their order (all of them; one missing sits at the end). A layer draws whenever it is playing: by its own Plays, or by hand
     (pads, keys, the page's own moshes); Off only means the layers never start it. The Tracker's switch is the tracker's own. */
  const STAGES = ['mosh', 'grid', 'glitch'];
  let TRK = null;                                    // the tracker's on/off key: tk_on (the kit's), trk (Spectrogram's own), or none
  function chainAll() {
    const s = cst(), known = ['mosh', 'glitch'].concat(GRID ? ['grid'] : []).concat(LAYERS, TRK ? ['tracker'] : []).concat(s.solo.map((x) => 'fx:' + x));
    const o = String(P.gx_chain || '').split(',').map((x) => (x === 'fx:rainbow' ? 'lrb' : x === 'fx:flip' ? 'lflip' : x)).filter((x, i, a) => known.includes(x) && a.indexOf(x) === i);
    const LAY2 = LAYERS.filter((x) => x !== 'lglow' && x !== 'lgrain' && x !== 'lprism' && x !== 'lsmear' && x !== 'lrays' && x !== 'lgg' && x !== 'ltype');
    LAY2.forEach((x) => { if (!o.includes(x)) { const g = Math.max(o.indexOf('glitch'), ...LAY2.map((y) => o.indexOf(y))); o.splice(g < 0 ? o.length : g + 1, 0, x); } });   // [gallery] the layers sit after Glitch until moved
    s.solo.forEach((x) => { if (!o.includes('fx:' + x)) { const g = o.indexOf('glitch'); o.splice(g < 0 ? o.length : g + 1, 0, 'fx:' + x); } });   // a box of its own sits after the Glitch box
    STAGES.forEach((x) => { if (known.includes(x) && !o.includes(x)) o.push(x); });
    if (TRK && !o.includes('tracker')) o.push('tracker');
    if (!o.includes('lgg')) { const gi = o.indexOf('lglow'); o.splice(gi < 0 ? o.length : gi, 0, 'lgg'); }   // [gallery] Grid lines on top too, under Glow
    if (!o.includes('lprism')) { const gi = Math.min(...['lglow', 'lgrain'].map((x) => (o.indexOf(x) < 0 ? o.length : o.indexOf(x)))); o.splice(gi, 0, 'lprism'); }   // [gallery] Prism on top too, under Glow and Grain
    ['lsmear', 'lrays'].forEach((x) => { if (!o.includes(x)) o.splice(o.indexOf('lprism'), 0, x); });   // [gallery] Smear then Rays, just under Prism: the light is dragged out first, then split and made to glow
    if (!o.includes('lglow')) { const gi = o.indexOf('lgrain'); o.splice(gi < 0 ? o.length : gi, 0, 'lglow'); }   // [gallery] Glow sits on top of everything (under Grain) until moved
    if (!o.includes('lgrain')) o.push('lgrain');         // [gallery] Grain is the very last: it lies over the glow too
    if (!o.includes('ltype')) o.unshift('ltype');        // [gallery] Type goes under everything until moved: the other layers work on the words
    return o;
  }
  function stageOn(st) {                             // how the layer is shown: on (it may play) or off
    const s = cst();
    if (st === 'tracker') return !!TRK && P[TRK] === 'on';
    if (st === 'glitch' || st.startsWith('fx:')) return !s.off.includes('glitch');
    return mode(s, st) !== 'off';
  }
  function chainOrder() {                            // what the overlay goes through: every layer (each draws only while it plays), the Tracker while it is on
    if (!CHAIN) return CHAIN_DEF.filter((x) => GRID || x !== 'grid');
    return chainAll().filter((x) => x !== 'tracker' || stageOn(x));
  }
  function writeOrder(o) { panel.set('gx_chain', o.join(',')); }
  // hits: the panel's events (a sound hit, the page's own) as they come, the beat and the bar from the step clock
  const hitQ = [], hitAt = {}, hitL = {}, hitS = {};               // hitS: how strong the hit was (a sound hit: how loud), 0..1
  function hitEv(ev, sg) { if (CHAIN && panel && !isPaused() && hitQ.length < 64) hitQ.push([ev, sg == null || !isFinite(sg) ? 1 : Math.max(0, Math.min(1, +sg))]); }
  const withQ = (fn) => { const p0 = P; if (CHAIN && chainQ) P = chainQ; try { return fn(); } finally { P = p0; } };
  // every frame: the step, the hits, and the values the layer draws with this frame (the panel's own, with the chain's on top)
  function chainTick(P0) {
    const s = cst(), beats = panel.beats ? panel.beats() : performance.now() / 500, t = performance.now() / 1000;
    if (chainClk.b == null) { chainClk.ph = beats * 4 * (+P0.gx_chspeed || 1); chainClk.bs = Math.floor(chainClk.ph / NSTEP) * NSTEP; chainClk.b = beats; chainClk.t = t; }
    const dt = Math.max(0, Math.min(0.25, t - chainClk.t)), db = Math.max(0, beats - chainClk.b); chainClk.t = t; chainClk.b = beats;
    if (!isPaused()) chainClk.ph += P0.gx_chsync === 'free' ? dt * (+P0.gx_chrate || 6) : db * 4 * (+P0.gx_chspeed || 1);
    const ph = chainClk.ph, abs = Math.floor(ph), i = ((abs % NSTEP) + NSTEP) % NSTEP, newStep = i !== chainStep; chainStep = i;
    const Q = Object.create(P0), set = (k, v) => { Q[k] = v; };
    GFX.forEach(([id, , zero]) => { set(gfxKey(id), 'on'); Object.assign(Q, zero); });
    // Rhythm › Build: over that many patterns the effects come in one by one (in the Glitch box's order) and grow, then it starts again
    const bl = Math.round(+P0.gx_chbuild || 0);
    let bf = 1; if (bl > 0) { const k = Math.floor((ph - chainClk.bs) / NSTEP); bf = ((((k % bl) + bl) % bl) + 1) / bl; }
    const nIn = Math.max(1, Math.ceil(bf * s.fx.length)), grow = 0.4 + 0.6 * bf, len = Math.max(1, Math.round(+P0.gx_chlen || 1));
    // this frame's hits: the events since the last frame, and the beat and bar
    const bt = Math.floor(ph / 4), br = Math.floor(ph / NSTEP);
    if (chainClk.bt != null && bt !== chainClk.bt) hitQ.push(['beat', 1]);
    if (chainClk.br != null && br !== chainClk.br) hitQ.push(['bar', 1]);
    const newBeat = chainClk.bt != null && bt !== chainClk.bt;
    chainClk.bt = bt; chainClk.br = br;
    const evs = hitQ.splice(0), fresh = {};
    ['mosh'].concat(GRID ? ['grid'] : [], LAYERS, s.fx).forEach((id) => {
      const m = mode(s, id);
      if (m === 'steps' && newStep) { const l = pat(s, id)[i]; if (l) { hitAt[id] = abs; hitL[id] = l; hitS[id] = 1; fresh[id] = 1; } }
      if (m === 'hits' && evs.length) { const src = srcOf(s, id), my = evs.filter((e) => src.includes(e[0])); if (my.length) { hitAt[id] = ph; hitL[id] = level(s, id); hitS[id] = Math.max(...my.map((e) => e[1])); fresh[id] = 1; } }
    });
    // what plays now, at what level: Always all the time; Steps and Hits for Hit lasts steps after each lit step or hit
    const liveS = (id) => (mode(s, id) === 'always' ? 1 : hitS[id] == null ? 1 : hitS[id]);   // the strength of what lit it
    const live = (id) => { const m = mode(s, id); if (m === 'always') return level(s, id); if ((m === 'steps' || m === 'hits') && hitAt[id] != null && ph < hitAt[id] + len && ph >= hitAt[id]) return hitL[id] || 0; return 0; };
    const gOn = !s.off.includes('glitch'), lit = [];
    s.fx.forEach((id, k) => { if (!gOn || k >= nIn) return; const l = live(id); if (l) lit.push([id, l]); });
    // [gallery] Rainbow and Colour flip as their own layers: no cut, their level is how strong (rainbow) or how much flips; a new look on each step or hit
    LAY.rainbow = 0; LAY.flip = 0; LAY.glow = 0; LAY.grain = 0; LAY.prism = 0; LAY.smear = 0; LAY.rays = 0; LAY.disp = 0; LAY.sort = 0; LAY.gg = 0; LAY.type = 0;
    if (fresh.lgg || (mode(s, 'lgg') === 'always' && newBeat)) GG.n++;            // [gallery] Grid lines: its hits
    if (fresh.ltype || (mode(s, 'ltype') === 'always' && newBeat)) TY.n++;        // [gallery] Type: its hits
    LAYERS.forEach((L) => {
      const l = live(L); if (!l) return; const id = LAYK[L];
      LAY[id] = LVF[l] * grow * liveS(L);
      if (id === 'flip') {
        const rr2 = P0.gx_chreroll || 'beat', k2 = rr2 === 'never' ? 0 : Math.floor(ph / (rr2 === 'step' ? 1 : rr2 === 'bar' ? NSTEP : 4));
        if (fresh.lflip || LAY.rk == null || (mode(s, 'lflip') === 'always' && k2 !== LAY.rk)) {
          const looks = (s.draw.length ? s.draw : FLIP_DEF).map((x) => ({ crush: 1, neg: 2, blue: 3, black: 4, white: 5 })[x]).filter(Boolean);
          LAY.look = looks.length ? looks[Math.floor(Math.random() * looks.length)] : 2; LAY.seed = Math.floor(Math.random() * 997);
        }
        LAY.rk = k2;
      }
    });
    const pads = G.active();
    if (!pads) lit.forEach(([id, l]) => {
      const f = LVF[l] * grow * liveS(id), L = LV[id] || {};
      if (id === 'flip') {                             // Colour flip: the lit looks, equal odds; the picture as it is less often as the level grows
        const looks = s.draw.length ? s.draw : FLIP_DEF, n = looks.filter((x) => x !== 'outline').length;
        looks.forEach((x) => { const k = FLIP_LOOKS.find((y) => y[0] === x)[2]; set(k, x === 'outline' ? Math.min(1, f / looks.length) : 1); });
        set('gx_glwsrc', n * 0.5 * (1 - f) / Math.max(f, 0.05));
        return;
      }
      (L.one || []).forEach((k) => set(k, 1)); (L.c || []).forEach((k) => set(k, f)); (L.s || []).forEach((k) => set(k, f * def(k)));
    });
    // pads, keys and bursts play everything: every glitch effect on, at its own settings (or its default where that is off), cutting on the steps
    if (pads) GFX.forEach(([id, , zero]) => { set(gfxKey(id), 'on'); Object.keys(zero).forEach((k) => set(k, P0[k] > 0 ? P0[k] : DEFV[k] || 0)); });
    set('gx_glhold', 1); set('gx_glfreeze', 'off');           // cuts come only from the layers (or pads), never by the Cuts settings
    set('gx_glbuild', 'full');                                 // the levels (and Rhythm › Build) are the intensity
    set('gx_glon', lit.length || pads ? 'on' : 'off');
    // a new cut: an effect lit by a step or a hit, the playing set changing, or (Always ones) Rhythm › Always-on changes
    const sig = lit.map((x) => x.join('')).join(','), rr = P0.gx_chreroll || 'beat';
    const rk = rr === 'never' ? 0 : Math.floor(ph / (rr === 'step' ? 1 : rr === 'bar' ? NSTEP : 4));
    const cut = pads ? newStep : lit.length > 0 && (lit.some(([id]) => fresh[id]) || sig !== chainClk.sig || (rk !== chainClk.rk && lit.some(([id]) => mode(s, id) === 'always')));
    chainClk.sig = sig; chainClk.rk = rk;
    // Datamosh: Always never clears; Steps and Hits start a mosh, which runs for its own Length. By hand (pads, M) it moshes whatever its Plays says
    const mm = mode(s, 'mosh');
    set('gx_dmon', 'on'); set('gx_dmwhen', mm === 'always' ? 'always' : 'hand');
    if (mm === 'always') hitL.mosh = level(s, 'mosh');
    if (hitL.mosh) set('gx_dmamt', LVF[hitL.mosh] * grow * def('gx_dmamt'));   // a mosh started by a hit is as strong as the hit (DM.s)
    // Grid: Always and lit steps hold it in; a hit brings it in and out (its In, Hold and Out)
    let gl = 0;
    if (GRID) {
      const gm = mode(s, 'grid'); gl = live('grid');
      set('gx_gron', 'on'); set('gx_grwhen', 'hold'); GR.want = (gm === 'always' || gm === 'steps') && gl > 0;
      if (hitL.grid || gl) chainClk.grA = LVF[gl || hitL.grid] * grow * liveS('grid');
      if (hitL.grid || gl || GR.env > 0.002) set('gx_gramt', chainClk.grA || 1);   // its Level is its mix (Mix is hidden here); going out at the level it had
    }
    chainQ = Q;
    const prevP = P; P = Q;
    try {
      if (cut) Glitch.fire();
      if (fresh.mosh && !DM.active) dmTrigger(false, liveS('mosh'));
      if (GRID && fresh.grid && mode(s, 'grid') === 'hits' && GR.env <= 0.002) gridIn();
      // the grid's 'kicks' (Hit surge, Reshuffle on hits, Breathing on hits): its lit steps and hits, or every beat when it plays Always
      if (GRID && (fresh.grid || (mode(s, 'grid') === 'always' && newStep && abs % 4 === 0))) { GS.kAge = 0; GS.kS = fresh.grid ? liveS('grid') : 1; gridKick(); }   // each hit plays In, Hold and Out to the end: hits while it is in don't hold it longer, so it always goes
    } finally { P = prevP; }
    const hits = {}; lit.forEach(([id]) => { hits[id] = 1; }); if (DM.active) hits.mosh = 1; if (GRID && (gl || GR.env > 0.002)) hits.grid = 1; if (LAY.rainbow > 0) hits.lrb = 1; if (LAY.flip > 0) hits.lflip = 1; if (LAY.glow > 0) hits.lglow = 1; if (LAY.grain > 0) hits.lgrain = 1; if (LAY.prism > 0) hits.lprism = 1; if (LAY.smear > 0) hits.lsmear = 1; if (LAY.rays > 0) hits.lrays = 1; if (LAY.disp > 0) hits.ldisp = 1; if (LAY.sort > 0) hits.lsort = 1; if (LAY.gg > 0) hits.lgg = 1; if (LAY.type > 0) hits.ltype = 1;
    chainHits = hits;
    return Q;
  }

  const def = (k) => (P[k] > 0 ? P[k] : DEFV[k] || 0);

  /* [gallery] the chain's three views, drawn with the kit's own pieces (dots and words, the small switch, square steps):
     Layers (chainEl): the order, and what is in it. Rhythm › Sequencer (seqEl): how each thing in the layers plays.
     Colour flip › Looks (looksEl): which looks a Colour flip cut picks from. */
  // [gallery] the Glitch layer folded (its effects hidden), kept for every page
  const glFold = () => { try { return localStorage.getItem('cfx-glitch-fold') === '1'; } catch (e) { return false; } };
  let chainEl = null, seqEl = null, looksEl = null, chainDrawn = '', chainNow = -1, chainHitSig = '';
  const playEls = [];                                 // [gallery] 2026-12-15: each FX tab's own switch, Plays and steps (buildPlay)
  const views = () => [chainEl, seqEl, looksEl].concat(playEls).filter((v) => v && v.isConnected);
  function chainSig() { const s = cst(); return chainAll().map((x) => x + (stageOn(x) ? '+' : '-')).join(',') + '|' + JSON.stringify(s) + '|' + saving + '|' + delAsk; }
  function updateChain() {
    const vs = views(); if (!vs.length) return;
    if (vs.some((v) => v.dataset.drag || v.dataset.edit) || (saving && D.activeElement && D.activeElement.classList.contains('gx-rname'))) return;
    const sig = chainSig();
    if (sig !== chainDrawn) drawChain();
    if (chainStep !== chainNow) {
      chainNow = chainStep;
      vs.forEach((v) => { v.querySelectorAll('.gx-st.gx-now').forEach((b) => b.classList.remove('gx-now')); v.querySelectorAll('.gx-st[data-s="' + chainNow + '"]').forEach((b) => b.classList.add('gx-now')); });
    }
    const hs = Object.keys(chainHits).join();                  // what plays now, lit
    if (hs !== chainHitSig) { chainHitSig = hs; vs.forEach((v) => v.querySelectorAll('[data-hit]').forEach((b) => b.classList.toggle('gx-hit', !!chainHits[b.dataset.hit]))); }
  }
  const esc2 = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const STAGE_NAME = { mosh: 'Datamosh', grid: 'Grid', glitch: 'Glitch', tracker: 'Tracker', lrb: 'Rainbow', lflip: 'Colour flip', ldisp: 'Self displacement', lsort: 'Pixel sort', lgg: 'Grid lines', ltype: 'Type', lglow: 'Glow', lgrain: 'Grain', lprism: 'Prism', lsmear: 'Smear', lrays: 'Rays' };
  const STAGE_TAB = { mosh: 'cfx-mosh', grid: 'cfx-grid', glitch: famTab(FAMS[0][0]), tracker: null, lrb: famTab('Rainbow'), lflip: famTab('Colour flip'), ldisp: 'cfx-gl-disp', lsort: 'cfx-gl-sort', lgg: 'cfx-gl-gg', ltype: 'cfx-gl-type', lglow: 'post-glow', lgrain: 'post-grain', lprism: 'post-prism', lsmear: 'post-smear', lrays: 'post-rays' };
  const LV_NAME = ['', 'Low', 'Mid', 'Full'];
  const stepsHtml = (p) => '<div class="gx-steps">' + p.map((v, i) => '<b class="gx-st" data-s="' + i + '" data-v="' + v + '"><i style="height:' + Math.round(v / 3 * 100) + '%"></i></b>').join('') + '</div>';
  const tabLink = (tab, name, title) => (tab ? '<button type="button" class="gx-name gx-go" data-act="tab" data-tab="' + tab + '" title="' + esc2(title || 'Open the ' + name + ' settings') + '">' + esc2(name) + '</button>' : '<span class="gx-name">' + esc2(name) + '</span>');
  // the kit's small switch
  const swHtml = (act, id, on, name) => '<span class="ctl-kcell ctl-ktog gx-tg"><button type="button" class="ctl-knob' + (on ? ' ctl-on' : '') + '" data-act="' + act + '" data-id="' + id + '" role="switch" aria-checked="' + on + '" aria-label="' + esc2(name) + '" title="' + esc2(name) + (on ? ': on' : ': off') + '"></button></span>';
  // the kit's choice: dots and words, the lit ones coloured. few: on the name's line; many: a list of two columns under it
  // items: [act, value attribute, name, lit, title]
  const dotsHtml = (label, id, items, many, multi) => '<div class="ctl-kcell ctl-ksel ctl-kseg2 gx-dots ' + (many ? 'qs-many' : 'qs-few') + '">' + (label ? '<span class="ctl-klbl">' + label + '</span>' : '') +
    '<div class="ctl-segbox"><div class="ctl-seg" role="' + (multi ? 'group' : 'radiogroup') + '">' + items.map(([act, attr, n, lit, tip]) =>
      '<button type="button" role="' + (multi ? 'checkbox' : 'radio') + '" data-act="' + act + '" data-id="' + id + '" ' + attr + ' aria-checked="' + !!lit + '"' + (tip ? ' title="' + esc2(tip) + '"' : '') + '>' + esc2(n) + '</button>').join('') + '</div></div></div>';
  // the kit's slider with steps, for a level
  const lvHtml = (s, id) => { const v = level(s, id); return '<div class="ctl-kcell ctl-ksteps gx-lv" data-id="' + id + '"><span class="ctl-klbl">Level</span><div class="ctl-stp" role="slider" tabindex="0" aria-label="Level" aria-valuemin="1" aria-valuemax="3" aria-valuenow="' + v + '" title="' + esc2(LV[id] ? 'What a level scales: ' + LV[id].h : 'How strong') + '">' +
    [1, 2, 3].map((k) => '<b style="--si:' + (k - 1) / 2 + '" class="' + (k <= v ? 'ctl-on' : '') + (k === v ? ' ctl-at' : '') + '"></b>').join('') + '</div><span class="ctl-kval">' + LV_NAME[v] + '</span></div>'; };
  const MODE_TIP = { always: 'On all the time, at its level', steps: 'Plays its one-bar pattern', hits: 'Comes in on the hits you pick, for Hit lasts steps' };

  // Layers: Picture, the layers in order (drag to move), Screen. Each with its switch; the Glitch layer lists its effects to light
  function layersHtml() {
    const s = cst(), all = chainAll(), fold = glFold();
    let h = '<div class="gx-ctop"><button type="button" class="gx-b" data-act="recipe" title="A few effects and patterns at random, in a new order">New recipe</button><button type="button" class="gx-b" data-act="save">Save recipe</button>' + (recipes().length ? '' : recipesIo()) + '</div>' + recipesHtml() + '<div class="gx-end">Picture</div>';
    const lastOn = all.filter(stageOn).pop();
    all.forEach((st) => {
      const on = stageOn(st), own = st.startsWith('fx:'), id = own ? st.slice(3) : st;
      h += '<div class="gx-node' + (on ? '' : ' gx-off') + (st === 'glitch' ? ' gx-group' : '') + '" data-stage="' + st + '"><div class="gx-ghead" data-hit="' + id + '"><span class="gx-grip"></span>';
      if (own) {
        h += tabLink(famTab(famOf(id)), fxName(id), 'Open the ' + famOf(id) + ' settings') + '<span class="gx-hint">its own layer</span><button type="button" class="gx-b" data-act="unsolo" data-id="' + id + '" title="Back into the Glitch layer, drawn with the others">Into Glitch</button></div></div>';
        return;
      }
      const name = STAGE_NAME[st], tab = st === 'tracker' ? (TRK === 'trk' ? 'track' : 'tracker') : STAGE_TAB[st];
      const hint = st === 'tracker' ? (!on ? '' : st === lastOn ? 'on top: nothing glitches it' : 'the layers under it glitch it too')
        : st === 'glitch' ? (fold ? (s.fx.length ? s.fx.map(fxName).join(', ') : 'no effects lit') : !on ? 'off: only pads and keys play it' : s.fx.length ? s.fx.length + (s.fx.length > 1 ? ' effects, drawn in one go' : ' effect') : 'light an effect below')
        : on ? { always: 'always', steps: 'on its steps', hits: 'on hits' }[mode(s, st)] + (LAYERS.includes(st) ? ', over the whole picture' : '') : LAYERS.includes(st) ? 'over the whole picture, no cut needed' : '';
      h += tabLink(tab, name) + (st === 'glitch' ? '<button type="button" class="gx-fold" data-act="fold" aria-expanded="' + !fold + '" title="' + (fold ? 'Show the effects' : 'Fold the effects away, to move layers past Glitch more easily') + '"></button>' : '') +
        '<span class="gx-hint">' + esc2(hint) + '</span>' + swHtml(st === 'mosh' || st === 'grid' || LAYERS.includes(st) ? 'onoff' : 'stage', st, on, name) + '</div>';
      if (st === 'glitch' && !fold) {
        h += '<div class="gx-fxlist">' + FAMS.map(([fam, ids]) => {
          ids = ids.filter((x) => CHIP_IDS.includes(x));
          return ids.length ? dotsHtml(tabLink(famTab(fam), fam, 'Open the ' + fam + ' settings'), '', ids.map((x) => ['chip', 'data-fx="' + x + '" data-hit="' + x + '"', fxName(x), s.fx.includes(x)]), true, true) : '';
        }).join('');
        const can = s.fx.filter((x) => SOLO[x]);
        if (can.length) h += dotsHtml('<span class="gx-name">Own layer</span>', '', can.map((x) => ['soloT', 'data-fx="' + x + '"', fxName(x), s.solo.includes(x), 'Draw ' + fxName(x) + ' as a layer of its own, to drag it before or after the others']), true, true);
        h += '</div>';
      }
      h += '</div>';
    });
    return h + '<div class="gx-end">Screen</div>';
  }
  // Rhythm › Sequencer: everything that is in the layers, in their order, each with how it plays
  function seqItems() {
    const s = cst(), out = [];
    chainAll().forEach((st) => {
      if (st === 'mosh' || st === 'grid' || LAYERS.includes(st)) { if (mode(s, st) !== 'off') out.push([st, true]); }
      else if (st === 'glitch') s.fx.filter((x) => !s.solo.includes(x)).forEach((x) => out.push([x, !s.off.includes('glitch')]));
      else if (st.startsWith('fx:')) out.push([st.slice(3), !s.off.includes('glitch')]);
    });
    return out;
  }
  function seqHtml() {
    const s = cst(), items = seqItems();
    if (!items.length) return '<div class="gx-empty">Nothing is in the layers yet. Turn on Datamosh or Grid, or light a Glitch effect, in the Layers tab.</div>';
    let h = '<div class="gx-ctop"><span class="gx-hint">' + items.length + (items.length > 1 ? ' things play' : ' thing plays') + ', in the layers’ order</span><button type="button" class="gx-b" data-act="dealall" title="New patterns for everything on Steps">Deal all</button></div>';
    items.forEach(([id, on]) => {
      const m = mode(s, id), name = tabLink(id === 'mosh' ? 'cfx-mosh' : id === 'grid' ? 'cfx-grid' : id === 'lrb' ? famTab('Rainbow') : LAYERS.includes(id) ? STAGE_TAB[id] : famTab(famOf(id)), fxName(id));
      h += '<div class="gx-leaf' + (on ? '' : ' gx-off') + '" data-id="' + id + '" data-hit="' + id + '">' +
        dotsHtml(name, id, [['always', 'Always'], ['steps', 'Steps'], ['hits', 'Hits']].map(([v, n]) => ['mode', 'data-m="' + v + '"', n, m === v, MODE_TIP[v]]), false, false);
      if (m === 'steps') h += '<div class="gx-patrow">' + stepsHtml(pat(s, id)) + '<button type="button" class="gx-b" data-act="deal" data-id="' + id + '" title="Deal a new pattern">Deal</button></div>';
      else if (m === 'hits') { const src = srcOf(s, id); h += dotsHtml('On', id, HITS.map(([e, n]) => ['src', 'data-ev="' + esc2(e) + '"', n, src.includes(e)]), true, true) + lvHtml(s, id); }
      else h += lvHtml(s, id);
      h += '</div>';
    });
    return h;
  }
  // Colour flip › Looks
  const looksHtml = () => { const s = cst(); return dotsHtml('Looks in the draw', 'flip', FLIP_LOOKS.map(([x, n]) => ['look', 'data-look="' + x + '"', n, s.draw.includes(x)]), true, true); };
  /* [gallery] 2026-12-15: at the top of every FX tab, what that tab holds: a switch for each effect or layer, how it plays
     (Always / Steps / Hits) and its steps, so it can be set in place. Levels and hit sources stay in Rhythm. */
  function playHtml(ids) {
    const s = cst(), gOff = s.off.includes('glitch');
    return ids.map((id) => {
      const lay = id === 'mosh' || id === 'grid' || LAYERS.includes(id), on = lay ? mode(s, id) !== 'off' : s.fx.includes(id) && !gOff, m = mode(s, id), name = lay ? STAGE_NAME[id] + (id === 'lrb' || id === 'lflip' ? ', whole picture' : '') : fxName(id);
      let h = '<div class="gx-leaf' + (on ? '' : ' gx-off') + '" data-id="' + id + '" data-hit="' + id + '"><div class="gx-phead"><span class="gx-name">' + esc2(name) + '</span>' +
        '<span class="gx-hint">' + (on ? '' : !lay && s.fx.includes(id) ? 'the Glitch layer is off' : 'off') + '</span>' + swHtml(lay ? 'onoff' : 'fxon', id, on, name) + '</div>';
      if (on) {
        h += dotsHtml('Plays', id, [['always', 'Always'], ['steps', 'Steps'], ['hits', 'Hits']].map(([v, n]) => ['mode', 'data-m="' + v + '"', n, m === v, MODE_TIP[v]]), false, false);
        if (m === 'steps') h += '<div class="gx-patrow">' + stepsHtml(pat(s, id)) + '<button type="button" class="gx-b" data-act="deal" data-id="' + id + '" title="Deal a new pattern">Deal</button></div>';
      }
      return h + '</div>';
    }).join('');
  }
  function buildPlay(el, ids) { el._ids = ids; el.className = 'gx-chain gx-seq gx-play'; playEls.push(el); wire(el); drawChain(); }
  function drawChain() {
    playEls.forEach((el) => { if (el.isConnected) el.innerHTML = playHtml(el._ids); });
    if (chainEl && chainEl.isConnected) chainEl.innerHTML = layersHtml();
    if (seqEl && seqEl.isConnected) seqEl.innerHTML = seqHtml();
    if (looksEl && looksEl.isConnected) looksEl.innerHTML = looksHtml();
    chainDrawn = chainSig(); chainNow = -1; chainHitSig = '';
  }
  // a new pattern: glitch effects hit here and there (more on the beats), the grid holds runs, a mosh now and then
  function dealPat(id) {
    const r = () => Math.random(), out = [];
    if (id === 'grid') { let i = 0; while (i < NSTEP) { if (r() < 0.3) { const n = 2 + Math.floor(r() * 6), l = 1 + Math.floor(r() * 3); for (let k = 0; k < n && i < NSTEP; k++) out[i++] = l; } else out[i++] = 0; } }
    else { const d = id === 'mosh' ? 0.08 : 0.16 + 0.14 * r(); for (let i = 0; i < NSTEP; i++) out[i] = r() < (i % 4 === 0 ? d * 2.2 : d) ? 1 + Math.floor(r() * 3) : 0; }
    if (!out.some(Boolean)) out[Math.floor(r() * 4) * 4] = 3;
    return out.join('');
  }
  /* [gallery] recipes: the whole glitch look (chain, patterns, Rhythm and every Glitch / Grid setting) saved by name.
     Kept in this browser, shared by every page, so a recipe made on one experiment can be tried on another. */
  const RKEY = 'cfx-glitch-recipes';
  let RKEYS = [], saving = false, delAsk = -1, delT = 0, rMsg = '', rMsgT = 0;
  const recipes = () => { try { const r = JSON.parse(localStorage.getItem(RKEY) || '[]'); return Array.isArray(r) ? r.filter((x) => x && x.name && x.v) : []; } catch (e) { return []; } };
  const putRecipes = (r) => { try { localStorage.setItem(RKEY, JSON.stringify(r)); } catch (e) { console.warn('Recipes could not be saved', e); } };
  // Export / Import (and what they just did): under the recipes, or on the top line when there are none yet
  function recipesIo() {
    const r = recipes();
    return '<span class="gx-rio">' + (r.length ? '<button type="button" class="gx-b" data-act="rexport" title="Save every recipe to a file, to keep or to open on another device">Export</button>' : '') +
      '<button type="button" class="gx-b" data-act="rimport" title="Add the recipes from an exported file (a recipe with the same name is replaced)">Import' + (r.length ? '' : ' recipes') + '</button>' +
      (rMsg && performance.now() - rMsgT < 4000 ? '<span class="gx-hint">' + esc2(rMsg) + '</span>' : '') + '</span>';
  }
  function recipesHtml() {
    const r = recipes();
    let h = '';
    if (saving) h += '<div class="gx-save"><input type="text" class="gx-rname" maxlength="40" aria-label="Recipe name" value="' + esc2('Recipe ' + (r.length + 1)) + '"><button type="button" class="gx-b" data-act="savego">Save</button><button type="button" class="gx-b" data-act="savecancel">Cancel</button></div>';
    const io = recipesIo();
    if (r.length) h += '<div class="gx-recipes"><span class="gx-hint">Recipes</span>' + r.map((x, i) => '<span class="gx-rc"><button type="button" class="gx-b" data-act="load" data-i="' + i + '" title="Load ' + esc2(x.name) + (x.page ? ', saved on ' + esc2(x.page) : '') + '">' + esc2(x.name) + '</button>' +
      (delAsk === i ? '<button type="button" class="gx-b gx-del" data-act="del" data-i="' + i + '">Delete?</button>' : '<button type="button" class="gx-x" data-act="del" data-i="' + i + '" aria-label="Delete ' + esc2(x.name) + '"></button>') + '</span>').join('') + io + '</div>';
    return h;
  }
  const rSay = (m) => { rMsg = m; rMsgT = performance.now(); drawChain(); setTimeout(() => { if (chainEl && !chainEl.dataset.edit && !saving) drawChain(); }, 4100); };
  function recipesExport(r) {
    const d = new Date(), z = (n) => String(n).padStart(2, '0');
    const name = 'glitch-recipes-' + d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + '.json';
    const text = JSON.stringify({ kind: 'confluence-glitch-recipes', version: 1, recipes: r }, null, 1);
    try {
      const a = D.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name;
      D.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); rSay('Saved ' + r.length + (r.length > 1 ? ' recipes' : ' recipe'));
    } catch (e) { rSay('Could not save'); }
  }
  function recipesImport() {
    const f = D.createElement('input'); f.type = 'file'; f.accept = 'application/json,.json'; f.style.display = 'none';
    f.addEventListener('change', () => {
      const file = f.files && f.files[0]; f.remove(); if (!file) return;
      const rd = new FileReader();
      rd.onload = () => {
        try {
          const d = JSON.parse(rd.result), list = Array.isArray(d) ? d : d && d.recipes;
          const add = (Array.isArray(list) ? list : []).filter((x) => x && typeof x.name === 'string' && x.v && typeof x.v === 'object');
          if (!add.length) throw 0;
          const r = recipes();
          add.forEach((x) => { const rec = { name: x.name.slice(0, 40), page: String(x.page || ''), t: +x.t || Date.now(), v: x.v }, at = r.findIndex((y) => y.name === rec.name); if (at >= 0) r[at] = rec; else r.push(rec); });
          putRecipes(r); rSay('Added ' + add.length + (add.length > 1 ? ' recipes' : ' recipe'));
        } catch (e) { rSay('Not a recipes file'); }
      };
      rd.readAsText(file);
    });
    D.body.appendChild(f); f.click();
  }
  function recipeAct(act, i) {
    const r = recipes();
    if (act === 'rexport') return recipesExport(r);
    if (act === 'rimport') return recipesImport();
    if (act === 'save') { saving = true; drawChain(); const inp = chainEl.querySelector('.gx-rname'); if (inp) { inp.focus(); inp.select(); } return; }
    if (act === 'savecancel') { saving = false; drawChain(); return; }
    if (act === 'savego') {
      const inp = chainEl.querySelector('.gx-rname'), name = ((inp && inp.value) || '').trim() || 'Recipe ' + (r.length + 1), v = {};
      RKEYS.forEach((k) => { if (k in P) v[k] = P[k]; });
      const page = (location.pathname.match(/experiments\/([^/]+)/) || [])[1] || '';
      const at = r.findIndex((x) => x.name === name), rec = { name, page, t: Date.now(), v };
      if (at >= 0) r[at] = rec; else r.push(rec);
      putRecipes(r); saving = false; drawChain(); return;
    }
    if (act === 'load' && r[i]) { const v = r[i].v; Object.keys(v).forEach((k) => { if (k in panel.values && panel.values[k] !== v[k]) panel.set(k, v[k]); }); chainSt = null; Object.keys(hitAt).forEach((k) => { delete hitAt[k]; }); drawChain(); return; }
    if (act === 'del') {
      if (delAsk === +i && performance.now() - delT < 4000) { r.splice(+i, 1); putRecipes(r); delAsk = -1; }
      else { delAsk = +i; delT = performance.now(); setTimeout(() => { if (delAsk === +i) { delAsk = -1; if (chainEl && !chainEl.dataset.edit) drawChain(); } }, 4000); }
      drawChain();
    }
  }
  // Datamosh and Grid: on brings back how they last played (Grid: Always the first time; Datamosh: on a hit, or its steps)
  function onOff(s, id) {
    if (mode(s, id) !== 'off') { s.was[id] = mode(s, id); s.m[id] = 'off'; return; }
    if ((id === 'lglow' || id === 'lgrain' || id === 'lprism' || id === 'lsmear' || id === 'lrays' || id === 'ldisp' || id === 'lsort' || id === 'lgg' || id === 'ltype') && !s.lv[id]) s.lv[id] = 3;  // [gallery] Glow comes in at full: its Amount is what shows
    const m = s.was[id] || (id === 'grid' || id === 'lglow' || id === 'lgrain' || id === 'lprism' || id === 'lsmear' || id === 'lrays' || id === 'ldisp' || id === 'lsort' || id === 'lgg' || id === 'ltype' ? 'always' : HITS.some((h) => /^snd-kick$|^kick$/.test(h[0])) ? 'hits' : 'steps');
    s.m[id] = m;
    if (m === 'steps' && !pat(s, id).some(Boolean)) s.p[id] = dealPat(id);
    if (m === 'hits' && !Array.isArray(s.src[id])) s.src[id] = [defHit()];
  }
  function gridToggle() {                            // the bar's Grid switch and B
    if (!CHAIN) return P.gx_gron === 'on' ? panel.set('gx_gron', 'off') : (panel.set('gx_gron', 'on'), gridIn());
    const s = JSON.parse(JSON.stringify(cst())); onOff(s, 'grid'); cset(s); drawChain();
  }
  function chainAct(act, id, i, btn) {
    if (/^(save|savego|savecancel|load|del|rexport|rimport)$/.test(act)) return recipeAct(act, i);
    if (act === 'fold') { try { localStorage.setItem('cfx-glitch-fold', glFold() ? '0' : '1'); } catch (e) {} drawChain(); return; }
    if (act === 'tab') { const t = btn && btn.dataset.tab; if (t) panel.showTab(t); return; }
    if (act === 'restart') { chainClk.bs = Math.floor(chainClk.ph / NSTEP) * NSTEP; return; }
    if (act === 'fxon') { const c = cst(); if (c.fx.includes(id) && c.off.includes('glitch')) { act = 'stage'; id = 'glitch'; } else act = 'chip'; }   // a tab's own switch: lights the effect, and the Glitch layer with it
    const s = JSON.parse(JSON.stringify(cst())), all = chainAll();
    if (act === 'stage') {
      if (id === 'tracker') { if (TRK) panel.set(TRK, P[TRK] === 'on' ? 'off' : 'on'); return; }
      if (id === 'glitch') s.off = s.off.includes('glitch') ? [] : ['glitch'];
    } else if (act === 'onoff') onOff(s, id);
    else if (act === 'soloT') {
      if (s.solo.includes(id)) { s.solo = s.solo.filter((x) => x !== id); writeOrder(all.filter((x) => x !== 'fx:' + id)); }
      else { s.solo.push(id); const o = all.slice(), g = o.indexOf('glitch'); o.splice(g < 0 ? o.length : g + 1, 0, 'fx:' + id); writeOrder(o); }
    } else if (act === 'mode') {
      const m = btn && btn.dataset.m; if (!m) return;
      s.m[id] = m;
      if (m === 'steps' && !pat(s, id).some(Boolean)) s.p[id] = dealPat(id);
      if (m === 'hits' && !Array.isArray(s.src[id])) s.src[id] = [defHit()];
    } else if (act === 'lv') s.lv[id] = +btn.dataset.v;
    else if (act === 'src') { const e = btn.dataset.ev, a = srcOf(s, id).slice(), k = a.indexOf(e); if (k >= 0) a.splice(k, 1); else a.push(e); s.src[id] = a; }
    else if (act === 'look') { const x = btn.dataset.look, k = s.draw.indexOf(x); if (k >= 0) s.draw.splice(k, 1); else s.draw.push(x); if (!s.draw.length) s.draw = [x]; }
    else if (act === 'deal') s.p[id] = dealPat(id);
    else if (act === 'dealall') ['mosh', 'grid'].concat(LAYERS, s.fx).forEach((x) => { if (mode(s, x) === 'steps') s.p[x] = dealPat(x); });
    else if (act === 'chip') {
      if (s.fx.includes(id)) { s.fx = s.fx.filter((x) => x !== id); if (s.solo.includes(id)) { s.solo = s.solo.filter((x) => x !== id); writeOrder(all.filter((x) => x !== 'fx:' + id)); } }
      else {
        s.fx.push(id); s.fx.sort((a, b) => CHIP_IDS.indexOf(a) - CHIP_IDS.indexOf(b));
        if (!s.m[id] || s.m[id] === 'off') s.m[id] = 'steps';
        if (s.m[id] === 'steps' && !pat(s, id).some(Boolean)) s.p[id] = dealPat(id);
        s.off = [];                                    // lighting an effect turns the Glitch layer on
      }
    } else if (act === 'solo') { s.solo.push(id); const o = all.slice(), g = o.indexOf('glitch'); o.splice(g < 0 ? o.length : g + 1, 0, 'fx:' + id); writeOrder(o); }
    else if (act === 'unsolo') { s.solo = s.solo.filter((x) => x !== id); writeOrder(all.filter((x) => x !== 'fx:' + id)); }
    else if (act === 'recipe') {                       // a few effects from different families, mostly on steps, in a new order
      const fams = FAMS.map((f) => f[1].filter((x) => CHIP_IDS.includes(x))).filter((f) => f.length).sort(() => Math.random() - 0.5);
      s.fx = fams.slice(0, 2 + Math.floor(Math.random() * 3)).map((f) => f[Math.floor(Math.random() * f.length)]);
      const kp2 = ['lsmear', 'lrays'].map((x) => [x, s.m[x], s.lv[x], s.p[x]]);   // [gallery] Smear and Rays are finishes too: they stay as they were
      const gw = { m: s.m.lglow, lv: s.lv.lglow, p: s.p.lglow }, gn = { m: s.m.lgrain, lv: s.lv.lgrain, p: s.p.lgrain }, pz = { m: s.m.lprism, lv: s.lv.lprism, p: s.p.lprism }, sd = { m: s.m.ldisp, lv: s.lv.ldisp, p: s.p.ldisp }, pso = { m: s.m.lsort, lv: s.lv.lsort, p: s.p.lsort }, gg = { m: s.m.lgg, lv: s.lv.lgg, p: s.p.lgg }, ty = { m: s.m.ltype, lv: s.lv.ltype, p: s.p.ltype };   // [gallery] Glow is a finish, not part of the recipe's dice: it stays as it was
      s.off = []; s.solo = []; s.p = {}; s.m = {}; s.lv = {};
      s.fx.forEach((x) => { s.m[x] = 'steps'; s.p[x] = dealPat(x); });
      if (Math.random() < 0.4) { const x = s.fx[Math.floor(Math.random() * s.fx.length)]; s.m[x] = 'always'; s.lv[x] = 1; }
      if (s.fx.includes('flip')) s.draw = FLIP_IDS.filter((x) => x !== 'outline' && Math.random() < 0.55).concat(Math.random() < 0.2 ? ['outline'] : []);
      s.m.mosh = Math.random() < 0.35 ? 'steps' : 'off'; s.m.grid = GRID && Math.random() < 0.5 ? 'steps' : 'off'; s.m.lrb = 'off'; s.m.lflip = 'off'; if (gw.m) s.m.lglow = gw.m; if (gw.lv) s.lv.lglow = gw.lv; if (gw.p) s.p.lglow = gw.p; if (gn.m) s.m.lgrain = gn.m; if (gn.lv) s.lv.lgrain = gn.lv; if (gn.p) s.p.lgrain = gn.p; if (pz.m) s.m.lprism = pz.m; if (pz.lv) s.lv.lprism = pz.lv; if (pz.p) s.p.lprism = pz.p; if (sd.m) s.m.ldisp = sd.m; if (sd.lv) s.lv.ldisp = sd.lv; if (sd.p) s.p.ldisp = sd.p; if (pso.m) s.m.lsort = pso.m; if (pso.lv) s.lv.lsort = pso.lv; if (pso.p) s.p.lsort = pso.p; if (gg.m) s.m.lgg = gg.m; if (gg.lv) s.lv.lgg = gg.lv; if (gg.p) s.p.lgg = gg.p; if (ty.m) s.m.ltype = ty.m; if (ty.lv) s.lv.ltype = ty.lv; if (ty.p) s.p.ltype = ty.p;
      kp2.forEach(([x, m, lv, pp]) => { if (m) s.m[x] = m; if (lv) s.lv[x] = lv; if (pp) s.p[x] = pp; });
      ['mosh', 'grid'].forEach((x) => { if (s.m[x] === 'steps') s.p[x] = dealPat(x); });
      const st = ['mosh', 'glitch'].concat(GRID ? ['grid'] : []).sort(() => Math.random() - 0.5);
      const tk = all.indexOf('tracker');                  // the Tracker keeps its place (on top, or under some of them)
      if (tk >= 0) st.splice(Math.min(st.length, tk), 0, 'tracker');
      writeOrder(st);
    }
    cset(s); drawChain();
  }
  // clicks and step drawing, the same in every view
  function wire(el) {
    el.addEventListener('click', (e) => {
      const lv = e.target.closest('.gx-lv .ctl-stp');
      if (lv) { const r = lv.getBoundingClientRect(), v = 1 + Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))) * 2); chainAct('lv', lv.parentNode.dataset.id, null, { dataset: { v } }); return; }
      const b = e.target.closest('button[data-act]'); if (!b || b.disabled) return;
      const leaf = b.closest('.gx-leaf');
      chainAct(b.dataset.act, b.dataset.fx || b.dataset.id || (leaf && leaf.dataset.id), b.dataset.i, b);
    });
    el.addEventListener('keydown', (e) => {
      const lv = e.target.closest && e.target.closest('.gx-lv .ctl-stp');
      if (lv) { const d = /Right|Up/.test(e.key) ? 1 : /Left|Down/.test(e.key) ? -1 : 0; if (d) { e.preventDefault(); e.stopPropagation(); const id = lv.parentNode.dataset.id; chainAct('lv', id, null, { dataset: { v: Math.max(1, Math.min(3, level(cst(), id) + d)) } }); const n = el.querySelector('.gx-lv[data-id="' + id + '"] .ctl-stp'); if (n) n.focus(); } return; }
      if (!e.target.classList.contains('gx-rname')) return;      // the recipe name: Return saves, Escape cancels, other keys stay out of the page's shortcuts
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); recipeAct('savego'); } else if (e.key === 'Escape') { e.preventDefault(); recipeAct('savecancel'); }
    });
    // steps: a click goes off → 1 → 2 → 3 → off. Press and draw across a row: each step takes the height of the pointer
    // (top: full, bottom: off). Alt (or a right-button drag) rubs out.
    el.addEventListener('contextmenu', (e) => { if (e.target.closest('.gx-steps')) e.preventDefault(); });
    el.addEventListener('pointerdown', (e) => {
      const st = e.target.closest('.gx-st'); if (!st || (e.button !== 0 && e.button !== 2)) return;
      e.preventDefault();
      const row = st.parentNode, id = st.closest('.gx-leaf').dataset.id, cells = [...row.children], x0 = e.clientX, y0 = e.clientY, i0 = +st.dataset.s, v0 = +st.dataset.v;
      const erase = e.altKey || e.button === 2, s0 = JSON.parse(JSON.stringify(cst())), p = pat(s0, id);
      let drawing = false, last = null;
      const show = (i) => { const c = cells[i]; c.dataset.v = p[i]; c.firstChild.style.height = Math.round(p[i] / 3 * 100) + '%'; };
      const at = (ev) => {
        const r = row.getBoundingClientRect(), i = Math.max(0, Math.min(NSTEP - 1, Math.floor((ev.clientX - r.left) / r.width * NSTEP)));
        const v = erase ? 0 : Math.max(0, Math.min(3, Math.ceil((1 - (ev.clientY - r.top) / r.height) * 3.4 - 0.4)));
        return [i, v];
      };
      const paint = (ev) => {
        const [i, v] = at(ev);
        if (last) { const [li, lv] = last, n = Math.abs(i - li); for (let k = 1; k <= n; k++) { const j = li + Math.sign(i - li) * k; p[j] = Math.round(lv + (v - lv) * k / n); show(j); } }
        p[i] = v; show(i); last = [i, v];
      };
      el.dataset.edit = '1'; row.setPointerCapture(e.pointerId);
      const move = (ev) => { if (!drawing && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 4) { drawing = true; paint(e); } if (drawing) paint(ev); };
      const up = () => {
        row.removeEventListener('pointermove', move); row.removeEventListener('pointerup', up); row.removeEventListener('pointercancel', up);
        delete el.dataset.edit;
        if (!drawing) p[i0] = erase ? 0 : (v0 + 1) % 4;
        s0.p[id] = p.join(''); cset(s0); drawChain();
      };
      row.addEventListener('pointermove', move); row.addEventListener('pointerup', up); row.addEventListener('pointercancel', up);
    });
  }
  function buildSeq(el) { seqEl = el; el.className = 'gx-chain gx-seq'; wire(el); drawChain(); }
  function buildLooks(el) { looksEl = el; el.className = 'gx-chain gx-looks'; wire(el); drawChain(); }
  function buildChain(el) {
    chainEl = el; el.className = 'gx-chain gx-layers';
    wire(el); drawChain();
    const flat = () => { const g = el.closest('.ctl-group'); if (!g) return false; g.classList.add('gx-flat', 'ctl-open'); const hd = g.querySelector('.ctl-ghead'); if (hd) hd.setAttribute('aria-expanded', 'true'); return true; };
    if (!flat()) requestAnimationFrame(flat);
    // layers: drag one by its grip (or its name line) to a new place; a line shows where it lands
    el.addEventListener('pointerdown', (e) => {
      const node = e.target.closest('.gx-node'); if (!node || e.button) return;
      if (!e.target.closest('.gx-ghead') || e.target.closest('button')) return;
      e.preventDefault();
      const nodes = [...el.querySelectorAll('.gx-node')], from = nodes.indexOf(node), y0 = e.clientY;
      let to = from, moved = false;
      el.dataset.drag = '1'; node.classList.add('gx-drag'); node.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const dy = ev.clientY - y0; if (Math.abs(dy) > 3) moved = true;
        node.style.transform = 'translateY(' + dy + 'px)';
        to = 0; nodes.forEach((n, i) => { if (n === node) return; const r = n.getBoundingClientRect(); if (ev.clientY > r.top + r.height / 2) to = i < from ? i + 1 : i; });
        if (to > from) to = Math.min(to, nodes.length - 1);
        nodes.forEach((n, i) => n.classList.toggle('gx-dropline', n !== node && ((to < from && i === to) || (to > from && i === to))));
        nodes.forEach((n) => n.classList.toggle('gx-dropbelow', n.classList.contains('gx-dropline') && to > from));
      };
      const up = () => {
        node.removeEventListener('pointermove', move); node.removeEventListener('pointerup', up); node.removeEventListener('pointercancel', up);
        nodes.forEach((n) => { n.classList.remove('gx-dropline', 'gx-dropbelow'); }); node.style.transform = ''; node.classList.remove('gx-drag'); delete el.dataset.drag;
        if (moved && to !== from) { const o = nodes.map((n) => n.dataset.stage); o.splice(to, 0, o.splice(from, 1)[0]); writeOrder(o); }
        drawChain();
      };
      node.addEventListener('pointermove', move); node.addEventListener('pointerup', up); node.addEventListener('pointercancel', up);
    });
  }

  function buildPads(el) {
    padsEl = el; el.className = 'gx-pads';
    el.innerHTML = FEATS.map((f, i) => '<button type="button" class="gx-pad" data-f="' + f[0] + '" aria-pressed="false"><span>' + f[1] + '</span><span class="gx-key">' + (i + 1) + '</span></button>').join('');
    el.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.gx-pad'); if (!b) return;
      e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {}
      press('pad' + e.pointerId, b.dataset.f, 'hand');
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => el.addEventListener(t, (e) => lift('pad' + e.pointerId, 'hand')));
    padState = ''; updatePads();
  }
  let MIX_KEY = 'g';
  W.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || !panel) return;
    const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    const k = String(e.key).toLowerCase(), by = e.isTrusted ? 'hand' : 'replay';
    if (/^[1-8]$/.test(k)) press('key' + k, FEATS[+k - 1][0], by);
    else if (k === MIX_KEY) press('key' + k, 'cut', by);
  });
  W.addEventListener('keyup', (e) => {
    const k = String(e.key).toLowerCase(), by = e.isTrusted ? 'hand' : 'replay';
    if (/^[1-8]$/.test(k) || k === MIX_KEY) lift('key' + k, by);
  });
  W.addEventListener('blur', () => Object.keys(G.presses).forEach((k) => lift(k, 'hand')));

  const CSS = [
    '.ctl-panel .gx-pads{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:4px 0 12px}',
    '.ctl-panel .gx-pads .gx-pad{appearance:none;-webkit-appearance:none;position:relative;display:flex;flex-direction:column;justify-content:flex-end;align-items:flex-start;',
    'height:56px!important;min-height:0!important;padding:8px 9px!important;margin:0;border-radius:var(--ctl-r-band,7px);border:1px solid var(--ctl-line)!important;',
    'background:none!important;box-shadow:none!important;color:var(--ctl-ink);font:500 12.5px/1.15 var(--ctl-font)!important;text-align:left;cursor:pointer;touch-action:none;-webkit-user-select:none;user-select:none}',
    '.ctl-panel .gx-pads .gx-pad:hover{background:var(--ctl-section)!important}',
    '.ctl-panel .gx-pads .gx-pad[aria-pressed="true"]{background:var(--ctl-band)!important;border-color:var(--ctl-accent)!important}',
    '.ctl-panel .gx-pads .gx-pad:focus-visible{outline:2px solid var(--ctl-accent);outline-offset:1px}',
    // [gallery] the chain's views, in the quiet look's own terms: hairlines, dots and words, the small switch, square steps
    '.ctl-panel .gx-chain{--gx-line:color-mix(in srgb,var(--th-ink,#fff) 10%,transparent);--gx-dim:var(--qs-dim,var(--ctl-dim));display:flex;flex-direction:column;align-items:stretch;margin:2px 0 12px;-webkit-user-select:none;user-select:none}',
    '.ctl-panel .gx-chain .gx-ctop{display:flex;gap:6px;align-items:center;justify-content:flex-end;margin-bottom:10px}',
    '.ctl-panel .gx-chain .gx-ctop .gx-hint{margin-right:auto}',
    '.ctl-panel .gx-chain .gx-save{display:flex;gap:6px;margin-bottom:8px}',
    '.ctl-panel .gx-chain .gx-rname{flex:1;min-width:0;height:28px;box-sizing:border-box;background:color-mix(in srgb,var(--th-ink) 7%,transparent);border:0;border-radius:4px;color:var(--th-ink);font:400 12.5px/1 var(--ctl-font);padding:0 9px}',
    '.ctl-panel .gx-chain .gx-recipes{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:12px}',
    '.ctl-panel .gx-chain .gx-rc{display:inline-flex;align-items:center;gap:0}',
    '.ctl-panel .gx-chain .gx-rio{display:flex;flex-basis:100%;justify-content:flex-end;align-items:center;gap:6px}',
    '.ctl-panel .gx-chain .gx-recipes>.gx-hint{flex:0 0 auto;margin-right:4px}',
    '.ctl-panel .gx-chain .gx-rio .gx-hint{order:-1;margin-right:auto}',
    '.ctl-panel .gx-chain .gx-ctop .gx-rio{flex-basis:auto;display:contents}',
    '.ctl-panel .gx-chain .gx-del{color:#ff8a7a!important}',
    '.ctl-panel .gx-chain .gx-hint{flex:1;min-width:0;font:400 12px/1.2 var(--ctl-font);color:var(--gx-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.ctl-panel .gx-chain .gx-empty{font:400 12.5px/1.45 var(--ctl-font);color:var(--gx-dim);padding:6px 0}',
    // the kit's soft buttons
    '.ctl-panel .gx-chain button.gx-b{appearance:none;-webkit-appearance:none;flex:none;height:26px!important;min-height:0!important;padding:0 10px!important;margin:0;border:0!important;border-radius:4px!important;box-shadow:none!important;font:400 12px/1 var(--ctl-font)!important;background:color-mix(in srgb,var(--th-ink) 7%,transparent)!important;color:color-mix(in srgb,var(--th-ink) 72%,transparent)!important;cursor:pointer}',
    '.ctl-panel .gx-chain button.gx-b:hover{background:color-mix(in srgb,var(--th-ink) 12%,transparent)!important;color:var(--th-ink)!important}',
    '.ctl-panel .gx-chain .gx-x{appearance:none;-webkit-appearance:none;width:22px!important;height:22px!important;min-height:0!important;padding:0!important;margin:0;flex:none;border:0!important;background:none!important;box-shadow:none!important;cursor:pointer;position:relative}',
    '.ctl-panel .gx-chain .gx-x:before,.ctl-panel .gx-chain .gx-x:after{content:"";position:absolute;left:6px;top:10.5px;width:9px;height:1px;background:var(--gx-dim);transform:rotate(45deg)}',
    '.ctl-panel .gx-chain .gx-x:after{transform:rotate(-45deg)}',
    '.ctl-panel .gx-chain .gx-x:hover:before,.ctl-panel .gx-chain .gx-x:hover:after{background:var(--th-ink)}',
    // names: a link to their tab, lit while they play
    '.ctl-panel .gx-chain button.gx-go{appearance:none;-webkit-appearance:none;min-height:0!important;height:auto!important;padding:0!important;margin:0;border:0!important;background:none!important;box-shadow:none!important;font:inherit!important;color:inherit;cursor:pointer;text-align:left}',
    '.ctl-panel .gx-chain button.gx-go:hover{text-decoration:underline;text-underline-offset:3px}',
    '.ctl-panel .gx-chain .gx-name{flex:none;font:400 13.5px/1.2 var(--ctl-font);color:var(--th-ink)}',
    '.ctl-panel .gx-chain .gx-hit>.ctl-kseg2>.ctl-klbl .gx-name,.ctl-panel .gx-chain .gx-ghead.gx-hit>.gx-name{color:var(--qs-tint,var(--th-accent))}',
    // Layers: Picture, the layers, Screen; a hairline between them
    '.ctl-panel .gx-chain .gx-end{font:400 11px/1 var(--ctl-font);color:var(--gx-dim);letter-spacing:.06em;text-transform:uppercase;padding:4px 0 8px}',
    '.ctl-panel .gx-chain .gx-end:last-child{padding:10px 0 0;border-top:1px solid var(--gx-line)}',
    '.ctl-panel .gx-chain .gx-node{position:relative;border-top:1px solid var(--gx-line);padding:9px 0 9px;background:var(--th-panel-bottom,transparent)}',
    '.ctl-panel .gx-chain .gx-node.gx-drag{z-index:2;box-shadow:0 6px 18px rgba(0,0,0,.35)}',
    '.ctl-panel .gx-chain .gx-node.gx-dropline:before{content:"";position:absolute;left:0;right:0;top:-1px;height:2px;background:var(--qs-tint,var(--th-accent))}',
    '.ctl-panel .gx-chain .gx-node.gx-dropbelow:before{top:auto;bottom:-1px}',
    '.ctl-panel .gx-chain .gx-ghead{display:flex;align-items:center;gap:10px;min-height:22px;cursor:grab;touch-action:none}',
    '.ctl-panel .gx-chain .gx-grip{width:6px;height:12px;flex:none;color:var(--gx-dim);background:radial-gradient(circle,currentColor 1px,transparent 1.5px) 0 0/3px 4px}',
    '.ctl-panel .gx-chain .gx-off>.gx-ghead>.gx-name,.ctl-panel .gx-chain .gx-off .gx-fxlist{opacity:.45}',
    '.ctl-panel .gx-chain .gx-tg{display:inline-flex!important;flex:none;width:auto!important;min-height:0!important;padding:0!important;margin:0!important;border:0!important;background:none!important}',
    '.ctl-panel .gx-chain .gx-tg button.ctl-knob{appearance:none;-webkit-appearance:none;display:block;min-height:0!important;padding:0!important;margin:0!important;border:0!important;box-shadow:none!important;font-size:0}',
    '.ctl-panel .gx-chain .gx-fxlist{padding:4px 0 0 16px}',
    // [gallery] the Glitch layer's fold, a small chevron after its name
    '.ctl-panel .gx-chain .gx-fold{all:unset;cursor:pointer;flex:none;width:18px;height:18px;margin-left:-6px;display:grid;place-items:center;color:var(--gx-dim)}',
    '.ctl-panel .gx-chain .gx-fold:hover{color:var(--th-ink)}',
    '.ctl-panel .gx-chain .gx-fold:before{content:"";width:5px;height:5px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg) translate(-1px,-1px);transition:transform .15s}',
    '.ctl-panel .gx-chain .gx-fold[aria-expanded=false]:before{transform:rotate(-45deg)}',
    '.ctl-panel .gx-chain .gx-ghead .gx-hint{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    // [gallery] the Layers tab is only the stack: its group has no head to fold, and is always open
    '.ctl-panel .ctl-group.gx-flat>.ctl-ghead{display:none}',
    '.ctl-panel .ctl-group.gx-flat>.ctl-ginfo{left:-5px;right:auto;top:4px}',
    '.ctl-panel .ctl-group.gx-flat .ctl-ginfo-text{text-indent:24px;margin-top:6px}',   // its (i) at the start of the recipe buttons' line
    // the kit's dot lists, laid out for these views
    '.ctl-panel .gx-chain .gx-dots{grid-column:auto;width:auto;min-height:0;border:0!important;margin:0;background:none}',
    '.ctl-panel .gx-chain .gx-dots.qs-many{padding:8px 0 4px}',
    '.ctl-panel .gx-chain .gx-dots.qs-many>.ctl-klbl .gx-name{font-size:12.5px;color:var(--gx-dim)}',
    '.ctl-panel .gx-chain .gx-dots .ctl-seg button.gx-hit{color:var(--qs-tint,var(--th-accent))!important}',
    '.ctl-panel .gx-chain.gx-looks .gx-dots{padding-top:2px}',
    '.ctl-panel.qs .gx-chain .gx-dots .ctl-seg button[aria-checked="true"]::before{background:var(--qs-tint,var(--th-accent))!important}',
    '.ctl-panel.qs .gx-chain.gx-seq .gx-dots.qs-many>.ctl-klbl{color:var(--gx-dim)!important;font-size:12.5px!important;margin:0 0 6px!important}',
    // Rhythm › Sequencer: a row for each thing, its Plays on the name's line, under it its steps, or its level (and its hits)
    '.ctl-panel .gx-chain.gx-seq .gx-leaf{border-top:1px solid var(--gx-line);padding:6px 0 10px}',
    '.ctl-panel .gx-chain.gx-seq .gx-leaf.gx-off{opacity:.45}',
    '.ctl-panel .gx-chain .gx-phead{display:flex;align-items:center;gap:10px;min-height:24px}',
    '.ctl-panel .gx-chain .gx-phead .gx-name{font-size:14px;color:var(--th-ink,#fff)}',
    '.ctl-panel .gx-chain .gx-phead .gx-hint{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.ctl-panel .gx-chain.gx-play .gx-leaf:first-child{border-top:0;padding-top:0}',
    '.ctl-panel .gx-chain.gx-play .gx-leaf.gx-off{opacity:1}',
    '.ctl-panel .gx-chain.gx-play .gx-leaf.gx-off .gx-name{opacity:.5}',
    '.ctl-panel .gx-chain .gx-patrow{display:flex;align-items:center;gap:10px;margin-top:4px}',
    '.ctl-panel .gx-chain .gx-steps{flex:1;display:grid;grid-template-columns:repeat(16,minmax(0,1fr));gap:2px;height:30px;touch-action:none;cursor:crosshair}',
    '.ctl-panel .gx-chain .gx-st{position:relative;display:block;background:color-mix(in srgb,var(--th-track,#444) 55%,transparent);cursor:crosshair;touch-action:none}',
    '.ctl-panel .gx-chain .gx-st:nth-child(4n+1){background:var(--th-track,#444)}',
    '.ctl-panel .gx-chain .gx-st i{position:absolute;left:0;right:0;bottom:0;background:var(--qs-tint,var(--th-fill))}',
    '.ctl-panel .gx-chain .gx-st.gx-now{outline:1px solid var(--th-ink);outline-offset:-1px}',
    '.ctl-panel .gx-chain .gx-st.gx-now i{background:var(--th-ink)}',
    '.ctl-panel .gx-chain .gx-lv{padding:2px 0 0;min-height:26px}',
    '.ctl-panel .gx-chain .gx-lv>.ctl-klbl{color:var(--gx-dim)!important;font-size:12.5px!important}',
    // the glitch's many tabs: one strip that scrolls sideways (wheel or drag), faded on the side that has more
    '.ctl-panel[data-sec="fx"] .ctl-tabs{flex-wrap:nowrap;-webkit-mask-image:none;mask-image:none;scroll-behavior:smooth}',
    '.ctl-panel[data-sec="fx"] .ctl-tabs.gx-tr{-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 36px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 36px),transparent)}',
    '.ctl-panel[data-sec="fx"] .ctl-tabs.gx-tl{-webkit-mask-image:linear-gradient(90deg,transparent,#000 36px);mask-image:linear-gradient(90deg,transparent,#000 36px)}',
    '.ctl-panel[data-sec="fx"] .ctl-tabs.gx-tl.gx-tr{-webkit-mask-image:linear-gradient(90deg,transparent,#000 36px,#000 calc(100% - 36px),transparent);mask-image:linear-gradient(90deg,transparent,#000 36px,#000 calc(100% - 36px),transparent)}',
    '.ctl-panel[data-sec="fx"] .ctl-tab{flex:none!important}',
    '.ctl-panel .gx-pads .gx-key{position:absolute;top:6px;right:8px;font:400 10px/1 var(--ctl-font);color:var(--ctl-dim);font-variant-numeric:tabular-nums}',
  ].join('');
  // [gallery] the FX tab strip: the wheel scrolls it sideways, the chosen tab is brought into view, fades show there is more
  if (!window.__gxTabs) {
    window.__gxTabs = 1;
    const strip = (t) => t && t.closest && t.closest('.ctl-panel[data-sec="fx"] .ctl-tabs');
    const fade = (el) => { if (!el) return; const m = el.scrollWidth - el.clientWidth; el.classList.toggle('gx-tl', el.scrollLeft > 2); el.classList.toggle('gx-tr', m > 2 && el.scrollLeft < m - 2); };
    const all = () => document.querySelectorAll('.ctl-panel .ctl-tabs').forEach((el) => { el.classList.remove('gx-tl', 'gx-tr'); if (el.closest('.ctl-panel[data-sec="fx"]')) { fade(el); const a = el.querySelector('.ctl-tab[aria-selected="true"]'); if (a && (a.offsetLeft < el.scrollLeft || a.offsetLeft + a.offsetWidth > el.scrollLeft + el.clientWidth)) el.scrollLeft = a.offsetLeft - 24; } });
    document.addEventListener('wheel', (e) => { const el = strip(e.target); if (!el || el.scrollWidth <= el.clientWidth) return; const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (!d) return; e.preventDefault(); el.style.scrollBehavior = 'auto'; el.scrollLeft += d; el.style.scrollBehavior = ''; }, { passive: false, capture: true });
    document.addEventListener('scroll', (e) => { if (strip(e.target) === e.target) fade(e.target); }, true);
    document.addEventListener('click', () => setTimeout(all, 0), true);
    window.addEventListener('resize', all);
    new MutationObserver(() => all()).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-sec', 'aria-selected'] });
  }

  /* ------------------------------------------------ from Spectrogram: the controls */
  const DM_GROUP = { name: 'Datamosh', rows: [
    { type: 'note', text: 'The picture behaves like a video file with its keyframes torn out: the old picture sticks and gets dragged along by the new motion, melting into the next shot. Best with motion. Kicks come from a trigger whose reaction is Glitch kick; the Datamosh pad (8) moshes by hand.' },
    ch('gx_dmon', 'Datamosh', 'off', [['off', 'Off'], ['on', 'On']]),
    ch('gx_dmwhen', 'Mosh comes', 'kick', [['kick', 'On kicks'], ['cut', 'On glitch cuts'], ['always', 'Always'], ['hand', 'By hand (8)']], 'On camera cuts: the classic, the old shot melts into the new one. Always: it never clears, only block refresh brings the picture back. M moshes by hand in any mode.'),
    sl('gx_dmevery', 'Every', 1, 8, 1, 1, (v) => Math.round(v) + (v > 1 ? ' kicks' : ' kick'), '', { lfo: false }),
    sl('gx_dmlen', 'Length', 0.2, 10, 0.05, 2.5, secs, 'How long a mosh lasts before the clean picture comes back.'),
    sl('gx_dmfade', 'Fade back', 0, 1, 0.01, 0.3, offOr(pct), 'The share of the length spent melting back to clean. Off: it snaps back.'),
    sl('gx_dmamt', 'Amount', 0, 1, 0.01, 1, pct),
    sl('gx_dmgain', 'Push', 0, 4, 0.01, 1.5, times, 'How hard the stale picture is dragged by the motion. Above 1 it overshoots and smears.'),
    sl('gx_dmres', 'Bleed', 0, 1, 0.01, 0.12, offOr(pct), 'How much of the real new picture leaks into the mosh each frame. Low: the old picture lingers.'),
    sl('gx_dmrefresh', 'Block refresh', 0, 1, 0.01, 0.05, offOr(pct), 'The share of blocks a second that snap back clean, in squares.'),
    sl('gx_dmstick', 'Stuck blocks', 0, 1, 0.01, 0.15, offOr(pct), 'Blocks that never move during a mosh.'),
    ch('gx_dmblock', 'Block size', 16, [[8, '8 px'], [16, '16 px'], [32, '32 px']], 'The size of the squares motion is found in. Bigger: chunkier, cheaper.'),
  ] };
  const glReset = (p) => GLITCH_TAB.groups.forEach((g) => g.rows.forEach((r) => { if (r.k && r.k !== 'gx_tap') p.set(r.k, r.value); if (r.colors) r.colors.forEach((c) => p.set(c.k, c.value)); }));
  const pxf = (v) => Math.round(v) + ' px', isSh = (v, s) => v.gx_glshape === s || v.gx_glshape === 'mix';   // [gallery] frame sizes
  const beatsF = (v) => (v < 0.995 ? v.toFixed(2) : v.toFixed(v % 1 ? 2 : 0)) + (Math.abs(v - 1) < 0.005 ? ' beat' : ' beats');   // [gallery] outline times
  const GLITCH_TAB = { id: 'cfx-glitch', name: 'Glitch', groups: [
      GFX_GROUP,
      DM_GROUP,
      { name: 'Cuts', rows: [
        { type: 'note', text: 'A frame splits the picture into inside and outside, and every cut gives each side a new treatment, with stretched bars of the picture laid over it. Flashing can be uncomfortable, and can trigger seizures in people with photosensitive epilepsy: Safe flashing keeps big bright cuts to three a second, and it slows right down if your system is set to reduce motion.' },
        { type: 'buttons', buttons: [{ label: 'Glitch defaults', onClick: (p) => glReset(p) }] },
        ch('gx_glon', 'Glitch', 'off', [['off', 'Off'], ['on', 'On']]), sl('gx_glbreak', 'Break', 0, 2, 0.01, 1, (v) => '×' + v.toFixed(2), 'How hard every effect hits: warp depth, smear and split distances, strip shifts, how many slices, jitter, edge glow. ×1: as each is set. Nothing fades.'),
          sl('gx_glamt', 'Show', 0, 1, 0.01, 1, pct, 'How much of the glitch shows. Below full it breaks through in blocks, sharp, a new scatter every sixteenth.'),
          Object.assign(ch('gx_glshowhow', 'Shows as', 'blocks', [['blocks', 'Blocks'], ['fade', 'Fade']], 'Blocks: pieces of glitch, the rest of the picture clean. Fade: the glitch see-through, as before.'), { when: (v) => v.gx_glamt < 1 }),
          Object.assign(sl('gx_gldisspx', 'Block size', 1, 64, 1, 6, (v) => Math.round(v) + ' px'), { when: (v) => v.gx_glamt < 1 && v.gx_glshowhow !== 'fade' }),
        ch('gx_glsync', 'Cuts come', 'free', [['free', 'At a rate'], ['beat', 'On the beat'], ['kick', 'On kicks']], 'On kicks: each kick releases a burst of cuts at the Rate. Kicks come from Time & motion (or K by hand).'), sl('gx_glrate', 'Rate', 0.5, 30, 0.1, 11, (v) => v.toFixed(1) + ' /s', 'Cuts a second. The recording runs at about 12.'),
        sl('gx_glkickn', 'Cuts per kick', 1, 16, 1, 3, (v) => v.toFixed(0), 'How many cuts each kick releases, one after another at the Rate.'),
        ch('gx_glkickrest', 'Between kicks', 'clean', [['clean', 'Clean picture'], ['hold', 'Hold the last cut']]),
        sl('gx_glkicktail', 'Linger', 0, 1, 0.01, 0.2, offOr(pct), 'How long the last cut of a burst stays before the picture comes back clean.'),
        ch('gx_glevery', 'Every', 0.25, [[0.0625, '1/16'], [0.125, '1/8'], [0.25, '¼ beat'], [0.5, '½ beat'], [1, 'Beat'], [4, 'Bar']]),
        sl('gx_glhold', 'Hold', 0, 0.95, 0.01, 0.25, offOr(pct), 'The chance a cut runs on through the next step, so some states linger.'),
        ch('gx_glfreeze', 'Freeze this cut', 'off', [['off', 'Off'], ['on', 'On']], 'Keeps the current cut on screen while you tune the rest.'),
        ch('gx_glsafe', 'Safe flashing', 'on', [['off', 'Off'], ['on', 'On']], 'On: no more than three bright cuts (a white or negative field) a second.')] },
      { name: 'Build', rows: [
        { type: 'note', text: 'Intensity climbs through stages, so a track can start with just the frame: Frame (crushed and black), then Negative and blue, Slices, Bars, Smear and split, Warp and rainbow, and White at the peak. Each layer opens at its stage and grows to its full chance at the top. Calm stretches also cut less often. The build counts bars at the panel tempo, so set or tap the tempo first.', when: { gx_glon: 'on' } },
        ch('gx_glbuild', 'Intensity', 'build', [['build', 'Builds up'], ['manual', 'By hand'], ['full', 'Always full']]),
        sl('gx_glint', 'Intensity', 0, 1, 0.01, 0.3, pct, 'By hand: the level to hold. Its LFO button can move it with the music.'),
        sl('gx_glbuildlen', 'Build length', 1, 64, 1, 16, (v) => v.toFixed(0) + (v > 1 ? ' bars' : ' bar'), 'Bars from the frame alone to the peak.'),
        ch('gx_glbuildshape', 'Then', 'drop', [['drop', 'Drop and build again'], ['wave', 'Come back down'], ['hold', 'Stay at the peak']]),
        ch('gx_glbuildsteps', 'Climb', 'steps', [['steps', 'In stages'], ['smooth', 'Smoothly']], 'In stages: each step of the build lands on the bar, so new layers arrive together.'),
        sl('gx_glcalm', 'Calm slowdown', 0, 3, 0.05, 1.5, (v) => v < 0.01 ? 'off' : '÷' + Math.pow(2, v).toFixed(1), 'How much slower cuts come at the bottom of the build. At the peak they run at the full rate.'),
        { type: 'buttons', when: { gx_glon: 'on' }, buttons: [{ label: 'Restart build', onClick: () => Glitch.restart() }, { label: 'Jump to peak', onClick: () => Glitch.peak() }] }] },
      { name: 'Frame', rows: [
        Object.assign(sl('gx_glw', 'Width', 0.1, 1, 0.01, 0.7, pct), { when: () => false }), Object.assign(sl('gx_glh', 'Height', 0.1, 1, 0.01, 0.67, pct), { when: () => false }),
        sl('gx_glx', 'Across', 0, 1, 0.01, 0.52, pct), sl('gx_gly', 'Up', 0, 1, 0.01, 0.49, pct),
          /* [gallery] the frame's shape */
          ch('gx_glshape', 'Shape', 'rect', [['rect', 'Rectangle'], ['circle', 'Circle'], ['pillx', 'Pill across'], ['pilly', 'Pill upright'], ['cross', 'Cross shape'], ['mix', 'Mixed']], 'The frame\'s shape. Each shape keeps its own size. Pills: round ends. Cross: two bars with square corners. Mixed: each cut picks one, at its own size.'),
          Object.assign(sl('gx_glrw', 'Width', 20, 2400, 1, 960, pxf, 'The rectangle\'s width.'), { when: (v) => isSh(v, 'rect') && !(v.gx_glbarsn > 1.5 && v.gx_glbarsdir !== 'flat') }),
          Object.assign(sl('gx_glrh', 'Height', 20, 1600, 1, 600, pxf, 'The rectangle\'s height.'), { when: (v) => isSh(v, 'rect') && !(v.gx_glbarsn > 1.5 && v.gx_glbarsdir === 'flat') }),
          Object.assign(sl('gx_glcd', 'Diameter', 20, 1600, 1, 560, pxf, 'The circle\'s size.'), { when: (v) => isSh(v, 'circle') }),
          Object.assign(sl('gx_glpl', 'Pill length', 40, 2400, 1, 900, pxf, 'Both pills, end to end.'), { when: (v) => isSh(v, 'pillx') || isSh(v, 'pilly') }),
          Object.assign(sl('gx_glpt', 'Pill thickness', 10, 800, 1, 240, pxf), { when: (v) => isSh(v, 'pillx') || isSh(v, 'pilly') }),
          Object.assign(sl('gx_glxs', 'Cross size', 40, 1600, 1, 640, pxf, 'The cross, arm tip to arm tip.'), { when: (v) => isSh(v, 'cross') }),
          Object.assign(sl('gx_glxa', 'Arm width', 10, 800, 1, 200, pxf, 'How thick the cross\'s arms are.'), { when: (v) => isSh(v, 'cross') }),
          Object.assign(sl('gx_glbarsn', 'Split into', 1, 12, 1, 1, (v) => (v < 1.5 ? 'Whole' : Math.round(v) + ' bars'), 'The rectangle as a row of bars: each Bar width wide, Gap apart. Their length is the rectangle\'s Height (Width when lying flat).'), { when: (v) => v.gx_glshape === 'rect' || v.gx_glshape === 'mix' }),
          Object.assign(ch('gx_glbarsdir', 'Bars run', 'up', [['up', 'Upright'], ['flat', 'Lying flat']]), { when: (v) => (v.gx_glshape === 'rect' || v.gx_glshape === 'mix') && v.gx_glbarsn > 1.5 }),
          Object.assign(sl('gx_glbarsgap', 'Gap', 0, 2, 0.01, 0.5, pct), { when: () => false }),
          Object.assign(sl('gx_glbarw', 'Bar width', 4, 600, 1, 80, pxf), { when: (v) => isSh(v, 'rect') && v.gx_glbarsn > 1.5 }),
          Object.assign(sl('gx_glbargap', 'Gap', 0, 600, 1, 60, pxf, 'The space between bars. The bars keep their width: the gap spreads them apart.'), { when: (v) => isSh(v, 'rect') && v.gx_glbarsn > 1.5 }),
          Object.assign(sl('gx_glbarblink', 'Bars blink', 0, 0.9, 0.01, 0, offOr(pct), 'Bars switch off and on by themselves, on the beat. How many are off at a time.'), { when: (v) => isSh(v, 'rect') && v.gx_glbarsn > 1.5 }),
          Object.assign(ch('gx_glbarblinkr', 'Blink every', '0.5', [['0.25', '¼ beat'], ['0.5', '½ beat'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar']]), { when: (v) => isSh(v, 'rect') && v.gx_glbarsn > 1.5 && v.gx_glbarblink > 0 }),
          Object.assign(ch('gx_glbarblinkway', 'Blink way', 'rnd', [['rnd', 'Each its own'], ['chase', 'Chase'], ['alt', 'Odd and even']], 'Each its own: every bar on its own random rhythm. Chase: the lit bars walk along the row. Odd and even: they take turns.'), { when: (v) => isSh(v, 'rect') && v.gx_glbarsn > 1.5 && v.gx_glbarblink > 0 }),
          Object.assign(sl('gx_glcrossw', 'Arm width', 0.05, 1, 0.01, 0.34, pct), { when: () => false }),
          Object.assign(sl('gx_glturn', 'Turn', 0, 90, 1, 0, (v) => Math.round(v) + '°', 'The cross turned.'), { when: (v) => v.gx_glshape === 'cross' || v.gx_glshape === 'mix' }),
          Object.assign(sl('gx_glturnrnd', 'Random turn', 0, 1, 0.01, 0, offOr(pct), 'Each cut turns the cross a little more or less, up to 45° either way.'), { when: (v) => v.gx_glshape === 'cross' || v.gx_glshape === 'mix' }),
          sl('gx_glnoframe', 'No frame', 0, 1, 0.01, 0, offOr(pct), 'The chance a cut has no frame at all: the whole picture is the outside, with the outside\'s look and what is set to Outside the frame. No edge, no torn slices.'),   /* [gallery] */
          /* [gallery] what the inside shows */
          ch('gx_glinside', 'Inside shows', 'as', [['as', 'As it is'], ['zoom', 'Zoomed in'], ['whole', 'The whole picture'], ['mirror', 'Mirrored'], ['flip', 'Upside down'], ['tile', 'Tiled'], ['away', 'From elsewhere'], ['mix', 'Mixed']], 'What the picture inside the frame is, before its treatment. The whole picture: shrunk to fill the frame. Tiled: the whole picture repeated. From elsewhere: another part of the picture, a new one each cut. Mixed: each cut picks one.'),
          Object.assign(sl('gx_glzoom', 'Zoom', 1.2, 8, 0.1, 2, (v) => v.toFixed(1) + '×'), { when: (v) => v.gx_glinside === 'zoom' || v.gx_glinside === 'mix' }),
          Object.assign(sl('gx_gltiles', 'Tiles across', 2, 8, 1, 3, (v) => String(Math.round(v))), { when: (v) => v.gx_glinside === 'tile' || v.gx_glinside === 'mix' }),
          ch('gx_gloutside', 'Outside shows', 'as', [['as', 'As it is'], ['zoom', 'Zoomed in'], ['mirror', 'Mirrored'], ['flip', 'Upside down'], ['tile', 'Tiled'], ['away', 'From elsewhere'], ['mix', 'Mixed']], 'What the picture outside the frame is, before its treatment. Zoomed in: around the frame. Tiled: the whole picture repeated. From elsewhere: shifted, a new way each cut. Mixed: each cut picks one.'),   /* [gallery] */
          Object.assign(sl('gx_gloutzoom', 'Outside zoom', 1.2, 8, 0.1, 2, (v) => v.toFixed(1) + '×'), { when: (v) => v.gx_gloutside === 'zoom' || v.gx_gloutside === 'mix' }),
          Object.assign(sl('gx_glouttiles', 'Outside tiles', 2, 8, 1, 3, (v) => String(Math.round(v))), { when: (v) => v.gx_gloutside === 'tile' || v.gx_gloutside === 'mix' }),
        sl('gx_gljit', 'Jitter', 0, 1, 0.01, 0.3, offOr(pct), 'Each cut nudges the frame a little sideways and changes its size.'),
          ch('gx_glmove', 'Moves', 'cut', [['cut', 'Jumps'], ['slide', 'Slides'], ['land', 'Lands'], ['fly', 'Flies in'], ['mix', 'Mixed']], 'How a new frame gets to its place. Jumps: it is just there, as before. Slides: from where the last frame was. Lands: drops in from bigger. Flies in: from off the picture, a side each cut. Mixed: each cut picks.'),   /* [gallery] */
          Object.assign(sl('gx_glmovet', 'Move time', 0.05, 1.5, 0.01, 0.3, (v) => v.toFixed(2) + ' s', 'How long the move takes. When cuts come faster than this, each one starts from where the frame is.'), { when: (v) => v.gx_glmove !== 'cut' }),
          Object.assign(sl('gx_glmoveover', 'Overshoot', 0, 1, 0.01, 0.3, offOr(pct), 'Goes a little past its place and settles back. Off: eases in smoothly.'), { when: (v) => v.gx_glmove !== 'cut' }),
        sl('gx_gledge', 'Edge glow', 0, 3, 0.01, 0.45, offOr(times)), sl('gx_gledgew', 'Edge width', 0, 6, 0.1, 1.2, (v) => (v < 0.05 ? 'off' : v.toFixed(1) + ' px')),
        sl('gx_glbox', 'Letterbox', 0, 0.12, 0.001, 0.025, offOr(pct), 'A black bar across the top.'),
        sl('gx_glsplit', 'Torn slices', 0, 1, 0.01, 0.35, offOr(pct), 'The chance a cut tears narrow slices out of the frame.'),
        sl('gx_glslices', 'Slices, up to', 0, 8, 1, 5, (v) => (v < 0.5 ? 'None' : v.toFixed(0)), 'Each cut tears between one and this many slices.'),
        ch('gx_glslicemode', 'Slices show', 'mix', [['mix', 'Mixed'], ['through', 'The outside'], ['same', 'One crop, repeated'], ['elsewhere', 'Crops from elsewhere']], 'Mixed: each cut picks one. One crop, repeated: every slice is a copy of the same strip of the picture.'),
        ch('gx_glslicedir', 'Slices run', 'up', [['up', 'Upright'], ['flat', 'Lying flat'], ['mix', 'Mixed']], 'Upright: tall strips spread across the frame. Lying flat: wide strips spread up and down it. Mixed: some of each, in the same cut.'),   /* [gallery] */
        sl('gx_glslicew', 'Slice width', 0.003, 0.2, 0.001, 0.047, (v) => (v * 100).toFixed(1) + '%', 'How wide a slice is, against the picture\'s width.'),   /* [gallery] */
        sl('gx_glslicevar', 'Width variety', 0, 1, 0.01, 0.75, (v) => (v < 0.005 ? 'All the same' : pct(v)), 'All the same: every slice exactly Slice width. Up: some narrower, some wider.'),   /* [gallery] */
        ch('gx_glsliceonly', 'Frame with slices', 'stays', [['stays', 'Stays'], ['only', 'Only the slices']], 'Only the slices: when a cut tears slices, the frame itself disappears and just the slices show, with the inside\'s look.'),   /* [gallery] */
        sl('gx_glshift', 'Shifted copy', 0, 1, 0.01, 0.2, offOr(pct), 'The chance the picture inside the frame is shifted against the outside.')] },
      { name: 'Treatments', rows: [
        { type: 'note', text: 'How often each treatment is picked for the inside and the outside of the frame.', when: { gx_glon: 'on' } },
        sl('gx_glwsrc', 'Picture as it is', 0, 1, 0.01, 0.3, offOr(pct)), sl('gx_glwcrush', 'Crushed dark', 0, 1, 0.01, 0.9, offOr(pct)),
        sl('gx_glwneg', 'Negative', 0, 1, 0.01, 0.5, offOr(pct)), sl('gx_glwblue', 'Blue', 0, 1, 0.01, 0.5, offOr(pct)),
        sl('gx_glwblack', 'Black', 0, 1, 0.01, 0.8, offOr(pct)), sl('gx_glwwhite', 'White', 0, 1, 0.01, 0.15, offOr(pct)),
        sl('gx_glwheld', 'Held frame', 0, 1, 0.01, 0.2, offOr(pct), 'A frame caught at the start of the cut, frozen while the rest moves on.'),
        sl('gx_glwbars', 'Bars', 0, 1, 0.01, 0.25, offOr(pct)),
        sl('gx_gloutline', 'Outline only', 0, 1, 0.01, 0.12, offOr(pct), 'The chance a cut is all black but the frame’s glowing edge.'),
        sl('gx_glcrush', 'Crush depth', 0, 1, 0.01, 0.4, pct), sl('gx_glneg', 'Negative strength', 0, 1, 0.01, 0.3, pct)] },
      { name: 'Stretch bars', rows: [
        sl('gx_glstretch', 'Bars', 0, 1, 0.01, 0.65, offOr(pct), 'The chance a cut lays bars over part of the frame: one row of the picture stretched to its full height.'),
        ch('gx_glbandwhere', 'Where', 'mix', [['mix', 'Mixed'], ['outside', 'Outside the frame'], ['abovebelow', 'Above and below it'], ['all', 'Everywhere']]),
        sl('gx_glbandw', 'Band width', 0.1, 1, 0.01, 0.55, pct), sl('gx_glcolmin', 'Thinnest bar', 1, 12, 0.5, 1.5, (v) => v.toFixed(1) + ' px'), sl('gx_glcolmax', 'Widest bar', 2, 40, 0.5, 9, (v) => v.toFixed(1) + ' px'),
        sl('gx_glbarbright', 'Bar brightness', 0.2, 3, 0.01, 1.3, times, 'Bars take their colour from the row of the picture they are stretched from; this lifts them.'),
        sl('gx_glbartint', 'Blue tint', 0, 1, 0.01, 0, offOr(pct), 'Mixes the bars toward the blue ramp from the Colour group.'),
        sl('gx_glflick', 'Flicker', 0, 1, 0.01, 0.5, offOr(pct), 'Each bar blinks on and off on its own.'), sl('gx_glflickrate', 'Flicker rate', 0.5, 30, 0.1, 9, (v) => v.toFixed(1) + ' /s'),
        sl('gx_glstrobe', 'Band strobe', 0, 1, 0.01, 0.3, offOr(pct), 'How often a whole band of bars blinks out together.'), sl('gx_glstroberate', 'Strobe rate', 0.5, 20, 0.1, 6, (v) => v.toFixed(1) + ' /s', 'With Safe flashing on, bands strobe at most three times a second.'),
        sl('gx_glhlines', 'Sideways lines', 0, 1, 0.01, 0.2, offOr(pct), 'The chance a cut adds a few rows stretched sideways beside the frame.')] },
      { name: 'Warp and smear', rows: [
        { type: 'note', text: 'From the Pixel sort glitches. Each has its own chance per cut.', when: { gx_glon: 'on' } },
        sl('gx_glwarp', 'Warp', 0, 1, 0.01, 0.4, offOr(pct), 'The chance a cut pulls rows out sideways from a centre, past a line, harder the further they go.'),
        ch('gx_glwarpshape', 'Warp shape', 'mix', [['mix', 'Mixed'], ['rows', 'Rows pulled sideways'], ['pinch', 'Pinch / bulge'], ['wave', 'Wave']], 'Rows pulled sideways: the Pixel sort warp, subtle on a land already made of horizontal lines. Pinch / bulge: the picture sucked in or blown out round a point. Wave: a band of rows bent side to side. Mixed: each cut picks one.'),
        ch('gx_glwarpbuild', 'Warp comes', 'always', [['always', 'Any time'], ['build', 'Near the peak of the build']]),
        sl('gx_glwarpamt', 'Warp depth', 0, 1, 0.01, 0.7, pct), sl('gx_glwarpwob', 'Warp wobble', 0, 1.5, 0.01, 0.6, offOr(times)), sl('gx_glwarpin', 'Warp grows in', 0, 2, 0.01, 0, (v) => (v > 0 ? (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s') : 'off'), 'Each cut starts with no warp and you see it stretch to its depth over this time: quickly at first, then settling. Off: it is there at once, as before.'),   /* [gallery] */
          sl('gx_glwarpmove', 'Warp keeps moving', 0, 1, 0.01, 0, offOr(pct), 'After it has grown the warp goes on swaying: its depth breathes and its line and centre wander.'),
          sl('gx_glwarpbend', 'Warp bend', 0, 1, 0.01, 0.5, offOr(pct)),
          ch('gx_glwarpwhere', 'Warp where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the warp shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),   /* [gallery] */
        sl('gx_glsmear', 'Smear', 0, 1, 0.01, 0.3, offOr(pct), 'The chance a cut blurs the picture along its lines, with a ghost copy beside it.'),
        sl('gx_glsmearpx', 'Smear length', 2, 80, 1, 30, (v) => v.toFixed(0) + ' px'), sl('gx_glghost', 'Ghost', 0, 1, 0.01, 0.6, offOr(pct)), sl('gx_glghostd', 'Ghost distance', 0, 160, 1, 40, (v) => v.toFixed(0) + ' px'),
          sl('gx_glsmearin', 'Smear grows in', 0, 2, 0.01, 0, (v) => (v > 0 ? (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s') : 'off'), 'Each cut starts sharp: the smear stretches out and the ghost slides away from the picture over this time. Off: they are there at once, as before.'),   /* [gallery] */
          sl('gx_glsmearmove', 'Smear keeps moving', 0, 1, 0.01, 0, offOr(pct), 'After that the smear goes on swelling and shrinking, and the ghost keeps drifting further away.'),
          ch('gx_glsmearwhere', 'Smear where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the smear and its ghost shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),   /* [gallery] */
        sl('gx_glcsplit', 'Colour split', 0, 1, 0.01, 0.35, offOr(pct), 'The chance a cut pulls red and blue apart.'), sl('gx_glcsplitpx', 'Split distance', 0, 30, 0.5, 8, (v) => v.toFixed(1) + ' px'),
          ch('gx_glcsplitwhere', 'Split where', 'both', [['both', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the colour split shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),   /* [gallery] */
        sl('gx_glhsl', 'Sideways slices', 0, 1, 0.01, 0.3, offOr(pct), 'The chance a cut pushes strips of rows left and right.'),
        sl('gx_glhslh', 'Strip height', 2, 80, 1, 18, (v) => v.toFixed(0) + ' px'), sl('gx_glhslpx', 'Strip shift', 0, 300, 1, 90, (v) => v.toFixed(0) + ' px'),
          ch('gx_glhslwhere', 'Strips where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the sideways strips shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.')] },
      { name: 'Rainbow', rows: [
        { type: 'note', text: 'Shows only where the picture is glitched: bars, warps, smears, slices and strips.', when: { gx_glon: 'on' } },
        sl('gx_glrb', 'Rainbow', 0, 1, 0.01, 0.45, offOr(pct), 'The chance a cut turns its glitched parts to spectrum.'), sl('gx_glrbamt', 'Strength', 0, 1, 0.01, 0.8, pct),
        ch('gx_glrbwhere', 'Rainbow where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the rainbow shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),   /* [gallery] */
          sl('gx_glrbin', 'Rainbow grows in', 0, 2, 0.01, 0, (v) => (v > 0 ? (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s') : 'off'), 'Each cut starts without the rainbow and it floods in over this time. Off: it is there at once, as before.'),   /* [gallery] */
          ch('gx_glrbon', 'Rainbow on', 'glitched', [['glitched', 'Torn parts only'], ['inside', 'Inside the frame too']], 'Torn parts only: bars, warps, smears, slices and strips. Inside the frame too: the whole framed picture can turn to spectrum, even when nothing is torn.'),
        ch('gx_glrbbuild', 'Rainbow comes', 'always', [['always', 'Any time'], ['build', 'Near the peak of the build']], 'Near the peak: as in Confluence Glitch, it only opens in the top quarter of the build.'),
        sl('gx_glrbdark', 'Into the darks', 0, 1, 0.01, 0.6, pct, 'Lets the spectrum reach darker parts of the picture. The land is mostly dark, so the rainbow needs this to show.'),
        sl('gx_glrbbands', 'Bands', 0.5, 12, 0.1, 3, (v) => v.toFixed(1)), sl('gx_glrbdither', 'Dither', 0, 1, 0.01, 0.5, pct), sl('gx_glrbspeed', 'Drift', -5, 5, 0.05, 1, (v) => v.toFixed(2))] },
      { name: 'Texture', rows: [
        sl('gx_glstip', 'Stipple', 0, 1, 0.01, 0.35, offOr(pct), 'Breaks the picture into specks, like a point scan.'), sl('gx_glblocks', 'Blocks', 0, 1, 0.01, 0.15, offOr(pct), 'The chance a cut breaks parts of the picture into stuck blocks, like a damaged stream.'),
        sl('gx_glgrain', 'Grain', 0, 1, 0.01, 0.15, offOr(pct)),
          ch('gx_glstipwhere', 'Stipple where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the stipple shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),
          ch('gx_glblockswhere', 'Blocks where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the blocks shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),
          ch('gx_glgrainwhere', 'Grain where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the grain shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.')] },
      { name: 'Mosaic & panels', rows: [
        { type: 'note', text: 'Three effects on one uneven grid, rolled again on every cut. Switch each on or off in Effects above.', when: { gx_glon: 'on' } },
        sub('Grid'),
        sl('gx_mzcols', 'Columns', 2, 48, 1, 9, (v) => Math.round(v) + '', 'How many columns the grid has. Rows follow, so cells come out roughly square before Unevenness. Low: giant blocks.', { lfo: false }),
        sl('gx_mzuneven', 'Unevenness', 0, 1, 0.01, 0.7, pct, 'At 0 every column and row is the same size. Higher: some become wide slabs and others thin slivers.'),
        sl('gx_mzgrid', 'Grid lines', 0, 1, 0.01, 0.12, offOr(pct), 'The grid itself, drawn faintly over the picture while a mosaic or panels are showing.'),
        sl('gx_mzfollow', 'Follows the picture', 0, 1, 0.01, 0.5, pct, 'At 0% panels and finely divided cells land anywhere. At 100% they go where the picture is brightest: loud ridges, spray, columns.'),
        sub('Mosaic'),
        sl('gx_mzmos', 'Mosaic', 0, 1, 0.01, 0.35, offOr(pct), 'The chance a cut turns the picture into blocks, each filled with the average colour of the picture under it.'),
          Object.assign(ch('gx_mzlook', 'Looks like', 'blocks', [['blocks', 'Blocks'], ['lines', 'Outlines']], 'Blocks: each cell filled with the colour under it. Outlines: only the cells\' edges, a fine grid over the picture that draws itself in.'), { seg: true }),   /* [gallery] */
        sl('gx_mzcover', 'Coverage', 0, 1, 0.01, 1, pct, 'The share of the grid that becomes mosaic. Below 100% the rest of the picture shows through.'),
        sl('gx_mzsub', 'Cells that subdivide', 0, 1, 0.01, 0.3, offOr(pct), 'The share of cells that split into smaller ones. The rest stay giant, and the contrast is the look.'),
        sl('gx_mzdepth', 'Depth', 1, 4, 1, 2, (v) => Math.round(v) + (v > 1 ? ' levels' : ' level'), 'How many times a cell can split again. Each level multiplies the count.', { lfo: false }),
        sl('gx_mzsplit', 'Splits up to', 2, 32, 1, 10, (v) => Math.round(v) + '', 'A splitting cell is cut into between 2 and this many strips. High numbers with Depth give bundles of hairlines.', { lfo: false }),
        ch('gx_mzsubdir', 'Strips run', 'mixed', [['mixed', 'Mixed'], ['vertical', 'Upright'], ['horizontal', 'Flat']]),
        Object.assign(sl('gx_mzout', 'Outlines', 0, 1, 0.01, 0.4, offOr(pct), 'A thin light edge on the subdivided cells and on some of the big ones.'), { when: (v) => v.gx_mzlook !== 'lines' }),
        Object.assign(sl('gx_mzlift', 'Brightness', 0.5, 5, 0.01, 1.8, times, 'An average of mostly dark picture is dark. This lifts the blocks.'), { when: (v) => v.gx_mzlook !== 'lines' }),
          ch('gx_mzwhere', 'Mosaic where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the mosaic shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),   /* [gallery] */
          Object.assign(sl('gx_mzldraw', 'Draw time', 0.05, 8, 0.01, 1, beatsF, 'How long each outline takes to draw itself round.'), { when: (v) => v.gx_mzlook === 'lines' }),
          Object.assign(sl('gx_mzlstag', 'Stagger', 0, 8, 0.01, 0.5, (v) => (v < 0.005 ? 'all at once' : beatsF(v)), 'The cells start one after another over this long, not all together.'), { when: (v) => v.gx_mzlook === 'lines' }),
          Object.assign(ch('gx_mzlafter', 'After drawing', 'erase', [['erase', 'Erase'], ['hold', 'Hold'], ['fade', 'Fade']], 'Erase: the lines run off the way they came. Hold: they stay until the next grid. Fade: they fade away.'), { when: (v) => v.gx_mzlook === 'lines' }),
          Object.assign(sl('gx_mzlhold', 'Hold', 0, 16, 0.01, 1, beatsF, 'How long the drawn grid stays before it goes (Hold: before a new one may replace it).'), { when: (v) => v.gx_mzlook === 'lines' }),
          Object.assign(sl('gx_mzlout', 'Out time', 0.05, 8, 0.01, 1, beatsF, 'How long it takes to erase or fade.'), { when: (v) => v.gx_mzlook === 'lines' && v.gx_mzlafter !== 'hold' }),
          Object.assign(sl('gx_mzlw', 'Line width', 0.5, 6, 0.1, 1, (v) => v.toFixed(1) + ' px', 'In screen pixels. The colour is the Tracker tab\'s.'), { when: (v) => v.gx_mzlook === 'lines' }),
          Object.assign(sl('gx_mzlop', 'Line opacity', 0.05, 1, 0.01, 0.9, pct), { when: (v) => v.gx_mzlook === 'lines' }),
        sub('Negative panels'),
        sl('gx_mzpan', 'Negative panels', 0, 1, 0.01, 0.45, offOr(pct), 'The chance a cut shows slabs of the grid in negative.'),
        sl('gx_mzpn', 'How many', 1, 24, 1, 9, (v) => 'about ' + Math.round(v), '', { lfo: false }),
        ch('gx_mzbias', 'Bias', 'vertical', [['vertical', 'Vertical'], ['horizontal', 'Horizontal'], ['mixed', 'Mixed']], 'Which way the slabs run.'),
        sl('gx_mzplen', 'Up to', 1, 12, 1, 4, (v) => Math.round(v) + (v > 1 ? ' cells long' : ' cell long'), '', { lfo: false }),
        sl('gx_mzneg', 'Negative strength', 0, 1, 0.01, 1, pct),
        sl('gx_mzdim', 'Dim the rest', 0, 1, 0.01, 0.35, offOr(pct), 'How much the picture outside the panels is darkened.'),
          ch('gx_mzpanwhere', 'Panels where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the negative panels (and the dimming) shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),   /* [gallery] */
          ch('gx_mzmove', 'Panels move', 'cut', [['cut', 'Jump'], ['wipe', 'Wipe open'], ['land', 'Land'], ['fly', 'Fly in'], ['mix', 'Mixed']], 'How each panel arrives. Jump: just there, as before. Wipe open: grows along its length. Land: drops in from bigger. Fly in: from off the picture, along its length. Mixed: each panel picks.'),
          Object.assign(sl('gx_mzmovet', 'Panel move time', 0.05, 1.5, 0.01, 0.35, (v) => v.toFixed(2) + ' s'), { when: (v) => v.gx_mzmove !== 'cut' }),
          Object.assign(sl('gx_mzstagger', 'Stagger', 0, 1, 0.01, 0.5, offOr(pct), 'Panels arrive one after another instead of all together.'), { when: (v) => v.gx_mzmove !== 'cut' }),
          Object.assign(sl('gx_mzmoveover', 'Panel overshoot', 0, 1, 0.01, 0.3, offOr(pct)), { when: (v) => v.gx_mzmove !== 'cut' }),
          sl('gx_mzdrift', 'Panels drift', 0, 2, 0.01, 0, offOr(times), 'Panels keep moving along their length, upright ones up or down, flat ones sideways, and come round the other side. The network moves with them.'),   /* [gallery] */
          Object.assign(sl('gx_mzdriftvar', 'Drift variety', 0, 1, 0.01, 0.6, offOr(pct), 'How different their speeds are. Off: all the same speed.'), { when: (v) => v.gx_mzdrift > 0 }),
          Object.assign(ch('gx_mzdriftway', 'Drift way', 'own', [['own', 'Each its own'], ['same', 'All one way']], 'Each its own: up or down (left or right) per panel. All one way: the same way for all, a new way each cut.'), { when: (v) => v.gx_mzdrift > 0 }),
        sub('Panel network'),
        sl('gx_mznet', 'Network', 0, 1, 0.01, 0.8, offOr(pct), 'The chance that a cut with panels also joins them with lines. Colour, width, opacity and line style come from the Tracker tab\'s lines, so they match.'),
        sl('gx_mzlk', 'Links each', 1, 4, 1, 2, (v) => Math.round(v) + '', 'Each panel is joined to this many of its nearest.', { lfo: false }),
        sl('gx_mzoff', 'Lines off the frame', 0, 1, 0.01, 0.25, offOr(pct), 'The share of panels that also send a line out past the top or bottom edge.'),
      ] },
      { name: 'Colour', rows: [{ type: 'color', colors: [{ k: 'gx_gldeep', label: 'Deep', value: '#03050e' }, { k: 'gx_glblue', label: 'Blue', value: '#1d35f2' }, { k: 'gx_glice', label: 'Ice', value: '#cfe2ff' }, { k: 'gx_gledgecol', label: 'Edge', value: '#dfeaff' }] }] },
    ] };


  /* ---- the Sound tab: where the sound comes from, the shape it takes, how it travels, and how it turns to dust ---- */
  /* the audio file: Load audio and Play / Stop are on the floating bar; here the panel only says what is loaded */
  const SND_INPUT = (() => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac'; inp.hidden = true;
    inp.addEventListener('change', () => { if (inp.files && inp.files[0]) sndLoad(inp.files[0]); inp.value = ''; }); (document.body || document.documentElement).appendChild(inp); return inp;   /* [gallery] the kit may load in <head>, before the body */ })();
  function sndPick() { SND.want = true; sndUnlock(); SND_INPUT.click(); }        // the audio is switched on here, inside the click, so it is allowed to sound
  const SOUND_FILE_ROW = { type: 'custom', build(d) {
    const name = document.createElement('div'); name.className = 'ctl-note'; d.appendChild(name);
    SND.ui = () => {
      const running = SND.playing && SND.ctx && SND.ctx.state === 'running';
      name.textContent = !SND.name ? 'No file yet. Drop one anywhere on the page, or Load audio on the bar. Until then the built-in sound plays.' : SND.buf && !running ? SND.name + ', stopped' : SND.name;
      try { panel.barLabel('play', running ? 'Stop' : 'Play'); } catch (e) { /* the panel is still being built */ }
    };
    SND.ui();
  } };
  const SOUND_TAB = { id: 'sound', name: 'Sound', groups: [
    { name: 'Source', rows: [
      ch('son', 'Spectrogram', 'on', [['on', 'On'], ['off', 'Off']], 'On: the land is built from sound. Off: the plain Confluence Terrain land.'),
      ch('ssrc', 'Listen to', 'gen', [['gen', 'Built-in sound'], ['file', 'Audio file']], 'Built-in sound: a silent, made-up track that plays in time with the tempo (kick, bass, clap, hats, notes, chord, sweeps). Audio file: a track you load or drop on the page; it plays out loud and loops.'),
      sl('svol', 'Volume', 0, 1, 0.01, 0.8, pct, 'How loud the audio file plays. It does not change the picture.', { lfo: false }),
      ch('skick', 'Kicks follow', 'tempo', [['tempo', 'The tempo'], ['sound', 'The bass']], 'The tempo: kicks land on the beat set in Time & motion. The bass: with an audio file playing, a kick fires whenever the low end hits.'),
      SOUND_FILE_ROW,
    ] },
    { name: 'Hearing', rows: [
      ch('sauto', 'Auto level', 'on', [['on', 'On'], ['off', 'Off']], 'Audio files: follows how loud the track is, so quiet and loud tracks both fill the land. Off: the land is as tall as the track is loud.'),
      sl('spick', 'Pick out notes', 0, 1, 0.01, 0.4, pct, 'Music is a wash of sound with notes standing out of it. This takes the wash away, so notes and hits rise as separate ridges instead of one broad swell.'),
      sl('sgain', 'Sensitivity', 0.2, 4, 0.01, 1, times, 'How strongly the sound registers. Raise it for quiet tracks.'),
      sl('sgate', 'Floor', 0, 0.7, 0.005, 0.1, f2, 'Anything quieter than this is left flat, so only what stands out makes land.'),
      sl('stilt', 'Treble lift', 0, 1, 0.01, 0.45, pct, 'High pitches are usually quieter than low ones. This lifts them so the whole width of the land is used.'),
      sl('ssmooth', 'Smoothing', 0, 0.95, 0.01, 0.4, pct, 'Low: every flicker shows. High: sounds swell and linger.'),
    ] },
    { name: 'Built-in sound', rows: [
      sl('gdrum', 'Drums', 0, 1.5, 0.01, 1, pct, 'Kick on every beat (far left), clap on 2 and 4 (middle), hats (far right). They drop out for four bars in every sixteen.'),
      sl('gbass', 'Bass', 0, 1.5, 0.01, 1, pct, 'One low note a beat with two overtones.'),
      sl('gmel', 'Notes', 0, 1.5, 0.01, 1, pct, 'A pattern of short notes in the middle, repeating every two bars.'),
      sl('gpad', 'Chord', 0, 1.5, 0.01, 1, pct, 'Three slow, drifting voices that leave long ridges.'),
      sl('gsweep', 'Sweeps', 0, 1.5, 0.01, 1, pct, 'A line that climbs across the land through the last two bars of every eight, then a splash.'),
    ] },
    { name: 'Shape', rows: [
      ch('form', 'Form', 'land', [['land', 'Land'], ['ring', 'Ring'], ['tunnel', 'Tunnel'], ['curtain', 'Curtain']], 'Land: pitch runs across, time runs into the distance. Ring: pitch wraps round a circle and time spreads outward like a record. Tunnel: pitch wraps round you and time runs down the tube. Curtain: a standing wall, new sound at the bottom, history rising. Each form wants its own camera: the looks of the same names set one.'),
      sl('fmr', 'Radius', 0.1, 6, 0.01, 1.2, f2, 'Ring: the size of the hole in the middle. Tunnel: how wide the tube is.'),
      sl('fmarc', 'How far round', 0.2, 1, 0.01, 1, pct, 'Ring and tunnel: 100% closes the circle. Less leaves a fan or an open arch.'),
      sl('fmscale', 'Time stretch', 0.1, 1.5, 0.01, 0.45, f2, 'Ring: how far the history spreads outward. Curtain: how tall the wall stands.'),
      ch('slay', 'Pitch runs', 'lowhigh', [['lowhigh', 'Low to high'], ['lowmid', 'Lows in the middle'], ['highmid', 'Highs in the middle']], 'Low to high: bass on the left, treble on the right. The other two mirror the sound about the centre, which also closes the seam on the ring and the tunnel.'),
      sl('sheightS', 'Loudness to height', 0, 6, 0.01, 2.0, f2, 'How tall a loud sound stands.'),
      sl('ssharp', 'Contrast', 0.4, 4, 0.01, 1.5, f2, 'Low: everything swells. High: only the loudest sounds rise, as thin ridges.'),
      sl('skeep', 'Land underneath', 0, 1, 0.01, 0.12, pct, 'How much of the Confluence Terrain land (Land tab) shows through under the sound.'),
      sl('swarp', 'Warp with age', 0, 2, 0.01, 0.5, f2, 'New sound is drawn true; as it ages it swirls and folds, the way the Terrain land does.'),
    ] },
    { name: 'Time', rows: [
      ch('sdir', 'Sound travels', 'away', [['away', 'Away from you'], ['toward', 'Toward you']], 'Away: sound is born in front of you and recedes. Toward: it is born at the horizon and arrives.'),
      sl('shist', 'History', 2, 60, 0.1, 10, (v) => v.toFixed(1) + ' s', 'How many seconds of sound the land holds, from the now line to its far edge. Shorter moves faster.'),
      sl('snow', 'Now line', 0, 0.5, 0.005, 0.33, pct, 'Where sound is born, measured in from the edge of the land. The ground before the line is flat and waiting.'),
      sl('sfut', 'Before the line', 0, 1, 0.01, 0.22, pct, 'How bright the flat, waiting ground before the now line is.'),
      sl('svoice', 'Voice stays near now', 0, 1, 0.01, 0.4, pct, 'Spray, streaks, columns on crests and peak glow all come off loud sound. This keeps them to sound that has just been made, so they read as its voice; at 0% old sound keeps throwing them too.'),
      sl('svspray', 'Loud sprays more', 0, 4, 0.01, 1.5, times, 'The louder the sound right now, the more spray flies (Time & motion → Spray sets the base amount).'),
    ] },
    { name: 'Memory', rows: [
      sl('ers', 'Erosion starts', 0, 1, 0.01, 0.28, pct, 'How old sound is (as a share of the History) before the land starts letting its dots go.'),
      sl('erspan', 'Erodes over', 0.02, 1, 0.01, 0.5, pct, 'How long the erosion takes. Short: the land crumbles along a line. Long: it thins out gradually.'),
      sl('erflat', 'Land sinks', 0, 1, 0.01, 0.75, pct, 'As it erodes, the land also settles back toward flat.'),
      sl('erlife', 'Free dust lasts', 0, 20, 0.05, 5, offOr(secs), 'How long a freed speck drifts before it has faded out. Off: dots simply stay on the land.'),
      sl('errest', 'Comes to rest', 0.05, 10, 0.05, 1.6, secs, 'A freed speck keeps moving with the land at first, then is left behind. Short: it stops almost at once and the land slides out from under it.'),
      sl('erlift', 'Lift', -1.5, 1.5, 0.01, 0.14, f2, 'Above 0 the dust rises like ash; below 0 it falls.'),
      sl('erwind', 'Wind', -1.5, 1.5, 0.01, 0.1, f2, 'Blows the dust sideways.'),
      sl('erturb', 'Turbulence', 0, 2, 0.01, 0.5, f2, 'How far the dust is stirred off its path.'),
      sl('erturbs', 'Swirl size', 0.1, 3, 0.01, 0.8, f2, 'Low: broad slow swirls. High: fine curls.'),
      sl('erbright', 'Dust brightness', 0, 4, 0.01, 2, times),
      sl('ercol', 'Colour by age', 0, 1, 0.01, 0.85, pct, 'A speck is the Fresh colour when it is let go, shifts to Mid-life, then to Old before it fades.'),
      { type: 'color', colors: [{ k: 'ec0', label: 'Fresh', value: '#f4efe6' }, { k: 'ec1', label: 'Mid-life', value: '#6f9dff' }, { k: 'ec2', label: 'Old', value: '#8a4bff' }] },
    ] },
  ] };
  const GRID_TAB = { id: 'cfx-grid', name: 'Grid', groups: [
    { name: 'Grid', rows: [
      { type: 'note', text: 'The finished picture cut into a grid of cells; each cell shows its own shifted, squeezed or turned piece of it. Every slider can be animated: tap ∿ beside it for an LFO.' },
      ch('gx_gron', 'Grid repeater', 'off', [['off', 'Off'], ['on', 'On']]),
      ch('gx_grwhen', 'Shows', 'always', [['always', 'All the time'], ['glitch', 'With glitch cuts'], ['kick', 'On kicks'], ['beat', 'On the beat'], ['random', 'At random'], ['hand', 'By hand (B)']], 'All the time, or as a glitch layer that comes in, holds and goes out. With glitch cuts: some glitch cuts bring the grid in (Glitch must be on). B brings it in by hand in any of these.'),
      sl('gx_grchance', 'Chance', 0, 1, 0.01, 0.5, pct, 'The chance each glitch cut, kick or beat brings the grid in.'),
      sl('gx_grevery', 'Every', 1, 16, 1, 4, (v) => '× ' + Math.round(v), 'Every how many kicks or beats it may come in.', { lfo: false }),
      sl('gx_grrate', 'How often', 0.02, 3, 0.01, 0.3, (v) => (1 / v).toFixed(1) + ' s', 'At random: about how long between appearances.'),
      ch('gx_grtrans', 'In and out', 'unfold', [['unfold', 'Unfold'], ['grow', 'Grow'], ['fade', 'Fade'], ['cut', 'Cut']], 'Unfold: the clean picture splits into cells and every shift, turn and squeeze grows out of nothing, then folds back. Grow: from one big cell to the full grid. Fade: the grid fades over the picture. Cut: on and off, no transition.'),
      sl('gx_grin', 'In', 0, 2, 0.01, 0.25, secs),
      sl('gx_grhold', 'Hold', 0, 8, 0.01, 0.6, secs, 'How long it stays fully in. Another trigger while it is in keeps it longer.'),
      sl('gx_grholdvar', 'Hold variety', 0, 1, 0.01, 0.3, offOr(pct)),
      sl('gx_grout2', 'Out', 0, 3, 0.01, 0.4, secs),
      ch('gx_grreshuf', 'Each time', 'each', [['each', 'A new layout'], ['same', 'The same layout']]),
      sl('gx_gramt', 'Mix', 0, 1, 0.01, 1, pct),
      sl('gx_grcols', 'Cells across', 1, 64, 1, 12, (v) => v.toFixed(0)),
      ch('gx_grrowsmode', 'Cells down', 'square', [['square', 'Follow the shape'], ['set', 'Set']]),
      sl('gx_grcellar', 'Cell shape', 0.2, 5, 0.01, 1, (v) => v.toFixed(2), 'Width over height of each cell: 1 square, above 1 wide, below 1 tall.'),
      sl('gx_grrows', 'Cells down', 1, 64, 1, 12, (v) => v.toFixed(0)),
      sl('gx_grstagger', 'Stagger', 0, 1, 0.01, 0, offOr(pct), 'Every other row slides along by up to half a cell, like brickwork.'),
      sl('gx_grgap', 'Gap', 0, 12, 0.1, 0, (v) => v ? v.toFixed(1) + ' px' : 'Off', 'A line of the Outside colour between cells.'),
    ] },
    { name: 'Shift & shape', rows: [
      sl('gx_grshx', 'Grid shift X', -1, 1, 0.01, 0.35, (v) => v.toFixed(2), 'Above 0: every cell is pulled toward the same piece across, so the picture repeats along each row. Below 0: cells push apart, with gaps.'),
      sl('gx_grshy', 'Grid shift Y', -1, 1, 0.01, 0, (v) => v.toFixed(2), 'The same, down the columns.'),
      sl('gx_grrepeat', 'Repeat one piece', 0, 1, 0.01, 0, offOr(pct), 'Pulls every cell to the centre of the picture, until every cell shows the same piece.'),
      sl('gx_grsqueeze', 'Squeeze', -1, 1, 0.01, 0.3, (v) => v.toFixed(2), 'Above 0: each cell squeezes more of the picture in across. Below 0: it zooms in.'),
      sl('gx_grsqspread', 'Squeeze spread', 0, 1, 0.01, 1, (v) => v < 0.005 ? 'Even' : pct(v), 'Even: every cell is squeezed the same. From the middle: no squeeze in the middle column, growing toward the sides, twice as strong at the edges.'),   /* [gallery] */
      sl('gx_grcompy', 'Compression Y', -1, 1, 0.01, 0, (v) => v.toFixed(2), 'The same, top to bottom.'),
      sl('gx_grrot', 'Rotation', -180, 180, 1, 0, (v) => v.toFixed(0) + '°', 'Turns the piece inside each cell. Where it turns past the picture, the cell shows the Outside colour in sharp triangles.'),
      ch('gx_grrotmode', 'Turn', 'all', [['all', 'All the same way'], ['checker', 'Checkerboard'], ['random', 'Each its own']]),
      ch('gx_grflip', 'Flip', 'none', [['none', 'None'], ['alt', 'Alternate'], ['random', 'Random']]),
      ch('gx_grout', 'Outside', 'black', [['black', 'Black'], ['white', 'White'], ['wrap', 'Repeat'], ['mirror', 'Mirror'], ['orig', 'Original']], 'What a cell shows where its piece runs past the picture\'s edge, and in gaps and empty cells.'),
    ] },
    { name: 'Randomness', rows: [
      sl('gx_grrshift', 'Random shift', 0, 1, 0.01, 0, offOr(pct), 'Each cell is shifted by its own fixed random amount.'),
      sl('gx_grrscale', 'Random size', 0, 1, 0.01, 0, offOr(pct), 'Each cell zooms by its own random amount.'),
      sl('gx_grempty', 'Empty cells', 0, 1, 0.01, 0, offOr(pct), 'The share of cells left as the Outside colour.'),
      ch('gx_grshuffle', 'Reshuffle on kicks', 'off', [['off', 'Off'], ['on', 'On']], 'Each kick deals out a new random layout.'),
      { type: 'buttons', when: { gx_gron: 'on' }, buttons: [{ label: 'Reshuffle', onClick: () => gridReshuffle() }] },
    ] },
    { name: 'Waves', rows: [
      { type: 'note', text: 'A wave travels across the grid, turning, shifting, squeezing or sizing each cell a moment after its neighbour.', when: { gx_gron: 'on' } },
      ch('gx_grwon', 'Waves', 'off', [['off', 'Off'], ['on', 'On']]),
      ch('gx_grwdir', 'Direction', 'across', [['across', 'Left to right'], ['down', 'Top to bottom'], ['diag', 'Diagonal'], ['centre', 'From the centre'], ['spiral', 'Spiral']]),
      ch('gx_grwshape', 'Shape', 'sine', [['sine', 'Smooth'], ['pulse', 'Pulse'], ['steps', 'Steps'], ['saw', 'Sweep']], 'Smooth: a rolling sine. Pulse: a narrow band runs through a still grid. Steps: cells snap between three positions. Sweep: a ramp that resets.'),
      sl('gx_grwlen', 'Waves across', 0.1, 6, 0.01, 1, (v) => v.toFixed(2), 'How many waves fit across the picture.'),
      sl('gx_grwrot', 'Turn', -180, 180, 1, 30, (v) => v.toFixed(0) + '°'),
      sl('gx_grwshift', 'Shift', -1, 1, 0.01, 0, (v) => v.toFixed(2)),
      sl('gx_grwsq', 'Squeeze', -1, 1, 0.01, 0, (v) => v.toFixed(2)),
      sl('gx_grwsize', 'Size', -1, 1, 0.01, 0, (v) => v.toFixed(2), 'Zooms each cell in and out as the wave passes.'),
      sl('gx_grwspeed', 'Speed', -3, 3, 0.01, 0.4, times, 'Below 0 the wave runs the other way.'),
      sl('gx_grwkick', 'Kick surge', 0, 4, 0.01, 0, offOr(times)),
    ] },
    { name: 'Scroll', rows: [
      ch('gx_grscroll', 'Scroll', 'off', [['off', 'Off'], ['rows', 'Rows sideways'], ['cols', 'Columns up & down'], ['both', 'Both']]),
      ch('gx_grscpat', 'Pattern', 'alt', [['same', 'All together'], ['alt', 'Alternate ways'], ['own', 'Each its own speed']]),
      sl('gx_grscspeed', 'Speed', -4, 4, 0.01, 0.6, (v) => v.toFixed(2) + ' cells/s'),
      ch('gx_grsccarry', 'Picture', 'off', [['off', 'Stays put'], ['on', 'Travels with the cells']], 'Stays put: the grid slides over a still picture, so the repeats and turns ride across it. Travels: each cell carries its piece, like a ticker, wrapping round.'),
      sl('gx_grsckick', 'Kick surge', 0, 4, 0.01, 0, offOr(times), 'Each kick throws the rows along faster for a moment.'),
    ] },
    { name: 'Uneven sizes', rows: [
      { type: 'note', text: 'Rows and columns of different sizes: a steady growth from one side to the other, and swells that roll through, so each row or column grows and shrinks on its own.', when: { gx_gron: 'on' } },
      sl('gx_grrowgrow', 'Rows grow', -1, 1, 0.01, 0, (v) => Math.abs(v) < 0.005 ? 'Even' : (v > 0 ? 'Thin at top ' : 'Thin at bottom ') + Math.round(Math.abs(v) * 100) + '%', 'Above 0: thin compressed rows at the top, taller and taller toward the bottom. Below 0: the other way up.'),
      sl('gx_grcolgrow', 'Columns grow', -1, 1, 0.01, 0, (v) => Math.abs(v) < 0.005 ? 'Even' : (v > 0 ? 'Thin at left ' : 'Thin at right ') + Math.round(Math.abs(v) * 100) + '%'),
      sl('gx_grwiden', 'Widen row by row', -2, 2, 0.01, 0, (v) => Math.abs(v) < 0.005 ? 'Off' : '×' + Math.pow(2, Math.abs(v) * 2).toFixed(1) + (v > 0 ? ' wider at bottom' : ' wider at top'), 'Each row has fewer, wider cells than the one above (or the other way), so the top is a fine grid of slivers and the bottom big blocks.'),
      ch('gx_grswell', 'Swells', 'off', [['off', 'Off'], ['rows', 'Rows'], ['cols', 'Columns'], ['both', 'Both']], 'Sizes roll through the grid: one row (or column) grows while its neighbours shrink, smoothly.'),
      sl('gx_grswamt', 'Swell depth', 0, 0.95, 0.01, 0.6, pct),
      sl('gx_grswn', 'Swells across', 0.3, 8, 0.01, 1.5, (v) => v.toFixed(2), 'How many big and small patches fit across the picture.'),
      sl('gx_grswspeed', 'Swell speed', -2, 2, 0.01, 0.2, times),
      sl('gx_grswkick', 'Kick surge', 0, 4, 0.01, 0, offOr(times)),
    ] },
    { name: 'Breathing', rows: [
      { type: 'note', text: 'The grid smoothly gets finer and coarser, growing from the centre.', when: { gx_gron: 'on' } },
      ch('gx_grbmode', 'Breathing', 'off', [['off', 'Off'], ['free', 'Steady breath'], ['beat', 'New size on the beat'], ['kick', 'New size on kicks']]),
      sl('gx_grbamt', 'Range', 0, 3, 0.01, 1, (v) => '×' + Math.pow(2, v).toFixed(1), 'How far it goes each way: ×2 means from half the cells to twice as many.'),
      sl('gx_grbrate', 'Rate', 0.01, 2, 0.01, 0.1, (v) => (1 / v).toFixed(1) + ' s', 'One breath in and out.'),
      sl('gx_grbevery', 'Every', 1, 16, 1, 4, (v) => Math.round(v) + ' beats', '', { lfo: false }),
      sl('gx_grbglide', 'Glide', 0.05, 4, 0.01, 0.8, secs, 'How long it takes to ease to each new size.'),
    ] },
    { name: 'Motion', rows: [
      sl('gx_grrand', 'Random motion', 0, 1, 0.01, 0.15, offOr(pct), 'Each cell drifts on its own path, so the pieces slide past each other.'),
      sl('gx_grspeed', 'Speed', 0, 3, 0.01, 0.4, times),
      sl('gx_grkick', 'Kick surge', 0, 4, 0.01, 0, offOr(times), 'Each kick speeds the drift up for a moment.'),
    ] },
  ] };
  // [gallery] the Slices style: a Style choice under the switch, its own group, and the Cells-only groups hidden while it is on
  {
    const S = { gx_grstyle: 'slices' }, Cc = { gx_grstyle: 'cells' };
    const rows0 = GRID_TAB.groups[0].rows, at = rows0.findIndex((r) => r.k === 'gx_gron') + 1;
    rows0.splice(at, 0, ch('gx_grstyle', 'Style', 'cells', [['cells', 'Cells'], ['slices', 'Slices']], 'Cells: the picture cut into a grid, each cell shifted, squeezed or turned (Spectrogram\'s grid). Slices: a few rows, each cut into vertical slices, fine at the sides and wide in the middle; each slice a crisp piece of the picture, nudged and squeezed, so it stutters and repeats.'));
    ['gx_grcols', 'gx_grrowsmode', 'gx_grcellar', 'gx_grrows', 'gx_grstagger', 'gx_grgap'].forEach((k) => { const r = rows0.find((x) => x.k === k); if (r) r.when = Object.assign({}, r.when, Cc); });
    rows0.forEach((r) => { if (r.k === 'gx_grcellar') r.when = Object.assign({}, r.when, { gx_grrowsmode: 'square' }); if (r.k === 'gx_grrows') r.when = Object.assign({}, r.when, { gx_grrowsmode: 'set' }); });   // [gallery] one Cells down at a time
    GRID_TAB.groups.forEach((g, i) => { if (i > 0) g.rows.forEach((r) => { r.when = Object.assign({}, r.when, Cc); }); });
    const pc = (v) => Math.round(v * 100) + '%', sh = (v) => (v * 100).toFixed(1) + '%', W = { when: S };
    GRID_TAB.groups.splice(1, 0, { name: 'Slices', rows: [
      { type: 'note', text: 'Rows of uneven height, each cut into its own vertical slices. Each slice shows a sharp piece of the picture, nudged and squeezed, so the picture stutters and repeats, most at the sides. Reshuffle (or Each time: A new layout) deals new slices.', when: S },
      sl('gx_slrows', 'Rows', 1, 8, 1, 4, (v) => Math.round(v) + '', 'How many horizontal bands the picture is cut into. Each has its own slices, so they don\'t line up.', { when: S, lfo: false }),
      sl('gx_slrowvar', 'Row variety', 0, 1, 0.01, 0.6, offOr(pc), 'Off: rows of equal height. Up: some tall, some short.', W),
      sl('gx_sln', 'Slices across', 2, 60, 1, 16, (v) => Math.round(v) + '', 'About how many slices in each row, before the thin slivers.', W),
      sl('gx_slsides', 'Finer at the sides', 0, 1, 0.01, 0.6, offOr(pc), 'Off: slices spread evenly. Up: wide slices in the middle, thinner and thinner toward the sides.', W),
      sl('gx_slvar', 'Width variety', 0, 1, 0.01, 0.5, offOr(pc), 'Off: even slices. Up: uneven widths, and some slices split into thin slivers.', W),
      sl('gx_slshare', 'Share affected', 0, 1, 0.01, 0.85, pc, 'How many slices are touched. The rest show the picture as it is.', W),
      sl('gx_sldx', 'Shift sideways', 0, 0.2, 0.001, 0.03, sh, 'How far each slice\'s piece moves sideways, as a share of the picture. Small amounts double the picture slightly out of step.', W),
      sl('gx_sldy', 'Shift up / down', 0, 0.2, 0.001, 0.01, sh, '', W),
      sl('gx_slsq', 'Squeeze', -1, 1, 0.01, 0.35, (v) => v.toFixed(2), 'Above 0: each slice holds more of the picture, squeezed in, so thin slices repeat it. Below 0: it zooms in.', W),
      sl('gx_slsqspread', 'Squeeze spread', 0, 1, 0.01, 1, (v) => v < 0.005 ? 'Even' : pc(v), 'Even: every slice is squeezed the same. From the middle: none in the middle, growing toward the sides.', W),
      Object.assign(sub('Extras'), W),
      sl('gx_slsmear', 'Smear', 0, 1, 0.01, 0, offOr(pc), 'Pixel stretch: in each slice one line of pixels is held and repeated to the slice\'s edge, so that part turns to hard streaks. Up: more slices smeared, and longer.', W),
      Object.assign(ch('gx_sldir', 'Smear way', 'up', [['side', 'Sideways'], ['up', 'Up and down'], ['mixed', 'Mixed']], 'Up and down: a row is held and stretched down (or up) the slice, vertical streaks. Sideways: a column is held and stretched across, horizontal streaks. Mixed: some of each.'), W),
      sl('gx_slblur', 'Blur', 0, 1, 0.01, 0, offOr(pc), 'Softens the streaks a little across their direction.', W),
      sl('gx_slalpha', 'Opacity', 0, 1, 0.01, 1, pc, 'Below 100%: slices are see-through over the picture, each a little different.', W),
      sl('gx_slsoft', 'Soft edges', 0, 1, 0.01, 0, offOr(pc), 'Fades each slice in from its edges instead of a hard cut.', W),
      sl('gx_slblocks', 'Blocks', 0, 8, 1, 0, (v) => (Math.round(v) ? Math.round(v) + '' : 'None'), 'Loose rectangles of different sizes laid on top, treated the same way.', { when: () => false, lfo: false }),
      sl('gx_sllines', 'Lines', 0, 1, 0.01, 0, offOr(pc), 'Fine streak lines across the whole effect, row by row.', { when: () => false }),
      sl('gx_sldrift', 'Drift', 0, 1, 0.01, 0.05, offOr(pc), 'The pieces slowly slide around their place, at the Motion speed.', W),
      sl('gx_sltravel', 'Travel', 0, 1, 0.01, 0, offOr(pc), 'The slices themselves run sideways, each row at its own speed and way, round and round; the picture stays put under them. Kicks and hits speed it up for a moment, as they do Slide.', W),
      sl('gx_slslide', 'Slide', 0, 1, 0.01, 0, offOr(pc), 'The pieces run sideways through their slices, like moving strips. Up: faster. Kicks speed it up with the Motion kick.', W),
      Object.assign(ch('gx_slslideway', 'Slide way', 'own', [['own', 'Each its own'], ['rows', 'Rows take turns'], ['same', 'All together']], 'Each its own: every slice its own speed, some left, some right. Rows take turns: one row left, the next right. All together: everything runs one way.'), { when: (v) => v.gx_grstyle === 'slices' && v.gx_slslide > 0.005 }),
    ] });
    GRID_TAB.groups.forEach((g) => g.rows.forEach((r) => { if (r.k === 'gx_grtrans') r.tip = 'Unfold: the clean picture splits and every shift, squeeze and slide grows out of nothing (Slices: slice by slice), then folds back. Grow: Cells go from one big cell to the full grid; Slices spread from the middle outward. Fade: it fades over the picture. Cut: on and off, no transition.'; }));
    const mo = GRID_TAB.groups.find((g) => g.name === 'Motion');
    // [gallery] trimmed: no rotation, no random motion. Motion's Speed and surge only move Slices now (Drift, Slide), so they live there
    const NO = () => false;
    GRID_TAB.groups.forEach((g) => g.rows.forEach((r) => { if (['gx_grrot', 'gx_grrotmode', 'gx_grwrot', 'gx_grrand'].includes(r.k)) r.when = NO; }));
    if (mo) {
      const sp = mo.rows.find((r) => r.k === 'gx_grspeed'), kk = mo.rows.find((r) => r.k === 'gx_grkick');
      GRID_TAB.groups.splice(GRID_TAB.groups.indexOf(mo), 1);
      const slg = GRID_TAB.groups.find((g) => g.name === 'Slices');
      if (sp) slg.rows.push(Object.assign({}, sp, { label: 'Motion speed', tip: 'How fast Drift moves.', when: S }));
      if (kk) slg.rows.push(Object.assign({}, kk, { tip: 'Each kick speeds Drift, Slide and Travel up for a moment.', when: S }));
    }
    const rnd = GRID_TAB.groups.find((g) => g.name === 'Randomness');   // reshuffling deals new slices too
    if (rnd) rnd.rows.forEach((r) => { if ((r.k === 'gx_grshuffle' || r.type === 'buttons') && r.when) { r.when = Object.assign({}, r.when); delete r.when.gx_grstyle; } });
  }

  /* ------------------------------------------------ the panel */
  const create = C.createPanel;
  function createPanel(opt) {
    opt = Object.assign({}, opt);
    if ((opt.tabs || []).some((t) => t && t.id === 'glitch')) return create(opt);     // Spectrogram: it has this glitch already
    const used = {}; Object.keys(opt.shortcuts || {}).forEach((k) => { used[k.toLowerCase()] = true; });
    MIX_KEY = used.g ? '0' : 'g';
    if (RND) RND.ignoreKeys(['1', '2', '3', '4', '5', '6', '7', '8', MIX_KEY]);       // played keys record themselves
    isPaused = typeof opt.isPaused === 'function' ? opt.isPaused : () => false;
    const PADS = { name: 'Pads', id: 'gx-pads', open: true, rows: [
      { type: 'note', text: 'Tap a pad for a burst of cuts, hold it to keep them coming. Each pad features one look; Cut is a plain cut. Keys 1–8, and ' + MIX_KEY.toUpperCase() + ' or Glitch on the bar for a cut.' },
      { type: 'custom', build: (el) => buildPads(el) },
      sl('gx_tap', 'A tap lasts', 0.05, 4, 0.01, 0.5, (v) => v.toFixed(2) + ' s', 'How long cuts keep coming after a tap. Cuts come as set under Cuts: at the Rate, on the beat or on kicks.', { lfo: false }),
    ] };
    GLITCH_TAB.groups.unshift(PADS);
    GRID = opt.grid === true;
    CHAIN = opt.chain === true;
    if (CHAIN && opt.chainQuiet) { CH_DEF.off = ['glitch']; CH_DEF.m.grid = 'off'; }
    if (CHAIN && Array.isArray(opt.chainOn)) opt.chainOn.forEach((id) => { if (LAYERS.includes(id)) { CH_DEF.m[id] = 'always'; CH_DEF.lv[id] = 3; } });   // [gallery] layers a page starts with switched on (Ribbons: 'lgrain'), Always at full   // [gallery] a page whose own picture should show clean at first: Glitch's layer starts switched off, Grid too (their patterns stay)
    // [gallery] Glow: a bloom laid over the finished picture (with the chain: a layer, on top until moved; without: drawn last)
    const GLOW_G = { name: 'Glow', id: 'gx-glow', open: true, rows: [
      { type: 'note', text: CHAIN ? 'A soft glow round the bright parts, added over the picture as it is at Glow\u2019s place in the Layers tab (on top of everything until you move it). Switch it on in Layers; Rhythm says when it plays (Always, at its level, is the usual).' : 'A soft glow round the bright parts, added over everything, the glitch included.' },
      ch('gx_gwon', 'Glow', 'off', [['off', 'Off'], ['on', 'On']], 'A bloom over the finished picture, drawn after the glitch.'),
      sl('gx_gwamt', 'Amount', 0, 4, 0.01, 0.5, pct, 'How bright the glow is. Over 100%: brighter than the parts it comes from.', { look: 'circle' }),
      sl('gx_gwrad', 'Radius', 2, 300, 1, 24, (v) => Math.round(v) + ' px', 'How far the glow spreads from the bright parts.', { look: 'circle' }),
      sl('gx_gwthr', 'Threshold', 0, 1, 0.01, 0.75, pct, 'How bright a part must be to glow. 0%: everything glows, a soft haze over the whole picture.', { look: 'circle' }),
      sl('gx_gwknee', 'Softness', 0, 1, 0.01, 0.5, pct, 'How gently the glow starts around the Threshold. 0%: a hard line, only what is over it glows.'),
      { type: 'color', colors: [{ k: 'gx_gwtint', label: 'Tint', value: '#ffffff' }] },
    ].concat(beatRows('gx_gw', 'the glow')) };
    // [gallery] Smear and Rays: the bright parts dragged out as light (with the chain: layers just under Prism until moved; without: drawn before Prism)
    const SMEAR_G = { name: 'Smear', id: 'gx-smear', open: true, rows: [
      { type: 'note', text: CHAIN ? 'Drags the bright parts of the picture out along a line, like a long exposure or light leaking onto film. The picture stays sharp underneath. Switch it on in Layers; Rhythm says when it plays.' : 'Drags the bright parts of the picture out along a line, like a long exposure or light leaking onto film.' },
      ch('gx_smon', 'Smear', 'off', [['off', 'Off'], ['on', 'On']], 'Drags the bright parts of the picture out along a line.'),
      sl('gx_smamt', 'Strength', 0, 2, 0.01, 1, pct, 'How bright the dragged light is.', { look: 'circle' }),
      sl('gx_smlen', 'Length', 0, 1600, 1, 240, (v) => Math.round(v) + ' px', 'How far the light is dragged.', { look: 'circle' }),
      sl('gx_smdir', 'Direction', -180, 180, 1, 90, (v) => Math.round(v) + '\u00b0', 'Which way it is dragged. 90\u00b0 is straight up, 0\u00b0 to the right.', { look: 'line' }),
      Object.assign(ch('gx_smway', 'Dragged', 'both', [['both', 'Both ways'], ['one', 'One way']], 'Both ways: a streak through each bright part. One way: a tail behind it.'), { seg: true }),
      sl('gx_smsoft', 'Fades', 0, 1, 0.01, 0.5, pct, 'Low: the streak keeps its strength to its end. High: it fades quickly away from its source.'),
      sl('gx_smthr', 'Only the bright', 0, 1, 0.01, 0.3, pct, 'How bright a part must be to be dragged. 0%: everything.'),
      sl('gx_smmove', 'Moves', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'off'), 'The streaks sway and grow and shrink slowly on their own.'),
      { type: 'color', colors: [{ k: 'gx_smtint', label: 'Tint', value: '#ffffff' }] },
    ].concat(beatRows('gx_sm', 'the streak')) };
    const RAYS_G = { name: 'Rays', id: 'gx-rays', open: true, rows: [
      { type: 'note', text: CHAIN ? 'Streaks the bright parts away from one point, like light through dusty air. Thin bright lines turn into sheets and beams. Switch it on in Layers; Rhythm says when it plays.' : 'Streaks the bright parts away from one point, like light through dusty air.' },
      ch('gx_ryon', 'Rays', 'off', [['off', 'Off'], ['on', 'On']], 'Streaks the bright parts away from one point.'),
      sl('gx_ryamt', 'Strength', 0, 2, 0.01, 1, pct, 'How bright the rays are.', { look: 'circle' }),
      sl('gx_rylen', 'Length', 0, 1, 0.01, 0.5, pct, 'How far the rays reach. 100%: all the way from the point.', { look: 'circle' }),
      Object.assign(ch('gx_ryway', 'Rays go', 'out', [['out', 'Outward'], ['in', 'Inward'], ['both', 'Both']], 'Outward: away from the point, so the inside of a ring stays dark. Inward: toward it.'), { seg: true }),
      sl('gx_rytwist', 'Twist', -180, 180, 1, 0, (v) => (v ? Math.round(v) + '\u00b0' : 'off'), 'Curls the rays round the point, like a whirlpool.', { look: 'line' }),
      sl('gx_rycx', 'Point across', -1, 1, 0.01, 0, f2, 'Where the rays come from, left to right. 0 is the middle.'),
      sl('gx_rycy', 'Point up', -1, 1, 0.01, 0, f2, 'Where the rays come from, down to up. 0 is the middle.'),
      sl('gx_rythr', 'Only the bright', 0, 1, 0.01, 0.3, pct, 'How bright a part must be to throw rays. 0%: everything.'),
      sl('gx_rymove', 'Moves', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'off'), 'The rays curl one way and the other, reach in and out, and their point wanders, slowly on their own.'),
      { type: 'color', colors: [{ k: 'gx_rytint', label: 'Tint', value: '#ffffff' }] },
    ].concat(beatRows('gx_ry', 'the rays')) };
    // [gallery] Prism: the finished picture split into its colours (with the chain: a layer under Glow and Grain until moved; without: drawn before Glow)
    const PRISM_G = { name: 'Prism', id: 'gx-prism', open: true, rows: [
      { type: 'note', text: CHAIN ? 'Splits the picture into its colours, like light through glass: edges fringe from red to violet. It works on the picture as it is at Prism\u2019s place in the Layers tab. Switch it on in Layers; Rhythm says when it plays.' : 'Splits the finished picture into its colours, like light through glass.' },
      ch('gx_pron', 'Prism', 'off', [['off', 'Off'], ['on', 'On']], 'Splits the finished picture into its colours.'),
      sl('gx_pramt', 'Spread', 0, 200, 1, 24, (v) => Math.round(v) + ' px', 'How far apart red and violet land.', { look: 'circle' }),
      Object.assign(ch('gx_prway', 'Splits', 'line', [['line', 'Along a line'], ['out', 'Outward']], 'Along a line: every edge fringes the same way. Outward: away from the middle, like a lens.'), { seg: true }),
      Object.assign(sl('gx_prdir', 'Direction', -180, 180, 1, 0, (v) => Math.round(v) + '\u00b0', 'Which way the colours spread.', { look: 'line' }), { when: { gx_prway: 'line' } }),
      sl('gx_predge', 'More at the edges', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'off'), 'Clean in the middle, splitting more toward the picture\u2019s edges, like a lens.'),
      sl('gx_prmove', 'Moves', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'off'), 'The spread widens and narrows and its direction swings, on its own.'),
    ].concat(beatRows('gx_pr', 'the spread')) };
    // [gallery] Grain: film grain over the finished picture (with the chain: the last layer until moved; without: drawn last, after Glow)
    const GRAIN_G = { name: 'Grain', id: 'gx-grain', open: true, rows: [
      { type: 'note', text: CHAIN ? 'Film grain over the picture as it is at Grain\u2019s place in the Layers tab (over everything until you move it). Switch it on in Layers; Rhythm says when it plays.' : 'Film grain over the finished picture, drawn after everything else.' },
      ch('gx_gnon', 'Grain', 'off', [['off', 'Off'], ['on', 'On']], 'Film grain over the finished picture.'),
      sl('gx_gnamt', 'Amount', 0, 1, 0.01, 0.35, pct, 'How strong the grain is.', { look: 'circle' }),
      sl('gx_gnsize', 'Grain size', 1, 8, 0.1, 1.5, (v) => v.toFixed(1) + ' px', 'How big one grain is. Larger grains are softer.', { look: 'circle' }),
      sl('gx_gndark', 'In the dark', 0, 1, 0.01, 0.5, pct, 'How much grain shows in the dark parts. 100%: the same everywhere, black too. 0%: black stays clean.'),
      Object.assign(ch('gx_gncol', 'Grains are', 'grey', [['grey', 'Grey'], ['colour', 'Coloured']], 'Coloured: each grain shifts red, green and blue on its own, like colour film.'), { seg: true }),
      Object.assign(ch('gx_gnmove', 'Changes', 'frame', [['frame', 'Every frame'], ['film', '24 a second'], ['still', 'Never']], 'How often the grain is dealt anew. Never: it sits still, like paper.'), { seg: true }),
    ] };
    // [gallery] Self displacement: the picture moved by its own brightness (a layer with the chain; else its own switch, drawn before Glow)
    const SD_G = { name: 'Self displacement', id: 'gx-sd', open: true, rows: [
      { type: 'note', text: CHAIN ? 'The picture pushes itself around by its own brightness, at its place in the Layers tab. Switch it on in Layers; Rhythm says when it plays.' : 'The picture pushes itself around by its own brightness, drawn over everything (before Glow).' },
      ch('gx_sdon', 'Self displacement', 'off', [['off', 'Off'], ['on', 'On']], 'The picture moved by its own brightness, drawn after the glitch.'),
      Object.assign(ch('gx_sdmode', 'Mode', 'bright', [['bright', 'Brightness'], ['melt', 'Melt'], ['smoke', 'Smoke'], ['glass', 'Glass']], 'Brightness: bright parts push one way, dark parts the other. Melt: each frame runs on from the last, so the picture drips and smears. Smoke: the light trails off in slow swirls, like smoke or ink in water. Glass: bent along its own edges, like looking through ribbed glass.'), { seg: true }),
      sl('gx_sdamt', 'Amount', 0, 200, 1, 24, (v) => Math.round(v) + ' px', 'How far the picture is pushed. Melt: how fast it runs.', { look: 'circle' }),
      Object.assign(sl('gx_sddir', 'Direction', 0, 360, 1, 90, (v) => Math.round(v) + '\u00b0', 'Which way it is pushed. 90\u00b0: down.', { look: 'line' }), { when: { gx_sdmode: ['bright', 'melt', 'smoke'] } }),
      sl('gx_sdscale', 'Scale', 1, 64, 1, 6, (v) => Math.round(v) + ' px', 'How far round each spot the brightness is read. Small: fine, grainy detail; large: broad, smooth bends.', { look: 'circle' }),
      Object.assign(sl('gx_sdtwist', 'Twist', 0, 1, 0.01, 0, pct, 'Turns the direction with the brightness, so the push swirls instead of going one way.'), { when: { gx_sdmode: ['bright', 'melt', 'smoke'] } }),
      Object.assign(sl('gx_sdspeed', 'Turning', -180, 180, 1, 0, (v) => Math.round(v) + '\u00b0/s', 'Turns the direction by itself, this many degrees a second.'), { when: { gx_sdmode: ['bright', 'melt', 'smoke'] } }),
      Object.assign(sl('gx_sdfeed', 'Trail', 0.5, 0.99, 0.01, 0.9, pct, 'How much of the last frame stays. Higher: longer drips and smears.'), { when: { gx_sdmode: ['melt', 'smoke'] } }),
      sl('gx_sdfringe', 'Fringe', 0, 1, 0.01, 0, pct, 'Splits red and blue along the push, a colour edge where the picture moves.'),
    ] };
    // [gallery] Pixel sort: runs of the picture put in order of brightness (a layer with the chain; else its own switch, drawn after Self displacement)
    const PS_G = { name: 'Pixel sort', id: 'gx-ps', open: true, rows: [
      { type: 'note', text: CHAIN ? 'Runs of pixels put in order, dark to bright, so the picture streaks. It works at its place in the Layers tab. Switch it on in Layers; Rhythm says when it plays.' : 'Runs of pixels put in order, dark to bright, so the picture streaks. Drawn over everything (before Glow).' },
      ch('gx_pson', 'Pixel sort', 'off', [['off', 'Off'], ['on', 'On']], 'Runs of pixels put in order of brightness, drawn after the glitch.'),
      Object.assign(ch('gx_psmode', 'Sorts', 'bright', [['bright', 'Bright parts'], ['dark', 'Dark parts'], ['all', 'Everything']], 'Which parts streak. Bright parts: everything brighter than the threshold. Dark parts: everything darker. Everything: the whole picture, in even runs.'), { seg: true }),
      Object.assign(sl('gx_psthr', 'Threshold', 0, 1, 0.01, 0.45, pct, 'Where bright and dark part. Lower it for more of the picture when sorting bright parts, raise it when sorting dark parts.', { look: 'circle' }), { when: { gx_psmode: ['bright', 'dark'] } }),
      sl('gx_pslen', 'Length', 8, 800, 1, 160, (v) => Math.round(v) + ' px', 'The longest a streak gets. A level in Layers scales it.', { look: 'circle' }),
      sl('gx_psvar', 'Length varies', 0, 1, 0.01, 0.5, pct, 'How much the length differs from line to line.'),
      sl('gx_psdir', 'Direction', 0, 360, 1, 90, (v) => Math.round(v) + '\u00b0', 'Which way the streaks run: the bright end points this way. 90\u00b0: down, 0\u00b0: right.', { look: 'line' }),
      Object.assign(ch('gx_psby', 'In order of', 'bright', [['bright', 'Brightness'], ['hue', 'Colour']], 'Brightness: each streak runs from dark to bright. Colour: round the colour wheel, so streaks turn into little rainbows of the colours they hold.'), { seg: true }),
      sl('gx_psrows', 'Lines sorted', 0, 1, 0.01, 1, pct, 'The share of lines that streak. Lower: some lines stay as they are.'),
      sl('gx_psrw', 'Line height', 1, 64, 1, 2, (v) => Math.round(v) + ' px', 'How thick the lines are that share a length and a starting point. 1 px: every line differs; higher: bands.'),
      sl('gx_psamt', 'Amount', 0, 1, 0.01, 1, pct, 'How much of the sorted picture is mixed in.'),
    ] };
    // [gallery] Grid lines: a graphic grid over the picture (a layer with the chain; else its own switch, drawn after Self displacement)
    const GG_G = { name: 'Grid lines', id: 'gx-gg', open: true, rows: [
      { type: 'note', text: CHAIN ? 'A grid drawn over the picture, like a drawing’s guides, at its place in the Layers tab. Switch it on in Layers; Rhythm says when it plays, and its hits jump and switch it.' : 'A grid drawn over the picture, like a drawing’s guides. Each beat can jump or switch it.' },
      ch('gx_ggon', 'Grid lines', 'off', [['off', 'Off'], ['on', 'On']], 'A grid over the finished picture.'),
      Object.assign(ch('gx_ggstyle', 'Drawn as', 'lines', [['lines', 'Lines'], ['dotted', 'Dotted lines'], ['dots', 'Dots'], ['crosses', 'Crosses']], 'Dots and Crosses: a mark where the lines cross, no lines.'), { seg: true }),
      sl('gx_ggsize', 'Cell size', 8, 400, 1, 80, (v) => Math.round(v) + ' px', 'The distance between lines.', { look: 'circle' }),
      Object.assign(ch('gx_ggfit', 'Cells', 'square', [['square', 'Square'], ['fit', 'Fill evenly']], 'Fill evenly: whole cells, stretched a little so lines run along the edges.'), { seg: true }),
      Object.assign(sl('gx_gglw', 'Line width', 0.5, 8, 0.1, 1, (v) => v.toFixed(1) + ' px', ''), { when: { gx_ggstyle: ['lines', 'dotted', 'crosses'] } }),
      Object.assign(sl('gx_gggap', 'Dot spacing', 1, 40, 1, 6, (v) => Math.round(v) + ' px', 'The gap between the dots of a dotted line.'), { when: { gx_ggstyle: 'dotted' } }),
      Object.assign(sl('gx_ggdot', 'Mark size', 0.5, 20, 0.1, 2.5, (v) => v.toFixed(1) + ' px', 'Dots: their radius. Crosses: their arms are 2.5× this.'), { when: { gx_ggstyle: ['dots', 'crosses'] } }),
      { type: 'color', colors: [{ k: 'gx_ggcol', label: 'Colour', value: '#ffffff' }] },
      sl('gx_ggop', 'Opacity', 0, 1, 0.01, 0.6, pct, ''),
      Object.assign(ch('gx_ggblend', 'Blend', 'over', [['over', 'Over'], ['invert', 'Invert']], 'Invert: the lines turn the picture under them to its opposite colour, so they show on light and dark parts alike.'), { seg: true }),
      Object.assign(ch('gx_ggarea', 'Area', 'full', [['full', 'Full'], ['inset', 'Inset']], 'Inset: the grid stops short of the edges by Margin.'), { seg: true }),
      Object.assign(sl('gx_gginset', 'Margin', 0, 400, 1, 48, (v) => Math.round(v) + ' px', ''), { when: (v) => v.gx_ggarea === 'inset' || /area|both/.test(v.gx_ggswitch) }),
      Object.assign(ch('gx_ggframe', 'Frame', 'off', [['off', 'Off'], ['on', 'On']], 'A line round the grid’s area.'), { seg: true }),
      Object.assign(ch('gx_ggticks', 'Edges', 'none', [['none', 'Plain'], ['ticks', 'Ticks'], ['numbers', 'Numbers'], ['both', 'Both']], 'Ticks and numbers at each line, along the edges: outside an inset grid, inside a full one.'), { seg: true }),
      Object.assign(sl('gx_ggnum', 'Number size', 6, 32, 1, 10, (v) => Math.round(v) + ' px', ''), { when: { gx_ggticks: ['numbers', 'both'] } }),
      sl('gx_ggdrift', 'Drift', 0, 300, 1, 0, (v) => (Math.round(v) ? Math.round(v) + ' px/s' : 'still'), 'The grid slides along by itself.'),
      Object.assign(sl('gx_ggdir', 'Direction', 0, 360, 1, 0, (v) => Math.round(v) + '°', '0°: to the right, 90°: down.', { look: 'line' }), { when: (v) => v.gx_ggdrift > 0 }),
      sl('gx_ggjump', 'Size jumps', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'off'), 'On a change the cell size jumps to a new size (up to half as big, or twice as big at 100%) and holds until the next.'),
      Object.assign(ch('gx_ggswitch', 'On a change', 'off', [['off', 'Stays'], ['style', 'Switches style'], ['area', 'Inset and full'], ['both', 'Both']], 'Switches style: to another of Lines, Dotted lines, Dots, Crosses. Inset and full: between the two.'), { seg: true }),
      Object.assign(ch('gx_ggevery', 'Changes every', '1', [['1', 'Hit'], ['2', '2 hits'], ['4', '4 hits'], ['8', '8 hits'], ['16', '16 hits']], 'How often the size jumps and the look switches. Playing Always, a hit is a beat: 4 hits = once a bar.'), { when: (v) => v.gx_ggjump > 0 || v.gx_ggswitch !== 'off' }),
      Object.assign(sl('gx_ggchance', 'Chance', 0, 1, 0.01, 1, (v) => pct(v), 'Of those, the share that really change: lower and the grid changes now and then.'), { when: (v) => v.gx_ggjump > 0 || v.gx_ggswitch !== 'off' }),
    ] };
    // its own tab, id post-glow: the rail puts it in the Post section (after the page's own Post tab), not with the glitch
    // [gallery] Type (2026-12-09): the layer's own settings, then Word Field's tabs as one group each (its first group's rows, then a
    // section line per further group), every key renamed gx_ty_<key> (C.words.prefixRows); TY.def = their defaults by Word Field's key
    const TYL_G = { name: 'Type', id: 'gx-ty', open: true, rows: [
      { type: 'note', text: CHAIN ? 'Words over the picture, the looks of the Word Field experiment. Switch it on in Layers; Rhythm says when it plays, and its hits bring a new look. It sits under the other layers until moved, so Datamosh, Grid and the glitch work on the words.' : 'Words over the picture, the looks of the Word Field experiment, under the glitch so the glitch works on the words.' },
      ch('gx_tyon', 'Type', 'off', [['off', 'Off'], ['on', 'On']], 'Words over the picture.'),
      Object.assign(ch('gx_tybg', 'Background', 'none', [['none', 'None'], ['page', 'Page colour']], 'None: only the words and their blocks, the picture shows round them. Page colour: the page\u2019s background covers the picture.'), { seg: true }),
      Object.assign(ch('gx_tyblend', 'Blend', 'over', [['over', 'Over'], ['invert', 'Invert']], 'Invert: the words flip the colours under them.'), { seg: true }),
      sl('gx_tyop', 'Opacity', 0, 1, 0.01, 1, pct, ''),
      Object.assign(ch('gx_tyevery', 'New look every', '4', [['1', 'Hit'], ['2', '2 hits'], ['4', '4 hits'], ['8', '8 hits'], ['16', '16 hits']], 'Its hits: its lit steps and hits in Rhythm, or each beat when it plays Always (4 hits = once a bar). Timing below can bring new looks on its own clock too.'), { when: () => CHAIN }),
    ] };
    const TY_GROUPS = (() => {
      const WD = C.words; if (!WD) return [];
      const H = { show: (id) => TY.eng && TY.eng.showLook(id), solo1: (p, id) => p.set('gx_ty_solo', id), switched: (id, v) => TY.eng && TY.eng.lookSwitched(id, v),
        all: (p, v) => TY.eng && TY.eng.allLooks(v), solo: () => TY.eng && TY.eng.soloChanged() };
      const gs = WD.tabs(H).filter((t) => t.groups.length).map((t) => ({ name: t.id === 'words' ? 'Words' : t.name, id: 'gx-ty-' + t.id, open: false,
        rows: t.groups.reduce((a, g, i) => a.concat(i ? [{ type: 'sub', text: g.name }] : [], g.rows), []) }));
      const def = {};
      gs.forEach((g) => g.rows.forEach((r) => { if (r.k) def[r.k] = r.value; (r.colors || []).forEach((c) => { def[c.k] = c.value; }); }));
      def.every = '0';                                 // the layer's new looks come with its hits (Timing can add a clock)
      TY.def = def;
      return WD.prefixRows(gs, 'gx_ty_').map((g) => Object.assign(g, { rows: g.rows.map((r) => (r.k === 'gx_ty_every' ? Object.assign({}, r, { value: '0' }) : r)) }));
    })();
    const TY_TAB = { id: 'cfx-gl-type', name: 'Type', groups: [TYL_G].concat(TY_GROUPS) };
    let FXTABS = (GRID ? [GRID_TAB, GLITCH_TAB] : [GLITCH_TAB]).concat([{ id: 'cfx-gl-disp', name: 'Displace', groups: [SD_G] }, { id: 'cfx-gl-sort', name: 'Pixel sort', groups: [PS_G] }, TY_TAB, { id: 'cfx-gl-gg', name: 'Grid lines', groups: [GG_G] }, { id: 'post-smear', name: 'Smear', groups: [SMEAR_G] }, { id: 'post-rays', name: 'Rays', groups: [RAYS_G] }, { id: 'post-prism', name: 'Prism', groups: [PRISM_G] }, { id: 'post-glow', name: 'Glow', groups: [GLOW_G] }, { id: 'post-grain', name: 'Grain', groups: [GRAIN_G] }]);
    if (CHAIN) {
      /* [gallery] the chain's pages: a tab for each part. Layers (the order, the switches and the patterns), Rhythm (when hits come, and the
         pads), Datamosh, Grid, a tab per family of glitch effects, and the Tracker. */
      const tabs0 = opt.tabs || [];
      TRK = tabs0.some((t) => t && t.id === 'track') ? 'trk' : tabs0.some((t) => t && t.id === 'tracker') ? 'tk_on' : null;
      const byName = (n) => GLITCH_TAB.groups.find((g) => g.name === n) || { rows: [] };
      const CHAIN_G = { name: 'Layers', id: 'gx-chain', open: true, rows: [
        { type: 'note', text: 'The picture goes through these layers from top to bottom, so a layer changes everything above it. Drag a layer by its name line to move it; its name opens its settings. Its switch turns it on or off; in Glitch, light the effects you want. When each one plays is set in the Rhythm tab. Save recipe keeps the whole glitch look under a name, for any page.' },
        { type: 'custom', build: (el) => buildChain(el) },
        { k: 'gx_chain', type: 'text', label: 'Order', value: CHAIN_DEF.concat(TRK ? ['tracker'] : []).join(','), when: { gx_chain: '\u0000' } },
        { k: 'gx_pat', type: 'text', label: 'Patterns', value: JSON.stringify(CH_DEF), maxLength: 6000, when: { gx_chain: '\u0000' } },
      ] };
      // Rhythm takes the place of Cuts and Build: the steps say when a cut comes. Their settings stay (hidden), for pages without the chain's values.
      const HIDE = { gx_chain: '\u0000' };
      const old = byName('Cuts').rows.concat(byName('Build').rows).filter((r) => r.k);
      const safe = old.find((r) => r.k === 'gx_glsafe');
      const amts = old.filter((r) => /^gx_gl(break|amt|showhow|disspx)$/.test(r.k)), amt = amts[0];   // Break, Show and how it shows
      const SEQ_G = { name: 'Sequencer', id: 'gx-seq', open: true, rows: [
        { type: 'note', text: 'Everything on in the Layers tab, in their order. Each plays one way. Always: all the time, at its level. Steps: its one-bar pattern (click a step for its height, or press and draw across the row; Alt or right-drag rubs out). Hits: when something happens: a sound hit (set in the Sound tab), the page\u2019s own events, the beat or the bar.' },
        { type: 'custom', build: (el) => buildSeq(el) },
      ] };
      const RHYTHM_G = { name: 'Timing', id: 'gx-rhythm', open: true, rows: [
        { type: 'note', text: 'The clock the steps play to, and how long a step or a hit stays on screen. Each lit step or hit makes a new cut with what plays then; Always effects change on their own beat.' },
        ch('gx_chsync', 'Steps follow', 'tempo', [['tempo', 'Tempo'], ['free', 'Free']], 'Tempo: a step is a sixteenth note, times Speed. Free: steps come at their own rate, so you can push it up and down by hand, with a macro or an LFO.'),
        Object.assign(sl('gx_chspeed', 'Speed', 0.25, 8, 0.01, 1, (v) => '×' + (v < 1 ? v.toFixed(2) : v.toFixed(1)), 'How fast the patterns play against the tempo. ×1: one bar per pattern.'), { when: { gx_chsync: 'tempo' } }),
        Object.assign(sl('gx_chrate', 'Rate', 0.5, 40, 0.1, 6, (v) => v.toFixed(1) + ' steps/s', 'Steps a second.'), { when: { gx_chsync: 'free' } }),
        sl('gx_chlen', 'Hit lasts', 1, 16, 1, 1, (v) => Math.round(v) + (v > 1.5 ? ' steps' : ' step'), 'How long a lit step or a hit stays on screen. Longer: hits run into each other and the picture is glitched more of the time.'),
        ch('gx_chreroll', 'Always changes', 'beat', [['step', 'Every step'], ['beat', 'Every beat'], ['bar', 'Every bar'], ['never', 'Never']], 'How often effects set to Always get a new cut (a new place and shape). Never: they hold still until something else cuts.'),
        sl('gx_chbuild', 'Build over', 0, 32, 1, 0, (v) => (v < 0.5 ? 'off' : Math.round(v) + (v > 1.5 ? ' bars' : ' bar')), 'Off: everything plays at its level. On: it starts quiet with only the first Glitch effect, the others come in one by one and everything grows, over this many bars (patterns); then it starts again.', { lfo: false }),
        { type: 'buttons', when: { gx_chbuild: '>0' }, buttons: [{ label: 'Restart build', onClick: () => chainAct('restart') }] },
      ].concat(amts, safe ? [safe] : [], old.filter((r) => r !== safe && !amts.includes(r)).map((r) => Object.assign({}, r, { when: HIDE }))) };
      PADS.rows[0] = { type: 'note', text: 'Pads play every glitch effect, lit in Layers or not. Tap for a burst of cuts, hold to keep them coming: a cut on every step. Each pad features one look; Cut is a plain cut. Keys 1–8, and ' + MIX_KEY.toUpperCase() + ' or Glitch on the bar for a cut.' };
      // the glitch's own settings shown whatever the old Glitch switch says (the layers say when it plays)
      // the old switches and 'when' settings are the layers' now: their rows hide, and rows that waited on them always show
      const GONE = ['gx_glon', 'gx_dmon', 'gx_dmwhen', 'gx_dmevery', 'gx_gron', 'gx_grwhen', 'gx_grchance', 'gx_grevery', 'gx_grrate'].concat(FLIP_LOOKS.map((x) => x[2]), ['gx_glwsrc', 'gx_glwbars', 'gx_gwon', 'gx_gnon', 'gx_pron', 'gx_smon', 'gx_ryon', 'gx_sdon', 'gx_pson', 'gx_ggon', 'gx_tyon']);
      const free = (g) => Object.assign({}, g, { rows: g.rows.map((r) => {
        if (r.k && GONE.includes(r.k)) return Object.assign({}, r, { when: HIDE });
        if (!r.when || !Object.keys(r.when).some((k) => GONE.includes(k))) return r;
        const w = Object.assign({}, r.when); GONE.forEach((k) => { delete w[k]; }); const r2 = Object.assign({}, r); if (Object.keys(w).length) r2.when = w; else delete r2.when; return r2; }).filter((r) => !(r.type === 'note' && /Kicks come from|switched off; its own settings|How often each treatment/.test(r.text || ''))) });
      const FAM_GROUPS = { Frame: ['Frame'], 'Colour flip': ['Treatments', 'Colour'], Bars: ['Stretch bars'], Warp: ['Warp and smear'], Rainbow: ['Rainbow'], Texture: ['Texture'], Mosaic: ['Mosaic & panels'] };
      const placed = new Set(['Pads', 'Cuts', 'Build', 'Datamosh', 'Effects', 'Glow', 'Grain', 'Prism', 'Self displacement', 'Grid lines']);
      const famTabs = FAMS.map(([fam]) => ({ id: famTab(fam), name: fam, groups: (FAM_GROUPS[fam] || []).map((n) => { placed.add(n); return byName(n); }).filter((g) => g.rows.length).map(free) }));
      famTabs.forEach((t) => { t.groups = t.groups.map((g) => (g.name === 'Treatments' ? Object.assign({}, g, { name: 'Colour flip', open: true, rows: [{ type: 'note', text: 'Colour flip turns the inside or the outside of the frame into one of its looks at each cut, picked at random from the looks lit here. Its level (in Rhythm): how much of the picture flips.' }, { type: 'custom', build: (el) => buildLooks(el) }].concat(g.rows) }) : g)); });
      const rest = GLITCH_TAB.groups.filter((g) => !placed.has(g.name) && g !== GFX_GROUP && g !== PADS);
      if (rest.length) famTabs[0].groups = famTabs[0].groups.concat(rest.map(free));         // anything new in Spectrogram's glitch lands somewhere
      HITS = [['beat', 'Beat'], ['bar', 'Bar']].concat((opt.events || []).filter((e) => Array.isArray(e) && e[0] !== 'gx-hit').map((e) => [e[0], e[1]]));
      const LAYERS_TAB = { id: 'cfx-layers', name: 'Layers', groups: [CHAIN_G] };
      const RHYTHM_TAB = { id: 'cfx-rhythm', name: 'Rhythm', groups: [SEQ_G, RHYTHM_G, PADS] };
      const MOSH_TAB = { id: 'cfx-mosh', name: 'Datamosh', groups: [free(DM_GROUP)] };
      MOSH_TAB.groups[0].rows.unshift({ type: 'note', text: 'The picture behaves like a video file with its keyframes torn out: the old picture sticks and gets dragged along by the new motion. Best with motion. It is switched on in Layers and when it plays is set in Rhythm; the Datamosh pad (8) moshes by hand.' });
      const whenSimple = (w, WV) => Object.keys(w).every((k) => {     // the kit's own test of a 'when' object (bundle.js whenOk)
        const want = w[k], v = WV[k], vs = String(v);
        if (Array.isArray(want)) return want.some((x) => String(x) === vs);
        if (typeof want === 'boolean') { const on = v === true || v === 'on' || v === 'yes' || (typeof v === 'number' && v !== 0) || vs === '1'; return want ? on : !on; }
        if (typeof want === 'string' && want[0] === '!') return vs !== want.slice(1);
        if (typeof want === 'string' && want[0] === '>') return Number(v) > Number(want.slice(1));
        if (typeof want === 'string' && want[0] === '<') return Number(v) < Number(want.slice(1));
        return String(want) === vs; });
      const gm = (v) => { try { const m = JSON.parse(v.gx_pat).m; return (m && m.grid) || 'steps'; } catch (e) { return 'steps'; } };
      const GRID_TAB2 = Object.assign({}, GRID_TAB, { groups: GRID_TAB.groups.map(free).map((g) => Object.assign({}, g, { rows: g.rows.map((r) => {
        const w0 = r.when, w = (f) => (v) => (typeof w0 === 'function' ? w0(v) : !w0 || whenSimple(w0, v)) && f(v);
        if (r.k === 'gx_gramt') return Object.assign({}, r, { when: HIDE });                          // the Level in Rhythm is its mix
        if (r.k === 'gx_grhold' || r.k === 'gx_grholdvar') return Object.assign({}, r, { when: w((v) => gm(v) === 'hits'), tip: r.k === 'gx_grhold' ? 'How long each hit stays fully in. Steps last Rhythm › Hit lasts.' : r.tip });
        if (r.k === 'gx_grreshuf') return Object.assign({}, r, { when: w((v) => gm(v) !== 'always') });
        if (r.label === 'Kick surge') return Object.assign({}, r, { label: 'Hit surge', tip: (r.tip || 'Speeds it up for a moment').replace(/Each kick/, 'Each hit') + ' Hits: its lit steps and hits in Rhythm, or every beat when it plays Always.' });
        if (r.k === 'gx_grshuffle') return Object.assign({}, r, { label: 'Reshuffle on hits', tip: 'Each of its lit steps or hits (Always: each beat) deals out a new random layout.' });
        if (r.k === 'gx_grbmode') return Object.assign({}, r, { options: r.options.map((o) => (o[0] === 'kick' ? [o[0], 'New size on hits'] : o)) });
        return r; }) })) });
      const GLOW_TAB = { id: 'post-glow', name: 'Glow', groups: [free(GLOW_G)] };
      FXTABS = [LAYERS_TAB, RHYTHM_TAB, MOSH_TAB].concat(GRID ? [GRID_TAB2] : [], famTabs.filter((t) => t.groups.length), [{ id: 'cfx-gl-disp', name: 'Displace', groups: [free(SD_G)] }, { id: 'cfx-gl-sort', name: 'Pixel sort', groups: [free(PS_G)] }, Object.assign({}, TY_TAB, { groups: [free(TYL_G)].concat(TY_GROUPS) }), { id: 'cfx-gl-gg', name: 'Grid lines', groups: [free(GG_G)] }, { id: 'post-smear', name: 'Smear', groups: [free(SMEAR_G)] }, { id: 'post-rays', name: 'Rays', groups: [free(RAYS_G)] }, { id: 'post-prism', name: 'Prism', groups: [free(PRISM_G)] }, GLOW_TAB, { id: 'post-grain', name: 'Grain', groups: [free(GRAIN_G)] }]);
      { const playG = (ids) => ({ name: 'Plays', flat: true, open: true, rows: [{ type: 'custom', build: (el) => buildPlay(el, ids) }] });   // [gallery] 2026-12-15
        const own = { 'cfx-mosh': ['mosh'], 'cfx-grid': ['grid'], 'cfx-gl-disp': ['ldisp'], 'cfx-gl-sort': ['lsort'], 'cfx-gl-type': ['ltype'], 'cfx-gl-gg': ['lgg'], 'post-glow': ['lglow'], 'post-grain': ['lgrain'], 'post-prism': ['lprism'], 'post-smear': ['lsmear'], 'post-rays': ['lrays'] };
        FAMS.forEach(([fam, ids]) => { own[famTab(fam)] = ids.filter((x) => CHIP_IDS.includes(x)).concat(fam === 'Rainbow' ? ['lrb'] : fam === 'Colour flip' ? ['lflip'] : []); });
        FXTABS.forEach((t) => { const ids = (own[t.id] || []).filter((x) => x !== 'grid' || GRID); if (ids.length) t.groups = [playG(ids)].concat(t.groups); }); }
      // the Tracker's tab (the kit's, added by tracker.js before this, or the page's own) moves to the end of the glitch's tabs
      const tkTab = TRK ? tabs0.find((t) => t && t.id === (TRK === 'trk' ? 'track' : 'tracker')) : null;
      if (Array.isArray(opt.tabs)) opt.tabs = tabs0.filter((t) => t !== tkTab).concat(FXTABS, tkTab ? [tkTab] : []);
    } else if (Array.isArray(opt.tabs)) opt.tabs = opt.tabs.concat(FXTABS);
    const KEYS = ['gx_tap'];
    [GLITCH_TAB, DM_GROUP].concat(GRID ? [GRID_TAB] : []).forEach((t) => (t.groups || [t]).forEach((g) => (g.rows || []).forEach((r) => { if (r.k && typeof r.value === 'number') DEFV[r.k] = r.value; })));
    const seenK = {};
    FXTABS.forEach((tb) => tb.groups.forEach((g) => g.rows.forEach((r) => { if (r.k && !seenK[r.k]) { seenK[r.k] = 1; KEYS.push(r.k); } if (r.colors) r.colors.forEach((c) => KEYS.push(c.k)); })));
    opt.keep = (opt.keep || []).concat(KEYS);
    RKEYS = KEYS.filter((k) => k !== 'gx_tap');             // presets leave the glitch settings alone
    opt.bar = (Array.isArray(opt.bar) ? opt.bar : []).concat([{ id: 'gx', label: 'Glitch', group: 'Pads', key: MIX_KEY.toUpperCase(), noRecord: true,
      run: () => { press('bar', 'cut', 'hand'); lift('bar', 'hand'); } }]);
    // the most played looks as pads on the canvas too (the panel's Rhythm › Pads has all eight); tap = a burst, hold = cuts keep coming
    const CANVAS_FEATS = ['slices', 'split', 'neg', 'mosh'], cvHeld = {};
    CANVAS_FEATS.forEach((f) => { const i = FEATS.findIndex((x) => x[0] === f);
      if (opt.bar.some((x) => x && x.label === FEATS[i][1])) return;   // the page has its own (Spectrogram's Datamosh)
      opt.bar.push({ id: 'gx-f-' + f, label: FEATS[i][1], group: 'Pads', key: String(i + 1), noRecord: true, pad: true,
        run: () => { if (cvHeld[f]) { cvHeld[f] = false; return; } press('cv' + f, f, 'hand'); lift('cv' + f, 'hand'); } }); });
    if (GRID) {
      const gk = used.b ? '' : 'B';
      opt.bar = opt.bar.concat([{ id: 'gx-grid', label: 'Grid', group: 'Grid', key: gk || undefined, on: () => (CHAIN ? mode(cst(), 'grid') !== 'off' : P.gx_gron === 'on'),
        run: () => gridToggle() }]);
      if (gk) opt.shortcuts = Object.assign({}, opt.shortcuts, { b: { label: 'Grid on / off', run: () => gridToggle() } });
    }
    opt.events = (opt.events || []).concat([['gx-hit', 'A glitch cut']]);
    opt.reactions = (opt.reactions || []).concat([
      ['gx-cut', 'Glitch cut', () => { G.feat = 'cut'; G.until = Math.max(G.until, G.now() + Math.max(0.05, +P.gx_tap || 0.5) * 1000); Glitch.fire(); }],
      ['gx-kick', 'Glitch kick', (a, sg) => glitchKick(sg)],
      ['gx-mosh', 'Datamosh', (a, sg) => dmTrigger(true, sg)],
    ].concat(GRID ? [['gx-gridin', 'Grid in', (a, sg) => { GS.kS = sg == null ? 1 : sg; withQ(() => gridIn()); }], ['gx-gridshuffle', 'Grid reshuffle', () => gridReshuffle()]] : []));
    panel = create(opt); P = panel.values;
    panel.on('change', (k) => { if (TY.eng && String(k).startsWith('gx_ty_')) TY.eng.changed(String(k).slice(6)); });   // [gallery] Type: a setting lays its page out again
    D.querySelectorAll('.ctl-pad').forEach((btn) => { const id = CANVAS_FEATS.find((f) => btn.title === FEATS.find((x) => x[0] === f)[1] + ' (' + (FEATS.findIndex((x) => x[0] === f) + 1) + ')'); if (!id) return;
      btn.addEventListener('pointerdown', (e) => { if (e.button) return; cvHeld[id] = true; press('cv' + id, id, 'hand'); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => btn.addEventListener(t, () => lift('cv' + id, 'hand'))); });
    if (CHAIN) { const tr = panel.trigger; panel.trigger = function (ev, sg) { hitEv(ev, sg); return tr.apply(this, arguments); }; }   // the panel's events are hits too
    { const tr = panel.trigger; panel.trigger = function (ev, sg) { if (TY.eng && /^snd-/.test(ev)) TY.eng.hit(ev, sg); return tr.apply(this, arguments); }; }   // [gallery] Type: Reacts to sound hears the sound's hits
    if (!(RND && RND.rendering)) { const st = D.createElement('style'); st.textContent = CSS; D.head.appendChild(st); }
    const tick = panel.tick;
    panel.tick = function () { ticked = true; return tick.apply(panel, arguments); };
    return panel;
  }

  // run straight after the experiment's frame (the frame callback that ticks the panel), in the same task
  let ticked = false;
  const rafPrev = W.requestAnimationFrame;
  W.requestAnimationFrame = function (cb) {
    return rafPrev.call(W, (ts) => {
      ticked = false;
      const r = cb(ts);
      if (ticked) { ticked = false; try { frame(); } catch (e) { console.error(e); } }
      return r;
    });
  };

  C.createPanel = createPanel; W.createPanel = createPanel;
  C.glitch = { hud: (cv) => { HUD = cv || null; }, order: () => chainOrder(), cut: () => press('test', 'cut', 'trigger') || lift('test', 'trigger'), hold: (on) => (on ? press('proj', 'cut', 'trigger') : lift('proj', 'trigger')),   // [gallery] a project's glitch cut: cuts keep coming while held
    state: () => ({ active: G.active(), cut: !!Glitch.state.cut, mosh: DM.active, live: Object.assign({}, LIVE), hits: Object.keys(chainHits), gridMix: chainQ && chainQ.gx_gramt, strength: Object.assign({}, hitS) }), pat: () => cst(), feats: FEATS.map((f) => f[0]),   // for tests
    // for pages with kicks of their own (Spectrogram). With the chain, its steps say when cuts come: a kick only moshes and kicks the grid, as their settings say
    // with the chain a kick is a hit like any other (the page triggers its event); here it only surges the grid's motion
    kick: (sg) => { if (!panel) return; const k = sg == null ? 1 : sg; if (CHAIN) { GS.kAge = 0; GS.kS = k; if (GRID) withQ(() => gridKick()); } else if (P.gx_glon !== 'on') { dmKick(k); if (GRID) { GS.kAge = 0; GS.kS = k; gridKick(); } } else glitchKick(k); },
    chain: () => CHAIN,
    mosh: () => { if (panel) dmTrigger(true); } };
})();
