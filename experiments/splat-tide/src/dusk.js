/* Splat Tide: Fog City Dusk, a megacity at late dusk seen from 240 m up over an avenue, made entirely in code. Nothing is loaded.

   The owner and Claude first built this city in Blender. Here the same rules run again, throwing the same dice: Blender's script threw them with Python's
   random numbers (R2, dice below) and lit its windows and lettered its signs with Blender's own white noise (white()), so with the seed 22 every tower,
   window, sign and car stands where it stood there. Any other seed is another city. What Blender's renderer did, following the light, is done here by rays
   through a grid of 4 m cells; its film (AgX, high contrast) and the grade after it are filmed() and graded().

   That city stands on blocks that are all alike. Unless it is asked for (even), the streets are laid out anew here (blocks() below): blocks of many sizes, some
   joined across a street, cut into lots, with towers as wide as their lot allows. The towers' own rules stay the same.

   Everything is worked out in metres as Blender had it: x across, y along the avenue, z up. One unit of the store is ten metres: (x, z, -y) / 10. */
'use strict';
(() => {
  /* runs in workers, so it uses nothing from outside. fine: how much detail (1: all of it), seed: which city, even: blocks all alike, as in Blender.
     OTHER: another place made with the same towers, signs, light and film (highway.js says what it may hold); without it, Fog City */
  function duskWorker(fine, seed, even, OTHER = null) {
    const {sin, cos, sqrt, abs, min, max, floor, ceil, hypot, PI, exp, log, log2, pow, fround, atan2} = Math, TAU = 2 * PI;
    const LEN = OTHER ? OTHER.len : 1200, ALT = OTHER ? OTHER.alt : 240, AVE = 26, XT = 430, ROWS = 20, NB = LEN / 60, SIZE = OTHER ? 1 : 10, BASE = OTHER ? OTHER.base : 0;      // (SIZE: how many metres make one unit of the store; BASE: the height that is its nought)
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t;
    const round = v => { const f = floor(v), d = v - f; return d > 0.5 || (d === 0.5 && f % 2) ? f + 1 : f; };      // (as Python rounds: a half goes to the even one)

    // ---------------------------------------------------------------- dice: Python's (the Mersenne twister, seeded and used as Python does)
    function python(seed) {
      const N = 624, mt = new Uint32Array(N); let at = N; mt[0] = 19650218; for (let i = 1; i < N; i++) { const s = mt[i - 1] ^ mt[i - 1] >>> 30; mt[i] = Math.imul(1812433253, s) + i; }
      let i = 1; for (let k = N; k; k--) { const s = mt[i - 1] ^ mt[i - 1] >>> 30; mt[i] = (mt[i] ^ Math.imul(s, 1664525)) + seed; if (++i >= N) { mt[0] = mt[N - 1]; i = 1; } }
      for (let k = N - 1; k; k--) { const s = mt[i - 1] ^ mt[i - 1] >>> 30; mt[i] = (mt[i] ^ Math.imul(s, 1566083941)) - i; if (++i >= N) { mt[0] = mt[N - 1]; i = 1; } } mt[0] = 0x80000000;
      const next = () => { if (at >= N) { for (let k = 0; k < N; k++) { const y = mt[k] & 0x80000000 | mt[(k + 1) % N] & 0x7fffffff; mt[k] = mt[(k + 397) % N] ^ y >>> 1 ^ (y & 1 ? 0x9908b0df : 0); } at = 0; } let y = mt[at++]; y ^= y >>> 11; y ^= y << 7 & 0x9d2c5680; y ^= y << 15 & 0xefc60000; y ^= y >>> 18; return y >>> 0; };
      const random = () => { const a = next() >>> 5, b = next() >>> 6; return (a * 67108864 + b) / 9007199254740992; }, below = n => { const k = 32 - Math.clz32(n); let r = next() >>> 32 - k; while (r >= n) r = next() >>> 32 - k; return r; };
      return {random, uniform: (a, b) => a + (b - a) * random(), below, choice: l => l[below(l.length)], randint: (a, b) => a + below(b - a + 1), shuffle(l) { for (let i = l.length - 1; i > 0; i--) { const j = below(i + 1); [l[i], l[j]] = [l[j], l[i]]; } },
        sample(n, k) { let room = 21; if (k > 5) room += 4 ** ceil(log(k * 3) / log(4)); const out = []; if (n <= room) { const pool = Array.from({length: n}, (_, i) => i); for (let i = 0; i < k; i++) { const j = below(n - i); out.push(pool[j]); pool[j] = pool[n - i - 1]; } } else { const had = new Set(); for (let i = 0; i < k; i++) { let j = below(n); while (had.has(j)) j = below(n); had.add(j); out.push(j); } } return out; }};
    }
    const R = python(OTHER ? OTHER.kit : seed), R2 = python((OTHER ? OTHER.kit : seed) === 22 ? 5 : seed + 5000), U = R.uniform, rnd = R.random;      // (R2: a second dice for what was added later, so that it did not reshuffle the city)
    // dice of this file's own, for what Blender did not throw with those
    const own = s => () => { s |= 0; s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, my = own(seed * 7 + 1);
    // Blender's white noise: three numbers 0..1 from three numbers
    const F = new Float32Array(1), W = new Uint32Array(F.buffer), bits = v => { F[0] = v; return W[0] | 0; }, rot = (v, k) => v << k | v >>> 32 - k, ONE = bits(1), TWO = bits(2);
    const last = (a, b, c) => { c ^= b; c = c - rot(b, 14) | 0; a ^= c; a = a - rot(c, 11) | 0; b ^= a; b = b - rot(a, 25) | 0; c ^= b; c = c - rot(b, 16) | 0; a ^= c; a = a - rot(c, 4) | 0; b ^= a; b = b - rot(a, 14) | 0; c ^= b; c = c - rot(b, 24) | 0; return (c >>> 0) / 4294967295; };
    const h3 = (x, y, z) => { const k = 0xdeadbeef + 12 + 13 | 0; return last(k + x | 0, k + y | 0, k + z | 0); };
    const h4 = (x, y, z, w) => { let a = 0xdeadbeef + 16 + 13 | 0, b = a, c = a; a = a + x | 0; b = b + y | 0; c = c + z | 0; a = a - c | 0; a ^= rot(c, 4); c = c + b | 0; b = b - a | 0; b ^= rot(a, 6); a = a + c | 0; c = c - b | 0; c ^= rot(b, 8); b = b + a | 0; a = a - c | 0; a ^= rot(c, 16); c = c + b | 0; b = b - a | 0; b ^= rot(a, 19); a = a + c | 0; c = c - b | 0; c ^= rot(b, 4); b = b + a | 0; return last(a + w | 0, b, c); };
    const white = (x, y, z) => { x = bits(x); y = bits(y); z = bits(z); return [h3(x, y, z), h4(x, y, z, ONE), h4(x, y, z, TWO)]; };

    // ---------------------------------------------------------------- shapes
    const rect = (cx, cy, w, d) => [[cx - w / 2, cy - d / 2], [cx + w / 2, cy - d / 2], [cx + w / 2, cy + d / 2], [cx - w / 2, cy + d / 2]];
    const cham = (cx, cy, w, d, c) => { const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - d / 2, y1 = cy + d / 2; return [[x0 + c, y0], [x1 - c, y0], [x1, y0 + c], [x1, y1 - c], [x1 - c, y1], [x0 + c, y1], [x0, y1 - c], [x0, y0 + c]]; };
    const ngon = (cx, cy, r, n, a0 = 0, e = 1) => Array.from({length: n}, (_, i) => { const a = a0 + i * 2 * PI / n; return [cx + r * cos(a), (cy + r * sin(a)) * e]; });
    const mid = p => { let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } return [x / p.length, y / p.length]; };
    const scl = (p, k, grow) => { const c = mid(p); if (grow != null) { let m = 1e-6; for (const q of p) m = max(m, abs(q[0] - c[0]), abs(q[1] - c[1])); k = 1 + grow / m; } return p.map(q => [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k]); };
    const span = p => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [x, y] of p) { a = min(a, x); b = max(b, x); c = min(c, y); d = max(d, y); } return [b - a, d - c]; };
    const arange = (a, b, s) => Array.from({length: max(0, ceil((b - a) / s))}, (_, i) => a + i * s);
    // prisms: a polygon pulled up, at the top perhaps another one. mi: which of the building's materials
    class MB { constructor() { this.P = []; } prism(p0, p1, z0, z1, mi, caps = true) { this.P.push({p0, p1, z0, z1, mi, caps}); } box(cx, cy, z0, w, d, h, mi) { const r = rect(cx, cy, w, d); this.P.push({p0: r, p1: r, z0, z1: z0 + h, mi, caps: true, box: true}); } }

    // ---------------------------------------------------------------- what things are made of: colour, and for what shines its light
    const PAL = OTHER ? OTHER.pal : {pink: [1, 0.2, 0.3], magenta: [0.2, 0.5, 1], cyan: [0.08, 0.85, 1], amber: [1, 0.5, 0.1], red: [1, 0.1, 0.13], green: [0.15, 1, 0.45], violet: [0.85, 0.92, 1]};
    const NEONC = ['cyan', 'cyan', 'cyan', 'amber', 'amber', 'magenta', 'magenta', 'pink', 'red', 'violet'], pick = () => R.choice(NEONC);
    const FACS = {glass: ['f_glass_blue', 'f_glass_teal', 'f_glass_bronze', 'f_glass_black'], conc: ['f_conc_a', 'f_conc_b', 'f_conc_c'], metal: ['f_metal_a', 'f_metal_b']};
    const g7 = (...g) => g.map(v => min(1, v * 7 + 0.12));
    const MAT = {f_glass_blue: {c: [0.2, 0.22, 0.25], g: g7(0.02, 0.035, 0.06)}, f_glass_teal: {c: [0.16, 0.18, 0.18], g: g7(0.012, 0.045, 0.045)}, f_glass_bronze: {c: [0.24, 0.17, 0.11], g: g7(0.06, 0.04, 0.02)}, f_glass_black: {c: [0.09, 0.09, 0.1], g: g7(0.01, 0.01, 0.014)},
      f_conc_a: {c: [0.33, 0.31, 0.28]}, f_conc_b: {c: [0.36, 0.35, 0.35]}, f_conc_c: {c: [0.36, 0.31, 0.27]}, f_metal_a: {c: [0.12, 0.125, 0.14]}, f_metal_b: {c: [0.16, 0.2, 0.24]}, trim: {c: [0.2, 0.205, 0.22]}, stone: {c: [0.3, 0.28, 0.26]}, roof: {c: [0.07, 0.072, 0.077]},
      dark: {c: [0.014, 0.016, 0.02]}, asphalt: {c: [0.026, 0.027, 0.03]}, body0: {c: [0.02, 0.022, 0.026]}, body1: {c: [0.5, 0.5, 0.52]}, body2: {c: [0.3, 0.02, 0.02]}, body3: {c: [0.03, 0.08, 0.2]}, glassy: {c: [0.012, 0.014, 0.017]}, carbody: {c: [0.13, 0.15, 0.19]}, car_red: {c: [0.5, 0.03, 0.03]}, car_pearl: {c: [0.75, 0.77, 0.8]}, car_amber: {c: [0.75, 0.38, 0.05]},
      roofl: {e: [1, 0.8, 0.55], s: 2.5}, pool: {e: [0.1, 0.8, 1], s: 1.6}, redl: {e: [1, 0.08, 0.06], s: 5}, beacon: {e: [1, 0.1, 0.08], s: 12}, t_red: {e: [1, 0.05, 0.04], s: 45}, t_white: {e: [0.85, 0.93, 1], s: 34}, under: {e: [0.15, 0.8, 1], s: 1.8}, under2: {e: [1, 0.2, 0.55], s: 2}, cabin: {e: [1, 0.8, 0.55], s: 1.2}, lamp: {e: [0.75, 0.9, 1], s: 90}, paint: {e: [0.8, 0.86, 0.95], s: 0.35}, carlit: {e: [1, 0.68, 0.36], s: 0.35}};
    for (const k in FACS) for (const f of FACS[k]) if (!MAT[f].g) MAT[f].g = g7(0.012, 0.018, 0.026);
    for (const k in PAL) { MAT['n_' + k] = {e: PAL[k], s: 2.2, neon: true}; MAT['g_' + k] = {e: PAL[k], s: k === 'amber' ? 5 : 7}; }
    if (OTHER) OTHER.paint(MAT, PAL);

    // ---------------------------------------------------------------- the city as it is planned: buildings (their prisms), signs, lamps, neon, traffic. First only the plan
    const GLASS = OTHER ? OTHER.glass : 0.74;      // (how bright a video wall is to the eye)
    const SHINE = OTHER ? OTHER.shine : 26;      // (how strongly a sign lights what is round it)
    const parts = [], signs = [], lights = [], SMALL = new Set(['roofl', 'redl', 'lamp', 'paint', 't_red', 't_white']);
    const put = (mb, mats, x, y, z, o = {}) => { for (const p of mb.P) parts.push({...p, mat: mats[p.mi], x, y, z, ...o}); };
    const DEF = {bay: 1.5, flr: 3.7, dens: 0.9, themef: 0};
    const props = kw => { const o = {...DEF, ...kw}; o.bay = min(3.2, o.bay * R.choice([1, 1, 1.2, 1.5])); o.flr = min(4.2, o.flr * U(0.92, 1.08)); o.wu = R.choice([0.06, 0.08, 0.12, 0.18, 0.24]); o.wv0 = U(0.12, 0.34); o.wv1 = U(0.76, 0.9);
      o.dens *= rnd() < 0.15 ? 0.02 : OTHER ? U(0.12, 1.1) : U(0.25, 2); o.seed = R.below(1000); const c = PAL[R.choice(['pink', 'magenta', 'cyan', 'amber', 'violet', 'cyan'])]; o.theme = kw.themec || c;
      if (o.themef < 0.5) { o.theme = R.choice([[1, 0.56, 0.24], [1, 0.66, 0.36], [1, 0.78, 0.55], [0.92, 0.95, 1], [1, 0.72, 0.45], [1, 0.86, 0.68]]); o.themef = U(0.45, 0.9); } return o; };
    const PGLASS = {bay: 1.25, flr: 3.8, dens: 0.75}, PDECO = {bay: 2.25, flr: 3.6, dens: 0.7, themef: 0.15, themec: [1, 0.62, 0.28]}, PSLAB = {bay: 1.5, flr: 3.1, dens: 0.8, themef: 0.2, themec: [1, 0.6, 0.3]}, PMEGA = {bay: 2, flr: 4, dens: 0.7, themef: 0.3, themec: [1, 0.42, 0.12]}, PLOW = {bay: 1.6, flr: 3.4, dens: 0.75}, PPOD = {bay: 2, flr: 4.2, dens: 1.4, themef: 0.75};
    // real depth on the window walls: floor bands and piers stand proud of the glass. Here only what the dice say about it; it is built further down (facade)
    function relief(o, mb, mat, x, y, neon = true) {
      const r = {dep: U(0.28, 0.6)}; r.dp = r.dep + R.choice([-0.14, 0.14, 0.3]); r.far = (!OTHER && y > 700) || abs(x) > 330; r.every = R.choice([4, 6, 8]); r.lines = neon && rnd() < 0.05; const ac = mat.includes('conc'); let any = false;
      for (const p of mb.P) if (p.mi === 0) { p.side = []; const n = p.p0.length; for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, le = hypot(p.p0[j][0] - p.p0[i][0], p.p0[j][1] - p.p0[i][1]), lt = hypot(p.p1[j][0] - p.p1[i][0], p.p1[j][1] - p.p1[i][1]), tall = p.z1 - p.z0; if (le < 1e-3 || tall < 1e-3 || le < 0.5 || tall < 2 || lt < 0.3 || r.far) continue;
        const flat = !(n >= 16) && lt / le > 0.9 && lt / le < 1.1, nb = n >= 16 ? (i % max(1, round(o.bay / le)) === 0 ? 1 : 0) : flat ? max(1, round(le / o.bay)) - 1 : 0; if (r.lines && tall > 30 && (nb || (!flat && n < 16 && le > 2.5))) any = true;
        if (nb && le > 8 && tall > 30 && y < 420 && R2.random() < 0.4) p.side[i] = {balconies: R2.sample(nb, max(1, floor(nb * R2.uniform(0.08, 0.25))))};
        if (ac && le > 6 && tall > 8) { p.side[i] = p.side[i] || {}; p.side[i].ac = floor(le * tall / 55); R.below(1e6); } } }
      if (any) r.neon = 'n_' + pick(); return r;
    }
    class T {
      constructor(i, x, y, fac) { Object.assign(this, {i, x, y, fac, mb: new MB(), neon: new Map(), signs: [], top: 0, shaft: null, beacons: [], rl: []}); }
      nb(c) { c = c || pick(); if (!this.neon.has(c)) this.neon.set(c, new MB()); return this.neon.get(c); }
      band(poly, z, c, h = 0.6, grow = 0.35) { if (rnd() < 0.3) return; const p = scl(poly, 1, grow); this.nb(c).prism(p, p, z, z + h, 0, false); }
      sign(cx, cy, w, d, z, h, mat, g) { this.signs.push([cx, cy, w, d, z, h, mat, g]); }
      finish(pr, name = 'T') {
        const mats = [this.fac, 'trim', 'roofl', 'roof', 'pool', 'redl', 'stone'], {x, y} = this, o = props(pr); o.rel = relief(o, this.mb, this.fac, x, y, name === 'T'); put(this.mb, mats, x, y, 0, {o}); (this.log = o).name = name;
        if (name === 'T' && (OTHER ? abs(x) < 170 && this.top < 130 : abs(x) < 130 && y < 420)) for (const [a, b, c, e] of this.rl) lights.push({k: 'point', x: x + a, y: y + b, z: c, e, c: R.choice([[1, 0.72, 0.42], [1, 0.8, 0.6], [0.6, 0.88, 1]])});
        for (const [c, mb] of this.neon) put(mb, ['n_' + c], x, y, 0);
        for (let [cx, cy, w, d, z, h, mat, g] of this.signs) {
          const wide = max(w, d); let nc, wide2 = wide; if (mat.startsWith('scr_')) { nc = max(1, round(wide / 7.5)); wide2 = nc * 7.5; } else { nc = max(1, round(wide / g)); g = wide / nc; h = max(1, round(h / (1.15 * g))) * 1.15 * g; }
          if (w >= d) w = wide2; else d = wide2; const s = {x: x + cx, y: y + cy, z, w, d, h, mat, g, sd: R2.below(880) + 20, go: 0.5 * (nc % 2), gt: R.choice([0.026, 0.036, 0.05, 0.07]), ax: w < d, f: (w < d ? cx : cy) > 0 ? 1 : -1}; signs.push(s);
          const fr = new MB(), ex = w >= d ? w + 0.7 : w + 0.1, ey = w >= d ? d + 0.1 : d + 0.7; fr.box(w < d ? -0.35 * (cx > 0 ? 1 : -1) : 0, w >= d ? -0.35 * (cy > 0 ? 1 : -1) : 0, -0.35, ex, ey, h + 0.7, 0); put(fr, ['trim'], s.x, s.y, z, {tower: true});      // the casing behind the face
          const cc = mat[1] === '_' ? PAL[mat.slice(2)] : [[1, 0.3, 0.22], [0.1, 0.6, 1]][mat.endsWith('2') ? 0 : +mat.at(-1) % 2], size = s.ax ? d : w;
          lights.push({k: 'area', x: s.x + (s.ax ? 2 * s.f : 0), y: s.y + (s.ax ? 0 : 2 * s.f), z: z + h / 2, n: s.ax ? [s.f, 0, 0] : [0, s.f, 0], w: size, h, e: SHINE * size * h * (cc[0] > 0.7 && cc[1] < 0.3 ? 0.7 : 1), c: cc, sign: s});
        }
        for (const [a, b, c] of this.beacons) { const mb = new MB(), p = ngon(0, 0, 0.9, 6); mb.prism(p, p, 0, 1.6, 0); put(mb, ['beacon'], x + a, y + b, c, {tower: true}); }
      }
    }
    // what sits on a roof: a wet deck, plant, tanks, masts, small lights, sometimes a helipad or a lit pool
    function roof(t, poly, z, rich = 1) {
      const mb = t.mb; let p = scl(poly, 1, 0.3); mb.prism(p, p, z, z + 1.2, 1); p = scl(poly, 1, -0.5); mb.prism(p, p, z + 1.2, z + 1.3, 3); z += 1.3;
      const c = mid(poly), k = poly.length > 4 ? 0.62 : 0.86, s = span(poly), w = s[0] * k, d = s[1] * k, X = c[0], Y = c[1]; let top = z; if (min(w, d) < 5) return z; let used = false;
      if (min(w, d) > 20 && rnd() < 0.22 * rich) { p = ngon(X, Y, 7.5, 24); mb.prism(p, p, z, z + 0.15, 5); p = ngon(X, Y, 6.7, 24); mb.prism(p, p, z, z + 0.22, 3); mb.box(X, Y, z, 3.5, 0.8, 0.3, 2); used = true; }
      else if (min(w, d) > 16 && rnd() < 0.2 * rich) mb.box(X + U(-0.2, 0.2) * w, Y + U(-0.2, 0.2) * d, z, U(5, 9), U(8, 14), 0.25, 4);
      for (const [sx, sy, lw, ld] of [[0, -0.5, w, 0.25], [0, 0.5, w, 0.25], [-0.5, 0, 0.25, d], [0.5, 0, 0.25, d]]) mb.box(X + sx * w * 1.05, Y + sy * d * 1.05, z, lw, ld, 1.1, 1);
      if (!used) {
        const bw = w * U(0.25, 0.45), bd = d * U(0.25, 0.45), bh = U(4, 9), bx = X + U(-0.25, 0.25) * w, by = Y + U(-0.25, 0.25) * d; mb.box(bx, by, z, bw, bd, bh, 6); mb.box(bx, by, z + bh, bw + 0.6, bd + 0.6, 0.4, 1); top = z + bh; mb.box(bx, by - bd / 2 - 0.05, z + 2.4, 1.6, 0.1, 0.35, 2);
        for (let r = R.randint(2, 4); r > 0; r--) { const ux = U(2.2, 3.2), uy = U(3.6, 5.2), n = R.randint(3, 6), x0 = X + U(-0.42, 0.1) * w, y0 = Y + U(-0.42, 0.42) * d;
          for (let q = 0; q < n; q++) { const xx = x0 + q * (ux + 0.7); if (abs(xx - X) > w * 0.46 || abs(y0 - Y) > d * 0.42) continue; mb.box(xx, y0, z + 0.4, ux, uy, 2.1, 1);
            for (const e of [-1, 1]) { let f = ngon(xx, y0 + e * uy * 0.24, ux * 0.38, 14); mb.prism(f, f, z + 2.5, z + 2.8, 6); f = ngon(xx, y0 + e * uy * 0.24, ux * 0.3, 14); mb.prism(f, f, z + 2.8, z + 2.82, 3); } } }
        for (let r = R.randint(3, 6); r > 0; r--) { if (rnd() < 0.5) mb.box(X + U(-0.1, 0.1) * w, Y + U(-0.45, 0.45) * d, z + 0.5, w * U(0.4, 0.85), U(0.6, 1.2), U(0.6, 1.1), 1); else mb.box(X + U(-0.45, 0.45) * w, Y + U(-0.1, 0.1) * d, z + 0.5, U(0.6, 1.2), d * U(0.4, 0.85), U(0.6, 1.1), 1); }
        for (let q = R.randint(10, 24); q > 0; q--) mb.box(X + U(-0.47, 0.47) * w, Y + U(-0.47, 0.47) * d, z, U(0.5, 1.6), U(0.5, 1.6), U(0.5, 1.8), R.choice([1, 6]));
        for (let q = R.randint(1, 3); q > 0; q--) { const r = U(1.4, 2.6); p = ngon(X + U(-0.4, 0.4) * w, Y + U(-0.4, 0.4) * d, r, 16); const h = U(3, 6), m = mid(p); mb.prism(p, p, z + 1.2, z + 1.2 + h, 6); mb.prism(p, ngon(m[0], m[1], 0.2, 16), z + 1.2 + h, z + 2.2 + h, 6); }
      }
      if (min(w, d) > 14 && z < 370 && rnd() < 0.65) {
        const sw = w * U(0.6, 0.95), sh = U(8, 17), yy = Y - d * 0.4; t.sign(X, yy, sw, 0.4, z + 4.5, sh, R.choice(['scr_0', 'scr_1', 'scr_2', 'g_cyan', 'g_magenta', 'g_amber', 'g_red', 'g_pink']), U(3.4, 6.5));
        for (const e of [-0.45, -0.225, 0, 0.225, 0.45]) { mb.box(X + e * sw, yy + 0.6, z, 0.35, 0.35, sh + 4.5, 1); mb.box(X + e * sw, yy + 2.4, z, 0.3, 0.3, sh * 0.6 + 4.5, 1); } for (const e of [0.2, 0.5, 0.8]) mb.box(X, yy + 0.6, z + 4.5 + sh * e, sw, 0.25, 0.25, 1);
      }
      for (let q = 0; q < 2; q++) t.rl.push([X + U(-0.4, 0.4) * w, Y + U(-0.45, 0) * d, z + U(3.5, 6), U(350, 1000)]);
      for (let q = R.randint(1, 5); q > 0; q--) { const h = U(10, 45); mb.box(X + U(-0.45, 0.45) * w, Y + U(-0.45, 0.45) * d, z, 0.35, 0.35, h, 1); top = max(top, z + h); }
      for (let q = R.randint(3, 10); q > 0; q--) mb.box(X + U(-0.5, 0.5) * w, Y + U(-0.5, 0.5) * d, z, 0.35, 0.35, 0.3, 2);
      return top;
    }
    const spire = (t, x, y, z, h, r = 1) => { t.mb.prism(ngon(x, y, r, 8), ngon(x, y, 0.15, 8), z, z + h, 1); t.beacons.push([x, y, z + h]); return z + h; };
    function signsOn(t, w, d, z0, z1, face) {
      const n = abs(t.x) < 130 ? R.choice([1, 2, 2, 3]) : R.choice([0, 1, 1, 2]);
      for (let q = 0; q < n; q++) {
        const banner = rnd() < 0.55, sw = banner ? U(6, 10) : U(14, max(15, min(26, min(w, d) * 0.7))), sh = min(banner ? U(28, 70) : U(10, 22), (z1 - z0) * 0.6); let zz = min(z0 + U(0.1, 0.85) * (z1 - z0 - sh), U(50, 170)); const g = banner ? sw * 0.96 : U(2.4, 4.5);
        const mat = !banner && rnd() < 0.25 ? 'scr_' + R.below(2) : 'g_' + R.choice(['cyan', 'cyan', 'amber', 'amber', 'red', 'green', 'magenta', 'pink']);
        if (rnd() < 0.3) { const sd = face ? face : R.choice([-1, 1]); t.sign(sd * (w / 2 + 0.6), U(-0.3, 0.3) * max(0, d - sw), 0.35, sw, zz, sh, mat, g); }
        else { zz = max(zz, U(0.35, 0.85) * (z1 - sh)); t.sign(U(-0.3, 0.3) * max(0, w - sw), -(d / 2 + 0.9), sw, 0.35, zz, sh, mat, g); }
      }
    }
    // ---------------------------------------------------------------- the kinds of towers
    const K = {}; let big = 1;      // (big: how much wider than usual they may be, on a large lot)
    K.glass = (t, H, bw, bd, face) => {
      const w = U(28 * big, min(44 * big, bw)), d = U(28 * big, min(42 * big, bd)), plan = R.choice(['rect', 'rect', 'cham', 'round']), mb = t.mb, mk = plan === 'rect' ? k => rect(0, 0, w * k, d * k) : plan === 'cham' ? k => cham(0, 0, w * k, d * k, min(w, d) * k * 0.22) : k => ngon(0, 0, min(w, d) * k / 2, 28);
      const tiers = R.choice([1, 2, 2, 3]), hs = Array.from({length: tiers - 1}, () => U(0.5, 0.92)).sort((a, b) => a - b).concat(1); let k = 1, z = 0, p = mk(1); const fins = plan === 'rect' && rnd() < 0.6;
      for (let ti = 0; ti < tiers; ti++) {
        const top = H * hs[ti]; p = mk(k); let zt = top; const taper = ti === tiers - 1 && rnd() < 0.6; if (taper) zt = z + (top - z) * U(0.45, 0.8); mb.prism(p, p, z, zt, 0); let zz = z + U(12, 24); while (zz < zt - 4) { const q = scl(p, 1, 0.45); mb.prism(q, q, zz, zz + 0.5, 1); zz += U(15, 31); }
        if (fins) { const ww = w * k, dd = d * k; for (const x of arange(-ww / 2 + 1.5, ww / 2, 3)) { mb.box(x, -dd / 2 - 0.35, z, 0.3, 0.7, zt - z, 1); mb.box(x, dd / 2 + 0.35, z, 0.3, 0.7, zt - z, 1); } for (const y of arange(-dd / 2 + 1.5, dd / 2, 3)) { mb.box(-ww / 2 - 0.35, y, z, 0.7, 0.3, zt - z, 1); mb.box(ww / 2 + 0.35, y, z, 0.7, 0.3, zt - z, 1); } }
        if (taper) { const p1 = scl(p, U(0.4, 0.75)); mb.prism(p, p1, zt, top, 0); p = p1; } if (rnd() < 0.45) t.band(p, top - 0.4); z = top; k *= U(0.76, 0.9);
      }
      if (plan === 'rect' && rnd() < 0.18) { const c = pick(); for (const sx of [-1, 1]) for (const sy of [-1, 1]) t.nb(c).box(sx * (w / 2 + 0.4), sy * (d / 2 + 0.4), 30, 0.35, 0.35, H * hs[0] - 30, 0); }
      t.top = roof(t, p, z); if (rnd() < 0.4) t.top = spire(t, 0, 0, z + 1.3, U(30, 80)); if (plan !== 'round') { t.shaft = [w, d, H * hs[0]]; R.choice([0, 1, 1, 2]); signsOn(t, w, d, 40, H * hs[0], face); } return PGLASS;
    };
    K.deco = (t, H, bw, bd, face) => {
      const w = U(even ? 32 : min(32 * big, bw), min(44 * big, bw)), d = U(even ? 30 : min(30 * big, bd), min(42 * big, bd)), mb = t.mb, n = R.randint(4, 7), fr = [0.52]; for (let i = 0; i < n - 1; i++) fr.push(fr.at(-1) + (1 - fr.at(-1)) * U(0.3, 0.5)); fr[fr.length - 1] = 1; let z = 0, cw = w, cd = d;
      for (let i = 0; i < n; i++) {
        const top = H * fr[i]; mb.box(0, 0, z, cw, cd, top - z, 0);
        for (const x of arange(-cw / 2 + 2.25, cw / 2 - 1, 4.5)) { mb.box(x, -cd / 2 - 0.25, z, 1.1, 0.5, top - z + 1.5, 6); mb.box(x, cd / 2 + 0.25, z, 1.1, 0.5, top - z + 1.5, 6); } for (const y of arange(-cd / 2 + 2.25, cd / 2 - 1, 4.5)) { mb.box(-cw / 2 - 0.25, y, z, 0.5, 1.1, top - z + 1.5, 6); mb.box(cw / 2 + 0.25, y, z, 0.5, 1.1, top - z + 1.5, 6); }
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) mb.box(sx * (cw / 2 - 1), sy * (cd / 2 - 1), z, 2.6, 2.6, top - z + 4.5, 6); if (i === 0) t.shaft = [w, d, top]; z = top; const ins = U(2.2, 4.5);
        if (i < n - 1) { mb.box(0, 0, z, cw + 0.8, cd + 0.8, 0.8, 6); cw -= 2 * ins; cd -= 2 * ins; for (const [bx, by, bw2, bd2] of [[0, -cd / 2 - 0.8, cw, 0.4], [0, cd / 2 + 0.8, cw, 0.4], [-cw / 2 - 0.8, 0, 0.4, cd], [cw / 2 + 0.8, 0, 0.4, cd]]) mb.box(bx, by, z + 0.8, bw2, bd2, 0.35, 2); }      // floodlights washing the next step
      }
      const p = ngon(0, 0, min(cw, cd) * 0.32, 8, PI / 8); mb.prism(p, p, z, z + 9, 0); mb.prism(scl(p, 1.05), ngon(0, 0, 0.6, 8), z + 9, z + 22, 6); t.band(p, z + 8.5, 'amber'); t.top = spire(t, 0, 0, z + 22, U(20, 45), 0.6); R.choice([0, 1, 1]); signsOn(t, w, d, 30, H * fr[0], face); return PDECO;
    };
    const slab = (t, cx, cy, w, d, H) => {
      const mb = t.mb, lx = w > d; mb.box(cx, cy, 0, w, d, H, 0); for (let f = 1, n = floor(H / 3.1); f < n; f++) { const zz = f * 3.1; if (lx) { mb.box(cx, cy - d / 2 - 0.75, zz, w, 1.5, 0.25, 6); mb.box(cx, cy + d / 2 + 0.75, zz, w, 1.5, 0.25, 6); } else { mb.box(cx - w / 2 - 0.75, cy, zz, 1.5, d, 0.25, 6); mb.box(cx + w / 2 + 0.75, cy, zz, 1.5, d, 0.25, 6); } }
      for (const a of arange(-(lx ? w : d) / 2, (lx ? w : d) / 2 + 0.1, 4.5)) for (const sd of [-1, 1]) if (lx) mb.box(cx + a, cy + sd * (d / 2 + 0.75), 3.1, 0.22, 1.5, H - 3.1, 6); else mb.box(cx + sd * (w / 2 + 0.75), cy + a, 3.1, 1.5, 0.22, H - 3.1, 6);
      for (let q = 0; q < 70; q++) { const sd = R.choice([-1, 1]), zz = U(6, H - 4); if (lx) mb.box(cx + sd * (w / 2 + 0.3), cy + U(-0.4, 0.4) * d, zz, 0.6, 0.9, 0.6, 1); else mb.box(cx + U(-0.4, 0.4) * w, cy + sd * (d / 2 + 0.3), zz, 0.9, 0.6, 0.6, 1); } return roof(t, rect(cx, cy, w, d), H, 0.5);
    };
    K.slab = (t, H, bw, bd) => { H = min(H, U(130, 340)); if (rnd() < 0.5) { t.top = slab(t, -9, 0, U(14, 17), bd - 4, H); t.top = max(t.top, slab(t, 11, 0, U(13, 16), bd - 8, H * U(0.6, 0.9))); } else { t.top = slab(t, 0, -9, bw - 6, U(14, 17), H); t.top = max(t.top, slab(t, 0, 11, bw - 12, U(13, 16), H * U(0.6, 0.9))); } return PSLAB; };
    K.mega = (t, H, bw, bd, face) => {
      const w = U(26, 32), mb = t.mb, o = w / 2 + 2.6; mb.box(0, 0, 0, w, w, H, 0); for (const [cx, cy] of [[-o, -o], [o, -o], [o, o], [-o, o], [0, -o], [o, 0], [0, o], [-o, 0]]) mb.box(cx, cy, 0, 2, 2, H * U(0.85, 1.02), 1);
      let zz = U(30, 45); while (zz < H - 10) { const pw = w + 9.5; mb.box(0, 0, zz, pw, pw, 1.4, 1); if (rnd() < 0.4) { const sd = R.choice([-1, 1]), ax = rnd() < 0.5, ln = U(9, 15); let cx, cy; if (ax) { cx = sd * (pw / 2 + ln / 2); cy = U(-6, 6); } else { cx = U(-6, 6); cy = sd * (pw / 2 + ln / 2); } mb.box(cx, cy, zz, ax ? ln : 8, ax ? 8 : ln, 1.2, 1); for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) mb.box(cx + dx * ((ax ? ln : 8) / 2 - 0.5), cy + dy * ((ax ? 8 : ln) / 2 - 0.5), zz + 1.2, 0.6, 0.6, 0.5, 5); } zz += U(28, 44); }
      for (let q = R.randint(4, 7); q > 0; q--) { const sd = R.choice([-1, 1]), ax = rnd() < 0.5, a0 = U(-0.4, 0.4) * w; for (let r = 0, n = R.randint(2, 5); r < n; r++) { const h = H * U(0.3, 0.95); if (ax) mb.box(sd * (w / 2 + 0.6), a0 + r * 1.2, 0, 0.9, 0.9, h, 1); else mb.box(a0 + r * 1.2, sd * (w / 2 + 0.6), 0, 0.9, 0.9, h, 1); } }
      const z = H; t.top = roof(t, rect(0, 0, w, w), z, 0.3); for (let q = 0; q < 2; q++) { const cx = U(-0.3, 0.3) * w, cy = U(-0.3, 0.3) * w, mh = U(14, 24); mb.box(cx, cy, z, 1.5, 1.5, mh, 1); const jl = U(20, 32), ax = rnd() < 0.5; mb.box(cx + (ax ? jl * 0.3 : 0), cy + (ax ? 0 : jl * 0.3), z + mh, ax ? jl : 1.2, ax ? 1.2 : jl, 1.2, 1); t.beacons.push([cx, cy, z + mh + 1.2]); t.top = max(t.top, z + mh); }
      for (let q = R.randint(2, 4); q > 0; q--) { const p = ngon(U(-0.35, 0.35) * w, U(-0.35, 0.35) * w, U(1.2, 2), 10), h = U(14, 30); mb.prism(p, p, z, z + h, 1); t.top = max(t.top, z + h); }
      { const a = H * U(0.4, 0.8), c = R.choice(['red', 'amber', 'amber']); t.band(rect(0, 0, w + 9.5, w + 9.5), a, c, 0.5, 0.2); } t.shaft = [w, w, H]; R.choice([0, 1]); signsOn(t, w + 5.2, w + 5.2, 40, H, face); return PMEGA;
    };
    K.needle = (t, H) => {
      if (H > 330) H = max(H, U(460, 660)); const r = U(7, 9.5), mb = t.mb, n = 32; mb.prism(ngon(0, 0, r, n), ngon(0, 0, r * 0.8, n), 0, H * 0.9, 0); let zz = U(70, 100);
      const pod = (z, rr, h, c) => { mb.prism(ngon(0, 0, r, n), ngon(0, 0, rr, n), z - 2.5, z, 1); const p = ngon(0, 0, rr, n); mb.prism(p, p, z, z + h, 0); mb.prism(p, ngon(0, 0, r * 0.8, n), z + h, z + h + 2.5, 1); t.band(p, z - 0.3, c, 0.5, 0.3); }; while (zz < H * 0.82) { pod(zz, r + U(4, 6.5), U(4, 7)); zz += U(55, 95); }
      const c = pick(); pod(H * 0.9, r + 10, 10, c); t.band(ngon(0, 0, r + 10, n), H * 0.9 + 9.6, c, 0.5, 0.3); roof(t, ngon(0, 0, r + 7, n), H * 0.9 + 12.5, 0.2); t.top = spire(t, 0, 0, H * 0.9 + 13.8, U(50, 85), 1.3); return PGLASS;
    };
    K.screens = (t, H, bw, bd, face) => {
      H = min(H, U(220, 440)); const w = U(even ? 30 : min(30 * big, bw), min(40 * big, bw)), d = U(26 * big, min(36 * big, bd)), mb = t.mb; mb.box(0, 0, 0, w, d, H, 0); const k = U(0.6, 0.8); if (rnd() < 0.5) { mb.box(0, 0, H, w * k, d * k, H * 0.12, 0); t.top = roof(t, rect(0, 0, w * k, d * k), H * 1.12); } else t.top = roof(t, rect(0, 0, w, d), H);
      let zz = 24; while (zz < H - 6) { mb.box(0, 0, zz, w + 0.9, d + 0.9, 0.5, 1); zz += U(18, 30); } const f = face ? face : R.choice([-1, 1]), sh = H * U(0.42, 0.66), z0 = H * U(0.2, 0.3), mi = R.below(2); t.sign(f * (w / 2 + 0.7), 0, 0.4, d * 0.86, z0, sh, 'scr_' + mi, 3); t.band(rect(f * (w / 2 + 0.7), 0, 1, d * 0.9), z0 - 1, null, 0.6, 0);
      const sy = R.choice([-1, 1]), a = H * U(0.3, 0.5), b = H * U(0.25, 0.42), m = rnd() < 0.5 ? 'scr_' + R.below(2) : 'g_' + pick(); t.sign(0, sy * (d / 2 + 0.7), w * 0.86, 0.4, a, b, m, U(5, 8)); t.shaft = [w, d, H]; signsOn(t, w, d, 30, H * 0.2 + 30, face); return PGLASS;
    };
    K.twin = (t, H, bw, bd) => {
      const mb = t.mb, s = U(15, 18), off = U(11, 13), ax = bw > bd, H2 = H * U(0.7, 0.93), c1 = ax ? [-off, 0] : [0, -off], c2 = ax ? [off, 0] : [0, off], ch = rnd() < 0.5;
      for (const [c, hh] of [[c1, H], [c2, H2]]) { const p = ch ? cham(c[0], c[1], s, s, 3) : rect(c[0], c[1], s, s); mb.prism(p, p, 0, hh * 0.9, 0); const p1 = scl(p, U(0.5, 0.8)); mb.prism(p, p1, hh * 0.9, hh, 0); let zz = U(14, 26); while (zz < hh * 0.9) { const q = scl(p, 1, 0.4); mb.prism(q, q, zz, zz + 0.5, 1); zz += U(16, 30); } t.top = max(t.top, roof(t, p1, hh, 0.4)); if (rnd() < 0.6) t.band(p, hh * 0.9 - 0.3); }
      const gap = 2 * off - s, cc = pick(); for (let q = R.randint(3, 5); q > 0; q--) { const zz = H2 * U(0.2, 0.85); if (ax) { mb.box(0, U(-2, 2), zz, gap, 5.5, 5, 0); t.nb(cc).box(0, 0, zz - 0.5, gap, 6.5, 0.4, 0); } else { mb.box(U(-2, 2), 0, zz, 5.5, gap, 5, 0); t.nb(cc).box(0, 0, zz - 0.5, 6.5, gap, 0.4, 0); } } return PGLASS;
    };
    K.round = (t, H, bw, bd) => {
      const r = U(even ? 14 : min(14 * big, min(bw, bd) / 2 - 1), min(20 * big, min(bw, bd) / 2 - 1)), mb = t.mb, n = 64, tiers = R.choice([1, 2, 3]), hs = Array.from({length: tiers - 1}, () => U(0.55, 0.9)).sort((a, b) => a - b).concat(1); let z = 0, k = 1;
      for (let ti = 0; ti < tiers; ti++) { const top = H * hs[ti], p = ngon(0, 0, r * k, n); mb.prism(p, p, z, top, 0); let zz = z + U(10, 20); while (zz < top - 3) { const q = ngon(0, 0, r * k + 0.5, n); mb.prism(q, q, zz, zz + 0.5, 1); zz += U(14, 24); } if (rnd() < 0.6) t.band(p, top - 0.4, null, 0.6, 0.3); z = top; k *= U(0.74, 0.86); }
      k /= 0.8; const rr = r * k; if (rnd() < 0.6) { for (const [a, b, h] of [[1, 0.82, 6], [0.82, 0.5, 5], [0.5, 0.12, 4]]) { mb.prism(ngon(0, 0, rr * a, n), ngon(0, 0, rr * b, n), z, z + h, 6); z += h; } t.top = spire(t, 0, 0, z, U(15, 40), 0.6); } else t.top = roof(t, ngon(0, 0, rr, n), z); return t.fac.startsWith('f_glass') ? PGLASS : PLOW;
    };
    K.low = (t, H, bw, bd) => {
      const mb = t.mb; for (let q = R.randint(3, 5); q > 0; q--) {
        const w = U(14, 26), d = U(14, 24), cx = U(-0.5, 0.5) * (bw - w), cy = U(-0.5, 0.5) * (bd - d), h = U(35, 150); mb.box(cx, cy, 0, w, d, h, 0); let zz = U(10, 20); while (zz < h - 4) { mb.box(cx, cy, zz, w + 0.8, d + 0.8, 0.5, 6); zz += U(10, 22); } const top = roof(t, rect(cx, cy, w, d), h, 1.6); t.top = max(t.top, top);
        if (rnd() < 0.5) { const sw = U(10, min(18, w)), sh = U(6, 11), ax = rnd() < 0.5, m = rnd() < 0.35 ? 'scr_' + R.below(2) : 'g_' + pick(); t.sign(cx, cy, ax ? sw : 0.35, ax ? 0.35 : sw, h + 5.5, sh, m, U(2.2, 3.6)); for (const e of [-1, 1]) mb.box(cx + (ax ? e * sw * 0.35 : 0), cy + (ax ? 0 : e * sw * 0.35), h + 1.3, 0.4, 0.4, 4.4, 1); }
        if (rnd() < 0.4) t.band(rect(cx, cy, w, d), h + 0.4); } return PLOW;
    };
    // one building over two blocks: two legs joined high up, the cross street running through the opening
    const arch = (t, H, span) => { const mb = t.mb, w = U(34, 42), d = U(26, 32), zb = H * U(0.42, 0.55); for (const sd of [-1, 1]) mb.box(0, sd * span / 2, 0, w, d, zb, 0); mb.box(0, 0, zb, w + 3, span + d + 3, 1.2, 1); mb.box(0, 0, zb + 1.2, w, span + d, H - zb, 0); let zz = zb + 20; while (zz < H - 5) { mb.box(0, 0, zz, w + 1, span + d + 1, 0.5, 1); zz += U(18, 30); }
      const c = pick(); t.nb(c).box(0, 0, zb - 0.5, w - 2, span - d - 2, 0.5, 0); t.band(rect(0, 0, w, span + d), H - 0.4, c); for (const x of arange(-w / 2 + 3, w / 2, 6)) for (const y of arange(-(span - d) / 2 + 3, (span - d) / 2, 6)) mb.box(x, y, zb - 0.3, 0.8, 0.8, 0.3, 2); t.top = roof(t, rect(0, 0, w, span + d), H); return {...PSLAB, dens: 1, themef: 0.3}; };
    K.twist = (t, H, bw, bd) => {
      const w = U(even ? 24 : min(24 * big, bw - 6), min(32 * big, bw - 6)), mb = t.mb, base = rnd() < 0.5 ? cham(0, 0, w, w, w * 0.18) : rect(0, 0, w, w), n = max(8, floor(H / 11)), tw = U(55, 120) * PI / 180 * R.choice([-1, 1]), tp = U(0.62, 0.85); let p = base; const at = f => { const a = tw * f, c = cos(a), s = sin(a), k = 1 - (1 - tp) * f; return base.map(([x, y]) => [(x * c - y * s) * k, (x * s + y * c) * k]); };
      for (let i = 0; i < n; i++) { const f0 = i / n, f1 = (i + 1) / n; p = at(f1); mb.prism(at(f0), p, H * f0, H * f1, 0, false); if (i % 3 === 2) { const q = scl(p, 1, 0.45); mb.prism(q, q, H * f1 - 0.25, H * f1 + 0.25, 1); } } if (rnd() < 0.6) t.band(p, H - 0.4); t.top = roof(t, p, H, 0.5); if (rnd() < 0.5) t.top = spire(t, 0, 0, H + 1.3, U(25, 60)); return PGLASS;
    };
    K.curve = (t, H, bw, bd) => {
      const r0 = U(even ? 14 : min(14 * big, min(bw, bd) / 2 - 1), min(19 * big, min(bw, bd) / 2 - 1)), C = [1, 1, U(0.6, 0.8)], e = R.choice(C), mb = t.mb, n = 56, segs = max(10, floor(H / 9)), kind = R.choice(['vase', 'bullet', 'waist']), ph = U(0, 1);
      const rr = f => kind === 'vase' ? r0 * (0.8 + 0.2 * cos(2 * PI * (f * 0.9 + ph * 0.3))) : kind === 'bullet' ? r0 * max(0.12, sqrt(max(0, 1 - f ** 3.2))) : r0 * (0.72 + 0.28 * (2 * f - 1) ** 2), pg = f => ngon(0, 0, rr(f), n, 0, e); let p = pg(0);
      for (let i = 0; i < segs; i++) { const f0 = i / segs, f1 = (i + 1) / segs; p = pg(f1); mb.prism(pg(f0), p, H * f0, H * f1, 0, false); if (i % 2 === 1 && f1 < 0.97) { const q = scl(p, 1, 0.4); mb.prism(q, q, H * f1 - 0.2, H * f1 + 0.2, 1); } }
      if (kind === 'bullet') t.top = spire(t, 0, 0, H - 2, U(20, 45), 0.8); else t.top = roof(t, p, H, 0.5); if (rnd() < 0.5) t.band(pg(U(0.5, 0.9)), H * 0.7, null, 0.6, 0.35); return PGLASS;
    };
    // shops and concourses under a tower: terraces stepping back, brightly lit, with lights and pools on the roofs
    function podium(i, x, y, bw, bd) {
      const t = new T(i, x, y, R.choice([...FACS.conc, 'f_glass_black'])); let w = bw, d = bd, z = 0;
      for (let q = R.randint(1, 3); q > 0; q--) {
        const h = U(9, 22); t.mb.box(0, 0, z, w, d, h, 0); z += h; t.mb.box(0, 0, z, w + 0.6, d + 0.6, 1, 6); t.mb.box(0, 0, z + 1, w - 0.6, d - 0.6, 0.1, 3); for (let r = R.randint(4, 12); r > 0; r--) t.mb.box(U(-0.47, 0.47) * w, U(-0.47, 0.47) * d, z + 1.1, 0.35, 0.35, 0.3, 2);
        if (rnd() < 0.25) t.mb.box(U(-0.3, 0.3) * w, U(-0.42, 0.42) * d, z + 1.1, U(5, 9), 4, 0.2, 4); if (rnd() < 0.5) t.band(rect(0, 0, w, d), z + 0.2); z += 1; w -= U(4, 10); d -= U(4, 8);
      }
      for (const sx of [-1, 1]) { let yy = -bd / 2 + 3; while (yy < bd / 2 - 3) { const wd = U(3, 7); t.mb.box(sx * (bw / 2 + 0.12), yy + wd / 2, 0.6, 0.15, wd * 0.85, 3, R.choice([2, 2, 4])); t.mb.box(sx * (bw / 2 + 0.9), yy + wd / 2, 3.9, 1.8, wd * 0.95, 0.2, 1); yy += wd + U(0.5, 3); } }
      const sm = new Map(); for (let q = R.randint(8, 18); q > 0; q--) { const c = R.choice(['cyan', 'amber', 'red', 'green', 'pink', 'magenta', 'cyan', 'amber']), sw = U(2, 9), sh = U(1.5, 5), zz = U(3.5, max(4, 11 - sh)); if (!sm.has(c)) sm.set(c, []); if (rnd() < 0.5) { const f = R.choice([-1, 1]); sm.get(c).push({cx: f * (bw / 2 + 0.5), cy: U(-0.45, 0.45) * (bd - sw), z: zz, w: 0.3, d: sw, h: sh, ax: true, f}); } else { const cx = U(-0.45, 0.45) * (bw - sw), f = R.choice([-1, 1]); sm.get(c).push({cx, cy: f * (bd / 2 + 0.5), z: zz, w: sw, d: 0.3, h: sh, ax: false, f}); } }
      for (const [c, l] of sm) { const g = U(1.2, 2.2); for (const s of l) signs.push({...s, x: x + s.cx, y: y + s.cy, mat: 'g_' + c, g, sd: 0, go: 0, gt: 0, low: true}); }
      t.band(rect(0, 0, bw, bd), 3, R.choice(['pink', 'amber', 'cyan', 'cyan', 'amber']), 0.9, 0.15);
      for (let q = R.choice([1, 2, 2, 3]); q > 0; q--) { const z0 = max(4, U(0.1, 0.5) * z), cx = R.choice([-1, 1]) * (bw / 2 + 1.7), cy = U(-0.4, 0.4) * bd, h = min(U(18, 28), max(8, z - z0 + 6)); t.sign(cx, cy, 3, 0.4, z0, h, 'g_' + R.choice(['red', 'amber', 'green', 'pink', 'cyan']), 2.9); }
      t.finish({...PPOD, themec: PAL[R.choice(['pink', 'cyan', 'magenta', 'amber'])]}, 'POD'); return t;
    }
    // things bolted onto a tower: outside lift cores, pods hanging off the side with a light under them, and fins
    function greeble(t) {
      if (!t.shaft) return; const [w, d, h0] = t.shaft, mb = t.mb;
      for (let q = R.randint(0, 2); q > 0; q--) { const sx = R.choice([-1, 1]), hh = h0 * U(0.6, 1), yy = U(-0.3, 0.3) * d; mb.box(sx * (w / 2 + 1.7), yy, 0, 3.2, 3.4, hh, 1); mb.box(sx * (w / 2 + 1.7), yy, hh, 0.5, 0.5, 0.5, 5); }
      for (let q = R.randint(0, 3); q > 0; q--) { const sy = R.choice([-1, 1]), zz = U(0.2, 0.85) * h0, xx = U(-0.3, 0.3) * w; mb.box(xx, sy * (d / 2 + 3), zz, 8, 6, 4.2, 0); t.nb().box(xx, sy * (d / 2 + 3), zz - 0.4, 8, 6, 0.3, 0); }
      if (rnd() < 0.3) for (const yy of arange(-d / 2 + 2.25, d / 2, 4.5)) for (const sx of [-1, 1]) mb.box(sx * (w / 2 + 0.5), yy, 20, 0.9, 0.3, h0 - 20, 1);
      if (rnd() < 0.5) { const sx = R.choice([-1, 1]), sy = R.choice([-1, 1]), hh = min(U(40, 75), h0 * 0.5), z = min(U(60, 160), max(20, h0 - hh - 10)); t.sign(sx * (w / 2 + 2.6), sy * (d / 2 - 1), 4, 0.4, z, hh, 'g_' + R.choice(['amber', 'red', 'pink', 'cyan', 'amber']), 3.8); }
      if (rnd() < 0.14) { const c = R.choice(['cyan', 'cyan', 'amber']); for (const sx of [-1, 1]) for (const sy of [-1, 1]) t.nb(c).box(sx * (w / 2 + 0.75), sy * (d / 2 + 0.75), 25, 0.3, 0.3, h0 - 25, 0); }
    }

    // ---------------------------------------------------------------- the city: six columns of blocks to each side of the avenue, twenty rows
    const log_ = [], spans = [];      // (spans: the bridges, for the flying traffic to keep clear of)
    // where the streets run: the cross streets (their y), the side streets on either hand (their x), and stretches of them that were built over
    let CROSS = Array.from({length: ROWS}, (_, j) => 60 * j), SIDES = [-1, 1].map(() => [0, 1, 2, 3, 4].map(k => AVE + 59 + 70 * k)), OVER_ = []; const closed = (x, y) => { for (const b of OVER_) if (x > b[0] && x < b[1] && y > b[2] && y < b[3]) return true; return false; };
    const lots = [], squares = [];
    /* streets that make blocks of many sizes. Some blocks swallow the street to the next one; then each is cut into lots. A lot: { x, y, w, d, sgn, front (on the avenue), arch } */
    function blocks() {
      const r = own(seed * 13 + 5), u = (a, b) => a + (b - a) * r(), one = l => l[floor(r() * l.length)];
      CROSS = [0, 90, 150, 210]; for (;;) { const at = CROSS.at(-1), left = LEN - at; if (left < 130) { if (left > 112) CROSS.push(at + round(left / 2)); break; } CROSS.push(at + min(left - 54, round(one([54, 58, 64, 74, 88, 104, 126]) * u(0.95, 1.05)))); }
      SIDES = [-1, 1].map(() => { let w; do { w = Array.from({length: one([5, 6, 6])}, () => one([40, 44, 52, 60, 72, 88, 104])); const all = w.reduce((a, b) => a + b, 0), k = (404 - 16 * (w.length - 1)) / all; w = w.map(v => v * k); } while (min(...w) < 38 || max(...w) > 112 || w[0] > 80); let x = 23; return w.slice(0, -1).map(v => (x += v + 16) - 8); });
      const N = CROSS.length;
      [-1, 1].forEach((sgn, q) => {
        const X = SIDES[q], col = Array.from({length: X.length + 1}, (_, k) => [k ? X[k - 1] + 8 : 23, k < X.length ? X[k] - 8 : 427]), row = CROSS.map((y, j) => [y + 8, (j + 1 < N ? CROSS[j + 1] : LEN) - 8]), used = new Set(), key = (k, j) => k + ',' + j;
        // two buildings that stand across a street
        const [ak, aj] = q ? [2, 0] : [1, 1]; for (const j of [aj, aj + 1]) used.add(key(ak, j)); const y0 = (row[aj][0] + row[aj][1]) / 2, y1 = (row[aj + 1][0] + row[aj + 1][1]) / 2; lots.push({x: sgn * (col[ak][0] + col[ak][1]) / 2, y: (y0 + y1) / 2, sgn, arch: y1 - y0, w: 40, d: 40, k: ak});
        for (let j = 0; j < N; j++) for (let k = 0; k < col.length; k++) {
          if (used.has(key(k, j))) continue; used.add(key(k, j)); let [x0, x1] = col[k], [a, b] = row[j]; const what = r();
          if (what < 0.17 && j + 1 < N && CROSS[j + 1] !== 150 && !used.has(key(k, j + 1)) && row[j + 1][1] - a < 190) { used.add(key(k, j + 1)); b = row[j + 1][1]; } else if (what < 0.32 && k + 1 < col.length && !used.has(key(k + 1, j)) && col[k + 1][1] - x0 < 170) { used.add(key(k + 1, j)); x1 = col[k + 1][1]; }
          if (b > row[j][1] || x1 > col[k][1]) OVER_.push(sgn > 0 ? [x0 - 1, x1 + 1, a - 1, b + 1] : [-x1 - 1, -x0 + 1, a - 1, b + 1]);
          if (j > 1 && (x1 - x0) * (b - a) < 5200 && r() < 0.06) { squares.push([sgn * (x0 + x1) / 2, (a + b) / 2, x1 - x0, b - a]); continue; }
          const cut = (x0, x1, a, b) => { const w = x1 - x0, d = b - a, lie = w > d, l = lie ? w : d, t = lie ? d : w;
            if (l > 78 && !(l < 112 && t > 52 && r() < 0.45)) { const p = max(38, min(l - 42, l * u(0.36, 0.64))); if (lie) { cut(x0, x0 + p, a, b); cut(x0 + p + 4, x1, a, b); } else { cut(x0, x1, a, a + p); cut(x0, x1, a + p + 4, b); } return; }
            lots.push({x: sgn * (x0 + x1) / 2, y: (a + b) / 2, w, d, sgn, front: x0 < 24, k: floor((x0 - 23) / 66)}); };
          cut(x0, x1, a, b);
        }
      });
      lots.sort((a, b) => a.y - b.y);
    }
    // the towers on those lots, and the bridges between neighbours. Gives what stands where, as city() keeps it
    function town(ave, others, FAM, G, ALL, bridge) {
      let i = 0, media = 0; const up = [];
      for (const l of lots) {
        const {x, y, w, d, sgn, front, k} = l; big = 1; if (l.arch) { const t = new T(i++, x, y, R.choice([...FACS.conc, ...FACS.glass])), pr = arch(t, U(300, 430), l.arch); t.finish(pr); log_.push(t); continue; }
        const thin = min(w, d), long = max(w, d); let kind; for (let q = 0; q < 40; q++) { kind = front && ave.length ? ave[ave.length - 1] : R.choice(others); const ok = !(thin < 46 && (kind === 'mega' || kind === 'slab')) && !(kind === 'twin' && (thin < 38 || long < 50)) && !(thin > 60 && kind === 'needle'); if (front && ave.length) ok ? ave.pop() : ave.unshift(ave.pop()); if (ok) break; }
        big = clamp((thin - 8) / 40, 1, 1.75); if (kind !== 'low' && rnd() < 0.85) log_.push(podium(i, x, y, w, d));
        const small_ = rnd() < (thin < 44 ? 0.3 : 0.16), H = front ? (y < 120 ? U(150, 235) : small_ ? U(80, 160) : rnd() < 0.5 ? U(170, 320) : U(380, 640)) : small_ ? U(70, 160) : y < 180 && k <= 1 ? U(170, 300) : U(160, 580) * (1 - 0.05 * k) * (big > 1.3 ? 1.1 : 1);
        const tx = x + U(-0.06, 0.06) * (w - 28), ty = y + U(-0.05, 0.05) * (d - 28), t = new T(i, tx, ty, R.choice(kind !== 'round' || rnd() < 0.7 ? FACS[FAM[kind]] : FACS.conc)), pr = K[kind](t, H, w - 8, d - 6, front ? -sgn : 0); t.kind = kind; greeble(t); const S = t.shaft, j = floor(y / 60);
        if (k <= 1 && S && y >= 60 && y < 720 && rnd() < 0.5) { const hs = min(U(45, 90), S[2] * 0.35), z = S[2] * U(0.5, 0.62); t.sign(0, -(S[1] / 2 + 1), min(30, S[0] * 0.8), 0.4, z, hs, 'scr_' + R.choice([0, 1, 1, 2]), 3); }
        if (front && S && y < 540 && rnd() < 0.5 && media < 99) { t.sign(-sgn * (S[0] / 2 + 0.8), 0, 0.4, min(30, S[1] * 0.9), max(40, S[2] * 0.25), min(120, S[2] * 0.5), 'scr_' + [1, 1, 0][media % 3], 3); media++; }
        t.finish(pr); log_.push(t); ALL.push([tx, ty]); if (S) { const g = {x: tx, y: ty, w: S[0], d: S[1], h0: S[2], k, j, sgn, front}; G.set(sgn + ',' + i, g); up.push(g); } i++;
      }
      big = 1; for (const a of up) for (const b of up) {
        const zt = min(a.h0, b.h0) - 12, gx = b.x - b.w / 2 - a.x - a.w / 2, gy = b.y - b.d / 2 - a.y - a.d / 2;
        if (a.front && b.front && a.sgn < b.sgn && abs(a.y - b.y) < min(a.d, b.d) - 9) for (let q = 0; q < 2; q++) { if (zt > 110 && rnd() < 0.55) bridge((a.x + a.w / 2 + b.x - b.w / 2) / 2, (a.y + b.y) / 2, gx, 6.5, U(100, min(zt, 300))); }
        else if (a.sgn === b.sgn && zt > 70 && gy > 5 && gy < 46 && abs(a.x - b.x) < min(a.w, b.w) / 2 - 4) { if (rnd() < 0.42) bridge((a.x + b.x) / 2, a.y + a.d / 2 + gy / 2, 6.5, gy, U(60, min(zt, 330))); }
        else if (a.sgn === b.sgn && zt > 70 && gx > 5 && gx < 40 && abs(a.y - b.y) < min(a.d, b.d) / 2 - 4 && rnd() < 0.3) bridge(a.x + a.w / 2 + gx / 2, (a.y + b.y) / 2, gx, 6.5, U(60, min(zt, 330)));
      }
      // open squares: lamps round them, and something low and lit in the middle
      for (const [x, y, w, d] of squares) { for (const a of arange(-w / 2 + 4, w / 2, 11)) for (const s of [-1, 1]) tiny.push([x + a, y + s * (d / 2 - 4), 6, 0.4, 0.4, 0.2, 'lamp']); for (const a of arange(-d / 2 + 15, d / 2 - 10, 11)) for (const s of [-1, 1]) tiny.push([x + s * (w / 2 - 4), y + a, 6, 0.4, 0.4, 0.2, 'lamp']); log_.push(podium(i++, x, y, w * 0.45, d * 0.4)); lights.push({k: 'point', x, y: y - d * 0.36, z: 12, e: 9e3, c: [1, 0.78, 0.55], street: true}); }
    }
    function city() {
      const ave = ['glass', 'deco', 'mega', 'screens', 'twist', 'twin', 'needle', 'low', 'curve', 'slab']; R.shuffle(ave); const many = (o) => Object.entries(o).flatMap(([k, n]) => Array(n).fill(k)), others = many({glass: 5, deco: 4, slab: 5, mega: 3, screens: 2, round: 3, twin: 2, needle: 1, low: 4, twist: 3, curve: 4}), FAM = {glass: 'glass', deco: 'conc', slab: 'conc', mega: 'metal', needle: 'glass', screens: 'glass', twin: 'glass', round: 'glass', low: 'conc', twist: 'glass', curve: 'glass'};
      const G = new Map(), roofs = [], ALL = []; let i = 0, media = 0;
      if (!even) blocks(); else for (const sgn of [-1, 1]) for (let k = 0; k < 6; k++) { const xc = AVE + 24 + 70 * k; for (let j = 0; j < ROWS; j++) {
        const yc = 30 + 60 * j, key = sgn + ',' + k + ',' + j; if (key === '-1,1,2' || key === '1,2,1') continue;
        if (key === '-1,1,1' || key === '1,2,0') { const H = U(300, 430), t = new T(i, sgn * xc, yc + 30, R.choice([...FACS.conc, ...FACS.glass])), pr = arch(t, H, 60); t.finish(pr); log_.push(t); i++; continue; }
        const kind = k === 0 ? (ave.length ? ave.pop() : R.choice(['glass', 'deco', 'mega', 'screens', 'twist', 'twin', 'needle', 'low', 'curve', 'slab', 'round', 'glass'])) : R.choice(others), bw = 54, bd = 44; if (kind !== 'low' && rnd() < 0.85) log_.push(podium(i, sgn * xc, yc, bw, bd));
        const H = k === 0 ? (j < 2 ? U(150, 235) : rnd() < 0.5 ? U(170, 320) : U(400, 640)) : j < 3 && k === 1 ? U(170, 300) : U(160, 580) * (1 - 0.05 * k), tx = sgn * xc + U(-4, 4), ty = yc + U(-3, 3), t = new T(i, tx, ty, R.choice(kind !== 'round' || rnd() < 0.7 ? FACS[FAM[kind]] : FACS.conc)), pr = K[kind](t, H, bw - 8, bd - 6, k === 0 ? -sgn : 0); t.kind = kind;
        greeble(t); const S = t.shaft;
        if (k <= 1 && S && j >= 1 && j < 12 && rnd() < 0.6) { const hs = min(U(45, 90), S[2] * 0.35), z = S[2] * U(0.5, 0.62); t.sign(0, -(S[1] / 2 + 1), min(30, S[0] * 0.8), 0.4, z, hs, 'scr_' + R.choice([0, 1, 1, 2]), 3); }      // media walls facing the way you come
        if (k === 0 && S && j < 9 && rnd() < 0.6 && media < 99) { t.sign(-sgn * (S[0] / 2 + 0.8), 0, 0.4, min(30, S[1] * 0.9), max(40, S[2] * 0.25), min(120, S[2] * 0.5), 'scr_' + [1, 1, 0][media % 3], 3); media++; }      // and full-height ones facing the avenue
        t.finish(pr); log_.push(t); if (S) G.set(key, {x: tx, y: ty, w: S[0], d: S[1], h0: S[2], k, j, sgn}); if (t.top > 250) roofs.push([tx, ty, t.top]); ALL.push([tx, ty]); i++;
      } }
      // skybridges: across the avenue, and between neighbours along the street
      const bridge = (cx, cy, wx, wy, zz) => {
        spans.push([cx, cy, wx, wy, zz]);
        const mb = new MB(), lie = wx > wy; mb.box(0, 0, 0, wx, wy, 5.5, 0); mb.box(0, 0, 5.5, wx + (lie ? 0 : 1), wy + (lie ? 1 : 0), 0.6, 1); const fm = R.choice(FACS.glass); for (const q of arange(-max(wx, wy) / 2 + 2, max(wx, wy) / 2, 4)) if (lie) mb.box(q, 0, -0.9, 0.5, wy + 0.9, 7.4, 1); else mb.box(0, q, -0.9, wx + 0.9, 0.5, 7.4, 1);
        for (const e of [-1, 1]) mb.box(lie ? 0 : e * wx * 0.4, lie ? e * wy * 0.4 : 0, -1.6, lie ? wx : 0.5, lie ? 0.5 : wy, 0.8, 1); const o = props({...PGLASS, dens: 3, themef: 0.8, themec: [1, 0.6, 0.3]}); o.rel = relief(o, mb, fm, cx, cy, false); put(mb, [fm, 'trim'], cx, cy, zz, {o});
        const nm = new MB(); nm.box(0, 0, -0.5, lie ? wx : 0.5, lie ? 0.5 : wy, 0.5, 0); put(nm, ['n_' + pick()], cx + (lie ? 0 : 3.5), cy + (lie ? 3.5 : 0), zz);
      };
      if (!even) town(ave, others, FAM, G, ALL, bridge);
      else for (let j = 0; j < ROWS; j++) { const a = G.get('-1,0,' + j), b = G.get('1,0,' + j); for (let r = 0; r < 2; r++) if (a && b && rnd() < 0.6) { const zt = min(a.h0, b.h0) - 12; if (zt > 110) { const x0 = a.x + a.w / 2, x1 = b.x - b.w / 2, y = (a.y + b.y) / 2 + U(-8, 8); bridge((x0 + x1) / 2, y, x1 - x0, 6.5, U(100, min(zt, 300))); } } }
      if (even) for (const sgn of [-1, 1]) for (let k = 0; k < 5; k++) for (let j = 0; j < ROWS - 1; j++) { const a = G.get(sgn + ',' + k + ',' + j), b = G.get(sgn + ',' + k + ',' + (j + 1)); if (a && b && rnd() < 0.5) { const zt = min(a.h0, b.h0) - 12; if (zt > 70) { const y0 = a.y + a.d / 2, y1 = b.y - b.d / 2; bridge((a.x + b.x) / 2, (y0 + y1) / 2, 6.5, y1 - y0, U(60, min(zt, 330))); } } }
      flying(); giants(G); streets(); washes(ALL); return {G, ALL};
    }
    // the flying cars Blender had. They are lanes of light now (traffic, below); the dice are still thrown, so that what comes after them falls as it did
    const flyers = [];
    function flying() {
      const SH = [[[0.55, 0.86, 0.98, 1, 1, 0.97, 0.9, 0.72], [0.42, 0.24, 0.14, 0.1, 0.1, 0.13, 0.2, 0.36], [0.52, 0.6, 0.66, 0.7, 0.72, 0.72, 0.7, 0.6]], [[0.35, 0.7, 0.92, 1, 1, 1, 0.95, 0.85], [0.36, 0.2, 0.12, 0.1, 0.1, 0.1, 0.16, 0.3], [0.44, 0.56, 0.66, 0.74, 0.78, 0.8, 0.8, 0.72]], [[0.8, 0.95, 1, 1, 1, 1, 0.98, 0.92], [0.3, 0.16, 0.1, 0.08, 0.08, 0.08, 0.1, 0.2], [0.62, 0.84, 0.94, 0.96, 0.96, 0.96, 0.94, 0.86]]], CAN = [[0.3, 0.82, 0.72, 1], [0.36, 0.92, 0.7, 1.02], [0.04, 0.3, 0.93, 1]];
      for (const lz of [110, 160, 214]) for (const lx of [-12, -7.5, 7.5, 12]) { let yy = U(125, 180); while (yy < LEN - 3) {
        const x = lx + U(-0.7, 0.7), z = lz + U(-1.2, 1.2), dr = lx > 0 ? 1 : -1, big = rnd() < 0.12, kv = big ? 2 : R.choice([0, 0, 1]); let L = 7.4, W = 2.4, H = 2.4; if (!big) { L = U(3.7, 4.4); W = U(1.65, 1.85); H = U(1.1, 1.3); } const bank = U(-0.2, 0.2), yaw = U(-0.05, 0.05), pit = U(-0.03, 0.03);
        const body = R.choice([0, 0, 0, 6, 7]), glass = R.choice([9, 10, 10]), blink = rnd() < 0.3 ? R.choice([4, 5]) : 0; flyers.push({x, y: yy, z, dr, L, W, H, bank, yaw, pit, sh: SH[kv], can: CAN[kv], body: {0: 'carbody', 6: 'car_red', 7: 'car_pearl'}[body], lit: glass === 10, blink}); yy += rnd() < 0.6 ? U(11, 24) : U(70, 230); } }
    }
    // giant signs high on distant towers
    function giants(G) {
      const keys = [...G.values()].sort((a, b) => a.sgn - b.sgn || a.k - b.k || a.j - b.j); for (const g of keys) if (g.k <= 2 && g.j >= 5 && g.j <= 15 && g.h0 > 230 && R2.random() < 0.5) {
        const t = new T(0, g.x, g.y, 'f_glass_black'), hh = min(R2.uniform(38, 75), g.h0 * 0.25), z = g.h0 - hh - R2.uniform(4, 25), m = R2.choice(['scr_0', 'scr_1', 'scr_2', 'g_red', 'g_cyan', 'g_magenta', 'g_amber']); t.sign(0, -(g.d / 2 + 1.2), min(30, g.w * 0.85), 0.4, z, hh, m, R2.uniform(8, 13)); t.finish({...PGLASS}, 'SGN'); }
    }
    // raised roads along the avenue and a rail line across it; the ground, its traffic, lamps, paint
    const cars = [], tiny = [];
    function streets() {
      const rd = new MB(), S = LEN / 60; for (const sx of [-1, 1]) { for (let s = 0; s < S; s++) { const y = (s + 0.5) * 60; rd.box(sx * 12.5, y, 28, 9, 60, 1.2, 3); rd.box(sx * 8.1, y, 28.6, 0.3, 60, 1.5, 6); rd.box(sx * 16.9, y, 28.6, 0.3, 60, 1.5, 6); } for (const y of arange(15, LEN, 30)) rd.box(sx * 12.5, y, 0, 2.2, 2.2, 28, 6); for (const y of arange(4, LEN, 8)) { rd.box(sx * 12.5, y, 29.2, 0.4, 3, 0.1, 2); rd.box(sx * 16.7, y + 4, 29.2, 0.5, 0.5, 4.5, 2); } }
      rd.box(0, 150, 72, 2 * XT, 7, 1.5, 1); for (const x of arange(-XT + 20, XT, 46)) if (abs(x) > 24) rd.box(x, 150, 0, 2.5, 2.5, 72, 6); rd.box(-40, 150, 73.5, 110, 3.4, 3.6, 0);
      const o = props({bay: 2, flr: 3.6, dens: 2.2, themef: 0.9, themec: [1, 0.75, 0.45]}); o.rel = relief(o, rd, 'f_glass_black', 0, 0, false); put(rd, ['f_glass_black', 'trim', 'roofl', 'roof', 'pool', 'redl', 'stone'], 0, 0, 0, {o});
      const hw = () => rnd() < 0.8 ? U(6.5, 11) : U(16, 60), car = (x, y, z, ax, dr) => !closed(x, y) && cars.push({x, y, z, ax, dr, q: U(0.18, 0.3), big: rnd() < 0.1, c: R.choice([0, 0, 1, 2, 3])});
      for (const lx of [-17.5, -14, -10.5, -7, -4.4, -1.9, 1.9, 4.4, 7, 10.5, 14, 17.5]) for (const zz of abs(lx) === 10.5 || abs(lx) === 14 ? [0.9, 29.9] : [0.9]) { let y = U(0, 20); while (y < LEN) { car(lx, y, zz, false, lx > 0 ? 1 : -1); y += hw(); } }
      for (const Y of CROSS) { for (const dy of [-3.5, 3.5]) { let x = -XT; while (x < XT) { car(x, Y + dy, 0.9, true, dy > 0 ? 1 : -1); x += hw(); } } for (const x of arange(-XT + 15, XT, 30)) if (abs(x) > 22 && !closed(x, Y)) tiny.push([x, Y + 5.5, 9, 0.4, 0.4, 0.2, 'lamp']); }
      for (const sgn of [-1, 1]) { for (const X of SIDES[sgn > 0 ? 1 : 0]) for (const dx of [-2.5, 2.5]) { let y = U(0, 12); while (y < LEN) { car(sgn * X + dx, y, 0.9, false, dx > 0 ? 1 : -1); y += hw(); } } for (const y of arange(15, LEN, 30)) tiny.push([sgn * 20.5, y, 10, 0.4, 0.4, 0.2, 'lamp']); }
      for (const x of [-15.75, -12.25, -8.75, -5.7, -3.15, 3.15, 5.7, 8.75, 12.25, 15.75]) for (const y of arange(0, LEN, 9)) tiny.push([x, y, 0.52, 0.15, 3, 0.03, 'paint']); for (const Y of CROSS) for (const s of [-1, 1]) for (const x of arange(-18, 18.1, 1.2)) tiny.push([x, Y + s * 8.5, 0.52, 0.6, 3, 0.03, 'paint']);
    }
    // floodlights at the feet of towers, washing their walls from below, and pools of street light
    function washes(ALL) {
      for (const [x, y] of ALL) for (const sd of [-1, 1]) if (rnd() < 0.3) { const a = U(26, 34), e = U(1.6e5, 4e5), c = R.choice([[1, 0.7, 0.42], [1, 0.78, 0.55], [0.9, 0.95, 1], [1, 0.74, 0.5], [0.4, 0.75, 1]]), ax = rnd() < 0.5, off = 18 + U(5, 9), l = hypot(0.13, 1); lights.push({k: 'spot', x: x + (ax ? sd * off : 0), y: y + (ax ? 0 : sd * off), z: U(25, 60), e, c, n: [ax ? -sd * 0.13 / l : 0, ax ? 0 : -sd * 0.13 / l, 1 / l], a: a * PI / 180}); }
      const pool = (x, y) => { const e = U(2.6e3, 6.5e3), c = R.choice([[1, 0.6, 0.25], [1, 0.55, 0.2], [0.3, 0.8, 1], [1, 0.8, 0.6]]); lights.push({k: 'point', x, y, z: U(8, 11), e, c, street: true}); };
      for (const Y of CROSS) for (const x of arange(-XT + 15, XT, 30)) if (abs(x) > 22 && !closed(x, Y)) { const a = x + U(-7, 7); pool(a, Y + R.choice([-5.5, 5.5])); }
      for (const s of [-1, 1]) { for (const y of arange(15, LEN, 30)) pool(s * 20.5, y + U(-7, 7)); for (const X of SIDES[s > 0 ? 1 : 0]) for (const y of arange(10, LEN, 30)) if (!closed(s * X, y)) { const a = s * X + R.choice([-4.5, 4.5]); pool(a, y + U(-7, 7)); } }
    }

    // ================================================================ from the plan to light and tiles. In metres still
    let plan = null, GROUPS = [];
    const V = 4, VX = 240, VY = LEN / V, VZ = 180, solid = new Uint8Array(VX * VY * VZ), faceOfSign = new Map(), X0 = -VX * V / 2, wy = b => ((b % VY) + VY) % VY;
    // is a point inside a prism? (its sides may lean)
    const inside = (p, x, y, z, more = 0) => { x -= p.x; y -= p.y; z -= p.z; if (z < p.z0 || z >= p.z1) return false; const t = (z - p.z0) / (p.z1 - p.z0), a = p.p0, b = p.p1, n = a.length; for (let i = 0; i < n; i++) { const j = i + 1 === n ? 0 : i + 1, ax = mix(a[i][0], b[i][0], t), ay = mix(a[i][1], b[i][1], t), bx = mix(a[j][0], b[j][0], t), by = mix(a[j][1], b[j][1], t), l = hypot(bx - ax, by - ay); if ((bx - ax) * (y - ay) - (by - ay) * (x - ax) < -more * l) return false; } return true; };
    function prepare() {
      plan = OTHER ? OTHER.plan(tools) : city(); let last = null, key = '';
      if (!even && !OTHER) { shine = new Uint8Array(VX * VY); for (let b = 0; b < VY; b++) for (let a = 0; a < VX; a++) { const x = X0 + (a + 0.5) * V, y = (b + 0.5) * V, l = abs(x); let v = l < 23 ? 1 : 0; if (!closed(x, y)) { if (CROSS.some(c => abs(y - c) < 6 || abs(y - c - LEN) < 6)) v |= 2; if (SIDES[x > 0 ? 1 : 0].some(c => c < 260 && abs(l - c) < 5)) v |= 4; } shine[a + VX * b] = v; } }
      parts.forEach((p, i) => { const k = p.x + ',' + p.y, [w, d] = p.p0 === p.p1 ? span(p.p0) : (() => { const a = span(p.p0), b = span(p.p1); return [max(a[0], b[0]), max(a[1], b[1])]; })(); p.w = w; p.d = d; if (k !== key) { GROUPS.push(last = []); key = k; } p.g = GROUPS.length - 1; if (min(w, d) > 3 && p.z1 - p.z0 > 1.7) last.push(p); });
      for (const p of parts) if (min(p.w, p.d) > 3 && (p.z1 - p.z0 > 3 || p.w * p.d > 300)) {
        const c = mid(p.p0), r = max(p.w, p.d) / 2 + 1, a0 = max(0, floor((p.x + c[0] - r - X0) / V)), a1 = min(VX - 1, floor((p.x + c[0] + r - X0) / V)), b0 = floor((p.y + c[1] - p.d / 2 - 1) / V), b1 = floor((p.y + c[1] + p.d / 2 + 1) / V), thin = p.z1 - p.z0 < 5, q0 = max(0, thin ? floor((p.z + (p.z0 + p.z1) / 2) / V) : round((p.z + p.z0) / V)), q1 = min(VZ, thin ? q0 + 1 : round((p.z + p.z1) / V));
        for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) { const x = X0 + (a + 0.5) * V, y = (b + 0.5) * V; if (p.box ? abs(x - p.x - c[0]) < p.w / 2 && abs(y - p.y - c[1]) < p.d / 2 : p.p0 === p.p1 && inside(p, x, y, p.z + (p.z0 + p.z1) / 2)) { for (let q = q0; q < q1; q++) solid[a + VX * (wy(b) + VY * q)] = 1; } else if (!p.box && p.p0 !== p.p1) for (let q = q0; q < q1; q++) if (inside(p, x, y, clamp((q + 0.5) * V, p.z + p.z0, p.z + p.z1 - 0.01))) solid[a + VX * (wy(b) + VY * q)] = 1; }
      }
      signs.forEach((s, i) => { s.who = 1 + i % 255; s.cc = s.mat[1] === '_' ? PAL[s.mat.slice(2)] : [[1, 0.3, 0.22], [0.1, 0.6, 1]][s.mat.endsWith('2') ? 0 : +s.mat.at(-1) % 2]; if (s.low) return; if (OTHER) { hang(s); return; } const n = s.ax ? s.d : s.w; for (let a = -n / 2 + 1; a < n / 2; a += 3) for (let h = 1; h < s.h; h += 3) { const x = s.x + (s.ax ? s.f * 2 : a), y = s.y + (s.ax ? a : s.f * 2), u = floor((x - X0) / V), w = floor((s.z + h) / V); if (u >= 0 && u < VX && w < VZ) faceOfSign.set(u + VX * (wy(floor(y / V)) + VY * w), s); } });
      if (OTHER) OTHER.solids(tools);
      for (const l of lights) { const col = max(...l.c); l.i = l.e / (4 * PI); l.r = l.k === 'area' ? min(230, sqrt(l.e / PI / PI / 0.02)) : min(l.k === 'spot' ? 330 : 120, sqrt(l.i * col / PI / 0.03)); }
      // which lights reach a place: in squares of 60 m
      for (const l of lights) for (let a = floor((l.x - l.r + 600) / 60); a <= floor((l.x + l.r + 600) / 60); a++) for (let b = floor((l.y - l.r) / 60); b <= floor((l.y + l.r) / 60); b++) { const k = clamp(a, 0, 19) + 20 * (((b % NB) + NB) % NB); let q = near_[k]; if (!q) q = near_[k] = []; if (q.at(-1) !== l) q.push(l); }
    }
    // (elsewhere a mirror finds a sign by its exact edges: in every cell the signs that pass through it)
    const hung = new Map(), flat = s => s.nn || (s.ax ? [s.f, 0, 0] : [0, s.f, 0]);
    function hang(s) { const n = flat(s), l = s.ax ? s.d : s.w, h = s.h; for (let a = -l / 2; a <= l / 2 + 0.01; a += min(1.5, l)) for (let v = 0; v <= h + 0.01; v += min(1.5, h)) for (const e of [-1.5, 0.3, 1.8]) { const x = s.x - n[1] * a + n[0] * e, y = s.y + n[0] * a + n[1] * e, u = floor((x - X0) / V), w = floor((s.z + v) / V); if (u < 0 || u >= VX || w < 0 || w >= VZ) continue; const k = u + VX * (wy(floor(y / V)) + VY * w), q = hung.get(k); if (!q) hung.set(k, [s]); else if (!q.includes(s)) q.push(s); } }
    function struck(l, x, y, z, dx, dy, dz) { let best = null, bt = 1e9; for (const s of l) { const n = flat(s), k = dx * n[0] + dy * n[1]; if (k > -1e-3) continue; const ex = s.x - x, ey = wrapY(s.y - y), t = (ex * n[0] + ey * n[1]) / k; if (t < 1 || t >= bt) continue; const v = z + dz * t - s.z; if (v < 0 || v > s.h) continue; const a = (dx * t - ex) * -n[1] + (dy * t - ey) * n[0]; if (abs(a) > (s.ax ? s.d : s.w) / 2) continue; bt = t; best = s; } return best && [best, bt]; }
    const near_ = [], wrapY = d => d - LEN * round(d / LEN);

    // ---------------------------------------------------------------- the light. What a line of sight meets; all numbers as Blender's (watts a square metre a steradian)
    const SUNS = (OTHER ? OTHER.suns : [[-0.6, -0.7, 0.7, 0.62, 0.3, 0.52, 1, 50], [0.8, -0.2, 0.7, 0.2, 0.4, 0.6, 1, 50], [0.25, 0.9, 0.4, 0.34, 0.62, 0.72, 1, 35]]).map(([x, y, z, e, r, g, b, a]) => { const l = hypot(x, y, z), k = 1.3 * e / (PI * sin(a * PI / 180) ** 2); return [x / l, y / l, z / l, cos(a * PI / 180), k * r, k * g, k * b]; });
    const SKY = OTHER ? OTHER.sky : [0.022, 0.042, 0.064], sky = (x, y, z, o) => { o[0] = SKY[0]; o[1] = SKY[1]; o[2] = SKY[2]; for (const s of SUNS) if (x * s[0] + y * s[1] + z * s[2] > s[3]) { o[0] += s[4]; o[1] += s[5]; o[2] += s[6]; } };
    const JSKY = OTHER ? OTHER.jsky : [0.06, 0.096, 0.156];
    // the streets shine up: the avenue, the side streets, the cross streets
    let shine = null;      // (uneven blocks: which streets shine where, 4 m a cell. 1: the avenue, 2: a cross street, 4: a side street)
    const street = (x, y, o) => { if (OTHER) { o[0] = OTHER.ground[0]; o[1] = OTHER.ground[1]; o[2] = OTHER.ground[2]; return; } if (shine) { const i = floor((x - X0) / V), b = i < 0 || i >= VX ? 0 : shine[i + VX * wy(floor(y / V))]; o[0] = 0.012; o[1] = 0.009; o[2] = 0.007; if (b & 1) { o[0] += 1.15; o[1] += 0.7; o[2] += 0.36; } if (b & 2) { o[0] += 2.6; o[1] += 1.66; o[2] += 0.94; } if (b & 4) { o[0] += 4.4; o[1] += 3; o[2] += 1.85; } return; } const a = abs(x), m = y - 60 * round(y / 60); let r = 0.012, g = 0.009, b = 0.007; if (a < 23) { r += 1.15; g += 0.7; b += 0.36; } if (abs(m) < 6) { r += 2.6; g += 1.66; b += 0.94; } for (let k = 0; k < 3; k++) if (abs(a - AVE - 59 - 70 * k) < 5) { r += 4.4; g += 3; b += 1.85; } o[0] = r; o[1] = g; o[2] = b; };
    // haze: how thick it is from height a to height b over a length t
    const [FOG, LOW, HIGH] = OTHER ? OTHER.fog : [0.00095, 0.0022, 42], DYE = OTHER ? OTHER.dye : [0.95, 0.95, 0.95], hazed = (a, b, t) => { const d = b - a; return 0.85 * t * (FOG + LOW * (abs(d) < 0.5 ? exp(-max(a, 0) / HIGH) : HIGH * (exp(-max(a, 0) / HIGH) - exp(-max(b, 0) / HIGH)) / d)); };
    // how bright the air is: cells of 20 m, worked out in two rounds
    const JX = 50, JY = LEN / 20, JZ = 36, JV = 20, J = new Float32Array(JX * JY * JZ * 3), jo = [0, 0, 0];
    const airAt = (x, y, z) => { const a = clamp((x + 500) / JV - 0.5, 0, JX - 1.01), c = max(z / JV - 0.5, 0), b = y / JV - 0.5; if (c > JZ - 1.01) { jo[0] = JSKY[0]; jo[1] = JSKY[1]; jo[2] = JSKY[2]; return jo; } const i = floor(a), j = floor(b), k = floor(c), u = a - i, v = b - j, w = c - k, j0 = ((j % JY) + JY) % JY * JX, j1 = (((j + 1) % JY) + JY) % JY * JX, k0 = k * JX * JY, k1 = k0 + JX * JY;
      for (let q = 0; q < 3; q++) jo[q] = ((J[(k0 + j0 + i) * 3 + q] * (1 - u) + J[(k0 + j0 + i + 1) * 3 + q] * u) * (1 - v) + (J[(k0 + j1 + i) * 3 + q] * (1 - u) + J[(k0 + j1 + i + 1) * 3 + q] * u) * v) * (1 - w) + ((J[(k1 + j0 + i) * 3 + q] * (1 - u) + J[(k1 + j0 + i + 1) * 3 + q] * u) * (1 - v) + (J[(k1 + j1 + i) * 3 + q] * (1 - u) + J[(k1 + j1 + i + 1) * 3 + q] * u) * v) * w; return jo; };
    /* a ray. What it brings goes to o; signs: whether it sees them (a mirror does; for walls they are counted one by one as lamps). It begins at a wall, so
       solid cells don't count until it has been in the open once or gone six metres */
    let hitSign = null;
    function ray(x, y, z, dx, dy, dz, o, signsToo) {
      let a = floor((x - X0) / V), b = floor(y / V), c = floor(z / V); const sa = dx > 0 ? 1 : -1, sb = dy > 0 ? 1 : -1, sc = dz > 0 ? 1 : -1, ta = abs(V / (dx || 1e-9)), tb = abs(V / (dy || 1e-9)), tc = abs(V / (dz || 1e-9)); let ma = abs(((dx > 0 ? a + 1 : a) * V + X0 - x) / (dx || 1e-9)), mb = abs(((dy > 0 ? b + 1 : b) * V - y) / (dy || 1e-9)), mc = abs(((dz > 0 ? c + 1 : c) * V - z) / (dz || 1e-9)), t = 0, open = false, how = 0; hitSign = null;
      for (let n = 0; n < 420; n++) {
        if (a < 0 || a >= VX || c >= VZ) { how = 1; break; } if (c < 0) { how = 2; break; } const k = a + VX * (wy(b) + VY * c);
        if (solid[k]) { if (open || t > 6) { how = 3; break; } } else { open = true; if (signsToo && OTHER) { const l = hung.get(k), q = l && struck(l, x, y, z, dx, dy, dz); if (q) { hitSign = q[0]; t = q[1]; how = 4; break; } } else if (signsToo) { const s = faceOfSign.get(k); if (s && t > 3 && (s.ax ? dx : dy) * s.f < 0) { hitSign = s; how = 4; break; } } }
        if (ma < mb) { if (ma < mc) { t = ma; ma += ta; a += sa; } else { t = mc; mc += tc; c += sc; } } else if (mb < mc) { t = mb; mb += tb; b += sb; } else { t = mc; mc += tc; c += sc; }
      }
      const hx = x + dx * t, hy = y + dy * t, hz = z + dz * t; let far = t, end = hz;
      if (how === 2) street(hx, hy, o); else if (how === 3) { const j = airAt(hx - dx * 9, hy - dy * 9, hz - dz * 9); const k = 0.2; o[0] = j[0] * k + 0.02; o[1] = j[1] * k + 0.016; o[2] = j[2] * k + 0.012; } else if (how === 4) { const k = (hitSign.k || SHINE / PI) * (hitSign.cc[0] > 0.7 && hitSign.cc[1] < 0.3 ? 0.7 : 1); for (let q = 0; q < 3; q++) o[q] = hitSign.cc[q] * k; }
      else if (dz > 0.02) { sky(dx, dy, dz, o); if (signsToo) { o[0] = 0.4 * o[0]; o[1] = 0.4 * o[1]; o[2] = 0.4 * o[2]; } far = t + (1050 - hz) / dz; end = 1050; if (far > 5000) far = 5000; } else { o[0] = 0.03; o[1] = 0.03; o[2] = 0.035; far = t + 900; }
      const T = exp(-hazed(z, end, far)), m = min(far * 0.4, 260), j = airAt(x + dx * m, y + dy * m, z + dz * m); for (let q = 0; q < 3; q++) o[q] = o[q] * T + j[q] * (1 - T) * DYE[q]; return T;
    }
    // is the way from one place to another free? loose: how many solid cells it forgives
    function free(x, y, z, X, Y, Z, loose = 0) {
      let dx = X - x, dy = Y - y, dz = Z - z; const L = hypot(dx, dy, dz); dx /= L; dy /= L; dz /= L; let a = floor((x - X0) / V), b = floor(y / V), c = floor(z / V); const sa = dx > 0 ? 1 : -1, sb = dy > 0 ? 1 : -1, sc = dz > 0 ? 1 : -1, ta = abs(V / (dx || 1e-9)), tb = abs(V / (dy || 1e-9)), tc = abs(V / (dz || 1e-9)); let ma = abs(((dx > 0 ? a + 1 : a) * V + X0 - x) / (dx || 1e-9)), mb = abs(((dy > 0 ? b + 1 : b) * V - y) / (dy || 1e-9)), mc = abs(((dz > 0 ? c + 1 : c) * V - z) / (dz || 1e-9)), t = 0, open = false;
      while (t < L - 5) { if (a < 0 || a >= VX || c >= VZ || c < 0) return true; if (solid[a + VX * (wy(b) + VY * c)]) { if ((open || t > 6) && loose-- <= 0) return false; } else open = true;
        if (ma < mb) { if (ma < mc) { t = ma; ma += ta; a += sa; } else { t = mc; mc += tc; c += sc; } } else if (mb < mc) { t = mb; mb += tb; b += sb; } else { t = mc; mc += tc; c += sc; } }
      return true;
    }
    // the light of all lamps near a place. n: the way it faces (null: the air, which takes it from all round). Added to o; who: the two signs that give most
    const who = [0, 0, 0, 0];
    function lamps(x, y, z, nx, ny, nz, air, o) {
      const low = air ? 0.0004 : 0.0015, list = near_[clamp(floor((x + 600) / 60), 0, 19) + 20 * (((floor(y / 60) % NB) + NB) % NB)]; who[0] = who[1] = who[2] = who[3] = 0; if (!list) return;
      for (const l of list) {
        const X = l.x, Y = y + wrapY(l.y - y), dx = X - x, dy = Y - y; if (dx * dx + dy * dy > l.r * l.r) continue;
        const parts_ = l.k === 'area' ? min(4, max(1, round(l.h / l.w))) : 1; let v = 0, shade = -1;
        for (let q = 0; q < parts_; q++) {
          const dz = l.z + (l.k === 'area' ? (q + 0.5 - parts_ / 2) * l.h / parts_ : 0) - z, r2 = dx * dx + dy * dy + dz * dz; if (r2 > l.r * l.r) continue; const r = sqrt(r2), c = air ? 0.08 : (dx * nx + dy * ny + dz * nz) / r / PI; if (c <= 0.001) continue; let k;
          if (l.k === 'area') { const c2 = -(dx * l.n[0] + dy * l.n[1]) / r; if (c2 <= 0) continue; k = l.e / PI / parts_ * c2 / (r2 + l.w * l.h / parts_ / 2); }
          else if (l.k === 'spot') { const c2 = -(dx * l.n[0] + dy * l.n[1] + dz * l.n[2]) / r, e = cos(l.a / 2); if (c2 < e) continue; const s = min(1, (c2 - e) / ((1 - e) * 0.8)); k = l.i / (r2 + 30) * s * s * (3 - 2 * s); } else k = l.i / (r2 + (air ? 60 : 8));
          if (k * c < low) continue; if (shade < 0) shade = free(x, y, z, X, Y, l.z) ? 1 : 0; if (!shade) break; v += k * c * (r > 60 ? exp(-r * 0.0018) : 1);
        }
        if (v > 0) { o[0] += v * l.c[0]; o[1] += v * l.c[1]; o[2] += v * l.c[2]; if (l.sign) { const m = v * (l.c[0] + l.c[1] + l.c[2]); if (m > who[1]) { who[2] = who[0]; who[3] = who[1]; who[0] = l.sign.who; who[1] = m; } else if (m > who[3]) { who[2] = l.sign.who; who[3] = m; } } }
      }
    }
    // one share of the air: rays all round from every cell
    const ball = n => Array.from({length: n}, (_, i) => { const z = 1 - (2 * i + 1) / n, r = sqrt(1 - z * z), a = i * 2.399963; return [r * cos(a), r * sin(a), z]; });
    let lampAir = null;
    function glow(from, to, first, n) {
      if (first) lampAir = new Float32Array((to - from) * 3); const out = new Float32Array((to - from) * 3), dirs = ball(n), o = [0, 0, 0], s = [0, 0, 0];
      for (let q = from; q < to; q++) { const i = q % JX, j = floor(q / JX) % JY, k = floor(q / JX / JY); let x = -500 + (i + 0.5) * JV, y = (j + 0.5) * JV, z = (k + 0.5) * JV; const at = (x, y, z) => { const a = floor((x - X0) / V); return a >= 0 && a < VX && solid[a + VX * (wy(floor(y / V)) + VY * clamp(floor(z / V), 0, VZ - 1))]; };
        if (at(x, y, z)) { let ok = false; for (const [a, b] of [[7, 0], [-7, 0], [0, 7], [0, -7]]) if (!at(x + a, y + b, z)) { x += a; y += b; ok = true; break; } if (!ok) { out[(q - from) * 3] = -1; continue; } }
        s[0] = s[1] = s[2] = 0; for (const d of dirs) { ray(x, y, z, d[0], d[1], d[2], o, false); s[0] += o[0]; s[1] += o[1]; s[2] += o[2]; } const w = (q - from) * 3; if (first) { r3[0] = r3[1] = r3[2] = 0; lamps(x, y, z, 0, 0, 0, true, r3); lampAir.set(r3, w); } for (let c = 0; c < 3; c++) out[w + c] = s[c] / n + lampAir[w + c]; }
      return {out, from};
    }
    // the shares put together. Cells within walls take the light beside them, so that reading between cells never finds the dark in there
    function setAir(list) {
      for (const {out, from} of list) J.set(out, from * 3); for (let t = 0; t < 5; t++) { const add = []; for (let k = 0; k < JZ; k++) for (let j = 0; j < JY; j++) for (let i = 0; i < JX; i++) { const q = i + JX * (j + JY * k); if (J[q * 3] >= 0) continue; let m = 0, r = 0, g = 0, b = 0; for (const p of [i ? q - 1 : q, i < JX - 1 ? q + 1 : q, i + JX * ((j + 1) % JY + JY * k), i + JX * ((j + JY - 1) % JY + JY * k), k < JZ - 1 ? q + JX * JY : q]) if (J[p * 3] >= 0) { m++; r += J[p * 3]; g += J[p * 3 + 1]; b += J[p * 3 + 2]; } if (m) add.push(q, r / m, g / m, b / m); } if (!add.length) break; for (let i = 0; i < add.length; i += 4) for (let c = 0; c < 3; c++) J[add[i] * 3 + c] = add[i + 1 + c]; }
      for (let i = 0; i < J.length; i += 3) if (J[i] < 0) { J[i] = 0.02; J[i + 1] = 0.02; J[i + 2] = 0.02; }
    }

    // ---------------------------------------------------------------- the film: Blender's AgX with high contrast, and the grade that went over the stills
    const GRAY = new Float32Array([0, 0, 0, 0, 0, 0, 0.00016, 0.00081, 0.00239, 0.00566, 0.01179, 0.02289, 0.0425, 0.06961, 0.1039, 0.14627, 0.20096, 0.26928, 0.35481, 0.45576, 0.55972, 0.65171, 0.73104, 0.79626, 0.85108, 0.89618, 0.93383, 0.96539, 0.99155, 1, 1, 1, 1, 1, 1, 1, 1]), BRIGHT = 1.6245;
    const curve = v => { const q = clamp((log2(max(v, 1e-6)) + 12) * 2, 0, 35.999), i = floor(q), g = GRAY[i] + (GRAY[i + 1] - GRAY[i]) * (q - i); return g ** 2.2; }, out3 = [0, 0, 0];
    function film(r, g, b) {
      r *= BRIGHT; g *= BRIGHT; b *= BRIGHT; const x = curve(0.5354 * r + 0.3591 * g + 0.1055 * b), y = curve(0.1374 * r + 0.8726 * g - 0.01 * b), z = curve(0.0915 * r + 0.1638 * g + 0.7447 * b); let m = [1.9629 * x - 0.6845 * y - 0.2784 * z, -0.2704 * x + 1.0922 * y + 0.1782 * z, -0.1618 * x - 0.124 * y + 1.2858 * z], l = 0;
      for (let i = 0; i < 3; i++) { let v = clamp(m[i], 0, 1) ** (1 / 2.2); v = max(0, (v - 0.035) / 0.965); v = min(1, v / (1 + 0.18 * v) * 1.18); v = v * v * (3 - 2 * v) * 0.4 + v * 0.6; m[i] = v; l += v / 3; }
      const sh = clamp(1 - l * 2.2, 0, 1), hi = clamp(l * 1.6 - 0.6, 0, 1); out3[0] = clamp(m[0] - 0.008 * sh + 0.03 * hi, 0, 1); out3[1] = clamp(m[1] + 0.006 * sh, 0, 1); out3[2] = clamp(m[2] + 0.016 * sh - 0.03 * hi, 0, 1); return out3;
    }

    // ---------------------------------------------------------------- the tiles
    // (LIFT: another place may open up what lies in the dark, and leave what is bright; MIST: how bright its haze is, VEIL: what it has of its own)
    const LIFT = OTHER && OTHER.lift || 0, MIST = OTHER && OTHER.mist || 1, VEIL = OTHER && OTHER.veil || [0, 0, 0];
    const WALL = 252, LAMP = 253, OVER = 254, TRIM = 255; let cap = 1 << 20, n = 0, P = new Float32Array(cap * 3), D = new Int8Array(cap * 6), S = new Float32Array(cap * 2), C = new Uint8Array(cap * 4), H = new Uint8Array(cap * 4), G = new Uint8Array(cap), kind = 0;      // (G, kind: what a tile belongs to, so that it can be left out as it is drawn (engine.js, bareOf). 0 always there, 1 a tower, 2 a light tube on a tower, 3 a sign that only shows once the towers are gone, 4 and 5 the boards of signs like 0 and 3, 8 and up a sign floating by the road)
    // o: its middle, u: the way of its first side, n: the way it faces, a b: half its sides, rgb: how bright (as Blender has it), k: which kind; w: signs that light it
    function tile(x, y, z, ux, uy, uz, nx, ny, nz, a, b, r, g, bl, k, w) {
      if (n === cap) { cap = cap * 1.6 | 0; const grow = (q, m) => { const o = new q.constructor(cap * m); o.set(q); return o; }; P = grow(P, 3); D = grow(D, 6); S = grow(S, 2); C = grow(C, 4); H = grow(H, 4); G = grow(G, 1); }
      if (a < b) { const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux, t = a; ux = vx; uy = vy; uz = vz; a = b; b = t; }
      const i = n * 3, d = n * 6, q = n * 4; P[i] = x; P[i + 1] = y; P[i + 2] = z; D[d] = ux * 127; D[d + 1] = uy * 127; D[d + 2] = uz * 127; D[d + 3] = nx * 127; D[d + 4] = ny * 127; D[d + 5] = nz * 127; S[n * 2] = a; S[n * 2 + 1] = b;
      if (LIFT && k !== LAMP) { const w = 1 + LIFT / (1 + (r * 0.3 + g * 0.55 + bl * 0.15) * 30); r *= w; g *= w; bl *= w; }
      const c = film(r, g, bl); C[q] = c[0] * 255 + 0.5; C[q + 1] = c[1] * 255 + 0.5; C[q + 2] = c[2] * 255 + 0.5; C[q + 3] = k; if (w) { H[q] = w[0]; H[q + 1] = w[1]; H[q + 2] = w[2]; H[q + 3] = w[3]; } G[n] = kind; n++;
    }
    const vnoise = (x, y, z) => { const a = floor(x), b = floor(y), c = floor(z); let u = x - a, v = y - b, w = z - c; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w); const h = (i, j, k) => { let q = Math.imul(a + i, 374761393) + Math.imul(b + j, 668265263) + Math.imul(c + k, 1274126177) | 0; q = Math.imul(q ^ q >>> 13, 1274126177); return ((q ^ q >>> 16) >>> 0) / 4294967296; }; return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), u), mix(h(0, 1, 0), h(1, 1, 0), u), v), mix(mix(h(0, 0, 1), h(1, 0, 1), u), mix(h(0, 1, 1), h(1, 1, 1), u), v), w); };
    // weather on the walls: long upright streaks and broad patches
    const worn = (x, y, z) => { const f = 0.5 + 0.8 * (vnoise(x * 0.11, y * 0.11, z * 0.008) * 0.55 + vnoise(x * 0.22 + 9, y * 0.22, z * 0.016) * 0.28 + vnoise(x * 0.44, y * 0.44 + 5, z * 0.032) * 0.17 - 0.5); return max(0.15, 2.4 * f - 0.25) * (0.8 + 0.4 * vnoise(floor(x / 3.1) + 0.01, floor(y / 3.1) + 0.01, floor(z / 7.6) + 0.01)); };

    // the way you fly, and the places on it a spot is looked at from
    const way = OTHER ? OTHER.way : y => { const w = TAU / LEN; return sin(PI * y / LEN) ** 2 * (7 * sin(2 * w * y + 0.4) + 3.5 * sin(3 * w * y + 1.7)); }, EYES = [-70, -160, 20, -280, 90, -30, -430, 180, -600, 300];
    const OFF = OTHER ? (x, y) => abs(x - OTHER.way(y)) : x => abs(x);
    const seen = OTHER ? (x, y, z, nx, ny, nz) => { let i = 0; for (const e of OTHER.eyes) { i++; const ye = y + e, xe = way(ye) + (i % 3 - 1) * 3, ze = OTHER.high(ye) + 3.2 + (i % 2) * 1.5; if ((xe - x) * nx + (ye - y) * ny + (ze - z) * nz <= 0) continue; if (free(x + nx * 2.5, y + ny * 2.5, z + nz * 2.5, xe, ye, ze, 2)) return true; } return false; } : (x, y, z, nx, ny, nz) => { let i = 0; for (const e of EYES) { i++; const ye = y + e, xe = way(ye) + (i % 3 - 1) * 9, ze = ALT + (i % 4 - 1.5) * 12; if ((xe - x) * nx + (ye - y) * ny + (ze - z) * nz <= 0.02 * abs(e)) continue; if (free(x + nx * 2.5, y + ny * 2.5, z + nz * 2.5, xe, ye, ze, 2)) return true; } return false; };
    // light on a surface, by rays over its half of the sky
    const cone = [16, 48].map(n => Array.from({length: n}, (_, i) => { const r = sqrt((i + 0.5) / n), a = i * 2.399963; return [r * cos(a), r * sin(a), sqrt(1 - r * r)]; })), ro = [0, 0, 0];
    function shone(x, y, z, nx, ny, nz, fine_, o) {
      const L = cone[fine_ ? 1 : 0]; let tx, ty, tz = 0; if (abs(nz) > 0.9) { tx = 1; ty = 0; } else { const l = hypot(nx, ny); tx = -ny / l; ty = nx / l; } const turn = my() * TAU, ct = cos(turn), st = sin(turn), bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx; o[0] = o[1] = o[2] = 0; x += nx * 1.2; y += ny * 1.2; z += nz * 1.2;
      for (const d of L) { const a = d[0] * ct - d[1] * st, b = d[0] * st + d[1] * ct, c = d[2]; ray(x, y, z, a * tx + b * bx + c * nx, a * ty + b * by + c * ny, a * tz + b * bz + c * nz, ro, false); o[0] += ro[0]; o[1] += ro[1]; o[2] += ro[2]; } for (let i = 0; i < 3; i++) o[i] /= L.length; lamps(x, y, z, nx, ny, nz, false, o);
    }
    // a four-sided face with its own map of light: worked out where it is asked for. c: its corners (bottom left, bottom right, top right, top left)
    class Face {
      constructor(c, fine_ = true, cell = 6) {
        this.c = c; const e = [0, 1, 2].map(i => (c[1][i] + c[2][i] - c[0][i] - c[3][i]) / 2), v = [0, 1, 2].map(i => (c[3][i] + c[2][i] - c[0][i] - c[1][i]) / 2), l = hypot(...e) || 1, m = [e[1] * v[2] - e[2] * v[1], e[2] * v[0] - e[0] * v[2], e[0] * v[1] - e[1] * v[0]], k = hypot(...m) || 1; this.l = l; this.h = hypot(...v); this.u = e.map(q => q / l); this.n = m.map(q => q / k); this.fine = fine_;
        this.a = max(1, round(l / cell)); this.b = max(1, round(this.h / cell)); this.E = new Float32Array(this.a * this.b * 7).fill(-1); this.see = new Int8Array(max(1, ceil(l / 12)) * max(1, ceil(this.h / 12))).fill(-1);
      }
      at(s, t, o) { const c = this.c; for (let i = 0; i < 3; i++) { const a = c[0][i] + (c[3][i] - c[0][i]) * t, b = c[1][i] + (c[2][i] - c[1][i]) * t; o[i] = a + (b - a) * s; } return o; }
      seen(s, t) { const a = max(1, ceil(this.l / 12)), b = max(1, ceil(this.h / 12)), i = clamp(floor(s * a), 0, a - 1), j = clamp(floor(t * b), 0, b - 1), k = i + a * j; if (this.see[k] < 0) { const q = this.at((i + 0.5) / a, (j + 0.5) / b, [0, 0, 0]); this.see[k] = seen(q[0], q[1], q[2], ...this.n) || (a * b < 3 && this.l > 5 && seen(...this.at(0.9, 0.9, q), ...this.n)) ? 1 : 0; } return this.see[k] === 1; }
      texel(i, j) { const k = (i + this.a * j) * 7, E = this.E; if (E[k] < 0) { const q = this.at((i + 0.5) / this.a, (j + 0.5) / this.b, [0, 0, 0]), o = [0, 0, 0]; shone(q[0], q[1], q[2], this.n[0], this.n[1], this.n[2], this.fine, o); E[k] = o[0]; E[k + 1] = o[1]; E[k + 2] = o[2]; const all = (o[0] + o[1] + o[2]) / 235; for (let w = 0; w < 4; w += 2) { const s = min(250, who[w + 1] / all); E[k + 3 + w] = s > 12 ? who[w] : 0; E[k + 4 + w] = s > 12 ? s : 0; } } return k; }
      // the light at a place, between the four nearest spots of the map
      light(s, t, o) { const a = clamp(s * this.a - 0.5, 0, this.a - 1), b = clamp(t * this.b - 0.5, 0, this.b - 1), i = floor(a), j = floor(b), u = a - i, v = b - j, I = min(i + 1, this.a - 1), K = min(j + 1, this.b - 1), p = this.texel(i, j), q = u > 0.01 ? this.texel(I, j) : p, r = v > 0.01 ? this.texel(i, K) : p, w = u > 0.01 && v > 0.01 ? this.texel(I, K) : u > 0.01 ? q : r, E = this.E; for (let c = 0; c < 3; c++) o[c] = (E[p + c] * (1 - u) + E[q + c] * u) * (1 - v) + (E[r + c] * (1 - u) + E[w + c] * u) * v; const m = (u < 0.5 ? v < 0.5 ? p : r : v < 0.5 ? q : w) + 3; W4[0] = E[m]; W4[1] = E[m + 1]; W4[2] = E[m + 2]; W4[3] = E[m + 3]; return o; }
    }
    const W4 = [0, 0, 0, 0], p3 = [0, 0, 0], e3 = [0, 0, 0], r3 = [0, 0, 0];
    // what a pane mirrors, from where you mostly pass it
    const SHEEN = 0.55;      // (how much of what they mirror the panes give back: at 1 the unlit ones stood out as patches of light)
    function mirrored(x, y, z, nx, ny, nz, o) { const ye = y + (ny > 0.3 ? 60 : -60); let dx = x - way(ye), dy = y - ye, dz = z - ALT; const l = hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l; let k = dx * nx + dy * ny + dz * nz; if (k > -0.05) k = -0.3; nx += (my() - 0.5) * 0.03; ny += (my() - 0.5) * 0.03; nz += (my() - 0.5) * 0.03; ray(x + nx, y + ny, z + nz, dx - 2 * k * nx, dy - 2 * k * ny, dz - 2 * k * nz, o, true); for (let c = 0; c < 3; c++) o[c] *= SHEEN; }
    const small = fine < 0.9, NEAR = small ? 60 : OTHER ? 105 : 130, FULL = small ? 30 : 75;
    // a plain face, in tiles of six metres at most
    function plain(f, c, k = WALL, size = 6, dirt = true) {
      const a = max(1, ceil(f.l / size)), b = max(1, ceil(f.h / size)); for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const s = (i + 0.5) / a, t = (j + 0.5) / b; if (!f.seen(s, t)) continue; f.at(s, t, p3); f.light(s, t, e3); const v = dirt ? worn(p3[0], p3[1], p3[2]) : 1; tile(p3[0], p3[1], p3[2], ...f.u, ...f.n, f.l / a * 0.505, f.h / b * 0.505, c[0] * e3[0] * v, c[1] * e3[1] * v, c[2] * e3[2] * v, k, W4); }
    }
    const shining = (f, m, k = 1, w = null, size = 6) => { const a = max(1, ceil(f.l / size)), b = max(1, ceil(f.h / size)); for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const s = (i + 0.5) / a, t = (j + 0.5) / b; if (!f.seen(s, t)) continue; f.at(s, t, p3); tile(p3[0], p3[1], p3[2], ...f.u, ...f.n, f.l / a * 0.505, f.h / b * 0.505, m.e[0] * m.s * k, m.e[1] * m.s * k, m.e[2] * m.s * k, LAMP, w); } };
    const RAMP = [[0.42, [1, 0.7, 0.4]], [0.6, [1, 0.84, 0.62]], [0.8, [1, 0.92, 0.8]], [0.975, [0.86, 0.93, 1]], [2, [0.45, 0.75, 1]]];

    // a wall with windows: floor by floor, the band of wall, the glass between the piers, the lit rooms behind it
    function windows(p, i, own) {
      const o = p.o, R_ = o.rel, N = p.p0.length, j = (i + 1) % N, a0 = p.p0[i], b0 = p.p0[j], a1 = p.p1[i], b1 = p.p1[j], z0 = p.z + p.z0, z1 = p.z + p.z1, X = p.x, Y = p.y, m = MAT[p.mat]; const f = new Face([[X + a0[0], Y + a0[1], z0], [X + b0[0], Y + b0[1], z0], [X + b1[0], Y + b1[1], z1], [X + a1[0], Y + a1[1], z1]]), le = hypot(b0[0] - a0[0], b0[1] - a0[1]), lt = hypot(b1[0] - a1[0], b1[1] - a1[1]), tall = z1 - z0; if (le < 0.05 || tall < 0.05) return;
      const near = OFF(X, Y) < NEAR, {n: nn, u: uu} = f, [nx, ny, nz] = nn; if (!OTHER && abs(X) > 45 && nx * X > 0.97 * abs(X)) return;
      const bay = o.bay, F_ = o.flr, wu = o.wu, v0 = o.wv0, v1 = o.wv1, pw = max(0.14, 2 * wu * bay), dep = near ? R_.dep : 0, dp = near ? R_.dp : 0; let ua0, ub0, ua1, ub1, face, piers = near;
      if (N >= 16) { const q = max(1, round(bay / le)); ua0 = ua1 = i / q * bay; ub0 = ub1 = (i + 1) / q * bay; face = 1; } else { face = 2 + i; if (lt / le > 0.9 && lt / le < 1.1) { ua0 = ua1 = 0; ub0 = ub1 = max(1, round(le / bay)) * bay; } else { const t = [b0[0] - a0[0], b0[1] - a0[1]].map(q => q / le), s = q => q[0] * t[0] + q[1] * t[1]; ua0 = s(a0); ub0 = s(b0); ua1 = s(a1); ub1 = s(b1); } }
      const base = m.c, glass = m.g, from = floor((z0 - p.z) / F_), to = ceil((z1 - p.z) / F_), seed_ = o.seed;
      const on = (u0, u1, za, zb, uA, uB, out, r, g, b, k, w) => { const s = ((u0 + u1) / 2 - uA) / (uB - uA), t = ((za + zb) / 2 - z0) / tall; f.at(s, t, p3); const wide = mix(le, lt, t) / (uB - uA); tile(p3[0] + nx * out, p3[1] + ny * out, p3[2] + nz * out, uu[0], uu[1], uu[2], nx, ny, nz, (u1 - u0) / 2 * wide * 1.01, (zb - za) / 2 * 1.01 / sqrt(max(0.05, 1 - nz * nz)), r, g, b, k, w); };
      const E = [0, 0, 0];
      for (let iv = from; iv <= to; iv++) {
        const plant = (((iv + 5) % 16) + 16) % 16 < 2;
        // the band of wall under the windows of this floor
        { const za = max(z0, p.z + (iv - 1 + v1) * F_), zb = min(z1, p.z + (iv + v0) * F_); if (zb - za > 0.08) { const zm = (za + zb) / 2, t = (zm - z0) / tall, uA = mix(ua0, ua1, t), uB = mix(ub0, ub1, t), L = mix(le, lt, t), runs = max(1, ceil(L / 6));
          for (let q = 0; q < runs; q++) { const s0 = q / runs, s1 = (q + 1) / runs, s = (s0 + s1) / 2; if (!f.seen(s, t)) continue; f.light(s, t, E); f.at(s, t, p3); const [x, y, z] = p3, v = worn(x - X, y - Y, z), w = W4.slice(); on(mix(uA, uB, s0), mix(uA, uB, s1), za, zb, uA, uB, dep, base[0] * E[0] * v, base[1] * E[1] * v, base[2] * E[2] * v, WALL, w);
            if (near && dep > 0.1 && L / runs > 1) { const up = zm < ALT + 6, k = up ? 1.05 : 0.8, zz = up ? zb : za; tile(x + nx * dep / 2, y + ny * dep / 2, zz, uu[0], uu[1], 0, 0, 0, up ? 1 : -1, L / runs / 2 * 1.01, dep / 2 * 1.02, base[0] * E[0] * v * k, base[1] * E[1] * v * k, base[2] * E[2] * v * k, TRIM, w); } } } }
        const za = max(z0, p.z + (iv + v0) * F_), zb = min(z1, p.z + (iv + v1) * F_); if (zb - za < 0.15) continue; const zm = (za + zb) / 2, t = (zm - z0) / tall, uA = mix(ua0, ua1, t), uB = mix(ub0, ub1, t), L = mix(le, lt, t), per = L / (uB - uA);
        if (plant) { const rows = near ? 5 : 1, runs = max(1, ceil(L / 6)), T_ = MAT.trim.c; for (let q = 0; q < runs; q++) { const s = (q + 0.5) / runs; if (!f.seen(s, t)) continue; f.light(s, t, E); const w = W4.slice(); for (let r = 0; r < rows * 2; r++) { const a = mix(za, zb, r / rows / 2), b = mix(za, zb, (r + 1) / rows / 2), k = near ? r & 1 ? 1 : 0.18 : 0.6; on(mix(uA, uB, q / runs), mix(uA, uB, (q + 1) / runs), a, b, uA, uB, 0, T_[0] * E[0] * k, T_[1] * E[1] * k, T_[2] * E[2] * k, WALL, w); if (!near) break; } } if (piers) continue; continue; }
        // the windows of this floor: which are lit, one bay after another; dark ones run together
        const i0 = floor(uA / bay + 1e-4), i1 = ceil(uB / bay - 1e-4), wfs = new Map(); let run = null; const flush = () => { if (!run) return; const {a, b} = run; run = null; const k = max(1, ceil((b - a) * per / 6)); for (let q = 0; q < k; q++) { const a_ = mix(a, b, q / k), b_ = mix(a, b, (q + 1) / k), s = ((a_ + b_) / 2 - uA) / (uB - uA); f.at(s, t, p3); mirrored(p3[0], p3[1], p3[2], nx, ny, nz, r3); let c = [glass[0] * r3[0], glass[1] * r3[1], glass[2] * r3[2]]; if (!near) { f.light(s, t, E); const e = pw / bay; c = c.map((v, i) => v * (1 - e) + base[i] * E[i] * e); } on(a_, b_, za, zb, uA, uB, 0, c[0], c[1], c[2], WALL, hitSign ? [hitSign.who, 200, 0, 0] : null); } };
        for (let iu = i0; iu < i1; iu++) {
          const ca = max(uA, iu * bay), cb = min(uB, (iu + 1) * bay); if (cb - ca < 0.05) continue; const s = ((ca + cb) / 2 - uA) / (uB - uA); if (!f.seen(s, t)) { flush(); continue; }
          const a = piers ? max(ca, iu * bay + pw / 2) : ca, b = piers ? min(cb, (iu + 1) * bay - pw / 2) : cb, fl = floor(iu / 16); let wf = wfs.get(fl); if (!wf) wfs.set(fl, wf = white(fl, iv, face * 3 + seed_)); const sc = white(floor(iu / 2), iv, face * 7 + seed_), frac = clamp((wf[0] - (1 - o.dens * 0.4)) * 8, 0, 1) * 0.86 + 0.03, lit = sc[0] < frac, dim = !lit && sc[0] < frac + 0.22;
          if (piers && iu > i0) { // the pier between two windows, and the side of it that shows
            const w0 = max(uA, iu * bay - pw / 2), w1 = min(uB, iu * bay + pw / 2), q = (iu * bay - uA) / (uB - uA); f.light(q, t, E); f.at(q, t, p3); const [x, y, z] = p3, v = worn(x - X, y - Y, z), w = W4.slice(), full = dp > dep, pa = full ? max(z0, zb - F_) : za, pb = zb; on(w0, w1, pa, pb, uA, uB, dp, base[0] * E[0] * v, base[1] * E[1] * v, base[2] * E[2] * v, WALL, w);
            const back = abs(ny) > 0.7 ? (X > 0 ? -1 : 1) : -1, side_ = abs(ny) > 0.7 ? uu[0] * back > 0 ? 1 : -1 : uu[1] < 0 ? 1 : -1, d = abs(dp), off = pw / 2 * per * side_; if (d > 0.1) tile(x + uu[0] * off + nx * d / 2, y + uu[1] * off + ny * d / 2, z, nx, ny, nz, uu[0] * side_, uu[1] * side_, 0, d / 2 * 1.02, (zb - za) / 2 * 1.01, base[0] * E[0] * v * 0.75, base[1] * E[1] * v * 0.75, base[2] * E[2] * v * 0.75, TRIM, w);
            if (R_.neon && iu % R_.every === 1 && tall > 30) neonBit(x + nx * (dp + 0.12), y + ny * (dp + 0.12), z, X, Y, uu, nn, 0.09, F_ / 2, R_.neon, p.g);
          }
          if (!lit) { if (dim && near) { flush(); f.at(s, t, p3); mirrored(p3[0], p3[1], p3[2], nx, ny, nz, r3); const c = room(sc, wf, o), k = 0.018; on(a, b, za, zb, uA, uB, 0, glass[0] * r3[0] + c[0] * k, glass[1] * r3[1] + c[1] * k, glass[2] * r3[2] + c[2] * k, WALL, hitSign ? [hitSign.who, 190, 0, 0] : null); } else if (run && !piers) run.b = b; else { flush(); run = {a, b}; } continue; }
          flush(); f.at(s, t, p3); const [x, y, z] = p3, c = room(sc, wf, o), bright = 2 ** (sc[2] ** 1.5 * 5.4 - 4), flat = hypot(OTHER ? OFF(x, y) : x, 60), up = clamp((z - ALT) / flat, -1.5, 1.5); let deep = up > 0 ? mix(0.62, 1.7, min(1, up * 1.6)) : mix(0.62, 0.5, min(1, -up)); deep *= 0.6 + 0.35 * sc[1];
          const c2 = white(iu + 17, iv + 31, face * 7 + seed_ + 5), blind = c2[0] < 0.38 ? 1 - 0.9 * c2[1] : 2, cur = c2[1] > 0.62 ? 0.06 + 0.34 * c2[2] : 0, dist = OFF(x, y); mirrored(x, y, z, nx, ny, nz, r3); const gl = [glass[0] * r3[0], glass[1] * r3[1], glass[2] * r3[2]];
          const pane = (l0, l1, h0, h1, k) => { const v = bright * deep * k; on(mix(a, b, l0), mix(a, b, l1), mix(za, zb, h0), mix(za, zb, h1), uA, uB, 0, c[0] * v + gl[0], c[1] * v + gl[1], c[2] * v + gl[2], LAMP, null); };
          if (dist > FULL || (b - a) * per < 0.6) { pane(0, 1, 0, 1, (blind < 1 ? 1 - 0.72 * (1 - blind) : 1) * (cur ? 1 - cur * 1.1 : 1) * 0.92); continue; }
          // near by: the bars of the window, a blind part of the way down, curtains
          const vb = bay > 1.4 || c2[0] > 0.6, hs = [0, 0.678, 0.722, 1], cols = vb ? [[0, 0.472], [0.528, 1]] : [[0, 1]], bar = (l0, l1, h0, h1) => { on(mix(a, b, l0), mix(a, b, l1), mix(za, zb, h0), mix(za, zb, h1), uA, uB, 0, base[0] * e3[0] * 0.5 + c[0] * bright * 0.04, base[1] * e3[1] * 0.5 + c[1] * bright * 0.04, base[2] * e3[2] * 0.5 + c[2] * bright * 0.04, WALL, null); }; f.light(s, t, e3); if (vb) bar(0.472, 0.528, 0, 1); bar(0, 1, hs[1], hs[2]);
          cols.forEach(([l0, l1], q) => { for (const [h0, h1] of [[0, 0.678], [0.722, 1]]) { const cut = [h0]; if (blind > h0 + 0.05 && blind < h1 - 0.05) cut.push(blind); cut.push(h1); for (let r = 0; r + 1 < cut.length; r++) { const k = (cut[r] + cut[r + 1]) / 2 > blind ? 0.28 : 1; if (cur > 0.08) { const e = min(cur, l1 - l0 - 0.02), [m0, m1] = q || !vb ? [l1 - e, l1] : [l0, l0 + e]; pane(m0, m1, cut[r], cut[r + 1], k * 0.42); if (m0 > l0) pane(l0, m0, cut[r], cut[r + 1], k); else pane(m1, l1, cut[r], cut[r + 1], k); } else pane(l0, l1, cut[r], cut[r + 1], k); } } });
        }
        flush();
      }
      // boxes for cooling the air under the sills, and balconies
      const extra = R_ && p.side && p.side[i]; if (extra && near) {
        const block = (s, z, w, h, d, c, out) => { const t = (z - z0) / tall; if (t < 0 || t > 1 || !f.seen(s, t)) return; f.light(s, t, E); f.at(s, t, p3); const [x, y] = p3, k = c, q = W4.slice(), up = z < ALT; tile(x + nx * (out + d), y + ny * (out + d), z, uu[0], uu[1], 0, nx, ny, 0, w / 2, h / 2, k[0] * E[0], k[1] * E[1], k[2] * E[2], TRIM, q); tile(x + nx * (out + d / 2), y + ny * (out + d / 2), z + (up ? h / 2 : -h / 2), uu[0], uu[1], 0, 0, 0, up ? 1 : -1, w / 2, d / 2, k[0] * E[0] * 1.15, k[1] * E[1] * 1.15, k[2] * E[2] * 1.15, TRIM, q); const sd = uu[1] < 0 ? 1 : -1; tile(x + nx * (out + d / 2) + uu[0] * sd * w / 2, y + ny * (out + d / 2) + uu[1] * sd * w / 2, z, nx, ny, 0, uu[0] * sd, uu[1] * sd, 0, d / 2, h / 2, k[0] * E[0] * 0.7, k[1] * E[1] * 0.7, k[2] * E[2] * 0.7, TRIM, q); };
        if (extra.ac && !small) for (let q = 0; q < extra.ac; q++) { const z = clamp((floor(((z0 - p.z) + my() * tall) / F_) + v0) * F_ + p.z - 0.4, z0, z1 - 1), s = (floor(my() * le / bay) + 0.5) * bay / le; if (s < 1) block(s, z, 1, 0.7, 0.55, MAT.trim.c, dep); }
        if (extra.balconies) { const nb = max(1, round(le / bay)); for (const q of extra.balconies) for (let v = ceil((z0 - p.z) / F_) + 1; v < floor((z1 - p.z) / F_); v++) { const s = (q + 1) / nb, z = p.z + (v + v0) * F_ - 0.16; block(s, z, bay * 1.9, 0.18, 1.3, base, dep); block(s, z + 0.6, bay * 1.9, 1, 0.07, MAT.trim.c, dep + 1.22); } }
      }
    }
    const room = (sc, wf, o) => { const q = wf[1] + sc[1] * 0.16, k = q - floor(q), c = RAMP.find(r => k < r[0])[1]; return [0, 1, 2].map(i => mix(c[i], o.theme[i], o.themef)); };
    // neon: broken into lengths of five and a half metres, some dark, some dim
    const neonAt = (x, y, z, id) => { const q = (x + y + z) / 5.5, k = h3(bits(floor(q)), bits(id * 0.37), 77); return q - floor(q) < 0.07 || k < 0.14 ? 0 : k + 0.35; };
    function neonBit(x, y, z, X, Y, u, n, a, b, mat, id) { const k = neonAt(x - X, y - Y, z, id); if (k) { const m = MAT[mat]; tile(x, y, z, u[0], u[1], u[2], n[0], n[1], n[2], a, b, m.e[0] * m.s * k, m.e[1] * m.s * k, m.e[2] * m.s * k, LAMP, [1 + (id * 7 + floor(z / 40)) % 255, 255, 0, 0]); } }

    // one prism: its sides and its top
    function dress(p) {
      const m = MAT[p.mat], N = p.p0.length, X = p.x, Y = p.y, z0 = p.z + p.z0, z1 = p.z + p.z1, tall = z1 - z0, big = max(p.w, p.d, tall), thin = min(p.w, p.d), g = GROUPS[p.g], far = OFF(X + p.p0[0][0], Y) > NEAR, own = mid(p.p0); if (tall < 0.02) return;
      if (far && big < (small ? 2.5 : 1)) return; if (small && big < 1 && !m.e) return;
      if (p.mi === 0 && p.o && MAT[p.mat].g) { for (let i = 0; i < N; i++) windows(p, i, own); if (p.caps && p.p0 === p.p1) lid(p, MAT.trim.c, g); return; }
      if (m.neon) { // a strip of light round a tower, or a bar along something
        for (let i = 0; i < N; i++) { const j = (i + 1) % N, a = p.p0[i], b = p.p0[j], l = hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.2 && tall < 1) continue; const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, 0], nn = [u[1], -u[0], 0], long = max(1, ceil(l / 2.75)), high = max(1, ceil(tall / 2.75)); for (let q = 0; q < long; q++) for (let r = 0; r < high; r++) { const s = (q + 0.5) / long, x = X + mix(a[0], b[0], s), y = Y + mix(a[1], b[1], s), z = mix(z0, z1, (r + 0.5) / high); if (!seen(x, y, z, ...nn)) continue; neonBit(x, y, z, X, Y, u, nn, l / long * 0.505, tall / high * 0.505, p.mat, p.g + 1); } }
        const c = [X + own[0], Y + own[1]]; if (thin < 1.2 && max(p.w, p.d) > 2) { const lie = p.w > p.d, L = max(p.w, p.d), k = ceil(L / 2.75), zz = z1 < ALT ? z1 : z0; for (let q = 0; q < k; q++) { const s = ((q + 0.5) / k - 0.5) * L; neonBit(c[0] + (lie ? s : 0), c[1] + (lie ? 0 : s), zz, X, Y, lie ? [1, 0, 0] : [0, 1, 0], [0, 0, z1 < ALT ? 1 : -1], L / k * 0.505, thin / 2, p.mat, p.g + 1); } } return; }
      const kind = big < 2.5 ? TRIM : WALL, cell = big > 12 ? 8 : 6;
      if (!(thin > 8 && tall < 0.35 && !m.e)) for (let i = 0; i < N; i++) {
        const j = (i + 1) % N, a0 = p.p0[i], b0 = p.p0[j], a1 = p.p1[i], b1 = p.p1[j], l = hypot(b0[0] - a0[0], b0[1] - a0[1]); if (l < 0.02) continue; const nx = (b0[1] - a0[1]) / l, ny = -(b0[0] - a0[0]) / l, cx = X + (a0[0] + b0[0]) / 2, cy = Y + (a0[1] + b0[1]) / 2; if (!OTHER && abs(cx) > 30 && nx * cx > 0.97 * abs(cx)) continue; if (big < 1.2 && ny > 0.5) continue;
        if (g.some(q => q !== p && inside(q, cx + nx * 0.3, cy + ny * 0.3, (z0 + z1) / 2, 0.05) && inside(q, cx + nx * 0.3, cy + ny * 0.3, z0 + tall * 0.95, 0.05))) continue;
        const f = new Face([[X + a0[0], Y + a0[1], z0], [X + b0[0], Y + b0[1], z0], [X + b1[0], Y + b1[1], z1], [X + a1[0], Y + a1[1], z1]], big > 12 && thin > 3, cell); if (m.e) shining(f, m, 1, null); else plain(f, m.c, kind);
      }
      if (p.caps) lid(p, m.e ? m : p.mat === 'roof' ? MAT.roof.c : m.c, g);
    }
    // what lies on top of it (seen from above), or its underside high up. A plate that goes round a tower: only the rim of it
    function lid(p, m, g) {
      const X = p.x, Y = p.y, up = p.z + p.z1 < ALT + 25, z = up ? p.z + p.z1 : p.z + p.z0, poly = up ? p.p1 : p.p0, [w, d] = span(poly), c = mid(poly), side = up ? 1 : -1; if (w < 0.05 || d < 0.05 || (!up && min(w, d) < 0.5)) return; const lit = !!m.e, wet = p.mat === 'roof' || p.mat === 'pool';
      const put = (x, y, a, b, u = [1, 0, 0]) => { if (min(w, d) > 1.5 && g.some(q => q !== p && inside(q, x, y, z + side * 0.05, -0.2))) return; if (!seen(x, y, z, 0, 0, side)) return; if (lit) { tile(x, y, z, ...u, 0, 0, side, a, b, m.e[0] * m.s, m.e[1] * m.s, m.e[2] * m.s, LAMP, null); return; } let E; if (big > 3) E = level(x, y, z, side, big > 10); else { E = [0, 0, 0]; shone(x, y, z, 0, 0, side, false, E); const all = (E[0] + E[1] + E[2]) / 235; E.push(who[0], min(250, who[1] / all), who[2], min(250, who[3] / all)); }
        const v = worn(x - X, y - Y, z * 3) * (big > 100 ? 1 : 0.85 + 0.3 * my()); let k = [m[0] * E[0] * v, m[1] * E[1] * v, m[2] * E[2] * v]; if (wet && up) { if (big <= 3) mirrored(x, y, z, 0, 0, 1, r3); const h = big > 100 ? 0.02 + 0.03 * vnoise(x * 0.12, y * 0.12, 3) : 0.025 + 0.08 * clamp(vnoise(x * 0.2, y * 0.2, 3) * 9 - 4.4, 0, 1); k = k.map((q, i) => q + (big > 3 ? E[7 + i] : r3[i]) * h); } tile(x, y, z, ...u, 0, 0, side, a, b, k[0], k[1], k[2], big < 2.5 ? TRIM : WALL, E.slice(3, 7)); };
      const big = max(w, d), rim = big > 7 && p.z1 - p.z0 < 1.7 && g.some(q => q !== p && inside(q, X + c[0], Y + c[1], z + side * 0.1));
      if (rim) { const N = poly.length; for (let i = 0; i < N; i++) { const a = poly[i], b = poly[(i + 1) % N], l = hypot(b[0] - a[0], b[1] - a[1]), k = max(1, ceil(l / 5)), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, 0], e = 0.45; for (let q = 0; q < k; q++) { const s = (q + 0.5) / k; put(X + mix(a[0], b[0], s) - u[1] * e, Y + mix(a[1], b[1], s) + u[0] * e, l / k * 0.52, e, u); } } return; }
      if (poly.length === 4 && p.box || big < 1.2) { const e = big > 100 ? 3 : 5, a = max(1, ceil(w / e)), b = max(1, ceil(d / e)); for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) put(X + c[0] + ((i + 0.5) / a - 0.5) * w, Y + c[1] + ((j + 0.5) / b - 0.5) * d, w / a * 0.505, d / b * 0.505); return; }
      const st = big > 12 ? 2.4 : big / 6; for (let y = -d / 2 + st / 2; y < d / 2; y += st) { let lo = 1e9, hi = -1e9; const N = poly.length, yy = c[1] + y; for (let i = 0; i < N; i++) { const a = poly[i], b = poly[(i + 1) % N]; if ((a[1] <= yy) !== (b[1] <= yy)) { const x = a[0] + (b[0] - a[0]) * (yy - a[1]) / (b[1] - a[1]); lo = min(lo, x); hi = max(hi, x); } } if (hi <= lo) continue; const k = max(1, ceil((hi - lo) / 5)); for (let i = 0; i < k; i++) put(X + lo + (i + 0.5) / k * (hi - lo), Y + yy, (hi - lo) / k * 0.505, st * 0.505); }
    }
    // light on level ground and roofs changes slowly: worked out every eight metres, and in between from the four around
    const LID = new Map(), S4 = [0, 0, 0], spot = (i, j, z, side, sharp) => { const key = i + ',' + j + ',' + round(z) + side; let E = LID.get(key); if (!E) { E = [0, 0, 0]; shone(i * 8, j * 8, z, 0, 0, side, sharp, E); const all = (E[0] + E[1] + E[2]) / 235 || 1; E.push(who[0], min(250, who[1] / all), who[2], min(250, who[3] / all)); if (side > 0) { mirrored(i * 8, j * 8, z, 0, 0, 1, S4); E.push(...S4); } else E.push(0, 0, 0); LID.set(key, E); } return E; };
    function level(x, y, z, side, sharp) { const a = x / 8, b = y / 8, i = floor(a), j = floor(b), u = a - i, v = b - j, q = [spot(i, j, z, side, sharp), spot(i + 1, j, z, side, sharp), spot(i, j + 1, z, side, sharp), spot(i + 1, j + 1, z, side, sharp)], w = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v], o = new Array(10).fill(0), near_ = q[(u > 0.5 ? 1 : 0) + (v > 0.5 ? 2 : 0)]; for (let k = 0; k < 10; k++) if (k < 3 || k > 6) for (let c = 0; c < 4; c++) o[k] += q[c][k] * w[c]; for (let k = 3; k < 7; k++) o[k] = near_[k]; return o; }

    // a sign: its board, and letters nobody can read, stroke by stroke
    function lettered(s) {
      const long = s.ax ? s.d : s.w, nn = flat(s), u = s.nn ? [-nn[1], nn[0], 0] : s.ax ? [0, s.f, 0] : [-s.f, 0, 0], ox = s.x + nn[0] * (s.ax ? s.w : s.d) / 2, oy = s.y + nn[1] * (s.ax ? s.w : s.d) / 2, w = [s.who, s.low ? 255 : 255, 0, 0], screen = s.mat[0] === 's'; if (!OTHER && abs(s.x) > 45 && nn[0] * s.x > 0) return; if (!s.float && ![0.1, 0.5, 0.9].some(t => seen(ox, oy, s.z + s.h * t, ...nn))) { if (!OTHER || s.road || !OTHER.eyes.some(e => (way(oy + e) - ox) * nn[0] + e * nn[1] > 0)) return; kind = 3; } const plate = OTHER && !s.float ? kind + (kind ? 2 : 4) : kind, mine_ = kind; if (OTHER && s.mat[0] !== 'g') kind = plate;      // (letters alone only make sense where it is they that shine)
      const at = (a, v, out, ux, uz, ha, hb, r, g, b, k = OVER) => tile(ox + u[0] * a + nn[0] * out, oy + u[1] * a + nn[1] * out, s.z + v, u[0] * ux, u[1] * ux, uz, ...nn, ha, hb, r, g, b, k, w);
      const bar = (a0, v0, a1, v1, half, c, k) => { const l = hypot(a1 - a0, v1 - v0), n_ = max(1, ceil(l / 5)), ux = (a1 - a0) / l, uz = (v1 - v0) / l; for (let i = 0; i < n_; i++) { const t = (i + 0.5) / n_; at(mix(a0, a1, t), mix(v0, v1, t), 0.12, ux, uz, l / n_ / 2, half, c[0] * k, c[1] * k, c[2] * k); } };
      // the letters of one size over a stretch of the sign, as Blender's own noise drew them
      const letters = (gs, add, fill, v0, v1, k, colour) => { const go = s.go, H_ = gs * 1.15, sd = s.sd + add, tk = max(s.gt, 0.034), th = tk * gs * 1.06; for (let cw = floor(v0 / H_); cw * H_ < v1 - 0.01; cw++) for (let cu = floor(-long / 2 / gs + go + 0.001); (cu - go) * gs < long / 2 - 0.01; cu++) {
        const q = [1.5, 2.5, 3.5, 4.5].map(e => white(cu + 0.5, cw + 0.5, sd + e)), a = x => clamp((cu + x - go) * gs, -long / 2, long / 2), v = y => clamp((cw + y) * H_, v0, v1), c = colour(a(0.5), v(0.5)), b_ = (x0, y0, x1, y1, h = th) => { const A = a(x0), B = a(x1), Y0 = v(y0), Y1 = v(y1); if (hypot(B - A, Y1 - Y0) > 0.02) bar(A, Y0, B, Y1, h, c, k); };
        if (q[3][0] < 0.3) { if (q[3][1] < 0.75) for (let i = 0; i < 12; i++) { const e = i / 12 * TAU, f = (i + 1) / 12 * TAU; b_(0.5 + 0.31 * cos(e), 0.5 + 0.31 * sin(e), 0.5 + 0.31 * cos(f), 0.5 + 0.31 * sin(f)); } if (q[3][1] > 0.45) b_(0.5 - 0.7 * 0.34, 0.16, 0.5 + 0.7 * 0.34, 0.84); if (q[3][2] < 0.5) b_(0.08, 0.5, 0.92, 0.5); continue; }
        [0.17, 0.5, 0.83].forEach((p, i) => { if (q[0][i] < fill) b_(0.14, p, 0.86, p, th * 1.12); const x = 0.19 + 0.31 * i, hi = q[1][i] < fill, lo = q[2][i] < fill; if (hi || lo) b_(x, lo ? 0.12 : 0.5, x, hi ? 0.88 : 0.5); }); } };
      const boards = (c, k) => { const a = max(1, ceil(long / 5.5)), b = max(1, ceil(s.h / 5.5)); for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const col = c((i + 0.5) / a, (j + 0.5) / b); at(((i + 0.5) / a - 0.5) * long, (j + 0.5) / b * s.h, 0, 1, 0, long / a * 0.503, s.h / b * 0.503, col[0] * k, col[1] * k, col[2] * k, WALL); } };
      if (!screen) { const m = MAT[s.mat]; const dark = s.mat[0] === 'i', k = OTHER ? 0.055 : 0.012; if (!s.open) { kind = plate; boards(() => m.e, (dark ? 0.42 + k : k) * m.s); if (!dark) kind = mine_; } if (s.rim) for (const [a, b, c, d] of [[-1, 0, 1, 0], [-1, 1, 1, 1], [-1, 0, -1, 1], [1, 0, 1, 1]]) bar(a * (long / 2 + s.rim), b ? s.h + s.rim : -s.rim, c * (long / 2 + s.rim), d ? s.h + s.rim : -s.rim, 0.05, m.e, m.s); letters(s.g, 0, 0.62, 0, s.h, (dark ? k : 1) * m.s, () => m.e); return; }
      const [h0, hr] = [[0.96, 0.1], [0.48, 0.16], [0.02, 0.1], [0, 1]][+s.mat.at(-1)], soft = (a, v) => 0.52 + 0.4 * (vnoise(a * 0.02 + 5, v * 0.02 + s.sd, 0) - 0.5), hue = (a, v) => { let h = h0 + soft(a, v) * hr; h -= floor(h); const f = i => { const k = (i + h * 6) % 6; return 1 - 0.92 * max(0, min(k, 4 - k, 1)); }; return [f(5), f(3), f(1)]; };
      boards((x, y) => { const a = (x - 0.5) * long, v = y * s.h, e = soft(a, v) ** 2 * 0.3; return hue(a, v).map(q => q * e); }, 2.7 * GLASS); const K_ = 2.7 * GLASS * 0.85;
      for (let v = 6.6; v < min(28, s.h); v += 2.2) { const q = v - 17, l = 121 - q * q; if (l > 0) { const r = min(sqrt(l), long / 2), c = hue(0, v); bar(-r, v, r, v, 0.68, c, K_ * 0.75); } } if (s.h > 32) letters(7.5, 5, 0.62, 30, s.h, K_, hue); if (!small) letters(1.6, 9, 0.5, 0, min(4.5, s.h), K_, hue);
    }

    // ---------------------------------------------------------------- the ground and what moves on it
    function streetsAndCars(share, many) {
      let q = 0; const mine = () => q++ % many === share, E = [0, 0, 0], ground = (x, y, w, d, wet) => { if (!mine() || !seen(x, y, 0.6, 0, 0, 1)) return; const cut = wet && abs(x) < 60 ? 2 : 1; w /= cut; d /= cut; for (let i = 0; i < cut; i++) for (let j = 0; j < cut; j++) { const X = x + (i + 0.5 - cut / 2) * w, Y = y + (j + 0.5 - cut / 2) * d, L = level(X, Y, 0.7, 1, false), puddle = wet ? 0.02 + 0.07 * vnoise(X * 0.12, Y * 0.12, 1) : 0.015, b = (wet ? 0.05 : 0.02) * (0.85 + 0.3 * vnoise(X * 0.4, Y * 0.15, 7)), lit = wet ? 0.035 : 0, e3_ = [0, 0, 0]; street(X, Y, e3_);
          tile(X, Y, 0.5, 1, 0, 0, 0, 0, 1, w / 2 * 1.01, d / 2 * 1.01, b * L[0] + puddle * L[7] + lit * e3_[0], b * L[1] + puddle * L[8] + lit * e3_[1], b * L[2] + puddle * L[9] + lit * e3_[2], WALL, L.slice(3, 7)); } };
      for (let y = 3; y < LEN; y += 6) { for (let x = -18; x <= 18; x += 6) ground(x, y, 6, 6, true); for (const s of [-1, 1]) for (const X of SIDES[s > 0 ? 1 : 0]) if (!closed(s * X, y)) for (const e of [-2.5, 2.5]) ground(s * X + e, y, 5, 6, true); }
      for (const Y of CROSS) for (let x = 26; x < XT; x += 6) for (const s of [-1, 1]) for (const e of [-3, 3]) if (!SIDES[s > 0 ? 1 : 0].some(X => abs(x - X) < 5) && !closed(s * x, Y)) ground(s * x, Y + e, 6, 6, true);
      for (let y = 5; y < LEN; y += 10) for (let x = -XT + 5; x < XT; x += 10) if (abs(x) > 24) ground(x, y, 10, 10, false);
      const lamp = (x, y, z, ax, dr, half, m, tilt) => { const nx = ax ? dr : 0, ny = ax ? 0 : dr, l = hypot(1, tilt); tile(x, y, z, ax ? 0 : 1, ax ? 1 : 0, 0, nx / l, ny / l, tilt / l, half * 1.3, half, m.e[0] * m.s, m.e[1] * m.s, m.e[2] * m.s, LAMP, null); };
      for (const [x, y, z, w, d, h, mat] of tiny) { if (!mine()) continue; const m = MAT[mat]; if (mat === 'paint' && (small || !seen(x, y, z, 0, 0, 1))) continue; tile(x, y, z + h, 1, 0, 0, 0, 0, 1, w / 2, d / 2, m.e[0] * m.s, m.e[1] * m.s, m.e[2] * m.s, LAMP, null); if (mat === 'lamp') tile(x, y - d / 2, z + h / 2, 1, 0, 0, 0, -1, 0, w / 2, h / 2, m.e[0] * m.s, m.e[1] * m.s, m.e[2] * m.s, LAMP, null); }
    }
    /* the traffic drives, so it is not among the tiles (engine.js, streamsOver): straight lanes, in metres of the store's own axes, twelve numbers each: where one begins, how long it is;
       which way it goes, 1 if it runs on into the next repeat; how fast (m/s), half as wide as a car is, how large its trail is, 1 if it is in the air. cars: lane, how far along,
       its own number, its rank (from 0 to 4: how much traffic it takes for it to be there; at 4 they stand bumper to bumper) */
    function traffic() {
      const d = own(seed * 13 + 3), lanes = [], out = [], u = (a, b) => a + (b - a) * d();
      const lane = (x, y, z, dx, dy, len, loop, v, air, gap) => { const i = lanes.length / 12; lanes.push(x, z, -y, len, dx, 0, -dy, loop ? 1 : 0, v, air ? 1.35 : 0.82, air ? 1.9 : 1, air ? 1 : 0); const l = []; for (let s = u(0, gap); s < len - (loop ? gap * 0.6 : 0); s += gap * (d() < 0.8 ? u(0.75, 1.3) : u(1.8, 5))) l.push(s);
        const n = l.length, at = d(); l.forEach((s, k) => out.push(i, s, d(), 4 * ((k * 0.618034 + at) % 1))); };      // (the ranks are spread evenly along it)
      // the open stretches of a street from a to b; round: it goes on for ever, and is one lane if nothing was built over it
      const open = (a, b, shut, round_) => { const l = []; let from = null, o = 0; if (round_) { while (o < b - a && !shut(a + o)) o += 4; if (o >= b - a) return [[a, b, true]]; } for (let q = a + o; q <= b + o; q += 4) { const no = q > b + o - 4 || shut(round_ ? a + (q - a) % (b - a) : q); if (!no && from === null) from = q; if (no && from !== null) { if (q - from > 60) l.push([from, q, false]); from = null; } } return l; };
      for (const x of [1.9, 4.4, 7, 10.5, 14, 17.5]) for (const s of [-1, 1]) for (const high of x === 10.5 || x === 14 ? [false, true] : [false]) lane(s * x, s > 0 ? 0 : LEN, high ? 29.3 : 0.5, 0, s, LEN, true, (high ? 25 : 21 - x * 0.45) * u(0.92, 1.08), false, 9);
      for (const Y of CROSS) for (const s of [-1, 1]) for (const [a, b] of open(-XT, XT, x => closed(x, Y), false)) lane(s > 0 ? a : b, Y + s * 3.5, 0.5, s, 0, b - a, false, u(10, 15), false, 10);
      for (const e of [-1, 1]) for (const X of SIDES[e > 0 ? 1 : 0]) for (const s of [-1, 1]) for (const [a, b, loop] of open(0, LEN, y => closed(e * X, y), true)) lane(e * X + s * 2.5, s > 0 ? a : b, 0.5, 0, s, b - a, loop, u(9, 14), false, 10);
      // in the air: over the avenue at four heights, over every other cross street at one. Each lane at the height nearest to its own where no bridge is in the way
      const clear = (z, x0, x1, y0, y1) => { let best = z, most = -1e9; for (let o = 0; o <= 30; o++) for (const q of o ? [z - o, z + o] : [z]) { let room = 9; for (const [cx, cy, wx, wy, zz] of spans) if (cx + wx / 2 > x0 && cx - wx / 2 < x1 && cy + wy / 2 > y0 && cy - wy / 2 < y1) room = min(room, q > zz ? q - zz - 7 : zz - q - 3); if (room - o * 0.05 > most) { most = room - o * 0.05; best = q; } } return best; };
      for (const z of [110, 160, 212, 282]) for (const x of [7.5, 12]) for (const s of [-1, 1]) lane(s * x, s > 0 ? 0 : LEN, clear(z + u(-3, 3), s * x - 3, s * x + 3, 0, LEN), 0, s, LEN, true, (z > 200 ? 52 : 44) * (x < 10 ? 1.12 : 1) * u(0.96, 1.04), true, 24);
      CROSS.forEach((Y, k) => { if (k % 2 === 0) for (const s of [-1, 1]) for (const [a, b] of open(-XT, XT, x => closed(x, Y), false)) if (b - a > 160) lane(s > 0 ? a : b, Y + s * 2.6, clear(u(85, 190), a, b, Y + s * 2.6 - 3, Y + s * 2.6 + 3), s, 0, b - a, false, u(30, 42), true, 26); });
      return {lanes: Float32Array.from(lanes), streams: Float32Array.from(out)};
    }

    // ---------------------------------------------------------------- one share of it all, finished: packed as SplatTide.makeStore has it. One unit is ten metres
    function share(k, many) {
      n = 0; G.fill(kind = 0); let i = 0; for (const p of parts) { if ((i++ >> 3) % many === k) { if (OTHER) kind = p.plate ? 4 : p.o || p.tower ? 1 : p.mat[1] === '_' && p.mat[0] === 'n' ? 2 : 0; dress(p); } } kind = 0; i = 0; for (const s of signs) if (i++ % many === k) { lettered(s); kind = 0; } OTHER ? OTHER.share(tools, k, many) : streetsAndCars(k, many);
      const t0 = new Float32Array(n * 4), t1 = new Uint8Array(n * 4), t2 = new Uint8Array(n * 4), w = new Uint8Array(n * 4), to = new Uint32Array(n), code = v => clamp(round((log(max(v, 1e-5)) + 10) * 16), 0, 255), r = own(3 + k); for (let i = 0; i < n; i++) to[i] = i; for (let i = n - 1; i > 0; i--) { const j = floor(r() * (i + 1)), v = to[i]; to[i] = to[j]; to[j] = v; }
      for (let i = 0; i < n; i++) {
        const o = i * 3, d = i * 6, e = i * 4, q = to[i] * 4; let lx = D[d] / 127, ly = D[d + 2] / 127, lz = -D[d + 1] / 127, nx = D[d + 3] / 127, ny = D[d + 5] / 127, nz = -D[d + 4] / 127, l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const dt = lx * nx + ly * ny + lz * nz; lx -= dt * nx; ly -= dt * ny; lz -= dt * nz; l = hypot(lx, ly, lz) || 1; lx /= l; ly /= l; lz /= l;
        let z = -P[o + 1] / SIZE; z -= LEN / SIZE * ceil(z / (LEN / SIZE)); t0[q] = P[o] / SIZE; t0[q + 1] = (P[o + 2] - BASE) / SIZE; t0[q + 2] = z; t0[q + 3] = code(S[i * 2] / SIZE) + 256 * code(S[i * 2 + 1] / SIZE) + 262144 * G[i]; t1[q] = code(0.012 / SIZE); t2[q] = C[e]; t2[q + 1] = C[e + 1]; t2[q + 2] = C[e + 2]; t2[q + 3] = C[e + 3]; w[q] = H[e]; w[q + 1] = H[e + 1]; w[q + 2] = H[e + 2]; w[q + 3] = H[e + 3];
        const mx = ny * lz - nz * ly, my_ = nz * lx - nx * lz, mz = nx * ly - ny * lx, tr = lx + my_ + nz; let qw, qx, qy, qz;
        if (tr > 0) { const s = sqrt(tr + 1) * 2; qw = s / 4; qx = (mz - ny) / s; qy = (nx - lz) / s; qz = (ly - mx) / s; } else if (lx > my_ && lx > nz) { const s = sqrt(1 + lx - my_ - nz) * 2; qw = (mz - ny) / s; qx = s / 4; qy = (mx + ly) / s; qz = (nx + lz) / s; } else if (my_ > nz) { const s = sqrt(1 + my_ - lx - nz) * 2; qw = (nx - lz) / s; qx = (mx + ly) / s; qy = s / 4; qz = (ny + mz) / s; } else { const s = sqrt(1 + nz - lx - my_) * 2; qw = (ly - mx) / s; qx = (nx + lz) / s; qy = (ny + mz) / s; qz = s / 4; }
        if (qw < 0) { qx = -qx; qy = -qy; qz = -qz; } t1[q + 1] = round(qx * 127.5 + 127.5); t1[q + 2] = round(qy * 127.5 + 127.5); t1[q + 3] = round(qz * 127.5 + 127.5);
      }
      return {n, t0, t1, t2, w};
    }
    // the haze: its colour in every cell, as it will look on the screen, and how thick it hangs there; a cell more at both ends, where the repeats meet
    const TINT = OTHER ? [1, 1, 1] : [1.04, 0.955, 0.98];      // (low down a little more rose than the film gives, measured against the Blender stills)
    function haze() {
      const nz = JY + 2, data = new Float32Array(JX * JZ * nz * 4); for (let b = 0; b < nz; b++) for (let c = 0; c < JZ; c++) for (let a = 0; a < JX; a++) { const y = ((JY - b) % JY + JY) % JY, q = (a + JX * (y + JY * c)) * 3, o = (a + JX * (c + JZ * b)) * 4, z = (c + 0.5) * JV, rose = clamp((320 - z) / 220, 0, 1), v = film(J[q] * DYE[0] * MIST + VEIL[0], J[q + 1] * DYE[1] * MIST + VEIL[1], J[q + 2] * DYE[2] * MIST + VEIL[2]); data[o] = v[0] * mix(1, TINT[0], rose); data[o + 1] = v[1] * mix(1, TINT[1], rose); data[o + 2] = v[2] * mix(1, TINT[2], rose); data[o + 3] = SIZE * (FOG + LOW * exp(-z / HIGH)); }
      const s = film(...JSKY); return {data, nx: JX, ny: JZ, nz, sky: [...s]};
    }
    const tools = {fine, python, own, R, R2, K, T, FACS, PAL, MAT, MB, parts, put, signs, lights, greeble, solid: (x, y, z) => { const a = floor((x - X0) / V), c = floor(z / V); if (a >= 0 && a < VX && c >= 0 && c < VZ) solid[a + VX * (wy(floor(y / V)) + VY * c)] = 1; }, tile, lettered, as: v => { kind = v; }, within: (g, q, x, y, z) => GROUPS[g].some(p => p !== q && inside(p, x, y, z, 0.05)), film, shone, ray, hit: () => hitSign, free, seen, who, vnoise, worn, my, WALL, LAMP, OVER, TRIM};
    // which building stands where, for the scan that climbs each by itself (rise.js): the bodies of the towers as boxes, nine numbers each. Bridges hang in the air: they are none
    const plots = () => { const by = new Map(), out = []; for (const p of parts) if (p.o && p.mi === 0 && min(p.w, p.d) > 4 && p.z1 - p.z0 > 6) (by.get(p.g) || by.set(p.g, []).get(p.g)).push(p); for (const [g, l] of by) { if (min(...l.map(p => p.z + p.z0)) - BASE > (OTHER ? 60 : 40)) continue; for (const p of l) { const q = [...p.p0, ...p.p1], xs = q.map(v => v[0]), ys = q.map(v => v[1]), a = min(...xs), b = max(...xs), c = min(...ys), d = max(...ys); out.push(g, (p.x + (a + b) / 2) / SIZE, -(p.y + (c + d) / 2) / SIZE, (b - a) / 2 / SIZE, (d - c) / 2 / SIZE, 1, 0, (p.z + p.z0 - BASE) / SIZE, (p.z + p.z1 - BASE) / SIZE); } } return Float32Array.from(out); };
    const path = () => { if (OTHER) return OTHER.path(); const l = []; for (let y = 0; y <= LEN; y += 10) l.push([way(y) / 10, -y / 10]); return l; };
    return {tools, city, log_, parts, signs, lights, tiny, traffic, prepare, glow, setAir, share, haze, path, way: () => ({path: path(), plots: plots(), ...(OTHER ? OTHER.more ? OTHER.more(tools) : {} : traffic())}), J, cells: JX * JY * JZ, film, count: () => n};
  }

  /* A team of workers. Each works out the whole city for itself (a second), then they share the slow part: first the light in the air, three times over, each time
     with what the last one found, then the tiles. seed: another number is another city by the same rules (22 with even blocks is the one made in Blender) */
  const makeDusk = (progress = () => {}, seed = 22, even = false) => raiseCity(progress, `${seed}, ${!!even}`, CELLS, duskStore);
  // args: what duskWorker is given after its first argument, as text; cells: how many cells of air there are; finish: makes the store of what they bring
  async function raiseCity(progress, args, cells, finish, say = {streets: 'Laying out the streets…', fog: 'Lighting the fog…', towers: 'Building the towers…'}) {
    const small = matchMedia('(pointer:coarse)').matches, many = Math.max(1, Math.min(small ? 3 : 10, (navigator.hardwareConcurrency || 4) - 1)), bad = m => new Error('The city couldn\'t be built: ' + (m || 'no memory'));
    const code = `const D = (${duskWorker})(${small ? 0.6 : 1}, ${args}); D.prepare(); onmessage = e => { const {id, job, a} = e.data; try { const r = D[job](...a) || {}; postMessage({id, r}, [...new Set(Object.values(r).filter(v => v && v.buffer).map(v => v.buffer))]); } catch (x) { postMessage({id, bad: String(x && x.message || x)}); } };`;
    const url = URL.createObjectURL(new Blob([code], {type: 'text/javascript'})), waits = new Map(); let next = 0;
    const team = Array.from({length: many}, () => { const w = new Worker(url); w.onmessage = e => { const [yes, no] = waits.get(e.data.id); waits.delete(e.data.id); e.data.bad ? no(bad(e.data.bad)) : yes(e.data.r); }; w.onerror = e => { for (const [, no] of waits.values()) no(bad(e.message)); }; return w; });
    const ask = (w, job, ...a) => new Promise((yes, no) => { const id = next++; waits.set(id, [yes, no]); w.postMessage({id, job, a}); });
    let done = 0; const all = 3 * GLOWS + SHARES, run = async (jobs, what) => { const out = []; let at = 0; await Promise.all(team.map(async w => { while (at < jobs.length) { const i = at++; out[i] = await ask(w, ...jobs[i]); progress(what, 0.02 + 0.95 * ++done / all); } })); return out; };
    try {
      progress(say.streets, 0.01); const each = Math.ceil(cells / GLOWS);
      for (let k = 0; k < 3; k++) { const air = await run(Array.from({length: GLOWS}, (_, i) => ['glow', i * each, Math.min(cells, (i + 1) * each), k === 0, small ? 24 : k < 2 ? 32 : 48]), say.fog); await Promise.all(team.map(w => ask(w, 'setAir', air))); }
      const parts = await run(Array.from({length: SHARES}, (_, i) => ['share', i, SHARES]), say.towers); const haze = await ask(team[0], 'haze'), path = await ask(team[0], 'way');
      // all of it in one store, the parts dealt out like cards, so that any share of the splats is an even share of the city
      progress('Placing the splats…', 0.98); const n = parts.reduce((s, p) => s + p.n, 0), st = SplatTide.makeStore(n), who = new Uint8Array(st.t2.length), left = parts.map(p => p.n); let at = 0, over = 0;
      for (let i = 0; i < n; i++) { let k = -1, most = -1; if (i % 64) k = over; else { for (let q = 0; q < parts.length; q++) { const r = left[q] / parts[q].n; if (r > most) { most = r; k = q; } } over = k; } while (!left[k]) k = (k + 1) % parts.length; const p = parts[k], j = (p.n - left[k]--) * 4, o = at++ * 4; for (let q = 0; q < 4; q++) { st.t0[o + q] = p.t0[j + q]; st.t1[o + q] = p.t1[j + q]; st.t2[o + q] = p.t2[j + q]; who[o + q] = p.w[j + q]; } }
      return finish(st, who, haze, path.path, path);
    } finally { team.forEach(w => w.terminate()); URL.revokeObjectURL(url); }
  }
  // what the engine has to know of it (crisp 3: every splat is a flat piece that hides what lies behind it; own: the fog keeps the colours it was lit with)
  const duskStore = (st, who, haze, path, more) => ({...st, who, plots: more.plots, traffic: {lanes: more.lanes, streams: more.streams, long: 1200, metre: 0.1, cars: []}, air: {mist: true, nx: haze.nx, ny: haze.ny, nz: haze.nz, x: -50, y: 0, z: -122, sx: 2, sy: 2, sz: 2, along: [0, 0, -120], reach: 240, near: 1, own: 1, data: haze.data}, cam: [path[0][0], 24, 0], yaw: 0, pitch: -0.26, unit: 2, floorY: 0, skyAt: 1000, thin: 45, crisp: 3,
    dry: true, fly: true, sight: 240, always: true, warps: {reach: 240, turn: 240}, loop: {a: {x: path[0][0], y: 0, z: 0, yaw: 0}, b: {x: path[0][0], y: 0, z: -120, yaw: 0}, path}});
  const CELLS = 50 * 60 * 36, GLOWS = 24, SHARES = 24;
  Object.assign(globalThis.SplatTide = globalThis.SplatTide || {}, {makeDusk, raiseCity, duskWorker, duskStore});
})();
