/* Splat Tide: a modern map, made entirely in code. Seen from above it is a plan of a city drawn in light. It opens with the grown city (plan 'grown', grown.js); 'grid' is one city grid: avenues and streets
   that cross, houses in every block, a river, a boulevard, parks (cityPlan). Come down and the houses and see-through towers rise out of it. The first drawing, where thin lines wander out from hubs, is still there as plan 'free'. Nothing is loaded.

   It is an invented city that repeats every SIZE units both ways (900 the grown city, 600 the others) (one unit is about four metres; y up, the way leads along -z). mapWorker makes two things:
     map      lines, stations and boxes, a few numbers each, sorted into squares of ground: what mapview.js draws in Splats mode
     t0..t2   the same as splats, which Points mode turns into points like any other scene */
'use strict';
(() => {
  const PLAN = {plan: 'grown', seed: 7, lines: 1, towers: 1, blocks: 1};
  /* runs in a worker, so it uses nothing from outside. TW: the width of the store's pictures */
  function mapWorker(how, small, TW, tell, growCity) {
    const {sin, cos, sqrt, abs, min, max, floor, ceil, round, hypot, atan2, PI, exp, log} = Math, TAU = 2 * PI, GROWN = how.plan === 'grown', SIZE = GROWN ? 900 : 600, CELLS = GROWN ? 9 : 6, CELL = SIZE / CELLS;
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t, mod = v => ((v % SIZE) + SIZE) % SIZE, near = v => v - SIZE * round(v / SIZE);
    const dice = s => { let a = (how.seed * 7919 + s * 104729) >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
    const w1 = TAU / SIZE;

    // ---------------------------------------------------------------- the lie of the land: how high it is, HN x HN heights, HC apart. All plans draw flat; at the end everything is told how high it stands (lift), and the
    // controls say how much of that is used (Relief)
    const HN = SIZE / 2.5, HC = 2.5, heights = new Float32Array(HN * HN), land = (x, z) => { const u = mod(x) / HC, v = mod(-z) / HC, i = floor(u), j = floor(v), a = u - i, b = v - j, at = (i, j) => heights[i % HN + HN * (j % HN)]; return mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b); }, raise = f => { for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) heights[i + HN * j] = f(i * HC, -j * HC); for (let e = 0; e < 4; e++) { const s = heights.slice(), k = e % 2 ? HN : 1; for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) { let v = 0; for (let q = -3; q <= 3; q++) v += k === 1 ? s[(i + q + HN) % HN + HN * j] : s[i + HN * ((j + q + HN) % HN)]; heights[i + HN * j] = v / 7; } } };      // (smoothed: no edges, no cliffs)

    // ---------------------------------------------------------------- what everything ends up in
    const TRUNK = 0, LINK = 1, FINE = 2, GRID = 3, RING = 4, ROUTE = 5, TEXT = 6, EDGE = 7;
    const cells = Array.from({length: CELLS * CELLS}, () => ({main: [], fine: [], dots: [], boxes: [], low: []})), cellAt = (x, z) => cells[min(CELLS - 1, floor(mod(x) / CELL)) + CELLS * min(CELLS - 1, floor(mod(-z) / CELL))];
    // a piece of a line, from a to b (x, y, z), s0 and s1: how far along its line; light: how strong; id: 0..1, its line's own number; tower: the number of the tower it rises with (-1: none)
    function piece(a, b, s0, s1, kind, light, id, tower = -1) {
      const mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2, c = cellAt(mx, mz), dx = mod(mx) - mx, dz = -mod(-mz) - mz; (kind === FINE || kind === GRID ? c.fine : c.main).push([a[0] + dx, a[1], a[2] + dz, s0, b[0] + dx, b[1], b[2] + dz, s1, kind, light, id, tower]);
    }
    let ways = null;
    let lines = 0; const newId = () => { lines++; return (lines * 0.61803398875) % 1; };
    const roads = [[], [], []];      // (every street once more as it runs, for streets that flash: where each begins, main 1 or side 0, and x and z all along)
    function line(pts, kind, light, id = newId(), tower = -1) { if ((kind === TRUNK || kind === LINK) && tower < 0 && pts.length > 1 && hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][2] - pts[pts.length - 1][2]) > 9) { roads[0].push(roads[2].length / 2); roads[1].push(kind === TRUNK || light > 0.8 ? 1 : 0); for (const p of pts) roads[2].push(p[0], p[2]); } let s = 0; for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], l = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (l < 1e-4) continue; piece(a, b, s, s + l, kind, light, id, tower); s += l; } return s; }
    const flat = (pts, y = 0) => pts.map(([x, z]) => [x, y, z]);
    // corners cut off again and again: a bent line with round bends. Its ends stay
    const rounded = (p, n = 3) => { for (; n--;) { const q = [p[0]]; for (let i = 0; i + 1 < p.length; i++) { const [a, b] = [p[i], p[i + 1]]; if (i) q.push([mix(a[0], b[0], 0.25), mix(a[1], b[1], 0.25)]); if (i + 2 < p.length) q.push([mix(a[0], b[0], 0.75), mix(a[1], b[1], 0.75)]); } q.push(p[p.length - 1]); p = q; } return p; };
    const taken = new Map(), station = (x, z, size, big, r) => { const k = round(mod(x) / 1.7) + '/' + round(mod(-z) / 1.7); if (taken.has(k)) return; taken.set(k, 1); cellAt(x, z).dots.push([mod(x), 0, -mod(-z), size, big, r()]); };

    // ---------------------------------------------------------------- the lines that run right through, and the hubs on them
    tell('Drawing the main lines…', 0.05);
    const r0 = dice(1), ph = Array.from({length: 12}, () => r0() * TAU);
    const way = z => 20 * sin(w1 * z + 0.6) - 20 * sin(0.6) + 7 * (sin(2 * w1 * z + 2) - sin(2));      // (the one you fly along: x at z)
    const upright = [z => way(z), z => 205 + 46 * sin(w1 * z + ph[0]) + 16 * sin(2 * w1 * z + ph[1]), z => -190 + 38 * sin(w1 * z + ph[2]) + 22 * sin(2 * w1 * z + ph[3])];
    const across = [x => -150 + 58 * sin(w1 * x + ph[4]) + 14 * sin(3 * w1 * x + ph[5]), x => -430 + 70 * sin(w1 * x + ph[6])];
    const hubs = [], addHub = (x, z, w) => { x = mod(x); z = -mod(-z); if (hubs.some(h => hypot(near(h.x - x), near(h.z - z)) < (w > 0.9 ? 22 : 30))) return; hubs.push({x, z, w}); }, trunkIds = [];
    const free = how.plan === 'free';      // (free: the first drawing, where lines wander out from hubs)
    if (free) {
    upright.forEach((f, k) => { const p = []; for (let i = 0; i <= 150; i++) { const z = -i * SIZE / 150; p.push([f(z), z]); } trunkIds.push(p); line(flat(p), TRUNK, 1); line(flat(p.map(([x, z]) => [x + 1.3, z])), LINK, 0.5); const n = 8 + floor(r0() * 3); for (let i = 0; i < n; i++) { const z = -(i + 0.2 + 0.6 * r0()) * SIZE / n; addHub(f(z), z, 1); } });
    across.forEach((f, k) => { const p = []; for (let i = 0; i <= 150; i++) { const x = i * SIZE / 150; p.push([x, f(x)]); } trunkIds.push(p); line(flat(p), TRUNK, 1); const n = 8; for (let i = 0; i < n; i++) { const x = (i + 0.2 + 0.6 * r0()) * SIZE / n; addHub(x, f(x), 1); } });
    }
    // how built-up it is: some parts of the map stay nearly empty
    const full = (x, z) => clamp(0.62 + 0.34 * sin(w1 * x + ph[7]) * cos(w1 * z + ph[8]) + 0.3 * sin(2 * w1 * x + ph[9]) * sin(2 * w1 * z + ph[10]), 0.05, 1);
    if (free) for (let i = 0; i < 900; i++) { const x = r0() * SIZE, z = -r0() * SIZE; if (r0() < full(x, z) * 0.9 + 0.06) addHub(x, z, 0.25 + 0.55 * r0() * full(x, z)); }

    // ---------------------------------------------------------------- lines from hub to hub, with round corners
    const r1 = dice(2), joined = new Set();
    hubs.forEach((h, i) => { const l = hubs.map((q, j) => ({j, x: near(q.x - h.x), z: near(q.z - h.z)})).filter(q => q.j !== i).map(q => ({...q, d: hypot(q.x, q.z)})).sort((a, b) => a.d - b.d).slice(0, h.w > 0.9 ? 4 : 2 + (r1() < 0.4));
      for (const q of l) { const key = min(i, q.j) + '/' + max(i, q.j); if (joined.has(key) || q.d > 130) continue; joined.add(key);
        const {x, z} = q, k = r1(), p = [[0, 0]]; if (k < 0.4) { const m = 0.3 + 0.4 * r1(); if (abs(x) > abs(z)) p.push([x * m, 0], [x * m, z]); else p.push([0, z * m], [x, z * m]); } else if (k < 0.75) { const d = min(abs(x), abs(z)); if (abs(x) > abs(z)) p.push([x - Math.sign(x) * d, 0]); else p.push([0, z - Math.sign(z) * d]); } else p.push([x * 0.5 - z * 0.16, z * 0.5 + x * 0.16]); p.push([x, z]);
        const fine = []; for (let e = 0; e + 1 < p.length; e++) { const m = max(1, round(hypot(p[e + 1][0] - p[e][0], p[e + 1][1] - p[e][1]) / 16)); for (let s = 0; s < m; s++) fine.push([mix(p[e][0], p[e + 1][0], s / m), mix(p[e][1], p[e + 1][1], s / m)]); } fine.push([x, z]);
        line(flat(rounded(fine, 2).map(([a, b]) => [h.x + a, h.z + b])), LINK, 0.55 + 0.35 * r1()); } });

    // ---------------------------------------------------------------- the many fine lines that wander out from every hub, and the stations on them
    tell('Spreading the fine lines…', 0.2);
    const r2 = dice(3), STEP = small ? 3.2 : 2.3;
    for (const h of hubs) {
      const f = full(h.x, h.z), many = round((4 + 34 * h.w * (0.35 + 0.65 * f)) * how.lines);
      for (let i = 0; i < many; i++) {
        let a = (i + r2()) / many * TAU, to = a, x = h.x, z = h.z, turn = 4 + 16 * r2(); const long = 12 + 26 * h.w - 30 * (0.5 + h.w) * log(1 - 0.92 * r2()), p = [[x, z]], id = newId(), stops = 0.22 + 0.5 * r2(), wob = r2() * TAU, stay = r2() < 0.72;
        for (let s = 0; s < long; s += STEP) {
          if ((turn -= STEP) < 0) { turn = 5 + 26 * r2() * r2() + (stay ? 5 : 0); const q = stay ? PI / 2 : PI / 4; to = round(a / q + (r2() - 0.5) * 1.5) * q + (r2() - 0.5) * 0.16; }
          a += clamp(to - a, -0.42, 0.42); const b = a + 0.1 * sin(s * 0.45 + wob); x += cos(b) * STEP; z += sin(b) * STEP; p.push([x, z]);
          if (s > 3 && r2() < stops * 0.42 * exp(-s / (26 + 26 * h.w))) station(x, z, 1.15, 0, r2);
        }
        if (r2() < 0.22) { const R = 1.6 + 2.6 * r2(), e = r2() < 0.5 ? 1 : -1, n = 14; for (let q = 0; q < n; q++) { a += e * TAU / n * 0.95; x += cos(a) * R * TAU / n; z += sin(a) * R * TAU / n; p.push([x, z]); } }      // (some end in a loop, where they turn round)
        line(flat(p), FINE, 0.35 + 0.65 * r2() ** 1.5, id);
      }
      // rows of stations along the streets round a large hub, straight up and down or across
      for (let i = 0; i < round(9 * h.w * f * how.lines); i++) { const v = r2() < 0.6, n = 2 + floor(7 * r2() * r2()), gap = 2.6 + 2.5 * r2(), R = 24 * (0.3 + h.w), u = (r2() + r2() - 1) * R * (v ? 0.8 : 1.3), t = (r2() + r2() - 1) * R * (v ? 1.6 : 0.6); for (let q = 0; q < n; q++) station(h.x + u + (v ? 0 : q * gap), h.z + t + (v ? q * gap : 0), 1.15, 0, r2); }
      station(h.x, h.z, h.w > 0.9 ? 2.5 : 2.1, 1, r2);
    }

    // ---------------------------------------------------------------- the surveyor's grid: long thin lines, aslant, that repeat with the map
    const G = SIZE / 5, len = hypot(2, 1); for (const [ux, uz] of [[2, 1], [-1, 2]]) for (let k = 0; k < 5; k++) for (let i = 0; i < 40; i++) { const a = i / 40 * SIZE, b = (i + 1) / 40 * SIZE, X = ux === 2 ? 0 : k * G, Z = ux === 2 ? -k * G : 0; piece([X + ux * a, 0, Z + uz * a], [X + ux * b, 0, Z + uz * b], a * len, b * len, GRID, 1, (k + (ux === 2 ? 0 : 5)) / 10); }

    // ---------------------------------------------------------------- letters made of strokes, on a grid 4 wide and 6 high (pairs of digits, x and y; strokes parted by a space)
    const PEN = {0: '0006464000', 1: '152620 1030', 2: '05163645440040', 3: '06462343413000', 4: '30360242', 5: '460603434000', 6: '460600404303', 7: '064610', 8: '0006464000 0343', 9: '4303064640', A: '0004264440 0242', B: '00063645343300 0333424130', C: '46060040', D: '00062644422000', E: '46060040 0333', F: '460600 0333', G: '460600404323', H: '0006 4046 0343', I: '2026', J: '46403001', K: '0006 460340', L: '060040', M: '0006234640', N: '00064046', O: '0006464000', P: '0006464303', R: '0006464303 2340', S: '460603434000', T: '0646 2620', U: '06004046', V: '062046', W: '0600234046', X: '0046 0640', Y: '062346 2320', Z: '06460040', '-': '1333', '.': '2021', '/': '0046', '+': '1333 2224'};
    // written from o on: l the way it reads, u the way up; q: how large one step of the grid is
    function write(text, o, l, u, q, light, tower = -1) { [...text].forEach((ch, i) => { for (const s of (PEN[ch] || '').split(' ')) for (let k = 0; k + 3 < s.length; k += 2) { const at = j => { const x = (+s[j] + i * 5.6) * q, y = +s[j + 1] * q; return [0, 1, 2].map(e => o[e] + l[e] * x + u[e] * y); }; piece(at(k), at(k + 2), 0, 1, TEXT, light, 0, tower); } }); }
    const EAST = [1, 0, 0], NORTH = [0, 0, -1], UP = [0, 1, 0], ring = (x, y, z, R, light, kind, tower = -1, from = 0, to = TAU) => { const n = max(20, ceil(R * 2.2 * (to - from) / TAU + 24)), p = []; for (let i = 0; i <= n; i++) { const a = mix(from, to, i / n); p.push([x + cos(a) * R, y, z + sin(a) * R]); } line(p, kind, light, newId(), tower); };

    // ---------------------------------------------------------------- the towers: boxes in boxes, close together round a few hubs and one by one elsewhere
    tell('Raising the towers…', 0.55);
    const r3 = dice(4), offWay = (x, z) => { let d = 1e9; for (let e = -8; e <= 8; e += 4) { const v = near(x - way(z + e)); d = min(d, hypot(v, e)); } return d; }, towers = [], plots = [];      // (plots: which tower stands where, for the scan that climbs each: rise.js)
    const turnAt = (x, z) => 0.45 * sin(w1 * x + ph[11]) + 0.35 * cos(w1 * z + ph[2]);      // (how the streets lie there)
    const box = (x, z, y, w, d, a, h, light, no, low, solid) => { const c = cellAt(x, z); (low ? c.low : c.boxes).push([mod(x), y, -mod(-z), w, d, a, h, light, no, low ? 1 : 0]); if (!low) plots.push(towers.length, mod(x), -mod(-z), w, d, cos(a), sin(a), y, y + h); };
    function tower(x, z, w, d, h, light, turned) {
      if (turned === undefined && offWay(x, z) < 6.5 + max(w, d) || turned === undefined && towers.some(t => { const l = hypot(near(t.x - x), near(t.z - z)); return l < 0.85 * (max(w, d) + max(t.w, t.d)); })) return null; const a = turned === undefined ? turnAt(x, z) : turned, no = r3(), t = {x, z, w, d, h, a, no, light}, C = cos(a), S = sin(a), at = (u, y, v) => [x + C * u - S * v, y, z + S * u + C * v]; towers.push(t);
      box(x, z, 0, w, d, a, h, light, no, 0, 0); const outline = (W, D, y0, y1, k) => { const q = [[-W, -D], [W, -D], [W, D], [-W, D]]; q.forEach(([u, v], i) => { const [e, f] = q[(i + 1) % 4]; line([at(u, y0, v), at(u, y1, v)], EDGE, k, no, no); line([at(u, y1, v), at(e, y1, f)], EDGE, k, no, no); }); }; outline(w, d, 0, h, 0.6 + 0.4 * light);
      const kind = r3(); if (kind < 0.55) { const g = 0.55 + 0.3 * r3(), k = h * (1.06 + 0.24 * r3()); box(x, z, 0, w * g, d * g, a, k, light * 0.9, no, 0, 0); outline(w * g, d * g, h, k, 0.9); if (r3() < 0.4) { const b = k * 1.12; box(x, z, k, w * g * 0.5, d * g * 0.5, a, b - k, light, no, 0, 0); outline(w * g * 0.5, d * g * 0.5, k, b, 0.9); } }
      else if (kind < 0.85) { const e = r3() < 0.5 ? 1 : -1, W = w * (0.4 + 0.3 * r3()), [X, , Z] = at(e * (w - W + (free ? 0.35 : 0.08)), 0, 0); box(X, Z, 0, W, d + (free ? 0.35 : 0.08), a, h * (0.6 + 0.3 * r3()), light * 0.8, no, 0, 0); }
      box(x, z, 0, w * 0.3, d * 0.3, a, h * 0.97, light * 0.7, no, 0, 0);      // (the core, which shows through)
      return t;
    }
    // ---------------------------------------------------------------- the city plan: avenues and streets that cross, blocks between them, houses side by side in every block. Worked out on straight
    // paper (u to the right, v away from you, negative as z is) and then bent a little as a whole by onLand, which leaves the avenue you fly along (u = 0) where `way` has it
    const swirls = [{x: 165, z: -120, r: 105, a: 0.55}, {x: 400, z: -455, r: 120, a: -0.62}, {x: 330, z: -190, r: 70, a: 0.35}];
    function onLand(u, v) {
      let x = u + way(v) + 9 * sin(w1 * u) * sin(w1 * v + ph[1]), z = v + 13 * (sin(w1 * u + ph[3]) - sin(ph[3])) + 4 * (sin(2 * w1 * u + ph[4]) - sin(ph[4]));
      for (const s of swirls) { const dx = near(x - s.x), dz = near(z - s.z), l = (dx * dx + dz * dz) / (s.r * s.r); if (l < 1) { const a = s.a * (1 - l) ** 2, C = cos(a), S = sin(a); x += C * dx - S * dz - dx; z += S * dx + C * dz - dz; } } return [x, z];
    }
    // how the paper lies there: the way u goes, how much it is stretched along u and v, and how much is left of a right angle
    function lie(u, v) { const o = onLand(u, v), p = onLand(u + 0.5, v), q = onLand(u, v + 0.5), a = [(p[0] - o[0]) * 2, (p[1] - o[1]) * 2], b = [(q[0] - o[0]) * 2, (q[1] - o[1]) * 2], A = hypot(...a), B = hypot(...b); return {x: o[0], z: o[1], a: atan2(a[1], a[0]), A, B, sq: abs(a[0] * b[1] - a[1] * b[0]) / (A * B)}; }
    const onPaper = (pts, y = 0.0) => pts.map(([u, v]) => { const [x, z] = onLand(u, v); return [x, y, z]; });
    const fineCut = (a, b, step) => { const m = max(1, ceil(hypot(b[0] - a[0], b[1] - a[1]) / step)), p = []; for (let i = 0; i < m; i++) p.push([mix(a[0], b[0], i / m), mix(a[1], b[1], i / m)]); return p; };
    const outlined = (poly, light, cut = 0.7) => { const p = [], n = poly.length; for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n], l = hypot(b[0] - a[0], b[1] - a[1]), c = min(cut, l * 0.3) / max(l, 1e-6); const s = [mix(a[0], b[0], c), mix(a[1], b[1], c)], e = [mix(b[0], a[0], c), mix(b[1], a[1], c)]; p.push(...fineCut(s, e, 9), e); } p.push(p[0]); line(onPaper(p), FINE, light, 2 + newId()); };      // (numbers from 2 on: no light runs along these)
    const clip = (poly, f) => { const q = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], s = f(a), t = f(b); if (s >= 0) q.push(a); if (s * t < 0) { const k = s / (s - t); q.push([mix(a[0], b[0], k), mix(a[1], b[1], k)]); } } return q; };
    const areaOf = p => abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0)) / 2;

    function cityPlan() {
      const r = dice(11), cuts = (gaps, main) => { const l = [0]; let s = 0; for (;;) { const g = gaps[floor(r() * gaps.length)]; if (s + g > SIZE - gaps[0] * 0.8) break; s += g; l.push(s); } const k = SIZE / (s + (SIZE - s > gaps[0] * 0.8 ? SIZE - s : 0)); return l.map((v, i) => ({at: v * k, ...main(i, l.length)})); };
      const dense = how.lines, U = cuts([21, 25, 30, 34].map(v => v / sqrt(dense)), (i, n) => i % 5 === 0 && i < n - 2 ? {w: 2.7, main: true} : {w: 1.6}), V = cuts([12, 14, 15.5, 18].map(v => v / sqrt(dense)), i => i % 6 === 3 ? {w: 2.1, main: true} : {w: 1}), nu = U.length, nv = V.length, un = i => U[i % nu].at + SIZE * floor(i / nu), vn = j => V[j % nv].at + SIZE * floor(j / nv), uw = i => U[i % nu].w, vw = j => V[j % nv].w;
      // the river, right across; the boulevard, aslant through the grid
      const RW = u => 13 + 2.5 * sin(2 * w1 * u + ph[5]), RV = u => -262 + 30 * sin(w1 * u + ph[6]) + 11 * sin(2 * w1 * u + ph[8]), inRiver = (u, v, more = 0) => abs(near(v - RV(u))) < RW(u) + more;
      const BW = 2.5, DU = 1, DV = -2, DL = hypot(DU, DV), aslant = (u, v) => { const q = (u * DV - v * DU - 236) / DL, e = SIZE / DL; return q - e * round(q / e); };      // (how far off the boulevard: it comes back every SIZE along u and every two along v)
      // which streets are left out, so that blocks differ in size, and the parks
      const own = Array.from({length: nu}, () => Array(nv).fill(-1)), blocks = [], take = (i, j, a, b, kind) => { for (let p = i; p < i + a; p++) for (let q = j; q < j + b; q++) if (own[p % nu][q % nv] >= 0) return false; for (let p = i; p < i + a; p++) for (let q = j; q < j + b; q++) own[p % nu][q % nv] = blocks.length; blocks.push({i, j, a, b, kind}); return true; };
      const uAt = u => { let k = 0; U.forEach((e, i) => { if (abs(e.at - u) < abs(U[k].at - u)) k = i; }); return k; }, vAt = v => { let k = 0; V.forEach((e, i) => { if (abs(e.at - v) < abs(V[k].at - v)) k = i; }); return k; };
      take(uAt(50), vAt(150), 2, 5, 'park'); take(uAt(380), vAt(60), 3, 4, 'park'); take(uAt(500), vAt(480), 2, 4, 'park'); take(uAt(230), vAt(400), 2, 3, 'park');
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { if (own[i][j] >= 0) continue; const k = r(); if (k < 0.13 && take(i, j, 1, 2, '')) continue; if (k > 0.94 && i + 1 < nu && !U[i + 1].main && take(i, j, 2, 1, '')) continue; take(i, j, 1, 1, k > 0.52 && k < 0.534 ? 'square' : ''); }
      const same = (i, j, p, q) => own[(i + nu) % nu][(j + nv) % nv] === own[(p + nu) % nu][(q + nv) % nv];

      // ---- the streets, crossing by crossing. Over the river only some go on, as bridges
      const bridge = U.map((e, i) => e.main || r() < 0.25);
      const run = (pts, kind, light, id, off, test) => { let p = []; const end = () => { if (p.length > 1) line(onPaper(p), kind, light, id); p = []; }; for (const q of pts) { if (test && test(...q)) end(); else p.push([q[0] + off[0], q[1] + off[1]]); } end(); };
      U.forEach((e, i) => { const main = e.main, id = newId(), id2 = newId(), pts = []; let p = []; const end = () => { if (p.length > 1) pts.push(p); p = []; };
        for (let j = 0; j < nv; j++) { if (same(i - 1, j, i, j)) { end(); continue; } const a = -vn(j), b = -vn(j + 1), m = ceil((a - b) / 4); for (let k = 0; k <= m; k++) p.push([e.at, mix(a, b, k / m)]); } end();
        for (const q of pts) { const wet = (u, v) => !bridge[i] && inRiver(u, v, 2); if (main) { run(q, TRUNK, 0.9, id, [-0.65, 0], wet); run(q, TRUNK, 0.9, id2, [0.65, 0], wet); } else run(q, LINK, 0.8, id, [0, 0], wet); }
        if (bridge[i]) for (const s of [-1, 1]) { const q = [], c = RV(e.at); for (let k = 0; k <= 12; k++) q.push([e.at + s * (e.w - 0.3), c + (k / 6 - 1) * (RW(e.at) + 3)]); line(onPaper(q), FINE, 1, 2 + newId()); } });
      V.forEach((e, j) => { const main = e.main, id = newId(), pts = []; let p = []; const end = () => { if (p.length > 1) pts.push(p); p = []; };
        for (let i = 0; i < nu; i++) { if (same(i, j - 1, i, j)) { end(); continue; } const a = un(i), b = un(i + 1), m = ceil((b - a) / 5); for (let k = 0; k <= m; k++) p.push([mix(a, b, k / m), -e.at]); } end();
        for (const q of pts) run(q, LINK, main ? 0.95 : 0.5, id, [0, 0], (u, v) => inRiver(u, v, 4)); });
      const blvd = newId(), blvd2 = newId(); { const q = []; for (let k = 0; k <= 400; k++) q.push([k / 400 * SIZE - 118, -k / 400 * SIZE * 2]); for (const [s, id] of [[-0.7, blvd], [0.7, blvd2]]) line(onPaper(q.map(([u, v]) => [u + s, v])), TRUNK, 0.75, id); }
      // the banks, the road along them, and the water drawn as on old maps: lines that follow the bank and thin out toward the middle
      for (const s of [-1, 1]) { const bank = o => { const q = []; for (let k = 0; k <= 120; k++) { const u = k / 120 * SIZE; q.push([u, RV(u) + s * (RW(u) + o)]); } return onPaper(q); }; line(bank(0), FINE, 1, 2 + newId()); line(bank(2.6), LINK, 0.95); [1.1, 2.6, 4.6, 7.2].forEach((o, k) => line(bank(-o), FINE, 0.34 - 0.07 * k, 2 + newId())); }

      // ---- the blocks: each cut to the banks and the boulevard, its kerb drawn, then filled with houses
      const middles = [{u: -34, v: -108, r: 40, h: 50}, {u: 26, v: -415, r: 52, h: 58}, {u: 205, v: -330, r: 46, h: 44}, {u: 330, v: -120, r: 44, h: 36}, {u: 430, v: -480, r: 40, h: 34}], busy = (u, v) => { let k = 0, h = 0; for (const m of middles) { const g = exp(-(near(u - m.u) ** 2 + near(v - m.v) ** 2) / (m.r * m.r)); k = max(k, g); h = max(h, g * m.h); } return [k, h]; };
      const inside = (poly, u, v) => { let s = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], c = (b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0]); if (abs(c) < 1e-6) continue; if (s && Math.sign(c) !== s) return false; s = Math.sign(c); } return true; };
      function fill(poly) {
        const us = poly.map(p => p[0]), vs = poly.map(p => p[1]), todo = [[min(...us), min(...vs), max(...us), max(...vs)]], [b0] = busy((min(...us) + max(...us)) / 2, (min(...vs) + max(...vs)) / 2), grain = b0 > 0.45 ? 5.6 : b0 > 0.15 ? 4.8 : 3.4 + 1.2 * r(), tone = 0.6 + 0.7 * r();
        while (todo.length) { const [a, c, b, d] = todo.pop(), w = b - a, l = d - c, fits = [[a, c], [b, c], [b, d], [a, d]].every(([u, v]) => inside(poly, u, v)), big = max(w, l);
          if (big > grain * (fits ? 1.25 + 0.5 * r() : 1) || !fits && big > 1.8) { const k = big > grain * 2.4 ? 0.42 + 0.16 * r() : 0.36 + 0.28 * r(); if (w > l) todo.push([a, c, a + w * k, d], [a + w * k, c, b, d]); else todo.push([a, c, b, c + l * k], [a, c + l * k, b, d]); continue; }
          if (!fits || min(w, l) < 0.7 || r() < 0.05 || r() > how.blocks * 2) continue; const u = (a + b) / 2, v = (c + d) / 2, q = lie(u, v), e = 0.16 + 0.1 * r(), W = (w / 2 - e) * q.A * q.sq, D = (l / 2 - e) * q.B * q.sq, [g, top] = busy(u, v); if (min(W, D) < 0.3 || offWay(q.x, q.z) < 2.6 + min(W, D)) continue;
          if (min(W, D) > 1.5 && r() < (0.025 + 0.4 * g * g) * how.towers) { tower(q.x, q.z, W * 0.94, D * 0.94, 7 + 5 * r() + top * (0.25 + 0.75 * r() ** 1.3), 0.12 + 0.88 * r() ** 2.6, q.a); continue; }
          box(q.x, q.z, 0, W, D, q.a, 0.7 + 1.5 * r() + g * 7 * r() + (r() < 0.05 ? 4 * r() : 0), (0.22 + 0.55 * r()) * tone, r(), 1, 0); }
      }
      for (const b of blocks) {
        const {i, j, a, b: n} = b, u0 = un(i) + uw(i), u1 = un(i + a) - uw(i + a), v0 = -vn(j) - vw(j), v1 = -vn(j + n) + vw(j + n); let parts = [[[u0, v0], [u1, v0], [u1, v1], [u0, v1]]];
        // cut along the banks: straight from one side of the block to the other, so that neighbours meet
        for (const shift of [0, -SIZE]) { const at = (s, u) => RV(u) + shift + s * (RW(u) + 4.6), side = s => { const p = at(s, u0), q = at(s, u1); return ([u, v]) => s * (v - mix(p, q, (u - u0) / (u1 - u0))); }; parts = parts.flatMap(p => [clip(p, side(1)), clip(p, side(-1))]).filter(p => p.length > 2 && areaOf(p) > 3); }
        parts = parts.flatMap(p => { const m = [(u0 + u1) / 2, (v0 + v1) / 2], q0 = aslant(...m), raw = (u, v) => (u * DV - v * DU - 236) / DL, base = raw(...m) - q0, f = s => ([u, v]) => s * (raw(u, v) - base) - BW; return b.kind === 'park' ? [p] : [clip(p, f(1)), clip(p, f(-1))]; }).filter(p => p.length > 2 && areaOf(p) > 3);
        for (const p of parts) { outlined(p, b.kind ? 0.95 : 0.62); if (!b.kind) fill(p); else green(p, b.kind); }
      }
      // a park: paths that wind, a lake. A square: a ring in the middle
      function lake(cu, cv, R, Q) { const a = r() * TAU, b = r() * TAU; for (let k = 0; k < 3; k++) { const q = [], id = 2 + newId(); for (let i = 0; i <= 60; i++) { const t = i / 60 * TAU, e = 1 + 0.2 * sin(2 * t + a) + 0.15 * sin(3 * t + b) + 0.06 * sin(5 * t), f = 1 - k * 0.09 - k * k * 0.02; q.push([cu + cos(t) * R * e * f, cv + sin(t) * Q * e * f]); } line(onPaper(q), FINE, [0.95, 0.34, 0.2][k], id); } }
      function green(p, kind) { const us = p.map(e => e[0]), vs = p.map(e => e[1]), u0 = min(...us), u1 = max(...us), v0 = min(...vs), v1 = max(...vs), mu = (u0 + u1) / 2, mv = (v0 + v1) / 2, w = u1 - u0, l = v1 - v0, loop = (cu, cv, R, Q, k, light, no) => { const q = [], a = r() * TAU, b = r() * TAU; for (let i = 0; i <= 48; i++) { const t = i / 48 * TAU, e = 1 + k * sin(2 * t + a) + k * 0.6 * sin(3 * t + b); q.push([cu + cos(t) * R * e, cv + sin(t) * Q * e]); } line(onPaper(q), FINE, light, 2 + newId()); };
        if (kind === 'square') { outlined([[u0 + 1.1, v0 + 1.1], [u1 - 1.1, v0 + 1.1], [u1 - 1.1, v1 - 1.1], [u0 + 1.1, v1 - 1.1]], 0.5, 3); loop(mu, mv, min(w, l) * 0.2, min(w, l) * 0.2, 0, 0.7); return; }
        outlined([[u0 + 1.6, v0 + 1.6], [u1 - 1.6, v0 + 1.6], [u1 - 1.6, v1 - 1.6], [u0 + 1.6, v1 - 1.6]], 0.45, 7); const lv = mv + l * 0.2 * (r() < 0.5 ? 1 : -1); lake(mu + w * 0.04, lv, w * 0.24, l * 0.13);
        for (let k = 0; k < 7; k++) { const from = [u0 + (r() < 0.5 ? 0 : w), v0 + l * r()], to = [from[0] > mu ? u0 : u1, v0 + l * r()], q = []; const s = (r() - 0.5) * l * 0.4; for (let i = 0; i <= 20; i++) { const t = i / 20; q.push([mix(from[0], to[0], t), clamp(mix(from[1], to[1], t) + s * sin(t * PI) + 2 * sin(t * 9 + k), v0, v1)]); } line(onPaper(q), FINE, 0.42, 2 + newId()); } }

      // ---- stations where main streets cross, and the names of the streets, lying along them
      const NAME = ['WEST', 'HARBOUR', 'MARKET', 'NORTH', 'STATION', 'GARDEN', 'MILL', 'EAST'], along = (text, u, v, q, light, up) => { const e = lie(u, v), C = cos(e.a), S = sin(e.a); write(text, [e.x, 0.03, e.z], up ? [S, 0, -C] : [C, 0, S], up ? [-C, 0, -S] : [S, 0, -C], q, light); };
      let no = 0; U.forEach((e, i) => { if (!e.main) { if (i % 2) for (let j = 2; j < nv; j += 9) if (!same(i - 1, j, i, j) && !inRiver(e.at, -vn(j) - 8, 5)) along((i + 1) + ' AV', e.at - 0.35, -vn(j) - 6, 0.17, 0.5, true); return; } V.forEach((f, j) => { if (!f.main || inRiver(e.at, -f.at, 6)) return; const [x, z] = onLand(e.at, -f.at); hubs.push({x, z, w: 1}); station(x, z, 2.2, 1, r); if (!same(i - 1, j, i, j)) along(NAME[(i / 5 | 0) % 8] + ' AVENUE', e.at - 1.1, -f.at - 4, 0.2, 0.85, true); if (!same(i, j - 1, i, j)) along(NAME[(j / 6 | 0) + 3 & 7] + ' STREET', e.at + 4, -f.at - 0.35, 0.18, 0.75, false); no++; }); });
      for (const u of [70, 370]) along('RIVER', u, RV(u) + 1.6, 0.7, 0.55, false);
    }

    if (free) {
    const downtown = hubs.filter(h => h.w > 0.9 && offWay(h.x, h.z) < 60).concat(hubs.filter(h => h.w > 0.6 && offWay(h.x, h.z) >= 60)).filter((h, i) => i < 9 || i % 3 === 0).slice(0, 26);
    downtown.forEach((h, k) => { const top = 26 + 40 * r3(), R = 15 + 15 * r3(), many = round((k < 9 ? 34 : 22) * how.towers); for (let i = 0; i < many; i++) { const q = R * 1.7 * sqrt(r3()), a = r3() * TAU, x = h.x + cos(a) * q, z = h.z + sin(a) * q, g = exp(-q * q / R / R); tower(x, z, 1.5 + 2.6 * r3(), 1.5 + 2.6 * r3(), 4 + top * (0.25 + 0.75 * r3()) * (0.2 + 0.8 * g), 0.12 + 0.88 * r3() ** 2.6); } });
    for (let i = 0; i < 260 * how.towers; i++) { const x = r3() * SIZE, z = -r3() * SIZE; if (r3() < full(x, z)) tower(x, z, 1.2 + 1.8 * r3(), 1.2 + 1.8 * r3(), 5 + 24 * r3() * r3(), 0.1 + 0.6 * r3() ** 2); }
    // low houses, block by block, in some quarters
    const r4 = dice(5), quarters = hubs.filter((h, i) => i % 3 === 0 || h.w > 0.9).slice(0, round(34 * how.blocks)); const near2 = towers.map(t => t);
    for (const h of quarters) { const a = turnAt(h.x, h.z), C = cos(a), S = sin(a), X = h.x + (r4() - 0.5) * 44, Z = h.z + (r4() - 0.5) * 44, n = 3 + floor(3 * r4()), m = 3 + floor(3 * r4()); for (let i = -n; i <= n; i++) for (let j = -m; j <= m; j++) { if (r4() < 0.16) continue; const U = i * 8.4, V = j * 6.4; let parts = [[U - 3.5, V - 2.5, 7, 5]]; for (let q = 0; q < 5; q++) { const k = floor(r4() * parts.length), [u, v, w, d] = parts[k], e = 0.35 + 0.3 * r4(); if (max(w, d) < 1.6) continue; parts.splice(k, 1, ...(w > d ? [[u, v, w * e, d], [u + w * e, v, w * (1 - e), d]] : [[u, v, w, d * e], [u, v + d * e, w, d * (1 - e)]])); }
      for (const [u, v, w, d] of parts) { const x = X + C * (u + w / 2) - S * (v + d / 2), z = Z + S * (u + w / 2) + C * (v + d / 2); if (offWay(x, z) < 4.5 || r4() < 0.08) continue; let near_ = false; for (const t of near2) if (abs(near(t.x - x)) < 5 && abs(near(t.z - z)) < 5 && hypot(near(t.x - x), near(t.z - z)) < 0.8 * (max(t.w, t.d) + 1)) { near_ = true; break; } if (near_) continue; box(x, z, 0, w / 2 - 0.12, d / 2 - 0.12, a, 0.3 + 1.5 * r4() ** 2 + (r4() < 0.05 ? 3 * r4() : 0), 0.15 + 0.6 * r4(), r4(), 1, 0); } } }
    } else if (GROWN) ways = growCity({SIZE, dice, line, newId, way, box, tower, station, hubs, write, near, mod, TRUNK, LINK, FINE, raise, land}, how).ways; else cityPlan();
    if (!GROWN) { const q = dice(60), p = Array.from({length: 6}, () => q() * TAU), st = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); }; raise((x, z) => { const h = 13 + 9 * sin(2 * w1 * x + p[0]) * cos(2 * w1 * z + p[1]) + 7 * sin(3 * w1 * x + w1 * z + p[2]) + 4 * sin(5 * w1 * z - 2 * w1 * x + p[3]) + 3 * cos(6 * w1 * x + p[4]) * sin(6 * w1 * z + p[5]); return max(0, h) * (0.3 + 0.7 * st(9, 62, abs(near(x - way(z))))) * (free ? 1 : 0.06 + 0.94 * st(16, 70, abs(near(z + 262 - 30 * sin(w1 * x + ph[6]) - 11 * sin(2 * w1 * x + ph[8]))))); }); }      // (those plans: rolling country, low along the river)

    // ---------------------------------------------------------------- rings, routes and labels
    tell('Writing the labels…', 0.75);
    const r5 = dice(6), code = () => 'JKNRTVEAGM'[floor(r5() * 10)] + (1 + floor(r5() * 9)) + '-' + (1 + floor(r5() * 9)), digits = n => Array.from({length: n}, () => floor(r5() * 10)).join('');
    const tall = towers.filter(t => t.h > 16).sort((a, b) => offWay(a.x, a.z) - offWay(b.x, b.z)), marks = []; for (const t of tall) if (marks.length < (free ? 26 : 14) && !marks.some(m => hypot(near(m.x - t.x), near(m.z - t.z)) < (free ? 46 : 70))) marks.push(t);
    marks.forEach((t, i) => { const y = t.h * 1.3 + 1.2, {x, z, no} = t; ring(x, y, z, 2.6, 1, ROUTE, no); ring(x, y, z, 2.35, 0.5, ROUTE, no); const q = 0.9; line([[x - q, y, z - q], [x + q, y, z - q], [x + q, y, z + q], [x - q, y, z + q], [x - q, y, z - q]], TEXT, 1, 0, no);
      write(code(), [x - 11, y, z - 3.4], EAST, NORTH, 0.36, 1, no); write('ID ' + digits(2) + ' ' + digits(2), [x - 11, y, z - 6.4], EAST, NORTH, 0.17, 0.4, no); write(digits(3), [x - 5.4, y, z - 7.8], EAST, NORTH, 0.2, 0.35, no); ring(x, 0.02, z, 14 + 26 * r5(), 0.9, RING); if (r5() < 0.5) ring(x, 0.02, z, 46 + 20 * r5(), 0.5, RING);
      // a route from this marker over a bend to the next
      const n = marks.map(m => ({m, x: near(m.x - x), z: near(m.z - z)})).filter(e => e.m !== t).sort((a, b) => hypot(a.x, a.z) - hypot(b.x, b.z))[r5() < 0.6 ? 0 : 1]; if (n) { const l = hypot(n.x, n.z) || 1, Y = n.m.h * 1.3 + 1.2, e = r5() < 0.5 ? 1 : -1, bend = [x + n.x * 0.55 - n.z * 0.2 * e, min(y, Y) * 0.5, z + n.z * 0.55 + n.x * 0.2 * e], p = [[x + n.x / l * 2.6, y, z + n.z / l * 2.6], bend, [x + n.x * (1 - 2.6 / l), Y, z + n.z * (1 - 2.6 / l)]], id = newId(); let s = 0; for (let k = 0; k < 2; k++) { const a = p[k], b = p[k + 1], L = hypot(...a.map((v, i) => b[i] - v)), m = ceil(L / 8); for (let f = 0; f < m; f++) piece(a.map((v, i) => mix(v, b[i], f / m)), a.map((v, i) => mix(v, b[i], (f + 1) / m)), s + L * f / m, s + L * (f + 1) / m, ROUTE, 0.9, id, no); s += L; } } });
    if (free) hubs.forEach((h, i) => { if (h.w > 0.9 || i % 4 === 0) { write(code(), [h.x + 2.2, 0.03, h.z - 1.6], EAST, NORTH, h.w > 0.9 ? 0.32 : 0.22, 0.75); write(digits(4), [h.x + 2.2, 0.03, h.z - 0.3], EAST, NORTH, 0.12, 0.4); } if (i % 5 === 0) ring(h.x, 0.02, h.z, 9 + 30 * r5() ** 2, 0.7, RING); });
    // a measure up the side of some towers: ticks, and a number at each
    tall.filter((t, i) => i % (free ? 2 : 5) === 0).slice(0, 90).forEach(t => { const {x, z, w, d, a, no} = t, C = cos(a), S = sin(a), u = w + 0.9, v = d + 0.9, X = x + C * u - S * v, Z = z + S * u + C * v; line([[X, 0, Z], [X, t.h * 1.15, Z]], GRID, 1.4, no, no); for (let y = 3; y < t.h * 1.15; y += 4) { piece([X - 0.25, y, Z], [X + 0.25, y, Z], 0, 1, TEXT, 0.8, 0, no); write(digits(3), [X + 0.5, y - 0.3, Z], EAST, UP, 0.11, 0.8, no); } });

    // ---------------------------------------------------------------- packed square by square, each with its fine lines last: far away those are left out
    tell('Folding the map…', 0.85);
    const R = how.relief || 0, baseOf = new Map(towers.map(t => [t.no, land(t.x, t.z)])), base = (no, x, z) => no >= 0 && baseOf.has(no) ? baseOf.get(no) : land(x, z), halves = q => { const [ax, ay, az, s0, bx, by, bz, s1, kind, light, id, no] = q, on = no < 0 || kind === ROUTE, a = on ? land(ax, az) : base(no, ax, az), b = on ? land(bx, bz) : a, mx = (ax + bx) / 2, mz = (az + bz) / 2; if (on && hypot(bx - ax, bz - az) > 4 && abs(land(mx, mz) - (a + b) / 2) > 0.1) { const m = [mx, (ay + by) / 2, mz, (s0 + s1) / 2]; return [...halves([ax, ay, az, s0, ...m, kind, light, id, no]), ...halves([...m, bx, by, bz, s1, kind, light, id, no])]; } return [[...q, a, b]]; };      // (a piece of road that would cut through a hill is halved until it lies on it)
    for (const c of cells) { c.main = c.main.flatMap(halves); c.fine = c.fine.flatMap(halves); for (const q of c.dots) q.push(land(q[0], q[2])); for (const l of [c.boxes, c.low]) for (const q of l) q.push(base(q[8], q[0], q[2])); }
    const tops = new Float32Array(towers.length * 4), highest = heights.reduce((a, b) => max(a, b), 0); towers.forEach((t, i) => tops.set([mod(t.x), -mod(-t.z), 0, land(t.x, t.z)], i * 4)); for (let i = 0; i < plots.length; i += 9) { const k = plots[i] * 4 - 4; if (k >= 0 && k < tops.length) { tops[k + 2] = max(tops[k + 2], plots[i + 8]); if (R) { plots[i + 7] += tops[k + 3] * R; plots[i + 8] += tops[k + 3] * R; } } }
    const all = k => cells.reduce((n, c) => n + c[k].length, 0), segs = new Float32Array((all('main') + all('fine')) * 14), dots = new Float32Array(all('dots') * 7), boxes = new Float32Array((all('boxes') + all('low')) * 11), low = new Uint8Array(all('boxes') + all('low')), index = []; let s = 0, d = 0, b = 0;
    cells.forEach((c, i) => { const e = {x: (i % CELLS + 0.5) * CELL, z: -(floor(i / CELLS) + 0.5) * CELL, s, main: c.main.length, segs: c.main.length + c.fine.length, d, dots: c.dots.length, b, boxes: c.boxes.length, all: c.boxes.length + c.low.length}; for (const q of [...c.main, ...c.fine]) segs.set(q, s++ * 14); c.dots.sort((p, q) => p[4] - q[4]); for (const q of c.dots) dots.set(q, d++ * 7); for (const q of [...c.boxes, ...c.low]) { low[b] = b >= e.b + e.boxes ? 1 : 0; boxes.set(q, b++ * 11); } index.push(e); });

    // ---------------------------------------------------------------- the same as splats, for Points: every line a thin strip, every station four of them, every face of a box a few tiles
    let cap = 1 << 18, n = 0, P = new Float32Array(cap * 3), D = new Float32Array(cap * 6), E = new Float32Array(cap * 2), K = new Uint8Array(cap * 4), B2 = new Uint8Array(cap * 2);      // (B2: what a splat belongs to and how bright it is, so that mapview.js can give it another colour)
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    function tile(o, l, f, A, B, c, k) { if (n === cap) { cap *= 2; const grow = (q, m) => { const w = new q.constructor(cap * m); w.set(q); return w; }; P = grow(P, 3); D = grow(D, 6); E = grow(E, 2); K = grow(K, 4); B2 = grow(B2, 2); } P.set(o, n * 3); P[n * 3] = o[0] > SIZE / 2 ? o[0] - SIZE : o[0]; D.set(l, n * 6); D.set(f, n * 6 + 3); E[n * 2] = A; E[n * 2 + 1] = B; for (let i = 0; i < 3; i++) K[n * 4 + i] = 255 * clamp(c[i] * k, 0, 1) + 0.5; K[n * 4 + 3] = 255; B2[n * 2] = c.of; B2[n * 2 + 1] = 255 * clamp(k, 0, 1) + 0.5; n++; }
    const dye = (of, ...c) => Object.assign(c, {of}), [MAIN, SIDE, KERB, WHITE] = [0, 1, 2, 3].map(of => dye(of, 0.92, 0.96, 1)), BLUE = dye(4, 0.36, 0.66, 1), GLASS = dye(5, 0.32, 0.8, 0.98), HOUSE = dye(6, 0.32, 0.8, 0.98), LOOK = {[TRUNK]: [MAIN, 1, 0.2], [LINK]: [SIDE, free ? 0.75 : 1, free ? 0.09 : 0.16], [FINE]: [KERB, free ? 0.5 : 0.8, free ? 0.05 : 0.08], [GRID]: [WHITE, 0.3, 0.05], [RING]: [WHITE, 0.6, 0.06], [ROUTE]: [BLUE, 1, 0.12], [TEXT]: [WHITE, 0.9, 0.04], [EDGE]: [GLASS, 1, 0.07]};
    for (let i = 0; i < segs.length; i += 14) { const a = segs.slice(i, i + 3), q = segs.slice(i + 4, i + 7); a[1] += segs[i + 12] * R; q[1] += segs[i + 13] * R; const v = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], l = hypot(...v), m = max(1, ceil(l / 9)), w = v.map(e => e / l), [c, k, wide] = LOOK[segs[i + 8]], f = abs(w[1]) > 0.9 ? [0, 0, 1] : (() => { const g = cross(w, cross([0, 1, 0], w)), t = hypot(...g); return g.map(e => e / t); })(); for (let e = 0; e < m; e++) tile([0, 1, 2].map(j => a[j] + v[j] * (e + 0.5) / m), w, f, l / m / 2, wide, c, k * (0.4 + 0.6 * segs[i + 9])); }
    for (let i = 0; i < dots.length; i += 7) { const [x, , z, w, , , up] = dots.subarray(i, i + 7), h = w / 2; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) tile([x + u * h, 0.05 + up * R, z + v * h], u ? [0, 0, 1] : [1, 0, 0], [0, 1, 0], h, 0.09, WHITE, 1); }
    for (let i = 0; i < boxes.length; i += 11) { const [x, y0, z, w, e, a, h, light, , , up] = boxes.subarray(i, i + 11), y = y0 + up * R, C = cos(a), S = sin(a), X = [C, 0, S], Z = [-S, 0, C], g = 0.12 + 0.5 * light; if (!free && h < 9 && low[i / 11]) { for (const [o, f, l, q] of [[w, X, Z, e], [-w, X, Z, e], [e, Z, X, w], [-e, Z, X, w]]) tile([x + f[0] * o, y + h, z + f[2] * o], l, [0, 1, 0], q, 0.07, HOUSE, 0.3 + 0.7 * light); continue; }      /* (a house is only the edge of its roof, or the streets would drown in points) */ for (const [o, f, l, q] of [[w, X, Z, e], [-w, X, Z, e], [e, Z, X, w], [-e, Z, X, w]]) { const m = max(1, ceil(h / 9)); for (let j = 0; j < m; j++) { const v = (j + 0.5) / m; tile([x + f[0] * o, y + h * v, z + f[2] * o], l, f.map(p => p * Math.sign(o)), q, h / m / 2, low[i / 11] ? HOUSE : GLASS, g * (0.45 + 0.55 * v)); } } tile([x, y + h, z], X, [0, 1, 0], w, e, low[i / 11] ? HOUSE : GLASS, g * 1.4); }
    const h = ceil(n / TW), t0 = new Float32Array(TW * h * 4), t1 = new Uint8Array(TW * h * 4), t2 = new Uint8Array(TW * h * 4), dyes = new Uint8Array(TW * h * 2), size = v => clamp(round((log(max(v, 1e-5)) + 10) * 16), 0, 255), to = new Uint32Array(n), r6 = dice(9); for (let i = 0; i < n; i++) to[i] = i; for (let i = n - 1; i > 0; i--) { const j = floor(r6() * (i + 1)), v = to[i]; to[i] = to[j]; to[j] = v; }
    for (let i = 0; i < n; i++) {
      const q = to[i] * 4, [lx, ly, lz, nx, ny, nz] = D.subarray(i * 6, i * 6 + 6), [mx, my, mz] = cross([nx, ny, nz], [lx, ly, lz]), tr = lx + my + nz; let qw, qx, qy, qz;
      t0[q] = P[i * 3]; t0[q + 1] = P[i * 3 + 1]; t0[q + 2] = P[i * 3 + 2]; t0[q + 3] = size(E[i * 2]) + 256 * size(E[i * 2 + 1]); t1[q] = size(0.004); for (let k = 0; k < 4; k++) t2[q + k] = K[i * 4 + k]; dyes[q / 2] = B2[i * 2]; dyes[q / 2 + 1] = B2[i * 2 + 1];
      if (tr > 0) { const s = sqrt(tr + 1) * 2; qw = s / 4; qx = (mz - ny) / s; qy = (nx - lz) / s; qz = (ly - mx) / s; } else if (lx > my && lx > nz) { const s = sqrt(1 + lx - my - nz) * 2; qw = (mz - ny) / s; qx = s / 4; qy = (mx + ly) / s; qz = (nx + lz) / s; } else if (my > nz) { const s = sqrt(1 + my - lx - nz) * 2; qw = (nx - lz) / s; qx = (mx + ly) / s; qy = s / 4; qz = (ny + mz) / s; } else { const s = sqrt(1 + nz - lx - my) * 2; qw = (ly - mx) / s; qx = (nx + lz) / s; qy = (ny + mz) / s; qz = s / 4; }
      if (abs(qz) > abs(qw)) [qx, qy, qz, qw] = [qy, -qx, qw, -qz];      // (turned half round on its face it looks the same, and only three of the four numbers are kept)
      if (qw < 0) { qx = -qx; qy = -qy; qz = -qz; } t1[q + 1] = round(qx * 127.5 + 127.5); t1[q + 2] = round(qy * 127.5 + 127.5); t1[q + 3] = round(qz * 127.5 + 127.5);
    }
    const EYE = 17, path = []; for (let i = 0; i <= 120; i++) { const z = -i * SIZE / 120; path.push([way(z), 0, z]); }
    return {n, h, t0, t1, t2, plots: Float32Array.from(plots), map: {size: SIZE, cells: CELLS, segs, dots, boxes, dyes, index, top: 235, land: {n: HN, cell: HC, h: heights, most: highest}, tops, roads: {from: Uint32Array.from([...roads[0], roads[2].length / 2]), main: Uint8Array.from(roads[1]), at: Float32Array.from(roads[2])}, ways: (ways || [Array.from({length: 221}, (_, i) => [way(-i * SIZE / 220), -i * SIZE / 220])]).map(p => Float32Array.from(p.flat()))}, cam: [way(0), EYE, 0], yaw: 0, pitch: -0.2, unit: 1.6, floorY: 0, skyAt: 9000, dry: true, whole: true, always: true, loop: {a: {x: way(0), y: 0, z: 0, yaw: 0}, b: {x: way(0), y: 0, z: -SIZE, yaw: 0}, way: path, hilly: true}};
  }

  function makeMap(progress = () => {}, how) {
    const small = matchMedia('(pointer:coarse)').matches, code = `const grown = ${SplatTide.growCity}, make = ${mapWorker}; onmessage = e => { try { const s = make(e.data.how, e.data.small, e.data.TW, (t, k) => postMessage({t, k}), grown); postMessage({s}, [s.t0, s.t1, s.t2, s.map.segs, s.map.dots, s.map.boxes, s.map.dyes, s.map.land.h].map(v => v.buffer)); } catch (x) { postMessage({bad: String(x && x.stack || x)}); } };`;
    const url = URL.createObjectURL(new Blob([code], {type: 'text/javascript'})), w = new Worker(url), no = m => new Error('The map couldn\'t be drawn: ' + (m || 'no memory'));
    return new Promise((yes, fail) => { w.onmessage = e => { const m = e.data; if (m.t) progress(m.t, m.k); else if (m.s) yes(m.s); else fail(no(m.bad)); }; w.onerror = e => fail(no(e.message)); w.postMessage({how: {...PLAN, ...how}, small, TW: SplatTide.makeStore(1).t0.length / 4}); }).finally(() => { w.terminate(); URL.revokeObjectURL(url); });
  }
  Object.assign(globalThis.SplatTide = globalThis.SplatTide || {}, {makeMap, mapWorker, MAP: PLAN});
})();
