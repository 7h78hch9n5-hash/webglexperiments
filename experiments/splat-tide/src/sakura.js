/* Splat Tide: a street that runs downhill between cherry trees in blossom, on a spring evening, made entirely in code, after the owner's own Blender scene "Sakura
   Hill". Nothing is loaded: the trees are grown, the walls, houses, lamps and wires are built from rules, and then the light of the sky, of a low sun and of the
   lamps is followed through it all, in the browser, in the background. It gives a store for SplatTide.createScene, as alley.js does.

   The street is straight and falls evenly, and after 56 m it begins anew, 7.2 m lower: so it goes downhill for ever. Metres, y up, you look along -z. */
'use strict';
(() => {
  /* everything in here runs in workers, so it uses nothing from outside */
  function sakuraWorker() {
    const {sin, cos, sqrt, abs, min, max, floor, round, hypot, PI, exp} = Math, TAU = 2 * PI;
    const LEN = 56, DROP = 7.2, SLOPE = DROP / LEN, HW = 2.4, LOTS = 6, LOT = LEN / LOTS;           // one repeat, how far it falls, half the road's width, the plots along it
    const VOX = 0.1, NX = 400, NY = 232, NZ = 560, X0 = -20, Y0 = -8.8, DY = 72;                     // the grid the light travels through; one repeat is a whole number of cells
    const LEAF = 0.22;                                                                              // how much light a cell of blossom stops
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t, step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const dice = s => () => { s |= 0; s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    let rnd = dice(20260404);
    const some = (a, b) => a + (b - a) * rnd(), one = l => l[floor(rnd() * l.length)], unit = v => { const l = hypot(...v) || 1; return v.map(x => x / l); };
    const road = z => SLOPE * z;

    // ---------------------------------------------------------------- the sky: a low sun ahead, a little to the right; cream near it, rose and lilac round it
    const SUN = unit([0.24, 0.185, -0.95]), SUNLIGHT = [2.2, 1.36, 0.8];
    function sky(x, y, z) {
      const up = max(0, y), near = max(0, x * SUN[0] + y * SUN[1] + z * SUN[2]), low = exp(-up * 3.4), side = 0.5 + 0.5 * near ** 3, w = near ** 7, h = near ** 90;
      return [mix(0.60, 0.98, low * side) + 0.36 * w + 0.5 * h, mix(0.585, 0.755, low * side) + 0.25 * w + 0.42 * h, mix(0.74, 0.735, low) + 0.06 * w + 0.3 * h];
    }

    // ---------------------------------------------------------------- building
    function build(fine) {
      const roll = dice(7), cloud = new Float32Array(32768); for (let i = 0; i < 32768; i++) cloud[i] = roll();
      const noise = (x, y, z) => { const a = floor(x), b = floor(y), c = floor(z); let u = x - a, v = y - b, w = z - c; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w);
        const at = (i, j, k) => cloud[(i & 31) | (j & 31) << 5 | (k & 31) << 10], a1 = a + 1, b1 = b + 1, c1 = c + 1;
        return mix(mix(mix(at(a, b, c), at(a1, b, c), u), mix(at(a, b1, c), at(a1, b1, c), u), v), mix(mix(at(a, b, c1), at(a1, b, c1), u), mix(at(a, b1, c1), at(a1, b1, c1), u), v), w); };
      const rough = (x, y, z, s) => 0.55 * noise(x * s, y * s, z * s) + 0.3 * noise(x * s * 2.1 + 9, y * s * 2.1, z * s * 2.1) + 0.15 * noise(x * s * 4.3, y * s * 4.3 + 5, z * s * 4.3);
      const hash = (a, b, c = 0) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };

      // the splats: place, direction, colour, what it shines, size, kind (1 road, 2 light passes, 4 round, 8 far off, 16 blossom or leaf, 32 a petal in the air)
      let cap = 1 << 20, n = 0, P = new Float32Array(cap * 3), N = new Int8Array(cap * 3), A = new Uint8Array(cap * 3), S = new Float32Array(cap), K = new Uint8Array(cap), shine = [], shines = [], lamps = [], solid = [];
      const grow = () => { cap *= 2; const g = a => { const b = new a.constructor(a.length * 2); b.set(a); return b; }; P = g(P); N = g(N); A = g(A); S = g(S); K = g(K); };
      const m = {x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, er: 0, eg: 0, eb: 0, d: 0};                                             // what a material reads and answers
      const one1 = (x, y, z, nx, ny, nz, s, k) => {
        if (n === cap) grow(); const i = n * 3; P[i] = x; P[i + 1] = y; P[i + 2] = z; N[i] = nx * 127; N[i + 1] = ny * 127; N[i + 2] = nz * 127;
        A[i] = 255 * sqrt(clamp(m.r, 0, 1)); A[i + 1] = 255 * sqrt(clamp(m.g, 0, 1)); A[i + 2] = 255 * sqrt(clamp(m.b, 0, 1)); S[n] = s; K[n] = k;
        if (m.er + m.eg + m.eb > 0) { shine.push(n); shines.push(m.er, m.eg, m.eb); } n++;
      };
      // whatever reaches past an end of the repeat goes on at its other end; and half a metre is there twice, for the seam
      const put = (x, y, z, nx, ny, nz, s, k) => {
        while (z > 0) { z -= LEN; y -= DROP; } while (z <= -LEN) { z += LEN; y += DROP; } one1(x, y, z, nx, ny, nz, s, k);
        if (z > -0.5) one1(x, y - DROP, z - LEN, nx, ny, nz, s, k); else if (z < 0.5 - LEN) one1(x, y + DROP, z + LEN, nx, ny, nz, s, k);
      };
      const paint = (r, g, b) => { m.r = r; m.g = g; m.b = b; }, light = (c, k) => { m.er = c[0] * k; m.eg = c[1] * k; m.eb = c[2] * k; }, shade = k => { m.r *= k; m.g *= k; m.b *= k; }, dark = () => { m.er = m.eg = m.eb = m.d = 0; };
      const toward = (r, g, b, t) => { m.r = mix(m.r, r, t); m.g = mix(m.g, g, t); m.b = mix(m.b, b, t); };
      let kind = 0;
      // a flat piece: from o along u and v (unit directions), its front where u x v points. mat(a, b) paints m, and says false where there is nothing
      function flat(o, u, v, lu, lv, sp, mat) {
        if (lu <= 0 || lv <= 0) return; sp /= fine; const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0], ku = max(1, round(lu / sp)), kv = max(1, round(lv / sp)), su = lu / ku, sv = lv / kv;
        for (let j = 0; j < kv; j++) for (let i = 0; i < ku; i++) {
          const a = (i + 0.5 + (rnd() - 0.5) * 0.7) * su, b = (j + 0.5 + (rnd() - 0.5) * 0.7) * sv; dark();
          m.x = o[0] + u[0] * a + v[0] * b; m.y = o[1] + u[1] * a + v[1] * b; m.z = o[2] + u[2] * a + v[2] * b;
          if (mat(a, b) === false) continue; put(m.x + nx * m.d, m.y + ny * m.d, m.z + nz * m.d, nx, ny, nz, max(su, sv), kind);
        }
      }
      // a frame to build in: o a corner on the ground, u to the right as you face it, n toward you. at(right, up, out)
      const UP = [0, 1, 0], neg = v => [-v[0], -v[1], -v[2]];
      const frame = (x, y, z, ux, uz) => ({u: [ux, 0, uz], n: [-uz, 0, ux], at: (a, h, d) => [x + ux * a - uz * d, y + h, z + uz * a + ux * d]});
      const front = (F, a, h, d, la, lh, sp, mat) => flat(F.at(a, h, d), F.u, UP, la, lh, sp, mat);
      // a box; skip: the sides not to make, of 'l r t b k f' (left, right, top, bottom, back, front)
      function box(F, a, h, d, la, lh, ld, sp, mat, skip = 'kb') {
        const has = c => !skip.includes(c);
        if (has('f')) flat(F.at(a, h, d + ld), F.u, UP, la, lh, sp, mat);
        if (has('k')) flat(F.at(a + la, h, d), neg(F.u), UP, la, lh, sp, mat);
        if (has('l')) flat(F.at(a, h, d), F.n, UP, ld, lh, sp, mat);
        if (has('r')) flat(F.at(a + la, h, d + ld), neg(F.n), UP, ld, lh, sp, mat);
        if (has('t')) flat(F.at(a, h + lh, d + ld), F.u, neg(F.n), la, ld, sp, mat);
        if (has('b')) flat(F.at(a, h, d), F.u, F.n, la, ld, sp, mat);
      }
      // a round bar from p to q; thin ones are a string of beads
      function bar(p, q, r, sp, mat, taper = 1) {
        const l = hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (l < 1e-4) return; const t = [(q[0] - p[0]) / l, (q[1] - p[1]) / l, (q[2] - p[2]) / l], h = abs(t[1]) > 0.9 ? [1, 0, 0] : UP;
        const e = unit([t[1] * h[2] - t[2] * h[1], t[2] * h[0] - t[0] * h[2], t[0] * h[1] - t[1] * h[0]]), f = [t[1] * e[2] - t[2] * e[1], t[2] * e[0] - t[0] * e[2], t[0] * e[1] - t[1] * e[0]];
        const thin = r < 0.013, s = thin ? max(r * 1.3, sp) : sp / fine, k = thin ? 1 : max(5, round(TAU * r / s)), ks = max(1, round(l / s));
        for (let j = 0; j < ks; j++) for (let i = 0; i < k; i++) {
          const b = (j + rnd()) / ks, w = (i + rnd()) / k * TAU, c = cos(w), d = sin(w), R = thin ? 0 : r * mix(1, taper, b), x = e[0] * c + f[0] * d, y = e[1] * c + f[1] * d, z = e[2] * c + f[2] * d; dark();
          m.x = p[0] + t[0] * l * b + x * R; m.y = p[1] + t[1] * l * b + y * R; m.z = p[2] + t[2] * l * b + z * R;
          if (mat(w / TAU, b * l) === false) continue; put(m.x, m.y, m.z, x, y, z, thin ? max(r * 1.7, s) : s, kind | (r < 0.05 ? 2 : 0) | (thin ? 4 : 0));
        }
      }
      const line = (pts, r, sp, mat) => { for (let i = 1; i < pts.length; i++) bar(pts[i - 1], pts[i], r, sp, mat); };
      const cable = (p, q, sag, r = 0.009) => { const l = [], k = 22; for (let i = 0; i <= k; i++) { const t = i / k; l.push([mix(p[0], q[0], t), mix(p[1], q[1], t) - sag * 4 * t * (1 - t), mix(p[2], q[2], t)]); } line(l, r, 0.014, () => paint(0.02, 0.018, 0.022)); };

      // ---------------------------------------------------------------- materials
      const WARM = [1, 0.58, 0.25], SOFT = [1, 0.74, 0.44];
      const plain = (r, g, b, k = 0.3) => () => { paint(r, g, b); shade(1 - k + 2 * k * noise(m.x * 9, m.y * 9, m.z * 9)); };
      const iron = plain(0.03, 0.028, 0.032), pale = plain(0.36, 0.35, 0.34), timber = plain(0.075, 0.045, 0.032);
      // rain has run down it, and moss has come up from the ground
      const weather = (k = 1, foot = -1e9) => { const q = m.x + m.z, run = 0.6 * noise(q * 9, m.y * 0.3, 3) + 0.4 * noise(q * 31, m.y * 0.6, 11); shade(1 - k * (0.34 * step(0.5, 0.78, run) + 0.3 * (1 - rough(m.x, m.y, m.z, 0.9)))); const wet = step(0.55, 0, m.y - foot - 0.3 * noise(q * 3, 1, 9)); if (wet) toward(0.05, 0.06, 0.03, 0.55 * k * wet); };
      // field stones laid in a wall: each its own colour and bulge
      const stones = (sz, c, moss = 0) => (a, b) => {
        const u = a / sz, v = b / (sz * 0.72), i0 = floor(u), j0 = floor(v); let d1 = 9, d2 = 9, id = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const p = i0 + i, q = j0 + j, x = p + 0.5 + 0.62 * (hash(p, q, 1) - 0.5) + 0.5 * (q & 1), y = q + 0.5 + 0.55 * (hash(p, q, 2) - 0.5), e = max(abs(u - x), abs(v - y)) * 0.55 + 0.6 * hypot(u - x, v - y); if (e < d1) { d2 = d1; d1 = e; id = hash(p, q, 3); } else if (e < d2) d2 = e; }
        const gap = d2 - d1, face = step(0.02, 0.2, gap), r = rough(m.x, m.y, m.z, 6);
        paint(...c); shade((0.6 + 0.75 * id) * (0.65 + 0.7 * r)); if (id > 0.7) toward(0.3, 0.22, 0.16, 0.3); if (gap < 0.05) { paint(0.05, 0.043, 0.04); } m.d = 0.055 * face * (0.6 + 0.4 * id) + 0.015 * r; m.tilt = face < 1 ? 1 : 0;
        if (moss) toward(0.07, 0.085, 0.03, moss * step(0.5, 0.72, rough(m.x + 4, m.y, m.z, 1.3)));
      };
      const blocks = c => (a, b) => { const row = floor(b / 0.2), x = a / 0.4 + (row & 1) * 0.5, i = floor(x), v = hash(row, i, 5); paint(...c); shade((0.75 + 0.4 * v) * (0.7 + 0.6 * rough(m.x, m.y, m.z, 7))); if (abs(x - i - 0.5) > 0.475 || abs(b / 0.2 - row - 0.5) > 0.45) { shade(0.4); m.d = -0.012; } };
      const plaster = c => () => { paint(...c); shade(0.82 + 0.3 * rough(m.x, m.y, m.z, 2.2)); weather(0.55); };
      const boards = c => a => { const i = floor(a / 0.16), v = hash(i, 1, 9); paint(...c); shade((0.65 + 0.6 * v) * (0.78 + 0.44 * noise(a * 46, m.y * 1.3, i))); if (a / 0.16 - i < 0.09) { shade(0.28); m.d = -0.008; } weather(0.4); };
      // roof tiles: rows that overlap, each tile a wave
      const tiles = c => (a, b) => { const w = a / 0.27, r = b / 0.24, j = floor(r), v = hash(floor(w), j, 4), f = r - j, q = w - floor(w); paint(...c); m.d = 0.03 * sin(q * PI) ** 0.6 + 0.022 * f; shade((0.72 + 0.45 * v) * (q < 0.1 ? 0.35 : 1) * (f > 0.9 ? 0.4 : 1) * (0.8 + 0.4 * noise(m.x * 3, m.y * 3, m.z * 3))); if (v > 0.6 && noise(m.x * 0.8 + 3, 1, m.z * 0.8) > 0.55) toward(0.09, 0.1, 0.05, 0.4); };
      const petalColour = t => paint(mix(0.99, 0.95, t), mix(0.81, 0.47, t), mix(0.89, 0.68, t));

      // ---------------------------------------------------------------- the trees
      /* a cloud of blossom, as a cherry carries it at the end of its limbs: several round heads grown together, wider than high. The petals sit on the outside of
         the heads, pale where they face the sky and deeper pink underneath, over a darker filling, so each cloud has a lit side, a shaded side and an edge. */
      const SKYWARD = unit([0.16, 0.86, -0.42]);
      function puff(c, R, many, size, tone) {
        const heads = [[c[0], c[1], c[2], R * 0.72]], k = 7 + floor(rnd() * 4), w0 = rnd() * TAU; let skin = heads[0][3] ** 2;
        for (let i = 0; i < k; i++) { const y = 1 - 1.7 * (i + 0.5) / k, q = sqrt(1 - y * y), w = w0 + i * 2.39996, r = R * some(0.34, 0.5), o = R * some(0.55, 0.78); heads.push([c[0] + cos(w) * q * o * 1.15, c[1] + y * o * 0.72, c[2] + sin(w) * q * o * 1.15, r]); skin += r * r; }
        const within = (x, y, z, but, f) => { for (let i = 0; i < heads.length; i++) if (i !== but) { const h = heads[i], a = x - h[0], b = (y - h[1]) / 0.86, d = z - h[2]; if (a * a + b * b + d * d < h[3] * h[3] * f) return true; } return false; };
        const lay = (h, i, count, deep) => { for (let j = 0; j < count; j++) {
          const y = 2 * rnd() - 1, q = sqrt(1 - y * y), w = rnd() * TAU, u = cos(w) * q, v = sin(w) * q, stray = !deep && rnd() < 0.09, r = h[3] * (deep ? 0.78 : stray ? some(1.05, 1.4) : 1.06 - 0.26 * rnd() ** 2), x = h[0] + u * r, yy = h[1] + y * r * 0.86, z = h[2] + v * r;
          if (within(x, yy, z, i, 0.7)) continue;
          // which way it faces: its own head's roundness, and the whole cloud's
          const g = unit([x - c[0], (yy - c[1]) * 1.5, z - c[2]]), f = 0.5 + 0.5 * (0.55 * (u * SKYWARD[0] + y * SKYWARD[1] + v * SKYWARD[2]) + 0.45 * (g[0] * SKYWARD[0] + g[1] * SKYWARD[1] + g[2] * SKYWARD[2])), in1 = clamp((1.06 - r / h[3]) / 0.26, 0, 1); dark();
          petalColour(clamp(tone + some(-0.2, 0.2) + 0.42 * (1 - f) + (deep ? 0.35 : 0.2 * in1), 0, 1)); shade((0.68 + 0.42 * f) * (deep ? 0.72 : 1 - 0.22 * in1) * some(0.9, 1.1));
          const d = deep ? [u, y, v] : unit([u * 0.9 + some(-0.75, 0.75), y * 0.9 + some(-0.75, 0.75), v * 0.9 + some(-0.75, 0.75)]); put(x, yy, z, d[0], d[1], d[2], deep ? h[3] * 0.3 : size * some(0.7, 1.35), 16);
        } };
        heads.forEach((h, i) => { lay(h, i, 34, true); lay(h, i, many * h[3] * h[3] / skin, false); });
      }
      // a few flowers along a twig, so that light and sky come through between the clouds
      const spray = (q, R, many, size, tone) => { for (let i = 0; i < many; i++) { const d = unit([some(-1, 1), some(-1, 1), some(-1, 1)]), r = R * rnd() ** 0.7; dark(); petalColour(clamp(tone + some(-0.25, 0.25), 0, 1)); shade(some(0.8, 1.05)); put(q[0] + some(-1, 1) * r, q[1] + some(-0.7, 0.7) * r, q[2] + some(-1, 1) * r, d[0], d[1], d[2], size * some(0.7, 1.2), 16); } };
      const bark = () => { paint(0.075, 0.052, 0.045); shade(0.55 + 0.9 * noise(m.x * 12, m.y * 5, m.z * 12)); if (noise(m.x * 5, m.y * 22, m.z * 5) > 0.72) shade(1.9); };
      /* a cherry tree, grown: a short trunk that forks low, limbs that reach out and rise, twigs that droop a little under their flowers. size: about its height / 7 m.
         lean: which way it reaches (toward the street) */
      function tree(p, size, lean, full, far) {
        const puffs = [], sp = far ? 0.06 : 0.032; let budget = 900;
        const limb = (a, d, len, r, deep) => {
          const parts = deep === 0 ? 5 : 4; let q = a, v = d, rr = r;
          for (let i = 0; i < parts; i++) {
            v = unit([v[0] + some(-0.24, 0.24), v[1] + some(-0.18, 0.18) + (deep < 2 ? 0.1 : -0.03), v[2] + some(-0.24, 0.24)]); const l = len / parts, e = [q[0] + v[0] * l, q[1] + v[1] * l, q[2] + v[2] * l], r2 = rr * (deep ? 0.8 : 0.9);
            if (rr > 0.012 && !(far && deep > 2)) bar(q, e, rr, min(sp, rr * 1.1), bark, r2 / rr); q = e; rr = r2;
            if (deep >= 2 && (i > 0 || deep > 2)) puffs.push([q, deep]);
            if (deep > 0 && deep < 4 && i > 0 && i < parts - 1 && rnd() < 0.62 && budget-- > 0) limb(q, unit([v[0] + some(-1, 1), v[1] + some(-0.35, 0.65), v[2] + some(-1, 1)]), len * some(0.5, 0.72), rr * 0.62, deep + 1);
          }
          if (deep < 4 && budget-- > 0) { const k = deep === 0 ? 5 : rnd() < 0.6 ? 2 : 3, w0 = rnd() * TAU; for (let i = 0; i < k; i++) { const w = w0 + i / k * TAU + some(-0.35, 0.35), o = deep === 0 ? some(0.75, 1.25) : some(0.45, 0.85); limb(q, unit([v[0] + cos(w) * o + (deep < 2 ? lean[0] * 0.3 : 0), v[1] + some(-0.1, 0.35), v[2] + sin(w) * o + (deep < 2 ? lean[1] * 0.3 : 0)]), len * (deep === 0 ? some(0.95, 1.25) : some(0.62, 0.84)), rr * (k > 2 ? 0.62 : 0.72), deep + 1); } }
        };
        limb(p, unit([lean[0] * 0.18 + some(-0.1, 0.1), 1, lean[1] * 0.18 + some(-0.1, 0.1)]), 1.75 * size, 0.17 * size, 0);
        // the clouds: at twigs that lie far enough from one another; what is left over gets a loose spray
        const tint = some(-0.1, 0.12), s0 = (far ? 0.085 : 0.042) / fine, heads = [], left = [];
        for (let i = puffs.length - 1; i > 0; i--) { const j = floor(rnd() * (i + 1)), t = puffs[i]; puffs[i] = puffs[j]; puffs[j] = t; }
        for (const [q] of puffs) { const R = size * some(0.38, 0.76); if (heads.length < 60 && heads.every(h => hypot(h[0][0] - q[0], (h[0][1] - q[1]) * 1.5, h[0][2] - q[2]) > (h[1] + R) * 0.94)) heads.push([q, R]); else left.push(q); }
        const skin = heads.reduce((t, h) => t + h[1] * h[1], 0), all = full * fine * fine;
        for (const [q, R] of heads) puff([q[0], q[1] + 0.12 * size, q[2]], R, all * 0.9 * R * R / skin, s0, clamp(0.26 + tint + 0.4 * (noise(q[0] * 0.7 + p[2], q[1] * 0.7, q[2] * 0.7) - 0.5), 0, 1));
        for (const q of left) spray(q, 0.2 * size, all * 0.1 / left.length, s0 * 0.9, 0.3 + tint);
      }
      // a bush, or a tuft of grass or weeds
      const bush = (c, R, many, col) => { for (let i = 0; i < many * fine * fine; i++) { const y = rnd() * 1.5 - 0.5, w = rnd() * TAU, q = sqrt(max(0, 1 - y * y)), r = R * (0.55 + 0.45 * rnd()), d = unit([cos(w) * q + some(-0.7, 0.7), y + some(-0.4, 0.9), sin(w) * q + some(-0.7, 0.7)]); dark(); paint(...col); shade(some(0.55, 1.5)); put(c[0] + cos(w) * q * r, c[1] + max(0, y + 0.3) * r * 0.8, c[2] + sin(w) * q * r, d[0], d[1], d[2], 0.045 / fine, 16); } };
      const tuft = (p, s, col) => { for (let i = 0; i < 16; i++) { const w = rnd() * TAU, o = some(0.1, 0.8), l = s * some(0.5, 1.1), a = cos(w) * o, c = sin(w) * o, t = some(0.7, 1.4); for (let j = 0; j < 7; j++) { const f = (j + rnd()) / 7; dark(); paint(...col); shade(t * (0.6 + 0.6 * f)); put(p[0] + a * l * f * f, p[1] + l * f * (1 - 0.35 * o * f), p[2] + c * l * f * f, a, 0.5, c, max(0.012, s * 0.09), 2 | 4); } } };

      // ---------------------------------------------------------------- the street
      const R0 = [0, -SLOPE / hypot(1, SLOPE), -1 / hypot(1, SLOPE)], ALONG = LEN * hypot(1, SLOPE);                        // downhill
      const onRoad = f => (a, b) => f(a, b, m.x, m.z);
      const cracks = [...Array(7)].map(() => { const l = []; let x = some(-2, 2), z = -some(0, LEN); for (let i = 0; i < 26; i++) { l.push([x, z]); x = clamp(x + some(-0.14, 0.14), -2.3, 2.3); z -= some(0.15, 0.4); } return l; });
      const patches = [[-1.2, -9, 0.75, 1.3], [0.9, -24, 0.55, 0.8], [-0.3, -41, 0.95, 0.6], [1.0, -50, 0.5, 1.1]], covers = [[-0.75, -5.2], [0.85, -33]];
      kind = 1;
      flat([HW, road(0), 0], [-1, 0, 0], R0, 2 * HW, ALONG, 0.021, onRoad((a, b, x, z) => {                             // asphalt
        const g = rough(x, 0, z, 1.1), s = noise(x * 60, 3, z * 60), t = noise(x * 34, 8, z * 34); paint(0.29, 0.262, 0.305); shade((0.72 + 0.5 * g) * (0.74 + 0.52 * s)); if (t > 0.78) shade(1.7); shade(1 - 0.2 * step(0.35, 0.0, abs(abs(x) - 1.25)));
        for (const [px, pz, w, l] of patches) { const e = max(abs(x - px) - w, abs(z - pz) - l); if (e < 0) { paint(0.17, 0.16, 0.185); shade(0.7 + 0.6 * s); if (e > -0.025) shade(0.45); } }
        for (const l of cracks) if (abs(z - l[13][1]) < 5.4) for (let i = 1; i < 26; i++) { const p = l[i - 1], q = l[i]; if (z > p[1] || z < q[1]) continue; if (abs(x - mix(p[0], q[0], (z - p[1]) / (q[1] - p[1]))) < 0.014) paint(0.03, 0.03, 0.034); break; }
        const worn = noise(x * 13, 5, z * 7) * 0.6 + 0.4 * s; if (abs(x - 2.04) < 0.065 && worn > 0.27) { paint(0.62, 0.6, 0.59); shade(0.75 + 0.4 * s); }
        for (const [cx, cz] of covers) { const r = hypot(x - cx, z - cz); if (r < 0.33) { paint(0.055, 0.05, 0.052); const w = Math.atan2(z - cz, x - cx); if (r > 0.29) shade(0.4); else if (((r * 22 | 0) + (w * 5.1 | 0)) & 1) shade(2.2); m.d = 0.004; } }
        if (abs(x) > HW - 0.36 && ((floor(z / 9.3333) * 9.3333 - z + 5) | 0) === 0 && (((z % 0.07) + 0.07) % 0.07) < 0.035 && abs(x) < HW - 0.03) paint(0.012, 0.012, 0.014);                               // drains
      }));
      kind = 0;
      for (const s of [-1, 1]) {                                                                                                      // kerbs
        const conc = (a, b) => { const c = b / 0.6, j = floor(c); paint(0.27, 0.26, 0.255); shade((0.75 + 0.3 * hash(j, s)) * (0.7 + 0.55 * rough(m.x, m.y, m.z, 5))); if (c - j < 0.025) shade(0.35); weather(0.4); };
        const o = s > 0 ? [HW + 0.47, road(0) + 0.1, 0] : [-HW, road(0) + 0.1, 0]; flat(o, [-1, 0, 0], R0, 0.47, ALONG, 0.03, conc);
        if (s > 0) flat([HW, road(0), 0], R0, UP, ALONG, 0.1, 0.022, (a, b) => conc(0, a)); else flat([-HW, road(-LEN), -LEN], neg(R0), UP, ALONG, 0.1, 0.022, (a, b) => conc(0, a));
      }
      // the petals that have come down: thickest along the gutters, and under the trees
      for (let i = 0; i < 28000 * fine; i++) {
        const e = rnd(), z = -rnd() * LEN, s = rnd() < 0.5 ? -1 : 1, x = rnd() < 0.72 ? s * (HW + 0.3 - e ** 2.3 * (HW + 0.3)) : some(-HW, HW); if (noise(x * 0.9, 4, z * 0.45) < 0.62 * rnd()) continue; dark(); petalColour(rnd() * 0.55); shade(some(0.85, 1.05));
        const t = some(-0.25, 0.25), u = some(-0.25, 0.25), l = hypot(t, 1, u); put(x, road(z) + (abs(x) > HW ? 0.107 : 0.007), z, t / l, 1 / l, u / l, some(0.018, 0.029), 2 | 64);
      }

      // ---------------------------------------------------------------- the plots: a retaining wall, a garden, a house
      const WALLS = [stones(0.42, [0.235, 0.2, 0.18]), stones(0.34, [0.2, 0.19, 0.165], 0.75), blocks([0.29, 0.275, 0.262]), stones(0.5, [0.27, 0.23, 0.2], 0.25)];
      const HOUSE = [plaster([0.62, 0.53, 0.41]), boards([0.25, 0.115, 0.06]), plaster([0.57, 0.42, 0.25]), plaster([0.66, 0.61, 0.54]), boards([0.17, 0.09, 0.055])], ROOF = [tiles([0.1, 0.105, 0.125]), tiles([0.082, 0.078, 0.088]), tiles([0.12, 0.1, 0.095])];
      const coping = tiles([0.13, 0.13, 0.15]);
      const hedge = [[0.055, 0.085, 0.03], [0.08, 0.1, 0.035], [0.045, 0.075, 0.04]];
      function pane(F, a, h, d, w, hh, lit, sp) {                                                                                       // a window with its frame
        const seed = floor(rnd() * 1e6), way = hash(seed, 2), c = way < 0.6 ? WARM : SOFT, k = 1.15 + 0.7 * hash(seed, 3);
        front(F, a, h, d - 0.05, w, hh, sp, (x, y) => {
          if (abs(x - w / 2) < 0.022 || abs(y - hh * 0.5) < 0.016) return paint(0.05, 0.032, 0.024);
          if (!lit) { paint(0.035, 0.04, 0.052); shade(0.6 + 1.2 * noise(m.x * 1.4, m.y * 1.4, m.z * 1.4)); return; } paint(0.1, 0.1, 0.1); let q = 0.8 + 0.35 * y / hh; const f = min(x, w - x) / w;
          if (way > 0.45 && f < 0.28) q *= 0.62 + 0.13 * sin(x * 75); else if (way < 0.25) q *= 0.75 + 0.25 * step(0.2, 0.8, abs(((y / 0.055) % 1) - 0.5) * 2); else if (y < hh * 0.3 * hash(seed, x * 7 | 0)) q *= 0.3; light(c, k * q);
        });
        const t = 0.06; box(F, a - t, h - t, d - 0.05, w + 2 * t, t, 0.1, 0.026, timber); box(F, a - t, h + hh, d - 0.05, w + 2 * t, t, 0.1, 0.026, timber); box(F, a - t, h, d - 0.05, t, hh, 0.1, 0.026, timber); box(F, a + w, h, d - 0.05, t, hh, 0.1, 0.026, timber);
        if (lit) lamps.push({p: F.at(a + w / 2, h + hh / 2, d + 0.12), n: F.n, c: c.map(v => v * k * w * hh * 0.62), far: 7});
      }
      function house(s, z0, T, k, D, W, back, floors) {
        // seen from the street: u to the right along the front; the front's corner on the left
        const x = s * (HW + 0.85 + back), F = s > 0 ? frame(x, T, z0 - D, 0, 1) : frame(x, T, z0, 0, -1), H = 2.7 * floors, wall = HOUSE[k % 5], wood = k % 5 === 1 || k % 5 === 4, holes = [], q = 0.03;
        const cut = f => (a, b) => { for (const [x, y, w, h] of f) if (a > x && a < x + w && b > y && b < y + h) return false; const e = abs(b - 2.7); if (b < 0.32) { blocks([0.25, 0.24, 0.23])(a, b); return; } if (!wood && b < 1.15) { boards([0.2, 0.105, 0.06])(a, b); return; } if (e < 0.075 && floors > 1 || b > H - 0.13) { timber(); m.d = 0.02; return; } return wall(a, b); };
        // openings in the front: the door on the left or right, windows
        const n = max(2, floor(D / 2.1)), w1 = D / n, door = rnd() < 0.5 ? 0 : n - 1;
        for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) { if (f === 0 && i === door) holes.push([i * w1 + w1 / 2 - 0.75, 0.15, 1.5, 2.08, 'door']); else { const w = some(1.1, min(1.65, w1 - 0.35)); holes.push([(i + 0.5) * w1 - w / 2, f * 2.7 + 0.88, w, 1.28, 'win']); } }
        front(F, 0, 0, 0, D, H, 0.026, cut(holes));
        for (const [a, h, w, hh, what] of holes) {
          if (what === 'win') { pane(F, a, h, 0, w, hh, rnd() < 0.68, 0.024); continue; }
          front(F, a, h, -0.1, w, hh, 0.022, (x, y) => { const left = x < w / 2, u = left ? x : x - w / 2, e = w / 2; if (u < 0.05 || u > e - 0.05 || y < 0.05 || y > hh - 0.05) { paint(0.09, 0.05, 0.032); return; } if (left) { boards([0.3, 0.15, 0.075])(x, y); return; } if (abs(u - e / 2) < 0.012 || (y / 0.26 % 1) < 0.045) return paint(0.09, 0.05, 0.032); paint(0.3, 0.3, 0.3); light(SOFT, 0.95); });
          lamps.push({p: F.at(a + w * 0.75, 1.3, 0.12), n: F.n, c: SOFT.map(v => v * 0.64), far: 6}); box(F, a - 0.15, 0, 0, w + 0.3, 0.14, 0.55, 0.03, blocks([0.3, 0.29, 0.28])); box(F, a - 0.3, 2.42, 0, w + 0.6, 0.05, 0.75, 0.03, timber, 'k');
        }
        // the sides, seen as you walk: the one that looks uphill is made more finely
        const up = s > 0 ? frame(x + W, T, z0, -1, 0) : frame(x, T, z0, -1, 0), down = s > 0 ? frame(x, T, z0 - D, 1, 0) : frame(x - W, T, z0 - D, 1, 0), pitch = 0.46, rise = (W / 2) * pitch;
        for (const [G, sp, fine1] of [[up, 0.032, true], [down, 0.045, false]]) {
          const hs = []; for (let f = 0; f < floors; f++) for (const c of [0.28, 0.72]) if (rnd() < 0.8) hs.push([W * c - 0.6, f * 2.7 + 0.9, 1.2, 1.2]);
          const c = cut(hs); front(G, 0, 0, 0, W, H + rise, sp, (a, b) => { if (b > H + (W / 2 - abs(a - W / 2)) * pitch) return false; return b > H ? wall(a, b) : c(a, b); });
          for (const [a, h, w, hh] of hs) pane(G, a, h, 0, w, hh, rnd() < 0.55, fine1 ? 0.028 : 0.04);
          for (const a of [0, W - 0.13]) box(G, a, 0, 0, 0.13, H, 0.03, 0.03, timber);
        }
        front(s > 0 ? frame(x + W, T, z0, 0, -1) : frame(x - W, T, z0 - D, 0, 1), 0, 0, 0, D, H, 0.1, wall);                              // (the back only stops light)
        for (const a of [0, D - 0.13]) box(F, a, 0, 0, 0.13, H, 0.03, 0.028, timber);
        // the roof: two slopes with deep eaves, the ridge along the street
        const eave = 0.75, side = 0.55, rl = D + 2 * side, half = W / 2 + eave, sl = half * hypot(1, pitch), dn = 1 / hypot(1, pitch), ridge = H + rise + 0.12, rt = ROOF[k % 3];
        const F0 = F.at(-side, ridge, -W / 2), F1 = F.at(D + side, ridge, -W / 2), v0 = [F.n[0] * dn, -pitch * dn, F.n[2] * dn], v1 = [-F.n[0] * dn, -pitch * dn, -F.n[2] * dn];
        flat(F1, neg(F.u), v0, rl, sl, 0.036, rt); flat(F0, F.u, v1, rl, sl, 0.055, rt);
        const below = o => [o[0], o[1] - 0.17, o[2]]; flat(below(F0), F.u, v0, rl, sl, 0.05, boards([0.12, 0.07, 0.045])); flat(below(F1), neg(F.u), v1, rl, sl, 0.09, timber);
        const eaveH = ridge - half * pitch; for (const [d, o] of [[half, F0], [-half, F0]]) { const e = F.at(-side, eaveH - 0.17, -W / 2 + d); flat(d > 0 ? e : F.at(D + side, eaveH - 0.17, -W / 2 + d), d > 0 ? F.u : neg(F.u), UP, rl, 0.17, 0.028, timber); }
        for (const [a, w] of [[-side, -1], [D + side, 1]]) for (const v of [v0, v1]) { const o = F.at(a, ridge - 0.17, -W / 2), oo = [o[0] + v[0] * sl, o[1] + v[1] * sl, o[2] + v[2] * sl], flip = (w > 0) === (v === v0); flat(flip ? oo : o, flip ? neg(v) : v, UP, sl, 0.2, 0.03, timber); }       // barge boards
        bar(F.at(-side, ridge + 0.05, -W / 2), F.at(D + side, ridge + 0.05, -W / 2), 0.13, 0.035, rt); for (let a = -side + 0.1; a < D + side; a += 0.46) { const o = F.at(a, eaveH + 0.42 * 1 - 0.2, -W / 2 + half - 0.9), e = F.at(a, eaveH - 0.22, -W / 2 + half - 0.06); bar(o, e, 0.034, 0.03, timber); }
        bar(F.at(-side, eaveH - 0.03, eave + 0.05), F.at(D + side, eaveH - 0.06, eave + 0.05), 0.055, 0.03, iron); line([F.at(D + side - 0.15, eaveH - 0.08, eave), F.at(D - 0.08, eaveH - 0.55, 0.06), F.at(D - 0.08, 0.1, 0.06)], 0.034, 0.028, iron);
        if (floors > 1) {                                                                                                              // a small roof under the upper floor, or a balcony
          const a0 = D * some(0.05, 0.3), bw = D * some(0.45, 0.62);
          if (rnd() < 0.6) { const h = 2.72, o = 0.95; box(F, a0, h - 0.1, 0, bw, 0.1, o, 0.03, timber, 'k'); for (const y of [0.4, 0.9]) line([F.at(a0, h + y, 0), F.at(a0, h + y, o), F.at(a0 + bw, h + y, o), F.at(a0 + bw, h + y, 0)], 0.018, 0.022, iron); for (let a = 0; a <= bw; a += 0.12) bar(F.at(a0 + a, h, o), F.at(a0 + a, h + 0.9, o), 0.009, 0.018, iron); for (let d = 0.1; d < o; d += 0.12) for (const a of [a0, a0 + bw]) bar(F.at(a, h, d), F.at(a, h + 0.9, d), 0.009, 0.018, iron); }
          const lw = 1.0, dr = 0.3, l = hypot(lw, dr), v = [F.n[0] * lw / l, -dr / l, F.n[2] * lw / l]; flat(F.at(D + 0.2, 2.62, 0), neg(F.u), v, D + 0.4, l, 0.034, rt); flat(F.at(-0.2, 2.58, 0), F.u, v, D + 0.4, l, 0.05, timber); front(F, -0.2, 2.62 - dr - 0.08, lw, D + 0.4, 0.09, 0.028, timber);
        }
        // what collects at a house
        const ac = F.at(D - 1.05, 0.05, 0.1); box(F, D - 1.05, 0.05, 0.1, 0.8, 0.56, 0.3, 0.024, (a, b) => { paint(0.5, 0.49, 0.46); const r = hypot(a - 0.3, b - 0.28); if (r < 0.23) { paint(0.05, 0.05, 0.05); if ((r * 34 | 0) % 2) paint(0.3, 0.3, 0.29); } weather(0.5); });
        box(F, 0.05, 1.0, 0, 0.3, 0.24, 0.14, 0.02, plain(0.5, 0.05, 0.035, 0.12)); for (let i = 0; i < 4; i++) { const p = F.at(some(0.3, D - 1.3), 0, some(0.3, 0.75)); bar(p, [p[0], p[1] + 0.2, p[2]], 0.1, 0.024, plain(0.3, 0.13, 0.07), 1.2); bush([p[0], p[1] + 0.24, p[2]], some(0.14, 0.24), 90, one(hedge)); }
        const g = F.at(-side - 0.05, 0, 0); return {x, W, D, T};
      }
      const spots = [];
      for (const s of [-1, 1]) for (let i = 0; i < LOTS; i++) {
        const off = s > 0 ? 3.6 : 0, z0 = -(i * LOT) - off, z1 = z0 - LOT, T = road(z0) + some(0.2, 0.35), k = i * 2 + (s > 0 ? 1 : 0), foot = road(z1) - 0.1, top = T + some(0.32, 0.5), X = s * (HW + 0.47);
        const F = s > 0 ? frame(X, foot, z1, 0, 1) : frame(X, foot, z0, 0, -1), mat = WALLS[(i * 3 + (s > 0 ? 1 : 0)) % 4], clear = (a, b) => m.y > road(m.z) + 0.06;
        front(F, 0, 0, 0, LOT, top - foot, 0.022, (a, b) => { if (!clear()) return false; mat(a, b); weather(0.7, road(m.z) + 0.1); }); front(F, 0, 0, -0.035, LOT, top - foot, 0.075, () => clear() && (paint(0.05, 0.043, 0.04), true));      // (behind it, so nothing shows between the stones)
        const thick = 0.32, capped = i % 3 !== (s > 0 ? 2 : 1), hh = top - foot;
        if (capped) {                                                                                                                 // a plastered garden wall on it, with a little roof of its own
          const pl = plaster(one([[0.63, 0.53, 0.38], [0.6, 0.55, 0.46], [0.55, 0.43, 0.28]])), g = 0.76; box(F, 0, hh, -0.27, LOT, g, 0.22, 0.026, (a, b) => { pl(a, b); if (b < 0.09) shade(0.55 + 5 * b); }, 'b');
          const o = F.at(LOT, hh + g + 0.13, -0.16), c = 0.36, l = hypot(c, 0.12), v = [F.n[0] * c / l, -0.12 / l, F.n[2] * c / l], w = [-v[0], v[1], -v[2]]; flat(o, neg(F.u), v, LOT, l, 0.024, coping); flat(F.at(0, hh + g + 0.13, -0.16), F.u, w, LOT, l, 0.034, coping); bar(F.at(0, hh + g + 0.14, -0.16), F.at(LOT, hh + g + 0.14, -0.16), 0.045, 0.024, coping); front(F, 0, hh + g - 0.03, 0.2, LOT, 0.05, 0.022, timber); for (const a of [0, LOT]) flat(F.at(a + (a ? 0 : 0), hh + g - 0.03, a ? 0.2 : -0.52), a ? neg(F.n) : F.n, UP, 0.72, 0.13, 0.024, plaster([0.5, 0.45, 0.38]));
        } else { flat(F.at(0, hh, 0), F.u, neg(F.n), LOT, thick, 0.028, blocks([0.3, 0.29, 0.27])); for (let j = 0; j < 9; j++) bush(F.at(some(0.4, LOT - 0.4), hh - 0.1, -some(0.5, 0.9)), some(0.35, 0.6), 420, one(hedge)); }
        for (const e of [0, LOT]) flat(F.at(e, 0, e ? 0 : -thick), e ? neg(F.n) : F.n, UP, thick, hh, 0.03, (a, b) => { mat(a, b); });                                            // the ends, where the next plot lies lower
        // the garden, and the step down to the next
        const x0 = abs(X) + thick, wide = 19.6 - x0; flat(s > 0 ? [19.6, T, z0] : [-x0, T, z0], [-1, 0, 0], [0, 0, -1], wide, LOT, 0.062, () => { const g = rough(m.x, 1, m.z, 1.4), p = noise(m.x * 25, 2, m.z * 25); paint(0.075, 0.085, 0.035); toward(0.14, 0.1, 0.07, step(0.4, 0.6, g)); shade(0.6 + 0.8 * p); if (noise(m.x * 0.7, 3, m.z * 0.7) + 0.5 * rnd() > 0.78) petalColour(rnd() * 0.5); });
        flat(s > 0 ? [19.6, foot - 0.4, z1] : [-x0, foot - 0.4, z1], [-1, 0, 0], UP, wide, T - foot + 0.4, 0.075, WALLS[2]);
        const D = some(5.5, 6.3), W = some(5.8, 7), back = some(1.5, 2.3), floors = i % 3 === 1 && s < 0 || i === 4 && s > 0 ? 1 : 2, h0 = z0 - LOT + D + 0.75;
        house(s, h0, T, k, D, W, back, floors); solid.push([s, z0, z1, 2.9, top + (capped ? 0.9 : 0)], [s, h0, h0 - D, HW + 0.85 + back, T + 2.7 * floors + 0.8]); spots.push({s, z0, T, i, k, x: abs(X), W, back});
        for (let j = 0; j < 5; j++) bush([s * some(3.7, 4.2), T - 0.05, z0 - some(0.5, LOT - 0.5)], some(0.25, 0.5), 260, one(hedge));
        for (let j = 0; j < 20; j++) { const z = z0 - rnd() * LOT; tuft([s * (HW + 0.47 - some(0.0, 0.07)), road(z) + 0.1, z], some(0.1, 0.26), one([[0.13, 0.17, 0.05], [0.09, 0.13, 0.04], [0.2, 0.18, 0.07]])); }
      }
      // cherry trees: in the gardens, over the street; behind the houses; and beyond
      const near1 = spots.filter(q => q.s > 0 ? q.i !== 2 : q.i !== 4);
      for (const q of near1) tree([q.s * some(4.5, 5.2), q.T - 0.1, q.z0 - some(0.7, 1.3)], some(0.92, 1.18), [-q.s * some(0.6, 1), some(-0.3, 0.3)], 118000, false);
      for (const q of spots) { tree([q.s * some(12.8, 15.5), q.T - 0.1, q.z0 - some(1, 8)], some(1.05, 1.4), [some(-0.4, 0.4), some(-0.4, 0.4)], 20000, true); if (q.i % 2) tree([q.s * some(16, 18.5), q.T - 0.1, q.z0 - some(1, 8)], some(1.1, 1.4), [0, 0], 15000, true); }

      // ---------------------------------------------------------------- lamps, poles, wires
      const post = (s, z) => {
        const x = s * (HW + 0.2), y = road(z) + 0.1, at = h => [x, y + h, z]; bar(at(0), at(0.5), 0.07, 0.022, iron, 0.65); bar(at(0.5), at(2.75), 0.036, 0.022, iron); bar(at(2.72), at(2.82), 0.07, 0.02, iron, 1.7); bar(at(3.16), at(3.33), 0.2, 0.02, iron, 0.12);
        kind = 2; bar(at(2.82), at(3.16), 0.105, 0.016, w => { if (abs(w * 6 - round(w * 6)) < 0.09) return paint(0.03, 0.03, 0.03); paint(0.2, 0.2, 0.2); light([1, 0.8, 0.55], 6); }, 1.42); kind = 0;
        lamps.push({p: at(2.98), n: null, c: [1, 0.6, 0.29].map(v => v * 2.1), far: 11});
      };
      for (let i = 0; i < 4; i++) post(i % 2 ? 1 : -1, -(4.6 + i * 14));
      const pole = (s, z) => {
        const x = s * (HW + 0.22), y = road(z), at = (a, h, d = 0) => [x + a, y + h, z + d];
        bar(at(0, 0), at(0, 8.2), 0.145, 0.026, (w, b) => { paint(0.23, 0.22, 0.215); shade(0.7 + 0.55 * rough(m.x, m.y * 0.4, m.z, 4)); if (b > 0.3 && b < 1.6) { paint(0.66, 0.42, 0.03); if (((b / 0.16) | 0) & 1) paint(0.03, 0.03, 0.03); shade(0.75 + 0.4 * noise(m.x * 9, m.y * 9, m.z * 9)); } }, 0.72);
        const out = []; for (const [h, w] of [[7.8, 0.85], [7.05, 0.65]]) { box({u: [1, 0, 0], n: [0, 0, 1], at: (a, b, c) => at(a, b, c)}, -w, h, -0.05, 2 * w, 0.09, 0.09, 0.026, iron, ''); for (const e of [-1, -0.42, 0.42, 1]) { const a = e * w * 0.93; bar(at(a, h + 0.08), at(a, h + 0.24), 0.035, 0.02, pale); out.push(at(a, h + 0.25)); } }
        bar(at(-s * 0.36, 5.5), at(-s * 0.36, 6.3), 0.23, 0.028, pale); for (let i = 0; i < 9; i++) bar(at(0, 2.4 + i * 0.5, 0.1 * (i & 1 ? 1 : -1)), at(0, 2.4 + i * 0.5, 0.24 * (i & 1 ? 1 : -1)), 0.01, 0.014, iron); return out;
      };
      const tops = [[-1, -9.5], [1, -28.2], [-1, -46.8]].map(p => pole(...p)); tops.push(tops[0].map(p => [p[0], p[1] - DROP, p[2] - LEN]));
      for (let i = 0; i < 3; i++) { for (let j = 0; j < 8; j++) cable(tops[i][j], tops[i + 1][j], some(0.35, 0.8), 0.0085); for (let j = 0; j < 3; j++) { const a = one(tops[i]), s = rnd() < 0.5 ? -1 : 1; cable(a, [s * some(5, 6), a[1] - some(2, 3), a[2] - some(-4, 5)], some(0.2, 0.5), 0.007); } }

      // ---------------------------------------------------------------- petals in the air: they start here, and fall in the shader
      for (let i = 0; i < 4200; i++) { const x = some(-4.6, 4.6), z = -rnd() * LEN, y = road(z), d = unit([some(-1, 1), some(-1, 1), some(-1, 1)]); dark(); petalColour(rnd() * 0.5); one1(x, y, z, d[0], d[1], d[2], some(0.021, 0.034), 32 | 2); }

      // ---------------------------------------------------------------- far off: the evening sky, and the town in the haze below it
      const near = n, far = (dir, r, s, c) => { if (n === cap) grow(); const i = n * 3; for (let k = 0; k < 3; k++) { P[i + k] = dir[k] * r + (k === 1 ? 1.6 : 0); N[i + k] = -dir[k] * 127; A[i + k] = 255 * sqrt(clamp(c[k] / 1.6, 0, 1)); } S[n] = s; K[n] = 8; n++; };
      for (let i = 0, k = 60000; i < k; i++) {
        const y = 1 - 1.5 * (i + 0.5) / k, q = sqrt(max(0, 1 - y * y)), w = i * 2.39996, d = [cos(w) * q, y, sin(w) * q], c = sky(...d).map(v => v * 0.64), e = max(y, 0.03), u = d[0] / (e + 0.22), v = d[2] / (e + 0.22);
        const f = rough(u * 0.9 + 5, 2, v * 0.55 + 5, 1.5) * 0.75 + 0.25 * rough(u, 9, v * 0.6, 5), t = step(0.44, 0.66, f) * step(-0.02, 0.1, y), near = max(0, d[0] * SUN[0] + d[1] * SUN[1] + d[2] * SUN[2]);
        const blue = step(0.04, 0.5, y); for (let j = 0; j < 3; j++) c[j] = mix(c[j], [0.3, 0.33, 0.47][j], 0.75 * blue * (1 - near ** 4));
        const lit = [0.75 + 0.3 * near ** 6, 0.6 + 0.18 * near ** 6, 0.58 + 0.04 * near ** 6], shadow = [0.39, 0.345, 0.44], edge = step(0.5, 0.75, f); for (let j = 0; j < 3; j++) c[j] = mix(c[j], mix(lit[j], shadow[j], edge * 0.55), 0.62 * t);
        far(d, 900, 10.5, c);
      }
      // hills of blossom and roofs, one behind another, each paler; nearest and lowest last
            for (const [r, base, hh, pale1, spread, grain] of [[880, 0.012, 0.05, 0.86, 2.2, 2.6], [820, -0.02, 0.05, 0.74, 3.6, 2.2], [760, -0.06, 0.045, 0.6, 5.5, 2], [700, -0.12, 0.05, 0.5, 8, 1.9], [640, -0.2, 0.07, 0.42, 12, 1.9]]) {
        const many = 24000; for (let i = 0; i < many; i++) {
          const w = rnd() * TAU, x = cos(w), z = sin(w), top = base + hh * (rough(x * spread + r, 1, z * spread, 1) * 1.6 - 0.6) + 0.012 * noise(w * spread * 9, r, 3), y = top - rnd() ** 1.4 * (r < 650 ? 0.42 : 0.12), t = noise(x * spread * 6, y * 70, z * spread * 6), haze = sky(x, 0.01, z).map(v => v * 0.64), d = unit([x, y, z]); let c;
          if (t > 0.42) { const p = 0.4 + 0.5 * rnd(); c = [0.78 * mix(1, 0.92, p), 0.68 * mix(0.95, 0.6, p), 0.74 * mix(0.95, 0.72, p)]; } else c = t > 0.24 ? [0.3, 0.27, 0.33] : [0.27, 0.27, 0.2];
          far(d, r, grain, c.map((v, j) => mix(v, haze[j], pale1)));
        }
      }
      for (let b = 0; b < 46; b++) { const w = -PI / 2 + some(-1.25, 1.25), tall = some(0.012, 0.062) * (rnd() < 0.2 ? 1.6 : 1), ww = some(0.008, 0.022), haze = sky(cos(w), 0.02, sin(w)).map(v => v * 0.64), sh = some(0.72, 0.84); for (let i = 0; i < 260; i++) { const a = w + (rnd() - 0.5) * ww, y = -0.03 + rnd() * (tall + 0.03), lit = rnd() < 0.04 && y < tall * 0.9; far(unit([cos(a), y, sin(a)]), 860, 1.6, lit ? [1.25, 0.95, 0.65] : haze.map((v, j) => mix([0.42, 0.38, 0.47][j], v, sh))); } }
      return {n, near, P: P.slice(0, n * 3), N: N.slice(0, n * 3), A: A.slice(0, n * 3), S: S.slice(0, n), K: K.slice(0, n), shine: Uint32Array.from(shine), shines: Float32Array.from(shines), lamps, solid};
    }

    // ---------------------------------------------------------------- the light
    /* The place as a grid of small cubes, for rays to run through: full of something solid, or of blossom, which lets part of the light through; larger cubes of
       8 x 8 x 8 say where there is nothing at all. Every cube has a patch that holds its light for each side with surface, and one for the blossom in it. */
    function prepare(B) {
      const {near, P, N, A, K} = B, words = Math.ceil(NX * NY * NZ / 32), hard = new Uint32Array(words), soft = new Uint32Array(words), big = new Uint8Array(NX * NY * NZ / 512), size = 1 << 21, keys = new Int32Array(size).fill(-1), slot = new Int32Array(size), of = new Int32Array(near).fill(-1);
      let k = 0, cap = 1 << 18, sum = new Float32Array(cap * 10);
      const side = i => { const a = N[i], b = N[i + 1], c = N[i + 2], x = abs(a), y = abs(b), z = abs(c); return x >= y && x >= z ? (a > 0 ? 0 : 1) : y >= z ? (b > 0 ? 2 : 3) : c > 0 ? 4 : 5; };
      for (let i = 0; i < near; i++) {
        const o = i * 3; let ix = floor((P[o] - X0) / VOX), iy = floor((P[o + 1] - Y0) / VOX), iz = floor((P[o + 2] + LEN) / VOX); if (iz < 0) { iz += NZ; iy += DY; } else if (iz >= NZ) { iz -= NZ; iy -= DY; }
        if (K[i] & 32 || ix < 0 || ix >= NX || iy < 0 || iy >= NY || iz < 0 || iz >= NZ) continue; const v = ix + NX * (iy + NY * iz), leaf = K[i] & 16;
        if (!(K[i] & 2)) { (leaf ? soft : hard)[v >> 5] |= 1 << (v & 31); big[(ix >> 3) + NX / 8 * ((iy >> 3) + NY / 8 * (iz >> 3))] = 1; }
        const key = v * 7 + (leaf ? 6 : side(o)); let h = Math.imul(key, 0x9e3779b1) >>> 11; while (keys[h] !== -1 && keys[h] !== key) h = h + 1 & size - 1;
        if (keys[h] === -1) { if (k > size * 0.8) continue; keys[h] = key; slot[h] = k++; if (k > cap) { cap *= 2; const s = new Float32Array(cap * 10); s.set(sum); sum = s; } }
        const c = slot[h], q = c * 10; of[i] = c; sum[q] += P[o]; sum[q + 1] += P[o + 1] + (P[o + 2] > 0 ? -DROP : P[o + 2] < -LEN ? DROP : 0); sum[q + 2] += P[o + 2] + (P[o + 2] > 0 ? -LEN : P[o + 2] < -LEN ? LEN : 0); for (let j = 0; j < 3; j++) { sum[q + 3 + j] += N[o + j]; sum[q + 6 + j] += (A[o + j] / 255) ** 2; } sum[q + 9]++;
      }
      const cells = new Float32Array(k * 9), leafy = new Uint8Array(k); for (let h = 0; h < size; h++) if (keys[h] !== -1 && keys[h] % 7 === 6) leafy[slot[h]] = 1;
      for (let c = 0; c < k; c++) { const q = c * 10, e = c * 9, w = 1 / sum[q + 9], l = hypot(sum[q + 3], sum[q + 4], sum[q + 5]) || 1; for (let j = 0; j < 3; j++) { cells[e + j] = sum[q + j] * w; cells[e + 3 + j] = leafy[c] ? 0 : sum[q + 3 + j] / l; cells[e + 6 + j] = sum[q + 6 + j] * w; } }
      const lamps = Float32Array.from(B.lamps.flatMap(l => { const out = []; for (const e of [-1, 0, 1]) out.push(l.p[0], l.p[1] - e * DROP, l.p[2] - e * LEN, ...(l.n || [0, 0, 0]), ...l.c, l.far); return out; }));
      return {k, hard, soft, big, keys, slot, cells, leafy, lamps, of};
    }
    function rays(G) {
      const {hard, soft, big, keys, slot} = G, size = keys.length, BX = NX / 8, BY = NY / 8;
      const cellAt = key => { let h = Math.imul(key, 0x9e3779b1) >>> 11; for (;;) { const q = keys[h]; if (q === key) return slot[h]; if (q === -1) return -1; h = h + 1 & size - 1; } };
      // a ray from p along d, at most far: the patch it meets, -1 for the sky, -2 for nothing in the way
      function cast(px, py, pz, dx, dy, dz, far) {
        let x = (px - X0) / VOX, y = (py - Y0) / VOX, z = (pz + LEN) / VOX, t = 0, f = 0; const end = far / VOX, ax = 1 / dx, ay = 1 / dy, az = 1 / dz;
        for (let c = 0; c < 700; c++) {
          let qz = z + dz * t; if (qz < 0) { z += NZ; y += DY; qz += NZ; } else if (qz >= NZ) { z -= NZ; y -= DY; qz -= NZ; }
          const qx = x + dx * t, qy = y + dy * t; if (qx < 0 || qx >= NX || qy >= NY) return dy > -0.05 ? -1 : -3; if (qy < 0) return -3; if (t > end) return -2;
          const ix = qx | 0, iy = qy | 0, iz = min(NZ - 1, qz | 0); let s = 1, bx = ix, by = iy, bz = iz;
          if (!big[(ix >> 3) + BX * ((iy >> 3) + BY * (iz >> 3))]) { s = 8; bx = ix & ~7; by = iy & ~7; bz = iz & ~7; }
          else if (t > 0) { const v = ix + NX * (iy + NY * iz), b = 1 << (v & 31);
            if (hard[v >> 5] & b) { const e = cellAt(v * 7 + f); if (e >= 0) return e; for (let q = 0; q < 6; q++) { const g = cellAt(v * 7 + q); if (g >= 0) return g; } return -3; }
            if (soft[v >> 5] & b && rnd() < LEAF) return cellAt(v * 7 + 6); }
          const tx = ((dx > 0 ? bx + s : bx) - x) * ax, ty = ((dy > 0 ? by + s : by) - y) * ay, tz = ((dz > 0 ? bz + s : bz) - z) * az; let u; if (tx < ty && tx < tz) { u = tx; f = dx > 0 ? 1 : 0; } else if (ty < tz) { u = ty; f = dy > 0 ? 3 : 2; } else { u = tz; f = dz > 0 ? 5 : 4; } t = max(t, u) + 2e-3;
        }
        return dy > 0 ? -1 : -3;
      }
      return {cast, cellAt};
    }
    /* what the sun and the lamps send straight to the patches lo..hi. For each: how much of the sun is seen, then the lamps' light */
    function direct(G, lo, hi, looks, air) {
      const cells = air || G.cells, {leafy, lamps} = G, {cast} = rays(G), out = new Float32Array((hi - lo) * 4), L = lamps.length; rnd = dice(lo + 1);
      for (let c = lo; c < hi; c++) {
        const e = c * 9, o = (c - lo) * 4, free = air || leafy[c], nx = cells[e + 3], ny = cells[e + 4], nz = cells[e + 5], off = free ? 0 : 0.16, x = cells[e] + nx * off, y = cells[e + 1] + ny * off, z = cells[e + 2] + nz * off; let seen = 0;
        if (free || nx * SUN[0] + ny * SUN[1] + nz * SUN[2] > -0.3) for (let i = 0; i < looks; i++) { const a = SUN[0] + (rnd() - 0.5) * 0.06, b = SUN[1] + (rnd() - 0.5) * 0.06, d = SUN[2]; if (cast(x + (rnd() - 0.5) * 0.09, y + (rnd() - 0.5) * 0.09, z + (rnd() - 0.5) * 0.09, a, b, d, 75) === -1) seen++; }
        out[o] = seen / looks;
        for (let l = 0; l < L; l += 10) { const a = lamps[l] - x, b = lamps[l + 1] - y, d = lamps[l + 2] - z, r2 = a * a + b * b + d * d, far = lamps[l + 9]; if (r2 > far * far) continue; const r = sqrt(r2), cs = free ? 0.4 : (a * nx + b * ny + d * nz) / r; if (cs <= 0) continue; const w = lamps[l + 3] || lamps[l + 5] ? max(0, -(a * lamps[l + 3] + d * lamps[l + 5]) / r) : 0.6, v = cs * w / max(r2, 0.12) * (1 - (r / far) ** 2) ** 2; if (v < 1e-3) continue; if (r > 0.35 && cast(x, y, z, a / r || 1e-6, b / r || 1e-6, d / r || 1e-6, r - 0.3) !== -2) continue; out[o + 1] += lamps[l + 6] * v; out[o + 2] += lamps[l + 7] * v; out[o + 3] += lamps[l + 8] * v; }
      }
      return out;
    }
    // everything a patch gives off again: D what comes straight, E what has come round corners so far
    const sunOn = (G, D, c) => { const s = D[c * 4]; if (!s) return 0; if (G.leafy[c]) return s * 0.42; const e = c * 9; return s * max(0, G.cells[e + 3] * SUN[0] + G.cells[e + 4] * SUN[1] + G.cells[e + 5] * SUN[2]); };
    // the light from the sky and off everything else round the patches lo..hi
    function gather(G, D, E, lo, hi, looks) {
      const {cells, leafy} = G, {cast} = rays(G), out = new Float32Array((hi - lo) * 3); rnd = dice(lo + 77);
      for (let c = lo; c < hi; c++) {
        const e = c * 9, leaf = leafy[c], nx = cells[e + 3], ny = cells[e + 4], nz = cells[e + 5], off = leaf ? 0 : 0.16, x = cells[e] + nx * off, y = cells[e + 1] + ny * off, z = cells[e + 2] + nz * off, s = rnd(), s2 = rnd(); let R = 0, g = 0, B = 0;
        for (let i = 0; i < looks; i++) { const u = 1 - 2 * (i + s) / looks, q = sqrt(max(0, 1 - u * u)), w = i * 2.39996 + s2 * TAU; let a = nx + cos(w) * q * 0.999, b = ny + u * 0.999, d = nz + sin(w) * q * 0.999; const l = hypot(a, b, d) || 1; a = a / l || 1e-6; b = b / l || 1e-6; d = d / l || 1e-6;
          const h = cast(x, y, z, a, b, d, 45); if (h < 0) { const k = sky(a, h === -3 ? 0 : max(0, b), d), f = h === -3 || b < 0 ? 0.3 : 1; R += k[0] * f; g += k[1] * f; B += k[2] * f; }
          else { const v = h * 9, sun = sunOn(G, D, h), t = h * 3, p = h * 4; R += cells[v + 6] * (sun * SUNLIGHT[0] + D[p + 1] + (E ? E[t] : 0)); g += cells[v + 7] * (sun * SUNLIGHT[1] + D[p + 2] + (E ? E[t + 1] : 0)); B += cells[v + 8] * (sun * SUNLIGHT[2] + D[p + 3] + (E ? E[t + 2] : 0)); } }
        const o = (c - lo) * 3; out[o] = R / looks; out[o + 1] = g / looks; out[o + 2] = B / looks;
      }
      return out;
    }
    // each patch takes on some of what the patches beside it have (j values a patch)
    const STEPS = [[NX, NX * NY], [NX, NX * NY], [1, NX * NY], [1, NX * NY], [1, NX], [1, NX]];
    function smooth(G, L, j, times) {
      const {keys, slot, k, cells} = G, {cellAt} = rays(G), own = new Int32Array(k), v = new Float64Array(j); for (let h = 0; h < keys.length; h++) if (keys[h] !== -1) own[slot[h]] = keys[h];
      const AROUND = [1, -1, NX, -NX, NX * NY, -NX * NY];
      for (let t = 0; t < times; t++) { const out = new Float32Array(k * j); for (let c = 0; c < k; c++) { const key = own[c], face = key % 7; let w = 0; v.fill(0); const add = (q, f) => { for (let i = 0; i < j; i++) v[i] += L[q * j + i] * f; w += f; };
          if (face === 6) { add(c, 3); for (const d of AROUND) { const q = cellAt(key + 7 * d); if (q >= 0) add(q, 1); } }
          else { const [a, b] = STEPS[face]; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const q = x || y ? cellAt(key + 7 * (x * a + y * b)) : c; if (q >= 0) add(q, (2 - abs(x)) * (2 - abs(y)) * max(0, cells[c * 9 + 3] * cells[q * 9 + 3] + cells[c * 9 + 4] * cells[q * 9 + 4] + cells[c * 9 + 5] * cells[q * 9 + 5]) + (q === c ? 1e-3 : 0)); } }
          for (let i = 0; i < j; i++) out[c * j + i] = v[i] / w; } L = out; }
      return L;
    }
    /* The air over the street, in cells of half a metre: how much of the sun and the lamps arrives in each, so that haze shows the shafts between the trees. The
       fourth number is how thick the air is; 0 under the ground. One repeat, with a cell more at both ends */
    const AIR = {nx: 40, ny: 44, nz: 114, x: -10, y: -8, z: -LEN - 0.5, sx: 0.5, sy: 0.5, sz: 0.5};
    function airSpots(each) {
      const spots = []; rnd = dice(41); const {nx, ny, nz} = AIR;
      for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (let e = 0; e < each; e++) spots.push(AIR.x + (i + rnd()) * AIR.sx, AIR.y + (j + rnd()) * AIR.sy, AIR.z + (k + rnd()) * AIR.sz, 0, 0, 0, 0, 0, 0);
      return {spots: Float32Array.from(spots), each};
    }
    function airOf({each}, D, solid) {      // solid: walls and houses [side, from z, to z, from x on, up to y]: a line of sight that comes there ends
      const {nx, ny, nz} = AIR, a = new Float32Array(nx * ny * nz * 4), SHADE = [0.77, 0.69, 0.75], LIT = [1, 0.87, 0.8];
      for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = x + nx * (y + ny * z), X = AIR.x + (x + 0.5) * AIR.sx, Y = AIR.y + (y + 0.5) * AIR.sy, Z = AIR.z + (z + 0.5) * AIR.sz, up = Y - road(Z) - (abs(X) > 3.2 ? 1 : 0), shut = [-LEN, 0, LEN].some(d => solid.some(q => X * q[0] > q[3] && Z + d <= q[1] && Z + d > q[2] && Y + d / LEN * DROP < q[4])); const v = [0, 0, 0, 0]; for (let e = 0; e < each; e++) for (let c = 0; c < 4; c++) v[c] += D[(i * each + e) * 4 + c] / each;
        for (let c = 0; c < 3; c++) a[i * 4 + c] = min(1.1, mix(SHADE[c], LIT[c], v[0]) + v[c + 1] * 0.4); a[i * 4 + 3] = up < -0.3 || shut ? 0 : 0.6 + 0.8 * exp(-max(0, up) / 1.6); }
      return {...AIR, data: a, along: [0, -DROP, -LEN], reach: 80, day: true};
    }
    // the finished splats, as SplatTide.makeStore lays them out: their light is read between the patches, so no edges of those show
    function finish(B, G, D, E, TW) {
      const {n, near, P, N, A, S, K, shine, shines} = B, {of} = G, {cellAt} = rays(G), h = Math.ceil(n / TW), t0 = new Float32Array(TW * h * 4), t1 = new Uint8Array(TW * h * 4), t2 = new Uint8Array(TW * h * 4), ground = new Uint8Array(n), loose = new Uint8Array(n), at = new Int32Array(n).fill(-1);
      for (let j = 0; j < shine.length; j++) at[shine[j]] = j;
      const EXPO = 1.65, film = v => { v = max(0, v) * EXPO; return clamp(v * (2.2 * v + 0.12) / (v * (2.1 * v + 0.62) + 0.17), 0, 1); }, code = v => clamp(round((Math.log(max(v, 1e-5)) + 10) * 16), 0, 255);
      const to = new Uint32Array(n); for (let i = 0; i < n; i++) to[i] = i; const r = dice(3); for (let i = n - 1; i > 0; i--) { const j = floor(r() * (i + 1)), v = to[i]; to[i] = to[j]; to[j] = v; }
      const l4 = [0, 0, 0, 0], l3 = [0, 0, 0];
      for (let i = 0; i < n; i++) {
        const o = i * 3, q = to[i] * 4, s = S[i], c = i < near ? of[i] : -1, leaf = K[i] & 16; let nx = N[o] / 127, ny = N[o + 1] / 127, nz = N[o + 2] / 127, R, g, b, w = 0; { const l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; }
        const cr = (A[o] / 255) ** 2, cg = (A[o + 1] / 255) ** 2, cb = (A[o + 2] / 255) ** 2;
        if (c >= 0) {
          let x = (P[o] - X0) / VOX, y = (P[o + 1] - Y0) / VOX, z = (P[o + 2] + LEN) / VOX; if (z < 0) { z += NZ; y += DY; } else if (z >= NZ) { z -= NZ; y -= DY; } l4.fill(0); l3.fill(0);
          const take = (e, f) => { if (e < 0 || !(f > 0)) return; w += f; for (let j = 0; j < 4; j++) l4[j] += D[e * 4 + j] * f; for (let j = 0; j < 3; j++) l3[j] += E[e * 3 + j] * f; };
          if (leaf) { take(c, 0.35); const X = floor(x + r() - 0.5), Y = floor(y + r() - 0.5), Z = clamp(floor(z + r() - 0.5), 0, NZ - 1); take(cellAt((X + NX * (Y + NY * Z)) * 7 + 6), 1); }
          else {
            const ax = abs(nx) >= abs(ny) && abs(nx) >= abs(nz) ? 0 : abs(ny) >= abs(nz) ? 1 : 2, face = ax === 0 ? (nx > 0 ? 0 : 1) : ax === 1 ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5, key = (floor(x) + NX * (floor(y) + NY * min(NZ - 1, floor(z)))) * 7 + face, fx = x - floor(x) - 0.5, fy = y - floor(y) - 0.5, fz = z - floor(z) - 0.5;
            const d1 = ax === 0 ? NX : 1, d2 = ax === 2 ? NX : NX * NY, f1 = ax === 0 ? fy : fx, f2 = ax === 2 ? fy : fz, s1 = f1 > 0 ? 7 * d1 : -7 * d1, s2 = f2 > 0 ? 7 * d2 : -7 * d2, w1 = abs(f1), w2 = abs(f2);
            for (let j = 0; j < 4; j++) take(j ? cellAt(key + (j & 1 ? s1 : 0) + (j & 2 ? s2 : 0)) : c, (j & 1 ? w1 : 1 - w1) * (j & 2 ? w2 : 1 - w2) + (j ? 0 : 1e-4));
          }
          for (let j = 0; j < 4; j++) l4[j] /= w; for (let j = 0; j < 3; j++) l3[j] /= w;
          // blossom takes light from both sides, and lets it through
          const dot = nx * SUN[0] + ny * SUN[1] + nz * SUN[2], sun = l4[0] * (leaf ? 0.26 + 0.5 * abs(dot) : K[i] & 2 ? 0.3 + 0.4 * abs(dot) : max(0, dot)), k = leaf ? 1.5 : 1;
          R = cr * k * (sun * SUNLIGHT[0] + l4[1] + l3[0]); g = cg * k * (sun * SUNLIGHT[1] + l4[2] + l3[1]); b = cb * k * (sun * SUNLIGHT[2] + l4[3] + l3[2]);
        } else if (K[i] & 8) { R = cr * 1.6; g = cg * 1.6; b = cb * 1.6; } else { const e = 0.72 + 0.35 * abs(nz); R = cr * e * 0.98; g = cg * e * 0.86; b = cb * e * 0.95; }
        const e = at[i]; if (e >= 0) { R += shines[e * 3]; g += shines[e * 3 + 1]; b += shines[e * 3 + 2]; }
        t2[q] = 255 * film(R) ** (1 / 2.2); t2[q + 1] = 255 * film(g) ** (1 / 2.2); t2[q + 2] = 255 * film(b) ** (1 / 2.2); t2[q + 3] = K[i] & 100 ? 247 : leaf ? 254 : 255;      // (255: far away, some of these may be left out and the rest drawn larger. 254: petals, which are kept much further. Not wires and other thin things)
        t0[q] = P[o]; t0[q + 1] = P[o + 1]; t0[q + 2] = P[o + 2]; const bead = K[i] & 4, wide = bead ? s * 0.55 : leaf ? s * 0.5 : K[i] & 96 ? s * 0.42 : s * 0.62, thin = bead ? wide * 0.8 : i < near ? min(0.004, wide * 0.2) : wide * 0.05; t0[q + 3] = code(wide) + code(leaf || K[i] & 96 ? wide * 0.72 : wide) * 256; t1[q] = code(thin);
        // turned so that its third, thin side points along the surface's direction
        let qw = 1 + nz, qx = -ny, qy = nx; if (qw < 1e-4) { qw = 0; qx = 1; qy = 0; } else { const f = 1 / hypot(qw, qx, qy); qw *= f; qx *= f; qy *= f; }
        t1[q + 1] = round(qx * 127.5 + 127.5); t1[q + 2] = round(qy * 127.5 + 127.5); t1[q + 3] = 128; ground[to[i]] = K[i] & 1; loose[to[i]] = K[i] & 32 ? 1 : 0;
      }
      return {n, h, t0, t1, t2, floor: ground, loose};
    }
    return {build, prepare, direct, gather, smooth, airSpots, airOf, finish};
  }

  /* the work is shared between as many workers as there are processors to spare: one builds and finishes, all of them follow the light */
  const workerCode = `const T = (${sakuraWorker})(); let B, G, D, E, A;
    onmessage = e => { const m = e.data, back = (r, t) => postMessage({id: m.id, r}, t || []); try {
      if (m.do === 'build') { B = T.build(m.fine); G = T.prepare(B); const {of, ...g} = G; back({...g, n: B.n}); }
      if (m.do === 'take') { G = m.G; back(); }
      if (m.do === 'direct') { const o = T.direct(G, m.lo, m.hi, m.looks); back(o, [o.buffer]); }
      if (m.do === 'spots') { A = m.A || T.airSpots(m.each); back(A); }
      if (m.do === 'air') { const o = T.direct(G, m.lo, m.hi, m.looks, A.spots); back(o, [o.buffer]); }
      if (m.do === 'haze') { const o = T.airOf(A, m.L, B.solid); back(o, [o.data.buffer]); }
      if (m.do === 'light') { if (m.D) D = m.D; E = m.E; back(); }
      if (m.do === 'gather') { const o = T.gather(G, D, E, m.lo, m.hi, m.looks); back(o, [o.buffer]); }
      if (m.do === 'finish') { const s = T.finish(B, G, T.smooth(G, D, 4, 1), T.smooth(G, m.E, 3, 2), m.TW); back(s, [s.t0.buffer, s.t1.buffer, s.t2.buffer, s.floor.buffer, s.loose.buffer]); }
    } catch (x) { postMessage({id: m.id, bad: String(x && x.message || x)}); } };`;

  async function makeSakura(progress = () => {}) {
    const small = matchMedia('(pointer:coarse)').matches, many = Math.max(1, Math.min(small ? 3 : 8, (navigator.hardwareConcurrency || 4) - 1)), url = URL.createObjectURL(new Blob([workerCode], {type: 'text/javascript'})), waits = new Map(); let next = 0;
    const bad = s => new Error('The hill couldn\'t be built: ' + s);
    const team = Array.from({length: many}, () => { const w = new Worker(url); w.onmessage = e => { const [yes, no] = waits.get(e.data.id); waits.delete(e.data.id); e.data.bad ? no(bad(e.data.bad)) : yes(e.data.r); }; w.onerror = e => { for (const [, no] of waits.values()) no(bad(e.message || 'no memory')); }; return w; });
    const ask = (w, m) => new Promise((yes, no) => { const id = next++; waits.set(id, [yes, no]); team[w].postMessage({...m, id}); }), all = m => Promise.all(team.map((w, i) => ask(i, m)));
    try {
      progress('Growing the trees…', 0); const G = await ask(0, {do: 'build', fine: small ? 0.64 : 0.92}); await Promise.all(team.map((w, i) => i ? ask(i, {do: 'take', G}) : null));
      // handed out in small shares, so that a slow worker holds nobody up
      const share = async (job, each1, from, to, k = G.k) => { const out = new Float32Array(k * each1), each = Math.ceil(k / (many * 6)); let at = 0, done = 0; await Promise.all(team.map(async (w, i) => { while (at < k) { const lo = at, hi = at = Math.min(k, lo + each); out.set(await ask(i, {...job, lo, hi}), lo * each1); done += hi - lo; progress('Following the evening light…', from + (to - from) * done / k); } })); return out; };
      const D = await share({do: 'direct', looks: small ? 4 : 8}, 4, 0.1, 0.25); await all({do: 'light', D, E: null});
      const E1 = await share({do: 'gather', looks: small ? 14 : 24}, 3, 0.25, 0.48); await all({do: 'light', E: E1}); const E = await share({do: 'gather', looks: small ? 24 : 44}, 3, 0.48, 0.84);
      const A = await ask(0, {do: 'spots', each: small ? 1 : 2}); await Promise.all(team.map((w, i) => i ? ask(i, {do: 'spots', A}) : null)); const inAir = await share({do: 'air', looks: 3}, 4, 0.84, 0.92, A.spots.length / 9), air = await ask(0, {do: 'haze', L: inAir});
      progress('Placing the splats…', 0.92); const st = await ask(0, {do: 'finish', E, TW: SplatTide.makeStore(1).t0.length / 4}), LEN = 56, DROP = 7.2, z0 = -1.2, path = []; for (let z = 0; z >= -LEN; z -= 0.5) path.push([0, z]);
      return Object.assign(st, {air, cam: [0, 1.6 + z0 * DROP / LEN, z0], yaw: 0, pitch: -0.03, unit: 0.516, floorY: z0 * DROP / LEN, slope: DROP / LEN, skyAt: 400, thin: 6, petals: 3.2, crisp: true, sight: small ? 0 : 130, always: true, dry: true, loop: {a: {x: 0, y: 0, z: 0, yaw: 0}, b: {x: 0, y: -DROP, z: -LEN, yaw: 0}, path}});
    } finally { team.forEach(w => w.terminate()); URL.revokeObjectURL(url); }
  }
  Object.assign(globalThis.SplatTide = globalThis.SplatTide || {}, {makeSakura, sakuraWorker});
})();
