/* Splat Tide: the Corridor experiment as a point cloud, made entirely in code. A hallway whose four walls are cut into blocks of uneven size, some standing out into it: black, drawn
   by their edges, with a grid on their faces, balls of light that run round them and long streaks of light along the walls. Every block moves in and out by itself.

   It gives a store for SplatTide.createScene. The hallway is LEN metres long and joins itself end to end. One unit is one metre, y up, the middle of the hallway at x 0, y 0; it runs
   along -z. Nothing that moves or shines is built in: store.who says for every splat which block it belongs to and what it is a part of, and engine.js (hallNow, SH_HALL) moves the
   blocks, runs the balls and lights the streaks from the clock alone, so that a moment always looks the same. */
'use strict';
(() => {
  // how it is built (each change builds it again). The other controls only change how it is drawn
  const HALL = {seed: 7, width: 13, height: 9, lanes: 3, length: 15, cuts: 0.45};
  // what a splat is a part of (in t0.w, 262144 each). SLAB: the flat floor that takes the place of the blocks there
  const PART = {face: 0, edge: 1, wire: 2, streak: 4, ball: 6, slab: 7};

  /* runs in a worker, so it uses nothing from outside. fine: the share of tiles (1: all), TW: the width of the store's pictures */
  function corridorWorker(how, fine, TW, PART, tell) {
    const {sin, cos, sqrt, abs, min, max, floor, ceil, round, hypot, PI, exp, log} = Math, LEN = 240, HW = how.width / 2, HH = how.height / 2, STEP = 2.1, DEEP = 2.6;      // (STEP: how far a block may stand out, DEEP: how far its sides go back into the wall)
    let s0 = how.seed * 2654435761 >>> 0; const rand = () => { s0 = s0 + 0x6d2b79f5 | 0; let t = Math.imul(s0 ^ s0 >>> 15, 1 | s0); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, rnd = (a, b) => a + (b - a) * rand(), clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t;

    // ---------------------------------------------------------------- the blocks. Each wall is cut into stretches, a stretch into lanes, a lane into blocks, some of those once more
    // walls: 0 left, 1 right, 2 floor, 3 ceiling. A block: across it from a to b, along the hallway from z0 to z1, out: how far it stands out
    const blocks = [], MINT = 1.1, MINZ = 2.2;
    for (let w = 0; w < 4; w++) {
      const lo = w < 2 ? -HH : -HW, hi = -lo; let z = 0;
      while (z < LEN - 1) {
        let end = z + how.length * rnd(1.6, 3.4); if (LEN - end < how.length) end = LEN;
        const n = clamp(round(how.lanes + rnd(-1, 1)), 1, floor((hi - lo) / MINT)), hs = Array.from({length: n}, () => rnd(0.4, 1.7)), sum = hs.reduce((a, b) => a + b, 0); let a = lo;
        for (let i = 0; i < n; i++) {
          const b = i === n - 1 ? hi : a + hs[i] / sum * (hi - lo); let at = z;
          while (at < end - 0.01) { let to = at + how.length * (1 + rnd(-0.5, 0.5)); if (end - to < how.length * 0.45) to = end; piece(w, a, b, at, to, 0); at = to; }
          a = b;
        }
        z = end;
      }
    }
    function piece(w, a, b, z0, z1, deep) {
      const wide = b - a > MINT * 2.2, long = z1 - z0 > MINZ * 2.2;
      if (deep < 3 && rand() < how.cuts && (wide || long) && blocks.length < 990) {
        if (wide && (!long || rand() < 0.5)) { const m = mix(a + MINT, b - MINT, rnd(0.2, 0.8)); piece(w, a, m, z0, z1, deep + 1); piece(w, m, b, z0, z1, deep + 1); } else { const m = mix(z0 + MINZ, z1 - MINZ, rnd(0.2, 0.8)); piece(w, a, b, z0, m, deep + 1); piece(w, a, b, m, z1, deep + 1); }
        return;
      }
      if (blocks.length < 1022) blocks.push({w, a, b, z0, z1, out: rand() < 0.58 ? rnd(0.15, STEP) : 0});
    }

    // ---------------------------------------------------------------- the tiles
    let cap = 1 << 18, n = 0, P = new Float32Array(cap * 3), D = new Float32Array(cap * 6), S = new Float32Array(cap * 2), C = new Uint8Array(cap * 4), W = new Uint8Array(cap * 4), K = new Uint8Array(cap);
    // o: its middle, l: the way of its first side, f: the way it faces, a b: half its sides, part, id: its block (from 1), num: a number of its own, more: what else the shader is told
    function tile(o, l, f, a, b, part, id = 0, wall = 0, num = 0, more = 0) {
      if (n === cap) { cap *= 2; const grow = (q, m) => { const w = new q.constructor(cap * m); w.set(q); return w; }; P = grow(P, 3); D = grow(D, 6); S = grow(S, 2); C = grow(C, 4); W = grow(W, 4); K = grow(K, 1); }
      if (a < b) { l = [f[1] * l[2] - f[2] * l[1], f[2] * l[0] - f[0] * l[2], f[0] * l[1] - f[1] * l[0]]; [a, b] = [b, a]; }
      P.set(o, n * 3); D.set(l, n * 6); D.set(f, n * 6 + 3); S[n * 2] = a; S[n * 2 + 1] = b; const v = part === PART.face || part === PART.slab ? 9 + 5 * rand() : 210; C[n * 4] = v * 0.85; C[n * 4 + 1] = v * 0.95; C[n * 4 + 2] = v * 1.1; C[n * 4 + 3] = part === PART.face || part === PART.slab ? 252 : 254;
      W[n * 4] = id & 255; W[n * 4 + 1] = id >> 8 | wall << 6; W[n * 4 + 2] = num; W[n * 4 + 3] = more; K[n++] = part;
    }
    // a rectangle of tiles about 'big' wide: o its corner, u v its two sides, f the way it faces
    function sheet(o, u, v, f, big, lay) { const lu = hypot(...u), lv = hypot(...v), nu = max(1, round(lu / big)), nv = max(1, round(lv / big)), d = u.map(q => q / lu); for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const x = (i + 0.5) / nu, y = (j + 0.5) / nv, at = [0, 1, 2].map(k => o[k] + u[k] * x + v[k] * y); lay(at, d, f, lu / nu * 0.51, lv / nv * 0.51); } }
    // a thin strip from p to q, facing f, r half as wide
    function strip(p, q, f, r, part, id, wall, num, more = 0, long = 1.2) { const d = q.map((v, i) => v - p[i]), l = hypot(...d), m = max(1, ceil(l / long)), e = d.map(v => v / l); for (let i = 0; i < m; i++) { const t = (i + 0.5) / m; tile(p.map((v, k) => v + d[k] * t), e, f, l / m * 0.505, r, part, id, wall, num, more); } }

    // where the streaks run: across each wall. More of them, and brighter, toward the foot of the walls, as light that has sunk down
    const streaks = [0, 1, 2, 3].map(w => { const out = [], half = w < 2 ? HH : HW, many = w < 2 ? 78 : w === 3 ? 22 : 34;
      for (let i = 0; i < many; i++) { const t = w < 2 ? rand() ** 1.75 : rand(), at = mix(-half + 0.08, half - 0.08, t), low = w < 2 ? 1 - t : 0.35 + 0.5 * abs(at) / half, thick = rand(); out.push({at, r: 0.008 + 0.012 * rand() + (thick > 0.8 ? 0.05 * low * rand() : 0), num: 1 + floor(rand() * 254), hot: clamp(round(255 * (0.12 + 0.6 * low * low + 0.5 * rand() ** 4)), 20, 255)}); } return out; });
    const lit = (w, at) => { let k = 0; for (const s of streaks[w]) { const d = abs(s.at - at); if (d < 1.6) k += s.hot / 255 * (0.5 + s.r * 20) * exp(-d * 3.2); } return clamp(round(90 * k), 0, 255); };

    // a place on a wall: across it, how far into the hallway from where it stands, along the hallway
    const put = (w, at, into, z) => w === 0 ? [-HW + into, at, -z] : w === 1 ? [HW - into, at, -z] : w === 2 ? [at, -HH + into, -z] : [at, HH - into, -z];
    const FACE = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]], ACROSS = [[0, 1, 0], [0, 1, 0], [1, 0, 0], [1, 0, 0]], neg = v => v.map(q => -q), balls = [], Z = [0, 0, -1];
    tell('Cutting the walls…', 0.1);
    blocks.forEach(({w, a, b, z0, z1, out}, i) => {
      const id = i + 1, f = FACE[w], x = ACROSS[w], q = (at, into, z) => put(w, at, into, z), span = (p, e) => e.map((v, k) => v - p[k]), back = -DEEP, num = 1 + floor(rand() * 254), big = 0.62 / sqrt(fine);
      const c0 = q(a, out, z0); sheet(c0, span(c0, q(a, out, z1)), span(c0, q(b, out, z0)), f, big, (o, l, g, r, s) => tile(o, l, g, r, s, PART.face, id, w, num, lit(w, w < 2 ? o[1] : o[0])));
      for (const [p, e, face] of [[q(a, out, z0), q(a, out, z1), neg(x)], [q(b, out, z0), q(b, out, z1), x], [q(a, out, z0), q(b, out, z0), neg(Z)], [q(a, out, z1), q(b, out, z1), Z]]) sheet(p, span(p, e), f.map(v => v * (back - out)), face, big * 1.25, (o, l, g, r, s) => tile(o, l, g, r, s, PART.face, id, w, num, 0));
      // its edges: each a strip on both of the faces that meet there
      const r = 0.017, up = out + 0.006, corner = [[a, z0], [b, z0], [b, z1], [a, z1]], side = [neg(Z), x, Z, neg(x)];
      corner.forEach(([at, z], k) => { const [at2, y2] = corner[(k + 1) % 4], g = side[k], off = v => v.map((c, m) => c + g[m] * 0.006), inn = g.map(v => -v * r); strip(q(at, up, z).map((v, m) => v + inn[m]), q(at2, up, y2).map((v, m) => v + inn[m]), f, r, PART.edge, id, w, num); strip(off(q(at, out - r, z)), off(q(at2, out - r, y2)), g, r, PART.edge, id, w, num);
        // and the one that goes back into the wall from this corner
        const h = side[(k + 3) % 4]; for (const [m, o] of [[g, h], [h, g]]) { const s = v => v.map((c, t) => c + m[t] * 0.006 - o[t] * r); strip(s(q(at, out, z)), s(q(at, -1.6, z)), m, r, PART.edge, id, w, num, 1); } });
      // the grid on its face
      const nu = clamp(round((z1 - z0) / 2.6), 1, 9), nv = clamp(round((b - a) / 2.6), 1, 8), thin = 0.0075; for (let k = 1; k < nu; k++) { const z = mix(z0, z1, k / nu); strip(q(a, up, z), q(b, up, z), f, thin, PART.wire, id, w, num); } for (let k = 1; k < nv; k++) { const at = mix(a, b, k / nv); strip(q(at, up, z0), q(at, up, z1), f, thin, PART.wire, id, w, num); }
      // the streaks that cross it: each goes on over the next block, only farther in or out
      for (const s of streaks[w]) if (s.at - s.r > a && s.at + s.r < b) strip(q(s.at, out + 0.012, z0), q(s.at, out + 0.012, z1), f, s.r, PART.streak, id, w, s.num, s.hot, 1.5);
      if (balls.length < 254 && rand() < 0.34 && b - a > 1.4) balls.push({block: i, speed: rnd(0.25, 1) * (rand() < 0.5 ? -1 : 1), from: rand(), big: rnd(0.7, 1.25)});
    });
    // the balls of light: built round the middle of nowhere, the engine puts each where it is now
    const MANY = 90; balls.forEach((o, i) => { const r = 0.2 * o.big, {w, z0, z1} = blocks[o.block]; for (let k = 0; k < MANY; k++) { const y = 1 - 2 * (k + 0.5) / MANY, s = sqrt(1 - y * y), t = k * 2.399963, f = [s * cos(t), y, s * sin(t)], l = [-sin(t), 0, cos(t)]; tile(put(w, 0, 0, (z0 + z1) / 2).map((v, m) => v + f[m] * r), l, f, r * 0.2, r * 0.2, PART.ball, o.block + 1, w, i, 0); } });
    // the flat floor
    { const c = [-HW - 0.3, -HH, 0]; sheet(c, [0, 0, -LEN], [how.width + 0.6, 0, 0], [0, 1, 0], 0.62 / sqrt(fine), (o, l, g, r, s) => tile(o, l, g, r, s, PART.slab)); }

    // ---------------------------------------------------------------- laid out as SplatTide.makeStore does
    tell('Placing the tiles…', 0.8);
    const h = ceil(n / TW), t0 = new Float32Array(TW * h * 4), t1 = new Uint8Array(TW * h * 4), t2 = new Uint8Array(TW * h * 4), who = new Uint8Array(TW * h * 4), to = new Uint32Array(n); for (let i = 0; i < n; i++) to[i] = i; for (let i = n - 1; i > 0; i--) { const j = floor(rand() * (i + 1)), v = to[i]; to[i] = to[j]; to[j] = v; }
    const code = v => clamp(round((log(max(v, 1e-5)) + 10) * 16), 0, 255);
    for (let i = 0; i < n; i++) {
      const q = to[i] * 4, [lx, ly, lz, nx, ny, nz] = D.subarray(i * 6, i * 6 + 6);
      t0[q] = P[i * 3]; t0[q + 1] = P[i * 3 + 1]; t0[q + 2] = P[i * 3 + 2]; t0[q + 3] = code(S[i * 2]) + 256 * code(S[i * 2 + 1]) + 262144 * K[i]; t1[q] = code(0.004); for (let k = 0; k < 4; k++) { t2[q + k] = C[i * 4 + k]; who[q + k] = W[i * 4 + k]; }
      const mx = ny * lz - nz * ly, my = nz * lx - nx * lz, mz = nx * ly - ny * lx, tr = lx + my + nz; let qw, qx, qy, qz;
      if (tr > 0) { const s = sqrt(tr + 1) * 2; qw = s / 4; qx = (mz - ny) / s; qy = (nx - lz) / s; qz = (ly - mx) / s; } else if (lx > my && lx > nz) { const s = sqrt(1 + lx - my - nz) * 2; qw = (mz - ny) / s; qx = s / 4; qy = (mx + ly) / s; qz = (nx + lz) / s; } else if (my > nz) { const s = sqrt(1 + my - lx - nz) * 2; qw = (nx - lz) / s; qx = (mx + ly) / s; qy = s / 4; qz = (ny + mz) / s; } else { const s = sqrt(1 + nz - lx - my) * 2; qw = (ly - mx) / s; qx = (nx + lz) / s; qy = (ny + mz) / s; qz = s / 4; }
      // (only three of the four numbers are kept, and the fourth is only exact when it is large; a tile looks the same turned half round on its face, so it is turned if that helps)
      if (abs(qz) > abs(qw)) [qx, qy, qz, qw] = [qy, -qx, qw, -qz];
      if (qw < 0) { qx = -qx; qy = -qy; qz = -qz; } t1[q + 1] = round(qx * 127.5 + 127.5); t1[q + 2] = round(qy * 127.5 + 127.5); t1[q + 3] = round(qz * 127.5 + 127.5);
    }
    // the air: hardly any light in it, just thick enough for the far end to be lost
    const GX = 8, GY = 8, GZ = 62, VX = 3, VZ = 4, data = new Float32Array(GX * GY * GZ * 4); for (let i = 0; i < data.length; i += 4) { data[i] = 0.05; data[i + 1] = 0.066; data[i + 2] = 0.09; data[i + 3] = 0.011; }
    const road = new Float32Array(LEN * 12); for (let i = 0; i < LEN; i++) { road.set([0, -HH, -i, 1], i * 4); road.set([1, 0, 0, 0], (LEN + i) * 4); road.set([0, 1, 0, 0], (2 * LEN + i) * 4); }
    const way = []; for (let s = 0; s <= LEN; s += 4) way.push([0, 0, -s]);
    return {n, h, t0, t1, t2, who, hall: {len: LEN, width: how.width, height: how.height, blocks: new Float32Array(blocks.flatMap(b => [b.w, b.a, b.b, b.z0, b.z1, b.out])), balls: new Float32Array(balls.flatMap(b => [b.block, b.speed, b.from, b.big]))}, road: {n: LEN, half: HW + 0.6, data: road, smooth: 1, slab: true, clear: 0.85},
      air: {mist: true, nx: GX, ny: GY, nz: GZ, x: -GX * VX / 2, y: -GY * VX / 2, z: -LEN - VZ, sx: VX, sy: VX, sz: VZ, along: [0, 0, -LEN], reach: 220, near: 1, own: 1, data}, cam: [0, -HH * 0.12, 0], yaw: 0, pitch: 0, unit: 1.6, floorY: -HH, skyAt: 5000, thin: 90, crisp: 3.5, whole: true, wallsEnd: 400, dry: true, sight: 260, always: true, warps: {reach: 240, turn: 100}, loop: {a: {x: 0, y: 0, z: 0, yaw: 0}, b: {x: 0, y: 0, z: -LEN, yaw: 0}, way}};
  }

  function makeCorridor(progress = () => {}, how = {}) {
    const small = matchMedia('(pointer:coarse)').matches, code = `const make = ${corridorWorker}; onmessage = e => { try { const {how, fine, TW, PART} = e.data, s = make(how, fine, TW, PART, (t, k) => postMessage({t, k})); postMessage({s}, [s.t0, s.t1, s.t2, s.who, s.hall.blocks, s.hall.balls, s.road.data, s.air.data].map(v => v.buffer)); } catch (x) { postMessage({bad: String(x && x.message || x)}); } };`;
    const url = URL.createObjectURL(new Blob([code], {type: 'text/javascript'})), w = new Worker(url), no = m => new Error('The corridor couldn\'t be built: ' + (m || 'no memory'));
    return new Promise((yes, fail) => { w.onmessage = e => { const m = e.data; if (m.t) progress(m.t, m.k); else if (m.s) yes(m.s); else fail(no(m.bad)); }; w.onerror = e => fail(no(e.message)); w.postMessage({how: {...HALL, ...how}, fine: small ? 0.6 : 1, TW: SplatTide.makeStore(1).t0.length / 4, PART}); }).finally(() => { w.terminate(); URL.revokeObjectURL(url); });
  }
  Object.assign(globalThis.SplatTide = globalThis.SplatTide || {}, {makeCorridor, corridorWorker, HALL, HALLPART: PART});
})();
