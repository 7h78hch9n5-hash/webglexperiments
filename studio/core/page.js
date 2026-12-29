/* A gallery page inside the studio. The gallery's newest experiments are drawn with WebGPU, and the studio is one WebGL2 picture;
   so a page like that is run here as it is, unseen, on a canvas of its own, and what it draws is copied into the studio's layer
   (on the graphics card, in the same frame, about 1 ms at full HD). Its code is read from the gallery (experiments/<slug>), so there
   is one copy of it: a change to the gallery page is a change to the layer.

   What the page is given instead of the real window: its own document, a clock that is the studio's (performance.now, frames, timers),
   its own seeded chance (Math.random), a screen of the layer's size, storage that forgets, and a stand-in for the control panel
   (createPanel) that only holds the values; the studio builds the real panel from the same definition.
   Starting a page again has to be quick (every jump of the clock does), so shaders and pipelines are kept and shared (gpu()).

   A page drawn with WebGL 2 (Black Cube, Neon Field, Cloud Flight) runs the same way, but its shaders belong to its own canvas, so it is started
   once and kept: a jump sets its clocks instead (webLayer, below). */

import { lens } from '../layers/util.js';
import { program, draw, bindTarget } from './gl.js';

/* ------------------------------------------------------------------ one graphics device for all pages ------------------- */
let gpuP = null;
export function gpu() {
  if (!gpuP) gpuP = (async () => {
    if (!navigator.gpu) throw new Error('This layer needs WebGPU: use a current Chrome, Edge or Safari');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('WebGPU found no graphics card here');
    const want = {}, L = adapter.limits;
    for (const k of ['maxStorageBufferBindingSize', 'maxBufferSize', 'maxStorageBuffersPerShaderStage', 'maxStorageTexturesPerShaderStage', 'maxSampledTexturesPerShaderStage', 'maxTextureDimension2D',
      'maxComputeWorkgroupStorageSize', 'maxComputeInvocationsPerWorkgroup', 'maxComputeWorkgroupSizeX', 'maxComputeWorkgroupSizeY', 'maxUniformBufferBindingSize', 'maxBindGroups', 'maxColorAttachmentBytesPerSample']) if (L[k] !== undefined) want[k] = L[k];
    const device = await adapter.requestDevice({ requiredLimits: want, requiredFeatures: ['float32-filterable'].filter((f) => adapter.features.has(f)) });
    const G = { adapter, device, lost: false, format: navigator.gpu.getPreferredCanvasFormat() };
    device.lost.then((i) => { G.lost = true; gpuP = null; console.error('WebGPU: the device was lost: ' + i.message); });
    device.addEventListener('uncapturederror', (e) => console.error('WebGPU: ' + e.error.message));
    return G;
  })().catch((e) => { gpuP = null; throw e; });
  return gpuP;
}

/* what a page makes once and could make again: found by what it was made from */
const kept = new WeakMap();        // device → Map
const ids = new WeakMap(); let idN = 0;
const idOf = (o) => { if (!ids.has(o)) ids.set(o, ++idN); return ids.get(o); };
const keyOf = (d) => JSON.stringify(d, (k, v) => {
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) !== Object.prototype && !Array.isArray(v)) return '#' + idOf(v);
  return k === 'label' ? undefined : v;
});
const KEPT = ['createRenderPipeline', 'createComputePipeline', 'createBindGroupLayout', 'createPipelineLayout', 'createSampler'];

function deviceFor(G, own) {
  const real = G.device;
  let map = kept.get(real); if (!map) kept.set(real, map = new Map());
  const over = {
    destroy() {},
    createBuffer(d) { const b = real.createBuffer(d); own.res.add(b); return b; },
    createTexture(d) { const t = real.createTexture(d); own.res.add(t); return t; },
    createQuerySet(d) { const t = real.createQuerySet(d); own.res.add(t); return t; },
  };
  KEPT.forEach((m) => { over[m] = (d) => { const k = m + keyOf(d || {}); let o = map.get(k); if (!o || o.then) map.set(k, o = real[m](d || {})); return o; }; });
  // (Chrome never answers when a shader is asked about itself twice at once: it is asked once)
  over.createShaderModule = (d) => {
    const k = 'module' + d.code; let o = map.get(k);
    if (!o) { map.set(k, o = real.createShaderModule(d)); const ask = o.getCompilationInfo.bind(o); let p = null; o.getCompilationInfo = () => p || (p = ask()); }
    return o;
  };
  ['createRenderPipeline', 'createComputePipeline'].forEach((m) => {
    over[m + 'Async'] = (d) => {
      const k = m + keyOf(d), o = map.get(k); if (o) return Promise.resolve(o);      // (a promise while it is being made)
      const p = real[m + 'Async'](d).then((x) => { map.set(k, x); return x; }, (e) => { map.delete(k); throw e; });
      map.set(k, p); return p;
    };
  });
  return new Proxy(real, { get(t, k) { if (k in over) return over[k]; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; }, set(t, k, v) { t[k] = v; return true; } });
}

/* ------------------------------------------------------------------ the page's code --------------------------------------- */
const pages = new Map();
export function loadPage(slug) {
  if (!pages.has(slug)) pages.set(slug, (async () => {
    const base = new URL('../../experiments/' + slug + '/', import.meta.url), get = async (u) => { const r = await fetch(new URL(u, base)); if (!r.ok) throw new Error('The gallery page ' + slug + ' could not be read'); return r.text(); };
    const doc = new DOMParser().parseFromString(await get('index.html'), 'text/html');
    const parts = [];
    for (const s of doc.querySelectorAll('script')) {
      const src = s.getAttribute('src');
      if (src && /kit\/|^https?:/.test(src)) continue;
      parts.push(src ? get(src) : s.textContent);
      s.remove();
    }
    return { code: (await Promise.all(parts)).join('\n;\n'), body: doc.body.innerHTML, base: base.href };
  })().catch((e) => { pages.delete(slug); throw e; }));
  return pages.get(slug);
}

/* the page's code with a few words swapped: patch [[find, replace], ...]; a find that is not there is an error, so a changed page is noticed */
const made = new Map();
function compiled(slug, page, patch, tail) {
  if (made.has(slug)) return made.get(slug);
  let c = page.code + (tail ? '\n;\n' + tail : '');
  for (const [a, b] of patch || []) { if (!(a instanceof RegExp ? a.test(c) : c.includes(a))) throw new Error(slug + ': the gallery page changed, "' + String(a).slice(0, 60) + '" is not in it any more'); c = typeof a === 'string' ? c.split(a).join(b) : c.replace(a, b); }
  // the size of the screen can change while it runs, so it is always asked for
  c = c.replace(/(^|[^.\w$])(innerWidth|innerHeight|devicePixelRatio)(?![\w$:])/g, '$1window.$2');
  const names = ['window', 'self', 'globalThis', 'document', 'navigator', 'location', 'localStorage', 'performance', 'Date', 'Math', 'requestAnimationFrame', 'cancelAnimationFrame',
    'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'ResizeObserver', 'matchMedia', 'addEventListener', 'removeEventListener', 'createPanel', 'Confluence', '__page'];
  const f = { names, fn: new Function(...names, c + '\n//# sourceURL=studio-page-' + slug + '.js') };
  made.set(slug, f); return f;
}

const listeners = () => {
  const L = {};
  return { add: (t, f) => { (L[t] = L[t] || []).push(f); }, del: (t, f) => { L[t] = (L[t] || []).filter((x) => x !== f); }, has: (t) => !!(L[t] || []).length,
    fire: (t, ...a) => { for (const f of (L[t] || []).slice()) try { (f.handleEvent || f).apply(f.handleEvent ? f : null, a); } catch (e) { console.error(e); } } };
};

/* Start a page. o: { slug, page (from loadPage), gpu, patch, values (what it starts with), seed, now (its clock, ms), beats, width, height (its screen, in its
   own px), ratio (picture px per screen px), onSet(k, v) (the page moved one of its own settings); tail (code run after the page's own, in its midst), sound (instead of the
   studio's), blind (it gets no WebGL: only its controls are wanted) }.
   Gives { ready (the panel is there), panel (what it handed to createPanel), started, busy, step(ms, beats, timerMs), sync(values), screen(w, h, ratio), canvas,
   pointer(e), x (what the patch put on __page), dispose } */
export function startPage(o) {
  const own = { res: new Set() }, dead = { v: false };
  let now = o.now || 1000, tnow = now, beats = o.beats || 0, w = o.width, h = o.height, ratio = o.ratio;
  /* chance: the same numbers for the same seed */
  let s32 = (Math.imul((o.seed | 0) + 1, 0x9E3779B1) ^ 0x5bd1e995) >>> 0;
  const random = () => { s32 = (s32 + 0x6D2B79F5) >>> 0; let t = s32; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const M = Object.create(Math, { random: { value: random } });
  Object.getOwnPropertyNames(Math).forEach((k) => { if (k !== 'random') Object.defineProperty(M, k, { value: Math[k] }); });
  /* its clock, frames and timers */
  let rafs = [], timers = [], n = 0, any = false;
  const raf = (f) => { rafs.push([++n, f]); any = true; return n; }, caf = (i) => { rafs = rafs.filter((x) => x[0] !== i); };
  const timer = (every) => (f, ms, ...a) => { timers.push({ id: ++n, at: tnow + Math.max(0, +ms || 0), every: every ? Math.max(4, +ms || 0) : 0, f: () => f(...a) }); return n; };
  const untimer = (i) => { timers = timers.filter((x) => x.id !== i); };
  const D = function (...a) { return a.length ? new Date(...a) : new Date(1.7e12 + now); }; D.now = () => 1.7e12 + now; D.parse = Date.parse; D.UTC = Date.UTC;
  const perf = { now: () => now, mark() {}, measure() {}, timeOrigin: 0 };
  /* its window and document */
  const W = listeners(), body = document.createElement('div'), docEl = document.createElement('div'); body.innerHTML = o.page.body; docEl.appendChild(body);
  const cvL = new Map(), ros = [];
  const rect = (el) => ({ left: 0, top: 0, x: 0, y: 0, right: w, bottom: h, width: w, height: h });
  let main = null, device = null, told; const ready = new Promise((r) => { told = r; });
  body.querySelectorAll('canvas').forEach((c, i) => {
    if (!i) main = c;
    const L = listeners(); cvL.set(c, L);
    c.addEventListener = (t, f) => L.add(t, f); c.removeEventListener = (t, f) => L.del(t, f);
    c.getBoundingClientRect = rect; c.setPointerCapture = c.releasePointerCapture = () => {};
    Object.defineProperty(c, 'clientWidth', { get: () => w }); Object.defineProperty(c, 'clientHeight', { get: () => h });
    const get = c.getContext.bind(c);
    c.getContext = (kind, opt) => {
      if (o.blind) return null;
      const x = get(kind, opt); if (kind !== 'webgpu' || !x) return x;
      return { canvas: c, configure: (d) => x.configure(Object.assign({}, d, { device: o.gpu.device })), unconfigure: () => x.unconfigure(), getCurrentTexture: () => x.getCurrentTexture() };
    };
  });
  const adapter = { features: o.gpu.device.features, limits: o.gpu.device.limits, info: o.gpu.adapter.info, isFallbackAdapter: false, requestDevice: () => Promise.resolve(device || (device = deviceFor(o.gpu, own))) };
  const nav = new Proxy(navigator, { get(t, k) {
    if (k === 'gpu') return { requestAdapter: () => Promise.resolve(adapter), getPreferredCanvasFormat: () => o.gpu.format, wgslLanguageFeatures: navigator.gpu.wgslLanguageFeatures };
    const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; } });
  const doc = new Proxy(document, { get(t, k) {
    if (k === 'body') return body; if (k === 'documentElement') return docEl; if (k === 'hidden') return false; if (k === 'visibilityState') return 'visible'; if (k === 'activeElement') return body;
    if (k === 'getElementById') return (i) => body.querySelector('#' + CSS.escape(i));
    if (k === 'querySelector' || k === 'querySelectorAll') return (q) => docEl[k](q);
    if (k === 'addEventListener') return W.add; if (k === 'removeEventListener') return W.del;
    const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; }, set() { return true; } });
  const store = { getItem: () => null, setItem() {}, removeItem() {}, clear() {}, key: () => null, length: 0 };
  const RO = function (f) { this.observe = () => { ros.push(f); f([]); }; this.unobserve = () => {}; this.disconnect = () => { const i = ros.indexOf(f); if (i >= 0) ros.splice(i, 1); }; };
  const mm = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  const loc = { search: '', hash: '', href: location.href, pathname: location.pathname, origin: location.origin, protocol: location.protocol, host: location.host, reload() {} };
  /* the control panel's stand-in */
  const ctl = { record: null }, values = {}, rows = new Map(), P = listeners(); let opt = null;
  const el = document.createElement('div'); el.getBoundingClientRect = () => (w >= 820 ? { left: w, top: 0, right: w, bottom: h, width: 0, height: h, x: w, y: 0 } : { left: 0, top: h, right: w, bottom: h, width: w, height: 0, x: 0, y: h });
  const row = (r) => { if (!r) return; if (Array.isArray(r.colors)) r.colors.forEach((c) => { if (c.k) { rows.set(c.k, r); values[c.k] = c.value; } }); else if (r.k && r.value !== undefined) { rows.set(r.k, r); values[r.k] = r.value; } };
  const changed = (k, v) => { const r = rows.get(k); try { if (r && r.onChange) r.onChange(v, k); if (opt.onChange) opt.onChange(k, v, panel); } catch (e) { console.error(e); } P.fire('change', k, v); };
  const quiet = (v) => typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean';
  const seen = {};                    // the studio's values as last handed over: only what changed there is handed over again (a page may move its own)
  const panel = new Proxy({
    values, element: el, opt: null,
    get: (k) => values[k],
    set(k, v, silent) { if (values[k] === v) return panel; values[k] = v; if (ctl.record) ctl.record[k] = v; if (!silent) { changed(k, v); if (any && o.onSet) o.onSet(k, v); } return panel; },
    snapshot: () => Object.assign({}, values), spec: (k) => rows.get(k) || null, lfos: () => ({}), beats: () => beats, isOpen: () => false, refresh() { if (o.onRefresh) o.onRefresh(); return panel; },
    on(t, f) { P.add(t, f); return () => P.del(t, f); }, exportJson: () => ({}), inset: () => ({ left: 0, right: 0, top: 0, bottom: 0 }),
  }, { get(t, k) { return k in t ? t[k] : typeof k === 'string' ? () => undefined : undefined; }, set(t, k, v) { t[k] = v; return true; } });
  const createPanel = (d) => {
    opt = d; (d.tabs || []).forEach((t) => (t.groups || []).forEach((g) => (g.rows || []).forEach(row)));
    const V = o.values || {}; for (const k in values) if (quiet(V[k])) values[k] = seen[k] = V[k];
    told();
    return panel;
  };
  const C = { createPanel, render: {}, glsl: (window.Confluence && window.Confluence.glsl) || {}, sound: o.sound || (window.Confluence && window.Confluence.sound) || { on: false, level: () => 0, hits: () => ({ kick: 0, snare: 0, hat: 0, loud: 0 }) } };
  const bag = {}, tools = {};
  const win = new Proxy(bag, {
    get(t, k) {
      if (k in t) return t[k];
      switch (k) { case 'innerWidth': return w; case 'innerHeight': return h; case 'devicePixelRatio': return ratio; case 'top': case 'parent': case 'self': case 'window': case 'globalThis': return win; }
      if (k in tools) return tools[k];
      const v = window[k]; return typeof v === 'function' && /^[a-z]/.test(String(k)) ? v.bind(window) : /^(__|CFX|claude)/.test(String(k)) ? undefined : v;
    }, has: (t, k) => k in t || k in window });
  const all = [win, win, win, doc, nav, loc, store, perf, D, M, raf, caf, timer(false), untimer, timer(true), untimer, RO, mm, W.add, W.del, createPanel, C, bag.__page = { lens, base: o.page.base }];
  const f = compiled(o.slug, o.page, o.patch, o.tail);
  f.names.forEach((k, i) => { if (k !== 'window') tools[k] = all[i]; });
  f.fn(...all);

  return {
    set record(r) { ctl.record = r; }, get record() { return ctl.record; },
    get panel() { return opt; }, ready, values, x: bag.__page, canvas: main, over: body.querySelectorAll('canvas')[1] || null, C,
    get now() { return now; },
    get started() { return any; },
    get error() { const e = body.querySelector('#err, #error, .err, .error'); return e ? e.textContent.trim() : ''; },
    get busy() { return !any || !!(C.render.busy && C.render.busy()); },
    /* one frame, ms later */
    step(ms, b, timerMs) {
      now += ms; tnow += Math.max(ms, timerMs || 0); if (b != null) beats = b;
      for (let k = 0; k < 50; k++) { const i = timers.findIndex((x) => x.at <= tnow); if (i < 0) break; const x = timers[i]; if (x.every) x.at = tnow + x.every; else timers.splice(i, 1); try { x.f(); } catch (e) { console.error(e); } }
      const l = rafs; rafs = []; for (const x of l) x[1](now);
    },
    /* the studio's values for the page's settings */
    sync(V) { let n = 0; for (const k in values) { const v = V[k]; if (quiet(v) && v !== seen[k]) { seen[k] = v; if (v !== values[k]) { values[k] = v; changed(k, v); n++; } } } return n; },
    preset(name) { P.fire('preset', name); if (opt.onPreset) try { opt.onPreset(name, panel); } catch (e) { console.error(e); } },
    screen(W2, H2, R2) { if (W2 === w && H2 === h && R2 === ratio) return; w = W2; h = H2; ratio = R2; W.fire('resize', {}); ros.forEach((f) => f([])); },
    pointer(e) {
      const E = { clientX: e.x * w, clientY: e.y * h, offsetX: e.x * w, offsetY: e.y * h, x: e.x * w, y: e.y * h, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: e.buttons || 0, shiftKey: !!e.shift, target: main, currentTarget: main, preventDefault() {}, stopPropagation() {} };
      const t = 'pointer' + { down: 'down', move: 'move', up: 'up', leave: 'leave' }[e.type]; cvL.get(main).fire(t, E); W.fire(t, E);
    },
    dispose() { dead.v = true; rafs = []; timers = []; for (const r of own.res) try { r.destroy(); } catch (e) {} own.res.clear(); if (main) { if (o.gpu.web) { const x = main.getContext('webgl2'), l = x && x.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); } main.width = main.height = 1; } },
  };
}

/* ------------------------------------------------------------------ a layer made of a page ------------------------------ */
/* cfg: { slug, kind, name, patch, pin {key: value the page keeps}, drop [keys the studio has no use for], dropTabs, dropGroups (names or RegExp), hide(run, k) (a row that does
   nothing now), names {tab id: name}, over(values) (its second canvas, labels over the picture, is in use), actions (else the page's own reactions or bar), warm (s played before a moment that is jumped to), rate (steps a second then) }

   A jump: the page starts again with its seed and plays up to the moment, unseen, in steps of 1 / rate. Moments are counted from marks SPAN seconds apart, so
   scrubbing within a stretch shows one and the same run; from a mark (and warm seconds before it) to the moment is all that has to be played. */
const FS_GUEST = `#version 300 es
precision highp float;
uniform sampler2D uTex, uOver; uniform float uClear, uHas; in vec2 vUv; out vec4 o;
void main() {
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec3 c = texture(uTex, uv).rgb;
  o = vec4(c, mix(1.0, clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0), uClear));
  if (uHas > 0.5) { vec4 h = texture(uOver, uv); o = o * (1.0 - h.a) + h; }       // what the page writes over its picture (labels)
}`;
const SPAN = 4, NO_GPU = { web: true, device: { features: new Set(), limits: {} }, adapter: { info: {} }, format: 'rgba8unorm' };
/* (a timer in a tab that is not showing sleeps for a second: a render goes on there, so short waits go by messages) */
const chan = new MessageChannel(), due = [];
chan.port1.onmessage = () => { const t = performance.now(); for (let i = due.length; i--;) if (due[i][0] <= t) due.splice(i, 1)[0][1](); if (due.length) chan.port2.postMessage(0); };
const wait = (ms) => new Promise((r) => { if (!document.hidden) { setTimeout(r, ms); return; } due.push([performance.now() + ms, r]); if (due.length === 1) chan.port2.postMessage(0); });

export function pageLayer(cfg) {
  const rate = cfg.rate || 30, warm = cfg.warm == null ? 2 : cfg.warm;
  let page = null, G = null, def = null, presets = [];
  const has = (l, x) => (l || []).some((q) => (q instanceof RegExp ? q.test(x) : q === x));
  const open = (o) => startPage(Object.assign({ slug: cfg.slug, page, gpu: G, patch: cfg.patch, tail: cfg.tail }, o));
  const pinned = (V) => (cfg.pin ? Object.assign({}, V, cfg.pin) : V);
  const readyOr = async (run) => { for (let i = 0; !run.panel; i++) { await Promise.race([run.ready, wait(50)]); if (run.error || i > 2400) throw new Error(run.error || cfg.name + ' did not start'); } };

  async function load() {
    const [g, p] = await Promise.all([cfg.web ? NO_GPU : gpu(), loadPage(cfg.slug)]); G = g; page = p; if (def) return;
    // the page is started once, tiny, to learn its controls and presets
    const run = open({ values: cfg.pin || {}, seed: 1, width: 1920, height: 1080, ratio: 0.05, blind: cfg.web });
    try {
      await readyOr(run); def = run.panel; await wait(0);
      const base = Object.assign({}, run.values);
      presets = (def.presets || []).filter((p) => !(cfg.dropPreset && cfg.dropPreset(p))).map((p) => {
        const extra = {};
        if (def.onPreset || cfg.web) { run.record = extra; run.preset(p.name); run.record = null; }
        return { name: p.name, desc: p.desc, values: Object.fromEntries(Object.entries(Object.assign({}, p.values, extra)).filter(([k]) => k in base)) };
      });
    } finally { run.dispose(); }
  }

  function tabsFor(L, host) {
    // a row, group or button of the page that is running now (the panel outlives a run)
    const at = (path) => { let x = (L.run && L.run.panel) || def; x = x.tabs[path[0]]; if (path.length > 1) x = x && x.groups[path[1]]; if (path.length > 2) x = x && x.rows[path[2]]; return x; };
    const when = (path, k) => () => { const r = at(path); L.sync(); if (r && r.when) try { if (!r.when(L.run ? L.run.values : host.values)) return false; } catch (e) {} return !(cfg.hide && k && L.run && cfg.hide(L.run, k)); };
    const mkRow = (r, path) => {
      if (!r || (r.k && (has(cfg.drop, r.k) || (cfg.pin && r.k in cfg.pin)))) return null;
      const o = Object.assign({}, r); delete o.onChange;
      if (r.type === 'custom') return null;
      if (r.type === 'buttons') {
        o.buttons = r.buttons.map((b, i) => (has(cfg.dropButtons, b.label) ? null : { label: b.label, title: b.title, onClick: () => L.act((run) => { const q = at(path); q.buttons[i].onClick(run.values); }) })).filter(Boolean);
        if (!o.buttons.length) return null;
      } else if (Array.isArray(r.colors)) { o.type = 'color'; o.colors = r.colors.filter((c) => !has(cfg.drop, c.k)); if (!o.colors.length) return null; }
      else if (r.options && !r.type) o.type = 'chips';
      if (r.when || cfg.hide) o.when = when(path, r.k);
      return o;
    };
    return def.tabs.map((t, ti) => (has(cfg.dropTabs, t.id) ? null : { id: t.id, name: (cfg.names || {})[t.id] || t.name, groups: t.groups.map((g, gi) => {
      if (has(cfg.dropGroups, g.name)) return null;
      const rows = (g.rows || []).map((r, ri) => mkRow(r, [ti, gi, ri])).filter(Boolean);
      if (!rows.some((r) => r.k || r.colors || r.type === 'buttons')) return null;
      return { name: g.name, rows };
    }).filter(Boolean) })).filter((t) => t && t.groups.length);
  }

  const ground = () => ({ id: 'g-layer', name: 'Ground', groups: [{ name: 'Ground', rows: [
        { k: 'g_ground', type: 'chips', label: 'Ground', value: cfg.ground || 'own', options: [['own', 'Its own'], ['clear', 'See-through']], tip: 'See-through keeps only the light of the picture, so what lies under this layer shows through its dark parts.' },
        { k: 'g_seed', label: 'Variation', min: 0, max: 99, step: 1, value: 0, tip: 'Another roll of its chance: other places, sizes and moments.' }] }] });
  const actionsFor = (L) => (cfg.actions ? cfg.actions.map(([id, name, fn]) => [id, name, (s) => L.act((r) => fn(r, s))])
        : (def.reactions || []).length ? def.reactions.filter((r) => !has(cfg.dropActions, r[0])).map((r) => [r[0], r[1], (s) => L.act((x) => { const q = x.panel.reactions.find((y) => y[0] === r[0]); q[2](x.panel, typeof s === 'number' ? s : 1); })])
          : (def.bar || []).filter((b) => b && b.label && b.id !== 'pause' && !has(cfg.dropActions, b.label)).map((b) => [b.label.toLowerCase().replace(/\W+/g, '-'), b.label, () => L.act((x) => { x.panel.bar.find((y) => y && y.label === b.label).run(x.values); })]));

  function create(host) {
    const gl = host.gl, prog = program(gl, FS_GUEST, cfg.slug + '-copy');
    const [tex, over] = [0, 1].map(() => { const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    return tex; });
    let hasOver = false;
    let run = null, next = null, shown = false, idle = 0, real = performance.now(), key = '', per = 4;
    const seedOf = (n) => (Math.imul(Math.round(+host.values.g_seed || 0) + 1, 7919) + n * 104729) | 0;
    const L = { get run() { return run; }, synced: false,
      // (the panel asks this for every row it has, hundreds at a time: once is enough)
      sync() { if (!run || L.synced) return; L.synced = true; Promise.resolve().then(() => { L.synced = false; }); if (run.sync(pinned(host.values))) idle = 0; },
      act(fn) { for (const r of [run, next && next.run]) if (r) try { fn(r); } catch (e) { console.error(e); } idle = 0; } };
    const screen = (f) => [f.W / f.unit, f.H / f.unit, f.unit];
    /* a new run, on its way to time t */
    const begin = (f) => {
      const mark = Math.floor(f.t / SPAN) * SPAN, from = Math.max(mark - warm, mark ? -1e9 : -warm), [width, height, ratio] = screen(f);
      if (next) next.run.dispose();
      key = String(host.values.g_seed);
      const n = next = { mark, goal: f.t, at: from, run: null };
      n.run = open({ values: pinned(host.values), seed: seedOf(mark / SPAN), now: (from + 1000) * 1000, beats: 0, width, height, ratio,
        onSet: (k, v) => { if (run === n.run) host.set(k, v); }, onRefresh: () => { if (host.refresh) host.refresh(); } });
      return n;
    };
    const stepNext = (n, f) => { const ms = Math.min(1 / rate, n.goal - n.at); n.at += ms; n.run.step(ms * 1000, n.at * f.tempo / 60); return n.goal - n.at < 1e-4; };
    const take = () => { if (run) run.dispose(); run = next.run; run.mark = next.mark; run.at = next.at; next = null; idle = 0; if (host.refresh) host.refresh(); };
    const grab = () => {
      const c = run.canvas; if (!c.width || !c.height) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
      const c2 = run.over; hasOver = !!(cfg.over && c2 && c2.width && cfg.over(run.values));
      if (hasOver) { gl.bindTexture(gl.TEXTURE_2D, over); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c2); }
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      shown = true;
    };
    const again = () => key !== String(host.values.g_seed);

    return {
      tabs: tabsFor(L, host).concat([ground()]),
      presets, keep: ['g_ground', 'g_seed'].concat(cfg.keep || []), actions: actionsFor(L),
      preset() { idle = 0; },
      pointer(e) { if (run) { run.pointer(e); idle = 0; } },
      /* a render's frame: the page is there and at the right moment before it is drawn */
      async prepare(f) {
        if (!f.showing) return;
        if (f.jumped || !run || again() || Math.abs(f.t - run.at) > 1) {
          const n = begin(f);
          await readyOr(n.run);
          for (let i = 0; !n.run.started; i++) { await wait(2); if (n.run.error || i > 15000) throw new Error(n.run.error || cfg.name + ' did not start'); }
          for (let k = 0, done = false; !done; k++) {
            done = stepNext(n, f);
            for (let i = 0; n.run.busy && i < 15000; i++) await wait(2);
            if (k % 4 === 3) await G.device.queue.onSubmittedWorkDone();
          }
          take(); run.fresh = true;
        } else for (let i = 0; run.busy && i < 15000; i++) await wait(2);
      },
      render(target, f) {
        const t0 = performance.now(), el = Math.min(100, t0 - real); real = t0;
        if (!f.rendering) {
          if (f.jumped && run && f.playing) run.at = f.t;                                  // (a loop while playing: it simply flows on)
          else if (!next && (!run || again() || (f.jumped && !(Math.floor(f.t / SPAN) * SPAN === run.mark && f.t >= run.at)))) begin(f);
          if (next) {
            if (!f.playing || !run) next.goal = Math.max(f.t, next.at);
            if (f.jumped && (Math.floor(f.t / SPAN) * SPAN !== next.mark || f.t < next.at)) { if (next.run.started) begin(f); else next.again = true; }
            const n = next, [w, h, r] = screen(f); n.run.screen(w, h, r); n.run.sync(pinned(host.values));
            if (n.run.error && !n.told) { n.told = true; console.error(cfg.name + ': ' + n.run.error); }
            if (n.run.started && !n.run.busy) {
              if (n.again && n.at < n.mark) { n.again = false; if (Math.floor(f.t / SPAN) * SPAN !== n.mark) { begin(f); return paint(target); } }
              per = Math.max(1, Math.min(12, el > 45 ? per / 2 : el < 25 ? per * 1.4 : per));   // (as many steps as this computer keeps up with)
              for (let k = 0; k < Math.round(per); k++) if (stepNext(n, f)) { take(); break; }
            } else if (n.run.started) n.run.step(0, null, el);
          }
        }
        if (run) {
          const [w, h, r] = screen(f); run.screen(w, h, r);
          if (run.sync(pinned(host.values))) idle = 0;
          let dt = f.dt || 0;
          if (!f.rendering && !f.playing && f.jumped && !next) dt = Math.max(0, f.t - run.at);
          const size = w + 'x' + h + 'x' + r; if (run.size !== size) { run.size = size; idle = 0; }
          if (run.fresh) { dt = 0; run.fresh = false; }
          // while the clock stands still it is only drawn again when something changed
          if (dt > 0 || idle < 4 || run.busy || f.rendering) {
            idle = dt > 0 ? 0 : idle + 1;
            for (let left = dt; ; ) { const d = Math.min(left, 1 / 20); left -= d; run.step(d * 1000, f.beats - left * f.tempo / 60, f.rendering ? 0 : el); if (left < 1e-5) break; }
            run.at = f.t; grab();
          }
        }
        paint(target);
      },
      dispose() { if (run) run.dispose(); if (next) next.run.dispose(); gl.deleteTexture(tex); gl.deleteTexture(over); },
    };
    function paint(target) { if (!shown) { bindTarget(gl, target, [0, 0, 0, 0]); return; } draw(gl, prog, target, { uTex: { tex }, uOver: { tex: over }, uHas: hasOver ? 1 : 0, uClear: host.values.g_ground === 'clear' ? 1 : 0 }); }
  }

  /* ---- a page drawn with WebGL 2 (cfg.web). It runs once, for as long as the layer is there. cfg.tail is code of ours in the page's midst that puts on __page:
       seek(t, beats, seed)   every clock as if it had run from 0 to t with the settings as they are now
     and the page's drawing asks __page.skip (step the clocks, draw nothing). After a jump it plays the last cfg.warm seconds unseen, for what beats set off and
     what trails remember, and draws the last cfg.draws of those pictures (all of it only in a render). */
  function webCreate(host) {
    const gl = host.gl, prog = program(gl, FS_GUEST, cfg.slug + '-copy'), tex = gl.createTexture(), V = host.values, back = 1 / rate, rest = cfg.rest || 4;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    let run = null, shown = false, idle = 0, seed = null, time = 0, first = true;
    // the studio's sound as the gallery's Sound tab gives it: which file, and where it is now
    const its = () => window.Confluence.sound, sound = { on: () => its().on(), level: (b) => its().level(b), hits: () => its().hits(), buffer: () => its().buffer(), has: () => !!its().buffer(), playing: () => true,
      time: () => time, duration: () => (its().buffer() || {}).duration || 0, get name() { const b = its().buffer(); return b ? 'file ' + b.length + ' ' + b.sampleRate : ''; } };
    const L = { get run() { return run; }, sync() { if (!run || L.synced) return; L.synced = true; Promise.resolve().then(() => { L.synced = false; }); if (run.sync(pinned(V))) idle = 0; }, act(fn) { if (run) try { fn(run); } catch (e) { console.error(e); } idle = 0; } };
    const screen = (f) => [f.W / f.unit, f.H / f.unit, f.unit];
    function start(f) {
      if (run) return; const [width, height, ratio] = screen(f);
      run = open({ values: pinned(V), seed: 1, now: 1000, beats: 0, width, height, ratio, sound, onSet: (k, v) => host.set(k, v), onRefresh: () => { if (host.refresh) host.refresh(); } });
      if (host.refresh) host.refresh();
    }
    function set(f) { const [w, h, r] = screen(f), size = w + 'x' + h + 'x' + r; run.screen(w, h, r); if (run.size !== size) { run.size = size; idle = 0; } run.x.rendering = !!f.rendering; run.x.tempo = f.tempo; if (run.sync(pinned(V))) idle = 0; }
    /* its clocks at the studio's moment */
    function jump(f) {
      const all = f.rendering ? warm : Math.min(warm, cfg.warmLive == null ? 1 : cfg.warmLive), from = Math.max(0, f.t - all), n = Math.ceil((f.t - from) / back - 1e-6), draws = f.rendering ? cfg.draws || 1 : 0, b = (t) => f.beats - (f.t - t) * f.tempo / 60;
      seed = Math.round(+V.g_seed || 0); run.x.skip = true;
      try { run.x.seek(from, b(from), seed); for (let i = 1; i <= n; i++) { time = i === n ? f.t : from + i * back; run.x.skip = i <= n - draws; run.step((i === n ? f.t - from - (n - 1) * back : back) * 1000, b(time)); } } finally { run.x.skip = false; }
      run.at = time = f.t; idle = 0; first = false;
    }
    const waits = async () => { for (let i = 0; run.busy && i < 15000; i++) { await wait(4); if (run.started) run.step(0, null, 4); } };
    const grab = () => { const c = run.canvas; if (!c.width || !c.height) return; gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); shown = true; };
    const paint = (target) => { if (!shown) { bindTarget(gl, target, [0, 0, 0, 0]); return; } draw(gl, prog, target, { uTex: { tex }, uOver: { tex }, uHas: 0, uClear: V.g_ground === 'clear' ? 1 : 0 }); };
    return {
      tabs: tabsFor(L, host).concat([ground()]), presets, keep: ['g_ground', 'g_seed'].concat(cfg.keep || []), actions: actionsFor(L),
      preset() { idle = 0; if (run) run.x.fresh = true; first = true; },
      pointer(e) { if (run) { run.pointer(e); idle = 0; } },
      async prepare(f) { if (!f.showing) return; start(f); set(f); await waits(); },
      render(target, f) {
        start(f); const t0 = performance.now(), el = Math.min(100, t0 - (run.real || t0)); run.real = t0;
        if (run.busy) { if (run.started) run.step(0, null, el); paint(target); return; }
        set(f);
        const dt = f.dt || 0;
        if (first || f.jumped || seed !== Math.round(+V.g_seed || 0) || Math.abs(f.t - dt - run.at) > 0.5) { jump(f); run.step(0, f.beats, el); grab(); }
        else if (dt > 0 || idle < rest || f.rendering) {      // (while the clock stands still it is only drawn again when something changed)
          idle = dt > 0 ? 0 : idle + 1;
          for (let left = dt; ; ) { const d = Math.min(left, 1 / 20); left -= d; time = f.t - left; run.x.skip = left >= 1e-5; run.step(d * 1000, f.beats - left * f.tempo / 60, f.rendering ? 0 : el); if (left < 1e-5) break; }
          run.at = f.t; grab();
        }
        paint(target);
      },
      dispose() { if (run) run.dispose(); gl.deleteTexture(tex); },
    };
  }
  return { kind: cfg.kind, name: cfg.name, slug: cfg.slug, load, create: cfg.web ? webCreate : create };
}
