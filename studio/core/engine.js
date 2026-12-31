/* The compositor. Each frame: every layer draws into its own picture, runs through its effects, and is laid over the ones
   under it with its position, size, turn, opacity and blend; then the master effects; then the result goes on screen.

   A layer kind (studio/layers/*.js) is { kind, name, ownsTransform?, blend?, load?(), create(host) → instance }
     instance = { tabs: [kit tabs], presets?, render(target, f), change?(k, v), resize?(W, H), dispose?() }
     f.ref (host.ref): the height a 16:9 picture as wide as this one would have (never more than H). An experiment sizes what it shows
       by it, not by H, so on a narrower canvas the whole view gets smaller instead of being cut off at the sides (util.js lens for cameras).
     ownsTransform: the layer draws itself moved and turned (crisp type and shapes); otherwise its whole picture is moved here.
   An effect kind (studio/effects/*.js) is { kind, name, rows: [kit rows], create(host) → { render(src, dst, f, v), dispose?() } }
   f.jumped: the clock jumped this frame (a scrub, a loop, a render's first frame): a layer or effect that adds things up over
   time sets them to where f.t is, so the timeline and renders always show the same moment the same way.
     Optional, for looks (core/looks.js): heavyKeys [keys the layer rebuilds for: they switch instead of gliding], heavy(k),
     settle(keys) (rebuild now for these changed keys, before the next frame; without it change() is called for each).
   Values: a layer's own keys and _x _y _scale _rot _op _blend in layer.values; an effect's in fx.values. */

import { program, target, draw, bindTarget, hexRGB } from './gl.js';
import { TRANSFORM } from './comp.js';
import { ghostId } from './looks.js';
import { LAYERS } from '../layers/index.js';
import { EFFECTS } from '../effects/index.js';

const BLEND_ID = { normal: 0, add: 1, screen: 2, multiply: 3, overlay: 4, difference: 5, lighten: 6, darken: 7 };

const FS_COMP = `#version 300 es
precision highp float;
uniform sampler2D uBase, uLayer, uPrev;
uniform vec4 uMix;       // two looks of one layer crossing over: kind (1 fade, 2 blocks, 3 wipe), amount, seed, way; uPrev has the old look
uniform mat3 uInv;
uniform vec2 uRes, uLs;     // the picture; the layer's own canvas (the same, unless it was cropped: canvas-size.js)
uniform float uOp, uFlash;
uniform int uMode;
uniform vec4 uTr;        // a transition on this layer (core/trans.js): kind (1 glitch, 2 blocks, 3 wipe), amount, step, way
in vec2 vUv;
out vec4 o;
float ov(float b, float s) { return b < 0.5 ? 2.0 * b * s : 1.0 - 2.0 * (1.0 - b) * (1.0 - s); }
vec3 bl(vec3 b, vec3 s) {
  if (uMode == 1) return b + s;
  if (uMode == 2) return b + s - b * s;
  if (uMode == 3) return b * s;
  if (uMode == 4) return vec3(ov(b.r, s.r), ov(b.g, s.g), ov(b.b, s.b));
  if (uMode == 5) return abs(b - s);
  if (uMode == 6) return max(b, s);
  if (uMode == 7) return min(b, s);
  return s;
}
float h2(float a, float b) { return fract(sin(a * 127.1 + b * 311.7) * 43758.5453); }
vec4 lay(vec2 pix) {
  vec2 sp = (uInv * vec3(pix, 1.0)).xy;
  vec2 uv = vec2(sp.x / uLs.x, 1.0 - sp.y / uLs.y);
  return (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? vec4(0.0) : texture(uLayer, uv);
}
void main() {
  vec4 B = texture(uBase, vUv);
  vec2 pix = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 su = pix / uRes;                                   // 0..1 from the top left of the picture
  int tk = int(uTr.x + 0.5);
  vec4 L;
  if (tk == 1) {
    // glitch: bands torn sideways, the colours split, a few blocks dropped
    float a = uTr.y, st = uTr.z, n = 5.0 + floor(h2(st, 3.0) * 22.0);
    float band = floor(su.y * n), r = h2(band, st);
    vec2 q = pix;
    if (r > 0.45) q.x += (h2(band + 7.0, st) - 0.5) * uRes.x * 0.35 * a;
    float cs = uRes.x * 0.012 * a * (0.5 + h2(band, st + 1.0));
    vec4 c = lay(q);
    L = vec4(lay(q + vec2(cs, 0.0)).r, c.g, lay(q - vec2(cs, 0.0)).b, c.a);
    vec2 cell = floor(su * vec2(12.0, 7.0));
    if (h2(cell.x + cell.y * 17.0, st + 5.0) < 0.12 * a) L = vec4(0.0);
  } else L = lay(pix);
  if (tk == 2) {
    vec2 cell = floor(su * vec2(16.0, 9.0));
    L *= step(h2(cell.x + cell.y * 31.0, 9.0 + mod(uTr.z, 97.0) * 0.0), uTr.y * 1.001);
  } else if (tk == 3) {
    int w = int(uTr.w + 0.5);
    float e = w == 1 ? 1.0 - su.x : w == 2 ? 1.0 - su.y : w == 3 ? su.y : su.x;
    L *= 1.0 - smoothstep(uTr.y * 1.12 - 0.12, uTr.y * 1.12, e);
  }
  L *= uOp;
  if (uMode == 0) o = L + B * (1.0 - L.a);
  else {
    vec3 cs = L.a > 1e-5 ? L.rgb / L.a : vec3(0.0), cb = B.a > 1e-5 ? B.rgb / B.a : vec3(0.0);
    o = vec4(L.rgb * (1.0 - B.a) + B.rgb * (1.0 - L.a) + L.a * B.a * bl(cb, cs), L.a + B.a * (1.0 - L.a));
  }
  int mk = int(uMix.x + 0.5);
  if (mk > 0) {
    float m = uMix.y;
    if (mk == 2) { vec2 cell = floor(su * vec2(16.0, 9.0)); m = step(h2(cell.x + cell.y * 31.0, 9.0 + mod(uMix.z, 97.0)), uMix.y * 1.001); }
    else if (mk == 3) {
      int w = int(uMix.w + 0.5);
      float e = w == 1 ? 1.0 - su.x : w == 2 ? 1.0 - su.y : w == 3 ? su.y : su.x;
      m = 1.0 - smoothstep(uMix.y * 1.12 - 0.12, uMix.y * 1.12, e);
    }
    o = mix(texture(uPrev, vUv), o, m);
  }
  if (uFlash > 0.0) o = vec4(o.rgb + vec3(uFlash), max(o.a, uFlash));
}`;

const FS_FADE = `#version 300 es
precision highp float; uniform sampler2D uA, uB; uniform float uK; out vec4 o;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy); o = mix(texelFetch(uA, p, 0), texelFetch(uB, p, 0), uK); }`;
const FS_OVER = `#version 300 es
precision highp float; uniform sampler2D uA, uB; out vec4 o;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(uA, p, 0), b = texelFetch(uB, p, 0); o = a * (1.0 - clamp(b.a, 0.0, 1.0)) + b; }`;
const FS_COPY = `#version 300 es
precision highp float;
uniform sampler2D uTex;
in vec2 vUv;
out vec4 o;
void main() { o = texture(uTex, vUv); }`;

/* the selected layer's outline: each texel of a small target holds the most alpha in its block of the layer's picture */
const FS_BOUNDS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform ivec2 uBlock, uSize;
out vec4 o;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy) * uBlock;
  float m = 0.0;
  for (int y = 0; y < 64; y++) { if (y >= uBlock.y) break;
    for (int x = 0; x < 64; x++) { if (x >= uBlock.x) break;
      ivec2 q = min(c + ivec2(x, y), uSize - 1); m = max(m, texelFetch(uTex, q, 0).a); } }
  o = vec4(m);
}`;

const FS_FILL = `#version 300 es
precision highp float;
uniform vec4 uC;
out vec4 o;
void main() { o = uC; }`;

/* the finished picture on screen: clamped, with a little dither so dark gradients don't band */
const FS_SHOW = `#version 300 es
precision highp float;
uniform sampler2D uTex;
in vec2 vUv;
out vec4 o;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() { vec3 c = texture(uTex, vUv).rgb; c += (h(gl_FragCoord.xy) - 0.5) / 255.0; o = vec4(clamp(c, 0.0, 1.0), 1.0); }`;

/* the rows a kind's tabs define, with their starting values */
export function defaultsOf(tabsOrRows) {
  const out = {};
  const row = (r) => {
    if (!r) return;
    if (Array.isArray(r.colors)) r.colors.forEach((c) => { if (c.k) out[c.k] = c.value; });
    else if (r.k && r.value !== undefined) out[r.k] = r.value;
  };
  (tabsOrRows || []).forEach((t) => {
    if (t.groups) t.groups.forEach((g) => (g.rows || []).forEach(row));
    else if (t.rows) t.rows.forEach(row);
    else row(t);
  });
  return out;
}

/* mat3 (column-major) taking a target pixel (top-left origin) to the layer's own space */
function inverse(xf, k, cx, cy) {
  const r = xf.r * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), px = xf.px, py = xf.py;
  return new Float32Array([c / k, -s / k, 0, s / k, c / k, 0, -(c * px + s * py) / k + cx, (s * px - c * py) / k + cy, 1]);
}

export function createEngine(gl, hooks = {}) {
  const P = { copy: program(gl, FS_COPY, 'copy'), comp: program(gl, FS_COMP, 'comp'), fill: program(gl, FS_FILL, 'fill'), show: program(gl, FS_SHOW, 'show'), bounds: program(gl, FS_BOUNDS, 'bounds') };
  P.fade = program(gl, FS_FADE, 'fade'); P.over = program(gl, FS_OVER, 'over');
  const dropTmp = (rec) => { if (!rec.tmp) return; rec.tmp.concat(rec.tmp.baseT || [], rec.tmp.inkT || []).forEach((t) => t.dispose()); rec.tmp = null; };
  const BT = target(gl, 64, 36, {});            // the outline's small alpha picture (8-bit)
  const IDN = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const E = {
    gl, W: 0, H: 0, unit: 1,
    inst: new Map(),        // layer id → { kind, inst, rt, pending, error }
    fx: new Map(),          // fx id → { kind, inst }
    acc: [target(gl, 4, 4, { float: true }), target(gl, 4, 4, { float: true })],
    acc3: null,             // a third one, made when two looks cross over
    ghosts: new Map(),      // layer id → its second instance's layer (core/looks.js)
    tmp: [target(gl, 4, 4, { float: true }), target(gl, 4, 4, { float: true })],
    allOn: false,           // Live: whether a layer shows is up to the scene, not to its eye
    result: null,
    n: 0,                   // frames drawn
    ms: 0,
    live: new Map(),        // layer or fx id → its live values (saved values + reactions + modulation; core/mod.js fills them)
  };
  /* the object a layer or effect reads its values from: the same object for its whole life, refreshed each frame */
  E.liveOf = (o) => { let v = E.live.get(o.id); if (!v) { v = Object.assign({}, o.values); E.live.set(o.id, v); } return v; };
  E.poke = (id, k, val) => { const v = E.live.get(id); if (v) v[k] = val; };

  function hostFor(layer, rec) {
    const vals = E.liveOf(layer);
    return {
      gl, engine: E, layer,
      get W() { return (rec.sz || E).W; }, get H() { return (rec.sz || E).H; }, get unit() { return (rec.sz || E).unit; }, get ref() { return (rec.sz || E).ref; },
      values: vals,
      saved: layer.values,
      // the layer changes a value itself. On a layer with looks that holds until the look changes (it is not saved), unless a
      // person asked for it (a button in the inspector: E.byHand)
      set(k, v) {
        if (rec.over) { vals[k] = v; if (E.byHand && hooks.onSet) hooks.onSet(layer, k, v); else rec.over[k] = v; return; }
        // (after a swap this instance may stand for the layer whose ghost it was made as)
        const id = layer.id.replace('~', ''), own = (E.comp && E.comp.layers.find((l) => l.id === id)) || layer;
        own.values[k] = v; vals[k] = v; if (rec.seen) rec.seen[k] = v; if (hooks.onSet) hooks.onSet(layer, k, v);
      },
      preset(name) { if (hooks.preset) hooks.preset(layer, name); },   // lays one of its presets on, as a click in the inspector's list
      busy(label, fn) { if (hooks.busy) hooks.busy(label, fn); else fn(); },
      refresh() { if (hooks.refresh) hooks.refresh(layer); },      // which of its controls do anything has changed
      useSound(file) { if (hooks.useSound) hooks.useSound(file); },
      trigger(ev) { if (hooks.trigger) hooks.trigger(layer, ev); },
    };
  }

  function makeLayer(layer) {
    const kind = LAYERS[layer.kind];
    const rec = { kind, inst: null, rt: target(gl, E.W || 4, E.H || 4, { float: true }), pending: true, error: null, seen: null, look: null, over: null, lag: 0 };
    E.inst.set(layer.id, rec);
    if (!kind) { rec.error = 'Unknown layer kind ' + layer.kind; rec.pending = false; return rec; }
    const go = () => {
      if (E.inst.get(layer.id) !== rec) return;
      try {
        rec.inst = kind.create(hostFor(layer, rec));
        const d = Object.assign({}, TRANSFORM, kind.blend ? { _blend: kind.blend } : {}, defaultsOf(rec.inst.tabs));
        for (const k in d) if (!(k in layer.values)) layer.values[k] = d[k];
        Object.assign(E.liveOf(layer), layer.values);
        rec.seen = Object.assign({}, layer.values);          // what it was built with (core/looks.js settle)
        rec.told = null;                                     // (told its size before it first draws: sizeOf)
      } catch (e) { rec.error = e.message || String(e); console.error(e); if (hooks.error) hooks.error(layer, rec.error); }
      rec.pending = false;
      if (hooks.ready) hooks.ready(layer);
    };
    if (kind.load) kind.load().then(go, (e) => { rec.error = e.message || String(e); rec.pending = false; if (hooks.error) hooks.error(layer, rec.error); });
    else go();
    return rec;
  }

  function makeFx(fx) {
    const kind = EFFECTS[fx.kind];
    const rec = { kind, inst: null };
    E.fx.set(fx.id, rec);
    if (!kind) return rec;
    const d = defaultsOf(kind.rows);
    for (const k in d) if (!(k in fx.values)) fx.values[k] = d[k];
    Object.assign(E.liveOf(fx), fx.values);
    try { rec.inst = kind.create({ gl, engine: E }); } catch (e) { console.error(e); if (hooks.error) hooks.error(fx, e.message); }
    return rec;
  }

  /* make what the composition has and drop what it no longer has */
  E.sync = (comp) => {
    E.comp = comp;
    const live = new Set();
    comp.layers.forEach((l) => { live.add(l.id); if (!E.inst.has(l.id)) makeLayer(l); });
    for (const [id, g] of E.ghosts) { const l = comp.layers.find((x) => x.id === id); if (!l) { E.ghosts.delete(id); continue; } live.add(g.id); g.fx = ghostFx(l); }
    for (const [id, rec] of E.inst) if (!live.has(id)) { E.live.delete(id); try { rec.inst && rec.inst.dispose && rec.inst.dispose(); } catch (e) {} rec.rt.dispose(); dropTmp(rec); E.inst.delete(id); }
    const liveFx = new Set();
    [comp.master].concat(comp.layers).forEach((o) => o.fx.forEach((f) => { liveFx.add(f.id); if (!E.fx.has(f.id)) makeFx(f); }));
    for (const g of E.ghosts.values()) g.fx.forEach((f) => { liveFx.add(f.id); if (!E.fx.has(f.id)) makeFx(f); });
    for (const [id, rec] of E.fx) if (!liveFx.has(id)) { E.live.delete(id); try { rec.inst && rec.inst.dispose && rec.inst.dispose(); } catch (e) {} E.fx.delete(id); }
  };
  /* a layer's second instance (core/looks.js): made or let go, and swapped with the first */
  const ghostFx = (l) => l.fx.map((f) => ({ id: ghostId(f.id), kind: f.kind, on: f.on, values: f.values }));
  const drop = (map, id) => { const rec = map.get(id); if (!rec) return; E.live.delete(id); map.delete(id); try { rec.inst && rec.inst.dispose && rec.inst.dispose(); } catch (e) {} if (rec.rt) rec.rt.dispose(); dropTmp(rec); };
  E.ghost = (l, want) => {
    let g = E.ghosts.get(l.id);
    if (!want) { if (g) { E.ghosts.delete(l.id); drop(E.inst, g.id); g.fx.forEach((f) => drop(E.fx, f.id)); } return null; }
    if (!g) {
      g = { id: ghostId(l.id), kind: l.kind, name: l.name, on: true, values: Object.assign({}, l.values), fx: ghostFx(l) };
      E.ghosts.set(l.id, g); makeLayer(g);
    }
    if (g.fx.length !== l.fx.length || g.fx.some((f, i) => f.id !== ghostId(l.fx[i].id))) { const old = g.fx; g.fx = ghostFx(l); old.forEach((f) => { if (!g.fx.some((x) => x.id === f.id)) drop(E.fx, f.id); }); }
    g.fx.forEach((f) => { if (!E.fx.has(f.id)) makeFx(f); });
    return E.inst.get(g.id);
  };
  E.swap = (l) => {
    const sw = (map, a) => { const b = ghostId(a), x = map.get(a), y = map.get(b); if (x && y) { map.set(a, y); map.set(b, x); } };
    sw(E.inst, l.id); sw(E.live, l.id);
    l.fx.forEach((f) => { sw(E.fx, f.id); sw(E.live, f.id); });
  };
  E.kindOf = (l) => LAYERS[l.kind];
  /* a value was changed by hand: tell the instance (what it is told is kept, so looks know what it was built with) */
  E.changed = (id, k, v) => { const rec = E.inst.get(id); if (!rec || !rec.inst || k[0] === '_') return; if (rec.seen) rec.seen[k] = v; if (rec.inst.change) rec.inst.change(k, v); };
  /* copy a texture (or a target's) into a target */
  E.blit = (tex, to) => draw(gl, P.copy, to, { uTex: { tex: tex.tex || tex } });
  E.layerInst = (id) => { const r = E.inst.get(id); return r && r.inst; };
  E.layerState = (id) => E.inst.get(id) || null;
  E.fxInst = (id) => { const r = E.fx.get(id); return r && r.inst; };

  E.resize = (W, H) => {
    W = Math.max(2, Math.round(W)); H = Math.max(2, Math.round(H));
    if (W === E.W && H === E.H) return;
    E.W = W; E.H = H; E.unit = Math.min(W, H) / 1080; E.ref = Math.min(H, W * 9 / 16);
    E.acc.concat(E.tmp, E.acc3 || []).forEach((t) => t.resize(W, H));
  };

  /* The canvas a layer draws on. As a rule the picture's own. A layer that was cropped (canvas-size.js) keeps the canvas it had, larger than the picture:
     layer.cv = [w, h] in the picture's short sides, its middle at _x _y, so what is inside the frame stays exactly as it was. Drawn at most MOST pixels large. */
  const MOST = 12e6, SIDE = 8192;
  const sizes = (W, H) => ({ W, H, unit: Math.min(W, H) / 1080, ref: Math.min(H, W * 9 / 16) });
  function sizeOf(layer, rec) {
    const cv = !rec.kind.ownsTransform && !(E.refit && E.refit.has(layer.id)) && layer.cv;
    let q = 1, w = E.W, h = E.H;
    if (cv) { const s = Math.min(E.W, E.H); w = cv[0] * s; h = cv[1] * s; q = Math.min(1, Math.sqrt(MOST / (w * h)), SIDE / Math.max(w, h)); }
    const W = Math.max(2, Math.round(w * q)), H = Math.max(2, Math.round(h * q)), z = rec.sz;
    if (!z || z.W !== W || z.H !== H || rec.rt.w !== W || rec.rt.h !== H || rec.told !== rec.inst) {
      rec.sz = sizes(W, H); rec.told = rec.inst; rec.rt.resize(W, H); if (rec.inst && rec.inst.resize) rec.inst.resize(W, H);
      if (cv) { rec.tmp = rec.tmp || [target(gl, 4, 4, { float: true }), target(gl, 4, 4, { float: true })]; rec.tmp.forEach((t) => t.resize(W, H)); }
      else dropTmp(rec);
    }
    rec.lw = w; rec.lh = h;                                // how large it is on the picture
    return rec.sz;
  }
  /* its place on the picture; E.refit: ids that fill the picture whatever they hold (a new shape being tried in the canvas tool) */
  const placeOf = (id, v) => (E.refit && E.refit.has(id) ? { px: E.W / 2, py: E.H / 2, s: 1, r: 0 } : { px: v._x / 100 * E.W, py: v._y / 100 * E.H, s: Math.max(1e-4, v._scale), r: v._rot });
  /* the unit a layer's effects count in: after a crop they keep the size they had */
  const fxUnit = (o, f) => (o.fxk && o.fxk !== 1 ? Object.assign({}, f, { unit: f.unit * o.fxk }) : f);

  /* what a layer says can be followed in its picture (inst.track: [{ id, name, tip, points() }], points in shares of its picture), for the Tracker:
     f.things(id) = [{ x, y (px of the picture the effect works on), w, id }], or null when no layer there has it */
  function thingsOf(rec, id, W, H, xf) {
    const t = rec && rec.inst && rec.inst.track && rec.inst.track.find((x) => x.id === id); if (!t) return null;
    let c = 1, s = 0, k = 1; if (xf) { const r = xf.r * Math.PI / 180; c = Math.cos(r); s = Math.sin(r); k = xf.s; }
    return t.points().map((q) => { const x = q.x * W, y = q.y * H, a = (x - W / 2) * k, b = (y - H / 2) * k; return { x: xf ? xf.px + c * a - s * b : x, y: xf ? xf.py + s * a + c * b : y, w: q.w, id: q.id }; });
  }
  const fxOn = (fx) => { const lv = E.live.get(fx.id), rec = E.fx.get(fx.id); return !!(rec && rec.inst && (lv && lv.__on != null ? lv.__on : fx.on)); };
  /* An effect that draws something of its own (kind.apart: Captions) can hand it over apart from the picture (inst.split). Effects of the
     same list set to work on that alone (_only 'ink') then run on it, whatever their place in the list, before it is laid on the picture:
     what is under it stays as it is. f.ink tells them so. While nothing is drawn (split says false), the ones that add marks of their own
     (kind.marks) rest; the others go on, so a trail can run out. */
  const apart = (fx) => { const r = E.fx.get(fx.id); return !!(r && r.kind.apart); };
  function leadOf(list, i) {
    const fx = list[i], v = E.live.get(fx.id) || fx.values; if (v._only !== 'ink' || apart(fx)) return null;
    for (let j = i - 1; j >= 0; j--) if (apart(list[j])) return list[j];
    return list.slice(i + 1).find(apart) || null;
  }
  const own = (at, k, src) => { const t = at[k] || (at[k] = target(gl, src.w, src.h, { float: true })); t.resize(src.w, src.h); return t; };
  function runFx(list, src, f, tmp = E.tmp) {
    const lead = list.map((fx, i) => leadOf(list, i));
    list.forEach((fx, i) => {
      if (lead[i] || !fxOn(fx)) return;
      const mine = list.filter((x, j) => lead[j] === fx && fxOn(x)); if (!mine.length) { src = runOne([fx], src, f, tmp); return; }
      const lv = E.live.get(fx.id), base = own(tmp, 'baseT', src);
      let ink = own(tmp, 'inkT', src);
      const some = E.fx.get(fx.id).inst.split(src, base, ink, Object.assign({}, f, { play: (lv && lv.__play) || null }), lv || fx.values);
      ink = runOne(some ? mine : mine.filter((x) => !E.fx.get(x.id).kind.marks), ink, Object.assign({}, f, { ink: true }), tmp);
      const dst = ink === tmp[0] ? tmp[1] : tmp[0];
      draw(gl, P.over, dst, { uA: { tex: base.tex }, uB: { tex: ink.tex } }); src = dst;
    });
    return src;
  }
  function runOne(list, src, f, tmp) {
    for (const fx of list) {
      if (!fxOn(fx)) continue;
      const lv = E.live.get(fx.id), rec = E.fx.get(fx.id), dst = src === tmp[0] ? tmp[1] : tmp[0], p = lv && lv.__play;
      let v = lv || fx.values, g = f;
      // when it plays (core/play.js): an effect that times itself is told; any other is left out, or drawn as strong as it is
      if (rec.kind.timed) g = Object.assign({}, f, { play: p || null });
      else if (p) {
        const m = E.fadeT || (E.fadeT = target(gl, src.w, src.h, { float: true })); m.resize(src.w, src.h);
        // one that builds up over time (trails, locked-on boxes) goes on unseen, so it is there when its step comes
        if (!(p.e > 0)) { rec.drew = -1; if (rec.kind.feeds) rec.inst.render(src, m, f, v); continue; }
        if (!rec.kind.feeds && rec.drew !== E.n - 1 && rec.drew !== E.n) g = Object.assign({}, f, { jumped: true });     // back after a gap: it starts afresh
        rec.drew = E.n;
        if (p.e < 1 && rec.kind.level) v = Object.assign({}, v, rec.kind.level(v, p.e));
        else if (p.e < 1) {
          rec.inst.render(src, m, g, v); draw(gl, P.fade, dst, { uA: { tex: src.tex }, uB: { tex: m.tex }, uK: p.e }); src = dst; continue;
        }
      }
      rec.inst.render(src, dst, g, v);
      src = dst;
    }
    return src;
  }

  /* draw the whole composition into E.result (W × H) */
  /* before a rendered frame: layers that need a moment to get to it (a video) are waited for */
  E.prepare = async (comp, clock) => {
    const f = { t: clock.t, beats: clock.beats, tempo: clock.tempo, rendering: true, jumped: !!clock.jumped, W: E.W, H: E.H, unit: E.unit }, all = [];
    const pad = Math.max(0, ...(comp.trans || []).map((x) => x.len / 2));
    for (const layer of comp.layers) for (const id of [layer.id, ghostId(layer.id)]) { const r = E.inst.get(id); if (layer.on && r && r.inst && r.inst.prepare) all.push(r.inst.prepare(Object.assign({ showing: clock.beats >= (layer.in || 0) - pad && (layer.out == null || clock.beats < layer.out + pad) }, f, sizeOf(layer, r)))); }
    for (const o of [...comp.layers, comp.master]) for (const x of o.fx || []) { const r = E.fx.get(x.id); if (x.on && r && r.inst && r.inst.prepare) all.push(r.inst.prepare(f, x.values)); }     // an effect too (Captions: its typeface)
    if (all.length) await Promise.all(all);
  };
  E.render = (comp, clock) => {
    const t0 = performance.now(), W = E.W, H = E.H; E.n++;
    const base = { t: clock.t, dt: clock.dt, beats: clock.beats, tempo: clock.tempo, frame: clock.frame, playing: clock.playing, rendering: !!clock.rendering, jumped: !!clock.jumped, W, H, unit: E.unit, ref: E.ref };
    let a = E.acc[0], b = E.acc[1], spare = E.acc3;
    base.things = (id) => {                                 // for the whole picture and effects layers: every layer drawn so far
      let all = null;
      for (const layer of comp.layers) { const r = E.inst.get(layer.id); if (!r || r.drawn !== E.n || r.kind.ownsTransform) continue; const v = E.live.get(layer.id) || layer.values, q = thingsOf(r, id, r.lw || W, r.lh || H, placeOf(layer.id, v)); if (q) all = (all || []).concat(q.map((p) => Object.assign(p, { id: layer.id + p.id }))); }
      return all;
    };
    const bg = hexRGB(comp.bg);
    draw(gl, P.fill, a, { uC: [bg[0], bg[1], bg[2], 1] });
    for (const layer of comp.layers) {
      const rec = E.inst.get(layer.id);
      if (!(layer.on || E.allOn) || !rec || !rec.inst) continue;
      const v = E.live.get(layer.id) || layer.values;
      // the look going out, under the one coming in (core/looks.js)
      const gh = E.ghosts.get(layer.id), gr = gh && E.inst.get(gh.id), gv = gh && E.live.get(gh.id);
      const base0 = a; let crossed = false; if (gh) gh.cv = layer.cv;
      if (gr && gr.inst && gv && !gv.__hide) { if (one(gh, gr, gv, a, b)) { [a, b] = [b, a]; crossed = true; } }
      else if (gr && gr.inst) {
        gr.lag = base.jumped ? 0 : gr.lag + base.dt;
        // drawn once, unseen, as soon as it has its look: shaders and pictures are ready before the change, not at it
        if (gr.look && gr.warm !== gr.look && gv) { gr.warm = gr.look; gr.jump = true; one(gh, gr, gv, a, b); gr.jump = true; }
      }
      if (v.__hide) { if (!base.jumped) rec.lag += base.dt; else rec.lag = 0; continue; }
      const tr = v.__tr || [0, 0, 0, 0], flash = v.__flash || 0;
      if (rec.kind.adjust) {
        // an effects layer: its effects work on everything under it, laid back over with its opacity and blend
        const f = Object.assign({ xf: null, inv: null }, base);
        if (rec.jump) { f.jumped = true; rec.jump = false; }
        const src = runFx(layer.fx, a, fxUnit(layer, f));
        if (src === a) continue;
        draw(gl, P.comp, b, { uBase: { tex: a.tex }, uLayer: { tex: src.tex }, uPrev: { tex: a.tex }, uMix: [0, 0, 0, 0], uRes: [W, H], uLs: [W, H], uOp: Math.max(0, Math.min(1, v._op)),
          uMode: { i: BLEND_ID[v._blend] || 0 }, uInv: IDN, uTr: tr, uFlash: flash });
        [a, b] = [b, a];
        continue;
      }
      if (crossed && v.__mix) {
        // the new look over what was there before either, mixed with the old one's picture
        const c = spare || (E.acc3 = target(gl, W, H, { float: true })); if (c.w !== W || c.h !== H) c.resize(W, H);
        if (one(layer, rec, v, base0, c, a)) { spare = base0; [a, b] = [c, a]; } else spare = c;
        continue;
      }
      if (one(layer, rec, v, a, b)) [a, b] = [b, a];
    }
    /* draw one layer over `from` into `to`; prev: the old look's picture, to cross over from */
    function one(layer, rec, v, from, to, prev) {
      const tr = v.__tr || [0, 0, 0, 0], flash = v.__flash || 0;
      const own = !!rec.kind.ownsTransform;
      const xf = placeOf(layer.id.replace('~', ''), v); xf.k = xf.s * E.unit;
      const f = Object.assign({ xf, inv: inverse(xf, xf.k, 0, 0) }, base, sizeOf(layer, rec));
      // time it was not drawn: caught up when short, else it starts from where the clock is, as after a jump
      if (rec.jump || rec.lag > 1) f.jumped = true; else if (!f.jumped) f.dt += rec.lag;
      rec.jump = false; rec.lag = 0;
      rec.inv = f.inv;                                     // kept for E.pick
      rec.cinv = own ? null : inverse(xf, xf.s, rec.lw / 2, rec.lh / 2);   // and for the outline
      bindTarget(gl, rec.rt, true);
      try { rec.inst.render(rec.rt, f); } catch (e) { console.error(e); rec.inst = null; rec.error = e.message; if (hooks.error) hooks.error(layer, rec.error); return false; }
      rec.drawn = E.n; f.things = (id) => thingsOf(rec, id, rec.rt.w, rec.rt.h);
      const src = runFx(layer.fx, rec.rt, fxUnit(layer, f), rec.tmp || E.tmp);
      if (E.wantBounds === layer.id) { E.wantBounds = null; rec.bnd = measure(rec, src); }
      draw(gl, P.comp, to, {
        uBase: { tex: from.tex }, uLayer: { tex: src.tex }, uPrev: { tex: (prev || from).tex }, uMix: prev ? v.__mix : [0, 0, 0, 0], uRes: [W, H], uLs: own ? [W, H] : [rec.lw, rec.lh], uOp: Math.max(0, Math.min(1, v._op)), uMode: { i: BLEND_ID[v._blend] || 0 },
        uInv: own ? IDN : rec.cinv, uTr: tr, uFlash: flash,
      });
      return true;
    }
    const out = runFx(comp.master.fx, a, fxUnit(comp.master, base));
    E.result = out;
    E.ms = performance.now() - t0;
    return out;
  };

  /* which layer is under a point of the picture (u, v: 0..1 from the top left)? The topmost one that is visible there,
     read from what each layer drew last frame. Returns its id, or null. */
  E.pick = (comp, u, v, minAlpha = 0.12) => {
    const W = E.W, H = E.H; if (!W) return null;
    const px = u * W, py = v * H, f32 = new Float32Array(4), u8 = new Uint8Array(4);
    for (let i = comp.layers.length - 1; i >= 0; i--) {
      const layer = comp.layers[i], rec = E.inst.get(layer.id);
      if (!(layer.on || E.allOn) || !rec || !rec.inst || rec.kind.adjust) continue;
      const lv = E.live.get(layer.id) || layer.values;
      if (lv.__hide || !(lv._op > 0.02)) continue;
      let x = px, y = py;
      if (rec.inst.hit && rec.inv) {                       // the layer knows its own shape (type, shapes): ask it
        const m = rec.inv, lx = m[0] * px + m[3] * py + m[6], ly = m[1] * px + m[4] * py + m[7];
        if (rec.inst.hit(lx, ly)) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); return layer.id; }
        continue;
      }
      if (!rec.kind.ownsTransform) {
        const lw = rec.lw || W, lh = rec.lh || H, xf = placeOf(layer.id, lv), m = inverse(xf, xf.s, lw / 2, lh / 2), t = rec.rt;
        x = (m[0] * px + m[3] * py + m[6]) * t.w / lw; y = (m[1] * px + m[4] * py + m[7]) * t.h / lh;
      }
      const t = rec.rt;
      if (x < 0 || y < 0 || x >= t.w || y >= t.h) continue;
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
      let a;
      if (t.float) { gl.readPixels(Math.floor(x), Math.floor(t.h - 1 - y), 1, 1, gl.RGBA, gl.FLOAT, f32); a = f32[3]; }
      else { gl.readPixels(Math.floor(x), Math.floor(t.h - 1 - y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, u8); a = u8[3] / 255; }
      if (a * Math.min(1, lv._op) >= minAlpha) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); return layer.id; }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return null;
  };

  /* a point of the picture (0..1) on a layer's own canvas (0..1): the same, unless the layer was moved or cropped */
  E.local = (id, u, v) => {
    const rec = E.inst.get(id), m = rec && rec.cinv; if (!m) return [u, v];
    const x = u * E.W, y = v * E.H; return [(m[0] * x + m[3] * y + m[6]) / rec.lw, (m[1] * x + m[4] * y + m[7]) / rec.lh];
  };

  /* where the selected layer is on the picture: its four corners (0..1 of the picture, from the top left) round what it drew
     last frame (its own picture after its effects, before its place), or null when it drew nothing. An effects layer covers
     the whole picture. */
  E.wantBounds = null;         // a layer id: measure it in the next frame, right after its effects (their targets are shared)
  E.bounds = (layer, measureNext = true) => {
    const rec = E.inst.get(layer.id);
    if (!rec || !rec.inst) return null;
    if (rec.kind.adjust) return [[0, 0], [1, 0], [1, 1], [0, 1]];
    if (measureNext || !rec.bnd) E.wantBounds = layer.id;
    return rec.bnd || null;
  };
  function measure(rec, src) {
    const W = src.w, H = src.h, bx = Math.ceil(W / 64), by = Math.ceil(H / 36);
    draw(gl, P.bounds, BT, { uTex: { tex: src.tex }, uBlock: { iv: [bx, by] }, uSize: { iv: [W, H] } });
    const px = new Uint8Array(64 * 36 * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, BT.fb); gl.readPixels(0, 0, 64, 36, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let j = 0; j < 36; j++) for (let i = 0; i < 64; i++) if (px[(j * 64 + i) * 4 + 3] > 6) {
      if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j;
    }
    if (x1 < 0) return null;
    // block edges in target pixels (texture rows count from the bottom), then (a layer moved here) through its place on the picture
    const L0 = x0 * bx, R0 = Math.min(W, (x1 + 1) * bx), T0 = Math.max(0, H - (y1 + 1) * by), B0 = Math.max(0, H - y0 * by);
    const c = [[L0, T0], [R0, T0], [R0, B0], [L0, B0]];
    const m = rec.cinv;
    let fw = null;
    if (m) {   // forward of the 2x3 affine m (layer px = m · picture px)
      const a = m[0], b2 = m[1], cc = m[3], d = m[4], e = m[6], f2 = m[7], det = a * d - cc * b2;
      if (Math.abs(det) < 1e-12) return null;
      fw = (x, y) => { const X = x - e, Y = y - f2; return [(d * X - cc * Y) / det, (-b2 * X + a * Y) / det]; };
    }
    return c.map(([x, y]) => { const q = fw ? fw(x * rec.lw / W, y * rec.lh / H) : [x, y]; return [q[0] / E.W, q[1] / E.H]; });
  };

  /* put the result on screen, fitted into rect [x, y, w, h] (device pixels, top-left origin) */
  E.show = (rect, backdrop) => {
    const cw = gl.drawingBufferWidth, ch = gl.drawingBufferHeight;
    bindTarget(gl, null);
    if (backdrop) { gl.clearColor(backdrop[0], backdrop[1], backdrop[2], 1); gl.clear(gl.COLOR_BUFFER_BIT); }
    if (!E.result) return;
    draw(gl, P.show, null, { uTex: { tex: E.result.tex } }, { viewport: [rect[0], ch - rect[1] - rect[3], rect[2], rect[3]] });
    void cw;
  };

  return E;
}
