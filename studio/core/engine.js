/* The compositor. Each frame: every layer draws into its own picture, runs through its effects, and is laid over the ones
   under it with its position, size, turn, opacity and blend; then the master effects; then the result goes on screen.

   A layer kind (studio/layers/*.js) is { kind, name, ownsTransform?, blend?, load?(), create(host) → instance }
     instance = { tabs: [kit tabs], presets?, render(target, f), change?(k, v), resize?(W, H), dispose?() }
     ownsTransform: the layer draws itself moved and turned (crisp type and shapes); otherwise its whole picture is moved here.
   An effect kind (studio/effects/*.js) is { kind, name, rows: [kit rows], create(host) → { render(src, dst, f, v), dispose?() } }
   f.jumped: the clock jumped this frame (a scrub, a loop, a render's first frame): a layer or effect that adds things up over
   time sets them to where f.t is, so the timeline and renders always show the same moment the same way.
   Values: a layer's own keys and _x _y _scale _rot _op _blend in layer.values; an effect's in fx.values. */

import { program, target, draw, bindTarget, hexRGB } from './gl.js';
import { TRANSFORM } from './comp.js';
import { LAYERS } from '../layers/index.js';
import { EFFECTS } from '../effects/index.js';

const BLEND_ID = { normal: 0, add: 1, screen: 2, multiply: 3, overlay: 4, difference: 5, lighten: 6, darken: 7 };

const FS_COMP = `#version 300 es
precision highp float;
uniform sampler2D uBase, uLayer;
uniform mat3 uInv;
uniform vec2 uRes;
uniform float uOp;
uniform int uMode;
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
void main() {
  vec4 B = texture(uBase, vUv);
  vec2 pix = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 sp = (uInv * vec3(pix, 1.0)).xy;
  vec2 uv = vec2(sp.x / uRes.x, 1.0 - sp.y / uRes.y);
  vec4 L = (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? vec4(0.0) : texture(uLayer, uv);
  L *= uOp;
  if (uMode == 0) { o = L + B * (1.0 - L.a); return; }
  vec3 cs = L.a > 1e-5 ? L.rgb / L.a : vec3(0.0), cb = B.a > 1e-5 ? B.rgb / B.a : vec3(0.0);
  o = vec4(L.rgb * (1.0 - B.a) + B.rgb * (1.0 - L.a) + L.a * B.a * bl(cb, cs), L.a + B.a * (1.0 - L.a));
}`;

const FS_COPY = `#version 300 es
precision highp float;
uniform sampler2D uTex;
in vec2 vUv;
out vec4 o;
void main() { o = texture(uTex, vUv); }`;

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
    if (r.type === 'color' && Array.isArray(r.colors)) r.colors.forEach((c) => { if (c.k) out[c.k] = c.value; });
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
  const P = { copy: program(gl, FS_COPY, 'copy'), comp: program(gl, FS_COMP, 'comp'), fill: program(gl, FS_FILL, 'fill'), show: program(gl, FS_SHOW, 'show') };
  const E = {
    gl, W: 0, H: 0, unit: 1,
    inst: new Map(),        // layer id → { kind, inst, rt, pending, error }
    fx: new Map(),          // fx id → { kind, inst }
    acc: [target(gl, 4, 4, { float: true }), target(gl, 4, 4, { float: true })],
    tmp: [target(gl, 4, 4, { float: true }), target(gl, 4, 4, { float: true })],
    result: null,
    ms: 0,
    live: new Map(),        // layer or fx id → its live values (saved values + reactions + modulation; core/mod.js fills them)
  };
  /* the object a layer or effect reads its values from: the same object for its whole life, refreshed each frame */
  E.liveOf = (o) => { let v = E.live.get(o.id); if (!v) { v = Object.assign({}, o.values); E.live.set(o.id, v); } return v; };
  E.poke = (id, k, val) => { const v = E.live.get(id); if (v) v[k] = val; };

  function hostFor(layer) {
    return {
      gl, engine: E, layer,
      get W() { return E.W; }, get H() { return E.H; }, get unit() { return E.unit; },
      values: E.liveOf(layer),
      saved: layer.values,
      set(k, v) { layer.values[k] = v; E.poke(layer.id, k, v); if (hooks.onSet) hooks.onSet(layer, k, v); },
      busy(label, fn) { if (hooks.busy) hooks.busy(label, fn); else fn(); },
      trigger(ev) { if (hooks.trigger) hooks.trigger(layer, ev); },
    };
  }

  function makeLayer(layer) {
    const kind = LAYERS[layer.kind];
    const rec = { kind, inst: null, rt: target(gl, E.W || 4, E.H || 4, { float: true }), pending: true, error: null };
    E.inst.set(layer.id, rec);
    if (!kind) { rec.error = 'Unknown layer kind ' + layer.kind; rec.pending = false; return rec; }
    const go = () => {
      if (E.inst.get(layer.id) !== rec) return;
      try {
        rec.inst = kind.create(hostFor(layer));
        const d = Object.assign({}, TRANSFORM, kind.blend ? { _blend: kind.blend } : {}, defaultsOf(rec.inst.tabs));
        for (const k in d) if (!(k in layer.values)) layer.values[k] = d[k];
        Object.assign(E.liveOf(layer), layer.values);
        if (rec.inst.resize && E.W) rec.inst.resize(E.W, E.H);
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
    const live = new Set();
    comp.layers.forEach((l) => { live.add(l.id); if (!E.inst.has(l.id)) makeLayer(l); });
    for (const [id, rec] of E.inst) if (!live.has(id)) { E.live.delete(id); try { rec.inst && rec.inst.dispose && rec.inst.dispose(); } catch (e) {} rec.rt.dispose(); E.inst.delete(id); }
    const liveFx = new Set();
    [comp.master].concat(comp.layers).forEach((o) => o.fx.forEach((f) => { liveFx.add(f.id); if (!E.fx.has(f.id)) makeFx(f); }));
    for (const [id, rec] of E.fx) if (!liveFx.has(id)) { E.live.delete(id); try { rec.inst && rec.inst.dispose && rec.inst.dispose(); } catch (e) {} E.fx.delete(id); }
  };
  /* copy a texture (or a target's) into a target */
  E.blit = (tex, to) => draw(gl, P.copy, to, { uTex: { tex: tex.tex || tex } });
  E.layerInst = (id) => { const r = E.inst.get(id); return r && r.inst; };
  E.layerState = (id) => E.inst.get(id) || null;
  E.fxInst = (id) => { const r = E.fx.get(id); return r && r.inst; };

  E.resize = (W, H) => {
    W = Math.max(2, Math.round(W)); H = Math.max(2, Math.round(H));
    if (W === E.W && H === E.H) return;
    E.W = W; E.H = H; E.unit = Math.min(W, H) / 1080;
    E.acc.concat(E.tmp).forEach((t) => t.resize(W, H));
    for (const rec of E.inst.values()) { rec.rt.resize(W, H); if (rec.inst && rec.inst.resize) rec.inst.resize(W, H); }
  };

  function runFx(list, src, f) {
    for (const fx of list) {
      if (!fx.on) continue;
      const rec = E.fx.get(fx.id); if (!rec || !rec.inst) continue;
      const dst = src === E.tmp[0] ? E.tmp[1] : E.tmp[0];
      rec.inst.render(src, dst, f, E.live.get(fx.id) || fx.values);
      src = dst;
    }
    return src;
  }

  /* draw the whole composition into E.result (W × H) */
  E.render = (comp, clock) => {
    const t0 = performance.now(), W = E.W, H = E.H;
    const base = { t: clock.t, dt: clock.dt, beats: clock.beats, tempo: clock.tempo, frame: clock.frame, playing: clock.playing, jumped: !!clock.jumped, W, H, unit: E.unit };
    let a = E.acc[0], b = E.acc[1];
    const bg = hexRGB(comp.bg);
    draw(gl, P.fill, a, { uC: [bg[0], bg[1], bg[2], 1] });
    for (const layer of comp.layers) {
      const rec = E.inst.get(layer.id);
      if (!layer.on || !rec || !rec.inst) continue;
      const v = E.live.get(layer.id) || layer.values;
      if (v.__hide) continue;
      const own = !!rec.kind.ownsTransform;
      const xf = { px: v._x / 100 * W, py: v._y / 100 * H, s: Math.max(1e-4, v._scale), r: v._rot, k: Math.max(1e-4, v._scale) * E.unit };
      const f = Object.assign({ xf, inv: inverse(xf, xf.k, 0, 0) }, base);
      rec.inv = f.inv;                                     // kept for E.pick
      bindTarget(gl, rec.rt, true);
      try { rec.inst.render(rec.rt, f); } catch (e) { console.error(e); rec.inst = null; rec.error = e.message; if (hooks.error) hooks.error(layer, rec.error); continue; }
      const src = runFx(layer.fx, rec.rt, f);
      draw(gl, P.comp, b, {
        uBase: { tex: a.tex }, uLayer: { tex: src.tex }, uRes: [W, H], uOp: Math.max(0, Math.min(1, v._op)), uMode: { i: BLEND_ID[v._blend] || 0 },
        uInv: own ? new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]) : inverse(xf, xf.s, W / 2, H / 2),
      });
      [a, b] = [b, a];
    }
    const out = runFx(comp.master.fx, a, base);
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
      if (!layer.on || !rec || !rec.inst) continue;
      const lv = E.live.get(layer.id) || layer.values;
      if (lv.__hide || !(lv._op > 0.02)) continue;
      let x = px, y = py;
      if (rec.inst.hit && rec.inv) {                       // the layer knows its own shape (type, shapes): ask it
        const m = rec.inv, lx = m[0] * px + m[3] * py + m[6], ly = m[1] * px + m[4] * py + m[7];
        if (rec.inst.hit(lx, ly)) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); return layer.id; }
        continue;
      }
      if (!rec.kind.ownsTransform) {
        const xf = { px: lv._x / 100 * W, py: lv._y / 100 * H, s: Math.max(1e-4, lv._scale), r: lv._rot };
        const m = inverse(xf, xf.s, W / 2, H / 2);
        x = m[0] * px + m[3] * py + m[6]; y = m[1] * px + m[4] * py + m[7];
      }
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const t = rec.rt;
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
      let a;
      if (t.float) { gl.readPixels(Math.floor(x), Math.floor(H - 1 - y), 1, 1, gl.RGBA, gl.FLOAT, f32); a = f32[3]; }
      else { gl.readPixels(Math.floor(x), Math.floor(H - 1 - y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, u8); a = u8[3] / 255; }
      if (a * Math.min(1, lv._op) >= minAlpha) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); return layer.id; }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return null;
  };

  /* put the result on screen, fitted into rect [x, y, w, h] (device pixels, top-left origin) */
  E.show = (rect, backdrop) => {
    const cw = gl.drawingBufferWidth, ch = gl.drawingBufferHeight;
    bindTarget(gl, null);
    gl.clearColor(backdrop[0], backdrop[1], backdrop[2], 1); gl.clear(gl.COLOR_BUFFER_BIT);
    if (!E.result) return;
    draw(gl, P.show, null, { uTex: { tex: E.result.tex } }, { viewport: [rect[0], ch - rect[1] - rect[3], rect[2], rect[3]] });
    void cw;
  };

  return E;
}
