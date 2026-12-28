'use strict';
/* Neon Field, the bars. A field without end: row k stands at k x Rows apart, and everything about a bar comes from its row, its number in
 * the row and the clocks, so the same moment always looks the same. fieldAt() writes the bars near the camera into a table, nearest rows first. */
const NF = {};
{
  const TAU = Math.PI * 2, RAD = Math.PI / 180;
  const fract = (x) => x - Math.floor(x), mix = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  function rnd(a, b, c) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647 ^ 0x5bd1e995); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
  const lin = {}, toLin = (h) => lin[h] || (lin[h] = [1, 3, 5].map((i) => Math.pow((parseInt(String(h).slice(i, i + 2), 16) || 0) / 255, 2.2)));
  const spec = (t) => { t = fract(t) * 6; return [clamp(Math.abs(t - 3) - 1, 0, 1), clamp(2 - Math.abs(t - 2), 0, 1), clamp(2 - Math.abs(t - 4), 0, 1)].map((x) => Math.pow(x * .92 + .03, 1.6)); };

  /** The winding way: how far aside the middle of the path lies at z. */
  const wayX = (V, z) => V.wind ? V.wind * (Math.sin(z * .055) + .45 * Math.sin(z * .023 + 1.3)) - V.wind * .45 * Math.sin(1.3) : 0;

  /** An even clock turned into a turn (degrees): on and on, step by step with a rest, or to and fro. q counts turns of the clock. */
  function turned(way, size, q) {
    if (way === 'steps') { const i = Math.floor(q), f = q - i; return size * (i + smooth(Math.min(1, f / .55))); }
    if (way === 'swing') return size * Math.sin(q * TAU);
    return size * q;
  }
  /** How lit a bar is, 0..1. c: the bar's place (k row, j number, of M, x across -1..1, z metres, id seed). q: the pattern's clock (rounds). */
  function lit(V, c, q, S, d) {
    const e = Math.max(.01, V.psoft) * .5, sh = V.pshare;
    const pulse = (f) => { f = fract(f); const up = smooth(f / e), dn = 1 - smooth((f - sh) / e); return f < e && sh + e > 1 ? 1 : clamp(Math.min(up, dn), 0, 1); };
    switch (V.pattern) {
      case 'music': {                                                  // its own slice of the sound, later the further off it stands
        const lanes = Math.max(1, Math.ceil(c.M / 2)), s = V.mshare === 'own' ? rnd(c.id, 31, 1) : V.mshare === 'side' ? c.x * .5 + .5 : V.mshare === 'row' ? fract(c.k / 12) : lanes > 2 ? Math.abs(c.x) : fract((Math.floor(c.j / 2) + fract(c.k / 4)) / lanes);
        return S.hear ? clamp(Math.pow(clamp(S.hear(s, V.mspeed ? Math.max(d, 0) / V.mspeed : 0) * V.msens, 0, 1.2), .6 + V.mhard * 3), 0, 1) : 0;
      }
      case 'away': return pulse(q - c.k / V.psize);
      case 'near': return pulse(q + c.k / V.psize);
      case 'side': return pulse(q - c.x * .5 * 6 / V.psize);
      case 'out': return pulse(q - Math.abs(c.x) * 6 / V.psize);
      case 'round': return pulse(q - (c.j / c.M) - c.k / V.psize);
      case 'swap': return pulse(q * .5 + ((c.k + c.j) & 1) * .5);
      case 'dice': { const i = Math.floor(q), f = q - i; const a = rnd(c.id, i, 5) < sh ? 1 : 0, b = rnd(c.id, i - 1, 5) < sh ? 1 : 0; return mix(b, a, smooth(f / e)); }
      case 'all': return pulse(q);
      case 'build': { const f = fract(q / 2) * 2, y = fract(c.k / V.psize); return f < 1 ? smooth((f - y * .9) / (e * .4 + .02)) : 1 - smooth((f - 1.75) / .2); }
    }
    return 1;
  }
  /** Cuts a bar off at the floor and at the water overhead. e: its two ends; false: nothing is left of it. */
  function clip(e, lo, hi) {
    if ((e[1] < lo && e[4] < lo) || (e[1] > hi && e[4] > hi)) return false;
    for (const [y, out] of [[lo, (v) => v < lo], [hi, (v) => v > hi]]) for (const [a, b] of [[0, 3], [3, 0]]) if (out(e[a + 1])) { const f = (y - e[a + 1]) / (e[b + 1] - e[a + 1]); e[a] += (e[b] - e[a]) * f; e[a + 2] += (e[b + 2] - e[a + 2]) * f; e[a + 1] = y; }
    return true;
  }
  const seg = [0, 0, 0, 0, 0, 0], span = (x, y, z, ex, ey, ez, s0, s1) => { seg[0] = x + ex * s0; seg[1] = y + ey * s0; seg[2] = z + ez * s0; seg[3] = x + ex * s1; seg[4] = y + ey * s1; seg[5] = z + ez * s1; };

  /** The pointer: how near it is to a bar on the picture (0..1) and on which side. Kept bar by bar, so a tube glows on for a while and swings back. */
  const warm = new Map();
  function touched(V, S, id, x, y, z, dx, dy, L) {
    const P = S.touch, h = warm.get(id); let g = 0, side = 0;
    if (P && P.on > .01) {
      const at = (s) => { const a = x + dx * s - P.c[0], b = y + dy * s - P.c[1], c = z - P.c[2], w = a * P.f[0] + b * P.f[1] + c * P.f[2]; return w < .3 ? null : [(a * P.r[0] + b * P.r[1] + c * P.r[2]) / w / P.l / 2, (a * P.u[0] + b * P.u[1] + c * P.u[2]) / w / P.l / 2]; }, a = at(-L / 2), b = at(L / 2);
      if (a && b) { const ex = b[0] - a[0], ey = b[1] - a[1], t = clamp(((P.x - a[0]) * ex + (P.y - a[1]) * ey) / Math.max(ex * ex + ey * ey, 1e-6), 0, 1), px = a[0] + ex * t - P.x, d = Math.hypot(px, a[1] + ey * t - P.y); g = Math.pow(smooth(1 - d / V.touchr), 1.5) * P.on; side = clamp(px / .03, -1, 1); }
    }
    if (!h && g < .003) return null;
    const q = h || { g: 0, l: 0 }; q.g = g > q.g ? q.g + (g - q.g) * (1 - Math.exp(-P.dt * 14)) : Math.max(g, q.g * Math.exp(-P.dt / Math.max(V.touchlast, .02))); q.l += (side * g - q.l) * (1 - Math.exp(-P.dt * 5));
    if (q.g < .003 && Math.abs(q.l) < .003) { warm.delete(id); return null; } warm.set(id, q); if (warm.size > 600) warm.clear(); return q;
  }
  NF.wayX = wayX; NF.rnd = rnd; NF.smooth = smooth; NF.toLin = toLin; NF.fract = fract;

  // Every bar in view also leaves its whole length here, lit or not, for the links: [ends (6), fade, light, colour (3), there]. Slot = (row - E.k0) x M + number.
  const E = NF.ends = { k0: 0, k1: 0, M: 1, z0: 0, d: new Float32Array(12 * 1024) };

  const o1 = {}, o2 = {}, glide = (x) => { x = clamp(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
  /** out: Float32Array, 12 numbers a bar (the last says which bar it is: row x 32 + number). S: the clocks {turn, tip, pat, hue, t, seed, waves, strikes, quarter}. cam z; most: how many at most. Returns how many. */
  NF.fieldAt = function (V, S, z0, most, out, ends) {
    const gap = Math.max(.4, V.gap), M = Math.round(V.across), base = S.base || V.layout, top = V.roof > 0 ? V.roofh - .02 : 1e3;
    const far = Math.min(V.far, most / M * gap - 8), k0 = Math.floor((z0 - 7) / gap), k1 = Math.ceil((z0 + far) / gap);
    const c1 = toLin(V.c_one), c2 = toLin(V.c_two), c3 = toLin(V.c_three), C = [c1, c2, c3];
    let n = 0; const c = {}, keep = !!ends, D = E.d;
    if (keep) { E.k0 = k0; E.k1 = k1; E.M = M; E.z0 = z0; D.fill(0); }
    for (let k = k0; k <= k1; k++) for (let j = 0; j < M && n < most; j++) {
      const id = (k * 97 + j * 13 + S.seed * 7919) | 0, r1 = rnd(id, 1, 1), r2 = rnd(id, 2, 1), r3 = rnd(id, 3, 1), r4 = rnd(id, 4, 1), r5 = rnd(id, 5, 1);
      place(V, S.row, S.heave, base, k, j, M, gap, r1, r2, r4, o1);
      for (const f of S.forms) {                                       // on its way to another formation (or to several, one after the other)
        const e = (f.t - Math.max(k * gap - z0, 0) / gap * V.fmlag - r3 * V.fmrnd * V.fmt) / V.fmt; if (e <= 0) continue;
        place(V, S.row, S.heave, f.to, k, j, M, gap, r1, r2, r4, o2); toward(o1, o2, glide(e));
      }
      let { x, y, z, dx, dy, u } = o1; y += S.lift || 0; const side = j & 1 ? 1 : -1;
      c.k = k; c.j = j; c.M = M; c.x = u; c.id = id;
      const d = z - z0;
      let fade = smooth((far - d) / (far * .3)) * smooth((d + 6.5) / 4);
      if (fade <= 0) continue;
      // light: the pattern, the lamps of the actions, a faulty tube
      const b = lit(V, c, S.pat, S, d); let I = mix(1 - V.pdepth, 1, b);
      for (const w of S.waves) { const q = (d - w.at) / V.wavelen; if (Math.abs(q) < 1) I += w.s * V.wavepow * Math.pow(1 - Math.abs(q), 2); }
      if (S.strike < 9) { const s = S.strike - .25 - Math.max(d, 0) * .035 - r5 * .25; I *= s < 0 ? 0 : s < .35 ? (rnd(id, Math.floor(s * 26), 9) > .5 ? .9 : .05) : 1; }
      if (V.faulty > 0 && r4 < V.faulty) { const q = S.t * (6 + r5 * 9), i = Math.floor(q), calm = rnd(id, Math.floor(S.t * .7 + r5 * 5), 11) > .45; I *= calm ? .92 + .08 * rnd(id, i, 12) : rnd(id, i, 13) > .5 ? .75 : .06; }
      I *= mix(1, .35 + r3 * 1.1, V.uneven);
      // size and place
      let L = V.len * Math.max(.06, 1 + (r3 - .5) * 1.7 * V.lenvar);
      // turning: across the view (like the hand of a clock), and toward you
      const way = S.forms.reduce((a, f) => a + V.fmturn * glide((f.t - Math.max(k * gap - z0, 0) / gap * V.fmlag - r3 * V.fmrnd * V.fmt) / V.fmt), 0), hot = V.touch || V.touchlean ? touched(V, S, k * 32 + j, x + wayX(V, z), y, z, dx, dy, L) : null, rr = (r5 - .5) * 360 * V.turnrnd, cl = k * V.lagrow + j * V.lagside;
      const A = (V.turn + V.turnrow * k + V.turnside * o1.n + rr + turned(V.spinway, V.spinway === 'on' ? 360 : V.spinsize, S.spin - cl) + S.quarterAt(d) + way * 360 + (V.pattern === 'music' ? b * V.mturn : 0)) * o1.m * RAD + (hot ? hot.l * V.touchlean * RAD : 0);
      if (hot) I += hot.g * V.touch;
      if (S.scans.length || S.dim < 1) { const q = NC.tube(V, S, x + wayX(V, z), y, z); I = I * q.dim + q.flare; }
      const T = (V.tip + V.tiprow * k + (V.tipspin ? turned(V.spinway, V.spinway === 'on' ? 360 : V.spinsize, S.tip - cl) : 0)) * RAD;
      const ca = Math.cos(A), sa = Math.sin(A), ex = dx * ca + dy * sa, ey0 = dy * ca - dx * sa, ey = ey0 * Math.cos(T), ez = ey0 * Math.sin(T);
      let s0 = -L / 2, s1 = L / 2;
      if (V.pivot === 'foot') { s0 = 0; s1 = L; y -= L / 2; } else if (V.pivot === 'top') { s0 = -L; s1 = 0; y += L / 2; }
      const e0 = s0, e1 = s1;
      if (V.runs > 0 && V.pattern !== 'still') {                    // the light runs along the tube instead of only dimming
        const g = mix(1, b, V.runs), a = s0, e = s1; if (V.runway === 'up') s1 = mix(a, e, g); else if (V.runway === 'down') s0 = mix(e, a, g); else { const m = (a + e) / 2, h = (e - a) / 2 * g; s0 = m - h; s1 = m + h; }
        I = mix(I, Math.max(I, g > .01 ? 1 : 0), V.runs); if (g < .012) I = 0;
      }
      x += wayX(V, z);
      if (keep) { span(x, y, z, ex, ey, ez, e0, e1); if (clip(seg, .02, top)) { const q = ((k - k0) * M + j) * 12; for (let i = 0; i < 6; i++) D[q + i] = seg[i]; D[q + 6] = fade; D[q + 7] = I; D[q + 11] = 1; } }
      span(x, y, z, ex, ey, ez, s0, s1); if (!clip(seg, V.thick * .01 + .015, top)) continue;   // nothing goes through the floor: it ends there
      // colour
      let w = 0, col = null; const hue = S.hue;
      switch (V.colway) {
        case 'turns': w = fract(k / 3 + 1e-6) * 3 + hue * 3; break;
        case 'sides': w = (side < 0 ? 0 : 1) + hue * 3; break;
        case 'depth': w = k / V.colsize * 3 + hue * 3; break;
        case 'across': w = o1.q + hue * 3; break;
        case 'light': w = clamp(1 - b, 0, 1) * 1; break;
        case 'any': w = Math.floor(rnd(id, 21 + Math.floor(hue * 3 + r1), 3) * 3); break;
        case 'spectrum': col = spec(k / V.colsize + (base === 'ring' || base === 'spiral' ? j / M : u * .15) + hue); break;
        default: w = hue ? hue * 3 : 0;
      }
      if (!col) { w = ((w % 3) + 3) % 3; const i = Math.floor(w), f = V.colway === 'turns' || V.colway === 'any' ? smooth((w - i - .35) / .3) : w - i, a = C[i], e = C[(i + 1) % 3]; col = [mix(a[0], e[0], f), mix(a[1], e[1], f), mix(a[2], e[2], f)]; }
      if (keep) { const q = ((k - k0) * M + j) * 12; D[q + 8] = col[0]; D[q + 9] = col[1]; D[q + 10] = col[2]; }
      if (I * fade < .003) continue;
      const o = n * 12; I *= fade * V.power;
      out[o] = seg[0]; out[o + 1] = seg[1]; out[o + 2] = seg[2]; out[o + 3] = I; out[o + 4] = seg[3]; out[o + 5] = seg[4]; out[o + 6] = seg[5]; out[o + 7] = V.thick * .005;
      out[o + 8] = col[0]; out[o + 9] = col[1]; out[o + 10] = col[2]; out[o + 11] = k * 32 + j; n++;
    }
    return n;
  };

  // ---------------------------------------------------------------- where a bar stands
  /** One bar's place in one layout. o gets x, y, z, the way it points (dx, dy), u: how far across (-1..1), q: its share of the way round or outward (for
   *  colours), m: -1 on the mirrored side, n: which copy it is. row: how far the rings have turned; heave: how far the rise and fall has come. */
  function place(V, row, heave, lay, k, j, M, gap, r1, r2, r4, o) {
    const side = j & 1 ? 1 : -1, ln = Math.floor(j / 2), hh = (r4 - .5) * 2 * V.hangvar + (V.heave ? V.heave * Math.sin(TAU * (k / V.heavelen + j * .06) - heave) : 0);
    o.z = k * gap; o.m = 1; o.n = j;
    if (lay === 'ring' || lay === 'spiral') {
      const a = (j / M) * TAU + ((V.rowturn + (lay === 'spiral' ? 26 : 0)) * k + row) * RAD - Math.PI / 2 + (M === 4 && lay === 'ring' ? Math.PI / 4 : 0), g = V.lane * (1 + hh * .25);
      o.x = Math.cos(a) * g; o.y = V.hang + Math.sin(a) * g; o.dx = -Math.sin(a); o.dy = Math.cos(a); o.u = Math.sin(a - Math.PI / 2); o.q = j / M * 3; o.z += (r2 - .5) * gap * V.loose;
    } else if (lay === 'over') {                                       // beams that lie across, above the way
      const x = (j - (M - 1) / 2) * V.side + (r1 - .5) * V.side * V.loose;
      o.x = x; o.y = V.hang + V.lane + hh; o.dx = 1; o.dy = 0; o.u = M > 1 ? (j / (M - 1) - .5) * 2 : 0; o.q = Math.abs(o.u) * 2; o.z += (r2 - .5) * gap * V.loose + Math.abs(x) * V.vee;
    } else {
      const field = lay === 'field', lanes = Math.max(1, Math.ceil(M / 2)), even = V.lane + ln * V.side, any = V.lane + Math.pow((ln + r1) / lanes, .9) * V.side * lanes, w = field ? any : mix(even, any, V.loose), sd = M === 1 ? (k & 1 ? 1 : -1) : side;
      o.x = sd * w; o.y = V.hang + hh; o.dx = 0; o.dy = 1; o.u = M === 1 ? sd : side * (w - V.lane + .4) / (V.side * lanes + .4); o.q = Math.abs(o.u) * 2; o.n = ln; o.m = V.mirror === 'mirror' && side < 0 ? -1 : 1;
      o.z += (r2 - .5) * gap * (field ? 1.2 : V.loose) + Math.abs(w) * V.vee;
    }
  }
  /** Glides a from its place to b's, e = how far. */
  function toward(a, b, e) {
    let w0 = Math.atan2(a.dx, a.dy), w1 = Math.atan2(b.dx, b.dy), d = w1 - w0; d -= TAU * Math.round(d / TAU); const w = w0 + d * e;
    for (const k of ['x', 'y', 'z', 'u', 'q', 'm', 'n']) a[k] = mix(a[k], b[k], e); a.dx = Math.sin(w); a.dy = Math.cos(w);
  }

  // ---------------------------------------------------------------- the links
  /** Where a bar stands when nothing moves: links are chosen by this, so they never change while the field turns or the camera travels. */
  const po = {};
  function rest(V, S, k, j, o) {
    const id = (k * 97 + j * 13 + S.seed * 7919) | 0; place(V, 0, 0, V.layout, k, j, Math.round(V.across), Math.max(.4, V.gap), rnd(id, 1, 1), rnd(id, 2, 1), rnd(id, 4, 1), po);
    o[0] = po.x; o[1] = po.y; o[2] = po.z;
  }
  let cache = new Map(), sig = ''; const pa = [0, 0, 0], pb = [0, 0, 0];
  /** The links that start at a bar: its nearest bars further on (or later in its own row), within reach. */
  function chosen(V, S, k, j) {
    const key = k * 32 + j; let l = cache.get(key); if (l) return l;
    const M = Math.round(V.across), gap = Math.max(.4, V.gap), span = Math.min(24, Math.ceil((V.netreach + 1) / gap) + 1), ring = V.layout === 'ring' || V.layout === 'spiral' || V.layout === 'over', best = [];
    rest(V, S, k, j, pa);
    for (let kk = k; kk <= k + span; kk++) for (let i = kk === k ? j + 1 : 0; i < M; i++) {
      const across = ring || M < 2 ? kk === k : ((i ^ j) & 1) === 1; if (V.netpair === 'across' ? !across : V.netpair === 'along' ? across : false) continue;
      rest(V, S, kk, i, pb); const d = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]); if (d > V.netreach || d < .05) continue;
      best.push([d * (1 + rnd(key, kk * 32 + i, 40 + S.netseed) * V.netloose * 2), kk, i, d]);
    }
    best.sort((a, b) => a[0] - b[0]); l = best.slice(0, Math.round(V.netk)).map((b) => ({ k: b[1], j: b[2], d: b[3], id: rnd(key, b[1] * 32 + b[2], 77 + S.netseed) * 1e9 | 0 }));
    if (cache.size > 6000) cache.clear(); cache.set(key, l); return l;
  }
  const HEAD = .38;                                                    // the share of a round a signal is on its way
  /** Writes the links as lines, 20 numbers each (see NF_LINK_V), and fills flare: how much light has just arrived at a bar. Returns how many lines. */
  NF.linksAt = function (V, S, most, out, flare) {
    flare.clear(); if (!V.net) return 0;
    const now = [V.layout, V.across, V.gap, V.lane, V.side, V.loose, V.vee, V.hangvar, V.rowturn, V.netreach, V.netk, V.netloose, V.netpair, S.seed, S.netseed].join(); if (now !== sig) { sig = now; cache.clear(); }
    const D = E.d, own = toLin(V.c_net), strands = Math.round(V.netstr), rad = V.netw * .0005; let n = 0;
    const P = new Float32Array(17 * 4);
    const line = (i0, i1, t0, t1, ca, cb, I, lo, hi, tail, base, r) => {
      if (n >= most) return; const o = n++ * 20;
      out[o] = P[i0]; out[o + 1] = P[i0 + 1]; out[o + 2] = P[i0 + 2]; out[o + 3] = t0; out[o + 4] = P[i1]; out[o + 5] = P[i1 + 1]; out[o + 6] = P[i1 + 2]; out[o + 7] = t1;
      out[o + 8] = ca[0]; out[o + 9] = ca[1]; out[o + 10] = ca[2]; out[o + 11] = I; out[o + 12] = lo; out[o + 13] = hi; out[o + 14] = tail; out[o + 15] = base; out[o + 16] = cb[0]; out[o + 17] = cb[1]; out[o + 18] = cb[2]; out[o + 19] = r;
    };
    for (let k = E.k0; k <= E.k1; k++) for (let j = 0; j < E.M; j++) {
      const a = ((k - E.k0) * E.M + j) * 12; if (!D[a + 11]) continue;
      for (const l of chosen(V, S, k, j)) {
        if (l.k > E.k1) continue; const b = ((l.k - E.k0) * E.M + l.j) * 12; if (!D[b + 11]) continue;
        const h = rnd(l.id, 1, 1), back = V.netorder === 'own' && h > .5, z = (D[a + 2] + D[a + 5]) * .5 - E.z0;
        // its moment: f 0..1 through the round, and which round it is
        const q = S.net + (V.netorder === 'own' ? h * 7 : V.netorder === 'row' ? -k * HEAD : 0), round = Math.floor(q), f = q - round;
        if (V.netway === 'flash' ? rnd(l.id, round, 3) > V.netmany : rnd(l.id, 5, 3) > V.netmany) continue;
        let lo = -2, hi = -2, tail = 0, base = 1, hits = 0; const len = .12 + V.nettail * .8;
        const arrive = (g) => { if (g >= HEAD && g < 1) hits += Math.exp(-(g - HEAD) * 10) * (1 - smooth((g - .9) / .1)); };
        const comet = (g) => { if (g >= 0 && g < HEAD * (1 + len)) { hi = g / HEAD; lo = hi - len; tail = 1; } };
        if (V.netway === 'flash') { base = smooth(f / .05) * (1 - smooth((f - .3) / .3)); }
        else if (V.netway === 'draw') { base = 0; hi = smooth(f / .4) * 1.02; lo = smooth((f - .55) / .4) * 1.02 - .01; arrive(f * HEAD / .4); }
        else if (V.netway === 'signal') { base = V.netbase; if (V.netwhen === '') { comet(f); arrive(f); } }
        for (const s of S.sends) { const g = s.t - Math.max(0, z) * .055 - h * .1; if (g >= 0 && g < 1) { comet(g * .9); arrive(g * .9); } }
        if (hits) { const key = back ? k * 32 + j : l.k * 32 + l.j; flare.set(key, Math.min(2, (flare.get(key) || 0) + hits)); }
        const I = Math.min(D[a + 6], D[b + 6]) * mix(1, Math.min(1, Math.max(D[a + 7], D[b + 7])), V.netfollow) * V.netpow * S.dim; if (I < .004) continue;
        if (base < .004 && (hi <= 0 || lo >= 1)) continue;
        const ca = V.netcol === 'own' ? own : [D[a + 8], D[a + 9], D[a + 10]], cb = V.netcol === 'own' ? own : [D[b + 8], D[b + 9], D[b + 10]];
        if (back) { const t = lo; lo = 1 - hi; hi = 1 - t; if (tail) { const t2 = lo; lo = hi; hi = t2; } }   // a tail that points the other way: from > to
        for (let i = 0; i < strands; i++) {
          let u = V.netat === 'top' ? 1 : V.netat === 'foot' ? 0 : V.netat === 'mid' ? .5 : V.netat === 'ends' ? (rnd(l.id, 7, 1) > .5 ? 1 : 0) : rnd(l.id, 8, 1), v = V.netat === 'ends' ? (rnd(l.id, 9, 1) > .5 ? 1 : 0) : V.netat === 'any' ? rnd(l.id, 10, 1) : u;
          if (strands > 1) { u = i / (strands - 1); v = V.netcross ? 1 - u : u; }
          const ax = mix(D[a], D[a + 3], u), ay = mix(D[a + 1], D[a + 4], u), az = mix(D[a + 2], D[a + 5], u), bx = mix(D[b], D[b + 3], v), by = mix(D[b + 1], D[b + 4], v), bz = mix(D[b + 2], D[b + 5], v);
          let m = 1;
          const pt = (x, y, zz) => { P[m * 4 - 4] = x; P[m * 4 - 3] = Math.max(y, .015); P[m * 4 - 2] = zz; m++; };
          if (V.netline === 'right') { const zm = (az + bz) / 2; pt(ax, ay, az); pt(ax, ay, zm); pt(bx, ay, zm); pt(bx, by, zm); pt(bx, by, bz); }
          else if (V.netline === 'hang') { const d = Math.hypot(bx - ax, by - ay, bz - az), N = 12; for (let s = 0; s <= N; s++) { const t = s / N; pt(mix(ax, bx, t), mix(ay, by, t) - V.netsag * d * 4 * t * (1 - t), mix(az, bz, t)); } }
          else { pt(ax, ay, az); pt(bx, by, bz); }
          m--; let all = 0; for (let s = 1; s < m; s++) all += P[s * 4 + 3] = Math.hypot(P[s * 4] - P[s * 4 - 4], P[s * 4 + 1] - P[s * 4 - 3], P[s * 4 + 2] - P[s * 4 - 2]);
          let t = 0; const II = I / Math.pow(strands, .5);
          for (let s = 1; s < m; s++) { const e = P[s * 4 + 3]; if (e > 1e-4) line(s * 4 - 4, s * 4, t, t + e / all, ca, cb, II, lo, hi, tail, base, rad); t += e / all; }
          if (V.netnode > 0) { const r = V.netnode * .0005, e = (m - 1) * 4; line(0, 0, 0, 0, ca, cb, II * 1.6, lo, hi, tail, base, r); line(e, e, 1, 1, ca, cb, II * 1.6, lo, hi, tail, base, r); }
        }
      }
    }
    return n;
  };
  /** What the signals do to the bars: they wait in the dark (netwait) and flare up when light arrives. */
  NF.flareUp = function (V, flare, out, n) {
    if (!V.net || (!V.netwait && !flare.size)) return;
    for (let i = 0; i < n; i++) { const o = i * 12; out[o + 3] *= 1 - .96 * V.netwait + (flare.get(out[o + 11]) || 0) * V.netflare; }
  };
}
