/* Splat Tide: a neon alley made entirely in code. Nothing is loaded: the street, its shops, signs, cables and clutter are built from rules, then lit by
   following light rays through the place (every sign and lamp shines, is blocked by what is in its way, and bounces off the walls), all in the browser, in the
   background. It gives a store for SplatTide.createScene, like an opened file, with its floor, its two ends and the line of the walk known exactly.

   The street is an S: north for 26 m, right for 13 m, north again, and there it begins anew. So every view ends at something, and it can go on for ever:
   the light knows that too, and passes from one repeat into the next. Metres, y up, you start looking along -z. */
'use strict';
(() => {
  /* everything in here runs in workers, so it uses nothing from outside */
  /* other: another place built from the same pieces (gravity.js): other(what it needs from here) answers { lay(kit): puts up its streets with the pieces below,
     place(m, n): where a splat put down in a street's own measure lies in the whole, false to leave it out, copies: the moves that take the place onto the
     pieces of it that join its two ends, by(p): is that close enough to a join to matter, airSpots, airOf } */
  function alleyWorker(other) {
    const {sin, cos, sqrt, abs, min, max, floor, round, hypot, PI, exp} = Math, TAU = 2 * PI;
    const W = 2.1, LEN = 48, JOG = 13.04, TURN = -26;                  // half the width, one repeat (along, across), where it turns right
    const VOX = 0.08; let NX = 305, NY = 176, NZ = 600, X0 = -5.6, Y0 = 0, Z0 = -LEN;         // the grid the light travels through; one repeat is a whole number of cells
    const SKY = [0.012, 0.021, 0.034];                                  // the light of the night sky
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t, step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const dice = s => () => { s |= 0; s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    let rnd = dice(20261225); const O = other ? other({VOX, SKY, dice, step, mix, clamp}) : null, own = g => { [NX, NY, NZ, X0, Y0, Z0] = g; };      // (its own grid)
    const some = (a, b) => a + (b - a) * rnd(), one = l => l[floor(rnd() * l.length)];

    // ---------------------------------------------------------------- building
    function build(fine) {
      const roll = dice(7), cloud = new Float32Array(32768); for (let i = 0; i < 32768; i++) cloud[i] = roll();
      let aside = 0; const noise = (x, y, z) => { x += aside; const a = floor(x), b = floor(y), c = floor(z); let u = x - a, v = y - b, w = z - c; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w);
        const at = (i, j, k) => cloud[(i & 31) | (j & 31) << 5 | (k & 31) << 10], a1 = a + 1, b1 = b + 1, c1 = c + 1;
        return mix(mix(mix(at(a, b, c), at(a1, b, c), u), mix(at(a, b1, c), at(a1, b1, c), u), v), mix(mix(at(a, b, c1), at(a1, b, c1), u), mix(at(a, b1, c1), at(a1, b1, c1), u), v), w); };
      const rough = (x, y, z, s) => 0.55 * noise(x * s, y * s, z * s) + 0.3 * noise(x * s * 2.1 + 9, y * s * 2.1, z * s * 2.1) + 0.15 * noise(x * s * 4.3, y * s * 4.3 + 5, z * s * 4.3);
      const hash = (a, b, c = 0) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };

      // the splats: place, direction, colour, what it shines, size, kind (1 floor, 2 light passes, 4 round)
      let cap = 1 << 20, n = 0, P = new Float32Array(cap * 3), N = new Int8Array(cap * 3), A = new Uint8Array(cap * 3), S = new Float32Array(cap), K = new Uint8Array(cap), shine = [], shines = [], whose = [];
      const grow = () => { cap *= 2; const g = a => { const b = new a.constructor(a.length * 2); b.set(a); return b; }; P = g(P); N = g(N); A = g(A); S = g(S); K = g(K); };
      const m = {x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, er: 0, eg: 0, eb: 0, who: 0, d: 0, face: 0};                                  // what a material reads and answers
      const put = (x, y, z, nx, ny, nz, s, k) => {
        if (n === cap) grow(); if (O) { const q = O.place(x, y, z, nx, ny, nz); if (!q) return; if (m.er + m.eg + m.eb === 0) age(nx, ny, nz); [x, y, z, nx, ny, nz] = q; } else if (m.er + m.eg + m.eb === 0) age(nx, ny, nz); const i = n * 3; P[i] = x; P[i + 1] = y; P[i + 2] = z; N[i] = nx * 127; N[i + 1] = ny * 127; N[i + 2] = nz * 127;
        A[i] = 255 * sqrt(clamp(m.r, 0, 1)); A[i + 1] = 255 * sqrt(clamp(m.g, 0, 1)); A[i + 2] = 255 * sqrt(clamp(m.b, 0, 1)); S[n] = s; K[n] = k;
        if (m.er + m.eg + m.eb > 0) { shine.push(n); shines.push(m.er, m.eg, m.eb); whose.push(m.who); } n++;
      };
      const paint = (r, g, b) => { m.r = r; m.g = g; m.b = b; }, light = (c, k, who = 0) => { m.er = c[0] * k; m.eg = c[1] * k; m.eb = c[2] * k; m.who = who; }, shade = k => { m.r *= k; m.g *= k; m.b *= k; };
      /* years of weather and nobody cleaning, on everything alike: colours gone dull, water run down in streaks with rust in it, damp and mould coming up from the
         street, soot. m is changed in place; the direction says what kind of surface it is */
      const age = (nx, ny, nz) => {
        const {x, y, z} = m, up = abs(ny) > 0.6, q = x * abs(nz) + z * abs(nx), grey = (0.3 * m.r + 0.55 * m.g + 0.15 * m.b), a = noise(x * 0.7, y * 0.7, z * 0.7), b = noise(x * 5, y * 5, z * 5); let dirty = (up ? 0.25 : 0.42) * step(0.5, 0.85, 0.55 * a + 0.5 * b);
        m.r = mix(m.r, grey * 1.08, 0.36); m.g = mix(m.g, grey * 0.98, 0.36); m.b = mix(m.b, grey * 0.84, 0.36);
        if (up) dirty += 0.3 * a + 0.2 * b;
        else {
          const run = 0.6 * noise(q * 11, y * 0.22, 3) + 0.4 * noise(q * 37, y * 0.5, 11), damp = step(1.15, 0, y - 0.55 * noise(q * 3, 1, 9)); dirty += 0.62 * step(0.5, 0.74, run) * (0.35 + 0.65 * a) + 0.55 * damp;
          const iron = 0.6 * step(0.62, 0.78, 0.7 * noise(q * 7 + 40, y * 0.3, 5) + 0.3 * b), moss = 0.55 * damp * step(0.45, 0.7, b);
          m.r = mix(mix(m.r, 0.1, iron), 0.03, moss); m.g = mix(mix(m.g, 0.042, iron), 0.042, moss); m.b = mix(mix(m.b, 0.016, iron), 0.02, moss);
        }
        shade(0.86 * (1 - min(0.82, dirty)));
      };
      let kind = 0;
      // a flat piece: from o along u and v (unit directions), its front where u x v points. mat(a, b) paints m, and says false where there is nothing
      function flat(o, u, v, lu, lv, sp, mat, face = 0) {
        if (lu <= 0 || lv <= 0) return; sp /= fine; const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0], ku = max(1, round(lu / sp)), kv = max(1, round(lv / sp)), su = lu / ku, sv = lv / kv;
        for (let j = 0; j < kv; j++) for (let i = 0; i < ku; i++) {
          const a = (i + 0.5 + (rnd() - 0.5) * 0.7) * su, b = (j + 0.5 + (rnd() - 0.5) * 0.7) * sv; m.er = m.eg = m.eb = m.d = 0; m.face = face;
          m.x = o[0] + u[0] * a + v[0] * b; m.y = o[1] + u[1] * a + v[1] * b; m.z = o[2] + u[2] * a + v[2] * b;
          if (mat(a, b) === false) continue; put(m.x + nx * m.d, m.y + ny * m.d, m.z + nz * m.d, nx, ny, nz, max(su, sv), kind);
        }
      }
      // a frame to build in: o a corner on the ground, u to the right as you face it, n toward you. at(right, up, out)
      const UP = [0, 1, 0], neg = v => [-v[0], -v[1], -v[2]];
      const frame = (x, y, z, ux, uz) => { const u = [ux, 0, uz], n = [-uz, 0, ux]; return {u, n, at: (a, h, d) => [x + ux * a - uz * d, y + h, z + uz * a + ux * d], sub: (a, h, d, yaw = 0) => { const q = [x + ux * a - uz * d, y + h, z + uz * a + ux * d], c = cos(yaw), s = sin(yaw); return frame(q[0], q[1], q[2], ux * c - uz * s, uz * c + ux * s); }}; };
      const front = (F, a, h, d, la, lh, sp, mat) => flat(F.at(a, h, d), F.u, UP, la, lh, sp, mat);
      // a box; skip: the sides not to make, of 'l r t b k f' (left, right, top, bottom, back, front). The material hears which in m.face
      function box(F, a, h, d, la, lh, ld, sp, mat, skip = 'kb') {
        const has = c => !skip.includes(c);
        if (has('f')) flat(F.at(a, h, d + ld), F.u, UP, la, lh, sp, mat, 0);
        if (has('k')) flat(F.at(a + la, h, d), neg(F.u), UP, la, lh, sp, mat, 1);
        if (has('l')) flat(F.at(a, h, d), F.n, UP, ld, lh, sp, mat, 2);
        if (has('r')) flat(F.at(a + la, h, d + ld), neg(F.n), UP, ld, lh, sp, mat, 3);
        if (has('t')) flat(F.at(a, h + lh, d + ld), F.u, neg(F.n), la, ld, sp, mat, 4);
        if (has('b')) flat(F.at(a, h, d), F.u, F.n, la, ld, sp, mat, 5);
      }
      // a round bar from p to q; thin ones are a string of beads
      function bar(p, q, r, sp, mat, taper = 1) {
        const l = hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (l < 1e-4) return; const t = [(q[0] - p[0]) / l, (q[1] - p[1]) / l, (q[2] - p[2]) / l], h = abs(t[1]) > 0.9 ? [1, 0, 0] : UP;
        let e = [t[1] * h[2] - t[2] * h[1], t[2] * h[0] - t[0] * h[2], t[0] * h[1] - t[1] * h[0]]; const el = hypot(...e); e = e.map(v => v / el); const f = [t[1] * e[2] - t[2] * e[1], t[2] * e[0] - t[0] * e[2], t[0] * e[1] - t[1] * e[0]];
        const thin = r < 0.013, s = thin ? r * 1.3 : sp / fine, k = thin ? 1 : max(5, round(TAU * r / s)), ks = max(1, round(l / s));
        for (let j = 0; j < ks; j++) for (let i = 0; i < k; i++) {
          const b = (j + rnd()) / ks, w = (i + rnd()) / k * TAU, c = cos(w), d = sin(w), R = r * mix(1, taper, b), x = e[0] * c + f[0] * d, y = e[1] * c + f[1] * d, z = e[2] * c + f[2] * d; m.er = m.eg = m.eb = m.d = 0; m.face = 0;
          m.x = p[0] + t[0] * l * b + (thin ? 0 : x * R); m.y = p[1] + t[1] * l * b + (thin ? 0 : y * R); m.z = p[2] + t[2] * l * b + (thin ? 0 : z * R);
          if (mat(w / TAU, b * l) === false) continue; put(m.x, m.y, m.z, x, y, z, thin ? r * 1.7 : s, kind | (r < 0.03 ? 2 : 0) | (thin ? 4 : 0));
        }
      }
      const line = (pts, r, sp, mat) => { for (let i = 1; i < pts.length; i++) bar(pts[i - 1], pts[i], r, sp, mat); };
      // a round body: r its half sizes; bump(x, y, z) of the direction makes it larger or smaller
      function ball(c, r, sp, mat, bump) {
        const k = max(12, round(4 * PI * ((r[0] * r[1]) ** 1.6 / 3 + (r[0] * r[2]) ** 1.6 / 3 + (r[1] * r[2]) ** 1.6 / 3) ** 0.625 / (sp / fine) ** 2));
        for (let i = 0; i < k; i++) { const y = 1 - 2 * (i + 0.5) / k, q = sqrt(1 - y * y), w = i * 2.39996, x = cos(w) * q, z = sin(w) * q, g = bump ? bump(x, y, z) : 1; m.er = m.eg = m.eb = m.d = 0; m.face = 0;
          m.x = c[0] + x * r[0] * g; m.y = c[1] + y * r[1] * g; m.z = c[2] + z * r[2] * g; if (mat(x, y, z) === false) continue; let a = x / r[0], b = y / r[1], d = z / r[2]; const l = hypot(a, b, d); put(m.x, m.y, m.z, a / l, b / l, d / l, sp / fine, kind); }
      }
      // a cable that hangs by its own weight
      const cable = (p, q, sag, r = 0.009, c = [0.012, 0.012, 0.014]) => { const l = [], k = 18; for (let i = 0; i <= k; i++) { const t = i / k; l.push([mix(p[0], q[0], t), mix(p[1], q[1], t) - sag * 4 * t * (1 - t), mix(p[2], q[2], t)]); } line(l, r, 0.02, () => paint(...c)); };

      // ---------------------------------------------------------------- letters, as strokes on a field of 10 by 10 (y down)
      const GLYPHS = {'ラ': '2 1 8 1,1 4 9 4 8 7 4 10', 'ー': '1 5 9 5', '｜': '5 1 5 9', 'メ': '8 0 6 5 1 10,2 3 8 8', 'ン': '1 2 4 4,1 9 5 8 9 2', 'カ': '1 3 9 3 8 9 6 8,5 0 4 6 1 10', 'オ': '0 3 10 3,6 0 6 10 4 9,6 3 1 9', 'ケ': '3 0 1 5,2 3 10 3,6 3 5 7 2 10',
        'バ': '3 3 0 9,6 2 10 9,7 0 8 2,9 0 10 2', 'ホ': '0 3 10 3,5 0 5 10 4 9,2 5 0 8,8 5 10 8', 'テ': '2 1 8 1,0 4 10 4,5 4 5 7 2 10', 'ル': '3 1 3 5 0 10,6 1 6 9 10 6', 'ス': '1 1 9 1 6 6 0 10,6 6 10 10', 'ナ': '0 3 10 3,5 0 5 5 1 10', 'ッ': '2 4 3 6,5 4 6 6,9 4 8 8 4 10', 'ク': '3 0 0 5,2 2 9 2 7 7 2 10',
        '酒': '1 1 2 2,0 4 1 5,0 10 2 6,3 1 10 1,4 3 9 3 9 10 4 10 4 3,6 1 6 4 5 6,7 1 7 5 9 6,4 8 9 8', '串': '2 1 8 1 8 4 2 4 2 1,1 5 9 5 9 8 1 8 1 5,5 0 5 10', '丼': '1 3 9 3,0 6 10 6,3 1 3 6 1 10,7 1 7 10,5 4 5 5', '月': '3 0 3 6 1 10,3 0 8 0 8 10 6 10,3 3 8 3,3 6 8 6', '水': '5 0 5 10 4 9,1 3 4 3 1 8,9 2 6 4,6 4 10 9',
        '本': '0 3 10 3,5 0 5 10,5 3 0 8,5 3 10 8,3 8 7 8', '日': '2 0 8 0 8 10 2 10 2 0,2 5 8 5', '大': '0 3 10 3,5 0 5 4 0 10,5 4 10 10', '中': '1 2 9 2 9 7 1 7 1 2,5 0 5 10', '光': '5 0 5 4,1 1 3 4,9 1 7 4,0 4 10 4,4 4 3 8 0 10,6 4 6 9 10 9 10 7',
        O: '2 0 8 0 9 2 9 8 8 10 2 10 1 8 1 2 2 0', P: '1 10 1 0 8 0 9 2 9 4 8 6 1 6', E: '9 0 1 0 1 10 9 10,1 5 7 5', N: '1 10 1 0 9 10 9 0', B: '1 0 7 0 8 1 8 4 7 5 1 5,7 5 9 6 9 9 7 10 1 10 1 0', A: '0 10 5 0 10 10,2 6 8 6', R: '1 10 1 0 8 0 9 2 9 4 8 5 1 5,5 5 9 10', H: '1 0 1 10,9 0 9 10,1 5 9 5', T: '0 0 10 0,5 0 5 10', L: '1 0 1 10 9 10',
        2: '1 2 2 0 8 0 9 2 9 4 1 10 9 10', 4: '7 10 7 0 1 7 10 7', ' ': ''};
      const strokes = c => (GLYPHS[c] || '').split(',').filter(Boolean).map(s => { const v = s.trim().split(/\s+/).map(Number), l = []; for (let i = 0; i < v.length; i += 2) l.push([v[i] / 10, 1 - v[i + 1] / 10]); return l; });
      // a word as lines, in a field w wide and h high: letters side by side, or one under another
      function word(text, w, h, down) {
        const cs = [...text], k = cs.length, cw = down ? w : w / k, ch = down ? h / k : h, s = min(cw, ch) * 0.74, out = [];
        cs.forEach((c, i) => { const x0 = down ? (w - s) / 2 : i * cw + (cw - s) / 2, y0 = down ? h - (i + 1) * ch + (ch - s) / 2 : (h - s) / 2; for (const l of strokes(down && c === 'ー' ? '｜' : c)) out.push(l.map(p => [x0 + p[0] * s, y0 + p[1] * s])); }); return out;
      }
      const offLine = (ls, x, y) => { let d = 1e9; for (const l of ls) for (let i = 1; i < l.length; i++) { const p = l[i - 1], q = l[i], dx = q[0] - p[0], dy = q[1] - p[1], t = clamp(((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy), 0, 1), e = (x - p[0] - dx * t) ** 2 + (y - p[1] - dy * t) ** 2; if (e < d) d = e; } return sqrt(d); };

      // ---------------------------------------------------------------- colours and materials
      const RED = [1, 0.07, 0.05], PINK = [1, 0.09, 0.27], TEAL = [0.08, 0.85, 0.75], BLUE = [0.1, 0.3, 1], WARM = [1, 0.5, 0.17], AMBER = [1, 0.36, 0.06], WHITE = [1, 0.86, 0.7], COOL = [0.7, 0.92, 1], GREEN = [0.2, 1, 0.35], VIOLET = [0.5, 0.15, 1];
      // dirt: splashed up from the street, run down from the roof
      const dirt = (k = 1) => { const q = m.x + m.z, w = noise(q * 7, m.y * 0.35, 3), low = step(0.9, 0, m.y - 0.35 * noise(q * 2, m.y * 2, 8)); shade(1 - k * (0.5 * low + 0.45 * step(0.5, 0.85, w) + 0.25 * (1 - rough(m.x, m.y, m.z, 0.9)))); };
      const MATS = {
        brick: c => (a, b) => { const row = floor(b / 0.085), x = a / 0.25 + (row & 1) * 0.5, i = floor(x), v = hash(row, i, 5), jx = abs(x - i - 0.5), jy = abs(b / 0.085 - row - 0.5); if (jx > 0.46 || jy > 0.41) { paint(0.13, 0.12, 0.11); m.d = -0.008; } else { paint(c[0], c[1], c[2]); shade(0.55 + 0.75 * v); if (v > 0.93) shade(0.4); } dirt(); },
        tile: c => (a, b) => { const x = a / 0.12, y = b / 0.12, i = floor(x), j = floor(y), v = hash(i, j, 3); if (abs(x - i - 0.5) > 0.44 || abs(y - j - 0.5) > 0.44) paint(0.09, 0.09, 0.085); else { paint(c[0], c[1], c[2]); shade(0.8 + 0.3 * v); if (v < 0.012) paint(0.1, 0.09, 0.08); } dirt(0.8); },
        concrete: c => (a, b) => { const x = a / 1.5, y = b / 0.95, fx = abs(x - round(x)) * 1.5, fy = abs(y - round(y)) * 0.95; paint(c[0], c[1], c[2]); shade(0.65 + 0.7 * rough(m.x, m.y, m.z, 1.7)); if (fx < 0.012 || fy < 0.012) shade(0.45); const hx = abs(abs(x - floor(x) - 0.5) - 0.28) * 1.5, hy = abs(y - floor(y) - 0.5) * 0.95; if (hypot(hx, hy) < 0.022) shade(0.3); dirt(1.1); },
        ribbed: c => (a, b) => { const w = a / 0.085, s = cos(w * TAU), j = floor(b / 2.2), r = rough(m.x, m.y * 0.4, m.z, 2.3); paint(c[0], c[1], c[2]); m.d = 0.013 * s; shade(0.62 + 0.38 * cos(w * TAU + 0.9)); if (r > 0.6) { const k = step(0.6, 0.72, r); m.r = mix(m.r, 0.16, k); m.g = mix(m.g, 0.06, k); m.b = mix(m.b, 0.025, k); } if (b - j * 2.2 < 0.025) shade(0.5); dirt(0.8); },
        plaster: c => (a, b) => { const r = rough(m.x + 7, m.y, m.z, 0.8); if (r > 0.62) { MATS.brick([0.2, 0.08, 0.055])(a, b); m.d -= 0.015; return; } paint(c[0], c[1], c[2]); shade(0.75 + 0.45 * noise(m.x * 3, m.y * 3, m.z * 3)); if (r > 0.605) shade(0.5); dirt(1.1); },
        wood: c => (a, b) => { const i = floor(a / 0.13), v = hash(i, 1, 9); paint(c[0], c[1], c[2]); shade((0.6 + 0.6 * v) * (0.75 + 0.5 * noise(a * 40, b * 1.5, i))); if (a / 0.13 - i < 0.1) shade(0.25); dirt(0.7); },
      };
      const plain = (r, g, b, k = 0.35) => () => { paint(r, g, b); shade(1 - k + 2 * k * noise(m.x * 9, m.y * 9, m.z * 9)); };
      const metal = plain(0.11, 0.115, 0.12), dark = plain(0.025, 0.025, 0.028), pale = plain(0.27, 0.265, 0.25), rust = () => { paint(0.13, 0.06, 0.03); shade(0.5 + noise(m.x * 14, m.y * 14, m.z * 14)); };
      /* every sign, tube and lamp has a number of its own (1..255, then round again), so that it can flicker later, and the light it casts with it. 0: steady.
         asOne(number, run): all that shines in there is one and the same */
      let signs = 0, sign = 0; const newSign = () => signs++ % 255 + 1, asOne = (id, run) => { const was = sign; sign = id; run(); sign = was; };
      const glows = (c, k) => { const who = sign || newSign(); return () => { paint(0.5, 0.5, 0.5); light(c, k, who); }; };

      // ---------------------------------------------------------------- lights and signs
      const neon = (F, a, h, d, pts, c, k = 26, r = 0.014) => line(pts.map(p => F.at(a + p[0], h + p[1], d)), r, 0.011, glows(c, k));
      const neonWord = (F, a, h, d, w, hh, text, c, down, k) => { const dead = rnd() < 0.55 ? floor(rnd() * [...text].length) : -1, each = (down ? hh : w) / [...text].length, whole = newSign(), loose = hash(whole, signs, 7) < 0.6 ? floor(hash(whole, signs, 8) * [...text].length) : -1, apart = loose < 0 ? 0 : newSign();      // (often one letter has given up, and one may have a loose contact of its own)
        for (const l of word(text, w, hh, down)) { const at = floor((down ? hh - l[0][1] : l[0][0]) / each); if (at === dead) line(l.map(p => F.at(a + p[0], h + p[1], d)), 0.014, 0.011, plain(0.2, 0.19, 0.18)); else asOne(at === loose ? apart : whole, () => neon(F, a, h, d, l, c, k)); } };
      // a lit panel with writing: bg and fg shine
      const lit = (w, h, text, down, bg, kb, fg, kf, pad = 0.03) => { const who = sign || newSign(), old = rnd() * 40, gone = rnd() < 0.5 ? rnd() : -9, ls = word(text, w, h, down), wide = min(down ? w : w / [...text].length, down ? h / [...text].length : h) * 0.055; return (a, b) => { paint(0.4, 0.4, 0.4); if (a < pad || b < pad || a > w - pad || b > h - pad) { paint(0.04, 0.04, 0.04); return; } const e = offLine(ls, a, b); const t = down ? b / h : a / w, stain = (1 - 0.6 * step(0.5, 0.8, noise(a * 9 + old, b * 2.2, old))) * (1 - 0.55 * step(0.3, 0, b / h) * noise(a * 14, b * 14, old)) * (1 - 0.72 * step(0.2, 0.08, abs(t - gone)));
          if (e < wide) light(fg, kf * 0.62 * stain, who); else light(bg, kb * 0.62 * stain * (0.6 + 0.6 * exp(-((a / w - 0.5) ** 2 * 3 + (b / h - 0.5) ** 2 * 1.5))), who); }; };
      // a sign that stands out from the wall, lit on both sides
      function blade(F, a, h, w, hh, text, bg, kb, fg, kf, out = 0.18) {
        const t = 0.16, mat = lit(w, hh, text, true, bg, kb, fg, kf);
        const at = F.at(a - t / 2, h, out), at2 = F.at(a + t / 2, h, out + w);
        flat(at, F.n, UP, w, hh, 0.016, mat, 2); flat(at2, neg(F.n), UP, w, hh, 0.016, (x, y) => mat(x, y), 3);
        box(F, a - t / 2, h, out + w, t, hh, 0.012, 0.02, metal, 'klrbt'); box(F, a - t / 2, h + hh, out, t, 0.02, w, 0.02, metal, 'k'); flat(F.at(a - t / 2, h, out), F.u, F.n, t, w, 0.02, dark);
        for (const y of [0.12, hh - 0.12]) bar(F.at(a, h + y, 0), F.at(a, h + y, out), 0.022, 0.02, metal);
      }
      // a paper lantern
      function lantern(p, r, h, c, k, text) {
        const ls = text ? word(text, 1, 1, true) : null, sooty = rnd() * 30, who = newSign(); k *= rnd() < 0.3 ? 0 : some(0.35, 0.7);
        ball([p[0], p[1] - h / 2, p[2]], [r, h / 2, r], 0.014, (x, y, z) => { const rib = cos(y * h / 0.045 * PI); paint(0.5, 0.1, 0.06); light(c, k * (1 - 0.5 * step(0.5, 0.8, noise(x * 3 + sooty, y * 3, z * 3))) * (0.72 + 0.28 * rib) * (1.05 - 0.5 * abs(y)), who); if (abs(y) > 0.93) { m.er = m.eg = m.eb = 0; paint(0.02, 0.02, 0.02); } else if (ls) for (const s of [z, -z, x, -x]) { const side = s === z || s === -z ? x : z; if (s > 0.55 && offLine(ls, side * 0.8 * (s === z || s === -x ? 1 : -1) + 0.5, y * 0.75 + 0.5) < 0.06) { m.er = m.eg = m.eb = 0; paint(0.03, 0.01, 0.01); } } });
        bar(p, [p[0], p[1] + 0.12, p[2]], 0.006, 0.01, dark);
      }

      // ---------------------------------------------------------------- pieces of a building
      const frameOf = (F, a, h, d, w, hh, t, dep, mat) => { box(F, a - t, h - t, d, w + 2 * t, t, dep, 0.022, mat); box(F, a - t, h + hh, d, w + 2 * t, t, dep, 0.022, mat, 'k'); box(F, a - t, h, d, t, hh, dep, 0.022, mat); box(F, a + w, h, d, t, hh, dep, 0.022, mat); };
      function hole(F, a, h, d, w, hh, deep, mat) {                                                                       // the sides of an opening in the wall
        flat(F.at(a, h, d - deep), F.u, F.n, 0, 0, 1, mat); flat(F.at(a, h, d), F.u, neg(F.n), 0, 0, 1, mat);
        flat(F.at(a, h, d), neg(F.n), UP, deep, hh, 0.03, mat); flat(F.at(a + w, h, d - deep), F.n, UP, deep, hh, 0.03, mat);
        flat(F.at(a, h, d), F.u, neg(F.n), w, deep, 0.03, mat); flat(F.at(a, h + hh, d - deep), F.u, F.n, w, deep, 0.03, mat);
      }
      const glass = (w, h, on, c, seed) => (a, b) => {                                                                    // a window: a pane, bars, and a room or a blind behind it
        if (abs(a - w / 2) < 0.02 || (h > 1.3 && abs(b - h * 0.68) < 0.018)) { paint(0.03, 0.03, 0.03); return; }
        if (!on) { paint(0.018, 0.022, 0.028); shade(0.6 + noise(m.x * 2, m.y * 2, m.z * 2)); return; } paint(0.1, 0.1, 0.1);
        const way = hash(seed, 2), side = a / w; let k = 0.55 + 0.45 * b / h;
        if (way < 0.35) k *= 0.55 + 0.45 * step(0.2, 0.8, abs(((b / 0.05) % 1) - 0.5) * 2);                                 // slats
        else if (way < 0.75) { const fold = min(side, 1 - side); if (fold < 0.3) k *= 0.45 + 0.2 * sin(a * 70); }          // curtains
        else { const x = side * 5 | 0; if (b < h * (0.15 + 0.4 * hash(seed, x))) k *= 0.12; }                               // things on the sill
        light(c, k * on * 0.55 * (1 - 0.6 * step(0.4, 0.8, noise(a * 3 + seed, b * 3, 2))));
      };
      function aircon(F, a, h, d) {
        const w = 0.8, hh = 0.56, dep = 0.3;
        box(F, a, h, d, w, hh, dep, 0.018, (x, y) => { paint(0.36, 0.35, 0.32); if (m.face === 0) { const r = hypot(x - 0.3, y - 0.28); if (r < 0.23) { paint(0.03, 0.03, 0.03); if ((r * 34 | 0) % 2) paint(0.2, 0.2, 0.19); if (r < 0.05) paint(0.25, 0.25, 0.24); } else if (x > 0.6 && (y * 40 | 0) % 2) shade(0.4); } dirt(0.9); }, 'k');
        for (const x of [0.08, w - 0.08]) { bar(F.at(a + x, h - 0.03, 0), F.at(a + x, h - 0.03, d + dep), 0.018, 0.02, rust); bar(F.at(a + x, h - 0.35, 0), F.at(a + x, h - 0.03, d + dep), 0.015, 0.02, rust); }
        bar(F.at(a + w, h + 0.3, 0.16), F.at(a + w + 0.12, h + 0.2, 0.05), 0.02, 0.02, pale); bar(F.at(a + w + 0.12, h + 0.2, 0.05), F.at(a + w + 0.12, max(min(h - 0.2, 4), h - 2.4), 0.05), 0.02, 0.02, pale);
      }
      function balcony(F, a, h, w, d0) {
        box(F, a, h - 0.12, d0, w, 0.12, 0.75, 0.03, plain(0.2, 0.19, 0.18), 'k'); const D = d0 + 0.72;
        for (const y of [0.45, 0.95]) line([F.at(a, h + y, d0), F.at(a, h + y, D), F.at(a + w, h + y, D), F.at(a + w, h + y, d0)], 0.016, 0.018, dark);
        for (let x = 0; x <= w; x += 0.11) bar(F.at(a + x, h, D), F.at(a + x, h + 0.95, D), 0.0085, 0.02, dark); for (let y = d0; y < D; y += 0.12) for (const x of [0, w]) bar(F.at(a + x, h, y), F.at(a + x, h + 0.95, y), 0.0085, 0.02, dark);
        if (rnd() < 0.7) { const y = h + 1.75, l = [[0.75, 0.72, 0.66], [0.12, 0.18, 0.35], [0.45, 0.08, 0.07], [0.6, 0.55, 0.3], [0.08, 0.08, 0.09]]; bar(F.at(a, y, d0 + 0.4), F.at(a + w, y, d0 + 0.4), 0.012, 0.02, metal);                 // washing
          for (let x = 0.12; x < w - 0.4; x += some(0.4, 0.62)) { const c = one(l), ww = some(0.26, 0.42), hh = some(0.4, 0.75), q = rnd() * 9; for (const s of [1, -1]) flat(F.at(a + x + (s < 0 ? ww : 0), y - hh, d0 + 0.4), s > 0 ? F.u : neg(F.u), UP, ww, hh, 0.02, (i, j) => { paint(...c); m.d = 0.025 * sin(i * 22 + q) * (1 - j / hh); shade(0.75 + 0.25 * sin(i * 22 + q)); }); } }
        for (let i = 0; i < 2; i++) if (rnd() < 0.5) plant(F.at(a + some(0.2, w - 0.2), h, d0 + 0.5), some(0.3, 0.5));
      }
      function awning(F, a, h, w, d, c, c2) { const drop = 0.45, l = hypot(d, drop), v = [F.n[0] * d / l, -drop / l, F.n[2] * d / l], mat = x => { const s = (x / 0.22 | 0) % 2; paint(...(s ? c : c2)); shade(0.7 + 0.5 * noise(m.x * 5, m.y * 5, m.z * 5)); };
        flat(F.at(a + w, h, 0), neg(F.u), v, w, l, 0.02, mat); flat(F.at(a, h - 0.012, 0), F.u, v, w, l, 0.025, mat); front(F, a, h - drop - 0.2, d, w, 0.2, 0.018, (x, y) => { if (y < 0.05 * abs(sin(x * PI / 0.22))) return false; mat(x); }); }
      const TAGS = ['大', 'O', 'ラ', 'R', 'N', '光', 'B', 'メ', 'E'];
      function door(F, a, h, d, c, lamp) { const w = 0.92, hh = 2.05; front(F, a, h, d - 0.1, w, hh, 0.018, (x, y) => { paint(...c); if (x < 0.05 || x > w - 0.05 || y > hh - 0.05) shade(0.5); const p = abs(y - 1.35) < 0.4 && abs(x - w / 2) < 0.27; if (p) shade(0.6); if (hypot(x - 0.8, y - 1) < 0.035) paint(0.6, 0.55, 0.4); dirt(0.8); }); hole(F, a, h, d, w, hh, 0.1, metal); box(F, a - 0.1, h - 0.14, d, w + 0.2, 0.14, 0.3, 0.02, MATS.concrete([0.22, 0.21, 0.2]));
        if (lamp) { box(F, a + w / 2 - 0.1, h + hh + 0.18, d, 0.2, 0.12, 0.16, 0.015, metal); ball(F.at(a + w / 2, h + hh + 0.16, d + 0.11), [0.055, 0.055, 0.055], 0.012, glows(lamp, 34)); } }
      function shutter(F, a, h, d, w, hh, c, tag) { const ls = tag ? word(one(TAGS) + one(TAGS) + one(TAGS), w * 0.8, hh * 0.6) : null, tc = one([[0.5, 0.06, 0.2], [0.05, 0.4, 0.45], [0.55, 0.5, 0.45], [0.35, 0.3, 0.03]]);
        front(F, a, h, d - 0.12, w, hh, 0.017, (x, y) => { const s = (y / 0.085) % 1; paint(...c); m.d = 0.012 * sin(s * PI); if (ls) { const e = offLine(ls, x - w * 0.1 + 0.05 * sin(y * 5), y - hh * 0.2); if (e < 0.06) paint(...tc); else if (e < 0.085) paint(0.02, 0.02, 0.02); } shade(s < 0.14 ? 0.3 : 0.7 + 0.4 * s); dirt(0.8); });
        hole(F, a, h, d, w, hh, 0.12, metal); box(F, a - 0.06, h + hh, d - 0.02, w + 0.12, 0.3, 0.26, 0.022, (x, y) => { paint(...c); shade(0.8); dirt(0.7); }, 'k'); }
      function poster(F, a, h, d, w, hh) { const s = rnd() * 1e4 | 0, bg = one([[0.55, 0.08, 0.06], [0.6, 0.5, 0.35], [0.05, 0.25, 0.3], [0.6, 0.35, 0.05], [0.5, 0.5, 0.48]]), fg = one([[0.02, 0.02, 0.02], [0.7, 0.66, 0.55], [0.6, 0.05, 0.05]]), ls = word(one(['酒', '大', '光', '中']), w, w), torn = rnd();
        front(F, a, h, d + 0.006, w, hh, 0.013, (x, y) => { if (torn > 0.5 && noise(x * 9 + s, y * 9, 1) > 0.74) return false; paint(...bg); if (offLine(ls, x, y - hh + w) < w * 0.055 || (y < hh - w && y > 0.05 && x > 0.05 && x < w * (0.5 + 0.45 * hash(y / 0.045 | 0, s)) && (y / 0.0225 | 0) % 2)) paint(...fg); shade(0.7 + 0.4 * noise(x * 6, y * 6, s)); }); }

      // a room you can see into: walls, floor, ceiling with lamps; it opens in the wall at (a, h), d is where the wall is
      function room(F, a, h, d, w, hh, deep, wall, ground, lamp, k, tubes = 2) { k *= 0.42;
        const t = 0.028; front(F, a, h, d - deep, w, hh, t, wall);
        flat(F.at(a, h, d), neg(F.n), UP, deep, hh, t, wall); flat(F.at(a + w, h, d - deep), F.n, UP, deep, hh, t, wall); flat(F.at(a, h, d), F.u, neg(F.n), w, deep, t, ground);
        flat(F.at(a, h + hh, d - deep), F.u, F.n, w, deep, t, () => paint(0.45, 0.45, 0.43));
        for (let i = 0; i < tubes; i++) { const y = d - deep * (i + 0.6) / (tubes + 0.2); box(F, a + 0.25, h + hh - 0.07, y, w - 0.5, 0.05, 0.12, 0.016, glows(lamp, k), 't'); }
      }
      const GOODS = [[0.6, 0.06, 0.05], [0.7, 0.45, 0.05], [0.05, 0.3, 0.12], [0.08, 0.15, 0.5], [0.7, 0.68, 0.6], [0.5, 0.2, 0.05], [0.65, 0.3, 0.4], [0.1, 0.45, 0.5]];
      function shelf(F, a, h, d, w, hh, dep, back) {                                                                      // shelves full of goods
        const rows = round(hh / 0.36), r = hh / rows; front(F, a, h, d + 0.02, w, hh, 0.03, plain(0.3, 0.3, 0.29));
        for (let j = 0; j < rows; j++) { box(F, a, h + j * r, d, w, 0.03, dep, 0.022, pale, 'kb'); let x = 0.02, c = one(GOODS), left = 0, ww = 0.1, top = 0.2, bottle = false;
          while (x < w - 0.06) { if (!left--) { c = one(GOODS); left = 2 + rnd() * 5 | 0; ww = some(0.06, 0.15); top = some(0.5, 0.85) * (r - 0.04); bottle = rnd() < 0.35; } if (x + ww > w) break; const cc = c.map(v => v * some(0.8, 1.2));
            if (rnd() > 0.06) { if (bottle) { const p = F.at(a + x + ww / 2, h + j * r + 0.03, d + dep - 0.08); bar(p, [p[0], p[1] + top * 0.65, p[2]], min(0.045, ww / 2), 0.014, () => paint(...cc)); bar([p[0], p[1] + top * 0.65, p[2]], [p[0], p[1] + top, p[2]], 0.016, 0.012, () => paint(...cc)); }
              else box(F, a + x, h + j * r + 0.03, d + 0.05, ww - 0.012, top, dep - 0.08 - some(0, 0.05), 0.014, (u, v) => { paint(...cc); if (m.face === 0 && v > top * 0.35 && v < top * 0.62 && u > 0.012) paint(0.75, 0.72, 0.65); }, 'kb'); }
            x += ww; } }
      }

      // shelves along both side walls of a room
      const aisles = (H, a, h, w, deep, hh) => { shelf(H.sub(a, h, -0.15, -PI / 2), 0, 0, 0, deep - 0.6, hh, 0.32); shelf(H.sub(a + w, h, -deep + 0.45, PI / 2), 0, 0, 0, deep - 0.6, hh, 0.32); };

      // ---------------------------------------------------------------- things in the street
      function plant(p, s) { bar(p, [p[0], p[1] + s * 0.45, p[2]], s * 0.26, 0.016, plain(0.25, 0.1, 0.05), 1.25); const g = one([[0.05, 0.16, 0.04], [0.1, 0.2, 0.03], [0.04, 0.12, 0.07]]);
        for (let i = 0; i < 46; i++) { const w = rnd() * TAU, t = some(0.2, 1.1), l = s * some(0.4, 0.95), u = [cos(w) * cos(t), sin(t), sin(w) * cos(t)], v = [-sin(w), 0, cos(w)], q = [p[0] + rnd() * 0.05, p[1] + s * (0.42 + rnd() * 0.45), p[2]], b = some(0.75, 1.3); flat([q[0] + u[0] * s * 0.12, q[1] + u[1] * s * 0.12, q[2] + u[2] * s * 0.12], u, v, l, l * 0.3, 0.014, (a, c) => { const x = a / l, y = c / (l * 0.3) - 0.5; if (abs(y) > 0.5 * sin(PI * min(1, x * 0.9 + 0.08))) return false; paint(...g); shade(b * (abs(y) < 0.05 ? 1.5 : 1)); m.y -= x * x * l * 0.35; }); } }
      function crate(F, h, c, w = 0.5, dep = 0.36, hh = 0.3) { for (const [x, y, uu, l] of [[0, 0, 0, w], [0, 0, 2, dep], [0, 0, 1, w], [0, 0, 3, dep]]) { const mat = (a, b) => { const g = (a / 0.055 | 0) % 2 && b > 0.05 && b < hh - 0.08; if (g && (b / 0.055 | 0) % 3) return false; paint(...c); shade(0.8 + 0.3 * noise(m.x * 8, m.y * 8, m.z * 8)); };
          const o = uu === 0 ? F.at(0, h, dep) : uu === 1 ? F.at(w, h, 0) : uu === 2 ? F.at(0, h, 0) : F.at(w, h, dep), u = uu === 0 ? F.u : uu === 1 ? neg(F.u) : uu === 2 ? F.n : neg(F.n); flat(o, u, UP, l, hh, 0.013, mat); }
        flat(F.at(0, h + 0.03, dep), F.u, neg(F.n), w, dep, 0.02, () => { paint(...c); shade(0.7); });
        if (rnd() < 0.6) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const q = F.at(0.07 + i * 0.12, h + 0.03, 0.07 + j * 0.11), g = one([[0.03, 0.09, 0.04], [0.12, 0.05, 0.015]]); bar(q, [q[0], q[1] + 0.22, q[2]], 0.032, 0.013, () => paint(...g)); bar([q[0], q[1] + 0.22, q[2]], [q[0], q[1] + 0.31, q[2]], 0.014, 0.012, () => paint(...g)); } }
      function bag(p, r) { const s = rnd() * 50; ball([p[0], p[1] + r * 0.72, p[2]], [r, r * 0.8, r], 0.015, (x, y, z) => { const f = noise(x * 7 + s, y * 4, z * 7); paint(0.03, 0.031, 0.036); shade(0.5 + 1.6 * step(0.45, 0.8, f)); if (m.y < p[1]) m.y = p[1] + 0.005; }, (x, y, z) => 0.85 + 0.25 * noise(x * 4 + s, y * 3, z * 4) + 0.07 * noise(x * 12, y * 5 + s, z * 12)); bar([p[0], p[1] + r * 1.35, p[2]], [p[0] + 0.03, p[1] + r * 1.75, p[2]], 0.03, 0.013, dark, 2); }
      function carton(F, w, hh, dep, h = 0) { box(F, 0, h, 0, w, hh, dep, 0.016, (a, b) => { paint(0.34, 0.21, 0.11); shade(0.75 + 0.4 * noise(m.x * 4, m.y * 4, m.z * 4)); if (m.face === 4 ? abs(b - dep / 2) < 0.03 : abs(a - (m.face > 1 ? dep : w) / 2) < 0.03 && b > hh * 0.6) paint(0.42, 0.32, 0.2); }, 'b'); }
      function stool(p, c) { bar([p[0], p[1] + 0.44, p[2]], [p[0], p[1] + 0.49, p[2]], 0.17, 0.014, () => paint(...c)); flat([p[0] - 0.17, p[1] + 0.49, p[2] + 0.17], [1, 0, 0], [0, 0, -1], 0.34, 0.34, 0.014, (a, b) => { if (hypot(a - 0.17, b - 0.17) > 0.17) return false; paint(...c); }); for (let i = 0; i < 4; i++) { const w = i * PI / 2 + 0.7; bar([p[0] + cos(w) * 0.13, p[1] + 0.45, p[2] + sin(w) * 0.13], [p[0] + cos(w) * 0.19, p[1], p[2] + sin(w) * 0.19], 0.016, 0.014, metal); } }
      function chair(F, c) { const mat = () => { paint(...c); shade(0.75 + 0.4 * noise(m.x * 6, m.y * 6, m.z * 6)); dirt(0.4); }, s = 0.44; flat(F.at(0, 0.43, s), F.u, neg(F.n), s, s, 0.014, mat); flat(F.at(0, 0.41, 0), F.u, F.n, s, s, 0.02, mat); for (const [x, y] of [[0.02, 0.02], [s - 0.02, 0.02], [0.02, s - 0.02], [s - 0.02, s - 0.02]]) bar(F.at(x + (x < 0.2 ? -0.04 : 0.04), 0, y + (y < 0.2 ? -0.05 : 0.04)), F.at(x, 0.43, y), 0.022, 0.014, mat, 1.3);
        for (const side of [1, -1]) flat(side > 0 ? F.at(0, 0.45, -0.02) : F.at(s, 0.45, -0.035), side > 0 ? F.u : neg(F.u), [-F.n[0] * 0.2, 0.98, -F.n[2] * 0.2], s, 0.42, 0.014, (a, b) => { if (b > 0.42 - 0.1 * (2 * a / s - 1) ** 2 || (b > 0.08 && b < 0.32 && (a / 0.044 | 0) % 2 && a > 0.05 && a < s - 0.05)) return false; mat(); });
        for (const x of [0, s]) line([F.at(x, 0.43, s), F.at(x + (x ? 0.03 : -0.03), 0.64, s - 0.02), F.at(x + (x ? 0.03 : -0.03), 0.66, 0.1), F.at(x, 0.72, -0.06)], 0.02, 0.014, mat); }
      function vending(F, a, d, c, k) { k *= 0.5; const w = 1, hh = 1.85, dep = 0.7;
        box(F, a, 0.06, d, w, hh, dep, 0.016, (x, y) => { paint(...c); if (m.face !== 0) { dirt(0.6); return; } if (y > 0.78 && y < 1.72 && x > 0.06 && x < 0.94) { const r = floor((y - 0.78) / 0.313), q = (y - 0.78) - r * 0.313, i = floor((x - 0.06) / 0.088), u = (x - 0.06) / 0.088 - i, g = GOODS[(i * 3 + r * 5) % 8]; if (q < 0.045) { paint(0.1, 0.1, 0.1); if (abs(u - 0.5) < 0.25) light(hash(i, r) < 0.15 ? RED : GREEN, k * 0.5); } else if (abs(u - 0.5) < (q > 0.22 ? 0.17 : 0.33) && q < 0.27) { paint(...g); light(g, k * 1.3); } else light(COOL, k); }
            else if (y < 0.36 && y > 0.14 && x > 0.12 && x < 0.72) paint(0.015, 0.015, 0.015); else if (x > 0.78 && x < 0.9 && y > 0.45 && y < 0.72) { paint(0.1, 0.1, 0.1); if (y > 0.64) light(GREEN, 1.5); } else if (y > 1.74) light([c[0] + 0.2, c[1] + 0.2, c[2] + 0.2], k * 0.7); }); }
      function bicycle(F) { const c = plain(0.05, 0.16, 0.17), tyre = dark, ring = (x, r, t, mat) => { const l = []; for (let i = 0; i <= 22; i++) l.push(F.at(x + cos(i / 22 * TAU) * r, 0.34 + sin(i / 22 * TAU) * r, 0)); line(l, t, 0.013, mat); };
        for (const x of [0, 1.05]) { ring(x, 0.32, 0.018, tyre); ring(x, 0.29, 0.009, metal); for (let i = 0; i < 12; i++) bar(F.at(x, 0.34, 0), F.at(x + cos(i / 12 * TAU) * 0.29, 0.34 + sin(i / 12 * TAU) * 0.29, 0), 0.003, 0.01, metal); }
        for (const l of [[[0, 0.34], [0.38, 0.32], [0.3, 0.78], [0, 0.34]], [[0.38, 0.32], [0.88, 0.75], [0.3, 0.72]], [[1.05, 0.34], [0.87, 0.92]], [[0.3, 0.72], [0.27, 0.9]]]) line(l.map(p => F.at(p[0], p[1], 0)), 0.016, 0.013, c);
        bar(F.at(0.15, 0.92, 0), F.at(0.38, 0.93, 0), 0.05, 0.014, dark); bar(F.at(0.84, 0.98, -0.27), F.at(0.84, 0.98, 0.27), 0.012, 0.012, metal);
        for (const [u, x, y, l] of [[F.u, 0.95, -0.17, 0.34], [neg(F.u), 1.29, 0.17, 0.34], [F.n, 0.95, -0.17, 0.34], [neg(F.n), 1.29, 0.17, 0.34]]) for (const s of [0, 0.01]) flat(F.at(x, 0.72, y + s), u, UP, l, 0.24, 0.013, (a, b) => { if ((a / 0.03 | 0) % 2 && (b / 0.03 | 0) % 2) return false; paint(0.12, 0.12, 0.12); }); }
      function board(F, c, text) { for (const s of [1, -1]) { const v = [-F.n[0] * 0.2 * s, 0.98, -F.n[2] * 0.2 * s], ls = word(text, 0.5, 0.5); flat(F.at(s > 0 ? 0 : 0.5, 0, 0.17 * s), s > 0 ? F.u : neg(F.u), v, 0.5, 0.85, 0.012, (a, b) => { paint(0.02, 0.025, 0.02); if (a < 0.03 || a > 0.47 || b > 0.82 || b < 0.04) paint(0.25, 0.13, 0.05); else if (offLine(ls, a, b - 0.33) < 0.018 || (b < 0.33 && b > 0.1 && (b / 0.028 | 0) % 2 && a > 0.08 && a < 0.15 + 0.28 * hash(b / 0.028 | 0, 4))) paint(...c); }); } }

      // ---------------------------------------------------------------- the ground
      if (!O) {
      kind = 1;
      const inStreet = (x, z) => (abs(x) < W && z > TURN - W) || (z < TURN + W && z > TURN - W && x > -W && x < JOG + W) || (abs(x - JOG) < W && z < TURN + W);
      const lids = [[0.5, -6.2], [-0.4, -17], [6.2, -26.3], [12.6, -36]], patches = Array.from({length: 13}, (_, i) => { const t = i / 13 * 61, q = t < 26 ? [0, -t] : t < 39 ? [t - 26, TURN] : [JOG, -t + 13]; return [q[0] + some(-1.2, 1.2), q[1] + some(-1.5, 1.5), some(0.4, 1.3), some(0.5, 1.8), some(0.55, 1.5)]; });
      const ground = () => { const {x, z} = m, r = rough(x, 0, z, 1.1), g = noise(x * 45, 1, z * 45); if (!inStreet(x, z)) return false; paint(0.062, 0.064, 0.069); shade(0.6 + 0.5 * r + 0.5 * g);
        for (const p of patches) { const u = (abs(x - p[0]) - p[2]), v = (abs(z - p[1]) - p[3]), e = max(u, v) + 0.05 * noise(x * 5, 4, z * 5); if (e < 0) shade(p[4]); else if (e < 0.03) shade(0.35); }
        const crack = abs(noise(x * 1.3, 7, z * 1.3) - 0.5); if (crack < 0.006 && r > 0.5) shade(0.45);
        for (const l of lids) { const e = hypot(x - l[0], z - l[1]); if (e < 0.34) { paint(0.1, 0.095, 0.09); shade(e > 0.31 ? 0.3 : ((x * 22 | 0) + (z * 22 | 0)) % 2 ? 0.6 : 1.2); } else if (e < 0.4) paint(0.13, 0.13, 0.13); }
        const at = z > TURN + W || x < W && z > TURN - W ? x : x > JOG - W ? x - JOG : 9, side = at === 9 ? abs(z - TURN) : abs(at); if (side > W - 0.42 && side < W - 0.18) { paint(0.12, 0.12, 0.115); const q = at === 9 ? x : z; if (abs(q / 0.6 - round(q / 0.6)) < 0.02) shade(0.3); else if (abs(side - W + 0.3) < 0.06 && abs(q / 0.05 - round(q / 0.05)) < 0.25) shade(0.12); }         // gutters
        else if (noise(x * 1.1, 2, z * 1.1) > 0.7 && noise(x * 21, 5, z * 21) > 0.82) paint(0.13, 0.1, 0.06);                                      // litter and leaves
      };
      flat([-W, 0, 0], [1, 0, 0], [0, 0, -1], 2 * W, -(TURN - W), 0.02, ground); flat([W, 0, TURN + W], [1, 0, 0], [0, 0, -1], JOG, 2 * W, 0.02, ground); flat([JOG - W, 0, TURN - W], [1, 0, 0], [0, 0, -1], 2 * W, LEN + TURN - W, 0.02, ground);
      kind = 0;

      }
      // ---------------------------------------------------------------- the walls, house by house
      const streetWalls = () => ({L1: frame(-W, 0, 0, 0, -1), NW: frame(-W, 0, TURN - W, 1, 0), L2: frame(JOG - W, 0, TURN - W, 0, -1), R1: frame(W, 0, TURN + W, 0, 1), SW: frame(JOG + W, 0, TURN + W, -1, 0), E1: frame(JOG + W, 0, -LEN, 0, 1)});
      let floorsUp = 0;
      /* a house front: from a to a + w along the wall F, top high, out from the wall by d. holes: openings [a, h, w, hh] in its own measure.
         upper: what the floors above do. Returns its own frame */
      function house(F, a, w, top, d, mat, holes, o = {}) {
        const H = F.sub(a, 0, d), wall = MATS[mat[0]](mat[1]), wins = []; floorsUp++;
        const lo = o.lo || 3.1, lift = 2.85; for (let y = lo + 0.95, f = 0; y + 1.5 < top; y += lift, f++) { const k = max(1, floor(w / (o.every || 2))), each = w / k; for (let i = 0; i < k; i++) { if (rnd() < 0.12) continue; const ww = o.ww || some(0.9, 1.25), hh = o.hh || 1.35, bal = o.balcony && (i + f) % 2 === 0; wins.push([each * (i + 0.5) - ww / 2, bal ? y - 0.75 : y, ww, bal ? 1.95 : hh, bal, f]); } }
        const all = [...holes, ...wins], skin = (x, y) => { for (const q of all) if (x > q[0] && x < q[0] + q[2] && y > q[1] && y < q[1] + q[3]) return false; wall(x, y); for (const q of wins) if (y < q[1] && y > q[1] - 1.6 && x > q[0] - 0.05 && x < q[0] + q[2] + 0.05) shade(mix(0.55, 1, clamp((q[1] - y) / 1.6 + 0.6 * noise(x * 14, 0, m.y), 0, 1))); };
        for (const [y0, y1, sp] of [[0, 3.6, 0.0175], [3.6, 7, 0.026], [7, top, 0.036]]) { if (y1 <= y0) continue; const y2 = min(y1, top); front(H, 0, y0, 0, w, y2 - y0, sp, (x, y) => skin(x, y + y0)); if (d > 0.02) { flat(H.at(0, y0, -d), H.n, UP, d, y2 - y0, sp, (x, y) => wall(x, y + y0)); flat(H.at(w, y0, 0), neg(H.n), UP, d, y2 - y0, sp, (x, y) => wall(x, y + y0)); } }
        box(H, 0, top, -0.25, w, 0.16, 0.36, 0.035, plain(0.12, 0.12, 0.12)); if (rnd() < 0.7) box(H, 0, lo + 0.42, 0, w, 0.12, 0.09, 0.022, plain(0.14, 0.135, 0.13));
        for (const q of wins) { const s = floorsUp * 97 + q[5] * 13 + round(q[0] * 10), r = rnd(), on = r < (o.lit || 0.5) * 0.62 ? some(0.5, 1.5) : 0, c = one([WARM, WARM, AMBER, AMBER, WHITE, TEAL, COOL]); front(H, q[0], q[1], -0.13, q[2], q[3], 0.018, glass(q[2], q[3], on, c, s)); hole(H, q[0], q[1], 0, q[2], q[3], 0.13, metal); frameOf(H, q[0], q[1], -0.02, q[2], q[3], 0.05, 0.05, one([metal, pale, dark]));
          if (q[4]) balcony(H, q[0] - 0.35, q[1], q[2] + 0.7, 0); else if (q[5] && rnd() < 0.55) aircon(H, q[0] + some(-0.1, 0.3), q[1] - 0.72, 0.06); else if (rnd() < 0.25) { for (let x = 0.06; x < q[2]; x += 0.12) bar(H.at(q[0] + x, q[1], 0.05), H.at(q[0] + x, q[1] + q[3], 0.05), 0.009, 0.02, dark); } }
        // what people leave on a wall: paper, half torn off; patches where it was mended; names sprayed on
        const spot = (ww, hh, y0, y1) => { for (let t = 0; t < 14; t++) { const x = some(0.1, w - ww - 0.1), y = some(y0, y1); if (x > 0 && holes.every(q => x > q[0] + q[2] + 0.12 || x + ww < q[0] - 0.12 || y > q[1] + q[3] + 0.45 || y + hh < q[1] - 0.05)) return [x, y]; } return null; };
        for (let i = 0; i < w / 3; i++) { const ww = some(0.4, 1), hh = some(0.5, 1.1), p = spot(ww, hh, 0.1, 1.7), sheet = rnd() < 0.45, s = rnd() * 90; if (p) front(H, p[0], p[1], 0.012, ww, hh, 0.016, sheet
          ? x => { const c = cos(x / 0.06 * TAU); paint(0.17, 0.16, 0.15); shade(0.65 + 0.35 * c); m.d = 0.012 + 0.008 * c; } : (x, y) => { if (min(x, ww - x, y, hh - y) < 0.09 * noise(x * 9 + s, y * 9, s)) return false; paint(0.23, 0.22, 0.2); shade(0.7 + 0.5 * noise(x * 4 + s, y * 20, s)); }); }
        for (let i = 0; i < w * 0.9; i++) { const ww = some(0.18, 0.42), hh = ww * some(1.25, 1.5), p = spot(ww, hh, 0.7, 2.1), s = rnd() * 90, c = one([[0.42, 0.4, 0.34], [0.4, 0.32, 0.2], [0.36, 0.1, 0.07], [0.12, 0.2, 0.24], [0.4, 0.38, 0.12]]), q = some(0.42, 0.66); if (p) front(H, p[0], p[1], 0.017 + 0.003 * (i % 3), ww, hh, 0.012, (x, y) => { const t = 0.65 * noise(x * 13 + s, y * 13, s) + 0.35 * noise(x * 41, y * 41 + s, 2); if (t > q) { if (t > q + 0.07) return false; paint(0.4, 0.38, 0.34); return; } paint(...c); if (y < hh * 0.55 && (y / 0.02 | 0) % 2 && x > 0.03 && x < ww * (0.4 + 0.5 * hash(y / 0.04 | 0, s | 0))) shade(0.25); else if (y > hh * 0.62 && y < hh * 0.92 && x > ww * 0.12 && x < ww * 0.88) shade(0.4 + noise(x * 22, y * 22, s)); }); }
        for (let i = 0; i < w / 2.6; i++) { const ww = some(0.7, 1.7), hh = ww * some(0.32, 0.5), p = spot(ww, hh, 0.5, 2), ls = word(one(TAGS) + one(TAGS) + (rnd() < 0.6 ? one(TAGS) : ''), ww, hh), c = one([[0.55, 0.52, 0.48], [0.02, 0.02, 0.02], [0.02, 0.02, 0.02], [0.5, 0.06, 0.05], [0.06, 0.3, 0.36], [0.45, 0.33, 0.04]]), s = rnd() * 60, t = some(0.012, 0.028); if (p) front(H, p[0], p[1] - 0.25, 0.024, ww, hh + 0.25, 0.011, (x, y) => { const v = y - 0.25, e = v < -0.02 ? 9 : offLine(ls, x + 0.05 * sin(v * 9 + s) - v * 0.18, v + 0.03 * sin(x * 7 + s)); if (e > t) { const j = floor(x / 0.02), l = 0.25 * hash(j, s | 0) ** 4; if (hash(j, 7, s | 0) > 0.16 || v > hh * 0.3 || v < hh * 0.12 - l) return false; } else if (e > t * 0.6 && rnd() < 0.5) return false; paint(...c); }); }
        // pipes and wires down the front
        for (const x of [0.12, w - 0.14]) if (rnd() < 0.62) { const c = one([metal, rust, pale]), r = some(0.03, 0.055); bar(H.at(x, 0.05, r + 0.03), H.at(x, top, r + 0.03), r, 0.022, () => { c(); if (abs(m.y / 1.4 - round(m.y / 1.4)) < 0.025) shade(0.4); }); }
        for (let i = 0; i < 3; i++) { const y = some(3, 5.5) + i * 0.1; cable(H.at(0, y, 0.04), H.at(w, y + some(-0.2, 0.2), 0.04), some(0.02, 0.2), some(0.007, 0.012)); }
        return H;
      }
      const RUSTY = [0.2, 0.075, 0.045], GREY = [0.2, 0.2, 0.195], SAND = [0.32, 0.26, 0.18], MINT = [0.14, 0.24, 0.21], CREAM = [0.4, 0.36, 0.28], IRON = [0.13, 0.15, 0.16], SEA = [0.07, 0.17, 0.2], TIMBER = [0.13, 0.065, 0.035], OXIDE = [0.24, 0.06, 0.045];
      const meters = (H, a, h) => { for (let i = 0; i < 3; i++) { box(H, a + i * 0.27, h, 0, 0.21, 0.32, 0.13, 0.014, (x, y) => { paint(0.32, 0.32, 0.3); if (m.face === 0 && hypot(x - 0.105, y - 0.2) < 0.07) paint(0.05, 0.05, 0.05); dirt(0.5); }); bar(H.at(a + 0.1 + i * 0.27, h + 0.32, 0.05), H.at(a + 0.1 + i * 0.27, h + 1.6, 0.05), 0.011, 0.015, metal); } };
      const put2 = (F, a, d, yaw = 0) => F.sub(a, 0, d, yaw);
      const pole = (F, a, d) => { const p = F.at(a, 0, d); bar(p, [p[0], 9.3, p[2]], 0.13, 0.02, () => { paint(0.22, 0.215, 0.2); shade(0.7 + 0.5 * noise(m.x * 5, m.y * 2, m.z * 5)); if (m.y < 1.9 && m.y > 1.1) { paint(0.4, 0.3, 0.03); if (((m.y + m.x + m.z) / 0.16 | 0) % 2) paint(0.02, 0.02, 0.02); } }, 0.72); for (const y of [7.6, 8.5]) { const q = F.at(a - 0.8, y, d), r = F.at(a + 0.8, y, d); bar(q, r, 0.045, 0.025, rust); for (const x of [-0.7, -0.35, 0.35, 0.7]) { const i = F.at(a + x, y + 0.05, d); bar(i, [i[0], i[1] + 0.16, i[2]], 0.035, 0.018, pale); } } const t = F.at(a + 0.05, 6.1, d + 0.34); bar(t, [t[0], t[1] + 0.9, t[2]], 0.24, 0.022, metal); return p; };
      function rubbish(F, l) {
        for (let i = 0; i < l * 6; i++) { const a = some(0.2, l), d = 0.12 + 1.5 * rnd() ** 3, G = F.sub(a, 0, d, rnd() * TAU), t = rnd(), s = rnd() * 90;
          if (t < 0.55) { const w = some(0.08, 0.26), h = w * some(0.7, 1.4), c = one([[0.4, 0.38, 0.33], [0.42, 0.4, 0.36], [0.36, 0.25, 0.14], [0.35, 0.08, 0.05], [0.08, 0.16, 0.2]]); flat(G.at(0, 0.012, 0), G.u, neg(G.n), w, h, 0.012, (x, y) => { if (min(x, w - x, y, h - y) < 0.03 * noise(x * 30 + s, y * 30, s)) return false; paint(...c); shade(0.6 + 0.7 * noise(x * 18 + s, y * 18, s)); m.y += 0.05 * noise(x * 11 + s, y * 11, s) ** 2; }); }
          else if (t < 0.7) { const w = some(0.4, 0.8), h = some(0.3, 0.6); flat(G.at(0, 0.02, 0), G.u, neg(G.n), w, h, 0.016, (x, y) => { if (min(x, y) < 0.05 * noise(x * 14, y * 14, s)) return false; paint(0.27, 0.17, 0.09); shade(0.6 + 0.5 * noise(x * 5 + s, y * 5, s)); if (abs(x / w - 0.5) < 0.015) shade(0.4); m.y += 0.04 * noise(x * 4 + s, y * 4, s); }); }
          else if (t < 0.88) { const c = one([[0.4, 0.4, 0.4], [0.45, 0.05, 0.04], [0.05, 0.22, 0.1], [0.4, 0.3, 0.05]]); bar(G.at(0, 0.034, 0), G.at(0.115, 0.034, 0), 0.032, 0.012, () => paint(...c)); }
          else { const c = one([[0.03, 0.09, 0.04], [0.12, 0.05, 0.015], [0.2, 0.22, 0.2]]); bar(G.at(0, 0.036, 0), G.at(0.17, 0.036, 0), 0.034, 0.012, () => paint(...c)); bar(G.at(0.17, 0.036, 0), G.at(0.27, 0.036, 0), 0.015, 0.012, () => paint(...c)); } }
      }
      function bin(F, a, c) { const G = put2(F, a, 0.12, some(-0.08, 0.08)); box(G, 0, 0.1, 0, 0.58, 0.9, 0.62, 0.016, () => { paint(...c); dirt(0.7); }, 'b'); box(G, -0.03, 1.0, -0.03, 0.64, 0.07, 0.7, 0.016, () => { paint(...c); shade(1.3); }, ''); }
      if (O) {
        O.lay({some, one, rnd: () => rnd(), aside: v => { aside = v; }, kind: v => { kind = v; }, m, paint, light, shade, noise, rough, hash, flat, frame, front, box, bar, line, ball, cable, neon, neonWord, lit, blade, lantern, frameOf, hole, glass, aircon, awning, door, shutter, poster, room, shelf, aisles, plant, crate, bag, carton, stool, chair, vending, bicycle, board, house, meters, pole, rubbish, bin, MATS, plain, metal, dark, pale, rust, glows, dirt, neg,
          C: {RED, PINK, TEAL, BLUE, WARM, AMBER, WHITE, COOL, GREEN, VIOLET, RUSTY, GREY, SAND, MINT, CREAM, IRON, SEA, TIMBER, OXIDE}, count: () => n});
        const at = [0, 1, 2].map(k => { let lo = Infinity, hi = -Infinity; for (let i = k; i < n * 3; i += 3) { if (P[i] < lo) lo = P[i]; if (P[i] > hi) hi = P[i]; } const a = floor(lo / VOX) - 2; return [a, floor(hi / VOX) + 3 - a]; });
        return {n, near: n, parts: O.parts, grid: [...at.map(v => v[1]), ...at.map(v => v[0] * VOX)], P: P.slice(0, n * 3), N: N.slice(0, n * 3), A: A.slice(0, n * 3), S: S.slice(0, n), K: K.slice(0, n), shine: Uint32Array.from(shine), shines: Float32Array.from(shines), whose: Uint8Array.from(whose)};
      }
      const {L1, NW, L2, R1, SW, E1} = streetWalls();

      { // left, from the start on: a shuttered shop, a bar with its door, a blank wall with a vending machine, a workshop
        let H = house(L1, 0, 6.2, 10.6, 0.12, ['concrete', GREY], [[0.9, 0.12, 2.9, 2.5], [4.6, 0.14, 0.92, 2.05]], {balcony: true, every: 2.1});
        shutter(H, 0.9, 0.12, 0, 2.9, 2.5, [0.24, 0.25, 0.24], true); door(H, 4.6, 0.14, 0, [0.07, 0.13, 0.12], WARM); meters(H, 5.62 - 0.35, 2.5); poster(H, 0.2, 1.1, 0, 0.5, 0.72); poster(H, 3.95, 1.2, 0, 0.5, 0.7);
        front(H, 0.8, 3.02, 0.13, 3.1, 0.62, 0.015, lit(3.1, 0.62, '大光', false, AMBER, 1.1, WHITE, 5)); box(H, 0.8, 3.02, 0, 3.1, 0.62, 0.12, 0.02, metal, 'kf');
        H = house(L1, 6.2, 5.4, 12.2, 0, ['tile', MINT], [[0.5, 0.14, 0.92, 2.05], [1.9, 1.0, 2.7, 1.45]], {lit: 0.6});
        door(H, 0.5, 0.14, 0, [0.16, 0.03, 0.025], RED); room(H, 1.9, 1.0, 0, 2.7, 1.45, 1.6, plain(0.2, 0.06, 0.05), plain(0.12, 0.06, 0.03), PINK, 5, 1); shelf(H, 2.0, 1.05, -1.55, 2.5, 1.05, 0.25); frameOf(H, 1.9, 1.0, -0.03, 2.7, 1.45, 0.07, 0.08, dark); neonWord(H, 2.35, 1.35, 0.02, 1.8, 0.66, 'BAR', PINK, false, 34);
        awning(H, 1.7, 3.1, 3.1, 0.95, [0.28, 0.03, 0.03], [0.1, 0.02, 0.02]); neon(H, 0.15, 3.32, 0.06, [[0, 0], [5.1, 0]], RED, 24, 0.017); blade(H, 5.0, 3.7, 0.72, 2.9, 'バー', PINK, 1.2, WHITE, 7);
        H = house(L1, 11.6, 5.6, 9.4, 0.2, ['ribbed', IRON], [[3.4, 0.14, 0.92, 2.05]], {lit: 0.35, every: 2.6});
        vending(H, 0.5, 0.03, [0.45, 0.04, 0.035], 3.2); vending(H, 1.62, 0.03, [0.05, 0.12, 0.3], 3.2); door(H, 3.4, 0.14, 0, [0.12, 0.12, 0.12], COOL); poster(H, 2.8, 1.3, 0.01, 0.45, 0.6); poster(H, 4.6, 0.9, 0.01, 0.6, 0.85);
        H = house(L1, 17.2, 5.6, 11.4, 0, ['brick', RUSTY], [[0.8, 0.02, 3.6, 2.6]], {lit: 0.5, balcony: true});
        shutter(H, 0.8, 0.02, 0, 3.6, 2.6, [0.1, 0.16, 0.2], true); neonWord(H, 0.9, 3.05, 0.1, 3.4, 0.78, 'カラオケ', TEAL, false, 34); neon(H, 0.75, 2.98, 0.08, [[0, 0], [3.7, 0], [3.7, 0.95], [0, 0.95], [0, 0]], VIOLET, 20); blade(H, 5.1, 4.3, 0.75, 3.4, 'カラオケ', TEAL, 1.0, WHITE, 6);
        H = house(L1, 22.8, 5.3, 12.6, 0, ['plaster', SAND], [[1.2, 0.14, 0.92, 2.05]], {lit: 0.5}); door(H, 1.2, 0.14, 0, [0.2, 0.13, 0.06], WARM); neon(H, 2.6, 0.9, 0.06, [[0, 0], [0, 2.4]], BLUE, 30, 0.018); neon(H, 2.75, 0.9, 0.06, [[0, 0], [0, 2.4]], PINK, 24, 0.018);
      }
      { // right, seen from the corner back to the start: a noodle kitchen's back, a stairway house, brick, a shop with goods outside
        let H = house(R1, 0, 6, 11.2, 0, ['tile', CREAM], [[1.1, 0.75, 3.4, 1.65]], {lit: 0.6, every: 1.9});
        room(H, 1.1, 0.75, 0, 3.4, 1.65, 2.2, MATS.tile([0.4, 0.38, 0.33]), pale, WARM, 7, 2); shelf(H, 1.2, 0.8, -2.15, 3.2, 1.3, 0.3); box(H, 1.0, 0.68, -0.2, 3.6, 0.07, 0.65, 0.016, MATS.wood([0.3, 0.16, 0.07]), 'k'); frameOf(H, 1.1, 0.75, -0.03, 3.4, 1.65, 0.08, 0.08, MATS.wood(TIMBER));
        for (let i = 0; i < 5; i++) front(H, 1.12 + i * 0.68, 1.88, 0.06, 0.64, 0.52, 0.013, (x, y) => { paint(0.03, 0.06, 0.18); m.d = 0.02 * sin(x * 16 + i); const c = hypot(x - 0.32, y - 0.24); if (c < 0.15 && c > 0.115) paint(0.6, 0.6, 0.55); });               // the short curtain over the counter
        for (let i = 0; i < 4; i++) stool(H.at(1.5 + i * 0.85, 0, 0.8).map((v, k) => k === 1 ? 0 : v), [0.4, 0.05, 0.035]); for (let i = 0; i < 3; i++) lantern(H.at(0.5 + i * 2.45, 2.95, 0.42), 0.17, 0.44, RED, 4.2, '丼'); blade(H, 5.5, 3.6, 0.8, 3.6, 'ラーメン', RED, 1.7, WHITE, 8);
        H = house(R1, 6, 4.4, 9.2, 0.25, ['wood', TIMBER], [[0.5, 0.14, 0.92, 2.05], [2.0, 0.9, 1.8, 1.4]], {lit: 0.8, every: 2.2}); door(H, 0.5, 0.14, 0, [0.14, 0.07, 0.035], WARM); front(H, 2, 0.9, -0.1, 1.8, 1.4, 0.015, (x, y) => { paint(0.3, 0.25, 0.18); const g = abs(x / 0.225 - round(x / 0.225)) < 0.06 || abs(y / 0.28 - round(y / 0.28)) < 0.05; if (g) paint(0.06, 0.03, 0.015); else light(WARM, 1.3 * (0.8 + 0.4 * noise(x, y, 3))); }); hole(H, 2, 0.9, 0, 1.8, 1.4, 0.1, MATS.wood(TIMBER)); lantern(H.at(1.75, 2.6, 0.35), 0.15, 0.6, AMBER, 4.5, '酒'); poster(H, 3.9, 1.2, 0, 0.4, 0.6);
        H = house(R1, 10.4, 7, 12.8, 0, ['brick', OXIDE], [[1.0, 0.12, 2.6, 2.45], [5.3, 0.14, 0.92, 2.05]], {lit: 0.45, balcony: true}); shutter(H, 1, 0.12, 0, 2.6, 2.45, [0.3, 0.28, 0.24], false); door(H, 5.3, 0.14, 0, [0.03, 0.08, 0.13], TEAL); front(H, 0.9, 3.05, 0.15, 2.8, 0.6, 0.015, lit(2.8, 0.6, 'スナック', false, TEAL, 0.9, WHITE, 5)); box(H, 0.9, 3.05, 0, 2.8, 0.6, 0.14, 0.02, metal, 'kf'); blade(H, 4.3, 3.9, 0.7, 2.6, 'ホテル', BLUE, 1.1, WHITE, 7); neon(H, 4.75, 0.35, 0.05, [[0, 0], [0, 2.5]], RED, 26, 0.018); meters(H, 6.25 - 0.4, 2.6); poster(H, 3.9, 0.9, 0, 0.55, 0.8);
        H = house(R1, 17.4, 6.5, 10, 0.1, ['plaster', SEA], [[0.7, 0.05, 3.9, 2.55]], {lit: 0.55, every: 2.1});
        room(H, 0.7, 0.05, 0, 3.9, 2.55, 2.4, plain(0.4, 0.4, 0.36), MATS.tile([0.32, 0.32, 0.3]), COOL, 6, 2); shelf(H, 0.8, 0.1, -2.35, 3.7, 2.0, 0.35); aisles(H, 0.7, 0.05, 3.9, 2.4, 1.9); shelf(H, 1.7, 0.07, -1.35, 1.9, 1.1, 0.4); awning(H, 0.5, 3.12, 4.3, 1.05, [0.04, 0.16, 0.12], [0.4, 0.38, 0.32]); neonWord(H, 5.0, 1.55, 0.06, 1.2, 0.36, 'OPEN', GREEN, false, 26); blade(H, 5.6, 3.5, 0.65, 1.3, '酒', GREEN, 0.9, WHITE, 6);
        for (let i = 0; i < 3; i++) { crate(H.sub(0.9 + i * 0.62, 0, 0.25), 0, one([[0.35, 0.05, 0.03], [0.05, 0.15, 0.35], [0.4, 0.28, 0.04]])); if (i < 2) crate(H.sub(0.95 + i * 0.6, 0, 0.27), 0.31, one([[0.35, 0.05, 0.03], [0.05, 0.15, 0.35], [0.4, 0.28, 0.04]])); }
      }
      { // the far wall of the first stretch: the corner shop the whole street looks at, then a long wall of the side street
        let H = house(NW, 0, 4.7, 11.8, 0, ['tile', [0.3, 0.12, 0.09]], [[0.35, 0.06, 4.0, 2.5]], {lit: 0.7, every: 1.55, ww: 0.95});
        room(H, 0.35, 0.06, 0, 4, 2.5, 2.6, plain(0.42, 0.42, 0.38), MATS.tile([0.4, 0.4, 0.38]), WHITE, 9, 3); shelf(H, 0.45, 0.1, -2.55, 3.8, 2.1, 0.35); aisles(H, 0.35, 0.06, 4, 2.6, 2); for (const x of [0.75, 2.75]) shelf(H, x, 0.08, -1.55, 0.95, 1.15, 0.4); box(H, 1.95, 0.06, -0.75, 0.55, 0.95, 0.5, 0.018, plain(0.4, 0.1, 0.06));
        front(H, 0.15, 2.78, 0.2, 4.4, 0.95, 0.014, lit(4.4, 0.95, '酒ラーメン丼', false, RED, 1.9, WHITE, 9)); box(H, 0.15, 2.78, 0, 4.4, 0.95, 0.19, 0.02, metal, 'kf'); neon(H, 0.1, 2.7, 0.24, [[0, 0], [4.5, 0]], AMBER, 26, 0.016); for (const x of [0.4, 4.3]) lantern(H.at(x, 2.55, 0.35), 0.15, 0.4, RED, 4.2, '酒');
        for (let i = 0; i < 2; i++) crate(H.sub(0.45 + i * 0.6, 0, 0.12), 0, [0.4, 0.28, 0.04]); plant(H.at(4.45, 0, 0.35), 0.65);
        H = house(NW, 4.7, 4.2, 9.6, 0.15, ['ribbed', [0.16, 0.1, 0.08]], [[2.6, 0.14, 0.92, 2.05]], {lit: 0.4}); door(H, 2.6, 0.14, 0, [0.1, 0.1, 0.11], WARM); poster(H, 0.5, 1, 0.01, 0.6, 0.85); poster(H, 1.2, 1.05, 0.01, 0.6, 0.85); poster(H, 1.85, 0.95, 0.01, 0.5, 0.75); neon(H, 0.3, 2.9, 0.06, [[0, 0], [2, 0]], VIOLET, 28, 0.017);
        H = house(NW, 8.9, 4.14, 12, 0, ['concrete', GREY], [], {lit: 0.6}); neonWord(H, 0.7, 1.4, 0.07, 2.6, 1.3, '水月', BLUE, false, 38);
      }
      { // the side street's other wall
        let H = house(SW, 0, 4.4, 10.4, 0, ['plaster', CREAM], [[1.6, 0.12, 2.3, 2.4]], {lit: 0.5}); shutter(H, 1.6, 0.12, 0, 2.3, 2.4, [0.2, 0.1, 0.09], true);
        H = house(SW, 4.4, 4.3, 12.4, 0.18, ['concrete', [0.16, 0.17, 0.18]], [[1.0, 0.14, 0.92, 2.05]], {lit: 0.55, balcony: true}); door(H, 1, 0.14, 0, [0.12, 0.03, 0.03], TEAL); vending(H, 2.4, 0.03, [0.4, 0.4, 0.4], 2.8); blade(H, 0.45, 3.4, 0.7, 2.2, '中光', AMBER, 1.4, WHITE, 6);
        H = house(SW, 8.7, 4.34, 9.8, 0, ['brick', [0.15, 0.09, 0.07]], [[0.9, 0.9, 2.1, 1.35]], {lit: 0.5}); front(H, 0.9, 0.9, -0.12, 2.1, 1.35, 0.016, glass(2.1, 1.35, 1.3, TEAL, 5)); hole(H, 0.9, 0.9, 0, 2.1, 1.35, 0.12, metal); frameOf(H, 0.9, 0.9, -0.02, 2.1, 1.35, 0.06, 0.06, dark); 
      }
      { // after the second corner, right: the grill at the end of the side street, then on to the next repeat (a runs back from there)
        let H = house(E1, 19.6, 4.5, 11.6, 0, ['wood', [0.17, 0.075, 0.035]], [[0.4, 0.75, 3.7, 1.75]], {lit: 0.8, every: 1.5, ww: 0.9});
        room(H, 0.4, 0.75, 0, 3.7, 1.75, 2.4, MATS.wood([0.35, 0.18, 0.08]), pale, AMBER, 9, 2); shelf(H, 0.5, 0.95, -2.35, 3.5, 1.35, 0.3); box(H, 0.3, 0.66, -0.25, 3.9, 0.08, 0.75, 0.016, MATS.wood([0.4, 0.2, 0.08]), 'k'); for (let i = 0; i < 4; i++) stool(H.at(0.8 + i * 0.95, 0, 0.85), [0.12, 0.06, 0.03]);
        front(H, 0.3, 2.72, 0.16, 3.9, 0.85, 0.014, lit(3.9, 0.85, '串大光', false, [1, 0.62, 0.25], 1.7, RED, 5)); box(H, 0.3, 2.72, 0, 3.9, 0.85, 0.15, 0.02, metal, 'kf'); for (let i = 0; i < 5; i++) lantern(H.at(0.45 + i * 0.9, 2.62, 0.5), 0.14, 0.38, one([RED, AMBER]), 4.4, '串');
        for (let i = 0; i < 6; i++) front(H, 0.42 + i * 0.61, 2.0, 0.05, 0.58, 0.48, 0.013, (x, y) => { paint(0.32, 0.03, 0.02); m.d = 0.02 * sin(x * 15 + i); if (abs(x - 0.29) < 0.02 && abs(y - 0.24) < 0.14 || abs(y - 0.26) < 0.02 && abs(x - 0.29) < 0.12) paint(0.6, 0.55, 0.5); });
        H = house(E1, 13.2, 6.4, 9.8, 0.15, ['concrete', GREY], [[0.8, 0.12, 2.8, 2.45], [4.7, 0.14, 0.92, 2.05]], {lit: 0.4, balcony: true}); shutter(H, 0.8, 0.12, 0, 2.8, 2.45, [0.1, 0.18, 0.15], true); door(H, 4.7, 0.14, 0, [0.15, 0.1, 0.05], WARM); blade(H, 4.2, 3.6, 0.75, 2.8, 'スナック', VIOLET, 1.3, WHITE, 6); poster(H, 3.85, 1.1, 0, 0.55, 0.8); neon(H, 0.6, 2.98, 0.08, [[0, 0], [3.2, 0]], TEAL, 24, 0.017);
        H = house(E1, 6.4, 6.8, 12.4, 0, ['tile', [0.1, 0.13, 0.17]], [[1.1, 0.9, 3.2, 1.6], [5.4, 0.14, 0.92, 2.05]], {lit: 0.6}); room(H, 1.1, 0.9, 0, 3.2, 1.6, 1.7, plain(0.1, 0.12, 0.25), dark, BLUE, 7, 1); shelf(H, 1.2, 0.95, -1.65, 3, 1.15, 0.25); frameOf(H, 1.1, 0.9, -0.03, 3.2, 1.6, 0.07, 0.08, metal); door(H, 5.4, 0.14, 0, [0.04, 0.04, 0.05], BLUE); neonWord(H, 1.5, 1.35, 0.03, 2.4, 0.8, '水月', COOL, false, 26); front(H, 1, 2.85, 0.13, 3.4, 0.55, 0.015, lit(3.4, 0.55, 'HOTEL', false, BLUE, 1.3, WHITE, 6)); box(H, 1, 2.85, 0, 3.4, 0.55, 0.12, 0.02, metal, 'kf');
        H = house(E1, 0, 6.4, 10.2, 0.1, ['ribbed', [0.1, 0.13, 0.12]], [[3.6, 0.12, 2.2, 2.4]], {lit: 0.4, every: 2.1}); shutter(H, 3.6, 0.12, 0, 2.2, 2.4, [0.26, 0.24, 0.2], false); poster(H, 2.8, 1, 0.01, 0.6, 0.85); meters(H, 1.2, 1.3);
      }
      { // after the second corner, left
        let H = house(L2, 0, 5.2, 10.8, 0, ['brick', RUSTY], [[1.4, 0.05, 2.9, 2.45]], {lit: 0.55, every: 1.7}); room(H, 1.4, 0.05, 0, 2.9, 2.45, 2.2, MATS.tile([0.36, 0.38, 0.34]), MATS.tile([0.3, 0.28, 0.28]), [0.62, 1, 0.72], 6, 2); for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) box(H, 1.6 + i * 0.9, 0.05 + j * 0.95, -2.1, 0.75, 0.88, 0.65, 0.017, (x, y) => { paint(0.6, 0.6, 0.6); if (m.face === 0) { const r = hypot(x - 0.375, y - 0.4); if (r < 0.26) paint(0.02, 0.025, 0.04); else if (r < 0.31) paint(0.3, 0.3, 0.32); if (y > 0.76 && x > 0.5) light(GREEN, 1.6); } }); /* a launderette */ neonWord(H, 1.5, 2.62, 0.08, 2.7, 0.6, '24H', AMBER, false, 32); blade(H, 0.7, 3.5, 0.75, 2.4, '日本', RED, 1.5, WHITE, 7);
        H = house(L2, 5.2, 5, 12.6, 0.2, ['plaster', MINT], [[0.8, 0.14, 0.92, 2.05], [2.4, 0.95, 1.9, 1.35]], {lit: 0.5, balcony: true}); door(H, 0.8, 0.14, 0, [0.2, 0.05, 0.03], AMBER); front(H, 2.4, 0.95, -0.12, 1.9, 1.35, 0.016, glass(1.9, 1.35, 1.4, WARM, 11)); hole(H, 2.4, 0.95, 0, 1.9, 1.35, 0.12, metal); frameOf(H, 2.4, 0.95, -0.02, 1.9, 1.35, 0.06, 0.06, pale);
        H = house(L2, 10.2, 5.2, 9.2, 0, ['wood', TIMBER], [[1.0, 0.12, 3, 2.4]], {lit: 0.6}); shutter(H, 1, 0.12, 0, 3, 2.4, [0.16, 0.09, 0.05], true); front(H, 0.9, 2.95, 0.13, 3.2, 0.6, 0.015, lit(3.2, 0.6, '月光', false, AMBER, 1.1, WHITE, 5)); box(H, 0.9, 2.95, 0, 3.2, 0.6, 0.12, 0.02, metal, 'kf');
        H = house(L2, 15.4, LEN + TURN - W - 15.4, 11, 0.1, ['concrete', [0.18, 0.17, 0.16]], [[1.4, 0.14, 0.92, 2.05]], {lit: 0.5}); door(H, 1.4, 0.14, 0, [0.06, 0.1, 0.16], TEAL); poster(H, 2.6, 1, 0, 0.6, 0.85);
      }

      // ---------------------------------------------------------------- what stands about
      chair(put2(R1, 21.3 - 3.2, 1.0 - 0.35, 0.5), [0.42, 0.4, 0.36]); chair(put2(R1, 17.0, 0.35, -0.35), [0.4, 0.36, 0.28]);
      for (const [F, a, d] of [[L1, 4.3, 0.42], [L1, 4.0, 0.5], [L1, 16.6, 0.5], [L1, 16.1, 0.4], [L1, 16.35, 0.78], [SW, 1.0, 0.4], [SW, 0.6, 0.55], [NW, 9.7, 0.4], [E1, 2.3, 0.5], [E1, 1.8, 0.4], [L2, 14.4, 0.4], [L2, 14.8, 0.55]]) bag(F.at(a, 0, d), some(0.24, 0.36));
      for (const [F, a, d, s] of [[L1, 0.35, 0.42, 0.7], [L1, 11.2, 0.3, 0.6], [L1, 24.9, 0.35, 0.7], [L1, 25.4, 0.4, 0.5], [R1, 10.2, 0.5, 0.6], [R1, 14.6, 0.3, 0.7], [E1, 19.3, 0.5, 0.7], [L2, 6.8, 0.5, 0.6], [L2, 9.9, 0.45, 0.75], [E1, 11.2, 0.3, 0.6]]) plant(F.at(a, 0, d), s);
      for (const [F, a, d, y] of [[L1, 17.4, 0.12, 0.05], [SW, 9.2, 0.15, -0.06], [E1, 13.6, 0.35, 0.08], [L2, 10.5, 0.15, 0]]) { const c = one([[0.35, 0.05, 0.03], [0.05, 0.15, 0.35], [0.4, 0.28, 0.04], [0.05, 0.2, 0.1]]); crate(put2(F, a, d, y), 0, c); crate(put2(F, a + 0.02, d, y - 0.05), 0.31, c); if (rnd() < 0.6) crate(put2(F, a, d + 0.01, y + 0.06), 0.62, c); }
      for (const [F, a, d, y, w, h, e] of [[L1, 19, 0.1, 0.1, 0.5, 0.35, 0.4], [L1, 19.05, 0.12, 0, 0.42, 0.3, 0.35], [NW, 5.2, 0.35, -0.1, 0.6, 0.45, 0.4], [E1, 8.9, 0.1, 0.12, 0.55, 0.4, 0.4], [R1, 5.6, 0.12, 0.05, 0.5, 0.5, 0.38], [L2, 5.7, 0.35, 0.1, 0.5, 0.36, 0.4]]) carton(put2(F, a, d, y), w, h, e, a === 19.05 ? 0.36 : 0);
      bicycle(put2(L1, 9.3, 0.42, 0.04)); bicycle(put2(SW, 9.8, 0.4, -0.05)); bicycle(put2(E1, 6.6, 0.4, 0.05)); board(put2(R1, 0.35, 0.75, 0.5), [0.7, 0.65, 0.5], '丼'); board(put2(E1, 18.7, 0.9, -0.4), [0.7, 0.5, 0.2], '串'); board(put2(L1, 8.0, 0.55, 0.3), [0.7, 0.3, 0.45], '酒');
      // rubbish, most of it blown against the walls: paper, flattened boxes, tins and bottles; and a few more sacks
      for (const [F, l] of [[L1, 27], [R1, 23], [NW, 12], [SW, 12], [L2, 19], [E1, 23]]) rubbish(F, l);
      for (const [F, a, d] of [[R1, 14.9, 0.45], [R1, 14.55, 0.7], [R1, 14.4, 0.35], [E1, 5.9, 0.4], [E1, 5.5, 0.6], [L2, 5.0, 0.45], [L2, 3.6, 0.6], [L1, 13.9 + 1.2, 0.45], [L1, 15.4, 0.75]]) bag(F.at(a, 0, d), some(0.26, 0.42));
      // two bins and a pole with its transformer
      for (const [F, a, c] of [[R1, 15.9, [0.03, 0.08, 0.05]], [R1, 15.2, [0.04, 0.05, 0.08]], [L2, 3.9 + 0.7, [0.03, 0.08, 0.05]]]) bin(F, a, c);
      const pa = pole(L1, 10.9, 0.32), pb = pole(R1, 14.9 - 11.6, 0.3), pc = pole(L2, 10, 0.3), pd = pole(SW, 6.4 - 2.3, 0.32);
      for (const [p, q] of [[pa, pb], [pb, pd], [pd, pc]]) for (let i = 0; i < 7; i++) cable([p[0] + some(-0.3, 0.3), 7.6 + some(-1.7, 1), p[2] + some(-0.3, 0.3)], [q[0] + some(-0.3, 0.3), 7.6 + some(-1.7, 1), q[2] + some(-0.3, 0.3)], some(0.3, 1.1), some(0.008, 0.014));
      // wires from wall to wall, and lanterns on two of the stretches
      const over = (z0, z1, x, k) => { for (let i = 0; i < k; i++) { const z = some(z0, z1), y = some(3.9, 8.5); cable([x - W, y, z], [x + W, y + some(-0.8, 0.8), clamp(z + some(-2.5, 2.5), z1, z0)], some(0.15, 0.7), some(0.006, 0.011)); } };
      over(-1.5, -23, 0, 34); over(-29, -46.5, JOG, 26); for (let i = 0; i < 14; i++) { const x = some(2.6, 10.4), y = some(4, 8); cable([x, y, TURN + W], [x + some(-2, 2), y + some(-0.6, 0.6), TURN - W], some(0.2, 0.7), 0.009); }
      for (const [z, x, y] of [[-30.5, JOG, 4.2], [-33.5, JOG, 4.4], [-36.5, JOG, 4.3], [-39.5, JOG, 4.5], [-42.5, JOG, 4.3], [-9.6, 0, 4.9], [-21, 0, 4.7]]) { cable([x - W, y + 0.25, z], [x + W, y + 0.25, z], 0.3, 0.009); for (let i = 0; i < 4; i++) { const t = (i + 0.5) / 4; lantern([x - W + 2 * W * t, y + 0.25 - 0.3 * 4 * t * (1 - t) - 0.1, z], 0.15, 0.36, i % 2 ? AMBER : RED, 3.6, i % 2 ? '月' : '大'); } }

      // ---------------------------------------------------------------- far off: the night sky over a city, and its towers
      const near = n, DUSK = [[0.05, 0.03, 0.045], [0.012, 0.024, 0.045]];
      const far = (dir, r, s, c) => { if (n === cap) grow(); const i = n * 3; for (let k = 0; k < 3; k++) { P[i + k] = dir[k] * r + (k === 1 ? 1.6 : 0); N[i + k] = -dir[k] * 127; A[i + k] = 255 * sqrt(clamp(c[k], 0, 1)); } S[n] = s; K[n] = 8; n++; };
      for (let i = 0, k = 26000; i < k; i++) { const y = 1 - 1.12 * (i + 0.5) / k, q = sqrt(max(0, 1 - y * y)), w = i * 2.39996, d = [cos(w) * q, y, sin(w) * q], t = step(-0.05, 0.75, y), v = 0.75 + 0.5 * rough(d[0] + 5, d[1] * 2, d[2] + 5, 2.6); far(d, 900, 14, DUSK[0].map((c, j) => mix(c, DUSK[1][j], sqrt(t)) * v)); }
      for (let b = 0; b < 26; b++) { const w = b / 26 * TAU + some(-0.08, 0.08), dist = some(520, 640), ww = some(50, 95), hh = some(150, 420), c = [cos(w), sin(w)], t = [-c[1], c[0]], hue = one([WARM, COOL, TEAL, WHITE]), dens = some(0.25, 0.6), cols = floor(ww / 7), rows = floor(hh / 7);
        for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) for (let e = 0; e < 2; e++) { const x = (i + 0.5 + (e - 0.5) * 0.5 - cols / 2) * 7, y = (j + 0.5) * 7, p = [c[0] * dist + t[0] * x, y, c[1] * dist + t[1] * x], l = hypot(...p), on = hash(i, j, b) < dens && j % 9, k = on && e ? some(0.08, 0.3) : 0.02; far(p.map(v => v / l), l, on && e ? 1.7 : 4, on && e ? hue.map(v => v * k) : [0.014, 0.02, 0.03]); } }
      return {n, near, P: P.slice(0, n * 3), N: N.slice(0, n * 3), A: A.slice(0, n * 3), S: S.slice(0, n), K: K.slice(0, n), shine: Uint32Array.from(shine), shines: Float32Array.from(shines), whose: Uint8Array.from(whose), noise};
    }

    // ---------------------------------------------------------------- the light
    /* The place as a grid of small cubes, full or empty, for rays to run through; and for every cube and side of it that has surface, a patch that holds its light. */
    const WIDE = 1200000000;
    function prepare(B) {
      if (O) own(B.grid);
      const {near, P, N, A, S, K, shine, shines, whose} = B, bits = new Uint32Array(Math.ceil(NX * NY * NZ / 32)), size = O ? 1 << 23 : 1 << 21, keys = new Int32Array(size).fill(-1), slot = new Int32Array(size), of = new Int32Array(near), z0 = Z0, SH = Math.clz32(size) + 1;
      let k = 0, cap = 1 << 18, sum = new Float32Array(cap * 10);
      const N3 = [0, 0, 0], alias = [], side = (i, M = N) => { const a = M[i], b = M[i + 1], c = M[i + 2], x = abs(a), y = abs(b), z = abs(c); return x >= y && x >= z ? (a > 0 ? 0 : 1) : y >= z ? (b > 0 ? 2 : 3) : c > 0 ? 4 : 5; };
      for (let i = 0; i < near; i++) {
        const o = i * 3; let ix = floor((P[o] - X0) / VOX), iy = floor((P[o + 1] - Y0) / VOX), iz = floor((P[o + 2] - z0) / VOX); if (O) {} else if (iz < 0) { iz += NZ; ix -= JOG / VOX; } else if (iz >= NZ) { iz -= NZ; ix += JOG / VOX; } ix = round(ix); if (iy < 0) iy = 0;
        if (ix < 0 || ix >= NX || iy >= NY || iz < 0 || iz >= NZ) { of[i] = -1; continue; } const v = ix + NX * (iy + NY * iz); if (!(K[i] & 2)) bits[v >> 5] |= 1 << (v & 31);
        // (what is only ever seen from far off, kind 16, takes its light in patches three times as wide)
        const far = K[i] & 16, fineKey = v * 6 + side(o), key = far ? WIDE + (ix - ix % 3 + NX * (iy - iy % 3 + NY * (iz - iz % 3))) * 6 + side(o) : fineKey; let h = Math.imul(key, 0x9e3779b1) >>> SH; while (keys[h] !== -1 && keys[h] !== key) h = h + 1 & size - 1;
        if (keys[h] === -1) { keys[h] = key; slot[h] = k++; if (k > cap) { cap *= 2; const s = new Float32Array(cap * 10); s.set(sum); sum = s; } }
        const c = slot[h], q = c * 10; of[i] = c; sum[q] += P[o]; sum[q + 1] += P[o + 1]; sum[q + 2] += P[o + 2]; for (let j = 0; j < 3; j++) { sum[q + 3 + j] += N[o + j]; sum[q + 6 + j] += (A[o + j] / 255) ** 2; } sum[q + 9]++;
        if (far) { h = Math.imul(fineKey, 0x9e3779b1) >>> SH; while (keys[h] !== -1 && keys[h] !== fineKey) h = h + 1 & size - 1; if (keys[h] === -1) { keys[h] = fineKey; slot[h] = c; alias.push(h); } }
      }
      // the pieces of it that go on past its ends stop light too, and show the light of the patches they are copies of
      if (O) for (const T of O.copies) for (let i = 0; i < near; i++) {
        const o = i * 3, q = O.moved(T, P[o], P[o + 1], P[o + 2], 1); if (!O.by(q)) continue; const ix = floor((q[0] - X0) / VOX), iy = floor((q[1] - Y0) / VOX), iz = floor((q[2] - z0) / VOX); if (ix < 0 || iy < 0 || iz < 0 || ix >= NX || iy >= NY || iz >= NZ) continue;
        const v = ix + NX * (iy + NY * iz), d = O.moved(T, N[o], N[o + 1], N[o + 2], 0); if (!(K[i] & 2)) bits[v >> 5] |= 1 << (v & 31); N3[0] = d[0]; N3[1] = d[1]; N3[2] = d[2];
        const key = v * 6 + side(0, N3); let h = Math.imul(key, 0x9e3779b1) >>> SH; while (keys[h] !== -1 && keys[h] !== key) h = h + 1 & size - 1; if (keys[h] === -1) { keys[h] = key; slot[h] = of[i]; alias.push(h); } }
      const cells = new Float32Array(k * 9); for (let c = 0; c < k; c++) { const q = c * 10, e = c * 9, w = 1 / sum[q + 9], l = hypot(sum[q + 3], sum[q + 4], sum[q + 5]) || 1; for (let j = 0; j < 3; j++) { cells[e + j] = sum[q + j] * w; cells[e + 3 + j] = sum[q + 3 + j] / l; cells[e + 6 + j] = sum[q + 6 + j] * w; } }
      // the lamps: whatever shines, gathered into pieces of about 20 cm, and those into pieces of about 90 cm for looking at from farther off
      const gather = (add, put) => { const m = new Map(); add((key, x, y, z, a, b, c, r, g, bl, f, who) => { let l = m.get(key); if (!l) { m.set(key, l = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]); l.whose = {}; } l.whose[who] = (l.whose[who] || 0) + f; l[0] += x * f; l[1] += y * f; l[2] += z * f; l[3] += a * f; l[4] += b * f; l[5] += c * f; l[6] += r; l[7] += g; l[8] += bl; l[9] += f; });
        for (const [key, l] of m) { const f = l[9], d = hypot(l[3], l[4], l[5]) / f, w = d > 1e-3 ? 1 / f / d : 0; put(key, [l[0] / f, l[1] / f, l[2] / f, l[3] * w, l[4] * w, l[5] * w, d, l[6], l[7], l[8]], +Object.keys(l.whose).reduce((a, b) => l.whose[b] > l.whose[a] ? b : a)); } };      // (a piece goes with the sign that gives most of it)
      const at = (x, y, z, s) => floor(x / s) + ',' + floor(y / s) + ',' + floor(z / s), fine = [], wide = [], fineWhose = [], wideWhose = [], inside = new Map();
      gather(add => { for (let j = 0; j < shine.length; j++) { const i = shine[j], o = i * 3, bead = K[i] & 4, ar = S[i] * S[i] * (bead ? 1.6 : 1), r = shines[j * 3] * ar, g = shines[j * 3 + 1] * ar, b = shines[j * 3 + 2] * ar; add(at(P[o], P[o + 1], P[o + 2], 0.22), P[o], P[o + 1], P[o + 2], bead ? 0 : N[o] / 127, bead ? 0 : N[o + 1] / 127, bead ? 0 : N[o + 2] / 127, r, g, b, r + g + b, whose[j]); } },
        (key, l, who) => { l.who = who; const g = at(l[0], l[1], l[2], 0.9); if (!inside.has(g)) inside.set(g, []); inside.get(g).push(l); });
      gather(add => { for (const [key, ls] of inside) for (const l of ls) add(key, l[0], l[1], l[2], l[3] * l[6], l[4] * l[6], l[5] * l[6], l[7], l[8], l[9], l[7] + l[8] + l[9], l.who); },
        (key, l, who) => { const ls = inside.get(key); if (O) { for (const T of [null, ...O.copies]) { const go = q => T ? [...O.moved(T, q[0], q[1], q[2], 1), ...O.moved(T, q[3], q[4], q[5], 0), ...q.slice(6)] : q, c = go(l); if (T && !O.by(c)) continue; const from = fine.length / 10; for (const q of ls) { fine.push(...go(q)); fineWhose.push(q.who); } wide.push(...c, from, ls.length); wideWhose.push(who); } return; } for (const [dx, dz] of [[0, 0], [JOG, -LEN], [-JOG, LEN]]) { if (l[2] + dz < -LEN - 11 || l[2] + dz > 11) continue; const from = fine.length / 10; for (const q of ls) { fine.push(q[0] + dx, q[1], q[2] + dz, ...q.slice(3)); fineWhose.push(q.who); } wideWhose.push(who); wide.push(l[0] + dx, l[1], l[2] + dz, ...l.slice(3), from, ls.length); } });
      const lamps = Float32Array.from(fine), groups = Float32Array.from(wide);
      return {k, bits, keys, slot, cells, lamps, groups, lampWho: Uint8Array.from(fineWhose), groupWho: Uint8Array.from(wideWhose), of, alias: Int32Array.from(alias), grid: B.grid};
    }
    // a ray from p along d, at most far: the patch it meets, -1 for the sky, -2 for nothing in the way
    function rays(G) {
      if (O) own(G.grid); const {bits, keys, slot} = G, size = keys.length, JV = round(JOG / VOX); let hitKey = 0;
      const SH = Math.clz32(size) + 1, cellAt = key => { let h = Math.imul(key, 0x9e3779b1) >>> SH; for (;;) { const q = keys[h]; if (q === key) return slot[h]; if (q === -1) return -1; h = h + 1 & size - 1; } };
      function cast(px, py, pz, dx, dy, dz, far) {
        let x = (px - X0) / VOX, y = (py - Y0) / VOX, z = (pz - Z0) / VOX, ix = floor(x), iy = floor(y), iz = floor(z); const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, ex = abs(1 / dx), ey = abs(1 / dy), ez = abs(1 / dz), end = far / VOX;
        let tx = (dx > 0 ? ix + 1 - x : x - ix) * ex, ty = (dy > 0 ? iy + 1 - y : y - iy) * ey, tz = (dz > 0 ? iz + 1 - z : z - iz) * ez, t = 0, f = 0; if (O) {} else if (iz < 0) { iz += NZ; ix -= JV; } else if (iz >= NZ) { iz -= NZ; ix += JV; }
        for (let c = 0; c < 900; c++) {
          if (tx < ty && tx < tz) { t = tx; tx += ex; ix += sx; f = sx > 0 ? 1 : 0; } else if (ty < tz) { t = ty; ty += ey; iy += sy; f = sy > 0 ? 3 : 2; } else { t = tz; tz += ez; iz += sz; f = sz > 0 ? 5 : 4; if (O) {} else if (iz < 0) { iz += NZ; ix -= JV; } else if (iz >= NZ) { iz -= NZ; ix += JV; } }
          if (t > end) return -2; if (O && (ix < 0 || iy < 0 || iz < 0 || ix >= NX || iy >= NY || iz >= NZ)) return -1; if (iy >= NY) return -1; if (iy < 0 || ix < 0 || ix >= NX) return dy > 0.1 ? -1 : -3; const v = ix + NX * (iy + NY * iz); if (bits[v >> 5] >>> (v & 31) & 1) { hitKey = v * 6; const e = cellAt(hitKey + f); if (e >= 0) return e; for (let q = 0; q < 6; q++) { const g = cellAt(hitKey + q); if (g >= 0) return g; } return -3; }
        }
        return -3;
      }
      return {cast, cellAt};
    }
    /* straight from the lamps to the patches lo..hi: the strongest are looked at one by one, the rest are taken to be as visible as those were. Seven numbers a patch:
       its light, and how much of that comes from the two signs that give it most (number, amount, twice). The third one's amount is taken off both, so that nowhere an
       edge shows where another sign becomes one of the two */
    function direct(G, lo, hi, looks, air) {
      const {lamps, groups, lampWho, groupWho} = G, cells = air || G.cells, off = air ? 0 : 0.13, {cast} = rays(G), out = new Float32Array((hi - lo) * 7), by = new Float32Array(256), some = [], top = new Int32Array(looks), blocks = new Map(); rnd = dice(lo + 1);
      // for a block of 80 cm: what to look at from there, near groups piece by piece
      const from = (x, y, z) => { const a = floor(x / 0.8), b = floor(y / 0.8), c = floor(z / 0.8), key = a + ',' + b + ',' + c; let l = blocks.get(key); if (l) return l; const v = [], who = []; for (let i = 0; i < groups.length; i += 12) { const d = hypot(groups[i] - (a + 0.5) * 0.8, groups[i + 1] - (b + 0.5) * 0.8, groups[i + 2] - (c + 0.5) * 0.8); if (d > 11 || d > 4 && (groups[i + 7] + groups[i + 8] + groups[i + 9]) / (d * d) < 4e-4) continue; if (d > 2.4) { who.push(groupWho[i / 12]); for (let j = 0; j < 10; j++) v.push(groups[i + j]); } else for (let j = groups[i + 10] * 10, e = j + groups[i + 11] * 10; j < e; j++) { if (j % 10 === 0) who.push(lampWho[j / 10]); v.push(lamps[j]); } }
        l = {k: v.length / 10, who, v: Float32Array.from(v), w: new Float32Array(v.length / 10)}; blocks.set(key, l); return l; };
      for (let c = lo; c < hi; c++) {
        const e = c * 9, nx = cells[e + 3], ny = cells[e + 4], nz = cells[e + 5], x = cells[e] + nx * off, y = cells[e + 1] + ny * off, z = cells[e + 2] + nz * off, {k, v: q, w, who} = from(x, y, z); let all = 0, m = 0;
        for (let i = 0; i < k; i++) {
          const l = i * 10, a = q[l] - x, b = q[l + 1] - y, d = q[l + 2] - z, r2 = a * a + b * b + d * d, cs = air ? 0.35 * sqrt(r2) : a * nx + b * ny + d * nz; w[i] = 0; if (cs <= 0) continue; const one = q[l + 6], o = 0.25 * (1 - one) + one * max(0, -(a * q[l + 3] + b * q[l + 4] + d * q[l + 5]) / sqrt(r2)); if (o <= 0) continue;
          const v = cs * o / (sqrt(r2) * max(r2, air ? 0.09 : 0.02)) * (q[l + 7] + q[l + 8] + q[l + 9]); w[i] = v; all += v;
          if (m === looks && w[top[m - 1]] >= v) continue; let j = m < looks ? m++ : m - 1; while (j > 0 && w[top[j - 1]] < v) { top[j] = top[j - 1]; j--; } top[j] = i;                                                       // keep the strongest few, in order
        }
        let seen = 0, asked = 0, R = 0, g = 0, B = 0; const take = (i, v) => { const l = i * 10 + 7, f = v / (q[l] + q[l + 1] + q[l + 2]); R += f * q[l]; g += f * q[l + 1]; B += f * q[l + 2]; const s = who[i]; if (s) { if (!by[s]) some.push(s); by[s] += v; } };
        for (let j = 0; j < m; j++) { const i = top[j], l = i * 10, v = w[i]; if (j > 5 && v < 0.01 * all) break; const a = q[l] - x + (rnd() - 0.5) * 0.16, b = q[l + 1] - y + (rnd() - 0.5) * 0.16, d = q[l + 2] - z + (rnd() - 0.5) * 0.16, r = hypot(a, b, d); asked += v; if (r < 0.3 || cast(x, y, z, a / r, b / r, d / r, r - 0.2) === -2) { seen += v; take(i, v); } w[i] = 0; }
        const part = asked ? seen / asked : 0; if (part) for (let i = 0; i < k; i++) if (w[i]) take(i, w[i] * part);
        const o = (c - lo) * 7; out[o] = R; out[o + 1] = g; out[o + 2] = B; mostOf(by, some, out, o + 3);
      }
      return out;
    }
    // the two signs with the most in `by` (some: those with any), written to out from o; by and some are empty again after it
    function mostOf(by, some, out, o) {
      some.sort((a, b) => by[b] - by[a]); const rest = some.length > 2 ? by[some[2]] : 0;
      for (let j = 0; j < 2; j++) { out[o + 2 * j] = some[j] || 0; out[o + 2 * j + 1] = j < some.length ? by[some[j]] - rest : 0; }
      for (const s of some) by[s] = 0; some.length = 0;
    }
    // what comes back off everything else round the patches lo..hi, lit as `lit` says; and from the sky
    function bounce(G, lit, lo, hi, looks) {
      const {cells} = G, {cast} = rays(G), out = new Float32Array((hi - lo) * 3), SK = SKY; rnd = dice(lo + 77);
      for (let c = lo; c < hi; c++) {
        const e = c * 9, nx = cells[e + 3], ny = cells[e + 4], nz = cells[e + 5], x = cells[e] + nx * 0.13, y = cells[e + 1] + ny * 0.13, z = cells[e + 2] + nz * 0.13; let R = 0, g = 0, B = 0; const s = rnd(), s2 = rnd();
        for (let i = 0; i < looks; i++) { const u = 1 - 2 * (i + s) / looks, q = sqrt(max(0, 1 - u * u)), w = i * 2.39996 + s2 * TAU; let a = nx + cos(w) * q * 0.999, b = ny + u * 0.999, d = nz + sin(w) * q * 0.999; const l = hypot(a, b, d) || 1; a /= l; b /= l; d /= l;                      // (a cosine's share of rays)
          const h = cast(x, y, z, a || 1e-6, b || 1e-6, d || 1e-6, 60); if (h === -1) { R += SK[0]; g += SK[1]; B += SK[2]; } else if (h >= 0) { const o = h * 3, v = h * 9; R += lit[o] * cells[v + 6]; g += lit[o + 1] * cells[v + 7]; B += lit[o + 2] * cells[v + 8]; } }
        const o = (c - lo) * 3; out[o] = R / looks; out[o + 1] = g / looks; out[o + 2] = B / looks;
      }
      return out;
    }
    // each patch takes on some of what the patches beside it on the same surface have
    const steps = () => [[0, NX, NX * NY], [1, NX, NX * NY], [2, 1, NX * NY], [3, 1, NX * NY], [4, 1, NX], [5, 1, NX]];
    function smooth(G, L, times) {
      const {keys, slot, k, cells} = G, {cellAt} = rays(G), STEPS = steps(), own = new Int32Array(k), twice = O ? new Set(G.alias) : null; for (let h = 0; h < keys.length; h++) if (keys[h] !== -1 && !(twice && twice.has(h))) own[slot[h]] = keys[h];
      for (let t = 0; t < times; t++) { const out = new Float32Array(k * 3); for (let c = 0; c < k; c++) { const key = own[c], [, a, b] = STEPS[key % 6]; let R = 0, g = 0, B = 0, w = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = i || j ? cellAt(key + (key >= WIDE ? 18 : 6) * (i * a + j * b)) : c; if (q < 0) continue; const f = (2 - abs(i)) * (2 - abs(j)) * max(0, cells[c * 9 + 3] * cells[q * 9 + 3] + cells[c * 9 + 4] * cells[q * 9 + 4] + cells[c * 9 + 5] * cells[q * 9 + 5]); R += L[q * 3] * f; g += L[q * 3 + 1] * f; B += L[q * 3 + 2] * f; w += f; } out[c * 3] = R / w; out[c * 3 + 1] = g / w; out[c * 3 + 2] = B / w; } L = out; }
      return L;
    }
    /* The air over the street, in cells of about 40 cm: how much light arrives there, from any side, past whatever is in the way; that is what haze shows. The
       fourth number is how thick the air is: denser near the ground, steam over the kitchens and the drains, and 0 inside the houses. One repeat, with a cell more at both ends */
    const AIR = {nx: 44, ny: 34, nz: 122, x: -W - 0.8, y: 0, z: -LEN - 0.4, sx: JOG / 32, sy: 0.4, sz: 0.4}, open = (x, z, r) => { if (z > 0) { z -= LEN; x += JOG; } else if (z < -LEN) { z += LEN; x -= JOG; } return abs(x) < W + r && z > TURN - W - r || z < TURN + W + r && z > TURN - W - r && x > -W - r && x < JOG + W + r || abs(x - JOG) < W + r && z < TURN + W + r; };
    function airSpots(each) {
      const at = [], spots = []; rnd = dice(41); const {nx, ny, nz} = AIR;
      for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = AIR.x + (i + 0.5) * AIR.sx, y = AIR.y + (j + 0.5) * AIR.sy, z = AIR.z + (k + 0.5) * AIR.sz; if (!open(x, z, 0.12)) continue; at.push(i + nx * (j + ny * k));
        for (let e = 0; e < each; e++) { let u = x, w = z; for (let t = 0; t < 6; t++) { u = x + (rnd() - 0.5) * AIR.sx; w = z + (rnd() - 0.5) * AIR.sz; if (open(u, w, -0.16)) break; } spots.push(u, max(0.1, y + (rnd() - 0.5) * AIR.sy), w, 0, 0, 0, 0, 0, 0); } }
      return {at: Int32Array.from(at), spots: Float32Array.from(spots), each};
    }
    function airOf({at, each}, L) {
      const {nx, ny, nz} = AIR, k = nx * ny * nz; let a = new Float32Array(k * 4), w = new Uint8Array(k), all = [0, 0, 0];
      for (let i = 0; i < at.length; i++) { const o = at[i] * 4; w[at[i]] = 1; for (let c = 0; c < 3; c++) { let v = 0; for (let e = 0; e < each; e++) v += L[(i * each + e) * 3 + c]; a[o + c] = v / each; all[c] += v / each / at.length; } }
      // softened, and carried a little way into the walls, so that nothing darkens in front of them
      for (let t = 0; t < 3; t++) { const b = new Float32Array(k * 4), v = new Uint8Array(k); for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = x + nx * (y + ny * z); if (t && w[i]) { b.set(a.subarray(i * 4, i * 4 + 3), i * 4); v[i] = 1; continue; } let f = 0, R = 0, g = 0, B = 0;
          for (let c = -1; c <= 1; c++) for (let d = -1; d <= 1; d++) for (let e = -1; e <= 1; e++) { const X = x + e, Y = y + d, Z = z + c; if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue; const j = X + nx * (Y + ny * Z); if (!w[j]) continue; const q = (e ? 1 : 2.4) * (d ? 1 : 2.4) * (c ? 1 : 2.4); f += q; R += a[j * 4] * q; g += a[j * 4 + 1] * q; B += a[j * 4 + 2] * q; }
          if (f) { v[i] = 1; b[i * 4] = R / f; b[i * 4 + 1] = g / f; b[i * 4 + 2] = B / f; } } a = b; w = v; }
      const steam = [[W, -20.5 + 0, 1.5, 0.5, 2], [0.5, -6.2, 0, 0.5, 3], [6.2, -26.3, 0, 0.55, 3], [JOG + W - 0.3, -LEN + 21.5, 1.4, 0.8, 3.5], [W - 0.3, -20.8, 1.2, 0.8, 3], [JOG - 0.4, -36, 0, 0.5, 2.4]];
      for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = (x + nx * (y + ny * z)); if (!w[i]) continue; const X = AIR.x + (x + 0.5) * AIR.sx, Y = AIR.y + (y + 0.5) * AIR.sy, Z = AIR.z + (z + 0.5) * AIR.sz; if (!open(X, Z, 0.42)) continue; let d = 0.75 + 0.7 * exp(-Y / 0.8);
        for (const s of steam) { const up = Y - s[2]; if (up < -0.3) continue; const r = s[3] * (1 + 0.45 * max(0, up)); d += s[4] * exp(-((X - s[0]) ** 2 + (Z - s[1]) ** 2) / (r * r)) * exp(-max(0, up) / 2.2); } a[i * 4 + 3] = d; for (let c = 0; c < 3; c++) a[i * 4 + c] += 0.03 * all[c] + 0.3 * SKY[c]; }
      return {...AIR, data: a, along: [JOG, 0, -LEN]};
    }
    // and for every cell of that air (a: airOf's) whose light it is, as a store's `who`; W: number, amount, twice, for every spot
    function airWho({at, each}, W, a) {
      const {nx, ny, nz, data} = a, who = new Uint8Array(nx * ny * nz * 4), by = new Float32Array(256), some = [], two = [0, 0, 0, 0]; let edge = [];
      for (let i = 0; i < at.length; i++) {
        for (let e = 0; e < each; e++) for (const j of [0, 2]) { const o = (i * each + e) * 4 + j, s = W[o]; if (s) { if (!by[s]) some.push(s); by[s] += W[o + 1] / each; } }
        mostOf(by, some, two, 0); const o = at[i] * 4, all = data[o] + data[o + 1] + data[o + 2]; who[o] = two[0]; who[o + 1] = 255 * min(1, two[1] / all); who[o + 2] = two[2]; who[o + 3] = 255 * min(1, two[3] / all); edge.push(at[i]);
      }
      // carried into the walls as far as the light itself was
      const has = new Uint8Array(nx * ny * nz); for (const i of edge) has[i] = 1;
      for (let t = 0; t < 3; t++) { const next = []; for (const i of edge) { const x = i % nx, y = floor(i / nx) % ny, z = floor(i / nx / ny); for (const [ok, j] of [[x > 0, i - 1], [x < nx - 1, i + 1], [y > 0, i - nx], [y < ny - 1, i + nx], [z > 0, i - nx * ny], [z < nz - 1, i + nx * ny]]) if (ok && !has[j]) { has[j] = 1; who.copyWithin(j * 4, i * 4, i * 4 + 4); next.push(j); } } edge = next; }
      return who;
    }
    // the finished splats, as SplatTide.makeStore lays them out: their light is read between the patches, so no edges of those show
    // W: whose light each patch has (number, share of it, twice), which goes into a store's `who`: the same for every splat, in bytes. A sign is all its own
    function finish(B, G, L, TW, W) {
      const {n, near, P, N, A, S, K, shine, shines, whose} = B, by = new Float32Array(256), some = [], two = [0, 0, 0, 0], {keys, of, cells} = G, {cellAt} = rays(G), h = Math.ceil(n / TW), t0 = new Float32Array(TW * h * 4), t1 = new Uint8Array(TW * h * 4), t2 = new Uint8Array(TW * h * 4), who = new Uint8Array(TW * h * 4), ground = new Uint8Array(n), glow = new Float32Array(3), at = new Int32Array(n).fill(-1);
      for (let j = 0; j < shine.length; j++) at[shine[j]] = j;
      const EXPO = 1.7 * 1.15, film = v => { v = max(0, v); return clamp(v * (2.51 * v + 0.03) / (v * (2.43 * v + 0.59) + 0.14), 0, 1); }, code = v => clamp(round((Math.log(max(v, 1e-5)) + 10) * 16), 0, 255), SQ = Math.SQRT1_2;
      // in an even shuffle, so that fewer of them are still the whole street
      const to = new Uint32Array(n); for (let i = 0; i < n; i++) to[i] = i; const r = dice(3); for (const [from, end] of B.parts || [[0, n]]) for (let i = end - 1; i > from; i--) { const j = from + floor(r() * (i - from + 1)), v = to[i]; to[i] = to[j]; to[j] = v; }
      for (let i = 0; i < n; i++) {
        const o = i * 3, q = to[i] * 4, s = S[i]; let lr = 1, lg = 1, lb = 1;
        if (i < near && of[i] >= 0) {
          const c = of[i], nx = N[o], ny = N[o + 1], nz = N[o + 2], x = abs(nx), y = abs(ny), z = abs(nz), ax = x >= y && x >= z ? 0 : y >= z ? 1 : 2; let ix = (P[o] - X0) / VOX, iy = (P[o + 1] - Y0) / VOX, iz = (P[o + 2] - Z0) / VOX;
          const fx = ix - floor(ix) - 0.5, fy = iy - floor(iy) - 0.5, fz = iz - floor(iz) - 0.5, face = ax === 0 ? (nx > 0 ? 0 : 1) : ax === 1 ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5; let v = floor(iz), u = floor(ix); if (O) {} else if (v < 0) { v += NZ; u -= round(JOG / VOX); } else if (v >= NZ) { v -= NZ; u += round(JOG / VOX); }
          const key = (u + NX * (max(0, floor(iy)) + NY * v)) * 6 + face, d1 = ax === 0 ? NX : 1, d2 = ax === 2 ? NX : NX * NY, f1 = ax === 0 ? fy : fx, f2 = ax === 2 ? fy : fz, s1 = f1 > 0 ? 6 * d1 : -6 * d1, s2 = f2 > 0 ? 6 * d2 : -6 * d2, w1 = abs(f1), w2 = abs(f2); lr = lg = lb = 0; let w = 0;
          for (let j = 0; j < 4; j++) { const e = j ? cellAt(key + (j & 1 ? s1 : 0) + (j & 2 ? s2 : 0)) : c; if (e < 0) continue; const f = (j & 1 ? w1 : 1 - w1) * (j & 2 ? w2 : 1 - w2); lr += L[e * 3] * f; lg += L[e * 3 + 1] * f; lb += L[e * 3 + 2] * f; w += f; for (const a of [0, 2]) { const s = W[e * 4 + a]; if (s) { if (!by[s]) some.push(s); by[s] += W[e * 4 + a + 1] * f; } } } lr /= w; lg /= w; lb /= w;
          if (at[i] >= 0) { for (const s of some) by[s] = 0; some.length = 0; who[q] = whose[at[i]]; who[q + 1] = who[q] ? 255 : 0; } else if (some.length) { mostOf(by, some, two, 0); for (const a of [0, 2]) { who[q + a] = two[a]; who[q + a + 1] = 255 * min(1, two[a + 1] / w); } }
        }
        let R = (A[o] / 255) ** 2, g = (A[o + 1] / 255) ** 2, b = (A[o + 2] / 255) ** 2;
        if (i < near) { R *= lr * EXPO; g *= lg * EXPO; b *= lb * EXPO; const e = at[i]; if (e >= 0) { const er = shines[e * 3], eg = shines[e * 3 + 1], eb = shines[e * 3 + 2], top = max(er, eg, eb), k = 0.85 * (1 - exp(-top * 0.75)) / top, hot = 0.2 * step(6, 40, top); R += er * k + hot; g += eg * k + hot * 0.9; b += eb * k + hot * 0.9; } }      // (a sign keeps its colour; a bare tube burns out toward white)
        t2[q] = 255 * film(R) ** (1 / 2.2); t2[q + 1] = 255 * film(g) ** (1 / 2.2); t2[q + 2] = 255 * film(b) ** (1 / 2.2); t2[q + 3] = O && !(K[i] & 4) && at[i] < 0 ? 255 : 247;
        t0[q] = P[o]; t0[q + 1] = P[o + 1]; t0[q + 2] = P[o + 2]; const wide = K[i] & 4 ? s * 0.55 : s * 0.62, thin = K[i] & 4 ? wide * 0.8 : i < near ? min(0.004, wide * 0.2) : wide * 0.05; t0[q + 3] = code(wide) + code(wide) * 256; t1[q] = code(thin);
        // turned so that its third, thin side points along the surface's direction
        let nx = N[o] / 127, ny = N[o + 1] / 127, nz = N[o + 2] / 127; const l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; let qw = 1 + nz, qx = -ny, qy = nx; if (qw < 1e-4) { qw = 0; qx = 1; qy = 0; } else { const f = 1 / hypot(qw, qx, qy); qw *= f; qx *= f; qy *= f; }
        t1[q + 1] = round(qx * 127.5 + 127.5); t1[q + 2] = round(qy * 127.5 + 127.5); t1[q + 3] = 128; ground[to[i]] = K[i] & 1;
      }
      return {n, h, t0, t1, t2, who, floor: ground, parts: B.parts};
    }
    return {build, prepare, direct, bounce, smooth, airSpots: O ? O.airSpots : airSpots, airOf: O ? O.airOf : airOf, airWho, finish, W, LEN, JOG, TURN};
  }

  /* the work is shared between as many workers as there are processors to spare: one builds and finishes, all of them follow the light */
  const workerCode = other => `const T = (${alleyWorker})(${other || ''}); let B, G, L, A;
    onmessage = e => { const m = e.data, back = (r, t) => postMessage({id: m.id, r}, t || []); try {
      if (m.do === 'build') { B = T.build(m.fine); G = T.prepare(B); const {of, ...g} = G; back({...g, n: B.n}); }
      if (m.do === 'take') { G = m.G; back(); }
      if (m.do === 'direct') { const o = T.direct(G, m.lo, m.hi, m.looks); back(o, [o.buffer]); }
      if (m.do === 'spots') { A = m.A || T.airSpots(m.each); back(A); }
      if (m.do === 'air') { const o = T.direct(G, m.lo, m.hi, m.looks, A.spots); back(o, [o.buffer]); }
      if (m.do === 'haze') { const o = T.airOf(A, m.L); o.who = T.airWho(A, m.W, o); back(o, [o.data.buffer, o.who.buffer]); }
      if (m.do === 'light') { L = m.L; back(); }
      if (m.do === 'bounce') { const o = T.bounce(G, L, m.lo, m.hi, m.looks); back(o, [o.buffer]); }
      if (m.do === 'finish') { const s = T.finish(B, G, T.smooth(G, m.L, 2), m.TW, m.W); back(s, [s.t0.buffer, s.t1.buffer, s.t2.buffer, s.who.buffer, s.floor.buffer]); }
    } catch (x) { postMessage({id: m.id, bad: String(x && x.message || x)}); } };`;

  /* builds and lights it; other: see alleyWorker, fine: how fine its splats are on a phone and elsewhere */
  async function raise(progress, other, fine, finish) {
    const small = matchMedia('(pointer:coarse)').matches, many = Math.max(1, Math.min(small ? 3 : 8, (navigator.hardwareConcurrency || 4) - 1)), url = URL.createObjectURL(new Blob([workerCode(other)], {type: 'text/javascript'})), waits = new Map(); let next = 0;
    const team = Array.from({length: many}, () => { const w = new Worker(url); w.onmessage = e => { const [yes, no] = waits.get(e.data.id); waits.delete(e.data.id); e.data.bad ? no(new Error('The alley couldn\'t be built: ' + e.data.bad)) : yes(e.data.r); }; w.onerror = e => { for (const [, no] of waits.values()) no(new Error('The alley couldn\'t be built: ' + (e.message || 'no memory'))); }; return w; });
    const ask = (w, m) => new Promise((yes, no) => { const id = next++; waits.set(id, [yes, no]); team[w].postMessage({...m, id}); });
    try {
      progress('Building the alley…', 0); const G = await ask(0, {do: 'build', fine: fine[small ? 0 : 1]});
      await Promise.all(team.map((w, i) => i ? ask(i, {do: 'take', G}) : null));
      // handed out in small shares, so that a slow worker holds nobody up
      const share = async (job, from, to, k = G.k, wide = 3) => { const out = new Float32Array(k * wide), each = Math.ceil(k / (many * 6)); let at = 0, done = 0; await Promise.all(team.map(async (w, i) => { while (at < k) { const lo = at, hi = at = Math.min(k, lo + each); out.set(await ask(i, {...job, lo, hi}), lo * wide); done += hi - lo; progress('Following the light…', from + (to - from) * done / k); } })); return out; };
      // (what arrives straight from the lamps comes with whose it is)
      const apart = d => { const k = d.length / 7, L = new Float32Array(k * 3), W = new Float32Array(k * 4); for (let i = 0; i < k; i++) { for (let c = 0; c < 3; c++) L[i * 3 + c] = d[i * 7 + c]; for (let c = 0; c < 4; c++) W[i * 4 + c] = d[i * 7 + 3 + c]; } return [L, W]; };
      const [lit, W] = apart(await share({do: 'direct', looks: small ? 8 : 14}, 0.1, 0.35, G.k, 7)); let L = lit;
      for (let t = 0; t < 2; t++) { await Promise.all(team.map((w, i) => ask(i, {do: 'light', L}))); const b = await share({do: 'bounce', looks: (small ? 16 : 32) >> t}, 0.35 + t * 0.22, 0.57 + t * 0.22); L = lit.map((v, i) => v + b[i]); }
      // a sign's share of a patch's light: what comes back off the walls round it is taken to be half its own as well
      for (let i = 0; i < G.k; i++) { const d = lit[i * 3] + lit[i * 3 + 1] + lit[i * 3 + 2], all = L[i * 3] + L[i * 3 + 1] + L[i * 3 + 2], f = d > 0 ? 1 / (d + 0.5 * Math.max(0, all - d)) : 0; W[i * 4 + 1] *= f; W[i * 4 + 3] *= f; }
      const A = await ask(0, {do: 'spots', each: small ? 1 : 3}); await Promise.all(team.map((w, i) => i ? ask(i, {do: 'spots', A}) : null)); const [inAir, airs] = apart(await share({do: 'air', looks: small ? 6 : 10}, 0.8, 0.92, A.spots.length / 9, 7)), air = await ask(0, {do: 'haze', L: inAir, W: airs});
      progress('Placing the splats…', 0.92); const st = await ask(0, {do: 'finish', L, W, TW: SplatTide.makeStore(1).t0.length / 4});
      return finish(st, air);
    } finally { team.forEach(w => w.terminate()); URL.revokeObjectURL(url); }
  }
  const makeAlley = (progress = () => {}) => raise(progress, null, [0.6, 0.84], (st, air) => {
    const T = {W: 2.1, LEN: 48, JOG: 13.04, TURN: -26}, a = [], step = 0.5; for (let z = 0; z > T.TURN; z -= step) a.push([0, z]); for (let x = 0; x < T.JOG; x += step) a.push([x, T.TURN]); for (let z = T.TURN; z >= -T.LEN; z -= step) a.push([T.JOG, z]);
    return Object.assign(st, {air, cam: [0, 1.6, -1.2], yaw: 0, floorY: 0, always: true, loop: {a: {x: 0, y: 0, z: 0, yaw: 0}, b: {x: T.JOG, y: 0, z: -T.LEN, yaw: 0}, path: a}});
  });
  Object.assign(globalThis.SplatTide = globalThis.SplatTide || {}, {makeAlley, alleyWorker, raise});
})();
