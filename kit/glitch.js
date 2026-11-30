/* ======================================================================== glitch.js
   The Glitch tab: eight glitch effects over any experiment's picture, played from pads, keys,
   a mix and the kit's triggers. Appended to kit/confluence.js by `npm run kit`, after render.js.
   Edit this file, not kit/confluence.js.

   PLAYING
     Pads (keys 1–8): tap for one hit of Length, hold to keep it going.
     Glitch on the bar (G, or 0 where the page uses G): a hit of an effect picked from the Mix
     (each effect Often, Sometimes, Rarely or Never).
     Triggers: "Glitch (mix)" and each "Glitch: <effect>" are reactions, so a trigger can fire them on
     the beat, the bar or a scene event; every hit also reports the event "A glitch hits".
     Hits played by hand go into takes with the effect and its variation, so renders show what was played.

   HOW IT DRAWS
     A WebGL2 canvas sits over the experiment's own. Straight after each experiment frame (the frame
     callback that ticks the panel), while anything is playing, the finished picture is copied in and
     one pass draws every active effect over it; datamosh keeps its own history (ported from
     Confluence Spectrogram: block motion found by matching, the stale picture pushed along it).
     The layer is part of renders like any other canvas over the picture.
   ======================================================================================= */
(function () {
  'use strict';
  var C = window.Confluence;
  if (!C || C.__glitch) return;
  C.__glitch = true;
  if (C.clean) return;
  var W = window, D = document, R = C.render || null;

  var FX = [                                   // id, name, default mix weight
    ['cut', 'Cut', 3], ['tear', 'Tear', 3], ['mosh', 'Datamosh', 1.5], ['stretch', 'Stretch', 1.5],
    ['smear', 'Smear', 1.5], ['split', 'Colour split', 3], ['neg', 'Negative', 0.5], ['warp', 'Warp', 0.5],
  ];
  var IDX = {}; FX.forEach(function (f, i) { IDX[f[0]] = i; });
  var FLASHY = { neg: true, cut: true };       // what Safe flashing slows down

  /* ---------------------------------------------------------------------- shaders */
  var VS = '#version 300 es\nvoid main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }';
  var HASH = 'float hb(vec2 p){ vec3 p3=fract(vec3(p.x,p.y,p.x)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }\n' +
             'float h1(float x){ return hb(vec2(x, x*1.618+3.1)); }\n';
  var FS_LUMB = '#version 300 es\nprecision highp float;\nuniform sampler2D uSrc; uniform vec2 uSrcRes; uniform float uB; out vec4 o;\n' +
    'void main(){ vec2 base=floor(gl_FragCoord.xy)*uB; float s=0.;\n' +
    '  for(int j=0;j<4;j++) for(int i=0;i<4;i++){ vec2 p=base+(vec2(i,j)+0.5)*uB*0.25; s+=dot(texture(uSrc,p/uSrcRes).rgb,vec3(0.299,0.587,0.114)); }\n' +
    '  o=vec4(s/16.,0.,0.,1.); }';
  var FS_FLOW = '#version 300 es\nprecision highp float;\nuniform sampler2D uCurL, uPrevL; out vec4 o;\n' +
    'float L(sampler2D t, ivec2 q){ ivec2 s=textureSize(t,0); return texelFetch(t,clamp(q,ivec2(0),s-1),0).r; }\n' +
    'void main(){ ivec2 q=ivec2(gl_FragCoord.xy); float c[9]; int n=0;\n' +
    '  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ c[n]=L(uCurL,q+ivec2(i,j)); n++; }\n' +
    '  float best=1e9; vec2 bd=vec2(0.); float s0=0.;\n' +
    '  for(int dy=-3;dy<=3;dy++) for(int dx=-3;dx<=3;dx++){ float s=0.; n=0;\n' +
    '    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ s+=abs(c[n]-L(uPrevL,q+ivec2(i+dx,j+dy))); n++; }\n' +
    '    if(dx==0&&dy==0) s0=s; s+=0.012*length(vec2(dx,dy)); if(s<best){ best=s; bd=vec2(dx,dy); } }\n' +
    '  if(s0-best<0.01) bd=vec2(0.);\n' +
    '  o=vec4((bd+4.)/8.,0.,1.); }';
  var FS_MOSH = '#version 300 es\nprecision highp float;\nuniform sampler2D uCur, uPrev, uMosh, uFlow; uniform vec2 uRes;\n' +
    'uniform vec4 uP; uniform vec4 uQ; out vec4 o;\n' + HASH +
    'vec2 F(ivec2 q){ ivec2 fs=textureSize(uFlow,0); return texelFetch(uFlow,clamp(q,ivec2(0),fs-1),0).xy*8.-4.; }\n' +
    'void main(){ vec2 px=gl_FragCoord.xy, blk=floor(px/uP.w); vec2 d=vec2(0.); float ws=0.;\n' +
    '  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ float w=(i==0&&j==0)?3.:1.; d+=F(ivec2(blk)+ivec2(i,j))*w; ws+=w; }\n' +
    '  d=floor(d/ws+0.5)*uP.w;\n' +
    '  if(hb(blk+uQ.z)<uQ.y) d=vec2(0.);\n' +
    '  vec3 m=texture(uMosh,(px+d*uP.x)/uRes).rgb; vec3 cur=texture(uCur,px/uRes).rgb;\n' +
    '  m+=(cur-texture(uPrev,(px+d)/uRes).rgb)*uP.y;\n' +
    '  if(hb(blk*1.37+uQ.x)<uP.z) m=cur;\n' +
    '  o=vec4(clamp(m,0.,1.),1.); }';
  var FS_COPY = '#version 300 es\nprecision highp float;\nuniform sampler2D uA; uniform vec2 uRes; out vec4 o;\nvoid main(){ o=vec4(texture(uA,gl_FragCoord.xy/uRes).rgb,1.); }';
  // every effect in one pass. uSA/uSB: strengths, uRA/uRB: seeds (cut, tear, mosh, stretch | smear, split, negative, warp);
  // uC0, uC1, uT, uS, uM, uX, uW: each effect's own settings (see settings() below)
  var FS_FX = '#version 300 es\nprecision highp float;\n' +
    'uniform sampler2D uCur, uMosh, uHeld; uniform vec2 uRes; uniform float uTime, uSafe;\n' +
    'uniform vec4 uSA, uSB, uRA, uRB, uC0, uC1, uT, uS, uM, uX, uW; out vec4 o;\n' + HASH +
    'vec3 pic(vec2 uv){ uv=clamp(uv,vec2(0.),vec2(1.)); vec3 c=texture(uCur,uv).rgb; return uSA.z>0.?mix(c,texture(uMosh,uv).rgb,uSA.z):c; }\n' +
    'float lum(vec3 c){ return dot(c,vec3(0.299,0.587,0.114)); }\n' +
    'vec3 treat(vec3 c, float k, vec2 uv){\n' +
    '  if(k<1.) return c;\n' +                                                   // the picture as it is
    '  if(k<2.) return pow(c,vec3(2.4))*0.7;\n' +                                // crushed dark
    '  if(k<3.) return mix(c,1.-c,uSafe>0.5?0.75:1.);\n' +                      // negative
    '  if(k<4.) return vec3(0.05,0.18,0.9)*(0.25+lum(c)*1.4);\n' +              // blue
    '  if(k<5.) return texture(uHeld,uv).rgb;\n' +                              // held frame
    '  if(k<6.){ float n=mix(90.,24.,uC0.x); return pic(vec2(floor(uv.x*n)/n,0.5)); }\n' +   // bars
    '  return vec3(0.); }\n' +                                                   // black
    'void main(){\n' +
    '  vec2 uv=gl_FragCoord.xy/uRes;\n' +
    '  float sC=uSA.x, sT=uSA.y, sSt=uSA.w, sSm=uSB.x, sSp=uSB.y, sN=uSB.z, sW=uSB.w;\n' +
    // warp: the picture waves (uW: depth, waves, speed, direction 0 sideways 1 up-down 2 both)
    '  if(sW>0.){ float a=sW*mix(.008,.06,uW.x), f=mix(5.,40.,uW.y)*mix(.8,1.2,h1(uRB.w)), t=uTime*uW.z;\n' +
    '    if(uW.w!=1.) uv.x+=a*sin(uv.y*f+t*7.+uRB.w*6.);\n' +
    '    if(uW.w!=0.) uv.y+=a*(uW.w==2.?.5:1.)*sin(uv.x*f*.6+t*5.+uRB.w*3.); }\n' +
    // tear: slices slide (uT: slices, shift, how much tears, direction 0 sideways 1 up-down)
    '  if(sT>0.){ bool ud=uT.w>.5; float bands=uT.x*mix(.6,1.4,h1(uRA.y)); float b=floor((ud?uv.x:uv.y)*bands); float r=hb(vec2(b,uRA.y));\n' +
    '    if(r<mix(.05,.95,uT.z)*(.6+.4*sT)){ float d=(hb(vec2(b,uRA.y+3.))-.5)*mix(.04,.8,uT.y)*sT; if(ud) uv.y=fract(uv.y+d); else uv.x=fract(uv.x+d); } }\n' +
    // stretch: a band pulled into streaks from its edge (uS: band size, direction 0 down 1 across 2 any)
    '  if(sSt>0.){ float y0=.1+.8*h1(uRA.w), hgt=mix(.02,.5,uS.x)*(.4+.6*h1(uRA.w+2.))*sSt;\n' +
    '    bool vert=uS.y<.5?true:uS.y<1.5?false:h1(uRA.w+5.)<.7;\n' +
    '    float c0=vert?uv.y:uv.x; if(c0>y0&&c0<y0+hgt){ if(vert) uv.y=y0; else uv.x=y0; } }\n' +
    // the picture, with colour split (uX: distance, angle, random angle)
    '  vec3 col;\n' +
    '  if(sSp>0.){ float a=uX.z>.5?h1(uRB.y)*6.283:uX.y; vec2 d=vec2(cos(a),sin(a))*sSp*mix(.001,.05,uX.x); col=vec3(pic(uv+d).r,pic(uv).g,pic(uv-d).b); }\n' +
    '  else col=pic(uv);\n' +
    // smear: in some rows, the brightest colour along the way is dragged out (uM: length, how many rows, direction, rows)
    '  if(sSm>0.){ bool vert=uM.z<.5?false:uM.z<1.5?true:h1(uRB.x+1.)<.35; float row=floor((vert?uv.x:uv.y)*uM.w);\n' +
    '    if(hb(vec2(row,uRB.x))<mix(.05,1.,uM.y)*(.6+.4*sSm)){ vec2 dir=vert?vec2(0.,1.):vec2(1.,0.); dir*=h1(uRB.x+2.)<.5?1.:-1.; float len=sSm*mix(.01,.5,uM.x);\n' +
    '      vec3 best=col; float bl=lum(col); for(int i=1;i<14;i++){ vec3 c=pic(uv-dir*len*float(i)/13.); float l=lum(c); if(l>bl){ bl=l; best=c; } }\n' +
    '      col=mix(col,best,sSm*.9); } }\n' +
    // cut: a frame splits the picture (uC0: frame size, shape 0 any 1 wide 2 tall 3 square, inside, outside (-1 any); uC1: edge)
    '  if(sC>0.){ vec2 c=vec2(.2+.6*h1(uRA.x),.2+.6*h1(uRA.x+1.)); float base=mix(.05,.48,uC0.x);\n' +
    '    vec2 hs=vec2(base*(.6+.8*h1(uRA.x+2.)),base*(.6+.8*h1(uRA.x+3.)));\n' +
    '    float asp=uRes.x/uRes.y;\n' +
    '    if(uC0.y==1.) hs=vec2(max(hs.x,hs.y)*1.6,min(hs.x,hs.y)*.6); else if(uC0.y==2.) hs=vec2(min(hs.x,hs.y)*.6,max(hs.x,hs.y)*1.6); else if(uC0.y==3.) hs=vec2(hs.x,hs.x*asp);\n' +
    '    vec2 q=abs(uv-c)-hs; bool inside=max(q.x,q.y)<0.;\n' +
    '    float kin=uC0.z>=0.?uC0.z:floor(h1(uRA.x+4.)*7.), kout=uC0.w>=0.?uC0.w:floor(h1(uRA.x+5.)*7.);\n' +
    '    if(kin==kout&&uC0.z<0.&&uC0.w<0.) kout=mod(kout+3.,7.);\n' +
    '    if(uSafe>0.5&&kin==2.&&kout==2.) kout=1.;\n' +
    '    vec3 t=treat(col,inside?kin:kout,uv);\n' +
    '    float edge=1.-smoothstep(0.,2.5/uRes.y,abs(max(q.x,q.y)));\n' +
    '    t=mix(t,vec3(1.),edge*uC1.x);\n' +
    '    col=mix(col,t,sC); }\n' +
    // negative flash
    '  if(sN>0.) col=mix(col,1.-col,sN*(uSafe>0.5?.6:1.));\n' +
    '  o=vec4(clamp(col,0.,1.),1.); }';

  /* ------------------------------------------------------------------- the layer */
  var panel = null, V = null, eng = null, failed = false;
  var hits = {};                                         // fx id -> { t0, len, seed, held, step }
  var lastFlash = -1e9, fresh = true, heldNeeded = false;

  function findCanvas() {
    var best = null, area = 0;
    D.querySelectorAll('canvas').forEach(function (c) {
      if (c.__gx || (c.closest && c.closest('.ctl-panel, .ctl-bar, .ctl-fab, .cfx-ui'))) return;
      var a = (c.width || 0) * (c.height || 0); if (a > area) { area = a; best = c; }
    });
    return best;
  }
  function engine() {
    var src = findCanvas(); if (!src) return null;
    var cv = D.createElement('canvas'); cv.__gx = true; cv.setAttribute('aria-hidden', 'true');
    var z = parseInt(getComputedStyle(src).zIndex, 10);
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;visibility:hidden;z-index:' + ((isNaN(z) ? 0 : z) + 1);
    src.after(cv);
    var gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, premultipliedAlpha: false });
    if (!gl) { cv.remove(); return null; }
    var prog = function (fs) {
      var p = gl.createProgram();
      [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) {
        var sh = gl.createShader(s[0]); gl.shaderSource(sh, s[1]); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('glitch shader: ' + gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
      });
      gl.linkProgram(p); p.u = {};
      var n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (var i = 0; i < n; i++) { var name = gl.getActiveUniform(p, i).name; p.u[name] = gl.getUniformLocation(p, name); }
      return p;
    };
    return { gl: gl, cv: cv, src: src, w: 0, h: 0, vao: gl.createVertexArray(),
      P: { lum: prog(FS_LUMB), flow: prog(FS_FLOW), mosh: prog(FS_MOSH), copy: prog(FS_COPY), fx: prog(FS_FX) } };
  }
  function tex(gl, w, h, nearest) {
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    var f = nearest ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    t.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    t.w = w; t.h = h; return t;
  }
  function alloc(e, w, h, B) {
    var gl = e.gl;
    ['cur', 'prev', 'mA', 'mB', 'held', 'lc', 'lp', 'fl'].forEach(function (k) { if (e[k]) { gl.deleteFramebuffer(e[k].fb); gl.deleteTexture(e[k]); } });
    var bw = Math.ceil(w / B), bh = Math.ceil(h / B);
    e.cur = tex(gl, w, h); e.prev = tex(gl, w, h); e.mA = tex(gl, w, h); e.mB = tex(gl, w, h); e.held = tex(gl, w, h);
    e.lc = tex(gl, bw, bh, true); e.lp = tex(gl, bw, bh, true); e.fl = tex(gl, bw, bh, true);
    e.w = w; e.h = h; e.B = B; e.cv.width = w; e.cv.height = h;
  }
  function pass(e, p, target, w, h, set) {
    var gl = e.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
    gl.viewport(0, 0, w, h); gl.useProgram(p); gl.bindVertexArray(e.vao);
    var unit = 0;
    set(function (name, t) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(p.u[name], unit); unit++; }, p.u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  var num = function (k, d) { var v = V && +V[k]; return isFinite(v) && V[k] !== undefined ? v : d; };

  var TREAT = { any: -1, asis: 0, crushed: 1, negative: 2, blue: 3, held: 4, bars: 5, black: 6 };
  var pick3 = function (v, opts) { var i = opts.indexOf(v); return i < 0 ? 0 : i; };
  function settings() {
    return {
      C0: [num('gx_cut_size', .5), pick3(V.gx_cut_shape, ['any', 'wide', 'tall', 'square']), TREAT[V.gx_cut_in] == null ? -1 : TREAT[V.gx_cut_in], TREAT[V.gx_cut_out] == null ? -1 : TREAT[V.gx_cut_out]],
      C1: [num('gx_cut_edge', .85), 0, 0, 0],
      T: [num('gx_tear_slices', 30), num('gx_tear_shift', .5), num('gx_tear_share', .5), V.gx_tear_dir === 'updown' ? 1 : 0],
      S: [num('gx_stretch_size', .5), pick3(V.gx_stretch_dir, ['down', 'across', 'any']), 0, 0],
      M: [num('gx_smear_len', .5), num('gx_smear_share', .5), pick3(V.gx_smear_dir, ['across', 'down', 'any']), num('gx_smear_rows', 35)],
      X: [num('gx_split_dist', .5), num('gx_split_angle', 0) * Math.PI / 180, V.gx_split_rand === 'off' ? 0 : 1, 0],
      W: [num('gx_warp_depth', .5), num('gx_warp_waves', .5), num('gx_warp_speed', 1), pick3(V.gx_warp_dir, ['sideways', 'updown', 'both'])],
    };
  }
  // how fast each effect moves inside a hit (re-rolls a second); a held cut cuts again every Re-cut seconds
  function rateOf(id, h) {
    if (id === 'cut') return h.held ? 1 / Math.max(.05, num('gx_cut_recut', .4)) : 0;
    if (id === 'tear' || id === 'stretch' || id === 'smear' || id === 'split') return num('gx_' + id + '_flicker', 12);
    return 0;
  }

  // strength of each effect now: 1 while it plays, easing out over the last quarter of its length
  function strengths(now) {
    var s = [0, 0, 0, 0, 0, 0, 0, 0], seeds = [0, 0, 0, 0, 0, 0, 0, 0], any = false;
    Object.keys(hits).forEach(function (id) {
      var h = hits[id], age = (now - h.t0) / 1000, len = h.len;
      if (h.held) age = Math.min(age, len * 0.75);
      var fade = len * 0.25, k = age < len - fade ? 1 : age < len ? (len - age) / fade : 0;
      if (k <= 0) { delete hits[id]; return; }
      var i = IDX[id];
      k *= num('gx_' + id + '_amt', 1);
      if (id === 'neg') { var strobe = num('gx_neg_strobe', 0); if (V.gx_safe !== 'off') strobe = Math.min(strobe, 1.5); if (strobe > 0 && Math.floor((now - h.t0) / 1000 * strobe * 2) % 2) k = 0; }
      s[i] = k; any = any || k > 0 || id === 'mosh';
      var rate = rateOf(id, h);
      var stp = rate ? Math.floor((now - h.t0) / 1000 * rate) : 0;
      seeds[i] = h.seed + stp * 7.13;
      if (id === 'cut' && stp !== h.step) { h.step = stp; heldNeeded = true; }
    });
    return { s: s, seeds: seeds, any: any };
  }

  // straight after the experiment's frame: copy its picture, draw what is playing over it
  function frame() {
    var now = performance.now();
    var st = strengths(now);
    updatePads();
    if (!st.any) { if (eng && eng.cv.style.visibility !== 'hidden') eng.cv.style.visibility = 'hidden'; fresh = true; if (eng) eng.moshing = false; return; }
    if (!eng) { if (failed) return; try { eng = engine(); } catch (e) { console.error(e); failed = true; } if (!eng) return; }
    var amt = num('gx_amt', 1);
    var src = eng.src.isConnected ? eng.src : (eng.src = findCanvas());
    if (!src || !src.width) return;
    var gl = eng.gl, B = num('gx_block', 16);
    if (eng.w !== src.width || eng.h !== src.height || eng.B !== B) { alloc(eng, src.width, src.height, B); fresh = true; eng.moshing = false; }
    var w = eng.w, h = eng.h, bw = eng.lc.w, bh = eng.lc.h;
    gl.bindTexture(gl.TEXTURE_2D, eng.cur);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
    var copy = function (from, to) { pass(eng, eng.P.copy, to, w, h, function (T, u) { T('uA', from); gl.uniform2f(u.uRes, w, h); }); };
    if (heldNeeded || fresh) { copy(eng.cur, eng.held); heldNeeded = false; }
    var moshOn = st.s[IDX.mosh] > 0;
    if (moshOn) {
      if (!eng.moshing) {                                // a new mosh starts from the picture as it is
        copy(eng.cur, eng.mA); copy(eng.cur, eng.prev);
        pass(eng, eng.P.lum, eng.lp, bw, bh, function (T, u) { T('uSrc', eng.cur); gl.uniform2f(u.uSrcRes, w, h); gl.uniform1f(u.uB, B); });
      }
      pass(eng, eng.P.lum, eng.lc, bw, bh, function (T, u) { T('uSrc', eng.cur); gl.uniform2f(u.uSrcRes, w, h); gl.uniform1f(u.uB, B); });
      pass(eng, eng.P.flow, eng.fl, bw, bh, function (T) { T('uCurL', eng.lc); T('uPrevL', eng.lp); });
      pass(eng, eng.P.mosh, eng.mB, w, h, function (T, u) {
        T('uCur', eng.cur); T('uPrev', eng.prev); T('uMosh', eng.mA); T('uFlow', eng.fl);
        gl.uniform2f(u.uRes, w, h);
        gl.uniform4f(u.uP, num('gx_push', 1.5), num('gx_bleed', .12), num('gx_refresh', .05) * 0.1, B);
        gl.uniform4f(u.uQ, Math.random() * 100, num('gx_stick', .15), st.seeds[IDX.mosh], 0);
      });
    }
    eng.moshing = moshOn; fresh = false;
    pass(eng, eng.P.fx, null, w, h, function (T, u) {
      T('uCur', eng.cur); T('uMosh', moshOn ? eng.mB : eng.cur); T('uHeld', eng.held);
      gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uTime, now / 1000);
      gl.uniform1f(u.uSafe, V.gx_safe === 'off' ? 0 : 1);
      var cfg = settings();
      ['C0', 'C1', 'T', 'S', 'M', 'X', 'W'].forEach(function (n) { gl.uniform4f(u['u' + n], cfg[n][0], cfg[n][1], cfg[n][2], cfg[n][3]); });
      var s = st.s.map(function (x) { return x * amt; }), r = st.seeds;
      gl.uniform4f(u.uSA, s[0], s[1], s[2], s[3]); gl.uniform4f(u.uSB, s[4], s[5], s[6], s[7]);
      gl.uniform4f(u.uRA, r[0], r[1], r[2], r[3]); gl.uniform4f(u.uRB, r[4], r[5], r[6], r[7]);
    });
    if (moshOn) {
      var sw = eng.prev; eng.prev = eng.cur; eng.cur = sw;
      sw = eng.lp; eng.lp = eng.lc; eng.lc = sw;
      sw = eng.mA; eng.mA = eng.mB; eng.mB = sw;
    }
    eng.cv.style.visibility = amt > 0 ? 'visible' : 'hidden';
  }

  /* -------------------------------------------------------------------- playing */
  var newSeed = function () { return Math.floor(Math.random() * 9973) + 1; };
  function start(fx, seed, held, by) {
    if (!(fx in IDX)) return;
    var now = performance.now();
    if (V && V.gx_safe !== 'off' && FLASHY[fx] && by !== 'replay') {   // at most three flashes a second
      if (now - lastFlash < 333) return;
      lastFlash = now;
    }
    seed = seed || newSeed();
    if (fx === 'cut') heldNeeded = true;
    var own = num('gx_' + fx + '_len', 0);                 // an effect's own Length, or the one under Feel
    hits[fx] = { t0: now, len: Math.max(.05, own > 0 ? own : num('gx_len', .6)), seed: seed, held: !!held, step: 0 };
    if (by === 'hand' && R) R.note('gx:on', { fx: fx, seed: seed, held: !!held });
    try { panel && panel.trigger('gx-hit'); } catch (e) {}
  }
  function release(fx, by) {
    var h = hits[fx]; if (!h || !h.held) return;
    h.held = false;
    h.t0 = performance.now() - h.len * 0.75 * 1000;       // from here, only the fade is left
    if (by === 'hand' && R) R.note('gx:off', { fx: fx });
  }
  function pickMix() {
    var ws = FX.map(function (f) { return [f[0], Math.max(0, num('gx_w_' + f[0], f[2]))]; });
    var sum = ws.reduce(function (a, w) { return a + w[1]; }, 0);
    if (sum <= 0) return null;
    var r = Math.random() * sum;
    for (var i = 0; i < ws.length; i++) { r -= ws[i][1]; if (r <= 0) return ws[i][0]; }
    return ws[ws.length - 1][0];
  }
  // a press: down now, up later. A short press is a tap (one hit of Length); a long one holds.
  var downs = {};
  function press(key, fx, by) {
    if (downs[key]) return;
    fx = fx || pickMix(); if (!fx) return;
    downs[key] = { fx: fx, t: performance.now() };
    start(fx, 0, true, by);
  }
  function lift(key, by) {
    var d = downs[key]; if (!d) return;
    delete downs[key];
    var h = hits[d.fx];
    if (!h) return;
    if (performance.now() - d.t < 220) {                 // a tap: let the hit run its length
      h.held = false;
      if (by === 'hand' && R) R.note('gx:tap', { fx: d.fx });
    } else release(d.fx, by);
  }
  if (R) {
    R.action('gx:on', function (p, a) { if (a) start(a.fx, a.seed, a.held, 'replay'); });
    R.action('gx:off', function (p, a) { if (a) release(a.fx, 'replay'); });
    R.action('gx:tap', function (p, a) { if (a && hits[a.fx]) hits[a.fx].held = false; });
    FX.forEach(function (f) { R.action('gx:first:' + f[0], function () { start(f[0], 0, false, 'replay'); }, 'Glitch: ' + f[1]); });
  }

  /* --------------------------------------------------------------------- pads */
  var padsEl = null, padState = '';
  function updatePads() {
    if (!padsEl) return;
    var s = FX.map(function (f) { return hits[f[0]] ? '1' : '0'; }).join('');
    if (s === padState) return;
    padState = s;
    padsEl.querySelectorAll('.gx-pad').forEach(function (b, i) { b.setAttribute('aria-pressed', String(s[i] === '1')); });
  }
  function buildPads(el) {
    padsEl = el; el.className = 'gx-pads';
    el.innerHTML = FX.map(function (f, i) {
      return '<button type="button" class="gx-pad" data-fx="' + f[0] + '" aria-pressed="false"><span class="gx-name">' + f[1] + '</span><span class="gx-key">' + (i + 1) + '</span></button>';
    }).join('');
    el.addEventListener('pointerdown', function (e) {
      var b = e.target.closest('.gx-pad'); if (!b) return;
      e.preventDefault();
      try { b.setPointerCapture(e.pointerId); } catch (x) {}
      press('pad' + e.pointerId, b.dataset.fx, 'hand');
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (t) {
      el.addEventListener(t, function (e) { lift('pad' + e.pointerId, 'hand'); });
    });
    padState = ''; updatePads();
  }

  /* --------------------------------------------------------------------- keys */
  var MIX_KEY = 'g';
  W.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    var t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    var k = String(e.key).toLowerCase();
    if (/^[1-8]$/.test(k)) press('key' + k, FX[+k - 1][0], e.isTrusted ? 'hand' : 'replay');
    else if (k === MIX_KEY) press('key' + k, null, e.isTrusted ? 'hand' : 'replay');
  });
  W.addEventListener('keyup', function (e) {
    var k = String(e.key).toLowerCase();
    if (/^[1-8]$/.test(k) || k === MIX_KEY) lift('key' + k, e.isTrusted ? 'hand' : 'replay');
  });
  W.addEventListener('blur', function () { Object.keys(downs).forEach(function (k) { lift(k, 'hand'); }); });

  /* -------------------------------------------------------------------- the tab */
  var CSS = [
    '.ctl-panel .gx-pads{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:4px 0 12px}',
    '.ctl-panel .gx-pads .gx-pad{appearance:none;-webkit-appearance:none;position:relative;display:flex;flex-direction:column;justify-content:flex-end;align-items:flex-start;',
    'height:56px!important;min-height:0!important;padding:8px 9px!important;margin:0;border-radius:var(--ctl-r-band,7px);border:1px solid var(--ctl-line)!important;',
    'background:none!important;box-shadow:none!important;color:var(--ctl-ink);font:500 12.5px/1.15 var(--ctl-font)!important;text-align:left;cursor:pointer;',
    'touch-action:none;-webkit-user-select:none;user-select:none}',
    '.ctl-panel .gx-pads .gx-pad:hover{background:var(--ctl-section)!important}',
    '.ctl-panel .gx-pads .gx-pad[aria-pressed="true"]{background:var(--ctl-band)!important;border-color:var(--ctl-accent)!important}',
    '.ctl-panel .gx-pads .gx-pad:focus-visible{outline:2px solid var(--ctl-accent);outline-offset:1px}',
    '.ctl-panel .gx-pads .gx-key{position:absolute;top:6px;right:8px;font:400 10px/1 var(--ctl-font);color:var(--ctl-dim);font-variant-numeric:tabular-nums}',
  ].join('');

  var create = C.createPanel;
  function createPanel(opt) {
    opt = Object.assign({}, opt);
    // G plays the mix, unless the page already uses it
    var used = {}; Object.keys(opt.shortcuts || {}).forEach(function (k) { used[k.toLowerCase()] = true; });
    MIX_KEY = used.g ? '0' : 'g';
    if (R) R.ignoreKeys(['1', '2', '3', '4', '5', '6', '7', '8', MIX_KEY]);   // played keys record themselves
    var pct = function (v) { return v ? Math.round(v * 100) + '%' : 'off'; };
    var hasGlitchTab = (opt.tabs || []).some(function (t) { return t && /^glitch$/i.test(t.name); });
    var secs = function (v) { return v.toFixed(2) + ' s'; }, hz = function (v) { return v ? v.toFixed(1) + ' /s' : 'still'; }, deg = function (v) { return Math.round(v) + '°'; };
    var KEYS = ['gx_amt', 'gx_len', 'gx_safe'];
    var row = function (r) { if (r.k) KEYS.push(r.k); return r; };
    // the rows every effect has: how often it comes up in the mix, its strength and its own length
    var common = function (f) {
      return [
        row({ k: 'gx_w_' + f[0], type: 'chips', label: 'In the mix', value: f[2], options: [[3, 'Often'], [1.5, 'Sometimes'], [0.5, 'Rarely'], [0, 'Never']], tip: 'How often ' + f[1] + ' comes up when the mix plays.' }),
        row({ k: 'gx_' + f[0] + '_amt', label: 'Strength', min: 0, max: 1, step: .01, value: 1, format: pct }),
        row({ k: 'gx_' + f[0] + '_len', label: 'Length', min: 0, max: 4, step: .01, value: 0, format: function (v) { return v ? secs(v) : 'as Feel'; }, lfo: false, tip: 'How long one hit of ' + f[1] + ' lasts. At 0 it uses the Length under Feel.' }),
      ];
    };
    var group = function (f, rows) { return { name: f[1], id: 'gx-' + f[0], rows: common(f).concat(rows.map(row)) }; };
    var TREATS = [['any', 'Any'], ['asis', 'As it is'], ['crushed', 'Crushed dark'], ['negative', 'Negative'], ['blue', 'Blue'], ['held', 'Held frame'], ['bars', 'Bars'], ['black', 'Black']];
    var flicker = function (id) { return { k: 'gx_' + id + '_flicker', label: 'Flicker', min: 0, max: 30, step: .5, value: 12, format: hz, tip: 'How many times a second it jumps to a new arrangement while it plays.' }; };
    var F = {}; FX.forEach(function (f) { F[f[0]] = f; });
    var tab = { id: 'cfx-glitch', name: hasGlitchTab ? 'Glitch pads' : 'Glitch', groups: [
      { name: 'Pads', id: 'gx-pads', open: true, rows: [
        { type: 'note', text: 'Tap a pad for one hit, hold it to keep it going. Keys 1–8 play the pads; ' + MIX_KEY.toUpperCase() + ' or Glitch on the bar plays the mix.' },
        { type: 'custom', build: function (el) { buildPads(el); } },
      ] },
      { name: 'Feel', id: 'gx-feel', open: true, rows: [
        row({ k: 'gx_amt', label: 'Amount', min: 0, max: 1, step: .01, value: 1, format: pct, tip: 'How strongly every effect shows.' }),
        row({ k: 'gx_len', label: 'Length', min: .05, max: 4, step: .01, value: .6, format: secs, lfo: false, tip: 'How long one hit lasts, for effects without their own Length. Holding a pad or key keeps it going.' }),
        row({ k: 'gx_safe', type: 'chips', label: 'Safe flashing', value: 'on', options: [['off', 'Off'], ['on', 'On']], tip: 'Fewer and softer flashes: at most three a second, negatives never at full strength, strobes slowed.' }),
        { type: 'note', text: 'Each effect has its own group below: how often it comes up in the mix, its strength, its length and its shape.' },
      ] },
      group(F.cut, [
        { k: 'gx_cut_size', label: 'Frame size', min: 0, max: 1, step: .01, value: .5, format: pct },
        { k: 'gx_cut_shape', type: 'chips', label: 'Frame shape', value: 'any', options: [['any', 'Any'], ['wide', 'Wide'], ['tall', 'Tall'], ['square', 'Square']] },
        { k: 'gx_cut_in', type: 'chips', label: 'Inside', value: 'any', options: TREATS, tip: 'What the picture inside the frame becomes. Any picks one each cut.' },
        { k: 'gx_cut_out', type: 'chips', label: 'Outside', value: 'any', options: TREATS, tip: 'What the picture outside the frame becomes. Any picks one each cut.' },
        { k: 'gx_cut_edge', label: 'Edge', min: 0, max: 1, step: .01, value: .85, format: pct, tip: 'The thin bright line round the frame.' },
        { k: 'gx_cut_recut', label: 'Re-cut', min: .05, max: 2, step: .01, value: .4, format: secs, lfo: false, tip: 'While a cut is held, how often it cuts again somewhere new.' },
      ]),
      group(F.tear, [
        { k: 'gx_tear_slices', label: 'Slices', min: 4, max: 100, step: 1, value: 30, format: function (v) { return Math.round(v) + ''; }, tip: 'How many slices the picture is cut into.' },
        { k: 'gx_tear_shift', label: 'Shift', min: 0, max: 1, step: .01, value: .5, format: pct, tip: 'How far a torn slice slides.' },
        { k: 'gx_tear_share', label: 'How much tears', min: 0, max: 1, step: .01, value: .5, format: pct, tip: 'The share of slices that move.' },
        { k: 'gx_tear_dir', type: 'chips', label: 'Direction', value: 'sideways', options: [['sideways', 'Sideways'], ['updown', 'Up and down']] },
        flicker('tear'),
      ]),
      group(F.mosh, [
        { k: 'gx_push', label: 'Push', min: 0, max: 4, step: .01, value: 1.5, format: function (v) { return v.toFixed(2) + '×'; }, tip: 'How hard the stale picture is dragged by the motion. Above 1 it overshoots and smears.' },
        { k: 'gx_bleed', label: 'Bleed', min: 0, max: 1, step: .01, value: .12, format: pct, tip: 'How much of the real change shows through the stale picture.' },
        { k: 'gx_refresh', label: 'Block refresh', min: 0, max: 1, step: .01, value: .05, format: pct, tip: 'How often a block snaps back to the clean picture.' },
        { k: 'gx_stick', label: 'Stuck blocks', min: 0, max: 1, step: .01, value: .15, format: pct, tip: 'Blocks that never move while a mosh lasts.' },
        { k: 'gx_block', type: 'chips', label: 'Block size', value: 16, options: [[8, '8 px'], [16, '16 px'], [32, '32 px']] },
      ]),
      group(F.stretch, [
        { k: 'gx_stretch_size', label: 'Band size', min: 0, max: 1, step: .01, value: .5, format: pct, tip: 'How much of the picture is pulled into streaks.' },
        { k: 'gx_stretch_dir', type: 'chips', label: 'Direction', value: 'any', options: [['down', 'Down'], ['across', 'Across'], ['any', 'Any']] },
        flicker('stretch'),
      ]),
      group(F.smear, [
        { k: 'gx_smear_len', label: 'Smear length', min: 0, max: 1, step: .01, value: .5, format: pct, tip: 'How far the bright colours are dragged.' },
        { k: 'gx_smear_share', label: 'How many rows', min: 0, max: 1, step: .01, value: .5, format: pct, tip: 'The share of rows that smear.' },
        { k: 'gx_smear_rows', label: 'Rows', min: 4, max: 120, step: 1, value: 35, format: function (v) { return Math.round(v) + ''; }, tip: 'How many rows the picture is divided into: more makes thinner streaks.' },
        { k: 'gx_smear_dir', type: 'chips', label: 'Direction', value: 'any', options: [['across', 'Across'], ['down', 'Down'], ['any', 'Any']] },
        flicker('smear'),
      ]),
      group(F.split, [
        { k: 'gx_split_dist', label: 'Distance', min: 0, max: 1, step: .01, value: .5, format: pct, tip: 'How far the red and blue are pulled apart.' },
        { k: 'gx_split_angle', label: 'Angle', min: 0, max: 360, step: 1, value: 0, format: deg, tip: 'The way the colours are pulled, when Random angle is off. 0° is to the right.' },
        { k: 'gx_split_rand', type: 'chips', label: 'Random angle', value: 'on', options: [['off', 'Off'], ['on', 'On']] },
        flicker('split'),
      ]),
      group(F.neg, [
        { k: 'gx_neg_strobe', label: 'Strobe', min: 0, max: 15, step: .5, value: 0, format: function (v) { return v ? v.toFixed(1) + ' /s' : 'steady'; }, tip: 'Flicks between negative and normal this many times a second. Safe flashing keeps it slow.' },
      ]),
      group(F.warp, [
        { k: 'gx_warp_depth', label: 'Depth', min: 0, max: 1, step: .01, value: .5, format: pct, tip: 'How far the picture bends.' },
        { k: 'gx_warp_waves', label: 'Waves', min: 0, max: 1, step: .01, value: .5, format: pct, tip: 'Few broad waves at the bottom, many tight ones at the top.' },
        { k: 'gx_warp_speed', label: 'Speed', min: 0, max: 4, step: .01, value: 1, format: function (v) { return v ? v.toFixed(2) + '×' : 'still'; } },
        { k: 'gx_warp_dir', type: 'chips', label: 'Direction', value: 'both', options: [['sideways', 'Sideways'], ['updown', 'Up and down'], ['both', 'Both']] },
      ]),
    ] };
    if (Array.isArray(opt.tabs)) opt.tabs = opt.tabs.concat([tab]);
    opt.keep = (opt.keep || []).concat(KEYS);             // presets leave the glitch settings alone
    opt.bar = (Array.isArray(opt.bar) ? opt.bar : []).concat([{ id: 'gx', label: 'Glitch', key: MIX_KEY.toUpperCase(), noRecord: true,
      run: function () { press('bar', null, 'hand'); lift('bar', 'hand'); } }]);
    opt.events = (opt.events || []).concat([['gx-hit', 'A glitch hits']]);
    opt.reactions = (opt.reactions || []).concat([['gx-mix', 'Glitch (mix)', function () { var fx = pickMix(); if (fx) start(fx, 0, false, 'trigger'); }]],
      FX.map(function (f) { return ['gx-' + f[0], 'Glitch: ' + f[1], function () { start(f[0], 0, false, 'trigger'); }]; }));

    panel = create(opt); V = panel.values;
    if (!(R && R.rendering)) { var st = D.createElement('style'); st.textContent = CSS; D.head.appendChild(st); }
    var tick = panel.tick;
    panel.tick = function () { ticked = true; return tick.apply(panel, arguments); };
    return panel;
  }

  // run straight after the experiment's frame (the frame callback that ticks the panel), in the same task
  var ticked = false, rafPrev = W.requestAnimationFrame;
  W.requestAnimationFrame = function (cb) {
    return rafPrev.call(W, function (ts) {
      ticked = false;
      var r = cb(ts);
      if (ticked) { ticked = false; try { frame(); } catch (e) { console.error(e); } }
      return r;
    });
  };

  C.createPanel = createPanel; W.createPanel = createPanel;
  C.glitch = { play: function (fx) { start(fx || pickMix(), 0, false, 'trigger'); }, playing: function () { return Object.keys(hits); }, effects: FX.map(function (f) { return f[0]; }) };   // for tests
})();
