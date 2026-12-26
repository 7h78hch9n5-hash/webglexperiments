/* Threshold as a layer: the experiment's engine (experiments/threshold/index.html, branch threshold-orbit, 2026-12-15; brought up to main's 2026-12-18 version on 2026-12-21), moved
   here whole. What changed for the studio is marked [studio]: three.js shares the studio's WebGL2 context and draws into its
   own targets, the size comes from the studio, the panel's tabs become the inspector's, and time comes from the studio's clock.
   Edit Threshold here from now on. */
import { lens } from './util.js';

let loading = null;
function loadThree() {
  if (window.THREE) return Promise.resolve();
  if (!loading) loading = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
    s.onload = () => res(); s.onerror = () => { loading = null; rej(new Error('The 3D library (three.js) could not load. Check the connection.')); };
    document.head.appendChild(s);
  });
  return loading;
}

export default {
  kind: 'threshold', name: 'Threshold', load: loadThree,
  create(host) {

  // =====================================================================
  // Settings
  // =====================================================================
  const lowPower = matchMedia('(pointer: coarse)').matches;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DEFAULTS = {
    light:   { size: 44, shape: 'rect', ringWidth: 0.18, xWidth: 0.14, lineCount: 9, lineWidth: 0.12, side: 'front', width: 66, height: 33, x: 30, bottom: 16.5, dist: 170, brightness: 1, halo: 1, haloSize: 1,
               spin: 0, spinSpeed: 0, turn: 0, turnSpeed: 0, tilt: 0, tiltSpeed: 0, depth: 0, hollow: false, edge: 1.2,
               copies: 1, copyGap: 90, copyShift: 0, copyRise: 0, rides: 'ahead', every: 650,
               portalOn: 'auto', portalRate: 0.6, portalBurst: 1, portalMax: 4, portalOpen: 0.4, portalHold: 2, portalClose: 0.7, portalVar: 0.4,
               portalWay: 'wide', portalSpread: 220, portalRange: 260, portalRise: 10, portalSizeVar: 0.3 },
    glitch:  { enabled: true, rate: 1, tear: 1, hum: 1, keepShape: 0.35,
               wFlicker: 0.24, wBlackout: 0.16, wJump: 0.26, wStutter: 0.16, wScan: 0.10, wBrown: 0.08 },
    shading: { direct: 4.4, fill: 0.22, spec: 0.8, sparkle: 1, shadow: 1, ambient: 1, cavity: 1 },
    surface: { detail: 15, rough: 0.56, erosion: 1, ripples: 1, quality: lowPower ? 'low' : 'high' },
    shape:   { seed: 921, massif: 1, peak: 1, crests: 1, far: 1, foreground: 1 },
    air:     { fog: 0.0028, scatter: 1, haze: 0.12, sky: 1,
               vol: 0.4, volHeight: 40, shafts: 1, forward: 0.55, patchy: 0.5, volDrift: 1, volQuality: lowPower ? 'low' : 'medium' },
    camera:  { fov: 38, height: 30, drift: 1, mode: 'still', orbitSpeed: 4, orbitDist: 220, angle: 0, tilt: 0, travelSpeed: 25, reach: 1100, roll: 0, rollSpeed: 0,
               bends: 1, ride: 0.5, steer: 0, surge: 'off', surgeAmt: 2 },
    image:   { exposure: 1.35, contrast: 1.12, bloom: 1, threshold: 1, vignette: 0.85, grain: 1, grainSize: 1.5,
               grainMoves: true, scale: 1, saturation: 1,
               dof: 0, focusOn: 'light', focus: 220, bokeh: 1 },
    motion:  { mode: 'glide', duration: 0.8, ease: 'smooth', glitchToo: false, auto: false, every: 6, changeOn: 'off', changeEvery: 1 },
    strobe:  { mode: 'off', every: 1, rate: 4, rand: 0, duty: 0.3, depth: 1, alt: 'one', hue2: 350, when: 'always', waveOn: 'bar', waveLen: 1.5, waveFade: 0.5 },
    color:   { skyTint: false, hue: 200, sat: 0, wash: 0, animate: 'off', speed: 20, chance: 0.5 },
    overlay: { dotsMode: 'off', wiresMode: 'off', meshStep: 16, meshColor: '#ffffff', dotSize: 5, dotPerspective: true, meshOpacity: 0.8,
               meshScanStrength: 1.5, meshScanGrow: 1.5,
               contourMode: 'off', contourStep: 2.5, contourWidth: 1, contourOpacity: 0.5, contourLit: 0.6, contourScanStrength: 1 },
    laser:   { enabled: false, count: 9, layout: 'row', x: 20, spread: 260, depth: 150, seed: 7,
               jitter: 0, widthVar: 0, brightVar: 0, endVar: 0, core: 0.5, haze: 0.6, hazeWidth: 30,
               motion: 'static', speed: 1, flashOn: 'auto', flashRate: 3, flashBurst: 3, flashLen: 0.6, flashRange: 260, width: 0.04, glow: 1, intensity: 1.5, heightFade: 0.25, ground: 1, cast: 1, reach: 1,
               hue: 185, sat: 0.9, useLightColor: false },
    lens:    { motionSplit: 0, splitSensitivity: 1, splitLinger: 0.6, splitMode: 'horizontal', splitTarget: 'glow', splitGlitch: 4,
               streak: 0, streakLength: 1, streakDir: 'h', streakColor: 'natural', streakThreshold: 1.5 },
    scan:    { enabled: false, axis: 'z', motion: 'loop', speed: 40, from: 0.05, to: 0.75, edge: 40, hitOn: 'kick', width: 0.35,
               glow: 1, count: 1, gap: 6, fade: 0.75, intensity: 1.5, haze: 0.6, hazeWidth: 14, ground: 1, trail: 12, trailMode: 'behind', trailAll: false, hue: 185, sat: 0.9, useLightColor: false },
    session: { paused: false },
  };
  const clone = o => JSON.parse(JSON.stringify(o));
  // The control panel owns the live values and persists them; P mirrors them for the renderer
  const P = clone(DEFAULTS);
  const getP = path => { const [s, k] = path.split('.'); return P[s][k]; };
  const setP = (path, v) => { const [s, k] = path.split('.'); P[s][k] = v; };

  // =====================================================================
  // Seeded noise (CPU, for the macro heightfield)
  // =====================================================================
  const perm = new Uint8Array(512);
  function reseed(seed) {
    let s = (20260921 + (Math.floor(seed) - 921) * 7919) % 2147483647; if (s <= 0) s += 2147483646;
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  }
  const G = [[1,1],[-1,1],[1,-1],[-1,-1],[1,0],[-1,0],[0,1],[0,-1]];
  const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  function noise(x, y) {
    const s = (x + y) * F2, i = Math.floor(x + s), j = Math.floor(y + s);
    const t = (i + j) * G2, x0 = x - (i - t), y0 = y - (j - t);
    const i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    let n = 0, tt, g;
    tt = 0.5 - x0*x0 - y0*y0; if (tt > 0) { g = G[perm[ii + perm[jj]] & 7]; tt *= tt; n += tt*tt*(g[0]*x0 + g[1]*y0); }
    tt = 0.5 - x1*x1 - y1*y1; if (tt > 0) { g = G[perm[ii + i1 + perm[jj + j1]] & 7]; tt *= tt; n += tt*tt*(g[0]*x1 + g[1]*y1); }
    tt = 0.5 - x2*x2 - y2*y2; if (tt > 0) { g = G[perm[ii + 1 + perm[jj + 1]] & 7]; tt *= tt; n += tt*tt*(g[0]*x2 + g[1]*y2); }
    return 70 * n;
  }
  function fbm(x, y, oct = 5) {
    let s = 0, a = 0.5, f = 1;
    for (let i = 0; i < oct; i++) { s += a * noise(x * f, y * f); a *= 0.5; f *= 2.02; }
    return s;
  }
  function ridged(x, y, oct = 7) {
    let s = 0, a = 0.5, f = 1, w = 1;
    for (let i = 0; i < oct; i++) {
      let n = 1 - Math.abs(noise(x * f + i * 17.3, y * f - i * 9.1));
      n *= n; n *= w; w = Math.min(Math.max(n * 1.6, 0), 1);
      s += n * a; a *= 0.52; f *= 2.07;
    }
    return s;
  }

  // =====================================================================
  // Macro terrain shape
  // =====================================================================
  const T = { w: 1500, d: 660, segX: 959, segZ: 421, x0: -750, z0: -560 };
  // Orbit mode lays the land out in rings round the middle the camera circles: the inner relief, a clear valley
  // the camera travels in (so it keeps one height), and the far peaks outside it. ORB is what the baked terrain has.
  const ORB = { on: false, R: 220, cx: 8, cz: -150 };
  // Travel mode: the camera and the light stay where they are and an endless land streams toward the camera.
  // dist = how far it has come; row = the farthest row of land the height texture holds right now.
  const TRV = { on: false, dist: 0, row: 0 };
  const pmod = (x, m) => ((x % m) + m) % m;
  function layoutTerrain() {
    ORB.on = P.camera.mode === 'orbit'; ORB.R = P.camera.orbitDist; TRV.on = P.camera.mode === 'travel';
    if (ORB.on) {
      const side = 2 * (ORB.R + 330), seg = Math.min(1023, Math.round(side / 1.56));
      T.w = T.d = side; T.segX = T.segZ = seg; T.x0 = ORB.cx - side / 2; T.z0 = ORB.cz - side / 2;
    } else if (TRV.on) {
      // Travel holds a deeper stretch of land (camera.reach), so the far mountains are lost in the air before the land ends
      const far = Math.min(Math.max(P.camera.reach || 1100, 560), 1600);
      T.d = far + 100; T.z0 = -far; T.segZ = Math.round(T.d / 1.5675);
      T.w = 1500 + (far - 560) * 1.6; T.x0 = -T.w / 2; T.segX = Math.min(1023, Math.round(T.w / 1.565));
    } else { T.w = 1500; T.d = 660; T.segX = 959; T.segZ = 421; T.x0 = -750; T.z0 = -560; }
  }
  const travelReach = () => (TRV.on ? (-T.z0 + 80) / 640 : 1);   // how much farther than the still view the mesh must reach
  const ss = (a, b, v) => { const t = Math.min(Math.max((v - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
  // The endless land of Travel: a valley that wanders a little, walls rising on both sides, now and then a low
  // ridge across it. zw is a place in that land (the picture's z, less the distance travelled).
  function travelH(x, zw, row) {
    const S = P.shape;
    const off = Math.abs(x - row.path), side = ss(34, 230, off);
    const crest = ridged(x * 0.011, zw * 0.011, 5);
    let h = -10 + side * (16 + 46 * (0.5 + fbm(x * 0.006, zw * 0.006, 4))) * S.massif;
    h += side * 60 * S.peak * Math.pow(Math.max(fbm(x * 0.004 + 9.3, zw * 0.004, 3), 0), 2);
    h += row.cross * (0.6 + 0.4 * side) * (1 + 0.8 * fbm(x * 0.01, zw * 0.01 + 31.7, 3)) * S.far;
    h += (1 - side) * 5 * fbm(x * 0.012, zw * 0.012 + 7.7, 3) * S.foreground;
    return h + crest * (5 + 11 * side) * S.crests;
  }
  // What a whole row across the land shares: where the valley floor is, and how high a ridge crosses there
  const travelRow = zw => ({ path: 2 + 46 * P.camera.bends * fbm(zw * 0.0035, 4.2, 2), cross: 16 * ss(0.12, 0.42, fbm(zw * 0.0045, 1.7, 2)) });
  function heightAt(x, z) {
    if (TRV.on) { const zw = z - TRV.dist; return travelH(x, zw, travelRow(zw)); }
    const S = P.shape;
    let h = -10;
    // A long slope rising toward the light, higher on the left, falling away behind it
    const rise = ss(-25, -175, z) * (1 - ss(-185, -250, z));
    const leftRise = 1 / (1 + Math.exp((x + 22 + 0.25 * (z + 150)) / 26));
    h += rise * (8 + 32 * leftRise) * S.massif;
    // Sharper peak on the left
    h += 20 * S.peak * Math.exp(-((x + 100) ** 2 / (2 * 36 * 36) + (z + 150) ** 2 / (2 * 30 * 30)));
    // Far range behind the light
    const far = Math.exp(-Math.pow((z + 330) / 80, 2));
    if (!ORB.on) h += far * (22 + 26 * fbm(x * 0.006, z * 0.006, 4)) * S.far;
    // Dark foreground ridge
    const fz = z - 2 + 10 * fbm(x * 0.008, 3.1, 3);
    const fore = Math.exp(-Math.pow(fz / 24, 2));
    h += fore * (4 + 7 * fbm(x * 0.012, 7.7, 4) + 4 * (x / 300)) * S.foreground;
    // Wind-carved crests
    const crest = ridged(x * 0.011, z * 0.011, 5);
    h += crest * (5 + 11 * rise + 5 * fore) * S.crests;
    if (ORB.on) {
      const r = Math.hypot(x - ORB.cx, z - ORB.cz), R = ORB.R, floor = -10;
      // Inner relief only inside the camera's circle
      h = floor + (h - floor) * (1 - ss(R - 105, R - 45, r));
      // Far peaks all the way round, outside it
      // They stand farther from the camera than the still view's far range did (right across the circle),
      // so they are made taller by as much, to stand as high on the horizon
      const o = r - (R + 140), ring = Math.exp(-Math.pow(o / (o < 0 ? 60 : 150), 2)), tall = (2 * R + 140) / 400;
      h += ring * ((24 + 30 * fbm(x * 0.006, z * 0.006, 4)) * S.far * tall + crest * 9 * S.crests);
      h += crest * 2.5 * S.crests * (1 - ring);
    }
    return h;
  }

  // =====================================================================
  // Renderer, scene, camera
  // =====================================================================
  // [studio] three.js draws with the studio's own WebGL2 context, into render targets only (never the screen), and
  // leaves no pixel ratio or size on the shared canvas
  const renderer = new THREE.WebGLRenderer({ canvas: host.gl.canvas, context: host.gl, antialias: false });
  renderer.autoClear = true;
  const isGL2 = renderer.capabilities.isWebGL2;
  const rtType = (isGL2 || renderer.extensions.has('OES_texture_half_float')) ? THREE.HalfFloatType : THREE.UnsignedByteType;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(P.camera.fov, Math.max(host.W, 1) / Math.max(host.H, 1), 0.5, 3000);
  const CAM_BASE = new THREE.Vector3(-4, 30, 70);
  const LOOK_BASE = new THREE.Vector3(8, 14, -150);

  // ---------- Height texture ----------
  let hw = 0, hd = 0, hData, heightTex = null, texBuf, terrainVer = 0;
  let terrainReady = false;
  const useFloatTex = isGL2 || renderer.extensions.has('OES_texture_float');
  const hRange = new THREE.Vector2();
  function allocHeights() {
    if (hw === T.segX + 1 && hd === T.segZ + 1) return;
    hw = T.segX + 1; hd = T.segZ + 1;
    hData = new Float32Array(hw * hd);
    if (heightTex) heightTex.dispose();
    if (useFloatTex && isGL2) { texBuf = hData; heightTex = new THREE.DataTexture(texBuf, hw, hd, THREE.RedFormat, THREE.FloatType); }
    else if (useFloatTex) { texBuf = new Float32Array(hw * hd * 4); heightTex = new THREE.DataTexture(texBuf, hw, hd, THREE.RGBAFormat, THREE.FloatType); }
    else { texBuf = new Uint8Array(hw * hd * 4); heightTex = new THREE.DataTexture(texBuf, hw, hd, THREE.RGBAFormat); }
    heightTex.magFilter = heightTex.minFilter = THREE.NearestFilter;
  }

  // Travel: the texture is a belt. Row r of the endless land sits in slot r mod (rows held), so as the land
  // comes on only the rows that newly enter are made, each over the one that just left.
  const TRV_LO = -40, TRV_HI = 140;
  function bakeRow(r) {
    const slot = pmod(r, hd) * hw, zw = T.z0 + r * (T.d / T.segZ), row = travelRow(zw), packed = !useFloatTex;
    for (let u = 0; u < hw; u++) {
      const y = hData[slot + u] = travelH(T.x0 + (u / T.segX) * T.w, zw, row);
      if (texBuf !== hData) texBuf[(slot + u) * 4] = packed ? Math.round(Math.min(Math.max((y - TRV_LO) / (TRV_HI - TRV_LO), 0), 1) * 255) : y;
    }
  }
  const DET_OFF = Array.from({ length: 12 }, () => new THREE.Vector2()), TRV_OFF = [0, 0, 0, 0, 0, 0];
  function travelStep(dt) {
    const dz = T.d / T.segZ;
    if (TRV.on) {
      // The speed can swell with the sound or the beat
      const C = P.camera, snd = Confluence.sound;
      const sig = C.surge === 'beat' ? Math.exp(-5 * (panel.beats() % 1)) : C.surge !== 'off' && snd && snd.level ? snd.level(C.surge) : 0;
      TRV.dist += dt * C.travelSpeed * (1 + C.surgeAmt * sig);
      const row = Math.floor(-TRV.dist / dz);
      if (row !== TRV.row) {
        for (let r = row; r < row + hd; r++) if (r < TRV.row || r >= TRV.row + hd) bakeRow(r);
        TRV.row = row; heightTex.needsUpdate = true; terrainVer++;
      }
    }
    const D = TRV.on ? TRV.dist : 0;
    U.uScroll.value.set(TRV.on ? pmod(-D / dz, hd) : 0, TRV.on ? 1 : 0);
    // The shader's fine relief and surface patterns slide with the land. Their noise repeats every 10000 cells,
    // so each shift is kept inside that (worked out here, where numbers stay exact however far the land has come).
    let ox = 0, oy = -0.03 * D;
    for (let i = 0; i < 12; i++) { DET_OFF[i].set(pmod(ox, 1e4), pmod(oy, 1e4)); const nx = 1.6 * ox - 1.2 * oy; oy = 1.2 * ox + 1.6 * oy; ox = nx; }
    [0.045, 0.17, 0.09, 6, 0.05].forEach((f, i) => { TRV_OFF[i] = pmod(-D * f, 1e4); });
    TRV_OFF[5] = pmod(-D * 0.57 / Math.hypot(0.82, 0.57) * 1.9, 2 * Math.PI);
  }

  function bakeHeights() {
    layoutTerrain(); allocHeights();

    reseed(P.shape.seed);
    if (TRV.on) {
      TRV.row = Math.floor(-TRV.dist / (T.d / T.segZ));
      for (let r = TRV.row; r < TRV.row + hd; r++) bakeRow(r);
      hRange.set(TRV_LO, TRV_HI);
      heightTex.needsUpdate = true; terrainVer++;
      if (terrainReady) pushTerrain();
      return;
    }
    let lo = Infinity, hi = -Infinity;
    for (let v = 0; v < hd; v++) {
      const z = T.z0 + (v / T.segZ) * T.d;
      for (let u = 0; u < hw; u++) {
        const y = heightAt(T.x0 + (u / T.segX) * T.w, z);
        hData[v * hw + u] = y; if (y < lo) lo = y; if (y > hi) hi = y;
      }
    }
    if (texBuf !== hData) {
      const packed = !useFloatTex, span = Math.max(hi - lo, 1e-3);
      for (let i = 0; i < hw * hd; i++) texBuf[i * 4] = packed ? Math.round((hData[i] - lo) / span * 255) : hData[i];
    }
    hRange.set(lo, hi);
    heightTex.needsUpdate = true;
    terrainVer++;                                   // lasers re-measure the ground from this terrain
    if (terrainReady) pushTerrain();
  }
  function pushTerrain() {
    U.uHeight.value = heightTex; U.uGrid.value.set(hw, hd); U.uTerr.value.set(T.x0, T.z0, T.w, T.d);
    U.uCarve.value.set(ORB.cx, ORB.cz, ORB.R, ORB.on ? 1 : 0);
  }
  bakeHeights();

  // ---------- View-adapted grid ----------
  const QUALITY = { low: 420, medium: 700, high: 960, ultra: 1300 };
  function buildGrid(n) {
    const COLS = n, ROWS = n, D0 = 10, D1 = 640, ZC = 70;
    const verts = new Float32Array((COLS + 1) * (ROWS + 1) * 3);
    const grid = new Float32Array((COLS + 1) * (ROWS + 1) * 2);
    for (let r = 0, k2 = 0; r <= ROWS; r++) for (let c = 0; c <= COLS; c++, k2 += 2) { grid[k2] = c; grid[k2 + 1] = r; }
    for (let r = 0, k = 0; r <= ROWS; r++) {
      const D = D0 * Math.pow(D1 / D0, r / ROWS);
      const z = ZC - D, half = 55 + D * 1.05;
      for (let c = 0; c <= COLS; c++, k += 3) { verts[k] = 8 + (c / COLS * 2 - 1) * half; verts[k + 2] = z; }
    }
    const idx = new Uint32Array(COLS * ROWS * 6);
    for (let r = 0, k = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const a = r * (COLS + 1) + c, b = a + 1, d = a + COLS + 1, e = d + 1;
      idx[k++] = a; idx[k++] = b; idx[k++] = d; idx[k++] = b; idx[k++] = e; idx[k++] = d;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.setAttribute('grid', new THREE.BufferAttribute(grid, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  }

  // ---------- Shared uniforms ----------
  const MAX_BEAMS = 48;
  const U = {
    uShape: { value: 0 }, uRingW: { value: 0.18 }, uXW: { value: 0.14 }, uLineN: { value: 9 }, uLineW: { value: 0.12 }, uShapeK: { value: 1 },
    uBeams: { value: Array.from({ length: MAX_BEAMS }, () => new THREE.Vector4()) }, uBeamCount: { value: 0 },
    uBeamWidth: { value: 0.04 }, uBeamGlow: { value: 1 }, uBeamInt: { value: 0 }, uBeamHFade: { value: 0.25 }, uBeamGround: { value: 1 },
    uBeamCol: { value: new THREE.Vector3(1, 1, 1) }, uPxAngle: { value: 0.001 },
    uBeamsB: { value: Array.from({ length: MAX_BEAMS }, () => new THREE.Vector4(1, 1, 0, 0)) },
    uBeamCore: { value: 0.5 }, uBeamHaze: { value: 0 }, uBeamHazeW: { value: 30 },
    uRectC: { value: new THREE.Vector3() }, uRectH: { value: new THREE.Vector2() }, uLight: { value: 1 },
    uHeight: { value: heightTex }, uHRange: { value: hRange }, uGrid: { value: new THREE.Vector2(hw, hd) },
    uPacked: { value: useFloatTex ? 0 : 1 }, uTerr: { value: new THREE.Vector4(T.x0, T.z0, T.w, T.d) },
    uCarve: { value: new THREE.Vector4(8, -150, 220, 0) }, uGridS: { value: 1 },
    uSeedOff: { value: new THREE.Vector2() }, uScroll: { value: new THREE.Vector2() }, uDetOff: { value: DET_OFF }, uTrv: { value: TRV_OFF },
    uDetail: { value: 15 }, uRough: { value: 0.56 }, uErosion: { value: 1 }, uRipple: { value: 1 },
    uDirect: { value: 4.4 }, uFill: { value: 0.22 }, uSpec: { value: 0.8 }, uSparkle: { value: 1 },
    uShadowK: { value: 1 }, uAmbient: { value: 1 }, uCavity: { value: 1 },
    uFog: { value: 0.0028 }, uScatter: { value: 1 }, uHaze: { value: 0.12 },
    uHalo: { value: 1 }, uHaloSize: { value: 1 }, uSky: { value: 1 },
    uLightCol: { value: new THREE.Vector3(1, 1, 1) }, uCore: { value: 0 }, uSkyTint: { value: 0 }, uSide: { value: 1 },
    uWireLines: { value: 0 }, uWireDots: { value: 0 }, uWireOpacity: { value: 0.8 }, uDotSize: { value: 3 },
    uMeshStep: { value: 16 }, uLineWidth: { value: 1 }, uMeshCol: { value: new THREE.Vector3(1, 1, 1) },
    uContour: { value: 0 }, uContourStep: { value: 2.5 }, uContourWidth: { value: 1 }, uContourLit: { value: 0.6 }, uContourScan: { value: 0 },
    uScanCount: { value: 1 }, uScanBehind: { value: 1 }, uScanGlow: { value: 1 }, uScanTrailN: { value: 1 },
    uScanL: { value: Array.from({ length: 16 }, () => new THREE.Vector3()) },   // each line: where it is, how bright, which way it travels
    uScanInt: { value: 0 }, uScanAxis: { value: 1 }, uScanWidth: { value: 0.35 },
    uScanTrail: { value: 12 }, uScanCol: { value: new THREE.Vector3(1, 1, 1) },
    uRectM: { value: new THREE.Matrix3() }, uRectD: { value: 0 }, uRectK: { value: 0 }, uHollow: { value: 0 }, uLightBase: { value: 1 }, uCopyN: { value: 1 },
    uCopies: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },   // every light of the row: where it stands, how bright (0..1)
    uScanO: { value: new THREE.Vector2() }, uProjM: { value: camera.projectionMatrix }, uBeamCast: { value: 1 }, uBeamReach: { value: 1 },
    uScanHaze: { value: 0 }, uScanHazeW: { value: 14 }, uScanGround: { value: 1 },
    uVol: { value: 0 }, uVolH: { value: 40 }, uShafts: { value: 1 }, uVolG: { value: 0.55 }, uPatchy: { value: 0.5 },
    uVolT: { value: 0 }, uVolSteps: { value: 18 }, uVolJ: { value: 0 },
    uGridO: { value: new THREE.Vector2(8, 70) }, uGridF: { value: new THREE.Vector2(0, -1) },
  };

  terrainReady = true;

  const TERRAIN_COMMON = /* glsl */`
    precision highp float;
    uniform sampler2D uHeight; uniform vec2 uGrid; uniform vec2 uHRange; uniform float uPacked; uniform vec4 uTerr;
    uniform vec2 uSeedOff; uniform float uDetail, uRough, uErosion;
    // The mesh is a fan laid out in front of the camera; it is turned to wherever the camera looks
    uniform vec2 uGridO, uGridF; uniform float uGridS; uniform vec4 uCarve;
    vec2 gridXZ(vec3 q){ return uGridO + (uGridF * (70.0 - q.z) + vec2(-uGridF.y, uGridF.x) * (q.x - 8.0)) * uGridS; }
    // Travel mode: the height texture is a belt of rows that the land scrolls through (x: rows scrolled, y: 1 when on),
    // and the fine relief and the surface patterns slide along with it (uDetOff per octave, uTrv per pattern)
    uniform vec2 uScroll; uniform vec2 uDetOff[12]; uniform float uTrv[6];
    vec2 heightCell(vec2 xz){
      vec2 g = clamp((xz - uTerr.xy) / uTerr.zw, 0.0, 1.0) * (uGrid - 1.0);
      g.y = min(g.y, uGrid.y - 1.0 - uScroll.y) + uScroll.x;
      return g;
    }
    float heightTexel(vec2 cell){ return texture2D(uHeight, (vec2(cell.x, mod(cell.y, uGrid.y)) + 0.5) / uGrid).r; }
    float baseH(vec2 xz){
      vec2 g = heightCell(xz); vec2 f = fract(g); vec2 i0 = floor(g);
      float h00 = heightTexel(i0), h10 = heightTexel(i0 + vec2(1.0, 0.0));
      float h01 = heightTexel(i0 + vec2(0.0, 1.0)), h11 = heightTexel(i0 + vec2(1.0, 1.0));
      float h = mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y);
      return uPacked > 0.5 ? mix(uHRange.x, uHRange.y, h) : h;
    }
    float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    vec3 noised(vec2 x){
      vec2 p = floor(x), f = fract(x);
      vec2 u = f*f*f*(f*(f*6.0 - 15.0) + 10.0);
      vec2 du = 30.0*f*f*(f*(f - 2.0) + 1.0);
      float a = hash12(p), b = hash12(p + vec2(1,0)), c = hash12(p + vec2(0,1)), d = hash12(p + vec2(1,1));
      float k1 = b - a, k2 = c - a, k4 = a - b - c + d;
      return vec3(-1.0 + 2.0*(a + k1*u.x + k2*u.y + k4*u.x*u.y), 2.0*du*vec2(k1 + k4*u.y, k2 + k4*u.x));
    }
    const mat2 M2 = mat2(1.6, 1.2, -1.2, 1.6);
    // Erosion-style fbm; octaves finer than the pixel footprint fade out
    float detailH(vec2 xz, float fp, int oct){
      vec2 x = xz * 0.03 + uSeedOff;
      float a = 0.0, b = 0.5, f = 0.03; vec2 d = vec2(0.0);
      for (int i = 0; i < 12; i++){
        if (i >= oct) break;
        vec3 n = noised(x + uDetOff[i]);
        d += n.yz;
        if (f * fp >= 0.5) break;                       // finer than a pixel: this octave and all after it add nothing
        float w = 1.0 - smoothstep(0.2, 0.5, f * fp);
        a += b * w * n.x / (1.0 + uErosion * dot(d, d));
        b *= uRough; x = M2 * x; f *= 2.0;
      }
      // Orbit mode: the small relief is calmed along the camera's path so the path stays clear
      float k = uCarve.w > 0.5 ? mix(0.22, 1.0, smoothstep(40.0, 100.0, abs(length(xz - uCarve.xy) - uCarve.z))) : 1.0;
      return a * uDetail * k;
    }
  `;

  // Signed distance to the light's shape, in world units, centred on the panel
  const SHAPE_GLSL = /* glsl */`
    uniform float uShape, uRingW, uXW, uLineN, uLineW;
    float sdBox2(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
    float sdEllipse(vec2 p, vec2 b){
      float k0 = length(p / b), k1 = length(p / (b * b));
      return k0 < 1e-4 ? -min(b.x, b.y) : k0 * (k0 - 1.0) / k1;
    }
    float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
    float sdShape(vec2 p, vec2 b){
      float m = min(b.x, b.y);
      if (uShape < 0.5) return sdBox2(p, b);
      if (uShape < 1.5) return sdEllipse(p, b);
      if (uShape < 2.5) { float t = max(uRingW * m, 0.02); return abs(sdEllipse(p, max(b - t * 0.5, vec2(0.01)))) - t * 0.5; }
      if (uShape < 3.5) {
        // Two straight diagonal bars cut off by the square's edges: sharp, hard corners, no rounded ends
        float t = max(uXW * m, 0.01);
        float d1 = abs(p.x - p.y) * 0.70710678 - t * 0.5;
        float d2 = abs(p.x + p.y) * 0.70710678 - t * 0.5;
        return max(min(d1, d2), sdBox2(p, b));
      }
      // Stack of thin horizontal lines spanning the panel
      float n = max(uLineN, 1.0);
      float sp = n > 1.0 ? 2.0 * b.y / (n - 1.0) : 0.0;
      float yy = n > 1.0 ? clamp(floor((p.y + b.y) / sp + 0.5), 0.0, n - 1.0) * sp - b.y : 0.0;
      return length(vec2(max(abs(p.x) - b.x, 0.0), abs(p.y - yy))) - uLineW * 0.5;
    }
  `;
  // Vertical laser beams, integrated along a view ray (closest approach to each beam's axis)
  const BEAM_GLSL = /* glsl */`
    uniform vec4 uBeams[${MAX_BEAMS}];     // x, z, bottom height, strength
    uniform vec4 uBeamsB[${MAX_BEAMS}];    // thickness multiplier, touches ground (1/0)
    uniform float uBeamCount, uBeamWidth, uBeamGlow, uBeamInt, uBeamHFade, uBeamGround, uPxAngle, uBeamCore, uBeamHaze, uBeamHazeW, uBeamCast, uBeamReach;
    uniform vec3 uBeamCol;
    vec3 beamsAlong(vec3 ro, vec3 rd, float L){
      vec3 acc3 = vec3(0.0);
      if (uBeamInt <= 0.0) return acc3;
      float acc = 0.0, coreSum = 0.0;
      float dd = max(dot(rd.xz, rd.xz), 1e-6);
      for (int i = 0; i < ${MAX_BEAMS}; i++){
        if (float(i) >= uBeamCount) break;
        vec4 B = uBeams[i];
        if (B.w <= 0.001) continue;
        float t = clamp(dot(B.xy - ro.xz, rd.xz) / dd, 0.0, L);
        vec3 c = ro + rd * t;
        float h = c.y - B.z;
        if (h < -0.5) continue;
        float endSoft = smoothstep(-0.5, 0.5, h);               // clean end where a beam stops in mid-air
        float dist = length(c.xz - B.xy);
        float bw = uBeamWidth * uBeamsB[i].x;
        // Never thinner than ~a third of a pixel, so hairline beams stay crisp instead of vanishing
        float w = max(bw, t * uPxAngle * 0.35);
        float core = exp(-dist * dist / (w * w)) * pow(bw / w, 0.15);
        float halo = exp(-dist / (w * 4.0 + 1.2)) * 0.05 * uBeamGlow;
        float haze = exp(-dist / max(uBeamHazeW, 0.5)) * 0.004 * uBeamHaze;   // wide atmospheric glow
        float fade = exp(-max(h, 0.0) * uBeamHFade * 0.01) * exp(-t * 0.0012) * endSoft * B.w;
        coreSum += core * (0.3 + 0.3 * uBeamGlow) * fade;
        acc += (halo + haze) * fade;
      }
      // Hot white core, coloured halo and haze
      float mx = max(uBeamCol.r, max(uBeamCol.g, uBeamCol.b));
      vec3 coreCol = mix(uBeamCol / max(mx, 1e-4), vec3(1.0), uBeamCore) * mx;
      return (acc * uBeamCol + coreSum * coreCol) * uBeamInt * 4.0;
    }
  `;

  // Haze: mist that the light really shines through. Marched along each view ray, with more samples
  // near the light; ridges between a sample and the light shadow it, which makes the shafts.
  const HAZE_GLSL = /* glsl */`
    uniform float uVol, uVolH, uShafts, uVolG, uPatchy, uVolT, uVolSteps, uVolJ;
    uniform float uRectD, uRectK;                   // the light's half depth, and how far it is a solid (0 flat .. 1)
    uniform float uLightBase, uCopyN; uniform vec4 uCopies[8];
    float baseHN(vec2 xz){
      float h = heightTexel(floor(heightCell(xz) + 0.5));
      return uPacked > 0.5 ? mix(uHRange.x, uHRange.y, h) : h;
    }
    // rgb: light scattered toward the eye (before the light's colour and strength), a: how much of what lies behind gets through
    vec4 hazeAlong(vec3 ro, vec3 rd, float L, vec2 fc){
      if (uVol <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
      float Lm = min(L, 700.0);
      vec3 toC = uRectC - ro;
      float tc = dot(toC, rd);
      float D = max(length(toC - rd * tc), 18.0);
      float a0 = atan(-tc / D), a1 = atan((Lm - tc) / D);
      float n = uVolSteps;
      float j = hash12(fc + fract(uVolJ) * 61.0);
      float T = 1.0, glow = 0.0, tPrev = 0.0;
      float sigma = uVol * 0.0024, g = uVolG, g2 = g * g;
      for (int i = 0; i < 40; i++){
        if (float(i) >= n) break;
        float a = mix(a0, a1, (float(i) + j) / n);
        float t = tc + D * tan(a);
        vec3 s = ro + rd * t;
        float dens = exp(-max(s.y - 2.0, 0.0) / uVolH);
        if (uPatchy > 0.0) {
          float nz = noised(s.xz * 0.011 + vec2(uVolT, uVolT * 0.6)).x * 0.65
                   + noised(s.xz * 0.029 + vec2(s.y * 0.03 - uVolT * 1.7, uVolT)).x * 0.35;
          dens *= max(1.0 + uPatchy * 1.5 * nz, 0.0);
        }
        dens *= sigma;
        T *= exp(-dens * (t - tPrev)); tPrev = t;
        if (dens < sigma * 0.004) continue;              // above the mist: nothing to light
        vec3 ql = (s - uRectC) * uRectM;
        vec3 lp = uRectC + uRectM * clamp(ql, -vec3(uRectH, uRectD), vec3(uRectH, uRectD));
        vec3 Lv = lp - s; float d = max(length(Lv), 0.5); vec3 Ld = Lv / d;
        float emit = uSide == 0.0 ? 1.0 : mix(clamp(-dot(Ld, uRectM[2]) * uSide * 1.1 + 0.05, 0.0, 1.0), 1.0, uRectK);
        float att = emit / (1.0 + d * d * 0.0003);
        float sh = 1.0;
        if (uShafts > 0.0 && att > 0.003) {
          vec3 c = mix(lp, uRectC, 0.35) - s;
          for (int k = 0; k < 6; k++){
            vec3 q = s + c * (0.04 + 0.16 * (float(k) + j));
            sh = min(sh, clamp((q.y - baseHN(q.xz)) / 5.0 + 0.6, 0.0, 1.0));
            if (sh <= 0.0) break;
          }
          sh = mix(1.0, sh, uShafts);
        }
        float ph = (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * dot(rd, Ld), 1.5);
        float w = (a1 - a0) * (D * D + (t - tc) * (t - tc)) / (D * n);
        glow += T * dens * att * sh * ph * w;
      }
      return vec4(vec3(glow), T);
    }
  `;

  // The scanner's sheets of light glowing in the mist, summed along a view ray (as the lasers' beams are)
  const SCAN_DECL = /* glsl */`uniform float uScanInt, uScanAxis, uScanCount; uniform vec3 uScanCol; uniform vec3 uScanL[16]; uniform vec2 uScanO;
    // Where a point is along the sweep: sideways, in depth, in height, or its distance from the light (rings spreading out)
    float scanCoord(vec3 p){ return uScanAxis < 0.5 ? p.x : (uScanAxis < 1.5 ? p.z : (uScanAxis < 2.5 ? p.y : length(p.xz - uScanO))); }
    float scanFacing(vec3 N, vec3 p){ return uScanAxis < 0.5 ? N.x : (uScanAxis < 1.5 ? N.z : (uScanAxis < 2.5 ? N.y : dot(N.xz, normalize(p.xz - uScanO + 1e-4)))); }
  `;
  // The glow left behind the lines: of the lead line, or of every line ("trail on every line", constant flow).
  // Each line's trail fades to exactly zero three trail lengths behind that line, and fades with its line.
  const SCAN_TRAIL = /* glsl */`
    uniform float uScanTrail, uScanBehind, uScanTrailN;
    float scanTrailAt(float coord){
      float tr = 0.0;
      for (int i = 0; i < 16; i++) {
        if (float(i) >= uScanTrailN) break;
        vec3 l = uScanL[i];
        float bi = -(coord - l.x) * l.z;                           // > 0 where this line has already passed
        float x = uScanBehind > 0.5 ? bi : abs(bi);
        float tv = (uScanBehind > 0.5 && bi <= 0.0) ? 0.0 : max((exp(-x / uScanTrail) - 0.05) / 0.95, 0.0);
        tr = max(tr, tv * l.y);
      }
      return tr;
    }
  `;
  const SCAN_GLSL = /* glsl */`
    uniform float uScanHaze, uScanHazeW, uScanGround;
    vec3 scanAlong(vec3 ro, vec3 rd, float L){
      if (uScanInt <= 0.0 || uScanHaze <= 0.0 || uScanAxis > 2.5) return vec3(0.0);     // rings have no glow in the haze
      float c0 = uScanAxis < 0.5 ? ro.x : (uScanAxis < 1.5 ? ro.z : ro.y);
      float dc = uScanAxis < 0.5 ? rd.x : (uScanAxis < 1.5 ? rd.z : rd.y);
      float W = max(uScanHazeW, 0.5), acc = 0.0, Le = min(L, 600.0) / 5.0;
      for (int i = 0; i < 16; i++){
        if (float(i) >= uScanCount) break;
        vec3 sl = uScanL[i];
        if (sl.y <= 0.0) continue;
        float u0 = c0 - sl.x, line = 0.0;
        // The ray in five stretches: exp(-distance to the sheet / W) added up exactly along each,
        // weighed by the mist and the distance at its middle (so nothing jumps as a ray turns past the sheet)
        for (int k = 0; k < 5; k++){
          float ua = u0 + dc * Le * float(k), ub = ua + dc * Le;
          float g = abs(dc) < 1e-3 ? Le * exp(-abs(ua) / W)
                  : W / abs(dc) * abs(sign(ub) * (1.0 - exp(-abs(ub) / W)) - sign(ua) * (1.0 - exp(-abs(ua) / W)));
          float tm = Le * (float(k) + 0.5);
          line += g * exp(-max(ro.y + rd.y * tm - 2.0, 0.0) / uVolH) * exp(-tm * 0.0025);
        }
        acc += min(line, 90.0) * sl.y;
      }
      return uScanCol * acc * 0.003 * uScanHaze * uScanInt;
    }
  `;

  const terrainMat = new THREE.ShaderMaterial({
    extensions: { derivatives: true },
    uniforms: U,
    vertexShader: TERRAIN_COMMON + /* glsl */`
      attribute vec2 grid;
      varying vec3 vPos; varying vec2 vGrid;
      void main(){
        vGrid = grid;
        vec3 p = position; p.xz = gridXZ(position);
        p.y = baseH(p.xz) + detailH(p.xz, 0.0, 5);
        vPos = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: TERRAIN_COMMON + BEAM_GLSL + /* glsl */`
      uniform vec3 uRectC; uniform vec2 uRectH; uniform float uLight, uShapeK; uniform vec3 uLightCol; uniform float uSide; uniform mat3 uRectM;
` + HAZE_GLSL + /* glsl */`
      uniform float uRipple, uDirect, uFill, uSpec, uSparkle, uShadowK, uAmbient, uCavity, uFog, uScatter, uHaze;
      uniform float uWireLines, uWireDots, uWireOpacity, uDotSize, uMeshStep, uLineWidth; uniform vec3 uMeshCol;
      uniform float uContour, uContourStep, uContourWidth, uContourLit, uContourScan;
      uniform float uScanWidth, uScanGlow;
` + SCAN_DECL + SCAN_GLSL + SCAN_TRAIL + /* glsl */`
      varying vec3 vPos; varying vec2 vGrid;
      // Anti-aliased line: 1 on a line of value v at integer crossings, width in pixels
      float isoLine(float v, float widthPx){
        float fw = max(fwidth(v), 1e-5);
        float dist = abs(fract(v - 0.5) - 0.5) / fw;
        return (1.0 - smoothstep(widthPx * 0.5, widthPx * 0.5 + 1.0, dist)) * (1.0 - smoothstep(0.25, 0.6, fw));
      }
      void main(){
        vec2 xz = vPos.xz;
        float fp = max(length(fwidth(xz)), 1e-3);

        float be = uTerr.z / (uGrid.x - 1.0);
        vec2 gB = vec2(baseH(xz + vec2(be, 0.0)) - baseH(xz - vec2(be, 0.0)),
                       baseH(xz + vec2(0.0, be)) - baseH(xz - vec2(0.0, be))) / (2.0 * be);
        float e = clamp(fp * 0.5, 0.02, 1.5);
        float d0 = detailH(xz, fp, 12);
        vec2 gD = vec2(detailH(xz + vec2(e, 0.0), fp, 12) - d0, detailH(xz + vec2(0.0, e), fp, 12) - d0) / e;

        // Wind ripples
        vec2 wd = normalize(vec2(0.82, 0.57));
        float warp = noised(xz * 0.045 + vec2(0.0, uTrv[0])).x * 7.0 + noised(xz * 0.17 + vec2(3.0, 3.0 + uTrv[1])).x * 2.0;
        float freq = 1.9;
        float ph = dot(xz, wd) * freq + warp + uTrv[5];
        float gentle = 1.0 - smoothstep(0.35, 0.9, length(gB + gD));
        float rw = (1.0 - smoothstep(0.12, 0.35, freq / 6.283 * fp)) * gentle;
        float breakup = smoothstep(-0.3, 0.6, noised(xz * 0.09 + vec2(11.0, 11.0 + uTrv[2])).x);
        vec2 gR = wd * cos(ph) * freq * 0.045 * rw * breakup * uRipple;

        vec3 N = normalize(vec3(-(gB.x + gD.x + gR.x), 1.0, -(gB.y + gD.y + gR.y)));
        float hFull = baseH(xz) + d0;
        vec3 p = vec3(xz.x, hFull, xz.y);

        // Nearest point of the light, found in the light's own frame (it can be spun and turned)
        vec3 ql = (p - uRectC) * uRectM;
        vec3 lp = uRectC + uRectM * clamp(ql, -vec3(uRectH, uRectD), vec3(uRectH, uRectD));
        vec3 Lv = lp - p; float d = length(Lv); vec3 L = Lv / d;
        vec3 sTarget = mix(lp, uRectC, 0.35);
        vec3 Ls = normalize(sTarget - p); float ds = length(sTarget - p);

        // One-sided panels emit from one face only, with a soft cosine falloff toward the edge-on angle
        float emit = uSide == 0.0 ? 1.0 : mix(sqrt(clamp(-dot(L, uRectM[2]) * uSide, 0.0, 1.0)), 1.0, uRectK);   // a solid also shines from its sides
        float att = uLight * uShapeK * emit / (1.0 + d*d*0.00012);
        float wrapL = max(dot(N, L) * 0.5 + 0.5, 0.0);

        // Shadows are the costly part: only march them where the light reaches at all, and stop once fully shadowed
        float sh = 1.0;
        if (att * wrapL > 0.0004) {
          float t = 0.25;
          for (int i = 0; i < 12; i++){
            vec3 s = p + Ls * t;
            float hh = baseH(s.xz) + detailH(s.xz, max(fp, t * 0.02), 7);
            sh = min(sh, 9.0 * uShadowK * (s.y - hh + 0.06) / t);
            if (sh <= 0.0) break;
            t *= 1.6;
          }
          t = 28.0;
          if (sh > 0.0) for (int i = 0; i < 36; i++){
            if (t > ds) break;
            vec3 s = p + Ls * t;
            sh = min(sh, 5.0 * uShadowK * (s.y - baseH(s.xz) + 1.5) / t);
            if (sh <= 0.0) break;
            t += max(1.5, t * 0.08);
          }
          sh = clamp(sh, 0.0, 1.0); sh = sh * sh * (3.0 - 2.0 * sh);
        }

        float cav = clamp(1.0 + (d0 - detailH(xz, fp, 3)) * 0.12 * uCavity, 0.2, 1.0);
        float ndl = max(dot(N, L), 0.0);
        float direct = pow(ndl, 1.3) * att * sh * uDirect;
        // The other lights of a row light the land more simply: no fine shadows, only a coarse check for ridges in between
        for (int i = 1; i < 8; i++){
          if (float(i) >= uCopyN) break;
          vec4 cp = uCopies[i];
          if (cp.w <= 0.0) continue;
          vec3 qc = (p - cp.xyz) * uRectM;
          vec3 lc = cp.xyz + uRectM * clamp(qc, -vec3(uRectH, uRectD), vec3(uRectH, uRectD));
          vec3 Lc = lc - p; float dc = length(Lc); Lc /= dc;
          float ec = uSide == 0.0 ? 1.0 : mix(sqrt(clamp(-dot(Lc, uRectM[2]) * uSide, 0.0, 1.0)), 1.0, uRectK);
          float ac = uLightBase * uShapeK * ec * cp.w / (1.0 + dc * dc * 0.00012);
          if (ac < 0.002) continue;
          float sc = 1.0;
          for (int k = 1; k <= 4; k++){ vec3 q = p + (lc - p) * (float(k) / 5.0); sc = min(sc, clamp((q.y - baseHN(q.xz)) / 4.0 + 0.6, 0.0, 1.0)); }
          direct += pow(max(dot(N, Lc), 0.0), 1.3) * ac * sc * uDirect;
        }
        float fill = wrapL * wrapL * att * uFill * (0.4 + 0.6 * sh);
        vec3 V = normalize(cameraPosition - p);
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 48.0) * att * sh * uSpec;
        float glint = step(0.9965, hash12(floor(xz * 6.0 + vec2(0.0, uTrv[3])))) * pow(max(dot(N, H), 0.0), 8.0) * att * sh * 3.0
                      * (1.0 - smoothstep(0.05, 0.2, fp)) * uSparkle;
        float amb = (0.008 + 0.022 * max(N.y, 0.0)) * cav * uAmbient;
        float albedo = 0.91 + 0.09 * noised(xz * 0.05 + vec2(0.0, uTrv[4])).x;
        vec3 col = albedo * (direct * mix(0.75, 1.0, cav) + fill * cav) * uLightCol + vec3(albedo * amb) + (spec + glint) * uLightCol;

        vec3 ray = normalize(p - cameraPosition);
        vec3 toL = normalize(uRectC - cameraPosition);
        float cosA = max(dot(ray, toL), 0.0);
        float dist = length(p - cameraPosition);
        float fog = 1.0 - exp(-dist * uFog);
        float scatter = (pow(cosA, 80.0) * 0.32 + pow(cosA, 14.0) * 0.08 + pow(cosA, 3.0) * 0.015) * uLight * uShapeK * uScatter * (uSide < 0.0 ? 0.45 : 1.0);
        vec3 fogCol = vec3(0.012) + scatter * uLightCol;
        float haze = exp(-max(p.y - 4.0, 0.0) * 0.08) * exp(-length(p.xz - uRectC.xz) * 0.015) * uHaze * min(uLight, 1.0);
        col = mix(col, fogCol, clamp(fog + haze, 0.0, 1.0));
        float clear = 1.0 - clamp(fog, 0.0, 1.0) * 0.75;
        vec4 hz = hazeAlong(cameraPosition, ray, dist, gl_FragCoord.xy);
        col = col * hz.a + hz.rgb * 2.2 * uLight * uShapeK * uLightCol + vec3(0.012) * (1.0 - hz.a);
        clear *= hz.a;

        // Lasers: bright spot and a little light where each beam meets the ground, then the beams themselves
        if (uBeamInt > 0.0) {
          vec3 gl = vec3(0.0);
          for (int i = 0; i < ${MAX_BEAMS}; i++){
            if (float(i) >= uBeamCount) break;
            vec4 B = uBeams[i];
            if (B.w <= 0.001) continue;
            vec2 dv = p.xz - B.xy; float d2 = dot(dv, dv);
            float spot = exp(-d2 / (0.5 + uBeamWidth * uBeamWidth * 40.0));
            gl += spot * 1.2 * uBeamsB[i].y * B.w * uBeamGround;
            // Each beam is a standing line of light: it lights the slopes facing it, far across the land,
            // and ridges in between block it
            float by = max(p.y + 3.0, B.z);
            vec3 tb = vec3(B.x, by, B.y) - p; float db = length(tb); tb /= db;
            float fall = 1.0 / (1.0 + db * 0.07 / uBeamReach + db * db * 0.0012 / (uBeamReach * uBeamReach));
            if (fall * B.w * uBeamCast > 0.004) {
              float lit = pow(max(dot(N, tb), 0.0), 1.2) + 0.12 * max(dot(N, tb) * 0.5 + 0.5, 0.0);
              float occ = 1.0;
              for (int k = 1; k < 4; k++){
                vec3 q = p + tb * db * (0.22 * float(k));
                occ = min(occ, clamp((q.y - baseHN(q.xz)) / 3.0 + 0.7, 0.0, 1.0));
              }
              // strong beams fade out as they rise
              gl += lit * fall * occ * B.w * 0.9 * uBeamCast * exp(-max(by - B.z, 0.0) * uBeamHFade * 0.01);
            }
          }
          col += albedo * gl * uBeamCol * uBeamInt * clear;
          vec3 rdv = p - cameraPosition; float Lr = length(rdv);
          col += beamsAlong(cameraPosition, rdv / Lr, Lr);
        }

        // Scanner: razor-thin sheets of light sweeping along X or Z; extra lines follow the lead one
        float scanReveal = 0.0;
        if (uScanInt > 0.0) {
          float coord = scanCoord(p);
          float fwc = max(fwidth(coord), 1e-4);
          // Lines thinner than a pixel stay visible as hairlines and dim gently instead of vanishing
          float wdt = max(uScanWidth, fwc * 0.3);
          float thin = pow(uScanWidth / wdt, 0.15);
          float lines = 0.0, lampS = 0.0;
          float nAx = scanFacing(N, p);
          for (int i = 0; i < 16; i++) {
            if (float(i) >= uScanCount) break;
            vec3 sl = uScanL[i];
            if (sl.y <= 0.0) continue;
            float dd = coord - sl.x;
            // Each sheet also lights the ground near it, on the slopes that face it
            lampS += max(-sign(dd) * nAx * 0.75 + 0.25, 0.0) / (1.0 + dd * dd * 0.02) * sl.y;
            float g = dd * dd / (wdt * wdt);
            float halo = exp(-g / 16.0) * 0.12 * uScanGlow;
            // In "behind only" mode the soft halo never spills ahead of its line
            if (uScanBehind > 0.5) halo *= step(0.0, -dd * sl.z);
            // Glow also sets how far the core overdrives into bloom; at 0 the line stays a crisp, unbloomed stroke
            lines += (exp(-g) * thin * (0.25 + 0.25 * uScanGlow) + halo) * sl.y;
          }
          float trail = 0.0;
          if (uScanTrail > 0.0) trail = scanTrailAt(coord);
          scanReveal = trail;
          float facing = 0.55 + 0.45 * abs(nAx) + 0.2 * N.y;
          col += uScanCol * (lines * 6.0 + trail * 0.16 * facing + lampS * 0.3 * uScanGround) * uScanInt * clear;
          col += scanAlong(cameraPosition, ray, dist);
        }

        // Topographic lines: everywhere, and/or glowing inside the scanner's trail
        if (uContour > 0.0 || (uContourScan > 0.0 && scanReveal > 0.0)) {
          float cl = isoLine(vPos.y / uContourStep, uContourWidth);
          if (uContour > 0.0) {
            float litK = clamp((direct + fill * 3.0) * 1.5, 0.0, 1.0);
            col = mix(col, vec3(0.85), cl * uContour * mix(1.0, 0.15 + 0.85 * litK, uContourLit) * clear);
          }
          col += uScanCol * cl * scanReveal * uContourScan * uScanInt * 1.4 * clear;
        }

        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  let terrain = new THREE.Mesh(buildGrid(QUALITY[P.surface.quality] || 960), terrainMat);
  terrain.frustumCulled = false;
  scene.add(terrain);

  // ---------- Simplified mesh overlay: real points and straight edges on a subset of the vertices ----------
  // In Travel the overlay is an even grid that belongs to the land: its rows slide toward the camera with it
  // (OV.sz = one row's depth; the shader shifts the grid by the distance travelled, modulo that, so a row that
  // passes the camera is the next one coming). Elsewhere it is every Nth vertex of the view-shaped mesh.
  const OV = { sz: 0, far: 0, trv: false };
  function buildOverlayGeo(n, step) {
    const D0 = 10, D1 = 640, ZC = 70;
    const trv = TRV.on, far = -T.z0;
    let cols = Math.floor(n / step), rows = Math.floor(n / step), sz = 0, sx = 0;
    if (trv) {
      sz = Math.max(step * 0.45, (far + 90) / 420); rows = Math.ceil((far + 90) / sz);
      sx = Math.max(sz * 1.5, T.w * 0.9 / 300); cols = Math.ceil(T.w * 0.9 / sx);
    }
    OV.sz = sz; OV.far = far; OV.trv = trv;
    const pos = new Float32Array((cols + 1) * (rows + 1) * 3);
    for (let rr = 0, k = 0; trv && rr <= rows; rr++)
      for (let cc = 0; cc <= cols; cc++, k += 3) { pos[k] = 8 + (cc - cols / 2) * sx; pos[k + 2] = ZC + 2 * sz - rr * sz; }
    for (let rr = 0, k = 0; !trv && rr <= rows; rr++) {
      const D = D0 * Math.pow(D1 / D0, (rr * step) / n);
      const z = ZC - D, half = 55 + D * 1.05;
      for (let cc = 0; cc <= cols; cc++, k += 3) { pos[k] = 8 + ((cc * step) / n * 2 - 1) * half; pos[k + 2] = z; }
    }
    const lines = [];
    const at = (cc, rr) => rr * (cols + 1) + cc;
    for (let rr = 0; rr <= rows; rr++) for (let cc = 0; cc <= cols; cc++) {
      if (cc < cols) lines.push(at(cc, rr), at(cc + 1, rr));
      if (rr < rows) lines.push(at(cc, rr), at(cc, rr + 1));
      if (cc < cols && rr < rows) lines.push(at(cc + 1, rr), at(cc, rr + 1));   // same diagonal as the terrain triangles
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(lines), 1));
    return g;
  }
  U.uPR = { value: 1 }; U.uDotPersp = { value: 1 }; U.uOv = { value: new THREE.Vector3() };
  Object.assign(U, { uDotsBase: { value: 0 }, uWiresBase: { value: 0 }, uDotsScan: { value: 0 }, uWiresScan: { value: 0 }, uMeshScanGrow: { value: 1.5 } });
  const OVERLAY_VS = TERRAIN_COMMON + /* glsl */`
    uniform float uDotSize, uPR, uFog, uDotPersp, uMeshScanGrow, uDotsScan;
    uniform vec3 uOv;                               // Travel: 1, how far the grid has slid, where the land ends
    ` + SCAN_DECL + SCAN_TRAIL + /* glsl */`
    varying float vFade, vReveal;
    void main(){
      vec3 p = position; p.xz = uOv.x > 0.5 ? position.xz + vec2(0.0, uOv.y) : gridXZ(position);
      p.y = baseH(p.xz) + detailH(p.xz, 0.0, 5) + 0.35;
      vFade = 1.0 - (1.0 - exp(-length(p - cameraPosition) * uFog)) * 0.75;
      if (uOv.x > 0.5) vFade *= smoothstep(-uOv.z, -uOv.z + 140.0, p.z);   // rows come out of the distance softly
      // Same trail as the topographic lines, so revealed vertices always clear out after the scan passes
      vReveal = 0.0;
      if (uScanInt > 0.0 && uScanTrail > 0.0) {
        float coord = scanCoord(p);
        vReveal = scanTrailAt(coord);
      }
      vec4 mv = viewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      // With perspective on, the size slider is the size at 120 units from the camera
      float scale = uDotPersp > 0.5 ? 120.0 / max(-mv.z, 1.0) : 1.0;
      gl_PointSize = clamp(uDotSize * uPR * scale * (1.0 + (uMeshScanGrow - 1.0) * vReveal * step(0.5, uDotsScan)), 0.5, 96.0);
    }`;
  const pointMat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, vertexShader: OVERLAY_VS,
    fragmentShader: `uniform vec3 uMeshCol, uScanCol; uniform float uWireOpacity, uDotsBase, uDotsScan, uScanInt; varying float vFade, vReveal;
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = 1.0 - smoothstep(0.75, 1.0, d);
        if (a <= 0.0) discard;
        float base = uDotsBase * uWireOpacity, rev = vReveal * step(0.001, uDotsScan) * min(uScanInt, 1.0);
        float tot = base + rev;
        if (tot <= 0.002) discard;
        // Opacity follows the trail fade; the brightness slider only changes how hot the colour is
        vec3 col = (uMeshCol * base + uScanCol * uDotsScan * rev) / tot;
        gl_FragColor = vec4(col, a * min(tot, 1.0) * vFade);
      }`,
  });
  const lineMat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, vertexShader: OVERLAY_VS,
    fragmentShader: `uniform vec3 uMeshCol, uScanCol; uniform float uWireOpacity, uWiresBase, uWiresScan, uScanInt; varying float vFade, vReveal;
      void main(){
        float base = uWiresBase * uWireOpacity * 0.6, rev = vReveal * step(0.001, uWiresScan) * min(uScanInt, 1.0) * 0.8;
        float tot = base + rev;
        if (tot <= 0.002) discard;
        vec3 col = (uMeshCol * base + uScanCol * uWiresScan * rev) / tot;
        gl_FragColor = vec4(col, min(tot, 1.0) * vFade);
      }`,
  });
  let overlayGeo = buildOverlayGeo(QUALITY[P.surface.quality] || 960, P.overlay.meshStep);
  const meshPoints = new THREE.Points(overlayGeo, pointMat);
  const meshLines = new THREE.LineSegments(overlayGeo, lineMat);
  meshPoints.frustumCulled = meshLines.frustumCulled = false;
  meshPoints.renderOrder = meshLines.renderOrder = 2;
  scene.add(meshLines, meshPoints);
  function rebuildOverlay() {
    const old = overlayGeo;
    overlayGeo = buildOverlayGeo(QUALITY[P.surface.quality] || 960, Math.max(1, Math.round(P.overlay.meshStep)));
    meshPoints.geometry = overlayGeo; meshLines.geometry = overlayGeo; old.dispose();
  }

  // ---------- Sky + halo ----------
  const skyMat = new THREE.ShaderMaterial({
    uniforms: U, depthWrite: false,
    vertexShader: `varying vec3 vPos; void main(){ vPos=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.0);} `,
    fragmentShader: TERRAIN_COMMON + SHAPE_GLSL + BEAM_GLSL + /* glsl */`
      uniform vec3 uRectC; uniform vec2 uRectH; uniform float uLight, uHalo, uHaloSize, uSky, uSkyTint, uSide, uShapeK; uniform vec3 uLightCol; uniform mat3 uRectM; varying vec3 vPos;
` + HAZE_GLSL + SCAN_DECL + SCAN_GLSL + /* glsl */`
      // The glow of one light in the sky: x close to it (in its colour), y the wide glow
      vec2 haloOf(vec3 C, vec3 ro, vec3 rd){
        vec3 rol = (ro - C) * uRectM, rdl = rd * uRectM;         // the view ray in the light's own frame
        float t = -rol.z / rdl.z;
        vec2 hit = (rol + rdl * t).xy;
        float sd = max(sdShape(hit, uRectH), 0.0) / uHaloSize;
        // Seen from the side the panel is a sliver and its glow thins out; from behind a one-sided light barely glows
        vec3 toP = normalize(C - ro);
        float tz = dot(toP, uRectM[2]);
        float seen = (t > 0.0 ? 1.0 : 0.0) * smoothstep(0.0, 0.5, abs(tz));
        if (uSide != 0.0) seen *= mix(0.12, 1.0, smoothstep(-0.15, 0.15, -tz * uSide));
        // A light with depth glows from every side: measure from the solid instead of from the flat panel
        if (uRectK > 0.0) {
          float tb = -dot(rol, rdl);
          float sdB = length(max(abs(rol + rdl * max(tb, 0.0)) - vec3(uRectH, uRectD), 0.0)) / uHaloSize;
          sd = mix(sd, sdB, uRectK); seen = mix(seen, tb > 0.0 ? 1.0 : 0.0, uRectK);
        }
        float gNear = exp(-sd/8.0)*0.35;
        float gWide = exp(-sd/30.0)*0.28 + exp(-sd/100.0)*0.14 + exp(-sd/320.0)*0.045;
        // Back-facing light: brighter rim, spilling past the panel's edges
        if (uSide < 0.0) { gNear *= 1.5; gWide *= 0.8; }
        return vec2(gNear, gWide) * seen;
      }
      void main(){
        vec3 ro = cameraPosition, rd = normalize(vPos - cameraPosition);
        vec2 hl = haloOf(uRectC, ro, rd) * uLight;
        for (int i = 1; i < 8; i++){
          if (float(i) >= uCopyN) break;
          if (uCopies[i].w > 0.0) hl += haloOf(uCopies[i].xyz, ro, rd) * uLightBase * uCopies[i].w;
        }
        float gNear = hl.x, gWide = hl.y;
        float horizon = exp(-max(vPos.y, 0.0) / uGridS * 0.004) * 0.018 * uSky;   // the backdrop stands farther off in Orbit
        vec3 halo = gNear * uLightCol + gWide * mix(vec3(1.0), uLightCol, uSkyTint);
        vec3 beams = beamsAlong(ro, rd, length(vPos - ro));
        vec3 col = vec3(0.004 * uSky + horizon) + halo * uHalo * uShapeK;
        vec4 hz = hazeAlong(ro, rd, 700.0, gl_FragCoord.xy);
        col = col * hz.a + hz.rgb * 2.2 * uLight * uShapeK * uLightCol + vec3(0.012) * (1.0 - hz.a);
        gl_FragColor = vec4(col + beams + scanAlong(ro, rd, 700.0), 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(6000, 3000), skyMat);
  sky.position.set(0, 400, -560);
  scene.add(sky);

  // ---------- The light ----------
  // One flat panel and one solid for each light of a row (uW: that light's own brightness, 0..1)
  const rects = [], slabs = [];
  for (let i = 0; i < 8; i++) {
    const uni = Object.assign({}, U, { uW: { value: 1 } });
    const rectMat = new THREE.ShaderMaterial({
      uniforms: uni,
      extensions: { derivatives: true },
      transparent: true, depthWrite: true,
      vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vW=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0);} `,
      side: THREE.DoubleSide,
      fragmentShader: SHAPE_GLSL + BEAM_GLSL + `uniform float uLightBase, uW, uCore, uSide; uniform vec2 uRectH; uniform vec3 uLightCol; varying vec2 vUv; varying vec3 vW;
      void main(){
        vec2 p = (vUv - 0.5) * 2.0 * uRectH;
        float d = sdShape(p, uRectH);
        float px = max(length(fwidth(p)), 1e-5);
        // Coverage-based edge: shapes thinner than a pixel still draw as a hairline
        float mask = clamp(0.5 - d / px, 0.0, 1.0);
        if (mask <= 0.0) discard;
        vec3 rdv = vW - cameraPosition; float L = length(rdv);
        vec3 beams = beamsAlong(cameraPosition, rdv / L, L);
        bool emits = uSide == 0.0 || (uSide > 0.0 ? gl_FrontFacing : !gl_FrontFacing);
        if (!emits) { gl_FragColor = vec4(vec3(0.0015) + beams, mask); return; }
        float mx = max(uLightCol.r, max(uLightCol.g, uLightCol.b));
        vec3 hueCol = uLightCol / max(mx, 1e-4);          // full-strength version of the colour
        vec3 tint = mix(hueCol, vec3(1.0), uCore);
        gl_FragColor = vec4(tint * 6.0 * uLightBase * uW + beams, mask); }`,
    });
    const rect = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), rectMat);
    rect.rotation.order = 'YXZ';                  // turned about the upright axis, tilted, then spun in its own plane
    scene.add(rect); rects.push(rect);
    // With depth the shape is a solid (a panel becomes a box, a circle a drum, a ring a tube). Its box is drawn
    // and the shape found inside it by stepping along each view ray. Faces shine as "Shines toward" says; the
    // walls between them glow dimmer, so the solid reads as one. Edges only: just its outlines, as glowing bars.
    const slabMat = new THREE.ShaderMaterial({
      uniforms: uni,
      extensions: { fragDepth: true },
      vertexShader: `varying vec3 vW, vC; void main(){ vW=(modelMatrix*vec4(position,1.0)).xyz; vC=(modelMatrix*vec4(0.0,0.0,0.0,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0);} `,
      fragmentShader: SHAPE_GLSL + BEAM_GLSL + /* glsl */`
      uniform float uLightBase, uW, uCore, uSide, uRectD, uHollow; uniform vec2 uRectH; uniform vec3 uLightCol; uniform mat3 uRectM; uniform mat4 uProjM; varying vec3 vW, vC;
      float sdFrame(vec3 p, vec3 b, float e){
        p = abs(p) - b; vec3 q = abs(p + e) - e;
        return min(min(length(max(vec3(p.x, q.y, q.z), 0.0)) + min(max(p.x, max(q.y, q.z)), 0.0),
                       length(max(vec3(q.x, p.y, q.z), 0.0)) + min(max(q.x, max(p.y, q.z)), 0.0)),
                       length(max(vec3(q.x, q.y, p.z), 0.0)) + min(max(q.x, max(q.y, p.z)), 0.0));
      }
      float sdSolid(vec3 q){
        if (uHollow > 0.0) {
          if (uShape < 0.5) return sdFrame(q, vec3(uRectH, uRectD), uHollow);
          return length(vec2(sdShape(q.xy, uRectH), abs(q.z) - uRectD)) - uHollow * 0.5;     // the outline of each face, as a wire
        }
        vec2 w = vec2(sdShape(q.xy, uRectH), abs(q.z) - uRectD); return min(max(w.x, w.y), 0.0) + length(max(w, 0.0));
      }
      void main(){
        vec3 rdW = normalize(vW - cameraPosition);
        vec3 ro = (vW - vC) * uRectM, rd = rdW * uRectM;
        float eps = 0.0004 * length(vW - cameraPosition) + 0.01, tMax = 2.0 * length(vec3(uRectH, uRectD)) + 4.0 * uHollow + 1.0, t = 0.0;
        bool hit = false;
        for (int i = 0; i < 72; i++){
          float d = sdSolid(ro + rd * t);
          if (d < eps) { hit = true; break; }
          t += d * 0.85;
          if (t > tMax) break;
        }
        if (!hit) discard;
        vec3 q = ro + rd * t;
        vec3 hw = vC + uRectM * q;
        vec4 clip = uProjM * viewMatrix * vec4(hw, 1.0);
        gl_FragDepthEXT = clip.z / clip.w * 0.5 + 0.5;
        float L = length(hw - cameraPosition);
        vec3 beams = beamsAlong(cameraPosition, rdW, L);
        bool face = uHollow > 0.0 || abs(q.z) - uRectD > sdShape(q.xy, uRectH);
        float k = uHollow > 0.0 ? 1.0 : face ? ((uSide == 0.0 || q.z * uSide > 0.0) ? 1.0 : 0.0) : 0.16;
        float mx = max(uLightCol.r, max(uLightCol.g, uLightCol.b));
        vec3 hueCol = uLightCol / max(mx, 1e-4);
        vec3 tint = mix(hueCol, vec3(1.0), uCore * (face ? 1.0 : 0.3));
        gl_FragColor = vec4(vec3(0.0015) + tint * 6.0 * uLightBase * uW * k + beams, 1.0); }`,
    });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), slabMat);
    slab.rotation.order = 'YXZ'; slab.visible = false;
    scene.add(slab); slabs.push(slab);
  }
  const rect = rects[0];

  // =====================================================================
  // Post: bloom, monochrome grade, grain, vignette, signal tear
  // =====================================================================
  const mkRT = (w, h, depth) => new THREE.WebGLRenderTarget(Math.max(w, 1), Math.max(h, 1), {
    type: rtType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: depth, stencilBuffer: false,
  });
  let W, H, rtScene, rtDof, bloomA1, bloomB1, bloomA2, bloomB2, streakSrc, streakH, streakV, prevA, prevB;
  function allocTargets() {
    const s = P.image.scale;   // [studio] the layer's size times Render resolution
    W = Math.max(2, Math.floor(host.W * s)); H = Math.max(2, Math.floor(host.H * s));
    if (rtScene && rtScene.depthTexture) rtScene.depthTexture.dispose();
    [rtScene, rtDof, bloomA1, bloomB1, bloomA2, bloomB2, streakSrc, streakH, streakV, prevA, prevB].forEach(r => r && r.dispose());
    rtScene = mkRT(W, H, true);
    if (isGL2) { rtScene.depthTexture = new THREE.DepthTexture(W, H); rtScene.depthTexture.type = THREE.UnsignedIntType; }
    rtDof = mkRT(W, H, false);
    bloomA1 = mkRT(W >> 2, H >> 2, false); bloomB1 = mkRT(W >> 2, H >> 2, false);
    bloomA2 = mkRT(W >> 3, H >> 3, false); bloomB2 = mkRT(W >> 3, H >> 3, false);
    prevA = mkRT(W >> 2, H >> 2, false); prevB = mkRT(W >> 2, H >> 2, false);
    streakSrc = mkRT(W >> 1, H >> 1, false); streakH = mkRT(W >> 1, H >> 1, false); streakV = mkRT(W >> 1, H >> 1, false);
  }
  allocTargets();

  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadScene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quadScene.add(quad);
  const vsQuad = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0);} `;
  const brightMat = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uThresh: { value: 1 }, uCompress: { value: 0 } }, vertexShader: vsQuad,
    fragmentShader: `uniform sampler2D tSrc; uniform float uThresh, uCompress; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tSrc, vUv).rgb; float l = dot(c, vec3(0.333));
        c *= smoothstep(uThresh, uThresh * 5.0, l);
        // For streaks: squash very bright values so a large light gives a soft band, not a solid slab
        if (uCompress > 0.0) c /= 1.0 + dot(c, vec3(0.333)) * uCompress;
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const blurMat = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } }, vertexShader: vsQuad,
    fragmentShader: `uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
      void main(){
        vec3 s = texture2D(tSrc, vUv).rgb * 0.2270270;
        s += texture2D(tSrc, vUv + uDir*1.3846).rgb * 0.3162162;
        s += texture2D(tSrc, vUv - uDir*1.3846).rgb * 0.3162162;
        s += texture2D(tSrc, vUv + uDir*3.2308).rgb * 0.0702703;
        s += texture2D(tSrc, vUv - uDir*3.2308).rgb * 0.0702703;
        gl_FragColor = vec4(s, 1.0); }`,
  });
  // Anamorphic streak: a long one-directional smear with a sharp core and an exponential tail
  const streakMat = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } }, vertexShader: vsQuad,
    fragmentShader: `uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
      void main(){
        vec3 s = vec3(0.0); float ws = 0.0;
        for (int i = 1; i <= 32; i++) {
          float w = exp(-float(i) / 7.0);
          vec2 o = uDir * float(i);
          s += (texture2D(tSrc, vUv + o).rgb + texture2D(tSrc, vUv - o).rgb) * w; ws += 2.0 * w;
        }
        gl_FragColor = vec4(s / ws, 1.0); }`,
  });
  // Running average of recent frames; comparing against it tells us what is moving
  // Depth of field, as a lens does it: each pixel gathers the picture from a disc whose size grows with how far
  // that spot is from the focus distance, so bright points open into discs and the far land melts
  const dofMat = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2(0.5, 3000) },
                uFocus: { value: 220 }, uAmt: { value: 0 }, uMax: { value: 16 }, uHi: { value: 1 }, uJit: { value: 0 } },
    vertexShader: vsQuad,
    fragmentShader: /* glsl */`
      precision highp float;
      uniform sampler2D tSrc, tDepth; uniform vec2 uRes, uNF; uniform float uFocus, uAmt, uMax, uHi, uJit; varying vec2 vUv;
      float dist(vec2 uv){ float d = texture2D(tDepth, uv).r * 2.0 - 1.0; return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - d * (uNF.y - uNF.x)); }
      float coc(float z){ return min(abs(z - uFocus) / z * uAmt, uMax); }       // blur disc radius in pixels
      float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      void main(){
        float zc = dist(vUv), cc = coc(zc);
        vec3 c0 = texture2D(tSrc, vUv).rgb;
        float w0 = 1.0 + uHi * dot(c0, vec3(0.3333));
        vec3 sum = c0 * w0; float tot = w0;
        float a = h12(gl_FragCoord.xy + uJit * 61.0) * 6.2831853;
        // 64 taps on a golden-angle spiral out to the largest disc; a tap counts if its own disc reaches this pixel
        for (int i = 1; i <= 64; i++){
          float r = sqrt(float(i) / 64.0) * uMax;
          a += 2.3999632;
          vec2 uv = vUv + vec2(cos(a), sin(a)) * r / uRes;
          float zs = dist(uv), cs = coc(zs);
          if (zs > zc) cs = min(cs, cc * 2.0);                    // what lies behind never smears over a sharp edge in front
          float m = smoothstep(r - 1.0, r + 1.0, cs);
          vec3 c = texture2D(tSrc, uv).rgb;
          float w = m * (1.0 + uHi * dot(c, vec3(0.3333)));        // bright points keep their weight: they open into discs
          sum += c * w; tot += w;
        }
        gl_FragColor = vec4(sum / tot, 1.0);
      }`,
  });

  const historyMat = new THREE.ShaderMaterial({
    uniforms: { tCur: { value: null }, tOld: { value: null }, uKeep: { value: 0.6 } }, vertexShader: vsQuad,
    fragmentShader: `uniform sampler2D tCur, tOld; uniform float uKeep; varying vec2 vUv;
      void main(){ gl_FragColor = vec4(mix(texture2D(tCur, vUv).rgb, texture2D(tOld, vUv).rgb, uKeep), 1.0); }`,
  });
  const clearMat = new THREE.ShaderMaterial({ vertexShader: vsQuad, fragmentShader: `void main(){ gl_FragColor = vec4(0.0); }` });
  const compMat = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: null }, tB1: { value: null }, tB2: { value: null }, tSH: { value: null }, tSV: { value: null },
      uSplit: { value: 0 }, uSplitRadial: { value: 0 }, uSplitAll: { value: 0 }, uSplitGlitch: { value: 4 },
      tPrev: { value: null }, uSplitSens: { value: 1 },
      uStreak: { value: 0 }, uStreakBlue: { value: 0 },
      uTime: { value: 0 }, uRes: { value: new THREE.Vector2() }, uTear: { value: 0 }, uSeed: { value: 0 },
      uBloom: { value: 1 }, uExposure: { value: 1.35 }, uGamma: { value: 1.12 }, uVignette: { value: 0.85 },
      uGrain: { value: 1 }, uGrainSize: { value: 1.5 }, uSat: { value: 1 }, uBurn: { value: 0.6 }, uBloomTint: { value: 0 },
    },
    vertexShader: vsQuad,
    fragmentShader: /* glsl */`
      uniform sampler2D tScene, tB1, tB2, tSH, tSV, tPrev; uniform float uSplitSens;
      uniform float uSplit, uSplitRadial, uSplitAll, uSplitGlitch, uStreak, uStreakBlue;
      uniform float uTime, uTear, uSeed, uBloom, uExposure, uGamma, uVignette, uGrain, uGrainSize, uSat, uBurn, uBloomTint;
      uniform vec2 uRes; varying vec2 vUv;
      float hash(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
      vec3 glowAt(vec2 uv){
        vec3 b1 = texture2D(tB1, uv).rgb * 0.18 * uBloom, b2 = texture2D(tB2, uv).rgb * 0.28 * uBloom;
        vec3 g = b1 + mix(vec3(dot(b2, vec3(0.2126, 0.7152, 0.0722))), b2, uBloomTint);
        if (uStreak > 0.0) {
          vec3 st = (texture2D(tSH, uv).rgb + texture2D(tSV, uv).rgb) * uStreak;
          // Classic anamorphic flare: the streak turns an icy blue whatever its source colour
          st = mix(st, dot(st, vec3(0.2126, 0.7152, 0.0722)) * vec3(0.45, 0.75, 1.6), uStreakBlue);
          g += st;
        }
        return g;
      }
      void main(){
        vec2 uv = vUv;
        if (uTear > 0.0) {
          float band = floor(uv.y * 48.0 + uSeed * 7.0);
          float hb = fract(sin(band * 91.37 + uSeed * 13.1) * 43758.5453);
          if (hb > 0.8) uv.x += (fract(hb * 17.13) - 0.5) * 0.05 * uTear;
        }
        // RGB split: red and blue sampled a few pixels apart, horizontally or outward from the centre;
        // glitches kick it wider for a moment
        // Motion-based: split only where the image is changing (compared with the recent-frame average)
        float motion = 0.0;
        if (uSplit > 0.0) {
          float a = log(1.0 + dot(texture2D(tScene, uv).rgb, vec3(0.333)) * 4.0);
          float b = log(1.0 + dot(texture2D(tPrev, uv).rgb, vec3(0.333)) * 4.0);
          motion = smoothstep(0.015, 0.3, abs(a - b) * uSplitSens);
        }
        float splitPx = uSplit * motion + uTear * uSplitGlitch;
        vec2 sdir = uSplitRadial > 0.5 ? (uv - 0.5) * 2.0 : vec2(1.0, 0.0);
        vec2 so = sdir * splitPx / uRes;
        vec3 c;
        if (splitPx > 0.01 && uSplitAll > 0.5)
          c = vec3(texture2D(tScene, uv + so).r, texture2D(tScene, uv).g, texture2D(tScene, uv - so).b);
        else c = texture2D(tScene, uv).rgb;
        if (splitPx > 0.01) c += vec3(glowAt(uv + so).r, glowAt(uv).g, glowAt(uv - so).b);
        else c += glowAt(uv);
        // Colour only comes from the light; the grade can pull it back toward monochrome
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(lum), c, uSat);
        // Hue-preserving tone curve: compress luminance, keep the colour ratio,
        // and let only the very brightest values burn toward white
        // Tone curve on the brightest channel: saturated colours stay vivid instead of clipping,
        // and greys behave exactly as in the black-and-white version
        float mx = max(c.r, max(c.g, c.b));
        float tm = pow(1.0 - exp(-mx * uExposure), uGamma);
        c = c * (tm / max(mx, 1e-5));
        c = mix(c, vec3(tm), smoothstep(3.0, 12.0, mx * uExposure) * uBurn * 0.5);
        vec2 v = vUv - 0.5; v.x *= uRes.x / uRes.y;
        c *= 1.0 - smoothstep(0.35, 1.05, length(v)) * uVignette;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        vec2 px = floor(vUv * uRes / uGrainSize);
        float g = hash(vec3(px, floor(uTime * 24.0))) - 0.5;
        c += g * (0.035 + 0.06 * l * (1.0 - l)) * uGrain;
        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
      }`,
  });
  function pass(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(quadScene, quadCam); }
  function blur(src, tmp, w, h, spread) {
    blurMat.uniforms.tSrc.value = src.texture; blurMat.uniforms.uDir.value.set(spread / w, 0); pass(blurMat, tmp);
    blurMat.uniforms.tSrc.value = tmp.texture; blurMat.uniforms.uDir.value.set(0, spread / h); pass(blurMat, src);
  }

  // =====================================================================
  // Glitching light
  // =====================================================================
  const SHAPES = [[66, 33], [84, 26], [104, 18], [46, 44], [34, 50], [120, 10], [58, 38], [76, 30]];
  const TYPES = ['flicker', 'blackout', 'jump', 'stutter'];
  const WEIGHT_KEY = { flicker: 'wFlicker', blackout: 'wBlackout', jump: 'wJump', stutter: 'wStutter' };
  // [studio] the light's glitches draw from a seeded random, started again from the time whenever the clock jumps (a scrub,
  // a loop, a render), so the same moment of the timeline always plays the same glitches
  let rngS = 1;
  const rng = () => { rngS = (rngS + 0x6D2B79F5) | 0; let x = Math.imul(rngS ^ (rngS >>> 15), 1 | rngS); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  const reseedGlitch = (t) => { rngS = (Math.imul(Math.round(t * 1000) + 1, 2654435761) ^ 0x5bd1e995) | 0; };
  const rnd = (a, b) => a + rng() * (b - a);
  const pick = a => a[Math.floor(rng() * a.length)];
  let steps = [], stepEnd = 0, idleUntil = 2.2;

  function chooseType() {
    const total = TYPES.reduce((s, k) => s + P.glitch[WEIGHT_KEY[k]], 0);
    if (total <= 0) return null;
    let r = rng() * total;
    for (const k of TYPES) { r -= P.glitch[WEIGHT_KEY[k]]; if (r <= 0) return k; }
    return TYPES[TYPES.length - 1];
  }

  function planEvent(type) {
    const out = [];
    const hold = (ms, s = {}) => out.push({ d: ms / 1000, glitch: true, ...s });
    const L = P.light;
    const colorOn = P.color.animate === 'random' && P.color.sat > 0.01;
    const maybeHue = () => (colorOn && rng() < P.color.chance) ? rnd(0, 360) : undefined;
    if (!type) {
      if (reduceMotion) { const [w, h] = pick(SHAPES); adoptShape(w, h); hold(10); return out; }
      type = chooseType();
      if (!type) { hold(10); return out; }
    }
    if (type === 'flicker') {
      const n = 2 + Math.floor(rnd(0, 5));
      for (let i = 0; i < n; i++) { hold(rnd(50, 130), { on: 0, cut: true }); hold(rnd(40, 160), { on: rnd(0.5, 1.1), hue: maybeHue(), cut: true }); }
    } else if (type === 'blackout') {
      hold(rnd(350, 1600), { on: 0, cut: true });
      hold(70, { on: 0.8, tear: 1 }); hold(rnd(90, 220), { on: 0 });
      if (rng() < 0.5) { hold(50, { on: 1 }); hold(120, { on: 0 }); }
      hold(60, { tear: 0.6 });
    } else if (type === 'jump') {
      const [w, h] = pick(SHAPES), hue = maybeHue();
      hold(90, { w, h, hue, tear: 1, dx: rnd(-4, 4) });
      hold(rnd(500, 2600), { w, h, hue });
      if (rng() < P.glitch.keepShape) out.push({ d: 0, adopt: [w, h], adoptHue: hue }); else hold(70, { tear: 0.7 });
    } else if (type === 'stutter') {
      const [w, h] = pick(SHAPES), n = 4 + Math.floor(rnd(0, 6));
      const hue = maybeHue();
      for (let i = 0; i < n; i++) hold(rnd(40, 100), i % 2 ? { tear: 0.5, cut: true } : { w, h, hue, dx: rnd(-6, 6), tear: 1, cut: true });
    }
    return out;
  }
  // ---------- Strobe (as on Emitters: on the beat or at random; here also as a wave set off by a beat or a hit) ----------
  let strobeOddWas = false, strobeT = 0, waveAge = 1e9, waveDue = 0, sizeDue = 0, sizeN = 0;
  const strobeWave = () => { waveDue++; }, sizeChange = () => { sizeDue++; };
  function strobeNow() {
    const B = P.strobe, dt = P.session.paused ? 0 : Math.min(lightDt, 0.25);
    if (B.mode === 'off' || reduceMotion) { waveAge = 1e9; waveDue = 0; waveHits.reset(); return { k: 1, odd: false }; }
    const wave = B.when === 'wave';
    if (wave) { if (!P.session.paused) waveDue += waveHits(B.waveOn); } else waveHits.reset();
    strobeT += dt * B.rate; waveAge += dt;
    let ph = B.mode === 'tempo' ? panel.beats() / +B.every : strobeT;
    if (waveDue > 0) { waveDue = 0; waveAge = 0; strobeWave.ph0 = Math.floor(ph) - 0.001 + (ph - Math.floor(ph)); }
    let env = 1;
    if (wave) {
      if (waveAge >= B.waveLen) return { k: 1, odd: false };
      ph -= strobeWave.ph0 || 0;                                   // the wave's first flash comes at once
      const u = waveAge / Math.max(B.waveLen, 0.01);
      env = 1 - B.waveFade * u;                                    // the flashes ease off toward the wave's end
    }
    const n = Math.floor(ph), fr = ph - n, rz = B.rand, h = k => { const x = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
    // randomness: flashes come late, run long or short, vary in brightness, and some never come
    const du = Math.min(0.95, B.duty * (1 + rz * (h(1) * 2 - 1) * 0.8)), off = rz * h(2) * (1 - du) * 0.8, on = h(3) >= rz * 0.45 && fr >= off && fr < off + du;
    return { k: on ? 1 - rz * 0.6 * h(4) : 1 - B.depth * env, odd: on && B.alt === 'two' && (n & 1) === 1 };
  }
  function force(type) { if (!TYPES.includes(type)) type = 'flicker'; steps = planEvent(type); steps.forced = true; stepEnd = simTime + steps[0].d; }
  function adoptShape(w, h) { setVal('light.width', w); setVal('light.height', h); }

  // ---------- Transitions ----------
  const EASE = {
    smooth: k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2,
    snap:   k => k >= 1 ? 1 : 1 - Math.pow(2, -10 * k),
    spring: k => k <= 0 ? 0 : k >= 1 ? 1 : Math.pow(2, -10 * k) * Math.sin((k * 10 - 0.75) * (2 * Math.PI / 3)) + 1,
    linear: k => k,
    steps:  k => k >= 1 ? 1 : Math.floor(k * 6) / 6,
  };
  const easeOut = k => 1 - Math.pow(1 - k, 3);
  const makeTween = () => ({ cur: null, from: null, to: null, t0: 0, dur: 0, ease: EASE.smooth });
  // Moves `tw` toward `target`. A new target starts a fresh transition from wherever the value is now.
  function drive(tw, target, t, instant) {
    if (!tw.cur) { tw.cur = target.slice(); tw.to = target.slice(); return tw.cur; }
    const changed = target.some((v, i) => Math.abs(v - tw.to[i]) > 1e-4);
    if (changed) {
      if (instant || P.motion.duration <= 0.001) { tw.cur = target.slice(); tw.to = target.slice(); tw.dur = 0; }
      else {
        const midway = tw.dur > 0 && t < tw.t0 + tw.dur;
        tw.from = tw.cur.slice(); tw.to = target.slice(); tw.t0 = t; tw.dur = P.motion.duration;
        // Retargeting mid-flight eases out only, so dragging a slider doesn't stall
        tw.ease = midway && P.motion.ease !== 'steps' ? easeOut : (EASE[P.motion.ease] || EASE.smooth);
      }
    }
    if (tw.dur > 0) {
      const k = Math.min((t - tw.t0) / tw.dur, 1), e = tw.ease(k);
      tw.cur = tw.from.map((f, i) => f + (tw.to[i] - f) * e);
      if (k >= 1) { tw.dur = 0; tw.cur = tw.to.slice(); }
    }
    return tw.cur;
  }
  const shapeTw = makeTween(), colorTw = makeTween();
  let prevFromGlitch = false, nextAuto = 0;
  const tmpCol = new THREE.Color();
  function hueToRGB(hue, sat) {
    tmpCol.setHSL(((hue % 360) + 360) % 360 / 360, sat, 0.5);
    const avg = (tmpCol.r + tmpCol.g + tmpCol.b) / 3 || 1;   // keep overall brightness steady across hues
    return [tmpCol.r / avg, tmpCol.g / avg, tmpCol.b / avg];
  }
  function shouldCut(fromGlitch, step) {
    const m = P.motion.mode;
    if (m === 'cut' || step.cut) return true;
    if (fromGlitch && !P.motion.glitchToo) return true;
    if (m === 'random') return rng() < 0.5;
    return false;
  }

  // ---------- Scanner ----------
  const SCAN_RANGE = { x: [-340, 340], z: [60, -430], y: [110, -20], r: [0, 520] };
  // Flow: On hits. Every hit (a sound hit, the beat, the bar's Scan line) sends one line off from Start.
  let scanShots = [], scanHitsWere = null, scanBeatWas = null;
  const fireScan = () => { scanShots.push(-1); if (scanShots.length > 16) scanShots.shift(); };
  function scanHits(dt, span, carry) {
    const S = P.scan, hs = Confluence.sound && Confluence.sound.hits ? Confluence.sound.hits() : {};
    if (scanHitsWere && (hs[S.hitOn] || 0) > (scanHitsWere[S.hitOn] || 0)) fireScan();
    scanHitsWere = hs;
    const div = S.hitOn === 'bar' ? 4 : S.hitOn === 'beat' ? 1 : 0, b = div ? Math.floor(panel.beats() / div) : null;
    if (div && scanBeatWas !== null && b !== scanBeatWas) fireScan();
    scanBeatWas = b;
    // a new line (-1) starts at Start, or at End when the land carries the lines back faster than they run
    const step = dt * S.speed + carry;
    scanShots = scanShots.map(d => d < 0 ? (step < 0 ? span : 0) : d + step).filter(d => d >= 0 && d <= span);
  }
  let scanDist = 0;                               // how far the lines have travelled, in scene units
  let scanTrvWas = null;                          // Travel: where the land was last frame
  function updateScanner(dt) {
    const S = P.scan;
    U.uScanInt.value = S.enabled ? S.intensity : 0;
    if (!S.enabled) return;
    // Orbit: sweep across the whole ring, centred on its middle
    const [a, b] = !ORB.on || S.axis === 'y' || S.axis === 'r' ? SCAN_RANGE[S.axis]
      : S.axis === 'x' ? [ORB.cx - ORB.R - 120, ORB.cx + ORB.R + 120] : [ORB.cz + ORB.R + 120, ORB.cz - ORB.R - 120];
    const p0 = a + (b - a) * S.from, p1 = a + (b - a) * S.to;
    const span = Math.max(Math.abs(p1 - p0), 1), dir = Math.sign(p1 - p0) || 1;
    // Travel: lines that run into the distance belong to the land, so the land carries them along as it streams by
    // (they used to keep their place in front of the camera)
    const carry = TRV.on && S.axis === 'z' && scanTrvWas !== null ? dir * (TRV.dist - scanTrvWas) : 0;
    scanTrvWas = TRV.on ? TRV.dist : null;
    // [studio] after a jump of the clock the lines stand where the time puts them
    if (scanSeek) { scanSeek = false; scanDist = Math.max(0, simTime) * S.speed; } else scanDist += dt * S.speed + carry;
    // Every line is on its own: it fades in over the first stretch of the sweep and out over the last,
    // so a pack enters and leaves line by line instead of all at once
    const E = Math.min(S.edge, span / 2);
    const edge = d => d < 0 || d > span ? 0 : E <= 0 ? 1 : ss(0, E, d) * ss(0, E, span - d);
    const flow = S.motion === 'flow', hits = S.motion === 'hits';
    if (hits) scanHits(dt, span, carry); else { scanHitsWere = null; scanBeatWas = null; }
    // Constant flow: lines keep coming one Gap apart for good (16 at once at most: the gap widens to fit)
    const gap = flow ? Math.max(S.gap, span / 16) : S.gap;
    const n = hits ? scanShots.length : flow ? Math.min(16, Math.ceil(span / gap)) : S.count;
    const cycle = flow ? n * gap : span + (n - 1) * gap;          // in groups: the lead waits for the last line to leave
    const Ls = U.uScanL.value;
    for (let i = 0; i < n; i++) {
      let d, w, way = dir;
      if (S.motion === 'bounce') {                                 // each line turns round where the lead did
        const m = pmod(scanDist - i * gap, 2 * span);
        d = m < span ? m : 2 * span - m; if (m >= span) way = -dir;
        w = Math.pow(S.fade, i);
      } else if (hits) { d = scanShots[i]; w = edge(d); }
      else if (flow) { d = pmod(scanDist - i * gap, cycle); w = edge(d); }
      else { d = pmod(scanDist, cycle) - i * gap; w = edge(d) * Math.pow(S.fade, i); }
      Ls[i].set(p0 + dir * d, w, way);
    }
    U.uScanCount.value = n;
    U.uScanTrailN.value = flow || hits || S.trailAll ? n : 1;
    U.uScanO.value.set(U.uRectC.value.x, U.uRectC.value.z);
    U.uScanAxis.value = S.axis === 'x' ? 0 : S.axis === 'y' ? 2 : S.axis === 'r' ? 3 : 1;
    U.uScanWidth.value = S.width; U.uScanTrail.value = S.trail;
    U.uScanBehind.value = S.trailMode === 'behind' ? 1 : 0; U.uScanGlow.value = S.glow;
    U.uScanHaze.value = S.haze; U.uScanHazeW.value = S.hazeWidth; U.uScanGround.value = S.ground;
    if (S.useLightColor) U.uScanCol.value.copy(U.uLightCol.value);
    else { const c = hueToRGB(S.hue, S.sat); U.uScanCol.value.set(c[0], c[1], c[2]); }
  }

  // ---------- Lasers ----------
  const beamRand = (i, k) => { const x = Math.sin((i + 1) * 127.1 + k * 311.7 + P.laser.seed * 74.7) * 43758.5453; return x - Math.floor(x); };
  const beamBase = [], beamTouch = [];
  let beamKey = '';
  // Travel: every laser is a flash of its own. It lights up once at a spot in the land ahead, fades and is gone,
  // while new ones keep coming elsewhere; lit, it stays planted in the land and passes by with it.
  // How many times `on` (bar / beat / kick / snare / hat) struck since the last call: shared by the flashes and the portals
  function hitCounter() {
    let hitsWere = null, beatWas = null;
    const f = (on) => {
      const hs = Confluence.sound && Confluence.sound.hits ? Confluence.sound.hits() : {};
      let n = hitsWere && (hs[on] || 0) > (hitsWere[on] || 0) ? 1 : 0;
      hitsWere = hs;
      const div = on === 'bar' ? 4 : on === 'beat' ? 1 : 0, b = div ? Math.floor(panel.beats() / div) : null;
      if (div && beatWas !== null && b !== beatWas) n++;
      beatWas = b;
      return n;
    };
    f.reset = () => { hitsWere = null; beatWas = null; };
    return f;
  }
  const waveHits = hitCounter(), sizeHits = hitCounter();
  let flashes = [], flashDue = 0, flashN = 0;
  const flashHits = hitCounter();
  const fireFlash = (n = 1) => { flashDue += n; };
  function updateFlashes(dt) {
    const Z = P.laser;
    if (Z.flashOn === 'auto') { flashDue += dt * Z.flashRate; flashHits.reset(); }
    else flashDue += flashHits(Z.flashOn) * Z.flashBurst;
    flashDue = Math.min(flashDue, MAX_BEAMS);
    while (flashDue >= 1) {
      flashDue -= 1;
      const k = ++flashN, r = j => beamRand(k, j);
      const z = Math.max(-460, Math.min(40, -Z.depth + (r(2) - 0.5) * Z.flashRange));   // where it stands when it lights up
      const zw = z - TRV.dist, x = Z.x + (r(1) - 0.5) * Z.spread + travelRow(zw).path - 2;
      const ground = heightAt(x, z), lift = Z.endVar > 0 && r(7) < 0.55 ? r(8) * Z.endVar : 0;
      flashes.push({ x, zw, age: 0, life: Z.flashLen * (0.7 + 0.6 * r(3)), touch: lift > 0 ? 0 : 1,
        base: lift > 0 ? ground + lift : ground - 4 - 0.6 * P.surface.detail,
        w: 1 - Z.brightVar * r(9), wd: 1 + Z.widthVar * (Math.pow(r(10), 2) * 5 - 0.6) });
      if (flashes.length > MAX_BEAMS) flashes.shift();
    }
    flashes = flashes.filter(f => (f.age += dt) < f.life && f.zw + TRV.dist < 90);
    flashes.forEach((f, i) => {
      const k = f.age / f.life, env = Math.min(f.age / 0.03, 1) * Math.pow(1 - k, 2.2);   // on at once, then a long fade
      U.uBeams.value[i].set(f.x, f.zw + TRV.dist, f.base, f.w * env);
      U.uBeamsB.value[i].set(f.wd, f.touch, 0, 0);
    });
    U.uBeamCount.value = flashes.length;
  }
  function updateLasers(t) {
    const Z = P.laser;
    U.uBeamInt.value = Z.enabled ? Z.intensity : 0;
    if (!Z.enabled) return;
    if (TRV.on) updateFlashes(P.session.paused ? 0 : lightDt);
    else { flashes = []; flashDue = 0; flashHits.reset(); }
    if (!TRV.on) updateBeams(t);
    U.uBeamCore.value = Z.core; U.uBeamHaze.value = Z.haze; U.uBeamHazeW.value = Z.hazeWidth;
    U.uBeamWidth.value = Z.width; U.uBeamGlow.value = Z.glow; U.uBeamHFade.value = Z.heightFade; U.uBeamGround.value = Z.ground; U.uBeamCast.value = Z.cast; U.uBeamReach.value = Math.max(Z.reach, 0.05);
    if (Z.useLightColor) U.uBeamCol.value.copy(U.uLightCol.value);
    else { const c = hueToRGB(Z.hue, Z.sat); U.uBeamCol.value.set(c[0], c[1], c[2]); }
  }
  function updateBeams(t) {
    const Z = P.laser;
    const n = Math.max(1, Math.min(MAX_BEAMS, Math.round(Z.count)));
    U.uBeamCount.value = n;
    const sweep = Z.motion === 'sweep' ? Math.sin(t * Z.speed * 0.6) * Z.spread * 0.3 : 0;
    const key = [n, Z.layout, Z.x, Z.spread, Z.depth, Z.seed, Z.jitter, Z.endVar, terrainVer, P.surface.detail, sweep.toFixed(1)].join('|');
    const recompute = key !== beamKey; beamKey = key;
    for (let i = 0; i < n; i++) {
      let x, z;
      if (Z.layout === 'row') {
        // Irregular spacing: each beam nudged within its slot, so the band reads as uneven strands
        const slot = n > 1 ? Z.spread / (n - 1) : 0;
        x = Z.x + (n > 1 ? i / (n - 1) - 0.5 : 0) * Z.spread + (beamRand(i, 5) - 0.5) * slot * 1.6 * Z.jitter;
        z = -Z.depth + (beamRand(i, 6) - 0.5) * 12 * Z.jitter;
      }
      else { x = Z.x + (beamRand(i, 1) - 0.5) * Z.spread; z = -Z.depth + (beamRand(i, 2) - 0.5) * Math.min(Z.spread, 160); }
      x += sweep;
      if (recompute || beamBase[i] === undefined) {
        const ground = heightAt(x, z);
        // Some beams stop short in mid-air when end variation is up
        const lift = Z.endVar > 0 && beamRand(i, 7) < 0.55 ? beamRand(i, 8) * Z.endVar : 0;
        // Beams that touch down start below the surface (its fine relief is not in heightAt), so none hang in the air
        beamBase[i] = lift > 0 ? ground + lift : ground - 4 - 0.6 * P.surface.detail;
        beamTouch[i] = lift > 0 ? 0 : 1;
      }
      let w = 1;
      if (Z.motion === 'chase') w = Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * (t * Z.speed * 0.5 - i / n)), 6);
      else if (Z.motion === 'flicker') w = beamRand(i, Math.floor(t * Z.speed * 8)) > 0.45 ? 1 : 0;
      else if (Z.motion === 'pulse') w = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(t * Z.speed * 3), 2);
      w *= 1 - Z.brightVar * beamRand(i, 9);
      U.uBeams.value[i].set(x, z, beamBase[i], w);
      U.uBeamsB.value[i].set(1 + Z.widthVar * (Math.pow(beamRand(i, 10), 2) * 5 - 0.6), beamTouch[i] ?? 1, 0, 0);
    }
  }

  // Travel › Portals: lights that open at a random spot in the land ahead, stay open a while and close again,
  // each in one of the eight light slots (the lowest free one: slot 0 is the light that lights the land in full)
  const portals = new Array(8).fill(null), portalHits = hitCounter();
  let portalDue = 0;
  const firePortal = (n = 1) => { portalDue += n; };
  const portalsOn = () => TRV.on && P.light.rides !== 'ahead';
  function updatePortals(dt, cx, cy, ww, hh) {
    const L = P.light, max = Math.max(1, Math.min(8, Math.round(L.portalMax)));
    if (L.portalOn === 'auto') { portalDue += dt * L.portalRate; portalHits.reset(); }
    else portalDue += portalHits(L.portalOn) * L.portalBurst;
    portalDue = Math.min(portalDue, 8);
    const vary = (v) => v * (1 + L.portalVar * (rng() * 2 - 1));   // [studio] seeded, as the glitches
    while (portalDue >= 1) {
      portalDue -= 1;
      const slot = portals.findIndex(q => !q);
      if (slot < 0 || portals.filter(Boolean).length >= max) break;       // full: this one is skipped, the rest wait
      const z = Math.max(-500, Math.min(-40, -L.dist + (rng() - 0.5) * L.portalRange)), zw = z - TRV.dist;
      portals[slot] = { x: cx + (rng() - 0.5) * L.portalSpread + travelRow(zw).path - 2, y: cy + rng() * L.portalRise, zw,
        age: 0, open: vary(L.portalOpen), hold: vary(L.portalHold), close: vary(L.portalClose),
        size: 1 + L.portalSizeVar * (rng() * 1.6 - 0.6) };
    }
    if (portalDue >= 1) portalDue = Math.min(portalDue, 1);
    const CP = U.uCopies.value, way = L.portalWay;
    let top = 0;
    for (let i = 0; i < 8; i++) {
      const q = portals[i];
      if (q && ((q.age += dt) >= q.open + q.hold + q.close || q.zw + TRV.dist > 20)) portals[i] = null;
      const o = portals[i];
      if (!o) { CP[i].set(0, 0, -200, 0); PSC[i].set(0, 0); continue; }
      const k = o.age < o.open ? 1 - Math.pow(1 - o.age / o.open, 3) : o.age < o.open + o.hold ? 1 : Math.pow(1 - (o.age - o.open - o.hold) / o.close, 2);
      const z = o.zw + TRV.dist, near = 1 - ss(-60, 20, z);      // one that comes right up to the camera dims out before it fills the view
      // how it opens: Sideways from a slit, Upward from a line on the ground side, Grows from a point, or only Fades
      // (a circle, ring or X stays round: it grows evenly from its middle instead of being squeezed)
      const round = L.shape === 'circle' || L.shape === 'ring' || L.shape === 'x', even = way === 'grow' || (round && way !== 'fade');
      const sx = way === 'wide' || even ? k : 1, sy = way === 'tall' || even ? k : 1;
      PSC[i].set(Math.max(ww * o.size * sx, 0.05), Math.max(hh * o.size * sy, 0.05));
      CP[i].set(o.x, o.y + (hh * o.size - PSC[i].y) / 2 * (way === 'tall' && !round ? -1 : 0), z, (way === 'fade' ? k : Math.min(k * 4, 1) * (0.25 + 0.75 * sx * sy)) * near);
      top = i + 1;
    }
    return top;
  }
  const PSC = Array.from({ length: 8 }, () => new THREE.Vector2());   // each portal's size as drawn
  let spinGo = 0, turnGo = 0, tiltGo = 0, lightDt = 0;
  const rectRot = new THREE.Matrix4();
  function updateLight(t) {
    if (!P.glitch.enabled && !steps.forced) steps = [];
    if (steps.length) {
      while (steps.length && t >= stepEnd) {
        const done = steps.shift();
        if (done.adopt) adoptShape(done.adopt[0], done.adopt[1]);
        if (done.adoptHue !== undefined) setVal('color.hue', Math.round(done.adoptHue));
        if (steps.length) stepEnd += steps[0].d;
        else idleUntil = t + (reduceMotion ? rnd(6, 12) : rnd(0.8, 4.2)) / Math.max(P.glitch.rate, 0.05);
      }
    } else if (P.glitch.enabled && t >= idleUntil) {
      steps = planEvent(); stepEnd = t + steps[0].d;
    }

    // Size changes (these always use the transition settings): on a timer, or on the beat, the bar or a sound hit
    const sizeOn = P.motion.changeOn !== 'off' ? P.motion.changeOn : P.motion.auto ? 'time' : 'off';
    if (sizeOn === 'time') {
      if (!nextAuto || nextAuto - t > P.motion.every) nextAuto = t + P.motion.every;
      if (t >= nextAuto) { sizeDue++; nextAuto = t + P.motion.every; }
      sizeHits.reset(); sizeN = 0;
    } else {
      nextAuto = 0;
      if (sizeOn === 'off' || P.session.paused) sizeHits.reset();
      else { sizeN += sizeHits(sizeOn); const ev = Math.max(1, Math.round(P.motion.changeEvery)); if (sizeN >= ev) { sizeN = 0; sizeDue++; } }
    }
    if (sizeDue > 0) {
      sizeDue = 0;
      let sh; do { sh = pick(SHAPES); } while (sh[0] === P.light.width && sh[1] === P.light.height);
      adoptShape(sh[0], sh[1]);
      if (P.color.animate === 'random' && P.color.sat > 0.01) setVal('color.hue', Math.round(rnd(0, 360)));
    }
    const strobe = strobeNow();

    const s = steps[0] || {};
    const fromGlitch = !!s.glitch || prevFromGlitch;
    prevFromGlitch = !!s.glitch;
    const L = P.light;

    // Shape: [width, height, centre x, centre y]
    const tw = s.w ?? L.width, th = s.h ?? L.height;
    const tcy = s.center ? L.bottom + L.height / 2 : L.bottom + th / 2;
    const tcx = L.x + (s.dx ?? 0);
    const [w, h, cx, cy] = drive(shapeTw, [tw, th, tcx, tcy], t, shouldCut(fromGlitch, s));
    let ww = Math.max(w, 0.2), hh = Math.max(h, 0.2);
    const z = -L.dist;
    // Circle, ring and X always stay square. Their size comes from the Size slider; glitch size jumps
    // still scale them by the same amount they would scale the panel's area.
    const squareShape = L.shape === 'circle' || L.shape === 'ring' || L.shape === 'x';
    let sqCy = cy;
    if (squareShape) {
      const k = Math.sqrt((ww * hh) / Math.max(L.width * L.height, 0.01));
      ww = hh = Math.max(L.size * k, 0.2);
      sqCy = cy - h / 2 + hh / 2;     // keep the bottom edge planted
    }

    // Colour
    const C = P.color;
    let baseHue = C.hue;
    if (C.animate === 'cycle') baseHue += t * C.speed;
    const target = hueToRGB(strobe.odd ? P.strobe.hue2 : s.hue ?? baseHue, strobe.odd ? Math.max(C.sat, 0.6) : C.sat);
    const smallStep = colorTw.to && Math.abs(target[0] - colorTw.to[0]) + Math.abs(target[1] - colorTw.to[1]) + Math.abs(target[2] - colorTw.to[2]) < 0.06;
    // Small, continuous changes (cycling, dragging) track directly; bigger jumps follow the transition settings
    const col = drive(colorTw, target, t, smallStep || strobe.odd !== strobeOddWas || shouldCut(fromGlitch, s));
    strobeOddWas = strobe.odd;
    U.uLightCol.value.set(Math.max(col[0], 0), Math.max(col[1], 0), Math.max(col[2], 0));
    U.uCore.value = C.wash;

    const hum = 1 - 0.025 * P.glitch.hum * Math.max(0, Math.sin(t * 43.0) * Math.sin(t * 7.3));
    const on = (s.on ?? 1) * hum * L.brightness * strobe.k;
    U.uRectH.value.set(ww / 2, hh / 2);
    const SHAPE_ID = { rect: 0, circle: 1, ring: 2, x: 3, lines: 4 };
    U.uShape.value = SHAPE_ID[L.shape] ?? 0;
    U.uRingW.value = L.ringWidth; U.uXW.value = L.xWidth; U.uLineN.value = L.lineCount; U.uLineW.value = L.lineWidth;
    // Thinner shapes give off less light; the 0.4 power keeps them from going too dim
    const bx = ww / 2, by = hh / 2, m = Math.min(bx, by);
    let frac = 1;
    if (L.shape === 'circle') frac = Math.PI / 4;
    else if (L.shape === 'ring') { const t = Math.min(L.ringWidth, 1); frac = Math.PI / 4 * (1 - (1 - t) * (1 - t)); }
    else if (L.shape === 'x') frac = Math.min(1, 2 * L.xWidth * m * 2 * Math.hypot(bx, by) / (4 * bx * by));
    else if (L.shape === 'lines') frac = Math.min(1, L.lineCount * L.lineWidth / Math.max(2 * by, 0.01));
    U.uShapeK.value = Math.pow(Math.max(frac, 0.004), 0.4);
    // Where every light of the row stands. Travel › Passes by: they belong to the land, come toward the camera
    // with it, pass, and the next comes out of the distance (each fades in far off and out behind the camera).
    const portal = portalsOn();
    let n = Math.max(1, Math.round(L.copies));
    const CP = U.uCopies.value;
    if (portal) n = Math.max(1, updatePortals(P.session.paused ? 0 : lightDt, cx, sqCy, ww, hh));
    else {
      portals.fill(null); portalDue = 0; portalHits.reset();
      for (let i = 0; i < 8; i++) CP[i].set(cx + i * L.copyShift, sqCy + i * L.copyRise, z - i * L.copyGap, i < n ? 1 : 0);
    }
    U.uCopyN.value = n;
    U.uRectC.value.set(CP[0].x, CP[0].y, CP[0].z);
    U.uLightBase.value = Math.max(on, 0);
    U.uLight.value = Math.max(on, 0) * CP[0].w;
    if (!P.session.paused) {
      spinGo = (spinGo + lightDt * L.spinSpeed) % 360; turnGo = (turnGo + lightDt * L.turnSpeed) % 360; tiltGo = (tiltGo + lightDt * L.tiltSpeed) % 360;
    }
    const rad = THREE.MathUtils.degToRad;
    rect.rotation.set(rad(L.tilt + tiltGo), rad(L.turn + turnGo), rad(L.spin + spinGo));
    U.uRectM.value.setFromMatrix4(rectRot.makeRotationFromEuler(rect.rotation));
    // Depth: the flat panel gives way to the solid
    const deep = L.depth > 0.01, hollow = deep && L.hollow ? Math.max(L.edge, 0.05) : 0;
    U.uRectD.value = deep ? L.depth / 2 : 0;
    U.uRectK.value = deep ? Math.min(L.depth / (0.35 * Math.max(ww, hh)), 1) : 0;
    U.uHollow.value = hollow;
    if (hollow) U.uShapeK.value *= 0.7;                            // bars give off less light than the full solid
    for (let i = 0; i < 8; i++) {
      const r = rects[i], sb = slabs[i], shown = on > 0.01 && CP[i].w > 0.003;
      r.visible = shown && !deep; sb.visible = shown && deep;
      r.material.uniforms.uW.value = CP[i].w;
      const pw = portal ? PSC[i].x : ww, ph = portal ? PSC[i].y : hh;
      r.position.set(CP[i].x, CP[i].y, CP[i].z); r.scale.set(pw, ph, 1); r.rotation.copy(rect.rotation);
      sb.position.copy(r.position); sb.rotation.copy(rect.rotation);
      sb.scale.set(pw + 2 * hollow, ph + 2 * hollow, Math.max(L.depth, 0.01) + 2 * hollow);
    }
    compMat.uniforms.uTear.value = 0;                // signal tears were taken out (2026-12-18)
    compMat.uniforms.uSeed.value = Math.floor(t * 30) % 97;
  }

  // =====================================================================
  // Heavy rebuilds (run after a short "working" message so it paints first)
  // =====================================================================
  let atOnce = false;
  const heavy = (label, fn) => (atOnce ? fn() : host.busy(label, fn));   // [studio] the studio says what is happening, then runs it
  function applySeedOffset() {
    const s = P.shape.seed;
    const o = s - 921;
    U.uSeedOff.value.set(13.1 + ((o * 12.9898) % 97), 7.7 + ((o * 78.233) % 89));
  }
  applySeedOffset();
  const regenTerrain = () => heavy('Rebuilding terrain', () => { bakeHeights(); applySeedOffset(); if (OV.trv !== TRV.on || (TRV.on && OV.far !== -T.z0)) rebuildOverlay(); });
  const rebuildMesh = () => heavy('Rebuilding mesh', () => {
    const old = terrain.geometry; terrain.geometry = buildGrid(QUALITY[P.surface.quality] || 960); old.dispose();
    rebuildOverlay();
  });
  const applyScale = () => { allocTargets(); };

  // =====================================================================
  // Control panel (built with the panel kit)
  // =====================================================================
  const TIPS = {
    'light.shape': 'The outline of the main light. Its glow in the sky, the light it casts and the glitches all follow the shape.',
    'light.ringWidth': 'How thick the ring is, as a fraction of its radius.',
    'light.xWidth': 'How thick each bar of the X is, as a fraction of its size. The ends are cut square by the edges of the shape.',
    'light.size': 'Width and height of the circle, ring or X. These shapes always stay square.',
    'light.lineCount': 'How many thin horizontal lines are stacked from the bottom edge of the light to the top.',
    'light.lineWidth': 'Thickness of each line. Below a pixel wide they stay visible as hairlines.',
    'laser.enabled': 'Thin vertical beams rising from the ground into the sky.',
    'laser.count': 'How many beams there are.',
    'laser.layout': 'Row lines the beams up side by side at one distance. Scattered places them randomly across an area.',
    'laser.flashOn': 'In Travel every laser is one flash: it lights up at a spot in the land ahead, fades and is gone. On their own: a steady scatter. Or a handful on each bar, beat or sound hit.',
    'laser.flashRate': 'How many lasers flash each second.',
    'laser.flashBurst': 'How many lasers flash on each bar, beat or hit.',
    'laser.flashLen': 'How long a flash takes to fade away.',
    'laser.flashRange': 'How deep the stretch of land is where flashes land, around Distance. 0 puts them all at one distance.',
    'laser.x': 'Moves the whole group of beams left or right.',
    'laser.spread': 'How wide an area the beams cover.',
    'laser.depth': 'How far from the camera the beams stand.',
    'laser.motion': 'Sweep slides the beams side to side. Chase lights them one after another. Flicker switches them randomly. Pulse breathes them together.',
    'laser.speed': 'How fast the beam motion runs.',
    'laser.width': 'Thickness of each beam. Very low values give a hairline laser.',
    'laser.jitter': 'Breaks up the even spacing so the row reads as irregular strands rather than a comb.',
    'laser.widthVar': 'Mixes thin hairlines with a few thicker beams.',
    'laser.brightVar': 'Makes some beams dimmer than others.',
    'laser.endVar': 'Lets some beams stop short above the ground at different heights instead of all reaching it.',
    'laser.core': 'Turns the center of each beam white-hot while the glow around it keeps the color.',
    'laser.haze': 'A wide, soft glow the beams throw into the air around them. Many beams together light up a whole band of sky.',
    'laser.hazeWidth': 'How far the haze spreads from each beam.',
    'laser.glow': 'Soft haze around each beam. At 0 the beams are crisp and do not bloom much.',
    'laser.intensity': 'Brightness of the beams and their ground glow.',
    'laser.heightFade': 'How quickly the beams fade as they rise. 0 keeps them bright all the way up.',
    'laser.ground': 'The bright spot where each beam meets the terrain.',
    'laser.cast': 'How strongly the beams light the land around them, as the main light does: slopes facing a beam catch it, ridges in between block it.',
    'laser.reach': 'How far a beam\u2019s light carries across the land.',
    'laser.useLightColor': 'Uses the main light color instead of the lasers\' own.',
    'laser.hue': 'Color of the beams.',
    'laser.sat': 'Color strength of the beams. 0 is white.',
    'light.side': 'Which face of the panel gives off light. Front faces the camera. Back lights the far side, so you see a dark panel with light spilling around its edges. Both sides lights everything.',
    'scan.enabled': 'A second, razor-thin light that sweeps across the terrain like a scanner.',
    'scan.axis': 'Z sweeps toward or away from the camera. X sweeps side to side. Y sweeps a horizontal sheet from the top down, tracing the terrain at each height.',
    'scan.motion': 'In groups: a pack of lines crosses, and the next pack starts when the last line has left. Constant: lines keep coming one Gap apart, with no waiting. Back and forth: the lines turn round at each end.',
    'scan.edge': 'How far a line travels while it fades in at the start of the sweep, and fades out before the end. Each line fades by itself. 0 switches lines on and off sharply.',
    'scan.speed': 'How fast the scan line travels, in scene units per second.',
    'scan.from': 'Where each pass starts, as a fraction of the terrain along the chosen axis.',
    'scan.to': 'Where each pass ends, as a fraction of the terrain along the chosen axis.',
    'scan.haze': 'A soft glow each scan line throws into the mist around it, as the laser beams do.',
    'scan.hazeWidth': 'How far that glow spreads from the line.',
    'scan.ground': 'Light the scan line casts on the terrain near it, on the slopes facing it.',
    'scan.glow': 'Soft glow and bloom around the scan line. Turn it to 0 for the thinnest, crispest possible line; bloom is what makes a line look thick.',
    'scan.width': 'Thickness of the scan line. Very low values give a laser-sharp hairline; below one pixel wide it stays a hairline and just gets fainter.',
    'scan.intensity': 'Brightness of the scan line and its trail.',
    'scan.trail': 'How far the fading afterglow reaches behind the line. 0 turns it off.',
    'scan.trailAll': 'Gives each following line its own trail, not just the lead one. Topographic lines, vertices and wires revealed in the trail follow every line too. Each trail dims along with its line.',
    'scan.trailMode': 'Behind only shows the trail and glow strictly where the scanner has already passed, with nothing ahead of the lead line. Both sides spreads the glow evenly around the line.',
    'scan.useLightColor': 'Uses the main light color instead of the scanner\'s own.',
    'scan.hue': 'Color of the scan line.',
    'scan.sat': 'Color strength of the scan line. 0 is white.',
    'overlay.dotsMode': 'Always shows the simplified mesh vertices everywhere. Scanner trail shows them only where the scanner has just passed, in its color, and they fade away with the trail.',
    'overlay.wiresMode': 'Always shows the simplified mesh edges everywhere. Scanner trail shows them only inside the scanner trail, fading away behind it.',
    'overlay.contourMode': 'Always draws topographic lines everywhere. Scanner trail makes them glow only inside the trail. Both does the two at once.',
    'overlay.meshStep': 'The real mesh is far too dense to read, so this builds a simplified version from every Nth vertex of it, with straight edges between them. Higher is sparser. Applies when you let go.',
    'overlay.meshColor': 'Color of the vertex dots and wires.',
    'overlay.contourScanStrength': 'How bright the lines are inside the scanner trail.',
    'overlay.meshScanStrength': 'How bright the vertices and wires are inside the scanner trail. Brightness only; they still fade out with the trail.',
    'overlay.meshScanGrow': 'How much bigger vertices get while the scanner reveals them. 1 keeps them the same size.',
    'scan.count': 'How many parallel lines sweep together. Extra lines follow behind the first.',
    'scan.gap': 'Distance between one line and the next, in scene units.',
    'scan.fade': 'How much dimmer each following line is than the one ahead. 1 keeps them all equally bright.',
    'overlay.meshOpacity': 'How visible the mesh overlay is.',
    'overlay.dotSize': 'Diameter of each vertex dot in pixels. With perspective on, this is the size at a middle distance: nearer dots grow and farther ones shrink.',
    'overlay.dotPerspective': 'On, dots shrink with distance like real objects. Off, every dot is the same size on screen.',
    'overlay.contourStep': 'Height difference between neighboring lines. Smaller packs them closer.',
    'overlay.contourWidth': 'Thickness of the contour lines, in pixels.',
    'overlay.contourOpacity': 'How visible the contour lines are.',
    'overlay.contourLit': 'At 0 the lines show everywhere. At 1 they only appear where the light reaches.',
    'light.width': 'How wide the glowing rectangle is, in scene units. Glitch shape jumps return to this.',
    'light.height': 'How tall the rectangle is. The bottom edge stays planted as it grows.',
    'light.x': 'Slides the light left or right behind the ridges.',
    'light.bottom': 'Height of the bottom edge. Lower buries more of the light behind the terrain.',
    'light.spin': 'Rotates the shape in its own plane, like a wheel seen from the front.',
    'light.spinSpeed': 'Keeps it spinning. Negative spins the other way, 0 holds it at the Spin angle.',
    'light.turn': 'Turns the shape about its upright axis, like a revolving door. Its light sweeps round with it.',
    'light.tilt': 'Tips the shape forward or back, like a lid. With Turn and Spin it can face any way.',
    'light.tiltSpeed': 'Keeps it tipping over. Negative goes the other way, 0 holds it at the Tilt angle.',
    'light.depth': 'Gives the shape thickness: a panel becomes a box, a circle a drum, a ring a tube. The front and back shine as Shines toward says, the walls glow dimmer.',
    'light.hollow': 'Edges only keeps just the outlines of the solid, as glowing bars: a box becomes a wire frame, a drum two hoops.',
    'light.edge': 'How thick the glowing bars are.',
    'light.copies': 'More lights like the first, standing in a row behind it. The first lights the land in full; the others light it more simply and have no shafts in the haze.',
    'light.copyGap': 'How far each light stands behind the one before.',
    'light.copyShift': 'Moves each light sideways from the one before, so the row runs off at an angle.',
    'light.copyRise': 'Lifts each light above the one before, like a staircase.',
    'light.rides': 'In Travel: Stays ahead keeps the light at its place in front of you. Portals: lights open at random spots in the land ahead, stay open a while and close again, and pass by with the land while they are open.',
    'light.portalOn': 'On their own: portals keep opening at a steady rate. Or they open on each bar, beat or sound hit.',
    'light.portalRate': 'How many portals open each second.',
    'light.portalBurst': 'How many portals open on each bar, beat or hit.',
    'light.portalMax': 'The most portals open at the same time (8 at most). When it is full, new ones wait.',
    'light.portalOpen': 'How long a portal takes to open.',
    'light.portalHold': 'How long it stays fully open.',
    'light.portalClose': 'How long it takes to close.',
    'light.portalVar': 'How much opening, staying and closing differ from portal to portal.',
    'light.portalSizeVar': 'How much the portals differ in size.',
    'light.portalSpread': 'How wide the stretch of land is where portals open.',
    'light.portalRange': 'How deep that stretch is, around the light\u2019s Distance.',
    'light.portalRise': 'Lifts some portals higher above the ground than others.',
    'camera.surge': 'Lets the travel speed swell with the bass or loudness of the Sound tab, or pulse on each beat of the tempo.',
    'camera.surgeAmt': 'How much faster it goes at the top of a swell: 1 doubles the speed.',
    'camera.bends': 'How far the valley winds from side to side. 0 is a straight run. The land is rebuilt when this changes.',
    'camera.ride': 'How closely the camera follows the valley as it winds, sliding with the floor and looking into the bend ahead. 0 flies dead straight.',
    'camera.reach': 'How far into the distance the land goes on. Farther, and the last mountains are lost in the air before the land ends. The land is rebuilt when this changes.',
    'camera.roll': 'Tips the whole picture round the line of sight, like tilting your head.',
    'camera.rollSpeed': 'Keeps the picture turning round the line of sight, in degrees a second. Negative turns the other way. 0 holds still.',
    'light.portalWay': 'Sideways: from a thin upright slit. Upward: from a line at its foot. Grows: from a point. Fades in: full size at once, only its light comes up. A circle, ring or X always grows evenly from its middle.',
    'camera.steer': 'Slides the camera to the left or right of its path.',
    'scan.hitOn': 'What sends a line off. The sound hits come from the Sound tab; Beat and Bar from the tempo. The Send a line button, and the Send a scan line reaction in Events, always work.',
    'light.turnSpeed': 'Keeps it turning. Negative turns the other way, 0 holds it at the Turn angle.',
    'light.dist': 'How far behind the ridges the light stands. Farther means smaller and more fogged in.',
    'light.brightness': 'Overall power of the light, including what it casts on the terrain.',
    'light.halo': 'Strength of the glow around the light in the sky.',
    'light.haloSize': 'How far the glow spreads out from the edges.',
    'glitch.enabled': 'Turns random glitching on or off. The trigger buttons still work when it is off.',
    'glitch.rate': 'How often glitches happen. Higher means shorter calm spells between them.',
    'glitch.tear': 'How far horizontal bands of the image slip sideways during a glitch.',
    'strobe.mode': 'Flashes the light. Fast flashing can be uncomfortable, and can trigger seizures in people with photosensitive epilepsy. It stays off if your system is set to reduce motion.',
    'strobe.when': 'All the time, or only in waves: a short run of flashes set off by the beat, the bar or a sound hit, with the light steady in between.',
    'strobe.waveOn': 'What sets a wave off. Sound hits come from the Sound tab.',
    'strobe.waveLen': 'How long one wave of flashes lasts.',
    'strobe.waveFade': 'How much the flashes ease off toward the end of a wave. 0 keeps them at full depth.',
    'strobe.rand': 'Makes the flashes irregular: some come late, some run longer or shorter, some are dimmer, and now and then one never comes.',
    'strobe.depth': 'How dark the light goes between flashes. 100% is fully off.',
    'strobe.alt': 'Alternate two: every other flash takes the second colour.',
    'motion.changeOn': 'When the light takes a new size: never, on a timer, on the beat or bar of the tempo, or on a sound hit from the Sound tab. It uses the glide settings below.',
    'motion.changeEvery': 'Only every so many beats or hits bring a new size.',
    'glitch.hum': 'A faint electrical flutter in brightness while the light is steady.',
    'glitch.keepShape': 'After a shape jump, the chance the light keeps its new shape instead of snapping back.',
    'glitch.wFlicker': 'How likely a quick burst of on/off cuts is, relative to the other types.',
    'glitch.wBlackout': 'How likely the light is to go fully dark, then stutter back on.',
    'glitch.wJump': 'How likely the light is to jump to a new shape for a moment.',
    'glitch.wStutter': 'How likely the light is to jitter rapidly between two sizes.',
    'glitch.wScan': 'How likely the light is to collapse into a thin horizontal line.',
    'glitch.wBrown': 'How likely the light is to dim briefly, like a power sag.',
    'motion.mode': 'Cut snaps to a new size instantly. Glide animates the change. Mixed picks one at random each time.',
    'motion.duration': 'How long a glide takes, in seconds.',
    'motion.ease': 'The feel of a glide. Snap starts fast and settles; Spring overshoots a little; Steps moves in six hard increments.',
    'motion.glitchToo': 'When on, glitch shape jumps glide too. Flickers and stutters always cut.',
    'motion.auto': 'Moves the light to a new shape on a timer, using the glide settings above.',
    'motion.every': 'Seconds between automatic shape changes.',
    'color.hue': 'The color of the light. Needs some saturation to show.',
    'color.sat': 'How strong the color is. At 0 the light is pure white and the scene stays black and white.',
    'color.skyTint': 'Off keeps the sky and the glow around the light neutral while the terrain and fog take the color. On lets the color spill into the sky too.',
    'color.wash': 'Fades the face of the panel evenly toward white, like an overexposed light. The light it casts keeps its full color.',
    'color.animate': 'Cycle drifts the hue continuously. Random gives glitches and automatic shape changes a new color.',
    'color.speed': 'How fast the hue drifts in Cycle mode.',
    'color.chance': 'In Random mode, how often a glitch changes the color.',
    'image.saturation': 'How much color survives in the final image. 0 forces black and white.',
    'shading.direct': 'How strongly the light illuminates the slopes that face it.',
    'shading.fill': 'Soft light from the wide halo, which shows shape outside the direct beam.',
    'shading.spec': 'Shiny highlights where the snow reflects the light toward you.',
    'shading.sparkle': 'Tiny glinting snow crystals on lit surfaces close to the camera.',
    'shading.shadow': 'Higher makes shadow edges crisp; lower makes them soft and diffuse.',
    'shading.ambient': 'Faint light everywhere, so fully shadowed areas are not pure black.',
    'shading.cavity': 'Darkens gullies and cracks to add depth to the surface.',
    'surface.detail': 'Depth of the small-scale terrain detail: gullies, spurs and bumps.',
    'surface.rough': 'How much of the detail is in the finest features. Higher looks more jagged.',
    'surface.erosion': 'Carves detail along slopes into gullies. 0 gives plain rolling noise.',
    'surface.ripples': 'Wind-blown ripples in the snow on gentle slopes.',
    'surface.quality': 'Density of the terrain mesh. Higher shows finer silhouettes but costs frame rate.',
    'shape.seed': 'Picks a different random landscape. Seed 921 is the original.',
    'shape.massif': 'Height of the big slope rising toward the light.',
    'shape.peak': 'Height of the sharper peak on the left.',
    'shape.crests': 'Strength of the ridged, wind-carved crests.',
    'shape.far': 'Height of the hazy range behind the light.',
    'shape.foreground': 'Height of the dark ridge closest to the camera.',
    'air.fog': 'How quickly distant terrain fades into the dark.',
    'air.scatter': 'How much light glows in the fog when you look toward the light.',
    'air.haze': 'Low mist pooled in the valleys near the light.',
    'air.sky': 'Brightness of the sky away from the glow.',
    'air.vol': 'Mist in the air that the light really shines through. It glows around the light, dims what is far away, and ridges cast shadows into it.',
    'air.volHeight': 'How high the mist reaches above the valley floor before it thins out.',
    'air.shafts': 'How strongly ridges block the light in the mist, which makes shafts of light and shadow.',
    'air.forward': 'Low: the mist glows evenly from every side. High: it glows most when you look toward the light.',
    'air.patchy': 'Uneven banks of mist instead of an even layer.',
    'air.volDrift': 'How fast the banks of mist drift.',
    'air.volQuality': 'Smoother haze costs frame rate. Low is a little grainier.',
    'camera.travelSpeed': 'How fast the land comes toward the camera, in scene units a second. Negative backs away, 0 stands still.',
    'camera.mode': 'Travel flies forward for ever over an endless valley: the light keeps its place ahead while the land streams past. Still keeps the original view. Orbit reshapes the land in rings (relief in the middle, a clear valley, far peaks all round) and circles the camera through the valley at one steady height.',
    'camera.orbitSpeed': 'How fast the camera circles. Negative goes the other way, 0 holds it where it is.',
    'camera.orbitDist': 'How far the camera stays from the middle while it circles. The valley and the far peaks move out with it, so the terrain is rebuilt.',
    'camera.angle': 'Turns the camera around the middle by hand, on top of the circling. 0 is the front, 180 is behind the light.',
    'camera.tilt': 'In Orbit, tips the camera up (positive) or down (negative).',
    'camera.fov': 'Field of view. Lower is a telephoto look; higher is wide angle.',
    'camera.height': 'How high the camera sits above the terrain.',
    'camera.drift': 'Slow idle sway of the camera when you are not moving.',
    'image.exposure': 'Overall brightness of the image.',
    'lens.motionSplit': 'Separates the red, green and blue channels, but only where something is moving: glitches, glides, the scanner, lasers. Still areas stay clean. This is the largest split, in pixels. 0 turns it off.',
    'lens.splitSensitivity': 'How little movement it takes to trigger the split. Higher reacts to subtler changes.',
    'lens.splitLinger': 'How long the split hangs on after movement stops. 0 reacts instantly; higher leaves a fading echo.',
    'lens.splitMode': 'Horizontal shifts the channels sideways. Outward pushes them away from the center, stronger toward the edges.',
    'lens.splitTarget': 'Glow only fringes the bloom and streaks around bright areas. Whole image fringes everything, including the terrain.',
    'lens.splitGlitch': 'Extra split that kicks in during glitches with signal tear, then snaps back.',
    'lens.streak': 'Long lens streaks from the brightest areas, like an anamorphic lens. 0 turns them off.',
    'lens.streakLength': 'How far the streaks reach.',
    'lens.streakDir': 'Which way the streaks run. Cross draws both, like a star filter.',
    'lens.streakColor': 'From the light keeps the source color. Anamorphic blue gives the classic cinema-lens blue streak.',
    'lens.streakThreshold': 'How bright something has to be to throw a streak. Higher leaves only the light itself.',
    'image.contrast': 'Higher crushes the shadows and deepens the blacks.',
    'image.dof': 'A lens that is sharp at one distance only. Nearer and farther land blurs, and bright points open into soft discs. 0 turns it off; it costs some frame rate.',
    'image.focusOn': 'The light keeps the light sharp wherever the camera goes. A distance lets you set the sharp distance yourself.',
    'image.focus': 'How far from the camera the picture is sharp, when Focus on is set to A distance.',
    'image.bokeh': 'How much bright points stand out as discs when they are out of focus.',
    'image.bloom': 'Strength of the soft glow that bright areas spill over their surroundings.',
    'image.threshold': 'How bright something must be before it starts to bloom.',
    'image.vignette': 'Darkening toward the corners of the frame.',
    'image.grain': 'Amount of film grain.',
    'image.grainSize': 'Size of each grain speck, in pixels.',
    'image.grainMoves': 'Animates the grain like film. Off freezes it in place.',
    'image.scale': 'Rendering resolution relative to your screen. Lower is faster; higher is sharper.',
    'session.paused': 'Freezes glitches, color cycling, the scanner, lasers and camera drift.'
  };
  // Panel keys mirror the settings tree: light.width becomes lightWidth
  const KEY = {}, PATH = {};
  for (const sec in DEFAULTS) for (const k in DEFAULTS[sec]) {
    const pk = sec + k[0].toUpperCase() + k.slice(1);
    KEY[sec + '.' + k] = pk; PATH[pk] = [sec, k];
  }
  const D = path => { const [sec, k] = path.split('.'); return DEFAULTS[sec][k]; };
  const dec = step => (String(step).split('.')[1] || '').length;
  function sl(path, label, min, max, step, o) {
    o = o || {};
    const d = dec(step), unit = o.unit || '';
    const row = {
      k: KEY[path], label, min, max, step, value: D(path), tip: TIPS[path],
      format: o.format || (v => (o.zero && Math.abs(v) < step / 2) ? 'off' : v.toFixed(d) + unit),
    };
    if (o.lfo === false) row.lfo = false;
    return row;
  }
  const chips = (path, label, options) => ({ k: KEY[path], type: 'chips', label, value: D(path), options, tip: TIPS[path] });
  const onOff = (path, label) => chips(path, label, [[true, 'On'], [false, 'Off']]);
  const pv = obj => { const o = {}; for (const p in obj) o[KEY[p]] = obj[p]; return o; };

  const HUE = { format: v => v.toFixed(0) + '\u00b0' };
  const SEC = { unit: ' s' };
  const BEATS = [['bar', 'Bar'], ['beat', 'Beat'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat']];
  const PX = { unit: ' px' };

  let rebuildTimer = 0;
  const later = fn => { clearTimeout(rebuildTimer); rebuildTimer = setTimeout(fn, 250); };

  const togglePause = () => { setVal('session.paused', !P.session.paused); panel.barLabel('pause', P.session.paused ? 'Play' : 'Pause'); };
  const glitchNow = () => force(chooseType() || 'flicker');
  const newTerrain = () => { setVal('shape.seed', 1 + Math.floor(Math.random() * 999)); regenTerrain(); };
  const SPEC = ({
    title: 'Threshold',
    storageKey: 'threshold',
    hotkey: 'h',
    start: lowPower ? 'closed' : 'open',
    keep: [KEY['surface.quality'], KEY['image.scale'], KEY['session.paused'], KEY['air.volQuality']],
    shortcuts: { ' ': { label: 'Pause / play', run: () => togglePause() }, n: { label: 'New terrain', run: () => newTerrain() }, x: { label: 'Glitch the light now', run: () => glitchNow() } },
    bar: [{ id: 'pause', label: 'Pause', icon: 'pause', run: () => togglePause(), key: 'Space' }, '|',
          { label: 'Light glitch', run: () => glitchNow(), key: 'X' }, { label: 'New terrain', run: () => newTerrain(), key: 'N' }],
    reactions: [['lightglitch', 'Light glitch', () => glitchNow()], ['terrain', 'New terrain', () => newTerrain()], ['strobewave', 'Strobe wave', () => strobeWave()], ['sizechange', 'New size', () => sizeChange()], ['scanline', 'Send a scan line', () => fireScan()], ['laserflash', 'Laser flash', () => fireFlash(P.laser.flashBurst)], ['portal', 'Open a portal', () => firePortal(P.light.portalBurst)]],
    isPaused: () => P.session.paused,
    presets: [
      { name: 'Monolith', desc: 'The original: a white panel glitching over dark snow.',
        values: pv({ 'light.shape': 'rect', 'light.width': 66, 'light.height': 33, 'color.sat': 0, 'glitch.enabled': true,
                     'scan.enabled': false, 'laser.enabled': false, 'overlay.dotsMode': 'off', 'overlay.wiresMode': 'off',
                     'overlay.contourMode': 'off', 'lens.streak': 0, 'lens.motionSplit': 0 }) },
      { name: 'Blood signal', desc: 'A deep red panel, heavy glitching and colour splitting.',
        values: pv({ 'light.shape': 'rect', 'color.hue': 355, 'color.sat': 1, 'color.wash': 0, 'glitch.enabled': true,
                     'glitch.rate': 2.2, 'lens.motionSplit': 12, 'lens.streak': 0.4,
                     'scan.enabled': false, 'laser.enabled': false }) },
      { name: 'Ring gate', desc: 'A cold ring standing over the ridge, barely moving.',
        values: pv({ 'light.shape': 'ring', 'light.size': 52, 'light.ringWidth': 0.14, 'color.hue': 196, 'color.sat': 0.7,
                     'glitch.rate': 0.35, 'lens.streak': 0.5, 'lens.streakColor': 'blue',
                     'air.haze': 0.3, 'scan.enabled': false, 'laser.enabled': false }) },
      { name: 'Survey', desc: 'A scanner sweeping the valley, revealing contours and vertices.',
        values: pv({ 'light.brightness': 0.5, 'glitch.enabled': false, 'scan.enabled': true, 'scan.axis': 'z', 'scan.speed': 55,
                     'scan.count': 3, 'scan.gap': 14, 'scan.width': 0.02, 'scan.glow': 0.6, 'scan.trail': 14, 'scan.trailAll': true,
                     'scan.hue': 176, 'scan.sat': 1, 'overlay.contourMode': 'trail', 'overlay.dotsMode': 'trail',
                     'overlay.meshStep': 8, 'laser.enabled': false }) },
      { name: 'Wireframe', desc: 'The terrain as a low-poly mesh, lit by a dim panel.',
        values: pv({ 'light.brightness': 0.7, 'glitch.enabled': false, 'overlay.dotsMode': 'always', 'overlay.wiresMode': 'always',
                     'overlay.meshStep': 20, 'overlay.meshOpacity': 0.55, 'overlay.meshColor': '#9fe8ff', 'overlay.contourMode': 'off',
                     'shading.direct': 2.2, 'scan.enabled': false, 'laser.enabled': false }) },
      { name: 'Light curtain', desc: 'A band of uneven orange beams burning into the haze.',
        values: pv({ 'light.brightness': 0, 'laser.enabled': true, 'laser.count': 22, 'laser.layout': 'row', 'laser.spread': 70,
                     'laser.depth': 120, 'laser.jitter': 0.85, 'laser.width': 0.05, 'laser.widthVar': 0.8, 'laser.brightVar': 0.55,
                     'laser.endVar': 30, 'laser.core': 0.75, 'laser.glow': 1.1, 'laser.haze': 1.1, 'laser.hazeWidth': 40,
                     'laser.intensity': 1.6, 'laser.heightFade': 0.08, 'laser.hue': 24, 'laser.sat': 1, 'laser.motion': 'static',
                     'scan.enabled': false, 'overlay.dotsMode': 'off', 'overlay.contourMode': 'off' }) },
      { name: 'Laser show', desc: 'Scattered beams chasing each other in the dark.',
        values: pv({ 'light.brightness': 0.2, 'laser.enabled': true, 'laser.count': 14, 'laser.layout': 'scatter', 'laser.spread': 320,
                     'laser.depth': 180, 'laser.motion': 'chase', 'laser.speed': 1.4, 'laser.width': 0.03, 'laser.glow': 1.4,
                     'laser.haze': 0.5, 'laser.intensity': 2, 'laser.hue': 285, 'laser.sat': 0.95, 'glitch.enabled': false,
                     'scan.enabled': false }) },
      { name: 'Broken transmission', desc: 'Stacked lines, glitching and colour splitting.',
        values: pv({ 'light.shape': 'lines', 'light.lineCount': 14, 'light.lineWidth': 0.08, 'light.width': 90, 'light.height': 40,
                     'color.hue': 30, 'color.sat': 0.85, 'glitch.enabled': true, 'glitch.rate': 2.6,
                     'lens.motionSplit': 18, 'lens.splitSensitivity': 2, 'lens.streak': 0.8, 'image.grain': 1.8,
                     'scan.enabled': false, 'laser.enabled': false }) },
    ],
    tabs: [
      { id: 'light', name: 'Light', groups: [
        { name: 'Shape', open: true, rows: [
          chips('light.shape', 'Shape', [['rect', 'Panel'], ['circle', 'Circle'], ['ring', 'Ring'], ['x', 'X'], ['lines', 'Lines']]),
          sl('light.size', 'Size (round shapes)', 2, 120, 0.5),
          sl('light.width', 'Width', 2, 180, 1),
          sl('light.height', 'Height', 1, 90, 0.5),
          sl('light.ringWidth', 'Ring thickness', 0.01, 1, 0.01),
          sl('light.xWidth', 'X thickness', 0.01, 0.9, 0.005),
          sl('light.lineCount', 'Number of lines', 1, 64, 1),
          sl('light.lineWidth', 'Line thickness', 0.005, 4, 0.005),
          sl('light.depth', 'Depth', 0, 120, 0.5, { format: v => v < 0.01 ? 'flat' : v.toFixed(1) }),
          { ...chips('light.hollow', 'Body', [[false, 'Solid'], [true, 'Edges only']]), when: { [KEY['light.depth']]: '>0' } },
          { ...sl('light.edge', 'Edge thickness', 0.1, 8, 0.1), when: { [KEY['light.depth']]: '>0', [KEY['light.hollow']]: true } },
          chips('light.side', 'Shines toward', [['front', 'Front'], ['both', 'Both'], ['back', 'Back']]),
        ]},
        { name: 'Placement', rows: [
          sl('light.x', 'Left and right', -100, 140, 1),
          sl('light.bottom', 'Base height', -15, 70, 0.5),
          sl('light.dist', 'Distance', 110, 320, 1),
          { type: 'sub', text: 'Rotation' },
          sl('light.turn', 'Turn', 0, 360, 1, HUE),
          sl('light.tilt', 'Tilt', 0, 360, 1, HUE),
          sl('light.spin', 'Spin', 0, 360, 1, HUE),
          { type: 'sub', text: 'Keeps rotating' },
          sl('light.turnSpeed', 'Turn speed', -180, 180, 1, { format: v => v.toFixed(0) + '\u00b0/s' }),
          sl('light.tiltSpeed', 'Tilt speed', -180, 180, 1, { format: v => v.toFixed(0) + '\u00b0/s' }),
          sl('light.spinSpeed', 'Spin speed', -180, 180, 1, { format: v => v.toFixed(0) + '\u00b0/s' }),
        ]},
        { name: 'Row of lights', rows: [
          { ...sl('light.copies', 'Number of lights', 1, 8, 1), when: () => !(P.camera.mode === 'travel' && P.light.rides !== 'ahead') },
          { ...sl('light.copyGap', 'Gap', 10, 300, 1), when: () => !(P.camera.mode === 'travel' && P.light.rides !== 'ahead') && P.light.copies > 1 },
          { ...sl('light.copyShift', 'Step sideways', -80, 80, 1), when: () => !(P.camera.mode === 'travel' && P.light.rides !== 'ahead') && P.light.copies > 1 },
          { ...sl('light.copyRise', 'Step up', -30, 60, 0.5), when: () => !(P.camera.mode === 'travel' && P.light.rides !== 'ahead') && P.light.copies > 1 },
          { type: 'sub', text: 'In Travel' },
          { ...chips('light.rides', 'The light', [['ahead', 'Stays ahead'], ['portal', 'Portals']]), when: { [KEY['camera.mode']]: 'travel' } },
          { type: 'sub', text: 'Portals', when: { [KEY['camera.mode']]: 'travel', [KEY['light.rides']]: ['pass', 'portal'] } },
          { ...chips('light.portalOn', 'Portals open', [['auto', 'On their own'], ['bar', 'Bar'], ['beat', 'Beat'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat']]), when: { [KEY['camera.mode']]: 'travel', [KEY['light.rides']]: ['pass', 'portal'] } },
          { ...sl('light.portalRate', 'Portals a second', 0.05, 4, 0.05), when: { [KEY['camera.mode']]: 'travel', [KEY['light.rides']]: ['pass', 'portal'], [KEY['light.portalOn']]: 'auto' } },
          { ...sl('light.portalBurst', 'Portals each time', 1, 8, 1), when: { [KEY['camera.mode']]: 'travel', [KEY['light.rides']]: ['pass', 'portal'], [KEY['light.portalOn']]: ['bar', 'beat', 'kick', 'snare', 'hat'] } },
          { ...sl('light.portalMax', 'Open at once, at most', 1, 8, 1), when: { [KEY['camera.mode']]: 'travel', [KEY['light.rides']]: ['pass', 'portal'] } },
          { type: 'buttons', buttons: [{ label: 'Open a portal', onClick: () => firePortal(P.light.portalBurst) }], when: { [KEY['camera.mode']]: 'travel', [KEY['light.rides']]: ['pass', 'portal'] } },
          { ...chips('light.portalWay', 'Opens', [['wide', 'Sideways'], ['tall', 'Upward'], ['grow', 'Grows'], ['fade', 'Fades in']]), when: { [KEY['camera.mode']]: 'travel', [KEY['light.rides']]: ['pass', 'portal'] } },
          { ...sl('light.portalOpen', 'Opening takes', 0.02, 3, 0.01, SEC), when: { [KEY['camera.mode']]: 'travel', [KEY['light.rides']]: ['pass', 'portal'] } },
          { ...sl('light.portalHold', 'Stays open', 0, 12, 0.05, SEC), when: { [KEY['camera.mode']]: 'travel', [KEY['light.rides']]: ['pass', 'portal'] } },
          { ...sl('light.portalClose', 'Closing takes', 0.02, 3, 0.01, SEC), when: { [KEY['camera.mode']]: 'travel', [KEY['light.rides']]: ['pass', 'portal'] } },
          { ...sl('light.portalVar', 'Timing variation', 0, 1, 0.01, { zero: true }), when: { [KEY['camera.mode']]: 'travel', [KEY['light.rides']]: ['pass', 'portal'] } },
          { ...sl('light.portalSizeVar', 'Size variation', 0, 1, 0.01, { zero: true }), when: { [KEY['camera.mode']]: 'travel', [KEY['light.rides']]: ['pass', 'portal'] } },
          { ...sl('light.portalSpread', 'Left to right', 0, 500, 1), when: { [KEY['camera.mode']]: 'travel', [KEY['light.rides']]: ['pass', 'portal'] } },
          { ...sl('light.portalRange', 'Near to far', 0, 480, 1), when: { [KEY['camera.mode']]: 'travel', [KEY['light.rides']]: ['pass', 'portal'] } },
          { ...sl('light.portalRise', 'Height variation', 0, 80, 0.5, { zero: true }), when: { [KEY['camera.mode']]: 'travel', [KEY['light.rides']]: ['pass', 'portal'] } },
        ]},
        { name: 'Brightness and glow', rows: [
          sl('light.brightness', 'Brightness', 0, 3, 0.01, { zero: true }),
          sl('light.halo', 'Glow strength', 0, 3, 0.01, { zero: true }),
          sl('light.haloSize', 'Glow size', 0.2, 3, 0.01),
        ]},
        { name: 'Colour', rows: [
          sl('color.hue', 'Hue', 0, 360, 1, HUE),
          sl('color.sat', 'Saturation', 0, 1, 0.01, { zero: true }),
          sl('color.wash', 'Wash toward white', 0, 1, 0.01, { zero: true }),
          onOff('color.skyTint', 'Tint the sky'),
          sl('image.saturation', 'Colour in final image', 0, 1.5, 0.01, { zero: true }),
        ]},
      ]},
      { id: 'anim', name: 'Pulse', groups: [
        { name: 'Strobe', open: true, rows: [
          chips('strobe.mode', 'Strobe', [['off', 'Off'], ['tempo', 'On the beat'], ['free', 'Random']]),
          { ...chips('strobe.every', 'Flash every', [[0.25, '\u00bc beat'], [0.5, '\u00bd beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar']]), when: { [KEY['strobe.mode']]: 'tempo' } },
          { ...sl('strobe.rate', 'Random rate', 0.2, 12, 0.1, { format: v => v.toFixed(1) + ' /s' }), when: { [KEY['strobe.mode']]: 'free' } },
          { ...sl('strobe.rand', 'Randomness', 0, 1, 0.01, { zero: true }), when: { [KEY['strobe.mode']]: ['tempo', 'free'] } },
          { ...sl('strobe.duty', 'Flash length', 0.03, 0.95, 0.01, { format: v => Math.round(v * 100) + '%' }), when: { [KEY['strobe.mode']]: ['tempo', 'free'] } },
          { ...sl('strobe.depth', 'Depth', 0, 1, 0.01, { format: v => Math.round(v * 100) + '%' }), when: { [KEY['strobe.mode']]: ['tempo', 'free'] } },
          { ...chips('strobe.alt', 'Colours', [['one', 'One'], ['two', 'Alternate two']]), when: { [KEY['strobe.mode']]: ['tempo', 'free'] } },
          { ...sl('strobe.hue2', 'Second colour', 0, 360, 1, HUE), when: { [KEY['strobe.mode']]: ['tempo', 'free'], [KEY['strobe.alt']]: 'two' } },
          { type: 'sub', text: 'Waves', when: { [KEY['strobe.mode']]: ['tempo', 'free'] } },
          { ...chips('strobe.when', 'Strobes', [['always', 'All the time'], ['wave', 'In waves']]), when: { [KEY['strobe.mode']]: ['tempo', 'free'] } },
          { ...chips('strobe.waveOn', 'A wave starts on', BEATS), when: { [KEY['strobe.mode']]: ['tempo', 'free'], [KEY['strobe.when']]: 'wave' } },
          { ...sl('strobe.waveLen', 'A wave lasts', 0.1, 8, 0.05, SEC), when: { [KEY['strobe.mode']]: ['tempo', 'free'], [KEY['strobe.when']]: 'wave' } },
          { ...sl('strobe.waveFade', 'Eases off', 0, 1, 0.01, { zero: true }), when: { [KEY['strobe.mode']]: ['tempo', 'free'], [KEY['strobe.when']]: 'wave' } },
          { type: 'buttons', buttons: [{ label: 'Wave now', onClick: () => strobeWave() }], when: { [KEY['strobe.mode']]: ['tempo', 'free'], [KEY['strobe.when']]: 'wave' } },
        ]},
        { name: 'Size changes', open: true, rows: [
          chips('motion.changeOn', 'New size', [['off', 'Never'], ['time', 'On a timer']].concat(BEATS)),
          { ...sl('motion.every', 'Change every', 1, 30, 0.5, SEC), when: { [KEY['motion.changeOn']]: 'time' } },
          { ...sl('motion.changeEvery', 'Every', 1, 16, 1, { lfo: false, format: v => (Math.round(v) === 1 ? 'each one' : Math.round(v) + ' of them') }), when: { [KEY['motion.changeOn']]: ['bar', 'beat', 'kick', 'snare', 'hat'] } },
          { type: 'buttons', buttons: [{ label: 'New size now', onClick: () => sizeChange() }, { label: 'Original size', onClick: () => adoptShape(DEFAULTS.light.width, DEFAULTS.light.height) }] },
          { type: 'sub', text: 'How it changes' },
          chips('motion.mode', 'Size changes', [['cut', 'Cut'], ['glide', 'Glide'], ['random', 'Mixed']]),
          sl('motion.duration', 'Glide time', 0.05, 4, 0.05, SEC),
          chips('motion.ease', 'Glide style', [['smooth', 'Smooth'], ['snap', 'Snap'], ['spring', 'Spring'], ['linear', 'Linear'], ['steps', 'Steps']]),
        ]},
        { name: 'Glitches', rows: [
          onOff('glitch.enabled', 'Glitching'),
          sl('glitch.rate', 'How often', 0.1, 4, 0.05),
          sl('glitch.hum', 'Hum', 0, 4, 0.05, { zero: true }),
          { type: 'sub', text: 'Mix' },
          sl('glitch.wFlicker', 'Flicker', 0, 1, 0.01, { zero: true }),
          sl('glitch.wBlackout', 'Blackout', 0, 1, 0.01, { zero: true }),
          sl('glitch.wJump', 'Shape jump', 0, 1, 0.01, { zero: true }),
          sl('glitch.wStutter', 'Stutter', 0, 1, 0.01, { zero: true }),
          sl('glitch.keepShape', 'Chance a new shape sticks', 0, 1, 0.01),
          onOff('motion.glitchToo', 'Shape jumps glide'),
          { type: 'buttons', buttons: [{ label: 'Flicker', onClick: () => force('flicker') }, { label: 'Blackout', onClick: () => force('blackout') }] },
          { type: 'buttons', buttons: [{ label: 'Shape jump', onClick: () => force('jump') }, { label: 'Stutter', onClick: () => force('stutter') }] },
        ]},
        { name: 'Colour changes', rows: [
          chips('color.animate', 'Colour changes', [['off', 'Off'], ['cycle', 'Cycle'], ['random', 'Random']]),
          sl('color.speed', 'Cycle speed', 1, 180, 1, { format: v => v.toFixed(0) + '\u00b0/s' }),
          sl('color.chance', 'Chance a glitch recolours', 0, 1, 0.01),
        ]},
      ]},
      { id: 'scan', name: 'Scan', groups: [
        { name: 'Sweep', open: true, rows: [
          onOff('scan.enabled', 'Scanning light'),
          chips('scan.axis', 'Sweeps along', [['z', 'Z depth'], ['x', 'X sideways'], ['y', 'Y top down'], ['r', 'Out from the light']]),
          chips('scan.motion', 'Flow', [['loop', 'In groups'], ['flow', 'Constant'], ['bounce', 'Back and forth'], ['hits', 'On hits']]),
          { ...chips('scan.hitOn', 'A line on each', [['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat'], ['beat', 'Beat'], ['bar', 'Bar'], ['none', 'Button only']]), when: { [KEY['scan.motion']]: 'hits' } },
          { type: 'buttons', buttons: [{ label: 'Send a line', onClick: () => fireScan() }], when: { [KEY['scan.motion']]: 'hits' } },
          sl('scan.speed', 'Speed', 1, 300, 1),
          sl('scan.from', 'Start', 0, 1, 0.01),
          sl('scan.to', 'End', 0, 1, 0.01),
          { ...sl('scan.edge', 'Fade in and out', 0, 150, 1, { zero: true }), when: { [KEY['scan.motion']]: ['loop', 'flow', 'hits'] } },
        ]},
        { name: 'Lines', rows: [
          { ...sl('scan.count', 'Number of lines', 1, 16, 1), when: { [KEY['scan.motion']]: ['loop', 'bounce'] } },
          { ...sl('scan.gap', 'Gap between lines', 0.5, 60, 0.5), when: { [KEY['scan.motion']]: ['loop', 'flow', 'bounce'] } },
          { ...sl('scan.fade', 'Following lines fade', 0.2, 1, 0.01), when: { [KEY['scan.motion']]: ['loop', 'bounce'] } },
          sl('scan.width', 'Line thickness', 0.001, 4, 0.001),
          sl('scan.glow', 'Line glow', 0, 3, 0.01, { zero: true }),
          sl('scan.intensity', 'Brightness', 0, 6, 0.05, { zero: true }),
          sl('scan.haze', 'Glow in the haze', 0, 3, 0.01, { zero: true }),
          sl('scan.hazeWidth', 'Haze width', 2, 120, 1),
          sl('scan.ground', 'Glow on the ground', 0, 3, 0.05, { zero: true }),
        ]},
        { name: 'Trail', rows: [
          sl('scan.trail', 'Trail length', 0, 80, 0.5, { zero: true }),
          chips('scan.trailMode', 'Trail shows', [['behind', 'Behind only'], ['around', 'Both sides']]),
          { ...onOff('scan.trailAll', 'Trail on every line'), when: { [KEY['scan.motion']]: ['loop', 'bounce'] } },
          { type: 'note', text: 'Vertices, wires and topographic lines can be revealed in the trail: set them to Scanner trail on the Terrain tab.' },
        ]},
        { name: 'Scanner colour', rows: [
          onOff('scan.useLightColor', 'Match main light colour'),
          sl('scan.hue', 'Hue', 0, 360, 1, HUE),
          sl('scan.sat', 'Saturation', 0, 1, 0.01, { zero: true }),
        ]},
      ]},
      { id: 'lasers', name: 'Lasers', groups: [
        { name: 'Lasers', open: true, rows: [
          { type: 'buttons', buttons: [{ label: 'Light curtain preset', onClick: () => applyLaserPreset() }, { label: 'Shuffle beams', onClick: () => setVal('laser.seed', Math.floor(Math.random() * 1000)) }] },
          onOff('laser.enabled', 'Vertical lasers'),
          { ...sl('laser.count', 'Number of beams', 1, 48, 1), when: { [KEY['camera.mode']]: ['still', 'orbit'] } },
          { ...chips('laser.layout', 'Layout', [['row', 'Row'], ['scatter', 'Scattered']]), when: { [KEY['camera.mode']]: ['still', 'orbit'] } },
          { ...chips('laser.flashOn', 'Flashes come', [['auto', 'On their own'], ['bar', 'Bar'], ['beat', 'Beat'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat']]), when: { [KEY['camera.mode']]: 'travel' } },
          { ...sl('laser.flashRate', 'Flashes a second', 0.2, 20, 0.1), when: { [KEY['camera.mode']]: 'travel', [KEY['laser.flashOn']]: 'auto' } },
          { ...sl('laser.flashBurst', 'Flashes each time', 1, 12, 1), when: { [KEY['camera.mode']]: 'travel', [KEY['laser.flashOn']]: ['bar', 'beat', 'kick', 'snare', 'hat'] } },
          { ...sl('laser.flashLen', 'A flash lasts', 0.05, 3, 0.01, { unit: ' s' }), when: { [KEY['camera.mode']]: 'travel' } },
          { ...sl('laser.flashRange', 'Near to far', 0, 480, 1), when: { [KEY['camera.mode']]: 'travel' } },
          { type: 'buttons', buttons: [{ label: 'Flash now', onClick: () => fireFlash(P.laser.flashBurst) }], when: { [KEY['camera.mode']]: 'travel' } },
          sl('laser.x', 'Left and right', -250, 250, 1),
          sl('laser.spread', 'Spread', 0, 600, 1),
          sl('laser.depth', 'Distance', 30, 420, 1),
          { ...sl('laser.jitter', 'Uneven spacing', 0, 1, 0.01, { zero: true }), when: { [KEY['camera.mode']]: ['still', 'orbit'] } },
          { ...chips('laser.motion', 'Motion', [['static', 'Still'], ['sweep', 'Sweep'], ['chase', 'Chase'], ['flicker', 'Flicker'], ['pulse', 'Pulse']]), when: { [KEY['camera.mode']]: ['still', 'orbit'] } },
          { ...sl('laser.speed', 'Speed', 0.05, 5, 0.05), when: { [KEY['camera.mode']]: ['still', 'orbit'] } },
        ]},
        { name: 'Laser look', rows: [
          sl('laser.width', 'Beam thickness', 0.002, 2, 0.002),
          sl('laser.widthVar', 'Thickness variation', 0, 1, 0.01, { zero: true }),
          sl('laser.brightVar', 'Brightness variation', 0, 1, 0.01, { zero: true }),
          sl('laser.endVar', 'Uneven bottom ends', 0, 80, 0.5, { zero: true }),
          sl('laser.core', 'White-hot core', 0, 1, 0.01, { zero: true }),
          sl('laser.glow', 'Beam glow', 0, 3, 0.01, { zero: true }),
          sl('laser.haze', 'Haze around the beams', 0, 3, 0.01, { zero: true }),
          sl('laser.hazeWidth', 'Haze width', 2, 120, 1),
          sl('laser.intensity', 'Brightness', 0, 6, 0.05, { zero: true }),
          sl('laser.heightFade', 'Fade with height', 0, 3, 0.01, { zero: true }),
          sl('laser.ground', 'Spot on the ground', 0, 3, 0.05, { zero: true }),
          sl('laser.cast', 'Light on the terrain', 0, 4, 0.05, { zero: true }),
          sl('laser.reach', 'Reach', 0.2, 4, 0.05),
          onOff('laser.useLightColor', 'Match main light colour'),
          sl('laser.hue', 'Hue', 0, 360, 1, HUE),
          sl('laser.sat', 'Saturation', 0, 1, 0.01, { zero: true }),
        ]},
      ]},
      { id: 'terrain', name: 'Terrain', groups: [
        { name: 'Shape', open: true, rows: [
          { type: 'note', text: 'These rebuild the terrain, which takes a moment.' },
          sl('shape.seed', 'Seed', 1, 999, 1, { lfo: false }),
          sl('shape.massif', 'Main slope', 0, 2.2, 0.01, { lfo: false }),
          sl('shape.peak', 'Left peak', 0, 3, 0.01, { lfo: false }),
          sl('shape.crests', 'Crests', 0, 2.5, 0.01, { lfo: false }),
          sl('shape.far', 'Far range', 0, 2.5, 0.01, { lfo: false }),
          sl('shape.foreground', 'Foreground ridge', 0, 3, 0.01, { lfo: false }),
        ]},
        { name: 'Surface', rows: [
          sl('surface.detail', 'Detail depth', 0, 40, 0.5),
          sl('surface.rough', 'Roughness', 0.3, 0.72, 0.01),
          sl('surface.erosion', 'Erosion', 0, 4, 0.05, { zero: true }),
          sl('surface.ripples', 'Wind ripples', 0, 4, 0.05, { zero: true }),
        ]},
        { name: 'Shading', rows: [
          sl('shading.direct', 'Direct light', 0, 14, 0.1),
          sl('shading.fill', 'Soft fill', 0, 1.5, 0.01),
          sl('shading.spec', 'Highlights', 0, 4, 0.05),
          sl('shading.sparkle', 'Snow sparkle', 0, 6, 0.1, { zero: true }),
          sl('shading.shadow', 'Shadow hardness', 0.15, 4, 0.05),
          sl('shading.ambient', 'Ambient', 0, 6, 0.05),
          sl('shading.cavity', 'Crevice darkening', 0, 3, 0.05),
        ]},
        { name: 'Mesh overlay', rows: [
          chips('overlay.dotsMode', 'Vertices', [['off', 'Off'], ['always', 'Always'], ['trail', 'Scanner trail']]),
          chips('overlay.wiresMode', 'Wires', [['off', 'Off'], ['always', 'Always'], ['trail', 'Scanner trail']]),
          sl('overlay.meshStep', 'Show every Nth vertex', 1, 64, 1, { lfo: false }),
          sl('overlay.dotSize', 'Vertex size', 0.5, 14, 0.5, PX),
          onOff('overlay.dotPerspective', 'Size follows perspective'),
          { type: 'color', colors: [{ k: KEY['overlay.meshColor'], label: 'Mesh', value: D('overlay.meshColor') }] },
          sl('overlay.meshOpacity', 'Mesh opacity', 0, 1, 0.01),
          sl('overlay.meshScanStrength', 'Brightness in the trail', 0, 4, 0.05),
          sl('overlay.meshScanGrow', 'Vertex size in the trail', 0.5, 4, 0.05),
        ]},
        { name: 'Topographic lines', rows: [
          chips('overlay.contourMode', 'Topographic lines', [['off', 'Off'], ['always', 'Always'], ['trail', 'Scanner trail'], ['both', 'Both']]),
          sl('overlay.contourStep', 'Line spacing', 0.5, 15, 0.1),
          sl('overlay.contourWidth', 'Line thickness', 0.3, 4, 0.05, PX),
          sl('overlay.contourOpacity', 'Line opacity', 0, 1, 0.01),
          sl('overlay.contourLit', 'Only where lit', 0, 1, 0.01),
          sl('overlay.contourScanStrength', 'Brightness in the trail', 0, 4, 0.05),
        ]},
      ]},
      { id: 'view', name: 'Camera', groups: [
        { name: 'Camera', open: true, rows: [
          chips('camera.mode', 'Camera', [['still', 'Still'], ['orbit', 'Orbit'], ['travel', 'Travel']]),
          { ...sl('camera.travelSpeed', 'Travel speed', -60, 150, 1), when: { [KEY['camera.mode']]: 'travel' } },
          { ...chips('camera.surge', 'Speed swells with', [['off', 'Nothing'], ['bass', 'Bass'], ['level', 'Loudness'], ['beat', 'Beat']]), when: { [KEY['camera.mode']]: 'travel' } },
          { ...sl('camera.surgeAmt', 'Swell', 0, 6, 0.05, { zero: true }), when: { [KEY['camera.mode']]: 'travel', [KEY['camera.surge']]: ['bass', 'level', 'beat'] } },
          { ...sl('camera.bends', 'Valley bends', 0, 2, 0.01, { zero: true, lfo: false }), when: { [KEY['camera.mode']]: 'travel' } },
          { ...sl('camera.ride', 'Rides the bends', 0, 1, 0.01, { zero: true }), when: { [KEY['camera.mode']]: 'travel' } },
          { ...sl('camera.steer', 'Steer', -60, 60, 0.5), when: { [KEY['camera.mode']]: 'travel' } },
          { ...sl('camera.reach', 'Land reaches', 560, 1600, 10, { lfo: false }), when: { [KEY['camera.mode']]: 'travel' } },
          { ...sl('camera.orbitSpeed', 'Orbit speed', -30, 30, 0.5, { format: v => v.toFixed(1) + '\u00b0/s' }), when: { [KEY['camera.mode']]: 'orbit' } },
          { ...sl('camera.orbitDist', 'Orbit distance', 150, 420, 1, { lfo: false }), when: { [KEY['camera.mode']]: 'orbit' } },
          { ...sl('camera.angle', 'Angle', 0, 360, 1, { format: v => v.toFixed(0) + '\u00b0' }), when: { [KEY['camera.mode']]: 'orbit' } },
          { ...sl('camera.tilt', 'Tilt', -35, 35, 0.5, { format: v => (v > 0 ? '+' : '') + v.toFixed(1) + '\u00b0' }), when: { [KEY['camera.mode']]: 'orbit' } },
          sl('camera.roll', 'Roll', -180, 180, 1, { format: v => v.toFixed(0) + '\u00b0' }),
          sl('camera.rollSpeed', 'Roll speed', -90, 90, 0.5, { format: v => v.toFixed(1) + '\u00b0/s' }),
          sl('camera.fov', 'Field of view', 15, 75, 0.5, { format: v => v.toFixed(0) + '\u00b0' }),
          sl('camera.height', 'Height', 8, 80, 0.5),
          sl('camera.drift', 'Idle drift', 0, 5, 0.05, { zero: true }),
        ]},
        { name: 'Depth of field', rows: [
          sl('image.dof', 'Depth of field', 0, 2, 0.01, { zero: true }),
          chips('image.focusOn', 'Focus on', [['light', 'The light'], ['dist', 'A distance']]),
          sl('image.focus', 'Focus distance', 10, 800, 1),
          sl('image.bokeh', 'Bright discs', 0, 3, 0.05, { zero: true }),
        ]},
      ]},
      { id: 'air', name: 'Air', groups: [
        { name: 'Atmosphere', open: true, rows: [
          sl('air.fog', 'Fog density', 0, 0.01, 0.0001, { format: v => v.toFixed(4) }),
          sl('air.scatter', 'Light in the fog', 0, 4, 0.05, { zero: true }),
          sl('air.haze', 'Mist by the light', 0, 1, 0.01, { zero: true }),
          sl('air.sky', 'Sky brightness', 0, 6, 0.05, { zero: true }),
        ]},
        { name: 'Haze', open: true, rows: [
          sl('air.vol', 'Haze', 0, 2, 0.01, { zero: true }),
          sl('air.volHeight', 'Height', 5, 150, 1),
          sl('air.shafts', 'Light shafts', 0, 1, 0.01, { zero: true }),
          sl('air.forward', 'Glow toward the light', 0, 0.85, 0.01),
          sl('air.patchy', 'Patchiness', 0, 1, 0.01, { zero: true }),
          sl('air.volDrift', 'Drift', 0, 5, 0.05, { zero: true }),
          chips('air.volQuality', 'Quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]),
        ]},
      ]},
      { id: 'finish', name: 'Finish', groups: [
        { name: 'Tone', open: true, rows: [
          sl('image.exposure', 'Exposure', 0.3, 4, 0.01),
          sl('image.contrast', 'Contrast', 0.6, 2.2, 0.01),
          sl('image.vignette', 'Vignette', 0, 1, 0.01, { zero: true }),
        ]},
        { name: 'Bloom and streaks', rows: [
          sl('image.bloom', 'Bloom', 0, 5, 0.05, { zero: true }),
          sl('image.threshold', 'Bloom threshold', 0.2, 4, 0.05),
          sl('lens.streak', 'Streaks', 0, 3, 0.01, { zero: true }),
          sl('lens.streakLength', 'Streak length', 0.2, 4, 0.05),
          chips('lens.streakDir', 'Streak direction', [['h', 'Horizontal'], ['v', 'Vertical'], ['cross', 'Cross']]),
          chips('lens.streakColor', 'Streak colour', [['natural', 'From the light'], ['blue', 'Anamorphic blue']]),
          sl('lens.streakThreshold', 'Streak threshold', 0.3, 6, 0.05),
        ]},
        { name: 'Split and grain', rows: [
          sl('lens.motionSplit', 'RGB split on motion', 0, 30, 0.5, Object.assign({ zero: true }, PX)),
          sl('lens.splitSensitivity', 'Motion sensitivity', 0.2, 5, 0.05),
          sl('lens.splitLinger', 'Linger', 0, 0.95, 0.01, { zero: true }),
          chips('lens.splitMode', 'Split direction', [['horizontal', 'Horizontal'], ['radial', 'Outward']]),
          chips('lens.splitTarget', 'Split applies to', [['glow', 'Glow only'], ['all', 'Whole image']]),
          sl('image.grain', 'Grain', 0, 4, 0.05, { zero: true }),
          sl('image.grainSize', 'Grain size', 1, 5, 0.1, PX),
          onOff('image.grainMoves', 'Moving grain'),
        ]},
        { name: 'Performance', rows: [
          chips('surface.quality', 'Mesh quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']]),
          sl('image.scale', 'Render resolution', 0.5, 2, 0.05, { lfo: false, format: v => v.toFixed(2) + '\u00d7' }),
          onOff('session.paused', 'Pause time'),
        ]},
      ]},
    ],
    onChange(k, v) {
      const p = PATH[k];
      if (p) P[p[0]][p[1]] = v;
      if (k === KEY['surface.quality']) later(rebuildMesh);
      else if (k === KEY['image.scale']) later(applyScale);
      else if (k === KEY['overlay.meshStep']) later(rebuildOverlay);
      else if ((p && p[0] === 'shape') || k === KEY['camera.mode'] || k === KEY['camera.orbitDist'] || k === KEY['camera.bends'] || k === KEY['camera.reach']) later(regenTerrain);
    },
    onPreset() {
      // A preset can move the seed, the mesh density and the resolution all at once
      syncFromPanel(); later(() => { regenTerrain(); rebuildOverlay(); });
    },
  });

  // [studio] the studio's inspector shows SPEC's tabs; the layer's values live in host.values
  const panel = { values: host.values, set: (k, v) => host.set(k, v), status() {}, barLabel() {}, tick() {}, trigger: (ev) => host.trigger(ev),
                  beats: () => beatsNow };   // [studio] beats from the studio's clock (set each frame)

  // The renderer reads P; the panel owns the values, so copy them across each frame
  function syncFromPanel() {
    const v = panel.values;
    for (const pk in PATH) { const val = v[pk]; if (val !== undefined) { const p = PATH[pk]; P[p[0]][p[1]] = val; } }
  }
  function setVal(path, v) {
    const pk = KEY[path];
    if (pk !== undefined && pk in panel.values) panel.set(pk, v);
    setP(path, v);
  }
  function ensureSat() { if (P.color.animate !== 'off' && P.color.sat < 0.05) setVal('color.sat', 0.85); }
  function applyLaserPreset() {
    const v = { enabled: true, count: 22, layout: 'row', spread: 70, depth: 120, jitter: 0.85, width: 0.05, widthVar: 0.8,
                brightVar: 0.55, endVar: 30, core: 0.75, glow: 1.1, haze: 1.1, hazeWidth: 40, intensity: 1.6,
                heightFade: 0.08, ground: 1.2, motion: 'static', useLightColor: false, hue: 24, sat: 1 };
    for (const k in v) setVal('laser.' + k, v[k]);
  }
  syncFromPanel();
  if (P.surface.quality !== DEFAULTS.surface.quality) rebuildMesh();
  if (P.image.scale !== DEFAULTS.image.scale) applyScale();
  if (P.overlay.meshStep !== DEFAULTS.overlay.meshStep) rebuildOverlay();
  if (JSON.stringify(P.shape) !== JSON.stringify(DEFAULTS.shape) || P.camera.mode !== 'still') regenTerrain();

  function fitView() {   // [studio] the layer's size, from the studio
    camera.aspect = host.W / host.H;
    camera.updateProjectionMatrix();
    allocTargets();
  }

  // =====================================================================
  // Loop
  // =====================================================================
  let simTime = 0, beatsNow = 0;
  const tmpMeshCol = new THREE.Color();
  const tmpLook = new THREE.Vector3();
  const HAZE_STEPS = { low: 10, medium: 18, high: 30 };
  let orbitTurn = 0, rollTurn = 0;
  const rtOut = mkRT(2, 2, false);   // [studio] what the layer hands the studio
  /* [studio] the clock jumped (a scrub, a loop, the start of a render): everything this layer has added up over time is set
     to where the studio's time is, so a moment always looks the same whichever way it was reached. Steady speeds land
     exactly; a speed that was itself moving on the way there is taken as it is now. */
  let scanSeek = false;
  function seekTo(t) {
    syncFromPanel();
    const C = P.camera, L = P.light, A = P.air;
    simTime = t;
    orbitTurn = ((t * C.orbitSpeed) % 360 + 360) % 360;
    spinGo = ((t * L.spinSpeed) % 360 + 360) % 360; turnGo = ((t * L.turnSpeed) % 360 + 360) % 360;
    tiltGo = ((t * L.tiltSpeed) % 360 + 360) % 360; rollTurn = ((t * C.rollSpeed) % 360 + 360) % 360;
    // Travel: the land is where its speed puts it (the belt bakes the rows that come into view on the next step)
    if (TRV.on) TRV.dist = t * C.travelSpeed;
    scanTrvWas = null; scanHitsWere = null; scanBeatWas = null; scanShots.length = 0;
    strobeT = t * P.strobe.rate; waveAge = 1e9; waveDue = 0; sizeDue = 0;
    flashes = []; flashDue = 0; portals.fill(null); portalDue = 0;
    for (const h of [waveHits, sizeHits, flashHits, portalHits]) h.reset();
    U.uVolT.value = t * A.volDrift * 0.03;
    U.uVolJ.value = 0;
    scanSeek = true;
    reseedGlitch(t);
    steps = []; stepEnd = 0; idleUntil = t + 0.8 + rng() * 2; nextAuto = 0; prevFromGlitch = false;
    for (const tw of [shapeTw, colorTw]) { tw.cur = null; tw.from = null; tw.to = null; tw.dur = 0; }
  }
  function frame(out, f) {
    const dt = f.dt, now = f.t * 1000;
    renderer.resetState();
    beatsNow = f.beats || 0;
    if (f.jumped) seekTo(f.t);
    syncFromPanel();
    if (!P.session.paused) simTime += dt;
    const t = simTime;

    // Push settings into uniforms
    const S = P.shading, F = P.surface, A = P.air, I = P.image;
    U.uDirect.value = S.direct; U.uFill.value = S.fill; U.uSpec.value = S.spec; U.uSparkle.value = S.sparkle;
    U.uShadowK.value = S.shadow; U.uAmbient.value = S.ambient; U.uCavity.value = S.cavity;
    U.uDetail.value = F.detail; U.uRough.value = F.rough; U.uErosion.value = F.erosion; U.uRipple.value = F.ripples;
    // Orbit: the far peaks are farther off than in the still view; thin the fog by as much so they read the same
    U.uFog.value = A.fog * (ORB.on ? 400 / (2 * ORB.R + 140) : 1); U.uScatter.value = A.scatter; U.uHaze.value = A.haze; U.uSky.value = A.sky;
    U.uVol.value = A.vol; U.uVolH.value = A.volHeight; U.uShafts.value = A.shafts; U.uVolG.value = A.forward; U.uPatchy.value = A.patchy;
    U.uVolSteps.value = HAZE_STEPS[A.volQuality] || 18;
    if (!P.session.paused) U.uVolT.value += dt * A.volDrift * 0.03;
    U.uVolJ.value = I.grainMoves && !P.session.paused ? (U.uVolJ.value + 0.618034) % 1 : 0;
    U.uHalo.value = P.light.halo; U.uHaloSize.value = P.light.haloSize;
    brightMat.uniforms.uThresh.value = I.threshold;
    const cu = compMat.uniforms;
    cu.uBloom.value = I.bloom; cu.uExposure.value = I.exposure; cu.uGamma.value = I.contrast;
    cu.uVignette.value = I.vignette; cu.uGrain.value = I.grain; cu.uGrainSize.value = I.grainSize; cu.uSat.value = I.saturation; cu.uBurn.value = P.color.wash;
    U.uSkyTint.value = P.color.skyTint ? 1 : 0; cu.uBloomTint.value = P.color.skyTint ? 1 : 0;
    U.uSide.value = P.light.side === 'both' ? 0 : P.light.side === 'back' ? -1 : 1;
    const O = P.overlay;
    U.uWireOpacity.value = O.meshOpacity; U.uDotSize.value = O.dotSize; U.uPR.value = host.unit * P.image.scale; U.uDotPersp.value = O.dotPerspective ? 1 : 0;
    const scanOn = P.scan.enabled;
    const dotsOn = O.dotsMode === 'always', wiresOn = O.wiresMode === 'always';
    const dotsTrail = O.dotsMode === 'trail' && scanOn, wiresTrail = O.wiresMode === 'trail' && scanOn;
    U.uDotsBase.value = dotsOn ? 1 : 0; U.uWiresBase.value = wiresOn ? 1 : 0;
    U.uDotsScan.value = dotsTrail ? O.meshScanStrength : 0;
    U.uWiresScan.value = wiresTrail ? O.meshScanStrength : 0;
    U.uMeshScanGrow.value = O.meshScanGrow;
    meshPoints.visible = dotsOn || dotsTrail; meshLines.visible = wiresOn || wiresTrail;
    tmpMeshCol.set(O.meshColor); U.uMeshCol.value.set(tmpMeshCol.r, tmpMeshCol.g, tmpMeshCol.b);
    U.uContour.value = ['always', 'both'].includes(O.contourMode) ? O.contourOpacity : 0; U.uContourStep.value = O.contourStep;
    U.uContourWidth.value = O.contourWidth; U.uContourLit.value = O.contourLit;
    U.uContourScan.value = ['trail', 'both'].includes(O.contourMode) ? O.contourScanStrength : 0;

    travelStep(P.session.paused ? 0 : dt);
    U.uOv.value.set(TRV.on && OV.sz > 0 ? 1 : 0, OV.sz > 0 ? pmod(TRV.dist, OV.sz) : 0, OV.far);
    lightDt = dt;
    updateLight(t);
    updateScanner(P.session.paused ? 0 : dt);
    updateLasers(t);
    U.uPxAngle.value = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(H, 1);

    // Camera
    const C = P.camera;
    const wide = lens(C.fov, host.H, host.ref);   // [studio] the view goes with the canvas
    if (camera.fov !== wide) { camera.fov = wide; camera.updateProjectionMatrix(); }
    const bx = Math.sin(t * 0.13) * 0.6 * C.drift, by = Math.sin(t * 0.17 + 1.3) * 0.3 * C.drift;
    tmpLook.set(LOOK_BASE.x, LOOK_BASE.y + (C.height - 30) * 0.35, LOOK_BASE.z);
    if (ORB.on) {
      // Circle the middle of the terrain, in the valley carved for it; angle 0 is the still view's side
      if (!P.session.paused) orbitTurn = (orbitTurn + dt * C.orbitSpeed) % 360;
      const a = THREE.MathUtils.degToRad(orbitTurn + C.angle), sa = Math.sin(a), ca = Math.cos(a);
      const px = ORB.cx + sa * ORB.R + ca * bx, pz = ORB.cz + ca * ORB.R - sa * bx;
      camera.position.set(px, C.height + by, pz);
      U.uGridO.value.set(px, pz); U.uGridF.value.set(-sa, -ca);
      U.uGridS.value = Math.max(1, (2 * ORB.R + 520) / 640);   // the mesh reaches past the far peaks across the circle
      tmpLook.y += Math.tan(THREE.MathUtils.degToRad(C.tilt)) * ORB.R;
    } else {
      U.uGridS.value = travelReach();
      // Travel: the camera can ride the valley's bends (it slides to where the floor is and looks into the bend ahead) and be steered sideways
      const side = TRV.on ? C.ride * (travelRow(CAM_BASE.z - TRV.dist).path - 2) + C.steer : 0;
      if (TRV.on) tmpLook.x += C.ride * (travelRow(-110 - TRV.dist).path - 2) + C.steer * 0.6;
      camera.position.set(CAM_BASE.x + bx + side, C.height + by, CAM_BASE.z);
      U.uGridO.value.set(8 + side, 70); U.uGridF.value.set(0, -1);
    }
    camera.lookAt(tmpLook);
    // Roll: the picture turns round the line of sight, by a set angle and at a steady speed
    if (!P.session.paused) rollTurn = (rollTurn + dt * C.rollSpeed) % 360;
    if (C.roll || rollTurn) camera.rotateZ(THREE.MathUtils.degToRad(C.roll + rollTurn));
    // The sky is a backdrop that stays behind whatever the camera faces
    const gf = U.uGridF.value;
    // ...and behind the farthest land: in Orbit the mesh reaches farther, so the backdrop moves out with it
    const gs = U.uGridS.value;
    sky.scale.setScalar(gs);
    sky.position.set(camera.position.x + gf.x * 650 * gs, 400 * gs, camera.position.z + gf.y * 650 * gs);
    sky.rotation.y = Math.atan2(-gf.x, -gf.y);

    renderer.setRenderTarget(rtScene);
    renderer.render(scene, camera);
    // Depth of field (only when it is on, and where depth can be read)
    let sceneTex = rtScene.texture;
    if (I.dof > 0.001 && rtScene.depthTexture) {
      const du = dofMat.uniforms;
      du.tSrc.value = rtScene.texture; du.tDepth.value = rtScene.depthTexture; du.uRes.value.set(W, H);
      du.uNF.value.set(camera.near, camera.far);
      du.uFocus.value = I.focusOn === 'light' ? Math.max(camera.position.distanceTo(U.uRectC.value), 5) : I.focus;
      du.uAmt.value = I.dof * H * 0.03; du.uMax.value = Math.max(2, H * 0.022 * Math.min(I.dof, 1.5) + 2);
      du.uHi.value = I.bokeh * 2; du.uJit.value = U.uVolJ.value;
      pass(dofMat, rtDof);
      sceneTex = rtDof.texture;
    }
    brightMat.uniforms.tSrc.value = sceneTex; pass(brightMat, bloomA1);
    blur(bloomA1, bloomB1, W >> 2, H >> 2, 1.0);
    blur(bloomA1, bloomB1, W >> 2, H >> 2, 2.0);
    blurMat.uniforms.tSrc.value = bloomA1.texture; blurMat.uniforms.uDir.value.set(0, 0); pass(blurMat, bloomA2);
    blur(bloomA2, bloomB2, W >> 3, H >> 3, 1.5);
    blur(bloomA2, bloomB2, W >> 3, H >> 3, 3.0);
    const Ln = P.lens;
    if (Ln.streak > 0) {
      brightMat.uniforms.uThresh.value = Ln.streakThreshold;
      brightMat.uniforms.uCompress.value = 1.5;
      brightMat.uniforms.tSrc.value = sceneTex; pass(brightMat, streakSrc);
      brightMat.uniforms.uThresh.value = I.threshold; brightMat.uniforms.uCompress.value = 0;
      const sw = W >> 1, sh = H >> 1, len = 90 * Ln.streakLength / 32;   // tail length in half-res pixels
      streakMat.uniforms.tSrc.value = streakSrc.texture;
      if (Ln.streakDir !== 'v') { streakMat.uniforms.uDir.value.set(len / sw, 0); pass(streakMat, streakH); } else pass(clearMat, streakH);
      if (Ln.streakDir !== 'h') { streakMat.uniforms.uDir.value.set(0, len / sh); pass(streakMat, streakV); } else pass(clearMat, streakV);
      // Feather the horizontal streak's top and bottom edges (streakSrc is free to reuse now)
      blurMat.uniforms.tSrc.value = streakH.texture; blurMat.uniforms.uDir.value.set(0, 3.0 / sh); pass(blurMat, streakSrc);
      blurMat.uniforms.tSrc.value = streakSrc.texture; blurMat.uniforms.uDir.value.set(0, 6.0 / sh); pass(blurMat, streakH);
    }
    cu.tSH.value = streakH.texture; cu.tSV.value = streakV.texture;
    cu.uStreak.value = Ln.streak * 0.9; cu.uStreakBlue.value = Ln.streakColor === 'blue' ? 1 : 0;
    cu.uSplit.value = f.jumped ? 0 : Ln.motionSplit;   // [studio] after a jump the remembered frame is from somewhere else
    cu.uSplitSens.value = Ln.splitSensitivity; cu.tPrev.value = prevA.texture; cu.uSplitRadial.value = Ln.splitMode === 'radial' ? 1 : 0;
    cu.uSplitAll.value = Ln.splitTarget === 'all' ? 1 : 0; cu.uSplitGlitch.value = Ln.splitGlitch;
    cu.tScene.value = sceneTex; cu.tB1.value = bloomA1.texture; cu.tB2.value = bloomA2.texture;
    cu.uTime.value = I.grainMoves ? now / 1000 : 0;
    cu.uRes.value.set(W, H);
    if (rtOut.width !== W || rtOut.height !== H) rtOut.setSize(W, H);
    pass(compMat, rtOut);
    if (Ln.motionSplit > 0) {
      historyMat.uniforms.tCur.value = sceneTex; historyMat.uniforms.tOld.value = prevA.texture;
      historyMat.uniforms.uKeep.value = f.jumped ? 0 : Ln.splitLinger;
      pass(historyMat, prevB);
      const tmp = prevA; prevA = prevB; prevB = tmp;
    }
    renderer.setRenderTarget(null);
    const glTex = renderer.properties.get(rtOut.texture).__webglTexture;
    renderer.resetState();
    host.engine.blit(glTex, out);
  }

  const HEAVY = Object.keys(PATH).filter((k) => PATH[k][0] === 'shape' || ['surface.quality', 'image.scale', 'overlay.meshStep', 'camera.mode', 'camera.orbitDist', 'camera.bends', 'camera.reach'].some((p) => KEY[p] === k));
  /* [studio] things the Tracker can lock onto, as the gallery's page offers its own */
  const tkV = new THREE.Vector3(), tkC = new THREE.Vector3();
  // The baked ground under a spot (no fine relief), -1e9 outside the land that is held
  function landAt(x, z) {
    const u = Math.round((x - T.x0) / T.w * T.segX);
    let v = Math.round(((TRV.on ? z - TRV.dist : z) - T.z0) / T.d * T.segZ);
    if (u < 0 || u >= hw) return -1e9;
    if (TRV.on) { if (v < TRV.row || v >= TRV.row + hd) return -1e9; v = pmod(v, hd); } else if (v < 0 || v >= hd) return -1e9;
    return hData[v * hw + u];
  }
  // A spot of the scene as a place in the picture, or null when it is out of view (or, with `hid`, behind a ridge)
  function tkSpot(x, y, z, w, id, hid) {
    tkC.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    if (tkC.z > -2) return null;
    tkV.set(x, y, z).project(camera);
    if (Math.abs(tkV.x) > 1 || Math.abs(tkV.y) > 1) return null;
    if (hid) {
      const c = camera.position;
      for (let i = 1; i < 14; i++) { const k = i / 16; if (landAt(c.x + (x - c.x) * k, c.z + (z - c.z) * k) > c.y + (y - c.y) * k + 2.5) return null; }
    }
    return { x: tkV.x * 0.5 + 0.5, y: 0.5 - tkV.y * 0.5, w, id };
  }
  const tkKeep = list => list.filter(Boolean);
  function tkLights() {
    const CP = U.uCopies.value, n = Math.round(U.uCopyN.value), out = [];
    for (let i = 0; i < n; i++) if (CP[i].w > 0.02) out.push(tkSpot(CP[i].x, CP[i].y, CP[i].z, Math.min(1, 0.4 + 0.6 * CP[i].w), i));
    return tkKeep(out);
  }
  function tkLasers() {
    if (!P.laser.enabled) return [];
    const B = U.uBeams.value, n = Math.round(U.uBeamCount.value), out = [];
    for (let i = 0; i < n; i++) if (B[i].w > 0.03) out.push(tkSpot(B[i].x, Math.max(B[i].z, landAt(B[i].x, B[i].y)) + 5, B[i].y, Math.min(1, 0.35 + 0.65 * B[i].w), i));
    return tkKeep(out);
  }
  function tkScan() {
    if (!P.scan.enabled) return [];
    const Ls = U.uScanL.value, n = Math.round(U.uScanCount.value), ax = P.scan.axis, out = [], cx = camera.position.x;
    const O = U.uScanO.value, F = U.uGridF.value, cz = camera.position.z;
    for (let i = 0; i < n; i++) {
      const c = Ls[i].x, w = Ls[i].y; if (w < 0.03) continue;
      for (let j = 0; j < 10; j++) {
        let x, z;
        if (ax === 'x') { x = c; z = ORB.on ? ORB.cz + (j - 4.5) * ORB.R * 0.28 : cz - 40 - j * 42; }
        else if (ax === 'z') { x = ORB.on ? ORB.cx + (j - 4.5) * ORB.R * 0.28 : cx + (j - 4.5) * 34; z = c; }
        else if (ax === 'r') { const a = j / 10 * 2 * Math.PI + i; x = O.x + Math.cos(a) * c; z = O.y + Math.sin(a) * c; }
        else continue;
        const y = landAt(x, z); if (y < -1e8) continue;
        out.push(tkSpot(x, y + 1, z, Math.min(1, 0.35 + 0.65 * w), i * 10 + j, true));
      }
    }
    return tkKeep(out);
  }
  // Peaks: the highest point of each stretch of land that stands above its neighbours (found again when the land changes)
  let tkPk = [], tkPkVer = -1, tkPkAt = 0;
  function findPeaks() {
    const CELL = 34, nx = Math.ceil(T.w / CELL), nz = Math.ceil(T.d / CELL), top = new Float32Array(nx * nz).fill(-1e9), at = new Array(nx * nz);
    const dz = T.d / T.segZ;
    for (let v = 0; v < hd; v += 3) {
      const r = TRV.on ? TRV.row + v : v, row = (TRV.on ? pmod(r, hd) : v) * hw, zc = Math.min(nz - 1, Math.floor(v * dz / CELL));
      for (let u = 0; u < hw; u += 3) {
        const y = hData[row + u], c = zc * nx + Math.min(nx - 1, Math.floor(u / T.segX * T.w / CELL));
        if (y > top[c]) { top[c] = y; at[c] = [T.x0 + u / T.segX * T.w, y, T.z0 + r * dz]; }
      }
    }
    const lo = hRange.x, span = Math.max(hRange.y - hRange.x, 1), out = [];
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const c = j * nx + i, y = top[c]; if (!at[c]) continue;
      if (y >= top[c - 1] && y >= top[c + 1] && y >= top[c - nx] && y >= top[c + nx])
        out.push({ p: at[c], w: Math.min(1, Math.max(0, (y - lo) / span)), id: Math.round(at[c][0] * 7 + at[c][2] * 13) });
    }
    tkPk = out.sort((a, b) => b.w - a.w).slice(0, 160);
  }
  function tkPeaks() {
    const now = performance.now();
    if (tkPkVer !== terrainVer && (tkPkVer < 0 || now - tkPkAt > 400 || !TRV.on)) { findPeaks(); tkPkVer = terrainVer; tkPkAt = now; }
    const lift = 2 + 0.4 * P.surface.detail;
    return tkKeep(tkPk.map(q => tkSpot(q.p[0], q.p[1] + lift, q.p[2] + (TRV.on ? TRV.dist : 0), 0.3 + 0.7 * q.w, q.id, true)));
  }
  return {
    track: [
      { id: 'lights', name: 'Lights', tip: 'the light and every portal or copy of it.', points: tkLights },
      { id: 'lasers', name: 'Lasers', tip: 'each laser beam or flash, where it stands.', points: tkLasers },
      { id: 'scan', name: 'Scan', tip: 'spots along each scan line as it crosses the land.', points: tkScan },
      { id: 'peaks', name: 'Peaks', tip: 'the mountain tops in view.', points: tkPeaks },
    ],
    tabs: SPEC.tabs, presets: SPEC.presets, keep: SPEC.keep,
    actions: SPEC.reactions,
    render: frame,
    resize() { fitView(); },
    change(k, v) { SPEC.onChange(k, v); },
    /* for looks: what the terrain, the mesh or the pictures are built from switches instead of gliding, and is rebuilt at once */
    heavyKeys: HEAVY, heavy: (k) => HEAVY.includes(k),
    settle(keys) {
      syncFromPanel();
      const has = (...p) => p.some((x) => keys.includes(KEY[x]));
      atOnce = true; clearTimeout(rebuildTimer);
      try {
        if (has('image.scale')) applyScale();
        if (has('surface.quality')) rebuildMesh();
        if (keys.some((k) => PATH[k] && PATH[k][0] === 'shape') || has('camera.mode', 'camera.orbitDist', 'camera.bends', 'camera.reach')) regenTerrain();
        if (has('overlay.meshStep')) rebuildOverlay();
      } finally { atOnce = false; }
    },
    preset() { SPEC.onPreset(); },
    dispose() {
      [rtScene, rtDof, bloomA1, bloomB1, bloomA2, bloomB2, streakSrc, streakH, streakV, prevA, prevB, rtOut].forEach((t) => t && t.dispose && t.dispose());
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose && o.material.dispose(); });
      renderer.resetState();
    },
  };
  },
};
