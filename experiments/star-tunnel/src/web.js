'use strict';
/* Star Tunnel, the network: which stars it has and which of them are joined. It is laid out in stretches of 300 m, each from its own number, so it never repeats and a place always looks the same when you come back to it.
   A star joins stars deeper in than itself, so no link is there twice and signals run away from you. Chosen in the plain round tunnel: it holds on while the wall rolls up. 1 unit = 10 m. */
function makeWeb() {
  const B = 30, SEAM = 1e-6, kept = new Map(); let was = '', from = 0, to = 0, no = 0, out = null;
  const dice = (a, b) => { let x = Math.imul(a + 91, 374761393) ^ Math.imul(b + 2027, 668265263); x = Math.imul(x ^ (x >>> 13), 1274126177); x = Math.imul(x ^ (x >>> 16), 1597334677); return ((x ^ (x >>> 15)) >>> 0) / 4294967296; };
  /** The stars of stretch k: metres from its start, place round the wall, depth, a number; and where that is. */
  function stars(k, o) {
    const s = kept.get(k) || {}; if (s.at) return s; const n = Math.floor(o.many * B / o.far + dice(k, 5 + o.seed)), at = new Float32Array(n * 4), p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const h = (c) => dice(i * 8 + c, k * 131 + o.seed * 7), d = h(0) * B, v = h(1), g = -.04 + Math.pow(h(2), 1.4) * 1.5 * o.deep, r = o.radius * Math.exp(g), a = 2 * Math.PI * v; at.set([d, v, g, h(3)], i * 4); p.set([Math.sin(a) * r, Math.cos(a) * r, d], i * 3); }
    s.at = at; s.p = p; s.n = n; kept.set(k, s); return s;
  }
  function links(k, o) {
    const s = stars(k, o); if (s.links) return s; const res = [], reach = o.pair === 'across' ? Math.max(o.reach, o.radius * 2.4) : o.reach, more = Math.ceil(reach / B), K = o.links, best = new Float64Array(K), who = [];
    for (let i = 0; i < s.n; i++) {
      best.fill(Infinity); who.length = 0; const x = s.p[i * 3], y = s.p[i * 3 + 1], z = s.p[i * 3 + 2], v = s.at[i * 4 + 1];
      for (let m = 0; m <= more; m++) { const q = stars(k + m, o); for (let j = 0; j < q.n; j++) { const dz = q.p[j * 3 + 2] + m * B - z; if (dz < SEAM || dz > reach) continue; const dx = q.p[j * 3] - x, dy = q.p[j * 3 + 1] - y, e = Math.sqrt(dx * dx + dy * dy + dz * dz); if (e > reach) continue;
        if (o.pair === 'round' ? dz > e * .4 : o.pair === 'along' ? dz < e * .8 : o.pair === 'across' && Math.abs(q.at[j * 4 + 1] - v - Math.round(q.at[j * 4 + 1] - v)) < .25) continue;
        const cost = e * (1 + o.loose * 5 * dice(i * 4099 + j, k * 17 + m + 3)); if (cost >= best[K - 1]) continue; let c = K - 1; while (c > 0 && best[c - 1] > cost) { best[c] = best[c - 1]; who[c] = who[c - 1]; c--; } best[c] = cost; who[c] = [q, j, m]; } }
      for (let c = 0; c < K && best[c] < Infinity; c++) { const [q, j, m] = who[c], a = s.at, b = q.at; let dv = b[j * 4 + 1] - v; dv -= Math.round(dv); res.push(a[i * 4], v, a[i * 4 + 2], a[i * 4 + 3], b[j * 4] + m * B - a[i * 4], dv, b[j * 4 + 2], b[j * 4 + 3]); }
    }
    s.links = new Float32Array(res); return s;
  }
  /** z: how far you have flown. o: many, far, deep, radius, reach, links, loose, pair, seed. Gives { no, links, knots, start } : start = where the first stretch begins, seen from you. */
  return (z, o) => {
    const key = JSON.stringify(o), a = Math.floor((z - 1.2 * o.radius - o.reach) / B), b = Math.floor((z + o.far) / B); if (key !== was) { kept.clear(); was = key; out = null; }
    if (!out || a !== from || b !== to) {
      from = a; to = b; for (const k of kept.keys()) if (k < a || k > b + 4) kept.delete(k); const L = [], N = [];
      for (let k = a; k <= b; k++) { const s = links(k, o), put = (src, n, to_) => { const c = new Float32Array(src); for (let i = 0; i < c.length; i += n) c[i] += (k - a) * B; to_.push(c); }; put(s.links, 8, L); put(s.at, 4, N); }
      const join = (l) => { const r = new Float32Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { r.set(x, i); i += x.length; } return r; }; out = { no: ++no, links: join(L), knots: join(N) };
    }
    out.start = a * B - z; return out;
  };
}
