/* Emitters · app.js: the page: panel, presets, hiding rules, pointer, the frame loop.
   One of nine plain scripts loaded in order by index.html (base, shaders, engine, sim, light, field, lines, network, app); they share one
   global scope, exactly as when they were one script. `npm run save` puts them back into one file for a saved version. */
'use strict';
/* ===================================================================== APP
   Panel, presets, input and the frame loop. Everything here is plain data flowing into the engine:
   panel values -> Field.update() -> uniforms + a frame description -> engine.simStep / engine.render.
   ============================================================================================ */
(async function () {
  if (window.Confluence && Confluence.render) Confluence.render.busy = () => true;   // not started yet: a stepped clock (renders, checks) holds until the frame loop runs
  const canvas = $('c');
  let engine;
  try { engine = await createEngine(canvas); } catch (e) { if (window.Confluence && Confluence.render) Confluence.render.busy = null; fail(e.message); return; }
  let looping = false;
  if (window.Confluence && Confluence.render) Confluence.render.busy = () => !engine.lost && (!looping || engine.pending > 0 || engine.reading > 0);   // renders and checks wait for the start and for shaders still compiling

  const narrow = window.innerWidth < 820;
  const COUNTS = [65536, 131072, 262144, 524288, 1048576, 2097152, 4194304].filter((n) => n <= engine.maxCount);
  const LC = [8192, 16384, 32768, 65536, 131072, 262144, 524288, 1048576, 2097152, 4194304].filter((n) => n <= engine.maxCount);   // a layer's particle count
  const LCMIN = -6;                                // [few 2026-12-15] below the list: each step down halves again, to 128 (the settings count steps from 8k = 0, so saved looks keep their amounts)
  const lcN = (v) => { const r = Math.max(LCMIN, Math.min(LC.length - 1, Math.round(v))); return r < 0 ? LC[0] >> -r : LC[r]; }, lcAt = (n) => Math.max(0, LC.findIndex((x) => x >= n));
  const fmtLC = (v) => { const n = lcN(v); return n >= 1048576 ? (n / 1048576) + 'M' : n >= 1024 ? Math.round(n / 1024) + 'k' : String(n); };
  const fmtCount = (v) => { const n = COUNTS[Math.round(v)]; return n >= 1048576 ? (n / 1048576) + 'M' : Math.round(n / 1024) + 'k'; };
  const f2 = (v) => v.toFixed(2), pct = (v) => Math.round(v * 100) + '%', times = (v) => v.toFixed(2) + '×', deg = (v) => Math.round(v) + '°';
  const offOr = (f) => (v) => (Math.abs(v) < 0.005 ? 'off' : f(v));
  const int = (v) => String(Math.round(v));
  const secs = (v) => v.toFixed(2) + ' s';
  const sl = (k, label, min, max, step, value, format, tip, extra) => Object.assign({ k, label, min, max, step, value, format, tip }, extra);
  const ch = (k, label, value, options, tip) => ({ k, type: 'chips', label, value, options, tip });
  const sub = (text) => ({ type: 'sub', text });
  const EVERY = [[0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar'], [8, '2 bars']];

  /* ------------------------------------------------------------ panel -------------------- */
  /* ------------------------------------------------------------ what the engine sees ----------
     A few panel controls stand for several engine settings. derive() lays them over the panel's values, once a
     frame: the shares in Population (each a share of all the particles) become the nested shares the kernel deals
     out, Flowing depth becomes the coat thickness, the loosening and the band for smoke and swarms, and the one
     arrangement list chooses the open field's homes too. The panel itself keeps only what you set. */
  function layers(V) {                             // each layer's own particles and the class its mode gives them
    const on = (m, off) => m && m !== off;
    const S = on(V.lmode, 'off') ? lcN(V.lcount) : 0, I = on(V.imode, 'off') ? lcN(V.icount) : 0, O = on(V.omode, 'off') ? lcN(V.ocount) : 0, C = on(V.incoat, 'none') && +V.inner > 0 ? lcN(V.ccount) : 0;
    let N = S + I + O + C || 1024; const k = N > engine.maxCount ? engine.maxCount / N : 1;   // over what the GPU allows: every layer shrinks alike
    N = Math.max(1024, Math.round(N * k / 1024) * 1024);
    return { S: S * k, I: I * k, O: O * k, C: C * k, N };
  }
  /* ------------------------------------------------------------ EMITTERS --------------------
     Four emitters, each a population of its own: a shape, its particles and their motion. Emitter 1 keeps the plain
     setting names; the others carry the same settings as e2_…, e3_…, e4_…. Everything else (light, forces, the
     network, the finish) is shared. Each emitter's mode and place become the one layer the engine knows how to run:
     On it is the shape's own layer, Inside it the volume layer, Around it the far shell. */
  const NE = 3, EK = new Set();                    // EK: the per-emitter settings (filled from the panel's groups below)
  const ek = (e, k) => (e === 1 ? k : 'e' + e + '_' + k);
  const eOn = (V, e) => V[ek(e, 'eon')] !== 'off';
  function emitterValues(V, e) {                   // this emitter's settings laid over the shared ones
    const D = Object.create(V);
    if (e > 1) EK.forEach((k) => { const v = V[ek(e, k)]; if (v !== undefined) D[k] = v; });
    const par = parentOf(V, e);
    if (par && V[ek(e, 'eform')] === 'parent') {      // the parent's shape, deform and relief, at its own scale
      const PV = emitterValues(V, par); FORMK.forEach((k) => { if (k !== 'size') D[k] = PV[k]; }); D.size = (+PV.size || 1) * (+V[ek(e, 'escale')] || 0.6);
    }
    D.__pwall = !!(par && V[ek(e, 'erel')] !== 'orbit' && V[ek(e, 'ewall')] !== 'off');
    const fe = (k) => D[k] !== 'off';
    D.__emask = (fe('ef1') ? 2 : 0) | (fe('ef2') ? 4 : 0) | (fe('ef3') ? 8 : 0) | (fe('ef4') ? 16 : 0) | (fe('efl') ? 32 : 0);
    D.__elit = fe('efl') ? 1 : 0; D.__ecore = fe('efcore') ? 1 : 0; D.__ecast = fe('ecast'); D.__erecv = fe('erecv') ? 1 : 0;
    if (!fe('efwind')) D.wind = 0;
    let m = D.lmode, w = D.ewhere;
    if (m === 'lines' && +D.shape === 13) { m = 'flowing'; D.lmode = 'flowing'; }   // a cloud has no surface to draw lines on: its particles drift
    D.femit = m === 'emit' ? 1 : 0; if (m === 'emit') { m = 'flowing'; D.lmode = 'flowing'; w = 'surface'; }   // emit: born on its surface
    D.imode = 'off'; D.omode = 'off'; D.incoat = 'none'; D.inner = 0;
    if (w === 'inside') { D.imode = m === 'pinned' || m === 'swarm' ? m : 'smoke'; D.icount = D.lcount; D.lmode = 'off'; }
    else if (w === 'shell') { D.omode = m === 'lines' ? 'flowing' : m; D.ocount = D.lcount; D.lmode = 'off'; }
    if (+V.growon !== e) { D.tncount = 0; D.spike = 0; }   // tendrils and crust grow on one emitter (columns: each its own)
    if (e > 1) { D.emcount = 0; }                  // sparks fly from Emitter 1
    return D;
  }
  // PARENTS: Emitters 2-4 can belong to another emitter (never in a loop); Emitter 1 is the centre and belongs to none
  function parentOf(V, e) {
    if (e === 1) return 0;
    const p = Math.round(+V[ek(e, 'epar')] || 0); if (p < 1 || p > NE || p === e) return 0;
    for (let q = p, n = 0; q && n < NE; n++) { if (q === e) return 0; q = q === 1 ? 0 : Math.round(+V[ek(q, 'epar')] || 0); if (q === p) break; }
    return p;
  }
  const MODES_ALL = [['pinned', 'Pinned'], ['flowing', 'Flowing'], ['smoke', 'Smoke'], ['swarm', 'Swarm'], ['lines', 'Lines'], ['emit', 'Emit']], MODES_CLOUD = [['pinned', 'Pinned'], ['flowing', 'Drifting']];
  const isCloudE = (V, e) => +emitterValues(V, e).shape === 13;
  const FORMK = new Set();                         // the form settings a child can take from its parent (filled with EK)
  const deriveE = (V, e) => derive(emitterValues(V, e));
  let eClock = 0;                                  // the emitters' own clock, for orbits
  function eOffsetAt(V, e, depth) {
    const own = [+V[ek(e, 'epx')] || 0, +V[ek(e, 'epy')] || 0, +V[ek(e, 'epz')] || 0];
    const p = depth < NE ? parentOf(V, e) : 0; if (!p) return own;
    const b = eOffsetAt(V, p, depth + 1), o = [b[0] + own[0], b[1] + own[1], b[2] + own[2]];
    if (V[ek(e, 'erel')] === 'orbit') {
      const a = (+V[ek(e, 'eophase')] || 0) * Math.PI / 180 + eClock * (+V[ek(e, 'eospd')] || 0) * Math.PI * 2 / 10, r = +V[ek(e, 'eorad')] || 2.5, t = (+V[ek(e, 'eotilt')] || 0) * Math.PI / 180;
      o[0] += Math.cos(a) * r; o[1] += Math.sin(a) * r * Math.sin(t); o[2] += Math.sin(a) * r * Math.cos(t);
    }
    return o;
  }
  // the parent's wall, as this emitter's kernel sees it
  function parentWallU(V, e, offs) {
    const p = parentOf(V, e), rel = V[ek(e, 'erel')];
    if (!p || rel === 'orbit' || V[ek(e, 'ewall')] === 'off') return null;
    const PV = emitterValues(V, p), o = offs[p], m = offs[e];
    return { at: [o[0] - m[0], o[1] - m[1], o[2] - m[2]], shape: +PV.shape || 0, R: +PV.size || 1, side: rel === 'around' ? 2 : 1, box: [PV.bw / 1.5, PV.bh / 1.5, PV.bd / 1.5], donut: +PV.dthick || 0.28 };
  }
  // a look from Confluence (one shape with layers) comes back as emitters: the shape is Emitter 1, what lived inside it
  // Emitter 2, its outer layer Emitter 3 and the coat on the shape inside it Emitter 4; each takes the shape's settings
  function toEmitters(v) {
    const LAY = ['imode', 'icount', 'omode', 'ocount', 'incoat', 'ccount', 'inner', 'insize', 'inmove', 'inspeed'];
    if (!LAY.some((k) => k in v) && v.lmode !== 'off') return v;
    const copyTo = (e) => { EK.forEach((k) => { if (k in v) v[ek(e, k)] = v[k]; }); v[ek(e, 'columns')] = 0; v[ek(e, 'epx')] = 0; v[ek(e, 'epy')] = 0; v[ek(e, 'epz')] = 0; v[ek(e, 'eon')] = 'on'; v[ek(e, 'ewhere')] = 'surface'; };
    for (let e = 2; e <= NE; e++) v[ek(e, 'eon')] = 'off';
    if (v.imode && v.imode !== 'off') { copyTo(2); v.e2_ewhere = 'inside'; v.e2_lmode = v.imode; if ('icount' in v) v.e2_lcount = v.icount; }
    if (v.omode && v.omode !== 'off') { copyTo(3); v.e3_ewhere = 'shell'; v.e3_lmode = v.omode; if ('ocount' in v) v.e3_lcount = v.ocount; }
    if (v.incoat && v.incoat !== 'none' && +v.inner > 0) { copyTo(4); v.e4_shape = +v.inner === 2 ? 2 : 0; v.e4_size = Math.max(0.1, (+v.insize || 0.4) * (+v.size || 1)); v.e4_lmode = v.incoat; if ('ccount' in v) v.e4_lcount = v.ccount;
      ['lheight', 'rise', 'twist', 'bend', 'stretch', 'taper', 'melt', 'warp', 'hollow', 'breath'].forEach((k) => { if (ek(4, k) in v) v[ek(4, k)] = 0; }); }   // (the inner shape was plain)
    v.eon = v.lmode === 'off' ? 'off' : 'on'; v.ewhere = 'surface'; if (v.lmode === 'off') v.lmode = 'flowing';
    v.nfrom = 'all';                                  // its links ran between the layers: now between the emitters
    LAY.forEach((k) => delete v[k]);
    return v;
  }
  // columns used to grow on one emitter (Grow on) from shared settings: give them to that emitter, and none to the rest
  function colsToEmitters(v) {
    const g = +v.growon || 1;
    if (g > 1 && v[ek(g, 'columns')] === undefined) { COLK.forEach((k) => { if (k in v) v[ek(g, k)] = v[k]; }); v.columns = 0; }
    for (let e = 2; e <= NE; e++) if (v[ek(e, 'columns')] === undefined) v[ek(e, 'columns')] = 0;
    return v;
  }
  // the camera's old shifts (along its own sideways, up and forward) become a target in the scene
  // a look from Slipstream: its sheet of traced lines becomes Emitter 1 on Lines (Traced flow), its look the lines' look
  function slipIn(v) {
    if (!('lineContrast' in v && 'voidCount' in v && 'turbulence' in v)) return v;
    const W = 7.4, ZK = 2.6 / W, o = {}, n = (k, d) => (k in v ? +v[k] : d);
    Object.assign(o, { lmode: 'lines', lnfrom: 'traced', eon: 'on', ewhere: 'surface', shape: n('sphere', 0) > 0.5 ? 0 : 1,
      lncount: Math.min(1600, n('lines', 820)), lnorder: n('order', 0.5), lndir: n('direction', 0), lnlen: Math.min(1.6, n('length', 6.4) / W), lnwidth: Math.min(1, n('width', 4.4) / W),
      lndepth: Math.min(0.6, n('depth', 0.14) * ZK), lnturb: n('turbulence', 0.07), lnscale: n('scale', 0.45) / 0.6, trdetail: n('detail', 2), lnbundle: n('bundling', 0.4),
      lnwave: n('waveHeight', 0.03) * ZK / 0.3, lnwscale: n('waveScale', 0.6) / 0.6, lndrift: n('drift', 0.12), lnbase: n('baseFlow', 1), trmaxsp: n('lineSpeed', 0.8), trglide: n('glide', 1.3),
      trres: n('resolution', 256), trseed: n('seed', 27), lvcount: n('voidCount', 1), lvsize: n('voidSize', 0.72) * ZK, lvvar: n('voidVar', 0.5), trspread: n('voidSpread', 1.4), lvpush: n('voidPush', 1), lvdrift: n('voidDrift', 0),
      trsrc: n('sourceCount', 0), trsink: n('sinkCount', 0), trvort: n('vortexCount', 0), trsrcstr: n('sourceStrength', 0.7), trsinkstr: n('sinkStrength', 0.7), trvortstr: n('vortexStrength', 0.8), trcore: n('singCore', 0.12), trsrcshare: n('sourceShare', 0.2),
      lnspeedv: n('speedVar', 0.6), lnlag: n('inertia', 0.4), lnlagv: Math.min(1, n('inertiaVar', 1)), lnwhip: n('inertiaWhip', 0.8), lnscatter: Math.min(0.12, n('scatter', 0.004) * 4),
      lnineq: n('opacitySpread', 2), lncontrast: n('lineContrast', 0.7), lnclump: n('clump', 0.5), lnclumps: n('clumpScale', 34), lntwinkle: n('twinkle', 0.25), lnhi: n('highlights', 0.15), lnedge: n('edgeGlow', 1.2),
      lnshed: n('shedAmount', 0.22), lnthreadn: n('threadCount', 45), lnmotes: n('bokehCount', 0), lnintro: n('intro', 6), lnfog: n('fog', 0.25), dof: n('dof', 0.8) * 0.5, fauto: 'on', bloom: n('bloom', 0.45) });   // (Slipstream focuses on the subject)
    o.lcount = lcAt(Math.max(8192, n('count', 720) * 1000));   // (Slipstream counts its particles in thousands)
    if (v.trplaced == null && v.elements) o.trplaced = v.elements;
    if (v.colorDeep) o.lnDeep = v.colorDeep; if (v.colorMid) o.lnMid = v.colorMid; if (v.colorBright) o.lnBright = v.colorBright; if (v.sparkColor) o.lnSpark = v.sparkColor; if (v.background) o.bgCol = v.background;
    o.lncolmode = { Brightness: 0, 'Along the line': 1, Line: 2, Squeeze: 3, 'Across the field': 4, Depth: 5, Height: 6 }[v.colorMode] || 0;
    for (let e = 2; e <= NE; e++) o[ek(e, 'eon')] = 'off';
    // Slipstream's camera faces the sheet from its distance: the same here (its sheet unit is ZK of a shape size; its lens 38°)
    const zoomAt = (d) => Math.max(0.3, Math.min(6, 5.69 / Math.max(0.1, d * ZK)));
    o.caxis = 'sheet'; o.cfov = 38; o.celev = Math.max(-89, Math.min(89, 90 + n('pitch', -24))); o.corbit = n('yaw', 10); o.croll = n('roll', 0); o.zoom = zoomAt(n('distance', 3.4));
    o.cmove = n('moveDuration', 28); o.cmping = v.movePingPong === false ? 'off' : 'on'; o.cmorbit = n('endYaw', -10); o.cmelev = Math.max(-89, Math.min(89, 90 + n('endPitch', -12))); o.cmzoom = zoomAt(n('endDistance', 2.7));
    o.csway = n('sway', 0.3); o.cpar = n('parallax', 0.3);
    o.spin = 0;                                     // (Slipstream's sheet holds still; only its camera moves)
    if ('__tempo' in v) o.__tempo = v.__tempo;
    return o;
  }
  function camToTarget(v) {
    const px = +v.cpanx || 0, py = +v.cpany || 0, pz = +v.cpanz || 0;
    if (px || py || pz) { const az = (+v.corbit || 0) * Math.PI / 180; v.ctx = Math.cos(az) * px + Math.sin(az) * pz; v.cty = py; v.ctz = -Math.sin(az) * px + Math.cos(az) * pz; }
    delete v.cpanx; delete v.cpany; delete v.cpanz; return v;
  }
  const eOffset = (V, e) => eOffsetAt(V, e, 0);
  function derive(V) {
    const D = Object.create(V), L = layers(V), N = L.N;
    const cls = (m) => (m === 'pinned' ? 1 : m === 'lines' ? 3 : 0);
    D.__N = N; D.__L = L;
    // the engine's own shares, worked out from the layers: pinned first, then lines, then inside, the rest flows
    const pinC = (V.lmode === 'pinned' ? L.S : 0) + (V.imode === 'pinned' ? L.I : 0) + (V.omode === 'pinned' ? L.O : 0) + (V.incoat === 'pinned' ? L.C : 0);
    const lnC = V.lmode === 'lines' ? L.S : 0, inC = V.imode === 'smoke' || V.imode === 'swarm' ? L.I : 0;
    const pin = pinC / N, ln = lnC / N, fi = inC / N;
    D.pin = pin; D.lines = 1 - pin > 1e-4 ? ln / (1 - pin) : 0; D.fill = 1 - pin - ln > 1e-4 ? fi / (1 - pin - ln) : 0;
    D.surfmode = V.lmode === 'smoke' || V.lmode === 'swarm' ? V.lmode : 'flow';
    D.outmode = V.omode === 'smoke' || V.omode === 'swarm' ? V.omode : 'flow';
    D.inmode = V.imode === 'swarm' ? 'swarm' : 'smoke';
    D.nouter = L.O / N; D.noparts = 'same'; D.incoatn = L.C / Math.max(1, N - L.I - L.O);
    D.pinvol = V.imode === 'pinned' && L.I > 0 ? 1 : 0;
    D.layM = [cls(V.lmode), cls(V.omode), cls(V.incoat), V.imode === 'pinned' ? 1 : 2]; D.layI = L.I / N;
    const d = V.depth; D.thick = Math.min(1, d * 2); D.loosen = Math.max(0, d * 2 - 1); D.fsthick = Math.min(1, 0.05 + d);
    D.swell = 0; D.swscale = 1; D.swspeed = 0;                       // the relief's own swell gave way to Deform → Swell
    D.fdhome = V.grid > 0.4 ? 'scatter' : 'grid';
    D.gon = 'off'; D.gevery = 1; D.gchance = 0; D.glen = 0.4; D.gslicen = 24; D.gstep = 0.11; D.scanCol = '#9fe8ff'; D.gscan = 0; D.gslice = 0; D.gbreak = 0; D.gstutter = 0; D.gscrub = 0; D.gterrace = 0; D.gburst = 0;   // glitches are gone: a look saved with them plays without
    return D;
  }
  /* the Population readout: each layer's particles, and the total */
  let popNote = null;
  function popShow() {                            // each emitter's Particles note: what it has, and the scene's total
    if (!popNote || !popNote.length) return;
    const V = panel.values, f = (n) => (n >= 1048576 ? (n / 1048576).toFixed(n % 1048576 ? 1 : 0) + 'M' : Math.round(n / 1024) + 'k');
    const where = { surface: 'on its surface', inside: 'inside it', shell: 'around it' }, name = { pinned: 'pinned', flowing: 'flowing', smoke: 'smoke', swarm: 'swarm', lines: 'on lines', emit: 'emitted' };
    let total = 0; const line = [];
    for (let e = 1; e <= NE; e++) { const on = eOn(V, e), D = emitterValues(V, e), n = on ? layers(D).N : 0; total += n;
      line[e] = on ? f(n) + ' ' + name[V[ek(e, 'lmode')]] + ' ' + where[V[ek(e, 'ewhere')]] : 'off'; }
    popNote.forEach((el, i) => { const e = i + 1; let t = 'Particles: ' + line[e] + '. All emitters: ' + f(total) + '.';
      { const c = +V[ek(e, 'columns')] || 0; if (c > 0.001) t += ' ' + pct(c) + ' stand in columns.'; }
      if (V[ek(e, 'popb')] > 0.001) t += ' ' + pct(V[ek(e, 'popb')]) + ' are the second kind.';
      if (el.textContent !== t) el.textContent = t; });
  }
  const FE = [null];                                // the emitters' engines (filled once the first one exists)
  /* puffs in the simulated air [2026-12-19]: at most six alive, each a spot, a size, a throw and a blast that fades over its time */
  const PUFFS = []; let puffAcc = 0.999;   // (at rest nearly full: the first puff comes at once, also at the start of a video)
  globalThis.__IIpuffs = PUFFS;
  function puffNow(strength) {
    const V = panel.values; if (!(+V.flair > 0.001 || +V.smoke > 0.001)) return;
    const R = +V.size || 1, rnd = () => Math.random() * 2 - 1, ball = () => { for (;;) { const a = [rnd(), rnd(), rnd()], l = Math.hypot(a[0], a[1], a[2]); if (l <= 1 && l > 1e-3) return a; } };
    const at = ball().map((x) => x * R * V.flpspread), burst = V.flpkind === 'burst', irr = +V.flpirr || 0, vary = +V.flpvary; let d;
    if (vary >= 1) d = ball();                                 // thrown any way at all
    else {                                                   // thrown toward a place in the picture, give or take (Aim varies): also a little toward us or away
      const c = camPose(), a = (V.flpaim / 360 + (Math.random() - 0.5) * vary) * Math.PI * 2, near = (Math.random() - 0.5) * 1.6 * vary, M = Field.state && Field.state.model;
      const w = [0, 1, 2].map((i) => Math.cos(a) * c.right[i] + Math.sin(a) * c.up[i] + near * c.dir[i]); d = M ? M4.dirT(M, w) : w;
    }
    const dl = Math.hypot(d[0], d[1], d[2]) || 1, big = irr > 0 ? 1 + irr * 0.4 * (Math.random() - 0.5) : 1;
    if (PUFFS.length >= 6) PUFFS.shift();
    PUFFS.push({ p: at, r: R * V.flpsize * big, v: d.map((x) => x / dl * R * V.flpthrow), blast: V.flpblast * (strength == null ? 1 : Math.max(0.1, +strength)), t: 0, len: Math.max(0.03, +V.flplen),
      burst, taper: burst ? 1 - 0.75 * V.flptaper * Math.min(1, V.flpthrow / 0.65) : 1, seed: burst ? 0.01 + Math.random() * 97 : 0 });
  }
  function puffStep(dt) {
    for (let i = PUFFS.length - 1; i >= 0; i--) { PUFFS[i].t += dt; if (PUFFS[i].t >= PUFFS[i].len) PUFFS.splice(i, 1); }
    const V = panel.values;
    if ((+V.flair > 0.001 || +V.smoke > 0.001) && +V.flprate > 0.001) { puffAcc += dt * V.flprate; while (puffAcc >= 1) { puffAcc -= +V.flpirr > 0 ? 1 + V.flpirr * 0.5 * (Math.random() - 0.5) : 1; puffNow(1); } } else puffAcc = 0.999;
  }
  const act = (id) => () => { FE.forEach((F, e) => { if (F && F.actions[id]) F.actions[id](deriveE(panel.values, e), engine); }); };
  let paused = false, panel = null;
  /* Nudge: the look and motion of what is on screen shifted a little, at random */
  /* Quick switches: each turns a thing off, and back on to how it was set (or a sensible default) */
  const quickMem = {};
  const QUICK = [
    { label: 'Strobe', key: 'lstrobe', isOn: (v) => v !== 'off', off: 'off', dflt: 'tempo' },
    { label: 'Light strobe', key: 'flstrobe', isOn: (v) => v !== 'off', off: 'off', dflt: 'tempo' },
    { label: 'Sparkle', key: 'sparkle', isOn: (v) => v > 0.001, off: 0, dflt: 1 },
  ].map((q) => Object.assign(q, { flip() { const v = panel.values[q.key]; if (q.isOn(v)) { quickMem[q.key] = v; panel.set(q.key, q.off); } else panel.set(q.key, quickMem[q.key] != null ? quickMem[q.key] : q.dflt); } }));
  function quickShow() {
    if (typeof panel === 'undefined' || !panel) return;
    const btns = panel.element.querySelectorAll('.ctl-pane[data-tab="quick"] .ctl-btns button');
    btns.forEach((b) => { const base = b.dataset.base || b.textContent; const q = QUICK.find((x) => x.label === base); if (!q) return; b.dataset.base = base;
      const on = q.isOn(panel.values[q.key]); b.textContent = base + (on ? ' · on' : ' · off'); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.style.opacity = on ? '1' : '0.55'; });
  }
  const NUDGE = 'speed turb scale fdetail psize pvary popac pedge bloom bradius expo celev corbit hue hcol fastmix sparkle lightInt ambient rim elev light wrap depth lnturb lnscale lnbundle lnwave lnspeed lnspeedv lncon lnoff lncycle ncspread nlpn nhub'.split(' ');
  function nudge() {
    const defs = {}; TABS.forEach((t) => t.groups.forEach((g) => g.rows.forEach((r) => { if (r && r.k && r.min != null && r.type !== 'chips') defs[r.k] = r; })));
    for (const k of NUDGE) {
      const d = defs[k]; if (!d || panel.values[k] == null) continue;
      const span = d.max - d.min, v = panel.values[k] + (Math.random() * 2 - 1) * span * 0.12;
      const st = d.step || 0.01; panel.set(k, Math.min(d.max, Math.max(d.min, Math.round(v / st) * st)));
    }
  }
  const OLD_TABS = [
    { id: 'play', name: 'Play', groups: [
      { name: 'Master', rows: [{ type: 'buttons', buttons: [{ label: 'Nudge', onClick: () => nudge() }, { label: 'Reset everything', onClick: (p) => p.reset() }] }, sl('mspeed', 'Master speed', 0, 3, 0.01, 1, (v) => (v < 0.005 ? 'frozen' : v.toFixed(2) + '×'), 'Scales time for everything that moves. The tempo and your pointer stay in real time. Saved looks don’t change it.')] },
      { name: 'Sequencer', rows: [
        { type: 'note', text: 'Sequencer: no steps yet. Set the picture up, press Add step, change it, add another. Play runs through them in time with the tempo.' },
        { type: 'buttons', buttons: [{ label: 'Add step', onClick: () => seqAdd() }, { label: 'Play', onClick: () => seqToggle() }] },
        { type: 'buttons', buttons: [{ label: 'Remove last', onClick: () => { seq.steps.pop(); seqSave(); } }, { label: 'Clear', onClick: () => { seq.steps = []; seq.on = false; seqSave(); } }] },
        sl('seqbeats', 'Beats per step', 1, 32, 1, 4, int, null, { lfo: false }), sl('seqglide', 'Glide', 0, 1, 0.01, 0, offOr(pct), 'The share of each step spent sliding smoothly into the next. At 0 the steps cut.', { lfo: false })] },
      { name: 'Pointer', rows: [
        ch('pmode', 'Hover tool', 1, [[0, 'Off'], [1, 'Push'], [2, 'Pull'], [3, 'Stir'], [4, 'Whirlpool'], [5, 'Swarm'], [6, 'Shield']], 'What the cursor does as it moves over the shape. Push, Pull, Stir and Whirlpool act on every particle; Swarm lifts flowing particles into a cloud that orbits the cursor. Shield: an invisible ball nothing gets through; a fast swipe carves a tunnel, dust piles up on its leading side, and what it strikes glows for a moment.'),
        ch('preach', 'Acts on', 'surface', [['surface', 'On the surface'], ['ray', 'Through the scene']], 'Through the scene: the tool acts along the pointer’s ray, so it moves particles at any depth: the outer layer, marks floating in space.'),
        sl('pstr', 'Strength', 0, 3, 0.01, 1, times), sl('prad', 'Radius', 0.15, 1.2, 0.01, 0.45, f2),
        sub('Shield (and the Part force)'),
        sl('shfirm', 'Firmness', 50, 1500, 1, 620, (v) => Math.round(v), 'How hard its skin pushes back.'), sl('shcush', 'Cushion', 2, 80, 0.5, 38, f2, 'How much a particle that meets it is carried along instead of bouncing off. High: dust piles into a crisp shell on the leading side.'),
        sl('shcore', 'Hard core', 0.2, 0.95, 0.01, 0.58, pct, 'The share of it that nothing ever reaches.'),
        sl('shswirl', 'Swirl', 0, 4, 0.01, 1.25, offOr(f2), 'Everything near it is swept round it in a slow dance whose axis drifts.'), sl('shreach', 'Swirl reach', 0.2, 4, 0.01, 1, f2),
        sl('shwake', 'Wake', 0, 3, 0.01, 1, offOr(f2), 'The air it pushes aside as it moves: ahead of it, round its sides, closing behind.'),
        sl('shember', 'Embers', 0, 3, 0.01, 1, offOr(f2), 'What it strikes keeps a little of its light for a moment, in the Embers hot colour.'), sl('shglow', 'Ember glow', 0, 8, 0.01, 2.5, f2),
        sl('pease', 'Glide', 0, 1, 0.01, 0.6, pct, 'How smoothly the pointer’s effect follows the cursor: every hover tool, the crust magnet and the pointer void. At 0 it snaps; high, it glides after the cursor.'),
        { type: 'note', text: 'Drag to orbit, shift-drag to slide the view. Click the shape to ripple, double-click to burst.' }] },
    ] },
    { id: 'events', name: 'Events', groups: [
      { name: 'Lightning', rows: [
        { type: 'buttons', buttons: [{ label: 'Strike', onClick: act('strike') }] },
        ch('bmode', 'Strikes', 'off', [['off', 'Off'], ['random', 'Random'], ['beat', 'Beat'], ['bar', 'Bar']], 'Lightning is drawn with the particles themselves: those along a jagged, branching path across the surface flare up and flicker.'),
        sl('brate', 'Rate', 0.05, 3, 0.01, 0.4, (v) => v.toFixed(2) + ' /s'),
        sl('bspread', 'Spread time', 0, 1, 0.01, 0.34, (v) => { const t = 0.015 * Math.pow(133, v); return t < 1 ? Math.round(t * 1000) + ' ms' : t.toFixed(2) + ' s'; }, 'How long a bolt takes to spread along its path before the main flash.'),
        ch('bplace', 'Where', 'surface', [['surface', 'Surface'], ['inside', 'Inside'], ['outside', 'Outside'], ['mixed', 'Mixed']], 'Inside runs beneath the skin, glowing through like lightning in a cloud; Outside arcs above the surface. Both need Light to show.'),
        sl('bdepth', 'Distance', 0, 1, 0.01, 0.35, pct), sl('blen', 'Length', 0, 1, 0.01, 0.5, pct), sl('bbranch', 'Branches', 0, 1, 0.01, 0.4, offOr(pct)), sl('bjag', 'Jaggedness', 0, 1, 0.01, 0.55, pct),
        sl('bwidth', 'Width', 0.01, 0.2, 0.005, 0.045, f2), sl('bpull', 'Attract', 0, 1, 0.01, 0, offOr(pct), 'Each strike pulls nearby particles into its channel.'), sl('bpush', 'Push', 0, 1, 0.01, 0, offOr(pct), 'Each strike sweeps nearby particles along its path.'),
        sl('bjolt', 'Jolt', 0, 1, 0.01, 0.25, offOr(pct), 'Each strike sends a ripple out from where it hits.'),
        sub('Bolt glow'), sl('bint', 'Intensity', 0, 4, 0.01, 1.5, times), sl('bemit', 'Light', 0, 3, 0.01, 1, offOr(times), 'The bolt lights the particles round it in its colour during the flash.'), sl('bemitr', 'Light reach', 0.1, 1.5, 0.01, 0.45, f2),
        sl('bafter', 'Afterglow', 0, 5, 0.05, 1.5, offOr((v) => v.toFixed(1) + ' s'), 'Particles near the path stay charged after the flash and keep sparkling in its colour.'), sl('breach', 'Afterglow reach', 0.03, 0.8, 0.01, 0.18, f2),
        sl('bafall', 'Afterglow falloff', 0, 1, 0.01, 0.6, pct), sl('bcrackle', 'Charge', 0, 1, 0.01, 0, offOr(pct), 'The whole surface stays charged: particles tremble and tiny sparks crackle across it, even between strikes.'),
        { type: 'color', colors: [{ k: 'boltCol', label: 'Bolt', value: '#b3cdff' }] }] },
      { name: 'Burst & ripple', rows: [
        { type: 'buttons', buttons: [{ label: 'Burst', onClick: act('burst') }, { label: 'Ripple', onClick: act('ripple') }] },
        sl('bpow', 'Burst power', 0.2, 3, 0.01, 1, times), sl('bauto', 'Auto bursts', 0, 2, 0.01, 0, offOr((v) => v.toFixed(2) + ' /s')),
        sl('lnflash', 'Flash on lines', 0, 4, 0.01, 1.5, offOr(times), 'Line particles flash where a burst lands and as the front of a shockwave passes through them.'), sub('Ripple'),
        sl('rh', 'Height', 0, 0.4, 0.005, 0.12, f2), sl('rs', 'Speed', 0.2, 3, 0.01, 1.2, times), sl('rw', 'Width', 0.06, 0.6, 0.01, 0.22, f2),
        sl('rauto', 'Auto ripples', 0, 2, 0.01, 0, offOr((v) => v.toFixed(2) + ' /s')), sl('rglow', 'Ripple glow', 0, 3, 0.01, 0.8, offOr(times), 'How much the crest of a ripple brightens what it lifts.'),
        { type: 'note', text: 'Lines answer the same burst and ripple, in their own way: a shell of scattered dust, and a ring that rolls like water.' }] },
      { name: 'Collapse & spread', rows: [
        { type: 'buttons', buttons: [{ label: 'Collapse', onClick: act('collapse') }, { label: 'Spread', onClick: act('spread') }] },
        sl('gpow', 'Power', 0.2, 2.5, 0.01, 1, times), sl('ghold', 'Hold', 0, 6, 0.05, 1.2, (v) => v.toFixed(1) + ' s'),
        ch('gtype', 'Auto type', 'alt', [['collapse', 'Collapse'], ['spread', 'Spread'], ['alt', 'Alternate']]),
        ch('gauto', 'Auto every', 0, [[0, 'Off'], [2, '2 bars'], [4, '4 bars'], [8, '8 bars'], [16, '16 bars']])] },
      { name: 'Kick & shockwave', rows: [
        { type: 'buttons', buttons: [{ label: 'Kick', onClick: act('kick') }, { label: 'Shockwave', onClick: act('shockwave') }] },
        sl('kvib', 'Vibration', 0, 1, 0.01, 0.6, offOr(pct), 'On a kick the whole form shudders with very fast, fine noise.'), sl('kdetail', 'Vibration detail', 0.5, 12, 0.01, 4, f2),
        sl('kjolt', 'Jolt', 0, 1, 0.01, 0.4, offOr(pct), 'Every point is thrown off its place and snaps back.'), sl('ksat', 'Saturate', 0, 1, 0.01, 0.5, offOr(pct)), sl('klens', 'Lens punch', -1, 1, 0.01, -0.5, offOr(f2), 'On a kick the lens distortion slams in and springs back. Below 0 the frame pinches and folds in from the edges toward the middle; above 0 it bulges.'), ch('klensshape', 'Punch shape', 'snap', [['snap', 'Snap'], ['swell', 'Swell'], ['hold', 'Hold']], 'Snap hits at once and fades; Swell eases in and out; Hold slams in, stays, and cuts out. None of them wobble.'),
        sl('klenslen', 'Punch length', 0.03, 2, 0.01, 0.3, secs, 'How long the lens punch lasts.'), sl('krefr', 'Refraction punch', -1, 1, 0.01, 0, offOr(f2), 'On a kick the glass lens in the middle of the frame (Post → Colour split → Refraction) swells, magnifying and splitting the colours, then springs back.'),
        sl('kdecay', 'Decay', 0.04, 1.2, 0.01, 0.18, secs), sl('kring', 'Ring', 0, 1, 0.01, 0.3, offOr(pct)), sl('kringhz', 'Ring speed', 2, 30, 0.1, 11, (v) => v.toFixed(1) + ' Hz'),
        sl('blast', 'Blast on kick', 0, 3, 0.01, 0.8, offOr(f2), 'Every kick throws the particles outward: pinned ones spring back to their place, flowing ones are pulled back by the surface.'),
        ch('blastdir', 'Blast direction', 0, [[0, 'Outward'], [1, 'Off the surface'], [2, 'Scatter'], [3, 'Shake']], 'Shake throws everything the same way, a new way each kick: what is inside a shape sloshes against its walls.'),
        sub('Shockwave'), sl('shock', 'Strength', 0, 3, 0.01, 1, offOr(f2), 'A ring spreading over the shape from a point, shoving particles out and up as it passes.'),
        ch('shfire', 'Fires', 'hand', [['hand', 'By hand'], ['kick', 'On kick'], ['beat', 'On the beat']]), ch('shevery', 'Every', 4, [[1, 'Beat'], [2, '2 beats'], [4, 'Bar'], [8, '2 bars']]),
        sl('shrsp', 'Ring speed', 0.3, 10, 0.01, 3, f2), sl('shwidth', 'Ring width', 0.05, 1.5, 0.01, 0.3, f2), sl('shlift', 'Ring lift', 0, 2, 0.01, 0.6, f2)] },
      { name: 'Surface pulse', rows: [
        { type: 'buttons', buttons: [{ label: 'Pulse', onClick: act('pulse') }] },
        ch('plmode', 'Pulses', 'off', [['off', 'Off'], ['beat', 'On the beat'], ['random', 'Random']], 'Patches of the surface flood with colour, drain to bright fronts that sweep outward, and leave glowing veins.'),
        ch('pltype', 'Type', 'classic', [['classic', 'Classic'], ['impact', 'Impact']]),
        ch('plifrom', 'Impact from', 'surface', [['surface', 'Surface'], ['core', 'Core']]),
        ch('plicore', 'Core ring', 'sweep', [['sweep', 'Sweeps to poles'], ['stop', 'Stays and fades']]),
        ch('plevery', 'Every', 4, [[1, 'Beat'], [2, '2 beats'], [4, 'Bar'], [8, '2 bars'], [16, '4 bars']]),
        sl('plrate', 'Random rate', 0.05, 2, 0.01, 0.3, (v) => v.toFixed(2) + ' /s'), sl('plpatches', 'Patches', 1, 4, 1, 3, int, null, { lfo: false }),
        sl('pldepth', 'Depth', 0, 1, 0.01, 0, pct, 'How deep inside the shape a pulse starts.'), ch('pldmode', 'Depth is', 'fixed', [['fixed', 'Fixed'], ['mixed', 'Mixed']]),
        sl('pllift', 'Draw in', 0, 1, 0.01, 0.5, pct), sl('plglow', 'Shine-through', 0, 2, 0.01, 0.8, times), sl('plshock', 'Shock', 0, 1, 0.01, 0, offOr(pct)),
        sl('plreach', 'Spread', 0.2, 1.5, 0.01, 0.8, f2), sl('plspeed', 'Speed', 0.2, 4, 0.01, 1.6, times), sl('plirr', 'Irregularity', 0, 1, 0.01, 0.6, pct),
        sl('plsoft', 'Edge softness', 0.002, 1, 0.002, 0.25, f2), sl('pllead', 'Leading edge', 0, 1, 0.01, 0.85, pct),
        ch('please', 'Easing', 1, [[0, 'Linear'], [1, 'Ease out'], [2, 'Ease in'], [3, 'In-out'], [4, 'Snap']]),
        sl('plfill', 'Flood', 0, 2, 0.01, 1, times), sl('plfillt', 'Flood time', 0.05, 3, 0.01, 0.35, secs),
        sl('plring', 'Fronts', 0, 2, 0.01, 1, times), sl('plringt', 'Front time', 0.1, 5, 0.01, 1.2, secs),
        sl('plvein', 'Veins', 0, 2, 0.01, 1, times), sl('plveint', 'Vein time', 0.2, 8, 0.01, 2, secs),
        sl('pltrail', 'Spectrum trail', 0, 2, 0.01, 0, offOr(times)), sl('pltlen', 'Trail length', 0.05, 1.5, 0.01, 0.5, f2), sl('pltspan', 'Colour range', 0, 2, 0.01, 0.8, f2), sl('pltsat', 'Saturation', 0, 1.5, 0.01, 1, f2),
        sl('plcrawl', 'Follow surface', 0, 1, 0.01, 1, pct), sl('plshade', 'Shading', 0, 1, 0.01, 0.7, pct), sl('plint', 'Intensity', 0, 3, 0.01, 1, times), sl('pltint', 'Tint', 0, 1, 0.01, 1, pct),
        { type: 'color', colors: [{ k: 'pulseCol', label: 'Pulse', value: '#ff1414' }] }] },
    ] },
    { id: 'form', name: 'Form', groups: [
      { name: 'Shape', rows: [
        ch('shape', 'Shape', 0, [[0, 'Sphere'], [1, 'Plane'], [2, 'Box'], [3, 'Donut'], [5, 'Disc'], [4, 'Blobs'], [13, 'Cloud']], 'Where the particles live. Picking another glides between them. A planet is a sphere with Relief; land is a big plane with Relief. Cloud: no surface at all, an oval of veils and hollows that fills the view (Form → Cloud).'),
        sl('size', 'Size', 0.1, 3, 0.01, 1, times), sl('morph', 'Morph time', 0.2, 10, 0.1, 2.5, (v) => v.toFixed(1) + ' s'),
        ] },
      { name: 'Shape details', rows: [
        { type: 'note', text: 'Settings that belong to the shape picked above. A sphere and a plane have none.' },
        sl('shspeed', 'Shape motion', 0, 3, 0.01, 1, offOr(times), 'Blobs and Smoke ring move by themselves; this sets how fast.'), sl('mbcount', 'Blobs', 2, 6, 1, 4, int, null, { lfo: false }), sl('vrspin', 'Ring roll', -2, 2, 0.01, 0.6, f2),
        sl('dthick', 'Donut thickness', 0.08, 0.7, 0.01, 0.28, f2),
        sub('Box'), sl('bw', 'Box width', 0.2, 2.2, 0.01, 1.5, f2), sl('bh', 'Box height', 0.2, 2.2, 0.01, 1.5, f2), sl('bd', 'Box depth', 0.2, 2.2, 0.01, 1.5, f2),
        sub('Disc'), sl('dinner', 'Hole', 0, 0.9, 0.01, 0.3, pct, 'The size of the hole in the middle of the disc.'), sl('dinflow', 'Spiral inward', -1, 1, 0.01, 0, offOr(f2), 'Lines and pinned rows spiral inward as they turn, and are lost over the inner rim. Negative spirals outward.'),
        sl('dswirl', 'Winding', -4, 4, 0.01, 0, offOr(f2), 'Winds the inner part of the disc further round than the outer.'), sl('dwell', 'Well', 0, 1.5, 0.01, 0, offOr(f2), 'Dips the inner part away, like a gravity well.'),
        sub('Funnel'), sl('fthroat', 'Throat', 0, 0.8, 0.005, 0.03, f2, 'Radius of the far, narrow end. Near zero everything converges into one bright point.'), sl('flen', 'Depth', 0.2, 5, 0.01, 1.6, f2, 'How far away the throat sits.'),
        sl('fflare', 'Flare', 0.3, 5, 0.01, 2, f2, 'How early the funnel opens up on its way from throat to mouth.'), sl('fswirl', 'Twist', -4, 4, 0.01, 0, offOr(f2), 'Twists the throat relative to the mouth, so lines spiral.'),
        sl('fpos', 'Mouth position', -1, 3, 0.01, 0.7, f2, 'Where the wide end sits along the view axis. Higher brings it past the camera.'),
        sl('firis', 'Iris band', 0, 1, 0.01, 0, offOr(pct), 'Fades a band partway down the funnel, like the iris of an eye.'), sl('firispos', 'Band place', 0, 1, 0.01, 0.34, pct), sl('firisw', 'Band width', 0.02, 0.5, 0.01, 0.09, f2)] },
      { name: 'Cloud', rows: [
        { type: 'note', text: 'Shape → Cloud places particles by density instead of on a surface: thin veils with hollows between, a thin layer front to back, and a sparse deep field far in front and behind. Veils on the shape gives any other shape the same structure.' },
        sl('cldw', 'Width', 0.5, 9, 0.01, 3.4, f2, 'How wide the cloud spreads, in shape sizes.'), sl('cldh', 'Height', 0.5, 6, 0.01, 1.9, f2),
        sl('cldd', 'Depth', 0.05, 2, 0.01, 0.45, f2, 'How thick the layer is from front to back. Thinner than the shield or a Part force is wide, so they punch clean holes through it.'),
        sl('cldsharp', 'Veils', 0, 20, 0.1, 8, f2, 'How tightly the particles gather onto the sheets: 0 is an even fog; high, thin veils with hollows between.'),
        sl('cldscale', 'Veil scale', 0.3, 4, 0.01, 1.5, f2, 'How close together the sheets are.'), sl('cldwarp', 'Warp', 0, 2.5, 0.01, 0.95, f2, 'Bends the sheets so they read as wisps rather than a pattern.'),
        sl('cldfloor', 'Between veils', 0, 0.5, 0.005, 0.04, pct, 'How much fills the hollows between the veils.'),
        sl('clddeep', 'Deep field', 0, 0.5, 0.01, 0.13, offOr(pct), 'The share of particles far in front of and behind the layer. They never come into focus: with Lens → Depth of field on they are soft bokeh.'),
        sl('clddeepsz', 'Deep size', 1, 3, 0.01, 1.7, times),
        sl('cldseed', 'Variation', 0, 10, 0.01, 0, f2, 'Moves the veils into another arrangement.'),
        sl('cldveil', 'Veils on the shape', 0, 1, 0.01, 0, offOr(pct), 'Any other shape: its particles gather along the same veils, so a sphere becomes a sphere of wisps and hollows (pinned, inside and flowing particles).')] },
      { name: 'Solids', rows: [
        sl('solcount', 'Solids', 0, 16384, 128, 0, (v) => (v < 1 ? 'off' : String(Math.round(v))), 'Real 3D pieces among the particles: mostly grit, a few mid-sized pieces and the odd heavy block. They live round the form (or in the Cloud), ride the air (Motion → Weight & air), feel every force and the shield, cast shadows and hide the particles behind them.', { lfo: false }),
        ch('solshape', 'Shape', 'cubes', [['cubes', 'Cubes'], ['spheres', 'Spheres'], ['plates', 'Plates'], ['shards', 'Shards'], ['crystals', 'Crystals'], ['pebbles', 'Pebbles'], ['mixed', 'Mixed']], 'Plates: thin slabs that flash like mirrors as they turn. Mixed: all six.'),
        ch('solmat', 'Material', 'mixed', [['mixed', 'The Light'], ['all', 'Assorted'], ['graphite', 'Graphite'], ['chalk', 'Chalk'], ['pearl', 'Pearl'], ['metal', 'Champagne'], ['glass', 'Glass'], ['chrome', 'Chrome'], ['ceramic', 'Ceramic'], ['velvet', 'Velvet'], ['black', 'Black gloss']], 'The Light: mostly glossy graphite, then chalk, a little iridescent pearl and a few champagne metal. Assorted: every material. Glass: a bright rim and a dark clear middle. Ceramic: a colour under a glossy clear coat. Velvet: a soft sheen at the edges.'),
        { type: 'color', colors: [{ k: 'solCol', label: 'Colour', value: '#c8513a' }] },
        sl('solsize', 'Size', 0.2, 4, 0.01, 1, times), sl('solbig', 'Big blocks', 0, 0.1, 0.001, 0.008, pct, 'The share of heavy blocks. In the Cloud half of them drift far in front or behind, where they read as big soft shapes.'),
        sl('solspread', 'Spread', 0, 3, 0.01, 0.6, f2, 'How far round the form they float (not in the Cloud).'), sl('solinside', 'Inside', 0, 1, 0.01, 0, pct, 'The share that lives inside the form.'),
        sl('solspring', 'Home spring', 0, 4, 0.01, 0.42, f2, 'How firmly each is drawn back to its place.'), sl('solgrip', 'Air grip', 0.2, 10, 0.01, 3.1, f2),
        sl('solweight', 'Weight', 0, 1, 0.01, 1, pct, 'Heavy blocks answer the air, the spring and every push slowly; grit at once.'),
        ch('solmove', 'Moves', 'home', [['home', 'Stay home'], ['flow', 'Ride the flow'], ['drift', 'Drifting homes'], ['own', 'Own path']], 'Stay home: each keeps its place, moved only by air, forces and the pointer. Ride the flow: carried by the current the particles move in (the flow, the Cloud’s drift, smoke or a swarm), heavy ones lagging. Drifting homes: each place wanders slowly, over the surface or through the Cloud. Own path: each circles its place on its own tilted orbit, bobbing.'),
        sl('solmspeed', 'Move speed', 0, 3, 0.01, 1, offOr(times)), sl('solmrange', 'Move range', 0, 2, 0.01, 1, f2, 'How far from its place it wanders or circles.'),
        sl('solfollow', 'Follow', 0.1, 3, 0.01, 1, f2, 'How closely they take on the flow: high goes with it at once, low drifts in late.'),
        sl('solspin', 'Spin', 0, 3, 0.01, 1, f2, 'How fast they tumble. A strike from the shield knocks them into a new spin.'),
        sl('solgloss', 'Gloss', 0, 1, 0.01, 0.5, pct), sl('solrefl', 'Reflections', 0, 2, 0.01, 0.7, f2, 'How strongly they mirror a small set of softboxes: a warm key, a magenta strip and a teal one.'),
        sub('Glow'), sl('solglow', 'Glow', 0, 4, 0.01, 0, offOr(f2), 'Some solids flash with their own light now and then, like sparkles, and truly light the dust and solids round them (through the light grid).'),
        sl('solgshare', 'Glowing share', 0, 1, 0.01, 0.25, pct, 'The share of solids that can glow.'), sl('solgrate', 'Flash rate', 0.02, 3, 0.01, 0.35, f2, 'About how many times a second each glowing solid may flash.'),
        sl('solglen', 'Flash length', 0.02, 1, 0.01, 0.25, f2, 'How long a flash takes to fade.'), sl('solgcast', 'Light cast', 0, 4, 0.01, 1, offOr(f2), 'How much the flashes light their surroundings. 0: they glow without lighting anything.'),
        { type: 'color', colors: [{ k: 'solgCol', label: 'Glow', value: '#ffcf8a' }] }] },
      { name: 'Deform', rows: [
        sl('warp', 'Warp', 0, 1, 0.01, 0, offOr(pct), 'Pulls the form out into curls and wisps.'), sl('warpsize', 'Warp detail', 0.5, 5, 0.01, 2, f2), sl('warpspeed', 'Warp speed', 0, 2, 0.01, 0.3, f2),
        sl('twist', 'Twist', -3, 3, 0.01, 0, f2), sl('bend', 'Bend', -2, 2, 0.01, 0, f2), sl('stretch', 'Stretch', -0.6, 1.5, 0.01, 0, f2), sl('taper', 'Taper', -0.9, 0.9, 0.01, 0, f2),
        sl('melt', 'Melt', 0, 1, 0.01, 0, offOr(pct), 'The underside sags, and flowing particles let go and drip.'),
        sl('hollow', 'Hollow core', 0, 0.95, 0.01, 0, offOr(pct), 'Empties a ball at the centre of any shape: particles are pushed out of it and fade at its edge.'), sl('hollowsoft', 'Core edge', 0, 1, 0.01, 0.4, pct),
        sub('Swell'), sl('breath', 'Swell', 0, 1, 0.01, 0, offOr(pct), 'Slow waves heaving through the whole surface, on any shape, with or without relief.'), sl('brfreq', 'Swell scale', 0.8, 6, 0.01, 2.2, f2, 'Low: a few long waves. High: many small bumps.'), sl('brspeed', 'Swell speed', 0, 2, 0.01, 0.4, f2), sl('brpulse', 'Pulse on the bar', 0, 1, 0.01, 0, offOr(pct), 'The whole shape swells a little on every bar.')] },
      { name: 'Relief', rows: [
        { type: 'note', text: 'Hills and ridges pushed out of the surface of any shape.' },
        sl('lheight', 'Height', 0, 1.5, 0.01, 0, offOr(f2)), sl('lscale', 'Scale', 0.1, 2.5, 0.01, 0.7, f2, 'Low: a few broad hills. High: many small ones.'),
        sl('layers', 'Detail', 1, 7, 1, 5, int, 'How many layers of ever-finer bumps are added. More costs more.', { lfo: false }), sl('rough', 'Roughness', 0.2, 0.75, 0.01, 0.52, f2),
        sl('ridge', 'Ridges', 0, 1, 0.01, 0.25, offOr(pct)), sl('rise', 'Rise to the back', -0.5, 1.5, 0.01, 0, offOr(f2), 'Lifts the far side into a skyline. Made for the plane.'),
        sub('Variety'), sl('regions', 'Regions', 0, 1, 0.01, 0.65, offOr(pct), 'Broad areas of flat plain and of high mountains.'), sl('regsize', 'Region size', 0.3, 3, 0.01, 1, f2),
        sl('peaky', 'Standout peaks', 0, 1, 0.01, 0.45, offOr(pct)), sl('lwarp', 'Fold', 0, 1.5, 0.01, 0.45, offOr(f2), 'Folds the relief, so ridgelines wander and curve.'),
        sl('erosion', 'Erosion', 0, 1, 0.01, 0.55, offOr(pct)), sl('tmix', 'Terrain mix', 0, 1, 0.01, 0.5, offOr(pct)),
        sl('landmarks', 'Landmarks', 0, 1, 0.01, 0.4, offOr(pct), 'Now and then a great lone peak, a mesa or a canyon.'), sl('lmsize', 'Landmark spacing', 0.4, 3, 0.01, 1, f2),
        sub('Motion'), sl('lmorph', 'Morph', 0, 1, 0.01, 0.12, offOr(f2), 'How fast the hills themselves change shape.'), sl('driftz', 'Travel', -1, 1, 0.01, 0.08, offOr(f2), 'Slides the relief across the shape, as if flying over it.'),
        sl('driftx', 'Sideways', -1, 1, 0.01, 0, offOr(f2)),
        sub('New relief'), { type: 'buttons', buttons: [{ label: 'New relief', onClick: act('newRelief') }] },
        ch('nlmode', 'Arrives by', 'cut', [['cut', 'Cut'], ['spread', 'Spread'], ['burst', 'Burst']], 'Cut: all at once. Spread: a bright front grows from one spot. Burst: every point is thrown off and settles into the new relief.'),
        ch('nlevery', 'Every', 0, [[0, 'Only by hand'], [4, 'Bar'], [8, '2 bars'], [16, '4 bars'], [32, '8 bars']]),
        sl('settle', 'Settle', 0, 1, 0.01, 0.85, offOr(pct), 'After each change the picture starts crisp and fast, then settles back into its blur, stripes and echoes.'),
        sl('settletime', 'Settle time', 0.3, 10, 0.01, 2.2, secs), sl('nltime', 'Change time', 0.2, 8, 0.01, 2, secs),
        { type: 'color', colors: [{ k: 'newCol', label: 'Front', value: '#ffffff' }] }] },
      { name: 'Growths', rows: [
        { type: 'note', text: 'Things that grow out of the surface: branching tendrils, a crust of cones or crystals, and columns of particles.' },
        ch('growon', 'Grow on', 1, [[1, 'Emitter 1'], [2, 'Emitter 2'], [3, 'Emitter 3']], 'Which emitter the tendrils, crust and columns grow on.'),
        sub('Tendrils'), sl('tncount', 'Tendrils', 0, 8, 1, 0, offOr(int), 'Branches that grow out of the surface and sway, like mycelium or coral. Each slowly grows and shrinks.', { lfo: false }),
        sl('tnlen', 'Length', 0.1, 1.2, 0.01, 0.5, f2), sl('tnthick', 'Thickness', 0.03, 0.2, 0.005, 0.07, f2),
        sub('Crust'), sl('spike', 'Crust', 0, 1, 0.01, 0, offOr(pct), 'Cones, ridges, crystals or needles raised out of the shape itself.'), ch('spikestyle', 'Style', 0, [[0, 'Cones'], [1, 'Ridges'], [2, 'Crystals'], [3, 'Needles']]),
        sl('spikedens', 'Spacing', 0.08, 0.6, 0.005, 0.22, f2), sl('spikesharp', 'Sharpness', 0.4, 4, 0.01, 1.6, f2), sl('spikescatter', 'Scatter', 0, 1, 0.01, 0.55, pct),
        sl('spikepatch', 'Patches', 0, 1, 0.01, 0.5, pct), sl('spikepsize', 'Patch size', 0.3, 3, 0.01, 1, f2), sl('spikevar', 'Height variety', 0, 1, 0.01, 0.5, pct),
        sl('spikesizev', 'Size variety', 0, 1, 0.01, 0.5, pct), sl('spiketilt', 'Tilt variety', 0, 1, 0.01, 0.35, pct), sl('spikecover', 'Coverage', 0.05, 1, 0.01, 1, pct), sl('spikelean', 'Lean', -1.5, 1.5, 0.01, 0, f2),
        ch('spikedir', 'Direction', 0, [[0, 'Out'], [1, 'In'], [2, 'Both']]), ch('spikemotion', 'Motion', 'pulse', [['steady', 'Steady'], ['pulse', 'Pulse'], ['wave', 'Wave'], ['pop', 'Pop']]),
        sl('spikepulse', 'Motion amount', 0, 1, 0.01, 1, pct), ch('spikerate', 'Pulse every', 1, [[0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]),
        sl('spikespeed', 'Wave / pop speed', 0, 3, 0.01, 1, f2), sl('spikedrift', 'Drift', 0, 2, 0.01, 0, f2), sl('spikemag', 'Magnet', 0, 1, 0.01, 0, offOr(pct), 'The crust rises only under the pointer.'),
        sl('spikeglow', 'Tip glow', 0, 2, 0.01, 0, offOr(times)), { type: 'color', colors: [{ k: 'spikeCol', label: 'Crust tips', value: '#ff5a3c' }] },
        sub('Columns'), sl('columns', 'Columns', 0, 0.6, 0.01, 0, offOr(pct), 'A share of the particles stand in thin stems rising off the surface, like trees or a spectrum readout.'), ch('colride', 'Placement', 'flow', [['flow', 'Ride the flow'], ['fixed', 'Even grid'], ['scatter', 'Scattered']], 'Ride the flow: each stem stands on a moving particle and travels with the current, round voids and vortices. Even grid: stems stay put, evenly spaced, while the particles flow past. Scattered: stems stay put at random spots with uneven gaps. (Pinned particles always stay put; Ride the flow gives them the even grid.)'), sl('colhvar', 'Height variety', 0, 1, 0.01, 1, pct, 'At 0 every stem is the same height; at 100% a few tower over the rest.'), sl('colh', 'Height', 0.05, 1.5, 0.01, 0.4, f2),
        sl('colsp', 'Spacing', 0.02, 0.4, 0.005, 0.12, f2), sl('colpeak', 'On the peaks', 0, 1, 0.01, 0.7, pct, 'With Relief on: at 100% columns only grow tall on high ground.'),
        sl('colpatch', 'Clusters', 0, 1, 0.01, 0.6, offOr(pct), 'Columns gather in dense patches with clearings between.'), sl('colpatchsize', 'Cluster size', 0.3, 3, 0.01, 1, f2),
        sl('colbright', 'Brightness', 0.2, 3, 0.01, 1.2, times),
        sl('grow', 'Grow', 0, 1, 0.01, 0, offOr(pct), 'Each column rises and sinks on its own rhythm.'), sl('growspeed', 'Grow speed', 0, 6, 0.01, 1.2, f2), sl('together', 'In step', 0, 1, 0.01, 0.3, pct),
        sl('stream', 'Stream', -2, 2, 0.01, 0, offOr(f2), 'Points travel up the columns like rising sparks, or down them like rain.'), sl('colbeat', 'Kick jump', 0, 3, 0.01, 0, offOr(times), 'On every kick the stems shoot up, some more than others, then ease back down.'), sl('colbease', 'Fall time', 0.05, 2, 0.01, 0.35, secs, 'How long the stems take to ease back down after a kick.'),
        { type: 'color', colors: [{ k: 'colCol', label: 'Columns', value: '#f2f2f2' }] }] },
      { name: 'Population', rows: [
        { type: 'note', text: 'Population: …' },
        ch('eon', 'Active', 'on', [['off', 'Off'], ['on', 'On']], 'Each emitter is a population of its own: a shape, how its particles live, and how they move. Lighting, forces, the network and the finish are shared by all of them.'),
        ch('lmode', 'Mode', 'flowing', [['pinned', 'Pinned'], ['flowing', 'Flowing'], ['smoke', 'Smoke'], ['swarm', 'Swarm'], ['lines', 'Lines'], ['emit', 'Emit']], 'How its particles live. Pinned: each holds a place and springs back when knocked. Flowing: they roam over the surface in a current. Smoke and Swarm: they drift or school. Lines: they ride lanes combed across it. Emit: they are born on it and thrown off, then fade and are born again.'),
        ch('ewhere', 'Where', 'surface', [['surface', 'On it'], ['inside', 'Inside it'], ['shell', 'Around it']], 'On its surface; filling its volume, with the surface for a wall (Smoke, Swarm or Pinned all through); or on a far shell around it.'),
        sl('lcount', 'Particles', LCMIN, LC.length - 1, 1, Math.min(LC.length - 1, lcAt(narrow ? 262144 : 524288)), fmtLC, 'How many particles this emitter has. Every emitter has its own; together they are the total, and the cost.', { lfo: false, stepper: false, neutral: LCMIN }),   // [few 2026-12-15] a step per doubling, from 128
        sl('depth', 'Depth', 0, 1, 0.01, 0.1, (v) => (v < 0.005 ? 'skin' : pct(v)), 'How deep flowing particles sit on the surface. 0 is a skin; toward the middle they thicken into a fuzzy coat; beyond it they loosen into a cloud. Smoke and swarms on the surface keep to the same band.'),
        sub('Emit'), sl('femspeed', 'Launch speed', 0, 5, 0.01, 1, times, 'How hard particles are thrown off the surface.'), sl('femspread', 'Spread', 0, 1.5, 0.01, 0.3, f2, 'How far from straight out they fly.'),
        sl('femlife', 'Lifetime', 0.2, 30, 0.05, 2, (v) => v.toFixed(2) + ' s', 'How long each one flies before it fades and is born again.'), sl('femlifevar', 'Lifetime variety', 0, 2, 0.01, 0, (v) => v < 0.005 ? 'Off' : '÷×' + (Math.pow(2, 3 * v) < 10 ? Math.pow(2, 3 * v).toFixed(1) : Math.round(Math.pow(2, 3 * v))), 'Each particle gets its own lifetime around the one above. The readout is how far it can go either way: ÷×8 means from an eighth as long to eight times as long; at the top, 64 times either way.'), sl('femfade', 'Fade out', 0, 1, 0.01, 0.12, offOr(pct), 'How much of its life it spends fading away before it dies. Off: it vanishes at once.'), sl('femfadein', 'Fade in', 0, 1, 0.01, 0.03, offOr(pct), 'How much of its life it spends fading in after it is born.'), sl('femgrav', 'Gravity', -3, 3, 0.01, 0, offOr(f2), 'Pulls them down (or, below 0, up like smoke).'),
        sl('femdrag', 'Drag', 0, 4, 0.01, 0.5, offOr(f2), 'Slows them as they fly.'), sl('femturb', 'Turbulence', 0, 3, 0.01, 0.5, offOr(f2), 'Air that tosses them about.'), sl('femscale', 'Turbulence size', 0.2, 4, 0.01, 1, times),
        ch('fempuff', 'Born in puffs', 'off', [['off', 'Off'], ['on', 'On']], 'On: particles are born inside each puff of air (Smoke & air › Puffs) and thrown out with it, not all over the shape; between puffs none are born. Needs Simulated air or Smoke above 0.'), sl('fempuffrate', 'Fill rate', 0.2, 20, 0.1, 3, times, 'How fast waiting particles pour into a puff while it lasts: the share born each second.'),
        sub('Around it'), ch('noshape', 'Form', 'same', [['same', 'Its own shape'], ['sphere', 'Sphere'], ['box', 'Box'], ['ring', 'Ring'], ['column', 'Column']], 'The shell the particles live on: the emitter’s own shape grown outward, or a sphere, box, flat ring or column round it.'),
        sl('nomin', 'Nearest', 0.2, 6, 0.01, 1.2, f2), sl('nomax', 'Farthest', 0.2, 12, 0.01, 4.5, f2),
        ch('noffscreen', 'Keep it off-screen', 'off', [['off', 'Off'], ['on', 'On']], 'Holds the shell just outside the frame, so links to it always come in from the edges.'), sl('noffmargin', 'Margin', 1, 1.6, 0.01, 1.05, f2),
        sub('Inside it'), sl('pinspread', 'Fill spread', 0.15, 1, 0.01, 0.333, f2, 'Pinned all through: about 0.33 fills evenly; lower crowds the skin, higher the centre.'),
        sub('Parent'), ch('epar', 'Parent', 0, [[0, 'None'], [1, 'Emitter 1'], [2, 'Emitter 2'], [3, 'Emitter 3']], 'Another emitter this one belongs to: it sits inside it, wraps around it or circles it, and goes wherever it goes. The parent can be switched off and still serve as a container.'),
        ch('erel', 'Relation', 'inside', [['inside', 'Inside it'], ['around', 'Around it'], ['orbit', 'Orbits it']], 'Inside it and Around it centre it on the parent (Position then nudges it); Orbits it sends it circling the parent.'),
        ch('ewall', 'Parent is a wall', 'on', [['off', 'Off'], ['on', 'On']], 'Inside it: its particles never leave the parent’s shape. Around it: they never enter it. (The parent’s plain shape: sphere, plane, box or donut; other shapes count as a sphere.)'),
        ch('eform', 'Shape', 'own', [['own', 'Its own'], ['parent', 'The parent’s']], 'The parent’s: it takes the parent’s shape, deform and relief, at the scale below, for a core inside it or a shell around it.'),
        sl('escale', 'Scale', 0.1, 4, 0.01, 0.6, times, 'Its size against the parent’s.'),
        sl('eorad', 'Orbit radius', 0.2, 12, 0.01, 2.5, f2), sl('eospd', 'Orbit speed', -3, 3, 0.01, 0.4, offOr(times), '1 is a turn every 10 seconds; below 0 it goes the other way.'),
        sl('eotilt', 'Orbit tilt', -90, 90, 1, 15, deg), sl('eophase', 'Start angle', 0, 360, 1, 0, deg),
        sub('Position'), sl('epx', 'Across', -8, 8, 0.01, 0, offOr(f2), 'Where it sits, from the centre of the scene, or from its parent if it has one. Tap the value to type an exact one.'), sl('epy', 'Up', -8, 8, 0.01, 0, offOr(f2)), sl('epz', 'Depth', -8, 8, 0.01, 0, offOr(f2)),
        sub('Rotation'), sl('erx', 'Tilt', -180, 180, 0.5, 0, offOr(deg), 'Turns it about the across axis. Applied in this order: tilt, turn, roll.'), sl('ery', 'Turn', -180, 180, 0.5, 0, offOr(deg), 'Turns it about the up axis.'), sl('erz', 'Roll', -180, 180, 0.5, 0, offOr(deg), 'Turns it about the depth axis.'),
        sub('Spin'), sl('esx', 'Tilt spin', -90, 90, 0.5, 0, offOr((v) => v.toFixed(1) + '°/s'), 'Keeps turning it about the across axis, in degrees a second.'), sl('esy', 'Turn spin', -90, 90, 0.5, 0, offOr((v) => v.toFixed(1) + '°/s')), sl('esz', 'Roll spin', -90, 90, 0.5, 0, offOr((v) => v.toFixed(1) + '°/s'))] },
      { name: 'Feels', rows: [
        { type: 'note', text: 'What acts on this emitter. Forces and lights are shared by every emitter; here each one can ignore them.' },
        ch('ef1', 'Force A', 'on', [['off', 'Off'], ['on', 'On']]), ch('ef2', 'Force B', 'on', [['off', 'Off'], ['on', 'On']]), ch('ef3', 'Force C', 'on', [['off', 'Off'], ['on', 'On']]), ch('ef4', 'Force D', 'on', [['off', 'Off'], ['on', 'On']]),
        ch('efl', 'Floating lights', 'on', [['off', 'Off'], ['on', 'On']], 'Off: the floating lights neither light it nor push it with the force they carry.'),
        ch('efcore', 'Core light', 'on', [['off', 'Off'], ['on', 'On']]), ch('efwind', 'Wind', 'on', [['off', 'Off'], ['on', 'On']]), ch('efair', 'Simulated air', 'on', [['off', 'Off'], ['on', 'On']], 'Off: this emitter neither rides the simulated air nor stirs it.'), ch('efsmoke', 'Makes smoke', 'on', [['off', 'Off'], ['on', 'On']], 'Off: no smoke comes off this emitter\u2019s particles.'),
        ch('ecast', 'Casts shadows', 'on', [['off', 'Off'], ['on', 'On']], 'Off: it lets the key light through, so it shades nothing (itself included: its own depth then comes from occlusion alone). Handy for a halo or shell round a core.'),
        ch('erecv', 'Receives shadows', 'on', [['off', 'Off'], ['on', 'On']], 'Off: no shadow from the key light falls on it, whoever casts it.')] },
      { name: 'Arrangement', rows: [
        { type: 'note', text: 'Where pinned particles sit. Grid is the usual scattered rows; the patterns come from Plexus and wrap onto any shape. Marked particles take a pattern exactly.' },
        ch('nlaycore', 'On the shape', 0, [[0, 'Grid'], [1, 'Even (Fibonacci)'], [2, 'Latitude rings'], [3, 'Longitude meridians'], [4, 'Lat–lon grid'], [5, 'Spiral'], [6, 'Equator ring'], [7, 'Random'], [8, 'Box: face grid'], [9, 'Box: edges'], [10, 'Box: corners']]),
        sl('grid', 'Scatter', 0, 1, 0.01, 0.8, pct, 'At 0 the grid sits in perfect rows, which shimmer into moiré; at 100% it is scattered.'),
        ch('nlayouter', 'On the outer layer', 0, [[0, 'Grid'], [1, 'Even (Fibonacci)'], [2, 'Latitude rings'], [3, 'Longitude meridians'], [4, 'Lat–lon grid'], [5, 'Spiral'], [6, 'Equator ring'], [7, 'Random'], [8, 'Box: face grid'], [9, 'Box: edges'], [10, 'Box: corners']]),
        sl('nlaydiv', 'Rings / meridians / turns', 1, 40, 1, 8, int, 'For the rings, meridians and spiral patterns.')] },
      { name: 'Clusters', rows: [
        sl('nclusters', 'Clusters', 1, 6, 1, 1, int, 'Splits the form into several knots, slowly orbiting one another if you like.', { lfo: false }),
        ch('ncluslay', 'Cluster layout', 0, [[0, 'Ring'], [1, 'Line'], [2, 'Random']]), sl('ncspread', 'Spread', 0, 8, 0.05, 2.5, f2), sl('ncorbit', 'Clusters orbit', -2, 2, 0.01, 0, offOr(f2))] },
      { name: 'Second kind', rows: [
        { type: 'note', text: 'A share of all particles become a second kind, with its own colour, size and speed. Inside a shape the two kinds can avoid or hunt each other.' },
        sl('popb', 'Second kind', 0, 1, 0.005, 0, offOr(pct), null, { lfo: false }), ch('poprel', 'They', 'ignore', [['ignore', 'Ignore'], ['avoid', 'Avoid'], ['hunt', 'Are hunted'], ['mix', 'Mix']], 'Wherever they live: inside, on the surface, around it, pinned or in the cloud. Ignore: each goes its own way. Avoid: they refuse to share space. Are hunted: the first kind chases the second, which flees. Mix: one fluid in two colours.'),
        ch('popact', 'Acts as', 'same', [['same', 'Same as the rest'], ['smoke', 'Smoke'], ['swarm', 'Swarm']], 'The second kind can move differently from the first, inside the shape or on a flowing surface and around it: a swarm moving through smoke, for instance.'),
        sl('poprelk', 'How strongly', 0, 4, 0.01, 2, f2), sl('popspeed', 'Speed', 0.2, 3, 0.01, 1, times), sl('popsize', 'Size', 0.3, 4, 0.01, 1, times),
        { type: 'color', colors: [{ k: 'popCol', label: 'Second kind', value: '#ff5a3c' }] },
        sub('Glow'), sl('popglow', 'Glow', 0, 4, 0.01, 0, offOr(times), 'The second kind shines by itself in its own colour, whatever the lights do. With Post → Bloom it blooms.'),
        sl('popcast', 'Light it casts', 0, 3, 0.01, 1, offOr(times), 'How much that glow lights the particles near it, in the second kind’s colour: brightest right beside a glowing one, fading with distance.')] },
      { name: 'Birth & death', rows: [
        { type: 'note', text: 'Flowing particles live a while and are reborn somewhere else. Lifecycle makes every particle die and return in a set order. Bursts of short-lived particles: Emitters, below.' },
        sl('life', 'Lifetime', 0.2, 3.05, 0.01, 1, (v) => (v > 3.0 ? 'forever' : v.toFixed(2) + '×'), 'How long flowing particles live before they are reborn. At the top they live forever: what forces carve, cut, bead or paint into them stays.'),
        sl('immeven', 'Evenness', 0, 3, 0.01, 1, offOr(f2), 'Forever: crowded places gently push their particles out toward emptier ones, so they never drain into knots and leave bald patches.'),
        ch('immstray', 'Strays', 'return', [['return', 'Drawn home'], ['respawn', 'Reborn']], 'Forever: particles flung far from the shape are drawn back to it, or reborn on it.'),
        sub('Lifecycle'), ch('npmode', 'Lifecycle', 'off', [['off', 'Off'], ['on', 'On']], 'Particles die and return in a repeating order, taking their links with them; the outer layer flies back in from far out. Plexus’s particle mode, for every particle.'),
        ch('npmorder', 'Death order', 0, [[0, 'By index'], [1, 'Random'], [2, 'Top to bottom'], [3, 'Bottom to top'], [4, 'Around'], [5, 'Inside out'], [6, 'Outside in'], [7, 'Core first'], [8, 'Outer first']]),
        sl('npmcycle', 'Cycle length', 1, 60, 0.5, 12, (v) => v.toFixed(1) + ' s', 'One pass through all the nodes.'), sl('npmgap', 'Time dead', 0, 10, 0.1, 1, (v) => v.toFixed(1) + ' s'),
        sl('npmfade', 'Fade-out', 0.1, 5, 0.1, 0.8, (v) => v.toFixed(1) + ' s'), sl('npmfly', 'Return', 0.2, 4, 0.05, 1.2, (v) => v.toFixed(2) + ' s', 'How long a node takes to come back; outer nodes fly back in from far out.')] },
      { name: 'Sparks', rows: [
        { type: 'buttons', buttons: [{ label: 'Emit a burst', onClick: act('emit') }] },
        ch('emfire', 'Bursts fire', 'hand', [['hand', 'By hand'], ['kick', 'On kick'], ['beat', 'On the beat'], ['random', 'Random']]), ch('emevery', 'Every', 1, [[0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]),
        sl('emrate', 'Random rate', 0.1, 8, 0.01, 1.5, (v) => v.toFixed(2) + ' /s'), ch('emfrom', 'From', 'surface', [['surface', 'The surface'], ['forces', 'The forces'], ['lights', 'The point lights']], 'Where each burst is thrown from: a random spot on the surface, one of the forces (Drivers → Forces) or one of the point lights.'),
        sl('emcount', 'Particles', 0, 1, 0.01, 0, (v) => (v < 0.01 ? 'off' : Math.round(v * 4096) + ' per burst'), 'How many particles each burst throws out, taken from the particle count. 0 turns emitters off.', { lfo: false }),
        sl('emspeed', 'Speed', 0, 8, 0.01, 2.5, f2), sl('emspread', 'Spread', 0, 1, 0.01, 0.45, (v) => (v < 0.05 ? 'jet' : v > 0.95 ? 'all ways' : pct(v))),
        sl('emgrav', 'Gravity', -3, 8, 0.01, 2, f2, 'Pulls them back down to the surface; negative lets them float away like embers.'), sl('emdrag', 'Drag', 0, 8, 0.01, 1.2, f2),
        sl('emlife', 'Life', 0.1, 8, 0.01, 1.4, (v) => v.toFixed(2) + ' s'), sl('emturb', 'Swirl', 0, 3, 0.01, 0.3, offOr(f2)), sl('emsize', 'Size', 0.2, 5, 0.01, 1.2, times), sl('emopac', 'Brightness', 0.05, 3, 0.01, 1, times),
        { type: 'color', colors: [{ k: 'emHot', label: 'At birth', value: '#ffffff' }, { k: 'emCol', label: 'Fading', value: '#ff9a4a' }] }] },
    ] },
    { id: 'lines', name: 'Lines', groups: [
      { name: 'Lines', rows: [
        { type: 'note', text: 'The lines that On lines particles ride, laid over any shape.' },
        ch('lnfrom', 'Lines from', 'bent', [['bent', 'Bent lanes'], ['traced', 'Traced flow'], ['flow', 'Flow field'], ['fountain', 'Fountain']], 'Fountain: every line springs from one root at the base, rises, fans out into plumes and curls over at its tip; it stands free of the shape. Flow field: each line starts at its own seed on the shape and follows this emitter’s Flow (its style, scale and turbulence), bending as the current evolves; its particles are born at the seed and carried along. Bent lanes: straight lanes bent on the GPU by turbulence, voids and vortices. Light, and any number of lines. Traced flow: every line is traced through a real flow field, as in Slipstream: lines slide round voids exactly, bundle into ropes, run from sources to sinks, and glide to a new shape when a setting changes. Up to 1024 lines; the tracing is done on the processor.'),
        sl('lnevolve', 'Evolve', 0, 4, 0.01, 1, offOr(times), 'Flow field: how fast the current the lines follow drifts and re-routes them.'),
        sl('lnfh', 'Fountain height', 0.3, 4, 0.01, 1.6, times, 'How tall the fountain stands, in shape sizes.'), sl('lnfspread', 'Spread', 0, 180, 1, 70, deg, 'How far the plumes fan out from upright.'), sl('lnfcurl', 'Curl', -3, 3, 0.01, 1, f2, 'How far the tips curl over; below 0 they curl inward.'),
        sl('lnfplumes', 'Plumes', 1, 12, 1, 5, int, 'How many separate plumes the lines gather into.', { lfo: false }), sl('lnfpw', 'Plume width', 2, 90, 1, 30, deg), sl('lnfdepth', 'Depth', 0, 1, 0.01, 0.3, pct, '0 a flat fan facing you; 1 plumes all round the stem.'), sl('lnfsway', 'Sway', 0, 2, 0.01, 0.5, offOr(f2), 'The plumes sway slowly.'),
        sl('lncount', 'Lines', 20, 1600, 1, 500, int, 'How many lanes. The line particles are spread across them.', { lfo: false }), sl('lnorder', 'Order', 0, 1, 0.01, 0.4, pct, '0 spaces the lines loosely, 100% evenly.'),
        sl('lndir', 'Direction', -180, 180, 1, 0, deg, 'Which way the lines run across the shape. On a sphere it tilts them from the equator toward the poles.'),
        sl('lnwidth', 'Band width', 0.05, 1, 0.01, 1, pct, 'How much of the shape the band of lines covers, across the flow.'), sl('lnlen', 'Length', 0.2, 1.6, 0.01, 1, f2, 'How far along the shape each line runs. Just over 1 hides the seam on a closed shape.'),
        sl('lndepth', 'Depth scatter', 0, 0.6, 0.005, 0.03, f2, 'How far lines are scattered above and below the surface.'),
        sub('Turbulence'), sl('lnturb', 'Turbulence', 0, 2, 0.01, 0.4, offOr(f2), 'Noise that bends the lines.'), sl('lnscale', 'Scale', 0.2, 4, 0.01, 1, f2), sl('lnbundle', 'Bundling', 0, 1.5, 0.01, 0.3, f2, '0 keeps lines evenly spread; higher gathers them into ropes with gaps between.'),
        sl('lnwave', 'Wave height', 0, 1, 0.01, 0.15, offOr(f2), 'A slow undulation of the lines up and down off the surface.'), sl('lnwscale', 'Wave scale', 0.2, 3, 0.01, 1, f2), sl('lndrift', 'Drift', 0, 2, 0.01, 0.3, offOr(f2), 'How fast the turbulence itself changes.'),
        sub('Voids'), sl('lvcount', 'Voids', 0, 6, 1, 0, int, 'Holes the lines part around and close behind.', { lfo: false }), sl('lvsize', 'Void size', 0.05, 0.9, 0.01, 0.3, f2), sl('lvvar', 'Size variety', 0, 1, 0.01, 0.5, pct),
        ch('lvplane', 'Voids act', 'ball', [['ball', 'As balls (3D)'], ['surface', 'On the surface (2D)']], 'As balls: the lines bulge out round each void and can lift off the surface. On the surface: each void is a circle on the shape and the lines part along the skin.'),
        ch('lvmode', 'Void kind', 'solid', [['solid', 'Solid'], ['lens', 'Lens']], 'Solid: the lines part round the void and close behind it. Lens: a glass ball; the lines run straight through, opened up in its middle and crowded at its rim (Bent lanes only).'), sl('lvlens', 'Lens strength', 0.1, 3, 0.01, 1, f2, 'How strongly the lens magnifies its middle and crowds its rim.'),
        sl('lvpush', 'Push', 0.3, 2, 0.01, 1, f2, 'Traced flow: at 1 lines slide cleanly round a void; lower and they crowd its rim.'), sl('lvdrift', 'Void drift', 0, 2, 0.01, 0.3, offOr(f2)), sl('lvptr', 'Pointer void', 0, 0.8, 0.01, 0, offOr(f2), 'A hole follows your pointer across the lines.'),
        sub('Traced flow'), sl('trres', 'Samples per line', 64, 256, 32, 256, int, 'How finely each line is traced. Lower it if tracing is slow; raise it if lines look angular round tight shapes.', { lfo: false }), sl('trseed', 'Seed', 1, 999, 1, 27, int, 'Every random choice of the tracer (line places, turbulence, where voids and elements sit) follows from this number.', { lfo: false }),
        sl('lnbase', 'Base current', 0, 1, 0.01, 1, offOr(f2), 'Strength of the current that carries the lines across. At 0 the turbulence is the whole field: lines start scattered everywhere and meander and curl through it, like a classic flow field (Slipstream’s Flow field look). With the current low, Bundling blends from evenly spread loops (0) to rivers (1).', { lfo: false }), sl('trmaxsp', 'Max line speed', 0.1, 6, 0.05, 0.8, f2, 'How fast a line may travel to a new shape, so big changes glide instead of jump.', { lfo: false }),
        sl('trglide', 'Glide', 0.1, 4, 0.01, 1.3, secs, 'How long lines take to move to a new shape after a setting changes. Short is snappy; around 3 s feels heavy.', { lfo: false }),
        sl('trdetail', 'Turbulence detail', 1, 3, 1, 2, int, 'Layers of finer noise on top of the turbulence.', { lfo: false }), sl('trspread', 'Void spread', 0, 3, 0.01, 1.4, f2, 'How far apart the voids and elements are placed.', { lfo: false }),
        sl('trsrc', 'Sources', 0, 4, 1, 0, int, 'Sources emit lines.', { lfo: false }), sl('trsink', 'Sinks', 0, 4, 1, 0, int, 'Sinks swallow lines.', { lfo: false }), sl('trvort', 'Vortices', 0, 6, 1, 0, int, 'Vortices spin whatever passes.', { lfo: false }),
        sl('trsrcstr', 'Source strength', 0, 2, 0.01, 0.7, f2, null, { lfo: false }), sl('trsinkstr', 'Sink strength', 0, 2, 0.01, 0.7, f2, null, { lfo: false }), sl('trvortstr', 'Vortex strength', 0, 3, 0.01, 0.8, f2, null, { lfo: false }),
        sl('trcore', 'Core size', 0.03, 0.6, 0.01, 0.12, f2, 'Radius inside which an element stops pulling harder, so lines cannot pile into a point.', { lfo: false }), sl('trsrcshare', 'Born at sources', 0.02, 0.6, 0.01, 0.2, pct, 'Share of all lines that start at a source instead of upstream.', { lfo: false }),
        { k: 'trplaced', type: 'text', label: 'Placed', value: '', placeholder: 'Source,-1,0;Sink,1,0', tip: 'Elements at fixed places on the sheet, as Type,x,y separated by semicolons. Types: Source, Sink, Vortex, Whirlpool. The sheet runs about -3.7 to 3.7 each way.' }] },
      { name: 'Line travel', rows: [
        { type: 'note', text: 'How On lines particles move along their lines.' },
        sl('lnspeed', 'Travel', -3, 3, 0.01, 1, offOr(times)), sl('lnspeedv', 'Speed variety', 0, 3, 0.01, 0.5, pct, 'How differently the particles on one line travel. Up to 100% is Slipstream’s range (the slowest at a third of the pace, the fastest at 1.65×); 300% runs from under a tenth of the pace to over 6×.'),
        sl('lnlag', 'Lag', 0, 3, 0.01, 0.35, offOr(secs), 'Particles trail a moving line by this long, so when lines swing the dust lags behind and catches up. It only shows while the lines themselves move: turbulence Drift, voids, vortices or the pointer void.'), sl('lnlagv', 'Lag variety', 0, 1, 0.01, 0.6, pct), sl('lnwhip', 'Whip', 0, 2, 0.01, 0.5, f2, 'Makes the lag differ from line to line and drift over time, so neighbouring lines swing out of step, like a ribbon.'),
        sl('lnscatter', 'Scatter', 0, 0.12, 0.001, 0.006, (v) => v.toFixed(3), 'How far particles stray from the exact line. A little softens lines into dust.'),
        sub('Emission'), ch('lnemit', 'Particles', 'off', [['off', 'Always on the lines'], ['steady', 'Emitted steadily'], ['beat', 'Emitted on the beat'], ['both', 'Both'], ['build', 'Waves that build up']], 'Emitted: instead of filling the lines all the time, particles are born, ride the line a while, and fade away. Steadily: a constant stream. On the beat: each burst releases a pulse down the lines. Waves that build up: each wave starts at the base and travels up while the earlier ones carry on, so the lines fill up; once every particle is out, the oldest wave fades and is sent again.'),
        ch('lnewhen', 'Waves', 'beat', [['beat', 'On the beat'], ['rate', 'At a rate']]), sl('lnewrate', 'Waves per second', 0.05, 4, 0.01, 0.5, f2), ch('lnetip', 'At the tip', 'pile', [['pile', 'Pile up'], ['fade', 'Fade out']], 'Pile up: they gather at the end of the line, so the tips grow brighter with every wave. Fade out: they vanish as they reach it.'),
        ch('lneborn', 'Born at', 'start', [['start', 'Line starts'], ['any', 'Anywhere on the line']]), sl('lnerate', 'Rate', 0.02, 1, 0.01, 0.6, pct, 'Share of the line particles alive at once: a trickle to a dense stream.'),
        ch('lneevery', 'Burst every', 1, [[0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]), sl('lneburst', 'Burst size', 0.02, 1, 0.01, 0.3, pct, 'Share of the line particles each burst (or each building wave) releases.'),
        sl('lnelife', 'Lifetime', 0.2, 20, 0.01, 4, secs, 'How long each particle lives (on flow lines: how far each line reaches).'), sl('lnefade', 'Fade', 0, 0.5, 0.01, 0.15, pct, 'Share of its life spent fading in and out.'),
        sl('lneaccel', 'Speed with age', -1, 1, 0.01, 0, f2, 'Above 0 they speed up as they age; below 0 they slow down.'),
        sl('lnlinevar', 'Line speed variety', 0, 1.5, 0.01, 0, offOr(pct), 'Each line travels at its own pace: at 100% the slowest go a quarter of the speed and the fastest four times; at 150% an eighth to eight times.'), sl('lnlinedrift', 'Speed drift', 0, 1, 0.01, 0, offOr(pct), 'Emitted particles: each line’s pace slowly wanders, so the front of a wave is never a straight edge.'), sl('lnetipslow', 'Slow near the tip', 0, 1, 0.01, 0, offOr(pct), 'Emitted particles ease off as they near the end of their line and bunch up there.'),
        sub('Rhythm'), sl('lnstop', 'Stop & go', 0, 1, 0.01, 0, offOr(pct), 'The lines rush, then stop and wait. Higher: shorter dashes, longer waits. The flow covers the same ground on average.'),
        ch('lnstopsync', 'Stops', 'free', [['free', 'At their own rate'], ['beat', 'On the beat']]), sl('lnstoprate', 'Rate', 0.1, 4, 0.01, 1, (v) => v.toFixed(2) + ' /s'),
        ch('lnstopevery', 'Every', 1, [[0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]), sl('lnstopstag', 'Out of step', 0, 1, 0.01, 0, pct, 'At 0 every line stops together; higher and each line keeps its own time, so stops ripple across the field.'),
        sl('lnperi', 'Caterpillar', 0, 0.95, 0.01, 0, offOr(pct), 'Squeezes travel down each line, bunching its particles together and letting them go, like a caterpillar crawling.'), sl('lnperin', 'Squeezes per line', 1, 12, 1, 4, int),
        sl('lnperisp', 'Squeeze speed', -3, 3, 0.01, 1, f2, 'How fast the squeezes travel; below 0 they run against the flow.'), sl('lnperistag', 'Out of step ', 0, 1, 0.01, 0.5, pct, 'At 0 the squeezes line up across the lines; higher and each line has its own.'),
        sl('lntide', 'Tide', 0, 1, 0.01, 0, offOr(pct), 'The flow slows, turns and comes back, like a tide. At 100% it runs fully backwards half the time.'), sl('lntideper', 'Tide period', 0.5, 30, 0.1, 8, secs),
        sl('lnsurge', 'Tempo surge', 0, 4, 0.01, 0, offOr(times), 'Each kick hurls the flow forward, then it coasts back to its own speed.'), sl('lnsurgefall', 'Coast time', 0.05, 2, 0.01, 0.4, secs),
        sub('Shedding'), sl('lnshed', 'Shedding', 0, 1, 0.01, 0, offOr(pct), 'Share of the time each particle spends peeled off its line, drifting and fading before it fades back in.'),
        sl('lnsheddist', 'Distance', 0.02, 1, 0.01, 0.25, f2), sl('lnshedwob', 'Wobble', 0, 2, 0.01, 0.5, f2), sl('lnshedx', 'More at voids', 0, 3, 0.01, 1, f2)] },
      { name: 'Lines look', rows: [
        { type: 'note', text: 'Line particles glow in the gradient set in Look → Colour.' },
        ch('lncolmode', 'Colour by', 0, [[0, 'Brightness'], [1, 'Along the line'], [2, 'Line'], [3, 'Squeeze'], [4, 'Across the field'], [5, 'Depth'], [6, 'Height']], 'Depth: near particles take one end of the ramp, far ones the other. Height: how far the line rides above or below the sheet.'),
        sl('lnineq', 'Inequality', 0, 5, 0.01, 2.2, f2, 'Low keeps all particles similar; high makes most faint and a few bright.'), sl('lncontrast', 'Line contrast', 0, 1, 0.01, 0.8, pct, 'How much brightness differs from line to line.'),
        sl('lnclump', 'Clumping', 0, 1, 0.01, 0.6, pct, 'Gathers particles into bright knots along each line.'), sl('lnclumps', 'Clump scale', 2, 80, 0.5, 30, f2), sl('lntwinkle', 'Twinkle', 0, 1, 0.01, 0.2, pct),
        sl('lnfog', 'Depth dimming', 0, 2, 0.01, 0.25, offOr(f2), 'Line particles dim with their distance from the plane the camera looks at (the scene\u2019s fog fades them too).'), sl('lnintro', 'Drawing-in', 0, 20, 0.1, 6, offOr((v) => v.toFixed(1) + ' s'), 'The lines draw themselves in, each with a bright head, when they first appear.'),
        { type: 'buttons', buttons: [{ label: 'Draw in again', onClick: act('intro') }] },
        sl('lnhi', 'Highlights', 0, 1, 0.01, 0.3, pct),
        sl('lnlit', 'Lit by the scene', 0, 1, 0.01, 0, offOr(pct), 'At 0 the lines glow by themselves. Raise it to put them under the key light, floating lights and shadows like every other particle.'),
        sub('Waves down the lines'), sl('lnpulse', 'Waves', 0, 2, 0.01, 0, offOr(f2), 'Waves of light travelling down the lines.'), sl('lnpulsen', 'Per line', 1, 8, 0.5, 2, (v) => v.toFixed(1)), sl('lnpulsesp', 'Pulse speed', -3, 3, 0.01, 0.8, f2),
        sl('lnpulsew', 'Pulse width', 0, 1, 0.01, 0.3, pct), sl('lnpulsesync', 'In step', 0, 1, 0.01, 0.5, pct, '100% is a single front crossing the whole field; 0 lets every line pulse on its own.'), sl('lnpulsetint', 'Pulse tint', 0, 1, 0.01, 0.5, pct),
        { type: 'color', colors: [{ k: 'lnPulseCol', label: 'Waves', value: '#ffffff' }] },
        sub('Threads'), sl('lnthread', 'Threads', 0, 3, 0.01, 0, offOr(f2), 'Hair-thin links between neighbouring lines. They only show where lines are squeezed together, so dense regions knit into a mesh.'),
        sl('lnthreadn', 'Thread count', 1, 400, 1, 45, (v) => Math.round(v) + 'k', 'How many threads, in thousands. They are taken from the line particles.', { lfo: false }), sl('lnthreadreach', 'Thread reach', 0.002, 0.2, 0.001, 0.015, (v) => v.toFixed(3), 'How close two lines must be before a thread lights up between them.'), sl('lnthreadhop', 'Neighbours', 1, 24, 1, 6, int, 'How many lines over a thread may reach.'),
        sub('Depth motes'), sl('lnmotes', 'Motes', 0, 3000, 10, 0, int, 'Sparse motes floating through the whole space. In focus they are invisible; near the lens or far behind they swell into soft discs.', { lfo: false }),
        sl('lnmoteop', 'Mote opacity', 0, 2, 0.01, 0.6, f2), sl('lnmotesize', 'Mote size', 0.2, 3, 0.01, 1, f2), sl('lnmotedrift', 'Mote drift', 0, 3, 0.01, 0.5, f2)] },
    ] },
    { id: 'motion', name: 'Motion', groups: [
      { name: 'Flow', rows: [
        { type: 'note', text: 'How flowing particles travel over the surface.' },
        ch('fstyle', 'Style', 0, [[0, 'Swirl'], [1, 'Bands'], [2, 'Spiral'], [3, 'Sources'], [4, 'Cells']], 'The large-scale pattern of the flow. Turbulence still adds smaller swirls on top.'),
        sub('Rim current'), ch('currim', 'Rim current', 'off', [['off', 'Off'], ['on', 'On']], 'A current running round the outline of the shape as you see it. Particles within its width are swept round the edge and keep circling.'),
        sl('curspeed', 'Current speed', -2, 2, 0.01, 0.8, f2), sl('curw', 'Current width', 0.05, 0.8, 0.01, 0.22, pct),
        sl('fdetail', 'Style detail', 1, 10, 0.1, 3, (v) => v.toFixed(1)), sl('fpitch', 'Spiral pitch', -1.5, 1.5, 0.01, 0.4, f2), sl('fwander', 'Source wander', 0, 3, 0.01, 1, offOr(times)),
        sl('speed', 'Flow speed', 0, 8, 0.01, reduceMotion ? 0.25 : 1, offOr(times)), sl('turb', 'Turbulence', 0, 2, 0.01, 1, f2), sl('scale', 'Swirl size', 0.3, 3, 0.01, 1, times),
        sl('cling', 'Surface cling', 0, 1, 0.01, 0.9, pct, 'High slides along the surface in sheets; low lets particles lift off and churn.'),
        sl('momentum', 'Momentum', 0, 1, 0.01, 0.5, pct),
        sl('fchange', 'Flow change', 0, 40, 0.1, 1, (v) => (v < 0.05 ? 'frozen' : times(v)), 'How fast the currents themselves move on. At 1 the pattern takes many seconds to become a new one, so particles run along it like rails. Around 10 it changes several times a second, like gusty air.'),
        sub('Depth'), sl('f3roll', 'Rolling', 0, 1, 0.01, 0, offOr(pct), 'Off by default. Currents rise through the coat in some places and sink in others, running out over the top and back underneath, so particles pass over and under one another. It needs a coat to roll in: raise Depth (Population → Shape) if it is a thin skin.'),
        sl('f3size', 'Roll size', 0.3, 3, 0.01, 1, times, 'How big each rising and sinking cell is.'),
        sl('f3shear', 'Depth shear', -1, 1, 0.01, 0, offOr(f2), 'Off by default. Each depth in the coat flows its own way: toward the top it turns and runs faster, so the coat shows parallax as it moves. Below 0 it turns the other way.'),
        sub('On the beat'),
        ch('ftmode', 'Tempo', 'off', [['off', 'Off'], ['reverse', 'Reverse'], ['surge', 'Surge'], ['freeze', 'Freeze'], ['jump', 'Jump']]), ch('ftevery', 'Every', 1, EVERY), sl('ftamt', 'Amount', 0, 1, 0.01, 1, pct),
        sl('ftjtravel', 'Travel', 0.2, 10, 0.05, 2, (v) => v.toFixed(2) + ' s', 'How much each kick moves things on: this many seconds of the flow, smoke or swarm, run through in a burst. The more, the further they get and the more their form develops.'),
        sl('ftjtime', 'Move time', 0.03, 2, 0.01, 0.3, (v) => v.toFixed(2) + ' s', 'How long the burst lasts. The same Travel packed into less time is faster and harder.'),
        ch('ftjease', 'Ease', 'out', [['snap', 'Snap'], ['out', 'Ease out'], ['smooth', 'Smooth'], ['in', 'Ease in'], ['linear', 'Even']], 'How the burst runs: all at once, fast then settling, slow-fast-slow, speeding up to a dead stop, or even throughout.'),
        ch('ftjseed', 'New flow each kick', 'off', [['off', 'Off'], ['on', 'On']], 'On: the currents change on every kick, and the burst shows the new pattern forming. Off: the same currents carry on, kick after kick.'),
        sl('ftjvary', 'Variation', 0, 1, 0.01, 0.3, offOr(pct), 'Some particles travel further than others on each kick.'),
        sl('ftjrest', 'Rest drift', 0, 1, 0.01, 0, (v) => (v < 0.005 ? 'still' : pct(v)), 'Between kicks: dead still, or carrying on slowly.'),
        sl('ftjsteps', 'Quality', 1, 8, 1, 4, (v) => Math.round(v) + (Math.round(v) === 1 ? ' step' : ' steps'), 'How many smaller steps a burst is run in, each frame it lasts. More keeps fast bursts accurate (swarms do not overshoot, smoke does not smear) and costs that much more GPU work during the burst only.', { lfo: false })] },
      { name: 'Inside', rows: [
        sub('Smoke'), sl('smkspeed', 'Current', 0, 5, 0.01, 0.6, offOr(times), 'How fast the smoke drifts. Around 0.5 is a slow, heavy drift; 3 and up races round the shape.'), sl('smkscale', 'Swirl size', 0.3, 4, 0.01, 1, f2, 'Low: a few big slow rolls. High: many small eddies.'),
        sl('smkturb', 'Detail', 0, 2, 0.01, 1, f2), sl('smkfollow', 'Follow', 0.5, 30, 0.1, 14, (v) => v.toFixed(1), 'High: the smoke goes exactly where the current takes it. Low: it is heavy and slow to turn.'),
        sl('smkwisp', 'Wisps', 0, 3, 0.01, 1, offOr(f2), 'Lets the current gather the smoke into sheets and threads. Evenness works against it.'),
        sl('smkeven', 'Evenness', 0, 3, 0.01, 1, offOr(f2), 'Pressure: crowded places push particles out toward empty ones.'), sl('smklift', 'Lift', -2, 2, 0.01, 0, offOr(f2)),
        sub('Swarm'), sl('fkspeed', 'Cruising speed', 0.05, 3, 0.01, 0.45, f2), sl('fkagile', 'Agility', 0, 1, 0.01, 0.3, pct, 'How sharply each one may turn. Low banks in long, smooth curves like a flock of starlings; high darts and jinks like a cloud of gnats. The walls still turn them away.'), sl('fkalign', 'Turn together', 0, 10, 0.01, 3, f2), sl('fkgather', 'Gather', -2, 2, 0.01, 0.3, f2, 'Above 0 they close up into schools; below, they keep their distance.'),
        sl('fkwander', 'Wander', 0, 3, 0.01, 0.6, f2), sl('fkvary', 'Speed variety', 0, 1, 0.01, 0.4, pct),
        ch('fkwall', 'At the wall', 'steer', [['steer', 'Turn smoothly'], ['bounce', 'Bounce']], 'Turn smoothly: nearing the wall each one banks round and heads back into the middle, so the swarm flows. Bounce: each one comes straight off the wall, which looks busier and more jittery.'),
        sl('fkwallk', 'Wall turn', 0.2, 3, 0.01, 1, times, 'How hard they turn away from the wall when turning smoothly. Low lets them sweep along it before they come round.'),
        sub('Walls'), sl('wallb', 'Bounce', 0, 1, 0.01, 0.2, pct), sl('wallgrip', 'Grip', 0, 1, 0.01, 0, offOr(pct), 'How much a particle is slowed each time it touches the wall.'),
        sl('inform', 'Cloud shading', 0, 1, 0.01, 0.8, pct, 'Lights the cloud as a form: the sides of dense clumps that face the light are bright, the far sides dark.')] },
      { name: 'Home spring', rows: [
        { type: 'note', text: 'How pinned particles return to their place after a kick, a shockwave, the pointer or the wind.' },
        sl('home', 'Pull home', 0, 20, 0.01, 6, (v) => (v < 0.01 ? 'none' : v.toFixed(2))), sl('bounce', 'Bounce', 0, 1, 0.01, 0.35, pct, 'Low: they glide back and settle. High: they overshoot and wobble.'),
        sl('hvary', 'Variation', 0, 1, 0.01, 0.5, pct), sl('maxd', 'Max distance', 0.1, 6, 0.01, 2.5, f2), sl('crowd', 'Crowding', 0, 5, 0.01, 0, offOr(times), 'Packed grains push each other apart, so a squeezed lump spreads and piles up like sand instead of passing through itself. Works on a coarse grid: it shapes lumps, not single grains.')] },
      { name: 'Weight & air', rows: [
        sl('weight', 'Weight', 0, 1, 0.01, 0, offOr(pct), 'Each particle gets its own weight from its size: heavy ones answer the current, the spring and every push slowly, light ones at once. The cloud stops moving as one.'),
        sl('sizemix', 'Size mix', 0, 1, 0.01, 0, (v) => (v < 0.005 ? 'even' : pct(v)), 'Even: sizes spread evenly. Higher: almost all tiny with a few large, like dust. Sets weight too; to see it, turn up Look → Particles → Size variety.'),
        sl('air', 'Air', 0, 3, 0.01, 0, offOr(f2), 'A slow current that never stops, so the particles keep drifting whatever else is happening, each held back by its weight. Pinned and Cloud particles are carried round their places; flowing ones along the surface; smoke and swarms through the volume; solids too.'),
        sl('airdrift', 'Air wander', 0, 0.4, 0.005, 0.045, f2, 'How fast the current itself moves on.'), sl('airscale', 'Air scale', 0.1, 3, 0.01, 0.6, f2, 'How big its eddies are.'),
        sl('airdrag', 'Air grip', 0.2, 10, 0.01, 3.1, f2, 'How firmly the air carries a particle of weight 1.')] },
      { name: 'Wind', rows: [
        sl('wind', 'Wind', 0, 2.5, 0.01, 0, offOr(times), 'One wind for everything: on a shape, flowing particles stream downwind and peel off into a tail and pinned ones bend like grass.'), sl('winddir', 'Direction', 0, 360, 1, 180, deg),
        sl('windpeel', 'Peel', 0, 1, 0.01, 0.3, pct), sl('windtail', 'Tail length', 0.2, 2.5, 0.01, 1.2, f2), sl('windgust', 'Gusts', 0, 1, 0.01, 0.4, pct)] },
      /* [2026-12-19] the simulated air of the owner's Confluence Particles 3D, under its names */
      { name: 'Simulated air', rows: [
        sl('flair', 'Simulated air', 0, 3, 0.01, 0, offOr(times), 'Real moving air round the particles, one body of it for the whole scene. Particles that move drag it along, it rolls on by itself in swirls, and it carries every particle it reaches: so a push spreads round, curls and dies away instead of stopping where the force ends. This is how strongly it carries them. Each particle is held back by its weight (Emitter \u2192 Motion \u2192 Weight & air: Air grip).'),
        sl('flstir', 'Particles stir it', 0, 3, 0.01, 1, offOr(times), 'How hard moving particles drag the air with them. At 0 the air stays still and only slows them.'),
        sl('flcurl', 'Curl', 0, 40, 0.1, 9, f2, 'Keeps small swirls in the air alive instead of letting them smear away.'),
        sl('flrest', 'Comes to rest', 0, 4, 0.01, 1.1, f2, 'How quickly the air stops moving once nothing pushes it.'),
        sl('flturb', 'Turbulence', 0, 4, 0.01, 0, offOr(f2), 'A slow shifting wind that stirs the air wherever there are particles.'), sl('flturbscale', 'Turbulence detail', 0.5, 14, 0.05, 6, f2), sl('flturbspeed', 'Turbulence drift', 0, 2, 0.01, 0.5, f2),
        sl('flsolve', 'Pressure solve', 4, 60, 2, 20, (v) => String(Math.round(v)), 'More steps make a push spread further and rounder. Costs speed.', { lfo: false }),
        sub('Puffs'),
        sl('flprate', 'Puffs a second', 0, 8, 0.01, 0, offOr(f2), 'Bursts of air that blast outward from a spot and throw the particles round them. Here: how many come by themselves. A puff can also be fired by hand (the button below) or by sound and the beat (Triggers: Puff of air).'),
        ch('flpkind', 'Blows', 'even', [['even', 'Evenly'], ['burst', 'In a burst']], 'Evenly: a steady push that fades. In a burst: nearly all of it at once, so smoke is torn open into lobes and then rolls on by itself. Much stronger for the same Blast.'),
        sl('flpblast', 'Blast', 0, 12, 0.01, 1.4, f2, 'How hard a puff pushes the air outward.'),
        sl('flpirr', 'Uneven', 0, 1, 0.01, 0, offOr(pct), 'Puffs come a little early or late, and some are larger than others.'),
        sl('flpsize', 'Puff size', 0.05, 1.5, 0.01, 0.35, times, 'How wide a puff is, against the first emitter\u2019s size.'),
        sl('flpspread', 'Where they land', 0, 1.5, 0.01, 0.6, times, '0: always the middle of the scene. Higher: anywhere within that share of the first emitter\u2019s size.'),
        sl('flpthrow', 'Throw', 0, 3, 0.01, 0, offOr(f2), 'Each puff also throws its air one way, like a gust.'),
        sl('flpaim', 'Thrown toward', 0, 360, 1, 180, (v) => Math.round(v) + '\u00b0', 'In the picture: 0\u00b0 is to the right, 90\u00b0 is up. Needs Aim varies below 100%.'),
        sl('flpvary', 'Aim varies', 0, 1, 0.01, 1, pct, 'At 100% every puff is thrown a way of its own; at 0 all go the way set above.'),
        sl('flprag', 'Ragged', 0, 1, 0.01, 0.5, pct, 'Breaks the round blast into uneven lumps.'),
        sl('flplobes', 'Lobes', 0.5, 8, 0.05, 1, f2, 'How many lumps Ragged breaks a puff into: 1 is a few large ones, higher is a knobbly cloud.'),
        sl('flptaper', 'Taper', 0, 1, 0.01, 0, offOr(pct), 'The smoke of a thrown puff leaves from a narrow source and is opened out by the blast. Only when it blows In a burst.'),
        sl('flplen', 'Lasts', 0.05, 2, 0.01, 0.3, (v) => v.toFixed(2) + ' s', 'How long a puff keeps pushing.'),
        { type: 'buttons', buttons: [{ label: 'Puff', onClick: () => puffNow(1) }] }] },
      /* [2026-12-19] the smoke of the owner's Confluence Particles 3D: a real cloud in the simulated air, drawn and lit as a volume */
      { name: 'Smoke', rows: [
        sl('smoke', 'Smoke', 0, 3, 0.01, 0, offOr(times), 'Real smoke: a cloud that comes off the particles, is carried and curled by the simulated air, shadows itself and fades. Here: how much the particles give off. It hides behind the particles\u2019 front only with Light \u2192 Depth on True; otherwise it lies over everything.'),
        sub('Cloud'),
        sl('smmove', 'Only when moving', 0, 1, 0.01, 1, pct, 'At 100% only particles that are moving give off smoke, so it trails behind what a force or a puff stirs up and a mass at rest stays clear. At 0 every particle smokes all the time.'),
        sl('smpuff', 'Puffs make smoke', 0, 10, 0.01, 1, offOr(times), 'How much smoke each puff of air leaves behind.'),
        sl('smthick', 'Thickness', 0.2, 8, 0.01, 3.2, f2, 'How quickly the smoke turns solid to the eye.'),
        sl('smrise', 'Rises', -1, 1, 0.01, 0.15, f2, 'Smoke drifts up by itself (or sinks, below 0).'),
        sl('smlift', 'Lifts while fresh', -2, 2, 0.01, 0, f2, 'Fresh smoke lifts the air it is in (or drags it down, below 0), as hot smoke does, until it has aged.'),
        sl('smswell', 'Goes on swelling', 0, 3, 0.01, 0.5, offOr(f2), 'Fresh smoke keeps pushing the air apart for a while, so a cloud goes on growing after the puff is over.'),
        sub('Detail'),
        sl('smsharp', 'Crisp detail', 0, 1, 0.01, 0.8, pct, 'Takes out the blur that carrying smoke along adds, so wisps stay thin and edges stay clear. At 0 it melts together softly.'),
        sl('smbillow', 'Billows', 0, 1, 0.01, 0.75, pct, 'Smoke is born lumpy and carries its lumps along. This is how far they open the cloud up into billows and holes.'),
        sl('smwisp', 'Fine wisps', 0, 1.5, 0.01, 0.7, offOr(pct), 'Threads, creases and frayed edges finer than the smoke itself is worked out, pulled along by the air and lit by the key light. This is what keeps it sharp up close.'),
        sl('smwispsize', 'Wisps are', 0.5, 2.5, 0.01, 1, times, 'Low: larger lumps. High: finer threads.'),
        sub('Quality'),
        ch('smq', 'While you work', narrow ? 'draft' : 'high', [['draft', 'Draft'], ['good', 'Good'], ['high', 'High'], ['ultra', 'Ultra'], ['own', 'Own']], 'How finely the smoke is worked out and drawn while you dial in a look. Draft is quick and soft; Ultra shows the most and needs a strong graphics card. Changing it starts the smoke afresh, and very fine smoke curls a little differently. Own: set the two parts yourself. Presets leave this alone.'),
        ch('smres', 'Drawn at', narrow ? 'quick' : 'fine', [['quick', 'Quick'], ['fine', 'Fine'], ['full', 'Full']], 'How many pixels the smoke is drawn with. Quick is softer and lightest. Full is one for one with the picture: best for a video, heavy on a large screen.'),
        ch('smgrid', 'Fineness', narrow ? '96' : '160', [['96', 'Low'], ['128', 'Mid'], ['160', 'High'], ['192', 'Higher'], ['256', 'Highest']], 'How fine the smoke itself is worked out. The upper ones show smaller wisps and need a strong graphics card. Changing it starts the smoke afresh.'),
        ch('smrender', 'Ultra when rendering', 'on', [['on', 'On'], ['off', 'Off']], 'On: a video is always made with Ultra smoke, whatever you work with here (on a phone, High). Off: a video looks exactly as set above.'),
        sub('Life & colour'),
        sl('smlife', 'Lives', 1, 60, 0.5, 60, (v) => (v > 59.5 ? 'no end' : v.toFixed(1) + ' s'), 'How long smoke lasts before it goes. All the way up only Thins ends it.'),
        sl('smsoft', 'Goes over', 0.05, 1, 0.01, 0.5, pct, 'The last share of its life over which it fades away.'),
        sl('smfade', 'Thins', 0, 4, 0.01, 0.6, f2, 'How fast it thins away from the moment it appears. At 0 it stays until it has lived its life or drifts out of the scene.'),
        sl('smcool', 'Ages', 0, 3, 0.01, 0.25, offOr(f2), 'How quickly fresh smoke turns from the Fresh colour to the Old one.'),
        { type: 'color', colors: [{ k: 'smcol', label: 'Fresh', value: '#d9d9d9' }, { k: 'smold', label: 'Old', value: '#a8a8a8' }, { k: 'smtintcol', label: 'Depth tint', value: '#ff8a3c' }, { k: 'smshcol', label: 'Shadows', value: '#ffffff' }, { k: 'smrimcol', label: 'Thin edges', value: '#7ea6e6' }, { k: 'smglowcol', label: 'Glow', value: '#ffb37a' }] },
        sub('Light'),
        sl('smkey', 'Key light', 0, 6, 0.01, 1, times, 'How brightly the key light shows in the smoke.'),
        sl('smlights', 'Point lights', 0, 3, 0.01, 1, offOr(times), 'How brightly the floating lights and the core light show in the smoke. They light it from inside, and the smoke and the particles in between shade it.'),
        sl('smbounce', 'Bounced light', 0, 3, 0.01, 0.5, offOr(times), 'Light the particles pass on to the smoke round them: an orange core tints it. Needs Light \u2192 Bounce.'),
        sl('smamb', 'Ambient', 0, 1, 0.01, 0.25, f2, 'Light the smoke has even in its own shadow, in the Shadows colour.'),
        sl('smg', 'Forward glow', -0.6, 0.9, 0.01, 0.4, f2, 'Looking toward the light through the smoke, it glows. Below 0 it is brightest lit from our side.'),
        sub('Shadow'),
        sl('smshadow', 'Shadows itself', 0, 8, 0.01, 1, times, 'How dark the side away from the light gets.'),
        sl('smcast', 'Shades the particles', 0, 1, 0.01, 1, offOr(pct), 'How far the smoke keeps light from the particles in it and behind it.'),
        sl('smtake', 'Particles shade it', 0, 3, 0.01, 0.5, offOr(times), 'How far the particles keep light from the smoke, so a solid mass throws its shadow through it. Needs Light \u2192 Occlusion, Bounce or Cloud shadows.'),
        sub('Material'),
        sl('smsoot', 'Sootiness', 0, 1, 0.01, 0, offOr(pct), 'How much light it swallows. Low is white steam, high is black oil smoke that shows mostly by what it hides.'),
        sl('sminner', 'Soft inner light', 0, 2, 0.01, 0.5, offOr(times), 'Light bouncing about inside, so the thick of the cloud glows softly instead of going dead dark.'),
        sl('smtint', 'Depth tint', 0, 1, 0.01, 0, offOr(pct), 'Light changes colour on its way through: the Depth tint colour survives longest, so the depths turn warm (or whatever colour you give it).'),
        sl('smedge', 'Dark skin', 0, 1, 0.01, 0.2, offOr(pct), 'Darkens the thin skin on the lit side, so the bulges stand out.'),
        sl('smrim', 'Thin edges', 0, 4, 0.01, 0, offOr(times), 'How much more light the thinnest smoke catches, in the Thin edges colour.'),
        sl('smglow', 'Fresh smoke glows', 0, 4, 0.01, 0, offOr(times), 'New smoke gives off light of its own, in the Glow colour, and cools as it ages.'),
        sl('smiri', 'Iridescence', 0, 1, 0.01, 0, offOr(pct), 'Colours that slide through the smoke with its depth and the angle, like an oil film.'), sl('smiriscale', 'Iridescence bands', 0.05, 4, 0.01, 0.7, f2), sl('smirishift', 'Iridescence shift', 0, 1, 0.005, 0, f2, 'Slides the colours along. Put an LFO on it to make them cycle.')] },
      { name: 'Forces', rows: [
        { type: 'note', text: 'Every force that moves the particles lives here: four forces, each one or more invisible points that move through the shape and shove, carve, swing, drag, gather, flatten, bead, cut, warp, lure, scare off or paint what they pass, spin a vortex or blow a jet. Pinned particles spring back after a force passes (Drivers → Home spring); free ones keep what was done to them.' },
        ch('fnshow', 'Show forces', 'off', [['off', 'Hidden'], ['on', 'Show']], 'Rings showing where each force is and how far it reaches, for setting things up.'),
        sub('Paint'), sl('fnpaintfade', 'Paint fades', 0.2, 20, 0.1, 3, secs, 'How long the colour a Paint force leaves takes to fade.'), sl('fnpaintglow', 'Paint glow', 0, 3, 0.01, 0, offOr(times), 'Painted particles also glow in the colour.'),
        sub('Vortex shape'), sl('fnvheight', 'Height', 0, 1.5, 0.01, 0, offOr(f2), 'Above 0 every vortex rises into a tornado.'), sl('fnvflare', 'Flare', 0, 1.5, 0.01, 0.55, f2), sl('fnvlift', 'Lift', 0.1, 2.5, 0.01, 0.8, f2),
        ch('fnvspin', 'Spin', 'mixed', [['ccw', '↺'], ['cw', '↻'], ['mixed', 'Mixed'], ['alt', 'Alternate']], 'Which way the vortices turn. Alternate: neighbours spin opposite ways, like meshed gears. Each force’s Spin speed scales it, and below 0 reverses it.'),
        sub('Jet shape'), sl('fnjreach', 'Jet reach', 0.3, 3, 0.01, 1.6, f2, 'How far each jet blows into the shape.')] },
      { name: 'Force A', rows: [
        ch('fn1type', 'Force', 'off', [['off', 'Off'], ['push', 'Push'], ['pull', 'Pull'], ['swirl', 'Swirl'], ['scatter', 'Scatter'], ['orbit', 'Orbit'], ['pulse', 'Pulses'], ['void', 'Void'], ['part', 'Part'], ['lens', 'Lens'], ['gravity', 'Gravity'], ['wake', 'Wake'], ['grab', 'Grab'], ['drag', 'Drag'], ['rush', 'Rush'], ['ring', 'Ring'], ['disc', 'Disc'], ['clump', 'Clump'], ['shear', 'Shear'], ['bulge', 'Bulge'], ['pinch', 'Pinch'], ['twist', 'Twist'], ['bait', 'Bait'], ['predator', 'Predator'], ['paint', 'Paint'], ['vortex', 'Vortex'], ['jet', 'Jet']], 'Push shoves outward. Pull draws in. Swirl spins round its axis. Scatter churns apart. Orbit gathers onto a shell and circles. Pulses sends out rings of push. Void: a ball nothing can be inside; what reaches it slides round (on the surface the flow parts round it with a wake). Lens: a glass ball; particles pass straight through it, seen magnified in its middle and crowded at its rim (Strength: how strong the lens is). Gravity: falls in harder the nearer, and swings round. Wake: drags along whatever it moves through. Grab: takes hold of what is inside it and carries it as one body, along its own path and turning round its axis (Spin speed), like a hand in cloth. Drag slows everything inside; Rush speeds it up. Ring gathers onto a spinning circle; Disc flattens onto a spinning plane. Clump beads into droplets. Shear slides two halves past each other. Bulge and Pinch swell or squeeze the form; Twist wrings it. Bait is followed; Predator is fled. Paint moves nothing, but colours what it passes through. Vortex: a whirlpool on the surface that can rise into a tornado. Jet: a stream blown inward from the surface.'),
        ch('fn1plane', 'Acts', 'ball', [['ball', 'As a ball (3D)'], ['surface', 'On the surface (2D)']], 'As a ball: it acts in space, so what is near it can be lifted off the surface. On the surface: it sits on the shape and acts along the skin only, like a circle drawn on it; nothing lifts off.'), ch('fn1gather', 'Gather', 'centre', [['centre', 'At the centre'], ['shell', 'On a shell'], ['ring', 'On a ring']], 'At the centre: everything is drawn into one point. On a shell: they gather on a ball round it (a circle on the skin, when it acts on the surface). On a ring: they gather on a circle round its axis (Tilt and Heading set it).'), sl('fn1perim', 'Perimeter', 0.05, 1, 0.01, 0.5, pct, 'How far out they gather, as a share of its Size.'), sl('fn1pthick', 'Thickness', 0, 1, 0.01, 0.2, pct, 'From a crisp line to a soft band.'), sl('fn1pdrift', 'Drift', -3, 3, 0.01, 0, offOr(f2), 'Once gathered they slide round the perimeter; below 0 the other way.'), sl('fn1str', 'Strength', 0, 3, 0.01, 1, times), sl('fn1grip', 'Grip', 0, 1, 0.01, 0, offOr(pct), 'How firmly it takes hold. At 0 it pushes, building up speed over a moment against what the particles were doing. Raised, it sets their motion outright: they swirl, gather or flee at full speed at once, and go back to their own ways as soon as it passes.'), sl('fn1size', 'Size', 0.05, 2.5, 0.01, 0.6, f2, 'How far it reaches, as a share of the shape (a jet: how wide it is).'),
        ch('fn1fall', 'Falloff', 'smooth', [['smooth', 'Smooth'], ['linear', 'Linear'], ['hard', 'Hard edge'], ['long', 'Long reach']], 'How the force fades toward the edge of its reach. Long reach keeps a faint pull far beyond it.'),
        sub('Spin'), sl('fn1spin', 'Spin speed', -3, 3, 0.01, 1, (v) => (Math.abs(v) < 0.005 ? 'none' : v.toFixed(2) + '×'), 'How fast it turns what it holds, apart from how hard it pulls. Below 0 it turns the other way.'),
        sl('fn1draw', 'Draw in', -1, 1, 0.01, 0, offOr(f2), 'While it spins, it also draws what it turns inward (above 0) or flings it outward (below 0).'),
        ch('fn1axis', 'Axis', 'fixed', [['fixed', 'Set'], ['tumble', 'Tumbling'], ['follow', 'Follows its motion']], 'The axis Swirl, Orbit, Ring, Disc, Twist and Gravity turn round, and the plane Shear cuts along. Set: at the tilt and heading below. Follows its motion: it points the way the force is travelling, like a comet.'),
        sl('fn1tilt', 'Tilt', 0, 180, 1, 0, deg, 'How far the axis leans from upright: 90° lies it on its side, 180° turns it upside down (which reverses the spin).'), sl('fn1aim', 'Heading', 0, 360, 1, 0, deg, 'Which way a tilted axis leans.'),
        sl('fn1tumble', 'Tumble speed', 0, 3, 0.01, 0.6, times),
        sub('Motion'), ch('fn1where', 'Where', 'any', [['any', 'Anywhere'], ['surface', 'On the surface'], ['inside', 'Just inside'], ['outside', 'Just outside']], 'Anywhere: it roams free in space. On the surface, just inside or just outside: its path is laid onto Emitter 1’s shape, so it glides over (or under) the skin as it moves. Vortices and jets always sit on the surface.'), sl('fn1wdepth', 'Depth', 0, 1, 0.01, 0.3, pct, 'How far under or above the surface it sits.'), ch('fn1move', 'Moves', 'wander', [['still', 'Still'], ['wander', 'Wander'], ['orbit', 'Orbit'], ['figure8', 'Figure eight'], ['sweep', 'Sweep'], ['beat', 'On the beat'], ['dart', 'Dart'], ['lights', 'Ride the lights'], ['poles', 'Top & bottom']], 'On the beat: it jumps to a new spot, every bar at low speed up to every half beat at high. Dart: it holds still, then darts somewhere new. Ride the lights: each copy sits on a floating light. Vortices and jets always sit on the surface.'),
        sl('fn1speed', 'Speed', 0, 3, 0.01, 0.5, times), sl('fn1range', 'Range', 0, 2, 0.01, 0.6, f2, 'How far from the centre it travels.'),
        sl('fn1glide', 'Glide', 0, 1, 0.01, 0, offOr(pct), 'Weight and momentum: it eases after where it is heading, overshooting a little and settling, instead of following exactly. High feels heavy and floaty.'),
        ch('fn1ease', 'Ease', 'smooth', [['snap', 'Snap'], ['smooth', 'Smooth'], ['out', 'Ease out'], ['over', 'Overshoot'], ['bounce', 'Bounce']], 'How it travels to each new spot when it jumps on the beat or darts: in a cut, smoothly, fast then settling, shooting past and coming back, or bouncing to rest.'),
        sl('fn1etime', 'Move time', 0.05, 2, 0.01, 0.25, secs, 'How long each jump or dart takes.'),
        sl('fn1ptilt', 'Path tilt', 0, 90, 1, 30, deg, 'How steeply its orbit, figure eight or sweep is tipped from level.'), sl('fn1pell', 'Path squash', 0, 0.95, 0.01, 0, offOr(pct), 'Flattens a round orbit or figure eight into an ellipse.'),
        sl('fn1rough', 'Roughness', 0, 1, 0.01, 0, offOr(pct), 'Wander: from a smooth drift to a jittery, darting path.'),
        sl('fn1copies', 'Copies', 1, 8, 1, 1, int, 'More points with the same settings, spread round its path (sixteen at most in all).', { lfo: false }), sl('fn1kick', 'Kick punch', 0, 3, 0.01, 0, offOr(times), 'Its strength (and light) jump on every kick.'),
        ch('fn1dart', 'Darts', 'random', [['random', 'At random'], ['beat', 'On the beat']]), ch('fn1devery', 'Dart every', 1, [[0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]), ch('fn1dturn', 'Copies dart', 'all', [['all', 'Together'], ['turn', 'One at a time']]),
        sub('Randomness'), sl('fn1vary', 'Variety', 0, 1, 0.01, 0, offOr(pct), 'Copies differ from each other in size, strength and pace.'), sl('fn1breakup', 'Breakup', 0, 1, 0.01, 0, offOr(pct), 'Inside its reach the force comes in drifting patches, tearing the form unevenly.'),
        sl('fn1flicker', 'Flicker', 0, 1, 0.01, 0, offOr(pct), 'Strength (and its light) waver and sometimes drop out.'),
        ch('fn1strobe', 'Strobe', 'off', [['off', 'Off'], ['tempo', 'On the beat'], ['free', 'Random']], 'The force (and its light) hits in flashes that die away: on the beat, or at random moments.'), ch('fn1severy', 'Flash every', 1, [[0.25, '¼ beat'], [0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]),
        sl('fn1srate', 'Random rate', 0.2, 12, 0.1, 2, (v) => v.toFixed(1) + ' /s'), sl('fn1slen', 'Flash length', 0.03, 0.95, 0.01, 0.45, pct, 'How long each flash lasts before it has died away.'), sl('fn1stagger', 'Stagger', 0, 1, 0.01, 0, offOr(pct), 'Copies on the beat flash one after another.'),
        sub('Carries'), sl('fn1shield', 'Shield', 0, 1.5, 0.01, 0, offOr(pct), 'A ball round the force, as big as this share of its reach, that nothing gets through: particles are pushed ahead of it, slip round its sides and close in behind, as round the Shield hover tool. Its feel is set in Pointer → Shield.'), sl('fn1light', 'Light', 0, 4, 0.01, 0, offOr(times), 'It is also a point light, travelling with the force.'), sl('fn1ember', 'Embers', 0, 2, 0.01, 0, offOr(times), 'Particles round it catch and burn as it passes, in the Embers look (Light → Embers), leaving a glowing wake.'), sl('fn1boost', 'Glow', 0, 3, 0.01, 0, offOr(times), 'The particles it touches brighten and glow, shaded ones too, and fade back as it passes.'), sl('fn1spark', 'Sparkle', 0, 3, 0.01, 0, offOr(times), 'The particles it touches glitter, in the sparkle colour (Light → Sparkle).'),
        sl('fn1disc', 'Disc', 0, 3, 0.01, 1, offOr(times), 'The light itself, seen as a bright disc (it blurs with depth of field).'), sl('fn1glow', 'Halo', 0, 4, 0.01, 1, offOr(times)), sl('fn1glowsize', 'Halo size', 0.2, 4, 0.01, 1, times),
        { type: 'color', colors: [{ k: 'fn1col', label: 'Colour', value: '#ffb36b' }] }] },
      { name: 'Force B', rows: [
        ch('fn2type', 'Force', 'off', [['off', 'Off'], ['push', 'Push'], ['pull', 'Pull'], ['swirl', 'Swirl'], ['scatter', 'Scatter'], ['orbit', 'Orbit'], ['pulse', 'Pulses'], ['void', 'Void'], ['part', 'Part'], ['lens', 'Lens'], ['gravity', 'Gravity'], ['wake', 'Wake'], ['grab', 'Grab'], ['drag', 'Drag'], ['rush', 'Rush'], ['ring', 'Ring'], ['disc', 'Disc'], ['clump', 'Clump'], ['shear', 'Shear'], ['bulge', 'Bulge'], ['pinch', 'Pinch'], ['twist', 'Twist'], ['bait', 'Bait'], ['predator', 'Predator'], ['paint', 'Paint'], ['vortex', 'Vortex'], ['jet', 'Jet']], 'Push shoves outward. Pull draws in. Swirl spins round its axis. Scatter churns apart. Orbit gathers onto a shell and circles. Pulses sends out rings of push. Void: a ball nothing can be inside; what reaches it slides round (on the surface the flow parts round it with a wake). Lens: a glass ball; particles pass straight through it, seen magnified in its middle and crowded at its rim (Strength: how strong the lens is). Gravity: falls in harder the nearer, and swings round. Wake: drags along whatever it moves through. Grab: takes hold of what is inside it and carries it as one body, along its own path and turning round its axis (Spin speed), like a hand in cloth. Drag slows everything inside; Rush speeds it up. Ring gathers onto a spinning circle; Disc flattens onto a spinning plane. Clump beads into droplets. Shear slides two halves past each other. Bulge and Pinch swell or squeeze the form; Twist wrings it. Bait is followed; Predator is fled. Paint moves nothing, but colours what it passes through. Vortex: a whirlpool on the surface that can rise into a tornado. Jet: a stream blown inward from the surface.'),
        ch('fn2plane', 'Acts', 'ball', [['ball', 'As a ball (3D)'], ['surface', 'On the surface (2D)']], 'As a ball: it acts in space, so what is near it can be lifted off the surface. On the surface: it sits on the shape and acts along the skin only, like a circle drawn on it; nothing lifts off.'), ch('fn2gather', 'Gather', 'centre', [['centre', 'At the centre'], ['shell', 'On a shell'], ['ring', 'On a ring']], 'At the centre: everything is drawn into one point. On a shell: they gather on a ball round it (a circle on the skin, when it acts on the surface). On a ring: they gather on a circle round its axis (Tilt and Heading set it).'), sl('fn2perim', 'Perimeter', 0.05, 1, 0.01, 0.5, pct, 'How far out they gather, as a share of its Size.'), sl('fn2pthick', 'Thickness', 0, 1, 0.01, 0.2, pct, 'From a crisp line to a soft band.'), sl('fn2pdrift', 'Drift', -3, 3, 0.01, 0, offOr(f2), 'Once gathered they slide round the perimeter; below 0 the other way.'), sl('fn2str', 'Strength', 0, 3, 0.01, 1, times), sl('fn2grip', 'Grip', 0, 1, 0.01, 0, offOr(pct), 'How firmly it takes hold. At 0 it pushes, building up speed over a moment against what the particles were doing. Raised, it sets their motion outright: they swirl, gather or flee at full speed at once, and go back to their own ways as soon as it passes.'), sl('fn2size', 'Size', 0.05, 2.5, 0.01, 0.6, f2, 'How far it reaches, as a share of the shape (a jet: how wide it is).'),
        ch('fn2fall', 'Falloff', 'smooth', [['smooth', 'Smooth'], ['linear', 'Linear'], ['hard', 'Hard edge'], ['long', 'Long reach']], 'How the force fades toward the edge of its reach. Long reach keeps a faint pull far beyond it.'),
        sub('Spin'), sl('fn2spin', 'Spin speed', -3, 3, 0.01, 1, (v) => (Math.abs(v) < 0.005 ? 'none' : v.toFixed(2) + '×'), 'How fast it turns what it holds, apart from how hard it pulls. Below 0 it turns the other way.'),
        sl('fn2draw', 'Draw in', -1, 1, 0.01, 0, offOr(f2), 'While it spins, it also draws what it turns inward (above 0) or flings it outward (below 0).'),
        ch('fn2axis', 'Axis', 'fixed', [['fixed', 'Set'], ['tumble', 'Tumbling'], ['follow', 'Follows its motion']], 'The axis Swirl, Orbit, Ring, Disc, Twist and Gravity turn round, and the plane Shear cuts along. Set: at the tilt and heading below. Follows its motion: it points the way the force is travelling, like a comet.'),
        sl('fn2tilt', 'Tilt', 0, 180, 1, 0, deg, 'How far the axis leans from upright: 90° lies it on its side, 180° turns it upside down (which reverses the spin).'), sl('fn2aim', 'Heading', 0, 360, 1, 0, deg, 'Which way a tilted axis leans.'),
        sl('fn2tumble', 'Tumble speed', 0, 3, 0.01, 0.6, times),
        sub('Motion'), ch('fn2where', 'Where', 'any', [['any', 'Anywhere'], ['surface', 'On the surface'], ['inside', 'Just inside'], ['outside', 'Just outside']], 'Anywhere: it roams free in space. On the surface, just inside or just outside: its path is laid onto Emitter 1’s shape, so it glides over (or under) the skin as it moves. Vortices and jets always sit on the surface.'), sl('fn2wdepth', 'Depth', 0, 1, 0.01, 0.3, pct, 'How far under or above the surface it sits.'), ch('fn2move', 'Moves', 'orbit', [['still', 'Still'], ['wander', 'Wander'], ['orbit', 'Orbit'], ['figure8', 'Figure eight'], ['sweep', 'Sweep'], ['beat', 'On the beat'], ['dart', 'Dart'], ['lights', 'Ride the lights'], ['poles', 'Top & bottom']], 'On the beat: it jumps to a new spot, every bar at low speed up to every half beat at high. Dart: it holds still, then darts somewhere new. Ride the lights: each copy sits on a floating light. Vortices and jets always sit on the surface.'),
        sl('fn2speed', 'Speed', 0, 3, 0.01, 0.5, times), sl('fn2range', 'Range', 0, 2, 0.01, 0.6, f2, 'How far from the centre it travels.'),
        sl('fn2glide', 'Glide', 0, 1, 0.01, 0, offOr(pct), 'Weight and momentum: it eases after where it is heading, overshooting a little and settling, instead of following exactly. High feels heavy and floaty.'),
        ch('fn2ease', 'Ease', 'smooth', [['snap', 'Snap'], ['smooth', 'Smooth'], ['out', 'Ease out'], ['over', 'Overshoot'], ['bounce', 'Bounce']], 'How it travels to each new spot when it jumps on the beat or darts: in a cut, smoothly, fast then settling, shooting past and coming back, or bouncing to rest.'),
        sl('fn2etime', 'Move time', 0.05, 2, 0.01, 0.25, secs, 'How long each jump or dart takes.'),
        sl('fn2ptilt', 'Path tilt', 0, 90, 1, 30, deg, 'How steeply its orbit, figure eight or sweep is tipped from level.'), sl('fn2pell', 'Path squash', 0, 0.95, 0.01, 0, offOr(pct), 'Flattens a round orbit or figure eight into an ellipse.'),
        sl('fn2rough', 'Roughness', 0, 1, 0.01, 0, offOr(pct), 'Wander: from a smooth drift to a jittery, darting path.'),
        sl('fn2copies', 'Copies', 1, 8, 1, 1, int, 'More points with the same settings, spread round its path (sixteen at most in all).', { lfo: false }), sl('fn2kick', 'Kick punch', 0, 3, 0.01, 0, offOr(times), 'Its strength (and light) jump on every kick.'),
        ch('fn2dart', 'Darts', 'random', [['random', 'At random'], ['beat', 'On the beat']]), ch('fn2devery', 'Dart every', 1, [[0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]), ch('fn2dturn', 'Copies dart', 'all', [['all', 'Together'], ['turn', 'One at a time']]),
        sub('Randomness'), sl('fn2vary', 'Variety', 0, 1, 0.01, 0, offOr(pct), 'Copies differ from each other in size, strength and pace.'), sl('fn2breakup', 'Breakup', 0, 1, 0.01, 0, offOr(pct), 'Inside its reach the force comes in drifting patches, tearing the form unevenly.'),
        sl('fn2flicker', 'Flicker', 0, 1, 0.01, 0, offOr(pct), 'Strength (and its light) waver and sometimes drop out.'),
        ch('fn2strobe', 'Strobe', 'off', [['off', 'Off'], ['tempo', 'On the beat'], ['free', 'Random']], 'The force (and its light) hits in flashes that die away: on the beat, or at random moments.'), ch('fn2severy', 'Flash every', 1, [[0.25, '¼ beat'], [0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]),
        sl('fn2srate', 'Random rate', 0.2, 12, 0.1, 2, (v) => v.toFixed(1) + ' /s'), sl('fn2slen', 'Flash length', 0.03, 0.95, 0.01, 0.45, pct, 'How long each flash lasts before it has died away.'), sl('fn2stagger', 'Stagger', 0, 1, 0.01, 0, offOr(pct), 'Copies on the beat flash one after another.'),
        sub('Carries'), sl('fn2shield', 'Shield', 0, 1.5, 0.01, 0, offOr(pct), 'A ball round the force, as big as this share of its reach, that nothing gets through: particles are pushed ahead of it, slip round its sides and close in behind, as round the Shield hover tool. Its feel is set in Pointer → Shield.'), sl('fn2light', 'Light', 0, 4, 0.01, 0, offOr(times), 'It is also a point light, travelling with the force.'), sl('fn2ember', 'Embers', 0, 2, 0.01, 0, offOr(times), 'Particles round it catch and burn as it passes, in the Embers look (Light → Embers), leaving a glowing wake.'), sl('fn2boost', 'Glow', 0, 3, 0.01, 0, offOr(times), 'The particles it touches brighten and glow, shaded ones too, and fade back as it passes.'), sl('fn2spark', 'Sparkle', 0, 3, 0.01, 0, offOr(times), 'The particles it touches glitter, in the sparkle colour (Light → Sparkle).'),
        sl('fn2disc', 'Disc', 0, 3, 0.01, 1, offOr(times), 'The light itself, seen as a bright disc (it blurs with depth of field).'), sl('fn2glow', 'Halo', 0, 4, 0.01, 1, offOr(times)), sl('fn2glowsize', 'Halo size', 0.2, 4, 0.01, 1, times),
        { type: 'color', colors: [{ k: 'fn2col', label: 'Colour', value: '#7fb8ff' }] }] },
      { name: 'Force C', rows: [
        ch('fn3type', 'Force', 'off', [['off', 'Off'], ['push', 'Push'], ['pull', 'Pull'], ['swirl', 'Swirl'], ['scatter', 'Scatter'], ['orbit', 'Orbit'], ['pulse', 'Pulses'], ['void', 'Void'], ['part', 'Part'], ['lens', 'Lens'], ['gravity', 'Gravity'], ['wake', 'Wake'], ['grab', 'Grab'], ['drag', 'Drag'], ['rush', 'Rush'], ['ring', 'Ring'], ['disc', 'Disc'], ['clump', 'Clump'], ['shear', 'Shear'], ['bulge', 'Bulge'], ['pinch', 'Pinch'], ['twist', 'Twist'], ['bait', 'Bait'], ['predator', 'Predator'], ['paint', 'Paint'], ['vortex', 'Vortex'], ['jet', 'Jet']], 'Push shoves outward. Pull draws in. Swirl spins round its axis. Scatter churns apart. Orbit gathers onto a shell and circles. Pulses sends out rings of push. Void: a ball nothing can be inside; what reaches it slides round (on the surface the flow parts round it with a wake). Lens: a glass ball; particles pass straight through it, seen magnified in its middle and crowded at its rim (Strength: how strong the lens is). Gravity: falls in harder the nearer, and swings round. Wake: drags along whatever it moves through. Grab: takes hold of what is inside it and carries it as one body, along its own path and turning round its axis (Spin speed), like a hand in cloth. Drag slows everything inside; Rush speeds it up. Ring gathers onto a spinning circle; Disc flattens onto a spinning plane. Clump beads into droplets. Shear slides two halves past each other. Bulge and Pinch swell or squeeze the form; Twist wrings it. Bait is followed; Predator is fled. Paint moves nothing, but colours what it passes through. Vortex: a whirlpool on the surface that can rise into a tornado. Jet: a stream blown inward from the surface.'),
        ch('fn3plane', 'Acts', 'ball', [['ball', 'As a ball (3D)'], ['surface', 'On the surface (2D)']], 'As a ball: it acts in space, so what is near it can be lifted off the surface. On the surface: it sits on the shape and acts along the skin only, like a circle drawn on it; nothing lifts off.'), ch('fn3gather', 'Gather', 'centre', [['centre', 'At the centre'], ['shell', 'On a shell'], ['ring', 'On a ring']], 'At the centre: everything is drawn into one point. On a shell: they gather on a ball round it (a circle on the skin, when it acts on the surface). On a ring: they gather on a circle round its axis (Tilt and Heading set it).'), sl('fn3perim', 'Perimeter', 0.05, 1, 0.01, 0.5, pct, 'How far out they gather, as a share of its Size.'), sl('fn3pthick', 'Thickness', 0, 1, 0.01, 0.2, pct, 'From a crisp line to a soft band.'), sl('fn3pdrift', 'Drift', -3, 3, 0.01, 0, offOr(f2), 'Once gathered they slide round the perimeter; below 0 the other way.'), sl('fn3str', 'Strength', 0, 3, 0.01, 1, times), sl('fn3grip', 'Grip', 0, 1, 0.01, 0, offOr(pct), 'How firmly it takes hold. At 0 it pushes, building up speed over a moment against what the particles were doing. Raised, it sets their motion outright: they swirl, gather or flee at full speed at once, and go back to their own ways as soon as it passes.'), sl('fn3size', 'Size', 0.05, 2.5, 0.01, 0.6, f2, 'How far it reaches, as a share of the shape (a jet: how wide it is).'),
        ch('fn3fall', 'Falloff', 'smooth', [['smooth', 'Smooth'], ['linear', 'Linear'], ['hard', 'Hard edge'], ['long', 'Long reach']], 'How the force fades toward the edge of its reach. Long reach keeps a faint pull far beyond it.'),
        sub('Spin'), sl('fn3spin', 'Spin speed', -3, 3, 0.01, 1, (v) => (Math.abs(v) < 0.005 ? 'none' : v.toFixed(2) + '×'), 'How fast it turns what it holds, apart from how hard it pulls. Below 0 it turns the other way.'),
        sl('fn3draw', 'Draw in', -1, 1, 0.01, 0, offOr(f2), 'While it spins, it also draws what it turns inward (above 0) or flings it outward (below 0).'),
        ch('fn3axis', 'Axis', 'fixed', [['fixed', 'Set'], ['tumble', 'Tumbling'], ['follow', 'Follows its motion']], 'The axis Swirl, Orbit, Ring, Disc, Twist and Gravity turn round, and the plane Shear cuts along. Set: at the tilt and heading below. Follows its motion: it points the way the force is travelling, like a comet.'),
        sl('fn3tilt', 'Tilt', 0, 180, 1, 0, deg, 'How far the axis leans from upright: 90° lies it on its side, 180° turns it upside down (which reverses the spin).'), sl('fn3aim', 'Heading', 0, 360, 1, 0, deg, 'Which way a tilted axis leans.'),
        sl('fn3tumble', 'Tumble speed', 0, 3, 0.01, 0.6, times),
        sub('Motion'), ch('fn3where', 'Where', 'any', [['any', 'Anywhere'], ['surface', 'On the surface'], ['inside', 'Just inside'], ['outside', 'Just outside']], 'Anywhere: it roams free in space. On the surface, just inside or just outside: its path is laid onto Emitter 1’s shape, so it glides over (or under) the skin as it moves. Vortices and jets always sit on the surface.'), sl('fn3wdepth', 'Depth', 0, 1, 0.01, 0.3, pct, 'How far under or above the surface it sits.'), ch('fn3move', 'Moves', 'figure8', [['still', 'Still'], ['wander', 'Wander'], ['orbit', 'Orbit'], ['figure8', 'Figure eight'], ['sweep', 'Sweep'], ['beat', 'On the beat'], ['dart', 'Dart'], ['lights', 'Ride the lights'], ['poles', 'Top & bottom']], 'On the beat: it jumps to a new spot, every bar at low speed up to every half beat at high. Dart: it holds still, then darts somewhere new. Ride the lights: each copy sits on a floating light. Vortices and jets always sit on the surface.'),
        sl('fn3speed', 'Speed', 0, 3, 0.01, 0.5, times), sl('fn3range', 'Range', 0, 2, 0.01, 0.6, f2, 'How far from the centre it travels.'),
        sl('fn3glide', 'Glide', 0, 1, 0.01, 0, offOr(pct), 'Weight and momentum: it eases after where it is heading, overshooting a little and settling, instead of following exactly. High feels heavy and floaty.'),
        ch('fn3ease', 'Ease', 'smooth', [['snap', 'Snap'], ['smooth', 'Smooth'], ['out', 'Ease out'], ['over', 'Overshoot'], ['bounce', 'Bounce']], 'How it travels to each new spot when it jumps on the beat or darts: in a cut, smoothly, fast then settling, shooting past and coming back, or bouncing to rest.'),
        sl('fn3etime', 'Move time', 0.05, 2, 0.01, 0.25, secs, 'How long each jump or dart takes.'),
        sl('fn3ptilt', 'Path tilt', 0, 90, 1, 30, deg, 'How steeply its orbit, figure eight or sweep is tipped from level.'), sl('fn3pell', 'Path squash', 0, 0.95, 0.01, 0, offOr(pct), 'Flattens a round orbit or figure eight into an ellipse.'),
        sl('fn3rough', 'Roughness', 0, 1, 0.01, 0, offOr(pct), 'Wander: from a smooth drift to a jittery, darting path.'),
        sl('fn3copies', 'Copies', 1, 8, 1, 1, int, 'More points with the same settings, spread round its path (sixteen at most in all).', { lfo: false }), sl('fn3kick', 'Kick punch', 0, 3, 0.01, 0, offOr(times), 'Its strength (and light) jump on every kick.'),
        ch('fn3dart', 'Darts', 'random', [['random', 'At random'], ['beat', 'On the beat']]), ch('fn3devery', 'Dart every', 1, [[0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]), ch('fn3dturn', 'Copies dart', 'all', [['all', 'Together'], ['turn', 'One at a time']]),
        sub('Randomness'), sl('fn3vary', 'Variety', 0, 1, 0.01, 0, offOr(pct), 'Copies differ from each other in size, strength and pace.'), sl('fn3breakup', 'Breakup', 0, 1, 0.01, 0, offOr(pct), 'Inside its reach the force comes in drifting patches, tearing the form unevenly.'),
        sl('fn3flicker', 'Flicker', 0, 1, 0.01, 0, offOr(pct), 'Strength (and its light) waver and sometimes drop out.'),
        ch('fn3strobe', 'Strobe', 'off', [['off', 'Off'], ['tempo', 'On the beat'], ['free', 'Random']], 'The force (and its light) hits in flashes that die away: on the beat, or at random moments.'), ch('fn3severy', 'Flash every', 1, [[0.25, '¼ beat'], [0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]),
        sl('fn3srate', 'Random rate', 0.2, 12, 0.1, 2, (v) => v.toFixed(1) + ' /s'), sl('fn3slen', 'Flash length', 0.03, 0.95, 0.01, 0.45, pct, 'How long each flash lasts before it has died away.'), sl('fn3stagger', 'Stagger', 0, 1, 0.01, 0, offOr(pct), 'Copies on the beat flash one after another.'),
        sub('Carries'), sl('fn3shield', 'Shield', 0, 1.5, 0.01, 0, offOr(pct), 'A ball round the force, as big as this share of its reach, that nothing gets through: particles are pushed ahead of it, slip round its sides and close in behind, as round the Shield hover tool. Its feel is set in Pointer → Shield.'), sl('fn3light', 'Light', 0, 4, 0.01, 0, offOr(times), 'It is also a point light, travelling with the force.'), sl('fn3ember', 'Embers', 0, 2, 0.01, 0, offOr(times), 'Particles round it catch and burn as it passes, in the Embers look (Light → Embers), leaving a glowing wake.'), sl('fn3boost', 'Glow', 0, 3, 0.01, 0, offOr(times), 'The particles it touches brighten and glow, shaded ones too, and fade back as it passes.'), sl('fn3spark', 'Sparkle', 0, 3, 0.01, 0, offOr(times), 'The particles it touches glitter, in the sparkle colour (Light → Sparkle).'),
        sl('fn3disc', 'Disc', 0, 3, 0.01, 1, offOr(times), 'The light itself, seen as a bright disc (it blurs with depth of field).'), sl('fn3glow', 'Halo', 0, 4, 0.01, 1, offOr(times)), sl('fn3glowsize', 'Halo size', 0.2, 4, 0.01, 1, times),
        { type: 'color', colors: [{ k: 'fn3col', label: 'Colour', value: '#ff5a8a' }] }] },
      { name: 'Force D', rows: [
        ch('fn4type', 'Force', 'off', [['off', 'Off'], ['push', 'Push'], ['pull', 'Pull'], ['swirl', 'Swirl'], ['scatter', 'Scatter'], ['orbit', 'Orbit'], ['pulse', 'Pulses'], ['void', 'Void'], ['part', 'Part'], ['lens', 'Lens'], ['gravity', 'Gravity'], ['wake', 'Wake'], ['grab', 'Grab'], ['drag', 'Drag'], ['rush', 'Rush'], ['ring', 'Ring'], ['disc', 'Disc'], ['clump', 'Clump'], ['shear', 'Shear'], ['bulge', 'Bulge'], ['pinch', 'Pinch'], ['twist', 'Twist'], ['bait', 'Bait'], ['predator', 'Predator'], ['paint', 'Paint'], ['vortex', 'Vortex'], ['jet', 'Jet']], 'Push shoves outward. Pull draws in. Swirl spins round its axis. Scatter churns apart. Orbit gathers onto a shell and circles. Pulses sends out rings of push. Void: a ball nothing can be inside; what reaches it slides round (on the surface the flow parts round it with a wake). Lens: a glass ball; particles pass straight through it, seen magnified in its middle and crowded at its rim (Strength: how strong the lens is). Gravity: falls in harder the nearer, and swings round. Wake: drags along whatever it moves through. Grab: takes hold of what is inside it and carries it as one body, along its own path and turning round its axis (Spin speed), like a hand in cloth. Drag slows everything inside; Rush speeds it up. Ring gathers onto a spinning circle; Disc flattens onto a spinning plane. Clump beads into droplets. Shear slides two halves past each other. Bulge and Pinch swell or squeeze the form; Twist wrings it. Bait is followed; Predator is fled. Paint moves nothing, but colours what it passes through. Vortex: a whirlpool on the surface that can rise into a tornado. Jet: a stream blown inward from the surface.'),
        ch('fn4plane', 'Acts', 'ball', [['ball', 'As a ball (3D)'], ['surface', 'On the surface (2D)']], 'As a ball: it acts in space, so what is near it can be lifted off the surface. On the surface: it sits on the shape and acts along the skin only, like a circle drawn on it; nothing lifts off.'), ch('fn4gather', 'Gather', 'centre', [['centre', 'At the centre'], ['shell', 'On a shell'], ['ring', 'On a ring']], 'At the centre: everything is drawn into one point. On a shell: they gather on a ball round it (a circle on the skin, when it acts on the surface). On a ring: they gather on a circle round its axis (Tilt and Heading set it).'), sl('fn4perim', 'Perimeter', 0.05, 1, 0.01, 0.5, pct, 'How far out they gather, as a share of its Size.'), sl('fn4pthick', 'Thickness', 0, 1, 0.01, 0.2, pct, 'From a crisp line to a soft band.'), sl('fn4pdrift', 'Drift', -3, 3, 0.01, 0, offOr(f2), 'Once gathered they slide round the perimeter; below 0 the other way.'), sl('fn4str', 'Strength', 0, 3, 0.01, 1, times), sl('fn4grip', 'Grip', 0, 1, 0.01, 0, offOr(pct), 'How firmly it takes hold. At 0 it pushes, building up speed over a moment against what the particles were doing. Raised, it sets their motion outright: they swirl, gather or flee at full speed at once, and go back to their own ways as soon as it passes.'), sl('fn4size', 'Size', 0.05, 2.5, 0.01, 0.6, f2, 'How far it reaches, as a share of the shape (a jet: how wide it is).'),
        ch('fn4fall', 'Falloff', 'smooth', [['smooth', 'Smooth'], ['linear', 'Linear'], ['hard', 'Hard edge'], ['long', 'Long reach']], 'How the force fades toward the edge of its reach. Long reach keeps a faint pull far beyond it.'),
        sub('Spin'), sl('fn4spin', 'Spin speed', -3, 3, 0.01, 1, (v) => (Math.abs(v) < 0.005 ? 'none' : v.toFixed(2) + '×'), 'How fast it turns what it holds, apart from how hard it pulls. Below 0 it turns the other way.'),
        sl('fn4draw', 'Draw in', -1, 1, 0.01, 0, offOr(f2), 'While it spins, it also draws what it turns inward (above 0) or flings it outward (below 0).'),
        ch('fn4axis', 'Axis', 'fixed', [['fixed', 'Set'], ['tumble', 'Tumbling'], ['follow', 'Follows its motion']], 'The axis Swirl, Orbit, Ring, Disc, Twist and Gravity turn round, and the plane Shear cuts along. Set: at the tilt and heading below. Follows its motion: it points the way the force is travelling, like a comet.'),
        sl('fn4tilt', 'Tilt', 0, 180, 1, 0, deg, 'How far the axis leans from upright: 90° lies it on its side, 180° turns it upside down (which reverses the spin).'), sl('fn4aim', 'Heading', 0, 360, 1, 0, deg, 'Which way a tilted axis leans.'),
        sl('fn4tumble', 'Tumble speed', 0, 3, 0.01, 0.6, times),
        sub('Motion'), ch('fn4where', 'Where', 'any', [['any', 'Anywhere'], ['surface', 'On the surface'], ['inside', 'Just inside'], ['outside', 'Just outside']], 'Anywhere: it roams free in space. On the surface, just inside or just outside: its path is laid onto Emitter 1’s shape, so it glides over (or under) the skin as it moves. Vortices and jets always sit on the surface.'), sl('fn4wdepth', 'Depth', 0, 1, 0.01, 0.3, pct, 'How far under or above the surface it sits.'), ch('fn4move', 'Moves', 'beat', [['still', 'Still'], ['wander', 'Wander'], ['orbit', 'Orbit'], ['figure8', 'Figure eight'], ['sweep', 'Sweep'], ['beat', 'On the beat'], ['dart', 'Dart'], ['lights', 'Ride the lights'], ['poles', 'Top & bottom']], 'On the beat: it jumps to a new spot, every bar at low speed up to every half beat at high. Dart: it holds still, then darts somewhere new. Ride the lights: each copy sits on a floating light. Vortices and jets always sit on the surface.'),
        sl('fn4speed', 'Speed', 0, 3, 0.01, 0.5, times), sl('fn4range', 'Range', 0, 2, 0.01, 0.6, f2, 'How far from the centre it travels.'),
        sl('fn4glide', 'Glide', 0, 1, 0.01, 0, offOr(pct), 'Weight and momentum: it eases after where it is heading, overshooting a little and settling, instead of following exactly. High feels heavy and floaty.'),
        ch('fn4ease', 'Ease', 'smooth', [['snap', 'Snap'], ['smooth', 'Smooth'], ['out', 'Ease out'], ['over', 'Overshoot'], ['bounce', 'Bounce']], 'How it travels to each new spot when it jumps on the beat or darts: in a cut, smoothly, fast then settling, shooting past and coming back, or bouncing to rest.'),
        sl('fn4etime', 'Move time', 0.05, 2, 0.01, 0.25, secs, 'How long each jump or dart takes.'),
        sl('fn4ptilt', 'Path tilt', 0, 90, 1, 30, deg, 'How steeply its orbit, figure eight or sweep is tipped from level.'), sl('fn4pell', 'Path squash', 0, 0.95, 0.01, 0, offOr(pct), 'Flattens a round orbit or figure eight into an ellipse.'),
        sl('fn4rough', 'Roughness', 0, 1, 0.01, 0, offOr(pct), 'Wander: from a smooth drift to a jittery, darting path.'),
        sl('fn4copies', 'Copies', 1, 8, 1, 1, int, 'More points with the same settings, spread round its path (sixteen at most in all).', { lfo: false }), sl('fn4kick', 'Kick punch', 0, 3, 0.01, 0, offOr(times), 'Its strength (and light) jump on every kick.'),
        ch('fn4dart', 'Darts', 'random', [['random', 'At random'], ['beat', 'On the beat']]), ch('fn4devery', 'Dart every', 1, [[0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]), ch('fn4dturn', 'Copies dart', 'all', [['all', 'Together'], ['turn', 'One at a time']]),
        sub('Randomness'), sl('fn4vary', 'Variety', 0, 1, 0.01, 0, offOr(pct), 'Copies differ from each other in size, strength and pace.'), sl('fn4breakup', 'Breakup', 0, 1, 0.01, 0, offOr(pct), 'Inside its reach the force comes in drifting patches, tearing the form unevenly.'),
        sl('fn4flicker', 'Flicker', 0, 1, 0.01, 0, offOr(pct), 'Strength (and its light) waver and sometimes drop out.'),
        ch('fn4strobe', 'Strobe', 'off', [['off', 'Off'], ['tempo', 'On the beat'], ['free', 'Random']], 'The force (and its light) hits in flashes that die away: on the beat, or at random moments.'), ch('fn4severy', 'Flash every', 1, [[0.25, '¼ beat'], [0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]),
        sl('fn4srate', 'Random rate', 0.2, 12, 0.1, 2, (v) => v.toFixed(1) + ' /s'), sl('fn4slen', 'Flash length', 0.03, 0.95, 0.01, 0.45, pct, 'How long each flash lasts before it has died away.'), sl('fn4stagger', 'Stagger', 0, 1, 0.01, 0, offOr(pct), 'Copies on the beat flash one after another.'),
        sub('Carries'), sl('fn4shield', 'Shield', 0, 1.5, 0.01, 0, offOr(pct), 'A ball round the force, as big as this share of its reach, that nothing gets through: particles are pushed ahead of it, slip round its sides and close in behind, as round the Shield hover tool. Its feel is set in Pointer → Shield.'), sl('fn4light', 'Light', 0, 4, 0.01, 0, offOr(times), 'It is also a point light, travelling with the force.'), sl('fn4ember', 'Embers', 0, 2, 0.01, 0, offOr(times), 'Particles round it catch and burn as it passes, in the Embers look (Light → Embers), leaving a glowing wake.'), sl('fn4boost', 'Glow', 0, 3, 0.01, 0, offOr(times), 'The particles it touches brighten and glow, shaded ones too, and fade back as it passes.'), sl('fn4spark', 'Sparkle', 0, 3, 0.01, 0, offOr(times), 'The particles it touches glitter, in the sparkle colour (Light → Sparkle).'),
        sl('fn4disc', 'Disc', 0, 3, 0.01, 1, offOr(times), 'The light itself, seen as a bright disc (it blurs with depth of field).'), sl('fn4glow', 'Halo', 0, 4, 0.01, 1, offOr(times)), sl('fn4glowsize', 'Halo size', 0.2, 4, 0.01, 1, times),
        { type: 'color', colors: [{ k: 'fn4col', label: 'Colour', value: '#9fffb0' }] }] },
    ] },
    { id: 'net', name: 'Links', groups: [
      { name: 'Join', rows: [
        { type: 'note', text: 'Lines between marked particles: raise Marks to start. With two or more emitters on, the marks are shared between them and links run from one emitter to another.' },
        ch('nfrom', 'Marks from', 'all', [['e1', 'Emitter 1'], ['all', 'All emitters']], 'Emitter 1: the network lives on Emitter 1. All emitters: the marks are shared out among every emitter that is on (by how many particles each has), so links join one emitter to another. Links run then picks which of those links show.'),
        ch('nacross', 'Links run', 'all', [['all', 'Everywhere'], ['within', 'Inside each emitter'], ['between', 'Between emitters']], 'With marks from all emitters. Everywhere: links join any two marks. Inside each emitter: each emitter gets its own web, none cross. Between emitters: only links from one emitter to another.'),   // [across 2026-12-15]
        sl('nmarks', 'Marks', 0, MARKS.length - 1, 1, 0, (v) => { const n = MARKS[Math.round(v)]; return n >= 10000 ? (n >= 100000 ? Math.round(n / 1000) : (n / 1000).toFixed(1).replace(/\.0$/, '')) + 'k' : String(n); }, 'How many particles are marked, taken evenly from all kinds: up to 262k. Nearest and By kind links use up to 65k of them.', { lfo: false }),
        ch('lkmode', 'Join', 'partners', [['partners', 'Partners'], ['nearest', 'Nearest'], ['kind', 'By kind']], 'Partners: each mark gets fixed partners, some far more popular than others: a network of hubs and long rays. Nearest: each mark joins the marks nearest to it. By kind: the same, among marks of one kind only. Nearest and By kind use up to 65,536 marks.'),
        ch('lkkind', 'Kind', 0, [[0, 'Pinned'], [1, 'Flowing'], [2, 'Inside'], [3, 'On lines'], [4, 'Around it / other emitters'], [5, 'On the shape / Emitter 1'], [6, 'Inside each emitter'], [7, 'Between emitters']], 'Inside each emitter: each emitter meshed on its own. Between emitters: only links from one emitter to another.'), sl('lkk', 'Links per mark', 1, 6, 1, 3, int), sl('lkreach', 'Link reach', 0.05, 3, 0.01, 0.6, f2, 'How far a nearest link may reach.'),
        sl('lkglitch', 'Glitch', 0, 1, 0.01, 0, offOr(pct), 'Links normally hold their partners and hand over smoothly. Glitch makes this share of the marks drop their partners and grab new ones at once, over and over.'),
        sl('lkglrate', 'Glitch rate', 0.5, 60, 0.1, 12, (v) => v.toFixed(1) + ' /s', 'How many times a second the glitching marks pick again.'),
        sl('ncbridge', 'Bridge links', 0, 1, 0.01, 0.15, pct, 'Links between clusters, as a share of the links within one.')] },
      { name: 'Appearance', rows: [
        ch('nlinkmode', 'Links show', 'close', [['fixed', 'Always'], ['close', 'While close'], ['closeall', 'While close, all links']], 'Always: every node keeps its partners whatever the distance. While close: a link inside an emitter appears as its two ends come within Link distance and fades as they part; links between emitters always show. While close, all links: those fade with distance too (at three times the distance).'),
        sl('nreach', 'Link distance', 0.02, 3, 0.01, 0.5, f2, 'How close two nodes must be for their link to show. The first way to trim a network that is too busy.'),
        sl('nlpn', 'Partners per node', 1, 48, 1, 8, int, 'How many other nodes each node may link to. With While close, most partners are too far away to show, so raise this for a denser web.', { lfo: false }),
        sl('nmaxlinks', 'Most links', 50, 524288, 1, 16000, int, 'A hard cap on the number of links. Fewer links are drawn in finer pieces, so pulses and dots look smoother.', { lfo: false }),
        sl('nhub', 'Hub skew', 0, 5, 0.05, 1, f2, 'How unevenly partners are shared: higher gives a few star-like hubs and many quiet nodes.', { lfo: false }), sl('nseed', 'Seed', 1, 999, 1, 7, int, 'A different seed links different nodes.', { lfo: false }),
        sub('Brightness'), sl('nbrcc', 'Inside an emitter', 0, 1.5, 0.005, 0.4, f2), sl('nbrco', 'Between emitters', 0, 1, 0.005, 0.3, f2, 'How bright the links from one emitter to another are.'), sl('nbroo', 'Around a shape', 0, 1, 0.005, 0.05, f2, 'How bright the links are among particles living Around it.'),
        sub('Line'), sl('nlinew', 'Width', 0.3, 5, 0.05, 1, (v) => v.toFixed(2) + ' px'), sl('ndotpx', 'Dot spacing', 1, 12, 0.1, 3, (v) => (v < 1.5 ? 'solid' : v.toFixed(1) + ' px'), 'Pixels between the dots of a link. At the bottom the links are plain lines.'),
        sl('nldepth', 'Depth dimming', 0, 4, 0.01, 1.5, f2, 'How strongly links dim and thin with distance from the camera.'), ch('nlfogmode', 'Fog', 'scene', [['scene', 'Like the scene'], ['own', 'Own amount']], 'Links fade in the scene\u2019s fog (Light → Atmosphere) like everything else, or by their own amount.'), sl('nlfog', 'Fog amount', 0, 1, 0.01, 0, offOr(pct)),
        sl('nldof', 'Depth of field', 0, 2, 0.01, 1, offOr(times), 'How much links blur with the scene’s depth of field (Post → Depth of field): out of focus they widen and thin out, like the particles. At 0 they stay crisp at every distance.'),
        ch('nblend', 'Drawn as', 'add', [['add', 'Glow'], ['over', 'Solid']]),
        sub('Colour'), ch('ncolmode', 'Colour', 5, [[5, 'From the particles'], [0, 'Flat'], [1, 'Inner / outer'], [2, 'By depth'], [3, 'Rainbow along'], [4, 'Rainbow by link']], 'From the particles: each line takes the colours of the two particles it joins, as lit, sparkling and heated.'),
        { type: 'color', colors: [{ k: 'nColA', label: 'Links A', value: '#ffffff' }, { k: 'nColB', label: 'Links B', value: '#6fb6ff' }] }, sl('nhue', 'Hue turn', 0, 1, 0.01, 0, f2), sl('nhuesp', 'Hue drift', -2, 2, 0.01, 0, offOr(f2))] },
      { name: 'Waves & flashes', rows: [
        sl('npulse', 'Waves', 0, 2, 0.01, 0, offOr(f2), 'Waves of brightness running along the links.'),
        ch('npulseorder', 'Runs', 0, [[0, 'A to B'], [1, 'B to A'], [2, 'Outward'], [3, 'Inward'], [4, 'From the centre'], [5, 'Each its own'], [6, 'Link by link']]),
        sl('npulsesp', 'Speed', -4, 4, 0.01, 1.5, f2), sl('npulsew', 'Waves per link', 0, 4, 0.05, 1, f2), sl('npulsesharp', 'Sharpness', 0, 1, 0.01, 0.5, pct),
        sub('Random flashes'), sl('nflash', 'Flash rate', 0, 6, 0.01, 0, offOr((v) => v.toFixed(2) + ' /s'), 'How often each link rolls for a flash.'), sl('nflashprob', 'Chance', 0, 1, 0.01, 0.15, pct),
        sl('nflashgain', 'Gain', 0, 10, 0.05, 3, f2), sl('nflashdecay', 'Decay', 0.5, 12, 0.1, 4, f2), sl('nflashhalo', 'Halo', 0, 6, 0.05, 1.5, f2), sl('nflashair', 'Light the haze', 0, 25, 0.01, 0, offOr(times), 'Strong flashes light the haze round them (Light → Atmosphere → Haze), as lightning lights a cloud: up to 32 links at once.'), sl('nflashairr', 'Haze reach', 0.1, 2, 0.01, 0.3, f2, 'How far into the haze each flash’s light spreads: tight round the line, or a wide cloud of glow.'),
        ch('nflashon', 'Which links', 0, [[0, 'All'], [1, 'Inner'], [2, 'Inner to outer'], [3, 'Outer'], [4, 'All but inner']])] },
      { name: 'Growth & signal', rows: [
        { type: 'note', text: 'Both travel through the partner lists, hop by hop from a source node, whether or not a link is showing.' },
        ch('nsource', 'Starts from', 'hubs', [['hubs', 'Biggest hubs'], ['random', 'Random']]), sl('nsources', 'Sources', 1, 6, 1, 1, int, null, { lfo: false }),
        ch('ngrow', 'Growth', 'off', [['off', 'Off'], ['once', 'Grow once'], ['loop', 'Grow, vanish, again'], ['pulse', 'Grow and retract']], 'The network builds itself outward from its source, link by link.'),
        { type: 'buttons', buttons: [{ label: 'Grow again', onClick: () => Net.regrow() }] },
        sl('ngrowsp', 'Growth time', 0.02, 1, 0.01, 0.1, (v) => (1 / v).toFixed(1) + ' s'), sl('ngrowhold', 'Hold', 0, 10, 0.1, 2, secs), sl('ngrowgap', 'Pause', 0, 5, 0.1, 0.5, secs), sl('ngrowjit', 'Raggedness', 0, 2, 0.01, 0.6, f2),
        sub('Signal'), sl('nsignal', 'Signal', 0, 12, 0.05, 0, offOr(f2), 'Packets of light leave the source and travel outward along the links, branching at every node.'),
        sl('nsigrate', 'Packets', 0.1, 4, 0.01, 1, (v) => v.toFixed(2) + ' /s'), sl('nsigsp', 'Speed', 0.2, 8, 0.01, 2, (v) => v.toFixed(2) + ' hops/s'), sl('nsigw', 'Length', 0.03, 1, 0.01, 0.25, f2), sl('nsighalo', 'Halo', 0, 6, 0.05, 1.5, f2)] },
      { name: 'Force layout', rows: [
        ch('nforce', 'Force-directed layout', 'off', [['off', 'Off'], ['on', 'On']], 'Nodes push each other apart and links act as springs, round the place each would have. Acts on the first 512 nodes.'),
        sl('nfrep', 'Repulsion', 0, 3, 0.01, 0.5, f2), sl('nfrest', 'Link rest length', 0.1, 4, 0.05, 1, f2), sl('nfstr', 'Link strength', 0, 3, 0.01, 0.5, f2), sl('nfgrav', 'Pull toward home', 0, 1, 0.01, 0.3, pct, 'How much the place each node would have still pulls it (0 = pure physics).')] },
    ] },
    { id: 'light', name: 'Light', groups: [
      { name: 'Key light', rows: [
        ch('lspace', 'Light follows', 'view', [['view', 'View'], ['shape', 'Shape'], ['world', 'World']], 'View keeps the light fixed on screen as you orbit. Shape fixes it to the shape, so it turns with it. World fixes it in space: Direction is then a compass bearing and Height the angle above the horizon.'),
        sl('light', 'Direction', 0, 360, 1, 135, deg), sl('lrot', 'Turning', -90, 90, 1, 0, (v) => (Math.abs(v) < 0.5 ? 'still' : (v > 0 ? '' : '−') + Math.abs(v) + '°/s'), 'Keeps the light going round, this many degrees a second, from wherever Direction puts it. Negative turns the other way.'), sl('elev', 'Height', -89, 89, 1, 28, deg, 'Low grazes across the form; high lights it from the front (or from above, in World). Below 0 the light is behind the form (below the horizon, in World) and shines through its edges.'),
        ch('klmode', 'Key light', 'sun', [['sun', 'Sun'], ['spot', 'Spotlight']], 'Sun: from one direction, equally everywhere. Spotlight: it stands at a distance along its direction and shines a cone at the subject, fading at its edge and with distance. (Shadows still fall as from the sun.)'),
        sl('kldist', 'Distance', 0.5, 15, 0.01, 4, times, 'How far the spotlight stands from the centre, in shape sizes.'), sl('klcone', 'Cone', 3, 90, 0.1, 30, deg, 'How wide its beam is.'), sl('kledge', 'Edge softness', 0, 1, 0.01, 0.4, pct, 'From a hard-edged pool of light to a soft fade.'), sl('klfall', 'Falloff', 0, 3, 0.01, 1, offOr(f2), 'How fast it dims with distance: 1 as a real light (near parts brighter, far parts darker), 0 none.'),
        sl('lightInt', 'Intensity', 0, 3, 0.01, 1, offOr(times)), sl('keyK', 'Temperature', 999, 12000, 50, 999, (v) => (v < 1000 ? 'off' : Math.round(v) + ' K'), 'Colours the key light as a real source would be: 1900 K a candle, 3200 K a tungsten lamp, 5600 K daylight, 9000 K a blue sky. Off uses the colour below.'), sl('keysoft', 'Source size', 0, 1, 0.01, 0, offOr(pct), 'A bigger light: softer shadow edges and a broader sheen.'), sl('ambient', 'Ambient', 0, 1, 0.005, 0.05, offOr((v) => v.toFixed(3)), 'Fill on the shadow side. 0 lets it fall to black.'),
        sl('wrap', 'Wrap round', 0, 1, 0.01, 0.5, pct, 'How far the light wraps round the form into its shadow side.'), sl('formsh', 'Form shading', 0, 1, 0.01, 1, pct, 'How much faces turned from the light go dark, which is what shows the form.'),
        sl('formmass', 'Form from the mass', 0, 1, 0.01, 0, offOr(pct), 'Off: each particle is lit as the side of the shape it belongs to, wherever it has been pushed; particles with no side of their own (a Cloud, emitted ones, those flying free round a shape) are lit by the mass round them anyway. Raised: it is lit by where the particles round it really are, so a tongue dragged out of the shape gets its own light side and dark side. Needs Occlusion, Bounce or Cloud shadows above 0.'),
        sl('shadow', 'Shadow', 0, 1, 0.01, 0.85, offOr(pct), 'How much the particles shadow each other, through the depth of the form.'), sl('sheen', 'Sheen', 0, 3, 0.01, 1, offOr(times), 'The silky highlight along each flowing particle’s direction of travel.'),
        sl('shthru', 'Light reaches in', 0, 1, 0.01, 0, offOr(pct), 'How far the key light travels into the mass before it is used up. Off: the first layer of particles stops it, so there is lit and there is shadow. Raised: it fades over a depth, so thick parts go dark gradually and thin sheets and edges glow through, as fine dust or silk does.'),
        sl('shgap', 'Shadow starts', 0, 2, 0.01, 0, (v) => (v < 0.005 ? 'at once' : f2(v)), 'How far under the surface a particle has to sit before its neighbours shadow it. At once: every grain just under the surface is darkened by a different amount, which reads as salt and pepper. Raised: the lit surface is even, and shadows are still cast across gaps and folds. Too high and thin sheets let light through.'),
        ch('rdepth', 'Depth', 'blend', [['blend', 'Blended'], ['true', 'True']], 'Blended: particles are laid over each other in no particular order (quick; a dark one behind can show through a bright one in front). True: every particle is a solid dot that hides what is behind it, and each frame is the average of several samples, so streaks are real motion blur and edges are smooth.'),
        sl('rskin', 'Front skin', 0.005, 0.3, 0.005, 0.04, f2, 'With True depth and 1 sample: how thick the front layer is that gets drawn over everything behind, as a share of the shape\u2019s size. Thin: the cleanest front, but sparse spray can look hard. Thick: softer, nearer to Blended.'),
        ch('rsamp', 'Samples a frame', '1', [['1', '1'], ['2', '2'], ['4', '4'], ['8', '8'], ['16', '16'], ['32', '32']], 'With True depth. 1: quick and smooth, streaks drawn as before. More: each frame is the average of that many draws of solid grains, so streaks are true motion blur; made for final renders, since few samples show as grain.'),
        ch('shq', 'Shadow quality', 'auto', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], 'How sharp the key light\u2019s shadows are. Each emitter has its own shadow map fitted round it. Low: 512 pixels, 4 depth layers. Medium: 1024, 8 layers. High: 2048, 8 layers, and the solids\u2019 shadow edges filtered more finely. Auto starts at Medium, steps down when the frame rate drops and tries a step up after a calm stretch; the status line shows where it is.'),
        { type: 'color', colors: [{ k: 'lightCol', label: 'Light', value: '#ffffff' }, { k: 'lightCol2', label: 'Strobe B', value: '#ff3b6b' }] },
        sub('Strobe'), ch('lstrobe', 'Strobe', 'off', [['off', 'Off'], ['tempo', 'On the beat'], ['free', 'Random']], 'Flashes the main light. Fast flashing can be uncomfortable, and can trigger seizures in people with photosensitive epilepsy. It stays off if your system is set to reduce motion.'),
        ch('lsevery', 'Flash every', 1, [[0.25, '¼ beat'], [0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]), sl('lsrate', 'Random rate', 0.2, 12, 0.1, 2, (v) => v.toFixed(1) + ' /s'), sl('lsrand', 'Randomness', 0, 1, 0.01, 0, offOr(pct), 'Makes the flashes irregular: some come late, some run longer or shorter, some are dimmer, and now and then one never comes.'),
        sl('lsduty', 'Flash length', 0.03, 0.95, 0.01, 0.3, pct), sl('lsdepth', 'Depth', 0, 1, 0.01, 1, pct), ch('lsalt', 'Colours', 'one', [['one', 'One'], ['two', 'Alternate two']]),
        ch('lstarget', 'Flashes', 'key', [['key', 'The main light'], ['lights', 'Every point light'], ['both', 'Both']], 'One strobe for every light: the floating lights, the lights forces carry and the core light flash and die away with it (each keeps its own strobe if it has one).'),
        sl('flsstag', 'Stagger', 0, 1, 0.01, 0, offOr(pct), 'Point lights on the beat strobe: at 0 all flash together; higher spreads them over quarter-beats.')] },
      { name: 'Rim light', rows: [
        sl('rim', 'Rim', 0, 3, 0.01, 1, offOr(times), 'A light behind the subject that outlines its silhouette, and catches columns best of all.'), sl('rimw', 'Rim width', 0, 1, 0.01, 0.35, pct),
        ch('rimmode', 'Comes from', 'key', [['key', 'Opposite the key'], ['own', 'Its own direction']]), sl('rimang', 'Rim direction', -180, 180, 1, 25, deg), sl('rimelev', 'Rim height', -60, 80, 1, 20, deg),
        { type: 'color', colors: [{ k: 'rimCol', label: 'Rim', value: '#bcd0ff' }] }] },
      { name: 'Globe light', rows: [
        { type: 'note', text: 'Treats the form as a solid world: a night side, a hidden far side, an atmosphere at its edge.' },
        sl('daynight', 'Day and night', 0, 1, 0.01, 0, offOr(pct)), sl('terminator', 'Dawn softness', 0, 1, 0.01, 0.35, pct), sl('farside', 'Hide far side', 0, 1, 0.01, 0, offOr(pct)),
        sl('atmo', 'Atmosphere', 0, 2, 0.01, 0, offOr(times)), { type: 'color', colors: [{ k: 'atmoCol', label: 'Atmosphere', value: '#6fa8ff' }] }] },
      { name: 'Embers', rows: [
        sl('embers', 'Embers', 0, 1, 0.01, 0, offOr(pct), 'This share of the particles burns by itself, like embers, and lights what is round it. Independent of every light.'),
        sl('embglow', 'Ember glow', 0, 4, 0.01, 1.2, times), { type: 'color', colors: [{ k: 'embHot', label: 'Hot', value: '#ffd27a' }, { k: 'embCool', label: 'Cool', value: '#ff4a1a' }] },
        ch('embwhere', 'Where', 'anywhere', [['anywhere', 'Anywhere'], ['surface', 'On the shape'], ['inside', 'Inside'], ['outer', 'Outer layer'], ['core', 'Round the core']], 'Round the core: a region at the core light’s place (Light → Core light → Position), whether that light is on or not.'),
        sl('embregion', 'Region size', 0.05, 2, 0.01, 0.5, f2), sl('embsoft', 'Region softness', 0, 1, 0.01, 0.5, pct),
        sub('Patches'), sl('embpatch', 'Patches', 0, 1, 0.01, 0, offOr(pct), 'Only parts burn, in patches that drift and change, like lava or a dying fire.'), sl('embpsize', 'Patch size', 0.05, 2, 0.01, 0.4, f2), sl('embdrift', 'Drift', 0, 3, 0.01, 0.5, offOr(times)),
        sub('Flicker'), sl('embflick', 'Flicker', 0, 1, 0.01, 0.4, offOr(pct)), sl('embflsp', 'Flicker speed', 0.1, 5, 0.01, 1, times),
        sub('Light'), sl('embcast', 'Light they cast', 0, 3, 0.01, 1, offOr(times), 'The embers light the particles round them, dark ones included.'), sl('embreach', 'Light reach', 0.05, 3, 0.01, 0.8, f2, 'How far that light carries beyond the burning area.'),
        sl('embkick', 'Kick flare', 0, 3, 0.01, 0, offOr(times), 'They flare on every kick.'),
        sub('Catching fire'), { type: 'note', text: 'Particles can also catch: they warm up near point lights and in the front of a pulse, glow in the Hot colour above, rise while they burn and cool again.' },
        sl('heat', 'Catch from lights', 0, 3, 0.01, 0, offOr(times)), sl('heatpulse', 'Catch from pulses', 0, 3, 0.01, 0, offOr(times)), sl('heatcool', 'Cooling', 0.1, 6, 0.01, 1.5, f2),
        sl('heatlift', 'Rise', -2, 3, 0.01, 1, f2), sl('heattint', 'Burning colour', 0, 1, 0.01, 0.8, pct), sl('heatglow', 'Burning glow', 0, 3, 0.01, 0.6, times)] },
      { name: 'Realism', rows: [
        { type: 'note', text: 'How light behaves in the cloud. Every particle is counted into a grid each frame, so the cloud can block light, shade itself and pass light on.' },
        sl('glowthru', 'Glow through the skin', 0, 1, 0.01, 0.4, pct, 'How much a light inside the shape shines out through its skin to the side facing you: the floating lights, the lights forces carry and the core light alike.'),
        sl('lgshadow', 'Cloud shadows', 0, 3, 0.01, 0.8, offOr(times), 'Floating lights, the core light and embers are blocked by the particles between them and what they light. The key light keeps its own shadow (Self-shadow) and uses this only when that is off.'),
        sl('lgao', 'Occlusion', 0, 3, 0.01, 0.5, offOr(times), 'Particles deep in a crowd see less of the surroundings and darken, as dust and smoke do.'),
        sl('lgbounce', 'Bounce', 0, 3, 0.01, 0.4, offOr(times), 'Lit particles pass a little of their light and colour to their neighbours: an orange core tints the smoke round it.'),
        sub('Backlit glow'), sl('scatter', 'Backlit glow', 0, 3, 0.01, 0, offOr(times), 'Dust and smoke scatter light forward: lit from behind they blaze, lit from the front they stay chalky. Works for every light.'),
        sl('scatg', 'Forwardness', 0, 0.9, 0.01, 0.6, f2, 'Low: the glow spreads to every angle. High: only a tight halo when the light is right behind.'),
        sub('Sky'), sl('skyamt', 'Sky light', 0, 2, 0.01, 0, offOr(times), 'Light from all round: the sky colour from above, the ground colour from below, instead of the flat ambient.'),
        { type: 'color', colors: [{ k: 'skyCol', label: 'Sky', value: '#8fb4ff' }, { k: 'groundCol', label: 'Ground', value: '#5a3f2e' }] }] },
      { name: 'Core light', rows: [
        sl('coreI', 'Core light', 0, 6, 0.01, 0, offOr(times), 'A light at the heart of the shape. It lights the inner side of the skin and glows out through it, and lights the outer layer from within.'),
        ch('corefollow', 'Sits', 'off', [['off', 'At its place'], ['pointer', 'Under the pointer']], 'Under the pointer: the light rides with the cursor and glides home when it leaves. With the Shield hover tool it is the light at the heart of the shield, as in The Light.'),
        { type: 'color', colors: [{ k: 'coreCol', label: 'Core', value: '#ffb36b' }] }, sl('coreK', 'Temperature', 999, 12000, 50, 999, (v) => (v < 1000 ? 'off' : Math.round(v) + ' K'), 'A real source’s colour: 1900 K a candle, 3200 K tungsten, 5600 K daylight. Off uses the colour.'),
        sl('corereach', 'Light reach', 0.2, 4, 0.01, 1.4, f2, 'How far its light carries.'),
        sl('corehot', 'Hot centre', 0, 4, 0.01, 1, offOr(times), 'Extra light right round the core, for anything inside the shape.'),
        sl('coreglow', 'Visible core', 0, 3, 0.01, 0.6, offOr(times), 'The light itself, seen glowing through the particles.'), sl('coresize', 'Core size', 0.2, 4, 0.01, 1, times),
        sub('Throb'), sl('corepulse', 'Throb', 0, 1, 0.01, 0, offOr(pct), 'Throbs on the beat, like a heart.'), ch('coreevery', 'Pulse every', 1, [[0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]),
        sl('corekick', 'Kick flash', 0, 2, 0.01, 0, offOr(times), 'Flares on every kick.'), sl('coreflick', 'Flicker', 0, 1, 0.01, 0, offOr(pct)),
        sub('Position'), sl('corex', 'Sideways', -1.5, 1.5, 0.01, 0, f2), sl('corey', 'Up / down', -1.5, 1.5, 0.01, 0, f2), sl('corez', 'Front / back', -1.5, 1.5, 0.01, 0, f2)] },
      { name: 'Floating lights', rows: [
        sl('flcount', 'Lights', 0, 8, 1, 0, int, 'Small point lights that drift in, on or above the shape.', { lfo: false }),
        ch('flplace', 'Where', 'surface', [['inside', 'Inside'], ['surface', 'Surface'], ['outside', 'Outside'], ['outer', 'Outer layer'], ['mixed', 'Mixed']], 'Outer layer: the lights drift out among the outer layer (Population), at its distance. Mixed includes it when there is one.'), ch('flmove', 'Motion', 'wander', [['wander', 'Wander'], ['orbit', 'Orbit'], ['cluster', 'Cluster'], ['dart', 'Dart']]),
        sl('flspeed', 'Speed', 0, 3, 0.01, 0.6, f2),
        sl('flglide', 'Glide', 0, 1, 0.01, 0, offOr(pct), 'Weight and momentum: each light eases after where it is heading, overshooting a little and settling, instead of following exactly.'),
        ch('flease', 'Ease', 'smooth', [['snap', 'Snap'], ['smooth', 'Smooth'], ['out', 'Ease out'], ['over', 'Overshoot'], ['bounce', 'Bounce']], 'How a darting light travels to its new spot.'), sl('fletime', 'Move time', 0.05, 2, 0.01, 0.25, secs, 'How long each dart takes.'),
        sl('flptilt', 'Path tilt', 0, 90, 1, 45, deg, 'Orbit: how steeply each light’s orbit is tipped from level (each leans its own way).'), sl('flpell', 'Path squash', 0, 0.95, 0.01, 0, offOr(pct), 'Orbit: flattens each round orbit toward an ellipse.'),
        sl('flrough', 'Roughness', 0, 1, 0.01, 0, offOr(pct), 'Wander: from a smooth drift to a jittery, darting path.'),
        sl('flint', 'Intensity', 0, 5, 0.01, 1.5, times), sl('flreach', 'Light reach', 0.1, 4, 0.01, 0.5, f2),
        sl('fldepth', 'Depth inside', 0.05, 1, 0.01, 0.25, f2, 'How far under the surface a light placed inside sits. Shallow lights a patch of the skin from beneath; deep, near the centre, lights the whole shape evenly.'),
        sl('flsize', 'Disc size', 0, 2, 0.01, 1, times), sl('flvar', 'Variety', 0, 1, 0.01, 0.5, pct), ch('flcolmode', 'Palette', 'palette', [['single', 'Single'], ['palette', 'Two'], ['gradient', 'First to last'], ['random', 'Random']], 'First to last: the lights run from Light A to Light B in order.'),
        { type: 'color', colors: [{ k: 'fl1', label: 'Light A', value: '#ffb06b' }, { k: 'fl2', label: 'Light B', value: '#6fb6ff' }] },   // [2026-12-18] right under Palette (they sat at the end of the Force section and hid with it)
        ch('flshow', 'Show the lights', 'on', [['on', 'Yes'], ['off', 'No']], 'Draw each light as a disc and a halo, or only show what it lights.'),
        sl('flglow', 'Halo', 0, 4, 0.01, 1, offOr(times), 'How much halo each light gives off.'), sl('flglowsize', 'Halo size', 0.2, 4, 0.01, 1, times),
        sl('flflicker', 'Flicker', 0, 1, 0.01, 0, offOr(pct)),
        ch('flstrobe', 'Strobe', 'off', [['off', 'Off'], ['tempo', 'On the beat'], ['free', 'Random']], 'Each light flashes and dies away: on the beat (staggered if you like), or at random moments. Separate from the main light’s strobe (Key light → Strobe), which can also flash these.'),
        ch('flsevery', 'Flash every', 1, [[0.25, '¼ beat'], [0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]), sl('flsrate', 'Random rate', 0.2, 12, 0.1, 2, (v) => v.toFixed(1) + ' /s'), sl('flsrand', 'Randomness', 0, 1, 0.01, 0, offOr(pct), 'Makes each light’s flashes irregular: on the beat some come late or are skipped; any flash may be dimmer, longer or shorter.'),
        sl('flslen', 'Flash length', 0.03, 0.95, 0.01, 0.3, pct, 'How long each flash lasts before it has died away.'), sl('fldrift', 'Drift', 0, 1, 0.01, 0.3, pct),
        ch('fldart', 'Takes off', 'random', [['random', 'At random'], ['beat', 'On the beat']], 'Dart: each light leaves after its own random rest, or they leave in time with the tempo.'),
        ch('fldevery', 'Every', 1, [[0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]), ch('fldturn', 'Who goes', 'all', [['all', 'All together'], ['turn', 'One at a time']]),
        { type: 'buttons', buttons: [{ label: 'Shuffle lights', onClick: act('shuffleLights') }] },
        sl('flshield', 'Shield', 0, 1.5, 0.01, 0, offOr(pct), 'Each light carries a ball nothing gets through, as big as this share of Force size: particles part round it as it moves, as round the Shield hover tool. Works with or without a force. Its feel is set in Pointer → Shield.'),
        sub('Force'), ch('flforce', 'Force', 'off', [['off', 'Off'], ['push', 'Push'], ['pull', 'Pull'], ['swirl', 'Swirl'], ['scatter', 'Scatter'], ['orbit', 'Orbit'], ['pulse', 'Pulses'], ['void', 'Void'], ['part', 'Part'], ['lens', 'Lens'], ['gravity', 'Gravity'], ['wake', 'Wake'], ['drag', 'Drag'], ['rush', 'Rush'], ['ring', 'Ring'], ['disc', 'Disc'], ['clump', 'Clump'], ['shear', 'Shear'], ['bulge', 'Bulge'], ['pinch', 'Pinch'], ['twist', 'Twist'], ['bait', 'Bait'], ['predator', 'Predator'], ['paint', 'Paint']], 'Each light also pushes, pulls or swirls the particles round it, like a force null. Its strobe, flicker and darting beat the force too.'),
        sl('flfstr', 'Force strength', 0, 3, 0.01, 1, times), sl('flfgrip', 'Grip', 0, 1, 0.01, 0, offOr(pct), 'How firmly it takes hold. At 0 it pushes, building up speed over a moment against what the particles were doing. Raised, it sets their motion outright: they swirl, gather or flee at full speed at once, and go back to their own ways as soon as it passes.'), sl('flfsize', 'Force size', 0.05, 2, 0.01, 0.4, f2), ch('flffall', 'Falloff', 'smooth', [['smooth', 'Smooth'], ['linear', 'Linear'], ['hard', 'Hard edge'], ['long', 'Long reach']]),
        sl('flfspin', 'Spin speed', -3, 3, 0.01, 1, (v) => (Math.abs(v) < 0.005 ? 'none' : v.toFixed(2) + '×'), 'How fast it turns what it holds, apart from how hard it pulls. Below 0 it turns the other way.'),
        sl('flfdraw', 'Draw in', -1, 1, 0.01, 0, offOr(f2), 'While it spins, it also draws inward (above 0) or flings outward (below 0).'),
        ch('flfaxis', 'Axis', 'fixed', [['fixed', 'Set'], ['tumble', 'Tumbling'], ['follow', 'Follows its light']], 'The axis Swirl, Orbit, Ring, Disc, Twist and Gravity turn round, and the plane Shear cuts along. Follows its light: it points the way each light is travelling.'),
        sl('flftilt', 'Tilt', 0, 180, 1, 0, deg), sl('flfaim', 'Heading', 0, 360, 1, 0, deg), sl('flftumble', 'Tumble speed', 0, 3, 0.01, 0.6, times),
        sl('flfbreak', 'Breakup', 0, 1, 0.01, 0, offOr(pct)), sl('flfember', 'Embers', 0, 2, 0.01, 0, offOr(times), 'Particles round each light burn as it passes.'), sl('flfboost', 'Glow', 0, 3, 0.01, 0, offOr(times), 'Particles round each light brighten and glow as it passes.'), sl('flfspark', 'Sparkle', 0, 3, 0.01, 0, offOr(times), 'Particles round each light glitter as it passes.'),
        sub('Lines between lights'), ch('flline', 'Lines', 'off', [['off', 'Off'], ['chain', 'Chain'], ['ring', 'Ring'], ['near', 'Nearest'], ['web', 'Web']], 'Joins the lights with lines that shine on the particles like tubes and can draw particles onto them.'),
        sl('fllineglow', 'Line light', 0, 4, 0.01, 1.2, offOr(times)), sl('fllinepull', 'Line pull', -1, 1, 0.01, 0, offOr(f2)), sl('fllinereach', 'Pull reach', 0.05, 1, 0.01, 0.3, f2), sl('fllinew', 'Drawn width', 0, 4, 0.05, 1, offOr(f2)),
        sl('fllnear', 'Nearest range', 0.2, 2.5, 0.01, 1, f2, 'Nearest: how close two lights must be to be joined. The line fades as they drift apart.')] },
      { name: 'Light shafts', rows: [
        sub('Light shafts'), sl('shafts', 'From point lights', 0, 3, 0.01, 0, offOr(times), 'Beams streaming away from every point light (floating lights, lights forces carry, the core light) through whatever is bright near it.'), sl('shaftkey', 'From the key light', 0, 3, 0.01, 0, offOr(times), 'Beams along the direction of the main light, when it shines from behind or beside the subject.'),
        sl('shaftlen', 'Length', 0.1, 1, 0.01, 0.6, pct), sl('shaftcut', 'Only from brighter than', 0, 2, 0.01, 0.15, f2)] },
    ] },
    { id: 'look', name: 'Look', groups: [
      { name: 'Particles', rows: [
        sl('psize', 'Size', 0.2, 4, 0.05, 2.2, f2), sl('pvary', 'Size variation', 0, 1, 0.01, 0.5, pct), sl('pedge', 'Softness', 0, 1, 0.01, 0.45, pct), sl('pnear', 'Close-up size', 1, 12, 0.1, 3.6, times),
        sl('popac', 'Opacity', 0, 1, 0.01, 0.7, pct, 'At 0 the particles are hidden, leaving only the network. Low reads as smoke, where only dense areas show; high is a solid, grainy surface.'),
        ch('pshape', 'Shape', 0, [[0, 'Disc'], [1, 'Ring'], [2, 'Cross'], [3, 'Diamond'], [4, 'Square'], [5, 'Star']], 'Every particle drawn as this shape (a particle smeared by motion stays round).'),
        ch('blend', 'Drawn as', 'over', [['over', 'Solid'], ['add', 'Glow']], 'Solid: points cover what is behind them, for any background. Glow: light that adds up, for dark backgrounds; its brightness stays the same at any count.'),
        sl('lnedge', 'Squeeze glow', 0, 6, 0.01, 1, offOr(f2), 'Particles brighten where a void squeezes them: lines crowding round a void, or flowing, smoke and swarm particles pressed against the rim of a Void force.')] },
      { name: 'Marks', rows: [
        { type: 'note', text: 'How many particles are marked is set in Network → Join; these settings appear once some are.' },
        { type: 'note', text: 'A share of particles marked for Links, labels and tracking. By default a mark looks exactly like any other particle (its shape follows Particles → Shape); the settings below let it stand out if you want.' },
        sl('npsize', 'Mark size', 1, 12, 0.05, 1, times, 'At 1 a mark is the size of any particle.'), sl('npop', 'Stand out', 0, 1, 0.01, 0, offOr(pct), 'At 0 marks show exactly as the particles do. Raise it to keep them visible even when the particles’ Opacity is low or 0, which leaves only the marks and their links.'),
        ch('nmshape', 'Mark shape', -1, [[-1, 'Same as particles'], [0, 'Disc'], [1, 'Ring'], [2, 'Cross'], [3, 'Diamond'], [4, 'Square'], [5, 'Star']]), sl('npcolmix', 'Tint', 0, 1, 0.01, 0, offOr(pct), 'Turns marks toward this colour while keeping their light, sparkle and heat.'), { type: 'color', colors: [{ k: 'nPointCol', label: 'Tint', value: '#ffffff' }] },
        ch('nrings', 'Rings around hubs', 'off', [['off', 'Off'], ['on', 'On']], 'A ring round each strong hub: a mark with a large share of the most partners any mark has (Network → Join → Partners).'),
        sl('npulsec', 'Core size pulse', 0, 1, 0.01, 0, offOr(pct), 'Core nodes breathe in size, each on its own phase.'), sl('npulsecs', 'Core pulse speed', 0, 6, 0.05, 1, f2),
        sl('npulseo', 'Outer size pulse', 0, 1, 0.01, 0, offOr(pct)), sl('npulseos', 'Outer pulse speed', 0, 6, 0.05, 1, f2)] },
      { name: 'Labels', rows: [
        { type: 'note', text: 'Labels and tracking follow the first nodes only, and trail the picture by a frame or two.' },
        ch('nlabel', 'Label', 'off', [['off', 'Off'], ['coords', 'Coordinates'], ['index', 'Index'], ['links', 'Partners'], ['hops', 'Hops']], 'Small text by each node. Coordinates update live.'),
        sl('nlabeln', 'Labelled nodes', 4, 512, 1, 120, int, null, { lfo: false }), sl('nlabelsize', 'Text size', 6, 20, 0.5, 10, (v) => v.toFixed(1) + ' px'), sl('nlabeloff', 'Gap', 2, 30, 0.5, 8, (v) => v.toFixed(1) + ' px'), sl('nlabelop', 'Opacity', 0, 1, 0.01, 0.8, pct),
        ch('nlabelanim', 'Come and go', 'still', [['still', 'Always on'], ['fade', 'Fade'], ['cut', 'Cut']], 'Each label appears and disappears on its own clock, fading or cutting.'),
        sl('nlabelon', 'Time shown', 0.05, 0.95, 0.01, 0.5, pct, 'The share of its cycle each label is visible.'), sl('nlabelcyc', 'Cycle', 0.2, 12, 0.1, 3, (v) => v.toFixed(1) + ' s', 'Roughly how long one on-and-off takes; each label runs a little faster or slower than the next.'),
        { type: 'color', colors: [{ k: 'nLabelCol', label: 'Labels', value: '#ffffff' }] }] },
      { name: 'Tracking overlay', rows: [
        ch('ntrack', 'Tracking', 'off', [['off', 'Off'], ['on', 'On']], 'A computer-vision style display over the picture: markers locked onto nodes, readouts, a bounding box, frame marks.'),
        sl('ntrackn', 'Tracked', 1, 16, 1, 5, int, null, { lfo: false }), ch('ntrackpick', 'Picks', 'hubs', [['hubs', 'Biggest hubs'], ['random', 'Random']]),
        sl('ntrackswap', 'Retarget every', 0, 10, 0.1, 3, offOr(secs)), ch('ntrackstyle', 'Marker', 'brackets', [['brackets', 'Brackets'], ['box', 'Box'], ['circle', 'Reticle'], ['cross', 'Crosshair'], ['diamond', 'Diamond']]),
        sl('ntracksize', 'Marker size', 10, 80, 1, 26, (v) => Math.round(v) + ' px'), sl('ntracklag', 'Lag', 0, 1, 0.01, 0.6, pct, 'How far markers trail their node, like a real tracker catching up.'),
        ch('ntracklabel', 'Readout', 'coords', [['none', 'None'], ['id', 'ID'], ['coords', 'ID + place'], ['dist', 'ID + distance'], ['vel', 'ID + speed']]), ch('ntrackleader', 'Leaders', 'on', [['off', 'Off'], ['on', 'On']]),
        sl('ntracktrail', 'Trails', 0, 3, 0.01, 0, offOr(secs)), ch('ntrackbounds', 'Bounds', 'on', [['off', 'Off'], ['on', 'On']]), ch('ntrackframe', 'Frame marks', 'on', [['off', 'Off'], ['on', 'On']]),
        ch('ntrackgrid', 'Grid', 'off', [['off', 'Off'], ['on', 'On']]), ch('ntrackscan', 'Scan line', 'off', [['off', 'Off'], ['on', 'On']]),
        { type: 'color', colors: [{ k: 'nTrackCol', label: 'Overlay', value: '#7fffb0' }] }, sl('ntrackop', 'Opacity', 0, 1, 0.01, 0.9, pct)] },
      { name: 'Colour', rows: [
        { type: 'color', colors: [{ k: 'partCol', label: 'Particles', value: '#d8d2cc' }] },
        ch('pcolmode', 'Colour by', 0, [[0, 'One colour'], [1, 'Random'], [2, 'Depth'], [3, 'Height'], [4, 'Distance from centre'], [5, 'Speed'], [6, 'Relief']], 'One colour: every particle takes the Particles colour. The others give each particle a place on the gradient below, the same gradient the lines use. Relief runs valleys to peaks; Speed runs slow to fast.'),
        sub('Gradient'), { type: 'note', text: 'Shared by the lines and by Colour by.' },
        { type: 'color', colors: [{ k: 'lnDeep', label: 'Deep', value: '#1a2fc4' }, { k: 'lnMid', label: 'Mid', value: '#3f5fe6' }, { k: 'lnBright', label: 'Bright', value: '#9fc0ff' }, { k: 'lnSpark', label: 'Highlights', value: '#ffffff' }] },
        sl('lncycle', 'Colour cycle', 0, 0.5, 0.005, 0, offOr((v) => v.toFixed(3)), 'Slides the gradient along continuously, so the colours slowly cycle.'),
        { type: 'buttons', buttons: [['Cobalt', '#1233d6', '#2a5cf0', '#4f8fff', '#bfe0ff'], ['Ember', '#6e1206', '#e2511a', '#ffc46b', '#fff1d6'], ['Aurora', '#0b4f6e', '#16b79a', '#b6f28a', '#eaffd9'], ['Dusk', '#2a1a8a', '#a23bd6', '#ff8fb0', '#ffe3ec'], ['Bone', '#39414f', '#8e98ab', '#eef1f6', '#ffffff']]
          .map(([label, a, b, c, d]) => ({ label, onClick: (p) => { p.set('lnDeep', a); p.set('lnMid', b); p.set('lnBright', c); p.set('lnPulseCol', d); } })) }, sl('lncon', 'Colour contrast', 0, 4, 0.01, 1, f2), sl('lnoff', 'Colour offset', -1, 1, 0.01, 0, f2), sl('lnjit', 'Colour variety', 0, 1, 0.01, 0.15, pct),
        sl('hspread', 'Relief range', 0.05, 1.5, 0.01, 0.5, f2, 'Colour by Relief: how tall a rise spans the whole gradient, valleys to peaks.'), sl('fastat', 'Fast means', 0.05, 3, 0.01, 0.6, f2, 'Colour by Speed: the speed that reaches the bright end of the gradient.'),
        sl('glass', 'Glass', 0, 1, 0.01, 0, offOr(pct), 'Lights the particles like a hollow glass ball: dim in the middle, bright at the silhouette.')] },
      { name: 'Motion smear', rows: [
        sl('streak', 'Streaks', 0, 3, 0.01, 0, offOr(times), 'Draws each particle as a short streak along its motion on screen, so moving particles join into fine threads.'),
        sl('streakmax', 'Longest streak', 8, 160, 1, 26, (v) => Math.round(v) + ' px', 'No streak grows longer than this. Low: fast particles all get the same short dash. High: the faster a particle, the longer its streak, as with a camera\u2019s shutter.'),
        sub('Motion split'), sl('rgbsplit', 'Motion split', 0, 3, 0.01, 0.8, offOr(times), 'Each particle\u2019s colours smear apart along its motion: fast particles fringe red to blue.')] },
      { name: 'Sparkle', rows: [
        sl('sparkle', 'Sparkle', 0, 2, 0.01, 0, offOr(times), 'Particles in shade flash now and then with their own light, like glitter or frost.'), sl('sdens', 'Density', 0, 1, 0.01, 0.3, pct),
        sl('srate', 'Rate', 0.1, 4, 0.01, 1, (v) => v.toFixed(2) + ' /s'), sl('slen', 'Flash length', 0, 1, 0.01, 0.3, pct), sl('sshade', 'Shade only', 0, 1, 0.01, 1, pct),
        sl('sglow', 'Sparkle glow', 0.3, 8, 0.05, 3, times), sl('ssize', 'Sparkle size', 0, 2, 0.01, 0, offOr(times), 'A sparkling point also grows and turns solid for the length of its flash.'),
        sl('scols', 'On columns', 0, 2, 0.01, 1, times), sl('slines', 'On currents', 0, 2, 0.01, 1, offOr(times), 'How much the particles riding the currents sparkle.'), ch('slinks', 'Lines show it', 'yes', [['yes', 'Yes'], ['no', 'No']], 'No: neither the network’s links nor the particles riding the currents sparkle, so every line stays steady while the rest of the particles glitter.'), ch('swhere', 'Where', 'all', [['all', 'Everywhere'], ['shape', 'The shape'], ['outer', 'Outer layer'], ['inner', 'Inner shape']], 'Only the shape itself, only its outer layer, or only the inner shape (its coat, or the particles inside the shape when it has none).'), { type: 'color', colors: [{ k: 'sparkCol', label: 'Sparkle', value: '#fff2dc' }] }] },
      { name: 'Glints', rows: [
        sl('glint', 'Glints', 0, 8, 0.01, 0, offOr(f2), 'Every particle is a tiny flake turning on its own axis: it flashes as its face catches the key light. Costs no memory.'),
        sl('glintsharp', 'Sharpness', 10, 800, 1, 240, (v) => Math.round(v), 'High: brief pin-point flashes. Low: a broad shimmer.'),
        sl('glintspin', 'Spin', 0, 4, 0.01, 0.8, f2, 'How fast the flakes turn.'),
        sl('glintdark', 'Dark against the light', 0, 1, 0.01, 0.6, pct, 'A flake seen from the side the light is not on goes dark, so you look into the cloud instead of at a white glow.')] },
      { name: 'Iridescence', rows: [
        sl('iri', 'Iridescence', 0, 1.5, 0.01, 0, offOr(pct), 'Soap-bubble colours that shift with the angle you see each particle from.'), sl('irithick', 'Film', 0, 1, 0.01, 0.4, pct),
        sl('iribands', 'Bands', 0.2, 6, 0.01, 1.6, f2), sl('irispeed', 'Drift', 0, 2, 0.01, 0.3, offOr(times)), sl('irilight', 'Follows light', 0, 1, 0.01, 0, pct)] },
      { name: 'Speed glow', rows: [   // [speed glow 2026-12-19] fast particles shine, and light what is near them
        sl('spdglow', 'Glow when fast', 0, 4, 0.01, 0, offOr(times), 'Particles moving faster than Fast means (Colour) shine by themselves in the colour below, more the faster they go. Like the second kind\u2019s glow, it is a light: it falls on the particles near them.'),
        sl('spdcast', 'Light it casts', 0, 3, 0.01, 1, offOr(times), 'How much that glow lights the particles near a fast one: brightest right beside it, fading with distance.'),
        sl('spdiri', 'Iridescent when fast', 0, 1, 0.01, 0, offOr(pct), 'Iridescence shows on fast particles only: at 100% slow ones have none, at 50% they keep half.'),
        { type: 'color', colors: [{ k: 'spdCol', label: 'Fast glow', value: '#ffd9a8' }] }] },
      { name: 'Depth', rows: [
        { type: 'note', text: 'The air between you and the shape. Fog fades whatever is far into the ground colour: particles, currents and links alike (links can keep their own amount, Network → Appearance). Haze and dust catch the point lights; shafts stream from them.' },
        sl('fog', 'Fog', 0, 1, 0.01, 0, offOr(pct), 'Far particles, currents and links fade into the ground colour.'), sl('fogstart', 'Fog from', 0.5, 14, 0.01, 3.5, f2), sl('fogend', 'Fog to', 1, 20, 0.01, 8.5, f2),
        sub('Depth of field'), sl('dof', 'Depth of field', 0, 2, 0.01, 0, offOr(times), 'Points nearer or further than the focus distance blur into soft discs.'), ch('fauto', 'Focus', 'off', [['off', 'At a set distance'], ['on', 'On the subject']], 'On the subject keeps the focus on the point the camera looks at, however you zoom or change the lens.'),
        sl('focus', 'Focus distance', 0.5, 12, 0.01, 3.4, f2), sl('fband', 'Sharp band', 0, 3, 0.01, 0.4, f2),
        sub('Aperture'), ch('bokeh', 'Out of focus', 'off', [['off', 'Soft discs'], ['on', 'Lens aperture']], 'Lens aperture: blurred highlights take the shape of the lens blades, with a faintly brighter rim.'),
        sl('bokblades', 'Blades', 0, 9, 1, 6, (v) => (v < 3 ? 'round' : Math.round(v) + '')), sl('bokrim', 'Rim', 0, 1.5, 0.01, 0.5, pct), sl('bokrot', 'Rotation', 0, 60, 1, 0, deg),
        sub('Lit air'), sl('airhaze', 'Haze', 0, 3, 0.01, 0, offOr(times), 'A thin haze in the air, lit by the floating lights and the core light: halos and beams round them, brightest when they shine toward you.'),
        sl('airglow', 'Glow in haze', 0, 3, 0.01, 1, offOr(times), 'Glowing solids light the haze round them, in their own colour (needs Haze, and solids with Glow and Light cast).'),
        sl('airdust', 'Dust in the light', 0, 3, 0.01, 0, offOr(times), 'The cloud itself scatters light into the air, so dense parts glow where light passes through them.'),
        sl('airg', 'Forwardness', 0, 0.9, 0.01, 0.5, f2), sl('airkey', 'Key light in the air', 0, 2, 0.01, 0, offOr(times)),
        sub('Distortion'), sl('flens', 'Lens distortion', -2, 2, 0.01, 0, offOr(f2), 'Bends the frame like a lens. Gentle near 0; pushed far, the picture folds over on itself, and below 0 the fold creeps in from the edges toward the middle.'),
        sub('Eye'), sl('adapt', 'Eye adaptation', 0, 1, 0.01, 0, offOr(pct), 'Exposure follows the scene like an eye or camera: a bright flash dims everything for a moment, darkness slowly opens up.'), sl('adaptsp', 'Adapt speed', 0.1, 5, 0.01, 1, times)] },
    ] },
    { id: 'lens', name: 'Lens', groups: [
      { name: 'Glow', rows: [
        sl('bloom', 'Bloom', 0, 3, 0.01, 0.5, offOr(times)), ch('glowstyle', 'Bloom from', 'threshold', [['threshold', 'Bright parts'], ['natural', 'Everything']], 'Everything: every light glows a little in proportion to its brightness, as through real glass. Bright parts: only what passes the threshold glows.'), sl('bthresh', 'Threshold', 0, 3, 0.01, 1.5, f2, 'How bright something must be to glow.'), sl('bradius', 'Spread', 0, 1, 0.01, 0.6, pct)] },
      { name: 'Lens', rows: [
        sl('expo', 'Exposure', 0.2, 3, 0.01, 1, times),
        sub('Aberration'), sl('aberr', 'Lens aberration', 0, 2, 0.01, 0.3, offOr(times), 'Colour fringing as a real lens makes it: none at the centre, growing toward the corners.'),
        sl('cafringe', 'Highlight fringe', 0, 1, 0.01, 0.3, offOr(pct)),
        sub('Refraction'), sl('frefr', 'Refraction', -1, 1, 0.01, 0, offOr(f2), 'A glass lens in the middle of the frame: it magnifies what lies under it (shrinks, below 0) and splits the colours part-way out, like the strongest aberration at the edges. Kicks can swell it too (Events → Kick & shockwave → Refraction punch).'),
        sl('frefrrad', 'Lens size', 0.08, 1.5, 0.01, 0.45, f2), sl('frefrdisp', 'Colour split', 0, 4, 0.01, 1.2, times, 'How far the colours spread apart inside the lens.')] },
      { name: 'Film', rows: [sl('film', 'Film grain', 0, 1, 0.005, 0, offOr((v) => v.toFixed(3))), sl('vignette', 'Vignette', 0, 1, 0.01, 0, offOr(pct)),
        ch('tonecurve', 'Curve', 'shoulder', [['shoulder', 'Shoulder'], ['filmic', 'Filmic']], 'Digital only. Filmic: bright light rolls off smoothly and the hottest colours bleach toward white, as on film, instead of flattening at the top.'), ch('tone', 'Developed as', 'digital', [['digital', 'Digital'], ['film', 'Film']], 'How the light becomes the picture. Film: Slipstream’s soft exposure curve in linear light, with a glow from the whole frame. Digital: this engine’s own shoulder, with a thresholded glow. Halation, streaks, the colour split, lens, weave and leak below work with both.'),
        sub('Halation'), sl('fhal', 'Halation', 0, 2, 0.01, 0, offOr(f2), 'The brightest light bleeds into the film base in its own colour.'), sl('fhalthr', 'Halation threshold', 0, 2, 0.01, 0.45, f2), { type: 'color', colors: [{ k: 'fhalCol', label: 'Halation', value: '#ff3d1a' }] },
        sub('Anamorphic streaks'), sl('fstreak', 'Streaks', 0, 3, 0.01, 0, offOr(f2)), sl('fstreakthr', 'Streak threshold', 0, 3, 0.01, 0.6, f2), sl('fstreaklen', 'Streak length', 0.2, 3, 0.01, 1, times), sl('fstreakang', 'Streak angle', -90, 90, 1, 0, deg),
        { type: 'color', colors: [{ k: 'fstreakCol', label: 'Streaks', value: '#4f86ff' }] },
        sub('Colour split'), sl('fsplitmo', 'Split from motion', 0, 3, 0.01, 0, offOr(f2), 'The camera’s movement, the fronts of bursts and ripples, and the pointer’s void pull the colours apart as they pass.'),
        sub('Lens & gate'), sl('fweave', 'Gate weave', 0, 4, 0.01, 0, offOr(f2), 'The whole frame floats a pixel or two, as film does in its gate.'),
        sub('Light leak'), sl('fleak', 'Leak on bursts', 0, 3, 0.01, 0, offOr(f2), 'Warm light floods in from the side a burst fired on, and fades with it.'), sl('fleakbase', 'Constant leak', 0, 1.5, 0.01, 0, offOr(f2)), sl('fleakang', 'Leak angle', -180, 180, 1, 25, deg),
        { type: 'color', colors: [{ k: 'fleakCol', label: 'Leak', value: '#ff5a1f' }] }] },
    ] },
    { id: 'view', name: 'View', groups: [
      { name: 'Camera', rows: [
        { type: 'color', colors: [{ k: 'bgCol', label: 'Background', value: '#000000' }] },
        { type: 'buttons', buttons: [['Front', 0, 0], ['Back', 180, 0], ['Left', -90, 0], ['Right', 90, 0]].map(([label, o, el]) => ({ label, onClick: (p) => { p.set('corbit', o); p.set('celev', el); } })) },
        { type: 'buttons', buttons: [['Top', 0, 89], ['Bottom', 0, -89], ['Perspective', 35, 25]].map(([label, o, el]) => ({ label, onClick: (p) => { p.set('corbit', o); p.set('celev', el); } })) },
        { type: 'buttons', buttons: [{ label: 'Reset camera', onClick: (p) => { ['corbit', 'cpanx', 'cpany', 'cpanz', 'croll', 'ctx', 'cty', 'ctz'].forEach((k) => p.set(k, 0)); p.set('celev', 10); p.set('zoom', 1); p.set('cfov', 35); } },
          { label: 'Frame all', onClick: (p) => frameAll(p) }] },
        sl('corbit', 'Orbit', -180, 180, 0.1, 0, deg), sl('celev', 'Height', -89, 89, 0.1, 10, deg, 'Low looks across the subject like the horizon; high looks down on it like a map.'),
        sl('zoom', 'Zoom', 0.3, 6, 0.01, 1, times, 'Same as scrolling or pinching.'), sl('spin', 'Auto-rotate', -4, 4, 0.01, reduceMotion ? 0.3 : 1, offOr(times), 'The subject turns on its own axis.'),
        sub('Target'), { type: 'note', text: 'The point the camera looks at and orbits round. Middle-drag with Shift (or right-drag) to pan it.' },
        sl('ctx', 'Target X', -10, 10, 0.01, 0, f2), sl('cty', 'Target Y', -10, 10, 0.01, 0, f2), sl('ctz', 'Target Z', -10, 10, 0.01, 0, f2),
        sub('Position'), { type: 'note', text: 'Where the camera stands. Typing here moves Orbit, Height and Zoom to match.' },
        Object.assign(sl('cposx', 'Camera X', -40, 40, 0.01, 0, f2), { onChange: (v, k) => camFromPos(k, v) }), Object.assign(sl('cposy', 'Camera Y', -40, 40, 0.01, 0, f2), { onChange: (v, k) => camFromPos(k, v) }),
        Object.assign(sl('cposz', 'Camera Z', -40, 40, 0.01, 0, f2), { onChange: (v, k) => camFromPos(k, v) }), sub('Lens'),
        sl('croll', 'Roll', -180, 180, 1, 0, deg), sl('cfov', 'Lens', 12, 100, 0.1, 35, deg, 'Narrow is flat and telephoto; wide exaggerates depth.'),
        sub('Movement'), ch('caxis', 'Swings round', 'up', [['up', 'The upright axis'], ['sheet', 'The sheet']], 'The sheet: the camera swings from side to side over a flat sheet of lines, the way Slipstream’s does.'),
        sl('csway', 'Sway', 0, 2, 0.01, 0, offOr(f2), 'A slow drift of the camera from side to side and up and down.'), sl('cpar', 'Lean to pointer', 0, 2, 0.01, 0, offOr(f2), 'The camera leans a little toward the pointer.'),
        sl('cmove', 'Scripted move', 0, 120, 0.5, 0, offOr((v) => v.toFixed(1) + ' s'), 'The camera travels from the pose above to the end pose below in this time.'), ch('cmping', 'Then', 'on', [['on', 'Back again'], ['off', 'Stays']]),
        sl('cmorbit', 'End orbit', -180, 180, 0.1, 0, deg), sl('cmelev', 'End height', -89, 89, 0.1, 10, deg), sl('cmzoom', 'End zoom', 0.3, 6, 0.01, 1, times),
        sl('rscale', 'Render scale', 0.4, 1, 0.05, 1, pct, 'Renders at a fraction of the screen’s resolution; the quickest way to raise the frame rate.', { lfo: false })] },
      { name: 'Performance', rows: [
        ch('autores', 'Auto resolution', 'off', [['off', 'Off'], ['on', 'On']], 'Lowers the resolution by itself when the frame rate drops, and raises it again when there is headroom.'),
        { type: 'note', text: 'Frame timing: measuring…' }] },
    ] },
  ];
  // the per-emitter settings: everything in these groups
  const EMIT_GROUPS = ['look/Particles', 'look/Colour', 'look/Motion smear', 'look/Glints', 'look/Iridescence', 'look/Speed glow', 'look/Sparkle', 'light/Embers', 'form/Solids', 'form/Cloud', 'motion/Weight & air', 'form/Feels', 'form/Shape', 'form/Shape details', 'form/Deform', 'form/Relief', 'form/Population', 'form/Arrangement', 'form/Clusters', 'form/Second kind', 'form/Birth & death',
    'motion/Flow', 'motion/Inside', 'motion/Home spring', 'lines/Lines', 'lines/Line travel', 'lines/Lines look'];
  const COLK = new Set();                          // the columns' settings: each emitter has its own
  const rowKeys = (r) => (r.k ? [r.k] : r.colors ? r.colors.map((c) => c.k) : []);
  OLD_TABS.forEach((t) => t.groups.forEach((g) => { if (EMIT_GROUPS.includes(t.id + '/' + g.name)) g.rows.forEach((r) => rowKeys(r).forEach((k) => EK.add(k))); }));
  OLD_TABS.forEach((t) => t.groups.forEach((g) => { if (t.id + '/' + g.name !== 'form/Growths') return; let sub = ''; g.rows.forEach((r) => { if (r && r.type === 'sub') sub = r.text; else if (sub === 'Columns') rowKeys(r).forEach((k) => { EK.add(k); COLK.add(k); }); }); }));
  OLD_TABS.forEach((t) => t.groups.forEach((g) => { if (['form/Shape', 'form/Shape details', 'form/Deform', 'form/Relief'].includes(t.id + '/' + g.name)) g.rows.forEach((r) => rowKeys(r).forEach((k) => FORMK.add(k))); }));
  const eDefault = (e, k, v) => (k === 'eon' ? 'off' : k === 'lcount' ? Math.min(LC.length - 1, lcAt(262144)) : k === 'epx' ? [0, 0, 2.6, -2.6, 0][e] : k === 'epy' ? [0, 0, 0, 0, 2.6][e] : v);   // the others start off, set apart from Emitter 1
  // each emitter's own look (used when its Look is set to Its own); these keys are e1_… to e4_… for every emitter
  const LOOKK = ['psize', 'pvary', 'pedge', 'popac', 'pshape', 'blend', 'lnedge', 'partCol', 'pcolmode', 'sparkle', 'sdens', 'srate', 'slen', 'sshade', 'sglow', 'ssize', 'sparkCol'];
  const lk = (e, k) => 'e' + e + '_' + k;
  const findRow = (k) => { for (const t of OLD_TABS) for (const g of t.groups) for (const r of g.rows) if (r.k === k) return r; return null; };
  const lookRows = (e) => [
    ch(lk(e, 'elook'), 'Look', 'shared', [['shared', 'As the Look tab'], ['own', 'Its own']], 'As the Look tab: it looks like the rest. Its own: the settings below, for this emitter only.'),
    ...LOOKK.filter((k) => k !== 'partCol' && k !== 'sparkCol').map((k) => { const r = findRow(k); return r ? Object.assign({}, r, { k: lk(e, k) }) : null; }).filter(Boolean),
    { type: 'color', colors: [{ k: lk(e, 'partCol'), label: 'Particles', value: '#d8d2cc' }, { k: lk(e, 'sparkCol'), label: 'Sparkle', value: '#fff2dc' }] }];
  const cloneRow = (r, e) => (r.k ? Object.assign({}, r, { k: ek(e, r.k), value: eDefault(e, r.k, r.value) }) : r.colors ? Object.assign({}, r, { colors: r.colors.map((c) => Object.assign({}, c, { k: ek(e, c.k) })) })
    : r.buttons ? Object.assign({}, r, { buttons: r.buttons.map((b) => Object.assign({}, b, { onClick: (p) => b.onClick(new Proxy(p, { get: (o, n) => (n === 'set' ? (k, v) => o.set(EK.has(k) ? ek(e, k) : k, v) : (typeof o[n] === 'function' ? o[n].bind(o) : o[n])) })) })) }) : Object.assign({}, r));


  /* ------------------------------------------------------------ the panel, in the engine's own order ----------
     Form → Population → Drivers → Events → Network → Look → Light → Camera → Post, with Time alongside and Quick for
     the hands-on buttons. The groups above are cut into pieces (a group, its head before the first sub-heading, or one
     sub-heading's run) and laid out again; every piece must be used exactly once, so nothing can go missing. */
  const WHY = { map: {} }, SHOWALL = { on: false };
  const TABS = (() => {
    const seg = new Map(), used = new Set();
    OLD_TABS.forEach((t) => t.groups.forEach((g) => {
      const base = t.id + '/' + g.name; seg.set(base, g.rows);
      let cur = base + ':', run = [];
      g.rows.forEach((r) => { if (r && r.type === 'sub') { seg.set(cur, run); cur = base + ':' + r.text; run = [r]; } else run.push(r); });
      seg.set(cur, run);
    }));
    const take = (path) => {
      const rows = seg.get(path); if (!rows) { diag('panel: no piece ' + path); return []; }
      rows.forEach((r) => { if (used.has(r)) diag('panel: used twice ' + (r.k || r.text || r.type)); used.add(r); });
      return rows;
    };
    const G = (name, ...paths) => {
      let rows = []; paths.forEach((p) => { const r = take(p); rows = rows.concat(r[0] && r[0].type === 'sub' && (rows.length === 0 || r[0].text === name) ? r.slice(1) : r); });
      return { name, rows };
    };
    // an emitter's tab: Emitter 1 takes the groups themselves, the others take copies under their own names
    /* [controls pass 2026-12-10] An emitter's tab in the order of the questions: what and where (Emitter), how it moves
       (Motion: only the chosen Mode's parts show), its lines (Mode Lines), its shape, how the particles look, the extras, what it
       feels. 'Name=piece' puts the piece under a section line of that name. Keys are unchanged. */
    const EG = [['Emitter'],   // (built by emitterRows below)
      ['Motion', 'Emit=form/Population:Emit', 'Flow=motion/Flow:', 'motion/Flow:Rim current', 'Rolling=motion/Flow:Depth', 'Smoke=motion/Inside:', 'motion/Inside:Smoke', 'Swarm=motion/Inside:Swarm', 'Walls=motion/Inside:Walls', 'Home spring=motion/Home spring', 'Arrangement=form/Arrangement', 'Weight & air=motion/Weight & air', 'On the beat=motion/Flow:On the beat'],
      ['Lines', 'lines/Lines'], ['Lines travel', 'lines/Line travel'], ['Lines look', 'lines/Lines look:', 'lines/Lines look:Waves down the lines', 'lines/Lines look:Threads'],
      ['Deform', 'form/Deform'], ['Relief', 'form/Relief'],
      ['Look', 'look/Particles', 'Colour=look/Colour', 'Streaks=look/Motion smear:', 'look/Motion smear:Motion split', 'Glints=look/Glints', 'Iridescence=look/Iridescence', 'Speed glow=look/Speed glow', 'Sparkle=look/Sparkle', 'lines/Lines look:Depth motes', 'Embers=light/Embers'],
      ['Solids', 'form/Solids'], ['Columns', 'form/Growths:Columns'], ['Second kind', 'form/Second kind', 'Clusters=form/Clusters'], ['Birth & death', 'form/Birth & death'], ['Feels', 'form/Feels']];
    const RIM = ['currim', 'curspeed', 'curw'];           // the rim current's own three rows; the rest under its old heading belong to Flow
    const piecesOf = (name, paths, get) => {
      let rows = [];
      paths.forEach((p0) => { const q = p0.indexOf('='), as = q > 0 ? p0.slice(0, q) : null, r = get(q > 0 ? p0.slice(q + 1) : p0);
        const head = r[0] && r[0].type === 'sub', body = head ? r.slice(1) : r;
        if (as) { if (body.length) rows = rows.concat([sub(as)], body); }
        else rows = rows.concat(head && (rows.length === 0 || r[0].text === name) ? body : r); });
      const ri = rows.findIndex((r) => r.type === 'sub' && r.text === 'Rim current');
      if (ri >= 0) { let end = rows.findIndex((r, i) => i > ri && r.type === 'sub'); if (end < 0) end = rows.length;
        const run = rows.slice(ri + 1, end), rim = run.filter((r) => RIM.includes(r.k)), rest = run.filter((r) => !RIM.includes(r.k));
        rows = rows.slice(0, ri).concat(rest, [rows[ri]], rim, rows.slice(end)); }
      return rows;
    };
    /* [layout 2026-12-15] The Emitter group: Active always on top (pin), then Setup (shape, size, mode, where with the Around / Inside
       settings right under it, count), the shape's own settings, Cloud, Parent, and one Placement section (position, rotation, spin). */
    const SHAPE_IC = { 0: '<circle cx="14" cy="14" r="9"/><path d="M5 14c0 2 4 3.5 9 3.5s9-1.5 9-3.5"/>', 1: '<path d="M3 19l6-10h16l-6 10z"/>', 2: '<path d="M5 9l9-4 9 4v10l-9 4-9-4z"/><path d="M5 9l9 4 9-4M14 13v10"/>',
      3: '<ellipse cx="14" cy="14" rx="10" ry="6"/><ellipse cx="14" cy="13.5" rx="4" ry="1.8"/>', 5: '<ellipse cx="14" cy="14" rx="10" ry="4.5"/><path d="M14 14h.01"/>', 4: '<circle cx="10.5" cy="15.5" r="5.5"/><circle cx="18.5" cy="11" r="4"/>',
      13: '<path d="M7 16h.01M11 11h.01M12 17h.01M16 13h.01M17 19h.01M20 9h.01M21 15h.01M9 8h.01M14 7h.01M5 12h.01M23 12h.01" stroke-width="2"/>' };
    const WHERE_IC = { surface: '<circle cx="14" cy="14" r="8.5" opacity=".3"/><circle cx="14" cy="14" r="8.5" stroke-width="2.2" stroke-dasharray="0.01 4.45"/>',
      inside: '<circle cx="14" cy="14" r="9.5" opacity=".4"/><path d="M11 11h.01M16 10h.01M14 14h.01M10 16h.01M17 16h.01M13 18.500h.01" stroke-width="2.2"/>',
      shell: '<circle cx="14" cy="14" r="4" opacity=".4"/><circle cx="14" cy="14" r="10.5" stroke-width="2.2" stroke-dasharray="0.01 4.7"/>' };
    const emitterRows = (get, e) => {
      const pop = get('form/Population:'), shp = get('form/Shape'), k = (rows, key) => rows.find((r) => r.k === key), body = (path) => get(path).filter((r) => r.type !== 'sub');
      return [k(pop, 'eon'), sub('Setup'), Object.assign(k(shp, 'shape'), { icons: SHAPE_IC }), k(shp, 'size'), k(shp, 'morph'), k(pop, 'lmode'), Object.assign(k(pop, 'ewhere'), { icons: WHERE_IC }),
        ...body('form/Population:Around it'), ...body('form/Population:Inside it'), k(pop, 'lcount'), k(pop, 'depth'),
        ...piecesOf('Emitter', ['Shape details=form/Shape details'], get), ...piecesOf('Emitter', ['Cloud=form/Cloud', 'form/Population:Parent'], get),
        sub('Placement'), { type: 'buttons', __move: true, buttons: [{ label: 'Move on the picture', onClick: () => window.__emMove && window.__emMove(e) }] },
        ...body('form/Population:Position'), ...body('form/Population:Rotation'), ...body('form/Population:Spin')].filter(Boolean);
    };
    const EMBSUB = { Patches: 'Ember patches', Flicker: 'Ember flicker', Light: 'Ember light' };
    const emitterTab = (e) => { const get = e === 1 ? take : (p) => seg.get(p) || [];
      const groups = EG.map(([name, ...paths]) => {
        let rows = name === 'Emitter' ? emitterRows(get, e) : piecesOf(name, paths, get);
        if (name === 'Look') rows = rows.filter((r) => !(r.type === 'sub' && EMBSUB[r.text]));   // the embers' own parts stay under the one word Embers
        if (e > 1) rows = rows.map((r) => (r.__move ? r : cloneRow(r, e)));
        return Object.assign({ name, open: name === 'Emitter', rows }, name === 'Emitter' ? { pin: true } : null);
      });
      { const mo = groups.find((g) => g.name === 'Motion'), lk = groups.find((g) => g.name === 'Look'), key = ek(e, 'sizemix'), i = mo.rows.findIndex((r) => r.k === key);   // Size mix is about sizes: beside Size variation
        if (i >= 0) { const [r] = mo.rows.splice(i, 1), at = lk.rows.findIndex((x) => x.k === ek(e, 'pvary')); lk.rows.splice(at + 1, 0, r); } }
      return { id: 'e' + e, name: 'Emitter ' + e, groups }; };
    const tabs = [
      ...[1, 2, 3].map(emitterTab),
      { id: 'smoke', name: 'Smoke & air', groups: [Object.assign(G('Smoke', 'motion/Smoke:', 'motion/Smoke:Cloud', 'motion/Smoke:Quality', 'motion/Smoke:Detail', 'motion/Smoke:Life & colour', 'motion/Smoke:Light', 'motion/Smoke:Shadow', 'motion/Smoke:Material'), { pin: true, open: true }), G('Puffs', 'motion/Simulated air:Puffs'), G('Simulated air', 'motion/Simulated air:')] },
      { id: 'forces', name: 'Forces', groups: [G('Wind', 'motion/Wind'), G('Forces', 'motion/Forces:', 'motion/Forces:Paint'), G('Force A', 'motion/Force A'), G('Force B', 'motion/Force B'), G('Force C', 'motion/Force C'), G('Force D', 'motion/Force D'),
        G('Vortex & jet shape', 'motion/Forces:Vortex shape', 'motion/Forces:Jet shape'), G('Pointer', 'play/Pointer')] },
      { id: 'events', name: 'Events', groups: [...OLD_TABS.find((t) => t.id === 'events').groups.map((g) => G(g.name, 'events/' + g.name)), G('Growths', 'form/Growths:', 'form/Growths:Tendrils', 'form/Growths:Crust'), G('Sparks', 'form/Sparks')] },
      { id: 'net', name: 'Network', groups: [G('Join', 'net/Join'), G('Appearance', 'net/Appearance'), G('Marks', 'look/Marks'), G('Labels', 'look/Labels'), G('Tracking overlay', 'look/Tracking overlay'), G('Waves & flashes', 'net/Waves & flashes'), G('Growth & signal', 'net/Growth & signal'), G('Force layout', 'net/Force layout')] },
      { id: 'light', name: 'Light', groups: [G('Key light', 'light/Key light'), G('Rim light', 'light/Rim light'), G('Globe light', 'light/Globe light'), G('Realism', 'light/Realism'),
        G('Atmosphere', 'look/Depth:', 'look/Depth:Lit air', 'light/Light shafts:', 'light/Light shafts:Light shafts'), G('Core light', 'light/Core light'),
        G('Floating lights', 'light/Floating lights:', 'light/Floating lights:Force'), G('Lines between lights', 'light/Floating lights:Lines between lights')] },
      { id: 'view', name: 'Camera', groups: [G('Camera', 'view/Camera'), G('Performance', 'view/Performance')] },
      { id: 'lens', name: 'Post', groups: [G('Bloom', 'lens/Glow'), G('Depth of field', 'look/Depth:Depth of field', 'look/Depth:Aperture'), G('Lens', 'lens/Lens:', 'look/Depth:Distortion', 'look/Depth:Eye'),
        G('Colour split', 'lens/Lens:Aberration', 'lens/Film:Colour split', 'lens/Lens:Refraction'),
        G('Film', 'lens/Film:', 'lens/Film:Halation', 'lens/Film:Anamorphic streaks', 'lens/Film:Lens & gate', 'lens/Film:Light leak')] },
      { id: 'time', name: 'Time', groups: [G('Master', 'play/Master'), G('Sequencer', 'play/Sequencer')] },
      { id: 'quick', name: 'Quick', groups: [
        { name: 'Fire', rows: [
          { type: 'buttons', buttons: [{ label: 'Burst', onClick: act('burst') }, { label: 'Ripple', onClick: act('ripple') }, { label: 'Kick', onClick: act('kick') }] },
          { type: 'buttons', buttons: [{ label: 'Shockwave', onClick: act('shockwave') }, { label: 'Strike', onClick: act('strike') }, { label: 'Pulse', onClick: act('pulse') }] },
          { type: 'buttons', buttons: [{ label: 'Collapse', onClick: act('collapse') }, { label: 'Spread', onClick: act('spread') }] },
          { type: 'buttons', buttons: [{ label: 'Emit a burst', onClick: act('emit') }, { label: 'New relief', onClick: act('newRelief') }, { label: 'Shuffle lights', onClick: act('shuffleLights') }] },
          { type: 'buttons', buttons: [{ label: 'Draw lines in', onClick: act('intro') }, { label: 'Grow links', onClick: () => Net.regrow() }] }] },
        { name: 'Switches', rows: [
          { type: 'buttons', buttons: QUICK.map((q) => ({ label: q.label, onClick: () => { q.flip(); quickShow(); } })) },
          { type: 'note', text: 'Each switch remembers how it was set: turning it back on restores the mode or amount it had.' }] },
        { name: 'Panel', rows: [
          { type: 'buttons', buttons: [{ label: 'Show unused controls', onClick: () => { const b = panel.element.querySelector('.ctl-showall'); if (b) b.click(); panel.status(SHOWALL.on ? 'Showing every control' : 'Hiding controls that do nothing now'); } }] },
          { type: 'note', text: 'Controls that can do nothing right now are hidden (a Smoke setting while the Mode is Flowing, say). This shows them all, greyed, with the reason when you hover. Search always finds them.' }] },
      ] },
    ];
    // anything not laid out above (a group added later, say) still gets a place rather than vanishing
    const left = [];
    OLD_TABS.forEach((t) => t.groups.forEach((g) => { const miss = g.rows.filter((r) => !used.has(r)); if (miss.length) left.push({ name: g.name, rows: miss }); }));
    if (left.length) { diag('panel: ' + left.length + ' group(s) without a place, kept in Other'); tabs.push({ id: 'other', name: 'Other', groups: left }); }
    /* [controls pass] a control that can do nothing right now is hidden by the kit itself (a row's `when`), so the kit also drops
       its section word and its group. WHY is filled by MOOT below; Show all brings everything back, dimmed. */
    tabs.forEach((t) => t.groups.forEach((g) => {
      let run = [], runs = [run];
      g.rows.forEach((r) => { if (r.type === 'sub') { run = []; runs.push(run); } else run.push(r); });
      const gk = g.rows.filter((r) => r.k).map((r) => r.k), live = (ks) => !ks.length || ks.some((k) => !WHY.map[k]);
      runs.forEach((rs) => { const ks = rs.filter((r) => r.k).map((r) => r.k);
        rs.forEach((r) => {
          if (r.when) return;
          if (r.k) { const k = r.k; r.when = () => SHOWALL.on || !WHY.map[k]; }
          // colours, notes and buttons go with the controls around them: their section's, and their group's
          else if (r.colors) { const cs = r.colors.map((c) => c.k); r.when = () => SHOWALL.on || (!cs.every((k) => WHY.map[k]) && live(ks) && live(gk)); }
          else if (gk.length) r.when = () => SHOWALL.on || (live(ks) && live(gk));
        }); });
    }));
    return tabs;
  })();

  /* ------------------------------------------------------------ sequencer ----------------
     Saved pictures (every panel value) played in order, in time with the tempo. Numbers can glide into the next step. */
  const seq = { steps: [], on: false, idx: -1, note: null, btn: null };
  /* one clean start: everything this page ever saved in the browser (panel values, LFOs, toggles) is cleared once,
     so nothing left over from an older version can follow it in. Saved sequencer steps are kept aside as a backup. */
  try {
    if (localStorage.getItem('confluence-clean') !== '35') {
      const s = localStorage.getItem('confluence-seq'); if (s) localStorage.setItem('confluence-seq-backup', s);
      for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k !== 'confluence-seq-backup') localStorage.removeItem(k); }
      localStorage.setItem('confluence-clean', '35');
    }
  } catch (e) { /* storage may be unavailable */ }
  try { seq.steps = JSON.parse(localStorage.getItem('confluence-seq') || '[]') || []; } catch (e) { seq.steps = []; }
  const SEQ_SKIP = new Set(['lcount', 'e2_lcount', 'e3_lcount', 'e4_lcount', 'rscale', 'pmode', 'pstr', 'prad', 'mspeed', 'autores', 'smq', 'smres', 'smgrid', 'smrender', 'seqbeats', 'seqglide', '__tempo']);
  function seqSave() { try { localStorage.setItem('confluence-seq', JSON.stringify(seq.steps)); } catch (e) { /* storage may be unavailable */ } seqShow(); }
  function seqShow() {
    if (seq.note) seq.note.textContent = seq.steps.length ? `Sequencer: ${seq.steps.length} step${seq.steps.length > 1 ? 's' : ''}${seq.on ? ', playing step ' + (seq.idx + 1) : ''}. Each lasts Beats per step at the panel’s tempo.` : 'Sequencer: no steps yet. Set the picture up, press Add step, change it, add another. Play runs through them in time with the tempo.';
    if (seq.btn) seq.btn.textContent = seq.on ? 'Stop' : 'Play';
  }
  function seqAdd() { const v = panel.snapshot(); SEQ_SKIP.forEach((k) => delete v[k]); seq.steps.push(v); seqSave(); }
  function seqToggle() { seq.on = !seq.on && seq.steps.length > 0; seq.idx = -1; seqShow(); }
  function seqTick() {
    if (!seq.on || !seq.steps.length || paused) return;
    const pos = panel.beats() / Math.max(1, P.seqbeats), i = ((Math.floor(pos) % seq.steps.length) + seq.steps.length) % seq.steps.length, fr = pos - Math.floor(pos);
    const A = seq.steps[i], B = seq.steps[(i + 1) % seq.steps.length];
    if (i !== seq.idx) { seq.idx = i; for (const k in A) if (!SEQ_SKIP.has(k) && k in P && P[k] !== A[k]) panel.set(k, A[k]); seqShow(); }
    const g = P.seqglide > 0.001 ? smooth01((fr - (1 - P.seqglide)) / P.seqglide) : 0;
    if (g > 0) for (const k in A) if (typeof A[k] === 'number' && typeof B[k] === 'number' && A[k] !== B[k] && !SEQ_SKIP.has(k) && k in P) panel.set(k, A[k] + (B[k] - A[k]) * g);
  }

  panel = createPanel({
    title: 'Confluence Emitters III', storageKey: 'confluence-em3-1', tempo: 90, presets: [{ name: 'The Light', desc: 'A small light in an empty room of veils: the Cloud, pinned dust riding the air, tumbling glints, a few thousand solids, and a shield under the cursor with the light at its heart.',
      values: { shape: 13, lmode: 'pinned', air: 1, airdrag: 3.1, airdrift: 0.045, weight: 0.85, sizemix: 0.85, pvary: 1, glint: 2.5, glintsharp: 300, glintspin: 0.8, glintdark: 0.65,
        solcount: 3500, solshape: 'cubes', solmat: 'mixed', solbig: 0.01, solweight: 1, pmode: 6, pstr: 1, prad: 0.5, shember: 1, shglow: 3, shswirl: 1.25, shwake: 1,
        corefollow: 'pointer', coreI: 2.5, coreCol: '#fff0dc', dof: 1, fauto: 'on', clddeep: 0.13, cldsharp: 8 } },
      /* [base 2026-12-15] plain starting points: one shape, one Mode, the rest at its default */
      { name: "Sphere · Flowing", desc: "Start here: a plain sphere of particles flowing over its surface. Everything else at its default.",
        values: {"lmode": "flowing", "shape": 0} },
      { name: "Silk", desc: "A sheet of fine grey dust on a sphere, wound up by a swirl that wanders, tips over, speeds up and slows down; around its turning core a wider field slowly draws the sheet in, so it folds like cloth and settles back. One hard light from the side.",
        values: {"lmode": "pinned", "shape": 0, "home": 3, "bounce": 0.5, "hvary": 0, "maxd": 3,   // [measured 2026-12-17] a pull home strong enough that the sheet comes back for the next grab (at 0.2 it was pushed aside and stayed there: a tenth of the reference film's speed on screen)
          "fn1type": "swirl", "fn1plane": "ball", "fn1size": 1, "fn1str": 2, "fn1fall": "smooth", "fn1where": "any", "fn1move": "dart", "fn1dart": "random", "fn1speed": 1.5, "fn1range": 0.9, "fn1etime": 0.5, "fn1ease": "smooth", "fn1glide": 0, "fn1copies": 1, "fn1vary": 0.5,   // three hands: Grab forces that dart, hold and turn, carrying what they hold as one body
          "weight": 0, "sizemix": 0, "formsh": 1, "formmass": 1, "rdepth": "true", "rsamp": "1", "keysoft": 0.3, "popac": 1, "pedge": 0.1, "expo": 1.1, "shadow": 1, "shgap": 0.7, "shthru": 0.1, "tonecurve": "filmic", "wrap": 0.1, "shq": "high", "lgao": 1.5, "lgbounce": 0,   // lit by the mass as it is now, not by the sphere it started on
          "rim": 0, "ambient": 0, "elev": 12, "light": 90, "fn1spin": 1.8, "fn1draw": 0.2, "fn1axis": "tumble", "streak": 1.5, "streakmax": 160, "rgbsplit": 0, "psize": 1, "pvary": 0.7, "partCol": "#e6e6e6", "bgCol": "#000000"},
        lfos: {"fn1spin": {"on": true, "shape": "sh", "sync": false, "hz": 1.2, "depth": 0.2, "pol": "bi", "glide": 0.4}} },   // [2026-12-18] the turning speeds up and slows down (0.6 to 3): the kit's own LFO on Spin speed; Draw in 0.6 = the wider field feeding the swirl
      { name: "Silk · Cloud", desc: "Silk without the sphere: a loose puff of the same fine dust, with no outline of a shape under it, dragged about by the same darting force. A first try, to compare with Silk in motion.",
        values: {"lmode": "pinned", "shape": 13, "cldw": 1.8, "cldh": 1.5, "cldd": 1.6, "cldsharp": 2, "clddeep": 0, "home": 0.12, "bounce": 0.1, "hvary": 0.5, "maxd": 1.5,
          "fn1type": "wake", "fn1plane": "ball", "fn1size": 1.4, "fn1str": 2, "fn1fall": "smooth", "fn1where": "any", "fn1move": "dart", "fn1dart": "random", "fn1speed": 1.5, "fn1range": 0.9, "fn1etime": 0.3, "fn1ease": "out", "fn1glide": 0.25,
          "weight": 0.6, "sizemix": 0.6, "formsh": 0.2, "formmass": 1, "rdepth": "true", "rsamp": "1", "keysoft": 1, "popac": 1, "pedge": 0.1, "expo": 0.8, "shadow": 1, "shgap": 0.7, "shthru": 0.5, "tonecurve": "filmic", "wrap": 0.6, "shq": "high", "lgao": 1.2, "lgbounce": 0.5,   // lit by the mass as it is now, not by the sphere it started on
          "streak": 0.3, "streakmax": 100, "rgbsplit": 0, "psize": 1, "pvary": 0.7, "partCol": "#e6e6e6", "bgCol": "#000000"} },
      { name: "Sand", desc: "A ball filled all through with fine grains, kneaded by two slow unseen hands into lobes and folds. A large soft light from above, deep shadow in the creases, a grey backdrop and a shallow focus: made to be looked at close up.",   // [2026-12-17] from the owner's "23 million particles" reference; values tried on the Studio's GPU
        values: {"lmode": "pinned", "ewhere": "inside", "pinspread": 0.25, "shape": 0, "home": 3, "bounce": 0.3, "hvary": 0, "maxd": 1, "crowd": 3,   // filled, held together firmly: lumps, not spray
          "fn1type": "grab", "fn1plane": "ball", "fn1size": 1.2, "fn1str": 2, "fn1fall": "smooth", "fn1where": "any", "fn1move": "dart", "fn1dart": "random", "fn1speed": 0.8, "fn1range": 0.9, "fn1etime": 0.6, "fn1ease": "out", "fn1glide": 0, "fn1copies": 2, "fn1vary": 0.5, "fn1spin": 0.8, "fn1axis": "tumble",
          "weight": 0, "sizemix": 0, "formsh": 1, "formmass": 1, "rdepth": "true", "rsamp": "1", "keysoft": 0.6, "popac": 1, "pedge": 0.1, "expo": 0.7, "shadow": 1, "shgap": 0.2, "shthru": 0.25, "tonecurve": "filmic", "wrap": 0.2, "shq": "high", "lgao": 2, "lgbounce": 0,
          "rim": 0, "ambient": 0.1, "elev": 45, "light": 130, "streak": 0, "rgbsplit": 0, "psize": 0.9, "pvary": 0.8, "partCol": "#e6e6e6", "bgCol": "#3c3c3c", "vignette": 0.6, "aberr": 0, "cafringe": 0, "fsplitmo": 0, "dof": 0.25, "fauto": "on", "fband": 0.8} },
      { name: "Sand · Iridescent", desc: "Sand's ball of grains made three times the size, with an oil-film shimmer on the grains, stirred by two orbiting unseen hands and seen whole from further back.",   // [2026-12-19] the owner's own look (pasted panel export), as he set it; the name is a placeholder
        values: {"lmode": "pinned", "ewhere": "inside", "pinspread": 0.25, "shape": 0, "size": 3, "home": 3, "bounce": 0.3, "hvary": 0, "maxd": 1, "crowd": 3,
          "fn1type": "orbit", "fn1plane": "ball", "fn1size": 0.87, "fn1str": 3, "fn1grip": 0.57, "fn1fall": "smooth", "fn1where": "any", "fn1move": "dart", "fn1dart": "random", "fn1speed": 0.8, "fn1range": 0.9, "fn1etime": 0.6, "fn1ease": "out", "fn1glide": 0, "fn1copies": 2, "fn1vary": 0.5, "fn1spin": 0.8, "fn1axis": "tumble",
          "weight": 0, "sizemix": 0, "formsh": 1, "formmass": 1, "rdepth": "true", "rsamp": "1", "keysoft": 0.6, "popac": 1, "pedge": 0.1, "expo": 0.7, "shadow": 1, "shgap": 0.2, "shthru": 0.25, "tonecurve": "filmic", "wrap": 0.2, "shq": "high", "lgao": 2, "lgbounce": 0,
          "rim": 0, "ambient": 0.1, "elev": 45, "light": 130, "streak": 0, "rgbsplit": 0, "psize": 0.9, "pvary": 0.8, "partCol": "#e6e6e6", "iri": 1.5, "irithick": 0.33, "iribands": 0.2,
          "bgCol": "#3c3c3c", "vignette": 0.6, "aberr": 0, "cafringe": 0, "fsplitmo": 0, "dof": 0, "fauto": "on", "fband": 0.8} },
      { name: "Sphere · Still", desc: "A plain sphere, every particle held in its place.",
        values: {"lmode": "pinned", "shape": 0} },
      { name: "Sphere · Lines", desc: "A plain sphere drawn as lines running over it.",
        values: {"lmode": "lines", "shape": 0} },
      { name: "Sphere · Emit", desc: "A plain sphere whose particles are born on the surface and fly off.",
        values: {"lmode": "emit", "shape": 0} },
      { name: "Sphere · Swarm", desc: "A swarm flying inside a sphere.",
        values: {"lmode": "swarm", "ewhere": "inside", "shape": 0} },
      { name: "Plane · Flowing", desc: "A flat sheet of flowing particles.",
        values: {"lmode": "flowing", "shape": 1} },
      { name: "Disc · Flowing", desc: "A flat disc of flowing particles.",
        values: {"lmode": "flowing", "shape": 5} },
      { name: "Donut · Flowing", desc: "A ring of flowing particles.",
        values: {"lmode": "flowing", "shape": 3} },
      { name: "Box · Still", desc: "A box of particles held in place.",
        values: {"lmode": "pinned", "shape": 2} },
      { name: "Cloud · Drifting", desc: "No surface: an open cloud of particles drifting.",
        values: {"lmode": "flowing", "shape": 13} },
      { name: "Smoke", desc: "Slow grey smoke in veils, lit from behind. The pointer stirs it.",
        values: {"lmode": "smoke", "shape": 13, "psize": 3.4, "pedge": 1, "popac": 0.35, "smkwisp": 2.5, "smkspeed": 1.2, "smklift": 0.5, "rgbsplit": 0, "scatter": 0.6, "lgshadow": 1.5, "light": 200, "elev": 35, "lightInt": 1.0, "airhaze": 0.3, "shaftkey": 0.6, "spin": 0.2, "bloom": 0.3, "partCol": "#a39d96", "expo": 0.85} },
      { name: "Terrain", desc: "A drifting landscape of ridges in fog, coloured by height, with thin columns of light on the peaks.",
        values: {"lmode": "pinned", "shape": 1, "size": 2.6, "lheight": 0.7, "lscale": 0.8, "ridge": 0.6, "rise": 0.25, "erosion": 0.7, "peaky": 0.6, "driftz": 0.15, "psize": 1.3, "popac": 0.9, "pcolmode": 6, "lnDeep": "#0b1d3a", "lnMid": "#2f6f73", "lnBright": "#d9c9a3", "lnSpark": "#ffffff", "columns": 0.05, "colh": 0.5, "light": 110, "elev": 18, "lightInt": 1.5, "shadow": 1, "fog": 0.55, "fogstart": 3, "fogend": 9, "spin": 0, "celev": 22, "zoom": 1.5, "corbit": 15, "skyamt": 0.4, "bloom": 0.4} },
      { name: "Currents", desc: "Silk lines combed across a sheet, parting round three drifting voids and one under the pointer.",
        values: {"lmode": "lines", "shape": 1, "size": 2.2, "lncount": 1200, "lvcount": 3, "lvsize": 0.3, "lvdrift": 0.5, "lnpulse": 1, "lnwave": 0.4, "lnturb": 0.6, "lnDeep": "#07134a", "lnMid": "#2a56e0", "lnBright": "#8fd0ff", "lnSpark": "#ffffff", "spin": 0, "celev": 55, "zoom": 1.2, "bloom": 0.8, "lvptr": 0.3} },
      { name: "Fountain", desc: "A golden fountain: every line rises from one root, fans into plumes and curls over.",
        values: {"lmode": "lines", "lnfrom": "fountain", "lnfspread": 95, "lnfplumes": 7, "lnfcurl": 1.4, "lnfsway": 0.8, "lncount": 900, "lnDeep": "#5a1206", "lnMid": "#ff6a1a", "lnBright": "#ffd27a", "lnSpark": "#ffffff", "cty": -0.55, "zoom": 2.2, "bloom": 1, "spin": 0.3, "expo": 1.5, "psize": 2.6} },
      { name: "Cubes", desc: "A few thousand assorted solids drifting in the dark, lit by four orbiting lights.",
        values: {"lmode": "pinned", "shape": 2, "bw": 2.2, "bh": 1.2, "bd": 2.2, "size": 1.4, "popac": 0.25, "psize": 1.2, "solcount": 3000, "solshape": "cubes", "solmat": "all", "solsize": 1.3, "solbig": 0.02, "solspread": 1.2, "solmove": "drift", "solmspeed": 0.5, "solspin": 0.4, "solrefl": 1.3, "flcount": 4, "flmove": "orbit", "flspeed": 0.5, "flint": 2, "flreach": 0.8, "flplace": "outside", "fl1": "#ff5a2a", "fl2": "#3aa0ff", "flcolmode": "gradient", "lightInt": 0.5, "ambient": 0.02, "airhaze": 0.15, "shafts": 0.3, "dof": 1, "fauto": "on", "bloom": 0.5, "spin": 0.5, "zoom": 0.9} },
      { name: "Constellation", desc: "A network on a sphere: linked marks, signals running along the links, labels and tracking brackets.",
        values: {"lmode": "pinned", "shape": 0, "size": 1.3, "nlaycore": 7, "psize": 1.2, "popac": 0.35, "partCol": "#8fa8c8", "nmarks": 12, "lkmode": "partners", "nlinkmode": "fixed", "nlpn": 4, "nhub": 0.5, "nlinew": 1.2, "ncolmode": 1, "nColA": "#ffffff", "nColB": "#6fb6ff", "npsize": 3, "npop": 0.5, "nrings": "on", "nsignal": 3, "nsigrate": 1.5, "npulse": 0.6, "nlabel": "coords", "nlabeln": 10, "ntrack": "on", "ntrackn": 4, "lightInt": 0.6, "bloom": 0.5, "spin": 0.6, "bgCol": "#03060c"} },
      { name: "Galaxy", desc: "A dusty disc winding into a bright core, warm in the middle and blue at the rim. The pointer is a whirlpool.",
        values: {"lmode": "flowing", "shape": 5, "size": 1.8, "dinner": 0.08, "dinflow": 0.35, "dswirl": 3.2, "dwell": 0.5, "psize": 1.8, "popac": 1, "blend": "add", "pcolmode": 4, "lnDeep": "#ffe2a8", "lnMid": "#ff8a4a", "lnBright": "#6a7dff", "lnSpark": "#1b2470", "speed": 1.4, "turb": 0.6, "fstyle": 2, "fpitch": 0.5, "coreI": 1.2, "coreCol": "#fff1d0", "coreglow": 0.6, "corereach": 2, "lightInt": 0.3, "celev": 38, "spin": 0.5, "bloom": 0.8, "bthresh": 1.2, "sparkle": 0.8, "expo": 1.3} },
      { name: "Storm", desc: "A dark cloud lit from inside by lightning, with haze and a swaying camera.",
        values: {"shape": 13, "lmode": "pinned", "air": 1.4, "airdrag": 3.1, "weight": 0.6, "sizemix": 0.7, "pvary": 1, "cldw": 4.5, "cldh": 2, "cldd": 0.8, "cldsharp": 10, "clddeep": 0.2, "partCol": "#7d8796", "popac": 0.6, "psize": 2.6, "pedge": 0.8, "bmode": "random", "brate": 1.4, "bplace": "inside", "bdepth": 0.6, "blen": 0.9, "bbranch": 0.8, "bint": 1.5, "bemit": 1, "bemitr": 0.8, "bafter": 2.5, "boltCol": "#bcd2ff", "lightInt": 0.7, "lightCol": "#8aa0c8", "ambient": 0.06, "airhaze": 1.2, "fog": 0.3, "bloom": 0.6, "spin": 0.15, "csway": 0.5, "kjolt": 0.6} },
      { name: "Pearl", desc: "Soft merging blobs with a soap-film sheen.",
        values: {"lmode": "flowing", "shape": 4, "mbcount": 5, "size": 1.2, "shspeed": 0.8, "psize": 2.1, "popac": 0.95, "pedge": 0.3, "iri": 1.2, "irithick": 0.6, "iribands": 2.2, "irispeed": 0.5, "glass": 0.5, "sheen": 2.2, "rim": 2, "rimCol": "#ffd9f0", "partCol": "#e9e4ee", "speed": 0.6, "turb": 0.5, "cling": 1, "light": 140, "elev": 40, "lightInt": 1.3, "keysoft": 0.6, "wrap": 0.8, "bloom": 0.6, "spin": 0.5, "dof": 0.5, "fauto": "on", "zoom": 1.25} },
      { name: "Ember", desc: "A smouldering ball: burning patches drift over a dark crust and throw off sparks.",
        values: {"lmode": "flowing", "shape": 0, "size": 1.1, "warp": 0.35, "partCol": "#2a2522", "psize": 1.8, "popac": 0.95, "embers": 0.55, "embglow": 1.4, "embpatch": 0.7, "embpsize": 0.5, "embdrift": 0.8, "embflick": 0.6, "embcast": 0.8, "spike": 0.5, "spikestyle": 2, "spikeglow": 1, "emcount": 0.3, "emfire": "random", "emrate": 2, "emgrav": -1, "emlife": 2.5, "lightInt": 0.35, "rim": 0.6, "rimCol": "#ff7a3a", "bloom": 0.6, "bthresh": 1.4, "fhal": 0.4, "airhaze": 0.5, "spin": 0.4} },
      { name: "Charcoal", desc: "A swarm drawn as dark strokes on paper.",
        values: {"lmode": "swarm", "ewhere": "inside", "shape": 0, "size": 2, "psize": 2.2, "pedge": 0.2, "popac": 0.95, "fkspeed": 1.2, "fkalign": 8, "fkgather": 1.2, "fkwander": 0.9, "fkagile": 0.5, "streak": 1.2, "bgCol": "#c9c2b6", "partCol": "#16161a", "ambient": 0.6, "lightInt": 0.4, "shadow": 0, "rim": 0, "bloom": 0, "spin": 0.2, "vignette": 0.4, "film": 0.25, "rgbsplit": 0} },
      { name: "Orbit", desc: "Three emitters: a planet with two moons in orbit.",
        values: {"lmode": "flowing", "shape": 0, "size": 0.9, "partCol": "#d8d2cc", "atmo": 0.6, "daynight": 0.6, "speed": 0.7, "fstyle": 1, "fdetail": 6, "e2_eon": "on", "e2_epar": 1, "e2_erel": "orbit", "e2_shape": 0, "e2_size": 0.22, "e2_eorad": 2.2, "e2_eospd": 0.5, "e2_eotilt": 20, "e2_lmode": "pinned", "e2_partCol": "#9fb4d8", "e2_pcolmode": 0, "e3_eon": "on", "e3_epar": 1, "e3_erel": "orbit", "e3_shape": 0, "e3_size": 0.14, "e3_eorad": 1.6, "e3_eospd": -0.8, "e3_eotilt": -35, "e3_lmode": "pinned", "e3_partCol": "#d9b48a", "e3_pcolmode": 0, "light": 100, "elev": 12, "lightInt": 1.2, "shadow": 1, "celev": 14, "spin": 0.3, "bloom": 0.5, "zoom": 1} }, ...P3D.presets],
    onPreset: (name) => { if (name === 'The Light') { panel.set('pmode', 6); panel.set('prad', 0.5); panel.set('pstr', 1); }
      /* What a built-in preset sets after it has loaded, because the load itself can't:
         - its view. The load also sets the default typed camera position, which drags orbit, height and zoom about; so the whole view is set again, last.
         - its particle count and hover tool. Presets leave those alone (keep), but these looks depend on them: a swarm of strokes needs few particles, smoke many.
           Counts are written for a desktop (6 = 524k) and never go more than one step above this device's own default, so a phone is not handed a million.
         Your own saved presets are left alone. */
      const after = Object.assign({"The Light": {"lcount": 6}, "Sphere · Flowing": {"lcount": 6, "pmode": 1, "pstr": 1, "prad": 0.45}, "Silk": {"__over": 2, "lcount": 8, "pmode": 1, "pstr": 1, "prad": 0.45, "zoom": 0.85}, "Sand": {"__over": 2, "lcount": 8, "pmode": 1, "pstr": 1, "prad": 0.45, "zoom": 2}, "Sand · Iridescent": {"__over": 2, "lcount": 8, "pmode": 1, "pstr": 1, "prad": 0.45, "corbit": -4.47, "celev": 10.37, "zoom": 0.71}, "Silk · Cloud": {"__over": 2, "lcount": 8, "pmode": 1, "pstr": 1, "prad": 0.45, "zoom": 0.6}, "Sphere · Still": {"lcount": 6, "pmode": 1, "pstr": 1, "prad": 0.45}, "Sphere · Lines": {"lcount": 6, "pmode": 1, "pstr": 1, "prad": 0.45}, "Sphere · Emit": {"lcount": 6, "pmode": 1, "pstr": 1, "prad": 0.45}, "Sphere · Swarm": {"lcount": 4, "pmode": 1, "pstr": 1, "prad": 0.45}, "Plane · Flowing": {"lcount": 6, "pmode": 1, "pstr": 1, "prad": 0.45}, "Disc · Flowing": {"lcount": 6, "pmode": 1, "pstr": 1, "prad": 0.45}, "Donut · Flowing": {"lcount": 6, "pmode": 1, "pstr": 1, "prad": 0.45}, "Box · Still": {"lcount": 6, "pmode": 1, "pstr": 1, "prad": 0.45}, "Cloud · Drifting": {"lcount": 6, "pmode": 1, "pstr": 1, "prad": 0.45}, "Smoke": {"lcount": 7, "pmode": 3, "pstr": 1, "prad": 0.45}, "Terrain": {"corbit": 15, "celev": 22, "zoom": 1.5, "lcount": 7, "pmode": 0, "pstr": 1, "prad": 0.45}, "Currents": {"celev": 55, "zoom": 1.2, "lcount": 6, "pmode": 0, "pstr": 1, "prad": 0.45}, "Fountain": {"zoom": 2.2, "cty": -0.55, "lcount": 7, "pmode": 1, "pstr": 1, "prad": 0.45}, "Cubes": {"zoom": 0.9, "lcount": 2, "pmode": 1, "pstr": 1, "prad": 0.45}, "Constellation": {"lcount": 3, "pmode": 0, "pstr": 1, "prad": 0.45}, "Galaxy": {"celev": 38, "lcount": 7, "pmode": 4, "pstr": 1, "prad": 0.45}, "Storm": {"lcount": 7, "pmode": 1, "pstr": 1, "prad": 0.45}, "Pearl": {"zoom": 1.25, "lcount": 7, "pmode": 1, "pstr": 1, "prad": 0.45}, "Ember": {"lcount": 7, "pmode": 1, "pstr": 1, "prad": 0.45}, "Charcoal": {"lcount": 2, "pmode": 5, "pstr": 1, "prad": 0.45}, "Orbit": {"celev": 14, "zoom": 1, "lcount": 6, "pmode": 1, "pstr": 1, "prad": 0.45, "e2_lcount": 3, "e3_lcount": 3}}, P3D.after)[name];
      if (after) { const v = Object.assign({ ctx: 0, cty: 0, ctz: 0, corbit: 0, celev: 10, zoom: 1 }, after), dflt = Math.min(LC.length - 1, lcAt(narrow ? 262144 : 524288));
        if (name === 'The Light') { delete v.pmode; v.lcount = dflt; }
        const over = narrow ? 1 : v.__over || 1; delete v.__over;   // (a look made of fine grains may go two steps over the device's default on a desktop)
        ['lcount', 'e2_lcount', 'e3_lcount'].forEach((k) => { if (k in v) v[k] = Math.max(0, Math.min(v[k] + (dflt - 6), dflt + over, LC.length - 1)); });
        for (const k in v) panel.set(k, v[k]);
        // (Particles 3D's looks: their first puff comes on the next step, not after a whole gap)
        if (P3D.after[name]) { PUFFS.length = 0; puffAcc = 0.999; } if (engine) engine.smokeFresh = true; } }, presetTabName: 'Looks', tabs: TABS, lfoTab: 'time',
    migrate: (v) => camToTarget(colsToEmitters(toEmitters(((v) => {   // a look saved before the layers (shares of one count) comes back as the layer modes it showed
      const OLD = ['pin', 'lines', 'fill', 'count', 'nouter', 'noparts', 'pinvol', 'surfmode', 'outmode', 'inmode'];
      if (!OLD.some((k) => k in v)) return v;
      if ('thick' in v) { const lo = Math.min(1, Math.max(0, +v.loosen || 0)); v.depth = lo > 0.004 ? (1 + lo) / 2 : Math.min(1, Math.max(0, +v.thick || 0)) / 2; }   // Thickness and Loosen became one Depth
      if ('flthrough' in v) v.glowthru = v.flthrough;
      ['thick', 'loosen', 'fsthick', 'flthrough'].forEach((k) => delete v[k]);
      const cl = (x) => Math.min(1, Math.max(0, +x || 0)), near = (n) => Math.max(0, Math.min(LC.length - 1, Math.round(Math.log2(Math.max(1, n) / LC[0]))));
      const CN = [65536, 131072, 262144, 524288, 1048576, 2097152, 4194304], N = CN[Math.max(0, Math.min(6, Math.round('count' in v ? +v.count : 3)))];
      const pin = cl(v.pin), ln = Math.min(cl(v.lines), 1 - pin), fi = Math.min(cl(v.fill), 1 - pin - ln), fr = Math.max(0, 1 - pin - ln - fi);
      const sm = (m) => (m === 'smoke' || m === 'swarm' ? m : 'flowing');
      const surf = Math.max(pin, ln, fr);              // one mode each now: the shape takes the biggest share's
      if (surf > 0.004) { v.lmode = surf === ln ? 'lines' : surf === pin ? 'pinned' : sm(v.surfmode); }
      const out = cl(v.nouter) * (pin + fr);
      v.lcount = near(N * Math.max(0.02, pin + ln + fr - out));
      if (fi > 0.004) { v.imode = v.inmode === 'swarm' ? 'swarm' : 'smoke'; v.icount = near(N * fi); }
      else if (pin > 0.004 && cl(v.pinvol) > 0.004) { v.imode = 'pinned'; v.icount = near(N * pin * cl(v.pinvol)); }
      else v.imode = 'off';
      if (out > 0.004) { v.omode = v.noparts === 'pinned' ? 'pinned' : v.noparts === 'flowing' || fr >= pin ? sm(v.outmode) : 'pinned'; v.ocount = near(N * out); }
      else v.omode = 'off';
      if (pin + ln + fr - out < 0.02 && v.omode !== 'off') v.lmode = 'off';   // everything was lifted off the shape: none are left on it
      OLD.forEach((k) => delete v[k]);
      return v;
    })(slipIn(ownSmoke(v)))))),
    keep: ['lcount', 'e2_lcount', 'e3_lcount', 'e4_lcount', 'rscale', 'pmode', 'pstr', 'prad', 'mspeed', 'autores', 'smq', 'smres', 'smgrid', 'smrender', 'seqbeats', 'seqglide'],
    shortcuts: {
      '1': { label: 'Sphere', run: (p) => p.set('shape', 0) }, '2': { label: 'Plane', run: (p) => p.set('shape', 1) },
      '3': { label: 'Box', run: (p) => p.set('shape', 2) }, '4': { label: 'Donut', run: (p) => p.set('shape', 3) },
      b: { label: 'Burst', run: act('burst') }, r: { label: 'Ripple', run: act('ripple') }, c: { label: 'Collapse', run: act('collapse') }, x: { label: 'Spread', run: act('spread') },
      p: { label: 'Pulse', run: act('pulse') }, k: { label: 'Kick', run: act('kick') }, w: { label: 'Shockwave', run: act('shockwave') },
      n: { label: 'New relief', run: act('newRelief') }, ' ': { label: 'Pause / play', run: () => togglePause() },
    },
    bar: [{ id: 'pause', label: 'Pause', icon: 'pause', run: () => togglePause(), key: 'Space' }, '|',
      { label: 'Burst', run: act('burst'), key: 'B' }, { label: 'Kick', run: act('kick'), key: 'K' }, { label: 'Shockwave', run: act('shockwave'), key: 'W' },
      { label: 'New flow', run: () => Field.reseed() }, { label: 'Reset', run: (p) => p.reset() }],
    isPaused: () => paused,
    /* [2026-12-19] what the kit's Triggers (beat, bar, sound hits) can fire here: the page's own events, and a puff of air */
    reactions: [['puff', 'Puff of air', (a, s) => puffNow(s)], ['burst', 'Burst', () => act('burst')()], ['kick', 'Kick', () => act('kick')()], ['shockwave', 'Shockwave', () => act('shockwave')()],
      ['ripple', 'Ripple', () => act('ripple')()], ['pulse', 'Pulse', () => act('pulse')()], ['strike', 'Strike', () => act('strike')()], ['emit', 'Emit a burst', () => act('emit')()]],
    grid: true,                       // the kit adds the Grid repeater (its own tab, and Grid on the bar)
    chain: true,                      // the kit adds the effect chain (Layers, Rhythm, Datamosh, Grid, the glitch tabs)
  });
  const P = panel.values;
  if (+P.nlaycore === 11) panel.set('nlaycore', 0);
    for (let e = 1; e <= NE; e++) { const k = ek(e, 'shape'), s = +panel.values[k]; if (s === 6 || s === 7) panel.set(k, 0); }   // (Funnel and Smoke ring are gone)   // (the open field is gone: a look saved with it comes back as a sphere)

  /* Export saves the settings as a .json file: on the published page through its downloads capability (the viewer confirms),
     in the downloaded engine as an ordinary download; Copy JSON puts the same text on the clipboard */
  {
    const btn = [...panel.element.querySelectorAll('button')].find((b) => b.textContent === 'Export JSON');
    if (btn) {
      const nb = btn.cloneNode(true); btn.replaceWith(nb);
      const cb = nb.cloneNode(true); cb.textContent = 'Copy JSON'; nb.after(cb);
      const note = nb.closest('.ctl-inner').querySelector('.ctl-note');
      const json = () => JSON.stringify({ format: 'ctl-panel', version: 1, storageKey: 'confluence-em-1', values: panel.snapshot(), lfos: panel.lfos() }, null, 2);
      const say = (t) => { if (note) note.textContent = t; };
      const copy = async (text) => {
        try { await navigator.clipboard.writeText(text); say('Copied. Paste it into a .json file; Import reads it back here, and the same file feeds the native app.'); }
        catch (e) { let ta = nb.closest('.ctl-inner').querySelector('textarea'); if (!ta) { ta = document.createElement('textarea'); ta.className = 'ctl-field'; ta.rows = 5; ta.id = 'settings-json'; nb.closest('.ctl-inner').appendChild(ta); }
          ta.value = text; ta.focus(); ta.select(); say('Copying was blocked here: the JSON is selected below, copy it by hand.'); }
      };
      const stamp = () => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()); };
      nb.addEventListener('click', async () => {
        const text = json(), filename = 'confluence-emitters-' + stamp() + '.json';
        const dl = window.claude && window.claude.use ? await window.claude.use('downloads').catch(() => null) : null;
        if (dl) {
          try { await dl.save({ filename, data: text }); say('Saved ' + filename + '.'); }
          catch (e) { if (e && e.code === 'declined') say('Not saved.'); else if (e && e.code === 'rate_limited') say('A save is already waiting for you to confirm.'); else copy(text); }
          return;
        }
        try {
          const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = filename;
          document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); say('Saved ' + filename + ' to your downloads.');
        } catch (e) { copy(text); }
      });
      cb.addEventListener('click', () => copy(json()));
    }
  }
  /* ------------------------------------------------------------ what cannot matter right now -------------
     A control that cannot change the picture in the present state is greyed, and says why when the pointer rests on it.
     It still works: turning it now sets it up for when its feature comes on. Each rule: the keys, and a test that
     returns the reason (or nothing). The first reason found for a key is the one shown. */
  const MOOT = (() => {
    let P = panel.values;                         // the rules read the values as the engine sees them (see derive)
    const K = (s) => s.split(' ');
    const FT = () => [1, 2, 3, 4].map((j) => P['fn' + j + 'type']).filter((t) => t && t !== 'off');
    const flowing = () => P.pin < 0.999 && P.fill < 0.999 && P.lines < 0.999;
    const uses = (s, m) => (s.ins && (P.inmode === m || (P.popb > 0.001 && P.popact === m))) || (flowing() && (P.surfmode === m || (P.nouter > 0.001 && P.outmode === m) || (P.popb > 0.001 && P.popact === m && +P.shape !== 13)));
    const st = () => { const free = P.pin < 0.999, ln = free && P.lines > 0.001, ins = free && P.lines < 0.999 && P.fill > 0.001, flow = free && P.lines < 0.999 && P.fill < 0.999;
      return { flow, pinned: P.pin > 0.001, ln, ins, relief: P.lheight > 0.001 || Math.abs(P.rise) > 0.001, nL: Math.round(P.flcount), net: markCount(P) >= 2, sh: +P.shape }; };
    const off = (k, name) => () => (P[k] > 0.001 ? null : `${name} is off: raise ${name} first.`);
    const cloud = () => +P.shape === 13, emit = () => P.femit === 1, inside = () => !!P.imode && P.imode !== 'off', shell = () => !!P.omode && P.omode !== 'off';
    const mode = () => (shell() ? P.omode : inside() ? P.imode : P.lmode), free = () => mode() === 'smoke' || mode() === 'swarm';
    const unlit = () => P.lines > 0.999 && P.pin < 0.001 && P.lnlit < 0.001, allLines = () => P.lines > 0.999 && P.pin < 0.001;
    const solFlow = () => +P.solcount >= 1 && P.solmove === 'flow';
    const nullLights = (Q) => [1, 2, 3, 4].reduce((n, j) => n + (Q['fn' + j + 'type'] && Q['fn' + j + 'type'] !== 'off' && Q['fn' + j + 'light'] > 0.001 ? Math.round(Q['fn' + j + 'copies'] || 1) : 0), 0);   // lights carried by forces
    const CLOUD = 'The Cloud has no surface: its particles drift through the field, so this has nothing to act on.';
    const R = [
      [K('ewhere'), () => (cloud() ? 'A Cloud has no surface to be on, inside or around: its particles fill its box.' : null)],   // [cloud 2026-12-15]
      [K('warp twist bend stretch taper melt hollow breath brpulse warpsize warpspeed brfreq brspeed hollowsoft lheight rise columns fstyle fdetail fpitch fwander currim curspeed curw cling f3roll f3shear f3size windpeel windtail lnfrom immeven immstray'), (s) => (s.sh === 13 ? CLOUD : null)],
      /* ---- [audit 2026-12-11] controls that show but that the engine never reads in this state. Each was traced in the kernel /
         shade code (line numbers of that day in CLAUDE.md's audit note). P = this emitter as the engine sees it; panel.values for
         what the whole scene shares. */
      // Mode Emit: the emit branch reads only its own launch settings (no flow, no weight or air)
      [K('fstyle fdetail fpitch fwander speed turb scale cling momentum fchange currim curspeed curw f3roll f3size f3shear'), () => (emit() && !cloud() && !solFlow() ? 'Emitted particles fly by their Emit settings; the flow does not carry them.' : null)],
      [K('weight airdrag'), () => (emit() && !cloud() ? 'Emitted particles have no weight or air grip: Gravity and Drag (Emit) do that.' : null)],
      [K('air airdrift airscale'), () => ((emit() && !cloud()) && !(+P.solcount >= 1) ? 'Air does not carry emitted particles.' : null)],
      // Mode Lines: line particles ride their lines; weight and air only reach the solids
      [K('weight sizemix airdrag'), (s) => (s.ln && !s.pinned ? 'Particles on lines have no weight or air grip.' : null)],
      [K('air airdrift airscale'), (s) => (s.ln && !s.pinned && !(+P.solcount >= 1) ? 'Air does not carry particles on lines.' : null)],
      [K('airdrag'), () => (mode() === 'smoke' ? 'Smoke follows the air by its own Follow setting.' : null)],
      [K('sizemix'), () => (P.weight > 0.001 || P.pvary > 0.001 ? null : 'Needs Weight, or Size variation (Look).')],
      [K('fkwall fkwallk'), (s) => (s.ins ? null : 'Only a swarm living Inside it meets a wall.')],
      [K('ftevery ftamt'), () => (['reverse', 'surge', 'freeze'].includes(P.ftmode) && ((free() && !(cloud() && !inside())) || (emit() && !cloud())) ? 'Reverse, Surge and Freeze only act on flowing particles: pick Jump for smoke, swarms and emitted particles.' : null)],
      // the Cloud: every free particle drifts through the field the same way, whatever the Mode
      [K('smkspeed smkscale smkturb smkfollow smkwisp smkeven smklift fkspeed fkagile fkalign fkgather fkwander fkvary fkwall fkwallk'), () => (cloud() && !inside() ? 'In the Cloud particles drift through the field: Flow speed, Turbulence and Swirl size (Flow) steer them.' : null)],
      [K('depth femspeed femspread femlife femlifevar femfade femfadein femgrav femdrag femturb femscale fempuff fempuffrate noshape nomin nomax nlaycore nlayouter nlaydiv grid pinspread'), () => (cloud() ? CLOUD : null)],
      // relief is the surface's: nothing living inside, or drifting round it as smoke or a swarm, touches it
      [K('lheight rise lscale layers rough ridge regions regsize peaky lwarp erosion tmix landmarks lmsize lmorph driftz driftx nlmode nlevery settle settletime nltime newCol'), () => (inside() ? 'Particles living inside never touch the relief.' : shell() && free() && !cloud() ? 'Smoke and swarms round the shape never touch the relief.' : null)],
      [K('lscale layers rough ridge regions regsize peaky lwarp erosion tmix landmarks lmsize lmorph nlmode nlevery nltime newCol colpeak'), () => (P.lheight > 0.001 ? null : 'Height is 0: Rise to the back alone has no detail to shape.')],
      [K('rough erosion'), () => (Math.round(P.layers) >= 2 ? null : 'Needs Detail at 2 or more.')],
      [K('noshape'), () => (shell() && free() ? 'Smoke and swarms keep to a band round the emitter’s own shape.' : null)],
      [K('nlaycore'), () => (shell() ? 'Around it, the outer-layer pattern places them.' : null)],
      [K('dinflow dswirl fswirl'), (s) => (s.pinned || s.ln ? null : 'Only pinned particles and lines follow the spiral.')],
      [K('cldveil cldsharp cldscale cldwarp cldfloor cldseed'), (s) => (!cloud() && ((s.ln && !s.pinned) || (inside() && mode() !== 'pinned')) ? 'Veils only place pinned and flowing particles.' : null)],
      [K('femscale'), off('femturb', 'Turbulence')], [K('fempuffrate'), () => (P.fempuff === 'on' ? null : 'Born in puffs is off.')], [K('smkscale smkturb smkwisp'), off('smkspeed', 'Current')], [K('curw'), () => (Math.abs(P.curspeed) > 0.001 ? null : 'Current speed is 0.')], [K('hvary'), off('home', 'Pull home')], [K('hvary grid'), (s) => (s.pinned ? null : 'This only acts on pinned particles.')],
      // lines: what each source of lines reads
      [K('lnorder lnwidth lnlen lnbundle'), () => (P.lnfrom === 'fountain' ? 'A Fountain draws its own plumes: these shape Bent lanes and Traced flow.' : null)],
      [K('lndir'), () => ((P.lnfrom === 'fountain' || P.lnfrom === 'flow') && !(Math.round(P.lnmotes) > 0) ? 'Only Bent lanes and Traced flow have a direction.' : null)],
      [K('lnorder lnlen lndepth lnturb lnscale lnbundle lnwave lnwscale lndrift'), () => (P.lnfrom === 'flow' && !(P.lnthread > 0.001) ? 'A Flow field follows the flow over the shape: Flow’s Turbulence and Swirl size bend it.' : null)],
      [K('lnlag lnlagv lnwhip lntide lntideper lnsurge lnsurgefall lnperi lnperin lnperisp lnperistag lnlinedrift lnetipslow'), () => (P.lnfrom === 'flow' ? 'On a Flow field particles simply ride the flow.' : null)],
      [K('lnewhen lnewrate lnetip lneburst lneevery'), () => (P.lnfrom === 'flow' && P.lnemit === 'build' ? 'On a Flow field, waves that build up run as Always on the lines.' : null)],
      [K('lneaccel'), () => (P.lnemit === 'build' && P.lnfrom !== 'flow' ? 'Building waves keep their own pace.' : null)],
      [K('lnefade'), () => (P.lnemit === 'build' && P.lnetip !== 'fade' && P.lnfrom !== 'flow' ? 'Only when the waves Fade out at the tip.' : null)],
      [K('lvplane lvmode lvlens lvpush'), () => (Math.round(P.lvcount) > 0 ? null : 'There are no voids: raise Voids first (the pointer void has no kind).')],
      [K('lvpush'), () => (P.lvmode === 'lens' && P.lnfrom !== 'traced' ? 'A Lens bends the lines by Lens strength.' : null)],
      [K('lnfog'), () => (P.lnlit > 0.001 && !(P.lnthread > 0.001) ? 'Lit lines take the scene’s own depth.' : null)],
      // look: lines that glow by themselves skip the whole lit path
      [K('pshape partCol pcolmode fastat spdglow spdcast spdiri spdCol streak rgbsplit glint glintsharp glintspin glintdark iri irithick iribands irispeed irilight sparkle sdens srate slen sshade sglow ssize scols swhere sparkCol embers embglow embHot embCool embwhere embregion embsoft embpatch embpsize embdrift embflick embflsp embcast embreach embkick colCol colbright popsize popCol npmode npmorder npmcycle npmgap npmfade npmfly erecv efcore'),
        () => (unlit() ? 'Lines glow by themselves: raise Lit by the scene (Lines look) to give them this.' : null)],
      [K('glint glintsharp glintspin glintdark pcolmode partCol fastat spdglow spdcast spdiri spdCol poprel poprelk heat heatpulse heatcool heatlift heattint heatglow'), () => (allLines() ? 'Particles on lines do not take this.' : null)],
      [K('glint glintsharp glintspin glintdark'), () => (P.fill > 0.999 && P.pin < 0.001 ? 'Smoke and swarms inside do not glint.' : null)],
      [K('partCol'), () => (+P.pcolmode > 0 ? 'Only Colour by One colour uses it.' : null)],
      [K('lnedge'), (s) => ((s.ln ? Math.round(P.lvcount) > 0 || P.lvptr > 0.001 || P.lnfrom === 'traced' : FT().includes('void')) ? null : 'Nothing squeezes them: it needs voids on the lines, or a Void force.')],
      [K('embwhere embregion embsoft embpatch embpsize embdrift embflick embflsp embcast embreach embkick'), () => (P.embglow > 0.001 ? null : 'Ember glow is 0.')],
      [K('embreach'), () => (P.embwhere === 'anywhere' ? 'Only when the embers keep to a region.' : null)],
      [K('heat'), () => (Math.round(P.flcount) + nullLights(P) > 0 ? null : 'There are no point lights to catch fire from.')],
      [K('heat heatpulse heatcool heatlift heattint heatglow poprel poprelk'), () => (emit() && !cloud() ? 'Emitted particles do not take this.' : null)],
      [K('columns colride colhvar colh colsp colpeak colpatch colpatchsize colbright grow growspeed together stream colbeat colbease scols colCol'), () => (inside() ? 'Columns rise from the surface: nothing inside grows them.' : shell() && free() ? 'Smoke and swarms round the shape grow no columns.' : null)],
      [K('colride colhvar colh colsp colpatch colpatchsize colbright grow growspeed together stream colbeat colbease scols'), (s) => (s.sh === 13 ? CLOUD : null)],
      [K('popCol popglow'), off('popb', 'Second kind')], [K('popcast'), () => (P.popb > 0.001 && P.popglow > 0.001 ? null : 'The second kind does not glow.')],
      [K('embwhere embregion embsoft embpatch embpsize embdrift embflick embflsp embcast embreach embkick'), () => (P.embers > 0.001 ? null : 'No particles are embers: raise Embers first.')], [K('popspeed'), (s) => (s.ins ? null : 'Only a second kind living Inside it has its own speed.')],
      [K('nclusters ncluslay ncspread ncorbit'), () => (P.nouter > 0.999 ? 'Clusters split the shape itself, not what lives around it.' : null)],
      [K('life'), () => (free() && !cloud() ? 'Smoke and swarms live on.' : emit() && !cloud() ? 'Emitted particles have their own Lifetime (Emit).' : null)],
      [K('immeven immstray'), (s) => (s.flow && !emit() && !(free() && !cloud()) ? null : 'Only particles flowing over the shape use this.')],
      [K('ef1'), () => (P.fn1type !== 'off' ? null : 'Force A is off.')], [K('ef2'), () => (P.fn2type !== 'off' ? null : 'Force B is off.')], [K('ef3'), () => (P.fn3type !== 'off' ? null : 'Force C is off.')], [K('ef4'), () => (P.fn4type !== 'off' ? null : 'Force D is off.')],
      [K('efl'), () => (Math.round(P.flcount) + nullLights(P) > 0 ? null : 'There are no floating lights.')], [K('efcore'), () => (+panel.values.coreI > 0.001 ? null : 'The core light is off.')],
      [K('efwind'), () => (+panel.values.wind > 0.001 ? null : 'The wind is at 0.')], [K('efair'), () => (+panel.values.flair > 0.001 ? null : 'Simulated air is off (Smoke & air).')], [K('efsmoke'), () => (+panel.values.smoke > 0.001 ? null : 'Smoke is off (Smoke & air).')], [K('ecast erecv'), () => (+panel.values.shadow > 0.001 ? null : 'Shadow is off (Light → Key light).')],
      [K('solCol'), () => (['glass', 'ceramic', 'velvet', 'all'].includes(P.solmat) ? null : 'This material has its own colour.')], [K('solspread'), () => (P.solinside > 0.999 ? 'They are all inside.' : null)],
      // forces, pointer, events (shared by the scene)
      ...[1, 2, 3, 4].flatMap((j) => { const f = 'fn' + j, T = () => P[f + 'type'];
        return [[K(f + 'fall ' + f + 'breakup'), () => (['lens', 'pulse', 'gravity', 'part'].includes(T()) && !(P[f + 'grip'] > 0.001) ? 'This kind of force has no falloff.' : null)],
          [K(f + 'breakup'), () => (['void', 'bait', 'predator'].includes(T()) ? 'This kind of force does not break up.' : null)],
          [K(f + 'str ' + f + 'size ' + f + 'fall ' + f + 'breakup'), () => (T() === 'wake' && P[f + 'move'] === 'still' ? 'A Wake needs to move: it pushes along its own path.' : null)],
          [K(f + 'rough'), () => (T() === 'vortex' || T() === 'jet' ? 'A Vortex or Jet keeps a smooth path.' : null)]]; }),
      [K('pstr preach'), () => (+P.pmode > 0 ? null : 'The hover tool is off.')], [K('preach'), () => (+P.pmode >= 5 ? 'Swarm and Shield act at the pointer itself.' : null)],
      [K('shswirl shreach'), () => (+P.pmode === 6 ? null : 'Only the Shield hover tool swirls.')],
      [K('gtype'), () => (+P.gauto > 0 ? null : 'Auto is off.')], [K('kdetail'), off('kvib', 'Vibration')], [K('kringhz'), off('kring', 'Ring')],
      [K('shfire shevery shrsp shwidth shlift'), off('shock', 'Shockwave')],
      [K('spikepulse'), () => (P.spikemotion !== 'steady' ? null : 'A steady crust does not move.')], [K('spikepsize'), off('spikepatch', 'Patches')],
      [K('spikevar spiketilt'), () => (+P.spikestyle === 1 ? 'Ridges have no separate spikes.' : null)], [K('spikesizev'), () => (+P.spikestyle === 1 || +P.spikestyle === 2 ? 'Only Cones and Needles vary in size.' : null)],
      [K('plfillt'), off('plfill', 'Fill')], [K('plveint'), off('plvein', 'Veins')],
      // network, light, post, time (shared by the scene)
      [K('nacross'), (s) => (s.net && panel.values.nfrom === 'all' && [1, 2, 3].filter((e) => e <= NE && eOn(panel.values, e)).length > 1 ? null : 'Needs marks from all emitters, and more than one emitter switched on.')],
      [K('nbrco'), (s) => (panel.values.nfrom === 'all' && [1, 2, 3].filter((e) => e <= NE && eOn(panel.values, e)).length > 1 ? null : 'Needs marks from all emitters, and more than one emitter switched on.')],
      [K('nbroo'), () => (panel.values.nfrom === 'all' && [1, 2, 3].filter((e) => e <= NE && eOn(panel.values, e)).length > 1 ? 'With marks from all emitters, links are either inside an emitter or between two.' : panel.values.ewhere === 'shell' ? null : 'Only for an emitter living Around it.')],
      [K('nfrom'), (s) => (s.net && [1, 2, 3].filter((e) => e <= NE && eOn(panel.values, e)).length > 1 ? null : 'Needs marks, and more than one emitter switched on.')],
      [K('nColA nColB nLabelCol nTrackCol lkglitch lkglrate ncbridge nflashair nflashairr nlabelanim nlabelon nlabelcyc'), (s) => (s.net ? null : 'There is no network: raise Marks (Join) first.')],
      [K('nColB'), () => (+P.ncolmode === 1 || +P.ncolmode === 2 ? null : 'Only Inner / outer and By depth use a second colour.')], [K('nColA'), () => (+P.ncolmode === 3 || +P.ncolmode === 4 ? 'The rainbow has its own colours.' : null)],
      [K('nLabelCol'), () => (P.nlabel !== 'off' ? null : 'Labels are off.')], [K('nTrackCol'), () => (P.ntrack === 'on' ? null : 'Tracking is off.')], [K('nPointCol'), off('npcolmix', 'Mark colour')],
      [K('nldof fband'), off('dof', 'Depth of field')],
      [K('lightCol'), () => (P.keyK > 999 ? 'The key light takes its colour from Temperature.' : null)], [K('lightCol2'), () => (P.lstrobe !== 'off' && P.lstarget !== 'lights' && P.lsalt === 'two' ? null : 'Only a strobe that alternates two colours uses it.')],
      [K('coreCol'), () => (P.coreK > 999 ? 'The core takes its colour from Temperature.' : null)], [K('rimCol'), off('rim', 'Rim light')], [K('atmoCol'), off('atmo', 'Atmosphere')],
      [K('glowthru shafts'), () => (P.coreI > 0.001 || Math.round(P.flcount) + nullLights(P) > 0 ? null : 'Needs a core light or point lights.')],
      [K('flstrobe flsevery flsrate flsrand flslen flglow flglowsize flforce flfstr flfgrip flffall flfspin flfdraw flfaxis flftilt flfaim flftumble flfbreak flfember flfboost flfspark fl1 fl2'), () => (Math.round(P.flcount) >= 1 ? null : 'Lights is off: raise Lights first.')],
      [K('flsize flglow flglowsize'), () => (P.flshow === 'off' ? 'The lights are not shown.' : null)], [K('flglow flglowsize'), off('flsize', 'Size')],
      [K('fl2'), () => (P.flcolmode === 'single' || P.flcolmode === 'random' ? 'Only the Two and First to last palettes use it.' : null)], [K('fl1'), () => (P.flcolmode === 'random' ? 'Random lights pick their own colours.' : null)],
      [K('glowstyle'), () => (P.bloom < 0.001 ? 'Bloom is off.' : P.tone === 'film' ? 'Film blooms from the whole frame.' : null)], [K('bthresh'), () => (P.glowstyle === 'natural' ? 'Everything blooms: there is no threshold.' : null)],
      [K('fhal fhalthr fhalCol'), () => (P.tone !== 'film' && P.bloom < 0.001 ? 'Halation needs Bloom (or Developed as Film).' : null)], [K('fhalCol'), off('fhal', 'Halation')],
      [K('fstreakCol'), off('fstreak', 'Streaks')], [K('fleakCol'), () => (P.fleak > 0.001 || P.fleakbase > 0.001 ? null : 'There is no light leak.')],
      [K('seqbeats'), () => (seq.steps.length > 0 ? null : 'The sequencer has no steps.')],
      /* ---- end of the audit rules ---- */
      [K('colCol'), (s) => (s.sh === 13 ? CLOUD : null)],
      [K('fn1shield'), () => (!['off', 'part', 'vortex', 'jet'].includes(P.fn1type) ? null : P.fn1type === 'part' ? 'A Part force is a shield already.' : 'Needs a force that acts in space (not Off, Vortex or Jet).')],
      [K('fn2shield'), () => (!['off', 'part', 'vortex', 'jet'].includes(P.fn2type) ? null : P.fn2type === 'part' ? 'A Part force is a shield already.' : 'Needs a force that acts in space (not Off, Vortex or Jet).')],
      [K('fn3shield'), () => (!['off', 'part', 'vortex', 'jet'].includes(P.fn3type) ? null : P.fn3type === 'part' ? 'A Part force is a shield already.' : 'Needs a force that acts in space (not Off, Vortex or Jet).')],
      [K('fn4shield'), () => (!['off', 'part', 'vortex', 'jet'].includes(P.fn4type) ? null : P.fn4type === 'part' ? 'A Part force is a shield already.' : 'Needs a force that acts in space (not Off, Vortex or Jet).')],
      [K('flfsize'), () => (Math.round(P.flcount) < 1 ? 'Lights is off: raise Lights first.' : P.flforce !== 'off' || P.flshield > 0.001 ? null : 'Neither a force nor a shield rides the lights.')],
      [K('airglow'), () => (P.airhaze < 0.001 ? 'Haze is off.' : [1, 2, 3].some((e) => (+panel.values[ek(e, 'solcount')] || 0) >= 1 && +panel.values[ek(e, 'solglow')] > 0.001 && +panel.values[ek(e, 'solgcast')] > 0.001) ? null : 'No solids glow and cast light (Solids → Glow).')],
      [K('flshield'), () => (Math.round(P.flcount) < 1 ? 'Lights is off: raise Lights first.' : P.flforce === 'part' ? 'A Part force is a shield already.' : null)],
      [K('ftmode ftevery ftamt ftjtravel ftjtime ftjease ftjseed ftjvary ftjrest ftjsteps'), () => (['flowing', 'smoke', 'swarm'].some((m) => [P.lmode, P.omode, P.imode].includes(m)) ? null : 'Nothing is flowing, drifting as smoke or swarming.')], [K('fstyle fdetail fpitch fwander speed turb scale cling momentum fchange currim curspeed curw'), () => { const m = P.omode && P.omode !== 'off' ? P.omode : P.lmode; return (m === 'smoke' || m === 'swarm') && +P.shape !== 13 && !solFlow() ? (m === 'smoke' ? 'Smoke' : 'A swarm') + ' moves by its own settings: these only act on flowing particles.' : null; }],   // [controls pass] the kernel's FREE branch (smoke, swarm over a shape) never reads the flow's settings
      [K('fstyle fdetail fpitch fwander speed turb scale cling momentum fchange life depth sheen windpeel windtail'), (s) => (s.flow ? null : 'This only acts on flowing particles: set this emitter’s Mode to Flowing (Emitter).')],
      [K('lspace light elev lightInt ambient wrap formsh shadow sheen glass lstrobe lsevery lsrate lsduty lsdepth lsalt'), () => (P.lines > 0.999 && P.pin < 0.001 && P.lnlit < 0.001 ? 'Every particle is on a line, and lines glow by themselves: raise Lit by the scene (Lines look) to put them under the key light.' : null)],
      [K('fdetail'), () => (+P.fstyle === 1 || +P.fstyle === 4 ? null : 'Only the Bands and Cells flow styles use this.')],
      [K('streakmax'), off('streak', 'Streaks')],
      [K('rsamp rskin'), () => (P.rdepth === 'true' ? null : 'Only with Depth set to True.')], [K('rskin'), () => (+P.rsamp > 1 ? 'Only with 1 sample a frame.' : null)],
      [K('fpitch'), () => (+P.fstyle === 2 ? null : 'Only the Spiral flow style uses this.')],
      [K('fwander'), () => (+P.fstyle === 3 ? null : 'Only the Sources flow style uses this.')],
      [K('f3size'), off('f3roll', 'Rolling')], [K('f3roll f3shear f3size'), () => (P.lmode === 'flowing' || P.omode === 'flowing' || P.incoat === 'flowing' ? null : 'Only flowing particles have a coat to move through.')], [K('ftevery ftamt'), () => (P.ftmode !== 'off' ? null : 'Tempo is off: pick Reverse, Surge, Freeze or Jump first.')], [K('ftjtravel ftjtime ftjease ftjseed ftjvary ftjrest ftjsteps'), () => (P.ftmode === 'jump' ? null : 'Only the Jump tempo uses this.')], [K('ftamt'), () => (P.ftmode !== 'jump' ? null : 'Jump uses Travel instead.')],
      [K('home bounce maxd'), (s) => (s.pinned || s.ln ? null : 'This only acts on pinned particles and on lines.')], [K('home bounce hvary maxd crowd grid pinvol'), (s) => (s.pinned || s.ln ? null : 'This only acts on pinned particles: set this emitter’s Mode to Pinned (Emitter).')],
      [K('grid'), () => (+P.nlaycore === 0 ? null : 'Only the Grid is scattered.')],
      [K('inmode wallb wallgrip inform'), (s) => (s.ins ? null : 'This only acts on particles living inside: set this emitter’s Where to Inside it (Emitter).')],
      [K('smkspeed smkscale smkturb smkfollow smkwisp smkeven smklift'), (s) => (uses(s, 'smoke') ? null : 'This emitter does not move as Smoke (Emitter → Mode).')],
      [K('fkspeed fkagile fkalign fkgather fkwander fkvary fkwall fkwallk'), (s) => (uses(s, 'swarm') ? null : 'This emitter does not move as a Swarm (Emitter → Mode).')],
      [K('fkwallk'), () => (P.fkwall !== 'bounce' ? null : 'Only when they turn smoothly at the wall.')],
      [K('outmode'), () => (P.nouter > 0.001 ? null : 'Only when this emitter lives Around it (Emitter → Where).')],
      [K('poprel poprelk popspeed popsize'), off('popb', 'Second kind')],
      [K('poprelk'), () => (P.poprel === 'avoid' || P.poprel === 'hunt' ? null : 'Only Avoid and Are hunted have a strength.')],
       
      [K('lnPulseCol lnewhen lnewrate lnetip lnlinevar lnlinedrift lnetipslow lnfh lnfspread lnfcurl lnfplumes lnfpw lnfdepth lnfsway lnbase trmaxsp lnevolve lnemit lneborn lnerate lneevery lneburst lnelife lnefade lneaccel lvplane lvmode lvlens lnstop lnstopsync lnstoprate lnstopevery lnstopstag lnperi lnperin lnperisp lnperistag lntide lntideper lnsurge lnsurgefall lncount lnorder lndir lnwidth lnlen lndepth lnturb lnscale lnbundle lnwave lnwscale lndrift lvcount lvsize lvvar lvpush lvdrift lvptr lnspeed lnspeedv lnlag lnlagv lnwhip lnscatter lnshed lnsheddist lnshedwob lnshedx lncolmode lnineq lncontrast lnclump lnclumps lntwinkle lnhi lnlit lnpulse lnpulsen lnpulsesp lnpulsew lnpulsesync lnpulsetint lnthread lnthreadn lnthreadreach lnthreadhop'),
        (s) => (s.ln ? null : 'This only acts on particles riding lines: set this emitter’s Mode to Lines (Emitter).')],
      [K('dinner dinflow dswirl dwell'), (s) => (s.sh === 5 ? null : 'Only the Disc shape uses this.')], [K('fthroat flen fflare fswirl fpos firis firispos firisw'), (s) => (s.sh === 6 ? null : 'Only the Funnel shape uses this.')], [K('firispos firisw'), off('firis', 'Iris band')],
      [K('lndir'), (s) => (s.sh === 5 || s.sh === 6 ? 'On the disc and the funnel the lines always run round the disc, or down the funnel.' : null)],
      [K('lnfrom'), (s) => (s.ln ? null : 'This only acts on particles riding lines: set this emitter’s Mode to Lines (Emitter).')], [K('lnflash'), (s) => (s.ln ? null : 'Only line particles flash: set this emitter’s Mode to Lines (Emitter).')], [K('rglow'), () => null],
      [K('trres trseed trglide trdetail trspread trsrc trsink trvort trsrcstr trsinkstr trvortstr trcore trsrcshare trplaced'), () => (P.lnfrom === 'traced' ? null : 'Only Traced flow uses this: set Lines from to Traced flow first.')],
      [K('trspread'), () => (Math.round(P.lvcount) > 1 || Math.round(P.trsrc + P.trsink + P.trvort) > 0 ? null : 'There is nothing to spread: it needs more than one void, or sources, sinks or vortices.')],
      [K('trsrcstr trsrcshare'), () => (Math.round(P.trsrc) > 0 || /Source/.test(P.trplaced) ? null : 'There are no sources.')], [K('trsinkstr'), () => (Math.round(P.trsink) > 0 || /Sink|Whirlpool/.test(P.trplaced) ? null : 'There are no sinks.')],
      [K('trvortstr'), () => (Math.round(P.trvort) > 0 || /Vortex|Whirlpool/.test(P.trplaced) ? null : 'There are no vortices.')], [K('trcore'), () => (Math.round(P.trsrc + P.trsink + P.trvort) > 0 || String(P.trplaced).length > 3 ? null : 'There are no sources, sinks or vortices.')],
      [K('trdetail'), off('lnturb', 'Turbulence')],
      [K('lnscale lnbundle'), off('lnturb', 'Turbulence')], [K('lnwscale'), off('lnwave', 'Wave height')], [K('lndrift'), () => (P.lnturb > 0.001 || P.lnwave > 0.001 ? null : 'Turbulence and Wave height are both off, so there is nothing to drift.')],
      [K('lvsize lvvar lvdrift'), off('lvcount', 'Voids')], [K('lvpush lnshedx'), () => (Math.round(P.lvcount) > 0 || P.lvptr > 0.001 ? null : 'There are no voids: raise Voids or Pointer void first.')],
      [K('lnlagv lnwhip'), off('lnlag', 'Lag')],
      [K('lnlag'), () => (P.lndrift * (P.lnturb + P.lnwave) > 0.0001 || (Math.round(P.lvcount) > 0 && P.lvdrift > 0.001) || P.lvptr > 0.001 || FT().includes('vortex') || P.lnshed > 0.001 ? null : 'Lag only shows while the lines themselves move, and nothing is moving them: turbulence Drift, drifting voids, vortices, the pointer void and Shedding are all off.')],
      [K('lnsheddist lnshedwob lnshedx'), off('lnshed', 'Shedding')], [K('lnclumps'), off('lnclump', 'Clumping')],
      [K('lncon lnoff'), () => null], [K('lnpulsen lnpulsesp lnpulsew lnpulsesync lnpulsetint lnPulseCol'), off('lnpulse', 'Waves')],
      [K('lnthreadn lnthreadreach lnthreadhop'), off('lnthread', 'Threads')], [K('lnmoteop lnmotesize lnmotedrift'), off('lnmotes', 'Motes')],
      [K('lscale layers rough ridge regions regsize peaky lwarp erosion tmix landmarks lmsize lmorph driftz driftx nlmode nlevery settle settletime nltime colpeak newCol'), (s) => (s.relief ? null : 'There is no relief: raise Height (or Rise to the back) in this emitter’s Relief first.')],
      [K('regsize'), off('regions', 'Regions')], [K('lmsize'), off('landmarks', 'Landmarks')], [K('hspread'), () => (+P.pcolmode === 6 ? null : 'Only Colour by Relief uses this.')], [K('settletime'), off('settle', 'Settle')],
      [K('nltime'), () => (P.nlmode !== 'cut' ? null : 'A Cut arrives at once.')],
      [K('spikestyle spikedens spikesharp spikescatter spikepatch spikepsize spikevar spikesizev spiketilt spikecover spikelean spikedir spikemotion spikepulse spikerate spikespeed spikedrift spikemag spikeglow'), () => (+panel.values.spike > 0.001 ? null : 'Crust is off: raise Crust first.')],
      [K('spikerate'), () => (P.spikemotion === 'pulse' ? null : 'Only the Pulse motion uses this.')], [K('spikespeed'), () => (P.spikemotion === 'wave' || P.spikemotion === 'pop' ? null : 'Only the Wave and Pop motions use this.')],
      [K('colbease'), off('colbeat', 'Kick jump')], [K('lnstopsync lnstoprate lnstopevery lnstopstag'), off('lnstop', 'Stop & go')], [K('lnstoprate'), () => (P.lnstopsync === 'beat' ? 'The stops follow the beat (Stops).' : null)], [K('lnstopevery'), () => (P.lnstopsync === 'beat' ? null : 'Only when the stops are On the beat.')],
      [K('lnperin lnperisp lnperistag'), off('lnperi', 'Caterpillar')], [K('lneborn lnerate lneevery lneburst'), () => ((P.lnemit || 'off') !== 'off' ? null : 'Particles are always on the lines (Lines travel: Particles).')], [K('lnewhen lnetip'), () => (P.lnemit === 'build' ? null : 'Only for Waves that build up.')], [K('lnewrate'), () => (P.lnemit === 'build' && P.lnewhen === 'rate' ? null : 'Only when the waves come At a rate.')], [K('lnlinedrift lnetipslow'), () => ((P.lnemit || 'off') !== 'off' ? null : 'Only for emitted particles.')], [K('lnfh lnfspread lnfcurl lnfplumes lnfpw lnfdepth lnfsway'), () => (P.lnfrom === 'fountain' ? null : 'Only for Fountain lines.')], [K('lnelife lnefade lneaccel'), () => ((P.lnemit || 'off') !== 'off' || P.lnfrom === 'flow' ? null : 'Only for emitted particles or flow lines.')], [K('lnerate'), () => (P.lnemit === 'beat' ? 'On the beat only bursts release them.' : null)], [K('lneevery'), () => (P.lnemit === 'beat' || P.lnemit === 'both' || (P.lnemit === 'build' && P.lnewhen !== 'rate') ? null : 'Only when they are emitted on the beat.')], [K('lneburst'), () => (['beat', 'both', 'build'].includes(P.lnemit) ? null : 'Only for bursts and building waves.')], [K('lneborn'), () => (P.lnfrom === 'flow' ? 'Flow lines are always born at their seed.' : P.lnemit === 'build' ? 'Building waves always start at the base.' : null)], [K('lnerate lnelife'), () => (P.lnemit === 'build' ? 'Building waves keep going until the oldest is recycled.' : null)], [K('lnevolve'), () => (P.lnfrom === 'flow' ? null : 'Only for Flow field lines.')], [K('lnstop lnstopsync lnstoprate lnstopevery lnstopstag'), () => ((P.lnemit || 'off') !== 'off' || P.lnfrom === 'flow' ? 'Stop & go works on lines that are always full.' : null)], [K('lnbase trmaxsp'), () => (P.lnfrom === 'traced' ? null : 'Only for Traced flow.')], [K('kldist klcone kledge klfall'), () => (P.klmode === 'spot' ? null : 'Only when the key light is a Spotlight.')], [K('fn1where'), () => (['vortex', 'jet'].includes(P.fn1type) ? 'Vortices and jets always sit on the surface.' : null)], [K('fn1wdepth'), () => (['inside', 'outside'].includes(P.fn1where) && !['vortex', 'jet'].includes(P.fn1type) ? null : 'Only when it lives just inside or just outside.')], [K('fn2where'), () => (['vortex', 'jet'].includes(P.fn2type) ? 'Vortices and jets always sit on the surface.' : null)], [K('fn2wdepth'), () => (['inside', 'outside'].includes(P.fn2where) && !['vortex', 'jet'].includes(P.fn2type) ? null : 'Only when it lives just inside or just outside.')], [K('fn3where'), () => (['vortex', 'jet'].includes(P.fn3type) ? 'Vortices and jets always sit on the surface.' : null)], [K('fn3wdepth'), () => (['inside', 'outside'].includes(P.fn3where) && !['vortex', 'jet'].includes(P.fn3type) ? null : 'Only when it lives just inside or just outside.')], [K('fn4where'), () => (['vortex', 'jet'].includes(P.fn4type) ? 'Vortices and jets always sit on the surface.' : null)], [K('fn4wdepth'), () => (['inside', 'outside'].includes(P.fn4where) && !['vortex', 'jet'].includes(P.fn4type) ? null : 'Only when it lives just inside or just outside.')], [K('fn1plane'), () => (['void', 'lens', 'pull'].includes(P.fn1type) ? null : 'Only a Void, a Lens or a Pull can act on the surface.')], [K('fn1gather'), () => (P.fn1type === 'pull' ? null : 'Only a Pull gathers.')], [K('fn1perim fn1pthick fn1pdrift'), () => (P.fn1type === 'pull' && P.fn1gather !== 'centre' ? null : 'Only when a Pull gathers on a shell or a ring.')], [K('fn2plane'), () => (['void', 'lens', 'pull'].includes(P.fn2type) ? null : 'Only a Void, a Lens or a Pull can act on the surface.')], [K('fn2gather'), () => (P.fn2type === 'pull' ? null : 'Only a Pull gathers.')], [K('fn2perim fn2pthick fn2pdrift'), () => (P.fn2type === 'pull' && P.fn2gather !== 'centre' ? null : 'Only when a Pull gathers on a shell or a ring.')], [K('fn3plane'), () => (['void', 'lens', 'pull'].includes(P.fn3type) ? null : 'Only a Void, a Lens or a Pull can act on the surface.')], [K('fn3gather'), () => (P.fn3type === 'pull' ? null : 'Only a Pull gathers.')], [K('fn3perim fn3pthick fn3pdrift'), () => (P.fn3type === 'pull' && P.fn3gather !== 'centre' ? null : 'Only when a Pull gathers on a shell or a ring.')], [K('fn4plane'), () => (['void', 'lens', 'pull'].includes(P.fn4type) ? null : 'Only a Void, a Lens or a Pull can act on the surface.')], [K('fn4gather'), () => (P.fn4type === 'pull' ? null : 'Only a Pull gathers.')], [K('fn4perim fn4pthick fn4pdrift'), () => (P.fn4type === 'pull' && P.fn4gather !== 'centre' ? null : 'Only when a Pull gathers on a shell or a ring.')], [K('lvplane lvmode lvlens'), () => (Math.round(P.lvcount) > 0 || P.lvptr > 0.001 ? (P.lnfrom === 'traced' ? 'Traced flow keeps its voids solid; Lens works with Bent lanes.' : null) : 'There are no voids: raise Voids or Pointer void first.')], [K('lvlens'), () => (P.lvmode === 'lens' ? null : 'Only when the Void kind is Lens.')], [K('lvpush'), () => (P.lvmode === 'lens' && P.lnfrom !== 'traced' ? 'A lens does not push.' : null)], [K('lntideper'), off('lntide', 'Tide')], [K('lnsurgefall'), off('lnsurge', 'Tempo surge')], [K('colride colhvar colbeat colh colsp colpeak colpatch colpatchsize colbright grow growspeed together stream scols'), off('columns', 'Columns')], [K('growspeed together'), off('grow', 'Grow')], [K('colpatchsize'), off('colpatch', 'Clusters')],
      [K('warpsize warpspeed'), off('warp', 'Warp')], [K('brfreq brspeed'), off('breath', 'Swell')], [K('hollowsoft'), off('hollow', 'Hollow core')],
      [K('mbcount'), (s) => (s.sh === 4 ? null : 'Only the Blobs shape uses this.')], [K('vrspin'), (s) => (s.sh === 7 ? null : 'Only the Smoke ring shape uses this.')], [K('dthick'), (s) => (s.sh === 3 ? null : 'Only the Donut shape uses this.')],
      [K('shspeed'), (s) => (s.sh === 4 || s.sh === 7 ? null : 'Only the living shapes, Blobs and Smoke ring, move by themselves.')],
      [K('flpblast flpkind flpirr flpaim flpvary flptaper flpsize flpspread flpthrow flprag flplen flplobes flstir flcurl flrest flturb flturbscale flturbspeed flsolve flprate'), () => (+panel.values.flair > 0.001 || +panel.values.smoke > 0.001 ? null : 'Simulated air and Smoke are both off: raise one first.')], [K('smwisp smwispsize smres smmove smpuff smthick smfade smrise smlift smkey smshadow smamb smg smcol smswell smsharp smbillow smgrid smlife smsoft smcool smold smtintcol smshcol smrimcol smglowcol smlights smbounce smcast smtake smsoot sminner smtint smedge smrim smglow smiri smiriscale smirishift smq smrender'), () => (+panel.values.smoke > 0.001 ? null : 'Smoke is off: raise it first.')],
      [K('flpaim'), () => (+panel.values.flpvary < 1 && +panel.values.flpthrow > 0.001 ? null : 'Needs some Throw, and Aim varies below 100%.')], [K('flpvary'), () => (+panel.values.flpthrow > 0.001 ? null : 'Throw is at 0.')], [K('flptaper'), () => (panel.values.flpkind === 'burst' && +panel.values.flpthrow > 0.001 ? null : 'Only for a thrown puff that blows In a burst.')],
      [K('smres smgrid'), () => (panel.values.smq === 'own' ? null : 'The quality above sets this: pick Own to set it yourself.')], [K('smwispsize'), () => (+panel.values.smwisp > 0.001 ? null : 'Fine wisps is at 0.')], [K('smsoft'), () => (+panel.values.smlife > 59.5 ? 'It has no end: lower Lives first.' : null)], [K('smold'), () => (+panel.values.smcool > 0.001 ? null : 'Ages is at 0: smoke keeps its Fresh colour.')], [K('smiriscale smirishift'), () => (+panel.values.smiri > 0.001 ? null : 'Iridescence is at 0.')], [K('smtintcol'), () => (+panel.values.smtint > 0.001 ? null : 'Depth tint is at 0.')], [K('smrimcol'), () => (+panel.values.smrim > 0.001 ? null : 'Thin edges is at 0.')], [K('smglowcol'), () => (+panel.values.smglow > 0.001 ? null : 'Fresh smoke glows is at 0.')], [K('smshcol'), () => (+panel.values.smamb > 0.001 ? null : 'Ambient is at 0.')],
      [K('smlights'), () => (+panel.values.flcount > 0.5 || +panel.values.coreI > 0.001 || [1, 2, 3, 4].some((j) => panel.values['fn' + j + 'type'] !== 'off' && +panel.values['fn' + j + 'light'] > 0.001) ? null : 'There are no point lights: add floating lights or a core light.')], [K('flturbscale flturbspeed'), () => (+panel.values.flturb > 0.001 ? null : 'Turbulence is at 0.')],
      [K('winddir windpeel windtail windgust'), () => (+panel.values.wind > 0.001 ? ([1, 2, 3].some((q) => q <= NE && eOn(panel.values, q) && panel.values[ek(q, 'efwind')] !== 'off') ? null : 'No emitter feels the wind (Emitter → Feels → Wind).') : 'Wind is off: raise Wind first.')],
       [K('vflare vlift'), off('vheight', 'Height')], 
      
      [K('flplace flmove flspeed flint flreach fldepth flsize flvar flcolmode flflicker fldrift'), off('flcount', 'Lights')], [K('flline fllineglow fllinepull fllinereach fllinew fllnear'), () => (Math.round(P.flcount) + [1, 2, 3, 4].reduce((a, j) => a + (P['fn' + j + 'type'] !== 'off' && P['fn' + j + 'light'] > 0.001 ? Math.round(P['fn' + j + 'copies']) : 0), 0) > 1 ? null : 'Needs two or more point lights: floating lights, or forces carrying a light.')],
      [K('fldepth'), () => (P.flplace === 'inside' || P.flplace === 'mixed' ? null : 'No lights are placed inside the shape.')],
      [K('fllinew'), () => null], [K('fllineglow fllinepull fllinereach fllinew'), () => (P.flline !== 'off' ? null : 'Lines between lights are off.')],
      [K('fllinereach'), () => (Math.abs(P.fllinepull) > 0.001 ? null : 'Line pull is off.')],
      [K('shq'), off('shadow', 'Shadows')],
      [K('shaftlen shaftcut'), (s) => ((P.shafts > 0.001 && s.nL > 0) || P.shaftkey > 0.001 ? null : 'Light shafts are off.')],
      [K('heatcool heatlift heattint heatglow'), () => (P.heat > 0.001 || P.heatpulse > 0.001 ? null : 'Heat is off: raise Warmth from lights or Warmth from pulses first.')],
      [K('fastat'), () => (+P.pcolmode === 5 || P.spdglow > 0.001 || (P.spdiri > 0.001 && P.iri > 0.001) ? null : 'Only Colour by Speed and Speed glow use this.')], [K('spdcast spdCol'), off('spdglow', 'Glow when fast')], [K('spdiri'), off('iri', 'Iridescence')],
      [K('sdens srate slen sshade sglow ssize scols slines slinks swhere'), off('sparkle', 'Sparkle')], [K('slines'), () => (P.slinks === 'no' ? 'Lines are set not to show sparkle.' : null)], [K('irithick iribands irispeed irilight'), off('iri', 'Iridescence')], [K('glintsharp glintspin glintdark'), off('glint', 'Glints')], [K('airdrift airscale airdrag'), off('air', 'Air')],
      [K('fogstart fogend'), () => (P.fog > 0.001 || (P.nlfogmode === 'own' && P.nlfog > 0.001) ? null : 'Fog is off.')], [K('nlfog'), () => (P.nlfogmode === 'own' ? null : 'Links follow the scene\u2019s fog.')],
      [K('focus fband nldof fauto'), () => (P.dof > 0.001 || Math.round(P.lnmotes) > 0 ? null : 'Depth of field is off (Post → Depth of field).')], [K('focus'), () => (P.fauto === 'on' ? 'Focus is set to follow the subject.' : null)],
      [K('bthresh bradius'), off('bloom', 'Bloom')], [K('cafringe'), () => (P.aberr > 0.001 && P.bloom > 0.001 ? null : 'Needs both Lens aberration and Bloom.')],
      [K('lsevery lsrate lsrand lsduty lsdepth lsalt'), () => (P.lstrobe !== 'off' ? null : 'The strobe is off.')], [K('lsevery'), () => (P.lstrobe === 'tempo' ? null : 'Only the Tempo strobe uses this.')], [K('lsrate'), () => (P.lstrobe === 'free' ? null : 'Only the Free strobe uses this.')],
      [K('rimw rimmode rimang rimelev'), off('rim', 'Rim')], [K('rimang rimelev'), () => (P.rimmode === 'own' ? null : 'The rim follows the key light.')], [K('terminator'), off('daynight', 'Day and night')],
      [K('plifrom plicore'), () => (P.pltype === 'impact' ? null : 'Only Impact pulses use this.')], [K('plicore'), () => (P.plifrom === 'core' ? null : 'Only impacts from the core use this.')],
      [K('plevery'), () => (P.plmode === 'beat' ? null : 'Pulses are not set to the beat.')], [K('plrate'), () => (P.plmode === 'random' ? null : 'Pulses are not set to Random.')],
      [K('pldepth pldmode pllift plglow plshock plreach plcrawl plpatches'), () => (P.pltype !== 'impact' ? null : 'Impact pulses do not use this.')], [K('pldmode pllift'), off('pldepth', 'Depth')],
      [K('pltlen pltspan pltsat'), off('pltrail', 'Spectrum trail')],
      [K('shevery'), () => (P.shfire === 'beat' ? null : 'Shockwaves are not set to the beat.')], [K('blastdir'), off('blast', 'Blast on kick')],
      [K('gtype ghold'), () => null],
      [K('bthresh'), () => (P.tone === 'film' ? 'The film glow takes all the light, with no threshold.' : null)],
      [K('fhalthr'), off('fhal', 'Halation')], [K('fstreakthr fstreaklen fstreakang'), off('fstreak', 'Streaks')], [K('fleakang'), off('fleakbase', 'Constant leak')],
      [K('lnfog lnintro'), (s) => (s.ln ? null : 'This only acts on particles riding lines: set this emitter’s Mode to Lines (Emitter).')],
      [K('cmping cmorbit cmelev cmzoom'), off('cmove', 'Scripted move')],
      [K('bw bh bd'), (s) => (s.sh === 2 ? null : 'Only the Box shape has box sizes.')], [K('insize inmove inspeed'), () => (+P.inner > 0 ? null : 'Nothing is inside: pick a Sphere or a Box.')], [K('inspeed'), () => (P.inmove !== 'still' ? null : 'The inner shape is still.')],
      [K('tnlen tnthick'), () => (Math.round(+panel.values.tncount) > 0 ? null : 'Tendrils is off: raise Tendrils first.')],  [K('curspeed curw'), () => (P.currim === 'on' ? null : 'The rim current is off.')],
      [K('currim curspeed curw'), (s) => (P.pin < 0.999 && P.fill < 0.999 && P.lines < 0.999 ? null : 'These act on flowing particles, and there are none: lower Pinned, Inside or On lines.')],
      [K('popact'), () => (P.popb > 0.001 ? (P.fill > 0.001 || (flowing() && +P.shape !== 13) ? null : 'Pinned and drifting particles keep one way of moving: the second kind can act differently inside the shape, or flowing on it and around it.') : 'Raise Second kind first.')],
      [K('fldart fldevery fldturn flease fletime'), () => (P.flmove === 'dart' ? null : 'Only darting lights take off.')], [K('flptilt flpell'), () => (P.flmove === 'orbit' ? null : 'Only orbiting lights have a path to shape.')], [K('flrough'), () => (P.flmove === 'wander' ? null : 'Only wandering lights have a roughness.')], [K('flglide flease fletime flptilt flpell flrough'), off('flcount', 'Lights')], [K('fldevery fldturn'), () => (P.fldart === 'beat' ? null : 'They take off at random.')],
      [K('lnDeep lnMid lnBright lnSpark lncycle lncon lnoff lnjit'), (s) => (s.ln || +P.pcolmode > 0 ? null : 'The gradient colours lines, and particles when Colour by is not One colour.')],
      [K('lstarget'), () => (P.lstrobe !== 'off' ? null : 'The strobe is off.')], [K('flsstag'), () => ((P.flstrobe === 'tempo' || (P.lstrobe === 'tempo' && P.lstarget !== 'key')) && Math.round(P.flcount) > 1 ? null : 'Staggers floating lights on the Tempo strobe: needs two or more lights and the strobe flashing them.')],
      [K('lsduty lsdepth lsalt'), () => (P.lstarget !== 'lights' ? null : 'These shape the main light’s flashes; floating lights flash and die away.')],
      [K('fldart fldevery fldturn flshow'), off('flcount', 'Lights')], [K('fllnear'), () => (P.flline === 'near' ? null : 'Only Nearest lines have a range.')],
      [K('brate'), () => (P.bmode === 'random' ? null : 'Only random strikes have a rate.')], [K('bdepth'), () => (P.bplace !== 'surface' ? null : 'On the surface there is no distance.')],
      [K('bemitr'), off('bemit', 'Light')], [K('breach bafall'), off('bafter', 'Afterglow')],
      [K('emfire emevery emrate emfrom emspeed emspread emgrav emdrag emlife emturb emsize emopac'), off('emcount', 'Particles')], [K('emevery'), () => (P.emfire === 'beat' ? null : 'Only bursts on the beat repeat.')], [K('emrate'), () => (P.emfire === 'random' ? null : 'Only random bursts have a rate.')],
      [K('npsize npop npcolmix nPointCol nmshape nrings npulsec npulsecs npulseo npulseos nlabel nlabeln nlabelsize nlabeloff nlabelop ntrack'), (s) => (s.net ? null : 'Nothing is marked: raise Marks first.')],
      [K('npulsecs'), off('npulsec', 'Core size pulse')], [K('npulseos'), off('npulseo', 'Outer size pulse')],
      [K('nrings'), () => (P.lkmode === 'partners' ? null : 'Hubs come from partner lists: set Network → Join to Partners.')],
      [K('lkmode lkkind lkk lkreach nlpn nmaxlinks nhub nseed nbrcc nbrco nbroo nlinew ndotpx nldepth nlfogmode nlfog nldof nblend ncolmode nhue nhuesp npulse npulseorder npulsesp npulsew npulsesharp nflash nflashprob nflashgain nflashdecay nflashhalo nflashon nsource nsources ngrow ngrowsp ngrowhold ngrowgap ngrowjit nsignal nsigrate nsigsp nsigw nsighalo nlabel nlabeln nlabelsize nlabeloff nlabelop ntrack ntrackn ntrackpick ntrackswap ntrackstyle ntracksize ntracklag ntracklabel ntrackleader ntracktrail ntrackbounds ntrackframe ntrackgrid ntrackscan ntrackop nforce nfrep nfrest nfstr nfgrav'), (s) => (s.net ? null : 'Links join marked particles, and none are marked: raise Marks (Network → Join) first.')],
      [K('lkkind'), () => (P.lkmode === 'kind' ? null : 'Only By kind picks a kind.')], [K('lkk lkreach lkglitch lkglrate'), () => (P.lkmode !== 'partners' ? null : 'Partners are fixed lists; these belong to Nearest and By kind.')], [K('lkglrate'), off('lkglitch', 'Glitch')], [K('nlabelon nlabelcyc'), () => ((P.nlabelanim || 'still') !== 'still' ? null : 'Labels are always on.')], [K('nlabelanim nlabelon nlabelcyc'), () => (P.nlabel !== 'off' ? null : 'Labels are off.')],
      [K('flglowsize'), off('flglow', 'Halo')], [K('immeven immstray'), () => (P.life > 3.0 ? null : 'Only when they live forever: Lifetime at the top.')], [K('immeven'), () => (P.surfmode === 'flow' && +P.shape !== 13 ? null : 'Evenness spreads particles flowing over a shape (smoke keeps its own evenness).')], [K('flfgrip flfstr flffall flfaxis flfbreak flfember flfspin flfdraw flftilt flfaim flftumble flfboost flfspark'), () => (P.flforce !== 'off' ? null : 'The lights carry no force.')], [K('flfgrip'), () => (['void', 'drag', 'rush', 'paint', 'vortex', 'jet'].includes(P.flforce) ? 'This kind of force has no grip: it carves, slows, speeds up or paints, rather than moving things.' : null)], [K('flfspin'), () => (['swirl', 'orbit', 'ring', 'disc', 'twist', 'gravity'].includes(P.flforce) ? null : 'Only forces that turn things spin.')], [K('flfdraw'), () => (['swirl', 'orbit', 'ring', 'disc', 'gravity'].includes(P.flforce) ? null : 'Only forces that turn things draw in while they spin.')], [K('flftilt flfaim flftumble'), () => (['swirl', 'orbit', 'ring', 'disc', 'twist', 'gravity', 'shear'].includes(P.flforce) ? null : 'Only forces with an axis.')], [K('flftilt flfaim'), () => (P.flfaxis === 'fixed' ? null : 'The axis is not set by hand.')], [K('flftumble'), () => (P.flfaxis === 'tumble' ? null : 'The axis is not tumbling.')], [K('flfaxis'), () => (['swirl', 'orbit', 'ring', 'disc', 'twist', 'gravity', 'shear'].includes(P.flforce) ? null : 'Only Swirl, Orbit, Ring, Disc, Twist, Gravity and Shear have an axis.')], [K('pinvol pinspread'), () => (P.pin > 0.001 ? null : 'Nothing is pinned: set this emitter’s Mode to Pinned (Emitter).')], [K('pinspread'), off('pinvol', 'Pinned depth')], [K('fnvheight fnvflare fnvlift  fnvspin'), () => (FT().includes('vortex') ? null : 'No force is a Vortex.')], [K('fnvflare fnvlift'), off('fnvheight', 'Height')], [K('fnjreach'), () => (FT().includes('jet') ? null : 'No force is a Jet.')],
      [K('fn1gather fn1perim fn1pthick fn1pdrift fn1where fn1wdepth fn1plane fn1grip fn1str fn1size fn1fall fn1axis fn1spin fn1draw fn1tilt fn1aim fn1tumble fn1glide fn1ease fn1etime fn1ptilt fn1pell fn1rough fn1move fn1speed fn1range fn1copies fn1kick fn1dart fn1devery fn1dturn fn1vary fn1breakup fn1flicker fn1strobe fn1severy fn1srate fn1slen fn1stagger fn1disc fn1glow fn1glowsize fn1light fn1ember fn1boost fn1spark fn1col'), () => (P.fn1type !== 'off' ? null : 'This force is off.')], [K('fn1grip'), () => (['void', 'drag', 'rush', 'paint', 'vortex', 'jet'].includes(P.fn1type) ? 'This kind of force has no grip: it carves, slows, speeds up or paints, rather than moving things.' : null)], [K('fn1spin'), () => (['swirl', 'orbit', 'ring', 'disc', 'twist', 'gravity', 'vortex', 'grab'].includes(P.fn1type) ? null : 'Only forces that turn things spin.')], [K('fn1draw'), () => (['swirl', 'orbit', 'ring', 'disc', 'gravity', 'vortex', 'grab'].includes(P.fn1type) ? null : 'Only forces that turn things draw in while they spin.')], [K('fn1tilt fn1aim fn1tumble'), () => (['swirl', 'orbit', 'ring', 'disc', 'twist', 'gravity', 'shear', 'grab'].includes(P.fn1type) || (P.fn1type === 'pull' && P.fn1gather === 'ring') ? null : 'Only forces with an axis.')], [K('fn1tilt fn1aim'), () => (P.fn1axis === 'fixed' ? null : 'The axis is not set by hand.')], [K('fn1tumble'), () => (P.fn1axis === 'tumble' ? null : 'The axis is not tumbling.')], [K('fn1ease fn1etime'), () => (P.fn1move === 'beat' || P.fn1move === 'dart' ? null : 'Only jumps on the beat and darts ease to a new spot.')], [K('fn1ptilt'), () => (['orbit', 'figure8', 'sweep'].includes(P.fn1move) || (P.fn1move === 'still' && P.fn1copies > 1) ? null : 'Only orbits, figure eights, sweeps and rings of still copies have a path to tilt.')], [K('fn1pell'), () => (['orbit', 'figure8'].includes(P.fn1move) || (P.fn1move === 'still' && P.fn1copies > 1) ? null : 'Only orbits and figure eights can be squashed.')], [K('fn1rough'), () => (P.fn1move === 'wander' ? null : 'Only Wander has a roughness.')], [K('fn1glide'), () => (P.fn1move === 'still' && P.fn1copies < 2 ? 'It is still.' : null)], [K('fn1axis'), () => (['swirl', 'orbit', 'ring', 'disc', 'twist', 'gravity', 'shear', 'grab'].includes(P.fn1type) ? null : 'Only Swirl, Orbit, Ring, Disc, Twist, Gravity, Shear and Grab have an axis.')], [K('fn1fall fn1breakup'), () => (['vortex', 'jet'].includes(P.fn1type) ? 'Vortices and jets have their own shape.' : null)], [K('fn1range'), () => (['vortex', 'jet'].includes(P.fn1type) || ['lights', 'poles', 'still'].includes(P.fn1move) && !(P.fn1move === 'still' && P.fn1copies > 1) ? 'It does not travel through the volume.' : null)], [K('fn1speed'), () => (['still', 'lights', 'poles'].includes(P.fn1move) || P.fn1move === 'dart' && P.fn1dart === 'beat' ? 'It does not move by itself.' : null)], [K('fn1dart fn1devery fn1dturn'), () => (P.fn1move === 'dart' ? null : 'Only the Dart motion uses this.')], [K('fn1devery'), () => (P.fn1dart === 'beat' ? null : 'Only darting on the beat uses this.')], [K('fn1dturn'), () => (P.fn1dart === 'beat' && P.fn1copies > 1 ? null : 'Needs copies darting on the beat.')], [K('fn1severy fn1stagger'), () => (P.fn1strobe === 'tempo' ? null : 'Only the beat strobe uses this.')], [K('fn1srate'), () => (P.fn1strobe === 'free' ? null : 'Only the random strobe uses this.')], [K('fn1slen'), () => (P.fn1strobe !== 'off' ? null : 'The strobe is off.')], [K('fn1vary fn1stagger'), () => (P.fn1copies > 1 ? null : 'Needs two or more copies.')], [K('fn1disc fn1glow fn1glowsize'), () => (P.fn1light > 0.001 ? null : 'It carries no light.')], [K('fn1glowsize'), off('fn1glow', 'Halo')], [K('fn1col'), () => (P.fn1light > 0.001 || P.fnshow === 'on' || P.fn1type === 'paint' ? null : 'Colours its light, its marker and its paint; none is on.')],
      [K('fn2gather fn2perim fn2pthick fn2pdrift fn2where fn2wdepth fn2plane fn2grip fn2str fn2size fn2fall fn2axis fn2spin fn2draw fn2tilt fn2aim fn2tumble fn2glide fn2ease fn2etime fn2ptilt fn2pell fn2rough fn2move fn2speed fn2range fn2copies fn2kick fn2dart fn2devery fn2dturn fn2vary fn2breakup fn2flicker fn2strobe fn2severy fn2srate fn2slen fn2stagger fn2disc fn2glow fn2glowsize fn2light fn2ember fn2boost fn2spark fn2col'), () => (P.fn2type !== 'off' ? null : 'This force is off.')], [K('fn2grip'), () => (['void', 'drag', 'rush', 'paint', 'vortex', 'jet'].includes(P.fn2type) ? 'This kind of force has no grip: it carves, slows, speeds up or paints, rather than moving things.' : null)], [K('fn2spin'), () => (['swirl', 'orbit', 'ring', 'disc', 'twist', 'gravity', 'vortex', 'grab'].includes(P.fn2type) ? null : 'Only forces that turn things spin.')], [K('fn2draw'), () => (['swirl', 'orbit', 'ring', 'disc', 'gravity', 'vortex', 'grab'].includes(P.fn2type) ? null : 'Only forces that turn things draw in while they spin.')], [K('fn2tilt fn2aim fn2tumble'), () => (['swirl', 'orbit', 'ring', 'disc', 'twist', 'gravity', 'shear', 'grab'].includes(P.fn2type) || (P.fn2type === 'pull' && P.fn2gather === 'ring') ? null : 'Only forces with an axis.')], [K('fn2tilt fn2aim'), () => (P.fn2axis === 'fixed' ? null : 'The axis is not set by hand.')], [K('fn2tumble'), () => (P.fn2axis === 'tumble' ? null : 'The axis is not tumbling.')], [K('fn2ease fn2etime'), () => (P.fn2move === 'beat' || P.fn2move === 'dart' ? null : 'Only jumps on the beat and darts ease to a new spot.')], [K('fn2ptilt'), () => (['orbit', 'figure8', 'sweep'].includes(P.fn2move) || (P.fn2move === 'still' && P.fn2copies > 1) ? null : 'Only orbits, figure eights, sweeps and rings of still copies have a path to tilt.')], [K('fn2pell'), () => (['orbit', 'figure8'].includes(P.fn2move) || (P.fn2move === 'still' && P.fn2copies > 1) ? null : 'Only orbits and figure eights can be squashed.')], [K('fn2rough'), () => (P.fn2move === 'wander' ? null : 'Only Wander has a roughness.')], [K('fn2glide'), () => (P.fn2move === 'still' && P.fn2copies < 2 ? 'It is still.' : null)], [K('fn2axis'), () => (['swirl', 'orbit', 'ring', 'disc', 'twist', 'gravity', 'shear', 'grab'].includes(P.fn2type) ? null : 'Only Swirl, Orbit, Ring, Disc, Twist, Gravity, Shear and Grab have an axis.')], [K('fn2fall fn2breakup'), () => (['vortex', 'jet'].includes(P.fn2type) ? 'Vortices and jets have their own shape.' : null)], [K('fn2range'), () => (['vortex', 'jet'].includes(P.fn2type) || ['lights', 'poles', 'still'].includes(P.fn2move) && !(P.fn2move === 'still' && P.fn2copies > 1) ? 'It does not travel through the volume.' : null)], [K('fn2speed'), () => (['still', 'lights', 'poles'].includes(P.fn2move) || P.fn2move === 'dart' && P.fn2dart === 'beat' ? 'It does not move by itself.' : null)], [K('fn2dart fn2devery fn2dturn'), () => (P.fn2move === 'dart' ? null : 'Only the Dart motion uses this.')], [K('fn2devery'), () => (P.fn2dart === 'beat' ? null : 'Only darting on the beat uses this.')], [K('fn2dturn'), () => (P.fn2dart === 'beat' && P.fn2copies > 1 ? null : 'Needs copies darting on the beat.')], [K('fn2severy fn2stagger'), () => (P.fn2strobe === 'tempo' ? null : 'Only the beat strobe uses this.')], [K('fn2srate'), () => (P.fn2strobe === 'free' ? null : 'Only the random strobe uses this.')], [K('fn2slen'), () => (P.fn2strobe !== 'off' ? null : 'The strobe is off.')], [K('fn2vary fn2stagger'), () => (P.fn2copies > 1 ? null : 'Needs two or more copies.')], [K('fn2disc fn2glow fn2glowsize'), () => (P.fn2light > 0.001 ? null : 'It carries no light.')], [K('fn2glowsize'), off('fn2glow', 'Halo')], [K('fn2col'), () => (P.fn2light > 0.001 || P.fnshow === 'on' || P.fn2type === 'paint' ? null : 'Colours its light, its marker and its paint; none is on.')],
      [K('fn3gather fn3perim fn3pthick fn3pdrift fn3where fn3wdepth fn3plane fn3grip fn3str fn3size fn3fall fn3axis fn3spin fn3draw fn3tilt fn3aim fn3tumble fn3glide fn3ease fn3etime fn3ptilt fn3pell fn3rough fn3move fn3speed fn3range fn3copies fn3kick fn3dart fn3devery fn3dturn fn3vary fn3breakup fn3flicker fn3strobe fn3severy fn3srate fn3slen fn3stagger fn3disc fn3glow fn3glowsize fn3light fn3ember fn3boost fn3spark fn3col'), () => (P.fn3type !== 'off' ? null : 'This force is off.')], [K('fn3grip'), () => (['void', 'drag', 'rush', 'paint', 'vortex', 'jet'].includes(P.fn3type) ? 'This kind of force has no grip: it carves, slows, speeds up or paints, rather than moving things.' : null)], [K('fn3spin'), () => (['swirl', 'orbit', 'ring', 'disc', 'twist', 'gravity', 'vortex', 'grab'].includes(P.fn3type) ? null : 'Only forces that turn things spin.')], [K('fn3draw'), () => (['swirl', 'orbit', 'ring', 'disc', 'gravity', 'vortex', 'grab'].includes(P.fn3type) ? null : 'Only forces that turn things draw in while they spin.')], [K('fn3tilt fn3aim fn3tumble'), () => (['swirl', 'orbit', 'ring', 'disc', 'twist', 'gravity', 'shear', 'grab'].includes(P.fn3type) || (P.fn3type === 'pull' && P.fn3gather === 'ring') ? null : 'Only forces with an axis.')], [K('fn3tilt fn3aim'), () => (P.fn3axis === 'fixed' ? null : 'The axis is not set by hand.')], [K('fn3tumble'), () => (P.fn3axis === 'tumble' ? null : 'The axis is not tumbling.')], [K('fn3ease fn3etime'), () => (P.fn3move === 'beat' || P.fn3move === 'dart' ? null : 'Only jumps on the beat and darts ease to a new spot.')], [K('fn3ptilt'), () => (['orbit', 'figure8', 'sweep'].includes(P.fn3move) || (P.fn3move === 'still' && P.fn3copies > 1) ? null : 'Only orbits, figure eights, sweeps and rings of still copies have a path to tilt.')], [K('fn3pell'), () => (['orbit', 'figure8'].includes(P.fn3move) || (P.fn3move === 'still' && P.fn3copies > 1) ? null : 'Only orbits and figure eights can be squashed.')], [K('fn3rough'), () => (P.fn3move === 'wander' ? null : 'Only Wander has a roughness.')], [K('fn3glide'), () => (P.fn3move === 'still' && P.fn3copies < 2 ? 'It is still.' : null)], [K('fn3axis'), () => (['swirl', 'orbit', 'ring', 'disc', 'twist', 'gravity', 'shear', 'grab'].includes(P.fn3type) ? null : 'Only Swirl, Orbit, Ring, Disc, Twist, Gravity, Shear and Grab have an axis.')], [K('fn3fall fn3breakup'), () => (['vortex', 'jet'].includes(P.fn3type) ? 'Vortices and jets have their own shape.' : null)], [K('fn3range'), () => (['vortex', 'jet'].includes(P.fn3type) || ['lights', 'poles', 'still'].includes(P.fn3move) && !(P.fn3move === 'still' && P.fn3copies > 1) ? 'It does not travel through the volume.' : null)], [K('fn3speed'), () => (['still', 'lights', 'poles'].includes(P.fn3move) || P.fn3move === 'dart' && P.fn3dart === 'beat' ? 'It does not move by itself.' : null)], [K('fn3dart fn3devery fn3dturn'), () => (P.fn3move === 'dart' ? null : 'Only the Dart motion uses this.')], [K('fn3devery'), () => (P.fn3dart === 'beat' ? null : 'Only darting on the beat uses this.')], [K('fn3dturn'), () => (P.fn3dart === 'beat' && P.fn3copies > 1 ? null : 'Needs copies darting on the beat.')], [K('fn3severy fn3stagger'), () => (P.fn3strobe === 'tempo' ? null : 'Only the beat strobe uses this.')], [K('fn3srate'), () => (P.fn3strobe === 'free' ? null : 'Only the random strobe uses this.')], [K('fn3slen'), () => (P.fn3strobe !== 'off' ? null : 'The strobe is off.')], [K('fn3vary fn3stagger'), () => (P.fn3copies > 1 ? null : 'Needs two or more copies.')], [K('fn3disc fn3glow fn3glowsize'), () => (P.fn3light > 0.001 ? null : 'It carries no light.')], [K('fn3glowsize'), off('fn3glow', 'Halo')], [K('fn3col'), () => (P.fn3light > 0.001 || P.fnshow === 'on' || P.fn3type === 'paint' ? null : 'Colours its light, its marker and its paint; none is on.')],
      [K('fn4gather fn4perim fn4pthick fn4pdrift fn4where fn4wdepth fn4plane fn4grip fn4str fn4size fn4fall fn4axis fn4spin fn4draw fn4tilt fn4aim fn4tumble fn4glide fn4ease fn4etime fn4ptilt fn4pell fn4rough fn4move fn4speed fn4range fn4copies fn4kick fn4dart fn4devery fn4dturn fn4vary fn4breakup fn4flicker fn4strobe fn4severy fn4srate fn4slen fn4stagger fn4disc fn4glow fn4glowsize fn4light fn4ember fn4boost fn4spark fn4col'), () => (P.fn4type !== 'off' ? null : 'This force is off.')], [K('fn4grip'), () => (['void', 'drag', 'rush', 'paint', 'vortex', 'jet'].includes(P.fn4type) ? 'This kind of force has no grip: it carves, slows, speeds up or paints, rather than moving things.' : null)], [K('fn4spin'), () => (['swirl', 'orbit', 'ring', 'disc', 'twist', 'gravity', 'vortex', 'grab'].includes(P.fn4type) ? null : 'Only forces that turn things spin.')], [K('fn4draw'), () => (['swirl', 'orbit', 'ring', 'disc', 'gravity', 'vortex', 'grab'].includes(P.fn4type) ? null : 'Only forces that turn things draw in while they spin.')], [K('fn4tilt fn4aim fn4tumble'), () => (['swirl', 'orbit', 'ring', 'disc', 'twist', 'gravity', 'shear', 'grab'].includes(P.fn4type) || (P.fn4type === 'pull' && P.fn4gather === 'ring') ? null : 'Only forces with an axis.')], [K('fn4tilt fn4aim'), () => (P.fn4axis === 'fixed' ? null : 'The axis is not set by hand.')], [K('fn4tumble'), () => (P.fn4axis === 'tumble' ? null : 'The axis is not tumbling.')], [K('fn4ease fn4etime'), () => (P.fn4move === 'beat' || P.fn4move === 'dart' ? null : 'Only jumps on the beat and darts ease to a new spot.')], [K('fn4ptilt'), () => (['orbit', 'figure8', 'sweep'].includes(P.fn4move) || (P.fn4move === 'still' && P.fn4copies > 1) ? null : 'Only orbits, figure eights, sweeps and rings of still copies have a path to tilt.')], [K('fn4pell'), () => (['orbit', 'figure8'].includes(P.fn4move) || (P.fn4move === 'still' && P.fn4copies > 1) ? null : 'Only orbits and figure eights can be squashed.')], [K('fn4rough'), () => (P.fn4move === 'wander' ? null : 'Only Wander has a roughness.')], [K('fn4glide'), () => (P.fn4move === 'still' && P.fn4copies < 2 ? 'It is still.' : null)], [K('fn4axis'), () => (['swirl', 'orbit', 'ring', 'disc', 'twist', 'gravity', 'shear', 'grab'].includes(P.fn4type) ? null : 'Only Swirl, Orbit, Ring, Disc, Twist, Gravity, Shear and Grab have an axis.')], [K('fn4fall fn4breakup'), () => (['vortex', 'jet'].includes(P.fn4type) ? 'Vortices and jets have their own shape.' : null)], [K('fn4range'), () => (['vortex', 'jet'].includes(P.fn4type) || ['lights', 'poles', 'still'].includes(P.fn4move) && !(P.fn4move === 'still' && P.fn4copies > 1) ? 'It does not travel through the volume.' : null)], [K('fn4speed'), () => (['still', 'lights', 'poles'].includes(P.fn4move) || P.fn4move === 'dart' && P.fn4dart === 'beat' ? 'It does not move by itself.' : null)], [K('fn4dart fn4devery fn4dturn'), () => (P.fn4move === 'dart' ? null : 'Only the Dart motion uses this.')], [K('fn4devery'), () => (P.fn4dart === 'beat' ? null : 'Only darting on the beat uses this.')], [K('fn4dturn'), () => (P.fn4dart === 'beat' && P.fn4copies > 1 ? null : 'Needs copies darting on the beat.')], [K('fn4severy fn4stagger'), () => (P.fn4strobe === 'tempo' ? null : 'Only the beat strobe uses this.')], [K('fn4srate'), () => (P.fn4strobe === 'free' ? null : 'Only the random strobe uses this.')], [K('fn4slen'), () => (P.fn4strobe !== 'off' ? null : 'The strobe is off.')], [K('fn4vary fn4stagger'), () => (P.fn4copies > 1 ? null : 'Needs two or more copies.')], [K('fn4disc fn4glow fn4glowsize'), () => (P.fn4light > 0.001 ? null : 'It carries no light.')], [K('fn4glowsize'), off('fn4glow', 'Halo')], [K('fn4col'), () => (P.fn4light > 0.001 || P.fnshow === 'on' || P.fn4type === 'paint' ? null : 'Colours its light, its marker and its paint; none is on.')],
      [K('fnpaintfade fnpaintglow'), () => (FT().includes('paint') || P.flforce === 'paint' ? null : 'No force paints.')], [K('scatg'), off('scatter', 'Backlit glow')], [K('bokeh'), off('dof', 'Depth of field')], [K('bokblades bokrim bokrot'), () => (P.dof > 0.001 && P.bokeh === 'on' ? null : 'Needs depth of field and Lens aperture.')], [K('airg airkey'), () => (P.airhaze > 0.001 || P.airdust > 0.001 ? null : 'There is no haze or dust to light.')], [K('adaptsp'), off('adapt', 'Eye adaptation')], [K('tonecurve'), () => (P.tone === 'digital' ? null : 'Film has its own curve.')], [K('lsize'), () => (P.lgshadow > 0.001 ? null : 'Light size softens cloud shadows, which are off.')], [K('skyCol groundCol'), off('skyamt', 'Sky light')], [K('coreK coreCol corereach corehot coreglow coresize corepulse coreevery corekick coreflick'), () => (P.coreI > 0.001 ? null : 'The core light is off.')], [K('corex corey corez'), () => (P.coreI > 0.001 || (P.embers > 0.001 && P.embwhere === 'core') ? null : 'The core light is off and no embers burn round it.')], [K('coresize'), off('coreglow', 'Visible core')], [K('embglow embwhere embregion embsoft embpatch embpsize embdrift embflick embflsp embcast embreach embkick embHot embCool'), off('embers', 'Embers')], [K('embregion embsoft'), () => (P.embwhere === 'core' ? null : 'Only Round the core uses a region.')], [K('embpsize embdrift'), off('embpatch', 'Patches')], [K('embflsp'), off('embflick', 'Flicker')], [K('embreach'), off('embcast', 'Light they cast')], [K('coreevery'), off('corepulse', 'Throb')], [K('klensshape klenslen'), () => (Math.abs(P.klens) > 0.005 ? null : 'Lens punch is off.')], [K('frefrrad frefrdisp'), () => (Math.abs(P.frefr) > 0.005 || Math.abs(P.krefr) > 0.005 ? null : 'Refraction is off and kicks do not swell it.')], [K('flsevery flsrate flsrand flslen'), () => (P.flstrobe !== 'off' ? null : 'The light strobe is off.')], [K('flsevery'), () => (P.flstrobe === 'tempo' ? null : 'Only the beat strobe uses this.')], [K('flsrate'), () => (P.flstrobe === 'free' ? null : 'Only the random strobe uses this.')],
      [K('nlpn nhub nseed ncbridge nmaxlinks nlinkmode nreach nsource nsources ngrow ngrowsp ngrowhold ngrowgap ngrowjit nsignal nsigrate nsigsp nsigw nsighalo nforce nfrep nfrest nfstr nfgrav'), () => (P.lkmode === 'partners' ? null : 'This works on fixed partner lists: set Join to Partners.')],
      [K('nfrep nfrest nfstr nfgrav'), () => (P.nforce === 'on' ? null : 'The force layout is off.')],
      [K('ncluslay ncspread ncorbit'), () => (Math.round(P.nclusters) > 1 ? null : 'There is only one cluster.')], [K('ncbridge'), () => (Math.round(P.nclusters) > 1 ? null : 'There is only one cluster (Population → Clusters).')],
      [K('npmorder npmcycle npmgap npmfade npmfly'), () => (P.npmode === 'on' ? null : 'Lifecycle is off.')],
      [K('noffscreen noffmargin nlayouter'), () => (P.nouter > 0.001 ? null : 'Only when this emitter lives Around it (Emitter → Where).')], [K('noffscreen noffmargin'), () => (P.npmode === 'on' ? 'Lifecycle is on: holding the outer layer off-screen would fight its deaths and returns.' : null)], [K('noffmargin'), () => (P.noffscreen === 'on' ? null : 'Off-screen is off.')],
      [K('nlaycore nlayouter nlaydiv'), (s) => (s.pinned ? null : 'Arrangements place pinned particles: raise Pinned first.')],
      [K('nlaydiv'), () => ([2, 3, 5].includes(+P.nlaycore) || [2, 3, 5].includes(+P.nlayouter) ? null : 'Only the rings, meridians and spiral patterns are counted.')],
      [K('pstr prad preach'), () => (+P.pmode > 0 || P.lvptr > 0.001 ? null : 'The hover tool is off.')],
      [K('nomin nomax noshape ocount'), () => (P.omode !== 'off' ? null : 'Only when this emitter lives Around it (Emitter → Where).')],  [K('icount pinspread'), () => (P.imode !== 'off' ? null : 'Nothing lives inside.')], [K('pinspread'), () => (P.imode === 'pinned' ? null : 'Only a pinned inside is spread.')], [K('ccount'), () => (P.incoat !== 'none' && +P.inner > 0 ? null : 'The inner shape has no coat.')], [K('depth'), () => (P.lmode === 'flowing' || P.lmode === 'smoke' || P.lmode === 'swarm' ? null : 'Depth is for a shape that flows, smokes or swarms.')], [K('nbrco nbroo'), () => null]   /* [across 2026-12-15] ruled above, by emitters */, [K('nreach'), () => (P.nlinkmode !== 'fixed' ? null : 'Links are set to show always.')],
      [K('npulseorder npulsesp npulsew npulsesharp'), off('npulse', 'Waves')], [K('nflashprob nflashgain nflashdecay nflashhalo nflashon nflashair nflashairr'), off('nflash', 'Flash rate')], [K('nflashairr'), off('nflashair', 'Light the haze')], [K('nflashair nflashairr'), () => (P.airhaze > 0.001 ? null : 'There is no haze to light: raise Haze (Light → Atmosphere) first.')],
      [K('ngrowsp ngrowhold ngrowgap ngrowjit'), () => (P.ngrow !== 'off' ? null : 'Growth is off.')], [K('nsigrate nsigsp nsigw nsighalo'), off('nsignal', 'Signal')],
      [K('nsource nsources'), () => (P.ngrow !== 'off' || P.nsignal > 0.001 ? null : 'Only Growth and Signal start from a source, and both are off.')],
      [K('nlabeln nlabelsize nlabeloff nlabelop'), () => (P.nlabel !== 'off' ? null : 'Labels are off.')], [K('nlabeln'), () => null],
      [K('ntrackn ntrackpick ntrackswap ntrackstyle ntracksize ntracklag ntracklabel ntrackleader ntracktrail ntrackbounds ntrackframe ntrackgrid ntrackscan ntrackop'), () => (P.ntrack === 'on' ? null : 'Tracking is off.')],
      [K('ntrackleader'), () => (P.ntracklabel !== 'none' ? null : 'There is no readout to lead to.')],
      [K('hue nhue'), () => null], [K('seqglide'), () => (seq.steps.length > 1 ? null : 'The sequencer needs at least two steps.')],
      [K('sshade'), () => null], [K('formsh wrap shadow'), () => null],
    ];
    const rowsEl = {}; panel.element.querySelectorAll('.ctl-row[data-k]').forEach((r) => { rowsEl[r.dataset.k] = r; });
    let lastSig = '';
    return () => {
      popShow(); quickShow();
      const why = {}, V = panel.values;
      const votes = {}, anyOn = [1, 2, 3, 4].some((q) => q <= NE && eOn(V, q)); let voters = 0;   // [separate emitters 2026-12-19] a control every emitter shares (forces, light, events, post) hides only when no emitter that is on has a use for it
      for (let e = 1; e <= NE; e++) {                 // each emitter's controls answer to its own settings
        P = deriveE(V, e); const s = st(), on = eOn(V, e), wh = P.ewhere;
        const put = (k, m) => { const key = e === 1 ? k : EK.has(k) ? ek(e, k) : null; if (key && !(key in why)) why[key] = m; };
        if (!on) { EK.forEach((k) => { if (k !== 'eon') put(k, 'This emitter is off.'); }); if (e > 1) continue; }
        if (e === 1) ['epar', 'erel', 'ewall', 'eform', 'escale', 'eorad', 'eospd', 'eotilt', 'eophase'].forEach((k) => put(k, 'Emitter 1 has no parent.'));
        { const par = parentOf(V, e), rel = V[ek(e, 'erel')];
          if (!par) ['erel', 'ewall', 'eform', 'escale', 'eorad', 'eospd', 'eotilt', 'eophase'].forEach((k) => put(k, +V[ek(e, 'epar')] ? 'That parent would make a loop.' : 'It has no parent.'));
          if (rel !== 'orbit') ['eorad', 'eospd', 'eotilt', 'eophase'].forEach((k) => put(k, 'Only when it orbits its parent.'));
          else put('ewall', 'An orbiting emitter has no wall.');
          if (V[ek(e, 'eform')] !== 'parent') put('escale', 'Only when it takes the parent’s shape.');
          else FORMK.forEach((k) => put(k, 'It takes its parent’s shape (Parent → Shape).')); }
        if (wh !== 'shell') ['noshape', 'nomin', 'nomax', 'noffscreen', 'noffmargin'].forEach((k) => put(k, 'Only when it lives Around it.'));
        if (!(wh === 'inside' && V[ek(e, 'lmode')] === 'pinned')) put('pinspread', 'Only pinned particles Inside it are spread.');
        if (wh === 'inside') put('depth', 'Inside it they fill the whole volume.');
        if (V[ek(e, 'lmode')] !== 'emit') ['femspeed', 'femspread', 'femlife', 'femlifevar', 'femfade', 'femfadein', 'femgrav', 'femdrag', 'femturb', 'femscale', 'fempuff', 'fempuffrate'].forEach((k) => put(k, 'Only when its Mode is Emit.'));
        else ['ewhere', 'depth'].forEach((k) => put(k, 'Emitted particles are born on its surface.'));
        { const shp = +V[ek(e, 'shape')], veil = +V[ek(e, 'cldveil')] > 0.001, sc = +V[ek(e, 'solcount')] || 0;   // II: the Cloud, solids, the shield
          if (shp !== 13) { ['cldw', 'cldh', 'cldd', 'clddeep', 'clddeepsz'].forEach((k) => put(k, 'Only for Shape → Cloud.'));
            if (!veil) ['cldsharp', 'cldscale', 'cldwarp', 'cldfloor', 'cldseed'].forEach((k) => put(k, 'Only for Shape → Cloud, or with Veils on the shape.')); }
          else put('cldveil', 'The Cloud is all veils already.');
          if (!(+V[ek(e, 'clddeep')] > 0.001)) put('clddeepsz', 'Deep field is off.');
          if (sc < 1) ['solshape', 'solmat', 'solsize', 'solbig', 'solspread', 'solinside', 'solspring', 'solgrip', 'solweight', 'solmove', 'solmspeed', 'solmrange', 'solfollow', 'solspin', 'solgloss', 'solrefl', 'solglow', 'solgshare', 'solgrate', 'solglen', 'solgcast', 'solCol', 'solgCol'].forEach((k) => put(k, 'Solids are off: raise Solids first.'));
          else { if (shp === 13) ['solspread', 'solinside'].forEach((k) => put(k, 'In the Cloud they live among the veils.'));
            if (!(+V[ek(e, 'air')] > 0.001)) put('solgrip', 'Air is off (Weight & air).');
            { const mv = V[ek(e, 'solmove')] || 'home';
              if (mv === 'home') ['solmspeed', 'solmrange', 'solfollow'].forEach((k) => put(k, 'They stay home: pick how they move first.'));
              if (mv === 'flow') { put('solmrange', 'Riding the flow, they go where it takes them.'); put('solspring', 'Riding the flow, they have no place to return to.'); }
              else put('solfollow', 'Only when they ride the flow.'); }
            if (!(+V[ek(e, 'solglow')] > 0.001)) ['solgshare', 'solgrate', 'solglen', 'solgcast', 'solgCol'].forEach((k) => put(k, 'Glow is off.')); }
          if (e > 1) ['slines', 'slinks'].forEach((k) => put(k, 'Shared by the scene: set in Emitter 1.'));
          if (e === 1) { const shOn = +V.pmode === 6 || [1, 2, 3, 4].some((j) => V['fn' + j + 'type'] === 'part') || V.flforce === 'part' || [1, 2, 3, 4].some((j) => !['off', 'part', 'vortex', 'jet', undefined].includes(V['fn' + j + 'type']) && +V['fn' + j + 'shield'] > 0.001) || (Math.round(V.flcount) > 0 && +V.flshield > 0.001 && V.flforce !== 'part');
            if (!shOn) ['shfirm', 'shcush', 'shcore', 'shswirl', 'shreach', 'shwake', 'shember', 'shglow'].forEach((k) => put(k, 'Only for the Shield hover tool, a Part force, or a force or light with a Shield.'));
            else { if (!(+V.shember > 0.001)) put('shglow', 'Embers are off.'); if (!(+V.shswirl > 0.001)) put('shreach', 'Swirl is off.'); }
            if (!(+V.coreI > 0.001)) put('corefollow', 'The core light is off.'); } }
        { const counts = on || !anyOn; if (counts) voters++;
          for (const [keys, test] of R) { const m = test(s); if (m) for (const k of keys) { if (EK.has(k)) put(k, m); else if (counts && !(k in why)) { const v = votes[k] || (votes[k] = { n: 0, m, by: 0 }); if (v.by !== e) { v.by = e; v.n++; } } } } }
      }
      for (const k in votes) if (votes[k].n >= voters && !(k in why)) why[k] = votes[k].m;
      { const live = [1, 2, 3].filter((e) => e <= NE && eOn(V, e)).map((e) => deriveE(V, e));
        const feels = (Q) => +Q.shape === 13 || Q.pin > 0.001 || Q.lines > 0.001 || (Q.nouter > 0.001 && Q.noparts === 'pinned')
          || (Q.pin < 0.999 && Q.fill < 0.999 && Q.lines < 0.999 && (Q.surfmode === 'flow' || (Q.nouter > 0.001 && Q.outmode === 'flow')));
        if (!live.some(feels)) ['wind', 'winddir', 'windpeel', 'windtail', 'windgust'].forEach((k) => { if (!(k in why)) why[k] = 'Nothing here feels the wind: it blows on flowing, pinned and line particles and through the Cloud, not on smoke, swarms or particles living inside.'; });
        const gw = deriveE(V, +V.growon || 1);
        if (+gw.shape === 13) ['spike', 'spikestyle', 'spikedens', 'spikesharp', 'spikescatter', 'spikepatch', 'spikepsize', 'spikevar', 'spikesizev', 'spiketilt', 'spikecover', 'spikelean', 'spikedir', 'spikemotion', 'spikepulse', 'spikerate', 'spikespeed', 'spikedrift', 'spikemag', 'spikeglow', 'tncount', 'tnlen', 'tnthick'].forEach((k) => { if (!(k in why)) why[k] = 'The emitter they grow on is a Cloud, which has no surface to grow from.'; }); }
      P = deriveE(V, 1);
      const sig = Object.keys(why).map((k) => k + why[k].length).join(',');
      if (sig === lastSig) return; lastSig = sig;
      for (const k in rowsEl) { const r = rowsEl[k], m = why[k];
        r.classList.toggle('is-moot', !!m);
        if (m) r.title = 'No effect right now. ' + m; else r.removeAttribute('title'); }
      for (let e = 1; e <= NE; e++) panel.options(ek(e, 'lmode'), isCloudE(panel.values, e) ? MODES_CLOUD : MODES_ALL);   // [cloud 2026-12-15] a Cloud only offers the Modes that differ there
      WHY.map = why; panel.refresh();               // the kit hides them, with their section words and groups
    };
  })();
  let mootAt = 0, mootQ = 0;
  /* [controls pass] inside a shape there is no surface to flow over or comb lines across: such particles drift as smoke
     (the engine always treated them so). The Mode now says so, so the panel shows what is really running.
     [cloud 2026-12-15] a Cloud has no surface at all: its particles either drift through it (whatever Flowing, Smoke, Swarm, Lines
     or Emit was picked) or hold their place, and Where means nothing. So there the Mode is only Drifting or Pinned. */
  function fixMode(e) {
    const V = panel.values, m = V[ek(e, 'lmode')];
    if (isCloudE(V, e)) {
      if (V[ek(e, 'ewhere')] !== 'surface') panel.set(ek(e, 'ewhere'), 'surface');
      if (m !== 'pinned' && m !== 'flowing') { panel.set(ek(e, 'lmode'), 'flowing'); panel.status('In a Cloud, particles drift or hold their place'); }
    }
    else if (V[ek(e, 'ewhere')] === 'inside' && (m === 'flowing' || m === 'lines')) { panel.set(ek(e, 'lmode'), 'smoke'); panel.status('Inside a shape, particles drift as Smoke or Swarm'); }
    else if (V[ek(e, 'ewhere')] === 'shell' && m === 'lines') { panel.set(ek(e, 'lmode'), 'flowing'); panel.status('Around a shape there are no lines to ride: they flow'); }
  }
  setTimeout(() => { for (let e = 1; e <= NE; e++) fixMode(e); }, 0);
  panel.on('change', (k) => {
    if (/(ewhere|lmode|shape|eform|epar)$/.test(k)) setTimeout(() => { for (let e = 1; e <= NE; e++) fixMode(e); }, 0);   // (a moment later: a preset sets Mode, Where and Shape one after another, and only the end state counts)
    if (!mootQ) mootQ = setTimeout(() => { mootQ = 0; MOOT(); }, 30); });   // [controls pass] a changed Mode re-sorts the panel at once, also while paused
  window.__moot = MOOT;
  { /* Show all: controls that can do nothing right now are hidden; this brings them back, greyed, with the reason on hover */
    const head = panel.element.querySelector('.ctl-head'), keys = head && head.querySelector('.ctl-keys');
    if (head) {
      const b = document.createElement('button'); b.className = 'ctl-icon ctl-showall'; b.title = 'Show all controls, including those that can do nothing right now';
      b.setAttribute('aria-label', 'Show all controls');
      b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
      let on = false; try { on = localStorage.getItem('emitters3-showall') === '1'; } catch (e) {}
      const set = (v) => { on = v; SHOWALL.on = v; panel.refresh(); panel.element.classList.toggle('show-all', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); try { localStorage.setItem('emitters3-showall', on ? '1' : '0'); } catch (e) {} };
      b.addEventListener('click', () => set(!on)); set(on);
      head.insertBefore(b, keys || null);
    }
  }

  seq.note = [...panel.element.querySelectorAll('.ctl-note')].find((e) => e.textContent.startsWith('Sequencer:'));
  seq.btn = [...panel.element.querySelectorAll('button')].find((b) => b.textContent === 'Play' && b.closest('.ctl-group, .ctl-pane') && !b.closest('.ctl-toolbar'));
  seqShow();
  popNote = [...panel.element.querySelectorAll('.ctl-note')].filter((e) => e.textContent.startsWith('Population:')); popShow();
  const perfNote = [...panel.element.querySelectorAll('.ctl-note')].find((e) => e.textContent.startsWith('Frame timing'));
  function togglePause() { paused = !paused; panel.barLabel('pause', paused ? 'Play' : 'Pause'); if (paused) panel.status('Paused'); }

  /* ------------------------------------------------------------ pointer: drag orbits the camera */
  /* THE CAMERA as 3D software has it: a target it orbits round, a position you can type, views, and framing everything */
  const camDirOf = (az, ce) => (P.caxis === 'sheet' ? (() => { const pch = Math.max(-1.45, Math.min(1.45, ce - Math.PI / 2)); return [Math.sin(az) * Math.cos(pch), Math.cos(az) * Math.cos(pch), -Math.sin(pch)]; })()
    : [Math.sin(az) * Math.cos(ce), Math.sin(ce), Math.cos(az) * Math.cos(ce)]);
  const camBase = () => (Field.state && Field.state.camBase) || 6;
  const camPose = () => { const az = P.corbit * Math.PI / 180, ce = Math.max(-1.55, Math.min(1.55, P.celev * Math.PI / 180)), d = camBase() / Math.max(P.zoom, 1e-3), dir = camDirOf(az, ce), t = [+P.ctx || 0, +P.cty || 0, +P.ctz || 0];
    const right = [Math.cos(az), 0, -Math.sin(az)], up = V3.cross(dir, right); return { az, ce, d, dir, t, right, up, pos: [t[0] + dir[0] * d, t[1] + dir[1] * d, t[2] + dir[2] * d] }; };
  const V3 = { cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] };
  function camFromPos(k, v) {                       // a typed camera position: the orbit, height and distance that put it there
    const c = camPose(), pos = c.pos.slice(); pos[{ cposx: 0, cposy: 1, cposz: 2 }[k]] = +v;
    const d = [pos[0] - c.t[0], pos[1] - c.t[1], pos[2] - c.t[2]], L = Math.hypot(d[0], d[1], d[2]); if (L < 1e-4) return;
    let az, el;
    if (P.caxis === 'sheet') { const pch = -Math.asin(Math.max(-1, Math.min(1, d[2] / L))); el = pch + Math.PI / 2; az = Math.atan2(d[0], d[1]); }
    else { el = Math.asin(Math.max(-1, Math.min(1, d[1] / L))); az = Math.atan2(d[0], d[2]); }
    panel.set('corbit', ((az * 180 / Math.PI + 180) % 360 + 360) % 360 - 180); panel.set('celev', clampN(el * 180 / Math.PI, -89, 89)); panel.set('zoom', clampN(camBase() / L, 0.3, 6));
  }
  let camShown = '';
  function camSync() {                               // the typed position follows the camera as it is moved any other way
    const a = document.activeElement; if (a && a.classList && a.classList.contains('ctl-num') && a.closest('.ctl-row[data-k^="cpos"]')) return;
    const p = camPose().pos.map((x) => Math.round(x * 100) / 100), key = p.join(','); if (key === camShown) return; camShown = key;
    panel.set('cposx', p[0], true); panel.set('cposy', p[1], true); panel.set('cposz', p[2], true);
  }
  let SCENE = { c: [0, 0, 0], r: 1.5 };
  function frameAll(p) {                             // every emitter that is on, filling the frame
    const c = SCENE.c, fov = (Field.state && Field.state.camFov) || 35 * Math.PI / 180, asp = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    const half = Math.min(fov / 2, Math.atan(Math.tan(fov / 2) * asp)), d = SCENE.r / Math.sin(half) * 1.08;
    p.set('ctx', +c[0].toFixed(3)); p.set('cty', +c[1].toFixed(3)); p.set('ctz', +c[2].toFixed(3)); p.set('zoom', clampN(camBase() / d, 0.3, 6));
  }
  const pointer = { ndc: [0, 0], hover: false, dragging: false };
  const pts = new Map();
  /* [move 2026-12-15] Move on the picture (Emitter → Placement): while it is on, a drag on the picture moves that emitter across
     the view, Shift-drag brings it nearer or farther, Alt-drag turns it. A ring marks its centre. Esc or the button again ends it;
     the right button, the wheel and the middle button keep working the camera. */
  const MOVE = { e: 0, hud: null, ring: null, raf: 0 };
  const moveWorld = (e) => M4.dir(M4.rotY((Field.state && Field.state.rotY) || 0), eOffset(panel.values, e));
  const moveDrag = (dx, dy, ev) => {
    const e = MOVE.e, Vv = panel.values, num = (k) => +Vv[ek(e, k)] || 0;
    if (ev.altKey) { const wrap = (a) => ((a + 180) % 360 + 360) % 360 - 180; panel.set(ek(e, 'ery'), wrap(num('ery') + dx * 0.4)); panel.set(ek(e, 'erx'), wrap(num('erx') + dy * 0.4)); return; }
    const c = camPose(), wp = moveWorld(e), dist = Math.max(0.2, Math.hypot(c.pos[0] - wp[0], c.pos[1] - wp[1], c.pos[2] - wp[2]));
    const k = dist * 2 * Math.tan(((Field.state && Field.state.camFov) || 0.6) / 2) / Math.max(1, canvas.clientHeight);
    const wd = ev.shiftKey ? [c.dir[0] * dy * k * 2, c.dir[1] * dy * k * 2, c.dir[2] * dy * k * 2]
      : [c.right[0] * dx * k - c.up[0] * dy * k, c.right[1] * dx * k - c.up[1] * dy * k, c.right[2] * dx * k - c.up[2] * dy * k];
    const ld = M4.dirT(M4.rotY((Field.state && Field.state.rotY) || 0), wd);
    ['epx', 'epy', 'epz'].forEach((key, i) => panel.set(ek(e, key), clampN(num(key) + ld[i], -8, 8)));
  };
  const moveShow = () => {
    MOVE.raf = 0; if (!MOVE.e) return;
    const S0 = Field.state, r = canvas.getBoundingClientRect();
    if (S0 && S0.view && S0.proj) { const c = M4.clip(M4.mul(S0.proj, S0.view), moveWorld(MOVE.e)), ok = c[3] > 0.05;
      MOVE.ring.style.display = ok ? '' : 'none';
      if (ok) { MOVE.ring.style.left = (r.left + (c[0] / c[3] * 0.5 + 0.5) * r.width) + 'px'; MOVE.ring.style.top = (r.top + (0.5 - c[1] / c[3] * 0.5) * r.height) + 'px'; } }
    MOVE.hud.style.left = (r.left + r.width / 2) + 'px'; MOVE.hud.style.top = (r.top + 56) + 'px';
    MOVE.raf = requestAnimationFrame(moveShow);
  };
  window.__emMove = (e) => {
    MOVE.e = MOVE.e === e || !e ? 0 : e;
    if (!MOVE.hud) {
      const h = MOVE.hud = document.createElement('div'), g = MOVE.ring = document.createElement('div');
      h.style.cssText = 'position:fixed;z-index:9;transform:translateX(-50%);pointer-events:none;white-space:nowrap;font:400 12px/1.3 var(--ctl-font, system-ui, sans-serif);color:#fff;background:rgba(18,18,20,.78);padding:7px 12px;border-radius:6px';
      g.style.cssText = 'position:fixed;z-index:9;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;border:1.5px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.55), inset 0 0 0 1px rgba(0,0,0,.55);pointer-events:none';
      document.body.appendChild(h); document.body.appendChild(g);
      addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && MOVE.e) window.__emMove(0); });
    }
    MOVE.hud.style.display = MOVE.ring.style.display = MOVE.e ? '' : 'none';
    MOVE.hud.textContent = 'Moving Emitter ' + MOVE.e + ' · drag: move · Shift-drag: nearer or farther · Alt-drag: turn · Esc: done';
    canvas.style.cursor = MOVE.e ? 'move' : '';
    panel.element.querySelectorAll('.ctl-btns button').forEach((b) => { if (/^(Move on the picture|Done moving)$/.test(b.textContent)) b.textContent = MOVE.e && b.closest('.ctl-pane') && b.closest('.ctl-pane').dataset.tab === 'e' + MOVE.e ? 'Done moving' : 'Move on the picture'; });
    if (MOVE.e && !MOVE.raf) moveShow();
  };
  let lastX = 0, lastY = 0, pinch = 0, down = null, velO = 0, velE = 0;
  const setNDC = (e) => { const r = canvas.getBoundingClientRect(); pointer.ndc = [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1]; };
  const orbitBy = (dO, dE) => { let o = P.corbit + dO; o = ((o + 180) % 360 + 360) % 360 - 180; panel.set('corbit', o); panel.set('celev', clampN(P.celev + dE, -89, 89)); };
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });   // (no auto-scroll on the middle button)
  canvas.addEventListener('pointerdown', (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); canvas.setPointerCapture(e.pointerId);
    lastX = e.clientX; lastY = e.clientY; setNDC(e); pointer.dragging = true; velO = velE = 0;
    down = { x: e.clientX, y: e.clientY, t: performance.now(), btn: e.button, pan: e.shiftKey || e.button === 2, zoom: e.button === 1 && (e.ctrlKey || e.metaKey) };   // (Blender: middle orbits, Shift+middle pans, Ctrl+middle zooms)
    if (e.button === 1) e.preventDefault();
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
  });
  canvas.addEventListener('pointermove', (e) => {
    setNDC(e);
    if (e.pointerType === 'mouse') pointer.hover = true;
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch > 0) panel.set('zoom', clampN(P.zoom * d / pinch, 0.3, 6)); pinch = d; return; }
    const dx = e.clientX - lastX, dy = e.clientY - lastY; lastX = e.clientX; lastY = e.clientY;
    if (MOVE.e && down && down.btn === 0 && !down.zoom) { moveDrag(dx, dy, e); return; }   // [move 2026-12-15] moving an emitter on the picture
    if (down && down.zoom) { panel.set('zoom', clampN(P.zoom * Math.exp(-dy * 0.006), 0.3, 6)); }
    else if (down && down.pan) {                      // panning moves the target, so the camera then orbits round what it is looking at
      const c = camPose(), k = c.d * 2 * Math.tan(((Field.state && Field.state.camFov) || 0.6) / 2) / Math.max(1, canvas.clientHeight);
      const t = [c.t[0] - c.right[0] * dx * k + c.up[0] * dy * k, c.t[1] - c.right[1] * dx * k + c.up[1] * dy * k, c.t[2] - c.right[2] * dx * k + c.up[2] * dy * k];
      panel.set('ctx', clampN(t[0], -10, 10)); panel.set('cty', clampN(t[1], -10, 10)); panel.set('ctz', clampN(t[2], -10, 10)); }
    else { velO = -dx * 0.28; velE = dy * 0.28; orbitBy(velO, velE); }
  });
  const endPointer = (e) => {
    const tap = down && pts.size === 1 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 350;
    if (tap && !MOVE.e) { setNDC(e); Field.tap(pointer.ndc); velO = velE = 0; }
    pts.delete(e.pointerId); pinch = 0; down = null;
    if (pts.size === 0) pointer.dragging = false;
    if (pts.size === 1) { const p = [...pts.values()][0]; lastX = p.x; lastY = p.y; }
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') pointer.hover = false; });
  canvas.addEventListener('dblclick', (e) => { setNDC(e); Field.dbl(pointer.ndc); });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); panel.set('zoom', clampN(P.zoom * Math.exp(-e.deltaY * 0.001), 0.3, 6)); }, { passive: false });

  /* ------------------------------------------------------------ frame loop --------------- */
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  const view = { x: 0, y: 0, z: 1 }, cur = {};
  const hud = $('hud'), hudCtx = hud ? hud.getContext('2d') : null;
  let linkLayer = null;
  const ES = [], PERF = { upd: [], body: 0 }; let glowAny = false, solAny = false;
  // the solids' meshes, by the shapes asked for: [kind, first, count]
  const solRanges = (shape, n) => {
    const one = { cubes: 0, plates: 1, shards: 2, crystals: 3, pebbles: 4, spheres: 5 }[shape];
    if (one != null) return [[one, 0, n]];
    const r = []; let at = 0; for (let k = 0; k < 6; k++) { const c = k < 5 ? Math.floor(n / 6) : n - at; r.push([k, at, c]); at += c; } return r;
  };                                  // each emitter's particles and kernels
  const ghostEngine = Object.create(engine); ghostEngine.sprites = { data: new Float32Array((engine.SPR_MAX || 64) * 12), n: 0, nBack: 0 };   // (the others draw no light sprites: those are Emitter 1's)
  const GLOBALS = ['shld', 'shld2', 'sPtrP', 'viewProj', 'view', 'camPos', 'invVP', 'lightDir', 'keyCol', 'keySpot', 'keySpot2', 'lgBox', 'lgP', 'flBox', 'flP', 'flQ', 'flE0', 'flE1', 'flE2', 'scM', 'smP', 'smQ', 'smL', 'flR', 'smO', 'smT', 'smD', 'smM', 'smR', 'smE', 'smW', 'smA', 'smI', 'smI2', 'lScat', 'skyTop', 'skyBot', 'fnN', 'fnP', 'fnA', 'fnB', 'fnC', 'fnD', 'fnE', 'fnG', 'fnH', 'air', 'airLg', 'bokeh', 'rimDir', 'rimCol',
    'sPtr', 'sPtrV', 'sPtrN', 'sVort', 'sVortN', 'sVortD', 'sVortP', 'sLook', 'sFL', 'sFLC', 'sFLO', 'sFLP',
    'sCore', 'sCoreC', 'sCoreP', 'fog', 'tDof', 'tRim', 'tAtmo', 'vFast', 'vJet', 'vJetD', 'vJetP', 'vLine', 'vLineP',
    'sObs', 'sObsP', 'bBolt', 'bBound', 'bBolt2', 'bBound2', 'bEmit', 'bCol', 'bPull', 'bMisc', 'sRay', 'sRayD'];   // what every emitter shares: worked out by Emitter 1
  const GSPANS = GLOBALS.map((n) => UNI.span(n));
  // (what an emitter sets itself is not in that list: its wind (sWind, sWindP: its own Feels › Wind), streaks and motion split (motion), close-up and sparkle size (tAtmoK), Fast means (vFastP). [separate emitters 2026-12-19])
  let layer = null, layerN = 0, autoScale = 1, slow = 0, fast = 0, panelRect = null, panelRectAt = 0, shLevel = 1, shSlow = 0, shFast = 0, shPat = 6, shClimbed = false;
  let last = performance.now(), fpsAcc = 0, fpsN = 0, filmT = 0, frameMs = 16;
  let simN = 0, adaptCur = 1;
  function frame(now) {
    requestAnimationFrame(frame);
    const tB0 = performance.now();
    try { frameBody(now); } catch (e) { diag('JS: ' + e.message + ' ' + String(e.stack || '').split('\n').slice(0, 3).join(' | ')); }
    PERF.body = PERF.body * 0.9 + (performance.now() - tB0) * 0.1;
    if (now - (frame.shown || 0) > 500) { frame.shown = now;
      diagShow('frames ' + engine.frames + ' · sim steps ' + simN + ' · sim ' + (ES[1] && ES[1].cur.sim ? 'ok' : 'compiling') + ' · shade ' + (ES[1] && ES[1].cur.shade ? 'ok' : 'compiling') + ' · pending ' + engine.pending + ' · ' + (P.tone || '') + (engine.lost ? ' · DEVICE LOST' : '')); }
  }
  function frameBody(now) {
    if (engine.lost || engine.busy) return;
    const rawDt = Math.max(0, (now - last) / 1000), dt = Math.min(0.05, rawDt);
    last = now;
    panel.tick(dt);
    seqTick();
    if (now - mootAt > 200) { mootAt = now; MOOT(); }
    fpsAcc += rawDt; fpsN++;
    frameMs += (rawDt * 1000 - frameMs) * 0.1;
    if (P.autores === 'on') {                       // below ~50 fps for a while: step the resolution down; with headroom: back up
      if (frameMs > 21) { slow += rawDt; fast = 0; } else if (frameMs < 17.5) { fast += rawDt; slow = 0; }
      if (slow > 0.8 && autoScale > 0.5) { autoScale = Math.max(0.5, autoScale - 0.1); slow = 0; }
      if (fast > 4 && autoScale < 1) { autoScale = Math.min(1, autoScale + 0.1); fast = 0; }
    } else autoScale = 1;
    { const q = P.shq || 'auto';                    // SHADOW QUALITY: Auto steps down when frames run slow, and tries a step up after a calm stretch (waiting longer each time a try fails)
      if (q !== 'auto') shLevel = { low: 0, medium: 1, high: 2 }[q] ?? 1;
      else if (P.shadow > 0.001) {
        if (frameMs > 21) { shSlow += rawDt; shFast = 0; } else if (frameMs < 15) { shFast += rawDt; shSlow = 0; } else { shSlow = 0; shFast = 0; }
        if (shSlow > 1 && shLevel > 0) { shLevel--; shSlow = 0; if (shClimbed) shPat = Math.min(shPat * 2, 96); shClimbed = false; }
        if (shFast > shPat && shLevel < 2) { shLevel++; shFast = 0; shClimbed = true; }
      }
      globalThis.__IIsh = { S: [512, 1024, 2048][shLevel], N: [4, 8, 8][shLevel], taps: [4, 8, 14][shLevel], level: shLevel }; }
    if (fpsAcc > 0.5) {
      const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
      panel.status(Math.round(fps) + ' fps');
      if (perfNote) {
        let s = `${Math.round(fps)} fps · ${(1000 / Math.max(fps, 1)).toFixed(1)} ms a frame · resolution ${Math.round(P.rscale * autoScale * 100)}%` + (P.shadow > 0.001 ? ` · shadows ${['low', 'medium', 'high'][shLevel]}` : '');
        const t = engine.timing && engine.timing.ms, f = (k) => (t[k] || 0).toFixed(1);
        s += t && Object.keys(t).length ? ` · GPU: motion ${f('sim')}, shadow ${f('shadow')}, shading ${f('shade')}, particles ${f('draw')}, lens ${f('post')}${P.smoke > 0.001 ? `, air ${f('air')}, smoke ${f('smoke')}` : ''} ms` : ' · per-stage GPU timing isn’t offered by this browser';
        perfNote.textContent = s;
      }
    }
    if (!pointer.dragging && (Math.abs(velO) > 0.01 || Math.abs(velE) > 0.01)) { velO *= 0.92; velE *= 0.92; orbitBy(velO, velE); }   // the orbit coasts to a stop

    const W = window.innerWidth, H = window.innerHeight, PR = DPR * P.rscale * autoScale;
    const w = Math.max(2, Math.round(W * PR)), h = Math.max(2, Math.round(H * PR));
    engine.resize(w, h);
    // keep the subject centred in the space the panel leaves free
    let tx = 0, ty = 0, tz = 1;
    if (panel.isOpen()) {
      if (!panelRect || now - panelRectAt > 250) { panelRect = panel.element.getBoundingClientRect(); panelRectAt = now; }
      if (W >= 820) tx = (panelRect.width + 16) / 2;
      else { const cover = Math.max(0, H - panelRect.top); ty = cover / 2; tz = Math.max(1, Math.min(1.8, H / Math.max(H - cover, 1) * 0.8)); }
    }
    const ease = Math.min(1, rawDt * 6);
    view.x += (tx - view.x) * ease; view.y += (ty - view.y) * ease; view.z += (tz - view.z) * ease;

    /* THE EMITTERS. Emitter 1 runs first and also works out everything shared (camera, lights, forces, the finish); the
       others run after it, keep its shared values and add their own, each into its own particles. */
    if (!paused) eClock += Math.min(rawDt, 0.25) * P.mspeed;
    if (!paused) puffStep(Math.min(rawDt, 0.25) * P.mspeed);
    globalThis.__IIglow = glowAny; glowAny = false;      // (any glowing solid last frame keeps the light grid on)
    globalThis.__IIsolids = solAny; solAny = false;      // (and any solid at all draws the solids' depth map)
    const EM = [], OFFS = []; let sceneR = 0, sceneN = 0;
    for (let e = 1; e <= NE; e++) OFFS[e] = eOffset(P, e);
    for (let e = 1; e <= NE; e++) {
      const on = eOn(P, e), PFe = deriveE(P, e), off = OFFS[e];
      const reach = (+PFe.size || 1) * (1.6 + (PFe.omode !== 'off' ? Math.max(+PFe.nomin || 0, +PFe.nomax || 0) : 0));
      if (on) { sceneR = Math.max(sceneR, Math.hypot(off[0], off[1], off[2]) + reach); sceneN += PFe.__N; }
      const nEff = Math.max(1, PFe.__N * (1 - Math.min(0.95, PFe.lines || 0)) * (1 - 0.9 * Math.min(1, PFe.nouter || 0) * (1 - Math.min(0.95, PFe.fill || 0))));
      const extE = 1.55 * (+PFe.size || 1) * (1 + Math.max(0, +PFe.stretch || 0)) * Math.max(1, (+PFe.bw || 1.5) / 1.5, (+PFe.bh || 1.5) / 1.5, (+PFe.bd || 1.5) / 1.5);
      const d2r = Math.PI / 180, rot = [((+PFe.erx || 0) + (+PFe.esx || 0) * eClock) * d2r, ((+PFe.ery || 0) + (+PFe.esy || 0) * eClock) * d2r, ((+PFe.erz || 0) + (+PFe.esz || 0) * eClock) * d2r];
      EM[e] = { on, PF: PFe, off, rot, reach, nEff, extE, dim: PFe.ewhere === 'inside' ? 2.8 : 2 };   // (a cloud that fills its volume thins as the cube of a coarser grid, a skin as the square)
    }
    // the shadow map: Emitter 1 and any emitter that reaches into its space (a far one shades only itself, through the light grid)
    let shadowR = +EM[1].PF.size || 1; for (let e = 2; e <= NE; e++) { const E = EM[e]; if (!E.on || !E.PF.__ecast) continue; const d = Math.hypot(E.off[0], E.off[1], E.off[2]), Re = (+E.PF.size || 1) * (1 + (E.PF.omode !== 'off' ? Math.max(+E.PF.nomin || 0, +E.PF.nomax || 0) : 0)); if (d < EM[1].reach + E.reach) shadowR = Math.max(shadowR, d + Re); }   // (sized by the shapes, as one shape's map is)
    let gridR = 0; for (let e = 1; e <= NE; e++) { const E = EM[e]; if (E.on) gridR = Math.max(gridR, Math.hypot(E.off[0], E.off[1], E.off[2]) + E.extE); }
    { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], M = Field.state && Field.state.model; let any = false;   // the scene's bounds, for Frame all
      for (let e = 1; e <= NE; e++) { const E = EM[e]; if (!E.on) continue; any = true; const o = M ? M4.dir(M, E.off) : E.off, r = E.extE / 1.55 * 1.1; for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], o[q] - r); hi[q] = Math.max(hi[q], o[q] + r); } }
      if (any) SCENE = { c: lo.map((v, q) => (v + hi[q]) / 2), r: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 }; }
    camSync();   // the light grid: every emitter's own fit
    const casters = [1, 2, 3].filter((e) => EM[e].on && EM[e].PF.__ecast).reduce((a, e) => a + EM[e].PF.__N, 0);
    const PF = EM[1].PF, shK = Math.min(1, 1048576 / Math.max(1, casters));   // the shadow map takes about a million particles in all, shared out
    UNI.v4('viewport', w, h, PR, w / h);
    let out = null, msnap = null, gsnap = null, opR = 0;
    for (let e = 1; e <= NE; e++) {
      const E = EM[e];
      if (e > 1 && !E.on) { const st = ES[e]; if (st && st.layer) { st.layer.destroy(); st.layer = null; st.n = 0; } continue; }
      if (!FE[e]) FE[e] = e === 1 ? Field : makeField(e);
      const F = FE[e], st = ES[e] || (ES[e] = { layer: null, n: 0, cur: {} }), PFe = E.PF;
      if (E.on) { const n = PFe.__N; if (n !== st.n) { if (st.layer) st.layer.destroy(); st.layer = engine.createLayer(n); st.layer.fresh = true; st.n = n; engine.resetFeedback(); } }
      else if (st.layer) { st.layer.destroy(); st.layer = null; st.n = 0; }
      const n = st.n || 1024, gw = Math.round(Math.sqrt(n * 1.6)), gh = Math.floor(n / gw), m = gw * gh;
      /* kernels for the modules this emitter has switched on; the last good pair keeps running while new ones compile */
      const feats = F.features(PFe);
      const kSim = engine.kernel('sim', F.keyOf(feats.sim), () => F.buildSim(feats.sim));
      const kShade = engine.kernel('shade', F.keyOf(feats.shade), () => F.buildShade(feats.shade));
      if (kSim.pipeline && st.layer) {                 // [2026-12-19] born in puffs just switched on (its kernel is running now): what was flying before goes, every particle waits for a puff
        const bp = !!feats.sim.emitPuff; if (bp && !st.bornPuff) st.layer.fresh = true; st.bornPuff = bp; }
      if (kSim.pipeline) { st.cur.sim = kSim; st.cur.grid = feats.sim.vol || feats.sim.free || feats.sim.even || feats.sim.popsx || feats.sim.crowd; }
      if (kShade.pipeline) st.cur.shade = kShade; st.emitM = !!feats.sim.emitM;
      { const sN = E.on ? Math.min(16384, Math.round(+PFe.solcount || 0)) : 0;          // its solids: their own entry point in the sim module
        if (sN > 0) { const kSol = engine.kernel('solid', F.keyOf(feats.sim), () => F.buildSolid(feats.sim)); if (kSol.pipeline) st.cur.sol = kSol; }
        if (st.layer) { st.layer.solN = st.cur.sol ? sN : 0; st.layer.solK = st.cur.sol || null; st.layer.solR = solRanges(PFe.solshape, sN);
          st.layer.solGlow = sN > 0 && PFe.solglow > 0.001 && PFe.solgcast > 0.001; if (st.layer.solGlow) glowAny = true; if (st.layer.solN > 0) solAny = true; } }
      st.feats = feats;
      if ((PFe.popb > 0.001 && PFe.popglow > 0.001 && PFe.popcast > 0.001) || (PFe.spdglow > 0.001 && PFe.spdcast > 0.001)) glowAny = true;   // a glowing second kind lights its neighbours through the light grid, so the grid stays on for every emitter
      UNI.v4('count', m, gw, gh, 0);
      let oe = null;
      for (let rep = 0, reps = engine.DBG.reps || 1; rep < reps; rep++) {     // (a headless test can run several sim frames per drawn frame)
        const tU0 = performance.now();
        oe = F.update({ P: PFe, dt, rawDt: reps > 1 ? dt : rawDt, paused, beats: panel.beats(), W, H, PR, aspect: w / h, viewX: view.x, viewY: view.y, viewZ: view.z,
          ready: !!kSim.pipeline, pointer, count: m, shadowN: Math.floor(m * shK), reach: (st.layer && st.layer.reach) || 0, shadowR, gridR, engine: e === 1 ? engine : ghostEngine, master: e === 1 ? null : Field.state, off: E.off, rot: E.rot, sceneR, sceneCount: sceneN });
        PERF.upd[e] = (PERF.upd[e] || 0) * 0.9 + (performance.now() - tU0) * 0.1;
        if (e === 1) {                                 // the shared light grid: each emitter weighted so it counts as dense as it would on a grid of its own
          const ext = UNI.get('lgBox', 0), occ = 48 * 48 * 48 * 0.025, g = occ / Math.max(1, sceneN);
          for (let q = 1; q <= NE; q++) { const Q = EM[q]; const w = occ / Q.nEff * Math.pow(Math.min(1, Q.extE / Math.max(ext, 1e-3)), Q.dim); Q.lgK = Math.max(1, Math.min(65535, Math.round(256 * w / g))); Q.lgStride = Math.max(1, Math.round(Q.nEff / 131072)); }
          UNI.set1('lgBox', 1, g / 256); UNI.set1('lgP', 1, g * 2);   // (density counts in 256ths; bounce light is already weighted by k / 256)
          gsnap = GSPANS.map(([o, l]) => UNI.data.slice(o, o + l)); opR = UNI.get('sLook2', 1); }
        else { GSPANS.forEach(([o], q) => UNI.data.set(gsnap[q], o)); UNI.set1('sLook2', 1, opR); }   // the shared values are Emitter 1's; what each emitter sets itself is not among them
        { const pw = parentWallU(P, e, OFFS);            // its parent's wall, if it has one
          if (pw) { UNI.v4('ePar', pw.at[0], pw.at[1], pw.at[2], 1); UNI.v4('ePar2', pw.shape, pw.R, pw.side, 0.3); UNI.v4('ePar3', pw.box[0], pw.box[1], pw.box[2], pw.donut); }
          else { UNI.v4('ePar', 0, 0, 0, 0); UNI.v4('ePar2', 0, 1, 0, 0); UNI.v4('ePar3', 1, 1, 1, 0.28); } }
        UNI.v4('eMask', PFe.__emask, PFe.__elit, PFe.__ecore, PFe.__erecv);   // what it feels
        UNI.v4('eLg', E.lgK || 256, E.lgStride || 1, 0, 0);            // its weight in the shared light grid
        if (e > 1) {                                   // its shell, arrangement, clusters and lifecycle (Emitter 1's are set by the network, after)
          const Q = PFe; st.cluA = (st.cluA || 0) + (paused ? 0 : Math.min(rawDt, 0.25)) * (+Q.ncorbit || 0);
          const mk = st.mk || null;                  // [hubs 2026-12-15] its share of the marks (last frame's count): they hold their place, are drawn as marks, and take its arrangement exactly, as Emitter 1's do
          UNI.set1('mk', 1, +Q.pshape || 0); UNI.v4('nBr', Q.nbrcc, Q.nbrco, Q.nbroo, mk ? mk.stride : 1);
          UNI.v4('nNode', mk ? mk.count : 0, Q.nouter, 0, 0); UNI.v4('nNode2', Q.nomin, Math.max(Q.nomin, Q.nomax), Q.npsize, Q.npop); UNI.v4('nOuter', { same: 0, sphere: 1, box: 2, ring: 3, column: 4 }[Q.noshape] || 0, 0, 0, 0);
          UNI.v4('nLay', +Q.nlaycore, +Q.nlayouter, Math.max(1, Math.round(Q.nlaydiv)), mk ? 2 : 0); UNI.v4('nClu', Math.round(Q.nclusters), +Q.ncluslay, Q.ncspread, st.cluA);
          UNI.v4('nOff', Q.noffscreen === 'on' && Q.npmode !== 'on' ? 1 : 0, Q.noffmargin, 0, 0); UNI.v4('nLife', Q.npmode === 'on' ? 1 : 0, Q.npmcycle, Q.npmfade, Q.npmgap); UNI.v4('nLife2', Q.npmfly, +Q.npmorder, 0, 0);
        }
        if (!E.on || !st.cur.sim || !st.cur.shade) continue;   // off, or its first kernels still compiling
        if (oe.mask) engine.writeMask(st.layer, oe.mask);
        if (st.layer.fresh) {                         // a new layer: place every particle, then let the flow settle in
          const nw = PFe.pin > 0.999 ? 1 : st.cur.grid ? 240 : (engine.DBG.warm != null ? Math.min(engine.DBG.warm, F.warm) : F.warm);
          for (let i = 0; i < nw; i++) { F.preStep(1 / 60, PFe, i === 0, 1); engine.simStep(st.layer, st.cur.sim, false, st.cur.grid); }
          st.layer.fresh = false;
        }
        oe.steps.forEach((hs, k) => { F.preStep(hs, PFe, false, k); engine.simStep(st.layer, st.cur.sim, k === 0 && e === 1, st.cur.grid); simN++; });
      }
      st.blend = oe.blend;
      if (e === 1) { out = oe; msnap = UNI.data.slice(); }
      else if (st.layer && st.cur.shade) engine.upload(st.layer);
    }
    if (EM[1].on && (!ES[1].cur.sim || !ES[1].cur.shade)) return;   // the very first kernels are still compiling
    UNI.data.set(msnap);                              // back to Emitter 1's own values for what follows (the network, the sprites, its shading)
    layer = ES[1].layer || (ES.find((x, e) => e > 1 && x && x.layer) || {}).layer || null;
    const m = UNI.get('count', 0);
    if (!layer) return;
    const feats = ES[1].feats;

    /* the network: links between the first particles of Emitter 1, placed by their own kernel; the overlay on its own canvas */
    if (!linkLayer) linkLayer = engine.createLinkLayer(narrow ? 131072 : 524288, NET_MAX_NODES, NET_MAX_EDGES);
    { const f = feats.sim, sf = { blobs: f.blobs, disc: f.disc, funnel: f.funnel, ring: f.ring, melt: f.melt, deform: f.deform, warp: f.warp, breath: f.breath, tendril: f.tendril, inner: f.inner };
      if (markCount(P) >= 2) linkLayer.use(Field.keyOf(sf), () => WGSL_LINKS(Field.shapeWGSL(sf))); }
    const onE = []; for (let e = 1; e <= NE; e++) if (EM[e].on && ES[e] && ES[e].layer && ES[e].cur.shade) onE.push(e);
    const multi = P.nfrom === 'all' && onE.length > 1, totN = onE.reduce((a, e) => a + ES[e].layer.n, 0);
    const envN = { P: PF, rawDt, paused, W, H, PR, engine, pieces: linkLayer.n, count: multi ? totN : m, multi, read: linkLayer.read, pointer };   // (over several emitters the marks are counted against all of them)
    const net = Net.update(envN);
    /* over several emitters: the marks shared out by how many particles each has, gathered into one node set (Emitter 1's first) */
    let nodes = null;
    for (let e = 2; e <= NE; e++) if (ES[e]) ES[e].mk = null;
    if (net.on && multi) {
      const KN = Math.round(UNI.get('lkN', 0)), K = Math.max(1, Math.min(Math.round(UNI.get('nNode', 0)), KN > 0 ? KN : 1e9)), tot =   // (nearest links take only so many marks: share out those)
        onE.reduce((a, e) => a + ES[e].layer.n, 0), NS = engine.getNodeSet(NET_MAX_NODES);
      let start = 0; const starts = [0, 0, 0, 0, 0]; nodes = [];
      onE.forEach((e, q) => { const n = ES[e].layer.n; let ke = q === onE.length - 1 ? K - start : Math.round(K * n / tot); ke = Math.max(0, Math.min(ke, n, NS.n - start));
        let sd = Math.max(1, Math.floor(n / Math.max(ke, 1))) | 1; if (sd * ke > n) sd = Math.max(1, sd - 2);
        starts[e] = start; nodes.push({ layer: ES[e].layer, start, count: ke, stride: sd, off: EM[e].off, e, group: q }); if (e > 1) ES[e].mk = { count: ke, stride: sd }; start += ke; });
      { const prime = start % 65521 ? 65521 : 65519; nodes.forEach((x) => { x.prime = prime; x.total = start; }); }   // (scattered through the set)
      for (let e = NE; e >= 2; e--) if (!onE.includes(e)) starts[e] = e < NE ? starts[e + 1] || start : start;   // (an emitter that is off starts where the next does)
      linkLayer.bind(NS);
      const n1 = nodes[0].e === 1 ? nodes[0] : null, keep = [UNI.get('nBr', 3), UNI.get('nNode', 0), UNI.get('lkK', 3), UNI.get('lkK', 2)];
      UNI.set1('nBr', 3, 1); UNI.set1('nNode', 0, start); UNI.v4('eNet', { within: 2, between: 3 }[P.nacross] || 1, starts[2] || start, starts[3] || start, starts[4] || start); { const B = Math.max(keep[2], sceneR * 1.05); UNI.set1('lkK', 3, B); UNI.set1('lkK', 2, keep[3] * B / Math.max(keep[2], 1e-3)); }   // (the search grid grown to hold every emitter, its cells with it)
      linkLayer.write(net.edges, net.hops);          // (the links see the node set: one run, no stride, groups by emitter)
      UNI.v4('eNet', 0, 0, 0, 0); UNI.set1('lkK', 3, keep[2]); UNI.set1('lkK', 2, keep[3]);
      UNI.set1('nBr', 3, n1 ? n1.stride : keep[0]); UNI.set1('nNode', 0, n1 ? n1.count : 0);   // Emitter 1 marks just its own share
      if (n1 && (+P.nlaycore || +P.nlayouter)) Net.layouts(envN, n1.count, n1.stride);   // ...and an arrangement spreads that share over its whole shape
      if (net.wantNodes) linkLayer.readNodes(NS, net.wantNodes, 1, net.tag);
    } else {
      linkLayer.bind(layer); UNI.v4('eNet', 0, 0, 0, 0);
      if (multi && (+P.nlaycore || +P.nlayouter)) Net.layouts(envN, Math.round(UNI.get('nNode', 0)), Math.max(1, Math.round(UNI.get('nBr', 3))));
      if (net.on) linkLayer.write(net.edges, net.hops);
      if (net.on && net.wantNodes) linkLayer.readNodes(layer, net.wantNodes, Net.state.stride, net.tag);
    }
    if (hud) {
      const hw = Math.round(W * DPR), hh = Math.round(H * DPR);
      if (hud.width !== hw || hud.height !== hh) { hud.width = hw; hud.height = hh; }
      hudCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
      Net.overlay(hudCtx, envN, net.on && net.wantNodes ? linkLayer.read.data : null, linkLayer.read.n);
    }
    if (engine.DBG.reps > 1) UNI.set1('motion', 3, UNI.get('motion', 3) / engine.DBG.reps);
    const calm = out.calm, bg = hexRGB(P.bgCol), ek = out.brk || 0;
    if (!paused) filmT += rawDt;
    let fb = null, fb2 = null;
    /* feedback and stripes as settings moved to the kit's effect chain; a break still flashes its stripes */
    /* eye adaptation: the exposure eases toward what makes the lit part of the frame read as mid-grey */
    let adaptK = 1;
    if (P.adapt > 0.001 && engine.adapt.lum > 0) {
      const want = Math.max(1 / 4, Math.min(2.5, 0.22 / engine.adapt.lum)), k = 1 - Math.exp(-rawDt * P.adaptsp);
      adaptCur += (want - adaptCur) * k; adaptK = Math.pow(adaptCur, P.adapt);
    } else adaptCur = 1;
    if (out.film && out.film.fin) out.film.fin[0] *= adaptK;
    if (ES[1].layer) engine.upload(ES[1].layer);
    const drawn = []; for (let e = 1; e <= NE; e++) { const st = ES[e]; if (EM[e].on && st && st.layer && st.cur.shade) drawn.push({ layer: st.layer, shade: st.cur.shade, stirs: EM[e].PF.efair !== 'off' && EM[e].PF.flstir > 0.001, smokes: EM[e].PF.smoke > 0.001 && EM[e].PF.efsmoke !== 'off', spray: [st.emitM ? 1 : 0].concat((FE[e].state && FE[e].state.spark) || [0, 0]), shadow: !!out.shadow && !engine.DBG.noShadow && !!EM[e].PF.__ecast, recv: !!out.shadow && !engine.DBG.noShadow && !!EM[e].PF.__erecv, shadowN: Math.floor(st.layer.n * shK), blend: st.blend || out.blend }); }
    engine.render({
      shadowSize: (globalThis.__IIsh || { S: 1024 }).S, solidShadows: !!globalThis.__IIsolids && !!out.shadow,
      trueDepth: P.rdepth === 'true', samples: +P.rsamp || 1, skin: (+P.rskin || 0) * (+P.size || 1),
      layers: drawn, nodes, bg, fb, fb2, shafts: out.shafts || null, links: net.on ? { layer: linkLayer, blend: net.blend, near: net.near } : null,
      film: out.film, tone: P.tone, curve: P.tonecurve, lgrid: !!out.lgrid, fluid: out.fluid || null, smoke: out.smoke || null, air: !!out.air, natural: P.glowstyle === 'natural', adapt: P.adapt > 0.001,
      bloom: P.bloom > 0.001 ? { thresh: P.bthresh, clamp: 64, spread: 0.55 + P.bradius * 0.9 } : null,
      fin: [P.bloom > 0.001 ? P.bloom * (P.glowstyle === 'natural' ? 0.35 : 1) : 0, w / h, P.aberr * 0.07 + ek * 0.125, P.aberr > 0.001 && P.bloom > 0.001 ? P.cafringe : 0,
        0, 0, out.splitRad, P.expo * adaptK,
        reduceMotion ? P.film * 0.5 : P.film + ek * 0.4, P.vignette, reduceMotion ? 0 : filmT, 0.8,
        Math.min(1, ek * 0.8), 3.2, Math.min(1, 0.5 * calm + ek * 0.5), 0.35 * calm + ek * 0.8,
        0.4, 0.6, reduceMotion ? 0 : out.stT, PR,
        bg[0], bg[1], bg[2], ek,
        out.kick[0], out.kick[1], out.kick[2], out.brkSeed || 0],
    });
  }
  try { if (localStorage.getItem('confluence-quickopen') !== '1') {    // the Quick groups start open, once
    panel.element.querySelectorAll('.ctl-pane[data-tab="quick"] .ctl-group:not(.ctl-open) > .ctl-ghead').forEach((h) => h.click());
    localStorage.setItem('confluence-quickopen', '1'); } } catch (e) {}
  quickShow();
  window.CONFLUENCE = { engine, panel, UNI, Field, get layer() { return layer; }, get links() { return linkLayer; }, get emitters() { return ES; }, PERF };                  // for the console
  requestAnimationFrame(frame); looping = true;
  globalThis.__IIstat = () => ({ frames: engine.frames, sim: simN, clock: +eClock.toFixed(4), pending: engine.pending, ptr: pointer.hover ? (pointer.ndc || []).map((v) => +(+v).toFixed(3)) : null, n: [1, 2, 3].map((e) => (ES[e] && ES[e].n) || 0) });   // for scripts/preset-check.js --stat
})();

