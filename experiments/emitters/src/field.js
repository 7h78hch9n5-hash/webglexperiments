/* Emitters · field.js: makeField: one emitter (its shape, simulation kernel, shading kernel and per-frame update).
   One of nine plain scripts loaded in order by index.html (base, shaders, engine, sim, light, field, lines, network, app); they share one
   global scope, exactly as when they were one script. `npm run save` puts them back into one file for a saved version. */
'use strict';
/* ===================================================================== THE FIELD
   One population of particles, one feature set.

   HOME      a shape: sphere, plane, cube, donut, blobs, smoke ring (signed-distance surfaces, morphing
             and deformed), or an ink plume with no surface at all. A planet is a sphere; land is a plane.
   MOTION    each particle is FLOWING (it roams the surface in a curl flow, held to a thin layer by a
             spring, and respawns), PINNED (it owns a fixed place on the shape and springs back to it
             when knocked) or INSIDE (it lives in the volume of the shape, as smoke in a current or as a
             swarm, with the surface as its wall) or ON A LINE (it rides a fixed lane across the shape;
             the lanes are bent by turbulence and part round voids and vortices). Sliders set the shares.
             A share of the line particles are THREADS, hair-thin links between neighbouring lanes.
   GRID      particles inside add themselves to a 32^3 density grid as they move. It gives them pressure
             (so smoke spreads evenly), neighbours to flock with, a second kind to avoid or hunt, and a
             gradient to be lit by.
   PLACE     surface deformers applied after the motion, on any shape:
               ripple   rings travelling over the surface
               relief   layered noise pushed out along the normal (hills, ridges, landmarks)
               columns  a share of the particles stand in thin stems rising off the surface
               crust    cones, ridges, crystals or needles raised out of the surface
   SHADE     one lighting model for all of it.
   ============================================================================================ */
const makeField = (FID) => (() => {   // one per emitter: its own shape, motion and particles (the first also runs what is shared)
  // (the WGSL this compiles is built by sim.js and light.js: SDF, buildSim, buildSolid, buildShade)
  /* ------------------------------------------------------------ JS: state ---------------- */
  const S = {
    box: [1, 1, 1], inner: [0, 0, 0, 0, 0], innerT: 0, ten: Array.from({ length: 8 }, () => [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), nTen: 0, noTen: false,
    tens: Array.from({ length: 8 }, () => ({ dir: V.rand(), axis: V.rand(), r: Math.random(), ph: Math.random() * 6.28, g: 0 })),
    obst: Array.from({ length: 6 }, () => ({ dir: V.rand(), axis: V.rand(), r: Math.random() })),
    em: { slot: 0, clock: 0, beat: null, data: Array.from({ length: 8 }, () => [0, 0, 0, -1, 0, 1, 0, 0]) },
    dartBeat: null, dartTurn: 0,
    shp: { a: 0, b: 0, t: 1 }, seed: [Math.random() * 50, Math.random() * 50, Math.random() * 50],
    flowT: 0, flowMul: 1, flowSign: 1, shT: 0, warpT: 0, breathT: 0, iriT: 0, energyT: 0, spikeT: 0, spikeDT: 0, spikePS: 0, sparkT: 0, strobeT: 0,
    rotY: 0, burst: [0, 0, 0, 0], burstAge: 99, burstScale: 1,
    ripples: Array.from({ length: 12 }, () => [0, 0, 0, -1]), rippleAmp: new Array(12).fill(1), rippleSlot: 0,
    gather: { t: -1, type: 1, lastBar: null, alt: 1, e: 0 },
    pulses: Array.from({ length: 8 }, () => ({ o: [0, 0, 0], w: -100, n: [0, 1, 0], k: 0, d: 0 })), pulseSlot: 0, pulseBeat: null,
    balls: Array.from({ length: 6 }, () => ({ f: [0.31 + 0.13 * Math.random(), 0.27 + 0.11 * Math.random(), 0.23 + 0.17 * Math.random()], ph: [Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28], r: Math.random() })),
    blob: Array.from({ length: 6 }, () => [0, 0, 0, 0]),
    fl: Array.from({ length: 8 }, () => ({ dir: V.rand(), axis: V.rand(), off: V.rand(), obj: [0, 0, 0], sp: [0, 0, 0], init: false, inside: false, occ: 1, I: 0, drop: 0, col: [1, 1, 1], r: [0, 0, 0, 0, 0].map(Math.random), hue: Math.random() })),
    cluster: { dir: V.rand(), axis: V.rand() },
    vx: Array.from({ length: 8 }, () => ({ dir: V.rand(), axis: V.rand(), pos: [0, 0, 0], init: false, sign: Math.random() < 0.5 ? -1 : 1, r: Math.random() })),
    flowPts: Array.from({ length: 6 }, (_, i) => ({ dir: V.rand(), axis: V.rand(), sign: i % 2 ? -1 : 1 })),
    ptr: [0, 0, 0, 0], ptrV: [0, 0, 0], ptrN: [0, 1, 0], lastPtr: null, hoverHit: null,
    model: M4.ident(), view: M4.ident(), proj: null, camPos: [0, 0, 6],
    sh: [0, 0, 0, 1], donut: 0.28, nB: 0, shapeT: 0, safe: 1, def: [0, 0, 0, 0], warp: [0, 1, 0, 0], down: [0, -1, 0], breath: [0, 1, 0], breathPulse: 0,
    // relief, columns, kick, glitches
    landT: 0, morphT: 0, swellT: 0, realT: 0, stT: 0, turbT: 0, physClock: 0, shown: { sim: 0, morph: 0, swell: 0 },
    G: { stutter: null, scrub: null, slice: null, terrace: null, burst: null, scan: null, brk: null }, gBeat: null,
    rseed: [0, 0, 0, 0], nl: null, nlBar: null, newO: [0, 0, 0], settleT0: null,
    kickT0: -99, pendingBlast: false, blastNow: 0,
    shocks: Array.from({ length: 4 }, () => ({ t0: -1, o: [0, 0, 0] })), shockSlot: 0, shBeat: null, motionLive: false,
    // inside the shape
    laneT: 0, laneNT: 0, lanePulse: 0, voids: Array.from({ length: 6 }, (_, i) => ({ dir: i ? V.rand() : V.norm([0.05, 1, 0.1]), axis: V.rand(), pos: [0, 0, 0], init: false, r: Math.random() })),
    disc: [0.3, 0, 0, 0], fun: [0.03, 1.3, 1.6, 2, 0.7],
    volT: 0, shakeDir: [1, 0, 0], mask: new Float32Array(GRID_N * GRID_N * GRID_N), maskAt: -1, maskBox: 0,
    jets: [[0, -1, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0]].map((d) => ({ dir: d, axis: V.rand() })),
  };

  /* ------------------------------------------------------------ JS: the shape on the CPU (mirrors the kernel), for picking */
  const box = (x, y, z, bx, by, bz, r) => { const qx = Math.abs(x) - bx, qy = Math.abs(y) - by, qz = Math.abs(z) - bz;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r; };
  const sminJS = (a, b, k) => { const hh = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - hh * hh * k * 0.25; };
  function primJS(id, x, y, z, R) {
    if (id > 12.5) return box(x, y, z, S.fieldB[0], S.fieldB[1], S.fieldB[2], 0);
    if (id < 0.5) return Math.hypot(x, y, z) - R;
    if (id < 1.5) { const e = R * 1.35, lx = Math.max(Math.abs(x) - e, 0), lz = Math.max(Math.abs(z) - e, 0), lat = Math.hypot(lx, lz); return lat <= 0 ? Math.max(y, -y - 3 * R) : Math.hypot(lat, y); }   // plane: one face
    if (id < 2.5) return box(x, y, z, R * 0.8 * S.box[0], R * 0.8 * S.box[1], R * 0.8 * S.box[2], 0);
    if (id < 3.5) return Math.hypot(Math.hypot(x, y) - R * 0.85, z) - R * S.donut;
    if (id > 4.5 && id < 5.5) { const ro = 1.3 * R, ri = S.disc[0] * ro, r = Math.hypot(x, z), q = 1 - clampN((r - ri) / Math.max(ro - ri, 1e-3), 0, 1);
      const qx = Math.abs(r - 0.5 * (ri + ro)) - 0.5 * (ro - ri), qy = Math.abs(y + S.disc[3] * q * q * R) - 0.02 * R;
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0); }
    if (id > 5.5 && id < 6.5) { const zm = S.fun[4] * R, dep = Math.max(S.fun[2] * R, 1e-3), t = clampN((z - zm) / dep + 1, 0, 1), fr = (S.fun[0] + (S.fun[1] - S.fun[0]) * Math.pow(t, S.fun[3])) * R;
      return Math.max(Math.abs(Math.hypot(x, y) - fr) * 0.6, zm - dep - z, z - zm) - 0.012 * R; }
    const t = S.shapeT, sin = Math.sin;
    if (id < 4.5) { let d = 1e5; for (let i = 0; i < S.nB; i++) { const b = S.blob[i]; d = sminJS(d, Math.hypot(x - b[0], y - b[1], z - b[2]) - b[3], 0.45 * R); } return d; }
    if (id > 6.5 && id < 7.5) { const th = Math.atan2(z, x), Rm = R * (0.82 + 0.07 * sin(3 * th + t * 1.3));
      return (Math.hypot(Math.hypot(x, z) - Rm, y - R * 0.08 * sin(2 * th - t)) - R * 0.27 * (1 + 0.12 * sin(4 * th + t * 0.7))) * 0.8; }
    return Math.hypot(x, y, z) - R * 0.5;
  }
  function sdfJS(v) {
    let x = v[0], y = v[1], z = v[2];
    const Rr = S.sh[3], D = S.def, W = S.warp, dn = S.down;
    if (W[3] > 0.001) {
      const dd = x * dn[0] + y * dn[1] + z * dn[2], s = dd / Rr; const k = smooth01((s + 0.2) / 1.4);
      const sc = 1 + W[3] * 0.9 * Math.max(s, 0), nd = dd - W[3] * 0.45 * Rr * k * k;
      const px = x - dn[0] * dd, py = y - dn[1] * dd, pz = z - dn[2] * dd;
      x = dn[0] * nd + px * sc; y = dn[1] * nd + py * sc; z = dn[2] * nd + pz * sc;
    }
    y /= (1 + D[2]);
    const tp = Math.max(0.15, 1 + D[3] * y / Rr); x /= tp; z /= tp;
    if (Math.abs(D[0]) > 0.001) { const a = D[0] * y / Rr, c = Math.cos(a), s = Math.sin(a), nx = c * x + s * z, nz = -s * x + c * z; x = nx; z = nz; }
    if (Math.abs(D[1]) > 0.001) { const a = D[1] * x / Rr, c = Math.cos(a), s = Math.sin(a), nx = c * x + s * y, ny = -s * x + c * y; x = nx; y = ny; }
    if (W[0] > 0.001) {
      const qx = x * W[1], qy = y * W[1], qz = z * W[1], t = W[2], A = W[0];
      const ax = A * Math.sin(qy + t), ay = A * Math.sin(qz + t), az = A * Math.sin(qx + t);
      x += ax + A * 0.5 * Math.sin(qz * 2.13 + 1.7 - t * 1.31) + A * 0.25 * Math.sin(qy * 4.3 + t * 1.9);
      y += ay + A * 0.5 * Math.sin(qx * 2.13 + 0.3 - t * 1.31) + A * 0.25 * Math.sin(qz * 4.3 + t * 1.9);
      z += az + A * 0.5 * Math.sin(qy * 2.13 + 2.9 - t * 1.31) + A * 0.25 * Math.sin(qx * 4.3 + t * 1.9);
    }
    let d = primJS(S.sh[0], x, y, z, Rr);
    if (S.sh[2] > 0.001) d += (primJS(S.sh[1], x, y, z, Rr) - d) * S.sh[2];
    const b = S.breath;
    if (b[0] > 1e-5) {
      const qx = v[0] * b[1], qy = v[1] * b[1], qz = v[2] * b[1], t = b[2];
      d -= b[0] * 0.55 * (Math.sin(qx + t) * Math.sin(qy * 1.13 + t * 0.77) * Math.sin(qz * 0.91 - t * 1.09)
        + 0.5 * Math.sin((qx * 1.7 - qy * 1.3 + qz * 0.6) * 1.9 + t * 1.31) + 0.35 * Math.sin((-qx * 0.8 + qy * 1.1 + qz * 1.9) * 2.7 - t * 0.9));
    }
    if (!S.noTen) for (let k = 0; k < S.nTen; k++) {
      const seg = (a, b) => { const pa = [v[0] - a[0], v[1] - a[1], v[2] - a[2]], ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const h = Math.max(0, Math.min(1, (pa[0] * ba[0] + pa[1] * ba[1] + pa[2] * ba[2]) / Math.max(1e-6, ba[0] * ba[0] + ba[1] * ba[1] + ba[2] * ba[2])));
        return Math.hypot(pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h) - (a[3] + (b[3] - a[3]) * h); };
      const T = S.ten[k]; d = sminJS(d, Math.min(seg(T[0], T[1]), seg(T[1], T[2])), 0.1 * Rr);
    }
    if (S.inner[3] > 0.5) {
      const qx = v[0] - S.inner[0], qy = v[1] - S.inner[1], qz = v[2] - S.inner[2], r = S.inner[4];
      const di = S.inner[3] > 1.5 ? box(qx, qy, qz, r * 0.82, r * 0.82, r * 0.82, r * 0.08) : Math.hypot(qx, qy, qz) - r;
      d = Math.max(d, -di);
    }
    return d * S.safe;
  }
  function normalAt(p) { const d = sdfJS(p), e = 0.005;
    return V.norm([sdfJS([p[0] + e, p[1], p[2]]) - d, sdfJS([p[0], p[1] + e, p[2]]) - d, sdfJS([p[0], p[1], p[2] + e]) - d]); }
  function project(p) { for (let i = 0; i < 6; i++) { const d = sdfJS(p), n = normalAt(p); p = V.mad(p, n, -d); } return p; }
  function inward(s, n, d) { let q = s; for (let k = 0; k < 6; k++) { q = V.mad(s, n, -d); if (sdfJS(q) < -0.5 * d) return q; d *= 0.5; } return q; }
  const camLocal = () => M4.dirT(S.model, S.camPos);
  // sphere-trace the pointer ray against the shape, in the shape's own space
  function rayOf(ndc) { if (!S.proj) return null; const v = S.view, x = (ndc[0] + S.proj[8]) / S.proj[0], y = (ndc[1] + S.proj[9]) / S.proj[5];
    const dw = V.norm([v[0] * x + v[1] * y - v[2], v[4] * x + v[5] * y - v[6], v[8] * x + v[9] * y - v[10]]); return { o: camLocal(), d: M4.dirT(S.model, dw) }; }
  function pick(ndc, requireHit) {
    if (!S.proj) return null;
    const v = S.view, x = (ndc[0] + S.proj[8]) / S.proj[0], y = (ndc[1] + S.proj[9]) / S.proj[5];
    const dw = V.norm([v[0] * x + v[1] * y - v[2], v[4] * x + v[5] * y - v[6], v[8] * x + v[9] * y - v[10]]);
    const ro = camLocal(), rd = M4.dirT(S.model, dw), o = S.eo || [0, 0, 0], Rm = S.eR || M4.ident();   // (scene space; the shape is Emitter 1's, wherever it sits and however it is turned)
    const rl = V.sub(ro, o);
    if (S.fieldOn) { const nc = V.norm(rl), dn = V.dot(rd, nc); if (Math.abs(dn) > 1e-4) { const tp = -V.dot(rl, nc) / dn; if (tp > 0) return V.mad(ro, rd, tp); } }
    const rol = M4.dirT(Rm, rl), rdl = M4.dirT(Rm, rd);
    let t = 0;
    for (let i = 0; i < 96; i++) { const rp = V.mad(rol, rdl, t), d = sdfJS(rp); if (d < 0.004) return V.add(M4.dir(Rm, rp), o); t += d; if (t > 40) break; }
    return requireHit ? null : V.mad(ro, rd, Math.max(0, -V.dot(rl, rd)));
  }
  function easeK(kind, u) {                      // the ease curves forces and lights travel by: snap, smooth, ease out, overshoot, bounce
    u = Math.max(0, Math.min(1, u)); if (kind === 'snap') return u > 0 ? 1 : 0; if (kind === 'out') return 1 - Math.pow(1 - u, 3);
    if (kind === 'over') { const c1 = 1.70158, c3 = c1 + 1, w = u - 1; return 1 + c3 * w * w * w + c1 * w * w; }
    if (kind === 'bounce') { const n1 = 7.5625, d1 = 2.75; if (u < 1 / d1) return n1 * u * u; if (u < 2 / d1) { u -= 1.5 / d1; return n1 * u * u + 0.75; } if (u < 2.5 / d1) { u -= 2.25 / d1; return n1 * u * u + 0.9375; } u -= 2.625 / d1; return n1 * u * u + 0.984375; }
    return u * u * (3 - 2 * u);
  }
  function glideTo(o, tg, gl, dt) {               // a heavy body on a spring, easing after its target with a little overshoot
    const w0 = 0.9 + 26 * Math.pow(1 - gl, 2.2), zeta = 0.62;
    if (!o.gp) { o.gp = tg.slice(); o.gv = [0, 0, 0]; }
    const nst = Math.max(1, Math.ceil(dt * w0 / 0.25)), h = dt / nst;
    for (let q = 0; q < nst; q++) for (let a = 0; a < 3; a++) { o.gv[a] += (w0 * w0 * (tg[a] - o.gp[a]) - 2 * zeta * w0 * o.gv[a]) * h; o.gp[a] += o.gv[a] * h; }
    return o.gp.slice();
  }
  function drift(o, speed, dt, wobble) {          // turn a direction round an axis that itself wanders
    if (wobble > 0) o.axis = V.mad(o.axis, [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5], dt * wobble);
    o.axis = V.mad(o.axis, o.dir, -V.dot(o.axis, o.dir));
    if (V.dot(o.axis, o.axis) < 1e-6) o.axis = V.rand();
    o.axis = V.norm(o.axis);
    o.dir = V.norm(V.rot(o.dir, o.axis, speed * dt));
  }

  /* ------------------------------------------------------------ JS: triggers ------------- */
  function visiblePoint(spread) {                 // a random point on the surface, on the side facing you
    const c = V.norm(camLocal());
    return project(V.mul(V.norm(V.mad(c, [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5], spread)), S.sh[3] * 1.5));
  }
  function triggerBurst(p, power) { const c = p || [0, 0, 0]; fireLine(1, c); S.burst = [c[0], c[1], c[2], 1]; S.burstAge = 0; S.burstScale = power == null ? 1 : power; }
  /* line events: Slipstream's bursts (1) and ripples (2), six at a time, timed on the lines' own clock */
  function fireLine(kind, p) {
    if (!S.linesOn) return;
    const E = S.lnEv || (S.lnEv = { p: Array.from({ length: 6 }, () => [0, 0, 0]), t0: new Float64Array(6), kind: new Float64Array(6), ang: new Float64Array(6), next: 0 });
    const k = E.next; E.next = (k + 1) % 6;
    E.p[k] = [p[0], p[1], p[2]]; E.t0[k] = S.lnClock || 0; E.kind[k] = kind; E.ang[k] = Math.atan2(-p[2], p[0] + 1e-6) + (Math.random() - 0.5) * 1.2;
  }
  function triggerRipple(p, amp) {
    if (!p) p = visiblePoint(1.2);
    fireLine(2, p);
    S.ripples[S.rippleSlot] = [p[0], p[1], p[2], 0]; S.rippleAmp[S.rippleSlot] = amp == null ? 1 : amp;
    S.rippleSlot = (S.rippleSlot + 1) % 12;
  }
  /* ---- lightning: a jagged, branching path walked over the surface; the particles along it are picked out and glow ---- */
  const BOLT_MAX = 48, boltData = new Float32Array(BOLT_MAX * 2 * 4 * 2);      // row 0 this bolt, row 1 the last one
  const bolt = { t: -1, lead: 0.1, end: 1, life: 1, segs: 0, center: [0, 0, 0], rad: 0, maxO: 0.01, re: [], start: [0, 0, 0], tip: [0, 0, 0], jolted: true, inside: false, dirty: false, lastBeat: null };
  const prevBolt = { t: -1, lead: 0.1, segs: 0, center: [0, 0, 0], rad: 0 };
  const spreadTime = (v) => 0.015 * Math.pow(133, v);
  const smooth01 = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  const afterAmt = (P, t, lead) => { if (P.bafter <= 0.001 || t < lead) return 0; const a = (t - lead) / P.bafter; return a >= 1 ? 0 : smooth01((t - lead) / 0.12) * Math.pow(1 - a, 1.5); };
  function triggerStrike(P, p0) {
    const R = P.size, segs = [];
    if (bolt.t >= 0 && afterAmt(P, bolt.t, bolt.lead) + (bolt.t < bolt.lead + 0.15 ? 1 : 0) > 0) {     // the bolt in flight keeps glowing as the last bolt
      boltData.copyWithin(BOLT_MAX * 8, 0, BOLT_MAX * 8);
      prevBolt.t = bolt.t; prevBolt.lead = bolt.lead; prevBolt.segs = bolt.segs; prevBolt.center = bolt.center; prevBolt.rad = bolt.rad;
    }
    const start = p0 || visiblePoint(1.1), n0 = normalAt(start);
    const N = 16, stepLen = (0.35 + 2.6 * P.blen) * R / N, jag = P.bjag;
    const walk = (p, n, head, steps, len, o0, w) => {
      const nodes = []; let cur = p, nrm = n, hd = head;
      for (let i = 0; i < steps && segs.length < BOLT_MAX; i++) {
        hd = V.norm(V.mad(hd, nrm, -V.dot(hd, nrm)));
        hd = V.rot(hd, nrm, (Math.random() - 0.5) * 0.6 * jag);                     // the channel wanders
        const dir = V.rot(hd, nrm, (Math.random() - 0.5) * 2.6 * jag);              // each step zigzags off it
        const nx = project(V.mad(cur, dir, len * (0.6 + 0.8 * Math.random()))), nn = normalAt(nx);
        segs.push({ a: cur, b: nx, na: nrm, nb: nn, o: o0 + i / N, w });
        nodes.push({ p: nx, n: nn, h: hd, o: o0 + (i + 1) / N });
        cur = nx; nrm = nn;
      }
      return nodes;
    };
    let head = V.rand(); head = V.mad(head, n0, -V.dot(head, n0)); head = V.dot(head, head) < 1e-4 ? [1, 0, 0] : V.norm(head);
    const main = walk(start, n0, head, N, stepLen, 0, 1);
    const nb = Math.round(P.bbranch * 6);
    for (let b = 0; b < nb && segs.length < BOLT_MAX - 1 && main.length > 3; b++) {
      const nd = main[1 + Math.floor(Math.random() * (main.length - 3))];
      walk(nd.p, nd.n, V.rot(nd.h, nd.n, (Math.random() < 0.5 ? -1 : 1) * (0.4 + 0.6 * Math.random())), 3 + Math.floor(Math.random() * 3), stepLen * 0.7, nd.o, 0.55);
    }
    let place = P.bplace; if (place === 'mixed') place = ['surface', 'inside', 'outside'][Math.floor(Math.random() * 3)];
    const dep = P.bdepth, put = (q, n) => place === 'inside' ? inward(q, n, R * (0.12 + 0.6 * dep)) : place === 'outside' ? V.mad(q, n, R * (0.04 + 0.5 * dep)) : q;
    segs.forEach((g) => { g.a = put(g.a, g.na); g.b = put(g.b, g.nb); });
    bolt.inside = place === 'inside';
    let c = [0, 0, 0]; segs.forEach((g) => { c = V.add(V.add(c, g.a), g.b); }); c = V.mul(c, 1 / Math.max(1, segs.length * 2));
    let rad = 0;
    boltData.fill(0, 0, BOLT_MAX * 8);
    segs.forEach((g, i) => { boltData.set([g.a[0], g.a[1], g.a[2], g.o, g.b[0], g.b[1], g.b[2], g.w], i * 8); rad = Math.max(rad, V.len(V.sub(c, g.a)), V.len(V.sub(c, g.b))); });
    bolt.segs = segs.length; bolt.center = c; bolt.rad = rad; bolt.dirty = true;
    bolt.maxO = segs.reduce((m, g) => Math.max(m, g.o + 1 / N), 0.01);
    bolt.t = 0; bolt.lead = spreadTime(P.bspread) * (0.8 + 0.4 * Math.random());
    bolt.re = []; const nr = Math.floor(Math.random() * 3.3);
    for (let i = 0; i < nr; i++) bolt.re.push({ t: bolt.lead + 0.07 + Math.random() * 0.4, a: 0.45 + 0.5 * Math.random() });
    bolt.end = bolt.lead + 0.8; bolt.life = Math.max(bolt.end, bolt.lead + P.bafter);
    bolt.start = start; bolt.tip = main.length ? main[main.length - 1].p : start; bolt.jolted = false;
  }
  function boltEnv(t) {
    if (t < bolt.lead) return 0.45;
    let e = Math.exp(-(t - bolt.lead) * 16) + 0.12 * Math.exp(-(t - bolt.lead) * 4);
    for (const q of bolt.re) if (t >= q.t) e += q.a * Math.exp(-(t - q.t) * 20);
    return e * (1 - smooth01((t - bolt.end + 0.25) / 0.25));
  }
  /* ---- emitters: bursts of short-lived particles thrown from a spot on the shape ---- */
  function emitBurst(P) {
    const R = P.size, E = S.em; let q, n;
    const src = P.emfrom === 'forces' ? (S.forcePos || []) : P.emfrom === 'lights' ? (S.lightPos || []) : [];
    if (src.length) { q = src[Math.floor(Math.random() * src.length)]; n = V.norm(V.dot(q, q) > 1e-6 ? V.mad(V.norm(q), V.rand(), 0.6) : V.rand()); }   // thrown out from a force or a light
    else { q = project(V.mul(V.rand(), R * 1.6)); n = normalAt(q); }
    E.data[E.slot] = [q[0], q[1], q[2], E.clock, n[0], n[1], n[2], Math.random() * 10]; E.slot = (E.slot + 1) % 8;
  }
  function triggerGather(type) { S.gather.type = type; S.gather.t = 0; }
  function triggerPulse(P) {
    const n = Math.round(P.plpatches), Rr = P.size;
    for (let i = 0; i < n; i++) {
      const pl = S.pulses[S.pulseSlot]; S.pulseSlot = (S.pulseSlot + 1) % 8;
      if (P.pltype === 'impact') {
        if (P.plifrom === 'core') { pl.n = V.rand(); pl.o = [0, 0, 0]; pl.k = P.plicore === 'stop' ? 3 : 2; }
        else { const hit = project(V.mul(V.rand(), Rr * 1.6)); pl.n = V.norm(hit); pl.o = hit; pl.k = 1; }
        pl.w = Math.random() * 0.06; pl.d = 0;
        continue;
      }
      pl.k = 0;
      let o = project(V.mul(V.rand(), Rr * 1.6));
      const nrm = normalAt(o); pl.n = nrm;
      let frac = P.pldepth * (P.pldmode === 'mixed' ? Math.random() : 1);
      if (frac > 0.02) {
        let best = 0, bestF = 0;
        for (let t = 0.03 * Rr; t < 1.6 * Rr; t += 0.03 * Rr) { const f = sdfJS(V.mad(o, nrm, -t)); if (f < bestF) { bestF = f; best = t; } else if (f > bestF + 0.05 * Rr) break; }
        o = V.mad(o, nrm, -best * frac);
      } else frac = 0;
      const pre = frac > 0.05 && P.pllift > 0.001 ? 0.45 : 0;
      pl.o = o; pl.w = -pre + Math.random() * 0.06; if (pre === 0) pl.w = Math.max(0, pl.w);
      pl.d = frac;
    }
  }
  const stepSeconds = (P) => +P.gevery * 60 / (P.__tempo || 90);
  function startGlitch(k, dur) { S.G[k] = { t0: S.realT, dur, seed: Math.random() * 100, a: Math.random(), snap: { sim: S.shown.sim, morph: S.shown.morph, swell: S.shown.swell } }; }
  function fireGlitches(P, force) {
    const dur = Math.max(0.06, stepSeconds(P) * P.glen), ch = force ? 1 : P.gchance;
    const list = [['stutter', P.gstutter], ['scrub', P.gscrub], ['slice', P.gslice], ['terrace', P.gterrace], ['burst', P.gburst], ['scan', P.gscan], ['brk', P.gbreak]];
    let any = false;
    for (const [k, w] of list) if (w > 0.001 && Math.random() < w * ch) { startGlitch(k, k === 'scan' ? dur * 2 : dur); any = true; }
    if (force && !any) { const on2 = list.filter((x) => x[1] > 0.001); startGlitch(on2.length ? on2[Math.floor(Math.random() * on2.length)][0] : 'slice', dur); }
  }
  const env01 = (g) => g ? Math.max(0, 1 - (S.realT - g.t0) / g.dur) : 0;
  const live = (g) => g && S.realT - g.t0 < g.dur;
  function shockwave(at) { const s = S.shocks[S.shockSlot]; S.shockSlot = (S.shockSlot + 1) % 4; s.o = at || visiblePoint(1.4); s.t0 = S.physClock; }
  function kick(P) { S.kickT0 = S.realT; if (P.emfire === 'kick' && P.emcount > 0.005) emitBurst(P); if (P.blast > 0.001) S.pendingBlast = true; if (P.shfire === 'kick') shockwave();
    S.shakeDir = V.norm([Math.random() - 0.5, 0.4 * (Math.random() - 0.5), Math.random() - 0.5]); }
  function kickEnv(P) {
    const t = S.realT - S.kickT0;
    if (t < 0 || t > P.kdecay * 7 + 0.05) return [0, 0];
    const att = Math.min(1, t / 0.012), dec = Math.exp(-t / P.kdecay), osc = Math.cos(t * P.kringhz * Math.PI * 2);
    return [att * dec * (1 - P.kring + P.kring * Math.abs(osc)), att * dec * (1 - P.kring + P.kring * osc)];
  }
  /* the lens punch has its own envelope, without the kick's ring: snap (hits and fades), swell (eases in and out), or hold (slams, holds, cuts) */
  function lensEnv(P) {
    const t = S.realT - S.kickT0, len = Math.max(0.03, P.klenslen);
    if (!(S.kickT0 > -1e8) || t < 0 || t > len * 8) return 0;
    const x = t / len, sm = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
    if (P.klensshape === 'swell') return x < 0.35 ? sm(x / 0.35) : Math.exp(-(x - 0.35) * 2.2);
    if (P.klensshape === 'hold') return Math.min(1, t / 0.008) * (x < 1 ? 1 : Math.max(0, 1 - (x - 1) / 0.06));
    return Math.min(1, t / 0.008) * Math.exp(-x * 1.6);
  }
  function newRelief(P, engine) {
    if (S.nl) { S.rseed[0] = S.rseed[2]; S.rseed[1] = S.rseed[3]; }           // finish any change in progress
    S.rseed[2] = Math.random() * 600 - 300; S.rseed[3] = Math.random() * 600 - 300;
    S.nl = { t0: S.realT, dur: P.nlmode === 'cut' ? 0.0001 : P.nltime, mode: P.nlmode };
    if (P.settle > 0.001) { S.settleT0 = S.realT; if (engine) engine.resetFeedback(); }   // wipe the echoes: the new relief arrives clean
    S.newO = visiblePoint(1.0);
  }

  /* the colour of a light at a temperature (kelvin), brightest channel 1 */
  const kelvinRGB = (K) => { const t = K / 100; const r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332); const g = t <= 66 ? 99.47 * Math.log(t) - 161.1 : 288.1 * Math.pow(t - 60, -0.0755);
    const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5 * Math.log(t - 10) - 305.0; const c = [r, g, b].map((v) => Math.max(0, Math.min(255, v)) / 255), m = Math.max(...c); return c.map((v) => v / m); };
  const NULL_KIND = { off: 0, push: 1, pull: 2, swirl: 3, scatter: 4, orbit: 5, pulse: 6, void: 7, gravity: 8, wake: 9, drag: 10, rush: 11, ring: 12, disc: 13, clump: 14, shear: 15, bulge: 16, pinch: 17, twist: 18, bait: 19, predator: 20, paint: 21, lens: 22, part: 23, grab: 24 };
  const nullKinds = (P) => { let m = 0; const add = (t) => { const n = NULL_KIND[t]; if (n) m |= 1 << n; };
    [1, 2, 3, 4].forEach((j) => add(P['fn' + j + 'type'])); if (Math.round(P.flcount) > 0) add(P.flforce); return m; };
  const nullsOn = (P) => [1, 2, 3, 4].some((j) => P['fn' + j + 'type'] && P['fn' + j + 'type'] !== 'off' && (!['vortex', 'jet'].includes(P['fn' + j + 'type']) || P['fn' + j + 'ember'] > 0.001 || P['fn' + j + 'boost'] > 0.001 || P['fn' + j + 'spark'] > 0.001)) || (P.flforce && P.flforce !== 'off' && Math.round(P.flcount) > 0) || fnShield(P);
  const nullLights = (P) => [1, 2, 3, 4].reduce((a, j) => a + (P['fn' + j + 'type'] && P['fn' + j + 'type'] !== 'off' && P['fn' + j + 'light'] > 0.001 ? Math.round(P['fn' + j + 'copies'] || 1) : 0), 0);
  const forceLights = [];                             // the lights the forces carry, this frame (for lines and shafts)
  const popCast = (P) => (P.popb > 0.001 && P.popglow > 0.001 && P.popcast > 0.001) || (P.spdglow > 0.001 && P.spdcast > 0.001);   // (fast particles that glow light their neighbours the same way)   // a glowing second kind that lights its neighbours (through the light grid)
  const lgOn = (P) => P.lgshadow > 0.001 || P.lgao > 0.001 || P.lgbounce > 0.001 || !!globalThis.__IIglow;   // (glowing solids need the grid too)
  /* ------------------------------------------------------------ feature keys ------------- */
  const fnShield = (P) => [1, 2, 3, 4].some((j) => !['off', 'part', 'vortex', 'jet', undefined].includes(P['fn' + j + 'type']) && P['fn' + j + 'shield'] > 0.001) || (Math.round(P.flcount) > 0 && P.flshield > 0.001 && P.flforce !== 'part');
  const II_shem = (P, FTs) => P.shember > 0.001 && (+P.pmode === 6 || FTs.includes('part') || P.flforce === 'part' || fnShield(P));
  function features(P) {
    const a = S.shp.t >= 1 ? S.shp.b : S.shp.a, b = S.shp.b, has = (id) => a === id || b === id || +P.shape === id;
    const nL = Math.round(P.flcount), FTs = [1, 2, 3, 4].map((j) => P['fn' + j + 'type']), nV = FTs.includes('vortex') ? 1 : 0;
    const fld = +P.shape === 13, lane = P.lines > 0.001 && P.pin < 0.999 && !fld;
    const vol = P.fill > 0.001 && P.pin < 0.999 && P.lines < 0.999, flow = P.pin < 0.999 && P.fill < 0.999 && P.lines < 0.999;
    const relief = !fld && (P.lheight > 0.001 || P.swell > 0.001 || Math.abs(P.rise) > 0.001);
    const boltOn = P.bmode !== 'off' || bolt.t >= 0 || prevBolt.t >= 0 || P.bcrackle > 0.001;
    const sim = {
      blobs: has(4), disc: has(5), funnel: has(6), ring: has(7), ink: has(12), melt: P.melt > 0.001,
      deform: Math.abs(P.twist) > 0.001 || Math.abs(P.bend) > 0.001 || Math.abs(P.stretch) > 0.001 || Math.abs(P.taper) > 0.001,
      warp: P.warp > 0.001, breath: P.breath > 0.001, wind: P.wind > 0.001, hollow: P.hollow > 0.001,
      outPart: P.nouter > 0.001 ? ({ pinned: 1, flowing: 2 }[P.noparts] || 0) : 0, incoat: +P.inner > 0 ? ({ flowing: 1, pinned: 2 }[P.incoat] || 0) : 0,
      pinA: P.pin > 0.001 || (P.nouter > 0.001 && P.noparts === 'pinned') || (+P.inner > 0 && P.incoat === 'pinned'),
      flowA: flow || (!fld && P.nouter > 0.001 && P.noparts === 'flowing') || (!fld && +P.inner > 0 && P.incoat === 'flowing'), pinvol: P.pin > 0.001 && P.pinvol > 0.001 && +P.shape !== 13, nulls: nullsOn(P), fshield: fnShield(P), nk: nullKinds(P), field: +P.shape === 13,
      style: flow && !fld ? +P.fstyle : 0, cling: flow && !fld && P.cling * (1 - 0.85 * P.loosen) < 0.999, vort: (flow || vol || lane) && nV > 0, tornado: flow && !fld && nV > 0 && P.fnvheight > 0.001,
      lightpull: false,
      lane, ltrace: lane && P.lnfrom === 'traced', ltan: lane && P.lnfrom !== 'traced', lemit: lane && ((P.lnemit && P.lnemit !== 'off') || P.lnfrom === 'flow'), lthread: lane && P.lnthread > 0.001, lmote: Math.round(P.lnmotes) > 0,
      free: flow && !fld && (P.surfmode !== 'flow' || (P.nouter > 0.001 && P.outmode !== 'flow') || (P.popb > 0.001 && P.popact !== 'same')),
      bAct: flow && !fld && P.popb > 0.001 ? ({ smoke: 1, swarm: 2 }[P.popact] || 0) : 0,
      popsx: P.popb > 0.001 && (P.poprel === 'avoid' || P.poprel === 'hunt') && (P.fill < 0.999 || P.pin > 0.001),
      crowd: P.pin > 0.001 && +P.crowd > 0.001,
      even: flow && !fld && P.surfmode === 'flow' && P.life > 3.0 && P.immeven > 0.001,
      fsS: flow ? ({ flow: 0, smoke: 1, swarm: 2 }[P.surfmode] || 0) : 0, fsO: flow && P.nouter > 0.001 ? ({ flow: 0, smoke: 1, swarm: 2 }[P.outmode] || 0) : 0,
      vol, vmode: vol ? ((P.popb > 0.001 && P.popact !== 'same' && P.popact !== P.inmode) ? 2 : P.inmode === 'swarm' ? 1 : 0) : 0, pops: P.popb > 0.001, heat: P.heat > 0.001 || P.heatpulse > 0.001,
      jets: FTs.includes('jet'), lines: P.flline !== 'off' && nL + nullLights(P) > 1 && Math.abs(P.fllinepull) > 0.001,
      relief, layers: relief ? Math.round(P.layers) : 1, rwarp: relief && P.lwarp > 0.001, tmix: relief && P.tmix > 0.001, peaky: relief && P.peaky > 0.001,
      regions: relief && P.regions > 0.001, landmarks: relief && P.landmarks > 0.001,
      columns: !fld && P.columns > 0.001, colride: !fld && P.columns > 0.001 && (P.colride || 'flow') === 'flow' && P.lmode !== 'pinned', crust: !fld && P.spike > 0.001,
      lens: FTs.includes('lens') || (P.flforce === 'lens' && Math.round(P.flcount) > 0), obst: flow && !fld && FTs.includes('void'), rimcur: flow && !fld && P.currim === 'on', emit: P.emcount > 0.005, bolt: boltOn,
      tendril: Math.round(P.tncount) > 0, inner: +P.inner > 0,
      cloud: fld, veil: !fld && P.cldveil > 0.001, wt: P.weight > 0.001, air: P.air > 0.001 || (P.flair > 0.001 && P.efair !== 'off'), airsim: P.flair > 0.001 && P.efair !== 'off', shield: +P.pmode === 6, shem: II_shem(P, FTs),
      jump: P.ftmode === 'jump' && !reduceMotion, pwall: !!P.__pwall, emitM: flow && !fld && P.femit === 1, emitAir: flow && !fld && P.femit === 1 && P.flair > 0.001 && P.efair !== 'off', emitPuff: flow && !fld && P.femit === 1 && P.fempuff === 'on' && (P.flair > 0.001 || P.smoke > 0.001), flow3d: flow && !fld ? ((P.f3roll > 0.001 ? 1 : 0) | (Math.abs(P.f3shear) > 0.001 ? 2 : 0)) : 0,
    };
    const shade = { ofree: P.nouter > 0.001 && P.outmode !== 'flow', smk: P.smoke > 0.001 && P.smcast > 0.001, sdepth: P.shadow > 0.001 && !!globalThis.__IIsolids, glint: P.glint > 0.001, shem: II_shem(P, FTs), emitM: flow && !fld && P.femit === 1, field: fld, lane: lane || Math.round(P.lnmotes) > 0 || P.emcount > 0.005, bolt: boltOn, tendril: Math.round(P.tncount) > 0, inner: +P.inner > 0, shadow: P.shadow > 0.001, lights: nL + nullLights(P) > 0, nullemb: nullsOn(P) && ([1, 2, 3, 4].some((j) => P['fn' + j + 'type'] !== 'off' && (P['fn' + j + 'ember'] > 0.001 || P['fn' + j + 'boost'] > 0.001 || P['fn' + j + 'spark'] > 0.001)) || (P.flforce !== 'off' && (P.flfember > 0.001 || P.flfboost > 0.001 || P.flfspark > 0.001))), lgrid: lgOn(P), sqz: P.lmode !== 'lines' && P.lnedge > 0.001 && [1, 2, 3, 4].some((j) => P['fn' + j + 'type'] === 'void'), bounce: lgOn(P) && (P.lgbounce > 0.001 || popCast(P)), scat: P.scatter > 0.001, sky: P.skyamt > 0.001, core: P.coreI > 0.001, embers: P.embers > 0.001 && P.embglow > 0.001, lines: P.flline !== 'off' && nL + nullLights(P) > 1 && P.fllineglow > 0.001, iri: P.iri > 0.001, spd: P.spdglow > 0.001 || (P.iri > 0.001 && P.spdiri > 0.001), spark: P.sparkle > 0.001,
      motion: P.rgbsplit > 0.001 || P.streak > 0.001 || live(S.G.brk) ? 1 : 0, hollow: P.hollow > 0.001 };
    return { sim, shade };
  }
  const keyOf = (o) => Object.keys(o).map((k) => k + ':' + (+o[k])).join(',');

  /* ------------------------------------------------------------ per-frame update --------- */
  function update(env) {
    const P = env.P, U = UNI, dt = env.dt, rawDt = env.rawDt, beats = env.beats;
    const R = P.size, ms = P.mspeed, sdt = env.paused ? 0 : Math.min(rawDt, 0.25) * ms;
    // JUMP on the beat: each kick fast-forwards the flowing, smoke and swarm particles through Travel seconds of their own
    // motion, packed into Move time along the Ease curve; between kicks their time stands (almost) still
    S.jumpJ = 1;
    if (P.ftmode === 'jump' && !reduceMotion) {
      const n = Math.floor(beats / +P.ftevery), T = Math.max(0.02, P.ftjtime), k = P.ftjease;
      const E = (u) => { u = Math.max(0, Math.min(1, u)); return k === 'snap' ? (u > 0 ? 1 : 0) : k === 'linear' ? u : k === 'in' ? u * u * u : k === 'smooth' ? u * u * (3 - 2 * u) : 1 - Math.pow(1 - u, 3); };
      let t0 = S.jumpT || 0;
      if (S.jumpK !== n) { if (P.ftjseed === 'on' && S.jumpK != null) S.seed = [Math.random() * 50, Math.random() * 50, Math.random() * 50]; S.jumpK = n; t0 = 0; }
      S.jumpT = t0 + sdt;
      S.jumpJ = sdt > 0 ? P.ftjtravel * (E(S.jumpT / T) - E(t0 / T)) / sdt + P.ftjrest * 0.5 : 0;
    } else S.jumpK = null;
    U.v4('sJump', 0, S.jumpJ, P.ftjvary || 0, 0);
    // one burst and one ripple for everything: lines read the same controls, in Slipstream's units
    const LB = { str: 0.35 * P.bpow, speed: 1.6, life: 2.2, rh: P.rh * 1.67, rlen: P.rw * 2.27, rsp: P.rs * 0.75, rlife: 5, rglow: P.rglow * 2.5 };
    const out = { steps: [], blend: P.blend === 'add' ? 'add' : 'over', splitRad: 0 };

    /* settling after a new relief: 0 just after it, 1 once settled. Until then things move faster and look crisper. */
    let st = 1;
    if (S.settleT0 !== null) { const u = Math.min(1, (S.realT - S.settleT0) / P.settletime); st = smooth01(u); if (u >= 1) S.settleT0 = null; }
    const unsettled = P.settle * (1 - st), calm = 1 - unsettled;

    /* one camera: it orbits the subject; the subject can also turn on its own axis */
    const fov = P.cfov * Math.PI / 180, fit = Math.max(1, 0.95 / env.aspect);
    const camDist0 = 6.82 * fit * env.viewZ * Math.tan(16 * Math.PI / 180) / Math.tan(fov / 2) / P.zoom;
    /* a scripted move from this pose to an end pose, a slow sway, and a lean toward the pointer */
    if (!env.paused) S.camT = (S.camT || 0) + Math.min(rawDt, 0.25);
    let mv = 0;
    if (P.cmove > 0.01) { let k = (S.camT || 0) / P.cmove; k = P.cmping === 'on' ? 1 - Math.abs(1 - (k % 2)) : Math.min(1, k); mv = k * k * k * (k * (k * 6 - 15) + 10); }
    const mixP = (a, b) => a + (b - a) * mv, rad = Math.PI / 180, ptrN = env.pointer && env.pointer.hover ? env.pointer.ndc : [0, 0];
    { const k = Math.min(1, Math.min(rawDt, 0.25) * 2.5); S.camX = (S.camX || 0) + (ptrN[0] * 0.5 - (S.camX || 0)) * k; S.camY = (S.camY || 0) + (-ptrN[1] * 0.5 - (S.camY || 0)) * k; }
    const cclk = S.camT || 0;
    const az = mixP(P.corbit, P.cmorbit) * rad + Math.sin(cclk * 0.11) * P.csway * 0.2 + S.camX * P.cpar * 0.7;
    const ce = Math.max(-1.55, Math.min(1.55, mixP(P.celev, P.cmelev) * rad + Math.sin(cclk * 0.077 + 1) * P.csway * 0.11 - S.camY * P.cpar * 0.5));
    const camDist = mixP(camDist0, camDist0 * P.zoom / P.cmzoom);
    const sheetCam = P.caxis === 'sheet';        // Slipstream's camera: it swings round the axis across the sheet, and the far edge of the sheet is up
    const pch = Math.max(-1.45, Math.min(1.45, ce - Math.PI / 2));
    const camDir = sheetCam ? [Math.sin(az) * Math.cos(pch), Math.cos(az) * Math.cos(pch), -Math.sin(pch)] : [Math.sin(az) * Math.cos(ce), Math.sin(ce), Math.cos(az) * Math.cos(ce)];
    const camRight = [Math.cos(az), 0, -Math.sin(az)], camUp = V.cross(camDir, camRight);
    const fwd = [-Math.sin(az), 0, -Math.cos(az)];
    const target = V.mad(V.mad(V.mad([+P.ctx || 0, +P.cty || 0, +P.ctz || 0], camRight, P.cpanx || 0), [0, 1, 0], P.cpany || 0), fwd, -(P.cpanz || 0));   // the target: a point in the scene the camera looks at and orbits round
    S.camBase = camDist0 * P.zoom; S.camFov = fov;   // (the distance at zoom 1, for the panel's camera position)
    S.camPos = V.mad(target, camDir, camDist);
    let view = M4.lookAt(S.camPos, target, sheetCam ? [0, 0, -1] : [0, 1, 0]);
    { const kf = 1 - Math.exp(-Math.min(rawDt, 0.25) * 6), C = S.camV || (S.camV = { ok: false, y: 0, p: 0, d: 0, vy: 0, vp: 0, vd: 0 }), du = camDist / (Tracer.ZK * P.size);
      if (C.ok && rawDt > 0) { C.vy += ((az - C.y) / rawDt - C.vy) * kf; C.vp += ((ce - C.p) / rawDt - C.vp) * kf; C.vd += ((du - C.d) / rawDt - C.vd) * kf; }
      C.y = az; C.p = ce; C.d = du; C.ok = true; }
    if (Math.abs(P.croll) > 0.01) view = M4.mul(M4.rotZ(-P.croll * Math.PI / 180), view);
    S.view = view;
    S.proj = M4.persp(fov, env.aspect, 0.05, 100, 2 * env.viewX / env.W, -2 * env.viewY / env.H);
    if (!env.paused) S.rotY += dt * 0.05 * P.spin * ms;
    if (env.master) { const MS = env.master; S.view = view = MS.view; S.proj = MS.proj; S.camPos = MS.camPos; S.rotY = MS.rotY;   // one camera and one turn for every emitter
      S.seed = MS.seed; if (!S.flowSync) { S.flowT = MS.flowT; S.volT = MS.volT; S.flowSync = true; } }   // and one flow: emitters with the same flow settings move as one current
    S.model = M4.rotY(S.rotY);
    { const o = env.off || [0, 0, 0], w = M4.dir(S.model, o); S.model[12] = w[0]; S.model[13] = w[1]; S.model[14] = w[2]; U.v4('eOff', o[0], o[1], o[2], env.master ? 1 : 0);   // where this emitter sits
      const rt = env.rot || [0, 0, 0]; S.eR = M4.euler(rt[0], rt[1], rt[2]); S.eo = o.slice(); S.modelE = M4.mul(S.model, S.eR); U.m4('eRot', S.eR); }   // and how it is turned (S.model stays the scene's frame)
    const viewUp = [view[1], view[5], view[9]], viewRight = [view[0], view[4], view[8]];

    if (!S.started) { S.started = true; S.shp = { a: +P.shape, b: +P.shape, t: 1 }; }      // the first frame starts on its shape, with no morph
    if (!env.paused) {
      /* shape morph (held until a kernel that knows both shapes is ready) */
      if (+P.shape !== S.shp.b) { S.shp.a = S.shp.t >= 0.5 ? S.shp.b : S.shp.a; S.shp.b = +P.shape; S.shp.t = 0; }
      else if (S.shp.t >= 1) S.shp.a = S.shp.b;
      if (S.shp.t < 1 && env.ready) S.shp.t = Math.min(1, S.shp.t + dt / Math.max(0.05, P.morph));
      /* events: burst, ripples, collapse / spread */
      const edt = dt * ms;
      S.burstAge += edt; S.burst[3] = S.burstAge < 3 ? Math.exp(-S.burstAge * 4) : 0;
      S.ripples.forEach((r) => { if (r[3] >= 0) { r[3] += edt; if (r[3] * P.rs > 3.6 * R) r[3] = -1; } });
      if (P.rauto > 0 && Math.random() < P.rauto * edt) triggerRipple();
      if (P.bauto > 0 && Math.random() < P.bauto * edt) { const at = visiblePoint(1.2); triggerBurst(at, 1); if (P.lines > 0.001) shockwave(at); }
      S.linesOn = P.lines > 0.001 && P.pin < 0.999;
      const G = S.gather, rate = +P.gauto;
      if (rate > 0) { const bar = Math.floor(beats / (4 * rate));
        if (G.lastBar !== null && bar !== G.lastBar) triggerGather(P.gtype === 'alt' ? (G.alt = 3 - G.alt) : (P.gtype === 'spread' ? 2 : 1));
        G.lastBar = bar; } else G.lastBar = null;
      G.e = 0;
      if (G.t >= 0) { G.t += edt; const A = 0.35, H = P.ghold, Rl = 0.8, t = G.t;
        if (t < A) G.e = smooth01(t / A); else if (t < A + H) G.e = 1; else if (t < A + H + Rl) G.e = 1 - smooth01((t - A - H) / Rl); else G.t = -1; }
    }
    S.sh = [S.shp.t >= 1 ? S.shp.b : S.shp.a, S.shp.b, S.shp.t >= 1 ? 0 : smooth01(S.shp.t), R + S.breathPulse];

    /* living shapes and deformers */
    S.shT += sdt * P.shspeed; S.warpT += sdt * P.warpspeed; S.shapeT = S.shT;
    S.nB = Math.round(P.mbcount); const br = Math.cbrt(4 / S.nB);
    for (let i = 0; i < 6; i++) { const b = S.balls[i], t = S.shT;
      S.blob[i] = [0.5 * R * Math.sin(t * b.f[0] + b.ph[0]), 0.5 * R * Math.sin(t * b.f[1] + b.ph[1]), 0.5 * R * Math.sin(t * b.f[2] + b.ph[2]), R * (0.42 + 0.16 * b.r) * br];
      U.a4('sBlob', i, ...S.blob[i]); }
    S.down = M4.dirT(S.eR, M4.dirT(S.model, V.mul(viewUp, -1)));
    S.def = [P.twist, P.bend, P.stretch, P.taper];
    /* the box's own sizes, and a shape inside the shape */
    S.box = [P.bw / 1.5, P.bh / 1.5, P.bd / 1.5]; U.v4('sBox', S.box[0], S.box[1], S.box[2], 0);
    { /* the open field is the Cloud (shape 13): an oval of veils, thin from front to back */
      S.fieldB = [P.cldw * R, P.cldh * R, P.cldd * R]; S.fieldOn = +P.shape === 13;
      U.v4('fieldB', S.fieldB[0], S.fieldB[1], S.fieldB[2], 0.18);
      U.v4('fieldP', 0, 1, 0, 0);
      S.fieldCurl = 1;                                // (the wind itself is the one wind: set below, once the view is known)
      U.v4('cld', S.fieldOn ? 1 : 0, P.cldsharp, P.cldscale, P.cldwarp); U.v4('cld2', P.cldfloor, P.clddeep, 0, P.clddeepsz); U.v4('cld3', P.cldveil, P.cldseed, 0, 0);
      U.v4('wt', P.weight, P.sizemix, 0, 0); U.v4('drift', P.air, P.airdrift, P.airscale, P.airdrag); U.v4('eFl', P.flair > 0.001 && P.efair !== 'off' ? P.flair : 0, P.smoke > 0.001 && P.efsmoke !== 'off' ? 1 : 0, P.efair !== 'off' && P.flstir > 0.001 ? 1 : 0, P.smmove);
      U.v4('shld', P.shfirm, P.shcush, P.shcore, P.shswirl); U.v4('shld2', P.shwake, P.shember, P.shreach, P.shglow);
      U.v4('glint', P.glint, P.glintsharp, P.glintspin, P.glintdark);
      U.v4('sol', Math.min(16384, Math.round(+P.solcount || 0)), P.solsize, P.solspread, P.solbig);
      U.v4('sol2', { mixed: 0, graphite: 1, chalk: 2, pearl: 3, metal: 4, glass: 5, chrome: 6, ceramic: 7, velvet: 8, all: 9, black: 10 }[P.solmat] || 0, P.solgloss, P.solspin, P.solgrip); U.v4('sol3', P.solspring, P.solinside, P.solweight, P.solrefl);
      U.v4('sol4', P.solglow, P.solgshare, P.solgrate, P.solglen); U.v3('sol5', hexRGB(P.solgCol), P.solgcast); U.v3('sol6', hexRGB(P.solCol), 0); U.v4('sol7', { flow: 1, drift: 2, own: 3 }[P.solmove] || 0, P.solmspeed ?? 1, P.solmrange ?? 1, P.solfollow ?? 1);
    }
    { const kind = +P.inner; S.innerT += sdt * P.inspeed;
      const ip = P.inmove === 'orbit' ? [Math.cos(S.innerT) * 0.34 * R, 0, Math.sin(S.innerT) * 0.34 * R] : P.inmove === 'bob' ? [0, Math.sin(S.innerT) * 0.4 * R, 0] : [0, 0, 0];
      S.inner = [ip[0], ip[1], ip[2], kind, P.insize * R]; U.v4('sInner', ip[0], ip[1], ip[2], P.insize * R); U.v4('sInner2', kind, 0, 0, 0); U.v4('inCoat', kind > 0 ? ({ flowing: 1, pinned: 2 }[P.incoat] || 0) : 0, P.incoatn, 0, 0); }
    /* tendrils: each rooted at a slowly wandering point, reaching out along the normal and swaying */
    { const nT = Math.round(P.tncount), t = S.shT; S.noTen = true;
      for (let i = 0; i < nT; i++) {
        const T = S.tens[i];
        drift(T, 0.06 * P.shspeed * (0.5 + T.r), sdt, 0.6);
        const a = project(V.mul(T.dir, R * 1.6)), n = normalAt(a);
        let t1 = V.cross([0, 1, 0], n); if (V.dot(t1, t1) < 1e-4) t1 = V.cross([1, 0, 0], n); t1 = V.norm(t1); const t2 = V.cross(n, t1);
        T.g += (1 - T.g) * Math.min(1, sdt * 0.8);
        const L = P.tnlen * R * (0.6 + 0.4 * Math.sin(t * 0.4 + T.ph)) * T.g, w = P.tnthick * R, k = S.ten[i];
        k[0] = [...V.mad(a, n, -0.05 * R), w];
        k[1] = [...V.mad(V.mad(a, n, L * 0.5), t1, L * 0.18 * Math.sin(t * 0.9 + T.ph)), w * 0.7];
        k[2] = [...V.mad(V.mad(V.mad(a, n, L), t1, L * 0.3 * Math.sin(t * 0.7 + T.ph * 2)), t2, L * 0.25 * Math.cos(t * 0.6 + T.ph)), w * 0.3];
        for (let j = 0; j < 3; j++) U.a4('sTen', i * 3 + j, ...k[j]);
      }
      for (let i = nT; i < 8; i++) S.tens[i].g = 0;
      S.noTen = false; S.nTen = nT; U.v4('sTenP', nT, 0, 0, 0); }
    /* obstacles the flow parts round, and the rim current */
    { const c = V.norm(camLocal()); U.v4('sCur', c[0], c[1], c[2], P.currim === 'on' ? P.curspeed : 0); U.v4('sCurP', Math.max(0.02, P.curw * R), 0, 0, 0); }
    const wA = P.warp * 0.25 * R, wF = P.warpsize / Math.max(R, 0.3);
    S.warp = [wA, wF, S.warpT, P.melt];
    S.safe = Math.max(0.3, 1 / (1 + Math.abs(P.twist) * 0.9 + Math.abs(P.bend) * 0.9 + wA * wF * 2.6 + Math.abs(P.taper) * 0.8 + P.melt * 0.8 + Math.max(0, -P.stretch) * 1.2));
    S.donut = P.dthick;
    S.disc = [P.dinner, P.dinflow, P.dswirl, P.dwell]; S.fun = [P.fthroat, 1.3, P.flen, P.fflare, P.fpos];
    U.v4('sDisc', ...S.disc); U.v4('sFun', P.fthroat, 1.3, P.flen, P.fflare); U.v4('sFun2', P.fpos, P.firis, P.firispos, P.firisw); U.v4('sFun3', P.fswirl, 0, 0, 0);
    const s = S.sh, mor = s[2] > 0.001, fa = s[0] > 9.5, fb = s[1] > 9.5;
    const fw = mor ? (fa ? 1 - s[2] : 0) + (fb ? s[2] : 0) : (fa ? 1 : 0);
    const ringW = mor ? (s[0] === 7 ? 1 - s[2] : 0) + (s[1] === 7 ? s[2] : 0) : (s[0] === 7 ? 1 : 0);

    /* breathing, crust, iridescence, wind */
    S.breathT += sdt * P.brspeed;
    S.breathPulse = P.brpulse > 0.001 ? P.brpulse * 0.07 * R * (0.5 - 0.5 * Math.cos(Math.PI * 2 * beats / 4)) : 0;
    S.breath = [P.breath * 0.18 * R, P.brfreq / Math.max(R, 0.3), S.breathT];
    {
      const mo = P.spikemotion, pl = P.spikepulse; let H = P.spike * 0.45 * R;
      if (mo === 'pulse') { const fr = ((beats / +P.spikerate) % 1 + 1) % 1; H *= 1 - pl + pl * Math.min(1, fr / 0.04) * Math.exp(-Math.max(0, fr - 0.04) * 3.5); }
      S.spikeT += sdt * P.spikespeed * 3; S.spikeDT += sdt * P.spikedrift * 0.5;
      U.v4('sSpike', H, P.spikedens * R, P.spikesharp, +P.spikestyle);
      U.v4('sSpikeB', P.spikevar, P.spikecover, S.spikeDT, P.spikelean);
      U.v4('sSpikeC', mo === 'wave' ? 2 : mo === 'pop' ? 3 : 0, S.spikeT, pl, +P.spikedir);
      S.spikePS += ((S.hoverHit ? 1 : 0) - S.spikePS) * 0.12;
      if (S.hoverHit) { U.set1('sSpikeP', 0, S.hoverHit[0]); U.set1('sSpikeP', 1, S.hoverHit[1]); U.set1('sSpikeP', 2, S.hoverHit[2]); }
      U.set1('sSpikeP', 3, Math.max(0.05, P.prad * 1.6));
      U.v4('sSpikeD', P.spikemag, P.spike > 0.001 ? P.spikeglow : 0, S.spikePS, P.spiketilt * 1.1);
      U.v4('sSpikeE', P.spikescatter, P.spikepatch, P.spikepsize, P.spikesizev);
      U.v3('sSpikeCol', hexRGB(P.spikeCol));
    }
    S.iriT += sdt * P.irispeed; S.energyT += sdt;
    U.v4('sIri', P.iri, 0, P.iribands / Math.max(R, 0.3), P.irilight);
    U.v4('sIriD', 250 + 500 * P.irithick, 120 + 60 * P.irithick, S.iriT, 0);
    let tail = P.melt > 0.001 ? 1.2 * R : 0;
    if (P.wind > 0.001) {                           // a direction on screen, turned into the shape's own space
      const a = P.winddir * Math.PI / 180, wd = M4.dirT(S.model, V.norm(V.mad(V.mul(viewRight, Math.cos(a)), viewUp, Math.sin(a)))), t = S.energyT;
      const gust = Math.max(0.15, 1 + P.windgust * (0.6 * Math.sin(t * 1.3) + 0.35 * Math.sin(t * 3.7 + 1) + 0.25 * Math.sin(t * 0.53 + 2)));
      U.v3('sWind', wd, P.wind * gust); U.v4('sWindP', P.windpeel, P.windtail * R, P.windgust); tail = P.windtail * R;
      U.v4('fieldW', wd[0] * P.wind * gust * 0.3, wd[1] * P.wind * gust * 0.3, wd[2] * P.wind * gust * 0.3, S.fieldCurl);
    } else { U.v4('sWind', 0, 0, 0, 0); U.v4('fieldW', 0, 0, 0, S.fieldCurl); }

    /* floating lights */
    const nL = Math.round(P.flcount), vv = P.flvar;
    if (nL > 0) {
      if (P.flmove === 'cluster') drift(S.cluster, P.flspeed * 0.35, sdt, 2);
      const cam = camLocal();
      var dartGo = -2;                                // on the beat: -1 all of them go, i only light i
      if (P.flmove === 'dart' && P.fldart === 'beat') { const bt = Math.floor(beats / +P.fldevery); if (S.dartBeat !== null && bt !== S.dartBeat) dartGo = P.fldturn === 'turn' ? (S.dartTurn++ % Math.max(1, nL)) : -1; S.dartBeat = bt; }
      else S.dartBeat = null;
      for (let i = 0; i < nL; i++) {
        const L = S.fl[i], r = L.r, sp = P.flspeed * (1 + vv * (r[0] - 0.5) * 1.2);
        if (P.flmove === 'orbit') {                   // each round its own tipped orbit (tilt and squash from the panel)
          const tl = P.flptilt * Math.PI / 180, hd = r[3] * 6.2832, ax = [Math.sin(tl) * Math.cos(hd), Math.cos(tl), Math.sin(tl) * Math.sin(hd)];
          const e1 = V.norm(V.cross(ax, Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), e2 = V.cross(ax, e1);
          L.oang = (L.oang == null ? r[0] * 6.2832 : L.oang) + sp * 0.9 * sdt;
          L.dir = V.norm(V.add(V.mul(e1, Math.cos(L.oang)), V.mul(e2, Math.sin(L.oang) * (1 - P.flpell))));
        }
        else if (P.flmove === 'cluster') {
          L.off = V.mad(L.off, S.cluster.dir, -V.dot(L.off, S.cluster.dir));
          if (V.dot(L.off, L.off) < 1e-6) L.off = V.rand();
          L.off = V.rot(V.norm(L.off), S.cluster.dir, sp * 0.6 * sdt);
          L.dir = V.norm(V.mad(S.cluster.dir, L.off, 0.25 + 0.3 * r[1]));
        } else if (P.flmove === 'dart') {             // holds still, then darts somewhere new: after its own rest, or on the beat
          const go = () => { L.dFrom = (L.edir || L.dir).slice(); L.dir = V.norm(V.mad(L.dir, V.rand(), 1.2)); L.mt = 0; };
          if (P.fldart === 'beat') { if (dartGo === -1 || dartGo === i) go(); }
          else { L.dartT = (L.dartT || 0) - sdt * Math.max(sp, 0.05);
            if (L.dartT <= 0) { go(); L.dartT = 0.25 + 1.1 * Math.random(); } }
          if (!L.dFrom) { L.dFrom = L.dir.slice(); L.mt = 9; }
          L.mt += sdt; const e = easeK(P.flease, L.mt / Math.max(0.05, P.fletime));
          L.edir = V.norm(V.add(L.dFrom, V.mul(V.sub(L.dir, L.dFrom), e)));
        } else { drift(L, sp * 0.6 * (1 + P.flrough * 0.8), sdt, 3 + 30 * P.flrough);   // rough: the wandering axis jerks about, and the light with it
          if (P.flrough > 0.001) L.dir = V.norm(V.mad(L.dir, V.rand(), P.flrough * sdt * 1.8 * Math.max(sp, 0.2))); }
        let place = P.flplace; if (place === 'mixed') place = P.nouter > 0.001 ? (r[4] < 0.25 ? 'inside' : r[4] < 0.5 ? 'surface' : r[4] < 0.75 ? 'outside' : 'outer') : r[4] < 0.34 ? 'inside' : r[4] < 0.67 ? 'surface' : 'outside';
        const sfc = project(V.mul(P.flmove === 'dart' && L.edir ? L.edir : L.dir, R * 1.6)), nn = normalAt(sfc), jit = 0.5 + vv * (r[1] - 0.5);
        L.sp = sfc;
        const tg = place === 'inside' ? inward(sfc, nn, R * P.fldepth * (0.6 + 0.8 * jit)) : V.mad(sfc, nn, place === 'surface' ? R * (0.05 + 0.1 * jit) : place === 'outer' ? R * (P.nomin + (P.nomax - P.nomin) * jit) : R * (0.3 + 0.55 * jit));   // (outer: among the outer layer)
        if (!L.init) { L.obj = tg; L.init = true; L.gp = null; }
        else if (P.flglide > 0.001) L.obj = glideTo(L, tg, P.flglide, sdt);
        else { L.gp = null; L.obj = P.flmove === 'dart' ? tg : V.lerp(L.obj, tg, Math.min(1, sdt * 4)); }   // (a dart eases by its own curve)
        L.inside = sdfJS(L.obj) < 0;
        let I = P.flint * (1 + vv * (r[2] - 0.5) * 1.2);
        I *= 1 - P.fldrift * 0.85 * (0.5 + 0.5 * Math.sin(S.energyT * (0.3 + 0.5 * r[3]) + r[0] * 20));
        if (P.flflicker > 0.001) {
          if (Math.random() < P.flflicker * sdt * 4) L.drop = 1;
          L.drop *= Math.exp(-sdt * 14);
          const ph = r[3] * 30, n = 0.5 + 0.5 * (0.5 * Math.sin(S.energyT * 13.1 + ph) + 0.3 * Math.sin(S.energyT * 23.7 + ph * 2) + 0.2 * Math.sin(S.energyT * 7.3 + ph * 3));
          I *= Math.max(0, 1 - P.flflicker * (0.55 * (1 - n) + 0.45 * L.drop));
        }
        // strobe: each light flashes and dies away, at random or on the beat. Its own strobe first; else the main strobe, when it flashes these too
        const own = P.flstrobe && P.flstrobe !== 'off', smode = own ? P.flstrobe : (P.lstrobe !== 'off' && P.lstarget !== 'key' ? P.lstrobe : 'off');
        if (!reduceMotion && smode !== 'off') {
          const rate = own ? P.flsrate : P.lsrate, every = +(own ? P.flsevery : P.lsevery), dk = own ? 3.6 / Math.max(0.03, P.flslen) : 12, rz = (own ? P.flsrand : P.lsrand) || 0;
          if (smode === 'free') { L.sAge = (L.sAge == null ? 9 : L.sAge) + sdt;
            if (L.sAge > (L.sWait || 0)) { L.sAge = 0; L.sWait = -Math.log(1 - Math.random() * 0.999) / Math.max(0.05, rate); L.sAmp = 1 - rz * 0.7 * Math.random(); L.sLen = 1 + rz * (Math.random() * 2 - 1) * 0.6; }
            I *= Math.exp(-L.sAge * dk * 1.33 / (L.sLen || 1)) * (L.sAmp == null ? 1 : L.sAmp); }
          else {   // on the beat; randomness makes each light's flashes come late, vary in strength and length, and sometimes skip
            const x = beats / every + Math.floor(r[3] * 4) / 4 * P.flsstag, n = Math.floor(x), f = x - n, h = (k) => { const y = Math.sin(n * 12.9898 + i * 39.346 + k * 78.233) * 43758.5453; return y - Math.floor(y); };
            const d = rz * h(1) * 0.5, skip = h(2) < rz * 0.45, fa = skip ? f + 1 : f >= d ? f - d : f + 1;
            I *= Math.exp(-fa * dk * 0.75 * (own ? every : 1) / (1 + rz * (h(3) * 2 - 1) * 0.6)) * (1 - rz * 0.6 * h(4)); }
        }
        L.I = Math.max(0, I);
        let occ = L.inside; const toCam = V.sub(cam, L.obj), dist = V.len(toCam), dv = V.mul(toCam, 1 / dist);
        for (let k = 0, t = 0.03 * R; !occ && k < 40 && t < dist; k++) { const d = sdfJS(V.mad(L.obj, dv, t)); if (d < -0.002) occ = true; t += Math.max(Math.abs(d), 0.02 * R); }
        L.occ += ((occ ? Math.max(0.25, P.fill * (1 - P.pin)) : 1) - L.occ) * Math.min(1, sdt * 10);   // a shape filled from inside is see-through
        L.col = P.flcolmode === 'random' ? hsl(L.hue, 0.85, 0.6) : P.flcolmode === 'gradient' ? V.lerp(hexRGB(P.fl1), hexRGB(P.fl2), nL > 1 ? i / (nL - 1) : 0) : P.flcolmode === 'palette' ? V.lerp(hexRGB(P.fl1), hexRGB(P.fl2), (i % 2) * (1 - vv) + r[1] * vv) : hexRGB(P.fl1);
      }
    }
    for (let i = nL; i < 8; i++) S.fl[i].init = false;

    /* on lines: lanes, turbulence, voids, pulses, threads, motes */
    const laneK = P.lnspeed * (P.lnfrom === 'traced' ? 0.05 / (TRACE_W * P.lnlen) : 0.08);   // how far the lanes' clock runs in a second
    { const M = env.master || S, kt = M.realT - M.kickT0, fall = Math.max(0.03, +P.lnsurgefall || 0.4);   // tempo surge: the kick hurls the flow on, then it coasts back
      const surge = (+P.lnsurge || 0) > 0.001 && M.kickT0 > -1e8 && kt >= 0 && kt < fall * 8 && !reduceMotion ? P.lnsurge * (1 - Math.pow(1 - Math.min(1, kt / 0.03), 2)) * Math.exp(-Math.max(0, kt - 0.03) / fall) : 0;
      S.tideT = (S.tideT || 0) + sdt;                  // tide: the flow slows, turns and comes back
      const tide = (+P.lntide || 0) > 0.001 ? 1 - P.lntide + P.lntide * Math.cos(Math.PI * 2 * S.tideT / Math.max(0.5, +P.lntideper || 8)) : 1;
      const lt0 = S.laneT; S.laneT += sdt * laneK * tide * (1 + surge);
      { const em = P.lnemit || 'off', flowL = P.lnfrom === 'flow', every = Math.max(0.25, +P.lneevery || 1), bi = Math.floor(beats / every);   // emitted onto the lines, and flow lines
        S.lnET = (S.lnET || 0) + sdt; if (S.lnBI !== bi) { S.lnBI = bi; S.lnB0 = S.lnET; }
        const md = em === 'steady' ? 1 : em === 'beat' ? 2 : em === 'both' ? 3 : flowL ? 4 : 0;
        U.v4('lEmit', md, Math.max(0.05, +P.lnelife || 4), +P.lnerate || 0.6, P.lneborn === 'any' ? 1 : 0);
        U.v4('lEmit2', S.laneT - lt0, +P.lnefade || 0.15, +P.lneaccel || 0, +P.lneburst || 0.3);
        if (em === 'build') {                          // build-up: each wave is a block of the pool; the waves' release times kept for the GPU
          const M = Math.max(2, Math.min(64, Math.round(1 / Math.max(0.016, +P.lneburst || 0.1))));
          if (!S.emW || S.emW.M !== M || S.emW.n !== env.count) S.emW = { M, n: env.count, K: 0, T: new Float32Array(64), bi: null, tAcc: 0 };
          const W = S.emW; let fire = false;
          if (P.lnewhen === 'rate') { W.tAcc += sdt * Math.max(0.01, +P.lnewrate || 1); if (W.K === 0 || W.tAcc >= 1) { W.tAcc = W.K === 0 ? 0 : W.tAcc % 1; fire = true; } }
          else { if (W.bi !== bi) { W.bi = bi; fire = true; } }
          if (fire && !env.paused) { W.T[W.K % 64] = S.lnET; W.K++; if (W.K > 64 * 4096) W.K -= 64 * 2048; }
          for (let q = 0; q < 16; q++) U.a4('lEmT', q, W.T[q * 4], W.T[q * 4 + 1], W.T[q * 4 + 2], W.T[q * 4 + 3]);
          U.v4('lEmit', 5, Math.max(0.05, +P.lnelife || 4), 1, P.lnetip === 'fade' ? 0 : 1);
          U.v4('lEmit3', S.lnET, W.K, M, 0);
        } else U.v4('lEmit3', S.lnET, S.lnET - (S.lnB0 || 0), (S.lnBI || 0) % 4096, 0);
        S.lvT = (S.lvT || 0) + sdt;
        U.v4('lLineV', +P.lnlinevar || 0, +P.lnlinedrift || 0, +P.lnetipslow || 0, S.lvT);
        U.v4('lFount', P.lnfrom === 'fountain' ? 1 : 0, P.lnfh == null ? 1.6 : +P.lnfh, (P.lnfspread == null ? 70 : +P.lnfspread) * Math.PI / 180, P.lnfcurl == null ? 1 : +P.lnfcurl);
        U.v4('lFount2', Math.max(1, Math.round(P.lnfplumes == null ? 5 : +P.lnfplumes)), (P.lnfpw == null ? 30 : +P.lnfpw) * Math.PI / 180, P.lnfdepth == null ? 0.3 : +P.lnfdepth, P.lnfsway == null ? 0.5 : +P.lnfsway);
        S.lnEvoT = (S.lnEvoT || 0) + sdt * (P.lnevolve == null ? 1 : +P.lnevolve) * 6;
        U.v4('lFlowM', flowL ? 1 : 0, (+P.lnspeed || 1) * 0.35, S.lnEvoT, 0); }
      // stop and go: on the beat, or at its own rate (the beat's pace measured from the beat clock)
      if (S.lastBeats != null && sdt > 1e-4 && beats >= S.lastBeats) S.bps = (S.bps || 2) * 0.95 + Math.min(8, Math.max(0.2, (beats - S.lastBeats) / sdt)) * 0.05; S.bps = S.bps || 2; S.lastBeats = beats;
      const cyc = P.lnstopsync === 'beat' ? Math.max(0.25, +P.lnstopevery || 1) / S.bps : 1 / Math.max(0.05, +P.lnstoprate || 1);   // seconds a cycle lasts
      S.stopT = (S.stopT || 0) + sdt / cyc; const stT = P.lnstopsync === 'beat' ? beats / Math.max(0.25, +P.lnstopevery || 1) : S.stopT;
      U.v4('lStop', stT, (+P.lnstop || 0) > 0.001 && !reduceMotion ? laneK * tide * cyc : 0, 1 - 0.92 * (+P.lnstop || 0), +P.lnstopstag || 0);
      S.periT = (S.periT || 0) + sdt * (+P.lnperisp || 0) * 0.5;
      U.v4('lPeri', reduceMotion ? 0 : Math.min(0.95, +P.lnperi || 0), Math.round(+P.lnperin || 4), S.periT, +P.lnperistag || 0); } S.laneNT += sdt * P.lndrift * 0.12; S.lanePulse += sdt * P.lnpulsesp * 0.3;
    const traced = P.lnfrom === 'traced' && P.lines > 0.001 && P.pin < 0.999;
    if (traced) { const tr = Tracer.tick(P, sdt, env.engine); S.traceL = tr.L; U.v4('lTrace', 1, tr.L, tr.S, tr.clock); U.v4('lTrace2', TRACE_W, Tracer.ZK, 0, 0); }
    else U.v4('lTrace', 0, 1, 2, 0);
    U.v4('lLine', P.lines, traced ? S.traceL : Math.max(4, Math.round(P.lncount)), P.lnorder, P.lndepth);
    U.v4('lFlow', S.laneT, P.lnspeedv, P.lndir * Math.PI / 180, P.lnlen);
    U.v4('lTurb', P.lnturb, P.lnscale, P.lnbundle, S.laneNT); U.v4('lTurb2', P.lnwave, P.lnwscale, 0, P.lnlag);
    U.v4('lLag', P.lnlagv, P.lnwhip, P.lnscatter, P.lnwidth);
    U.v4('lLook', P.lnineq, P.lncontrast, P.lnclump, P.lnclumps); U.v4('lLook2', P.lntwinkle, P.lnedge, P.lnhi, P.lnlit);
    const lin = P.tone === 'film' ? (h) => hexRGB(h).map((v) => Math.pow(v, 2.2)) : hexRGB;      // film works in linear light
    U.a4('lCol', 0, ...lin(P.lnDeep), +P.lncolmode); U.a4('lCol', 1, ...lin(P.lnMid), P.lncon); U.a4('lCol', 2, ...lin(P.lnBright), P.lnoff + (S.lnClock || 0) * P.lncycle);
    U.v3('lSpark', lin(P.lnSpark), P.lnjit); U.v4('pCol', +P.pcolmode, 0, 0, 0);
    U.v4('lPulse', P.lnpulse, P.lnpulsen, S.lanePulse, P.lnpulsew); U.v4('lPulse2', P.lnpulsesync, P.lnpulsetint); U.v3('lPulseCol', lin(P.lnPulseCol));
    U.v4('lShed', P.lnshed, P.lnsheddist, P.lnshedwob, P.lnshedx);
    const nVd = Math.round(P.lvcount);
    for (let i = 0; i < 6; i++) {
      const X = S.voids[i];
      if (i >= nVd || traced) { X.init = false; U.a4('lVoid', i, 0, 0, 0, 0); continue; }     // (traced lines have their voids in the tracer's own field)
      drift(X, P.lvdrift * 0.25 * (0.6 + 0.8 * X.r), sdt, 1.5);
      const tg = +P.shape === 1 ? project([X.dir[0] * 1.1 * R, R, X.dir[2] * 1.1 * R]) : project(V.mul(X.dir, R * 1.6));   // on the sheet, voids keep to its top face
      if (!X.init) { X.pos = tg; X.init = true; } else X.pos = V.lerp(X.pos, tg, Math.min(1, sdt * 4));
      U.a4('lVoid', i, X.pos[0], X.pos[1], X.pos[2], P.lvsize * R * (1 + P.lvvar * (X.r - 0.5) * 1.4));
    }
    U.a4('lVoid', 6, 0, 0, 0, 0);
    S.lvPtr = (S.lvPtr || 0) + (((env.pointer.hover && !env.pointer.dragging) ? P.lvptr : 0) - (S.lvPtr || 0)) * (1 - Math.exp(-Math.min(rawDt, 0.25) * 4));   // the pointer's void opens and closes softly
    U.a4('lVoid', 7, 0, 0, 0, 0);
    U.v4('lPtr', S.ptr[0], S.ptr[1], S.ptr[2], S.lvPtr > 0.004 ? S.lvPtr * R : 0);
    { /* the lines' own clock, their drawing-in, and their bursts and ripples */
      const was = S.lnWas; S.lnWas = P.lines > 0.001;
      S.lnClock = (S.lnClock || 0) + sdt; if (S.lnWas && !was) S.lnT0 = S.lnClock;
      const since = S.lnClock - (S.lnT0 || 0), unit = Tracer.ZK * R;
      S.lnUnit = unit;
      U.v4('lRef', P.lnlit < 0.001 ? 1 : 0, unit, P.lnfog, P.lnintro > 0.01 ? 1 - Math.pow(1 - Math.min(1, since / P.lnintro), 1.6) : 1);
      U.v4('lRef2', camDist, P.psize, P.popac * 720000 / Math.max(1, env.count * (1 - P.pin) * P.lines), 0);
      U.v4('lBurstP', LB.str, LB.speed, LB.life, P.lnflash); U.v4('lRipP', LB.rh, LB.rlen, LB.rsp, LB.rlife); U.v4('lMisc', LB.rglow, S.lnClock, Math.max(0.05, (P.lnwave * 0.3 + P.lndepth) / Tracer.ZK + LB.rh), 0);
      const E = S.lnEv;
      for (let k = 0; k < 6; k++) {
        if (E && E.kind[k] && S.lnClock - E.t0[k] > (E.kind[k] === 1 ? Math.max(LB.life, LB.life * 1.6) : LB.rlife)) E.kind[k] = 0;
        if (E && E.kind[k]) { U.a4('lEv', k, E.p[k][0], E.p[k][1], E.p[k][2], E.t0[k]); U.a4('lEvK', k, E.kind[k], 0, 0, 0); } else U.a4('lEvK', k, 0, 0, 0, 0);
      }
    }
    const nOnLines = Math.max(1, env.count * (1 - P.pin) * P.lines);
    U.v4('lVoid2', P.lvplane === 'surface' ? 1 : 0, 0, 0, 0);
    U.v4('lVoidP', P.lvmode === 'lens' && P.lnfrom !== 'traced' ? Math.max(0.01, (+P.lvlens || 1) * 1.5) : 0, P.lvpush, P.lnthread > 0.001 ? Math.min(0.8, P.lnthreadn * 1000 / nOnLines) : 0, P.lnthreadreach * R);
    U.v4('lThread', P.lnthread, Math.round(P.lnthreadhop), Math.round(P.lnmotes), P.lnmoteop); U.v4('lMote', P.lnmotesize, P.lnmotedrift, P.lnflash, P.rglow);

    /* inside the shape: the grid, smoke, swarm, two kinds, heat */
    S.volT += sdt * (P.inmode === 'swarm' ? 1 : P.smkspeed) * S.jumpJ;
    const box = Math.max(1.45 * R * (1 + Math.max(0, P.stretch)) * Math.max(1, S.box[0], S.box[1], S.box[2]), S.fieldOn ? Math.max(...S.fieldB) * 1.03 : 0), nIn = Math.max(1, env.count * (1 - P.pin) * (1 - P.lines) * P.fill);
    U.v4('vGrid', box, GRID_N * GRID_N * GRID_N * 4.19 * R * R * R / (8 * box * box * box) / nIn, 1 / GRID_N, 3 * box / GRID_N);
    U.v4('vFill', P.fill, P.wallb, P.wallgrip, P.inform);
    { /* the free grid and bands: the surface and outer layer moving as smoke or a swarm */
      const bOv = P.popb > 0.001 && P.popact !== 'same', sFree = P.surfmode !== 'flow' || (P.life > 3.0 && P.immeven > 0.001) || bOv, oFree = P.nouter > 0.001 && (P.outmode !== 'flow' || bOv);
      const oLo = Math.min(P.nomin, P.nomax) * R, oHi0 = Math.max(P.nomin, P.nomax) * R, oMid = (oLo + oHi0) / 2, oHw = Math.max((oHi0 - oLo) / 2, 0.08 * R);
      const sHi = Math.max(0.03, P.fsthick) * R;
      U.v4('vFree', -0.03 * R, sHi, oMid - oHw, oMid + oHw);
      const box1 = 1.45 * R * (1 + Math.max(0, P.stretch)) * Math.max(1, S.box[0], S.box[1], S.box[2]) + (oFree ? oMid + oHw : sFree ? sHi : 0);
      const nBase = env.count * (1 - P.pin) * (1 - P.lines) * (1 - P.fill), nS = sFree ? nBase * (1 - P.nouter) : 0, nO = oFree ? nBase * P.nouter : 0;
      const cell = 2 * box1 / GRID_N, area = 4 * Math.PI * R * R;
      const vS = sFree ? area * Math.max(sHi + 0.03 * R, cell) : 0, vO = oFree ? 4 / 3 * Math.PI * (Math.pow(R + oMid + oHw, 3) - Math.pow(R + Math.max(0, oMid - oHw), 3)) : 0;
      const perCell = Math.max(1e-3, (nS + nO) / Math.max(1, (vS + vO) / (cell * cell * cell)));
      const kb = Math.max(box1, S.fieldOn ? Math.max(...S.fieldB) * 1.03 : 0, 1.45 * R * (1 + Math.max(0, P.stretch)) * Math.max(1, S.box[0], S.box[1], S.box[2]) + (P.nouter > 0.001 ? oMid + oHw : 0.15 * R));
      const cK = 2 * kb / GRID_N, nK = Math.max(1, env.count * (1 - (P.pin < 0.999 ? P.fill * (1 - P.pin) : 0)) * (1 - P.lines));
      const vK = S.fieldOn ? 8 * S.fieldB[0] * S.fieldB[1] * S.fieldB[2] * 0.35 : area * Math.max(1.5 * cK, P.nouter > 0.001 ? oMid + oHw : 0.06 * R);
      const crowdOn = P.pin > 0.001 && +P.crowd > 0.001, kb2 = crowdOn ? Math.max(kb, R * (1 + Math.min(+P.maxd || 0, 2)) * 1.05) : kb, cK2 = 2 * kb2 / GRID_N;   // (pushed grains travel up to Max distance: the grid reaches that far)
      const wK = 1 / Math.max(1e-3, nK / Math.max(1, vK / (cK2 * cK2 * cK2)));
      U.v4('vGrid2', box1, 1 / perCell, kb2, wK);
      { const nP = Math.max(1, env.count * P.pin), vP = P.pinvol > 0.001 ? 4.19 * R * R * R : area * 1.5 * cK2;
        U.v4('vCrowd', crowdOn ? +P.crowd : 0, 1 / (wK * Math.max(1e-3, nP / Math.max(1, vP / (cK2 * cK2 * cK2)))), 0, 0); }
    }
    if (P.fill > 0.001 && P.pin < 0.999) {            // which cells of the grid are inside the shape: all of them once, then an eighth a frame
      const N = GRID_N, all = S.maskAt < 0 || Math.abs(S.maskBox - box) > 1e-4, n0 = all ? 0 : S.maskAt, n1 = all ? N * N * N : n0 + N * N * N / 8, cell = 2 * box / N;
      for (let j = n0; j < n1; j++) { const c = j % (N * N * N), x = c % N, y = (c / N | 0) % N, z = c / (N * N) | 0;
        S.mask[c] = sdfJS([(x + 0.5) * cell - box, (y + 0.5) * cell - box, (z + 0.5) * cell - box]) < 0.4 * cell ? 1 : 0; }
      S.maskAt = n1 % (N * N * N); S.maskBox = box; out.mask = S.mask;
    } else S.maskAt = -1;
    U.v4('vSmoke', P.smkspeed, P.smkfollow, P.smkeven, P.smklift); U.v4('vSmoke2', P.smkscale, P.smkturb, P.smkwisp, S.volT);
    U.v4('vSwarm', P.fkspeed, P.fkalign, P.fkgather, P.fkwander); U.v4('vSwarm2', 0.3, P.fkvary, 0.3 + 9.7 * P.fkagile * P.fkagile); U.v4('vSwarm3', P.fkwall === 'bounce' ? 1 : 0, P.fkwallk ?? 1, 0, 0);
    U.v4('vAct', P.inmode === 'swarm' ? 1 : 0, (P.popact === 'same' ? P.inmode : P.popact) === 'swarm' ? 1 : 0, 0, 0);
    U.v4('vPop', P.popb, { ignore: 0, avoid: 1, hunt: 2, mix: 3 }[P.poprel] || 0, P.popspeed, P.popb > 0.001 ? P.popsize : 1); U.v3('vPopCol', hexRGB(P.popCol), P.poprelk); U.v4('vPop2', P.popb > 0.001 ? +P.popglow || 0 : 0, +P.popcast || 0, P.streakmax == null ? 26 : +P.streakmax, +P.formmass || 0); { const th = globalThis.__IIthin || [2, 0.08]; U.v4('vThin', th[0], th[1], 0, 0); }   // (a test can set __IIthin = [1, 0] to compare)
    U.v4('vHeat', P.heat, P.heatcool, P.heatlift, P.heatglow); U.v4('vHeat2', P.heatpulse, P.heattint); U.v3('vHotCol', hexRGB(P.embHot));
    U.v3('vFast', hexRGB(P.spdCol || '#ffd9a8'), 0); U.v4('vFastP', Math.max(0.02, P.fastat * R), +P.spdglow || 0, +P.spdcast || 0, P.iri > 0.001 ? +P.spdiri || 0 : 0);   // (y-w: speed glow, the light it casts, iridescence only when fast)
    U.v3('vShake', S.shakeDir, P.glowthru);

    /* flow extras: sources and sinks, the tempo */
    if (+P.fstyle === 3) for (let i = 0; i < 6; i++) { const Fp = S.flowPts[i]; drift(Fp, 0.05 * P.fwander, sdt, 0.8);
      const x = project(V.mul(Fp.dir, R * 1.6)); U.a4('sFlowPts', i, x[0], x[1], x[2], Fp.sign); }
    let m = 1;
    if (P.ftmode !== 'off') {
      const ph = beats / +P.ftevery, n = Math.floor(ph), fr = ph - n, a = P.ftamt;
      if (P.ftmode === 'reverse') { S.flowSign += ((n & 1 ? -1 : 1) - S.flowSign) * Math.min(1, sdt * 7); m = 1 + a * (S.flowSign - 1); }
      else if (P.ftmode === 'surge') m = 1 + a * 4 * Math.exp(-fr * +P.ftevery * 2.5);
      else if (P.ftmode === 'freeze') { S.flowSign += ((fr < 0.5 ? 1 : 0) - S.flowSign) * Math.min(1, sdt * 12); m = 1 - a * (1 - S.flowSign); }
    } else S.flowSign = 1;
    S.flowMul = m;


    /* pulses */
    if (!env.paused) {
      if (P.plmode === 'random') { if (Math.random() < P.plrate * sdt) triggerPulse(P); S.pulseBeat = null; }
      else if (P.plmode === 'beat') { const b = Math.floor(beats / +P.plevery); if (S.pulseBeat !== null && b !== S.pulseBeat) triggerPulse(P); S.pulseBeat = b; }
      else S.pulseBeat = null;
    }
    const plife = (Math.max(P.plfillt, P.plringt, P.plveint) * 4 + 0.5) + (P.pltype === 'impact' ? 4.2 / (P.plspeed * 2.5) : 0);
    let anyPulse = 0;
    S.pulses.forEach((pl, i) => {
      if (pl.w > -50) { pl.w += sdt; if (pl.w > plife) pl.w = -100; else anyPulse = 1; }
      U.a4('sPulseO', i, pl.o[0], pl.o[1], pl.o[2], pl.w); U.a4('sPulseN', i, pl.n[0], pl.n[1], pl.n[2], pl.k);
      U.data[U.map.sPulseD + i] = pl.d;
    });
    U.v4('sPulseV', P.plspeed * R * 2.5, P.plreach * R * 2.2, P.pltype === 'impact' ? 0 : P.plshock, P.pllift * 0.6);
    U.v4('sPulseZ', +P.please, P.pllead, anyPulse, 0);
    U.v4('sPulseE', P.plglow * P.plint, 0.45, P.plshade, P.plcrawl);
    U.v4('sPulseT', P.pltrail * P.plint, Math.max(0.02, P.pltlen * R), P.pltspan, P.pltsat);
    U.v4('sPulseA', P.plspeed * R * 2.5, Math.max(0.0005, P.plsoft * R * 0.6), P.plirr, P.plreach * R * 2.2);
    U.v4('sPulseB', P.plfillt, P.plringt, P.plveint, S.flowT);
    U.v4('sPulseC', P.plfill * P.plint, P.plring * P.plint, P.plvein * P.plint, P.pltint);
    U.v3('sPulseCol', hexRGB(P.pulseCol));

    /* pointer: hover tools, in real time */
    {
      const pdt = Math.min(rawDt, 0.25), ptr = env.pointer;
      const hoverActive = ptr.hover && !ptr.dragging, active = P.pmode > 0 && hoverActive;
      const hit = hoverActive ? pick(ptr.ndc, true) : null;
      S.hoverHit = hit;
      S.ptr[3] += ((active ? P.pstr : 0) - S.ptr[3]) * Math.min(1, pdt * 8);
      if (hoverActive) {
        const aim = hit || pick(ptr.ndc, false);
        // the pointer's place in the scene follows the cursor with a little ease, so holes and tools glide instead of snapping
        const p = S.lastPtr ? V.lerp(S.lastPtr, aim, 1 - Math.exp(-pdt * (2 + 58 * Math.pow(1 - P.pease, 2)))) : aim;
        if (S.lastPtr && pdt > 0) { let v = V.mul(V.sub(p, S.lastPtr), 1 / Math.max(pdt, 1 / 120)); const l = V.len(v); if (l > 4) v = V.mul(v, 4 / l); S.ptrV = V.lerp(S.ptrV, v, Math.min(1, pdt * 10)); }
        if (S.lastPtr) U.v4('sPtrP', S.lastPtr[0], S.lastPtr[1], S.lastPtr[2], 1); else U.v4('sPtrP', p[0], p[1], p[2], 0);   // (the shield sweeps from here)
        S.lastPtr = p; S.ptr[0] = p[0]; S.ptr[1] = p[1]; S.ptr[2] = p[2];
        S.ptrN = hit ? M4.dir(S.eR, normalAt(M4.dirT(S.eR, V.sub(hit, S.eo)))) : V.norm(p);
      } else { S.lastPtr = null; S.ptrV = V.mul(S.ptrV, 0.9); U.v4('sPtrP', 0, 0, 0, 0); }
      U.v4('sPtr', ...S.ptr); U.v3('sPtrV', S.ptrV, P.prad); U.v3('sPtrN', S.ptrN, Math.max(1, +P.pmode));
      { const ry = P.preach === 'ray' && hoverActive ? rayOf(ptr.ndc) : null; if (ry) { U.v4('sRay', ry.o[0], ry.o[1], ry.o[2], 1); U.v3('sRayD', ry.d, 0); } else U.v4('sRay', 0, 0, 0, 0); }
    }

    /* relief clocks, glitches, new relief, kick, shockwaves */
    S.landT += sdt * (1 + 1.5 * unsettled); S.morphT += sdt * P.lmorph * (1 + 3 * unsettled); S.swellT += sdt * P.swspeed;
    S.realT += env.paused ? 0 : rawDt;
    const G = S.G, sh = S.shown;
    if (P.gon === 'beat' && !env.paused && !reduceMotion) { const bt = Math.floor(beats / +P.gevery); if (S.gBeat !== null && bt !== S.gBeat) fireGlitches(P, false); S.gBeat = bt; } else S.gBeat = null;
    if (+P.nlevery > 0 && !env.paused) { const bb = Math.floor(beats / +P.nlevery); if (S.nlBar !== null && bb !== S.nlBar) newRelief(P, env.engine); S.nlBar = bb; } else S.nlBar = null;
    // the times the relief is drawn at: normally the real ones; a stutter holds them, a skip loops the last instant
    sh.sim = S.landT; sh.morph = S.morphT; sh.swell = S.swellT;
    if (live(G.stutter)) Object.assign(sh, G.stutter.snap);
    else if (live(G.scrub)) {
      const loop = Math.max(0.05, G.scrub.dur / 4), el = (S.realT - G.scrub.t0) % loop, back = loop - el;
      sh.sim = G.scrub.snap.sim - back * ms; sh.morph = G.scrub.snap.morph - back * ms * P.lmorph; sh.swell = G.scrub.snap.swell - back * ms * P.swspeed;
    }
    if (!env.paused) { S.stT += rawDt * ms; S.sparkT += Math.min(rawDt, 0.25) * ms; S.physClock += sdt; }
    const [kA, kS] = reduceMotion ? [0, 0] : kickEnv(P);
    U.v4('tKick', kA * P.kvib * 0.18, P.kdetail, kS * P.kjolt * 0.25, S.realT);
    const eb = env01(G.burst), ext = 1.35 * R;
    U.v4('tBurstS', eb > 0 ? Math.sqrt(eb) : 0, G.burst ? -ext * 1.3 + (1 - eb) * ext * 2.6 : 0, 0.3 * ext, G.burst && G.burst.a > 0.55 ? 1 : 0);
    const es = env01(G.slice);
    U.v4('tSlice', es > 0 ? (es > 0.25 ? 1 : es * 4) : 0, G.slice ? G.slice.seed + Math.floor((S.realT - G.slice.t0) * 18) * 0.37 : 0, P.gslicen, 0.35);
    const ec = env01(G.scan);
    U.v4('tScan', G.scan ? -1.3 + (1 - ec) * 2.6 : 0, 0.05, ec > 0 ? 1 : 0, 0.35);
    U.v3('tScanCol', hexRGB(P.scanCol)); U.v3('tNewCol', hexRGB(P.newCol));
    if (S.nl) {
      const u = Math.min(1, (S.realT - S.nl.t0) / S.nl.dur), mode = S.nl.mode === 'cut' ? 0 : S.nl.mode === 'spread' ? 1 : 2;
      const uu = Math.min(1, u / 0.85), rad = (1.9 * smooth01(uu) + Math.max(0, u - 0.85) / 0.15 * 4) * R;
      U.v4('tNew', u >= 1 ? 0 : Math.max(u, 1e-4), mode, rad, 0.28 * R);
      if (u >= 1) { S.rseed[0] = S.rseed[2]; S.rseed[1] = S.rseed[3]; S.nl = null; }
    } else U.v4('tNew', 0, 0, 0, 0.28 * R);
    U.v3('tNewO', S.newO); U.v4('tSeed', ...S.rseed);
    U.v4('tShape', P.lscale, P.lheight, Math.round(P.layers), P.rough);
    U.v4('tShape2', P.ridge, P.rise, P.swell, P.swscale);
    U.v4('tMove', sh.morph, P.driftx * 0.6, -P.driftz * 0.6, sh.swell);
    U.v4('tSpike', P.columns, P.colh, P.colsp, P.colpeak);
    { const A = 4 * Math.PI * R * R * Math.max(1, (+P.bw || 1.5) / 1.5, (+P.bh || 1.5) / 1.5, (+P.bd || 1.5) / 1.5), colN = env.count * P.columns;   // as many stems as the lattice would hold, each with a fair few points
      U.v4('tCol', Math.max(8, Math.min(Math.round(A / Math.max(P.colsp * P.colsp, 1e-4)), Math.max(8, Math.floor(colN / 8)))), P.lmode === 'lines' ? 0 : P.lnedge, P.colride === 'scatter' ? 1 : 0.6, P.colride === 'scatter' ? 1 : 0);
      const M = env.master || S, t = M.realT - M.kickT0, fall = Math.max(0.03, +P.colbease || 0.35);   // the kick's jump: up fast, eased back down
      const jump = !(M.kickT0 > -1e8) || t < 0 || t > fall * 8 || reduceMotion ? 0 : (1 - Math.pow(1 - Math.min(1, t / 0.035), 2)) * Math.exp(-Math.max(0, t - 0.035) / fall);
      U.v4('tCol2', P.colhvar == null ? 1 : +P.colhvar, (+P.colbeat || 0) * jump, 0, 0); }
    U.v4('tGrid', 0, live(G.terrace) ? P.gstep : 0);
    U.v4('tVar1', P.regions, P.regsize, P.peaky, P.lwarp); U.v4('tVar2', P.erosion, P.tmix, P.landmarks * 0.55, P.lmsize); U.v4('tVar3', P.colpatch, P.colpatchsize);
    U.v4('tSpkB', P.grow, P.growspeed, P.stream, 0); U.v4('tSpkC', 0, 0, 0, P.together);
    if (!env.paused && P.shfire === 'beat') { const bt = Math.floor(beats / +P.shevery); if (S.shBeat !== null && bt !== S.shBeat) shockwave(); S.shBeat = bt; } else if (P.shfire !== 'beat') S.shBeat = null;
    const R0 = 5 * R;
    S.shocks.forEach((sw, i) => { const r = sw.t0 < 0 ? -1 : (S.physClock - sw.t0) * P.shrsp; if (r > R0) sw.t0 = -1;
      U.a4('tShock', i, sw.o[0], sw.o[1], sw.o[2], sw.t0 < 0 ? -1 : r); U.data[U.map.tShockA + i] = sw.t0 < 0 ? 0 : (1 - r / R0) * P.shock; });
    U.v4('tShockP', P.shwidth, 1, P.shlift, 0);
    U.v4('tPull', 0, 0, 0, 0);
    U.v4('tTurb', 0, 1, 0, 0);
    U.v4('layM', ...(P.layM || [0, 1, 0, 2])); U.v4('layI', P.layI || 0, 0, 0, 0);   // which class each layer's particles take
    U.v4('tSpr', P.home, (1 - P.bounce) * 2 * Math.sqrt(Math.max(P.home, 0.5)) + 0.3, P.hvary, 0);
    S.blastNow = S.pendingBlast && sdt > 0 ? P.blast * 2.2 : 0; S.blastDir = +P.blastdir; S.maxD = P.maxd * R;
    if (sdt > 0) S.pendingBlast = false;

    /* light: defined round the view, round the shape, or in the world */
    if (!reduceMotion) S.lightTurn = ((S.lightTurn || 0) + sdt * (P.lrot || 0)) % 360;   // the key light can keep turning round
    const la = (P.light + (S.lightTurn || 0)) * Math.PI / 180, le = P.elev * Math.PI / 180;
    let Ld;
    if (P.lspace === 'world') Ld = [Math.sin(la) * Math.cos(le), Math.sin(le), Math.cos(la) * Math.cos(le)];
    else {
      const lv = [Math.cos(la) * Math.cos(le), Math.sin(la) * Math.cos(le), Math.sin(le)];
      Ld = M4.dirT(view, lv);
      if (P.lspace === 'shape') Ld = M4.dir(S.model, [lv[0], lv[1], lv[2]]);
    }
    Ld = V.norm(Ld);
    let rimDir;
    if (P.rimmode === 'own') { const ra = P.rimang * Math.PI / 180, re = P.rimelev * Math.PI / 180; rimDir = M4.dirT(view, [Math.sin(ra) * Math.cos(re), Math.sin(re), -Math.cos(ra) * Math.cos(re)]); }
    else { const lc = M4.dir(view, Ld); rimDir = M4.dirT(view, [-lc[0] * 0.9, -lc[1] * 0.3 + 0.25, -0.8]); }    // behind, opposite the key
    rimDir = V.norm(rimDir);
    // the shadow map is this emitter's own, fitted round it (its shape, its cloud or its shell), wherever it sits
    const shExt = S.fieldOn ? Math.max(...S.fieldB) * 1.05 : 1.55 * R * (1 + Math.max(0, +P.stretch || 0)) * Math.max(1, ...(S.box || [1, 1, 1])) * (P.ewhere === 'shell' ? Math.max(1, (1.1 + (+P.nomax || 1)) / 1.55) : 1);   // [lit 2026-12-15] the shell reaches to 1 + Farthest shape sizes: the map now holds all of it, so its far side falls in its own shadow
    /* [shadow fit 2026-12-19] the map holds the shape as the settings say (as before), and grows in steps of 15% to hold the mass
       where it has really gone (env.reach: 99.5% of the particles, measured on the GPU), up to 4 x; it comes back a step at a
       time once the mass is well inside again. (Before: a Pinned emitter with True depth took its Max distance, nothing else did.) */
    const shBase = Math.max(0.4, shExt * 1.15), shWant = (env.reach || 0) * 1.12;
    let shFit = Math.max(shBase, S.shFit || 0);
    if (shWant > shFit) shFit = shBase * Math.pow(1.15, Math.ceil(Math.log(shWant / shBase) / Math.log(1.15) - 1e-6));
    else if (shWant < shFit / 1.35) shFit = Math.max(shBase, shFit / 1.15);
    S.shFit = shFit = Math.min(shFit, shBase * 4);
    const half = shFit, SHQ = globalThis.__IIsh || { S: 1024, N: 8, taps: 8 };
    const lx = V.norm(V.cross(Math.abs(Ld[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0], Ld)), ly = V.cross(Ld, lx);
    U.v3('sLightX', V.mul(lx, 1 / half)); U.v3('sLightY', V.mul(ly, 1 / half));
    U.v4('shC', S.model[12], S.model[13], S.model[14], half);
    const shRw = 1.5 * Math.sqrt(SHQ.S / 256) * 2 * half / SHQ.S;   // a particle's splat in the map: in world units, so its darkness is the same in every emitter's map
    U.v4('shQ', shRw, SHQ.N, SHQ.taps, globalThis.__IIsolids ? 1 : 0); U.v4('shZ', half * 1.6, 1 / SHQ.S, (+P.shgap || 0) * 1.6 * 0.85 * half / SHQ.N, 0);   // z [light 2026-12-17] how far under the surface a grain's shadow starts (in depth layers)
    let I = P.lightInt, kc = P.keyK > 999 ? kelvinRGB(P.keyK) : hexRGB(P.lightCol);
    if (P.lstrobe !== 'off' && P.lstarget !== 'lights' && !reduceMotion) {
      let ph; if (P.lstrobe === 'tempo') ph = beats / +P.lsevery; else { if (!env.paused) S.strobeT += Math.min(rawDt, 0.25) * P.lsrate; ph = S.strobeT; }
      const n = Math.floor(ph), fr = ph - n, rz = P.lsrand || 0, h = (k) => { const x = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
      // randomness: flashes come late, run long or short, vary in brightness, and some never come
      const du = Math.min(0.95, P.lsduty * (1 + rz * (h(1) * 2 - 1) * 0.8)), off = rz * h(2) * (1 - du) * 0.8, on = h(3) >= rz * 0.45 && fr >= off && fr < off + du;
      if (P.lsalt === 'two' && (n & 1)) kc = hexRGB(P.lightCol2);
      I *= on ? 1 - rz * 0.6 * h(4) : 1 - P.lsdepth;
    }
    const splitRad = P.rgbsplit * 0.03 * S.burst[3];
    out.splitRad = splitRad > 0.0006 ? splitRad : 0;

    /* lights to world space, and their discs and halos as sprites */
    const viewProj = M4.mul(S.proj, view), spr = env.engine.sprites; spr.n = 0;
    const shaftSrc = [];
    const sprBack = [], sprFront = [];                // discs hidden by the shape are drawn before the particles, which then cover them
    const sprite = (x, y, rad, edge, col, k, a, dx, dy, half, back) => (back ? sprBack : sprFront).push([x, y, rad, edge, col[0] * k, col[1] * k, col[2] * k, a, dx, dy, half, 0]);
    for (let i = 0; i < 8; i++) {
      const L = S.fl[i]; L.scr = null;
      if (i < nL && L.init) {
        const wp = M4.dir(S.model, L.obj);
        U.a4('sFL', i, wp[0], wp[1], wp[2], L.inside ? -L.I : L.I); U.a4('sFLC', i, L.col[0], L.col[1], L.col[2], 0); U.a4('sFLO', i, L.obj[0], L.obj[1], L.obj[2], L.I);
        const c = M4.clip(viewProj, wp);
        if (c[3] > 0.1) { L.scr = [c[0] / c[3], c[1] / c[3], c[3]]; if (P.shafts > 0.001) shaftSrc.push([L.scr[0] * 0.5 + 0.5, L.scr[1] * 0.5 + 0.5, P.shafts * L.I * L.occ]); }
        if (c[3] > 0.1 && P.flsize > 0.001 && P.flshow !== 'off') {
          const size = P.flsize * 0.045 * Math.min(R, 1.2) * (1 + vv * (L.r[4] - 0.5) * 0.8), px = size * S.proj[5] / c[3] * env.H * env.PR * 0.5;
          // depth of field, as the particles have it: out of focus, the disc opens into a wider, fainter, softer one
          const dofK = P.dof * calm, coc = dofK > 0.001 ? Math.max(Math.abs(c[3] - (P.fauto === 'on' ? camDist : P.focus)) - P.fband, 0) / c[3] * dofK * 40 * env.PR : 0;
          const put = (rad, edge, k, a, back) => {
            if (coc > 0) { const Rb = Math.min(Math.max(rad, coc), Math.max(rad, 48 * env.PR)), f = rad / Rb; k *= f * f; edge = Math.min(1, edge + (1 - f) * (1 - edge)); rad = Rb; }
            sprite(c[0] / c[3], c[1] / c[3], rad, edge, L.col, k, a, 1, 0, 0, back); };
          if (P.flglow > 0.001) put(px * 7 * P.flglowsize, 1, L.I * L.occ * 0.3 * P.flglow / Math.max(0.35, P.flglowsize), 0.6);   // soft halo (bigger halos spread the same light thinner)
          put(Math.max(px, 1), 0.35, 0.05 + 2.2 * L.I, 1, L.occ < 0.6);   // the disc itself: always there, dimmer through the shape
        }
      } else { U.a4('sFL', i, 0, 0, 0, 0); U.a4('sFLO', i, 0, 0, 0, 0); }
    }
    U.v4('sFLP', nL, P.flreach * R, 0, Math.max(0.1, P.flreach * R * 2.2));
    { /* FORCE NULLS: up to four movers, each with copies, moving through the shape. Each may carry a light (with a disc and
         a glow, as the floating lights have) and leave embers; strobe and flicker beat its force and its light together.
         Floating lights can carry a force too: they join the same list. */
      const keyLS = P.lstrobe !== 'off' && P.lstarget !== 'key';
      const NS = S.nullS || (S.nullS = [0, 1, 2, 3].map((j) => ({ t: j * 17.3, beat: null, dbeat: null, turn: 0, cp: [] })));
      const forcePos = []; S.forcePos = forcePos;
      let k = 0, slot = nL, nVo = 0, nJe = 0, nRo = 0, jetG = 0; forceLights.length = 0; const ease = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
      const rot = (v, ax, ay) => { const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay); const y1 = v[1] * cx - v[2] * sx, z1 = v[1] * sx + v[2] * cx; return [v[0] * cy + z1 * sy, y1, -v[0] * sy + z1 * cy]; };
      const inBall = (rr) => { const a = Math.random() * 6.283, z = Math.random() * 2 - 1, q = Math.cbrt(Math.random()) * rr; return [Math.sqrt(1 - z * z) * Math.cos(a) * q, z * q, Math.sqrt(1 - z * z) * Math.sin(a) * q]; };
      const EZ = easeK;
      const hsh = (x) => { const v = Math.sin(x * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
      const dofK = P.dof * calm, focusD = P.fauto === 'on' ? camDist : P.focus;
      const lightSprite = (wp, col, I, disc, glow, glowSize) => {   // a light's disc and halo, as a floating light draws them (depth of field included)
        const c = M4.clip(viewProj, wp); if (c[3] <= 0.1 || I <= 0.001) return;
        const px = disc * 0.045 * Math.min(R, 1.2) * S.proj[5] / c[3] * env.H * env.PR * 0.5;
        const coc = dofK > 0.001 ? Math.max(Math.abs(c[3] - focusD) - P.fband, 0) / c[3] * dofK * 40 * env.PR : 0;
        const put = (rad, edge, kk, a) => { if (coc > 0) { const Rb = Math.min(Math.max(rad, coc), Math.max(rad, 48 * env.PR)), f = rad / Rb; kk *= f * f; edge = Math.min(1, edge + (1 - f) * (1 - edge)); rad = Rb; } sprite(c[0] / c[3], c[1] / c[3], rad, edge, col, kk, a, 1, 0, 0, false); };
        if (glow > 0.001) put(px * 7 * glowSize, 1, I * 0.3 * glow / Math.max(0.35, glowSize), 0.6);
        if (disc > 0.001) put(Math.max(px, 1), 0.35, 0.05 + 2.2 * I, 1);
      };
      for (let j = 1; j <= 4; j++) {
        const g = (s2) => P['fn' + j + s2], ty = g('type'), st = NS[j - 1];
        if (!ty || ty === 'off') continue;
        const sp = g('speed'), range = g('range') * R, copies = Math.max(1, Math.round(g('copies'))), seed = j * 2.17, mv = g('move'), vv = g('vary');
        if (!env.paused) st.t += sdt * sp;
        if (mv === 'beat') {                                           // a new spot each time, eased in quickly
          const every = sp >= 1.5 ? 0.5 : sp >= 0.75 ? 1 : sp >= 0.35 ? 2 : 4, b = Math.floor(beats / every);
          if (st.beat !== b) { st.beat = b; st.from = st.cur || [0, 0, 0]; st.to = inBall(range); st.jt = 0; }
          st.jt = (st.jt || 0) + rawDt;
        }
        let dartGo = -2;                                               // dart on the beat: all at once, or one at a time
        if (mv === 'dart' && g('dart') === 'beat') { const bt = Math.floor(beats / +g('devery')); if (st.dbeat !== null && bt !== st.dbeat) dartGo = g('dturn') === 'turn' ? (st.turn++ % copies) : -1; st.dbeat = bt; } else st.dbeat = null;
        const kick = 1 + (reduceMotion ? 0 : kA * g('kick') * 3);
        const tl = g('tilt') * Math.PI / 180, az = g('aim') * Math.PI / 180, axMode = g('axis');
        if (!env.paused) st.at = (st.at || 0) + sdt * g('tumble');
        const axis = axMode === 'tumble' ? V.norm([Math.sin(st.at * 0.62 + seed), Math.cos(st.at * 0.38), Math.sin(st.at * 0.48 + 1.7)]) : [Math.sin(tl) * Math.cos(az), Math.cos(tl), Math.sin(tl) * Math.sin(az)];
        const ptl = g('ptilt') * Math.PI / 180, ell = 1 - g('pell'), rough = g('rough'), ez = g('ease'), etm = Math.max(0.05, g('etime')), gl = g('glide');
        const surf = ty === 'vortex' || ty === 'jet';
        for (let c = 0; c < copies && (surf || k < 16); c++, surf || k++) {
          const ph = c / copies * Math.PI * 2, h1 = hsh(j * 13 + c), h2 = hsh(j * 29 + c * 7), h3 = hsh(j * 41 + c * 3);
          const t = st.t * (1 + vv * (h3 - 0.5) * 0.9) + vv * h1 * 6;   // variety: each copy runs at its own pace
          const cp = st.cp[c] || (st.cp[c] = { pos: inBall(range), tgt: inBall(range), dt: 0, age: 9, wait: 0, drop: 0 });
          let pos = [0, 0, 0];
          if (mv === 'still') pos = copies > 1 ? rot([Math.cos(ph) * range, 0, Math.sin(ph) * range * ell], ptl, seed) : [0, 0, 0];
          else if (mv === 'wander') { pos = [Math.sin(t * 0.71 + seed + ph) * 0.6 + Math.sin(t * 1.37 + seed * 2.3) * 0.4, Math.sin(t * 0.53 + seed * 1.7 + ph) * 0.6 + Math.sin(t * 1.11 + seed) * 0.4, Math.sin(t * 0.61 + seed * 0.7 + ph) * 0.6 + Math.sin(t * 1.23 + seed * 3.1) * 0.4];
            if (rough > 0.001) { const jt = [Math.sin(t * 3.7 + seed * 4.1 + ph) * 0.5 + Math.sin(t * 8.3 + seed * 1.3) * 0.3 + Math.sin(t * 17.9 + seed * 2.9) * 0.2, Math.sin(t * 4.3 + seed * 2.2) * 0.5 + Math.sin(t * 9.1 + seed * 3.7 + ph) * 0.3 + Math.sin(t * 15.7 + seed) * 0.2, Math.sin(t * 3.9 + seed * 0.9) * 0.5 + Math.sin(t * 7.7 + seed * 5.3) * 0.3 + Math.sin(t * 19.3 + seed * 1.9 + ph) * 0.2];
              pos = pos.map((v, q) => v * (1 - 0.45 * rough) + jt[q] * 0.75 * rough); }
            pos = pos.map((v) => v * range); }
          else if (mv === 'orbit') pos = rot([Math.cos(t + ph) * range, 0, Math.sin(t + ph) * range * ell], ptl, seed);
          else if (mv === 'figure8') pos = rot([Math.sin(t + ph) * range, Math.sin(2 * (t + ph)) * range * 0.45 * ell, Math.cos(t + ph) * range * 0.35], ptl, seed);
          else if (mv === 'sweep') { const dir = rot([1, 0, 0], 0, seed * 1.9); dir[1] = Math.sin(ptl); dir[0] *= Math.cos(ptl); dir[2] *= Math.cos(ptl); pos = V.mul(dir, Math.sin(t + ph) * range); }
          else if (mv === 'beat') { const e = EZ(ez, st.jt / etm); pos = st.from.map((v, q) => v + (st.to[q] - v) * e); if (copies > 1) pos = V.add(pos, rot([Math.cos(ph) * range * 0.35, 0, Math.sin(ph) * range * 0.35], seed, 0)); }
          else if (mv === 'dart') {                                     // holds still, then darts somewhere new: after its own rest, or on the beat
            const go = () => { cp.from = cp.pos.slice(); cp.tgt = inBall(range); cp.mt = 0; };
            if (g('dart') === 'beat') { if (dartGo === -1 || dartGo === c) go(); }
            else { cp.dt -= sdt * Math.max(sp, 0.05) * (1 + vv * (h1 - 0.5)); if (cp.dt <= 0) { go(); cp.dt = 0.25 + 1.1 * Math.random(); } }
            if (!cp.from) { cp.from = cp.pos.slice(); cp.mt = 9; }
            cp.mt = (cp.mt || 0) + sdt; const e = EZ(ez, cp.mt / etm); cp.pos = cp.from.map((v, q) => v + (cp.tgt[q] - v) * e); pos = cp.pos;
          }
          else if (mv === 'lights') pos = nL > 0 ? (S.fl[c % nL].obj || [0, 0, 0]) : [0, 0, 0];   // riding the floating lights
          else if (mv === 'poles') pos = [range * 0.25 * (c >> 1) * (h1 - 0.5), (c % 2 ? -1 : 1) * Math.max(range, 0.2 * R), range * 0.25 * (c >> 1) * (h2 - 0.5)];
          if (surf) {                                                  // vortices and jets sit on the surface: wander and orbit glide over it
            const X = cp.X || (cp.X = { dir: V.norm(V.rand()), axis: V.rand(), r: h1, sign: h2 < 0.5 ? -1 : 1, pos: null });
            let dir;
            if (mv === 'wander' || mv === 'orbit') { if (!env.paused) drift(X, sp * 0.5 * (0.7 + 0.6 * X.r) * (1 + vv * (h3 - 0.5)), sdt, mv === 'orbit' ? 0 : 2); dir = X.dir; }
            else if (mv === 'lights') dir = nL > 0 && S.fl[c % nL].sp ? S.fl[c % nL].sp : X.dir;
            else if (mv === 'poles') dir = V.norm([0.5 * (c >> 1) * (X.r - 0.5), c % 2 ? -1 : 1, 0.5 * (c >> 1) * (X.sign * 0.5)]);
            else if (mv === 'still') dir = copies > 1 ? V.norm([Math.cos(ph), 0.35 * (h1 - 0.5), Math.sin(ph)]) : X.dir;
            else dir = V.dot(pos, pos) > 1e-8 ? V.norm(pos) : X.dir;
            const tg = project(mv === 'lights' && nL > 0 && S.fl[c % nL].sp ? S.fl[c % nL].sp : V.mul(dir, R * 1.6));
            X.pos = X.pos ? project(V.lerp(X.pos, tg, Math.min(1, sdt * (5 - 4.6 * Math.sqrt(gl))))) : tg; pos = X.pos;
          }
          const wh = g('where') || 'any';
          if (!surf && wh !== 'any') {                                 // where it lives: held on the shape's surface, just under it, or just above it (its path, laid onto the shape)
            const dir = V.dot(pos, pos) > 1e-8 ? V.norm(pos) : V.norm([Math.cos(ph + seed), 0.3 * (h1 - 0.5), Math.sin(ph + seed)]);
            const base = project(V.mul(dir, R * 1.6)), nn2 = normalAt(base), dd = R * 0.6 * Math.max(0.02, g('wdepth') == null ? 0.3 : +g('wdepth'));
            pos = wh === 'surface' ? base : wh === 'inside' ? inward(base, nn2, dd) : V.mad(base, nn2, dd);
          }
          if (!surf && gl > 0.001) {                                  // glide: a heavy body on a spring, easing after where it is heading
            pos = glideTo(cp, pos, gl, sdt);
          } else if (cp.gp) cp.gp = null;
          if (c === 0) st.cur = pos;
          let cax = axis;
          if (axMode === 'follow') { const mvv = cp.vel || [0, 0, 0], ml = V.len(mvv); cax = ml > 1e-3 * R ? V.mul(mvv, 1 / ml) : (cp.lax || axis); cp.lax = cax; }
          forcePos.push(pos);
          // strobe and flicker: they beat the force and the light together
          let m = 1, mL = 1;
          if (!reduceMotion && g('strobe') !== 'off') {
            const dk = 3.6 / Math.max(0.03, g('slen'));
            if (g('strobe') === 'free') { cp.age += sdt; if (cp.age > cp.wait) { cp.age = 0; cp.wait = -Math.log(1 - Math.random() * 0.999) / Math.max(0.05, g('srate')); } m *= Math.exp(-cp.age * dk * 1.33); }
            else { const ev = +g('severy'), f = ((beats / ev + (copies > 1 ? c / copies * g('stagger') : 0)) % 1 + 1) % 1; m *= Math.exp(-f * dk * 0.75 * ev); }
          } else if (!reduceMotion && keyLS) {                          // no strobe of its own: the main strobe flashes its light
            if (P.lstrobe === 'free') { cp.age += sdt; if (cp.age > cp.wait) { cp.age = 0; cp.wait = -Math.log(1 - Math.random() * 0.999) / Math.max(0.05, P.lsrate); } mL = Math.exp(-cp.age * 16); }
            else { const f = ((beats / +P.lsevery + Math.floor(h3 * 4) / 4 * P.flsstag) % 1 + 1) % 1; mL = Math.exp(-f * 9); }
          }
          if (!reduceMotion && g('flicker') > 0.001) {
            if (Math.random() < g('flicker') * sdt * 4) cp.drop = 1; cp.drop = Math.max(0, cp.drop - sdt * 6);
            const n = 0.5 + 0.5 * (0.5 * Math.sin(S.energyT * 13.1 + h1 * 30) + 0.3 * Math.sin(S.energyT * 23.7 + h2 * 60) + 0.2 * Math.sin(S.energyT * 7.3 + h3 * 90));
            m *= Math.max(0, 1 - g('flicker') * (0.55 * (1 - n) + 0.45 * cp.drop));
          }
          const size = g('size') * R * (1 + vv * (h1 - 0.5) * 1.2), str = g('str') * kick * m * (1 + vv * (h2 - 0.5) * 1.2), col = hexRGB(g('col'));
          if (surf) {
            const nn = normalAt(pos);
            if (ty === 'vortex' && nVo < 8) { const sp2 = P.fnvspin, sgn = sp2 === 'cw' ? -1 : sp2 === 'ccw' ? 1 : sp2 === 'alt' ? (nVo & 1 ? -1 : 1) : cp.X.sign;
              U.a4('sVort', nVo, pos[0], pos[1], pos[2], str * sgn * g('spin')); U.a4('sVortD', nVo, g('draw'), j, 0, 0); U.a4('sVortN', nVo, nn[0], nn[1], nn[2], size); nVo++; }
            else if (ty === 'jet' && nJe < 4) { U.a4('vJet', nJe, pos[0], pos[1], pos[2], str); U.a4('vJetD', nJe, -nn[0], -nn[1], -nn[2], size); jetG += j * Math.pow(8, nJe); nJe++; }
          } else {
            const flat2 = (ty === 'void' || ty === 'lens' || ty === 'pull') && g('plane') === 'surface', fp = flat2 ? project(pos.slice()) : pos;   // (on the surface: held on the skin)
            U.a4('fnP', k, fp[0], fp[1], fp[2], size); U.a4('fnA', k, NULL_KIND[ty] || 0, str, { smooth: 0, linear: 1, hard: 2, long: 3 }[g('fall')] || 0, g('breakup'));
            const vw = cp.vel || [0, 0, 0];
            if (cp.last && sdt > 0) { const iv = V.mul(V.sub(pos, cp.last), 1 / sdt); cp.vel = V.lerp(vw, iv, Math.min(1, sdt * 8)); }   // how it is moving, for Wake
            cp.last = pos.slice();
            const ax2 = ty === 'wake' || ty === 'part' ? (cp.vel || [0, 0, 0]) : cax;
            U.a4('fnB', k, ax2[0], ax2[1], ax2[2], ty === 'pulse' ? (t * 0.6 + c / copies) % 1 : seed + c + (ty === 'scatter' ? S.energyT * 0.15 * sp : 0)); U.a4('fnD', k, g('spin'), g('draw'), g('grip'), j); U.a4('fnE', k, g('boost') * m, g('spark') * m, flat2 ? 1 : 0, 0); { const hv = cp.vel || [0, 0, 0]; U.a4('fnH', k, hv[0], hv[1], hv[2], ty !== 'part' ? (+g('shield') || 0) : 0); } U.a4('fnG', k, ty === 'pull' ? ({ shell: 1, ring: 2 }[g('gather')] || 0) : 0, g('perim') == null ? 0.5 : +g('perim'), g('pthick') == null ? 0.2 : +g('pthick'), +g('pdrift') || 0);
            if (ty === 'void' && nRo < 6) { U.a4('sObs', nRo, fp[0], fp[1], fp[2], flat2 ? -size : size); nRo++; } U.a4('fnC', k, col[0], col[1], col[2], g('ember') * m);
          }
          if (surf && (g('ember') > 0.001 || g('boost') > 0.001 || g('spark') > 0.001) && k < 16) {   // a surface force can still leave embers, glow and sparkle: a weightless point carries them
            U.a4('fnP', k, pos[0], pos[1], pos[2], size); U.a4('fnA', k, 0, 0, 0, 0); U.a4('fnB', k, 0, 1, 0, 0); U.a4('fnD', k, 1, 0, 0, j); U.a4('fnE', k, g('boost') * m, g('spark') * m, 0, 0); U.a4('fnG', k, 0, 0.5, 0.2, 0); U.a4('fnH', k, 0, 0, 0, 0); U.a4('fnC', k, col[0], col[1], col[2], g('ember') * m); k++;
          }
          const wp = M4.dir(S.model, pos), I = g('light') * kick * m * mL;
          if (g('light') > 0.001 && slot < 8) {
            const ins = sdfJS(pos) < 0, rec = { slot, obj: pos, I, col, scr: null, occ: ins ? 0.5 : 1 };
            U.a4('sFL', slot, wp[0], wp[1], wp[2], ins ? -I : I); U.a4('sFLC', slot, col[0], col[1], col[2], 0); U.a4('sFLO', slot, pos[0], pos[1], pos[2], I);
            const cl = M4.clip(viewProj, wp); if (cl[3] > 0.1) { rec.scr = [cl[0] / cl[3], cl[1] / cl[3], cl[3]]; if (P.shafts > 0.001) shaftSrc.push([rec.scr[0] * 0.5 + 0.5, rec.scr[1] * 0.5 + 0.5, P.shafts * I * rec.occ]); }
            forceLights.push(rec); slot++;
          }
          if (g('light') > 0.001) lightSprite(wp, col, I, g('disc'), g('glow'), g('glowsize'));
          if (P.fnshow === 'on') {                                     // a marker: a ring the size of its reach, a dot at its centre
            const cl = M4.clip(viewProj, wp);
            if (cl[3] > 0.1) { const px = size * S.proj[5] / cl[3] * env.H * env.PR * 0.5;
              sprite(cl[0] / cl[3], cl[1] / cl[3], Math.max(px, 4), 11, col, 0.9, 0.8, 1, 0, 0, false); sprite(cl[0] / cl[3], cl[1] / cl[3], 3 * env.PR, 0.3, col, 1.2, 1, 1, 0, 0, false); }
          }
        }
      }
      const flF = P.flforce && P.flforce !== 'off', flSh = P.flshield > 0.001 && P.flforce !== 'part' ? P.flshield : 0;
      if (flF || flSh > 0) {                          // floating lights carrying a force (it follows each light and beats with its strobe and flicker) and/or a shield
        const fv = P.flvar, ftl = P.flftilt * Math.PI / 180, faz = P.flfaim * Math.PI / 180;
        if (!env.paused) S.flat = (S.flat || 0) + sdt * P.flftumble;
        const axis = P.flfaxis === 'tumble' ? V.norm([Math.sin(S.flat * 0.62 + 2.1), Math.cos(S.flat * 0.38), Math.sin(S.flat * 0.48 + 0.4)]) : [Math.sin(ftl) * Math.cos(faz), Math.cos(ftl), Math.sin(ftl) * Math.sin(faz)];
        for (let i = 0; i < nL && k < 16; i++) {
          const L = S.fl[i]; if (!L.init) continue;
          const m = Math.min(2, L.I / Math.max(P.flint, 0.01)), r = L.r;
          U.a4('fnP', k, L.obj[0], L.obj[1], L.obj[2], P.flfsize * R * (1 + fv * (r[4] - 0.5) * 1.2));
          U.a4('fnA', k, flF ? NULL_KIND[P.flforce] || 0 : 0, flF ? P.flfstr * m * (1 + fv * (r[2] - 0.5) * 1.2) : 0, { smooth: 0, linear: 1, hard: 2, long: 3 }[P.flffall] || 0, flF ? P.flfbreak : 0);
          { const lv = L.wv || [0, 0, 0]; if (L.wl && sdt > 0) L.wv = V.lerp(lv, V.mul(V.sub(L.obj, L.wl), 1 / sdt), Math.min(1, sdt * 8)); L.wl = L.obj.slice(); }   // how the light is moving
          let lax = P.flforce === 'wake' || P.flforce === 'part' ? (L.wv || [0, 0, 0]) : axis;
          if (P.flforce !== 'wake' && P.flforce !== 'part' && P.flfaxis === 'follow') { const wl = V.len(L.wv || [0, 0, 0]); lax = wl > 1e-3 * R ? V.mul(L.wv, 1 / wl) : (L.lax || axis); L.lax = lax; }
          U.a4('fnB', k, lax[0], lax[1], lax[2], P.flforce === 'pulse' ? (S.energyT * 0.6 + r[0]) % 1 : 11 + i); U.a4('fnC', k, L.col[0], L.col[1], L.col[2], flF ? P.flfember * m : 0); U.a4('fnD', k, P.flfspin, P.flfdraw, flF ? P.flfgrip : 0, 5); U.a4('fnE', k, flF ? P.flfboost * m : 0, flF ? P.flfspark * m : 0, 0, 0); U.a4('fnG', k, 0, 0.5, 0.2, 0);
          { const wv = L.wv || [0, 0, 0]; U.a4('fnH', k, wv[0], wv[1], wv[2], flSh); } k++;
        }
      }
      U.v4('fnN', k, 1 / Math.max(0.1, P.fnpaintfade), P.fnpaintglow, 0);
      U.v4('sVortP', nVo, 0, P.fnvheight * R, P.fnvflare); U.v4('sVortQ', P.fnvlift, P.hollow * R, P.hollowsoft, 0);
      U.v4('vJetP', nJe, P.fnjreach * R, jetG); U.v4('sObsP', nRo, 0, 0, 0);
      if (slot > nL) U.v4('sFLP', slot, Math.max(P.flreach, 0.6) * R, 0, Math.max(0.1, P.flreach * R * 2.2));
      U.v4('pinV', P.pinvol, P.pinspread);
    }
    { /* the core light: at the heart of the shape (or wherever it is nudged to), pulsing on the beat or with kicks if asked */
      const pb = P.corepulse > 0.001 && !reduceMotion ? Math.exp(-((((beats / +P.coreevery) % 1) + 1) % 1) * 6) : 0;
      const kk = P.corekick > 0.001 && !reduceMotion ? kA : 0;
      const fl = P.coreflick > 0.001 && !reduceMotion ? 1 - P.coreflick * (0.5 + 0.5 * Math.sin(S.energyT * 17.3) * Math.sin(S.energyT * 5.1 + 1.7)) : 1;
      let ks = 1;
      if (!reduceMotion && P.lstrobe !== 'off' && P.lstarget !== 'key') {   // the main strobe can flash the core light too
        if (P.lstrobe === 'free') { S.coreSA = (S.coreSA == null ? 9 : S.coreSA) + sdt; if (S.coreSA > (S.coreSW || 0)) { S.coreSA = 0; S.coreSW = -Math.log(1 - Math.random() * 0.999) / Math.max(0.05, P.lsrate); } ks = Math.exp(-S.coreSA * 16); }
        else ks = Math.exp(-((((beats / +P.lsevery) % 1) + 1) % 1) * 9);
      }
      const I = (P.coreI * (1 - P.corepulse * 0.85 + P.corepulse * 0.85 * pb * 1.6) * fl + kk * P.corekick * 3) * ks;
      { const tgt = P.corefollow === 'pointer' && S.lastPtr ? [S.ptr[0], S.ptr[1], S.ptr[2]] : V.add(M4.dir(S.eR, [P.corex * R, P.corey * R, P.corez * R]), S.eo);   // it can ride under the cursor (scene space)
        S.coreAt = S.coreAt ? V.lerp(S.coreAt, tgt, 1 - Math.exp(-sdt * (S.lastPtr ? 30 : 3))) : tgt; }
      const cw = M4.dir(S.model, S.coreAt), cc = P.coreK > 999 ? kelvinRGB(P.coreK) : hexRGB(P.coreCol);
      U.v4('sCore', cw[0], cw[1], cw[2], Math.max(0, I)); U.v4('sCoreC', cc[0], cc[1], cc[2], Math.max(0.05, P.corereach * R)); U.v4('sCoreP', P.glowthru, P.corehot, 0, 0);
      { const ew = { anywhere: 0, surface: 1, inside: 2, outer: 3, core: 4 }[P.embwhere] || 0, ec = M4.dir(S.model, V.add(M4.dir(S.eR, [P.corex * R, P.corey * R, P.corez * R]), S.eo));
        U.v4('sEmb', P.embers, P.embglow, reduceMotion ? 0 : P.embflick, P.embflsp); U.v4('sEmb2', ew, P.embregion * R, P.embpatch, P.embpsize * R);
        U.v4('sEmb3', P.embcast, P.embreach, reduceMotion ? 0 : P.embdrift, P.embsoft); U.v4('sEmbP', ec[0], ec[1], ec[2], reduceMotion ? 0 : kA * P.embkick * 2);
        U.v3('sEmbH', hexRGB(P.embHot)); U.v3('sEmbK', hexRGB(P.embCool)); }
      if (P.coreI > 0.001 && P.shafts > 0.001) { const c = M4.clip(viewProj, cw); if (c[3] > 0.1) shaftSrc.push([c[0] / c[3] * 0.5 + 0.5, c[1] / c[3] * 0.5 + 0.5, P.shafts * Math.max(0, I) * 0.5]); }
      if (P.coreI > 0.001 && P.coreglow > 0.001) {                        // the core itself, seen through the particles
        const c = M4.clip(viewProj, cw);
        if (c[3] > 0.1) { const px = 0.06 * R * P.coresize * S.proj[5] / c[3] * env.H * env.PR * 0.5;
          sprite(c[0] / c[3], c[1] / c[3], px * 6, 1, cc, Math.max(0, I) * 0.25 * P.coreglow, 0.6, 1, 0, 0, true);
          sprite(c[0] / c[3], c[1] / c[3], Math.max(px, 1), 0.35, cc, 0.05 + 1.8 * Math.max(0, I) * P.coreglow, 1, 1, 0, 0, true); }
      }
    }
    /* lines between lights: they light particles like tubes, draw them in, and are drawn themselves */
    const segs = [], LL = [];
    for (let i = 0; i < nL; i++) if (S.fl[i].init) LL.push({ slot: i, obj: S.fl[i].obj, I: S.fl[i].I, col: S.fl[i].col, scr: S.fl[i].scr });
    forceLights.forEach((q) => LL.push(q));
    const nLL = LL.length;
    S.lightPos = LL.map((q) => q.obj).concat(P.coreI > 0.001 ? [[P.corex * R, P.corey * R, P.corez * R]] : []);
    if (P.flline !== 'off' && nLL > 1) {
      const add = (a, b) => { if (a !== b && segs.length < 8 && !segs.some((g) => (g[0] === a && g[1] === b) || (g[0] === b && g[1] === a))) segs.push([a, b]); };
      if (P.flline === 'chain') for (let i = 0; i < nLL - 1; i++) add(i, i + 1);
      else if (P.flline === 'ring') for (let i = 0; i < nLL; i++) add(i, (i + 1) % nLL);
      else if (P.flline === 'web') { for (let i = 0; i < nLL; i++) for (let j = i + 1; j < nLL; j++) add(i, j); }
      else for (let i = 0; i < nLL; i++) for (let j = i + 1; j < nLL; j++) {      // nearest: lights within range are joined, and the line fades as they drift apart
        const d = V.len(V.sub(LL[i].obj, LL[j].obj)), nr = P.fllnear * R, w = 1 - Math.min(1, Math.max(0, (d - nr * 0.6) / (nr * 0.4)));
        if (w > 0.003) { add(i, j); const g = segs.find((q) => q[0] === i && q[1] === j); if (g) g[2] = w; }
      }
    }
    segs.forEach((g, k) => {
      const A = LL[g[0]], B = LL[g[1]], str = (Math.abs(A.I) + Math.abs(B.I)) * 0.5 / Math.max(A.slot < nL ? P.flint : 1.5, 0.05) * (g[2] == null ? 1 : g[2]);
      U.a4('vLine', k, A.slot, B.slot, str, 0);
      if (A.scr && B.scr && P.fllinew > 0.001) {
        const px = (B.scr[0] - A.scr[0]) * 0.5 * env.W * env.PR, py = (B.scr[1] - A.scr[1]) * 0.5 * env.H * env.PR, len = Math.hypot(px, py);
        if (len > 1) sprite((A.scr[0] + B.scr[0]) / 2, (A.scr[1] + B.scr[1]) / 2, Math.max(1, P.fllinew * 1.3 * env.PR), 0.9, V.lerp(A.col, B.col, 0.5), 0.5 * str * (0.3 + P.fllineglow), 1, px / len, py / len, len / 2);
      }
    });
    sprBack.concat(sprFront).slice(0, env.engine.SPR_MAX).forEach((d, i) => spr.data.set(d, i * 12));
    spr.nBack = Math.min(sprBack.length, env.engine.SPR_MAX); spr.n = Math.min(sprBack.length + sprFront.length, env.engine.SPR_MAX);
    U.v4('vLineP', segs.length, P.fllinepull, P.fllineglow, Math.max(0.05, P.fllinereach * R));
    if (P.shaftkey > 0.001) {                         // the key light, as a point far away along its direction
      const c = M4.clip(viewProj, V.mad(target, Ld, 30));
      if (c[3] > 0.1) shaftSrc.push([c[0] / c[3] * 0.5 + 0.5, c[1] / c[3] * 0.5 + 0.5, P.shaftkey * Math.min(I, 2) * 0.6, 1]);
    }
    if (shaftSrc.length) {
      shaftSrc.sort((a, b) => b[2] - a[2]); shaftSrc.length = Math.min(6, shaftSrc.length);
      out.shafts = [P.shaftlen, env.aspect, shaftSrc.length, P.shaftcut];
      shaftSrc.forEach((q) => out.shafts.push(q[0], q[1], q[2], q[3] || 0));
    }

    /* uniforms */
    U.m4('viewProj', viewProj); U.m4('view', view); U.m4('model', S.modelE); U.v3('camPos', S.camPos);
    U.v3('lightDir', Ld); U.v3('keyCol', V.mul(kc, I), P.ambient);
    if (P.klmode === 'spot') { const dK = Math.max(0.2, +P.kldist || 4) * R, cA = Math.max(1, +P.klcone || 30) * Math.PI / 180, soft = Math.max(0.01, +P.kledge || 0.4);   // the key as a spotlight, aimed at Emitter 1's centre
      U.v4('keySpot', Ld[0] * dK, Ld[1] * dK, Ld[2] * dK, 1); U.v4('keySpot2', Math.cos(cA), Math.cos(cA * (1 - soft)), P.klfall == null ? 1 : +P.klfall, dK); }
    else { U.v4('keySpot', 0, 0, 0, 0); U.v4('keySpot2', 0, 1, 0, 1); }
    U.m4('invVP', M4.inv(viewProj)); U.v4('air', P.airhaze, P.airdust, P.airg, P.airkey); U.v4('airLg', globalThis.__IIglow ? P.airglow : 0, 0, 0, 0);
    U.v4('bokeh', Math.round(P.bokblades), P.bokrim, P.bokrot * Math.PI / 180, P.bokeh === 'on' ? 1 : 0); out.air = P.airhaze > 0.001 || P.airdust > 0.001;
    U.v3('rimDir', rimDir); U.v3('rimCol', V.mul(hexRGB(P.rimCol), P.rim), 8 - 6.5 * P.rimw);
    const lensK = Math.tan(17.5 * Math.PI / 180) / Math.tan(fov / 2), n = env.count;
    U.v4('size', P.psize * lensK, (1 + 0.6 * unsettled) * P.popac * (P.blend === 'add' ? 524288 / n : 1), P.pvary, P.pedge * calm);
    U.v4('spark', P.sparkle, P.sdens * 0.35, P.srate, P.slen); U.v3('sparkCol', hexRGB(P.sparkCol), P.sglow); U.v4('sparkB', P.sshade, P.scols, P.slines, P.slinks === 'no' ? 1 : 0); U.v4('sparkW', { all: 0, shape: 1, outer: 2, inner: 3 }[P.swhere] || 0, 0, 0, 0);
    const ekb = env01(G.brk), smear = P.streak > 0.001 || P.rgbsplit > 0.001 || ekb > 0.001;
    U.v4('motion', P.streak, P.rgbsplit + ekb * 2.0, 1, smear && S.motionLive && !env.paused ? 0.2 / Math.max(rawDt, 1 / 240) : 0);
    S.motionLive = smear;
    U.v4('pin', P.pin, P.grid); U.v4('look', P.formsh, 0, P.hspread, P.farside);
    U.v4('fog', P.fogstart, Math.max(P.fogend, P.fogstart + 0.2), P.fog, 0);
    U.v4('tDof', P.fauto === 'on' ? camDist : P.focus, P.dof * calm, P.fband, 0);     // (auto: focused on the point the camera looks at)
    U.v4('tRim', 0, 0, P.daynight, 0.03 + 0.6 * P.terminator); U.v3('tAtmo', hexRGB(P.atmoCol), P.atmo); U.v4('tAtmoK', 0, P.pnear, P.ssize);
    U.v3('tLow', [0, 0, 0]); U.v3('tHigh', [1, 1, 1]); U.v3('tColCol', hexRGB(P.colCol), P.colbright);
    U.v4('sShape', ...S.sh); U.v4('sShape2', S.donut, S.nB, S.shapeT, S.safe);
    U.v4('sDef', ...S.def); U.v4('sWarp', ...S.warp); U.v3('sDown', S.down, P.melt); U.v4('sBreath', ...S.breath, 0);
    U.v4('sFlow', P.speed * S.flowMul, P.turb, P.scale, P.cling);
    U.v4('sFlow2', P.loosen, P.thick, 6 * Math.pow(0.05, P.momentum), P.life > 3.0 ? 0 : 1 / P.life);   // (forever: they never die)
    U.v4('sImm', P.immeven, P.life > 3.0 ? 1 : 0, P.immstray === 'respawn' ? 1 : 0, 0);
    U.v4('sFlow3D', P.f3roll || 0, P.f3size || 1, P.f3shear || 0, 0);
    U.v4('sEmitM', P.femspeed ?? 1, P.femspread ?? 0.3, P.femgrav ?? 0, P.femdrag ?? 0); U.v4('sEmitM2', P.femturb ?? 0, P.femlife || 2, P.femscale || 1, P.femlifevar ?? 0); U.v4('sEmitM3', P.femfade ?? 0.12, P.femfadein ?? 0.03, P.fempuffrate ?? 3, 0);   // (?? not ||: a 0 launch speed means none)
    U.v4('sFlow3', P.fdetail, P.fpitch, P.vrspin * 0.35 * ringW, S.shp.b === 4 || S.shp.b === 7 || S.shp.b === 12 ? 1 : 0);
    U.v3('sSeed', S.seed, fw);
    { /* lightning */
      const E = env.paused ? 0 : sdt;
      if (P.bmode === 'random') { if (Math.random() < P.brate * E) triggerStrike(P); bolt.lastBeat = null; }
      else if (P.bmode === 'beat' || P.bmode === 'bar') { const b = Math.floor(beats / (P.bmode === 'bar' ? 4 : 1)); if (bolt.lastBeat !== null && b !== bolt.lastBeat) triggerStrike(P); bolt.lastBeat = b; }
      else bolt.lastBeat = null;
      if (bolt.t >= 0) {
        bolt.t += E;
        if (!bolt.jolted && bolt.t >= bolt.lead) { bolt.jolted = true; if (P.bjolt > 0.001) { triggerRipple(bolt.start, P.bjolt * 1.3); triggerRipple(bolt.tip, P.bjolt * 0.7); } }
        if (bolt.t > bolt.life) bolt.t = -1;
      }
      const alive = bolt.t >= 0, ev = alive && bolt.t <= bolt.end ? boltEnv(bolt.t) : 0;
      const wid = Math.max(0.005, P.bwidth * R), aReach = Math.max(wid, P.breach * R), inLeader = alive && bolt.t < bolt.lead, eR = P.bemit > 0.001 ? P.bemitr * R : 0;
      U.v4('bBolt', ev * (P.bint > 0 ? 1 : 0), wid, alive ? (inLeader ? bolt.t / bolt.lead * bolt.maxO : 99) : 0, alive ? bolt.segs : 0);
      if (alive) U.v4('bBound', bolt.center[0], bolt.center[1], bolt.center[2], bolt.rad + Math.max(wid * 3, aReach, eR * 3));
      U.v4('bEmit', P.bemit * 1.5, Math.max(0.01, eR), inLeader ? 1 : 0, bolt.inside ? 1 : 0);
      const a0 = alive ? afterAmt(P, bolt.t, bolt.lead) : 0;
      if (prevBolt.t >= 0) { prevBolt.t += E; if (afterAmt(P, prevBolt.t, prevBolt.lead) <= 0 && prevBolt.t > prevBolt.lead) prevBolt.t = -1; }
      const a1 = prevBolt.t >= 0 ? (prevBolt.t < prevBolt.lead ? 0.6 : afterAmt(P, prevBolt.t, prevBolt.lead)) : 0;
      U.v4('bBolt2', a1 > 0 ? prevBolt.segs : 0, a1, a0, aReach / wid);
      U.v4('bBound2', prevBolt.center[0], prevBolt.center[1], prevBolt.center[2], prevBolt.rad + aReach);
      const pr = 0.35 * R;
      U.v4('bPull', ev > 0.001 ? P.bpull * Math.min(ev, 1.2) : 0, pr, alive ? bolt.rad + pr * 2.5 : 0, ev > 0.001 ? P.bpush * Math.min(ev, 1.2) : 0);
      U.v3('bCol', hexRGB(P.boltCol).map((v) => v * P.bint), 0.12 + 3.4 * P.bafall * P.bafall);
      S.boltT = (S.boltT || 0) + E; U.v4('bMisc', P.bcrackle, S.boltT, 0, 0);
      if (bolt.dirty) { env.engine.writeLanes(TABLE_BOLT, boltData); bolt.dirty = false; }
    }
    { /* emitters */
      const Em = S.em, per = Math.round(P.emcount * 4096), motes = Math.round(P.lnmotes);
      if (!env.paused) Em.clock += sdt;
      if (P.emcount > 0.005) {
        if (P.emfire === 'beat') { const bt = Math.floor(beats / +P.emevery); if (Em.beat !== null && bt !== Em.beat) emitBurst(P); Em.beat = bt; } else Em.beat = null;
        if (P.emfire === 'random' && Math.random() < P.emrate * sdt) emitBurst(P);
      }
      const end = env.count - motes, start = Math.max(0, end - per * 8);
      U.v4('sEmR', start, P.emcount > 0.005 ? end : start, Em.clock, 0); S.spark = [start, P.emcount > 0.005 ? end : start];
      Em.data.forEach((d, k) => { U.a4('sEm', k, d[0], d[1], d[2], d[3]); U.a4('sEmN', k, d[4], d[5], d[6], d[7]); });
      U.v4('sEmP', P.emspeed * R * 0.4, P.emspread, P.emgrav * R * 0.4, P.emdrag); U.v4('sEmP2', P.emlife, P.emsize, P.emturb, Math.max(1, per));
      const emK = P.emopac * 0.45 / Math.sqrt(Math.max(P.emcount, 0.05) / 0.3);
      U.v3('sEmCol', hexRGB(P.emCol).map((v) => v * emK)); U.v3('sEmHot', hexRGB(P.emHot).map((v) => v * emK * 1.3));
    }
    U.v4('sBurst', ...S.burst); U.v4('sBurst2', P.bpow * S.burstScale, S.gather.type, S.gather.e, P.gpow);
    let ripOn = 0;
    S.ripples.forEach((r, i) => { U.a4('sRip', i, ...r); U.data[U.map.sRipA + i] = S.rippleAmp[i]; if (r[3] >= 0) ripOn = 1; });
    U.v4('sRipP', P.rh, P.rs, P.rw, ripOn);
    const opR = 0.85 * half, opN = Math.min(env.shadowN || env.count, 1048576), shRw2 = 1.5 * Math.sqrt((globalThis.__IIsh || { S: 1024 }).S / 256) * 2 * half / (globalThis.__IIsh || { S: 1024 }).S;   // (depth spans every caster near Emitter 1; how dark each particle casts goes by this emitter's own footprint, so a bigger map doesn't darken it)
    U.v4('sLook', P.wrap, P.shadow, Math.pow(0.04, Math.max(0, Math.min(1, +P.shthru || 0))), P.sheen);   // z [light 2026-12-17] how fast the light dies inside the mass (1 = as before)
    U.v4('sLook2', P.glass, opR, 3 * (1.9 * R) * (1.9 * R) / (opN * shRw2 * shRw2), tail);
    U.v3('sCol', hexRGB(P.partCol));

    /* sim steps: always at least one, so the deformers stay live; fast-forward takes extra, smaller steps */
    if (env.paused) out.steps.push(0); else {   // (a jump's burst takes up to Quality smaller steps, so the fast-forward stays smooth)
      const sub = S.jumpJ > 1.0001 ? Math.max(Math.ceil(ms), Math.min(Math.round(P.ftjsteps || 4), Math.ceil(ms * S.jumpJ))) : Math.max(1, Math.ceil(ms));
      for (let i = 0; i < sub; i++) out.steps.push(dt * ms / sub); }
    {
      /* THE FINISH's film side (used by both responses): Slipstream's developing. Bloom from four halvings, halation, anamorphic streaks, a split that follows whatever moves, a light leak, gate weave. */
      const asp = env.aspect, un = S.lnUnit || Tracer.ZK * R, clk = S.lnClock || 0, cl = (v, m) => Math.max(-m, Math.min(m, v)), linC = (h) => hexRGB(h).map((v) => Math.pow(v, 2.2));
      const br = P.bradius * 2, w1 = Math.min(1.2, br * 0.6), w2 = Math.min(1.6, Math.max(0, br - 0.5) * 0.8), bn = 1 / (1 + w1 * (1 + w2));
      const f = new Float32Array(76), bg = hexRGB(P.bgCol), hc = linC(P.fhalCol), sc = linC(P.fstreakCol), lc = linC(P.fleakCol);
      const sm = P.fsplitmo, sa = 0, dirAmt = 0;   /* the frame split itself is the kit's Colour split now */
      const C = S.camV || { vy: 0, vp: 0, vd: 0 };
      const wv = P.fweave * env.PR, t = clk, Wd = env.W * env.PR, Hd = env.H * env.PR;
      const wx = (Math.sin(t * 5.3) + Math.sin(t * 8.7 + 1) * 0.7 + Math.sin(t * 13.1 + 2) * 0.4) / 2.1, wy = (Math.sin(t * 4.1 + 3) + Math.sin(t * 9.9 + 0.5) * 0.7 + Math.sin(t * 15.7 + 4) * 0.4) / 2.1;
      f.set([P.expo, P.bloom * bn * 1.6, P.vignette, P.film, clk, asp, P.fhal * bn, P.fhalthr, bg[0], bg[1], bg[2], Math.max(-3, Math.min(3, P.flens + (reduceMotion ? 0 : lensEnv(P)) * P.klens * 2.4)), hc[0], hc[1], hc[2], 0,
        sc[0], sc[1], sc[2], P.fstreak > 0 ? P.fstreak * 1.2 : 0, Math.cos(sa) * dirAmt / asp, Math.sin(sa) * dirAmt, 0, sm,
        cl(-C.vy * 0.02 * sm, 0.03) / asp, cl(C.vp * 0.02 * sm, 0.03), cl(-C.vd * 0.012 * sm, 0.02), 0, -9, -9, 0.01, 0, 0, 0, wx * wv / Wd, wy * wv / Hd]);
      const vp = M4.mul(S.proj, M4.mul(S.view, S.modelE)), scaleAt = (w) => 1 / Math.tan(fov / 2) / (2 * Math.max(w / un, 0.2));
      const uvOf = (q) => { const w = vp[3] * q[0] + vp[7] * q[1] + vp[11] * q[2] + vp[15]; return [(vp[0] * q[0] + vp[4] * q[1] + vp[8] * q[2] + vp[12]) / w * 0.5 + 0.5, (vp[1] * q[0] + vp[5] * q[1] + vp[9] * q[2] + vp[13]) / w * 0.5 + 0.5, w]; };
      let lk = P.fleakbase, la = P.fleakang * Math.PI / 180, best = 0;
      const E = S.lnEv;
      if (E) for (let k = 0; k < 6; k++) {
        const kind = E.kind[k], age = clk - E.t0[k]; if (!kind || age < 0) continue;
        if (kind === 1 && age <= LB.life * 1.6) { const kk = age / (LB.life * 1.6), en = Math.min(1, age / 0.12) * (1 - kk) * (1 - kk) * P.fleak; lk += en; if (en > best) { best = en; la = E.ang[k]; } }
        const life = kind === 1 ? LB.life : LB.rlife; if (age > life) continue;
        const u = uvOf(E.p[k]); if (u[2] < 0.1 * un) continue;
        const sc2 = scaleAt(u[2]), kk = age / life, o = 36 + k * 4;
        f[o] = u[0]; f[o + 1] = u[1];
        if (kind === 1) { const front = LB.speed * age; f[o + 2] = front * sc2; f[o + 3] = (0.16 + front * 0.13) * sc2 * 1.3; f[60 + k] = LB.str * (1 - kk) * (1 - kk) * 0.05; }
        else { f[o + 2] = (LB.rsp * age - LB.rlen * 0.4) * sc2; f[o + 3] = LB.rlen * 0.9 * sc2; f[60 + k] = LB.rh * Math.pow(1 - kk, 1.5) * 0.07; }
      }
      const PV = S.ptrUV || (S.ptrUV = { ok: false, x: 0, y: 0, vx: 0, vy: 0 });
      if (S.linesOn && S.lvPtr > 0.002) {
        const u = uvOf(S.ptr);
        if (u[2] > 0.1 * un) {
          if (PV.ok && rawDt > 0) { const kf = 1 - Math.exp(-rawDt * 10); PV.vx += ((u[0] - PV.x) / rawDt - PV.vx) * kf; PV.vy += ((u[1] - PV.y) / rawDt - PV.vy) * kf; }
          PV.x = u[0]; PV.y = u[1]; PV.ok = true;
          f[28] = u[0]; f[29] = u[1]; f[30] = S.lvPtr * R / un * scaleAt(u[2]); f[32] = cl(PV.vx * 0.02, 0.03); f[33] = cl(PV.vy * 0.02, 0.03);
        }
      } else { PV.ok = false; PV.vx = PV.vy = 0; }
      f[68] = Math.cos(la); f[69] = Math.sin(la); f[70] = lk; f[71] = clk; f[72] = lc[0]; f[73] = lc[1]; f[74] = lc[2]; f[75] = Math.sin(t * 3.3 + 1.3) * wv * 0.00025;
      out.film = { refr: [P.frefr + kA * P.krefr * 1.2, P.frefrrad, P.frefrdisp], streak: P.fstreak, sdir: [Math.cos(P.fstreakang * Math.PI / 180), Math.sin(P.fstreakang * Math.PI / 180)], slen: P.fstreaklen, sthr: P.fstreakthr, w1, w2, fin: f };
    }
    out.shadow = P.shadow > 0.001;
    { /* the light grid, backlit scattering, the sky */
      const on = lgOn(P); out.lgrid = on;
      // (the grid fits the shape, not the outer layer: stretching it out there would coarsen it and change how the shape itself is lit)
      const ext = Math.max(1.55 * R * (1 + Math.max(0, P.stretch)) * Math.max(1, S.box[0], S.box[1], S.box[2]), env.gridR || 0, S.fieldOn ? Math.max(...S.fieldB) * 1.05 : 0);   // (fitted to the emitters' own shapes, as one shape's is)
      const n = Math.max(1, (env.sceneCount || env.count) * (1 - Math.min(0.95, P.lines)) * (1 - 0.9 * Math.min(1, P.nouter) * (1 - Math.min(0.95, P.fill)))), occ = LG * LG * LG * 0.025;   // a surface fills about 2.5% of the grid's cells
      const stride = Math.max(1, Math.round(n / 131072));
      U.v4('lgBox', ext, occ / n, P.lgshadow * 14, P.lgao * 2.5);
      /* the simulated air [2026-12-19] lives in the same box; its step is this frame's, held down so a slow frame cannot throw it */
      out.smoke = P.smoke > 0.001 ? { n: +P.smgrid || 160, res: P.smres } : null;                      // (smoke needs the air to carry it, so it runs the air too, whether or not the particles ride it)
      out.fluid = P.flair > 0.001 || out.smoke ? { iters: Math.max(2, Math.round(P.flsolve / 2) * 2) } : null;
      U.m4('scM', S.model); U.v4('smP', P.smthick, P.smfade, P.smrise * 0.15, P.smoke); U.v4('smQ', ...hexRGB(P.smcol), P.smkey); U.v4('smL', P.smshadow, P.smamb, P.smg, P.smpuff);
      let again = 0; if (out.smoke) { const a = S.wisp || 0, b = a + Math.min(Math.max(rawDt, 0), 1 / 20) / WISPT; again = Math.floor(b) > Math.floor(a) ? 1 : Math.floor(b + 0.5) > Math.floor(a + 0.5) ? 2 : 0; S.wisp = b % 64; } else S.wisp = 0;
      U.v4('flR', 0.6 * P.flplobes, out.smoke ? P.smswell : 0, S.wisp, again); U.v4('smO', ...hexRGB(P.smold), P.smcool); U.v4('smT', ...hexRGB(P.smtintcol), P.smtint);
      U.v4('smD', P.smbillow, P.smsharp, P.smlife > 59.5 ? 0 : P.smlife, P.smsoft); U.v4('smM', P.smsoot, P.sminner, P.smedge, P.smiri);
      U.v4('smR', P.smlights, on ? P.smbounce : 0, P.smcast, on ? P.smtake : 0); U.v4('smE', ...hexRGB(P.smglowcol), P.smglow); U.v4('smW', ...hexRGB(P.smrimcol), P.smrim);
      U.v4('smA', ...hexRGB(P.smshcol), Math.round((+P.smgrid || 160) * 0.75)); U.v4('smI', P.smiriscale, P.smirishift, P.smwisp, P.smwispsize); U.v4('smI2', 2 * Math.tan(P.cfov * Math.PI / 360) / Math.max(2, smokeSize(env.W * env.PR, env.H * env.PR, P.smres)[1]), P.smlift, P.flpkind === 'burst' ? 60 : 12, 0);
      U.v4('flBox', ext, Math.min(Math.max(rawDt, 0), 1 / 20), S.shown.sim, P.flstir); U.v4('flP', P.flcurl, P.flrest, P.flturb, P.flturbscale);
      U.v4('flQ', FN * FN * FN * 0.025 / n, P.flturbspeed, P.flprag, 0);
      { const PU = globalThis.__IIpuffs || [];           // the puffs alive now (app.js keeps them), from scene space into the box
        for (let k = 0; k < 6; k++) { const q = out.fluid ? PU[k] : null;
          if (!q) { U.a4('flE0', k, 0, 0, 0, 0); U.a4('flE1', k, 0, 0, 0, 0); U.a4('flE2', k, 0, 1, 0, 0); continue; }
          U.a4('flE0', k, q.p[0] / ext * 0.5 + 0.5, q.p[1] / ext * 0.5 + 0.5, q.p[2] / ext * 0.5 + 0.5, q.r / (2 * ext));
          const left = Math.max(0, 1 - q.t / q.len);
          if (!q.burst) { U.a4('flE1', k, q.v[0] / (2 * ext), q.v[1] / (2 * ext), q.v[2] / (2 * ext), q.blast * left); U.a4('flE2', k, P.smpuff * 6, 1, q.seed || 0, 0); continue; }
          /* In a burst [2026-12-29], exactly as Particles 3D blows one: nearly all of it at once (3 (1-t)^2, which adds up to 1 over the puff), its throw dying away
             with it, and its smoke born in a narrower source (Taper) that the blast then tears open. It gives off the same amount whatever its size */
          const env3 = 3 * left * left / q.len, src = q.r / (2 * ext) * q.taper;
          U.a4('flE1', k, q.v[0] / (2 * ext) * left, q.v[1] / (2 * ext) * left, q.v[2] / (2 * ext) * left, Math.max(1e-4, q.blast * env3 * 5));
          U.a4('flE2', k, P.smpuff * 0.0286 * env3 * 0.018 / Math.pow(Math.max(src, 1e-3), 3), q.taper, q.seed, 0); } }
      U.v4('lgP', P.lgbounce * 1.6, occ / n * 2.0, on && P.shadow < 0.001 && P.lgshadow > 0.001 ? 1 : 0, stride);
      U.v4('lScat', P.scatg, P.scatter, P.keysoft, 0);
      U.v4('skyTop', ...hexRGB(P.skyCol).map((v) => v * 0.6), P.skyamt); U.v3('skyBot', hexRGB(P.groundCol).map((v) => v * 0.6));
    }
    out.calm = calm; out.kick = [kA * P.ksat * 1.2, kA * P.ksat * 0.8, kA * P.ksat * 1.6];
    out.brk = ekb; out.brkSeed = G.brk ? G.brk.seed + Math.floor(S.realT * 24) * 0.13 : 0; out.stT = S.stT;
    return out;
  }
  function preStep(h, P, first, k) {
    S.flowT += h * P.speed * S.flowMul * (S.jumpJ == null ? 1 : S.jumpJ) * (P.fchange == null ? 1 : +P.fchange);   // (jump: the flow's own currents fast-forward too)
    UNI.v4('time', h, S.shown.sim, S.flowT, S.sparkT); UNI.set1('count', 3, first ? 1 : 0);
    UNI.v4('tBlast', k === 0 ? S.blastNow : 0, S.blastDir || 0, S.maxD || 2.5, 0);
  }

  return {
    state: S, geo: { project, normalAt, sdfJS }, shapeWGSL: SDF, features, keyOf, buildSim, buildSolid, buildShade, update, preStep, warm: 90,
    reseed() { S.seed = [Math.random() * 50, Math.random() * 50, Math.random() * 50]; S.flowT = 0; },
    ray(ndc) { if (!S.proj) return null; const v = S.view, x = (ndc[0] + S.proj[8]) / S.proj[0], y = (ndc[1] + S.proj[9]) / S.proj[5];
      const dw = V.norm([v[0] * x + v[1] * y - v[2], v[4] * x + v[5] * y - v[6], v[8] * x + v[9] * y - v[10]]); return { o: camLocal(), d: M4.dirT(S.model, dw) }; },
    tap(ndc) { const hit = pick(ndc, true); if (hit) triggerRipple(hit, 1); },
    dbl(ndc) { const at = pick(ndc, true) || undefined; triggerBurst(at); },
    actions: { burst: () => { triggerBurst(); }, intro: () => { S.lnT0 = S.lnClock || 0; }, strike: (P) => triggerStrike(P), emit: (P) => emitBurst(P),
      shuffleLights: () => { S.fl.forEach((L) => { L.dir = V.rand(); L.axis = V.rand(); L.off = V.rand(); L.r = L.r.map(() => Math.random()); L.hue = Math.random(); L.init = false; }); S.cluster.dir = V.rand(); }, ripple: () => triggerRipple(), collapse: () => triggerGather(1), spread: () => triggerGather(2), pulse: (P) => triggerPulse(P),
      kick, shockwave: () => shockwave(), glitch: (P) => fireGlitches(P, true), newRelief },
  };
})();
const Field = makeField(1);
