/* Splat Tide: sand dunes made entirely in code, after two photographs: great smooth dunes that the wind has drawn up into one hard, winding edge, one side in
   the last sun and the other already in shadow. Nothing is loaded.

   The shape follows what wind does to sand. It blows from the left: sand is pushed up a long, smooth slope to a crest, falls over it, and comes to rest at the
   steepest slope loose sand can keep. So each dune is a crest line (crests), a slope that rises to it (rising), and behind it, from every point of the crest, a
   cone of sand at that one angle; the highest of the cones is the slip face (height). The two meet in an edge as sharp as the splats can draw it, which is why the
   splats grow ever finer toward it. Smaller dunes ride on the large ones, and ripples on everything.

   Then the light: a low sun, followed over the whole land for its long shadows, the sky, and the warm light that sunlit slopes throw into the dark ones. The sky is
   a picture of its own (store.skyPic). The sun can be moved afterwards: every splat keeps what it would need for that (store.lit): the light it has without the sun, how it
   faces, how high the sun has to stand to reach it over the dunes and over the next ripple, and relit() in engine.js adds the sun as it stands now. Sand blows off the crests (store.blow, see blown() in engine.js). The camera walks on the land itself (store.land).

   It gives a store for SplatTide.createScene, like bamboo.js. One stretch, 320 m long, joins itself end to end. Metres, y up; you walk along -z, on the crest. */
'use strict';
(() => {
  /* runs in several workers at once, so it uses nothing from outside; each works out the same land and light, and then lays some of the sand.
     fine: how fine the splats are (1: all of them), TW: the width of the store's pictures */
  function dunesWorker(fine, TW) {
    const {sin, cos, sqrt, abs, min, max, floor, round, hypot, PI, exp, log, pow, atan2, asin} = Math, TAU = 2 * PI, RAD = PI / 180;
    const LEN = 320, WIDE = 640, EDGE = 0.6, BLOW = 26;                                         // one repeat; how far the land reaches to either side; how far each repeat laps over the next
    const EL = 11 * RAD, AZ = -64 * RAD, SUN = [sin(AZ) * cos(EL), sin(EL), -cos(AZ) * cos(EL)], REST = 0.63;      // the sun; how steep loose sand lies
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t, step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const dice = s => () => { s |= 0; s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    let rnd = dice(20261227); const some = (a, b) => a + (b - a) * rnd();
    const hash = (a, b) => { let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
    // soft noise, 0 to 1, that repeats with the land. per: how many lumps to one repeat; wide: how much longer they are across
    const noise = (x, z, per, wide = 1) => { const s = per / LEN; x *= s / wide; z *= s; const a = floor(x), c = floor(z); let u = x - a, w = z - c; u = u * u * u * (u * (u * 6 - 15) + 10); w = w * w * w * (w * (w * 6 - 15) + 10); const c0 = ((c % per) + per) % per, c1 = (c0 + 1) % per; return mix(mix(hash(a, c0), hash(a + 1, c0), u), mix(hash(a, c1), hash(a + 1, c1), u), w); };

    // ---------------------------------------------------------------- the crests: lines from end to end, about 100 m apart, each in a table along z
    const DZ = 0.125, NZ = LEN / DZ, FIRST = -7, LAST = 7, crests = [];
    const wavy = (list) => { const t = new Float64Array(NZ); for (const [k, a, p] of list) for (let i = 0; i < NZ; i++) t[i] += a * sin(TAU * (k * i / NZ + p)); return t; };
    for (let c = FIRST; c <= LAST; c++) {
      const own = c === 0, x0 = c * 104 + (own ? 0 : some(-14, 14));
      // where it runs: a slow bend, and the winding that the sharp edge has
      const slow = wavy([[1, own ? 7 : some(4, 12), own ? 0.1 : rnd()], [2, own ? 4 : some(2, 6), own ? 0.55 : rnd()]]);
      const wind = wavy(own ? [[4, 7.5, 0.02], [5, 5.5, 0.4], [7, 3.2, 0.7], [11, 0.9, 0.2]] : [[3, some(3, 7), rnd()], [4, some(4, 8), rnd()], [6, some(2, 5), rnd()], [9, some(0.6, 2), rnd()]]);
      // how high: peaks and saddles
      const high = wavy(own ? [[1, 2.5, 0.3], [2, 7.5, 0.78], [3, 3, 0.4], [5, 1, 0.1]] : [[1, some(2, 6), rnd()], [2, some(3, 7), rnd()], [3, some(2, 4), rnd()], [5, some(0.4, 1.4), rnd()]]), mean = own ? 20 : some(15, 21);
      for (let i = 0; i < NZ; i++) high[i] = max(3, high[i] + mean);
      crests.push({x0, slow: slow.map(v => v + x0), wind, high, sharp: wavy([[2, 0.25, rnd()], [3, 0.2, rnd()]]), top: new Float64Array(NZ), drop: new Float64Array(NZ)});
    }
    const read = (t, z) => { const f = -z / DZ, i = floor(f), w = f - i, a = ((i % NZ) + NZ) % NZ; return t[a] + (t[a + 1 === NZ ? 0 : a + 1] - t[a]) * w; };
    const line = (c, z) => read(c.slow, z) + read(c.wind, z);
    // the floor under it all
    const base = (x, z) => 5 * noise(x + 900, z, 3, 1.3) + 1.6 * noise(x + 300, z, 9);
    // the smaller dunes that ride on the slopes: long up, short down, with an edge of their own. ride tells how far off that edge is
    let ride = 99; const LAM = 27;
    const small = (x, z, t) => {
      ride = 99; const m = step(0.5, 0.74, noise(x + 77, z, 7, 1.2)) * step(0.86, 0.55, t); if (m < 0.01) return 0;
      const p = x / LAM + 1.1 * noise(x, z, 6, 2) + 0.32 * noise(x + 40, z + 9, 15, 2), k = p - floor(p), up = 0.8; ride = abs(k < 0.4 ? k + 1 - up : k - up) * LAM;
      return 2.7 * m * (k < up ? pow(k / up, 1.6) : 1 - (k - up) / (1 - up));
    };
    /* the long slope from behind crest a up to crest b. The winding of the edge is only felt near it */
    const rising = (a, b, x, z) => {
      const s0 = read(a.slow, z), s1 = read(b.slow, z), m = read(b.wind, z), d0 = max(0, s1 + m - x), d = max(0, d0 - m * (1 - exp(-d0 * d0 / 900))), t = clamp(1 - d / (s1 - s0), 0, 1.1);
      return base(x, z) + read(b.high, z) * pow(t, 1.75 + read(b.sharp, z)) + small(x, z, t);
    };
    const pair = (x, z) => { let c = clamp(floor(x / 104) - FIRST + 1, 1, crests.length - 1); while (c < crests.length - 1 && x > line(crests[c], z)) c++; while (c > 1 && x <= line(crests[c - 1], z)) c--; return c; };      // (the crest ahead)
    for (let c = 0; c < crests.length; c++) for (let i = 0; i < NZ; i++) { const z = -i * DZ, x = line(crests[c], z), h = c ? rising(crests[c - 1], crests[c], x, z) : base(x, z) + crests[c].high[i]; crests[c].top[i] = h; crests[c].drop[i] = c < crests.length - 1 ? max(0, h - rising(crests[c], crests[c + 1], x, z)) : h; }

    /* the height of the land. It also tells: slip (how far this is the slip face, 0 to 1), fell (which spot of the crest the sand came from), dc (how far off the nearest edge is) */
    let slip = 0, fell = 0, dc = 99, hint = -1, crestAt = 0;
    const height = (x, z, quick) => {
      const c = pair(x, z), a = crests[c - 1], b = crests[c], W = rising(a, b, x, z); crestAt = c; const r = ride, ahead = line(b, z) - x, behind = x - line(a, z);
      slip = 0; dc = min(ahead, r); let h = W;
      if (behind < 75) {
        const at = i => { const q = ((i % NZ) + NZ) % NZ, dx = x - a.slow[q] - a.wind[q], dz = z + i * DZ; return a.top[q] - REST * sqrt(dx * dx + dz * dz); };
        let best = -1e9, bi = 0; const i0 = round(-z / DZ);
        if (quick && hint > -1e8) { bi = hint; best = at(bi); } else for (let k = -52; k <= 52; k++) { const i = i0 + k * 9, v = at(i); if (v > best) { best = v; bi = i; } }
        for (let s = quick ? 4 : 8; s >= 1; s >>= 1) for (let g = 0; g < 12; g++) { const l = at(bi - s), q = at(bi + s); if (l > best && l >= q) { best = l; bi -= s; } else if (q > best) { best = q; bi += s; } else break; }
        // (between two entries of the table)
        { const l = at(bi - 1), q = at(bi + 1), e = l - 2 * best + q; if (e < -1e-9) best -= (q - l) * (q - l) / (8 * e); }
        let part = 0; { const l = at(bi - 1), q = at(bi + 1), e = l - 2 * best + q; if (e < -1e-9) part = clamp((l - q) / (2 * e), -0.5, 0.5); } hint = bi; fell = (bi + part) * DZ; const k = 0.05 + 0.3 * a.drop[((bi % NZ) + NZ) % NZ], e = best - W, near = step(0, 1.5, behind);
        // the foot of the slip face runs out softly
        if (e > k) h = best; else if (e > -k) h = W + (e + k) * (e + k) / (4 * k); slip = step(-0.3 * k, 0.5 * k, e);
        dc = min(dc, behind); if (slip > 0.5) dc = min(behind, ahead); void near;
      } else hint = -1e9;
      return h;
    };

    // ---------------------------------------------------------------- the way: along the crest, a little less winding, a step or two down its sunny side
    const mine0 = crests[-FIRST], wayX = new Float64Array(NZ);
    { const R = 72, g = []; for (let k = -R; k <= R; k++) g.push(exp(-k * k / (2 * 30 * 30))); const sum = g.reduce((a, b) => a + b, 0);
      for (let i = 0; i < NZ; i++) { let v = 0; for (let k = -R; k <= R; k++) { const j = ((i + k * 3) % NZ + NZ) % NZ; v += g[k + R] * (mine0.slow[j] + mine0.wind[j]); } wayX[i] = v / sum - 2.2; } }
    const way = z => read(wayX, z);

    // ---------------------------------------------------------------- the light, on two grids: a fine one round the way and a coarse one for all of it

    const grid = (x0, cell, nx) => { const nz = LEN / cell, h = new Float32Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = height(x0 + (i + 0.5) * cell, -(j + 0.5) * cell); return {x0, cell, nx, nz, h, x1: x0 + nx * cell}; };
    const far = grid(-WIDE - 20, 2.5, (2 * WIDE + 40) / 2.5); const near = grid(-170, 0.5, 680);
    const look = (g, F, x, z) => { const a = clamp((x - g.x0) / g.cell - 0.5, 0, g.nx - 1.001), c = -z / g.cell - 0.5, i = floor(a), j = floor(c), u = a - i, w = c - j, j0 = ((j % g.nz) + g.nz) % g.nz * g.nx, j1 = (((j + 1) % g.nz) + g.nz) % g.nz * g.nx; return (F[j0 + i] * (1 - u) + F[j0 + i + 1] * u) * (1 - w) + (F[j1 + i] * (1 - u) + F[j1 + i + 1] * u) * w; };
    const land = (x, z) => x > near.x0 + 1 && x < near.x1 - 1 ? look(near, near.h, x, z) : look(far, far.h, x, z);
    // how high one has to be here to see the sun, and how soft the edge of that shadow is
    // (for the sun at one height after another: STEEP, how steep its light comes down; HERE is the one everything is first lit with)
    const slope = Math.tan(EL), sx = sin(AZ), sz = -cos(AZ), STEEP = [0, 0.035, 0.07, 0.11, 0.15, slope, 0.25, 0.32, 0.41, 0.52, 0.66, 0.85], HERE = 5, KS = STEEP.length;
    for (const g of [far, near]) { const m = g.h.length; g.darks = STEEP.map(() => new Float32Array(m)); g.softs = STEEP.map(() => new Float32Array(m)); g.dark = g.darks[HERE]; g.soft = g.softs[HERE]; const top = new Float64Array(KS), at = new Float64Array(KS);
      for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) { const x = g.x0 + (i + 0.5) * g.cell, z = -(j + 0.5) * g.cell, o = j * g.nx + i; top.fill(-99); at.fill(0); for (let d = 2 * g.cell; d < 420; d += g.cell * 0.8 + d * 0.035) { const h = land(x + sx * d, z + sz * d); for (let k = 0; k < KS; k++) { const v = h - STEEP[k] * d; if (v > top[k]) { top[k] = v; at[k] = d; } } } for (let k = 0; k < KS; k++) { g.darks[k][o] = top[k]; g.softs[k][o] = 0.12 + 0.011 * at[k]; } } }
    const sunAt = (x, y, z) => { const g = x > near.x0 + 1 && x < near.x1 - 1 ? near : far; return step(-1, 1, (y - look(g, g.dark, x, z)) / look(g, g.soft, x, z)); };

    // how steep the sun's light has to come down to reach a spot (hor), and over how much it comes out from behind the dune (hw)
    let hor = 0, hw = 1; const horizon = (x, y, z) => { const g = x > near.x0 + 1 && x < near.x1 - 1 ? near : far, m = k => (y - look(g, g.darks[k], x, z)) / look(g, g.softs[k], x, z); let a = 0, b = KS - 1, ma = m(a), mb = m(b);
      while (b - a > 1) { const k = (a + b) >> 1, v = m(k); if (v > 0) { b = k; mb = v; } else { a = k; ma = v; } } const by = max(0.5, (mb - ma) / (STEEP[b] - STEEP[a])); hor = clamp(STEEP[a] - ma / by, -0.1, 1.2); hw = 1 / by; };

    /* what comes from everywhere else, in 10 directions round: as far up as the land hides the sky, light from that land; over it, sky. Kept as light on a level piece of
       ground, and how much more comes from the right and from the way back (so that a slope can take its own) */
    const SAND = [0.62, 0.37, 0.205], SUNNY = [4.0, 2.1, 1.04], DIRS = 10, skyLow = a => { const s = max(0, cos(a - AZ)); return [0.36 + 1.2 * s * s * s, 0.33 + 0.62 * s * s * s, 0.42 + 0.16 * s * s * s]; }, HIGH = [0.13, 0.21, 0.42];
    const G = far, amb = new Float32Array(G.h.length * 9), lit = new Float32Array(G.h.length);
    for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) { const k = j * G.nx + i, x = G.x0 + (i + 0.5) * G.cell, z = -(j + 0.5) * G.cell, e = 2, gx = (look(G, G.h, x - e, z) - look(G, G.h, x + e, z)) / (2 * e), gz = (look(G, G.h, x, z - e) - look(G, G.h, x, z + e)) / (2 * e), l = 1 / hypot(gx, 1, gz); lit[k] = max(0, (gx * SUN[0] + SUN[1] + gz * SUN[2]) * l) * sunAt(x, G.h[k] + 0.3, z); }
    for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) {
      const k = j * G.nx + i, x = G.x0 + (i + 0.5) * G.cell, z = -(j + 0.5) * G.cell, y = G.h[k] + 0.6, o = k * 9;
      for (let q = 0; q < DIRS; q++) {
        const a = q / DIRS * TAU, dx = sin(a), dz = -cos(a); let up = 0, seen = 0, cnt = 0; for (let d = 3; d < 150; d *= 1.32) { const X = x + dx * d, Z = z + dz * d, v = (look(G, G.h, X, Z) - y) / d; if (v > up) up = v; if (v > up - 0.12) { const w = 1; seen += look(G, lit, X, Z) * w; cnt += w; } }
        const hide = up / sqrt(1 + up * up), low = skyLow(a), s1 = (1 - hide) * 0.55, b = cnt ? seen / cnt : 0;
        for (let c = 0; c < 3; c++) { const sky = low[c] * s1 * 0.42 + HIGH[c] * (1 - hide * hide) * 0.8, back = SAND[c] * (SUNNY[c] * b + 0.25 * HIGH[c]) * (0.13 + hide), v = (sky + back) / DIRS; amb[o + c] += v; const side = (low[c] * s1 * 0.6 + back) / DIRS; amb[o + 3 + c] += side * dx * 2; amb[o + 6 + c] += side * dz * 2; }
      }
    }
    const A9 = new Float32Array(9), around = (x, z) => { const a = clamp((x - G.x0) / G.cell - 0.5, 0, G.nx - 1.001), c = -z / G.cell - 0.5, i = floor(a), j = floor(c), u = a - i, w = c - j, j0 = ((j % G.nz) + G.nz) % G.nz * G.nx, j1 = (((j + 1) % G.nz) + G.nz) % G.nz * G.nx; for (let e = 0; e < 9; e++) A9[e] = (amb[(j0 + i) * 9 + e] * (1 - u) + amb[(j0 + i + 1) * 9 + e] * u) * (1 - w) + (amb[(j1 + i) * 9 + e] * (1 - u) + amb[(j1 + i + 1) * 9 + e] * u) * w; return A9; };

    // ---------------------------------------------------------------- the splats
    let cap = 1 << 21, n = 0, T0 = new Float32Array(cap * 4), T1 = new Uint8Array(cap * 4), T2 = new Uint8Array(cap * 4), T3 = new Uint16Array(cap * 4), T4 = new Uint8Array(cap * 4), tag = new Uint8Array(cap), code = v => clamp(round((log(max(v, 1e-5)) + 10) * 16), 0, 255);
    const film = v => { v = max(0, v); return clamp(v * (2.51 * v + 0.03) / (v * (2.43 * v + 0.59) + 0.14), 0, 1) ** (1 / 2.2); }, EXPO = 0.5;
    /* what a spot keeps for a sun that moves, in four numbers of 16 bits (W4) and three of 8 (B3): hor and hw; the ripple before it: how steep the light has to come over that
       (rh), over how much (rw), how much it takes away (ra); its own tone and warmth, the way it faces; and its light without the sun, r, g, b. dots: a little chance, or steps would show */
    const W4 = new Float64Array(4), B3 = new Float64Array(3), dots = dice(5), bits = (v, n) => clamp(floor(v * ((1 << n) - 1) + dots()), 0, (1 << n) - 1), MOST = 1.5;
    const keep = (tone, warm, nx, nz, r, g, b) => { W4[0] = bits((hor + 0.1) / 1.3, 10) + 1024 * bits(sqrt(max(0, hw - 0.004) / 0.4), 6); W4[1] = bits((rh + 0.3) / 1.6, 8) + 256 * bits(sqrt(max(0, rw - 0.01) / 0.6), 8); W4[2] = bits(ra, 4) + 16 * bits((warm - 0.94) / 0.12, 4) + 256 * bits((tone - 0.6) / 0.8, 8); W4[3] = bits(nx * 0.5 + 0.5, 8) + 256 * bits(nz * 0.5 + 0.5, 8);
      B3[0] = bits(sqrt(max(0, r) / MOST), 8); B3[1] = bits(sqrt(max(0, g) / MOST), 8); B3[2] = bits(sqrt(max(0, b) / MOST), 8); };
    // a flat splat: its long direction and the way it faces, how long, how wide; colour as light; opacity as a byte; kind 1: ground near the way, 2: blowing sand
    const put = (x, y, z, lx, ly, lz, nx, ny, nz, a, w, r, g, b, op, kind) => {
      if (n === cap) { cap = cap * 1.5 | 0; const grow = (v, m) => { const o = new v.constructor(cap * m); o.set(v); return o; }; T0 = grow(T0, 4); T1 = grow(T1, 4); T2 = grow(T2, 4); T3 = grow(T3, 4); T4 = grow(T4, 4); tag = grow(tag, 1); }
      const q = n * 4, dt = lx * nx + ly * ny + lz * nz; lx -= dt * nx; ly -= dt * ny; lz -= dt * nz; const l = hypot(lx, ly, lz) || 1; lx /= l; ly /= l; lz /= l;
      T0[q] = x; T0[q + 1] = y; T0[q + 2] = z; T0[q + 3] = code(a) + 256 * code(w); T1[q] = code(min(0.02, w * 0.15)); T2[q] = 255 * film(r * EXPO); T2[q + 1] = 255 * film(g * EXPO); T2[q + 2] = 255 * film(b * EXPO); T2[q + 3] = T4[q + 3] = op; for (let c = 0; c < 4; c++) T3[q + c] = W4[c]; for (let c = 0; c < 3; c++) T4[q + c] = B3[c]; tag[n] = kind;
      const mx = ny * lz - nz * ly, my = nz * lx - nx * lz, mz = nx * ly - ny * lx, tr = lx + my + nz; let qw, qx, qy, qz;
      if (tr > 0) { const s = sqrt(tr + 1) * 2; qw = s / 4; qx = (mz - ny) / s; qy = (nx - lz) / s; qz = (ly - mx) / s; } else if (lx > my && lx > nz) { const s = sqrt(1 + lx - my - nz) * 2; qw = (mz - ny) / s; qx = s / 4; qy = (mx + ly) / s; qz = (nx + lz) / s; } else if (my > nz) { const s = sqrt(1 + my - lx - nz) * 2; qw = (nx - lz) / s; qx = (mx + ly) / s; qy = s / 4; qz = (ny + mz) / s; } else { const s = sqrt(1 + nz - lx - my) * 2; qw = (ly - mx) / s; qx = (nx + lz) / s; qy = (ny + mz) / s; qz = s / 4; }
      if (qw < 0) { qx = -qx; qy = -qy; qz = -qz; } T1[q + 1] = round(qx * 127.5 + 127.5); T1[q + 2] = round(qy * 127.5 + 127.5); T1[q + 3] = round(qz * 127.5 + 127.5); n++;
    };
    /* the ripples: narrow ridges square to the wind, a gentle side toward it and a steep one away from it, that wander, end and fork. Several sizes, each used
       where the splats are fine enough to draw it (cell). It tells how high the sand lies on them (ry), how steep they are (rx, rz), which way they run (ax, az),
       how much of the low sun the ridge before this spot takes away (rs), and how deep in a trough it is (rt). lx, lz: how the land itself slopes */
    let rx = 0, rz = 0, ry = 0, rs = 1, rt = 0, rh = -0.3, rw = 0.01, ra = 0, ax = 0, az = 1; const SIZE = 0.24, UP = 0.64, TALL = 0.075;
    // how far the ridges have shifted at a spot, counted in ridges. Where two of these spins lie close together, one ridge begins or ends between its neighbours
    const forks = (x, z, lam) => { const cx = lam * 7, per = round(LEN / (lam * 15)), cz = LEN / per, a = floor(x / cx), c = floor(z / cz); let s = 0;
      for (let i = a - 1; i <= a + 1; i++) for (let j = c - 1; j <= c + 1; j++) { const w = ((j % per) + per) % per, h1 = hash(i * 3 + 7001, w), h2 = hash(i * 3 + 7002, w), h3 = hash(i * 3 + 7003, w), dx = (x - (i + 0.2 + 0.6 * h1) * cx) / lam, dz = (z - (j + 0.2 + 0.4 * h2) * cz) / (lam * 2), r = hypot(dx / 7, dz / 7.5), f = 1 - step(0.45, 0.95, r); if (f <= 0) continue;
        let v = (atan2(dz, dx) - atan2(dz - 0.6 - 1.6 * h3, dx)) / TAU; v -= round(v); s += f * v * (h3 > 0.5 ? 1 : -1); }
      return s; };
    const ripples = (x, z, cell, much, lx, lz) => {
      rx = rz = ry = rt = ra = 0; rs = 1; rh = -0.3; rw = 0.01; ax = 0; az = 1; if (much < 0.01) return; let most = 0;
      for (let o = 0; o < 4; o++) { const lam = SIZE * (1 << o), q = lam / cell, w = (o > 1 ? step(4.5, 8, q) : step(3.2, 6, q)) * (o ? step(10.5, 7, q) : 1); if (w < 0.01) continue;
        const f = (X, Z) => X / lam + (0.5 / lam ** 0.55) * noise(X, Z, 70 >> o, 2) * 2.6 + 1.3 * noise(X + 31, Z, 420 >> o, 1.5) + forks(X, Z, lam);
        const e = lam * 0.06, p = f(x, z); let px = f(x + e, z) - p, pz = f(x, z + 2 * e) - p; px = (px - round(px)) / e; pz = (pz - round(pz)) / (2 * e); const tight = hypot(px, pz) * lam; if (tight > 1.5) { px *= 1.5 / tight; pz *= 1.5 / tight; } // (right where a ridge ends they would crowd: flat there)
        const k = p - floor(p), tall = lam * TALL * w * (1 - 0.95 * step(1.4, 2.4, tight)) * much * (0.7 + 0.5 * noise(x + 5, z, 60, 1.5)), u = k / UP, v = (k - UP) / (1 - UP), h = k < UP ? u * u * (1.7 - 0.7 * u) : 1 - v * v * (3 - 2 * v), d = k < UP ? u * (3.4 - 2.1 * u) / UP : -6 * v * (1 - v) / (1 - UP);
        rx += tall * d * px; rz += tall * d * pz; ry += tall * (h - 0.5); rt = max(rt, w * (1 - h) * (k < UP ? 1 - u : 1));
        // the ridge between here and the sun
        const g = abs(px * sx + pz * sz), far = (k < UP ? k + 1 - UP : k - UP) / max(g, 0.3 / lam), over = tall * (1 - h) + (lx * sx + lz * sz - slope) * far, much1 = 0.85 * min(1, tall / (lam * TALL) * 1.6), s1 = 1 - much1 * step(-0.12, 0.45, over / tall);
        if (s1 < rs || !ra) { rw = clamp(0.57 * tall / max(far, 1e-6), 0.01, 0.6); rh = clamp(slope + ((over / tall + 0.12) / 0.57 - 0.5) * rw, -0.3, 1.3); ra = much1; } rs = min(rs, s1);
        if (w > most) { most = w; const l = hypot(px, pz) || 1; ax = -pz / l; az = px / l; } }
    };
    // one piece of sand at a spot: its height, the way it faces, its light. cell: how much ground it stands for; hug: laid along the edge
    const lay = (x, z, cell, hug, under) => {
      const h = height(x, z), edgeSmall = dc === ride && slip < 0.5, d = max(dc, 0.004), sl = slip, fl = fell, cr = crestAt, wide = max(0.0008, min(0.05, d * 0.25)), hx = height(x - wide, z, true), hx2 = height(x + wide, z, true), hz = height(x, z - wide, true), hz2 = height(x, z + wide, true);
      let gx = (hx - hx2) / (2 * wide), gz = (hz - hz2) / (2 * wide);
      // grain and ripples; on a slip face none, but the streaks of small slides that ran down it
      const dw = abs(x - way(z)); let shade = 1; ripples(x, z, under ? 9 : cell, (1 - sl) * step(0.02, 0.5, d) * (0.65 + 0.6 * noise(x + 200, z, 24)), -gx, -gz); const lift = ry, trough = rt;
      if (sl > 0.01) { const c = crests[cr - 1], down = hypot(x - line(c, -fl), z + fl), run = noise(down * 0.35 + cr * 91, -fl, 190, 6) * 0.6 + noise(down * 0.5 + cr * 57, -fl, 520, 9) * 0.4, tongue = noise(cr * 33, -fl, 64), on = step(0.3, 0.62, tongue) * step(0.2, 1.2, down); const t = (run - 0.5) * on * sl; shade += 0.34 * t; gx += 0.16 * t; gz += 0.3 * t; }
      const bx = gx, bz = gz; gx += -rx; gz += -rz;
      let l = 1 / hypot(gx, 1, gz); const nx = gx * l, ny = l, nz = gz * l; l = 1 / hypot(bx, 1, bz); const mx = bx * l, my = l, mz = bz * l;
      const s = rs * sunAt(x, h + 0.02 + 0.02 * min(d, 1), z) * max(0, nx * SUN[0] + ny * SUN[1] + nz * SUN[2]), A = around(x, z), grain = 1 + (rnd() - 0.5) * (cell < 0.2 ? 0.16 : 0.05), tone = grain * shade * (0.93 + 0.14 * noise(x, z, 40)), warm = 0.94 + 0.12 * noise(x + 50, z, 12);
      // in the shade the ripples still show: their sides turned to the bright sky are lighter, the others darker
      const dim = clamp(1 + 1.1 * ((nx - mx) * SUN[0] + (nz - mz) * SUN[2]), 0.6, 1.5) * (1 - 0.12 * trough), glow = 0.1 * (1 - rs) * step(0, 0.25, my * SUN[1] + mx * SUN[0] + mz * SUN[2]); // (glow: the lit sand across the trough shines into it)
      const own = i => SAND[i] * tone * (i === 2 ? 1 / warm : i === 0 ? 1 : 0.5 + 0.5 / warm), dull = [0, 1, 2].map(i => own(i) * max(0.12 * A[i], A[i] * ny + A[i + 3] * nx + A[i + 6] * nz) * dim), c = dull.map((v, i) => v + own(i) * SUNNY[i] * (s + glow * SAND[i]));
      horizon(x, h + 0.02 + 0.02 * min(d, 1), z); keep(tone, warm, nx, nz, ...dull);
      // it lies along the edge near one, else along the ripples; never so wide that it would stick out over the edge
      const k = d < 6 * cell || hug ? 1 : 0; let tx = 0, ty = 0, tz = 1, ang = 1; if (k && !edgeSmall) { const C = crests[x - line(crests[cr - 1], z) < line(crests[cr], z) - x ? cr - 1 : cr], q = line(C, z); tx = line(C, z - 0.3) - q; ty = read(C.top, z - 0.3) - read(C.top, z); tz = -0.3; ang = 0.3 / hypot(tx, tz); }
      // (narrow across the ripples and long along them, or their ridges would blur away)
      const fine2 = !k && !under && (rx || rz); if (fine2) { tx = ax; tz = az; }
      const w = under ? min(0.7 * cell, 0.38 * d * ang) : hug ? 0.5 * cell : min(0.62 * cell, max(0.5 * d * ang, 0.1 * cell)) * (fine2 ? 0.66 : 1), a = under ? min(0.7 * cell, 2 * d) : hug ? hug : k ? edgeSmall ? min(0.8 * cell, 1.6 * w) : 0.8 * cell : fine2 ? 1.35 * cell : 0.95 * cell;
      if (under) { if (w < 0.01) return; const deep = 0.12 * w; put(x - mx * deep, h - my * deep, z - mz * deep, tx, ty, tz, mx, my, mz, a, w, c[0], c[1], c[2], 252, 0); return; }
      put(x, h + lift, z, tx, ty, tz, fine2 ? nx : mx, fine2 ? ny : my, fine2 ? nz : mz, a, w, c[0], c[1], c[2], cell < 0.3 ? 255 : 250, dw < 9 ? 1 : 0);
    };
    // the ends lap over each other, where one repeat fades into the next
    const lap = () => { const m = n; for (let i = 0; i < m; i++) { const z = T0[i * 4 + 2], to = z > -EDGE ? -LEN : z < -LEN + EDGE ? LEN : 0; if (!to) continue; if (n + 1 >= cap) put(0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 0, 0), n--; T0.copyWithin(n * 4, i * 4, i * 4 + 4); T1.copyWithin(n * 4, i * 4, i * 4 + 4); T2.copyWithin(n * 4, i * 4, i * 4 + 4); T3.copyWithin(n * 4, i * 4, i * 4 + 4); T4.copyWithin(n * 4, i * 4, i * 4 + 4); tag[n] = tag[i]; T0[n * 4 + 2] = z + to; n++; } };
    // the finer the closer to the way, and the closer to an edge
    const F = 1 / sqrt(fine), want = (x, z) => { const dw = max(0, abs(x - way(z)) - 2.5), s = (0.042 + 0.0085 * dw) * F; height(x, z); return min(s, max(0.35 * dc, (0.024 + 0.0016 * dw) * F)); };
    const share = (x, z, s) => { const w = want(x + s / 2, z - s / 2); if (s > 0.36 * F && (w < s * 0.72 || crestNear(x, z, s)) || w < s * 0.72) { s /= 2; share(x, z, s); share(x + s, z, s); share(x, z - s, s); share(x + s, z - s, s); return; }
      const X = x + (0.24 + 0.52 * rnd()) * s, Z = z - (0.24 + 0.52 * rnd()) * s; lay(X, Z, s, 0); };
    // does an edge run through this square? then it is cut further even if its middle does not say so
    const crestNear = (x, z, s) => { const dw = abs(x + s / 2 - way(z)); if (s < (0.05 + 0.004 * dw) * F) return false; return dc < s * 0.9; };
    const ROOT = 5, ROWS = LEN / ROOT, begin = seed => { n = 0; rnd = dice(seed); };
    const given = () => { lap(); return {n, T0: T0.slice(0, n * 4), T1: T1.slice(0, n * 4), T2: T2.slice(0, n * 4), T3: T3.slice(0, n * 4), T4: T4.slice(0, n * 4), tag: tag.slice(0, n)}; };
    const rows = j => { begin(1000 + j); for (let x = -WIDE; x < WIDE; x += ROOT) share(x, -j * ROOT, ROOT);
      // and one coarse, closed layer just under them: far off, where only some of the fine ones are drawn, no gap then shows what lies behind
      const U = 0.42 * F; for (let b = 0; b < Math.ceil(ROOT / U); b++) for (let x = -150; x < 150; x += U) lay(x + rnd() * U * 0.3, -j * ROOT - (b + 0.35 + 0.3 * rnd()) * ROOT / Math.ceil(ROOT / U), U, 0, true);
      return Object.assign(given(), {bed: bed(-j * ROOT)}); };
    /* the bed: the same land once more as one closed surface just under the splats, drawn only with points (which leave gaps between them): what lies behind a dune
       stays behind it. Its columns run along the crests, so it has their edges too. x, y, z, and then what keep() gives, for each spot */
    const BED = 0.5, COLS = crests.slice(1).map((c, i) => i === -FIRST || i + 1 === -FIRST ? round(130 * sqrt(fine)) : round(44 * sqrt(fine))), ACROSS = COLS.reduce((a, b) => a + b, 1), EACH = 10;
    const bed = z0 => { const out = new Float32Array(ACROSS * ROOT / BED * EACH); let q = 0;
      for (let r = 0; r < ROOT / BED; r++) { const z = z0 - r * BED; for (let c = 0; c < COLS.length; c++) { const a = line(crests[c], z), b = line(crests[c + 1], z), N = COLS[c]; for (let i = 0; i < N + (c === COLS.length - 1 ? 1 : 0); i++) {
        const u = i / N, x = a + (b - a) * (u - 0.5 * sin(TAU * u) / TAU), y = height(x + (i ? 0 : 1e-4), z), e = max(0.001, min(0.12, 0.5 * dc)), gx = (height(x - e, z) - height(x + e, z)) / (2 * e), gz = (height(x, z - e) - height(x, z + e)) / (2 * e), l = 1 / hypot(gx, 1, gz), nx = gx * l, nz = gz * l, A = around(x, z);
        out[q++] = x; out[q++] = y - 0.03 - 0.02 * (b - a) / N; out[q++] = z; const dull = [0, 1, 2].map(v => 0.92 * SAND[v] * max(0.12 * A[v], A[v] * l + A[v + 3] * nx + A[v + 6] * nz)); 
        horizon(x, y + 0.04, z); ra = 0; keep(0.92, 1, nx, nz, ...dull); for (let v = 0; v < 3; v++) out[q++] = B3[v]; for (let v = 0; v < 4; v++) out[q++] = W4[v]; } } }
      return out; };
    // the edges themselves: a fine row on either side; and the sand in the air, where it leaves them (blown() in engine.js carries it off)
    const edges = () => { begin(77); for (let c = 1; c < crests.length - 1; c++) { const C = crests[c]; for (let z = 0; z > -LEN;) { const x = line(C, z), dw = abs(x - way(z)), s = (0.016 + 0.0011 * dw) * F, dx = line(C, z - 0.2) - x, l = hypot(dx, 0.2), ux = 0.2 / l, uz = dx / l; for (const e of [-1, 1]) for (const [off, w] of dw < 30 ? [[0.3, 0.6], [0.9, 1], [2.3, 1.8], [5, 3.2]] : [[0.8, 1]]) lay(x + e * s * off * ux, z + e * s * off * uz, s * w, s * 1.5); z -= s * 1.7 * 0.2 / l; } }
      for (let c = 1; c < crests.length - 1; c++) { const C = crests[c], mine = c === -FIRST, many = mine ? 48000 * fine : 3000 * fine; if (abs(c + FIRST) > 3) continue;
      for (let i = 0; i < many; i++) { const z = -rnd() * LEN, q = floor(-z / DZ) % NZ, h = C.high[q], much = step(9, 24, h); if (rnd() > 0.15 + 0.85 * much) continue; const x = line(C, z), s = sunAt(x + 4, C.top[q] + 1, z), big = mine ? some(0.6, 1.5) : some(1.5, 3), k = 0.35 + 0.65 * s; horizon(x + 4, C.top[q] + 1, z); ra = 0; keep(1, 1, 0, 0, 0.35 * 1.25, 0.35 * 0.8, 0.35 * 0.45);
        put(x - 0.4 + rnd() * 0.3, C.top[q] + 0.02 + 0.5 * rnd() ** 3, z, 1, some(-0.1, 0.1), some(-0.25, 0.25), 0, 0.2, 1, 0.42 * big, 0.06 * big * some(0.6, 1.6), 1.25 * k, 0.8 * k, 0.45 * k, round((mine ? 20 : 30) * some(0.5, 1.2)), 2); } } return given(); };

    // ---------------------------------------------------------------- the sky: a picture all round
    const heavens = () => { const SW = fine < 0.8 ? 2048 : 3072, SH = SW / 2, sky = new Uint8Array(SW * SH * 4), n2 = (x, y, per) => { const a = floor(x), b = floor(y); let u = x - a, v = y - b; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const w = q => ((q % per) + per) % per; return mix(mix(hash(w(a) + 7000, b), hash(w(a + 1) + 7000, b), u), mix(hash(w(a) + 7000, b + 1), hash(w(a + 1) + 7000, b + 1), u), v); };
    // thin high cloud, combed out by the wind: on a flat sheet far overhead
    const v2 = (x, y) => n2(x, y, 1 << 20), cirrus = (x, y) => { const wx = x + 0.9 * v2(x * 0.7 + 9, y * 0.7), wy = y + 0.7 * v2(x * 0.6, y * 0.6 + 40); let s = 0, a = 0.5, f = 1; for (let o = 0; o < 6; o++) { s += a * v2(wx * f * 0.55 + o * 17, wy * f * (1.5 + 0.35 * o) + o * 31); a *= 0.56; f *= 2.05; } const where = v2(x * 0.32 + 3, y * 0.45 + 11) * 0.7 + v2(x * 0.9, y * 1.1 + 70) * 0.3; return step(0.47, 0.86, s * 0.98 + (where - 0.5) * 0.75); };
    const ridge = (a, k) => { const u = a / TAU * (14 + 13 * k); let s = 0; for (const [m, w] of [[1, 1], [2, 0.5], [5, 0.16]]) { const per = round(14 + 13 * k) * m, f = u * m + k * 50, p = f - floor(f), h0 = hash(floor(f) % per + k * 977, m), h1 = hash((floor(f) + 1) % per + k * 977, m); s += w * mix(h0, h1, p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p)); } return s; };
    // only what does not change with the sun: how much cloud there is, whether the desert that goes on far away stands there, and how dark. The colours: skyOf() in engine.js
    for (let j = 0; j < SH; j++) for (let i = 0; i < SW; i++) {
      const el = (0.5 - (j + 0.5) / SH) * PI, a = ((i + 0.5) / SW - 0.5) * TAU, ce = cos(el), q = (j * SW + i) * 4;
      if (el > 0.03) { const d = 1 / (sin(el) + 0.09), X = sin(a) * ce * d, Y = -cos(a) * ce * d; sky[q] = 255 * cirrus((X * 0.86 + Y * 0.5) * 1.25 + 20, (-X * 0.5 + Y * 0.86) * 1.25 + 8) * step(0.03, 0.16, el) * 0.8 + 0.5; }
      // ridge behind ridge, paler the farther
      for (let k = 0; k < 3; k++) { const top = (0.55 - 0.75 * k + 0.75 * ridge(a + PI, k)) * RAD; const sh = clamp((top - el) * SH / PI + 0.5, 0, 1), was = sky[q + 1] / 255, now = was + (1 - was) * sh; if (sh > 0) { sky[q + 2] = (sky[q + 2] * was * (1 - sh) + 255 * (0.16 + 0.17 * k) * sh) / now + 0.5; sky[q + 1] = 255 * now + 0.5; } }
      sky[q + 3] = 255;
    }
    return {w: SW, h: SH, data: sky, parts: true, low: [0.80, 0.63, 0.56], top: [0.2, 0.36, 0.56]}; };

    // ---------------------------------------------------------------- finished: in an even shuffle, so that fewer of them are still the whole desert
    const finish = (parts, skyPic) => { n = parts.reduce((a, p) => a + p.n, 0); const h = Math.ceil(n / TW), t0 = new Float32Array(TW * h * 4), t1 = new Uint8Array(TW * h * 4), t2 = new Uint8Array(TW * h * 4), t3 = new Uint16Array(TW * h * 4), t4 = new Uint8Array(TW * h * 4), flat = new Uint8Array(n), loose = new Uint8Array(n), to = new Uint32Array(n), r2 = dice(3); for (let i = 0; i < n; i++) to[i] = i; for (let i = n - 1; i > 0; i--) { const j = floor(r2() * (i + 1)), v = to[i]; to[i] = to[j]; to[j] = v; }
    let e = 0; for (const p of parts) for (let i = 0; i < p.n; i++, e++) { const q = to[e]; for (let c = 0; c < 4; c++) { t0[q * 4 + c] = p.T0[i * 4 + c]; t1[q * 4 + c] = p.T1[i * 4 + c]; t2[q * 4 + c] = p.T2[i * 4 + c]; t3[q * 4 + c] = p.T3[i * 4 + c]; t4[q * 4 + c] = p.T4[i * 4 + c]; } if (p.tag[i] === 1) flat[q] = 1; else if (p.tag[i] === 2) loose[q] = 1; }
    // the air: dust, thicker low down, lit where the sun gets to it
    const nx = 86, ny = 22, nz = 40, cx = 15, cy = 4, cz = LEN / nz, data = new Float32Array(nx * ny * nz * 4);
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const X = -nx * cx / 2 + (x + 0.5) * cx, Y = (y + 0.5) * cy, Z = -LEN + (z + 0.5) * cz, o = (x + nx * (y + ny * z)) * 4, s = sunAt(X, Y, Z); data[o] = 0.45 + 0.65 * s; data[o + 1] = 0.33 + 0.27 * s; data[o + 2] = 0.33 + 0.03 * s; data[o + 3] = 0.34 + 0.66 * exp(-Y / 16); }
    // the land as the camera walks it: a little smoother than it is
    const LX = 160, cell = 1, LN = 2 * LX, raw = new Float32Array(LN * LEN), walk = new Float32Array(LN * LEN); for (let j = 0; j < LEN; j++) for (let i = 0; i < LN; i++) raw[j * LN + i] = land(-LX + i, -j);
    for (let j = 0; j < LEN; j++) for (let i = 0; i < LN; i++) { let v = 0, w = 0; for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) { const g = exp(-(a * a + b * b) / 7), x = clamp(i + a, 0, LN - 1); v += g * raw[((j + b + LEN) % LEN) * LN + x]; w += g; } walk[j * LN + i] = v / w; }
    // the bed in one piece; its last row is the first one again, where the next repeat begins
    const beds = parts.filter(p => p.bed), rowsN = LEN / BED, bedAt = new Float32Array(ACROSS * (rowsN + 1) * 3), bedDull = new Uint8Array(ACROSS * (rowsN + 1) * 4), bedLit = new Uint16Array(ACROSS * (rowsN + 1) * 4), idx = new Uint32Array((ACROSS - 1) * rowsN * 6);
    { let v = 0; const add = (b, i, dz) => { for (let c = 0; c < 3; c++) { bedAt[v * 3 + c] = b[i + c] + (c === 2 ? dz : 0); bedDull[v * 4 + c] = b[i + 3 + c]; } for (let c = 0; c < 4; c++) bedLit[v * 4 + c] = b[i + 6 + c]; v++; }; for (const p of beds) for (let i = 0; i < p.bed.length; i += EACH) add(p.bed, i, 0); for (let i = 0; i < ACROSS; i++) add(beds[0].bed, i * EACH, -LEN);
      let q = 0; for (let r = 0; r < rowsN; r++) for (let i = 0; i < ACROSS - 1; i++) { const a = r * ACROSS + i, b = a + ACROSS; idx[q++] = a; idx[q++] = b; idx[q++] = a + 1; idx[q++] = a + 1; idx[q++] = b; idx[q++] = b + 1; } }
    const path = []; for (let z = 0; z >= -LEN; z -= 1) path.push([way(z), z]);
    return {n, h, t0, t1, t2, floor: flat, loose, blow: {far: BLOW}, land: {x: -LX, cell, nx: LN, nz: LEN, h: walk}, bed: {pos: bedAt, col: bedDull, lit: bedLit, idx}, skyPic, sun: SUN, lit: {data: t3, dull: t4, sand: SAND, sunny: SUNNY, expo: EXPO, most: MOST, el: EL / RAD, az: AZ / RAD}, plain: true,
      air: {nx, ny, nz, x: -nx * cx / 2, y: 0, z: -LEN, sx: cx, sy: cy, sz: cz, along: [0, 0, -LEN], reach: 420, open: true, even: 0.1, data}, path}; };
    return {rows, edges, heavens, finish, ROWS, height, land, way};
  }

  async function makeDunes(progress = () => {}) {
    const small = matchMedia('(pointer:coarse)').matches, many = Math.max(1, Math.min(small ? 3 : 8, (navigator.hardwareConcurrency || 4) - 1)), bad = m => new Error('The dunes couldn\'t be made: ' + (m || 'no memory'));
    const code = `const D = (${dunesWorker})(${small ? 0.45 : 1}, ${SplatTide.makeStore(1).t0.length / 4}); onmessage = e => { const {id, job, a} = e.data; try { const r = D[job](...a), bufs = Object.values(r).flatMap(v => v && v.buffer ? [v.buffer] : v && typeof v === 'object' && !Array.isArray(v) ? Object.values(v).filter(w => w && w.buffer).map(w => w.buffer) : []); postMessage({id, r}, bufs); } catch (x) { postMessage({id, bad: String(x && x.message || x)}); } };`;
    const url = URL.createObjectURL(new Blob([code], {type: 'text/javascript'})), waits = new Map(); let next = 0;
    const team = Array.from({length: many}, () => { const w = new Worker(url); w.onmessage = e => { const [yes, no] = waits.get(e.data.id); waits.delete(e.data.id); e.data.bad ? no(bad(e.data.bad)) : yes(e.data.r); }; w.onerror = e => { for (const [, no] of waits.values()) no(bad(e.message)); }; return w; });
    const ask = (w, job, a, give = []) => new Promise((yes, no) => { const id = next++; waits.set(id, [yes, no]); w.postMessage({id, job, a}, give); });
    try {
      // handed out bit by bit, so that a slow worker holds nobody up
      progress('Letting the wind at the sand…', 0); const jobs = [['heavens', []], ['edges', []], ...Array.from({length: LEN / 5}, (_, i) => ['rows', [i]])], out = []; let at = 0, done = 0;
      await Promise.all(team.map(async w => { while (at < jobs.length) { const i = at++; out[i] = await ask(w, ...jobs[i]); progress('Letting the wind at the sand…', 0.95 * ++done / jobs.length); } }));
      const [sky, ...parts] = out; progress('Placing the splats…', 0.96);
      const s = await ask(team[0], 'finish', [parts, sky], [sky.data.buffer, ...parts.flatMap(p => [p.T0.buffer, p.T1.buffer, p.T2.buffer, p.T3.buffer, p.T4.buffer, p.tag.buffer, ...(p.bed ? [p.bed.buffer] : [])])]), x = s.path[0][0], y = SplatTide.landAt(s.land, x, START);
      return Object.assign(s, {cam: [x, y + EYE, START], yaw: 0, pitch: -0.05, unit: 1, floorY: y, skyAt: 1100, thin: 14, under: true, sight: 900, width: 26, always: true, dry: true, loop: {a: {x, y: 0, z: 0, yaw: 0}, b: {x, y: 0, z: -LEN, yaw: 0}, path: s.path}});
    } finally { team.forEach(w => w.terminate()); URL.revokeObjectURL(url); }
  }
  const LEN = 320, EYE = 1.75, START = -1;                                                         // where you begin, along the way
  Object.assign(globalThis.SplatTide = globalThis.SplatTide || {}, {makeDunes, dunesWorker});
})();
