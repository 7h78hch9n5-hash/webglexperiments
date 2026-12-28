/* Splat Tide: what the ground of a scene of your own is like, worked out from its splats: which of them are the floor, how high it lies, where a person can
   walk, and how the far end of the way joins its start, so that the scene can go on for ever. A file can also say so itself, in its header (see files.js):
     comment floor 0                                      the floor's height, and a property "uchar floor" that is 1 for the splats that are the floor
     comment loop_start x y z  dx dy dz                   the middle of the way where it begins, and the direction you walk there
     comment loop_end x y z  dx dy dz                     the same where it ends
     comment path x y z                                   (as many as you like, in order) the line to walk between the two
   Where that line climbs and falls, or there is no floor to walk on (a flight over a city), the camera rides on it: see flight() */
'use strict';
(() => {
  const FLOOR = 65536;                                                                             // added to a splat's two packed scale bytes: it is the floor
  const turn = (v, by) => Math.atan2(Math.sin(v - by), Math.cos(v - by));

  /* marks the floor's splats, and gives its height, or null where there is none to speak of */
  function findFloor(scene) {
    const st = scene.store, n = st.n, {t0, t1} = st, u = scene.unit, tag = st.floor, near = 60 * scene.spread, H = scene.home;
    const up = i => {                                                                             // does its thin side point up?
      const o = i * 4, v = t0[o + 3] & 65535, a = v & 255, b = v >> 8, c = t1[o], lo = Math.min(a, b, c); if (Math.max(a, b, c) - lo < 8) return false;
      const x = t1[o + 1] / 127.5 - 1, y = t1[o + 2] / 127.5 - 1, z = t1[o + 3] / 127.5 - 1, w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
      return Math.abs(a === lo ? 2 * (x * y + w * z) : b === lo ? 1 - 2 * (x * x + z * z) : 2 * (y * z - w * x)) > 0.9;
    };
    let y = st.floorY, count = 0;
    if (y == null) {
      const bins = new Uint32Array(200), step = 0.02 * u, base = scene.ground - 1 * u;
      for (let i = 0; i < n; i++) { const o = i * 4, k = Math.floor((t0[o + 1] - base) / step); if (k >= 0 && k < 200 && Math.hypot(t0[o] - H.x, t0[o + 2] - H.z) < near && (tag ? tag[i] : up(i))) bins[k]++; }
      let best = 0; for (let k = 1; k < 200; k++) if (bins[k] > bins[best]) best = k;
      if (bins[best] < 500) return null;
      let s = 0, w = 0; for (let k = Math.max(0, best - 1); k <= Math.min(199, best + 1); k++) { s += bins[k] * (k + 0.5); w += bins[k]; }
      y = base + s / w * step;
    }
    const thick = 0.12 * u;
    for (let i = 0; i < n; i++) { const o = i * 4, is = tag ? tag[i] : Math.abs(t0[o + 1] - y) < thick && up(i); t0[o + 3] = (t0[o + 3] & 65535) + (is ? FLOOR : 0) + (st.loose && st.loose[i] ? 2 * FLOOR : 0); if (is) count++; }
    return count > 500 ? {y, count} : null;
  }

  /* a plan of the ground near the start: which cells have floor and room for a person over it */
  function planOf(scene, floor) {
    const {store: {t0}, n, unit: u, home: H} = scene, cell = 0.3 * u, half = Math.min(700, Math.ceil(40 * Math.max(scene.spread, 2 * u) / cell)), N = half * 2 + 1;
    const x0 = H.x - (half + 0.5) * cell, z0 = H.z - (half + 0.5) * cell, on = new Uint8Array(N * N), full = new Uint16Array(N * N);
    for (let i = 0; i < n; i++) {
      const o = i * 4, a = Math.floor((t0[o] - x0) / cell), b = Math.floor((t0[o + 2] - z0) / cell); if (a < 0 || b < 0 || a >= N || b >= N) continue;
      if (t0[o + 3] & FLOOR) on[b * N + a] = 1;
      else { const h = (t0[o + 1] - floor.y) / u; if (h > 0.4 && h < 3) full[b * N + a]++; }
    }
    // how far each cell is from the nearest thing in the way, in cells
    const free = new Uint8Array(N * N), room = new Float32Array(N * N);
    for (let b = 1; b < N - 1; b++) for (let a = 1; a < N - 1; a++) { const i = b * N + a; free[i] = (on[i] || on[i - 1] && on[i + 1] || on[i - N] && on[i + N]) && full[i] < 3 ? 1 : 0; }
    for (let i = 0; i < N * N; i++) room[i] = free[i] ? 1e6 : 0;
    const D = Math.SQRT2, least = (i, j, d) => { if (room[j] + d < room[i]) room[i] = room[j] + d; };
    for (let b = 1; b < N - 1; b++) for (let a = 1; a < N - 1; a++) { const i = b * N + a; least(i, i - 1, 1); least(i, i - N, 1); least(i, i - N - 1, D); least(i, i - N + 1, D); }
    for (let b = N - 2; b > 0; b--) for (let a = N - 2; a > 0; a--) { const i = b * N + a; least(i, i + 1, 1); least(i, i + N, 1); least(i, i + N + 1, D); least(i, i + N - 1, D); }
    return {N, cell, x0, z0, room, need: 0.5 * u / cell,
      at: (x, z) => { const a = Math.floor((x - x0) / cell), b = Math.floor((z - z0) / cell); return a < 1 || b < 1 || a >= N - 1 || b >= N - 1 ? -1 : b * N + a; },
      spot: i => [x0 + (i % N + 0.5) * cell, z0 + (Math.floor(i / N) + 0.5) * cell]};
  }
  // the nearest cell with room to stand
  function standable(g, x, z) {
    let best = -1, bd = Infinity; const R = Math.ceil(8 * g.need * 2), c = g.at(x, z); if (c < 0) return -1;
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const i = c + b * g.N + a; if (i > 0 && i < g.room.length && g.room[i] >= g.need && a * a + b * b < bd) { bd = a * a + b * b; best = i; } }
    return best;
  }
  /* the ways from one cell to all others, keeping clear of what is beside them; gives how far each is and where one came from */
  function ways(g, from) {
    const {N, room, need} = g, cost = new Float32Array(N * N).fill(Infinity), len = new Float32Array(N * N), came = new Int32Array(N * N).fill(-1), heap = [], key = [];
    const push = (i, k) => { let c = heap.length; heap.push(i); key.push(k); while (c) { const p = (c - 1) >> 1; if (key[p] <= k) break; heap[c] = heap[p]; key[c] = key[p]; c = p; } heap[c] = i; key[c] = k; };
    const pop = () => { const top = heap[0], i = heap.pop(), k = key.pop(), m = heap.length; if (m) { let p = 0; for (;;) { let c = 2 * p + 1; if (c >= m) break; if (c + 1 < m && key[c + 1] < key[c]) c++; if (key[c] >= k) break; heap[p] = heap[c]; key[p] = key[c]; p = c; } heap[p] = i; key[p] = k; } return top; };
    const done = new Uint8Array(N * N), near = [[1, 1], [-1, 1], [N, 1], [-N, 1], [N + 1, Math.SQRT2], [N - 1, Math.SQRT2], [1 - N, Math.SQRT2], [-1 - N, Math.SQRT2]];
    cost[from] = 0; push(from, 0); let far = from;
    while (heap.length) {
      const i = pop(); if (done[i]) continue; done[i] = 1; if (len[i] > len[far]) far = i;
      for (const [d, l] of near) { const j = i + d; if (room[j] < need || done[j]) continue; const k = cost[i] + l * (1 + 12 / (room[j] - need + 1.5)); if (k < cost[j]) { cost[j] = k; len[j] = len[i] + l; came[j] = i; push(j, k); } }
    }
    return {cost, len, came, far, to(i) { const l = []; for (; i >= 0; i = came[i]) l.push(g.spot(i)); return l.reverse(); }};
  }

  /* where the way through a scene ends and begins again: gates {x, z, yaw}, a line between them, how long it is and how wide.
     by: {a, b} gates of your own, either of them */
  function findLoop(scene, by = {}) {
    const floor = scene.floor, u = scene.unit, H = scene.home, st = scene.store, tag = st.loop || {};
    if (tag.way && (tag.hilly || !floor)) return flight(scene, tag.a, tag.b, tag.way);
    if (!floor) return null;
    const g = scene.plan || (scene.plan = planOf(scene, floor));
    let a = by.a || tag.a || null, b = by.b || tag.b || null, line = null;
    if (!a || !b) {
      const home = standable(g, H.x, H.z); if (home < 0) return null;
      let first = ways(g, home); const ahead = i => { const [x, z] = g.spot(i); return (x - H.x) * Math.sin(H.yaw) - (z - H.z) * Math.cos(H.yaw); };
      let s = a ? standable(g, a.x, a.z) : first.far, e; if (s < 0) return null;
      if (b) { e = standable(g, b.x, b.z); if (e < 0) return null; if (!a) s = ways(g, e).far; } else e = ways(g, s).far;
      const from = ways(g, s); if (from.cost[e] === Infinity || from.len[e] * g.cell < 6 * u) return null;
      line = from.to(e);
      // walked the way you face at the start
      if (!a && !b) { const near = line.reduce((m, p, i) => Math.hypot(p[0] - H.x, p[1] - H.z) < Math.hypot(line[m][0] - H.x, line[m][1] - H.z) ? i : m, 0), q = line[Math.min(line.length - 1, near + 12)], p = line[Math.max(0, near - 12)];
        if ((q[0] - p[0]) * Math.sin(H.yaw) - (q[1] - p[1]) * Math.cos(H.yaw) < 0) line.reverse(); }
      // where the way opens out onto a square or a field there is nothing to join: stop where that begins. (a corner is wide too, but not for long)
      const span = line.map((p, i) => {
        const q = line[Math.min(line.length - 1, i + 8)], r = line[Math.max(0, i - 8)], l = Math.hypot(q[0] - r[0], q[1] - r[1]) || 1, sx = -(q[1] - r[1]) / l, sz = (q[0] - r[0]) / l; let w = 0;
        for (const d of [1, -1]) for (let k = 1; k < 200; k++) { const c = g.at(p[0] + sx * d * k * g.cell, p[1] + sz * d * k * g.cell); if (c < 0 || !g.room[c]) break; w++; }
        return w;
      }), usual = span.slice().sort((p, q) => p - q)[span.length >> 1], home1 = by.a || tag.a ? 0 : by.b || tag.b ? line.length - 1 : line.reduce((m, p, i) => Math.hypot(p[0] - H.x, p[1] - H.z) < Math.hypot(line[m][0] - H.x, line[m][1] - H.z) ? i : m, 0);
      const edge = way => { let i = home1, run = 0; for (; i >= 0 && i < line.length; i += way) { run = span[i] > 1.4 * usual ? run + 1 : 0; if (run > 2.2 * usual) return i - way * run; } const end = way > 0 ? line.length - 1 : 0; return run > usual ? end - way * run : end; };
      const lo = edge(-1), hi = edge(1); if (hi - lo > 12 * u / g.cell) line = line.slice(lo, hi + 1);
      if (!a) a = gateAt(scene, g, line, 1); if (!b) b = gateAt(scene, g, line.slice().reverse(), -1);
      // the end is as wide as the start: if not, look for a place that is, a few steps back
      if (!by.b && !tag.b) { const w = across(scene, a.x, a.z, a.yaw)[1], s = Math.sin(b.yaw), c = -Math.cos(b.yaw);
        for (let d = 0; d < 12 * u; d += 0.5 * u) { const x = b.x - s * d, z = b.z - c * d, [mid, v] = across(scene, x, z, b.yaw); if (Math.abs(v - w) < 0.06 * w) { if (d) { b.x = x - c * mid; b.z = z + s * mid; } break; } } }
    }
    if (tag.path && !by.a && !by.b) line = tag.path;
    else { const i = standable(g, a.x, a.z), j = standable(g, b.x, b.z), w = i < 0 || j < 0 ? null : ways(g, i); line = w && w.cost[j] < Infinity ? w.to(j) : [[a.x, a.z], [b.x, b.z]]; }
    return joined(scene, a, b, line);
  }
  /* the gate at the start of a line: a little way in from where it ends, square to the way there, in the middle between its sides */
  function gateAt(scene, g, line, way) {
    const u = scene.unit, far = d => { let i = 0; while (i < line.length - 1 && Math.hypot(line[i][0] - line[0][0], line[i][1] - line[0][1]) < d) i++; return line[i]; }, p0 = far(3 * u), p1 = far(17 * u);
    let yaw = Math.atan2((p1[0] - p0[0]) * way, -(p1[1] - p0[1]) * way);
    const square = Math.round(yaw / (Math.PI / 2)) * Math.PI / 2; if (Math.abs(turn(yaw, square)) < 0.35) yaw = square;                 // (streets are mostly built along the axes)
    const p = line.find(q => ((q[0] - line[0][0]) * Math.sin(yaw) - (q[1] - line[0][1]) * Math.cos(yaw)) * way >= 1.4 * u) || line[0];
    const [mid] = across(scene, p[0], p[1], yaw), c = Math.cos(yaw), s = Math.sin(yaw);
    return {x: p[0] + c * mid, z: p[1] + s * mid, yaw};
  }
  // how far the floor reaches to either side there: its middle (from the point given) and its width
  function across(scene, x, z, yaw) {
    const {store: {t0}, n, unit: u} = scene, c = Math.cos(yaw), s = Math.sin(yaw), bins = new Uint32Array(400), step = 0.1 * u;
    for (let i = 0; i < n; i++) { const o = i * 4; if (!(t0[o + 3] & FLOOR)) continue; const dx = t0[o] - x, dz = t0[o + 2] - z; if (Math.abs(dx * s - dz * c) > 1.2 * u) continue; const k = Math.floor((dx * c + dz * s) / step) + 200; if (k >= 0 && k < 400) bins[k]++; }
    let lo = 200, hi = 200; const gap = 12, many = k => bins[k] > 2;
    for (let k = 200, miss = 0; k >= 0 && miss < gap; k--) if (many(k)) { lo = k; miss = 0; } else miss++;
    for (let k = 200, miss = 0; k < 400 && miss < gap; k++) if (many(k)) { hi = k; miss = 0; } else miss++;
    return [((lo + hi + 1) / 2 - 200) * step, (hi - lo + 1) * step];
  }
  /* The camera on a line in the air (or on a road that climbs and falls): it keeps to the file's own line in all three directions. The lines of the file lie evenly along the
     street, not along the curve, so how far one has come is looked up in a table of true lengths: the speed is the same in bends and on hills. The view goes to where the
     line is a little way ahead, taken as the mean of a stretch, so nothing jerks. Everything repeats, moved on by the way from start to end, so the join is like any other place.
     Gives what joined() gives, and: height(s), tilt(s) (how steeply it climbs up ahead), pace (units a second), reach (as far as there is always something to see) */
  function flight(scene, a, b, way) {
    const {copy, put, take, turnBy} = moves(a, b), last = way.length - 1, one = copy(1), FINE = 8;
    // the way's own end is where the next copy begins, whatever the last digits say
    const knot = i => { const k = Math.floor(i / last), p = way[i - k * last], m = copy(k), q = put(m, p[0], p[2]); return k ? [q[0], p[1] + m.y, q[1]] : p; };
    const ends = way[last], begin = knot(last), apart = Math.hypot(ends[0] - begin[0], ends[1] - begin[1], ends[2] - begin[2]);
    if (apart > 2 * Math.hypot(...way[1].map((v, i) => v - way[0][i]))) return null;                  // (the line doesn't lead from the one gate to the other)
    const four = []; for (let i = -1; i <= last + 1; i++) four.push(knot(i));
    const curve = (i, f) => { const [p, q, r, s] = [four[i], four[i + 1], four[i + 2], four[i + 3]]; return q.map((v, k) => v + 0.5 * f * (r[k] - p[k] + f * (2 * p[k] - 5 * v + 4 * r[k] - s[k] + f * (3 * (v - r[k]) + s[k] - p[k])))); };
    const N = last * FINE, far = new Float64Array(N + 1); let was = curve(0, 0);
    for (let j = 1; j <= N; j++) { const i = Math.min(last - 1, Math.floor(j / FINE)), p = curve(i, j / FINE - i); far[j] = far[j - 1] + Math.hypot(p[0] - was[0], p[1] - was[1], p[2] - was[2]); was = p; }
    const len = far[N], at = s => {
      const k = Math.floor(s / len), w = s - k * len; let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (far[m] <= w) lo = m; else hi = m; }
      const t = (lo + (w - far[lo]) / (far[hi] - far[lo] || 1)) / FINE, i = Math.max(0, Math.min(last - 1, Math.floor(t))), p = curve(i, t - i), m = copy(k), q = put(m, p[0], p[2]); return [q[0], p[1] + m.y, q[1], k];
    };
    const near = Math.min(25, len / 12), ahead = s => { const p = at(s), to = [0, 0, 0], many = 7; for (let i = 0; i < many; i++) { const q = at(s + near * (1 + 0.6 * i / (many - 1))); for (let k = 0; k < 3; k++) to[k] += (q[k] - p[k]) / many; } return to; };
    const facing = s => { const d = ahead(s), about = copy(Math.floor(s / len)).yaw + a.yaw; return about + turn(Math.atan2(d[0], -d[2]), about); };
    const tilt = s => { const d = ahead(s); return Math.atan2(d[1], Math.hypot(d[0], d[2])); };
    const place = s => { const p = at(s); return [p[0], p[2], p[3]]; }, M = Math.max(8, Math.min(4000, Math.round(len))), even = []; for (let i = 0; i <= M; i++) even.push(place(Math.min(i / M, 1 - 1e-9) * len));
    const chord = Math.hypot(one.x + (one.c - 1) * a.x - one.s * a.z, one.z + one.s * a.x + (one.c - 1) * a.z), clear = clearance(scene, even, M, len, at);
    const loop = {a, b, len, turn: turnBy, width: 2 * (0.75 * clear + 1.1 * scene.unit), fits: true, copy, place, facing, tilt, height: s => at(s)[1] - way[0][1], take, flight: true, pace: len / 60, chord, nearest: nearestOf(scene, even, M, len, place, facing, copy, take)};
    loop.start = loop.nearest(scene.home.x, scene.home.z).s; if (loop.start > len / 2) loop.start -= len; loop.around = aroundOf(scene, copy, [0, 1, -1, 2, -2, 3, -3]);
    return loop;
  }
  // how much room there is to either side of the line, at the height of the eye
  function clearance(scene, even, M, len, at) {
    const {store: {t0}, n, home: H} = scene, cell = 4, grid = new Map(), key = (x, z) => Math.floor(x / cell) * 100003 + Math.floor(z / cell); let best = [];
    const ys = even.map((p, i) => at(Math.min(i / M, 1 - 1e-9) * len)[1] + H.y);
    even.forEach((p, i) => { for (let a = -10; a <= 10; a++) for (let b = -10; b <= 10; b++) { const k = key(p[0] + a * cell, p[1] + b * cell), l = grid.get(k); if (!l) grid.set(k, [i]); else if (l[l.length - 1] !== i) l.push(i); } });
    for (let i = 0, by = Math.max(1, Math.floor(n / 1500000)); i < n; i += by) {
      const x = t0[i * 4], y = t0[i * 4 + 1], z = t0[i * 4 + 2], l = grid.get(key(x, z)); if (!l) continue;
      let d = Infinity, w = 0; for (const j of l) { const q = (even[j][0] - x) ** 2 + (even[j][1] - z) ** 2; if (q < d) { d = q; w = j; } } if (Math.abs(y - ys[w]) < 1.2) { best.push(Math.sqrt(d)); if (best.length > 4000) best = best.sort((p, q) => p - q).slice(0, 20); }
    }
    best.sort((p, q) => p - q); return best.length ? best[Math.min(9, best.length - 1)] : 40;
  }
  /* the move that takes the start to the end, and what any number of them come to */
  function moves(a, b) {
    const by = turn(b.yaw, a.yaw), c1 = Math.cos(by), s1 = Math.sin(by), at = [{c: 1, s: 0, x: 0, y: 0, z: 0, yaw: 0}], rise = (b.y != null && a.y != null) ? b.y - a.y : 0;
    const one = {c: c1, s: s1, x: b.x - (c1 * a.x - s1 * a.z), y: rise, z: b.z - (s1 * a.x + c1 * a.z), yaw: by};
    const after = (p, q) => ({c: p.c * q.c - p.s * q.s, s: p.s * q.c + p.c * q.s, x: p.c * q.x - p.s * q.z + p.x, y: p.y + q.y, z: p.s * q.x + p.c * q.z + p.z, yaw: p.yaw + q.yaw});      // q first, then p
    const inv = {c: c1, s: -s1, x: -(c1 * one.x + s1 * one.z), y: -rise, z: -(-s1 * one.x + c1 * one.z), yaw: -by}, neg = [at[0]];
    const copy = k => { const l = k < 0 ? neg : at, step = k < 0 ? inv : one; k = Math.abs(k); while (l.length <= k) l.push(after(l[l.length - 1], step)); return l[k]; };
    const put = (m, x, z) => [m.c * x - m.s * z + m.x, m.s * x + m.c * z + m.z], take = (m, x, z) => { x -= m.x; z -= m.z; return [m.c * x + m.s * z, -m.s * x + m.c * z]; };
    return {one, copy, put, take, turnBy: by};
  }
  /* everything the picture needs of a loop: the move that takes the start to the end, and the walk's line over any distance */
  function joined(scene, a, b, line) {
    const u = scene.unit, {one, copy, put, take, turnBy: by} = moves(a, b);
    // the line, at even steps, from gate to gate; then smoothed as one endless line, so nothing shows where the copies meet
    let pts = [[a.x, a.z], ...line.filter(p => (p[0] - a.x) * Math.sin(a.yaw) - (p[1] - a.z) * Math.cos(a.yaw) > 0.5 * u || Math.hypot(p[0] - a.x, p[1] - a.z) > 6 * u).filter(p => (p[0] - b.x) * Math.sin(b.yaw) - (p[1] - b.z) * Math.cos(b.yaw) < -0.5 * u || Math.hypot(p[0] - b.x, p[1] - b.z) > 6 * u), [b.x, b.z]];
    const even = (l, k) => { let sum = 0; const d = l.map((p, i) => sum += i ? Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), out = []; for (let q = 0, i = 1; q <= k; q++) { const w = sum * q / k; while (i < l.length - 1 && d[i] < w) i++; const f = (w - d[i - 1]) / (d[i] - d[i - 1] || 1); out.push([0, 1].map(e => l[i - 1][e] + (l[i][e] - l[i - 1][e]) * f)); } return [out, sum]; };
    let [l0, len] = even(pts, Math.max(8, Math.min(4000, Math.round(even(pts, 1)[1] / (0.25 * u)))));
    const M = l0.length - 1, sigma = Math.min(M / 6, 3.6 * u / (len / M)), R = Math.ceil(sigma * 2.5);
    const from = i => { const k = Math.floor(i / M), p = l0[i - k * M]; return k ? put(copy(k), p[0], p[1]) : p; };
    const soft = []; for (let i = 0; i <= M; i++) { let x = 0, z = 0, w = 0; for (let j = -R; j <= R; j++) { const p = from(i + j), g = Math.exp(-j * j / (2 * sigma * sigma)); x += p[0] * g; z += p[1] * g; w += g; } soft.push([x / w, z / w]); }
    l0 = soft; l0[M] = put(one, l0[0][0], l0[0][1]);
    [l0, len] = even(l0, M);
    const place = s => { const k = Math.floor(s / len), f = (s / len - k) * M, i = Math.min(M - 1, Math.floor(f)), p = l0[i], q = l0[i + 1], w = f - i, r = put(copy(k), p[0] + (q[0] - p[0]) * w, p[1] + (q[1] - p[1]) * w); return [r[0], r[1], k]; };
    const facing = s => { const p = place(s - 2.5 * u), q = place(s + 5 * u), k = p[2]; let y = Math.atan2(q[0] - p[0], -(q[1] - p[1])); const about = copy(k).yaw + a.yaw; return about + turn(y, about); };
    const nearest = nearestOf(scene, l0, M, len, place, facing, copy, take);
    const wa = across(scene, a.x, a.z, a.yaw)[1], wb = across(scene, b.x, b.z, b.yaw)[1];
    const loop = {a, b, len, turn: by, width: Math.min(wa, wb), fits: Math.abs(wa - wb) < 0.12 * Math.max(wa, wb), copy, place, facing, nearest, take};
    loop.start = nearest(scene.home.x, scene.home.z).s;
    loop.around = aroundOf(scene, copy, [0, 1, -1, 2, -2, 3]);
    return loop;
  }

  // the nearest point of the line to a place, looked for from copy k on; then how far to its right that place is
  const nearestOf = (scene, l0, M, len, place, facing, copy, take) => (x, z, k = 0) => {
    const best = k => { const [lx, lz] = take(copy(k), x, z); let bi = 0, bd = Infinity; for (let i = 0; i <= M; i++) { const d = (l0[i][0] - lx) ** 2 + (l0[i][1] - lz) ** 2; if (d < bd) { bd = d; bi = i; } } return [bd, k, bi]; };
    let m = best(k); for (const dir of [1, -1]) for (let t = 0; t < 400; t++) { const q = best(m[1] + dir); if (q[0] < m[0] - 1e-9) m = q; else break; }
    let s = (m[1] + m[2] / M) * len, step = len / M; for (let t = 0; t < 24; t++) { const d = v => { const p = place(v); return Math.hypot(p[0] - x, p[1] - z); }; const o = d(s), r = d(s + step), l = d(s - step); if (r < o) s += step; else if (l < o) s -= step; else step /= 2; }
    const p = place(s), yaw = facing(s); return {s, k: Math.floor(s / len), side: (x - p[0]) * Math.cos(yaw) + (z - p[1]) * Math.sin(yaw), off: Math.hypot(x - p[0], z - p[1])};
  };
  // the copies worth drawing round copy k: a few on either side, each place only once (some loops close after a few turns)
  const aroundOf = (scene, copy, which) => k => { const out = []; for (const d of which) { const m = copy(k + d); if (!out.some(o => Math.abs(o.m.x - m.x) + Math.abs(o.m.z - m.z) + Math.abs(o.m.y - m.y) < 0.01 * scene.unit && Math.abs(turn(o.m.yaw, m.yaw)) < 0.01)) out.push({k: k + d, m}); } return out; };

  /* the floor as one smooth picture seen from above, painted from its splats: { data (RGBA), w, h, x0, z0, size (of a texel) } */
  function paintFloor(scene, side) {
    const {store: {t0, t1, t2, who}, n, unit: u, home: H} = scene, g = scene.plan || (scene.plan = planOf(scene, scene.floor));
    // as far as one can walk from the start, and a little beyond
    let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]; const s = scene.store.always ? 0 : standable(g, H.x, H.z);
    if (scene.store.always) { for (let i = 0; i < n; i++) if (t0[i * 4 + 3] & FLOOR) for (let k = 0; k < 2; k++) { const v = t0[i * 4 + 2 * k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } }      // (all of its floor is street)
    else if (s >= 0) { const w = ways(g, s); for (let i = 0; i < w.cost.length; i++) if (w.cost[i] < Infinity) { const p = g.spot(i); for (let k = 0; k < 2; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; } } }
    else { lo = [H.x - 20 * u, H.z - 20 * u]; hi = [H.x + 20 * u, H.z + 20 * u]; }
    for (let k = 0; k < 2; k++) { lo[k] -= 4 * u; hi[k] += 4 * u; }
    const size = Math.max(0.012 * u, Math.max(hi[0] - lo[0], hi[1] - lo[1]) / side), w = Math.ceil((hi[0] - lo[0]) / size), h = Math.ceil((hi[1] - lo[1]) / size), sum = new Float32Array(w * h * 4);
    const whose = who && new Uint8Array(w * h * 4), most = who && new Float32Array(w * h);      // (whose light each spot has, for signs that flicker: as the splat has it that covers most of it)
    for (let i = 0; i < n; i++) {
      const o = i * 4, v = t0[o + 3]; if (!(v & FLOOR)) continue;
      const x = (t0[o] - lo[0]) / size, z = (t0[o + 2] - lo[1]) / size; if (x < 0 || z < 0 || x >= w || z >= h) continue;
      const q = v & 65535, sc = [q & 255, q >> 8, t1[o]].map(b => Math.exp(b / 16 - 10)).sort((a, b) => b - a), r = Math.min(24, Math.max(0.6, Math.sqrt(sc[0] * sc[1]) / size)), R = Math.ceil(r * 1.8), al = t2[o + 3] / 255;
      for (let b = Math.max(0, Math.floor(z - R)); b <= Math.min(h - 1, z + R); b++) for (let a = Math.max(0, Math.floor(x - R)); a <= Math.min(w - 1, x + R); a++) {
        const d = ((a + 0.5 - x) ** 2 + (b + 0.5 - z) ** 2) / (r * r); if (d > 3.2) continue; const f = al * Math.exp(-0.5 * d) , e = (b * w + a) * 4;
        sum[e] += t2[o] * f; sum[e + 1] += t2[o + 1] * f; sum[e + 2] += t2[o + 2] * f; sum[e + 3] += f;
        if (who && f > most[e >> 2]) { most[e >> 2] = f; for (let c = 0; c < 4; c++) whose[e + c] = who[o + c]; }
      }
    }
    // small holes (under a crate, a bin) are filled from what is round them
    const levels = [{w, h, d: sum}]; for (let k = 0; k < 5; k++) { const p = levels[k], q = {w: Math.ceil(p.w / 2), h: Math.ceil(p.h / 2)}; q.d = new Float32Array(q.w * q.h * 4);
      for (let b = 0; b < p.h; b++) for (let a = 0; a < p.w; a++) { const e = (b * p.w + a) * 4, f = ((b >> 1) * q.w + (a >> 1)) * 4, m = p.d[e + 3] > 0 ? Math.min(1, p.d[e + 3]) / p.d[e + 3] : 0; for (let c = 0; c < 4; c++) q.d[f + c] += p.d[e + c] * m; } levels.push(q); }
    for (let k = 4; k >= 0; k--) { const p = levels[k], q = levels[k + 1]; for (let b = 0; b < p.h; b++) for (let a = 0; a < p.w; a++) { const e = (b * p.w + a) * 4; if (p.d[e + 3] >= 0.3) continue; 
        const fa = a / 2 - 0.25, fb = b / 2 - 0.25, a0 = Math.floor(fa), b0 = Math.floor(fb), v = [0, 0, 0, 0];
        for (let j = 0; j < 4; j++) { const x = a0 + (j & 1), y = b0 + (j >> 1); if (x < 0 || y < 0 || x >= q.w || y >= q.h) continue; const f = (y * q.w + x) * 4, m = (j & 1 ? fa - a0 : 1 - fa + a0) * (j >> 1 ? fb - b0 : 1 - fb + b0); if (q.d[f + 3] > 0) for (let c = 0; c < 4; c++) v[c] += q.d[f + c] * m; }
        if (v[3] > 0) for (let c = 0; c < 4; c++) p.d[e + c] += v[c] * 0.3 / v[3]; } }
    const data = new Uint8Array(w * h * 4); for (let i = 0; i < w * h * 4; i += 4) { const f = sum[i + 3]; if (f > 0.02) { data[i] = sum[i] / f; data[i + 1] = sum[i + 1] / f; data[i + 2] = sum[i + 2] / f; data[i + 3] = 255; } }
    return {data, who: whose, w, h, x0: lo[0], z0: lo[1], size};
  }
  Object.assign(globalThis.SplatTide = globalThis.SplatTide || {}, {findFloor, findLoop, paintFloor});
})();
