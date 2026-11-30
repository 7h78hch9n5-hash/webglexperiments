/* ======================================================================== glitch.js
   TEST VERSION of the shared glitch layer: datamosh only, ported from Confluence Spectrogram.
   Off unless the page's address has ?mosh (e.g. experiments/gradient/?mosh). Appended to
   kit/confluence.js by `npm run kit`, after render.js. Edit this file, not kit/confluence.js.

   How it works: a WebGL2 canvas sits over the experiment's own. Each frame, right after the
   experiment has drawn, the finished picture is copied in. While a mosh runs, the picture is cut
   into blocks, each block's motion since the last frame is found by matching, and the stale
   picture is pushed along that motion with a little of the real change bled in (as a video codec
   does when its keyframe is dropped). The layer shows on screen and is part of renders.
   ======================================================================================= */
(function () {
  'use strict';
  var C = window.Confluence;
  if (!C || C.__glitch) return;
  var ON = /[?&]mosh\b/.test(location.search) || /[?&]mosh=1\b/.test(location.search);
  if (!ON || C.clean) { C.__glitch = true; return; }
  var W = window, D = document;

  var VS = '#version 300 es\nvoid main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }';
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
    '  o=vec4((bd+4.)/8.,0.,1.); }';                     // stored as 0..1 (the original keeps signed floats)
  var FS_MOSH = '#version 300 es\nprecision highp float;\nuniform sampler2D uCur, uPrev, uMosh, uFlow; uniform vec2 uRes;\n' +
    'uniform vec4 uP; uniform vec4 uQ; out vec4 o;\n' +
    'float hb(vec2 p){ vec3 p3=fract(vec3(p.x,p.y,p.x)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }\n' +
    'vec2 F(ivec2 q){ ivec2 fs=textureSize(uFlow,0); return texelFetch(uFlow,clamp(q,ivec2(0),fs-1),0).xy*8.-4.; }\n' +
    'void main(){ vec2 px=gl_FragCoord.xy, blk=floor(px/uP.w); vec2 d=vec2(0.); float ws=0.;\n' +
    '  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ float w=(i==0&&j==0)?3.:1.; d+=F(ivec2(blk)+ivec2(i,j))*w; ws+=w; }\n' +
    '  d=floor(d/ws+0.5)*uP.w;\n' +
    '  if(hb(blk+uQ.z)<uQ.y) d=vec2(0.);\n' +
    '  vec3 m=texture(uMosh,(px+d*uP.x)/uRes).rgb; vec3 cur=texture(uCur,px/uRes).rgb;\n' +
    '  m+=(cur-texture(uPrev,(px+d)/uRes).rgb)*uP.y;\n' +
    '  if(hb(blk*1.37+uQ.x)<uP.z) m=cur;\n' +
    '  o=vec4(clamp(m,0.,1.),1.); }';
  var FS_MIX = '#version 300 es\nprecision highp float;\nuniform sampler2D uA, uB; uniform vec2 uRes; uniform float uK; out vec4 o;\n' +
    'void main(){ vec2 uv=gl_FragCoord.xy/uRes; o=vec4(mix(texture(uA,uv).rgb,texture(uB,uv).rgb,uK),1.); }';

  var panel = null, V = null, eng = null, hit = null, holding = false;

  function findCanvas() {
    var best = null, area = 0;
    D.querySelectorAll('canvas').forEach(function (c) {
      if (c.closest('.ctl-panel, .ctl-bar, .ctl-fab, .cfx-ui') || c.__mosh) return;
      var a = (c.width || 0) * (c.height || 0); if (a > area) { area = a; best = c; }
    });
    return best;
  }

  function engine() {
    var src = findCanvas(); if (!src) return null;
    var cv = D.createElement('canvas'); cv.__mosh = true; cv.setAttribute('aria-hidden', 'true');
    var z = parseInt(getComputedStyle(src).zIndex, 10);
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;visibility:hidden;z-index:' + ((isNaN(z) ? 0 : z) + 1);
    src.after(cv);
    var gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, premultipliedAlpha: false });
    if (!gl) { cv.remove(); return null; }
    var prog = function (fs) {
      var p = gl.createProgram();
      [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) {
        var sh = gl.createShader(s[0]); gl.shaderSource(sh, s[1]); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('mosh shader: ' + gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
      });
      gl.linkProgram(p); p.u = {};
      var n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (var i = 0; i < n; i++) { var name = gl.getActiveUniform(p, i).name; p.u[name] = gl.getUniformLocation(p, name); }
      return p;
    };
    var e = { gl: gl, cv: cv, src: src, w: 0, h: 0, P: { lum: prog(FS_LUMB), flow: prog(FS_FLOW), mosh: prog(FS_MOSH), mix: prog(FS_MIX) }, vao: gl.createVertexArray() };
    return e;
  }
  function tex(gl, w, h) {
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); });
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); });
    t.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    t.w = w; t.h = h; return t;
  }
  function alloc(e, w, h, B) {
    var gl = e.gl;
    ['cur', 'prev', 'mA', 'mB', 'lc', 'lp', 'fl'].forEach(function (k) { if (e[k]) { gl.deleteFramebuffer(e[k].fb); gl.deleteTexture(e[k]); } });
    var bw = Math.ceil(w / B), bh = Math.ceil(h / B);
    e.cur = tex(gl, w, h); e.prev = tex(gl, w, h); e.mA = tex(gl, w, h); e.mB = tex(gl, w, h);
    e.lc = tex(gl, bw, bh); e.lp = tex(gl, bw, bh); e.fl = tex(gl, bw, bh);
    [e.lc, e.lp, e.fl].forEach(function (t) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); });
    e.w = w; e.h = h; e.B = B; e.cv.width = w; e.cv.height = h;
  }
  function pass(e, p, target, w, h, set) {
    var gl = e.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
    gl.viewport(0, 0, w, h); gl.useProgram(p); gl.bindVertexArray(e.vao);
    var unit = 0;
    set(function (name, t) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(p.u[name], unit); unit++; }, p.u, gl);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // one frame of the layer, right after the experiment has drawn its own
  var fresh = true;
  var nFrames = 0, lastK = 0;
  function frame() {
    nFrames++;
    var now = performance.now();
    var k = 0;
    if (hit) {
      var len = Math.max(0.2, +V.mshlen || 2.5) * 1000, t = now - hit.t0;
      if (holding) hit.t0 = Math.max(hit.t0, now - len * (1 - (+V.mshfade || 0)) + 1);   // held: stays at full strength
      var fadeLen = len * Math.max(0, Math.min(1, +V.mshfade || 0)), fadeAt = len - fadeLen;
      k = t < fadeAt ? 1 : t < len ? 1 - (t - fadeAt) / Math.max(fadeLen, 1) : 0;
      if (t >= len && !holding) { hit = null; k = 0; }
    }
    k *= +V.mshamt; lastK = k;
    if (!eng) return;
    if (k <= 0) { if (eng.cv.style.visibility !== 'hidden') eng.cv.style.visibility = 'hidden'; fresh = true; return; }
    var src = eng.src.isConnected ? eng.src : (eng.src = findCanvas());
    if (!src || !src.width) return;
    var gl = eng.gl, B = +V.mshblock || 16;
    if (eng.w !== src.width || eng.h !== src.height || eng.B !== B) { alloc(eng, src.width, src.height, B); fresh = true; }
    var w = eng.w, h = eng.h, bw = eng.lc.w, bh = eng.lc.h;
    // the experiment's finished picture
    gl.bindTexture(gl.TEXTURE_2D, eng.cur);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
    if (fresh) {                                           // a new mosh starts from the picture as it is
      pass(eng, eng.P.mix, eng.mA, w, h, function (T, u) { T('uA', eng.cur); T('uB', eng.cur); gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uK, 0); });
      pass(eng, eng.P.mix, eng.prev, w, h, function (T, u) { T('uA', eng.cur); T('uB', eng.cur); gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uK, 0); });
      pass(eng, eng.P.lum, eng.lp, bw, bh, function (T, u) { T('uSrc', eng.cur); gl.uniform2f(u.uSrcRes, w, h); gl.uniform1f(u.uB, B); });
      fresh = false; hit && (hit.seed = Math.random() * 100);
    }
    pass(eng, eng.P.lum, eng.lc, bw, bh, function (T, u) { T('uSrc', eng.cur); gl.uniform2f(u.uSrcRes, w, h); gl.uniform1f(u.uB, B); });
    pass(eng, eng.P.flow, eng.fl, bw, bh, function (T) { T('uCurL', eng.lc); T('uPrevL', eng.lp); });
    pass(eng, eng.P.mosh, eng.mB, w, h, function (T, u) {
      T('uCur', eng.cur); T('uPrev', eng.prev); T('uMosh', eng.mA); T('uFlow', eng.fl);
      gl.uniform2f(u.uRes, w, h);
      gl.uniform4f(u.uP, +V.mshpush, +V.mshbleed, +V.mshrefresh * 0.1, B);
      gl.uniform4f(u.uQ, Math.random() * 100, +V.mshstick, hit ? hit.seed || 0 : 0, 0);
    });
    pass(eng, eng.P.mix, null, w, h, function (T, u) { T('uA', eng.cur); T('uB', eng.mB); gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uK, k); });
    var sw;
    sw = eng.prev; eng.prev = eng.cur; eng.cur = sw;
    sw = eng.lp; eng.lp = eng.lc; eng.lc = sw;
    sw = eng.mA; eng.mA = eng.mB; eng.mB = sw;
    eng.cv.style.visibility = 'visible';
  }

  function mosh() {
    if (!eng) { try { eng = engine(); } catch (e) { console.error(e); } }
    if (!eng) return;
    if (!hit) fresh = true;
    hit = { t0: performance.now(), seed: hit ? hit.seed : 0 };
  }

  // Run straight after the experiment's frame: every frame callback that ticks the panel is the experiment's
  // frame, and the layer takes the picture it has just drawn (in the same task, before it is shown).
  var ticked = false, rafPrev = W.requestAnimationFrame;
  W.requestAnimationFrame = function (cb) {
    return rafPrev.call(W, function (ts) {
      ticked = false;
      var r = cb(ts);
      if (ticked) { ticked = false; try { frame(); } catch (e) { console.error(e); } }
      return r;
    });
  };

  var create = C.createPanel;
  function createPanel(opt) {
    opt = Object.assign({}, opt);
    var pct = function (v) { return v ? Math.round(v * 100) + '%' : 'off'; };
    if (Array.isArray(opt.tabs)) opt.tabs = opt.tabs.concat([{ id: 'glitch', name: 'Glitch (test)', groups: [
      { name: 'Datamosh', open: true, rows: [
        { type: 'note', text: 'Test version. Datamosh on the bar fires one; hold M to keep it going.' },
        { k: 'mshamt', label: 'Amount', min: 0, max: 1, step: .01, value: 1, format: pct },
        { k: 'mshlen', label: 'Length', min: .2, max: 10, step: .05, value: 2.5, format: function (v) { return v.toFixed(1) + ' s'; }, lfo: false, tip: 'How long a mosh lasts before the clean picture comes back.' },
        { k: 'mshfade', label: 'Fade back', min: 0, max: 1, step: .01, value: .3, format: pct, tip: 'The share of the length spent fading back to the clean picture.' },
        { k: 'mshpush', label: 'Push', min: 0, max: 4, step: .01, value: 1.5, format: function (v) { return v.toFixed(2) + '×'; }, tip: 'How hard the stale picture is dragged by the motion. Above 1 it overshoots and smears.' },
        { k: 'mshbleed', label: 'Bleed', min: 0, max: 1, step: .01, value: .12, format: pct, tip: 'How much of the real change shows through the stale picture.' },
        { k: 'mshrefresh', label: 'Block refresh', min: 0, max: 1, step: .01, value: .05, format: pct, tip: 'How often a block snaps back to the clean picture.' },
        { k: 'mshstick', label: 'Stuck blocks', min: 0, max: 1, step: .01, value: .15, format: pct, tip: 'Blocks that never move for the whole mosh.' },
        { k: 'mshblock', type: 'chips', label: 'Block size', value: 16, options: [[8, '8 px'], [16, '16 px'], [32, '32 px']] },
      ] },
    ] }]);
    if (Array.isArray(opt.bar)) {
      var at = opt.bar.findIndex(function (it) { return it && it.id === 'cfx-rec'; });
      var item = { id: 'mosh', label: 'Datamosh', run: mosh, key: 'M (hold)' };
      opt.bar = opt.bar.slice(); opt.bar.splice(at === -1 ? opt.bar.length : at, 0, item);
    } else opt.bar = [{ id: 'mosh', label: 'Datamosh', run: mosh, key: 'M (hold)' }];
    panel = create(opt); V = panel.values;
    var tick = panel.tick;
    panel.tick = function () { ticked = true; return tick.apply(panel, arguments); };
    return panel;
  }
  W.addEventListener('keydown', function (e) {
    if ((e.key === 'm' || e.key === 'M') && !e.metaKey && !e.ctrlKey && !(e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName))) {
      if (!holding && !e.repeat) { holding = true; mosh(); }
    }
  });
  W.addEventListener('keyup', function (e) { if (e.key === 'm' || e.key === 'M') holding = false; });

  C.createPanel = createPanel; W.createPanel = createPanel; C.__glitch = true;
  C.mosh = { fire: mosh, state: function () { return { layer: !!eng, running: !!hit, frames: nFrames, strength: lastK, size: eng ? eng.w + 'x' + eng.h : '' }; } };   // for tests
})();
