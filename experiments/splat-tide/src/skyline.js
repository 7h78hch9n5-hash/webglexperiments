/* Splat Tide: a city of towers in fog at night, made entirely in code after a picture: seen from high up between the roofs, dark towers with a few lit
   windows stand in a teal mist that glows from the streets below. Nothing is loaded. The towers are built from rules; then the light of the streets, windows
   and signs is spread through the air round the towers (cells of 20 m), and that lights both the walls and the fog.

   It gives a store for SplatTide.createScene, like bamboo.js. One stretch of city, 100 long, joins itself end to end. One unit here is ten metres, y up; you
   fly along -z. The street grid lies askew to the way you fly (3 to 4), which still lets it repeat exactly. */
'use strict';
(() => {
  /* runs in a worker, so it uses nothing from outside. fine: the share of splats (1: all), TW: the width of the store's pictures */
  function skylineWorker(fine, TW, tell) {
    const {sin, cos, sqrt, abs, min, max, floor, round, hypot, PI, exp, log} = Math, TAU = 2 * PI;
    const LEN = 100, HALF = 78, EYE = 60, AC = 0.8, AS = 0.6;                               // one repeat; how far it reaches to either side; how high you fly; the grid's turn
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t, step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const dice = s => () => { s |= 0; s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    let rnd = dice(20261226); const some = (a, b) => a + (b - a) * rnd(), one = l => l[floor(rnd() * l.length)];
    const hash = (a, b, c) => { let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 1274126177) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
    const noise = (x, z, per) => { const s = per / LEN; x *= s; z *= s; const a = floor(x), c = floor(z); let u = x - a, w = z - c; u *= u * (3 - 2 * u); w *= w * (3 - 2 * w); const c0 = ((c % per) + per) % per, c1 = (c0 + 1) % per; return mix(mix(hash(a, per, c0), hash(a + 1, per, c0), u), mix(hash(a, per, c1), hash(a + 1, per, c1), u), w); };

    // ---------------------------------------------------------------- the splats: place, long direction, the way it faces, two half sizes, colour, kind
    const WALL = 0, LAMP = 1, GROUND = 2, TRIM = 3;      // (trim: thin things that only show from near; far off fewer of them are drawn)
    let cap = 1 << 21, n = 0, P = new Float32Array(cap * 3), D = new Int8Array(cap * 6), S = new Float32Array(cap * 2), A = new Uint8Array(cap * 3), K = new Uint8Array(cap);
    const put = (x, y, z, lx, ly, lz, nx, ny, nz, long, wide, r, g, b, k) => {
      if (n === cap) { cap = cap * 1.5 | 0; const grow = (a, m) => { const o = new a.constructor(cap * m); o.set(a); return o; }; P = grow(P, 3); D = grow(D, 6); S = grow(S, 2); A = grow(A, 3); K = grow(K, 1); }
      const i = n * 3, d = n * 6; z -= LEN * Math.ceil(z / LEN);
      P[i] = x; P[i + 1] = y; P[i + 2] = z; D[d] = lx * 127; D[d + 1] = ly * 127; D[d + 2] = lz * 127; D[d + 3] = nx * 127; D[d + 4] = ny * 127; D[d + 5] = nz * 127;
      S[n * 2] = long; S[n * 2 + 1] = wide; A[i] = 255 * sqrt(clamp(r, 0, 1)); A[i + 1] = 255 * sqrt(clamp(g, 0, 1)); A[i + 2] = 255 * sqrt(clamp(b, 0, 1)); K[n] = k; n++;
    };

    // ---------------------------------------------------------------- the air in cells: what is solid, what shines into it
    const V = 2, GX = 80, GY = 33, GZ = LEN / V, X0 = -GX * V / 2, NG = GX * GY * GZ, solid = new Uint8Array(NG), E = new Float32Array(NG * 3), wrap = k => ((k % GZ) + GZ) % GZ;
    const cell = (x, y, z) => { const a = floor((x - X0) / V), b = floor(y / V), c = wrap(floor(z / V)); return a < 0 || b < 0 || a >= GX || b >= GY ? -1 : a + GX * (c + GZ * b); };
    const shine = (x, y, z, c, k) => { const q = cell(x, y, z); if (q >= 0) for (let i = 0; i < 3; i++) E[q * 3 + i] += c[i] * k; };

    // ---------------------------------------------------------------- the parts of a tower. T: its middle and its turn; everything below is in its own directions
    const CYAN = [0.1, 0.72, 1], ICE = [0.5, 0.94, 1], BLUE = [0.04, 0.4, 1], WARM = [1, 0.42, 0.12], PINK = [1, 0.14, 0.4], VIOLET = [0.42, 0.14, 1], RED = [1, 0.1, 0.08], TEAL = [0.25, 0.85, 0.8];
    const tone = () => { const v = rnd(); return v < 0.42 ? CYAN : v < 0.62 ? ICE : v < 0.8 ? BLUE : v < 0.86 ? TEAL : v < 0.95 ? WARM : v < 0.98 ? PINK : VIOLET; };
    const at = (T, x, y, z, dx, dy, dz, nx, ny, nz, long, wide, c, v, k) => put(T.x + x * T.c - z * T.s, y, T.z + x * T.s + z * T.c, dx * T.c - dz * T.s, dy, dx * T.s + dz * T.c, nx * T.c - nz * T.s, ny, nx * T.s + nz * T.c, long, wide, c[0] * v, c[1] * v, c[2] * v, k);
    const glowAt = (T, x, y, z, c, k) => shine(T.x + x * T.c - z * T.s, y, T.z + x * T.s + z * T.c, c, k);
    const big = 1 / sqrt(fine), CONCRETE = [0.054, 0.1, 0.12], METAL = [0.075, 0.13, 0.16];
    // a plain side: tiles of about size g
    const plain = (T, ax, az, bx, bz, y0, y1, g, c) => { const l = hypot(bx - ax, bz - az); if (l < 0.02 || y1 - y0 < 0.02) return; const ux = (bx - ax) / l, uz = (bz - az) / l, i1 = max(1, round(l / g)), j1 = max(1, round((y1 - y0) / g)), a = l / i1, b = (y1 - y0) / j1;
      for (let j = 0; j < j1; j++) for (let i = 0; i < i1; i++) { const s = (i + 0.5) * a; at(T, ax + ux * s, y0 + (j + 0.5) * b, az + uz * s, ux, 0, uz, uz, 0, -ux, a * 0.52, b * 0.52, c, some(0.7, 1.2), WALL); } };
    const flat = (T, x0, z0, x1, z1, y, g, c, cut = 0) => { const i1 = max(1, round((x1 - x0) / g)), j1 = max(1, round((z1 - z0) / g)), a = (x1 - x0) / i1, b = (z1 - z0) / j1;
      for (let j = 0; j < j1; j++) for (let i = 0; i < i1; i++) { const x = x0 + (i + 0.5) * a, z = z0 + (j + 0.5) * b; if (cut && min(x - x0, x1 - x) + min(z - z0, z1 - z) < cut) continue; at(T, x, y, z, 1, 0, 0, 0, 1, 0, a * 0.54, b * 0.54, c, some(0.85, 1.12), WALL); } };
    const box = (T, x, z, w, d, y0, y1, g, c = METAL) => { const a = x - w / 2, b = x + w / 2, e = z - d / 2, f = z + d / 2; plain(T, a, e, b, e, y0, y1, g, c); plain(T, b, e, b, f, y0, y1, g, c); plain(T, b, f, a, f, y0, y1, g, c); plain(T, a, f, a, e, y0, y1, g, c); flat(T, a, e, b, f, y1, g, c); };
    const mast = (T, x, z, y0, h, r) => { const k = max(2, round(h / 0.3)); for (let i = 0; i < k; i++) { const t = (i + 0.5) / k; at(T, x, y0 + t * h, z, 0, 1, 0, 0, 0, 1, h / k * 0.6, r * (1.15 - t * 0.7), METAL, 0.5, WALL); at(T, x, y0 + t * h, z, 0, 1, 0, 1, 0, 0, h / k * 0.6, r * (1.15 - t * 0.7), METAL, 0.5, WALL); } if (rnd() < 0.3) { at(T, x, y0 + h, z, 1, 0, 0, 0, 0, 1, 0.045, 0.045, RED, 1, LAMP); glowAt(T, x, y0 + h, z, RED, 0.02); } };
    /* a side with floors: a band of wall and a band of glass for each, piers over them, and the windows that are lit. st: fh (a floor), rib (how much the walls
       catch the light, against the glass), busy (share of the blocks of windows that are lit), pier (between two piers, 0: none) */
    const side = (T, ax, az, bx, bz, y0, y1, st) => {
      const l = hypot(bx - ax, bz - az), B = st.bays; if (!T.near || !B || l < 2) return face(T, ax, az, bx, bz, y0, y1, st);
      // near the way you fly a side isn't flat: parts of it stand back or forward over its whole height. B: [share of the length, how far out], ...
      const ux = (bx - ax) / l, uz = (bz - az) / l; let s = 0, was = 0; const spot = (q, o) => [ax + ux * q + uz * o, az + uz * q - ux * o];
      for (let i = 0; i <= B.length; i++) { const [part, out] = B[i] || [0, 0], e = s + part * l; if (abs(out - was) > 0.01) { const p = spot(s, was), q = spot(s, out); plain(T, p[0], p[1], q[0], q[1], y0, y1, 0.24 * big, CONCRETE); }
        if (part) { const p = spot(s, out), q = spot(e, out); face(T, p[0], p[1], q[0], q[1], y0, y1, st); if (out > 0) for (let a = s + 0.12; a < e; a += 0.24) { const m = spot(a, out / 2); at(T, m[0], y1, m[1], ux, 0, uz, 0, 1, 0, 0.13, out * 0.55, METAL, 1, WALL); } } s = e; was = out; }
    };
    const face = (T, ax, az, bx, bz, y0, y1, st) => {
      const l = hypot(bx - ax, bz - az); if (l < 0.15) return; const ux = (bx - ax) / l, uz = (bz - az) / l, nx = uz, nz = -ux, id = floor(rnd() * 1e6), near = T.near;
      const on = (s, y, o, dx, dy, long, wide, c, v, k) => at(T, ax + ux * s + nx * o, y, az + uz * s + nz * o, ux * dx, dy, uz * dx, nx, 0, nz, long, wide, c, v, k);
      const LOW = 9; let y = y0, f = 0;
      while (y < y1 - 0.05) {
        const deep = y < LOW, h = min(deep ? st.fh * 3 : st.fh, y1 - y), m = max(1, round(l / ((deep ? 1.1 : near ? 0.24 : 0.34) * big))), a = l / m, dirt = 0.8 + 0.4 * hash(id, f, 5);
        for (let i = 0; i < m; i++) { const s = (i + 0.5) * a, v = dirt * some(0.85, 1.15); if (deep) { on(s, y + h * 0.5, 0, 1, 0, a * 0.52, h * 0.5, CONCRETE, v, WALL); continue; }
          on(s, y + h * 0.27, 0.02, 1, 0, a * 0.52, h * 0.24, CONCRETE, v * st.rib, WALL); on(s, y + h * 0.74, 0, 1, 0, a * 0.52, h * 0.25, [0.035, 0.06, 0.085], v, WALL); }
        // near by: a ledge under every row of windows, and the bars between the panes
        if (near && !deep && y > 14) { const k = max(1, round(l / (0.42 * big))), e = l / k; for (let i = 0; i < k; i++) at(T, ax + ux * (i + 0.5) * e + nx * 0.05, y + h * 0.5, az + uz * (i + 0.5) * e + nz * 0.05, ux, 0, uz, nx * 0.3, 0.95, nz * 0.3, e * 0.51, 0.045, CONCRETE, dirt * some(1.1, 1.7), TRIM);
          if (fine > 0.9 && y > 20) { const k = max(1, round(l / 0.31)), e = l / k; for (let i = 0; i <= k; i++) on(i * e, y + h * 0.75, 0.035, 0, 1, h * 0.25, 0.014, CONCRETE, dirt * 1.3, TRIM); } }
        y += h; f++;
      }
      if (st.pier) for (let i = 0, m = max(1, round(l / st.pier)); i <= m; i++) { const s = clamp(i * l / m, 0.05, l - 0.05), from = max(y0, LOW), k = max(1, round((y1 - from) / 0.7)); if (y1 > from) for (let j = 0; j < k; j++) on(s, from + (j + 0.5) * (y1 - from) / k, 0.07, 0, 1, (y1 - from) / k * 0.55, 0.045, CONCRETE, i % m ? 0.75 : 1.2, WALL); }
      // the windows: in blocks that belong together, a few on their own, and now and then a whole row
      const cw = near ? 0.103 : 0.155, cols = floor(l / cw), rows = floor((y1 - y0) / st.fh), bw = floor(some(4, 11) * (near ? 1.5 : 1)), bh = floor(some(1.5, 6)), first = max(0, Math.ceil((LOW - 4 - y0) / st.fh));
      for (let j = first; j < rows; j++) {
        const yy = y0 + (j + 0.74) * st.fh, row = hash(id, j, 77);
        if (row < 0.03) { const c = row < 0.02 ? one([CYAN, ICE, CYAN, WARM]) : one([PINK, VIOLET, WARM]), s0 = rnd() * l * 0.6, s1 = min(l, s0 + some(0.6, 3.2)); for (let s = s0; s < s1; s += 0.3) on(min(s + 0.15, l - 0.1), yy, 0.1, 1, 0, 0.17, 0.028, c, some(0.55, 1.1), LAMP); glowAt(T, ax + ux * (s0 + s1) / 2 + nx * 1.6, yy, az + uz * (s0 + s1) / 2 + nz * 1.6, c, 0.02 * (s1 - s0)); }
        for (let i = 0; i < cols; i++) {
          const b0 = floor((i + 3 * hash(id, floor(j / bh), 9) * bw) / bw), b1 = floor(j / bh), h = hash(id + b0 * 31, b1, 3), lit = h < st.busy, q = rnd(); if (q > (lit ? (near ? 0.62 : 0.74) : near ? 0.018 : 0.034)) continue;
          const pick = hash(id + b0, b1, 8), c = !lit ? tone() : pick < 0.5 ? CYAN : pick < 0.68 ? ICE : pick < 0.84 ? BLUE : pick < 0.93 ? WARM : pick < 0.97 ? PINK : VIOLET, v = lit ? mix(near ? 0.45 : 0.3, near ? 1.7 : 1.35, hash(id + b0, b1, 21)) * some(0.6, 1.15) : rnd() ** 2 * 0.9 + 0.1;
          on((i + 0.5) * cw, yy, near ? 0.06 : 0.09, 1, 0, near ? 0.04 : 0.078, near ? rnd() < 0.25 ? 0.022 : 0.05 : 0.042, rnd() < (near ? 0.45 : 0.3) ? c.map(e => mix(e, 1, 0.5)) : c, v, LAMP); if (lit && q < (near ? 0.08 : 0.12)) glowAt(T, ax + ux * i * cw + nx * 1.6, yy, az + uz * i * cw + nz * 1.6, c, 0.012 * v);
        }
      }
    };
    // a lit sign on a side: a few bright bars close together
    const sign = (T, ax, az, bx, bz, y, w, h, c, k = 1) => { const l = hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l, nx = uz, nz = -ux, s0 = some(0.3, max(0.35, l - w - 0.3)), bars = max(1, round(h / 0.2));
      for (let j = 0; j < bars; j++) for (let s = 0; s < w; s += 0.2) if (rnd() < 0.86) { const q = s0 + s + 0.1; at(T, ax + ux * q + nx * 0.13, y + j * 0.2, az + uz * q + nz * 0.13, ux, 0, uz, nx, 0, nz, 0.12, 0.05, rnd() < 0.35 ? c.map(v => mix(v, 1, 0.55)) : c, some(0.75, 1.1), LAMP); }
      glowAt(T, ax + ux * (s0 + w / 2) + nx * 1.7, y + h / 2, az + uz * (s0 + w / 2) + nz * 1.7, c, 0.13 * w * max(h, 0.35) * k); };
    // a neon bar along the edge of a roof
    const neon = (T, ax, az, bx, bz, y, c) => { const l = hypot(bx - ax, bz - az), m = round(l / 0.16), ux = (bx - ax) / l, uz = (bz - az) / l; for (let j = 0; j < 2; j++) for (let i = 0; i < m; i++) at(T, ax + ux * (i + 0.5) * l / m + uz * 0.12, y + j * 0.32, az + uz * (i + 0.5) * l / m - ux * 0.12, ux, 0, uz, uz * 0.7, 0.7, -ux * 0.7, 0.115, 0.07, rnd() < 0.4 ? c.map(v => mix(v, 1, 0.5)) : c, 1, LAMP); glowAt(T, (ax + bx) / 2, y + 2.4, (az + bz) / 2, c, 0.1 * l); };

    // how the sides of a tower are divided: the same from both ends
    const bay = () => { const q = rnd(), a = some(0.12, 0.26), b = some(0.1, 0.2), i = -some(0.18, 0.42), o = some(0.06, 0.12); return q < 0.3 ? [[a, 0], [1 - 2 * a, i], [a, 0]] : q < 0.55 ? [[0.5 - b / 2, 0], [b, i], [0.5 - b / 2, 0]] : q < 0.8 ? [[a, 0], [b / 2, i], [1 - 2 * a - b, o], [b / 2, i], [a, 0]] : q < 0.92 ? [[b / 2, i], [1 - b, 0], [b / 2, i]] : null; };
    const pipe = (T, x0, z0, x1, z1, y, r) => { const l = hypot(x1 - x0, z1 - z0), k = max(1, round(l / 0.4)), dx = (x1 - x0) / l, dz = (z1 - z0) / l; for (let i = 0; i < k; i++) { const t = (i + 0.5) / k, a = x0 + (x1 - x0) * t, b = z0 + (z1 - z0) * t; at(T, a, y + r, b, dx, 0, dz, 0, 1, 0, l / k * 0.52, r, METAL, 1.5, WALL); at(T, a, y, b, dx, 0, dz, dz, 0, -dx, l / k * 0.52, r, METAL, 0.8, WALL); } };
    // what stands on the roof of a tower near by: rows of cooling units, ducts, a tank or two, a railing, a mast of struts
    const plant = (T, a, e, b, f, y, cut) => { const W = b - a, Q = f - e, inX = (m = 0.3) => some(a + cut + m, b - cut - m), inZ = (m = 0.3) => some(e + cut + m, f - cut - m); if (W < 1.6 || Q < 1.6) return;
      for (let k = 0; k < 3; k++) { const x = inX(0.6), z = inZ(0.6), nx = floor(some(2, 6)), nz = floor(some(1, 3)), h = some(0.14, 0.26); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const u = x + i * 0.27, v = z + j * 0.3; if (u > b - cut - 0.15 || v > f - cut - 0.15) continue; box(T, u, v, 0.2, 0.22, y, y + h, 0.11); at(T, u, y + h + 0.012, v, 1, 0, 0, 0, 1, 0, 0.065, 0.065, [0.02, 0.03, 0.04], 1, WALL); } }
      for (let k = 0; k < 5; k++) { const x = inX(), z = inZ(), l = some(0.6, 2.2); if (k & 1) pipe(T, x, z, min(b - 0.2, x + l), z, y + 0.12, some(0.03, 0.07)); else pipe(T, x, z, x, min(f - 0.2, z + l), y + 0.12, some(0.03, 0.07)); }
      for (let k = 0; k < 2; k++) if (rnd() < 0.6) { const x = inX(0.5), z = inZ(0.5), r = some(0.16, 0.3), h = some(0.4, 0.75); for (let i = 0; i < 10; i++) { const t = i / 10 * TAU; for (let j = 0; j < 4; j++) at(T, x + cos(t) * r, y + 0.2 + (j + 0.5) * h / 4, z + sin(t) * r, -sin(t), 0, cos(t), cos(t), 0, sin(t), r * 0.33, h * 0.13, METAL, j === 3 ? 1.3 : 0.9, WALL); } for (let i = 0; i < 6; i++) { const t = i / 6 * TAU; at(T, x + cos(t) * r * 0.5, y + 0.22 + h, z + sin(t) * r * 0.5, 1, 0, 0, 0, 1, 0, r * 0.5, r * 0.5, METAL, 1.2, WALL); } }
      const rail = (x0, z0, x1, z1) => { const l = hypot(x1 - x0, z1 - z0), k = max(1, round(l / 0.35)), dx = (x1 - x0) / l, dz = (z1 - z0) / l; for (let i = 0; i < k; i++) { const t = (i + 0.5) / k, u = x0 + (x1 - x0) * t, v = z0 + (z1 - z0) * t; for (const h of [0.34, 0.44]) at(T, u, y + h, v, dx, 0, dz, dz, 0, -dx, l / k * 0.52, 0.008, METAL, 1.6, TRIM); at(T, u, y + 0.33, v, 0, 1, 0, dz, 0, -dx, 0.11, 0.009, METAL, 1.6, TRIM); } };
      rail(a + cut, e, b - cut, e); rail(b, e + cut, b, f - cut); rail(b - cut, f, a + cut, f); rail(a, f - cut, a, e + cut);
      if (rnd() < 0.5) { const x = inX(0.4), z = inZ(0.4), h = some(1.6, 4), r = 0.13, k = round(h / 0.26); for (let i = 0; i < k; i++) { const t = 1 - 0.7 * i / k, y0 = y + i * h / k; for (const [u, v, p, q] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) { at(T, x + u * r * t, y0 + h / k / 2, z + v * r * t, 0, 1, 0, 0, 0, 1, h / k * 0.52, 0.016, METAL, 0.8, WALL); const dx = (p - u) * r * t, dz = (q - v) * r * t, l = hypot(dx, dz, h / k); at(T, x + u * r * t + dx / 2, y0 + h / k / 2, z + v * r * t + dz / 2, dx / l, h / k / l, dz / l, dz / l, 0, -dx / l, l * 0.5, 0.01, METAL, 0.8, WALL); } } at(T, x, y + h + 0.05, z, 1, 0, 0, 0, 0, 1, 0.045, 0.045, RED, 1, LAMP); glowAt(T, x, y + h, z, RED, 0.02); }
    };

    const blocks = [];
    /* a tower: w by d, h high to its main roof. o: tiers (how many steps back it takes near the top), cut (its corners cut off), spire, neon, busy, signs */
    function tower(x, z, w, d, h, o = {}) {
      const keep = rnd; rnd = dice(floor(x * 91) * 7919 + floor(z * 91)); const NEAR = abs(x) < 21, T = {x, z, c: AC, s: AS, near: NEAR}, st = {bays: NEAR ? bay() : null, fh: o.fh || some(0.3, 0.4), rib: o.rib || one([0.9, 1.2, 1.8, 3]), busy: o.busy == null ? some(0.03, 0.16) : o.busy, pier: rnd() < 0.7 ? some(0.7, 2) : 0}, tiers = o.tiers == null ? floor(some(0, 3.6)) : o.tiers; blocks.push({x, z, r: hypot(w, d) / 2, w, d, h: h + (o.spire ? o.spire[3] : o.peak || 0)});
      let W = w, Q = d, y0 = 0, ox = 0, oz = 0; const top = h, cut0 = o.cut == null ? (rnd() < 0.4 ? some(0.25, 0.7) : 0) : o.cut;
      for (let t = tiers; t >= 0; t--) {
        const y1 = t ? top - t * some(0.8, 1.9) - (t === tiers ? some(0, 3) : 0) : top, yy = max(y0 + 0.5, y1), cut = min(cut0, W / 3, Q / 3), a = ox - W / 2, b = ox + W / 2, e = oz - Q / 2, f = oz + Q / 2;
        const ring = cut ? [[a + cut, e], [b - cut, e], [b, e + cut], [b, f - cut], [b - cut, f], [a + cut, f], [a, f - cut], [a, e + cut]] : [[a, e], [b, e], [b, f], [a, f]];
        ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], l = hypot(q[0] - p[0], q[1] - p[1]); side(T, p[0], p[1], q[0], q[1], y0, yy, st); plain(T, p[0], p[1], q[0], q[1], yy, yy + 0.22, 0.24 * big, METAL);
          if (l > 2 && yy > 12) for (let k = 0; k < 2; k++) if (rnd() < (o.signs == null ? 0.13 : o.signs)) sign(T, p[0], p[1], q[0], q[1], some(max(y0, yy * 0.3), yy - 1.4), some(0.6, min(2.4, l * 0.5)), some(0.2, 0.85), one([PINK, PINK, VIOLET, CYAN, CYAN, ICE, WARM, RED])); });
        flat(T, a, e, b, f, yy, 0.3 * big, [0.05, 0.075, 0.09], cut);
        if (yy > 7) { // what stands on a roof: along its edge where the next step begins, all over it at the top
          for (let i = 0, m = round((t ? 7 : 12) * (W * Q / 30) * fine + 2); i < m; i++) { const bw = some(0.25, t ? 0.7 : NEAR ? 1.1 : 1.5), bd = some(0.25, t ? 0.7 : NEAR ? 1.1 : 1.5), edge = t && rnd() < 0.9, px = edge && i & 1 ? (rnd() < 0.5 ? a + bw / 2 + 0.1 : b - bw / 2 - 0.1) : some(a + cut + bw / 2, b - cut - bw / 2), pz = edge && !(i & 1) ? (rnd() < 0.5 ? e + bd / 2 + 0.1 : f - bd / 2 - 0.1) : some(e + cut + bd / 2, f - cut - bd / 2);
            box(T, px, pz, bw, bd, yy, yy + some(0.2, t ? 0.7 : 1.1) * (rnd() < 0.2 ? 2 : 1), 0.2 * big); if (rnd() < 0.2) at(T, px, yy + 0.6, pz, 1, 0, 0, 0, 1, 0, 0.07, 0.07, tone(), some(0.5, 1), LAMP); }
          for (let i = 0; i < (t ? 1 : 4); i++) if (rnd() < 0.55) mast(T, some(a + 0.3, b - 0.3), some(e + 0.3, f - 0.3), yy, some(0.8, 3), some(0.018, 0.035));
          if (NEAR && !t) plant(T, a, e, b, f, yy, cut);
          if (!t && (o.neon || (h > 24 && rnd() < 0.05))) { const c = o.neon || one([RED, PINK, RED, WARM, CYAN]); neon(T, a + W * 0.2, f + 0.05, b - W * 0.15, f + 0.05, yy + 0.5, c); neon(T, a - 0.05, e + Q * 0.2, a - 0.05, f - Q * 0.25, yy + 0.5, c); }
        }
        y0 = yy; if (t) { const less = some(0.5, 1.3); ox += some(-0.25, 0.25) * less; oz += some(-0.25, 0.25) * less; W -= less; Q -= some(0.5, 1.3); }
      }
      if (o.spire) { const [sx, sz, sw, sh] = o.spire, U = {fh: 0.3, rib: 1, busy: 0.16, pier: 0.5}; let q = sw / 2, y = top, k = 3; for (let i = 0; i < k; i++) { const y1 = y + sh / k; for (const [p0, p1, p2, p3] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) side(T, sx + p0 * q, sz + p1 * q, sx + p2 * q, sz + p3 * q, y, y1, U); flat(T, sx - q, sz - q, sx + q, sz + q, y1, 0.3 * big, METAL); y = y1; q *= 0.84; } for (let i = 0; i < 7; i++) { box(T, sx + some(-q, q), sz + some(-q, q), 0.3, 0.3, y, y + some(0.15, 0.5), 0.22 * big); } for (let i = 0; i < 4; i++) mast(T, sx + some(-q, q), sz + some(-q, q), y, some(1.2, 4), 0.03); }
      if (o.peak) { const m = round(o.peak / 0.22); for (let i = 0; i < m; i++) { const q = (1 - (i + 0.5) / m) * W * 0.36; for (const [p0, p1, p2, p3] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) plain(T, ox + p0 * q, oz + p1 * q, ox + p2 * q, oz + p3 * q, top + i * 0.22, top + i * 0.22 + 0.24, 0.3 * big, METAL); } mast(T, ox, oz, top + o.peak, 2.4, 0.035); }
      // its room in the air
      for (let a = -w / 2 + 0.5; a < w / 2; a += 0.9) for (let b = -d / 2 + 0.5; b < d / 2; b += 0.9) for (let y = 1; y < h; y += V) { const q = cell(x + a * AC - b * AS, y, z + a * AS + b * AC); if (q >= 0) solid[q] = 1; }
      rnd = keep;
    }

    // ---------------------------------------------------------------- the city. First the towers you see as it opens, placed as in the picture
    tell('Building the towers…', 0);
    const first = [
      [-6.2, -35, 4.6, 5.2, 28, {tiers: 2, cut: 0.3, rib: 0.8, busy: 0.3, signs: 0.85}], [0.2, -46.5, 6.4, 6.2, 25, {tiers: 2, cut: 0.35, rib: 2.4, peak: 1.2, busy: 0.16, signs: 0.3}],
      [-9, -59, 5.4, 6, 34, {tiers: 2, cut: 0, rib: 1, spire: [-1.2, 1.4, 2.1, 7.5], busy: 0.2, signs: 0.5}], [15.2, -53, 5.6, 7, 33, {tiers: 1, cut: 0.6, rib: 2.4, busy: 0.24, signs: 0.9}],
      [10.4, -29, 5.4, 6, 33, {tiers: 3, cut: 0.4, rib: 0.7, busy: 0.26, signs: 0.85}], [7.2, -87, 7, 7, 27, {tiers: 1, cut: 0, rib: 1}], [0, -116, 6, 6, 30, {tiers: 1, neon: RED}], [19, -84, 5, 6, 37, {tiers: 1, neon: RED}],
      [7.6, -49.5, 3.4, 3.4, 7, {tiers: 0, cut: 0, peak: 1.2}], [-18, -66, 5, 6, 27, {tiers: 2, rib: 2.4, busy: 0.14}], [-2.5, -74, 6, 5, 23, {tiers: 2}], [-14, -92, 5, 5, 31, {tiers: 2, busy: 0.12}]];
    for (const t of first) tower(...t);
    const clear = (x, z, r) => { for (const b of blocks) { let dz = abs(b.z - z) % LEN; dz = min(dz, LEN - dz); if (hypot(b.x - x, dz) < b.r + r) return false; } return true; }, all = [];
    for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) { const x = 10 * (i * AC - j * AS), z = 10 * (i * AS + j * AC); if (abs(x) < HALF - 5 && z <= 0 && z > -LEN + 1e-6) all.push([x, z]); }
    all.forEach(([x, z], i) => { const w = some(4.6, 7.2), d = some(4.6, 7.2), tall = noise(x + 300, z, 6), h = clamp(10 + 30 * tall * some(0.6, 1.15) + (rnd() < 0.12 ? some(4, 12) : 0), 6, abs(x) < 9 ? 38 : 47); const near = z < -12 && z > -56 && abs(x) < 14; if (!near && clear(x, z, hypot(w, d) / 2 * 0.82)) tower(x, z, w, d, h); else for (let t = 0; t < 6; t++) { const q = some(2.4, 4), a = x + some(-4, 4), b = z + some(-4, 4); if (clear(a, b, q * 0.72)) { tower(a, b, q, q, near ? some(4, 9) : some(5, 17), {signs: 0.1}); break; } } if (!(i % 8)) tell('Building the towers…', 0.5 * i / all.length); });

    // the ground, and the lights along the streets
    for (let j = 0; j < 62; j++) for (let i = 0; i < 96; i++) put(-HALF + (i + 0.5) * 2 * HALF / 96, 0, -(j + 0.5) * LEN / 62, 1, 0, 0, 0, 1, 0, 0.9, 0.9, 0.05, 0.07, 0.09, GROUND);
    const heat = (x, z) => { let dz = abs(((z + 62) % LEN + LEN * 1.5) % LEN - LEN / 2); return 0.04 + 1.5 * step(0.56, 0.86, noise(x + 200, z, 9)) * (dz < 26 && abs(x) < 24 ? 0.2 : 1) + 0.8 * exp(-((x - 8.5) ** 2 + dz * dz) / 26) + 1.7 * exp(-((x - 10) ** 2 + (dz - 13) ** 2) / 26) * (z < -62 ? 1 : 0); };
    for (let i = 0; i < 26000 * fine; i++) { const x = some(-HALF, HALF), z = some(-LEN, 0), a = x * AC + z * AS, b = -x * AS + z * AC, fa = abs(((a / 10 % 1) + 1) % 1 - 0.5), fb = abs(((b / 10 % 1) + 1) % 1 - 0.5), way = fa < fb ? 1 : 0; if (min(fa, fb) > 0.1) continue; const q = cell(x, 1, z); if (q < 0 || solid[q]) continue; const c = rnd() < 0.55 ? ICE : rnd() < 0.6 ? WARM : one([CYAN, PINK, RED]); put(x, some(0.1, 0.7), z, way ? -AS : AC, 0, way ? AC : AS, 0, 1, 0, some(0.06, 0.3), 0.05, ...c, LAMP); }
    for (let c = 0; c < GZ; c++) for (let a = 0; a < GX; a++) { const x = X0 + (a + 0.5) * V, z = (c + 0.5) * V - LEN, h = heat(x, z), t = noise(x + 90, z + 13, 7), k = t > 0.86 ? [0.8, 0.6, 0.6] : t < 0.12 ? [0.6, 0.6, 1] : [0.3, 0.86, 1]; for (let y = 0; y < 10; y++) { const q = a + GX * (wrap(c) + GZ * y), up = y < 2 ? 1 : h > 1 ? 0.42 * (1 - y / 10) : 0; if (!solid[q]) for (let i = 0; i < 3; i++) E[q * 3 + i] += k[i] * h * up * 0.15; } }

    // ---------------------------------------------------------------- the light spreads through the air, round the towers
    tell('Lighting the fog…', 0.55);
    let L = new Float32Array(NG * 3), M = new Float32Array(NG * 3); const ROW = GX, LAY = GX * GZ, KEEP = 0.984;
    for (let t = 0; t < 90; t++) { for (let y = 0; y < GY; y++) for (let z = 0; z < GZ; z++) for (let x = 0; x < GX; x++) { const q = x + ROW * z + LAY * y; if (solid[q]) continue; let r = 0, g = 0, b = 0; const zm = q + (z ? -ROW : ROW * (GZ - 1)), zp = q + (z < GZ - 1 ? ROW : -ROW * (GZ - 1));
      for (let k = 0; k < 6; k++) { let p = k === 0 ? (x ? q - 1 : -1) : k === 1 ? (x < GX - 1 ? q + 1 : -1) : k === 2 ? (y ? q - LAY : q) : k === 3 ? (y < GY - 1 ? q + LAY : -1) : k === 4 ? zm : zp; if (p < 0) continue; if (solid[p]) { r += 0.8 * L[q * 3]; g += 0.86 * L[q * 3 + 1]; b += 0.9 * L[q * 3 + 2]; continue; } p *= 3; r += L[p]; g += L[p + 1]; b += L[p + 2]; }
      const o = q * 3; M[o] = E[o] + KEEP * r / 6; M[o + 1] = E[o + 1] + KEEP * g / 6; M[o + 2] = E[o + 2] + KEEP * b / 6; } [L, M] = [M, L]; if (!(t % 15)) tell('Lighting the fog…', 0.55 + 0.2 * t / 90); }
    // inside the towers the light beside them is carried on, so that reading between cells never finds the dark in there
    const full = solid.slice(); for (let t = 0; t < 4; t++) { const add = []; for (let y = 0; y < GY; y++) for (let z = 0; z < GZ; z++) for (let x = 0; x < GX; x++) { const q = x + ROW * z + LAY * y; if (!full[q]) continue; let m = 0, r = 0, g = 0, b = 0; for (const p of [x ? q - 1 : q, x < GX - 1 ? q + 1 : q, y < GY - 1 ? q + LAY : q, x + ROW * wrap(z - 1) + LAY * y, x + ROW * wrap(z + 1) + LAY * y]) if (!full[p]) { m++; r += L[p * 3]; g += L[p * 3 + 1]; b += L[p * 3 + 2]; } if (m) add.push(q, r / m, g / m, b / m); } for (let i = 0; i < add.length; i += 4) { full[add[i]] = 0; for (let k = 0; k < 3; k++) L[add[i] * 3 + k] = add[i + 1 + k]; } }
    const lit = [0, 0, 0], read = (x, y, z) => { const a = clamp((x - X0) / V - 0.5, 0, GX - 1.01), b = clamp(y / V - 0.5, 0, GY - 1.01), c = z / V - 0.5, i = floor(a), j = floor(b), k = floor(c), u = a - i, v = b - j, w = c - k, k0 = wrap(k) * ROW, k1 = wrap(k + 1) * ROW, l0 = j * LAY, l1 = l0 + LAY;
      for (let q = 0; q < 3; q++) lit[q] = ((L[(l0 + k0 + i) * 3 + q] * (1 - u) + L[(l0 + k0 + i + 1) * 3 + q] * u) * (1 - v) + (L[(l1 + k0 + i) * 3 + q] * (1 - u) + L[(l1 + k0 + i + 1) * 3 + q] * u) * v) * (1 - w) + ((L[(l0 + k1 + i) * 3 + q] * (1 - u) + L[(l0 + k1 + i + 1) * 3 + q] * u) * (1 - v) + (L[(l1 + k1 + i) * 3 + q] * (1 - u) + L[(l1 + k1 + i + 1) * 3 + q] * u) * v) * w; return lit; };

    // ---------------------------------------------------------------- finished: lit, and laid out as SplatTide.makeStore does
    tell('Placing the splats…', 0.78);
    const h = Math.ceil(n / TW), t0 = new Float32Array(TW * h * 4), t1 = new Uint8Array(TW * h * 4), t2 = new Uint8Array(TW * h * 4), tag = new Uint8Array(n), to = new Uint32Array(n), r2 = dice(3); for (let i = 0; i < n; i++) to[i] = i; for (let i = n - 1; i > 0; i--) { const j = floor(r2() * (i + 1)), v = to[i]; to[i] = to[j]; to[j] = v; }
    const film = v => { v = max(0, v); return clamp(v * (2.51 * v + 0.03) / (v * (2.43 * v + 0.59) + 0.14), 0, 1) ** (1 / 2.2); }, code = v => clamp(round((log(max(v, 1e-5)) + 10) * 16), 0, 255);
    for (let i = 0; i < n; i++) {
      const o = i * 3, d = i * 6, q = to[i] * 4, kind = K[i], x = P[o], y = P[o + 1], z = P[o + 2]; let r = (A[o] / 255) ** 2, g = (A[o + 1] / 255) ** 2, b = (A[o + 2] / 255) ** 2;
      let lx = D[d] / 127, ly = D[d + 1] / 127, lz = D[d + 2] / 127, nx = D[d + 3] / 127, ny = D[d + 4] / 127, nz = D[d + 5] / 127, l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const dt = lx * nx + ly * ny + lz * nz; lx -= dt * nx; ly -= dt * ny; lz -= dt * nz; l = hypot(lx, ly, lz) || 1; lx /= l; ly /= l; lz /= l;
      if (kind === LAMP) { r = r ** (1 / 2.2); g = g ** (1 / 2.2); b = b ** (1 / 2.2); }
      else { const c = read(x + nx * 2, y + ny, z + nz * 2), up = 0.03 + 0.05 * max(0, ny), m = 1 / (1 + 0.9 * max(c[0], c[1], c[2])); for (let k = 0; k < 3; k++) c[k] *= m; r = film(r * (c[0] * 2.3 + up * 0.7)); g = film(g * (c[1] * 2.3 + up * 1.5)); b = film(b * (c[2] * 2.3 + up * 2.2)); }
      t2[q] = 255 * clamp(r, 0, 1); t2[q + 1] = 255 * clamp(g, 0, 1); t2[q + 2] = 255 * clamp(b, 0, 1); t2[q + 3] = kind === LAMP ? 253 : kind === TRIM ? 255 : 252;                              // (253: it shines, and is seen farther through the fog; veiled() in engine.js)
      const a = S[i * 2], w = S[i * 2 + 1]; t0[q] = x; t0[q + 1] = y; t0[q + 2] = z; t0[q + 3] = code(a) + 256 * code(w); t1[q] = code(min(0.012, w * 0.2));
      const mx = ny * lz - nz * ly, my = nz * lx - nx * lz, mz = nx * ly - ny * lx, tr = lx + my + nz; let qw, qx, qy, qz;
      if (tr > 0) { const s = sqrt(tr + 1) * 2; qw = s / 4; qx = (mz - ny) / s; qy = (nx - lz) / s; qz = (ly - mx) / s; } else if (lx > my && lx > nz) { const s = sqrt(1 + lx - my - nz) * 2; qw = (mz - ny) / s; qx = s / 4; qy = (mx + ly) / s; qz = (nx + lz) / s; } else if (my > nz) { const s = sqrt(1 + my - lx - nz) * 2; qw = (nx - lz) / s; qx = (mx + ly) / s; qy = s / 4; qz = (ny + mz) / s; } else { const s = sqrt(1 + nz - lx - my) * 2; qw = (ly - mx) / s; qx = (nx + lz) / s; qy = (ny + mz) / s; qz = s / 4; }
      if (qw < 0) { qx = -qx; qy = -qy; qz = -qz; } t1[q + 1] = round(qx * 127.5 + 127.5); t1[q + 2] = round(qy * 127.5 + 127.5); t1[q + 3] = round(qz * 127.5 + 127.5); tag[to[i]] = kind === GROUND ? 1 : 0;
    }
    /* the fog: its colour in every cell (as it will look on the screen) and how thick it hangs there; a cell more at both ends, where the repeats meet */
    tell('Placing the splats…', 0.95);
    const nz = GZ + 2, data = new Float32Array(GX * GY * nz * 4);
    for (let z = 0; z < nz; z++) for (let y = 0; y < GY; y++) for (let x = 0; x < GX; x++) { const q = x + ROW * wrap(z - 1) + LAY * y, o = (x + GX * (y + GY * z)) * 4, Y = (y + 0.5) * V, k = step(14, 58, Y), c = [mix(0.085, 0.09, k), mix(0.31, 0.25, k), mix(0.58, 0.48, k)], m = 1 / (1 + 0.75 * max(L[q * 3], L[q * 3 + 1], L[q * 3 + 2]));
      for (let i = 0; i < 3; i++) data[o + i] = film(c[i] + L[q * 3 + i] * m * [0.5, 0.9, 1.35][i]);
      data[o + 3] = 0.004 + 0.034 * (1 - step(30, 60, Y)) + 0.022 * exp(-Y / 9); }
    if (typeof process !== 'undefined') console.log('towers', blocks.length, 'splats', n, 'lamps', K.subarray(0, n).reduce((a, k) => a + (k === LAMP), 0));
    const path = []; for (let z = 0; z >= -LEN; z -= 1) path.push([0, z]);
    return {n, h, t0, t1, t2, floor: tag, plots: Float32Array.from(blocks.flatMap((b, i) => [i, b.x, b.z, b.w / 2, b.d / 2, AC, AS, 0, b.h])), air: {mist: true, nx: GX, ny: GY, nz, x: X0, y: 0, z: -LEN - V, sx: V, sy: V, sz: V, along: [0, 0, -LEN], reach: 190, data},
      cam: [0, EYE, -0.5], yaw: 0, pitch: -0.58, unit: 2, floorY: 0, skyAt: 1000, thin: fine < 0.9 ? 26 : 40, crisp: 2, dry: true, fly: true, sight: 125, always: true, loop: {a: {x: 0, y: 0, z: 0, yaw: 0}, b: {x: 0, y: 0, z: -LEN, yaw: 0}, path}};
  }

  function makeSkyline(progress = () => {}) {
    const small = matchMedia('(pointer:coarse)').matches, code = `const make = ${skylineWorker}; onmessage = e => { try { const s = make(e.data.fine, e.data.TW, (t, k) => postMessage({t, k})); postMessage({s}, [s.t0.buffer, s.t1.buffer, s.t2.buffer, s.floor.buffer, s.air.data.buffer]); } catch (x) { postMessage({bad: String(x && x.message || x)}); } };`;
    const url = URL.createObjectURL(new Blob([code], {type: 'text/javascript'})), w = new Worker(url), no = m => new Error('The city couldn\'t be built: ' + (m || 'no memory'));
    return new Promise((yes, fail) => { w.onmessage = e => { const m = e.data; if (m.t) progress(m.t, m.k); else if (m.s) yes(m.s); else fail(no(m.bad)); }; w.onerror = e => fail(no(e.message)); w.postMessage({fine: small ? 0.55 : 1, TW: SplatTide.makeStore(1).t0.length / 4}); }).finally(() => { w.terminate(); URL.revokeObjectURL(url); });
  }
  Object.assign(globalThis.SplatTide = globalThis.SplatTide || {}, {makeSkyline, skylineWorker});
})();
