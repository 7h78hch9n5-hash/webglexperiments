/* Emitters · lines.js: the traced lines.
   One of nine plain scripts loaded in order by index.html (base, shaders, engine, sim, light, field, lines, network, app); they share one
   global scope, exactly as when they were one script. `npm run save` puts them back into one file for a saved version. */
'use strict';
/* ===================================================================== TRACED LINES
   The second way of making the lines that On lines particles ride (the first bends straight lanes on the GPU).
   This is the Slipstream tracer, as it was: every line is traced on the CPU through a real flow field,

       velocity = a uniform stream + exact potential flow round each spherical void
                  + sources, sinks and vortices + turbulence that can bend the stream but never fold it back,

   stepped with RK4 on a flat SHEET. The sheet is then laid over whatever shape the field has, by the same even map
   the pinned particles use: sheet x runs along the lanes, y across them, z is height off the surface.

   The GPU gets a table: for every line, S samples of four things (see captureLine) from which it can work out
   where that sample is at any moment, so lines glide to a new shape instead of jumping, and a few lines can be
   retraced each frame while the field drifts.

   Table layout (vec4 each), L lines of S samples:   A | B | M | T | meta (L) | order (L)
     A  position (and flow speed) at the hand-over      B  the target the line is heading for
     M  velocity at the hand-over                        T  where the target started from
     meta  hand-over time, 1 / slide time, lane coordinate, spring stiffness
     order line indices sorted across the stream, so threads can find neighbours

   Metal: this file ports as plain Swift; the table is one MTLBuffer the sim kernel reads.
   ============================================================================================ */
const TRACE_LMAX = 1600, TRACE_SMAX = 256, TRACE_W = 7.4;
/* the shared table on the GPU: the traced lines, then one record per network node (force offset, hub ring), then the lightning bolts */
const TABLE_NODE = 4 * TRACE_LMAX * TRACE_SMAX + 2 * TRACE_LMAX, TABLE_BOLT = TABLE_NODE + 262144, TABLE_LAYOUT = TABLE_BOLT + 192, TABLE_END = TABLE_LAYOUT + 262144;          // the sheet is TRACE_W units across: one whole turn of the shape's map
const Tracer = (() => {
  const mulberry32 = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  function makeNoise(rng) {
    const p = new Uint8Array(256); for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = (rng() * (i + 1)) | 0; const t = p[i]; p[i] = p[j]; p[j] = t; }
    const perm = new Uint8Array(512), pm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; pm[i] = (perm[i] % 12) * 3; }
    const g = new Float32Array([1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1]);
    const F3 = 1 / 3, G3 = 1 / 6;
    return function (x, y, z) {
      const s = (x + y + z) * F3;
      const i = Math.floor(x + s), j = Math.floor(y + s), k = Math.floor(z + s);
      const t = (i + j + k) * G3;
      const x0 = x - i + t, y0 = y - j + t, z0 = z - k + t;
      let i1, j1, k1, i2, j2, k2;
      if (x0 >= y0) {
        if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
        else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
        else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
      } else {
        if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
        else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
        else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
      }
      const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
      const x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3;
      const x3 = x0 - 1 + 3 * G3, y3 = y0 - 1 + 3 * G3, z3 = z0 - 1 + 3 * G3;
      const ii = i & 255, jj = j & 255, kk = k & 255;
      let n = 0, tt, gi;
      tt = .6 - x0 * x0 - y0 * y0 - z0 * z0;
      if (tt > 0) { gi = pm[ii + perm[jj + perm[kk]]]; tt *= tt; n += tt * tt * (g[gi] * x0 + g[gi + 1] * y0 + g[gi + 2] * z0); }
      tt = .6 - x1 * x1 - y1 * y1 - z1 * z1;
      if (tt > 0) { gi = pm[ii + i1 + perm[jj + j1 + perm[kk + k1]]]; tt *= tt; n += tt * tt * (g[gi] * x1 + g[gi + 1] * y1 + g[gi + 2] * z1); }
      tt = .6 - x2 * x2 - y2 * y2 - z2 * z2;
      if (tt > 0) { gi = pm[ii + i2 + perm[jj + j2 + perm[kk + k2]]]; tt *= tt; n += tt * tt * (g[gi] * x2 + g[gi + 1] * y2 + g[gi + 2] * z2); }
      tt = .6 - x3 * x3 - y3 * y3 - z3 * z3;
      if (tt > 0) { gi = pm[ii + 1 + perm[jj + 1 + perm[kk + 1]]]; tt *= tt; n += tt * tt * (g[gi] * x3 + g[gi + 1] * y3 + g[gi + 2] * z3); }
      return 32 * n;
    };
  }
  let noise = null;
  function fbm(x, y, z, oct) {
    let v = noise(x, y, z);
    if (oct > 1) v += .5 * noise(x * 2.03 + 11.1, y * 2.03 - 7.3, z * 1.4 + 3.1);
    if (oct > 2) v += .25 * noise(x * 4.1 - 5.7, y * 4.1 + 9.2, z * 1.9 + 8.4);
    return v;
  }

  /* T holds the tracer's own settings in sheet units, filled from the panel by `settings` */
  let T = null, L = 0, S = 128;
  let buf = null, data = null, dataA = null, dataM = null, dataT = null, meta = null, order = null, stage = null, outBuf = null, lastBuilt = null, seedAlong = null, seedRand = null, seedEven = null, seedZ = null;
  const VMAX = 8, V = { n: 0, bx: new Float32Array(VMAX), by: new Float32Array(VMAX), cx: new Float32Array(VMAX), cy: new Float32Array(VMAX), R: new Float32Array(VMAX), ph: new Float32Array(VMAX), w: new Float32Array(VMAX) };
  /* flow elements: SM is radial strength (source +, sink -), SG is circulation */
  const SMAX = 24, SX = new Float32Array(SMAX), SY = new Float32Array(SMAX), SM = new Float32Array(SMAX), SG = new Float32Array(SMAX);
  let SN = 0, sCore2 = .0144, srcIdx = [], sinkIdx = [], srcEvery = 0;
  let clock = 0, cursor = 0, pending = 0, passCount = 0, engine = null, dirtyAll = false;

  function makeSings() {
    const rng = mulberry32(T.seed * 7919 + 404), list = [];
    (T.elements || '').split(';').forEach((s) => { const q = s.split(','); if (q.length === 3 && isFinite(+q[1]) && isFinite(+q[2])) list.push({ type: q[0].trim(), x: +q[1], y: +q[2] }); });
    const spot = () => ({ x: (rng() * 2 - 1) * Math.max(.6, T.voidSpread) * 1.1, y: (rng() * 2 - 1) * Math.max(.6, T.voidSpread) * .7 });
    for (let k = 0; k < 4; k++) { const q = spot(); if (k < T.sourceCount) list.push(Object.assign(q, { type: 'Source' })); }
    for (let k = 0; k < 4; k++) { const q = spot(); if (k < T.sinkCount) list.push(Object.assign(q, { type: 'Sink' })); }
    for (let k = 0; k < 6; k++) { const q = spot(); if (k < T.vortexCount) list.push(Object.assign(q, { type: k % 2 ? 'Vortex, reversed' : 'Vortex' })); }
    SN = Math.min(list.length, SMAX); srcIdx = []; sinkIdx = []; sCore2 = T.singCore * T.singCore;
    for (let k = 0; k < SN; k++) {
      const q = list[k]; SX[k] = q.x; SY[k] = q.y; SM[k] = 0; SG[k] = 0;
      if (q.type === 'Source') { SM[k] = T.sourceStrength * .3; srcIdx.push(k); }
      else if (q.type === 'Sink') { SM[k] = -T.sinkStrength * .3; sinkIdx.push(k); }
      else if (q.type === 'Vortex') SG[k] = T.vortexStrength * .4;
      else if (q.type === 'Vortex, reversed') SG[k] = -T.vortexStrength * .4;
      else if (q.type === 'Whirlpool') { SM[k] = -T.sinkStrength * .3; SG[k] = T.vortexStrength * .4; sinkIdx.push(k); }
    }
    srcEvery = srcIdx.length && T.sourceStrength > 0 ? Math.max(2, Math.round(1 / T.sourceShare)) : 0;
  }
  /* a line is either seeded upstream (position u across the field) or born at a source (angle around it) */
  const srcSlot = (i) => (srcEvery && i % srcEvery === 0 ? (i / srcEvery) | 0 : -1);
  function lineU(i) { const s = srcSlot(i); if (s < 0) return seedRand[i] + (seedEven[i] - seedRand[i]) * T.order; return ((s * .61803398875) % 1) * 2 - 1; }
  function updateOrder() {
    const key = new Float64Array(L), idx = new Array(L);
    for (let i = 0; i < L; i++) { const s = srcSlot(i); key[i] = s < 0 ? lineU(i) : 10 + (s % srcIdx.length) * 10 + lineU(i); idx[i] = i; }
    idx.sort((a, b) => key[a] - key[b]);
    for (let r = 0; r < L; r++) order[r * 4] = idx[r];
  }
  function allocLines() {
    L = T.lines; S = T.samples; const n = L * S * 4;
    buf = new Float32Array(4 * n + 8 * L);
    dataA = buf.subarray(0, n); data = buf.subarray(n, 2 * n); dataM = buf.subarray(2 * n, 3 * n); dataT = buf.subarray(3 * n, 4 * n);
    meta = buf.subarray(4 * n, 4 * n + 4 * L); order = buf.subarray(4 * n + 4 * L, 4 * n + 8 * L);
    stage = new Float32Array(n); outBuf = data; lastBuilt = new Float32Array(L);
    seedRand = new Float32Array(L); seedEven = new Float32Array(L); seedZ = new Float32Array(L); seedAlong = new Float32Array(L);
    const rng = mulberry32(T.seed * 7919 + 101);
    const slots = new Uint16Array(L); for (let i = 0; i < L; i++) slots[i] = i;
    for (let i = L - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; const t = slots[i]; slots[i] = slots[j]; slots[j] = t; }
    for (let i = 0; i < L; i++) { seedRand[i] = rng() * 2 - 1; seedEven[i] = (slots[i] + .5) / L * 2 - 1; seedZ[i] = (rng() + rng() + rng() - 1.5) * .9; }
    { const r2 = mulberry32(T.seed * 7919 + 977); for (let i = 0; i < L; i++) seedAlong[i] = r2() - .5; }   // (where along the sheet a line starts, when there is no current to carry it in)
  }
  function makeVoids() {
    const rng = mulberry32(T.seed * 7919 + 202), n = Math.min(VMAX, T.voidCount), placed = [];
    for (let k = 0; k < n; k++) {
      const R = T.voidSize * (k === 0 ? 1 : 1 - T.voidVar * (.15 + .75 * rng()));
      let x = 0, y = 0;
      for (let tries = 0; tries < 40; tries++) {
        const rx = rng() * 2 - 1, ry = rng() * 2 - 1;
        x = n === 1 ? 0 : rx * T.voidSpread * 1.15; y = n === 1 ? 0 : ry * T.voidSpread * .75;
        let ok = true;
        for (const q of placed) { const dx = x - q.x, dy = y - q.y, m = (R + q.R) * 1.2; if (dx * dx + dy * dy < m * m) { ok = false; break; } }
        if (ok) break;
      }
      placed.push({ x, y, R });
      V.bx[k] = x; V.by[k] = y; V.R[k] = R; V.ph[k] = rng() * 6.283; V.w[k] = .08 + rng() * .1;
    }
    V.n = n;
  }
  function moveVoids(t) {
    const A = T.voidDrift * .45;
    for (let k = 0; k < V.n; k++) { V.cx[k] = V.bx[k] + A * Math.sin(t * V.w[k] + V.ph[k]); V.cy[k] = V.by[k] + A * .7 * Math.cos(t * V.w[k] * 1.31 + V.ph[k] * 2); }
  }

  /* velocity = uniform flow + sphere dipoles (exact potential flow for one sphere) + a turbulence vector held
     constant over the step. RK4 keeps lines from drifting off the void surface, which would leave a wake. */
  let fdx = 1, fdy = 0, udx = 1, udy = 0, fbase = 1, wff = 0, wrel = 0, vfloor = 0, ldx = 1, ldy = 0, ldz = 0, fsign = 1, fpush = .5, fre = 1, nvx = 0, nvy = 0, ovx = 0, ovy = 0, ovz = 0, oramp = 1, snear = false;
  function vel(x, y, z) {
    const n = V.n, cx = V.cx, cy = V.cy, VR = V.R;
    let vx = fdx, vy = fdy, vz = 0, ramp = 1;
    for (let k = 0; k < n; k++) {
      const R = VR[k], rx = x - cx[k], ry = y - cy[k];
      let r2 = rx * rx + ry * ry + z * z; const far = R * 7;
      if (r2 > far * far) continue;
      const rmin = R * .6; if (r2 < rmin * rmin) r2 = rmin * rmin;
      const r = Math.sqrt(r2), ir3 = 1 / (r2 * r), R3 = R * R * R * fpush, dr = (fdx * rx + fdy * ry) * 3 / r2;
      vx += R3 * ir3 * (fdx - dr * rx); vy += R3 * ir3 * (fdy - dr * ry); vz -= R3 * ir3 * dr * z;
      const t = (r - R * fre) / (R * .7);
      if (t < 1) ramp *= t <= 0 ? 0 : t * t * (3 - 2 * t);
    }
    snear = false;
    for (let k = 0; k < SN; k++) {
      const ex = x - SX[k], ey = y - SY[k], r2 = ex * ex + ey * ey, ir = 1 / (r2 + sCore2);
      vx += (SM[k] * ex - SG[k] * ey) * ir; vy += (SM[k] * ey + SG[k] * ex) * ir;
      if (r2 < sCore2 * 25) snear = true;
    }
    ovx = vx; ovy = vy; ovz = vz; oramp = ramp;
  }
  function velFull(x, y, z) {
    vel(x, y, z);
    const pm = Math.sqrt(ovx * ovx + ovy * ovy + ovz * ovz);
    /* turbulence scales with the local flow speed, so slow zones near voids cannot turn into eddies that trap lines */
    const pmr = Math.max(pm, wff);                 // with no current, turbulence is not scaled down by the (zero) flow speed
    const ns = oramp * (pmr < 1 ? pmr : 1);
    let ax = nvx * ns, ay = nvy * ns, az = 0;
    { /* soft ceiling: turbulence can bend the flow by about 60 degrees but never fold it back on itself */
      const m = Math.sqrt(ax * ax + ay * ay), cap = (.88 + wff * 40) * (pmr < 1 ? pmr : 1);
      if (m > 1e-6 && cap > 0) { const k = cap * Math.tanh(m / cap) / m; ax *= k; ay *= k; } }
    if (ax !== 0 || ay !== 0) {
      /* only the turbulence is kept from pushing into a void; the potential flow already slides around it */
      const n = V.n, cx = V.cx, cy = V.cy, VR = V.R;
      for (let k = 0; k < n; k++) {
        const R = VR[k] * fre, rx = x - cx[k], ry = y - cy[k], r2 = rx * rx + ry * ry + z * z, lim = R * 1.35;
        if (r2 < lim * lim && r2 > 1e-10) {
          const r = Math.sqrt(r2), nx = rx / r, ny = ry / r, nz = z / r, an = ax * nx + ay * ny + az * nz;
          if (an < 0) { let t = (r - R) / (R * .35); t = t < 0 ? 0 : t; const w = 1 - t * t * (3 - 2 * t); ax -= nx * an * w; ay -= ny * an * w; az -= nz * an * w; }
        }
      }
    }
    /* turbulence may bend the local flow but never reverse it, so lines cannot stall into a hot spot */
    if (pm > 1e-6) {
      const al = (ax * ovx + ay * ovy + az * ovz) / pm;
      const lim = (.75 + wrel * 40) * pm;
      if (al < -lim) { const k = (al + lim) / pm; ax -= ovx * k; ay -= ovy * k; az -= ovz * k; }
    }
    let vx = ovx + ax, vy = ovy + ay, vz = ovz + az;
    /* a thin downstream leak in the skin of each void: frees lines that would otherwise park on the rear stagnation point */
    { const n = V.n, cx = V.cx, cy = V.cy, VR = V.R;
      for (let k = 0; k < n; k++) {
        const R = VR[k], rx = x - cx[k], ry = y - cy[k], r2 = rx * rx + ry * ry + z * z, lim = R * 1.12;
        if (r2 < lim * lim) { let t = (Math.sqrt(r2) - R) / (R * .12); t = t < 0 ? 0 : t; const w = (1 - t * t * (3 - 2 * t)) * .3; vx += fdx * w; vy += fdy * w; }
      } }
    let m = Math.sqrt(vx * vx + vy * vy + vz * vz);
    /* with a weak current the field can have true standstills; a line that reaches one coasts on in the direction it already had */
    if (m < vfloor) { const k = fsign * (vfloor - m); vx += ldx * k; vy += ldy * k; vz += ldz * k; m = Math.sqrt(vx * vx + vy * vy + vz * vz); }
    if (m < 1e-5) { vx = udx - udy * .02; vy = udy + udx * .02; vz = .01; m = 1; }
    ovx = vx / m; ovy = vy / m; ovz = vz / m;
  }
  function velS(x, y, z, sign) { velFull(x, y, z); if (sign < 0) { ovx = -ovx; ovy = -ovy; ovz = -ovz; } }
  function buildLine(i, Tm) {
    const ang = T.direction * Math.PI / 180, dx = Math.cos(ang), dy = Math.sin(ang), qx = -dy, qy = dx;
    /* the base current can be turned down to nothing, which leaves the turbulence as the whole field: a classic flow
       field where lines meander and curl. With no current to carry them in, lines then start scattered across the area */
    fbase = T.baseFlow; wff = Math.min(1, (1 - fbase) * 3); wrel = Math.max(0, Math.min(1, (.5 - fbase) * 2)); udx = dx; udy = dy; fdx = dx * fbase; fdy = dy * fbase;
    fpush = T.voidPush * .5; fre = Math.cbrt(Math.max(1, T.voidPush));
    const len = T.length, h = len / (S - 1);
    const u = seedRand[i] + (seedEven[i] - seedRand[i]) * T.order;
    const along = -len * .5 * fbase + seedAlong[i] * len * (1 - fbase);
    vfloor = .3 * (1 - fbase) * (fbase + wff * T.turbulence * 2.2);
    let x0 = dx * along + qx * u * T.width * .5, y0 = dy * along + qy * u * T.width * .5, z0 = seedZ[i] * T.depth;
    const slot = srcSlot(i);
    if (slot >= 0) { const k = srcIdx[slot % srcIdx.length], th = ((slot * .61803398875) % 1) * 6.2831853, r0 = T.singCore * .45; x0 = SX[k] + Math.cos(th) * r0; y0 = SY[k] + Math.sin(th) * r0; }
    const f = T.scale, amp = T.turbulence, oct = T.detail | 0, bun = T.bundling, wf = T.waveScale, wa = T.waveHeight;
    const n = V.n, cx = V.cx, cy = V.cy, VR = V.R, E = .02;
    const base = i * S * 4;
    /* With a current, a line grows forward from its upstream seed. Without one it is traced both ways from a seed that
       stays in its middle, so as the field drifts the line reshapes round a fixed point instead of swinging from one end. */
    const twoWay = fbase < 1 && slot < 0, half = S >> 1;
    const passes = twoWay ? [[-1, half, half - 1, -1], [1, S - half, half, 1]] : [[1, S, 0, 1]];
    let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    for (const [sign, count, idx0, di] of passes) {
      let x = x0, y = y0, z = z0, px = x0, py = y0, pnx = 0, pny = 0, idx = idx0, ended = false;
      fsign = sign; ldx = dx * sign; ldy = dy * sign; ldz = 0;
      for (let s = 0; s < count; s++, idx += di) {
        const o = base + idx * 4;
        for (let k = 0; k < n; k++) {
          const R = VR[k] * 1.002; let rx = x - cx[k], ry = y - cy[k], rz = z, r2 = rx * rx + ry * ry + rz * rz;
          if (r2 < R * R) {
            let r = Math.sqrt(r2);
            if (r < 1e-5) { rx = qx * 1e-3; ry = qy * 1e-3; rz = 1e-3; r = Math.sqrt(rx * rx + ry * ry + rz * rz); }
            const m = R / r; x = cx[k] + rx * m; y = cy[k] + ry * m; z = rz * m;
          }
        }
        for (let k = 0; k < sinkIdx.length && !ended; k++) {
          const j = sinkIdx[k], ex = x - SX[j], ey = y - SY[j];
          if (ex * ex + ey * ey < sCore2 * .3) { /* swallowed: the rest of the line collapses into the sink and is hidden */
            for (; s < count; s++, idx += di) { const oo = base + idx * 4; outBuf[oo] = SX[j]; outBuf[oo + 1] = SY[j]; outBuf[oo + 2] = z; outBuf[oo + 3] = -1; }
            ended = true;
          }
        }
        if (ended) break;
        if (s > 0) { /* parked against a void: kick sideways so the line slides off instead of piling up */
          const ex = x - px, ey = y - py;
          if (ex * ex + ey * ey < h * h * .06) { const sg = seedZ[i] < 0 ? -1 : 1; x += qx * h * sg; y += qy * h * sg; z += h * .6 * sg; }
        }
        if (s >= 24 && (s & 7) === 0) { /* caught in a tiny eddy (a closed orbit smaller than a few steps): stop here and hide the rest */
          const oo = base + (idx - 24 * di) * 4, ex = x - outBuf[oo], ey = y - outBuf[oo + 1];
          if (ex * ex + ey * ey < h * h * 20) {
            for (; s < count; s++, idx += di) { const o2 = base + idx * 4; outBuf[o2] = x; outBuf[o2 + 1] = y; outBuf[o2 + 2] = z; outBuf[o2 + 3] = -1; }
            break;
          }
        }
        vel(x, y, z);
        const sp = Math.sqrt(ovx * ovx + ovy * ovy + ovz * ovz), ramp = oramp;
        nvx = 0; nvy = 0;
        if (amp > 0 && ramp > 0) {
          const X = x * f, Y = y * f, n0 = fbm(X, Y, Tm, oct);
          const gx = (fbm(X + E, Y, Tm, oct) - n0) / E, gy = (fbm(X, Y + E, Tm, oct) - n0) / E;
          nvx = amp * (gy + bun * .35 * gx); nvy = amp * (bun * .35 * gy - gx);
          /* a little inertia stops lines from zig-zagging across the ridges they bundle onto */
          if (s > 0) { nvx = pnx + (nvx - pnx) * .4; nvy = pny + (nvy - pny) * .4; }
          pnx = nvx; pny = nvy;
          /* as the current fades, the turbulence becomes a flow field of steady speed. Bundling then blends between the
             curl field (at 0: lines are the contours of the noise, loops evenly spread) and an angle field (at 1: rivers) */
          if (wff > 0) {
            const gm = Math.sqrt(gx * gx + gy * gy) + 1e-6, th = ang + n0 * Math.PI * 2.0, m2 = amp * 2.2;
            const fx2 = (gy / gm * (1 - bun) + Math.cos(th) * bun) * m2, fy2 = (-gx / gm * (1 - bun) + Math.sin(th) * bun) * m2;
            nvx += (fx2 - nvx) * wff; nvy += (fy2 - nvy) * wff;
          }
        }
        let wz = 0;
        if (wa > 0 && ramp > 0) wz = wa * ramp * fbm(x * wf + 31.7, y * wf - 12.3, Tm * .7 + 50, 2);
        outBuf[o] = x; outBuf[o + 1] = y; outBuf[o + 2] = z + wz; outBuf[o + 3] = sp < 2.5 ? sp : 2.5;
        if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
        px = x; py = y;
        if (n === 0 && SN === 0) { velS(x, y, z, sign); x += ovx * h; y += ovy * h; z += ovz * h; ldx = ovx; ldy = ovy; ldz = ovz; continue; }
        const sub = snear ? 3 : 1, hs = h / sub;
        for (let q = 0; q < sub; q++) {
          velS(x, y, z, sign); const ax = ovx, ay = ovy, az = ovz;
          velS(x + ax * hs * .5, y + ay * hs * .5, z + az * hs * .5, sign); const bx = ovx, by = ovy, bz = ovz;
          velS(x + bx * hs * .5, y + by * hs * .5, z + bz * hs * .5, sign); const c1 = ovx, c2 = ovy, c3 = ovz;
          velS(x + c1 * hs, y + c2 * hs, z + c3 * hs, sign);
          const mx = (ax + 2 * bx + 2 * c1 + ovx) / 6, my = (ay + 2 * by + 2 * c2 + ovy) / 6, mz = (az + 2 * bz + 2 * c3 + ovz) / 6;
          x += hs * mx; y += hs * my; z += hs * mz;
          const ml = Math.sqrt(mx * mx + my * my + mz * mz); if (ml > 1e-6) { ldx = mx / ml; ldy = my / ml; ldz = mz / ml; }
        }
      }
    }
    fsign = 1;
    /* a line that only circles a peak of the noise would be a flickering dot: hide it */
    if (twoWay && Math.max(maxx - minx, maxy - miny) < len * .07) for (let s = 0; s < S; s++) outBuf[base + s * 4 + 3] = -1;
  }

  /* a line that has far to go takes longer: its target slides no faster than vmax, so a big change of shape is a glide, not a jump */
  function capSpeed(i, D, vmax) {
    const o = i * S * 4, e = o + S * 4; let far = 0;
    for (let j = o; j < e; j += 4) { const dx = data[j] - dataA[j], dy = data[j + 1] - dataA[j + 1], dz = data[j + 2] - dataA[j + 2], d2 = dx * dx + dy * dy + dz * dz; if (d2 > far) far = d2; }
    const need = Math.sqrt(far) / Math.max(vmax, .01);
    if (need > D) meta[i * 4 + 1] = 1 / need;
  }

  /* rows of the table to the GPU: the four sample blocks, then the per-line records */
  function upload(row, rows) {
    const n = L * S, a = row * S * 4, b = (row + rows) * S * 4;
    for (let blk = 0; blk < 4; blk++) engine.writeLanes((blk * n + row * S), buf.subarray(blk * n * 4 + a, blk * n * 4 + b));
    engine.writeLanes(4 * n + row, meta.subarray(row * 4, (row + rows) * 4));
  }
  const fieldTimeAt = (t) => t * T.drift * .12;
  const springOmega = () => 6 / Math.max(.1, T.glide);
  function buildAll() {
    updateOrder(); moveVoids(clock); const Tm = fieldTimeAt(clock); outBuf = data;
    for (let i = 0; i < L; i++) { buildLine(i, Tm); meta[i * 4] = clock; meta[i * 4 + 1] = 1000; meta[i * 4 + 2] = lineU(i); meta[i * 4 + 3] = springOmega(); lastBuilt[i] = clock; }
    dataA.set(data); dataT.set(data); dataM.fill(0); engine.writeLanes(0, buf); pending = 0; cursor = 0; passCount = 0;
  }
  /* How a line moves to a new shape.
     Its TARGET slides in a straight line from where the target was to the new shape over D seconds, then holds.
     The line itself is a critically damped spring chasing that target. Both are closed-form, so the GPU can evaluate
     them at any moment from four values per sample: position and velocity at the hand-over, target start, target end. */
  function captureLine(i, D) {
    const rowLen = S * 4, o = i * rowLen, e = o + rowLen;
    const tau = Math.max(0, clock - meta[i * 4]), Dold = 1 / meta[i * 4 + 1], w = meta[i * 4 + 3];
    const t1 = Math.min(tau, Dold), e1 = Math.exp(-w * t1), two = tau > Dold, t2 = tau - Dold, e2 = two ? Math.exp(-w * t2) : 1;
    for (let j = o; j < e; j++) {
      const pT = dataT[j], Vt = (data[j] - pT) / Dold, lag = 2 * Vt / w, y0 = dataA[j] - pT + lag, yv = dataM[j] - Vt, c = yv + w * y0;
      let x = (y0 + c * t1) * e1 - lag, v = (yv - w * t1 * c) * e1 + Vt; const target = pT + Vt * t1;
      if (two) { const c2 = v + w * x; const x2 = (x + c2 * t2) * e2; v = (v - w * t2 * c2) * e2; x = x2; }
      dataA[j] = target + x; dataM[j] = v; dataT[j] = target;
    }
    meta[i * 4] = clock; meta[i * 4 + 1] = 1 / D; meta[i * 4 + 2] = lineU(i); meta[i * 4 + 3] = springOmega(); lastBuilt[i] = clock;
  }
  function buildSome(budgetMs) {
    const t0 = performance.now(); let done = 0;
    if (pending > 0) {
      /* a setting changed: work out every line's new shape off-stage, then hand them all over in the same frame,
         so the whole field starts to move together instead of shimmering line by line */
      const D = Math.max(.05, T.glide * .4);
      moveVoids(clock + D); const Tm = fieldTimeAt(clock + D); outBuf = stage;
      while (done < L && passCount < L) {
        buildLine(cursor, Tm); cursor = (cursor + 1) % L; done++; passCount++; pending--;
        if ((done & 3) === 0 && performance.now() - t0 > budgetMs) break;
      }
      outBuf = data;
      if (passCount >= L) {
        for (let i = 0; i < L; i++) captureLine(i, D);
        data.set(stage); for (let i = 0; i < L; i++) capSpeed(i, D, T.lineSpeed * 4);
        updateOrder(); engine.writeLanes(0, buf); passCount = 0; if (pending < 0) pending = 0;
      }
      return;
    }
    /* field drift: targets are refreshed round-robin, each aimed at the moment its own refresh comes round again */
    const start = cursor, since = clock - lastBuilt[cursor], D = Math.min(2.5, Math.max(.08, since * 1.04));
    moveVoids(clock + D); const Tm = fieldTimeAt(clock + D); outBuf = data; passCount = 0;
    while (done < L) {
      captureLine(cursor, D); buildLine(cursor, Tm); capSpeed(cursor, D, T.lineSpeed);
      cursor = (cursor + 1) % L; done++;
      if ((done & 3) === 0 && performance.now() - t0 > budgetMs) break;
    }
    if (start + done <= L) upload(start, done);
    else { upload(start, L - start); upload(0, start + done - L); }
  }

  /* the panel's values, in the tracer's own (sheet) units. zk is one sheet unit of height, in units of the shape's size. */
  const ZK = 2.6 / TRACE_W;
  function settings(P) {
    return { samples: Math.max(32, Math.min(TRACE_SMAX, Math.round(P.trres))), seed: Math.round(P.trseed), lines: Math.max(8, Math.min(TRACE_LMAX, Math.round(P.lncount))), direction: P.lndir, order: P.lnorder,
      length: TRACE_W * P.lnlen, width: TRACE_W * P.lnwidth, depth: P.lndepth / ZK,
      turbulence: P.lnturb, scale: P.lnscale * 0.6, detail: Math.round(P.trdetail), bundling: P.lnbundle, waveHeight: P.lnwave * 0.3 / ZK, waveScale: P.lnwscale * 0.6, drift: P.lndrift,
      voidCount: Math.round(P.lvcount), voidSize: P.lvsize / ZK, voidVar: P.lvvar, voidSpread: P.trspread, voidPush: P.lvpush, voidDrift: P.lvdrift, glide: P.trglide,
      sourceCount: Math.round(P.trsrc), sinkCount: Math.round(P.trsink), vortexCount: Math.round(P.trvort), sourceStrength: P.trsrcstr, sinkStrength: P.trsinkstr, vortexStrength: P.trvortstr,
      singCore: P.trcore, sourceShare: P.trsrcshare, elements: String(P.trplaced || ''), baseFlow: P.lnbase == null ? 1 : +P.lnbase, lineSpeed: P.trmaxsp == null ? 0.8 : +P.trmaxsp };
  }
  let key = '', structKey = '';
  /* once a frame while traced lines are in use: keep the table current, within a few milliseconds of work */
  function tick(P, dt, eng) {
    engine = eng; T = settings(P);
    const sk = T.seed + '|' + T.lines + '|' + T.samples, k = JSON.stringify(T);
    if (sk !== structKey || dirtyAll) { structKey = sk; key = k; dirtyAll = false; noise = makeNoise(mulberry32(T.seed * 7919 + 13)); allocLines(); makeVoids(); makeSings(); buildAll(); }
    else if (k !== key) { key = k; makeVoids(); makeSings(); pending = L; }
    clock += dt;
    const animated = dt > 0 && (T.drift * (T.turbulence + T.waveHeight) > 1e-4 || (T.voidDrift > 1e-4 && V.n > 0));
    if (pending > 0 || passCount > 0) { if (pending <= 0) pending = 1; buildSome(10); } else if (animated) buildSome(4);
    return { L, S, clock, sinks: sinkIdx.length > 0 };
  }
  return { tick, ZK, lost() { dirtyAll = true; }, state: () => ({ L, S, clock, pending, voids: V.n, sings: SN }) };
})();

