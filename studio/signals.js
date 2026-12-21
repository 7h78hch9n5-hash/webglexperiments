/* The studio's panels for signals (left panel › Signals: the clock, MIDI, a .mid file, sound) and for what they move
   (the inspector's Modulation and Reactions tabs). All kit rows; the engine side is core/mod.js. */
import { LFO_SHAPES } from './core/mod.js';
import { noteName } from './core/midi.js';
import { defaultsOf } from './core/engine.js';

const RATES = [[0.25, '1/16'], [0.5, '1/8'], [1, '1 beat'], [2, '2 beats'], [4, '1 bar'], [8, '2 bars'], [16, '4 bars'], [32, '8 bars']];
const LENS = [[0.125, '1/32'], [0.25, '1/16'], [0.5, '1/8'], [1, '1 beat'], [2, '2 beats'], [4, '1 bar'], [8, '2 bars']];
const HITS = [['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat'], ['loud', 'Loud']];
const pct = (v) => Math.round(v * 100) + '%';
const secs = (v) => (v ? v.toFixed(2) + ' s' : 'none');
const chName = (v) => (v ? 'Ch ' + Math.round(v) : 'Any');

/* the place, size, turn and opacity every layer has: the same as the Layer tab's */
const TRANSFORM_ROWS = [
  { k: '_x', label: 'Across', min: -50, max: 150, step: 0.1, format: (v) => v.toFixed(1) + '%' },
  { k: '_y', label: 'Down', min: -50, max: 150, step: 0.1, format: (v) => v.toFixed(1) + '%' },
  { k: '_scale', label: 'Size', min: 0.05, max: 6, step: 0.01, format: (v) => Math.round(v * 100) + '%' },
  { k: '_rot', label: 'Turn', min: -360, max: 360, step: 0.5, format: (v) => v.toFixed(1) + '°' },
  { k: '_op', label: 'Opacity', min: 0, max: 1, step: 0.001, format: (v) => Math.round(v * 100) + '%' },
];

export function ioDefaults(comp) {
  comp.routes = comp.routes || [];
  comp.reacts = comp.reacts || [];
  comp.io = Object.assign({ midiIn: 'all', follow: 'own', latency: 0, mid: null, midOn: true, midLoop: true,
    snd: 'off', sndName: '', vol: 1, device: '', sens: { kick: 0.5, snare: 0.5, hat: 0.5, loud: 0.5 } }, comp.io || {});
}

/* ------------------------------------------------------------------ what can be moved ---------------------------------- */
const SPECS = new Map();
export const forgetSpecs = () => SPECS.clear();
const isNum = (r) => r && r.k && typeof r.value === 'number' && r.min != null && r.max != null && r.type !== 'chips' && !r.options && r.lfo !== false;
function walk(tabs, fn) {
  (tabs || []).forEach((t) => (t.groups || []).forEach((g) => (g.rows || []).forEach((r) => fn(r, g, t))));
}
/* every number control of a layer or an effect: [{ to, k, label, group, min, max, step, format }] */
export function controlsOf(ctx, id) {
  if (SPECS.has(id)) return SPECS.get(id);
  const comp = ctx.comp, out = [];
  const L = ctx.findLayer(comp, id);
  if (L) {
    TRANSFORM_ROWS.forEach((r) => out.push(Object.assign({ to: id, group: 'Layer' }, r)));
    const inst = ctx.engine.layerInst(id);
    if (!inst) return out;                                   // not started yet: ask again later
    walk(inst.tabs, (r, g) => { if (isNum(r)) out.push({ to: id, k: r.k, label: r.label || r.k, group: g.name, min: r.min, max: r.max, step: r.step, format: r.format }); });
  } else {
    const f = ctx.findFx(comp, id);
    if (f) {
      const kind = ctx.EFFECTS[f.fx.kind];
      if (kind) kind.rows.forEach((r) => { if (isNum(r)) out.push({ to: id, k: r.k, label: r.label || r.k, group: ctx.fxName(f.owner, f.fx), min: r.min, max: r.max, step: r.step, format: r.format }); });
    }
  }
  SPECS.set(id, out);
  return out;
}
export function specOf(ctx, id, k) { return controlsOf(ctx, id).find((c) => c.k === k) || null; }
const labelOf = (ctx, to, k) => { const c = specOf(ctx, to, k); return c ? c.label : k; };
const fmt = (c, v) => (c && c.format ? c.format(v) : (Math.round(v * 100) / 100).toString());

/* a picker for one control of this layer or its effects (a select in a kit 'custom' row) */
function pickRow(ctx, ownerIds, label, value, onPick, opt = {}) {
  return {
    type: 'custom', when: opt.when,
    build(d) {
      d.className = 'st-pick';
      const lab = document.createElement('span'); lab.textContent = label;
      const sel = document.createElement('select'); sel.setAttribute('aria-label', label);
      if (opt.none) { const o = document.createElement('option'); o.value = ''; o.textContent = opt.none; sel.appendChild(o); }
      ownerIds.forEach((id) => {
        const list = controlsOf(ctx, id), groups = new Map();
        list.forEach((c) => { if (!groups.has(c.group)) groups.set(c.group, []); groups.get(c.group).push(c); });
        for (const [g, cs] of groups) {
          const og = document.createElement('optgroup'); og.label = g;
          cs.forEach((c) => { const o = document.createElement('option'); o.value = c.to + '|' + c.k; o.textContent = c.label; og.appendChild(o); });
          sel.appendChild(og);
        }
      });
      sel.value = value || '';
      sel.addEventListener('change', () => onPick(sel.value));
      d.append(lab, sel);
    },
  };
}

/* ------------------------------------------------------------------ left panel › Signals ------------------------------- */
const EL = {};                 // live readouts, updated by tickSignals
function readout(name, cls) {
  return { type: 'custom', build(d) { d.className = 'st-read ' + (cls || ''); EL[name] = d; } };
}
function meterRow() {
  return {
    type: 'custom', when: () => true,
    build(d) {
      d.className = 'st-meter';
      const c = document.createElement('canvas'); c.width = 560; c.height = 96; d.appendChild(c); EL.meter = c;
    },
  };
}

function pickFile(accept, fn) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = accept; inp.style.display = 'none';
  document.body.appendChild(inp);
  inp.addEventListener('change', () => { const f = inp.files[0]; inp.remove(); if (f) fn(f); });
  inp.click();
}

export function signalsTab(ctx) {
  const io = () => ctx.comp.io, M = ctx.midi, S = ctx.sound;
  const midiOpts = () => [['all', 'Every input']].concat(M.inputs.map((i) => [i.id, i.name]));
  const devOpts = () => [['', 'The usual one']].concat(S.devices.map((d) => [d.id, d.name]));
  const refresh = () => { const LP = ctx.LP; if (!LP) return; LP.options('io_midiIn', midiOpts()); LP.options('io_dev', devOpts()); syncLeft(ctx); LP.refresh(); };
  M.onchange = () => refresh();
  S.onchange = () => { if (EL.snd) EL.snd.textContent = sndText(ctx); };

  const connect = () => M.connect().then((ok) => { if (ok) { try { localStorage.setItem('studio-midi', '1'); } catch (e) {} M.choose(io().midiIn); } refresh(); });
  ctx.compOpened = () => {
    M.choose(io().midiIn);
    S.stopAll(); S.mode = 'off'; S.buffer = null; S.name = '';
    if (io().snd === 'file' && io().sndName) S.restore('snd:' + ctx.comp.id, io().sndName).then(() => refresh());
    refresh();
  };
  // starting up: MIDI again if it was allowed before (the browser remembers), the composition's sound file
  setTimeout(() => {
    try { if (localStorage.getItem('studio-midi') === '1' && M.supported) connect(); } catch (e) {}
    ctx.compOpened();
  }, 0);

  ctx.onLeft = (k, v) => {
    if (!k.startsWith('io_')) return false;
    const o = io();
    if (k === 'io_midiIn') { o.midiIn = v; M.choose(v); }
    else if (k === 'io_follow') { o.follow = v; if (v === 'midi' && !M.access) connect(); }
    else if (k === 'io_lat') { o.latency = v; M.latency = v; }
    else if (k === 'io_midOn') o.midOn = v;
    else if (k === 'io_midLoop') { o.midLoop = v; ctx.filePlayer.reset(); }
    else if (k === 'io_snd') {
      o.snd = v;
      if (v === 'off') { S.stopAll(); S.mode = 'off'; }
      else if (v === 'file') { S.stopInput(); if (S.buffer) S.mode = 'file'; else if (o.sndName) S.restore('snd:' + ctx.comp.id, o.sndName).then(refresh); }
      else if (v === 'input') { S.stopAll(); S.mode = 'off'; }
    }
    else if (k === 'io_dev') { o.device = v; if (S.mode === 'input') S.startInput(v); }
    else if (k === 'io_vol') o.vol = v;
    else if (k.startsWith('io_s_')) o.sens[k.slice(5)] = v;
    S.vol = o.vol; S.sens = o.sens; M.latency = o.latency;
    ctx.save(); ctx.LP.refresh();
    return true;
  };

  const o0 = io();
  return { id: 'signals', name: 'Signals', groups: [
    { name: 'Clock', flat: true, rows: [
      readout('pos', 'st-big'),
      { type: 'buttons', buttons: [
        { label: 'Play / pause', onClick: () => { if (ctx.clock.sync) { ctx.say('Ableton starts and stops the studio while it leads the clock.'); return; } ctx.clock.playing = !ctx.clock.playing; } },
        { label: 'Back to start', onClick: () => { if (ctx.clock.sync) { ctx.say('Ableton leads the clock: go back to the start there.'); return; } ctx.clock.restart(); } },
      ] },
      { k: 'io_follow', type: 'chips', seg: true, label: 'Tempo from', value: o0.follow, lfo: false,
        options: [['own', 'The studio'], ['midi', 'Ableton (MIDI clock)']],
        tip: 'With Ableton, its clock sets the tempo and where the beat is, and its play and stop start and stop the studio. In Ableton: Preferences › Link, Tempo & MIDI › the IAC output: Sync on.' },
      { k: 'io_lat', label: 'Latency', min: -100, max: 300, step: 1, value: o0.latency, lfo: false, format: (v) => Math.round(v) + ' ms',
        when: () => io().follow === 'midi', tip: 'If the picture is ahead of the sound, raise this until a beat and its flash line up.' },
    ] },
    { name: 'MIDI', open: true, rows: [
      readout('midi'),
      { type: 'buttons', when: () => !M.access, buttons: [{ label: 'Connect MIDI', onClick: connect }] },
      { k: 'io_midiIn', type: 'chips', label: 'Listen to', value: o0.midiIn, options: midiOpts(), lfo: false, when: () => !!M.access,
        tip: 'Ableton reaches the browser through the IAC Driver bus. In Audio MIDI Setup › MIDI Studio › IAC Driver: Device is online. In Ableton: the IAC output on, Track and Sync.' },
    ] },
    { name: 'MIDI file', open: true, rows: [
      readout('mid'),
      { type: 'buttons', buttons: [
        { label: 'Load .mid file', onClick: () => pickFile('.mid,.midi,audio/midi', (f) => f.arrayBuffer().then((b) => {
          const m = ctx.parseMidi(b); m.name = f.name.replace(/\.midi?$/i, '');
          io().mid = m; ctx.filePlayer.reset(); ctx.save(); refresh();
          ctx.say(m.notes.length + ' notes over ' + (m.len / 4) + ' bars');
        }).catch((e) => ctx.say(e.message))) },
      ] },
      { type: 'buttons', when: () => !!io().mid, buttons: [
        { label: 'Use its tempo', onClick: () => { const m = io().mid; if (!m) return; ctx.comp.tempo = m.tempo; ctx.clock.tempo = m.tempo; ctx.save(); if (ctx.comp.sel === 'comp') ctx.rebuild(); ctx.say('Tempo ' + m.tempo + ' bpm'); } },
        { label: 'Remove', onClick: () => { io().mid = null; ctx.filePlayer.reset(); ctx.save(); refresh(); } },
      ] },
      { k: 'io_midOn', type: 'chips', seg: true, label: 'Plays', value: o0.midOn, options: [[true, 'With the clock'], [false, 'Off']], lfo: false, when: () => !!io().mid },
      { k: 'io_midLoop', type: 'chips', seg: true, label: 'At its end', value: o0.midLoop, options: [[true, 'Loop'], [false, 'Stop']], lfo: false, when: () => !!io().mid },
    ] },
    { name: 'Sound', open: true, rows: [
      { k: 'io_snd', type: 'chips', seg: true, label: 'Listen to', value: o0.snd, options: [['off', 'Nothing'], ['file', 'A file'], ['input', 'An input']], lfo: false,
        tip: 'A file plays with the clock. An input is a microphone, or Ableton through a loopback device such as BlackHole.' },
      readout('snd'),
      { type: 'buttons', when: () => io().snd === 'file', buttons: [
        { label: 'Load sound file', onClick: () => pickFile('audio/*,video/*', (f) => {
          io().sndName = f.name; io().snd = 'file'; ctx.save();
          S.loadFile(f, 'snd:' + ctx.comp.id).then(() => { refresh(); ctx.clock.restart(); }).catch(() => {});
        }) },
        { label: 'Remove', onClick: () => { S.removeFile('snd:' + ctx.comp.id); io().sndName = ''; ctx.save(); refresh(); } },
      ] },
      { k: 'io_vol', label: 'Volume', min: 0, max: 1.5, step: 0.01, value: o0.vol, lfo: false, format: pct, when: () => io().snd === 'file' },
      { type: 'buttons', when: () => io().snd === 'input', buttons: [
        { label: 'Start listening', onClick: () => S.startInput(io().device).then(refresh) },
        { label: 'Stop', onClick: () => { S.stopInput(); refresh(); } },
      ] },
      { k: 'io_dev', type: 'chips', label: 'Input', value: o0.device, options: devOpts(), lfo: false, when: () => io().snd === 'input' && S.devices.length > 0 },
      meterRow(),
    ] },
    { name: 'Hits', rows: [
      { type: 'note', text: 'How easily each kind of hit is heard. Higher hears more of them.' },
      ...HITS.map(([b, name]) => ({ k: 'io_s_' + b, label: name, min: 0, max: 1, step: 0.01, value: o0.sens[b], lfo: false, format: pct })),
    ] },
  ] };
}

function syncLeft(ctx) {
  const LP = ctx.LP, o = ctx.comp.io; if (!LP) return;
  LP.set('io_follow', o.follow, true); LP.set('io_lat', o.latency, true); LP.set('io_midiIn', o.midiIn, true);
  LP.set('io_midOn', o.midOn, true); LP.set('io_midLoop', o.midLoop, true); LP.set('io_snd', o.snd, true);
  LP.set('io_vol', o.vol, true); LP.set('io_dev', o.device, true);
  HITS.forEach(([b]) => LP.set('io_s_' + b, o.sens[b], true));
  ctx.sound.vol = o.vol; ctx.sound.sens = o.sens; ctx.midi.latency = o.latency;
}

function sndText(ctx) {
  const S = ctx.sound, o = ctx.comp.io;
  if (S.status) return S.status;
  if (o.snd === 'file') return S.buffer ? S.name + ' · ' + clockText(S.duration) : 'No file yet.';
  if (o.snd === 'input') return S.mode === 'input' ? 'Listening.' : 'Not listening yet.';
  return 'Sound moves nothing until it has something to listen to.';
}
const clockText = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

let lastRead = 0;
export function tickSignals(ctx, now) {
  // the meter each frame
  const c = EL.meter;
  if (c && c.isConnected) {
    const g = c.getContext('2d'), W = c.width, H = c.height, S = ctx.sound, lv = S.levels;
    g.clearRect(0, 0, W, H);
    const ink = getComputedStyle(c).color || '#fff';
    const bars = [['Bass', lv.bass], ['Middle', lv.mid], ['Highs', lv.high], ['All', lv.all]];
    const bw = (W - 3 * 16) / 4;
    g.font = '20px system-ui, sans-serif'; g.textBaseline = 'top';
    bars.forEach(([name, v], i) => {
      const x = i * (bw + 16);
      g.globalAlpha = 0.18; g.fillStyle = ink; g.fillRect(x, 34, bw, 10);
      g.globalAlpha = 0.9; g.fillRect(x, 34, bw * Math.min(1, v), 10);
      g.globalAlpha = 0.55; g.fillText(name, x, 0);
      const f = S.flash[i];
      g.globalAlpha = 0.15 + 0.85 * f; g.beginPath(); g.arc(x + 7, 70, 7, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 0.55; g.fillText(HITS[i][1], x + 20, 60);
    });
    g.globalAlpha = 1;
  }
  if (now - lastRead < 200) return;
  lastRead = now;
  const C = ctx.clock, M = ctx.midi, o = ctx.comp.io;
  if (EL.pos) {
    const b = C.beats, bar = Math.floor(b / 4) + 1, beat = Math.floor(b % 4) + 1;
    const ci = M.clockInfo();
    const who = C.sync ? (ci.running ? ' · following Ableton' : ' · waiting for Ableton to play') : C.playing ? '' : ' · paused';
    EL.pos.textContent = 'Bar ' + bar + '.' + beat + ' · ' + C.tempo.toFixed(1) + ' bpm' + who;
  }
  if (EL.midi) EL.midi.textContent = !M.supported ? 'This browser has no MIDI. Use Chrome or Edge.' : !M.access ? (M.status || 'Not connected.') :
    M.status + (M.last ? ' · last: ' + M.last : '') + (M.clockInfo().seen ? ' · clock coming in' : '');
  if (EL.mid) { const m = o.mid; EL.mid.textContent = m ? m.name + ' · ' + m.notes.length + ' notes · ' + m.len / 4 + ' bars · ' + m.tempo + ' bpm in the file' : 'No file. Notes from it play like live MIDI.'; }
  if (EL.snd) EL.snd.textContent = sndText(ctx);
}

/* ------------------------------------------------------------------ inspector › Modulation and Reactions --------------- */
const newId = (comp, p) => { comp.n = (comp.n || 0) + 1; return p + comp.n; };

function firstControl(ctx, L) {
  const own = controlsOf(ctx, L.id).filter((c) => c.group !== 'Layer');
  const pref = ['bright', 'amt', 'size', 'glow', 'level'].map((k) => own.find((c) => c.k === k)).find(Boolean) || own[0];
  return pref ? pref.k : '_scale';
}

export function motionTabs(ctx, L) {
  const comp = ctx.comp, values = {};
  const owners = L ? [L.id].concat(L.fx.map((f) => f.id)) : comp.master.fx.map((f) => f.id);
  const routes = comp.routes.filter((r) => owners.includes(r.to));
  const reacts = L ? comp.reacts.filter((r) => r.layer === L.id) : [];
  const actions = L ? (ctx.engine.layerInst(L.id) || {}).actions || [] : [];
  const tabs = [];

  /* ---- Modulation */
  const addRoute = () => {
    if (!owners.length) return;
    const r = { id: newId(comp, 'r'), on: true, to: owners[0], k: L ? firstControl(ctx, L) : (controlsOf(ctx, owners[0])[0] || {}).k,
      src: 'lfo', shape: 'sine', sync: 'beats', rate: 4, hz: 0.5, phase: 0, band: 'bass', ch: 0, cc: 1, react: reacts[0] ? reacts[0].id : '',
      amt: 0.25, centre: 'mid', smooth: 0 };
    comp.routes.push(r); ctx.save(); ctx.rebuild();
  };
  const allReacts = comp.reacts.map((e, i) => [e.id, (i + 1) + ' · ' + reactTitle(ctx, e)]);
  const routeGroup = (r, n) => {
    const P = '@' + r.id + '.', is = (s) => () => r.src === s;
    Object.assign(values, { [P + 'src']: r.src, [P + 'shape']: r.shape, [P + 'sync']: r.sync, [P + 'rate']: r.rate, [P + 'hz']: r.hz, [P + 'phase']: r.phase,
      [P + 'band']: r.band, [P + 'ch']: r.ch, [P + 'cc']: r.cc, [P + 'react']: r.react, [P + 'amt']: r.amt, [P + 'centre']: r.centre, [P + 'smooth']: r.smooth });
    return { name: n + ' · ' + labelOf(ctx, r.to, r.k) + (r.on ? '' : ' (off)'), open: true, rows: [
      pickRow(ctx, owners, 'Moves', r.to + '|' + r.k, (v) => { const [to, k] = v.split('|'); r.to = to; r.k = k; ctx.save(); ctx.rebuild(); }),
      { k: P + 'src', type: 'chips', seg: true, label: 'Moved by', value: r.src, lfo: false, options: [['lfo', 'LFO'], ['sound', 'Sound'], ['cc', 'MIDI CC'], ['react', 'Reaction']] },
      { k: P + 'shape', type: 'chips', label: 'Shape', value: r.shape, lfo: false, options: LFO_SHAPES, when: is('lfo') },
      { k: P + 'sync', type: 'chips', seg: true, label: 'Speed', value: r.sync, lfo: false, options: [['beats', 'With the tempo'], ['free', 'Free']], when: is('lfo') },
      { k: P + 'rate', type: 'chips', label: 'One cycle', value: r.rate, lfo: false, options: RATES, when: () => r.src === 'lfo' && r.sync !== 'free' },
      { k: P + 'hz', label: 'Rate', min: 0.01, max: 20, step: 0.01, value: r.hz, lfo: false, format: (v) => v.toFixed(2) + ' Hz', when: () => r.src === 'lfo' && r.sync === 'free' },
      { k: P + 'phase', label: 'Starts at', min: 0, max: 1, step: 0.01, value: r.phase, lfo: false, format: pct, when: is('lfo') },
      { k: P + 'band', type: 'chips', seg: true, label: 'Band', value: r.band, lfo: false, options: [['bass', 'Bass'], ['mid', 'Middle'], ['high', 'Highs'], ['all', 'All']], when: is('sound') },
      { k: P + 'ch', label: 'Channel', min: 0, max: 16, step: 1, value: r.ch, lfo: false, format: chName, when: is('cc') },
      { k: P + 'cc', label: 'CC number', min: 0, max: 127, step: 1, value: r.cc, lfo: false, format: (v) => String(Math.round(v)), when: is('cc') },
      { type: 'buttons', when: is('cc'), buttons: [{ label: 'Learn', onClick: () => learn(ctx, (ev) => {
        if (ev.type !== 'cc') return false; r.ch = ev.ch; r.cc = ev.cc; ctx.save(); ctx.rebuild(); ctx.say('Now CC ' + ev.cc + ' on channel ' + ev.ch); return true; }) }] },
      { k: P + 'react', type: 'chips', label: 'Reaction', value: r.react, lfo: false, options: allReacts.length ? allReacts : [['', 'No reactions yet']], when: is('react'),
        tip: 'A reaction\'s fade in and out, as a value: 1 while it shows, falling back to 0.' },
      { k: P + 'amt', label: 'Amount', min: -1, max: 1, step: 0.005, value: r.amt, lfo: false, format: (v) => (v > 0 ? '+' : '') + Math.round(v * 100) + '%',
        tip: 'How far it moves the control, as a share of the control\'s whole range. Below 0 it moves the other way.' },
      { k: P + 'centre', type: 'chips', seg: true, label: 'Moves', value: r.centre, lfo: false, options: [['up', 'Up from the value'], ['mid', 'Around the value']] },
      { k: P + 'smooth', label: 'Smoothing', min: 0, max: 2, step: 0.01, value: r.smooth, lfo: false, format: secs },
      { type: 'buttons', buttons: [
        { label: r.on ? 'Switch off' : 'Switch on', onClick: () => { r.on = !r.on; ctx.save(); ctx.rebuild(); } },
        { label: 'Remove', onClick: () => { comp.routes.splice(comp.routes.indexOf(r), 1); ctx.save(); ctx.rebuild(); } },
      ] },
    ] };
  };
  tabs.push({ id: 'mod', name: 'Modulation', groups: [
    { name: 'Add modulation', flat: true, rows: owners.length ? [
      { type: 'note', text: 'An LFO, the sound, a MIDI knob or a reaction moves a control up and down from where you set it.' },
      { type: 'buttons', buttons: [{ label: '+ Modulation', onClick: addRoute }] },
    ] : [{ type: 'note', text: 'Add an effect to the whole picture first: its controls can then be moved.' }] },
  ].concat(routes.map((r, i) => routeGroup(r, i + 1))) });

  if (!L) return { tabs, values, change: (k, v) => change(ctx, k, v) };

  /* ---- Reactions */
  const ctrls = controlsOf(ctx, L.id);
  const addReact = () => {
    const sets = [{ to: L.id, k: '_x', by: 'pitch', lo: 15, hi: 85 }];
    const b = ctrls.find((c) => c.k === 'bright') || ctrls.find((c) => c.k === '_op');
    sets.push({ to: L.id, k: b.k, by: 'vel', lo: b.k === 'bright' ? 0.3 : 0.2, hi: b.k === 'bright' ? 4 : 1 });
    const e = { id: newId(comp, 'e'), on: true, layer: L.id, when: 'note', from: 'any', ch: 0, lo: 36, hi: 84, band: 'kick', every: 1, cc: 1, chance: 1,
      show: 'hold', len: 1, att: 0, rel: 0.15, vamt: 0, sets, glide: 0, back: false, act: '' };
    comp.reacts.push(e); ctx.save(); ctx.rebuild();
  };
  const reactGroup = (e, n) => {
    const P = '@' + e.id + '.', w = (...s) => () => s.includes(e.when);
    e.sets = e.sets || [];
    while (e.sets.length < 3) e.sets.push({ to: '', k: '', by: 'pitch', lo: 0, hi: 1 });
    Object.assign(values, { [P + 'when']: e.when, [P + 'from']: e.from, [P + 'ch']: e.ch, [P + 'lo']: e.lo, [P + 'hi']: e.hi, [P + 'band']: e.band,
      [P + 'every']: e.every, [P + 'cc']: e.cc, [P + 'chance']: e.chance, [P + 'show']: e.show, [P + 'len']: e.len, [P + 'att']: e.att, [P + 'rel']: e.rel,
      [P + 'vamt']: e.vamt, [P + 'glide']: e.glide, [P + 'back']: e.back, [P + 'act']: e.act });
    const strength = () => (e.when === 'note' ? 'Velocity' : 'Strength');
    const setRows = [];
    e.sets.forEach((st, i) => {
      const has = () => !!e.sets[i].k, sp = st.k ? specOf(ctx, st.to, st.k) : null;
      const shown = () => i === 0 || !!e.sets[i - 1].k;
      Object.assign(values, { [P + 's' + i + 'by']: st.by, [P + 's' + i + 'lo']: st.lo, [P + 's' + i + 'hi']: st.hi });
      setRows.push(pickRow(ctx, [L.id].concat(L.fx.map((f) => f.id)), i ? 'And sets' : 'Sets', st.k ? st.to + '|' + st.k : '', (v) => {
        const [to, k] = v ? v.split('|') : ['', ''];
        const s2 = e.sets[i]; s2.to = to; s2.k = k;
        const c = k ? specOf(ctx, to, k) : null;
        if (c) { const span = c.max - c.min; s2.lo = c.k === '_x' || c.k === '_y' ? 15 : c.min + span * 0.1; s2.hi = c.k === '_x' || c.k === '_y' ? 85 : c.min + span * 0.6; }
        ctx.save(); ctx.rebuild();
      }, { none: 'Nothing', when: shown }));
      if (!sp) return;
      setRows.push({ k: P + 's' + i + 'by', type: 'chips', seg: true, label: 'Comes from', value: st.by, lfo: false, when: () => shown() && has(),
        options: [['pitch', 'Pitch'], ['vel', strength()], ['rand', 'Random'], ['fixed', 'Value']] });
      const row = { min: sp.min, max: sp.max, step: sp.step || 0.01, format: sp.format, lfo: false };
      setRows.push(Object.assign({ k: P + 's' + i + 'lo', label: st.by === 'fixed' ? 'Value' : 'From', value: st.lo, when: () => shown() && has() }, row));
      setRows.push(Object.assign({ k: P + 's' + i + 'hi', label: 'To', value: st.hi, when: () => shown() && has() && e.sets[i].by !== 'fixed',
        tip: 'Low notes (or soft hits) give From, high notes (or hard hits) give To.' }, row));
    });
    const anySet = () => e.sets.some((s) => s.k);
    return { name: n + ' · ' + reactTitle(ctx, e) + (e.on ? '' : ' (off)'), open: true, rows: [
      { k: P + 'when', type: 'chips', seg: true, label: 'When', value: e.when, lfo: false, options: [['note', 'A note'], ['hit', 'A sound hit'], ['beat', 'A beat'], ['bar', 'A bar'], ['cc', 'A MIDI CC']] },
      { k: P + 'from', type: 'chips', seg: true, label: 'Notes from', value: e.from, lfo: false, options: [['any', 'Anywhere'], ['live', 'Live MIDI'], ['file', 'The .mid file']], when: w('note') },
      { k: P + 'ch', label: 'Channel', min: 0, max: 16, step: 1, value: e.ch, lfo: false, format: chName, when: w('note', 'cc') },
      { k: P + 'lo', label: 'Lowest note', min: 0, max: 127, step: 1, value: e.lo, lfo: false, format: (v) => noteName(Math.round(v)), when: w('note') },
      { k: P + 'hi', label: 'Highest note', min: 0, max: 127, step: 1, value: e.hi, lfo: false, format: (v) => noteName(Math.round(v)), when: w('note') },
      { k: P + 'band', type: 'chips', seg: true, label: 'Hit', value: e.band, lfo: false, options: HITS, when: w('hit') },
      { k: P + 'every', label: 'Every', min: 1, max: 16, step: 1, value: e.every, lfo: false, format: (v) => (Math.round(v) === 1 ? 'each one' : Math.round(v) + (e.when === 'bar' ? ' bars' : ' beats')), when: w('beat', 'bar') },
      { k: P + 'cc', label: 'CC number', min: 0, max: 127, step: 1, value: e.cc, lfo: false, format: (v) => String(Math.round(v)), when: w('cc'), tip: 'Fires when the control passes its middle going up.' },
      { type: 'buttons', when: w('note', 'cc'), buttons: [
        { label: 'Learn', onClick: () => learn(ctx, (ev) => {
          if (e.when === 'cc' ? ev.type !== 'cc' : ev.type !== 'note') return false;
          if (ev.type === 'cc') { e.cc = ev.cc; e.ch = ev.ch; } else { e.lo = e.hi = ev.note; e.ch = ev.ch; e.when = 'note'; }
          ctx.save(); ctx.rebuild(); ctx.say(ev.type === 'cc' ? 'Now CC ' + ev.cc : 'Now ' + noteName(ev.note) + ' on channel ' + ev.ch); return true; }) },
        { label: 'Try it', onClick: () => tryIt(ctx, e) },
      ] },
      { type: 'buttons', when: w('hit', 'beat', 'bar'), buttons: [{ label: 'Try it', onClick: () => tryIt(ctx, e) }] },
      { k: P + 'chance', label: 'Chance', min: 0, max: 1, step: 0.01, value: e.chance, lfo: false, format: pct },
      { k: P + 'show', type: 'chips', seg: true, label: 'Shows the layer', value: e.show, lfo: false,
        options: [['hold', e.when === 'note' ? 'While held' : 'For a while'], ['flash', 'Flash'], ['toggle', 'On / off'], ['none', 'Always shown']],
        tip: 'While held: the layer shows only while a note is down. Flash: for a set time after each one. On / off: each one switches it. Always shown: the layer is not hidden; the reaction only sets things.' },
      { k: P + 'len', type: 'chips', label: 'For', value: e.len, lfo: false, options: LENS, when: () => e.show === 'flash' || (e.show === 'hold' && e.when !== 'note') || e.show === 'none' },
      { k: P + 'att', label: 'Fade in', min: 0, max: 4, step: 0.01, value: e.att, lfo: false, format: secs },
      { k: P + 'rel', label: 'Fade out', min: 0, max: 8, step: 0.01, value: e.rel, lfo: false, format: secs },
      { k: P + 'vamt', label: e.when === 'note' ? 'Soft notes fainter' : 'Soft hits fainter', min: 0, max: 1, step: 0.01, value: e.vamt, lfo: false, format: pct, when: () => e.show !== 'none',
        tip: 'At 100% a soft note shows the layer faintly and a hard one fully.' },
      ...setRows,
      { k: P + 'glide', label: 'Glide', min: 0, max: 2, step: 0.01, value: e.glide, lfo: false, format: secs, when: anySet, tip: 'How long a set value takes to get there.' },
      { k: P + 'back', type: 'chips', seg: true, label: 'Afterwards', value: e.back, lfo: false, options: [[false, 'Keep the values'], [true, 'Go back as it fades']], when: anySet },
      { k: P + 'act', type: 'chips', label: 'Also does', value: e.act, lfo: false, options: [['', 'Nothing more']].concat(actions.map((a) => [a[0], a[1]])), when: () => actions.length > 0 },
      { type: 'buttons', buttons: [
        { label: e.on ? 'Switch off' : 'Switch on', onClick: () => { e.on = !e.on; ctx.save(); ctx.rebuild(); } },
        { label: 'Remove', onClick: () => { comp.reacts.splice(comp.reacts.indexOf(e), 1); ctx.save(); ctx.rebuild(); } },
      ] },
    ] };
  };
  tabs.push({ id: 'react', name: 'Reactions', groups: [
    { name: 'Add a reaction', flat: true, rows: [
      { type: 'note', text: 'A note, a sound hit, a beat or a MIDI control shows this layer, sets its controls, or makes it do something. A new one starts as: a note shows it, its pitch sets where it is across, its velocity how bright.' },
      { type: 'buttons', buttons: [{ label: '+ Reaction', onClick: addReact }] },
    ] },
  ].concat(reacts.map((e, i) => reactGroup(e, i + 1))) });
  return { tabs, values, change: (k, v) => change(ctx, k, v) };
}

function reactTitle(ctx, e) {
  const L = ctx.findLayer(ctx.comp, e.layer), who = L ? L.name : '';
  const w = e.when === 'note' ? (e.lo === e.hi ? noteName(e.lo) : noteName(Math.min(e.lo, e.hi)) + '–' + noteName(Math.max(e.lo, e.hi)))
    : e.when === 'hit' ? (HITS.find((h) => h[0] === e.band) || ['', 'Hit'])[1] : e.when === 'cc' ? 'CC ' + e.cc : e.every > 1 ? 'Every ' + e.every + ' ' + e.when + 's' : 'Each ' + e.when;
  return w + (ctx.comp.sel === e.layer ? '' : ' → ' + who);
}

/* a change in the Modulation or Reactions tab */
function change(ctx, k, v) {
  const m = /^@([re]\d+)\.(\w+)$/.exec(k); if (!m) return false;
  const comp = ctx.comp, o = (m[1][0] === 'r' ? comp.routes : comp.reacts).find((x) => x.id === m[1]);
  if (!o) return true;
  const f = m[2], sm = /^s(\d)(by|lo|hi)$/.exec(f);
  if (['ch', 'cc', 'lo', 'hi', 'every'].includes(f)) v = Math.round(v);
  // opening the panel sends every value once: only what really changed counts
  if (sm) { const st = o.sets[+sm[1]]; if (!st || st[sm[2]] === v) return true; st[sm[2]] = v; }
  else { if (o[f] === v) return true; o[f] = v; }
  ctx.save();
  // what changes which rows show, or the names, is rebuilt; the rest only refreshes
  if (f === 'when' || f === 'src' || f === 'show' || (sm && sm[2] === 'by')) ctx.rebuild();
  else if (ctx.insp) ctx.insp.refresh();
  return true;
}

function learn(ctx, fn) {
  const M = ctx.midi;
  if (!M.access) { ctx.say('Connect MIDI first: left panel › Signals › MIDI.'); return; }
  ctx.say('Play a note or move a control…');
  const want = (ev) => { if (!fn(ev)) M.learn = want; };
  M.learn = want;
}

function tryIt(ctx, e) {
  const emit = ctx.emit;
  if (e.when === 'note') {
    const lo = Math.min(e.lo, e.hi), hi = Math.max(e.lo, e.hi), note = lo + Math.floor(Math.random() * (hi - lo + 1)), ch = e.ch || 1;
    const src = e.from === 'file' ? 'file' : 'live';
    emit({ type: 'note', on: true, ch, note, vel: 0.5 + Math.random() * 0.5, src });
    setTimeout(() => emit({ type: 'note', on: false, ch, note, vel: 0, src }), 450);
  } else if (e.when === 'hit') emit({ type: 'hit', band: e.band, strength: 0.6 + Math.random() * 0.4 });
  else if (e.when === 'cc') { emit({ type: 'cc', ch: e.ch || 1, cc: e.cc, value: 0 }); emit({ type: 'cc', ch: e.ch || 1, cc: e.cc, value: 1 }); }
  else emit({ type: e.when, n: 0 });
}

/* a small mark on every control something moves or sets */
export function markModded(ctx) {
  const insp = ctx.insp; if (!insp) return;
  const comp = ctx.comp, keys = new Set();
  comp.routes.forEach((r) => { if (r.on) keys.add(r.to + '|' + r.k); });
  comp.reacts.forEach((e) => { if (e.on) (e.sets || []).forEach((s) => s.k && keys.add((s.to || e.layer) + '|' + s.k)); });
  const sel = comp.sel;
  requestAnimationFrame(() => {
    insp.element.querySelectorAll('[data-k]').forEach((row) => {
      const k = row.dataset.k, fx = /^(f\d+)\.(.+)$/.exec(k);
      const key = fx ? fx[1] + '|' + fx[2] : sel + '|' + k;
      row.classList.toggle('st-mod', keys.has(key));
    });
  });
}

export { defaultsOf };
