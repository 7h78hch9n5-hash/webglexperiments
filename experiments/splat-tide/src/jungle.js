/* Splat Tide: the jungle path. The owner's own scene (Jungle Path.ply), turned back into the place it was grown in, where the path is a closed
   loop with a known line and height, so the walk can follow it. */
'use strict';
(() => {
  const {makeStore} = SplatTide, {sin, cos, hypot, atan2, exp, min, PI} = Math, TAU = PI * 2;
  const jrad = t => 14 + 1.6 * sin(3 * t + 0.5) + 0.8 * sin(5 * t + 1.7);
  const jxz = t => [jrad(t) * cos(t), jrad(t) * sin(t)];
  const wavy = (x, z) => 0.25 * (0.45 * sin(x * 0.21 + 1.3) * cos(z * 0.17 + 0.4) + 0.22 * sin(x * 0.53 + z * 0.41) + 0.1 * sin(x * 1.13 - z * 0.87 + 2.0));
  const jgy = t => {                                             // ground height on the centre line
    const [x, z] = jxz(t), c = ((t - 1.1 + PI) % TAU + TAU) % TAU - PI;
    return wavy(x, z) - 0.10 - 0.2 * exp(-((c * jrad(t) / 0.55) ** 2));
  };

  const JUNGLE = {
    unit: 0.5, ground: 0, water: -0.08, loop: TAU / 0.03,
    home: {x: jxz(0.3)[0], y: jgy(0.3) + 1.55, z: jxz(0.3)[1], yaw: 0, pitch: 0.02},
    // the path is a closed loop, so the walk never has to turn back
    walk(t) {
      const th = 0.3 + t * 0.03, [x, z] = jxz(th), [x2, z2] = jxz(th + 0.05), g = (jgy(th - 0.03) + jgy(th) + jgy(th + 0.03)) / 3;
      return {x, y: g + 1.55 + 0.02 * sin(t * 1.9), z, yaw: atan2(x2 - x, -(z2 - z)), pitch: 0.0, ground: g};
    },
    // distance from the path, so detail is spent where the camera goes
    dist(x, y, z) { return hypot(hypot(x, z) - jrad(atan2(z, x)), (y - 1.5) * 1.5); },
  };

  /* jungle.bin: the whole scene (2,350,000 splats), one column per field, neighbours beside each other so it packs small: header (mark, count, low
     corner, size), then x, y, z as 16-bit places in the box (each the step from the one before, low bytes then high bytes), then scales, turns, colours. */
  async function loadJungle(progress) {
    const r = await fetch(SplatTide.jungleUrl || 'jungle.bin'); if (!r.ok || !r.body) throw new Error("The jungle couldn't be loaded. Reload the page to try again.");
    const total = +r.headers.get('content-length') || 21553321, rd = r.body.getReader(), parts = [];
    for (let got = 0; ;) { const {done, value} = await rd.read(); if (done) break; parts.push(value); got += value.length; if (progress) progress(min(1, got / total)); }
    let buf = await new Blob(parts).arrayBuffer(); const top = new Uint8Array(buf, 0, 2);
    if (top[0] === 0x1f && top[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const hd = new DataView(buf); if (buf.byteLength < 32 || hd.getUint32(0, true) !== 0x33444954) throw new Error("The jungle's file isn't one this page knows.");
    const n = hd.getUint32(4, true), F = [8, 12, 16, 20, 24, 28].map(o => hd.getFloat32(o, true)), b = new Uint8Array(buf, 32), at = k => k * n;
    // shuffled (always the same way), so that showing only a share of them thins the picture evenly; a phone takes half
    const to = new Uint32Array(n), keep = matchMedia('(pointer:coarse)').matches ? n >> 1 : n; let seed = 0x1f123bb5;
    for (let i = 0; i < n; i++) to[i] = i;
    for (let i = n - 1; i > 0; i--) { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; const j = (seed >>> 0) % (i + 1), v = to[i]; to[i] = to[j]; to[j] = v; }
    const st = makeStore(keep), {t0, t1, t2} = st, p = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const o = to[i] * 4, on = to[i] < keep;
      for (let a = 0; a < 3; a++) { const z = b[at(a * 2) + i] | b[at(a * 2 + 1) + i] << 8; p[a] = (p[a] + ((z >>> 1) ^ -(z & 1))) & 65535; if (on) t0[o + a] = F[a] + p[a] / 65535 * F[3 + a]; }
      if (!on) continue;
      t0[o + 3] = b[at(6) + i] + b[at(7) + i] * 256; t1[o] = b[at(8) + i];
      for (let a = 0; a < 3; a++) t1[o + 1 + a] = b[at(9 + a) + i];
      for (let a = 0; a < 4; a++) t2[o + a] = b[at(12 + a) + i];
    }
    return st;
  }
  Object.assign(SplatTide, {loadJungle, JUNGLE});
})();
