/* Splat Tide: things that happen in the modern map's city, for the eye and for a tracker to lock onto (Tracker › Lock onto › City events). Four kinds:
     cars       one bright car races along a freeway, its light trailing behind it
     planes     one crosses above the roofs, with a thin line down to the ground under it
     beacons    the top of a tower flares up: a beam, and rings that spread from the roof and over the streets
     arcs       a light leaps from one tower to another
   Each follows from its number and the clock alone; only where it takes place is settled when it is first seen (somewhere in the picture) and kept. All of it is pieces of line, drawn by mapview.js. */
'use strict';
(() => {
  const TAU = 2 * Math.PI, hash = (n, k) => { const v = Math.sin(n * 12.9898 + k * 78.233 + 0.137) * 43758.5453; return v - Math.floor(v); }, clamp = v => v < 0 ? 0 : v > 1 ? 1 : v, ease = v => { v = clamp(v); return v * v * (3 - 2 * v); }, mix = (a, b, t) => a + (b - a) * t;
  const LIFE = {car: 6.5, plane: 10, beacon: 4, arc: 5}, KINDS = [['car', 'mpevcar'], ['plane', 'mpevplane'], ['beacon', 'mpevbeacon'], ['arc', 'mpevarc']], STEP = 14, MOST = 3000;

  // how high the land is at a spot, in the picture (Relief counted in)
  function mapLand(map, x, z, relief) { const L = map.land, n = L.n, S = map.size, u = ((x % S) + S) % S / L.cell, v = ((-z % S) + S) % S / L.cell, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, at = (i, j) => L.h[i % n + n * (j % n)]; return relief * mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b); }

  // the ones under way: [number, kind, age in seconds, how strong]
  function under(P, S) {
    const on = KINDS.filter(([, k]) => P[k] !== 'off').map(([k]) => k), l = []; if (!on.length || !(P.mpev > 0.001)) return l; const many = Math.max(1, Math.round(P.mpevn)), kind = n => on[Math.floor(hash(n, 1) * on.length)], add = (n, age, s) => { const k = kind(n); if (age >= 0 && age < LIFE[k]) l.push([n, k, age, s]); };
    if (P.mpevwhen === 'own') for (let i = 0; i < many; i++) { const turn = 6.5 + 3 * hash(i, 2), t = S.evT / turn + hash(i, 3), n = Math.floor(t); for (let q = 0; q < 2; q++) add((n - q) * 64 + i, (t - n + q) * turn, 1); }
    else if (P.mpevwhen === 'beat' || P.mpevwhen === 'bar') { const bar = P.mpevwhen === 'bar' ? 4 : 1, sec = S.spb * bar, b = S.beats / bar, each = Math.max(1, Math.round(many * sec / 7)); for (let n = Math.floor(b); n >= 0 && (b - n) * sec < 10; n--) for (let i = 0; i < each; i++) add(1e6 + n * 16 + i, (b - n) * sec, 1); }
    for (const q of S.called) for (let i = 0; i < Math.max(1, Math.round(many / 4)); i++) add(2e6 + q.n * 16 + i, S.clock - q.t, 0.4 + 0.6 * q.s);
    return l.slice(0, 28);
  }

  /* what is to be drawn now. into: room for MOST pieces, 14 numbers each (as map.segs; kind 8; the width: up to 50 so many times the usual one, over 50 a soft glow that many units less 50 wide).
     Gives {n: how many, heads: [{x, y, z, w, id}]}, the spots a tracker may follow */
  function cityEvents(scene, P, S, c, into) {
    const map = scene.store.map, R = P.mprelief, size = P.mpevsize, land = (x, z) => mapLand(map, x, z, R), near = v => v - map.size * Math.round(v / map.size), heads = [], held = S.events; let n = 0;
    const piece = (a, b, light, wide = 1) => { if (n < MOST && light > 0.004) into.set([a[0], a[1], a[2], 0, b[0], b[1], b[2], 1, 8, light * P.mpev, wide, -1, 0, 0], n++ * STEP); }, glow = (p, r, light) => piece([p[0] - 0.05, p[1], p[2]], [p[0] + 0.05, p[1], p[2]], light, 50 + r * size);
    const ring = (x, y, z, r, light, wide, onLand) => { const m = Math.min(64, Math.max(16, Math.round(r * 2.5))); let a = null; for (let i = 0; i <= m; i++) { const X = x + Math.cos(i / m * TAU) * r, Z = z + Math.sin(i / m * TAU) * r, b = [X, onLand ? land(X, Z) + 0.25 : y, Z]; if (a) piece(a, b, light, wide); a = b; } };
    // what the picture shows most of: the ground before the camera, or under it
    const f = c.look, l = Math.hypot(f[0], f[2]) || 1, high = Math.max(4, c.y - land(c.x, c.z)), far = f[1] < -0.02 ? Math.min(85 + high * 0.4, high / -f[1] * l) : 85, mid = [c.x + f[0] / l * far, c.z + f[2] / l * far], wide = 24 + 0.42 * Math.hypot(far, high);
    const up = P.mprise === 'fly' ? ease(Math.min(1, (1 - (c.over || 0)) / 0.55) * 1.7 - 0.35) * P.mptall : P.mptall, tower = i => { const t = map.tops, x = mid[0] + near(t[i * 4] - mid[0]), z = mid[1] + near(t[i * 4 + 1] - mid[1]); return [x, t[i * 4 + 3] * R + t[i * 4 + 2] * up, z, i]; };
    // where one takes place
    const settle = (no, kind) => {
      const towers = []; for (let i = 0; i < map.tops.length / 4; i++) { if (map.tops[i * 4 + 2] < 10) continue; const t = tower(i); if (Math.hypot(t[0] - mid[0], t[2] - mid[1]) < wide) towers.push(t); }
      const pick = (l, k) => l[Math.floor(hash(no, k) * l.length)];
      if (kind === 'beacon' && towers.length) return {t: pick(towers, 5)[3]};
      if (kind === 'arc' && towers.length > 1) { const a = pick(towers, 5), others = towers.filter(b => { const d = Math.hypot(a[0] - b[0], a[2] - b[2]); return d > 22 && d < 120; }); if (others.length) return {t: a[3], to: pick(others, 6)[3]}; }
      if (kind === 'car') { const l = []; map.ways.forEach((w, k) => { for (let i = 0; i < w.length / 2 - 1; i++) if (Math.hypot(near(w[i * 2] - mid[0]), near(w[i * 2 + 1] - mid[1])) < wide * 0.8) l.push([k, i]); }); if (l.length) { const [k, i] = pick(l, 5); return {way: k, i, dir: hash(no, 6) < 0.5 ? 1 : -1}; } }
      const a = hash(no, 7) * TAU, r = Math.sqrt(hash(no, 8)) * wide * 0.55; return {air: true, x: mid[0] + Math.cos(hash(no, 9) * TAU) * r, z: mid[1] + Math.sin(hash(no, 9) * TAU) * r, a, h: 22 + 26 * hash(no, 10)};
    };
    if (held.of !== map) { held.clear(); held.of = map; } const all = under(P, S), live = new Set(all.map(e => e[0])); for (const k of held.keys()) if (!live.has(k)) held.delete(k);
    for (const [no, kind, age, s] of all) {
      let q = held.get(no); if (!q) held.set(no, q = settle(no, kind)); const life = LIFE[kind], env = s * ease(age / 0.35) * ease((life - age) / 0.9), id = no % 1e6 + (no >= 1e6 ? 5e5 : 0), head = (p, w) => heads.push({x: p[0], y: p[1], z: p[2], w: w * Math.min(1, env * 1.4), id});
      if (q.way !== undefined) {
        const w = map.ways[q.way], N = w.length / 2 - 1, unit = map.size / N, lane = -q.dir * 0.62, at = d => { const k = q.i + q.dir * d / unit, i = Math.floor(k), f = k - i, m = ((i % N) + N) % N, X = mid[0] + near(w[m * 2] - mid[0]), Z = mid[1] + near(w[m * 2 + 1] - mid[1]), dx = near(w[m * 2 + 2] - w[m * 2]), dz = near(w[m * 2 + 3] - w[m * 2 + 1]), l = Math.hypot(dx, dz) || 1, x = X + dx * f - dz / l * lane, z = Z + dz * f + dx / l * lane; return [x, land(x, z) + 0.35, z]; };
        const d = (age - life * 0.5) * (20 + 12 * hash(no, 11)), tail = Math.min(26, 8 + age * 20), m = 14; let a = at(d); const p = a; glow(p, 2.6, env * 0.5); glow(p, 0.7, env); for (let i = 1; i <= m; i++) { const b = at(d - tail * i / m); if (Math.hypot(b[0] - a[0], b[2] - a[2]) < 20) piece(a, b, env * 1.3 * (1 - (i - 0.5) / m) ** 1.6, 1.5 * size); a = b; } head(p, 1);
      } else if (q.air) {
        const v = 13, X = d => [q.x + Math.cos(q.a) * d, 0, q.z + Math.sin(q.a) * d], d = (age - life / 2) * v, g = land(q.x, q.z), high_ = Math.max(g, land(...[0, 2].map(i => X(d)[i]))) * 0.5 + g * 0.5 + q.h, at = e => { const p = X(e); p[1] = high_; return p; }, p = at(d), foot = land(p[0], p[2]), m = 10, tail = Math.min(34, age * v); let a = p;
        for (let i = 1; i <= m; i++) { const b = at(d - tail * i / m); piece(a, b, env * 0.8 * (1 - (i - 0.5) / m) ** 1.4, 0.8 * size); a = b; } const C = Math.cos(q.a), D = Math.sin(q.a), W = 1.7 * size; for (const e of [1, -1]) piece(p, [p[0] - C * W * 0.7 - D * W * e, p[1], p[2] - D * W * 0.7 + C * W * e], env, 1.2 * size);
        piece(p, [p[0], foot, p[2]], env * 0.28, 0.5); ring(p[0], 0, p[2], 1.6 * size, env * 0.6, 0.7, true); glow(p, 2.2, env * (0.35 + 0.5 * Math.max(0, Math.sin(age * TAU * 1.1)) ** 8)); head(p, 0.9);
      } else {
        const t = tower(q.t); if (q.to === undefined) {
          const flash = Math.exp(-age * 1.1), tall = 26 * ease(age / 0.5); for (let i = 0; i < 6; i++) piece([t[0], t[1] + tall * i / 6, t[2]], [t[0], t[1] + tall * (i + 1) / 6, t[2]], env * (0.25 + flash) * (1 - i / 6) ** 1.5, 1.3 * size); glow(t, 4, env * (0.25 + 0.6 * flash)); glow(t, 1, env);
          for (let i = 0; i < 3; i++) { const e = (age - i * 0.7) / 2.2; if (e > 0 && e < 1) ring(t[0], t[1], t[2], (1 + 9 * e) * size, env * (1 - e) ** 1.4, 1); } const e = age / life; ring(t[0], 0, t[2], 3 + 34 * (1 - (1 - e) ** 2) * size, s * ease(age / 0.3) * (1 - e) ** 1.5, 1.2, true); head(t, 1);
        } else {
          const b = tower(q.to), far = Math.hypot(b[0] - t[0], b[2] - t[2]), go = 2.8, at = k => [mix(t[0], b[0], k), mix(t[1], b[1], k) + 4 * k * (1 - k) * (6 + far * 0.3), mix(t[2], b[2], k)], k1 = ease(age / go), k0 = ease((age - 1.6) / (go + 0.4)), m = 28; let a = at(k0); for (let i = 1; i <= m; i++) { const e = at(mix(k0, k1, i / m)); piece(a, e, s * (0.25 + 0.9 * (i / m) ** 2), 1.1 * size); a = e; }
          const p = at(k1), on = k1 < 1 ? env : env * Math.exp(-(age - go) * 1.6); glow(p, 2.6, on * 0.55); glow(p, 0.8, on); if (age < 1.4) ring(t[0], t[1], t[2], (1 + 5 * age / 1.4) * size, s * (1 - age / 1.4), 1); if (age > go) { const e = (age - go) / (life - go); ring(b[0], b[1], b[2], (1 + 8 * e) * size, s * (1 - e) ** 1.4, 1.2); } if (age < life - 0.6) head(p, 1);
        }
      }
    }
    return {n, heads};
  }
  /* Streets that flash: a stretch of street lights up at once and fades, and its light falls on whatever is round it. They are handed over as beams, as the lasers are (engine.js beamsNow), each a straight piece of the street;
     so they light the scene in both ways of drawing. When they come goes as for the lasers; where one is, is settled when it is first seen. most: how many beams there is room for */
  function streetFlashes(scene, P, S, c, most) {
    S.lit = []; if (!(P.mpfl > 0.001)) { S.flashes.clear(); return []; }
    const map = scene.store.map; if (S.flashes.of !== map) { S.flashes.clear(); S.flashes.of = map; } const R = P.mprelief, near = v => v - map.size * Math.round(v / map.size), land = (x, z) => mapLand(map, x, z, R), due = [], each = Math.round(P.mpfn), lasts = P.mpflen, longest = lasts * 1.3;
    if (P.mpfwhen === 'own') for (let n = Math.floor(S.streetT); n >= 0 && (S.streetT - n - 1) / P.mpfrate < longest && due.length < 40; n--) due.push([n, (S.streetT - n - 0.8 * hash(n, 1)) / P.mpfrate, 1]);
    else if (P.mpfwhen === 'beat' || P.mpfwhen === 'bar') { const bar = P.mpfwhen === 'bar' ? 4 : 1; for (let b = Math.floor(S.beats / bar); b >= 0 && (S.beats - b * bar) * S.spb < longest + 0.5 && due.length < 40; b--) for (let j = 0; j < each; j++) due.push([1e5 + b * 16 + j, (S.beats - b * bar) * S.spb - j * 0.05, 1]); }
    for (const q of S.streets) for (let j = 0; j < each; j++) due.push([3e5 + q.n * 16 + j, S.clock - q.t - j * 0.05, q.s]);
    const f = c.look, l = Math.hypot(f[0], f[2]) || 1, high = Math.max(4, c.y - land(c.x, c.z)), far = f[1] < -0.02 ? Math.min(60 + high * 0.4, high / -f[1] * l) : 60, mid = [c.x + f[0] / l * far, c.z + f[2] / l * far], wide = 20 + 0.4 * Math.hypot(far, high), {from, main, at} = map.roads;
    // the street that goes on where this one ends, in the same direction: [which, its first place, which way along it]
    const next = (x, z, ux, uz, no) => { let best = null, D = 4.5; for (let i = 0; i < main.length; i++) { if (i === no) continue; for (const [k, go] of [[from[i], 1], [from[i + 1] - 1, -1]]) { const dx = near(at[k * 2] - x), dz = near(at[k * 2 + 1] - z), d = Math.hypot(dx, dz); if (d >= D || dx * ux + dz * uz < -0.3 || d > 0.6 && (dx * ux + dz * uz) / d < 0.9) continue; const vx = near(at[(k + go) * 2] - at[k * 2]), vz = near(at[(k + go) * 2 + 1] - at[k * 2 + 1]); if ((vx * ux + vz * uz) / (Math.hypot(vx, vz) || 1) < 0.94) continue; D = d; best = [i, k, go]; } } return best; };
    const plant = n => {
      const found = [], all = P.mpfkind; for (let i = 0; i < main.length; i++) { if (all === 'main' && !main[i] || all === 'side' && main[i]) continue; for (let k = from[i]; k < from[i + 1]; k++) if (Math.abs(near(at[k * 2] - mid[0])) < wide && Math.abs(near(at[k * 2 + 1] - mid[1])) < wide) found.push([i, k]); } if (!found.length) return {p: [], d: [], hit: 0};
      const [i, k] = found[Math.floor(hash(n, 4) * found.length)], long = P.mpflong * (0.6 + 0.8 * hash(n, 5)), hit = hash(n, 6), x0 = mid[0] + near(at[k * 2] - mid[0]), z0 = mid[1] + near(at[k * 2 + 1] - mid[1]), run = e => { const p = []; let x = x0, z = z0, left = long * (e < 0 ? hit : 1 - hit) + 5, i_ = i, go = e, ux = 0, uz = 0; for (let q = k; left > 0;) { q += go; if (q < from[i_] || q >= from[i_ + 1]) { const on = next(x, z, ux, uz, i_); if (!on) break; [i_, q, go] = on; } const dx = near(at[q * 2] - x), dz = near(at[q * 2 + 1] - z), l = Math.hypot(dx, dz), m = Math.max(1, Math.ceil(l / 4)); for (let g = 1; g <= m && left > 0; g++) { p.push([x + dx * g / m, z + dz * g / m]); left -= l / m; } x += dx; z += dz; if (l > 0.1) { ux = dx / l; uz = dz / l; } } return p; };
      const back = run(-1), p = [...back.reverse(), [x0, z0], ...run(1)], d = [0]; for (let q = 1; q < p.length; q++) d.push(d[q - 1] + Math.hypot(p[q][0] - p[q - 1][0], p[q][1] - p[q - 1][1])); return {p, d, hit: d[back.length]};
    };
    // as few straight pieces as follow it closely, up hill and down
    const fit = q => { q.R = R; const v = q.p.map(([x, z]) => [x, land(x, z) + 0.45, z]); q.cuts = v.length > 1 ? [0] : []; for (let a = 0; a < v.length - 1;) { let e = a + 1; for (let b = a + 2; b < v.length; b++) { const D = [0, 1, 2].map(i => v[b][i] - v[a][i]), L2 = D[0] ** 2 + D[1] ** 2 + D[2] ** 2; let ok = true; for (let m = a + 1; m < b && ok; m++) { const w = [0, 1, 2].map(i => v[m][i] - v[a][i]), t = (w[0] * D[0] + w[1] * D[1] + w[2] * D[2]) / L2; ok = Math.hypot(...w.map((s, i) => s - D[i] * t)) < 0.4; } if (!ok) break; e = b; } q.cuts.push(e); a = e; } q.v = v; };
    const out = [], live = new Set(); due.sort((a, b) => a[1] - b[1]);
    for (const [n, age, s] of due) {
      const life = lasts * (0.7 + 0.6 * hash(n, 3)); if (age < 0 || age >= life || out.length >= most) continue; live.add(n); let q = S.flashes.get(n); if (!q) S.flashes.set(n, q = plant(n)); if (q.R !== R) fit(q); if (!q.cuts.length) continue;
      const env = Math.min(1, age / 0.03) * (1 - age / life) ** 1.8, w = P.mpfl * env * s * (0.7 + 0.3 * hash(n, 8)), open = P.mpfhow === 'run' ? age * Math.max(60, P.mpflong * 2.2) + 2 : 1e6, a0 = q.hit - open, a1 = q.hit + open;
      for (let i = 0; i + 1 < q.cuts.length && out.length < most; i++) { const a = q.cuts[i], b = q.cuts[i + 1], from = Math.max(a0, q.d[a]), to = Math.min(a1, q.d[b]); if (to - from < 0.2) continue; const A = q.v[a], B = q.v[b], L = q.d[b] - q.d[a], pt = d => A.map((v, e) => mix(v, B[e], (d - q.d[a]) / L)), p = pt(from), e = pt(to), D = e.map((v, i) => v - p[i]), len = Math.hypot(...D); out.push({n, street: true, p, foot: p, ax: D.map(v => v / len), len, w, col: P.mpflrgb, reach: P.mpfreach, wide: P.mpfwide * 0.05 * scene.unit, haze: P.mpfhaze}); }
      const h = q.v[q.v.length >> 1]; S.lit.push({x: h[0], y: h[1], z: h[2], w: Math.min(1, env * 1.5), id: 7e5 + n % 2e5});
    }
    for (const n of S.flashes.keys()) if (!live.has(n)) S.flashes.delete(n); return out;
  }
  Object.assign(globalThis.SplatTide = globalThis.SplatTide || {}, {streetFlashes, cityEvents, mapLand, EVENTS: {STEP, MOST}});
})();
