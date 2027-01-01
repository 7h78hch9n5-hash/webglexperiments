/* Splat Tide: the grown city, the plan the modern map (map.js) opens with. The City grid plan is one grid, bent as a whole, so it says everything at the first look. A real city is many small grids that were laid
   out at different times and met: that is what this does. From large to small:
     regions    the sea with its harbour, hills, an airfield, parks: what no grid could cover
     towns      each with a grid of its own angle; where two meet, streets end on a border road. Most share one angle, as in Los Angeles, so the odd ones stand out
     freeways   they repeat with the map, curve through everything and join in interchanges. Long boulevards and a railway cut aslant through the grids
     patches    what lies between a town's main streets is cut again, each part with its own spacing, direction and gaps: long thin blocks, wide ones, curling lanes, yards that stay nearly empty
     blocks     houses in rows, lots of all sizes in the middle of town, parking
   Runs inside map.js's worker, so it uses nothing from outside: t is the toolbox mapWorker hands over. */
'use strict';
(() => {
  function growCity(t, how) {      // gives back what map.js asks for: the freeways, which repeat with the map (ways)
    const {sin, cos, sqrt, abs, min, max, floor, ceil, round, hypot, atan2, sign, PI, exp} = Math, TAU = 2 * PI, {SIZE, dice, line, newId, way, box, tower, station, hubs, write, near, mod, TRUNK, LINK, FINE} = t, w1 = TAU / SIZE;
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, ease = k => k * k * (3 - 2 * k), step = (a, b, v) => ease(clamp((v - a) / (b - a), 0, 1));
    const r0 = dice(21), r = dice(22), rh = dice(23), pick = (l, d = r) => l[floor(d() * l.length)], among = (a, b, d = r) => a + (b - a) * d(), dense = sqrt(how.lines), side = r0() < 0.5 ? -1 : 1;      // (side: whether the sea is on the left or the right)
    const land = pts => pts.map(([x, z]) => [x, 0, z]), quiet = () => 2 + newId();      // (numbers from 2 on: no light runs along these)
    // soft noise that repeats with the map, -1..1; n: how many hills of it across the map
    const noises = new Map(), noise = (x, z, n, salt) => { const key = n * 100 + salt; let g = noises.get(key); if (!g) { const q = dice(500 + key); g = Float32Array.from({length: n * n}, () => q() * 2 - 1); noises.set(key, g); } const u = mod(x) / SIZE * n, v = mod(z) / SIZE * n, i = floor(u), j = floor(v), a = ease(u - i), b = ease(v - j), at = (i, j) => g[i % n + n * (j % n)]; return mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b); };

    // ---------------------------------------------------------------- regions: some round shapes run together, their edge pushed about by noise. off: how far outside, about; below 0 inside
    const spread = (salt, wild, ...parts) => { const l = parts.map(([x, z, a, b, turn]) => ({x: mod(side * x), z: -mod(-z), a, b, C: cos(side * turn), S: sin(side * turn)})), big = max(...l.map(e => max(e.a, e.b))) * 1.2 + 30;
      return {l, big, wide(x, z, far = 45) { let d = far; for (const e of l) { const dx = near(x - e.x), dz = near(z - e.z), u = e.C * dx + e.S * dz, v = -e.S * dx + e.C * dz, k = hypot(u / e.a, v / e.b); d = min(d, k < 1e-6 ? -min(e.a, e.b) : k * (k - 1) / hypot(u / e.a / e.a, v / e.b / e.b)); } return d; },      // (the same without the noise)
        off(x, z) { let d = 99, any = false; for (const e of l) { const dx = near(x - e.x), dz = near(z - e.z); if (abs(dx) > big + 20 || abs(dz) > big + 20) continue; any = true; const u = e.C * dx + e.S * dz, v = -e.S * dx + e.C * dz, k = hypot(u / e.a, v / e.b), q = k < 1e-6 ? -min(e.a, e.b) : k * (k - 1) / hypot(u / e.a / e.a, v / e.b / e.b), m = clamp(0.5 + (d - q) / 24, 0, 1); d = mix(d, q, m) - 12 * m * (1 - m); } if (!any || d > 60) return 99; return d + wild * (17 * noise(x, z, 9, salt) + 8 * noise(x, z, 21, salt + 1) + 3 * noise(x, z, 50, salt + 2)); }}; };
    const sea = spread(40, 1.7, [285, -300, 96, 128, 0.3], [205, -372, 74, 22, 0.35], [330, -415, 70, 74, 0], [172, -238, 40, 15, -0.7]), hills = [spread(44, 1.1, [205, -600, 62, 40, 0.5], [268, -655, 50, 44, 0], [160, -665, 34, 30, 0]), spread(48, 1.1, [-215, -120, 62, 40, -0.5], [-170, -175, 36, 34, 0])];
    // the line on which a region is `level` far outside: found square by square, then joined up
    function shore(g, level, light, kind, id, may) {
      const S = 3, ends = new Map(), done = new Set(), e0 = g.l[0], x0 = e0.x - g.big * 1.6, z0 = e0.z - g.big * 1.6, n = ceil(g.big * 3.2 / S), F = new Float32Array((n + 1) * (n + 1)); for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) F[i + j * (n + 1)] = g.off(x0 + i * S, z0 + j * S) - level;
      const f = (i, j) => F[i + j * (n + 1)], link = (a, b) => { for (const [p, q] of [[a, b], [b, a]]) { if (!ends.has(p.key)) ends.set(p.key, {p, to: []}); ends.get(p.key).to.push(q); } }, cut = (i, j, k, l) => { const a = f(i, j), b = f(k, l), t = a / (a - b); return {key: i + ',' + j + ',' + k + ',' + l, at: [x0 + mix(i, k, t) * S, z0 + mix(j, l, t) * S]}; };
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const c = []; if (f(i, j) < 0 !== f(i + 1, j) < 0) c.push(cut(i, j, i + 1, j)); if (f(i + 1, j) < 0 !== f(i + 1, j + 1) < 0) c.push(cut(i + 1, j, i + 1, j + 1)); if (f(i, j + 1) < 0 !== f(i + 1, j + 1) < 0) c.push(cut(i, j + 1, i + 1, j + 1)); if (f(i, j) < 0 !== f(i, j + 1) < 0) c.push(cut(i, j, i, j + 1)); for (let k = 0; k + 1 < c.length; k += 2) link(c[k], c[k + 1]); }
      const all = []; for (const [k0, e] of ends) { if (done.has(k0)) continue; const p = []; let at = e; while (at && !done.has(at.p.key)) { done.add(at.p.key); p.push(at.p.at); at = at.to.map(q => ends.get(q.key)).find(q => !done.has(q.p.key)); } if (e.to.some(q => q.key !== k0) && p.length > 6) p.push(p[0]); if (p.length > 6) { all.push(p); if (light) runs(p, may || (() => true), kind, light, id || quiet()); } } return all;
    }
    const field = {x: mod(side * 158), z: -92, a: 58, b: 21, turn: side * 0.12}; field.C = cos(field.turn); field.S = sin(field.turn); field.off = (x, z) => { const dx = near(x - field.x), dz = near(z - field.z); return max(abs(field.C * dx + field.S * dz) - field.a, abs(-field.S * dx + field.C * dz) - field.b); }; field.at = (u, v) => [field.x + field.C * u - field.S * v, field.z + field.S * u + field.C * v];
    // parks lie square in the grid round them (their angle comes when the towns are there)
    const greens = [[-64, -486, 17, 34], [84, -752, 26, 12], [-300, -640, 30, 17], [-318, -335, 14, 22], [128, -840, 16, 16], [-120, -300, 12, 9]].map(([x, z, a, b]) => ({x: mod(side * x), z: -mod(-z), a, b, C: 1, S: 0, off(x, z) { const dx = near(x - this.x), dz = near(z - this.z); return max(abs(this.C * dx + this.S * dz) - a, abs(-this.S * dx + this.C * dz) - b); }, at(u, v) { return [this.x + this.C * u - this.S * v, this.z + this.S * u + this.C * v]; }}));
    const regions = [sea, ...hills, ...greens, field];

    // ---------------------------------------------------------------- long roads, kept in squares of ground so that it is quick to ask how far off the nearest one is
    const NC = 60, CS = SIZE / NC, REACH = 14, near_ = Array.from({length: NC * NC}, () => []);
    const keep = (pts, wide, what) => { for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], w = typeof wide === 'function' ? wide(i / (pts.length - 1)) : wide, i0 = floor((min(a[0], b[0]) - REACH) / CS), i1 = floor((max(a[0], b[0]) + REACH) / CS), j0 = floor((min(a[1], b[1]) - REACH) / CS), j1 = floor((max(a[1], b[1]) + REACH) / CS); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) near_[((i % NC) + NC) % NC + NC * (((j % NC) + NC) % NC)].push([a[0], a[1], b[0] - a[0], b[1] - a[1], w, what]); } };
    // how far to the edge of the nearest road of these kinds (bits)
    const BIG = 1, WATER = 2, SLANT = 4, RAIL = 8, KNOT = 16;
    function room(x, z, kinds) { let d = 99; for (const [ax, az, dx, dz, w, what] of near_[floor(mod(x) / CS) % NC + NC * (floor(mod(z) / CS) % NC)]) { if (!(what & kinds)) continue; const px = near(x - ax), pz = near(z - az), k = clamp((px * dx + pz * dz) / (dx * dx + dz * dz || 1e-9), 0, 1); d = min(d, hypot(px - k * dx, pz - k * dz) - w); } return d; }
    const beside = (p, o) => p.map((q, i) => { const a = p[max(0, i - 1)], b = p[min(p.length - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1, w = typeof o === 'function' ? o(i / (p.length - 1)) : o; return [q[0] - (b[1] - a[1]) / l * w, q[1] + (b[0] - a[0]) / l * w]; });
    // a line in runs, only where it may be
    const runs = (p, may, kind, light, id = newId()) => { let q = []; const end = () => { if (q.length > 1) line(land(q), kind, light, id); q = []; }; for (const e of p) if (may(e[0], e[1])) q.push(e); else end(); end(); };

    const ph = Array.from({length: 16}, () => r0() * TAU), N = 220, loop = f => Array.from({length: N + 1}, (_, i) => f(i / N));
    const free = [
      loop(k => [way(-k * SIZE), -k * SIZE]),
      loop(k => { const z = -k * SIZE; return [side * (-352 + 44 * sin(w1 * z + ph[1]) + 17 * sin(2 * w1 * z + ph[2]) + 6 * sin(5 * w1 * z + ph[3])), z]; }),
      loop(k => { const x = k * SIZE; return [x, -22 + 26 * sin(w1 * x + ph[4]) + 12 * sin(3 * w1 * x + ph[5])]; }),
      loop(k => { const x = k * SIZE; return [x, -572 + 24 * sin(w1 * x + ph[6]) + 14 * sin(2 * w1 * x + ph[7]) + 5 * sin(5 * w1 * x + ph[0])]; }),
      loop(k => { const s = k * SIZE, e = 40 * sin(w1 * s + ph[8]) + 15 * sin(3 * w1 * s + ph[9]); return [-side * (s - 165) + side * e * 0.7, -s - e * 0.7]; })];
    free.forEach(p => keep(p, 1.6, BIG));
    // the river: a straight-sided channel, into the sea on one side of the map and out of it on the other
    const RW = 3.4, river = loop(k => { const z = -k * SIZE; return [side * (-396 + 40 * sin(w1 * z + ph[1] + 0.5) + 13 * sin(3 * w1 * z + ph[11])), z]; }); keep(river, RW + 1.2, WATER);
    /* the lie of the land, in units above the water: rolling everywhere, ridges where the hills are, down to nothing at the sea, the airfield and in the valley of the river. Along the freeway you fly over it
       stays gentle, so that hills stand to both sides of you and not in your way */
    t.raise((x, z) => { const flat = step(0, 45, sea.wide(x, z)) * step(1, 14, sea.off(x, z)) * step(2, 40, field.off(x, z)), v = step(6, 46, abs(near(x - side * (-396 + 40 * sin(w1 * z + ph[1] + 0.5) + 13 * sin(3 * w1 * z + ph[11]))))), w = step(9, 62, abs(near(x - way(z))));
      if (flat < 1e-4) return 0; let h = (30 * (0.5 + 0.5 * noise(x, z, 5, 60)) ** 1.6 + 13 * (0.5 + 0.5 * noise(x, z, 11, 61)) ** 1.6 + 2.5 * (1 + noise(x, z, 24, 62))) * (0.1 + 0.9 * v) * (0.3 + 0.7 * w); for (const g of hills) { const k = step(42, -40, g.wide(x, z)); if (k > 0) h += k * (18 + 30 * (1 - sqrt(noise(x, z, 13, 63) ** 2 + 0.01)) ** 2 + 9 * noise(x, z, 27, 64)) * (0.25 + 0.75 * w); } return max(0, h) * flat; });
    // boulevards older than the grids, and the railway with its yard
    const ray = (x, z, a, l, bend) => { const p = []; let u = x, v = z; const n = ceil(l / 4); for (let i = 0; i <= n; i++) { p.push([u, v]); const b = a + bend * sin(i / n * PI * 1.3); u += cos(b) * 4; v += sin(b) * 4; } return p; };
    // (each goes on, both ways, until it comes to a freeway or the sea)
    const reach = (x, z, a, bend) => { const go = (h, e) => { const p = [[x, z]]; let u = x, v = z; for (let i = 0; i < 160; i++) { const b = h + e * bend * sin(i / 45); u += cos(b) * 4; v += sin(b) * 4; p.push([u, v]); if (i > 2 && room(u, v, BIG) < 0 || sea.off(u, v) < 0) break; } return p; }; return go(a + PI, -1).reverse().slice(0, -1).concat(go(a, 1)); };
    const slants = [reach(side * 85, -395, side * 0.55, 0.16), reach(-side * 90, -760, -side * 0.72, -0.2), reach(-side * 230, -640, side * 0.3, 0.2), reach(-side * 110, -300, -PI / 2 + side * 0.32, 0.12), reach(side * 390, -720, -PI / 2 - side * 0.6, 0.2)];
    slants.forEach(p => keep(p, 0.8, SLANT));
    const rail = ray(-side * 60, -860, side > 0 ? PI - 0.12 : 0.12, 250, 0.3).concat(), rail2 = ray(...rail[rail.length - 1], side > 0 ? PI / 2 + 0.75 : PI / 2 - 0.75, 420, 0.35), rails = rail.concat(rail2.slice(1)), yard = k => 8.5 * exp(-(((k - 0.57) / 0.12) ** 2)) + 5 * exp(-(((k - 0.16) / 0.07) ** 2)); keep(rails, k => 0.9 + yard(k), RAIL);

    // ---------------------------------------------------------------- towns: whatever lies nearest to a middle. Those marked `base` share one grid
    const mids = []; for (let tries = 0; mids.length < 26 && tries < 4000; tries++) { const x = r0() * SIZE, z = -r0() * SIZE; if (mids.every(m => hypot(near(m.x - x), near(m.z - z)) > 118)) mids.push({x, z, base: r0() < 0.5}); }
    const towns = [{id: 0, x: 0, z: 0, a: 0, C: 1, S: 0, base: true}]; let last = 0; mids.forEach(m => { if (m.base) { m.id = 0; return; } let a; do a = pick([-0.66, -0.42, -0.24, 0.2, 0.34, 0.55, 0.78], r0) + among(-0.05, 0.05, r0); while (abs(a - last) < 0.2); last = a; m.id = towns.length; towns.push({id: m.id, x: m.x, z: m.z, a, C: cos(a), S: sin(a), bend: r0() < 0.45 ? among(5, 15, r0) * pick([-1, 1], r0) : 0, long: among(110, 190, r0), ph: r0() * TAU}); });
    for (const g of greens) { let m = null, d = 1e9; for (const q of mids) { const l = hypot(near(q.x - g.x), near(q.z - g.z)); if (l < d) { d = l; m = q; } } g.C = towns[m.id].C; g.S = towns[m.id].S; }
    let edge = 0;      // (after townAt: how far from there to the next town)
    const townAt = (x, z) => { let a = 1e9, b = 1e9, m = null, n = null; for (const q of mids) { const dx = near(q.x - x), dz = near(q.z - z), d = dx * dx + dz * dz; if (d < a) { b = a; n = m; a = d; m = q; } else if (d < b) { b = d; n = q; } } edge = 99; if (m.id !== n.id) edge = (b - a) / 2 / hypot(near(m.x - n.x), near(m.z - n.z)); else for (const q of mids) if (q.id !== m.id) { const d = (near(q.x - x) ** 2 + near(q.z - z) ** 2 - a) / 2 / hypot(near(m.x - q.x), near(m.z - q.z)); if (d < edge) edge = d; } return m.id; };
    const inTown = (no, x, z, more = 0) => { for (const g of regions) if (g.off(x, z) < 1.6 + more) return false; return townAt(x, z) === no && edge >= more; };
    // from a town's own paper (u, v) to the ground
    const put = (T, u, v) => { if (T.base) return [u + 5 * sin(w1 * v + ph[12]) + 2.5 * sin(2 * w1 * v + ph[13]), v + 6 * sin(w1 * u + ph[14]) + 2 * sin(3 * w1 * u + ph[15])]; const e = u + T.bend * sin(v / T.long * TAU * 0.5 + T.ph); return [T.x + T.C * e - T.S * v, T.z + T.S * e + T.C * v]; };
    const lie = (T, u, v) => { const o = put(T, u, v), p = put(T, u + 0.5, v), q = put(T, u, v + 0.5); return {x: o[0], z: o[1], a: atan2(p[1] - o[1], p[0] - o[0]), up: atan2(q[1] - o[1], q[0] - o[0])}; };

    /* a street on a town's paper from a to b, drawn wherever `may` says so; its ends are found to a hair, so that streets really end at the road they meet */
    function street(T, a, b, kind, light, may, id = newId(), met) {
      const l = hypot(b[0] - a[0], b[1] - a[1]), n = max(1, ceil(l / 2.4)), at = k => put(T, mix(a[0], b[0], k), mix(a[1], b[1], k)), every = max(1, floor((T.bend ? 7 : 14) / 2.4)); let q = [], was = false, k0 = 0;
      const cut = (i, o) => { for (let e = 0; e < 7; e++) { const m = (i + o) / 2; if (may(...at(m))) i = m; else o = m; } return at(i); };
      for (let i = 0; i <= n; i++) { const k = i / n, p = at(k), ok = may(...p); if (met && ok) met(p, a, b); if (ok && !was) q = [i ? cut(k, k0) : p]; if (ok && was && (i % every === 0 || i === n)) q.push(p); if (!ok && was) q.push(cut(k0, k)); if ((!ok && was || ok && i === n) && q.length > 1) { const e = q[q.length - 1], f = q[0]; if (hypot(e[0] - f[0], e[1] - f[1]) > 1.6) line(land(q), kind, light, id); q = []; } was = ok; k0 = k; }
    }

    // ---------------------------------------------------------------- how built-up it is, and where the towers stand
    const middles = [{x: -30, z: -205, r: 34, h: 58}, {x: 30, z: -420, r: 40, h: 46}, {x: -20, z: -615, r: 46, h: 62}, {x: 34, z: -835, r: 34, h: 40}, {x: -190, z: -300, r: 34, h: 42}, {x: -260, z: -545, r: 36, h: 38}, {x: 120, z: -560, r: 30, h: 34}, {x: 375, z: -700, r: 36, h: 34}].map(m => ({...m, x: side * m.x + among(-12, 12, r0), z: m.z + among(-14, 14, r0)}));
    const busy = (x, z) => { let k = 0, h = 0; for (const m of middles) { const g = exp(-(near(x - m.x) ** 2 + near(z - m.z) ** 2) / (m.r * m.r)); k = max(k, g); h = max(h, g * m.h); } return [k, h]; };
    const clear = (x, z, m) => room(x, z, 31) > m;

    // ---------------------------------------------------------------- blocks
    const houseAt = (T, u, v, w, d, light, h) => { const q = lie(T, u, v); if (!inTown(T.id, q.x, q.z, 0.7 + min(w, d)) || !clear(q.x, q.z, 0.8 + min(w, d))) return; box(q.x, q.z, 0, w, d, q.a, h, light, r(), 1, 0); };
    function lots(T, u0, v0, u1, v1, grain, tone) {
      const todo = [[u0, v0, u1, v1]];
      while (todo.length) { const [a, c, b, d] = todo.pop(), w = b - a, l = d - c, big = max(w, l); if (big > grain * (1.2 + 0.6 * r())) { const k = among(0.34, 0.66); if (w > l) todo.push([a, c, a + w * k, d], [a + w * k, c, b, d]); else todo.push([a, c, b, c + l * k], [a, c + l * k, b, d]); continue; }
        if (min(w, l) < 0.8 || r() < 0.06 || r() > how.blocks * 2) continue; const u = (a + b) / 2, v = (c + d) / 2, q = lie(T, u, v), W = w / 2 - 0.2, D = l / 2 - 0.2, [g, top] = busy(q.x, q.z); if (min(W, D) < 0.3) continue;
        if (min(W, D) > 1.15 && r() < (0.02 + 0.5 * g * g) * how.towers) { if (inTown(T.id, q.x, q.z, 0.8 + max(W, D)) && clear(q.x, q.z, 1 + max(W, D))) tower(q.x, q.z, W * 0.94, D * 0.94, 7 + 5 * r() + top * (0.22 + 0.78 * r() ** 1.4), 0.12 + 0.88 * r() ** 2.6, q.a); continue; }
        houseAt(T, u, v, W, D, (0.2 + 0.55 * r()) * tone, 0.7 + 1.6 * r() + g * 7 * r()); }
    }
    // houses side by side along the longer sides of a block
    function rowsOf(T, u0, v0, u1, v1, tone) {
      const flat = u1 - u0 > v1 - v0, L = flat ? u1 - u0 : v1 - v0, W = flat ? v1 - v0 : u1 - u0, n = W < 4.6 ? 1 : 2, deep = W / n; if (W < 1.3) return;
      for (let k = 0; k < n; k++) { let s = 0.1; const lot = among(2.5, 4.4); while (s < L - 1) { const e = min(L - s, lot * among(0.7, 1.4)), D = deep * among(0.32, 0.44), at = (k + (n === 1 ? among(0.4, 0.6) : k ? 0.58 : 0.42)) * deep, W2 = e / 2 - among(0.14, 0.34); if (W2 > 0.4 && r() > 0.09 && r() < how.blocks * 2) { const p = s + e / 2; if (flat) houseAt(T, u0 + p, v0 + at, W2, D, (0.16 + 0.5 * r()) * tone, 0.6 + 1.1 * r()); else houseAt(T, u0 + at, v0 + p, D, W2, (0.16 + 0.5 * r()) * tone, 0.6 + 1.1 * r()); } s += e; } }
    }
    const fits = (T, more) => (x, z) => inTown(T.id, x, z, more) && clear(x, z, more);
    // parking: short strokes close together
    function parking(T, u0, v0, u1, v1) { const may = fits(T, 0.6), id = quiet(); if (min(u1 - u0, v1 - v0) < 3) return; const flat = r() < 0.5, [a, b, c, d] = flat ? [u0, u1, v0, v1] : [v0, v1, u0, u1], p = (s, q) => flat ? [s, q] : [q, s]; for (let q = c + 0.6; q < d - 1; q += 2.1) street(T, p(a + 0.5, q), p(b - 0.5, q), FINE, 0.55, may, id); street(T, p(a + 0.5, c + 0.6), p(a + 0.5, d - 1), FINE, 0.55, may, id); }
    function block(T, u0, v0, u1, v1, tone, wide) {
      const e = 0.62, a = u0 + e, b = u1 - e, c = v0 + e, d = v1 - e, w = b - a, l = d - c; if (min(w, l) < 1) return; const m = put(T, (u0 + u1) / 2, (v0 + v1) / 2), [g] = busy(...m);
      if (g > 0.3 || wide) { const may = fits(T, 0.4); if (min(w, l) > 5) { const id = quiet(); [[[a, c], [b, c]], [[b, c], [b, d]], [[b, d], [a, d]], [[a, d], [a, c]]].forEach(([p, q]) => street(T, p, q, FINE, 0.5, may, id)); } if (wide && r() < 0.16) { parking(T, a, c, mix(a, b, 0.6), d); lots(T, mix(a, b, 0.65), c, b, d, 7, tone); } else lots(T, a, c, b, d, g > 0.3 ? 4.6 : wide === 2 ? 9 : 5.6, tone); return; }
      const k = r(); if (k < 0.03) return; if (k < 0.055) { parking(T, a, c, b, d); return; } if (k < 0.1) { lots(T, a, c, b, d, 6, tone); return; } rowsOf(T, a, c, b, d, tone);
    }

    // ---------------------------------------------------------------- patches
    // streets side by side, `gap` apart, joined here and there by short ones: in line with each other (tidy 1) or each strip for itself
    function strips(T, [u0, v0, u1, v1], up, gap, cross, tidy, light, wide) {
      const W = up ? u1 - u0 : v1 - v0, L = up ? v1 - v0 : u1 - u0, p0 = up ? u0 : v0, q0 = up ? v0 : u0, at = (p, q) => up ? [p0 + p, q0 + q] : [q0 + q, p0 + p], may = fits(T, 0), m = max(1, round(W / gap)), n = max(1, round(L / cross)), tone = among(0.7, 1.35), lines = [0]; for (let i = 1; i < m; i++) if (r() > 0.07) lines.push((i + among(-0.07, 0.07)) * W / m); lines.push(W);
      const cuts = Array.from({length: n - 1}, (_, j) => (j + 1 + among(-0.16, 0.16)) * L / n), id = newId();
      for (let i = 1; i + 1 < lines.length; i++) { const k = r(), p = lines[i], c = k < 0.12 && cuts.length ? pick(cuts) : among(0.3, 0.7) * L; if (k < 0.07) street(T, at(p, 0), at(p, c), LINK, light, may); else if (k < 0.13) street(T, at(p, c), at(p, L), LINK, light, may); else if (k < 0.18) { street(T, at(p, 0), at(p, c - 1.6), LINK, light, may); street(T, at(p, c + 1.6), at(p, L), LINK, light, may); } else street(T, at(p, 0), at(p, L), LINK, light, may); }
      for (let i = 0; i + 1 < lines.length; i++) { const a = lines[i], b = lines[i + 1], own = r() < tidy ? cuts.filter(() => r() < 0.94) : cuts.map(c => c + among(-0.42, 0.42) * L / n).filter(() => r() < 0.72); let s = 0; for (const c of [...own, L]) { if (c - s < 3) continue; if (c < L) street(T, at(a, c), at(b, c), LINK, light * 0.9, may, id); const [x, y] = at(a, s), [z, w] = at(b, c); block(T, x, y, z, w, tone, wide); s = c; } }
    }
    /* lanes that wander: each follows a slow drift and stops, joined on, where it comes near another. In a patch of a town (on its paper), or in the hills (straight on the ground) */
    function wander(may, way2, seeds, apart, reach, light, on, house, stubs) {
      const Q = apart / 2, held = new Map(), key = (x, z) => floor(x / Q) + '/' + floor(z / Q), close = (x, z, d, no) => { let best = null, D = d; const n = ceil(d / Q), i = floor(x / Q), j = floor(z / Q); for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (const e of held.get((i + a) + '/' + (j + b)) || []) { if (e[2] === no) continue; const l = hypot(e[0] - x, e[1] - z); if (l < D) { D = l; best = e; } } return best; }; let no = 0;
      const hold = (p, no) => p.forEach(([x, z]) => { const k = key(x, z); if (!held.has(k)) held.set(k, []); held.get(k).push([x, z, no]); });
      for (const [sx, sz, turn] of seeds) {
        if (!may(sx, sz) || close(sx, sz, apart)) continue; no++; let p = [[sx, sz]]; for (const e of [1, -1]) { let [x, z] = [sx, sz], a = way2(x, z) + turn + (e < 0 ? PI : 0); const q = []; for (let s = 0; s < reach / 2; s += 1.5) { let to = way2(x, z) + turn + (e < 0 ? PI : 0); to = a + Math.atan2(sin(to - a), cos(to - a)); a += clamp(to - a, -0.3, 0.3); x += cos(a) * 1.5; z += sin(a) * 1.5; if (!may(x, z)) break; const c = close(x, z, apart * 0.62); if (c) { q.push([c[0], c[1]]); break; } q.push([x, z]); } p = e > 0 ? p.concat(q) : q.reverse().concat(p); }
        if (p.length < 7) continue; hold(p, no); line(land(p.map(q => on(...q))), LINK, light);
        // dead ends with a place to turn round
        if (stubs) for (let i = 4; i < p.length - 3; i += 3 + floor(4 * r())) { if (r() > stubs) continue; const a = atan2(p[i + 1][1] - p[i][1], p[i + 1][0] - p[i][0]) + pick([-1, 1]) * (PI / 2 + among(-0.3, 0.3)), l = apart * among(0.45, 0.62), x = p[i][0] + cos(a) * l, z = p[i][1] + sin(a) * l; if (!may(x, z) || close(x, z, l * 0.8, no)) continue; const q = [p[i], [x, z]], R = 0.75; for (let k = 0; k <= 8; k++) q.push([x + cos(a) * R + cos(a + PI + k / 8 * TAU) * R, z + sin(a) * R + sin(a + PI + k / 8 * TAU) * R]); line(land(q.map(e => on(...e))), LINK, light * 0.9, quiet()); hold([[x, z]], no + 0.5); }
        if (house) for (let i = 1; i < p.length - 1; i += 2) for (const e of [1, -1]) { if (r() > house) continue; const a = atan2(p[i + 1][1] - p[i - 1][1], p[i + 1][0] - p[i - 1][0]), x = p[i][0] - sin(a) * 1.75 * e, z = p[i][1] + cos(a) * 1.75 * e; if (!may(x, z) || close(x, z, 1.4)) continue; const o = on(x, z), f = on(x + cos(a), z + sin(a)); if (clear(o[0], o[1], 1.4)) box(o[0], o[1], 0, among(0.6, 1.15), among(0.5, 0.85), atan2(f[1] - o[1], f[0] - o[0]), 0.6 + r(), 0.2 + 0.5 * r(), r(), 1, 0); }
      }
    }
    function curls(T, [u0, v0, u1, v1]) { const salt = floor(r() * 40), q = pick([0, PI / 2]) + among(-0.3, 0.3), wild = among(1.1, 2.2), good = fits(T, 0.5), seeds = [], n = (u1 - u0) * (v1 - v0) / 5; for (let i = 0; i < n; i++) seeds.push([mix(u0, u1, r()), mix(v0, v1, r()), r() < 0.72 ? 0 : PI / 2]); wander((u, v) => u > u0 + 0.2 && u < u1 - 0.2 && v > v0 + 0.2 && v < v1 - 0.2 && good(...put(T, u, v)), (u, v) => q + wild * noise(u * 1.0, v * 1.0, 22, salt), seeds, among(3.6, 5) / dense, 80, 0.42, (u, v) => put(T, u, v), 0.75 * min(1, how.blocks), 0.22); }
    // hardly anything: a few long sheds, a yard, one road in
    function sheds(T, [u0, v0, u1, v1]) { const may = fits(T, 0), w = u1 - u0, l = v1 - v0, k = among(0.3, 0.7); if (r() < 0.8) street(T, [mix(u0, u1, k), v0], [mix(u0, u1, k), mix(v0, v1, among(0.4, 1))], LINK, 0.42, may); if (r() < 0.5) street(T, [u0, mix(v0, v1, 1 - k)], [mix(u0, u1, among(0.4, 1)), mix(v0, v1, 1 - k)], LINK, 0.42, may);
      for (let i = 0, n = round(w * l / 170); i < n; i++) { const a = among(1.5, 5), b = among(1.2, 3.4), u = mix(u0 + 6, u1 - 6, r()), v = mix(v0 + 5, v1 - 5, r()); if (r() < how.blocks) houseAt(T, u, v, a, b, 0.25 + 0.5 * r(), 1 + 1.6 * r()); } if (r() < 0.6) { const u = mix(u0 + 2, u1 - 12, r()), v = mix(v0 + 2, v1 - 9, r()); parking(T, u, v, u + among(5, 10), v + among(4, 8)); } }
    // one piece of a town between its main streets: cut again and again, each part with ways of its own
    function patch(T, q, depth, up) {
      const [u0, v0, u1, v1] = q, w = u1 - u0, l = v1 - v0, big = max(w, l), mid = put(T, (u0 + u1) / 2, (v0 + v1) / 2);
      if (depth < 3 && big > 30 && (big > 58 || r() < 0.62)) { const k = among(0.32, 0.68), may = fits(T, 0), wide = w > l * 0.8 && (w > l * 1.25 || r() < 0.5), a = wide ? [mix(u0, u1, k), v0] : [u0, mix(v0, v1, k)], b = wide ? [mix(u0, u1, k), v1] : [u1, mix(v0, v1, k)]; street(T, a, b, LINK, among(0.52, 0.72), may); patch(T, [u0, v0, b[0], b[1]], depth + 1, up); patch(T, [a[0], a[1], u1, v1], depth + 1, r() < 0.7 ? up : !up); return; }
      const [g] = busy(...mid), full = noise(...mid, 9, 1) * 0.6 + noise(...mid, 17, 2) * 0.55, slope = min(...hills.map(g => g.off(...mid))), dirty = min(room(...mid, RAIL | WATER), room(...mid, RAIL)), k = r();
      if (g > 0.35) { strips(T, q, up, among(9, 12) / dense, among(12, 18) / dense, 0.95, 0.55, 1); return; }
      if (dirty < 13 && k < 0.6 || full < -0.5 && k < 0.5 || k < 0.02) { sheds(T, q); return; }
      if ((full < 0 && k < 0.36 || slope < 22 && k < 0.8) && min(w, l) > 15) { curls(T, q); return; }
      if (full > 0.08 && k < 0.85 || k < 0.36) { strips(T, q, up, among(2.9, 4.2) / dense, among(15, 32) / dense, r() < 0.6 ? 0.9 : 0.1, 0.36, 0); return; }
      if (k > 0.92) { strips(T, q, up, among(9, 13) / dense, among(11, 20) / dense, 0.4, 0.45, 2); return; }
      strips(T, q, up, among(4.4, 6.6) / dense, among(12, 24) / dense, r() < 0.45 ? 1 : 0.2, 0.42, 0);
    }

    // ---------------------------------------------------------------- the towns: main streets first, then what lies between them
    const doors = [];      // (the names of streets and places are written live: names.js)
    const cutsOf = (from, to, lo, hi) => { const l = [from]; let s = from; for (;;) { s += among(lo, hi) * (r() < 0.16 ? 0.55 : 1); if (s > to - lo * 0.7) break; l.push(s); } const k = (to - from) / ((l[l.length - 1] + among(lo, hi) * 0.9) - from); return T0(l, from, k, to); }, T0 = (l, from, k, to) => l.map(v => from + (v - from) * k).filter(v => v < to - lo0);
    const lo0 = 14;
    for (const T of towns) {
      const R = T.base ? 0 : 210, a = T.base ? 0 : -R, b = T.base ? SIZE : R, U = cutsOf(a, b, 40, 72), V = cutsOf(a - (T.base ? SIZE : 0), b - (T.base ? SIZE : 0), 34, 62), may = (x, z) => inTown(T.id, x, z), next = (l, i) => i + 1 < l.length ? l[i + 1] : l[0] + (b - a), upright = r() < 0.6;
      // where a main street goes over a freeway, ramps join them
      const met = (p, a, b) => { if (room(p[0], p[1], BIG) < -0.4 && doors.every(d => hypot(near(d[0] - p[0]), near(d[1] - p[1])) > 30)) doors.push(p); };
      // (each stretch between two crossings for itself: a few are missing, so that not every main street runs right through)
      const main = (l, m, up) => l.forEach((c, i) => { const id = newId(), light = i % 3 === 1 ? 1 : 0.82; for (let j = 0; j < m.length; j++) { if (r() < 0.07) continue; const p = m[j], q = next(m, j); street(T, up ? [c, p] : [p, c], up ? [c, q] : [q, c], LINK, light, may, id, met); r(); } });
      main(U, V, true); main(V, U, false);
      for (let i = 0; i < U.length; i++) for (let j = 0; j < V.length; j++) { const q = [U[i], V[j], next(U, i), next(V, j)]; let any = T.base; for (let e = 0; e <= 4 && !any; e++) for (let f = 0; f <= 4 && !any; f++) { const p = put(T, mix(q[0], q[2], e / 4), mix(q[1], q[3], f / 4)); any = townAt(...p) === T.id; } if (any) patch(T, q, 0, r() < 0.84 ? upright : !upright); }
    }
    // the roads where two towns meet
    { const seen = new Set(), dry = (x, z) => regions.every(g => g.off(x, z) > 0.6); mids.forEach((m, i) => mids.forEach((n, j) => { if (j <= i || m.id === n.id) return; const dx = near(n.x - m.x), dz = near(n.z - m.z), l = hypot(dx, dz); if (l > 330) return; const id = newId(); let q = []; const end = () => { if (q.length > 1) line(land(q), LINK, 0.9, id); q = []; };
      for (let s = -200; s <= 200; s += 2) { const x = m.x + dx / 2 - dz / l * s, z = m.z + dz / 2 + dx / l * s, d = hypot(near(m.x - x), near(m.z - z)); let own = true; for (const o of mids) if (o !== m && o !== n && hypot(near(o.x - x), near(o.z - z)) < d - 0.01) { own = false; break; } if (own && dry(x, z)) q.push([x, z]); else end(); } end(); })); }

    // ---------------------------------------------------------------- freeways, ramps and interchanges
    const dry = (x, z) => sea.off(x, z) > 0.5, wetless = (x, z) => sea.off(x, z) > -0.5;
    for (const p of free) { const a = newId(), b = newId(); runs(beside(p, 0.62), dry, TRUNK, 1, a); runs(beside(p, -0.62), dry, TRUNK, 1, b); for (const s of [-1, 1]) runs(beside(p, s * 2.5), (x, z) => dry(x, z) && noise(x, z, 14, 3 + s) > 0.05, FINE, 0.75, quiet()); }
    const bow = (a, b, c, d, light, kind = LINK) => { const p = []; for (let i = 0; i <= 14; i++) { const k = i / 14, m = 1 - k; p.push([0, 1].map(e => m * m * m * a[e] + 3 * m * m * k * b[e] + 3 * m * k * k * c[e] + k * k * k * d[e])); } line(land(p), kind, light, quiet()); };
    for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) { const A = free[i], B = free[j]; for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { const ox = A[a][0], oz = A[a][1], qx = near(B[b][0] - ox), qz = near(B[b][1] - oz); if (abs(qx) > 9 || abs(qz) > 9) continue; const ux = A[a + 1][0] - ox, uz = A[a + 1][1] - oz, vx = B[b + 1][0] - B[b][0], vz = B[b + 1][1] - B[b][1], D = ux * vz - uz * vx, s = (qx * vz - qz * vx) / D, m = (qx * uz - qz * ux) / D; if (!(s >= 0 && s < 1 && m >= 0 && m < 1) || !dry(ox, oz)) continue;
      const X = [ox + ux * s, oz + uz * s], lu = hypot(ux, uz), lv = hypot(vx, vz), walk = (P, i0, d) => { const l = P === A ? lu : lv, k = i0 + d / l, f = floor(k), at = n => { const q = P[((n % N) + N) % N]; return [X[0] + near(q[0] - X[0]), X[1] + near(q[1] - X[1])]; }, p = at(f), q = at(f + 1); return [mix(p[0], q[0], k - f), mix(p[1], q[1], k - f)]; };
      hubs.push({x: X[0], z: X[1], w: 1}); station(X[0], X[1], 2.2, 1, r);
      for (const e of [-1, 1]) for (const f of [-1, 1]) { const R = among(15, 25), Q = among(15, 25), a0 = walk(A, a + s, e * R), a1 = walk(A, a + s, e * R * 0.42), b1 = walk(B, b + m, f * Q * 0.42), b0 = walk(B, b + m, f * Q); bow(a0, a1, b1, b0, 0.95); if (r() < 0.5) bow(walk(A, a + s, e * (R + 6)), a1, b1, walk(B, b + m, f * (Q + 6)), 0.6);
        if (r() < 0.55) { const c = 3.4, du = [ux / lu * e, uz / lu * e], dv = [vx / lv * f, vz / lv * f], p = [[X[0] + du[0] * c * 2.6, X[1] + du[1] * c * 2.6]], mx = X[0] + (du[0] + dv[0]) * c * 1.25, mz = X[1] + (du[1] + dv[1]) * c * 1.25, a0 = atan2(-dv[1], -dv[0]), turn = sign(du[0] * dv[1] - du[1] * dv[0]); for (let k = 0; k <= 18; k++) { const h = a0 + turn * k / 18 * PI * 1.5; p.push([mx + cos(h) * c, mz + sin(h) * c]); } line(land(p.slice(1)), LINK, 0.8, quiet()); } } } }
    for (const [x, z] of doors) { let best = null, D = 9; for (const p of free) for (let i = 1; i < N; i++) { const d = hypot(near(p[i][0] - x), near(p[i][1] - z)); if (d < D) { D = d; best = [p, i]; } } if (!best) continue; const [p, i] = best, a = p[i - 1], b = p[i + 1], l = hypot(b[0] - a[0], b[1] - a[1]), C = (b[0] - a[0]) / l, S = (b[1] - a[1]) / l, at = (s, o) => [x + C * s - S * o, z + S * s + C * o]; for (const e of [-1, 1]) for (const f of [-1, 1]) bow(at(e * 11, f * 0.7), at(e * 7, f * 0.9), at(e * 5, f * 2.6), at(e * 0.8, f * 3.2), 0.6); }

    // ---------------------------------------------------------------- boulevards, the railway, the river
    const open = (x, z) => regions.every(g => g.off(x, z) > 0.4); slants.forEach((p, i) => { const id = newId(); if (i % 2) runs(p, open, LINK, 1, id); else { runs(beside(p, 0.4), open, LINK, 0.95, id); runs(beside(p, -0.4), open, LINK, 0.95, newId()); } });
    { const id = newId(); runs(beside(rails, 0.22), open, FINE, 1, id); runs(beside(rails, -0.22), open, FINE, 1, newId()); for (let i = 1; i <= 7; i++) for (const s of [-1, 1]) runs(beside(rails, k => s * yard(k) * i / 7.5), (x, z) => open(x, z) && room(x, z, RAIL) < -1.6, FINE, 0.5, quiet()); }
    for (const s of [-1, 1]) { runs(beside(river, s * RW), wetless, FINE, 1, quiet()); runs(beside(river, s * (RW - 1.1)), wetless, FINE, 0.4, quiet()); runs(beside(river, s * 0.5), wetless, FINE, 0.32, quiet()); runs(beside(river, s * (RW + 2.2)), (x, z) => open(x, z) && noise(x, z, 10, 8) > -0.2, LINK, 0.5, newId()); }

    // ---------------------------------------------------------------- the sea: the coast road, the shore, lines in the water that thin out, piers and a marina
    const coast = shore(sea, -0.4, 1, FINE); shore(sea, 1.6, 0.95, LINK, newId()); [2.4, 5.4, 9.5, 15, 23].forEach((o, k) => shore(sea, -o, 0.34 - 0.055 * k, FINE));
    // straight out from the shore at place i of it: piers here and there, and a marina behind a breakwater
    const main_ = coast.sort((a, b) => b.length - a.length)[0] || [], out = (i, l, along = 0) => { const n = main_.length, p = main_[((i % n) + n) % n], a = main_[((i - 3) % n + n) % n], b = main_[(i + 3) % n], q = hypot(b[0] - a[0], b[1] - a[1]) || 1; let u = (b[1] - a[1]) / q, v = -(b[0] - a[0]) / q; if (sea.off(p[0] + u * 3, p[1] + v * 3) > sea.off(p[0] - u * 3, p[1] - v * 3)) { u = -u; v = -v; } return [p[0] + u * l - v * along, p[1] + v * l + u * along]; };
    if (main_.length > 60) { for (let i = 0; i < 12; i++) { const k = floor(r() * main_.length), l = among(5, 14); line(land([out(k, 0), out(k, l)]), FINE, 0.9, quiet()); if (r() < 0.4) line(land([out(k, l, -1.6), out(k, l, 1.6)]), FINE, 0.9, quiet()); }
      let best = 0, D = 1e9; main_.forEach((p, i) => { const d = hypot(near(p[0] - side * 128), near(p[1] + 330)); if (d < D) { D = d; best = i; } }); const w = 22; line(land([out(best, 0, -w), out(best, 17, -w), out(best, 21, -w * 0.4), out(best, 19, w * 0.6)]), FINE, 1, quiet()); line(land([out(best, 0, w), out(best, 15, w)]), FINE, 1, quiet()); for (let i = 0; i < 9; i++) { const o = mix(-w * 0.85, w * 0.85, i / 8); line(land([out(best, 0, o), out(best, 12, o)]), FINE, 0.8, quiet()); for (let l = 2; l < 11.5; l += 1) line(land([out(best, l, o - 0.9), out(best, l, o + 0.9)]), FINE, 0.5, quiet()); } }

    // ---------------------------------------------------------------- hills: roads that keep to their height, with dead ends and scattered houses
    hills.forEach((g, n) => { const h = (x, z) => t.land(x, z) / 14 + 0.5 * noise(x, z, 26, 30 + n), way2 = (x, z) => atan2(h(x + 0.6, z) - h(x - 0.6, z), -(h(x, z + 0.6) - h(x, z - 0.6))), seeds = [], e0 = g.l[0]; for (let i = 0; i < 5200; i++) seeds.push([e0.x + (rh() * 2 - 1) * g.big * 1.5, e0.z + (rh() * 2 - 1) * g.big * 1.5, rh() < 0.78 ? 0 : PI / 2]);
      wander((x, z) => g.off(x, z) < 1.2 && sea.off(x, z) > 2 && clear(x, z, 1) && noise(x, z, 15, 36) < 0.45, way2, seeds, 4.3, 130, 0.4, (x, z) => [x, z], 0.4 * min(1, how.blocks), 0.28); shore(g, 1.4, 0.75, LINK, newId(), (x, z) => sea.off(x, z) > 1.6 && noise(x, z, 12, 9) > -0.1); });

    // ---------------------------------------------------------------- parks: a road round, paths, water
    greens.forEach(g => { const {a, b} = g, dry = (x, z) => clear(x, z, 0.4) && sea.off(x, z) > 1, L = (p, light, kind, id = quiet()) => { const q = []; for (let i = 0; i + 1 < p.length; i++) { const n = ceil(hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) / 3); for (let k = 0; k < n; k++) q.push(g.at(mix(p[i][0], p[i + 1][0], k / n), mix(p[i][1], p[i + 1][1], k / n))); } q.push(g.at(...p[p.length - 1])); runs(q, dry, kind, light, id); };
      L([[-a, -b], [a, -b], [a, b], [-a, b], [-a, -b]], 0.7, LINK, newId()); const pond = (u, v, R, light) => { const p = r() * TAU, q = r() * TAU; for (let i = 0; i < 3; i++) line(land(Array.from({length: 41}, (_, j) => { const k = j / 40 * TAU, e = R * (1 - 0.13 * i) * (1 + 0.25 * sin(2 * k + p) + 0.14 * sin(3 * k + q)); return g.at(u + cos(k) * e * 1.3, v + sin(k) * e * 0.8); })), FINE, [0.95, 0.35, 0.2][i], quiet()); }; pond(a * among(-0.4, 0.4), b * among(-0.4, 0.4), min(a, b) * 0.3);
      const seeds = []; for (let i = 0; i < 70; i++) seeds.push([...g.at((r() * 2 - 1) * a, (r() * 2 - 1) * b), r() * PI]); wander((x, z) => g.off(x, z) < -0.3 && dry(x, z), (x, z) => 3 * noise(x, z, 40, 12), seeds, 5.5, 60, 0.32, (x, z) => [x, z], 0, 0); });

    // ---------------------------------------------------------------- the airfield: two runways, the ways between them, piers with their stands
    { const F = field.at, L = (p, light, kind = FINE) => line(land(p.map(q => F(...q))), kind, light, quiet()), {a, b} = field; L([[-a, -b], [a, -b], [a, b], [-a, b], [-a, -b]], 0.7, LINK); for (const v of [-b * 0.66, b * 0.66]) { L([[-a + 4, v - 1.1], [a - 4, v - 1.1], [a - 4, v + 1.1], [-a + 4, v + 1.1], [-a + 4, v - 1.1]], 1); for (let u = -a + 9; u < a - 9; u += 4) L([[u, v], [u + 2, v]], 0.7); const s = -sign(v); L([[-a + 4, v + s * 1.1], [-a + 9, v + s * 4], [a - 9, v + s * 4], [a - 4, v + s * 1.1]], 0.7); for (const u of [-0.5, -0.12, 0.2, 0.55]) L([[u * a, v + s * 1.1], [u * a + 4, v + s * 4]], 0.6); }
      L([[-a, 0], [-a * 0.2, 0], [-a * 0.12, 1.6], [a * 0.5, 1.6], [a * 0.56, 0], [a * 0.5, -1.6], [-a * 0.12, -1.6], [-a * 0.2, 0]], 0.9, LINK); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const u = mix(-a * 0.08, a * 0.46, i / 5), [x, z] = F(u, s * 5); box(x, z, 0, 0.8, 2.4, field.turn, 1.5, 0.75, r(), 1, 0); const [x2, z2] = F(u, s * 8); ring2(x2, z2, 1.3); } function ring2(x, z, R) { line(land(Array.from({length: 17}, (_, i) => [x + cos(i / 16 * TAU) * R, z + sin(i / 16 * TAU) * R])), FINE, 0.7, quiet()); } }
    // what a map would name: names.js chooses the words
    const spot = (kind, x, z, size, turn = 0) => ({kind, x: mod(x), z: -mod(-z), size, turn}), dry2 = (x, z) => regions.every(g => g.off(x, z) > 6), places = [spot('centre', middles[2].x, middles[2].z, 1)];
    for (const m of mids) for (const [x, z] of [[0, 0], [22, 0], [-22, 0], [0, 24], [0, -24], [34, 30], [-34, -30]]) if (dry2(m.x + x, m.z + z)) { places.push(spot('town', m.x + x, m.z + z, 1)); break; }
    sea.l.forEach((e, i) => { let b = null; for (let k = 0; k < 90; k++) { const q = k * 2.4, l = sqrt(k / 90), x = e.x + cos(q) * l * e.a, z = e.z + sin(q) * l * e.b, d = sea.off(x, z); if (!b || d < b[2]) b = [x, z, d]; } if (b[2] < -10) places.push(spot(['bay', 'inlet', 'sea', 'inlet'][i], b[0], b[1], i % 2 ? 0.6 : 1)); });
    for (const g of hills) g.l.forEach((e, i) => places.push(spot('hills', e.x, e.z, i ? 0.75 : 1))); for (const g of greens) places.push(spot('park', g.x, g.z, 1)); places.push(spot('airport', ...field.at(0, 0), 1, field.turn));
    return {ways: free, places: {spots: places, river: Float32Array.from(river.flat())}};
  }
  Object.assign(globalThis.SplatTide = globalThis.SplatTide || {}, {growCity});
})();
