'use strict';
/* Black Cube: the drawing. createView(gl) → { render(q, w, h), dispose() }; q is everything one frame needs, worked out by the page (index.html, look()).
   Nothing here keeps time: the same q always gives the same picture (except Light trails, which hold on to earlier frames). */
Cube.createView = function (gl) {
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('This browser can\'t draw light brighter than white, which this scene needs.');
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), G = Cube.GLSL;
  const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  function program(vs, fs) {
    const p = gl.createProgram(), a = compile(gl.VERTEX_SHADER, vs), b = compile(gl.FRAGMENT_SHADER, fs); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
    return { p, a, b, u: null };
  }
  /* a shader is made when it is first used, once for each mix of what is going on (see the head of shaders.js) */
  const SRC = { atlas: [G.QUAD, G.ATLAS, 'OPEN'], map: [G.QUAD, G.LIGHTMAP, 'OPEN'], vol: [G.QUAD, G.VOLUME, 'OPEN'], haze: [G.QUAD, G.HAZE, 'OPEN FIELD ROOM LAND XRAY CURT'], floor: [G.QUAD, G.FLOOR, 'OPEN FIELD ROOM LAND XRAY CURT'], cube: [G.CUBE_VS, G.CUBE, 'OPEN FIELD ROOM LAND XRAY CURT'], xray: [G.XRAY_VS, G.XRAY, 'OPEN FIELD XRAY'], earth: [G.QUAD, G.EARTH, 'OPEN FIELD ROOM XRAY CURT'], edges: [G.QUAD, G.EDGES],
    wire: [G.WIRE_VS, G.WIRE, 'FIELD'], dot: [G.DOT_VS, G.DOT, 'FIELD'], tube: [G.TUBE_VS, G.TUBE, 'ROOM'], dust: [G.DUST_VS, G.DUST, 'OPEN FIELD ROOM'], join: [G.QUAD, G.JOIN, 'CURT'], soften: [G.QUAD, G.SOFTEN], bokeh: [G.QUAD, G.BOKEH], focus: [G.QUAD, G.FOCUS], down: [G.QUAD, G.DOWN], up: [G.QUAD, G.UP], last: [G.QUAD, G.LAST] };
  const made = {}; let mode = {};
  function P(name) { const [vs, fs, some] = SRC[name], on = {}; for (const k of (some || '').split(' ')) if (mode[k]) on[k] = mode[k]; const id = name + JSON.stringify(on); return made[id] || (made[id] = program(Cube.variant(vs, on), Cube.variant(fs, on))); }
  for (const k in SRC) if (k !== 'tube' && k !== 'xray' && k !== 'earth' && k !== 'edges') P(k);
  let cur = null;
  function use(o) {
    if (!o.u) {
      if (!gl.getProgramParameter(o.p, gl.LINK_STATUS)) throw new Error('shader: ' + (gl.getShaderInfoLog(o.a) || '') + (gl.getShaderInfoLog(o.b) || '') + (gl.getProgramInfoLog(o.p) || ''));
      o.u = {}; const n = gl.getProgramParameter(o.p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const f = gl.getActiveUniform(o.p, i), name = f.name.replace('[0]', ''); o.u[name] = { l: gl.getUniformLocation(o.p, f.name), t: f.type }; }
    }
    cur = o; gl.useProgram(o.p);
  }
  const SET = { [gl.FLOAT]: (l, v) => v.length ? gl.uniform1fv(l, v) : gl.uniform1f(l, v), [gl.INT]: (l, v) => gl.uniform1i(l, v), [gl.FLOAT_VEC2]: (l, v) => gl.uniform2fv(l, v), [gl.FLOAT_VEC3]: (l, v) => gl.uniform3fv(l, v), [gl.FLOAT_VEC4]: (l, v) => gl.uniform4fv(l, v), [gl.FLOAT_MAT3]: (l, v) => gl.uniformMatrix3fv(l, false, v), [gl.FLOAT_MAT4]: (l, v) => gl.uniformMatrix4fv(l, false, v) };
  function put(o) { for (const k in o) { const u = cur.u[k]; if (u) SET[u.t](u.l, o[k]); } }
  /* every texture has a unit of its own, so nothing is ever read while it is drawn to by accident */
  const UNIT = { tAtlas: 0, tMap: 1, tVol: 2, tNoise: 3, tGround: 4, tWire: 5, tScene: 6, tHaze: 7, tOld: 8, t: 9, tBase: 10, tGlow: 11, tVid: 12, tEarth: 13, uMap: 14, uBig: 16, uTile: 17, uStuff: 18, tLand0: 19, tLand1: 20, tPool: 21, tHorA: 22, tHorB: 23, tXray: 24, uCard: 25, tCurt: 26 };        // 15 is where textures are made
  function tex(k, t, target) { gl.activeTexture(gl.TEXTURE0 + UNIT[k]); gl.bindTexture(target || gl.TEXTURE_2D, t); const u = cur.u[k]; if (u) gl.uniform1i(u.l, UNIT[k]); }
  const free = (k, target) => { gl.activeTexture(gl.TEXTURE0 + UNIT[k]); gl.bindTexture(target || gl.TEXTURE_2D, null); };
  const none = gl.createVertexArray(), quad = () => { gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  function params(target, min, mag, wrap) { gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, mag); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(target, k, wrap); }
  gl.activeTexture(gl.TEXTURE15);
  const deep = !!gl.getExtension('EXT_color_buffer_float');
  function target(w, h, mips, full) { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, mips || 1, full && deep ? gl.RGBA32F : gl.RGBA16F, w, h); params(gl.TEXTURE_2D, full ? gl.NEAREST : mips > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR, full ? gl.NEAREST : gl.LINEAR, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h, mips }; }
  const drop = o => { if (!o) return; if (o.t) gl.deleteTexture(o.t); if (o.f) gl.deleteFramebuffer(o.f); for (const r of o.rb || []) gl.deleteRenderbuffer(r); };
  const onto = o => { gl.bindFramebuffer(gl.FRAMEBUFFER, o.f); gl.viewport(0, 0, o.w, o.h); };

  /* ---------------------------------------------------------------- made once: the ground's grain and the air's patches */
  let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const ground = gl.createTexture(), GN = 512;
  { // heights: grit of a few sizes, with a few flat stones; the slope goes in red and green, slow unevenness (for puddles) in blue
    const N = GN, h = new Float32Array(N * N), low = new Float32Array(N * N);
    const layer = (cells, amp, out) => { const g = new Float32Array(cells * cells).map(() => rnd()), s = cells / N; for (let y = 0; y < N; y++) { const fy = y * s, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), r0 = y0 * cells, r1 = ((y0 + 1) % cells) * cells; for (let x = 0; x < N; x++) { const fx = x * s, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % cells, a = g[r0 + x0] + (g[r0 + x1] - g[r0 + x0]) * sx, b = g[r1 + x0] + (g[r1 + x1] - g[r1 + x0]) * sx; out[y * N + x] += (a + (b - a) * sy) * amp; } } };
    layer(256, .55, h); layer(128, 1, h); layer(64, .9, h); layer(32, .6, h); layer(4, .5, low); layer(8, .28, low); layer(16, .14, low); layer(32, .08, low);
    const px = new Uint8Array(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, dx = h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N], dy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]; px[i * 4] = 128 + Math.max(-127, Math.min(127, dx * 150)); px[i * 4 + 1] = 128 + Math.max(-127, Math.min(127, dy * 150)); px[i * 4 + 2] = Math.min(255, low[i] * 255); px[i * 4 + 3] = Math.min(255, h[i] / 3.05 * 255); }
    gl.bindTexture(gl.TEXTURE_2D, ground); gl.texStorage2D(gl.TEXTURE_2D, 10, gl.RGBA8, N, N); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D); params(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.REPEAT); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }
  const noise = gl.createTexture();
  { const N = 32, v = new Float32Array(N * N * N); for (const [c, amp] of [[4, .55], [8, .3], [16, .15]]) { const g = new Float32Array(c * c * c).map(() => rnd()), S = t => t * t * (3 - 2 * t); let i = 0;
      for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const f = [x, y, z].map(k => k * c / N), a = f.map(Math.floor), t = f.map((k, j) => S(k - a[j])); let s = 0; for (let q = 0; q < 8; q++) { const d = [q & 1, (q >> 1) & 1, q >> 2]; s += g[((a[2] + d[2]) % c * c + (a[1] + d[1]) % c) * c + (a[0] + d[0]) % c] * d.reduce((m, k, j) => m * (k ? t[j] : 1 - t[j]), 1); } v[i++] += s * amp; } }
    gl.bindTexture(gl.TEXTURE_3D, noise); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R8, N, N, N); gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, N, N, N, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from(v, k => k * 255)); params(gl.TEXTURE_3D, gl.LINEAR, gl.LINEAR, gl.REPEAT); }

  /* ---------------------------------------------------------------- the cube's shape: a bevelled box whose bevel can change (inner corner + direction) */
  const cells = gl.createBuffer(); let far2 = null;
  function shape(S) { const vao = gl.createVertexArray(), line = []; for (const s of [-1, 1]) for (let i = 0; i <= S; i++) line.push([s, Math.tan((s < 0 ? i / S - 1 : i / S) * Math.PI / 4)]); const v = [], ix = [], n = line.length;
    for (let f = 0; f < 6; f++) { const ax = f >> 1, sg = f & 1 ? -1 : 1, b0 = v.length / 6; for (const [sv, dv] of line) for (const [su, du] of line) { const side = [], dir = []; side[ax] = sg; side[(ax + 1) % 3] = su; side[(ax + 2) % 3] = sv; dir[ax] = sg; dir[(ax + 1) % 3] = du; dir[(ax + 2) % 3] = dv; const l = Math.sqrt(1 + (du * du + dv * dv)); v.push(...side, ...dir.map(k => Math.round(k / l * 65536) / 65536)); }          // rounded, so neighbouring faces meet exactly
      for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const a = b0 + y * n + x; sg > 0 ? ix.push(a, a + 1, a + n, a + 1, a + n + 1, a + n) : ix.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); } }
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW); return { vao, n: ix.length }; }
  const fine = shape(6), plain = shape(1);            // the second for pieces and for cubes far off
  const wires = gl.createVertexArray();            // a frame's twelve lines and eight corners come from their number; only the cube they belong to is handed over
  gl.bindVertexArray(null);

  /* ---------------------------------------------------------------- pictures that never change size */
  const MAP = 192, VX = 48, VY = 28, map = target(MAP, MAP, 6);
  const vol = gl.createTexture(), volF = []; gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_3D, vol); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA16F, VX, VX, VY); params(gl.TEXTURE_3D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
  for (let i = 0; i < VY; i++) { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, vol, 0, i); volF.push(f); }
  let atlas = null, T = null, broken = null, hung = null, shutter = null;
  const phone = matchMedia('(pointer: coarse)').matches, landKit = { program, use, put, tex, quad, QUAD: G.QUAD, grain: () => tex('tGround', ground), sharp: () => aniso && gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8) };
  function atlasFor(n, many) { if (atlas && atlas.n === n && atlas.many === many) return; if (atlas) { gl.deleteTexture(atlas.t); atlas.f.forEach(f => gl.deleteFramebuffer(f)); } const t = gl.createTexture(), f = [], top = Math.log2(n); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, top + 1, gl.RGBA16F, n, n, many); params(gl.TEXTURE_2D_ARRAY, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
    for (let i = 0; i < many; i++) { f[i] = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f[i]); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, i); } atlas = { n, many, t, f, top }; }
  function screen(w, h) {
    if (T && T.w === w && T.h === h) return; if (T) for (const o of [T.ms, T.scene, T.haze, T.wire, T.a, T.b, ...(T.lens || []), T.earth, T.even, T.xms, T.x, T.xd, T.wz, T.cms, T.cu, ...T.down, ...T.up]) drop(o);
    const rb = (fmt, s, ww, hh) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, fmt, ww, hh); return r; };
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2), ms = { f: gl.createFramebuffer(), w, h }, n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), c = rb(gl.RGBA16F, n, w, h), d = rb(gl.DEPTH_COMPONENT24, n, w, h); ms.rb = [c, d];
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    const wire = target(hw, hh), wd = rb(gl.DEPTH_COMPONENT24, 0, hw, hh); wire.rb = [wd]; gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, wd);
    T = { w, h, ms, wire, scene: target(w, h), haze: target(hw, hh), a: target(w, h), b: target(w, h), lens: null, down: [], up: [], fresh: true };
    for (let i = 0, x = hw, y = hh; i < 8 && Math.min(x, y) >= 4; i++, x = Math.ceil(x / 2), y = Math.ceil(y / 2)) { T.down.push(target(x, y)); T.up.push(target(x, y)); }
  }

  /* the video or picture on the faces, with its softer copies; a new texture when its size changes */
  let vid = gl.createTexture(), vidW = 1, vidH = 1; gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, vid); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  function picture(src) {
    const w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height, most = gl.getParameter(gl.MAX_TEXTURE_SIZE); if (!w || !h) return;
    gl.activeTexture(gl.TEXTURE15); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); let from = src; const k = Math.min(1, most / Math.max(w, h), src.naturalWidth ? 4096 / Math.max(w, h) : 1);
    if (k < 1) { from = document.createElement('canvas'); from.width = Math.round(w * k); from.height = Math.round(h * k); from.getContext('2d').drawImage(src, 0, 0, from.width, from.height); }
    const W = Math.round(w * k), H = Math.round(h * k);
    if (W !== vidW || H !== vidH) { gl.deleteTexture(vid); vid = gl.createTexture(); vidW = W; vidH = H; gl.bindTexture(gl.TEXTURE_2D, vid); gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(W, H))) + 1, gl.RGBA8, W, H); params(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.REPEAT); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
    else gl.bindTexture(gl.TEXTURE_2D, vid);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, from); gl.generateMipmap(gl.TEXTURE_2D); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.bindTexture(gl.TEXTURE_2D, null);
  }

  /* ---------------------------------------------------------------- a frame */
  function render(q, w, h) {
    const open = q.open, field = q.field, tubes = q.room; mode = { OPEN: open ? 1 : 0, FIELD: field ? q.rows : 0, ROOM: tubes ? tubes.n : 0, LAND: q.land ? 1 : 0, XRAY: q.xray ? 1 : 0, CURT: q.curtain ? 1 : 0 }; const X = q.xray, C = q.curtain;
    const kinds = field && !open ? field.kinds : 1; screen(w, h); atlasFor(kinds > 1 ? Math.min(256, q.atlas) : q.atlas, open ? 12 : kinds * 6); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.depthMask(true); gl.colorMask(true, true, true, true);
    const on = q.uFace.map(v => (v > 0 || q.uPulse[1] > 0 ? 1 : 0)), place = { uBox: q.uBox, uWide: q.uWide, uM: q.uM, uO: q.uO, uR: q.uR, uTop: atlas.top, ...(open || {}), ...(field ? field.u : {}), ...(tubes ? tubes.u : {}) }, at = () => tex('tAtlas', atlas.t, gl.TEXTURE_2D_ARRAY), airOn = () => { tex('tVol', vol, gl.TEXTURE_3D); tex('tNoise', noise, gl.TEXTURE_3D); };
    if (C) { if (!hung) hung = CU.create(gl, { hear: 27, far: 28 }, phone); hung.card(C); }        // the light curtain, flat on its card (curtain.js)
    const cloth = () => { if (C) { put(C.u); tex('uCard', hung.tex); } };
    // the faces' light, at every softness
    use(P('atlas')); free('tAtlas', gl.TEXTURE_2D_ARRAY); tex('tVid', vid); put(q); put(place); put({ uRes: atlas.n, uVidS: [vidW, vidH], uAsHull: 0 }); gl.viewport(0, 0, atlas.n, atlas.n);
    for (let i = 0; i < atlas.many; i++) { const hull = open && i > 5; gl.bindFramebuffer(gl.FRAMEBUFFER, atlas.f[i]); if (on[i % 6] || hull) { put({ uF: i % 6, uOther: hull ? 0 : Math.floor(i / 6), uAsHull: hull ? 1 : 0 }); quad(); } else { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); } }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, atlas.t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    // what falls on the floor, what hangs in the air
    use(P('map')); free('tMap'); at(); put(place); put({ uOn: open ? [1, 1, 1, 1, 1, 1] : on }); onto(map); quad(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, map.t); gl.generateMipmap(gl.TEXTURE_2D);
    use(P('vol')); free('tVol', gl.TEXTURE_3D); at(); put(place); put({ uOn: open ? [1, 1, 1, 1, 1, 1] : on, uBounce: q.uBounce }); gl.viewport(0, 0, VX, VX); for (let i = 0; i < VY; i++) { gl.bindFramebuffer(gl.FRAMEBUFFER, volF[i]); put({ uY: (i + .5) / VY }); quad(); }
    const frames = q.frames || [], body = flip => { use(P('cube')); at(); airOn(); tex('tMap', map.t); tex('tGround', ground); tex('tVid', vid); put(q); put(place); put({ uFlip: flip, uVidS: [vidW, vidH] }); if (q.land && broken) { broken.land(); const u = q.land.u; put({ uLandP: u.uLandP, uOff: u.uOff, uHol: u.uHol }); } const np = open ? open.uN[0] * open.uN[1] * open.uN[2] : 1;
      cloth(); if (X) put(X.u); if (!X || !X.cut) { gl.enable(gl.CULL_FACE); gl.cullFace(flip > 0 ? gl.BACK : gl.FRONT); }
      const draw = (m, from, n) => { if (!n) return; gl.bindVertexArray(m.vao); if (field) { gl.bindBuffer(gl.ARRAY_BUFFER, cells); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 8, from * 8); gl.vertexAttribDivisor(2, np); } else gl.disableVertexAttribArray(2); gl.drawElementsInstanced(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0, n * np); };
      if (field && flip > 0) { draw(fine, 0, field.near); draw(plain, field.near, field.list.length / 2 - field.near); } else if (field) draw(plain, 0, X ? field.list.length / 2 : field.near); else draw(fine, 0, 1); gl.disable(gl.CULL_FACE); };
    if (field) { gl.bindBuffer(gl.ARRAY_BUFFER, cells); gl.bufferData(gl.ARRAY_BUFFER, field.list, gl.DYNAMIC_DRAW); }
    const lines = (flip, res, k) => { const many = field ? (flip > 0 ? field.list.length / 2 : field.near) : 1; if (!many) return; const each = (vao, every) => { gl.bindVertexArray(vao); if (field) { gl.bindBuffer(gl.ARRAY_BUFFER, cells); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 8, 0); gl.vertexAttribDivisor(2, every); } else gl.disableVertexAttribArray(2); }; gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ZERO); /* they leave their own distance, or the far floor's haze would swallow them */ gl.depthMask(false);
      frames.forEach((f, i) => { const c = q.uFrameC.map(x => x * f.k), o = { uFM: f.m, uFO: f.o, uFS: f.s, uFlip: flip, uVP: q.uVP, uC: c, uW: q.frameW * k, uRes: res, uI: i, uT: q.uTime * q.frameRun, uGl: q.frameGlint, uSz: q.frameDot * k };
        use(P('wire')); put(place); put(o); each(wires, 12); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, 12 * many); if (q.frameDot > 0) { use(P('dot')); put(place); put(o); each(wires, 1); gl.drawArraysInstanced(gl.POINTS, 0, 8, many); } }); gl.disable(gl.BLEND); gl.depthMask(true); };
    const solid = X && (X.cut || X.u.uXr[1] < 1);          // some of them, or a part of them, stay solid
    // the cubes seen through: their far sides are drawn, so it also works from inside one
    const xray = (flip, W, H, back) => { use(P('xray')); at(); tex('tNoise', noise, gl.TEXTURE_3D); tex('tScene', flip > 0 ? T.scene.t : solid ? T.wz.t : null); put(q); put(place); put(X.u); put({ uFlip: flip, uFrom: [q.uEye[0], q.uEye[1] * flip, q.uEye[2]], uPix: 2 * q.uLens[1] / H, uK: q.uHaze[0], uThin: frames.length || tubes ? 1 : 0, uMirrored: flip < 0 ? 1 : 0, uOnly: back ? 1 : 0 });
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(flip > 0 ? gl.FRONT : gl.BACK); gl.enable(gl.BLEND); if (back) { gl.disable(gl.BLEND); gl.colorMask(false, false, false, true); } else gl.blendFuncSeparate(gl.ONE, flip > 0 ? gl.ONE : gl.SRC_ALPHA, gl.ZERO, gl.SRC_ALPHA);
      const np = open ? open.uN[0] * open.uN[1] * open.uN[2] : 1, n = field ? field.list.length / 2 : 1; gl.bindVertexArray(plain.vao);
      if (field) { if (back && !far2) far2 = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, back ? far2 : cells); if (back) { const L = field.list, r = new Float32Array(L.length); for (let i = 0; i < L.length; i += 2) { r[i] = L[L.length - 2 - i]; r[i + 1] = L[L.length - 1 - i]; } gl.bufferData(gl.ARRAY_BUFFER, r, gl.DYNAMIC_DRAW); } gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 8, 0); gl.vertexAttribDivisor(2, np); } else gl.disableVertexAttribArray(2);
      if (n) gl.drawElementsInstanced(gl.TRIANGLES, plain.n, gl.UNSIGNED_SHORT, 0, n * np); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.colorMask(true, true, true, true); };
    // the frames as the floor mirrors them
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 0);
    const inWater = (frames.length || X) && !(q.land && !broken); if (inWater) { free('tWire'); onto(T.wire); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); if (solid) { if (!T.wz) { T.wz = target(T.wire.w, T.wire.h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, T.wire.rb[0]); } free('tScene'); onto(T.wz); gl.clear(gl.COLOR_BUFFER_BIT); } else gl.colorMask(false, false, false, false);
      if (!X || solid) body(-1); gl.colorMask(true, true, true, true); if (X) { onto(T.wire); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.clearColor(0, 0, 0, 0); xray(-1, T.wire.w, T.wire.h); gl.enable(gl.DEPTH_TEST); gl.colorMask(true, true, true, false); } if (frames.length) lines(-1, [T.wire.w, T.wire.h], .5); gl.colorMask(true, true, true, true); }
    // the broken ground: its shapes, then the light on them
    const land = q.land; if (land) {
      if (!broken) broken = Cube.createGround.create(gl, landKit, phone); broken.draw(land, w, h); const E = T.earth || (T.earth = target(w, h));
      use(P('earth')); free('tEarth'); at(); airOn(); tex('tMap', map.t); put(q); put(place); cloth(); if (X) put(X.u); put({ uOn: open ? [1, 1, 1, 1, 1, 1] : on }); broken.read(); onto(E); quad(); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 0);
    }
    // the scene
    onto(T.ms); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); body(1);
    use(P('floor')); at(); airOn(); tex('tMap', map.t); tex('tGround', ground); tex('tWire', T.wire.t); put(q); put(place); cloth(); if (X) put(X.u); put({ uAtlas: atlas.n, uWires: inWater ? 1 : 0, uPx: [2 * q.uLens[0] / w, 2 * q.uLens[1] / h] }); if (land) { broken.pool(); tex('tEarth', T.earth.t); } quad();
    if (frames.length) lines(1, [w, h], 1);
    if (tubes) { gl.enable(gl.BLEND); gl.blendEquationSeparate(gl.MAX, gl.FUNC_ADD); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ZERO); gl.depthMask(false); use(P('tube')); put(place); put(q); put({ uRes: [w, h] }); gl.bindVertexArray(none); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, tubes.n); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.depthMask(true); }
    if (q.dust > 0) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); gl.depthMask(false); use(P('dust')); airOn(); put(q); put(place); put({ uSz: q.dustSize * h * .0016 / q.uLens[1] }); gl.bindVertexArray(none); gl.drawArrays(gl.POINTS, 0, Math.round(q.dust)); gl.disable(gl.BLEND); gl.depthMask(true); }
    gl.disable(gl.DEPTH_TEST); free('tScene'); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.scene.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    if (X) { if (!T.xms) { const n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), r = gl.createRenderbuffer(); T.x = target(w, h); T.xms = { f: gl.createFramebuffer(), w, h, rb: [r] }; gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA16F, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, T.xms.f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, r); }
      free('tXray'); onto(T.xms); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); xray(1, w, h); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.xms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.x.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      if (q.dof || q.shutter) { if (!T.xd) T.xd = target(w, h); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.scene.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.xd.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); onto(T.xd); xray(1, w, h, true); } }
    if (C) {          // the curtain itself: a picture of its own, hidden by what stands before it
      if (!T.cms) { const n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), r = gl.createRenderbuffer(); T.cu = target(w, h); T.cms = { f: gl.createFramebuffer(), w, h, rb: [r] }; gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA16F, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, T.cms.f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, r); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, T.ms.rb[1]); }
      free('tCurt'); onto(T.cms); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthMask(false); hung.draw(C, { uCuC: q.uEye, uCuR: q.uCam.slice(0, 3), uCuU: q.uCam.slice(3, 6), uCuF: q.uCam.slice(6, 9), uCuL: q.uLens, uCuRes: [w, h], uCuFocus: [1, 0], uCuHide: 0 }); gl.depthMask(true); gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.cms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.cu.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    // the air in front of it
    use(P('haze')); free('tHaze'); at(); airOn(); tex('tScene', T.scene.t); put(q); put(place); cloth(); put({ uThin: frames.length }); onto(T.haze); quad();
    [T.a, T.b] = [T.b, T.a]; const kept = T.a, old = T.b; use(P('join')); free('t'); tex('tScene', T.scene.t); tex('tHaze', T.haze.t); tex('tOld', old.t); if (X) tex('tXray', T.x.t); if (C) tex('tCurt', T.cu.t); put({ uXon: X ? 1 : 0, uHr: [1 / T.haze.w, 1 / T.haze.h], uK: q.uHaze[0], uKeep: T.fresh ? 0 : q.keep }); onto(kept); quad(); T.fresh = false; free('tOld');
    // the lens: what is out of focus
    let now = kept; const away = X && T.xd ? T.xd : T.scene;
    if (q.dof) { const L = T.lens || (T.lens = [target(T.haze.w, T.haze.h), target(T.haze.w, T.haze.h), target(w, h)]), px = [1 / L[0].w, 1 / L[0].h], d = { uDof: [...q.dof, 0] };
      use(P('soften')); free('t'); tex('t', kept.t); tex('tScene', away.t); put(d); put({ uPx: px }); onto(L[0]); quad(); use(P('bokeh')); tex('t', L[0].t); put(d); put({ uPx: px }); onto(L[1]); quad();
      use(P('focus')); tex('t', L[1].t); tex('tBase', kept.t); tex('tScene', away.t); put(d); put({ uPx: px }); onto(L[2]); quad(); free('tBase'); now = L[2]; }
    if (q.shutter) { if (!shutter) shutter = Cube.createShutter(gl, { program, use, put, tex, free, quad, target, drop, onto, QUAD: G.QUAD }); now = shutter.take(q, now, away, w, h); } else if (shutter) shutter.close();
    // the glow: ever smaller, then back up
    use(P('down')); let src = now; T.down.forEach((d, i) => { free('t'); tex('t', src.t); put({ uPx: [.5 / d.w, .5 / d.h], uFirst: i ? 0 : 1 }); onto(d); quad(); src = d; });
    use(P('up')); let up = T.down[T.down.length - 1]; for (let i = T.down.length - 2; i >= 0; i--) { const u = T.up[i]; tex('t', up.t); tex('tBase', T.down[i].t); put({ uPx: [1 / up.w, 1 / up.h], uMixUp: q.spread }); onto(u); quad(); up = u; }
    use(P('last')); tex('t', now.t); tex('tGlow', up.t); put(q); if (land) onto(T.even || (T.even = target(w, h))); else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); } quad();
    if (land) { use(P('edges')); tex('t', T.even.t); put({ uPx: [1 / w, 1 / h] }); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); quad(); }
    for (const k in UNIT) free(k); gl.bindVertexArray(null);
  }
  return { render, picture, ready(m) { const was = mode; mode = { OPEN: 0, FIELD: 0, ROOM: 0, LAND: 0, XRAY: 0, CURT: 0, ...m }; for (const k in SRC) if ((k !== 'tube' || m.ROOM) && (k !== 'xray' || m.XRAY) && ((k !== 'earth' && k !== 'edges') || m.LAND)) P(k); mode = was; }, restart() { if (T) T.fresh = true; } };
};
