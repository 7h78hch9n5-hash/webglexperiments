'use strict';
/* Star Tunnel, the renderer. Order: the tunnel upside down for the floor (half size) -> walls, end, floor, trails, stars (smoothed edges) -> glow -> film. */
function makeStarRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!gl) return null;
  const full = gl.getExtension('EXT_color_buffer_float'); full || gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear');
  const phone = (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600) || /iPhone|iPad|Android/i.test(navigator.userAgent);
  const TEXS = new Set(['uPath', 'uMirror', 'uTex', 'uMore', 'uGlow']), SAMPLES = full ? Math.min(4, (gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) || [0])[0] || 0) : 0;
  function program(vs, fs, def) {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, def ? s.replace('#version 300 es', '#version 300 es\n#define ' + def) : s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = []; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i), name = a.name.replace('[0]', ''); u.push({ name, at: gl.getUniformLocation(p, a.name), n: a.type === gl.FLOAT ? 1 : a.type === gl.FLOAT_VEC2 ? 2 : a.type === gl.FLOAT_VEC3 ? 3 : a.type === gl.FLOAT_VEC4 ? 4 : a.type === gl.INT_VEC2 ? 'i2' : 't' }); }
    return { p, u };
  }
  const P = { wall: program(ST_WALL_V, ST_WALL_F), cap: program(ST_CAP_V, ST_CAP_F), floor: program(ST_FLOOR_V, ST_FLOOR_F), dots: program(ST_STAR_V, ST_STAR_F), trails: program(ST_STAR_V, ST_STAR_F, 'TRAIL'), down: program(ST_VS, ST_DOWN), up: program(ST_VS, ST_UP), film: program(ST_VS, ST_FILM) };
  const vao = gl.createVertexArray();
  const path = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, path); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 256, 3); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  const lin = (w, h) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return x; };
  const buf = (f, at, n) => { const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); n.s ? gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n.s, f, n.w, n.h) : gl.renderbufferStorage(gl.RENDERBUFFER, f, n.w, n.h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b); return b; };
  function target(w, h, depth, s) {
    const f = gl.createFramebuffer(), t = lin(w, h), x = { f, t, w, h, rb: [] }; gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); if (depth && !s) x.rb.push(buf(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, { w, h }));
    if (s) { x.m = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, x.m); x.rb.push(buf(gl.RGBA16F, gl.COLOR_ATTACHMENT0, { s, w, h }), buf(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, { s, w, h })); }
    return x;
  }
  const drop = (x) => { gl.deleteFramebuffer(x.f); if (x.m) gl.deleteFramebuffer(x.m); gl.deleteTexture(x.t); x.rb.forEach((b) => gl.deleteRenderbuffer(b)); };
  let W = 0, H = 0, T = [], A = null, M = null, G = [], U = [];
  function size(w, h) {
    if (w === W && h === H) return; T.forEach(drop); T = []; G = []; U = []; W = canvas.width = w; H = canvas.height = h;
    const keep = (x) => (T.push(x), x); A = keep(target(w, h, true, SAMPLES)); M = keep(target(Math.max(2, w >> 1), Math.max(2, h >> 1), true, 0));
    for (let i = 1, a = w, b = h; i <= 8; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); G.push(keep(target(a, b))); if (i < 8) U.push(keep(target(a, b))); if (Math.min(a, b) < 8) { U.length = G.length - 1; break; } }
  }
  const bind = (i, t) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); };
  function use(q, F, extra) { gl.useProgram(q.p); for (const { name, at, n } of q.u) { const v = extra && extra[name] !== undefined ? extra[name] : F[name]; if (v === undefined) continue; if (n === 't') gl.uniform1i(at, v); else if (n === 'i2') gl.uniform2iv(at, v); else if (n === 1 && typeof v === 'number') gl.uniform1f(at, v); else gl['uniform' + n + 'fv'](at, v); } }
  /** F: the uniforms of this frame, and F.dots / F.trails how many stars, F.path the way ahead. */
  function draw(F) {
    gl.bindVertexArray(vao); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.blendEquation(gl.FUNC_ADD); gl.clearColor(0, 0, 0, 1); gl.clearDepth(1); gl.depthFunc(gl.LEQUAL);
    for (let i = 0; i < 4; i++) bind(i, null); bind(0, path); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 3, gl.RGBA, gl.FLOAT, F.path); F.uPath = 0;
    const scene = (fb, w, h, mir) => {
      const X = { uMir: mir, uPxH: h, uRes: [w, h], uPic: [w, h], uMirror: 1 }; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const few = mir || phone, N = few ? [160, 110] : [320, 220]; if (mir) { X.uStar = [Math.max(F.uStar[0] * .5, .4), ...F.uStar.slice(1)]; X.uNet = [...F.uNet.slice(0, 3), F.uNet[3] * .6]; }
      use(P.wall, F, { ...X, uGridN: N }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (N[0] + 1), N[1]); use(P.cap, F, X); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!mir && F.uFloorOn) { use(P.floor, F, { ...X, uGridN: [40, 160] }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 82, 160); }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); const part = mir ? .6 : 1;
      if (F.trails) { use(P.trails, F, X); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 26, Math.round(F.trails * part)); } if (F.dots) { use(P.dots, F, X); gl.drawArrays(gl.POINTS, 0, Math.round(F.dots * part)); }
      gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    };
    if (F.uFloorOn) { scene(M.f, M.w, M.h, 1); bind(1, M.t); }
    scene(A.m || A.f, W, H, 0);
    if (A.m) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, A.m); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, A.f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
    const pass = (q, to, X) => { use(q, F, X); gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.viewport(0, 0, to ? to.w : W, to ? to.h : H); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    bind(1, null); let from = A; G.forEach((g, i) => { bind(2, from.t); pass(P.down, g, { uTex: 2, uPx: [1 / from.w, 1 / from.h], uFirst: i ? 0 : 1 }); from = g; });
    for (let i = G.length - 2; i >= 0; i--) { bind(2, from.t); bind(3, G[i].t); pass(P.up, U[i], { uTex: 2, uMore: 3, uPx: [1 / from.w, 1 / from.h], uMix: F.wide, uOwn: 1 - F.wide }); from = U[i]; }
    bind(2, A.t); bind(3, from.t); pass(P.film, null, { uTex: 2, uGlow: 3, uRes: [W, H] }); for (let i = 0; i < 4; i++) bind(i, null);
  }
  return { gl, size, draw, phone };
}
