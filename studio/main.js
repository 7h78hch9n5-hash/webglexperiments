/* The studio: one picture made of layers; the timeline under it (the layers list, their keys and markers), File, Signals and
   Render on the left, the selected layer's controls on the right (both the design system's own panels). See studio/core/engine.js for how the picture is made. */
import { addFont, isFont } from './core/files.js';
import { createGL } from './core/gl.js';
import { clock } from './core/clock.js';
import { createEngine, defaultsOf } from './core/engine.js';
import { newComp, newLayer, newFx, findLayer, findFx, store, exportJSON, importJSON, BLENDS } from './core/comp.js';
import { LAYERS } from './layers/index.js';
import { EFFECTS, FX_GROUPS } from './effects/index.js';
import { createMod, KNOB_EVENTS, KNOB_LOOP, evId, onTrack } from './core/mod.js';
import { createMidi } from './core/midi.js';
import { createSound } from './core/sound.js';
import { parseMidi, createFilePlayer } from './core/midifile.js';
import { createAbleton } from './core/ableton.js';
import { createTimeline } from './timeline.js';
import { renderVideo, canRender, fmtT } from './core/render.js';
import { valueAt, keysOf, keyedOf, loopOf } from './core/keys.js';
import { hasLooks, lookAt, lookValues, lookFx, setLookValue, setLookFx, setLook, addLook, fxState, hardKeys } from './core/looks.js';
import { playRows, playChange, tickSteps, redrawSteps } from './steps.js';
import { ensurePlay, playOf, placePat } from './core/play.js';
import { createLive } from './core/live.js';
import { createLibrary, presetPic } from './library.js';
import { createCanvasTool, cropLayers, resizeLayers, fillAgain } from './canvas-size.js';
import { openPicture, pictureSize, sendPicture } from './picture.js';
import { signalsTab, motionTabs, openKnobEd, ioDefaults, specOf, controlsOf, forgetSpecs, markModded, tickSignals, inlineTabs, attachMenu, markInline, learnNote, firstTrack, tracksUsed } from './signals.js';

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
  gallery: ICON('<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>'),
  file: ICON('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>'),
  signals: ICON('<path d="M3 12h3l3-7 4 14 3-7h5"/>'),
  render: ICON('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9.5v5l4.5-2.5z"/>'),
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
function save() { clearTimeout(saveT); saveT = setTimeout(() => store.save(comp), 400); histNote(); }

/* ------------------------------------------------------------------ the engine ------------------------------------------ */
let insp = null, inspFor = null, booted = false;   // the inspector (right panel), and what it shows
const lastTab = {};
const busyEl = $('busy');
const engine = createEngine(gl, {
  onSet(layer, k, v) {
    const id = layer.id.replace('~', ''), L = findLayer(comp, id);
    if (lookNow(L)) { setVal(L, k, v); return; }              // a button in the inspector (a layer with looks keeps its own changes to itself)
    if (insp && inspFor === id) insp.set(k, v, true); save();
  },
  busy(label, fn) {
    busyEl.textContent = label; busyEl.classList.add('show');
    requestAnimationFrame(() => requestAnimationFrame(() => { try { fn(); } finally { busyEl.classList.remove('show'); } }));
  },
  error(what, msg) { say((what && what.name ? what.name + ': ' : '') + msg); },
  ready(layer) { forgetSpecs(); if (booted && comp.sel === layer.id) buildInspector(); },
  trigger() {},
  preset(layer, name) { if (insp && inspFor === layer.id.replace('~', '')) insp.applyPreset(name); },
  refresh(layer) { if (insp && inspFor === layer.id.replace('~', '')) insp.refresh(); },
  // a video layer hands its sound to Signals: it plays with the clock and gives the hits
  useSound(file) {
    comp.io.snd = 'file'; comp.io.sndName = file.name; save(); say('Taking the sound of ' + file.name + '…');
    sound.loadFile(file, 'snd:' + comp.id).then(() => { drawLeft(); say('Its sound now plays with the clock (Signals › Sound).'); }).catch(() => say('That file has no sound this browser can read.'));
  },
});
engine.sync(comp);

/* ------------------------------------------------------------------ signals: MIDI, a .mid file, sound, and what they move -- */
let mod = null;
const emit = (ev) => { if (mod) mod.emit(ev); };
const midi = createMidi(emit);
const sound = createSound();
const filePlayer = createFilePlayer(emit);
const ableton = createAbleton(emit);                                // its tracks by name, through the add-on in studio/ableton
mod = createMod({ engine, clock, midi, sound });
const live = createLive({ clock, engine, comp: () => comp });       // scenes (timeline.js shows them, live-ui.js)
mod.live = live; mod.ableton = ableton;
mod.listeners.add((ev) => { if (ev.type === 'note' && ev.on && !onTrack(ev) && !rendering && tl) tl.launchNote(ev); });
mod.spec = (id, k) => specOf(ctx, id, k);
mod.actions = (id) => { const i = engine.layerInst(id); return (i && i.actions) || []; };
midi.onstart = () => clock.seekBeats(0);
// the kit's LFO editor can follow the sound (Follows: Sound) and show kicks on the knobs
// hits() = how many hits of each band so far: Threshold's "on a kick / snare / hi-hat" choices (scan lines, laser flashes,
// portals, strobe waves, size changes) count them, as on the gallery's Sound tab
const HITS = { kick: 0, snare: 0, hat: 0, loud: 0 }, FORCE = {};
C.sound = { get name() { return comp.io.sndName || ''; }, has: () => sound.mode === 'file' && !!sound.buffer, time: () => clock.t, playing: () => clock.playing,
  on: () => sound.mode === 'input' || (sound.mode === 'file' && !!sound.buffer), level: (b) => sound.levels[b === 'level' ? 'all' : b] || 0, hits: () => ({ ...HITS }),
  // for layers that hear the sound themselves: the opened file, the live input's ears (an analyser), a file's hits all at once
  buffer: () => (sound.mode === 'file' ? sound.buffer : null), ears: () => (sound.mode === 'input' ? sound.ears : null), all: (band) => sound.allHits(band),
  // how loud a band is at a second of the file (live input: now), and how strong each band's last hit was
  at: (b, t) => { const v = sound.levelAt(['bass', 'mid', 'high', 'level'].indexOf(b), t); return v == null ? C.sound.level(b) : v; }, strength: (band) => FORCE[band] || 0 };
mod.listeners.add((ev) => { if (ev.type === 'hit' && ev.band in HITS) { HITS[ev.band]++; FORCE[ev.band] = ev.strength; } });
mod.listeners.add((ev) => { const id = evId(ev); if (id && id !== 'beat' && id !== 'bar' && insp) insp.trigger(id, ev.type === 'hit' ? ev.strength : ev.type === 'note' ? ev.vel : 1); });
midi.onseek = (b) => clock.seekBeats(b);
// Ableton's clock arrives: follow it (the switch is in Signals › Clock › Tempo from)
midi.onclock = () => {
  if (comp.io.follow === 'midi') return;
  comp.io.follow = 'midi'; save();
  if (LP) LP.set('io_follow', 'midi', true);
  say('Ableton\'s clock is coming in: the studio follows its tempo and play now.');
};

ableton.onseek = (b) => { if (clock.sync === ableton.sync) clock.seekBeats(b); };
ableton.onlead = () => {
  if (comp.io.follow === 'live' || (comp.io.follow === 'midi' && midi.sync.running)) return;
  comp.io.follow = 'live'; save(); if (LP) LP.set('io_follow', 'live', true);
  say('The studio follows Ableton\'s tempo and play now (Signals › Clock).');
};

function say(text) { busyEl.textContent = text; busyEl.classList.add('show'); clearTimeout(say.t); say.t = setTimeout(() => busyEl.classList.remove('show'), 2600); }

/* everything signals.js needs from here */
const ctx = {
  get comp() { return comp; }, engine, clock, midi, sound, filePlayer, ableton, parseMidi, save, say, emit,
  get inspFor() { return inspFor; },
  get insp() { return insp; }, get LP() { return LP; },
  rebuild: () => buildInspector(),
  valueNow(id, k) { const l = findLayer(comp, id); if (l) return valsNow(l)[k]; const f = findFx(comp, id); return f ? fxNow(f.owner, f.fx).values[k] : undefined; }, get fxName() { return fxName; }, LAYERS, EFFECTS, findLayer, findFx,
};

/* ------------------------------------------------------------------ the left panel: layers and file --------------------- */
/* ------------------------------------------------------------------ looks: a layer's presets on the timeline ------------- */
/* a value of a layer (or of one of its effects) in the look being worked on, else the layer's own.
   lookHere = the look under the playhead. lookNow = the look the inspector shows and changes: the same one while the piece stands still; while it plays, the
   look it was on (held), or a change meant for one look would land in whichever comes past. A click on the timeline (seek) lets go of it. In Live: what plays */
let held = null;                                                              // { layer, look } ids
const viewOf = (L) => (live.on && L.id && L.kind ? live.view(L) : L);          // in Live: with the looks its scenes have launched
const lookHere = (L) => { const V = viewOf(L); return hasLooks(V) ? V.looks[lookAt(V, clock.beats)] : null; };
const lookNow = (L) => (held && clock.playing && !live.on && hasLooks(L) && held.layer === L.id && L.looks.find((x) => x.id === held.look)) || lookHere(L);
const valsNow = (L) => { const bl = lookNow(L); return bl ? lookValues(L, bl) : L.values; };
const fxNow = (L, f) => { const bl = L && L.id && lookNow(L); return bl ? lookFx(L, bl, f) : f; };
function setVal(L, k, v) {
  const bl = lookNow(L);
  if (bl) { setLookValue(bl, k, v); if (bl === lookHere(L)) engine.poke(L.id, k, v); tl.redraw(); lookBar(); }
  else { L.values[k] = v; engine.poke(L.id, k, v); engine.changed(L.id, k, v); }
  if (insp && inspFor === L.id && insp.get(k) !== v) insp.set(k, v, true);
  save();
}
/* the looks saved in this browser: { id, kind, name, values, fx: [{ kind, on, values }] } */
const LIB = 'studio-looks';
const lib = () => { try { return JSON.parse(localStorage.getItem(LIB) || '[]'); } catch (e) { return []; } };
const libPut = (l) => { try { localStorage.setItem(LIB, JSON.stringify(l)); } catch (e) { say('This browser has no room to save the look.'); } };
const libOf = (kind) => lib().filter((x) => x.kind === kind);
/* the keys a preset sets on a layer: its kind's own, without the ones presets leave alone */
function presetBase(L) {
  const inst = engine.layerInst(L.id); if (!inst) return null;
  const d = defaultsOf(inst.tabs); (inst.keep || []).forEach((k) => delete d[k]); return d;
}
function saveLook(L, name, bl) {
  const b = presetBase(L); if (!b) return null;
  const at = bl || lookNow(L), v = at ? lookValues(L, at) : L.values, vals = {};
  for (const k in b) if (k in v) vals[k] = v[k];
  const fx = L.fx.map((f) => { const x = at ? lookFx(L, at, f) : f; return { kind: f.kind, on: x.on, values: JSON.parse(JSON.stringify(x.values)) }; });
  const all = lib(), old = all.find((x) => x.kind === L.kind && x.name === name);
  const o = { id: old ? old.id : 'u' + Date.now().toString(36), kind: L.kind, name, values: vals, fx };
  if (old) all[all.indexOf(old)] = o; else all.push(o);
  libPut(all);
  if (at) { at.name = name; at.src = 'u:' + o.id; delete at.edited; tl.redraw(); lookBar(); save(); }
  return o;
}
const looksFor = (L) => { const inst = engine.layerInst(L.id); return { built: ((inst && inst.presets) || []).map((p) => ['p:' + p.name, p.name]), yours: libOf(L.kind).map((u) => ['u:' + u.id, u.name]) }; };
/* what a preset or a saved look sets: { name, src, values, fx } (an effect the layer hasn't got yet is added, off in its other looks) */
function lookPart(L, src) {
  if (!src) return { name: 'Look ' + ((L.looks || [0]).length + 1) };
  const b = presetBase(L); if (!b) { say('The layer is still starting.'); return null; }
  const id = src.slice(2);
  if (src[0] === 'p') { const p = engine.layerInst(L.id).presets.find((x) => x.name === id); if (!p) return null;
    const v = Object.assign(b, p.values), i = engine.layerInst(L.id); (i.keep || []).forEach((k) => delete v[k]);
    return { name: p.name, src, values: Object.assign(v, i.also && i.also(p.name)) }; }              // (also: what else belongs to that preset, as the place it was made for)
  const u = lib().find((x) => x.id === id); if (!u) return null;
  return { name: u.name, src, values: Object.assign(b, u.values), fx: L.lookFx === false ? null : fxPart(L, u) };
}
function fxPart(L, u) {
  if (!hasLooks(L) && !live.on) addLook(comp, L, L.in || 0, { name: 'Start' });      // the other looks keep the effects as they are
  const out = {}, left = L.fx.slice();
  (u.fx || []).forEach((x) => {
    if (!EFFECTS[x.kind]) return;
    let f = left.find((q) => q.kind === x.kind);
    if (f) left.splice(left.indexOf(f), 1);
    else { f = newFx(comp, x.kind, x.values); f.on = false; L.fx.push(f); (L.looks || []).concat(live.cellsOf(L)).forEach((bl) => { (bl.fx = bl.fx || {})[f.id] = { on: false, values: {} }; }); }
    out[f.id] = { on: x.on, values: JSON.parse(JSON.stringify(x.values)) };
  });
  left.forEach((f) => { out[f.id] = { on: false, values: {} }; });
  engine.sync(comp);
  return out;
}
/* the line under the inspector's title: which look is being changed */
let lookEl = null, lookKey = '', lookSeen = true;
function lookBar() {
  const L = inspFor && inspFor !== 'comp' ? findLayer(comp, inspFor) : null, bl = L && lookNow(L);
  if (!insp || !bl) { if (lookEl) { lookEl.remove(); lookEl = null; } return; }
  if (!lookEl || !insp.element.contains(lookEl)) {
    lookEl = document.createElement('div'); lookEl.className = 'st-look';
    lookEl.innerHTML = '<span class="st-look-n"></span><button type="button" title="Save these settings back into the saved look">Update</button>';
    lookEl.querySelector('button').onclick = () => { const X = findLayer(comp, inspFor), y = X && lookNow(X); if (y) saveLook(X, y.name, y); };
    const head = insp.element.querySelector('.ctl-head'); if (!head) return; head.after(lookEl);
  }
  const mine = bl.src && bl.src[0] === 'u' && lib().some((x) => x.id === bl.src.slice(2));
  lookEl.querySelector('.st-look-n').textContent = (live.on ? (live.scene ? (live.sceneOf(live.scene) || {}).name : 'Live') + ': ' : 'Look: ') + (bl.off ? 'off' : bl.name) + (bl.edited ? ' (changed)' : '') + (bl === lookHere(L) ? '' : ' · not on screen now');
  lookEl.querySelector('button').hidden = !(mine && bl.edited);
}
/* the inspector shows the look being worked on (lookNow): when that becomes another one, its controls take that look's values */
function followLooks() {
  const L = insp && inspFor !== 'comp' ? findLayer(comp, inspFor) : null, bl = L && lookNow(L), key = bl ? bl.id : '', seen = !bl || bl === lookHere(L);
  held = bl && !live.on ? { layer: L.id, look: bl.id } : null;
  if (seen !== lookSeen) { lookSeen = seen; lookBar(); }
  if (key === lookKey) return;
  const was = lookKey; lookKey = key; if (!bl && !was) return;
  lookBar(); if (L) fillLook(L);
}
function fillLook(L) {
  const v = valsNow(L);
  for (const k in v) if (insp.get(k) !== undefined && insp.get(k) !== v[k]) insp.set(k, v[k], true);
  L.fx.forEach((f) => { const x = fxNow(L, f).values; for (const k in x) { const p = f.id + '.' + k; if (insp.get(p) !== undefined && insp.get(p) !== x[k]) insp.set(p, x[k], true); } insp.set('p_' + f.id + '_m', fxNow(L, f).on ? playHost.view(f).m : 'off', true); });
  insp.refresh();
}
/* the inspector's buttons act on the instance that is on screen now (looks swap two), and what they set is meant */
function liveButtons(id, tabs) {
  return tabs.map((t, ti) => Object.assign({}, t, { groups: (t.groups || []).map((g, gi) => !g.rows ? g : Object.assign({}, g, { rows: g.rows.map((r, ri) => !r || r.type !== 'buttons' ? r :
    Object.assign({}, r, { buttons: r.buttons.map((b, bi) => Object.assign({}, b, { onClick: (...a) => {
      const inst = engine.layerInst(id); let fn = b.onClick; try { fn = inst.tabs[ti].groups[gi].rows[ri].buttons[bi].onClick; } catch (e) {}
      engine.byHand = true; try { fn(...a); } finally { engine.byHand = false; }
    } })) })) })) }));
}

const compOpts = () => { const l = store.list(); return l.length ? l.map((x) => [x.id, x.name || 'Untitled']) : [['', 'Nothing saved yet']]; };

/* the gallery: experiments, building blocks and effects to add (library.js) */
const library = createLibrary({
  LAYERS, EFFECTS, FX_GROUPS, tl: () => tl,
  target: () => { const L = comp.sel !== 'comp' && findLayer(comp, comp.sel); return L ? 'just above ' + L.name : 'on top'; },
  overPicture: (x, y) => { const R = stageRect(); return x >= R.x && x <= R.x + R.w && y >= R.y && y <= R.y + R.h; },
  pickAt: (x, y) => { const R = stageRect(), id = engine.pick(comp, (x - R.x) / R.w, (y - R.y) / R.h); return id && findLayer(comp, id); },
  addLayer: (kind, p) => addLayer(kind, p),
  // an effect becomes a layer of its own (an Effects layer named after it), unless it is dropped on a layer
  addFx(kind, p) {
    const on = p && p.on;
    if (on) { if (comp.sel !== on.id) select(on.id); }
    else addLayer('adjust', p ? { index: p.index, at: p.layerAt } : null, EFFECTS[kind].name);
    const L = comp.sel !== 'comp' && findLayer(comp, comp.sel);
    fxAct(L || comp.master, 'add', kind);
    say(EFFECTS[kind].name + (on ? ' is on ' + L.name + ' now.' : !L ? ' is on the whole picture now.' : ' is a layer of its own now. It works on everything under it.'));
  },
});
/* + Layer: the gallery's layers, opened when it is not on show */
function showGallery() {
  if (innerWidth < 820) return false;
  if (!LP.isOpen()) { const b = LP.element.querySelector('.ctl-hide'); if (b) b.click(); }
  LP.showTab('gallery');
  const g = LP.element.querySelector('.lib'); if (g) { g.classList.remove('lib-wink'); void g.offsetWidth; g.classList.add('lib-wink'); }
  return true;
}

const LP = C.createPanel({
  title: 'Studio', side: 'left', presets: false, lfo: false, scenes: false, storageKey: 'studio-left', start: 'open', keys: false, foot: false,
  railNames: { gallery: 'Gallery', file: 'File', signals: 'Signals', render: 'Render' }, railIcons: { gallery: I.gallery, file: I.file, signals: I.signals, render: I.render },
  tabs: [
    ...library.tabs,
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
    renderTab(),
  ],
  onChange(k, v) {
    if (ctx.onLeft && ctx.onLeft(k, v)) return;
    if (renderChange(k, v)) return;
    if (k === 'st_name') { comp.name = v || 'Untitled'; save(); setTimeout(drawLeft, 450); }
    else if (k === 'st_comps') { if (v && v !== comp.id) openComp(store.load(v)); }
  },
});

function drawLeft() {
  drawRender();
  LP.options('st_comps', compOpts()); LP.set('st_comps', comp.id, true);
  LP.set('st_name', comp.name, true);
}

/* place (from the gallery): index in the stack, at = the beat its clip starts */
function addLayer(kind, place, name) {
  const n = comp.layers.filter((l) => (name ? l.name.replace(/ \d+$/, '') === name : l.kind === kind)).length;
  const l = newLayer(comp, kind, (name || LAYERS[kind].name) + (n ? ' ' + (n + 1) : ''));
  // some kinds come with the effects that make their look (Light Leaks: smear, prism, glow, grain)
  if (LAYERS[kind].startFx) (LAYERS[kind].startFx(l.values) || []).forEach(([k, v]) => { if (EFFECTS[k]) l.fx.push(newFx(comp, k, v)); });
  // a new layer goes above the one selected (or on top)
  const i = comp.layers.findIndex((x) => x.id === comp.sel);
  comp.layers.splice(place ? Math.min(place.index, comp.layers.length) : i >= 0 ? i + 1 : comp.layers.length, 0, l);
  if (place && place.at > 0 && !live.on) l.in = place.at;
  // added while a scene plays: it belongs to that scene
  if (live.on && live.scene) { comp.scenes.forEach((s) => { s.cells[l.id] = { off: s.id !== live.scene, name: l.name, values: {}, fx: {}, play: {} }; }); live.relink(); }
  engine.sync(comp); select(l.id); save();
}

/* a video or a picture dropped anywhere becomes a layer (on a video layer that is selected and still empty: its file) */
addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
addEventListener('drop', (e) => {
  const cloud = e.dataTransfer && [...e.dataTransfer.files].find((x) => /\.(ply|spz)$/i.test(x.name));       // a splat or point cloud: Splat Tide
  if (cloud) { e.preventDefault(); let L = findLayer(comp, comp.sel); if (!L || L.kind !== 'splat') { addLayer('splat'); L = findLayer(comp, comp.sel); } const i = engine.layerInst(L.id); if (i) i.open(cloud); return; }
  const face = e.dataTransfer && [...e.dataTransfer.files].find(isFont);       // a typeface: for the Captions that are selected, and kept for all
  if (face) {
    e.preventDefault(); const o = findLayer(comp, comp.sel) || comp.master, x = o.fx.find((q) => q.kind === 'captions');
    addFont(face).then((id) => { if (x && insp) { insp.set(x.id + '.font', 'own:' + id); buildInspector(); } say(x ? 'Your typeface is in the captions.' : 'Typeface added. Pick it in Captions, under Type.'); }, () => say('That file could not be opened as a typeface.')); return;
  }
  const f = e.dataTransfer && [...e.dataTransfer.files].find((x) => /^(video|image)\//.test(x.type)); if (!f) return;
  e.preventDefault();
  let L = findLayer(comp, comp.sel); if (!L || L.kind !== 'video' || valsNow(L).file) { addLayer('video'); L = findLayer(comp, comp.sel); }
  const i = engine.layerInst(L.id); if (i) i.open(f);
});

function layerAct(a, id, dragging) {
  const i = comp.layers.findIndex((l) => l.id === id); if (i < 0) return;
  const L = comp.layers[i];
  if (a === 'vis') { if (live.on) live.setOff(L, !live.now(L).off); else L.on = !L.on; }
  else if (a === 'up' && i < comp.layers.length - 1) comp.layers.splice(i, 2, comp.layers[i + 1], L);
  else if (a === 'down' && i > 0) comp.layers.splice(i - 1, 2, L, comp.layers[i - 1]);
  else if (a === 'dup' && !comp.keys) comp.keys = {};
  if (a === 'dup') {
    const c = JSON.parse(JSON.stringify(L)), d = newLayer(comp, L.kind, L.name + ' copy', c.values);
    d.on = L.on; if (L.cv) d.cv = c.cv; if (L.fxk) d.fxk = L.fxk; d.fx = c.fx.map((f) => { const x = newFx(comp, f.kind, f.values); x.on = f.on; if (f.play) x.play = f.play; return x; });
    if (c.looks) { d.looks = c.looks; d.looks.forEach((bl) => { comp.n++; bl.id = 'k' + comp.n; const fx = {}; c.fx.forEach((f, j) => { if (bl.fx && bl.fx[f.id]) fx[d.fx[j].id] = bl.fx[f.id]; }); bl.fx = fx; }); }
    if (c.lookFx === false) d.lookFx = false;
    (comp.scenes || []).forEach((s) => { const q = s.cells[L.id]; if (!q) return; const x = s.cells[d.id] = JSON.parse(JSON.stringify(q)); ['fx', 'play'].forEach((n) => { const o = {}; c.fx.forEach((f, j) => { if (x[n] && x[n][f.id]) o[d.fx[j].id] = x[n][f.id]; }); x[n] = o; }); });
    comp.layers.splice(i + 1, 0, d); comp.sel = d.id;
  } else if (a === 'del') {
    comp.layers.splice(i, 1);
    if (comp.sel === id) comp.sel = (comp.layers[Math.min(i, comp.layers.length - 1)] || { id: 'comp' }).id;
  }
  if (a === 'del') {
    (comp.scenes || []).forEach((s) => { delete s.cells[id]; });
    if (comp.keys) { delete comp.keys[id]; L.fx.forEach((f) => delete comp.keys[f.id]); }
    if (comp.kloop) { delete comp.kloop[id]; L.fx.forEach((f) => delete comp.kloop[f.id]); }
    if (comp.trans) { comp.trans = comp.trans.filter((t) => t.b !== id); comp.trans.forEach((t) => { if (t.a === id) t.a = null; }); }
  }
  if (a === 'dup' && comp.keys) {
    const d = comp.layers[i + 1];
    const cp = (from, to) => { if (comp.keys[from]) comp.keys[to] = JSON.parse(JSON.stringify(comp.keys[from])); };
    cp(L.id, d.id); L.fx.forEach((f, j) => cp(f.id, d.fx[j].id));
    const cl = (from, to) => { if (comp.kloop && comp.kloop[from]) comp.kloop[to] = JSON.parse(JSON.stringify(comp.kloop[from])); };
    cl(L.id, d.id); L.fx.forEach((f, j) => cl(f.id, d.fx[j].id));
    if (L.in != null) d.in = L.in; if (L.out != null) d.out = L.out;
  }
  engine.sync(comp); if (!dragging) save();
  if (a === 'dup' || a === 'del') buildInspector();
}

/* cut a layer in two at beat b: the second part is a copy above it (its keys, loops and effects with it), so a transition can
   go between the two parts */
function splitLayer(id, b) {
  const i = comp.layers.findIndex((l) => l.id === id); if (i < 0) return;
  const L = comp.layers[i], a0 = L.in || 0, end = L.out == null ? null : L.out;
  if (!(b > a0 + 1e-6 && (end == null ? b < (comp.len || 64) - 1e-6 : b < end - 1e-6))) { say('Split inside the clip.'); return; }
  layerAct('dup', id);
  const d = comp.layers[i + 1];
  d.name = L.name + ' (2)'; d.in = b; d.out = end; L.out = b;
  (comp.trans || []).forEach((t) => { if (t.a === L.id) t.a = d.id; });
  if (hasLooks(L)) {                                 // each part keeps the looks that show in it
    d.looks.splice(0, lookAt(d, b)); delete d.looks[0].way; d.looks[0].b = b;
    L.looks = L.looks.filter((x, j) => !j || x.b < b - 1e-6);
  }
  engine.sync(comp); save(); buildInspector(); tl.redraw();
}

function openComp(c) {
  if (!c) return;
  if (live.on) setLive(false);
  if (canvasTool) canvasTool.set(false);
  comp = c; clock.tempo = comp.tempo || 120;
  ioDefaults(comp); mod.reset(); filePlayer.reset(); forgetSpecs();
  engine.sync(comp); drawLeft(); buildInspector(); store.save(comp);
  clock.seekBeats(0); tl.fit(); tl.redraw();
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
  if (id !== comp.sel && ctx.tl) ctx.tl.closePops();
  comp.sel = id;
  buildInspector(); library.refresh(); save();
}

const fxName = (owner, fx) => {
  const same = owner.fx.filter((f) => f.kind === fx.kind), n = same.indexOf(fx);
  return EFFECTS[fx.kind] ? EFFECTS[fx.kind].name + (same.length > 1 ? ' ' + (n + 1) : '') : fx.kind;
};
/* what the layers under an effect offer the Tracker to follow: its own layer's, or for an Effects layer and the whole picture, everyone's */
function thingsIn(owner) {
  const own = comp.layers.includes(owner) && !(LAYERS[owner.kind] || {}).adjust, seen = new Map();
  (own ? [owner] : comp.layers).forEach((L) => { const i = engine.layerInst(L.id); ((i && i.track) || []).forEach((t) => { if (!seen.has(t.id)) seen.set(t.id, t); }); });
  return [...seen.values()];
}
/* an effect's rows, its keys made its own (f3.amt), its `when` reading its own values */
function fxTab(owner, fx) {
  const kind = EFFECTS[fx.kind]; if (!kind) return null;
  const rows = kind.rows.map((r) => {
    if (r.own) return { type: 'custom', build: (d) => r.own(d, { get: (k) => fxNow(owner, fx).values[k], set: (k, v) => insp.set(fx.id + '.' + k, v), say }) };      // a row the effect builds itself
    const o = Object.assign({}, r);
    if (r.k) o.k = fx.id + '.' + r.k;
    if (r.things) { const t = thingsIn(owner); o.options = t.map((x) => [x.id, x.name]).concat(r.options); o.tip = t.map((x) => x.name + ': ' + x.tip).concat(r.tip || []).join(' '); }
    if (r.colors) o.colors = r.colors.map((c) => Object.assign({}, c, { k: fx.id + '.' + c.k }));
    if (r.when) o.when = () => r.when(Object.assign({ }, fxNow(owner, fx).values, { __play: playOf(fx).m }));
    return o;
  });
  return { id: 'fx-' + fx.id, name: fxName(owner, fx), groups: [{ name: fxName(owner, fx), flat: true, rows: onlyRow(owner, fx).concat(kind.presets ? [startRow(fx, kind)] : []).concat(playRows(fx, Object.assign({ kind, isOn: () => fxNow(owner, fx).on }, playHost)), rows) }] };
}
/* beside Captions in the same list: does this effect work on the whole picture, or on the captions alone (engine.js runFx)? */
const besideInk = (owner, fx) => (EFFECTS[fx.kind].apart ? null : owner.fx.find((f) => f !== fx && EFFECTS[f.kind] && EFFECTS[f.kind].apart));
function onlyRow(owner, fx) {
  const c = besideInk(owner, fx); if (!c) return [];
  const name = EFFECTS[c.kind].name;
  return [{ k: fx.id + '._only', type: 'chips', seg: true, label: 'Works on', value: 'all', lfo: false, options: [['all', 'Whole picture'], ['ink', name + ' only']],
    tip: name + ' only: the type, lines and marks. The picture under them stays as it is, and nothing happens while no captions show.' }];
}
/* an effect with looks of its own (Time Blocks): a picker that sets its controls to one of them */
function startRow(fx, kind) {
  return { type: 'custom', build(d) {
    d.className = 'st-pick';
    const lab = document.createElement('span'); lab.textContent = 'Start from';
    const sel = document.createElement('select'); sel.setAttribute('aria-label', 'Start from a ready-made look');
    [{ name: '' }].concat(kind.presets).forEach((p) => { const o = document.createElement('option'); o.value = p.name; o.textContent = p.name || 'Choose…'; if (p.desc) o.title = p.desc; sel.appendChild(o); });
    sel.addEventListener('change', () => {
      const p = kind.presets.find((x) => x.name === sel.value); sel.value = ''; if (!p || !insp) return;
      const v = Object.assign(defaultsOf(kind.rows), p.values);
      for (const k in v) if (!(kind.keep || []).includes(k)) insp.set(fx.id + '.' + k, v[k]);
    });
    d.append(lab, sel);
  } };
}
/* what an effect's Plays rows (steps.js) need of the studio */
const playHost = {
  clock,
  say: (t) => say(t),
  redraw: () => tl.redraw(),
  setOn(fx, on) {
    const o = findFx(comp, fx.id).owner; if (fxNow(o, fx).on === on) return;
    if (lookNow(o) && o.lookFx !== false) setLookFx(lookNow(o), fx, null, on); else fx.on = on;
    if (insp) insp.set('_fxlist', '', true);
  },
  changed() { save(); tl.redraw(); if (insp) insp.refresh(); },
  // how an effect plays now: as the timeline has it, or (Live) as the scene has it
  live: () => live.on,
  view(fx) { if (!live.on || comp.master.fx.includes(fx)) return playOf(fx); const q = live.playNow(fx); return Object.assign({}, playOf(fx), { m: q.m, place: [{ b: Math.max(0, Math.floor(q.b / 4 + 1e-6) * 4), p: q.p }] }); },
  setMode(fx, m) { const p = ensurePlay(fx); if (live.on && !comp.master.fx.includes(fx)) live.setPlay(fx, { m, p: live.playNow(fx).p || p.pats[0].id }); else p.m = m; },
  playPat(fx, id) { if (live.on && !comp.master.fx.includes(fx)) live.setPlay(fx, { p: id }); else placePat(ensurePlay(fx), Math.floor(clock.beats / 4 + 1e-6) * 4, id); },
  patGone(fx, id) { (comp.scenes || []).forEach((s) => { for (const l in s.cells) { const q = (s.cells[l].play || {})[fx.id]; if (q && q.p === id) q.p = fx.play.pats[0].id; } }); },
  learnNote: (fn) => learnNote(ctx, fn),
  pitches: (name) => ableton.pitches(name),
  tracks: () => ableton.tracks.map((t) => t.name), firstTrack: (want) => firstTrack(ctx, want),
};
const playSet = (k, v) => playChange(k, v, (id) => (findFx(comp, id) || {}).fx, playHost);
/* the values those rows show */
const playVals = (owner, f) => { const p = playOf(f), o = {}; ['every', 'lv', 'vel', 'slen', 'stay', 'in', 'out', 'burst', 'chance'].forEach((k) => { o['p_' + f.id + '_' + k] = k === 'every' || k === 'lv' ? String(p[k]) : p[k]; }); o['p_' + f.id + '_m'] = fxNow(owner, f).on ? playHost.view(f).m : 'off'; return o; };
function fxGroup(owner) {
  return { name: 'Effects', open: true, rows: [
    { k: '_fxlist', type: 'chips', list: true, label: 'Effects', value: '', lfo: false,
      options: owner.fx.length ? owner.fx.map((f) => [f.id, fxName(owner, f) + (fxNow(owner, f).on ? '' : ' (off)')]) : [['', 'No effects yet']],
      actions: [
        { label: 'On or off', icon: I.eye, run: (id) => fxAct(owner, 'vis', id) },
        { label: 'Move up', icon: I.up, run: (id) => fxAct(owner, 'up', id) },
        { label: 'Move down', icon: I.down, run: (id) => fxAct(owner, 'down', id) },
        { label: 'Remove', icon: I.del, run: (id) => fxAct(owner, 'del', id) },
      ] },
    addFxRow(owner),
  ] };
}
/* Add effect: a picker of every effect, sorted by what it does (a kit 'custom' row holding a select, as signals.js does) */
function addFxRow(owner) {
  return { type: 'custom', build(d) {
    d.className = 'st-pick';
    const lab = document.createElement('span'); lab.textContent = 'Add effect';
    const sel = document.createElement('select'); sel.setAttribute('aria-label', 'Add effect');
    const o0 = document.createElement('option'); o0.value = ''; o0.textContent = 'Choose…'; sel.appendChild(o0);
    FX_GROUPS.forEach((g) => {
      const ks = Object.keys(EFFECTS).filter((k) => (EFFECTS[k].group || 'Light') === g); if (!ks.length) return;
      const og = document.createElement('optgroup'); og.label = g;
      ks.forEach((k) => { const o = document.createElement('option'); o.value = k; o.textContent = EFFECTS[k].name; og.appendChild(o); });
      sel.appendChild(og);
    });
    sel.addEventListener('change', () => { const k = sel.value; sel.value = ''; if (k) fxAct(owner, 'add', k); });
    d.append(lab, sel);
  } };
}
function fxAct(owner, a, id) {
  const i = owner.fx.findIndex((f) => f.id === id);
  if (a === 'add') { const f = newFx(comp, id); if (EFFECTS[id].play) ensurePlay(f, EFFECTS[id].play); owner.fx.push(f);
    if ((LAYERS[owner.kind] || {}).adjust && EFFECTS[id].group !== 'Graphics' && besideInk(owner, f)) f.values._only = 'ink';      // on a Captions layer it is meant for the captions
    engine.sync(comp); lastTab[comp.sel] = 'fx-' + f.id; }
  else if (i < 0) return;
  else if (a === 'vis') { const f = owner.fx[i]; if (lookNow(owner) && owner.lookFx !== false) setLookFx(lookNow(owner), f, null, !fxNow(owner, f).on); else f.on = !f.on; }
  else if (a === 'up' && i > 0) owner.fx.splice(i - 1, 2, owner.fx[i], owner.fx[i - 1]);
  else if (a === 'down' && i < owner.fx.length - 1) owner.fx.splice(i, 2, owner.fx[i + 1], owner.fx[i]);
  else if (a === 'del') { owner.fx.splice(i, 1); (owner.looks || []).concat(owner.id ? live.cellsOf(owner) : []).forEach((bl) => { if (bl.fx) delete bl.fx[id]; }); engine.sync(comp); }
  save(); buildInspector();
}

const ASPECTS = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1], '4:5': [4, 5], '4:3': [4, 3], '21:9': [21, 9] };
function aspectOf(c) { let best = '16:9', d = 1e9; for (const k in ASPECTS) { const e = Math.abs(ASPECTS[k][0] / ASPECTS[k][1] - c.w / c.h); if (e < d) { d = e; best = k; } } return d < 0.01 ? best : 'free'; }
/* a layer that fills the picture (type, shapes and lights have a place and a size of their own) */
const fills = (L) => !(LAYERS[L.kind] && LAYERS[L.kind].ownsTransform);
/* the picture takes a new size: every layer is fitted to it */
function resizeComp(w, h) { resizeLayers(comp, w, h, fills).forEach((L) => fillAgain(comp, L)); comp.w = w; comp.h = h; }
function setSize(aspect, res) {
  const a = ASPECTS[aspect] || [comp.w, comp.h], s = +res || 1080;
  if (a[0] >= a[1]) resizeComp(Math.round(s * a[0] / a[1] / 2) * 2, s); else resizeComp(s, Math.round(s * a[1] / a[0] / 2) * 2);
}

const shortcuts = {};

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
  const shut = !!insp && !insp.isOpen();             // closed by the person: it stays closed
  if (insp) { insp.destroy(); insp = null; }
  const sel = comp.sel, L = sel === 'comp' ? null : findLayer(comp, sel);
  let tabs, values = {}, title, presets = null, keep = [], onChange, onPreset = null;
  if (!L) {
    comp.sel = 'comp';
    title = 'Composition';
    tabs = [{ id: 'comp', name: 'Composition', groups: [
      { name: 'Picture', open: true, rows: [
        { k: 'c_aspect', type: 'chips', shapes: true, label: 'Shape', value: '16:9', options: Object.keys(ASPECTS).map((k) => [k, k]).concat([['free', 'Own']]) },
        { k: 'c_res', type: 'chips', seg: true, label: 'Export size', value: '1080', tip: 'The pixels of the exported video, on its shorter side. On screen the picture is only fitted into the room between the panels.', options: [['720', '720p'], ['1080', '1080p'], ['1440', '1440p'], ['2160', '4K']] },
        { type: 'buttons', buttons: [{ label: 'Resize or crop on the picture', onClick: () => canvasTool.set(true) }] },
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
    comp.master.fx.forEach((f) => { for (const k in f.values) values[f.id + '.' + k] = f.values[k]; Object.assign(values, playVals(comp.master, f)); });
    Object.assign(values, mtc.values);
    onChange = (k, v) => {
      if (mtc.change(k, v) || playSet(k, v)) return;
      if (k === '_fxlist') { if (v) insp.showTab('fx-' + v); return; }
      if (fxSet(k, v)) return;
      if (k === 'c_aspect' || k === 'c_res') {
        const was = k === 'c_aspect' ? aspectOf(comp) : String(Math.min(comp.w, comp.h)); if (v === was) return;      // (opening the panel changes nothing)
        if (v === 'free') { insp.set(k, was, true); canvasTool.set(true); return; }                                     // a shape of your own is drawn on the picture
        setSize(k === 'c_aspect' ? v : aspectOf(comp), k === 'c_res' ? v : Math.min(comp.w, comp.h)); insp.status(comp.w + ' × ' + comp.h); drawRender();
      }
      else if (k === 'c_bg') comp.bg = v;
      else if (k === 'c_tempo') { comp.tempo = v; clock.tempo = v; }
      else if (k === 'c_preview') comp.preview = v;
      save();
    };
  } else {
    const rec = engine.layerState(L.id), inst = rec && rec.inst;
    title = L.name;
    const adj = !!(LAYERS[L.kind] && LAYERS[L.kind].adjust);
    const layerTab = { id: 'layer', name: 'Layer', groups: [
      { name: 'Name', flat: true, rows: [{ k: '_name', type: 'text', title: true, value: L.name, placeholder: 'Layer name', maxLength: 60 }].concat(adj ? [
        { type: 'note', text: 'Its effects work on every layer under it, while its clip runs on the timeline. Layers above it stay clean.' }] : []) },
      adj ? null : { name: 'Place', open: true, rows: [
        { k: '_x', label: 'Across', min: -50, max: 150, step: 0.1, neutral: false, value: 50, format: (v) => v.toFixed(1) + '%', tip: 'Where the layer\'s middle is, from the left edge (0%) to the right (100%).' },
        { k: '_y', label: 'Down', min: -50, max: 150, step: 0.1, neutral: false, value: 50, format: (v) => v.toFixed(1) + '%', tip: 'From the top (0%) to the bottom (100%).' },
        { k: '_scale', label: 'Size', min: 0.05, max: 6, step: 0.01, value: 1, format: (v) => Math.round(v * 100) + '%' },
        { k: '_rot', label: 'Turn', min: -360, max: 360, step: 0.5, value: 0, format: (v) => v.toFixed(1) + '°' },
      ].concat(L.cv ? [{ type: 'note', text: 'Cropped: part of it lies outside the picture.' }, { type: 'buttons', buttons: [{ label: 'Fill the picture again', onClick: () => {
        fillAgain(comp, L); if (comp.keys && comp.keys[L.id]) for (const q of ['_x', '_y', '_scale', '_rot']) delete comp.keys[L.id][q]; ctx.step = 'Fill the picture'; buildInspector(); tl.redraw(); save(); } }] }] : []) },
      { name: 'Mix', open: true, rows: [
        { k: '_op', label: 'Opacity', min: 0, max: 1, step: 0.001, value: 1, format: (v) => Math.round(v * 100) + '%' },
        { k: '_blend', type: 'chips', label: 'Blend', value: 'normal', options: BLENDS },
      ] },
      fxGroup(L),
      { name: 'Looks', open: true, rows: [
        { type: 'note', text: live.on ? 'What you change here goes into the scene that is playing.' : hasLooks(L) ? 'What you change here belongs to the look named at the top. While the piece plays it stays that one: click another look on the timeline to change that.' : 'A look is a preset at a place on the timeline. Add one where the playhead is, then pick how the layer gets there.' },
      ].concat(live.on ? [] : [
        { type: 'buttons', buttons: [{ label: '+ Look', onClick: (e) => { const r = insp.element.getBoundingClientRect(); tl.lookMenu(L.id, r.left + 20, innerHeight / 2, clock.beats); } }] },
      ]).concat(hasLooks(L) ? [{ k: '_lookfx', type: 'chips', seg: true, label: 'Effects', value: 'with', options: [['with', 'Change with the look'], ['own', 'Stay the same']], lfo: false }] : []) },
    ].filter(Boolean) };
    tabs = [layerTab];
    if (inst) { tabs = tabs.concat(liveButtons(L.id, inst.tabs || [])); presets = inst.presets || (adj ? null : []); keep = (inst.keep || []).slice(); }
    else tabs.push({ id: 'wait', name: 'Loading', groups: [{ name: 'Loading', flat: true, rows: [{ type: 'note', text: rec && rec.error ? 'This layer could not start: ' + rec.error : 'Starting the layer…' }] }] });
    tabs = tabs.concat(L.fx.map((f) => fxTab(L, f)).filter(Boolean));
    const mt = motionTabs(ctx, L);
    tabs = tabs.concat(mt.tabs);
    values = Object.assign({ _name: L.name, _lookfx: L.lookFx === false ? 'own' : 'with', _fxlist: '' }, valsNow(L), mt.values);
    L.fx.forEach((f) => { const x = fxNow(L, f).values; for (const k in x) values[f.id + '.' + k] = x[k]; Object.assign(values, playVals(L, f)); });
    // a preset is the kind's own settings: it leaves the layer's place, its effects and what moves it alone
    { const own = inst ? defaultsOf(inst.tabs) : {}; for (const k in values) if (!(k in own)) keep.push(k); }
    onChange = (k, v) => {
      if (mt.change(k, v) || playSet(k, v)) return;
      if (k === '_fxlist') { if (v) insp.showTab('fx-' + v); return; }
      if (k === '_name') { L.name = v || L.kind; drawLeft(); save(); return; }
      if (fxSet(k, v)) return;
      if (!live.on && keysOf(comp, L.id, k)) { tl.setKeyAt(L.id, k, v); engine.poke(L.id, k, v); return; }   // a keyed control: a key where the playhead is
      if (k === '_lookfx') { if (v === 'own') L.lookFx = false; else delete L.lookFx; save(); buildInspector(); return; }
      if (valsNow(L)[k] === v) return;          // only what really changed reaches the layer (opening the panel changes nothing)
      setVal(L, k, v);
    };
    onPreset = (name) => {
      if (!name) return;                          // (opening the panel loads the values the same way)
      const bl = lookNow(L), u = libOf(L.kind).find((x) => x.name === name), built = inst && (inst.presets || []).some((p) => p.name === name);
      if (bl && built && inst.also) { const a = inst.also(name) || {}; for (const k in a) if (valsNow(L)[k] !== a[k]) setVal(L, k, a[k]); }
      if (bl) { bl.name = name; bl.src = (built ? 'p:' : 'u:') + (built ? name : (u || {}).id); delete bl.edited; if (u && !built && L.lookFx !== false) setLook(bl, { name, src: bl.src, fx: fxPart(L, u) }); }
      else {
        knobsT = 0; keepKnobs(performance.now());      // (its LFOs went with the kit's preset; a look on the timeline keeps them)
        const i2 = engine.layerInst(L.id); if (i2 && i2.preset) i2.preset(name);
        if (u && !built) {                     // a saved look on a layer without a timeline of them: its effects take the place of the layer's
          const left = L.fx.slice();
          (u.fx || []).forEach((x) => { let f = left.find((q) => q.kind === x.kind); if (f) left.splice(left.indexOf(f), 1); else if (EFFECTS[x.kind]) { f = newFx(comp, x.kind, {}); L.fx.push(f); } if (f) { f.on = x.on; Object.assign(f.values, JSON.parse(JSON.stringify(x.values))); } });
          left.forEach((f) => { f.on = false; });
          engine.sync(comp);
        }
      }
      tl.redraw(); save();
      setTimeout(() => { if (inspFor === L.id) buildInspector(); }, 0);
    };
  }
  inspFor = L ? L.id : 'comp';
  tabs = inlineTabs(ctx, L, tabs, values);
  const want = lastTab[inspFor];                       // read before the new panel opens its first tab (which reports itself)
  // the kit's LFO editor on every number control (as in the gallery); its Tempo & LFOs group sits in a hidden tab
  // only controls the picture can be moved on get the LFO button (not the modulation editors' own rows, nor tempo or size)
  const canMove = (k) => { const m = /^(f\d+)\.(.+)$/.exec(k), to = m ? m[1] : L ? L.id : null; return !!(to && specOf(ctx, to, m ? m[2] : k)); };
  tabs = tabs.map((t) => Object.assign({}, t, { groups: (t.groups || []).map((g) => g.rows ? Object.assign({}, g, { rows: g.rows.map((r) => r && r.k && r.lfo !== false && !canMove(r.k) ? Object.assign({}, r, { lfo: false }) : r) }) : g) }));
  tabs = flatTabs(tabs);
  tabs = tabs.concat([{ id: 'st-lfos', name: 'LFOs', hidden: true, groups: [] }]);
  insp = C.createPanel({
    title, storageKey: null, start: shut ? 'closed' : 'open', lfo: true, lfoTab: 'st-lfos', areas: false, events: KNOB_EVENTS, scenes: false, foot: false,
    presets: presets || false, user: L ? libOf(L.kind).map((u) => ({ name: u.name, values: u.values })) : [], keep,
    onUser: (a, name) => { if (!L) return; if (a === 'save') { saveLook(L, name); say('Saved. It is in every composition\'s list of looks.'); } else libPut(lib().filter((x) => !(x.kind === L.kind && x.name === name))); },
    shortcuts, tabs, onPreset: onPreset || undefined,
    presetThumb: L && LAYERS[L.kind] ? (name) => (presets || []).some((q) => q.name === name) ? presetPic(L.kind, LAYERS[L.kind], name) : null : undefined,
    onChange: (k, v) => { if (!knobTick) onChange(k, v); },     // an LFO moving the knob on screen is not a change
    onTab: (id) => { lastTab[inspFor] = id; },
  });
  insp.load(values);
  for (const k of keep) if (k in values && insp.get(k) !== undefined && insp.get(k) !== values[k]) insp.set(k, values[k], true);      // (load leaves out what presets leave alone, such as the place, the scene or a file)
  const kn = comp.knobs[inspFor] || {};
  for (const k in kn) insp.setLfo(k, kn[k]);
  knobsSeen = JSON.stringify(insp.lfos());
  if (want) insp.showTab(want); else if (L && !(LAYERS[L.kind] && LAYERS[L.kind].adjust)) insp.showTab((tabs[1] || tabs[0]).id);   // a layer opens on its own controls
  insp.status(L ? (LAYERS[L.kind] ? LAYERS[L.kind].name : L.kind) : comp.w + ' × ' + comp.h);
  markModded(ctx); markKeyed();
  attachMenu(ctx);
  insp.element.addEventListener('pointerdown', () => { inspHeld = true; }, true);
  lookKey = L && lookNow(L) ? lookNow(L).id : ''; lookEl = null; lookBar();
  putView(view);
  requestAnimationFrame(() => { putView(view); markInline(ctx); });
}
/* no accordions in the inspector (owner, 2026-12-21): every group is flat and always open; in a tab of several groups each
   starts with its name as a section line, so everything is one scroll away and nothing hides behind a heading */
function flatTabs(tabs) {
  return tabs.map((t) => {
    if (!t || !t.groups || t.hidden) return t;
    const many = t.groups.filter((g) => !g.builtIn).length > 1;
    return Object.assign({}, t, { groups: t.groups.map((g) => {
      if (g.builtIn) return g;
      const rows = (g.rows || []).slice(), r0 = rows[0];
      if (many && g.name && !(r0 && r0.type === 'sub') && !g.flat) rows.unshift({ type: 'sub', text: g.name });
      return Object.assign({}, g, { flat: true, open: true, rows });
    }) });
  });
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
  if (!live.on && keysOf(comp, m[1], m[2])) { tl.setKeyAt(m[1], m[2], v); engine.poke(m[1], m[2], v); return true; }
  const r = findFx(comp, m[1]); if (!r || fxNow(r.owner, r.fx).values[m[2]] === v) return true;
  const bl = r.owner.lookFx !== false && r.owner !== comp.master ? lookNow(r.owner) : null;
  if (bl) { setLookFx(bl, r.fx, m[2], v); lookBar(); tl.redraw(); } else r.fx.values[m[2]] = v;
  if (!bl || bl === lookHere(r.owner)) engine.poke(m[1], m[2], v);
  save();
  return true;
}

/* ------------------------------------------------------------------ the timeline: layers, keys, markers ------------------ */
const tl = createTimeline({
  get comp() { return comp; }, clock, sound, engine, LAYERS, findLayer, findFx,
  select: (id) => select(id), addLayer: (k) => addLayer(k), layerAct: (a, id, d) => layerAct(a, id, d), save: () => save(),
  rename(id, name) { const L = findLayer(comp, id); if (!L) return; L.name = name; save(); if (inspFor === id && insp) insp.set('_name', name, true); },
  togglePlay, showGallery,
  labelOf(id, k) {
    const c = specOf(ctx, id, k), f = findFx(comp, id);
    return (f ? fxName(f.owner, f.fx) + ' · ' : '') + (c ? c.label : k);
  },
  specOf: (id, k) => specOf(ctx, id, k),
  live, setLive: (on) => setLive(on), openPicture: () => openPicture(say), say: (t) => say(t), stepName: (t) => { ctx.step = t; }, learnNote: (fn) => learnNote(ctx, fn),
  fxName: (o, f) => fxName(o, f), stepsChanged: (f) => redrawSteps(f),
  showFx(o, f) { select(o === comp.master ? 'comp' : o.id); if (insp) insp.showTab('fx-' + f.id); },
  keysChanged() { markKeyed(); },
  fxNames: (L) => L.fx.map((f) => fxName(L, f) + (f.on ? '' : ' (off)')).join(', '),
  split: (id, b) => splitLayer(id, b),
  looksFor, lookPart, saveLook,
  sought() { held = null; }, lookEdited: (L) => (inspFor === L.id ? lookNow(L) : null),
  looksChanged(L) { if (hasLooks(L)) followLooks(); if (inspFor === L.id) buildInspector(); },
  /* the names of the settings that can't glide into look i */
  hardNames(L, i) {
    const inst = engine.layerInst(L.id), names = new Map();
    (inst && inst.tabs || []).forEach((t) => (t.groups || []).forEach((g) => (g.rows || []).forEach((r) => { if (r && r.k) names.set(r.k, r.label || r.k); })));
    return [...new Set(hardKeys(L, i, inst).filter((k) => k[0] !== '_').map((k) => names.get(k) || k))];
  },
  markersChanged() { drawRender(); },
});
ctx.tl = tl;
function setLive(on) {
  if (on === live.on) return;
  if (on) live.start(); else { live.stop(); if (!clock.sync && clock.beats >= (comp.len || 64)) clock.seekBeats(0); }
  if (booted) { buildInspector(); tl.redraw(); }
}
function togglePlay() {
  if (clock.sync) { say('Ableton plays and stops the studio now (Signals › Clock › Tempo from).'); return; }
  if (!clock.playing && !live.on && clock.beats >= (comp.len || 64) - 1e-6) clock.seekBeats(0);
  clock.playing = !clock.playing;
}

/* the inspector's controls that have keys: a diamond by their name, and their value follows the playhead */
let inspHeld = false;
addEventListener('pointerup', () => { inspHeld = false; }); addEventListener('pointercancel', () => { inspHeld = false; });
function inspKeyed() {
  if (!insp) return [];
  const own = inspFor === 'comp' ? comp.master : findLayer(comp, inspFor); if (!own) return [];
  return (own === comp.master ? own.fx.flatMap((f) => Object.keys((comp.keys || {})[f.id] || {}).map((k) => ({ id: f.id, k, list: comp.keys[f.id][k] })))
    : keyedOf(comp, own)).map((x) => Object.assign(x, { pk: x.id === inspFor ? x.k : x.id + '.' + x.k }));
}
function markKeyed() {
  if (!insp) return;
  const on = new Set(live.on ? [] : inspKeyed().map((x) => x.pk));
  insp.element.querySelectorAll('[data-k]').forEach((r) => r.classList.toggle('st-keyed', on.has(r.dataset.k)));
}
function followKeys() {
  if (!insp || inspHeld || live.on) return;
  for (const x of inspKeyed()) {
    const v = valueAt(x.list, clock.beats, loopOf(comp, x.id, x.k)); if (v === undefined) continue;
    const cur = insp.get(x.pk);
    if (typeof v === 'number' ? Math.abs(cur - v) > 1e-9 : cur !== v) insp.set(x.pk, v, true);
  }
}
/* the right-click menu of a control (signals.js) gets the key items */
ctx.keyItems = (to, k, item) => {
  if (live.on) return;                               // (keyframes belong to the timeline)
  const has = tl.hasKeys(to, k), here = has && tl.keyHere(to, k);
  if (!here) item('Keyframe here', () => { tl.addKey(to, k); markKeyed(); }, 'at ' + tl.posText(clock.beats).split('  ')[0]);
  else item('Remove the keyframe here', () => { tl.removeKeyHere(to, k); markKeyed(); });
  if (has) {
    item('Previous keyframe', () => tl.prevNext(to, k, -1));
    item('Next keyframe', () => tl.prevNext(to, k, 1));
    item('Ease of this keyframe…', () => { const r = insp && insp.element.querySelector('[data-k="' + (to === inspFor ? k : to + '.' + k) + '"]'), b = r ? r.getBoundingClientRect() : { left: 300, top: 300 }; tl.editEase(to, k, b.left, b.top); });
    const lp = tl.loopOf(to, k);
    item(lp ? 'Loop: ' + (lp.m === 'pingpong' ? 'there and back' : 'round') + '…' : 'Loop its keyframes…', () => { const r = insp && insp.element.querySelector('[data-k="' + (to === inspFor ? k : to + '.' + k) + '"]'), b = r ? r.getBoundingClientRect() : { left: 300, top: 300 }; tl.loopMenu(to, k, b.left, b.top); });
    item('Remove its keyframes', () => { tl.clear(to, k); markKeyed(); });
  }
};

/* ------------------------------------------------------------------ Render (left panel) --------------------------------- */
let rendering = null, renderInfoEl = null;
function renderTab() {
  return { id: 'render', name: 'Render', groups: [
    { name: 'Video', flat: true, rows: [
      { k: 'r_range', type: 'chips', seg: true, label: 'What', value: 'all', options: [['all', 'Whole piece'], ['marks', 'Between markers']], lfo: false },
      { k: 'r_from', type: 'chips', label: 'From', value: 'start', options: [['start', 'Start']], lfo: false, when: () => (comp.render || {}).range === 'marks' },
      { k: 'r_to', type: 'chips', label: 'To', value: 'end', options: [['end', 'End']], lfo: false, when: () => (comp.render || {}).range === 'marks' },
      { k: 'r_fps', type: 'chips', seg: true, label: 'Frame rate', value: '30', options: [['24', '24'], ['30', '30'], ['60', '60']], lfo: false },
      { k: 'r_quality', type: 'chips', seg: true, label: 'Quality', value: 'good', options: [['small', 'Small file'], ['good', 'Good'], ['high', 'High']], lfo: false },
      { type: 'custom', build(d) { d.className = 'st-read st-big'; renderInfoEl = d; } },
      { type: 'buttons', buttons: [{ label: 'Render MP4', onClick: () => startRender() }, { label: 'Cancel', onClick: () => { if (rendering) rendering.stop = true; } }] },
      { type: 'note', text: 'The size is the composition\'s (Composition › Picture). The sound file goes in with it; live MIDI and live sound don\'t (a .mid file does).' },
    ] },
  ] };
}
const R0 = () => Object.assign({ range: 'all', from: 'start', to: 'end', fps: '30', quality: 'good' }, comp.render || {});
function rangeOpts(end) {
  const m = (comp.markers || []).map((x) => [x.id, x.name + ' (' + tl.posText(x.b).split('  ')[0] + ')']);
  return end ? m.concat([['end', 'End']]) : [['start', 'Start']].concat(m);
}
function renderSpan() {
  const r = R0(), L = comp.len || 64;
  if (r.range !== 'marks') return [0, L];
  const at = (id, d) => { const m = (comp.markers || []).find((x) => x.id === id); return m ? m.b : d; };
  const a = at(r.from, 0), b = at(r.to, L);
  return b > a ? [a, b] : [a, L];
}
function drawRender() {
  if (!LP) return;
  const r = R0();
  LP.options('r_from', rangeOpts(false)); LP.options('r_to', rangeOpts(true));
  for (const k of ['range', 'from', 'to', 'fps', 'quality']) LP.set('r_' + k, r[k], true);
  infoRender();
}
function infoRender(text) {
  const el = renderInfoEl;
  const [a, b] = renderSpan(), sec = (b - a) * 60 / (comp.tempo || 120), fps = +R0().fps;
  const t = text || comp.w + ' × ' + comp.h + ' · ' + fmtT(sec) + ' · ' + Math.round(sec * fps) + ' frames' + (canRender() ? '' : ' · this browser can\'t make videos (use Chrome)');
  if (el) el.textContent = t;
}
function renderChange(k, v) {
  if (!/^r_/.test(k)) return false;
  comp.render = Object.assign(R0(), { [k.slice(2)]: v }); save();
  if (k === 'r_range') LP.refresh();
  infoRender();
  return true;
}
async function startRender() {
  if (rendering) return;
  canvasTool.set(false);
  if (live.on) { setLive(false); say('The timeline is rendered: what Live records goes there.'); }
  const r = R0(), [a, b] = renderSpan();
  rendering = { stop: false };
  clock.playing = false;
  const prev = busyEl.textContent;
  try {
    const res = await renderVideo({ from: a, to: b, fps: +r.fps, quality: r.quality },
      { gl, engine, clock, sound, comp, kitBase: '../kit/', step: stepOnce, restored() { comp.layers.forEach((l) => { if (hasLooks(l)) return; for (const k in l.values) { engine.poke(l.id, k, l.values[k]); try { engine.changed(l.id, k, l.values[k]); } catch (e) {} } }); buildInspector(); save(); } },
      (text, share) => { infoRender('Rendering · ' + text); busyEl.textContent = 'Rendering ' + Math.round(share * 100) + '%'; busyEl.classList.add('show'); },
      () => rendering.stop);
    if (!res) { infoRender('Cancelled.'); return; }
    const name = (comp.name || 'composition').replace(/[^\w\- ]+/g, '').trim() || 'composition';
    const u = URL.createObjectURL(res.blob), el = document.createElement('a');
    el.href = u; el.download = name + '.mp4'; document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
    window.__studioLastRender = res;
    infoRender('Saved ' + name + '.mp4 · ' + (res.blob.size / 1048576).toFixed(1) + ' MB · ' + fmtT(res.seconds) + (res.sound ? ', with sound' : '') + ' · took ' + fmtT(res.took) + (res.noSound ? ' · no sound: ' + res.noSound : ''));
  } catch (e) {
    console.error(e); infoRender('The render stopped: ' + (e.message || e));
  } finally {
    rendering = null; busyEl.classList.remove('show'); busyEl.textContent = prev;
  }
}
/* one picture at the clock as it is now (the live loop and the render both use it) */
function stepOnce() {
  // a jump (scrub, loop, a render's first frame) starts reactions and kicks afresh, with the random seeded from the time
  if (clock.jumped && !clock.sync) { mod.reset(); mod.reseed(clock.t); }
  sound.update(clock, emit);
  if (comp.io.midOn && comp.io.mid) filePlayer.step(comp.io.mid, clock, { loop: comp.io.midLoop });
  ableton.step(clock, rendering);
  live.frame();
  mod.frame(comp);
  mod.apply(comp);
  engine.render(comp, clock);
}

/* the timeline's keys: Space plays, Home goes back, M adds a marker, Delete removes the picked keys */
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target, tag = (t && t.tagName) || '';
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (t && t.isContentEditable)) return;
  if (e.key === ' ' && !(t && t.closest && t.closest('button, [role=button], [role=radio], [role=tab]'))) { e.preventDefault(); togglePlay(); }
  else if (live.on && /^[0-9]$/.test(e.key) && tl.launchKey((+e.key + 9) % 10)) e.preventDefault();
  else if (e.key === 'Home') { e.preventDefault(); held = null; clock.seekBeats(0); }
  else if (e.key === 'm' || e.key === 'M') tl.marker();
  else if (e.key === 'Delete' || e.key === 'Backspace') {               // the picked keys, else the selected layer
    e.preventDefault();
    if (e.repeat || tl.removePicked()) return;
    const L = comp.sel !== 'comp' && findLayer(comp, comp.sel); if (!L) return;
    histCommit();                                                             // (what came just before is a step of its own)
    comp.sel = 'comp'; layerAct('del', L.id); library.refresh(); histCommit();              // (nothing is selected after it, so a second press deletes nothing more)
    say('Deleted ' + L.name + '. ' + (/Mac|iP/.test(navigator.platform) ? '⌘Z' : 'Ctrl Z') + ' brings it back.');
  }
});

drawLeft();
buildInspector();
booted = true;

/* ------------------------------------------------------------------ the frame -------------------------------------------- */
/* the picture sits between the two panels, as large as fits, in the composition's shape (or the one the canvas tool is trying). Only the screen's business:
   the pixels of the export are comp.w × comp.h, whatever is open */
const trying = { w: 0, h: 0 }, shape = () => (trying.w ? trying : comp);
function stageRect() {
  const W = innerWidth, H = innerHeight;
  let l = 0, r = W;
  if (W >= 820) {
    const box = (root) => { if (!root) return null; const rail = root.querySelector('.cs-rail'), hid = root.classList.contains('ctl-hidden'); if (hid && !rail) return null;     // (closed, its rail stays on show)
      const b = (rail || root).getBoundingClientRect(), a = hid ? b : root.getBoundingClientRect(); return { l: Math.min(a.left, b.left), r: Math.max(a.right, b.right) }; };
    const lb = box(LP.element); if (lb && lb.r > 0) l = Math.max(0, Math.min(lb.r, W / 2));
    const rb = insp && box(insp.element); if (rb && rb.l < W) r = Math.max(l + 100, Math.min(rb.l, W));
  }
  // the timeline runs along the bottom between the panels; the picture has what is left above it
  const th = typeof tl !== 'undefined' ? tl.height() : 0, H2 = H - th;
  const cr = typeof canvasTool !== 'undefined' && canvasTool.on, top = cr ? canvasTool.room() : 0;      // the canvas tool: room for its bar, and to pull its frame outward
  const { w: cw, h: ch } = shape(), v = (cr && canvasTool.view) || { x: 0, y: 0, w: cw, h: ch };
  const pad = cr && canvasTool.view ? (W >= 820 ? 48 : 28) : W >= 820 ? 24 : 8, aw = r - l - pad * 2, ah = H2 - top - pad * 2, k = Math.max(0.01, Math.min(aw / v.w, ah / v.h));
  // on a phone the panels are sheets over the bottom: the picture sits at the top
  return { x: (l + r) / 2 - (v.x + v.w / 2) * k, y: (W >= 820 ? top + (H2 - top - v.h * k) / 2 : top + pad) - v.y * k, w: cw * k, h: ch * k, cx: (l + r) / 2, l, r, b: H2 };
}

/* The size the picture is drawn at on screen follows the room it has, but only once that has come to rest: a panel that slides open or a window being
   dragged only scales what is there. (Every new size makes the layers start their trails and pictures afresh.) */
const drawn = { w: 0, want: 0, t: 0, k: 0 };
function drawnWidth(want, k, now) {
  if (Math.abs(want - drawn.want) > 0.5) { drawn.want = want; drawn.t = now; }
  if (!drawn.w || Math.abs(k - drawn.k) > 1e-4 || now - drawn.t > 220) { drawn.w = want; drawn.k = k; }
  return drawn.w;
}
let fpsN = 0, fpsT = performance.now(), fpsText = '';
let usedT = 0;
function frame(now) {
  if (rendering) { requestAnimationFrame(frame); return; }      // a render steps the clock itself
  clock.sync = comp.io.follow === 'midi' && midi.access ? midi.sync : comp.io.follow === 'live' && ableton.on ? ableton.sync : null;
  if (now - usedT > 300) { usedT = now; ableton.follow(...tracksUsed(comp)); }
  clock.follow = comp.io.snd === 'file' && sound.buffer ? sound.position : null;
  clock.tick(now);
  if (!clock.sync && comp.tempo && clock.tempo !== comp.tempo) clock.tempo = comp.tempo;
  // the end of the piece: round again, or stop there (not while Ableton leads)
  const end = comp.len || 64;
  if (!clock.sync && !live.on && clock.playing && clock.beats >= end) {
    if (comp.loop !== false) clock.seekBeats(0); else { clock.playing = false; clock.seekBeats(end); }
  }
  // a sound file sets the length until the length is set by hand
  if (sound.buffer && !comp.lenSet) { const b = Math.max(4, Math.ceil(sound.duration * (comp.tempo || 120) / 60 / 4) * 4); if (comp.len !== b) { comp.len = b; tl.fit(); save(); } }
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const cw = Math.round(innerWidth * dpr), ch = Math.round(innerHeight * dpr);
  // the picture window (picture.js) gets its own copy at full size, drawn on the canvas under the edge of the page
  const now2 = shape(), out = pictureSize(now2), W2 = out ? Math.max(cw, out.w) : cw, H2 = ch + (out ? out.h : 0);
  if (canvas.width !== W2 || canvas.height !== H2) { canvas.width = W2; canvas.height = H2; canvas.style.width = W2 / dpr + 'px'; canvas.style.height = H2 / dpr + 'px'; }
  const R = stageRect(), q = { full: 1, half: 0.5, quarter: 0.25 }[comp.preview || 'full'] || 1;
  // drawn at the size it shows on screen (never more than the composition itself)
  const pw = out ? out.w : drawnWidth(Math.min(now2.w, R.w * dpr * q), now2.w / now2.h, now), ph = pw * now2.h / now2.w;
  engine.resize(pw, ph);
  // signals first: the sound and the .mid file as far as the clock has come, then reactions, then the live values
  stepOnce();
  tickSteps();
  engine.show([R.x * dpr, R.y * dpr, R.w * dpr, R.h * dpr].map(Math.round), [0.043, 0.043, 0.047]);
  if (out) { engine.show([0, ch, out.w, out.h], null); sendPicture(canvas, 0, ch, out.w, out.h); }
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
  followLooks(); followKeys();
  tl.tick(R);
  drawOutline(R);
  canvasTool.tick(R); sizeLabel(R);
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
  '<button type="button" data-m="interact" role="radio" title="The pointer plays the layers that follow it (I)">Interact</button>' +
  '<i></i><button type="button" data-crop title="Resize or crop the canvas (C)">' + ICON('<path d="M7 2.5V17h14.5M2.5 7H17v14.5"/>') + '<span></span></button>';
document.body.appendChild(modeEl);
let interact = false;
function setInteract(on) {
  interact = !!on;
  modeEl.querySelectorAll('[data-m]').forEach((b) => b.setAttribute('aria-checked', String((b.dataset.m === 'interact') === interact)));
  canvas.style.cursor = interact ? 'crosshair' : '';
}
modeEl.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && 'crop' in b.dataset) { canvasTool.set(true); b.blur(); } else if (b) setInteract(b.dataset.m === 'interact'); });
addEventListener('keydown', (e) => {
  if ((e.key === 'i' || e.key === 'I') && !e.metaKey && !e.ctrlKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || '')) && !e.target.isContentEditable) setInteract(!interact);
});
setInteract(false);
/* the canvas tool: crop or resize the picture (canvas-size.js) */
let sized = '';
const sizeLabel = (R) => { const t = comp.w + ' × ' + comp.h; if (t !== sized) { sized = t; modeEl.querySelector('[data-crop] span').textContent = 'Canvas ' + t; }
  const p = 'Resize or crop the canvas (C). Exports at ' + t + ' px, shown here at ' + Math.round(R.w / comp.w * 100) + '%', b = modeEl.querySelector('[data-crop]'); if (b.title !== p) b.title = p; };
var canvasTool = createCanvasTool({
  get comp() { return comp; }, stageRect, shapeOf: (w, h) => aspectOf({ w, h }),
  trying(w, h) { trying.w = w; trying.h = h; engine.refit = w ? new Set(resizeLayers(comp, w, h, fills).map((L) => L.id)) : null; },
  changed(on) { modeEl.hidden = on; if (on && tl) tl.closePops(); if (on && innerWidth < 820) [insp, LP].forEach((q) => q && q.isOpen() && q.hide()); },      // (a phone: the panel would lie over the picture)
  apply(w, h, crop) {
    if (crop) cropLayers(comp, crop, fills);
    ctx.step = (crop ? 'Crop ' : 'Resize ') + w + ' × ' + h;
    if (crop) { comp.w = w; comp.h = h; } else resizeComp(w, h);
    engine.sync(comp); buildInspector(); drawRender(); tl.redraw(); save();
  },
});
addEventListener('keydown', (e) => { if ((e.key === 'c' || e.key === 'C') && !e.metaKey && !e.ctrlKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '') && !e.target.isContentEditable && !rendering) canvasTool.set(!canvasTool.on); });

function picAt(e) { const R = stageRect(); return { R, u: (e.clientX - R.x) / R.w, v: (e.clientY - R.y) / R.h }; }
function tellLayers(type, e, p) {
  for (const L of comp.layers) { const i = engine.layerInst(L.id); if (i && i.pointer && L.on) try { const q = L.cv ? engine.local(L.id, p.u, p.v) : [p.u, p.v]; i.pointer({ type, x: q[0], y: q[1], buttons: e.buttons, shift: e.shiftKey }); } catch (err) { console.error(err); } }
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
  tl.unpick(); if (hit !== comp.sel) select(hit);
  const L = findLayer(comp, hit); if (!L) return;
  const on = lookHere(L), v = on ? lookValues(L, on) : L.values;             // what is on screen is what moves
  drag = { id: e.pointerId, L, x0: e.clientX, y0: e.clientY, vx: v._x, vy: v._y, R: p.R, moved: false, look: on };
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
  for (const [k, val] of [['_x', x], ['_y', y]]) { if (!live.on && keysOf(comp, drag.L.id, k)) tl.setKeyAt(drag.L.id, k, val); else if (drag.look) setLookValue(drag.look, k, val); else drag.L.values[k] = val; engine.poke(drag.L.id, k, val); }
  if (insp && inspFor === drag.L.id && (!drag.look || drag.look === lookNow(drag.L))) { insp.set('_x', x, true); insp.set('_y', y, true); }
});
const endDrag = (e) => {
  if (interact) { pointer.down = false; tellLayers('up', e, picAt(e)); return; }
  if (drag && e.pointerId === drag.id) { if (drag.moved) save(); drag = null; }
};
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);

/* ------------------------------------------------------------------ history: one for the whole composition -------------- */
/* Left panel › History is the only one (the inspector's is hidden). A step is the composition as it was: layers, their values,
   effects, keys, loops, transitions, markers, modulation. Taken 600 ms after the last change; Cmd/Ctrl-Z and Shift-Cmd/Ctrl-Z
   anywhere on the page (not while typing). Undo puts the values back into the same objects the layers already read. */
const HIST = []; let hpos = -1, hT = 0, hMute = false;
const snapOf = () => JSON.stringify(Object.assign({}, comp, { sel: 0 }));
var histReady = false;
function histNote() { if (!histReady || hMute || rendering) return; clearTimeout(hT); hT = setTimeout(histCommit, 600); }
function histCommit() {
  clearTimeout(hT);
  const s = snapOf(), cur = HIST[hpos];
  if (cur && cur.s === s) return;
  if (!cur) { HIST.push({ label: 'Opened ' + comp.name, s, id: comp.id }); hpos = 0; drawHist(); return; }
  if (cur.id !== comp.id) { HIST.length = 0; HIST.push({ label: 'Opened ' + comp.name, s, id: comp.id }); hpos = 0; drawHist(); return; }
  let label = 'Change'; try { label = ctx.step || histLabel(JSON.parse(cur.s), JSON.parse(s)); } catch (e) {}
  ctx.step = '';
  HIST.splice(hpos + 1); HIST.push({ label, s, id: comp.id }); if (HIST.length > 150) HIST.shift();
  hpos = HIST.length - 1; drawHist();
}
function histLabel(a, b) {
  const J = JSON.stringify, nm = (id) => { const l = b.layers.find((x) => x.id === id) || a.layers.find((x) => x.id === id); return l ? l.name : 'a layer'; };
  if (a.name !== b.name) return 'Name ' + b.name;
  if (a.tempo !== b.tempo) return 'Tempo ' + b.tempo;
  if (a.w !== b.w || a.h !== b.h) return 'Size ' + b.w + ' × ' + b.h;
  const ia = a.layers.map((l) => l.id), ib = b.layers.map((l) => l.id);
  if (ib.length > ia.length) return 'Added ' + nm(ib.find((x) => !ia.includes(x)));
  if (ib.length < ia.length) return 'Deleted ' + nm(ia.find((x) => !ib.includes(x)));
  if (J(ia) !== J(ib)) return 'Moved ' + nm(ib.find((x, i) => ia[i] !== x));
  if (J(a.trans) !== J(b.trans)) return 'Transition';
  if (J(a.scenes) !== J(b.scenes)) { const n = (b.scenes || []).length - (a.scenes || []).length, x = (b.scenes || []).find((s, i) => J(s) !== J((a.scenes || [])[i])); return n > 0 ? 'Scene added' : n < 0 ? 'Scene removed' : x ? x.name : 'Scenes'; }
  for (const l of b.layers) {
    const o = a.layers.find((x) => x.id === l.id); if (!o || J(o) === J(l)) continue;
    if (o.name !== l.name) return 'Renamed ' + o.name + ' to ' + l.name;
    if (o.on !== l.on) return (l.on ? 'Showed ' : 'Hid ') + l.name;
    if (o.in !== l.in || o.out !== l.out) return l.name + ': clip';
    if (J(o.fx.map((f) => f.id + f.on)) !== J(l.fx.map((f) => f.id + f.on))) return l.name + ': effects';
    if (J(o.looks) !== J(l.looks)) {
      const n0 = (o.looks || []).length, n1 = (l.looks || []).length;
      return l.name + ': ' + (n1 > n0 ? 'look added' : n1 < n0 ? 'look removed' : (() => { const x = l.looks.find((q, i) => J(q) !== J(o.looks[i])); return 'look ' + (x ? x.name : ''); })());
    }
    const ks = Object.keys(l.values).filter((k) => J(o.values[k]) !== J(l.values[k]));
    if (ks.length) { const sp = specOf(ctx, l.id, ks[0]); return l.name + ': ' + (sp ? sp.label : ks[0]) + (ks.length > 1 ? ' and ' + (ks.length - 1) + ' more' : ''); }
    for (const f of l.fx) { const g = o.fx.find((x) => x.id === f.id); if (g && (J(g.values) !== J(f.values) || J(g.play) !== J(f.play))) return l.name + ': ' + (EFFECTS[f.kind] ? EFFECTS[f.kind].name : f.kind) + (J(g.play) !== J(f.play) ? ' pattern' : ''); }
    return l.name;
  }
  if (J(a.keys) !== J(b.keys)) return 'Keyframes';
  if (J(a.kloop) !== J(b.kloop)) return 'Loop';
  if (J(a.markers) !== J(b.markers)) return 'Markers';
  if (J(a.master) !== J(b.master)) return 'Composition effects';
  if (J(a.routes) !== J(b.routes) || J(a.knobs) !== J(b.knobs)) return 'Modulation';
  if (J(a.reacts) !== J(b.reacts)) return 'Reactions';
  if (a.lands !== b.lands) return 'When scenes land';
  if (a.len !== b.len) return 'Length ' + Math.round(b.len / 4) + ' bars';
  return 'Change';
}
const fill = (to, from) => { for (const k of Object.keys(to)) if (!(k in from)) delete to[k]; Object.assign(to, from); return to; };
function histGo(i, tell) {
  if (canvasTool) canvasTool.set(false);
  histCommit();
  i = Math.max(0, Math.min(HIST.length - 1, i)); if (i === hpos) return;
  const was = hpos; hpos = i;
  const o = JSON.parse(HIST[i].s);
  hMute = true;
  const oldL = new Map(comp.layers.map((l) => [l.id, l])), oldF = new Map();
  [comp.master].concat(comp.layers).forEach((x) => x.fx.forEach((f) => oldF.set(f.id, f)));
  const fixFx = (list) => list.map((f) => { const e = oldF.get(f.id); if (!e || e.kind !== f.kind) return f; e.on = f.on; if (f.play) e.play = f.play; else delete e.play; fill(e.values, f.values); return e; });
  const touched = [];
  const layers = o.layers.map((nl) => {
    const e = oldL.get(nl.id); if (!e || e.kind !== nl.kind) { nl.fx = fixFx(nl.fx); return nl; }
    const ch = Object.keys(nl.values).filter((k) => JSON.stringify(e.values[k]) !== JSON.stringify(nl.values[k]));
    for (const k of Object.keys(e)) if (!(k in nl) && k !== 'values' && k !== 'fx') delete e[k];
    for (const k in nl) if (k !== 'values' && k !== 'fx') e[k] = nl[k];
    fill(e.values, nl.values); e.fx = fixFx(nl.fx);
    ch.forEach((k) => touched.push([e, k]));
    return e;
  });
  const n = Math.max(comp.n || 0, o.n || 0), sel = comp.sel;
  for (const k of Object.keys(comp)) if (!(k in o) && k !== 'layers' && k !== 'master') delete comp[k];
  for (const k in o) if (k !== 'layers' && k !== 'master' && k !== 'sel') comp[k] = o[k];
  comp.layers = layers; comp.master.fx = fixFx(o.master.fx); if (o.master.fxk) comp.master.fxk = o.master.fxk; else delete comp.master.fxk; comp.n = n;
  comp.sel = sel === 'comp' || comp.layers.some((l) => l.id === sel) ? sel : 'comp';
  ioDefaults(comp); clock.tempo = comp.tempo || 120;
  engine.sync(comp);
  for (const [L, k] of touched) { if (hasLooks(L)) continue; engine.poke(L.id, k, L.values[k]); try { engine.changed(L.id, k, L.values[k]); } catch (e) { console.error(e); } }
  live.relink();
  store.save(comp); drawLeft(); buildInspector(); tl.redraw();
  hMute = false;
  HIST[i].s = snapOf();                     // the same step as it is written now (a key put back may sit elsewhere in the text)
  drawHist();
  if (tell) say(i < was ? 'Undo: ' + HIST[was].label : 'Redo: ' + HIST[i].label);
}
const undo = () => histGo(hpos - 1, true), redo = () => histGo(hpos + 1, true);
// the left panel's History section shows these steps (its list and buttons are the kit's, filled here)
let HL = null;
function hookHist() {
  const root = LP.element;
  HL = root.querySelector('.ctl-hist');
  const u = root.querySelector('.ctl-undo'), r = root.querySelector('.ctl-redo');
  [[u, undo], [r, redo]].forEach(([b, fn]) => { if (b) b.addEventListener('click', (e) => { e.stopImmediatePropagation(); e.preventDefault(); fn(); }, true); });
  if (HL) new MutationObserver(() => { if (!HL.firstChild || !HL.firstChild.__mine) drawHist(); }).observe(HL, { childList: true });
  [u, r].forEach((b) => { if (b) new MutationObserver(() => histBtns()).observe(b, { attributes: true, attributeFilter: ['disabled', 'title'] }); });
  drawHist();
}
function histBtns() {
  const u = LP.element.querySelector('.ctl-undo'), r = LP.element.querySelector('.ctl-redo'); if (!u) return;
  const cu = hpos > 0, cr = hpos < HIST.length - 1;
  if (u.disabled === cu) u.disabled = !cu; if (r.disabled === cr) r.disabled = !cr;
  const tu = cu ? 'Undo ' + HIST[hpos].label : 'Nothing to undo', tr = cr ? 'Redo ' + HIST[hpos + 1].label : 'Nothing to redo';
  if (u.title !== tu) u.title = tu; if (r.title !== tr) r.title = tr;
}
function drawHist() {
  histBtns();
  if (!HL) return;
  HL.innerHTML = '';
  HIST.forEach((h, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ctl-hitem' + (i > hpos ? ' ctl-hfuture' : ''); b.textContent = h.label; b.title = h.label; b.__mine = true;
    if (i === hpos) b.setAttribute('aria-current', 'step');
    b.addEventListener('click', () => histGo(i, true));
    HL.appendChild(b);
  });
  const c = HL.children[hpos]; if (c) HL.scrollTop = c.offsetTop - HL.clientHeight / 2 + c.offsetHeight / 2;
}
// Cmd/Ctrl-Z goes to this history, before either panel's own keys see it
addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
  const t = e.target, z = e.key.toLowerCase();
  if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'range' || t.isContentEditable)) return;
  if (z === 'z') { e.preventDefault(); e.stopImmediatePropagation(); if (e.shiftKey) redo(); else undo(); }
  else if (z === 'y' && e.ctrlKey) { e.preventDefault(); e.stopImmediatePropagation(); redo(); }
}, true);
setTimeout(() => { histReady = true; histCommit(); hookHist(); }, 300);

/* ------------------------------------------------------------------ the selected layer's outline on the picture ---------- */
const outC = document.createElement('canvas');
outC.className = 'st-outline'; outC.setAttribute('aria-hidden', 'true');
document.body.insertBefore(outC, canvas.nextSibling);
let outN = 0;
function drawOutline(R) {
  const dpr = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight;
  if (outC.width !== Math.round(W * dpr) || outC.height !== Math.round(H * dpr)) { outC.width = Math.round(W * dpr); outC.height = Math.round(H * dpr); }
  const g = outC.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const L = comp.sel !== 'comp' && findLayer(comp, comp.sel);
  if (!L || interact || !L.on || canvasTool.on) return;
  const c = engine.bounds(L, drag || (outN++ % 4 === 0)); if (!c) return;
  const live = engine.live.get(L.id) || {}, off = !!live.__hide;
  const pts = c.map(([u, v]) => [R.x + u * R.w, R.y + v * R.h]);
  const tint = tl.tintOf ? tl.tintOf(L) : '#a3d2e3';
  g.save(); g.beginPath(); g.rect(R.x - 1, R.y - 1, R.w + 2, R.h + 2); g.clip();
  g.lineWidth = 1.5; g.strokeStyle = tint; g.globalAlpha = off ? 0.35 : 0.95; g.setLineDash(off ? [3, 5] : (LAYERS[L.kind] && LAYERS[L.kind].adjust ? [6, 4] : []));
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke();
  g.setLineDash([]);
  if (!off) pts.forEach(([x, y]) => { g.fillStyle = '#0b0b0c'; g.fillRect(x - 3.5, y - 3.5, 7, 7); g.strokeStyle = tint; g.strokeRect(x - 3.5, y - 3.5, 7, 7); });
  // its name at the top-left corner
  const top = pts.reduce((m, p) => (p[1] < m[1] || (p[1] === m[1] && p[0] < m[0]) ? p : m), pts[0]);
  const text = L.name + (off ? ' · not showing here' : '');
  g.font = '11.5px ' + (getComputedStyle(document.body).getPropertyValue('--ctl-font') || 'system-ui');
  const tw = g.measureText(text).width, tx = Math.max(R.x + 4, Math.min(top[0], R.x + R.w - tw - 14)), ty = Math.max(R.y + 4, top[1] - 22);
  g.globalAlpha = off ? 0.6 : 1; g.fillStyle = tint; g.fillRect(tx, ty, tw + 10, 18);
  g.fillStyle = '#0b0b0c'; g.textBaseline = 'middle'; g.fillText(text, tx + 5, ty + 9.5);
  g.restore();
}

window.__studio = { library, canvasTool, undo, redo, history: () => HIST.map((h, i) => ({ label: h.label, current: i === hpos })), split: splitLayer, stageRect, stepOnce, setInteract, live, setLive, openPicture, get interact() { return interact; }, pointer, get comp() { return comp; }, engine, clock, mod, midi, sound, filePlayer, ableton, emit, controlsOf: (id) => controlsOf(ctx, id), select, addLayer, layerAct, fxAct, get insp() { return insp; }, LP, tl, startRender, renderSpan, get rendering() { return rendering; } };
