/* Splat Tide: Neon Highway, a road on stilts through a city of signs at night, after rain, made entirely in code. Nothing is loaded.

   The owner and Claude first built this road in Blender. Here the same rules run again with the same dice (as in dusk.js, whose towers, signs, light and film this uses:
   duskWorker's OTHER), so with the seed 31 every road, tower, sign and car stands where it stood there. Any other seed is another city, and the rest of `how` reshapes it:
   how high the hills are, how wide the bends, how tall and how close the towers, how many signs, what crosses the road and what it runs through.

   In metres as Blender had it: x across, y along the road, z up; one unit of the store is one metre: (x, z - 47.6, -y). The way that is flown is the road's own line, 1.6 m
   above the asphalt (47.6 at the start), and the eye 1.6 m above that.
   The road is wet. What the one you drive on mirrors is worked out as it is drawn (engine.js, roadOver); for the others it was looked up once, as a driver twelve
   metres farther back sees it, by rays that find the signs by their exact edges. */
'use strict';
(() => {
  /* runs in the workers, beside duskWorker, so it uses nothing from outside */
  function highwayPlan(how) {
    const {sin, cos, sqrt, abs, min, max, floor, ceil, hypot, PI, exp, atan2, sign} = Math, L = 960, HW = 8.4, Z0 = 46, EYE = 3.2;
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const COLS = ['cyan', 'cyan', 'cyan', 'amber', 'amber', 'amber', 'red', 'red', 'pink', 'pink', 'magenta', 'violet', 'green'], grid = how.place === 'grid', bare = grid && how.road === 'off', WHITE = [1, 1, 1], [AMB, CYN, RED, COLD] = grid ? [WHITE, WHITE, WHITE, WHITE] : [[1, 0.33, 0.035], [0.06, 0.7, 1], [1, 0.012, 0.008], [0.62, 0.9, 1]];      // (grid: the road runs over an endless grid of light instead, grid.js. What shines there is built white, and takes the grid's colour as it is drawn; bare: there is no road at all, the traffic runs on the grid itself)
    if (bare) how = {...how, hills: 0};
    const PAL = {pink: [1, 0.04, 0.3], magenta: [0.75, 0.05, 1], cyan: [0.02, 0.62, 1], amber: [1, 0.3, 0.02], red: [1, 0.025, 0.02], green: [0.15, 1, 0.45], violet: [0.85, 0.92, 1]};
    const linspace = (a, b, n) => Array.from({length: n}, (_, i) => i === n - 1 ? b : a + (b - a) * i / (n - 1)), arange = (a, b, s) => Array.from({length: max(0, ceil((b - a) / s))}, (_, i) => a + i * s);
    const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => hypot(a[0], a[1], a[2]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

    // ---------------------------------------------------------------- roads
    // the main road's line, for any y (it repeats)
    const line = y => { y -= L * floor(y / L); const t = y / L, e = sm(20, 150, y) * (1 - sm(L - 150, L - 20, y)); return [e * how.bends * (54 * sin(4 * PI * t - 0.5) + 15 * sin(6 * PI * t + 1.2)), y, Z0 + e * how.hills * (6.5 * sin(4 * PI * t + 2.2) + 2.5 * sin(6 * PI * t))]; };
    // a road's middle line with a frame at every station: along, across (to the right) and up, leaning into its bends
    class Curve {
      constructor(P, hw, bank, name) {
        const d = [0]; for (let i = 1; i < P.length; i++) d.push(d[i - 1] + len(sub(P[i], P[i - 1]))); const end = d.at(-1), n = max(4, floor(end / 3)), q = linspace(0, end, n + 1); let j = 0;
        this.P = q.map(x => { while (j < d.length - 2 && d[j + 1] < x) j++; const t = clamp((x - d[j]) / (d[j + 1] - d[j] || 1), 0, 1); return [0, 1, 2].map(k => mix(P[j][k], P[j + 1][k], t)); }); this.len = end; this.hw = hw; this.name = name; this.step = end / n; this.n = n;
        const grad = f => q.map((_, i) => { const a = max(0, i - 1), b = min(n, i + 1), u = f(a), v = f(b), k = (b - a) * this.step; return Array.isArray(u) ? [0, 1, 2].map(c => (v[c] - u[c]) / k) : (v - u) / k; });
        this.T = grad(i => this.P[i]).map(unit); const S = this.T.map(t => unit([t[1], -t[0], 0])), h = this.T.map(t => atan2(t[1], t[0])); for (let i = 1; i <= n; i++) h[i] += 2 * PI * Math.round((h[i - 1] - h[i]) / (2 * PI));
        const k = grad(i => h[i]), lean = k.map((_, i) => { let s = 0; for (let a = -4; a <= 4; a++) s += k[clamp(i + a, 0, n)] / 9; return clamp(-s * bank * 1.2, -0.1, 0.1); });
        this.S = S.map((s, i) => { const N = cross(s, this.T[i]); return add(s.map(v => v * cos(lean[i])), N, -sin(lean[i])); }); this.N = S.map((s, i) => { const N = cross(s, this.T[i]); return add(N.map(v => v * cos(lean[i])), s, sin(lean[i])); });
      }
      at(x) { const f = clamp(x / this.step, 0, this.n), i = min(this.n - 1, floor(f)), t = f - i, g = A => [0, 1, 2].map(k => A[i][k] + (A[i + 1][k] - A[i][k]) * t); return [g(this.P), g(this.T), g(this.S), g(this.N)]; }
      pt(x, u, v) { const [P, , S, N] = this.at(x); return [0, 1, 2].map(k => P[k] + S[k] * u + N[k] * v); }
      near(y) { let b = 0, m = 1e9; this.P.forEach((p, i) => { const d = abs(p[1] - y); if (d < m) { m = d; b = i; } }); return b * this.step; }
    }
    const spline = C => { C = [C[0].map((v, k) => 2 * v - C[1][k]), ...C, C.at(-1).map((v, k) => 2 * v - C.at(-2)[k])]; const out = []; for (let i = 1; i < C.length - 2; i++) for (let j = 0; j < 40; j++) { const t = j / 40, [a, b, c, d] = C.slice(i - 1, i + 3); out.push([0, 1, 2].map(k => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3))); } out.push(C.at(-2)); return out; };
    // gives a joining road the lean of the road it joins, easing out over the next stretch
    function settle(r, c, inn) {
      const e = r.P.map((_, i) => inn(i * r.step) ? 1 : 0), ker = Array.from({length: 17}, (_, i) => 0.5 - 0.5 * cos(2 * PI * i / 16)), sum = ker.reduce((a, b) => a + b), k = e.map((v, i) => max(v, ker.reduce((s, w, a) => s + w * e[clamp(i + a - 8, 0, e.length - 1)], 0) / sum));
      k.forEach((w, i) => { if (w > 0.001) { const [, , S, N] = c.at(c.near(r.P[i][1])); r.S[i] = unit([0, 1, 2].map(q => mix(r.S[i][q], S[q], w))); r.N[i] = unit([0, 1, 2].map(q => mix(r.N[i][q], N[q], w))); } });
    }
    const M = new Curve(linspace(0, L, 1200).map(y => { const p = line(y); p[1] = y; if (y === L) p[2] = Z0; return p; }), HW, 9, 'main'), at = s => M.near(s), roads = [M]; let r1, r2, r3, r4, r5, r6, r7, r8;
    { const c = line(330), z = c[2]; r1 = new Curve(spline([[-470, 215, z + 12], [-230, 262, z + 13], [c[0] - 60, 300, z + 13], [c[0] + 60, 322, z + 13], [250, 392, z + 14], [480, 470, z + 16]]), 6.4, 9, 'r1');
      r2 = new Curve(spline([[-470, 520, z + 20], [-240, 470, z + 24], [c[0] - 70, 405, z + 26], [c[0] + 20, 352, z + 26], [c[0] + 105, 270, z + 25], [210, 150, z + 22], [330, 20, z + 18], [480, -40, z + 14]]), 6.4, 9, 'r2');
      r4 = new Curve(spline([[480, 250, 26], [240, 300, 27], [c[0] + 40, 385, 26], [c[0] - 90, 430, 26], [-250, 410, 27], [-480, 330, 28]]), 6.4, 9, 'r4'); r7 = new Curve(spline([[-470, 60, 78], [-240, 120, 76], [-40, 178, 74], [140, 190, 75], [300, 130, 77], [480, 90, 78]]), 6.4, 9, 'r7');
      // a ramp that swings in from the right and merges; it runs beside the main deck and slides under its edge
      const sa = at(405), sb = at(500), mg = linspace(sa, sb, 40).map(q => M.pt(q, 13.5 - 9.1 * sm(sa, sb, q), -0.05)), a0 = mg[0], dr = unit(sub(mg[0], mg[1]));
      const lead = spline([[480, 40, 74], [330, 120, 72], [a0[0] + dr[0] * 150 + 70, a0[1] + dr[1] * 150 - 10, a0[2] + 14], add(add(a0, dr, 70), [10, 0, 5]), add(add(a0, dr, 24), [0.8, 0, 1.2]), a0]); r3 = new Curve([...lead.slice(0, -1), ...mg], 4.6, 9, 'r3'); r3.join = r3.len - (sb - sa); settle(r3, M, s => s > r3.join - 2);
      // an exit that leaves to the left, climbs and swings away
      const ea = at(700), eb = at(782), ex = linspace(ea, eb, 36).map(q => M.pt(q, -4.4 - 9.1 * sm(ea, eb, q), -0.05)), e1 = ex.at(-1), d2 = unit(sub(ex.at(-1), ex.at(-2))), tail = spline([e1, add(add(e1, d2, 24), [-1, 0, 1]), add(add(e1, d2, 75), [-16, 0, 6]), add(add(e1, d2, 140), [-75, -10, 14]), [-300, 850, 70], [-480, 820, 74]]);
      r5 = new Curve([...ex, ...tail.slice(1)], 4.6, 9, 'r5'); r5.join = eb - ea; settle(r5, M, s => s < r5.join + 2);
      // a long neighbour that keeps pace on either side, both ending as they began
      const w = 2 * PI / L, yy = linspace(0, L, 700); r6 = new Curve(yy.map(y => [-185 + 34 * sin(w * y) + 12 * sin(2 * w * y + 1), y, 58 + 8 * sin(w * y + 2)]), 6.4, 9, 'r6'); r8 = new Curve(yy.map(y => [205 + 30 * sin(w * y + 2.4), y, 34 + 5 * sin(w * y)]), 6.4, 9, 'r8'); }
    // which of them there are: all, only those that cross, only those that run beside, or none
    const all = [r1, r2, r4, r7, r3, r5, r6, r8], X = how.roads, crossing = X === 'all' || X === 'cross', beside = X === 'all' || X === 'beside', has = r => r === M || !(grid && (r === r4 || r === r8)) && (r === r6 || r === r8 ? beside : crossing); roads.push(...all); const shown = roads.filter(has);
    roads.forEach((r, i) => { r.id = i; });
    // the main road's stretches: the gallery and the tunnel
    const G0 = at(560), G1 = at(690), T0 = at(806), T1 = at(905), hg = 8.6, ri = HW + 1.1, hv = 7.6, arc = k => linspace(-0.1, PI + 0.1, 25).map(t => [-(ri + k) * cos(t), (hv + k) * max(-0.12, sin(t))]), hall = how.hall === 'on', tube = how.tunnel === 'on', gates = [];
    if (how.gates > 0) { const every = 24 / how.gates; for (const s of arange(at(24), at(205), every)) gates.push([s, 8.2]); for (const s of arange(at(705), at(790), every)) gates.push([s, 9]); if (how.gates > 1.5) { for (const s of arange(at(228), at(540), every * 2)) gates.push([s, 8.2]); } if (!hall) for (const s of arange(at(568), at(690), every)) gates.push([s, 8.2]); if (!tube) for (const s of arange(at(806), at(925), every)) gates.push([s, 9]); }

    // ---------------------------------------------------------------- the plan: towers, signs, traffic, lamps. The dice fall in the order they fell in Blender
    const cars = [], heads = [], rods = [], beams = [], hero = [];
    function plan(t) {
      const R = t.python(how.seed), U = R.uniform, rnd = R.random, {K, T, FACS, lights, signs, put, MB} = t, kit = t.R, on = r => has(r), mine = t.own(how.seed * 3 + 1);
      // street lamps: cold on the high roads, amber on the low ones
      const lamp = (c, s, sd, kind, e = 1) => { const w = c.hw * sd, H = 8.5, l = {c, s, sd, kind, pts: [[w, 0.9], [w, H * 0.8], [w - sd * 0.5, H * 0.94], [w - sd * 1.5, H], [w - sd * 2.8, H * 1.01]].map(([u, v]) => c.pt(s, u, v))}, h = l.pts.at(-1); heads.push(l); lights.push({k: 'point', x: h[0], y: h[1], z: h[2] - 0.35, e: (kind ? 1100 : 2000) * e, c: kind ? [1, 0.45, 0.12] : [0.45, 0.9, 1]}); };
      for (const [r, kind, st] of [[r1, 0, 30], [r2, 0, 28], [r7, 0, 30], [r3, 1, 30], [r5, 1, 30], [r4, 1, 34], [r6, 0, 34], [r8, 1, 34]]) if (on(r) && !grid) for (const s of arange(r === r5 ? r5.join + 12 : 12, r === r3 ? r3.join - 8 : r.len, st)) lamp(r, s, r === r5 ? -1 : 1, kind);
      if (!grid) for (const s of arange(at(225), at(550), 32)) lamp(M, s, -1, 1, 0.8);
      // what else lights the road: the lines of the gates, the gallery and the tunnel
      const glow = (s, u, v, e, c) => { const p = M.pt(s, u, v); lights.push({k: 'point', x: p[0], y: p[1], z: p[2], e, c}); };
      for (const [s, h] of gates) glow(s, 0, h - 0.8, 420, AMB); if (hall) for (const s of arange(G0 + 1.5, G1, 13)) { glow(s, -4, hg - 1.2, 420, AMB); glow(s, 5, hg - 2, 420, AMB); } if (tube) for (const s of arange(T0 + 3, T1, 8)) for (const e of [-1, 1]) glow(s, e * 5, 5.4, 330, COLD);
      // traffic: a glowing bar each
      for (const r of roads) for (const u of r === M ? [-6, -2, 2, 6] : r.hw > 6 ? [-4, 0, 4] : [-2, 2]) { let s = U(5, 60); while (s < r.len - 3) { if (on(r) && !(r === r3 && s > r3.join) && !(r === r5 && s < r5.join)) cars.push([r, s, u, mine()]); s += rnd() < 0.5 ? U(16, 45) : U(60, 190); } }
      if (grid) { more_(t); streaks(); return {cars, hero}; }
      // boards over and beside the road
      const board = (c, s, u, v, w, h, mat, g, side = false) => { const [, T_, S] = c.at(s), p = c.pt(s, u, v), a = side ? atan2(T_[1], T_[0]) : atan2(S[1], S[0]), nc = max(1, Math.round(w / g)); g = w / nc; h = max(1, Math.round(h / (1.15 * g))) * 1.15 * g; const sd = 20 + R.below(880), gt = R.choice([0.03, 0.04, 0.055]); if (!on(c)) return;
        signs.push({x: p[0], y: p[1], z: p[2], w, d: 0.12, h, mat, g, sd, go: 0.5 * (nc % 2), gt, ax: false, f: -1, nn: [sin(a), -cos(a), 0], k: 1, road: true}); const r = [[-w / 2 - 0.2, 0.07], [w / 2 + 0.2, 0.07], [w / 2 + 0.2, 0.37], [-w / 2 - 0.2, 0.37]].map(([x, y]) => [x * cos(a) - y * sin(a), x * sin(a) + y * cos(a)]), mb = new MB(); mb.prism(r, r, -0.2, h + 0.2, 0); put(mb, ['trim'], p[0], p[1], p[2], {plate: true}); };
      for (const [y, u, v, w, h, mat, g] of [[803.5, 0, 9.9, 13, 1.7, 'g_amber', 1.45], [214, -3.8, 7.6, 7.6, 2.6, 'g_cyan', 1.1], [214, 4.4, 7.6, 6.6, 2.6, 'g_amber', 1.3], [536, 0, 7.4, 13, 2.4, 'g_cyan', 1.2], [752, 13.5, 3, 8, 11, 'scr_1', 7.5], [120, 15.5, 2, 7.5, 13, 'g_red', 3.7], [262, -14.5, 3, 5, 14, 'g_amber', 5], [520, 14, 3, 9, 7, 'g_red', 2.2], [925, -14, 3, 5, 15, 'g_amber', 5], ...PYL]) board(M, at(y), u, v, w, h, mat, g);
      const c0 = line(330)[0]; for (const [r, x0, dv, w, h, mat, g] of [[r1, -34, -0.9, 30, 2.2, 'g_cyan', 1.9], [r1, 22, -0.9, 16, 2.2, 'g_pink', 1.9], [r2, -40, -0.9, 22, 2.2, 'g_magenta', 1.9], [r2, 34, 1.6, 14, 6, 'scr_1', 3], [r7, -8, 1.4, 24, 5, 'g_red', 4.2], [r7, 30, -0.9, 18, 2.2, 'g_cyan', 1.9]]) { let b = 0, m = 1e9; r.P.forEach((p, i) => { const d = abs(p[0] - (r === r7 ? 0 : c0) - x0); if (d < m) { m = d; b = i; } }); board(r, b * r.step, r.hw + 0.45, dv, w, h, mat, g, true); }

      // ---- the city: towers wherever no road passes, crowding the main road, covered in signs that face the traffic
      const pts = []; for (const r of roads) if (has(r)) r.P.forEach((p, i) => { if (i % 2 === 0) pts.push([p[0], p[1], r.hw]); }); const KN = ['glass', 'glass', 'glass', 'glass', 'deco', 'deco', 'deco', 'deco', 'slab', 'slab', 'slab', 'slab', 'slab', 'mega', 'mega', 'mega', 'mega', 'mega', 'mega', 'screens', 'screens', 'screens', 'screens', 'round', 'round', 'round', 'twin', 'twin', 'twin', 'low', 'low', 'twist', 'twist', 'curve', 'curve', 'curve', 'needle'], FAM = {glass: 'glass', deco: 'conc', slab: 'conc', mega: 'metal', needle: 'glass', screens: 'glass', twin: 'glass', round: 'glass', low: 'conc', twist: 'glass', curve: 'glass'};
      const done = [], big = [], cand = []; for (const x of arange(-440, 441, 29)) for (const y of arange(24, L - 20, 29)) { const a = x + U(-9, 9); cand.push([a, y + U(-9, 9)]); } R.shuffle(cand); const mx = y => line(y)[0], key = new Map(cand.map(p => [p, abs(p[0] - mx(p[1])) + U(0, 30)])); cand.sort((a, b) => key.get(a) - key.get(b)); let i = 0; const apart = 57 / sqrt(how.dense), clear = how.dense > 1 ? 25 : 27;
      const lit = (k, a) => how.signs === 1 ? k : max(a, Math.round(k * how.signs)), pickCol = () => { const c = R.choice(COLS); return hues[c]; };
      for (const [x, y] of cand) {
        if (!(y > 26 && y < L - 26) || done.some(([a, b]) => hypot(x - a, y - b) < apart) || pts.some(p => hypot(p[0] - x, p[1] - y) - p[2] < clear)) continue; done.push([x, y]);
        const kd = R.choice(KN), dm = abs(x - mx(y)); let H = rnd() < 0.25 ? U(70, 150) : rnd() < 0.6 ? U(150, 330) : U(330, 520); H = min(690, H * how.tall); const face = x < mx(y) ? 1 : -1, o = new T(i, x, y, kit.choice(FACS[FAM[kd]])), pr = K[kd](o, H, 44, 40, face); t.greeble(o);
        const rd = !o.shaft, kx = rd ? 0.22 : 1; if (o.shaft || H > 90) {
          const [w, d, h0] = o.shaft || [39, 37, H * 0.8], two = ['g_', 'g_', 'i_']; for (let q = lit(dm < 130 ? R.choice([6, 7, 8, 9]) : R.choice([1, 2, 3]), 0); q > 0; q--) {
            const k = rnd(), z = U(28, min(135, max(40, h0 - 40))), c = pickCol();
            if (k < 0.4) { const hh = U(16, 46); o.sign(face * (w / 2 + 2.6), kx * U(-0.45, 0.45) * d, 4.2, 0.4, z, hh, 'g_' + c, 4.2); }      // blades standing out over the road
            else if (k < 0.75) { const sw = U(8, min(24, w * 0.8)), cx = kx * U(-0.2, 0.2) * w, sh = U(6, 20), m = rnd() < 0.93 ? R.choice(['g_', 'g_', 'g_', 'i_']) + c : 'scr_3'; o.sign(cx, -(d / 2 + 0.9), sw, 0.35, z, sh, m, U(2.4, 5.5)); }
            else { const sw = U(8, min(22, d * 0.8)), cy = kx * U(-0.2, 0.2) * d, sh = U(8, 26); o.sign(face * (w / 2 + 0.9), cy, 0.35, sw, z, sh, 'g_' + c, U(2.6, 6)); } }
          if (dm < 210) {      // a crust of small signs where the drivers see it
            for (let q = lit(dm < 110 ? 30 + R.below(18) : 16 + R.below(12), 0); q > 0; q--) {
              const c = pickCol(), z = 38 + (min(190, h0 - 30) - 38) * rnd() ** 1.5, k = rnd();
              if (k < 0.35) { const cy = kx * U(-0.48, 0.48) * d, sh = U(7, 24); o.sign(face * (w / 2 + 1.7), cy, 2.6, 0.3, z, sh, R.choice(two) + c, 2.4); }
              else if (k < 0.75) { const sw = U(3.5, 14), cx = kx * U(-0.5, 0.5) * max(1, w - sw), sh = U(2.2, 11), m = rnd() < 0.92 ? R.choice(two) + c : 'scr_3'; o.sign(cx, -(d / 2 + 0.8), sw, 0.3, z, sh, m, U(1.3, 3.4)); }
              else { const sw = U(3.5, 11), cy = kx * U(-0.45, 0.45) * max(1, d - sw), sh = U(2.2, 8), m = R.choice(two) + c; o.sign(face * (w / 2 + 0.8), cy, 0.3, sw, z, sh, m, U(1.3, 2.8)); } }
            for (let r = rd ? 0 : R.choice([1, 1, 2, 3]); r > 0; r--) { const c = pickCol(), z = U(44, max(60, min(170, h0 - 30))); for (let q = 0, n = R.choice([1, 2, 3, 5]); q < n; q++) for (const [cx, cy, a, b] of [[0, -(d / 2 + 0.6), w + 1.2, 0.22], [face * (w / 2 + 0.6), 0, 0.22, d + 1.2]]) o.nb(c).box(cx, cy, z + q * 3.4, a, b, 0.22, 0); } }
          if (!rd && dm < 240 && rnd() < 0.8) { const c = pickCol(), z0 = U(20, 50), hh = U(0.45, 0.95) * max(30, h0 - z0); for (const sx of R.choice([[-1, 1], [face], [-1, 1]])) o.nb(c).box(sx * (w / 2 + 0.5), -(d / 2 + 0.5), z0, 0.35, 0.35, hh, 0); } }      // light tubes up the corners
        const keep = []; for (const g of o.signs) { const [cx, cy, a, d, z, h] = g; if (!keep.some(q => abs(cx - q[0]) < (a + q[2]) / 2 + 0.6 && abs(cy - q[1]) < (d + q[3]) / 2 + 2.2 && z < q[4] + q[5] + 0.6 && q[4] < z + h + 0.6)) keep.push(g); } o.signs = keep.slice(); if (H > 90) { const [w, d, h0] = o.shaft || [39, 37, H * 0.8]; big.push([x, y, w, d, h0]); }
        if (H > 90 && dm < 150) { const [w, d, h0] = o.shaft || [39, 37, H * 0.8]; for (let q = lit(R.choice([3, 4, 5, 6]), 0); q > 0; q--) { let a, h, z, cx, ok = false; for (let tr = 0; tr < 10 && !ok; tr++) { a = U(4, 10); h = a * U(0.8, 1.3); z = U(42, min(125, max(60, h0 - 20))); cx = (o.shaft ? 1 : 0.15) * U(-0.5, 0.5) * max(1, w - a); ok = keep.every(q => abs(cx - q[0]) > (a + q[2]) / 2 + 0.5 || q[1] > -d / 2 + 3 || z > q[4] + q[5] + 0.5 || q[4] > z + h + 0.5); } if (!ok) continue; keep.push([cx, -d / 2 - 1.4, a, 0.3, z, h]); const c0 = pickCol(), c1 = pickCol(); art([x + cx - a / 2, y - d / 2 - 1.5, z], a, h, [c0, c1], R, false); } }
        o.finish(pr); i++;
      }
      // three great round signs, each on the tower that the road points at
      const used = new Set(); for (const [y, cc] of [[130, ['red', 'amber']], [395, ['magenta', 'cyan']], [735, ['amber', 'red']]]) {
        const q0 = M.pt(at(y), 0, EYE), dr = sub(M.pt(at(y) + 60, 0, EYE), q0); let best = -1, bs = 1e9; big.forEach(([x, y_, , d, h0], n) => { const a = x - q0[0], b = y_ - d / 2 - q0[1], ds = hypot(a, b), an = abs(atan2(a, b) - atan2(dr[0], dr[1])); if (used.has(n) || !(ds > 60 && ds < 230) || an > 0.42 || h0 < 110) return; if (ds + 260 * an < bs) { bs = ds + 260 * an; best = n; } });
        if (best >= 0) { used.add(best); const [x, y_, , d] = big[best]; art([x - 13.5, y_ - d / 2 - 3.4, 84], 27, 27, cc.map(c => hues[c]), R, true); hero.push([Math.round(x), Math.round(y_)]); } }
      // pools of light under the mist
      for (let q = 0; q < 110; q++) { const e = U(1.6e3, 5e3), c = R.choice([[0.12, 0.7, 1], [0.1, 0.8, 0.95], [0.15, 0.6, 1], [0.12, 0.7, 1], [1, 0.45, 0.14], [0.75, 0.12, 0.8]]), x = U(-420, 420), y = U(0, L); lights.push({k: 'point', x, y, z: U(6, 14), e, c}); }
      floats(t, big); more_(t); for (const r of rods) r.who = 1 + r.id % 255; streaks(); return {cars, hero};
    }
    /* signs that float by the road, on nothing: up to FLOATS of them, more as they are asked for (Floating signs). Each has its own rank, so that any share of them is spread evenly along the
       road; they face the traffic, and keep clear of the road's own roof and tunnel, of the other roads and of the towers. They have dice of their own, so the city stays as it was */
    const FLOATS = 420, floaters = []; function floats(t, big) {
      const d = t.own(how.seed * 5 + 9), U = (a, b) => a + (b - a) * d(), of = l => l[floor(d() * l.length)], dice = {below: n => floor(d() * n)}, col = () => hues[of(COLS)], near = shown.filter(r => r !== M).flatMap(r => r.P.filter((p, i) => i % 2 === 0).map(p => [p[0], p[1], p[2], r.hw]));
      for (let i = 0; i < FLOATS; i++) { const rank = (i * 0.618034) % 1, kind = 8 + floor(rank * 56);
        for (let go = 0; go < 14; go++) {
          const s = 8 + (i + 0.15 + 0.7 * d()) / FLOATS * (M.len - 16), roofed = hall && s > G0 - 5 && s < G1 + 5 || tube && s > T0 - 5 && s < T1 + 5, over = d() < 0.16, sd = d() < 0.5 ? -1 : 1, k = d(); let w, h, g, bent = false;
          if (k < 0.38) { w = U(1.3, 3); h = w * U(3, 7); g = w; } else if (k < 0.68) { w = U(3.5, 11); g = U(1, 2.4); h = g * 1.15 * of([1, 1, 2]); } else if (k < 0.8) { w = h = U(2.4, 5.5); g = w / of([1, 2]); } else { w = U(3, 7.5); h = w * U(0.8, 1.25); bent = true; }
          const u = over ? U(-9, 9) : sd * (HW + (roofed ? 5 : 2.2) + w / 2 + 24 * d() ** 1.6), v = over ? U(roofed ? 14 : 11.5, 27) : -3 + U(0, 1) ** 1.3 * 25, [, T_] = M.at(s), p = M.pt(s, u, v), l = hypot(T_[0], T_[1]), yaw = bent ? 0 : U(-0.3, 0.3) - (over ? 0 : sd * 0.18), a0 = -T_[0] / l, a1 = -T_[1] / l, nn = bent ? [0, -1, 0] : [a0 * cos(yaw) - a1 * sin(yaw), a0 * sin(yaw) + a1 * cos(yaw), 0];
          if (near.some(q => hypot(q[0] - p[0], q[1] - p[1]) < q[3] + w / 2 + 1.5 && p[2] < q[2] + 6 && p[2] + h > q[2] - 4)) continue; if (big.some(([x, y, a, b, c]) => abs(p[0] - x) < a / 2 + w / 2 + 2 && abs(p[1] - y) < b / 2 + w / 2 + 2 && p[2] < c)) continue; if (floaters.some(q => hypot(q.x - p[0], q.y - p[1]) < (q.w + w) / 2 + 2 && p[2] < q.z + q.h + 1 && q.z < p[2] + h + 1)) continue;
          const c0 = col(), who = 1 + (i * 37 + 11) % 255; if (bent) { const from = rods.length; art([p[0] - w / 2, p[1], p[2]], w, h, [c0, col()], dice, false); for (const r of rods.splice(from)) if (r.c) rods.push({...r, float: kind, id: who - 1}); }
          floaters.push({x: p[0], y: p[1], z: p[2], w, d: 0.1, h, mat: 'g_' + c0, g, sd: 20 + floor(d() * 880), go: 0.5 * (max(1, Math.round(w / g)) % 2), gt: of([0.034, 0.045, 0.06]), ax: false, f: -1, nn, float: kind, who, bent, open: true, rim: d() < 0.6 ? U(0.15, 0.5) : 0}); break; } }
    }
    // more traffic than there was in Blender, for whoever asks for it (Density): in the gaps of every lane, each with a rank from 1 to 4. The cars above have theirs below 1
    function more_(t) { const d = t.own(how.seed * 11 + 5), lanes = new Map(); for (const c of cars) { const k = c[0].id * 100 + c[2]; if (!lanes.has(k)) lanes.set(k, []); lanes.get(k).push(c); }
      for (const l of lanes.values()) { const n = l.length, [r, , u] = l[0], lo = r === r5 ? r5.join : 2, hi = r === r3 ? r3.join : r.len - 3; for (let i = 0; i < n * 3; i++) for (let go = 0; go < 12; go++) { const s = lo + d() * (hi - lo); if (l.some(c => abs(c[1] - s) < 7)) continue; const c = [r, s, u, 1 + 3 * (i + d()) / (n * 3)]; l.push(c); cars.push(c); break; } } }
    const PYL = [[48, -13.5, 2, 4.2, 17, 'g_cyan', 4.2], [84, 14, 4, 4.2, 13, 'g_amber', 4.2], [150, -15, 2, 7, 9, 'g_red', 3.4], [186, 14, 2, 3.6, 18, 'g_cyan', 3.6], [300, 15, 1, 5, 8, 'g_pink', 2.5], [350, -14, 2, 4.2, 9, 'g_green', 4.2], [392, -15.5, 1, 7.5, 16, 'g_amber', 3.7], [470, -14, 2, 4.2, 18, 'g_pink', 4.2], [600, -21, -4, 5, 16, 'g_magenta', 5], [640, -24, -6, 9, 15, 'g_cyan', 4.5], [580, -19, 0, 4.4, 16, 'g_red', 4.4], [622, -18, 1, 8, 6, 'g_amber', 2.6], [664, -19, -1, 4.4, 15, 'g_green', 4.4], [718, 14, 2, 4.6, 19, 'g_pink', 4.6], [785, 15.5, 1, 7, 10, 'g_red', 3.5], [945, 14, 2, 4.2, 14, 'g_magenta', 4.2]];
    // the neon's colours can be thrown differently: each of the city's own colours becomes another one
    const hues = {pink: 'pink', magenta: 'magenta', cyan: 'cyan', amber: 'amber', red: 'red', violet: 'violet', green: 'green', ...{own: {}, cold: {pink: 'violet', magenta: 'magenta', amber: 'cyan', red: 'violet', green: 'cyan'}, warm: {cyan: 'amber', magenta: 'pink', green: 'red', violet: 'amber'}, pink: {amber: 'pink', cyan: 'magenta', green: 'violet', red: 'pink'}, green: {amber: 'green', pink: 'cyan', magenta: 'green', red: 'violet'}}[how.hue]};

    /* a sign bent from glass tubes: invented shapes, standing off a dark frame. o: lower left corner; it faces -y. Kept as rods [x0, z0, x1, z1] */
    let arts = 0; function art(o, w, h, [c0, c1], R, big) {
      const id = ++arts, r = big ? 0.16 : 0.07, rod = (a, b, c, k = 1, out = 0, half = r) => rods.push({id: id * 7, x0: o[0] + a[0] * w, z0: o[2] + a[1] * h, x1: o[0] + b[0] * w, z1: o[2] + b[1] * h, y: o[1] + out, c, r: half * k}), line_ = (p, c, k) => { for (let i = 1; i < p.length; i++) rod(p[i - 1], p[i], c, k); };
      const ring = (cx, cy, rad, c, n = 30, k = 1) => line_(linspace(0, 2 * PI, n).map(q => [cx + rad * cos(q) * min(1, h / w), cy + rad * sin(q) * min(1, w / h)]), c, k); for (const a of linspace(0.03, 0.97, big ? 5 : 3)) { rod([a, 0], [a, 1], null, 1, 0.55, big ? 0.14 : 0.06); rod([0, a], [1, a], null, 1, 0.55, big ? 0.14 : 0.06); }
      if (big) { for (let q = 0; q < 26; q++) { const y = -1 + (q + 0.5) / 13, hf = 0.5 * sqrt(1 - y * y); rod([0.5 - hf, 0.5 + y / 2], [0.5 + hf, 0.5 + y / 2], null, 1, 0.45, h / 52 * 1.02); }
        [0.49, 0.465, 0.36].forEach((q, i) => ring(0.5, 0.5, q, i < 2 ? c0 : c1, 60)); for (let q = 0; q < 24; q++) { const a = q * PI / 12, p = d => [0.5 + d * cos(a), 0.5 + d * sin(a)]; line_([p(0.385), p(0.44)], q % 3 ? c1 : c0); } for (let q = 0; q < 7; q++) { const y = 0.26 + q * 0.08, f = sqrt(max(0, 0.09 - (y - 0.5) ** 2)); line_([[0.5 - f, y], [0.5 + f * (q === 3 ? 0.2 : 1), y]], q % 2 ? c0 : c1, 1.3); } line_([[0.62, 0.38], [0.5, 0.62], [0.38, 0.38]], 'violet', 1.4); return; }
      const k = R.below(6); if (k === 0) { ring(0.5, 0.5, 0.48, c0, 26); ring(0.5, 0.5, 0.36, c1, 26); line_([[0.34, 0.4], [0.5, 0.66], [0.66, 0.4], [0.34, 0.4]], c0); } else if (k === 1) for (let q = 0; q < 4; q++) line_([[0.1, 0.12 + q * 0.2], [0.5, 0.3 + q * 0.2], [0.9, 0.12 + q * 0.2]], q % 2 ? c0 : c1);
      else if (k === 2) { line_([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], c0); line_([[0.07, 0.07], [0.93, 0.07], [0.93, 0.93], [0.07, 0.93], [0.07, 0.07]], c1); ring(0.5, 0.5, 0.3, c0); line_([[0.2, 0.5], [0.8, 0.5]], c1); } else if (k === 3) { line_(Array.from({length: 11}, (_, q) => [0.05 + q * 0.09, 0.5 + 0.4 * sin(q * 1.25)]), c0); line_([[0.02, 0.02], [0.98, 0.02]], c1); line_([[0.02, 0.98], [0.98, 0.98]], c1); }
      else if (k === 4) for (let q = 0; q < 3; q++) { const a = 0.04 + q * 0.33, b = 0.3 + q * 0.33, c = q % 2 ? c0 : c1; line_([[a, 0.1], [a, 0.9], [b, 0.9]], c); line_([[a, 0.5], [b, 0.5], [b, 0.1]], c); } else { line_([[0.05, 0.5], [0.65, 0.5]], c0); line_([[0.45, 0.85], [0.95, 0.5], [0.45, 0.15]], c0); line_([[0.25, 0.85], [0.75, 0.5], [0.25, 0.15]], c1); }
    }

    // ---------------------------------------------------------------- what stops the light: decks, the gallery's roof and wall, the tunnel's vault, columns
    let columns = null; const stand = () => columns = columns || shown.flatMap(r => { const l = []; for (let s = 22; s < r.len; s += 44) for (const d of [0, 6, -6, 12, -12, 17, -17]) { const p = r.pt(s + d, 0, -2.9); if (shown.some(q => { if (q === r) return false; let m = 1e9, k = 0; q.P.forEach((v, i) => { const e = hypot(v[0] - p[0], v[1] - p[1]); if (e < m) { m = e; k = i; } }); return m < q.hw + 3 && q.P[k][2] < p[2] + 2; })) continue; l.push({r, s: s + d, p}); break; } return l; });
    function solids(t) {
      const put = p => t.solid(p[0], p[1], p[2]); for (const r of shown) for (let s = 0; s <= r.len; s += 2) for (let u = -r.hw; u <= r.hw + 0.1; u += r.hw / 3) put(r.pt(s, u, -2.6));
      if (hall) for (let s = G0; s <= G1; s += 2) { for (let u = -HW - 2.6; u <= HW + 2; u += 2.5) put(M.pt(s, u, hg + 1.6)); for (let v = 0; v < hg; v += 2) put(M.pt(s, HW + 2.4, v)); } if (tube) for (let s = T0; s <= T1; s += 2) for (const [u, v] of arc(2.2)) put(M.pt(s, u, v)); for (const {p} of stand()) for (let z = 0; z < p[2] - 5; z += 3) t.solid(p[0], p[1], z);
    }

    // ---------------------------------------------------------------- the tiles of all that
    const C = {conc: [0.2, 0.195, 0.185], board: [0.27, 0.25, 0.225], panel: [0.13, 0.135, 0.14], steel: [0.022, 0.023, 0.026], rail: [0.07, 0.07, 0.076]};      // what it is made of; and what shines: colour, strength (as the camera sees it)
    const GLOW = {led: [CYN, 0.42], ledc: [CYN, 0.36], amb: [AMB, 0.5], ledw: [COLD, 0.6], tail: [RED, 0.7], lampc: [[0.55, 0.95, 1], 10.8], lampa: [[1, 0.5, 0.14], 9], dot: [[0.75, 0.92, 1], 6]};
    if (grid) { Object.assign(C, {conc: [0.05, 0.05, 0.05], board: [0.05, 0.05, 0.05], panel: [0.04, 0.04, 0.04], rail: [0.03, 0.03, 0.03]}); Object.assign(GLOW, {led: [WHITE, 1.6], ledc: [WHITE, 0.8], amb: [WHITE, 1.2], ledw: [WHITE, 1.4], dot: [WHITE, 3], lane: [WHITE, 0.16]}); }
    // the lines of light that the road mirrors: at station s from (u0, v0) to (u1, v1), how thick, what colour
    function streaks() { const b = (s, u0, v0, u1, v1, r, c) => beams.push({s, u0, v0, u1, v1, r, c}), A = AMB.map(v => v * 27), E = COLD.map(v => v * 16); for (const [s, h] of gates) { const w = HW + 1; b(s, -w, h, w, h, 0.05, A); for (const e of [-w, w]) b(s, e, 0.3, e, h - 1, 0.05, A); }
      if (hall) for (const s of arange(G0 + 1.5, G1, 13)) { b(s, -HW - 2.4, hg, HW + 0.5, hg, 0.06, A); b(s, HW + 0.48, 0.95, HW + 0.48, hg, 0.06, A); } if (tube) for (const s of arange(T0 + 7, T1 - 3, 8)) { const l = arc(-0.1).slice(3, -3); for (let i = 1; i < l.length; i++) b(s, ...l[i - 1], ...l[i], 0.035, E); } beams.sort((p, q) => p.s - q.s); }

    // light round the roads: at every eighth metre, above the deck, beside it and under it, what comes from each of the six sides
    const near_ = new Map(), SIX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    function around(t, r, k, where, side) { const key = r.id * 1e6 + k * 48 + where * 6 + side; let o = near_.get(key); if (!o) { const s = clamp(k * 8, 0.5, r.len - 0.5), p = where === 0 ? r.pt(s, -3, 2.2) : where === 1 ? r.pt(s, 3, 2.2) : where === 2 ? r.pt(s, -r.hw - 3, -1) : where === 3 ? r.pt(s, r.hw + 3, -1) : r.pt(s, 0, -6), n = SIX[side]; o = [0, 0, 0]; t.shone(p[0] - n[0], p[1] - n[1], p[2] - n[2], ...n, false, o); const all = (o[0] + o[1] + o[2]) / 235 || 1; o.push(t.who[0], min(250, t.who[1] / all), t.who[2], min(250, t.who[3] / all)); near_.set(key, o); } return o; }
    const E = [0, 0, 0, 0, 0, 0, 0];
    function light(t, r, s, u, v, n) { const where = v > -0.2 && abs(u) < r.hw + 0.5 ? (u < 0 ? 0 : 1) : v < -2.8 ? 4 : u < 0 ? 2 : 3, f = clamp(s, 0, r.len) / 8, i = floor(f), w = f - i, over = where < 2 ? 0.5 * max(0, 1 - abs(u) / 4) : 0; E[0] = E[1] = E[2] = 0; let top = 0; for (let q = 0; q < 3; q++) { const k = n[q] * n[q]; if (k < 0.01) continue; const sd = q * 2 + (n[q] < 0 ? 1 : 0), a = around(t, r, i, where, sd), b = around(t, r, i + 1, where, sd); for (let c = 0; c < 3; c++) E[c] += k * (a[c] * (1 - w) + b[c] * w) * (1 - over); if (over) { const a = around(t, r, i, 1 - where, sd), b = around(t, r, i + 1, 1 - where, sd); for (let c = 0; c < 3; c++) E[c] += k * (a[c] * (1 - w) + b[c] * w) * over; } if (k > top) { top = k; for (let c = 3; c < 7; c++) E[c] = (w < 0.5 ? a : b)[c]; } }
      // the strip of light at the foot of each wall shines on what is right beside it
      if (v > -0.35 && v < 5 && (r !== M || !(tube && s > T0 && s < T1 && false))) { const [, , S, N] = r.at(s), a = dot(n, S), b = dot(n, N); for (const e of [-1, 1]) { const du = e * (r.hw - 0.42) - u, dv = 0.34 - v, d = max(0.12, hypot(du, dv)), c = (du * a + dv * b) / d; if (c > 0) { const k = 0.07 * c / d * exp(-d * 0.12); for (let q = 0; q < 3; q++) E[q] += CYN[q] * k; } } } return E; }

    /* what shines into the haze (engine.js, neonOver), sixteen numbers each: from where, how thick; to where, how far it carries; its light, how it shines (0 all round, 1 to one side, 2 down
       in a cone); which way it faces, its number for the flicker. And the road's middle line, sideways and up, a metre apart, for what it mirrors */
    function more(t) {
      const out = [], kinds = []; let kind = 0; const put_ = (a, b, thick, c, I, how_ = 0, n = [0, 0, 1], who = 0) => kinds.push(kind) && out.push(a[0], a[2] - Z0 - 1.6 , -a[1], thick, b[0], b[2] - Z0 - 1.6, -b[1], clamp(sqrt(I) * 4, 5, 75), ...c.map(v => v * (I < 40 ? I : 40 * (I / 40) ** 0.65)), how_, n[0], n[2], -n[1], who);
      for (const s of [...t.signs, ...floaters]) { const q = t.MAT[s.mat]; if (!q || s.bent) continue; kind = s.float || (s.mat[0] === 'g' ? 0 : 4); const n = s.nn || (s.ax ? [s.f, 0, 0] : [0, s.f, 0]), l = s.ax ? s.d : s.w, u = [-n[1], n[0], 0], m = s.mat[0], I = l * s.h * (m === 's' ? 1.8 : m === 'i' ? 3.4 : 2.2), c = m === 's' ? s.cc.map(v => v * 0.8 + 0.1) : q.e || s.cc, up = s.h > l, half = up ? s.h / 2 : l / 2, thick = min(l, s.h) * 0.42, o = [s.x + n[0] * 0.3, s.y + n[1] * 0.3, s.z + s.h / 2], e = max(0, half - thick), w = up ? [0, 0, e] : [u[0] * e, u[1] * e, 0]; put_(sub(o, w), add(o, w), max(0.25, thick), c, I, 1, n, s.who); }
      // signs bent from tubes: one light for each colour of each
      const by = new Map(); for (const q of rods) if (q.c) { const k = (q.float ? 'f' + q.float + '/' : '') + q.id + q.c, b = by.get(k) || {x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, y: q.y, l: 0, c: q.c, who: q.who, r: q.r, kind: q.float || 0}; b.x0 = min(b.x0, q.x0, q.x1); b.x1 = max(b.x1, q.x0, q.x1); b.z0 = min(b.z0, q.z0, q.z1); b.z1 = max(b.z1, q.z0, q.z1); b.l += hypot(q.x1 - q.x0, q.z1 - q.z0); by.set(k, b); }
      kind = 0; for (const b of by.values()) { kind = b.kind; const w = b.x1 - b.x0, h = b.z1 - b.z0, th = min(w, h) * 0.45, e = (max(w, h) / 2 - th), o = [(b.x0 + b.x1) / 2, b.y - 0.3, (b.z0 + b.z1) / 2], v = h > w ? [0, 0, e] : [e, 0, 0]; put_(sub(o, v), add(o, v), max(0.3, th), PAL[b.c], b.l * b.r * 20, 1, [0, -1, 0], b.who); } kind = 0;
      for (const [s, h] of gates) { const w = HW + 1; put_(M.pt(s, -w, h), M.pt(s, w, h), 0.12, AMB, 30); for (const e of [-w, w]) put_(M.pt(s, e, 0.3), M.pt(s, e, h - 1), 0.12, AMB, 11); }
      if (hall) for (const s of arange(G0 + 1.5, G1, 13)) { put_(M.pt(s, -HW - 2.4, hg), M.pt(s, HW + 0.5, hg), 0.12, AMB, 34); put_(M.pt(s, HW + 0.45, 0.95), M.pt(s, HW + 0.45, hg), 0.12, AMB, 16); }
      if (tube) { for (const s of arange(T0 + 7, T1 - 3, 8)) { const l = arc(-0.1).slice(3, -3), n = l.length - 1; for (const [a, b] of [[0, 0.33], [0.33, 0.67], [0.67, 1]]) put_(M.pt(s, ...l[Math.round(a * n)]), M.pt(s, ...l[Math.round(b * n)]), 0.2, CYN, 5); } for (const s of [T0 - 1.6, T1 + 1.6]) { const l = arc(0.35), n = l.length - 1; for (let q = 0; q < 6; q++) put_(M.pt(s, ...l[Math.round(q / 6 * n)]), M.pt(s, ...l[Math.round((q + 1) / 6 * n)]), 0.15, COLD, 14); } }
      // the strips at the foot of the walls, eight metres at a time
      for (const r of shown) if (r !== M || !bare) { const st = r === M ? 8 : 16; for (let s = 0; s + st <= r.len + 0.1; s += st) for (const e of [-1, 1]) { const u = e * (r.hw - 0.45); put_(r.pt(s, u, 0.34), r.pt(min(r.len, s + st), u, 0.34), 0.1, CYN, st * (r === M ? 1.1 : 0.8)); } }
      for (const {c, s, sd, kind, pts} of heads) { const h = add(pts.at(-1), [0, 0, -0.2]), n = c.at(s)[3]; put_(h, h, 0.22, kind ? [1, 0.5, 0.16] : [0.55, 0.92, 1], kind ? 70 : 90, 2, [-n[0], -n[1], -n[2]]); }
      const N = 960, road = new Float32Array(N * 12); let s = 0; for (let y = 0; y < N; y++) { for (let i = 0; i < 6; i++) s += y - M.at(clamp(s, 0, M.len))[0][1]; const [P, , S, Q] = M.at(clamp(s, 0, M.len)); [P, S, Q].forEach((v, k) => road.set([v[0], k ? v[2] : v[2] - Z0 - 1.6, -v[1], 0], (k * N + y) * 4)); }
      // the traffic drives, so it is not among the tiles (engine.js, trafficOver): every road that has any as the main one above, a metre apart, and where each car sets out: road, how far along, how far aside, how fast (m/s), its own number
      const used = roads.filter(r => cars.some(c => c[0] === r)), wide = Math.ceil(Math.max(1, ...used.map(r => r.len))) + 2, ways = new Float32Array(wide * 3 * Math.max(1, used.length) * 4), dice = t.python(how.seed * 7 + 2), pace = new Map();
      used.forEach((r, i) => { for (let x = 0; x < wide; x++) { const [P, , S, Q] = r.at(x); [P, S, Q].forEach((v, k) => ways.set([v[0], k ? v[2] : v[2] - Z0 - 1.6, -v[1], 0], ((i * 3 + k) * wide + x) * 4)); } });
      const speed = (r, u) => { const k = r.id * 100 + u; if (!pace.has(k)) pace.set(k, r === M ? {'-6': 36, '-2': 28, 2: 22, 6: 12.5}[u] : dice.uniform(17, 31)); return pace.get(k); };      // (one speed a lane, so nobody runs into anybody; on the main road you overtake the right lane and the others leave you behind)
      return {glows: Float32Array.from(out), kinds: Uint8Array.from(kinds), towers: grid ? blocks(t) : outlines(t), grid: grid ? {bare} : null, road, half: bare ? 0 : HW, traffic: {ways, wide, roads: used.map(r => ({len: r.len, loop: r === M || r === r6 || r === r8 ? L : 0})), cars: Float32Array.from(cars.flatMap(([r, s, u, rank]) => [used.indexOf(r), s, u, speed(r, u), dice.uniform(0, 1), rank]))}};
    }

    /* what stands on the grid: dark terraces in steps, long walls, and here and there a tall pylon, all square to the grid and clear of every road. As outlines() gives them: the lines of
       light along their edges (and, with a rank, dashes along their walls), and their bodies. Their foot is at the height of the road; how far below it the grid lies is up to whoever draws it */
    function blocks(t) {
      const L_ = [], pos = [], idx = [], done = [], d = t.own(how.seed * 13 + 7), U = (a, b) => a + (b - a) * d(), n = (a, b) => a + floor(d() * (b - a + 1)), P = (x, y, z) => [x, z - 1.6, -y], CELL = 12, many = Math.round(170 * how.blocks), roads_ = shown.flatMap(r => r.P.filter((p, i) => i % 2 === 0).map(p => [p[0], p[1], r.hw, r === M ? 26 : 6]));
      const line3 = (a, b, k, id) => { const m = max(1, ceil(len(sub(b, a)) / 45)); for (let i = 0; i < m; i++) L_.push(...add(a, sub(b, a), i / m), k, ...add(a, sub(b, a), (i + 1) / m), id); }, away = (a, b) => abs(a - b - L * Math.round((a - b) / L));
      // one step: a box whose top may be narrower than its foot
      const box = (x, y, w, h, z0, z1, id, top = 1) => { const R = f => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a * w / 2 * f, y + b * h / 2 * f]), A = R(1), B = R(top), from = pos.length / 3; for (const q of A) pos.push(...P(q[0], q[1], z0)); for (const q of B) pos.push(...P(q[0], q[1], z1));
        for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; idx.push(from + i, from + j, from + 4 + j, from + i, from + 4 + j, from + 4 + i); line3(P(...A[i], z0), P(...B[i], z1), 0, id); line3(P(...B[i], z1), P(...B[j], z1), 0, id); if (z0 < 0.1) line3(P(...A[i], z0), P(...A[j], z0), 0, id);
          const l = hypot(A[j][0] - A[i][0], A[j][1] - A[i][1]), at = (f, z) => { const g = (z - z0) / (z1 - z0), a = [0, 1].map(k => mix(A[i][k], B[i][k], g)), b = [0, 1].map(k => mix(A[j][k], B[j][k], g)); return P(mix(a[0], b[0], f), mix(a[1], b[1], f), z); };      // dashes of light, row over row
          for (let z = z0 + 1.6; z < z1 - 0.9; z += z1 - z0 > 30 ? 5.5 : 1.7) for (let s = 1; s < l - 2; ) { const e = min(l - 1, s + U(0.8, 7)); if (d() < 0.62) line3(at(s / l, z), at(e / l, z), 0.02 + 0.98 * d(), id); s = e + U(0.7, 4); } }
        idx.push(from + 4, from + 5, from + 6, from + 4, from + 6, from + 7); };
      for (let i = 0, go = 0; i < many && go < many * 14; go++) {
        const k = d(), x = CELL * Math.round(U(-460, 460) / CELL), y = CELL * Math.round(U(0, L) / CELL), kind = d() < 0.16 * how.pylons ? 2 : k < 0.72 ? 0 : 1, w = CELL * (kind === 0 ? n(2, 8) : kind === 1 ? 1 : 2), h = CELL * (kind === 0 ? n(2, 8) : kind === 1 ? n(6, 20) : 2);
        if (roads_.some(q => abs(q[0] - x) < w / 2 + q[2] + q[3] && away(q[1], y) < h / 2 + q[2] + q[3])) continue; if (done.some(q => abs(q[0] - x) < (q[2] + w) / 2 + CELL && away(q[1], y) < (q[3] + h) / 2 + CELL)) continue; done.push([x, y, w, h]); i++; const id = (i * 0.618034) % 1, up = how.rise;
        if (kind === 0) { let z = 0, a = w, b = h; for (let q = n(2, 5); q > 0 && a > 5 && b > 5; q--) { const e = U(1.6, 5.2) * up; box(x, y, a, b, z, z + e, id); z += e; const inn = CELL * (d() < 0.5 ? 0.5 : 1); a -= inn * 2; b -= inn * 2; } } else if (kind === 1) { const e = U(3, 8) * up; box(x, y, w, h, 0, e, id); box(x, y, w * 0.5, h - 6, e, e + 1.6 * up, id); }
        else { const e = U(45, 170) * up; box(x, y, w * 2, h * 2, 0, 2.4 * up, id); box(x, y, w * 1.4, h * 1.4, 2.4 * up, 6 * up, id); box(x, y, w * 0.8, h * 0.8, 6 * up, e * 0.62, id, 0.72); box(x, y, w * 0.44, h * 0.44, e * 0.62, e, id, 0.6); } }
      return {lines: Float32Array.from(L_), pos: Float32Array.from(pos), idx: Uint32Array.from(idx)};
    }

    /* the towers as mere lines (Buildings, Outlines): the edges of their bodies, eight numbers a line: from where, which floor line it is (0: an edge, else its rank), to where, a number of
       the tower's own. pos, idx: the same bodies as closed boxes, which hide the lines behind them */
    function outlines(t) {
      const L_ = [], pos = [], idx = [], d = t.own(how.seed + 77), P = (x, y, z) => [x, z - Z0 - 1.6, -y], line3 = (a, b, k, n) => { const m = max(1, ceil(len(sub(b, a)) / 45)); for (let i = 0; i < m; i++) L_.push(...add(a, sub(b, a), i / m), k, ...add(a, sub(b, a), (i + 1) / m), n); };
      for (const p of t.parts) if (p.o && p.mi === 0 && min(p.w, p.d) > 4 && p.z1 - p.z0 > 6) {
        const N = p.p0.length, id = (p.g * 0.618034) % 1, z0 = p.z + p.z0, z1 = p.z + p.z1, at_ = (i, f) => [p.x + mix(p.p0[i % N][0], p.p1[i % N][0], f), p.y + mix(p.p0[i % N][1], p.p1[i % N][1], f), mix(z0, z1, f)], free = (x, y, z) => !t.within(p.g, p, x, y, z), from = pos.length / 3;
        for (const f of [0, 1]) for (let i = 0; i < N; i++) pos.push(...P(...at_(i, f))); for (let i = 0; i < N; i++) { const j = (i + 1) % N; idx.push(from + i, from + j, from + N + j, from + i, from + N + j, from + N + i); if (i > 1) for (const q of [0, N]) idx.push(from + q, from + q + i - 1, from + q + i); }
        const step = N >= 16 ? Math.round(N / 8) : 1; for (let i = 0; i < N; i += step) if (free(...at_(i, 0.5))) line3(P(...at_(i, 0)), P(...at_(i, 1)), 0, id);
        const ring = (f, k) => { for (let i = 0; i < N; i++) { const a = at_(i, f), b = at_(i + 1, f); if (free((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2] + (f < 0.5 ? 0.3 : -0.3))) line3(P(...a), P(...b), k, id); } }; if (z0 > 3) ring(0, 0); ring(1, 0); for (let z = 7.5; z < z1 - z0 - 3; z += 7.5) ring(z / (z1 - z0), 0.02 + 0.98 * d()); }
      return {lines: Float32Array.from(L_), pos: Float32Array.from(pos), idx: Uint32Array.from(idx)};
    }

    // one share of it all. Each stretch of road belongs to one share, so the light round it is worked out once
    function share(t, k, many) {
      const {tile, seen, vnoise, WALL, LAMP, OVER, TRIM} = t, own = (r, s) => (r.id * 5 + floor(clamp(s, 0, r.len - 0.01) / 32)) % many === k, off = p => abs(p[0] - line(p[1])[0]), small = t.fine < 0.9; let hold = null;
      const grime = p => (0.62 + 0.55 * vnoise(p[0] * 0.35, p[1] * 0.35, p[2] * 0.12)) * (0.8 + 0.4 * vnoise(p[0] * 1.7, p[1] * 1.7, p[2] * 0.5));
      // a flat piece with four corners (a b along, c d across), facing away from (or toward, way -1) the middle given; mat: a colour above or something that shines
      function quad(a, b, c, d, mid, mat, r, s, way = 1) {
        const e = [0, 1, 2].map(i => (b[i] + c[i] - a[i] - d[i]) / 2), f = [0, 1, 2].map(i => (d[i] + c[i] - a[i] - b[i]) / 2), l = len(e), h = len(f); if (l < 0.012 || h < 0.012) return; let n = unit(cross(e, f)); const o = [0, 1, 2].map(i => (a[i] + b[i] + c[i] + d[i]) / 4); if (dot(sub(o, mid), n) * way < 0) n = n.map(v => -v);
        const far = off(o), size = max(l, h), glow = GLOW[mat]; if (far > 70 && min(l, h) < 0.1 && size < 1.2 && !glow || far > (small ? 30 : 140) && size < 1.6 && !glow) return; if (!seen(o[0], o[1], o[2], ...n)) return; const u = e.map(v => v / l);
        if (glow) { const [col, st] = glow, q = lit_(mat, r, s); if (q) tile(...o, ...u, ...n, l * 0.505, h * 0.505, col[0] * st * q, col[1] * st * q, col[2] * st * q, LAMP, null); return; }
        const m = C[mat], [P, , S, N] = r.at(s), rel = sub(o, P), E_ = light(t, r, s, dot(rel, S), dot(rel, N), n), g = mat === 'steel' || mat === 'rail' ? 1 : grime(o), sheen = mat === 'steel' || mat === 'rail' ? 0.035 : 0.012; tile(...o, ...u, ...n, l * 0.505, h * 0.505, (m[0] * g + sheen) * E_[0], (m[1] * g + sheen) * E_[1], (m[2] * g + sheen) * E_[2], size < 2.5 ? TRIM : WALL, E_.slice(3));
      }
      const lit_ = (mat, r, s) => mat === 'led' ? 0.85 + 0.3 * vnoise(s * 0.2, r.id, 3) : 1;
      // a cross-section run along a road from s0 to s1; open: not closed, facing in (way -1) or out
      function sweep(mat, r, prof, s0, s1, o = {}) {
        const step = o.step || 3, n = max(1, floor((s1 - s0) / step)), m = prof.length, cu = prof.reduce((a, p) => a + p[0], 0) / m, cv = prof.reduce((a, p) => a + p[1], 0) / m, L_ = o.open ? m - 1 : m;
        for (let i = 0; i < n; i++) { const a = mix(s0, s1, i / n), b = mix(s0, s1, (i + 1) / n); if (!own(r, (a + b) / 2)) continue; if (o.on && !(((a + b) / 2 / 6.2) % 1 < 5 / 6.2)) continue; const A = r.at(a), B = r.at(b), P = (F, p) => [0, 1, 2].map(k => F[0][k] + F[2][k] * p[0] + F[3][k] * p[1]), mid = [0, 1, 2].map(k => (P(A, [cu, cv])[k] + P(B, [cu, cv])[k]) / 2);
          for (let q = 0; q < L_; q++) { const p0 = prof[q], p1 = prof[(q + 1) % m], cut = max(1, ceil(hypot(p1[0] - p0[0], p1[1] - p0[1]) / (o.wide || 4))); for (let c = 0; c < cut; c++) { const x = [mix(p0[0], p1[0], c / cut), mix(p0[1], p1[1], c / cut)], y = [mix(p0[0], p1[0], (c + 1) / cut), mix(p0[1], p1[1], (c + 1) / cut)]; quad(P(A, x), P(B, x), P(B, y), P(A, y), mid, mat, r, (a + b) / 2, o.way || 1); } } }
      }
      const SIDES = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]], solid8 = (V, mat, r, s) => { const mid = [0, 1, 2].map(k => V.reduce((a, p) => a + p[k], 0) / 8); for (const f of SIDES) quad(V[f[0]], V[f[1]], V[f[2]], V[f[3]], mid, mat, r, s); };
      // a box standing on a road at station s, from u0 to u1 across and v0 to v1 up, th long. lean slides its top along the road
      const box = (mat, r, s, u0, u1, v0, v1, th = 0.2, lean = 0) => { if (!own(r, s)) return; const V = []; for (const a of [-1, 1]) for (const u of [u0, u1]) for (const v of [v0, v1]) V.push(r.pt(s + a * th / 2 + (lean && v === v1 ? lean : 0), u, v)); solid8(V, mat, r, s); };
      const bar = (mat, r, s, a, b, rad) => { if (!own(r, s)) return; const d = unit(sub(b, a)); let x = cross(d, [0, 0, 1]); x = len(x) > 0.05 ? unit(x) : [1, 0, 0]; const y = cross(d, x), V = []; for (const p of [a, b]) for (const i of [-1, 1]) for (const j of [-1, 1]) V.push(add(add(p, x, i * rad), y, j * rad)); solid8(V, mat, r, s); };

      // ---- the asphalt: stone chips, polished wheel tracks, tar repairs, water in the low places, and what the wet mirrors
      const ro = [0, 0, 0], sum = [0, 0, 0], tint = [0, 0, 0, 0], noise = (x, y, z) => vnoise(x, y, z) * 0.6 + vnoise(x * 2.1 + 7, y * 2.1, z) * 0.28 + vnoise(x * 4.3, y * 4.3 + 3, z) * 0.12;
      const water = p => { const v = clamp((noise(p[0] * 0.11, p[1] * 0.11, 1) + 0.25 * vnoise(p[0] * 0.9, p[1] * 0.2, 5) - 0.125 + 0.03) * 4.2 - 1.75, 0, 1); return v * v * (3 - 2 * v); };
      // (the mirror is a little rough: a few looks spread evenly round it, the same everywhere, so what it shows has soft edges and no grain)
      const LOOKS = [2, 4, 18].reduce((o, n) => (o[n] = Array.from({length: n}, (_, i) => { const q = Math.sqrt((i + 0.5) / n), a = i * 2.399963; return [q * cos(a), q * sin(a)]; }), o), {});
      const NONE = [0, 0, 0]; let bi = 0; function mirror(r, s, u, p, wet, rays) {
        const [, , , N] = r.at(s), back = r.at(s - 12), eye = s >= 12 || r !== M ? add(add(back[0], back[2], r === M ? 0 : u * 0.5), back[3], EYE) : (() => { const b = r.at(r.len + s - 12); return add(add([b[0][0], b[0][1] - L, b[0][2]], b[2], 0), b[3], EYE); })(), rough = mix(0.085, 0.045, wet); sum[0] = sum[1] = sum[2] = 0; tint[0] = tint[1] = 0; const d0 = unit(sub(p, eye));
        for (let q = 0; q < rays; q++) {
          const l = LOOKS[rays][q], n = unit([N[0] + l[0] * rough, N[1] + l[1] * rough * 1.3, N[2]]), k = dot(d0, n), d = add(d0, n, -2 * k); if (d[2] < 0.01) d[2] = 0.01; t.ray(p[0] + N[0] * 0.3, p[1] + N[1] * 0.3, p[2] + N[2] * 0.3, ...unit(d), ro, true); const h = t.hit(), f = 0.03 + 0.97 * (1 - min(1, abs(k))) ** 5; if (h) { tint[0] = h.who; tint[1] += 240 / rays; }
          for (let c = 0; c < 3; c++) sum[c] += ro[c] * f / rays; }
        // the lines of light over the road ahead: where the mirrored line of sight passes them
        if (r === M) { const [P0, T_, S_, N_] = r.at(s), k = dot(d0, N), d = add(d0, N, -2 * k), dt = dot(d, T_), du = dot(d, S_) / dt, dv = dot(d, N_) / dt, f = 0.03 + 0.97 * (1 - min(1, abs(k))) ** 5, spread = mix(0.05, 0.014, wet); while (bi > 0 && beams[bi - 1].s > s) bi--; while (bi < beams.length && beams[bi].s <= s) bi++;
          for (let q = bi; q < beams.length && beams[q].s < s + 46; q++) { const b = beams[q], ds = b.s - s, A = sub(r.pt(b.s, 0, 0), P0), hu = u + du * ds - dot(A, S_), hv = dv * ds - dot(A, N_), ex = b.u1 - b.u0, ey = b.v1 - b.v0, l2 = ex * ex + ey * ey, m = clamp(((hu - b.u0) * ex + (hv - b.v0) * ey) / l2, 0, 1), x = hypot(hu - b.u0 - ex * m, hv - b.v0 - ey * m), w = b.r + spread * ds, g = exp(-x * x / (w * w)) * b.r / w; if (g > 0.002) for (let c = 0; c < 3; c++) sum[c] += b.c[c] * g * f * 0.14; } }
        return sum;
      }
      function asphalt(r, s0, s1, du, ds, rays, dv = 0) {
        const w = r.hw, nu = Math.round(2 * w / du), ns = max(1, Math.round((s1 - s0) / ds)); for (let i = 0; i < ns; i++) { const s = mix(s0, s1, (i + 0.5) / ns); if (!own(r, s)) continue; const [P, T_, S, N] = r.at(s), vis = [-0.7, 0, 0.7].map(q => { const p = r.pt(s, q * w, 0.05); return seen(p[0], p[1], p[2], ...N); }); for (let j = 0; j < nu; j++) {
          const u = mix(-w, w, (j + 0.5) / nu); if (!vis[floor(j / nu * 3)]) continue; const p = [0, 1, 2].map(k => P[k] + S[k] * u + N[k] * dv), E_ = light(t, r, s, u, 0.01, N), wet = water(p), track = 0.5 - 0.5 * cos(PI * u), id = floor(s / 31), h1 = vnoise(id + 0.01, 3.5, 7.5), ps = s / 31 - id, patch = h1 > 0.42 && ps > 0.3 && ps < 0.45 + h1 * 0.4 && abs(u - (floor(h1 * 7) % 4 * 4 - 6)) < 1.75 ? 1 : 0;
          let g = 2.3 * (r === M ? 0.021 : 0.012 + 0.02 * vnoise(p[0] * 2.7, p[1] * 2.7, 1)) * (0.6 + 0.7 * noise(p[0] * 0.35, p[1] * 0.35, 2)) * (1 - 0.55 * patch) * (1 - (r === M ? 0 : 0.65) * wet); if (abs(((u + 0.55) / 4 - floor((u + 0.55) / 4) - 0.5) * 4) < du * 0.5) g *= 0.75; const m = r === M ? NONE : mirror(r, s, u, p, wet, rays), k = mix(0.09, 0.3, wet) * (0.92 + 0.16 * vnoise(p[0] * 3.1, p[1] * 0.9, 4)) * (1 + 0.15 * track + 0.2 * patch);
          tile(...p, ...T_, ...N, (s1 - s0) / ns * 0.6, w / nu * 1.2, g * E_[0] + m[0] * k, g * 1.03 * E_[1] + m[1] * k, g * 1.08 * E_[2] + m[2] * k, WALL, r !== M && tint[1] > 60 ? [tint[0], min(250, tint[1]), 0, 0] : E_.slice(3)); } }
      }
      // painted lines, their edges chipped, and joints in the deck
      const mark = (r, s, l, u, half, v = 0.012) => { if (!own(r, s)) return; const p = r.pt(s, u, v), [, T_, , N] = r.at(s); if (!seen(p[0], p[1], p[2] + 0.1, ...N)) return; const E_ = light(t, r, s, u, 0.01, N), a = 0.24 * (0.55 + 0.75 * vnoise(s * 1.3, u * 3, 5)); tile(...p, ...T_, ...N, l / 2 * 1.01, half * (0.85 + 0.3 * vnoise(s * 2.3, u, 9)), a * E_[0], a * E_[1], a * E_[2], OVER, E_.slice(3)); };
      function paint(r, lo, hi) { const w = r.hw, d = abs(w - HW) < 0.1 || small ? 0.6 : 1.2; for (const s of arange(lo + d / 2, hi, d)) { const q = s % 12; if (q < 3.6) for (let u = -8; u <= 8; u += 4) if (abs(u) < w - 2.2) mark(r, s, d, u, 0.075); } for (const s of arange(lo + 1, hi, 2)) for (const e of [-1, 1]) mark(r, s, 2, e * (w - 1.25), 0.075); }

      // ---- what a road is built of
      const girder = w => [[-w, -0.3], [w, -0.3], [w, -0.75], [w - 2.6, -1.15], [w * 0.42, -2.9], [-w * 0.42, -2.9], [-w + 2.6, -1.15], [-w, -0.75]];
      function road(r, lo, hi, gapR, gapL) {
        if (r === M && bare) { for (const s of arange(lo + 1, hi, 12)) box('conc', r, s, -1, 1, -4, -3, 1); return; }      // (no road: a few stones under the floor, unseen, since a scene has to have some tiles)
        if (grid) return ribbon(r, lo, hi, gapR, gapL); const w = r.hw, main = r === M; asphalt(r, lo, hi, main ? small ? 0.4 : 0.13 : 1.6, main ? small ? 0.8 : 0.3 : 2.4, main ? small ? 4 : 18 : 2); if (main) asphalt(r, lo, hi, 0.5, 1, 4, -0.07);      // (the same once more, coarser, just under it: what shows in the joints between two pieces)
        if (main || !small) paint(r, lo, hi); sweep('conc', r, girder(w), lo, hi);
        for (const [e, gap] of [[1, gapR], [-1, gapL]]) for (const [a, b] of gap ? [[lo, gap[0]], [gap[1], hi]] : [[lo, hi]]) if (b - a >= 6) { const x = e * w; sweep('conc', r, [[x - e * 0.42, -0.35], [x - e * 0.24, 0.95], [x + e * 0.12, 0.95], [x + e * 0.12, -0.9]], a, b, {step: main ? 1.6 : 4, wide: main ? 0.7 : 2}); sweep('led', r, [[x - e * 0.46, 0.3], [x - e * 0.42, 0.38], [x - e * 0.38, 0.38], [x - e * 0.42, 0.3]], a, b, {on: true, step: 1.0333}); sweep('rail', r, [[x - 0.06, 1.3], [x + 0.06, 1.3], [x + 0.06, 1.42], [x - 0.06, 1.42]], a, b); for (const s of arange(a + 1, b, 3)) box('rail', r, s, x - 0.05, x + 0.05, 0.9, 1.34, 0.12); }
      }
      // over the grid: a black slab, a low kerb with a line of light along its top, another along the slab's side, and lanes that shine
      function ribbon(r, lo, hi, gapR, gapL) {
        const w = r.hw, main = r === M; asphalt(r, lo, hi, main ? small ? 0.6 : 0.3 : 1.6, main ? 1 : 2.4, 2); if (main) asphalt(r, lo, hi, 0.7, 2, 2, -0.07); sweep('conc', r, girder(w), lo, hi, {step: 6});
        for (const s of arange(lo + 1.5, hi, 12)) for (let u = -8; u <= 8; u += 4) if (abs(u) < w - 2.2) box('lane', r, s, u - 0.06, u + 0.06, 0.012, 0.022, 3);
        for (const [e, gap] of [[1, gapR], [-1, gapL]]) for (const [a, b] of gap ? [[lo, gap[0]], [gap[1], hi]] : [[lo, hi]]) if (b - a >= 6) { const x = e * w, o = {step: main ? 1.5 : 4}; sweep('conc', r, [[x - e * 0.4, -0.35], [x - e * 0.34, 0.2], [x + e * 0.12, 0.2], [x + e * 0.12, -0.9]], a, b, o); sweep('led', r, [[x - e * 0.22, 0.2], [x - e * 0.22, 0.25], [x - e * 0.06, 0.25], [x - e * 0.06, 0.2]], a, b, o); sweep('led', r, [[x + e * 0.13, -0.6], [x + e * 0.13, -0.48], [x + e * 0.17, -0.48], [x + e * 0.17, -0.6]], a, b, o); } }
      const joints = (r, lo, hi) => { if (grid) return; for (const s of arange(lo + 11, hi, 36)) for (const d of [-0.05, 0.05]) box('rail', r, s + d, -r.hw + 0.45, r.hw - 0.45, -0.03, 0.02, 0.035); if (r === M) for (const s of arange(lo + 7, hi, 12)) for (const e of [-1, 1]) for (let q = 0; q < 6; q++) box('steel', r, s + q * 0.09, e * (r.hw - 0.72) - 0.17, e * (r.hw - 0.72) + 0.17, -0.03, 0.02, 0.05); };
      // what a real flyover carries: ribs under the wings, pipes along the box, small lamps on the edge, light lines underneath
      function dress(r, lo, hi, dots, under) {
        if (grid) return; const w = r.hw; for (const e of [-1, 1]) { const a = min(e * w * 0.43, e * (w - 0.25)), b = max(e * w * 0.43, e * (w - 0.25)), x = e * (w * 0.42 + 0.32); for (const s of arange(lo + 1.5, hi, 4)) box('conc', r, s, a, b, -1.7, -0.7, 0.28); for (const [dx, v, q] of [[0, -2.35, 0.13], [0.34, -2.2, 0.08], [0.55, -2.25, 0.05]]) sweep('steel', r, [[x + e * dx - q, v - q], [x + e * dx + q, v - q], [x + e * dx + q, v + q], [x + e * dx - q, v + q]], lo, hi); if (dots) for (const s of arange(lo + 2, hi, 5)) box('dot', r, s, e * (w + 0.13) - 0.05, e * (w + 0.13) + 0.05, -0.42, -0.3, 0.3); }
        if (under) for (const s of arange(lo + 5, hi, 11)) box('amb', r, s, -w * 0.3, w * 0.3, -2.98, -2.91, 0.12);
      }
      const G3 = [at(418), at(497)], G5 = [at(703), at(770)];
      road(M, 0, M.len, crossing ? G3 : null, crossing ? G5 : null); dress(M, 0, M.len, false, false); joints(M, 0, M.len);
      for (const r of [r1, r2, r4, r7, r6, r8]) if (has(r)) { road(r, 0, r.len); dress(r, 0, r.len, true, r !== r6 && r !== r8); if (r !== r6 && r !== r8) joints(r, 0, r.len); } if (crossing) { road(r3, 0, r3.len, null, [r3.join - 4, r3.len + 1]); road(r5, 0, r5.len, [-1, r5.join + 4], null); dress(r3, 0, r3.join - 6, true, true); dress(r5, r5.join + 6, r5.len, true, true); }
      // columns down into the mist
      for (const {r, s, p} of stand()) if (own(r, s) && !(r === M && bare)) {
        const [, T_] = r.at(s), a = atan2(T_[1], T_[0]), wd = min(2.6, r.hw * 0.36), V = (z0, z1, x0, x1, g = 1.3) => { const l = []; for (const [z, q] of [[z0, x0], [z1, x1]]) for (const i of [-1, 1]) for (const j of [-1, 1]) l.push([p[0] + cos(a) * i * g - sin(a) * j * q, p[1] + sin(a) * i * g + cos(a) * j * q, z]); return l; };
        for (let z = -1; z < p[2] - 5.6; z += 5) solid8(V(z, min(z + 5, p[2] - 5.5), wd, wd), 'conc', r, s); solid8(V(p[2] - 5.5, p[2] + 0.3, wd, r.hw * 0.62), 'conc', r, s); for (const z of arange(6, p[2] - 6.5, 5)) solid8(V(z, z + 0.18, wd + 0.04, wd + 0.04, 1.34), 'steel', r, s); box('conc', r, s, -r.hw * 0.66, r.hw * 0.66, -3.55, -3.12, 3.1); for (const u of [-r.hw * 0.34, r.hw * 0.34]) box('steel', r, s, u - 0.4, u + 0.4, -3.14, -2.88, 0.8); }
      // gates: a portal over the road, a light line set back in a slot in short lengths, cables and boxes on top
      for (const [s, h] of gates) if (own(M, s)) {
        hold = M; const w = HW + 1, X_ = (s_, ...a) => box('steel', M, s_, ...a), n = floor(2 * w / 1.9), st = 2 * w / n, r = t.python(floor(s * 7)); for (const [a, b, c, d] of [[-w - 0.75, -w, -1.6, h + 0.75], [w, w + 0.75, -1.6, h + 0.75], [-w, w, h, h + 0.75]]) X_(s, a, b, c, d, 0.95);
        for (const e of [-1, 1]) { const q = s + e * 0.475; for (const [a, b, c, d] of [[-w - 0.8, w + 0.8, h + 0.66, h + 0.8], [-w - 0.03, w + 0.03, h - 0.07, h + 0.07], [-w - 0.07, -w + 0.07, 0.1, h], [w - 0.07, w + 0.07, 0.1, h], [-w - 0.83, -w - 0.68, -1.6, h + 0.8], [w + 0.68, w + 0.83, -1.6, h + 0.8]]) X_(q, a, b, c, d, 0.09); for (const u of arange(-w + 1.1, w - 0.3, 2.2)) X_(q, u - 0.035, u + 0.035, h + 0.07, h + 0.66, 0.07); for (const u of [-w + 0.55, -w + 0.25, w - 0.55, w - 0.25]) for (const z of [0.17, 0.36, 0.55]) box('rail', M, q + e * 0.02, u - 0.035, u + 0.035, h + z, h + z + 0.07, 0.05); for (const sd of [-1, 1]) for (const v of arange(1.2, h - 0.5, 1.8)) X_(q, sd > 0 ? w + 0.05 : -w - 0.7, sd > 0 ? w + 0.7 : -w - 0.05, v, v + 0.07, 0.07); }
        for (let i = 0; i < n; i++) if (r.random() > 0.05) box('amb', M, s, -w + i * st + 0.06, -w + (i + 1) * st - 0.06, h - 0.1, h + 0.02, 0.09); for (const sd of [-1, 1]) for (const v of arange(0.3, h - 1.5, 1.95)) box('amb', M, s, sd > 0 ? w - 0.02 : -w, sd > 0 ? w : -w + 0.02, v, v + 1.85, 0.09); for (const [dz, q] of [[0.14, 0.05], [0.27, 0.035]]) box('rail', M, s + 0.2 - dz, -w, w, h + 0.75 + dz - q, h + 0.75 + dz + q, 2 * q);
        for (const u of [r.uniform(-6, -2), r.uniform(1, 6)]) { X_(s, u, u + r.uniform(0.6, 1.2), h + 0.8, h + 1.3, 0.6); box('rail', M, s - 0.5, u + 0.2, u + 0.45, h - 0.42, h - 0.14, 0.5); box('tail', M, s - 0.76, u + 0.3, u + 0.35, h - 0.3, h - 0.25, 0.02); } }
      // the gallery: a roof on leaning columns, open to the city on the left, a wall on the right, amber lines wrapping wall and ceiling
      if (hall) {
        const w = HW; sweep('board', M, [[-w - 2.6, hg], [w + 2, hg], [w + 2, hg + 1.3], [-w - 2.6, hg + 1.3]], G0, G1, {wide: 1.5, step: 1.6}); sweep('board', M, [[w + 0.5, -1.2], [w + 2, -1.2], [w + 2, hg + 0.02], [w + 0.5, hg + 0.02]], G0, G1, {wide: 1.5, step: 1.6}); for (const s of arange(G0 + 5, G1 - 5, 19.5)) box('board', M, s, -w - 2.2, -w - 0.6, -2.4, hg + 0.05, 2.3, 3.2);
        for (const s of arange(G0 + 1.5, G1, 13)) { for (let q = 0; q < 6; q++) box('amb', M, s, mix(-w - 2.4, w + 0.5, q / 6), mix(-w - 2.4, w + 0.5, (q + 1) / 6), hg - 0.06, hg + 0.02, 0.11); box('amb', M, s, w + 0.43, w + 0.52, 0.95, hg, 0.11); } for (const [u, v, a, b] of [[5.6, hg - 0.55, 0.45, 0.22], [6.5, hg - 0.4, 0.12, 0.12], [6.9, hg - 0.4, 0.08, 0.08], [-6.6, hg - 0.45, 0.3, 0.1], [-2.2, hg - 0.3, 0.05, 0.05]]) sweep('steel', M, [[u - a, v - b], [u + a, v - b], [u + a, v + b], [u - a, v + b]], G0, G1);
        for (const s of arange(G0 + 3, G1, 3.2)) { box('rail', M, s, 5, 7.2, hg - 0.85, hg - 0.78, 0.06); for (const u of [5.02, 7.15]) box('rail', M, s, u, u + 0.03, hg - 0.85, hg, 0.03); } for (const s of arange(G0 + 4.75, G1, 6.5)) box('board', M, s, -w - 2.4, w + 0.5, hg - 0.42, hg + 0.05, 0.55); for (const v of [2.6, 5.2, 7]) sweep('steel', M, [[w + 0.38, v], [w + 0.52, v], [w + 0.52, v + 0.05], [w + 0.38, v + 0.05]], G0, G1); for (const s of arange(G0 + 11, G1, 26)) { box('steel', M, s, w + 0.2, w + 0.52, 1.4, 2.7, 1.1); box('dot', M, s, w + 0.14, w + 0.2, 2.9, 3, 0.5); }
      }
      // the tunnel: a round vault in dark panels, two cold lines along it, ribs of light and a row of small lamps; at each end a deep ring
      if (tube) {
        sweep('panel', M, arc(0), T0, T1, {open: true, way: -1, step: 1.5}); sweep('conc', M, arc(1.1), T0, T1, {open: true}); for (const [s, f] of [[T0, -1], [T1, 1]]) { const a = arc(-0.05), b = arc(1.6), c = arc(0.35); for (let q = 0; q + 1 < a.length; q++) { if (own(M, s)) { const V = []; for (const e of [0, f * 1.6]) for (const p of [a[q], a[q + 1], b[q], b[q + 1]]) V.push(M.pt(s + e, ...p)); solid8(V, 'conc', M, s); } bar('ledw', M, s, M.pt(s + f * 1.66, ...c[q]), M.pt(s + f * 1.66, ...c[q + 1]), 0.07); } }
        const rib = arc(-0.1).slice(3, -3); for (const s of arange(T0 + 7, T1 - 3, 8)) for (let q = 1; q < rib.length; q++) bar('ledc', M, s, M.pt(s, ...rib[q - 1]), M.pt(s, ...rib[q]), 0.035); const seam = arc(-0.03); for (const s of arange(T0 + 3, T1, 6)) if (own(M, s)) for (let q = 1; q < seam.length; q++) quad(M.pt(s - 0.05, ...seam[q - 1]), M.pt(s + 0.05, ...seam[q - 1]), M.pt(s + 0.05, ...seam[q]), M.pt(s - 0.05, ...seam[q]), M.pt(s, 0, 3), 'steel', M, s, -1);
        for (const f of [0.2, 0.8]) { const x = -(ri - 0.08) * cos(PI * f), z = (hv - 0.08) * sin(PI * f); sweep('ledw', M, [[x - 0.09, z - 0.05], [x + 0.09, z - 0.05], [x + 0.09, z + 0.06], [x - 0.09, z + 0.06]], T0 + 1, T1 - 1); } for (const s of arange(T0 + 3, T1, 6)) box('dot', M, s, -0.12, 0.12, hv - 0.1, hv - 0.02, 0.24);
      }
      // the frames the boards hang on
      if (!grid) for (const y of [214, 536]) { const s = at(y) + 0.6; for (const [a, b, c, d] of [[-HW - 1.2, -HW - 0.7, -1, 10.6], [HW + 0.7, HW + 1.2, -1, 10.6], [-HW - 1, HW + 1, 7.7, 8], [-HW - 1, HW + 1, 10.1, 10.4]]) box('steel', M, s, a, b, c, d, 0.35); } t.as(4); if (!grid) for (const [y, u] of [[752, 13.5], [120, 15.5], [262, -14.5], [520, 14], [925, -14], ...PYL]) { const s = at(y) + 0.55, e = HW * sign(u); for (const d of [-1.6, 1.6]) for (let v = -14; v < 14; v += 5.6) box('steel', M, s, u + d - 0.15, u + d + 0.15, v, v + 5.6, 0.3); box('steel', M, s, min(u, e), max(u, e), -1.6, -1.1, 0.4); } t.as(0);      // (what holds a board goes with it)
      // lamps on their curved posts
      for (const {c, s, sd, kind, pts} of heads) if (own(c, s)) { for (let q = 1; q < pts.length; q++) bar('rail', c, s, pts[q - 1], pts[q], 0.07); const h = add(pts.at(-1), [0, 0, -0.08]); bar(kind ? 'lampa' : 'lampc', c, s, h, add(h, c.at(s)[2], -sd * 0.7), 0.09); }
      // signs bent from tubes. Each length of glass is one flat piece that faces the road
      rods.forEach((q, i) => { if (i % many !== k) return; t.as(q.float || 0); const dx = q.x1 - q.x0, dz = q.z1 - q.z0, l = hypot(dx, dz), n = max(1, ceil(l / 5)); if (l < 0.02) return; for (let j = 0; j < n; j++) { const f = (j + 0.5) / n, x = mix(q.x0, q.x1, f), z = mix(q.z0, q.z1, f); if (!q.float && !seen(x, q.y - 0.2, z, 0, -1, 0)) continue; if (q.float) tile(x, q.y + 0.02, z, dx / l, 0, dz / l, 0, 1, 0, l / n / 2 + q.r * 0.6, q.r, ...PAL[q.c].map(v => v * 3.3), LAMP, [q.who, 255, 0, 0]); const c = q.c ? PAL[q.c].map(v => v * 3.3) : [0.012, 0.013, 0.015]; tile(x, q.y, z, dx / l, 0, dz / l, 0, -1, 0, l / n / 2 + (q.c ? q.r * 0.6 : 0), q.r, ...c, q.c ? LAMP : TRIM, q.c ? [q.who, 255, 0, 0] : null); } });
      // the floating signs, lit on both sides
      floaters.forEach((s, i) => { if (i % many !== k || s.bent) return; t.as(s.float); t.lettered(s); t.lettered({...s, nn: s.nn.map(v => -v)}); }); t.as(0);
    }
    const way = y => line(y)[0], high = y => line(y)[2];
    return {len: L, alt: 49, base: Z0 + 1.6, kit: how.seed === 31 ? 22 : how.seed + 11, pal: PAL, shine: 8, plan, solids, share, way, high, eyes: [-14, -35, -70, -120, 12, -190, 45, -280, 100, -3], glass: 0.8, lift: 3.2, mist: 1.3, veil: [0.03, 0.036, 0.05],
      paint(m) { for (const c in PAL) { m['n_' + c].s = 2.6; m['g_' + c].s = 2.04; m['i_' + c] = {e: PAL[c], s: 2.4}; } },
      suns: grid ? [[0, 0, 1, 0.12, 0.3, 0.3, 0.3, 60]] : [[-0.5, -0.5, 0.8, 0.2, 0.06, 0.5, 0.8, 55], [0.6, 0.6, 0.6, 0.15, 0.07, 0.42, 0.9, 50]], sky: grid ? [0.012, 0.012, 0.012] : [0.004, 0.015, 0.024], jsky: [0.036, 0.048, 0.066], ground: grid ? [0.012, 0.012, 0.012] : [0.004, 0.008, 0.01], fog: [0.0024, 0.014, 26], dye: grid ? WHITE : [0.8, 0.88, 1],
      path: () => { const l = []; for (let i = 0; i <= 240; i++) { const y = i * 4, p = line(y); l.push([p[0], p[2] - Z0, -y]); } return l; }, cars, rods, hero, roads, gates, heads, beams, more};
  }
  // how it is built when nothing is said: as in Blender
  const HOW = {seed: 31, hills: 1, bends: 1, tall: 1, dense: 1, signs: 1, roads: 'all', hall: 'on', tunnel: 'on', gates: 1, hue: 'own'};
  async function makeHighway(progress = () => {}, how = {}) {
    how = {...HOW, ...how}; return SplatTide.raiseCity(progress, `${22}, false, (${highwayPlan})(${JSON.stringify(how)})`, 50 * 48 * 36, highwayStore, {streets: 'Laying out the road…', fog: 'Lighting the fog…', towers: 'Building the road and the towers…'});
  }
  // the same road over an endless grid (grid.js draws that, and the sky)
  const GRID = {...HOW, place: 'grid', road: 'on', hills: 0.35, bends: 0.55, roads: 'none', hall: 'off', tunnel: 'off', gates: 0, blocks: 0.5, rise: 1, pylons: 0}, makeGrid = (progress, how = {}) => makeHighway(progress, {...GRID, ...how});
  const highwayStore = (st, who, haze, path, more) => ({...st, who, glows: more.glows, kinds: more.kinds, towers: more.towers, grid: more.grid, traffic: more.traffic, road: {n: 960, half: more.half, data: more.road}, air: {mist: true, nx: haze.nx, ny: haze.ny, nz: haze.nz, x: -500, y: -47.6, z: -980, sx: 20, sy: 20, sz: 20, along: [0, 0, -960], reach: 1100, near: 1, own: 1, data: haze.data}, cam: [path[0][0], 1.6, 0], yaw: 0, pitch: 0, unit: 1.6, floorY: 0, skyAt: 5000, thin: 150, crisp: 3.5, wallsEnd: 1500,
    dry: true, sight: 900, always: true, loop: {a: {x: path[0][0], y: 0, z: 0, yaw: 0}, b: {x: path[0][0], y: 0, z: -960, yaw: 0}, way: path, hilly: true}});
  Object.assign(globalThis.SplatTide = globalThis.SplatTide || {}, {makeHighway, makeGrid, highwayPlan, highwayStore, HIGHWAY: HOW, GRID});
})();
