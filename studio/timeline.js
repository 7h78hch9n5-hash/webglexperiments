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
import { valueAt, keysOf, setKey, removeKey, clearKeys, keyedOf, tidy, EASES } from './core/keys.js';

const PAL = ['#a3d2e3', '#c4b5ea', '#f0a8a0', '#dccb9f', '#f0d88e', '#abb9e6', '#e6b3c6', '#9fd8b8', '#9fc5e8', '#cdb89a'];
const RH = { layer: 30, lane: 24, sound: 36, master: 30 };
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
  loop: ICON('<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>'),
  fold: ICON('<path d="M6 9l6 6 6-6"/>'),
  minus: ICON('<path d="M5 12h14"/>'), plus: ICON('<path d="M12 5v14M5 12h14"/>'), fit: ICON('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
};

export function createTimeline(T) {
  const C = () => T.comp;
  const el = document.createElement('div');
  el.className = 'st-tl';
  el.innerHTML = `
    <div class="tl-grip" title="Drag to make the timeline taller or shorter"></div>
    <div class="tl-head">
      <button type="button" class="tl-ib" data-a="start" title="Back to the start (Home)">${I.start}</button>
      <button type="button" class="tl-ib tl-play" data-a="play" title="Play / pause (Space)">${I.play}</button>
      <span class="tl-pos" aria-live="off"></span>
      <span class="tl-sep"></span>
      <button type="button" class="tl-tb" data-a="marker" title="A marker where the playhead is (M)">+ Marker</button>
      <label class="tl-lab" title="What keys, markers and clip ends snap to (Shift while dragging: no snapping)">Snap <select data-a="snap">${SNAPS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label>
      <label class="tl-lab" title="How long the piece is, in bars">Bars <input data-a="len" type="number" min="1" max="999" step="1"></label>
      <button type="button" class="tl-ib" data-a="loop" title="Play round and round">${I.loop}</button>
      <span class="tl-sep"></span>
      <button type="button" class="tl-ib" data-a="zout" title="Zoom out (Ctrl + wheel)">${I.minus}</button>
      <button type="button" class="tl-ib" data-a="fit" title="Show the whole piece">${I.fit}</button>
      <button type="button" class="tl-ib" data-a="zin" title="Zoom in">${I.plus}</button>
      <span class="tl-fill"></span>
      <button type="button" class="tl-ib tl-foldb" data-a="fold" title="Fold the timeline">${I.fold}</button>
    </div>
    <div class="tl-main">
      <div class="tl-corner"><span>Layers</span><button type="button" class="tl-tb" data-a="add" aria-haspopup="menu" title="Add a layer above the selected one">+ Layer</button></div>
      <canvas class="tl-ruler"></canvas>
      <div class="tl-scroll"><div class="tl-names"></div><div class="tl-track"><canvas class="tl-rows"></canvas></div></div>
    </div>`;
  document.body.appendChild(el);
  const $ = (s) => el.querySelector(s);
  const ruler = $('.tl-ruler'), rowsC = $('.tl-rows'), names = $('.tl-names'), scroll = $('.tl-scroll'), track = $('.tl-track');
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
  const seek = (b) => { T.clock.seekBeats(Math.max(0, b)); };

  /* ---------------------------------------------------------------- the rows */
  const tintOf = (L) => PAL[(Object.keys(T.LAYERS).indexOf(L.kind) + 10) % PAL.length];
  function build() {
    const c = C(), out = [];
    if (T.sound.buffer) out.push({ type: 'sound', h: RH.sound });
    const mk = (c.master.fx || []).flatMap((f) => { const o = (c.keys || {})[f.id]; return o ? Object.keys(o).map((k) => ({ id: f.id, k, list: o[k] })) : []; });
    if (mk.length) { out.push({ type: 'master', h: RH.master, keyed: mk }); if (ui.exp.comp) mk.forEach((x) => out.push(Object.assign({ type: 'lane', h: RH.lane, L: null }, x))); }
    for (let i = c.layers.length - 1; i >= 0; i--) {
      const L = c.layers[i], keyed = keyedOf(c, L);
      out.push({ type: 'layer', h: RH.layer, L, keyed });
      if (ui.exp[L.id] && keyed.length) keyed.forEach((x) => out.push(Object.assign({ type: 'lane', h: RH.lane, L }, x)));
    }
    let y = 0; out.forEach((r) => { r.y = y; y += r.h; });
    rows = out;
    return y;
  }
  function signature() {
    const c = C();
    return [T.sound.buffer ? T.sound.name : '', c.sel, ui.open, JSON.stringify(ui.exp)].concat(
      c.layers.map((L) => L.id + ':' + L.name + ':' + L.on + ':' + keyedOf(c, L).map((x) => x.id + x.k).join(',')),
      (c.master.fx || []).map((f) => f.id + Object.keys((c.keys || {})[f.id] || {}).join(','))).join('|');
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
          `<span class="tl-nm" tabindex="0"></span><span class="tl-acts"><button type="button" class="tl-mini" data-x="dup" title="Duplicate">${I.dup}</button>` +
          `<button type="button" class="tl-mini" data-x="del" title="Delete">${I.del}</button></span>`;
        d.querySelector('.tl-nm').textContent = L.name;
        d.querySelector('.tl-car').onclick = () => { ui.exp[L.id] = !ui.exp[L.id]; keepUi(); sig = ''; };
        d.querySelector('.tl-eye').onclick = () => T.layerAct('vis', L.id);
        d.querySelector('[data-x=dup]').onclick = () => T.layerAct('dup', L.id);
        d.querySelector('[data-x=del]').onclick = () => T.layerAct('del', L.id);
        nameDrag(d.querySelector('.tl-nm'), L);
      } else {
        d.innerHTML = '<span class="tl-nm tl-lane"></span><span class="tl-val"></span>' +
          `<button type="button" class="tl-mini tl-kb" title="A key here, or remove the one here">${I.key}</button><button type="button" class="tl-mini" title="Remove all its keys">${I.x}</button>`;
        d.querySelector('.tl-nm').textContent = T.labelOf(r.id, r.k);
        d.querySelector('.tl-kb').onclick = () => toggleKeyHere(r.id, r.k);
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
        n.classList.remove('drag'); if (!moved) T.select(L.id); else { T.save(); sig = ''; } };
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
    else { const v = l && l.length ? valueAt(l, b) : savedOf(id, k); if (v !== undefined) setKey(C(), id, k, b, v); }
    changed();
  }
  function changed() { sig = ''; T.save(); T.keysChanged(); }
  /* the inspector's view of keys: a key here, set a key (a change to a keyed control), the menu's items */
  const api = {
    el, fit, posText,
    height: () => (el.hidden ? 0 : ui.open ? ui.h : 40),
    hasKeys: (id, k) => !!(keysOf(C(), id, k) || []).length,
    keyHere(id, k) { const l = keysOf(C(), id, k), b = T.clock.beats; return !!(l && l.find((x) => Math.abs(x.b - b) <= 1 / 32)); },
    setKeyAt(id, k, v) { setKey(C(), id, k, snap(T.clock.beats), v, Math.max(1 / 32, snapOf() / 2 || 1 / 32)); sig = ''; T.save(); },
    addKey(id, k) { const v = curValue(id, k) ?? savedOf(id, k); const l = keysOf(C(), id, k); setKey(C(), id, k, snap(T.clock.beats), l && l.length ? valueAt(l, T.clock.beats) : savedOf(id, k) ?? v); open(id); changed(); },
    removeKeyHere(id, k) { const l = keysOf(C(), id, k), b = T.clock.beats; const at = l && l.find((x) => Math.abs(x.b - b) <= Math.max(1 / 32, snapOf() / 2)); if (at) { removeKey(C(), id, k, at); changed(); } },
    clear(id, k) { clearKeys(C(), id, k); changed(); },
    prevNext(id, k, dir) {
      const l = keysOf(C(), id, k) || [], b = T.clock.beats;
      const x = dir > 0 ? l.find((y) => y.b > b + 1e-6) : l.slice().reverse().find((y) => y.b < b - 1e-6);
      if (x) seek(x.b);
    },
    marker() { addMarker(); },
    redraw() { sig = ''; },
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
    items.forEach(([label, fn, on]) => {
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
    if (a === 'start') seek(0);
    else if (a === 'play') T.togglePlay();
    else if (a === 'marker') addMarker();
    else if (a === 'loop') { C().loop = C().loop === false; T.save(); }
    else if (a === 'zin') zoom(1.5);
    else if (a === 'zout') zoom(1 / 1.5);
    else if (a === 'fit') fit();
    else if (a === 'fold') { ui.open = !ui.open; keepUi(); }
    else if (a === 'add') {
      const r = b.getBoundingClientRect();
      popMenu(r.left, r.top, Object.keys(T.LAYERS).map((k) => [T.LAYERS[k].name, () => T.addLayer(k)]));
    }
  };
  $('.tl-head').addEventListener('click', headClick); $('.tl-corner').addEventListener('click', headClick);
  snapS.addEventListener('change', () => { C().snap = +snapS.value; T.save(); });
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
    const part = r && !keyAt(r, p.x) && clipPart(r, p.x);
    rowsC.style.cursor = r && keyAt(r, p.x) ? 'grab' : part === 'in' || part === 'out' ? 'ew-resize' : part === 'body' ? 'move' : '';
  });
  rowsC.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return;
    const p = local(e, rowsC), r = rowAt(p.y); if (!r) return;
    rowsC.focus({ preventScroll: true });
    if (r.L && r.L.id !== C().sel && r.type === 'layer') T.select(r.L.id);
    const hit = keyAt(r, p.x);
    rowsC.setPointerCapture(e.pointerId);
    const x0 = p.x;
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
    const part = clipPart(r, p.x);
    if (part) {
      const L = r.L, [a0, b0] = spanOf(L), keys = part === 'body' ? keyedOf(C(), L).flatMap((x) => x.list.map((key) => ({ key, b: key.b }))) : [];
      const mk = markers().map((m) => ({ m, b: m.b }));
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
    const p = local(e, rowsC), r = rowAt(p.y); if (!r || r.type !== 'lane' || keyAt(r, p.x)) return;
    const b = snap(bOf(p.x), e), v = valueAt(r.list, b);
    if (v !== undefined) { setKey(C(), r.id, r.k, b, v); changed(); }
  });
  rowsC.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const p = local(e, rowsC), r = rowAt(p.y); if (!r) return;
    const hit = keyAt(r, p.x);
    if (hit) {
      if (!hit.every((h) => sel.has(h.key))) { sel.clear(); hit.forEach((h) => sel.add(h.key)); }
      const picked = allKeys().filter((it) => sel.has(it.key)), cur = picked[0].key.e || 'smooth';
      popMenu(e.clientX, e.clientY, EASES.map(([v, n]) => [n + (v === 'smooth' ? ' (eases in and out)' : v === 'hold' ? ' (jumps at the next key)' : ''),
        () => { picked.forEach((it) => { it.key.e = v; }); changed(); }, v === cur]).concat([['Remove', () => removePicked()]]));
    } else if (r.type === 'layer') {
      const L = r.L;
      popMenu(e.clientX, e.clientY, [['Starts here', () => { L.in = Math.max(0, snap(bOf(p.x))); if (L.out != null && L.out <= L.in) L.out = null; changed(); }],
        ['Ends here', () => { const o = snap(bOf(p.x)); L.out = o > (L.in || 0) ? o : null; changed(); }],
        ['Whole piece', () => { delete L.in; L.out = null; changed(); }]]);
    }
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
        g.globalAlpha = 1;
      }
      if (r.type === 'lane') {
        // the control's value along time, as a line between its range
        const sp = T.specOf(r.id, r.k), list = r.list;
        if (sp && typeof list[0].v === 'number' && sp.max > sp.min) {
          g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1; g.beginPath();
          for (let x = 0; x <= W; x += 2) {
            const v = valueAt(list, bOf(x)), yy = y + h - 4 - (v - sp.min) / (sp.max - sp.min) * (h - 8);
            if (x === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
          }
          g.stroke();
        }
        if (r.val) { const v = valueAt(list, T.clock.beats); r.val.textContent = sp && sp.format && typeof v === 'number' ? sp.format(v) : typeof v === 'number' ? (Math.round(v * 100) / 100) : String(v); }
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
    if (document.activeElement !== lenI) lenI.value = String(Math.round(len() / 4));
    loopB.setAttribute('aria-pressed', String(C().loop !== false));
    if (!ui.open) return;
    // the playhead stays in view while it plays
    if (T.clock.playing && !view.fitted) { const px = xOf(T.clock.beats); if (px > W - 20 || px < 0) view.b0 = T.clock.beats - 20 / view.ppb; }
    drawRuler();
    drawRows(rows.length ? rows[rows.length - 1].y + rows[rows.length - 1].h : 0);
  };
  api.selKeys = () => sel.size;
  api.removePicked = () => { if (sel.size) { removePicked(); return true; } return false; };
  return api;
}
