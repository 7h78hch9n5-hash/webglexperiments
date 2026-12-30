/* Splat Tide: the scan that climbs each building by itself (Scan › Direction › Up each building).

   plotsOf: which building stands where, seen from above: a map of small squares, each with the number of the building on it, and for every building how low it begins and how
   high it reaches. A city made in code says so itself (store.plots: boxes, nine numbers each: the building's number, middle x and z, half as wide and deep, cos and sin of its
   turn, from where, up to where). In any other scene the buildings are found in what is there: every peak that stands out clearly from what lies round it is one.
   riseNow: how far the scan has got on each of them at this moment. The engine hands that to the shaders (riseUp in SH_WAVE), which do the rest. */
'use strict';
(() => {
  const MOST = 2047;      // (buildings: their numbers are places in a picture 2048 wide)
  const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

  /* the map of squares; wraps: the scene repeats along z after so much (0: it doesn't) */
  function gridOver(x0, x1, z0, z1, wraps, most) {
    const cell = Math.max(x1 - x0, z1 - z0) / most, nz = Math.max(1, Math.round((z1 - z0) / cell)), cz = (z1 - z0) / nz, nx = Math.max(1, Math.ceil((x1 - x0) / cz));
    return {x: x0, z: z0, cell: cz, nx, nz, wraps, ids: new Uint16Array(nx * nz), list: []};
  }
  // what stands a little way off a wall (signs, ledges, the pavement at its foot) belongs to the nearest building
  function spread(g, by) {
    const {ids, nx, nz} = g; let edge = []; for (let i = 0; i < ids.length; i++) if (ids[i]) edge.push(i);
    for (let r = 0; r < by && edge.length; r++) { const next = []; for (const i of edge) { const a = i % nx, b = (i - a) / nx; for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const c = a + da; let d = b + db; if (c < 0 || c >= nx) continue; if (d < 0 || d >= nz) { if (!g.wraps) continue; d = (d + nz) % nz; } const j = d * nx + c; if (!ids[j]) { ids[j] = ids[i]; next.push(j); } } } edge = next; }
  }
  const middle = g => { const h = g.list.slice(1).map(q => q[1] - q[0]).sort((a, b) => a - b); g.usual = h[Math.floor(h.length * 0.6)] || 1; return g; };

  // from the boxes a city brings
  function fromBoxes(rows, span, wraps, sides) {      // (sides: it repeats sideways as well, after as much)
    const n = rows.length / 9, by = new Map(); let x0 = Infinity, x1 = -Infinity;
    for (let i = 0; i < n; i++) { const [id, x, z, w, d, c, s, lo, hi] = rows.subarray(i * 9, i * 9 + 9), r = Math.hypot(w, d); x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); const q = by.get(id) || by.set(id, {id, lo: Infinity, hi: -Infinity, big: 0, boxes: []}).get(id); q.lo = Math.min(q.lo, lo); q.hi = Math.max(q.hi, hi); q.boxes.push([x, z, w, d, c, s, lo, hi]); if (w * d > q.big) { q.big = w * d; q.x = x; q.z = z; } }
    // the low block a tower stands on goes with the tower
    const all = [...by.values()].sort((a, b) => (b.hi - b.lo) - (a.hi - a.lo)), own = []; for (const q of all) { const on = own.find(o => o.hi - o.lo > 2 * (q.hi - q.lo) && q.boxes.some(([x, z, w, d, c, s]) => { const u = o.x - x, v = o.z - z; return Math.abs(u * c + v * s) < w && Math.abs(v * c - u * s) < d; })); if (on) { on.boxes.push(...q.boxes); on.lo = Math.min(on.lo, q.lo); } else if (own.length < MOST) own.push(q); }
    const g = sides ? gridOver(0, span, -span, 0, wraps, 1200) : gridOver(x0 - span / 90, x1 + span / 90, -span, 0, wraps, 900); g.sides = !!sides; g.list = [[0, 0]]; g.boxes = own.map(q => q.boxes); const {cell, nx, nz, ids} = g;
    for (let k = own.length - 1; k >= 0; k--) { const q = own[k]; g.list[k + 1] = [q.lo, q.hi]; for (const [x, z, w, d, c, s] of q.boxes) { const r = Math.hypot(w, d); for (let j = Math.floor((z - r - g.z) / cell); j <= (z + r - g.z) / cell; j++) for (let i = Math.max(sides ? -nx : 0, Math.floor((x - r - g.x) / cell)); i <= Math.min(sides ? 2 * nx : nx - 1, (x + r - g.x) / cell); i++) { const u = g.x + (i + 0.5) * cell - x, v = g.z + (j + 0.5) * cell - z; if (Math.abs(u * c + v * s) > w || Math.abs(v * c - u * s) > d) continue; const b = wraps ? ((j % nz) + nz) % nz : j; if (b >= 0 && b < nz) ids[b * nx + (i + nx) % nx] = k + 1; } } }      // (the tallest last, so it stands over its neighbours)
    spread(g, sides ? 2 : Math.ceil(span / 130 / cell));      // (a map's streets run close by the towers: they stay dark)
    return middle(g);
  }

  // from the splats of any scene
  function fromSplats(scene, wraps) {
    const {pos, n, store: st, home: H} = scene, far = scene.farR || Infinity, {t0, t1, t2} = st, kinds = !!st.towers, ok = i => { const w = t0[i * 4 + 3], k = Math.floor(w / 262144); return t2[i * 4 + 3] > 90 && !(w & 196608) && (!kinds || k > 0 && k < 8) && Math.hypot(pos[i * 3] - H.x, pos[i * 3 + 1] - H.y, pos[i * 3 + 2] - H.z) < far; };
    const xs = [], zs = []; for (let i = 0, s = Math.max(1, Math.floor(n / 40000)); i < n; i += s) if (ok(i)) { xs.push(pos[i * 3]); zs.push(pos[i * 3 + 2]); } if (xs.length < 50) return null; xs.sort((a, b) => a - b); zs.sort((a, b) => a - b);
    const e = Math.floor(xs.length * 0.005), g = wraps ? gridOver(xs[e], xs[xs.length - 1 - e], -wraps, 0, wraps, 600) : gridOver(xs[e], xs[xs.length - 1 - e], zs[e], zs[zs.length - 1 - e], 0, 600), {cell, nx, nz, ids} = g, N = nx * nz, top = new Float32Array(N).fill(-Infinity), low = new Float32Array(N).fill(Infinity);
    const put = (x, y, z) => { const a = Math.floor((x - g.x) / cell); let b = Math.floor((z - g.z) / cell); if (wraps) b = ((b % nz) + nz) % nz; if (a < 0 || a >= nx || b < 0 || b >= nz) return; const i = b * nx + a; if (y > top[i]) top[i] = y; if (y < low[i]) low[i] = y; };
    for (let i = 0; i < n; i++) {
      if (!ok(i)) continue; const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], w = t0[i * 4 + 3], s = [Math.exp((w & 255) / 16 - 10), Math.exp((w >> 8 & 255) / 16 - 10), Math.exp(t1[i * 4] / 16 - 10)]; put(x, y, z); if (Math.max(...s) < 0.6 * cell) continue;
      // a large piece covers all the squares it lies over
      const q = [1, 2, 3].map(k => t1[i * 4 + k] / 127.5 - 1), qw = Math.sqrt(Math.max(0, 1 - q[0] * q[0] - q[1] * q[1] - q[2] * q[2])), [a, b, c] = q, R = [[1 - 2 * (b * b + c * c), 2 * (a * b + qw * c), 2 * (a * c - qw * b)], [2 * (a * b - qw * c), 1 - 2 * (a * a + c * c), 2 * (b * c + qw * a)], [2 * (a * c + qw * b), 2 * (b * c - qw * a), 1 - 2 * (a * a + b * b)]], o = [0, 1, 2].sort((p, r) => s[r] - s[p]), m = o.slice(0, 2).map(k => Math.min(8, Math.ceil(1.3 * s[k] / cell)));
      for (let u = -m[0]; u <= m[0]; u++) for (let v = -m[1]; v <= m[1]; v++) { const p = 1.3 * s[o[0]] * u / Math.max(1, m[0]), r = 1.3 * s[o[1]] * v / Math.max(1, m[1]); put(x + p * R[o[0]][0] + r * R[o[1]][0], y + p * R[o[0]][1] + r * R[o[1]][1], z + p * R[o[0]][2] + r * R[o[1]][2]); }
    }
    // the ground: the lowest there is round about
    const B = 16, bx = Math.ceil(nx / B), bz = Math.ceil(nz / B), flat = new Float32Array(bx * bz).fill(Infinity), under = new Float32Array(bx * bz); for (let i = 0; i < N; i++) { const a = i % nx, b = ((i - a) / nx / B | 0) * bx + (a / B | 0); if (low[i] < flat[b]) flat[b] = low[i]; }
    for (let b = 0; b < bz; b++) for (let a = 0; a < bx; a++) { let v = Infinity; for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) { const c = a + p; let d = b + q; if (wraps) d = (d + bz) % bz; if (c >= 0 && c < bx && d >= 0 && d < bz) v = Math.min(v, flat[d * bx + c]); } under[b * bx + a] = v; }
    const foot = i => { const a = i % nx; return under[((i - a) / nx / B | 0) * bx + (a / B | 0)]; }, over = new Float32Array(N); let order = []; for (let i = 0; i < N; i++) if (top[i] > -Infinity) { over[i] = top[i] - foot(i); order.push(i); } if (!order.length) return null; order.sort((a, b) => over[b] - over[a]);
    const tall = over[order[Math.floor(order.length * 0.02)]]; order = order.slice(0, order.findIndex(i => over[i] < 0.12 * tall) + 1 || order.length);
    // from the highest square down: one that touches nothing yet begins a building, one between two decides whether they are one
    const of = new Int32Array(N), up = [0], peak = [0], many = [0], root = k => { while (up[k] !== k) k = up[k] = up[up[k]]; return k; };
    for (const i of order) { const a = i % nx, b = (i - a) / nx, near = []; for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const c = a + p; let d = b + q; if (wraps) d = (d + nz) % nz; if (c < 0 || c >= nx || d < 0 || d >= nz) continue; const k = of[d * nx + c] && root(of[d * nx + c]); if (k && !near.includes(k)) near.push(k); }
      if (!near.length) { up.push(up.length); peak.push(over[i]); many.push(1); of[i] = up.length - 1; continue; } near.sort((p, r) => peak[r] - peak[p]); let k = near[0]; for (const m of near.slice(1)) if (peak[m] - over[i] < 0.3 * peak[m] || many[m] < 14 || many[k] < 14) { up[m] = k; many[k] += many[m]; } of[i] = k; many[k]++; }
    const no = new Map(), lo = [0], hi = [0]; for (const i of order) { const k = root(of[i]); if (many[k] < 14) continue; if (!no.has(k)) { if (no.size >= MOST) continue; no.set(k, no.size + 1); lo.push(Infinity); hi.push(-Infinity); } const q = ids[i] = no.get(k); lo[q] = Math.min(lo[q], low[i]); hi[q] = Math.max(hi[q], top[i]); }
    if (!no.size) return null; g.list = lo.map((v, i) => [v, hi[i]]); spread(g, 5); return middle(g);
  }

  function plotsOf(scene) {
    if (scene.plots !== undefined) return scene.plots; const st = scene.store, l = st.loop, wraps = scene.bend ? Math.abs(st.air.along[2]) : l && Math.abs(l.a.x - l.b.x) < 1e-3 && Math.abs(Math.sin(l.a.yaw - l.b.yaw)) < 1e-3 ? Math.abs(l.a.z - l.b.z) : 0; if (scene.bend && !st.bend.warp) return scene.plots = null;      // (streets that run up walls: there up is not one way)
    return scene.plots = st.plots && st.plots.length ? fromBoxes(st.plots, wraps, wraps, !!st.map) : fromSplats(scene, wraps);
  }

  /* For every building: its foot, how high it is, how far apart its lines are if several climb it one behind the other, and how many; how many seconds the scan takes for one unit there, how long ago it set out, and the time before, and in how many seconds it
     sets out again. On their own and on the beat all of that follows from the building's number and the clock, so a moment repeats. A hit (S.sweeps: the sound's, or Scan pressed)
     sends some of those on their way that are at rest. Seconds are real ones here: S.scanT runs scansp times as fast. */
  const LONG = 1e6;
  function riseNow(g, P, S, wide) {
    const n = g.list.length, D = g.now || (g.now = new Float32Array(2048 * 4 * 2)), sp = Math.max(P.scansp, 1e-3), pace = g.usual / 4 * sp, many = Math.max(0.02, Math.min(1, P.risemany)), beat = P.risewhen === 'beat' || P.risewhen === 'bar', own = P.risewhen === 'own', lines = Math.max(1, Math.round(P.riselines || 1)), spb = S.spb * (P.risewhen === 'bar' ? 4 : 1), at = beat ? S.beats / (P.risewhen === 'bar' ? 4 : 1) : S.scanT;
    let R = S.risen; if (!R || R.g !== g) R = S.risen = {g, seen: -1, on: new Float64Array(n).fill(-LONG), was: new Float64Array(n).fill(-LONG)};
    const calls = S.sweeps.filter(q => q.n > R.seen); if (calls.length) R.seen = calls[calls.length - 1].n;
    for (let i = 1; i < n; i++) {
      const [lo, hi] = g.list[i], v = pace * 2 ** ((2 * hash(i, 1) - 1) * 2 * P.risevar), tall = hi - lo, gap = tall / lines, lasts = (tall + 12 * wide) / v, ages = [], o = i * 4; let next = LONG;
      if (own || beat) {      // its turns: each as long as it takes `many` of them to be under way at a time; within its turn it sets out at a moment of its own
        const unit = beat ? spb : 1 / sp, need = beat ? Math.ceil(lasts / unit - 1e-6) : lasts / unit, turn = beat ? Math.max(1, Math.round(need / many)) : need / many, room = turn - need, late = beat ? Math.floor(hash(i, 2) * turn) : hash(i, 2) * turn, k = Math.floor((at + late) / turn);
        for (let q = k + 1; q > k - 3; q--) { const wait = hash(i, 3 + (((q % 4096) + 4096) % 4096)) * (room + (beat ? 1 : 0)), age = (at - (q * turn - late + (beat ? Math.min(room, Math.floor(wait)) : wait))) * unit; if (age < 0) next = Math.min(next, -age); else ages.push(age); }
      }
      const clash = (a, b) => Math.abs(a - b) < lasts; let called = S.clock - R.on[i];
      for (const c of calls) { if (called < lasts || ages.some(a => a < lasts) || c.s < LONG && hash(i, 7 + c.n % 4096) > many * c.s) continue; R.was[i] = R.on[i]; R.on[i] = c.t + (c.s < LONG ? 0.25 : 1.6) * hash(i, 5 + c.n % 4096); called = S.clock - R.on[i]; }
      let last = ages[0], before = ages[1]; const gone = S.clock - R.was[i];
      if (called < LONG / 2) { const all = ages.filter(a => !clash(a, called)).concat(called, gone).filter(a => a >= 0).sort((a, b) => a - b); if (called < 0) next = Math.min(next, -called); last = all[0]; before = all[1]; }
      D[o] = lo; D[o + 1] = tall; D[o + 2] = gap; D[o + 3] = lines; const p = 8192 + o; D[p] = 1 / v; D[p + 1] = last === undefined ? LONG : last; D[p + 2] = before === undefined ? LONG : before; D[p + 3] = next;
    }
    return D;
  }
  /* the scan as rings of light round each building, for towers that are drawn as outlines only: eight numbers a side (from where, -1, to where, 0), into `into`; how many sides there are */
  function ringsOf(g, into, most) {
    let n = 0; if (!g.boxes) return 0; const D = g.now, off = g.usual / 900;
    g.boxes.forEach((boxes, i) => { const o = (i + 1) * 4, sec = D[8192 + o]; for (const age of [D[8193 + o], D[8194 + o]]) for (let j = 0; j < D[o + 3]; j++) {
      const y = D[o] + age / sec - j * D[o + 2]; if (y < D[o]) break; if (y > D[o] + D[o + 1]) continue;
      for (const [x, z, w, d, c, s, lo, hi] of boxes) { if (y < lo || y > hi || n + 4 > most) continue; const at = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => [x + p * (w + off) * c - q * (d + off) * s, z + p * (w + off) * s + q * (d + off) * c]); for (let e = 0; e < 4; e++) { const a = at[e], b = at[(e + 1) % 4]; into.set([a[0], y, a[1], -1, b[0], y, b[1], 0], n++ * 8); } } } });
    return n;
  }
  // which building stands at a spot of the scene as it was made (0: none)
  function plotAt(g, x, z) { let a = Math.floor((x - g.x) / g.cell), b = Math.floor((z - g.z) / g.cell); if (g.sides) a = ((a % g.nx) + g.nx) % g.nx; if (g.wraps) b = ((b % g.nz) + g.nz) % g.nz; return a < 0 || a >= g.nx || b < 0 || b >= g.nz ? 0 : g.ids[b * g.nx + a]; }
  Object.assign(globalThis.SplatTide = globalThis.SplatTide || {}, {plotsOf, riseNow, ringsOf, plotAt});
})();
