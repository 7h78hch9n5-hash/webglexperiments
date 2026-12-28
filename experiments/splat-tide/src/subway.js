/* Splat Tide: a subway line of the future, made entirely in code. Black, nearly empty, drawn by a few lines of light: a station with a polished platform, dark columns and two
   long lamps in the ceiling; a round tunnel with thin rings of light; a second station; a square tunnel with thin frames. The train is a round red ring (traffic.ring in engine.js).
   Nothing is loaded.

   It gives a store for SplatTide.createScene. The line is 960 m long and joins itself end to end. One unit is one metre, y up; you ride along -z. A place on it is told by s (metres
   along -z), u (metres to the right of the track's middle) and v (metres over the platform). The platform and the bed of the track, LOW under it, are both mirrors (roadOver in
   engine.js: road.low, road.smooth). */
'use strict';
(() => {
  /* runs in a worker, so it uses nothing from outside. fine: the share of tiles (1: all), TW: the width of the store's pictures */
  function subwayWorker(fine, TW, tell) {
    const {sin, cos, sqrt, abs, min, max, floor, ceil, round, hypot, PI, exp, log} = Math, TAU = 2 * PI;
    const LEN = 960, LOW = 1.1, EDGE = -2.3, BACK = -15, TOP = 5.2, R = 3.7, MID = 1.5, BOX = 3.6, BOXTOP = 4.6;      // (EDGE: where the platform ends, BACK: the wall behind it, R and MID: the round tunnel, BOX: half the width of the square one)
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t, step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, wrap = s => ((s % LEN) + LEN) % LEN;
    const hash = (a, b, c) => { let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 1274126177) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = v => { const l = hypot(...v) || 1; return v.map(q => q / l); };

    // ---------------------------------------------------------------- the line: which part is where, how it winds
    const PARTS = [{k: 'hall', a: -26, b: 110}, {k: 'round', a: 110, b: 466}, {k: 'hall', a: 466, b: 602}, {k: 'box', a: 602, b: 934}], partAt = s => { s = wrap(s); if (s >= 934) s -= LEN; return PARTS.find(p => s < p.b); };
    const [T1, T2] = [PARTS[1], PARTS[3]], within = (p, s) => (s - p.a) / (p.b - p.a), swing = t => sin(PI * t) ** 2 * sin(TAU * t);
    const line = s => { const w = wrap(s) >= 934 ? wrap(s) - LEN : wrap(s), a = clamp(within(T1, w), 0, 1), b = clamp(within(T2, w), 0, 1); return [46 * (step(0, 1, a) - step(0, 1, b)) + 20 * swing(a) + 15 * swing(b), -7 * sin(PI * a) ** 2 - 5 * sin(PI * b) ** 2]; };
    const at = s => { const [x, h] = line(s), p = line(s + 0.5), q = line(s - 0.5), T = unit([p[0] - q[0], p[1] - q[1], -1]), S = unit([1, 0, p[0] - q[0]]); return {P: [x, h, -s], T, S, N: cross(S, T)}; }, frames = Array.from({length: LEN * 2 + 1}, (_, i) => at(i / 2));
    const frame = s => { const w = wrap(s) * 2, i = floor(w), f = w - i, a = frames[i], b = frames[i + 1], m = k => [0, 1, 2].map(q => a[k][q] + (b[k][q] - a[k][q]) * f), P = m('P'); P[2] = -s; return {P, T: m('T'), S: m('S'), N: m('N')}; };
    const spot = (f, u, v) => [0, 1, 2].map(i => f.P[i] + f.S[i] * u + f.N[i] * v), dir = (f, u, v, t = 0) => [0, 1, 2].map(i => f.S[i] * u + f.N[i] * v + f.T[i] * t);

    // ---------------------------------------------------------------- the lamps that run along it, by the kind of part: u, v, half as wide as they look, colour, how strong
    const WHITE = [0.86, 0.97, 1], TEAL = [0.3, 0.86, 0.9], side = v => sqrt((R - 0.05) ** 2 - (v - MID) ** 2);
    const LINES = {
      hall: [[-4.3, TOP - 0.03, 0.07, WHITE, 1, 0, -1], [-6.5, TOP - 0.03, 0.07, WHITE, 1, 0, -1], [EDGE + 0.05, -0.1, 0.035, WHITE, 0.45, 1, 0], [side(0.75), 0.75, 0.045, TEAL, 0.6, -1, 0], [side(2.75), 2.75, 0.045, TEAL, 0.6, -1, 0]],
      round: [[side(0.75), 0.75, 0.045, TEAL, 0.6, -1, 0], [side(2.75), 2.75, 0.045, TEAL, 0.6, -1, 0], [-side(1.6), 1.6, 0.035, WHITE, 0.4, 1, 0]],
      box: [[BOX - 0.04, 0.75, 0.045, TEAL, 0.6, -1, 0], [BOX - 0.04, 2.75, 0.045, TEAL, 0.6, -1, 0], [-BOX + 0.04, -LOW + 0.12, 0.035, WHITE, 0.4, 1, 0]]};
    const RINGS = [], FRAMES = []; for (let s = T1.a + 14; s < T1.b - 6; s += 16) RINGS.push(s); for (let s = T2.a + 10; s < T2.b - 6; s += 12) FRAMES.push(s);
    const COLUMNS = []; for (const p of [PARTS[0], PARTS[2]]) for (let s = p.a + 6; s < p.b - 3; s += 8) COLUMNS.push(s);
    const CU = -8.6, CW = 0.45, CD = 0.35;      // (a column: its middle, half its width, half its depth)
    // the light on a spot of a wall that faces (nu, nv, nt)
    const near = (list, s) => { let m = 1e9; for (const q of list) { let d = abs(wrap(q) - wrap(s)); d = min(d, LEN - d); if (d < m) m = d; } return m; };
    function light(kind, s, u, v, nu, nv, nt = 0) {
      const o = [0.012, 0.016, 0.018], add = (c, k) => { for (let i = 0; i < 3; i++) o[i] += c[i] * k; };
      for (const [a, b, , c, k] of LINES[kind]) { const x = a - u, y = b - v, d = max(hypot(x, y), 0.1), f = (x * nu + y * nv) / d; if (abs(nt) > 0.5) add(c, 0.35 * k / (d + 0.3)); else if (f > 0) add(c, 1.15 * k * f / (d + 0.12)); }
      if (kind === 'round') { const d = near(RINGS, s); add(WHITE, 0.5 * exp(-d / 0.8)); }
      if (kind === 'box') { const d = near(FRAMES, s); add(WHITE, 0.5 * exp(-d / 0.8)); }
      if (kind === 'hall') for (const c of COLUMNS) { let ds = wrap(c - CD) - wrap(s); if (ds > LEN / 2) ds -= LEN; if (ds < -LEN / 2) ds += LEN; if (abs(ds) > 9) continue; const x = CU + CW - u, y = clamp(v, 0.2, TOP - 0.2) - v, d = sqrt(x * x + ds * ds) || 0.01, f = max(0, x / d * nu + ds / d * nt) + 0.35 * abs(nv); if (u < CU + CW - 0.05 && ds < 0) continue; add(WHITE, 0.5 * f / (d + 0.35) / (1 + d * d / 30)); }
      return o;
    }

    // ---------------------------------------------------------------- the tiles
    const WALL = 252, LAMP = 253, LETTER = 254, TRIM = 255, FLOOR = 251; let cap = 1 << 18, n = 0, P = new Float32Array(cap * 3), D = new Float32Array(cap * 6), S = new Float32Array(cap * 2), C = new Uint8Array(cap * 4), W = new Uint8Array(cap);
    const film = v => { v = max(0, v); return clamp(v * (2.51 * v + 0.03) / (v * (2.43 * v + 0.59) + 0.14), 0, 1) ** (1 / 2.2); };
    // o: its middle, l: the way of its first side, f: the way it faces, a b: half its sides
    function tile(o, l, f, a, b, c, kind, who = 0) {
      if (n === cap) { cap *= 2; const grow = (q, m) => { const w = new q.constructor(cap * m); w.set(q); return w; }; P = grow(P, 3); D = grow(D, 6); S = grow(S, 2); C = grow(C, 4); W = grow(W, 1); }
      if (a < b) { l = cross(f, l); [a, b] = [b, a]; } P.set(o, n * 3); D.set(l, n * 6); D.set(f, n * 6 + 3); S[n * 2] = a; S[n * 2 + 1] = b; for (let i = 0; i < 3; i++) C[n * 4 + i] = 255 * (kind === LAMP || kind === LETTER ? clamp(c[i], 0, 1) ** (1 / 2.2) : film(c[i])) + 0.5; C[n * 4 + 3] = kind; W[n++] = who;
    }
    /* a strip of the wall that follows the line: from (u0, v0) to (u1, v1) of the section, facing (nu, nv), from s0 to s1. paint(s, u, v): how light its surface is there */
    function strip(kind, s0, s1, u0, v0, u1, v1, nu, nv, paint, long = 1.5, wide = 0.35, what = WALL) {
      const l = hypot(u1 - u0, v1 - v0), many = max(1, round(l / (wide / fine))), m = max(1, round((s1 - s0) / long)), d = (s1 - s0) / m;
      for (let i = 0; i < m; i++) { const s = s0 + (i + 0.5) * d, f = frame(s), face = dir(f, nu, nv); for (let j = 0; j < many; j++) { const t = (j + 0.5) / many, u = mix(u0, u1, t), v = mix(v0, v1, t), g = paint(s, u, v), E = light(kind, s, u, v, nu, nv); tile(spot(f, u, v), f.T, face, d * 0.52, l / many * 0.52, E.map(q => q * g), what); } }
    }
    const lamp = (o, l, f, a, b, c, k, who) => tile(o, l, f, a, b, c.map(q => q * k), LAMP, who);
    // glass that shines, a straight piece from (u0, v0) to (u1, v1), r half as thick, seen from both ways along the line and from the inside
    function tube(s, u0, v0, u1, v1, r, c, k, who, to = 0) { const f = frame(s), l = hypot(u1 - u0, v1 - v0), du = (u1 - u0) / l, dv = (v1 - v0) / l, o = spot(f, (u0 + u1) / 2, (v0 + v1) / 2), way = dir(f, du, dv); lamp(o, way, f.T, l / 2 + r * 0.6, r, c, k, who); let nu = -dv, nv = du; if (nu * (u0 + u1) / 2 + nv * ((v0 + v1) / 2 - MID) > 0) { nu = -nu; nv = -nv; } lamp(o, way, dir(f, nu, nv), l / 2 + r * 0.6, r, c, k, who); }

    // the round section, from its foot on the right over the top to its foot on the left
    const foot = Math.asin((-LOW - MID) / R), arc = (from, to, many) => Array.from({length: many + 1}, (_, i) => { const a = mix(from, to, i / many); return [R * cos(a), MID + R * sin(a)]; });
    const seam = (s, by) => abs(s / by - round(s / by)) * by, grain = (s, u, v) => 0.96 + 0.08 * hash(floor(s * 2), floor(u * 7 + v * 3), 5);
    const stone = (s, u, v) => 0.02 * grain(s, u, v), panel = (long, high, g) => (s, u, v, q = v) => g * (0.9 + 0.2 * hash(floor(s / long), floor(q / high + 0.01), 9)) * grain(s, u, v);
    const lining = panel(4, 1.2, 0.04), rail = () => 0.2;
    const bed = (kind, a, b, l, r) => { strip(kind, a, b, l, -LOW, r, -LOW, 0, 1, stone, 1, 0.45, FLOOR); for (const u of [-0.75, 0.75]) { strip(kind, a, b, u - 0.035, -LOW + 0.1, u + 0.035, -LOW + 0.1, 0, 1, rail, 1, 1); for (const e of [-1, 1]) strip(kind, a, b, u + e * 0.035, -LOW, u + e * 0.035, -LOW + 0.1, e, 0, rail, 1, 1); } };
    const vault = (kind, a, b, from, to) => { const l = arc(from, to, round(abs(to - from) * R / (0.11 / fine))); for (let i = 0; i + 1 < l.length; i++) { const [p, q] = [l[i], l[i + 1]], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - MID], k = hypot(...m); strip(kind, a, b, ...p, ...q, -m[0] / k, -m[1] / k, (s, u, v) => lining(s, u, v, i * 0.11), 1, 9); } };
    const along = (kind, a, b) => { for (const [u, v, r, c, k, nu, nv] of LINES[kind]) { const m = round((b - a) / 0.75), d = (b - a) / m; for (let i = 0; i < m; i++) { const f = frame(a + (i + 0.5) * d); lamp(spot(f, u, v), f.T, dir(f, nu, nv), d * 0.6, r, c, min(1, 0.55 + 0.5 * k)); } } };

    // letters of dots, seven high, as on the front of a train
    const DOTS = {A: '0e11111f111111', D: '1e11111111111e', E: '1f10101e10101f', F: '1f10101e101010', H: '1111111f111111', I: '0e04040404040e', M: '111b1515111111', N: '11191513111111', O: '0e11111111110e', P: '1e11111e101010', R: '1e11111e141211', S: '0f10100e01011e', T: '1f040404040404', U: '1111111111110e', W: '11111115151b11', X: '11110a040a1111', Y: '11110a04040404', ' ': '00000000000000'};
    /* words on a dark board: o its middle, l the way it reads, f the way it faces */
    function board(o, l, f, rows, q, who) {
      const up = cross(f, l), wide = max(...rows.map(([t]) => t.length)) * 6 + 5, high = rows.length * 10 + 2, off = (x, y, z) => [0, 1, 2].map(i => o[i] + l[i] * x * q + up[i] * y * q + f[i] * z);
      tile(off(0, 0, 0), l, f, wide * q / 2, high * q / 2, [0.004, 0.006, 0.007], WALL); for (const e of [-1, 1]) lamp(off(0, e * high / 2, 0.01), l, f, wide * q / 2, 0.012, TEAL, 0.6, who);
      rows.forEach(([t, c], r) => { const x0 = -t.length * 3 + 0.5; [...t].forEach((ch, i) => { const g = DOTS[ch] || DOTS[' ']; for (let y = 0; y < 7; y++) { const bits = parseInt(g.substr(y * 2, 2), 16); for (let x = 0; x < 5; x++) { let m = 0; while (x + m < 5 && bits >> (4 - x - m) & 1) m++; if (m) tile(off(x0 + i * 6 + x + (m - 1) / 2, high / 2 - 3 - r * 10 - y - 0.5, 0.02), l, f, q * (m - 0.1) / 2, q * 0.44, c, LETTER, who); x += m; } } }); });
    }

    const inside = (kind, u, v) => kind === 'round' ? v > -LOW && hypot(u, v - MID) < R : kind === 'box' ? v > -LOW && v < BOXTOP && abs(u) < BOX : v < TOP && (u < 0 ? u > EDGE ? v > -LOW : u > BACK && v > 0 : v > -LOW && hypot(u, v - MID) < R);
    // where two parts of different shape meet: a wall wherever only one of them is open. It faces the one that is
    function plate(s, before, after) {
      const f = frame(s), H = 0.06; for (let v = -LOW + H / 2; v < TOP; v += H) { let from = null, way = 0; for (let u = BACK - 0.02; u < R + 0.1; u += 0.02) { const a = inside(before, u, v), b = inside(after, u, v), w = a === b ? 0 : a ? -1 : 1; if (w !== way) { if (way) { const m = max(1, ceil((u - from) / 1.2)), l = (u - from) / m, k = way < 0 ? before : after; for (let i = 0; i < m; i++) { const x = from + (i + 0.5) * l, E = light(k, s + way * 0.4, x, v, 0, 0, way); tile(spot(f, x, v), f.S, dir(f, 0, 0, way), l * 0.505, H * 0.52, E.map(q => q * 0.05 * grain(x, v, 1)), WALL); } } from = u; way = w; } } }
    }
    const mouth = (s, shape) => { const l = shape === 'round' ? arc(foot, PI - foot, 48).map(([u, v]) => [u * 0.985, MID + (v - MID) * 0.985]) : [[BOX - 0.06, -LOW], [BOX - 0.06, BOXTOP - 0.06], [-BOX + 0.06, BOXTOP - 0.06], [-BOX + 0.06, -LOW]]; for (let i = 0; i + 1 < l.length; i++) tube(s, ...l[i], ...l[i + 1], 0.045, WHITE, 0.95); };

    // the joints between the panels: thin dark lines round the section
    const joint = (s, l) => { const f = frame(s); for (let i = 0; i + 1 < l.length; i++) { const [p, q] = [l[i], l[i + 1]], du = q[0] - p[0], dv = q[1] - p[1], k = hypot(du, dv), o = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; let nu = -dv / k, nv = du / k; if (nu * o[0] + nv * (o[1] - MID) > 0) { nu = -nu; nv = -nv; } tile(spot(f, o[0] + nu * 0.006, o[1] + nv * 0.006), dir(f, du / k, dv / k), dir(f, nu, nv), k / 2 * 1.03, 0.018, [0.001, 0.0012, 0.0013], TRIM); } };
    const glows = [], shine = (s0, u0, v0, s1, u1, v1, r, reach, c, k, face = null, who = 0) => { const a = spot(frame(s0), u0, v0), b = spot(frame(s1), u1, v1), w = face ? dir(frame((s0 + s1) / 2), ...face) : [0, 0, 0]; glows.push(...a, r, ...b, reach, ...c.map(q => q * k), face ? 1 : 0, ...w, who); };
    PARTS.forEach(({k, a, b}, i) => {
      tell(k === 'hall' ? 'Building a station…' : 'Boring the tunnel…', i / PARTS.length);
      along(k, a, b); for (const [u, v, r, c, p, nu, nv] of LINES[k]) for (let s = a; s < b - 1; s += (b - a) / round((b - a) / 34)) shine(s, u, v, s + (b - a) / round((b - a) / 34), u, v, 0.1, 7, c, 3.2 * p, [nu, nv]);
      if (k === 'round') {
        bed(k, a, b, -R * cos(foot), R * cos(foot)); vault(k, a, b, foot, PI - foot); const l = arc(foot, PI - foot, 48).map(([u, v]) => [u * 0.98, MID + (v - MID) * 0.98]);
        for (let s = a + 6; s < b; s += 4) joint(s, arc(foot, PI - foot, 32));
        RINGS.forEach((s, j) => { const big = j % 4 === 3, who = 1 + j % 60; for (let q = 0; q + 1 < l.length; q++) tube(s, ...l[q], ...l[q + 1], big ? 0.08 : 0.042, WHITE, big ? 1 : 0.7, who); for (let q = 0; q < 6; q++) { const p = l[q * 8], w = l[q * 8 + 8]; shine(s, ...p, s, ...w, 0.12, big ? 9 : 6, WHITE, big ? 2 : 0.7, null, who); } });
      } else if (k === 'box') {
        bed(k, a, b, -BOX, BOX); const p = panel(6, 1.9, 0.04); for (const e of [-1, 1]) strip(k, a, b, e * BOX, -LOW, e * BOX, BOXTOP, -e, 0, p, 1, 0.12); strip(k, a, b, -BOX, BOXTOP, BOX, BOXTOP, 0, -1, (s, u) => p(s, u, 0, u + 9.5), 1, 0.3);
        for (let s = a + 4; s < b; s += 6) joint(s, [[BOX, -LOW], [BOX, BOXTOP], [-BOX, BOXTOP], [-BOX, -LOW]]);
        FRAMES.forEach((s, j) => { const big = j % 4 === 3, who = 61 + j % 60, x = BOX - 0.07, y = BOXTOP - 0.07, r = big ? 0.08 : 0.042, l = [[x, -LOW], [x, y], [-x, y], [-x, -LOW]]; for (let q = 0; q < 3; q++) { tube(s, ...l[q], ...l[q + 1], r, WHITE, big ? 1 : 0.7, who); shine(s, ...l[q], s, ...l[q + 1], 0.12, big ? 9 : 6, WHITE, big ? 3.6 : 1.2, null, who); }
          for (const [u, v] of [[x - 0.4, y - 0.4], [-x + 0.4, y - 0.4], [x - 0.4, -LOW + 0.5], [-x + 0.4, -LOW + 0.5]]) lamp(spot(frame(s), u, v), frame(s).S, frame(s).T, 0.03, 0.03, WHITE, 0.9, who); });
      } else {
        bed(k, a, b, EDGE, R * cos(foot)); vault(k, a, b, foot, PI / 2); strip(k, a, b, EDGE, -LOW, EDGE, 0, 1, 0, () => 0.03, 2, 0.4);
        // the platform: polished black, a band of small studs along its edge
        strip(k, a, b, BACK, 0, EDGE, 0, 0, 1, stone, 1, 0.5, FLOOR); strip(k, a, b, EDGE - 0.85, 0.004, EDGE - 0.45, 0.004, 0, 1, () => 0.09, 2, 0.2); if (fine > 0.9) for (let s = a + 0.1; s < b; s += 0.2) { const f = frame(s); for (let q = 0; q < 3; q++) { const u = EDGE - 0.78 + q * 0.13, E = light(k, s, u, 0, 0, 1); tile(spot(f, u, 0.012), f.T, f.N, 0.045, 0.045, E.map(x => x * 0.3), WALL); } }
        const roof = panel(2, 1.1, 0.03), back = panel(4, 9, 0.05); strip(k, a, b, 0, TOP, BACK, TOP, 0, -1, (s, u) => roof(s, u, 0, u + 22) * 1, 1, 0.1375); strip(k, a, b, BACK, 0, BACK, TOP, 1, 0, back, 2, 0.6);
        for (let s = a + 1; s < b; s += 2) for (const u of [-3.2, -5.4, -7.6]) { const f = frame(s); lamp(spot(f, u, TOP - 0.03), f.T, dir(f, 0, -1), 0.045, 0.045, WHITE, 0.8); }
        for (let s = a + 2; s < b; s += 4) joint(s, [...arc(foot, PI / 2, 24), [-5, TOP], [-10, TOP], [BACK, TOP]]); for (const u of [-0.02, -2.2, -8.9, -11.1, -13.3]) strip(k, a, b, u - 0.018, TOP - 0.006, u + 0.018, TOP - 0.006, 0, -1, () => 0.002, 1, 1, TRIM);
        // two low lamps along the foot of the back wall
        for (let s = a + 1; s < b - 1; s += 2) { const f = frame(s + 1); lamp(spot(f, BACK + 0.03, 0.1), f.T, f.S, 1.01, 0.02, TEAL, 0.5); }
        for (const s of COLUMNS) if (partAt(s) === PARTS[i]) {
          for (const [u, ds, nu, nt, w] of [[CU + CW, 0, 1, 0, CD], [CU - CW, 0, -1, 0, CD], [CU, -CD, 0, -1, CW], [CU, CD, 0, 1, CW]]) { const f = frame(s + ds), face = dir(f, nu, 0, nt); for (let v = 0; v < TOP - 0.01; v += TOP / 10) for (const e of [-0.5, 0.5]) { const m = v + TOP / 20, U = nu ? u : u + e * w, t = nu ? ds + e * w : ds, E = light(k, s + t, U, m, nu, 0, nt); tile(spot(frame(s + t), U, m), f.N, face, TOP / 20 * 1.01, w / 2 * 1.02, E.map(q => q * 0.045), WALL); } }
          const f = frame(s - CD + 0.05), g = frame(s - CD - 0.005); for (let q = 0; q < 4; q++) { const v = 0.12 + (q + 0.5) * (TOP - 0.3) / 4; lamp(spot(f, CU + CW + 0.006, v), f.N, f.S, (TOP - 0.3) / 8 * 1.01, 0.045, WHITE, 1); lamp(spot(g, CU + CW - 0.045, v), g.N, dir(g, 0, 0, -1), (TOP - 0.3) / 8 * 1.01, 0.045, WHITE, 1); } shine(s - CD, CU + CW, 0.15, s - CD, CU + CW, TOP - 0.15, 0.1, 7, WHITE, 3.4, [0.7, 0, -0.7]);
        }
        const name = i ? 'TOMORROW' : 'THE FUTURE', rows = [['NEXT STOP', WHITE], [name, TEAL]], who = 121 + i;
        for (let s = a + 24; s < b - 10; s += 44) { const f = frame(s), u = 3.35; board(spot(f, u, 1.75), f.T.map(q => -q), f.S.map(q => -q), rows, 0.05, who); shine(s - 1.5, u - 0.1, 1.75, s + 1.5, u - 0.1, 1.75, 0.3, 6, WHITE, 1.6, [-1, 0], who); }
        for (const s of [a + 46, a + 110]) { const f = frame(s), o = spot(f, -5.4, 3.75); board(o, f.S, f.T.map(q => -q), rows, 0.05, who); board(spot(frame(s + 0.06), -5.4, 3.75), f.S.map(q => -q), f.T, rows, 0.05, who); for (const e of [-1.4, 1.4]) tile(spot(f, -5.4 + e, 4.7), f.N, f.T, 0.5, 0.015, [0.03, 0.03, 0.03], WALL); }
      }
      const next = PARTS[(i + 1) % 4]; plate(b, k, next.k); mouth(k === 'hall' ? b - 0.05 : b + 0.05, k === 'hall' ? next.k : k);
    });

    // ---------------------------------------------------------------- laid out as SplatTide.makeStore does
    tell('Placing the tiles…', 0.96);
    const h = ceil(n / TW), t0 = new Float32Array(TW * h * 4), t1 = new Uint8Array(TW * h * 4), t2 = new Uint8Array(TW * h * 4), who = new Uint8Array(TW * h * 4), tag = new Uint8Array(n), to = new Uint32Array(n); for (let i = 0; i < n; i++) to[i] = i; for (let i = n - 1; i > 0; i--) { const j = floor(hash(i, 3, 7) * (i + 1)), v = to[i]; to[i] = to[j]; to[j] = v; }
    const code = v => clamp(round((log(max(v, 1e-5)) + 10) * 16), 0, 255);
    for (let i = 0; i < n; i++) {
      const q = to[i] * 4, [lx, ly, lz, nx, ny, nz] = D.subarray(i * 6, i * 6 + 6), a = S[i * 2], w = S[i * 2 + 1], kind = C[i * 4 + 3]; let z = P[i * 3 + 2]; if (z > 0) z -= LEN;
      t0[q] = P[i * 3]; t0[q + 1] = P[i * 3 + 1]; t0[q + 2] = z; t0[q + 3] = code(a) + 256 * code(w); t1[q] = code(0.004); for (let k = 0; k < 3; k++) t2[q + k] = C[i * 4 + k]; t2[q + 3] = kind === FLOOR ? WALL : kind; tag[to[i]] = kind === FLOOR ? 1 : 0; if (W[i]) { who[q] = W[i]; who[q + 1] = 255; }
      const [mx, my, mz] = cross([nx, ny, nz], [lx, ly, lz]), tr = lx + my + nz; let qw, qx, qy, qz;
      if (tr > 0) { const s = sqrt(tr + 1) * 2; qw = s / 4; qx = (mz - ny) / s; qy = (nx - lz) / s; qz = (ly - mx) / s; } else if (lx > my && lx > nz) { const s = sqrt(1 + lx - my - nz) * 2; qw = (mz - ny) / s; qx = s / 4; qy = (mx + ly) / s; qz = (nx + lz) / s; } else if (my > nz) { const s = sqrt(1 + my - lx - nz) * 2; qw = (nx - lz) / s; qx = (mx + ly) / s; qy = s / 4; qz = (ny + mz) / s; } else { const s = sqrt(1 + nz - lx - my) * 2; qw = (ly - mx) / s; qx = (nx + lz) / s; qy = (ny + mz) / s; qz = s / 4; }
      // (a tile looks the same turned half round on its face. Only three of the four numbers are kept, and the fourth is only exact when it is large: so it is turned if that helps)
      if (abs(qz) > abs(qw)) [qx, qy, qz, qw] = [qy, -qx, qw, -qz];
      if (qw < 0) { qx = -qx; qy = -qy; qz = -qz; } t1[q + 1] = round(qx * 127.5 + 127.5); t1[q + 2] = round(qy * 127.5 + 127.5); t1[q + 3] = round(qz * 127.5 + 127.5);
    }
    // the haze: its colour in every cell and how thick it hangs there; a cell more at both ends, where the repeats meet
    const GX = 56, GY = 18, GZ = 240, X0 = -34, Y0 = -10, VX = 2, VZ = LEN / GZ, data = new Float32Array(GX * GY * (GZ + 2) * 4);
    for (let c = 0; c < GZ + 2; c++) { const s = LEN - (c - 0.5) * VZ, f = frame(s), k = partAt(s).k; for (let b = 0; b < GY; b++) for (let a = 0; a < GX; a++) {
      const x = X0 + (a + 0.5) * VX - f.P[0], y = Y0 + b + 0.5 - f.P[1], u = clamp(x / max(f.S[0], 0.5), k === 'hall' ? BACK + 1 : -3, 3), v = clamp(y, -0.8, 4.4), o = (a + GX * (b + GY * c)) * 4, sum = [0.012, 0.017, 0.019]; for (const [p, q, , col, w] of LINES[k]) for (let i = 0; i < 3; i++) sum[i] += col[i] * w * 0.035 / (hypot(p - u, q - v) + 0.7);
      for (let i = 0; i < 3; i++) data[o + i] = film(sum[i]); data[o + 3] = k === 'hall' ? 0.007 : 0.009; } }

    // the track: its middle, sideways and up, a metre apart (w: whether a platform lies beside it there); the trains
    const wide = LEN + 2, road = new Float32Array(LEN * 12), ways = new Float32Array(wide * 12); for (let i = 0; i < wide; i++) { const f = frame(i); [f.P, f.S, f.N].forEach((v, k) => { ways.set(v, (k * wide + i) * 4); if (i < LEN) { road.set(v, (k * LEN + i) * 4); if (!k) road[i * 4 + 3] = partAt(i).k === 'hall' ? 1 : 0; } }); }
    const cars = [], ALL = 32; for (let i = 0; i < ALL; i++) { let slot = 0; for (let b = 0; b < 5; b++) slot |= (i >> b & 1) << (4 - b); cars.push(0, wrap(64 + slot * LEN / ALL + 5 * (hash(i, 1, 1) - 0.5)), 0, 30, hash(i, 2, 2), i / 8); }
    const way = []; for (let s = 0; s <= LEN; s += 4) { const [x, y] = line(s); way.push([x, y, -s]); }
    return {n, h, t0, t1, t2, who, floor: tag, glows: new Float32Array(glows), road: {n: LEN, half: 15.4, data: road, low: LOW, edge: EDGE, smooth: 1}, traffic: {ways, wide, roads: [{len: LEN, loop: LEN}], cars: new Float32Array(cars), ring: {r: 1.9, up: 0.95, floor: -LOW}},
      air: {mist: true, nx: GX, ny: GY, nz: GZ + 2, x: X0, y: Y0, z: -LEN - VZ, sx: VX, sy: 1, sz: VZ, along: [0, 0, -LEN], reach: 300, near: 1, own: 1, data}, cam: [way[0][0], 1.15, 0], yaw: 0, pitch: 0, unit: 1.6, floorY: 0, skyAt: 5000, thin: 90, crisp: 3.5, whole: true, wallsEnd: 600, dry: true, sight: 420, always: true, loop: {a: {x: way[0][0], y: 0, z: 0, yaw: 0}, b: {x: way[0][0], y: 0, z: -LEN, yaw: 0}, way, hilly: true}};
  }

  function makeSubway(progress = () => {}) {
    const small = matchMedia('(pointer:coarse)').matches, code = `const make = ${subwayWorker}; onmessage = e => { try { const s = make(e.data.fine, e.data.TW, (t, k) => postMessage({t, k})); postMessage({s}, [s.t0, s.t1, s.t2, s.who, s.floor, s.glows, s.road.data, s.traffic.ways, s.traffic.cars, s.air.data].map(v => v.buffer)); } catch (x) { postMessage({bad: String(x && x.message || x)}); } };`;
    const url = URL.createObjectURL(new Blob([code], {type: 'text/javascript'})), w = new Worker(url), no = m => new Error('The subway couldn\'t be built: ' + (m || 'no memory'));
    return new Promise((yes, fail) => { w.onmessage = e => { const m = e.data; if (m.t) progress(m.t, m.k); else if (m.s) yes(m.s); else fail(no(m.bad)); }; w.onerror = e => fail(no(e.message)); w.postMessage({fine: small ? 0.6 : 1, TW: SplatTide.makeStore(1).t0.length / 4}); }).finally(() => { w.terminate(); URL.revokeObjectURL(url); });
  }
  Object.assign(globalThis.SplatTide = globalThis.SplatTide || {}, {makeSubway, subwayWorker});
})();
