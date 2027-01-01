'use strict';
/* Star Tunnel, the renderer. Order: the tunnel upside down for the floor (half size) -> clouds, floor, walls, far sky, trails, stars (smoothed edges) -> glow -> film. */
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
  const P = { wall: program(ST_WALL_V, ST_WALL_F), near: program(ST_WALL_V, ST_NEAR_F), cloud: program(ST_CLOUD_V, ST_CLOUD_F), lay: program(ST_VS, ST_LAY_F), sky: program(ST_STAR_V, ST_STAR_F, 'SKY'), floor: program(ST_FLOOR_V, ST_FLOOR_F), dots: program(ST_STAR_V, ST_STAR_F), lamps: program(ST_LAMP_V, ST_LAMP_F), trails: program(ST_STAR_V, ST_STAR_F, 'TRAIL'), line: program(ST_WEB_V.replace(/BITS/g, '20.0'), ST_STAR_F, 'LINE\n#define TRAIL'), ends: program(ST_WEB_V, ST_STAR_F, 'END'), knots: program(ST_WEB_V, ST_STAR_F), down: program(ST_VS, ST_DOWN), up: program(ST_VS, ST_UP), film: program(ST_VS, ST_FILM) };
  const vao = gl.createVertexArray();
  // the network's links and stars, as web.js hands them over (F.web; `no` goes up when they change)
  const web = { no: -1, links: 0, knots: 0, b: [gl.createBuffer(), gl.createBuffer()], v: [] }; for (const [b, n, div] of [[0, 2, 1], [1, 1, 0]]) { const v = gl.createVertexArray(); web.v.push(v); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, web.b[b]); for (let i = 0; i < n; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, n * 16, i * 16); gl.vertexAttribDivisor(i, div); } }
  { const v = gl.createVertexArray(); web.v.push(v); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, web.b[0]); for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); } } gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
  function takeWeb(w) { if (!w || w.no === web.no) return; web.no = w.no; web.links = w.links.length / 8; web.knots = w.knots.length / 4; [w.links, w.knots].forEach((d, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, web.b[i]); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); }); gl.bindBuffer(gl.ARRAY_BUFFER, null); }
  const path = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, path); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 256, 3); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  // the clouds' noise: 64 x 64 x 64 that repeat. r: soft lumps, g: torn threads
  const noise = gl.createTexture(); { const N = 64, d = new Uint8Array(N * N * N * 2), dice = new Float32Array(32768); let q = 7; for (let i = 0; i < 32768; i++) { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; dice[i] = ((q ^ (q >>> 15)) & 65535) / 65535; }
    const at = (x, y, z, m, o) => dice[((x % m) + (y % m) * 37 + (z % m) * 1367 + o * 7919) & 32767], ease = (t) => t * t * t * (t * (t * 6 - 15) + 10), mix = (a, b, t) => a + (b - a) * t;
    const v = (x, y, z, m, o) => { const k = m / N, X = x * k, Y = y * k, Z = z * k, i = X | 0, j = Y | 0, l = Z | 0, a = ease(X - i), b = ease(Y - j), c = ease(Z - l), e = (p, r) => mix(at(i, p, r, m, o), at(i + 1, p, r, m, o), a); return mix(mix(e(j, l), e(j + 1, l), b), mix(e(j, l + 1), e(j + 1, l + 1), b), c); };
    for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const s = v(x, y, z, 4, 1) * .5 + v(x, y, z, 8, 2) * .28 + v(x, y, z, 16, 3) * .15 + v(x, y, z, 32, 4) * .07; let t = 0, w = .5; for (const m of [4, 8, 16, 32]) { t += w * (1 - Math.abs(2 * v(x, y, z, m, m + 5) - 1)); w *= .55; } d[i++] = Math.max(0, Math.min(255, (s - .5) * 1.5 * 255 + 127.5)); d[i++] = Math.max(0, Math.min(255, (t - .62) * 1.7 * 255 + 127.5)); }
    gl.bindTexture(gl.TEXTURE_3D, noise); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, N, N, N, 0, gl.RG, gl.UNSIGNED_BYTE, d); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.bindTexture(gl.TEXTURE_3D, null); }
  const lin = (w, h) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return x; };
  const buf = (f, at, n) => { const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); n.s ? gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n.s, f, n.w, n.h) : gl.renderbufferStorage(gl.RENDERBUFFER, f, n.w, n.h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b); return b; };
  function target(w, h, depth, s) {
    const f = gl.createFramebuffer(), t = lin(w, h), x = { f, t, w, h, rb: [] }; gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); if (depth && !s) x.rb.push(buf(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, { w, h }));
    if (s) { x.m = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, x.m); x.rb.push(buf(gl.RGBA16F, gl.COLOR_ATTACHMENT0, { s, w, h }), buf(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, { s, w, h })); }
    return x;
  }
  const withVeil = (x) => { x.v = lin(x.w, x.h); gl.bindFramebuffer(gl.FRAMEBUFFER, x.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, x.v, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); return x; };
  const drop = (x) => { if (x.v) gl.deleteTexture(x.v); gl.deleteFramebuffer(x.f); if (x.m) gl.deleteFramebuffer(x.m); gl.deleteTexture(x.t); x.rb.forEach((b) => gl.deleteRenderbuffer(b)); };
  let W = 0, H = 0, T = [], A = null, M = null, C = null, CM = null, N1 = null, N2 = null, G = [], U = [];
  function size(w, h) {
    if (w === W && h === H) return; T.forEach(drop); T = []; G = []; U = []; W = canvas.width = w; H = canvas.height = h;
    const keep = (x) => (T.push(x), x); A = keep(target(w, h, true, SAMPLES)); M = keep(target(Math.max(2, w >> 1), Math.max(2, h >> 1), true, 0)); { const q = phone ? 3 : 2; C = keep(withVeil(target(Math.ceil(w / q), Math.ceil(h / q)))); CM = keep(withVeil(target(Math.ceil(w / q / 2), Math.ceil(h / q / 2)))); N1 = keep(target(Math.ceil(w / 4), Math.ceil(h / 4), true)); N2 = keep(target(Math.ceil(w / 8), Math.ceil(h / 8), true)); }
    for (let i = 1, a = w, b = h; i <= 8; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); G.push(keep(target(a, b))); if (i < 8) U.push(keep(target(a, b))); if (Math.min(a, b) < 8) { U.length = G.length - 1; break; } }
  }
  const bind = (i, t) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); };
  function use(q, F, extra) { gl.useProgram(q.p); for (const { name, at, n } of q.u) { const v = extra && extra[name] !== undefined ? extra[name] : F[name]; if (v === undefined) continue; if (n === 't') gl.uniform1i(at, v); else if (n === 'i2') gl.uniform2iv(at, v); else if (n === 1 && typeof v === 'number') gl.uniform1f(at, v); else gl['uniform' + n + 'fv'](at, v); } }
  /** F: the uniforms of this frame, and F.dots / F.trails how many stars, F.path the way ahead. */
  function draw(F) {
    takeWeb(F.web); gl.bindVertexArray(vao); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.blendEquation(gl.FUNC_ADD); gl.clearColor(0, 0, 0, 1); gl.clearDepth(1); gl.depthFunc(gl.LEQUAL);
    for (let i = 0; i < 6; i++) bind(i, null); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_3D, noise); bind(0, path); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 3, gl.RGBA, gl.FLOAT, F.path); F.uPath = 0;
    const scene = (fb, w, h, mir) => {
      const X = { uMir: mir, uPxH: h, uRes: [w, h], uPic: [w, h], uMirror: 1, uNoise: 6, uVeil: 4, uVol: 5, uNear: 7 }, Q = mir ? CM : C; if (mir) X.uStar = [Math.max(F.uStar[0] * .5, .4), ...F.uStar.slice(1)];
      bind(4, null); bind(5, null); bind(7, null);
      if (F.uThru < 1) { const K = mir ? N2 : N1, n = [120, 110]; gl.bindFramebuffer(gl.FRAMEBUFFER, K.f); gl.viewport(0, 0, K.w, K.h); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearColor(6e4, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.clearColor(0, 0, 0, 1); use(P.near, F, { ...X, uGridN: n }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (n[0] + 1), n[1]); bind(7, K.t); }   // where the near wall is: it hides the tunnel further on
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, Q.f); gl.viewport(0, 0, Q.w, Q.h); use(P.cloud, F, { ...X, uPic: [Q.w, Q.h], uSteps: Math.round(F.steps * (phone ? .6 : 1) * (mir ? .6 : 1)) }); gl.drawArrays(gl.TRIANGLES, 0, 3); bind(4, Q.v); bind(5, Q.t);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); use(P.lay, F, { ...X, uVolPx: [1 / Q.w, 1 / Q.h] }); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST);
      const few = mir || phone, N = few ? [160, 110] : [320, 220]; if (mir) { X.uNet = [...F.uNet.slice(0, 3), F.uNet[3] * .6]; }
      // the grid is a solid wall to itself: its nearest side hides the rest of the tunnel behind it (depths only for this; the stars lie beyond the wall and must not be hidden by it)
      const wall = () => { use(P.wall, F, { ...X, uGridN: N }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (N[0] + 1), N[1]); }, solid = F.uNet[0] > 0 || F.uEnd[2] > 0;
      if (solid) { gl.colorMask(false, false, false, false); if (!mir && F.uFloorOn) { use(P.floor, F, { ...X, uGridN: [60, 200] }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 122, 200); } wall(); gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); wall(); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); }
      if (!mir && F.uFloorOn) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); use(P.floor, F, { ...X, uGridN: [60, 200] }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 122, 200); }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); const part = mir ? .6 : 1;
      if (F.sky) { use(P.sky, F, X); gl.drawArrays(gl.POINTS, 0, Math.round(F.sky * part)); }
      if (F.trails) { const bits = F.uTrail[0] > 0.12 ? 36 : 12; use(P.trails, F, { ...X, uBits: bits }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (bits + 1), Math.round(F.trails * part)); } if (F.dots) { use(P.dots, F, X); gl.drawArrays(gl.POINTS, 0, Math.round(F.dots * part)); }
      if (F.web && web.knots) { const k = mir ? .6 : 1, Y = { ...X, uWeb: [F.uWeb[0], Math.max(F.uWeb[1] * k, .5), F.uWeb[2] * k, F.uWeb[3]] };
        if (web.links) { use(P.line, F, Y); gl.bindVertexArray(web.v[0]); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 42, web.links); if (F.uWeb[2] && F.uWeb3[2]) { use(P.ends, F, Y); gl.bindVertexArray(web.v[2]); gl.drawArrays(gl.POINTS, 0, web.links); } }
        if (F.uWeb[2]) { use(P.knots, F, Y); gl.bindVertexArray(web.v[1]); gl.drawArrays(gl.POINTS, 0, web.knots); } gl.bindVertexArray(vao); }
      if (F.lamps) { gl.disable(gl.DEPTH_TEST); use(P.lamps, F, X); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, F.lamps); }
      gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    };
    if (F.uFloorOn) { scene(M.f, M.w, M.h, 1); bind(1, M.t); }
    scene(A.m || A.f, W, H, 0);
    if (A.m) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, A.m); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, A.f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
    const pass = (q, to, X) => { use(q, F, X); gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.viewport(0, 0, to ? to.w : W, to ? to.h : H); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    bind(1, null); let from = A; G.forEach((g, i) => { bind(2, from.t); pass(P.down, g, { uTex: 2, uPx: [1 / from.w, 1 / from.h], uFirst: i ? 0 : 1 }); from = g; });
    for (let i = G.length - 2; i >= 0; i--) { bind(2, from.t); bind(3, G[i].t); pass(P.up, U[i], { uTex: 2, uMore: 3, uPx: [1 / from.w, 1 / from.h], uMix: F.wide, uOwn: 1 - F.wide }); from = U[i]; }
    bind(2, A.t); bind(3, from.t); pass(P.film, null, { uTex: 2, uGlow: 3, uRes: [W, H] }); for (let i = 0; i < 8; i++) if (i !== 6) bind(i, null); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_3D, null); gl.activeTexture(gl.TEXTURE0);
  }
  return { gl, size, draw, phone };
}
