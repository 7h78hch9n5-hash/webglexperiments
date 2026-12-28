'use strict';
/* Neon Field, the renderer: textures, targets and the order of the passes (see shaders.js). */
function makeNeonRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const phone = (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600) || /iPhone|iPad|Android/i.test(navigator.userAgent);
  const MOST = phone ? 90 : 160, SUB = 6, LINES = phone ? 1500 : 5000;

  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h));
      gl.attachShader(p, h);
    }
    ['p', 'iA', 'iB', 'iC', 'iD', 'iE'].forEach((n, i) => gl.bindAttribLocation(p, i, n));
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[a] = gl.getUniformLocation(p, a); }
    return { p, u };
  }
  const P = { floor: program(NF_VS, NF_FLOOR), haze: program(NF_VS, NF_HAZE), core: program(NF_CORE_V, NF_CORE_F), link: program(NF_LINK_V, NF_LINK_F), blur: program(NF_VS, NF_BLUR), light: program(NF_VS, NF_LIGHT), trail: program(NF_VS, NF_TRAIL), film: program(NF_VS, NF_FILM) };

  function tex(w, h, inF, f, t, data, filt = gl.NEAREST, wrap = gl.CLAMP_TO_EDGE) {
    const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, inF, w, h, 0, f, t, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); return x;
  }
  function target(w, h, n = 1, filt) {
    const f = gl.createFramebuffer(), t = []; for (let i = 0; i < n; i++) t.push(tex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, filt));
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); t.forEach((x, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, x, 0));
    gl.drawBuffers(t.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); return { f, t, w, h };
  }
  const drop = (x) => { if (x) { gl.deleteFramebuffer(x.f); x.t.forEach((t) => gl.deleteTexture(t)); } };

  // what is thrown once: the haze's banks (a small cube that repeats) and the ground (slope x, slope z, puddles, shade; repeats)
  let sd = 7; const dice = () => { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return sd / 4294967296; };
  const cube = gl.createTexture();
  { const N = 32, a = new Uint8Array(N * N * N), g = {}; const lat = (m) => g[m] || (g[m] = Float32Array.from({ length: m * m * m }, dice));
    const at = (m, x, y, z) => { const L = lat(m), X = x * m / N, Y = y * m / N, Z = z * m / N, i = X | 0, j = Y | 0, k = Z | 0, s = (q) => q * q * (3 - 2 * q), fx = s(X - i), fy = s(Y - j), fz = s(Z - k); let v = 0;
      for (let c = 0; c < 8; c++) v += L[((i + (c & 1)) % m) + m * (((j + (c >> 1 & 1)) % m) + m * ((k + (c >> 2)) % m))] * (c & 1 ? fx : 1 - fx) * (c & 2 ? fy : 1 - fy) * (c & 4 ? fz : 1 - fz); return v; };
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) a[x + N * (y + N * z)] = 255 * (at(4, x, y, z) * .55 + at(8, x, y, z) * .3 + at(16, x, y, z) * .15);
    gl.bindTexture(gl.TEXTURE_3D, cube); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, N, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, a);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.REPEAT); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); }
  let ground;
  { const N = 512, lay = (cells, amp, out) => { const L = Float32Array.from({ length: cells * cells }, dice), st = cells / N, s = (q) => q * q * (3 - 2 * q);
      for (let y = 0; y < N; y++) { const Y = y * st, j = Y | 0, fy = s(Y - j), j1 = (j + 1) % cells; for (let x = 0; x < N; x++) { const X = x * st, i = X | 0, fx = s(X - i), i1 = (i + 1) % cells;
        out[x + N * y] += amp * ((L[i + cells * j] * (1 - fx) + L[i1 + cells * j] * fx) * (1 - fy) + (L[i + cells * j1] * (1 - fx) + L[i1 + cells * j1] * fx) * fy); } } };
    const h = new Float32Array(N * N), w = new Float32Array(N * N), b = new Uint8Array(N * N * 4);
    for (const [c, a] of [[8, .5], [16, .3], [32, .2], [64, .14], [128, .09], [256, .05]]) lay(c, a, h);
    for (const [c, a] of [[4, .42], [8, .28], [16, .16], [32, .09], [64, .05]]) lay(c, a, w);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = x + N * y, gx = h[(x + 1) % N + N * y] - h[(x + N - 1) % N + N * y], gy = h[x + N * ((y + 1) % N)] - h[x + N * ((y + N - 1) % N)];
      b[i * 4] = 128 + gx * 900; b[i * 4 + 1] = 128 + gy * 900; b[i * 4 + 2] = 255 * w[i]; b[i * 4 + 3] = 255 * Math.min(1, h[i] / 1.28); }
    ground = tex(N, N, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, b, gl.LINEAR, gl.REPEAT); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); }

  const table = tex(3, MOST, gl.RGBA32F, gl.RGBA, gl.FLOAT, null);
  const tri = gl.createVertexArray(); gl.bindVertexArray(tri); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const quads = gl.createVertexArray(); gl.bindVertexArray(quads); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const inst = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, MOST * SUB * 48, gl.DYNAMIC_DRAW);
  for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(1 + i, 1); }

  const lines = gl.createVertexArray(); gl.bindVertexArray(lines); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const lineBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); gl.bufferData(gl.ARRAY_BUFFER, LINES * 80, gl.DYNAMIC_DRAW);
  for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 80, i * 16); gl.vertexAttribDivisor(1 + i, 1); }

  let W = 0, H = 0, T = {}, flip = 0, fresh = true;
  function size(w, h, small) {
    const sw = Math.max(2, Math.round(w / small)), sh = Math.max(2, Math.round(h / small));
    if (w === W && h === H && T.haze && T.haze.w === sw && T.haze.h === sh) return;
    Object.values(T).forEach(drop); W = canvas.width = w; H = canvas.height = h; fresh = true;
    const f = Math.sqrt(w * h) / 330, gw = Math.max(2, Math.round(w / f)), gh = Math.max(2, Math.round(h / f)), hw = Math.max(2, gw >> 2), hh = Math.max(2, gh >> 2);   // the glow: always about the same share of the picture
    T = { far: target(w, h), haze: target(sw, sh, 2, gl.LINEAR), core: target(w, h), link: target(w, h), linkB: target(w >> 1 || 1, h >> 1 || 1, 1, gl.LINEAR), g0: target(gw, gh, 1, gl.LINEAR), g1: target(gw, gh, 1, gl.LINEAR), h0: target(hw, hh, 1, gl.LINEAR), h1: target(hw, hh, 1, gl.LINEAR), now: target(w, h), t0: target(w, h), t1: target(w, h) };
  }
  const bind = (i, t, d3) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(d3 ? gl.TEXTURE_3D : gl.TEXTURE_2D, t); };
  /** F: everything about this frame (app.js fills it). bars / n: the table now; cores / nc: the same bars at several moments of the frame, for smooth trails; links / nl: the lines between them. */
  function draw(F, bars, n, cores, nc, links, nl) {
    const go = (q, t, extra) => {
      gl.useProgram(q.p); const u = q.u; gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null); const w = t ? t.w : W, h = t ? t.h : H; gl.viewport(0, 0, w, h);
      for (const k in u) { const v = k === 'uRes' ? [w, h] : extra && extra[k] !== undefined ? extra[k] : F[k]; if (v === undefined) continue;
        if (k === 'uN' || TEX.has(k)) gl.uniform1i(u[k], v); else if (typeof v === 'number') gl.uniform1f(u[k], v); else gl['uniform' + v.length + 'fv'](u[k], v); }
    };
    const TEX = draw.TEX || (draw.TEX = new Set(['uBars', 'uNoise', 'uFar', 'uHazeA', 'uHazeB', 'uCores', 'uGround', 'uNow', 'uOld', 'uLinks', 'uLinksB', 'uGlowA', 'uGlowB']));
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true);
    for (let i = 0; i < 13; i++) bind(i, null);
    bind(0, table); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); if (n) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 3, n, gl.RGBA, gl.FLOAT, bars);
    bind(7, cube, true); F.uBars = 0; F.uNoise = 7; F.uN = n;
    gl.bindVertexArray(tri);
    go(P.floor, T.far); gl.drawArrays(gl.TRIANGLES, 0, 3);
    bind(1, T.far.t[0]); go(P.haze, T.haze, { uFar: 1 }); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(quads); gl.bindBuffer(gl.ARRAY_BUFFER, inst); if (nc) gl.bufferSubData(gl.ARRAY_BUFFER, 0, cores, 0, nc * 12);
    go(P.core, T.core, { uFar: 1 }); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); if (nc) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nc); gl.disable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD);
    F.uNet = nl ? 1 : 0;
    if (nl) {
      gl.bindVertexArray(lines); gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, links, 0, nl * 20); gl.blendFunc(gl.ONE, gl.ONE); gl.enable(gl.BLEND);
      for (const [t, m] of [[T.link, 1], [T.linkB, -1], [T.g0, 1]]) { if (m < 0 && !F.uWet) continue; go(P.link, t, { uMir: m, uPale: t === T.link ? 1 : t === T.linkB ? .3 : 0 }); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nl); }
      gl.disable(gl.BLEND); gl.bindVertexArray(tri);
      const blur = (a, b, s) => { bind(6, a.t[0]); go(P.blur, b, { uNow: 6, uStep: s }); gl.drawArrays(gl.TRIANGLES, 0, 3); }, g = T.g0, q = T.h0;
      blur(g, T.g1, [1 / g.w, 0]); blur(T.g1, g, [0, 1 / g.h]); blur(g, q, [1 / q.w, 0]); blur(q, T.h1, [0, 1 / q.h]); blur(T.h1, q, [1 / q.w, 0]); bind(6, null);
      bind(9, T.link.t[0]); bind(10, T.linkB.t[0]); bind(11, g.t[0]); bind(12, q.t[0]);
    }
    gl.bindVertexArray(tri); bind(2, T.haze.t[0]); bind(3, T.haze.t[1]); bind(4, T.core.t[0]); bind(5, ground);
    go(P.light, T.now, { uFar: 1, uHazeA: 2, uHazeB: 3, uCores: 4, uGround: 5, uLinks: 9, uLinksB: 10, uGlowA: 11, uGlowB: 12, uSmall: [T.haze.w, T.haze.h] }); gl.drawArrays(gl.TRIANGLES, 0, 3);
    let last = T.now;
    if (F.uKeep > 0) { const a = flip ? T.t1 : T.t0, b = flip ? T.t0 : T.t1; flip ^= 1; bind(6, T.now.t[0]); bind(8, a.t[0]); go(P.trail, b, { uNow: 6, uOld: 8, uKeep: fresh ? 0 : F.uKeep }); gl.drawArrays(gl.TRIANGLES, 0, 3); last = b; fresh = false; } else fresh = true;
    bind(6, last.t[0]); go(P.film, null, { uNow: 6 }); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  return { gl, size, draw, MOST, LINES, SUB, phone, clearTrails: () => { fresh = true; } };
}
