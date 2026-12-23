/* Splat Tide: the jungle path. A closed loop between tall trees, ferns, monsteras, boulders and hanging vines, grown from numbers (always the
   same one), so nothing has to be downloaded. The path's own line and height are those of the scene the page was first made with. */
'use strict';
(() => {
  const {makeStore, byte} = SplatTide, {sin, cos, sqrt, hypot, atan2, exp, max, min, floor, PI} = Math, TAU = PI * 2;
  const jrad = t => 14 + 1.6 * sin(3 * t + 0.5) + 0.8 * sin(5 * t + 1.7);
  const jxz = t => [jrad(t) * cos(t), jrad(t) * sin(t)];
  const wavy = (x, z) => 0.25 * (0.45 * sin(x * 0.21 + 1.3) * cos(z * 0.17 + 0.4) + 0.22 * sin(x * 0.53 + z * 0.41) + 0.1 * sin(x * 1.13 - z * 0.87 + 2.0));
  const jgy = t => {                                             // ground height on the centre line
    const [x, z] = jxz(t), c = ((t - 1.1 + PI) % TAU + TAU) % TAU - PI;
    return wavy(x, z) - 0.10 - 0.2 * exp(-((c * jrad(t) / 0.55) ** 2));
  };
  const off = (x, z) => Math.abs(hypot(x, z) - jrad(atan2(z, x)));                    // how far from the middle of the path
  const smooth = (a, b, v) => { const k = max(0, min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
  const ground = (x, z) => { const d = off(x, z); return wavy(x, z) - 0.1 * exp(-d * d) + 0.55 * smooth(1, 6, d) + 0.05 * sin(x * 2.3 + z * 1.7) * smooth(0.6, 2, d); };

  const JUNGLE = {
    unit: 0.5, ground: 0, pt: 1.7, loop: TAU / 0.03,
    home: {x: jxz(0.3)[0], y: jgy(0.3) + 1.55, z: jxz(0.3)[1], yaw: 0, pitch: 0.02},
    // the path is a closed loop, so the walk never has to turn back
    walk(t) {
      const th = 0.3 + t * 0.03, [x, z] = jxz(th), [x2, z2] = jxz(th + 0.05), g = (jgy(th - 0.03) + jgy(th) + jgy(th + 0.03)) / 3;
      return {x, y: g + 1.55 + 0.02 * sin(t * 1.9), z, yaw: atan2(x2 - x, -(z2 - z)), pitch: 0.0, ground: g};
    },
    // distance from the path, so detail is spent where the camera goes
    dist(x, y, z) { return hypot(hypot(x, z) - jrad(atan2(z, x)), (y - 1.5) * 1.5); },
  };

  function growJungle() {
    const CAP = 900000, st = makeStore(CAP), {t0, t1, t2} = st; let n = 0, seed = 0x1f123bb5;
    const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
    const R = (a, b) => a + (b - a) * rnd(), ln = v => byte((Math.log(v) + 10) * 16);
    const SUN = [0.42, 0.86, 0.29];
    // sunlight falls through the canopy in patches
    const dapple = (x, y, z) => { const a = x - y * 0.49, b = z - y * 0.34;
      return smooth(0.1, 0.75, 0.5 + 0.5 * sin(a * 1.1 + 1.6 * sin(b * 0.7)) * sin(b * 1.3 + 1.2 * sin(a * 0.9 + 2)) + 0.18 * sin(a * 4.1 + b * 2.7)) * (0.55 + 0.45 * sin(a * 0.23 + 1) * sin(b * 0.19)); };
    // one splat: its place, half sizes along its long side, its width and its thickness, the long direction u, the way it faces v
    function put(x, y, z, sl, sw, st3, ux, uy, uz, vx, vy, vz, r, g, b, a = 0.95, lit = 1) {
      if (n >= CAP) return;
      let l = hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
      let d = ux * vx + uy * vy + uz * vz; vx -= ux * d; vy -= uy * d; vz -= uz * d; l = hypot(vx, vy, vz);
      if (l < 1e-4) { vx = uy; vy = uz; vz = ux; d = ux * vx + uy * vy + uz * vz; vx -= ux * d; vy -= uy * d; vz -= uz * d; l = hypot(vx, vy, vz) || 1; }
      vx /= l; vy /= l; vz /= l;
      const wx = vy * uz - vz * uy, wy = vz * ux - vx * uz, wz = vx * uy - vy * ux;          // columns: u, w, v
      const tr = ux + wy + vz; let qw, qx, qy, qz, s;
      if (tr > 0) { s = sqrt(tr + 1) * 2; qw = s / 4; qx = (wz - vy) / s; qy = (vx - uz) / s; qz = (uy - wx) / s; }
      else if (ux > wy && ux > vz) { s = sqrt(1 + ux - wy - vz) * 2; qw = (wz - vy) / s; qx = s / 4; qy = (wx + uy) / s; qz = (vx + uz) / s; }
      else if (wy > vz) { s = sqrt(1 + wy - ux - vz) * 2; qw = (vx - uz) / s; qx = (wx + uy) / s; qy = s / 4; qz = (vy + wz) / s; }
      else { s = sqrt(1 + vz - ux - wy) * 2; qw = (uy - wx) / s; qx = (vx + uz) / s; qy = (vy + wz) / s; qz = s / 4; }
      const m = qw < 0 ? -127.5 : 127.5, i = n++ * 4;
      t0[i] = x; t0[i + 1] = y; t0[i + 2] = z; t0[i + 3] = ln(sl) + ln(sw) * 256;
      t1[i] = ln(st3); t1[i + 1] = byte(qx * m + 127.5); t1[i + 2] = byte(qy * m + 127.5); t1[i + 3] = byte(qz * m + 127.5);
      let k = 1;
      if (lit) k = 0.3 + 0.12 * min(1, max(0, y) / 8) + 1.15 * dapple(x, y, z) * (0.35 + 0.65 * Math.abs(vx * SUN[0] + vy * SUN[1] + vz * SUN[2]));
      k *= (0.86 + 0.28 * rnd()) * 1.45;
      t2[i] = byte(r * k * 1.06 * 255); t2[i + 1] = byte(g * k * 255); t2[i + 2] = byte(b * (k * 0.9 + 0.06) * 255); t2[i + 3] = byte(a * 255);
    }
    const spot = (lo, hi) => { for (;;) { const a = rnd() * TAU, r = jrad(a) + (rnd() < 0.42 ? -1 : 1) * R(lo, hi); if (r > 0.5) return [r * cos(a), r * sin(a)]; } };
    const near = (lo, hi) => { const a = rnd() * TAU, r = jrad(a) + (rnd() < 0.5 ? -1 : 1) * (lo + (hi - lo) * rnd() ** 1.7); return [r * cos(a), r * sin(a)]; };

    // ground: trodden earth on the path, leaf litter and moss beside it
    for (let i = 0; i < 95000; i++) {
      const [x, z] = i < 60000 ? near(0, 6) : spot(4, 24), d = off(x, z), y = ground(x, z), e = 0.3;
      const nx = (ground(x - e, z) - ground(x + e, z)) / (2 * e), nz = (ground(x, z - e) - ground(x, z + e)) / (2 * e), s = (0.05 + 0.035 * d) * R(0.6, 1.3), a = rnd() * TAU, p = smooth(1.15, 0.5, d + 0.25 * sin(x * 3 + z * 2));
      const q = rnd(), c = q < 0.5 ? [0.2, 0.27, 0.09] : q < 0.8 ? [0.36, 0.24, 0.12] : [0.5, 0.36, 0.15];
      put(x, y, z, s * 1.4, s, 0.01, cos(a), 0, sin(a), nx + R(-0.2, 0.2), 1, nz + R(-0.2, 0.2), c[0] + (0.47 - c[0]) * p, c[1] + (0.35 - c[1]) * p, c[2] + (0.23 - c[2]) * p);
    }
    for (let i = 0; i < 16000; i++) {     // fallen leaves, lying loose
      const [x, z] = near(0.2, 4), a = rnd() * TAU, q = rnd();
      put(x, ground(x, z) + 0.015, z, R(0.03, 0.08), R(0.015, 0.035), 0.003, cos(a), R(-0.2, 0.3), sin(a), R(-0.4, 0.4), 1, R(-0.4, 0.4), 0.45 + 0.35 * q, 0.3 + 0.18 * q, 0.1);
    }

    // boulders, mossy on top
    for (let b = 0; b < 46; b++) {
      const [x, z] = near(1.25, 7), s = R(0.18, 0.75) * (off(x, z) > 2 ? 1.4 : 0.8), y = ground(x, z), p1 = rnd() * 9, p2 = rnd() * 9, m = floor(260 + 900 * s);
      for (let i = 0; i < m; i++) {
        const u = R(-0.35, 1), a = rnd() * TAU, c = sqrt(1 - u * u), nx = c * cos(a), nz = c * sin(a), r = s * (1 + 0.16 * sin(nx * 3 + p1) + 0.12 * sin(nz * 4 + u * 3 + p2) + 0.05 * sin(nx * 9 + nz * 8)), mo = smooth(0.35, 0.85, u + 0.3 * sin(nx * 5 + p2) + R(-0.15, 0.15));
        put(x + nx * r * 1.2, y + u * r * 0.8, z + nz * r, 0.055 * s + 0.02, 0.045 * s + 0.018, 0.012, -sin(a), 0, cos(a), nx, u * 1.3, nz, 0.36 - 0.17 * mo, 0.37 - 0.02 * mo, 0.34 - 0.22 * mo);
      }
    }

    // trees: a trunk that bends a little, roots like fins, a crown of leaf clusters
    const LEAF = [[0.16, 0.36, 0.1], [0.22, 0.44, 0.12], [0.32, 0.5, 0.14], [0.12, 0.3, 0.13]], tops = [];
    for (let k = 0; k < 125; k++) {
      let x, z; for (let q = 0; q < 30; q++) { [x, z] = k < 60 ? near(1.7, 8) : spot(6, 23); if (!tops.some(t => hypot(t[0] - x, t[1] - z) < 1.5)) break; }
      const d = off(x, z), rad = R(0.1, 0.24) + (rnd() < 0.3 ? R(0.12, 0.4) : 0), H = R(8, 15), y = ground(x, z), lx = R(-0.08, 0.08), lz = R(-0.08, 0.08), fins = 4 + floor(rnd() * 4), fa = rnd() * TAU, grey = rnd(), fine = d < 6 ? 1 : 1.7;
      tops.push([x, z, H, rad]);
      const at = h => [x + lx * h + 0.2 * sin(h * 0.45 + fa), z + lz * h + 0.2 * cos(h * 0.4 + fa) - 0.2 * cos(fa)], m = min(4200, floor(TAU * rad * H / (0.012 * fine * fine) + 900));
      for (let i = 0; i < m; i++) {
        const h = H * rnd() ** 1.35, a = rnd() * TAU, fin = exp(-h / (1.1 + rad * 2)) * max(0, cos((a - fa) * fins)) ** 3, r = rad * (1 - 0.45 * h / H) * (1 + 0.06 * sin(a * 7 + h * 2)) + fin * rad * 3.2, [cx, cz] = at(h), moss = smooth(0.2, 0.9, 0.5 + 0.5 * sin(a * 2 + h * 0.8 + fa)) * exp(-h / 5);
        put(cx + r * cos(a), y - 0.08 + h, cz + r * sin(a), R(0.06, 0.15) * fine, R(0.018, 0.034) * fine, 0.01, lx, 1, lz, cos(a), fin * 0.6, sin(a), 0.3 + 0.1 * grey - 0.14 * moss, 0.24 + 0.1 * grey + 0.05 * moss, 0.17 + 0.1 * grey - 0.08 * moss);
      }
      const cl = 7 + floor(rnd() * 7), col = LEAF[floor(rnd() * 4)];
      for (let c = 0; c < cl; c++) {
        const h = H * R(0.62, 1.04), a = rnd() * TAU, reach = R(0.5, 3.2), [cx, cz] = at(h), bx = cx + reach * cos(a), bz = cz + reach * sin(a), by = y + h + reach * 0.35, s = R(0.6, 1.4);
        for (let i = 0; i < 12; i++) { const t = i / 12; put(cx + (bx - cx) * t, y + h + reach * 0.35 * t, cz + (bz - cz) * t, reach / 16, 0.035 * (1.3 - t), 0.03, bx - cx, reach * 0.35, bz - cz, 0, 1, 0, 0.26, 0.2, 0.14); }
        for (let i = 0; i < 130; i++) {
          const gx = R(-1, 1), gy = R(-1, 1), gz = R(-1, 1); if (gx * gx + gy * gy + gz * gz > 1) continue;
          const l = R(0.09, 0.24), v = R(0.75, 1.3); put(bx + gx * s, by + gy * s * 0.55, bz + gz * s, l, l * 0.42, 0.006, gx + R(-0.5, 0.5), -0.35 + R(-0.4, 0.3), gz + R(-0.5, 0.5), R(-0.5, 0.5), 1, R(-0.5, 0.5), col[0] * v, col[1] * v, col[2] * v);
        }
      }
    }

    // vines hung from tree to tree, with small leaves
    for (let k = 0; k < 80; k++) {
      const A = tops[floor(rnd() * 60)], B = tops.reduce((b, t) => { const d = hypot(t[0] - A[0], t[1] - A[1]) + rnd() * 5; return t !== A && d < b[0] ? [d, t] : b; }, [99, A])[1], ya = R(3.2, 7), yb = R(3.2, 7), sag = R(0.8, 2.6), m = 130;
      const pt = t => [A[0] + (B[0] - A[0]) * t, ya + (yb - ya) * t - sag * 4 * t * (1 - t), A[1] + (B[1] - A[1]) * t];
      for (let i = 0; i < m; i++) {
        const p = pt(i / m), q = pt((i + 1) / m);
        put(p[0], p[1], p[2], hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * 0.7, 0.016, 0.016, q[0] - p[0], q[1] - p[1], q[2] - p[2], 0, 0, 1, 0.24, 0.24, 0.11);
        if (rnd() < 0.7) put(p[0] + R(-0.07, 0.07), p[1] - R(0, 0.14), p[2] + R(-0.07, 0.07), R(0.04, 0.09), 0.03, 0.004, R(-0.5, 0.5), -1, R(-0.5, 0.5), R(-1, 1), 0.4, R(-1, 1), 0.2, 0.42, 0.12);
      }
      if (k % 2) { const p = pt(R(0.3, 0.7)), L = R(0.8, 2.6); for (let i = 0; i < 50; i++) put(p[0] + 0.05 * sin(i * 0.2 + k), p[1] - L * i / 50, p[2] + 0.05 * cos(i * 0.17), L / 60, 0.01, 0.01, 0, 1, 0, 1, 0, 0, 0.3, 0.27, 0.14); }
    }

    // ferns: arching fronds, each a row of leaflets
    for (let k = 0; k < 330; k++) {
      const [x, z] = near(0.95, 7.5), y = ground(x, z), size = R(0.45, 1.15), fr = 7 + floor(rnd() * 6), a0 = rnd() * TAU, g = R(0.8, 1.25), warm = rnd() * 0.12;
      for (let f = 0; f < fr; f++) {
        const a = a0 + f / fr * TAU + R(-0.25, 0.25), L = size * R(0.75, 1.1), dx = cos(a), dz = sin(a), lift = R(0.65, 1.05), m = 17;
        for (let i = 2; i < m; i++) {
          const t = i / m, h = y + L * lift * (1.5 * t - 1.35 * t * t), w = L * 0.24 * sin(PI * min(1, t * 0.88 + 0.1)), px = x + dx * L * t, pz = z + dz * L * t, sl = lift * (1.5 - 2.7 * t);
          put(px, h, pz, L / m * 0.7, 0.007, 0.005, dx, sl, dz, 0, 1, 0, 0.3 * g, 0.36 * g, 0.12);
          for (const sd of [-1, 1]) put(px - dz * sd * w * 0.5 + dx * w * 0.2, h - w * 0.12, pz + dx * sd * w * 0.5 + dz * w * 0.2, w * 0.36, L / m * 0.24, 0.003, -dz * sd + dx * 0.45, -0.25, dx * sd + dz * 0.45, -dx * sl * 0.6, 1, -dz * sl * 0.6, (0.17 + warm) * g, 0.46 * g, 0.12 * g);
        }
      }
    }

    // monsteras: big leaves with deep slits, on long stems
    for (let k = 0; k < 120; k++) {
      const [x, z] = near(1.15, 6), y = ground(x, z), lv = 5 + floor(rnd() * 6), big = R(0.7, 1.3), tone = R(0.8, 1.2);
      for (let f = 0; f < lv; f++) {
        const a = f / lv * TAU + R(-0.4, 0.4), H = R(0.35, 1.25) * big, out = R(0.15, 0.6) * big, S = R(0.2, 0.36) * big, cx = x + out * cos(a), cz = z + out * sin(a), cy = y + H;
        for (let i = 0; i < 12; i++) { const t = i / 12; put(x + out * cos(a) * t * t, y + H * t, z + out * sin(a) * t * t, H / 14, 0.011, 0.011, out * cos(a) * 2 * t, H, out * sin(a) * 2 * t, 1, 0, 0, 0.24, 0.38, 0.14); }
        const u = [cos(a), -R(0.3, 0.9), sin(a)], ul = hypot(...u); u.forEach((v, i) => { u[i] = v / ul; });     // tip direction; w: across; v: facing
        const w = [-sin(a), 0, cos(a)], v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]], up = v[1] < 0 ? -1 : 1;
        for (const sd of [-1, 1]) for (let r = 0; r < 7; r++) {          // each half leaf is seven fingers, with gaps between them
          const t = r / 6, base = -0.35 + 1.15 * t, reach = 0.98 * sqrt(max(0.05, 1 - (t * 1.02 - 0.32) ** 2 * 1.9)), lean = 0.12 + 0.5 * t;
          for (let i = 0; i < 6; i++) {
            const q = (i + 0.5) / 6 * reach, pu = (base + lean * q) * S, pw = sd * q * S * 0.9, fold = up * 0.16 * q * q * S;
            put(cx + u[0] * pu + w[0] * pw - v[0] * fold, cy + u[1] * pu + w[1] * pw - v[1] * fold, cz + u[2] * pu + w[2] * pw - v[2] * fold, S * reach * 0.12, S * (i < 3 ? 0.095 : 0.066), 0.004, w[0] * sd + u[0] * lean, w[1] * sd + u[1] * lean, w[2] * sd + u[2] * lean, v[0], v[1], v[2], 0.1 * tone + 0.03 * i / 6, (0.34 + 0.05 * i / 6) * tone, 0.13 * tone);
          }
        }
      }
    }

    // undergrowth: loose leaves in clumps, thicker away from the path
    for (let k = 0; k < 900; k++) {
      const [x, z] = k < 560 ? near(1.3, 9) : spot(6, 22), y = ground(x, z), s = R(0.25, 0.8), c = LEAF[floor(rnd() * 4)], g = R(0.7, 1.3), m = 75;
      for (let i = 0; i < m; i++) { const a = rnd() * TAU, r = s * sqrt(rnd()), l = R(0.05, 0.16); put(x + r * cos(a), y + s * R(0.05, 1.3) * (1 - 0.5 * r / s), z + r * sin(a), l, l * 0.36, 0.004, cos(a), R(-0.3, 0.8), sin(a), R(-0.6, 0.6), 1, R(-0.6, 0.6), c[0] * g, c[1] * g, c[2] * g); }
    }

    // the forest further in: a loose wall of leaves behind the trees
    for (let i = 0; i < 26000; i++) {
      const a = rnd() * TAU, r = i % 3 ? R(23, 34) : R(0, 4.5), x = r * cos(a), z = r * sin(a), h = (i % 3 ? 13 : 5) * rnd() ** 1.3, l = i % 3 ? R(0.2, 0.55) : R(0.1, 0.3), c = LEAF[floor(rnd() * 4)], g = 0.5 + 0.35 * h / 13;
      put(x, ground(x, z) + h, z, l, l * 0.5, 0.01, R(-1, 1), R(-1, 0.4), R(-1, 1), x + R(-9, 9), 6, z + R(-9, 9), c[0] * g, c[1] * g, c[2] * g * 1.3);
    }

    // the sky, far off: hazy green low down, pale light above
    for (let i = 0; i < 16000; i++) {
      const el = Math.asin(R(0.0, 1)), a = rnd() * TAU, D = 260, k = smooth(0.05, 0.9, el);
      put(D * cos(el) * cos(a), D * sin(el), D * cos(el) * sin(a), 9, 9, 1, -sin(a), 0, cos(a), cos(el) * cos(a), sin(el), cos(el) * sin(a), 0.2 + 0.36 * k, 0.29 + 0.35 * k, 0.24 + 0.4 * k, 0.9, 0);
    }

    // shuffled, so any share of it is an even sample of the whole (the density control draws fewer)
    const swap = (A, i, j) => { for (let k = 0; k < 4; k++) { const t = A[i * 4 + k]; A[i * 4 + k] = A[j * 4 + k]; A[j * 4 + k] = t; } };
    for (let i = n - 1; i > 0; i--) { const j = floor(rnd() * (i + 1)); swap(t0, i, j); swap(t1, i, j); swap(t2, i, j); }
    const h = Math.ceil(n / 2048), len = 2048 * h * 4;
    return {n, h, t0: t0.slice(0, len), t1: t1.slice(0, len), t2: t2.slice(0, len)};
  }
  Object.assign(SplatTide, {growJungle, JUNGLE});
})();
