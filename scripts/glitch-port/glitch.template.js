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
  if (!C || C.__glitch) return;
  C.__glitch = true;
  if (C.clean) return;
  const W = window, D = document, RND = C.render || null;
  const reduceMotion = !!(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ------------------------------------------------ from Spectrogram: helpers */
/*@@HELPERS@@*/

  /* ------------------------------------------------ from Spectrogram: the Effects switches (glitch ones) */
  const GFX = [
/*@@GFX@@*/
  ];
  const gfxKey = (id) => 'gx_fx_' + id;
/*@@GFXMASK@@*/
/*@@GFXSET@@*/
/*@@GFXGROUP@@*/

  /* ------------------------------------------------ shaders */
  const VS_TRI = '#version 300 es\nvoid main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }';
/*@@FS_GLITCH@@*/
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
/*@@FS_GRID@@*/
  // [gallery] Strips: the Grid's second style. Uneven vertical bands, a share of them nudged and smeared (a line of the
  // picture stretched across the band), see-through and soft-edged, plus a few loose blocks and fine streak lines.
  const FS_STRIPS = '#version 300 es\nprecision highp float;\nuniform sampler2D t0; uniform vec2 uRes;\n' +
    'uniform vec4 S0;   // strips across, width variety, seed, share affected\n' +
    'uniform vec4 S1;   // shift up/down, shift sideways (shares of the picture), stretch, direction (0 sideways, 1 up/down, 2 mixed)\n' +
    'uniform vec4 S2;   // opacity, soft edges, blocks, lines\n' +
    'uniform vec4 S3;   // clock, drift, mix, unfold\n' +
    'uniform float uBlur;\nout vec4 o;\n' + HB +
    'vec3 smp(vec2 uv, vec2 dir){ vec3 c=vec3(0.); for(int i=0;i<7;i++){ c+=texture(t0,clamp(uv+dir*(float(i)/6.-0.5),0.,1.)).rgb; } return c/7.; }\n' +
    // one piece (a strip or a block): its own shift, smear and opacity
    'vec4 piece(vec2 px, vec2 id, vec2 lo, vec2 hi){\n' +
    '  float h1=hb(id+S0.z), h2=hb(id*1.7+S0.z+3.1), h3=hb(id*2.3+S0.z+7.7), h4=hb(id*3.1+S0.z+11.3);\n' +
    '  float u=S3.w;\n' +
    '  vec2 sz=hi-lo, f=(px-lo)/sz;\n' +
    '  vec2 d=vec2((h2-0.5)*2.*S1.y, (h1-0.5)*2.*S1.x)*u;\n' +
    '  d+=vec2(0.3*S1.y, S1.x)*S3.y*u*sin(S3.x*(0.4+h3)+h4*6.283);\n' +
    '  vec2 uv=px+d;\n' +
    '  bool side=S1.w<0.5||(S1.w>1.5&&h3<0.6);\n' +
    '  float st=S1.z*u*(0.6+0.4*h4);\n' +
    '  vec2 a=lo+sz*vec2(h3,h4)+d;                        // the line that is stretched across the piece\n' +
    '  if(side) uv.x=mix(uv.x,a.x,st); else uv.y=mix(uv.y,a.y,st);\n' +
    '  vec2 bl=(side?vec2(sz.x,0.):vec2(0.,sz.y))*uBlur*u*0.6;\n' +
    '  vec3 c=smp(uv,bl);\n' +
    '  vec2 e=min(f,1.-f)*sz*uRes;                         // distance to the edge, in pixels\n' +
    '  float soft=S2.y*min(sz.x*uRes.x,sz.y*uRes.y)*0.5+0.5;\n' +
    '  float al=S2.x*mix(0.55,1.,h2)*smoothstep(0.,soft,min(e.x,e.y));\n' +
    '  return vec4(c,al);\n' +
    '}\n' +
    'void main(){\n' +
    '  vec2 px=gl_FragCoord.xy/uRes; vec3 orig=texture(t0,px).rgb; vec3 col=orig;\n' +
    '  float n=max(S0.x,1.), j=S0.y*0.45, x=px.x*n, i0=floor(x);\n' +
    '  float e0=i0+(hb(vec2(i0,1.)+S0.z)-0.5)*j*(i0>0.?1.:0.), e1=i0+1.+(hb(vec2(i0+1.,1.)+S0.z)-0.5)*j*(i0+1.<n?1.:0.);\n' +
    '  float bi=i0, lo=e0, hi=e1;\n' +
    '  if(x<e0){ bi=i0-1.; hi=e0; lo=i0-1.+(hb(vec2(i0-1.,1.)+S0.z)-0.5)*j*(i0-1.>0.?1.:0.); }\n' +
    '  else if(x>e1){ bi=i0+1.; lo=e1; hi=i0+2.+(hb(vec2(i0+2.,1.)+S0.z)-0.5)*j*(i0+2.<n?1.:0.); }\n' +
    '  float k=1.; if(hb(vec2(bi,2.)+S0.z)<S0.y*0.6) k=2.+floor(hb(vec2(bi,3.)+S0.z)*4.);   // some bands split into slivers\n' +
    '  float sub=floor((x-lo)/(hi-lo)*k); float l2=lo+(hi-lo)*sub/k, h2=lo+(hi-lo)*(sub+1.)/k;\n' +
    '  vec2 id=vec2(bi,sub);\n' +
    '  if(hb(id*0.71+S0.z+5.)<S0.w){ vec4 p=piece(px,id,vec2(l2/n,0.),vec2(h2/n,1.)); col=mix(col,p.rgb,p.a); }\n' +
    '  for(int b=0;b<8;b++){ if(float(b)>=S2.z) break;      // loose blocks on top\n' +
    '    vec2 q=vec2(float(b)*7.31,9.2)+S0.z; vec2 c=vec2(hb(q),hb(q+1.3)), sz=vec2(0.08+0.32*hb(q+2.1),0.06+0.3*hb(q+3.7));\n' +
    '    vec2 lo2=c-sz*0.5, hi2=c+sz*0.5;\n' +
    '    if(all(greaterThan(px,lo2))&&all(lessThan(px,hi2))){ vec4 p=piece(px,vec2(40.+float(b),7.),lo2,hi2); col=mix(col,p.rgb,p.a); }\n' +
    '  }\n' +
    '  float ln=hb(vec2(floor(gl_FragCoord.y),S0.z))-0.5;   // fine streak lines, row by row\n' +
    '  col*=1.+ln*S2.w*0.35*S3.w;\n' +
    '  o=vec4(mix(orig,col,S3.z),1.);\n' +
    '}';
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
/*@@ENGINE@@*/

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
    if (GRID) { GS.kAge = 0; gridKick(); }
  }

  /* ------------------------------------------------ from Spectrogram: the grid repeater */
  let GRID = false;
  const GS = { kAge: 99 };                                         // the grid's clocks, and the age of the last kick
/*@@GRIDLOGIC@@*/
  function gridClocks(dt) {                                       // as Spectrogram's, on a steady clock
    GS.kAge += dt;
    const eL = GS.kAge < 0.03 ? GS.kAge / 0.03 : Math.exp(-(GS.kAge - 0.03) / 0.35);   // the kick surge
    GS.grT = (GS.grT || 0) + dt * P.gx_grspeed * (1 + P.gx_grkick * eL) * 3;
    GS.grWT = (GS.grWT || 0) + dt * P.gx_grwspeed * (P.gx_grwkick > 0 ? 1 + P.gx_grwkick * eL : 1);
    const sck = dt * P.gx_grscspeed * (1 + P.gx_grsckick * eL);
    if (P.gx_grscroll === 'rows' || P.gx_grscroll === 'both') GS.grSR = (GS.grSR || 0) + sck;
    if (P.gx_grscroll === 'cols' || P.gx_grscroll === 'both') GS.grSC = (GS.grSC || 0) + sck * 0.7;
    GS.grBT = (GS.grBT || 0) + dt * P.gx_grbrate;
    GS.grSW = (GS.grSW || 0) + dt * P.gx_grswspeed * (1 + P.gx_grswkick * eL);
  }
/*@@GRIDPASS@@*/
  function stripsPass(eg, src, out) {                             // [gallery] the Strips style, with the grid's Shows / In and out / Mix
    const gl = eg.gl, w = eg.w, h = eg.h, p = eg.P.strips;
    const env = P.gx_grwhen === 'always' ? 1 : GR.env, tr = P.gx_grtrans;
    const e = tr === 'cut' ? (env > 0.5 ? 1 : 0) : env * env * (3 - 2 * env);
    const u = tr === 'fade' || tr === 'cut' ? 1 : e;
    const mixA = P.gx_gramt * (tr === 'fade' || tr === 'cut' ? e : 1);
    gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb); gl.viewport(0, 0, w, h); gl.bindVertexArray(eg.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(p.u.t0, 0);
    gl.uniform2f(p.u.uRes, w, h);
    gl.uniform4f(p.u.S0, Math.round(P.gx_gsn), P.gx_gsvar, GR.seed, P.gx_gsshare);
    gl.uniform4f(p.u.S1, P.gx_gsdy, P.gx_gsdx, P.gx_gsstretch, { side: 0, up: 1, mixed: 2 }[P.gx_gsdir] || 0);
    gl.uniform4f(p.u.S2, P.gx_gsalpha, P.gx_gssoft, Math.round(P.gx_gsblocks), P.gx_gslines);
    gl.uniform4f(p.u.S3, GS.grT || 0, P.gx_gsdrift, mixA, u);
    gl.uniform1f(p.u.uBlur, P.gx_gsblur);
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
      P: { grid: GRID ? prog(FS_GRID, 'grid') : null, strips: GRID ? prog(FS_STRIPS, 'strips') : null, glitch: prog(FS_GLITCH, 'glitch'), lum: prog(FS_LUMB, 'lum'), flow: prog(FS_FLOW, 'flow'), mosh: prog(FS_MOSH, 'mosh'), mix: prog(FS_MIXT, 'mix'), copy: prog(FS_COPY, 'copy') } };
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
    ['cur', 'prev', 'mA', 'mB', 'disp', 'hold', 'grd', 'lc', 'lp', 'fl'].forEach((k) => { if (e[k]) { gl.deleteFramebuffer(e[k].fb); gl.deleteTexture(e[k]); } });
    const bw = Math.ceil(w / B), bh = Math.ceil(h / B);
    e.cur = tex(gl, w, h); e.prev = tex(gl, w, h); e.mA = tex(gl, w, h, true); e.mB = tex(gl, w, h, true); e.disp = tex(gl, w, h); e.hold = tex(gl, w, h); e.grd = GRID ? tex(gl, w, h) : null;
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
    let GRon = false;
    if (GRID) { const dt = paused ? 0 : rawDt; gridClocks(dt); gridTick(dt, beats); GRon = P.gx_gron === 'on' && (P.gx_grwhen === 'always' || GR.env > 0.002); }
    if (!GQ && !DM.active && !GRon) { if (eng) { if (eng.cv.style.visibility !== 'hidden') eng.cv.style.visibility = 'hidden'; eng.prevLive = false; } return; }
    if (!eng) { if (failed) return; try { eng = engine(); } catch (e) { console.error(e); failed = true; } if (!eng) return; }
    eng.src = src0;
    const gl = eng.gl, B = +P.gx_dmblock || 16;
    if (eng.w !== src0.width || eng.h !== src0.height || eng.B !== B) alloc(eng, src0.width, src0.height, B);
    const w = eng.w, h = eng.h;
    gl.bindTexture(gl.TEXTURE_2D, eng.cur);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src0);
    let src = dmPass(paused ? 0 : rawDt);
    if (GRon) src = P.gx_grstyle === 'strips' ? stripsPass(eng, src, eng.grd) : gridPass(eng, src, eng.grd);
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
/*@@DMGROUP@@*/
/*@@TAB@@*/
/*@@GRIDTAB@@*/
  // [gallery] the Strips style: a Style choice under the switch, its own group, and the Cells-only groups hidden while it is on
  {
    const S = { gx_grstyle: 'strips' }, Cc = { gx_grstyle: 'cells' };
    const rows0 = GRID_TAB.groups[0].rows, at = rows0.findIndex((r) => r.k === 'gx_gron') + 1;
    rows0.splice(at, 0, ch('gx_grstyle', 'Style', 'cells', [['cells', 'Cells'], ['strips', 'Strips']], 'Cells: the picture cut into a grid, each cell shifted, squeezed or turned (Spectrogram\'s grid). Strips: uneven vertical bands, some nudged and smeared into streaks, see-through and soft at the edges.'));
    ['gx_grcols', 'gx_grrowsmode', 'gx_grcellar', 'gx_grrows', 'gx_grstagger', 'gx_grgap'].forEach((k) => { const r = rows0.find((x) => x.k === k); if (r) r.when = Object.assign({}, r.when, Cc); });
    GRID_TAB.groups.forEach((g, i) => { if (i > 0) g.rows.forEach((r) => { if (r.type !== 'note' || r.when) r.when = Object.assign({}, r.when, Cc); else r.when = Cc; }); });
    const pc = (v) => Math.round(v * 100) + '%';
    GRID_TAB.groups.splice(1, 0, { name: 'Strips', rows: [
      { type: 'note', text: 'Uneven vertical bands over the picture. A share of them are nudged and smeared: one line of the picture stretched across the band, so it turns to streaks. Reshuffle (or Each time: A new layout) deals new bands.', when: S },
      sl('gx_gsn', 'Strips across', 2, 40, 1, 9, (v) => Math.round(v) + '', 'About how many bands across the picture, before the thin slivers.', { when: S }),
      sl('gx_gsvar', 'Width variety', 0, 1, 0.01, 0.7, offOr(pc), 'Off: even bands. Up: uneven widths, and some bands split into thin slivers.', { when: S }),
      sl('gx_gsshare', 'Share affected', 0, 1, 0.01, 0.6, pc, 'How many of the bands are touched. The rest show the picture as it is.', { when: S }),
      sl('gx_gsdy', 'Shift up / down', 0, 0.2, 0.001, 0.03, (v) => (v * 100).toFixed(1) + '%', 'How far each band slides up or down, as a share of the picture. Small amounts double the picture slightly out of step.', { when: S }),
      sl('gx_gsdx', 'Shift sideways', 0, 0.2, 0.001, 0.01, (v) => (v * 100).toFixed(1) + '%', '', { when: S }),
      sl('gx_gsstretch', 'Stretch', 0, 1, 0.01, 0.85, offOr(pc), 'How far one line of the picture is pulled across the band. Full: pure streaks.', { when: S }),
      ch('gx_gsdir', 'Stretch way', 'side', [['side', 'Sideways'], ['up', 'Up and down'], ['mixed', 'Mixed']], 'Sideways: horizontal streaks. Up and down: vertical streaks. Mixed: some of each.'),
      sl('gx_gsblur', 'Blur', 0, 1, 0.01, 0.3, offOr(pc), 'Softens each smeared band along its streaks.', { when: S }),
      sl('gx_gsalpha', 'Opacity', 0, 1, 0.01, 0.75, pc, 'How solid the bands are over the picture. Each band varies a little below this.', { when: S }),
      sl('gx_gssoft', 'Soft edges', 0, 1, 0.01, 0.25, offOr(pc), 'Fades each band in from its edges instead of a hard cut.', { when: S }),
      sl('gx_gsblocks', 'Blocks', 0, 8, 1, 3, (v) => (Math.round(v) ? Math.round(v) + '' : 'None'), 'Loose rectangles of different sizes laid on top, treated the same way.', { when: S, lfo: false }),
      sl('gx_gslines', 'Lines', 0, 1, 0.01, 0.3, offOr(pc), 'Fine streak lines across the whole effect, row by row.', { when: S }),
      sl('gx_gsdrift', 'Drift', 0, 1, 0.01, 0.1, offOr(pc), 'The bands slowly slide around their place, at the Motion speed.', { when: S }),
    ] });
    const gd = GRID_TAB.groups.find((g) => g.name === 'Strips'); gd.rows.find((r) => r.k === 'gx_gsdir').when = S;
    const mo = GRID_TAB.groups.find((g) => g.name === 'Motion');
    if (mo) mo.rows.forEach((r) => { if (r.k === 'gx_grspeed') r.when = {}; });   // Drift runs on it, so Speed shows in both styles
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
    if (Array.isArray(opt.tabs)) opt.tabs = opt.tabs.concat(GRID ? [GRID_TAB, GLITCH_TAB] : [GLITCH_TAB]);
    const KEYS = ['gx_tap'];
    (GRID ? [GRID_TAB, GLITCH_TAB] : [GLITCH_TAB]).forEach((tb) => tb.groups.forEach((g) => g.rows.forEach((r) => { if (r.k) KEYS.push(r.k); if (r.colors) r.colors.forEach((c) => KEYS.push(c.k)); })));
    opt.keep = (opt.keep || []).concat(KEYS);             // presets leave the glitch settings alone
    opt.bar = (Array.isArray(opt.bar) ? opt.bar : []).concat([{ id: 'gx', label: 'Glitch', group: 'Pads', key: MIX_KEY.toUpperCase(), noRecord: true,
      run: () => { press('bar', 'cut', 'hand'); lift('bar', 'hand'); } }]);
    if (GRID) {
      const gk = used.b ? '' : 'B';
      opt.bar = opt.bar.concat([{ id: 'gx-grid', label: 'Grid', group: 'Grid', key: gk || undefined, on: () => P.gx_gron === 'on',
        run: () => (P.gx_gron === 'on' ? panel.set('gx_gron', 'off') : (panel.set('gx_gron', 'on'), gridIn())) }]);
      if (gk) opt.shortcuts = Object.assign({}, opt.shortcuts, { b: { label: 'Grid on / off', run: () => (P.gx_gron === 'on' ? panel.set('gx_gron', 'off') : (panel.set('gx_gron', 'on'), gridIn())) } });
    }
    opt.events = (opt.events || []).concat([['gx-hit', 'A glitch cut']]);
    opt.reactions = (opt.reactions || []).concat([
      ['gx-cut', 'Glitch cut', () => { G.feat = 'cut'; G.until = Math.max(G.until, G.now() + Math.max(0.05, +P.gx_tap || 0.5) * 1000); Glitch.fire(); }],
      ['gx-kick', 'Glitch kick', () => glitchKick()],
      ['gx-mosh', 'Datamosh', () => dmTrigger(true)],
    ].concat(GRID ? [['gx-gridin', 'Grid in', () => gridIn()], ['gx-gridshuffle', 'Grid reshuffle', () => gridReshuffle()]] : []));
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
