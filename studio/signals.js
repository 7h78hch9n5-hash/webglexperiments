/* The studio's panels for signals (left panel › Signals: the clock, MIDI, a .mid file, sound) and for what they move
   (the inspector's Modulation and Reactions tabs). All kit rows; the engine side is core/mod.js. */
import { LFO_SHAPES } from './core/mod.js';
import { noteName } from './core/midi.js';
import { defaultsOf } from './core/engine.js';
import { upgradeFx } from './core/play.js';

const RATES = [[0.25, '1/16'], [0.5, '1/8'], [1, '1 beat'], [2, '2 beats'], [4, '1 bar'], [8, '2 bars'], [16, '4 bars'], [32, '8 bars']];
const LENS = [[0.125, '1/32'], [0.25, '1/16'], [0.5, '1/8'], [1, '1 beat'], [2, '2 beats'], [4, '1 bar'], [8, '2 bars']];
const HITS = [['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat'], ['loud', 'Loud']];
const pct = (v) => Math.round(v * 100) + '%';
const secs = (v) => (v ? v.toFixed(2) + ' s' : 'none');
const chName = (v) => (v ? 'Ch ' + Math.round(v) : 'Any');

/* the place, size, turn and opacity every layer has: the same as the Layer tab's */
const TRANSFORM_ROWS = [
  { k: '_x', label: 'Across', min: -50, max: 150, step: 0.1, neutral: false, format: (v) => v.toFixed(1) + '%' },
  { k: '_y', label: 'Down', min: -50, max: 150, step: 0.1, neutral: false, format: (v) => v.toFixed(1) + '%' },
  { k: '_scale', label: 'Size', min: 0.05, max: 6, step: 0.01, format: (v) => Math.round(v * 100) + '%' },
  { k: '_rot', label: 'Turn', min: -360, max: 360, step: 0.5, format: (v) => v.toFixed(1) + '°' },
  { k: '_op', label: 'Opacity', min: 0, max: 1, step: 0.001, format: (v) => Math.round(v * 100) + '%' },
];

export function ioDefaults(comp) {
  [comp.master].concat(comp.layers).forEach((o) => o.fx.forEach(upgradeFx));
  comp.routes = comp.routes || [];
  comp.reacts = comp.reacts || [];
  comp.knobs = comp.knobs || {};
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
/* which of Ableton's tracks (core/ableton.js), by name: the ones in the set now, and the one already picked. want: 'midi' puts those first */
function trackRow(ctx, value, want, onPick, when) {
  return {
    type: 'custom', when,
    build(d) {
      d.className = 'st-pick';
      const l = ctx.ableton.tracks.filter((t) => (want === 'midi' ? t.midi : t.audio)).map((t) => t.name).filter((n, i, a) => a.indexOf(n) === i);
      if (value && !l.includes(value)) l.unshift(value);
      const lab = document.createElement('span'), sel = document.createElement('select'); lab.textContent = 'Track'; sel.setAttribute('aria-label', 'Ableton track');
      if (!value) l.unshift('');
      l.forEach((n) => { const o = document.createElement('option'); o.value = n; o.textContent = n || (ctx.ableton.on ? 'Pick a track' : 'Connect Ableton first (Signals)'); sel.appendChild(o); });
      sel.value = value || ''; sel.addEventListener('change', () => { if (sel.value) onPick(sel.value); }); d.append(lab, sel);
    },
  };
}
/* the first track that fits, for something that has just been told to listen to one */
export const firstTrack = (ctx, want) => (ctx.ableton.tracks.find((t) => (want === 'midi' ? t.midi : t.audio) && !t.group) || {}).name || '';
/* what the composition listens to: the notes and the meters of which tracks */
export function tracksUsed(comp) {
  const notes = new Set(), levels = new Set();
  comp.reacts.forEach((e) => { if (e.on && e.track) { if (e.when === 'note' && e.from === 'track') notes.add(e.track); if (e.when === 'hit' && e.band === 'track') levels.add(e.track); } });
  comp.routes.forEach((r) => { if (r.on && r.src === 'track' && r.track) levels.add(r.track); });
  [comp.master].concat(comp.layers).forEach((o) => o.fx.forEach((f) => { const p = f.play; if (p && p.track) { if (p.src.includes('tnote')) notes.add(p.track); if (p.src.includes('thit')) levels.add(p.track); } }));
  return [[...notes].sort(), [...levels].sort()];
}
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
  const AB = ctx.ableton; let abTracks = '';
  AB.onchange = () => { refresh(); const s = JSON.stringify(AB.tracks.map((t) => t.name)); if (s !== abTracks) { abTracks = s; if (document.querySelector('.st-pick select[aria-label="Ableton track"]')) ctx.rebuild(); } };
  const connectLive = () => { try { localStorage.setItem('studio-ableton', '1'); } catch (e) {} AB.connect(); refresh(); };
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
    try { if (localStorage.getItem('studio-ableton') === '1') AB.connect(); } catch (e) {}
    ctx.compOpened();
  }, 0);

  ctx.onLeft = (k, v) => {
    if (!k.startsWith('io_')) return false;
    const o = io();
    if (k === 'io_midiIn') { o.midiIn = v; M.choose(v); }
    else if (k === 'io_follow') { o.follow = v; if (v === 'midi' && !M.access) connect(); if (v === 'live' && !AB.on) connectLive(); }
    else if (k === 'io_lat') { o.latency = v; M.latency = AB.latency = v; }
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
    S.vol = o.vol; S.sens = o.sens; M.latency = AB.latency = o.latency;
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
        options: [['own', 'The studio'], ['midi', 'MIDI clock'], ['live', 'Ableton']],
        tip: 'Ableton: the add-on below sets the tempo, the place in the song, play and stop. MIDI clock: the same over the IAC bus (in Ableton\'s settings, Link, Tempo & MIDI, the IAC output: Sync on).' },
      { k: 'io_lat', label: 'Latency', min: -100, max: 300, step: 1, value: o0.latency, lfo: false, format: (v) => Math.round(v) + ' ms',
        when: () => io().follow !== 'own', tip: 'If the picture is ahead of the sound, raise this until a beat and its flash line up.' },
    ] },
    { name: 'Ableton', open: true, rows: [
      readout('live'),
      { type: 'note', when: () => !AB.on, text: 'The add-on sends the names of your tracks, what they play and how loud they are, so you can pick a track wherever something listens. Unzip it into Music › Ableton › User Library › Remote Scripts (make that folder if it is not there), start Live again, and in its settings under Link, Tempo & MIDI pick Confluence_Studio as a Control Surface. Then press Connect.' },
      { type: 'buttons', when: () => !AB.on, buttons: [
        { label: 'Connect', onClick: connectLive },
        { label: 'Get the add-on', onClick: () => { const a = document.createElement('a'); a.href = 'ableton/Confluence_Studio.zip'; a.download = 'Confluence_Studio.zip'; document.body.appendChild(a); a.click(); a.remove(); } },
      ] },
      { type: 'buttons', when: () => AB.on, buttons: [{ label: 'Disconnect', onClick: () => { try { localStorage.removeItem('studio-ableton'); } catch (e) {} AB.stop(); if (io().follow === 'live') { io().follow = 'own'; ctx.save(); } refresh(); } }] },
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
  ctx.sound.vol = o.vol; ctx.sound.sens = o.sens; ctx.midi.latency = ctx.ableton.latency = o.latency;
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
    const who = C.sync ? (C.sync.running ? ' · following Ableton' : ' · waiting for Ableton to play') : C.playing ? '' : ' · paused';
    EL.pos.textContent = 'Bar ' + bar + '.' + beat + ' · ' + C.tempo.toFixed(1) + ' bpm' + who;
  }
  const AB = ctx.ableton;
  if (EL.live) EL.live.textContent = AB.on ? 'Connected' + (AB.live ? ' to Live ' + AB.live : '') + ' · ' + AB.tracks.length + (AB.tracks.length === 1 ? ' track' : ' tracks') : AB.wanted ? 'Looking for Ableton…' : 'Not connected.';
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
    newRoute(ctx, owners[0], L ? firstControl(ctx, L) : (controlsOf(ctx, owners[0])[0] || {}).k, 'lfo');
    ctx.save(); ctx.rebuild();
  };
  const routeGroup = (r, n) => ({ name: n + ' · ' + labelOf(ctx, r.to, r.k) + (r.on ? '' : ' (off)'), open: true, rows: [
    pickRow(ctx, owners, 'Moves', r.to + '|' + r.k, (v) => { const [to, k] = v.split('|'); r.to = to; r.k = k; ctx.save(); ctx.rebuild(); }),
  ].concat(routeRows(ctx, r, values, false)) });
  const elsewhere = (name) => ({ name, rows: [{ type: 'note', text: 'Open under its control right now. Done there brings it back here.' }] });
  const inl = (r) => ctx.open && ctx.open === r.to + '|' + r.k;
  tabs.push({ id: 'mod', name: 'Modulation', groups: [
    { name: 'Add modulation', flat: true, rows: owners.length ? [
      { type: 'note', text: 'An LFO, the sound, a MIDI knob or a reaction moves a control up and down from where you set it.' },
      { type: 'buttons', buttons: [{ label: '+ Modulation', onClick: addRoute }] },
    ] : [{ type: 'note', text: 'Add an effect to the whole picture first: its controls can then be moved.' }] },
  ].concat(routes.map((r, i) => (inl(r) ? elsewhere((i + 1) + ' · ' + labelOf(ctx, r.to, r.k)) : routeGroup(r, i + 1)))) });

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
      { k: P + 'from', type: 'chips', seg: true, label: 'Notes from', value: e.from, lfo: false, options: [['any', 'Anywhere'], ['live', 'Live MIDI'], ['file', 'The .mid file'], ['track', 'A track']], when: w('note') },
      trackRow(ctx, e.track, 'midi', (v) => { e.track = v; ctx.save(); }, () => e.when === 'note' && e.from === 'track'),
      { k: P + 'ch', label: 'Channel', min: 0, max: 16, step: 1, value: e.ch, lfo: false, format: chName, when: () => e.when === 'cc' || (e.when === 'note' && e.from !== 'track') },
      { k: P + 'lo', label: 'Lowest note', min: 0, max: 127, step: 1, value: e.lo, lfo: false, format: (v) => noteName(Math.round(v)), when: w('note') },
      { k: P + 'hi', label: 'Highest note', min: 0, max: 127, step: 1, value: e.hi, lfo: false, format: (v) => noteName(Math.round(v)), when: w('note') },
      { k: P + 'band', type: 'chips', seg: true, label: 'Hit', value: e.band, lfo: false, options: HITS.concat([['track', 'A track']]), when: w('hit') },
      trackRow(ctx, e.track, 'audio', (v) => { e.track = v; ctx.save(); }, () => e.when === 'hit' && e.band === 'track'),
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
  ].concat(reacts.map((e, i) => ((e.sets || []).some((st) => st && st.k && ctx.open === (st.to || e.layer) + '|' + st.k)
    ? elsewhere((i + 1) + ' · ' + reactTitle(ctx, e)) : reactGroup(e, i + 1)))) });
  return { tabs, values, change: (k, v) => change(ctx, k, v) };
}


/* a modulation route's own rows (in the Modulation tab, or right under the control it moves: inline) */
function routeRows(ctx, r, values, inline) {
  const comp = ctx.comp, P = '@' + r.id + '.', is = (src) => () => r.src === src;
  const allReacts = comp.reacts.map((e, i) => [e.id, (i + 1) + ' · ' + reactTitle(ctx, e)]);
  Object.assign(values, { [P + 'src']: r.src, [P + 'shape']: r.shape, [P + 'sync']: r.sync, [P + 'rate']: r.rate, [P + 'hz']: r.hz, [P + 'phase']: r.phase, [P + 'soft']: r.soft || 0, [P + 'bend']: r.bend || 0,
    [P + 'band']: r.band, [P + 'ch']: r.ch, [P + 'cc']: r.cc, [P + 'react']: r.react, [P + 'amt']: r.amt, [P + 'centre']: r.centre, [P + 'smooth']: r.smooth, [P + 'axis']: r.axis || 'x' });
  const rows = [
    { k: P + 'src', type: 'chips', seg: true, label: 'Moved by', value: r.src, lfo: false, options: [['lfo', 'LFO'], ['sound', 'Sound'], ['track', 'Ableton track'], ['cc', 'MIDI CC'], ['react', 'Reaction'], ['pointer', 'Pointer']] },
    trackRow(ctx, r.track, 'audio', (v) => { r.track = v; ctx.save(); }, is('track')),
    { k: P + 'axis', type: 'chips', seg: true, label: 'Follows', value: r.axis || 'x', lfo: false, options: [['x', 'Across'], ['y', 'Up'], ['down', 'Pressed']], when: is('pointer'),
      tip: 'The pointer over the picture in Interact mode (I): how far across, how far up, or whether it is pressed.' },
    { k: P + 'shape', type: 'chips', label: 'Shape', value: r.shape, lfo: false, options: LFO_SHAPES, when: is('lfo') },
    { k: P + 'soft', label: 'Glide', min: 0, max: 1, step: 0.01, value: r.soft || 0, lfo: false, format: (v) => (v ? pct(v) : 'off'), when: () => r.src === 'lfo' && r.shape !== 'drift',
      tip: 'Softens the shape. A ramp, pulse or step slides to its new value instead of jumping, a triangle turns round, a sine rests longer at its top and bottom.' },
    { k: P + 'bend', label: 'Slope', min: -1, max: 1, step: 0.01, value: r.bend || 0, lfo: false, format: (v) => (Math.abs(v) < 0.005 ? 'straight' : (v > 0 ? '+' : '') + pct(v)),
      when: () => r.src === 'lfo' && (r.shape === 'up' || r.shape === 'down'), tip: 'Bends the ramp. Above 0 it sets off slowly and ends fast, below 0 it sets off fast and eases out.' },
    { k: P + 'sync', type: 'chips', seg: true, label: 'Speed', value: r.sync, lfo: false, options: [['beats', 'With the tempo'], ['free', 'Free']], when: is('lfo') },
    { k: P + 'rate', type: 'chips', label: 'One cycle', value: r.rate, lfo: false, options: RATES, when: () => r.src === 'lfo' && r.sync !== 'free' },
    { k: P + 'hz', label: 'Rate', min: 0.01, max: 20, step: 0.01, value: r.hz, lfo: false, format: (v) => v.toFixed(2) + ' Hz', when: () => r.src === 'lfo' && r.sync === 'free' },
    { k: P + 'phase', label: 'Starts at', min: 0, max: 1, step: 0.01, value: r.phase, lfo: false, format: pct, when: is('lfo') },
    { k: P + 'band', type: 'chips', seg: true, label: 'Band', value: r.band, lfo: false, options: [['bass', 'Bass'], ['mid', 'Middle'], ['high', 'Highs'], ['all', 'All']], when: is('sound') },
    { k: P + 'ch', label: 'Channel', min: 0, max: 16, step: 1, value: r.ch, lfo: false, format: chName, when: is('cc') },
    { k: P + 'cc', label: 'CC number', min: 0, max: 127, step: 1, value: r.cc, lfo: false, format: (v) => String(Math.round(v)), when: is('cc') },
    { type: 'buttons', when: is('cc'), buttons: [{ label: 'Learn', onClick: () => learnCC(ctx, r) }] },
    { k: P + 'react', type: 'chips', label: 'Reaction', value: r.react, lfo: false, options: allReacts.length ? allReacts : [['', 'No reactions yet']], when: is('react'),
      tip: 'A reaction\'s fade in and out, as a value: 1 while it shows, falling back to 0.' },
    { k: P + 'amt', label: 'Amount', min: -1, max: 1, step: 0.005, value: r.amt, lfo: false, format: (v) => (v > 0 ? '+' : '') + Math.round(v * 100) + '%',
      tip: 'How far it moves the control, as a share of the control\'s whole range. Below 0 it moves the other way.' },
    { k: P + 'centre', type: 'chips', seg: true, label: 'Moves', value: r.centre, lfo: false, options: [['up', 'Up from the value'], ['mid', 'Around the value']] },
    { k: P + 'smooth', label: 'Smoothing', min: 0, max: 2, step: 0.01, value: r.smooth, lfo: false, format: secs },
  ];
  const off = { label: r.on ? 'Switch off' : 'Switch on', run: () => { r.on = !r.on; ctx.save(); ctx.rebuild(); } };
  const del = { label: 'Remove', run: () => { comp.routes.splice(comp.routes.indexOf(r), 1); ctx.save(); ctx.rebuild(); } };
  if (inline) return [headRow(srcName(ctx, r) + (r.on ? '' : ' (off)'))].concat(rows, [footRow(ctx, [off, del])]);
  return rows.concat([{ type: 'buttons', buttons: [off, del].map((b) => ({ label: b.label, onClick: b.run })) }]);
}
const learnCC = (ctx, r) => learn(ctx, (ev) => {
  if (ev.type !== 'cc') return false; r.ch = ev.ch; r.cc = ev.cc; ctx.save(); ctx.rebuild(); ctx.say('Now CC ' + ev.cc + ' on channel ' + ev.ch); return true; });
function srcName(ctx, r) {
  if (r.src === 'lfo') return 'LFO · ' + ((LFO_SHAPES.find((x) => x[0] === r.shape) || ['', 'Sine'])[1]);
  if (r.src === 'sound') return 'Sound · ' + ({ bass: 'Bass', mid: 'Middle', high: 'Highs', all: 'All' }[r.band] || 'Bass');
  if (r.src === 'track') return 'Track · ' + (r.track || 'none yet');
  if (r.src === 'cc') return 'MIDI CC ' + r.cc;
  if (r.src === 'pointer') return 'Pointer · ' + ({ x: 'Across', y: 'Up', down: 'Pressed' }[r.axis || 'x']);
  const e = ctx.comp.reacts.find((x) => x.id === r.react);
  return 'Reaction' + (e ? ' · ' + reactTitle(ctx, e) : '');
}
/* the first and last rows of an inline editor: a name, and Done with the rest */
function headRow(text) {
  return { type: 'custom', build(d) { d.className = 'st-inl-head'; d.textContent = text; } };
}
function footRow(ctx, btns) {
  return {
    type: 'custom',
    build(d) {
      d.className = 'ctl-btns st-inl-foot';
      [{ label: 'Done', run: () => { ctx.open = null; ctx.rebuild(); } }].concat(btns).forEach((b) => {
        const el = document.createElement('button'); el.type = 'button'; el.textContent = b.label; el.addEventListener('click', b.run); d.appendChild(el);
      });
    },
  };
}

function reactTitle(ctx, e) {
  const L = ctx.findLayer(ctx.comp, e.layer), who = L ? L.name : '';
  const w = e.when === 'note' && e.from === 'track' ? 'Notes of ' + (e.track || 'a track') : e.when === 'hit' && e.band === 'track' ? 'Hits of ' + (e.track || 'a track') : e.when === 'note' ? (e.lo === e.hi ? noteName(e.lo) : noteName(Math.min(e.lo, e.hi)) + '–' + noteName(Math.max(e.lo, e.hi)))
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
  // told to listen to a track: the first one that fits, over the whole keyboard a part usually spans
  if (v === 'track' && (f === 'from' || f === 'band' || f === 'src')) { const want = f === 'from' ? 'midi' : 'audio', l = ctx.ableton.tracks; if (!o.track || (l.length && !l.some((t) => t.name === o.track && t[want]))) o.track = firstTrack(ctx, want); if (f === 'from' && o.lo === 36 && o.hi === 84) { o.lo = 24; o.hi = 96; } }
  ctx.save();
  // what changes which rows show, or the names, is rebuilt; the rest only refreshes
  if (f === 'when' || f === 'src' || f === 'from' || f === 'band' || f === 'show' || (sm && sm[2] === 'by')) ctx.rebuild();
  else if (ctx.insp) ctx.insp.refresh();
  return true;
}

/* the next note that is played (an effect's Plays: Hits, Note) */
export const learnNote = (ctx, fn) => learn(ctx, (ev) => { if (ev.type !== 'note') return false; fn(ev); return true; });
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
    const src = e.from === 'file' ? 'file' : e.from === 'track' ? 'track:' + e.track : 'live';
    emit({ type: 'note', on: true, ch, note, vel: 0.5 + Math.random() * 0.5, src });
    setTimeout(() => emit({ type: 'note', on: false, ch, note, vel: 0, src }), 450);
  } else if (e.when === 'hit') emit({ type: 'hit', band: e.band === 'track' ? 'track:' + e.track : e.band, strength: 0.6 + Math.random() * 0.4 });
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

/* ------------------------------------------------------------------ inline: right on each control ---------------------- */
export function newRoute(ctx, to, k, src) {
  const comp = ctx.comp;
  const r = { id: newId(comp, 'r'), on: true, to, k, src: src || 'lfo', shape: 'sine', sync: 'beats', rate: 4, hz: 0.5, phase: 0, band: 'bass', ch: 0, cc: 1,
    react: '', amt: src === 'sound' ? 0.4 : 0.25, centre: src === 'lfo' ? 'mid' : 'up', smooth: src === 'sound' ? 0.05 : 0 };
  comp.routes.push(r);
  return r;
}
/* a reaction on the layer that sets this one control: from a note (pitch or velocity) or a sound hit (a kick that falls back) */
function newSetter(ctx, layerId, to, k, how) {
  const comp = ctx.comp, c = specOf(ctx, to, k), span = c ? c.max - c.min : 1, v = valueOf(ctx, to, k);
  const posLike = /^_(x|y|rot)$/.test(k);
  const e = { id: newId(comp, 'e'), on: true, layer: layerId, when: how === 'hit' ? 'hit' : 'note', from: 'any', ch: 0, lo: 36, hi: 84, band: 'kick', every: 1, cc: 1,
    chance: 1, show: 'none', len: 0.25, att: 0, rel: how === 'hit' ? 0.35 : 0.15, vamt: 0, glide: 0, back: how === 'hit', act: '',
    sets: [{ to, k, by: how === 'hit' ? 'vel' : posLike ? 'pitch' : 'vel',
      lo: posLike ? (k === '_rot' ? -45 : 15) : v, hi: posLike ? (k === '_rot' ? 45 : 85) : Math.min(c ? c.max : v + 1, v + span * 0.35) }] };
  comp.reacts.push(e);
  return e;
}
function valueOf(ctx, to, k) {
  const live = ctx.valueNow && ctx.valueNow(to, k); if (live !== undefined) return live;
  const L = ctx.findLayer(ctx.comp, to); if (L) return L.values[k];
  const f = ctx.findFx(ctx.comp, to); return f ? f.fx.values[k] : 0;
}
/* everything that moves or sets one control */
function onKey(ctx, to, k) {
  const comp = ctx.comp;
  return {
    routes: comp.routes.filter((r) => r.to === to && r.k === k),
    sets: comp.reacts.flatMap((e) => (e.sets || []).map((st, i) => ({ e, st, i })).filter((x) => x.st.k === k && (x.st.to || x.e.layer) === to)),
  };
}

/* a reaction's rows when opened under a control it sets: when it fires and how it sets this control */
function setterRows(ctx, e, i, values) {
  const P = '@' + e.id + '.', st = e.sets[i], sp = specOf(ctx, st.to || e.layer, st.k), w = (...x) => () => x.includes(e.when);
  Object.assign(values, { [P + 'when']: e.when, [P + 'from']: e.from, [P + 'ch']: e.ch, [P + 'lo']: e.lo, [P + 'hi']: e.hi, [P + 'band']: e.band,
    [P + 'every']: e.every, [P + 'cc']: e.cc, [P + 'rel']: e.rel, [P + 'back']: e.back, [P + 'glide']: e.glide,
    [P + 's' + i + 'by']: st.by, [P + 's' + i + 'lo']: st.lo, [P + 's' + i + 'hi']: st.hi });
  const row = { min: sp ? sp.min : 0, max: sp ? sp.max : 1, step: (sp && sp.step) || 0.01, format: sp && sp.format, lfo: false };
  const strength = e.when === 'note' ? 'Velocity' : 'Strength';
  const off = { label: e.on ? 'Switch off' : 'Switch on', run: () => { e.on = !e.on; ctx.save(); ctx.rebuild(); } };
  const del = { label: 'Remove', run: () => {
    e.sets.splice(i, 1);
    const left = e.sets.some((x) => x && x.k) || e.show !== 'none' || e.act;
    if (!left) ctx.comp.reacts.splice(ctx.comp.reacts.indexOf(e), 1);
    ctx.save(); ctx.rebuild(); } };
  const more = { label: 'All its settings', run: () => { ctx.open = null; ctx.rebuild(); if (ctx.insp) ctx.insp.showTab('react'); } };
  return [
    headRow('Reaction · ' + reactTitle(ctx, e) + (e.on ? '' : ' (off)')),
    { k: P + 'when', type: 'chips', seg: true, label: 'When', value: e.when, lfo: false, options: [['note', 'A note'], ['hit', 'A sound hit'], ['beat', 'A beat'], ['bar', 'A bar'], ['cc', 'A MIDI CC']] },
    { k: P + 'from', type: 'chips', seg: true, label: 'Notes from', value: e.from, lfo: false, options: [['any', 'Anywhere'], ['live', 'Live MIDI'], ['file', 'The .mid file'], ['track', 'A track']], when: w('note') },
    trackRow(ctx, e.track, 'midi', (v) => { e.track = v; ctx.save(); }, () => e.when === 'note' && e.from === 'track'),
    { k: P + 'lo', label: 'Lowest note', min: 0, max: 127, step: 1, value: e.lo, lfo: false, format: (v) => noteName(Math.round(v)), when: w('note') },
    { k: P + 'hi', label: 'Highest note', min: 0, max: 127, step: 1, value: e.hi, lfo: false, format: (v) => noteName(Math.round(v)), when: w('note') },
    { k: P + 'band', type: 'chips', seg: true, label: 'Hit', value: e.band, lfo: false, options: HITS.concat([['track', 'A track']]), when: w('hit') },
      trackRow(ctx, e.track, 'audio', (v) => { e.track = v; ctx.save(); }, () => e.when === 'hit' && e.band === 'track'),
    { k: P + 'every', label: 'Every', min: 1, max: 16, step: 1, value: e.every, lfo: false, format: (v) => (Math.round(v) === 1 ? 'each one' : String(Math.round(v))), when: w('beat', 'bar') },
    { k: P + 'cc', label: 'CC number', min: 0, max: 127, step: 1, value: e.cc, lfo: false, format: (v) => String(Math.round(v)), when: w('cc') },
    { k: P + 's' + i + 'by', type: 'chips', seg: true, label: 'Comes from', value: st.by, lfo: false, options: [['pitch', 'Pitch'], ['vel', strength], ['rand', 'Random'], ['fixed', 'Value']] },
    Object.assign({ k: P + 's' + i + 'lo', label: st.by === 'fixed' ? 'Value' : 'From', value: st.lo }, row),
    Object.assign({ k: P + 's' + i + 'hi', label: 'To', value: st.hi, when: () => e.sets[i] && e.sets[i].by !== 'fixed' }, row),
    { k: P + 'back', type: 'chips', seg: true, label: 'Afterwards', value: e.back, lfo: false, options: [[false, 'Keep the value'], [true, 'Fall back']] },
    { k: P + 'rel', label: 'Falls back over', min: 0, max: 8, step: 0.01, value: e.rel, lfo: false, format: secs, when: () => !!e.back },
    { k: P + 'glide', label: 'Glide', min: 0, max: 2, step: 0.01, value: e.glide, lfo: false, format: secs },
    { type: 'custom', build(d) {
      d.className = 'ctl-btns st-inl-tools';
      const add = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.addEventListener('click', fn); d.appendChild(b); };
      if (e.when === 'note' || e.when === 'cc') add('Learn', () => learn(ctx, (ev) => {
        if (e.when === 'cc' ? ev.type !== 'cc' : ev.type !== 'note') return false;
        if (ev.type === 'cc') { e.cc = ev.cc; e.ch = ev.ch; } else { e.lo = e.hi = ev.note; e.ch = ev.ch; }
        ctx.save(); ctx.rebuild(); return true; }));
      add('Try it', () => tryIt(ctx, e));
    } },
    footRow(ctx, [more, off, del]),
  ];
}

/* The inspector's tabs with the open control's editors put right under it. key → 'owner id|key'. */
export function inlineTabs(ctx, L, tabs, values) {
  ctx.inlineIds = new Set();
  const open = ctx.open; if (!open) return tabs;
  const sel = L ? L.id : null;
  const keyOf = (k) => { const m = /^(f\d+)\.(.+)$/.exec(k); return m ? m[1] + '|' + m[2] : sel ? sel + '|' + k : null; };
  let found = false;
  const out = tabs.map((t) => ({ ...t, groups: (t.groups || []).map((g) => {
    if (!(g.rows || []).some((r) => r && r.k && keyOf(r.k) === open)) return g;
    const rows = [];
    g.rows.forEach((r) => {
      rows.push(r);
      if (!r || !r.k || keyOf(r.k) !== open) return;
      found = true;
      const [to, k] = open.split('|'), on = onKey(ctx, to, k);
      on.routes.forEach((x) => ctx.inlineIds.add('@' + x.id + '.'));
      on.sets.forEach((x) => ctx.inlineIds.add('@' + x.e.id + '.'));
      on.routes.forEach((x) => rows.push(...routeRows(ctx, x, values, true)));
      on.sets.forEach((x) => rows.push(...setterRows(ctx, x.e, x.i, values)));
    });
    return { ...g, rows, open: true };
  }) }));
  if (!found) ctx.open = null;
  return out;
}

/* ---- the menu a right-click (or a long press) on a control opens */
let menu = null;
/* where a row is on screen: quiet-look rows are display: contents (no box of their own), so take their children's */
function boxOf(row) {
  const r = row.getBoundingClientRect();
  if (r.width || r.height) return r;
  let l = 1e9, t = 1e9, rt = -1e9, b = -1e9;
  for (const c of row.querySelectorAll('*')) { const q = c.getBoundingClientRect(); if (!q.width && !q.height) continue; l = Math.min(l, q.left); t = Math.min(t, q.top); rt = Math.max(rt, q.right); b = Math.max(b, q.bottom); }
  return rt > l ? { left: l, top: t, right: rt, bottom: b, width: rt - l, height: b - t } : r;
}
function closeMenu() { if (menu) { menu.remove(); menu = null; } }
export function attachMenu(ctx) {
  const insp = ctx.insp; if (!insp) return;
  const root = insp.element, sel = ctx.comp.sel;
  const target = (t) => {
    if (t.closest && t.closest('.ctl-lfo-btn, .ctl-sbadge, .ctl-lfo-ed')) return null;   // the kit's own LFO button and editor
    const row = t.closest && t.closest('[data-k]'); if (!row || !root.contains(row)) return null;
    const k = row.dataset.k; if (k[0] === '@') return null;
    const m = /^(f\d+)\.(.+)$/.exec(k), to = m ? m[1] : sel, key = m ? m[2] : k;
    if (!to || to === 'comp' || !specOf(ctx, to, key)) return null;
    return { row, to, k: key };
  };
  const open = (x) => {
    closeMenu();
    const insp = ctx.insp;
    const layerId = ctx.findLayer(ctx.comp, x.to) ? x.to : (ctx.findFx(ctx.comp, x.to) || {}).owner && ctx.findFx(ctx.comp, x.to).owner.id;
    const isLayer = !!ctx.findLayer(ctx.comp, layerId || '');
    menu = document.createElement('div'); menu.className = 'ctl-cmenu st-menu'; menu.setAttribute('role', 'menu');
    const h = document.createElement('div'); h.className = 'ctl-sub'; h.textContent = labelOf(ctx, x.to, x.k); menu.appendChild(h);
    const item = (label, fn, hint) => {
      const b = document.createElement('button'); b.className = 'ctl-mitem'; b.setAttribute('role', 'menuitem');
      const sp = document.createElement('span'); sp.textContent = label; b.appendChild(sp);
      if (hint) { const kb = document.createElement('kbd'); kb.textContent = hint; b.appendChild(kb); }
      b.addEventListener('click', () => { closeMenu(); fn(); }); menu.appendChild(b);
    };
    const show = () => { ctx.open = x.to + '|' + x.k; ctx.save(); ctx.rebuild(); };
    // keyframes first: they set the control along the timeline
    if (ctx.keyItems) { ctx.keyItems(x.to, x.k, item); const hr0 = document.createElement('div'); hr0.className = 'st-menu-line'; menu.appendChild(hr0); }
    const on = onKey(ctx, x.to, x.k);
    on.routes.forEach((r) => item(srcName(ctx, r), show, (r.amt > 0 ? '+' : '') + Math.round(r.amt * 100) + '%'));
    on.sets.forEach(({ e }) => item('Reaction · ' + reactTitle(ctx, e), show));
    // LFO, Sound and a sound hit open the kit's LFO editor under the control (the gallery's)
    const pk = x.row.dataset.k, kc = (insp.lfos() || {})[pk];
    if (kc && (kc.on || kc.kev)) item(kc.on ? (kc.src === 'sound' ? 'Follows the sound' : 'LFO') + (kc.kev ? ' + kick' : '') : 'Kick', () => openKnobEd(ctx, pk), Math.round((kc.on ? kc.depth : Math.abs(kc.kamt == null ? .25 : kc.kamt)) * 100) + '%');
    if (on.routes.length || on.sets.length || (kc && (kc.on || kc.kev))) { const hr = document.createElement('div'); hr.className = 'st-menu-line'; menu.appendChild(hr); }
    const roomUp = () => { const sp = specOf(ctx, x.to, x.k), v = insp.get(pk); return !sp || (v - sp.min) / ((sp.max - sp.min) || 1) < 0.5; };
    item('LFO', () => { insp.setLfo(pk, Object.assign({}, kc, { on: true, src: 'wave' })); openKnobEd(ctx, pk); }, 'moves it');
    item('Sound', () => { insp.setLfo(pk, Object.assign({}, kc, { on: true, src: 'sound', band: (kc && kc.band) || 'bass', pol: roomUp() ? 'up' : 'down' })); openKnobEd(ctx, pk); }, 'moves it');
    item('Pointer', () => { const r = newRoute(ctx, x.to, x.k, 'pointer'); r.axis = x.k === '_y' ? 'y' : 'x'; r.centre = 'mid'; r.amt = 0.5; r.smooth = 0.08; show(); }, 'moves it');
    item('MIDI knob', () => { const r = newRoute(ctx, x.to, x.k, 'cc'); r.amt = 1; r.centre = 'up'; show(); if (ctx.midi.access) learnCC(ctx, r); }, 'moves it');
    if (ctx.ableton.on) item('Ableton track', () => { const r = newRoute(ctx, x.to, x.k, 'track'); r.track = firstTrack(ctx, 'audio'); r.amt = roomUp() ? 0.4 : -0.4; r.smooth = 0.05; show(); }, 'moves it');
    if (isLayer) {
      if (ctx.ableton.on) item('Notes of a track', () => { const e = newSetter(ctx, layerId, x.to, x.k, 'note'); e.from = 'track'; e.track = firstTrack(ctx, 'midi'); e.lo = 24; e.hi = 96; show(); }, 'sets it');
      item('A note', () => { newSetter(ctx, layerId, x.to, x.k, 'note'); show(); }, 'sets it');
    }
    item('A sound hit', () => { insp.setLfo(pk, Object.assign({ on: false }, kc, { kev: 'kick', kamt: kc && kc.kamt != null ? kc.kamt : (roomUp() ? 0.25 : -0.25) })); openKnobEd(ctx, pk); }, 'kicks it');
    if (on.routes.length || on.sets.length || (kc && (kc.on || kc.kev))) item('Remove all', () => {
      const comp = ctx.comp;
      if (kc) { insp.clearLfo(pk); if (comp.knobs[ctx.inspFor]) delete comp.knobs[ctx.inspFor][pk]; }
      comp.routes = comp.routes.filter((r) => !on.routes.includes(r));
      on.sets.forEach(({ e, st }) => { e.sets.splice(e.sets.indexOf(st), 1); if (!e.sets.some((y) => y && y.k) && e.show === 'none' && !e.act) comp.reacts.splice(comp.reacts.indexOf(e), 1); });
      ctx.open = null; ctx.save(); ctx.rebuild();
    });
    root.appendChild(menu);
    // under the control (above it near the bottom of the window), as wide as the control
    const a = boxOf(x.row), hh = menu.offsetHeight, H = window.innerHeight;
    let top = a.bottom + 4; if (top + hh > H - 8) top = a.top - hh - 4;
    Object.assign(menu.style, { top: Math.max(8, top) + 'px', left: a.left + 'px', width: Math.max(220, a.width) + 'px', right: 'auto' });
    const f = menu.querySelector('.ctl-mitem'); if (f) f.focus();
    menu.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeMenu(); }
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        const it = [...menu.querySelectorAll('.ctl-mitem')], i = it.indexOf(document.activeElement);
        ev.preventDefault(); const n = it[(i + (ev.key === 'ArrowDown' ? 1 : -1) + it.length) % it.length]; if (n) n.focus();
      }
    });
  };
  root.addEventListener('contextmenu', (ev) => { const x = target(ev.target); if (!x) return; ev.preventDefault(); ev.stopPropagation(); open(x); }, true);
  // touch: a long press
  let lp = null;
  root.addEventListener('pointerdown', (ev) => {
    if (menu && !menu.contains(ev.target)) closeMenu();
    if (ev.pointerType === 'mouse') return;
    const x = target(ev.target); if (!x) return;
    lp = { x: ev.clientX, y: ev.clientY, id: ev.pointerId, t: setTimeout(() => { lp = null; open(x); if (navigator.vibrate) navigator.vibrate(8); }, 550) };
  }, true);
  const end = (ev) => { if (lp && ev.pointerId === lp.id) { clearTimeout(lp.t); lp = null; } };
  root.addEventListener('pointermove', (ev) => { if (lp && ev.pointerId === lp.id && Math.hypot(ev.clientX - lp.x, ev.clientY - lp.y) > 8) end(ev); }, true);
  root.addEventListener('pointerup', end, true); root.addEventListener('pointercancel', end, true);
}
/* the kit's LFO editor under a control: open it (the control's own LFO button does the same) */
export function openKnobEd(ctx, pk) {
  const root = ctx.insp && ctx.insp.element; if (!root) return;
  const row = root.querySelector('[data-k="' + CSS.escape(pk) + '"]'); if (!row) return;
  const grid = row.parentNode, ed = grid && [...grid.children].find((n) => n.classList.contains('ctl-lfo-ed') && n.previousElementSibling === row);
  if (ed && !ed.hidden) return;
  const b = [...row.querySelectorAll('.ctl-sbadge, .ctl-lfo-btn')].find((n) => n.offsetParent !== null) || row.querySelector('.ctl-sbadge, .ctl-lfo-btn');
  if (b) b.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}
document.addEventListener('pointerdown', (ev) => { if (menu && !menu.contains(ev.target) && !(menu.parentNode && menu.parentNode.contains(ev.target))) closeMenu(); }, true);

/* inline editor rows get a line down their left side, and the control they belong to its mark */
export function markInline(ctx) {
  const insp = ctx.insp; if (!insp) return;
  requestAnimationFrame(() => {
    const ids = [...(ctx.inlineIds || [])];
    insp.element.querySelectorAll('[data-k^="@"]').forEach((row) => { if (ids.some((p) => row.dataset.k.startsWith(p))) row.classList.add('st-inl'); });
    const head = insp.element.querySelector('.st-inl-head');
    if (head) head.scrollIntoView({ block: 'nearest' });
  });
}
