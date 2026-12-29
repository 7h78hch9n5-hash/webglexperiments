/* Neon Alley for a headset: fetches the baked street (data/, made by scripts/bake-alley.js) and puts it on the graphics card.
   The street is closed surfaces with a small picture on each; `parts` are its pieces by place, so what is out of sight is not drawn. */
'use strict';
const loadAlley = async (gl, progress) => {
  const get = async u => { const r = await fetch('data/' + u); if (!r.ok) throw new Error('The alley could not be loaded (' + u + ').'); return r; };
  const unzip = async r => { const b = new Uint8Array(await r.arrayBuffer()); if (b[0] !== 0x1f) return b.buffer; return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); };      // (some servers unzip it themselves)
  progress('Loading the alley', 0);
  const raw = await unzip(await get('alley.bin.gz')), n = new DataView(raw).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n))), kinds = {Float32Array, Uint32Array, Uint16Array, Uint8Array};
  const D = {}; for (const k in head.data) { const {off, n: many, type} = head.data[k]; D[k] = new kinds[type](raw, 4 + n + off, many); }
  progress('Loading the alley', 0.2);

  const tex = (target, filter, wrap = gl.CLAMP_TO_EDGE) => { const t = gl.createTexture(); gl.bindTexture(target, t); gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter); for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(target, w, wrap); return t; };
  gl.activeTexture(gl.TEXTURE0); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const P = head.page, Q = P / 4, A = gl.TEXTURE_2D_ARRAY;
  const colour = tex(A, gl.LINEAR); gl.texParameteri(A, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texStorage3D(A, 3, gl.RGBA8, P, P, head.pages);
  const fine = gl.getExtension('EXT_texture_filter_anisotropic'); if (fine) gl.texParameterf(A, fine.TEXTURE_MAX_ANISOTROPY_EXT, 2);
  let done = 0; const picture = async name => createImageBitmap(await (await get(name)).blob(), {premultiplyAlpha: 'none', colorSpaceConversion: 'none'});
  await Promise.all(head.tiles.map(async t => { const b = await picture(t.name); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(A, colour); gl.texSubImage3D(A, 0, t.x, t.y, t.page, b.width, b.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); b.close(); progress('Loading the alley', 0.2 + 0.7 * ++done / head.tiles.length); }));
  gl.bindTexture(A, colour); gl.generateMipmap(A);
  const whose = tex(A, gl.NEAREST); gl.texStorage3D(A, 1, gl.RGBA8, Q, Q, head.pages); gl.texSubImage3D(A, 0, 0, 0, 0, Q, Q, head.pages, gl.RGBA, gl.UNSIGNED_BYTE, D.whose);
  const holes = tex(A, gl.NEAREST); gl.texStorage3D(A, 1, gl.R16UI, Q, Q, head.pages); gl.texSubImage3D(A, 0, 0, 0, 0, Q, Q, head.pages, gl.RED_INTEGER, gl.UNSIGNED_SHORT, D.holes);
  const a = head.air, haze = tex(gl.TEXTURE_3D, gl.LINEAR); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, a.nx, a.ny, a.nz); gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, a.nx, a.ny, a.nz, gl.RGBA, gl.UNSIGNED_BYTE, D.haze);
  const levels = tex(gl.TEXTURE_2D, gl.NEAREST); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, 256, 1);
  const sky = tex(gl.TEXTURE_2D, gl.LINEAR); { const b = await picture('sky.webp'); gl.bindTexture(gl.TEXTURE_2D, sky); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, b); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); b.close(); }

  // grain for looking at a wall from close by, finer than its own picture
  const grain = tex(gl.TEXTURE_2D, gl.LINEAR, gl.REPEAT); { const n = 256, a = new Uint8Array(n * n), r = new Float32Array(n * n).map((_, i) => { const v = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return v - Math.floor(v); }); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const at = (X, Y) => r[(Y + n) % n * n + (X + n) % n], soft = (at(x, y) * 2 + at(x + 1, y) + at(x - 1, y) + at(x, y + 1) + at(x, y - 1)) / 6, wide = r[(y >> 3) * n + (x >> 3)]; a[y * n + x] = 255 * Math.min(1, Math.max(0, 0.5 + (soft - 0.5) * 1.5 + (wide - 0.5) * 0.12)); } gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, a); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); }

  const vao = gl.createVertexArray(), buffer = (kind, data) => { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, data, gl.STATIC_DRAW); return b; };
  gl.bindVertexArray(vao); buffer(gl.ELEMENT_ARRAY_BUFFER, D.index); buffer(gl.ARRAY_BUFFER, D.place); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
  buffer(gl.ARRAY_BUFFER, D.where); [[1, 2, 0], [2, 4, 4], [3, 1, 12]].forEach(([i, k, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, k, gl.UNSIGNED_SHORT, false, 16, o); });
  const glowVao = gl.createVertexArray(); gl.bindVertexArray(glowVao); buffer(gl.ARRAY_BUFFER, D.lamps); [0, 1, 2].forEach(i => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1); });

  /* the same street as loose points: strewn over its surfaces, more of them low down where you are. In every part they lie in no order, so any share of
     them is an even picture of it. 20 bytes each: place, place in the picture, page, size, a number of its own */
  const POINTS = 2000000, parts = head.parts, share = []; let all = 0;
  { const p = D.place, x = D.index; for (const q of parts) { const w = []; let s = 0; for (let i = q.from; i < q.from + q.n; i += 3) { const a = x[i] * 3, b = x[i + 1] * 3, c = x[i + 2] * 3, u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]], y = p[a + 1], area = 0.5 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); s += q.kind === 2 ? 0 : area * (y < 3.5 ? 1 : y < 6.5 ? 0.6 : 0.3) + 0.00002; w.push(s); } share.push({w, s}); all += s; } }
  const F = new Float32Array(POINTS * 5), U = new Uint16Array(F.buffer), B = new Uint8Array(F.buffer); let at = 0, seed = 7; const roll = () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  // (how bright the street is where: dark points are mostly left out, they would only hide what shines behind them)
  const small = [], fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); for (let l = 0; l < head.pages; l++) { gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, colour, 2, l); const b = new Uint8Array(Q * Q * 4); gl.readPixels(0, 0, Q, Q, gl.RGBA, gl.UNSIGNED_BYTE, b); small.push(b); } gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
  const pause = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  for (let j = 0; j < parts.length; j++) {
    const q = parts[j], {w, s} = share[j], k = Math.floor(2.6 * POINTS * s / all), x = D.index, p = D.place, e = D.where; q.dots = at;
    for (let i = 0; i < k && at < POINTS; i++) {
      const r = (i + roll()) / k * s; let lo = 0, hi = w.length - 1; while (lo < hi) { const m = lo + hi >> 1; if (w[m] < r) lo = m + 1; else hi = m; }
      let u = roll(), v = roll(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const t = q.from + lo * 3, a = x[t], b = x[t + 1], c = x[t + 2], g = 1 - u - v, X = e[a * 8] * g + e[b * 8] * u + e[c * 8] * v, Y = e[a * 8 + 1] * g + e[b * 8 + 1] * u + e[c * 8 + 1] * v, l = e[a * 8 + 6], tx = Math.min(Math.floor(X), e[a * 8 + 4] - 1), ty = Math.min(Math.floor(Y), e[a * 8 + 5] - 1);
      if (D.holes[l * Q * Q + (ty >> 2) * Q + (tx >> 2)] >> ((ty & 3) * 4 + (tx & 3)) & 1) continue;
      { const c = small[l], i4 = ((ty >> 2) * Q + (tx >> 2)) * 4, m = Math.max(c[i4], c[i4 + 1], c[i4 + 2]) / 255; if (roll() > 0.1 + 1.6 * m) continue; }
      const o = at * 5; for (let c2 = 0; c2 < 3; c2++) F[o + c2] = p[a * 3 + c2] * g + p[b * 3 + c2] * u + p[c * 3 + c2] * v; U[o * 2 + 6] = tx; U[o * 2 + 7] = ty; B[o * 4 + 16] = l; B[o * 4 + 17] = roll() * 256; B[o * 4 + 18] = roll() * 256; B[o * 4 + 19] = roll() * 256; at++;
    }
    q.dotn = at - q.dots;
    // (in no order: they came out piece by piece)
    for (let i = q.dotn - 1; i > 0; i--) { const h = Math.floor(roll() * (i + 1)), m = (q.dots + i) * 5, n2 = (q.dots + h) * 5; for (let c = 0; c < 5; c++) { const U32 = loadAlley.u32 && loadAlley.u32.buffer === F.buffer ? loadAlley.u32 : loadAlley.u32 = new Uint32Array(F.buffer), v = U32[m + c]; U32[m + c] = U32[n2 + c]; U32[n2 + c] = v; } }
    if (j % 6 === 0) { progress('Loading the alley', 0.9 + 0.1 * j / parts.length); await pause(); }
  }
  loadAlley.u32 = null;
  const dotVao = gl.createVertexArray(); gl.bindVertexArray(dotVao); buffer(gl.ARRAY_BUFFER, F.subarray(0, at * 5)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, false, 20, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, false, 20, 16);
  gl.bindVertexArray(null); progress('', 1);
  return {head, parts, street: head.street, air: a, tex: {colour, whose, holes, haze, levels, sky, grain}, vao, dotVao, glowVao, glows: D.lamps.length / 12, dots: at};
};
