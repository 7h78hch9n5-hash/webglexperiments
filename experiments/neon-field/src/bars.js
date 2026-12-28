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
  function lit(V, c, q) {
    const e = Math.max(.01, V.psoft) * .5, sh = V.pshare;
    const pulse = (f) => { f = fract(f); const up = smooth(f / e), dn = 1 - smooth((f - sh) / e); return f < e && sh + e > 1 ? 1 : clamp(Math.min(up, dn), 0, 1); };
    switch (V.pattern) {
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
  NF.wayX = wayX; NF.rnd = rnd; NF.smooth = smooth; NF.toLin = toLin; NF.fract = fract;

  /** out: Float32Array, 12 numbers a bar. S: the clocks {turn, tip, pat, hue, t, seed, waves, strikes, quarter}. cam z; most: how many at most. Returns how many. */
  NF.fieldAt = function (V, S, z0, most, out) {
    const gap = Math.max(.4, V.gap), M = Math.round(V.across), ring = V.layout === 'ring', field = V.layout === 'field';
    const far = Math.min(V.far, most / M * gap - 8), k0 = Math.floor((z0 - 7) / gap), k1 = Math.ceil((z0 + far) / gap);
    const c1 = toLin(V.c_one), c2 = toLin(V.c_two), c3 = toLin(V.c_three), C = [c1, c2, c3];
    let n = 0; const c = {};
    for (let k = k0; k <= k1; k++) for (let j = 0; j < M && n < most; j++) {
      const id = (k * 97 + j * 13 + S.seed * 7919) | 0, r1 = rnd(id, 1, 1), r2 = rnd(id, 2, 1), r3 = rnd(id, 3, 1), r4 = rnd(id, 4, 1), r5 = rnd(id, 5, 1);
      let z = k * gap, x, y = V.hang, dx = 0, dy = 1, u;
      const side = j & 1 ? 1 : -1, ln = Math.floor(j / 2);
      if (ring) {
        const a = (j / M) * TAU + (V.rowturn * k + S.row) * RAD - Math.PI / 2 + (M === 4 ? Math.PI / 4 : 0);
        x = Math.cos(a) * V.lane; y = V.hang + Math.sin(a) * V.lane; dx = -Math.sin(a); dy = Math.cos(a); u = Math.sin(a - Math.PI / 2);
        if (V.loose) { z += (r2 - .5) * gap * V.loose; }
      } else {
        const lanes = Math.max(1, Math.ceil(M / 2)), even = V.lane + ln * V.side, any = V.lane + Math.pow((ln + r1) / lanes, .9) * V.side * lanes;
        const w = field ? any : mix(even, any, V.loose);
        x = side * w; u = side * (w - V.lane + .4) / (V.side * lanes + .4);
        z += (field ? (r2 - .5) * gap * 1.2 : (r2 - .5) * gap * V.loose) + Math.abs(w) * V.vee;
        if (M === 1) { x = (k & 1 ? 1 : -1) * w; u = Math.sign(x); }
      }
      c.k = k; c.j = j; c.M = M; c.x = u; c.id = id;
      const d = z - z0;
      let fade = smooth((far - d) / (far * .3)) * smooth((d + 6.5) / 4);
      if (fade <= 0) continue;
      // light: the pattern, the lamps of the actions, a faulty tube
      const b = lit(V, c, S.pat); let I = mix(1 - V.pdepth, 1, b);
      for (const w of S.waves) { const q = (d - w.at) / V.wavelen; if (Math.abs(q) < 1) I += w.s * V.wavepow * Math.pow(1 - Math.abs(q), 2); }
      if (S.strike < 9) { const s = S.strike - .25 - Math.max(d, 0) * .035 - r5 * .25; I *= s < 0 ? 0 : s < .35 ? (rnd(id, Math.floor(s * 26), 9) > .5 ? .9 : .05) : 1; }
      if (V.faulty > 0 && r4 < V.faulty) { const q = S.t * (6 + r5 * 9), i = Math.floor(q), calm = rnd(id, Math.floor(S.t * .7 + r5 * 5), 11) > .45; I *= calm ? .92 + .08 * rnd(id, i, 12) : rnd(id, i, 13) > .5 ? .75 : .06; }
      I *= mix(1, .35 + r3 * 1.1, V.uneven);
      // size and place
      let L = V.len * Math.max(.06, 1 + (r3 - .5) * 1.7 * V.lenvar);
      const hh = (r4 - .5) * 2 * V.hangvar + (V.heave ? V.heave * Math.sin(TAU * (k / V.heavelen + j * .06) - S.heave) : 0);
      if (!ring) y += hh; else { const g = 1 + hh * .25; x *= g; y = V.hang + (y - V.hang) * g; }
      // turning: across the view (like the hand of a clock), and toward you
      const mir = V.mirror === 'mirror' && side < 0 && !ring ? -1 : 1, rr = (r5 - .5) * 360 * V.turnrnd, cl = k * V.lagrow + j * V.lagside;
      const A = (V.turn + V.turnrow * k + V.turnside * (ring ? j : ln) + rr + turned(V.spinway, V.spinway === 'on' ? 360 : V.spinsize, S.spin - cl) + S.quarterAt(d)) * mir * RAD;
      const T = (V.tip + V.tiprow * k + (V.tipspin ? turned(V.spinway, V.spinway === 'on' ? 360 : V.spinsize, S.tip - cl) : 0)) * RAD;
      const ca = Math.cos(A), sa = Math.sin(A), ex = dx * ca + dy * sa, ey0 = dy * ca - dx * sa, ey = ey0 * Math.cos(T), ez = ey0 * Math.sin(T);
      let s0 = -L / 2, s1 = L / 2;
      if (V.pivot === 'foot') { s0 = 0; s1 = L; y -= L / 2; } else if (V.pivot === 'top') { s0 = -L; s1 = 0; y += L / 2; }
      if (V.runs > 0 && V.pattern !== 'still') {                    // the light runs along the tube instead of only dimming
        const g = mix(1, b, V.runs), a = s0, e = s1; if (V.runway === 'up') s1 = mix(a, e, g); else if (V.runway === 'down') s0 = mix(e, a, g); else { const m = (a + e) / 2, h = (e - a) / 2 * g; s0 = m - h; s1 = m + h; }
        I = mix(I, Math.max(I, g > .01 ? 1 : 0), V.runs); if (g < .012) continue;
      }
      if (I * fade < .003) continue;
      x += wayX(V, z);
      let ax = x + ex * s0, ay = y + ey * s0, az = z + ez * s0, bx = x + ex * s1, by = y + ey * s1, bz = z + ez * s1;
      const lo = V.thick * .01 + .015;                                 // nothing goes through the floor: it ends there
      if (ay < lo && by < lo) continue;
      if (ay < lo) { const f = (lo - ay) / (by - ay); ax += (bx - ax) * f; ay = lo; az += (bz - az) * f; } else if (by < lo) { const f = (lo - by) / (ay - by); bx += (ax - bx) * f; by = lo; bz += (az - bz) * f; }
      // colour
      let w = 0, col = null; const hue = S.hue;
      switch (V.colway) {
        case 'turns': w = fract((k + (V.layout === 'ring' ? 0 : 0)) / 3 + 1e-6) * 3 + hue * 3; break;
        case 'sides': w = (side < 0 ? 0 : 1) + hue * 3; break;
        case 'depth': w = k / V.colsize * 3 + hue * 3; break;
        case 'across': w = (ring ? j / M * 3 : Math.abs(u) * 2) + hue * 3; break;
        case 'light': w = clamp(1 - b, 0, 1) * 1; break;
        case 'any': w = Math.floor(rnd(id, 21 + Math.floor(hue * 3 + r1), 3) * 3); break;
        case 'spectrum': col = spec(k / V.colsize + (ring ? j / M : u * .15) + hue); break;
        default: w = hue ? hue * 3 : 0;
      }
      if (!col) { w = ((w % 3) + 3) % 3; const i = Math.floor(w), f = V.colway === 'turns' || V.colway === 'any' ? smooth((w - i - .35) / .3) : w - i, a = C[i], e = C[(i + 1) % 3]; col = [mix(a[0], e[0], f), mix(a[1], e[1], f), mix(a[2], e[2], f)]; }
      const o = n * 12; I *= fade * V.power;
      out[o] = ax; out[o + 1] = ay; out[o + 2] = az; out[o + 3] = I; out[o + 4] = bx; out[o + 5] = by; out[o + 6] = bz; out[o + 7] = V.thick * .005;
      out[o + 8] = col[0]; out[o + 9] = col[1]; out[o + 10] = col[2]; out[o + 11] = 0; n++;
    }
    return n;
  };
}
