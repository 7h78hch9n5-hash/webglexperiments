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
      P: { grid: GRID ? prog(FS_GRID, 'grid') : null, glitch: prog(FS_GLITCH, 'glitch'), lum: prog(FS_LUMB, 'lum'), flow: prog(FS_FLOW, 'flow'), mosh: prog(FS_MOSH, 'mosh'), mix: prog(FS_MIXT, 'mix'), copy: prog(FS_COPY, 'copy') } };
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
    if (GRon) src = gridPass(eng, src, eng.grd);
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
