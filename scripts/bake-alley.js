/* Bakes Splat Tide's neon alley (experiments/splat-tide/src/alley.js) into one closed, textured street for the headset page (experiments/neon-alley-vr/).
   The alley's own code builds and lights the place, far finer than the live page does; here every flat piece, bar and ball it puts up is kept as a real
   surface with a small picture on it (one splat = one dot of that picture), which a headset draws in a fraction of the time that millions of splats take.
   alley.js itself is only read and patched in memory. Needs `sharp` (npm i sharp --no-save) and about 8 GB of memory:  node scripts/bake-alley.js
   Writes colour-<n>.webp (tiles of 2048 of the colour pages) and alley.bin.gz (surfaces, whose light is whose, holes, air, lamps), read by src/load.js. */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
let sharp; try { sharp = require('sharp'); } catch (e) { console.error('This needs the image library sharp: npm i sharp --no-save'); process.exit(1); }
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'experiments/neon-alley-vr/data'), SRC = path.join(ROOT, 'experiments/splat-tide/src/alley.js');
const t0 = Date.now(), say = s => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(4) + ' s  ' + s);
const PAGE = 4096, FINE = +process.env.FINE || 1;

// ---------- the alley's code, with ears ----------
require(SRC);
let code = globalThis.SplatTide.alleyWorker.toString();
const patch = (a, b) => { const n = code.split(a).length - 1; if (n !== 1) throw new Error('alley.js changed: found ' + n + ' times: ' + a.slice(0, 70)); code = code.replace(a, () => b); };
patch('S = new Float32Array(cap), K = new Uint8Array(cap),', 'S = new Float32Array(cap), K = new Uint8Array(cap), TX = new Int32Array(cap), pieces = [],');
patch('S = g(S); K = g(K); };', 'S = g(S); K = g(K); TX = g(TX); };');
patch('S[n] = s; K[n] = k;\n', 'S[n] = s; K[n] = k; TX[n] = m.t;\n');
// flat pieces: an even grid of dots, finer where you can come near
patch('if (lu <= 0 || lv <= 0) return; sp /= fine;', 'if (lu <= 0 || lv <= 0) return; sp /= fine * NEAR(o[1] + min(0, v[1] * lv), kind, sp);');
patch('su = lu / ku, sv = lv / kv;\n', 'su = lu / ku, sv = lv / kv; const pc = {t: 0, o: [...o], u: [...u], v: [...v], n: [nx, ny, nz], lu, lv, w: ku, h: kv, from: n, floor: kind & 1}; pieces.push(pc);\n');
patch('const a = (i + 0.5 + (rnd() - 0.5) * 0.7) * su, b = (j + 0.5 + (rnd() - 0.5) * 0.7) * sv;', 'const a = (i + 0.5) * su, b = (j + 0.5) * sv; m.t = j * ku + i;');
patch('nx, ny, nz, max(su, sv), kind);\n        }\n      }', 'nx, ny, nz, max(su, sv), kind);\n        } pc.to = n;\n      }');
// bars: a tube, its picture wound round it
patch('s = thin ? r * 1.3 : sp / fine, k = thin ? 1 : max(5, round(TAU * r / s)), ks = max(1, round(l / s));', 's = thin ? 0.03 : sp / fine / min(1.7, NEAR(min(p[1], q[1]), 0)), k = thin ? 3 : max(5, round(TAU * r / s)), ks = max(1, round(l / s)), tr = r * sqrt(l / ks / (r * 1.3) / k); const pc = {t: 1, p: [...p], q: [...q], r, taper, e, f, w: k, h: ks, from: n}; pieces.push(pc);');
patch('const b = (j + rnd()) / ks, w = (i + rnd()) / k * TAU,', 'm.t = j * k + i; const b = (j + 0.5) / ks, w = (i + 0.5) / k * TAU,');
patch('thin ? r * 1.7 : s, kind | (r < 0.03 ? 2 : 0) | (thin ? 4 : 0));\n        }', 'thin ? tr * 1.7 : s, kind | (r < 0.03 ? 2 : 0) | (thin ? 4 : 0));\n        } pc.to = n;');
// balls: rows and columns round them instead of a spiral
patch('const k = max(12, round(4 * PI *', 'const nv = max(4, round(PI * (r[0] + r[1] + r[2]) / 3 / (sp / fine / 1.5))), nu = nv * 2, pc = {t: 2, c: [...c], r: [...r], bump, w: nu, h: nv, from: n}; pieces.push(pc); const k = nu * nv; void max(12, round(4 * PI *');
patch('const y = 1 - 2 * (i + 0.5) / k, q = sqrt(1 - y * y), w = i * 2.39996, x = cos(w) * q, z = sin(w) * q, g = bump', 'm.t = i; const th = (floor(i / nu) + 0.5) / nv * PI, y = cos(th), q = sin(th), w = (i % nu + 0.5) / nu * TAU, x = cos(w) * q, z = sin(w) * q, g = bump');
patch('sp / fine, kind); }\n      }', 'PI * (r[0] + r[1] + r[2]) / 3 / nv * sqrt(q), kind); } pc.to = n;\n      }');
patch('return {n, near, P: P.slice(0, n * 3)', 'return {TX: TX.slice(0, n), pieces, n, near, P: P.slice(0, n * 3)');
patch('for (let i = end - 1; i > from; i--) {', 'for (let i = end - 1; i > from && false; i--) {');      // (no shuffling: a dot stays where its piece is)
const NEAR = (y, floor, sp = 0) => floor ? 2.9 : y < 3.3 ? Math.max(2.3, Math.min(4.6, sp / 0.0068)) : y < 6 ? 1.55 : 1;      // (large walls down here: dots of 7 mm)
const T = new Function('NEAR', 'return (' + code + ')')(NEAR)();

(async () => {
  fs.mkdirSync(OUT, {recursive: true});
  say('building'); const B = T.build(FINE); say(B.n.toLocaleString() + ' dots on ' + B.pieces.length.toLocaleString() + ' pieces');
  // ---------- the light, as alley.js follows it, with more looks ----------
  const G = T.prepare(B); say('light: ' + G.k.toLocaleString() + ' patches, ' + G.lamps.length / 10 + ' lamps, ' + G.groups.length / 12 + ' groups');
  const apart = d => { const k = d.length / 7, L = new Float32Array(k * 3), W = new Float32Array(k * 4); for (let i = 0; i < k; i++) { for (let c = 0; c < 3; c++) L[i * 3 + c] = d[i * 7 + c]; for (let c = 0; c < 4; c++) W[i * 4 + c] = d[i * 7 + 3 + c]; } return [L, W]; };
  const [lit, W] = apart(T.direct(G, 0, G.k, 20)); say('straight from the lamps'); let L = lit;
  for (let t = 0; t < 2; t++) { const b = T.bounce(G, L, 0, G.k, 48 >> t); L = lit.map((v, i) => v + b[i]); say('off the walls, ' + (t + 1)); }
  for (let i = 0; i < G.k; i++) { const d = lit[i * 3] + lit[i * 3 + 1] + lit[i * 3 + 2], all = L[i * 3] + L[i * 3 + 1] + L[i * 3 + 2], f = d > 0 ? 1 / (d + 0.5 * Math.max(0, all - d)) : 0; W[i * 4 + 1] *= f; W[i * 4 + 3] *= f; }
  const spots = T.airSpots(4), [inAir] = apart(T.direct(G, 0, spots.spots.length / 9, 14, spots.spots)), air = T.airOf(spots, inAir); say('in the air');
  const st = T.finish(B, G, T.smooth(G, L, 2), 8192, W), col = st.t2, who = st.who; st.t0 = st.t1 = null; say('coloured');

  // ---------- every piece gets its place on a page; places are whole blocks of 4 by 4 dots, so smaller versions of the picture don't mix neighbours ----------
  const pcs = B.pieces.filter(p => p.to > p.from), up4 = v => v + 3 & ~3;
  const order = pcs.slice().sort((a, b) => up4(b.h) - up4(a.h) || b.w - a.w);
  // each goes where its upper edge ends up highest: `tops` says how far every column of 4 dots is filled, for each page
  const tops = [], N4 = PAGE / 4, fit = (t, w, h) => { let best = -1, y = 1e9; for (let x = 0; x + w <= N4;) { let m = 0, last = x; for (let i = x; i < x + w; i++) if (t[i] >= m) { m = t[i]; last = i; } if (m < y) { y = m; best = x; if (!m) break; } x = Math.max(x + 1, m > y ? last + 1 : x + 1); while (x < N4 && t[x] === t[x - 1] && t[x] >= y) x++; } return y + h <= N4 ? [best, y] : null; };
  let page = 0; for (const p of order) { const w = up4(p.w) / 4, h = up4(p.h) / 4; if (w > N4 || h > N4) throw new Error('a piece is too large'); let at = null, k = 0; for (; k < tops.length && !at; k++) at = fit(tops[k], w, h); if (!at) { tops.push(new Int32Array(N4)); k = tops.length; at = fit(tops[k - 1], w, h); } page = k - 1; tops[page].fill(at[1] + h, at[0], at[0] + w); p.x = at[0] * 4; p.y = at[1] * 4; p.page = page; }
  page = tops.length - 1; const sy = Math.max(...tops[page]) * 4, sh = 0;
  const pages = page + 1; say(pages + ' pages of ' + PAGE + ', the last filled to ' + (sy + sh));
  const colour = Array.from({length: pages}, () => new Uint8Array(PAGE * PAGE * 3)), Q = PAGE / 4, whose = new Uint8Array(Q * Q * 4 * pages), holes = new Uint16Array(Q * Q * pages);
  let holed = 0;
  for (const p of pcs) {
    const C = colour[p.page], full = new Uint8Array(p.w * p.h), at = new Int32Array(p.w * p.h).fill(-1);
    for (let i = p.from; i < p.to; i++) at[B.TX[i]] = i;
    // holes take the colour of what is beside them, so no dark rims show
    p.holes = p.to - p.from < p.w * p.h; if (p.holes) holed++;
    let todo = []; for (let i = 0; i < at.length; i++) if (at[i] >= 0) full[i] = 1; else todo.push(i);
    for (let r = 0; todo.length && r < 6000; r++) { const next = [], add = []; for (const i of todo) { const x = i % p.w, y = i / p.w | 0, j = x && at[i - 1] >= 0 ? i - 1 : x < p.w - 1 && at[i + 1] >= 0 ? i + 1 : y && at[i - p.w] >= 0 ? i - p.w : y < p.h - 1 && at[i + p.w] >= 0 ? i + p.w : -1; if (j < 0) next.push(i); else add.push(i, at[j]); } if (!add.length) break; for (let k = 0; k < add.length; k += 2) at[add[k]] = add[k + 1]; todo = next; }
    for (let y = 0; y < up4(p.h); y++) for (let x = 0; x < up4(p.w); x++) {
      const i = Math.min(y, p.h - 1) * p.w + Math.min(x, p.w - 1), s = at[i] * 4, X = p.x + x, Y = p.y + y, o = (Y * PAGE + X) * 3, q = p.page * Q * Q + (Y >> 2) * Q + (X >> 2);
      C[o] = col[s]; C[o + 1] = col[s + 1]; C[o + 2] = col[s + 2]; if ((x & 3) === 1 && (y & 3) === 1 || !whose[q * 4 + 1]) for (let c = 0; c < 4; c++) whose[q * 4 + c] = who[s + c];
      if (!full[i]) holes[q] |= 1 << ((Y & 3) * 4 + (X & 3));
    }
  }
  say(holed + ' pieces with holes in them');

  // ---------- the surfaces ----------
  // pieces that lie in the same plane, one over the other, are set apart by a hair, later ones on top
  const planes = new Map(), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; let moved = 0;
  for (const p of pcs) {
    if (p.t !== 0) continue; p.lift = 0; const s = Math.abs(p.n[0]) > 0.5 ? Math.sign(p.n[0]) : Math.abs(p.n[1]) > 0.5 ? Math.sign(p.n[1]) : Math.sign(p.n[2]) || 1, n = p.n.map(v => v * s), d = dot(p.o, n), a = [0, 1, 2].map(k => p.o[k] + Math.min(0, p.u[k] * p.lu) + Math.min(0, p.v[k] * p.lv)), b = [0, 1, 2].map(k => p.o[k] + Math.max(0, p.u[k] * p.lu) + Math.max(0, p.v[k] * p.lv));
    const base = n.map(v => Math.round(v * 40)).join(), me = {s, d, a, b, p}; let l = planes.get(base); if (!l) planes.set(base, l = []);
    for (const q of l) { if (q.s === s ? Math.abs(q.d + q.p.lift * s - d) > 0.0035 : Math.abs(q.d - d) > 0.0025) continue; let over = true; for (let k = 0; k < 3 && over; k++) if (Math.abs(n[k]) < 0.8 && (Math.min(b[k], q.b[k]) - Math.max(a[k], q.a[k])) < 0.004) over = false; if (!over) continue; moved++; if (q.s === s) p.lift = Math.max(p.lift, (q.d - d) * s + q.p.lift + 0.004); else { p.lift = Math.max(p.lift, 0.002); q.p.lift = Math.max(q.p.lift, 0.002); } }
    l.push(me);
  }
  say(moved + ' overlaps set apart');
  const parts = new Map(), {LEN, JOG, TURN, W: HALF} = T;
  const V = [], I = []; let nv = 0;
  const middle = p => p.t === 0 ? [0, 1, 2].map(k => p.o[k] + p.u[k] * p.lu / 2 + p.v[k] * p.lv / 2) : p.t === 1 ? p.p.map((v, k) => (v + p.q[k]) / 2) : p.c;
  for (const p of pcs) { const c = middle(p), s = Math.floor(-c[2] / 4) * 8 + Math.floor((c[0] + 8) / 5), up = c[1] > 5 ? 1 : 0, kind = p.floor ? 2 : p.holes ? 1 : 0, key = kind * 100000 + s * 2 + up; if (!parts.has(key)) parts.set(key, []); parts.get(key).push(p); }
  const list = [];
  for (const [key, ps] of [...parts].sort((a, b) => a[0] - b[0])) {
    const from = I.length, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    const vert = (p, x, y, z, a, b) => { V.push(x, y, z, p.x + a, p.y + b, p.x, p.y, p.x + p.w, p.y + p.h, p.page); [x, y, z].forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }); return nv++; };
    const quad = (a, b, c, d) => I.push(a, b, c, a, c, d);
    for (const p of ps) {
      if (p.t === 0) { const o = p.o.map((v, k) => v + p.n[k] * p.lift), at = (a, b) => vert(p, ...[0, 1, 2].map(k => o[k] + p.u[k] * p.lu * a + p.v[k] * p.lv * b), a * p.w, b * p.h);
        if (p.floor) { const nx = Math.ceil(p.lu / 2), ny = Math.ceil(p.lv / 2); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) quad(at(i / nx, j / ny), at((i + 1) / nx, j / ny), at((i + 1) / nx, (j + 1) / ny), at(i / nx, (j + 1) / ny)); }
        else quad(at(0, 0), at(1, 0), at(1, 1), at(0, 1)); }
      else if (p.t === 1) { const k = p.r < 0.013 ? 3 : p.r < 0.03 ? 5 : p.r < 0.08 ? 8 : 14, grow = 1 / Math.sqrt(Math.sin(Math.PI * 2 / k) / (Math.PI * 2 / k)), ring = (c, R, h) => Array.from({length: k + 1}, (_, i) => { const w = i / k * Math.PI * 2, x = Math.cos(w) * R, y = Math.sin(w) * R; return vert(p, ...[0, 1, 2].map(j => c[j] + p.e[j] * x + p.f[j] * y), i / k * p.w, h); }); const a = ring(p.p, p.r * grow, 0), b = ring(p.q, p.r * grow * p.taper, p.h); for (let i = 0; i < k; i++) quad(a[i], a[i + 1], b[i + 1], b[i]); }
      else { const ku = Math.min(20, Math.max(8, p.w >> 1)), kv = Math.min(12, Math.max(5, p.h >> 1)), g = []; for (let j = 0; j <= kv; j++) for (let i = 0; i <= ku; i++) { const th = j / kv * Math.PI, w = i / ku * Math.PI * 2, y = Math.cos(th), x = Math.cos(w) * Math.sin(th), z = Math.sin(w) * Math.sin(th), f = p.bump ? p.bump(x, y, z) : 1; g.push(vert(p, p.c[0] + x * p.r[0] * f, Math.max(0.003, p.c[1] + y * p.r[1] * f), p.c[2] + z * p.r[2] * f, i / ku * p.w, j / kv * p.h)); } for (let j = 0; j < kv; j++) for (let i = 0; i < ku; i++) { const a = j * (ku + 1) + i; quad(a, a + 1, a + ku + 2, a + ku + 1); } }
    }
    list.push({kind: Math.floor(key / 100000), from, n: I.length - from, lo: lo.map(v => +v.toFixed(3)), hi: hi.map(v => +v.toFixed(3))});
  }
  say(nv.toLocaleString() + ' corners, ' + (I.length / 3).toLocaleString() + ' triangles, ' + list.length + ' parts');
  const place = new Float32Array(nv * 3), where = new Uint16Array(nv * 8); for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) place[i * 3 + k] = V[i * 10 + k]; for (let k = 0; k < 7; k++) where[i * 8 + k] = Math.round(V[i * 10 + 3 + k]); }

  // ---------- the lamps, for the glow round them: pieces of a sign gathered to about 45 cm ----------
  const m = new Map(); for (let i = 0; i < G.lamps.length; i += 10) { const l = G.lamps, w = G.lampWho[i / 10], key = [w, Math.floor(l[i] / 0.45), Math.floor(l[i + 1] / 0.45), Math.floor(l[i + 2] / 0.45)].join(), f = l[i + 7] + l[i + 8] + l[i + 9]; let q = m.get(key); if (!q) m.set(key, q = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, w]); for (let k = 0; k < 3; k++) { q[k] += l[i + k] * f; q[3 + k] += l[i + 3 + k] * l[i + 6] * f; q[6 + k] += l[i + 7 + k]; } q[9] += f; }
  const lamps = Float32Array.from([...m.values()].sort((a, b) => b[9] - a[9]).slice(0, 1400).flatMap(q => [q[0] / q[9], q[1] / q[9], q[2] / q[9], q[10], q[3] / q[9], q[4] / q[9], q[5] / q[9], 0, q[6], q[7], q[8], 0])); say(lamps.length / 12 + ' glows, brightest ' + lamps[8].toFixed(2) + ' ' + lamps[9].toFixed(2) + ' ' + lamps[10].toFixed(2));

  // ---------- the air: light as bytes on a square-root scale ----------
  let most = 0; const k = air.nx * air.ny * air.nz; const vals = []; for (let i = 0; i < k; i++) for (let c = 0; c < 3; c++) vals.push(air.data[i * 4 + c]); vals.sort((a, b) => a - b); most = vals[Math.floor(vals.length * 0.9995)]; let thick = 0; for (let i = 0; i < k; i++) thick = Math.max(thick, air.data[i * 4 + 3]);
  const haze = new Uint8Array(k * 4); for (let i = 0; i < k; i++) { for (let c = 0; c < 3; c++) haze[i * 4 + c] = Math.round(255 * Math.sqrt(Math.min(1, air.data[i * 4 + c] / most))); haze[i * 4 + 3] = Math.round(255 * air.data[i * 4 + 3] / thick); }

  // ---------- the sky, looked at from the street ----------
  const SW = 2048, SH = 768, sky = new Float32Array(SW * SH * 3), wsum = new Float32Array(SW * SH), spot = (i, hard) => { const o = i * 3, x = B.P[o], y = B.P[o + 1] - 1.6, z = B.P[o + 2], r = Math.hypot(x, y, z), a = B.S[i] / r, e = Math.asin(y / r), u = (Math.atan2(x, -z) / (2 * Math.PI) + 0.5) * SW, v = (0.5 - e / Math.PI) * SW / 2, R = a / (2 * Math.PI) * SW * (hard ? 0.62 : 1.6), Ru = R / Math.max(0.05, Math.cos(e)), c = col.subarray(i * 4, i * 4 + 3);
    for (let Y = Math.max(0, Math.floor(v - R)); Y <= Math.min(SH - 1, v + R); Y++) for (let X = Math.floor(u - Math.min(Ru, SW / 2)); X <= u + Math.min(Ru, SW / 2); X++) { const p = Y * SW + (X % SW + SW) % SW; if (hard) { for (let k = 0; k < 3; k++) sky[p * 3 + k] = c[k]; } else { const w = Math.exp(-3 * (((X - u) / Ru) ** 2 + ((Y - v) / R) ** 2)); for (let k = 0; k < 3; k++) sky[p * 3 + k] += c[k] * w; wsum[p] += w; } } };
  const far = []; for (let i = B.near; i < B.n; i++) far.push(i); const R = i => Math.hypot(B.P[i * 3], B.P[i * 3 + 1], B.P[i * 3 + 2]); for (const i of far) if (B.S[i] > 10) spot(i, false); for (let p = 0; p < SW * SH; p++) for (let c = 0; c < 3; c++) sky[p * 3 + c] /= wsum[p] || 1; for (const i of far.filter(i => B.S[i] <= 10).sort((a, b) => (B.S[b] - B.S[a]) || R(b) - R(a))) spot(i, true);
  await sharp(Buffer.from(Uint8Array.from(sky, v => Math.max(0, Math.min(255, Math.round(v))))), {raw: {width: SW, height: SH, channels: 3}}).webp({quality: 90}).toFile(path.join(OUT, 'sky.webp'));

  // ---------- written out ----------
  for (const f of fs.readdirSync(OUT)) if (/^colour-/.test(f)) fs.unlinkSync(path.join(OUT, f));
  let bytes = 0; const usedTo = Array(pages).fill(PAGE); usedTo[pages - 1] = Math.ceil((sy + sh) / 2048) * 2048;
  const tiles = []; for (let p = 0; p < pages; p++) for (let y = 0; y < usedTo[p]; y += 2048) for (let x = 0; x < PAGE; x += 2048) { const name = `colour-${tiles.length}.webp`; const i = await sharp(Buffer.from(colour[p].buffer), {raw: {width: PAGE, height: PAGE, channels: 3}}).extract({left: x, top: y, width: 2048, height: 2048}).webp({quality: +process.env.Q || 80, smartSubsample: true, effort: 5}).toFile(path.join(OUT, name)); bytes += i.size; tiles.push({name, page: p, x, y}); }
  say('colour: ' + (bytes / 1e6).toFixed(1) + ' MB');
  const pieces = {place, where, index: Uint32Array.from(I), whose, holes, haze, lamps}, head = {version: 1, page: PAGE, pages, tiles, corners: nv, parts: list, street: {W: HALF, LEN, JOG, TURN}, air: {nx: air.nx, ny: air.ny, nz: air.nz, at: [air.x, air.y, air.z], cell: [air.sx, air.sy, air.sz], most, thick}, sky: SH / (SW / 2), data: {}};
  let off = 0; const bufs = []; for (const k in pieces) { const a = pieces[k]; head.data[k] = {off, n: a.length, type: a.constructor.name}; const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - b.length % 4) % 4; bufs.push(b, Buffer.alloc(pad)); off += b.length + pad; }
  let h = Buffer.from(JSON.stringify(head)); h = Buffer.concat([h, Buffer.alloc((4 - h.length % 4) % 4, 32)]); const len = Buffer.alloc(4); len.writeUInt32LE(h.length); const z = zlib.gzipSync(Buffer.concat([len, h, ...bufs]), {level: 9}); fs.writeFileSync(path.join(OUT, 'alley.bin.gz'), z);
  say('surfaces: ' + (z.length / 1e6).toFixed(1) + ' MB. Done.');
})().catch(e => { console.error(e); process.exit(1); });
