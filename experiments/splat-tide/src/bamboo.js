/* Splat Tide: a bamboo forest made entirely in code, after a photograph: a low sun bursting through tall stems, light coming through the leaves, dwarf bamboo
   all over the ground. Nothing is loaded. The stems, branches and leaves are grown from rules; then the light is followed through the leaves: how much sun
   still arrives at every spot, how much sky it sees, and the green glow that lit leaves give each other. All of it in a worker, in the background.

   It gives a store for SplatTide.createScene, like alley.js. One stretch of forest, 40 m long, joins itself end to end: whatever sticks out at one end is
   put back in at the other, so there is no seam. Metres, y up; you walk along -z, toward the sun. */
'use strict';
(() => {
  /* runs in a worker, so it uses nothing from outside. fine: the share of splats (1: all), TW: the width of the store's pictures */
  function bambooWorker(fine, TW, tell) {
    const {sin, cos, sqrt, abs, min, max, floor, round, hypot, PI, exp, log} = Math, TAU = 2 * PI, RAD = PI / 180;
    const LEN = 40, HALF = 34, BEND = 2.6;                                                  // one repeat; how far it reaches to either side; how far the way swings out
    const EL = 17 * RAD, AZ = 1.5 * RAD, SUN = [sin(AZ) * cos(EL), sin(EL), -cos(AZ) * cos(EL)];
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t, step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const dice = s => () => { s |= 0; s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const rnd = dice(20261226), some = (a, b) => a + (b - a) * rnd(), swing = a => (rnd() + rnd() + rnd() - 1.5) * a / 1.5;
    const hash = (a, b, c) => { let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 1274126177) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
    // soft noise that repeats with the forest; per: how many lumps to one repeat
    const noise = (x, y, z, per) => { const s = per / LEN; x *= s; y *= s; z *= s; const a = floor(x), b = floor(y), c = floor(z); let u = x - a, v = y - b, w = z - c; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w); const c0 = ((c % per) + per) % per, c1 = (c0 + 1) % per;
      return mix(mix(mix(hash(a, b, c0), hash(a + 1, b, c0), u), mix(hash(a, b + 1, c0), hash(a + 1, b + 1, c0), u), v), mix(mix(hash(a, b, c1), hash(a + 1, b, c1), u), mix(hash(a, b + 1, c1), hash(a + 1, b + 1, c1), u), v), w); };
    const way = z => -BEND * (1 - cos(TAU * z / LEN)) / 2, off = (x, z) => abs(x - way(z));
    const ground = (x, z) => { const d = off(x, z), q = TAU * z / LEN, k = step(1, 10, d); return k * (0.34 * sin(q + x * 0.31 + 1) + 0.22 * sin(2 * q - x * 0.47) + 0.1 * sin(5 * q + x * 1.1)) + 1.1 * step(9, 34, d) + 0.05 * noise(x, 0, z, 34); };

    // ---------------------------------------------------------------- the splats: place, long direction, the way it faces, three half sizes, colour, kind
    const CULM = 0, LEAF = 1, SOIL = 2, SKY = 3;
    let cap = 1 << 21, n = 0, P = new Float32Array(cap * 3), D = new Int8Array(cap * 6), S = new Float32Array(cap * 2), A = new Uint8Array(cap * 3), K = new Uint8Array(cap);
    const put = (x, y, z, lx, ly, lz, nx, ny, nz, long, wide, r, g, b, k) => {
      if (n === cap) { cap = cap * 1.5 | 0; const grow = (a, m) => { const o = new a.constructor(cap * m); o.set(a); return o; }; P = grow(P, 3); D = grow(D, 6); S = grow(S, 2); A = grow(A, 3); K = grow(K, 1); }
      const i = n * 3, d = n * 6; if (k !== SKY) z -= LEN * Math.ceil(z / LEN);
      P[i] = x; P[i + 1] = y; P[i + 2] = z; D[d] = lx * 127; D[d + 1] = ly * 127; D[d + 2] = lz * 127; D[d + 3] = nx * 127; D[d + 4] = ny * 127; D[d + 5] = nz * 127;
      S[n * 2] = long; S[n * 2 + 1] = wide; A[i] = 255 * sqrt(clamp(r, 0, 1)); A[i + 1] = 255 * sqrt(clamp(g, 0, 1)); A[i + 2] = 255 * sqrt(clamp(b, 0, 1)); K[n] = k; n++;
    };
    // a leaf from a point along a direction: long, narrow, facing up as far as its direction allows, rolled a little
    const leaf = (x, y, z, dx, dy, dz, long, wide, c, roll, fold) => {
      let sx = dz, sz = -dx, l = hypot(sx, sz) || 1; sx /= l; sz /= l; let ux = -sz * dy * -1, uy = 0, uz = 0;
      ux = dy * sz; uy = dz * sx - dx * sz; uz = -dy * sx; if (uy < 0) { ux = -ux; uy = -uy; uz = -uz; }                              // (square to the direction and to its level side)
      const cr = cos(roll), sr = sin(roll), nx = ux * cr + sx * sr, ny = uy * cr, nz = uz * cr + sz * sr, t = 0.45 + 1.1 * rnd() ** 1.5;
      const r = c[0] * t, g = c[1] * t, b = c[2] * t;
      if (!fold) { put(x + dx * long / 2, y + dy * long / 2, z + dz * long / 2, dx, dy, dz, nx, ny, nz, long * 0.36, wide * 0.42, r, g, b, LEAF); return; }
      // near you a leaf is two pieces, the outer one narrower and hanging
      const h = long * 0.5; put(x + dx * h / 2, y + dy * h / 2, z + dz * h / 2, dx, dy, dz, nx, ny, nz, h * 0.42, wide * 0.42, r * 0.92, g * 0.92, b * 0.92, LEAF);
      const px = x + dx * h, py = y + dy * h, pz = z + dz * h; let ex = dx, ey = dy - fold, ez = dz; l = hypot(ex, ey, ez); ex /= l; ey /= l; ez /= l; let vx = ey * sz, vy = ez * sx - ex * sz, vz = -ey * sx; if (vy < 0) { vx = -vx; vy = -vy; vz = -vz; }
      put(px + ex * h / 2, py + ey * h / 2, pz + ez * h / 2, ex, ey, ez, vx * cr + sx * sr, vy * cr, vz * cr + sz * sr, h * 0.44, wide * 0.27, r * 1.08, g * 1.08, b, LEAF);
    };

    // ---------------------------------------------------------------- where the stems stand
    tell('Growing the bamboo…', 0);
    const culms = [];
    const free = (x, z, r) => { for (const c of culms) { let dz = abs(c.z - z); dz = min(dz, LEN - dz); if ((c.x - x) ** 2 + dz * dz < r * r) return false; } return true; };
    // those you see first, placed as in the photograph: x, z, thickness, how they lean over their whole height (across, away), tint
    for (const [x, z, r, ax, az, t] of [[-2.25, -6.5, 0.074, 0.7, -0.6, 0.15], [-1.72, -8.4, 0.062, 1.5, -1.2, 0.3], [-1.95, -9.9, 0.055, 0.9, 0.5, 0.2], [0.62, -11.2, 0.052, -1.2, -1.6, 0.6], [1.62, -9.4, 0.056, 0.1, -0.6, 0.35], [1.8, -8.1, 0.072, -0.25, 0.4, 0.05], [2.35, -9.0, 0.058, 0.2, -0.8, 0.4], [2.55, -8.3, 0.07, -1.1, 0.9, 0.45], [4.1, -10.4, 0.062, -0.5, 0.4, 0.1], [-4.3, -8.2, 0.056, 1.5, 0.3, 0.5], [-3.9, -10.6, 0.06, 0.7, 0.6, 0.2], [0.75, -17.5, 0.055, 1.6, 0.5, 0.4], [1.9, -16.2, 0.05, -2.1, -0.3, 0.7]]) culms.push({x, z, r, ax, az, t, hero: true});
    for (let t = 0; t < 14000 && culms.length < 760; t++) {
      const x = some(-HALF + 1, HALF - 1), z = some(-LEN, 0), d = off(x, z); if (d < 1.3 || rnd() > (d < 15 ? 1 : 0.6)) continue; if (z > -13 && z < -1 && abs(x) < 3.2 && x > way(z) - 3) continue;
      if (!free(x, z, d < 15 ? some(0.6, 1.7) : 1.3)) continue; const old = rnd(); culms.push({x, z, r: some(0.036, 0.07), ax: swing(3.4) + (rnd() < 0.08 ? swing(5) : 0), az: swing(3), t: old < 0.45 ? some(0, 0.3) : old < 0.85 ? some(0.3, 0.7) : some(0.7, 1)});
    }
    const POWDER = [0.12, 0.25, 0.2], GREEN = [0.08, 0.2, 0.06], OLD = [0.2, 0.25, 0.06], LEAFY = [[0.2, 0.36, 0.05], [0.16, 0.34, 0.06], [0.28, 0.4, 0.05], [0.14, 0.29, 0.07]], one = l => l[floor(rnd() * l.length)];
    const tone = t => t < 0.5 ? POWDER.map((v, i) => mix(v, GREEN[i], t * 2)) : GREEN.map((v, i) => mix(v, OLD[i], t * 2 - 1));

    // a spray of leaves round a twig's point, hanging outward. big: farther off, fewer and larger
    const spray = (x, y, z, ox, oz, count, big, spread) => {
      for (let i = 0; i < count; i++) { const a = some(-1.25, 1.25), c = cos(a), s = sin(a), qx = ox * c - oz * s, qz = ox * s + oz * c, down = some(-0.95, 0.25), l = 1 / hypot(1, down);
        leaf(x + swing(spread), y + swing(spread * 0.6), z + swing(spread), qx * l, down * l, qz * l, some(0.08, 0.14) * big, some(0.011, 0.019) * big, one(LEAFY), swing(1.1)); }
    };
    const thread = (p, q, r, c) => { const l = hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), k = max(1, round(l / 0.16)), t = [(q[0] - p[0]) / l, (q[1] - p[1]) / l, (q[2] - p[2]) / l]; let nx = t[2], nz = -t[0]; const m = hypot(nx, nz) || 1;
      for (let i = 0; i < k; i++) { const s = (i + 0.5) / k; put(mix(p[0], q[0], s), mix(p[1], q[1], s), mix(p[2], q[2], s), ...t, nx / m, 0, nz / m, l / k * 0.55, r, c[0], c[1], c[2], CULM); } };
    for (const c of culms) {
      const d = off(c.x, c.z), near = d < 8 ? 1 : d < 16 ? 0.6 : 0.36, tall = c.tall = some(15.5, 20.5) * (0.75 + 3.6 * c.r), g0 = ground(c.x, c.z) - 0.05, flop = some(0.8, 3), fa = rnd() * TAU, fx = cos(fa) * flop, fz = sin(fa) * flop, col = tone(c.t), around = max(5, round(11 * near * sqrt(fine) * (0.6 + 6 * c.r))), seed = rnd() * 99;
      const at = h => { const s = h / tall, b = s ** 3.2; return [c.x + c.ax * s * 0.7 + c.ax * s * s * 0.3 + fx * b, g0 + h * (1 - 0.03 * b * flop), c.z + c.az * s + fz * b]; }, thick = h => c.r * (1 - 0.82 * (h / tall) ** 1.3) * (h < 0.4 ? 1.12 - 0.3 * h : 1); c.at = at;
      let h = 0, node = 0, side = rnd() * TAU; const leafy = d > 9 ? some(3.4, 7) : some(5.6, 8);
      while (h < tall - 0.2) {
        const gap = min(0.13 + 0.22 * step(0, 3, h), 0.35) * (0.9 + 0.2 * rnd()) * (1 - 0.35 * step(12, 20, h)), p = at(h), q = at(h + gap); let tx = q[0] - p[0], ty = q[1] - p[1], tz = q[2] - p[2]; const l = hypot(tx, ty, tz); tx /= l; ty /= l; tz /= l;
        let ex = ty, ey = -tx, el = hypot(ex, ey); ex /= el; ey /= el; const fx2 = -tz * ey, fy2 = tz * ex, fz2 = tx * ey - ty * ex, coarse = h > 9 ? 1.7 : 1, ka = max(5, round(around / coarse ** 0.7)), sl = 0.055 / near * coarse / sqrt(fine), kl = max(1, round(gap / sl)), tone2 = 0.86 + 0.28 * hash(node, seed * 100 | 0, 3);
        for (let j = 0; j < kl; j++) for (let i = 0; i < ka; i++) {
          const s = (j + rnd()) / kl, w = (i + rnd() * 0.6) / ka * TAU, x = ex * cos(w) + fx2 * sin(w), y = ey * cos(w) + fy2 * sin(w), z = fz2 * sin(w), R = thick(h + gap * s), up = s * gap;
          // weather: pale powder toward the upper end of each joint, streaks, lichen low down
          const streak = noise(w * 9 + seed, h * 0.4, w * 3, 40), low = step(2.2, 0, h - 1.4 * streak), bloom = step(gap * 0.55, gap, up) * 0.35 * (1 - c.t); let k = tone2 * (0.78 + 0.45 * streak);
          let r = col[0] * k, g = col[1] * k, b = col[2] * k; r = mix(r, 0.3, bloom); g = mix(g, 0.38, bloom); b = mix(b, 0.32, bloom); r = mix(r, 0.06, 0.4 * low); g = mix(g, 0.1, 0.4 * low); b = mix(b, 0.03, 0.4 * low);
          put(p[0] + tx * up + x * R, p[1] + ty * up + y * R, p[2] + tz * up + z * R, tx, ty, tz, x, y, z, gap / kl * 0.6, TAU * R / ka * 0.6, r, g, b, CULM);
        }
        // the ring at the joint: a pale line with a dark one under it
        if (near > 0.5 && h > 0.1 && h < 14) for (const [dy, w2, cc, bulge] of [[-0.02, 0.01, [0.42, 0.47, 0.38], 1.02], [0, 0.0055, [0.035, 0.05, 0.02], 1.05], [0.012, 0.005, [0.3, 0.33, 0.17], 1.1]]) for (let i = 0; i < ka; i++) { const w = (i + rnd() * 0.4) / ka * TAU, x = ex * cos(w) + fx2 * sin(w), y = ey * cos(w) + fy2 * sin(w), z = fz2 * sin(w), a = -ex * sin(w) + fx2 * cos(w), b = -ey * sin(w) + fy2 * cos(w), e = fz2 * cos(w), R = thick(h) * bulge;
          put(p[0] + tx * dy + x * R, p[1] + ty * dy + y * R, p[2] + tz * dy + z * R, a, b, e, x, y, z, TAU * R / ka * 0.62, w2, ...cc, CULM); }
        // from some height on two branches leave each joint, on alternating sides
        if (h > leafy) {
          const s = (h - leafy) / (tall - leafy), open = 1 - 0.72 * step(3.4, 0.9, off(p[0], p[2])) * step(16, 11, h);                      // (thinner over the way, so the sun finds it)
          for (let e = 0; e < 2; e++) { side += PI + swing(0.8); if (rnd() > open) continue; const ox = cos(side), oz = sin(side), far = some(0.7, 1.9) * (1.05 - 0.62 * s) * (0.5 + 0.5 * step(0, 0.15, s)), rise = some(0.25, 0.75), a = [p[0], p[1], p[2]], m = [p[0] + ox * far * 0.5, p[1] + rise * far * 0.6, p[2] + oz * far * 0.5], z = [p[0] + ox * far, p[1] + rise * far * 0.62, p[2] + oz * far];
            if (near > 0.5) { thread(a, m, 0.0045, col); thread(m, z, 0.003, col); }
            const big = near === 1 ? 1.25 : near > 0.5 ? 1.55 : 2.1, many = (near === 1 ? 20 : near > 0.5 ? 13 : 8) * fine;
            for (let q = 0; q < 4; q++) { const t = 0.35 + 0.65 * (q + rnd()) / 4, v = t < 0.5 ? [mix(a[0], m[0], t * 2), mix(a[1], m[1], t * 2), mix(a[2], m[2], t * 2)] : [mix(m[0], z[0], t * 2 - 1), mix(m[1], z[1], t * 2 - 1), mix(m[2], z[2], t * 2 - 1)]; spray(v[0], v[1], v[2], ox, oz, floor(many + rnd()), big, 0.24); }
          }
        }
        h += gap; node++;
      }
    }
    // young bamboo between them, leafy almost to the ground; and thickets farther off, which close the view between the stems
    for (let i = 0; i < 230; i++) { const x = some(-HALF + 1, HALF - 1), z = some(-LEN, 0), d = off(x, z); if (d < 6.5 || noise(x, 7, z, 8) < 0.42) continue; const g = ground(x, z), tall = some(1.6, 5.5), big = d < 12 ? 1.35 : 2, col = tone(some(0.3, 0.8)), lx = swing(1.2), lz = swing(1.2);
      thread([x, g, z], [x + lx, g + tall, z + lz], 0.01, col); for (let h = tall * 0.3; h < tall; h += 0.17) { const a = rnd() * TAU, s = h / tall, r = some(0.15, 0.7) * (1.2 - s); spray(x + lx * s + cos(a) * r, g + h, z + lz * s + sin(a) * r, cos(a), sin(a), floor((d < 12 ? 9 : 6) * fine + rnd()), big, 0.2); } }
    tell('Growing the undergrowth…', 0.18);
    // the ground: dark soil, with fallen leaves on it
    for (const [from, to, gap] of [[0, 7, 0.062], [7, 16, 0.13], [16, 99, 0.26]]) { const s = gap / sqrt(fine), kx = round(2 * HALF / s), kz = round(LEN / s);
      for (let j = 0; j < kz; j++) for (let i = 0; i < kx; i++) { const x = -HALF + (i + rnd()) * 2 * HALF / kx, z = -(j + rnd()) * LEN / kz, d = off(x, z); if (d < from || d >= to) continue; const e = 0.1, y = ground(x, z), a = (y - ground(x + e, z)) / e, b = (y - ground(x, z + e)) / e, l = 1 / hypot(a, 1, b), dry = rnd() < 0.4, v = 0.5 + 0.9 * noise(x, 3, z, 60);
        const w = rnd() * TAU; if (dry) leaf(x, y + 0.012, z, cos(w), swing(0.2), sin(w), 0.11 * gap / 0.062 * 0.8, 0.018 * gap / 0.062, [0.24 * v, 0.17 * v, 0.075 * v], swing(0.5)), K[n - 1] = SOIL; else put(x, y, z, 1, 0, 0, a * l, l, b * l, s * 0.7, s * 0.7, 0.045 * v, 0.036 * v, 0.018 * v, SOIL); } }
    // dwarf bamboo everywhere: a short stem, and long leaves out from its top like the fingers of a hand
    const FLOORY = [[0.07, 0.24, 0.06], [0.09, 0.28, 0.06], [0.14, 0.32, 0.05], [0.06, 0.2, 0.075]], plant = (x, z, d) => {
      const y = ground(x, z), lush = 0.45 + 1.0 * noise(x, 1, z, 22), low = mix(0.62, 1, step(0.4, 2, d)), h = some(0.12, 0.5) * lush * low, k = d < 6.5 ? 7 : d < 15 ? 6 : 4, big = d < 6.5 ? 1 : d < 15 ? 1.4 : 2.2, w0 = rnd() * TAU, tx = swing(0.12), tz = swing(0.12);
      if (d < 4) thread([x, y, z], [x + tx, y + h, z + tz], 0.003, [0.12, 0.17, 0.05]);
      for (let i = 0; i < k; i++) { const w = w0 + i * 2.4 + swing(0.5), up = some(-0.15, 0.85), l = 1 / hypot(1, up), t = i < 4 ? 1 : some(0.45, 0.95); leaf(x + tx * t, y + h * t, z + tz * t, cos(w) * l, up * l, sin(w) * l, some(0.09, 0.18) * big * mix(0.75, 1.1, lush / 1.45), some(0.015, 0.027) * big, rnd() < 0.05 ? [0.4, 0.33, 0.09] : one(FLOORY), swing(0.7), d < 6.5 ? some(0.3, 1.1) : 0); }
    };
    for (const [from, to, many] of [[0, 6.5, 125], [6.5, 15, 50], [15, 99, 15]]) { const all = many * fine * 2 * HALF * LEN; for (let i = 0; i < all; i++) { const x = some(-HALF, HALF), z = some(-LEN, 0), d = off(x, z); if (d >= from && d < to && rnd() < 0.35 + 1.1 * noise(x, 5, z, 26)) plant(x, z, d); } }
    const near = n;

    // ---------------------------------------------------------------- the light
    if (typeof process !== 'undefined') console.log('culms', culms.length, 'splats', near, 'leaves', K.subarray(0, near).reduce((a, k) => a + (k === LEAF), 0));
    tell('Letting the light in…', 0.4);
    const V = 0.25, GX = 276, GY = 100, GZ = LEN / V, X0 = -GX * V / 2, Y0 = -0.75, NG = GX * GY * GZ, thick = new Float32Array(NG), green = new Float32Array(NG);
    const cell = (x, y, z) => { const a = floor((x - X0) / V), b = floor((y - Y0) / V); let c = floor(z / V) % GZ; if (c < 0) c += GZ; return a < 0 || b < 0 || a >= GX || b >= GY ? -1 : a + GX * (c + GZ * b); };
    for (let i = 0; i < near; i++) { const c = cell(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); if (c < 0) continue; const area = S[i * 2] * S[i * 2 + 1] * 7; if (K[i] === LEAF) { thick[c] += area * 0.5; green[c] += area; } else if (K[i] === CULM) thick[c] += area * 0.2; }
    const V3 = V * V * V; for (let i = 0; i < NG; i++) thick[i] = min(thick[i] / V3, 9);
    /* how much gets through to every cell from one direction: from the top layer down, each looks back along the ray to the layer over it */
    function through(dx, dy, dz, k) {
      const out = new Float32Array(NG).fill(1), sx = dx / dy, sz = dz / dy, m = max(1, Math.ceil(hypot(sx, sz))), ds = V * hypot(sx, 1, sz) / m * k, L = GX * GZ;
      const wrap = v => { v %= GZ; return v < 0 ? v + GZ : v; };
      for (let y = GY - 2; y >= 0; y--) for (let z = 0; z < GZ; z++) { const zz = z + sz, z0 = floor(zz), fz = zz - z0, za = wrap(z0) * GX, zb = wrap(z0 + 1) * GX; for (let x = 0; x < GX; x++) {
        const xx = clamp(x + sx, 0, GX - 1.001), xa = floor(xx), fx = xx - xa, o = (y + 1) * L; let t = (out[o + za + xa] * (1 - fx) + out[o + za + xa + 1] * fx) * (1 - fz) + (out[o + zb + xa] * (1 - fx) + out[o + zb + xa + 1] * fx) * fz, tau = 0;
        for (let i = 0; i < m; i++) { const s = (i + 0.5) / m, a = clamp(round(x + sx * s), 0, GX - 1), b = wrap(round(z + sz * s)); tau += thick[(s > 0.5 ? o : o - L) + b * GX + a]; }
        out[y * L + z * GX + x] = t * exp(-tau * ds); } }
      return out;
    }
    const sunIn = through(...SUN, 0.36); tell('Letting the light in…', 0.55);
    const skies = [[0, 1, 0, 0.42, 0.62, 1.0], [0.77, 0.64, 0, 0.4, 0.56, 0.85], [-0.77, 0.64, 0, 0.4, 0.56, 0.85], [0, 0.64, 0.77, 0.36, 0.56, 1.0], [0, 0.64, -0.77, 0.95, 0.9, 0.6]].map(s => ({d: s.slice(0, 3), c: s.slice(3), t: through(s[0], s[1], s[2], 0.34)})); tell('Letting the light in…', 0.68);
    // the green light that lit leaves give each other: gathered in cells of a metre and spread
    const Q = 4, HX = GX / Q, HY = GY / Q, HZ = GZ / Q; let glow = new Float32Array(HX * HY * HZ);
    for (let y = 0; y < GY; y++) for (let z = 0; z < GZ; z++) for (let x = 0; x < GX; x++) { const c = x + GX * (z + GZ * y); glow[(x >> 2) + HX * ((z >> 2) + HZ * (y >> 2))] += green[c] * sunIn[c]; }
    for (let t = 0; t < 7; t++) { const o = new Float32Array(glow.length); for (let y = 0; y < HY; y++) for (let z = 0; z < HZ; z++) for (let x = 0; x < HX; x++) { const at = (a, b, c) => a < 0 || a >= HX || b < 0 || b >= HY ? 0 : glow[a + HX * ((c + HZ) % HZ + HZ * b)]; o[x + HX * (z + HZ * y)] = 0.4 * at(x, y, z) + 0.1 * (at(x - 1, y, z) + at(x + 1, y, z) + at(x, y - 1, z) + at(x, y + 1, z) + at(x, y, z - 1) + at(x, y, z + 1)); } glow = o; }
    const glowAt = (x, y, z) => { const a = (x - X0) - 0.5, b = (y - Y0) - 0.5, c = z - 0.5, i = clamp(floor(a), 0, HX - 2), j = clamp(floor(b), 0, HY - 2), k = floor(c), u = clamp(a - i, 0, 1), v = clamp(b - j, 0, 1), w = c - k, k0 = ((k % HZ) + HZ) % HZ, k1 = (k0 + 1) % HZ, g = (q, r, s) => glow[q + HX * (s + HZ * r)];
      return mix(mix(mix(g(i, j, k0), g(i + 1, j, k0), u), mix(g(i, j + 1, k0), g(i + 1, j + 1, k0), u), v), mix(mix(g(i, j, k1), g(i + 1, j, k1), u), mix(g(i, j + 1, k1), g(i + 1, j + 1, k1), u), v), w); };
    // read between the cells
    const read = (F, x, y, z) => { const a = clamp((x - X0) / V - 0.5, 0, GX - 1.01), b = clamp((y - Y0) / V - 0.5, 0, GY - 1.01), c = z / V - 0.5, i = floor(a), j = floor(b), k = floor(c), u = a - i, v = b - j, w = c - k, k0 = (((k % GZ) + GZ) % GZ) * GX, k1 = (((k + 1) % GZ + GZ) % GZ) * GX, l0 = j * GX * GZ, l1 = l0 + GX * GZ;
      return ((F[l0 + k0 + i] * (1 - u) + F[l0 + k0 + i + 1] * u) * (1 - v) + (F[l1 + k0 + i] * (1 - u) + F[l1 + k0 + i + 1] * u) * v) * (1 - w) + ((F[l0 + k1 + i] * (1 - u) + F[l0 + k1 + i + 1] * u) * (1 - v) + (F[l1 + k1 + i] * (1 - u) + F[l1 + k1 + i + 1] * u) * v) * w; };
    /* the stems' own shadows, sharp near the stem and softer farther from it: a ray to the sun against every stem standing in front, found by strips of half a metre */
    const strips = new Map(); for (const c of culms) for (const dz of [0, -LEN]) { const e = {x: c.x, z: c.z + dz, r: c.r, sx: c.ax * 0.7 / c.tall, sz: c.az / c.tall, y: ground(c.x, c.z)}; for (let k = floor((c.x - 1.6) * 2); k <= floor((c.x + 1.6) * 2); k++) { if (!strips.has(k)) strips.set(k, []); strips.get(k).push(e); } }
    // the sun reaches the ground in patches, drawn out along its way
    const patch = (x, z) => { const v = 0.65 * noise(x * 1.5 + 20, 9, z, 7) + 0.35 * noise(x * 1.6, 13, z, 22); return 0.12 + 2.5 * step(0.44, 0.68, v); };
    const shaded = (x, y, z) => { let t = 1; const l = strips.get(floor(x * 2)); if (!l) return 1; for (const c of l) { const d0 = z - c.z; if (d0 < 0.12 || d0 > 14) continue; const h = y - c.y + d0 * 0.306, d = d0 - c.sz * h; if (d < 0.1) continue; const e = abs(c.x + c.sx * h - x - SUN[0] * d), soft = 0.012 + 0.011 * d; t *= 1 - min(1, 2.2 * c.r / (2.2 * c.r + soft)) * step(c.r + soft, max(0, c.r - soft), e); } return t; };

    // ---------------------------------------------------------------- the sky far off, and the forest going on under it
    tell('Placing the splats…', 0.76);
    const far = (el, az, size, c) => { const ce = cos(el), d = [sin(az) * ce, sin(el), -cos(az) * ce]; put(d[0] * 900, d[1] * 900 + 1.6, d[2] * 900, -cos(az), 0, -sin(az), -d[0], -d[1], -d[2], size, size, ...c.map(v => v ** 2), SKY); };      // (as it will look on the screen)
    const sunward = (el, az) => Math.acos(clamp(sin(el) * SUN[1] + cos(el) * cos(EL) * cos(az - AZ), -1, 1)) / RAD, lump = (a, b) => noise(a * 9 + 50, b * 9 + 50, 5, 40) * 0.6 + noise(a * 24 + 80, b * 24 + 50, 11, 40) * 0.4;
    for (let i = 0, k = 30000; i < k; i++) { const y = 1 - 0.98 * (i + 0.5) / k, el = Math.asin(y), az = i * 2.39996 % TAU, t = sunward(el, az), near2 = exp(-t / 11), wide = exp(-t / 40), hi = step(0, 1.1, el), v = 0.9 + 0.2 * lump(el * 2, az * 2); far(el, az, 9, [mix(0.72, 0.36, hi) * v + 0.25 * wide + 0.6 * near2, mix(0.84, 0.56, hi) * v + 0.2 * wide + 0.55 * near2, mix(0.86, 0.86, hi) * v - 0.05 * wide + 0.3 * near2]); }
    for (let el = -5; el < 15; el += 0.42) { const m = round(360 / 0.42); for (let i = 0; i < m; i++) { const a = (i + rnd()) / m * TAU, e = (el + rnd() * 0.42) * RAD, l = lump(a * 57 / 9, e * 57 / 9), edge = 8 + 7 * noise(a * 14, 3, 3, 40); if (el > edge && rnd() < 0.8) continue; const t = sunward(e, a), w = exp(-t / 28), stem = noise(a * 190, 1, 1, 40) > 0.66 && rnd() < 0.8, v = stem ? 0.42 : 0.55 + 0.9 * l * rnd() + 0.1; far(e, a, 4.4, [(0.27 + 0.55 * w) * v, (0.4 + 0.5 * w) * v, (0.1 + 0.12 * w) * v]); } }

    // ---------------------------------------------------------------- finished: lit, and laid out as SplatTide.makeStore does
    const h = Math.ceil(n / TW), t0 = new Float32Array(TW * h * 4), t1 = new Uint8Array(TW * h * 4), t2 = new Uint8Array(TW * h * 4), tag = new Uint8Array(n), to = new Uint32Array(n), r2 = dice(3); for (let i = 0; i < n; i++) to[i] = i; for (let i = n - 1; i > 0; i--) { const j = floor(r2() * (i + 1)), v = to[i]; to[i] = to[j]; to[j] = v; }      // (in an even shuffle, so that fewer of them are still the whole forest)
    const film = v => { v = max(0, v); return clamp(v * (2.51 * v + 0.03) / (v * (2.43 * v + 0.59) + 0.14), 0, 1); }, code = v => clamp(round((log(max(v, 1e-5)) + 10) * 16), 0, 255), EXPO = 1.22;
    for (let i = 0; i < n; i++) {
      const o = i * 3, d = i * 6, q = to[i] * 4, kind = K[i], x = P[o], y = P[o + 1], z = P[o + 2]; let r = (A[o] / 255) ** 2, g = (A[o + 1] / 255) ** 2, b = (A[o + 2] / 255) ** 2;
      let lx = D[d] / 127, ly = D[d + 1] / 127, lz = D[d + 2] / 127, nx = D[d + 3] / 127, ny = D[d + 4] / 127, nz = D[d + 5] / 127, l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const dt = lx * nx + ly * ny + lz * nz; lx -= dt * nx; ly -= dt * ny; lz -= dt * nz; l = hypot(lx, ly, lz) || 1; lx /= l; ly /= l; lz /= l;
      if (kind === SKY) { r = sqrt(r); g = sqrt(g); b = sqrt(b); }
      else {
        const sn = nx * SUN[0] + ny * SUN[1] + nz * SUN[2]; let sun = read(sunIn, x + SUN[0] * 0.3, y + SUN[1] * 0.3, z + SUN[2] * 0.3); if (y < 5) sun *= shaded(x, y, z); if (y < 3) sun *= mix(patch(x, z), 1, step(0.8, 3, y));
        const gl = glowAt(x, y, z); let R = 0, G = 0, B = 0;
        for (const s of skies) { const f = kind === LEAF ? 0.24 * (0.5 + 0.5 * abs(nx * s.d[0] + ny * s.d[1] + nz * s.d[2])) : 0.09 + 0.4 * max(0, nx * s.d[0] + ny * s.d[1] + nz * s.d[2]), t = f * read(s.t, x + nx * 0.1, y + 0.15, z + nz * 0.1); R += t * s.c[0]; G += t * s.c[1]; B += t * s.c[2]; }
        const fill = 0.42 * (1 - exp(-gl * 0.9)); R += fill * 0.55; G += fill * 0.8; B += fill * 0.16;
        if (kind === LEAF) {
          // the sun comes through a leaf, and turns yellow-green on the way; here and there one is fully in it
          const luck = r2(), s = sun * (0.12 + 3.2 * luck ** 4) * (0.25 + 0.75 * abs(sn)) * 5.4, low = 0.12 + 0.88 * step(0, 0.42, y - ground(x, z));
          const T = [r * 1.8 + 0.04, g * 1.75, b * 0.75]; r = (r * R * 0.55) * low + T[0] * s * low; g = (g * G * 0.62) * low + T[1] * s * low; b = (b * B * 1.05) * low + T[2] * s * 0.8;
        } else { const s = sun * max(0, sn) * (kind === SOIL ? 3 : 3.4), dark = kind === SOIL ? 0.45 : 0.3 + 0.7 * step(0, 4.5, y - ground(x, z)); r *= (R * 0.42) * dark + s; g *= (G * 0.62) * dark + s * 0.93; b *= (B * 0.62) * dark + s * 0.7; }
        r = film(r * EXPO) ** (1 / 2.2); g = film(g * EXPO) ** (1 / 2.2); b = film(b * EXPO) ** (1 / 2.2);
      }
      t2[q] = 255 * clamp(r, 0, 1); t2[q + 1] = 255 * clamp(g, 0, 1); t2[q + 2] = 255 * clamp(b, 0, 1); t2[q + 3] = kind === LEAF ? 255 : 247;                              // (255: the light comes through it, see uSunny in engine.js)
      const a = S[i * 2], w = S[i * 2 + 1]; t0[q] = x; t0[q + 1] = y; t0[q + 2] = z; t0[q + 3] = code(a) + 256 * code(w); t1[q] = code(kind === SKY ? 1 : min(0.002, w * 0.2));
      // turned so that its three sides lie along the leaf, across it, and the way it faces
      const mx = ny * lz - nz * ly, my = nz * lx - nx * lz, mz = nx * ly - ny * lx, tr = lx + my + nz; let qw, qx, qy, qz;
      if (tr > 0) { const s = sqrt(tr + 1) * 2; qw = s / 4; qx = (mz - ny) / s; qy = (nx - lz) / s; qz = (ly - mx) / s; } else if (lx > my && lx > nz) { const s = sqrt(1 + lx - my - nz) * 2; qw = (mz - ny) / s; qx = s / 4; qy = (mx + ly) / s; qz = (nx + lz) / s; } else if (my > nz) { const s = sqrt(1 + my - lx - nz) * 2; qw = (nx - lz) / s; qx = (mx + ly) / s; qy = s / 4; qz = (ny + mz) / s; } else { const s = sqrt(1 + nz - lx - my) * 2; qw = (ly - mx) / s; qx = (nx + lz) / s; qy = (ny + mz) / s; qz = s / 4; }
      if (qw < 0) { qx = -qx; qy = -qy; qz = -qz; } t1[q + 1] = round(qx * 127.5 + 127.5); t1[q + 2] = round(qy * 127.5 + 127.5); t1[q + 3] = round(qz * 127.5 + 127.5); tag[to[i]] = kind === SOIL && abs(y) < 0.12 ? 1 : 0;
    }
    /* the air: how much sun and sky reach it, in cells of half a metre, for the haze (airProg in engine.js); denser and patchier near the ground */
    tell('Placing the splats…', 0.96);
    const nx = GX / 2, ny = GY / 2, nz = GZ / 2, data = new Float32Array(nx * ny * nz * 4);
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const X = X0 + (x + 0.5) * 0.5, Y = Y0 + (y + 0.5) * 0.5, Z = -LEN + (z + 0.5) * 0.5, o = (x + nx * (y + ny * z)) * 4, s = read(sunIn, X, Y, Z) * (Y < 5 ? shaded(X, Y, Z) : 1), a = read(skies[0].t, X, Y, Z), g = 0.5 * (1 - exp(-glowAt(X, Y, Z)));
      data[o] = 3.4 * s + 0.02 * a + 0.1 * g; data[o + 1] = 3.3 * s + 0.04 * a + 0.2 * g; data[o + 2] = 0.9 * s + 0.07 * a; data[o + 3] = 0.6 + 0.9 * exp(-max(0, Y) / 1.6); }
    const path = []; for (let z = 0; z >= -LEN; z -= 0.5) path.push([way(z), z]);
    return {n, h, t0, t1, t2, floor: tag, air: {nx, ny, nz, x: X0, y: Y0, z: -LEN, sx: 0.5, sy: 0.5, sz: 0.5, along: [0, 0, -LEN], reach: 70, data}, sun: SUN,
      cam: [way(-1), 1.55, -1], yaw: 0, floorY: 0, skyAt: 400, dry: true, sight: 55, thin: 11, always: true, loop: {a: {x: 0, y: 0, z: 0, yaw: 0}, b: {x: 0, y: 0, z: -LEN, yaw: 0}, path}};
  }

  function makeBamboo(progress = () => {}) {
    const small = matchMedia('(pointer:coarse)').matches, code = `const make = ${bambooWorker}; onmessage = e => { try { const s = make(e.data.fine, e.data.TW, (t, k) => postMessage({t, k})); postMessage({s}, [s.t0.buffer, s.t1.buffer, s.t2.buffer, s.floor.buffer, s.air.data.buffer]); } catch (x) { postMessage({bad: String(x && x.message || x)}); } };`;
    const url = URL.createObjectURL(new Blob([code], {type: 'text/javascript'})), w = new Worker(url), no = m => new Error('The forest couldn\'t be grown: ' + (m || 'no memory'));
    return new Promise((yes, fail) => { w.onmessage = e => { const m = e.data; if (m.t) progress(m.t, m.k); else if (m.s) yes(m.s); else fail(no(m.bad)); }; w.onerror = e => fail(no(e.message)); w.postMessage({fine: small ? 0.5 : 1, TW: SplatTide.makeStore(1).t0.length / 4}); }).finally(() => { w.terminate(); URL.revokeObjectURL(url); });
  }
  Object.assign(globalThis.SplatTide = globalThis.SplatTide || {}, {makeBamboo, bambooWorker});
})();
