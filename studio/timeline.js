/* The timeline: the layers list and time in one place, under the picture.

   One row per layer (top layer first, as they stack): its eye, its name (click selects, double-click renames, drag
   up or down reorders) and, on the right, its stretch of the timeline (drag the ends to trim, the middle to move it with
   its keys). The caret opens a lane for every control that has keys. Above the rows the ruler (bars, click or drag to
   move the playhead) with the markers; under the header, the sound file's shape when there is one.

   Keys: right-click a control in the inspector › Keyframe here; once a control has keys, changing it sets a key where
   the playhead is. In a lane: double-click adds, drag moves (Shift: no snapping), right-click a key for its ease or to
   remove it, Delete removes the picked ones. Markers: M (or + Marker) where the playhead is, drag them, double-click to
   rename, right-click to remove.

   Time is in beats (the composition's tempo), so keys and markers stay on the music when the tempo changes. */
import { valueAt, keysOf, setKey, removeKey, clearKeys, keyedOf, tidy, EASES, EASE_NAME, bzOf, easeAt, loopOf, setLoop, loopBeat } from './core/keys.js';
import { hasLooks, lookAt, waySpan, addLook, setLook, removeLook } from './core/looks.js';
import { patOf, placeAt, stepAt, setStep, setBars, addPat, removePat, placePat, joinPlaces, LEVELS } from './core/play.js';
import { painter } from './steps.js';
import { LANDS } from './core/live.js';
import { createLiveView } from './live-ui.js';
import { KINDS, KIND_NAME, DIRS, spanOf as trSpan, intoOf, outgoingFor } from './core/trans.js';

const PAL = ['#a3d2e3', '#c4b5ea', '#f0a8a0', '#dccb9f', '#f0d88e', '#abb9e6', '#e6b3c6', '#9fd8b8', '#9fc5e8', '#cdb89a'];
const RH = { layer: 30, lane: 24, sound: 36, master: 30, looks: 26, steps: 36 };
const STRIP = 13;                    // a pattern row's upper part: which pattern plays
const RULER = 34;
const SNAPS = [[0, 'Off'], [0.25, '1/16'], [0.5, '1/8'], [1, 'Beat'], [4, 'Bar']];
const ICON = (d) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
const I = {
  start: ICON('<path d="M6 5v14M18 6l-9 6 9 6z"/>'),
  play: ICON('<path d="M7 5l12 7-12 7z"/>'),
  pause: ICON('<path d="M8 5v14M16 5v14"/>'),
  eye: ICON('<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.6"/>'),
  eyeOff: ICON('<path d="M3 3l18 18M10.6 5.6A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.7M6.4 6.9C3.9 8.6 2.5 12 2.5 12s3.5 6.5 9.5 6.5a9 9 0 0 0 4.2-1"/>'),
  caret: ICON('<path d="M9 6l6 6-6 6"/>'),
  dup: ICON('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
  del: ICON('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>'),
  key: ICON('<path d="M12 4l8 8-8 8-8-8z"/>'),
  x: ICON('<path d="M6 6l12 12M18 6L6 18"/>'),
  pingpong: ICON('<path d="M4 8h14M14 4l4 4-4 4"/><path d="M20 16H6M10 12l-4 4 4 4"/>'),
  loop: ICON('<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>'),
  fold: ICON('<path d="M6 9l6 6 6-6"/>'),
  look: ICON('<path d="M12 3 3 8l9 5 9-5z"/><path d="M3 13l9 5 9-5"/>'),
  pic: ICON('<rect x="3" y="5" width="18" height="12" rx="1.5"/><path d="M9 20h6"/>'),
  minus: ICON('<path d="M5 12h14"/>'), plus: ICON('<path d="M12 5v14M5 12h14"/>'), fit: ICON('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
};

export function createTimeline(T) {
  const C = () => T.comp;
  const el = document.createElement('div');
  el.className = 'st-tl';
  el.innerHTML = `
    <div class="tl-grip" title="Drag to make the timeline taller or shorter"></div>
    <div class="tl-head">
      <span class="tl-views" role="radiogroup" aria-label="What leads"><button type="button" role="radio" data-a="v-time" title="The piece along time">Timeline</button><button type="button" role="radio" data-a="v-live" title="Scenes, launched as you play">Live</button></span>
      <button type="button" class="tl-ib" data-a="start" title="Back to the start (Home)">${I.start}</button>
      <button type="button" class="tl-ib tl-play" data-a="play" title="Play / pause (Space)">${I.play}</button>
      <span class="tl-pos" aria-live="off"></span>
      <button type="button" class="tl-tb tl-rec tl-forlive" data-a="rec" title="Write what you launch into the timeline"><i></i>Record</button>
      <label class="tl-lab tl-forlive" title="When a scene you launch comes in">Lands <select data-a="lands">${LANDS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label>
      <span class="tl-sep"></span>
      <button type="button" class="tl-tb" data-a="marker" title="A marker where the playhead is (M)">+ Marker</button>
      <label class="tl-lab" title="What keys, markers and clip ends snap to (Shift while dragging: no snapping)">Snap <select data-a="snap">${SNAPS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label>
      <label class="tl-lab" title="The ease a new keyframe gets (right-click a keyframe to change its own, or to draw its curve)">Ease <select data-a="ease"><option value="">As the one before</option>${EASES.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label>
      <label class="tl-lab" title="How long the piece is, in bars">Bars <input data-a="len" type="number" min="1" max="999" step="1"></label>
      <button type="button" class="tl-ib" data-a="loop" title="Play round and round">${I.loop}</button>
      <span class="tl-sep"></span>
      <button type="button" class="tl-ib" data-a="zout" title="Zoom out (Ctrl + wheel)">${I.minus}</button>
      <button type="button" class="tl-ib" data-a="fit" title="Show the whole piece">${I.fit}</button>
      <button type="button" class="tl-ib" data-a="zin" title="Zoom in">${I.plus}</button>
      <span class="tl-fill"></span>
      <button type="button" class="tl-ib" data-a="pic" title="The picture in a window of its own, for a second screen">${I.pic}</button>
      <button type="button" class="tl-ib tl-foldb" data-a="fold" title="Fold the timeline">${I.fold}</button>
    </div>
    <div class="tl-main">
      <div class="tl-corner"><span>Layers</span><button type="button" class="tl-tb" data-a="add" aria-haspopup="menu" title="Pick a layer from the gallery">+ Layer</button></div>
      <canvas class="tl-ruler"></canvas>
      <div class="tl-scroll"><div class="tl-names"></div><div class="tl-track"><canvas class="tl-rows"></canvas></div></div>
    </div>`;
  document.body.appendChild(el);
  const $ = (s) => el.querySelector(s);
  const ruler = $('.tl-ruler'), rowsC = $('.tl-rows'), names = $('.tl-names'), scroll = $('.tl-scroll'), track = $('.tl-track');
  const easeS = $('[data-a=ease]');
  const posEl = $('.tl-pos'), playB = $('[data-a=play]'), snapS = $('[data-a=snap]'), lenI = $('[data-a=len]'), loopB = $('[data-a=loop]');

  const ui = (() => { try { return JSON.parse(localStorage.getItem('studio-tl') || '{}'); } catch (e) { return {}; } })();
  ui.h = ui.h || 250; ui.open = ui.open !== false; ui.exp = ui.exp || {};
  const keepUi = () => { try { localStorage.setItem('studio-tl', JSON.stringify(ui)); } catch (e) {} };
  const view = { b0: -0.5, ppb: 12, fitted: false };
  const sel = new Set();             // picked keys
  let rows = [], sig = '', W = 0, dpr = 1;

  /* ---------------------------------------------------------------- time helpers */
  const len = () => Math.max(1, C().len || 64);
  const snapOf = () => (C().snap == null ? 0.25 : C().snap);
  const snap = (b, e) => { const s = snapOf(); return !s || (e && e.shiftKey) ? b : Math.round(b / s) * s; };
  const xOf = (b) => (b - view.b0) * view.ppb;
  const bOf = (x) => x / view.ppb + view.b0;
  const fit = () => { if (W > 20) { view.ppb = Math.max(0.5, (W - 24) / len()); view.b0 = -8 / view.ppb; view.fitted = true; } };
  const zoom = (k, at) => {
    const ax = at == null ? W / 2 : at, b = bOf(ax);
    view.ppb = Math.max(0.5, Math.min(400, view.ppb * k)); view.b0 = b - ax / view.ppb; view.fitted = false;
  };
  const posText = (b) => {
    const bar = Math.floor(b / 4) + 1, beat = Math.floor(b % 4) + 1, six = Math.floor((b % 1) * 4) + 1;
    const s = b * 60 / (T.clock.tempo || 120);
    return bar + '.' + beat + '.' + six + '  ·  ' + Math.floor(s / 60) + ':' + (s % 60).toFixed(1).padStart(4, '0');
  };
  const seek = (b) => { T.sought(); T.clock.seekBeats(Math.max(0, b)); };      // (by hand: the inspector goes along)

  /* ---------------------------------------------------------------- the rows */
  const tintOf = (L) => PAL[(Object.keys(T.LAYERS).indexOf(L.kind) + 10) % PAL.length];
  function build() {
    const c = C(), out = [];
    if (T.sound.buffer) out.push({ type: 'sound', h: RH.sound });
    const mk = (c.master.fx || []).flatMap((f) => { const o = (c.keys || {})[f.id]; return o ? Object.keys(o).map((k) => ({ id: f.id, k, list: o[k] })) : []; });
    const pats = (o, L) => (o.fx || []).forEach((f) => { if (f.play && f.play.m === 'steps') out.push({ type: 'steps', h: RH.steps, L, owner: o, fx: f }); });
    if (!mk.length && (c.master.fx || []).some((f) => f.play && f.play.m === 'steps')) out.push({ type: 'master', h: RH.master, keyed: [] });
    if (mk.length) { out.push({ type: 'master', h: RH.master, keyed: mk }); if (ui.exp.comp) mk.forEach((x) => out.push(Object.assign({ type: 'lane', h: RH.lane, L: null }, x))); }
    pats(c.master, null);
    for (let i = c.layers.length - 1; i >= 0; i--) {
      const L = c.layers[i], keyed = keyedOf(c, L);
      out.push({ type: 'layer', h: RH.layer, L, keyed });
      if (hasLooks(L)) out.push({ type: 'looks', h: RH.looks, L });
      pats(L, L);
      if (ui.exp[L.id] && keyed.length) keyed.forEach((x) => out.push(Object.assign({ type: 'lane', h: RH.lane, L }, x)));
    }
    let y = 0; out.forEach((r) => { r.y = y; y += r.h; });
    rows = out;
    return y;
  }
  const stepped = (o) => (o.fx || []).filter((f) => f.play && f.play.m === 'steps').map((f) => T.fxName(o, f)).join(',');
  function signature() {
    const c = C();
    return [T.sound.buffer ? T.sound.name : '', c.sel, ui.open, JSON.stringify(ui.exp), JSON.stringify(c.kloop || {})].concat(
      c.layers.map((L) => L.id + ':' + L.name + ':' + L.on + ':' + hasLooks(L) + ':' + stepped(L) + ':' + keyedOf(c, L).map((x) => x.id + x.k).join(',')),
      stepped(c.master), (c.master.fx || []).map((f) => f.id + Object.keys((c.keys || {})[f.id] || {}).join(','))).join('|');
  }
  function drawNames() {
    const total = build();
    names.textContent = '';
    for (const r of rows) {
      const d = document.createElement('div');
      d.className = 'tl-n tl-n-' + r.type; d.style.height = r.h + 'px';
      if (r.type === 'sound') { d.innerHTML = '<span class="tl-nm tl-dim"></span>'; d.firstChild.textContent = 'Sound · ' + (T.sound.name || ''); }
      else if (r.type === 'master') {
        d.innerHTML = `<button type="button" class="tl-car" aria-expanded="${!!ui.exp.comp}" title="Show its keys">${I.caret}</button><span class="tl-nm">Composition</span>`;
        d.querySelector('.tl-car').onclick = () => { ui.exp.comp = !ui.exp.comp; keepUi(); sig = ''; };
        d.querySelector('.tl-nm').onclick = () => T.select('comp');
        if (C().sel === 'comp') d.classList.add('on');
      } else if (r.type === 'layer') {
        const L = r.L;
        d.dataset.id = L.id;
        d.style.setProperty('--tint', tintOf(L));
        if (C().sel === L.id) d.classList.add('on');
        if (!L.on) d.classList.add('off');
        d.innerHTML = `<button type="button" class="tl-car" ${r.keyed.length ? '' : 'disabled'} aria-expanded="${!!ui.exp[L.id]}" title="Show its keys">${I.caret}</button>` +
          `<button type="button" class="tl-eye" title="Show or hide" aria-pressed="${L.on}">${L.on ? I.eye : I.eyeOff}</button>` +
          `<span class="tl-nm" tabindex="0"></span><span class="tl-acts"><button type="button" class="tl-mini" data-x="look" title="Add a look (a preset) where the playhead is">${I.look}</button><button type="button" class="tl-mini" data-x="dup" title="Duplicate">${I.dup}</button>` +
          `<button type="button" class="tl-mini" data-x="del" title="Delete">${I.del}</button></span>`;
        d.querySelector('.tl-nm').textContent = L.name;
        d.querySelector('.tl-car').onclick = () => { ui.exp[L.id] = !ui.exp[L.id]; keepUi(); sig = ''; };
        d.querySelector('.tl-eye').onclick = () => T.layerAct('vis', L.id);
        d.querySelector('[data-x=look]').onclick = (e) => { const q = e.currentTarget.getBoundingClientRect(); lookMenu(L, q.left, q.top, snap(T.clock.beats)); };
        d.querySelector('[data-x=dup]').onclick = () => T.layerAct('dup', L.id);
        d.querySelector('[data-x=del]').onclick = () => T.layerAct('del', L.id);
        nameDrag(d.querySelector('.tl-nm'), L);
      } else if (r.type === 'looks') {
        d.innerHTML = '<span class="tl-nm tl-lane">Looks</span>' + `<button type="button" class="tl-mini" title="Add a look where the playhead is">${I.plus}</button>`;
        d.querySelector('.tl-mini').onclick = (e) => { const q = e.currentTarget.getBoundingClientRect(); lookMenu(r.L, q.left, q.top, snap(T.clock.beats)); };
      } else if (r.type === 'steps') {
        d.innerHTML = '<button type="button" class="tl-nm tl-lane"></button>' + `<button type="button" class="tl-mini" title="Which pattern plays from the playhead's bar">${I.plus}</button>`;
        const nm = d.querySelector('.tl-nm'); nm.textContent = T.fxName(r.owner, r.fx); nm.title = 'Its pattern and settings'; nm.onclick = () => T.showFx(r.owner, r.fx);
        d.querySelector('.tl-mini').onclick = (e) => { const q = e.currentTarget.getBoundingClientRect(); patMenu(r.fx, q.left, q.top, barOf(T.clock.beats)); };
      } else {
        const lp = loopOf(C(), r.id, r.k), lm = lp ? lp.m : 'off';
        d.innerHTML = '<span class="tl-nm tl-lane"></span><span class="tl-val"></span>' +
          `<button type="button" class="tl-mini tl-lp" aria-pressed="${lm !== 'off'}" title="After its last key: ${lm === 'loop' ? 'loops' : lm === 'pingpong' ? 'goes there and back' : 'holds'} (click to change, right-click the lane for more)">${lm === 'pingpong' ? I.pingpong : I.loop}</button>` +
          `<button type="button" class="tl-mini tl-kb" title="A key here, or remove the one here">${I.key}</button><button type="button" class="tl-mini" title="Remove all its keys">${I.x}</button>`;
        d.querySelector('.tl-nm').textContent = T.labelOf(r.id, r.k);
        d.querySelector('.tl-kb').onclick = () => toggleKeyHere(r.id, r.k);
        d.querySelector('.tl-lp').onclick = () => { const n = { off: 'loop', loop: 'pingpong', pingpong: 'off' }[lm]; setLoop(C(), r.id, r.k, { m: n, n: lp ? lp.n : 0 }); changed(); };
        d.querySelector('.tl-nm').addEventListener('contextmenu', (e) => { e.preventDefault(); loopMenu(e.clientX, e.clientY, r.id, r.k); });
        d.querySelector('.tl-mini:last-child').onclick = () => { clearKeys(C(), r.id, r.k); changed(); };
        r.val = d.querySelector('.tl-val');
      }
      names.appendChild(d);
    }
    rowsC.style.height = Math.max(total, 1) + 'px';
    names.style.height = Math.max(total, 1) + 'px';
  }
  /* a layer's name: click selects, double-click renames, drag up or down moves it in the stack */
  function nameDrag(n, L) {
    n.addEventListener('dblclick', () => {
      const inp = document.createElement('input'); inp.className = 'tl-rename'; inp.value = L.name; inp.maxLength = 60;
      n.replaceWith(inp); inp.focus(); inp.select();
      const done = (ok) => { if (ok && inp.value.trim()) T.rename(L.id, inp.value.trim()); sig = ''; };
      inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
      inp.addEventListener('blur', () => done(true));
    });
    n.addEventListener('keydown', (e) => { if (e.key === 'Enter') T.select(L.id); });
    n.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      const y0 = e.clientY; let moved = false, lastY = y0;
      n.setPointerCapture(e.pointerId);
      const mv = (ev) => {
        if (!moved && Math.abs(ev.clientY - y0) < 5) return;
        moved = true; n.classList.add('drag');
        const step = RH.layer;
        while (ev.clientY - lastY > step * 0.6) { lastY += step; T.layerAct('down', L.id, true); }
        while (lastY - ev.clientY > step * 0.6) { lastY -= step; T.layerAct('up', L.id, true); }
      };
      const up = () => { n.removeEventListener('pointermove', mv); n.removeEventListener('pointerup', up); n.removeEventListener('pointercancel', up);
        n.classList.remove('drag'); if (!moved) { sel.clear(); T.select(L.id); } else { T.save(); sig = ''; } };
      n.addEventListener('pointermove', mv); n.addEventListener('pointerup', up); n.addEventListener('pointercancel', up);
    });
  }

  /* ---------------------------------------------------------------- keys */
  const curValue = (id, k) => { const v = T.engine.live.get(id); return v ? v[k] : undefined; };
  function savedOf(id, k) { const L = T.findLayer(C(), id); if (L) return L.values[k]; const f = T.findFx(C(), id); return f ? f.fx.values[k] : undefined; }
  function toggleKeyHere(id, k) {
    const b = snap(T.clock.beats), l = keysOf(C(), id, k), near = Math.max(1 / 32, 3 / view.ppb);
    const at = l && l.find((x) => Math.abs(x.b - b) <= near);
    if (at) removeKey(C(), id, k, at);
    else { const v = l && l.length ? valueAt(l, b, loopOf(C(), id, k)) : savedOf(id, k); if (v !== undefined) setKey(C(), id, k, b, v); }
    changed();
  }
  function changed() { sig = ''; T.save(); T.keysChanged(); }
  /* the inspector's view of keys: a key here, set a key (a change to a keyed control), the menu's items */
  const api = {
    el, fit, posText,
    height: () => (el.hidden ? 0 : (ui.open ? ui.h : 40) + (innerWidth < 820 ? 58 : 0)),     // (on a phone the closed panel's foot lies over the last 58 px)
    hasKeys: (id, k) => !!(keysOf(C(), id, k) || []).length,
    keyHere(id, k) { const l = keysOf(C(), id, k), b = T.clock.beats; return !!(l && l.find((x) => Math.abs(x.b - b) <= 1 / 32)); },
    setKeyAt(id, k, v) { setKey(C(), id, k, snap(T.clock.beats), v, Math.max(1 / 32, snapOf() / 2 || 1 / 32)); sig = ''; T.save(); },
    addKey(id, k) { const v = curValue(id, k) ?? savedOf(id, k); const l = keysOf(C(), id, k); setKey(C(), id, k, snap(T.clock.beats), l && l.length ? valueAt(l, T.clock.beats, loopOf(C(), id, k)) : savedOf(id, k) ?? v); open(id); changed(); },
    removeKeyHere(id, k) { const l = keysOf(C(), id, k), b = T.clock.beats; const at = l && l.find((x) => Math.abs(x.b - b) <= Math.max(1 / 32, snapOf() / 2)); if (at) { removeKey(C(), id, k, at); changed(); } },
    clear(id, k) { clearKeys(C(), id, k); changed(); },
    prevNext(id, k, dir) {
      const l = keysOf(C(), id, k) || [], b = T.clock.beats;
      const x = dir > 0 ? l.find((y) => y.b > b + 1e-6) : l.slice().reverse().find((y) => y.b < b - 1e-6);
      if (x) seek(x.b);
    },
    marker() { addMarker(); },
    tintOf: (L) => tintOf(L),
    /* the ease of the key at the playhead (or the one before it), from the inspector's menu */
    editEase(id, k, x, y) {
      const l = keysOf(C(), id, k) || [], b = T.clock.beats;
      const key = l.find((q) => Math.abs(q.b - b) <= 1 / 32) || l.filter((q) => q.b <= b).pop() || l[0]; if (!key) return;
      sel.clear(); sel.add(key); open(id); keyMenu(x, y, [{ key, id, k }], { id, k });
    },
    loopMenu: (id, k, x, y) => loopMenu(x, y, id, k),
    loopOf: (id, k) => loopOf(C(), id, k),
    transAdd: (id, kind) => { const L = T.findLayer(C(), id); if (L) addTrans(L, kind); },
    redraw() { sig = ''; },
    lookMenu: (id, x, y, b) => { const L = T.findLayer(C(), id); if (L) lookMenu(L, x, y, snap(b)); },
    open,
  };
  function open(id) {
    const L = T.findLayer(C(), id) || (T.findFx(C(), id) || {}).owner;
    if (L && L.id !== undefined) { if (L === C().master) ui.exp.comp = true; else ui.exp[L.id] = true; keepUi(); sig = ''; }
  }

  /* ---------------------------------------------------------------- markers */
  const markers = () => (C().markers = C().markers || []);
  function addMarker() {
    const b = snap(T.clock.beats), m = markers();
    if (m.some((x) => Math.abs(x.b - b) < 1e-6)) return;
    C().n = (C().n || 0) + 1;
    m.push({ id: 'm' + C().n, b, name: 'Marker ' + (m.length + 1) }); m.sort((p, q) => p.b - q.b);
    T.save(); T.markersChanged();
  }
  function renameMarker(m, x) {
    const inp = document.createElement('input'); inp.className = 'tl-rename tl-mren'; inp.value = m.name; inp.maxLength = 40;
    const r = ruler.getBoundingClientRect();
    Object.assign(inp.style, { left: (r.left + x) + 'px', top: (r.top + 2) + 'px' });
    document.body.appendChild(inp); inp.focus(); inp.select();
    let gone = false;
    const done = (ok) => { if (gone) return; gone = true; if (ok && inp.value.trim()) { m.name = inp.value.trim(); T.save(); T.markersChanged(); } inp.remove(); };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
    inp.addEventListener('blur', () => done(true));
  }

  /* ---------------------------------------------------------------- small menu (a key's ease, a marker) */
  let menu = null;
  const closeMenu = () => { if (menu) { menu.remove(); menu = null; } };
  function popMenu(x, y, items) {
    closeMenu();
    menu = document.createElement('div'); menu.className = 'tl-menu'; menu.setAttribute('role', 'menu');
    items.forEach((it) => {
      if (!it) { const l = document.createElement('div'); l.className = 'tl-mline'; menu.appendChild(l); return; }
      const [label, fn, on] = it;
      if (!fn) { const h = document.createElement('div'); h.className = 'tl-mhead'; h.textContent = label; menu.appendChild(h); return; }
      const b = document.createElement('button'); b.type = 'button'; b.className = 'tl-mi'; b.setAttribute('role', 'menuitem');
      b.textContent = label; if (on) b.setAttribute('aria-checked', 'true');
      b.onclick = () => { closeMenu(); fn(); }; menu.appendChild(b);
    });
    document.body.appendChild(menu);
    const h = menu.offsetHeight, w = menu.offsetWidth;
    Object.assign(menu.style, { left: Math.min(x, innerWidth - w - 8) + 'px', top: Math.max(8, y - h - 6) + 'px' });
    const f = menu.querySelector('button'); if (f) f.focus();
    menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeMenu(); } });
  }
  document.addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target)) closeMenu(); }, true);

  /* ---------------------------------------------------------------- the header */
  const headClick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'v-time' || a === 'v-live') { closeMenu(); T.setLive(a === 'v-live'); if (!ui.open) { ui.open = true; keepUi(); } }
    else if (a === 'rec') T.live.record(!T.live.rec);
    else if (a === 'pic') T.openPicture();
    else if (a === 'start') seek(0);
    else if (a === 'play') T.togglePlay();
    else if (a === 'marker') addMarker();
    else if (a === 'loop') { C().loop = C().loop === false; T.save(); }
    else if (a === 'zin') zoom(1.5);
    else if (a === 'zout') zoom(1 / 1.5);
    else if (a === 'fit') fit();
    else if (a === 'fold') { ui.open = !ui.open; keepUi(); }
    else if (a === 'add') {
      if (T.showGallery && T.showGallery()) return;                    // (a phone has no room for it: a menu)
      const r = b.getBoundingClientRect();
      popMenu(r.left, r.top, Object.keys(T.LAYERS).map((k) => [T.LAYERS[k].name, () => T.addLayer(k)]));
    }
  };
  $('.tl-head').addEventListener('click', headClick); $('.tl-corner').addEventListener('click', headClick);
  snapS.addEventListener('change', () => { C().snap = +snapS.value; T.save(); });
  easeS.addEventListener('change', () => { if (easeS.value) C().ease = easeS.value; else delete C().ease; T.save(); });
  lenI.addEventListener('change', () => { const v = Math.max(1, Math.min(999, Math.round(+lenI.value || 16))); C().len = v * 4; C().lenSet = true; T.save(); if (view.fitted) fit(); });
  lenI.addEventListener('keydown', (e) => e.stopPropagation());

  /* resize from the top edge */
  $('.tl-grip').addEventListener('pointerdown', (e) => {
    const y0 = e.clientY, h0 = ui.h; e.target.setPointerCapture(e.pointerId); ui.open = true;
    const mv = (ev) => { ui.h = Math.max(110, Math.min(innerHeight * 0.7, h0 - (ev.clientY - y0))); };
    const up = () => { e.target.removeEventListener('pointermove', mv); e.target.removeEventListener('pointerup', up); keepUi(); };
    e.target.addEventListener('pointermove', mv); e.target.addEventListener('pointerup', up);
  });

  /* ---------------------------------------------------------------- the ruler: playhead and markers */
  function markerAt(x, y) {
    if (y < RULER - 16) return null;
    let best = null, d = 8;
    for (const m of markers()) { const e = Math.abs(xOf(m.b) - x); if (e < d) { d = e; best = m; } }
    return best;
  }
  const local = (e, cv) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  ruler.addEventListener('pointerdown', (e) => {
    const p = local(e, ruler), m = markerAt(p.x, p.y);
    if (e.button === 2) return;
    ruler.setPointerCapture(e.pointerId);
    if (m) {
      const b0 = m.b, x0 = p.x;
      const mv = (ev) => { const q = local(ev, ruler); m.b = Math.max(0, snap(b0 + (q.x - x0) / view.ppb, ev)); };
      const up = () => { ruler.removeEventListener('pointermove', mv); ruler.removeEventListener('pointerup', up); markers().sort((a, b) => a.b - b.b); T.save(); T.markersChanged(); };
      ruler.addEventListener('pointermove', mv); ruler.addEventListener('pointerup', up);
      return;
    }
    seek(snap(bOf(p.x), e));
    const mv = (ev) => seek(snap(bOf(local(ev, ruler).x), ev));
    const up = () => { ruler.removeEventListener('pointermove', mv); ruler.removeEventListener('pointerup', up); };
    ruler.addEventListener('pointermove', mv); ruler.addEventListener('pointerup', up);
  });
  ruler.addEventListener('dblclick', (e) => { const p = local(e, ruler), m = markerAt(p.x, p.y); if (m) renameMarker(m, xOf(m.b)); });
  ruler.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const p = local(e, ruler), m = markerAt(p.x, p.y);
    if (m) popMenu(e.clientX, e.clientY, [['Go to it', () => seek(m.b)], ['Rename', () => renameMarker(m, xOf(m.b))],
      ['Remove', () => { markers().splice(markers().indexOf(m), 1); T.save(); T.markersChanged(); }]]);
    else popMenu(e.clientX, e.clientY, [['A marker here', () => { seek(snap(bOf(p.x))); addMarker(); }]]);
  });

  /* ---------------------------------------------------------------- the rows: clips and keys */
  const rowAt = (y) => rows.find((r) => y >= r.y && y < r.y + r.h) || null;
  /* the keys a row shows: a lane its own, a layer row (and the Composition's) all of its controls' */
  const keysIn = (r) => r.type === 'lane' ? r.list.map((key) => ({ key, id: r.id, k: r.k })) :
    r.keyed ? r.keyed.flatMap((x) => x.list.map((key) => ({ key, id: x.id, k: x.k }))) : [];
  function keyAt(r, x) {
    let best = null, d = 7;
    for (const it of keysIn(r)) { const e = Math.abs(xOf(it.key.b) - x); if (e < d) { d = e; best = it; } }
    if (!best || r.type === 'lane') return best ? [best] : null;
    return keysIn(r).filter((it) => Math.abs(it.key.b - best.key.b) < 1e-6);     // a layer row: every key at that beat
  }
  const spanOf = (L) => [L.in || 0, L.out == null ? len() : L.out];
  function clipPart(r, x) {
    if (r.type !== 'layer') return null;
    const [a, b] = spanOf(r.L), xa = xOf(a), xb = xOf(b);
    if (Math.abs(x - xa) < 6) return 'in';
    if (Math.abs(x - xb) < 6) return 'out';
    if (x > xa && x < xb) return 'body';
    return null;
  }
  rowsC.addEventListener('pointermove', (e) => {
    if (e.buttons) return;
    const p = local(e, rowsC), r = rowAt(p.y);
    if (r && r.type === 'steps') { rowsC.style.cursor = p.y - r.y < STRIP ? (placeEdge(r.fx.play, p.x) ? 'ew-resize' : 'pointer') : view.ppb / 4 >= 3 ? 'cell' : 'pointer'; return; }
    if (r && r.type === 'looks') { const h = lookHit(r, p.x); rowsC.style.cursor = h && h.part === 'edge' ? 'ew-resize' : h && h.part === 'way' ? 'pointer' : h && h.i > 0 ? 'grab' : 'pointer'; return; }
    const th = r && !keyAt(r, p.x) && transAt(r, p.x);
    const part = r && !keyAt(r, p.x) && !th && clipPart(r, p.x);
    rowsC.style.cursor = r && keyAt(r, p.x) ? 'grab' : th ? (th.part === 'tbody' ? 'pointer' : 'ew-resize') : part === 'in' || part === 'out' ? 'ew-resize' : part === 'body' ? 'move' : '';
  });
  rowsC.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return;
    const p = local(e, rowsC), r = rowAt(p.y); if (!r) return;
    if (r.type === 'steps') { rowsC.focus({ preventScroll: true }); stepsDown(r, e, p); return; }
    rowsC.focus({ preventScroll: true });
    if (r.L && r.L.id !== C().sel && r.type === 'layer') T.select(r.L.id);
    const hit = keyAt(r, p.x);
    rowsC.setPointerCapture(e.pointerId);
    const x0 = p.x;
    if (r.type === 'looks') { dragLook(r, e, p); return; }
    if (hit) {
      // pick (Shift adds), then drag every picked key
      if (!hit.every((h) => sel.has(h.key))) { if (!e.shiftKey) sel.clear(); hit.forEach((h) => sel.add(h.key)); }
      else if (e.shiftKey) { hit.forEach((h) => sel.delete(h.key)); }
      const moving = allKeys().filter((it) => sel.has(it.key)).map((it) => ({ it, b0: it.key.b }));
      const anchor = hit[0].key.b;
      let moved = false;
      const mv = (ev) => {
        const q = local(ev, rowsC); if (!moved && Math.abs(q.x - x0) < 3) return; moved = true;
        const d = snap(anchor + (q.x - x0) / view.ppb, ev) - anchor;
        moving.forEach((m) => { m.it.key.b = Math.max(0, m.b0 + d); });
      };
      const up = () => {
        rowsC.removeEventListener('pointermove', mv); rowsC.removeEventListener('pointerup', up);
        const seen = new Set(); moving.forEach((m) => { const s = m.it.id + '|' + m.it.k; if (!seen.has(s)) { seen.add(s); dedupe(m.it.id, m.it.k); } });
        if (moved) changed(); else if (!e.shiftKey) seek(hit[0].key.b);
      };
      rowsC.addEventListener('pointermove', mv); rowsC.addEventListener('pointerup', up);
      return;
    }
    if (!e.shiftKey) sel.clear();
    const th = transAt(r, p.x);
    if (th) {
      const t = th.t, at0 = t.at, len0 = t.len, cx = e.clientX, cy = e.clientY;
      let moved = false;
      const mv = (ev) => {
        const q = local(ev, rowsC); if (!moved && Math.abs(q.x - x0) < 3) return; moved = true;
        const d = (q.x - x0) / view.ppb;
        if (th.part === 'tbody') moveCut(t, snap(at0 + d, ev));
        else { const edge = th.part === 'tout' ? at0 + len0 / 2 + d : at0 - len0 / 2 + d; t.len = Math.max(1 / 16, snap(Math.abs(edge - at0) * 2, ev) || 1 / 16); }
      };
      const up = () => { rowsC.removeEventListener('pointermove', mv); rowsC.removeEventListener('pointerup', up); if (moved) changed(); else openTrans(t, cx, cy); };
      rowsC.addEventListener('pointermove', mv); rowsC.addEventListener('pointerup', up);
      return;
    }
    const part = clipPart(r, p.x);
    if (part) {
      const L = r.L, [a0, b0] = spanOf(L), keys = part === 'body' ? keyedOf(C(), L).flatMap((x) => x.list.map((key) => ({ key, b: key.b }))) : [];
      const mk = markers().map((m) => ({ m, b: m.b })), lk = (part === 'body' ? L.looks || [] : []).concat(part === 'body' ? L.fx.flatMap((f) => (f.play && f.play.place ? f.play.place.slice(1) : [])) : []).map((x) => ({ x, b: x.b }));
      let moved = false;
      const mv = (ev) => {
        const q = local(ev, rowsC); if (!moved && Math.abs(q.x - x0) < 3) return; moved = true;
        const d = (q.x - x0) / view.ppb;
        if (part === 'in') { L.in = Math.max(0, Math.min(b0 - 0.25, snap(a0 + d, ev))); if (L.in === 0) delete L.in; }
        else if (part === 'out') { const o = Math.max(a0 + 0.25, snap(b0 + d, ev)); L.out = o >= len() ? null : o; }
        else {
          const dd = Math.max(-a0, snap(a0 + d, ev) - a0);
          L.in = a0 + dd; L.out = L.out == null && b0 + dd >= len() ? null : b0 + dd;
          if (L.out != null && L.out > len()) L.out = null;
          keys.forEach((x) => { x.key.b = Math.max(0, x.b + dd); });
          lk.forEach((q) => { q.x.b = Math.max(0, q.b + dd); });
        }
        void mk;
      };
      const up = () => { rowsC.removeEventListener('pointermove', mv); rowsC.removeEventListener('pointerup', up); if (moved) changed(); else seek(snap(bOf(p.x), e)); };
      rowsC.addEventListener('pointermove', mv); rowsC.addEventListener('pointerup', up);
      return;
    }
    // empty space: move the playhead
    seek(snap(bOf(p.x), e));
  });
  rowsC.addEventListener('dblclick', (e) => {
    const p = local(e, rowsC), r = rowAt(p.y);
    if (r && r.type === 'steps') return;
    if (r && r.type === 'looks') { const h = lookHit(r, p.x); if (h) renameLook(r.L, r.L.looks[h.i], e.clientX, e.clientY); return; }
    if (!r || r.type !== 'lane' || keyAt(r, p.x)) return;
    const b = snap(bOf(p.x), e), v = valueAt(r.list, b);
    if (v !== undefined) { setKey(C(), r.id, r.k, b, v); changed(); }
  });
  rowsC.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const p = local(e, rowsC), r = rowAt(p.y); if (!r) return;
    if (r.type === 'steps') { patMenu(r.fx, e.clientX, e.clientY, barOf(bOf(p.x))); return; }
    const hit = keyAt(r, p.x);
    if (hit) {
      if (!hit.every((h) => sel.has(h.key))) { sel.clear(); hit.forEach((h) => sel.add(h.key)); }
      const picked = allKeys().filter((it) => sel.has(it.key));
      keyMenu(e.clientX, e.clientY, picked, r.type === 'lane' ? r : null);
    } else if (r.type === 'looks') { const h = lookHit(r, p.x); if (h) lookItem(r.L, h, e.clientX, e.clientY, snap(bOf(p.x)));
    } else if (r.type === 'layer') {
      const L = r.L, th = transAt(r, p.x);
      if (th) { openTrans(th.t, e.clientX, e.clientY); return; }
      const cur = intoOf(C(), L.id);
      popMenu(e.clientX, e.clientY, [['Starts here', () => { L.in = Math.max(0, snap(bOf(p.x))); if (L.out != null && L.out <= L.in) L.out = null; changed(); }],
        ['Ends here', () => { const o = snap(bOf(p.x)); L.out = o > (L.in || 0) ? o : null; changed(); }],
        ['Whole piece', () => { delete L.in; L.out = null; changed(); }],
        ['Split here', () => T.split && T.split(L.id, snap(bOf(p.x)))],
        ['Add a look here…', () => lookMenu(L, e.clientX, e.clientY, snap(bOf(p.x)))],
        null, ['Way in (a transition at its start)']].concat(KINDS.map(([k, n]) => [n, () => addTrans(L, k, e.clientX, e.clientY), cur && cur.kind === k]))
        .concat(cur ? [['Remove its way in', () => removeTrans(cur)]] : []));
    } else if (r.type === 'lane') loopMenu(e.clientX, e.clientY, r.id, r.k);
  });
  function allKeys() {
    const out = [], ks = C().keys || {};
    for (const id in ks) for (const k in ks[id]) ks[id][k].forEach((key) => out.push({ key, id, k }));
    return out;
  }
  function dedupe(id, k) {
    const l = keysOf(C(), id, k); if (!l) return;
    l.sort((a, b) => a.b - b.b);
    for (let i = l.length - 1; i > 0; i--) if (Math.abs(l[i].b - l[i - 1].b) < 1e-6) l.splice(sel.has(l[i]) ? i - 1 : i, 1);
  }
  function removePicked() {
    allKeys().filter((it) => sel.has(it.key)).forEach((it) => { const l = keysOf(C(), it.id, it.k); l.splice(l.indexOf(it.key), 1); tidy(C(), it.id, it.k); });
    sel.clear(); changed();
  }
  rowsC.tabIndex = 0;
  rowsC.addEventListener('keydown', (e) => { if ((e.key === 'Delete' || e.key === 'Backspace') && sel.size) { e.preventDefault(); e.stopPropagation(); removePicked(); } });

  /* ---------------------------------------------------------------- a key's ease: the presets, or its own curve */
  function keyMenu(x, y, picked, lane) {
    const cur = picked[0].key, curE = cur.e || 'smooth';
    const set = (v) => { picked.forEach((it) => { it.key.e = v; delete it.key.bz; }); changed(); };
    popMenu(x, y, [['Ease to the next key']].concat(EASES.map(([v, n]) => [n, () => set(v), v === curE]))
      .concat([['Own curve…', () => openEase(picked, x, y), curE === 'curve'], null])
      .concat(lane ? [['Loop…', () => loopMenu(x, y, lane.id, lane.k)]] : [])
      .concat([['Remove', () => removePicked()]]));
  }
  /* after a control's last key: hold, loop or there and back, over all its keys or the last few */
  function loopMenu(x, y, id, k) {
    const lp = loopOf(C(), id, k) || { m: 'off', n: 0 }, n = (keysOf(C(), id, k) || []).length;
    const set = (o) => { setLoop(C(), id, k, Object.assign({}, lp, o)); changed(); };
    const items = [['After its last key'], ['Holds', () => set({ m: 'off' }), lp.m === 'off'], ['Loops', () => set({ m: 'loop' }), lp.m === 'loop'],
      ['Goes there and back', () => set({ m: 'pingpong' }), lp.m === 'pingpong']];
    if (n > 2) {
      items.push(null, ['Round its']);
      items.push(['Keys, all ' + n, () => set({ n: 0 }), !(lp.n >= 2 && lp.n < n)]);
      for (let i = 2; i < n && i <= 6; i++) items.push(['Last ' + i + ' keys', () => set({ n: i }), lp.n === i]);
    }
    popMenu(x, y, items);
  }

  let ease = null;
  const closeEase = () => { if (ease) { ease.el.remove(); cancelAnimationFrame(ease.raf); ease = null; } };
  document.addEventListener('pointerdown', (e) => { if (ease && !ease.el.contains(e.target)) closeEase(); }, true);
  /* the curve editor: the two handles of the key's curve (drag them), the presets, and a dot running along it */
  function openEase(picked, x, y, title) {
    closeMenu(); closeEase();
    const key = picked[0].key, el2 = document.createElement('div');
    el2.className = 'tl-pop tl-ease'; el2.setAttribute('role', 'dialog'); el2.setAttribute('aria-label', 'Ease curve');
    el2.innerHTML = `<div class="tl-ph"><b>${title || 'Ease to the next key'}</b><span>${picked.length > 1 ? picked.length + ' keys' : ''}</span></div>
      <canvas width="232" height="184"></canvas><div class="tl-chips"></div>
      <div class="tl-pnote">Drag the two handles. Above the top or under the bottom, the value overshoots on its way.</div>`;
    document.body.appendChild(el2);
    const cv = el2.querySelector('canvas'), chips = el2.querySelector('.tl-chips');
    const CW = 232, CH = 184, PAD = 18, Y0 = -0.6, Y1 = 1.6;
    const px = (u) => PAD + u * (CW - PAD * 2), py = (v) => CH - PAD - (v - Y0) / (Y1 - Y0) * (CH - PAD * 2);
    const ux = (X) => (X - PAD) / (CW - PAD * 2), vy = (Y) => Y0 + (CH - PAD - Y) / (CH - PAD * 2) * (Y1 - Y0);
    const apply = (fn) => { picked.forEach((it) => fn(it.key)); T.save(); T.keysChanged(); paintChips(); };
    function paintChips() {
      chips.textContent = '';
      EASES.concat([['curve', 'Own curve']]).forEach(([v, n]) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'tl-chip'; b.textContent = n;
        b.setAttribute('aria-pressed', String((key.e || 'smooth') === v));
        b.onclick = () => apply((k) => { if (v === 'curve') { k.bz = (bzOf(key) || [1 / 3, 0, 2 / 3, 1]).slice(); k.e = 'curve'; } else { k.e = v; delete k.bz; } });
        chips.appendChild(b);
      });
    }
    paintChips();
    const g = cv.getContext('2d'), dpr2 = Math.min(devicePixelRatio || 1, 2);
    cv.width = CW * dpr2; cv.height = CH * dpr2; cv.style.width = CW + 'px'; cv.style.height = CH + 'px';
    function paint(t) {
      g.setTransform(dpr2, 0, 0, dpr2, 0, 0); g.clearRect(0, 0, CW, CH);
      g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 1;
      [0, 1].forEach((v) => { g.beginPath(); g.moveTo(PAD, py(v) + 0.5); g.lineTo(CW - PAD, py(v) + 0.5); g.stroke(); });
      [0, 1].forEach((u) => { g.beginPath(); g.moveTo(px(u) + 0.5, PAD / 2); g.lineTo(px(u) + 0.5, CH - PAD / 2); g.stroke(); });
      const bz = bzOf(key);
      if (bz) {
        g.strokeStyle = 'rgba(255,255,255,0.35)';
        g.beginPath(); g.moveTo(px(0), py(0)); g.lineTo(px(bz[0]), py(bz[1])); g.stroke();
        g.beginPath(); g.moveTo(px(1), py(1)); g.lineTo(px(bz[2]), py(bz[3])); g.stroke();
      }
      g.strokeStyle = INK; g.lineWidth = 2; g.beginPath();
      for (let i = 0; i <= 120; i++) { const u = i / 120, v = easeAt(key, u); if (i) g.lineTo(px(u), py(v)); else g.moveTo(px(u), py(v)); }
      g.stroke();
      if (bz) [[bz[0], bz[1]], [bz[2], bz[3]]].forEach(([u, v]) => { g.fillStyle = '#f0d88e'; g.beginPath(); g.arc(px(u), py(v), 5.5, 0, 7); g.fill(); });
      // a dot running along the curve, and its value on the right edge
      const u = ((t / 1400) % 1.3) / 1.3, w = Math.min(1, u), v = easeAt(key, w);
      g.fillStyle = INK; g.beginPath(); g.arc(px(w), py(v), 3, 0, 7); g.fill();
      g.fillStyle = '#a3d2e3'; g.fillRect(CW - 7, py(v) - 3, 5, 6);
    }
    const loop = (t) => { if (!ease) return; paint(t); ease.raf = requestAnimationFrame(loop); };
    ease = { el: el2, raf: requestAnimationFrame(loop) };
    cv.addEventListener('pointerdown', (e) => {
      const r = cv.getBoundingClientRect(), X = e.clientX - r.left, Y = e.clientY - r.top;
      let bz = bzOf(key) || [1 / 3, 0, 2 / 3, 1];
      const d1 = Math.hypot(X - px(bz[0]), Y - py(bz[1])), d2 = Math.hypot(X - px(bz[2]), Y - py(bz[3]));
      const h = d1 <= d2 ? 0 : 2;
      cv.setPointerCapture(e.pointerId);
      const mv = (ev) => {
        const q = cv.getBoundingClientRect(), u = Math.max(0, Math.min(1, ux(ev.clientX - q.left))), v = Math.max(Y0, Math.min(Y1, vy(ev.clientY - q.top)));
        bz = bz.slice(); bz[h] = Math.round(u * 100) / 100; bz[h + 1] = Math.round(v * 100) / 100;
        apply((k) => { k.e = 'curve'; k.bz = bz.slice(); });
      };
      mv(e);
      const up = () => { cv.removeEventListener('pointermove', mv); cv.removeEventListener('pointerup', up); };
      cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', up);
    });
    el2.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeEase(); } });
    const w = el2.offsetWidth, hh = el2.offsetHeight;
    Object.assign(el2.style, { left: Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px', top: Math.max(8, Math.min(y - hh - 8, innerHeight - hh - 8)) + 'px' });
  }

  /* ---------------------------------------------------------------- transitions on the clips */
  const transOf = () => (C().trans = C().trans || []);
  const TR_DEF = { strobe: [2, 0.25], glitch: [1, 0.125], fade: [2, 0.25], blocks: [2, 0.25], wipe: [1, 0.25], flash: [1, 0.25], zoom: [1, 0.25], push: [1, 0.25] };
  function transAt(r, x) {
    if (r.type !== 'layer') return null;
    for (const t of C().trans || []) {
      if (t.b !== r.L.id && t.a !== r.L.id) continue;
      const [a, b] = trSpan(t), xa = xOf(a), xb = xOf(b);
      if (Math.abs(x - xa) < 5) return { t, part: 'tin' };
      if (Math.abs(x - xb) < 5) return { t, part: 'tout' };
      if (x > xa && x < xb) return { t, part: 'tbody' };
    }
    return null;
  }
  /* a way in at the start of L's clip; the layer whose clip ends there (within a beat) hands over to it */
  function addTrans(L, kind, x, y) {
    const c = C(), at = L.in || 0;
    let t = intoOf(c, L.id);
    if (!t) {
      const A = outgoingFor(c, L);
      c.n = (c.n || 0) + 1;
      t = { id: 't' + c.n, at, len: TR_DEF[kind][0], kind, a: A ? A.id : null, b: L.id, rate: TR_DEF[kind][1], dir: 'left' };
      if (A) A.out = at;
      transOf().push(t);
    } else { t.kind = kind; t.rate = TR_DEF[kind][1]; }
    changed();
    if (x != null) setTimeout(() => openTrans(t, x, y), 0);
  }
  function removeTrans(t) { const l = transOf(), i = l.indexOf(t); if (i >= 0) l.splice(i, 1); closeTr(); changed(); }
  function moveCut(t, at) {
    const c = C(); t.at = Math.max(0, at);
    const B = T.findLayer(c, t.b), A = t.a && T.findLayer(c, t.a);
    if (B) { if (t.at > 0) B.in = t.at; else delete B.in; if (B.out != null && B.out <= t.at) B.out = t.at + 0.25; }
    if (A) { A.out = t.at; if ((A.in || 0) >= t.at) A.in = Math.max(0, t.at - 0.25); }
  }
  let trPop = null;
  const closeTr = () => { if (trPop) { trPop.remove(); trPop = null; } };
  document.addEventListener('pointerdown', (e) => { if (trPop && !trPop.contains(e.target) && !(menu && menu.contains(e.target))) closeTr(); }, true);
  function openTrans(t, x, y) {
    closeMenu(); closeTr();
    const c = C(), B = T.findLayer(c, t.b);
    const el2 = document.createElement('div'); el2.className = 'tl-pop tl-trp'; el2.setAttribute('role', 'dialog'); el2.setAttribute('aria-label', 'Transition');
    trPop = el2;
    const opt = (list, cur) => list.map(([v, n]) => `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${n}</option>`).join('');
    const lens = [[0.25, '¼ beat'], [0.5, '½ beat'], [1, '1 beat'], [2, '2 beats'], [4, '1 bar'], [8, '2 bars'], [16, '4 bars']];
    if (!lens.some((l) => l[0] === t.len)) lens.push([t.len, t.len + ' beats']);
    const rates = [[1 / 32, '1/128'], [1 / 16, '1/64'], [0.125, '1/32'], [0.25, '1/16'], [0.5, '1/8'], [1, '1/4']];
    const froms = [['', 'Whatever is under it']].concat(c.layers.filter((l) => l.id !== t.b).map((l) => [l.id, l.name]).reverse());
    el2.innerHTML = `<div class="tl-ph"><b>Way into ${esc(B ? B.name : '')}</b><span></span></div>
      <div class="tl-chips">${KINDS.map(([k, n, tip]) => `<button type="button" class="tl-chip" data-k="${k}" title="${esc(tip)}" aria-pressed="${t.kind === k}">${n}</button>`).join('')}</div>
      <label class="tl-plab">From <select data-f="a">${opt(froms, t.a || '')}</select></label>
      <label class="tl-plab">Lasts <select data-f="len">${opt(lens, t.len)}</select></label>
      <label class="tl-plab" data-show="strobe glitch">Each flip <select data-f="rate">${opt(rates, t.rate)}</select></label>
      <label class="tl-plab" data-show="wipe push">Comes in <select data-f="dir">${opt(DIRS, t.dir || 'left')}</select></label>
      <div class="tl-pnote"></div>
      <div class="tl-pbtns"><button type="button" class="tl-tb" data-x="go">Play it</button><button type="button" class="tl-tb" data-x="rm">Remove</button></div>`;
    document.body.appendChild(el2);
    const note = el2.querySelector('.tl-pnote');
    const sync = () => {
      el2.querySelectorAll('[data-k]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === t.kind)));
      el2.querySelectorAll('[data-show]').forEach((l) => { l.hidden = !l.dataset.show.split(' ').includes(t.kind); });
      const A = t.a && T.findLayer(C(), t.a);
      note.textContent = (KINDS.find((k) => k[0] === t.kind) || [])[2] + (A ? ' ' + A.name + ' ends at the cut.' : ' Nothing ends at the cut: pick a layer in From to hand over from it.');
    };
    sync();
    el2.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k) { t.kind = b.dataset.k; if (t.kind === 'strobe' || t.kind === 'glitch') t.rate = t.rate || TR_DEF[t.kind][1]; changed(); sync(); }
      else if (b.dataset.x === 'rm') removeTrans(t);
      else if (b.dataset.x === 'go') { const [a] = trSpan(t); seek(Math.max(0, a - 1)); if (!T.clock.playing) T.togglePlay(); }
    });
    el2.addEventListener('change', (e) => {
      const f = e.target.dataset.f; if (!f) return;
      const v = e.target.value;
      if (f === 'a') {
        const old = t.a && T.findLayer(C(), t.a); void old;
        t.a = v || null;
        const A = t.a && T.findLayer(C(), t.a); if (A) { A.out = t.at; if ((A.in || 0) >= t.at) delete A.in; }
      } else if (f === 'dir') t.dir = v; else t[f] = +v;
      changed(); sync();
    });
    el2.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') closeTr(); });
    const w = el2.offsetWidth, hh = el2.offsetHeight;
    Object.assign(el2.style, { left: Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px', top: Math.max(8, Math.min(y - hh - 8, innerHeight - hh - 8)) + 'px' });
  }
  /* ---------------------------------------------------------------- looks: presets as blocks under the layer, ways between them */
  const lookEnd = (L, i) => (L.looks[i + 1] ? L.looks[i + 1].b : spanOf(L)[1]);
  const lookStart = (L, i) => (i ? L.looks[i].b : L.in || 0);
  const WAYS = [['cut', 'Cut', 'The new look from that beat on.'], ['morph', 'Morph', 'Every number and colour glides to its new value.']].concat(KINDS);
  const WAY_NAME = Object.fromEntries(WAYS.map((k) => [k[0], k[1]]));
  /* what is under x: the edge between two looks, a way, or a look */
  function lookHit(r, x) {
    const L = r.L; if (!hasLooks(L)) return null;
    for (let i = 1; i < L.looks.length; i++) if (Math.abs(x - xOf(L.looks[i].b)) < 5) return { i, part: 'edge' };
    for (let i = 1; i < L.looks.length; i++) { const s = waySpan(L, i, spanOf(L)[1]); if (s && x > xOf(s[0]) && x < xOf(s[1])) return { i, part: 'way' }; }
    return { i: lookAt(L, Math.max(0, bOf(x))), part: 'body' };
  }
  const looksDone = (L) => { changed(); T.looksChanged(L); };
  /* the menu of looks to add at beat b, or to put in place of bl */
  function lookMenu(L, x, y, b, bl) {
    const { built, yours } = T.looksFor(L);
    const pick = (src) => {
      const part = T.lookPart(L, src); if (!part) return;
      if (bl) setLook(bl, part); else { const n = addLook(C(), L, b, part); if (L.looks.length === 2 && L.looks[0] === n) void n; }
      if (T.clock.beats < b || !bl) seek(Math.max(b, 0));
      looksDone(L);
    };
    popMenu(x, y, [[bl ? 'Put in its place' : 'A look at ' + posText(b).split('  ')[0]]]
      .concat(bl ? [] : [['The same settings, to change here', () => pick(null)]])
      .concat([['Nothing (the layer is off)', () => { if (bl) bl.off = true; else addLook(C(), L, b, { name: 'Off', off: true }); looksDone(L); }, !!(bl && bl.off)]])
      .concat(built.length ? [null, ['Presets']] : [], built.map(([id, n]) => [n, () => pick(id), !!bl && bl.src === id]))
      .concat(yours.length ? [null, ['Yours']] : [], yours.map(([id, n]) => [n, () => pick(id), !!bl && bl.src === id])));
  }
  function lookItem(L, h, x, y, b) {
    const bl = L.looks[h.i], w = bl.way || {};
    if (h.part !== 'body' && h.i) { openWay(L, bl, x, y); return; }
    popMenu(x, y, [[bl.name + (bl.edited ? ' (changed)' : '')], ['Put another in its place…', () => lookMenu(L, x, y, b, bl)], ['Add a look here…', () => lookMenu(L, x, y, b)],
      ['Rename', () => renameLook(L, bl, x, y)], ['Save as a look of yours', () => { T.saveLook(L, bl.name, bl); looksDone(L); }]]
      .concat(h.i ? [null, ['Way in']] : [], h.i ? WAYS.map(([k, n]) => [n, () => { setWay(bl, k); looksDone(L); if (k !== 'cut') openWay(L, bl, x, y); }, (w.kind || 'cut') === k]) : [])
      .concat([null, [L.looks.length <= 2 ? 'Remove (the other look stays on the layer)' : 'Remove', () => { removeLook(L, bl); looksDone(L); }]]));
  }
  function setWay(bl, kind) {
    const w = bl.way = Object.assign({ len: 2, pos: 'across', e: 'smooth', sw: 0.5, rate: 0.25, dir: 'left' }, bl.way), was = w.kind;
    w.kind = kind;
    if (kind !== was && kind === 'morph' && !(was && was !== 'cut')) { w.len = 4; w.pos = 'after'; } else if (kind !== was && (!was || was === 'cut') && TR_DEF[kind]) { w.len = TR_DEF[kind][0]; w.rate = TR_DEF[kind][1]; w.pos = 'across'; }
    else if (kind !== was && TR_DEF[kind]) w.rate = TR_DEF[kind][1];
  }
  function renameLook(L, bl, x, y) {
    const inp = document.createElement('input'); inp.className = 'tl-rename tl-mren'; inp.value = bl.name; inp.maxLength = 40; inp.setAttribute('aria-label', 'Name of the look');
    Object.assign(inp.style, { left: Math.min(x, innerWidth - 170) + 'px', top: (y - 11) + 'px' });
    document.body.appendChild(inp); inp.focus(); inp.select(); let gone = false;
    const done = (ok) => { if (gone) return; gone = true; if (ok && inp.value.trim() && inp.value.trim() !== bl.name) { bl.name = inp.value.trim(); if (bl.src && bl.src[0] === 'u') bl.src = null; looksDone(L); } inp.remove(); };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
    inp.addEventListener('blur', () => done(true));
  }
  /* drag the edge: where the look starts; drag the look: it moves whole; a click goes to it, on a way opens it */
  function dragLook(r, e, p) {
    const L = r.L, h = lookHit(r, p.x), bl = L.looks[h.i], x0 = p.x, cx = e.clientX, cy = e.clientY, l = L.looks, i = h.i;
    if (L.id !== C().sel) T.select(L.id);
    const a0 = bl.b, n0 = l[i + 1] ? l[i + 1].b : null, lo = (i > 1 ? l[i - 1].b : L.in || 0) + 0.25, hi = h.part === 'body' ? (l[i + 2] ? l[i + 2].b : spanOf(L)[1]) - 0.25 : lookEnd(L, i) - 0.25;
    let moved = false;
    const mv = (ev) => {
      const q = local(ev, rowsC); if (!moved && Math.abs(q.x - x0) < 3) return; if (!i) return; moved = true;
      let d = snap(a0 + (q.x - x0) / view.ppb, ev) - a0;
      if (h.part === 'body') { d = Math.max(lo - a0, Math.min(d, n0 != null ? hi - n0 : hi - a0)); bl.b = a0 + d; if (n0 != null) l[i + 1].b = n0 + d; }
      else bl.b = Math.max(lo, Math.min(hi, a0 + d));
    };
    const up = (ev) => {
      mv(ev);                                        // (a busy page can hand over the last move only here)
      rowsC.removeEventListener('pointermove', mv); rowsC.removeEventListener('pointerup', up);
      if (moved) looksDone(L);
      else if (h.part !== 'body' && i) openWay(L, bl, cx, cy);
      else if (lookAt(L, T.clock.beats) !== i || T.clock.beats < lookStart(L, i)) { const s = waySpan(L, i, spanOf(L)[1]); seek(Math.max(lookStart(L, i), s ? s[1] : 0)); }
      else seek(snap(bOf(p.x), e));
    };
    rowsC.addEventListener('pointermove', mv); rowsC.addEventListener('pointerup', up);
  }
  /* the way into a look: which, how long, where it sits round the cut, a morph's ease and when its choices switch */
  function openWay(L, bl, x, y) {
    closeMenu(); closeTr();
    const el2 = document.createElement('div'); el2.className = 'tl-pop tl-trp'; el2.setAttribute('role', 'dialog'); el2.setAttribute('aria-label', 'Way into the look');
    trPop = el2; if (!bl.way) setWay(bl, 'cut');
    const w = bl.way, i = () => L.looks.indexOf(bl);
    const opt = (list, cur) => list.map(([v, n]) => `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${n}</option>`).join('');
    const lens = [[0.25, '¼ beat'], [0.5, '½ beat'], [1, '1 beat'], [2, '2 beats'], [4, '1 bar'], [8, '2 bars'], [16, '4 bars'], [32, '8 bars']];
    if (!lens.some((l) => l[0] === w.len)) lens.push([w.len, w.len + ' beats']);
    el2.innerHTML = `<div class="tl-ph"><b>Into ${esc(bl.name)}</b><span>${esc((L.looks[i() - 1] || {}).name ? 'from ' + L.looks[i() - 1].name : '')}</span></div>
      <div class="tl-chips">${WAYS.filter(([k]) => L.kind !== 'adjust' || k === 'cut' || k === 'morph').map(([k, n, tip]) => `<button type="button" class="tl-chip" data-k="${k}" title="${esc(tip)}">${n}</button>`).join('')}</div>
      <label class="tl-plab" data-hide="cut">Lasts <select data-f="len">${opt(lens, w.len)}</select></label>
      <label class="tl-plab" data-hide="cut">Sits <select data-f="pos">${opt([['before', 'Before the cut'], ['across', 'Across the cut'], ['after', 'After the cut']], w.pos)}</select></label>
      <label class="tl-plab" data-show="morph">Ease <select data-f="e">${opt(EASES.filter((q) => q[0] !== 'hold').map((q) => [q[0], q[1]]).concat([['curve', 'Own curve…']]), w.e || 'smooth')}</select></label>
      <label class="tl-plab" data-show="morph">Choices switch at <span class="tl-swv"></span><input data-f="sw" type="range" min="0" max="1" step="0.01" value="${w.sw}"></label>
      <label class="tl-plab" data-show="strobe glitch">Each flip <select data-f="rate">${opt([[1 / 32, '1/128'], [1 / 16, '1/64'], [0.125, '1/32'], [0.25, '1/16'], [0.5, '1/8'], [1, '1/4']], w.rate)}</select></label>
      <label class="tl-plab" data-show="wipe push">Comes in <select data-f="dir">${opt(DIRS, w.dir || 'left')}</select></label>
      <div class="tl-pnote"></div>
      <div class="tl-pbtns"><button type="button" class="tl-tb" data-x="go">Play it</button></div>`;
    document.body.appendChild(el2);
    const place = () => { const ww = el2.offsetWidth, hh = el2.offsetHeight; Object.assign(el2.style, { left: Math.max(8, Math.min(x, innerWidth - ww - 8)) + 'px', top: Math.max(8, Math.min(y - hh - 8, innerHeight - hh - 8)) + 'px' }); };
    const sync = () => {
      el2.querySelectorAll('[data-k]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === w.kind)));
      el2.querySelectorAll('[data-show]').forEach((l) => { l.hidden = !l.dataset.show.split(' ').includes(w.kind); });
      el2.querySelectorAll('[data-hide]').forEach((l) => { l.hidden = l.dataset.hide === w.kind; });
      el2.querySelector('[data-f=len]').value = String(w.len); el2.querySelector('[data-f=pos]').value = w.pos; el2.querySelector('.tl-swv').textContent = Math.round(w.sw * 100) + '%';
      const hard = w.kind === 'morph' && i() > 0 ? T.hardNames(L, i()) : [];
      el2.querySelector('.tl-pnote').textContent = (WAYS.find((k) => k[0] === w.kind) || [])[2] + (!hard.length ? '' : ' Can\'t glide, so ' + (hard.length > 1 ? 'they switch' : 'it switches') + ' on the way: ' + hard.slice(0, 5).join(', ') + (hard.length > 5 ? ' and ' + (hard.length - 5) + ' more' : '') + '. A Glitch or a Flash hides that better.');
      place();
    };
    sync();
    el2.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k) { setWay(bl, b.dataset.k); changed(); sync(); }
      else if (b.dataset.x === 'go') { const s = waySpan(L, i(), spanOf(L)[1]) || [bl.b]; seek(Math.max(0, s[0] - 1)); if (!T.clock.playing) T.togglePlay(); }
    });
    el2.addEventListener('input', (e) => { if (e.target.dataset.f === 'sw') { w.sw = +e.target.value; el2.querySelector('.tl-swv').textContent = Math.round(w.sw * 100) + '%'; T.save(); } });
    el2.addEventListener('change', (e) => {
      const f = e.target.dataset.f; if (!f) return; const v = e.target.value;
      if (f === 'e') { w.e = v; if (v === 'curve') { w.bz = w.bz || [1 / 3, 0, 2 / 3, 1]; changed(); closeTr(); openEase([{ key: w }], x, y, 'Ease of the morph'); return; } delete w.bz; }
      else if (f === 'pos' || f === 'dir') w[f] = v; else w[f] = +v;
      changed(); sync();
    });
    el2.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') closeTr(); });
  }
  function drawLooks(g, r, y, h) {
    const L = r.L, l = L.looks || [], here = lookAt(L, T.clock.beats), edited = l.length > 1 ? T.lookEdited(L) : null, tint = tintOf(L), F = col('--ctl-font', 'system-ui'), end = spanOf(L)[1];
    l.forEach((bl, i) => {
      const x1 = xOf(lookStart(L, i)), x2 = xOf(lookEnd(L, i)); if (x2 < 0 || x1 > W || x2 - x1 < 1) return;
      g.globalAlpha = L.on ? (i === here ? 0.34 : 0.16) : 0.08; g.fillStyle = tint; rr(g, x1 + 1, y + 3, x2 - x1 - 2, h - 6, 3); g.fill();
      g.globalAlpha = L.on ? 1 : 0.4;
      if (bl === edited) { g.strokeStyle = INK; g.lineWidth = 1; rr(g, x1 + 1.5, y + 3.5, x2 - x1 - 3, h - 7, 3); g.stroke(); }      // the one the inspector changes
      const s = waySpan(L, i, end), s2 = waySpan(L, i + 1, end), lx = Math.max(s ? xOf(s[1]) : x1, x1, 0) + 6, rx = (s2 ? Math.min(xOf(s2[0]), x2) : x2) - 5;
      if (rx - lx > 14) { g.save(); g.beginPath(); g.rect(lx, y, rx - lx, h); g.clip(); g.fillStyle = i === here ? INK : INK2; g.font = '11px ' + F; g.textBaseline = 'middle'; g.fillText((bl.off ? 'Off' : bl.name) + (bl.edited ? ' •' : ''), lx, y + h / 2 + 0.5); g.restore(); }
    });
    for (let i = 1; i < l.length; i++) {
      const s = waySpan(L, i, end), xc = Math.round(xOf(l[i].b)) + 0.5;
      if (s) {
        const x1 = xOf(s[0]), x2 = xOf(s[1]), hy = y + 3, hh = h - 6;
        g.save(); rr(g, x1, hy, x2 - x1, hh, 3); g.clip(); g.fillStyle = BG; g.fillRect(x1, hy, x2 - x1, hh); g.fillStyle = 'rgba(240,216,142,0.24)'; g.fillRect(x1, hy, x2 - x1, hh);
        if (l[i].way.kind === 'morph') {       // its ease, drawn
          g.strokeStyle = 'rgba(240,216,142,0.55)'; g.lineWidth = 1.5; g.beginPath();
          for (let q = 0; q <= 40; q++) { const v = easeAt(l[i].way, q / 40), X = x1 + (x2 - x1) * q / 40, Y = hy + hh - 2 - v * (hh - 4); if (q) g.lineTo(X, Y); else g.moveTo(X, Y); } g.stroke();
        } else { g.strokeStyle = 'rgba(240,216,142,0.45)'; g.lineWidth = 1; for (let sx = x1 - h; sx < x2 + h; sx += 6) { g.beginPath(); g.moveTo(sx, y + h); g.lineTo(sx + h, y); g.stroke(); } }
        if (x2 - x1 > 34) { g.fillStyle = '#f0d88e'; g.font = '600 10.5px ' + F; g.textBaseline = 'middle'; g.fillText(WAY_NAME[l[i].way.kind] || '', x1 + 5, y + h / 2 + 0.5); }
        g.restore(); g.strokeStyle = 'rgba(240,216,142,0.8)'; g.lineWidth = 1; rr(g, x1 + 0.5, hy + 0.5, x2 - x1 - 1, hh - 1, 3); g.stroke();
      }
      g.strokeStyle = INK2; g.lineWidth = 1; g.beginPath(); g.moveTo(xc, y + 3); g.lineTo(xc, y + h - 3); g.stroke();
    }
    g.globalAlpha = 1;
  }

  /* ---------------------------------------------------------------- patterns: when an effect plays (core/play.js) */
  const barOf = (b) => Math.max(0, Math.floor(b / 4 + 1e-6) * 4);
  const placeEdge = (p, x) => { for (let i = 1; i < p.place.length; i++) if (Math.abs(x - xOf(p.place[i].b)) < 5) return i; return 0; };
  const patsDone = (fx) => { changed(); T.stepsChanged(fx); };
  /* which pattern goes round from beat b on, and what can be done with it */
  function patMenu(fx, x, y, b) {
    const p = fx.play, i = placeAt(p, b), cur = p.place[i], pat = patOf(p, cur.p), go = (id) => { placePat(p, b, id); patsDone(fx); };
    popMenu(x, y, [['From bar ' + (Math.floor(b / 4) + 1) + ' on']]
      .concat(p.pats.map((q) => ['Pattern ' + q.id, () => go(q.id), q.id === cur.p]))
      .concat([['All the time', () => go('*'), cur.p === '*'], ['On hits', () => go('!'), cur.p === '!'], ['Nothing', () => go(null), cur.p == null], ['A new pattern' + (pat ? ', from ' + pat.id : ''), () => go(addPat(p, pat).id)]])
      .concat(pat ? [null, ['Pattern ' + pat.id + ' is']] : [], pat ? [[1, '1 bar'], [2, '2 bars'], [4, '4 bars']].map(([n, l]) => [l + ' long', () => { setBars(pat, n); patsDone(fx); }, pat.bars === n]) : [])
      .concat(pat ? [['Clear its steps', () => { pat.s = '0'.repeat(pat.bars * 16); patsDone(fx); }]] : [])
      .concat(pat && p.pats.length > 1 ? [['Delete pattern ' + pat.id, () => { removePat(p, pat.id); patsDone(fx); }]] : [])
      .concat(i ? [null, ['Remove this change', () => { p.place.splice(i, 1); joinPlaces(p); patsDone(fx); }]] : []));
  }
  /* the strip: click for the menu, drag where a pattern starts. The steps: click and draw (steps.js painter); too small to hit, the
     effect opens in the inspector instead */
  function stepsDown(r, e, p) {
    const fx = r.fx, q = fx.play, cx = e.clientX, cy = e.clientY;
    if (p.y - r.y >= STRIP) { if (view.ppb / 4 < 3) T.showFx(r.owner, fx); return; }
    const i = placeEdge(q, p.x), pl = q.place[i], b0 = pl.b, x0 = p.x, lo = i ? q.place[i - 1].b : 0; let moved = false;
    rowsC.setPointerCapture(e.pointerId);
    const mv = (ev) => {
      const w = local(ev, rowsC); if (!i || (!moved && Math.abs(w.x - x0) < 3)) return; moved = true;
      const s = ev.shiftKey ? 1 : 4, hi = q.place[i + 1] ? q.place[i + 1].b : 1e9; pl.b = Math.max(lo + s, Math.min(hi - s, Math.round((b0 + (w.x - x0) / view.ppb) / s) * s));
    };
    const up = (ev) => { mv(ev); rowsC.removeEventListener('pointermove', mv); rowsC.removeEventListener('pointerup', up); if (moved) { joinPlaces(q); patsDone(fx); } else patMenu(fx, cx, cy, barOf(bOf(p.x))); };
    rowsC.addEventListener('pointermove', mv); rowsC.addEventListener('pointerup', up);
  }
  let paintFx = null;                                      // the effect whose steps are being drawn
  const stepUnder = (e) => { const p = local(e, rowsC); return Math.floor(bOf(p.x) * 4 + 1e-4); };
  painter(rowsC, (e) => {
    if (!e.type || e.type === 'pointerdown') {
      const p = local(e, rowsC), r = rowAt(p.y); paintFx = r && r.type === 'steps' && p.y - r.y >= STRIP && view.ppb / 4 >= 3 && e.button !== 2 ? r.fx : null;
      if (!paintFx) return -1;
    }
    const k = stepUnder(e); return paintFx && k >= 0 && stepAt(paintFx.play, k).pat ? k : -1;
  }, (k) => stepAt(paintFx.play, k).lv, (k, lv) => { const s = stepAt(paintFx.play, k); if (s.pat) setStep(s.pat, s.i, lv); }, () => { const f = paintFx; paintFx = null; if (f) patsDone(f); });
  function drawSteps(g, r, y, h) {
    const p = r.fx.play, F = col('--ctl-font', 'system-ui'), lv = T.engine.live.get(r.fx.id), on = (lv && lv.__on != null ? lv.__on : r.fx.on) && (!r.L || r.L.on), tint = r.L ? tintOf(r.L) : '#a3d2e3', end = len();
    const [a, b] = r.L ? spanOf(r.L) : [0, end], step = view.ppb / 4, k1 = Math.floor(T.clock.beats * 4 + 1e-4), top = y + STRIP + 2, H = h - STRIP - 5;
    p.place.forEach((q, i) => {
      const x1 = xOf(q.b), x2 = xOf(p.place[i + 1] ? p.place[i + 1].b : end); if (x2 < 0 || x1 > W) return;
      const pat = patOf(p, q.p), word = q.p === '*' ? 'All the time' : q.p === '!' ? 'On hits' : '';
      g.globalAlpha = on ? (pat || word ? 0.22 : 0.07) : 0.07; g.fillStyle = tint; rr(g, x1 + 1, y + 2, Math.max(1, x2 - x1 - 2), STRIP - 3, 3); g.fill();
      g.globalAlpha = on ? 0.9 : 0.4; g.font = '10px ' + F; g.textBaseline = 'middle'; g.fillStyle = INK;
      // its letter where it starts, and a tick each time it comes round
      if (word) { g.save(); g.beginPath(); g.rect(x1, y, x2 - x1 - 3, STRIP); g.clip(); g.fillText(word, Math.max(x1, 0) + 6, y + STRIP / 2 + 0.5); g.restore(); }
      if (pat) { g.fillText(pat.id, Math.max(x1, 0) + 6, y + STRIP / 2 + 0.5); const n = pat.bars * 4 * view.ppb; if (n > 14) { g.fillStyle = INK2; for (let x = x1 + n; x < x2 - 2 && x < W; x += n) if (x > 0) g.fillRect(Math.round(x), y + 4, 1, STRIP - 7); } }
    });
    const k0 = Math.max(0, Math.floor(bOf(0) * 4)), kn = Math.min(end * 4, Math.ceil(bOf(W) * 4));
    for (let k = k0; k < kn; k++) {
      const s = stepAt(p, k), x = xOf(k / 4), w = Math.max(1, step - (step > 5 ? 2 : step > 3 ? 1 : 0)), into = k / 4 >= a && k / 4 < b;
      if (s.lv) { const hh = Math.max(3, H * [0, 0.38, 0.68, 1][s.lv]); g.globalAlpha = (on ? (k === k1 ? 1 : 0.35 + 0.45 * LEVELS[s.lv]) : 0.22) * (into ? 1 : 0.35); g.fillStyle = k === k1 && on ? INK : tint; g.fillRect(x + (step > 5 ? 1 : 0), top + H - hh, w, hh); }
      else if (step > 5 && s.pat) { g.globalAlpha = into ? 0.10 : 0.05; g.fillStyle = INK; g.fillRect(x + 1, top + H - 2, w, 2); }
    }
    g.globalAlpha = 1;
  }

  /* ---------------------------------------------------------------- Live: the scenes in the timeline's place (live-ui.js) */
  const LV = createLiveView(T, tintOf, popMenu, I), landS = $('[data-a=lands]');
  el.appendChild(LV.el); landS.addEventListener('change', () => { C().lands = landS.value; T.save(); });
  T.live.onland = () => { sig = ''; };
  T.live.onrec = (a, b) => { T.say('Recorded into the timeline, bars ' + (Math.floor(a / 4) + 1) + ' to ' + Math.ceil(b / 4) + '.'); T.stepName('Recorded scenes'); changed(); };
  // after a click with the mouse Space plays again, instead of pressing the same button once more
  el.addEventListener('click', (e) => { const b = e.detail > 0 && e.target.closest('button'); if (b && document.activeElement === b) b.blur(); });
  landS.addEventListener('change', () => landS.blur());
  api.launchKey = (i) => T.live.on && LV.go(i);
  api.launchNote = (ev) => { if (T.live.on) LV.note(ev); };

  // Escape closes whichever pop-up is open, wherever the focus is; so does picking another layer
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && (trPop || ease || menu)) { e.preventDefault(); e.stopImmediatePropagation(); closeTr(); closeEase(); closeMenu(); } }, true);   // (first: the panel would close on it)
  api.closePops = () => { closeTr(); closeEase(); closeMenu(); };
  const esc = (x) => String(x).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

  /* wheel: Ctrl / pinch zooms where the pointer is; sideways (or Shift) moves along; on the ruler any wheel moves along */
  const wheel = (e) => {
    const x = local(e, ruler).x;
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.01), x); return; }
    const dx = e.shiftKey ? e.deltaY : e.deltaX;
    if (Math.abs(dx) > 0 || e.currentTarget === ruler) { e.preventDefault(); view.b0 += (dx || e.deltaY) / view.ppb; view.fitted = false; }
  };
  ruler.addEventListener('wheel', wheel, { passive: false });
  track.addEventListener('wheel', wheel, { passive: false });

  /* ---------------------------------------------------------------- drawing, every frame */
  const css = getComputedStyle(document.documentElement);
  const col = (n, d) => (css.getPropertyValue(n).trim() || d);
  const INK = col('--th-ink', '#fff'), INK2 = col('--th-ink2', '#969696'), TRACK = col('--th-track', '#444'), BG = col('--th-panel-bottom', '#161719');
  function sizeCanvas(cv, w, h) {
    const W2 = Math.round(w * dpr), H2 = Math.round(h * dpr);
    if (cv.width !== W2 || cv.height !== H2) { cv.width = W2; cv.height = H2; }
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return g;
  }
  const diamond = (g, x, y, s) => { g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s, y); g.lineTo(x, y + s); g.lineTo(x - s, y); g.closePath(); };
  function grid(g, h, strong) {
    const bpp = 1 / view.ppb, every = view.ppb * 4 < 18 ? (view.ppb * 16 < 18 ? 64 : 16) : 4;
    const from = Math.floor(view.b0 / 1) - 1, to = Math.ceil(bOf(W)) + 1;
    for (let b = Math.max(0, from); b <= to; b++) {
      const x = Math.round(xOf(b)) + 0.5;
      const bar = b % 4 === 0;
      if (!bar && view.ppb < 7) continue;
      if (bar && b % every !== 0 && view.ppb * 4 < 18) continue;
      g.strokeStyle = bar ? (strong || TRACK) : 'rgba(255,255,255,0.05)';
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
    }
    void bpp;
  }
  function drawRuler() {
    const g = sizeCanvas(ruler, W, RULER);
    g.clearRect(0, 0, W, RULER);
    const L = len();
    // past the end
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(Math.max(0, xOf(L)), 0, W, RULER);
    g.font = '11px ' + col('--ctl-font', 'system-ui'); g.textBaseline = 'top';
    const every = view.ppb * 4 < 26 ? (view.ppb * 16 < 26 ? 64 : 16) : 4;
    for (let b = Math.max(0, Math.floor(view.b0 / 4) * 4); b <= bOf(W); b += 4) {
      const x = Math.round(xOf(b)) + 0.5;
      if (b % every === 0) { g.fillStyle = INK2; g.fillText(String(b / 4 + 1), x + 3, 3); g.strokeStyle = INK2; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 12); g.stroke(); }
      else { g.strokeStyle = TRACK; g.beginPath(); g.moveTo(x, 6); g.lineTo(x, 12); g.stroke(); }
      if (view.ppb >= 7) for (let i = 1; i < 4; i++) { const xb = Math.round(xOf(b + i)) + 0.5; g.strokeStyle = TRACK; g.beginPath(); g.moveTo(xb, 9); g.lineTo(xb, 12); g.stroke(); }
    }
    // markers
    for (const m of markers()) {
      const x = xOf(m.b); if (x < -100 || x > W + 4) continue;
      g.fillStyle = '#f0d88e';
      g.beginPath(); g.moveTo(x, RULER - 4); g.lineTo(x - 5, RULER - 12); g.lineTo(x - 5, RULER - 17); g.lineTo(x + 5, RULER - 17); g.lineTo(x + 5, RULER - 12); g.closePath(); g.fill();
      const nx = markers().find((y) => y.b > m.b), room = nx ? xOf(nx.b) - x - 12 : 400;
      if (room > 14) { g.save(); g.beginPath(); g.rect(x + 7, 0, room, RULER); g.clip(); g.fillStyle = INK; g.fillText(m.name, x + 8, RULER - 18); g.restore(); }
    }
    // the playhead
    const px = xOf(T.clock.beats);
    g.fillStyle = INK; g.beginPath(); g.moveTo(px - 5, 14); g.lineTo(px + 5, 14); g.lineTo(px, 21); g.closePath(); g.fill();
    g.fillRect(Math.round(px) - 0.5, 14, 1, RULER - 14);
    g.strokeStyle = TRACK; g.beginPath(); g.moveTo(0, RULER - 0.5); g.lineTo(W, RULER - 0.5); g.stroke();
  }
  let wave = null;
  function waveOf() {
    const H = T.sound.heard; if (!H) return null;
    if (wave && wave.H === H) return wave;
    wave = { H, n: H.n, lv: new Float32Array(H.n) };
    for (let i = 0; i < H.n; i++) wave.lv[i] = H.level[i * 4 + 3];
    return wave;
  }
  function drawRows(total) {
    const g = sizeCanvas(rowsC, W, Math.max(total, 1));
    g.clearRect(0, 0, W, total);
    const c = C(), L = len(), tempo = T.clock.tempo || 120;
    for (const r of rows) {
      const y = r.y, h = r.h;
      if (r.type === 'layer' && c.sel === r.L.id) { g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(0, y, W, h); }
      g.save(); g.beginPath(); g.rect(0, y, W, h); g.clip();
      grid(g, total);
      g.restore();
      g.strokeStyle = 'rgba(255,255,255,0.06)'; g.beginPath(); g.moveTo(0, y + h - 0.5); g.lineTo(W, y + h - 0.5); g.stroke();
      if (r.type === 'sound') {
        const wv = waveOf(); if (!wv) continue;
        g.fillStyle = 'rgba(240,168,160,0.55)';
        const sl = 0.01, mid = y + h / 2;
        for (let x = Math.max(0, Math.floor(xOf(0))); x < W; x++) {
          const t0 = bOf(x) * 60 / tempo, t1 = bOf(x + 1) * 60 / tempo; if (t1 < 0) continue;
          const i0 = Math.max(0, Math.floor(t0 / sl)), i1 = Math.min(wv.n - 1, Math.max(i0, Math.floor(t1 / sl)));
          if (i0 >= wv.n) break;
          let m = 0; for (let i = i0; i <= i1; i++) m = Math.max(m, wv.lv[i]);
          const a = m * (h / 2 - 4); g.fillRect(x, mid - a, 1, a * 2 || 1);
        }
        continue;
      }
      if (r.type === 'layer') {
        const [a, b] = spanOf(r.L), xa = xOf(a), xb = xOf(b);
        g.globalAlpha = r.L.on ? 1 : 0.35;
        g.fillStyle = tintOf(r.L);
        g.globalAlpha *= 0.28; rr(g, xa, y + 5, xb - xa, h - 10, 4); g.fill();
        g.globalAlpha = r.L.on ? 0.9 : 0.35; g.strokeStyle = tintOf(r.L); g.lineWidth = 1; rr(g, xa + 0.5, y + 5.5, xb - xa - 1, h - 11, 4); g.stroke();
        g.fillRect(xa + 1, y + 9, 2, h - 18); g.fillRect(xb - 3, y + 9, 2, h - 18);
        // its name in the clip (an effects layer: its effects too)
        const label = r.L.kind === 'adjust' && T.fxNames ? (!r.L.fx.length ? r.L.name + ' · no effects yet' : T.fxNames(r.L) === r.L.name.replace(/ \d+$/, '') ? r.L.name : r.L.name + ' · ' + T.fxNames(r.L)) : r.L.name;
        const lx = Math.max(xa, 0) + 8, room = xb - lx - 8;
        if (room > 24) { g.save(); g.beginPath(); g.rect(lx, y, room, h); g.clip(); g.globalAlpha = r.L.on ? 0.85 : 0.4; g.fillStyle = INK; g.font = '11px ' + col('--ctl-font', 'system-ui'); g.textBaseline = 'middle'; g.fillText(label, lx, y + h / 2 + 0.5); g.restore(); }
        g.globalAlpha = 1;
        // transitions: the way in (striped, named) and, on the layer handing over, the way out (lighter)
        for (const t of c.trans || []) {
          const into = t.b === r.L.id, from = t.a === r.L.id; if (!into && !from) continue;
          const [ta, tb] = trSpan(t), x1 = xOf(ta), x2 = xOf(tb); if (x2 < -4 || x1 > W + 4) continue;
          g.save(); rr(g, x1, y + 3, x2 - x1, h - 6, 4); g.clip();
          g.fillStyle = into ? 'rgba(240,216,142,0.30)' : 'rgba(240,216,142,0.12)'; g.fillRect(x1, y, x2 - x1, h);
          g.strokeStyle = into ? 'rgba(240,216,142,0.55)' : 'rgba(240,216,142,0.25)'; g.lineWidth = 1;
          for (let sx = x1 - h; sx < x2 + h; sx += 6) { g.beginPath(); g.moveTo(sx, y + h); g.lineTo(sx + h, y); g.stroke(); }
          if (into && x2 - x1 > 34) { g.fillStyle = '#f0d88e'; g.font = '600 10.5px ' + col('--ctl-font', 'system-ui'); g.textBaseline = 'middle'; g.fillText(KIND_NAME[t.kind] || t.kind, x1 + 5, y + h / 2 + 0.5); }
          g.restore();
          g.strokeStyle = into ? '#f0d88e' : 'rgba(240,216,142,0.5)'; g.lineWidth = 1; rr(g, x1 + 0.5, y + 3.5, x2 - x1 - 1, h - 7, 4); g.stroke();
          if (into) { const xc = Math.round(xOf(t.at)) + 0.5; g.beginPath(); g.moveTo(xc, y + 3); g.lineTo(xc, y + h - 3); g.stroke(); }
        }
      }
      if (r.type === 'looks') { drawLooks(g, r, y, h); continue; }
      if (r.type === 'steps') { drawSteps(g, r, y, h); continue; }
      if (r.type === 'lane') {
        // the control's value along time, as a line between its range
        const sp = T.specOf(r.id, r.k), list = r.list, lp = loopOf(c, r.id, r.k);
        if (sp && typeof list[0].v === 'number' && sp.max > sp.min) {
          g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1; g.beginPath();
          for (let x = 0; x <= W; x += 2) {
            const v = valueAt(list, bOf(x), lp), yy = y + h - 4 - (v - sp.min) / (sp.max - sp.min) * (h - 8);
            if (x === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
          }
          g.stroke();
        }
        // a looping control: its keys again, faint, where they come round
        if (lp && list.length > 1) {
          const n = list.length, first = lp.n >= 2 && lp.n < n ? n - lp.n : 0, span = list[n - 1].b - list[first].b;
          if (span > 1e-6) {
            g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
            const endB = bOf(W + 8);
            for (let cyc = 1; list[first].b + cyc * span < endB && cyc < 4000; cyc++) {
              for (let i = first; i < n; i++) {
                const off = lp.m === 'pingpong' && cyc % 2 === 1 ? list[n - 1].b - list[i].b : list[i].b - list[first].b;
                if (off < 1e-6) continue;
                const bx = xOf(list[first].b + cyc * span + off); if (bx < -8) continue; if (bx > W + 8) break;
                diamond(g, bx, y + h / 2, 4); g.stroke();
              }
            }
            const xs = xOf(list[n - 1].b); g.fillStyle = 'rgba(163,210,227,0.06)'; g.fillRect(Math.max(0, xs), y + 2, W, h - 4);
          }
        }
        if (r.val) { const v = valueAt(list, T.clock.beats, lp); r.val.textContent = sp && sp.format && typeof v === 'number' ? sp.format(v) : typeof v === 'number' ? (Math.round(v * 100) / 100) : String(v); }
      }
      // keys
      const ks = keysIn(r); if (!ks.length) continue;
      const yy = y + h / 2, seen = new Set();
      for (const it of ks) {
        const bx = Math.round(xOf(it.key.b) * 2) / 2; if (bx < -8 || bx > W + 8) continue;
        const s = r.type === 'lane' ? 5 : 4.5, k = bx + (sel.has(it.key) ? 's' : '');
        if (r.type !== 'lane' && seen.has(k)) continue; seen.add(k);
        diamond(g, bx, yy, s);
        g.fillStyle = sel.has(it.key) ? '#f0d88e' : (it.key.e === 'hold' ? BG : INK); g.fill();
        g.strokeStyle = sel.has(it.key) ? '#f0d88e' : INK; g.lineWidth = 1; g.stroke();
      }
    }
    // past the end, and the playhead
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(Math.max(0, xOf(L)), 0, W, total);
    for (const m of markers()) { const x = Math.round(xOf(m.b)) + 0.5; g.strokeStyle = 'rgba(240,216,142,0.35)'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, total); g.stroke(); }
    g.fillStyle = INK; g.fillRect(Math.round(xOf(T.clock.beats)) - 0.5, 0, 1, total);
  }
  const rr = (g, x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };

  let lastPos = '', lastPlay = null;
  api.tick = (box) => {
    // where it sits: between the panels, at the bottom
    el.hidden = false;
    el.classList.toggle('fold', !ui.open);
    const h = api.height();
    Object.assign(el.style, { left: box.l + 'px', width: (box.r - box.l) + 'px', height: h + 'px' });
    if (!ui.open) { $('.tl-foldb').title = 'Open the timeline'; }
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = Math.max(10, track.clientWidth);
    if (!view.fitted && !view.once) { view.once = true; fit(); }
    else if (view.fitted && Math.abs(view.ppb - Math.max(0.5, (W - 24) / len())) > 1e-3) fit();
    const s = signature(); if (s !== sig) { sig = s; drawNames(); }
    // the header
    const pos = posText(T.clock.beats); if (pos !== lastPos) { posEl.textContent = pos; lastPos = pos; }
    if (lastPlay !== T.clock.playing) { lastPlay = T.clock.playing; playB.innerHTML = T.clock.playing ? I.pause : I.play; playB.setAttribute('aria-pressed', String(T.clock.playing)); }
    if (document.activeElement !== snapS) snapS.value = String(snapOf());
    if (document.activeElement !== easeS) easeS.value = C().ease || '';
    if (document.activeElement !== lenI) lenI.value = String(Math.round(len() / 4));
    loopB.setAttribute('aria-pressed', String(C().loop !== false));
    const lv = T.live.on; el.classList.toggle('live', lv);
    el.querySelectorAll('.tl-views button').forEach((b) => b.setAttribute('aria-checked', String((b.dataset.a === 'v-live') === lv)));
    if (lv) { if (document.activeElement !== landS) landS.value = C().lands || 'bar'; $('.tl-rec').setAttribute('aria-pressed', String(!!T.live.rec)); }
    if (!ui.open) return;
    if (lv) { LV.tick(); return; }
    // the playhead stays in view while it plays
    if (T.clock.playing && !view.fitted) { const px = xOf(T.clock.beats); if (px > W - 20 || px < 0) view.b0 = T.clock.beats - 20 / view.ppb; }
    drawRuler();
    drawRows(rows.length ? rows[rows.length - 1].y + rows[rows.length - 1].h : 0);
  };
  api.selKeys = () => sel.size;
  api.removePicked = () => { if (sel.size && allKeys().some((it) => sel.has(it.key))) { removePicked(); return true; } sel.clear(); return false; };
  api.unpick = () => sel.clear();

  /* something carried over from the gallery: where would it land? Shows the place; null = not over the timeline (and shows nothing).
     It lands on a beat at least (finer places: drag the clip afterwards).
     A layer: { index (in comp.layers), at (beat) }; an effect: { on: a layer } or { layerAt (beat), index } = an Effects layer of its own */
  const mark = document.createElement('div'); mark.className = 'tl-drop'; mark.hidden = true; el.appendChild(mark);
  api.dropAt = (x, y, fx) => {
    mark.hidden = true; if (x == null) return null;
    const box = el.getBoundingClientRect(); if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null;
    const L = C().layers, names2 = (i) => (L[i] ? L[i].name : '');
    if (!ui.open || T.live.on) return fx ? { layerAt: 0, index: L.length, text: 'Its own layer, on top' } : { index: L.length, at: 0, text: 'On top' };
    const tr = rowsC.getBoundingClientRect(), sc = scroll.getBoundingClientRect(), yy = y - tr.top;
    const at = x < tr.left ? 0 : Math.max(0, Math.min(len() - 1, snapOf() ? Math.round(bOf(x - tr.left) / Math.max(1, snapOf())) * Math.max(1, snapOf()) : bOf(x - tr.left))), bar = at ? ', from ' + posText(at).split('  ')[0] : '';
    // the layers as blocks of rows, top first
    const blocks = []; rows.forEach((r) => { if (r.type === 'layer') blocks.push({ L: r.L, y0: r.y, y1: r.y + r.h }); else if (r.L && blocks.length) blocks[blocks.length - 1].y1 = r.y + r.h; });
    const show = (o) => { const top = Math.max(sc.top, Math.min(sc.bottom - 2, o.top)); Object.assign(mark.style, { left: o.left - box.left + 'px', width: Math.max(4, box.right - o.left) + 'px', top: top - box.top + 'px', height: Math.max(2, Math.min(sc.bottom, o.top + o.h) - top) + 'px' }); mark.classList.toggle('row', !!o.row); mark.hidden = false; };
    if (fx) {
      const b = y >= sc.top && blocks.find((q) => yy >= q.y0 && yy < q.y1);
      if (b) { show({ left: box.left, top: tr.top + b.y0, h: b.y1 - b.y0, row: true }); return { on: b.L, text: 'On ' + b.L.name }; }
      show({ left: tr.left + Math.max(0, xOf(at)), top: tr.top + (blocks[0] ? blocks[0].y0 : 0) - 1, h: 2 });
      return { layerAt: at, index: L.length, text: 'Its own layer, on top' + bar };
    }
    const b = blocks.find((q) => yy < (q.y0 + q.y1) / 2), index = b ? L.indexOf(b.L) + 1 : 0, last = blocks[blocks.length - 1];
    show({ left: tr.left + Math.max(0, xOf(at)), top: tr.top + (b ? b.y0 : last ? last.y1 : 0) - 1, h: 2 });
    return { index, at, text: (index >= L.length ? 'On top' : 'Under ' + names2(index)) + bar };
  };
  return api;
}
