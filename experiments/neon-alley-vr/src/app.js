/* Neon Alley for a headset: the controls, walking, and the way in and out. The same street is drawn on an ordinary screen (drag to look, hold to walk) and,
   once inside, for both eyes. Everything is in metres; `at` is where in the street you were put, your own steps come on top. */
'use strict';
const pct = v => Math.round(v * 100) + '%', off = f => v => v ? f(v) : 'off';
const TABS = [
  {id: 'alley', name: 'Alley', groups: [
    {name: 'Look', open: true, rows: [
      {k: 'look', label: 'Drawn as', options: [['walls', 'Walls'], ['points', 'Points']], value: 'walls', seg: true, tip: 'Walls: the street is closed and solid. Points: it hangs in the dark as loose points. In the headset, pinch with both hands to change.'},
      {k: 'dots', label: 'How many', min: .1, max: 1, step: .01, value: .7, format: pct, when: {look: 'points'}, tip: 'Fewer points are easier on the headset.'},
      {k: 'dot', label: 'Point size', min: 3, max: 30, step: .5, value: 16, format: v => v.toFixed(1) + ' mm', when: {look: 'points'}},
      {k: 'drift', label: 'They drift', min: 0, max: 5, step: .05, value: 1, format: off(v => v.toFixed(2) + '×'), when: {look: 'points'}},
      {k: 'bright', label: 'Brightness', min: .4, max: 2, step: .01, value: 1.12, neutral: false, format: pct},
      {k: 'contrast', label: 'Contrast', min: .7, max: 1.6, step: .01, value: 1.2, neutral: false, format: pct},
    ]},
    {name: 'Neon', rows: [
      {k: 'neon', label: 'Signs that flicker', min: 0, max: 1, step: .01, value: .35, format: off(pct)},
      {k: 'neonoften', label: 'How often', min: 0, max: 1, step: .01, value: .35, format: pct, when: {neon: '>0'}},
      {k: 'neondeep', label: 'How dark they go', min: 0, max: 1, step: .01, value: .85, format: pct, when: {neon: '>0'}, tip: 'Lower is calmer. Flicker is stronger in a headset than on a screen.'},
      {k: 'glow', label: 'Glow', min: 0, max: 2, step: .01, value: .7, format: off(pct)},
      {k: 'glowsize', label: 'Glow reaches', min: .4, max: 2.5, step: .01, value: 1, format: v => v.toFixed(2) + '×', when: {glow: '>0'}},
    ]},
    {name: 'Air', rows: [
      {k: 'haze', label: 'Haze', min: 0, max: 3, step: .01, value: .6, format: off(pct)},
      {k: 'patch', label: 'Patchy', min: 0, max: 1, step: .01, value: .6, format: off(pct), when: {haze: '>0'}},
      {k: 'pace', label: 'Air moves at', min: 0, max: 3, step: .01, value: 1, format: v => v ? v.toFixed(2) + '×' : 'still'},
    ]},
    {name: 'Wet ground', rows: [
      {k: 'wet', label: 'Wet', min: 0, max: 1, step: .01, value: 1, format: off(pct)},
      {k: 'puddles', label: 'Puddles', min: 0, max: 1, step: .01, value: .55, format: off(pct), when: {wet: '>0'}},
      {k: 'shine', label: 'Mirrors', min: 0, max: 1.5, step: .01, value: .8, format: pct, when: {wet: '>0'}},
    ]},
  ]},
  {id: 'headset', name: 'Headset', groups: [
    {name: 'Walking', open: true, rows: [
      {k: 'walk', label: 'Walking pace', min: .3, max: 2.5, step: .05, value: 1, format: v => v.toFixed(2) + ' m/s', tip: 'While you hold a pinch. Slower is easier on the stomach.'},
      {k: 'edge', label: 'Dark edge while moving', min: 0, max: 1, step: .01, value: .6, format: off(pct), tip: 'Narrows the view while you glide, which most people find more comfortable.'},
      {k: 'jumps', label: 'Short pinch jumps there', options: [['', 'Off'], ['on', 'On']], value: 'on', seg: true, tip: 'Look at a spot on the ground and pinch briefly to stand there.'},
    ]},
    {name: 'Picture', rows: [
      {k: 'sharp', label: 'Sharpness', min: .6, max: 1.6, step: .05, value: 1, neutral: false, format: pct, tip: 'Used the next time you enter. Above 100% is crisper and costs more.'},
      {k: 'quality', label: 'Detail', options: [['auto', 'Auto'], ['high', 'High'], ['low', 'Light']], value: 'auto', seg: true, tip: 'Auto lowers the haze and the mirrors a step when the headset falls behind, and in the end draws a smaller picture.'},
    ]},
  ]},
];
// the address with ?points opens in thin points, and keeps its own settings beside the plain one's
const THIN = {look: 'points', dot: 5, dots: 1, bright: 1.5, glow: .35, glowsize: .7}, POINTS = /[?&]points\b/.test(location.search), ROWS = TABS.flatMap(t => t.groups.flatMap(g => g.rows)), PLAIN = Object.fromEntries(ROWS.filter(r => r.k in THIN).map(r => [r.k, r.value]));
if (POINTS) for (const r of ROWS) if (r.k in THIN) r.value = THIN[r.k];
const PRESETS = [
  {name: 'Neon alley', values: {...PLAIN}},
  {name: 'Thin points', values: {...THIN}},
  {name: 'Thick mist', values: {haze: 2.2, patch: .9, glow: 1, glowsize: 1.5, contrast: 1.05}},
  {name: 'Bad wiring', values: {neon: .8, neonoften: .7, neondeep: 1, haze: 1.2}},
  {name: 'Clear and dry', values: {haze: .25, wet: .25, puddles: .1, glow: .4, neon: .15}},
  {name: 'Made of points', values: {look: 'points', dots: .85, dot: 14, drift: 1, haze: .8}},
  {name: 'Coming apart', values: {look: 'points', dots: .7, dot: 13, drift: 4, haze: .7, glow: .9}},
];

const canvas = document.getElementById('c'), card = document.getElementById('card'), note = document.getElementById('note'), enterBtn = document.getElementById('enter');
const gl = canvas.getContext('webgl2', {antialias: true, alpha: false, powerPreference: 'high-performance', xrCompatible: true});
let paused = false; const togglePause = () => { paused = !paused; panel.barLabel('pause', paused ? 'Play' : 'Pause'); }, change = () => drawAs(V.look === 'walls' ? 'points' : 'walls'), powerDip = () => { zaps.push({n: shots++, t: S.t}); };
const panel = Confluence.createPanel({
  title: 'Neon Alley VR', storageKey: POINTS ? 'neon-alley-vr-points-1' : 'neon-alley-vr-1', tabs: TABS, presets: PRESETS, lfoTab: 'alley', keep: ['sharp', 'quality', 'walk', 'edge', 'jumps'],
  shortcuts: {' ': {label: 'Pause', run: togglePause}, w: {label: 'Walls or points', run: change}, x: {label: 'Power dip', run: powerDip}},
  bar: [{id: 'pause', label: 'Pause', icon: 'pause', run: togglePause, key: 'Space'}, '|', {label: 'Walls / Points', run: change, key: 'W', group: 'Look'}, {label: 'Power dip', run: powerDip, key: 'X', group: 'Neon'}],
  reactions: [['look', 'Walls or points', change], ['dip', 'Power dip', powerDip]], isPaused: () => paused,
});
// walls need their own light back after thin points, which are drawn brighter and with less glow; what you set yourself stays
const swap = (from, to) => { for (const k in to) if (k !== 'look' && V[k] === from[k]) panel.set(k, to[k]); };
const drawAs = v => { if (v === 'walls') swap(THIN, PLAIN); else if (POINTS) swap(PLAIN, THIN); panel.set('look', v); };
const V = panel.values; if (POINTS && V.look !== 'points') panel.set('look', 'points');

// ---------- the signs (as in Splat Tide: worked out from each sign's number and the clock) ----------
const S = {t: 0, air: 0, solid: -2, gather: 1, edge: 0, black: 1}, zaps = []; let shots = 0;
const levels = new Uint8Array(256).fill(255), chance = (a, b, c = 0) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
function burns(i) {
  const t = S.t + 97 * chance(i, 5), kind = chance(i, 2); let l = 1;
  if (chance(i, 1) < V.neon) {
    const fast = Math.floor(t * 18), buzz = p => chance(i, fast, 3) < p ? 0 : 0.7 + 0.3 * chance(i, fast, 4), often = V.neonoften;
    if (kind < 0.55) { const w = 1.8 + 3.4 * chance(i, 6), n = Math.floor(t / w), len = 0.25 + 1.1 * chance(i, n, 7), u = t - n * w - chance(i, n, 8) * (w - len); if (chance(i, n, 9) < 0.15 + 0.85 * often && u > 0 && u < len) l = buzz(0.55); }
    else if (kind < 0.7) { const w = 2.2 + 3 * chance(i, 6), n = Math.floor(t / w), u = t - n * w, on = chance(i, n, 7) < 0.75 - 0.5 * often; l = on ? u < 0.5 ? buzz(0.6) : 1 : chance(i, Math.floor(t * 14), 3) < 0.05 + 0.1 * often ? 0.6 : 0.03; }
    else if (kind < 0.82) { const w = 1.1 + 1.2 * chance(i, 6), u = t / w - Math.floor(t / w); l = u < 0.62 ? u < 0.06 ? 0.5 : 1 : 0; }
    else l = (0.72 + 0.28 * Math.sin(t * (0.7 + chance(i, 6)))) * (1 - 0.3 * often * chance(i, fast, 3));
  }
  for (const z of zaps) { const u = S.t - z.t, len = 0.35 + 0.6 * chance(i, z.n, 11); if (u >= 0 && u < len && chance(i, z.n, 12) < 0.9) l *= u < 0.08 || chance(i, Math.floor(u * 12) + z.n * 50, 13) < 0.5 ? 0.02 : 0.8; }
  return 1 - V.neondeep * (1 - l);
}

// ---------- where you are ----------
const at = {x: 0, z: -1.2}, look = {yaw: 0, pitch: 0}, MARGIN = 0.5; let A = null, D = null, ST = null;
// may one stand there? the street is an S: north, right, north again, and there it begins anew
function free(x, z) { const n = Math.floor(z / -ST.LEN); x -= n * ST.JOG; z += n * ST.LEN; const w = ST.W - MARGIN, {JOG, LEN, TURN} = ST; if (z > TURN - w && Math.abs(x) < w) return true; if (z < TURN + w && Math.abs(x - JOG) < w) return true; return Math.abs(z - TURN) < w && x > -w && x < JOG + w; }
// one step of (dx, dz); at a wall you slide along it. head: where your head is beside `at`
function step(dx, dz, head) {
  const x = at.x + head[0], z = at.z + head[2]; if (!free(x, z)) { const m = middle(x, z), l = Math.hypot(m[0] - x, m[1] - z) || 1, s = Math.hypot(dx, dz); at.x += (m[0] - x) / l * s; at.z += (m[1] - z) / l * s; }      // (you walked into a wall on your own feet: out again)
  else if (free(x + dx, z + dz)) { at.x += dx; at.z += dz; } else if (free(x + dx, z)) at.x += dx; else if (free(x, z + dz)) at.z += dz;
  while (at.z + head[2] < -ST.LEN) { at.z += ST.LEN; at.x -= ST.JOG; } while (at.z + head[2] > 0) { at.z -= ST.LEN; at.x += ST.JOG; }
}
function middle(x, z) { const n = Math.floor(z / -ST.LEN), X = x - n * ST.JOG, Z = z + n * ST.LEN, {JOG, TURN} = ST; let best = [0, 0], d = 1e9; for (const [a, b] of [[0, Math.max(Z, TURN)], [Math.max(0, Math.min(JOG, X)), TURN], [JOG, Math.min(Z, TURN)]]) { const e = Math.hypot(a - X, b - Z); if (e < d) { d = e; best = [a + n * JOG, b - n * ST.LEN]; } } return best; }

// ---------- one moment on ----------
const DETAIL = [{mirror: .5, steps: 9}, {mirror: .4, steps: 7}, {mirror: .33, steps: 5}, {mirror: .25, steps: 3}, {mirror: .25, steps: 3, size: .82}, {mirror: .25, steps: 3, size: .66}], LEAST = DETAIL.length - 1;   // the last two also draw a smaller picture
const KEPT = 'neon-alley-vr-level', keptLevel = () => { try { return Math.min(LEAST, Math.max(1, (+localStorage.getItem(KEPT) || 0) - 1)); } catch (e) { return 1; } };
let level = 0, jump = null;
function advance(dt, moving) {
  if (!paused) { S.t += dt; S.air += dt * V.pace; } while (zaps.length && S.t - zaps[0].t > 1) zaps.shift(); for (let i = 1; i < 256; i++) levels[i] = Math.round(255 * burns(i));
  // the street draws itself together, first as points, then its walls close from where you stand outward
  S.gather = Math.max(0, S.gather - dt / 2.6); const solid = V.look === 'walls' && S.gather < .25; S.solid = solid ? Math.min(60, Math.max(-1.7, S.solid) + dt * (5 + Math.max(0, S.solid) * .9)) : Math.max(-2, Math.min(34, S.solid) - dt * (4 + Math.max(0, S.solid) * 1.1));
  S.edge += ((moving ? V.edge : 0) - S.edge) * Math.min(1, dt * 5);
  if (jump) { jump.t += dt; if (jump.t > .14 && jump.to) { step(0, 0, jump.head); at.x = jump.to[0] - jump.head[0]; at.z = jump.to[1] - jump.head[2]; step(0, 0, jump.head); jump.to = null; } S.black = jump.to ? jump.t / .14 : Math.max(0, 1 - (jump.t - .14) / .22); if (S.black <= 0) jump = null; } else S.black = Math.max(0, S.black - dt * .8);
}
const lookNow = d => ({time: S.air, levels, solid: S.solid, gather: S.gather, contrast: V.contrast, bright: V.bright, haze: V.haze, patch: V.patch, glow: V.glow, glowsize: V.glowsize, wet: V.wet, puddles: V.puddles, shine: V.shine, dots: V.dots * (1 - .2 * (inside && V.quality === 'auto' ? Math.min(3, level) : 0)), dot: V.dot, drift: V.drift, edge: S.edge * .92, black: S.black, ...d});

// ---------- on an ordinary screen ----------
let hold = null, last = 0, inside = null;
const shift = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
canvas.addEventListener('touchstart', e => e.preventDefault(), {passive: false});
canvas.addEventListener('pointerdown', e => { if (e.button || inside) return; hold = {id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), far: 0, walks: false}; try { canvas.setPointerCapture(e.pointerId); } catch (x) {} });
canvas.addEventListener('pointermove', e => { if (!hold || hold.id !== e.pointerId) return; const dx = e.clientX - hold.x, dy = e.clientY - hold.y; hold.x = e.clientX; hold.y = e.clientY; hold.far += Math.abs(dx) + Math.abs(dy); look.yaw += dx * .0032; look.pitch = Math.max(-1.2, Math.min(1.2, look.pitch + dy * .0032)); });
for (const k of ['pointerup', 'pointercancel']) canvas.addEventListener(k, () => { hold = null; });
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min((now - last) / 1000 || 0, .1); last = now; if (inside) return; panel.tick(dt); if (!A) return;
  if (hold && !hold.walks && now - hold.t > 260 && hold.far < 8) hold.walks = true; const go = !!hold && hold.walks;
  if (go) step(-Math.sin(look.yaw) * V.walk * dt * 1.5, -Math.cos(look.yaw) * V.walk * dt * 1.5, [0, 0, 0]); advance(dt, false);
  const pr = Math.min(devicePixelRatio || 1, 2), w = Math.max(2, Math.round(innerWidth * pr)), h = Math.max(2, Math.round(innerHeight * pr)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const f = 1 / Math.tan(.6), as = Math.max(w / h, .1), k = as < 1 ? f * .8 : f, proj = new Float32Array([k / as, 0, 0, 0, 0, k, 0, 0, 0, 0, -1.0001, -1, 0, 0, -.10001, 0]), cy = Math.cos(look.yaw), sy = Math.sin(look.yaw), cp = Math.cos(look.pitch), sp = Math.sin(look.pitch);
  const turn = [cy, sy * sp, sy * cp, 0, 0, cp, -sp, 0, -sy, cy * sp, cy * cp, 0, 0, 0, 0, 1], view = D.mul(turn, shift(-at.x, -1.62, -at.z)); D.draw(lookNow(DETAIL[V.quality === 'low' ? 2 : 0]), [{view, proj, port: [0, 0, w, h]}], null);
  panel.status(paused ? 'Paused' : Math.round(1 / Math.max(dt, 1e-3)) + ' fps');
}
requestAnimationFrame(frame);

// ---------- in the headset ----------
/* Pinches (Vision Pro: look and pinch; other headsets: the trigger). A pinch that is held walks where it points: at first where you looked, then your hand steers.
   A short one on the ground jumps there. Both hands at once: walls or points. */
async function enter() {
  if (inside || !A) return; let session; enterBtn.disabled = true;
  try { session = await navigator.xr.requestSession('immersive-vr', {optionalFeatures: ['local-floor']}); } catch (e) { enterBtn.disabled = false; say('The headset did not let the page in (' + (e.message || e.name) + '). Press Enter once more and allow it.'); return; }
  let space, up = 0; const first = V.quality === 'auto' ? keptLevel() : 0;
  const surface = size => { const l = new XRWebGLLayer(session, gl, {antialias: true, alpha: false, depth: true, framebufferScaleFactor: V.sharp * (size || 1)}); try { if (l.fixedFoveation != null) l.fixedFoveation = .5; } catch (e) {} return l; };   // (coarser toward the rim, where the headset can)
  try {
    if (gl.makeXRCompatible) await gl.makeXRCompatible();
    session.updateRenderState({baseLayer: surface(DETAIL[first].size), depthNear: .05, depthFar: 200});
    try { space = await session.requestReferenceSpace('local-floor'); } catch (e) { space = await session.requestReferenceSpace('local'); up = 1.6; }
  } catch (e) { session.end().catch(() => {}); enterBtn.disabled = false; say('The headset could not show the alley: ' + (e.message || e.name)); return; }
  inside = session; hold = null; card.hidden = true; S.solid = -2; S.gather = 1; S.black = 1; level = first;
  const hands = new Map(), stat = {n: 0, t: 0, slow: 0, low: 0, size: '', most: first}; let was = 0, swapped = false, best = 1 / 90, avg = 1 / 90, bad = 0;
  session.addEventListener('selectstart', e => { hands.set(e.inputSource, {t: performance.now(), from: null, dir: null}); if (hands.size > 1) { swapped = true; change(); } });
  session.addEventListener('selectend', e => { const h = hands.get(e.inputSource); hands.delete(e.inputSource); if (h && !swapped && V.jumps && !jump && performance.now() - h.t < 330 && h.from && h.dir[1] < -.12) { const s = h.from[1] / -h.dir[1]; let x = h.from[0] + h.dir[0] * s, z = h.from[2] + h.dir[2] * s; const l = Math.hypot(x - h.head[0] - at.x, z - h.head[2] - at.z), most = 9; if (l > most) { x = h.head[0] + at.x + (x - h.head[0] - at.x) * most / l; z = h.head[2] + at.z + (z - h.head[2] - at.z) * most / l; }
    for (let k = 1; k > .1; k -= .06) { const X = h.head[0] + at.x + (x - h.head[0] - at.x) * k, Z = h.head[2] + at.z + (z - h.head[2] - at.z) * k; if (free(X, Z)) { jump = {t: 0, to: [X, Z], head: h.head.slice()}; break; } } } if (!hands.size) swapped = false; });
  session.addEventListener('end', () => { inside = null; enterBtn.disabled = false; card.hidden = false; last = performance.now(); S.edge = 0; jump = null; S.black = 0;
    say(stat.n ? `Last visit: ${Math.round(stat.n / stat.t)} pictures a second on average, ${stat.size} for each eye${stat.most ? `, detail lowered ${stat.most} of ${LEAST} steps` : ', full detail'}.` : ''); });
  const tick = (now, f) => {
    session.requestAnimationFrame(tick); const real = was ? (now - was) / 1000 : 1 / 90, dt = Math.min(real, .05); was = now; const pose = f.getViewerPose(space); panel.tick(dt); if (!pose) return;
    // how well it keeps up: a step less haze and mirror, in the end a smaller picture, when too many pictures come late
    if (real < .5) { stat.n++; stat.t += real; avg += (real - avg) * .02; if (real > .004) best = Math.min(best, Math.max(real, 1 / 120)); bad = avg > 1 / 75 ? bad + real : Math.max(0, bad - real); if (V.quality === 'auto' && bad > 1.5 && level < LEAST && S.gather === 0) { level++; bad = -1; if (DETAIL[level].size) try { session.updateRenderState({baseLayer: surface(DETAIL[level].size)}); } catch (e) { console.warn(e); } try { localStorage.setItem(KEPT, level); } catch (e) {} avg = 1 / 90; stat.most = Math.max(stat.most, level); } }
    const p = pose.transform.position, head = [p.x, p.y, p.z]; let go = false;
    for (const [src, h] of hands) { const r = f.getPose(src.targetRaySpace, space); if (r) { const m = r.transform.matrix, o = r.transform.position; h.dir = [-m[8], -m[9], -m[10]]; h.from = [o.x + at.x, o.y + up, o.z + at.z]; h.head = head; } if (!h.dir || swapped || performance.now() - h.t < 330) continue; const l = Math.hypot(h.dir[0], h.dir[2]); if (l > .15) h.way = [h.dir[0] / l, h.dir[2] / l]; if (!h.way) continue; h.pace = Math.min(1, (h.pace || 0) + dt * 2.2); step(h.way[0] * V.walk * h.pace * dt, h.way[1] * V.walk * h.pace * dt, head); go = true; }
    if (!go) step(0, 0, head); advance(dt, go);
    const layer = session.renderState.baseLayer, eyes = pose.views.map(v => { const q = layer.getViewport(v); return {view: D.mul(v.transform.inverse.matrix, shift(-at.x, -up, -at.z)), proj: v.projectionMatrix, port: [q.x, q.y, q.width, q.height]}; }).filter(e => e.port[2] > 0); if (eyes[0]) stat.size = eyes[0].port[2] + ' × ' + eyes[0].port[3];
    D.draw(lookNow(DETAIL[V.quality === 'low' ? 2 : V.quality === 'high' ? 0 : level]), eyes, layer.framebuffer);
  };
  session.requestAnimationFrame(tick);
}
// the card stands in the middle of what the panel leaves free
const centre = () => { const w = innerWidth, all = document.documentElement.clientWidth, free = w < all ? w : all; card.style.left = free / 2 + 'px'; card.style.maxWidth = Math.max(260, free - 48) + 'px'; }; setInterval(() => { if (!card.hidden) centre(); }, 200); centre();
const CLEAN = /[?&]clean/.test(location.search); if (CLEAN) card.hidden = true;   // thumbnails and the gallery's hover pictures
const say = t => { note.textContent = t; note.hidden = !t; };
enterBtn.addEventListener('click', enter);
document.getElementById('hide').addEventListener('click', () => { card.hidden = true; });
// large choices on the card: what one picks most, big enough to look at and pinch (the panel's own rows are made for a mouse)
const back = document.getElementById('back'), picks = [...document.querySelectorAll('#card [data-set]')]; back.addEventListener('click', () => { card.hidden = false; });
for (const b of picks) b.addEventListener('click', () => { const k = b.dataset.set, v = b.dataset.to; if (k === 'look') drawAs(v); else { if (+v === THIN.dot) swap(PLAIN, THIN); else swap(THIN, PLAIN); panel.set(k, +v); } marks(); });
let wasLook = V.look;
const marks = () => { if (V.look !== wasLook) { wasLook = V.look; if (wasLook === 'walls') swap(THIN, PLAIN); } back.hidden = !card.hidden || !!inside || !document.body.classList.contains('headset'); document.getElementById('size').hidden = V.look !== 'points'; for (const k of ['look', 'dot']) { const all = picks.filter(b => b.dataset.set === k), near = k === 'look' ? all.find(b => b.dataset.to === V.look) : all.reduce((a, b) => Math.abs(b.dataset.to - V.dot) < Math.abs(a.dataset.to - V.dot) ? b : a); for (const b of all) b.setAttribute('aria-pressed', b === near); } }; setInterval(marks, 200); marks();

(async () => {
  if (!gl) { say('This page needs WebGL 2, which this browser does not offer.'); enterBtn.hidden = true; return; }
  const can = navigator.xr && navigator.xr.isSessionSupported ? await navigator.xr.isSessionSupported('immersive-vr').catch(() => false) : false;
  document.body.classList.add(can ? 'headset' : 'flat');
  try { A = await loadAlley(gl, (t, k) => { if (t) enterBtn.textContent = t + '… ' + Math.round(k * 100) + '%'; }); D = makeDrawer(gl, A); ST = A.street; } catch (e) { console.error(e); enterBtn.hidden = true; say(e.message); return; }
  S.black = 1; if (CLEAN) { S.gather = 0; S.solid = 60; S.black = 0; } enterBtn.disabled = false; enterBtn.textContent = can ? 'Enter the alley' : 'Look at it here'; if (!can) enterBtn.onclick = () => { card.hidden = true; }; window.__alley = {S, at, look, A, D, step, enter, free, get level() { return level; }};
})();
