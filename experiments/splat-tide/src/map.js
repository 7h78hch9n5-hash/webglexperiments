/* Splat Tide: a modern map, made entirely in code. Seen from above it is a drawing: thin white lines on black that spread out from hubs, thicker lines that run right through,
   and small square stations. Come down and it turns out to be a city: see-through towers rise out of it, with rings, routes and small labels between them. Nothing is loaded.

   It is an invented city that repeats every SIZE units both ways (one unit is about four metres; y up, the way leads along -z). mapWorker makes two things:
     map      lines, stations and boxes, a few numbers each, sorted into squares of ground: what mapview.js draws in Splats mode
     t0..t2   the same as splats, which Points mode turns into points like any other scene */
'use strict';
(() => {
  const PLAN = {seed: 7, lines: 1, towers: 1, blocks: 1};
  /* runs in a worker, so it uses nothing from outside. TW: the width of the store's pictures */
  function mapWorker(how, small, TW, tell) {
    const {sin, cos, sqrt, abs, min, max, floor, ceil, round, hypot, atan2, PI, exp, log} = Math, TAU = 2 * PI, SIZE = 600, CELLS = 6, CELL = SIZE / CELLS;
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t, mod = v => ((v % SIZE) + SIZE) % SIZE, near = v => v - SIZE * round(v / SIZE);
    const dice = s => { let a = (how.seed * 7919 + s * 104729) >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
    const w1 = TAU / SIZE;

    // ---------------------------------------------------------------- what everything ends up in
    const TRUNK = 0, LINK = 1, FINE = 2, GRID = 3, RING = 4, ROUTE = 5, TEXT = 6, EDGE = 7;
    const cells = Array.from({length: CELLS * CELLS}, () => ({main: [], fine: [], dots: [], boxes: [], low: []})), cellAt = (x, z) => cells[min(CELLS - 1, floor(mod(x) / CELL)) + CELLS * min(CELLS - 1, floor(mod(-z) / CELL))];
    // a piece of a line, from a to b (x, y, z), s0 and s1: how far along its line; light: how strong; id: 0..1, its line's own number; tower: the number of the tower it rises with (-1: none)
    function piece(a, b, s0, s1, kind, light, id, tower = -1) {
      const mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2, c = cellAt(mx, mz), dx = mod(mx) - mx, dz = -mod(-mz) - mz; (kind === FINE || kind === GRID ? c.fine : c.main).push([a[0] + dx, a[1], a[2] + dz, s0, b[0] + dx, b[1], b[2] + dz, s1, kind, light, id, tower]);
    }
    let lines = 0; const newId = () => { lines++; return (lines * 0.61803398875) % 1; };
    function line(pts, kind, light, id = newId(), tower = -1) { let s = 0; for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], l = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (l < 1e-4) continue; piece(a, b, s, s + l, kind, light, id, tower); s += l; } return s; }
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
    upright.forEach((f, k) => { const p = []; for (let i = 0; i <= 150; i++) { const z = -i * SIZE / 150; p.push([f(z), z]); } trunkIds.push(p); line(flat(p), TRUNK, 1); line(flat(p.map(([x, z]) => [x + 1.3, z])), LINK, 0.5); const n = 8 + floor(r0() * 3); for (let i = 0; i < n; i++) { const z = -(i + 0.2 + 0.6 * r0()) * SIZE / n; addHub(f(z), z, 1); } });
    across.forEach((f, k) => { const p = []; for (let i = 0; i <= 150; i++) { const x = i * SIZE / 150; p.push([x, f(x)]); } trunkIds.push(p); line(flat(p), TRUNK, 1); const n = 8; for (let i = 0; i < n; i++) { const x = (i + 0.2 + 0.6 * r0()) * SIZE / n; addHub(x, f(x), 1); } });
    // how built-up it is: some parts of the map stay nearly empty
    const full = (x, z) => clamp(0.62 + 0.34 * sin(w1 * x + ph[7]) * cos(w1 * z + ph[8]) + 0.3 * sin(2 * w1 * x + ph[9]) * sin(2 * w1 * z + ph[10]), 0.05, 1);
    for (let i = 0; i < 900; i++) { const x = r0() * SIZE, z = -r0() * SIZE; if (r0() < full(x, z) * 0.9 + 0.06) addHub(x, z, 0.25 + 0.55 * r0() * full(x, z)); }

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
    const box = (x, z, y, w, d, a, h, light, no, low, solid) => { const c = cellAt(x, z); (low ? c.low : c.boxes).push([mod(x), y, -mod(-z), w, d, a, h, light, no, solid]); if (!low) plots.push(towers.length, mod(x), -mod(-z), w, d, cos(a), sin(a), y, y + h); };
    function tower(x, z, w, d, h, light) {
      if (offWay(x, z) < 6.5 + max(w, d) || towers.some(t => { const l = hypot(near(t.x - x), near(t.z - z)); return l < 0.85 * (max(w, d) + max(t.w, t.d)); })) return null; const a = turnAt(x, z), no = r3(), t = {x, z, w, d, h, a, no, light}, C = cos(a), S = sin(a), at = (u, y, v) => [x + C * u - S * v, y, z + S * u + C * v]; towers.push(t);
      box(x, z, 0, w, d, a, h, light, no, 0, 0); const outline = (W, D, y0, y1, k) => { const q = [[-W, -D], [W, -D], [W, D], [-W, D]]; q.forEach(([u, v], i) => { const [e, f] = q[(i + 1) % 4]; line([at(u, y0, v), at(u, y1, v)], EDGE, k, no, no); line([at(u, y1, v), at(e, y1, f)], EDGE, k, no, no); }); }; outline(w, d, 0, h, 0.6 + 0.4 * light);
      const kind = r3(); if (kind < 0.55) { const g = 0.55 + 0.3 * r3(), k = h * (1.06 + 0.24 * r3()); box(x, z, 0, w * g, d * g, a, k, light * 0.9, no, 0, 0); outline(w * g, d * g, h, k, 0.9); if (r3() < 0.4) { const b = k * 1.12; box(x, z, k, w * g * 0.5, d * g * 0.5, a, b - k, light, no, 0, 0); outline(w * g * 0.5, d * g * 0.5, k, b, 0.9); } }
      else if (kind < 0.85) { const e = r3() < 0.5 ? 1 : -1, W = w * (0.4 + 0.3 * r3()), [X, , Z] = at(e * (w - W + 0.35), 0, 0); box(X, Z, 0, W, d + 0.35, a, h * (0.6 + 0.3 * r3()), light * 0.8, no, 0, 0); }
      box(x, z, 0, w * 0.3, d * 0.3, a, h * 0.97, light * 0.7, no, 0, 0);      // (the core, which shows through)
      return t;
    }
    const downtown = hubs.filter(h => h.w > 0.9 && offWay(h.x, h.z) < 60).concat(hubs.filter(h => h.w > 0.6 && offWay(h.x, h.z) >= 60)).filter((h, i) => i < 9 || i % 3 === 0).slice(0, 26);
    downtown.forEach((h, k) => { const top = 26 + 40 * r3(), R = 15 + 15 * r3(), many = round((k < 9 ? 34 : 22) * how.towers); for (let i = 0; i < many; i++) { const q = R * 1.7 * sqrt(r3()), a = r3() * TAU, x = h.x + cos(a) * q, z = h.z + sin(a) * q, g = exp(-q * q / R / R); tower(x, z, 1.5 + 2.6 * r3(), 1.5 + 2.6 * r3(), 4 + top * (0.25 + 0.75 * r3()) * (0.2 + 0.8 * g), 0.12 + 0.88 * r3() ** 2.6); } });
    for (let i = 0; i < 260 * how.towers; i++) { const x = r3() * SIZE, z = -r3() * SIZE; if (r3() < full(x, z)) tower(x, z, 1.2 + 1.8 * r3(), 1.2 + 1.8 * r3(), 5 + 24 * r3() * r3(), 0.1 + 0.6 * r3() ** 2); }
    // low houses, block by block, in some quarters
    const r4 = dice(5), quarters = hubs.filter((h, i) => i % 3 === 0 || h.w > 0.9).slice(0, round(34 * how.blocks)); const near2 = towers.map(t => t);
    for (const h of quarters) { const a = turnAt(h.x, h.z), C = cos(a), S = sin(a), X = h.x + (r4() - 0.5) * 44, Z = h.z + (r4() - 0.5) * 44, n = 3 + floor(3 * r4()), m = 3 + floor(3 * r4()); for (let i = -n; i <= n; i++) for (let j = -m; j <= m; j++) { if (r4() < 0.16) continue; const U = i * 8.4, V = j * 6.4; let parts = [[U - 3.5, V - 2.5, 7, 5]]; for (let q = 0; q < 5; q++) { const k = floor(r4() * parts.length), [u, v, w, d] = parts[k], e = 0.35 + 0.3 * r4(); if (max(w, d) < 1.6) continue; parts.splice(k, 1, ...(w > d ? [[u, v, w * e, d], [u + w * e, v, w * (1 - e), d]] : [[u, v, w, d * e], [u, v + d * e, w, d * (1 - e)]])); }
      for (const [u, v, w, d] of parts) { const x = X + C * (u + w / 2) - S * (v + d / 2), z = Z + S * (u + w / 2) + C * (v + d / 2); if (offWay(x, z) < 4.5 || r4() < 0.08) continue; let near_ = false; for (const t of near2) if (abs(near(t.x - x)) < 5 && abs(near(t.z - z)) < 5 && hypot(near(t.x - x), near(t.z - z)) < 0.8 * (max(t.w, t.d) + 1)) { near_ = true; break; } if (near_) continue; box(x, z, 0, w / 2 - 0.12, d / 2 - 0.12, a, 0.3 + 1.5 * r4() ** 2 + (r4() < 0.05 ? 3 * r4() : 0), 0.15 + 0.6 * r4(), r4(), 1, 0); } } }

    // ---------------------------------------------------------------- rings, routes and labels
    tell('Writing the labels…', 0.75);
    const r5 = dice(6), code = () => 'JKNRTVEAGM'[floor(r5() * 10)] + (1 + floor(r5() * 9)) + '-' + (1 + floor(r5() * 9)), digits = n => Array.from({length: n}, () => floor(r5() * 10)).join('');
    const tall = towers.filter(t => t.h > 16).sort((a, b) => offWay(a.x, a.z) - offWay(b.x, b.z)), marks = []; for (const t of tall) if (marks.length < 26 && !marks.some(m => hypot(near(m.x - t.x), near(m.z - t.z)) < 46)) marks.push(t);
    marks.forEach((t, i) => { const y = t.h * 1.3 + 1.2, {x, z, no} = t; ring(x, y, z, 2.6, 1, ROUTE, no); ring(x, y, z, 2.35, 0.5, ROUTE, no); const q = 0.9; line([[x - q, y, z - q], [x + q, y, z - q], [x + q, y, z + q], [x - q, y, z + q], [x - q, y, z - q]], TEXT, 1, 0, no);
      write(code(), [x - 11, y, z - 3.4], EAST, NORTH, 0.36, 1, no); write('ID ' + digits(2) + ' ' + digits(2), [x - 11, y, z - 6.4], EAST, NORTH, 0.17, 0.4, no); write(digits(3), [x - 5.4, y, z - 7.8], EAST, NORTH, 0.2, 0.35, no); ring(x, 0.02, z, 14 + 26 * r5(), 0.9, RING); if (r5() < 0.5) ring(x, 0.02, z, 46 + 20 * r5(), 0.5, RING);
      // a route from this marker over a bend to the next
      const n = marks.map(m => ({m, x: near(m.x - x), z: near(m.z - z)})).filter(e => e.m !== t).sort((a, b) => hypot(a.x, a.z) - hypot(b.x, b.z))[r5() < 0.6 ? 0 : 1]; if (n) { const l = hypot(n.x, n.z) || 1, Y = n.m.h * 1.3 + 1.2, e = r5() < 0.5 ? 1 : -1, bend = [x + n.x * 0.55 - n.z * 0.2 * e, min(y, Y) * 0.5, z + n.z * 0.55 + n.x * 0.2 * e], p = [[x + n.x / l * 2.6, y, z + n.z / l * 2.6], bend, [x + n.x * (1 - 2.6 / l), Y, z + n.z * (1 - 2.6 / l)]], id = newId(); let s = 0; for (let k = 0; k < 2; k++) { const a = p[k], b = p[k + 1], L = hypot(...a.map((v, i) => b[i] - v)), m = ceil(L / 8); for (let f = 0; f < m; f++) piece(a.map((v, i) => mix(v, b[i], f / m)), a.map((v, i) => mix(v, b[i], (f + 1) / m)), s + L * f / m, s + L * (f + 1) / m, ROUTE, 0.9, id, no); s += L; } } });
    hubs.forEach((h, i) => { if (h.w > 0.9 || i % 4 === 0) { write(code(), [h.x + 2.2, 0.03, h.z - 1.6], EAST, NORTH, h.w > 0.9 ? 0.32 : 0.22, 0.75); write(digits(4), [h.x + 2.2, 0.03, h.z - 0.3], EAST, NORTH, 0.12, 0.4); } if (i % 5 === 0) ring(h.x, 0.02, h.z, 9 + 30 * r5() ** 2, 0.7, RING); });
    // a measure up the side of some towers: ticks, and a number at each
    tall.filter((t, i) => i % 2 === 0).slice(0, 90).forEach(t => { const {x, z, w, d, a, no} = t, C = cos(a), S = sin(a), u = w + 0.9, v = d + 0.9, X = x + C * u - S * v, Z = z + S * u + C * v; line([[X, 0, Z], [X, t.h * 1.15, Z]], GRID, 1.4, no, no); for (let y = 3; y < t.h * 1.15; y += 4) { piece([X - 0.25, y, Z], [X + 0.25, y, Z], 0, 1, TEXT, 0.8, 0, no); write(digits(3), [X + 0.5, y - 0.3, Z], EAST, UP, 0.11, 0.8, no); } });

    // ---------------------------------------------------------------- packed square by square, each with its fine lines last: far away those are left out
    tell('Folding the map…', 0.85);
    const all = k => cells.reduce((n, c) => n + c[k].length, 0), segs = new Float32Array((all('main') + all('fine')) * 12), dots = new Float32Array(all('dots') * 6), boxes = new Float32Array((all('boxes') + all('low')) * 10), index = []; let s = 0, d = 0, b = 0;
    cells.forEach((c, i) => { const e = {x: (i % CELLS + 0.5) * CELL, z: -(floor(i / CELLS) + 0.5) * CELL, s, main: c.main.length, segs: c.main.length + c.fine.length, d, dots: c.dots.length, b, boxes: c.boxes.length, all: c.boxes.length + c.low.length}; for (const q of [...c.main, ...c.fine]) segs.set(q, s++ * 12); c.dots.sort((p, q) => p[4] - q[4]); for (const q of c.dots) dots.set(q, d++ * 6); for (const q of [...c.boxes, ...c.low]) boxes.set(q, b++ * 10); index.push(e); });

    // ---------------------------------------------------------------- the same as splats, for Points: every line a thin strip, every station four of them, every face of a box a few tiles
    let cap = 1 << 18, n = 0, P = new Float32Array(cap * 3), D = new Float32Array(cap * 6), E = new Float32Array(cap * 2), K = new Uint8Array(cap * 4);
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    function tile(o, l, f, A, B, c, k) { if (n === cap) { cap *= 2; const grow = (q, m) => { const w = new q.constructor(cap * m); w.set(q); return w; }; P = grow(P, 3); D = grow(D, 6); E = grow(E, 2); K = grow(K, 4); } P.set(o, n * 3); P[n * 3] = o[0] > SIZE / 2 ? o[0] - SIZE : o[0]; D.set(l, n * 6); D.set(f, n * 6 + 3); E[n * 2] = A; E[n * 2 + 1] = B; for (let i = 0; i < 3; i++) K[n * 4 + i] = 255 * clamp(c[i] * k, 0, 1) + 0.5; K[n * 4 + 3] = 255; n++; }
    const WHITE = [0.92, 0.96, 1], GLASS = [0.32, 0.8, 0.98], BLUE = [0.36, 0.66, 1], LOOK = {[TRUNK]: [WHITE, 1, 0.2], [LINK]: [WHITE, 0.75, 0.09], [FINE]: [WHITE, 0.5, 0.05], [GRID]: [WHITE, 0.3, 0.05], [RING]: [WHITE, 0.6, 0.06], [ROUTE]: [BLUE, 1, 0.12], [TEXT]: [WHITE, 0.9, 0.04], [EDGE]: [GLASS, 1, 0.07]};
    for (let i = 0; i < segs.length; i += 12) { const a = segs.subarray(i, i + 3), q = segs.subarray(i + 4, i + 7), v = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], l = hypot(...v), m = max(1, ceil(l / 9)), w = v.map(e => e / l), [c, k, wide] = LOOK[segs[i + 8]], f = abs(w[1]) > 0.9 ? [0, 0, 1] : (() => { const g = cross(w, cross([0, 1, 0], w)), t = hypot(...g); return g.map(e => e / t); })(); for (let e = 0; e < m; e++) tile([0, 1, 2].map(j => a[j] + v[j] * (e + 0.5) / m), w, f, l / m / 2, wide, c, k * (0.4 + 0.6 * segs[i + 9])); }
    for (let i = 0; i < dots.length; i += 6) { const [x, , z, w] = dots.subarray(i, i + 6), h = w / 2; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) tile([x + u * h, 0.05, z + v * h], u ? [0, 0, 1] : [1, 0, 0], [0, 1, 0], h, 0.09, WHITE, 1); }
    for (let i = 0; i < boxes.length; i += 10) { const [x, y, z, w, e, a, h, light] = boxes.subarray(i, i + 10), C = cos(a), S = sin(a), X = [C, 0, S], Z = [-S, 0, C], g = 0.12 + 0.5 * light; for (const [o, f, l, q] of [[w, X, Z, e], [-w, X, Z, e], [e, Z, X, w], [-e, Z, X, w]]) { const m = max(1, ceil(h / 9)); for (let j = 0; j < m; j++) { const v = (j + 0.5) / m; tile([x + f[0] * o, y + h * v, z + f[2] * o], l, f.map(p => p * Math.sign(o)), q, h / m / 2, GLASS, g * (0.45 + 0.55 * v)); } } tile([x, y + h, z], X, [0, 1, 0], w, e, GLASS, g * 1.4); }
    const h = ceil(n / TW), t0 = new Float32Array(TW * h * 4), t1 = new Uint8Array(TW * h * 4), t2 = new Uint8Array(TW * h * 4), size = v => clamp(round((log(max(v, 1e-5)) + 10) * 16), 0, 255), to = new Uint32Array(n), r6 = dice(9); for (let i = 0; i < n; i++) to[i] = i; for (let i = n - 1; i > 0; i--) { const j = floor(r6() * (i + 1)), v = to[i]; to[i] = to[j]; to[j] = v; }
    for (let i = 0; i < n; i++) {
      const q = to[i] * 4, [lx, ly, lz, nx, ny, nz] = D.subarray(i * 6, i * 6 + 6), [mx, my, mz] = cross([nx, ny, nz], [lx, ly, lz]), tr = lx + my + nz; let qw, qx, qy, qz;
      t0[q] = P[i * 3]; t0[q + 1] = P[i * 3 + 1]; t0[q + 2] = P[i * 3 + 2]; t0[q + 3] = size(E[i * 2]) + 256 * size(E[i * 2 + 1]); t1[q] = size(0.004); for (let k = 0; k < 4; k++) t2[q + k] = K[i * 4 + k];
      if (tr > 0) { const s = sqrt(tr + 1) * 2; qw = s / 4; qx = (mz - ny) / s; qy = (nx - lz) / s; qz = (ly - mx) / s; } else if (lx > my && lx > nz) { const s = sqrt(1 + lx - my - nz) * 2; qw = (mz - ny) / s; qx = s / 4; qy = (mx + ly) / s; qz = (nx + lz) / s; } else if (my > nz) { const s = sqrt(1 + my - lx - nz) * 2; qw = (nx - lz) / s; qx = (mx + ly) / s; qy = s / 4; qz = (ny + mz) / s; } else { const s = sqrt(1 + nz - lx - my) * 2; qw = (ly - mx) / s; qx = (nx + lz) / s; qy = (ny + mz) / s; qz = s / 4; }
      if (abs(qz) > abs(qw)) [qx, qy, qz, qw] = [qy, -qx, qw, -qz];      // (turned half round on its face it looks the same, and only three of the four numbers are kept)
      if (qw < 0) { qx = -qx; qy = -qy; qz = -qz; } t1[q + 1] = round(qx * 127.5 + 127.5); t1[q + 2] = round(qy * 127.5 + 127.5); t1[q + 3] = round(qz * 127.5 + 127.5);
    }
    const EYE = 17, path = []; for (let i = 0; i <= 120; i++) { const z = -i * SIZE / 120; path.push([way(z), 0, z]); }
    return {n, h, t0, t1, t2, plots: Float32Array.from(plots), map: {size: SIZE, cells: CELLS, segs, dots, boxes, index, top: 235}, cam: [way(0), EYE, 0], yaw: 0, pitch: -0.2, unit: 1.6, floorY: 0, skyAt: 9000, dry: true, whole: true, always: true, loop: {a: {x: way(0), y: 0, z: 0, yaw: 0}, b: {x: way(0), y: 0, z: -SIZE, yaw: 0}, way: path, hilly: true}};
  }

  function makeMap(progress = () => {}, how) {
    const small = matchMedia('(pointer:coarse)').matches, code = `const make = ${mapWorker}; onmessage = e => { try { const s = make(e.data.how, e.data.small, e.data.TW, (t, k) => postMessage({t, k})); postMessage({s}, [s.t0, s.t1, s.t2, s.map.segs, s.map.dots, s.map.boxes].map(v => v.buffer)); } catch (x) { postMessage({bad: String(x && x.stack || x)}); } };`;
    const url = URL.createObjectURL(new Blob([code], {type: 'text/javascript'})), w = new Worker(url), no = m => new Error('The map couldn\'t be drawn: ' + (m || 'no memory'));
    return new Promise((yes, fail) => { w.onmessage = e => { const m = e.data; if (m.t) progress(m.t, m.k); else if (m.s) yes(m.s); else fail(no(m.bad)); }; w.onerror = e => fail(no(e.message)); w.postMessage({how: {...PLAN, ...how}, small, TW: SplatTide.makeStore(1).t0.length / 4}); }).finally(() => { w.terminate(); URL.revokeObjectURL(url); });
  }
  Object.assign(globalThis.SplatTide = globalThis.SplatTide || {}, {makeMap, mapWorker, MAP: PLAN});
})();
