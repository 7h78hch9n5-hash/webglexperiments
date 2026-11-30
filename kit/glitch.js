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

   HOW IT DRAWS
     A WebGL2 canvas over the experiment's own. Straight after each experiment frame (the frame callback
     that ticks the panel), while the glitch or a mosh is running: the finished picture is copied in,
     moshed if a mosh runs, then drawn through FS_GLITCH with the held frame. Part of renders.
   ======================================================================================= */
(function () {
  'use strict';
  var C = window.Confluence;
  if (!C || C.__glitch) return;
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
    ['slices', 'Torn slices', { gx_glsplit: 0 }, ['gx_glsplit', 'gx_glslices', 'gx_glslicemode']],
    ['shift', 'Shifted copy', { gx_glshift: 0 }, ['gx_glshift']],
    ['bars', 'Stretch bars', { gx_glstretch: 0, gx_glwbars: 0 }, ['gx_glstretch', 'gx_glwbars', 'gx_glbandwhere', 'gx_glbandw', 'gx_glcolmin', 'gx_glcolmax', 'gx_glbarbright', 'gx_glbartint', 'gx_glflick', 'gx_glflickrate', 'gx_glstrobe', 'gx_glstroberate']],
    ['lines', 'Sideways lines', { gx_glhlines: 0 }, ['gx_glhlines']],
    ['warp', 'Warp', { gx_glwarp: 0 }, ['gx_glwarp', 'gx_glwarpamt', 'gx_glwarpwob', 'gx_glwarpbend', 'gx_glwarpshape', 'gx_glwarpbuild']],
    ['smear', 'Smear & ghost', { gx_glsmear: 0 }, ['gx_glsmear', 'gx_glsmearpx', 'gx_glghost', 'gx_glghostd']],
    ['split', 'Colour split', { gx_glcsplit: 0 }, ['gx_glcsplit', 'gx_glcsplitpx']],
    ['strips', 'Sideways strips', { gx_glhsl: 0 }, ['gx_glhsl', 'gx_glhslh', 'gx_glhslpx']],
    ['rainbow', 'Rainbow', { gx_glrb: 0 }, ['gx_glrb', 'gx_glrbamt', 'gx_glrbbands', 'gx_glrbdither', 'gx_glrbspeed', 'gx_glrbbuild', 'gx_glrbdark', 'gx_glrbon']],
    ['blocks', 'Blocks', { gx_glblocks: 0 }, ['gx_glblocks']],
    ['stipple', 'Stipple', { gx_glstip: 0 }, ['gx_glstip']],
    ['grain', 'Grain', { gx_glgrain: 0 }, ['gx_glgrain']],
    ['letterbox', 'Letterbox', { gx_glbox: 0 }, ['gx_glbox']],
  ];
  const gfxKey = (id) => 'gx_fx_' + id;
  function gfxMask(P) {                                       // the panel's values with every switched-off effect at 0
    let Q = null;
    for (const [id, , zero] of GFX) if (P[gfxKey(id)] === 'off') { if (!Q) Q = Object.create(P); Object.assign(Q, zero); }
    return Q || P;
  }
  function gfxSetAll(api, fn) { GFX.forEach(([id], i) => api.set(gfxKey(id), fn(i) ? 'on' : 'off')); }
  const GFX_GROUP = { name: 'Effects', rows: [
    { type: 'note', text: 'Each effect can be switched off; its own settings are kept while it is off.' },
    { type: 'buttons', buttons: [
      { label: 'All on', onClick: (p) => gfxSetAll(p, () => true) },
      { label: 'All off', onClick: (p) => gfxSetAll(p, () => false) },
      { label: 'Random', onClick: (p) => { let on; do { on = GFX.map(() => Math.random() < 0.5); } while (on.filter(Boolean).length < 3); gfxSetAll(p, (i) => on[i]); } }] },
    ...GFX.map(([id, label]) => ch(gfxKey(id), label, 'on', [['on', 'On'], ['off', 'Off']])),
  ] };

  /* ------------------------------------------------ shaders */
  const VS_TRI = '#version 300 es\nvoid main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }';
  const FS_GLITCH = `#version 300 es
  precision highp float;
  uniform vec4 Q[32];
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
  vec3 tap(vec2 p){ float s=Q[16].y/W(); if(s<=0.) return S0(p); return vec3(S0(p+vec2(s,0.)).r,S0(p).g,S0(p-vec2(s,0.)).b); }
  vec3 SRC(vec2 p){
    float sm=Q[15].z; vec3 c;
    if(sm>0.5){ float ws=0.; c=vec3(0.); for(int i=-4;i<=4;i++){ float f=float(i)/4.; float w=1.-abs(f)*0.7; c+=tap(p+vec2(f*sm/W(),0.))*w; ws+=w; } c/=ws; }
    else c=tap(p);
    if(Q[15].w>0.001) c=mix(c,max(c,tap(p-vec2(Q[16].x/W(),0.))),Q[15].w*0.6);
    return c;
  }
  vec3 stip(vec3 c){
    if(Q[2].y<0.001) return c;
    float l=lum(c); float n=hh(gPx+vec2(seed()*17.,0.)); float d=step(n,pow(l,0.85)*1.15);
    return mix(c,c/max(l,0.02)*d*min(l*1.6+0.25,1.),Q[2].y);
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
    float gm=0.;
    vec4 hs4=Q[16], hr=Q[17];
    if(hs4.z>0.001){
      float rh=max(hr.x,1.)*(0.35+1.3*hh(vec2(floor(gPx.y/max(hr.x,1.)),seed()+3.)));
      float r=floor(gPx.y/rh);
      if(hh(vec2(r,seed()+11.))<hs4.z){ uv.x+=(hh(vec2(r,seed()+13.))-0.5)*2.*hs4.w/W(); gm=1.; }
    }
    vec4 wp=Q[14], wq=Q[15];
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
    if(Q[2].z>0.001){
      vec2 bc=floor(gPx/18.);
      if(hh(bc+vec2(seed()*5.,3.))<Q[2].z*0.5){ uv=(bc*18.+9.)/vec2(W(),H()); uv.y=1.-uv.y; gm=max(gm,0.5); }
    }
    vec2 ctr=Q[0].xy, hs=Q[0].zw;
    vec2 dd=abs(iuv-ctr);
    bool inside=dd.x<hs.x&&dd.y<hs.y;
    vec2 uvI=uv-Q[7].xy;
    int n=int(Q[7].z);
    if(inside){
      for(int i=0;i<8;i++){
        if(i>=n) break;
        vec4 s=Q[19+i];
        if(iuv.x>s.x&&iuv.x<s.y){
          gm=1.;
          if(s.z<0.5) inside=false;
          else if(s.z<1.5) uvI.x=s.w+(iuv.x-s.x);
          else uvI.x=uvI.x+s.w;
          break;
        }
      }
    }
    vec3 c=inside?look(Q[1].x,uvI):look(Q[1].y,uv);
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
    vec4 rb=Q[17];
    if(rb.y>0.001&&gm>0.001){
      float l=lum(c);
      float dth=(sin(gPx.x*1.7+gPx.y*0.9)*0.5+hh(floor(gPx/vec2(3.,1.))+floor(now()*20.))-0.5)*rb.w;
      vec3 rc=hsv(l*rb.z+dth*0.35+now()*Q[18].x*0.1)*(0.3+0.95*l);
      rc=mix(rc,vec3(1.),smoothstep(0.82,1.,l));
      float dk=Q[18].y; c=mix(c,rc,rb.y*clamp(gm,0.,1.)*smoothstep(0.08*(1.-dk),0.35*(1.-0.8*dk)+0.01,l));
    }
    if(Q[1].z>0.001){
      vec2 p=(iuv-ctr)*vec2(W(),H()), b=hs*vec2(W(),H());
      vec2 q=abs(p)-b; float sd=length(max(q,vec2(0.)))+min(max(q.x,q.y),0.);
      c+=Q[12].rgb*(exp(-abs(sd)/max(Q[1].w,0.5))*0.9+exp(-abs(sd)/(Q[1].w*6.))*0.07)*Q[1].z;
    }
    if(Q[2].w>0.001) c+=(hh(gPx+fract(now()*7.3)*311.)-0.5)*Q[2].w*0.25;
    c=mix(c,vec3(1.),Q[6].w);
    if(gPx.y<Q[6].z) c=vec3(0.);
    o=vec4(mix(orig,clamp(c,0.,1.),Q[2].x),1.);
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
  const FS_COPY = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex; uniform vec2 uRes; out vec4 o;\nvoid main(){ o=texture(uTex,gl_FragCoord.xy/uRes); }';

  /* ------------------------------------------------ playing: pads, keys, takes */
  let panel = null, P = {}, isPaused = () => false;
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
    if (G.now() - p.t < 220) { if (p.feat !== 'mosh') G.until = Math.max(G.until, G.now() + Math.max(0.05, +P.gx_tap || 0.5) * 1000); }   // a tap: a burst of "A tap lasts"
    else if (p.feat === 'mosh') DM.release = true;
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
    const S = { burst: 0, lastStep: -9, restOn: false, idx: null, t: 0, cut: null, force: false, lastFlash: -9, clock: 0, u: new Float32Array(128), b0: null, beats: 0, I: 1, jump: false };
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
    function make(P) {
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
        const n = 1 + Math.floor(R() * Math.max(1, P.gx_glslices));
        c.smode = P.gx_glslicemode === 'mix' ? pick([[0, 0.4], [1, 0.35], [2, 0.25]]) : ({ through: 0, same: 1, elsewhere: 2 }[P.gx_glslicemode] || 0);
        const wSame = 0.015 + 0.06 * R(), crop = R() * (1 - wSame);
        for (let i = 0; i < n; i++) {
          const w = c.smode === 1 ? wSame : 0.012 + 0.07 * R(), a = c.cx - c.hw + R() * Math.max(0, 2 * c.hw - w);
          c.slices.push([a, a + w, c.smode, c.smode === 1 ? crop : (R() - 0.5) * 0.5]);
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
      return c;
    }
    function frame(P, rawDt, beats, w, h, PR, paused) {
      P = gfxMask(P);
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
      }
      if (!S.cut) return null;                                         // [gallery] nothing cut yet
      const c = S.cut, u = S.u, deep = hexRGB(P.gx_gldeep), blue = hexRGB(P.gx_glblue), ice = hexRGB(P.gx_glice), ec = hexRGB(P.gx_gledgecol);
      const safe = P.gx_glsafe === 'on' || reduceMotion;
      u.fill(0);
      u.set([c.cx, c.cy, c.hw, c.hh, c.in, c.out, P.gx_gledge * c.edge, Math.max(0.5, P.gx_gledgew * PR), P.gx_glamt, P.gx_glstip, c.blocks, P.gx_glgrain,
        c.b0[0], c.b0[1], c.row, c.where, Math.max(1, P.gx_glcolmin * PR), Math.max(P.gx_glcolmin + 1, P.gx_glcolmax) * PR, c.seed, P.gx_glbarbright,
        ...c.lines, w, h, P.gx_glbox * h, 0, c.shift[0], c.shift[1], c.slices.length, 0,
        deep[0], deep[1], deep[2], P.gx_glcrush, blue[0], blue[1], blue[2], P.gx_glneg, ice[0], ice[1], ice[2], S.clock,
        c.b1[0], c.b1[1], P.gx_glbartint, 0, ec[0], ec[1], ec[2], 1,
        P.gx_glflick, P.gx_glflickrate, P.gx_glstrobe, safe ? Math.min(P.gx_glstroberate, 3) : P.gx_glstroberate,
        c.warp[0], c.warp[1], c.warp[2], c.warp[3], c.warp[4], c.warp[5], c.smear[0] * PR, c.smear[1],
        c.smear[2] * PR, c.csplit * PR, c.hsl[0], c.hsl[2] * PR, c.hsl[1] * PR, c.rb, P.gx_glrbbands, P.gx_glrbdither, P.gx_glrbspeed, P.gx_glrbdark, P.gx_glrbon === 'inside' ? 1 : 0, c.wmode || 0]);
      c.slices.forEach((sl, i) => u.set(sl, (19 + i) * 4));
      return { u, grab };
    }
    return { frame, fire() { S.force = true; if (S.restOn) { S.restOn = false; S.lastStep = S.clock; } }, state: S,
      kick(P) { if (P.gx_glsync !== 'kick') return; S.burst = Math.max(1, Math.round(P.gx_glkickn)); S.lastStep = -9; },
      restart() { S.b0 = S.beats; S.force = true; }, peak() { S.jump = true; S.force = true; },
      label(P) { if (P.gx_glon !== 'on') return ''; let n = STAGES[0][1]; STAGES.forEach((s) => { if (S.I >= s[0] - 1e-4) n = s[1]; }); return ' · glitch ' + Math.round(S.I * 100) + '% ' + n; } };
  })();

  /* ------------------------------------------------ Datamosh (Spectrogram's timing) */
  const DM = { active: false, t: 0, start: false, epoch: 0, kickN: 0, release: false, held: false };
  function dmStart(epoch, held) { DM.active = true; DM.t = 0; DM.start = true; DM.epoch = epoch; DM.held = !!held; DM.release = false; }
  function dmTrigger(byHand) {
    if (!byHand && P.gx_dmon !== 'on') return;
    if (G.replaying()) return;                                   // in a render of a take, moshes come from the take
    const epoch = Math.random() * 100, held = !!byHand && Object.keys(G.presses).some((k) => G.presses[k].feat === 'mosh');
    dmStart(epoch, held);
    if (RND && RND.recording) RND.note('gl:mosh', { epoch, held });
  }
  function dmKick() { if (P.gx_dmon !== 'on' || P.gx_dmwhen !== 'kick') return; DM.kickN++; if (DM.kickN % Math.max(1, Math.round(P.gx_dmevery)) === 0) dmTrigger(); }
  function glitchKick() {                                         // what a kick does: a burst of cuts, and maybe a mosh
    Glitch.kick(P);
    const per = 1 / Math.min(Math.max(+P.gx_glrate || 11, 0.5), 60);
    G.until = Math.max(G.until, G.now() + (Math.max(1, Math.round(+P.gx_glkickn || 3)) + 1 + (+P.gx_glkicktail || 0) * 8) * per * 1000);
    dmKick();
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
      P: { glitch: prog(FS_GLITCH, 'glitch'), lum: prog(FS_LUMB, 'lum'), flow: prog(FS_FLOW, 'flow'), mosh: prog(FS_MOSH, 'mosh'), mix: prog(FS_MIXT, 'mix'), copy: prog(FS_COPY, 'copy') } };
  }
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
    ['cur', 'prev', 'mA', 'mB', 'disp', 'hold', 'lc', 'lp', 'fl'].forEach((k) => { if (e[k]) { gl.deleteFramebuffer(e[k].fb); gl.deleteTexture(e[k]); } });
    const bw = Math.ceil(w / B), bh = Math.ceil(h / B);
    e.cur = tex(gl, w, h); e.prev = tex(gl, w, h); e.mA = tex(gl, w, h, true); e.mB = tex(gl, w, h, true); e.disp = tex(gl, w, h); e.hold = tex(gl, w, h);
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
  function dmPass(dt) {
    const e = eng, gl = e.gl, w = e.w, h = e.h, B = e.B;
    if (!e.prevLive) { blit(e.cur, e.prev); e.prevLive = true; }
    if (P.gx_dmon === 'on' && P.gx_dmwhen === 'always' && !DM.active) dmTrigger();
    let out = e.cur;
    if (DM.active) {
      DM.t += dt;
      const len = Math.max(0.1, P.gx_dmlen), always = P.gx_dmon === 'on' && P.gx_dmwhen === 'always';
      if (DM.held && !DM.release) DM.t = Math.min(DM.t, len * (1 - Math.max(0.001, P.gx_dmfade)) - 1e-3);   // held: stays moshing
      if (!always && DM.t >= len) DM.active = false;
      else {
        const first = DM.start;
        if (DM.start) { blit(e.prev, e.mA); DM.start = false; }      // the keyframe is dropped: the last clean frame lives on
        pass(e, e.P.lum, e.lc, e.lc.w, e.lc.h, (T, u) => { T('uSrc', e.cur); gl.uniform2f(u.uSrcRes, w, h); gl.uniform1f(u.uB, B); });
        pass(e, e.P.lum, e.lp, e.lp.w, e.lp.h, (T, u) => { T('uSrc', e.prev); gl.uniform2f(u.uSrcRes, w, h); gl.uniform1f(u.uB, B); });
        pass(e, e.P.flow, e.fl, e.fl.w, e.fl.h, (T) => { T('uCurL', e.lc); T('uPrevL', e.lp); });
        pass(e, e.P.mosh, e.mB, w, h, (T, u) => {
          T('uCur', e.cur); T('uPrev', e.prev); T('uMosh', e.mA); T('uFlow', e.fl);
          gl.uniform2f(u.uRes, w, h);
          gl.uniform4f(u.uP, dt > 0 && !first ? P.gx_dmgain : 0, dt > 0 && !first ? P.gx_dmres : 0, 1 - Math.pow(1 - P.gx_dmrefresh, dt), B);
          gl.uniform4f(u.uQ, Math.random() * 100, P.gx_dmstick, DM.epoch, 0);
        });
        [e.mA, e.mB] = [e.mB, e.mA];
        const fade = always ? 0 : Math.max(0.001, P.gx_dmfade) * len;
        const k = P.gx_dmamt * (always ? 1 : 1 - Math.min(1, Math.max(0, (DM.t - (len - fade)) / fade)));
        pass(e, e.P.mix, e.disp, w, h, (T, u) => { T('uA', e.cur); T('uB', e.mA); gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uK, k * k * (3 - 2 * k)); });
        out = e.disp;
      }
    }
    if (dt > 0) blit(e.cur, e.prev);                                    // this frame, clean, for the next step
    return out;
  }

  // straight after the experiment's frame
  function frame() {
    const t = performance.now(), rawDt = lastT ? Math.min(0.25, (t - lastT) / 1000) : 1 / 60; lastT = t;
    updatePads();
    const paused = !!isPaused();
    const src0 = (eng && eng.src.isConnected) ? eng.src : findCanvas();
    if (!src0 || !src0.width) return;
    const PR = src0.width / Math.max(1, src0.clientWidth || W.innerWidth);
    const beats = panel.beats ? panel.beats() : t / 500;
    const GQ = Glitch.frame(P, rawDt, beats, src0.width, src0.height, PR, paused);
    if (!GQ && !DM.active) { if (eng) { if (eng.cv.style.visibility !== 'hidden') eng.cv.style.visibility = 'hidden'; eng.prevLive = false; } return; }
    if (!eng) { if (failed) return; try { eng = engine(); } catch (e) { console.error(e); failed = true; } if (!eng) return; }
    eng.src = src0;
    const gl = eng.gl, B = +P.gx_dmblock || 16;
    if (eng.w !== src0.width || eng.h !== src0.height || eng.B !== B) alloc(eng, src0.width, src0.height, B);
    const w = eng.w, h = eng.h;
    gl.bindTexture(gl.TEXTURE_2D, eng.cur);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src0);
    const src = dmPass(paused ? 0 : rawDt);
    if (!GQ) {
      pass(eng, eng.P.copy, null, w, h, (T, u) => { T('uTex', src); gl.uniform2f(u.uRes, w, h); });
    } else {
      if (GQ.grab || !holdLive) { blit(src, eng.hold); holdLive = true; }      // a frame to hold for the cut
      pass(eng, eng.P.glitch, null, w, h, (T, u) => { T('t0', src); T('t1', eng.hold); gl.uniform2f(u.uRes, w, h); gl.uniform4fv(u.Q, GQ.u); });
    }
    eng.cv.style.visibility = 'visible';
  }

  /* ------------------------------------------------ pads */
  let padsEl = null, padState = '';
  function updatePads() {
    if (!padsEl) return;
    const on = (f) => Object.keys(G.presses).some((k) => G.presses[k].feat === f) || (f === 'mosh' ? DM.active : G.now() < G.until && G.feat === f);
    const s = FEATS.map((f) => (on(f[0]) ? '1' : '0')).join('');
    if (s === padState) return;
    padState = s;
    padsEl.querySelectorAll('.gx-pad').forEach((b, i) => b.setAttribute('aria-pressed', String(s[i] === '1')));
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
    '.ctl-panel .gx-pads .gx-key{position:absolute;top:6px;right:8px;font:400 10px/1 var(--ctl-font);color:var(--ctl-dim);font-variant-numeric:tabular-nums}',
  ].join('');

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
  const GLITCH_TAB = { id: 'cfx-glitch', name: 'Glitch', groups: [
      GFX_GROUP,
      DM_GROUP,
      { name: 'Cuts', rows: [
        { type: 'note', text: 'A frame splits the picture into inside and outside, and every cut gives each side a new treatment, with stretched bars of the picture laid over it. Flashing can be uncomfortable, and can trigger seizures in people with photosensitive epilepsy: Safe flashing keeps big bright cuts to three a second, and it slows right down if your system is set to reduce motion.' },
        { type: 'buttons', buttons: [{ label: 'Glitch defaults', onClick: (p) => glReset(p) }] },
        ch('gx_glon', 'Glitch', 'off', [['off', 'Off'], ['on', 'On']]), sl('gx_glamt', 'Amount', 0, 1, 0.01, 1, pct, 'How much of the glitch is laid over the picture.'),
        ch('gx_glsync', 'Cuts come', 'free', [['free', 'At a rate'], ['beat', 'On the beat'], ['kick', 'On kicks']], 'On kicks: each kick releases a burst of cuts at the Rate. Kicks come from Time & motion (or K by hand).'), sl('gx_glrate', 'Rate', 0.5, 30, 0.1, 11, (v) => v.toFixed(1) + ' /s', 'Cuts a second. The recording runs at about 12.'),
        sl('gx_glkickn', 'Cuts per kick', 1, 16, 1, 3, (v) => v.toFixed(0), 'How many cuts each kick releases, one after another at the Rate.'),
        ch('gx_glkickrest', 'Between kicks', 'clean', [['clean', 'Clean picture'], ['hold', 'Hold the last cut']]),
        sl('gx_glkicktail', 'Linger', 0, 1, 0.01, 0.2, offOr(pct), 'How long the last cut of a burst stays before the picture comes back clean.'),
        ch('gx_glevery', 'Every', 0.25, [[0.0625, '1/16'], [0.125, '1/8'], [0.25, '¼ beat'], [0.5, '½ beat'], [1, 'Beat'], [4, 'Bar']]),
        sl('gx_glhold', 'Hold', 0, 0.95, 0.01, 0.25, offOr(pct), 'The chance a cut runs on through the next step, so some states linger.'),
        ch('gx_glfreeze', 'Freeze this cut', 'off', [['off', 'Off'], ['on', 'On']], 'Keeps the current cut on screen while you tune the rest.'),
        ch('gx_glsafe', 'Safe flashing', 'on', [['off', 'Off'], ['on', 'On']], 'On: no more than three bright cuts (a white or negative field) a second.')] },
      { name: 'Build', rows: [
        { type: 'note', text: 'Intensity climbs through stages, so a track can start with just the frame: Frame (crushed and black), then Negative and blue, Slices, Bars, Smear and split, Warp and rainbow, and White at the peak. Each layer opens at its stage and grows to its full chance at the top. Calm stretches also cut less often. The build counts bars at the panel tempo, so set or tap the tempo first.' },
        ch('gx_glbuild', 'Intensity', 'build', [['build', 'Builds up'], ['manual', 'By hand'], ['full', 'Always full']]),
        sl('gx_glint', 'Intensity', 0, 1, 0.01, 0.3, pct, 'By hand: the level to hold. Its LFO button can move it with the music.'),
        sl('gx_glbuildlen', 'Build length', 1, 64, 1, 16, (v) => v.toFixed(0) + (v > 1 ? ' bars' : ' bar'), 'Bars from the frame alone to the peak.'),
        ch('gx_glbuildshape', 'Then', 'drop', [['drop', 'Drop and build again'], ['wave', 'Come back down'], ['hold', 'Stay at the peak']]),
        ch('gx_glbuildsteps', 'Climb', 'steps', [['steps', 'In stages'], ['smooth', 'Smoothly']], 'In stages: each step of the build lands on the bar, so new layers arrive together.'),
        sl('gx_glcalm', 'Calm slowdown', 0, 3, 0.05, 1.5, (v) => v < 0.01 ? 'off' : '÷' + Math.pow(2, v).toFixed(1), 'How much slower cuts come at the bottom of the build. At the peak they run at the full rate.'),
        { type: 'buttons', buttons: [{ label: 'Restart build', onClick: () => Glitch.restart() }, { label: 'Jump to peak', onClick: () => Glitch.peak() }] }] },
      { name: 'Frame', rows: [
        sl('gx_glw', 'Width', 0.1, 1, 0.01, 0.7, pct), sl('gx_glh', 'Height', 0.1, 1, 0.01, 0.67, pct),
        sl('gx_glx', 'Across', 0, 1, 0.01, 0.52, pct), sl('gx_gly', 'Up', 0, 1, 0.01, 0.49, pct),
        sl('gx_gljit', 'Jitter', 0, 1, 0.01, 0.3, offOr(pct), 'Each cut nudges the frame a little sideways and changes its size.'),
        sl('gx_gledge', 'Edge glow', 0, 3, 0.01, 0.45, offOr(times)), sl('gx_gledgew', 'Edge width', 0.5, 6, 0.1, 1.2, (v) => v.toFixed(1) + ' px'),
        sl('gx_glbox', 'Letterbox', 0, 0.12, 0.001, 0.025, offOr(pct), 'A black bar across the top.'),
        sl('gx_glsplit', 'Torn slices', 0, 1, 0.01, 0.35, offOr(pct), 'The chance a cut tears narrow slices out of the frame.'),
        sl('gx_glslices', 'Up to', 1, 8, 1, 5, (v) => v.toFixed(0) + (v > 1 ? ' slices' : ' slice'), 'Each cut tears between one and this many slices.'),
        ch('gx_glslicemode', 'Slices show', 'mix', [['mix', 'Mixed'], ['through', 'The outside'], ['same', 'One crop, repeated'], ['elsewhere', 'Crops from elsewhere']], 'Mixed: each cut picks one. One crop, repeated: every slice is a copy of the same strip of the picture.'),
        sl('gx_glshift', 'Shifted copy', 0, 1, 0.01, 0.2, offOr(pct), 'The chance the picture inside the frame is shifted against the outside.')] },
      { name: 'Treatments', rows: [
        { type: 'note', text: 'How often each treatment is picked for the inside and the outside of the frame.' },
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
        { type: 'note', text: 'From the Pixel sort glitches. Each has its own chance per cut.' },
        sl('gx_glwarp', 'Warp', 0, 1, 0.01, 0.4, offOr(pct), 'The chance a cut pulls rows out sideways from a centre, past a line, harder the further they go.'),
        ch('gx_glwarpshape', 'Warp shape', 'mix', [['mix', 'Mixed'], ['rows', 'Rows pulled sideways'], ['pinch', 'Pinch / bulge'], ['wave', 'Wave']], 'Rows pulled sideways: the Pixel sort warp, subtle on a land already made of horizontal lines. Pinch / bulge: the picture sucked in or blown out round a point. Wave: a band of rows bent side to side. Mixed: each cut picks one.'),
        ch('gx_glwarpbuild', 'Warp comes', 'always', [['always', 'Any time'], ['build', 'Near the peak of the build']]),
        sl('gx_glwarpamt', 'Warp depth', 0, 1, 0.01, 0.7, pct), sl('gx_glwarpwob', 'Warp wobble', 0, 1.5, 0.01, 0.6, offOr(times)), sl('gx_glwarpbend', 'Warp bend', 0, 1, 0.01, 0.5, offOr(pct)),
        sl('gx_glsmear', 'Smear', 0, 1, 0.01, 0.3, offOr(pct), 'The chance a cut blurs the picture along its lines, with a ghost copy beside it.'),
        sl('gx_glsmearpx', 'Smear length', 2, 80, 1, 30, (v) => v.toFixed(0) + ' px'), sl('gx_glghost', 'Ghost', 0, 1, 0.01, 0.6, offOr(pct)), sl('gx_glghostd', 'Ghost distance', 0, 160, 1, 40, (v) => v.toFixed(0) + ' px'),
        sl('gx_glcsplit', 'Colour split', 0, 1, 0.01, 0.35, offOr(pct), 'The chance a cut pulls red and blue apart.'), sl('gx_glcsplitpx', 'Split distance', 0, 30, 0.5, 8, (v) => v.toFixed(1) + ' px'),
        sl('gx_glhsl', 'Sideways slices', 0, 1, 0.01, 0.3, offOr(pct), 'The chance a cut pushes strips of rows left and right.'),
        sl('gx_glhslh', 'Strip height', 2, 80, 1, 18, (v) => v.toFixed(0) + ' px'), sl('gx_glhslpx', 'Strip shift', 0, 300, 1, 90, (v) => v.toFixed(0) + ' px')] },
      { name: 'Rainbow', rows: [
        { type: 'note', text: 'Shows only where the picture is glitched: bars, warps, smears, slices and strips.' },
        sl('gx_glrb', 'Rainbow', 0, 1, 0.01, 0.45, offOr(pct), 'The chance a cut turns its glitched parts to spectrum.'), sl('gx_glrbamt', 'Strength', 0, 1, 0.01, 0.8, pct),
        ch('gx_glrbon', 'Rainbow on', 'glitched', [['glitched', 'Torn parts only'], ['inside', 'Inside the frame too']], 'Torn parts only: bars, warps, smears, slices and strips. Inside the frame too: the whole framed picture can turn to spectrum, even when nothing is torn.'),
        ch('gx_glrbbuild', 'Rainbow comes', 'always', [['always', 'Any time'], ['build', 'Near the peak of the build']], 'Near the peak: as in Confluence Glitch, it only opens in the top quarter of the build.'),
        sl('gx_glrbdark', 'Into the darks', 0, 1, 0.01, 0.6, pct, 'Lets the spectrum reach darker parts of the picture. The land is mostly dark, so the rainbow needs this to show.'),
        sl('gx_glrbbands', 'Bands', 0.5, 12, 0.1, 3, (v) => v.toFixed(1)), sl('gx_glrbdither', 'Dither', 0, 1, 0.01, 0.5, pct), sl('gx_glrbspeed', 'Drift', -5, 5, 0.05, 1, (v) => v.toFixed(2))] },
      { name: 'Texture', rows: [
        sl('gx_glstip', 'Stipple', 0, 1, 0.01, 0.35, offOr(pct), 'Breaks the picture into specks, like a point scan.'), sl('gx_glblocks', 'Blocks', 0, 1, 0.01, 0.15, offOr(pct), 'The chance a cut breaks parts of the picture into stuck blocks, like a damaged stream.'),
        sl('gx_glgrain', 'Grain', 0, 1, 0.01, 0.15, offOr(pct))] },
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
    if (Array.isArray(opt.tabs)) opt.tabs = opt.tabs.concat([GLITCH_TAB]);
    const KEYS = ['gx_tap'];
    GLITCH_TAB.groups.forEach((g) => g.rows.forEach((r) => { if (r.k) KEYS.push(r.k); if (r.colors) r.colors.forEach((c) => KEYS.push(c.k)); }));
    opt.keep = (opt.keep || []).concat(KEYS);             // presets leave the glitch settings alone
    opt.bar = (Array.isArray(opt.bar) ? opt.bar : []).concat([{ id: 'gx', label: 'Glitch', group: 'Pads', key: MIX_KEY.toUpperCase(), noRecord: true,
      run: () => { press('bar', 'cut', 'hand'); lift('bar', 'hand'); } }]);
    opt.events = (opt.events || []).concat([['gx-hit', 'A glitch cut']]);
    opt.reactions = (opt.reactions || []).concat([
      ['gx-cut', 'Glitch cut', () => { G.feat = 'cut'; G.until = Math.max(G.until, G.now() + Math.max(0.05, +P.gx_tap || 0.5) * 1000); Glitch.fire(); }],
      ['gx-kick', 'Glitch kick', () => glitchKick()],
      ['gx-mosh', 'Datamosh', () => dmTrigger(true)],
    ]);
    panel = create(opt); P = panel.values;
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
  C.glitch = { cut: () => press('test', 'cut', 'trigger') || lift('test', 'trigger'), state: () => ({ active: G.active(), cut: !!Glitch.state.cut, mosh: DM.active }), feats: FEATS.map((f) => f[0]) };   // for tests
})();
