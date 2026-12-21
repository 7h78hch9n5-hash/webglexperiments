/* The studio: one picture made of layers, the layers list on the left and the selected layer's controls on the right,
   both the design system's own panels. See studio/core/engine.js for how the picture is made. */
import { createGL } from './core/gl.js';
import { clock } from './core/clock.js';
import { createEngine } from './core/engine.js';
import { newComp, newLayer, newFx, findLayer, findFx, store, exportJSON, importJSON, BLENDS } from './core/comp.js';
import { LAYERS } from './layers/index.js';
import { EFFECTS } from './effects/index.js';
import { createMod, KNOB_EVENTS, KNOB_LOOP, evId } from './core/mod.js';
import { createMidi } from './core/midi.js';
import { createSound } from './core/sound.js';
import { parseMidi, createFilePlayer } from './core/midifile.js';
import { signalsTab, motionTabs, openKnobEd, ioDefaults, specOf, controlsOf, forgetSpecs, markModded, tickSignals, inlineTabs, attachMenu, markInline } from './signals.js';

const C = window.Confluence;
const $ = (id) => document.getElementById(id);
const canvas = $('stage');
const gl = createGL(canvas);
if (!gl || !C) {
  document.body.insertAdjacentHTML('beforeend', '<div class="fallback">' + (!gl ? 'This browser can\'t draw with WebGL2, which the studio needs.' : 'The control kit didn\'t load.') + '</div>');
  throw new Error('studio: no WebGL2 or kit');
}

const ICON = (d) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
const I = {
  eye: ICON('<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.6"/>'),
  up: ICON('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  down: ICON('<path d="M12 5v14M6 13l6 6 6-6"/>'),
  dup: ICON('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
  del: ICON('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>'),
  layers: ICON('<path d="M12 3 2.5 8 12 13l9.5-5z"/><path d="M2.5 12 12 17l9.5-5"/><path d="M2.5 16 12 21l9.5-5"/>'),
  file: ICON('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>'),
  signals: ICON('<path d="M3 12h3l3-7 4 14 3-7h5"/>'),
};

/* ------------------------------------------------------------------ the composition ------------------------------------- */
function starter() {
  const c = newComp('First piece');
  const bg = newLayer(c, 'threshold', 'Threshold');
  const tx = newLayer(c, 'text', 'Title', { text: 'THRESHOLD', size: 120, track: 380, weight: 300, _y: 78 });
  const li = newLayer(c, 'light', 'Floating light', { _x: 62, _y: 38, core: 10, glow: 70, col: '#9fd3ff' });
  li.fx.push(newFx(c, 'glow', { amt: 1.2, rad: 80 }));
  c.layers.push(bg, tx, li);
  c.sel = li.id;
  return c;
}
let comp = (() => { const id = store.current(); const c = id && store.load(id); return c && Array.isArray(c.layers) ? c : starter(); })();
clock.tempo = comp.tempo || 120;
ioDefaults(comp);

let saveT = 0;
function save() { clearTimeout(saveT); saveT = setTimeout(() => store.save(comp), 400); }

/* ------------------------------------------------------------------ the engine ------------------------------------------ */
let insp = null, inspFor = null, booted = false;   // the inspector (right panel), and what it shows
const lastTab = {};
const busyEl = $('busy');
const engine = createEngine(gl, {
  onSet(layer, k, v) { if (insp && inspFor === layer.id) insp.set(k, v, true); save(); },
  busy(label, fn) {
    busyEl.textContent = label; busyEl.classList.add('show');
    requestAnimationFrame(() => requestAnimationFrame(() => { try { fn(); } finally { busyEl.classList.remove('show'); } }));
  },
  error(what, msg) { say((what && what.name ? what.name + ': ' : '') + msg); },
  ready(layer) { forgetSpecs(); if (booted && comp.sel === layer.id) buildInspector(); },
  trigger() {},
});
engine.sync(comp);

/* ------------------------------------------------------------------ signals: MIDI, a .mid file, sound, and what they move -- */
let mod = null;
const emit = (ev) => { if (mod) mod.emit(ev); };
const midi = createMidi(emit);
const sound = createSound();
const filePlayer = createFilePlayer(emit);
mod = createMod({ engine, clock, midi, sound });
mod.spec = (id, k) => specOf(ctx, id, k);
mod.actions = (id) => { const i = engine.layerInst(id); return (i && i.actions) || []; };
midi.onstart = () => clock.seekBeats(0);
// the kit's LFO editor can follow the sound (Follows: Sound) and show kicks on the knobs
C.sound = { level: (b) => sound.levels[b === 'level' ? 'all' : b] || 0 };
mod.listeners.add((ev) => { const id = evId(ev); if (id && id !== 'beat' && id !== 'bar' && insp) insp.trigger(id, ev.type === 'hit' ? ev.strength : ev.type === 'note' ? ev.vel : 1); });
midi.onseek = (b) => clock.seekBeats(b);
// Ableton's clock arrives: follow it (the switch is in Signals › Clock › Tempo from)
midi.onclock = () => {
  if (comp.io.follow === 'midi') return;
  comp.io.follow = 'midi'; save();
  if (LP) LP.set('io_follow', 'midi', true);
  say('Ableton\'s clock is coming in: the studio follows its tempo and play now.');
};

function say(text) { busyEl.textContent = text; busyEl.classList.add('show'); clearTimeout(say.t); say.t = setTimeout(() => busyEl.classList.remove('show'), 2600); }

/* everything signals.js needs from here */
const ctx = {
  get comp() { return comp; }, engine, clock, midi, sound, filePlayer, parseMidi, save, say, emit,
  get inspFor() { return inspFor; },
  get insp() { return insp; }, get LP() { return LP; },
  rebuild: () => buildInspector(), get fxName() { return fxName; }, LAYERS, EFFECTS, findLayer, findFx,
};

/* ------------------------------------------------------------------ the left panel: layers and file --------------------- */
const layerOpts = () => [['comp', 'Composition']].concat(comp.layers.slice().reverse().map((l) => [l.id, l.on ? l.name : l.name + ' (hidden)']));
const compOpts = () => { const l = store.list(); return l.length ? l.map((x) => [x.id, x.name || 'Untitled']) : [['', 'Nothing saved yet']]; };
const addBtn = (kind) => ({ label: LAYERS[kind].name, onClick: () => addLayer(kind) });

const LP = C.createPanel({
  title: 'Studio', side: 'left', presets: false, lfo: false, scenes: false, storageKey: 'studio-left', start: 'open', keys: false, foot: false,
  railNames: { layers: 'Layers', file: 'File', signals: 'Signals' }, railIcons: { layers: I.layers, file: I.file, signals: I.signals },
  tabs: [
    { id: 'layers', name: 'Layers', groups: [
      { name: 'Layers', flat: true, rows: [
        { k: 'st_layers', type: 'chips', list: true, label: 'Layers', value: comp.sel, options: layerOpts(), lfo: false,
          actions: [
            { label: 'Show or hide', icon: I.eye, run: (id) => layerAct('vis', id) },
            { label: 'Move up', icon: I.up, run: (id) => layerAct('up', id) },
            { label: 'Move down', icon: I.down, run: (id) => layerAct('down', id) },
            { label: 'Duplicate', icon: I.dup, run: (id) => layerAct('dup', id) },
            { label: 'Delete', icon: I.del, run: (id) => layerAct('del', id) },
          ] },
      ] },
      { name: 'Add a layer', flat: true, rows: [
        { type: 'sub', text: 'Add a layer' },
        { type: 'buttons', buttons: Object.keys(LAYERS).map(addBtn) },
      ] },
    ] },
    { id: 'file', name: 'File', groups: [
      { name: 'Composition', flat: true, rows: [
        { k: 'st_name', type: 'text', title: true, value: comp.name, placeholder: 'Composition name', maxLength: 60 },
        { type: 'note', text: ' ' },
        { type: 'buttons', buttons: [{ label: 'New', onClick: () => fileAct('new') }, { label: 'Duplicate', onClick: () => fileAct('dup') },
          { label: 'Export', onClick: () => fileAct('exp') }, { label: 'Import', onClick: () => fileAct('imp') }] },
      ] },
      { name: 'Saved here', flat: true, rows: [{ type: 'sub', text: 'Saved in this browser' },
        { k: 'st_comps', type: 'chips', list: true, label: 'Compositions', value: comp.id, options: compOpts(), lfo: false,
          actions: [{ label: 'Delete', icon: I.del, run: (id) => fileAct('del', id) }] }] },
    ] },
    signalsTab(ctx),
  ],
  onChange(k, v) {
    if (ctx.onLeft && ctx.onLeft(k, v)) return;
    if (k === 'st_layers') { if (v && v !== comp.sel) select(v); }
    else if (k === 'st_name') { comp.name = v || 'Untitled'; save(); setTimeout(drawLeft, 450); }
    else if (k === 'st_comps') { if (v && v !== comp.id) openComp(store.load(v)); }
  },
});

function drawLeft() {
  LP.options('st_layers', layerOpts()); LP.set('st_layers', comp.sel, true);
  LP.options('st_comps', compOpts()); LP.set('st_comps', comp.id, true);
  LP.set('st_name', comp.name, true);
}

function addLayer(kind) {
  const n = comp.layers.filter((l) => l.kind === kind).length;
  const l = newLayer(comp, kind, LAYERS[kind].name + (n ? ' ' + (n + 1) : ''));
  // a new layer goes above the one selected (or on top)
  const i = comp.layers.findIndex((x) => x.id === comp.sel);
  comp.layers.splice(i >= 0 ? i + 1 : comp.layers.length, 0, l);
  engine.sync(comp); select(l.id); save();
}

function layerAct(a, id) {
  const i = comp.layers.findIndex((l) => l.id === id); if (i < 0) return;
  const L = comp.layers[i];
  if (a === 'vis') L.on = !L.on;
  else if (a === 'up' && i < comp.layers.length - 1) comp.layers.splice(i, 2, comp.layers[i + 1], L);
  else if (a === 'down' && i > 0) comp.layers.splice(i - 1, 2, L, comp.layers[i - 1]);
  else if (a === 'dup') {
    const c = JSON.parse(JSON.stringify(L)), d = newLayer(comp, L.kind, L.name + ' copy', c.values);
    d.on = L.on; d.fx = c.fx.map((f) => newFx(comp, f.kind, f.values));
    comp.layers.splice(i + 1, 0, d); comp.sel = d.id;
  } else if (a === 'del') {
    comp.layers.splice(i, 1);
    if (comp.sel === id) comp.sel = (comp.layers[Math.min(i, comp.layers.length - 1)] || { id: 'comp' }).id;
  }
  engine.sync(comp); drawLeft(); save();
  if (a === 'dup' || a === 'del') buildInspector();
}

function openComp(c) {
  if (!c) return;
  comp = c; clock.tempo = comp.tempo || 120;
  ioDefaults(comp); mod.reset(); filePlayer.reset(); forgetSpecs();
  engine.sync(comp); drawLeft(); buildInspector(); store.save(comp);
  if (ctx.compOpened) ctx.compOpened();
}

function fileAct(a, id) {
  if (a === 'new') { store.save(comp); openComp(newComp('Untitled')); }
  else if (a === 'dup') { store.save(comp); const c = JSON.parse(JSON.stringify(comp)); c.id = newComp().id; c.name = comp.name + ' copy'; openComp(c); }
  else if (a === 'exp') {
    const blob = new Blob([exportJSON(comp)], { type: 'application/json' }), u = URL.createObjectURL(blob), el = document.createElement('a');
    el.href = u; el.download = (comp.name || 'composition').replace(/[^\w\- ]+/g, '') + '.studio.json';
    document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000);
  } else if (a === 'imp') {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json'; inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.onchange = () => { const f = inp.files[0]; inp.remove(); if (!f) return;
      f.text().then((t) => { store.save(comp); openComp(importJSON(t)); }).catch((e) => say(e.message)); };
    inp.click();
  } else if (a === 'del') {
    if (id === comp.id) { say('That one is open. Open another first.'); return; }
    store.remove(id); drawLeft();
  }
}

/* ------------------------------------------------------------------ the inspector: what is selected ---------------------- */
function select(id) {
  comp.sel = id;
  LP.set('st_layers', id, true);
  buildInspector(); save();
}

const fxName = (owner, fx) => {
  const same = owner.fx.filter((f) => f.kind === fx.kind), n = same.indexOf(fx);
  return EFFECTS[fx.kind] ? EFFECTS[fx.kind].name + (same.length > 1 ? ' ' + (n + 1) : '') : fx.kind;
};
/* an effect's rows, its keys made its own (f3.amt), its `when` reading its own values */
function fxTab(owner, fx) {
  const kind = EFFECTS[fx.kind]; if (!kind) return null;
  const rows = kind.rows.map((r) => {
    const o = Object.assign({}, r);
    if (r.k) o.k = fx.id + '.' + r.k;
    if (r.colors) o.colors = r.colors.map((c) => Object.assign({}, c, { k: fx.id + '.' + c.k }));
    if (r.when) o.when = () => r.when(fx.values);
    return o;
  });
  return { id: 'fx-' + fx.id, name: fxName(owner, fx), groups: [{ name: fxName(owner, fx), flat: true, rows }] };
}
function fxGroup(owner) {
  return { name: 'Effects', open: true, rows: [
    { k: '_fxlist', type: 'chips', list: true, label: 'Effects', value: '', lfo: false,
      options: owner.fx.length ? owner.fx.map((f) => [f.id, fxName(owner, f) + (f.on ? '' : ' (off)')]) : [['', 'No effects yet']],
      actions: [
        { label: 'On or off', icon: I.eye, run: (id) => fxAct(owner, 'vis', id) },
        { label: 'Move up', icon: I.up, run: (id) => fxAct(owner, 'up', id) },
        { label: 'Move down', icon: I.down, run: (id) => fxAct(owner, 'down', id) },
        { label: 'Remove', icon: I.del, run: (id) => fxAct(owner, 'del', id) },
      ] },
    { type: 'buttons', buttons: Object.keys(EFFECTS).map((k) => ({ label: '+ ' + EFFECTS[k].name, onClick: () => fxAct(owner, 'add', k) })) },
  ] };
}
function fxAct(owner, a, id) {
  const i = owner.fx.findIndex((f) => f.id === id);
  if (a === 'add') { const f = newFx(comp, id); owner.fx.push(f); engine.sync(comp); lastTab[comp.sel] = 'fx-' + f.id; }
  else if (i < 0) return;
  else if (a === 'vis') owner.fx[i].on = !owner.fx[i].on;
  else if (a === 'up' && i > 0) owner.fx.splice(i - 1, 2, owner.fx[i], owner.fx[i - 1]);
  else if (a === 'down' && i < owner.fx.length - 1) owner.fx.splice(i, 2, owner.fx[i + 1], owner.fx[i]);
  else if (a === 'del') { owner.fx.splice(i, 1); engine.sync(comp); }
  save(); buildInspector();
}

const ASPECTS = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1], '4:5': [4, 5], '4:3': [4, 3], '21:9': [21, 9] };
function aspectOf(c) { let best = '16:9', d = 1e9; for (const k in ASPECTS) { const e = Math.abs(ASPECTS[k][0] / ASPECTS[k][1] - c.w / c.h); if (e < d) { d = e; best = k; } } return best; }
function setSize(aspect, res) {
  const a = ASPECTS[aspect] || ASPECTS['16:9'], s = +res || 1080;
  if (a[0] >= a[1]) { comp.h = s; comp.w = Math.round(s * a[0] / a[1] / 2) * 2; } else { comp.w = s; comp.h = Math.round(s * a[1] / a[0] / 2) * 2; }
}

const shortcuts = { ' ': { label: 'Play / pause', run: () => { clock.playing = !clock.playing; } } };

/* what the inspector looked like (open groups, where it was scrolled), so a rebuild of the same selection keeps it */
function grabView() {
  if (!insp) return null;
  const el = insp.element, open = {};
  el.querySelectorAll('.ctl-ghead').forEach((h) => { const n = h.textContent.trim(); open[n] = h.getAttribute('aria-expanded') === 'true'; });
  const scroll = [];
  el.querySelectorAll('*').forEach((n) => { if (n.scrollTop > 0) scroll.push([n.className, n.scrollTop]); });
  return { open, scroll };
}
function putView(v) {
  if (!v || !insp) return;
  const el = insp.element;
  el.querySelectorAll('.ctl-ghead').forEach((h) => { const n = h.textContent.trim(); if (n in v.open && (h.getAttribute('aria-expanded') === 'true') !== v.open[n]) h.click(); });
  v.scroll.forEach(([cls, top]) => { const n = [...el.querySelectorAll('*')].find((x) => x.className === cls); if (n) n.scrollTop = top; });
}

function buildInspector() {
  const view = insp && inspFor === comp.sel ? grabView() : null;
  if (!view) ctx.open = null;                        // a new selection starts with every control closed
  if (insp) { insp.destroy(); insp = null; }
  const sel = comp.sel, L = sel === 'comp' ? null : findLayer(comp, sel);
  let tabs, values = {}, title, presets = null, keep = [], onChange, onPreset = null;
  if (!L) {
    comp.sel = 'comp';
    title = 'Composition';
    tabs = [{ id: 'comp', name: 'Composition', groups: [
      { name: 'Picture', open: true, rows: [
        { k: 'c_aspect', type: 'chips', shapes: true, label: 'Shape', value: '16:9', options: Object.keys(ASPECTS).map((k) => [k, k]) },
        { k: 'c_res', type: 'chips', seg: true, label: 'Resolution', value: '1080', options: [['720', '720p'], ['1080', '1080p'], ['1440', '1440p'], ['2160', '4K']] },
        { type: 'color', colors: [{ k: 'c_bg', label: 'Background', value: '#000000' }] },
        { k: 'c_tempo', label: 'Tempo', min: 40, max: 240, step: 0.5, value: 120, format: (v) => v.toFixed(1) + ' bpm' },
        { k: 'c_preview', type: 'chips', seg: true, label: 'Preview', value: 'full', options: [['full', 'Full'], ['half', 'Half'], ['quarter', 'Quarter']],
          tip: 'How sharp the picture on screen is drawn. Lower is faster; a render is always full size.' },
      ] },
      fxGroup(comp.master),
    ] }].concat(comp.master.fx.map((f) => fxTab(comp.master, f)).filter(Boolean));
    var mtc = motionTabs(ctx, null);
    tabs = tabs.concat(mtc.tabs);
    values = { c_aspect: aspectOf(comp), c_res: String(Math.min(comp.w, comp.h)), c_bg: comp.bg, c_tempo: comp.tempo || 120, c_preview: comp.preview || 'full' };
    comp.master.fx.forEach((f) => { for (const k in f.values) values[f.id + '.' + k] = f.values[k]; });
    Object.assign(values, mtc.values);
    onChange = (k, v) => {
      if (mtc.change(k, v)) return;
      if (k === '_fxlist') { if (v) insp.showTab('fx-' + v); return; }
      if (fxSet(k, v)) return;
      if (k === 'c_aspect' || k === 'c_res') setSize(insp.get('c_aspect'), insp.get('c_res'));
      else if (k === 'c_bg') comp.bg = v;
      else if (k === 'c_tempo') { comp.tempo = v; clock.tempo = v; }
      else if (k === 'c_preview') comp.preview = v;
      save();
    };
  } else {
    const rec = engine.layerState(L.id), inst = rec && rec.inst;
    title = L.name;
    const layerTab = { id: 'layer', name: 'Layer', groups: [
      { name: 'Name', flat: true, rows: [{ k: '_name', type: 'text', title: true, value: L.name, placeholder: 'Layer name', maxLength: 60 }] },
      { name: 'Place', open: true, rows: [
        { k: '_x', label: 'Across', min: -50, max: 150, step: 0.1, value: 50, format: (v) => v.toFixed(1) + '%', tip: 'Where the layer\'s middle is, from the left edge (0%) to the right (100%).' },
        { k: '_y', label: 'Down', min: -50, max: 150, step: 0.1, value: 50, format: (v) => v.toFixed(1) + '%', tip: 'From the top (0%) to the bottom (100%).' },
        { k: '_scale', label: 'Size', min: 0.05, max: 6, step: 0.01, value: 1, format: (v) => Math.round(v * 100) + '%' },
        { k: '_rot', label: 'Turn', min: -360, max: 360, step: 0.5, value: 0, format: (v) => v.toFixed(1) + '°' },
      ] },
      { name: 'Blend', open: true, rows: [
        { k: '_op', label: 'Opacity', min: 0, max: 1, step: 0.001, value: 1, format: (v) => Math.round(v * 100) + '%' },
        { k: '_blend', type: 'chips', label: 'Blend', value: 'normal', options: BLENDS },
      ] },
      fxGroup(L),
    ] };
    tabs = [layerTab];
    if (inst) { tabs = tabs.concat(inst.tabs || []); presets = inst.presets || null; keep = inst.keep || []; }
    else tabs.push({ id: 'wait', name: 'Loading', groups: [{ name: 'Loading', flat: true, rows: [{ type: 'note', text: rec && rec.error ? 'This layer could not start: ' + rec.error : 'Starting the layer…' }] }] });
    tabs = tabs.concat(L.fx.map((f) => fxTab(L, f)).filter(Boolean));
    const mt = motionTabs(ctx, L);
    tabs = tabs.concat(mt.tabs);
    values = Object.assign({ _name: L.name }, L.values, mt.values);
    L.fx.forEach((f) => { for (const k in f.values) values[f.id + '.' + k] = f.values[k]; });
    onChange = (k, v) => {
      if (mt.change(k, v)) return;
      if (k === '_fxlist') { if (v) insp.showTab('fx-' + v); return; }
      if (k === '_name') { L.name = v || L.kind; drawLeft(); save(); return; }
      if (fxSet(k, v)) return;
      if (L.values[k] === v) return;            // only what really changed reaches the layer (opening the panel changes nothing)
      L.values[k] = v; engine.poke(L.id, k, v);
      if (inst && inst.change && k[0] !== '_') inst.change(k, v);
      save();
    };
    if (inst && inst.preset) onPreset = () => inst.preset();
  }
  inspFor = L ? L.id : 'comp';
  tabs = inlineTabs(ctx, L, tabs, values);
  const want = lastTab[inspFor];                       // read before the new panel opens its first tab (which reports itself)
  // the kit's LFO editor on every number control (as in the gallery); its Tempo & LFOs group sits in a hidden tab
  // only controls the picture can be moved on get the LFO button (not the modulation editors' own rows, nor tempo or size)
  const canMove = (k) => { const m = /^(f\d+)\.(.+)$/.exec(k), to = m ? m[1] : L ? L.id : null; return !!(to && specOf(ctx, to, m ? m[2] : k)); };
  tabs = tabs.map((t) => Object.assign({}, t, { groups: (t.groups || []).map((g) => g.rows ? Object.assign({}, g, { rows: g.rows.map((r) => r && r.k && r.lfo !== false && !canMove(r.k) ? Object.assign({}, r, { lfo: false }) : r) }) : g) }));
  tabs = tabs.concat([{ id: 'st-lfos', name: 'LFOs', hidden: true, groups: [] }]);
  insp = C.createPanel({
    title, storageKey: null, start: 'open', lfo: true, lfoTab: 'st-lfos', areas: false, events: KNOB_EVENTS, scenes: false, foot: false,
    presets: presets || false, keep, shortcuts, tabs, onPreset: onPreset || undefined,
    onChange: (k, v) => { if (!knobTick) onChange(k, v); },     // an LFO moving the knob on screen is not a change
    onTab: (id) => { lastTab[inspFor] = id; },
  });
  insp.load(values);
  const kn = comp.knobs[inspFor] || {};
  for (const k in kn) insp.setLfo(k, kn[k]);
  knobsSeen = JSON.stringify(insp.lfos());
  if (want) insp.showTab(want); else if (L) insp.showTab((tabs[1] || tabs[0]).id);   // a layer opens on its own controls
  insp.status(L ? (LAYERS[L.kind] ? LAYERS[L.kind].name : L.kind) : comp.w + ' × ' + comp.h);
  markModded(ctx);
  attachMenu(ctx);
  putView(view);
  requestAnimationFrame(() => { putView(view); markInline(ctx); });
}
/* the knob LFOs as the inspector has them now go into the composition (checked a few times a second) */
let knobTick = false, knobsSeen = '', knobsT = 0;
function keepKnobs(now) {
  if (!insp || now - knobsT < 250) return; knobsT = now;
  const l = insp.lfos(), j = JSON.stringify(l); if (j === knobsSeen) return;
  knobsSeen = j; comp.knobs[inspFor] = JSON.parse(j); save(); markModded(ctx);
}
function fxSet(k, v) {
  const m = /^(f\d+)\.(.+)$/.exec(k); if (!m) return false;
  const r = findFx(comp, m[1]); if (r && r.fx.values[m[2]] !== v) { r.fx.values[m[2]] = v; engine.poke(m[1], m[2], v); save(); }
  return true;
}

drawLeft();
buildInspector();
booted = true;

/* ------------------------------------------------------------------ the frame -------------------------------------------- */
/* the picture sits between the two panels, as large as fits, in the composition's shape */
function stageRect() {
  const W = innerWidth, H = innerHeight;
  let l = 0, r = W;
  if (W >= 820) {
    const box = (root) => { if (!root || root.classList.contains('ctl-hidden')) return null; const rail = root.querySelector('.cs-rail');
      const a = root.getBoundingClientRect(), b = rail ? rail.getBoundingClientRect() : a; return { l: Math.min(a.left, b.left), r: Math.max(a.right, b.right) }; };
    const lb = box(LP.element); if (lb && lb.r > 0) l = Math.max(0, Math.min(lb.r, W / 2));
    const rb = insp && box(insp.element); if (rb && rb.l < W) r = Math.max(l + 100, Math.min(rb.l, W));
  }
  const pad = W >= 820 ? 28 : 8, aw = r - l - pad * 2, ah = H - pad * 2, k = Math.min(aw / comp.w, ah / comp.h);
  const w = comp.w * k, h = comp.h * k;
  // on a phone the panels are sheets over the bottom: the picture sits at the top
  return { x: l + (r - l - w) / 2, y: W >= 820 ? (H - h) / 2 : pad, w, h, cx: (l + r) / 2 };
}

let fpsN = 0, fpsT = performance.now(), fpsText = '';
function frame(now) {
  clock.sync = comp.io.follow === 'midi' && midi.access ? midi.sync : null;
  clock.follow = comp.io.snd === 'file' && sound.buffer ? sound.position : null;
  clock.tick(now);
  if (!clock.sync && comp.tempo && clock.tempo !== comp.tempo) clock.tempo = comp.tempo;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const cw = Math.round(innerWidth * dpr), ch = Math.round(innerHeight * dpr);
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  const R = stageRect(), q = { full: 1, half: 0.5, quarter: 0.25 }[comp.preview || 'full'] || 1;
  // drawn at the size it shows on screen (never more than the composition itself)
  const pw = Math.min(comp.w, R.w * dpr * q), ph = pw * comp.h / comp.w;
  engine.resize(pw, ph);
  // signals first: the sound and the .mid file as far as the clock has come, then reactions, then the live values
  sound.update(clock, emit);
  if (comp.io.midOn && comp.io.mid) filePlayer.step(comp.io.mid, clock, { loop: comp.io.midLoop });
  mod.frame(comp);
  mod.apply(comp);
  engine.render(comp, clock);
  engine.show([R.x * dpr, R.y * dpr, R.w * dpr, R.h * dpr].map(Math.round), [0.043, 0.043, 0.047]);
  document.documentElement.style.setProperty('--cx', R.cx + 'px');
  document.documentElement.style.setProperty('--ptop', Math.max(8, R.y - 40) + 'px');
  fpsN++;
  if (now - fpsT > 500) { fpsText = Math.round(fpsN * 1000 / (now - fpsT)) + ' fps · ' + engine.ms.toFixed(1) + ' ms'; fpsN = 0; fpsT = now; LP.status(fpsText); }
  if (insp) {
    // the kit draws the knobs' LFOs and kicks where the picture has them: the same wave position, the same tempo
    if (insp.get('__tempo') !== clock.tempo) insp.set('__tempo', clock.tempo, true);
    knobTick = true;
    try { insp.tick(clock.dt, clock.beats * 60 / (clock.tempo || 120), KNOB_LOOP); } finally { knobTick = false; }
    keepKnobs(now);
  }
  tickSignals(ctx, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* The picture takes the pointer in one of two ways (the switch over it, or I):
   Select: a click picks the layer under it (or the Composition, where nothing is) and a drag moves it (Shift: along one axis).
   Interact: the pointer belongs to the layers: those that follow the cursor get it (instance.pointer), and the Pointer
   source of Modulation follows it. */
const pointer = { x: 0.5, y: 0.5, down: false, inside: false };
mod.pointer = pointer;
const modeEl = document.createElement('div');
modeEl.className = 'st-mode'; modeEl.setAttribute('role', 'radiogroup'); modeEl.setAttribute('aria-label', 'What the pointer does on the picture');
modeEl.innerHTML = '<button type="button" data-m="select" role="radio" title="Click a layer to select it, drag to move it">Select</button>' +
  '<button type="button" data-m="interact" role="radio" title="The pointer plays the layers that follow it (I)">Interact</button>';
document.body.appendChild(modeEl);
let interact = false;
function setInteract(on) {
  interact = !!on;
  modeEl.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String((b.dataset.m === 'interact') === interact)));
  canvas.style.cursor = interact ? 'crosshair' : '';
}
modeEl.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setInteract(b.dataset.m === 'interact'); });
addEventListener('keydown', (e) => {
  if ((e.key === 'i' || e.key === 'I') && !e.metaKey && !e.ctrlKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || '')) && !e.target.isContentEditable) setInteract(!interact);
});
setInteract(false);

function picAt(e) { const R = stageRect(); return { R, u: (e.clientX - R.x) / R.w, v: (e.clientY - R.y) / R.h }; }
function tellLayers(type, e, p) {
  for (const L of comp.layers) { const i = engine.layerInst(L.id); if (i && i.pointer && L.on) try { i.pointer({ type, x: p.u, y: p.v, buttons: e.buttons, shift: e.shiftKey }); } catch (err) { console.error(err); } }
}
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  const p = picAt(e);
  if (interact) {
    Object.assign(pointer, { x: p.u, y: p.v, down: true, inside: true });
    canvas.setPointerCapture(e.pointerId); tellLayers('down', e, p); return;
  }
  const inside = p.u >= 0 && p.v >= 0 && p.u <= 1 && p.v <= 1;
  const hit = inside ? engine.pick(comp, p.u, p.v) : null;
  if (!hit) { if (comp.sel !== 'comp') select('comp'); return; }
  if (hit !== comp.sel) select(hit);
  const L = findLayer(comp, hit); if (!L) return;
  drag = { id: e.pointerId, L, x0: e.clientX, y0: e.clientY, vx: L.values._x, vy: L.values._y, R: p.R, moved: false };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  const p = picAt(e);
  if (interact) { Object.assign(pointer, { x: p.u, y: p.v, inside: p.u >= 0 && p.v >= 0 && p.u <= 1 && p.v <= 1 }); tellLayers('move', e, p); return; }
  if (!drag || e.pointerId !== drag.id) return;
  let dx = (e.clientX - drag.x0) / drag.R.w * 100, dy = (e.clientY - drag.y0) / drag.R.h * 100;
  if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 3) return;      // a click is not a move
  drag.moved = true;
  if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
  const x = Math.round((drag.vx + dx) * 10) / 10, y = Math.round((drag.vy + dy) * 10) / 10;
  drag.L.values._x = x; drag.L.values._y = y; engine.poke(drag.L.id, '_x', x); engine.poke(drag.L.id, '_y', y);
  if (insp && inspFor === drag.L.id) { insp.set('_x', x, true); insp.set('_y', y, true); }
});
const endDrag = (e) => {
  if (interact) { pointer.down = false; tellLayers('up', e, picAt(e)); return; }
  if (drag && e.pointerId === drag.id) { if (drag.moved) save(); drag = null; }
};
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);

window.__studio = { stageRect, setInteract, get interact() { return interact; }, pointer, get comp() { return comp; }, engine, clock, mod, midi, sound, filePlayer, emit, controlsOf: (id) => controlsOf(ctx, id), select, addLayer, layerAct, fxAct, get insp() { return insp; }, LP };
