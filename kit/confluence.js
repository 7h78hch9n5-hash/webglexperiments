/* Built by scripts/build-kit.js from kit/src/ (build 4e46748e29). Do not edit; edit kit/src/ or kit/gallery.js. */
/* =============================================================== panel.js
   The Confluence control kit: a schema-driven panel of knobs.

   No dependencies. Works as a plain <script> (window.createPanel) or as a module if you add an export line.
   Its styles are panel.css; everything is scoped under .ctl-panel, .ctl-fab and .ctl-bar.

   Quick start
     const panel = createPanel({ storageKey: 'myapp', title: 'My page', tabs: [...] });
     function frame(now) { panel.tick(dt); draw(panel.values); requestAnimationFrame(frame); }
   panel.values is a live object of the current values, LFO and kick movement included. Read it every frame; never write to
   it (use panel.set).

   What you pass
     title, storageKey (settings are kept in localStorage under it), start: 'open' | 'closed', tempo
     tabs: [{ id, name, groups: [{ name, open, rows: [...] }] }]
     presets: [{ name, desc, values }], keep: [keys a preset leaves alone]     a list on the first tab, 'Presets'
     io: false leaves the import, export and copy buttons out of the header; exportName names the exported file
     lfoTab: the tab that gets the Tempo & LFOs and Triggers groups, at its end. Or place them yourself: { builtIn: 'lfo' },
       { builtIn: 'triggers' } and { builtIn: 'views' } in a tab's groups stand where those groups go
     camera: { canvas, orbit(dx, dy), pan(dx, dy), zoom(factor, x, y), focus(x, y), get(), go(view, entry), tab }
       for a scene with a 3D camera. Camera mode (the cube button at the canvas's lower left, or hold Ctrl) turns the canvas into
       a viewport: drag orbits, right/Shift/middle-drag pans, wheel or pinch zooms, two fingers pan, double-click calls focus.
       Distances are CSS pixels; the page turns them into its own camera's terms. get() returns where the camera is (any JSON),
       go() takes it back there. Views (a built-in group, in camera.tab) saves get() under a name; each view is a trigger
       reaction too. canvas: an element, a selector or a function returning one
     shortcuts: { key: { label, run } }
     bar: [{ id, label, run, key, icon, camera } | '|']   the floating bar under the picture; api.status() writes its readout.
       icon: 'pause', 'play' or an <svg> string makes it an icon button (label is its name; barLabel(id, 'Play') swaps the
       icon by name). camera: true puts it in camera mode's bar instead (with Save view and Done) when there is a camera.
       [dock] The bar sits top left and keeps the readout, icons and pop items; words become pads, a grid shown over the
       picture (bottom centre) by the bar's Pads switch (key P), with the macro knobs above them by Macros (key M).
       pad: true / false forces an item either way. on() items are lit pads. Pads and macros are each a block a person can
       move (grip on top, snaps to edges) and resize (corner: columns and size fit the box drawn); kept in the store's dock.lay
     scenes: false                                 leaves out the Scenes & macros tab (macros, scenes, setlist)
     statusGroup: 'Quality'                       tapping the readout opens that group of the panel beside the bar
     events: [[id, name]]                         things that happen in your scene; report each with api.trigger(id)
     reactions: [[id, name, fn]]                  things a trigger may do
     isPaused: () => bool                         nothing triggers while this is true

   Rows
     { k, label, min, max, step, value, format, tip }           a knob. A range of exactly 360 makes it endless (or wrap: true/false);
                                                                lfo: false leaves off the LFO segment; neutral sets the point it draws from
     { k, type: 'chips', label, value, options: [[value, name]], tip }
                                                                a choice. On/Off and Yes/No become a switch; two or three options step
                                                                on a click; more open a list; long names make it two cells wide
     { type: 'sub', text }                                      a section band; what follows starts a new row
     { type: 'note', text }   { type: 'buttons', buttons: [{ label, onClick }] }   { type: 'color', k, label, value } or { colors: [...] }
     { type: 'text', k, label, value }   { type: 'custom', build(el, api) }

   What you get back
     values, set(k, v), get(k), tick(dt), status(text), barLabel(id, text), trigger(eventId), beats(),
     show(), hide(), toggle(), isOpen(), showTab(id), on('change' | 'preset' | 'tab', fn),
     snapshot(), load(values), reset(), applyPreset(name), exportJson(), importJson(data), lfos(), setLfo(k, cfg), clearLfo(k),
     undo(), redo(), history(),
     macros(), newMacro(name), addToMacro(key, slot), removeMacro(slot)     on('macros')
     scenes(), saveScene(name), goScene(id, seconds), setlist(), playSetlist(), stopSetlist(), nextStep()   on('scenes'), on('scene'), on('setlist')
     camera(on), views(), saveView(name), goView(id), updateView(id, patch), removeView(id)   on('camera'), on('views')
     find(text), closeFind()                      search: / or ⌘K opens it; every tab's controls are filtered in place
     edit(on), layout(), resetLayout()            edit mode: move, rename, notes for Claude; layout() is what Export saves

   Edit mode keeps its layout in the browser (with the settings, under storageKey) and lays the panel out by it each time the
   page opens. Its export ('ctl-layout') carries the layout, the changes in words and the notes, for Claude to write into the
   tabs spec. Once the spec matches the layout, the browser drops the layout by itself.
   ====================================================================== */
(function (global) {
'use strict';

const CHEVRON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg>';
const ICON_EXPAND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 9l4 4 4-4M8 15l4 4 4-4"/></svg>';
const ICON_COLLAPSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 13l4-4 4 4M8 19l4-4 4 4"/></svg>';
/* [surface] choices named after a shape show the shape (only when the control is called Shape) */
const SHAPE_SVG = {
  disc: '<circle cx="8" cy="8" r="5" fill="currentColor"/>',
  ball: '<circle cx="8" cy="8" r="6" fill="currentColor" opacity=".35"/><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="6" cy="6.5" r="1.1" fill="currentColor"/><circle cx="9.6" cy="9.4" r="1.4" fill="currentColor"/><circle cx="9.8" cy="5.6" r=".8" fill="currentColor"/><circle cx="5.8" cy="10.2" r=".8" fill="currentColor"/>',   // [quiet] a sphere full of dust
  ring: '<circle cx="8" cy="8" r="4.6" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  shell: '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.8"/><ellipse cx="8" cy="8" rx="6" ry="2" fill="none" stroke="currentColor" stroke-width=".9" opacity=".55"/>',   // [quiet] the skin of a sphere, hollow
  cross: '<path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  diamond: '<path d="M8 2.5 13.5 8 8 13.5 2.5 8z" fill="currentColor"/>',
  square: '<rect x="3.5" y="3.5" width="9" height="9" rx="1" fill="currentColor"/>',
  squares: '<rect x="3.5" y="3.5" width="9" height="9" rx="1" fill="currentColor"/>',
  rectangles: '<rect x="2" y="5" width="12" height="6" rx="1" fill="currentColor"/>',
  both: '<rect x="1.5" y="4.5" width="6" height="6" rx="1" fill="currentColor"/><rect x="9" y="6" width="6" height="4" rx="1" fill="currentColor"/>',
  slab: '<path d="M1.5 7 7.5 4.5 14.5 6.5 8.5 9z" fill="currentColor" opacity=".45"/><path d="M1.5 7v2.6l7 2.4V9zM8.5 9v3l6-2.5V6.5z" fill="currentColor"/>',   // [quiet] a flat block, seen from above
  star: '<path d="M8 2.2l1.75 3.6 3.95.55-2.86 2.78.68 3.94L8 11.2l-3.52 1.87.68-3.94L2.3 6.35l3.95-.55z" fill="currentColor"/>',
  smooth: '<path d="M1.5 8c1.6-4.5 3.4-4.5 5 0s3.4 4.5 5 0 2.4-3 3-2.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  pulse: '<path d="M1.5 11h3V5h2v6h3V5h2v6h3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>',
  steps: '<path d="M1.5 12h3.5V8.5h3.5V5h3.5V3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>',
  sweep: '<path d="M1.5 12 7 4v8l5.5-8v8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>'
};
const SHAPE_GLYPH = (name, label) => {
  if (!/shape/i.test(String(label || ''))) return null;
  const k = String(name || '').trim().toLowerCase(), d = SHAPE_SVG[k];
  return d ? '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">' + d + '</svg>' : null;
};
const ICON_KEYS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 9.5h.01M10 9.5h.01M13.5 9.5h.01M17 9.5h.01M6.5 14.5h11"/></svg>';
const ICON_UNDO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
const ICON_REDO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>';
const ICON_HIST = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5"/><path d="M3.5 4v4.5H8"/><path d="M12 7.5V12l3 2"/></svg>';
const ICON_EXPORT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v10M8 10.5l4 4 4-4M5 19h14"/></svg>';
const ICON_IMPORT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V5M8 8.5l4-4 4 4M5 19h14"/></svg>';
const ICON_COPY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="10" height="11" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
const ICON_MORE = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5.5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18.5" cy="12" r="1.7"/></svg>';
/* [surface] the rail: an icon for each kind of tab, else two letters of its name */
const WAVE_SM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M2 9c2 0 2 3 4 3s2-3 4-3 2 3 4 3 2-3 4-3 2 3 4 3"/><path d="M2 16c2 0 2 3 4 3s2-3 4-3 2 3 4 3 2-3 4-3 2 3 4 3"/></svg>';
function railIcon(id, name) {
  const t = (id + ' ' + name).toLowerCase();
  if (id === '__scenes') return 'scenes';
  const m = [['presets', /preset/], ['sliders', /scene|macro|shape/], ['motion', /motion|lfo|time|tempo/], ['render', /render|export/], ['glitch', /glitch|cfx|fx\b/],
    ['tracker', /track/], ['camera', /camera|view/], ['light', /light|glow|bloom/], ['colour', /colou?r|tone|palette/], ['sound', /sound|audio/]];
  for (const [k, re] of m) if (re.test(t)) return k;
  return '';
}
const ICON_SEARCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.2"/><path d="M15.2 15.2 20 20"/></svg>';
const ICON_CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.6 19.4 7.8v8.4L12 20.4 4.6 16.2V7.8z"/><path d="M4.6 7.8 12 12l7.4-4.2M12 12v8.4"/></svg>';
const ICON_RESAVE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="3.6" height="14" rx="1.1"/><rect x="13.9" y="5" width="3.6" height="14" rx="1.1"/></svg>';
const ICON_INFO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.2"/><circle cx="12" cy="7.9" r=".6" fill="currentColor"/></svg>';
const ICON_RECORD = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="var(--ctl-rec, #ff3b30)"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.6v12.8c0 .8.9 1.3 1.6.9l10.2-6.4c.6-.4.6-1.3 0-1.7L9.6 4.8C8.9 4.3 8 4.8 8 5.6z"/></svg>';
const ICON_STOP = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="6.5" width="11" height="11" rx="1.6"/></svg>';
const ICON_NEXT = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 6.6v10.8c0 .8.9 1.3 1.6.8l7.6-5.4c.6-.4.6-1.2 0-1.6L7.6 5.8C6.9 5.3 6 5.8 6 6.6z"/><rect x="16" y="5.5" width="2.6" height="13" rx="1"/></svg>';
const ICON_TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 7h15M10 4h4M6.5 7l.8 11.6c.1.8.7 1.4 1.5 1.4h6.4c.8 0 1.4-.6 1.5-1.4L17.5 7M10 11v5.5M14 11v5.5"/></svg>';
const ICON_HIDE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 7l12 12M18 7L6 19"/></svg>';
const GEAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8M4 12h14M20 12h0"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };

/* deterministic 0..1 hash, so sample & hold repeats for the same step */
function hash(x, y, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function keyHash(k) { let h = 2166136261; for (let i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 16777619); return h | 0; }

const LFO_SHAPES = [['sine', 'Sine'], ['tri', 'Triangle'], ['sawup', 'Saw ↑'], ['sawdown', 'Saw ↓'], ['square', 'Square'], ['sh', 'S&H']];
/* little monochrome pictures of each wave, for the chips */
const WAVE_PATHS = {
  sine: 'M1 6c1.6-5.5 3.4-5.5 5 0s3.4 5.5 5 0 3.4-5.5 5 0 3.4 5.5 5 0',
  tri: 'M1 10l3-8 3 8 3-8 3 8 3-8 3 8',
  sawup: 'M1 10l5-8v8l5-8v8l5-8v8l4-6',
  sawdown: 'M1 2l5 8V2l5 8V2l5 8V2l4 6',
  square: 'M1 10h3V2h4v8h4V2h4v8h3V2h2',
  sh: 'M1 8h4V4h4v6h4V3h4v6h4',
};
const waveSvg = k => '<svg viewBox="0 0 26 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="' + WAVE_PATHS[k] + '"/></svg>';
/* which way an LFO moves a value: the bar is the value you set, the arrow where the LFO takes it */
const LFO_POLS = [['bi', 'Around value'], ['up', 'Upward'], ['down', 'Downward']];
/* [gallery] an LFO can follow the sound instead of a wave, when the page has a sound (window.Confluence.sound, kit/audio.js) */
const LFO_BANDS = [['bass', 'Bass'], ['mid', 'Mids'], ['high', 'Highs'], ['level', 'Loudness']];
const soundSrc = () => { const C = window.Confluence; return C && C.sound && typeof C.sound.level === 'function' ? C.sound : null; };
const POL_PATHS = {
  bi: 'M1.5 8h3.5M11 8h3.5M8 2.5v11M5.5 5 8 2.5 10.5 5M5.5 11 8 13.5 10.5 11',
  up: 'M2 13.5h12M8 10.5v-8M5.5 5 8 2.5 10.5 5',
  down: 'M2 2.5h12M8 5.5v8M5.5 11 8 13.5 10.5 11',
};
const polSvg = k => '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="' + POL_PATHS[k] + '"/></svg>';
/* slowest to fastest, so a slider can step through them */
const LFO_DIVS = [[32, '8 bars'], [16, '4 bars'], [8, '2 bars'], [4, '1 bar'], [2, '1/2'], [1, '1/4'], [2 / 3, '1/4T'], [0.5, '1/8'], [1 / 3, '1/8T'], [0.25, '1/16']];
const divIndex = v => { let best = 0, d = 1e9; LFO_DIVS.forEach((x, i) => { const e = Math.abs(x[0] - v); if (e < d) { d = e; best = i; } }); return best; };
const hzFromPos = v => 0.01 * Math.pow(800, v / 1000);
const posFromHz = hz => Math.round(Math.log(hz / 0.01) / Math.log(800) * 1000);
const fmtHz = hz => hz >= 1 ? hz.toFixed(2) + ' Hz' : (1 / hz).toFixed(hz < 0.1 ? 0 : 1) + ' s';

function createPanel(spec) {
  /* [studio] 2026-12-20 destroy(): the studio rebuilds its inspector for each layer, so a panel can be taken down whole. Its window and
     document listeners carry one signal, its timers and the elements it puts on the page are listed, and destroy() ends them all. */
  const KILL = new AbortController(), KI = [], KE = [];
  const KA = (t, type, fn, o) => t.addEventListener(type, fn, Object.assign({ signal: KILL.signal }, o === true ? { capture: true } : (o || {})));
  const opt = Object.assign({
    title: 'Controls', mount: document.body, storageKey: null, start: 'open',
    lfo: true, tempo: 120, presets: null, keep: [], onChange: null, onPreset: null, onTab: null, migrate: null,
  }, spec);
  const mig = (v) => (opt.migrate && v ? opt.migrate(Object.assign({}, v)) : v);   // settings saved by an older version are translated on the way in

  /* ---------------------------------------------------------- state ---- */
  const values = {}, base = {}, last = {}, freePhase = {}, outNow = {}, rows = {}, defs = {}, defaults = {};
  const groups = [], panes = {}, tabIds = [];
  const HIDE_TAB = new Set();                              // [project] tabs with hidden: true: their keys live on, nothing shows them
  const G = {}, I = {}, gOrder = [], iOrder = [], owned = new WeakMap(), fOwner = new WeakMap(), ORIG = { tabs: [], names: {} };
  let lfos = {}, openState = {}, curTab = null, beats = 0, uiClock = 0, userPresets = [], activePreset = null;
  let layout = null, camViews = [];
  const SC = { on: opt.scenes !== false, macros: [], scenes: [], steps: [], mute: 0 };   // scenes & macros (see below)                                    // edit mode's arrangement; null: as the spec has it
  const keep = new Set(opt.keep);
  const listeners = { change: [], preset: [], tab: [], camera: [], views: [], macros: [], scenes: [], scene: [], setlist: [] };
  /* events: things that happen in the scene, which the page reports with api.trigger(id). The beat and the bar are the panel's own.
     reactions: things a trigger can do, [id, name, fn]. */
  const EVENTS = [['beat', 'Beat'], ['bar', 'Bar']].concat(opt.events || []), REACTS = opt.reactions || [];
  const evName = id => (EVENTS.find(e => e[0] === id) || [0, id])[1];
  let rules = [], rulesEl = null, due = [], clock = 0;
  const RN = new Map(), RT = new Map();               // per trigger: how often its event has come, and when it last acted
  const store = {
    read() { if (!opt.storageKey) return null; try { return JSON.parse(localStorage.getItem('ctl.' + opt.storageKey) || 'null'); } catch (e) { return null; } },
    write(o) { if (!opt.storageKey) return; try { localStorage.setItem('ctl.' + opt.storageKey, JSON.stringify(o)); } catch (e) {} },
  };
  const saved = store.read() || {};
  if (saved.values) saved.values = mig(saved.values);
  /* history: every change to the settings is a step you can go back to. A drag, a typed number, a preset, an import, an
     LFO edited: each is one step, taken once the change settles (a drag when the pointer lets go). What triggers change by
     themselves, and what the page sets while it starts, joins the step you are on instead of making a new one.
     Kept for this visit only, 100 steps at most. */
  const HMAX = 100;
  let H = null, hpos = 0, hTimer = 0, hHint = '', hUser = false, hMute = 0, hHold = false, hQuiet = 0, hRestoring = false;
  const hState = () => ({ values: snapshot(), lfos: JSON.parse(JSON.stringify(lfos)), rules: JSON.parse(JSON.stringify(rules)) });
  function histNote() {
    if (!H || hRestoring) return;
    if (!hMute && (hHold || performance.now() > hQuiet)) hUser = true;      // a pointer held down is always you
    clearTimeout(hTimer);
    hTimer = setTimeout(histCommit, hHold ? 4000 : 400);
  }
  function histHint(label) {                                         // what the next step is called: a bar action, a preset
    if (!H) return;
    hHint = label || ''; clearTimeout(hTimer); hTimer = setTimeout(histCommit, hHold ? 4000 : 400);
  }
  function histCommit() {
    clearTimeout(hTimer); hTimer = 0;
    if (!H) return;
    const st = hState(), key = JSON.stringify(st), cur = H[hpos], hint = hHint, user = hUser;
    hHint = ''; hUser = false;
    if (key === cur.key) { cur.preset = activePreset; return; }
    if (!user) { cur.state = st; cur.key = key; cur.preset = activePreset; renderHist(); return; }   // folded into the step you are on
    H.splice(hpos + 1);
    H.push({ label: hint || histLabel(cur.state, st), state: st, key, preset: activePreset });
    if (H.length > HMAX) H.shift();
    hpos = H.length - 1;
    renderHist();
  }
  const nameOf = k => (defs[k] && defs[k].label) || k;
  function valText(k, v) {
    const d = defs[k], r = rows[k];
    if (r && r.type === 'slider' && r.fmt) return r.fmt(+v);
    if (d && d.options) { const o = d.options.find(o => String(Array.isArray(o) ? o[0] : o) === String(v)); if (o) return Array.isArray(o) ? o[1] : String(o); }
    if (typeof v === 'number') return String(+v.toFixed(3));
    return String(v);
  }
  function histLabel(a, b) {
    const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
    const ks = Object.keys(b.values).filter(k => !same(a.values[k], b.values[k]));
    const ls = Object.keys(Object.assign({}, a.lfos, b.lfos)).filter(k => !same(a.lfos[k], b.lfos[k]));
    const more = ks.length - 1 + ls.length + (same(a.rules, b.rules) ? 0 : 1);
    if (ks.length) return nameOf(ks[0]) + (more ? ' and ' + more + ' more' : ' ' + valText(ks[0], b.values[ks[0]]));
    if (ls.length === 1) return 'LFO on ' + nameOf(ls[0]);
    if (ls.length) return ls.length + ' LFOs';
    return 'Triggers';
  }
  function histGo(i, say) {
    if (!H) return;
    i = clamp(i, 0, H.length - 1);
    if (i === hpos) return;
    const st = H[i].state, now = snapshot(), was = hpos;
    closeTip(); closeEd();
    hRestoring = true;
    try {
      Object.keys(st.values).forEach(k => {
        if (!(k in values)) return;
        const v = st.values[k];
        values[k] = base[k] = v;
        if (JSON.stringify(now[k]) !== JSON.stringify(v)) fire(k, v);
      });
      lfos = JSON.parse(JSON.stringify(st.lfos)); rules = JSON.parse(JSON.stringify(st.rules));
      activePreset = H[i].preset || null;
      renderLfoList(); renderRules(); syncAll(); refreshPresetChips(); persist();
    } finally { hRestoring = false; }
    hpos = i; hQuiet = performance.now() + 350;        // what the page settles by itself just after is part of this step
    renderHist();
    if (say) flash(i < was ? 'Undo: ' + H[was].label : 'Redo: ' + H[i].label);
  }
  function undo() { if (hTimer) histCommit(); histGo(hpos - 1, true); }
  function redo() { if (hTimer) histCommit(); histGo(hpos + 1, true); }
  function writeStore() {
    store.write({ values: snapshot(), lfos, rules, open: openState, tab: curTab, user: userPresets, tempo: values.__tempo, layout, views: camViews, macros: SC.macros, scenes: SC.scenes, setlist: SC.steps, dock });
  }
  function persist() { writeStore(); histNote(); }
  /* values as the user set them: LFO movement is left out */
  function snapshot() {
    const o = {};
    for (const k in values) o[k] = (lfoOn(k) && k in base) ? base[k] : values[k];
    return o;
  }
  function emit(name, a, b2) { listeners[name].forEach(fn => fn(a, b2)); }
  const WHEN_KEYS = new Set(); let whenAll = false;          // [surface] the values that some row's `when` looks at
  function fire(k, v) {
    if (defs[k] && defs[k].onChange) defs[k].onChange(v, k);
    if (opt.onChange) opt.onChange(k, v, defs[k]);
    emit('change', k, v);
    if (SC.mac && k in SC.mac) macroFire(k, v);            // a macro turns its knobs
    if (!footQ) footQ = requestAnimationFrame(() => { footQ = 0; footDirty(); });   // [quiet] Reset this tab lights up
    if ((whenAll || WHEN_KEYS.has(k)) && !whenQ) whenQ = requestAnimationFrame(() => applyWhen());   // [surface] rows that depend on it
  }

  /* ------------------------------------------------------------ shell -- */
  const root = el('section', 'ctl-panel');
  root.setAttribute('aria-label', opt.title);
  root.innerHTML =
    '<div class="ctl-grip" role="button" tabindex="0" aria-label="Collapse panel"><i></i></div>' +
    '<div class="ctl-head"><span class="ctl-htitle"><b></b><small></small></span>' +   // [surface] the experiment's name, and a line under it
    '<button class="ctl-icon ctl-undo" aria-label="Undo" disabled>' + ICON_UNDO + '</button>' +
    '<button class="ctl-icon ctl-redo" aria-label="Redo" disabled>' + ICON_REDO + '</button>' +
    '<button class="ctl-icon ctl-histbtn" aria-label="History" title="History" aria-expanded="false">' + ICON_HIST + '</button>' +
    '<span class="ctl-status"></span>' +                // fills the middle: history on the left, the panel's own buttons on the right
    '<button class="ctl-icon ctl-findbtn" aria-label="Search parameters" title="Search (/)" aria-expanded="false">' + ICON_SEARCH + '</button>' +
    '<button class="ctl-icon ctl-keys" aria-label="More: edit the panel" title="More" aria-expanded="false">' + ICON_MORE + '</button>' +
    '<button class="ctl-icon ctl-fold" aria-label="Expand all groups">' + ICON_EXPAND + '</button>' +
    '<button class="ctl-icon ctl-hide" aria-label="Hide panel">' + ICON_HIDE + '</button><div class="ctl-toast" role="status" aria-live="polite"></div></div>' +
    '<div class="ctl-find" role="search">' + ICON_SEARCH + '<input type="text" placeholder="Search parameters" aria-label="Search parameters" autocomplete="off" spellcheck="false">' +
      '<span class="ctl-fcount" aria-live="polite"></span><button class="ctl-icon ctl-fx" aria-label="Close search">' + ICON_HIDE + '</button></div>' +
    '<div class="ctl-estrip" hidden><p class="ctl-ehint">Drag a tab, a group or a control to move it. Click one to rename it or leave a note for Claude.</p><div class="ctl-btns">' +
      '<button data-e="group">+ Group</button><button data-e="note">Note</button><button data-e="export">Export</button><button data-e="copy">Copy</button>' +
      '<button data-e="reset">Reset</button><button data-e="done" class="ctl-edone">Done</button></div></div>' +
    '<div class="ctl-tabs" role="tablist"></div><div class="ctl-keys-pop" role="dialog" aria-label="More" hidden></div>' +
    '<div class="ctl-keys-pop ctl-json-pop" hidden><textarea class="ctl-field" rows="5" readonly aria-label="Settings as JSON"></textarea></div>' +
    '<div class="ctl-keys-pop ctl-hist-pop" role="dialog" aria-label="History" hidden><div class="ctl-hist-head"><div class="ctl-sub">History</div><span></span></div><div class="ctl-hist"></div></div>' +
    '<div class="ctl-keys-pop ctl-epop" role="dialog" aria-label="Edit" hidden></div><div class="ctl-drop" hidden></div>' +
    '<div class="ctl-body"></div>' +
    '<div class="ctl-keysfoot" aria-label="Shortcuts"></div>' +   // the keys, always in view at the foot of the panel
    '<div class="ctl-btns ctl-iorow">' +                            // settings in and out: moved onto the Presets tab below
      '<button class="ctl-io ctl-export" title="Export settings as a .json file">Export</button>' +   // [surface] a footer, Export first
      '<button class="ctl-io ctl-import" title="Import settings from a .json file">Import</button>' +
      '<button class="ctl-io ctl-copy" title="Copy settings as JSON">Copy JSON</button></div>';
  const tabBar = root.querySelector('.ctl-tabs'), body = root.querySelector('.ctl-body');
  let scrollBox = body; const CS = {};
  /* [quiet] a quieter look (opt.quiet): values as marks (a circle that grows, a line that tilts, the number itself), the rest as
     a name and a short bar, choices as words, tabs and sections as words between slashes. opt.quiet = { hero: [keys shown large],
     line: [keys drawn as a tilting line], value: [keys shown as their number] }. Without hero keys every knob is a bar. */
  /* [quiet] the look of every panel since 2026-12-02; quiet: false keeps the control-surface look. Without a tint of the page's own,
     each tab takes a pastel of this list in turn */
  const QS = opt.quiet === false ? null : Object.assign({ hero: [], line: [], value: [] }, opt.quiet && opt.quiet !== true ? opt.quiet : {});
  const QPAL = ['#a3d2e3', '#c4b5ea', '#f0a8a0', '#dccb9f', '#f0d88e', '#abb9e6', '#e6b3c6', '#9fd8b8', '#9fc5e8', '#cdb89a'];
  /* [quiet] 2026-12-07: the gallery's shared tabs keep one colour on every page; a page's own tint() comes first, then these, then the list in turn */
  const KIT_TINT = { audio: '#f0a8a0', sound: '#f0a8a0', tracker: '#9fd8b8', render: '#cdb89a', events: '#f0a8a0', pointer: '#9fd8b8', camera: '#abb9e6' };
  if (QS) { const own = QS.tint, tabOf = gid => String(gid).split('/')[0];
    QS.tint = (gid, v) => { const c = own && own(gid, v); if (c) return c; const t = tabOf(gid);
      if (KIT_TINT[t]) return KIT_TINT[t]; if (/^cfx-(gl|glitch|grid|layers|rhythm|mosh)/.test(t)) return '#9fc5e8';
      if (own) return null; const i = tabIds.filter(x => x !== 'presets' && !KIT_TINT[x] && !/^cfx-/.test(x)).indexOf(t); return i < 0 ? null : QPAL[i % QPAL.length]; }; }
  if (QS) root.classList.add('qs');
  if (opt.side === 'left') root.classList.add('cfx-left');   // [project] the project's own panel: the same block, mirrored to the left edge                     // [surface] what scrolls (the whole column), and the rail's hooks
  const statusEl = root.querySelector('.ctl-status'), toastEl = root.querySelector('.ctl-toast');
  const subEl = root.querySelector('.ctl-htitle small');                               // [surface]
  root.querySelector('.ctl-htitle b').textContent = String(opt.title || '').replace(/^Confluence\s+/, '').replace(/\s*\(.*\)\s*$/, '');
  /* [surface] in each group up to eight knobs are dials (two rows of four) and the rest are sliders, a row each */
  let shapeQ = 0;
  const shape = () => {
    shapeQ = 0;
    body.querySelectorAll('.ctl-group .ctl-inner').forEach(inner => {
      const cs = [...inner.querySelectorAll('.ctl-kcell')].filter(c => !c.closest('.ctl-lfo-ed, .ctl-rule, .ctl-macro, .ctl-opts') && c.closest('.ctl-inner') === inner
        && !c.classList.contains('ctl-ksel') && !c.classList.contains('ctl-kstep') && c.querySelector('.ctl-strack') && !c.closest('.cs-when-off'));
      const kinds = kindStore(), kOf = c => { const r = c.closest('.ctl-krow'); return r && r.dataset.k ? kinds[r.dataset.k] : null; };
      const auto = cs.filter(c => !kOf(c));                 // a dial or slider chosen in edit mode stays; the rest follow the rule
      /* [quiet] 2026-12-08: a dial alone in its section (between two section lines) is a slider: one dial on its own wastes the row */
      const lines = [...inner.querySelectorAll('.ctl-kline')].filter(l => l.closest('.ctl-inner') === inner);
      const secOf = c => lines.filter(l => l.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING).length;
      const heroN = {}; if (QS) cs.forEach(c => { if (c.dataset.hero && !(c.closest('.ctl-krow') || {}).hidden) { const i = secOf(c); c.dataset.hsec = i; heroN[i] = (heroN[i] || 0) + 1; } });
      const lone = c => QS && c.dataset.hero && heroN[c.dataset.hsec] === 1;
      cs.forEach(c => { const want = kOf(c); const n = auto.indexOf(c);
        c.classList.toggle('ctl-slide', want ? want === 'slider' : QS ? (!c.dataset.hero || lone(c)) : (auto.length === 1 || n >= 8));     // a knob on its own is a slider
        c.classList.toggle('cs-kind-set', !!want); });
    });
    if (QS) body.querySelectorAll('.ctl-lfo-ed .ctl-kcell').forEach(c => {   // [quiet] in the LFO editor every number is a name and a short bar
      c.classList.toggle('ctl-slide', !c.classList.contains('ctl-ksel') && !c.classList.contains('ctl-kstep') && !!c.querySelector('.ctl-strack')); });
    if (typeof drawMarks === 'function') drawMarks();
    segFade();
  };
  /* [surface] a row of choices wider than the panel fades at the edge it continues past */
  const segEdge = sg => { const more = sg.scrollWidth > sg.clientWidth + 1;
    sg.classList.toggle('cs-more-r', more && sg.scrollLeft + sg.clientWidth < sg.scrollWidth - 1);
    sg.classList.toggle('cs-more-l', more && sg.scrollLeft > 1); };
  function segFade() { root.querySelectorAll('.ctl-kseg2 .ctl-seg').forEach(segEdge); }
  root.addEventListener('scroll', e => { if (e.target.classList && e.target.classList.contains('ctl-seg')) segEdge(e.target); }, true);
  KA(window, 'resize', () => requestAnimationFrame(segFade));
  new MutationObserver(() => { if (!shapeQ) shapeQ = requestAnimationFrame(shape); }).observe(body, { childList: true, subtree: true });
  new MutationObserver(() => requestAnimationFrame(segFade)).observe(root, { attributes: true, subtree: true, attributeFilter: ['hidden', 'aria-expanded'] });   // a tab shown, a group opened
  if (!document.querySelector('link[data-ctl-font]')) {   // [surface] Inter + JetBrains Mono
    const lf = document.createElement('link'); lf.rel = 'stylesheet'; lf.dataset.ctlFont = '';
    lf.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap';
    (document.head || document.documentElement).appendChild(lf);
  }
  const fab = el('button', 'ctl-fab', GEAR);
  fab.setAttribute('aria-label', 'Show ' + opt.title);
  (KE.push(root), (opt.mount || document.body).appendChild(root));
  (KE.push(fab), (opt.mount || document.body).appendChild(fab));

  /* ------------------------------------------------------- tooltips ---- */
  let openTip = null, openEd = null;
  function closeTip() { if (!openTip) return; openTip.el.hidden = true; openTip.btn.setAttribute('aria-expanded', 'false'); openTip = null; }
  function closeEd() { if (!openEd) return; openEd.ed.hidden = true; openEd.btn.setAttribute('aria-expanded', 'false'); openEd = null; }
  function toggleTip(btn, tip, cell, keepEd) {
    const same = openTip && openTip.el === tip;
    closeTip(); if (!keepEd) closeEd();
    if (same) return;
    if (cell) below(cell, tip);
    if (QS && cell) {                                            // [quiet] a list or a note floats over what is below, nothing moves
      tip.classList.add('qs-float'); const hr = tip.parentNode.getBoundingClientRect(), cr = cell.getBoundingClientRect();
      tip.style.top = (cr.bottom - hr.top + 6) + 'px';
    }
    tip.hidden = false; btn.setAttribute('aria-expanded', 'true'); openTip = { btn, el: tip };
    keepInView(tip);
  }
  /* an opened panel goes under the visual row its knob is in: after the last cell that sits at the same height */
  function below(cell, pan) {
    const holder = cell.parentNode.classList.contains('ctl-krow') ? cell.parentNode : cell, top = cell.getBoundingClientRect().top;
    let last = holder;
    for (let n = holder.nextElementSibling; n; n = n.nextElementSibling) {
      const c = n.classList.contains('ctl-krow') ? n.firstElementChild : n.classList.contains('ctl-kcell') ? n : null;
      if (!c || !c.getClientRects().length) continue;            // a panel, or a hidden cell
      if (Math.abs(c.getBoundingClientRect().top - top) < 4) last = n; else break;
    }
    holder.parentNode.insertBefore(pan, last.nextElementSibling);
  }
  function gridOf(parent) {                                      // knobs that follow one another share a grid
    let g = parent.lastElementChild;
    if (!g || !g.classList.contains('ctl-knobs')) { g = el('div', 'ctl-knobs'); parent.appendChild(g); }
    return g;
  }
  function keepInView(node) {
    const r = node.getBoundingClientRect(), b = scrollBox.getBoundingClientRect();
    if (r.bottom > b.bottom - 8) scrollBox.scrollBy({ top: r.bottom - b.bottom + 16, behavior: 'smooth' });
  }
  KA(document, 'pointerdown', e => {
    if (openTip && !openTip.el.contains(e.target) && !openTip.btn.contains(e.target)) closeTip();
  }, true);

  /* ----------------------------------------------------------- tabs ---- */
  function addTab(id, name) {
    const b = el('button', 'ctl-tab', esc(name));
    b.dataset.tab = id; b.setAttribute('role', 'tab');
    b.dataset.icon = railIcon(id, name); b.dataset.mono = String(name).replace(/[^A-Za-z0-9]/g, '').slice(0, 2); b.title = name;   // [surface] the rail
    b.addEventListener('click', () => showTab(id));
    tabBar.appendChild(b);
    const pane = el('div', 'ctl-pane'); pane.dataset.tab = id; pane.setAttribute('role', 'tabpanel');
    body.appendChild(pane);
    panes[id] = pane; tabIds.push(id);
    return pane;
  }
  function showTab(id) {
    if (!panes[id]) return;
    curTab = id;
    tabBar.querySelectorAll('.ctl-tab').forEach(b => { b.setAttribute('aria-selected', b.dataset.tab === id ? 'true' : 'false'); if (b.dataset.tab === id) tabBar.dataset.cur = b.textContent; });
    tabIds.forEach(t => panes[t].hidden = t !== id);
    closeTip(); closeEd();
    scrollBox.scrollTop = 0;
    if (CS.tab) CS.tab(id);                                  // [surface]
    footDirty();                                             // [quiet] Reset this tab
    persist(); if (opt.onTab) opt.onTab(id); emit('tab', id);
  }

  /* --------------------------------------------------------- groups ---- */
  function addGroup(pane, name, count, open) {
    const sec = el('div', 'ctl-group' + (open ? ' ctl-open' : ''));
    const gid = 'ctlg_' + Math.random().toString(36).slice(2, 8);
    sec.innerHTML =
      '<button class="ctl-ghead" aria-expanded="' + !!open + '" aria-controls="' + gid + '">' + CHEVRON +
      '<span class="ctl-gtitle"><span class="ctl-gtab"></span><span class="ctl-gname">' + esc(name) + '</span></span><span class="ctl-count">' + (count || '') + '</span></button>' +
      '<div class="ctl-gbody" id="' + gid + '"><div><div class="ctl-inner"></div></div></div>';
    sec.querySelector('.ctl-ghead').addEventListener('click', () => { if (root.classList.contains('ctl-searching')) return;
      const on = !sec.classList.contains('ctl-open'); setOpen(sec, name, on);
      if (on && CS.oneOpen && CS.oneOpen()) [...pane.children].forEach(o => { if (o !== sec && o.__name && o.classList.contains('ctl-open')) setOpen(o, o.__name, false); });   // [surface] one at a time
    });
    const rb = el('button', 'ctl-greset', ICON_RESET);                       // [quiet] 2026-12-09 back to defaults, in the header
    rb.title = 'Reset ' + name + ' to defaults'; rb.setAttribute('aria-label', rb.title);
    rb.addEventListener('click', e => { e.stopPropagation(); resetKeys(keysIn(sec), sec.__name); markDirty(sec); });
    sec.addEventListener('pointerenter', () => markDirty(sec));
    sec.appendChild(rb);
    pane.appendChild(sec); sec.__name = name;
    groups.push({ sec, name, tab: pane.dataset.tab });
    return sec.querySelector('.ctl-inner');
  }
  /* [quiet] 2026-12-09 RESET TO DEFAULTS: a group (a button in its header, shown on hover while something in it is changed),
     a tab (a button at its foot), a rail section (FX / Post: top right, by Copy and Paste). Its LFOs and kicks go too; one undo step */
  const ICON_RESET = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/></svg>';
  function keysIn(node) {
    const ks = new Set();
    node.querySelectorAll('[data-k],[data-rk]').forEach(n => (n.dataset.k ? [n.dataset.k] : n.dataset.rk.split(',')).forEach(k => k && ks.add(k)));
    return [...ks].filter(k => k in defaults && !k.startsWith('__'));
  }
  const keyDirty = k => String(k in base ? base[k] : values[k]) !== String(defaults[k]) || !!lfos[k];
  function markDirty(node) { const d = keysIn(node).some(keyDirty); node.classList.toggle('ctl-dirty', d); return d; }
  function resetKeys(ks, label) {
    const ch = ks.filter(keyDirty);
    if (!ch.length) { flash(label + ': already at the defaults'); return 0; }
    histHint('Reset ' + label);
    SC.mute++;
    try { ch.forEach(k => { delete lfos[k]; if (values[k] !== defaults[k] || base[k] !== defaults[k]) { values[k] = base[k] = defaults[k]; fire(k, defaults[k]); } }); }
    finally { SC.mute--; }
    activePreset = null; syncAll(); renderLfoList(); persist(); refreshPresetChips(); applyWhen(); footDirty();
    flash(label + ' back to the defaults (' + ch.length + ')');
    return ch.length;
  }
  function footOf(id) {                                     // a tab's foot: Reset this tab, kept last in its pane
    const pane = panes[id]; if (!pane || opt.side === 'left') return null;
    let f = pane.querySelector(':scope > .ctl-tabfoot');
    if (!f) {
      if (!keysIn(pane).length) return null;
      f = el('div', 'ctl-tabfoot'); const b = el('button', 'ctl-treset', ICON_RESET + '<span>Reset this tab</span>');
      b.addEventListener('click', () => { const t = tabBar.querySelector('.ctl-tab[data-tab="' + CSS.escape(id) + '"]'); resetKeys(keysIn(pane), (t && t.title) || 'This tab'); });
      f.appendChild(b);
    }
    if (pane.lastElementChild !== f) pane.appendChild(f);
    return f;
  }
  let footQ = 0;
  function footDirty() { const f = curTab && footOf(curTab); if (f) f.classList.toggle('ctl-dirty', keysIn(panes[curTab]).some(keyDirty)); }
  /* a group's description sits behind an (i) at the right of its header, not in the group itself */
  function addInfo(sec, text) {
    if (!sec || !text || sec.querySelector(':scope > .ctl-ginfo')) return;
    const b = el('button', 'ctl-ginfo', ICON_INFO); b.setAttribute('aria-label', 'About ' + (sec.querySelector('.ctl-gname') || {}).textContent); b.setAttribute('aria-expanded', 'false');
    const t = el('div', 'ctl-note ctl-ginfo-text', esc(text)); t.hidden = true;
    const inner = sec.querySelector('.ctl-inner'); inner.insertBefore(t, inner.firstChild);
    b.addEventListener('click', e => {
      e.stopPropagation();
      const name = sec.__name;
      if (!sec.classList.contains('ctl-open')) { setOpen(sec, name, true); t.hidden = false; }
      else t.hidden = !t.hidden;
      b.setAttribute('aria-expanded', t.hidden ? 'false' : 'true');
    });
    sec.appendChild(b); sec.classList.add('ctl-hasinfo');
  }
  function setOpen(sec, name, on) {
    if (sec.classList.contains('ctl-flat')) on = true;                     // [quiet] a flat group never closes
    sec.classList.toggle('ctl-open', on);
    sec.querySelector('.ctl-ghead').setAttribute('aria-expanded', on);
    openState[name] = on; persist();
    if (typeof syncFold === 'function') syncFold();
    if (!on && openTip && sec.contains(openTip.btn)) closeTip();
    if (!on && openEd && sec.contains(openEd.btn)) closeEd();
  }

  /* ----------------------------------------------------------- rows ---- */
  function labelHtml(def, tid) {
    return '<button class="ctl-lbl" aria-expanded="false"' + (def.tip ? ' aria-controls="' + tid + '"' : '') + '>' +
      esc(def.label || def.k) + (def.tip ? '<i aria-hidden="true">i</i>' : '') + '</button>';
  }
  /* a slider spanning a neutral value (0 in a -x..+x range) settles on it while dragging */
  function neutralOf(def){ if (def.neutral === false) return null; return def.neutral != null ? def.neutral : ((def.min < 0 && def.max > 0) ? 0 : null); }
  /* [quiet] 2026-12-21 a two-way control (its neutral point strictly inside the range, not an endless angle): the bar is split at
     that point and fills from there; a circle grows with the distance from it, filling the half on its side. neutral: false opts out */
  function biOf(def) { const n = neutralOf(def), wrap = def.wrap != null ? !!def.wrap : def.max - def.min === 360; return !wrap && n != null && n > def.min && n < def.max ? n : null; }
  function biMark(cell, def, v, live) {                       // --pa (or --la while an LFO or kick moves it): 0..1 away from neutral; ctl-bneg (ctl-lneg) below it
    const n = biOf(def); if (n == null) return;
    const a = v >= n ? (v - n) / (def.max - n) : (n - v) / (n - def.min);
    cell.style.setProperty(live ? '--la' : '--pa', clamp(a, 0, 1).toFixed(4));
    cell.classList.toggle(live ? 'ctl-lneg' : 'ctl-bneg', v < n);
  }
  function snapNeutral(def, v){
    const n = neutralOf(def);
    if (n == null) return v;
    const w = Math.max(def.step || 0.01, (def.max - def.min) * 0.02);    // about 6 px of travel
    return Math.abs(v - n) <= w ? n : v;
  }
  /* ---- knobs ----
     Every slider is a knob: a thin arc drawn up to the value, the value itself in the middle, the name underneath.
     Drag up or down to turn it (Shift for fine steps); double-click to type a number.
     A parameter that is an angle all the way round (a range of 360) is an endless knob: its ring is closed, it turns past its
     ends, and a short stroke points the way the angle does (0 to the right, 90 up).
     The segment at the foot of a knob is its LFO: click to edit, right-click to turn it on or off. */
  const KN = { C: 40, R: 33, SWEEP: 270, TRAVEL: 180 };
  const kpt = (a, R) => { const t = a * Math.PI / 180; return [KN.C + R * Math.sin(t), KN.C - R * Math.cos(t)]; };   // a: clockwise from the top
  const karc = (R, a1, a2) => { const p = kpt(a1, R), q = kpt(a2, R); return 'M' + p[0].toFixed(2) + ' ' + p[1].toFixed(2) + 'A' + R + ' ' + R + ' 0 ' + (a2 - a1 > 180 ? 1 : 0) + ' 1 ' + q[0].toFixed(2) + ' ' + q[1].toFixed(2); };   // clockwise from a1 to a2
  /* a press on a knob belongs to the knob: it starts no text selection and extends none (Shift is the fine-step key here).
     Refusing the press also keeps it from moving the focus, so a value being typed elsewhere is closed by hand */
  function ownPress(knob) {
    knob.addEventListener('mousedown', e => {
      if (e.target.closest('.ctl-num')) return;                    // the field you type in keeps its own behaviour
      e.preventDefault();
      const a = document.activeElement;
      if (a && a !== document.body && !knob.contains(a) && a.blur) a.blur();
      const sel = window.getSelection && window.getSelection();
      if (sel && !sel.isCollapsed) sel.removeAllRanges();
    });
    knob.addEventListener('selectstart', e => { if (!e.target.closest || !e.target.closest('.ctl-num')) e.preventDefault(); });
  }
  const klabel = o => '<button class="ctl-klbl" aria-expanded="false" title="' + esc(o.label) + '"' + (o.tipId ? ' aria-controls="' + o.tipId + '"' : '') + '><span>' + esc(o.label) + '</span></button>';
  /* one knob. o: label, tipId, min, max, step, wrap, neutral, get(), set(v), fmt(v), lfo (leave room for the LFO segment),
     edit (false: no typing; or { get, set, min, max, step } when what is typed is not what is turned) */
  function makeKnob(o) {
    const span = o.max - o.min, st = o.step || 0.01, H = KN.SWEEP / 2, name = esc(o.label);
    const wrap = o.wrap != null ? !!o.wrap : span === 360;
    const ang = v => (wrap ? 90 - v : -H + clamp((v - o.min) / span, 0, 1) * KN.SWEEP);        // where a value sits on the ring
    const markD = v => { const a = ang(v); return karc(KN.R, a - 7, a + 7); };                  // the short stroke that is the LFO's value now
    const nst = Math.round(span / st), sliced = !wrap && nst >= 2 && nst <= 12 && Math.abs(nst - span / st) < 1e-6;   // [surface] few steps: the ring in slices
    const track = wrap ? '<circle class="ctl-ktrack" cx="40" cy="40" r="' + KN.R + '"/>'
      : sliced ? (() => { const g = 6, e = (KN.SWEEP - g * (nst - 1)) / nst; let t = ''; for (let i = 0; i < nst; i++) { const a = -H + i * (e + g); t += '<path class="ctl-ktrack ctl-kslice" d="' + karc(KN.R, a, a + e) + '"/>'; } return t; })()
      : '<path class="ctl-ktrack" d="' + karc(KN.R, -H, H) + '"/>';
    const segD = wrap ? karc(38.5, 164, 196) : karc(KN.R, 160, 200);   // an endless knob has no gap in its ring, so its segment rides on the rim
    const cell = el('div', 'ctl-kcell');
    cell.innerHTML =
      '<div class="ctl-knob' + (wrap ? ' ctl-kwrap' : '') + '">' +
        '<svg viewBox="0 0 80 80">' + track + '<path class="ctl-kfill"/>' +
          (o.lfo ? '<path class="ctl-kmark" style="display:none"/>' +
            '<g class="ctl-kseg ctl-lfo-btn" role="button" tabindex="0" data-on="0" aria-expanded="false" aria-label="LFO for ' + name + '">' +
            '<title>LFO: click to edit, right-click to turn on or off</title><path class="ctl-khit" d="' + segD + '"/><path class="ctl-kbar" d="' + segD + '"/></g>' : '') +
        '</svg>' +
        '<span class="ctl-kval"></span>' +
        '<input type="range" aria-label="' + name + '" min="' + o.min + '" max="' + o.max + '" step="' + st + '">' +
      '</div>' + klabel(o) +
      (o.lfo ? '<button class="ctl-sbadge" title="LFO: click to edit, right-click to turn on or off" aria-label="LFO for ' + name + '">' + WAVE_SM + '<span></span></button>' : '') +
      '<span class="ctl-strack"><i class="ctl-srail"></i><i class="ctl-sband"></i><i class="ctl-sfill"></i><i class="ctl-snow"></i><i class="ctl-skick"></i><i class="ctl-sthumb"></i></span>';   // [surface] drawn when it is a slider
    const knob = cell.querySelector('.ctl-knob'), inp = cell.querySelector('input'), out = cell.querySelector('.ctl-kval'), fill = cell.querySelector('.ctl-kfill');
    /* the arc shows the value you set (an LFO's movement is the amber stroke). A knob with a neutral point draws from there outward;
       an endless knob shows only a short stroke, pointing the way of the angle */
    const paint = () => {
      const v = o.get();
      inp.value = v;
      if (wrap) fill.setAttribute('d', karc(KN.R, ang(v) - 13, ang(v) + 13));
      else {
        const n = neutralOf(o), a = ang(v), a0 = n == null ? -H : ang(n);
        fill.setAttribute('d', karc(KN.R, Math.min(a, a0) - .01, Math.max(a, a0) + .01));
      }
      const t = o.fmt(v);
      cell.style.setProperty('--pv', (wrap ? ((v - o.min) / span) : clamp((v - o.min) / span, 0, 1)).toFixed(4));   // [quiet]
      cell.style.setProperty('--p', (wrap ? ((v - o.min) / span) : clamp((v - o.min) / span, 0, 1)) * 100 + '%');   // [surface]
      { const n = neutralOf(o); cell.style.setProperty('--z', (n == null ? 0 : clamp((n - o.min) / span, 0, 1)) * 100 + '%'); }
      { const b = biOf(o); cell.classList.toggle('ctl-bi', b != null); if (b != null) { cell.style.setProperty('--zv', ((b - o.min) / span).toFixed(4)); biMark(cell, o, v); } }   // [quiet] 2026-12-21
      out.textContent = t; out.classList.toggle('ctl-klong', t.length > 7); out.classList.toggle('ctl-kmid', t.length > 5);   // [surface]
      knob.title = o.label + ': ' + t + '\nDrag up or down (Shift: fine).' + (o.edit === false ? '' : ' Double-click to type.');
    };
    const commit = v => { o.set(v); paint(); };
    paint();
    ownPress(knob);
    inp.addEventListener('input', () => commit(snapNeutral(o, parseFloat(inp.value))));   // the keyboard: arrow keys on the focused knob
    /* drag up or down: the whole range in KN.TRAVEL pixels, a fifth as fast with Shift. What is dragged is kept unrounded, so
       fine steps and the pause at a neutral point never lose travel. An endless knob runs on past its ends. */
    let drag = null;
    knob.addEventListener('pointerdown', e => {
      if (e.button || e.target.closest('.ctl-kseg') || e.target.closest('.ctl-num')) return;
      drag = { id: e.pointerId, y: e.clientY, acc: o.get(), moved: false };
      try { knob.setPointerCapture(e.pointerId); } catch (err) {}
    });
    knob.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dy = drag.y - e.clientY;
      if (!drag.moved && Math.abs(dy) < 3) return;
      drag.moved = true; drag.y = e.clientY;
      drag.acc += dy / KN.TRAVEL * span * (e.shiftKey ? .2 : 1);
      drag.acc = wrap ? o.min + ((((drag.acc - o.min) % span) + span) % span) : clamp(drag.acc, o.min, o.max);
      const v = clamp(snapNeutral(o, +(Math.round(drag.acc / st) * st).toFixed(6)), o.min, o.max);
      if (v !== o.get()) commit(v);
    });
    const endDrag = e => { if (drag && e.pointerId === drag.id) drag = null; };
    knob.addEventListener('pointerup', endDrag); knob.addEventListener('pointercancel', endDrag);
    /* [surface] as a slider: press anywhere on the track and drag sideways. Shift is fine */
    const trk = cell.querySelector('.ctl-strack'); let sd = null;
    const atX = (x, fine) => {
      const r = trk.getBoundingClientRect(); if (!r.width) return;
      let v = fine && sd ? sd.v0 + (x - sd.x0) / r.width * span * .2 : o.min + clamp((x - r.left) / r.width, 0, 1) * span;
      v = clamp(snapNeutral(o, +(Math.round(v / st) * st).toFixed(6)), o.min, o.max);
      if (v !== o.get()) commit(v);
    };
    ownPress(trk);
    trk.addEventListener('pointerdown', e => { if (e.button) return; sd = { id: e.pointerId, x0: e.clientX, v0: o.get() }; try { trk.setPointerCapture(e.pointerId); } catch (err) {} if (!e.shiftKey) atX(e.clientX); });
    trk.addEventListener('pointermove', e => { if (sd && e.pointerId === sd.id) atX(e.clientX, e.shiftKey); });
    const sEnd = e => { if (sd && e.pointerId === sd.id) sd = null; };
    trk.addEventListener('pointerup', sEnd); trk.addEventListener('pointercancel', sEnd);
    const badge = cell.querySelector('.ctl-sbadge'), seg = cell.querySelector('.ctl-kseg');
    if (badge && seg) {
      badge.addEventListener('click', e => { e.stopPropagation(); seg.dispatchEvent(new MouseEvent('click', { bubbles: true })); badge.setAttribute('aria-expanded', seg.getAttribute('aria-expanded')); });
      badge.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); seg.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); });
    }
    /* double-click to type an exact number: nothing moves until it is entered */
    const ed = o.edit || { get: o.get, set: commit, min: o.min, max: o.max, step: o.step || 'any' };
    const openField = () => {
      if (o.edit === false || cell.querySelector('.ctl-num')) return;
      const field = el('input', 'ctl-num'), was = +(+ed.get()).toFixed(6);
      field.type = 'number'; field.step = ed.step; field.min = ed.min; field.max = ed.max;
      field.value = String(was);
      field.setAttribute('aria-label', o.label + ' value');
      out.replaceWith(field); field.focus(); field.select();
      let finished = false;
      const done = ok => {
        if (finished) return;
        finished = true;
        field.replaceWith(out);
        const v = parseFloat(field.value);
        if (ok && isFinite(v) && v !== was) ed.set(clamp(v, ed.min, ed.max));
        paint();
      };
      field.addEventListener('keydown', e => {
        e.stopPropagation();                       // don't let the panel hotkey fire while typing
        if (e.key === 'Enter') { e.preventDefault(); done(true); }
        else if (e.key === 'Escape') { e.preventDefault(); done(false); }
      });
      field.addEventListener('blur', () => done(true));
    };
    knob.addEventListener('dblclick', e => { if (!e.target.closest('.ctl-kseg') && !e.target.closest('.ctl-num')) openField(); });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); openField(); } });
    return { cell, knob, inp, out, lbl: cell.querySelector('.ctl-klbl'), paint, markD, mark: cell.querySelector('.ctl-kmark'), seg: cell.querySelector('.ctl-kseg') };
  }
  /* a knob that chooses. Its ring is cut into one stroke for each choice and the chosen one is lit. Drag up or down to step
     through them. A click steps on when there are two or three, and opens the whole list under the row when there are more.
     A pair that is just on and off is drawn as a switch instead, and any click or tap flips it.
     o: label, tipId, opts [[value, name, icon]], get(), set(v), inEd (it is inside the LFO editor) */
  function makeSel(o) {
    const n = o.opts.length, H = KN.SWEEP / 2, name = esc(o.label);
    const names = o.opts.map(p => String(p[1]).trim().toLowerCase());
    const onAt = Math.max(names.indexOf('on'), names.indexOf('yes'));                    // on/off, or yes/no
    const sw = n === 2 && onAt >= 0 && names.includes(names[onAt] === 'on' ? 'off' : 'no');
    const chars = o.opts.reduce((a, p) => a + String(p[1]).length + 3, 0);   // two cells hold about 20 characters of options, four about 44
    const segd = !sw && !o.inEd && !o.ring && n >= 2 && n <= 10;   // [surface] a list of up to ten words is a row of choices that scrolls sideways
    if ((segd || (o.seg && !o.inEd && n === 1)) && o.seg) { const r = makeSeg(o, name); r.cell.classList.add('qs-seg'); return r; }   // [project] a segmented picker even with one option (its list grows)
    if (segd && QS && stepsOf(o)) return makeSteps(o, name);   // [quiet] an ordered scale: a slider with a notch for each step
    if (segd) return makeSeg(o, name);
    const wide = !sw && (o.wide || (!o.opts.some(p => p[2]) && o.opts.some(p => String(p[1]).length > 8)));
    const gap = n > 16 ? 4 : 8, each = (KN.SWEEP - gap * (n - 1)) / n;
    let segs = '';
    if (sw) segs = '<rect class="ctl-kpill" x="16" y="27" width="48" height="26" rx="13"/><circle class="ctl-kthumb" cx="30" cy="40" r="7"/>';
    else for (let i = 0; i < n; i++) { const a = -H + i * (each + gap); segs += '<path class="ctl-ktrack" d="' + karc(KN.R, a, a + each) + '"/>'; }
    const cell = el('div', 'ctl-kcell ctl-ksel' + (wide ? ' ctl-kwide' : '') + (sw ? ' ctl-ktog' : ''));
    cell.innerHTML =
      '<div class="ctl-knob" aria-expanded="false"><svg viewBox="0 0 80 80">' + segs + '</svg><span class="ctl-kval"></span>' +
        '<input type="range" aria-label="' + name + '" min="0" max="' + (n - 1) + '" step="1"></div>' +
      (wide ? '<div class="ctl-kside">' + klabel(o) + '<span class="ctl-kpick"></span></div>' : klabel(o));
    const knob = cell.querySelector('.ctl-knob'), inp = cell.querySelector('input'), out = cell.querySelector('.ctl-kval'), pickEl = cell.querySelector('.ctl-kpick');
    const paths = [...cell.querySelectorAll('.ctl-ktrack')];
    const list = el('div', 'ctl-opts', '<div class="ctl-chips" role="group" aria-label="' + name + '"></div>'); list.hidden = true;
    const wrap = list.firstChild;
    const idx = () => Math.max(0, o.opts.findIndex(p => String(p[0]) === String(o.get())));
    const paint = () => {
      const i = idx(), p = o.opts[i];
      paths.forEach((s, j) => s.classList.toggle('ctl-kon', j === i));
      inp.value = i; inp.setAttribute('aria-valuetext', p[1]);
      if (sw) knob.classList.toggle('ctl-on', i === onAt);
      else if (wide) { out.textContent = (i + 1) + '/' + n; pickEl.textContent = p[1]; }
      else if (p[2]) out.innerHTML = p[2];
      else { out.textContent = p[1]; out.classList.toggle('ctl-klong', String(p[1]).length > 7); }
      wrap.querySelectorAll('.ctl-chip').forEach((b, j) => b.setAttribute('aria-pressed', j === i ? 'true' : 'false'));
      knob.title = o.label + ': ' + p[1] + '\n' + (sw ? 'Click to switch.' : n > 3 ? 'Click for the list, or drag up or down.' : 'Click to change.');
    };
    const pick = i => { i = clamp(i, 0, n - 1); if (i !== idx()) o.set(o.opts[i][0]); paint(); };
    o.opts.forEach((p, i) => {
      const b = el('button', 'ctl-chip' + (p[2] ? ' ctl-wave' : ''), p[2] || esc(p[1]));
      b.dataset.v = String(p[0]);
      if (p[2]) { b.title = p[1]; b.setAttribute('aria-label', p[1]); }
      b.addEventListener('click', () => pick(i));
      wrap.appendChild(b);
    });
    const act = () => { if (n > 3) toggleTip(knob, list, cell, o.inEd); else pick((idx() + 1) % n); };
    ownPress(knob);
    let drag = null;
    knob.addEventListener('pointerdown', e => {
      if (e.button) return;
      drag = { id: e.pointerId, y: e.clientY, i: idx(), moved: false };
      try { knob.setPointerCapture(e.pointerId); } catch (err) {}
    });
    knob.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dy = drag.y - e.clientY;
      if (sw || (!drag.moved && Math.abs(dy) < 5)) return;      // a switch only flips
      drag.moved = true;
      pick(drag.i + Math.round(dy / 16));
    });
    knob.addEventListener('pointerup', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const moved = drag.moved; drag = null;
      if (!moved) act();
    });
    knob.addEventListener('pointercancel', () => { drag = null; });
    inp.addEventListener('input', () => pick(parseInt(inp.value, 10)));
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' || (sw && e.key === ' ')) { e.preventDefault(); e.stopPropagation(); act(); } });
    paint();
    return { cell, knob, inp, list, wrap, lbl: cell.querySelector('.ctl-klbl'), paint };
  }
  /* [quiet] is this choice a scale (¼ beat … Bar, Low … High, 24 / 30 / 60)? Then it is drawn as a slider with steps.
     def.steps: true or false says so; else three or more options whose values are numbers going up and whose names
     are lengths, counts or levels */
  const SCALE_WORD = /beat|bar|^[\d¼½¾]|×|\bpx\b|^(low|mid|medium|high|ultra|max|native|never|none|off)$|^\d+(\.\d+)?\s*[kKM]$/i;
  function stepsOf(o) {
    if (o.steps != null) return !!o.steps && o.opts.length >= 2;
    if (o.opts.length < 3 || o.opts.some(p => p[2])) return false;
    const v = o.opts.map(p => +p[0]);
    if (v.some((x, i) => !isFinite(x) || String(o.opts[i][0]).trim() === '' || (i && x <= v[i - 1]))) return false;
    return o.opts.every(p => SCALE_WORD.test(String(p[1]).trim()));
  }
  /* [quiet] a slider with steps: the name, a row of squares (one for each step, lit up to the chosen one), the chosen step's name. Click a notch or
     drag along the track; arrow keys step */
  function makeSteps(o, name) {
    const n = o.opts.length;
    const cell = el('div', 'ctl-kcell ctl-ksteps');
    let ticks = ''; for (let i = 0; i < n; i++) ticks += '<b style="--si:' + (i / (n - 1)) + '"></b>';   // a square for each step, like the LFO's
    cell.innerHTML = klabel(o) + '<div class="ctl-stp" role="slider" tabindex="0" aria-label="' + name + '" aria-valuemin="0" aria-valuemax="' + (n - 1) + '">' +
      ticks + '</div><span class="ctl-kval"></span>';
    const trk = cell.querySelector('.ctl-stp'), out = cell.querySelector('.ctl-kval'), marks = [...trk.querySelectorAll('b')];
    const inp = el('input'); inp.type = 'range'; inp.hidden = true; inp.min = 0; inp.max = n - 1; inp.step = 1; cell.appendChild(inp);
    const idx = () => Math.max(0, o.opts.findIndex(p => String(p[0]) === String(o.get())));
    const paint = () => {
      const i = idx(), f = i / (n - 1);
      inp.value = i; trk.style.setProperty('--sf', f);
      marks.forEach((m, j) => { m.classList.toggle('ctl-on', j <= i); m.classList.toggle('ctl-at', j === i); });
      out.textContent = o.opts[i][1];
      trk.setAttribute('aria-valuenow', i); trk.setAttribute('aria-valuetext', o.opts[i][1]);
      cell.title = o.label + ': ' + o.opts[i][1];
    };
    const pick = i => { i = clamp(i, 0, n - 1); if (i !== idx()) o.set(o.opts[i][0]); paint(); };
    const at = e => { const r = trk.getBoundingClientRect(); return Math.round(clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1) * (n - 1)); };
    let drag = null;
    trk.addEventListener('pointerdown', e => { if (e.button) return; drag = e.pointerId; try { trk.setPointerCapture(e.pointerId); } catch (err) {} pick(at(e)); });
    trk.addEventListener('pointermove', e => { if (drag === e.pointerId) pick(at(e)); });
    ['pointerup', 'pointercancel'].forEach(ev => trk.addEventListener(ev, e => { if (drag === e.pointerId) drag = null; }));
    trk.addEventListener('keydown', e => {
      const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
      if (d) { e.preventDefault(); e.stopPropagation(); pick(idx() + d); }
      else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); pick(e.key === 'Home' ? 0 : n - 1); }
    });
    paint();
    const list = el('div', 'ctl-opts', '<div class="ctl-chips"></div>'); list.hidden = true;
    return { cell, knob: trk, inp, list, wrap: list.firstChild, lbl: cell.querySelector('.ctl-klbl'), paint };
  }
  /* two or three short options: one pill split between them, the chosen one lit. Two cells wide, its name underneath */
  function makeSeg(o, name) {
    const chars = o.opts.reduce((a, p) => a + String(p[1]).length + 3, 0);
    const cell = el('div', 'ctl-kcell ctl-ksel ctl-kseg2' + (chars > 32 ? ' ctl-span4' : chars > 20 ? ' ctl-span3' : '') + (o.opts.length > 5 || chars > 44 ? ' qs-many' : ' qs-few'));   // [quiet] words on one line while they fit, a dotted list only for long ones
    cell.innerHTML = '<div class="ctl-segbox"><div class="ctl-seg" role="radiogroup" aria-label="' + name + '"></div></div>' + klabel(o);
    const box = cell.querySelector('.ctl-seg');
    const idx = () => Math.max(0, o.opts.findIndex(p => String(p[0]) === String(o.get())));
    const btns = o.opts.map((p, i) => {
      const g = p[2] || SHAPE_GLYPH(p[1], o.label);                                   // [surface] a picture when there is one
      const b = el('button', g ? 'cs-glyph' : null, g ? g + '<span class="cs-gw">' + esc(p[1]) + '</span>' : esc(p[1]));   // [quiet] the word beside the picture b.setAttribute('role', 'radio'); b.title = o.label + ': ' + p[1]; if (g) b.setAttribute('aria-label', p[1]);
      b.addEventListener('click', () => { if (i !== idx()) o.set(o.opts[i][0]); paint(); });
      b.addEventListener('keydown', e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); const j = clamp(idx() + d, 0, o.opts.length - 1); o.set(o.opts[j][0]); paint(); btns[j].focus(); } });
      box.appendChild(b); return b;
    });
    const inp = el('input'); inp.type = 'range'; inp.hidden = true; inp.min = 0; inp.max = o.opts.length - 1; cell.appendChild(inp);
    const paint = () => { const i = idx(); inp.value = i; btns.forEach((b, j) => { b.setAttribute('aria-checked', j === i ? 'true' : 'false'); b.tabIndex = j === i ? 0 : -1; }); };
    paint();
    const list = el('div', 'ctl-opts', '<div class="ctl-chips"></div>'); list.hidden = true;
    return { cell, knob: box, inp, list, wrap: list.firstChild, lbl: cell.querySelector('.ctl-klbl'), paint };
  }
  /* a whole number with few steps (a count, bars, how many): − value + in a pill, two cells wide. Hold a button to keep going */
  function makeStepper(o) {
    const cell = el('div', 'ctl-kcell ctl-kstep');
    cell.innerHTML = '<div class="ctl-segbox"><div class="ctl-step"><button class="ctl-sbtn" aria-label="Less ' + esc(o.label) + '">\u2212</button>' +
      '<span class="ctl-kval"></span><button class="ctl-sbtn" aria-label="More ' + esc(o.label) + '">+</button></div></div>' + klabel(o);
    const [minus, plus] = cell.querySelectorAll('.ctl-sbtn'), out = cell.querySelector('.ctl-kval');
    const inp = el('input'); inp.type = 'range'; inp.hidden = true; inp.min = o.min; inp.max = o.max; inp.step = o.step; cell.appendChild(inp);
    const st = o.step || 1;
    const paint = () => { const v = o.get(); inp.value = v; out.textContent = o.fmt(v); minus.disabled = v <= o.min; plus.disabled = v >= o.max; cell.title = o.label + ': ' + o.fmt(v); };
    const nudge = d => { const v = clamp(+(o.get() + d * st).toFixed(6), o.min, o.max); if (v !== o.get()) o.set(v); paint(); };
    [[minus, -1], [plus, 1]].forEach(([b, d]) => {
      let t = 0;
      const stop = () => { clearTimeout(t); clearInterval(t); t = 0; };
      b.addEventListener('pointerdown', e => { if (e.button) return; nudge(d); t = setTimeout(() => { t = setInterval(() => nudge(d), 90); }, 380); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, stop));
      b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); nudge(d); } });
    });
    paint();
    return { cell, inp, out, lbl: cell.querySelector('.ctl-klbl'), paint, markD: () => '', mark: null, seg: null };
  }
  const tipEl = (def, tid) => { const t = el('div', 'ctl-tip', esc(def.tip)); t.id = tid; t.setAttribute('role', 'note'); t.hidden = true; return t; };
  function addSlider(parent, def) {
    const k = def.k, fmt = def.format || (v => (Math.abs(v) >= 100 || def.step >= 1 ? v.toFixed(0) : v.toFixed(2)));
    const span = def.max - def.min;
    const stepper = def.stepper === true || (def.stepper !== false && !def.wrap && span !== 360 && def.step >= 1 && Number.isInteger(+def.step) && span / def.step <= 16);
    const tid = 'ctlt_' + k, canLfo = !stepper && opt.lfo !== false && def.lfo !== false;
    const grid = gridOf(parent), row = el('div', 'ctl-row ctl-krow'); row.dataset.k = k;
    const kn = (stepper ? makeStepper : makeKnob)({ label: def.label || k, tipId: def.tip && tid, min: def.min, max: def.max, step: def.step, wrap: def.wrap, neutral: def.neutral, lfo: canLfo, fmt,
      get: () => uiValue(k),
      set: v => { values[k] = base[k] = v; activePreset = null; refreshPresetChips(); persist(); fire(k, v); } });
    row.appendChild(kn.cell); grid.appendChild(row);
    if (QS && (QS.hero.includes(k) || /^(circle|line|value)$/.test(def.look || ''))) { kn.cell.dataset.hero = '1';   // [quiet]; a row's own look: 'circle' | 'line' | 'value' (2026-12-07)
      kn.cell.dataset.glyph = QS.line.includes(k) || def.look === 'line' ? 'line' : QS.value.includes(k) || def.look === 'value' ? 'value' : 'circle'; }
    if (def.tip) { const tip = tipEl(def, tid); grid.appendChild(tip); kn.lbl.addEventListener('click', () => toggleTip(kn.lbl, tip, kn.cell)); }
    const rec = { type: 'slider', def, inp: kn.inp, out: kn.out, fmt, row, cell: kn.cell, paint: kn.paint, markD: kn.markD, mark: kn.mark, lbtn: kn.seg, ed: null };
    rows[k] = rec;
    if (canLfo) {
      const ed = rec.ed = el('div', 'ctl-lfo-ed'); ed.hidden = true; grid.appendChild(ed);
      rec.lbtn.addEventListener('click', () => toggleLfoEd(k, rec.lbtn, ed));
      rec.lbtn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggleLfoEd(k, rec.lbtn, ed); } });
      rec.lbtn.addEventListener('contextmenu', e => {      // right-click: on or off, whether or not the editor is open
        e.preventDefault();
        if (!lfos[k]) lfos[k] = lfoDefault(); else lfos[k].on = !lfos[k].on;
        persist(); syncAll(); renderLfoList();
        if (openEd && openEd.k === k) { buildLfoEd(k, openEd.ed); drawScope(); }
      });
    }
  }
  function chipSel(def, opts) {
    const k = def.k;
    if (def.list) return makeList(def, opts);   // [project] 2026-12-08
    if (def.gallery) return makeGallery(def, opts);   // [quiet] 2026-12-29
    if (def.shapes || def.icons) return makeShapes(def, opts);
    return makeSel({ label: def.label || k, tipId: def.tip && 'ctlt_' + k, opts, steps: def.steps, seg: def.seg,   // [quiet] seg: true = the segmented picker (as in pop-ups)
      get: () => values[k],
      set: v => { values[k] = base[k] = v; activePreset = null; refreshPresetChips(); persist(); fire(k, v); } });
  }
  /* [project] 2026-12-08: list: true draws a choice as the preset list (one name per line, the chosen one lit), for lists of
     things like projects. Options may carry a third item, a line of description shown on hover */
  function makeList(def, opts) {
    const k = def.k, cell = el('div', 'ctl-plist ctl-klist'); cell.setAttribute('role', 'listbox'); cell.setAttribute('aria-label', def.label || k);
    const items = opts.map(p => { const b = presetItem(String(p[1]), p[2], () => { if (String(values[k]) !== String(p[0])) { values[k] = base[k] = p[0]; activePreset = null; refreshPresetChips(); persist(); fire(k, p[0]); } paint(); }); b.dataset.v = String(p[0]);
      // [project] 2026-12-08d: actions: [{ label, icon (svg), run(value) }] = small icons at the line's right, shown on hover
      if (Array.isArray(def.actions) && def.actions.length) { const r = el('div', 'ctl-prow ctl-lrow'); r.appendChild(b);
        def.actions.forEach(a => { const x = el('button', 'ctl-lact', a.icon || esc(a.label)); x.type = 'button'; x.title = a.label; x.setAttribute('aria-label', a.label + ': ' + p[1]);
          x.addEventListener('click', e => { e.stopPropagation(); a.run(p[0]); }); r.appendChild(x); });
        cell.appendChild(r); } else cell.appendChild(b);
      return b; });
    const paint = () => items.forEach(b => b.setAttribute('aria-pressed', b.dataset.v === String(values[k]) ? 'true' : 'false'));
    paint();
    const list = el('div', 'ctl-opts'); list.hidden = true;
    return { cell, list, wrap: list, lbl: null, paint };
  }
  /* [project] 2026-12-08: shapes: true draws a choice of picture shapes (values '16:9', '9:16'…, 'window', 'free') as a row of
     the shapes themselves in the knobs' thin line, the name under each (the Canvas's Aspect, the project's video) */
  function shapeSvg(id, icons) {
    if (icons && icons[id] != null) return '<svg viewBox="0 0 28 28" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[id] + '</svg>';   // [quiet] 2026-12-15: icons: { value: svg paths } = the page's own pictures
    const m = String(id).match(/^(\d+):(\d+)$/), box = 22, svg = inner => '<svg viewBox="0 0 28 28" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
    if (m) { const a = +m[1], b = +m[2], w = a >= b ? box : box * a / b, h = a >= b ? box * b / a : box; return svg('<rect x="' + (14 - w / 2) + '" y="' + (14 - h / 2) + '" width="' + w + '" height="' + h + '" rx="1.5"/>'); }
    if (id === 'window') return svg('<rect x="3" y="6" width="22" height="16" rx="1.5"/><path d="M3 10h22"/>');
    return svg('<path d="M4 9V4h5M19 4h5v5M24 19v5h-5M9 24H4v-5"/>');   // free: crop marks
  }
  function makeShapes(def, opts) {
    const k = def.k, cell = el('div', 'ctl-shapes'); cell.setAttribute('role', 'radiogroup'); cell.setAttribute('aria-label', def.label || k);
    cell.style.gridTemplateColumns = 'repeat(' + opts.length + ', minmax(0, 1fr))';
    if (def.icons && def.label) cell.dataset.label = def.label;
    const btns = opts.map(p => { const b = el('button', 'ctl-shape', shapeSvg(p[0], def.icons) + '<span>' + esc(p[1]) + '</span>'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.v = String(p[0]);
      b.addEventListener('click', () => { if (String(values[k]) !== String(p[0])) { values[k] = base[k] = p[0]; activePreset = null; refreshPresetChips(); persist(); fire(k, p[0]); } paint(); }); cell.appendChild(b); return b; });
    const paint = () => btns.forEach(b => b.setAttribute('aria-checked', b.dataset.v === String(values[k]) ? 'true' : 'false'));
    paint();
    const list = el('div', 'ctl-opts'); list.hidden = true;
    return { cell, list, wrap: list, lbl: null, paint };
  }
  /* [quiet] 2026-12-29: gallery: true draws a choice of many things (scenes…) as what is chosen now, with its picture, and a window of
     pictures that opens beside the panel. Options are [value, name, a line about it, the heading it stands under]; pics(value) gives a
     picture's address (none: only the name). onPick(value) is called when a person picks one, also the one that is chosen already */
  function makeGallery(def, opts) {
    const k = def.k, pic = v => { const s = el('span', 'ctl-galpic'), u = def.pics ? def.pics(v) : null; if (u) { const im = new Image(); im.alt = ''; im.loading = 'lazy'; im.decoding = 'async'; im.draggable = false; im.onerror = () => im.remove(); im.src = u; s.appendChild(im); } else { s.classList.add('ctl-galnone'); s.textContent = '+'; } return s; };
    const cell = el('button', 'ctl-galnow'); cell.type = 'button'; cell.setAttribute('aria-haspopup', 'dialog'); cell.setAttribute('aria-expanded', 'false');
    let pop = null, shown = null;
    const paint = () => {
      const o = opts.find(p => String(p[0]) === String(values[k])) || opts[0]; if (!o) return;
      if (shown !== o[0]) { shown = o[0]; cell.textContent = '';
        const t = el('span', 'ctl-galtxt', '<small>' + esc(def.label || '') + '</small><b>' + esc(o[1]) + '</b><i>' + esc(def.change || 'See all ' + opts.length) + '</i>'); cell.append(pic(o[0]), t); cell.setAttribute('aria-label', (def.label ? def.label + ': ' : '') + o[1] + '. ' + (def.change || 'See all')); }
      if (pop) pop.querySelectorAll('.ctl-galtile').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === String(values[k]) ? 'true' : 'false'));
    };
    const close = back => { if (!pop) return; pop.remove(); const i = KE.indexOf(pop); if (i >= 0) KE.splice(i, 1); pop = null; cell.setAttribute('aria-expanded', 'false'); off.abort(); if (back) cell.focus({ preventScroll: true }); };
    let off = null;
    const place = () => {                                      // beside the panel, on the side with more room; over everything on a phone
      if (!pop) return; const VW = document.documentElement.clientWidth, VH = document.documentElement.clientHeight, r = root.getBoundingClientRect(), left = Math.max(0, Math.min(r.left, VW)), right = Math.max(0, VW - r.right), room = Math.max(left, right) - 24;
      if (room < 340) { pop.style.left = '8px'; pop.style.width = (VW - 16) + 'px'; pop.style.top = '8px'; pop.style.maxHeight = (VH - 16) + 'px'; return; }
      const w = Math.min(760, room); pop.style.width = w + 'px'; pop.style.left = (left >= right ? r.left - 12 - w : r.right + 12) + 'px'; pop.style.maxHeight = Math.min(820, VH - 24) + 'px';
      pop.style.top = Math.max(12, Math.min(cell.getBoundingClientRect().top - 40, VH - pop.offsetHeight - 12)) + 'px';
    };
    const open = () => {
      pop = el('div', 'ctl-panel ctl-qpop ctl-gal' + (QS ? ' qs' : ''), '<div class="ctl-qhead"><b>' + esc(def.label || k) + '</b><button type="button" class="ctl-icon" aria-label="Close">' + ICON_HIDE + '</button></div>');
      pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', def.label || k); pop.querySelector('.ctl-icon').addEventListener('click', () => close(true));
      ['pointerdown', 'touchstart', 'touchmove', 'wheel'].forEach(ev => pop.addEventListener(ev, e => e.stopPropagation(), { passive: true }));
      let grid = null, head = null;
      opts.forEach(p => {
        if (!grid || (p[3] || '') !== head) { head = p[3] || ''; if (head) pop.appendChild(el('div', 'ctl-galhead', esc(head))); grid = el('div', 'ctl-galgrid'); pop.appendChild(grid); }
        const b = el('button', 'ctl-galtile'); b.type = 'button'; b.dataset.v = String(p[0]); b.append(pic(p[0]), el('b', '', esc(p[1]))); if (p[2]) b.append(el('small', '', esc(p[2])));
        b.addEventListener('click', () => { const v = p[0]; close(true); if (String(values[k]) !== String(v)) { values[k] = base[k] = v; activePreset = null; refreshPresetChips(); persist(); fire(k, v); } paint(); if (def.onPick) def.onPick(v); });
        grid.appendChild(b);
      });
      (KE.push(pop), (opt.mount || document.body).appendChild(pop)); cell.setAttribute('aria-expanded', 'true'); paint(); place();
      off = new AbortController(); const on = (t, e, f) => t.addEventListener(e, f, { capture: true, signal: off.signal });
      on(window, 'resize', place); on(document, 'pointerdown', e => { if (!pop.contains(e.target) && !cell.contains(e.target)) close(); });
      on(window, 'keydown', e => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); close(true); } });
      const at = pop.querySelector('[aria-pressed="true"]'); if (at) { at.scrollIntoView({ block: 'nearest' }); at.focus({ preventScroll: true }); }
    };
    cell.addEventListener('click', () => (pop ? close(true) : open()));
    paint();
    const list = el('div', 'ctl-opts'); list.hidden = true;
    return { cell, list, wrap: list, lbl: null, paint };
  }
  function addChips(parent, def) {
    const k = def.k, tid = 'ctlt_' + k;
    const grid = gridOf(parent), row = el('div', 'ctl-row ctl-krow'); row.dataset.k = k;
    const opts = def.options.map(o => (Array.isArray(o) ? o.slice() : [o, o]));
    const sel = chipSel(def, opts);
    row.appendChild(sel.cell); grid.appendChild(row);
    let tip = null;
    if (def.tip && sel.lbl) { tip = tipEl(def, tid); grid.appendChild(tip); sel.lbl.addEventListener('click', () => toggleTip(sel.lbl, tip, sel.cell)); }
    grid.appendChild(sel.list);
    rows[k] = { type: 'chips', def, wrap: sel.wrap, row, cell: sel.cell, paint: sel.paint, list: sel.list, tip, opts, optNames: opts.map(p => String(p[1])) };
  }
  /* [project] 2026-12-07: a choice whose options change while the page runs (a list of projects, of recipes): the row is made again in place */
  function setOptions(k, list) {
    const r = rows[k]; if (!r || r.type !== 'chips') return;
    const opts = list.map(o => (Array.isArray(o) ? o.slice() : [o, o]));
    if (JSON.stringify(opts) === JSON.stringify(r.opts)) return;
    r.def.options = list;
    const sel = chipSel(r.def, opts);
    r.row.replaceChild(sel.cell, r.cell);
    if (r.list && r.list.parentNode) r.list.parentNode.replaceChild(sel.list, r.list); else r.row.after(sel.list);
    if (r.tip && sel.lbl) sel.lbl.addEventListener('click', () => toggleTip(sel.lbl, r.tip, sel.cell));
    Object.assign(r, { wrap: sel.wrap, cell: sel.cell, paint: sel.paint, list: sel.list, opts, optNames: opts.map(p => String(p[1])) });
    r.paint();
  }
  function syncChips(k) {
    const r = rows[k]; if (r && r.type === 'chips') r.paint();
  }
  /* [quiet] 2026-12-08: a palette, def.palette on a colours row ({ colors: [...], palette: true | { presets, loop } }): presets as
     small gradient bars (the kit's own, the page's, and yours: Save keeps the current one, shared by every page, Shuffle makes one),
     the gradient itself as a strip (loop: back to the first colour), and the swatches in one row under it */
  const PAL_KIT = [
    ['Sunset', '#0b0420 #3a0f5c #8e2a8a #e0457b #ff8a5b #ffc46b #fff1c1 #1a0838'], ['Ice', '#02060f #0b2340 #135c8c #2fa4d4 #8fe0f5 #e8fbff #4a7fb0 #0a1528'],
    ['Neon', '#05010a #2b00ff #00e5ff #00ff8c #f9ff3b #ff2bd6 #8a00ff #120022'], ['Mono', '#000000 #1c1c1c #3a3a3a #6b6b6b #a8a8a8 #e6e6e6 #ffffff #101010'],
    ['Forest', '#030a06 #0d2b1a #1f5c35 #4c8f3f #a7c957 #f2e8cf #6a994e #0b1d12'], ['Candy', '#1b0b2e #ff6fb5 #ffd36e #8ef0c9 #7aa7ff #c58bff #ff9ec7 #241040'],
    ['Lava', '#080202 #3b0606 #8a1002 #e2360b #ff7a12 #ffc93c #5a0a05 #120303'], ['Ocean', '#01040a #04203d #075a7a #11a3a6 #7de2c3 #f4f1de #2a6f97 #021024'],
  ].map(([name, c]) => ({ name, colors: c.split(' ') }));
  const PAL_KEY = 'cfx-palettes';
  const hex2 = h => { const n = parseInt(String(h).replace('#', '').padEnd(6, '0').slice(0, 6), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const rgb2hex = c => '#' + c.map(x => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('');
  function palFit(cols, n, loop) {                       // a palette of any length to n colours, read along it as a gradient
    if (cols.length === n) return cols.slice();
    const m = cols.length, out = [];
    for (let i = 0; i < n; i++) { const t = loop ? i * m / n : i * (m - 1) / Math.max(1, n - 1), a = Math.floor(t) % m, b = (a + 1) % m, f = t - Math.floor(t);
      const A = hex2(cols[a]), B = hex2(cols[loop ? b : Math.min(m - 1, a + 1)]); out.push(rgb2hex(A.map((x, j) => x + (B[j] - x) * f))); }
    return out;
  }
  function palShuffle(n) {                               // one base hue, its neighbours and a contrast, dark to light and back
    const h0 = Math.random() * 360, spread = 30 + Math.random() * 90, out = [];
    const hsl = (h, s, l) => { h = ((h % 360) + 360) % 360 / 360; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
      const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
      return rgb2hex([f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255]); };
    for (let i = 0; i < n; i++) { const t = i / n, wave = Math.sin(t * Math.PI);   // dark at the start and end, light in the middle
      out.push(hsl(h0 + (i % 3 === 2 ? 180 : 0) + spread * (t - .5), .55 + .4 * Math.random(), .06 + .78 * wave * (.75 + .25 * Math.random()))); }
    return out;
  }
  function addColor(parent, def) {
    if (def.palette && def.colors) return addPalette(parent, def);
    const row = el('div', 'ctl-swatches');
    const list = def.colors || [{ k: def.k, label: def.label }];
    row.dataset.rk = list.map(c => c.k).join(',');                       // [quiet] its keys, for Reset
    list.forEach(c => {
      const w = el('div', 'ctl-swatch', '<input type="color" aria-label="' + esc(c.label || c.k) + '"><span>' + esc(c.label || c.k) + '</span>');
      const inp = w.querySelector('input');
      inp.value = values[c.k];
      inp.addEventListener('input', () => {
        values[c.k] = base[c.k] = inp.value;
        activePreset = null; refreshPresetChips(); persist(); fire(c.k, inp.value);
      });
      rows[c.k] = { type: 'color', def: c, inp };
      row.appendChild(w);
    });
    parent.appendChild(row);
  }
  function addPalette(parent, def) {
    const P_ = def.palette === true ? {} : def.palette, loop = P_.loop !== false, list = def.colors, n = list.length;
    const box = el('div', 'ctl-swatches ctl-palette');
    const pres = el('div', 'ctl-pals'), strip = el('div', 'ctl-pstrip'), sw = el('div', 'ctl-pswatches'), acts = el('div', 'ctl-btns ctl-palacts');
    box.append(pres, strip, sw, acts);
    box.dataset.rk = list.map(c => c.k).join(',');                       // [quiet] its keys, for Reset
    const cur = () => list.map(c => values[c.k]);
    const grad = cols => 'linear-gradient(90deg, ' + (loop ? cols.concat(cols[0]) : cols).join(', ') + ')';
    const paintStrip = () => { strip.style.background = grad(cur()); };
    const inps = list.map(c => {
      const w = el('label', 'ctl-swatch', '<input type="color" aria-label="' + esc(c.label || c.k) + '"><span>' + esc(c.label || c.k) + '</span>');
      const inp = w.querySelector('input'); inp.value = values[c.k]; w.title = c.label || c.k;
      inp.addEventListener('input', () => { values[c.k] = base[c.k] = inp.value; activePreset = null; refreshPresetChips(); persist(); fire(c.k, inp.value); paintStrip(); markPal(); });
      rows[c.k] = { type: 'color', def: c, inp, onset: () => { paintStrip(); markPal(); } };
      sw.appendChild(w); return inp;
    });
    const mine = () => { try { return JSON.parse(localStorage.getItem(PAL_KEY) || '[]'); } catch (e) { return []; } };
    const putMine = l => { try { localStorage.setItem(PAL_KEY, JSON.stringify(l)); } catch (e) {} };
    const apply = cols => { cols = palFit(cols, n, loop); list.forEach((c, i) => { const v = cols[i]; if (values[c.k] === v) return; values[c.k] = base[c.k] = v; inps[i].value = v; fire(c.k, v); });
      activePreset = null; refreshPresetChips(); persist(); paintStrip(); markPal(); };
    let chips = [];
    function markPal() { const now = cur().join(); chips.forEach(b => b.setAttribute('aria-pressed', b.__cols && palFit(b.__cols, n, loop).join() === now ? 'true' : 'false')); }
    function drawPres() {
      pres.innerHTML = ''; chips = [];
      const add = (p, own, i) => { const b = el('button', 'ctl-pal', '<i></i><span>' + esc(p.name) + '</span>' + (own ? '<em title="Remove" aria-label="Remove ' + esc(p.name) + '">\u00d7</em>' : ''));
        b.type = 'button'; b.__cols = p.colors; b.querySelector('i').style.background = grad(p.colors); b.title = p.name;
        b.addEventListener('click', e => { if (own && e.target.tagName === 'EM') { const l = mine(); l.splice(i, 1); putMine(l); drawPres(); return; } apply(p.colors); });
        pres.appendChild(b); chips.push(b); };
      (P_.presets || []).concat(PAL_KIT).forEach(p => add(p, false));
      mine().forEach((p, i) => add(p, true, i));
      const save = el('button', null, 'Save palette'); save.type = 'button'; save.title = 'Keep this palette (for every page)';
      save.addEventListener('click', () => { const l = mine(), name = 'Mine ' + (l.length + 1); l.push({ name, colors: cur() }); putMine(l); drawPres(); flash('Palette saved as ' + name); });
      const shuf = el('button', null, 'Shuffle'); shuf.type = 'button'; shuf.title = 'A new palette, made up';
      shuf.addEventListener('click', () => apply(palShuffle(n)));
      acts.innerHTML = ''; acts.append(shuf, save); markPal();
    }
    drawPres(); paintStrip();
    parent.appendChild(box);
  }
  function addText(parent, def) {
    const k = def.k, tid = 'ctlt_' + k;
    const row = el('div', 'ctl-row'); row.dataset.k = k;
    row.innerHTML = (def.label ? labelHtml(def, tid) : '') +
      (def.tip ? '<div class="ctl-tip" id="' + tid + '" role="note" hidden>' + esc(def.tip) + '</div>' : '') +
      (def.multiline
        ? '<textarea class="ctl-field" rows="2" maxlength="' + (def.maxLength || 200) + '" spellcheck="false" style="flex:0 0 100%"></textarea>'
        : '<input class="ctl-field" type="text" maxlength="' + (def.maxLength || 120) + '" autocomplete="off" spellcheck="false" style="flex:0 0 100%">');
    parent.appendChild(row);
    const inp = row.querySelector('.ctl-field'), lbl = row.querySelector('.ctl-lbl');
    if (def.title) {   // [project] 2026-12-08d: title: true = a name drawn as a headline, edited in place (a pencil on hover)
      row.classList.add('ctl-ttl');
      const pen = el('button', 'ctl-ttlpen', '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>');
      pen.type = 'button'; pen.title = 'Rename'; pen.setAttribute('aria-label', 'Rename');
      pen.addEventListener('click', () => { inp.focus(); inp.select(); }); row.appendChild(pen);
      inp.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); inp.blur(); } });
    }
    if (def.placeholder) inp.placeholder = def.placeholder;
    inp.value = values[k];
    if (def.tip && lbl) lbl.addEventListener('click', () => toggleTip(lbl, row.querySelector('.ctl-tip')));
    inp.addEventListener('input', () => { values[k] = base[k] = inp.value; persist(); fire(k, inp.value); });
    rows[k] = { type: 'text', def, inp };
  }
  function addButtons(parent, def) {
    const list = def.buttons || [def];
    const row = el('div', 'ctl-btns');
    list.forEach(b => {
      const btn = el('button', null, esc(b.label));
      btn.addEventListener('click', () => b.onClick && b.onClick(api));
      row.appendChild(btn);
    });
    parent.appendChild(row);
  }
  function addRow(parent, def) {
    if (def && def.when) { if (typeof def.when === 'function') whenAll = true; else Object.keys(def.when).forEach(x => WHEN_KEYS.add(x)); }   // [surface]
    if (def.type === 'sub') { parent.appendChild(el('div', 'ctl-kline', esc(def.text))); return; }   // a section starts on a new row
    if (def.type === 'note') { const d = el('div', 'ctl-note', esc(def.text)); parent.appendChild(d); return; }
    if (def.type === 'custom') { const d = el('div'); parent.appendChild(d); Promise.resolve().then(() => def.build(d, api)); return; }   // build once the panel exists: api is not made until every row is
    if (def.type === 'button' || def.type === 'buttons') { addButtons(parent, def); return; }
    if (def.k) defs[def.k] = def;
    if (def.type === 'chips' || def.options) { seed(def.k, def.value); addChips(parent, def); return; }
    if (def.type === 'color' || def.colors) { (def.colors || [def]).forEach(c => seed(c.k, c.value)); addColor(parent, def); return; }
    if (def.type === 'text') { seed(def.k, def.value != null ? def.value : ''); addText(parent, def); return; }
    seed(def.k, def.value);                           // slider by default
    addSlider(parent, def);
  }
  function seed(k, v) {
    if (k == null) return;
    defaults[k] = v;
    values[k] = (saved.values && k in saved.values) ? saved.values[k] : v;
    base[k] = values[k];
  }

  /* ------------------------------------------------------------ LFOs --- */
  const lfoOn = k => !!(lfos[k] && (lfos[k].on || lfos[k].kev));      // something moves this knob: an LFO, a kick, or both
  /* a kick: on its event the value jumps by kamt (a share of the range) and eases back over ktime seconds */
  const KS = {};
  const kst = k => KS[k] || (KS[k] = { n: 0, age: 1e9, pend: [] });
  function kickEnv(k, c, dt) {
    const st = kst(k);
    st.age += dt;
    while (st.pend.length && st.pend[0][0] <= clock) { st.amp = st.pend.shift()[1]; st.age = 0; }
    const x = Math.max(0, 1 - st.age / Math.max(.02, c.ktime || .4));
    return x * x * (st.amp == null ? 1 : st.amp);   // [gallery] a kick is as strong as its hit (a sound hit: how loud it was)
  }
  const paused = () => !!(opt.isPaused && opt.isPaused());
  /* [gallery] strength 0..1: how big the event was (a sound hit: how loud). Kicks jump that share of their amount; a
     reaction gets it as its second argument (and api.strength while it runs). Leave it out: 1 */
  function trigger(ev, strength) {
    if (paused()) return;
    const sg = strength == null || !isFinite(strength) ? 1 : Math.max(0, Math.min(1, +strength));
    for (const k in lfos) {
      const c = lfos[k]; if (c.kev !== ev) continue;
      const st = kst(k);
      if (++st.n % Math.max(1, Math.round(c.kevery || 1))) continue;
      if (c.kdelay > 0) st.pend.push([clock + c.kdelay, sg]); else { st.age = 0; st.amp = sg; }
    }
    rules.forEach(r => {
      if (r.ev !== ev) return;
      const n = (RN.get(r) || 0) + 1; RN.set(r, n);
      if (n % Math.max(1, Math.round(r.every || 1)) || due.length > 200) return;
      due.push({ t: clock + (r.delay || 0), r, s: sg });
    });
  }
  /* triggers act from here, a frame after their event at the soonest, so one can never call itself in a circle;
     and no trigger acts more than about sixteen times a second, which stops a ring of them from running away */
  function runDue() {
    if (!due.length) return;
    const now = due.filter(d => d.t <= clock); if (!now.length) return;
    due = due.filter(d => d.t > clock);
    now.forEach(d => {
      const a = REACTS.find(x => x[0] === d.r.act);
      if (!a || !rules.includes(d.r) || clock - (RT.has(d.r) ? RT.get(d.r) : -1) < .06) return;
      RT.set(d.r, clock); hMute++; api.strength = d.s; try { a[2](api, d.s); } finally { hMute--; api.strength = 1; }   // a trigger's change is not a step of yours
    });
  }
  const uiValue = k => (lfoOn(k) && k in base) ? base[k] : values[k];
  const lfoDefault = () => ({ on: true, shape: 'sine', sync: true, div: 4, hz: 0.25, depth: 0.25, pol: 'bi', phase: 0, glide: 0.3 });
  const KH = {}, SE = {}, SH = {};          // [gallery] SE: each knob's sound envelope, SH: its recent past for the picture
  /* [gallery] 2026-12-25 one cycle of a wave, -1..1, f its place in it. g = Glide 0..1: what jumps takes a slope of g x half
     a cycle, what turns sharply turns round, a sine rests longer at its top and bottom. 0: the plain shape */
  const ease3 = t => t * t * (3 - 2 * t);
  /* Slope b -1..1 bends a saw's long ramp: above 0 it sets off slowly and ends fast, below 0 the other way round, 0 straight */
  const bendRamp = (u, b) => b > 0 ? Math.pow(u, 1 + 4 * b) : b < 0 ? 1 - Math.pow(1 - u, 1 - 4 * b) : u;
  function glideWave(shape, f, g, b) {
    const e = g / 2;
    switch (shape) {
      case 'tri': { const u = 1 - 2 * Math.abs(f - 0.5); return 2 * (u + (ease3(u) - u) * g) - 1; }
      case 'sawup': { if (f < e) return 1 - 2 * ease3(f / e); const u = (f - e) / (1 - e); return 2 * bendRamp(u + (ease3(u) - u) * g, b || 0) - 1; }
      case 'sawdown': return -glideWave('sawup', f, g, b);
      case 'square': { const h = f < 0.5 ? f : f - 0.5, v = h < e ? 2 * ease3(h / e) - 1 : 1; return f < 0.5 ? v : -v; }
      default: { const s = Math.sin(f * 6.2831853); return s + (Math.sin(s * 1.5707963) - s) * g; }
    }
  }
  /* how far a wave w (-1..1, 0..1 or -1..0 by its direction) moves a value: where its reach passes the end of the range, the whole
     wave is fitted into the room there is, instead of being cut flat at the end */
  function fitWave(base, reach, w, pol, min, max) {
    const a = pol === 'up' ? 0 : -1, b = pol === 'down' ? 0 : 1;
    const lo = clamp(base + reach * a, min, max), hi = clamp(base + reach * b, min, max);
    return lo + (hi - lo) * (w - a) / (b - a) - base;
  }
  function lfoWave(c, ph, k) {
    const f = ph - Math.floor(ph);
    switch (c.shape) {
      case 'sh': {
        const h = KH[k] || (KH[k] = keyHash(k)), n = Math.floor(ph);
        const cur = hash(n, h, 3) * 2 - 1;
        if (c.glide <= 0.001) return cur;
        const prev = hash(n - 1, h, 3) * 2 - 1, t = Math.min(f / c.glide, 1);
        return prev + (cur - prev) * t * t * (3 - 2 * t);
      }
      default: return glideWave(c.shape, f, clamp(+c.soft || 0, 0, 1), clamp(+c.bend || 0, -1, 1));   // soft, not glide: every LFO saved before has a glide it never used
    }
  }
  const lfoRate = c => c.sync ? (values.__tempo / 60) / c.div : c.hz;
  /* Call every frame with the seconds since the last one.
     loopLen (optional) snaps every LFO to whole cycles of a loop of that length. */
  const lastLoop = { t: 0, len: 0 };
  let togN = 0;
  function tick(dt, loopT, loopLen) {
    lastLoop.t = loopT || 0; lastLoop.len = loopLen || 0;
    dt = Math.min(Math.max(dt || 0, 0), 0.25);
    clock += dt;
    if (barToggles.length && (++togN & 7) === 0) syncBarToggles();   // a few times a second is plenty
    if (!paused()) runDue();
    const beat0 = Math.floor(beats);
    beats += dt * values.__tempo / 60;
    if (Math.floor(beats) !== beat0) { trigger('beat'); if (Math.floor(beats) % 4 === 0) trigger('bar'); }
    for (const k in base) if (!lfoOn(k) && k in last) { if (values[k] === last[k]) values[k] = base[k]; delete last[k]; delete outNow[k]; }
    for (const k in lfos) {
      const c = lfos[k], def = defs[k];
      if (!(c.on || c.kev) || !def || def.min == null) continue;
      if (!(k in base) || values[k] !== last[k]) base[k] = values[k];    // something else set it: new base
      let off = 0;
      if (c.on && c.src === 'sound') {                         // [gallery] follow the sound: rises and falls at their own speeds
        const S = soundSrc(), raw = S ? clamp(+S.level(c.band || 'bass') || 0, 0, 1) : 0;
        const e0 = SE[k] || 0, tc = raw > e0 ? (c.rise == null ? .03 : c.rise) : (c.fall == null ? .25 : c.fall);
        const e = SE[k] = e0 + (raw - e0) * (tc <= .001 ? 1 : 1 - Math.exp(-dt / tc));
        const w = c.pol === 'down' ? -e : c.pol === 'bi' ? e * 2 - 1 : e;
        off = c.depth * (def.max - def.min) * w;
      } else if (c.on) {
      const rate = lfoRate(c);
      let ph;
      if (loopLen) { const cyc = rate > 0 ? Math.max(1, Math.round(rate * loopLen)) : 0; ph = cyc * (loopT || 0) / loopLen; }
      else if (c.sync) ph = beats / c.div;
      else { freePhase[k] = (freePhase[k] || 0) + dt * rate; ph = freePhase[k]; }
      let w = lfoWave(c, ph + c.phase / 360, k);
      if (c.pol === 'up') w = (w + 1) * 0.5; else if (c.pol === 'down') w = -(w + 1) * 0.5;
      off = fitWave(base[k], c.depth * (def.max - def.min), w, c.pol, def.min, def.max);
      }
      if (c.kev) off += kickEnv(k, c, dt) * (c.kamt == null ? .25 : c.kamt) * (def.max - def.min);
      let v = clamp(base[k] + off, def.min, def.max);
      if (def.step >= 1) v = Math.round(v);
      if (v !== values[k]) { values[k] = v; fire(k, v); }
      last[k] = v; outNow[k] = v;
    }
    if (SC.tick) SC.tick(dt);                                 // morphs and the setlist
    uiClock += dt;
    if (uiClock > 0.05 && !root.classList.contains('ctl-hidden')) { uiClock = 0; drawMarks(); drawScope(); }
  }
  /* [quiet] while an LFO moves a value, the number under (or beside) its name shows where it is now; back to the set value after */
  function qsLive(r, k, on) {
    if (!r.out || !r.fmt || (r.cell && r.cell.classList.contains('ctl-editing'))) return;
    if (on) { const t = r.fmt(outNow[k]); if (r.out.textContent !== t) r.out.textContent = t; r.qsLv = 1; }
    else if (r.qsLv) { r.qsLv = 0; if (r.paint) r.paint(); }
  }
  /* [gallery] a trigger (kick) on a knob: how far a hit throws it (a share of the range), and how lit it is now (its last hit fading) */
  function kickShow(k, c) {
    const st = KS[k], amt = c.kamt == null ? .25 : c.kamt;
    const x = st ? Math.max(0, 1 - st.age / Math.max(.02, c.ktime || .4)) : 0;
    return { amt, lit: x * x * (st && st.amp != null ? st.amp : 1) };
  }
  function drawMarks() {
    for (const k in rows) {
      const r = rows[k];
      if (!r.mark) continue;
      const kc = lfos[k] && lfos[k].kev && defs[k] ? lfos[k] : null;   // [gallery] a trigger moves it
      if (r.cell) {
        r.cell.classList.toggle('ctl-kickon', !!kc);
        if (kc) { const ks = kickShow(k, kc); r.cell.style.setProperty('--ka', (ks.amt * 100).toFixed(2) + '%'); r.cell.style.setProperty('--kan', ks.amt.toFixed(4)); r.cell.style.setProperty('--kf', ks.lit.toFixed(3)); }
      }
      if (r.cell && r.cell.classList.contains('ctl-slide')) {               // [surface] a slider shows the LFO's reach as a band
        const c = lfos[k], d = defs[k], on = lfoOn(k) && c && c.on && d, sp = d ? d.max - d.min : 1;
        r.cell.classList.toggle('ctl-lfoon', !!on);
        if (QS) qsLive(r, k, !!(on || kc) && k in outNow);
        if ((on || kc) && k in outNow) r.cell.style.setProperty('--q', clamp((outNow[k] - d.min) / sp, 0, 1) * 100 + '%');
        if (on) {
          const pol = c.pol || 'bi', m = c.depth * 100;
          r.cell.style.setProperty('--m0', (pol === 'up' ? 0 : -m) + '%'); r.cell.style.setProperty('--m1', (pol === 'down' ? 0 : m) + '%');
          const amt = c.depth * sp, t = (pol === 'bi' ? '\u00b1' : pol === 'up' ? '+' : '\u2212') + (amt >= 10 ? Math.round(amt) : amt.toFixed(2));
          const bs = r.cell.querySelector('.ctl-sbadge span'); if (bs && bs.textContent !== t) bs.textContent = t;
        }
      } else if (QS && r.cell) {                                   // [quiet] the mark follows the LFO (and a trigger: [gallery])
        const d = defs[k], on = !!(lfoOn(k) && lfos[k] && lfos[k].on && d && k in outNow), live = on || !!(kc && k in outNow);
        r.cell.classList.toggle('ctl-lfoon', on);
        if (live) { r.cell.style.setProperty('--lv', clamp((outNow[k] - d.min) / (d.max - d.min || 1), 0, 1).toFixed(4)); biMark(r.cell, d, outNow[k], true); } else r.cell.style.removeProperty('--lv');
        qsLive(r, k, live);
      }
      if (!lfoOn(k) || !(k in outNow)) { r.mark.style.display = 'none'; continue; }
      r.mark.style.display = ''; r.mark.setAttribute('d', r.markD(outNow[k]));
    }
  }
  function toggleLfoEd(k, btn, ed) {
    const same = openEd && openEd.ed === ed;
    closeEd(); closeTip();
    if (same) return;
    if (!lfos[k]) { lfos[k] = Object.assign(lfoDefault(), { on: false }); persist(); }   // opening the editor does not turn it on
    if (rows[k] && rows[k].cell) below(rows[k].cell, ed);
    ed.hidden = false; btn.setAttribute('aria-expanded', 'true'); btn.dataset.on = lfoOn(k) ? '1' : '0';
    if (QS && rows[k] && rows[k].cell) {                       // [quiet] the control's ground reaches down to its card
      const cell = rows[k].cell; cell.style.removeProperty('--qs-join');
      const er = ed.getBoundingClientRect(), cr = cell.getBoundingClientRect();
      cell.style.setProperty('--qs-join', Math.max(0, Math.ceil(er.top - cr.bottom) + 1) + 'px');
      ed.style.borderTopLeftRadius = Math.abs(cr.left - er.left) < 3 ? '0' : '';               // square where the control meets the card
      ed.style.borderTopRightRadius = Math.abs(cr.right - er.right) < 3 ? '0' : '';
    }
    openEd = { ed, btn, k };
    buildLfoEd(k, ed);                             // sized now that it's on screen
    requestAnimationFrame(drawScope);
    keepInView(ed);
  }
  function buildLfoEd(k, ed) {
    const c = lfos[k], parts = [];
    ed.innerHTML = '<div class="ctl-knobs"></div>';
    const grid = ed.firstChild;
    const changed = () => { persist(); refresh(); renderLfoList(); drawScope(); };
    const sel = (label, key, opts) => {
      const s = makeSel({ label, opts, inEd: true, get: () => c[key], set: v => { c[key] = v; changed(); } });
      grid.appendChild(s.cell); grid.appendChild(s.list); parts.push(s); return s;
    };
    const knob = (label, o) => { const n = makeKnob(Object.assign({ label }, o)); grid.appendChild(n.cell); parts.push(n); return n; };
    const last = LFO_DIVS.length - 1, divAt = v => LFO_DIVS[clamp(Math.round(v), 0, last)];
    sel('LFO', 'on', [[true, 'On'], [false, 'Off']]);
    const snd = soundSrc();                                    // [gallery] a wave, or the sound
    const d0 = defs[k], roomUp = () => !d0 || d0.max == null || (uiValue(k) - d0.min) / ((d0.max - d0.min) || 1) < 0.5;   // [gallery] is there more room above than below?
    let follows = null;
    if (snd || c.src === 'sound') {
      follows = makeSel({ label: 'Follows', opts: [['wave', 'Wave'], ['sound', 'Sound']], inEd: true, get: () => c.src || 'wave',
        set: v => { c.src = v; if (v === 'sound') { c.on = true; if (c.pol === 'bi') c.pol = roomUp() ? 'up' : 'down'; } changed(); } });   // choosing Sound turns it on   // sound pushes one way: towards where there is room
      grid.appendChild(follows.cell); grid.appendChild(follows.list); parts.push(follows);
    }
    const band = follows ? sel('Listen to', 'band', LFO_BANDS) : null;
    const isSnd = () => c.src === 'sound';
    const wave = sel('Wave', 'shape', LFO_SHAPES.map(([v, t]) => [v, t, waveSvg(v)]));
    const glide = knob('Glide', { min: 0, max: 1, step: .01, get: () => (c.shape === 'sh' ? c.glide : c.soft || 0), set: v => { c[c.shape === 'sh' ? 'glide' : 'soft'] = v; changed(); }, fmt: v => (v ? Math.round(v * 100) + '%' : 'off') });
    const isSaw = () => c.shape === 'sawup' || c.shape === 'sawdown';
    const slope = knob('Slope', { min: -1, max: 1, step: .01, get: () => c.bend || 0, set: v => { c.bend = v; changed(); }, fmt: v => (Math.abs(v) < .005 ? 'straight' : (v > 0 ? '+' : '') + Math.round(v * 100) + '%') });
    const timing = sel('Timing', 'sync', [[true, 'Tempo'], [false, 'Free']]);
    const div = knob('Division', { min: 0, max: last, step: 1, edit: false, get: () => divIndex(c.div), set: v => { c.div = divAt(v)[0]; changed(); }, fmt: v => divAt(v)[1] });
    const hz = knob('Rate', { min: 0, max: 1000, step: 1, get: () => posFromHz(c.hz), set: v => { c.hz = hzFromPos(v); changed(); }, fmt: v => fmtHz(posFromHz(c.hz) === v ? c.hz : hzFromPos(v)),
      edit: { get: () => c.hz, set: v => { c.hz = v; changed(); }, min: hzFromPos(0), max: hzFromPos(1000), step: 'any' } });   // typed in Hz
    knob('Depth', { min: 0, max: 1, step: .005, get: () => c.depth, set: v => { c.depth = v; changed(); }, fmt: v => Math.round(v * 100) + '%' });
    sel('Direction', 'pol', LFO_POLS.map(([v, t]) => [v, t, polSvg(v)]));
    const phaseK = knob('Phase', { min: 0, max: 360, step: 1, get: () => c.phase, set: v => { c.phase = v; changed(); }, fmt: v => Math.round(v) + '°' });
    const fmtS = v => v < .0095 ? 'instant' : v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s';
    const rise = follows ? knob('Rise', { min: 0, max: .5, step: .005, get: () => (c.rise == null ? .03 : c.rise), set: v => { c.rise = v; changed(); }, fmt: fmtS }) : null;
    const fall = follows ? knob('Fall', { min: 0, max: 2, step: .01, get: () => (c.fall == null ? .25 : c.fall), set: v => { c.fall = v; changed(); }, fmt: fmtS }) : null;
    const scope = el('canvas', 'ctl-scope'); grid.appendChild(scope);
    /* the kick: an event in the scene knocks the value up or down, and it eases back */
    const kparts = [];
    {
      ed.appendChild(el('div', 'ctl-kline', 'Kick on an event'));
      const g2 = el('div', 'ctl-knobs'); ed.appendChild(g2);
      const nth = v => { v = Math.round(v); return v === 1 ? 'each' : v + (v === 2 ? 'nd' : v === 3 ? 'rd' : 'th'); };
      const when = makeSel({ label: 'When', wide: true, inEd: true, opts: [['', 'Nothing']].concat(EVENTS), get: () => c.kev || '', set: v => { if (v && !c.kev && c.kamt == null && !roomUp()) c.kamt = -.25; c.kev = v; changed(); } });   // [gallery] a knob near its top kicks down
      g2.appendChild(when.cell); g2.appendChild(when.list); kparts.push(when);
      const kk = (label, o) => { const n = makeKnob(Object.assign({ label }, o)); g2.appendChild(n.cell); kparts.push(n); };
      kk('Amount', { min: -1, max: 1, step: .01, get: () => (c.kamt == null ? .25 : c.kamt), set: v => { c.kamt = v; changed(); }, fmt: v => (v > 0 ? '+' : '') + Math.round(v * 100) + '%' });
      kk('Ease back', { min: .05, max: 4, step: .05, get: () => c.ktime || .4, set: v => { c.ktime = v; changed(); }, fmt: v => v.toFixed(2) + ' s' });
      kk('Every', { min: 1, max: 16, step: 1, get: () => c.kevery || 1, set: v => { c.kevery = Math.round(v); changed(); }, fmt: nth });
      kk('Delay', { min: 0, max: 2, step: .01, get: () => c.kdelay || 0, set: v => { c.kdelay = v; changed(); }, fmt: v => (v ? v.toFixed(2) + ' s' : 'none') });
    }
    function refresh() {
      const sd = !!follows && isSnd();
      glide.cell.hidden = sd; slope.cell.hidden = sd || !isSaw(); div.cell.hidden = sd || !c.sync; hz.cell.hidden = sd || c.sync;
      wave.cell.hidden = timing.cell.hidden = phaseK.cell.hidden = sd;
      if (band) band.cell.hidden = !sd; if (rise) rise.cell.hidden = !sd; if (fall) fall.cell.hidden = !sd;
      parts.forEach(p => p.paint()); kparts.forEach(p => p.paint());
      /* the picture of the wave fills what the knobs leave of the last row, at the height of a knob */
      const cols = parseInt(getComputedStyle(grid).getPropertyValue('--ctl-knob-cols'), 10) || 6;
      const used = parts.filter(p => !p.cell.hidden).length % cols;
      scope.style.gridColumn = 'span ' + (used ? cols - used : cols);
      scope.style.height = (parts[0].knob.clientWidth || 58) + 'px';
      const r = rows[k]; if (r && r.lbtn) r.lbtn.dataset.on = lfoOn(k) ? '1' : '0';
    }
    refresh();
    ed._scope = scope;
    drawScope();
  }
  /* live picture of the wave, with a playhead running along it */
  function drawScope(){   // [surface] dark lines on a light ground
    if (!openEd || !openEd.ed._scope) return;
    const k = openEd.k, c = lfos[k], cv = openEd.ed._scope;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;                          // not laid out yet
    if (cv.width !== Math.round(w * ratio) || cv.height !== Math.round(h * ratio)) { cv.width = Math.round(w * ratio); cv.height = Math.round(h * ratio); }
    const g = cv.getContext('2d');
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    const pad = 6, top = pad, bot = h - pad, mid = (top + bot) / 2;
    const val = v => { let x = v; if (c.pol === 'up') x = (x + 1) * .5; else if (c.pol === 'down') x = -(x + 1) * .5; return mid - x * (bot - top) * .5; };
    const tv = n => getComputedStyle(QS ? cv : root).getPropertyValue(n).trim();   // [surface] theme colours ([quiet] the group's own, if it has one)
    const tWave = tv('--th-fill') || '#2c2f33', tLfo = tv('--th-lfo') || '#5F6B7C';
    const CYCLES = 2, phase = lfoPhase(k, c);
    if (c.src === 'sound') {                                      // [gallery] the sound it follows, newest at the left, as squares
      const hist = SH[k] || (SH[k] = []); hist.unshift(SE[k] || 0); if (hist.length > 200) hist.length = 200;
      const S = 8;
      g.fillStyle = tWave; g.globalAlpha = .22;
      for (let x = S / 2; x < w; x += S) g.fillRect(x - 1, bot - 1, 2, 2);
      for (let i = 0, x = S / 2; x < w && i < hist.length; i++, x += S) { g.globalAlpha = .35 + .65 * (1 - x / w); g.fillStyle = QS ? tLfo : tWave; const y = bot - hist[i] * (bot - top); g.fillRect(x - 2, y - 2, 4, 4); }
      g.globalAlpha = 1; g.fillStyle = tWave; g.fillRect(S / 2 - 3, bot - (SE[k] || 0) * (bot - top) - 3, 6, 6);
      if (!soundSrc() || !soundSrc().playing()) { g.font = '11px ' + (getComputedStyle(root).getPropertyValue('--ctl-font') || 'sans-serif'); g.globalAlpha = .6; g.fillStyle = tv('--th-dim') || '#888'; g.textAlign = 'left'; g.fillText('No sound playing', 14, top + 10); }
      g.globalAlpha = 1; return;
    }
    if (QS) {                                                                    // [quiet] the wave as a row of small squares
      const S = 8;
      g.fillStyle = tWave; g.globalAlpha = .22;
      for (let x = S / 2; x < w; x += S) g.fillRect(x - 1, mid - 1, 2, 2);
      for (let x = S / 2; x < w; x += S) { const y = val(lfoWave(c, phase + (x / w) * CYCLES, k)); g.globalAlpha = .35 + .65 * (1 - x / w); g.fillStyle = tLfo; g.fillRect(x - 2, y - 2, 4, 4); }
      const yq = val(lfoWave(c, phase, k)); g.globalAlpha = 1; g.fillStyle = tWave; g.fillRect(S / 2 - 3, yq - 3, 6, 6);
      const d0 = defs[k];
      if (d0 && k in outNow) { g.font = '11px ' + (getComputedStyle(root).getPropertyValue('--th-num-font') || 'sans-serif'); g.globalAlpha = .7; g.fillStyle = tv('--th-dim') || '#fff';
        g.textAlign = 'right'; g.fillText((rows[k] ? rows[k].fmt(outNow[k]) : outNow[k].toFixed(2)), w - 4, top + 9); }
      g.globalAlpha = 1; return;
    }
    g.globalAlpha = .18; g.strokeStyle = tWave; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.stroke();              // centre line
    g.globalAlpha = 1; g.strokeStyle = tWave; g.lineWidth = 1.6;
    g.beginPath();
    for (let i = 0; i <= w; i++) {
      const ph = phase + (i / w) * CYCLES;                                      // the wave scrolls past
      const y = val(lfoWave(c, ph, k));
      i ? g.lineTo(i, y) : g.moveTo(i, y);
    }
    g.stroke();
    const y0 = val(lfoWave(c, phase, k));
    g.globalAlpha = .5; g.strokeStyle = tLfo;
    g.beginPath(); g.moveTo(0, top); g.lineTo(0, bot); g.stroke();
    g.globalAlpha = 1; g.fillStyle = tLfo;
    g.beginPath(); g.arc(0, y0, 3.2, 0, 6.2832); g.fill();                      // playhead
    const def = defs[k];
    if (def && k in outNow) {
      g.font = '11px ' + (getComputedStyle(root).getPropertyValue('--ctl-font') || 'sans-serif');
      g.globalAlpha = .7; g.fillStyle = tv('--th-dim') || '#000'; g.textAlign = 'right';
      g.fillText((rows[k] ? rows[k].fmt(outNow[k]) : outNow[k].toFixed(2)), w - 6, top + 11);
      g.globalAlpha = 1;
    }
  }
  function lfoPhase(k, c){
    const rate = lfoRate(c);
    if (lastLoop.len) { const cyc = rate > 0 ? Math.max(1, Math.round(rate * lastLoop.len)) : 0; return cyc * lastLoop.t / lastLoop.len + c.phase / 360; }
    return (c.sync ? beats / c.div : (freePhase[k] || 0)) + c.phase / 360;
  }
  let lfoListEl = null;
  function renderLfoList() {
    if (!lfoListEl) return;
    const keys = Object.keys(lfos).filter(k => lfoOn(k) && defs[k]);
    lfoListEl.innerHTML = keys.length ? '' : '<div class="ctl-note" style="margin:0">Nothing yet. Click the segment at the foot of a knob to give it an LFO or a kick.</div>';
    keys.forEach(k => {
      const c = lfos[k], b = el('button', 'ctl-chip');
      const g = rows[k] && groups.find(x => x.sec.contains(rows[k].row));
      b.innerHTML = (g ? esc(g.name) + ' · ' : '') + esc(defs[k].label || k) +
        '<b>' + [c.on ? (c.src === 'sound' ? 'follows ' + (LFO_BANDS.find(b => b[0] === (c.band || 'bass')) || ['', 'sound'])[1].toLowerCase() : (c.shape === 'sh' ? 'S&amp;H' : LFO_SHAPES.find(s => s[0] === c.shape)[1]) + ' · ' +
        (c.sync ? LFO_DIVS.find(d => Math.abs(d[0] - c.div) < 1e-6)[1] : fmtHz(c.hz))) : '', c.kev ? 'kick on ' + esc(evName(c.kev)) : ''].filter(Boolean).join(' + ') + '</b>';
      b.addEventListener('click', () => {
        const r = rows[k]; if (!r) return;
        const gr = groups.find(x => x.sec.contains(r.row));
        if (gr) { showTab(gr.tab); setOpen(gr.sec, gr.name, true); }
        setTimeout(() => { (r.cell || r.row).scrollIntoView({ block: 'center', behavior: 'smooth' }); toggleLfoEd(k, r.lbtn, r.ed); }, 60);
      });
      lfoListEl.appendChild(b);
    });
  }
  let taps = [];
  function tapTempo() {
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps.push(now); if (taps.length > 5) taps.shift();
    if (taps.length >= 2) {
      const iv = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
      setValue('__tempo', clamp(Math.round(60000 / iv), 40, 220));
      beats = 0;
    }
  }

  /* --------------------------------------------------------- presets --- */
  let presetChips = null, userWrap = null, nameField = null;
  function applyValues(vals, markName, all) {              // [quiet] 2026-12-16: all = a settings file: it also sets what presets leave alone
    vals = mig(vals);
    SC.mute++;                                               // the preset says where the macros' knobs go
    try {
      Object.keys(vals).forEach(k => {
        if (!(k in values) || (keep.has(k) && !all)) return;
        values[k] = base[k] = vals[k];
        fire(k, vals[k]);
      });
    } finally { SC.mute--; }
    activePreset = markName || null;
    syncAll(); persist(); refreshPresetChips();
    if (opt.onPreset) opt.onPreset(markName, vals);
    emit('preset', markName, vals);
  }
  /* [quiet] 2026-12-16: a preset is the whole look, so the LFOs and kicks on what it sets go with it: those running are
     removed, and the ones saved with the preset (a saved preset keeps them; a page's preset may carry `lfos`) come back.
     LFOs on what presets leave alone (opt.keep: sound, effects, tracker, canvas) stay as they are. */
  function presetLfos(pl) {
    pl = pl || {};
    Object.keys(lfos).forEach(k => { if (!keep.has(k)) delete lfos[k]; });
    Object.keys(pl).forEach(k => { if (k in values && !keep.has(k)) lfos[k] = Object.assign(lfoDefault(), JSON.parse(JSON.stringify(pl[k]))); });
    closeEd(); renderLfoList();
  }
  function applyPreset(name) {
    const p = (opt.presets || []).find(x => x.name === name) || userPresets.find(x => x.name === name);
    if (!p) return;
    histHint('Preset ' + name);
    const full = Object.assign({}, defaults, p.values);       // a preset starts from the defaults
    presetLfos(p.lfos);
    applyValues(full, name);
  }
  /* the up and down arrow keys step through the presets: the page's, then the viewer's own, round and round */
  function stepPreset(d) {
    const names = (opt.presets || []).map(p => p.name).concat(userPresets.map(u => u.name));
    if (!names.length) return false;
    const i = names.indexOf(activePreset), n = names[i < 0 ? (d > 0 ? 0 : names.length - 1) : (i + d + names.length) % names.length];
    applyPreset(n);
    const chip = [presetChips, userWrap].map(w => w && [...w.querySelectorAll('.ctl-pitem')].find(b => b.dataset.name === n)).find(Boolean);
    if (chip && !chip.hidden && chip.offsetParent) chip.scrollIntoView({ block: 'nearest' });
    flash(n);
    return true;
  }
  let presetArrows = null, presetNav = null;               // [dock] the preset arrows ([project] in the Presets tab, by Built in)
  function syncPresetArrows() { if (presetArrows) { const n = (opt.presets || []).length + userPresets.length; presetArrows.forEach(b => { b.hidden = n < 2; }); } }
  function refreshPresetChips() {
    syncPresetArrows();
    [presetChips, userWrap].forEach(w => { if (w) w.querySelectorAll('.ctl-pitem').forEach(b => b.setAttribute('aria-pressed', b.dataset.name === activePreset ? 'true' : 'false')); });
  }
  /* one preset in the list: its name and nothing else. A description, if the page gave one, is the row's tooltip */
  /* [project] 2026-12-08d: a preset's picture, shown when the presets are a grid (opt.presetThumb(name) for the page's own,
     u.thumb for one a person saved, taken when it was saved: opt.snapPreset() → a data URL) */
  function presetItem(name, desc, run, thumb) {
    const b = el('button', 'ctl-pitem', '<span class="ctl-pthumb"></span><b>' + esc(name) + '</b>');
    const src = thumb || (opt.presetThumb ? opt.presetThumb(name) : null);
    if (src) { const im = new Image(); im.alt = ''; im.loading = 'lazy'; im.decoding = 'async'; im.onload = () => im.classList.add('ok'); im.onerror = () => im.remove(); im.src = src; b.firstChild.appendChild(im); }
    b.dataset.name = name; b.setAttribute('aria-pressed', 'false');
    if (desc) b.title = desc;
    b.addEventListener('click', run);
    return b;
  }
  function renderUser() { syncPresetArrows();   // [dock]
    if (!userWrap) return;
    userWrap.innerHTML = userPresets.length ? '' : '<div class="ctl-note" style="margin:0 0 4px">Nothing saved yet.</div>';
    userPresets.forEach((u, i) => {
      const row = el('div', 'ctl-prow');
      const x = el('button', 'ctl-pdel', '\u00d7');
      x.setAttribute('aria-label', 'Delete ' + u.name); x.title = 'Delete';
      x.addEventListener('click', () => { userPresets.splice(i, 1); persist(); renderUser(); if (opt.onUser) opt.onUser('remove', u.name); });
      row.append(presetItem(u.name, '', () => { histHint('Preset ' + u.name); applyValues(Object.assign({}, defaults, u.values), u.name); }, u.thumb), x);
      userWrap.appendChild(row);
    });
    refreshPresetChips();
  }

  /* settings out and in: a file, or the clipboard. The three buttons are in the panel's header */
  let flashT = 0;
  function flash(t) { toastEl.textContent = t; toastEl.classList.add('ctl-show'); clearTimeout(flashT); flashT = setTimeout(() => toastEl.classList.remove('ctl-show'), 2600); }
  const jsonText = () => JSON.stringify(exportJson(), null, 2);
  async function copySettings() { return copyText(jsonText()); }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); flash('Copied'); }
    catch (e) { jsonPop.hidden = false; const ta = jsonPop.querySelector('textarea'); ta.value = text; ta.focus(); ta.select(); flash('Copy it by hand'); }   // copying was blocked: the text is shown, selected
  }
  async function saveJson(kind, text, fallback) {
    const d = new Date(), z = n => String(n).padStart(2, '0');
    const stem = opt.exportName || String(opt.title || 'settings').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const filename = stem + (kind ? '-' + kind : '') + '-' + d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()) + '.json';
    const copyJson = fallback || copySettings;
    if (text == null) text = jsonText();
    const dl = global.claude && global.claude.use ? await global.claude.use('downloads').catch(() => null) : null;   // a published page saves through its host, which asks the viewer
    if (dl) {
      try { await dl.save({ filename, data: text }); flash('Saved'); }
      catch (e) { if (e && e.code === 'declined') flash('Not saved'); else if (e && e.code === 'rate_limited') flash('A save is waiting'); else copyJson(); }
      return;
    }
    try {
      const a = el('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = filename;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); flash('Saved to downloads');
    } catch (e) { copyJson(); }
  }
  const jsonPop = root.querySelector('.ctl-json-pop');
  {
    if (opt.io === false) root.classList.add('ctl-no-io');
    const file = el('input', 'ctl-vh'); file.type = 'file'; file.accept = 'application/json,.json'; file.tabIndex = -1; file.setAttribute('aria-hidden', 'true');
    root.querySelector('.ctl-head').appendChild(file);
    root.querySelector('.ctl-export').addEventListener('click', () => { jsonPop.hidden = true; saveJson(); });
    root.querySelector('.ctl-copy').addEventListener('click', () => { if (!jsonPop.hidden) { jsonPop.hidden = true; return; } copySettings(); });
    root.querySelector('.ctl-import').addEventListener('click', () => { jsonPop.hidden = true; file.click(); });
    file.addEventListener('change', e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => { try { if (!importJson(JSON.parse(r.result), true)) throw 0; flash('Imported ' + f.name); } catch (err) { flash('Not a settings file'); } };
      r.readAsText(f);
      e.target.value = '';
    });
  }

  /* ------------------------------------------------------- build it ---- */
  openState = saved.open || {};
  lfos = saved.lfos || {};
  rules = Array.isArray(saved.rules) ? saved.rules : [];
  userPresets = saved.user || opt.user || [];                              // [studio] opt.user: the viewer's presets, kept by the page (opt.onUser tells it)
  seed('__tempo', opt.tempo);
  defs.__tempo = { k: '__tempo', label: 'Tempo', min: 40, max: 220, step: 1, lfo: false, format: v => v.toFixed(0) + ' BPM' };

  /* [surface] two sections of their own on the rail: Pointer (what the mouse or a finger does) and Events (kicks, shockwaves,
     tempo, LFOs, triggers). What goes there: groups called Pointer, Touch or Mouse; a tab called Events; groups or rows with
     area: 'pointer' or 'events'; keys and 'g:Group name's listed in opt.areas = { pointer: [...], events: [...] }. A pointer
     row that moves on its own joins the Pointer group, under a line naming the group it came from. Group ids stay the same. */
  const viewsTab = opt.lfoTab;
  if (Array.isArray(opt.tabs) && opt.areas !== false) {
    const A = opt.areas || {}, inA = (a, x) => (A[a] || []).includes(x);
    const gArea = g => g.area || (inA('pointer', 'g:' + g.name) ? 'pointer' : inA('events', 'g:' + g.name) ? 'events'
      : /^(pointer|touch|mouse)$/i.test(String(g.name || '').trim()) ? 'pointer' : null);
    const rArea = r => r && (r.area || (r.k && (inA('pointer', r.k) ? 'pointer' : inA('events', r.k) ? 'events' : null)));
    const tabs = opt.tabs.map(t => Object.assign({}, t, { groups: (t.groups || []).slice() }));
    let ev = tabs.find(t => t.id === 'events' || /^events$/i.test(String(t.name || '').trim()));
    const evNew = !ev; if (evNew) ev = { id: 'events', name: 'Events', groups: [] };
    let pg = null; const pgs = [], loose = [], evIn = [];
    tabs.forEach(t => {
      const keep = [];
      t.groups.forEach(g => {
        if (g.builtIn === 'lfo' || g.builtIn === 'triggers') return;              // they go at the end of Events
        if (g.builtIn) { keep.push(g); return; }
        const gg = Object.assign({}, g, { __gid: t.id + '/' + (g.id || slug(g.name)) });
        const a = gArea(g);
        if (a !== 'pointer') {                                                    // rows that belong with the pointer leave
          const rs = g.rows || [], out = rs.filter(r => rArea(r) === 'pointer');
          if (out.length) { gg.rows = rs.filter(r => !out.includes(r)); loose.push({ from: g.name, rows: out }); }
        }
        if (a === 'pointer') { if (!pg) pg = gg; else pgs.push(gg); }
        else if (a === 'events' && t !== ev) evIn.push(gg);
        else keep.push(gg);
      });
      t.groups = keep;
    });
    ev.groups = evIn.concat(ev.groups);
    if (loose.length) {
      const band = !!pg || loose.length > 1;
      if (!pg) pg = { id: 'pointer', name: 'Pointer', __gid: 'pointer/pointer', rows: [] };
      pg.rows = (pg.rows || []).slice();
      loose.forEach(l => { if (band) pg.rows.push({ type: 'sub', text: l.from }); pg.rows.push(...l.rows); });
    }
    if (opt.lfo !== false) ev.groups.push({ builtIn: 'lfo' }, { builtIn: 'triggers' });
    const out = tabs.filter(t => t === ev || t.groups.length);
    if (pg) out.push({ id: 'pointer', name: 'Pointer', groups: [pg].concat(pgs) });
    if (evNew && ev.groups.length) out.push(ev);
    opt.tabs = out;
  }

  layout = normLayout(saved.layout);
  camViews =Array.isArray(saved.views) ? saved.views.filter(v => v && v.id && v.view) : [];
  const builtInAt = {};                                  // { builtIn: 'lfo' } in a tab: where that group goes
  (opt.tabs || []).forEach(t => {
    const pane = addTab(t.id, t.name);
    if (t.hidden) { HIDE_TAB.add(t.id); pane.dataset.off = '1'; const tb = tabBar.lastElementChild; if (tb) tb.hidden = true; }   // [project]
    ORIG.tabs.push(t.id); ORIG.names['t:' + t.id] = t.name;
    (t.groups || []).forEach((g, gi) => {
      if (g.builtIn) { const ph = el('div'); ph.hidden = true; pane.appendChild(ph); builtInAt[g.builtIn] = ph; return; }
      const count = (g.rows || []).filter(r => r.k && !r.type).length;
      /* [quiet] 2026-12-07: a flat group has no accordion: no heading, always open, a line between it and the next.
         g.flat, or the only group of its tab */
      const flat = !!g.flat || (t.groups.length === 1 && !t.noFlat);
      const open = flat || (g.name in openState ? openState[g.name] === true : !!g.open);   // collapsed unless the group says open: true; then as the viewer left it
      const inner = addGroup(pane, g.name, count, open);
      if (flat) inner.closest('.ctl-group').classList.add('ctl-flat');
      let gid = g.__gid || (t.id + '/' + (g.id || slug(g.name))); while (G[gid]) gid += '_';
      regGroup(gid, inner.closest('.ctl-group'), g.name, t.id, { key: g.name });
      if (g.pin) inner.closest('.ctl-group').classList.add('qs-pinned');   // [quiet] 2026-12-15: pin: true = the rows before the first section line always show, above the section words
      (g.rows || []).forEach((r, ri) => { const was = nodesIn(inner); addRow(inner, r); claim(inner, was, ridOf(r, gid, ri), r, gid); });
      const r0 = (g.rows || [])[0];
      if (r0 && r0.type === 'note' && !flat) { const n = [...inner.children].find(c => c.classList.contains('ctl-note')); if (n) n.classList.add('ctl-gdesc'); addInfo(inner.closest('.ctl-group'), r0.text); }
    });
  });

  /* [project] 2026-12-08d: the presets as a list or as a grid of pictures (one choice for every page: 'cfx-preset-view') */
  const PV = 'cfx-preset-view';
  function gridBtn() {
    const S = d => '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
    const b = el('button', 'ctl-pview'); b.type = 'button';
    const sync = () => { const g = root.classList.contains('cs-pgrid'); b.innerHTML = g ? S('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>') : S('<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>');
      b.title = g ? 'Show the presets as a list' : 'Show the presets as pictures'; b.setAttribute('aria-label', b.title); };
    let on = false; try { on = localStorage.getItem(PV) === 'grid'; } catch (e) {}
    root.classList.toggle('cs-pgrid', on); sync();
    b.addEventListener('click', () => { const g = !root.classList.contains('cs-pgrid'); root.classList.toggle('cs-pgrid', g); try { localStorage.setItem(PV, g ? 'grid' : 'list'); } catch (e) {} sync(); });
    return b;
  }
  /* presets: their own tab, first */
  if (opt.presets !== false) {
    const pane = addTab('presets', opt.presetTabName || 'Presets');
    tabBar.insertBefore(tabBar.lastChild, tabBar.firstChild);            // move the tab button to the front
    body.insertBefore(pane, body.firstChild);
    tabIds.pop(); tabIds.unshift('presets');
    /* a plain list straight on the tab: the page's presets, then the viewer's own */
    const builtIn = (opt.presets || []).length > 0;
    const inner = el('div', 'ctl-inner ctl-presets'); pane.appendChild(inner);
    if (builtIn) {
      presetNav = el('span', 'ctl-pnav');                                    // [project] the preset arrows sit at the right of this heading
      const hd = el('div', 'ctl-kline ctl-kline-nav', '<span>Built in</span>'); hd.appendChild(presetNav); inner.appendChild(hd);   // [surface] a heading like Yours
      hd.appendChild(gridBtn());
      presetChips = el('div', 'ctl-plist');
      opt.presets.forEach(p => presetChips.appendChild(presetItem(p.name, p.desc, () => applyPreset(p.name))));
      inner.appendChild(presetChips);
      if (QS && opt.presets.length > 10) {                  // [quiet] the first ten, and View all for the rest
        const more = [...presetChips.children].slice(10); more.forEach(c => { c.hidden = true; });
        const vb = el('div', 'ctl-btns qs-more'), b = el('button', null, 'View all ' + opt.presets.length);
        b.addEventListener('click', () => { const show = more[0].hidden; more.forEach(c => { c.hidden = !show; }); b.textContent = show ? 'Show fewer' : 'View all ' + opt.presets.length; });
        vb.appendChild(b); inner.appendChild(vb);
      }
      inner.appendChild(el('div', 'ctl-kline', 'Yours'));
    }
    userWrap = el('div', 'ctl-plist'); inner.appendChild(userWrap);
    const saveRow = el('div', 'ctl-btns ctl-psave');
    nameField = el('input', 'ctl-field'); nameField.type = 'text'; nameField.placeholder = 'Name this preset';
    nameField.style.cssText = 'margin:0;flex:2';
    const saveBtn = el('button', null, 'Save'); saveBtn.style.flex = '1';
    saveBtn.addEventListener('click', () => {
      const name = (nameField.value || '').trim() || ('Preset ' + (userPresets.length + 1));
      const vals = snapshot(); keep.forEach(k => delete vals[k]);
      const pl = {}; Object.keys(lfos).forEach(k => { if (!keep.has(k) && (lfos[k].on || lfos[k].kev)) pl[k] = JSON.parse(JSON.stringify(lfos[k])); });   // [quiet] 2026-12-16: with its LFOs and kicks
      const i = userPresets.findIndex(u => u.name === name);
      if (i >= 0) { userPresets[i].values = vals; userPresets[i].lfos = pl; } else userPresets.push({ name, values: vals, lfos: pl });
      nameField.value = ''; persist(); renderUser(); activePreset = name; refreshPresetChips();
      if (opt.onUser) opt.onUser('save', name);                                 // [studio]
      if (opt.snapPreset) Promise.resolve(opt.snapPreset()).then(url => { const u = userPresets.find(q => q.name === name); if (u && url) { u.thumb = url; persist(); renderUser(); } }).catch(() => {});   // [project] its picture
    });
    saveRow.append(nameField, saveBtn);
    inner.appendChild(saveRow);
    inner.appendChild(el('div', 'ctl-kline', 'Settings'));            // import, export and copy: every value, LFO, trigger and preset
    inner.appendChild(root.querySelector('.ctl-iorow'));
    renderUser();
  }
  { const io = root.querySelector('.ctl-iorow');                   // no Presets tab: the row goes at the foot of the first tab ([studio] foot: false: nowhere)
    if (io && io.parentNode === root) { const first = opt.foot !== false && body.firstElementChild; if (first) { first.appendChild(el('div', 'ctl-kline', 'Settings')); first.appendChild(io); } else io.remove(); } }

  /* scenes & macros: their own tab, after Presets. The rows are made here; macroFire() and the rest come later */
  if (SC.on && tabIds.length) {
    SC.macros = Array.isArray(saved.macros) ? saved.macros.filter(m => m && m.slot >= 1 && m.slot <= 8 && Array.isArray(m.maps)) : [];
    SC.scenes = Array.isArray(saved.scenes) ? saved.scenes.filter(s => s && s.id && s.values) : [];
    SC.steps = Array.isArray(saved.setlist) ? saved.setlist.filter(s => s && s.id) : [];
    ['__morph', '__slunit', '__slloop'].forEach(k => keep.add(k));    // settings of the tab itself: no preset or scene moves them
    const pane = SC.pane = addTab('__scenes', opt.scenesTabName || 'Scenes & macros');
    const at = panes.presets ? 1 : 0;
    tabBar.insertBefore(tabBar.lastChild, tabBar.children[at]); body.insertBefore(pane, body.children[at]);
    tabIds.pop(); tabIds.splice(at, 0, '__scenes');
    if (opt.scenesHidden === true) { HIDE_TAB.add('__scenes'); pane.dataset.off = '1'; const tb = tabBar.querySelector('.ctl-tab[data-tab="__scenes"]'); if (tb) tb.hidden = true; }   // [project] a project keeps the macros (the left panel)
    const pct = v => Math.round(v * 100) + '%';
    /* macros: eight knobs, shown as they are made */
    const mi = SC.macIn = addGroup(pane, 'Macros', 0, openState['Macros'] !== false);
    SC.macNote = el('div', 'ctl-note', 'A macro is one knob that turns many. Right-click any knob in the panel (on touch, press and hold it) and add it to a macro.');
    mi.appendChild(SC.macNote); SC.macNote.classList.add('ctl-gdesc');
    addInfo(mi.closest('.ctl-group'), SC.macNote.textContent);
    SC.mac = {};
    for (let i = 1; i <= 8; i++) {
      const m = SC.macros.find(x => x.slot === i);
      addRow(mi, { k: '__mac' + i, label: m ? m.name : 'Macro ' + i, min: 0, max: 1, step: .001, value: 0, format: pct });
      SC.mac['__mac' + i] = i;
    }
    const mb = el('div', 'ctl-btns'); SC.newMacBtn = el('button', null, 'New macro'); mb.appendChild(SC.newMacBtn); mi.appendChild(mb);
    /* scenes: a list like Presets, and how long going to one takes */
    const si = SC.scIn = addGroup(pane, 'Scenes', 0, openState['Scenes'] !== false);
    SC.scList = el('div', 'ctl-views'); si.appendChild(SC.scList);
    addInfo(si.closest('.ctl-group'), 'A scene keeps every value and LFO. Set the panel up, then Save scene; click a scene to morph there.');
    addRow(si, { k: '__morph', label: 'Morph time', min: 0, max: 30, step: .1, value: 4, lfo: false,
      format: v => (v ? (v < 10 ? v.toFixed(1) : v.toFixed(0)) + ' s' : 'Cut'),
      tip: 'How long going to a scene takes when you click it or a trigger asks. At 0 it cuts straight there. The setlist sets its own.' });
    const sb = el('div', 'ctl-btns'); SC.saveScBtn = el('button', null, 'Save scene'); sb.appendChild(SC.saveScBtn); si.appendChild(sb);
    /* the setlist: scenes in order, each morphed into and held */
    const li = SC.slIn = addGroup(pane, 'Setlist', 0, openState['Setlist'] !== false);
    SC.slList = el('div', 'ctl-setlist'); li.appendChild(SC.slList);
    addInfo(li.closest('.ctl-group'), 'Save two scenes or more, then add steps: the setlist morphs into each scene in turn and holds it.');
    addRow(li, { k: '__slunit', type: 'chips', label: 'Count in', value: 'bars', lfo: false, options: [['bars', 'Bars'], ['sec', 'Seconds']],
      tip: 'Bars follow the tempo (Tempo & LFOs); seconds do not.' });
    addRow(li, { k: '__slloop', type: 'chips', label: 'Loop', value: 'on', lfo: false, options: [['on', 'On'], ['off', 'Off']] });
    const lb = el('div', 'ctl-btns'); SC.addStepBtn = el('button', null, 'Add step'); SC.playBtn = el('button', 'ctl-slplay', 'Play');
    lb.append(SC.addStepBtn, SC.playBtn); li.appendChild(lb);
    EVENTS.push(['scene', 'A scene is reached']);
    REACTS.push(['scene:next', 'Next step of the setlist', () => slNext()], ['scene:play', 'Play or stop the setlist', () => slToggle()]);
    if (opt.scenesHidden === 'macros') [si, li].forEach(i => { const g = i.closest('.ctl-group'); g.style.display = 'none'; g.dataset.off = '1'; });   // [project] 2026-12-09 the tab holds only the macros (their ranges are this experiment's)
  }
  SC.react0 = REACTS.length;                                 // what follows in REACTS is made from the scenes and views

  /* tempo + LFO group, at the end of the last tab */
  if (opt.lfo !== false && tabIds.length) {
    const pane = panes[opt.lfoTab] || panes[tabIds[tabIds.length - 1]];
    const open = openState['Tempo & LFOs'] === true;
    const inner = addGroup(pane, 'Tempo & LFOs', 1, open);
    placeBuiltIn('lfo', '__lfo', inner, 'Tempo & LFOs', pane);
    addSlider(inner, defs.__tempo);
    tempoGrid = gridOf(inner); moveTempoRows();
    const btns = el('div', 'ctl-btns');
    const tap = el('button', null, 'Tap tempo'), retrig = el('button', null, 'Restart LFOs');
    tap.addEventListener('click', tapTempo);
    retrig.addEventListener('click', () => { beats = 0; for (const k in freePhase) freePhase[k] = 0; });
    btns.append(tap, retrig); inner.appendChild(btns);
    inner.appendChild(el('div', 'ctl-kline', 'Running LFOs and kicks'));
    lfoListEl = el('div', 'ctl-chips ctl-lfo-list'); inner.appendChild(lfoListEl);
    const clear = el('div', 'ctl-btns', '');
    const cb = el('button', null, 'Remove all LFOs and kicks');
    cb.addEventListener('click', () => { lfos = {}; persist(); syncAll(); renderLfoList(); closeEd(); });
    clear.appendChild(cb); inner.appendChild(clear);
    renderLfoList();
    /* triggers: when an event happens in the scene, do something */
    if (REACTS.length) {
      const tin = addGroup(pane, 'Triggers', 0, openState['Triggers'] === true);
      placeBuiltIn('triggers', '__trig', tin, 'Triggers', pane);
      tin.appendChild(el('div', 'ctl-note', 'A trigger does something each time an event happens in the scene. To have an event knock a single knob instead, use Kick in that knob\u2019s LFO editor.'));
      rulesEl = el('div', 'ctl-rules'); tin.appendChild(rulesEl);
      const add = el('div', 'ctl-btns'), ab = el('button', null, 'Add trigger');
      ab.addEventListener('click', () => { rules.push({ ev: EVENTS[0][0], act: REACTS[0][0], every: 1, delay: 0 }); persist(); renderRules(); });
      add.appendChild(ab); tin.appendChild(add);
      renderRules();
    }
  }
  function renderRules() {
    if (!rulesEl) return;
    closeTip();
    rulesEl.innerHTML = '';
    const nth = v => { v = Math.round(v); return v === 1 ? 'each' : v + (v === 2 ? 'nd' : v === 3 ? 'rd' : 'th'); };
    rules.forEach(r => {
      const box = el('div', 'ctl-rule'), g = el('div', 'ctl-knobs'); box.appendChild(g);
      const when = makeSel({ label: 'When', wide: true, opts: EVENTS, get: () => r.ev, set: v => { r.ev = v; persist(); } });
      const act = makeSel({ label: 'Do', wide: true, opts: REACTS.map(a => [a[0], a[1]]), get: () => r.act, set: v => { r.act = v; persist(); } });
      const every = makeKnob({ label: 'Every', min: 1, max: 16, step: 1, get: () => r.every || 1, set: v => { r.every = Math.round(v); persist(); }, fmt: nth });
      const delay = makeKnob({ label: 'Delay', min: 0, max: 4, step: .01, get: () => r.delay || 0, set: v => { r.delay = v; persist(); }, fmt: v => (v ? v.toFixed(2) + ' s' : 'none') });
      g.append(when.cell, when.list, act.cell, act.list, every.cell, delay.cell);
      const x = el('button', 'ctl-rule-x', '\u00d7'); x.title = 'Remove this trigger'; x.setAttribute('aria-label', 'Remove this trigger');
      x.addEventListener('click', () => { rules.splice(rules.indexOf(r), 1); persist(); renderRules(); });
      box.appendChild(x); rulesEl.appendChild(box);
    });
  }

  /* undo, redo and the list of steps, in the header */
  const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
  const UNDO_KEY = MAC ? '\u2318Z' : 'Ctrl+Z', REDO_KEY = MAC ? '\u21e7\u2318Z' : 'Ctrl+Y';
  const undoBtn = root.querySelector('.ctl-undo'), redoBtn = root.querySelector('.ctl-redo'), histBtn = root.querySelector('.ctl-histbtn');
  const histPop = root.querySelector('.ctl-hist-pop'), histList = histPop.querySelector('.ctl-hist');
  histPop.querySelector('.ctl-hist-head span').textContent = UNDO_KEY + ' undo \u00b7 ' + REDO_KEY + ' redo';
  function renderHist() {
    const can = H && hpos > 0, canR = H && hpos < H.length - 1;
    undoBtn.disabled = !can; redoBtn.disabled = !canR;
    undoBtn.title = can ? 'Undo ' + H[hpos].label + ' (' + UNDO_KEY + ')' : 'Nothing to undo';
    redoBtn.title = canR ? 'Redo ' + H[hpos + 1].label + ' (' + REDO_KEY + ')' : 'Nothing to redo';
    if (histPop.hidden || !H) return;
    histList.innerHTML = '';
    H.forEach((h, i) => {
      const b = el('button', 'ctl-hitem' + (i > hpos ? ' ctl-hfuture' : ''), esc(h.label));
      b.title = h.label;
      if (i === hpos) b.setAttribute('aria-current', 'step');
      b.addEventListener('click', () => { if (hTimer) histCommit(); histGo(i); });
      histList.appendChild(b);
    });
    const cur = histList.children[hpos];
    if (cur) histList.scrollTop = cur.offsetTop - histList.clientHeight / 2 + cur.offsetHeight / 2;
  }
  function toggleHist(show) {
    const on = show != null ? show : histPop.hidden;
    if (on) { toggleKeys(false); jsonPop.hidden = true; }
    histPop.hidden = !on; if (!on && CS.histOff) CS.histOff(); histBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
    if (on) { if (hTimer) histCommit(); renderHist(); }
  }
  undoBtn.addEventListener('click', undo); redoBtn.addEventListener('click', redo); histBtn.addEventListener('click', () => toggleHist());
  /* a drag is one step: it is taken when the pointer lets go, wherever the drag happened (a knob, or the picture itself) */
  KA(window, 'pointerdown', () => { hHold = true; }, true);
  const hRelease = () => { if (!hHold) return; hHold = false; if (hTimer) { clearTimeout(hTimer); hTimer = setTimeout(histCommit, 60); } };
  KA(window, 'pointerup', hRelease, true); KA(window, 'pointercancel', hRelease, true);
  setTimeout(() => {                                       // the first step is the page as it opened, once its own start-up has settled
    H = [{ label: 'Opened', state: hState(), preset: activePreset }]; H[0].key = JSON.stringify(H[0].state);
    hpos = 0; hQuiet = performance.now() + 1500; renderHist();
  }, 0);

  /* a tab with a single group opens it, unless the viewer has closed it before */
  Promise.resolve().then(() => {
    Object.keys(panes).forEach(id => {
      const gs = [...panes[id].querySelectorAll(':scope > .ctl-group')];
      if (gs.length === 1 && !(gs[0].__name in openState) && !gs[0].classList.contains('ctl-open')) {
        gs[0].classList.add('ctl-open'); gs[0].querySelector('.ctl-ghead').setAttribute('aria-expanded', 'true');
      }
    });
  });

  /* a reminder of the keys, in the header */
  const keysBtn = root.querySelector('.ctl-keys'), keysPop = root.querySelector('.ctl-keys-pop');
  function buildKeys(){
    const rows = [['H', 'Hide panel'], ['E', 'Expand / collapse'], ['/', 'Search'], ['Esc', 'Close popovers'], [UNDO_KEY, 'Undo'], [REDO_KEY, 'Redo']];
    Object.keys(opt.shortcuts || {}).forEach(key => {
      const v = opt.shortcuts[key];
      rows.push([key === ' ' ? 'Space' : key.toUpperCase(), (v && v.label) || 'Custom']);
    });
    if ((opt.presets || []).length + userPresets.length > 1) rows.push(['\u2191 \u2193', 'Previous / next preset']);
    const own = x => opt.shortcuts && (opt.shortcuts[x] || opt.shortcuts[x.toUpperCase()]);   // [dock]
    if (opt.bar && opt.bar.length) {
      if (SC.on && !own('m')) rows.push(['M', 'Macros']);
      if (opt.bar.some(a => a !== '|' && !a.camera && (a.pad === true || (a.pad !== false && !a.icon && !a.pop))) && !own('p')) rows.push(['P', 'Pads']);
    }
    keysPop.innerHTML = '<div class="ctl-menu"><button class="ctl-mitem" data-m="edit"><span>Edit the panel\u2019s layout</span></button></div>';
    keysFoot.innerHTML = '<dl>' + rows.map(([k, t]) => '<div title="' + esc(t) + '"><dt>' + esc(k) + '</dt><dd>' + esc(t) + '</dd></div>').join('') + '</dl>';
  }
  const keysFoot = root.querySelector('.ctl-keysfoot');
  buildKeys();
  function toggleKeys(show){
    const on = show != null ? show : keysPop.hidden;
    if (on) { buildKeys(); toggleHist(false); jsonPop.hidden = true; }
    keysPop.hidden = !on;
    keysBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
  }
  keysBtn.addEventListener('click', () => toggleKeys());
  keysPop.addEventListener('click', e => {
    const m = e.target.closest && e.target.closest('[data-m]'); if (!m) return;
    toggleKeys(false);
    if (m.dataset.m === 'find') openFind(); else setEditing(true);
  });

  /* one fold toggle for every group in every tab */
  const foldBtn = root.querySelector('.ctl-fold');
  function anyOpen(){ return groups.some(g => g.sec.classList.contains('ctl-open')); }
  /* [surface] the fold button goes round three modes: every group open, every group closed, one open at a time
     (the open group's name in the accent). The mode is kept for every experiment. */
  const FOLD = 'cs-fold-mode', ICON_ONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 8l4 4 4-4M7 17h10"/></svg>';
  const FOLDS = { open: [ICON_EXPAND, 'All groups open'], closed: [ICON_COLLAPSE, 'All groups closed'], one: [ICON_ONE, 'One group open at a time'] };
  let foldMode = (() => { try { return localStorage.getItem(FOLD); } catch (e) { return null; } })();
  if (!FOLDS[foldMode]) foldMode = null;
  function syncFold(){
    const m = foldMode || (anyOpen() ? 'open' : 'closed'), next = { open: 'closed', closed: 'one', one: 'open' }[m];
    foldBtn.innerHTML = FOLDS[m][0] + '<span class="cs-rl">' + { open: 'All open', closed: 'All closed', one: 'One open' }[m] + '</span>';
    foldBtn.setAttribute('aria-label', FOLDS[m][1] + '. Click for: ' + FOLDS[next][1].toLowerCase());
    foldBtn.title = FOLDS[m][1] + ' (E): click for ' + FOLDS[next][1].toLowerCase();
    foldBtn.dataset.mode = m;
    root.classList.toggle('cs-one', m === 'one');
  }
  function oneEach(){                                      // in each tab keep the first open group (else the first group) and close the rest
    const byPane = new Map(); groups.forEach(g => { const k = g.sec.parentElement; if (!byPane.has(k)) byPane.set(k, []); byPane.get(k).push(g); });
    byPane.forEach(gs => { const keep = gs.find(g => g.sec.classList.contains('ctl-open')) || gs[0]; gs.forEach(g => setOpen(g.sec, g.name, g === keep)); });
  }
  foldBtn.addEventListener('click', () => {
    const m = foldMode || (anyOpen() ? 'open' : 'closed');
    foldMode = { open: 'closed', closed: 'one', one: 'open' }[m];
    try { localStorage.setItem(FOLD, foldMode); } catch (e) {}
    if (foldMode === 'closed') groups.forEach(g => setOpen(g.sec, g.name, false));
    else if (foldMode === 'open') groups.forEach(g => setOpen(g.sec, g.name, true));
    else oneEach();
    syncFold();
  });
  CS.oneOpen = () => foldMode === 'one';

  /* the floating bar. opt.bar lists what is on it: { id, label, run, key } for a button, '|' for a divider.
     A status readout (the frame rate, say: api.status) always comes first. */
  let barEl = null, barRow = null, barStatus = null, dockEl = null, padsEl = null, padItems = []; const barBtns = {};
  const dock = Object.assign({ macros: false, pads: false }, saved.dock || {});   // [dock] which parts show over the picture
  function setDock(part, on) {
    dock[part] = !!on; writeStore(); syncDock(); syncBarToggles();
  }
  function syncDock() {
    if (!dockEl) return;
    padsEl.hidden = !dock.pads || !padItems.length;
    if (SC.strip) SC.strip.hidden = !dock.macros;
    Object.keys(floats).forEach(p => { floats[p].el.hidden = floats[p].body.hidden; fitFloat(p); });
    dockEl.hidden = padsEl.hidden && (!SC.strip || SC.strip.hidden);
    placeFloats();
  }
  /* [dock] the pads and the macro knobs are each a block that floats over the picture. A grip on top moves it (it snaps to
     an edge, a corner or the centre line when near), a corner resizes it (the cells rearrange into the columns that fit
     the box drawn, and grow or shrink to fill it), double-clicking the grip puts it back. Saved in dock.lay[part]:
     x: 'l' | 'c' | 'r' | the centre as a share of the width; y: 't' | 'm' | 'b' | a share of the height; cols; scale */
  const floats = {};
  const phoneW = () => document.documentElement.clientWidth < 820;
  const cellOf = part => (part === 'pads' ? (phoneW() ? [72, 72, 8, 8] : [96, 96, 12, 12]) : [58, 84, 8, 4]);   // a cell's width, height, gaps at scale 1
  const layOf = part => ((dock.lay || {})[part] || {});
  const setLay = (part, o) => { dock.lay = Object.assign({}, dock.lay); dock.lay[part] = Object.assign({}, layOf(part), o); };
  function fitFloat(part) {
    const F = floats[part]; if (!F) return;
    const L = layOf(part), n = F.count();
    if (part === 'pads') {
      const def = phoneW() ? Math.min(n, 4) : n <= 6 ? n : n <= 12 ? Math.ceil(n / 2) : 6;
      F.body.style.setProperty('--pad-cols', String(L.cols ? Math.min(L.cols, n) : def));
    } else {
      const [cw, , gx] = cellOf(part), c = L.cols ? Math.min(L.cols, Math.max(n, 1)) : 0;
      F.body.style.width = c ? (c * cw + (c - 1) * gx) + 'px' : '';
    }
    F.body.style.zoom = L.scale && Math.abs(L.scale - 1) > 0.01 ? String(L.scale) : '';
  }
  function placeFloats() {
    if (!dockEl || dockEl.hidden) return;
    const W = dockEl.clientWidth, H = dockEl.clientHeight; if (!W || !H) return;
    const M = 0, MB = phoneW() ? 58 : 2;                       // the block's own padding (16px) is the rest of the margin
    let padTop = null;
    ['pads', 'macros'].forEach(part => {
      const F = floats[part]; if (!F || F.el.hidden) return;
      const L = layOf(part), w = F.el.offsetWidth, h = F.el.offsetHeight;
      const x = L.x == null ? 'c' : L.x, y = L.y == null ? 'b' : L.y;
      let px = x === 'l' ? M : x === 'r' ? W - w - M : x === 'c' ? (W - w) / 2 : x * W - w / 2;
      let py = y === 't' ? M : y === 'b' ? H - h - MB : y === 'm' ? (H - h) / 2 : y * H - h / 2;
      // macros not yet moved sit just above the pads while those are at the bottom
      if (part === 'macros' && L.y == null && L.x == null && padTop != null) py = padTop - h;
      px = Math.max(0, Math.min(W - w, px)); py = Math.max(0, Math.min(H - h - (y === 'b' ? MB : 0), py));
      F.el.style.transform = 'translate(' + Math.round(px) + 'px,' + Math.round(py) + 'px)';
      if (part === 'pads') { const P = layOf('pads'); if ((P.y == null || P.y === 'b') && (P.x == null || P.x === 'c')) padTop = py; }
    });
  }
  /* where a box dropped at (px, py) of size w × h belongs: snapped to an edge or the centre line when near, else free */
  function snapAt(px, py, w, h) {
    const W = dockEl.clientWidth, H = dockEl.clientHeight, S = 28, MB = phoneW() ? 58 : 2;
    const x = px < S ? 'l' : W - (px + w) < S ? 'r' : Math.abs(px + w / 2 - W / 2) < S ? 'c' : (px + w / 2) / W;
    const y = py < S ? 't' : H - (py + h) < MB + S ? 'b' : Math.abs(py + h / 2 - H / 2) < S ? 'm' : (py + h / 2) / H;
    return { x, y };
  }
  function makeFloat(part, body, label, count) {
    const f = el('div', 'ctl-float'); f.dataset.part = part;
    const grip = el('button', 'ctl-fgrip'), size = el('button', 'ctl-fsize');
    grip.setAttribute('aria-label', 'Move ' + label); grip.title = 'Drag to move ' + label.toLowerCase() + '. Double-click to put them back';
    size.setAttribute('aria-label', 'Resize ' + label); size.title = 'Drag to resize ' + label.toLowerCase();
    f.append(grip, body, size);
    dockEl.appendChild(f);
    floats[part] = { el: f, body, count };
    const track = (btn, onMove) => btn.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault(); btn.setPointerCapture(e.pointerId); f.classList.add('ctl-moving');
      const a = dockEl.getBoundingClientRect(), r = f.getBoundingClientRect(), b = body.getBoundingClientRect();
      const st = { x: e.clientX, y: e.clientY, a, r, b };
      const mv = ev => onMove(ev, st);
      const up = () => { btn.removeEventListener('pointermove', mv); btn.removeEventListener('pointerup', up); btn.removeEventListener('pointercancel', up);
        f.classList.remove('ctl-moving'); const q = f.getBoundingClientRect(); setLay(part, snapAt(q.left - a.left, q.top - a.top, q.width, q.height)); placeFloats(); writeStore(); };
      btn.addEventListener('pointermove', mv); btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up);
    });
    track(grip, (ev, st) => {
      const px = st.r.left - st.a.left + ev.clientX - st.x, py = st.r.top - st.a.top + ev.clientY - st.y;
      setLay(part, snapAt(px, py, st.r.width, st.r.height)); placeFloats();
    });
    track(size, (ev, st) => {
      // the box drawn from the cells' top left corner to the pointer: try every column count, keep the one whose cells come out largest
      const W = Math.max(30, ev.clientX - st.b.left), H = Math.max(30, ev.clientY - st.b.top), n = Math.max(1, count());
      const [cw, ch, gx, gy] = cellOf(part);
      let best = null;
      for (let c = 1; c <= n; c++) { const rows = Math.ceil(n / c), k = Math.min(W / (c * cw + (c - 1) * gx), H / (rows * ch + (rows - 1) * gy)); if (!best || k > best.k + 1e-6) best = { c, k }; }
      setLay(part, { cols: best.c, scale: Math.max(0.6, Math.min(1.8, best.k)) }); fitFloat(part);
      // the top left corner stays put while resizing; the block snaps again on release
      const px = st.r.left - st.a.left, py = st.r.top - st.a.top, w = f.offsetWidth, h = f.offsetHeight;
      setLay(part, { x: (px + w / 2) / dockEl.clientWidth, y: (py + h / 2) / dockEl.clientHeight }); placeFloats();
    });
    grip.addEventListener('dblclick', () => { dock.lay = Object.assign({}, dock.lay); delete dock.lay[part]; fitFloat(part); placeFloats(); writeStore(); });
    if (window.ResizeObserver) new ResizeObserver(() => placeFloats()).observe(f);
    fitFloat(part);
    return f;
  }
  const BAR_ICONS = { pause: ICON_PAUSE, play: ICON_PLAY, record: ICON_RECORD };
  const barToggles = [];                                      // items with on(): lit while on, checked every tick
  const iconOf = x => (x && x.indexOf('<svg') === 0 ? x : BAR_ICONS[String(x || '').toLowerCase()]);
  if ((opt.bar && opt.bar.length) || opt.camera) {
    barEl = el('div', 'ctl-bar'); barEl.setAttribute('role', 'toolbar'); barEl.setAttribute('aria-label', opt.barLabel || 'Scene actions');
    /* the readout first; with opt.statusGroup it opens that group of the panel beside the bar */
    /* one row that never wraps: when it is wider than the window it scrolls sideways (the macro strip sits above it) */
    barRow = el('div', 'ctl-brow'); barEl.appendChild(barRow);
    barRow.addEventListener('wheel', e => {                    // a mouse wheel or a vertical swipe scrolls the row sideways
      if (barRow.scrollWidth <= barRow.clientWidth + 1 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      barRow.scrollLeft += e.deltaY; e.preventDefault();
    }, { passive: false });
    barStatus = el(opt.statusGroup ? 'button' : 'span', 'ctl-bar-status', '\u2013'); barRow.appendChild(barStatus);
    if (opt.statusGroup) { barStatus.title = opt.statusGroup; barStatus.setAttribute('aria-haspopup', 'dialog'); barStatus.setAttribute('aria-expanded', 'false'); }
    /* [project] the tempo, on the bar only: drag sideways to change it, click to type it */
    if (opt.lfo !== false) {
      const tb = el('button', 'ctl-bar-status ctl-bar-tempo'); tb.title = 'Tempo: drag sideways, or click to type'; barRow.appendChild(tb);
      const show = () => { const t = Math.round(values.__tempo || 0) + ' BPM'; if (tb.firstChild && tb.firstChild.nodeType === 3 && tb.textContent === t) return; if (!tb.querySelector('input')) tb.textContent = t; };
      const put = v => { v = Math.max(20, Math.min(300, Math.round(+v))); if (isFinite(v) && v !== values.__tempo) api.set('__tempo', v); show(); };
      let d0 = null, moved = false;
      tb.addEventListener('pointerdown', e => { if (tb.querySelector('input')) return; d0 = [e.clientX, values.__tempo || 120]; moved = false; tb.setPointerCapture(e.pointerId); });
      tb.addEventListener('pointermove', e => { if (!d0) return; const dx = e.clientX - d0[0]; if (Math.abs(dx) > 3) moved = true; if (moved) put(d0[1] + dx / 3); });
      tb.addEventListener('pointerup', () => {
        const was = d0; d0 = null; if (!was || moved) return;
        const i = el('input'); i.type = 'number'; i.min = 20; i.max = 300; i.value = Math.round(values.__tempo || 120); i.className = 'ctl-tempo-in';
        tb.textContent = ''; tb.appendChild(i); i.focus(); i.select();
        const done = ok => { if (!i.isConnected) return; const v = i.value; i.remove(); if (ok) put(v); show(); };
        i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
        i.addEventListener('blur', () => done(true));
      });
      show(); KI.push(setInterval(show, 300));
    }
    /* [dock] previous / next preset, as the arrow keys; shown while there are two or more presets */
    presetArrows = [[-1, 'Previous preset', '<path d="M14.5 6 8.5 12l6 6"/>'], [1, 'Next preset', '<path d="M9.5 6l6 6-6 6"/>']].map(([d, label, path]) => {
      const b = el('button', 'ctl-bicon ctl-bpreset', '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>');
      b.setAttribute('aria-label', label); b.title = label + (d < 0 ? ' (\u2191)' : ' (\u2193)'); b.dataset.set = 'main';
      b.addEventListener('click', () => stepPreset(d));
      if (presetNav) presetNav.appendChild(b); return b;
    });
    syncPresetArrows();
    const camItems = opt.camera ? (opt.bar || []).filter(a => a !== '|' && a.camera) : [];
    /* [dock] words become pads (shown over the picture, bottom centre, by the bar's Pads switch); icons stay on the bar.
       pad: true / false on an item forces it either way */
    const isPad = a => a !== '|' && (a.pad === true || (a.pad !== false && !iconOf(a.icon) && !a.pop));
    const all = (opt.bar || []).filter(a => !camItems.includes(a));
    padItems = all.filter(isPad);
    const mainItems = all.filter(a => !isPad(a)).filter((a, i, arr) => a !== '|' || (i > 0 && i < arr.length - 1 && arr[i - 1] !== '|'));
    const addBtn = (a, set) => {
      const ic = iconOf(a.icon), b = el('button', ic ? 'ctl-bicon' : null, ic || esc(a.label));
      b.dataset.set = set;
      if (ic) { b.setAttribute('aria-label', a.label); b.title = a.label + (a.key ? ' (' + a.key + ')' : ''); b.dataset.icon = a.icon; }
      else if (a.key) b.title = a.key;
      b.addEventListener('click', () => {
        if (a.pop) { const w = barGroupOf({ group: a.pop }); if (qpop && !qpop.hidden && qBtn === b) qClose(); else if (w) qOpen(w, b); return; }   // opens a group of the panel by the bar
        histHint(a.label); a.run(api); syncBarToggles();
      });
      if (a.pop) b.setAttribute('aria-haspopup', 'dialog');
      if (typeof a.on === 'function') { b.classList.add('ctl-btog'); barToggles.push([b, a]); }
      if (set === 'main') b.addEventListener('contextmenu', e => {   // right-click: that action's own controls, by the bar
        const gid = barGroupOf(a); if (!gid) return;
        e.preventDefault(); if (qpop && !qpop.hidden && qBtn === b) qClose(); else qOpen(gid, b);
      });
      if (a.id) barBtns[a.id] = b;
      barRow.appendChild(b);
      return b;
    };
    const div = set => { const i = el('i'); i.dataset.set = set; barRow.appendChild(i); };
    if (mainItems.length) { div('main'); mainItems.forEach(a => (a === '|' ? div('main') : addBtn(a, 'main'))); }
    /* [dock] Macros and Pads: each shows its part of the dock over the picture */
    dockEl = el('div', 'ctl-dock'); dockEl.setAttribute('aria-label', 'Macros and pads');
    padsEl = el('div', 'ctl-pads'); padsEl.setAttribute('role', 'group'); padsEl.setAttribute('aria-label', 'Pads');
    padItems.forEach(a => {
      const b = el('button', 'ctl-pad', '<span>' + esc(a.label) + '</span>' + (a.key ? '<small>' + esc(a.key) + '</small>' : ''));
      if (a.key) b.title = a.label + ' (' + a.key + ')';
      b.addEventListener('click', () => {
        histHint(a.label); a.run(api); syncBarToggles();
        b.classList.remove('ctl-hit'); void b.offsetWidth; b.classList.add('ctl-hit');
      });
      if (typeof a.on === 'function') { b.classList.add('ctl-btog'); barToggles.push([b, a]); }
      b.addEventListener('contextmenu', e => {
        const gid = barGroupOf(a); if (!gid) return;
        e.preventDefault(); if (qpop && !qpop.hidden && qBtn === b) qClose(); else qOpen(gid, b);
      });
      if (a.id) barBtns[a.id] = b;
      padsEl.appendChild(b);
    });
    makeFloat('pads', padsEl, 'Pads', () => padItems.length);
    const dockBtn = (label, part, key) => {
      const b = el('button', 'ctl-btog ctl-bdock', esc(label)); b.dataset.set = 'main'; b.title = label + ' (' + key + ')';
      const on = () => !!dock[part];
      b.addEventListener('click', () => setDock(part, !dock[part]));
      barToggles.push([b, { on }]); barRow.appendChild(b);
      return b;
    };
    if (SC.on || padItems.length) div('main');
    if (SC.on) dockBtn('Macros', 'macros', 'M');
    if (padItems.length) dockBtn('Pads', 'pads', 'P');
    if (!barRow.querySelector('[data-set="main"]:not(i)')) barEl.classList.add('ctl-bar-empty');
    if (opt.camera) {                                        // camera mode's bar: save the view where it is, the page's camera things, done
      div('cam');
      const t = el('span', 'ctl-bar-title', 'Camera'); t.dataset.set = 'cam'; barRow.appendChild(t);
      addBtn({ label: 'Save view', run: () => saveView(), key: 'S' }, 'cam');
      if (camItems.length) { div('cam'); camItems.forEach(a => addBtn(a, 'cam')); }
      div('cam');
      addBtn({ label: 'Done', run: () => setCamera(false) }, 'cam').classList.add('ctl-bar-done');
    }
    ['pointerdown', 'touchstart', 'touchmove', 'wheel'].forEach(ev => barEl.addEventListener(ev, e => e.stopPropagation(), { passive: true }));
    ['pointerdown', 'touchstart', 'touchmove', 'wheel'].forEach(ev => dockEl.addEventListener(ev, e => e.stopPropagation(), { passive: true }));
    (KE.push(barEl), (opt.mount || document.body).appendChild(barEl));
    (KE.push(dockEl), (opt.mount || document.body).appendChild(dockEl));
    /* the dock is centred in what the side panel leaves of the window; the bar sits top left */
    const place = () => { const v = (document.documentElement.clientWidth >= 820 ? (root.classList.contains('ctl-hidden') ? 0 : root.offsetWidth) + ((r => r && getComputedStyle(r).position === 'absolute' ? r.offsetWidth : 0)(root.querySelector('.cs-rail'))) : 0) + 'px';   /* [dock] the panel and its rail sit at the right edge */ barEl.style.setProperty('--ctl-bar-inset', v); dockEl.style.setProperty('--ctl-bar-inset', v); };   // [surface] the rail and the margin too
    new MutationObserver(() => { place(); setTimeout(place, 260); }).observe(root, { attributes: true, attributeFilter: ['class'] });
    KA(window, 'resize', () => { place(); Object.keys(floats).forEach(fitFloat); placeFloats(); }); place();
    if (window.ResizeObserver) new ResizeObserver(() => placeFloats()).observe(dockEl);
  }
  if (opt.actions && opt.actions.length) {
    const bar = el('div', 'ctl-toolbar');
    opt.actions.forEach(a => { const b = el('button', null, esc(a.label)); b.addEventListener('click', () => a.onClick(api)); bar.appendChild(b); });
    root.insertBefore(bar, tabBar);                 // right at the top, above the tabs
  }

  /* ------------------------------------------------------ show/hide ---- */
  function setHidden(h) { root.classList.toggle('ctl-hidden', h); fab.classList.toggle('ctl-on', h); if (h) { closeTip(); closeEd(); } }
  function toggle() { setHidden(!root.classList.contains('ctl-hidden')); }
  root.querySelector('.ctl-hide').addEventListener('click', toggle);
  root.querySelector('.ctl-grip').addEventListener('click', toggle);
  root.querySelector('.ctl-grip').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  fab.addEventListener('click', toggle);
  ['pointerdown', 'touchstart', 'touchmove'].forEach(ev => {
    root.addEventListener(ev, e => e.stopPropagation(), { passive: true });
    fab.addEventListener(ev, e => e.stopPropagation(), { passive: true });
  });
  /* keyboard: H hides, E folds, Escape closes a popover, plus opt.shortcuts */
  KA(window, 'keydown', e => {
    if (opt.keys === false) return;                          // [studio] a second panel on the page leaves the keys to the first
    const t = e.target;
    if (t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'range'))) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey) {
      const z = e.key.toLowerCase();
      if (z === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (z === 'y' && e.ctrlKey) { e.preventDefault(); redo(); return; }
      if (z === 'k' && !e.shiftKey) { e.preventDefault(); openFind(); return; }
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape' && editEscape()) return;
    if (e.key === 'Escape') { if (!histPop.hidden) { toggleHist(false); return; } if (!jsonPop.hidden) { jsonPop.hidden = true; return; } if (!keysPop.hidden) { toggleKeys(false); return; } if (!cmenu.hidden) closeCmenu(); else if (macOpen) closeMacEd(); else if (openTip || openEd) { closeTip(); closeEd(); } else if (findIn.value || document.activeElement === findIn) closeFind(); else if (editing) setEditing(false); else if (camOn) setCamera(false); else toggle(); return; }
    if (e.key === '?') { toggleKeys(); return; }
    if (e.key === '/') { e.preventDefault(); openFind(); return; }
    const k = e.key.toLowerCase();
    if (k === (opt.hotkey || 'h')) { toggle(); return; }
    if (k === 'e') { foldBtn.click(); return; }
    const entry = opt.shortcuts && (opt.shortcuts[k] || opt.shortcuts[e.key] || (e.code === 'Space' ? opt.shortcuts[' '] : null));
    const fn = typeof entry === 'function' ? entry : (entry && entry.run);
    if (fn) { e.preventDefault(); histHint(entry && entry.label); fn(api); return; }
    if (dockEl && k === 'm' && SC.on) { setDock('macros', !dock.macros); return; }     // [dock] the page's own keys come first
    if (dockEl && k === 'p' && padItems.length) { setDock('pads', !dock.pads); return; }
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !(t && t.closest && t.closest('[role=slider],[tabindex],select,input'))) {   // not while a knob or a scrub bar has the keys
      if (stepPreset(e.key === 'ArrowDown' ? 1 : -1)) e.preventDefault();
    }
  });

  /* ---------------------------------------------------- layout model --- */
  /* What the panel shows is a model that edit mode can rearrange: tabs hold groups, groups hold items. An item is what one
     row of the spec made: a knob or a selector (its cell, tip, list and LFO editor), a section band, a note, buttons,
     swatches, a text field or a custom block. Its id stays put while the spec does: the row's key, or its group and text.
     Anything the page adds beside a row later travels with the row that follows it. */
  function slug(x) { return String(x).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x'; }
  function normLayout(l) {
    if (!l || typeof l !== 'object') return null;
    const o = Object.assign({ v: 1 }, l);
    ['names', 'options', 'notes', 'newGroups', 'newSubs'].forEach(k => { if (!o[k] || typeof o[k] !== 'object' || Array.isArray(o[k])) o[k] = {}; });
    ['dropped', 'droppedGroups'].forEach(k => { if (!Array.isArray(o[k])) o[k] = []; });
    return o;
  }
  function regGroup(gid, sec, name, tab, extra) {
    const g = Object.assign({ gid, sec, inner: sec.querySelector('.ctl-inner'), head: sec.querySelector('.ctl-ghead'), name, tab, home: tab, key: name }, extra || {});
    G[gid] = g; gOrder.push(gid); sec.dataset.gid = gid;
    return g;
  }
  function placeBuiltIn(which, gid, inner, name, pane) {
    const sec = inner.closest('.ctl-group'), ph = builtInAt[which];
    let tab = pane.dataset.tab;
    if (ph) { tab = ph.closest('.ctl-pane').dataset.tab; ph.replaceWith(sec); }
    regGroup(gid, sec, name, tab, { fixed: true });
  }
  function nodesIn(inner) {
    const s = new Set();
    for (const c of inner.children) { s.add(c); if (c.classList.contains('ctl-knobs')) for (const d of c.children) s.add(d); }
    return s;
  }
  function claim(inner, was, rid, def, gid) {
    const now = [];
    for (const c of inner.children) {
      if (c.classList.contains('ctl-knobs')) { for (const d of c.children) if (!was.has(d)) now.push(d); }
      else if (!was.has(c)) now.push(c);
    }
    if (!now.length) return;
    while (I[rid]) rid += '_';
    regItem(rid, def, now, gid);
  }
  function ridOf(r, gid, ri) {
    if (r.k) return r.k;
    if (r.colors && r.colors.length) return 'c:' + r.colors[0].k;
    if (r.type === 'sub') return 's:' + gid + '/' + slug(r.text);
    if (r.type === 'note') return 'n:' + gid + '/' + ri;
    if (r.type === 'button' || r.type === 'buttons') return 'b:' + gid + '/' + slug((r.buttons || [r]).map(b => b.label).join(' '));
    return 'x:' + gid + '/' + ri;
  }
  function typeOf(def) {
    if (def.type === 'sub' || def.type === 'note' || def.type === 'custom' || def.type === 'text') return def.type;
    if (def.type === 'button' || def.type === 'buttons') return 'buttons';
    if (def.type === 'chips' || def.options) return 'chips';
    if (def.type === 'color' || def.colors) return 'color';
    return 'slider';
  }
  function regItem(rid, def, nodes, gid, extra) {
    const main = nodes.find(n => n.classList && n.classList.contains('ctl-krow')) || nodes[0];
    const type = typeOf(def), grid = main.classList.contains('ctl-krow');
    const it = Object.assign({ rid, def, type, nodes, main, grid, cell: grid ? main.firstElementChild : main, home: gid, gid, pre: [], post: [],
      label: type === 'sub' || type === 'note' ? String(def.text || '') : String(def.label || def.k || '') }, extra || {});
    if (type === 'color') {
      const spans = main.querySelectorAll('.ctl-swatch span'), inps = main.querySelectorAll('.ctl-swatch input');
      it.sw = (def.colors || [def]).map((c, i) => ({ k: c.k, label: String(c.label || c.k), span: spans[i], inp: inps[i] }));
    }
    main.dataset.rid = rid;
    nodes.forEach(n => owned.set(n, it));
    I[rid] = it; iOrder.push(rid);
    return it;
  }

  let curM = null, editing = false, ORIG_M = null, ORIG_SHAPE = '';
  const LL = () => layout || (layout = normLayout({}));
  const tabBtnOf = t => [...tabBar.children].find(b => b.dataset.tab === t);
  function nmL(L, key, d) { const v = L && L.names[key]; return v != null && String(v).trim() !== '' ? String(v) : d; }
  function tabName(t, L) { return nmL(L === undefined ? layout : L, 't:' + t, ORIG.names['t:' + t] || t); }
  function gName(gid, L) { return nmL(L === undefined ? layout : L, 'g:' + gid, G[gid].name); }
  function iName(rid, L) { return nmL(L === undefined ? layout : L, rid, I[rid].label); }
  function swName(sw, L) { return nmL(L === undefined ? layout : L, sw.k, sw.label); }
  function optName(k, i, L) {
    L = L === undefined ? layout : L;
    const r = rows[k], v = String(r.opts[i][0]), o = L && L.options[k];
    return o && o[v] != null && String(o[v]).trim() !== '' ? String(o[v]) : r.optNames[i];
  }
  const noteOf = key => (layout && layout.notes[key]) || '';

  /* where everything goes: the layout's own order, then whatever it does not mention (new in the spec) where the spec has it */
  function resolve(L) {
    L = L || normLayout({});
    const base = L.order || ORIG_M, M = { tabs: [], groups: {}, items: {} }, seenG = new Set(), seenI = new Set();
    const dropG = new Set(L.droppedGroups), dropI = new Set(L.dropped);
    const gOk = gid => G[gid] && !dropG.has(gid) && (!G[gid].isNew || L.newGroups[gid]);
    const iOk = rid => I[rid] && !dropI.has(rid) && (!I[rid].isNew || L.newSubs[rid]);
    (base.tabs || []).concat(ORIG.tabs).forEach(t => { if (ORIG.tabs.includes(t) && !M.tabs.includes(t)) M.tabs.push(t); });
    M.tabs.forEach(t => {
      M.groups[t] = [];
      ((base.groups || {})[t] || []).forEach(gid => { if (gOk(gid) && !seenG.has(gid)) { seenG.add(gid); M.groups[t].push(gid); } });
    });
    gOrder.forEach(gid => {
      if (!gOk(gid) || seenG.has(gid)) return;
      seenG.add(gid);
      const t = G[gid].isNew ? L.newGroups[gid].tab : G[gid].home;
      (M.groups[t] || M.groups[M.tabs[0]] || []).push(gid);
    });
    const all = M.tabs.reduce((a, t) => a.concat(M.groups[t]), []);
    all.forEach(gid => { M.items[gid] = []; });
    all.forEach(gid => {
      if (G[gid].fixed) return;
      ((base.items || {})[gid] || []).forEach(rid => { if (iOk(rid) && !seenI.has(rid)) { seenI.add(rid); M.items[gid].push(rid); } });
    });
    iOrder.forEach(rid => {
      if (!iOk(rid) || seenI.has(rid)) return;
      seenI.add(rid);
      let gid = I[rid].isNew ? L.newSubs[rid].gid : I[rid].home;
      if (!M.items[gid] || G[gid].fixed) {
        const homeTab = G[I[rid].home] && G[I[rid].home].home;
        gid = all.find(g => !G[g].fixed && G[g].tab === homeTab) || all.find(g => !G[g].fixed);
      }
      if (gid) M.items[gid].push(rid);
    });
    return M;
  }
  function syncNew() {
    if (!layout) return;
    for (const gid in layout.newGroups) if (!G[gid]) {
      const t = layout.newGroups[gid].tab, pane = panes[t] || panes[ORIG.tabs[0]];
      const inner = addGroup(pane, gid, 0, true);
      regGroup(gid, inner.closest('.ctl-group'), 'New group', t, { isNew: true, key: gid });
    }
    for (const rid in layout.newSubs) if (!I[rid]) regItem(rid, { type: 'sub', text: 'New section' }, [el('div', 'ctl-kline', 'New section')], layout.newSubs[rid].gid, { isNew: true });
  }
  /* what the page put in a group by itself is kept with the row that follows it */
  function adopt() {
    gOrder.forEach(gid => {
      const g = G[gid];
      if (g.fixed || !g.sec.isConnected) return;
      let pend = [], last = null;
      const visit = n => {
        if (n.classList && n.classList.contains('ctl-eadd')) return;
        const it = owned.get(n);
        if (it) { pend.forEach(p => { fOwner.set(p, it); it.pre.push(p); }); pend = []; last = it; return; }
        if (!fOwner.has(n)) pend.push(n);
      };
      for (const c of g.inner.children) { if (c.classList.contains('ctl-knobs')) [...c.children].forEach(visit); else visit(c); }
      pend.forEach(p => { if (last) { fOwner.set(p, last); last.post.push(p); } else { fOwner.set(p, g); (g.stray || (g.stray = [])).push(p); } });
    });
  }
  function applyLayout() {
    syncNew(); closeTip(); closeEd(); adopt();
    const M = curM = resolve(layout), top = scrollBox.scrollTop;
    M.tabs.forEach(t => { const b = tabBtnOf(t); if (b) tabBar.appendChild(b); body.appendChild(panes[t]); });
    ['__scenes', 'presets'].forEach(t => { if (panes[t]) { tabBar.insertBefore(tabBtnOf(t), tabBar.firstChild); body.insertBefore(panes[t], body.firstChild); } });
    tabIds.length = 0; ['presets', '__scenes'].forEach(t => { if (panes[t]) tabIds.push(t); }); M.tabs.forEach(t => tabIds.push(t));
    const shown = new Set(); groups.length = 0;
    M.tabs.forEach(t => M.groups[t].forEach(gid => {
      const g = G[gid]; panes[t].appendChild(g.sec); g.tab = t; shown.add(gid);
      groups.push({ sec: g.sec, name: g.key, tab: t });
    }));
    gOrder.forEach(gid => { if (!shown.has(gid)) G[gid].sec.remove(); });
    const placed = new Set();
    shown.forEach(gid => {
      const g = G[gid]; if (g.fixed) return;
      g.inner.replaceChildren();
      M.items[gid].forEach(rid => {
        const it = I[rid], box = it.grid ? gridOf(g.inner) : g.inner;
        it.gid = gid; placed.add(rid);
        it.pre.concat(it.nodes, it.post).forEach(n => box.appendChild(n));
      });
      (g.stray || []).forEach(n => g.inner.appendChild(n));
      if (editing) g.inner.appendChild(eaddOf(gid));
    });
    iOrder.forEach(rid => { if (!placed.has(rid)) { const it = I[rid]; it.pre.concat(it.nodes, it.post).forEach(n => n.remove()); } });
    moveTempoRows();
    applyNames(); syncFold(); applyWhen();
    scrollBox.scrollTop = top;
    if (!findEl.hidden) runFind();
  }
  /* [quiet] a page's own rows marked into: 'tempo' (e.g. Speed) sit under Tempo in Tempo & LFOs, whatever the layout does */
  var tempoGrid = tempoGrid || null;   // (var: the Tempo group is made before this line runs)
  function moveTempoRows() {
    if (!tempoGrid) return;
    Object.keys(rows).forEach(k => { const r = rows[k]; if (!r.def || r.def.into !== 'tempo' || !r.row || !r.row.isConnected) return;
      const tip = r.row.nextElementSibling && r.row.nextElementSibling.classList.contains('ctl-tip') ? r.row.nextElementSibling : null;
      tempoGrid.appendChild(r.row); if (tip) tempoGrid.appendChild(tip); });
  }
  function applyNames() {
    ORIG.tabs.forEach(t => { const b = tabBtnOf(t); if (b) { b.textContent = tabName(t); b.classList.toggle('ctl-hasnote', !!noteOf('t:' + t)); } });
    gOrder.forEach(gid => {
      const g = G[gid];
      g.sec.querySelector('.ctl-gname').textContent = gName(gid);
      g.head.classList.toggle('ctl-hasnote', !!noteOf('g:' + gid));
      if (!g.fixed && curM && curM.items[gid]) { const n = curM.items[gid].filter(r => I[r].type === 'slider').length; g.sec.querySelector('.ctl-count').textContent = n || ''; }
    });
    iOrder.forEach(rid => {
      const it = I[rid], name = iName(rid);
      if (it.type === 'slider' || it.type === 'chips') {
        const lb = it.cell.querySelector('.ctl-klbl'); if (lb) { lb.title = name; if (lb.firstElementChild) lb.firstElementChild.textContent = name; }
        const inp = it.cell.querySelector('.ctl-knob input'); if (inp) inp.setAttribute('aria-label', name);
        if (it.type === 'chips') {
          const r = rows[it.def.k];
          r.opts.forEach((p, i) => {
            p[1] = optName(it.def.k, i);
            const b = r.wrap.children[i];
            if (b) { if (p[2]) { b.title = p[1]; b.setAttribute('aria-label', p[1]); } else b.textContent = p[1]; }
          });
          r.paint();
        }
      } else if (it.type === 'sub') it.main.textContent = name;
      else if (it.type === 'text') { const lb = it.main.querySelector('.ctl-lbl'); if (lb && lb.firstChild && lb.firstChild.nodeType === 3) lb.firstChild.nodeValue = name; }
      else if (it.type === 'color') it.sw.forEach(sw => { const n = swName(sw); if (sw.span) sw.span.textContent = n; if (sw.inp) sw.inp.setAttribute('aria-label', n); });
      it.cell.classList.toggle('ctl-hasnote', !!noteOf('r:' + rid));
    });
  }
  /* the layout, said in names and keys only: when the page's own spec says the same, the layout is in the code */
  function sigOf(rid, L) {
    const it = I[rid], d = it.def;
    if (it.type === 'sub') return 'sub:' + iName(rid, L);
    if (it.type === 'note') return 'note:' + d.text;
    if (it.type === 'buttons') return 'buttons:' + (d.buttons || [d]).map(b => b.label).join('|');
    if (it.type === 'custom') return 'custom';
    if (it.type === 'color') return 'color:' + it.sw.map(sw => sw.k + '=' + swName(sw, L)).join('|');
    return d.k + '=' + iName(rid, L) + (it.type === 'chips' ? '[' + rows[d.k].opts.map((p, i) => optName(d.k, i, L)).join('|') + ']' : '');
  }
  function shapeOf(L) {
    const m = resolve(L);
    return JSON.stringify(m.tabs.map(t => [tabName(t, L), m.groups[t].map(gid => [gName(gid, L), G[gid].fixed ? gid : m.items[gid].map(rid => sigOf(rid, L))])]));
  }
  function saveLayout() { if (layout) { layout.base = ORIG_SHAPE; layout.result = shapeOf(layout); } writeStore(); }
  function useLayout(l) { layout = normLayout(l); closeEpop(); saveLayout(); applyLayout(); }
  function startLayout() {
    ORIG_M = { tabs: ORIG.tabs.slice(), groups: {}, items: {} };
    ORIG.tabs.forEach(t => { ORIG_M.groups[t] = [...panes[t].children].map(c => c.dataset && c.dataset.gid).filter(Boolean); });
    gOrder.forEach(gid => { ORIG_M.items[gid] = G[gid].fixed ? [] : iOrder.filter(r => I[r].home === gid); });
    ORIG_SHAPE = shapeOf(null);
    if (layout && layout.base && layout.base !== ORIG_SHAPE && layout.result === ORIG_SHAPE) {   // the spec was rewritten to match
      layout = null; writeStore(); setTimeout(() => flash('The layout is in the page now'), 600);
    }
    applyLayout();
  }

  /* ---------------------------------------------------------- search --- */
  /* / or Cmd+K. While the field holds words, the tabs give way to every tab's groups at once, each headed Tab > Group, with
     only the controls that match shown. A control matches when every word is in its name, key, tip, option names, section
     or group. The controls stay live. Escape, or the x, brings the tabs back. */
  const findEl = root.querySelector('.ctl-find'), findIn = findEl.querySelector('input'), findCount = findEl.querySelector('.ctl-fcount');
  let findScroll = 0;
  const COUNTED = { slider: 1, chips: 1, color: 1, text: 1 };
  function norm(x) { return String(x == null ? '' : x).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function openFind() {
    if (CS.find) CS.find(true);                              // [surface] search is a section of the rail
    if (editing) setEditing(false);
    if (root.classList.contains('ctl-hidden')) setHidden(false);
    toggleKeys(false); toggleHist(false); jsonPop.hidden = true;
    if (findEl.hidden) { findEl.hidden = false; findBtn.setAttribute('aria-expanded', 'true'); findScroll = scrollBox.scrollTop; }
    if (!findIn.value) findScroll = scrollBox.scrollTop;                    // [surface] the field is always there
    findIn.focus(); findIn.select(); runFind();
  }
  const findBtn = root.querySelector('.ctl-findbtn');
  findBtn.addEventListener('click', () => openFind());   // [surface]
  function closeFind() {
    if (findEl.hidden || (!findIn.value && document.activeElement !== findIn)) return;   // [surface] closing = clearing; the field stays
    findBtn.setAttribute('aria-expanded', 'false'); findIn.value = ''; runFind();
    if (document.activeElement === findIn) findIn.blur();
    scrollBox.scrollTop = findScroll;
    if (CS.find) CS.find(false);                             // [surface]
  }
  function hayOf(it) {
    const d = it.def, parts = [iName(it.rid), it.label, d.k, d.tip];
    if (it.type === 'chips') rows[d.k].opts.forEach((p, i) => parts.push(p[1], rows[d.k].optNames[i]));
    if (it.type === 'color') { it.sw.forEach(sw => parts.push(swName(sw), sw.label, sw.k)); parts.push('colour color colours colors'); }   // [surface]
    if (it.type === 'buttons' || it.type === 'custom') parts.push(it.main.textContent);
    return norm(parts.filter(Boolean).join(' '));
  }
  function markItem(it, miss) { it.pre.concat([it.main], it.post).forEach(n => { if (n.classList) n.classList.toggle('ctl-smiss', miss); }); }
  function runFind() {
    const toks = norm(findIn.value).trim().split(/\s+/).filter(Boolean), on = !findEl.hidden && toks.length > 0;
    root.classList.toggle('ctl-searching', on);
    body.querySelectorAll('.ctl-smiss').forEach(n => n.classList.remove('ctl-smiss'));
    gOrder.forEach(gid => { G[gid].sec.querySelector('.ctl-gtab').textContent = on ? tabName(G[gid].tab) + ' › ' : ''; });   // Tab > Group, while searching
    if (!on) { findCount.textContent = ''; applyWhen(); return; }
    closeTip(); closeEd();
    const M = curM, ok = x => toks.every(t => x.includes(t));
    let n = 0;
    M.tabs.filter(t => !HIDE_TAB.has(t)).forEach(t => M.groups[t].forEach(gid => {
      const g = G[gid], gn = norm(gName(gid));
      let any = false;
      if (g.fixed) {
        const nodes = [];
        for (const c of g.inner.children) { if (c.classList.contains('ctl-knobs')) { for (const d of c.children) if (d.classList.contains('ctl-krow')) nodes.push(d); } else nodes.push(c); }
        nodes.forEach(nd => { const m = ok(gn + ' ' + norm(nd.textContent)); nd.classList.toggle('ctl-smiss', !m); if (m) { any = true; if (nd.classList.contains('ctl-krow')) n++; } });
      } else {
        let sec = '', band = null; const bands = [];
        M.items[gid].forEach(rid => {
          const it = I[rid];
          if (it.type === 'sub') { band = { it, any: false }; bands.push(band); sec = norm(iName(rid)); return; }
          const m = ok(gn + ' ' + sec + ' ' + (it.type === 'note' ? '' : hayOf(it)));
          markItem(it, !m);
          if (m) { any = true; if (band) band.any = true; if (COUNTED[it.type] && it.main.style.display !== 'none') n++; }
        });
        bands.forEach(b => markItem(b.it, !b.any));
      }
      g.sec.classList.toggle('ctl-smiss', !any);
    }));
    findCount.textContent = n ? n + (n === 1 ? ' control' : ' controls') : 'Nothing matches';
    applyWhen();                                             // [surface] inactive controls show (dimmed) while searching
    scrollBox.scrollTop = 0;
  }
  findIn.addEventListener('input', runFind);
  findIn.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); return; }
    if (e.key === 'Enter' || e.key === 'ArrowDown') {          // into the first control that matches
      const f = [...body.querySelectorAll('.ctl-knob input[type=range], .ctl-field')].find(x => x.getClientRects().length && !x.closest('.ctl-smiss'));
      if (f) { e.preventDefault(); f.focus(); }
    }
  });
  findEl.querySelector('.ctl-fx').addEventListener('click', closeFind);

  /* ------------------------------------------------------- edit mode --- */
  /* Drag a tab, a group (by its header) or a control to move it; a control can go to another group or, held over a tab, to
     another tab. Click one to rename it, rename a selector's options, or leave a note for Claude. What you change is laid out
     at once and kept in this browser; Export saves it, with the changes in words and the notes, for Claude to write into the
     page's spec. Nothing here changes a value, and none of it is a step in the history. */
  const estrip = root.querySelector('.ctl-estrip'), epop = root.querySelector('.ctl-epop'), dropEl = root.querySelector('.ctl-drop');
  const eadds = {};
  let press = null, drag = null, epFor = null;
  const FOR_CLAUDE = 'Made in the panel’s edit mode (Confluence panel kit). Rewrite the page’s createPanel tabs spec so that it ' +
    'matches `result`: the same tabs, groups, section bands ({ type: \'sub\' }) and rows, in that order, with those names. Every row ' +
    'keeps its key (k), range, step, default, format, tip, LFO setting and option values exactly as in the code; only where it sits, ' +
    'its label and its option names change (`was` gives the old name). Notes, buttons and custom blocks move as they are. Place the ' +
    'built-in groups with { builtIn: \'lfo\' }, { builtIn: \'triggers\' } and { builtIn: \'views\' } in a tab’s groups. `changes` says the same edits in ' +
    'words. `notes` are requests from the person who made the layout: act on each one, and say which you could not. The browser ' +
    'keeps this layout until the page’s spec matches it, then drops it by itself.';
  function eaddOf(gid) {
    if (!eadds[gid]) {
      const d = el('div', 'ctl-eadd'), b = el('button', null, '+ Section');
      b.addEventListener('click', () => addSection(gid)); d.appendChild(b); eadds[gid] = d;
    }
    return eadds[gid];
  }
  function setEditing(on) {
    on = !!on; if (on === editing) return;
    if (on) { closeFind(); toggleKeys(false); toggleHist(false); jsonPop.hidden = true; if (root.classList.contains('ctl-hidden')) setHidden(false); }
    if (drag) endDrag(false);
    press = null; editing = on;
    root.classList.toggle('ctl-editing', on); estrip.hidden = !on; closeEpop();
    applyLayout();
    flash(on ? 'Editing the layout' : (layout ? 'Layout kept in this browser' : 'Done'));
  }
  const cloneM = () => JSON.parse(JSON.stringify(curM));
  function setOrder(m) { LL().order = m; saveLayout(); applyLayout(); }
  const uid = p => p + Math.random().toString(36).slice(2, 8);
  const gPath = (M, gid, L) => tabName((M.tabs.find(t => M.groups[t].includes(gid)) || G[gid].home), L) + ' › ' + gName(gid, L);

  const EUI = '.ctl-epop, .ctl-eadd, .ctl-estrip';
  const BUILTIN = { __lfo: 'lfo', __trig: 'triggers', __views: 'views' };
  const inEdit = t => editing && t && t.closest && (tabBar.contains(t) || body.contains(t)) && !t.closest(EUI);
  function sourceOf(t) {
    const tb = t.closest('.ctl-tab');
    if (tb) return { kind: 'tab', id: tb.dataset.tab, node: tb, fixed: tb.dataset.tab === 'presets' || tb.dataset.tab === '__scenes' };
    const gh = t.closest('.ctl-ghead'), sec = gh && gh.closest('.ctl-group');
    if (sec && sec.dataset.gid) return { kind: 'group', id: sec.dataset.gid, node: gh, dim: sec };
    const r = t.closest('[data-rid]'), it = r && I[r.dataset.rid];
    if (it && G[it.gid] && !G[it.gid].fixed) return { kind: 'item', id: it.rid, node: it.cell };
    return null;
  }
  root.addEventListener('pointerdown', e => {
    if (!editing) return;
    if (!(e.target.closest && e.target.closest('.ctl-epop'))) closeEpop();
    if (!inEdit(e.target) || e.button) return;
    e.preventDefault(); e.stopPropagation();                  // in edit mode nothing turns: a press picks a thing up
    press = { x: e.clientX, y: e.clientY, t: e.target, src: sourceOf(e.target), id: e.pointerId };
  }, true);
  ['click', 'dblclick', 'contextmenu'].forEach(ev => root.addEventListener(ev, e => { if (inEdit(e.target)) { e.preventDefault(); e.stopPropagation(); } }, true));
  KA(document, 'pointerdown', e => { if (epFor && !root.contains(e.target)) closeEpop(); }, true);
  KA(window, 'pointermove', e => {
    if (!press || e.pointerId !== press.id) return;
    if (!drag) {
      if (!press.src || press.src.fixed || Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
      startDrag();
    }
    drag.x = e.clientX; drag.y = e.clientY; moveDrag();
  });
  KA(window, 'pointerup', e => {
    if (!press || e.pointerId !== press.id) return;
    const p = press; press = null;
    if (drag) endDrag(true); else editClick(p.t, p.src);
  });
  KA(window, 'pointercancel', () => { if (drag) endDrag(false); press = null; });

  function startDrag() {
    const src = press.src, n = src.node, r = n.getBoundingClientRect();
    const gh = n.cloneNode(true);
    gh.classList.add('ctl-ghost'); gh.classList.remove('ctl-eactive', 'ctl-hasnote', 'ctl-dropin');
    gh.removeAttribute('id'); gh.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
    gh.style.width = r.width + 'px'; gh.style.height = r.height + 'px';
    root.appendChild(gh);
    const dim = src.dim || n;
    drag = { src, ghost: gh, dim, dx: press.x - r.left, dy: press.y - r.top, x: press.x, y: press.y, to: null, lit: null, hoverTab: null, hoverT: 0 };
    dim.classList.add('ctl-dragsrc'); root.classList.add('ctl-dragging');
    closeTip(); closeEd();
    drag.timer = setInterval(() => {                         // near the top or bottom of the list, it scrolls
      if (!drag) return;
      const br = body.getBoundingClientRect();
      const v = drag.y > br.top && drag.y < br.top + 44 ? -1 : drag.y > br.bottom - 44 && drag.y < br.bottom + 30 ? 1 : 0;
      if (v) { scrollBox.scrollTop += v * 12; target(); }
      const tr = tabBar.getBoundingClientRect();              // and along the tabs, near either end of them
      if (drag.y > tr.top && drag.y < tr.bottom) {
        const h = drag.x < tr.left + 30 ? -1 : drag.x > tr.right - 30 ? 1 : 0;
        if (h) { tabBar.scrollLeft += h * 10; target(); }
      }
    }, 30);
  }
  function moveDrag() {
    const rr = root.getBoundingClientRect();
    drag.ghost.style.left = (drag.x - rr.left - drag.dx) + 'px'; drag.ghost.style.top = (drag.y - rr.top - drag.dy) + 'px';
    target();
  }
  function line(r, v, before) {
    const rr = root.getBoundingClientRect(), st = dropEl.style;
    dropEl.hidden = false;
    if (v) { st.left = ((before ? r.left - 4 : r.right + 4) - rr.left - 1.5) + 'px'; st.top = (r.top - rr.top) + 'px'; st.width = '3px'; st.height = r.height + 'px'; }
    else { st.top = ((before ? r.top - 4 : r.bottom + 4) - rr.top - 1.5) + 'px'; st.left = (r.left - rr.left) + 'px'; st.height = '3px'; st.width = r.width + 'px'; }
  }
  function lit(n) { drag.lit = n; n.classList.add('ctl-dropin'); }
  function hover(t) {
    if (t === drag.hoverTab) return;
    clearTimeout(drag.hoverT); drag.hoverTab = t;
    if (t && t !== curTab) drag.hoverT = setTimeout(() => { if (drag) { showTab(t); target(); } }, 550);   // held over a tab, it opens
  }
  /* what the thing would land next to, were it let go here */
  function target() {
    const { x, y, src } = drag;
    dropEl.hidden = true; if (drag.lit) { drag.lit.classList.remove('ctl-dropin'); drag.lit = null; }
    const ov = document.elementFromPoint(x, y);
    let to = null;
    if (ov && root.contains(ov)) {
      const tb = ov.closest('.ctl-tab');
      if (tb) {
        const t = tb.dataset.tab;
        if (t === 'presets' || t === '__scenes') hover(null);
        else if (src.kind === 'tab') {
          hover(null);
          if (t !== src.id) { const r = tb.getBoundingClientRect(), before = x < r.left + r.width / 2; to = { ref: t, before }; line(r, true, before); }
        } else {
          hover(t);
          if (src.kind === 'group') to = { tab: t, ref: null };
          else { const gid = curM.groups[t].find(g => !G[g].fixed); if (gid) to = { gid, ref: null }; }
          if (to) lit(tb);
        }
      } else if (src.kind === 'group') {
        hover(null);
        const sec = ov.closest('.ctl-group[data-gid]'), pane = ov.closest('.ctl-pane');
        if (sec && sec.dataset.gid !== src.id) {
          const r = sec.getBoundingClientRect(), before = y < r.top + r.height / 2;
          to = { tab: G[sec.dataset.gid].tab, ref: sec.dataset.gid, before }; line(r, false, before);
        } else if (!sec && pane && pane.dataset.tab !== 'presets' && pane.dataset.tab !== '__scenes') {
          const t = pane.dataset.tab, list = curM.groups[t].filter(g => g !== src.id), lastG = list[list.length - 1];
          to = { tab: t, ref: null }; if (lastG) line(G[lastG].sec.getBoundingClientRect(), false, false);
        }
      } else if (src.kind === 'item') {
        hover(null);
        const sec = ov.closest('.ctl-group[data-gid]'), g = sec && G[sec.dataset.gid];
        if (g && !g.fixed) {
          if (ov.closest('.ctl-ghead') || !g.sec.classList.contains('ctl-open')) { to = { gid: g.gid, ref: null }; lit(g.head); }
          else {
            let best = null, bd = 1e9;
            curM.items[g.gid].forEach(rid => {
              if (rid === src.id) return;
              const n = I[rid].cell; if (!n.getClientRects().length) return;
              const r = n.getBoundingClientRect(), d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
              if (d < bd) { bd = d; best = { it: I[rid], r }; }
            });
            if (best) {
              const v = best.it.grid, r = best.r;
              const before = v ? (y < r.top ? true : y > r.bottom ? false : x < r.left + r.width / 2) : y < r.top + r.height / 2;
              to = { gid: g.gid, ref: best.it.rid, before }; line(r, v, before);
            } else { to = { gid: g.gid, ref: null }; lit(g.head); }
          }
        }
      }
    } else hover(null);
    drag.to = to;
  }
  function endDrag(commit) {
    const d = drag; drag = null;
    clearTimeout(d.hoverT); clearInterval(d.timer);
    d.ghost.remove(); d.dim.classList.remove('ctl-dragsrc'); root.classList.remove('ctl-dragging');
    dropEl.hidden = true; if (d.lit) d.lit.classList.remove('ctl-dropin');
    if (commit && d.to) drop(d.src, d.to);
  }
  function drop(src, to) {
    const m = cloneM(), at = (a, ref, before) => (ref && a.includes(ref) ? a.indexOf(ref) + (before ? 0 : 1) : a.length);
    if (src.kind === 'tab') {
      const a = m.tabs.filter(t => t !== src.id); a.splice(at(a, to.ref, to.before), 0, src.id); m.tabs = a;
    } else if (src.kind === 'group') {
      for (const t in m.groups) m.groups[t] = m.groups[t].filter(g => g !== src.id);
      const a = m.groups[to.tab]; a.splice(at(a, to.ref, to.before), 0, src.id);
    } else {
      for (const g in m.items) m.items[g] = m.items[g].filter(r => r !== src.id);
      const a = m.items[to.gid]; a.splice(at(a, to.ref, to.before), 0, src.id);
    }
    setOrder(m);
    if (src.kind === 'group') { if (G[src.id].tab !== curTab) showTab(G[src.id].tab); }
    else if (src.kind === 'item' && !to.ref) flash('Moved to ' + gPath(curM, to.gid));
  }
  function editClick(t, src) {
    if (!src) return;
    if (src.kind === 'tab') { if (src.fixed || src.id !== curTab) showTab(src.id); else openEpop(src, src.node); return; }
    if (src.kind === 'group') {
      const g = G[src.id];
      if (t.closest('svg')) { setOpen(g.sec, g.key, !g.sec.classList.contains('ctl-open')); return; }   // the arrow still folds
      openEpop(src, src.node); return;
    }
    openEpop(src, src.node);
  }

  /* the editor: a name, a selector's option names, and a note for Claude */
  function openEpop(src, anchor) {
    closeEpop();
    epFor = { src, anchor };
    let title = '', code = '', fields = [], opts = null, nk = '', act = null;
    if (src.kind === 'panel') { title = 'The whole panel'; nk = 'panel'; }
    else if (src.kind === 'tab') { title = 'Tab'; code = src.id; fields = [['t:' + src.id, 'Name', tabName(src.id), ORIG.names['t:' + src.id]]]; nk = 't:' + src.id; }
    else if (src.kind === 'group') {
      const g = G[src.id];
      title = g.fixed ? 'Group (built in)' : 'Group'; fields = [['g:' + src.id, 'Name', gName(src.id), g.name]]; nk = 'g:' + src.id;
      if (!g.fixed && !(curM.items[src.id] || []).length) act = ['Remove group', () => removeGroup(src.id)];
    } else {
      const it = I[src.id]; nk = 'r:' + src.id;
      if (it.type === 'sub') { title = 'Section'; fields = [[it.rid, 'Name', iName(it.rid), it.label]]; act = ['Remove section', () => removeSection(it.rid)]; }
      else if (it.type === 'color') { title = 'Colours'; fields = it.sw.map(sw => [sw.k, sw.label, swName(sw), sw.label]); }
      else if (it.type === 'slider' || it.type === 'chips' || it.type === 'text') {
        title = it.type === 'chips' ? 'Choice' : it.type === 'text' ? 'Text field' : 'Knob'; code = it.def.k;
        fields = [[it.rid, 'Name', iName(it.rid), it.label]]; if (it.type === 'chips') opts = it.def.k;
      } else title = it.type === 'note' ? 'Note' : it.type === 'buttons' ? 'Buttons' : 'Custom block';
    }
    epop.innerHTML = '<div class="ctl-ehead"><div class="ctl-sub"></div><code></code></div>';
    epop.querySelector('.ctl-sub').textContent = title; epop.querySelector('code').textContent = code;
    fields.forEach(([key, lab, val, orig]) => {
      const f = el('label', 'ctl-efield', '<span></span><input class="ctl-field" type="text" maxlength="80" autocomplete="off" spellcheck="false">');
      f.firstChild.textContent = lab;
      const inp = f.lastChild; inp.value = val; inp.placeholder = orig;
      inp.addEventListener('input', () => setName(key, inp.value, orig));
      epop.appendChild(f);
    });
    if (src.kind === 'row' || (!src.kind || (src.kind !== 'panel' && src.kind !== 'tab' && src.kind !== 'group'))) {   // [surface] dial or slider
      const it = I[src.id], k = it && it.def && it.def.k, cell = it && it.cell;
      if (it && it.type === 'slider' && k && cell && cell.querySelector('.ctl-strack') && !cell.classList.contains('ctl-kstep')) {
        const box = el('div', 'ctl-efield cs-ekind', '<span>Shown as</span><div class="ctl-seg" role="radiogroup" aria-label="Shown as"></div>');
        const seg = box.querySelector('.ctl-seg'), cur = () => kindStore()[k] || '';
        [['', 'Auto'], ['dial', 'Dial'], ['slider', 'Slider']].forEach(([v, n]) => {
          const b = el('button', null, n); b.type = 'button'; b.setAttribute('role', 'radio');
          b.title = v ? 'Always a ' + n.toLowerCase() : 'Up to eight dials a group, then sliders; a knob on its own is a slider';
          b.addEventListener('click', () => { setKind(k, v); seg.querySelectorAll('button').forEach((x, j) => x.setAttribute('aria-checked', ['', 'dial', 'slider'][j] === cur() ? 'true' : 'false')); placeEpop(anchor); });
          b.setAttribute('aria-checked', v === cur() ? 'true' : 'false'); seg.appendChild(b);
        });
        epop.appendChild(box);
      }
    }
    if (opts) {
      const r = rows[opts], box = el('div', 'ctl-eopts', '<b>Option names</b>');
      r.opts.forEach((p, i) => {
        const s = el('span'); s.textContent = String(p[0]);
        const inp = el('input', 'ctl-field'); inp.type = 'text'; inp.maxLength = 60; inp.value = optName(opts, i); inp.placeholder = r.optNames[i];
        inp.setAttribute('aria-label', 'Name of the option ' + p[0]);
        inp.addEventListener('input', () => setOpt(opts, String(p[0]), inp.value, r.optNames[i]));
        box.append(s, inp);
      });
      epop.appendChild(box);
    }
    const nf = el('label', 'ctl-efield', '<span>Note for Claude</span><textarea class="ctl-field" rows="3" maxlength="1000"></textarea>');
    const ta = nf.querySelector('textarea');
    ta.placeholder = 'What should change here, and why'; ta.value = noteOf(nk);
    ta.addEventListener('input', () => setNote(nk, ta.value));
    epop.appendChild(nf);
    const bt = el('div', 'ctl-btns');
    if (act) { const b = el('button', null, esc(act[0])); b.addEventListener('click', act[1]); bt.appendChild(b); }
    const ok = el('button', 'ctl-edone', 'Done'); ok.addEventListener('click', closeEpop); bt.appendChild(ok);
    epop.appendChild(bt);
    epop.hidden = false;
    if (anchor) anchor.classList.add('ctl-eactive');
    placeEpop(anchor);
    const first = epop.querySelector('input, textarea');
    if (first) { first.focus(); if (first.select) first.select(); }
  }
  function placeEpop(anchor) {
    const rr = root.getBoundingClientRect(), h = epop.offsetHeight;
    let top = 60;
    const lim = Math.min(window.innerHeight, rr.bottom + 4000) - rr.top;       // under the thing if it fits on screen, else over it
    if (anchor) { const a = anchor.getBoundingClientRect(); top = a.bottom - rr.top + 8; if (top + h > lim - 8) top = a.top - rr.top - h - 8; }
    epop.style.top = Math.max(8, Math.min(top, lim - h - 8)) + 'px';
  }
  function closeEpop() {
    if (epFor && epFor.anchor) epFor.anchor.classList.remove('ctl-eactive');
    epFor = null; epop.hidden = true;
  }
  epop.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeEpop(); }
    else if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); closeEpop(); }
  });
  function editEscape() {
    if (drag) { endDrag(false); press = null; return true; }
    if (!epop.hidden) { closeEpop(); return true; }
    return false;
  }
  function setName(key, v, orig) {
    const l = LL(); v = String(v).trim();
    if (!v || v === orig) delete l.names[key]; else l.names[key] = v;
    saveLayout(); applyNames();
  }
  function setOpt(k, val, v, orig) {
    const l = LL(), o = l.options[k] || (l.options[k] = {}); v = String(v).trim();
    if (!v || v === orig) delete o[val]; else o[val] = v;
    if (!Object.keys(o).length) delete l.options[k];
    saveLayout(); applyNames();
  }
  function setNote(key, v) {
    const l = LL();
    if (String(v).trim()) l.notes[key] = String(v); else delete l.notes[key];
    saveLayout(); applyNames();
  }
  function addSection(gid) {
    const rid = uid('sn'); LL().newSubs[rid] = { gid }; syncNew();
    const m = cloneM(); m.items[gid].push(rid); setOrder(m);
    openEpop({ kind: 'item', id: rid, node: I[rid].cell }, I[rid].cell);
  }
  function addGroupNew() {
    let tab = curTab;
    if (!panes[tab] || tab === 'presets' || tab === '__scenes') { tab = curM.tabs[0]; showTab(tab); }
    const gid = uid('gn'); LL().newGroups[gid] = { tab }; syncNew();
    const m = cloneM(); m.groups[tab].push(gid); m.items[gid] = []; setOrder(m);
    const g = G[gid]; g.sec.scrollIntoView({ block: 'nearest' });
    openEpop({ kind: 'group', id: gid, node: g.head }, g.head);
  }
  function removeSection(rid) {
    const it = I[rid], l = LL();
    if (it.isNew) { delete l.newSubs[rid]; delete l.names[rid]; } else if (!l.dropped.includes(rid)) l.dropped.push(rid);
    delete l.notes['r:' + rid]; closeEpop();
    const m = cloneM(); for (const g in m.items) m.items[g] = m.items[g].filter(r => r !== rid); setOrder(m);
  }
  function removeGroup(gid) {
    const g = G[gid], l = LL();
    if (g.isNew) { delete l.newGroups[gid]; delete l.names['g:' + gid]; } else if (!l.droppedGroups.includes(gid)) l.droppedGroups.push(gid);
    delete l.notes['g:' + gid]; closeEpop();
    const m = cloneM(); for (const t in m.groups) m.groups[t] = m.groups[t].filter(x => x !== gid); delete m.items[gid]; setOrder(m);
  }
  estrip.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-e]'); if (!b) return;
    const a = b.dataset.e;
    if (a === 'group') addGroupNew();
    else if (a === 'note') openEpop({ kind: 'panel' }, estrip);
    else if (a === 'export') saveJson('layout', layoutText(), copyLayout);
    else if (a === 'copy') copyLayout();
    else if (a === 'reset') {
      if (b.dataset.arm) { delete b.dataset.arm; b.textContent = 'Reset'; useLayout(null); flash('Layout reset'); }
      else { b.dataset.arm = '1'; b.textContent = 'Reset: sure?'; setTimeout(() => { delete b.dataset.arm; b.textContent = 'Reset'; }, 3000); }
    } else if (a === 'done') setEditing(false);
  });

  /* ---------------------------------------------- the file for Claude --- */
  const clip = (x, n) => { x = String(x || ''); n = n || 40; return x.length > n ? x.slice(0, n - 1) + '…' : x; };
  function where(M, rid, L) {
    for (const t of M.tabs) for (const gid of M.groups[t]) {
      const a = M.items[gid] || [], i = a.indexOf(rid);
      if (i < 0) continue;
      let sec = null; for (let j = i - 1; j >= 0; j--) if (I[a[j]].type === 'sub') { sec = a[j]; break; }
      return { t, gid, sec, path: tabName(t, L) + ' › ' + gName(gid, L) + (sec ? ' › ' + iName(sec, L) : '') };
    }
    return null;
  }
  function disp(rid, L) {
    const it = I[rid];
    if (it.type === 'sub') return 'the section "' + iName(rid, L) + '"';
    if (it.type === 'note') return 'the note "' + clip(it.def.text) + '"';
    if (it.type === 'buttons') return 'the buttons "' + (it.def.buttons || [it.def]).map(b => b.label).join(', ') + '"';
    if (it.type === 'custom') return 'a custom block (' + rid + ')';
    if (it.type === 'color') return 'the swatches ' + it.sw.map(sw => '"' + swName(sw, L) + '" (' + sw.k + ')').join(', ');
    return '"' + iName(rid, L) + '" (' + it.def.k + ')';
  }
  function short(rid) {
    const it = I[rid];
    if (it.type === 'sub') return '[' + iName(rid) + ']';
    if (it.type === 'note') return 'the note';
    if (it.type === 'buttons' || it.type === 'custom' || it.type === 'color') return disp(rid);
    return iName(rid) + ' (' + it.def.k + ')';
  }
  function changeList() {
    const L = layout, M = curM, O = ORIG_M, out = [];
    if (!L) return out;
    const dropI = new Set(L.dropped);
    ORIG.tabs.forEach(t => { if (tabName(t) !== tabName(t, null)) out.push('Rename the tab "' + tabName(t, null) + '" to "' + tabName(t) + '".'); });
    if (M.tabs.join() !== O.tabs.join()) out.push('Put the tabs in this order: ' + M.tabs.map(t => tabName(t)).join(', ') + '.');
    M.tabs.forEach(t => M.groups[t].forEach(gid => {
      const g = G[gid];
      if (g.isNew) { out.push('Add a group "' + gName(gid) + '" to the tab "' + tabName(t) + '".'); return; }
      if (gName(gid) !== g.name) out.push('Rename the group "' + tabName(g.home, null) + ' › ' + g.name + '" to "' + gName(gid) + '".');
      if (t !== g.home) out.push('Move the group "' + gName(gid) + '" from the tab "' + tabName(g.home, null) + '" to "' + tabName(t) + '".' +
        (g.fixed ? ' It is built in: place it with { builtIn: \'' + BUILTIN[gid] + '\' } in that tab’s groups.' : ''));
    }));
    L.droppedGroups.forEach(gid => { if (G[gid]) out.push('Remove the empty group "' + tabName(G[gid].home, null) + ' › ' + G[gid].name + '".'); });
    M.tabs.forEach(t => { if (M.groups[t].join() !== (O.groups[t] || []).join()) out.push('In the tab "' + tabName(t) + '", the groups are, in order: ' + M.groups[t].map(gid => gName(gid) + (G[gid].fixed ? ' (built in)' : '')).join(', ') + '.'); });
    M.tabs.forEach(t => M.groups[t].forEach(gid => (M.items[gid] || []).forEach(rid => { if (I[rid].isNew) out.push('Add a section band "' + iName(rid) + '" in ' + gPath(M, gid) + '.'); })));
    L.dropped.forEach(rid => { if (I[rid]) out.push('Remove the section band "' + I[rid].label + '" from ' + gPath(O, I[rid].home, null) + '; the rows under it stay where they are.'); });
    iOrder.forEach(rid => {
      const it = I[rid]; if (it.isNew || it.type === 'sub') return;
      const a = where(O, rid, null), b = where(M, rid); if (!a || !b) return;
      if (a.gid !== b.gid || a.sec !== b.sec) out.push('Move ' + disp(rid) + ' from ' + a.path + ' to ' + b.path + '.');
    });
    M.tabs.forEach(t => M.groups[t].forEach(gid => {
      if (G[gid].fixed) return;
      const a = M.items[gid], o = O.items[gid] || [];
      if (a.length && a.join() !== o.join()) out.push('In ' + gPath(M, gid) + ', the rows are, in order: ' + a.map(short).join(', ') + '.');
    }));
    iOrder.forEach(rid => {
      const it = I[rid]; if (it.isNew || dropI.has(rid)) return;
      if (it.type === 'sub' && iName(rid) !== it.label) out.push('Rename the section "' + it.label + '" to "' + iName(rid) + '".');
      if ((it.type === 'slider' || it.type === 'chips' || it.type === 'text') && iName(rid) !== it.label) out.push('Rename "' + it.label + '" (' + it.def.k + ') to "' + iName(rid) + '".');
      if (it.type === 'color') it.sw.forEach(sw => { if (swName(sw) !== sw.label) out.push('Rename the swatch "' + sw.label + '" (' + sw.k + ') to "' + swName(sw) + '".'); });
      if (it.type === 'chips') rows[it.def.k].opts.forEach((p, i) => {
        const n = optName(it.def.k, i), o = rows[it.def.k].optNames[i];
        if (n !== o) out.push('In "' + iName(rid) + '" (' + it.def.k + '), rename the option ' + JSON.stringify(p[0]) + ' from "' + o + '" to "' + n + '".');
      });
    });
    return out;
  }
  function noteTarget(key) {
    if (key === 'panel') return 'The whole panel';
    if (key.indexOf('t:') === 0) return 'The tab "' + tabName(key.slice(2)) + '"';
    if (key.indexOf('g:') === 0) { const gid = key.slice(2); return G[gid] ? 'The group "' + gPath(curM, gid) + '"' : key; }
    const rid = key.slice(2), w = I[rid] && where(curM, rid);
    return I[rid] ? disp(rid) + (w ? ' in ' + w.path : '') : key;
  }
  function rowOut(rid) {
    const it = I[rid], d = it.def, note = noteOf('r:' + rid) || undefined;
    if (it.type === 'sub') return { type: 'sub', text: iName(rid), was: !it.isNew && iName(rid) !== it.label ? it.label : undefined, isNew: it.isNew || undefined, note };
    if (it.type === 'note') return { type: 'note', text: clip(d.text, 80), note };
    if (it.type === 'buttons') return { type: 'buttons', labels: (d.buttons || [d]).map(b => b.label), note };
    if (it.type === 'custom') return { type: 'custom', id: rid, note };
    if (it.type === 'color') return { colors: it.sw.map(sw => ({ k: sw.k, label: swName(sw), was: swName(sw) !== sw.label ? sw.label : undefined })), note };
    const o = { k: d.k, type: it.type === 'slider' ? undefined : it.type, label: iName(rid), was: iName(rid) !== it.label ? it.label : undefined };
    if (it.type === 'chips') {
      const r = rows[d.k], ch = r.opts.map((p, i) => [p[0], optName(d.k, i)]);
      if (ch.some((c, i) => c[1] !== r.optNames[i])) o.options = ch;
    }
    o.note = note;
    return o;
  }
  function layoutReport() {
    const M = curM;
    const result = M.tabs.map(t => ({ id: t, name: tabName(t), was: tabName(t) !== tabName(t, null) ? tabName(t, null) : undefined, note: noteOf('t:' + t) || undefined,
      groups: M.groups[t].map(gid => {
        const g = G[gid], o = { name: gName(gid), note: noteOf('g:' + gid) || undefined };
        if (g.fixed) { o.builtIn = BUILTIN[gid]; return o; }
        if (g.isNew) o.isNew = true; else if (gName(gid) !== g.name) o.was = g.name;
        o.rows = M.items[gid].map(rowOut);
        return o;
      }) }));
    return { format: 'ctl-layout', version: 1, page: opt.title || document.title, storageKey: opt.storageKey, saved: new Date().toISOString(),
             forClaude: FOR_CLAUDE, changes: changeList(), notes: layout ? Object.keys(layout.notes).map(k => ({ on: noteTarget(k), note: layout.notes[k] })) : [],
             result, layout: layout || normLayout({}) };
  }
  const layoutText = () => JSON.stringify(layoutReport(), null, 2);
  const copyLayout = () => copyText(layoutText());

  /* ---------------------------------------------------------- camera --- */
  /* With opt.camera, the canvas works like a 3D program's viewport: drag orbits, right-drag (or Shift-drag, or the middle
     button) pans, the wheel or a pinch zooms, two fingers pan and pinch, a double-click looks at that spot. Camera mode is off
     by default so the scene's own taps still work: the round button at the canvas's lower left turns it on, and holding Ctrl
     turns it on for as long as it is held. Views keeps named camera positions, for the page to jump and cut to. */
  const CAM = opt.camera || null;
  const camCanvas = () => { const c = CAM && CAM.canvas; return typeof c === 'function' ? c() : typeof c === 'string' ? document.querySelector(c) : c; };
  const camPts = new Map();
  let camOn = false, camHeld = false, camBtn = null, camHint = null, camDrag = null, camHintT = 0, viewsEl = null;
  const camActive = () => !!CAM && (camOn || camHeld) && !editing;
  function camSync() {
    const a = camActive(), cv = camCanvas();
    document.documentElement.classList.toggle('ctl-cam-on', a);
    if (camBtn) { camBtn.classList.toggle('ctl-on', a); camBtn.setAttribute('aria-pressed', camOn ? 'true' : 'false'); }
    if (barEl) barEl.classList.toggle('ctl-bar-cam', camOn && !editing);   // the bar turns into the camera's (not for a held Ctrl: it would flicker)
    if (cv) { cv.style.touchAction = a || camDrag ? 'none' : ''; cv.style.cursor = camDrag ? 'grabbing' : a ? 'grab' : ''; }
    emit('camera', a);
    if (QS && !camOn && CS.camOff) CS.camOff();              // [quiet] camera mode ended (Done, Esc or the button): its settings go too
  }
  function setCamera(on) {
    if (!CAM) return;
    camOn = !!on; camSync();
    clearTimeout(camHintT);
    camHint.classList.toggle('ctl-show', camOn);
    if (camOn) camHintT = setTimeout(() => camHint.classList.remove('ctl-show'), 3200);
  }
  if (CAM) {
    const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
    camBtn = el('button', 'ctl-cambtn', ICON_CAM);
    camBtn.type = 'button';
    camBtn.setAttribute('aria-label', 'Camera mode: move the view' + (coarse ? '' : ' (or hold Ctrl)'));
    camBtn.title = 'Camera mode' + (coarse ? '' : ' — or hold Ctrl');
    camBtn.setAttribute('aria-pressed', 'false');
    camHint = el('div', 'ctl-camhint', coarse ? 'Drag to orbit · two fingers pan and pinch · double-tap to look there'
                                              : 'Drag to orbit · right-drag to pan · scroll to zoom · double-click to look there');
    camHint.setAttribute('aria-hidden', 'true');
    KE.push(camBtn, camHint); document.body.append(camBtn, camHint);
    camBtn.addEventListener('click', () => setCamera(!camOn));
    ['pointerdown', 'touchstart', 'touchmove', 'wheel'].forEach(ev => camBtn.addEventListener(ev, e => e.stopPropagation(), { passive: true }));

    KA(window, 'keydown', e => { if (e.key === 'Control' && !camHeld) { camHeld = true; camSync(); } });
    KA(window, 'keydown', e => {                // S saves a view while camera mode is on
      const t = e.target, typing = t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'range') || t.isContentEditable);
      if (!typing && camOn && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); e.stopImmediatePropagation(); saveView(); }
    }, true);
    KA(window, 'keyup', e => { if (e.key === 'Control' && camHeld) { camHeld = false; camSync(); } });
    KA(window, 'blur', () => { if (camHeld) { camHeld = false; camSync(); } });

    const onCanvas = t => { const cv = camCanvas(); return !!cv && t === cv; };
    const at = e => { const r = camCanvas().getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const two = () => { const p = [...camPts.values()].slice(0, 2); return { cx: (p[0].x + p[1].x) / 2, cy: (p[0].y + p[1].y) / 2, d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) }; };
    const swallow = e => { e.preventDefault(); e.stopImmediatePropagation(); };
    KA(window, 'pointerdown', e => {
      if (!(camActive() || camDrag) || !onCanvas(e.target)) return;
      swallow(e);
      camPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { e.target.setPointerCapture(e.pointerId); } catch (err) {}
      const pan = e.pointerType === 'mouse' && (e.button === 1 || e.button === 2 || e.shiftKey);
      camDrag = camPts.size >= 2 ? Object.assign({ mode: 'two' }, two()) : { mode: pan ? 'pan' : 'orbit' };
      camSync();
    }, true);
    KA(window, 'pointermove', e => {
      if (!camDrag || !camPts.has(e.pointerId)) return;
      swallow(e);
      const p = camPts.get(e.pointerId), dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (camDrag.mode === 'two') {
        if (camPts.size < 2) return;
        const n = two();
        if (CAM.pan) CAM.pan(n.cx - camDrag.cx, n.cy - camDrag.cy);
        if (CAM.zoom && camDrag.d > 8 && n.d > 8) CAM.zoom(n.d / camDrag.d);
        Object.assign(camDrag, n);
      } else if (camDrag.mode === 'pan') { if (CAM.pan) CAM.pan(dx, dy); }
      else if (CAM.orbit) CAM.orbit(dx, dy);
    }, true);
    const up = e => {
      if (!camPts.has(e.pointerId)) return;
      swallow(e);
      camPts.delete(e.pointerId);
      if (!camPts.size) camDrag = null;
      else if (camDrag && camDrag.mode === 'two') camDrag = { mode: 'orbit' };   // one finger left: it orbits from here
      camSync();
    };
    KA(window, 'pointerup', up, true); KA(window, 'pointercancel', up, true);
    ['click', 'contextmenu'].forEach(ev => KA(window, ev, e => { if (onCanvas(e.target) && (camActive() || camDrag)) swallow(e); }, true));
    KA(window, 'dblclick', e => {
      if (!camActive() || !onCanvas(e.target)) return;
      swallow(e);
      if (CAM.focus) { histHint('Look here'); CAM.focus(...at(e)); }
    }, true);
    KA(window, 'wheel', e => {
      if (!camActive() || !onCanvas(e.target)) return;
      swallow(e);
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      if (CAM.zoom) CAM.zoom(Math.exp(-dy * (e.ctrlKey && Math.abs(dy) < 40 ? .01 : .0015)), ...at(e));   // a trackpad pinch comes as a small wheel with Ctrl
    }, { capture: true, passive: false });
  }

  /* ----------------------------------------------------------- views --- */
  const VMAX = 24, baseReacts = REACTS.length;
  function viewsChanged() { writeStore(); renderViews(); syncViewReacts(); emit('views', camViews.slice()); }
  function saveView(name) {
    if (!CAM || !CAM.get) return null;
    if (camViews.length >= VMAX) { flash('Up to ' + VMAX + ' views: delete one first'); return null; }
    let n = 1; while (camViews.some(v => v.name === 'View ' + n)) n++;
    const v = { id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: String(name || 'View ' + n).slice(0, 40), view: CAM.get(), use: true };
    camViews.push(v); viewsChanged(); flash('Saved “' + v.name + '”');
    return v;
  }
  function goView(id) {
    const v = camViews.find(x => x.id === id);
    if (!v || !CAM || !CAM.go) return;
    histHint('Jump to ' + v.name); CAM.go(v.view, v);
  }
  function updateView(id, patch) { const v = camViews.find(x => x.id === id); if (v) { Object.assign(v, patch, { id: v.id }); viewsChanged(); } }
  function removeView(id) { camViews = camViews.filter(x => x.id !== id); viewsChanged(); }
  function syncViewReacts() { syncDynReacts(); }            // each view is something a trigger can do (see syncDynReacts)
  function renameView(v, btn) {
    const inp = el('input', 'ctl-field ctl-vname'); inp.type = 'text'; inp.maxLength = 40; inp.value = v.name; inp.setAttribute('aria-label', 'Name of the view');
    btn.replaceWith(inp); inp.focus(); inp.select();
    let done = false;
    const end = keep => { if (done) return; done = true; const n = inp.value.trim(); if (keep && n && n !== v.name) updateView(v.id, { name: n }); else renderViews(); };
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); });
    inp.addEventListener('blur', () => end(true));
  }
  function renderViews() {
    if (!viewsEl) return;
    viewsEl.innerHTML = '';
    if (!camViews.length) { viewsEl.appendChild(el('p', 'ctl-note', 'Frame a shot in camera mode, then Save view. Click a view to go back to it; triggers can jump to it too.')); return; }
    camViews.forEach(v => {
      const row = el('div', 'ctl-view');
      const go = el('button', 'ctl-vgo'); go.textContent = v.name; go.title = 'Go to this view. Double-click to rename.';
      go.addEventListener('click', () => goView(v.id));
      go.addEventListener('dblclick', e => { e.preventDefault(); renameView(v, go); });
      const upd = el('button', 'ctl-vicon', ICON_RESAVE); upd.title = 'Save the camera as it is now into “' + v.name + '”'; upd.setAttribute('aria-label', 'Update ' + v.name);
      upd.addEventListener('click', () => { updateView(v.id, { view: CAM.get() }); flash('Updated “' + v.name + '”'); });
      const del = el('button', 'ctl-vicon ctl-vdel', ICON_HIDE); del.title = 'Delete'; del.setAttribute('aria-label', 'Delete ' + v.name);
      del.addEventListener('click', () => {                  // twice, so a slip does not lose a view
        if (del.dataset.arm) { removeView(v.id); return; }
        del.dataset.arm = '1'; del.classList.add('ctl-arm'); del.title = 'Click again to delete';
        setTimeout(() => { if (del.isConnected) { delete del.dataset.arm; del.classList.remove('ctl-arm'); del.title = 'Delete'; } }, 2500);
      });
      row.append(go, upd, del); viewsEl.appendChild(row);
    });
  }
  if (CAM) {
    const tabId = panes[CAM.tab] ? CAM.tab : panes[viewsTab] ? viewsTab : ORIG.tabs[ORIG.tabs.length - 1];
    const pane = panes[tabId];
    if (pane) {
      const vin = addGroup(pane, 'Views', 0, openState['Views'] !== false), sec = vin.closest('.ctl-group');
      if (!builtInAt.views && G.__lfo && G.__lfo.sec.parentNode === pane) pane.insertBefore(sec, G.__lfo.sec);   // before the built-in groups
      placeBuiltIn('views', '__views', vin, 'Views', pane);
      viewsEl = el('div', 'ctl-views'); vin.appendChild(viewsEl);
      const bb = el('div', 'ctl-btns'), sv = el('button', null, 'Save view');
      sv.addEventListener('click', () => saveView()); bb.appendChild(sv); vin.appendChild(bb);
      renderViews();
    }
    syncViewReacts();
  }

  /* ------------------------------------------------- readout popover --- */
  /* opt.statusGroup names a group of the panel (quality settings, say). Tapping the bar's readout lifts that group's controls
     out to a popover by the bar, live, and puts them back when it closes: the same controls, not copies. */
  let qpop = null, qFrom = null, qG = null, qBtn = null, qSec = null;
  const lc = x => String(x || '').trim().toLowerCase();
  /* the group (and section) a bar action's right-click opens: a.group ('Shockwave', or 'Events › Shockwave' for a section),
     else a group or section named like the action */
  function barGroupOf(a) {
    const want = lc(a.group || a.label).replace(/\s*[›>]\s*/g, ' › ');
    const parts = want.split(' › ');
    const named = (id, n) => lc(gName(id)) === n || lc(G[id].name) === n;
    let gid = parts[1] ? gOrder.find(id => named(id, parts[1]) && lc(G[id].tab) === parts[0]) : null;   // 'Tab › Group'
    if (gid) return { gid };
    gid = gOrder.find(id => named(id, parts[0]));
    if (gid && parts[1]) return { gid, sec: parts[1] };                                                   // 'Group › Section'
    if (gid) return { gid };
    const sec = parts[parts.length - 1];                    // a section of that name, in any group
    gid = gOrder.find(id => [...G[id].inner.querySelectorAll(':scope > .ctl-kline')].some(k => lc(k.textContent) === sec));
    if (gid) return { gid, sec };
    if (a.group) return null;
    // near enough: 'Kicks' for Kick, 'Kick & shockwave' for Kick, 'Shockwaves' for Shockwave (groups, then sections)
    const near = n => (n === want + 's' ? 2 : (n.startsWith(want + ' ') || n.startsWith(want + 's ')) ? 1 : 0);
    let best = null, bs = 0;
    gOrder.forEach(id => { const sc = near(lc(gName(id))); if (sc > bs) { bs = sc; best = { gid: id }; } });
    if (best) return best;
    gOrder.forEach(id => G[id].inner.querySelectorAll(':scope > .ctl-kline').forEach(k => { const sc = near(lc(k.textContent)); if (sc > bs) { bs = sc; best = { gid: id, sec: lc(k.textContent) }; } }));
    return best;
  }
  function qOpen(which, btn) {
    const gid = which ? which.gid || which : gOrder.find(id => G[id].name === opt.statusGroup || gName(id) === opt.statusGroup);
    if (!gid || !barEl) return;
    if (qpop && !qpop.hidden) qClose();
    qBtn = btn || barStatus; qSec = which && which.sec ? which.sec : null;
    closeTip(); closeEd(); if (editing) setEditing(false);
    qG = G[gid];
    if (!qpop) {
      qpop = el('div', 'ctl-panel ctl-qpop' + (QS ? ' qs' : ''),   // [quiet] pop-ups take the quiet look too
         '<div class="ctl-qhead"><b></b><button class="ctl-icon" aria-label="Close">' + ICON_HIDE + '</button></div>');
      qpop.setAttribute('role', 'dialog');
      qpop.querySelector('.ctl-icon').addEventListener('click', qClose);
      ['pointerdown', 'touchstart', 'touchmove', 'wheel'].forEach(ev => qpop.addEventListener(ev, e => e.stopPropagation(), { passive: true }));
      (KE.push(qpop), (opt.mount || document.body).appendChild(qpop));
    }
    const title = qSec ? [...qG.inner.querySelectorAll(':scope > .ctl-kline')].find(k => lc(k.textContent) === qSec) : null;
    qpop.querySelector('b').textContent = title ? title.textContent : gName(gid); qpop.setAttribute('aria-label', qpop.querySelector('b').textContent);
    if (title) {                                              // only that section: everything before it and from the next section on is set aside
      let inSec = false;
      [...qG.inner.children].forEach(c => { if (c.classList.contains('ctl-kline')) inSec = c === title; if (!inSec || c === title) c.classList.add('ctl-qskip'); });
    }
    qFrom = qG.inner.parentNode; qpop.appendChild(qG.inner);
    qpop.hidden = false; if (qBtn) qBtn.setAttribute('aria-expanded', 'true');
    qPlace();
  }
  function qClose() {
    if (!qpop || qpop.hidden) return;
    closeTip(); closeEd();
    if (qG) qG.inner.querySelectorAll('.ctl-qskip').forEach(c => c.classList.remove('ctl-qskip'));
    if (qFrom && qG) qFrom.appendChild(qG.inner);
    qpop.hidden = true; if (qBtn) qBtn.setAttribute('aria-expanded', 'false'); qG = null; qBtn = null; qSec = null;
  }
  function qPlace() {                                         // centred on the bar, on the side with more room
    if (!qpop || qpop.hidden) return;
    // the real window (innerWidth/innerHeight are the canvas's size when the Render tab gives it a fixed one)
    const VW = document.documentElement.clientWidth, VH = document.documentElement.clientHeight;
    const b = (qBtn && dockEl && dockEl.contains(qBtn) ? qBtn.closest('.ctl-float') || dockEl : barEl).getBoundingClientRect(), w = qpop.offsetWidth, x = Math.max(12, Math.min(VW - w - 12, b.left + b.width / 2 - w / 2));
    qpop.style.left = x + 'px';
    if (b.top > VH / 2) { qpop.style.top = 'auto'; qpop.style.bottom = (VH - b.top + 8) + 'px'; }
    else { qpop.style.bottom = 'auto'; qpop.style.top = (b.bottom + 8) + 'px'; }
  }
  if (opt.statusGroup && barStatus) barStatus.addEventListener('click', () => (qpop && !qpop.hidden && qBtn === barStatus ? qClose() : qOpen()));
  if (barEl) {
    KA(window, 'resize', qPlace);
    KA(document, 'pointerdown', e => { if (qpop && !qpop.hidden && !qpop.contains(e.target) && !(qBtn && qBtn.contains(e.target)) && !(e.button === 2 && (barEl.contains(e.target) || (dockEl && dockEl.contains(e.target))))) qClose(); }, true);
    KA(document, 'keydown', e => { if (e.key === 'Escape' && qpop && !qpop.hidden && !(e.target && e.target.closest && e.target.closest('.ctl-panel:not(.ctl-qpop)'))) { e.stopImmediatePropagation(); qClose(); } }, true);
  }
  function syncBarToggles() {                                 // on/off items on the bar: lit while on
    for (const [b, a] of barToggles) { let on = false; try { on = !!a.on(api); } catch (e) {} if (b.__on !== on) { b.__on = on; b.setAttribute('aria-pressed', on ? 'true' : 'false'); } }
  }

  /* ------------------------------------------------ macros & scenes --- */
  /* A macro is one knob (__mac1 … __mac8) that turns many: each knob in it goes from its own `from` to its own `to` as the
     macro goes from 0 to 100%, so it takes an LFO or a kick like any knob. A scene keeps every value and every LFO by name;
     going to one morphs there over Morph time (numbers glide, colours blend, choices switch halfway). The setlist plays
     scenes in order, each morphed into and held for a length in bars or seconds. */
  const kwrap = a => ((a % 360) + 540) % 360 - 180;
  const macOf = slot => SC.macros.find(m => m.slot === slot);
  const kName = k => (I[k] ? iName(k) : (defs[k] && defs[k].label) || k);
  const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  function paintRow(k) {
    const r = rows[k]; if (!r) return;
    if (r.type === 'slider') { r.inp.value = uiValue(k); r.paint(); }
    else if (r.type === 'chips') syncChips(k);
    else if (r.type === 'color') r.inp.value = values[k];
    else if (r.type === 'text' && document.activeElement !== r.inp) r.inp.value = values[k];
    if (SC.stripPaint && SC.stripPaint[k]) SC.stripPaint[k]();
  }
  /* a value set from inside: a macro or a morph. Not a step of its own and not saved at once */
  function setLive(k, v) {
    const d = defs[k]; if (!d || !(k in values)) return;
    if (typeof v === 'number' && d.min != null) {
      v = clamp(v, d.min, d.max);
      v = d.step >= 1 ? Math.round(v) : d.step ? +(Math.round(v / d.step) * d.step).toFixed(6) : v;
    }
    if (values[k] === v && base[k] === v) return;
    values[k] = base[k] = v; fire(k, v); paintRow(k);
  }
  function saveSoon() { if (!SC.wt) SC.wt = setTimeout(() => { SC.wt = 0; writeStore(); }, 800); }
  function macroFire(k, v) {
    if (!SC.mac || !(k in SC.mac)) return;
    if (SC.stripPaint && SC.stripPaint[k]) SC.stripPaint[k]();
    if (SC.mute || hRestoring) return;                       // a preset, an undo or a morph sets the knobs themselves
    const m = macOf(SC.mac[k]); if (!m) return;
    m.maps.forEach(p => setLive(p.k, p.from + (p.to - p.from) * v));
    if (!lfoOn(k)) litMacro(m.slot, true, 900);               // turned by hand: show what it moves (an LFO would keep them lit)
    saveSoon();
  }

  /* ----- macros */
  const macEd = {};
  /* which knobs are in a macro: the stretch it sweeps, drawn outside the ring, and a tag with its number */
  function knobAng(d, v) { return (d.wrap || d.max - d.min === 360) ? 90 - v : -KN.SWEEP / 2 + clamp((v - d.min) / (d.max - d.min), 0, 1) * KN.SWEEP; }
  function syncMacroMarks() {
    for (const k in rows) {
      const r = rows[k]; if (r.type !== 'slider' || (SC.mac && k in SC.mac)) continue;
      const ins = SC.macros.filter(m => m.maps.some(p => p.k === k)), svg = r.cell.querySelector('.ctl-knob svg'), d = defs[k];
      r.cell.querySelectorAll('.ctl-kmac').forEach(n => n.remove());
      let tag = r.cell.querySelector('.ctl-kmtag');
      r.cell.classList.toggle('ctl-inmac', ins.length > 0);
      if (!ins.length) { if (tag) tag.remove(); continue; }
      const wrapK = d.wrap || d.max - d.min === 360, R = wrapK ? 27 : 38.2;
      ins.forEach(m => {
        const p = m.maps.find(x => x.k === k);
        let a1 = knobAng(d, p.from), a2 = knobAng(d, p.to); if (a1 > a2) [a1, a2] = [a2, a1];
        if (a2 - a1 < 4) { const c = (a1 + a2) / 2; a1 = c - 2; a2 = c + 2; }               // a range of nothing still shows
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('class', 'ctl-kmac'); path.setAttribute('d', karc(R, a1, a2)); path.dataset.slot = m.slot;
        svg.insertBefore(path, svg.querySelector('.ctl-kfill'));
      });
      if (!tag) { tag = el('span', 'ctl-kmtag'); r.cell.appendChild(tag); }
      tag.textContent = 'M' + ins.map(m => m.slot).join('\u00b7');
      tag.title = 'In ' + ins.map(m => '\u201c' + m.name + '\u201d').join(' and ') + ' (right-click the knob to change)';
      tag.setAttribute('aria-label', tag.title);
    }
  }
  /* while a macro is turned or edited, its knobs light up */
  const macLit = {};
  function litMacro(slot, on, ms) {
    const m = macOf(slot); if (!m) return;
    clearTimeout(macLit[slot]);
    m.maps.forEach(p => { const r = rows[p.k]; if (r && r.cell) r.cell.classList.toggle('ctl-machi', on); });
    if (on && ms) macLit[slot] = setTimeout(() => { if (macOpen !== slot) litMacro(slot, false); }, ms);
  }
  let macOpen = 0;
  function macrosChanged(quiet) { writeStore(); renderMacros(); renderStrip(); syncMacroMarks(); if (!quiet) emit('macros', SC.macros.map(m => JSON.parse(JSON.stringify(m)))); }
  function renderMacros() {
    if (!SC.macIn) return;
    for (let i = 1; i <= 8; i++) {
      const r = rows['__mac' + i], m = macOf(i); if (!r) continue;
      r.row.style.display = m ? '' : 'none';
      if (!m) { if (macOpen === i) closeMacEd(); continue; }
      const lb = r.cell.querySelector('.ctl-klbl'); lb.title = m.name + ': click to edit'; lb.firstElementChild.textContent = m.name;
      r.inp.setAttribute('aria-label', m.name); defs['__mac' + i].label = m.name;
      r.cell.classList.toggle('ctl-mempty', !m.maps.length);
    }
    SC.macNote.hidden = SC.macros.length > 0;
    SC.newMacBtn.disabled = SC.macros.length >= 8;
  }
  function newMacro(name) {
    let slot = 1; while (macOf(slot)) slot++;
    if (slot > 8) { flash('Eight macros at most'); return null; }
    const m = { slot, name: String(name || 'Macro ' + slot).slice(0, 30), maps: [] };
    SC.macros.push(m); SC.macros.sort((a, b) => a.slot - b.slot);
    setLive('__mac' + slot, 0); macrosChanged();
    return m;
  }
  function removeMacro(slot) {
    SC.macros = SC.macros.filter(m => m.slot !== slot);
    delete lfos['__mac' + slot]; setLive('__mac' + slot, 0);
    closeMacEd(); macrosChanged(); syncAll(); renderLfoList(); persist();
  }
  function addToMacro(k, slot) {                            // in, or out if it is in already
    const m = macOf(slot), d = defs[k]; if (!m || !d || d.min == null || k in SC.mac) return;
    const i = m.maps.findIndex(p => p.k === k);
    if (i >= 0) { m.maps.splice(i, 1); flash((kWhere(k) ? kWhere(k) + ' \u203a ' : '') + kName(k) + ' out of ' + m.name); }
    else {
      /* from where it is now, half its range towards the far end; placed so that the macro's own position leaves it where it is */
      const span = d.max - d.min, cur = +uiValue(k), mv = +values['__mac' + slot] || 0, s = span * .5 * ((cur - d.min) < span / 2 ? 1 : -1);
      const from = clamp(cur - s * mv, d.min, d.max), to = clamp(from + s, d.min, d.max);
      m.maps.push({ k, from: +from.toFixed(6), to: +to.toFixed(6) });
      flash((kWhere(k) ? kWhere(k) + ' \u203a ' : '') + kName(k) + ' added to ' + m.name);
    }
    macrosChanged();
    if (macOpen === slot) buildMacEd(slot);
  }
  function closeMacEd() { if (!macOpen) return; const ed = macEd[macOpen], was = macOpen; if (ed) ed.hidden = true; macOpen = 0; litMacro(was, false); }
  function toggleMacEd(slot) {
    if (macOpen === slot) { closeMacEd(); return; }
    closeMacEd(); closeTip(); closeEd();
    const r = rows['__mac' + slot];
    if (!macEd[slot]) { macEd[slot] = el('div', 'ctl-lfo-ed ctl-maced'); r.row.parentNode.appendChild(macEd[slot]); }
    macOpen = slot; buildMacEd(slot); litMacro(slot, true);
    below(r.cell, macEd[slot]); macEd[slot].hidden = false; keepInView(macEd[slot]);
  }
  function kWhere(k) {                                     // where a knob lives, as the panel shows it: Tab › Group › Section
    const w = curM && I[k] ? where(curM, k) : null;
    return w ? w.path : '';
  }
  function buildMacEd(slot) {
    const ed = macEd[slot], m = macOf(slot); if (!ed || !m) return;
    ed.innerHTML = '';
    /* the head: the name, typed straight into, then delete (twice) and close */
    const head = el('div', 'ctl-mehead');
    const nf = el('input', 'ctl-mename'); nf.type = 'text'; nf.maxLength = 30; nf.value = m.name; nf.setAttribute('aria-label', 'Name of the macro'); nf.title = 'Rename';
    nf.addEventListener('input', () => { const n = nf.value.trim(); if (n) { m.name = n; writeStore(); renderMacros(); renderStrip(); syncMacroMarks(); emit('macros', SC.macros.map(q => JSON.parse(JSON.stringify(q)))); } });
    nf.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') nf.blur(); else if (e.key === 'Escape') closeMacEd(); });
    const del = el('button', 'ctl-vicon ctl-vdel', ICON_TRASH); del.title = 'Delete macro'; del.setAttribute('aria-label', 'Delete ' + m.name);
    del.addEventListener('click', () => {
      if (del.dataset.arm) { removeMacro(slot); return; }
      del.dataset.arm = '1'; del.classList.add('ctl-arm'); del.title = 'Click again to delete';
      setTimeout(() => { if (del.isConnected) { delete del.dataset.arm; del.classList.remove('ctl-arm'); del.title = 'Delete macro'; } }, 2500);
    });
    const x = el('button', 'ctl-vicon', ICON_HIDE); x.title = 'Close'; x.setAttribute('aria-label', 'Close'); x.addEventListener('click', closeMacEd);
    head.append(nf, del, x); ed.appendChild(head);
    if (!m.maps.length) { ed.appendChild(el('div', 'ctl-note ctl-mempty-note', 'Right-click a knob anywhere in the panel (or press and hold it) and choose ' + esc(m.name) + '.')); return; }
    /* one row to a knob: where it lives over its name, then its value at 0% and at 100% of the macro */
    const cols = el('div', 'ctl-mcols', '<span>At 0%</span><span>At 100%</span>'); ed.appendChild(cols);
    m.maps.forEach(p => {
      const d = defs[p.k]; if (!d) return;
      const row = el('div', 'ctl-mrow'), nm = el('div', 'ctl-mname'), path = kWhere(p.k);
      nm.innerHTML = (path ? '<small></small>' : '') + '<b></b>';
      if (path) nm.firstChild.textContent = path;
      nm.lastChild.textContent = kName(p.k);
      nm.title = (path ? path + ' › ' : '') + kName(p.k);
      row.appendChild(nm);
      const fmt = (rows[p.k] && rows[p.k].fmt) || (v => (+v).toFixed(2));
      const apply = () => { const v = +values['__mac' + slot] || 0; setLive(p.k, p.from + (p.to - p.from) * v); writeStore(); syncMacroMarks(); litMacro(slot, true); emit('macros', SC.macros.map(q => JSON.parse(JSON.stringify(q)))); };   // [project] emit: a host keeps the ranges
      ['from', 'to'].forEach(w => {
        const kn = makeKnob({ label: kName(p.k) + (w === 'from' ? ' at 0%' : ' at 100%'), min: d.min, max: d.max, step: d.step, wrap: d.wrap, neutral: d.neutral, lfo: false, fmt,
          get: () => p[w], set: v => { p[w] = v; apply(); } });
        row.appendChild(kn.cell);
      });
      const out = el('button', 'ctl-vicon ctl-vdel', ICON_HIDE); out.title = 'Take it out of the macro'; out.setAttribute('aria-label', 'Take ' + kName(p.k) + ' out of ' + m.name);
      out.addEventListener('click', () => addToMacro(p.k, slot)); row.appendChild(out);
      ed.appendChild(row);
    });
  }
  if (SC.macIn) {
    for (let i = 1; i <= 8; i++) {
      const r = rows['__mac' + i]; if (!r) continue;
      r.cell.querySelector('.ctl-klbl').addEventListener('click', () => toggleMacEd(i));
      r.cell.addEventListener('pointerenter', () => litMacro(i, true)); r.cell.addEventListener('pointerleave', () => { if (macOpen !== i) litMacro(i, false); });
    }
    SC.newMacBtn.addEventListener('click', () => { const m = newMacro(); if (m) toggleMacEd(m.slot); });
    renderMacros(); syncMacroMarks();
  }

  /* the knob menu: right-click a knob (press and hold on touch) to put it in a macro */
  const cmenu = el('div', 'ctl-keys-pop ctl-cmenu'); cmenu.setAttribute('role', 'menu'); cmenu.hidden = true; root.appendChild(cmenu);
  function closeCmenu() { cmenu.hidden = true; }
  function openCmenu(k, cell) {
    if (!SC.macIn) return;
    closeTip(); closeEd(); closeMacEd();
    cmenu.innerHTML = '';
    const h = el('div', 'ctl-sub'), wh = kWhere(k); h.textContent = (wh ? wh + ' \u203a ' : '') + kName(k); cmenu.appendChild(h);
    SC.macros.forEach(m => {
      const inIt = m.maps.some(p => p.k === k);
      const b = el('button', 'ctl-mitem', '<span></span><kbd>' + (inIt ? '✓' : '') + '</kbd>'); b.setAttribute('role', 'menuitemcheckbox'); b.setAttribute('aria-checked', inIt ? 'true' : 'false');
      b.firstChild.textContent = m.name;
      b.addEventListener('click', () => { closeCmenu(); addToMacro(k, m.slot); });
      cmenu.appendChild(b);
    });
    if (SC.macros.length < 8) {
      const b = el('button', 'ctl-mitem', '<span>New macro with it</span>'); b.setAttribute('role', 'menuitem');
      b.addEventListener('click', () => { closeCmenu(); const m = newMacro(); if (m) addToMacro(k, m.slot); });
      cmenu.appendChild(b);
    }
    cmenu.hidden = false;
    const rr = root.getBoundingClientRect(), a = cell.getBoundingClientRect(), h2 = cmenu.offsetHeight;
    let top = a.bottom - rr.top + 4; if (top + h2 > rr.height - 8) top = a.top - rr.top - h2 - 4;
    cmenu.style.top = Math.max(8, top) + 'px';
    const f = cmenu.querySelector('.ctl-mitem'); if (f) f.focus();
  }
  const menuKey = t => {                                    // the key of a knob that can go in a macro
    if (!SC.macIn || editing || !t.closest) return null;
    const cell = t.closest('.ctl-kcell'), row = cell && cell.parentNode;
    if (!row || !row.classList.contains('ctl-krow') || t.closest('.ctl-lfo-ed') || t.closest('.ctl-kseg')) return null;
    const k = row.dataset.k, d = defs[k];
    return d && d.min != null && !(k in SC.mac) && rows[k] && rows[k].type === 'slider' ? { k, cell } : null;
  };
  root.addEventListener('contextmenu', e => {
    if (e.defaultPrevented) return;
    const m = menuKey(e.target); if (!m) return;
    e.preventDefault(); openCmenu(m.k, m.cell);
  });
  let lp = null;
  root.addEventListener('pointerdown', e => {
    if (!cmenu.hidden && !cmenu.contains(e.target)) closeCmenu();
    if (e.pointerType === 'mouse') return;
    const m = menuKey(e.target); if (!m) return;
    lp = { x: e.clientX, y: e.clientY, id: e.pointerId, t: setTimeout(() => { lp = null; openCmenu(m.k, m.cell); if (navigator.vibrate) navigator.vibrate(8); }, 550) };
  }, true);
  const lpEnd = e => { if (lp && e.pointerId === lp.id) { clearTimeout(lp.t); lp = null; } };
  root.addEventListener('pointermove', e => { if (lp && e.pointerId === lp.id && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 8) lpEnd(e); }, true);
  root.addEventListener('pointerup', lpEnd, true); root.addEventListener('pointercancel', lpEnd, true);
  KA(document, 'pointerdown', e => { if (!cmenu.hidden && !root.contains(e.target)) closeCmenu(); }, true);
  cmenu.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeCmenu(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const it = [...cmenu.querySelectorAll('.ctl-mitem')], i = it.indexOf(document.activeElement);
      e.preventDefault(); const n = it[(i + (e.key === 'ArrowDown' ? 1 : -1) + it.length) % it.length]; if (n) n.focus();
    }
  });

  /* ----- scenes */
  const sceneVals = () => { const v = snapshot(); keep.forEach(k => delete v[k]); return v; };
  function scenesChanged() { writeStore(); renderScenes(); renderSetlist(); renderStrip(); syncDynReacts(); emit('scenes', SC.scenes.map(s => ({ id: s.id, name: s.name }))); }
  function saveScene(name) {
    let n = 1; while (SC.scenes.some(s => s.name === 'Scene ' + n)) n++;
    const s = { id: newId('s'), name: String(name || 'Scene ' + n).slice(0, 40), values: sceneVals(), lfos: JSON.parse(JSON.stringify(lfos)) };
    SC.scenes.push(s); SC.cur = s.id; scenesChanged(); flash('Saved “' + s.name + '”');
    return s;
  }
  function mixHex(a, b, t) {
    const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), x = p(a), y = p(b);
    return '#' + x.map((c, i) => Math.round(c + (y[i] - c) * t).toString(16).padStart(2, '0')).join('');
  }
  const HEX = /^#[0-9a-f]{6}$/i;
  function goScene(id, T) {
    const s = SC.scenes.find(x => x.id === id); if (!s) return;
    T = T == null ? +values.__morph || 0 : T;
    histHint('Go to ' + s.name);
    const to = Object.assign({}, defaults, s.values), from = {};
    keep.forEach(k => delete to[k]);
    Object.keys(to).forEach(k => { if (k in values) from[k] = uiValue(k); });
    lfos = JSON.parse(JSON.stringify(s.lfos || {})); renderLfoList(); closeEd();
    SC.cur = s.id; renderScenes(); renderStrip();
    SC.morph = { s, from, to, t: 0, T: Math.max(0, T), last: {} };
    if (!(T > 0)) morphStep(1);
  }
  function morphStep(u) {
    const M = SC.morph, e = u * u * (3 - 2 * u);
    SC.mute++;
    try {
      for (const k in M.from) {
        if (k in M.last && base[k] !== M.last[k]) { delete M.from[k]; continue; }    // someone turned it meanwhile: it is theirs
        const a = M.from[k], b = M.to[k], d = defs[k] || {}, r = rows[k];
        let v;
        if (typeof a === 'number' && typeof b === 'number' && d.min != null && !(r && r.type === 'chips')) {
          v = (d.wrap || d.max - d.min === 360) ? a + kwrap(b - a) * e : a + (b - a) * e;
          if (d.wrap || d.max - d.min === 360) v = d.min + ((((v - d.min) % 360) + 360) % 360);
        } else if (typeof a === 'string' && HEX.test(a) && HEX.test(b)) v = u >= 1 ? b : mixHex(a, b, e);
        else v = e >= .5 ? b : a;
        setLive(k, v); M.last[k] = base[k];
      }
    } finally { SC.mute--; }
    if (u >= 1) {
      SC.morph = null; activePreset = null; refreshPresetChips(); syncAll(); persist();
      trigger('scene'); emit('scene', M.s.id, M.s.name);
    }
  }
  function renameScene(s, btn) {
    const inp = el('input', 'ctl-field ctl-vname'); inp.type = 'text'; inp.maxLength = 40; inp.value = s.name; inp.setAttribute('aria-label', 'Name of the scene');
    btn.replaceWith(inp); inp.focus(); inp.select();
    let done = false;
    const end = ok => { if (done) return; done = true; const n = inp.value.trim(); if (ok && n && n !== s.name) { s.name = n; scenesChanged(); } else renderScenes(); };
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); });
    inp.addEventListener('blur', () => end(true));
  }
  function renderScenes() {
    if (!SC.scList) return;
    SC.scList.innerHTML = '';
    if (!SC.scenes.length) return;                        // what scenes are: the group's (i)
    SC.scenes.forEach(s => {
      const row = el('div', 'ctl-view'), go = el('button', 'ctl-vgo');
      go.textContent = s.name; go.title = 'Morph to this scene. Double-click to rename.'; go.setAttribute('aria-pressed', SC.cur === s.id ? 'true' : 'false');
      go.addEventListener('click', () => goScene(s.id));
      go.addEventListener('dblclick', e => { e.preventDefault(); renameScene(s, go); });
      const upd = el('button', 'ctl-vicon', ICON_RESAVE); upd.title = 'Save the panel as it is now into “' + s.name + '”'; upd.setAttribute('aria-label', 'Update ' + s.name);
      upd.addEventListener('click', () => { s.values = sceneVals(); s.lfos = JSON.parse(JSON.stringify(lfos)); scenesChanged(); flash('Updated “' + s.name + '”'); });
      const del = el('button', 'ctl-vicon ctl-vdel', ICON_HIDE); del.title = 'Delete'; del.setAttribute('aria-label', 'Delete ' + s.name);
      del.addEventListener('click', () => {
        if (del.dataset.arm) { SC.scenes = SC.scenes.filter(x => x !== s); scenesChanged(); return; }
        del.dataset.arm = '1'; del.classList.add('ctl-arm'); del.title = 'Click again to delete';
        setTimeout(() => { if (del.isConnected) { delete del.dataset.arm; del.classList.remove('ctl-arm'); del.title = 'Delete'; } }, 2500);
      });
      row.append(go, upd, del); SC.scList.appendChild(row);
    });
  }

  /* ----- setlist */
  const unitSec = () => (values.__slunit === 'sec' ? 1 : 4 * 60 / Math.max(1, +values.__tempo || 120));   // seconds in one unit: a bar, or a second
  const playable = () => SC.steps.filter(st => SC.scenes.some(s => s.id === st.scene));
  SC.pos = -1;
  function slGo(i) {
    const list = playable(); if (!list.length) return;
    SC.pos = ((i % list.length) + list.length) % list.length;
    const st = list[SC.pos];
    goScene(st.scene, st.morph * unitSec());
    if (SC.pl) SC.pl.t = 0;
    renderSetlist(); renderStrip();
  }
  function slPlay(i) {
    if (!playable().length) { flash('Save scenes and add steps first'); return; }
    SC.pl = { t: 0 }; slGo(i || 0); emit('setlist', true);
  }
  function slStop() { if (!SC.pl) return; SC.pl = null; renderSetlist(); renderStrip(); emit('setlist', false); }
  function slToggle() { if (SC.pl) slStop(); else slPlay(0); }
  function slNext() {
    const n = playable().length; if (!n) return;
    if (SC.pl && SC.pos >= n - 1 && values.__slloop === 'off') { slStop(); return; }
    slGo(SC.pos + 1);
  }
  SC.tick = dt => {
    if (SC.morph) { const M = SC.morph; M.t += dt; morphStep(M.T > 0 ? Math.min(1, M.t / M.T) : 1); }
    if (SC.pl) {
      const st = playable()[SC.pos];
      if (!st) { slStop(); return; }
      SC.pl.t += dt;
      if (SC.pl.t >= (st.morph + st.hold) * unitSec()) slNext();
      if (SC.pl && SC.progress) SC.progress.style.width = Math.min(100, 100 * SC.pl.t / Math.max(.01, (st.morph + st.hold) * unitSec())) + '%';
    }
  };
  function scenePick(anchor, cur, pick) {                    // a small list of the scenes, under the step's name
    cmenu.innerHTML = '';
    SC.scenes.forEach(s => {
      const b = el('button', 'ctl-mitem', '<span></span><kbd>' + (s.id === cur ? '✓' : '') + '</kbd>'); b.firstChild.textContent = s.name;
      b.addEventListener('click', () => { closeCmenu(); pick(s.id); }); cmenu.appendChild(b);
    });
    cmenu.hidden = false;
    const rr = root.getBoundingClientRect(), a = anchor.getBoundingClientRect();
    let top = a.bottom - rr.top + 4; if (top + cmenu.offsetHeight > rr.height - 8) top = a.top - rr.top - cmenu.offsetHeight - 4;
    cmenu.style.top = Math.max(8, top) + 'px';
    const f = cmenu.querySelector('.ctl-mitem'); if (f) f.focus();
  }
  function renderSetlist() {
    if (!SC.slList) return;
    SC.slList.innerHTML = ''; SC.progress = null;
    SC.playBtn.textContent = SC.pl ? 'Stop' : 'Play';
    SC.playBtn.classList.toggle('ctl-on', !!SC.pl);
    if (!SC.steps.length) return;                         // how the setlist works: the group's (i)
    const unit = values.__slunit === 'sec' ? 's' : 'bars', list = playable();
    SC.steps.forEach((st, i) => {
      const s = SC.scenes.find(x => x.id === st.scene), on = !!SC.pl && list[SC.pos] === st;
      const row = el('div', 'ctl-slrow' + (on ? ' ctl-on' : '') + (s ? '' : ' ctl-slgone'));
      const n = el('span', 'ctl-slnum'); n.textContent = i + 1;
      const pick = el('button', 'ctl-slpick'); pick.textContent = s ? s.name : 'Scene deleted'; pick.title = 'Choose the scene. Double-click to go there now.';
      pick.addEventListener('click', () => scenePick(pick, st.scene, id => { st.scene = id; writeStore(); renderSetlist(); }));
      pick.addEventListener('dblclick', () => { const j = list.indexOf(st); if (j >= 0) slGo(j); });
      const num = (key, label) => {
        const w = el('label', 'ctl-slfield'), f = el('input', 'ctl-num');
        f.type = 'number'; f.min = key === 'hold' ? 0 : 0; f.max = 999; f.step = unit === 's' ? .5 : 1; f.value = st[key];
        f.setAttribute('aria-label', label + ' (' + unit + ')');
        f.addEventListener('change', () => { const v = parseFloat(f.value); if (isFinite(v) && v >= 0) { st[key] = v; writeStore(); } else f.value = st[key]; });
        f.addEventListener('keydown', e => e.stopPropagation());
        const t = el('span'); t.textContent = label; w.append(f, t); return w;
      };
      const up = el('button', 'ctl-vicon', '↑'); up.title = 'Earlier'; up.setAttribute('aria-label', 'Move step ' + (i + 1) + ' earlier'); up.disabled = i === 0;
      up.addEventListener('click', () => { SC.steps.splice(i - 1, 0, SC.steps.splice(i, 1)[0]); writeStore(); renderSetlist(); });
      const del = el('button', 'ctl-vicon ctl-vdel', ICON_HIDE); del.title = 'Remove step'; del.setAttribute('aria-label', 'Remove step ' + (i + 1));
      del.addEventListener('click', () => { SC.steps.splice(i, 1); writeStore(); renderSetlist(); renderStrip(); });
      row.append(n, pick, num('morph', 'morph'), num('hold', 'hold'), up, del);
      if (on) { const bar = el('i', 'ctl-slprog'); row.appendChild(bar); SC.progress = bar; }
      SC.slList.appendChild(row);
    });
    const u = el('p', 'ctl-note ctl-slunit'); u.textContent = 'Morph and hold are in ' + (unit === 's' ? 'seconds' : 'bars') + '.'; SC.slList.appendChild(u);
  }
  if (SC.slIn) {
    SC.saveScBtn.addEventListener('click', () => saveScene());
    SC.addStepBtn.addEventListener('click', () => {
      if (!SC.scenes.length) { flash('Save a scene first'); return; }
      const last = SC.steps[SC.steps.length - 1], next = last ? SC.scenes[(SC.scenes.findIndex(s => s.id === last.scene) + 1) % SC.scenes.length] : SC.scenes[0];
      const sec = values.__slunit === 'sec';
      SC.steps.push({ id: newId('t'), scene: next.id, morph: last ? last.morph : (sec ? 4 : 2), hold: last ? last.hold : (sec ? 15 : 8) });
      writeStore(); renderSetlist(); renderStrip();
    });
    SC.playBtn.addEventListener('click', slToggle);
    listeners.change.push(k => { if (k === '__slunit') renderSetlist(); });
    renderScenes(); renderSetlist();
  }

  /* every scene, like every saved view, is something a trigger can do */
  function syncDynReacts() {
    if (!SC.react0) return;
    REACTS.splice(SC.react0);
    SC.scenes.forEach(s => REACTS.push(['scene:' + s.id, 'Go to scene “' + s.name + '”', () => goScene(s.id)]));
    camViews.forEach(v => REACTS.push(['view:' + v.id, 'Jump to “' + v.name + '”', () => goView(v.id)]));
    renderRules();
  }
  syncDynReacts();

  /* ----- above the floating bar: the macro knobs, and the setlist's transport */
  SC.stripPaint = {};
  if (dockEl && SC.on) { SC.strip = el('div', 'ctl-mstrip'); makeFloat('macros', SC.strip, 'Macros', () => SC.macros.length); }
  function renderStrip() {
    const sp = SC.strip; if (!sp) return;
    sp.innerHTML = ''; SC.stripPaint = {};
    SC.macros.forEach(m => {
      const k = '__mac' + m.slot;
      const kn = makeKnob({ label: m.name, min: 0, max: 1, step: .001, lfo: false, fmt: v => Math.round(v * 100) + '%',
        get: () => uiValue(k), set: v => { values[k] = base[k] = v; persist(); fire(k, v); paintRow(k); } });
      kn.lbl.addEventListener('click', () => { if (opt.onMacro) { opt.onMacro(m.slot); return; } setHidden(false); showTab('__scenes'); if (macOpen !== m.slot) toggleMacEd(m.slot); });   // [project] onMacro
      SC.stripPaint[k] = kn.paint; sp.appendChild(kn.cell);
      kn.cell.addEventListener('pointerenter', () => litMacro(m.slot, true)); kn.cell.addEventListener('pointerleave', () => { if (macOpen !== m.slot) litMacro(m.slot, false); });
    });
    if (playable().length) {
      const t = el('div', 'ctl-mtrans'), cur = SC.scenes.find(s => s.id === SC.cur);
      const pb = el('button', 'ctl-bicon', SC.pl ? ICON_STOP : ICON_PLAY); pb.setAttribute('aria-label', SC.pl ? 'Stop the setlist' : 'Play the setlist'); pb.title = pb.getAttribute('aria-label');
      pb.addEventListener('click', slToggle);
      const nm = el('span', 'ctl-mscene'); nm.textContent = cur ? cur.name : 'Setlist';
      const nx = el('button', 'ctl-bicon', ICON_NEXT); nx.setAttribute('aria-label', 'Next step'); nx.title = 'Next step';
      nx.addEventListener('click', slNext);
      t.append(pb, nm, nx); sp.appendChild(t);
    }
    if (!sp.children.length) {                                // [dock] Macros on but none made yet
      const n = el('div', 'ctl-mnone', 'No macros yet. Right-click a knob in the panel and add it to a macro.');
      sp.appendChild(n);
    }
    syncDock();
  }
  renderStrip();

  /* settings out and in carry these too */
  function scenesImport(d) {
    if (!SC.on) return;
    if (Array.isArray(d.macros)) { SC.macros = d.macros.filter(m => m && m.slot >= 1 && m.slot <= 8 && Array.isArray(m.maps)); closeMacEd(); macrosChanged(); }
    if (Array.isArray(d.scenes)) { SC.scenes = d.scenes.filter(s => s && s.id && s.values); }
    if (Array.isArray(d.setlist)) { slStop(); SC.steps = d.setlist.filter(s => s && s.id); }
    if (d.scenes || d.setlist) scenesChanged();
  }

  /* ------------------------------------------------------------ api ---- */
  function syncAll() {
    for (const k in rows) {
      const r = rows[k], v = uiValue(k);
      if (r.type === 'slider') { r.inp.value = v; r.paint(); if (r.lbtn) r.lbtn.dataset.on = lfoOn(k) ? '1' : '0'; }
      else if (r.type === 'chips') syncChips(k);
      else if (r.type === 'color') r.inp.value = v;
      else if (r.type === 'text' && document.activeElement !== r.inp) r.inp.value = v;
    }
  }
  function setValue(k, v, silent) {
    if (!(k in values)) return;
    values[k] = base[k] = v;
    const r = rows[k];
    if (r) {
      if (r.type === 'slider') { r.inp.value = v; r.paint(); }
      else if (r.type === 'chips') syncChips(k);
      else if (r.type === 'color' || r.type === 'text') { r.inp.value = v; if (r.onset) r.onset(); }
    }
    persist();
    if (!silent) fire(k, v);
  }
  function exportJson(name){
    const data = { format: 'ctl-panel', version: 1, saved: new Date().toISOString(),
                   storageKey: opt.storageKey, values: snapshot(), lfos, rules, user: userPresets };
    if (camViews.length) data.views = camViews;
    if (SC.on) { data.macros = SC.macros; data.scenes = SC.scenes; data.setlist = SC.steps; }
    if (layout) data.layout = layout;

    return data;
  }
  function importJson(data, all){                          // [quiet] 2026-12-16: all (a file a person loads) = everything in the file, and no LFO left running from before
    if (!data || typeof data !== 'object') return false;
    if (data.format === 'ctl-layout') { useLayout(data.layout); flash('Layout imported'); return true; }
    if (data.layout) useLayout(data.layout);
    if (Array.isArray(data.views)) { camViews = data.views.filter(v => v && v.id && v.view); viewsChanged(); }
    scenesImport(data);
    histHint('Imported settings');
    const vals = data.values || data;                       // accept a bare values object too
    applyValues(Object.assign({}, defaults, vals), null, all);
    if (data.lfos || all) { lfos = data.lfos || {}; closeEd(); renderLfoList(); }
    if (Array.isArray(data.rules)) { rules = data.rules; renderRules(); }
    if (Array.isArray(data.user)) { userPresets = data.user; renderUser(); }
    persist(); syncAll();
    return true;
  }

  /* [surface] the black rail: Search, Presets, Engine, Audio, Pointer, Events, Macro, FX, Post, Render and, at the foot, History. Each section
     holds one or more of the panel's tabs; with more than one, their names are a strip that stays put while the rest scrolls */
  {
    const S = (d) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
    const IC = {
      search: S('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
      presets: S('<path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="M3 13l9 5 9-5"/>'),
      engine: S('<path d="M4 7h9M18 7h2M4 17h4M13 17h7"/><circle cx="15.5" cy="7" r="2.2"/><circle cx="10.5" cy="17" r="2.2"/>'),
      audio: S('<path d="M4 10v4h4l5 4V6L8 10Z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/>'),
      pointer: S('<path d="M6 3.5l12 7-5.2 1.4 3 5.6-2.6 1.4-3-5.6L6 17Z"/>'),
      events: S('<path d="M13 3 5.5 13.5H11L10 21l7.5-10.5H12L13 3Z"/>'),
      macro: S('<circle cx="12" cy="12" r="7.5"/><path d="M12 12l3.5-3.5"/><path d="M12 4.5v1.5M19.5 12H18M6 12H4.5"/>'),
      fx: S('<path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3Z"/><path d="M18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8L18 15Z"/>'),
      post: S('<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor"/>'),
      render: S('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M9 20h6M12 16v4"/>'),
      history: S('<path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4v4h4"/><path d="M12 8v4l3 2"/>'),
    };
    const OWN = Object.fromEntries(Object.entries(opt.railNames || {}).filter(([k]) => !IC[k]));   // [studio] 2026-12-23 railNames with an id of the page's own = a rail section of its own, before the kit's
    const NAMES = Object.assign({}, OWN, { search: 'Search', presets: 'Presets', engine: 'Engine', audio: 'Sound', pointer: 'Pointer', events: 'Events', macro: 'Macro', fx: 'FX', post: 'Post', render: 'Render', history: 'History' }, opt.railNames || {});   // [project] railNames / railIcons rename a section
    Object.assign(IC, opt.railIcons || {});
    const camTabId = () => camBtn && tabIds.find(t => t === 'camera' || /^camera$/i.test(String(tabName(t) || '').trim()));
    const secOf = id => {
      if (id === 'presets') return 'presets';
      { const own = String(id).split('-')[0]; if (OWN[own]) return own; }      // [studio] tab 'gallery' and 'gallery-fx' both sit in the section 'gallery'
      if (HIDE_TAB.has(id)) return '';                             // [project] a hidden tab belongs to no section
      if (QS && id && id === camTabId()) return 'camera';         // [quiet] the camera's tab belongs to the camera button alone
      if (id === '__scenes' || (opt.side === 'left' && id === 'macro')) return 'macro';   // [project] the project's Macro tab
      if (id === 'render') return 'render';
      if (id === 'pointer' || id === 'events') return id;
      const n = (id + ' ' + ((ORIG.names && ORIG.names['t:' + id]) || (tabBtnOf(id) || {}).textContent || '')).toLowerCase();
      if (/glitch|cfx|track/.test(n)) return 'fx';
      if (/sound|audio/.test(n)) return 'audio';
      if (/post|finish|tone|grade/.test(n)) return 'post';
      return 'engine';
    };
    const rail = el('nav', 'cs-rail'); rail.setAttribute('aria-label', 'Sections');
    const btn = {};
    Object.keys(NAMES).forEach(s => {
      if (s === 'history') rail.appendChild(el('div', 'cs-gap'));
      const b = el('button', 'cs-rb', IC[s] + '<span class="cs-rl">' + NAMES[s] + '</span>'); b.title = NAMES[s]; b.setAttribute('aria-label', NAMES[s]); b.dataset.sec = s;
      b.addEventListener('click', () => setSec(s)); rail.appendChild(b); btn[s] = b;
    });
    const tag = el('div', 'cs-tag'); rail.insertBefore(tag, rail.querySelector('.cs-gap'));
    /* no header: More, Expand and the panel's own open/close live at the foot of the rail. Closed, the rail stays */
    const PANEL_IC = S('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M14.5 4.5v15"/>');
    const hideB = root.querySelector('.ctl-hide');
    { const k = root.querySelector('.ctl-keys'); if (k) { k.hidden = true; k.style.display = 'none'; } }   // [project] no More: the panel builder outside the page does that now
    [QS ? null : root.querySelector('.ctl-fold'), hideB].forEach(b => { if (b) { b.classList.add('cs-rb', 'cs-tool'); rail.appendChild(b); } });   // [quiet] 2026-12-08: the fold button sits at the panel's top right instead
    hideB.innerHTML = PANEL_IC + '<span class="cs-rl">Panel</span>';
    /* the rail can be wider, with each icon's name beside it (kept for every experiment) */
    { const WIDE = 'cs-rail-wide', wb = el('button', 'cs-rb cs-tool cs-widen');
      const wide = () => { try { return localStorage.getItem(WIDE) === '1'; } catch (e) { return false; } };
      const sync = () => { const w = wide(); root.classList.toggle('cs-wide', w); wb.innerHTML = S(w ? '<path d="M14 7l-5 5 5 5"/><path d="M19 7l-5 5 5 5"/>' : '<path d="M10 7l5 5-5 5"/><path d="M5 7l5 5-5 5"/>') + '<span class="cs-rl">' + (w ? 'Narrow' : 'Wide') + '</span>';
        wb.title = w ? 'Hide the names' : 'Show the names'; wb.setAttribute('aria-label', wb.title); wb.setAttribute('aria-pressed', w ? 'true' : 'false'); };
      wb.addEventListener('click', () => { try { localStorage.setItem(WIDE, wide() ? '0' : '1'); } catch (e) {} sync(); requestAnimationFrame(() => window.dispatchEvent(new Event('resize'))); });
      rail.insertBefore(wb, hideB); sync();
      CS.wide = v => { if (v === undefined) return root.classList.contains('cs-wide'); if (!!v !== root.classList.contains('cs-wide')) { try { localStorage.setItem(WIDE, v ? '1' : '0'); } catch (e) {} sync(); requestAnimationFrame(() => window.dispatchEvent(new Event('resize'))); } return !!v; };   // [project]
    }
    const syncHide = () => { const h = root.classList.contains('ctl-hidden'); hideB.setAttribute('aria-label', h ? 'Show panel' : 'Hide panel'); hideB.title = h ? 'Show panel (H)' : 'Hide panel (H)'; hideB.setAttribute('aria-pressed', h ? 'false' : 'true'); };
    new MutationObserver(syncHide).observe(root, { attributes: true, attributeFilter: ['class'] }); syncHide();
    rail.addEventListener('click', e => { const b = e.target.closest('.cs-rb'); if (b && b !== hideB && root.classList.contains('ctl-hidden')) setHidden(false); }, true);
    /* [surface] the camera: a button on the rail instead of the round one on the canvas. On: the view moves freely and
       the panel shows the camera's settings (a tab called Camera, else the group called Camera or View) */
    if (camBtn) {
      camBtn.className = 'cs-rb cs-cam'; camBtn.remove(); camBtn.insertAdjacentHTML('beforeend', '<span class="cs-rl">Camera</span>');
      rail.insertBefore(camBtn, rail.querySelector('.cs-gap'));
      camBtn.title = 'Camera: move the view freely and see its settings (or hold Ctrl)';
      const isCam = n => /^(camera|view)$/i.test(String(n || '').trim());
      let camBack = null;
      CS.camOff = () => { if (sec === 'camera') setSec(camBack && camBack !== 'camera' ? camBack : 'engine'); };
      camBtn.addEventListener('click', () => {
        if (!camOn) { if (QS && sec === 'camera') setSec(camBack && camBack !== 'camera' ? camBack : 'engine'); return; }   // [quiet] off again: back where you were
        if (QS) camBack = sec;
        const gs = groups.filter(g => isCam(g.name));
        const tid = tabIds.find(t => t === 'camera' || isCam(tabName(t))) || (gs[0] && gs[0].tab);
        if (!tid || !panes[tid]) return;
        setHidden(false); showTab(tid);
        const g = gs.find(g => g.tab === tid);
        if (g) { if (!g.sec.classList.contains('ctl-open')) g.sec.querySelector('.ctl-ghead').click();
          requestAnimationFrame(() => { sc.scrollTop = Math.max(0, g.sec.offsetTop - (tabBar.offsetHeight || 0) - 8); }); }
      });
    }
    root.appendChild(toastEl);
    const headEl = root.querySelector('.ctl-head');
    /* one column that scrolls: the name, the search field, the strip of tabs (it sticks), the controls */
    const sc = el('div', 'cs-scroll');
    root.insertBefore(rail, headEl); root.insertBefore(sc, headEl);
    const move = []; for (let n = headEl; n && n !== body; n = n.nextElementSibling) move.push(n);
    move.push(body); move.forEach(x => sc.appendChild(x));
    scrollBox = sc;
    /* history is a section: undo and redo above the list of steps */
    histPop.querySelector('.ctl-hist-head').append(undoBtn, redoBtn);
    /* the keys, at the foot of Presets with the settings */
    const pin = (panes.presets && panes.presets.querySelector('.ctl-presets')) || panes[tabIds[0]];
    if (pin && (opt.foot !== false || panes.presets)) pin.append(el('div', 'ctl-kline', 'Keyboard'), keysFoot);   // [studio] foot: false: only on a Presets tab
    else if (opt.foot === false) keysFoot.remove();
    let sec = '', back = 'engine', quiet = false; const last = {};
    const tabsIn = s => tabIds.filter(t => secOf(t) === s);
    CS.sub = () => {};                                       // no line under a name any more
    function paint() {
      root.dataset.sec = sec;
      Object.keys(btn).forEach(s => { btn[s].setAttribute('aria-current', s === sec ? 'true' : 'false'); if (s !== 'search' && s !== 'history') btn[s].hidden = !tabsIn(s).length; });
      tag.textContent = NAMES[sec] || (sec === 'camera' ? 'Camera' : '');
      if (camBtn && QS) camBtn.setAttribute('aria-current', sec === 'camera' ? 'true' : 'false');
      let k = 0;
      tabBar.querySelectorAll('.ctl-tab').forEach(b => { const on = secOf(b.dataset.tab) === sec; b.classList.toggle('cs-off', !on); if (on) k++; });
      root.classList.toggle('cs-onetab', k <= 1);
      CS.sub(); if (CS.clip) CS.clip();
    }
    const leave = () => {
      quiet = true;
      if (sec === 'history' && !histPop.hidden) toggleHist(false);
      if (sec === 'search' && findIn.value) closeFind();
      quiet = false;
    };
    function setSec(s) {
      if (s === 'search' || s === 'history') {
        if (sec === s) { if (s === 'search') findIn.focus(); else setSec(back); return; }    // History again: back to where you were
        if (sec !== 'search' && sec !== 'history') back = sec;
        leave(); sec = s; paint(); sc.scrollTop = 0;
        if (s === 'history') { quiet = true; toggleHist(true); quiet = false; } else { findIn.focus(); runFind(); }
        return;
      }
      const ids = tabsIn(s); if (!ids.length) return;
      showTab(ids.includes(last[s]) ? last[s] : ids[0]);       // CS.tab does the rest
    }
    CS.tab = id => { const s = secOf(id); last[s] = id; leave(); sec = back = s; paint();
      const tb = tabBar.querySelector('.ctl-tab[aria-selected="true"]');           // keep the chosen tab in view in the one-line strip
      if (tb) requestAnimationFrame(() => { const l = tb.offsetLeft - 12, r = tb.offsetLeft + tb.offsetWidth + 12;
        if (l < tabBar.scrollLeft) tabBar.scrollLeft = l; else if (r > tabBar.scrollLeft + tabBar.clientWidth) tabBar.scrollLeft = r - tabBar.clientWidth; }); };
    CS.find = open => { if (quiet) return; if (open) { if (sec !== 'search') setSec('search'); } else if (sec === 'search') setSec(back); };
    CS.histOff = () => { if (!quiet && sec === 'history') setSec(back); };
    CS.paint = paint;
    /* [quiet] the rail's icons as small clusters of dots, and a head: the name on two lines at the left, tempo and frame
       rate as quiet chips at the right (tempo opens Tempo & LFOs, the frame rate opens Quality) */
    if (QS) {
      // the rail keeps its line icons (the dot clusters were too abstract); the quiet CSS thins and dims them
      const full = String(opt.title || ''), m = full.match(/^(Confluence)\s+(.*)$/);
      const top = el('div', 'qs-top', '<div class="qs-name">' + (m ? esc(m[1]) + '<br>' + esc(m[2]) : esc(full)) + '</div><div class="qs-chips"></div>');
      const chips = top.querySelector('.qs-chips');
      const openGroup = re => { const g = groups.find(g => re.test(String(g.name))); if (!g) return; setHidden(false); showTab(g.tab);
        if (!g.sec.classList.contains('ctl-open')) g.sec.querySelector('.ctl-ghead').click();
        requestAnimationFrame(() => { sc.scrollTop = Math.max(0, g.sec.offsetTop - 60); }); };
      const tempoC = el('button', 'qs-chip'), fpsC = el('button', 'qs-chip');
      tempoC.title = 'Tempo: open Tempo & LFOs'; fpsC.title = 'Frame rate: open Quality';
      tempoC.addEventListener('click', () => openGroup(/^tempo/i)); fpsC.addEventListener('click', () => openGroup(/quality/i));
      // [project] the tempo and the frame rate are on the floating bar only
      const upd = () => {
        const t = 'Tempo \u2192 ' + Math.round(values.__tempo || 0); if (tempoC.textContent !== t) tempoC.textContent = t;
        const f = String(CS.fps || '').trim(); fpsC.hidden = !f; if (fpsC.textContent !== f) fpsC.textContent = f;
      };
      upd(); KI.push(setInterval(upd, 500));
      /* [project] 2026-12-08d: in FX and in Post, Copy and Paste (top right) carry that section's settings and LFOs from one
         experiment to another (or one scene to the next) through localStorage 'cfx-clip-fx' / 'cfx-clip-post'. What the other
         experiment has too is set (every FX setting and Glow are shared; a page's own Finish only reaches the same page) */
      if (opt.side !== 'left') {
        const CI = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
        const cb = el('button', 'qs-fold qs-clip', CI + '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>');
        const pb = el('button', 'qs-fold qs-clip', CI + '<path d="M9 4h6v3H9z"/><path d="M15 5.5h2a2 2 0 0 1 2 2V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2h2"/></svg>');
        const NM = { fx: 'FX', post: 'Post' }, ck = s => 'cfx-clip-' + s;
        const keysOf = s => [...new Set(tabIds.filter(t => secOf(t) === s && panes[t]).flatMap(t => keysIn(panes[t])))];   // colours too (2026-12-09)
        const read = s => { try { return JSON.parse(localStorage.getItem(ck(s)) || 'null'); } catch (e) { return null; } };
        const rb = el('button', 'qs-fold qs-clip qs-reset', ICON_RESET);       // [quiet] 2026-12-09 every FX (or Post) setting back to its default
        rb.addEventListener('click', () => { resetKeys(keysOf(sec), 'All ' + NM[sec]); CS.clip(); });
        CS.clip = () => { const on = sec === 'fx' || sec === 'post'; cb.hidden = pb.hidden = rb.hidden = !on; if (!on) return;
          rb.title = 'Reset every ' + NM[sec] + ' setting to its default'; rb.setAttribute('aria-label', rb.title);
          const c = read(sec), n = NM[sec]; cb.title = 'Copy the ' + n + ' settings'; cb.setAttribute('aria-label', cb.title);
          pb.disabled = !c; pb.title = c ? 'Paste the ' + n + ' settings from ' + (c.from || 'another page') : 'Paste ' + n + ': copy them somewhere first'; pb.setAttribute('aria-label', pb.title); };
        cb.addEventListener('click', () => { const s = sec, ks = keysOf(s), v = {}, l = {};
          ks.forEach(k => { v[k] = values[k]; if (lfos[k]) l[k] = JSON.parse(JSON.stringify(lfos[k])); });
          try { localStorage.setItem(ck(s), JSON.stringify({ v, l, from: String(opt.title || '').replace(/^Confluence\s+/, ''), at: Date.now() })); } catch (e) {}
          flash(NM[s] + ' settings copied (' + ks.length + ')'); CS.clip(); });
        pb.addEventListener('click', () => { const s = sec, c = read(s); if (!c) return; const ks = keysOf(s); let n = 0;
          histHint('Paste ' + NM[s]);
          ks.forEach(k => { if (k in c.v && k in values) { if (values[k] !== c.v[k]) { values[k] = base[k] = c.v[k]; fire(k, c.v[k]); } n++; }
            if (lfos[k] && !(c.l || {})[k]) delete lfos[k]; if ((c.l || {})[k]) lfos[k] = Object.assign(lfoDefault(), c.l[k]); });
          activePreset = null; syncAll(); renderLfoList(); persist(); refreshPresetChips(); applyWhen();
          flash(n ? NM[s] + ' settings pasted from ' + (c.from || 'another page') + ' (' + n + ')' : 'Nothing here matches those ' + NM[s] + ' settings'); });
        chips.append(rb, cb, pb);
      }
      { const f = root.querySelector('.ctl-fold'); if (f) { f.classList.add('qs-fold'); chips.appendChild(f); if (opt.side === 'left') f.hidden = true; } }   // [project] not on the project's own panel   // [quiet] all open / all closed / one open, top right
      sc.insertBefore(top, sc.firstChild);
    }
    const t0 = tabIds.includes(curTab) ? curTab : tabIds[0];
    if (t0) { last[secOf(t0)] = t0; sec = back = secOf(t0); }
    paint();
  }

  /* [surface] SHOWN WHEN. A row with `when` shows only while the values it names are set that way, e.g.
       when: { hits: 'random' }   when: { halo: '!0' }   when: { mode: ['a', 'b'], amount: '>0' }   or when: v => v.x > 2
     A section band (type 'sub') with `when` takes every row under it to the next band. A band whose rows are all hidden
     hides too, and so does a group with nothing left. Edit mode shows everything (hidden rows dimmed). */
  let whenQ = 0;
  let WV = values;                                          // what `when` reads: the values as set, LFO movement left out
  function whenOk(w) {
    if (!w) return true;
    if (typeof w === 'function') { try { return !!w(WV); } catch (e) { return true; } }
    return Object.keys(w).every(k => {
      const want = w[k], v = WV[k], vs = String(v);
      if (Array.isArray(want)) return want.some(x => String(x) === vs);
      if (typeof want === 'boolean') { const on = v === true || v === 'on' || v === 'yes' || (typeof v === 'number' && v !== 0) || vs === '1'; return want ? on : !on; }
      if (typeof want === 'string') {
        if (want[0] === '!') return vs !== want.slice(1);
        if (want[0] === '>') return Number(v) > Number(want.slice(1));
        if (want[0] === '<') return Number(v) < Number(want.slice(1));
      }
      return String(want) === vs;
    });
  }
  function applyWhen() {
    whenQ = 0;
    if (!curM) return;
    WV = Object.assign({}, values, base);
    let changed = false;
    const setOff = (it, off) => {
      const all = editing || root.classList.contains('ctl-searching');   // searching and editing show everything, dimmed
      const hide = off && !all, dim = off && all;
      it.nodes.forEach(n => { if (!n.classList) return;
        if (n.classList.contains('cs-when-off') !== hide) { n.classList.toggle('cs-when-off', hide); changed = true; }
        n.classList.toggle('cs-when-dim', dim); });
    };
    gOrder.forEach(gid => {
      const g = G[gid]; if (!g || g.fixed || !curM.items[gid]) return;
      let secOk = true, band = null, bandAny = false, any = false;
      const closeBand = () => { if (band) setOff(band, !(bandAny && whenOk(band.def.when))); };
      curM.items[gid].forEach(rid => {
        const it = I[rid]; if (!it) return;
        if (it.type === 'sub') { closeBand(); band = it; bandAny = false; secOk = whenOk(it.def.when); return; }
        const ok = secOk && whenOk(it.def.when);
        setOff(it, !ok);
        if (ok) { any = true; if (band) bandAny = true; }
      });
      closeBand();
      const gOff = !any && !editing && !root.classList.contains('ctl-searching');
      if (g.sec.classList.contains('cs-when-off') !== gOff) { g.sec.classList.toggle('cs-when-off', gOff); changed = true; }
    });
    if (changed) { if (shapeQ) cancelAnimationFrame(shapeQ); shape(); }
    soloOpen(); qsSubs();
  }
  /* [quiet] a group with section lines shows one section at a time, picked by name in a row of words above it:
     "Voids / Where / Life". The first word is the part before the first line, named after the group */
  const qsPick = {};
  function qsSubs() {
    if (!QS) return;
    const all = editing || root.classList.contains('ctl-searching');
    gOrder.forEach(gid => {
      const g = G[gid]; if (!g || !g.sec) return;
      if (QS.tint) { let c = QS.tint(gid, WV || values) || '';                   // a colour of its own (opt.quiet.tint)
        if (!c && gid.startsWith('__')) {                                     // the kit's own groups (Tempo, Triggers, Views) take their tab's
          const pane = g.sec.parentElement, mate = pane && gOrder.find(o => o !== gid && !o.startsWith('__') && G[o] && G[o].sec.parentElement === pane && QS.tint(o, WV || values));
          if (mate) c = QS.tint(mate, WV || values); }
        if (g.sec.style.getPropertyValue('--qs-tint') !== c) { if (c) g.sec.style.setProperty('--qs-tint', c); else g.sec.style.removeProperty('--qs-tint'); } }
      if (g.fixed || !g.inner) return;                                         // the kit's own groups: a colour, no section words
      const pin = g.sec.classList.contains('qs-pinned');                       // [quiet] 2026-12-15
      let bar = g.sec.querySelector(':scope .qs-subs');
      const inner = g.inner, kids = [...inner.children].filter(c => c !== bar);
      const hide = new Set(), done = () => kids.forEach(c => c.classList.toggle('qs-hide', hide.has(c)));   // only what changes, so a click is never lost
      const lines = kids.filter(c => c.classList.contains('ctl-kline') && !c.classList.contains('cs-when-off'));
      if (all || !lines.length) { if (bar) bar.hidden = true; done(); return; }
      const segs = [{ name: gName(gid), nodes: [] }];
      kids.forEach(c => { if (lines.includes(c)) segs.push({ name: c.textContent, nodes: [c] }); else segs[segs.length - 1].nodes.push(c); });
      const has = sg => sg.nodes.some(n => !n.classList.contains('ctl-kline') && !n.classList.contains('ctl-gdesc') && !n.classList.contains('cs-when-off') && !n.hidden
        && (!n.classList.contains('ctl-knobs') || [...n.children].some(r => !r.classList.contains('cs-when-off') && !r.hidden && !r.classList.contains('ctl-tip') && !r.classList.contains('ctl-lfo-ed'))));
      const shown = segs.filter((sg, i) => i === 0 ? !pin && has(sg) : true);
      if (shown.length < (pin ? 1 : 2)) { if (bar) bar.hidden = true; done(); return; }
      let pick = Math.min(qsPick[gid] || 0, shown.length - 1);
      if (!bar) { bar = el('div', 'qs-subs'); inner.parentElement.insertBefore(bar, inner); }
      if (pin) { const at = kids.find(c => c.classList.contains('ctl-kline')); if (at && bar.nextSibling !== at) inner.insertBefore(bar, at); }   // after the pinned rows
      bar.hidden = false;
      const names = shown.map(sg => sg.name).join('\u0001');                  // the words are made again only when they change
      if (bar.dataset.names !== names) { bar.dataset.names = names; bar.replaceChildren();
        shown.forEach((sg, i) => { const b = el('button', null, esc(sg.name)); b.addEventListener('click', () => { qsPick[gid] = i; qsSubs(); }); bar.appendChild(b); }); }
      [...bar.children].forEach((b, i) => { const v = i === pick ? 'true' : 'false'; if (b.getAttribute('aria-pressed') !== v) b.setAttribute('aria-pressed', v); });
      shown.forEach((sg, i) => { if (i !== pick) sg.nodes.forEach(n => { if (!n.classList.contains('ctl-gdesc')) hide.add(n); }); });
      shown[pick].nodes.forEach(n => { if (n.classList.contains('ctl-kline')) hide.add(n); });
      done();
    });
    if (QS.tint) tabBar.querySelectorAll('.ctl-tab').forEach(b => {          // [quiet] 2026-12-07: a tab's underline takes its colour
      const pn = panes[b.dataset.tab]; let c = QS.tint(b.dataset.tab, WV || values) || '';
      if (!c && pn) { const s = [...pn.children].find(x => x.style && x.style.getPropertyValue('--qs-tint')); if (s) c = s.style.getPropertyValue('--qs-tint').trim(); }
      if (b.style.getPropertyValue('--qs-tint') !== c) { if (c) b.style.setProperty('--qs-tint', c); else b.style.removeProperty('--qs-tint'); }
    });
  }
  /* [surface] a tab with one group showing (the others hidden by `when`, or none to begin with) has it open: each time a
     group becomes the only one, it opens. Closing it by hand is kept until that changes. */
  const soloSeen = new WeakMap();
  function soloOpen() {
    if (editing || root.classList.contains('ctl-searching')) return;
    Object.keys(panes).forEach(t => {
      const pn = panes[t], vis = [...pn.children].filter(c => c.classList.contains('ctl-group') && !c.classList.contains('cs-when-off') && !c.hidden);
      const one = vis.length === 1 ? vis[0] : null;
      if (one && soloSeen.get(pn) !== one && !one.classList.contains('ctl-open')) setOpen(one, one.__name, true);
      soloSeen.set(pn, one);
    });
  }
  /* [surface] dial or slider, chosen per control in edit mode; kept in this browser with the experiment's settings */
  const KIND_KEY = 'cs-kind:' + (opt.storageKey || location.pathname);
  function kindStore() { try { return JSON.parse(localStorage.getItem(KIND_KEY)) || {}; } catch (e) { return {}; } }
  function setKind(k, kind) {
    const o = kindStore(); if (kind) o[k] = kind; else delete o[k];
    try { localStorage.setItem(KIND_KEY, JSON.stringify(o)); } catch (e) {}
    shape();
  }
  const api = {
    values, element: root, fab,
    tick, sync: syncAll, set: setValue, options: setOptions,   // [project] options(k, list)
    // [project] a row's name changed while the page runs (the project's macros), and the `when` rows looked at again
    label(k, text) { const d = defs[k]; if (d) d.label = text; const r = root.querySelector('[data-k="' + k + '"]'), l = r && r.querySelector('.ctl-klbl, .ctl-lbl');
      if (l) { const t = [...l.childNodes].find(n => n.nodeType === 3 && n.nodeValue.trim()); if (t) t.nodeValue = text; else l.textContent = text; } return api; },
    refresh() { applyWhen(); return api; },
    get: k => values[k],
    base: k => (k in base ? base[k] : values[k]),
    snapshot,
    load(o) { applyValues(Object.assign({}, defaults, o || {})); },
    reset() { histHint('Reset'); applyValues(Object.assign({}, defaults)); lfos = {}; renderLfoList(); persist(); },
    undo, redo,
    history: () => (H ? H.map((h, i) => ({ label: h.label, current: i === hpos })) : []),
    applyPreset,
    addPresetChips: refreshPresetChips,
    lfos: () => lfos,
    beats: () => beats,                                  // added for this page: the tempo clock LFOs use
    setLfo(k, cfg) { lfos[k] = Object.assign(lfoDefault(), cfg); persist(); renderLfoList(); syncAll(); },
    clearLfo(k) { delete lfos[k]; persist(); renderLfoList(); syncAll(); },
    status(text) {                                       // on the bar when there is one, else in the panel's header
      if (barStatus && /^paused$/i.test(String(text || '').trim())) return;   // the play icon already says so: the readout keeps the frame rate
      if (barStatus && !text && barStatus.textContent && barStatus.textContent !== '\u2013') return;
      (barStatus || statusEl).textContent = text || '';
      if (!/^paused$/i.test(String(text || '').trim())) { CS.fps = text || ''; if (CS.sub) CS.sub(); }   // [surface] the line under the name
    },   // on the bar when there is one, else in the panel's header
    barLabel(id, text) {                                     // an icon button takes the icon of that name, if there is one
      const b = barBtns[id]; if (!b) return;
      if (b.dataset.icon) { b.setAttribute('aria-label', text); b.title = text; const ic = iconOf(text); if (ic) b.innerHTML = ic; }
      else b.textContent = text;
    },
    bar: () => barEl,
    trigger,                                             // the page reports a scene event: trigger('puff')
    show: () => setHidden(false), hide: () => setHidden(true), toggle,
    isOpen: () => !root.classList.contains('ctl-hidden'),
    showTab, exportJson, importJson,
    macros: () => SC.macros.map(m => JSON.parse(JSON.stringify(m))), newMacro, addToMacro, removeMacro,
    // [project] the whole list at once (a project's macros with this experiment's knobs in them); no 'macros' event
    reactions() { return REACTS.map(r => [r[0], r[1]]); },   // [project] 2026-12-09 what a trigger here can do, and run one from outside (the project's Events)
    react(id, sg) { const a = REACTS.find(x => x[0] === id); if (!a) return false; const s = sg == null ? 1 : sg; hMute++; api.strength = s; try { a[2](api, s); } finally { hMute--; api.strength = 1; } return true; },
    editMacro(slot) { if (!SC.on || !macOf(+slot) || HIDE_TAB.has('__scenes')) return false; setHidden(false); showTab('__scenes'); if (macOpen !== +slot) toggleMacEd(+slot); return true; },   // [project] 2026-12-09 open a macro's ranges
    setMacros(list) { if (!SC.on) return api; SC.macros = (list || []).filter(m => m && m.slot >= 1 && m.slot <= 8 && Array.isArray(m.maps)).map(m => JSON.parse(JSON.stringify(m)));
      SC.macros.sort((a, b) => a.slot - b.slot); closeMacEd(); macrosChanged(true); return api; },
    scenes: () => SC.scenes.map(s => ({ id: s.id, name: s.name })), saveScene, goScene,
    setlist: () => SC.steps.map(st => Object.assign({}, st)), playSetlist: slPlay, stopSetlist: slStop, nextStep: slNext,
    camera(on) { if (on === undefined) return camActive(); setCamera(on); return api; },
    views: () => camViews.map(v => Object.assign({}, v)), saveView, goView, updateView, removeView,
    find(text) { openFind(); if (text != null) { findIn.value = text; runFind(); } }, closeFind,
    edit(on) { setEditing(on == null ? !editing : !!on); },
    layout: layoutReport, resetLayout() { useLayout(null); },
    // [project] what a control is, for the project's automation lanes: its name, range and options, and its value as the panel writes it
    spec(k) { const d = defs[k]; if (!d) return null; const o = d.options ? d.options.map(x => (Array.isArray(x) ? [x[0], String(x[1])] : [x, String(x)])) : null;
      return { label: nameOf(k), min: d.min, max: d.max, step: d.step, options: o, color: !!(d.type === 'color' || /^#[0-9a-f]{3,8}$/i.test(String(values[k]))) }; },
    valText,
    // [project] a project keeps these for all its experiments: the rail wide or narrow, and the dock (Macros, Pads, where they sit)
    wide(v) { return CS.wide ? CS.wide(v) : false; },
    dockState(o) {
      if (o === undefined) return JSON.parse(JSON.stringify({ macros: !!dock.macros, pads: !!dock.pads, lay: dock.lay || {} }));
      dock.macros = !!o.macros; dock.pads = !!o.pads; dock.lay = JSON.parse(JSON.stringify(o.lay || {}));
      writeStore(); Object.keys(floats).forEach(fitFloat); syncDock(); syncBarToggles(); return api;
    },
    on(name, fn) { if (listeners[name]) listeners[name].push(fn); return api; },
    // [studio] 2026-12-20 take the panel down: its listeners, timers and elements go; its values object stays readable
    destroy() {
      if (KILL.signal.aborted) return;
      closeTip(); closeEd(); clearTimeout(hTimer);
      KILL.abort(); KI.forEach(clearInterval); KI.length = 0;
      KE.forEach(x => x && x.remove()); KE.length = 0;
      Object.keys(listeners).forEach(n => { listeners[n].length = 0; });
      document.documentElement.classList.remove('ctl-cam-on');
    },
  };

  startLayout();
  syncFold();
  showTab(saved.tab && panes[saved.tab] ? saved.tab : tabIds[0]);
  syncAll();
  if (opt.start === 'closed') setHidden(true);
  return api;
}

global.createPanel = createPanel;
if (typeof module !== 'undefined' && module.exports) module.exports = createPanel;
})(typeof window !== 'undefined' ? window : this);
/* the design system's namespace */
window.Confluence = { createPanel: window.createPanel };

;
/* ======================================================================= gallery.js
   What the gallery adds on top of the Confluence kit. Appended to kit/confluence.js by
   `npm run kit`. Edit this file, not kit/confluence.js.

   1. Clean mode. With ?clean in the URL (the thumbnail script and the gallery's hover
      previews use it) the panel starts closed and the kit's chrome is hidden, so only the
      picture shows.
   2. Phones. Below 820px the panel starts closed unless the page sets `start`.
   3. Settings per file. storageKey gets the page's path added, so v1.html, v2.html and
      index.html of the same experiment each keep their own saved settings.
   4. panel.inset(). How many pixels the open panel covers at the right edge, eased so it
      glides when the panel opens or closes. Centre the picture in what is left:
        const inset = panel.inset();   // every frame
        centreX = (innerWidth - inset) / 2;
   5. panel.sizeGuide(keys, fn). While one of those controls is being changed (and a moment after),
      two rings are drawn over the picture: the largest and the smallest size it will make, as
      Voids II does for its voids. fn() returns { hi, lo } radii in the page's CSS pixels, and
      optionally hiLabel and loLabel. Not for particle sizes: too small to read as a ring.
   ======================================================================================= */
(function () {
  'use strict';
  var C = window.Confluence;
  if (!C || C.__gallery) return;

  var clean = /[?&]clean\b/.test(location.search);
  if (clean) {
    var st = document.createElement('style');
    st.textContent = '.ctl-panel,.ctl-fab,.ctl-bar,.ctl-dock,.ctl-cambtn,.ctl-camhint{display:none!important}';
    (document.head || document.documentElement).appendChild(st);
  }

  var create = C.createPanel;
  /* [quiet] 2026-12-07: dials on the shared tabs (Sound, Rhythm, Datamosh, Grid, the glitch families, Tracker, Render), as Voids II
     draws its own: the main amounts as circles (c), times as tilting lines (l), counts as their number (v). Added to every page's quiet.hero. */
  var KIT_LOOKS = {
    c: 'snd_vel snd_k_thr snd_s_thr snd_h_thr snd_gain gx_chspeed gx_glbreak gx_glamt gx_glkicktail gx_glhold gx_glint ' +
      'gx_dmfade gx_dmamt gx_dmgain gx_gramt gx_grgap gx_slshare gx_sldx gx_sldy gx_slsq gx_slsmear gx_slblur gx_sldrift gx_sltravel gx_slslide ' +
      'gx_grshx gx_grshy gx_grsqueeze gx_grrshift gx_grrscale gx_grempty gx_grwlen gx_grwshift gx_grwsq gx_grwsize gx_grscspeed gx_grswamt gx_grswn gx_grswspeed gx_grbamt ' +
      'gx_glrw gx_glrh gx_glcd gx_glpl gx_glpt gx_glxs gx_glxa gx_gljit gx_gledge gx_glsplit gx_glshift gx_glcrush gx_glneg ' +
      'gx_glstretch gx_glbandw gx_glbarbright gx_glflick gx_glwarp gx_glwarpamt gx_glsmear gx_glghost gx_glcsplit gx_glhsl gx_glrb gx_glrbamt gx_glrbdark ' +
      'gx_glstip gx_glblocks gx_glgrain gx_mzuneven gx_mzmos gx_mzcover gx_mzout gx_mzpan gx_mzneg gx_mzdim gx_mznet ' +
      'tk_thr tk_size tk_lw tk_op tk_linkreach tk_linkop tk_blur tk_bwin gx_sdamt gx_sdscale',
    l: 'gx_sddir gx_tap gx_dmlen gx_grin gx_grhold gx_grout2 gx_grbrate gx_grbglide gx_glmovet gx_mzmovet cfx_warm',
    v: 'gx_chlen gx_glkickn gx_grcols gx_grrows gx_slrows gx_sln gx_glslices gx_glrbbands gx_mzcols gx_mzlk tk_count cfx_secs',
  };
  function kitLooks(opt) {
    if (opt.quiet === false) return;
    var q = Object.assign({}, opt.quiet && opt.quiet !== true ? opt.quiet : {}), L = function (k) { return KIT_LOOKS[k].split(' '); };
    q.hero = (q.hero || []).concat(L('c'), L('l'), L('v')); q.line = (q.line || []).concat(L('l')); q.value = (q.value || []).concat(L('v'));
    opt.quiet = q;
  }
  function createPanel(opt) {
    opt = Object.assign({}, opt);
    kitLooks(opt);
    // The design system: below 820px the panel is a bottom sheet and starts closed.
    if (clean || (!opt.start && innerWidth < 820)) opt.start = 'closed';
    if (opt.storageKey) opt.storageKey = opt.storageKey + '@' + location.pathname.replace(/index\.html$/, '');
    if (opt.storageKey && /[?&]project\b/.test(location.search)) opt.storageKey += '#project';   // inside a project: its own settings, so the page on its own is left as it was
    // [surface] the frame rate on the bar opens the Quality group, when the page has one and names no other
    if (!opt.statusGroup) {
      var hasQ = function (x) { return Array.isArray(x) && x.some(function (t) { return t && ((t.name === 'Quality' && t.rows) || hasQ(t.groups)); }); };
      if (hasQ(opt.tabs) || hasQ(opt.groups)) opt.statusGroup = 'Quality';
    }
    var panel = create(opt);

    var shown = 0, last = performance.now();
    // [surface] the panel floats with a margin and its tab rail beside it: count those too
    function railed(el) { var t = el.querySelector('.cs-rail'); return el.offsetWidth + (t && getComputedStyle(t).position === 'absolute' ? t.offsetWidth : 0); }
    panel.inset = function () {
      var now = performance.now(), dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      var target = (!clean && panel.isOpen() && innerWidth >= 820) ? railed(panel.element) : 0;
      // ~320ms glide, matching the bar's re-centring
      shown += (target - shown) * (1 - Math.exp(-dt * 12));
      if (Math.abs(target - shown) < 0.5) shown = target;
      return shown;
    };
    if (!clean) nav(panel);
    panel.sizeGuide = function (keys, fn) { if (!clean && !/[?&]render=/.test(location.search)) sizeGuide(panel, keys, fn); return panel; };
    return panel;
  }

  // The bar starts with a way back to the gallery and the page's versions (the working copy and each saved vN.html)
  function nav(panel) {
    var bar = panel.bar && panel.bar(), row = bar && bar.querySelector('.ctl-brow');
    var m = /\/experiments\/([^/]+)\/(?:(index|v(\d+))\.html)?$/.exec(location.pathname);
    if (!row || !m) return;
    var slug = m[1], here = m[3] ? +m[3] : 0;
    var back = document.createElement('a');
    back.className = 'ctl-bar-back'; back.href = '../../'; back.title = 'Back to the gallery';
    back.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>Gallery';
    var ver = document.createElement('button');
    ver.className = 'ctl-bar-ver'; ver.textContent = here ? 'v' + here : 'Latest'; ver.title = 'Versions'; ver.setAttribute('aria-haspopup', 'menu'); ver.setAttribute('aria-expanded', 'false');
    var sep = document.createElement('i');
    if (/[?&]project\b/.test(location.search)) return;   // inside a project: the project has its own way back, and no versions to switch
    row.insertBefore(sep, row.firstChild); row.insertBefore(ver, sep); row.insertBefore(back, ver);
    // shown inside the gallery's viewer: let the gallery close it or switch version, so its address stays right
    var host = null;
    try { host = window.parent !== window && window.parent.__galleryViewer; } catch (e) {}
    if (host) back.addEventListener('click', function (e) { e.preventDefault(); host.close(); });
    if (host && host.ownBar) host.ownBar();
    var menu = null;
    function close() { if (menu) { menu.hidden = true; ver.setAttribute('aria-expanded', 'false'); } }
    ver.addEventListener('click', function () {
      if (menu && !menu.hidden) { close(); return; }
      fetch('../../experiments.json').then(function (r) { return r.json(); }).then(function (list) {
        var e = list.filter(function (x) { return x.slug === slug; })[0];
        var vs = (e && e.versions) || [];
        if (!menu) {
          menu = document.createElement('div'); menu.className = 'ctl-vmenu'; menu.setAttribute('role', 'menu');
          ['pointerdown', 'touchstart', 'wheel'].forEach(function (ev) { menu.addEventListener(ev, function (x) { x.stopPropagation(); }, { passive: true }); });
          document.body.appendChild(menu);
          document.addEventListener('pointerdown', function (x) { if (menu && !menu.hidden && !menu.contains(x.target) && !ver.contains(x.target)) close(); }, true);
          document.addEventListener('keydown', function (x) { if (x.key === 'Escape') close(); });
        }
        var it = function (href, name, note, cur) {
          return '<a role="menuitem" href="' + href + '"' + (cur ? ' aria-current="true"' : '') + '><span>' + name + '</span><small>' + note + '</small></a>';
        };
        var esc = function (t) { return String(t || '').replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
        menu.innerHTML = it('index.html', 'Latest', 'working copy', !here) + vs.slice().reverse().map(function (v) {
          return it('v' + v.v + '.html', 'v' + v.v, esc(v.date), here === v.v);
        }).join('');
        vs.slice().reverse().forEach(function (v, i) { menu.children[i + 1].title = v.note || ''; });
        var r = ver.getBoundingClientRect();
        if (host) [].forEach.call(menu.children, function (a) {
          a.addEventListener('click', function (e) { var mv = /v(\d+)\.html$/.exec(a.getAttribute('href')); e.preventDefault(); close(); host.open(slug, mv ? +mv[1] : 0); });
        });
        menu.style.left = r.left + 'px'; menu.style.top = (r.bottom + 8) + 'px';
        menu.hidden = false; ver.setAttribute('aria-expanded', 'true');
      }).catch(function () {});
    });
  }

  function sizeGuide(panel, keys, fn) {
    var ui = null, timer = 0, want = {};
    keys.forEach(function (k) { want[k] = true; });
    var ring = function (dash) {
      return 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);border-radius:50%;box-sizing:border-box;border:1.5px ' + dash +
        ' rgba(255,255,255,.95);box-shadow:0 0 0 1px rgba(0,0,0,.55),inset 0 0 0 1px rgba(0,0,0,.55)';
    };
    var lab = 'position:absolute;left:50%;transform:translateX(-50%);white-space:nowrap';
    function show() {
      var g; try { g = fn(); } catch (e) { return; }
      if (!g) return;
      if (!ui) {
        ui = document.createElement('div'); ui.setAttribute('aria-hidden', 'true');
        ui.style.cssText = 'position:fixed;z-index:8;pointer-events:none;overflow:hidden;font:600 11px/1.2 -apple-system,system-ui,sans-serif;color:#fff;letter-spacing:.02em;text-shadow:0 0 4px #000,0 0 2px #000';
        ui.innerHTML = '<div style="' + ring('solid') + '"></div><div style="' + ring('dashed') + '"></div><div style="' + lab + '"></div><div style="' + lab + '"></div>';
        document.body.appendChild(ui);
      }
      // over the picture: the main canvas as it shows on screen (scaled, when the Render tab gives it a fixed size)
      var cv = null, area = 0;
      try { cv = C.render && C.render.canvas && C.render.canvas(); } catch (e) {}   // the page's own canvas, not a full-window overlay
      if (!cv) document.querySelectorAll('canvas').forEach(function (c) { if (c.closest && c.closest('.ctl-panel, .ctl-bar')) return; var a = c.width * c.height; if (a > area) { area = a; cv = c; } });
      // the canvas as it really shows (render.js tells the page it fills a window of its own size: that is the scale of fn's numbers)
      var r = cv ? Element.prototype.getBoundingClientRect.call(cv) : { left: 0, top: 0, width: innerWidth, height: innerHeight };
      var pw = cv ? cv.getBoundingClientRect().width : 0;
      var w = r.width, h = r.height, wide = document.documentElement.clientWidth >= 820, pr = panel.element.getBoundingClientRect();
      if (wide && panel.isOpen() && pr.left > r.left + 240 && pr.left < r.left + r.width) w = pr.left - r.left;   // what the panel leaves
      if (!wide) h = h * 0.42;                                                                                   // above the sheet on a phone
      var k = r.width / Math.max(1, pw && pw !== r.width ? pw : window.innerWidth), hi = Math.max(g.hi, g.lo) * k, lo = Math.min(g.hi, g.lo) * k, c = ui.children;
      ui.style.left = r.left + 'px'; ui.style.top = r.top + 'px'; ui.style.width = w + 'px'; ui.style.height = h + 'px';
      c[0].style.width = c[0].style.height = Math.max(2, hi * 2) + 'px';
      c[1].style.width = c[1].style.height = Math.max(2, lo * 2) + 'px';
      c[2].textContent = g.hiLabel || 'largest'; c[2].style.top = Math.max(2, h / 2 - hi - 16) + 'px';
      c[3].textContent = g.loLabel || 'smallest'; c[3].style.top = (h / 2 + lo + 4) + 'px';
      clearTimeout(timer);
      timer = setTimeout(function () { if (ui) { ui.remove(); ui = null; } }, 1100);
    }
    // only for a person's own change (a drag, a typed number, a key), not an LFO, a preset or a scene moving it
    var held = false, lastIn = -1e9, mark = function () { lastIn = performance.now(); };
    panel.element.addEventListener('pointerdown', function () { held = true; mark(); }, true);
    window.addEventListener('pointerup', function () { held = false; }, true);
    panel.element.addEventListener('keydown', mark, true);
    panel.element.addEventListener('wheel', mark, { capture: true, passive: true });
    panel.on('change', function (k) { if (want[k] && (held || performance.now() - lastIn < 400)) show(); });
  }

  /* GLSL shared by pages and the effect layers (2026-12-17), so each exists once. spectrum(t): the colours of light, t 0 (red) .. 1 (violet),
     as Slitfield's Prism wrote it; the three channels overlap, so seven taps weighted by it add back up to white. */
  /* the encoder's way of working: 'quality' where it works. Safari 27 takes frames in that mode and never gives one back, not even when
     told to finish (measured on the Mac, 2026-12-29); in 'realtime' all come, in order. Every browser on an iPhone is Safari inside. */
  const encoderMode = () => (/AppleWebKit/.test(navigator.userAgent) && !/Chrom(e|ium)\//.test(navigator.userAgent) ? 'realtime' : 'quality');
  /* wait until the browser's encoder has room for another frame (most = how many may wait). Safari's holds on to some frames until
     more come, so a count that has to fall first never does: when it has not moved for half a second, more frames are let in (as far
     as memory goes, about 1 GB), then it is told to finish what it has. nap(ms) = a wait in real time, failed() = its error, if any,
     px = pixels a frame. The studio has a copy (studio/core/render.js): change both. */
  async function encoderRoom(enc, most, nap, failed, px) {
    const top = Math.max(most * 2, Math.min(60, Math.floor(1e9 / ((px || 1) * 4))));
    let q = enc.encodeQueueSize, still = 0, flushed = 0;
    while (enc.encodeQueueSize > (enc.__room || most)) {
      const e = failed(); if (e) throw e;
      if (enc.state === 'closed') return;
      await nap(5);
      if (enc.encodeQueueSize !== q) { q = enc.encodeQueueSize; still = 0; continue; }
      if (++still < 100) continue;
      still = 0;
      if ((enc.__room || most) < top) enc.__room = Math.min(top, (enc.__room || most) * 2);
      else if (!flushed) { flushed = 1; enc.flush().catch(() => {}); }
      else if (++flushed > 60) throw new Error('the browser\'s video encoder stopped answering');
    }
  }
  var glsl = { spectrum: 'vec3 spectrum(float t){ return clamp(vec3(1.5-abs(t*4.-1.), 1.5-abs(t*4.-2.), 1.5-abs(t*4.-3.)),0.,1.); }' };
  window.Confluence = { createPanel: createPanel, clean: clean, glsl: glsl, encoderRoom: encoderRoom, encoderMode: encoderMode, __gallery: true };
  window.createPanel = createPanel;
})();

;
/* ======================================================================== render.js
   The Render tab: canvas size, takes and offline video export. Added to every experiment's
   panel by the shared kit (appended to kit/confluence.js by `npm run kit`, after gallery.js).
   Edit this file, not kit/confluence.js.

   CANVAS SIZE
     The picture can be made a fixed size (1080p, 4K or any width × height). The experiment is
     told the window is that size (innerWidth, innerHeight, devicePixelRatio) and its canvas is
     shown scaled to fit in the space beside the panel, with pointer positions translated to match.
     "Same look" renders as a 1080p screen would, with more pixels (devicePixelRatio > 1);
     "More detail" renders at the full size with devicePixelRatio 1.

   TAKES
     A take records what a person does while the scene runs: every value set in the panel
     (knobs, presets, scenes, macros: LFO movement is left out, since LFOs re-run in the render),
     LFO settings, the bar's buttons and the panel's button rows, the pointer over the picture
     and keys pressed. Takes are kept in the browser (IndexedDB) and can be saved as files.

   EXPORT EDITS
     While "Export edits" is on, every control changed is kept for the export: it is used for the
     whole render, over the take. Turning it off puts the values from before back.

   RENDER
     Reloads the page with ?render=<job>. From its first line, that page runs on a virtual clock
     (performance.now, Date.now, requestAnimationFrame, setTimeout, setInterval) and seeded
     Math.random. The renderer steps the clock one frame at a time, replays the take, captures
     each frame when it is drawn and encodes an H.264 MP4 (WebCodecs + kit/lib/mp4-muxer.js).

   SOUND
     A layer that plays an audio file registers it (C.render.sound: its state and the decoded file).
     A take notes where in the file it was and whether it played ('cfx-snd' marks: at the start, and
     when it starts, stops or jumps). The render puts that stretch of the file in the MP4 (AAC, else
     Opus) and tells the layer where the file is at each frame (C.render.soundAt(C.render.time)).
   ======================================================================================= */
(function () {
  'use strict';
  var C = window.Confluence;
  if (!C || C.__render || window.CFX_HOST) return;   // [project] the project page itself runs the kit only for its left panel
  var W = window, D = document;
  var here = D.currentScript && D.currentScript.src;
  var KIT_BASE = here ? here.replace(/[^/]*$/, '') : '../../kit/';
  var params = new URLSearchParams(location.search);
  var CLEAN = !!C.clean;
  var RENDER = params.get('render');
  var PROJECT = /[?&]project\b/.test(location.search);
  var SIM = null;                                          // [project] the page's own pause: SIM(true) runs, SIM(false) stops
  var MUTE_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';   // inside a project (project/): it reads each frame, or drives the clock
  var DRIVE = RENDER === 'drive';                        // a project's render: the project steps this page's virtual clock
  /* [gallery] rendering: every WebGL canvas keeps what it drew until it draws again. Otherwise the browser may show it and wipe it
     between the frame and the moment the frame is copied into the video (a project's render waits for the GPU in between), and the
     glitch overlay, which has no transparency, then comes out as a black frame over everything (seen: every other frame black at 4K). */
  if (RENDER && W.HTMLCanvasElement) {
    var realGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') attrs = Object.assign({}, attrs || {}, { preserveDrawingBuffer: true });
      return realGetContext.call(this, type, attrs);
    };
  }
  var PATH = location.pathname.replace(/index\.html$/, '');
  var KEY_SIZE = 'cfx.size:' + PATH, KEY_EDITS = 'cfx.edits:' + PATH;
  var lsGet = function (k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  var lsSet = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  /* ------------------------------------------------------------------------- clock */
  var realNow = performance.now.bind(performance);
  var realRAF = W.requestAnimationFrame.bind(W);
  var realST = W.setTimeout.bind(W), realCT = W.clearTimeout.bind(W);
  var realRandom = Math.random;
  var virtual = !!RENDER;
  var vt = RENDER ? 1000 : realNow();                   // virtual ms, used when rendering: a fixed start, so every run counts time alike
                                                        // (from the real load time, sums of steps rounded differently run to run: a 0.3 s puff lived 18 or 19 frames)
  var now = function () { return virtual ? vt : realNow(); };
  var rafQ = [], rafSeq = 0, timers = [], timerSeq = 1e7;
  if (virtual) {
    var dateBase = Date.now() - realNow();
    performance.now = now;
    Date.now = function () { return Math.floor(dateBase + vt); };
    W.requestAnimationFrame = function (cb) { var id = ++rafSeq; rafQ.push({ id: id, cb: cb }); return id; };
    W.cancelAnimationFrame = function (id) { rafQ = rafQ.filter(function (r) { return r.id !== id; }); };
    var addTimer = function (fn, ms, args, every) {
      var id = ++timerSeq;
      if (typeof fn === 'function') timers.push({ id: id, due: vt + Math.max(0, +ms || 0), fn: fn, args: args, every: every ? Math.max(1, +ms || 0) : 0 });
      return id;
    };
    W.setTimeout = function (fn, ms) { return addTimer(fn, ms, [].slice.call(arguments, 2), false); };
    W.setInterval = function (fn, ms) { return addTimer(fn, ms, [].slice.call(arguments, 2), true); };
    W.clearTimeout = W.clearInterval = function (id) { timers = timers.filter(function (t) { return t.id !== id; }); };
    var seed = (+params.get('seed') >>> 0) || 1;
    /* [2026-12-19] the panel draws a random id for every group while it is built, so one more group moved every later
       draw and a page's seeded motion with it. reseed() (called when the panel is made) starts the page's own draws at a
       fixed place whatever the panel holds: 418 draws in, where Emitters' panel left it when its check stills were approved. */
    var seed0 = seed, reseed = function () { seed = (seed0 + Math.imul(418, 0x6D2B79F5)) >>> 0; };
    Math.random = function () {                          // mulberry32: the same take renders the same way twice
      seed = (seed + 0x6D2B79F5) >>> 0; var t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function runTimers() {
    for (var guard = 0; guard < 1000; guard++) {
      var due = null;
      for (var i = 0; i < timers.length; i++) if (timers[i].due <= vt && (!due || timers[i].due < due.due)) due = timers[i];
      if (!due) return;
      if (due.every) due.due += due.every; else timers.splice(timers.indexOf(due), 1);
      try { due.fn.apply(W, due.args); } catch (e) { console.error(e); }
    }
  }
  // WebGPU: remember the queue the page submits to, so the renderer can wait for the GPU between frames.
  var lastQueue = null;
  if (W.GPUQueue && virtual) {
    var submit = GPUQueue.prototype.submit;
    GPUQueue.prototype.submit = function () { lastQueue = this; return submit.apply(this, arguments); };
  }

  /* [gallery] inside a project: after each frame of the page (its own, then the glitch and tracker layers, which wrap
     requestAnimationFrame later, so their work runs inside this), the project is told, so it can take the picture */
  var ticked = false;
  /* [project] in a project the floating bar's buttons sit in the timeline's header (the bar stays here, unseen, at the foot of
     the picture so what it opens appears there); History is the project's (its panel, on the left), and so are undo and redo */
  if (PROJECT && !virtual) {
    var pst = D.createElement('style');
    pst.textContent = '.ctl-bar{opacity:0!important;pointer-events:none!important;top:auto!important;bottom:calc(var(--cfx-bh,0px) + 6px)!important;left:12px;transition:none!important}' +
      '.ctl-dock{bottom:calc(var(--cfx-bh,0px) + 18px)!important}.ctl-qpop{margin-bottom:var(--cfx-bh,0px)}.cs-rb[data-sec="history"]{display:none!important}';
    (D.head || D.documentElement).appendChild(pst);
    W.addEventListener('keydown', function (e) {
      var t = e.target; if (t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'range'))) return;
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      var z = String(e.key).toLowerCase(), h = null; try { h = W.parent !== W && W.parent.__project; } catch (x) {}
      if (!h || !h.undo || !(z === 'z' || (z === 'y' && e.ctrlKey))) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (z === 'y' || e.shiftKey) h.redo(); else h.undo();
    }, true);
  }
  /* [gallery] a picture of the page as it is drawn (a preset's thumbnail): taken right after a frame, in the same task, so a
     WebGL canvas still holds it. grab(w) → Promise<data URL> */
  var GRABQ = [];
  function doGrab() {
    var q = GRABQ; GRABQ = [];
    try {
      var ls = C.render.layers(), c = ls[0]; if (!c) throw new Error('no canvas');
      q.forEach(function (g) {
        var w = g.w, h = Math.max(2, Math.round(w * c.height / Math.max(1, c.width))), o = D.createElement('canvas'); o.width = w; o.height = h;
        var x = o.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
        ls.forEach(function (L) { try { x.drawImage(L, 0, 0, w, h); } catch (e) {} });
        g.ok(o.toDataURL('image/jpeg', 0.8));
      });
    } catch (e) { q.forEach(function (g) { g.no(e); }); }
  }
  if (!virtual) {
    W.requestAnimationFrame = function (cb) {
      return realRAF(function (ts) {
        var r = cb(ts);
        if (ticked) { ticked = false; if (GRABQ.length) doGrab(); if (PROJECT) { try { if (W.parent !== W && W.parent.__cfxFrame) W.parent.__cfxFrame(W); } catch (e) {} } }
        return r;
      });
    };
  }

  /* ------------------------------------------------------------------- canvas size */
  var desc = function (o, k) { return Object.getOwnPropertyDescriptor(o, k) || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(o), k) || Object.getOwnPropertyDescriptor(Window.prototype, k); };
  var dIW = desc(W, 'innerWidth'), dIH = desc(W, 'innerHeight'), dDPR = desc(W, 'devicePixelRatio');
  var realIW = function () { return dIW.get.call(W); }, realIH = function () { return dIH.get.call(W); }, realDPR = function () { return dDPR.get.call(W); };
  var dOW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
  var presetFile = function (n) { return String(n).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'preset'; };
  var even = function (n) { return Math.max(2, Math.round(n / 2) * 2); };

  var SIZE = { on: false, w: 0, h: 0, k: 1, lw: 0, lh: 0, dock: false, dw: 0, bh: 0 };   // bh: [project] the strip at the foot the project's timeline covers   // output pixels, pixel ratio, size the page is told
  /* [dock] The panel and its rail are fixed to the right edge of the window, full height. With the canvas at Window size,
     the page is told the window is only what they leave (innerWidth = that width) and its canvas sits there, so nothing is
     drawn under the panel. On a phone (under 820 px) the panel is a sheet over the picture and the window is the window. */
  function dockW() {                                   // how much of the window's right side the panel and rail take
    if (!panelRef || realIW() < 820) return 0;
    var root = panelRef.__root, rail = root && root.querySelector('.cs-rail');
    var rw = rail && getComputedStyle(rail).position === 'absolute' ? dOW.get.call(rail) : 0;
    return (panelRef.isOpen() ? dOW.get.call(root) : 0) + rw;
  }
  function syncDock() {
    if (CLEAN || RENDER) return;
    var on = !SIZE.on && !!panelRef && realIW() >= 820, dw = on ? Math.max(200, realIW() - dockW()) : 0;
    if (on === SIZE.dock && dw === SIZE.dw) return;
    SIZE.dock = on; SIZE.dw = dw;
    layout();
    W.dispatchEvent(new Event('resize'));
  }
  // Same look: drawn as on a screen whose short side is 1080, with more pixels (4K = 2 × in each direction).
  // More detail: drawn at the full size, one pixel each.
  function lookOf(look) {
    SIZE.k = look === 'detail' ? 1 : Math.max(1, Math.min(SIZE.w, SIZE.h) / 1080);
    SIZE.lw = SIZE.w / SIZE.k; SIZE.lh = SIZE.h / SIZE.k;
  }
  function setSize(w, h, look) {
    if (!w || !h) { SIZE.on = false; }
    else {
      SIZE.on = true; SIZE.w = even(w); SIZE.h = even(h);
      lookOf(look);
    }
    SIZE.dock = false; SIZE.dw = -1;
    if (!SIZE.on) syncDock();
    layout();
    W.dispatchEvent(new Event('resize'));
  }
  // Aspect ratios and resolutions. A resolution is the short side: 1080p 16:9 is 1920 × 1080, 1080p 9:16 is 1080 × 1920.
  var ASPECTS = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1], '4:5': [4, 5], '4:3': [4, 3], '21:9': [21, 9] };
  function sizeFor(aspect, res) {
    var r = ASPECTS[aspect], short = +res;
    if (!r || !short) return null;
    return r[0] >= r[1] ? [even(short * r[0] / r[1]), even(short)] : [even(short), even(short * r[1] / r[0])];
  }
  if (!CLEAN) {
    try {
      Object.defineProperty(W, 'innerWidth', { configurable: true, get: function () { return SIZE.on ? SIZE.lw : SIZE.dock ? SIZE.dw : realIW(); } });
      Object.defineProperty(W, 'innerHeight', { configurable: true, get: function () { return SIZE.on ? SIZE.lh : realIH() - SIZE.bh; } });
      Object.defineProperty(W, 'devicePixelRatio', { configurable: true, get: function () { return SIZE.on ? SIZE.k : realDPR(); } });
    } catch (e) { console.warn('Render: cannot set the canvas size in this browser', e); }
    if (RENDER) {
      setSizeQuiet(+params.get('w'), +params.get('h'), params.get('look'));
    } else {
      var saved = lsGet(KEY_SIZE);
      if (saved && saved.w) setSizeQuiet(saved.w, saved.h, saved.look);
    }
  }
  function setSizeQuiet(w, h, look) {                    // before the page's own code runs: no resize event needed
    SIZE.on = !!(w && h);
    if (SIZE.on) { SIZE.w = even(w); SIZE.h = even(h); lookOf(look); }
  }

  // The picture: the biggest canvas that isn't part of the kit.
  var mainCanvas = null, panelRef = null;
  function isKitUI(el) { return !!(el && el.closest && el.closest('.ctl-panel, .ctl-bar, .ctl-fab, .ctl-cambtn, .ctl-camhint, .cfx-ui')); }
  function findCanvas() {
    var best = null, area = 0;
    D.querySelectorAll('canvas').forEach(function (c) {
      if (isKitUI(c)) return;
      var a = (c.width || 0) * (c.height || 0);
      if (a > area) { area = a; best = c; }
    });
    return best;
  }
  // Layers: other full-window canvases over the picture (e.g. a 2D layer for labels). They are part of the
  // artwork: placed with the picture and drawn into the video in stacking order.
  function findLayers(main) {
    var out = [];
    D.querySelectorAll('canvas').forEach(function (c) {
      if (c === main || isKitUI(c) || !c.width || !c.height) return;
      var cs = getComputedStyle(c);
      if (cs.display === 'none' || (cs.position !== 'fixed' && cs.position !== 'absolute')) return;
      var big = c.__cfxStyled || (c.clientWidth >= realIW() * 0.9 && c.clientHeight >= (realIH() - SIZE.bh) * 0.9);
      if (big) out.push(c);
    });
    return out;
  }
  function stackOrder(list) {
    var z = function (c) { var v = parseInt(getComputedStyle(c).zIndex, 10); return isNaN(v) ? 0 : v; };
    return list.slice().sort(function (a, b) { return z(a) - z(b) || (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1); });
  }
  var STYLE_PROPS = ['position', 'left', 'top', 'right', 'bottom', 'width', 'height', 'transform', 'transform-origin', 'max-width', 'max-height', 'box-shadow', 'margin', 'inset'];
  function unstyle(c) {
    STYLE_PROPS.forEach(function (p) { c.style.removeProperty(p); });
    if (c.__cfxStyle != null) c.setAttribute('style', c.__cfxStyle);
    delete c.getBoundingClientRect;
    c.__cfxStyled = false;
  }
  var styledList = [];
  function layout() {
    var c = findCanvas();
    var want = c && (SIZE.on || SIZE.dock) ? [c].concat(findLayers(c)) : [];
    styledList.forEach(function (x) { if (want.indexOf(x) === -1) unstyle(x); });
    styledList = want;
    mainCanvas = c;
    if (!want.length) return;
    var m = RENDER ? 0 : 24;
    var pw = RENDER ? 0 : dockW();
    var aw = realIW() - pw - 2 * m, ah = realIH() - SIZE.bh - 2 * m;
    var s = Math.min(aw / SIZE.lw, ah / SIZE.lh, 1);
    var x = m + (aw - SIZE.lw * s) / 2, y = m + (ah - SIZE.lh * s) / 2;
    var LW = SIZE.lw, LH = SIZE.lh;
    if (!SIZE.on) { s = 1; x = 0; y = 0; LW = SIZE.dw; LH = realIH() - SIZE.bh; }   // [dock] the window beside the panel, as it is
    SIZE.x = x; SIZE.y = y; SIZE.s = s;
    want.forEach(function (el, i) {
      if (!el.__cfxStyled) { el.__cfxStyle = el.getAttribute('style'); el.__cfxStyled = true; }
      var set = function (p, v) { el.style.setProperty(p, v, 'important'); };
      set('position', 'fixed'); set('inset', 'auto'); set('left', x + 'px'); set('top', y + 'px'); set('right', 'auto'); set('bottom', 'auto');
      set('width', LW + 'px'); set('height', LH + 'px'); set('max-width', 'none'); set('max-height', 'none'); set('margin', '0');
      set('transform', s === 1 ? 'none' : 'scale(' + s + ')'); set('transform-origin', '0 0');
      set('box-shadow', RENDER || i || !SIZE.on ? 'none' : '0 0 0 ' + (1 / s) + 'px var(--ctl-line, rgba(255,255,255,.14))');
      // The page works in the size it was told: its canvases sit at 0,0 at that size.
      el.getBoundingClientRect = function () { return new DOMRect(0, 0, LW, LH); };
    });
  }
  if (!CLEAN) {
    W.addEventListener('resize', function (e) { if (e.isTrusted) { SIZE.dw = -1; syncDock(); layout(); } });
    var mo = new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) for (var j = 0; j < list[i].addedNodes.length; j++) {
        var n = list[i].addedNodes[j];
        if (n.nodeName === 'CANVAS' || (n.querySelector && !isKitUI(n) && n.querySelector('canvas'))) { realST(layout, 0); return; }
      }
    });
    var startMO = function () { mo.observe(D.documentElement, { childList: true, subtree: true }); layout(); };
    if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', startMO); else startMO();
  }

  /* --------------------------------------------- pointer: translate, record, block */
  var REC = null;                                       // the take being recorded
  var EXTRA = {};                                       // actions other layers register for takes (C.render.action)
  var SOUND = null;                                     // the audio file a layer plays: { state(), buffer(), untaken }
  var GATES = [];                                       // rendering: things to wait for before each frame is drawn (a video seeking to its place)
  function gates() { var ps = []; GATES.forEach(function (g) { try { var r = g(RT); if (r && r.then) ps.push(r); } catch (e) { console.error(e); } }); return ps.length ? Promise.all(ps) : null; }
  var RT = null, MARKS = null;                          // rendering: the video's time (s; below 0 while warming up) and the take's sound marks
  var SHORTCUT_KEYS = { '/': true, escape: true };      // keys the panel answers itself: recorded as actions, not as keys
  var POINTER = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click', 'dblclick', 'contextmenu', 'wheel', 'mousedown', 'mousemove', 'mouseup'];
  function logical(e) {
    if (!SIZE.on || SIZE.s == null) return { x: e.clientX, y: e.clientY, w: W.innerWidth, h: W.innerHeight };
    return { x: (e.clientX - SIZE.x) / SIZE.s, y: (e.clientY - SIZE.y) / SIZE.s, w: SIZE.lw, h: SIZE.lh };
  }
  function cloneEvent(e, x, y) {
    var init = {
      bubbles: e.bubbles, cancelable: e.cancelable, composed: e.composed, clientX: x, clientY: y, screenX: e.screenX, screenY: e.screenY,
      ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey, button: e.button, buttons: e.buttons, detail: e.detail,
      movementX: (e.movementX || 0) / (SIZE.s || 1), movementY: (e.movementY || 0) / (SIZE.s || 1), relatedTarget: e.relatedTarget,
    };
    if (W.PointerEvent && e instanceof PointerEvent) Object.assign(init, { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, pressure: e.pressure, width: e.width, height: e.height, tiltX: e.tiltX, tiltY: e.tiltY });
    if (W.WheelEvent && e instanceof WheelEvent) Object.assign(init, { deltaX: e.deltaX, deltaY: e.deltaY, deltaZ: e.deltaZ, deltaMode: e.deltaMode });
    var m = new e.constructor(e.type, init);
    m.__cfx = true;
    return m;
  }
  if (!CLEAN) POINTER.forEach(function (type) {
    W.addEventListener(type, function (e) {
      if (e.__cfx) return;
      if (RENDER) { if (e.isTrusted && !isKitUI(e.target)) { e.stopImmediatePropagation(); e.preventDefault(); } return; }
      if (isKitUI(e.target)) return;
      var p = logical(e);
      if (REC && /^pointer/.test(type) && !(panelRef && panelRef.camera && panelRef.camera())) {
        REC.events.push([REC.t(), 'p', type, +(p.x / p.w).toFixed(5), +(p.y / p.h).toFixed(5), e.button, e.buttons, e.pointerId, e.pointerType, e.isPrimary]);
      }
      if (!SIZE.on) return;
      e.stopImmediatePropagation();
      var m = cloneEvent(e, p.x, p.y);
      e.target.dispatchEvent(m);
      if (m.defaultPrevented) e.preventDefault();
    }, { capture: true, passive: false });
  });
  // keys: recorded for takes (not while typing, not in the panel, not with ⌘/Ctrl, not the panel's own shortcuts,
  // which are recorded as actions); blocked while rendering
  if (!CLEAN) ['keydown', 'keyup'].forEach(function (type) {
    W.addEventListener(type, function (e) {
      if (RENDER) { if (e.isTrusted && e.key !== 'Escape') e.stopImmediatePropagation(); return; }
      if (!REC || !e.isTrusted || e.metaKey || e.ctrlKey || e.repeat || SHORTCUT_KEYS[String(e.key).toLowerCase()]) return;
      var t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || isKitUI(t))) return;
      REC.events.push([REC.t(), 'k', type, e.key, e.code, e.shiftKey, e.altKey]);
    }, true);
  });
  // a pointer capture asked for by a replayed pointer has no real pointer behind it: let it pass quietly
  if (RENDER) ['setPointerCapture', 'releasePointerCapture'].forEach(function (m) {
    var f = Element.prototype[m];
    Element.prototype[m] = function () { try { return f.apply(this, arguments); } catch (e) {} };
  });

  // Was the caller code from the kit (this file), or the experiment's own? Read from the call stack:
  // line 0 is this function, line 1 the patched getter, line 2 whoever asked.
  var KIT_FILE = here ? here.split('?')[0] : 'kit/confluence.js';
  function calledByKit() {
    var lines = String(new Error().stack || '').split('\n').filter(function (l) { return /(https?|file):\/\//.test(l); });
    var caller = lines[2];
    return !caller || caller.indexOf(KIT_FILE) !== -1;
  }

  /* ------------------------------------------------------------------ storage (IDB) */
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var r = indexedDB.open('confluence-render', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('takes', { keyPath: 'id' }); r.result.createObjectStore('jobs', { keyPath: 'id' }); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }
  function idb(store, mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction(store, mode), s = tx.objectStore(store), out = fn(s);
        tx.oncomplete = function () { res(out && 'result' in out ? out.result : undefined); }; tx.onerror = function () { rej(tx.error); };
      });
    });
  }
  var takesFor = function () { return idb('takes', 'readonly', function (s) { return s.getAll(); }).then(function (all) { return (all || []).filter(function (t) { return t.path === PATH; }).sort(function (a, b) { return a.at < b.at ? -1 : 1; }); }); };
  var putTake = function (t) { return idb('takes', 'readwrite', function (s) { return s.put(t); }); };
  var delTake = function (id) { return idb('takes', 'readwrite', function (s) { return s.delete(id); }); };

  /* --------------------------------------------------------------------- the panel */
  var create = C.createPanel;
  function createPanel(opt) {
    opt = Object.assign({}, opt);
    if (RENDER) { opt.start = 'closed'; if (opt.storageKey) opt.storageKey += ':render'; }
    else if (PROJECT && realIW() >= 820) opt.start = 'open';   // in a project every copy keeps its panel open, so their pictures are the same size
    var actions = {}, labels = {}, actionNames = {};
    // actions people take: the bar's buttons and the panel's button rows, wrapped so a take can record them
    var wrap = function (id, fn, name) {
      actions[id] = fn; actionNames[id] = name || id;
      return function () { if (REC) REC.events.push([REC.t(), 'a', id]); return fn.apply(this, arguments); };
    };
    // [project] inside a project the bar's Pause plays and stops the whole project (timeline, sound, every experiment);
    // the page's own pause is kept for the project to call (C.render.sim)
    var host = function () { try { return PROJECT && !RENDER && parent !== W && parent.__project; } catch (e) { return null; } };
    if (PROJECT && !RENDER && Array.isArray(opt.bar)) opt.bar = opt.bar.map(function (it) {
      if (!it || it === '|' || typeof it.run !== 'function' || !(it.id === 'pause' || it.icon === 'pause')) return it;
      var own = it.run, isP = opt.isPaused;
      SIM = function (on) { var p = !!(isP && isP()); if (p === !!on) own(); };
      return Object.assign({}, it, { noRecord: true, run: function () { var h = host(); if (h) h.togglePlay(); else own(); } });
    });
    if (Array.isArray(opt.bar)) opt.bar = opt.bar.map(function (it) {
      if (!it || typeof it !== 'object' || typeof it.run !== 'function' || it.noRecord) return it;
      return Object.assign({}, it, { run: wrap('bar:' + (it.id || it.label), it.run, it.label) });
    });
    if (opt.shortcuts && typeof opt.shortcuts === 'object') {
      var sc = {};
      Object.keys(opt.shortcuts).forEach(function (key) {
        var it = opt.shortcuts[key];
        SHORTCUT_KEYS[key.toLowerCase()] = true;
        sc[key] = it && typeof it.run === 'function' ? Object.assign({}, it, { run: wrap('key:' + key, it.run, it.label) }) : it;
      });
      opt.shortcuts = sc;
    }
    Object.keys(EXTRA).forEach(function (id) { actions[id] = EXTRA[id].fn; if (EXTRA[id].name) actionNames[id] = EXTRA[id].name; });
    var tabs = Array.isArray(opt.tabs) ? opt.tabs : null;
    if (tabs) {
      opt.tabs = tabs.map(function (tab) {
        return Object.assign({}, tab, { groups: (tab.groups || []).map(function (g) {
          if (!g || !Array.isArray(g.rows)) return g;
          return Object.assign({}, g, { rows: g.rows.map(function (r) {
            if (Array.isArray(r)) { labels[r[0]] = r[1]; return r; }
            if (r && r.k) labels[r.k] = r.label;
            if (r && Array.isArray(r.colors)) r.colors.forEach(function (c) { labels[c.k] = c.label; });
            if (r && r.type === 'buttons' && Array.isArray(r.buttons)) {
              return Object.assign({}, r, { buttons: r.buttons.map(function (b) {
                return typeof b.onClick === 'function' ? Object.assign({}, b, { onClick: wrap('btn:' + tab.id + '/' + g.name + '/' + b.label, b.onClick, b.label) }) : b;
              }) });
            }
            return r;
          }) });
        }) });
      });
      if (!CLEAN && !RENDER) opt.tabs.push(Object.assign(renderTab(actionNames), host() ? { hidden: true } : {}));   // always the last tab; in a project the project's left panel renders, so this one is hidden (its Canvas keys still follow the project's shape)
    }
    opt.keep = (opt.keep || []).concat(CFX_KEYS);
    delete opt.presetTabName;                              // the design system: the first tab is always Presets
    if (!CLEAN && !RENDER) {                               // Record on the floating bar: starts and stops a take
      // Record is a red dot right after Pause, as in a music program; Canvas (size and shape) is an icon at the end that
      // opens its controls by the bar
      var items = Array.isArray(opt.bar) ? opt.bar.slice() : [];
      var rec = host() ? { id: 'cfx-rec', label: 'Record into the scenes', icon: 'record', noRecord: true, on: function () { var h = host(); return !!(h && h.armed()); }, run: function () { var h = host(); if (h) h.toggleRec(); } }
        : { id: 'cfx-rec', label: 'Record', icon: 'record', run: function () { toggleTake(panelRef); } };
      var pi = items.findIndex(function (a) { return a && a !== '|' && (a.id === 'pause' || a.icon === 'pause'); });
      if (pi >= 0) items.splice(pi + 1, 0, rec); else items.unshift(rec);
      if (host()) items.splice(items.indexOf(rec) + 1, 0, { id: 'cfx-mute', label: 'Mute', icon: MUTE_ICON, noRecord: true,
        on: function () { var h = host(); return !!(h && h.muted()); }, run: function () { var h = host(); if (h) h.toggleMute(); } });
      if (!host()) items.push('|', { id: 'cfx-canvas', label: 'Canvas', icon: CANVAS_ICON, pop: 'Canvas' });   // in a project the shape is set in the left panel's Render tab
      opt.bar = items;
    }
    if (host()) {                                          // [project] the project keeps the macros: they are made and turned in its left panel
      opt.scenesHidden = 'macros'; opt.scenesTabName = 'Macros';   // 2026-12-09: the experiment's own Macros tab (its knobs' ranges); scenes and setlist are the project's
    }
    // [gallery] preset pictures: the page's own are experiments/<slug>/presets/<name>.jpg (npm run preset-thumbs), yours are taken as you save
    if (!opt.presetThumb) opt.presetThumb = function (name) { return 'presets/' + presetFile(name) + '.jpg'; };
    if (!opt.snapPreset) opt.snapPreset = function () { return C.render.grab(360); };
    var userChange = opt.onChange;
    opt.onChange = function (k, v, def) {
      if (k.indexOf('cfx_') === 0) { if (panel) onCfx(k, v); return; }
      if (userChange) return userChange.apply(this, arguments);
    };

    var panel = create(opt);
    panelRef = panel;
    var root = panel.element;
    panel.__root = root;
    // What the page sees of the panel: while the canvas has a fixed size, the panel takes no room from it
    // (the picture is already placed beside it). The kit's own code still gets the real size, for its popovers and bar.
    if (!CLEAN) {
      var realRect = Element.prototype.getBoundingClientRect;
      root.getBoundingClientRect = function () {
        if ((SIZE.on || SIZE.dock) && !calledByKit()) return new DOMRect(W.innerWidth, 0, 0, W.innerHeight);
        return realRect.call(root);
      };
      ['offsetWidth', 'clientWidth'].forEach(function (prop) {
        var d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop) || Object.getOwnPropertyDescriptor(Element.prototype, prop);
        Object.defineProperty(root, prop, { configurable: true, get: function () { return (SIZE.on || SIZE.dock) && !calledByKit() ? 0 : d.get.call(root); } });
      });
    }
    var inset = panel.inset;
    if (inset) panel.inset = function () { var v = inset.call(panel); return SIZE.on || SIZE.dock ? 0 : v; };
    if (!CLEAN && !RENDER) {                             // [dock] opening, closing or widening the panel changes the window
      new MutationObserver(function () { syncDock(); realST(syncDock, 260); }).observe(root, { attributes: true, attributeFilter: ['class'] });
      syncDock();
    }
    panel.__actions = actions; panel.__labels = labels;

    var tick = panel.tick;
    panel.tick = function () {
      var r = tick.apply(panel, arguments);
      if (REC || EDITS.on) watch(panel);
      ticked = true;
      return r;
    };
    if (RENDER && !DRIVE) bootRender(panel);
    else if (!CLEAN && tabs) initUI(panel);
    if (virtual) reseed();
    return panel;
  }

  /* ---------------------------------------------------------------- the Render tab */
  var CANVAS_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3v14h14"/><path d="M3 7h14v14"/></svg>';   // crop marks
  var CFX_KEYS = ['cfx_aspect', 'cfx_res', 'cfx_w', 'cfx_h', 'cfx_look', 'cfx_secs', 'cfx_fps', 'cfx_quality', 'cfx_start', 'cfx_warm', 'cfx_first', 'cfx_edits'];
  var savedSize = lsGet(KEY_SIZE) || {};
  function renderTab(names) {
    // the experiment's own actions, for "First press" (pausing is never what you want there)
    var acts = [['', 'Nothing']], seen = {};
    Object.keys(names).forEach(function (id) {
      var name = String(names[id]);
      if (/^(pause|play)\b/i.test(name) || seen[name.toLowerCase()]) return;
      seen[name.toLowerCase()] = true; acts.push([id, name]);
    });
    var px = function (v) { return Math.round(v) + ' px'; };
    return { id: 'render', name: 'Render', groups: [
      { name: 'Canvas', id: 'cfx-canvas', open: true, rows: [
        { type: 'note', text: 'Give the picture a fixed size to work at and to export. It is shown scaled to fit beside the panel.' },
        { k: 'cfx_aspect', type: 'chips', shapes: true, label: 'Aspect', value: savedSize.aspect || 'window',
          options: [['window', 'Window'], ['16:9', '16:9'], ['9:16', '9:16'], ['1:1', '1:1'], ['4:5', '4:5'], ['4:3', '4:3'], ['21:9', '21:9'], ['free', 'Free']],
          tip: 'The shape of the picture. Window follows the window as it is; Free lets width and height be anything.' },
        { k: 'cfx_res', type: 'chips', label: 'Resolution', value: savedSize.res || '1080', options: [['1080', '1080p'], ['1440', '1440p'], ['2160', '4K'], ['custom', 'Custom']],
          tip: 'The short side of the picture: 1080p 16:9 is 1920 × 1080, 1080p 9:16 is 1080 × 1920, 4K 16:9 is 3840 × 2160.' },
        { k: 'cfx_w', label: 'Width', min: 256, max: 7680, step: 2, value: savedSize.w || 1920, format: px, lfo: false, tip: 'In pixels; the height follows to keep the aspect, unless the aspect is Free. Double-click to type a number.' },
        { k: 'cfx_h', label: 'Height', min: 256, max: 7680, step: 2, value: savedSize.h || 1080, format: px, lfo: false, tip: 'In pixels; the width follows to keep the aspect, unless the aspect is Free. Double-click to type a number.' },
        { k: 'cfx_look', type: 'chips', label: 'Larger than the screen', value: savedSize.look || 'same', options: [['same', 'Same look'], ['detail', 'More detail']],
          tip: 'Same look draws as a 1080p screen would, only sharper. More detail draws at the full size, so particles, grain and lines come out finer.' },
      ] },
      { name: 'Takes', id: 'cfx-takes', rows: [
        { type: 'note', text: 'A take records what you do while the scene runs: knobs, presets, scenes, macros, the bar, the pointer and keys. Render it afterwards at full quality.' },
        { type: 'buttons', buttons: [{ label: 'Record take', onClick: function (p) { toggleTake(p); } }] },
        { type: 'custom', build: function (el, p) { takesEl = el; drawTakes(); } },
      ] },
      { name: 'Export', id: 'cfx-export', rows: [
        { k: 'cfx_secs', label: 'Length', min: 1, max: 600, step: 1, value: 10, format: function (v) { return v >= 60 ? Math.floor(v / 60) + ':' + String(Math.round(v % 60)).padStart(2, '0') : Math.round(v) + ' s'; }, lfo: false, tip: 'Picking a take sets this to its length.' },
        { k: 'cfx_fps', type: 'chips', label: 'Frame rate', value: 30, options: [[24, '24'], [30, '30'], [60, '60']] },
        { k: 'cfx_quality', type: 'chips', label: 'Quality', value: 'good', options: [['small', 'Small file'], ['good', 'Good'], ['high', 'High']] },
        { k: 'cfx_start', type: 'chips', label: 'Start', value: 'fresh', options: [['fresh', 'From the beginning'], ['warm', 'After a warm-up']],
          tip: 'A render always starts the scene afresh. From the beginning records from its very first frame; After a warm-up lets it run unrecorded first, so it has settled.' },
        { k: 'cfx_warm', label: 'Warm-up', min: 0, max: 30, step: .5, value: 3, format: function (v) { return v ? v.toFixed(1) + ' s' : 'none'; }, lfo: false, tip: 'Used when Start is After a warm-up. With a take, rounded up to land on the beat the take started on.' },
        { k: 'cfx_first', type: 'chips', label: 'First press', value: '', options: acts,
          tip: 'One of the scene\'s own actions, pressed just before the first recorded frame: Clear, say, so the picture builds up from nothing.' },
        { k: 'cfx_edits', type: 'chips', label: 'Export edits', value: 'off', options: [['off', 'Off'], ['on', 'On']],
          tip: 'While on, any control you change is kept for the export and used for the whole render, over the take. Turning it off puts back what you had.' },
        { type: 'custom', build: function (el, p) { editsEl = el; drawEdits(); } },
        { type: 'buttons', buttons: [{ label: 'Render video', onClick: function (p) { startRender(p); } }] },
        { type: 'custom', build: function (el) { noteEl = el; el.className = 'ctl-note cfx-msg'; } },
      ] },
    ] };
  }

  // Aspect: the kit draws it as a row of shapes (chips with shapes: true)

  var KEY_PICK = 'cfx.take:' + PATH;                    // the picked take survives a render's reload
  var takesEl = null, editsEl = null, noteEl = null, TAKES = [], SELECTED = lsGet(KEY_PICK);
  function pickTake(id) { SELECTED = id || null; lsSet(KEY_PICK, SELECTED); }
  var EDITS = { on: false, vals: lsGet(KEY_EDITS) || {}, before: {}, last: null };
  var say = function (t) { if (noteEl) noteEl.textContent = t || ''; };
  function label(p, k) { return (p.__labels && p.__labels[k]) || k; }
  function fmtT(s) { s = Math.round(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function initUI(p) {
    // the Canvas group's own values are the truth once the panel exists
    var v = p.values;
    applySizeFrom(p, true);
    EDITS.on = false; if (v.cfx_edits === 'on') p.set('cfx_edits', 'off');
    takesFor().then(function (t) {
      TAKES = t;
      if (SELECTED && !TAKES.some(function (x) { return x.id === SELECTED; })) pickTake(null);
      drawTakes();
    }).catch(function () {});
    var st = D.createElement('style');
    st.textContent = CSS;
    D.head.appendChild(st);
    realST(layout, 0);
    // the panel opening or closing changes the room beside it
    new MutationObserver(function () { layout(); }).observe(p.__root, { attributes: true, attributeFilter: ['class'] });
  }
  var syncing = false;
  function onCfx(k, v) {
    var p = panelRef;
    if (!p || syncing || RENDER) return;
    var V = p.values, set = function (key, val) { syncing = true; try { p.set(key, val); } finally { syncing = false; } };
    if (k === 'cfx_aspect' || k === 'cfx_res') {
      if (k === 'cfx_res' && V.cfx_aspect === 'window' && v !== 'custom') set('cfx_aspect', '16:9');   // a resolution needs a shape
      var sz = sizeFor(V.cfx_aspect, V.cfx_res);
      if (k === 'cfx_aspect' && V.cfx_res === 'custom' && ASPECTS[V.cfx_aspect]) {           // keep the width, fit the height
        var r = ASPECTS[V.cfx_aspect]; sz = [even(V.cfx_w), even(V.cfx_w * r[1] / r[0])];
      }
      if (sz) { set('cfx_w', sz[0]); set('cfx_h', sz[1]); }
      applySizeFrom(p);
    } else if (k === 'cfx_w' || k === 'cfx_h') {
      if (V.cfx_aspect === 'window') set('cfx_aspect', 'free');
      var ar = ASPECTS[V.cfx_aspect];
      if (ar) {                                             // the other side follows, to keep the aspect
        if (k === 'cfx_w') set('cfx_h', even(V.cfx_w * ar[1] / ar[0])); else set('cfx_w', even(V.cfx_h * ar[0] / ar[1]));
      }
      var match = ['1080', '1440', '2160'].filter(function (res) { var z = sizeFor(V.cfx_aspect, res); return z && z[0] === even(V.cfx_w) && z[1] === even(V.cfx_h); })[0];
      set('cfx_res', match || 'custom');
      applySizeFrom(p);
    } else if (k === 'cfx_look') applySizeFrom(p);
    else if (k === 'cfx_edits') setEdits(p, v === 'on');
  }
  function applySizeFrom(p, quiet) {
    var v = p.values, win = v.cfx_aspect === 'window';
    var w = win ? 0 : v.cfx_w, h = win ? 0 : v.cfx_h;
    lsSet(KEY_SIZE, { aspect: v.cfx_aspect, res: v.cfx_res, w: w, h: h, look: v.cfx_look });
    if (quiet && SIZE.on === !!w && (!w || (SIZE.w === even(w) && SIZE.h === even(h)))) { layout(); return; }
    setSize(w, h, v.cfx_look);
  }

  /* --- export edits */
  function setEdits(p, on) {
    if (on === EDITS.on) return;
    if (on && REC) { say('Stop the take first.'); p.set('cfx_edits', 'off'); return; }
    EDITS.on = on;
    var snap = p.snapshot();
    if (on) {
      EDITS.before = {};
      Object.keys(snap).forEach(function (k) { if (k.indexOf('cfx_') !== 0 && k.indexOf('__') !== 0) EDITS.before[k] = snap[k]; });
      Object.keys(EDITS.vals).forEach(function (k) { if (k in snap) p.set(k, EDITS.vals[k]); });   // show the export as it will be
      EDITS.last = p.snapshot();
      say('Export edits on: what you change now is kept for the export.');
    } else {
      Object.keys(EDITS.vals).forEach(function (k) { if (k in EDITS.before) p.set(k, EDITS.before[k]); });
      EDITS.last = null;
      say('Back to the live settings. The export edits are kept.');
    }
    drawEdits();
  }
  function drawEdits() {
    if (!editsEl) return;
    var p = panelRef, ks = Object.keys(EDITS.vals);
    editsEl.className = 'cfx-list';
    if (!ks.length) { editsEl.innerHTML = '<div class="cfx-empty">No export edits.</div>'; return; }
    editsEl.innerHTML = ks.map(function (k) {
      var v = EDITS.vals[k];
      return '<div class="cfx-item"><span class="cfx-name">' + esc(label(p, k)) + '</span><span class="cfx-val">' + esc(typeof v === 'number' ? +v.toFixed(3) : v) +
        '</span><button type="button" class="cfx-x" data-k="' + esc(k) + '" aria-label="Remove">×</button></div>';
    }).join('') + '<button type="button" class="cfx-link" data-clear>Clear all</button>';
    editsEl.onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-clear')) EDITS.vals = {}; else delete EDITS.vals[b.dataset.k];
      lsSet(KEY_EDITS, EDITS.vals); drawEdits();
    };
  }

  /* --- watching the panel: takes and export edits */
  /* a take notes the sound file's place when the take starts and whenever it starts, stops or jumps (a loop wraps by itself) */
  function soundMark(force) {
    if (!REC || !SOUND) return;
    var s = null; try { s = SOUND.state(); } catch (e) {} if (!s) return;
    var t = REC.t(), m = REC.snd, on = !!s.playing, pos = +s.pos || 0, dur = isFinite(+s.dur) ? +s.dur : 0;
    if (!force && m) {
      var want = m.on ? m.pos + (t - m.t) : m.pos; if (dur > 0) want = want % dur;
      var off = Math.abs(pos - want); if (dur > 0) off = Math.min(off, dur - off);
      if (m.on === on && (!on || off < 0.25)) return;
    }
    REC.snd = { t: t, pos: pos, on: on };
    REC.events.push([t, 'a', 'cfx-snd', [+pos.toFixed(4), on ? 1 : 0, +dur.toFixed(4)]]);
  }
  function soundMarks(job) {
    var ev = (job.take && job.take.events) || [], out = [];
    ev.forEach(function (e) { if (e[1] === 'a' && e[2] === 'cfx-snd' && Array.isArray(e[3])) out.push({ t: e[0], pos: +e[3][0] || 0, on: !!e[3][1], dur: +e[3][2] || 0 }); });
    if (!job.take && SOUND && SOUND.untaken && SOUND.untaken()) out.push({ t: 0, pos: 0, on: true, dur: 0 });   // no take: the file from its start
    return out;
  }
  function soundAt(t) {                                 // where the file is at video time t, by the marks
    var m = null; if (!MARKS || t == null) return { on: false, pos: 0 };
    for (var i = 0; i < MARKS.length && MARKS[i].t <= t + 1e-6; i++) m = MARKS[i];
    if (!m || t < 0) return { on: false, pos: 0 };
    var pos = m.on ? m.pos + (t - m.t) : m.pos; if (m.dur > 0) pos = ((pos % m.dur) + m.dur) % m.dur;
    return { on: m.on, pos: pos };
  }
  /* the stretch of the file the take heard, as plain samples */
  function soundPcm(buf, secs) {
    var sr = buf.sampleRate, n = Math.max(1, Math.round(secs * sr)), L = buf.length, chs = Math.min(2, buf.numberOfChannels);
    var src = [], out = [], F = Math.round(sr * 0.004);
    for (var c = 0; c < chs; c++) { src.push(buf.getChannelData(c)); out.push(new Float32Array(n)); }
    for (var i = 0; i < MARKS.length; i++) {
      var m = MARKS[i]; if (!m.on) continue;
      var a = Math.max(0, Math.round(m.t * sr)), b = i + 1 < MARKS.length ? Math.min(n, Math.round(MARKS[i + 1].t * sr)) : n;
      var p0 = Math.round(m.pos * sr) - a;
      for (var c2 = 0; c2 < chs; c2++) {
        var s = src[c2], o = out[c2];
        for (var j = a; j < b; j++) {
          var k = (p0 + j) % L; if (k < 0) k += L;
          var g = Math.min(1, (j - a + (a === 0 ? F : 0)) / F, (b - j + (b === n ? F : 0)) / F);   // a few ms of fade where it starts or stops
          o[j] = s[k] * g;
        }
      }
    }
    return { sr: sr, chs: chs, n: n, data: out };
  }
  async function soundCodec(sr, chs) {
    if (!W.AudioEncoder) return null;
    var tries = [{ codec: 'mp4a.40.2', mux: 'aac', bitrate: 256000 }, { codec: 'opus', mux: 'opus', bitrate: 192000 }];
    for (var i = 0; i < tries.length; i++) {
      var c = { codec: tries[i].codec, sampleRate: sr, numberOfChannels: chs, bitrate: tries[i].bitrate };
      try { var r = await AudioEncoder.isConfigSupported(c); if (r.supported) return { enc: c, mux: tries[i].mux }; } catch (e) {}
    }
    return null;
  }
  async function soundEncode(muxer, cfg, pcm) {
    var err = null, enc = new AudioEncoder({ output: function (chunk, meta) { muxer.addAudioChunk(chunk, meta); }, error: function (e) { err = e; } });
    enc.configure(cfg.enc);
    var block = 4096;
    for (var a = 0; a < pcm.n; a += block) {
      var len = Math.min(block, pcm.n - a), planar = new Float32Array(len * pcm.chs);
      for (var c = 0; c < pcm.chs; c++) planar.set(pcm.data[c].subarray(a, a + len), c * len);
      var ad = new AudioData({ format: 'f32-planar', sampleRate: pcm.sr, numberOfFrames: len, numberOfChannels: pcm.chs, timestamp: Math.round(a * 1e6 / pcm.sr), data: planar });
      enc.encode(ad); ad.close();
      if (err) throw err;
      await C.encoderRoom(enc, 20, sleep, function () { return err; });
    }
    await enc.flush(); enc.close();
    if (err) throw err;
  }

  function watch(p) {
    var snap = p.snapshot();
    if (REC) {
      soundMark(false);
      var t = REC.t(), last = REC.last;
      for (var k in snap) if (k.indexOf('cfx_') !== 0 && snap[k] !== last[k]) REC.events.push([t, 'v', k, snap[k]]);
      REC.last = snap;
      var lf = JSON.stringify(p.lfos());
      if (lf !== REC.lfos) { REC.lfos = lf; REC.events.push([t, 'l', JSON.parse(lf)]); }
      var lbl = fmtT(t);
      if (lbl !== REC.shown) { REC.shown = lbl; if (REC.btn) REC.btn.textContent = 'Stop take · ' + lbl; recBar(p, lbl); }
      if (t > 1800) toggleTake(p);                          // half an hour is plenty
    }
    if (EDITS.on && EDITS.last) {
      var changed = false;
      for (var k2 in snap) if (k2.indexOf('cfx_') !== 0 && k2.indexOf('__') !== 0 && snap[k2] !== EDITS.last[k2]) { EDITS.vals[k2] = snap[k2]; changed = true; }
      EDITS.last = snap;
      if (changed) { lsSet(KEY_EDITS, EDITS.vals); drawEdits(); }
    }
  }

  /* --- takes */
  function takeButton(p) {
    var bs = p.__root.querySelectorAll('button');
    for (var i = 0; i < bs.length; i++) if (/^(Record take|Stop take)/.test(bs[i].textContent.trim())) return bs[i];
    return null;
  }
  function recBar(p, lbl) {                                // the bar's red dot: pulsing with the time beside it while a take runs
    var b = p.bar && p.bar() && p.bar().querySelector('[data-icon="record"]'); if (!b) return;
    b.classList.toggle('cfx-recording', lbl != null);
    var t = b.querySelector('.cfx-rtime');
    if (lbl == null) { if (t) t.remove(); b.setAttribute('aria-label', 'Record'); b.title = 'Record a take'; return; }
    if (!t) { t = D.createElement('span'); t.className = 'cfx-rtime'; b.appendChild(t); }
    t.textContent = lbl; b.setAttribute('aria-label', 'Stop the take, ' + lbl); b.title = 'Stop the take';
  }
  function toggleTake(p) {
    if (!REC) {
      if (EDITS.on) p.set('cfx_edits', 'off');
      var t0 = now();
      REC = { t: function () { return +((now() - t0) / 1000).toFixed(4); }, events: [], last: p.snapshot(), lfos: JSON.stringify(p.lfos()),
        start: p.exportJson(), page: pageState(), beats: p.beats ? p.beats() : 0, btn: takeButton(p), size: lsGet(KEY_SIZE), shown: '' };
      soundMark(true);
      if (REC.btn) REC.btn.textContent = 'Stop take · 0:00';
      recBar(p, '0:00');
      say('Recording. Everything you do is in the take until you stop it.');
      return;
    }
    var r = REC; REC = null;
    if (r.btn) r.btn.textContent = 'Record take';
    recBar(p, null);
    var dur = r.t();
    if (dur < 0.5) { say('That take was too short to keep.'); return; }
    var take = { id: 't' + Date.now().toString(36), path: PATH, name: 'Take ' + (TAKES.length + 1), at: new Date().toISOString(), dur: dur,
      beats: r.beats, start: r.start, page: r.page, size: r.size, events: r.events, seed: (realRandom() * 4294967295) >>> 0, v: 1 };
    TAKES.push(take); pickTake(take.id);
    p.set('cfx_secs', Math.max(1, Math.ceil(dur)));
    putTake(take).then(function () { say(take.name + ' kept: ' + fmtT(dur) + '.'); }).catch(function () { say(take.name + ' recorded, but this browser could not keep it. Save it as a file.'); });
    drawTakes();
  }
  function drawTakes() {
    if (!takesEl) return;
    takesEl.className = 'cfx-list';
    var row = function (id, name, meta, sel, tools) {
      return '<div class="cfx-item cfx-pick" data-id="' + id + '" aria-current="' + sel + '"><span class="cfx-dot"></span><span class="cfx-name">' + esc(name) +
        '</span><span class="cfx-val">' + esc(meta) + '</span>' + tools + '</div>';
    };
    takesEl.innerHTML = row('', 'Current settings', 'no take', !SELECTED, '') + TAKES.map(function (t) {
      return row(t.id, t.name, fmtT(t.dur), SELECTED === t.id,
        '<button type="button" class="cfx-x" data-save="' + t.id + '" title="Save as a file" aria-label="Save as a file">↓</button>' +
        '<button type="button" class="cfx-x" data-del="' + t.id + '" title="Delete (click twice)" aria-label="Delete">×</button>');
    }).join('') + '<button type="button" class="cfx-link" data-open>Open a take file…</button>';
    takesEl.onclick = function (e) {
      var b = e.target.closest('button');
      if (b && b.dataset.del) {
        if (b.dataset.armed) { delTake(b.dataset.del).catch(function () {}); TAKES = TAKES.filter(function (t) { return t.id !== b.dataset.del; }); if (SELECTED === b.dataset.del) pickTake(null); drawTakes(); }
        else { b.dataset.armed = '1'; b.textContent = 'Delete?'; realST(function () { if (b.isConnected) { delete b.dataset.armed; b.textContent = '×'; } }, 2500); }
        return;
      }
      if (b && b.dataset.save) {
        var t = TAKES.find(function (x) { return x.id === b.dataset.save; });
        download(new Blob([JSON.stringify({ format: 'confluence-take', version: 1, take: t })], { type: 'application/json' }), fileStem() + '-' + slug(t.name) + '.take.json');
        return;
      }
      if (b && b.hasAttribute('data-open')) { openTakeFile(); return; }
      var it = e.target.closest('.cfx-pick');
      if (!it) return;
      pickTake(it.dataset.id);
      var tk = TAKES.find(function (x) { return x.id === SELECTED; });
      if (tk && panelRef) panelRef.set('cfx_secs', Math.max(1, Math.ceil(tk.dur)));
      drawTakes();
    };
    takesEl.ondblclick = function (e) {
      var it = e.target.closest('.cfx-pick'); if (!it || !it.dataset.id) return;
      var tk = TAKES.find(function (x) { return x.id === it.dataset.id; });
      var n = prompt('Name this take', tk.name);
      if (n && n.trim()) { tk.name = n.trim(); putTake(tk).catch(function () {}); drawTakes(); }
    };
  }
  function openTakeFile() {
    var inp = D.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = function () {
      var f = inp.files[0]; if (!f) return;
      f.text().then(function (txt) {
        var d = JSON.parse(txt), t = d && d.take;
        if (!t || !Array.isArray(t.events)) throw new Error('not a take');
        t.id = 't' + Date.now().toString(36); t.path = PATH;
        TAKES.push(t); pickTake(t.id); putTake(t).catch(function () {}); drawTakes();
        say('Opened ' + t.name + '.');
      }).catch(function () { say('That file is not a take.'); });
    };
    inp.click();
  }
  var slug = function (s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); };
  var fileStem = function () { var m = PATH.match(/experiments\/([^/]+)\//); return (m ? m[1] : slug(D.title)) || 'experiment'; };
  function download(blob, name) {
    var a = D.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    D.body.appendChild(a); a.click(); a.remove();
    realST(function () { URL.revokeObjectURL(a.href); }, 60000);
  }

  /* --- starting a render: the job goes to IndexedDB, the page reloads with ?render */
  function startRender(p, untaken) {                     // untaken: whatever take is picked, this one is made from the settings
    if (untaken) { pickTake(null); drawTakes(); }
    if (REC) { say('Stop the take first.'); return; }
    if (!W.VideoEncoder) { say('This browser cannot make videos. Use a recent Chrome or Safari.'); return; }
    var v = p.values, take = SELECTED ? TAKES.find(function (t) { return t.id === SELECTED; }) : null;
    var w, h, look = v.cfx_look;
    if (v.cfx_aspect === 'window') { var dpr = Math.min(realDPR(), 2); w = even(realIW() * dpr); h = even((realIH() - SIZE.bh) * dpr); look = 'same'; }
    else { w = v.cfx_w; h = v.cfx_h; }
    var start = take ? take.start : p.exportJson();
    if (EDITS.on) { // the live values are the export's now; the start keeps the ones from before
      start = JSON.parse(JSON.stringify(start));
      Object.keys(EDITS.before).forEach(function (k) { if (start.values && k in EDITS.vals) start.values[k] = EDITS.before[k]; });
    }
    var job = { id: 'j' + Date.now().toString(36), path: PATH, at: Date.now(), take: take ? { events: take.events, beats: take.beats, name: take.name, dur: take.dur } : null,
      start: start, page: take ? take.page : pageState(), edits: Object.assign({}, EDITS.vals), secs: v.cfx_secs, fps: +v.cfx_fps, quality: v.cfx_quality, warm: v.cfx_start === 'warm' ? v.cfx_warm : 0, first: v.cfx_first || '', w: even(w), h: even(h), look: look,
      name: fileStem() + (take ? '-' + slug(take.name) : '') + '-' + even(w) + 'x' + even(h) };
    var q = new URLSearchParams(location.search);          // keep the page's own settings (e.g. ?mosh), add the render's
    var add = { render: job.id, w: job.w, h: job.h, look: look, view: SIZE.on && SIZE.s ? +SIZE.s.toFixed(4) : 1, seed: take ? take.seed : (realRandom() * 4294967295) >>> 0 };
    Object.keys(add).forEach(function (k) { q.set(k, add[k]); });
    say('Starting the render…');
    idb('jobs', 'readwrite', function (s) { return s.put(job); }).then(function () {
      location.href = location.pathname + '?' + q.toString();
    }).catch(function (e) { say('Could not start the render: ' + e.message); });
  }

  /* ------------------------------------------------------------- the render itself */
  var ui = null;
  function overlay() {
    var st = D.createElement('style');
    st.textContent = CSS + '.ctl-panel,.ctl-fab,.ctl-bar,.ctl-cambtn,.ctl-camhint{display:none!important}';
    D.head.appendChild(st);
    var block = D.createElement('div'); block.className = 'cfx-ui cfx-block'; D.body.appendChild(block);
    var el = D.createElement('div'); el.className = 'cfx-ui cfx-progress';
    el.innerHTML = '<div class="cfx-line"><span></span></div><span class="cfx-text">Getting ready…</span><span class="cfx-div"></span>' +
      '<button type="button" class="cfx-btn" data-act="cancel">Cancel</button>';
    D.body.appendChild(el);
    ui = { el: el, text: el.querySelector('.cfx-text'), bar: el.querySelector('.cfx-line span') };
    el.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.act === 'cancel') { cancelled = true; back(); }
      if (b.dataset.act === 'back') back();
      if (b.dataset.act === 'again' && lastBlob) download(lastBlob, lastName);
    });
    W.addEventListener('keydown', function (e) { if (e.key === 'Escape') { cancelled = true; back(); } });
  }
  // what a page keeps outside its panel (where the camera has walked to): { get: () => plain data, set: (data, taken) }, see C.render.state
  function pageState() { try { return C.render.state ? C.render.state.get() : null; } catch (e) { console.error(e); return null; } }
  var cancelled = false, lastBlob = null, lastName = '';
  function back() {                                      // the page as it was, without the render's settings
    var q = new URLSearchParams(location.search);
    ['render', 'w', 'h', 'look', 'seed'].forEach(function (k) { q.delete(k); });
    var rest = q.toString();
    location.href = location.pathname + (rest ? '?' + rest : '');
  }
  function show(t, frac) { if (ui) { ui.text.textContent = t; if (frac != null) ui.bar.style.width = (Math.max(0, Math.min(1, frac)) * 100).toFixed(2) + '%'; } }
  function done(msg, ok) {
    if (!ui) return;
    ui.text.textContent = msg;
    ui.el.querySelector('[data-act="cancel"]').outerHTML = (ok ? '<button type="button" class="cfx-btn" data-act="again">Download again</button>' : '') +
      '<button type="button" class="cfx-btn cfx-primary" data-act="back">Back to the experiment</button>';
  }
  function loadScript(src) {
    return new Promise(function (res, rej) { var s = D.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('could not load ' + src)); }; D.head.appendChild(s); });
  }
  var sleep = function (ms) { return new Promise(function (r) { realST(r, ms); }); };

  function bootRender(panel) {
    var start = function () { overlay(); runRender(panel).catch(function (e) { console.error(e); done('The render stopped: ' + (e && e.message || e), false); }); };
    if (D.body) start(); else D.addEventListener('DOMContentLoaded', start);
  }

  // one frame of the page: due timers, then every frame callback, waiting for any that is async
  function step(dtMs) {
    vt += dtMs;
    runTimers();
    var q = rafQ; rafQ = [];
    var pending = [];
    for (var i = 0; i < q.length; i++) {
      try { var r = q[i].cb(vt); if (r && typeof r.then === 'function') pending.push(r); } catch (e) { console.error(e); }
    }
    return pending.length ? Promise.all(pending).catch(function (e) { console.error(e); }) : null;
  }

  // [gallery] a page that builds things in real time (shaders compiling) says so with C.render.busy = () => bool: a stepped clock
  // waits for it after each frame, so a render or a check never runs on with half-built parts, and comes out the same every time
  async function settle() {
    var t0 = realNow();
    while (C.render.busy && C.render.busy() && realNow() - t0 < 120000) await sleep(40);
  }

  async function runRender(panel) {
    var job = await idb('jobs', 'readonly', function (s) { return s.get(RENDER); });
    if (!job) { done('This render was already made or has expired.', false); return; }
    idb('jobs', 'readwrite', function (s) { return s.delete(job.id); }).catch(function () {});
    if (!W.Mp4Muxer) await loadScript(KIT_BASE + 'lib/mp4-muxer.js');

    // 1. let the page start: real time passes until it asks for its first frame
    show('Getting ready…', 0);
    var t0 = realNow();
    while (!rafQ.length) {
      if (realNow() - t0 > 30000) throw new Error('the experiment did not start drawing');
      var a = realNow(); await sleep(16); vt += realNow() - a; runTimers();
    }
    vt = Math.round(vt);                                // (whole ms from here on, for the same reason)
    if (SOUND && SOUND.ready) { show('Reading the sound…', 0); try { await SOUND.ready(); } catch (e) { console.error(e); } }   // a layer that reads the file itself (Spectrogram)
    // 2. the settings the take started from, then the export edits on top
    C.render.take = job.take ? job.take.events : null;  // other layers (glitch.js) replay from it
    if (job.start) panel.importJson(job.start);
    if (C.render.state && job.page) try { C.render.state.set(job.page, !!job.take); } catch (e) { console.error(e); }
    // the settings presets leave alone (Glitch, Grid, Tracker, Sound: the panel's keep list) aren't loaded by importJson; set them here
    if (job.start && job.start.values) Object.keys(job.start.values).forEach(function (k) { if (k in panel.values && panel.values[k] !== job.start.values[k]) panel.set(k, job.start.values[k]); });
    var edits = job.edits || {};
    if (job.start && job.start.values && 'autores' in job.start.values && !('autores' in edits)) edits.autores = 'off';  // a render must not lower its own resolution
    Object.keys(edits).forEach(function (k) { if (k in panel.values) panel.set(k, edits[k]); });
    layout();
    MARKS = soundMarks(job);                              // after the settings: whether the page listens to its file can depend on them

    var fps = job.fps || 30, dt = 1000 / fps, total = Math.max(1, Math.round((job.secs || 10) * fps));
    // warm-up, rounded up so the beat lands where it was when the take started
    var tempo = +(panel.values.__tempo || (job.start && job.start.values && job.start.values.__tempo) || 120);
    var warm = Math.max(0, job.warm || 0);
    if (job.take && tempo > 0 && warm > 0) {
      var spb = 60 / tempo, want = (((job.take.beats || 0) % 16) + 16) % 16;   // where in a four-bar phrase the take began
      var n = Math.max(0, Math.ceil((warm / spb - want) / 16));
      warm = (want + 16 * n) * spb;
    }
    var warmFrames = Math.round(warm * fps);
    var pressFirst = function () {                        // "First press": one of the scene's actions, just before frame 0
      var fn = job.first && panel.__actions[job.first];
      if (fn) try { fn(panel); } catch (x) { console.error(x); }
    };
    if (!warmFrames) pressFirst();
    for (var i = 0; i < warmFrames && !cancelled; i++) {
      RT = (i - warmFrames) / fps;
      var gw = gates(); if (gw) await gw;
      var pw = step(dt); if (pw) await pw; await settle();
      if (lastQueue) await lastQueue.onSubmittedWorkDone();
      if (i % 10 === 0) { show('Warming up · ' + Math.round(i / fps) + ' s of ' + Math.round(warm) + ' s', 0); await sleep(0); }
    }

    if (warmFrames) pressFirst();

    // 3. the encoder
    var W_ = job.w, H_ = job.h;
    // bits per pixel per frame: grainy, particle-heavy pictures need plenty (4K30 High ≈ 90 Mbps)
    var bpp = { small: 0.08, good: 0.18, high: 0.35 }[job.quality] || 0.18;
    var bitrate = Math.round(Math.min(W_ * H_ * fps * bpp, 240e6));
    var mbps = Math.ceil(W_ / 16) * Math.ceil(H_ / 16) * fps;
    var levels = [[0x28, 245760], [0x2a, 522240], [0x32, 589824], [0x33, 983040], [0x34, 2073600], [0x3c, 4177920], [0x3d, 8355840], [0x3e, 16711680]];
    var tries = [];
    levels.forEach(function (l) { if (l[1] >= mbps) tries.push({ codec: 'avc1.6400' + l[0].toString(16).padStart(2, '0'), mux: 'avc' }); });
    tries.push({ codec: 'hvc1.1.6.L153.B0', mux: 'hevc' }, { codec: 'hvc1.1.6.L186.B0', mux: 'hevc' });
    var cfg = null;
    for (var c = 0; c < tries.length && !cfg; c++) {
      var probe = { codec: tries[c].codec, width: W_, height: H_, bitrate: bitrate, framerate: fps, latencyMode: C.encoderMode() };
      if (tries[c].mux === 'avc') probe.avc = { format: 'avc' };
      try { var sup = await VideoEncoder.isConfigSupported(probe); if (sup.supported) cfg = { enc: probe, mux: tries[c].mux }; } catch (e) {}
    }
    if (!cfg) throw new Error('this browser cannot encode a ' + W_ + ' × ' + H_ + ' video. Try 4K or smaller');
    // the sound the take heard, if the page played a file
    var pcm = null, acfg = null, noSound = '';
    if (SOUND && MARKS.some(function (m) { return m.on; })) {
      show('Reading the sound…', 0);
      try {
        var abuf = await SOUND.buffer();
        if (abuf) { pcm = soundPcm(abuf, total / fps); acfg = await soundCodec(pcm.sr, pcm.chs); if (!acfg) { pcm = null; noSound = 'this browser cannot encode sound'; } }
        else noSound = 'the sound file is no longer on this page';
      } catch (e) { console.error(e); pcm = null; noSound = 'the sound file could not be read'; }
    }
    var muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: cfg.mux, width: W_, height: H_, frameRate: fps },
      audio: pcm ? { codec: acfg.mux, numberOfChannels: pcm.chs, sampleRate: pcm.sr } : undefined, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
    if (pcm) { show('Encoding the sound…', 0); await soundEncode(muxer, acfg, pcm); }
    var encErr = null;
    var enc = new VideoEncoder({ output: function (chunk, meta) { try { muxer.addVideoChunk(chunk, meta); } catch (e) { encErr = encErr || e; } }, error: function (e) { encErr = e; } });
    enc.configure(cfg.enc);
    var out = (typeof OffscreenCanvas !== 'undefined') ? new OffscreenCanvas(W_, H_) : Object.assign(D.createElement('canvas'), { width: W_, height: H_ });
    var octx = out.getContext('2d');

    // 4. frames: replay the take, draw, capture, encode
    var events = (job.take && job.take.events) || [], ei = 0;
    var t1 = realNow(), canvas = null, layers = [];
    var stage = getComputedStyle(D.body).backgroundColor;      // what shows through a see-through picture
    if (!stage || stage === 'rgba(0, 0, 0, 0)' || stage === 'transparent') stage = getComputedStyle(D.documentElement).backgroundColor;
    if (!stage || stage === 'rgba(0, 0, 0, 0)' || stage === 'transparent') stage = '#000';
    for (var f = 0; f < total; f++) {
      if (cancelled) return;
      if (encErr) throw encErr;
      var tSec = f / fps; RT = tSec;
      while (ei < events.length && events[ei][0] <= tSec) { replay(panel, events[ei], edits); ei++; }
      var gr = gates(); if (gr) await gr;
      var pr = step(dt); if (pr) await pr; await settle();
      canvas = canvas && canvas.isConnected ? canvas : findCanvas();
      if (!canvas) throw new Error('no canvas to record');
      if (f % 15 === 0) layers = stackOrder([canvas].concat(findLayers(canvas)));
      octx.fillStyle = stage; octx.fillRect(0, 0, W_, H_);
      for (var li = 0; li < layers.length; li++) {       // in the same task the frame was drawn in
        var L = layers[li];
        if (L === canvas || getComputedStyle(L).visibility !== 'hidden') octx.drawImage(L, 0, 0, W_, H_);
      }
      var frame = new VideoFrame(out, { timestamp: Math.round(f * 1e6 / fps), duration: Math.round(1e6 / fps) });
      enc.encode(frame, { keyFrame: f % (fps * 2) === 0 });
      frame.close();
      if (lastQueue) await lastQueue.onSubmittedWorkDone();
      await C.encoderRoom(enc, 6, sleep, function () { return encErr; }, W_ * H_);
      if (f % 3 === 0 || f === total - 1) {
        var el = (realNow() - t1) / 1000, left = el / (f + 1) * (total - f - 1);
        show('Rendering ' + W_ + ' × ' + H_ + ' · frame ' + (f + 1) + ' of ' + total + ' · ' + (f > 5 ? fmtT(left) + ' left' : 'starting'), (f + 1) / total);
        await sleep(0);
      }
    }
    show('Finishing the file…', 1);
    await enc.flush();
    if (encErr) throw encErr;
    muxer.finalize();
    lastBlob = new Blob([muxer.target.buffer], { type: 'video/mp4' });
    lastName = job.name + '.mp4';
    download(lastBlob, lastName);
    done('Saved ' + lastName + ' (' + (lastBlob.size / 1048576).toFixed(1) + ' MB, ' + fmtT(total / fps) + (pcm ? ', with sound' : '') + ' in ' + fmtT((realNow() - t1) / 1000) + ')' +
      (noSound ? '. No sound: ' + noSound + '.' : '.'), true);
  }

  function replay(panel, e, edits) {
    var type = e[1];
    if (type === 'v') { if (!(e[2] in edits) && e[2] in panel.values) panel.set(e[2], e[3]); return; }
    if (type === 'l') {
      var cur = panel.lfos(), want = e[2] || {};
      Object.keys(cur).forEach(function (k) { if (!(k in want)) panel.clearLfo(k); });
      Object.keys(want).forEach(function (k) { if (JSON.stringify(cur[k]) !== JSON.stringify(want[k])) panel.setLfo(k, want[k]); });
      return;
    }
    if (type === 'a') { var fn = panel.__actions[e[2]] || (EXTRA[e[2]] && EXTRA[e[2]].fn); if (fn) try { fn(panel, e[3]); } catch (x) { console.error(x); } return; }
    if (type === 'p') {
      var c = findCanvas(); if (!c) return;
      var x = e[3] * W.innerWidth, y = e[4] * W.innerHeight;
      var init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: e[5], buttons: e[6], pointerId: e[7], pointerType: e[8], isPrimary: e[9] };
      var pe = new PointerEvent(e[2], init); pe.__cfx = true; c.dispatchEvent(pe);
      var mt = { pointerdown: 'mousedown', pointermove: 'mousemove', pointerup: 'mouseup' }[e[2]];
      if (mt && e[8] === 'mouse') { var me = new MouseEvent(mt, init); me.__cfx = true; c.dispatchEvent(me); }
      return;
    }
    if (type === 'k') {
      var ke = new KeyboardEvent(e[2], { key: e[3], code: e[4], shiftKey: e[5], altKey: e[6], bubbles: true, cancelable: true });
      (D.activeElement && !isKitUI(D.activeElement) ? D.activeElement : D.body).dispatchEvent(ke);
    }
  }

  /* ------------------------------------------------------------------------ styles */
  var CSS = [
    '.cfx-list{display:flex;flex-direction:column;gap:2px;margin:2px 0 10px;font:12.5px/1.3 var(--ctl-font);color:var(--ctl-ink)}',
    '.cfx-item{display:flex;align-items:center;gap:8px;min-height:28px;padding:0 6px 0 8px;border-radius:var(--ctl-r-band,7px)}',
    '.cfx-pick{cursor:pointer}.cfx-pick:hover{background:var(--ctl-section)}.cfx-pick[aria-current="true"]{background:var(--ctl-band)}',
    '.cfx-dot{width:6px;height:6px;border-radius:50%;flex:none;box-shadow:inset 0 0 0 1px var(--ctl-dim)}.cfx-pick[aria-current="true"] .cfx-dot{background:var(--ctl-accent);box-shadow:none}',
    '.cfx-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.cfx-val{color:var(--ctl-dim);font-variant-numeric:tabular-nums;font-size:11px}',
    '.cfx-x{appearance:none;border:0;background:none;color:var(--ctl-dim);font:12px var(--ctl-font);padding:2px 6px;border-radius:6px;cursor:pointer}.cfx-x:hover{color:var(--ctl-ink);background:var(--ctl-section)}',
    '.cfx-link{appearance:none;border:0;background:none;color:var(--ctl-dim);font:12px var(--ctl-font);padding:4px 8px;text-align:left;cursor:pointer}.cfx-link:hover{color:var(--ctl-ink)}',
    '.cfx-empty{color:var(--ctl-dim);font-size:12px;padding:2px 8px}',
    '.cfx-msg{min-height:1em}',
    '.ctl-bar button.ctl-bicon.cfx-recording{width:auto;padding:0 9px 0 6px;gap:5px}',
    '.ctl-bar button.cfx-recording svg circle{animation:cfx-pulse 1s ease-in-out infinite}',
    '@keyframes cfx-pulse{50%{opacity:.35}}@media (prefers-reduced-motion:reduce){.ctl-bar button.cfx-recording svg circle{animation:none}}',
    '.cfx-rtime{font-variant-numeric:tabular-nums;color:var(--ctl-rec,#ff3b30)}',
    '.ctl-body .ctl-group[data-gid="cfx-canvas"]{display:none}',
    '.cfx-block{position:fixed;inset:0;z-index:2147483000;cursor:progress}',
    '.cfx-progress{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483001;display:flex;align-items:center;gap:12px;max-width:calc(100vw - 32px);',
    'padding:0 6px 0 16px;height:40px;border-radius:var(--ctl-r-bar,16px);background:var(--ctl-sheet);border:1px solid var(--ctl-line);',
    '-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);font:12px/1 var(--ctl-font);color:var(--ctl-ink);font-variant-numeric:tabular-nums;overflow:hidden;user-select:none}',
    '.cfx-line{position:absolute;left:0;right:0;top:0;height:2px}.cfx-line span{display:block;height:100%;width:0;background:var(--ctl-accent)}',
    '.cfx-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--ctl-dim)}',
    '.cfx-div{width:1px;height:18px;background:var(--ctl-line);flex:none}',
    '.cfx-btn{appearance:none;border:0;background:none;color:var(--ctl-ink);font:12px var(--ctl-font);height:30px;padding:0 10px;border-radius:10px;cursor:pointer;white-space:nowrap}',
    '.cfx-btn:hover{background:var(--ctl-section)}.cfx-btn:focus-visible{outline:2px solid var(--ctl-accent)}',
    '.cfx-primary{background:var(--ctl-accent);color:var(--ctl-on-accent)}.cfx-primary:hover{background:var(--ctl-accent)}',
  ].join('');

  var layerList = null, layerN = 0;
  C.createPanel = createPanel;
  C.__render = true;
  C.render = {
    size: SIZE, rendering: !!RENDER, get panel() { return panelRef; },   // for tests and the console
    // for other layers of the kit (glitch.js):
    action: function (id, fn, name) { EXTRA[id] = { fn: fn, name: name || '' }; },     // replayable; named ones join First press
    note: function (id, arg) { if (REC) REC.events.push(arg === undefined ? [REC.t(), 'a', id] : [REC.t(), 'a', id, arg]); },
    ignoreKeys: function (keys) { keys.forEach(function (k) { SHORTCUT_KEYS[String(k).toLowerCase()] = true; }); },
    get recording() { return !!REC; },
    sound: function (src) { SOUND = src; },                      // a layer's audio file: { state: () => ({ pos, playing, dur }), buffer: () => Promise<AudioBuffer>, ready, untaken: () => bool }
    get time() { return RT; },
    // [gallery] for a project: the picture's canvases as drawn (bottom first, hidden ones left out), and where they sit
    layers: function () {
      if (!layerList || ++layerN % 30 === 0 || !layerList[0] || !layerList[0].isConnected) { var c = findCanvas(); layerList = c ? stackOrder([c].concat(findLayers(c))) : []; }
      return layerList.filter(function (L, i) { return !i || L.style.visibility !== 'hidden'; });
    },
    // [gallery] a project's recording: the same events a take records (values, LFOs, actions and pads, pointer, keys),
    // without the take's UI; quiet() tells it a change came from the project (scene settings, a morph, a lane), not a person
    sim: function (on) { if (SIM) SIM(on); },
    // [project] the timeline covers this much of the window's foot: the picture stops above it, the panel goes on to the bottom
    bottom: function (px) { px = Math.max(0, Math.round(+px || 0)); if (px === SIZE.bh) return; SIZE.bh = px; D.documentElement.style.setProperty('--cfx-bh', px + 'px'); layout(); W.dispatchEvent(new Event('resize')); },
    canvas: function () { return mainCanvas || findCanvas(); },
    grab: function (w) { return new Promise(function (ok, no) { GRABQ.push({ w: w || 360, ok: ok, no: no }); setTimeout(function () { var i = GRABQ.findIndex(function (g) { return g.ok === ok; }); if (i >= 0) { GRABQ.splice(i, 1); no(new Error('no frame')); } }, 3000); }); },
    presetFile: function (n) { return presetFile(n); },
    // How big one page pixel is on screen while the picture has a fixed size (scaled to fit). Overlays sized in screen
    // pixels (the Tracker) divide by it so they keep their size whatever the canvas; a render uses the preview's value.
    view: function () { var v = +params.get('view'); if (RENDER && v > 0) return v; return SIZE.on && SIZE.s > 0 ? SIZE.s : 1; },   // the page's main canvas (sizeGuide draws over it)
    dockW: function () { return dockW(); },                // [project] the page's simulation runs (true) or stops
    rec: {
      start: function () {
        if (REC || !panelRef) return false; var t0 = now(), p = panelRef;
        REC = { t: function () { return +((now() - t0) / 1000).toFixed(4); }, events: [], last: p.snapshot(), lfos: JSON.stringify(p.lfos()), start: null, beats: 0, btn: null, size: null, shown: '' };
        return true;
      },
      stop: function () { var r = REC; REC = null; if (panelRef) recBar(panelRef, null); return r ? r.events : []; },
      get on() { return !!REC; },
      get events() { return REC ? REC.events : []; },
      quiet: function (k, v) { if (REC) { if (k === null) REC.lfos = JSON.stringify(panelRef.lfos()); else REC.last[k] = v; } },
      play: function (e) { if (panelRef) replay(panelRef, e, {}); },
    },
    // [gallery] a project's render (?render=drive): it steps this page's clock, frame by frame
    drive: DRIVE ? {
      started: function () { return rafQ.length > 0; },
      idle: function (ms) { vt += ms; runTimers(); },             // while the page loads: time passes, no frames
      step: function (ms) { var p = step(ms); return Promise.resolve(p).then(function () { return lastQueue ? lastQueue.onSubmittedWorkDone() : null; }).then(settle); },
    } : null,                                   // rendering: the video's time in seconds
    state: null,                                // a page sets this: { get(), set(data, taken) }, carried into takes and renders, so they start where the page was
    start: function () { startRender(panelRef, true); }, // make a video of the settings as they are (no take)
    busy: null,                                 // a page sets this: () => true while it is still building something in real time (see settle)
    gate: function (fn) { GATES.push(fn); },             // rendering: fn(t) runs before each frame; a promise it returns is waited for
    soundAt: function (t) { return soundAt(t == null ? RT : t); },   // rendering: { on, pos } of the file at that time
  };
  W.createPanel = createPanel;
})();

;
/* kit/words.js: the Word Field engine, shared (2026-12-09). Word Field (experiments/word-field) runs it on its own canvas; the
   glitch overlay's Type layer (glitch.template.js, 'ltype') runs it on a see-through canvas over any experiment.
   Confluence.words.tabs(H) = Word Field's tabs (H: what its buttons do), Confluence.words.engine(o) = one page of words:
     o.canvas, o.get(k) (a setting by Word Field's own key), o.set(k, v), o.beats(), o.inset() (css px the panel covers),
     o.onLook() (a new look was cut), o.clear() (true: no background, for a layer)
   prefixRows(groups, pre) renames every key (k, colours, when) for the layer's copy of the controls. */
(function () {
  'use strict';
  const C = window.Confluence; if (!C) return;
  // ---------------------------------------------------------------- words (single words only: the page never reads as a passage)
  const WORDS = ('box thing picture inside outside nothing always never something anything everything perhaps only same other ' +
    'place word name sign mark line edge room wall door window floor light shadow surface depth image copy form shape ' +
    'colour white black blue red grey silence noise voice sound echo mirror glass water stone paper ink letter page ' +
    'empty full open closed near far here there now then before after again still almost enough more less most ' +
    'what which whether where when why how who whose whatever whenever somewhere nowhere elsewhere ' +
    'see look show seem appear describe explain imagine suppose believe know doubt think say mean call ' +
    'find lose keep hold give take make use carry turn move stay wait return repeat change exchange divide ' +
    'own private public common shared hidden visible certain possible impossible true false real false ' +
    'question answer reason rule game move step part whole piece fragment remainder trace sample example ' +
    'case kind sort order chance pattern logic language meaning sense grammar sentence statement claim ' +
    'body pain feeling memory dream sleep morning evening night day year moment instant second minute ' +
    'map ground field grid frame cell square circle point corner centre middle side surface layer level ' +
    'one two three first last next every each either neither both several many few none ' +
    'is was were be being been has have had do does did can could might must should would ' +
    'not no yes and or but if so as like than though because unless until while ' +
    'quite rather really simply merely entirely partly nearly hardly perhaps indeed ' +
    'beetle beetles boxes pictures things names signs rooms lines words images ' +
    'contain describe divide cancel replace remove reduce fold unfold collect scatter gather return ' +
    'measure compare count check confirm deny allow refuse accept follow lead ' +
    'outline contour index archive record notice signal symbol figure ground').split(/\s+/).filter(Boolean);
  const GLYPHS = '#%&@/\\|<>*+=~^_[]{}0123456789?!▮◆✕◻◼●○△';
  const FONTS = { sans: '"Helvetica Neue", Helvetica, Arial, sans-serif', mono: 'Menlo, Monaco, "Courier New", monospace', serif: 'Georgia, "Times New Roman", serif' };
  const LOOKS = [     // id, name, what it is, key prefix, its size × the Words tab's (null: always its own size)
    ['scatter', 'Scatter', 'Single words in loose columns, most of the page left empty. Columns can travel up or down, and a network can join the words.', 'sc', 1],
    ['highlight', 'Highlight', 'Running lines of words, some on a block of colour; a few blocks keep no word.', 'hi', 1.2],
    ['big', 'Big lines', 'A few huge lines, repeated down the page and cut by its edges. Lines can travel sideways.', 'bg', null],
    ['caps', 'Spaced capitals', 'Capitals on a grid of letter cells across the width, some missing, some in boxes, some rows on a band. Letters and marks can keep changing.', 'cp', null],
    ['fill', 'Block fill', 'The column grid covered in blocks of colour, words showing through, many dimmed.', 'fl', 1],
  ];
  const PRE = Object.fromEntries(LOOKS.map((l) => [l[0], l[3]]));
  // palettes: background, ink, then three marks (the video's pairs, and a few more)
  const PALS = [
    { name: 'Red notes', colors: ['#000000', '#ffffff', '#ff2a12', '#ff5a1e', '#9a9a9a'] },
    { name: 'Blue field', colors: ['#000000', '#ffffff', '#1d2cf2', '#e0241a', '#c8c8c8'] },
    { name: 'Paper blue', colors: ['#ffffff', '#111111', '#1d2cf2', '#9ab0ff', '#000000'] },
    { name: 'Highlighter', colors: ['#ffffff', '#111111', '#f6e21a', '#ff2a12', '#1d2cf2'] },
    { name: 'Cyan proof', colors: ['#ffffff', '#111111', '#22d8f0', '#111111', '#b8b8b8'] },
    { name: 'Blue page', colors: ['#1d2cf2', '#ffffff', '#c9c9c9', '#000000', '#ff2a12'] },
    { name: 'Signal', colors: ['#000000', '#ffffff', '#ff6a00', '#1d2cf2', '#ffffff'] },
  ];

  // ---------------------------------------------------------------- controls
  const pct = (v) => Math.round(v * 100) + '%', offPct = (v) => (v ? pct(v) : 'off');
  const px = (v) => Math.round(v) + ' px';
  const pxs = (v) => (Math.round(v) ? Math.round(v) + ' px/s' : 'still');
  const onoff = (k, label, value, tip) => ({ k, label, options: [['off', 'Off'], ['on', 'On']], value, tip });
  const xf = (v) => v.toFixed(2) + '×';
  const lead = (k, value, label) => ({ k, label: label || 'Line spacing', min: .7, max: 2.4, step: .01, value, format: xf });
  const crop = (k) => ({ k, label: 'Runs off the edge', min: 0, max: 1, step: .01, value: .6, format: offPct, tip: 'How far lines start off the left edge, so the page looks cropped.' });
  const amt = (k, label, value, tip) => ({ k, label, min: 0, max: 1, step: .01, value, format: offPct, tip });
  // travel: a speed (minus = the other way), whether lanes share the way, and how much their speeds differ
  const travelRows = (pre, what, neg, pos) => [
    { k: pre + '_speed', label: 'Travel speed', min: -400, max: 400, step: 1, value: 0, format: pxs, tip: 'Screen pixels a second. Above 0: ' + pos + '; below 0: ' + neg + '. 0: still.' },
    { k: pre + '_dir', label: 'Each ' + what, options: [['same', 'Same way'], ['opp', 'Every other back'], ['rand', 'Random']], value: 'opp', seg: true, when: (v) => v[pre + '_speed'] !== 0 },
    amt(pre + '_var', 'Speed varies', .4, 'Each ' + what + ' a little faster or slower: at 100% from still to twice the speed.'),
  ];
  // a look's network: a share of its words joined to their nearest joined words (0 = nothing drawn)
  const netRows = (pre, value, across) => {
    const on = (v) => v[pre + '_net'] > 0;
    return [
      amt(pre + '_net', 'Joined words', value, 'The share of words in the network. Off: no lines at all.'),
      { k: pre + '_netk', label: 'Links per word', min: 1, max: 4, step: 1, value: 2, format: (v) => Math.round(v) + '', lfo: false, when: on, tip: 'Each joined word links to this many of its nearest joined words.' },
      { k: pre + '_netreach', label: 'Reach', min: .05, max: 1, step: .01, value: .35, format: (v) => pct(v) + ' of the width', when: on, tip: 'Words further apart than this are never joined.' },
      { k: pre + '_netacross', label: 'Joins', options: [['across', across], ['any', 'Any word']], value: 'across', seg: true, when: on, tip: across + ': lines always cross over to another one.' },
      { k: pre + '_netshape', label: 'Lines', options: [['line', 'Straight'], ['curve', 'Curved']], value: 'line', seg: true, when: on },
      { k: pre + '_netdash', label: 'Drawn', options: [['solid', 'Solid'], ['dot', 'Dotted']], value: 'solid', seg: true, when: on },
      { k: pre + '_netw', label: 'Line width', min: .5, max: 6, step: .1, value: 1, format: (v) => v.toFixed(1) + ' px', when: on },
      { k: pre + '_netcol', label: 'Line colour', options: [['ink', 'Ink'], ['dim', 'Grey'], ['mark', 'Mark 1']], value: 'ink', seg: true, when: on },
      { k: pre + '_netdots', label: 'Ends', options: [['none', 'Plain'], ['dot', 'Dots'], ['square', 'Squares']], value: 'square', seg: true, when: on, tip: 'A small mark where a line meets its word.' },
    ];
  };
  // a look's tab: its switch, how often, how words appear, its size (its own or the Words tab's), then its own groups
  function lookTab(id, groups) {
    const [, name, tip, pre, mult] = LOOKS.find((l) => l[0] === id);
    const size = mult == null ? [] : [
      { k: pre + '_sz', label: 'Type size', options: [['page', 'As Words'], ['own', 'Its own']], value: 'page', seg: true, tip: 'As Words: the Words tab’s size' + (mult !== 1 ? ' × ' + mult : '') + '.' },
      { k: pre + '_size', label: 'Its size', min: 8, max: 160, step: 1, value: Math.round(17 * mult), format: px, when: { [pre + '_sz']: 'own' } },
    ];
    return { id, name, groups: [
      { name: 'This look', open: true, rows: [
        { type: 'note', text: tip + ' Switch it on or off in the Looks tab.' },
        { type: 'buttons', buttons: [{ label: 'Show it now', onClick: () => H.show(id) }, { label: 'Show only this', onClick: (p) => H.solo1(p, id) }] },
        { k: pre + '_w', label: 'How often', min: 0, max: 1, step: .01, value: .5, format: pct, tip: 'Its chance of being picked, against the other looks that are on.' },
        { k: pre + '_ap', label: 'Words appear', options: [['page', 'As Timing'], ['cut', 'At once'], ['flicker', 'Flicker'], ['type', 'Type on']], value: 'page', seg: true },
      ].concat(size) },
    ].concat(groups) };
  }
  /* 2026-12-09 Reacts to sound: what the page does with the sound while it stands (nothing is laid out again). Each part listens
     to one band: Bass (the bass hits, the bass level), Snare (snare hits, the middle), Hi-hat (hi-hats, the highs) or Loud (loud
     moments, the overall level). The sound is the page's Sound tab file, or a project's song. */
  const BAND = [['kick', 'Bass'], ['snare', 'Snare'], ['hat', 'Hi-hat'], ['loud', 'Loud']];
  const secs = (v) => (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s');
  const plus = (v) => (v ? '+' + Math.round(v * 100) + '%' : 'off');
  const band = (k, when) => ({ k, label: 'Listens to', options: BAND, value: 'kick', seg: true, lfo: false, when });
  function soundRows() {
    return [
      { type: 'note', text: 'The page moves with the sound playing: a file in the Sound tab, or a project\u2019s song. With no sound, nothing here does anything (and highlights from sound stay hidden).' },
      { type: 'sub', text: 'Highlights' },
      amt('rs_hl', 'Highlights from sound', 0, 'Highlight blocks show only when the sound says so. On hits: this share of the words lights up on each hit (more on a stronger hit) and fades. With the level: the louder, the more are lit.'),
      band('rs_hlband', (v) => v.rs_hl > 0),
      { k: 'rs_hlhow', label: 'Lit by', options: [['hits', 'Hits'], ['level', 'The level']], value: 'hits', seg: true, lfo: false, when: (v) => v.rs_hl > 0 },
      { k: 'rs_hlwho', label: 'Which words', options: [['marked', 'Highlighted ones'], ['any', 'Any word']], value: 'marked', seg: true, lfo: false, when: (v) => v.rs_hl > 0,
        tip: 'Highlighted ones: only the words the look gives a block (its Highlighted share; Spaced capitals: filled letters and colour bands). Any word: every word can light up, on a mark colour.' },
      { k: 'rs_hlpick', label: 'Each hit', options: [['new', 'New words'], ['same', 'The same words']], value: 'new', seg: true, lfo: false, when: (v) => v.rs_hl > 0 && v.rs_hlhow === 'hits' },
      { k: 'rs_hlfade', label: 'Fades over', min: .05, max: 3, step: .01, value: .45, format: secs, when: (v) => v.rs_hl > 0 && v.rs_hlhow === 'hits' },
      { type: 'sub', text: 'Spacing' },
      { k: 'rs_lead', label: 'Line spacing', min: 0, max: 1.5, step: .01, value: 0, format: plus, tip: 'Rows spread apart from the middle of the page as the sound gets louder, and close in again. The words don\u2019t reflow.' },
      { k: 'rs_wide', label: 'Spacing across', min: 0, max: 1.5, step: .01, value: 0, format: plus, tip: 'Words (Spaced capitals: letters) spread sideways from the middle as the sound gets louder.' },
      band('rs_spband', (v) => v.rs_lead > 0 || v.rs_wide > 0),
      { k: 'rs_spset', label: 'Settles over', min: .03, max: 2, step: .01, value: .25, format: secs, when: (v) => v.rs_lead > 0 || v.rs_wide > 0, tip: 'How slowly the spacing comes back when the sound drops.' },
      { type: 'sub', text: 'Size' },
      { k: 'rs_size', label: 'Size pulse', min: 0, max: 1, step: .01, value: 0, format: plus, tip: 'On each hit words grow by up to this much (less on a softer hit), then settle back.' },
      amt('rs_szshare', 'Words that pulse', 1, 'The share of words that grow on a hit: a new set each hit.'),
      band('rs_szband', (v) => v.rs_size > 0),
      { k: 'rs_szfade', label: 'Settles over', min: .05, max: 2, step: .01, value: .3, format: secs, when: (v) => v.rs_size > 0 },
      { type: 'sub', text: 'Switches' },
      amt('rs_ol', 'Outline flips', 0, 'On each hit this share of the words flips between filled and outlined (a new set each hit), until the next hit.'),
      { k: 'rs_inv', label: 'Colours on a hit', options: [['off', 'Stay'], ['flash', 'Flash swapped'], ['toggle', 'Swap each hit']], value: 'off', seg: true, lfo: false, tip: 'Background and ink change places: for a moment on each hit, or back and forth hit by hit.' },
      band('rs_swband', (v) => v.rs_ol > 0 || v.rs_inv !== 'off'),
      { k: 'rs_invhold', label: 'Flash lasts', min: .03, max: 1, step: .01, value: .12, format: secs, when: { rs_inv: 'flash' } },
    ];
  }
  function tabs(H) {
    return [
      { id: 'words', name: 'Words', groups: [
        { name: 'Words', open: true, rows: [
          { k: 'src', label: 'Words from', options: [['built', 'Built-in'], ['mine', 'Yours'], ['both', 'Both']], value: 'built', seg: true, tip: 'Built-in: a list of plain, abstract words. Yours: the words in the box below (anything you paste is cut into single words).' },
          { k: 'mine', type: 'text', label: 'Your words', multiline: true, maxLength: 6000, value: '', placeholder: 'Paste words or any text. It is cut into single words and shuffled.', when: (v) => v.src !== 'built' },
          { k: 'frag', label: 'Fragments', min: 0, max: 1, step: .01, value: .25, format: offPct, tip: 'The chance a place gets two or three words in a row instead of one.' },
          { k: 'case', label: 'Case', options: [['as', 'As written'], ['lower', 'lower'], ['upper', 'UPPER'], ['mixed', 'Mixed']], value: 'as', seg: true, tip: 'Mixed: each look picks. Spaced capitals are always upper case.' },
        ] },
        { name: 'Type', open: true, rows: [
          { k: 'font', label: 'Font', options: [['sans', 'Sans'], ['mono', 'Mono'], ['serif', 'Serif'], ['mix', 'Mixed']], value: 'sans', seg: true, tip: 'Mixed: each look picks one. The computer’s own fonts: they look a little different on another computer.' },
          { k: 'size', label: 'Type size', min: 8, max: 72, step: 1, value: 17, format: px, tip: 'In screen pixels. Looks whose size is “As Words” use it (Highlight a little bigger).' },
          amt('outl', 'Outlined', 0, 'In every look, the share of words (or capitals) drawn as an outline instead of filled. 100%: all of them.'),
          { k: 'ol_w', label: 'Outline width', min: .3, max: 6, step: .1, value: 1, format: (v) => v.toFixed(1) + ' px', when: (v) => v.outl > 0, tip: 'In screen pixels, whatever the type size.' },
        ] },
        { name: 'Broken letters', open: true, rows: [
          amt('brk_words', 'Broken words', 0, 'In every look, the share of words that break.'),
          amt('brk_letters', 'Letters broken', .3, 'In a broken word, the share of its letters that change.'),
          { k: 'brk_how', label: 'Letters become', options: [['gap', 'Gaps'], ['sign', 'Signs'], ['case', 'Case flips'], ['mix', 'Mixed']], value: 'mix', seg: true, tip: 'Mixed: half gaps, some signs, a few flipped between upper and lower case.' },
        ] },
        { name: 'Reacts to sound', rows: soundRows() },
      ] },
      { id: 'looks', name: 'Looks', groups: [
        { name: 'Looks', open: true, flat: true, rows: [
          { type: 'note', text: 'Which looks play. Switching one on shows it at once. With every look off the page is empty. Opening a look’s tab shows that look, if it is on.' },
        ].concat(LOOKS.map(([id, name, tip]) => Object.assign(onoff('lk_' + id, name, 'on', tip), { onChange: (v) => H.switched(id, v) })), [
          { type: 'buttons', buttons: [{ label: 'All on', onClick: (p) => H.all(p, 'on') }, { label: 'All off', onClick: (p) => H.all(p, 'off') }] },
          { k: 'solo', label: 'Show only', options: [['none', 'Off']].concat(LOOKS.map((l) => [l[0], l[1]])), value: 'none', onChange: () => H.solo(),
            tip: 'While set, only this look plays, whatever is switched on: handy for dialling one look in.' },
        ]) },
      ] },
      lookTab('scatter', [
        { name: 'Layout', open: true, rows: [
          { k: 'sc_cols', label: 'Columns', min: 2, max: 14, step: 1, value: 6, format: (v) => Math.round(v) + '', lfo: false },
          lead('sc_lead', 1.12),
          amt('sc_dens', 'Words shown', .5, 'How much of the grid has a word.'),
          { k: 'sc_run', label: 'Run length', min: 1, max: 16, step: 1, value: 5, format: (v) => Math.round(v) + '', tip: 'In words: about how many words stack down a column before a gap (gaps are a little shorter).' },
          amt('sc_off', 'Off their column edge', .3, 'The share of words nudged right inside their column.'),
        ] },
        { name: 'Travel', open: true, rows: travelRows('sc', 'column', 'up', 'down') },
        { name: 'Network', open: true, rows: netRows('sc', .25, 'Other columns') },
        { name: 'Marks', open: true, rows: [
          amt('sc_hl', 'Highlighted', .22, 'The share of words on a block of colour.'),
          amt('sc_hollow', 'Empty blocks', .25, 'Of the highlighted words, the share whose word is gone and only the block stays.'),
          amt('sc_fade', 'Faded', .15, 'The share of words dimmed to grey.'),
        ] },
      ]),
      lookTab('highlight', [
        { name: 'Layout', open: true, rows: [
          lead('hi_lead', 1.12),
          { k: 'hi_wsp', label: 'Word spacing', min: .1, max: 3, step: .01, value: .4, format: xf, tip: '× the type size. Words never overlap, however long.' },
          crop('hi_crop'),
        ] },
        { name: 'Marks', open: true, rows: [
          amt('hi_hl', 'Highlighted', .22, 'The share of words on a block of colour.'),
          { k: 'hi_bh', label: 'Block height', min: .3, max: 2, step: .01, value: 1.15, format: (v) => pct(v) + ' of the type', tip: 'Against the type size, so line spacing never changes it (it stops at the line, so blocks never overlap). Low: a thin band through the word.' },
          amt('hi_hollow', 'Empty blocks', .25, 'Of the highlighted words, the share whose word is gone and only the block stays.'),
          amt('hi_fade', 'Faded', .09, 'The share of words dimmed to grey.'),
        ] },
      ]),
      lookTab('big', [
        { name: 'Layout', open: true, rows: [
          { k: 'bg_size', label: 'Size', min: 24, max: 400, step: 1, value: 71, format: px },
          { k: 'bg_weight', label: 'Weight', options: [['300', 'Light'], ['400', 'Regular'], ['500', 'Medium'], ['700', 'Bold']], value: '500', seg: true },
          { k: 'bg_n', label: 'Different lines', min: 1, max: 8, step: 1, value: 3, format: (v) => Math.round(v) + '', lfo: false, tip: 'How many lines are made; they repeat down the page.' },
          lead('bg_lead', .95),
          { k: 'bg_side', label: 'Lines start', options: [['left', 'Left'], ['right', 'Right'], ['mix', 'Mixed']], value: 'mix', seg: true, tip: 'Right: lines end at the right edge and run off the left. Mixed: each page picks.' },
          crop('bg_crop'),
        ] },
        { name: 'Travel', open: true, rows: travelRows('bg', 'line', 'left', 'right') },
        { name: 'Network', open: true, rows: netRows('bg', 0, 'Other lines') },
        { name: 'Marks', open: true, rows: [amt('bg_hl', 'Highlighted', .26, 'The share of words on a block of colour.')] },
      ]),
      lookTab('caps', [
        { name: 'Layout', open: true, rows: [
          { k: 'cp_size', label: 'Size', min: 16, max: 240, step: 1, value: 50, format: px },
          { k: 'cp_sp', label: 'Letter spacing', min: .6, max: 2.5, step: .01, value: .95, format: xf, tip: 'The width of a letter cell, × the size.' },
          { k: 'cp_rowsp', label: 'Row spacing', min: .9, max: 3, step: .01, value: 1.25, format: xf },
        ] },
        { name: 'Letters', open: true, rows: [
          amt('cp_miss', 'Missing letters', .3, 'The share of letters gone (most leave a gap, some become a sign).'),
          amt('cp_boxed', 'Letters in boxes', .15, 'The share of letters with a box round them.'),
          amt('cp_filled', 'Filled letters', .06, 'The share of letters on a solid square.'),
          amt('cp_band', 'Colour bands', .27, 'The chance a row lies on a band of colour across the width.'),
        ] },
        { name: 'Keeps changing', open: true, rows: [
          { k: 'cp_step', label: 'Every', options: [['0.25', '¼ beat'], ['0.5', '½ beat'], ['1', 'Beat'], ['2', '2 beats']], value: '0.5', tip: 'How often letters and marks change while the look is on show.' },
          amt('cp_live', 'Letters change', 0, 'Each time, the share of cells that take a new letter (or a gap, or a sign). Off: letters settle.'),
          { k: 'cp_flick', label: 'A new letter', options: [['0', 'Cuts in'], ['1', 'Flickers once'], ['2', 'Twice'], ['mix', 'Once or twice']], value: 'mix', seg: true, when: (v) => v.cp_live > 0 },
          amt('cp_mjump', 'Marks move', 0, 'Each time, the share of boxes, filled squares and bands that cut to another place.'),
        ] },
        { name: 'Network', open: true, rows: netRows('cp', 0, 'Other rows') },
      ]),
      lookTab('fill', [
        { name: 'Layout', open: true, rows: [
          { k: 'fl_cols', label: 'Columns', min: 2, max: 14, step: 1, value: 6, format: (v) => Math.round(v) + '', lfo: false },
          lead('fl_lead', 1.12, 'Row height'),
          { k: 'fl_gap', label: 'Gap between blocks', min: 0, max: 40, step: 1, value: 4, format: px, tip: 'Between rows it stops at 40% of the row, so blocks keep their height.' },
        ] },
        { name: 'Blocks', open: true, rows: [
          amt('fl_blocks', 'Blocks', .7, 'The share of the grid covered by a block.'),
          amt('fl_mix', 'Mixed colours', .2, 'Off: every block in one mark colour. Higher: more blocks in the other marks.'),
          amt('fl_words', 'Words', .5, 'The share of cells with a word.'),
          amt('fl_fade', 'Faded', .3, 'The share of words dimmed to grey.'),
        ] },
      ]),
      { id: 'timing', name: 'Timing', groups: [
        { name: 'Changes', open: true, rows: [
          { k: 'every', label: 'New look every', options: [['0', 'Only on hits'], ['0.25', '¼ beat'], ['0.5', '½ beat'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar'], ['8', '2 bars']], value: '1', tip: 'On the tempo. Hits (a sound, the page’s events) can bring a new look too: set them in Triggers. Only on hits: no clock.' },
          { k: 'irreg', label: 'Irregular', min: 0, max: 1, step: .01, value: .25, format: offPct, tip: 'Some changes are skipped and some come half way, so the cuts don’t tick like a clock.' },
          { k: 'same', label: 'Same look again', min: 0, max: 1, step: .01, value: .35, format: offPct, tip: 'The chance a cut keeps the look and only deals the page again.' },
        ] },
        { name: 'Between cuts', open: true, rows: [
          { k: 'appear', label: 'Words appear', options: [['cut', 'At once'], ['flicker', 'Flicker'], ['type', 'Type on']], value: 'flicker', seg: true, tip: 'For the looks set to “As Timing”.' },
          { k: 'stag', label: 'Spread over', min: 0, max: 4, step: .01, value: .4, format: (v) => (v ? v.toFixed(2) + ' beats' : 'all at once'), tip: 'Words come in one after another over this long.' },
          { k: 'tspeed', label: 'Typing speed', min: 4, max: 120, step: 1, value: 40, format: (v) => Math.round(v) + ' letters/beat' },
          { k: 'churn', label: 'Churn', min: 0, max: 1, step: .01, value: .15, format: offPct, tip: 'On each sixteenth, this share of the words changes: a block comes or goes, a word is swapped for one that fits its place.' },
        ] },
      ] },
      { id: 'colour', name: 'Colour', groups: [
        { name: 'Colours', open: true, flat: true, rows: [
          { colors: ['Background', 'Ink', 'Mark 1', 'Mark 2', 'Mark 3'].map((label, i) => ({ k: 'c' + i, label, value: PALS[0].colors[i] })), palette: { presets: PALS } },
          { k: 'palmode', label: 'Each cut', options: [['mine', 'Keeps these'], ['pick', 'Picks a palette']], value: 'mine', seg: true, tip: 'Picks a palette: each cut takes one of the palettes above at random.' },
          { k: 'base', label: 'Base', options: [['pal', 'As the colours'], ['dark', 'Dark'], ['light', 'Light']], value: 'pal', seg: true, tip: 'Dark: the darker of Background and Ink is always the background. Light: the lighter one.' },
          { k: 'invmode', label: 'Swapped pages', options: [['chance', 'By chance'], ['alt', 'Every other cut']], value: 'chance', seg: true },
          { k: 'inv', label: 'Light and dark swap', min: 0, max: 1, step: .01, value: .2, format: offPct, tip: 'The chance a cut swaps to the other page.', when: { invmode: 'chance' } },
          { k: 'swapc', label: 'A swapped page', options: [['flip', 'Flips the two'], ['own', 'Has its own colours']], value: 'flip', seg: true, tip: 'Flips the two: background and ink change places. Its own colours: the two below.' },
          { colors: [{ k: 'c5', label: 'Swapped background', value: '#1d2cf2' }, { k: 'c6', label: 'Swapped ink', value: '#ffffff' }], when: { swapc: 'own' } },
        ] },
      ] },
      { id: 'motion', name: 'Motion', groups: [] },
    ];
  }
  const only = (...ids) => Object.fromEntries(LOOKS.map((l) => ['lk_' + l[0], ids.includes(l[0]) ? 'on' : 'off']));

  function engine(o) {
    const V = new Proxy({}, { get: (_, k) => o.get(k) });
    const canvas = o.canvas, ctx = canvas.getContext('2d');
    let dpr = 1;
    // o.view() (the studio): the page is laid out in a frame of its own [w, h, scale] and drawn scaled, so it looks the same at any size
    const view = () => (o.view ? o.view() : null), VW = () => { const v = view(); return v ? v[0] : canvas.width; }, VH = () => { const v = view(); return v ? v[1] : canvas.height; };
    let nowMs = () => performance.now();
    // ---------------------------------------------------------------- the page
    // a seeded random for building a page: the same seed lays the same page out again, so a setting can change without reshuffling
    let rs = 1;
    const srand = (x) => { rs = (x >>> 0) || 1; };
    const R = () => { rs = (rs + 0x6D2B79F5) | 0; let t = rs; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const pick = (a) => a[Math.floor(R() * a.length)];
    // a hash 0..1 of (seed, i, k): draws that must not move the rest of the page when their own setting changes (breaks, lanes, network)
    function hr(s, i, k) {
      let h = (s ^ Math.imul(i + 1, 0x9E3779B1) ^ Math.imul(k + 1, 0x85EBCA77)) >>> 0;
      h = Math.imul(h ^ (h >>> 16), 0x7feb352d); h = Math.imul(h ^ (h >>> 15), 0x846ca68b); h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    }
    const mod = (a, n) => ((a % n) + n) % n;
    let mineSrc = null, mineList = [];
    function wordList() {
      if (V.src === 'built') return WORDS;
      if (V.mine !== mineSrc) { mineSrc = V.mine; mineList = String(V.mine || '').split(/[^\p{L}\p{N}'’-]+/u).filter((w) => w && w.length < 30); }
      if (!mineList.length) return WORDS;
      return V.src === 'mine' ? mineList : WORDS.concat(mineList);
    }
    let CASE = 'as', SEED = 1, WI = 0;
    function cased(w) { return CASE === 'lower' ? w.toLowerCase() : CASE === 'upper' ? w.toUpperCase() : w; }
    function word() { const L = wordList(); let w = pick(L); if (R() < V.frag * 0.6) { w += ' ' + pick(L); if (R() < 0.35) w += ' ' + pick(L); } return broken(cased(w)); }
    function oneWord() { return broken(cased(pick(wordList()))); }
    // Words › Broken letters, for every look: decided by a hash of the word's number, so changing it never deals other words
    function broken(w) {
      const n = ++WI;
      if (!V.brk_words || hr(SEED, n, 7) >= V.brk_words) return w;
      let s = '', j = 0;
      for (const ch of w) {
        j++;
        if (ch === ' ' || hr(SEED, n * 97 + j, 8) >= V.brk_letters) { s += ch; continue; }
        const r = hr(SEED, n * 97 + j, 9), m = V.brk_how === 'mix' ? (r < 0.5 ? 'gap' : r < 0.8 ? 'sign' : 'case') : V.brk_how;
        s += m === 'gap' ? ' ' : m === 'sign' ? GLYPHS[Math.floor(hr(SEED, n * 97 + j, 10) * GLYPHS.length)] : (ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase());
      }
      return s;
    }

    let page = null, lastLook = '', beatAt = null, slotAt = null, cuts = 0;
    const lum = (h) => { const p = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) || 0); return p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11; };
    function palette(n) {
      let c = [V.c0, V.c1, V.c2, V.c3, V.c4];
      const pk = R(), sw = R();
      if (V.palmode === 'pick') c = PALS[Math.floor(pk * PALS.length)].colors.slice();
      if ((V.base === 'dark' && lum(c[0]) > lum(c[1])) || (V.base === 'light' && lum(c[0]) < lum(c[1]))) c = [c[1], c[0]].concat(c.slice(2));
      const swap = V.invmode === 'alt' ? n % 2 === 1 : sw < V.inv;
      if (swap) c = V.swapc === 'own' ? [V.c5, V.c6].concat(c.slice(2)) : [c[1], c[0]].concat(c.slice(2));
      return { bg: c[0], ink: c[1], m: c.slice(2), dim: mixHex(c[1], c[0], 0.6) };
    }
    function mixHex(a, b, t) {
      const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) || 0), A = p(a), B = p(b);
      return 'rgb(' + A.map((x, i) => Math.round(x + (B[i] - x) * t)).join(',') + ')';
    }
    // an item: x, y (top), w, h, t (text), fs (font px), ink, fill (block), fpx (block height px, else from h), box, d (delay, beats),
    // lane (travel: which column or line it rides), slot (the widest word that fits its place, for churn)
    function item(o) { return Object.assign({ fill: null, box: null, d: 0 }, o); }
    function setFont(fs, fam, weight) { ctx.font = (weight || '') + ' ' + Math.round(fs) + 'px ' + fam; }

    // a look's type size, in canvas px: its own, or the Words tab's × its scale
    function lookFs(id) { const l = LOOKS.find((x) => x[0] === id), pre = l[3]; return (V[pre + '_sz'] === 'own' ? V[pre + '_size'] : V.size * l[4]) * dpr; }
    // running lines of words, from off the left edge, to the bottom; each word has room for itself only (slot), so nothing overlaps
    function runLines(fs, fam, ld, wsp, cr, deco) {
      const W = VW(), H = VH(), lh = fs * ld, sp = fs * wsp, its = [];
      setFont(fs, fam);
      for (let y = -fs * 0.2 * R(); y < H; y += lh) {
        let x = -R() * cr * fs * 10;
        while (x < W) {
          const t = oneWord(), w = ctx.measureText(t).width;
          const it = item({ x, y, w, h: lh, t, fs, fam, slot: w, pad: Math.min(fs * 0.12, sp * 0.45) });   // a block never reaches the next word
          deco(it); its.push(it);
          x += w + sp;
        }
      }
      return its;
    }
    const BUILD = {
      scatter(P, fam) {          // single words in columns, in runs down each column; each column a lane that can travel up or down
        const fs = lookFs('scatter'), W = VW() - o.inset() * dpr, H = VH(), C = Math.round(V.sc_cols), cw = W / C, lh = fs * V.sc_lead, rows = Math.ceil(H / lh) + 1, its = [], ra = Math.max(1, V.sc_run);
        setFont(fs, fam);
        for (let c = 0; c < C; c++) {
          let on = false, run = 0;
          for (let r = 0; r < rows; r++) {
            if (run-- <= 0) { on = R() < V.sc_dens; run = Math.floor(R() * (on ? 2 * ra - 1 : 1.4 * ra)); }
            if (!on) continue;
            let t = word(), w = ctx.measureText(t).width;
            if (w > cw * 0.92) { t = oneWord(); w = ctx.measureText(t).width; }         // a word keeps to its column
            const x = c * cw + (R() < V.sc_off ? R() * Math.max(0, cw * 0.92 - w) * 0.8 : 0);
            const it = item({ x, y: r * lh, w, h: lh, t, fs, fam, ink: P.ink, lane: c, slot: c * cw + cw * 0.92 - x, fpx: fs * 1.15 });
            if (R() < V.sc_hl) { it.fill = pick(P.m); it.ink = R() < 0.5 ? P.bg : P.ink; if (R() < V.sc_hollow) it.t = ''; }
            else if (R() < V.sc_fade) it.ink = P.dim;
            its.push(it);
          }
        }
        its.lanes = { axis: 'y', n: C, span: Array(C).fill(rows * lh), pad: Array(C).fill(lh), pre: 'sc' };
        return its;
      },
      highlight(P, fam) {
        const fs = lookFs('highlight');
        return runLines(fs, fam, V.hi_lead, V.hi_wsp, V.hi_crop, (it) => {
          it.ink = P.ink; it.fpx = fs * V.hi_bh;
          if (R() < V.hi_hl) { it.fill = pick(P.m); it.ink = R() < 0.6 ? P.ink : P.bg; if (R() < V.hi_hollow) it.t = ''; }
          else if (R() < V.hi_fade) it.ink = P.dim;
        });
      },
      big(P, fam) {              // a few big lines, repeated down the page; each row a loop of words that can travel sideways
        const W = VW(), H = VH(), bfs = V.bg_size * dpr, wt = V.bg_weight, lh = bfs * V.bg_lead, n = Math.max(1, Math.round(V.bg_n)), its = [];
        setFont(bfs, fam, wt);
        const lines = [], sp = bfs * 0.28, side = V.bg_side;
        for (let i = 0; i < n; i++) {     // each line runs past the width, cut by its edges, and is long enough to loop unseen
          const ws = [], widths = [], want = W * (1 + R() * 0.6); let tw = 0, mx = 0;
          while ((tw < want || tw < W + 2 * (mx + sp)) && ws.length < 60) { const w = oneWord(), ww = ctx.measureText(w).width; ws.push(w); widths.push(ww); mx = Math.max(mx, ww); tw += ww + sp; }
          lines.push({ ws, widths, tot: tw - sp, pad: mx + sp, right: side === 'right' || (side === 'mix' && R() < 0.5), shift: R() * V.bg_crop * bfs * 3 });
        }
        if (side === 'mix' && R() < 0.5) { const r = R() < 0.5; lines.forEach((l) => { l.right = r; }); }   // some pages all one way
        let li = Math.floor(R() * n), row = 0;
        const span = [], pad = [], start = [];
        for (let y = -lh * R() * 0.5; y < H; y += lh, li = (li + 1) % n, row++) {
          const L = lines[li];
          span.push(L.tot + sp); pad.push(L.pad); start.push(L.right ? W - L.tot + L.shift : -L.shift);
          let x = 0;
          L.ws.forEach((t, k) => {
            const it = item({ x, y, w: L.widths[k], h: lh, t, fs: bfs, fam, ink: P.ink, weight: wt, lane: row });
            if (R() < V.bg_hl) { it.fill = pick(P.m); if (R() < 0.5) it.ink = P.bg; }
            its.push(it); x += L.widths[k] + sp;
          });
        }
        its.lanes = { axis: 'x', n: row, span, pad, start, pre: 'bg' };
        return its;
      },
      caps(P, fam) {             // capitals on a grid of letter cells (every cell is an item, so letters can come and go)
        const W = VW() - o.inset() * dpr, H = VH(), cfs = V.cp_size * dpr, cw = cfs * V.cp_sp, ch = cfs * V.cp_rowsp, C = Math.max(2, Math.floor(W / cw)), rows = Math.ceil(H / ch), its = [];
        const cx = (W - C * cw) / 2;
        let stream = '';
        while (stream.length < C * rows * 1.1) stream += oneWord().toUpperCase() + ' ';
        let k = 0;
        const bands = [];
        for (let r = 0; r < rows; r++) {
          bands.push(R() < V.cp_band ? pick(P.m) : null);
          for (let c = 0; c < C; c++, k++) {
            let t = stream[k] || ' ';
            if (t !== ' ' && R() < V.cp_miss) t = R() < 0.75 ? ' ' : pick(GLYPHS);
            const it = item({ x: cx + c * cw, y: r * ch, w: cw, h: ch, t: t === ' ' ? '' : t, fs: cfs, fam, center: true, cap: true, r, binv: R() < 0.5 });
            it.box = R() < V.cp_boxed;
            if (R() < V.cp_filled) it.fill = R() < 0.5 ? P.ink : pick(P.m);
            its.push(it);
          }
        }
        its.bands = bands; its.capH = cfs * 1.12; its.ch = ch;
        return its;
      },
      fill(P, fam) {             // the column grid covered in blocks
        const fs = lookFs('fill'), W = VW() - o.inset() * dpr, H = VH(), C = Math.round(V.fl_cols), cw = W / C, lh = fs * V.fl_lead, rows = Math.ceil(H / lh), gap = V.fl_gap * dpr, vg = Math.min(gap, lh * 0.4), its = [];   // rows keep most of their height
        setFont(fs, fam);
        const bg = pick(P.m);
        for (let c = 0; c < C; c++) for (let r = 0; r < rows; r++) {
          const it = item({ x: c * cw, y: r * lh, w: Math.max(1, cw - gap), h: lh, t: '', fs, fam, ink: P.ink, fr: [c * cw, r * lh + vg / 2, Math.max(1, cw - gap), lh - vg] });
          if (R() < V.fl_blocks) it.fill = R() < V.fl_mix ? pick(P.m) : bg;
          if (R() < V.fl_words) { it.t = word(); it.ink = R() < V.fl_fade ? P.dim : P.ink; it.wfit = true; }
          if (it.fill || it.t) its.push(it);
        }
        its.flc = bg;
        return its;
      },
    };
    function weighted(list) {    // a look by its How often
      const ws = list.map((id) => Math.max(0, +V[PRE[id] + '_w'] || 0)), tot = ws.reduce((a, b) => a + b, 0);
      if (!tot) return pick(list);
      let r = R() * tot;
      for (let i = 0; i < list.length; i++) { r -= ws[i]; if (r < 0) return list[i]; }
      return list[list.length - 1];
    }
    function fontOf() { return FONTS[V.font === 'mix' ? pick(['sans', 'sans', 'mono', 'serif']) : V.font] || FONTS.sans; }
    function playing() {            // the looks that may be picked: the solo one, else those switched on
      if (V.solo && V.solo !== 'none' && PRE[V.solo]) return [V.solo];
      return LOOKS.map((l) => l[0]).filter((id) => V['lk_' + id] === 'on');
    }
    function cut(sameLook, force) {
      const list = playing();
      if (!force && !list.length) { page = null; lastLook = ''; return; }   // nothing on: an empty page
      let id = force || lastLook;
      if (!force) {
        if (!sameLook && !(list.includes(id) && R() < V.same)) { const others = list.length > 1 ? list.filter((x) => x !== lastLook) : list; id = weighted(others); }
        if (!list.includes(id)) id = weighted(list);
      }
      cuts++;
      build(id, Math.floor(Math.random() * 4294967296), beatsNow(), cuts);
      lastLook = id;
      if (!sameLook && o.onLook) o.onLook();
    }
    function build(id, seed, t0, n) {  // lay the page out (again) from its seed
      const prev = page;
      srand(seed); SEED = seed; WI = 0;
      CASE = V.case === 'mixed' ? pick(['as', 'lower', 'upper', 'as']) : V.case;
      const P = palette(n), fam = fontOf(), ap = V[PRE[id] + '_ap'];
      const its = BUILD[id](P, fam);
      its.forEach((it) => { it.d = R() * V.stag; it.seed = R(); });
      const L = its.lanes || null;
      if (L) {    // where each lane has travelled to: kept when the same page is laid out again
        L.off = prev && prev.seed === seed && prev.lanes && prev.lanes.n === L.n ? prev.lanes.off : (L.start || []).concat(Array(L.n).fill(0)).slice(0, L.n);
      }
      page = { id, P, its, t0, fam, seed, n, lanes: L, bands: its.bands, appear: !ap || ap === 'page' ? V.appear : ap };
    }
    function showLook(id) { cut(false, id); }
    function lookSwitched(id, v) {
      if (!api.ready) return;
      if (v === 'on') showLook(id);
      else if (!page || page.id === id) cut(false);
    }
    function allLooks(v) { LOOKS.forEach((l) => o.set('lk_' + l[0], v)); o.set('solo', 'none'); cut(false); }
    function soloChanged() { if (api.ready) cut(false); }
    // a setting changed: the page on show is laid out again from its seed (same words, same places), so the change is all you see.
    // How words appear / Spread over / Typing speed play the page's way in again. Travel and network settings work live.
    const WORDKEYS = ['src', 'mine', 'frag', 'case', 'font', 'size', 'brk_words', 'brk_letters', 'brk_how', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'palmode', 'inv', 'invmode', 'base', 'swapc'], REPLAY = ['appear', 'stag', 'tspeed'];
    const LIVE = /^(rs_.*|sc_speed|sc_dir|sc_var|bg_speed|bg_dir|bg_var|(sc|bg|cp)_net.*|outl|ol_w|cp_step|cp_live|cp_flick|cp_mjump)$/;
    let redo = 0;
    function changed(k) {
      if (!api.ready || !page || LIVE.test(k)) return;
      const pre = PRE[page.id] + '_';
      if (k === pre + 'w' || !(k.startsWith(pre) || WORDKEYS.includes(k) || REPLAY.includes(k))) return;
      redo = Math.max(redo, k === pre + 'ap' || REPLAY.includes(k) ? 2 : 1);
    }
    const beatsNow = () => o.beats();
    // ---------------------------------------------------------------- between cuts
    // the look's own shares, so churn keeps them (0 highlighted: a block never comes; 0 faded: no word turns grey)
    const MARKS = { scatter: ['sc_hl', 'sc_hollow', 'sc_fade', 0.5], highlight: ['hi_hl', 'hi_hollow', 'hi_fade', 0.4], fill: ['fl_blocks', null, 'fl_fade', 0] };
    function churn(P) {          // a share of the words change: a block comes or goes, a word is swapped for one that fits its place
      if (!page || !V.churn) return;
      const m = MARKS[page.id];
      page.its.forEach((it) => {
        if (R() >= V.churn * 0.5 || it.center || it.weight) return;
        const r = R();
        if (r < 0.4) {                                   // the block: drawn again at the look's share
          if (!m) return;
          const on = R() < V[m[0]];
          if (on && !it.fill) {
            it.fill = page.id === 'fill' && page.its.flc && R() >= V.fl_mix ? page.its.flc : pick(P.m);
            if (page.id !== 'fill') { it.ink = R() < m[3] ? P.bg : P.ink; if (m[1] && R() < V[m[1]]) it.t = ''; }
          } else if (!on && it.fill) {
            it.fill = null;
            if (page.id !== 'fill') { it.ink = P.ink; if (!it.t) it.t = fitWord(it) || ''; }
          }
        }
        else if (r < 0.8 && it.t && !it.wfit) { const t = fitWord(it); if (t) { it.t = t; it.w = ctx.measureText(t).width; } }
        else if (m && !it.fill) it.ink = R() < V[m[2]] ? P.dim : P.ink;   // grey again at the look's share
      });
    }
    function fitWord(it) {       // a new word no wider than its place (a few tries, else none)
      setFont(it.fs, it.fam, it.weight);
      for (let i = 0; i < 8; i++) { const t = oneWord(); if (!it.slot || ctx.measureText(t).width <= it.slot) return t; }
      return null;
    }
    // Spaced capitals › Keeps changing: on each step some cells take a new letter (flickering in), and some marks cut elsewhere
    function capsStep() {
      const its = page.its, P = page.P, now = nowMs();
      if (V.cp_live > 0) for (const it of its) {
        if (R() >= V.cp_live) continue;
        let t = pick(oneWord().toUpperCase().replace(/ /g, '') || 'A');
        if (R() < V.cp_miss) t = R() < 0.75 ? '' : pick(GLYPHS);
        if (t === it.t) continue;
        it.t = t;
        const f = V.cp_flick; it.fln = f === 'mix' ? (R() < 0.5 ? 1 : 2) : +f; it.fl = now;
      }
      if (V.cp_mjump > 0) {
        for (const it of its) {
          if (it.box && R() < V.cp_mjump) { const o = pick(its); if (!o.box) { o.box = true; it.box = false; } }
          if (it.fill && R() < V.cp_mjump) { const o = pick(its); if (!o.fill) { o.fill = it.fill; it.fill = null; } }
        }
        const B = page.bands;
        for (let r = 0; r < B.length; r++) if (B[r] && R() < V.cp_mjump) { const to = Math.floor(R() * B.length); if (!B[to]) { B[to] = B[r]; B[r] = null; } }
      }
    }
    // a lane's speed now (canvas px/s): live from the panel, its way and its own variation from the page's seed
    function laneSpeed(L, i) {
      const pre = L.pre, d = V[pre + '_dir'];
      const way = d === 'same' ? 1 : d === 'opp' ? (i % 2 ? -1 : 1) : (hr(page.seed, i, 3) < 0.5 ? -1 : 1);
      return V[pre + '_speed'] * dpr * way * (1 + V[pre + '_var'] * (2 * hr(page.seed, i, 4) - 1));
    }
    function travel(dt) {
      const L = page && page.lanes;
      if (!L || !V[L.pre + '_speed']) return;
      for (let i = 0; i < L.n; i++) L.off[i] = mod(L.off[i] + laneSpeed(L, i) * dt, L.span[i] * 1e3);
    }
    // where an item is drawn: its lane's travel, looping round the lane (it leaves one edge and comes back in at the other)
    function posOf(it) {
      const L = page.lanes;
      if (!L || it.lane == null) return [it.x, it.y];
      const i = it.lane, s = L.span[i], p = L.pad[i];
      if (L.axis === 'y') return [it.x, mod(it.y + L.off[i] + p, s) - p];
      return [mod(it.x + L.off[i] + p, s) - p, it.y];
    }

    // ---------------------------------------------------------------- drawing
    function shown(it, age, mode, flickT) {   // its way in: not yet, flickering, or typed so far (returns the text to draw, or null)
      const a = age - it.d;
      if (a < 0) return null;
      if (mode === 'flicker' && a < 0.35 && ((it.seed * 997 + flickT) % 3) < 1.4) return null;
      if (mode === 'type' && it.t) { const n = Math.floor(a * V.tspeed); if (n <= 0 && !it.fill) return null; return it.t.slice(0, Math.max(0, n)); }
      return it.t;
    }
    // a look's Network: joined words linked to their nearest joined words (Scatter: other columns, Big lines: other lines, Spaced capitals: other rows)
    const NET = { scatter: 'sc', big: 'bg', caps: 'cp' };
    function drawNet(age, mode, flickT, P, xf) {
      const pre = NET[page.id], amt = pre && V[pre + '_net'];
      if (!(amt > 0)) return;
      const pts = [], g = (k) => V[pre + '_net' + k];
      for (const it of page.its) {
        if ((it.cap && !it.t) || hr(page.seed, Math.floor(it.seed * 1e6), 11) >= amt || shown(it, age, mode, flickT) == null) continue;
        let [x, y] = posOf(it);
        if (xf) [x, y] = xf(x, y, it.w, it.h);
        if (y < -it.h || y > VH() || x > VW() + it.w || x + it.w < -it.w) continue;
        if (it.cap) pts.push([x + it.w / 2, y + it.h / 2, it.r]);          // a letter: its cell's middle (lines run under the letters)
        else pts.push([x - it.fs * (it.weight ? 0.14 : 0.3), y + it.h / 2, it.lane]);   // a word: just before it
      }
      const across = g('across') !== 'any', reach = g('reach') * VW(), K = Math.round(g('k')), seen = new Set(), lw = g('w') * dpr;
      ctx.strokeStyle = ctx.fillStyle = g('col') === 'dim' ? P.dim : g('col') === 'mark' ? P.m[0] : P.ink;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.setLineDash(g('dash') === 'dot' ? [0.01, lw * 2 + 4 * dpr] : []);
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const near = [];
        for (let j = 0; j < pts.length; j++) {
          if (j === i || (across && pts[j][2] === pts[i][2])) continue;
          const d = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]);
          if (d <= reach && d > 0) near.push([d, j]);
        }
        near.sort((a, b) => a[0] - b[0]);
        for (const [d, j] of near.slice(0, K)) {
          const key = i < j ? i + ',' + j : j + ',' + i;
          if (seen.has(key)) continue;
          seen.add(key);
          const [x1, y1] = pts[i], [x2, y2] = pts[j];
          ctx.moveTo(x1, y1);
          if (g('shape') === 'curve') {
            const s = (i + j) % 2 ? 0.3 : -0.3;
            ctx.quadraticCurveTo((x1 + x2) / 2 - (y2 - y1) * s, (y1 + y2) / 2 + (x2 - x1) * s, x2, y2);
          } else ctx.lineTo(x2, y2);
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);
      if (g('dots') !== 'none' && seen.size) {
        const r = Math.max(1.5 * dpr, lw * 1.6);
        for (const [x, y] of pts) {
          if (g('dots') === 'dot') { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill(); }
          else ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
      }
    }
    function draw(b) {
      const W = VW(), H = VH(), P0 = page.P, age = b - page.t0, mode = page.appear, now = nowMs();
      // Reacts to sound, for this frame: colours swapped, spacing spread, the size pulse, outline flips, highlights lit
      const inv = V.rs_inv === 'toggle' ? SND.inv : V.rs_inv === 'flash' && SND.t - SND.invT < V.rs_invhold;
      const sw = (c) => (c === P0.bg ? P0.ink : c === P0.ink ? P0.bg : c);
      const P = inv ? Object.assign({}, P0, { bg: P0.ink, ink: P0.bg }) : P0;
      const ky = V.rs_lead * SND.env[V.rs_spband], kx = V.rs_wide * SND.env[V.rs_spband], cx = (W - o.inset() * (view() ? 1 : dpr)) / 2, cy = H / 2;
      const spread = ky > 1e-3 || kx > 1e-3;
      const at = (x, y, w, h) => [cx + (x + w / 2 - cx) * (1 + kx) - w / 2, cy + (y + h / 2 - cy) * (1 + ky) - h / 2];
      const pulse = V.rs_size > 0 && SND.pz > 0.004 ? V.rs_size * SND.pz : 0;
      const HL = V.rs_hl > 0;
      const mk = (i) => P.m[Math.floor(hr(page.seed, i, 21) * P.m.length)];
      if (o.clear && o.clear()) ctx.clearRect(0, 0, W, H); else { ctx.fillStyle = P.bg; ctx.fillRect(0, 0, W, H); }   // a layer over a picture: no background
      ctx.textBaseline = 'middle';
      const flickT = Math.floor(now / 45);
      if (page.bands) {          // Spaced capitals' colour bands, under the letters
        const ch = page.its.ch, bh = Math.min(ch, page.its.capH);
        page.bands.forEach((c, r) => {
          const a = HL ? litA(page.blt && page.blt[r], r, 18) : 1;
          if (c && a > 0) { ctx.globalAlpha = a; ctx.fillStyle = inv ? sw(c) : c; const yy = spread ? at(0, r * ch, W, ch)[1] : r * ch; ctx.fillRect(0, yy + (ch - bh) / 2, W, bh); ctx.globalAlpha = 1; }
        });
      }
      drawNet(age, mode, flickT, P, spread ? at : null);
      let font = '';
      for (let i = 0; i < page.its.length; i++) {
        const it = page.its[i];
        let t = shown(it, age, mode, flickT);
        if (t == null) continue;
        if (it.fl != null) {     // a new capital flickering in: off, on (, off, on)
          const k = Math.floor((now - it.fl) / 55);
          if (k >= it.fln * 2) it.fl = null; else if (k % 2 === 0) t = '';
        }
        let [x, y] = posOf(it);
        if (spread) [x, y] = at(x, y, it.w, it.h);
        if (y > H || y + it.h < 0 || x > W || x + it.w < -it.fs) continue;
        // highlights from sound: its block only while lit (fading); a word whose ink was the block's turns plain ink when unlit
        let fill = it.fill, ia = 1;
        if (HL) {
          ia = hlCand(it) ? litA(it.lt, i, 17) : 0;
          if (!fill && ia > 0) fill = mk(i);
          if (ia <= 0) fill = null;
          if (!fill && !t && !it.cap) continue;
        }
        const sc = pulse && hr(page.seed, i, 31 + SND.pzN % 64) < V.rs_szshare ? 1 + pulse : 1;
        if (sc !== 1) { ctx.save(); const mx = x + it.w / 2, my = y + it.h / 2; ctx.translate(mx, my); ctx.scale(sc, sc); ctx.translate(-mx, -my); }
        const f = (it.weight || '') + ' ' + Math.round(it.fs) + 'px ' + it.fam;
        if (f !== font) { ctx.font = f; font = f; }
        const pad = it.pad != null ? it.pad : it.fs * 0.12;
        let ink = inv ? sw(it.ink) : it.ink, box = it.box;
        if (HL && it.fill && ia < 0.5 && it.ink === P0.bg) ink = P.ink;      // its block is gone: plain ink
        if (it.cap) {            // capitals take their colours from their row's band
          const bc = page.bands[it.r] && (!HL || litA(page.blt && page.blt[it.r], it.r, 18) > 0.5);
          ink = fill && ia >= 0.5 ? P.bg : bc && it.binv ? P.bg : P.ink;
          box = it.box ? (bc ? P.bg : P.ink) : null;
        }
        if (fill) {
          ctx.fillStyle = inv ? sw(fill) : fill;
          if (ia < 1) ctx.globalAlpha = ia;
          if (it.fr) { const fx = spread ? at(it.fr[0], it.fr[1], it.fr[2], it.fr[3]) : it.fr; ctx.fillRect(fx[0], fx[1], it.fr[2], it.fr[3]); }
          else if (it.cap) ctx.fillRect(x, y + it.h * 0.06, it.w, it.h * 0.88);
          else { const fh = Math.min(it.fpx || it.h * 0.9, it.h);   // never taller than its line, so blocks don't overlap the next one
            ctx.fillRect(x - pad, y + (it.h - fh) / 2, it.w + pad * 2, fh); }
          ctx.globalAlpha = 1;
        }
        if (box) { ctx.strokeStyle = box; ctx.lineWidth = Math.max(1, it.fs * 0.05); ctx.strokeRect(x + 1, y + it.h * 0.08, it.w - 2, it.h * 0.84); }
        if (t) {
          let ol = V.outl > 0 && hr(page.seed, Math.floor(it.seed * 1e6), 13) < V.outl;   // Words › Outlined: the same words stay outlined
          if (V.rs_ol > 0 && SND.olN && hr(page.seed, i, 40 + SND.olN % 64) < V.rs_ol * SND.olS) ol = !ol;   // flipped by the last hit
          const put = ol ? (s, a, b2) => ctx.strokeText(s, a, b2) : (s, a, b2) => ctx.fillText(s, a, b2);
          if (ol) { ctx.strokeStyle = ink; ctx.lineWidth = V.ol_w * dpr; ctx.lineJoin = 'round'; } else ctx.fillStyle = ink;
          if (it.center) { ctx.textAlign = 'center'; put(t, x + it.w / 2, y + it.h / 2); ctx.textAlign = 'left'; }
          else if (it.wfit) { ctx.save(); ctx.beginPath(); ctx.rect(x, y, it.w, it.h); ctx.clip(); put(t, x + pad, y + it.h / 2); ctx.restore(); }
          else put(t, x, y + it.h / 2);
        }
        if (sc !== 1) { ctx.restore(); font = ''; }      // (restore puts the old font back too)
      }
    }

    // ---------------------------------------------------------------- Reacts to sound
    const LV = { kick: 'bass', snare: 'mid', hat: 'high', loud: 'level' }, EVB = { 'snd-kick': 'kick', 'snd-snare': 'snare', 'snd-hat': 'hat', 'snd-loud': 'loud' };
    const SND = { q: [], n: {}, env: { kick: 0, snare: 0, hat: 0, loud: 0 }, pz: 0, pzN: 0, olN: 0, olS: 0, inv: false, invT: -9, t: 0 };
    const level = (b) => { const s = o.sound ? o.sound() : C.sound; try { return s && s.level ? +s.level(LV[b]) || 0 : 0; } catch (e) { return 0; } };
    function hit(ev, sg) { const b = EVB[ev]; if (b && SND.q.length < 64) SND.q.push([b, sg == null ? 1 : +sg]); }   // (a layer not drawn for a while keeps only a few)
    function soundStep(dt) {
      SND.t += dt;
      for (const b in SND.env) {           // each band's level, rising at once and settling over Settles over
        const L = level(b), e = SND.env[b];
        SND.env[b] = L > e ? e + (L - e) * (1 - Math.exp(-dt / 0.03)) : e + (L - e) * (1 - Math.exp(-dt / Math.max(0.03, V.rs_spset)));
      }
      SND.pz *= Math.exp(-dt / Math.max(0.03, V.rs_szfade) * 2.3);
      const q = SND.q.splice(0);
      if (!page) return;
      for (const [b, sg] of q) {
        if (V.rs_hl > 0 && V.rs_hlhow === 'hits' && b === V.rs_hlband) lightUp(sg);
        if (V.rs_size > 0 && b === V.rs_szband) { SND.pz = Math.max(SND.pz, sg); SND.pzN++; }
        if (b === V.rs_swband) {
          if (V.rs_ol > 0) { SND.olN++; SND.olS = sg; }
          if (V.rs_inv === 'toggle') SND.inv = !SND.inv; else if (V.rs_inv === 'flash') SND.invT = SND.t;
        }
      }
    }
    const hlCand = (it) => !!(it.fill || (V.rs_hlwho === 'any' && (it.t || it.fr)));
    function lightUp(sg) {                 // a hit: a share of the candidates lights (and the rows of Spaced capitals' bands)
      const share = V.rs_hl * sg, same = V.rs_hlpick === 'same';
      page.its.forEach((it, i) => { if (hlCand(it) && (same ? hr(page.seed, i, 17) : R()) < share) it.lt = SND.t; });
      if (page.bands) { page.blt = page.blt || []; page.bands.forEach((c, r) => { if ((same ? hr(page.seed, r, 18) : R()) < share) page.blt[r] = SND.t; }); }
    }
    function litA(lt, i, k) {              // how lit (0..1): by its last hit, or by the level
      if (V.rs_hlhow === 'level') { const sh = V.rs_hl * Math.min(1, SND.env[V.rs_hlband] * 1.15); return Math.max(0, Math.min(1, (sh - hr(page.seed, i, k)) * 25)); }
      if (lt == null) return 0;
      const a = SND.t - lt, f = Math.max(0.05, V.rs_hlfade);
      return a < f * 0.25 ? 1 : Math.max(0, 1 - (a - f * 0.25) / (f * 0.75));
    }

    // one frame: the clock (a new look every N beats, some skipped, some half way), churn, Spaced capitals' changes, travel, then draw
    let capAt = null;
    function step(b, dt, paused, frozen) {
      if (!paused) {
        const ev = +V.every;
        if (ev > 0 && !frozen) {
          const half = ev / 2, slot = Math.floor(b / half);
          if (slotAt == null) slotAt = slot;
          if (slot !== slotAt) {
            const onBeat = slot % 2 === 0;
            if (onBeat ? R() >= V.irreg * 0.5 : R() < V.irreg * 0.3) cut(false);
            slotAt = slot;
          }
        }
        const st = Math.floor(b * 4);
        if (beatAt != null && st !== beatAt && page) churn(page.P);
        beatAt = st;
        const cs = Math.floor(b / (+V.cp_step || 0.5));
        if (capAt != null && cs !== capAt && page && page.id === 'caps') capsStep();
        capAt = cs;
        travel(dt);
      }
      soundStep(paused ? 0 : dt);
      if (redo && page) { build(page.id, page.seed, redo === 2 ? b : page.t0, page.n); redo = 0; }
      if (page) draw(paused ? page.t0 + 99 : b);
      else if (o.clear && o.clear()) ctx.clearRect(0, 0, VW(), VH());
      else { ctx.fillStyle = V.c0; ctx.fillRect(0, 0, VW(), VH()); }
    }
    /* the page as it is at a moment, worked out from the beat alone (the studio: a scrub, a loop and a render all show the same).
       m = { b beats, t seconds, bps beats a second, jumped, seed (which variation), key (all settings but the live ones, as one text) }.
       Every half slot of New look every decides by its own number whether it cuts, to which look and with which words; churn and
       Spaced capitals' changes are drawn from the number of their sixteenth. A look asked for by hand holds until the next cut. */
    const EX = { key: null, chain: '', upto: -1, n: 0, id: '', slot: 0, page: '', q: 0, hand: null };
    const int = (s, i, k) => Math.floor(hr(s, i, k) * 4294967295) + 1;
    function slotLook(i, seed) {           // which look slot i cuts to (the same rules as cut)
      const list = playing(); srand(int(seed, i, 21));
      if (!list.length) return '';
      let id = EX.id;
      if (!(list.includes(id) && R() < V.same)) id = weighted(list.length > 1 ? list.filter((x) => x !== id) : list);
      return list.includes(id) ? id : weighted(list);
    }
    function at(m) {
      const ev = +V.every, half = ev / 2, seed = Math.round(m.seed || 1), slot = ev > 0 ? Math.max(0, Math.floor(m.b / half + 1e-6)) : 0;
      const ck = [seed, ev, V.irreg, V.same, V.solo].concat(LOOKS.map((l) => V['lk_' + l[0]] + ':' + V[l[3] + '_w'])).join();
      if (m.jumped) EX.hand = null;
      if (EX.chain !== ck || slot < EX.upto) { EX.chain = ck; EX.upto = -1; EX.n = 0; EX.id = ''; EX.slot = 0; if (EX.hand && EX.hand.b > m.b) EX.hand = null; }
      for (let i = EX.upto + 1; i <= slot; i++) {
        const r = hr(seed, i, 20);
        if (i && !(i % 2 === 0 ? r >= V.irreg * 0.5 : r < V.irreg * 0.3)) continue;
        EX.n++; EX.id = slotLook(i, seed); EX.slot = i;
      }
      EX.upto = slot;
      let id = EX.id, t0 = ev > 0 ? EX.slot * half : 0, sd = int(seed, EX.slot, 22), n = EX.n;
      if (EX.hand && EX.hand.b >= t0) { id = EX.hand.id || id; t0 = EX.hand.b; sd = int(seed, Math.round(t0 * 96), 23); n += EX.hand.n; } else EX.hand = null;
      const q = Math.floor(m.b * 4 + 1e-6), pk = id + sd, ms = (b) => (m.t - (m.b - b) / m.bps) * 1000;
      const caps = Math.max(1, Math.round((+V.cp_step || 0.5) * 4));
      nowMs = () => m.t * 1000;
      if (!id) page = null;
      else if (m.jumped || pk !== EX.page || m.key !== EX.key || !page) {
        const same = !m.jumped && pk === EX.page && page;
        if (!same) page = null;
        build(id, sd, t0, n);
        EX.q = Math.max(Math.floor(t0 * 4 + 1e-6), q - 64);       // what changed since the cut, played again (four bars at most)
        if (!same) travel(Math.max(0, (m.b - t0) / m.bps));
      } else travel(m.dt);
      EX.page = id ? pk : ''; EX.key = m.key; lastLook = id;
      if (page) while (EX.q < q) {
        EX.q++;
        nowMs = () => ms(EX.q / 4);
        srand(int(sd, EX.q, 24)); churn(page.P);
        if (id === 'caps' && EX.q % caps === 0) { srand(int(sd, EX.q, 25)); capsStep(); }
      }
      nowMs = () => m.t * 1000;
      soundAt(m, sd, m.t - (m.b - t0) / m.bps);
      const v = view(); ctx.setTransform(v ? v[2] : 1, 0, 0, v ? v[2] : 1, 0, 0);
      if (page) draw(m.b);
      else if (o.clear && o.clear()) ctx.clearRect(0, 0, VW(), VH());
      else { ctx.fillStyle = V.c0; ctx.fillRect(0, 0, VW(), VH()); }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    /* Reacts to sound, for at(). m.sound = { all(band): every hit of the file, [[seconds, strength], …], or null when the sound is live;
       now(): the hits since the last frame, [[band, strength], …]; level(band, seconds) }. With a file everything is worked out from
       its hits, each by its number, so a moment always looks the same; what came before a jump is played again first. */
    const SA = { t: 0, page: null };
    function soundAt(m, sd, from) {
      const s = m.sound, bands = Object.keys(SND.env); if (!s) return;
      const lists = {}; bands.forEach((b) => { lists[b] = s.all(b); });
      const jump = m.jumped || m.again || m.t < SA.t || m.t - SA.t > 0.5, fresh = page !== SA.page, S0 = SA.t;
      const settle = (dt, t) => bands.forEach((b) => { const L = s.level(b, t), e = SND.env[b];
        SND.env[b] = e + (L - e) * (1 - Math.exp(-dt / (L > e ? 0.03 : Math.max(0.03, V.rs_spset)))); });
      if (jump) {
        bands.forEach((b) => { SND.env[b] = 0; }); SND.pz = 0; SND.olN = 0; SND.inv = false; SND.invT = -9;
        if (V.rs_lead > 0 || V.rs_wide > 0 || (V.rs_hl > 0 && V.rs_hlhow === 'level')) for (let i = 240; i > 0; i--) settle(1 / 60, m.t - (i - 1) / 60);
      } else if (m.dt > 0) settle(m.dt, m.t);
      if (!jump) SND.pz *= Math.exp(-(m.t - S0) / Math.max(0.03, V.rs_szfade) * 2.3);
      SND.t = m.t; SA.t = m.t; SA.page = page;
      const one = (b, t, sg, n) => {        // the n-th hit of its band, at t
        if (V.rs_hl > 0 && V.rs_hlhow === 'hits' && b === V.rs_hlband && page && t >= from && (jump || fresh || t > S0)) { SND.t = t; srand(int(sd, n, 26)); lightUp(sg); SND.t = m.t; }
        if (!jump && t <= S0) return;
        if (V.rs_size > 0 && b === V.rs_szband) { SND.pz = Math.max(SND.pz, sg * Math.exp(-(m.t - t) / Math.max(0.03, V.rs_szfade) * 2.3)); SND.pzN = n; }
        if (b === V.rs_swband) { SND.olN = n; SND.olS = sg; SND.inv = V.rs_inv === 'toggle' && n % 2 === 1; SND.invT = t; }
      };
      const live = [];
      for (const b of bands) {
        const L = lists[b]; if (!L) continue;
        let i = L.length; while (i > 0 && L[i - 1][0] > m.t) i--;
        let j = i; const since = jump || fresh ? Math.min(m.t - 8, jump ? m.t : S0) : S0;
        while (j > 0 && L[j - 1][0] > since) j--;
        if (jump && j === i && i) j = i - 1;                          // the last hit still counts for what it switched
        for (; j < i; j++) live.push([L[j][0], b, L[j][1], j + 1]);
      }
      if (!lists.kick) for (const [b, sg] of s.now()) live.push([m.t, b, sg, (SND.n[b] = (SND.n[b] || 0) + 1)]);
      live.sort((x, y) => x[0] - y[0]).forEach((h) => one(h[1], h[0], h[2], h[3]));
    }
    /* a look by hand, for at(): id, or none = the look on show, dealt again */
    const byHand = (b, id) => { EX.hand = { b, id: id || '', n: ((EX.hand && EX.hand.n) || 0) + 1 }; };
    const other = () => { const list = playing().filter((x) => x !== lastLook); return list.length ? weighted(list) : lastLook; };
    const api = {
      at, byHand, other, hit,
      ready: false, step, cut, changed, playing, showLook, lookSwitched, allLooks, soloChanged,
      get page() { return page; },
      dpr(d) { if (d !== dpr) { dpr = d; if (page) redo = Math.max(redo, 1); } },
      resized() { if (page) redo = Math.max(redo, 1); },
      newLook() { cut(false); }, deal() { cut(true); },
    };
    return api;
  }

  // the controls again, every key renamed (the Type layer keeps its settings apart from the page's own)
  function prefixRows(groups, pre) {
    const un = (v) => new Proxy({}, { get: (_, k) => v[pre + String(k)] });
    const row = (r) => {
      const n = Object.assign({}, r);
      if (r.k) n.k = pre + r.k;
      if (r.colors) n.colors = r.colors.map((c) => Object.assign({}, c, { k: pre + c.k }));
      if (r.when && typeof r.when === 'function') { const f = r.when; n.when = (v) => f(un(v)); }
      else if (r.when) { n.when = {}; Object.keys(r.when).forEach((k) => { n.when[pre + k] = r.when[k]; }); }
      return n;
    };
    return groups.map((g) => Object.assign({}, g, { rows: g.rows.map(row) }));
  }
  C.words = { WORDS, GLYPHS, FONTS, LOOKS, PRE, PALS, tabs, engine, only, prefixRows };
})();

;
/* ======================================================================== glitch.js
   The Glitch tab: Confluence Spectrogram's glitch (from Confluence Glitch), over any experiment.
   Appended to kit/confluence.js by `npm run kit`, after render.js. Edit this file, not kit/confluence.js.

   WHAT IS SPECTROGRAM'S, UNCHANGED
     The cut engine (Glitch), its shader (FS_GLITCH), its controls (Cuts, Build, Frame, Treatments,
     Stretch bars, Warp and smear, Rainbow, Texture, Colour), the Effects switches and Datamosh were
     copied from experiments/spectrogram/index.html by a script, with every control key given a gx_
     prefix (gx_glon, gx_dmgain…) so they never meet an experiment's own names. Not brought across:
     Mosaic & panels (tied to Spectrogram's tracking layer) and its sound-driven kicks.

   WHAT IS ADDED
     Pads (keys 1–8): tap for a burst of cuts lasting "A tap lasts", hold to keep cuts coming. Each pad
     features one look in the cuts it brings (Slices, Bars, Smear…); Cut is a plain cut; Datamosh moshes.
     The bar's Glitch button (G, or 0 where the page uses G) and Glitch cut / Datamosh / Glitch kick as
     trigger reactions ("Glitch kick" stands in for Spectrogram's kicks: Cuts come → On kicks).
     Glitch → On keeps it cutting all the time, as in Spectrogram.
     Takes: each cut is recorded with its seed (and each mosh), so a render shows exactly the cuts played.
     Grid (only on pages that ask with createPanel({ grid: true })): Spectrogram's Grid repeater, its own tab
     (keys gx_gr…), a Grid switch on the bar (B), and Grid in as a trigger reaction. Glitch kick also kicks it.
     Spectrogram's "Jumps with kicks" clocks aren't brought across (the grid runs on a steady clock here).

   HOW IT DRAWS
     A WebGL2 canvas over the experiment's own. Straight after each experiment frame (the frame callback
     that ticks the panel), while the glitch or a mosh is running: the finished picture is copied in,
     moshed if a mosh runs, cut into the grid if it is in, then drawn through FS_GLITCH with the held frame.
     Part of renders.
   ======================================================================================= */
(function () {
  'use strict';
  var C = window.Confluence;
  if (!C || C.__glitch || window.CFX_HOST) return;
  C.__glitch = true;
  if (C.clean) return;
  const W = window, D = document, RND = C.render || null;
  const reduceMotion = !!(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ------------------------------------------------ from Spectrogram: helpers */
  function hexRGB(h) { const n = parseInt(String(h).slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
  const pct = (v) => Math.round(v * 100) + '%';
  const sub = (text) => ({ type: 'sub', text });
  const sl = (k, label, min, max, step, value, format, tip, extra) => Object.assign({ k, label, min, max, step, value, format, tip }, extra);
  const ch = (k, label, value, options, tip) => ({ k, type: 'chips', label, value, options, tip });
  const f2 = (v) => v.toFixed(2), deg = (v) => Math.round(v) + '°', secs = (v) => v.toFixed(2) + ' s';
  const offOr = (f) => (v) => (Math.abs(v) < 0.0005 ? 'off' : f(v)), times = (v) => v.toFixed(2) + '×';

  /* ------------------------------------------------ from Spectrogram: the Effects switches (glitch ones) */
  const GFX = [
    ['edge', 'Frame edge', { gx_gledge: 0 }, ['gx_gledge', 'gx_gledgew']],
    ['crush', 'Crushed', { gx_glwcrush: 0 }, ['gx_glwcrush', 'gx_glcrush']],
    ['black', 'Black', { gx_glwblack: 0 }, ['gx_glwblack']],
    ['neg', 'Negative', { gx_glwneg: 0 }, ['gx_glwneg', 'gx_glneg']],
    ['blue', 'Blue', { gx_glwblue: 0 }, ['gx_glwblue']],
    ['white', 'White', { gx_glwwhite: 0 }, ['gx_glwwhite']],
    ['held', 'Held frame', { gx_glwheld: 0 }, ['gx_glwheld']],
    ['outline', 'Outline only', { gx_gloutline: 0 }, ['gx_gloutline']],
    ['slices', 'Torn slices', { gx_glsplit: 0 }, ['gx_glsplit', 'gx_glslices', 'gx_glslicemode', 'gx_glslicedir', 'gx_glslicew', 'gx_glslicevar', 'gx_glsliceonly']],
    ['shift', 'Shifted copy', { gx_glshift: 0 }, ['gx_glshift']],
    ['bars', 'Stretch bars', { gx_glstretch: 0, gx_glwbars: 0 }, ['gx_glstretch', 'gx_glwbars', 'gx_glbandwhere', 'gx_glbandw', 'gx_glcolmin', 'gx_glcolmax', 'gx_glbarbright', 'gx_glbartint', 'gx_glflick', 'gx_glflickrate', 'gx_glstrobe', 'gx_glstroberate']],
    ['lines', 'Sideways lines', { gx_glhlines: 0 }, ['gx_glhlines']],
    ['warp', 'Warp', { gx_glwarp: 0 }, ['gx_glwarp', 'gx_glwarpamt', 'gx_glwarpwob', 'gx_glwarpbend', 'gx_glwarpshape', 'gx_glwarpbuild', 'gx_glwarpwhere', 'gx_glwarpin', 'gx_glwarpmove']],
    ['smear', 'Smear & ghost', { gx_glsmear: 0 }, ['gx_glsmear', 'gx_glsmearpx', 'gx_glghost', 'gx_glghostd', 'gx_glsmearwhere', 'gx_glsmearin', 'gx_glsmearmove']],
    ['split', 'Colour split', { gx_glcsplit: 0 }, ['gx_glcsplit', 'gx_glcsplitpx', 'gx_glcsplitwhere']],
    ['strips', 'Sideways strips', { gx_glhsl: 0 }, ['gx_glhsl', 'gx_glhslh', 'gx_glhslpx', 'gx_glhslwhere']],
    ['rainbow', 'Rainbow', { gx_glrb: 0 }, ['gx_glrb', 'gx_glrbamt', 'gx_glrbbands', 'gx_glrbdither', 'gx_glrbspeed', 'gx_glrbbuild', 'gx_glrbdark', 'gx_glrbon', 'gx_glrbwhere', 'gx_glrbin']],
    ['blocks', 'Blocks', { gx_glblocks: 0 }, ['gx_glblocks', 'gx_glblockswhere']],
    ['stipple', 'Stipple', { gx_glstip: 0 }, ['gx_glstip', 'gx_glstipwhere']],
    ['grain', 'Grain', { gx_glgrain: 0 }, ['gx_glgrain', 'gx_glgrainwhere']],
    ['letterbox', 'Letterbox', { gx_glbox: 0 }, ['gx_glbox']],
    ['mosaic', 'Mosaic', { gx_mzmos: 0 }, ['gx_mzmos', 'gx_mzcover', 'gx_mzsub', 'gx_mzdepth', 'gx_mzsplit', 'gx_mzsubdir', 'gx_mzout', 'gx_mzlift', 'gx_mzwhere', 'gx_mzlook', 'gx_mzldraw', 'gx_mzlstag', 'gx_mzlafter', 'gx_mzlhold', 'gx_mzlout', 'gx_mzlw', 'gx_mzlop']],
    ['panels', 'Negative panels', { gx_mzpan: 0 }, ['gx_mzpan', 'gx_mzpn', 'gx_mzbias', 'gx_mzplen', 'gx_mzneg', 'gx_mzdim', 'gx_mzpanwhere', 'gx_mzmove', 'gx_mzmovet', 'gx_mzstagger', 'gx_mzmoveover', 'gx_mzdrift', 'gx_mzdriftvar', 'gx_mzdriftway']],
    ['pnet', 'Panel network', { gx_mznet: 0 }, ['gx_mznet', 'gx_mzlk', 'gx_mzoff']],
  ];
  const gfxKey = (id) => 'gx_fx_' + id;
  function gfxMask(P) {                                       // the panel's values with every switched-off effect at 0
    let Q = null;
    for (const [id, , zero] of GFX) if (P[gfxKey(id)] === 'off') { if (!Q) Q = Object.create(P); Object.assign(Q, zero); }
    return Q || P;
  }
  function gfxSetAll(api, fn) { GFX.forEach(([id], i) => api.set(gfxKey(id), fn(i) ? 'on' : 'off')); }
  const GFX_GROUP = { name: 'Effects', rows: [
    { type: 'note', text: 'Each effect can be switched off; its own settings are kept while it is off.', when: { gx_glon: 'on' } },
    { type: 'buttons', when: { gx_glon: 'on' }, buttons: [
      { label: 'All on', onClick: (p) => gfxSetAll(p, () => true) },
      { label: 'All off', onClick: (p) => gfxSetAll(p, () => false) },
      { label: 'Random', onClick: (p) => { let on; do { on = GFX.map(() => Math.random() < 0.5); } while (on.filter(Boolean).length < 3); gfxSetAll(p, (i) => on[i]); } }] },
    ...GFX.map(([id, label]) => ch(gfxKey(id), label, /^(mosaic|panels|pnet)$/.test(id) ? 'off' : 'on',   /* [gallery] these three came later: off, so older pages look as before */ [['on', 'On'], ['off', 'Off']])),
  ] };

  /* ------------------------------------------------ shaders */
  const VS_TRI = '#version 300 es\nvoid main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }';
  const FS_GLITCH = `#version 300 es
  precision highp float;
  uniform vec4 Q[33];
  uniform sampler2D t0, t1;
  uniform vec2 uRes;
  out vec4 o;
  vec3 S0(vec2 p){ return clamp(texture(t0,p).rgb,0.,1.); }
  vec3 S1(vec2 p){ return clamp(texture(t1,p).rgb,0.,1.); }
  float hh(vec2 p){ vec3 p3=fract(vec3(p.x,p.y,p.x)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
  float lum(vec3 c){ return dot(c,vec3(0.2126,0.7152,0.0722)); }
  vec3 hsv(float h){ return clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.); }
  vec2 gPx;
  float W(){ return Q[6].x; } float H(){ return Q[6].y; } float seed(){ return Q[4].z; } float now(){ return Q[10].w; }
  float gCs=1.;   // [gallery] the colour split here: Q[28].w inside the frame, Q[30].x outside
  float sdB(vec2 p, vec2 b){ vec2 q=abs(p)-b; return length(max(q,vec2(0.)))+min(max(q.x,q.y),0.); }
  // [gallery] the frame's shape, as a distance in pixels (< 0 inside). Q[27]: shape (0 rectangle, 1 circle, 2 pill across, 3 pill upright, 4 cross), turn, cross arm width, only the slices
  // Q[28]: rectangle split into bars, gap, bars lying flat, -
  float frameSd(vec2 iuv, vec2 ctr, vec2 hs){
    vec2 PX=vec2(W(),H()), p=(iuv-ctr)*PX, b=hs*PX; float sh=Q[27].x;
    if(sh<0.5){
      float n=max(floor(Q[28].x+0.5),1.); if(n<1.5) return sdB(p,b);
      bool up=Q[28].z<0.5; float L=up?b.x:b.y, f=((up?p.x:p.y)+L)/(2.*L);
      float w=1./(n+(n-1.)*Q[28].y), per=w*(1.+Q[28].y), i=clamp(floor(f/per),0.,n-1.), d=1e9;
      for(int k=0;k<2;k++){ float j=min(i+float(k),n-1.), cc=(-1.+(j*per+w*0.5)*2.)*L; if(mod(floor(Q[32].x/exp2(j)),2.)>0.5) continue; d=min(d,up?sdB(p-vec2(cc,0.),vec2(w*L,b.y)):sdB(p-vec2(0.,cc),vec2(b.x,w*L))); }
      return d;
    }
    if(sh<1.5) return length(p)-min(b.x,b.y);
    if(sh<2.5){ float r=min(b.x,b.y); return sdB(p,vec2(max(b.x,b.y)-r,0.))-r; }
    if(sh<3.5){ float r=min(b.x,b.y); return sdB(p,vec2(0.,max(b.x,b.y)-r))-r; }
    float a=Q[27].y, cs=cos(a), sn=sin(a); vec2 q=vec2(cs*p.x+sn*p.y,-sn*p.x+cs*p.y); float t=Q[27].z*min(b.x,b.y);
    return min(sdB(q,vec2(b.x,t)),sdB(q,vec2(t,b.y)));
  }
  // [gallery] what the inside shows. Q[29]: mode (0 as it is, 1 zoomed, 2 whole picture, 3 mirrored, 4 upside down, 5 tiled, 6 from elsewhere), zoom, offset; Q[30].y tiles
  vec2 inUV(vec2 uv, vec2 ctr, vec2 hs){
    float m=Q[29].x; vec2 L=uv-ctr; float k=2.*max(max(hs.x,hs.y),1e-3);
    if(m<0.5) return uv;
    if(m<1.5) return ctr+L/max(Q[29].y,0.05);
    if(m<2.5) return 0.5+L/k;
    if(m<3.5) return ctr+vec2(-L.x,L.y);
    if(m<4.5) return ctr+vec2(L.x,-L.y);
    if(m<5.5) return fract(0.5+L/k*max(Q[30].y,1.));
    return uv+Q[29].zw;
  }
  bool gIn=false;   // [gallery] this pixel is inside the frame's shape
  float whr(int k){ const float P3[8]=float[8](1.,3.,9.,27.,81.,243.,729.,2187.); float d=mod(floor(Q[30].z/P3[k]+0.001),3.); return d<0.5?1.:(((d<1.5)==gIn)?1.:0.); }
  // [gallery] what the outside shows. Q[31]: mode (0 as it is, 1 zoomed, 2 mirrored, 3 upside down, 4 tiled, 5 from elsewhere), zoom, offset; Q[30].w tiles
  vec2 outUV(vec2 uv, vec2 ctr){
    float m=Q[31].x; vec2 L=uv-ctr;
    if(m<0.5) return uv;
    if(m<1.5) return ctr+L/max(Q[31].y,0.05);
    if(m<2.5) return ctr+vec2(-L.x,L.y);
    if(m<3.5) return ctr+vec2(L.x,-L.y);
    if(m<4.5) return fract(0.5+(uv-0.5)*max(Q[30].w,1.));
    return uv+Q[31].zw;
  }
  vec3 tap(vec2 p){ float s=Q[16].y*gCs/W(); if(s<=0.) return S0(p); return vec3(S0(p+vec2(s,0.)).r,S0(p).g,S0(p-vec2(s,0.)).b); }
  vec3 SRC(vec2 p){
    float sm=Q[15].z*whr(5); vec3 c;
    if(sm>0.5){ float ws=0.; c=vec3(0.); for(int i=-4;i<=4;i++){ float f=float(i)/4.; float w=1.-abs(f)*0.7; c+=tap(p+vec2(f*sm/W(),0.))*w; ws+=w; } c/=ws; }
    else c=tap(p);
    if(Q[15].w*whr(5)>0.001) c=mix(c,max(c,tap(p-vec2(Q[16].x/W(),0.))),Q[15].w*0.6);
    return c;
  }
  vec3 stip(vec3 c){
    float sa=Q[2].y*whr(3); if(sa<0.001) return c;
    float l=lum(c); float n=hh(gPx+vec2(seed()*17.,0.)); float d=step(n,pow(l,0.85)*1.15);
    return mix(c,c/max(l,0.02)*d*min(l*1.6+0.25,1.),sa);
  }
  vec3 ramp(float v){
    vec3 deep=Q[8].rgb, blue=Q[9].rgb, ice=Q[10].rgb;
    if(v<0.3) return mix(deep,blue*0.5,v/0.3);
    if(v<0.55) return mix(blue*0.5,blue,(v-0.3)/0.25);
    if(v<0.8) return mix(blue,ice,(v-0.55)/0.25);
    return mix(ice,vec3(1.),(v-0.8)/0.2);
  }
  vec4 bars(float band, bool strobe){
    vec4 e=Q[4], fl=Q[13]; float t=now();
    float grp=floor(gPx.x/37.);
    float cw=mix(e.x,e.y,hh(vec2(grp,seed()*3.1)));
    float ci=floor(gPx.x/cw);
    float sx=(ci+0.5)*cw/W();
    float ry=Q[3].z;
    vec3 col=S0(vec2(sx,ry)); float lb=lum(col);
    vec3 c2=S0(vec2(sx,ry+0.07)); if(lum(c2)>lb){ col=c2; lb=lum(c2); }
    vec3 c3=S0(vec2(sx,ry-0.07)); if(lum(c3)>lb){ col=c3; lb=lum(c3); }
    col=col*e.w*(1.+1.5*(1.-smoothstep(0.,0.5,lb)));
    col=mix(col,ramp(clamp(lum(col)*1.4,0.,1.)),Q[11].z);
    if(hh(vec2(ci+7.3,seed()+1.))<0.2) col*=0.1;
    float edge=fract(gPx.x/cw); col*=mix(0.55,1.,smoothstep(0.,0.15,edge)*smoothstep(1.,0.85,edge));
    float vis=1.;
    if(fl.x>0.001){
      float r=fl.y*(0.4+1.2*hh(vec2(ci,5.)));
      float k=floor(t*r+hh(vec2(ci,6.)));
      if(hh(vec2(ci+k*13.1,seed()))<fl.x*0.75) vis=0.;
      else vis=mix(1.,0.6+0.4*hh(vec2(ci,k)),fl.x);
    }
    if(strobe&&fl.z>0.001){ float k=floor(t*fl.w); if(hh(vec2(band*7.7+k,seed()+4.))<fl.z) vis=0.; }
    return vec4(clamp(col,0.,1.),vis);
  }
  vec3 look(float mode, vec2 uv){
    if(mode>6.5){ vec4 b=bars(0.,false); return b.rgb*b.a+Q[8].rgb*0.15*(1.-b.a); }
    if(mode>5.5) return stip(S1(uv));
    if(mode>4.5){ float l=lum(stip(SRC(uv))); return Q[12].www*vec3(0.97,0.975,1.)-vec3(l*0.35); }
    if(mode>3.5) return Q[8].rgb*0.18;
    vec3 c=stip(SRC(uv)); float l=lum(c);
    if(mode>2.5) return mix(Q[9].rgb*0.82,Q[10].rgb,smoothstep(0.08,0.85,l))*(0.85+0.15*smoothstep(0.,0.2,l));
    if(mode>1.5){ float n=1.-clamp(l*(1.4+Q[9].w),0.,1.); return vec3(n)*mix(vec3(1.),Q[10].rgb,0.18); }
    if(mode>0.5){ float k=smoothstep(0.18+0.5*Q[8].w,1.,l); return c*k*0.9+Q[8].rgb*0.12; }
    return c;
  }
  void main(){
    vec2 iuv=gl_FragCoord.xy/uRes;
    gPx=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);          // pixels from the top, as in the original
    vec2 uv=iuv; vec3 orig=S0(uv);
    gIn=frameSd(iuv,Q[0].xy,Q[0].zw)<0.;                // [gallery] for each effect's Where
    float gm=0.;
    vec4 hs4=Q[16], hr=Q[17];
    if(hs4.z>0.001&&whr(0)>0.5){
      float rh=max(hr.x,1.)*(0.35+1.3*hh(vec2(floor(gPx.y/max(hr.x,1.)),seed()+3.)));
      float r=floor(gPx.y/rh);
      if(hh(vec2(r,seed()+11.))<hs4.z){ uv.x+=(hh(vec2(r,seed()+13.))-0.5)*2.*hs4.w/W(); gm=1.; }
    }
    vec4 wp=Q[14], wq=Q[15]; wp.x*=whr(1);
    if(wp.x>0.001&&Q[18].w>1.5){                          // wave: a band of rows bent side to side
      float yv=iuv.y, band=smoothstep(0.32,0.,abs(yv-wp.y));
      float fq=18.+40.*wp.w, sh=sin(yv*fq+now()*(2.+3.*wp.w))+0.45*sin(yv*fq*2.7-now()*5.);
      uv.x+=sh*band*wp.x*0.07*wq.y; uv.y+=cos(iuv.x*9.+now()*1.7)*band*wp.x*wq.x*0.02;
      gm=max(gm,band*wp.x*1.4);
    } else if(wp.x>0.001&&Q[18].w>0.5){                   // pinch or bulge round a point
      vec2 asp=vec2(W()/H(),1.), ctr0=vec2(wp.z,wp.y), dv=(iuv-ctr0)*asp; float r=length(dv), R=0.3+0.35*wp.x;
      float f=smoothstep(R,0.,r);
      float k=wq.y>0.?1.-f*0.92*wp.x:1.+f*2.6*wp.x;      // in or out
      uv=ctr0+dv*k/asp+vec2(sin(r*30.-now()*3.)*wp.w*f*0.01,0.);
      gm=max(gm,f*wp.x*1.6);
    } else if(wp.x>0.001){
      float yv=wq.y>0.?iuv.y:1.-iuv.y; float st=wp.y; float soft=0.08;
      float wm=smoothstep(st+soft,st-soft,yv)*clamp((st+soft-yv)/max(st+soft,0.05)*1.6,0.,1.);
      wm*=wp.x;
      float row=floor(gPx.y);
      float wob=1.+wp.w*(sin(iuv.y*37.+now()*1.3)*0.5+(hh(vec2(floor(row/2.),9.))-0.5));
      float sc=1./(1.+wm*10.*max(wob,0.05));
      uv.x=wp.z+(uv.x-wp.z)*sc;
      uv.y+=wm*wq.x*0.12*(1.-pow((iuv.x-wp.z)*2.,2.))*wq.y;
      gm=max(gm,wm*1.6);
    }
    if(Q[2].z>0.001&&whr(2)>0.5){
      vec2 bc=floor(gPx/18.);
      if(hh(bc+vec2(seed()*5.,3.))<Q[2].z*0.5){ uv=(bc*18.+9.)/vec2(W(),H()); uv.y=1.-uv.y; gm=max(gm,0.5); }
    }
    vec2 ctr=Q[0].xy, hs=Q[0].zw;
    vec2 dd=abs(iuv-ctr);
    float fsd=frameSd(iuv,ctr,hs);                       // [gallery] the frame's shape
    bool inside=fsd<0.;
    vec2 uvI=inUV(uv,ctr,hs)-Q[7].xy;
    int n=int(Q[7].z);
    bool only=Q[27].w>0.5&&n>0, hit=false;              // [gallery] only the slices: the frame itself is gone
    if(inside){
      for(int i=0;i<8;i++){
        if(i>=n) break;
        vec4 s=Q[19+i];
        bool fl=s.z>3.5; float m=fl?s.z-4.:s.z, q=fl?iuv.y:iuv.x;   // [gallery] flat slices run across, spread up and down
        if(q>s.x&&q<s.y){
          gm=1.; hit=true;
          if(m<0.5&&!only) inside=false;
          else if(m<1.5){ if(fl) uvI.y=s.w+(q-s.x); else uvI.x=s.w+(q-s.x); }
          else { if(fl) uvI.y+=s.w*0.5; else uvI.x+=s.w; }
          break;
        }
      }
    }
    if(only) inside=inside&&hit;
    gCs=inside?Q[28].w:Q[30].x;
    vec3 c=inside?look(Q[1].x,uvI):look(Q[1].y,outUV(uv,ctr));   // [gallery] Outside shows
    if(Q[1].x>6.5&&inside) gm=1.;
    if(Q[18].z>0.5&&inside) gm=1.;
    if(Q[1].y>6.5&&!inside) gm=1.;
    float wh=Q[3].w;
    if(wh>0.5){
      float x=iuv.x;
      bool b0=x>Q[3].x&&x<Q[3].y, b1=x>Q[11].x&&x<Q[11].y;
      bool ok=b0||b1;
      if(wh<1.5) ok=ok&&!inside;
      else if(wh>2.5) ok=ok&&dd.y>hs.y;
      if(ok){ vec4 b=bars(b0?0.:1.,true); c=mix(c,b.rgb,b.a); gm=max(gm,b.a); }
    }
    vec4 f=Q[5];
    if(f.x>0.001&&iuv.y>f.y&&iuv.y<f.z&&iuv.x<f.w&&!inside){
      float r=floor(gPx.y/2.);
      if(hh(vec2(r,seed()+9.))<0.16){ vec3 lc=S0(vec2(f.w,iuv.y))*2.5+vec3(0.12); c=max(c,lc*f.x*(0.5+0.5*hh(vec2(r,2.)))); gm=1.; }
    }
    vec4 rb=Q[17]; rb.y*=whr(6);
    if(rb.y>0.001&&gm>0.001){
      float l=lum(c);
      float dth=(sin(gPx.x*1.7+gPx.y*0.9)*0.5+hh(floor(gPx/vec2(3.,1.))+floor(now()*20.))-0.5)*rb.w;
      vec3 rc=hsv(l*rb.z+dth*0.35+now()*Q[18].x*0.1)*(0.3+0.95*l);
      rc=mix(rc,vec3(1.),smoothstep(0.82,1.,l));
      float dk=Q[18].y; c=mix(c,rc,rb.y*clamp(gm,0.,1.)*smoothstep(0.08*(1.-dk),0.35*(1.-0.8*dk)+0.01,l));
    }
    if(Q[1].z>0.001&&!only){
      float sd=fsd;                                        // [gallery] the edge follows the shape
      c+=Q[12].rgb*(exp(-abs(sd)/max(Q[1].w,0.5))*0.9+exp(-abs(sd)/(Q[1].w*6.))*0.07)*Q[1].z;
    }
    if(Q[2].w>0.001) c+=(hh(gPx+fract(now()*7.3)*311.)-0.5)*Q[2].w*0.25*whr(4);
    c=mix(c,vec3(1.),Q[6].w);
    if(gPx.y<Q[6].z) c=vec3(0.);
    float shw=Q[2].x; if(Q[32].y>0.5&&shw<0.999){ vec2 bc=floor(gl_FragCoord.xy/Q[32].y); shw=step(hh(bc+vec2(Q[32].z*7.13,Q[32].z*3.17)),shw); }   // [gallery] Show: whole blocks of glitch, not a fade
      o=vec4(mix(orig,clamp(c,0.,1.),shw),1.);
  }`;
  // Datamosh (as Spectrogram's; the flow is stored as 0..1 here, where Spectrogram keeps signed floats)
  const HB = 'float hb(vec2 p){ vec3 p3=fract(vec3(p.x,p.y,p.x)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }\n';
  const FS_LUMB = '#version 300 es\nprecision highp float;\nuniform sampler2D uSrc; uniform vec2 uSrcRes; uniform float uB; out vec4 o;\n' +
    'void main(){ vec2 base=floor(gl_FragCoord.xy)*uB; float s=0.;\n' +
    '  for(int j=0;j<4;j++) for(int i=0;i<4;i++){ vec2 p=base+(vec2(i,j)+0.5)*uB*0.25; s+=dot(texture(uSrc,p/uSrcRes).rgb,vec3(0.299,0.587,0.114)); }\n' +
    '  o=vec4(s/16.,0.,0.,1.); }';
  const FS_FLOW = '#version 300 es\nprecision highp float;\nuniform sampler2D uCurL, uPrevL; out vec4 o;\n' +
    'float L(sampler2D t, ivec2 q){ ivec2 s=textureSize(t,0); return texelFetch(t,clamp(q,ivec2(0),s-1),0).r; }\n' +
    'void main(){ ivec2 q=ivec2(gl_FragCoord.xy); float c[9]; int n=0;\n' +
    '  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ c[n]=L(uCurL,q+ivec2(i,j)); n++; }\n' +
    '  float best=1e9; vec2 bd=vec2(0.); float s0=0.;\n' +
    '  for(int dy=-3;dy<=3;dy++) for(int dx=-3;dx<=3;dx++){ float s=0.; n=0;\n' +
    '    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ s+=abs(c[n]-L(uPrevL,q+ivec2(i+dx,j+dy))); n++; }\n' +
    '    if(dx==0&&dy==0) s0=s; s+=0.012*length(vec2(dx,dy)); if(s<best){ best=s; bd=vec2(dx,dy); } }\n' +
    '  if(s0-best<0.01) bd=vec2(0.);\n' +
    '  o=vec4((bd+4.)/8.,0.,1.); }';
  const FS_MOSH = '#version 300 es\nprecision highp float;\nuniform sampler2D uCur, uPrev, uMosh, uFlow; uniform vec2 uRes;\n' +
    'uniform vec4 uP; uniform vec4 uQ; out vec4 o;\n' + HB +
    'vec2 F(ivec2 q){ ivec2 fs=textureSize(uFlow,0); return texelFetch(uFlow,clamp(q,ivec2(0),fs-1),0).xy*8.-4.; }\n' +
    'void main(){ vec2 px=gl_FragCoord.xy, blk=floor(px/uP.w); vec2 d=vec2(0.); float ws=0.;\n' +
    '  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ float w=(i==0&&j==0)?3.:1.; d+=F(ivec2(blk)+ivec2(i,j))*w; ws+=w; }\n' +
    '  d=floor(d/ws+0.5)*uP.w;\n' +
    '  if(hb(blk+uQ.z)<uQ.y) d=vec2(0.);\n' +
    '  vec3 m=texture(uMosh,(px+d*uP.x)/uRes).rgb; vec3 cur=texture(uCur,px/uRes).rgb;\n' +
    '  m+=(cur-texture(uPrev,(px+d)/uRes).rgb)*uP.y;\n' +
    '  if(hb(blk*1.37+uQ.x)<uP.z) m=cur;\n' +
    '  o=vec4(clamp(m,0.,1.),1.); }';
  const FS_MIXT = '#version 300 es\nprecision highp float;\nuniform sampler2D uA, uB; uniform vec2 uRes; uniform float uK; out vec4 o;\n' +
    'void main(){ vec2 uv=gl_FragCoord.xy/uRes; o=vec4(mix(texture(uA,uv).rgb,texture(uB,uv).rgb,uK),1.); }';
  const FS_GRID = `#version 300 es
  precision highp float;
  uniform sampler2D t0; uniform vec2 uRes;
  uniform vec4 G0;   // cells across, cells down, shift x, shift y
  uniform vec4 G1;   // squeeze, compression y, rotation (rad), random motion
  uniform vec4 G2;   // clock, seed, stagger, mix
  uniform vec4 G3;   // outside (0 black, 1 white, 2 wrap, 3 mirror, 4 original), turn mode (0 all, 1 checker, 2 random), flip (0 none, 1 alternate, 2 random), empty cells
  uniform vec4 G4;   // repeat (pull to centre), random shift, random scale, cell gap px
  uniform vec4 G5;   // wave: direction, waves across, clock, shape
  uniform vec4 G6;   // wave: shift, turn (rad), squeeze, size
  uniform vec4 G8;   // uneven sizes: row growth (top to bottom), column growth (left to right), row swell, column swell
  uniform vec4 G10;  // [gallery] squeeze spread (0 even, 1 from the middle out)
  uniform vec4 G9;   // row swell clock, column swell clock, swells across the picture, cells widen row by row
  float warpT(float t, float grow, float amt, float clk, float sw, out float D){
    float k=grow*4., u=t, du=1.;
    if(abs(k)>1e-3){ float e=1.-exp(-k); u=(1.-exp(-k*t))/e; du=k*exp(-k*t)/e; }   // above 0: thin at the start, wide at the end
    float f1=max(sw,0.1), f2=f1*2.31, w1=6.2832*f1, w2=6.2832*f2;
    float v=u+amt*(0.6*sin(w1*u+clk)/w1+0.4*sin(w2*u-clk*1.3+1.7)/w2);
    float dv=1.+amt*(0.6*cos(w1*u+clk)+0.4*cos(w2*u-clk*1.3+1.7));
    D=du*dv; return v;
  }
  uniform vec4 G7;   // scroll: rows clock, columns clock, pattern (0 same, 1 alternate, 2 each its own), flags (1 rows, 2 columns, 4 carry the picture)
  out vec4 o;
  float hb(vec2 p){ vec3 p3=fract(vec3(p.x,p.y,p.x)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
  vec3 bg(vec2 uv, vec3 orig){
    if(G3.x<0.5) return vec3(0.);
    if(G3.x<1.5) return vec3(1.);
    if(G3.x<2.5) return texture(t0,fract(uv)).rgb;
    if(G3.x<3.5){ vec2 m=abs(mod(uv,2.)-1.); return texture(t0,1.-m).rgb; }
    return orig;
  }
  void main(){
    vec2 px=gl_FragCoord.xy/uRes, n=G0.xy;
    vec3 orig=texture(t0,px).rgb;
    vec2 t=vec2(px.x,1.-px.y);                                 // 0..1 from the top-left
    float Dy, Dx;
    float ty=warpT(t.y,G8.x,G8.z,G9.x,G9.z,Dy);
    float rowT=(floor((ty-0.5)*n.y)+0.5)/n.y+0.5;              // where this row sits, top to bottom
    n.x*=exp2(-G9.w*(rowT-0.5)*2.);                             // fewer, wider cells row by row
    float tx=warpT(t.x,G8.y,G8.w,G9.y,G9.z,Dx);
    vec2 D=vec2(Dx,Dy);
    vec2 g=vec2(tx-0.5, ty-0.5)*n;                              // centred, so the grid grows and shrinks from the middle
    float fl7=G7.w; bool scR=mod(fl7,2.)>0.5, scC=mod(floor(fl7/2.),2.)>0.5, carry=fl7>3.5;
    vec2 off=vec2(0.);
    if(scR){ float r=floor(g.y); float k=G7.z<0.5?1.:(G7.z<1.5?(mod(r,2.)>0.5?-1.:1.):(hb(vec2(r,4.2))*1.6-0.8+(hb(vec2(r,8.1))<0.5?-0.4:0.4))); off.x=G7.x*k; }
    float row=floor(g.y);
    float st=G2.z*(mod(row,2.)>0.5?0.5:0.);
    g.x+=st+off.x;
    if(scC){ float cI=floor(g.x); float k=G7.z<0.5?1.:(G7.z<1.5?(mod(cI,2.)>0.5?-1.:1.):(hb(vec2(cI,5.3))*1.6-0.8+(hb(vec2(cI,9.7))<0.5?-0.4:0.4))); off.y=G7.y*k; }
    g.y+=off.y;
    vec2 cell=floor(g), f=fract(g)-0.5;
    vec2 hc=cell;                                               // the cell's identity: fixed, so breathing never reshuffles it
    float h1=hb(hc+G2.y), h2=hb(hc*1.7+G2.y+3.1), h3=hb(hc*2.3+G2.y+7.7), h4=hb(hc*3.1+G2.y+11.3);
    vec2 cs=1./max(n*D,vec2(1e-4));                            // this cell's size, as a share of the picture
    vec2 cellPx=uRes*cs;
    if(G4.w>0.){ vec2 e=(0.5-abs(f))*cellPx; if(min(e.x,e.y)<G4.w*0.5){ o=vec4(mix(orig,bg(vec2(-9.),orig),G2.w),1.); return; } }
    if(h4<G3.w){ o=vec4(mix(orig,bg(vec2(-9.),orig),G2.w),1.); return; }   // an empty cell
    vec2 ct=t-f*cs+(carry?off*cs:vec2(0.));     // the cell's centre on the picture (the piece it carries, when travelling)
    vec2 cc=vec2(ct.x,1.-ct.y);
    if(carry) cc=fract(cc);
    // WAVES across the grid
    float wv=0.;
    if(G5.y>0.){
      vec2 q=(cell+0.5)/n; q.x*=uRes.x/uRes.y;
      float d=G5.x<0.5?q.x:(G5.x<1.5?-q.y:(G5.x<2.5?(q.x-q.y)*0.7071:(G5.x<3.5?length(q):atan(q.y,q.x)/6.2832+length(q)*0.5)));
      float ph=d*G5.y-G5.z;
      float s=sin(ph*6.2832);
      wv=G5.w<0.5?s:(G5.w<1.5?pow(0.5+0.5*s,6.)*2.-0.2:(G5.w<2.5?floor(s*2.5+0.5)/2.:fract(ph)*2.-1.));
    }
    vec2 centre=cc+(cc-0.5)*vec2(-G0.z,-G0.w);
    centre+=vec2(wv*G6.x*0.12,0.);
    centre=mix(centre,vec2(0.5),G4.x);
    centre+=(vec2(h1,h2)-0.5)*G4.y;                            // a fixed random shift for each cell
    float tt=G2.x;
    centre+=vec2(sin(tt*(0.6+h1)+h2*6.283)+0.5*sin(tt*(1.7+h3)*1.3+h1*9.),
                 cos(tt*(0.5+h2)+h3*6.283)+0.5*cos(tt*(1.3+h1)*1.1+h2*7.))*G1.w*0.12;
    // inside the cell: squeeze, compress, flip, turn (in pixels, so turns stay square)
    vec2 l=f*cellPx;
    l.y=-l.y;
    float sc=exp2(-G4.z*(h3-0.5)*2.);
    float sqk=mix(1.,2.*clamp(abs(ct.x-0.5)*2.,0.,1.),G10.x);   // [gallery] the squeeze grows from the middle to the sides
    l*=vec2(exp2((G1.x*sqk+wv*G6.z)*2.), exp2(G1.y*2.))*sc*exp2(-wv*G6.w);
    float fl=G3.z<0.5?1.:(G3.z<1.5?(mod(cell.x+cell.y,2.)>0.5?-1.:1.):(h2<0.5?-1.:1.));
    l.x*=fl;
    float a=wv*G6.y+G1.z*(G3.y<0.5?1.:(G3.y<1.5?(mod(cell.x+cell.y,2.)>0.5?-1.:1.):(h1*2.-1.)));
    float ca=cos(a), sa=sin(a); l=vec2(ca*l.x-sa*l.y, sa*l.x+ca*l.y);
    vec2 uv=centre+l/uRes;
    vec3 c=(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)?bg(uv,orig):texture(t0,uv).rgb;
    o=vec4(mix(orig,c,G2.w),1.);
  }`;
  // [gallery] Slices: the Grid's second style. A few rows of uneven height, each cut into vertical slices of its own,
  // fine at the sides and wide in the middle. Each slice shows a crisp piece of the picture, nudged and squeezed
  // (more toward the sides), so the picture stutters and repeats. Smear, blur, see-through and lines are extras.
  const FS_SLICES = '#version 300 es\nprecision highp float;\nuniform sampler2D t0; uniform vec2 uRes;\n' +
    'uniform vec4 S0;   // slices across, width variety, seed, share affected\n' +
    'uniform vec4 S1;   // rows, row variety, finer at the sides, drift\n' +
    'uniform vec4 S2;   // shift sideways, shift up/down, squeeze, squeeze spread\n' +
    'uniform vec4 S3;   // smear, smear way (0 sideways, 1 up/down, 2 mixed), blur, lines\n' +
    'uniform vec4 S4;   // opacity, soft edges, blocks, clock\n' +
    'uniform vec4 S5;   // mix, unfold, in and out (0 unfold, 1 grow, 2 whole), envelope\n' +
    'uniform vec4 S6;   // slide (how far it has run), slide way (0 each its own, 1 rows take turns, 2 all together), travel (how far the cuts have run, picture widths)\nout vec4 o;\n' + HB +
    'vec2 mir(vec2 q){ return 1.-abs(1.-mod(q,2.)); }\n' +
    'vec3 tx(vec2 t){ vec2 q=mir(t); return texture(t0,vec2(q.x,1.-q.y)).rgb; }\n' +       // t: 0..1 from the top left
    'float edg(float i, float n, float j, float sd){ return i+((i>0.5&&i<n-0.5)?(hb(vec2(i,sd))-0.5)*j:0.); }\n' +
    // which uneven cell of n a coordinate x (0..n) falls in: index, low and high edges
    'vec3 locate(float x, float n, float j, float sd){ float i=clamp(floor(x),0.,n-1.); float a=edg(i,n,j,sd), b=edg(i+1.,n,j,sd);\n' +
    '  if(x<a&&i>0.){ b=a; i-=1.; a=edg(i,n,j,sd); } else if(x>b&&i<n-1.){ a=b; i+=1.; b=edg(i+1.,n,j,sd); } return vec3(i,a,b); }\n' +
    'float wp(float t, float p){ float s=t*2.-1.; return 0.5+0.5*sign(s)*pow(abs(s),p); }\n' +           // wide in the middle, fine at the sides
    'float iwp(float v, float p){ float s=v*2.-1.; return 0.5+0.5*sign(s)*pow(abs(s),1./p); }\n' +
    'vec4 piece(vec2 t, vec2 id, vec2 lo, vec2 hi){\n' +
    '  float h1=hb(id+S0.z), h2=hb(id*1.7+S0.z+3.1), h3=hb(id*2.3+S0.z+7.7), h4=hb(id*3.1+S0.z+11.3);\n' +
    '  vec2 sz=hi-lo, c=(lo+hi)*0.5, f=(t-lo)/sz;\n' +
    // [gallery] in and out, slice by slice. Unfold: each slice grows out of the clean picture at its own moment. Grow: from the middle outward
    '  float u=1.; if(S5.z<0.5) u=smoothstep(0.,1.,clamp(S5.w*1.7-hb(id+S0.z+31.)*0.7,0.,1.));\n' +
    '  else if(S5.z<1.5){ float d=max(abs(c.x*2.-1.),abs(c.y*2.-1.)*0.6); u=smoothstep(d,d+0.2,S5.w*1.25); }\n' +
    '  if(u<0.001) return vec4(0.);\n' +
    '  float side=abs(c.x*2.-1.);\n' +
    '  bool sw=S3.y<0.5||(S3.y>1.5&&h3<0.6);\n' +
    // smear: a pixel stretch. One line of the slice is held and repeated to the slice's edge (hard streaks), the rest stays sharp
    '  vec2 ts=t; float sm=S3.x*u;\n' +
    '  if(sm>0.001&&hb(id+S0.z+21.)<0.25+0.75*sm){\n' +
    '    float l0=sw?lo.x:lo.y, l1=sw?hi.x:hi.y, tt=sw?t.x:t.y;\n' +
    '    float len=(l1-l0)*min(1.,sm*(0.35+0.9*hb(id+S0.z+23.)));\n' +
    '    bool fwd=hb(id+S0.z+25.)<0.5;\n' +
    '    float s0=fwd?l1-len:l0+len;\n' +
    '    if(fwd?tt>s0:tt<s0){ s0=(floor(s0*(sw?uRes.x:uRes.y))+0.5)/(sw?uRes.x:uRes.y); if(sw) ts.x=s0; else ts.y=s0; }\n' +
    '  }\n' +
    '  float z=exp2(S2.z*2.*u*mix(1.,2.*side,S2.w)*(0.7+0.6*h3));      // squeeze: the slice holds more (or less) of the picture\n' +
    '  vec2 q=vec2(c.x+(ts.x-c.x)*z, ts.y);\n' +
    '  q+=vec2((h1-0.5)*2.*S2.x, (h2-0.5)*2.*S2.y)*u;\n' +
    '  q+=vec2(S2.x, S2.y*0.5)*S1.w*u*sin(S4.w*(0.4+h3)+h4*6.283);\n' +
    '  float sv=S6.y<0.5?(hb(id+S0.z+41.)-0.5)*2.:S6.y<1.5?(mod(id.y,2.)<0.5?1.:-1.)*(0.7+0.3*h4):1.;\n' +   // slide: the piece runs sideways through the picture
    '  q.x+=S6.x*sv*u;\n' +
    '  vec3 col;\n' +
    '  if(S3.z>0.001){ vec2 bl=(sw?vec2(0.,sz.y):vec2(sz.x,0.))*S3.z*u*0.15; col=vec3(0.); for(int i=0;i<7;i++) col+=tx(q+bl*(float(i)/6.-0.5)); col/=7.; }\n' +
    '  else col=tx(q);\n' +
    '  vec2 e=min(f,1.-f)*sz*uRes; float soft=S4.y*min(sz.x*uRes.x,sz.y*uRes.y)*0.5;\n' +
    '  float al=S4.x*mix(1.,mix(0.55,1.,h2),step(S4.x,0.999))*(soft>0.5?smoothstep(0.,soft,min(e.x,e.y)):1.);\n' +
    '  return vec4(col,al);\n' +
    '}\n' +
    'void main(){\n' +
    '  vec2 px=gl_FragCoord.xy/uRes, t=vec2(px.x,1.-px.y); vec3 orig=texture(t0,px).rgb, col=orig;\n' +
    '  float R=max(S1.x,1.); vec3 rw=locate(t.y*R,R,S1.y*0.45,S0.z+17.);   // the row\n' +
    '  float r=rw.x, y0=rw.y/R, y1=rw.z/R;\n' +
    '  float n=max(S0.x,1.), P=1.+2.5*S1.z, ph=(hb(vec2(r,5.)+S0.z)-0.5)*0.9*step(1.5,R);\n' +
    '  float gx=wp(t.x,P)*n+ph;\n' +
    // [gallery] Travel: the cut lines run sideways, each row its own speed and way, round and round (the picture stays put)
    '  float tv=S6.z*n*(hb(vec2(r,61.)+S0.z)-0.5)*2.; float gw=mod(gx-tv,n+1.), gd=gx-gw;\n' +
    '  vec3 sl=locate(gw,n+1.,S0.y*0.45,S0.z+r*13.);\n' +   // each row its own slices
    '  float c=sl.x, a=sl.y+gd, b=sl.z+gd;\n' +
    '  float k=1.; if(hb(vec2(c,r)+S0.z+2.)<S0.y*0.5) k=2.+floor(hb(vec2(c,r)+S0.z+3.)*3.);   // some slices split into slivers\n' +
    '  float sub=clamp(floor((gx-a)/(b-a)*k),0.,k-1.); float a2=a+(b-a)*sub/k, b2=a+(b-a)*(sub+1.)/k;\n' +
    '  float x0=iwp(clamp((a2-ph)/n,0.,1.),P), x1=iwp(clamp((b2-ph)/n,0.,1.),P);\n' +
    '  vec2 id=vec2(c*8.+sub,r);\n' +
    '  if(x1>x0&&hb(id*0.71+S0.z+5.)<S0.w){ vec4 p=piece(t,id,vec2(x0,y0),vec2(x1,y1)); col=mix(col,p.rgb,p.a); }\n' +
    '  for(int bk=0;bk<8;bk++){ if(float(bk)>=S4.z) break;     // loose blocks on top\n' +
    '    vec2 q=vec2(float(bk)*7.31,9.2)+S0.z; vec2 cc=vec2(hb(q),hb(q+1.3)), sz=vec2(0.08+0.32*hb(q+2.1),0.06+0.3*hb(q+3.7));\n' +
    '    vec2 lo2=cc-sz*0.5, hi2=cc+sz*0.5;\n' +
    '    if(all(greaterThan(t,lo2))&&all(lessThan(t,hi2))){ vec4 p=piece(t,vec2(40.+float(bk),7.),lo2,hi2); col=mix(col,p.rgb,p.a); }\n' +
    '  }\n' +
    '  float ln=hb(vec2(floor(gl_FragCoord.y),S0.z))-0.5;   // fine streak lines, row by row\n' +
    '  col*=1.+ln*S3.w*0.35*S5.w;\n' +
    '  o=vec4(mix(orig,col,S5.x),1.);\n' +
    '}';
  const FS_MZ = `#version 300 es
  precision highp float;
  uniform sampler2D uTex; uniform vec2 uRes;
  uniform float uGX[49]; uniform float uGY[49];   // the grid's column and row edges, 0-1
  uniform vec4 uA;   // columns, rows, seed, follows the picture
  uniform vec4 uM;   // mosaic on, coverage, share of cells that subdivide, depth
  uniform vec4 uM2;  // splits up to, direction (0 mixed, 1 upright strips, 2 flat strips), outlines, brightness
  uniform vec4 uP;   // panels, negative strength, dim the rest, grid lines
  uniform vec4 uPan[24];
  uniform vec4 uN;   // segments, line width px, opacity, style (0 solid, 1 dashed, 2 dotted)
  uniform vec4 uSeg[40];
  uniform vec4 uNd[24];
  uniform vec4 uN2;  // nodes
  uniform vec3 uTc; uniform vec3 uIce;
  uniform vec4 uF[3];   // [gallery] the glitch frame as drawn: centre, half size; shape, turn, arm width; bars, gap, flat
  uniform vec4 uW;      // [gallery] where: mosaic, panels (0 everywhere, 1 in the frame, 2 outside)
    uniform vec4 uO, uO2, uO3;   // [gallery] outlines: on, age, draw, stagger (beats); after (0 erase, 1 hold, 2 fade), hold, out, width px; opacity
  out vec4 o;
  float h1(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
  // the mean of the picture over a rectangle (uv), from the picture's own smaller copies
  vec3 avg(vec2 a,vec2 b){
    vec2 sz=(b-a)*uRes; float lod=max(0.,log2(sqrt(max(sz.x*sz.y,1.))/3.));
    vec3 c=vec3(0.);
    for(int y=0;y<3;y++) for(int x=0;x<3;x++) c+=textureLod(uTex,mix(a,b,(vec2(float(x),float(y))+0.5)/3.),lod).rgb;
    return c/9.;
  }
  float lumOf(vec2 a,vec2 b){ vec2 sz=(b-a)*uRes; return dot(textureLod(uTex,(a+b)*0.5,max(0.,log2(max(sz.x,sz.y)))).rgb,vec3(0.3,0.6,0.1)); }
  float edgePx(vec2 uv,vec2 a,vec2 b){ vec2 d=min(uv-a,b-uv)*uRes; return min(d.x,d.y); }
  float sdB(vec2 p, vec2 b){ vec2 q=abs(p)-b; return length(max(q,vec2(0.)))+min(max(q.x,q.y),0.); }
  // [gallery] the frame's shape, as a distance in pixels (< 0 inside). uF[1]: shape (0 rectangle, 1 circle, 2 pill across, 3 pill upright, 4 cross), turn, cross arm width, only the slices
  // uF[2]: rectangle split into bars, gap, bars lying flat, -
  float frameSd(vec2 iuv, vec2 ctr, vec2 hs){
  vec2 PX=vec2(uRes.x,uRes.y), p=(iuv-ctr)*PX, b=hs*PX; float sh=uF[1].x;
  if(sh<0.5){
    float n=max(floor(uF[2].x+0.5),1.); if(n<1.5) return sdB(p,b);
    bool up=uF[2].z<0.5; float L=up?b.x:b.y, f=((up?p.x:p.y)+L)/(2.*L);
    float w=1./(n+(n-1.)*uF[2].y), per=w*(1.+uF[2].y), i=clamp(floor(f/per),0.,n-1.), d=1e9;
    for(int k=0;k<2;k++){ float j=min(i+float(k),n-1.), cc=(-1.+(j*per+w*0.5)*2.)*L; if(mod(floor(uF[2].w/exp2(j)),2.)>0.5) continue; d=min(d,up?sdB(p-vec2(cc,0.),vec2(w*L,b.y)):sdB(p-vec2(0.,cc),vec2(b.x,w*L))); }
    return d;
  }
  if(sh<1.5) return length(p)-min(b.x,b.y);
  if(sh<2.5){ float r=min(b.x,b.y); return sdB(p,vec2(max(b.x,b.y)-r,0.))-r; }
  if(sh<3.5){ float r=min(b.x,b.y); return sdB(p,vec2(0.,max(b.x,b.y)-r))-r; }
  float a=uF[1].y, cs=cos(a), sn=sin(a); vec2 q=vec2(cs*p.x+sn*p.y,-sn*p.x+cs*p.y); float t=uF[1].z*min(b.x,b.y);
  return min(sdB(q,vec2(b.x,t)),sdB(q,vec2(t,b.y)));
  }
  bool inFrame(vec2 uv){ return uF[0].z>0.&&uF[0].w>0.&&frameSd(uv,uF[0].xy,uF[0].zw)<0.; }
  bool inR(vec2 p, vec4 r){ return p.x>=r.x&&p.y>=r.y&&p.x<r.z&&p.y<r.w; }
    float whereOk(float m, bool fin){ return m<0.5?1.:((m<1.5)==fin?1.:0.); }
  void main(){
    vec2 uv=gl_FragCoord.xy/uRes, px=gl_FragCoord.xy;
    vec3 col=texture(uTex,uv).rgb;
    int C=int(uA.x+0.5), R=int(uA.y+0.5), ci=0, rj=0;
    for(int i=1;i<48;i++){ if(i>=C) break; if(uv.x>=uGX[i]) ci=i; }
    for(int j=1;j<48;j++){ if(j>=R) break; if(uv.y>=uGY[j]) rj=j; }
    vec2 a=vec2(uGX[ci],uGY[rj]), b=vec2(uGX[ci+1],uGY[rj+1]);
    float gridLine=1.-smoothstep(0.4,1.3,edgePx(uv,a,b));
    bool fin=inFrame(uv);
    if(uM.x>0.5&&whereOk(uW.x,fin)>0.5){
      float id=float(ci)*57.+float(rj)*131.+1.;
      float l0=lumOf(a,b), w0=mix(1.,2.*smoothstep(0.02,0.3,l0),uA.w);
      if(uM.y>0.995||h1(vec3(id,91.,uA.z))<uM.y*w0){
        vec2 ca=a, cb=b; float sub=0.; int D=int(uM.w+0.5);
        for(int l=0;l<4;l++){
          if(l>=D) break;
          float lm=lumOf(ca,cb);
          float pr=uM.z*mix(1.,2.*smoothstep(0.02,0.3,lm),uA.w)*(l==0?1.:0.75);
          if(h1(vec3(id,float(l),uA.z))>=pr) break;
          vec2 sz=(cb-ca)*uRes;
          bool up=uM2.y<0.5?h1(vec3(id,float(l)+7.,uA.z))<0.5:uM2.y<1.5;        // upright strips: split along x
          float n=floor(2.+h1(vec3(id,float(l)+13.,uA.z))*max(uM2.x-1.,0.)+0.0001);
          float len=up?sz.x:sz.y;
          n=min(n,floor(len/1.5)); if(n<2.) break;
          if(up){ float t=(uv.x-ca.x)/(cb.x-ca.x), k=min(floor(t*n),n-1.), x0=ca.x, x1=cb.x; ca.x=mix(x0,x1,k/n); cb.x=mix(x0,x1,(k+1.)/n); id=id*1.7+k+float(l)*19.3+2.; }
          else  { float t=(uv.y-ca.y)/(cb.y-ca.y), k=min(floor(t*n),n-1.), y0=ca.y, y1=cb.y; ca.y=mix(y0,y1,k/n); cb.y=mix(y0,y1,(k+1.)/n); id=id*1.3+k+float(l)*23.7+5.; }
          sub+=1.;
        }
        if(uO.x>0.5){                                                  // [gallery] Outlines: the cell's edge, drawn round from a corner
            vec2 q=(uv-ca)*uRes, S=max((cb-ca)*uRes,vec2(1.)); float dl=q.x, dr=S.x-q.x, db=q.y, dt=S.y-q.y, e=min(min(dl,dr),min(db,dt));
            float aa=1.-smoothstep(uO2.w*0.5,uO2.w*0.5+1.,e);
            if(aa>0.){
              float Pm=2.*(S.x+S.y), sp=e==db?q.x:e==dr?S.x+q.y:e==dt?S.x+S.y+(S.x-q.x):2.*S.x+S.y+(S.y-q.y);
              float u=fract(sp/Pm+h1(vec3(id,5.,uA.z))); if(h1(vec3(id,6.,uA.z))<0.5) u=1.-u;
              float t0=uO.y-uO.w*h1(vec3(id,8.,uA.z)), k=clamp(t0/max(uO.z,1e-3),0.,1.), g=clamp((t0-uO.z-uO2.y)/max(uO2.z,1e-3),0.,1.);
              aa*=step(u,k)*(uO2.x<0.5?step(g,u)*step(g,0.999):uO2.x>1.5?1.-g:1.);
              col=mix(col,uTc,aa*uO3.x);
            }
          } else {
          vec3 mc=avg(ca,cb)*uM2.w;
        float ol=1.-smoothstep(0.3,1.1,edgePx(uv,ca,cb));
        float show=sub>0.5?1.:step(h1(vec3(id,3.,uA.z)),0.3);
        mc+=(0.07+0.8*mc)*ol*show*uM2.z*1.6;
        col=mc; }
      }
    }
    col+=vec3(0.22)*gridLine*uP.w;
    int np=int(uP.x+0.5);
    if(np>0&&whereOk(uW.y,fin)>0.5){
      float inP=0.;
      for(int k=0;k<24;k++){ if(k>=np) break; vec4 r=uPan[k]; if(inR(uv,r)||(uW.z>0.5&&(inR(uv+vec2(1.,0.),r)||inR(uv+vec2(0.,1.),r)))) inP=1.; }
      vec3 neg=(1.-clamp(col,0.,1.))*mix(vec3(1.),uIce,0.3);
      col=inP>0.5?mix(col,neg,uP.y):col*(1.-uP.z);
    }
    int ns=int(uN.x+0.5); float ln=0.;
    for(int s=0;s<40;s++){
      if(s>=ns) break;
      vec4 sg=uSeg[s]; vec2 pa=px-sg.xy, ba=sg.zw-sg.xy; float L=max(length(ba),0.001), t=clamp(dot(pa,ba)/(L*L),0.,1.), d=length(pa-ba*t);
      float aa=1.-smoothstep(uN.y*0.5,uN.y*0.5+1.,d);
      if(uN.w>1.5) aa*=step(fract(t*L/(uN.y*5.+3.)),0.35); else if(uN.w>0.5) aa*=step(fract(t*L/(uN.y*10.+6.)),0.55);
      ln=max(ln,aa);
    }
    int nn=int(uN2.x+0.5);
    for(int k=0;k<24;k++){ if(k>=nn) break; vec2 q=abs(px-uNd[k].xy); ln=max(ln,1.-smoothstep(uNd[k].z,uNd[k].z+1.,max(q.x,q.y))); }
    col=mix(col,uTc,ln*uN.z);
    o=vec4(col,1.);
  }`;
  const FS_COPY = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex; uniform vec2 uRes; out vec4 o;\nvoid main(){ o=texture(uTex,gl_FragCoord.xy/uRes); }';

  /* ------------------------------------------------ playing: pads, keys, takes */
  let panel = null, P = {}, isPaused = () => false;
  // [gallery] the effect chain: the order the layer's effects are drawn in (gx_chain), and which drew this frame
  let CHAIN = false;
  const CHAIN_DEF = ['mosh', 'grid', 'glitch'];
  const CHAIN_NAMES = { mosh: 'Datamosh', grid: 'Grid', glitch: 'Glitch' };
  const LIVE = { mosh: false, grid: false, glitch: false };

  // a cut's randomness comes from its own seed, so a take can bring the same cut back in a render
  let rngState = 1;
  const rng = () => { rngState = (rngState + 0x6D2B79F5) >>> 0; let t = rngState; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const FEATS = [['cut', 'Cut'], ['slices', 'Slices'], ['bars', 'Bars'], ['smear', 'Smear'], ['split', 'Colour split'], ['warp', 'Warp'], ['neg', 'Negative'], ['mosh', 'Datamosh']];
  const G = {
    presses: {},            // key -> { feat, t, held }
    until: 0,               // a tap or a kick keeps cutting until then
    feat: null,             // the look the latest press features
    replayCuts: [], replay: null,
    now() { return performance.now(); },
    active() { return Object.keys(G.presses).some((k) => G.presses[k].feat !== 'mosh') || G.now() < G.until; },   // a held Datamosh pad only moshes
    replaying() {           // rendering a take that has cuts in it: the cuts come from the take
      if (G.replay == null) { const ev = RND && RND.rendering && RND.take; G.replay = !!(ev && ev.some((e) => e[1] === 'a' && e[2] === 'gl:cut')); }
      return G.replay;
    },
    takeCut() { return G.replayCuts.length ? G.replayCuts.shift() : false; },
    seedCut(want) {
      const seed = want && want.seed ? want.seed : (Math.floor(Math.random() * 4294967295) >>> 0) || 1;
      const feat = want && want.seed ? want.feat || null : G.feat;
      rngState = seed; G.cutFeat = feat;
      if (RND && RND.recording && !(want && want.seed)) RND.note('gl:cut', { seed, feat });
    },
    feature(PI) {           // a pad's look, guaranteed in this cut (the rest is the cut's own roll)
      const f = G.cutFeat; if (!f || f === 'cut' || f === 'neg' || f === 'mosh') return PI;
      const Q = Object.create(PI);
      if (f === 'slices') Q.gx_glsplit = 1;
      if (f === 'bars') { Q.gx_glstretch = 1; Q.gx_glwbars = Math.max(PI.gx_glwbars, 0.6); }
      if (f === 'smear') Q.gx_glsmear = 1;
      if (f === 'split') Q.gx_glcsplit = 1;
      if (f === 'warp') Q.gx_glwarp = 1;
      return Q;
    },
    after(c) { if (G.cutFeat === 'neg' && c.in !== 2 && c.out !== 2) { if (rng() < 0.5) c.in = 2; else c.out = 2; } return c; },
    cutMade() {
      try { panel.trigger('gx-hit'); } catch (e) {}
      if (P.gx_dmon === 'on' && P.gx_dmwhen === 'cut') dmTrigger();
    },
  };
  function press(key, feat, by) {
    if (G.presses[key]) return;
    G.presses[key] = { feat, t: G.now() };
    if (by === 'hand' && RND) RND.note('gx:down', { key, feat });
    if (feat === 'mosh') { dmTrigger(true); return; }
    G.feat = feat; Glitch.fire();
  }
  function lift(key, by) {
    const p = G.presses[key]; if (!p) return;
    delete G.presses[key];
    if (by === 'hand' && RND) RND.note('gx:up', { key });
    if (p.feat === 'mosh') DM.release = true;                    // [gallery] let go: the mosh runs out (a tap too: it was held from the press, so it never ended)
    else if (G.now() - p.t < 220) G.until = Math.max(G.until, G.now() + Math.max(0.05, +P.gx_tap || 0.5) * 1000);   // a tap: a burst of "A tap lasts"
    if (!Object.keys(G.presses).length && G.now() >= G.until) G.feat = null;
  }
  if (RND) {
    RND.action('gx:down', (p, a) => { if (a) press(a.key, a.feat, 'replay'); });
    RND.action('gx:up', (p, a) => { if (a) lift(a.key, 'replay'); });
    RND.action('gl:cut', (p, a) => { if (a) G.replayCuts.push(a); });
    RND.action('gl:mosh', (p, a) => { if (a) dmStart(a.epoch, a.held); });
    RND.action('gx:first:cut', () => { G.feat = 'cut'; G.until = G.now() + Math.max(0.05, +P.gx_tap || 0.5) * 1000; Glitch.fire(); }, 'Glitch cut');
    RND.action('gx:first:mosh', () => dmTrigger(true), 'Datamosh');
  }

  /* ------------------------------------------------ from Spectrogram: the cut engine */
  const Glitch = (() => {
    const S = { burst: 0, lastStep: -9, restOn: false, idx: null, t: 0, cut: null, force: false, lastFlash: -9, clock: 0, u: new Float32Array(132), b0: null, beats: 0, I: 1, jump: false };
    /* BUILD: intensity 0..1 unlocks the layers in stages, so a set can start with just the frame and climb to everything.
       Each layer opens at its threshold at about a third of its chance and reaches its full chance at the peak. */
    const STAGES = [[0, 'Frame'], [0.15, 'Negative and blue'], [0.3, 'Slices'], [0.45, 'Bars'], [0.6, 'Smear and split'], [0.75, 'Warp and rainbow'], [0.85, 'White']];
    const gate = (I, t) => (I < t - 1e-4 ? 0 : Math.min(1, 0.35 + 0.65 * (I - t) / Math.max(1 - t, 0.01)));
    function intensity(P, beats) {
      if (P.gx_glbuild === 'full') return 1;
      if (P.gx_glbuild === 'manual') return P.gx_glint;
      const len = Math.max(1, P.gx_glbuildlen) * 4;
      if (S.b0 == null) S.b0 = beats;
      if (S.jump) { S.b0 = beats - len * (P.gx_glbuildshape === 'drop' ? 0.999 : 1); S.jump = false; }
      const ph = Math.max(0, (beats - S.b0) / len);
      let f;
      if (P.gx_glbuildshape === 'wave') { const t = (ph * 0.5 - Math.floor(ph * 0.5)) * 2; f = t < 1 ? t : 2 - t; }   // up over the length, down over the next
      else if (P.gx_glbuildshape === 'hold') f = Math.min(ph, 1);
      else f = ph - Math.floor(ph);                                  // rise, then drop back to the frame
      if (P.gx_glbuildsteps === 'steps') f = Math.min(1, Math.floor(f * 6 + 1e-6) / 5);
      return f;
    }
    function scaled(P, I) {                                          // the panel's chances, gated by the intensity
      if (I >= 0.9999) return P;
      const Q = Object.create(P), g = (t) => gate(I, t);
      Q.gx_glwneg = P.gx_glwneg * g(0.15); Q.gx_glwblue = P.gx_glwblue * g(0.15);
      Q.gx_glwheld = P.gx_glwheld * g(0.3); Q.gx_glsplit = P.gx_glsplit * g(0.3); Q.gx_glshift = P.gx_glshift * g(0.3); Q.gx_glhlines = P.gx_glhlines * g(0.3);
      Q.gx_glwbars = P.gx_glwbars * g(0.45); Q.gx_glstretch = P.gx_glstretch * g(0.45);
      Q.gx_glcsplit = P.gx_glcsplit * g(0.6); Q.gx_glsmear = P.gx_glsmear * g(0.6); Q.gx_glhsl = P.gx_glhsl * g(0.6);
      Q.gx_glwarp = P.gx_glwarpbuild === 'build' ? P.gx_glwarp * g(0.75) : P.gx_glwarp; Q.gx_glrb = P.gx_glrbbuild === 'build' ? P.gx_glrb * g(0.75) : P.gx_glrb; Q.gx_glblocks = P.gx_glblocks * g(0.75);
      Q.gx_glwwhite = P.gx_glwwhite * g(0.85);
      return Q;
    }
    const R = () => rng();                                          // [gallery] each cut's own seeded randomness
    const pick = (ws) => { let s = 0; ws.forEach((w) => { s += Math.max(0, w[1]); }); if (s <= 0) return ws[0][0]; let r = R() * s; for (const w of ws) { r -= Math.max(0, w[1]); if (r <= 0) return w[0]; } return ws[ws.length - 1][0]; };
    const lit = (m) => m === 2 || m === 5;                          // treatments that light a field: negative, white
    const bright = (c) => !!c && (lit(c.out) || (lit(c.in) && c.hw * c.hh * 4 > 0.3));
    const BREAK = [['gx_glwarpamt', 1.5], ['gx_glwarpwob', 2], ['gx_glwarpbend', 1.5], ['gx_glsmearpx', 200], ['gx_glghostd', 320], ['gx_glcsplitpx', 60],
        ['gx_glhslpx', 600], ['gx_glrbamt', 1.5], ['gx_gljit', 2], ['gx_gledge', 6], ['gx_glslices', 8], ['gx_glstip', 1.5], ['gx_glgrain', 2], ['gx_glbandw', 1], ['gx_glcolmax', 80]];   // [gallery] what Break turns up or down, and how far it may go
      let altN = 0, FSZ = [1920, 1080, 1];   // [gallery] the picture in device pixels and its pixel ratio, for sizes in px                                                  // [gallery] cuts so far: Alternate goes frame, outside, frame...
    function make(P) {
      altN++;
      const W = [[0, P.gx_glwsrc], [1, P.gx_glwcrush], [2, P.gx_glwneg], [3, P.gx_glwblue], [4, P.gx_glwblack], [5, P.gx_glwwhite], [6, P.gx_glwheld], [7, P.gx_glwbars]];
      const c = {}, j = P.gx_gljit;
      if (R() < P.gx_gloutline) { c.in = 4; c.out = 4; c.edge = 1.5; }   // everything black but the frame's own edge
      else { c.in = pick(W); c.out = pick(W); if (c.in === c.out && c.in !== 4) c.out = pick(W); c.edge = 0.35 + 0.65 * R(); }
      c.cx = P.gx_glx + (R() - 0.5) * 0.3 * j; c.cy = P.gx_gly + (R() - 0.5) * 0.08 * j;
      c.hw = P.gx_glw / 2 * (1 + (R() - 0.5) * 0.3 * j); c.hh = P.gx_glh / 2 * (1 + (R() - 0.5) * 0.12 * j);
      c.where = 0; c.b0 = [2, 2]; c.b1 = [2, 2];
      if (R() < P.gx_glstretch) {
        c.where = P.gx_glbandwhere === 'mix' ? pick([[1, 0.4], [3, 0.4], [2, 0.2]]) : ({ outside: 1, abovebelow: 3, all: 2 }[P.gx_glbandwhere] || 1);
        const bw = Math.min(1, (0.2 + 0.8 * R()) * P.gx_glbandw);
        if (R() < 0.45) { const a = Math.max(0, c.cx - c.hw * (0.1 + 0.8 * R())); c.b0 = [a, Math.min(1.01, a + bw * 1.4)]; }   // bands often start inside the frame and run out to its side
        else { const a = R() * (1 - bw); c.b0 = [a, a + bw]; }
        if (R() < 0.35) { const w2 = bw * (0.15 + 0.4 * R()), a = R() * (1 - w2); c.b1 = [a, a + w2]; }
      }
      c.row = 0.2 + 0.6 * R();
      if (R() < P.gx_glhlines) { const y0 = 0.08 + 0.35 * R(); c.lines = [0.7 + 0.6 * R(), y0, y0 + 0.15 + 0.25 * R(), 0.25 + 0.45 * R()]; } else c.lines = [0, 0, 0, 0];
      c.slices = []; c.smode = 0;
      if (R() < P.gx_glsplit) {                                         // torn slices, up to the panel's count, one kind per cut
        const n0 = 1 + Math.floor(R() * Math.max(1, P.gx_glslices)), n = P.gx_glslices < 0.5 ? 0 : n0;   // [gallery] up to 0: none
        c.smode = P.gx_glslicemode === 'mix' ? pick([[0, 0.4], [1, 0.35], [2, 0.25]]) : ({ through: 0, same: 1, elsewhere: 2 }[P.gx_glslicemode] || 0);
        const sw = Math.max(0.002, +P.gx_glslicew || 0.047), sv = P.gx_glslicevar == null ? 0.75 : +P.gx_glslicevar, sw1 = (r) => sw * (1 + (r - 0.5) * 2 * sv);   // [gallery] Slice width, Width variety
          const wSame = sw1(R()), crop = R() * (1 - wSame);
        for (let i = 0; i < n; i++) {
          const w = c.smode === 1 ? wSame : sw1(R()), r = R();
          // [gallery] Slices run: upright (as Spectrogram), lying flat (as thick in pixels, spread over the frame's height) or mixed
          const flat = P.gx_glslicedir === 'flat' || (P.gx_glslicedir === 'mix' && rng() < 0.5);
          if (!flat) { const a = c.cx - c.hw + r * Math.max(0, 2 * c.hw - w); c.slices.push([a, a + w, c.smode, c.smode === 1 ? crop : (R() - 0.5) * 0.5]); }
          else {
            const asp = Math.max(0.3, Math.min(3, (globalThis.innerWidth || 1) / (globalThis.innerHeight || 1))), wf = Math.min(w * asp, 2 * c.hh), a = c.cy - c.hh + r * Math.max(0, 2 * c.hh - wf);
            c.slices.push([a, a + wf, c.smode + 4, c.smode === 1 ? Math.min(crop, 1 - wf) : (R() - 0.5) * 0.5]);
          }
        }
      }
      c.shift = R() < P.gx_glshift ? [(R() - 0.5) * 0.14, (R() - 0.5) * 0.05] : [0, 0];
      c.blocks = R() < P.gx_glblocks ? 0.3 + 0.6 * R() : 0;
      // the Pixel sort glitches, each with its own chance per cut
      c.wmode = P.gx_glwarpshape === 'mix' ? pick([[0, 1], [1, 1], [2, 1]]) : ({ rows: 0, pinch: 1, wave: 2 }[P.gx_glwarpshape] || 0);
      c.warp = R() < P.gx_glwarp ? [P.gx_glwarpamt * (0.5 + 0.5 * R()), 0.3 + 0.45 * R(), 0.3 + 0.4 * R(), P.gx_glwarpwob, (R() - 0.5) * 2 * P.gx_glwarpbend, R() < 0.5 ? 1 : -1] : [0, 0.5, 0.5, 0, 0, 1];
      c.smear = R() < P.gx_glsmear ? [P.gx_glsmearpx * (0.4 + 0.6 * R()), P.gx_glghost, P.gx_glghostd * (0.5 + R())] : [0, 0, 0];
      c.csplit = R() < P.gx_glcsplit ? P.gx_glcsplitpx * (0.4 + 0.6 * R()) : 0;
      c.hsl = R() < P.gx_glhsl ? [0.15 + 0.45 * R(), P.gx_glhslh * (0.5 + R()), P.gx_glhslpx * (0.4 + 0.6 * R())] : [0, 8, 0];
      c.rb = R() < P.gx_glrb ? P.gx_glrbamt : 0;
      c.seed = R() * 97; c.grab = c.in === 6 || c.out === 6;
      // [gallery] Frame: its shape, what the inside shows, where the colour split lands (drawn last, so the draws above stay as they were)
      const SH = { rect: 0, circle: 1, pillx: 2, pilly: 3, cross: 4 };
      c.shape = P.gx_glshape === 'mix' ? pick([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]]) : (SH[P.gx_glshape] || 0);
        {                                                               // [gallery] each shape its own size, in pixels (Jitter's spread kept)
          const sz = (k, v) => (P[k] == null || isNaN(+P[k]) ? v : +P[k]), X = (v) => v * FSZ[2] / FSZ[0] / 2, Y = (v) => v * FSZ[2] / FSZ[1] / 2;
          const jx = c.hw / Math.max(1e-4, (P.gx_glw == null ? 0.7 : P.gx_glw) / 2), jy = c.hh / Math.max(1e-4, (P.gx_glh == null ? 0.67 : P.gx_glh) / 2);
          const n = Math.round(+P.gx_glbarsn || 1), bw = Math.max(1, sz('gx_glbarw', 80)), g = Math.max(0, sz('gx_glbargap', 60)), tot = n * bw + (n - 1) * g;
          let a = sz('gx_glrw', 960), b = sz('gx_glrh', 600); c.gapr = g / bw; c.armr = 0.34;
          if (c.shape === 0 && n > 1) { if (P.gx_glbarsdir === 'flat') b = tot; else a = tot; }
          else if (c.shape === 1) a = b = sz('gx_glcd', 560);
          else if (c.shape === 2) { a = sz('gx_glpl', 900); b = sz('gx_glpt', 240); }
          else if (c.shape === 3) { b = sz('gx_glpl', 900); a = sz('gx_glpt', 240); }
          else if (c.shape === 4) { a = b = sz('gx_glxs', 640); c.armr = Math.min(1, sz('gx_glxa', 200) / Math.max(1, a)); }
          c.hw = X(a) * jx; c.hh = Y(b) * jy;
        }
      c.turn = ((+P.gx_glturn || 0) + (R() - 0.5) * 90 * (+P.gx_glturnrnd || 0)) * Math.PI / 180;
      const IN = { as: 0, zoom: 1, whole: 2, mirror: 3, flip: 4, tile: 5, away: 6 };
      c.inside = P.gx_glinside === 'mix' ? pick([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1]]) : (IN[P.gx_glinside] || 0);
      c.away = [(R() - 0.5) * 0.7, (R() - 0.5) * 0.5];
      const OUT = { as: 0, zoom: 1, mirror: 2, flip: 3, tile: 4, away: 5 };   // [gallery] Outside shows
      c.outside = P.gx_gloutside === 'mix' ? pick([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1]]) : (OUT[P.gx_gloutside] || 0);
      c.oaway = [(R() - 0.5) * 0.7, (R() - 0.5) * 0.5];
      if (R() < (+P.gx_glnoframe || 0)) { c.hw = 0; c.hh = 0; c.edge = 0; c.slices = []; c.noframe = true; }   // [gallery] No frame
      const cw = P.gx_glcsplitwhere || 'both';
      c.cs = cw === 'inside' ? [1, 0] : cw === 'outside' ? [0, 1] : cw === 'swap' ? (altN % 2 ? [1, 0] : [0, 1]) : cw === 'alt' ? (R() < 0.5 ? [1, 0] : [0, 1]) : [1, 1];
      const WH = (k) => { const v = P[k] || 'all'; return v === 'inside' ? 1 : v === 'outside' ? 2 : v === 'swap' ? 2 - (altN % 2) : v === 'alt' ? (R() < 0.5 ? 1 : 2) : 0; };   // [gallery] Where
      c.wh = ['gx_glhslwhere', 'gx_glwarpwhere', 'gx_glblockswhere', 'gx_glstipwhere', 'gx_glgrainwhere', 'gx_glsmearwhere', 'gx_glrbwhere'].reduce((n, k, i) => n + WH(k) * Math.pow(3, i), 0);
      const MVF = { cut: 0, slide: 1, land: 2, fly: 3 };                // [gallery] how the frame gets to its place (drawn last: older cuts keep their draws)
      c.mvk = P.gx_glmove === 'mix' ? 1 + Math.floor(R() * 3) : (MVF[P.gx_glmove] || 0);
      c.mvs = Math.floor(R() * 4);
      return c;
    }
    // [gallery] the frame on its way: from the last frame shown (Slide), from bigger (Land) or from off the picture (Fly in), eased over Move time
    function frEase(k, ov) { if (ov <= 0) return 1 - Math.pow(1 - k, 3); const s = ov * 2.5, q = k - 1; return 1 + (s + 1) * q * q * q + s * q * q; }
    function frameAt(c, P) {
      const to = [c.cx, c.cy, c.hw, c.hh, c.turn || 0];
      const T = Math.max(0.02, +P.gx_glmovet || 0.3), k = (S.clock - (c.t0 || 0)) / T;
      if (!c.mvk || c.noframe || k >= 1) return to;
      const e = frEase(Math.max(0, k), +P.gx_glmoveover || 0);
      let f;
      if (c.mvk === 1) f = c.from && c.from[2] > 0 ? c.from : [c.cx, c.cy, 0, 0, to[4]];
      else if (c.mvk === 2) f = [c.cx, c.cy, c.hw * 1.9, c.hh * 1.9, to[4] + 0.35];
      else { const sd = c.mvs || 0; f = [sd === 0 ? -c.hw - 0.02 : sd === 1 ? 1 + c.hw + 0.02 : c.cx, sd === 2 ? -c.hh - 0.02 : sd === 3 ? 1 + c.hh + 0.02 : c.cy, c.hw, c.hh, to[4]]; }
      return to.map((v, i) => f[i] + (v - f[i]) * e);
    }
    function frame(P, rawDt, beats, w, h, PR, paused) {
        FSZ = [w || 1920, h || 1080, PR || 1];
        { const bk = P.gx_glbreak == null ? 1 : +P.gx_glbreak; if (bk !== 1) { const Q = Object.create(P); BREAK.forEach(([k, mx]) => { if (P[k] != null) Q[k] = Math.min(Math.max(mx, +P[k]), +P[k] * bk); }); P = Q; } }   // [gallery] Break
      P = gfxMask(P);
      S.fr = null;                                                      // [gallery] the frame as drawn this frame (Mosaic's Where reads it)
      if (P.gx_glon !== 'on' && !G.active()) { S.idx = null; return null; }   // [gallery] or while a pad, key or burst plays
      const dt = paused ? 0 : Math.min(rawDt, 0.25); S.clock += dt; S.beats = beats;
      const I = S.I = intensity(P, beats), PI = scaled(P, I);
      const calm = (1 - I) * P.gx_glcalm;                               // calm stretches of the build cut less often
      let idx;
      if (P.gx_glsync === 'kick') {                                       // ON KICK: each kick releases a burst of cuts at the rate
        const per = 1 / Math.min(Math.max(P.gx_glrate, 0.5), reduceMotion ? 1.5 : 60);
        if (S.burst > 0 && S.clock - S.lastStep >= per) { S.burst--; S.lastStep = S.clock; S.force = true; S.restOn = false; }
        if (S.burst <= 0 && P.gx_glkickrest === 'clean' && S.clock - S.lastStep >= per * (1 + P.gx_glkicktail * 8)) { S.restOn = true; }
        if (S.restOn) return null;                                     // between kicks: the clean picture
        idx = S.idx == null ? 0 : S.idx;
      }
      else if (P.gx_glsync === 'beat' && !reduceMotion) idx = Math.floor(beats / (Math.max(1 / 64, +P.gx_glevery) * Math.pow(2, Math.round(calm))));
      else { S.t += dt * Math.min(P.gx_glrate, reduceMotion ? 1.5 : 60) / Math.pow(2, calm); idx = Math.floor(S.t); }
      let grab = false;
      const step = idx !== S.idx; S.idx = idx;
      // [gallery] rendering a take: its cuts come from the take, seeds and all; otherwise each new cut is seeded (and recorded)
      const want = G.replaying() ? G.takeCut() : (P.gx_glfreeze !== 'on' && (S.force || !S.cut || (step && Math.random() >= P.gx_glhold)));
      if (want) {
        G.seedCut(want);
        let c = G.after(make(G.feature(PI)));
        if (P.gx_glsafe === 'on' || reduceMotion) {                     // at most three bright cuts a second
          const was = bright(S.cut);
          if (!was && bright(c) && S.clock - S.lastFlash < 0.34) {
            for (let k = 0; k < 6 && bright(c); k++) c = G.after(make(G.feature(PI)));
            if (bright(c)) { if (lit(c.out)) c.out = 4; if (lit(c.in)) c.in = 1; }
          }
          if (!was && bright(c)) S.lastFlash = S.clock;
        }
        S.cut = c; grab = c.grab; S.force = false; G.cutMade();
        c.t0 = S.clock; c.from = S.last ? S.last.slice(0, 5) : null;   // [gallery] where its move starts
      }
      if (!S.cut) return null;                                         // [gallery] nothing cut yet
      const c = S.cut, u = S.u, deep = hexRGB(P.gx_gldeep), blue = hexRGB(P.gx_glblue), ice = hexRGB(P.gx_glice), ec = hexRGB(P.gx_gledgecol);
      const safe = P.gx_glsafe === 'on' || reduceMotion;
      const FR = frameAt(c, P);                                         // [gallery] the frame where it is now
      u.fill(0);
      const AN = (() => {
          const a = Math.max(0, S.clock - (c.t0 || 0)), ph = (c.seed || 0) * 6.2832, wm = +P.gx_glwarpmove || 0, sm = +P.gx_glsmearmove || 0;
          const g = (k) => { const T = +P[k] || 0; if (!(T > 0) || reduceMotion) return 1; const q = Math.min(1, a / T); return 1 - Math.pow(1 - q, 3); };
          const gw = g('gx_glwarpin'), gs = g('gx_glsmearin');
          return { w: gw * (1 + 0.35 * wm * Math.sin(a * 5.1 + ph)), wy: wm * 0.12 * Math.sin(a * 2.3 + ph), wx: wm * 0.1 * Math.sin(a * 1.7 + ph * 1.7),
            s: gs * (1 + 0.5 * sm * Math.sin(a * 6.3 + ph)), g: gs, gd: gs * (1 + sm * a * 1.5), r: g('gx_glrbin') };
        })();
        u.set([FR[0], FR[1], FR[2], FR[3], c.in, c.out, (P.gx_gledgew < 0.05 ? 0 : P.gx_gledge * c.edge), Math.max(0.5, P.gx_gledgew * PR), P.gx_glamt, P.gx_glstip, c.blocks, P.gx_glgrain,
        c.b0[0], c.b0[1], c.row, c.where, Math.max(1, P.gx_glcolmin * PR), Math.max(P.gx_glcolmin + 1, P.gx_glcolmax) * PR, c.seed, P.gx_glbarbright,
        ...c.lines, w, h, P.gx_glbox * h, 0, c.shift[0], c.shift[1], c.slices.length, 0,
        deep[0], deep[1], deep[2], P.gx_glcrush, blue[0], blue[1], blue[2], P.gx_glneg, ice[0], ice[1], ice[2], S.clock,
        c.b1[0], c.b1[1], P.gx_glbartint, 0, ec[0], ec[1], ec[2], 1,
        P.gx_glflick, P.gx_glflickrate, P.gx_glstrobe, safe ? Math.min(P.gx_glstroberate, 3) : P.gx_glstroberate,
        c.warp[0] * AN.w, c.warp[1] + AN.wy, c.warp[2] + AN.wx, c.warp[3], c.warp[4], c.warp[5], c.smear[0] * PR * AN.s, c.smear[1] * AN.g,
        c.smear[2] * PR * AN.gd, c.csplit * PR, c.hsl[0], c.hsl[2] * PR, c.hsl[1] * PR, c.rb * AN.r, P.gx_glrbbands, P.gx_glrbdither, P.gx_glrbspeed, P.gx_glrbdark, P.gx_glrbon === 'inside' ? 1 : 0, c.wmode || 0]);
      const dX = FR[0] - c.cx, dY = FR[1] - c.cy;                       // [gallery] torn slices travel with the frame
      c.slices.forEach((sl, i) => u.set(dX || dY ? [sl[0] + (sl[2] >= 4 ? dY : dX), sl[1] + (sl[2] >= 4 ? dY : dX), sl[2], sl[3]] : sl, (19 + i) * 4));
      const cs = c.cs || [1, 1];                                        // [gallery] Frame: shape, bars, inside, colour split
      u.set([c.shape || 0, FR[4], c.armr == null ? 0.34 : c.armr, P.gx_glsliceonly === 'only' ? 1 : 0,
        (c.shape || 0) === 0 ? Math.round(+P.gx_glbarsn || 1) : 1, c.gapr == null ? +P.gx_glbarsgap || 0 : c.gapr, P.gx_glbarsdir === 'flat' ? 1 : 0, cs[0],
        c.inside || 0, +P.gx_glzoom || 2, ...(c.inside === 6 ? c.away : [0, 0]),
        cs[1], Math.round(+P.gx_gltiles || 3), c.wh || 0, Math.round(+P.gx_glouttiles || 3),
        c.outside || 0, +P.gx_gloutzoom || 2, ...(c.outside === 5 ? c.oaway : [0, 0])], 27 * 4);
        {                                                               // [gallery] bars blinking: which are off this step (one bit each)
          const bn = (c.shape || 0) === 0 ? Math.round(+P.gx_glbarsn || 1) : 1, amt = +P.gx_glbarblink || 0; let bm = 0;
          if (bn > 1 && amt > 0) {
            const st = Math.floor(beats / Math.max(0.0625, +P.gx_glbarblinkr || 1)), way = P.gx_glbarblinkway || 'rnd', sd = (c.seed || 1) % 997;
            for (let j = 0; j < bn; j++) {
              let off;
              if (way === 'chase') { const on = Math.max(1, Math.round((1 - amt) * bn)); off = ((j - st) % bn + bn) % bn >= on; }
              else if (way === 'alt') off = (j + st) % 2 === 1;
              else { const x = Math.sin(sd * 12.9898 + j * 78.233 + st * 37.719) * 43758.5453; off = x - Math.floor(x) < amt; }
              if (off) bm += 1 << j;
            }
            if (bm === (1 << bn) - 1) bm -= 1 << (((st % bn) + bn) % bn);   // never all of them off
          }
          c.bm = bm; u[128] = bm;
          u[129] = P.gx_glshowhow === 'fade' ? 0 : Math.max(1, (+P.gx_gldisspx || 6) * PR); u[130] = ((c.seed || 1) * 0.137 + Math.floor(beats * 4) * 0.611) % 97;   // [gallery] Show: blocks, a new scatter each sixteenth
        }
      S.fr = S.last = [...FR, c.shape || 0, c.armr == null ? 0.34 : c.armr, (c.shape || 0) === 0 ? Math.round(+P.gx_glbarsn || 1) : 1, c.gapr == null ? +P.gx_glbarsgap || 0 : c.gapr, P.gx_glbarsdir === 'flat' ? 1 : 0, c.bm || 0];
      return { u, grab };
    }
    return { frame, fire() { S.force = true; if (S.restOn) { S.restOn = false; S.lastStep = S.clock; } }, state: S,
      kick(P) { if (P.gx_glsync !== 'kick') return; S.burst = Math.max(1, Math.round(P.gx_glkickn)); S.lastStep = -9; },
      restart() { S.b0 = S.beats; S.force = true; }, peak() { S.jump = true; S.force = true; },
      label(P) { if (P.gx_glon !== 'on') return ''; let n = STAGES[0][1]; STAGES.forEach((s) => { if (S.I >= s[0] - 1e-4) n = s[1]; }); return ' · glitch ' + Math.round(S.I * 100) + '% ' + n; } };
  })();

  /* ------------------------------------------------ Datamosh (Spectrogram's timing) */
  const DM = { s: 1, active: false, t: 0, start: false, epoch: 0, kickN: 0, release: false, held: false };
  function dmStart(epoch, held) { DM.active = true; DM.t = 0; DM.start = true; DM.epoch = epoch; DM.held = !!held; DM.release = false; }
  function dmTrigger(byHand, sg) {
    if (!byHand && P.gx_dmon !== 'on') return;
    DM.s = sg == null ? 1 : sg;                                  // [gallery] as strong as the hit that started it
    if (G.replaying()) return;                                   // in a render of a take, moshes come from the take
    const epoch = Math.random() * 100, held = !!byHand && Object.keys(G.presses).some((k) => G.presses[k].feat === 'mosh');
    dmStart(epoch, held);
    if (RND && RND.recording) RND.note('gl:mosh', { epoch, held });
  }
  function dmKick(sg) { if (P.gx_dmon !== 'on' || P.gx_dmwhen !== 'kick') return; DM.kickN++; if (DM.kickN % Math.max(1, Math.round(P.gx_dmevery)) === 0) dmTrigger(false, sg); }
  function glitchKick(sg) {                                         // what a kick does: a burst of cuts, and maybe a mosh
    Glitch.kick(P);
    const per = 1 / Math.min(Math.max(+P.gx_glrate || 11, 0.5), 60);
    G.until = Math.max(G.until, G.now() + (Math.max(1, Math.round(+P.gx_glkickn || 3)) + 1 + (+P.gx_glkicktail || 0) * 8) * per * 1000);
    dmKick(sg);
    if (GRID) { GS.kAge = 0; GS.kS = sg == null ? 1 : sg; gridKick(); }
  }

  /* ------------------------------------------------ from Spectrogram: the grid repeater */
  let GRID = false;
  const GS = { kAge: 99, kS: 1 };                                         // the grid's clocks, and the age of the last kick
  const GR = { tg: null, seed: 3.7 };
  function gridReshuffle() { GR.seed = Math.random() * 97; }
  function gridKick() { if (P.gx_gron !== 'on') return; if (P.gx_grwhen === 'kick') { GR.kickN++; if (GR.kickN % Math.max(1, Math.round(P.gx_grevery)) === 0 && Math.random() < P.gx_grchance) gridIn(); } if (P.gx_grshuffle === 'on') gridReshuffle(); if (P.gx_grbmode === 'kick') gridBreathNew(); }
  GR.bk = 0; GR.bt = 0; GR.beatN = null; GR.env = 0; GR.age = 99; GR.hold = 0; GR.lastCut = null; GR.layBeat = null; GR.kickN = 0;
  function gridIn() {                                          // the grid comes in (or stays longer if it is already in)
    if (P.gx_gron !== 'on' || P.gx_grwhen === 'always') return;
    const live = GR.age < GR.hold + P.gx_grin;
    if (!live || P.gx_grreshuf === 'each') { if (!live && P.gx_grreshuf === 'each') gridReshuffle(); }
    const hold = P.gx_grhold * (1 + (Math.random() * 2 - 1) * P.gx_grholdvar);
    if (live) { GR.hold = Math.max(GR.hold, GR.age + hold); }
    else { GR.age = Math.min(GR.age, 0) ; GR.age = 0; GR.hold = P.gx_grin + hold; GR.from = GR.env; }
  }
  function gridBreathNew() { let t; do { t = Math.random() * 2 - 1; } while (Math.abs(t - GR.bt) < 0.35); GR.bt = t; }
  function gridTick(dt, beats) {
    if (P.gx_gron !== 'on') { GR.env = 0; return; }
    /* the envelope: in over In, held, out over Out */
    const w = P.gx_grwhen;
    if (w === 'glitch') { const c = Glitch.state.cut; if (c && c !== GR.lastCut && (P.gx_glon === 'on' || G.active()))   /* [gallery] or while pads play */ { if (Math.random() < P.gx_grchance) gridIn(); } GR.lastCut = c; }
    if (w === 'beat') { const n = Math.floor(beats / Math.max(1, P.gx_grevery)); if (GR.layBeat != null && n !== GR.layBeat && Math.random() < P.gx_grchance) gridIn(); GR.layBeat = n; } else GR.layBeat = null;
    if (w === 'random' && dt > 0 && Math.random() < 1 - Math.exp(-dt * P.gx_grrate)) gridIn();
    if (w === 'always') GR.env = 1;
    else {
      GR.age += dt;
      const tin = Math.max(0.001, P.gx_grin), tout = Math.max(0.001, P.gx_grout2);
      if (GR.age < tin) GR.env = (GR.from || 0) + (1 - (GR.from || 0)) * (GR.age / tin);
      else if (GR.age < GR.hold) GR.env = 1;
      else GR.env = Math.max(0, 1 - (GR.age - GR.hold) / tout);
    }
    if (P.gx_grbmode === 'beat') { const n = Math.floor(beats / Math.max(1, P.gx_grbevery)); if (GR.beatN != null && n !== GR.beatN) gridBreathNew(); GR.beatN = n; } else GR.beatN = null;
    if (P.gx_grbmode === 'free') GR.bk = Math.sin((GS.grBT || 0) * 6.2832);
    else GR.bk += (GR.bt - GR.bk) * (1 - Math.exp(-dt * 4 / Math.max(0.05, P.gx_grbglide)));
    if (P.gx_grbmode === 'off') { GR.bk = 0; GR.bt = 0; }
  }
  function gridClocks(dt) {                                       // as Spectrogram's, on a steady clock
    GS.kAge += dt;
    const eL = (GS.kAge < 0.03 ? GS.kAge / 0.03 : Math.exp(-(GS.kAge - 0.03) / 0.35)) * (GS.kS == null ? 1 : GS.kS);   // the kick surge, as strong as its hit
    GS.grT = (GS.grT || 0) + dt * P.gx_grspeed * (1 + P.gx_grkick * eL) * 3;
    GS.grWT = (GS.grWT || 0) + dt * P.gx_grwspeed * (P.gx_grwkick > 0 ? 1 + P.gx_grwkick * eL : 1);
    const sck = dt * P.gx_grscspeed * (1 + P.gx_grsckick * eL);
    if (P.gx_grscroll === 'rows' || P.gx_grscroll === 'both') GS.grSR = (GS.grSR || 0) + sck;
    if (P.gx_grscroll === 'cols' || P.gx_grscroll === 'both') GS.grSC = (GS.grSC || 0) + sck * 0.7;
    GS.grBT = (GS.grBT || 0) + dt * P.gx_grbrate;
    GS.grSW = (GS.grSW || 0) + dt * P.gx_grswspeed * (1 + P.gx_grswkick * eL);
    GS.slX = ((GS.slX || 0) + dt * (+P.gx_slslide || 0) * 0.4 * (1 + P.gx_grkick * eL)) % 1000;   // [gallery] Slices › Slide, picture widths a second at 100%
    GS.slT = (GS.slT || 0) + dt * (+P.gx_sltravel || 0) * 0.25 * (1 + P.gx_grkick * eL);   // [gallery] Slices › Travel, picture widths a second at 100% (the fastest row)
  }
  // [gallery] the chain's Grid (Always, or on lit steps) eases in over In and out over Out, as a hit does
  function gridHold(dt) {
    if (P.gx_grwhen !== 'hold') { GR.henv = 0; return; }
    const tin = Math.max(0.001, P.gx_grin), tout = Math.max(0.001, P.gx_grout2);
    GR.henv = GR.want ? Math.min(1, (GR.henv || 0) + dt / tin) : Math.max(0, (GR.henv || 0) - dt / tout);
    GR.env = Math.max(GR.env, GR.henv);
  }
  function gridPass(eg, src, out) {                        // [gallery] this layer's textures
    const gl = eg.gl, w = eg.w, h = eg.h;
    const bz = Math.pow(2, GR.bk * P.gx_grbamt);                   // breathing: the grid grows finer and coarser
    /* as a glitch layer, the envelope brings the grid in and out */
    const env = P.gx_grwhen === 'always' ? 1 : GR.env, tr = P.gx_grtrans;
    const ease = (x) => x * x * (3 - 2 * x);
    const e = tr === 'cut' ? (env > 0.5 ? 1 : 0) : ease(env);
    const u = tr === 'fade' || tr === 'cut' ? 1 : e;            // unfold: every pull, turn and squeeze grows from nothing, so it comes out of the clean picture
    const mixA = P.gx_gramt * (tr === 'fade' ? e : (tr === 'cut' ? e : 1));
    const gscale = tr === 'grow' ? Math.pow(Math.max(1, Math.round(P.gx_grcols) * bz), e - 1) : 1;   // grow: from one big cell to the full grid
    const across = Math.max(1, Math.round(P.gx_grcols) * bz * gscale);
    const down = P.gx_grrowsmode === 'square' ? Math.max(1, across * h / w / Math.max(0.1, P.gx_grcellar)) : Math.max(1, Math.round(P.gx_grrows) * bz * gscale);
    const pr2 = { p: eg.P.grid, u: eg.P.grid.u }; gl.useProgram(pr2.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb); gl.viewport(0, 0, w, h); gl.bindVertexArray(eg.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(pr2.u.t0, 0);
    gl.uniform2f(pr2.u.uRes, w, h);
    gl.uniform4f(pr2.u.G0, across, down, P.gx_grshx * u, P.gx_grshy * u);
    gl.uniform4f(pr2.u.G10, P.gx_grsqspread, 0, 0, 0);   // [gallery]
    gl.uniform4f(pr2.u.G1, P.gx_grsqueeze * u, P.gx_grcompy * u, P.gx_grrot * Math.PI / 180 * u, P.gx_grrand * u);
    gl.uniform4f(pr2.u.G2, GS.grT || 0, GR.seed, P.gx_grstagger, mixA);
    gl.uniform4f(pr2.u.G3, { black: 0, white: 1, wrap: 2, mirror: 3, orig: 4 }[P.gx_grout] || 0, { all: 0, checker: 1, random: 2 }[P.gx_grrotmode] || 0, u > 0.5 ? ({ none: 0, alt: 1, random: 2 }[P.gx_grflip] || 0) : 0, P.gx_grempty * u);
    gl.uniform4f(pr2.u.G5, { across: 0, down: 1, diag: 2, centre: 3, spiral: 4 }[P.gx_grwdir] || 0, P.gx_grwon === 'on' ? P.gx_grwlen : 0, GS.grWT || 0, { sine: 0, pulse: 1, steps: 2, saw: 3 }[P.gx_grwshape] || 0);
    gl.uniform4f(pr2.u.G6, P.gx_grwshift * u, P.gx_grwrot * Math.PI / 180 * u, P.gx_grwsq * u, P.gx_grwsize * u);
    const scOn = P.gx_grscroll;
    gl.uniform4f(pr2.u.G7, GS.grSR || 0, GS.grSC || 0, { same: 0, alt: 1, own: 2 }[P.gx_grscpat] || 0,
      (scOn === 'rows' || scOn === 'both' ? 1 : 0) + (scOn === 'cols' || scOn === 'both' ? 2 : 0) + (P.gx_grsccarry === 'on' ? 4 : 0));
    gl.uniform4f(pr2.u.G8, P.gx_grrowgrow, P.gx_grcolgrow, P.gx_grswell === 'rows' || P.gx_grswell === 'both' ? P.gx_grswamt : 0, P.gx_grswell === 'cols' || P.gx_grswell === 'both' ? P.gx_grswamt : 0);
    gl.uniform4f(pr2.u.G9, (GS.grSW || 0) * 6.2832, (GS.grSW || 0) * 6.2832 * 0.83 + 2.1, P.gx_grswn, P.gx_grwiden);
    gl.uniform4f(pr2.u.G4, P.gx_grrepeat * u, P.gx_grrshift * u, P.gx_grrscale * u, P.gx_grgap * u * (w / innerWidth));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return out;
  }
  function slicesPass(eg, src, out) {                             // [gallery] the Slices style, with the grid's Shows / In and out / Mix
    const gl = eg.gl, w = eg.w, h = eg.h, p = eg.P.slices;
    const env = P.gx_grwhen === 'always' ? 1 : GR.env, tr = P.gx_grtrans;
    const e = tr === 'cut' ? (env > 0.5 ? 1 : 0) : env * env * (3 - 2 * env);
    const u = tr === 'fade' || tr === 'cut' ? 1 : e;
    const mixA = P.gx_gramt * (tr === 'fade' || tr === 'cut' ? e : 1);
    gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb); gl.viewport(0, 0, w, h); gl.bindVertexArray(eg.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(p.u.t0, 0);
    gl.uniform2f(p.u.uRes, w, h);
    gl.uniform4f(p.u.S0, Math.round(P.gx_sln), P.gx_slvar, GR.seed, P.gx_slshare);
    gl.uniform4f(p.u.S1, Math.round(P.gx_slrows), P.gx_slrowvar, P.gx_slsides, P.gx_sldrift);
    gl.uniform4f(p.u.S2, P.gx_sldx, P.gx_sldy, P.gx_slsq, P.gx_slsqspread);
    gl.uniform4f(p.u.S3, P.gx_slsmear, { side: 0, up: 1, mixed: 2 }[P.gx_sldir] || 0, P.gx_slblur, 0);   // [gallery] Lines removed (2026-12-05)
    gl.uniform4f(p.u.S4, P.gx_slalpha, P.gx_slsoft, 0, GS.grT || 0);
    gl.uniform4f(p.u.S5, mixA, u, tr === 'grow' ? 1 : tr === 'unfold' ? 0 : 2, tr === 'fade' || tr === 'cut' ? 1 : e);
    gl.uniform4f(p.u.S6, GS.slX || 0, { own: 0, rows: 1, same: 2 }[P.gx_slslideway] || 0, GS.slT || 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return out;
  }

  /* ------------------------------------------------ the layer */
  let eng = null, failed = false, lastT = 0, holdLive = false;
  function findCanvas() {
    let best = null, area = 0;
    D.querySelectorAll('canvas').forEach((c) => {
      if (c.__gx || (c.closest && c.closest('.ctl-panel, .ctl-bar, .ctl-fab, .cfx-ui'))) return;
      const a = (c.width || 0) * (c.height || 0); if (a > area) { area = a; best = c; }
    });
    return best;
  }
  function engine() {
    const src = findCanvas(); if (!src) return null;
    const cv = D.createElement('canvas'); cv.__gx = true; cv.setAttribute('aria-hidden', 'true');
    const z = parseInt(getComputedStyle(src).zIndex, 10);
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;visibility:hidden;z-index:' + ((isNaN(z) ? 0 : z) + 1);
    src.after(cv);
    const gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, premultipliedAlpha: false });
    if (!gl) { cv.remove(); return null; }
    const prog = (fs, name) => {
      const p = gl.createProgram();
      [[gl.VERTEX_SHADER, VS_TRI], [gl.FRAGMENT_SHADER, fs]].forEach(([type, src2]) => {
        const sh = gl.createShader(type); gl.shaderSource(sh, src2); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('glitch shader ' + name + ': ' + gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
      });
      gl.linkProgram(p); p.u = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ''); p.u[nm] = gl.getUniformLocation(p, nm); }
      return p;
    };
    return { gl, cv, src, w: 0, h: 0, vao: gl.createVertexArray(),
      P: { grid: GRID ? prog(FS_GRID, 'grid') : null, slices: GRID ? prog(FS_SLICES, 'slices') : null, glitch: prog(FS_GLITCH, 'glitch'), mz: prog(FS_MZ, 'mz'), lum: prog(FS_LUMB, 'lum'), flow: prog(FS_FLOW, 'flow'), mosh: prog(FS_MOSH, 'mosh'), mix: prog(FS_MIXT, 'mix'), copy: prog(FS_COPY, 'copy'), over: prog(FS_HUD, 'hud'), tkb: prog(FS_TKB, 'tkb'), tkm: prog(FS_TKM, 'tkm'), lay: prog(FS_LAY, 'lay'), gwpre: prog(FS_GWPRE, 'gwpre'), gwdown: prog(FS_GWDOWN, 'gwdown'), gwup: prog(FS_GWUP, 'gwup'), gwmix: prog(FS_GWMIX, 'gwmix'), sd: prog(FS_SD, 'sd'), ps: prog(FS_PS, 'ps'), ggo: prog(FS_GGO, 'ggo'), gn: prog(FS_GN, 'gn'), pr: prog(FS_PR, 'pr'), sm: prog(FS_SM, 'sm'), ry: prog(FS_RY, 'ry') } };
  }
  // [gallery] the tracker's boxes laid into the picture (its canvas comes in premultiplied), so the layers after it glitch them too
  const FS_HUD = '#version 300 es\nprecision highp float;\nuniform sampler2D uA, uB;\nuniform vec2 uRes;\nout vec4 o;\nvoid main(){ vec2 p=gl_FragCoord.xy/uRes; vec4 b=texture(uB,p); o=vec4(texture(uA,p).rgb*(1.-b.a)+b.rgb,1.); }';
  // [gallery] Tracker › Outside the boxes: the picture blurred (and darkened) everywhere but the tracker's boxes
  const FS_TKB = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex;\nuniform vec2 uRes, uDir;\nout vec4 o;\nvoid main(){ vec2 p=gl_FragCoord.xy/uRes; vec3 c=vec3(0.); float s=0.; for(int i=-6;i<=6;i++){ float f=float(i)/6.; float w=exp(-2.*f*f); c+=w*texture(uTex,p+uDir*float(i)).rgb; s+=w; } o=vec4(c/s,1.); }';
  const FS_TKM = '#version 300 es\nprecision highp float;\nuniform sampler2D uA, uB;\nuniform vec2 uRes;\nuniform vec4 uBox[64];\nuniform int uN;\nuniform vec4 uK;\nout vec4 o;\nvoid main(){ vec2 p=gl_FragCoord.xy/uRes, y=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y); float m=0.; for(int k=0;k<64;k++){ if(k>=uN) break; vec4 b=uBox[k]; vec2 d=abs(y-b.xy)-b.zw; float sd=length(max(d,0.))+min(max(d.x,d.y),0.); m=max(m,1.-smoothstep(0.,uK.x,sd)); } vec3 sharp=texture(uA,p).rgb, soft=texture(uB,p).rgb; soft=uK.y<0.?soft*(1.+uK.y):soft+(1.-soft)*uK.y; o=vec4(mix(soft,sharp,m),1.); }';
  /* [gallery] Rainbow and Colour flip as layers of their own (2026-12-07): over the whole picture, on their own Plays, no cut needed.
     uA: look (0 rainbow, 1 crushed dark, 2 negative, 3 blue, 4 black, 5 white), amount, time, seed; uB: bands, dither, drift, into the darks;
     uC/uD/uE: the Colour group's deep / blue / ice (and crush, negative); uF.x: flip block size in px (0 = the whole picture at once) */
  const FS_LAY = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex;\nuniform vec2 uRes;\nuniform vec4 uA, uB, uC, uD, uE, uF;\nout vec4 o;\n' +
    'float hh(vec2 p){ vec3 p3=fract(vec3(p.x,p.y,p.x)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }\n' +
    'float lum(vec3 c){ return dot(c,vec3(0.2126,0.7152,0.0722)); }\n' +
    'vec3 hsv(float h){ return clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.); }\n' +
    'void main(){ vec2 uv=gl_FragCoord.xy/uRes, px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y); vec3 c=clamp(texture(uTex,uv).rgb,0.,1.); float l=lum(c), m=uA.x; vec3 r;\n' +
    '  if(m<0.5){ float dth=(sin(px.x*1.7+px.y*0.9)*0.5+hh(floor(px/vec2(3.,1.))+floor(uA.z*20.))-0.5)*uB.y;\n' +
    '    vec3 rc=hsv(l*uB.x+dth*0.35+uA.z*uB.z*0.1)*(0.3+0.95*l); rc=mix(rc,vec3(1.),smoothstep(0.82,1.,l));\n' +
    '    float dk=uB.w; o=vec4(mix(c,rc,clamp(uA.y,0.,1.)*smoothstep(0.08*(1.-dk),0.35*(1.-0.8*dk)+0.01,l)),1.); return; }\n' +
    '  if(m<1.5){ float k=smoothstep(0.18+0.5*uC.w,1.,l); r=c*k*0.9+uC.rgb*0.12; }\n' +
    '  else if(m<2.5){ float n=1.-clamp(l*(1.4+uD.w),0.,1.); r=vec3(n)*mix(vec3(1.),uE.rgb,0.18); }\n' +
    '  else if(m<3.5) r=mix(uD.rgb*0.82,uE.rgb,smoothstep(0.08,0.85,l))*(0.85+0.15*smoothstep(0.,0.2,l));\n' +
    '  else if(m<4.5) r=uC.rgb*0.18;\n' +
    '  else r=vec3(0.97,0.975,1.)-vec3(l*0.35);\n' +
    '  float k=uA.y; if(uF.x>0.5) k=step(hh(floor(gl_FragCoord.xy/uF.x)+vec2(uA.w*7.13,uA.w*3.17)),uA.y);\n' +
    '  o=vec4(mix(c,clamp(r,0.,1.),k),1.); }';
  const LAY = { rainbow: 0, flip: 0, glow: 0, grain: 0, prism: 0, smear: 0, rays: 0, disp: 0, sort: 0, gg: 0, look: 1, seed: 0, rk: null };
  const LAYERS = ['lrb', 'lflip', 'ldisp', 'lsort', 'ltype', 'lgg', 'lsmear', 'lrays', 'lprism', 'lglow', 'lgrain'];  // [gallery] Rainbow, Colour flip, Self displacement and Glow as layers of their own, always in the stack (like Datamosh, Grid)
  const LAYK = { lrb: 'rainbow', lflip: 'flip', ldisp: 'disp', lsort: 'sort', ltype: 'type', lgg: 'gg', lglow: 'glow', lgrain: 'grain', lprism: 'prism', lsmear: 'smear', lrays: 'rays' };
  /* [gallery] Grid lines (2026-12-08): a graphic grid over the picture, like a drawing's guides. Drawn with the 2D canvas (lines, dotted
     lines, dots or crosses at the crossings, a frame, ticks and numbers along the edges) into GG.cv, then laid over the picture (FS_GGO:
     over, or Invert = the difference, so it shows on any colour). Full picture or inset by a margin. Moves: it drifts (Drift, Direction),
     and on each of its hits (its steps or hits in Rhythm; Always or without the chain: each beat) the cell size can jump and the
     style or inset/full can switch. GG.n counts the hits (chainTick), GG.seen the last one acted on. */
  const FS_GGO = '#version 300 es\nprecision highp float;\nuniform sampler2D uA, uB;\nuniform vec2 uRes;\nuniform float uM, uO;\nout vec4 o;\n' +
    'void main(){ vec2 p=gl_FragCoord.xy/uRes; vec3 a=texture(uA,p).rgb; vec4 b=texture(uB,p)*uO; vec3 c=b.a>0.?b.rgb/b.a:vec3(0.);\n' +
    '  o=vec4(uM<0.5?a*(1.-b.a)+b.rgb:mix(a,abs(a-c),b.a),1.); }';
  const GG = { n: 0, seen: -1, hc: 0, mult: 1, style: null, st0: null, area: null, ar0: null, ox: 0, oy: 0, t: null, cv: null };
  const GG_STYLES = ['lines', 'dotted', 'dots', 'crosses'];
  function ggDraw(w, h, PR) {
    const cv = GG.cv || (GG.cv = document.createElement('canvas'));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const g = cv.getContext('2d'), sw = P.gx_ggswitch || 'off';
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    if (!CHAIN) GG.n = Math.floor(panel && panel.beats ? panel.beats() : performance.now() / 500);
    if (P.gx_ggstyle !== GG.st0) { GG.st0 = P.gx_ggstyle; GG.style = GG.st0; }        // a choice made in the panel always wins
    if (P.gx_ggarea !== GG.ar0) { GG.ar0 = P.gx_ggarea; GG.area = GG.ar0; }
    if (GG.n !== GG.seen) {                                                            // a hit: the size jumps, the look switches
      const ev = Math.max(1, +P.gx_ggevery || 1), ch = P.gx_ggchance == null ? 1 : +P.gx_ggchance;   // Changes: every Nth hit, at a chance
      if (GG.seen !== -1 && ++GG.hc % ev === 0 && Math.random() < ch) {
        const j = gwv('gx_ggjump', 0); GG.mult = j > 0 ? Math.max(0.25, 1 - 0.5 * j + Math.random() * 1.5 * j) : 1;
        if (sw === 'style' || sw === 'both') { const o = GG_STYLES.filter((x) => x !== GG.style); GG.style = o[Math.floor(Math.random() * o.length)]; }
        if (sw === 'area' || sw === 'both') GG.area = GG.area === 'inset' ? 'full' : 'inset';
      }
      GG.seen = GG.n;
    }
    if (!(gwv('gx_ggjump', 0) > 0)) GG.mult = 1;
    const style = sw === 'style' || sw === 'both' ? GG.style : P.gx_ggstyle || 'lines', area = sw === 'area' || sw === 'both' ? GG.area : P.gx_ggarea || 'full';
    const now = performance.now() / 1000, dt = GG.t == null || isPaused() ? 0 : Math.min(0.1, now - GG.t); GG.t = now;
    const sp = gwv('gx_ggdrift', 0) * PR, an = gwv('gx_ggdir', 0) * Math.PI / 180;
    GG.ox += Math.cos(an) * sp * dt; GG.oy += Math.sin(an) * sp * dt;
    const ins = area === 'inset' ? gwv('gx_gginset', 48) * PR : 0, ax = ins, ay = ins, aw = w - 2 * ins, ah = h - 2 * ins;
    if (aw < 4 || ah < 4) return cv;
    const cs = Math.max(4, gwv('gx_ggsize', 80) * PR * GG.mult);
    let cx = cs, cy = cs;
    if (P.gx_ggfit === 'fit') { cx = aw / Math.max(1, Math.round(aw / cs)); cy = ah / Math.max(1, Math.round(ah / cs)); }
    const md = (a, n) => ((a % n) + n) % n, bx = ax + md(aw, cx) / 2, by = ay + md(ah, cy) / 2;   // the grid centred in its area
    const x0 = ax + md(bx - ax + GG.ox, cx), y0 = ay + md(by - ay + GG.oy, cy), xs = [], ys = [];
    for (let x = x0; x <= ax + aw + 0.5; x += cx) xs.push(x);
    for (let y = y0; y <= ay + ah + 0.5; y += cy) ys.push(y);
    const col = P.gx_ggcol || '#ffffff', lw = Math.max(0.5, gwv('gx_gglw', 1) * PR), mk = Math.max(0.5, gwv('gx_ggdot', 2.5) * PR);
    g.globalAlpha = Math.max(0, Math.min(1, gwv('gx_ggop', 0.6) * LAY.gg));
    g.strokeStyle = g.fillStyle = col; g.lineWidth = lw; g.lineCap = 'butt';
    g.save(); g.beginPath(); g.rect(ax, ay, aw, ah); g.clip();
    if (style === 'lines' || style === 'dotted') {
      if (style === 'dotted') { g.setLineDash([0.01, gwv('gx_gggap', 6) * PR + lw]); g.lineCap = 'round'; }
      g.beginPath();
      xs.forEach((x) => { g.moveTo(x, ay); g.lineTo(x, ay + ah); });
      ys.forEach((y) => { g.moveTo(ax, y); g.lineTo(ax + aw, y); });
      g.stroke(); g.setLineDash([]); g.lineCap = 'butt';
    } else if (style === 'dots') {
      g.beginPath();
      xs.forEach((x) => ys.forEach((y) => { g.moveTo(x + mk, y); g.arc(x, y, mk, 0, 6.2832); }));
      g.fill();
    } else {
      const a = mk * 2.5; g.beginPath();
      xs.forEach((x) => ys.forEach((y) => { g.moveTo(x - a, y); g.lineTo(x + a, y); g.moveTo(x, y - a); g.lineTo(x, y + a); }));
      g.stroke();
    }
    g.restore();
    if (P.gx_ggframe === 'on') { const f = Math.max(lw, 1); g.lineWidth = f; g.strokeRect(ax + f / 2, ay + f / 2, aw - f, ah - f); g.lineWidth = lw; }
    const tk = P.gx_ggticks || 'none';
    if (tk !== 'none') {                                     // ticks and numbers along the edges: outside an inset grid, inside a full one
      const tl = 6 * PR, out = ins > 0 ? -1 : 1, fs = gwv('gx_ggnum', 10) * PR;
      const ix = (x) => Math.round((x - bx - GG.ox) / cx), iy = (y) => Math.round((y - by - GG.oy) / cy), lab = (k) => String(((k % 100) + 100) % 100).padStart(2, '0');
      if (tk === 'ticks' || tk === 'both') {
        g.beginPath();
        xs.forEach((x) => { g.moveTo(x, ay); g.lineTo(x, ay + out * tl); g.moveTo(x, ay + ah); g.lineTo(x, ay + ah - out * tl); });
        ys.forEach((y) => { g.moveTo(ax, y); g.lineTo(ax + out * tl, y); g.moveTo(ax + aw, y); g.lineTo(ax + aw - out * tl, y); });
        g.stroke();
      }
      if (tk === 'numbers' || tk === 'both') {
        g.font = Math.round(fs) + 'px Menlo, Monaco, "Courier New", monospace';
        const gap = (tk === 'both' ? tl : 0) + 3 * PR;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        xs.forEach((x) => { if (x > ax + fs && x < ax + aw - fs) g.fillText(lab(ix(x)), x, ay + out * (gap + fs * 0.6)); });
        g.textAlign = out < 0 ? 'right' : 'left';
        ys.forEach((y) => { if (y > ay + fs && y < ay + ah - fs) g.fillText(lab(iy(y)), ax + out * gap, y); });
      }
    }
    g.globalAlpha = 1;
    return cv;
  }
  function ggPass(src, to, PR) {
    const e = eng, gl = e.gl, w = e.w, h = e.h, cv = ggDraw(w, h, PR);
    if (!e.ggT) { e.ggT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, e.ggT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
    gl.bindTexture(gl.TEXTURE_2D, e.ggT);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    pass(e, e.P.ggo, to, w, h, (T, u) => { T('uA', src); T('uB', e.ggT); gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uM, P.gx_ggblend === 'invert' ? 1 : 0); gl.uniform1f(u.uO, 1); });
  }
  /* [gallery] Type layer (2026-12-09): Word Field's words (kit/words.js) on a see-through canvas, laid into the picture at its place in
     the Layers order (first, under everything, until moved: so Datamosh, Grid and Glitch work on the words too). Its settings are Word
     Field's, renamed gx_ty_<key>; its hits (TY.n: lit steps / hits, or each beat when Always) bring a new look every gx_tyevery hits. */
  const TY = { eng: null, cv: null, n: 0, seen: -1, hc: 0, t: 0, def: null };
  const tyGet = (k) => { const v = P['gx_ty_' + k]; return v === undefined ? (TY.def || {})[k] : v; };
  function tyDraw(w, h, PR) {
    const WD = C.words; if (!WD) return null;
    const cv = TY.cv || (TY.cv = D.createElement('canvas'));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; if (TY.eng) TY.eng.resized(); }
    if (!TY.eng) {
      TY.eng = WD.engine({ canvas: cv, get: tyGet, set: (k, v) => panel.set('gx_ty_' + k, v), beats: () => (panel.beats ? panel.beats() : performance.now() / 500),
        inset: () => 0, clear: () => P.gx_tybg !== 'page' });
      TY.eng.dpr(PR); TY.eng.ready = true; TY.eng.cut(false); TY.seen = TY.n;
    }
    TY.eng.dpr(PR);
    if (!CHAIN) TY.n = Math.floor(panel && panel.beats ? panel.beats() : performance.now() / 500);
    if (TY.n !== TY.seen) { if (++TY.hc % Math.max(1, +P.gx_tyevery || 4) === 0) TY.eng.cut(false); TY.seen = TY.n; }
    const now = performance.now(), dt = TY.t ? Math.min(0.1, (now - TY.t) / 1000) : 0; TY.t = now;
    TY.eng.step(panel.beats ? panel.beats() : now / 500, dt, isPaused(), false);
    return cv;
  }
  function tyPass(src, to, PR) {
    const e = eng, gl = e.gl, w = e.w, h = e.h, cv = tyDraw(w, h, PR);
    if (!cv) { if (to) blit(src, to); return; }
    if (!e.tyT) { e.tyT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, e.tyT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
    gl.bindTexture(gl.TEXTURE_2D, e.tyT);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const op = Math.max(0, Math.min(1, (P.gx_tyop == null ? 1 : +P.gx_tyop) * LAY.type));
    pass(e, e.P.ggo, to, w, h, (T, u) => { T('uA', src); T('uB', e.tyT); gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uM, P.gx_tyblend === 'invert' ? 1 : 0); gl.uniform1f(u.uO, op); });
  }
  /* [gallery] Self displacement (2026-12-08): the picture pushes itself around by its own brightness.
     Brightness: each pixel is taken from a spot moved along Direction by how bright it is round there (Scale), bright one way, dark the other;
     Twist turns the direction with the brightness. Melt: the last frame drawn, pushed a little along Direction (brighter parts faster) and
     laid over the new one (Trail), so it runs and drips. Glass: moved along the slope of the brightness, like looking through ribbed glass.
     Fringe splits red and blue along the move. uA: mode, amount px, direction rad, scale px; uB: -, twist, trail, fringe. */
  const FS_SD = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex, uPrev;\nuniform vec2 uRes;\nuniform vec4 uA, uB;\nout vec4 o;\n' +
    'float L(sampler2D t, vec2 p){ return dot(texture(t,p).rgb,vec3(0.2126,0.7152,0.0722)); }\n' +
    'float Ls(sampler2D t, vec2 p, vec2 s){ return (L(t,p)*2.+L(t,p+vec2(s.x,0.))+L(t,p-vec2(s.x,0.))+L(t,p+vec2(0.,s.y))+L(t,p-vec2(0.,s.y)))/6.; }\n' +
    'vec3 fr(sampler2D t, vec2 p, vec2 d, float f){ return vec3(texture(t,p-d*(1.+f)).r,texture(t,p-d).g,texture(t,p-d*(1.-f)).b); }\n' +
    'vec2 dv(float a){ return vec2(cos(a),-sin(a)); }\n' +
    'float hN(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }\n' +
    'float vN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hN(i),hN(i+vec2(1.,0.)),f.x),mix(hN(i+vec2(0.,1.)),hN(i+1.),f.x),f.y); }\n' +
    'float fN(vec2 p){ return vN(p)*.6+vN(p*2.1+7.)*.3+vN(p*4.3+3.)*.1; }\n' +
    'void main(){ vec2 uv=gl_FragCoord.xy/uRes, px=1./uRes, s=px*max(uA.w,1.); float m=uA.x;\n' +
    '  if(m<0.5){ float l=Ls(uTex,uv,s); vec2 d=dv(uA.z+uB.y*6.2832*l)*(l-0.5)*2.*uA.y*px; o=vec4(fr(uTex,uv,d,uB.w),1.); return; }\n' +
    '  if(m<1.5){ float l=Ls(uPrev,uv,s); vec2 d=dv(uA.z+uB.y*6.2832*l)*(0.15+l)*uA.y*0.06*px; o=vec4(mix(texture(uTex,uv).rgb,fr(uPrev,uv,d,uB.w),uB.z),1.); return; }\n' +
    /* [gallery] Smoke (2026-12-20): the last frame carried along a slowly changing field of swirls (uB.x: its clock), a steady pull one way, and round the picture's own bright edges (Twist); the new frame is laid in where it is brighter, so light trails off like smoke */
    '  if(m>2.5){ vec2 q=gl_FragCoord.xy/(max(uA.w,1.)*24.); float tt=uB.x*0.15, e=0.35, n0=fN(q+vec2(0.,tt));\n' +
    '    vec2 cu=vec2(fN(q+vec2(0.,e+tt))-n0,n0-fN(q+vec2(e,tt)))/e;\n' +
    '    vec2 gp=vec2(Ls(uPrev,uv+vec2(s.x,0.),s)-Ls(uPrev,uv-vec2(s.x,0.),s),Ls(uPrev,uv+vec2(0.,s.y),s)-Ls(uPrev,uv-vec2(0.,s.y),s));\n' +
    '    vec2 d=(cu+dv(uA.z)*0.6+vec2(gp.y,-gp.x)*uB.y*8.)*uA.y*0.06*px;\n' +
    '    vec2 b=px*1.5, c=uv-d; vec3 pv=(fr(uPrev,uv,d,uB.w)*2.+texture(uPrev,c+vec2(b.x,0.)).rgb+texture(uPrev,c-vec2(b.x,0.)).rgb+texture(uPrev,c+vec2(0.,b.y)).rgb+texture(uPrev,c-vec2(0.,b.y)).rgb)/6.;\n' +
    '    o=vec4(max(texture(uTex,uv).rgb,pv*uB.z),1.); return; }\n' +
    '  vec2 g=vec2(Ls(uTex,uv+vec2(s.x,0.),s)-Ls(uTex,uv-vec2(s.x,0.),s),Ls(uTex,uv+vec2(0.,s.y),s)-Ls(uTex,uv-vec2(0.,s.y),s));\n' +
    '  o=vec4(fr(uTex,uv,g*uA.y*2.*px,uB.w),1.); }';
  /* [gallery] Mosaic › Outlines: a line grid lives on after its cut, until it has drawn, held and gone (Hold: until a new grid comes) */
  const mzBeats = () => (panel && panel.beats ? panel.beats() : performance.now() / 500);
  function mzLinesLive() {
    const c = typeof MZ !== 'undefined' && MZ.c; if (!c || !c.ln || !c.mos) return false;
    if (P.gx_mzlook !== 'lines' || P[gfxKey('mosaic')] === 'off') return false;
    if (CHAIN) { const s = cst(); if (s.off.includes('glitch')) return false; } else if (P.gx_glon !== 'on') return false;
    return c.ln.after === 'hold' || mzBeats() - c.ln.b0 < c.ln.life;
  }
  let sdUsed = false;
  function sdPass(src, PR) {               // into its own pair of textures (Melt reads the one it drew last frame); returns what it drew
    const e = eng, gl = e.gl, w = e.w, h = e.h;
    if (!e.sdA || e.sdA.w !== w || e.sdA.h !== h) { ['sdA', 'sdB'].forEach((k) => { if (e[k]) { gl.deleteFramebuffer(e[k].fb); gl.deleteTexture(e[k]); } }); e.sdA = tex(gl, w, h); e.sdB = tex(gl, w, h); e.sdLive = false; }
    const m = { melt: 1, glass: 2, smoke: 3 }[P.gx_sdmode] || 0, to = e.sdA, prev = e.sdB;
    if ((m === 1 || m === 3) && !e.sdLive) blit(src, prev);
    const dir = (gwv('gx_sddir', 90) + performance.now() / 1000 * gwv('gx_sdspeed', 0)) * Math.PI / 180;
    pass(e, e.P.sd, to, w, h, (T, u) => { T('uTex', src); T('uPrev', prev); gl.uniform2f(u.uRes, w, h);
      gl.uniform4f(u.uA, m, gwv('gx_sdamt', 24) * PR * LAY.disp, dir, gwv('gx_sdscale', 6) * PR);
      gl.uniform4f(u.uB, performance.now() / 1000 % 3600, gwv('gx_sdtwist', 0), Math.min(0.995, gwv('gx_sdfeed', 0.9)), gwv('gx_sdfringe', 0)); });
    e.sdA = prev; e.sdB = to; sdUsed = true;
    return to;
  }
  /* [gallery] Pixel sort (2026-12-10): along one direction the picture is cut into runs (where it is brighter, or darker, than the
     threshold; a run is at most Length long) and each run's pixels are put in order, dark to bright (or by hue), so it streaks.
     One pass: a pixel finds its run on a lattice of 33 steps at most (so every pixel of a run agrees on it), ranks the run's samples
     and takes the one whose rank is its own place in the run. uA: direction xy, step px, threshold; uB: mode (0 bright, 1 dark,
     2 all), by (0 brightness, 1 hue), amount, share of lines; uC: line height px, length variation, seed, cells. */
  const FS_PS = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex;\nuniform vec2 uRes;\nuniform vec4 uA, uB, uC;\nout vec4 o;\n' +
    'float hh(float n){ return fract(sin(n*91.345+uC.z*17.13)*43758.5453); }\n' +
    'float lum(vec3 c){ return dot(c,vec3(0.2126,0.7152,0.0722)); }\n' +
    'float key(vec3 c){ if(uB.y<0.5) return lum(c); float mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b)), d=mx-mn; if(d<1e-4) return 0.;\n' +
    '  return (mx==c.r ? mod((c.g-c.b)/d,6.) : mx==c.g ? (c.b-c.r)/d+2. : (c.r-c.g)/d+4.)/6.; }\n' +
    'bool tk(vec2 p, out vec3 c){ c=vec3(0.); if(p.x<0.||p.y<0.||p.x>uRes.x||p.y>uRes.y) return false; c=texture(uTex,p/uRes).rgb; float l=lum(c);\n' +
    '  return uB.x>1.5 ? true : uB.x<0.5 ? l>uA.w : l<uA.w; }\n' +
    'void main(){ vec2 p=gl_FragCoord.xy, d=uA.xy, n=vec2(-d.y,d.x); float s=uA.z; vec3 own=texture(uTex,p/uRes).rgb; o=vec4(own,1.);\n' +
    '  float row=floor(dot(p,n)/uC.x); vec3 c; if(hh(row)>uB.w||!tk(p,c)) return;\n' +
    '  float L=max(2.,floor(uC.w*mix(1.-uC.y,1.,hh(row+7.7)))), u=dot(p,d)/s+floor(hh(row+3.1)*L), i0=floor(u), lo=floor(i0/L)*L;\n' +
    '  vec2 b=p+d*((i0+0.5-u)*s); int at=int(i0-lo), a=at, e=at, top=int(L)-1; vec3 cs[33]; float ks[33];\n' +
    '  if(!tk(b,c)) return; cs[at]=c;\n' +
    '  for(int k=1;k<33;k++){ if(at-k<0||!tk(b-d*s*float(k),c)) break; cs[at-k]=c; a=at-k; }\n' +
    '  for(int k=1;k<33;k++){ if(at+k>top||!tk(b+d*s*float(k),c)) break; cs[at+k]=c; e=at+k; }\n' +
    '  if(e==a) return;\n' +
    '  for(int i=0;i<33;i++){ ks[i]=(i<a||i>e)?0.:key(cs[i]); }\n' +
    '  float r=clamp(u-lo-0.5-float(a),0.,float(e-a)); int k0=int(floor(r)), k1=min(k0+1,e-a); vec3 A=own, B=own;\n' +
    '  for(int i=0;i<33;i++){ if(i<a||i>e) continue; int rk=0; float ki=ks[i];\n' +
    '    for(int j=0;j<33;j++){ if(j<a||j>e) continue; if(ks[j]<ki||(ks[j]==ki&&j<i)) rk++; }\n' +
    '    if(rk==k0) A=cs[i]; if(rk==k1) B=cs[i]; }\n' +
    '  o=vec4(mix(own,mix(A,B,fract(r)),uB.z),1.); }';
  function psTex() { const e = eng; if (!e.psT || e.psT.w !== e.w || e.psT.h !== e.h) { if (e.psT) { e.gl.deleteFramebuffer(e.psT.fb); e.gl.deleteTexture(e.psT); } e.psT = tex(e.gl, e.w, e.h); } return e.psT; }   // without the chain: a texture of its own
  function psPass(src, to, PR) {
    const e = eng, gl = e.gl, w = e.w, h = e.h;
    const len = Math.max(2, gwv('gx_pslen', 160) * PR * Math.min(1.5, LAY.sort)), cells = Math.min(33, Math.round(len)), dir = gwv('gx_psdir', 90) * Math.PI / 180;
    pass(e, e.P.ps, to, w, h, (T, u) => { T('uTex', src); gl.uniform2f(u.uRes, w, h);
      gl.uniform4f(u.uA, Math.cos(dir), -Math.sin(dir), len / cells, gwv('gx_psthr', 0.45));
      gl.uniform4f(u.uB, { dark: 1, all: 2 }[P.gx_psmode] || 0, P.gx_psby === 'hue' ? 1 : 0, gwv('gx_psamt', 1), gwv('gx_psrows', 1));
      gl.uniform4f(u.uC, Math.max(1, gwv('gx_psrw', 2) * PR), gwv('gx_psvar', 0.5), gwv('gx_psseed', 0), cells); });
  }
  /* [gallery] Glow (2026-12-08): a bloom over the picture as it is at its place in the stack (on top of everything until moved).
     The parts brighter than Threshold (a soft knee of Softness) are taken at half size, halved six more times (dual Kawase, weighted
     against single bright pixels), then added back up, each size weighted round the Radius; the sum is added to the picture,
     times Amount and Tint. Half-float textures where the browser can draw into them. */
  const GW_N = 7, GW_HEAD = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex;\nuniform vec2 uRes, uPx;\nuniform vec4 uK;\nout vec4 o;\n';
  const FS_GWPRE = GW_HEAD + 'vec3 thr(vec3 c){ float b=max(c.r,max(c.g,c.b)); float s=clamp(b-uK.x+uK.y,0.,2.*uK.y); s=s*s/(4.*uK.y+1e-4); return c*max(s,b-uK.x)/max(b,1e-4); }\n' +
    'vec3 tap(vec2 p, float k, inout float n){ vec3 c=thr(texture(uTex,p).rgb); float w=k/(1.+max(c.r,max(c.g,c.b))); n+=w; return c*w; }\n' +
    'void main(){ vec2 p=gl_FragCoord.xy/uRes, h=uPx; float n=0.; vec3 s=tap(p,4.,n)+tap(p-h,1.,n)+tap(p+h,1.,n)+tap(p+vec2(h.x,-h.y),1.,n)+tap(p+vec2(-h.x,h.y),1.,n); o=vec4(s/n,1.); }';
  const FS_GWDOWN = GW_HEAD + 'void main(){ vec2 p=gl_FragCoord.xy/uRes, h=uPx; o=vec4((texture(uTex,p).rgb*4.+texture(uTex,p-h).rgb+texture(uTex,p+h).rgb+texture(uTex,p+vec2(h.x,-h.y)).rgb+texture(uTex,p+vec2(-h.x,h.y)).rgb)/8.,1.); }';
  const GW_UP = 'vec3 up(vec2 p, vec2 h){ return (texture(uTex,p+vec2(-2.*h.x,0.)).rgb+texture(uTex,p+vec2(2.*h.x,0.)).rgb+texture(uTex,p+vec2(0.,-2.*h.y)).rgb+texture(uTex,p+vec2(0.,2.*h.y)).rgb+' +
    '2.*(texture(uTex,p+h).rgb+texture(uTex,p-h).rgb+texture(uTex,p+vec2(h.x,-h.y)).rgb+texture(uTex,p+vec2(-h.x,h.y)).rgb))/12.; }\n';
  // uK.x: this size's weight, uK.y: 1 to add the smaller sizes' sum (0 for the smallest)
  const FS_GWUP = GW_HEAD + 'uniform sampler2D uB;\n' + GW_UP + 'void main(){ vec2 p=gl_FragCoord.xy/uRes; o=vec4(up(p,uPx*0.5)*uK.y+texture(uB,p).rgb*uK.x,1.); }';
  // uTex: the glow (half size), uB: the picture; uK.x amount, uC: tint
  const FS_GWMIX = GW_HEAD + 'uniform sampler2D uB;\nuniform vec3 uC;\n' + GW_UP + 'void main(){ vec2 p=gl_FragCoord.xy/uRes; o=vec4(texture(uB,p).rgb+up(p,uPx*0.5)*uC*uK.x,1.); }';
  function gwAlloc(e) {                    // the glow's sizes, made the first time it draws (and again when the picture's size changes)
    const gl = e.gl;
    if (e.gw) e.gw.d.concat(e.gw.u).forEach((t) => { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t); });
    if (e.gwF == null) e.gwF = !!gl.getExtension('EXT_color_buffer_float');
    const mk = (w, h) => {
      if (e.gwF) {
        const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        t.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) { t.w = w; t.h = h; return t; }
        gl.deleteFramebuffer(t.fb); gl.deleteTexture(t); e.gwF = false;
      }
      return tex(gl, w, h);
    };
    const d = [], u = [];
    for (let i = 0; i < GW_N; i++) { const w = Math.max(1, Math.ceil(e.w / Math.pow(2, i + 1))), h = Math.max(1, Math.ceil(e.h / Math.pow(2, i + 1))); d.push(mk(w, h)); u.push(mk(w, h)); }
    e.gw = { d, u, w: e.w, h: e.h };
  }
  const gwv = (k, d) => { const v = +P[k]; return isFinite(v) && P[k] !== '' && P[k] != null ? v : d; };
  /* [gallery] 2026-12-20 the finishing layers on the beat (Smear gx_sm, Rays gx_ry, Prism gx_pr, Glow gx_gw): <pre>kick = a kick at
     each beat that falls away again, <pre>jump = each beat its own random size and direction, held till the next, <pre>every = beats
     between them. bt(pre) gives { k: the kick now (0..Kicks), r(i): this beat's i-th random, -Jumps..Jumps }. Both default 0. */
  const BEVERY = [['0.5', '\u00bd beat'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar']];
  function bt(pre) {
    const kk = gwv(pre + 'kick', 0), jj = gwv(pre + 'jump', 0); if (!kk && !jj) return { k: 0, r: () => 0 };
    const b = (panel && panel.beats ? panel.beats() : performance.now() / 500) / (+P[pre + 'every'] || 1), n = Math.floor(b), f = b - n, s = pre.charCodeAt(3) * 7.1 + pre.charCodeAt(4) * 3.3;
    return { k: kk * Math.exp(-f * 4.5), r: (i) => { const x = Math.sin(n * 127.1 + i * 311.7 + s) * 43758.5453; return jj * ((x - Math.floor(x)) * 2 - 1); } };
  }
  const beatRows = (pre, what) => [{ type: 'sub', text: 'On the beat' },
    sl(pre + 'kick', 'Kicks', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'off'), 'Each beat ' + what + ' shoots out and falls back.'),
    sl(pre + 'jump', 'Jumps', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'off'), 'Each beat ' + what + ' takes a new random size and direction and holds it till the next.'),
    Object.assign(ch(pre + 'every', 'Every', '1', BEVERY, 'How often it kicks and jumps, in beats of the Tempo.'), { steps: false, when: (v) => +v[pre + 'kick'] > 0 || +v[pre + 'jump'] > 0 })];
  function gwPass(src, to, PR) {
    const e = eng, gl = e.gl, w = e.w, h = e.h;
    if (!e.gw || e.gw.w !== w || e.gw.h !== h) gwAlloc(e);
    const D2 = e.gw.d, U2 = e.gw.u, thr = gwv('gx_gwthr', 0.75), knee = Math.max(0.002, gwv('gx_gwknee', 0.5) * 0.5);
    const R = Math.max(1, gwv('gx_gwrad', 24) * PR), c = Math.log2(R) - 1;            // the size whose blur is about the Radius
    let wsum = 0; const wt = D2.map((_, i) => { const x = Math.exp(-0.5 * (i - c) * (i - c)); wsum += x; return x; });
    pass(e, e.P.gwpre, D2[0], D2[0].w, D2[0].h, (T, u) => { T('uTex', src); gl.uniform2f(u.uRes, D2[0].w, D2[0].h); gl.uniform2f(u.uPx, 1 / w, 1 / h); gl.uniform4f(u.uK, thr, knee, 0, 0); });
    for (let i = 1; i < GW_N; i++) { const a = D2[i - 1], b = D2[i];
      pass(e, e.P.gwdown, b, b.w, b.h, (T, u) => { T('uTex', a); gl.uniform2f(u.uRes, b.w, b.h); gl.uniform2f(u.uPx, 1 / a.w, 1 / a.h); }); }
    for (let i = GW_N - 1; i >= 0; i--) { const a = i === GW_N - 1 ? D2[i] : U2[i + 1], b = U2[i], k = wt[i] / wsum;
      pass(e, e.P.gwup, b, b.w, b.h, (T, u) => { T('uTex', a); T('uB', D2[i]); gl.uniform2f(u.uRes, b.w, b.h); gl.uniform2f(u.uPx, 1 / a.w, 1 / a.h); gl.uniform4f(u.uK, k, i === GW_N - 1 ? 0 : 1, 0, 0); }); }
    const tint = hexRGB(P.gx_gwtint || '#ffffff'), gb = bt('gx_gw'), amt = gwv('gx_gwamt', 0.5) * LAY.glow * (1 + 1.5 * gb.k) * (1 + 0.5 * gb.r(0));
    pass(e, e.P.gwmix, to, w, h, (T, u) => { T('uTex', U2[0]); T('uB', src); gl.uniform2f(u.uRes, w, h); gl.uniform2f(u.uPx, 1 / U2[0].w, 1 / U2[0].h); gl.uniform4f(u.uK, amt, 0, 0, 0); gl.uniform3f(u.uC, tint[0], tint[1], tint[2]); });
  }
  /* [gallery] Grain (2026-12-16): film grain over the finished picture, the one grain every page shares (pages keep none of their own
     from here on). The last layer, over Glow, until moved. Each grain is gx_gnsize px (x PR), soft between neighbours when larger than
     a pixel; grey or coloured (gx_gncol); new every frame, 24 times a second, or still (gx_gnmove); gx_gndark = how much of it shows
     in the dark parts (1: the same everywhere). Amount x the layer's level. */
  const FS_GN = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex;\nuniform vec2 uRes;\nuniform vec4 uK;\nuniform float uT;\nout vec4 o;\n' +
    'vec3 h3(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }\n' +
    'vec3 gr(vec2 p){ p+=uT*vec2(37.,17.); if(uK.y<=1.) return h3(floor(p)); p/=uK.y; vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);\n' +
    '  return mix(mix(h3(i),h3(i+vec2(1.,0.)),f.x),mix(h3(i+vec2(0.,1.)),h3(i+vec2(1.,1.)),f.x),f.y); }\n' +
    'void main(){ vec3 c=texture(uTex,gl_FragCoord.xy/uRes).rgb; vec3 n=gr(gl_FragCoord.xy)+gr(gl_FragCoord.xy+vec2(71.,113.))-1.;\n' +
    '  if(uK.z<0.5) n=vec3(n.x); if(uK.y>1.) n*=1.6; float l=dot(c,vec3(.299,.587,.114));\n' +
    '  o=vec4(clamp(c+n*uK.x*mix(smoothstep(0.,.35,l),1.,uK.w),0.,1.),1.); }';
  function gnPass(src, to, PR) {
    const e = eng, gl = e.gl, mv = P.gx_gnmove || 'frame', now = performance.now() / 1000;
    const t = mv === 'still' ? 0 : mv === 'film' ? Math.floor(now * 24) % 4096 : Math.floor(now * 240) % 4096;
    pass(e, e.P.gn, to, e.w, e.h, (T, u) => { T('uTex', src); gl.uniform2f(u.uRes, e.w, e.h);
      gl.uniform4f(u.uK, gwv('gx_gnamt', 0.35) * 0.4 * LAY.grain, Math.max(1, gwv('gx_gnsize', 1.5) * PR), P.gx_gncol === 'colour' ? 1 : 0, gwv('gx_gndark', 0.5)); gl.uniform1f(u.uT, t); });
  }
  /* [gallery] Prism (2026-12-17): the finished picture split into its colours, as through glass: 21 copies along a line (seven until 2026-12-19: on thin lines a wide spread showed them one by one), each
     weighted by the kit's one spectrum (C.glsl.spectrum, gallery.js), so edges fringe red to violet. Under Glow and Grain until moved.
     gx_pramt px (x PR x level), gx_prway line (along gx_prdir) / out (outward from the middle), gx_predge (how much more toward the
     picture's edges, like a lens). */
  const FS_PR = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex;\nuniform vec2 uRes;\nuniform vec4 uK;\nout vec4 o;\n' + C.glsl.spectrum + '\n' +
    'void main(){ vec2 p=gl_FragCoord.xy/uRes, c=p-0.5; c.x*=uRes.x/uRes.y; float r=length(c);\n' +
    '  vec2 d=uK.y>0.5?c/max(r,1e-4):vec2(cos(uK.z),sin(uK.z)); d*=uK.x*mix(1.,min(r*r*4.,2.),uK.w)/uRes;\n' +
    '  vec3 a=vec3(0.), w=vec3(0.); for(int i=0;i<21;i++){ float t=float(i)/20.; vec3 s=spectrum(t); a+=texture(uTex,p+d*(t-0.5)).rgb*s; w+=s; }\n' +
    '  o=vec4(a/w,1.); }';
  function prPass(src, to, PR) {
    const e = eng, gl = e.gl, B = bt('gx_pr'), mv = gwv('gx_prmove', 0), tt = performance.now() / 1000;
    pass(e, e.P.pr, to, e.w, e.h, (T, u) => { T('uTex', src); gl.uniform2f(u.uRes, e.w, e.h);
      gl.uniform4f(u.uK, gwv('gx_pramt', 24) * PR * LAY.prism * (1 + 2.5 * B.k) * (1 + 0.9 * B.r(0)) * (1 + mv * 0.5 * Math.sin(tt * 0.9)), P.gx_prway === 'out' ? 1 : 0, gwv('gx_prdir', 0) * Math.PI / 180 + B.r(1) * 1.6 + mv * 0.8 * Math.sin(tt * 0.53), gwv('gx_predge', 0)); });
  }
  /* [gallery] Smear and Rays (2026-12-19, for Light Leaks; any page can use them). Both take only the bright parts of the picture so far
     and lay them back over it as light (a screen), so the picture itself stays sharp underneath. Under Prism, Glow and Grain until moved.
     Smear: the bright parts dragged along a line, like a long exposure or a light leak. gx_smlen px (x PR), gx_smdir deg (90 = up),
     gx_smway both / one (dragged one way only), gx_smamt (x level), gx_smthr (how bright a part must be), gx_smtint, gx_smsoft (how fast it fades
     along its length), gx_smmove (it sways and breathes on its own).
     Rays: the bright parts streaked away from a point, like light through dust (god-rays). gx_rylen (share of the way to the point),
     gx_ryway out / in / both, gx_rytwist deg (the streaks curl round the point), gx_rycx / gx_rycy (the point, -1..1, 0 = the middle),
     gx_ryamt (x level), gx_rythr, gx_rytint, gx_rymove (the twist, length and point move on their own). */
  const FS_LK = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex, uB;\nuniform vec2 uRes;\nuniform vec4 uK, uL;\nuniform vec3 uC;\nout vec4 o;\n' +
    'float hh(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }\n' +
    'vec3 br(vec2 q){ vec3 x=texture(uTex,q).rgb; float l=max(x.r,max(x.g,x.b)); return x*smoothstep(uL.x-0.12,uL.x+0.12,l+0.001); }\n' +
    'vec3 lay(vec3 c, vec3 a){ return 1.-(1.-c)*exp(-a); }\n';
  // two passes each, so the steps never show: uL.w 0 = 32 even steps over the whole length (the bright parts only, into a texture of
  // its own), uL.w 1 = that texture spread over one step (12 taps, each pixel at its own offset) and laid over the picture
  const FS_SM = FS_LK +
    'void main(){ vec2 p=gl_FragCoord.xy/uRes, d=uK.yz*uK.x/uRes; float one=step(0.5,uL.y); vec3 a=vec3(0.);\n' +
    '  if(uL.w<0.5){ float ws=0.; for(int i=0;i<32;i++){ float t=(float(i)+0.5)/32., s=mix(t*2.-1.,t,one), w=pow(1.-abs(s),uL.z); a+=br(p-d*s)*w; ws+=w; } o=vec4(a/ws,1.); return; }\n' +
    '  float j=hh(gl_FragCoord.xy), st=mix(2.,1.,one)/32.; for(int i=0;i<12;i++){ a+=texture(uB,p-d*st*((float(i)+j)/12.-0.5)).rgb; }\n' +
    '  o=vec4(lay(texture(uTex,p).rgb,a/12.*uK.w*uC),1.); }';
  const FS_RY = FS_LK +
    'vec2 at(vec2 v, float s){ float an=uL.z*s, c=cos(an), n=sin(an); return vec2(v.x*c-v.y*n,v.x*n+v.y*c)*(1.-uK.x*s); }\n' +
    'void main(){ vec2 p=gl_FragCoord.xy/uRes, as=vec2(uRes.x/uRes.y,1.), v=(p-uK.yz)*as; float way=uL.y; vec3 a=vec3(0.);\n' +
    '  if(uL.w<0.5){ float ws=0.; for(int i=0;i<32;i++){ float t=(float(i)+0.5)/32., s=way>1.5?t*2.-1.:way>0.5?-t:t, w=1.-abs(s); w*=w; a+=br(uK.yz+at(v,s)/as)*w; ws+=w; } o=vec4(a/ws,1.); return; }\n' +
    '  float j=hh(gl_FragCoord.xy), st=(way>1.5?2.:1.)/32.; for(int i=0;i<12;i++){ a+=texture(uB,uK.yz+at(v,st*((float(i)+j)/12.-0.5))/as).rgb; }\n' +
    '  o=vec4(lay(texture(uTex,p).rgb,a/12.*uK.w*uC),1.); }';
  function lkTex() { const e = eng; if (!e.lkT || e.lkT.w !== e.w || e.lkT.h !== e.h) { if (e.lkT) { e.gl.deleteFramebuffer(e.lkT.fb); e.gl.deleteTexture(e.lkT); } e.lkT = tex(e.gl, e.w, e.h); } return e.lkT; }
  function smPass(src, to, PR) {
    const mv = gwv('gx_smmove', 0), tt = performance.now() / 1000 * 2.2, B = bt('gx_sm');   // Moves: the direction sways and the length breathes, slowly
    const e = eng, gl = e.gl, an = gwv('gx_smdir', 90) * Math.PI / 180 + mv * 0.3 * Math.sin(tt * 0.31) + B.r(1) * 0.45, am = gwv('gx_smamt', 1) * LAY.smear * (1 + 0.4 * B.k), tint = hexRGB(P.gx_smtint || '#ffffff'), mid = lkTex();
    const set = (k) => (T, u) => { T('uTex', src); T('uB', k ? mid : src); gl.uniform2f(u.uRes, e.w, e.h);
      gl.uniform4f(u.uK, gwv('gx_smlen', 240) * PR * (1 + mv * 0.45 * Math.sin(tt * 0.23 + 1)) * (1 + 1.6 * B.k) * (1 + 0.8 * B.r(0)), Math.cos(an), Math.sin(an), am * am * 10);
      gl.uniform4f(u.uL, gwv('gx_smthr', 0.3), P.gx_smway === 'one' ? 1 : 0, 0.5 + gwv('gx_smsoft', 0.5) * 3, k);
      gl.uniform3f(u.uC, tint[0], tint[1], tint[2]); };
    pass(e, e.P.sm, mid, e.w, e.h, set(0));   // the first pass must not have the texture it writes bound at all (uB = the picture): else the browser drops the draw and the smear keeps an old frame
    pass(e, e.P.sm, to, e.w, e.h, set(1));
  }
  function ryPass(src, to, PR) {
    const mv = gwv('gx_rymove', 0), tt = performance.now() / 1000 * 2.2, B = bt('gx_ry');   // Moves: the twist sways, the length breathes and the point wanders, slowly
    const e = eng, gl = e.gl, am = gwv('gx_ryamt', 1) * LAY.rays * (1 + 0.5 * B.k), tint = hexRGB(P.gx_rytint || '#ffffff'), way = P.gx_ryway || 'out', mid = lkTex();
    const set = (k) => (T, u) => { T('uTex', src); T('uB', k ? mid : src); gl.uniform2f(u.uRes, e.w, e.h);
      gl.uniform4f(u.uK, Math.min(1, gwv('gx_rylen', 0.5) * (1 + mv * 0.3 * Math.sin(tt * 0.27 + 2)) * (1 + 0.7 * B.k) * (1 + 0.5 * B.r(0))), 0.5 + gwv('gx_rycx', 0) * 0.5 + mv * 0.05 * Math.sin(tt * 0.13), 0.5 + gwv('gx_rycy', 0) * 0.5 + mv * 0.05 * Math.cos(tt * 0.11), am * am * 8);
      gl.uniform4f(u.uL, gwv('gx_rythr', 0.3), way === 'both' ? 2 : way === 'in' ? 1 : 0, gwv('gx_rytwist', 0) * Math.PI / 180 + mv * 0.8 * Math.sin(tt * 0.19) + B.r(1) * 1.1, k);
      gl.uniform3f(u.uC, tint[0], tint[1], tint[2]); };
    pass(e, e.P.ry, mid, e.w, e.h, set(0));   // as the smear: uB = the picture in the first pass
    pass(e, e.P.ry, to, e.w, e.h, set(1));
  }
  function layPass(src, to, id, PR) {
    const e = eng, gl = e.gl, w = e.w, h = e.h, deep = hexRGB(P.gx_gldeep), blue = hexRGB(P.gx_glblue), ice = hexRGB(P.gx_glice);
    id = LAYK[id] || id;
    pass(e, e.P.lay, to, w, h, (T, u) => { T('uTex', src); gl.uniform2f(u.uRes, w, h);
      gl.uniform4f(u.uA, id === 'rainbow' ? 0 : LAY.look, id === 'rainbow' ? LAY.rainbow * (+P.gx_glrbamt || DEFV.gx_glrbamt || 0.8) : LAY.flip, performance.now() / 1000, LAY.seed);
      gl.uniform4f(u.uB, +P.gx_glrbbands || 3, +P.gx_glrbdither || 0, +P.gx_glrbspeed || 0, +P.gx_glrbdark || 0);
      gl.uniform4f(u.uC, deep[0], deep[1], deep[2], +P.gx_glcrush || 0); gl.uniform4f(u.uD, blue[0], blue[1], blue[2], +P.gx_glneg || 0); gl.uniform4f(u.uE, ice[0], ice[1], ice[2], 1);
      gl.uniform4f(u.uF, LAY.flip >= 0.999 ? 0 : Math.max(8, Math.round(Math.min(w, h) / 6)), 0, 0, 0); });
  }
  const TKB = new Float32Array(256);
  function tkBlurPass(src, to, TB, PR) {
    const e = eng, gl = e.gl, w = e.w, h = e.h, R = TB.px * PR;
    let bl = src;
    if (R > 0.5) {                         // blurred small: half size, or a quarter for big blurs, then 13 taps each way
      const down = (a, b) => pass(e, e.P.copy, b, b.w, b.h, (T, u) => { T('uTex', a); gl.uniform2f(u.uRes, b.w, b.h); });
      const q = R >= 12, s = q ? 4 : 2; down(src, e.h1);
      let a = e.h1, b = e.h2;
      if (q) { down(e.h1, e.q1); a = e.q1; b = e.q2; }
      const r = R / s / 6;
      pass(e, e.P.tkb, b, b.w, b.h, (T, u) => { T('uTex', a); gl.uniform2f(u.uRes, b.w, b.h); gl.uniform2f(u.uDir, r / a.w, 0); });
      pass(e, e.P.tkb, a, a.w, a.h, (T, u) => { T('uTex', b); gl.uniform2f(u.uRes, a.w, a.h); gl.uniform2f(u.uDir, 0, r / b.h); });
      bl = a;
    }
    const n = Math.min(64, TB.boxes.length); TKB.fill(0);
    for (let i = 0; i < n; i++) { const b = TB.boxes[i]; TKB.set([b[0], b[1], b[2] * TB.win, b[3] * TB.win], i * 4); }
    pass(e, e.P.tkm, to, w, h, (T, u) => { T('uA', src); T('uB', bl); gl.uniform2f(u.uRes, w, h); gl.uniform4fv(u.uBox, TKB); gl.uniform1i(u.uN, n); gl.uniform4f(u.uK, Math.max(0.5, TB.soft * PR), TB.light, 0, 0); });
  }
  let HUD = null;                          // the tracker's own canvas (the kit's, or one a page hands over: Spectrogram's)
  const hudCanvas = () => { if (!HUD || !HUD.isConnected) HUD = Array.prototype.find.call(D.querySelectorAll('canvas'), (c) => c.__tk) || (HUD && HUD.isConnected ? HUD : null); return HUD; };
  function hudShow(on) { const h = hudCanvas(); if (h && h.__gxHid !== !on) { h.__gxHid = !on; h.style.visibility = on ? '' : 'hidden'; } }
  function tex(gl, w, h, nearest) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const f = nearest ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    t.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    t.w = w; t.h = h; return t;
  }
  function alloc(e, w, h, B) {
    const gl = e.gl;
    ['cur', 'prev', 'mA', 'mB', 'disp', 'hold', 'grd', 'gtx', 'mzo', 'lc', 'lp', 'fl', 'h1', 'h2', 'q1', 'q2'].forEach((k) => { if (e[k]) { gl.deleteFramebuffer(e[k].fb); gl.deleteTexture(e[k]); } });
    const bw = Math.ceil(w / B), bh = Math.ceil(h / B);
    e.cur = tex(gl, w, h); e.prev = tex(gl, w, h); e.mA = tex(gl, w, h, true); e.mB = tex(gl, w, h, true); e.disp = tex(gl, w, h); e.hold = tex(gl, w, h); e.grd = GRID ? tex(gl, w, h) : null; e.gtx = CHAIN ? tex(gl, w, h) : null; e.gtx2 = CHAIN ? tex(gl, w, h) : null; e.mzo = tex(gl, w, h);
    e.h1 = tex(gl, Math.ceil(w / 2), Math.ceil(h / 2)); e.h2 = tex(gl, e.h1.w, e.h1.h); e.q1 = tex(gl, Math.ceil(w / 4), Math.ceil(h / 4)); e.q2 = tex(gl, e.q1.w, e.q1.h);
    e.lc = tex(gl, bw, bh, true); e.lp = tex(gl, bw, bh, true); e.fl = tex(gl, bw, bh, true);
    e.w = w; e.h = h; e.B = B; e.cv.width = w; e.cv.height = h; e.prevLive = false; holdLive = false;
  }
  function pass(e, p, target, w, h, set) {
    const gl = e.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
    gl.viewport(0, 0, w, h); gl.useProgram(p); gl.bindVertexArray(e.vao);
    let unit = 0;
    set((name, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(p.u[name], unit); unit++; }, p.u, gl);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const blit = (from, to) => pass(eng, eng.P.copy, to, eng.w, eng.h, (T, u, gl) => { T('uTex', from); gl.uniform2f(u.uRes, eng.w, eng.h); });

  // Spectrogram's dmPass, on this layer's textures
  function dmPass(dt, inp) {          // [gallery] inp: the picture so far (the clean frame unless the chain puts something first)
    const e = eng, gl = e.gl, w = e.w, h = e.h, B = e.B;
    if (!e.prevLive) { blit(inp, e.prev); e.prevLive = true; }
    if (P.gx_dmon === 'on' && P.gx_dmwhen === 'always' && !DM.active) dmTrigger();
    let out = inp;
    if (DM.active) {
      DM.t += dt;
      const len = Math.max(0.1, P.gx_dmlen), always = P.gx_dmon === 'on' && P.gx_dmwhen === 'always';
      if (DM.held && !DM.release) DM.t = Math.min(DM.t, len * (1 - Math.max(0.001, P.gx_dmfade)) - 1e-3);   // held: stays moshing
      if (!always && DM.t >= len) DM.active = false;
      else {
        const first = DM.start;
        if (DM.start) { blit(e.prev, e.mA); DM.start = false; }      // the keyframe is dropped: the last clean frame lives on
        pass(e, e.P.lum, e.lc, e.lc.w, e.lc.h, (T, u) => { T('uSrc', inp); gl.uniform2f(u.uSrcRes, w, h); gl.uniform1f(u.uB, B); });
        pass(e, e.P.lum, e.lp, e.lp.w, e.lp.h, (T, u) => { T('uSrc', e.prev); gl.uniform2f(u.uSrcRes, w, h); gl.uniform1f(u.uB, B); });
        pass(e, e.P.flow, e.fl, e.fl.w, e.fl.h, (T) => { T('uCurL', e.lc); T('uPrevL', e.lp); });
        pass(e, e.P.mosh, e.mB, w, h, (T, u) => {
          T('uCur', inp); T('uPrev', e.prev); T('uMosh', e.mA); T('uFlow', e.fl);
          gl.uniform2f(u.uRes, w, h);
          gl.uniform4f(u.uP, dt > 0 && !first ? P.gx_dmgain : 0, dt > 0 && !first ? P.gx_dmres : 0, 1 - Math.pow(1 - P.gx_dmrefresh, dt), B);
          gl.uniform4f(u.uQ, Math.random() * 100, P.gx_dmstick, DM.epoch, 0);
        });
        [e.mA, e.mB] = [e.mB, e.mA];
        const fade = always ? 0 : Math.max(0.001, P.gx_dmfade) * len;
        const k = P.gx_dmamt * (always ? 1 : DM.s) * (always ? 1 : 1 - Math.min(1, Math.max(0, (DM.t - (len - fade)) / fade)));
        pass(e, e.P.mix, e.disp, w, h, (T, u) => { T('uA', inp); T('uB', e.mA); gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uK, k * k * (3 - 2 * k)); });
        out = e.disp;
      }
    }
    if (dt > 0) blit(inp, e.prev);                                    // this frame, clean, for the next step
    return out;
  }

  // Spectrogram's mosaic, negative panels and panel network
  const MZ = { tg: null, lumT: null, lumF: null, lum: null, lumAt: -9, cut: null, c: null, bytes: new Uint8Array(24 * 24 * 4),
    gx: new Float32Array(49), gy: new Float32Array(49), pan: new Float32Array(96), seg: new Float32Array(160), nd: new Float32Array(96) };
  const MZL = 24;
  /* a small copy of the picture, read back so the panels can favour its bright parts (at most about seven times a second) */
  function mzLum(src) {
    const gl = eng.gl;                                       // [gallery]
    if (!MZ.lumT) {
      MZ.lumT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, MZ.lumT);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, MZL, MZL, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      MZ.lumF = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, MZ.lumF);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, MZ.lumT, 0);
      MZ.lum = new Float32Array(MZL * MZL);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, MZ.lumF); gl.viewport(0, 0, MZL, MZL);
    const pr = { p: eng.P.copy, u: eng.P.copy.u }; gl.useProgram(pr.p); gl.bindVertexArray(eng.vao);   // [gallery] gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(pr.u.uTex, 0); gl.uniform2f(pr.u.uRes, MZL, MZL);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, MZL, MZL, gl.RGBA, gl.UNSIGNED_BYTE, MZ.bytes);
    let mx = 1;
    for (let i = 0; i < MZL * MZL; i++) { const v = MZ.bytes[i * 4] * 0.3 + MZ.bytes[i * 4 + 1] * 0.6 + MZ.bytes[i * 4 + 2] * 0.1; MZ.lum[i] = v; if (v > mx) mx = v; }
    for (let i = 0; i < MZL * MZL; i++) MZ.lum[i] /= mx;
    MZ.lumAt = (performance.now() / 1000);
  }
  let mzN = 0;                                                  // [gallery] mosaic cuts so far, for Alternate
  function mvEase(k, ov) { if (ov <= 0) return 1 - Math.pow(1 - k, 3); const s = ov * 2.5, q = k - 1; return 1 + (s + 1) * q * q * q + s * q * q; }
  /* [gallery] a negative panel on its way in: m = [how (1 wipes open, 2 lands, 3 flies in), which end, its turn 0-1]; k = 0..1 of its move */
  function panAt(r, m, k, ov, cw, chh) {
    if (!m || !m[0] || k >= 1) return r;
    if (k <= 0) return [0, 0, 0, 0];
    const e = mvEase(k, ov), [x0, y0, x1, y1] = r, up = (y1 - y0) * chh >= (x1 - x0) * cw;
    if (m[0] === 1) {
      if (up) return m[1] > 0 ? [x0, y0, x1, y0 + (y1 - y0) * e] : [x0, y1 - (y1 - y0) * e, x1, y1];
      return m[1] > 0 ? [x0, y0, x0 + (x1 - x0) * e, y1] : [x1 - (x1 - x0) * e, y0, x1, y1];
    }
    if (m[0] === 2) { const s = 1 + (1 - e) * 0.9, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = (x1 - x0) / 2 * s, hy = (y1 - y0) / 2 * s; return [cx - hx, cy - hy, cx + hx, cy + hy]; }
    const d = (1 - e) * (up ? (m[1] > 0 ? 1.02 - y0 : -y1 - 0.02) : (m[1] > 0 ? 1.02 - x0 : -x1 - 0.02));
    return up ? [x0, y0 + d, x1, y1 + d] : [x0 + d, y0, x1 + d, y1];
  }
  /* [gallery] the network drawn between the panels where they are now (nodes ride their panels; a panel not in yet has none) */
    function mzNet(c, cur, w, h) {
      if (!c.nf || !c.link) return { seg: c.seg, nd: c.nd };
      const on = cur.map((r) => r[2] - r[0] > 1e-5 && r[3] - r[1] > 1e-5), fr = (v) => v - Math.floor(v);
      const nodes = cur.map((r, i) => [fr(r[0] + (r[2] - r[0]) * c.nf[i][0]) * w, fr(r[1] + (r[3] - r[1]) * c.nf[i][1]) * h]);
      const seg = [], nd = [];
      c.link.forEach((l) => { if (!on[l[0]]) return; const a = nodes[l[0]]; if (l[1] < 0) seg.push([a[0], a[1], a[0] + l[2], l[3]]); else if (on[l[1]]) seg.push([a[0], a[1], nodes[l[1]][0], nodes[l[1]][1]]); });
      if (c.nd.length) nodes.forEach((a, i) => { if (on[i]) nd.push([a[0], a[1], c.ndz, 0]); });
      return { seg, nd };
    }
  function mzMake(Q, w, h, px) {
    const R = Math.random, c = { seed: R() * 97, pan: [], seg: [], nd: [], link: [] };
    const C = c.C = Math.max(2, Math.min(48, Math.round(Q.gx_mzcols))), Rw = c.R = Math.max(2, Math.min(48, Math.round(C * h / w)));
    const edges = (arr, n) => {                                  // uneven: some columns are slabs, some slivers
      const ws = []; let s = 0;
      for (let i = 0; i < n; i++) { const v = Math.exp((R() - 0.5) * 3.4 * Q.gx_mzuneven); ws.push(v); s += v; }
      let acc = 0; arr.fill(1); for (let i = 0; i < n; i++) { arr[i] = acc / s; acc += ws[i]; } arr[n] = 1;
    };
    edges(MZ.gx, C); edges(MZ.gy, Rw);
    c.mos = R() < Q.gx_mzmos;
    const f = MZ.lum ? Q.gx_mzfollow : 0;
    const lumAt = (u, v) => MZ.lum[Math.min(MZL - 1, Math.floor(v * MZL)) * MZL + Math.min(MZL - 1, Math.floor(u * MZL))];
    if (R() < Q.gx_mzpan) {
      const n = Math.min(24, Math.max(1, Math.round(Q.gx_mzpn * (0.5 + R())))), occ = new Uint8Array(C * Rw);
      for (let p = 0; p < n; p++) {
        let best = null, bs = -1;
        for (let t = 0; t < 7; t++) {
          const up = Q.gx_mzbias === 'vertical' || (Q.gx_mzbias === 'mixed' && R() < 0.5), len = 1 + Math.floor(R() * Math.max(1, Q.gx_mzplen));
          const i = Math.floor(R() * C), j = Math.floor(R() * Rw), i1 = up ? i : Math.min(C - 1, i + len - 1), j1 = up ? Math.min(Rw - 1, j + len - 1) : j;
          let free = true;
          for (let a = i; a <= i1 && free; a++) for (let b = j; b <= j1; b++) if (occ[b * C + a]) { free = false; break; }
          if (!free) continue;
          const u = (MZ.gx[i] + MZ.gx[i1 + 1]) / 2, v = (MZ.gy[j] + MZ.gy[j1 + 1]) / 2, s = R() * (1 - f) + (f > 0 ? lumAt(u, v) : 0) * f + R() * 0.02;
          if (s > bs) { bs = s; best = [i, j, i1, j1, up]; }
        }
        if (!best) continue;
        const [i, j, i1, j1, up] = best;
        for (let a = i; a <= i1; a++) for (let b = j; b <= j1; b++) occ[b * C + a] = 1;
        let x0 = MZ.gx[i], x1 = MZ.gx[i1 + 1], y0 = MZ.gy[j], y1 = MZ.gy[j1 + 1];
        const k = 0.35 + 0.65 * R(), off = R() * (1 - k);          // a slab is often narrower than its cells
        if (up) { const d = x1 - x0; x0 += d * off; x1 = x0 + d * k; } else { const d = y1 - y0; y0 += d * off; y1 = y0 + d * k; }
        c.pan.push([x0, y0, x1, y1]);
      }
    }
    if (c.pan.length > 1 && R() < Q.gx_mznet) {                      // lines between the panels, as the tracking network joins its targets
      const nf = c.nf = c.pan.map(() => [0.2 + 0.6 * R(), 0.2 + 0.6 * R()]), nodes = c.pan.map((r, i) => [(r[0] + (r[2] - r[0]) * nf[i][0]) * w, (r[1] + (r[3] - r[1]) * nf[i][1]) * h]);   // [gallery] where on its panel each node sits
      const seen = new Set(), k = Math.max(1, Math.round(Q.gx_mzlk));
      nodes.forEach((a, ai) => {
        const near = nodes.map((b, bi) => [Math.hypot(a[0] - b[0], a[1] - b[1]), bi]).filter((x) => x[1] !== ai).sort((x, y) => x[0] - y[0]).slice(0, k);
        near.forEach(([, bi]) => { const key = Math.min(ai, bi) + ':' + Math.max(ai, bi); if (!seen.has(key) && c.seg.length < 40) { seen.add(key); c.seg.push([a[0], a[1], nodes[bi][0], nodes[bi][1]]); c.link.push([ai, bi]); } });
      });
      nodes.forEach((a, ai) => { if (R() < Q.gx_mzoff && c.seg.length < 40) { const dx = (R() - 0.5) * w * 0.35, ey = R() < 0.7 ? -20 : h + 20; c.seg.push([a[0], a[1], a[0] + dx, ey]); c.link.push([ai, -1, dx, ey]); } });
      c.nd = nodes.map((a) => [a[0], a[1], 2.2 * px, 0]); c.ndz = 2.2 * px;
    }
    if (Q.gx_mzlook === 'lines') {                                 // [gallery] Outlines: how it draws and goes, kept with the grid (it outlives its cut)
        const n = (k, d0) => { const v = +Q[k]; return isFinite(v) && Q[k] !== '' && Q[k] != null ? v : d0; };
        const L = c.ln = { after: Q.gx_mzlafter || 'erase', draw: n('gx_mzldraw', 1), stag: n('gx_mzlstag', 0.5), hold: n('gx_mzlhold', 1), out: n('gx_mzlout', 1), b0: mzBeats() };
        L.life = L.stag + L.draw + L.hold + (L.after === 'hold' ? 0 : L.out);
        c.q = {}; for (const k in Q) if (k.startsWith('gx_mz')) c.q[k] = Q[k];
      }
      mzN++;                                                       // [gallery] Where and moves (drawn last: the draws above stay as they were)
    const WHm = (k) => { const v = Q[k] || 'all'; return v === 'inside' ? 1 : v === 'outside' ? 2 : v === 'swap' ? 2 - (mzN % 2) : v === 'alt' ? (R() < 0.5 ? 1 : 2) : 0; };
    c.wm = WHm('gx_mzwhere'); c.wp = WHm('gx_mzpanwhere');
    const MVP = { cut: 0, wipe: 1, land: 2, fly: 3 };
    const dSign = R() < 0.5 ? -1 : 1, dv = +Q.gx_mzdriftvar || 0;   // [gallery] Panels drift: along its length, picture sizes a second
      c.dr = c.pan.map((r) => { const up = (r[3] - r[1]) * h >= (r[2] - r[0]) * w, sp = (+Q.gx_mzdrift || 0) * 0.15 * (1 - dv * R()), sg = Q.gx_mzdriftway === 'same' ? dSign : (R() < 0.5 ? -1 : 1); return [sp * sg, up ? 1 : 0]; });
      c.mv = c.pan.map(() => [Q.gx_mzmove === 'mix' ? 1 + Math.floor(R() * 3) : (MVP[Q.gx_mzmove] || 0), R() < 0.5 ? -1 : 1, R()]);
    return c;
  }
  function mzPass(eg, src, out) {                         // [gallery] this layer's textures
    const gl = eg.gl;
    let Q = gfxMask(P);
    const LL = mzLinesLive(), between = !Glitch.state.cut || !LIVE.glitch;   // [gallery] an outline grid still drawing, holding or going; no cut showing now
    if (LL && (between || !(Q.gx_mzmos > 0 || Q.gx_mzpan > 0) || mzBeats() - MZ.c.ln.b0 < MZ.c.ln.life - (MZ.c.ln.after === 'hold' ? 0 : MZ.c.ln.out))) Q = Object.assign(Object.create(Q), MZ.c.q, { keep: 1 });   // it goes on as it was made
    else if (!(Q.gx_mzmos > 0 || Q.gx_mzpan > 0)) { MZ.c = null; MZ.cut = null; return src; }
    const I = Glitch.state.I;                                       // the build opens these in stages, like the other layers
    if (I < 0.9999) { const g = (t) => (I < t - 1e-4 ? 0 : Math.min(1, 0.35 + 0.65 * (I - t) / Math.max(1 - t, 0.01))), Q2 = Object.create(Q); Q2.mzpan = Q.gx_mzpan * g(0.3); Q2.mzmos = Q.gx_mzmos * g(0.6); Q = Q2; }
    const cw = eg.w, chh = eg.h, px = cw / Math.max(1, eg.src.clientWidth || W.innerWidth);
    let mipped = false;
    const mip = () => { if (mipped) return; mipped = true; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); };
    const unmip = () => { if (!mipped) return; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); };
    const cut = Glitch.state.cut;
    if ((cut !== MZ.cut && !Q.keep) || !MZ.c) {
      MZ.cut = cut;
      if (Q.gx_mzfollow > 0 && Q.gx_mzpan > 0 && (performance.now() / 1000) - MZ.lumAt > 0.14) { mip(); mzLum(src); }
      MZ.c = mzMake(Q, cw, chh, px); MZ.c.t0 = performance.now() / 1000;
    }
    const c = MZ.c;
    if (!c.mos && !c.pan.length) { unmip(); return src; }
    mip();
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb); gl.viewport(0, 0, cw, chh); gl.bindVertexArray(eg.vao);
    const pr = { p: eg.P.mz, u: eg.P.mz.u }; gl.useProgram(pr.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(pr.u.uTex, 0);
    gl.uniform2f(pr.u.uRes, cw, chh);
    gl.uniform1fv(pr.u.uGX, MZ.gx); gl.uniform1fv(pr.u.uGY, MZ.gy);
    gl.uniform4f(pr.u.uA, c.C, c.R, c.seed, c.ln ? 0 : Q.gx_mzfollow);   // [gallery] outlines keep their layout: not read from the moving picture
      const ln = c.ln, lw = Math.max(1, (+Q.gx_mzlw || 1) * px);
      gl.uniform4f(pr.u.uO, ln ? 1 : 0, ln ? mzBeats() - ln.b0 : 0, ln ? Math.max(0.01, ln.draw) : 1, ln ? ln.stag : 0);
      gl.uniform4f(pr.u.uO2, ln ? { erase: 0, hold: 1, fade: 2 }[ln.after] || 0 : 0, ln ? ln.hold : 0, ln ? Math.max(0.01, ln.out) : 1, lw);
      gl.uniform4f(pr.u.uO3, Q.gx_mzlop == null ? 0.9 : +Q.gx_mzlop, 0, 0, 0);
    gl.uniform4f(pr.u.uM, c.mos ? 1 : 0, Q.gx_mzcover, Q.gx_mzsub, Q.gx_mzdepth);
    gl.uniform4f(pr.u.uM2, Q.gx_mzsplit, Q.gx_mzsubdir === 'vertical' ? 1 : Q.gx_mzsubdir === 'horizontal' ? 2 : 0, Q.gx_mzout, Q.gx_mzlift);
    gl.uniform4f(pr.u.uP, between ? 0 : c.pan.length, Q.gx_mzneg, Q.gx_mzdim, Q.gx_mzgrid);   // [gallery] between cuts only the outlines stay
    MZ.pan.fill(0);                                              // [gallery] panels move in, one after another with Stagger
    const mT = Math.max(0.02, +Q.gx_mzmovet || 0.35), mAge = performance.now() / 1000 - (c.t0 || 0), mSt = +Q.gx_mzstagger || 0;
    const cur = c.pan.map((r, i) => {                            // [gallery] its move in, then its drift (round and round the picture)
      const k = (mAge - mSt * mT * 2 * (c.mv && c.mv[i] ? c.mv[i][2] : 0)) / mT, q = panAt(r, c.mv && c.mv[i], k, +Q.gx_mzmoveover || 0, cw, chh).slice(), d = c.dr && c.dr[i];
      if (d && d[0] && q[2] > q[0]) { const a = d[1] ? 1 : 0; let o = d[0] * mAge; q[a] += o; q[a + 2] += o; if (k >= 1) { o = Math.floor(q[a]); q[a] -= o; q[a + 2] -= o; } }
      return q;
    });
    cur.forEach((q, i) => MZ.pan.set(q, i * 4)); gl.uniform4fv(pr.u.uPan, MZ.pan);
    const net = mzNet(c, cur, cw, chh);
    const F = Glitch.state.fr;                                   // [gallery] Where: the glitch frame as drawn
    gl.uniform4fv(pr.u.uF, F ? [F[0], F[1], F[2], F[3], F[5], F[4], F[6], 0, F[7], F[8], F[9], F[10] || 0] : new Float32Array(12));
    gl.uniform4f(pr.u.uW, between && !F ? 0 : c.wm || 0, c.wp || 0, c.dr && c.dr.some((d) => d[0]) ? 1 : 0, 0);
    MZ.seg.fill(0); net.seg.forEach((r, i) => MZ.seg.set(r, i * 4)); gl.uniform4fv(pr.u.uSeg, MZ.seg);
    MZ.nd.fill(0); net.nd.forEach((r, i) => MZ.nd.set(r, i * 4)); gl.uniform4fv(pr.u.uNd, MZ.nd);
    if (between) { net.seg = []; net.nd = []; }
      gl.uniform4f(pr.u.uN, net.seg.length, Math.max(1, (P.tk_linkw == null ? 1 : P.tk_linkw) * px), P.tk_linkop == null ? 0.75 : P.tk_linkop, P.tk_dash === 'dashed' ? 1 : P.tk_dash === 'dotted' ? 2 : 0);   // [gallery] the Tracker tab's lines
    gl.uniform4f(pr.u.uN2, net.nd.length, 0, 0, 0);
    gl.uniform3fv(pr.u.uTc, hexRGB(P.tk_col || '#ffffff')); gl.uniform3fv(pr.u.uIce, hexRGB(P.gx_glice));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    unmip();
    return out;
  }

  // [gallery] glitch effects that can leave the Glitch box: their places in the cut's uniforms (Q[i].xyzw = 4i..4i+3)
  const SOLO = { warp: [56, 57, 58, 59, 60, 61, 75], smear: [62, 63, 64], split: [65], strips: [66, 67, 68] };
  const SOLO_QUIET = [4, 5, 6, 9, 10, 11, 15, 20, 26, 27, 28, 29, 30, 69, 74];   // the frame's looks, edge, texture, bars, lines, letterbox, white, shift, slices, rainbow
  const soloBuf = { main: new Float32Array(128), one: new Float32Array(128) };
  function soloU(u, solo, only) {          // only = null: the Glitch box without the effects that have their own; else just that effect on the picture as it is
    const v = only ? soloBuf.one : soloBuf.main; v.set(u);
    solo.forEach((id) => { if (id !== only) (SOLO[id] || []).forEach((i) => { v[i] = 0; }); });
    if (only) { SOLO_QUIET.forEach((i) => { v[i] = 0; }); Object.keys(SOLO).forEach((id) => { if (id !== only && !solo.includes(id)) SOLO[id].forEach((i) => { v[i] = 0; }); }); }
    return v;
  }
  // straight after the experiment's frame
  function frame() {                       // [gallery] with a chain, the layer draws with the chain's values on top of the panel's
    if (!CHAIN || !panel) return frameInner();
    const P0 = P; P = chainTick(P0);
    try { return frameInner(); } finally { P = P0; }
  }
  function frameInner() {
    const t = performance.now(), rawDt = lastT ? Math.min(0.25, (t - lastT) / 1000) : 1 / 60; lastT = t;
    updatePads();
    const paused = !!isPaused();
    const src0 = (eng && eng.src.isConnected) ? eng.src : findCanvas();
    if (!src0 || !src0.width) return;
    const PR = src0.width / Math.max(1, src0.clientWidth || W.innerWidth);
    const beats = panel.beats ? panel.beats() : t / 500;
    const GQ = Glitch.frame(P, rawDt, beats, src0.width, src0.height, PR, paused);
    let GRon = false;
    if (GRID) { const dt = paused ? 0 : rawDt; gridClocks(dt); gridTick(dt, beats); gridHold(dt); GRon = P.gx_gron === 'on' && (P.gx_grwhen === 'always' || GR.env > 0.002); }
    LIVE.mosh = DM.active; LIVE.grid = GRon; LIVE.glitch = !!GQ;
    const TB = C.tracker && C.tracker.blur ? C.tracker.blur() : null;   // [gallery] Tracker › Outside the boxes
    if (!CHAIN) { LAY.glow = P.gx_gwon === 'on' ? 1 : 0; LAY.disp = P.gx_sdon === 'on' ? 1 : 0; LAY.sort = P.gx_pson === 'on' ? 1 : 0; LAY.gg = P.gx_ggon === 'on' ? 1 : 0; LAY.type = P.gx_tyon === 'on' ? 1 : 0; LAY.grain = P.gx_gnon === 'on' ? 1 : 0; LAY.prism = P.gx_pron === 'on' ? 1 : 0; LAY.smear = P.gx_smon === 'on' ? 1 : 0; LAY.rays = P.gx_ryon === 'on' ? 1 : 0; }   // [gallery] Glow, Self displacement: without the chain, their own switches
    const LAYon = (CHAIN && (LAY.rainbow > 0 || LAY.flip > 0)) || LAY.glow > 0 || LAY.grain > 0 || LAY.prism > 0 || LAY.smear > 0 || LAY.rays > 0 || LAY.disp > 0 || LAY.sort > 0 || LAY.gg > 0 || LAY.type > 0;
    if (!GQ && !DM.active && !GRon && !TB && !LAYon && !mzLinesLive()) { hudShow(true); if (eng) { if (eng.cv.style.visibility !== 'hidden') eng.cv.style.visibility = 'hidden'; eng.prevLive = false; eng.sdLive = false; } return; }
    if (!eng) { if (failed) return; try { eng = engine(); } catch (e) { console.error(e); failed = true; } if (!eng) return; }
    eng.src = src0;
    const gl = eng.gl, B = +P.gx_dmblock || 16;
    if (eng.w !== src0.width || eng.h !== src0.height || eng.B !== B) alloc(eng, src0.width, src0.height, B);
    const w = eng.w, h = eng.h;
    gl.bindTexture(gl.TEXTURE_2D, eng.cur);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src0);
    // [gallery] the effects in the chain's order (Spectrogram's: mosh, grid, glitch); the last one draws straight to the screen
    let order = CHAIN ? chainOrder() : ['ltype'].concat(CHAIN_DEF.filter((x) => GRID || x !== 'grid'));   // [gallery] without the chain, Type goes under everything
    // [gallery] the Tracker layer: laid into the picture only when a layer after it draws this frame; else its canvas stays on top
    const tki = order.indexOf('tracker'), act = (x) => (x === 'mosh' ? DM.active : x === 'grid' ? GRon : x === 'lrb' ? LAY.rainbow > 0 : x === 'lflip' ? LAY.flip > 0 : x === 'lglow' ? LAY.glow > 0 : x === 'lgrain' ? LAY.grain > 0 : x === 'lprism' ? LAY.prism > 0 : x === 'lsmear' ? LAY.smear > 0 : x === 'lrays' ? LAY.rays > 0 : x === 'ldisp' ? LAY.disp > 0 : x === 'lsort' ? LAY.sort > 0 : x === 'lgg' ? LAY.gg > 0 : x === 'ltype' ? LAY.type > 0 : x === 'glitch' ? !!GQ || mzLinesLive() : !!GQ);
    const under = tki >= 0 && !!hudCanvas() && order.slice(tki + 1).some(act);
    if (tki >= 0) order = order.slice(0, tki).concat(TB ? ['tkblur'] : [], under ? ['tracker'] : [], order.slice(tki + 1));   // the blur goes where the Tracker sits, under its boxes
    else if (TB) order = order.concat(['tkblur']);
    if (!CHAIN) order = order.concat(['ldisp', 'lsort', 'lgg', 'lsmear', 'lrays', 'lprism', 'lglow', 'lgrain']);                        // [gallery] without the chain, Self displacement then Glow are drawn last
    hudShow(!under);
    const solo = order.filter((x) => x.startsWith('fx:')).map((x) => x.slice(3)), nextT = (x) => (x === eng.gtx ? eng.gtx2 : eng.gtx);
    let src = eng.cur, drawn = false; sdUsed = false;
    order.forEach((fx, i) => {
      const last = i === order.length - 1;
      if (fx === 'mosh') src = dmPass(paused ? 0 : rawDt, src);
      else if (fx === 'tkblur') { const to = last ? null : nextT(src); tkBlurPass(src, to, TB, PR); if (to) src = to; else drawn = true; }
      else if (fx === 'tracker') {
        const hc = hudCanvas(), to = nextT(src);
        if (!eng.hud) { eng.hud = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, eng.hud); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
        gl.bindTexture(gl.TEXTURE_2D, eng.hud);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, hc);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        const s0 = src; pass(eng, eng.P.over, to, w, h, (T, u) => { T('uA', s0); T('uB', eng.hud); gl.uniform2f(u.uRes, w, h); });
        src = to;
      }
      else if (fx === 'grid') { if (GRon) { if (P.gx_grstyle === 'slices') src = slicesPass(eng, src, eng.grd); else {
        const p0 = P; P = Object.create(p0); P.gx_grrot = 0; P.gx_grwrot = 0; P.gx_grrand = 0;   // [gallery] rotation and random motion are gone from the grid
        try { src = gridPass(eng, src, eng.grd); } finally { P = p0; } } } }
      else if (fx === 'glitch' && GQ) {
        src = mzPass(eng, src, eng.mzo);                                       // mosaic, negative panels and their network, before the cut tears the picture
        if (GQ.grab || !holdLive) { blit(src, eng.hold); holdLive = true; }      // a frame to hold for the cut
        const to = last || !eng.gtx ? null : nextT(src), s0 = src, U = solo.length ? soloU(GQ.u, solo, null) : GQ.u;
        pass(eng, eng.P.glitch, to, w, h, (T, u) => { T('t0', s0); T('t1', eng.hold); gl.uniform2f(u.uRes, w, h); gl.uniform4fv(u.Q, U); });
        if (to) src = to; else drawn = true;
      } else if (fx === 'glitch' && mzLinesLive()) {                       // [gallery] no cut now, but the mosaic's outlines are still drawing or going
        src = mzPass(eng, src, eng.mzo);
      } else if (fx === 'ldisp') {                                             // [gallery] Self displacement over the picture so far
        if (!(LAY.disp > 0)) return;
        src = sdPass(src, PR);
      } else if (fx === 'lsort') {                                             // [gallery] Pixel sort over the picture so far
        if (!(LAY.sort > 0)) return;
        const to = last ? null : eng.gtx ? nextT(src) : psTex(); psPass(src, to, PR);
        if (to) src = to; else drawn = true;
      } else if (fx === 'ltype') {                                             // [gallery] Type: the words over the picture so far
        if (!(LAY.type > 0)) return;
        const to = last || !eng.gtx ? null : nextT(src); tyPass(src, to, PR);
        if (to) src = to; else drawn = true;
      } else if (fx === 'lgg') {                                               // [gallery] Grid lines over the picture so far
        if (!(LAY.gg > 0)) return;
        const to = last || !eng.gtx ? null : nextT(src); ggPass(src, to, PR);
        if (to) src = to; else drawn = true;
      } else if (fx === 'lglow') {                                             // [gallery] Glow: a bloom over the picture so far
        if (!(LAY.glow > 0)) return;
        const to = last || !eng.gtx ? null : nextT(src); gwPass(src, to, PR);
        if (to) src = to; else drawn = true;
      } else if (fx === 'lsmear' || fx === 'lrays') {                        // [gallery] Smear, Rays: the bright parts of the picture so far, dragged out as light
        const sm = fx === 'lsmear'; if (!((sm ? LAY.smear : LAY.rays) > 0)) return;
        const to = last || !eng.gtx ? null : nextT(src); (sm ? smPass : ryPass)(src, to, PR);
        if (to) src = to; else drawn = true;
      } else if (fx === 'lprism') {                                            // [gallery] Prism: the picture so far split into its colours
        if (!(LAY.prism > 0)) return;
        const to = last || !eng.gtx ? null : nextT(src); prPass(src, to, PR);
        if (to) src = to; else drawn = true;
      } else if (fx === 'lgrain') {                                            // [gallery] Grain: film grain over the picture so far
        if (!(LAY.grain > 0)) return;
        const to = last || !eng.gtx ? null : nextT(src); gnPass(src, to, PR);
        if (to) src = to; else drawn = true;
      } else if (fx === 'lrb' || fx === 'lflip') {                            // [gallery] a layer: over the whole picture, cut or no cut
        const id = fx; if (!(LAY[LAYK[id]] > 0)) return;
        const to = last ? null : nextT(src); layPass(src, to, id, PR);
        if (to) src = to; else drawn = true;
      } else if (fx.startsWith('fx:') && GQ) {                                 // [gallery] a glitch effect in a box of its own: the same cut, only that effect
        const to = last ? null : nextT(src), s0 = src, U = soloU(GQ.u, solo, fx.slice(3));
        pass(eng, eng.P.glitch, to, w, h, (T, u) => { T('t0', s0); T('t1', eng.hold); gl.uniform2f(u.uRes, w, h); gl.uniform4fv(u.Q, U); });
        if (to) src = to; else drawn = true;
      }
    });
    if (!drawn) pass(eng, eng.P.copy, null, w, h, (T, u) => { T('uTex', src); gl.uniform2f(u.uRes, w, h); });
    eng.sdLive = sdUsed;
    eng.cv.style.visibility = 'visible';
  }

  /* ------------------------------------------------ pads */
  let padsEl = null, padState = '';
  function updatePads() {
    updateChain();
    if (!padsEl) return;
    const on = (f) => Object.keys(G.presses).some((k) => G.presses[k].feat === f) || (f === 'mosh' ? DM.active : G.now() < G.until && G.feat === f);
    const s = FEATS.map((f) => (on(f[0]) ? '1' : '0')).join('');
    if (s === padState) return;
    padState = s;
    padsEl.querySelectorAll('.gx-pad').forEach((b, i) => b.setAttribute('aria-pressed', String(s[i] === '1')));
  }
  /* ------------------------------------------------ [gallery] the effect chain: a library of effects, each its own box with a one-bar pattern
     The stages (Datamosh, Grid, Glitch) are drawn in the chain's order; the glitch's own effects sit together in the Glitch box,
     in a fixed order (they are drawn in one go). Each box has 16 steps, a sixteenth note each: off, or a level 1-3. A lit step
     brings that effect in for the step (a glitch effect: a new cut with only the lit effects; Datamosh: a mosh starts; Grid:
     shown while its steps are lit). What a level means is each effect's own (LV). Pads, keys and kicks still play on top. */
  const NSTEP = 16, LVF = [0, 0.35, 0.65, 1];
  const LV = {   // c: chance = level; one: chance 1 while lit; s: the user's value scaled by the level
    edge: { s: ['gx_gledge'], h: 'glow' }, letterbox: { s: ['gx_glbox'], h: 'size' },
    slices: { one: ['gx_glsplit'], s: ['gx_glslices'], h: 'how many' }, shift: { c: ['gx_glshift'], h: 'how often' },
    strips: { one: ['gx_glhsl'], s: ['gx_glhslpx'], h: 'shift' }, lines: { c: ['gx_glhlines'], h: 'how often' },
    bars: { one: ['gx_glstretch'], s: ['gx_glbandw'], h: 'width' },   // the bands over the picture (not the Bars look, which fills a side)
    warp: { one: ['gx_glwarp'], s: ['gx_glwarpamt'], h: 'depth' }, smear: { one: ['gx_glsmear'], s: ['gx_glsmearpx'], h: 'length' },
    split: { one: ['gx_glcsplit'], s: ['gx_glcsplitpx'], h: 'distance' }, rainbow: { one: ['gx_glrb'], s: ['gx_glrbamt'], h: 'strength' },
    blocks: { c: ['gx_glblocks'], h: 'how often' }, stipple: { s: ['gx_glstip'], h: 'amount' }, grain: { s: ['gx_glgrain'], h: 'amount' },
    mosaic: { one: ['gx_mzmos'], s: ['gx_mzcover'], h: 'coverage' }, panels: { one: ['gx_mzpan'], s: ['gx_mzpn'], h: 'how many' },
    pnet: { c: ['gx_mznet'], h: 'how often' }, flip: { h: 'how much is flipped' }, lrb: { h: 'strength' }, lflip: { h: 'how much is flipped' }, ldisp: { h: 'amount' }, lsort: { h: 'how long the streaks' }, lgg: { h: 'how strong' }, ltype: { h: 'how strong' }, lglow: { h: 'amount' }, lgrain: { h: 'amount' }, lprism: { h: 'how far apart' }, lsmear: { h: 'how strong' }, lrays: { h: 'how strong' },
    mosh: { s: ['gx_dmamt'], h: 'amount' }, grid: { s: ['gx_gramt'], h: 'mix' },
  };
  /* [gallery] Colour flip: Spectrogram's treatments (each cut picks a look for the inside and the outside of the frame) as one effect.
     Its looks are chips; when it plays, each cut draws one of the lit looks, with equal odds. Its level: how much of the picture flips. */
  const FLIP_LOOKS = [['crush', 'Crushed dark', 'gx_glwcrush'], ['neg', 'Negative', 'gx_glwneg'], ['blue', 'Blue', 'gx_glwblue'], ['black', 'Black', 'gx_glwblack'],
    ['white', 'White', 'gx_glwwhite'], ['held', 'Held frame', 'gx_glwheld'], ['outline', 'Outline only', 'gx_gloutline']];
  const FLIP_IDS = FLIP_LOOKS.map((x) => x[0]), FLIP_DEF = ['crush', 'neg', 'blue', 'black'];
  // [gallery] the glitch's effects by family: each family is a tab of its own (its settings), and a row of chips under the Glitch layer
  const FAMS = [['Frame', ['edge', 'letterbox', 'slices', 'shift']], ['Colour flip', ['flip']],
    ['Bars', ['bars', 'lines']], ['Warp', ['warp', 'smear', 'split', 'strips']], ['Rainbow', ['rainbow']],
    ['Texture', ['blocks', 'stipple', 'grain']], ['Mosaic', ['mosaic', 'panels', 'pnet']]];
  const famTab = (fam) => 'cfx-gl-' + fam.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const famOf = (id) => (FAMS.find((f) => f[1].includes(id)) || ['Frame'])[0];
  const GFX_IDS = GFX.map((g) => g[0]);
  const CHIP_IDS = GFX_IDS.map((x) => (FLIP_IDS.includes(x) ? 'flip' : x)).filter((x, i, a) => a.indexOf(x) === i);   // the effects as chips: the looks are one
  const fxName = (id) => (id === 'mosh' ? 'Datamosh' : id === 'grid' ? 'Grid' : id === 'lrb' ? 'Rainbow' : id === 'lflip' ? 'Colour flip' : id === 'lglow' ? 'Glow' : id === 'lgrain' ? 'Grain' : id === 'lprism' ? 'Prism' : id === 'lsmear' ? 'Smear' : id === 'lrays' ? 'Rays' : id === 'ldisp' ? 'Self displacement' : id === 'lsort' ? 'Pixel sort' : id === 'lgg' ? 'Grid lines' : id === 'ltype' ? 'Type' : id === 'flip' ? 'Colour flip' : (GFX.find((g) => g[0] === id) || [, id])[1]);
  /* [gallery] how each effect plays: Off, Always (at its level), Steps (its one-bar pattern) or Hits (for a while after each of its hits:
     a sound hit, one of the page's own events, the beat or the bar). The one rule for Datamosh, Grid and every glitch effect. */
  const MODES = [['off', 'Off'], ['always', 'Always'], ['steps', 'Steps'], ['hits', 'Hits']];
  let HITS = [['beat', 'Beat'], ['bar', 'Bar']];                 // filled in by createPanel: the page's own events and the sound's
  const defHit = () => (['snd-kick', 'kick', 'beat'].find((e) => HITS.some((h) => h[0] === e)) || 'beat');
  const CH_DEF = { fx: ['bars', 'rainbow', 'slices'], m: { mosh: 'off', grid: 'steps', bars: 'steps', rainbow: 'steps', slices: 'steps' }, lv: {}, src: {}, draw: FLIP_DEF,
    p: { mosh: '0000000000000000', grid: '0000000033330000', bars: '3000002000003000', rainbow: '0000300000000020', slices: '0010000010001000' }, off: [] };
  const DEFV = {};                                   // each control's default, for a level when the control itself is at 0
  let chainSt = null, chainRaw = null, chainOrd = null, chainStep = -1, chainHits = {}, chainQ = null;
  const chainClk = { ph: 0, b: null, t: 0, bs: 0, bt: null, br: null, rk: null, sig: '' };       // bs: where the build started (Restart build)
  const pat = (s, id) => { const v = String(s.p[id] || ''); return Array.from({ length: NSTEP }, (_, i) => Math.max(0, Math.min(3, +v[i] || 0))); };
  const obj = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {}), arr = (a) => (Array.isArray(a) ? a : []);
  function cst() {                                   // the chain's state, read from gx_pat (and kept tidy; older states brought up to date)
    const raw = P.gx_pat;
    if (raw === chainRaw && chainSt && chainOrd === P.gx_chain) return chainSt;
    let s = null; try { s = JSON.parse(raw); } catch (e) {}
    if (!s || typeof s !== 'object') s = JSON.parse(JSON.stringify(CH_DEF));
    s.p = obj(s.p); s.off = arr(s.off); s.lv = obj(s.lv); s.src = obj(s.src); s.was = obj(s.was);
    const fresh = !s.m || typeof s.m !== 'object'; s.m = obj(s.m);
    let fx = arr(s.fx).filter((x) => !s.off.includes(x));
    // the colour treatments were effects of their own: now they are the looks of one Colour flip, its pattern all of theirs
    const tr = fx.filter((x) => FLIP_IDS.includes(x));
    if (tr.length) {
      if (!Array.isArray(s.draw)) s.draw = tr;
      const p = pat(s, 'flip'); tr.forEach((x) => pat(s, x).forEach((v, i) => { p[i] = Math.max(p[i], v); })); s.p.flip = p.join('');
      tr.forEach((x) => { delete s.p[x]; if (!s.m.flip && s.m[x]) s.m.flip = s.m[x]; delete s.m[x]; });
      fx = fx.filter((x) => !FLIP_IDS.includes(x)).concat(['flip']);
    }
    s.fx = fx.filter((x, i, a) => CHIP_IDS.includes(x) && a.indexOf(x) === i).sort((a, b) => CHIP_IDS.indexOf(a) - CHIP_IDS.indexOf(b));
    s.draw = arr(s.draw).filter((x, i, a) => FLIP_IDS.includes(x) && a.indexOf(x) === i);
    if (fresh) {                                     // before Plays: a layer in the order played its steps; Datamosh and Grid had switches of their own
      const o = String(P.gx_chain || '').split(',');
      ['mosh', 'grid'].forEach((st) => { s.m[st] = o.includes(st) && !s.off.includes(st) ? 'steps' : 'off'; });
      if (s.m.grid === 'off' && P.gx_gron === 'on' && P.gx_grwhen === 'always') s.m.grid = 'always';
      if (s.m.mosh === 'off' && P.gx_dmon === 'on') s.m.mosh = P.gx_dmwhen === 'always' ? 'always' : P.gx_dmwhen === 'kick' ? 'hits' : 'off';
      if (P.gx_chain && !o.includes('glitch') && !s.off.includes('glitch')) s.off.push('glitch');
    }
    s.fx.forEach((x) => { if (!/^(always|steps|hits)$/.test(s.m[x])) s.m[x] = 'steps'; });
    // [gallery] a Rainbow or Colour flip that was its own layer (the 'Own layer' step, 2026-12-07) is that layer now
    arr(s.solo).forEach((x) => { const L = x === 'rainbow' ? 'lrb' : x === 'flip' ? 'lflip' : null; if (!L) return;
      s.m[L] = s.m[x] || 'steps'; if (s.p[x]) s.p[L] = s.p[x]; if (s.lv[x]) s.lv[L] = s.lv[x]; if (s.src[x]) s.src[L] = s.src[x];
      s.fx = s.fx.filter((y) => y !== x); s.solo = s.solo.filter((y) => y !== x); });
    ['mosh', 'grid'].concat(LAYERS).forEach((x) => { if (!/^(off|always|steps|hits)$/.test(s.m[x])) s.m[x] = 'off'; });
    s.off = s.off.filter((x, i, a) => x === 'glitch' && a.indexOf(x) === i);
    s.solo = arr(s.solo).filter((x, i, a) => SOLO[x] && s.fx.includes(x) && a.indexOf(x) === i);
    chainRaw = raw; chainOrd = P.gx_chain; chainSt = s; return s;
  }
  function cset(s) { chainSt = null; panel.set('gx_pat', JSON.stringify({ fx: s.fx, m: s.m, lv: s.lv, src: s.src, draw: s.draw, p: s.p, off: s.off, solo: s.solo || [], was: s.was || {} })); }
  const mode = (s, id) => (id === 'mosh' || id === 'grid' || LAYERS.includes(id) ? s.m[id] || 'off' : s.fx.includes(id) ? s.m[id] || 'steps' : 'off');
  const level = (s, id) => Math.max(1, Math.min(3, Math.round(+s.lv[id] || 2)));
  const srcOf = (s, id) => (Array.isArray(s.src[id]) ? s.src[id] : [defHit()]);
  /* [gallery] the layers: Datamosh, Grid, Glitch and the Tracker (when the page has one), and the glitch effects in a box of their own.
     gx_chain holds their order (all of them; one missing sits at the end). A layer draws whenever it is playing: by its own Plays, or by hand
     (pads, keys, the page's own moshes); Off only means the layers never start it. The Tracker's switch is the tracker's own. */
  const STAGES = ['mosh', 'grid', 'glitch'];
  let TRK = null;                                    // the tracker's on/off key: tk_on (the kit's), trk (Spectrogram's own), or none
  function chainAll() {
    const s = cst(), known = ['mosh', 'glitch'].concat(GRID ? ['grid'] : []).concat(LAYERS, TRK ? ['tracker'] : []).concat(s.solo.map((x) => 'fx:' + x));
    const o = String(P.gx_chain || '').split(',').map((x) => (x === 'fx:rainbow' ? 'lrb' : x === 'fx:flip' ? 'lflip' : x)).filter((x, i, a) => known.includes(x) && a.indexOf(x) === i);
    const LAY2 = LAYERS.filter((x) => x !== 'lglow' && x !== 'lgrain' && x !== 'lprism' && x !== 'lsmear' && x !== 'lrays' && x !== 'lgg' && x !== 'ltype');
    LAY2.forEach((x) => { if (!o.includes(x)) { const g = Math.max(o.indexOf('glitch'), ...LAY2.map((y) => o.indexOf(y))); o.splice(g < 0 ? o.length : g + 1, 0, x); } });   // [gallery] the layers sit after Glitch until moved
    s.solo.forEach((x) => { if (!o.includes('fx:' + x)) { const g = o.indexOf('glitch'); o.splice(g < 0 ? o.length : g + 1, 0, 'fx:' + x); } });   // a box of its own sits after the Glitch box
    STAGES.forEach((x) => { if (known.includes(x) && !o.includes(x)) o.push(x); });
    if (TRK && !o.includes('tracker')) o.push('tracker');
    if (!o.includes('lgg')) { const gi = o.indexOf('lglow'); o.splice(gi < 0 ? o.length : gi, 0, 'lgg'); }   // [gallery] Grid lines on top too, under Glow
    if (!o.includes('lprism')) { const gi = Math.min(...['lglow', 'lgrain'].map((x) => (o.indexOf(x) < 0 ? o.length : o.indexOf(x)))); o.splice(gi, 0, 'lprism'); }   // [gallery] Prism on top too, under Glow and Grain
    ['lsmear', 'lrays'].forEach((x) => { if (!o.includes(x)) o.splice(o.indexOf('lprism'), 0, x); });   // [gallery] Smear then Rays, just under Prism: the light is dragged out first, then split and made to glow
    if (!o.includes('lglow')) { const gi = o.indexOf('lgrain'); o.splice(gi < 0 ? o.length : gi, 0, 'lglow'); }   // [gallery] Glow sits on top of everything (under Grain) until moved
    if (!o.includes('lgrain')) o.push('lgrain');         // [gallery] Grain is the very last: it lies over the glow too
    if (!o.includes('ltype')) o.unshift('ltype');        // [gallery] Type goes under everything until moved: the other layers work on the words
    return o;
  }
  function stageOn(st) {                             // how the layer is shown: on (it may play) or off
    const s = cst();
    if (st === 'tracker') return !!TRK && P[TRK] === 'on';
    if (st === 'glitch' || st.startsWith('fx:')) return !s.off.includes('glitch');
    return mode(s, st) !== 'off';
  }
  function chainOrder() {                            // what the overlay goes through: every layer (each draws only while it plays), the Tracker while it is on
    if (!CHAIN) return CHAIN_DEF.filter((x) => GRID || x !== 'grid');
    return chainAll().filter((x) => x !== 'tracker' || stageOn(x));
  }
  function writeOrder(o) { panel.set('gx_chain', o.join(',')); }
  // hits: the panel's events (a sound hit, the page's own) as they come, the beat and the bar from the step clock
  const hitQ = [], hitAt = {}, hitL = {}, hitS = {};               // hitS: how strong the hit was (a sound hit: how loud), 0..1
  function hitEv(ev, sg) { if (CHAIN && panel && !isPaused() && hitQ.length < 64) hitQ.push([ev, sg == null || !isFinite(sg) ? 1 : Math.max(0, Math.min(1, +sg))]); }
  const withQ = (fn) => { const p0 = P; if (CHAIN && chainQ) P = chainQ; try { return fn(); } finally { P = p0; } };
  // every frame: the step, the hits, and the values the layer draws with this frame (the panel's own, with the chain's on top)
  function chainTick(P0) {
    const s = cst(), beats = panel.beats ? panel.beats() : performance.now() / 500, t = performance.now() / 1000;
    if (chainClk.b == null) { chainClk.ph = beats * 4 * (+P0.gx_chspeed || 1); chainClk.bs = Math.floor(chainClk.ph / NSTEP) * NSTEP; chainClk.b = beats; chainClk.t = t; }
    const dt = Math.max(0, Math.min(0.25, t - chainClk.t)), db = Math.max(0, beats - chainClk.b); chainClk.t = t; chainClk.b = beats;
    if (!isPaused()) chainClk.ph += P0.gx_chsync === 'free' ? dt * (+P0.gx_chrate || 6) : db * 4 * (+P0.gx_chspeed || 1);
    const ph = chainClk.ph, abs = Math.floor(ph), i = ((abs % NSTEP) + NSTEP) % NSTEP, newStep = i !== chainStep; chainStep = i;
    const Q = Object.create(P0), set = (k, v) => { Q[k] = v; };
    GFX.forEach(([id, , zero]) => { set(gfxKey(id), 'on'); Object.assign(Q, zero); });
    // Rhythm › Build: over that many patterns the effects come in one by one (in the Glitch box's order) and grow, then it starts again
    const bl = Math.round(+P0.gx_chbuild || 0);
    let bf = 1; if (bl > 0) { const k = Math.floor((ph - chainClk.bs) / NSTEP); bf = ((((k % bl) + bl) % bl) + 1) / bl; }
    const nIn = Math.max(1, Math.ceil(bf * s.fx.length)), grow = 0.4 + 0.6 * bf, len = Math.max(1, Math.round(+P0.gx_chlen || 1));
    // this frame's hits: the events since the last frame, and the beat and bar
    const bt = Math.floor(ph / 4), br = Math.floor(ph / NSTEP);
    if (chainClk.bt != null && bt !== chainClk.bt) hitQ.push(['beat', 1]);
    if (chainClk.br != null && br !== chainClk.br) hitQ.push(['bar', 1]);
    const newBeat = chainClk.bt != null && bt !== chainClk.bt;
    chainClk.bt = bt; chainClk.br = br;
    const evs = hitQ.splice(0), fresh = {};
    ['mosh'].concat(GRID ? ['grid'] : [], LAYERS, s.fx).forEach((id) => {
      const m = mode(s, id);
      if (m === 'steps' && newStep) { const l = pat(s, id)[i]; if (l) { hitAt[id] = abs; hitL[id] = l; hitS[id] = 1; fresh[id] = 1; } }
      if (m === 'hits' && evs.length) { const src = srcOf(s, id), my = evs.filter((e) => src.includes(e[0])); if (my.length) { hitAt[id] = ph; hitL[id] = level(s, id); hitS[id] = Math.max(...my.map((e) => e[1])); fresh[id] = 1; } }
    });
    // what plays now, at what level: Always all the time; Steps and Hits for Hit lasts steps after each lit step or hit
    const liveS = (id) => (mode(s, id) === 'always' ? 1 : hitS[id] == null ? 1 : hitS[id]);   // the strength of what lit it
    const live = (id) => { const m = mode(s, id); if (m === 'always') return level(s, id); if ((m === 'steps' || m === 'hits') && hitAt[id] != null && ph < hitAt[id] + len && ph >= hitAt[id]) return hitL[id] || 0; return 0; };
    const gOn = !s.off.includes('glitch'), lit = [];
    s.fx.forEach((id, k) => { if (!gOn || k >= nIn) return; const l = live(id); if (l) lit.push([id, l]); });
    // [gallery] Rainbow and Colour flip as their own layers: no cut, their level is how strong (rainbow) or how much flips; a new look on each step or hit
    LAY.rainbow = 0; LAY.flip = 0; LAY.glow = 0; LAY.grain = 0; LAY.prism = 0; LAY.smear = 0; LAY.rays = 0; LAY.disp = 0; LAY.sort = 0; LAY.gg = 0; LAY.type = 0;
    if (fresh.lgg || (mode(s, 'lgg') === 'always' && newBeat)) GG.n++;            // [gallery] Grid lines: its hits
    if (fresh.ltype || (mode(s, 'ltype') === 'always' && newBeat)) TY.n++;        // [gallery] Type: its hits
    LAYERS.forEach((L) => {
      const l = live(L); if (!l) return; const id = LAYK[L];
      LAY[id] = LVF[l] * grow * liveS(L);
      if (id === 'flip') {
        const rr2 = P0.gx_chreroll || 'beat', k2 = rr2 === 'never' ? 0 : Math.floor(ph / (rr2 === 'step' ? 1 : rr2 === 'bar' ? NSTEP : 4));
        if (fresh.lflip || LAY.rk == null || (mode(s, 'lflip') === 'always' && k2 !== LAY.rk)) {
          const looks = (s.draw.length ? s.draw : FLIP_DEF).map((x) => ({ crush: 1, neg: 2, blue: 3, black: 4, white: 5 })[x]).filter(Boolean);
          LAY.look = looks.length ? looks[Math.floor(Math.random() * looks.length)] : 2; LAY.seed = Math.floor(Math.random() * 997);
        }
        LAY.rk = k2;
      }
    });
    const pads = G.active();
    if (!pads) lit.forEach(([id, l]) => {
      const f = LVF[l] * grow * liveS(id), L = LV[id] || {};
      if (id === 'flip') {                             // Colour flip: the lit looks, equal odds; the picture as it is less often as the level grows
        const looks = s.draw.length ? s.draw : FLIP_DEF, n = looks.filter((x) => x !== 'outline').length;
        looks.forEach((x) => { const k = FLIP_LOOKS.find((y) => y[0] === x)[2]; set(k, x === 'outline' ? Math.min(1, f / looks.length) : 1); });
        set('gx_glwsrc', n * 0.5 * (1 - f) / Math.max(f, 0.05));
        return;
      }
      (L.one || []).forEach((k) => set(k, 1)); (L.c || []).forEach((k) => set(k, f)); (L.s || []).forEach((k) => set(k, f * def(k)));
    });
    // pads, keys and bursts play everything: every glitch effect on, at its own settings (or its default where that is off), cutting on the steps
    if (pads) GFX.forEach(([id, , zero]) => { set(gfxKey(id), 'on'); Object.keys(zero).forEach((k) => set(k, P0[k] > 0 ? P0[k] : DEFV[k] || 0)); });
    set('gx_glhold', 1); set('gx_glfreeze', 'off');           // cuts come only from the layers (or pads), never by the Cuts settings
    set('gx_glbuild', 'full');                                 // the levels (and Rhythm › Build) are the intensity
    set('gx_glon', lit.length || pads ? 'on' : 'off');
    // a new cut: an effect lit by a step or a hit, the playing set changing, or (Always ones) Rhythm › Always-on changes
    const sig = lit.map((x) => x.join('')).join(','), rr = P0.gx_chreroll || 'beat';
    const rk = rr === 'never' ? 0 : Math.floor(ph / (rr === 'step' ? 1 : rr === 'bar' ? NSTEP : 4));
    const cut = pads ? newStep : lit.length > 0 && (lit.some(([id]) => fresh[id]) || sig !== chainClk.sig || (rk !== chainClk.rk && lit.some(([id]) => mode(s, id) === 'always')));
    chainClk.sig = sig; chainClk.rk = rk;
    // Datamosh: Always never clears; Steps and Hits start a mosh, which runs for its own Length. By hand (pads, M) it moshes whatever its Plays says
    const mm = mode(s, 'mosh');
    set('gx_dmon', 'on'); set('gx_dmwhen', mm === 'always' ? 'always' : 'hand');
    if (mm === 'always') hitL.mosh = level(s, 'mosh');
    if (hitL.mosh) set('gx_dmamt', LVF[hitL.mosh] * grow * def('gx_dmamt'));   // a mosh started by a hit is as strong as the hit (DM.s)
    // Grid: Always and lit steps hold it in; a hit brings it in and out (its In, Hold and Out)
    let gl = 0;
    if (GRID) {
      const gm = mode(s, 'grid'); gl = live('grid');
      set('gx_gron', 'on'); set('gx_grwhen', 'hold'); GR.want = (gm === 'always' || gm === 'steps') && gl > 0;
      if (hitL.grid || gl) chainClk.grA = LVF[gl || hitL.grid] * grow * liveS('grid');
      if (hitL.grid || gl || GR.env > 0.002) set('gx_gramt', chainClk.grA || 1);   // its Level is its mix (Mix is hidden here); going out at the level it had
    }
    chainQ = Q;
    const prevP = P; P = Q;
    try {
      if (cut) Glitch.fire();
      if (fresh.mosh && !DM.active) dmTrigger(false, liveS('mosh'));
      if (GRID && fresh.grid && mode(s, 'grid') === 'hits' && GR.env <= 0.002) gridIn();
      // the grid's 'kicks' (Hit surge, Reshuffle on hits, Breathing on hits): its lit steps and hits, or every beat when it plays Always
      if (GRID && (fresh.grid || (mode(s, 'grid') === 'always' && newStep && abs % 4 === 0))) { GS.kAge = 0; GS.kS = fresh.grid ? liveS('grid') : 1; gridKick(); }   // each hit plays In, Hold and Out to the end: hits while it is in don't hold it longer, so it always goes
    } finally { P = prevP; }
    const hits = {}; lit.forEach(([id]) => { hits[id] = 1; }); if (DM.active) hits.mosh = 1; if (GRID && (gl || GR.env > 0.002)) hits.grid = 1; if (LAY.rainbow > 0) hits.lrb = 1; if (LAY.flip > 0) hits.lflip = 1; if (LAY.glow > 0) hits.lglow = 1; if (LAY.grain > 0) hits.lgrain = 1; if (LAY.prism > 0) hits.lprism = 1; if (LAY.smear > 0) hits.lsmear = 1; if (LAY.rays > 0) hits.lrays = 1; if (LAY.disp > 0) hits.ldisp = 1; if (LAY.sort > 0) hits.lsort = 1; if (LAY.gg > 0) hits.lgg = 1; if (LAY.type > 0) hits.ltype = 1;
    chainHits = hits;
    return Q;
  }

  const def = (k) => (P[k] > 0 ? P[k] : DEFV[k] || 0);

  /* [gallery] the chain's three views, drawn with the kit's own pieces (dots and words, the small switch, square steps):
     Layers (chainEl): the order, and what is in it. Rhythm › Sequencer (seqEl): how each thing in the layers plays.
     Colour flip › Looks (looksEl): which looks a Colour flip cut picks from. */
  // [gallery] the Glitch layer folded (its effects hidden), kept for every page
  const glFold = () => { try { return localStorage.getItem('cfx-glitch-fold') === '1'; } catch (e) { return false; } };
  let chainEl = null, seqEl = null, looksEl = null, chainDrawn = '', chainNow = -1, chainHitSig = '';
  const playEls = [];                                 // [gallery] 2026-12-15: each FX tab's own switch, Plays and steps (buildPlay)
  const views = () => [chainEl, seqEl, looksEl].concat(playEls).filter((v) => v && v.isConnected);
  function chainSig() { const s = cst(); return chainAll().map((x) => x + (stageOn(x) ? '+' : '-')).join(',') + '|' + JSON.stringify(s) + '|' + saving + '|' + delAsk; }
  function updateChain() {
    const vs = views(); if (!vs.length) return;
    if (vs.some((v) => v.dataset.drag || v.dataset.edit) || (saving && D.activeElement && D.activeElement.classList.contains('gx-rname'))) return;
    const sig = chainSig();
    if (sig !== chainDrawn) drawChain();
    if (chainStep !== chainNow) {
      chainNow = chainStep;
      vs.forEach((v) => { v.querySelectorAll('.gx-st.gx-now').forEach((b) => b.classList.remove('gx-now')); v.querySelectorAll('.gx-st[data-s="' + chainNow + '"]').forEach((b) => b.classList.add('gx-now')); });
    }
    const hs = Object.keys(chainHits).join();                  // what plays now, lit
    if (hs !== chainHitSig) { chainHitSig = hs; vs.forEach((v) => v.querySelectorAll('[data-hit]').forEach((b) => b.classList.toggle('gx-hit', !!chainHits[b.dataset.hit]))); }
  }
  const esc2 = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const STAGE_NAME = { mosh: 'Datamosh', grid: 'Grid', glitch: 'Glitch', tracker: 'Tracker', lrb: 'Rainbow', lflip: 'Colour flip', ldisp: 'Self displacement', lsort: 'Pixel sort', lgg: 'Grid lines', ltype: 'Type', lglow: 'Glow', lgrain: 'Grain', lprism: 'Prism', lsmear: 'Smear', lrays: 'Rays' };
  const STAGE_TAB = { mosh: 'cfx-mosh', grid: 'cfx-grid', glitch: famTab(FAMS[0][0]), tracker: null, lrb: famTab('Rainbow'), lflip: famTab('Colour flip'), ldisp: 'cfx-gl-disp', lsort: 'cfx-gl-sort', lgg: 'cfx-gl-gg', ltype: 'cfx-gl-type', lglow: 'post-glow', lgrain: 'post-grain', lprism: 'post-prism', lsmear: 'post-smear', lrays: 'post-rays' };
  const LV_NAME = ['', 'Low', 'Mid', 'Full'];
  const stepsHtml = (p) => '<div class="gx-steps">' + p.map((v, i) => '<b class="gx-st" data-s="' + i + '" data-v="' + v + '"><i style="height:' + Math.round(v / 3 * 100) + '%"></i></b>').join('') + '</div>';
  const tabLink = (tab, name, title) => (tab ? '<button type="button" class="gx-name gx-go" data-act="tab" data-tab="' + tab + '" title="' + esc2(title || 'Open the ' + name + ' settings') + '">' + esc2(name) + '</button>' : '<span class="gx-name">' + esc2(name) + '</span>');
  // the kit's small switch
  const swHtml = (act, id, on, name) => '<span class="ctl-kcell ctl-ktog gx-tg"><button type="button" class="ctl-knob' + (on ? ' ctl-on' : '') + '" data-act="' + act + '" data-id="' + id + '" role="switch" aria-checked="' + on + '" aria-label="' + esc2(name) + '" title="' + esc2(name) + (on ? ': on' : ': off') + '"></button></span>';
  // the kit's choice: dots and words, the lit ones coloured. few: on the name's line; many: a list of two columns under it
  // items: [act, value attribute, name, lit, title]
  const dotsHtml = (label, id, items, many, multi) => '<div class="ctl-kcell ctl-ksel ctl-kseg2 gx-dots ' + (many ? 'qs-many' : 'qs-few') + '">' + (label ? '<span class="ctl-klbl">' + label + '</span>' : '') +
    '<div class="ctl-segbox"><div class="ctl-seg" role="' + (multi ? 'group' : 'radiogroup') + '">' + items.map(([act, attr, n, lit, tip]) =>
      '<button type="button" role="' + (multi ? 'checkbox' : 'radio') + '" data-act="' + act + '" data-id="' + id + '" ' + attr + ' aria-checked="' + !!lit + '"' + (tip ? ' title="' + esc2(tip) + '"' : '') + '>' + esc2(n) + '</button>').join('') + '</div></div></div>';
  // the kit's slider with steps, for a level
  const lvHtml = (s, id) => { const v = level(s, id); return '<div class="ctl-kcell ctl-ksteps gx-lv" data-id="' + id + '"><span class="ctl-klbl">Level</span><div class="ctl-stp" role="slider" tabindex="0" aria-label="Level" aria-valuemin="1" aria-valuemax="3" aria-valuenow="' + v + '" title="' + esc2(LV[id] ? 'What a level scales: ' + LV[id].h : 'How strong') + '">' +
    [1, 2, 3].map((k) => '<b style="--si:' + (k - 1) / 2 + '" class="' + (k <= v ? 'ctl-on' : '') + (k === v ? ' ctl-at' : '') + '"></b>').join('') + '</div><span class="ctl-kval">' + LV_NAME[v] + '</span></div>'; };
  const MODE_TIP = { always: 'On all the time, at its level', steps: 'Plays its one-bar pattern', hits: 'Comes in on the hits you pick, for Hit lasts steps' };

  // Layers: Picture, the layers in order (drag to move), Screen. Each with its switch; the Glitch layer lists its effects to light
  function layersHtml() {
    const s = cst(), all = chainAll(), fold = glFold();
    let h = '<div class="gx-ctop"><button type="button" class="gx-b" data-act="recipe" title="A few effects and patterns at random, in a new order">New recipe</button><button type="button" class="gx-b" data-act="save">Save recipe</button>' + (recipes().length ? '' : recipesIo()) + '</div>' + recipesHtml() + '<div class="gx-end">Picture</div>';
    const lastOn = all.filter(stageOn).pop();
    all.forEach((st) => {
      const on = stageOn(st), own = st.startsWith('fx:'), id = own ? st.slice(3) : st;
      h += '<div class="gx-node' + (on ? '' : ' gx-off') + (st === 'glitch' ? ' gx-group' : '') + '" data-stage="' + st + '"><div class="gx-ghead" data-hit="' + id + '"><span class="gx-grip"></span>';
      if (own) {
        h += tabLink(famTab(famOf(id)), fxName(id), 'Open the ' + famOf(id) + ' settings') + '<span class="gx-hint">its own layer</span><button type="button" class="gx-b" data-act="unsolo" data-id="' + id + '" title="Back into the Glitch layer, drawn with the others">Into Glitch</button></div></div>';
        return;
      }
      const name = STAGE_NAME[st], tab = st === 'tracker' ? (TRK === 'trk' ? 'track' : 'tracker') : STAGE_TAB[st];
      const hint = st === 'tracker' ? (!on ? '' : st === lastOn ? 'on top: nothing glitches it' : 'the layers under it glitch it too')
        : st === 'glitch' ? (fold ? (s.fx.length ? s.fx.map(fxName).join(', ') : 'no effects lit') : !on ? 'off: only pads and keys play it' : s.fx.length ? s.fx.length + (s.fx.length > 1 ? ' effects, drawn in one go' : ' effect') : 'light an effect below')
        : on ? { always: 'always', steps: 'on its steps', hits: 'on hits' }[mode(s, st)] + (LAYERS.includes(st) ? ', over the whole picture' : '') : LAYERS.includes(st) ? 'over the whole picture, no cut needed' : '';
      h += tabLink(tab, name) + (st === 'glitch' ? '<button type="button" class="gx-fold" data-act="fold" aria-expanded="' + !fold + '" title="' + (fold ? 'Show the effects' : 'Fold the effects away, to move layers past Glitch more easily') + '"></button>' : '') +
        '<span class="gx-hint">' + esc2(hint) + '</span>' + swHtml(st === 'mosh' || st === 'grid' || LAYERS.includes(st) ? 'onoff' : 'stage', st, on, name) + '</div>';
      if (st === 'glitch' && !fold) {
        h += '<div class="gx-fxlist">' + FAMS.map(([fam, ids]) => {
          ids = ids.filter((x) => CHIP_IDS.includes(x));
          return ids.length ? dotsHtml(tabLink(famTab(fam), fam, 'Open the ' + fam + ' settings'), '', ids.map((x) => ['chip', 'data-fx="' + x + '" data-hit="' + x + '"', fxName(x), s.fx.includes(x)]), true, true) : '';
        }).join('');
        const can = s.fx.filter((x) => SOLO[x]);
        if (can.length) h += dotsHtml('<span class="gx-name">Own layer</span>', '', can.map((x) => ['soloT', 'data-fx="' + x + '"', fxName(x), s.solo.includes(x), 'Draw ' + fxName(x) + ' as a layer of its own, to drag it before or after the others']), true, true);
        h += '</div>';
      }
      h += '</div>';
    });
    return h + '<div class="gx-end">Screen</div>';
  }
  // Rhythm › Sequencer: everything that is in the layers, in their order, each with how it plays
  function seqItems() {
    const s = cst(), out = [];
    chainAll().forEach((st) => {
      if (st === 'mosh' || st === 'grid' || LAYERS.includes(st)) { if (mode(s, st) !== 'off') out.push([st, true]); }
      else if (st === 'glitch') s.fx.filter((x) => !s.solo.includes(x)).forEach((x) => out.push([x, !s.off.includes('glitch')]));
      else if (st.startsWith('fx:')) out.push([st.slice(3), !s.off.includes('glitch')]);
    });
    return out;
  }
  function seqHtml() {
    const s = cst(), items = seqItems();
    if (!items.length) return '<div class="gx-empty">Nothing is in the layers yet. Turn on Datamosh or Grid, or light a Glitch effect, in the Layers tab.</div>';
    let h = '<div class="gx-ctop"><span class="gx-hint">' + items.length + (items.length > 1 ? ' things play' : ' thing plays') + ', in the layers’ order</span><button type="button" class="gx-b" data-act="dealall" title="New patterns for everything on Steps">Deal all</button></div>';
    items.forEach(([id, on]) => {
      const m = mode(s, id), name = tabLink(id === 'mosh' ? 'cfx-mosh' : id === 'grid' ? 'cfx-grid' : id === 'lrb' ? famTab('Rainbow') : LAYERS.includes(id) ? STAGE_TAB[id] : famTab(famOf(id)), fxName(id));
      h += '<div class="gx-leaf' + (on ? '' : ' gx-off') + '" data-id="' + id + '" data-hit="' + id + '">' +
        dotsHtml(name, id, [['always', 'Always'], ['steps', 'Steps'], ['hits', 'Hits']].map(([v, n]) => ['mode', 'data-m="' + v + '"', n, m === v, MODE_TIP[v]]), false, false);
      if (m === 'steps') h += '<div class="gx-patrow">' + stepsHtml(pat(s, id)) + '<button type="button" class="gx-b" data-act="deal" data-id="' + id + '" title="Deal a new pattern">Deal</button></div>';
      else if (m === 'hits') { const src = srcOf(s, id); h += dotsHtml('On', id, HITS.map(([e, n]) => ['src', 'data-ev="' + esc2(e) + '"', n, src.includes(e)]), true, true) + lvHtml(s, id); }
      else h += lvHtml(s, id);
      h += '</div>';
    });
    return h;
  }
  // Colour flip › Looks
  const looksHtml = () => { const s = cst(); return dotsHtml('Looks in the draw', 'flip', FLIP_LOOKS.map(([x, n]) => ['look', 'data-look="' + x + '"', n, s.draw.includes(x)]), true, true); };
  /* [gallery] 2026-12-15: at the top of every FX tab, what that tab holds: a switch for each effect or layer, how it plays
     (Always / Steps / Hits) and its steps, so it can be set in place. Levels and hit sources stay in Rhythm. */
  function playHtml(ids) {
    const s = cst(), gOff = s.off.includes('glitch');
    return ids.map((id) => {
      const lay = id === 'mosh' || id === 'grid' || LAYERS.includes(id), on = lay ? mode(s, id) !== 'off' : s.fx.includes(id) && !gOff, m = mode(s, id), name = lay ? STAGE_NAME[id] + (id === 'lrb' || id === 'lflip' ? ', whole picture' : '') : fxName(id);
      let h = '<div class="gx-leaf' + (on ? '' : ' gx-off') + '" data-id="' + id + '" data-hit="' + id + '"><div class="gx-phead"><span class="gx-name">' + esc2(name) + '</span>' +
        '<span class="gx-hint">' + (on ? '' : !lay && s.fx.includes(id) ? 'the Glitch layer is off' : 'off') + '</span>' + swHtml(lay ? 'onoff' : 'fxon', id, on, name) + '</div>';
      if (on) {
        h += dotsHtml('Plays', id, [['always', 'Always'], ['steps', 'Steps'], ['hits', 'Hits']].map(([v, n]) => ['mode', 'data-m="' + v + '"', n, m === v, MODE_TIP[v]]), false, false);
        if (m === 'steps') h += '<div class="gx-patrow">' + stepsHtml(pat(s, id)) + '<button type="button" class="gx-b" data-act="deal" data-id="' + id + '" title="Deal a new pattern">Deal</button></div>';
      }
      return h + '</div>';
    }).join('');
  }
  function buildPlay(el, ids) { el._ids = ids; el.className = 'gx-chain gx-seq gx-play'; playEls.push(el); wire(el); drawChain(); }
  function drawChain() {
    playEls.forEach((el) => { if (el.isConnected) el.innerHTML = playHtml(el._ids); });
    if (chainEl && chainEl.isConnected) chainEl.innerHTML = layersHtml();
    if (seqEl && seqEl.isConnected) seqEl.innerHTML = seqHtml();
    if (looksEl && looksEl.isConnected) looksEl.innerHTML = looksHtml();
    chainDrawn = chainSig(); chainNow = -1; chainHitSig = '';
  }
  // a new pattern: glitch effects hit here and there (more on the beats), the grid holds runs, a mosh now and then
  function dealPat(id) {
    const r = () => Math.random(), out = [];
    if (id === 'grid') { let i = 0; while (i < NSTEP) { if (r() < 0.3) { const n = 2 + Math.floor(r() * 6), l = 1 + Math.floor(r() * 3); for (let k = 0; k < n && i < NSTEP; k++) out[i++] = l; } else out[i++] = 0; } }
    else { const d = id === 'mosh' ? 0.08 : 0.16 + 0.14 * r(); for (let i = 0; i < NSTEP; i++) out[i] = r() < (i % 4 === 0 ? d * 2.2 : d) ? 1 + Math.floor(r() * 3) : 0; }
    if (!out.some(Boolean)) out[Math.floor(r() * 4) * 4] = 3;
    return out.join('');
  }
  /* [gallery] recipes: the whole glitch look (chain, patterns, Rhythm and every Glitch / Grid setting) saved by name.
     Kept in this browser, shared by every page, so a recipe made on one experiment can be tried on another. */
  const RKEY = 'cfx-glitch-recipes';
  let RKEYS = [], saving = false, delAsk = -1, delT = 0, rMsg = '', rMsgT = 0;
  const recipes = () => { try { const r = JSON.parse(localStorage.getItem(RKEY) || '[]'); return Array.isArray(r) ? r.filter((x) => x && x.name && x.v) : []; } catch (e) { return []; } };
  const putRecipes = (r) => { try { localStorage.setItem(RKEY, JSON.stringify(r)); } catch (e) { console.warn('Recipes could not be saved', e); } };
  // Export / Import (and what they just did): under the recipes, or on the top line when there are none yet
  function recipesIo() {
    const r = recipes();
    return '<span class="gx-rio">' + (r.length ? '<button type="button" class="gx-b" data-act="rexport" title="Save every recipe to a file, to keep or to open on another device">Export</button>' : '') +
      '<button type="button" class="gx-b" data-act="rimport" title="Add the recipes from an exported file (a recipe with the same name is replaced)">Import' + (r.length ? '' : ' recipes') + '</button>' +
      (rMsg && performance.now() - rMsgT < 4000 ? '<span class="gx-hint">' + esc2(rMsg) + '</span>' : '') + '</span>';
  }
  function recipesHtml() {
    const r = recipes();
    let h = '';
    if (saving) h += '<div class="gx-save"><input type="text" class="gx-rname" maxlength="40" aria-label="Recipe name" value="' + esc2('Recipe ' + (r.length + 1)) + '"><button type="button" class="gx-b" data-act="savego">Save</button><button type="button" class="gx-b" data-act="savecancel">Cancel</button></div>';
    const io = recipesIo();
    if (r.length) h += '<div class="gx-recipes"><span class="gx-hint">Recipes</span>' + r.map((x, i) => '<span class="gx-rc"><button type="button" class="gx-b" data-act="load" data-i="' + i + '" title="Load ' + esc2(x.name) + (x.page ? ', saved on ' + esc2(x.page) : '') + '">' + esc2(x.name) + '</button>' +
      (delAsk === i ? '<button type="button" class="gx-b gx-del" data-act="del" data-i="' + i + '">Delete?</button>' : '<button type="button" class="gx-x" data-act="del" data-i="' + i + '" aria-label="Delete ' + esc2(x.name) + '"></button>') + '</span>').join('') + io + '</div>';
    return h;
  }
  const rSay = (m) => { rMsg = m; rMsgT = performance.now(); drawChain(); setTimeout(() => { if (chainEl && !chainEl.dataset.edit && !saving) drawChain(); }, 4100); };
  function recipesExport(r) {
    const d = new Date(), z = (n) => String(n).padStart(2, '0');
    const name = 'glitch-recipes-' + d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + '.json';
    const text = JSON.stringify({ kind: 'confluence-glitch-recipes', version: 1, recipes: r }, null, 1);
    try {
      const a = D.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name;
      D.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); rSay('Saved ' + r.length + (r.length > 1 ? ' recipes' : ' recipe'));
    } catch (e) { rSay('Could not save'); }
  }
  function recipesImport() {
    const f = D.createElement('input'); f.type = 'file'; f.accept = 'application/json,.json'; f.style.display = 'none';
    f.addEventListener('change', () => {
      const file = f.files && f.files[0]; f.remove(); if (!file) return;
      const rd = new FileReader();
      rd.onload = () => {
        try {
          const d = JSON.parse(rd.result), list = Array.isArray(d) ? d : d && d.recipes;
          const add = (Array.isArray(list) ? list : []).filter((x) => x && typeof x.name === 'string' && x.v && typeof x.v === 'object');
          if (!add.length) throw 0;
          const r = recipes();
          add.forEach((x) => { const rec = { name: x.name.slice(0, 40), page: String(x.page || ''), t: +x.t || Date.now(), v: x.v }, at = r.findIndex((y) => y.name === rec.name); if (at >= 0) r[at] = rec; else r.push(rec); });
          putRecipes(r); rSay('Added ' + add.length + (add.length > 1 ? ' recipes' : ' recipe'));
        } catch (e) { rSay('Not a recipes file'); }
      };
      rd.readAsText(file);
    });
    D.body.appendChild(f); f.click();
  }
  function recipeAct(act, i) {
    const r = recipes();
    if (act === 'rexport') return recipesExport(r);
    if (act === 'rimport') return recipesImport();
    if (act === 'save') { saving = true; drawChain(); const inp = chainEl.querySelector('.gx-rname'); if (inp) { inp.focus(); inp.select(); } return; }
    if (act === 'savecancel') { saving = false; drawChain(); return; }
    if (act === 'savego') {
      const inp = chainEl.querySelector('.gx-rname'), name = ((inp && inp.value) || '').trim() || 'Recipe ' + (r.length + 1), v = {};
      RKEYS.forEach((k) => { if (k in P) v[k] = P[k]; });
      const page = (location.pathname.match(/experiments\/([^/]+)/) || [])[1] || '';
      const at = r.findIndex((x) => x.name === name), rec = { name, page, t: Date.now(), v };
      if (at >= 0) r[at] = rec; else r.push(rec);
      putRecipes(r); saving = false; drawChain(); return;
    }
    if (act === 'load' && r[i]) { const v = r[i].v; Object.keys(v).forEach((k) => { if (k in panel.values && panel.values[k] !== v[k]) panel.set(k, v[k]); }); chainSt = null; Object.keys(hitAt).forEach((k) => { delete hitAt[k]; }); drawChain(); return; }
    if (act === 'del') {
      if (delAsk === +i && performance.now() - delT < 4000) { r.splice(+i, 1); putRecipes(r); delAsk = -1; }
      else { delAsk = +i; delT = performance.now(); setTimeout(() => { if (delAsk === +i) { delAsk = -1; if (chainEl && !chainEl.dataset.edit) drawChain(); } }, 4000); }
      drawChain();
    }
  }
  // Datamosh and Grid: on brings back how they last played (Grid: Always the first time; Datamosh: on a hit, or its steps)
  function onOff(s, id) {
    if (mode(s, id) !== 'off') { s.was[id] = mode(s, id); s.m[id] = 'off'; return; }
    if ((id === 'lglow' || id === 'lgrain' || id === 'lprism' || id === 'lsmear' || id === 'lrays' || id === 'ldisp' || id === 'lsort' || id === 'lgg' || id === 'ltype') && !s.lv[id]) s.lv[id] = 3;  // [gallery] Glow comes in at full: its Amount is what shows
    const m = s.was[id] || (id === 'grid' || id === 'lglow' || id === 'lgrain' || id === 'lprism' || id === 'lsmear' || id === 'lrays' || id === 'ldisp' || id === 'lsort' || id === 'lgg' || id === 'ltype' ? 'always' : HITS.some((h) => /^snd-kick$|^kick$/.test(h[0])) ? 'hits' : 'steps');
    s.m[id] = m;
    if (m === 'steps' && !pat(s, id).some(Boolean)) s.p[id] = dealPat(id);
    if (m === 'hits' && !Array.isArray(s.src[id])) s.src[id] = [defHit()];
  }
  function gridToggle() {                            // the bar's Grid switch and B
    if (!CHAIN) return P.gx_gron === 'on' ? panel.set('gx_gron', 'off') : (panel.set('gx_gron', 'on'), gridIn());
    const s = JSON.parse(JSON.stringify(cst())); onOff(s, 'grid'); cset(s); drawChain();
  }
  function chainAct(act, id, i, btn) {
    if (/^(save|savego|savecancel|load|del|rexport|rimport)$/.test(act)) return recipeAct(act, i);
    if (act === 'fold') { try { localStorage.setItem('cfx-glitch-fold', glFold() ? '0' : '1'); } catch (e) {} drawChain(); return; }
    if (act === 'tab') { const t = btn && btn.dataset.tab; if (t) panel.showTab(t); return; }
    if (act === 'restart') { chainClk.bs = Math.floor(chainClk.ph / NSTEP) * NSTEP; return; }
    if (act === 'fxon') { const c = cst(); if (c.fx.includes(id) && c.off.includes('glitch')) { act = 'stage'; id = 'glitch'; } else act = 'chip'; }   // a tab's own switch: lights the effect, and the Glitch layer with it
    const s = JSON.parse(JSON.stringify(cst())), all = chainAll();
    if (act === 'stage') {
      if (id === 'tracker') { if (TRK) panel.set(TRK, P[TRK] === 'on' ? 'off' : 'on'); return; }
      if (id === 'glitch') s.off = s.off.includes('glitch') ? [] : ['glitch'];
    } else if (act === 'onoff') onOff(s, id);
    else if (act === 'soloT') {
      if (s.solo.includes(id)) { s.solo = s.solo.filter((x) => x !== id); writeOrder(all.filter((x) => x !== 'fx:' + id)); }
      else { s.solo.push(id); const o = all.slice(), g = o.indexOf('glitch'); o.splice(g < 0 ? o.length : g + 1, 0, 'fx:' + id); writeOrder(o); }
    } else if (act === 'mode') {
      const m = btn && btn.dataset.m; if (!m) return;
      s.m[id] = m;
      if (m === 'steps' && !pat(s, id).some(Boolean)) s.p[id] = dealPat(id);
      if (m === 'hits' && !Array.isArray(s.src[id])) s.src[id] = [defHit()];
    } else if (act === 'lv') s.lv[id] = +btn.dataset.v;
    else if (act === 'src') { const e = btn.dataset.ev, a = srcOf(s, id).slice(), k = a.indexOf(e); if (k >= 0) a.splice(k, 1); else a.push(e); s.src[id] = a; }
    else if (act === 'look') { const x = btn.dataset.look, k = s.draw.indexOf(x); if (k >= 0) s.draw.splice(k, 1); else s.draw.push(x); if (!s.draw.length) s.draw = [x]; }
    else if (act === 'deal') s.p[id] = dealPat(id);
    else if (act === 'dealall') ['mosh', 'grid'].concat(LAYERS, s.fx).forEach((x) => { if (mode(s, x) === 'steps') s.p[x] = dealPat(x); });
    else if (act === 'chip') {
      if (s.fx.includes(id)) { s.fx = s.fx.filter((x) => x !== id); if (s.solo.includes(id)) { s.solo = s.solo.filter((x) => x !== id); writeOrder(all.filter((x) => x !== 'fx:' + id)); } }
      else {
        s.fx.push(id); s.fx.sort((a, b) => CHIP_IDS.indexOf(a) - CHIP_IDS.indexOf(b));
        if (!s.m[id] || s.m[id] === 'off') s.m[id] = 'steps';
        if (s.m[id] === 'steps' && !pat(s, id).some(Boolean)) s.p[id] = dealPat(id);
        s.off = [];                                    // lighting an effect turns the Glitch layer on
      }
    } else if (act === 'solo') { s.solo.push(id); const o = all.slice(), g = o.indexOf('glitch'); o.splice(g < 0 ? o.length : g + 1, 0, 'fx:' + id); writeOrder(o); }
    else if (act === 'unsolo') { s.solo = s.solo.filter((x) => x !== id); writeOrder(all.filter((x) => x !== 'fx:' + id)); }
    else if (act === 'recipe') {                       // a few effects from different families, mostly on steps, in a new order
      const fams = FAMS.map((f) => f[1].filter((x) => CHIP_IDS.includes(x))).filter((f) => f.length).sort(() => Math.random() - 0.5);
      s.fx = fams.slice(0, 2 + Math.floor(Math.random() * 3)).map((f) => f[Math.floor(Math.random() * f.length)]);
      const kp2 = ['lsmear', 'lrays'].map((x) => [x, s.m[x], s.lv[x], s.p[x]]);   // [gallery] Smear and Rays are finishes too: they stay as they were
      const gw = { m: s.m.lglow, lv: s.lv.lglow, p: s.p.lglow }, gn = { m: s.m.lgrain, lv: s.lv.lgrain, p: s.p.lgrain }, pz = { m: s.m.lprism, lv: s.lv.lprism, p: s.p.lprism }, sd = { m: s.m.ldisp, lv: s.lv.ldisp, p: s.p.ldisp }, pso = { m: s.m.lsort, lv: s.lv.lsort, p: s.p.lsort }, gg = { m: s.m.lgg, lv: s.lv.lgg, p: s.p.lgg }, ty = { m: s.m.ltype, lv: s.lv.ltype, p: s.p.ltype };   // [gallery] Glow is a finish, not part of the recipe's dice: it stays as it was
      s.off = []; s.solo = []; s.p = {}; s.m = {}; s.lv = {};
      s.fx.forEach((x) => { s.m[x] = 'steps'; s.p[x] = dealPat(x); });
      if (Math.random() < 0.4) { const x = s.fx[Math.floor(Math.random() * s.fx.length)]; s.m[x] = 'always'; s.lv[x] = 1; }
      if (s.fx.includes('flip')) s.draw = FLIP_IDS.filter((x) => x !== 'outline' && Math.random() < 0.55).concat(Math.random() < 0.2 ? ['outline'] : []);
      s.m.mosh = Math.random() < 0.35 ? 'steps' : 'off'; s.m.grid = GRID && Math.random() < 0.5 ? 'steps' : 'off'; s.m.lrb = 'off'; s.m.lflip = 'off'; if (gw.m) s.m.lglow = gw.m; if (gw.lv) s.lv.lglow = gw.lv; if (gw.p) s.p.lglow = gw.p; if (gn.m) s.m.lgrain = gn.m; if (gn.lv) s.lv.lgrain = gn.lv; if (gn.p) s.p.lgrain = gn.p; if (pz.m) s.m.lprism = pz.m; if (pz.lv) s.lv.lprism = pz.lv; if (pz.p) s.p.lprism = pz.p; if (sd.m) s.m.ldisp = sd.m; if (sd.lv) s.lv.ldisp = sd.lv; if (sd.p) s.p.ldisp = sd.p; if (pso.m) s.m.lsort = pso.m; if (pso.lv) s.lv.lsort = pso.lv; if (pso.p) s.p.lsort = pso.p; if (gg.m) s.m.lgg = gg.m; if (gg.lv) s.lv.lgg = gg.lv; if (gg.p) s.p.lgg = gg.p; if (ty.m) s.m.ltype = ty.m; if (ty.lv) s.lv.ltype = ty.lv; if (ty.p) s.p.ltype = ty.p;
      kp2.forEach(([x, m, lv, pp]) => { if (m) s.m[x] = m; if (lv) s.lv[x] = lv; if (pp) s.p[x] = pp; });
      ['mosh', 'grid'].forEach((x) => { if (s.m[x] === 'steps') s.p[x] = dealPat(x); });
      const st = ['mosh', 'glitch'].concat(GRID ? ['grid'] : []).sort(() => Math.random() - 0.5);
      const tk = all.indexOf('tracker');                  // the Tracker keeps its place (on top, or under some of them)
      if (tk >= 0) st.splice(Math.min(st.length, tk), 0, 'tracker');
      writeOrder(st);
    }
    cset(s); drawChain();
  }
  // clicks and step drawing, the same in every view
  function wire(el) {
    el.addEventListener('click', (e) => {
      const lv = e.target.closest('.gx-lv .ctl-stp');
      if (lv) { const r = lv.getBoundingClientRect(), v = 1 + Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))) * 2); chainAct('lv', lv.parentNode.dataset.id, null, { dataset: { v } }); return; }
      const b = e.target.closest('button[data-act]'); if (!b || b.disabled) return;
      const leaf = b.closest('.gx-leaf');
      chainAct(b.dataset.act, b.dataset.fx || b.dataset.id || (leaf && leaf.dataset.id), b.dataset.i, b);
    });
    el.addEventListener('keydown', (e) => {
      const lv = e.target.closest && e.target.closest('.gx-lv .ctl-stp');
      if (lv) { const d = /Right|Up/.test(e.key) ? 1 : /Left|Down/.test(e.key) ? -1 : 0; if (d) { e.preventDefault(); e.stopPropagation(); const id = lv.parentNode.dataset.id; chainAct('lv', id, null, { dataset: { v: Math.max(1, Math.min(3, level(cst(), id) + d)) } }); const n = el.querySelector('.gx-lv[data-id="' + id + '"] .ctl-stp'); if (n) n.focus(); } return; }
      if (!e.target.classList.contains('gx-rname')) return;      // the recipe name: Return saves, Escape cancels, other keys stay out of the page's shortcuts
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); recipeAct('savego'); } else if (e.key === 'Escape') { e.preventDefault(); recipeAct('savecancel'); }
    });
    // steps: a click goes off → 1 → 2 → 3 → off. Press and draw across a row: each step takes the height of the pointer
    // (top: full, bottom: off). Alt (or a right-button drag) rubs out.
    el.addEventListener('contextmenu', (e) => { if (e.target.closest('.gx-steps')) e.preventDefault(); });
    el.addEventListener('pointerdown', (e) => {
      const st = e.target.closest('.gx-st'); if (!st || (e.button !== 0 && e.button !== 2)) return;
      e.preventDefault();
      const row = st.parentNode, id = st.closest('.gx-leaf').dataset.id, cells = [...row.children], x0 = e.clientX, y0 = e.clientY, i0 = +st.dataset.s, v0 = +st.dataset.v;
      const erase = e.altKey || e.button === 2, s0 = JSON.parse(JSON.stringify(cst())), p = pat(s0, id);
      let drawing = false, last = null;
      const show = (i) => { const c = cells[i]; c.dataset.v = p[i]; c.firstChild.style.height = Math.round(p[i] / 3 * 100) + '%'; };
      const at = (ev) => {
        const r = row.getBoundingClientRect(), i = Math.max(0, Math.min(NSTEP - 1, Math.floor((ev.clientX - r.left) / r.width * NSTEP)));
        const v = erase ? 0 : Math.max(0, Math.min(3, Math.ceil((1 - (ev.clientY - r.top) / r.height) * 3.4 - 0.4)));
        return [i, v];
      };
      const paint = (ev) => {
        const [i, v] = at(ev);
        if (last) { const [li, lv] = last, n = Math.abs(i - li); for (let k = 1; k <= n; k++) { const j = li + Math.sign(i - li) * k; p[j] = Math.round(lv + (v - lv) * k / n); show(j); } }
        p[i] = v; show(i); last = [i, v];
      };
      el.dataset.edit = '1'; row.setPointerCapture(e.pointerId);
      const move = (ev) => { if (!drawing && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 4) { drawing = true; paint(e); } if (drawing) paint(ev); };
      const up = () => {
        row.removeEventListener('pointermove', move); row.removeEventListener('pointerup', up); row.removeEventListener('pointercancel', up);
        delete el.dataset.edit;
        if (!drawing) p[i0] = erase ? 0 : (v0 + 1) % 4;
        s0.p[id] = p.join(''); cset(s0); drawChain();
      };
      row.addEventListener('pointermove', move); row.addEventListener('pointerup', up); row.addEventListener('pointercancel', up);
    });
  }
  function buildSeq(el) { seqEl = el; el.className = 'gx-chain gx-seq'; wire(el); drawChain(); }
  function buildLooks(el) { looksEl = el; el.className = 'gx-chain gx-looks'; wire(el); drawChain(); }
  function buildChain(el) {
    chainEl = el; el.className = 'gx-chain gx-layers';
    wire(el); drawChain();
    const flat = () => { const g = el.closest('.ctl-group'); if (!g) return false; g.classList.add('gx-flat', 'ctl-open'); const hd = g.querySelector('.ctl-ghead'); if (hd) hd.setAttribute('aria-expanded', 'true'); return true; };
    if (!flat()) requestAnimationFrame(flat);
    // layers: drag one by its grip (or its name line) to a new place; a line shows where it lands
    el.addEventListener('pointerdown', (e) => {
      const node = e.target.closest('.gx-node'); if (!node || e.button) return;
      if (!e.target.closest('.gx-ghead') || e.target.closest('button')) return;
      e.preventDefault();
      const nodes = [...el.querySelectorAll('.gx-node')], from = nodes.indexOf(node), y0 = e.clientY;
      let to = from, moved = false;
      el.dataset.drag = '1'; node.classList.add('gx-drag'); node.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const dy = ev.clientY - y0; if (Math.abs(dy) > 3) moved = true;
        node.style.transform = 'translateY(' + dy + 'px)';
        to = 0; nodes.forEach((n, i) => { if (n === node) return; const r = n.getBoundingClientRect(); if (ev.clientY > r.top + r.height / 2) to = i < from ? i + 1 : i; });
        if (to > from) to = Math.min(to, nodes.length - 1);
        nodes.forEach((n, i) => n.classList.toggle('gx-dropline', n !== node && ((to < from && i === to) || (to > from && i === to))));
        nodes.forEach((n) => n.classList.toggle('gx-dropbelow', n.classList.contains('gx-dropline') && to > from));
      };
      const up = () => {
        node.removeEventListener('pointermove', move); node.removeEventListener('pointerup', up); node.removeEventListener('pointercancel', up);
        nodes.forEach((n) => { n.classList.remove('gx-dropline', 'gx-dropbelow'); }); node.style.transform = ''; node.classList.remove('gx-drag'); delete el.dataset.drag;
        if (moved && to !== from) { const o = nodes.map((n) => n.dataset.stage); o.splice(to, 0, o.splice(from, 1)[0]); writeOrder(o); }
        drawChain();
      };
      node.addEventListener('pointermove', move); node.addEventListener('pointerup', up); node.addEventListener('pointercancel', up);
    });
  }

  function buildPads(el) {
    padsEl = el; el.className = 'gx-pads';
    el.innerHTML = FEATS.map((f, i) => '<button type="button" class="gx-pad" data-f="' + f[0] + '" aria-pressed="false"><span>' + f[1] + '</span><span class="gx-key">' + (i + 1) + '</span></button>').join('');
    el.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.gx-pad'); if (!b) return;
      e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {}
      press('pad' + e.pointerId, b.dataset.f, 'hand');
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => el.addEventListener(t, (e) => lift('pad' + e.pointerId, 'hand')));
    padState = ''; updatePads();
  }
  let MIX_KEY = 'g';
  W.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || !panel) return;
    const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    const k = String(e.key).toLowerCase(), by = e.isTrusted ? 'hand' : 'replay';
    if (/^[1-8]$/.test(k)) press('key' + k, FEATS[+k - 1][0], by);
    else if (k === MIX_KEY) press('key' + k, 'cut', by);
  });
  W.addEventListener('keyup', (e) => {
    const k = String(e.key).toLowerCase(), by = e.isTrusted ? 'hand' : 'replay';
    if (/^[1-8]$/.test(k) || k === MIX_KEY) lift('key' + k, by);
  });
  W.addEventListener('blur', () => Object.keys(G.presses).forEach((k) => lift(k, 'hand')));

  const CSS = [
    '.ctl-panel .gx-pads{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:4px 0 12px}',
    '.ctl-panel .gx-pads .gx-pad{appearance:none;-webkit-appearance:none;position:relative;display:flex;flex-direction:column;justify-content:flex-end;align-items:flex-start;',
    'height:56px!important;min-height:0!important;padding:8px 9px!important;margin:0;border-radius:var(--ctl-r-band,7px);border:1px solid var(--ctl-line)!important;',
    'background:none!important;box-shadow:none!important;color:var(--ctl-ink);font:500 12.5px/1.15 var(--ctl-font)!important;text-align:left;cursor:pointer;touch-action:none;-webkit-user-select:none;user-select:none}',
    '.ctl-panel .gx-pads .gx-pad:hover{background:var(--ctl-section)!important}',
    '.ctl-panel .gx-pads .gx-pad[aria-pressed="true"]{background:var(--ctl-band)!important;border-color:var(--ctl-accent)!important}',
    '.ctl-panel .gx-pads .gx-pad:focus-visible{outline:2px solid var(--ctl-accent);outline-offset:1px}',
    // [gallery] the chain's views, in the quiet look's own terms: hairlines, dots and words, the small switch, square steps
    '.ctl-panel .gx-chain{--gx-line:color-mix(in srgb,var(--th-ink,#fff) 10%,transparent);--gx-dim:var(--qs-dim,var(--ctl-dim));display:flex;flex-direction:column;align-items:stretch;margin:2px 0 12px;-webkit-user-select:none;user-select:none}',
    '.ctl-panel .gx-chain .gx-ctop{display:flex;gap:6px;align-items:center;justify-content:flex-end;margin-bottom:10px}',
    '.ctl-panel .gx-chain .gx-ctop .gx-hint{margin-right:auto}',
    '.ctl-panel .gx-chain .gx-save{display:flex;gap:6px;margin-bottom:8px}',
    '.ctl-panel .gx-chain .gx-rname{flex:1;min-width:0;height:28px;box-sizing:border-box;background:color-mix(in srgb,var(--th-ink) 7%,transparent);border:0;border-radius:4px;color:var(--th-ink);font:400 12.5px/1 var(--ctl-font);padding:0 9px}',
    '.ctl-panel .gx-chain .gx-recipes{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:12px}',
    '.ctl-panel .gx-chain .gx-rc{display:inline-flex;align-items:center;gap:0}',
    '.ctl-panel .gx-chain .gx-rio{display:flex;flex-basis:100%;justify-content:flex-end;align-items:center;gap:6px}',
    '.ctl-panel .gx-chain .gx-recipes>.gx-hint{flex:0 0 auto;margin-right:4px}',
    '.ctl-panel .gx-chain .gx-rio .gx-hint{order:-1;margin-right:auto}',
    '.ctl-panel .gx-chain .gx-ctop .gx-rio{flex-basis:auto;display:contents}',
    '.ctl-panel .gx-chain .gx-del{color:#ff8a7a!important}',
    '.ctl-panel .gx-chain .gx-hint{flex:1;min-width:0;font:400 12px/1.2 var(--ctl-font);color:var(--gx-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.ctl-panel .gx-chain .gx-empty{font:400 12.5px/1.45 var(--ctl-font);color:var(--gx-dim);padding:6px 0}',
    // the kit's soft buttons
    '.ctl-panel .gx-chain button.gx-b{appearance:none;-webkit-appearance:none;flex:none;height:26px!important;min-height:0!important;padding:0 10px!important;margin:0;border:0!important;border-radius:4px!important;box-shadow:none!important;font:400 12px/1 var(--ctl-font)!important;background:color-mix(in srgb,var(--th-ink) 7%,transparent)!important;color:color-mix(in srgb,var(--th-ink) 72%,transparent)!important;cursor:pointer}',
    '.ctl-panel .gx-chain button.gx-b:hover{background:color-mix(in srgb,var(--th-ink) 12%,transparent)!important;color:var(--th-ink)!important}',
    '.ctl-panel .gx-chain .gx-x{appearance:none;-webkit-appearance:none;width:22px!important;height:22px!important;min-height:0!important;padding:0!important;margin:0;flex:none;border:0!important;background:none!important;box-shadow:none!important;cursor:pointer;position:relative}',
    '.ctl-panel .gx-chain .gx-x:before,.ctl-panel .gx-chain .gx-x:after{content:"";position:absolute;left:6px;top:10.5px;width:9px;height:1px;background:var(--gx-dim);transform:rotate(45deg)}',
    '.ctl-panel .gx-chain .gx-x:after{transform:rotate(-45deg)}',
    '.ctl-panel .gx-chain .gx-x:hover:before,.ctl-panel .gx-chain .gx-x:hover:after{background:var(--th-ink)}',
    // names: a link to their tab, lit while they play
    '.ctl-panel .gx-chain button.gx-go{appearance:none;-webkit-appearance:none;min-height:0!important;height:auto!important;padding:0!important;margin:0;border:0!important;background:none!important;box-shadow:none!important;font:inherit!important;color:inherit;cursor:pointer;text-align:left}',
    '.ctl-panel .gx-chain button.gx-go:hover{text-decoration:underline;text-underline-offset:3px}',
    '.ctl-panel .gx-chain .gx-name{flex:none;font:400 13.5px/1.2 var(--ctl-font);color:var(--th-ink)}',
    '.ctl-panel .gx-chain .gx-hit>.ctl-kseg2>.ctl-klbl .gx-name,.ctl-panel .gx-chain .gx-ghead.gx-hit>.gx-name{color:var(--qs-tint,var(--th-accent))}',
    // Layers: Picture, the layers, Screen; a hairline between them
    '.ctl-panel .gx-chain .gx-end{font:400 11px/1 var(--ctl-font);color:var(--gx-dim);letter-spacing:.06em;text-transform:uppercase;padding:4px 0 8px}',
    '.ctl-panel .gx-chain .gx-end:last-child{padding:10px 0 0;border-top:1px solid var(--gx-line)}',
    '.ctl-panel .gx-chain .gx-node{position:relative;border-top:1px solid var(--gx-line);padding:9px 0 9px;background:var(--th-panel-bottom,transparent)}',
    '.ctl-panel .gx-chain .gx-node.gx-drag{z-index:2;box-shadow:0 6px 18px rgba(0,0,0,.35)}',
    '.ctl-panel .gx-chain .gx-node.gx-dropline:before{content:"";position:absolute;left:0;right:0;top:-1px;height:2px;background:var(--qs-tint,var(--th-accent))}',
    '.ctl-panel .gx-chain .gx-node.gx-dropbelow:before{top:auto;bottom:-1px}',
    '.ctl-panel .gx-chain .gx-ghead{display:flex;align-items:center;gap:10px;min-height:22px;cursor:grab;touch-action:none}',
    '.ctl-panel .gx-chain .gx-grip{width:6px;height:12px;flex:none;color:var(--gx-dim);background:radial-gradient(circle,currentColor 1px,transparent 1.5px) 0 0/3px 4px}',
    '.ctl-panel .gx-chain .gx-off>.gx-ghead>.gx-name,.ctl-panel .gx-chain .gx-off .gx-fxlist{opacity:.45}',
    '.ctl-panel .gx-chain .gx-tg{display:inline-flex!important;flex:none;width:auto!important;min-height:0!important;padding:0!important;margin:0!important;border:0!important;background:none!important}',
    '.ctl-panel .gx-chain .gx-tg button.ctl-knob{appearance:none;-webkit-appearance:none;display:block;min-height:0!important;padding:0!important;margin:0!important;border:0!important;box-shadow:none!important;font-size:0}',
    '.ctl-panel .gx-chain .gx-fxlist{padding:4px 0 0 16px}',
    // [gallery] the Glitch layer's fold, a small chevron after its name
    '.ctl-panel .gx-chain .gx-fold{all:unset;cursor:pointer;flex:none;width:18px;height:18px;margin-left:-6px;display:grid;place-items:center;color:var(--gx-dim)}',
    '.ctl-panel .gx-chain .gx-fold:hover{color:var(--th-ink)}',
    '.ctl-panel .gx-chain .gx-fold:before{content:"";width:5px;height:5px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg) translate(-1px,-1px);transition:transform .15s}',
    '.ctl-panel .gx-chain .gx-fold[aria-expanded=false]:before{transform:rotate(-45deg)}',
    '.ctl-panel .gx-chain .gx-ghead .gx-hint{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    // [gallery] the Layers tab is only the stack: its group has no head to fold, and is always open
    '.ctl-panel .ctl-group.gx-flat>.ctl-ghead{display:none}',
    '.ctl-panel .ctl-group.gx-flat>.ctl-ginfo{left:-5px;right:auto;top:4px}',
    '.ctl-panel .ctl-group.gx-flat .ctl-ginfo-text{text-indent:24px;margin-top:6px}',   // its (i) at the start of the recipe buttons' line
    // the kit's dot lists, laid out for these views
    '.ctl-panel .gx-chain .gx-dots{grid-column:auto;width:auto;min-height:0;border:0!important;margin:0;background:none}',
    '.ctl-panel .gx-chain .gx-dots.qs-many{padding:8px 0 4px}',
    '.ctl-panel .gx-chain .gx-dots.qs-many>.ctl-klbl .gx-name{font-size:12.5px;color:var(--gx-dim)}',
    '.ctl-panel .gx-chain .gx-dots .ctl-seg button.gx-hit{color:var(--qs-tint,var(--th-accent))!important}',
    '.ctl-panel .gx-chain.gx-looks .gx-dots{padding-top:2px}',
    '.ctl-panel.qs .gx-chain .gx-dots .ctl-seg button[aria-checked="true"]::before{background:var(--qs-tint,var(--th-accent))!important}',
    '.ctl-panel.qs .gx-chain.gx-seq .gx-dots.qs-many>.ctl-klbl{color:var(--gx-dim)!important;font-size:12.5px!important;margin:0 0 6px!important}',
    // Rhythm › Sequencer: a row for each thing, its Plays on the name's line, under it its steps, or its level (and its hits)
    '.ctl-panel .gx-chain.gx-seq .gx-leaf{border-top:1px solid var(--gx-line);padding:6px 0 10px}',
    '.ctl-panel .gx-chain.gx-seq .gx-leaf.gx-off{opacity:.45}',
    '.ctl-panel .gx-chain .gx-phead{display:flex;align-items:center;gap:10px;min-height:24px}',
    '.ctl-panel .gx-chain .gx-phead .gx-name{font-size:14px;color:var(--th-ink,#fff)}',
    '.ctl-panel .gx-chain .gx-phead .gx-hint{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.ctl-panel .gx-chain.gx-play .gx-leaf:first-child{border-top:0;padding-top:0}',
    '.ctl-panel .gx-chain.gx-play .gx-leaf.gx-off{opacity:1}',
    '.ctl-panel .gx-chain.gx-play .gx-leaf.gx-off .gx-name{opacity:.5}',
    '.ctl-panel .gx-chain .gx-patrow{display:flex;align-items:center;gap:10px;margin-top:4px}',
    '.ctl-panel .gx-chain .gx-steps{flex:1;display:grid;grid-template-columns:repeat(16,minmax(0,1fr));gap:2px;height:30px;touch-action:none;cursor:crosshair}',
    '.ctl-panel .gx-chain .gx-st{position:relative;display:block;background:color-mix(in srgb,var(--th-track,#444) 55%,transparent);cursor:crosshair;touch-action:none}',
    '.ctl-panel .gx-chain .gx-st:nth-child(4n+1){background:var(--th-track,#444)}',
    '.ctl-panel .gx-chain .gx-st i{position:absolute;left:0;right:0;bottom:0;background:var(--qs-tint,var(--th-fill))}',
    '.ctl-panel .gx-chain .gx-st.gx-now{outline:1px solid var(--th-ink);outline-offset:-1px}',
    '.ctl-panel .gx-chain .gx-st.gx-now i{background:var(--th-ink)}',
    '.ctl-panel .gx-chain .gx-lv{padding:2px 0 0;min-height:26px}',
    '.ctl-panel .gx-chain .gx-lv>.ctl-klbl{color:var(--gx-dim)!important;font-size:12.5px!important}',
    // the glitch's many tabs: one strip that scrolls sideways (wheel or drag), faded on the side that has more
    '.ctl-panel[data-sec="fx"] .ctl-tabs{flex-wrap:nowrap;-webkit-mask-image:none;mask-image:none;scroll-behavior:smooth}',
    '.ctl-panel[data-sec="fx"] .ctl-tabs.gx-tr{-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 36px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 36px),transparent)}',
    '.ctl-panel[data-sec="fx"] .ctl-tabs.gx-tl{-webkit-mask-image:linear-gradient(90deg,transparent,#000 36px);mask-image:linear-gradient(90deg,transparent,#000 36px)}',
    '.ctl-panel[data-sec="fx"] .ctl-tabs.gx-tl.gx-tr{-webkit-mask-image:linear-gradient(90deg,transparent,#000 36px,#000 calc(100% - 36px),transparent);mask-image:linear-gradient(90deg,transparent,#000 36px,#000 calc(100% - 36px),transparent)}',
    '.ctl-panel[data-sec="fx"] .ctl-tab{flex:none!important}',
    '.ctl-panel .gx-pads .gx-key{position:absolute;top:6px;right:8px;font:400 10px/1 var(--ctl-font);color:var(--ctl-dim);font-variant-numeric:tabular-nums}',
  ].join('');
  // [gallery] the FX tab strip: the wheel scrolls it sideways, the chosen tab is brought into view, fades show there is more
  if (!window.__gxTabs) {
    window.__gxTabs = 1;
    const strip = (t) => t && t.closest && t.closest('.ctl-panel[data-sec="fx"] .ctl-tabs');
    const fade = (el) => { if (!el) return; const m = el.scrollWidth - el.clientWidth; el.classList.toggle('gx-tl', el.scrollLeft > 2); el.classList.toggle('gx-tr', m > 2 && el.scrollLeft < m - 2); };
    const all = () => document.querySelectorAll('.ctl-panel .ctl-tabs').forEach((el) => { el.classList.remove('gx-tl', 'gx-tr'); if (el.closest('.ctl-panel[data-sec="fx"]')) { fade(el); const a = el.querySelector('.ctl-tab[aria-selected="true"]'); if (a && (a.offsetLeft < el.scrollLeft || a.offsetLeft + a.offsetWidth > el.scrollLeft + el.clientWidth)) el.scrollLeft = a.offsetLeft - 24; } });
    document.addEventListener('wheel', (e) => { const el = strip(e.target); if (!el || el.scrollWidth <= el.clientWidth) return; const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (!d) return; e.preventDefault(); el.style.scrollBehavior = 'auto'; el.scrollLeft += d; el.style.scrollBehavior = ''; }, { passive: false, capture: true });
    document.addEventListener('scroll', (e) => { if (strip(e.target) === e.target) fade(e.target); }, true);
    document.addEventListener('click', () => setTimeout(all, 0), true);
    window.addEventListener('resize', all);
    new MutationObserver(() => all()).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-sec', 'aria-selected'] });
  }

  /* ------------------------------------------------ from Spectrogram: the controls */
  const DM_GROUP = { name: 'Datamosh', rows: [
    { type: 'note', text: 'The picture behaves like a video file with its keyframes torn out: the old picture sticks and gets dragged along by the new motion, melting into the next shot. Best with motion. Kicks come from a trigger whose reaction is Glitch kick; the Datamosh pad (8) moshes by hand.' },
    ch('gx_dmon', 'Datamosh', 'off', [['off', 'Off'], ['on', 'On']]),
    ch('gx_dmwhen', 'Mosh comes', 'kick', [['kick', 'On kicks'], ['cut', 'On glitch cuts'], ['always', 'Always'], ['hand', 'By hand (8)']], 'On camera cuts: the classic, the old shot melts into the new one. Always: it never clears, only block refresh brings the picture back. M moshes by hand in any mode.'),
    sl('gx_dmevery', 'Every', 1, 8, 1, 1, (v) => Math.round(v) + (v > 1 ? ' kicks' : ' kick'), '', { lfo: false }),
    sl('gx_dmlen', 'Length', 0.2, 10, 0.05, 2.5, secs, 'How long a mosh lasts before the clean picture comes back.'),
    sl('gx_dmfade', 'Fade back', 0, 1, 0.01, 0.3, offOr(pct), 'The share of the length spent melting back to clean. Off: it snaps back.'),
    sl('gx_dmamt', 'Amount', 0, 1, 0.01, 1, pct),
    sl('gx_dmgain', 'Push', 0, 4, 0.01, 1.5, times, 'How hard the stale picture is dragged by the motion. Above 1 it overshoots and smears.'),
    sl('gx_dmres', 'Bleed', 0, 1, 0.01, 0.12, offOr(pct), 'How much of the real new picture leaks into the mosh each frame. Low: the old picture lingers.'),
    sl('gx_dmrefresh', 'Block refresh', 0, 1, 0.01, 0.05, offOr(pct), 'The share of blocks a second that snap back clean, in squares.'),
    sl('gx_dmstick', 'Stuck blocks', 0, 1, 0.01, 0.15, offOr(pct), 'Blocks that never move during a mosh.'),
    ch('gx_dmblock', 'Block size', 16, [[8, '8 px'], [16, '16 px'], [32, '32 px']], 'The size of the squares motion is found in. Bigger: chunkier, cheaper.'),
  ] };
  const glReset = (p) => GLITCH_TAB.groups.forEach((g) => g.rows.forEach((r) => { if (r.k && r.k !== 'gx_tap') p.set(r.k, r.value); if (r.colors) r.colors.forEach((c) => p.set(c.k, c.value)); }));
  const pxf = (v) => Math.round(v) + ' px', isSh = (v, s) => v.gx_glshape === s || v.gx_glshape === 'mix';   // [gallery] frame sizes
  const beatsF = (v) => (v < 0.995 ? v.toFixed(2) : v.toFixed(v % 1 ? 2 : 0)) + (Math.abs(v - 1) < 0.005 ? ' beat' : ' beats');   // [gallery] outline times
  const GLITCH_TAB = { id: 'cfx-glitch', name: 'Glitch', groups: [
      GFX_GROUP,
      DM_GROUP,
      { name: 'Cuts', rows: [
        { type: 'note', text: 'A frame splits the picture into inside and outside, and every cut gives each side a new treatment, with stretched bars of the picture laid over it. Flashing can be uncomfortable, and can trigger seizures in people with photosensitive epilepsy: Safe flashing keeps big bright cuts to three a second, and it slows right down if your system is set to reduce motion.' },
        { type: 'buttons', buttons: [{ label: 'Glitch defaults', onClick: (p) => glReset(p) }] },
        ch('gx_glon', 'Glitch', 'off', [['off', 'Off'], ['on', 'On']]), sl('gx_glbreak', 'Break', 0, 2, 0.01, 1, (v) => '×' + v.toFixed(2), 'How hard every effect hits: warp depth, smear and split distances, strip shifts, how many slices, jitter, edge glow. ×1: as each is set. Nothing fades.'),
          sl('gx_glamt', 'Show', 0, 1, 0.01, 1, pct, 'How much of the glitch shows. Below full it breaks through in blocks, sharp, a new scatter every sixteenth.'),
          Object.assign(ch('gx_glshowhow', 'Shows as', 'blocks', [['blocks', 'Blocks'], ['fade', 'Fade']], 'Blocks: pieces of glitch, the rest of the picture clean. Fade: the glitch see-through, as before.'), { when: (v) => v.gx_glamt < 1 }),
          Object.assign(sl('gx_gldisspx', 'Block size', 1, 64, 1, 6, (v) => Math.round(v) + ' px'), { when: (v) => v.gx_glamt < 1 && v.gx_glshowhow !== 'fade' }),
        ch('gx_glsync', 'Cuts come', 'free', [['free', 'At a rate'], ['beat', 'On the beat'], ['kick', 'On kicks']], 'On kicks: each kick releases a burst of cuts at the Rate. Kicks come from Time & motion (or K by hand).'), sl('gx_glrate', 'Rate', 0.5, 30, 0.1, 11, (v) => v.toFixed(1) + ' /s', 'Cuts a second. The recording runs at about 12.'),
        sl('gx_glkickn', 'Cuts per kick', 1, 16, 1, 3, (v) => v.toFixed(0), 'How many cuts each kick releases, one after another at the Rate.'),
        ch('gx_glkickrest', 'Between kicks', 'clean', [['clean', 'Clean picture'], ['hold', 'Hold the last cut']]),
        sl('gx_glkicktail', 'Linger', 0, 1, 0.01, 0.2, offOr(pct), 'How long the last cut of a burst stays before the picture comes back clean.'),
        ch('gx_glevery', 'Every', 0.25, [[0.0625, '1/16'], [0.125, '1/8'], [0.25, '¼ beat'], [0.5, '½ beat'], [1, 'Beat'], [4, 'Bar']]),
        sl('gx_glhold', 'Hold', 0, 0.95, 0.01, 0.25, offOr(pct), 'The chance a cut runs on through the next step, so some states linger.'),
        ch('gx_glfreeze', 'Freeze this cut', 'off', [['off', 'Off'], ['on', 'On']], 'Keeps the current cut on screen while you tune the rest.'),
        ch('gx_glsafe', 'Safe flashing', 'on', [['off', 'Off'], ['on', 'On']], 'On: no more than three bright cuts (a white or negative field) a second.')] },
      { name: 'Build', rows: [
        { type: 'note', text: 'Intensity climbs through stages, so a track can start with just the frame: Frame (crushed and black), then Negative and blue, Slices, Bars, Smear and split, Warp and rainbow, and White at the peak. Each layer opens at its stage and grows to its full chance at the top. Calm stretches also cut less often. The build counts bars at the panel tempo, so set or tap the tempo first.', when: { gx_glon: 'on' } },
        ch('gx_glbuild', 'Intensity', 'build', [['build', 'Builds up'], ['manual', 'By hand'], ['full', 'Always full']]),
        sl('gx_glint', 'Intensity', 0, 1, 0.01, 0.3, pct, 'By hand: the level to hold. Its LFO button can move it with the music.'),
        sl('gx_glbuildlen', 'Build length', 1, 64, 1, 16, (v) => v.toFixed(0) + (v > 1 ? ' bars' : ' bar'), 'Bars from the frame alone to the peak.'),
        ch('gx_glbuildshape', 'Then', 'drop', [['drop', 'Drop and build again'], ['wave', 'Come back down'], ['hold', 'Stay at the peak']]),
        ch('gx_glbuildsteps', 'Climb', 'steps', [['steps', 'In stages'], ['smooth', 'Smoothly']], 'In stages: each step of the build lands on the bar, so new layers arrive together.'),
        sl('gx_glcalm', 'Calm slowdown', 0, 3, 0.05, 1.5, (v) => v < 0.01 ? 'off' : '÷' + Math.pow(2, v).toFixed(1), 'How much slower cuts come at the bottom of the build. At the peak they run at the full rate.'),
        { type: 'buttons', when: { gx_glon: 'on' }, buttons: [{ label: 'Restart build', onClick: () => Glitch.restart() }, { label: 'Jump to peak', onClick: () => Glitch.peak() }] }] },
      { name: 'Frame', rows: [
        Object.assign(sl('gx_glw', 'Width', 0.1, 1, 0.01, 0.7, pct), { when: () => false }), Object.assign(sl('gx_glh', 'Height', 0.1, 1, 0.01, 0.67, pct), { when: () => false }),
        sl('gx_glx', 'Across', 0, 1, 0.01, 0.52, pct), sl('gx_gly', 'Up', 0, 1, 0.01, 0.49, pct),
          /* [gallery] the frame's shape */
          ch('gx_glshape', 'Shape', 'rect', [['rect', 'Rectangle'], ['circle', 'Circle'], ['pillx', 'Pill across'], ['pilly', 'Pill upright'], ['cross', 'Cross shape'], ['mix', 'Mixed']], 'The frame\'s shape. Each shape keeps its own size. Pills: round ends. Cross: two bars with square corners. Mixed: each cut picks one, at its own size.'),
          Object.assign(sl('gx_glrw', 'Width', 20, 2400, 1, 960, pxf, 'The rectangle\'s width.'), { when: (v) => isSh(v, 'rect') && !(v.gx_glbarsn > 1.5 && v.gx_glbarsdir !== 'flat') }),
          Object.assign(sl('gx_glrh', 'Height', 20, 1600, 1, 600, pxf, 'The rectangle\'s height.'), { when: (v) => isSh(v, 'rect') && !(v.gx_glbarsn > 1.5 && v.gx_glbarsdir === 'flat') }),
          Object.assign(sl('gx_glcd', 'Diameter', 20, 1600, 1, 560, pxf, 'The circle\'s size.'), { when: (v) => isSh(v, 'circle') }),
          Object.assign(sl('gx_glpl', 'Pill length', 40, 2400, 1, 900, pxf, 'Both pills, end to end.'), { when: (v) => isSh(v, 'pillx') || isSh(v, 'pilly') }),
          Object.assign(sl('gx_glpt', 'Pill thickness', 10, 800, 1, 240, pxf), { when: (v) => isSh(v, 'pillx') || isSh(v, 'pilly') }),
          Object.assign(sl('gx_glxs', 'Cross size', 40, 1600, 1, 640, pxf, 'The cross, arm tip to arm tip.'), { when: (v) => isSh(v, 'cross') }),
          Object.assign(sl('gx_glxa', 'Arm width', 10, 800, 1, 200, pxf, 'How thick the cross\'s arms are.'), { when: (v) => isSh(v, 'cross') }),
          Object.assign(sl('gx_glbarsn', 'Split into', 1, 12, 1, 1, (v) => (v < 1.5 ? 'Whole' : Math.round(v) + ' bars'), 'The rectangle as a row of bars: each Bar width wide, Gap apart. Their length is the rectangle\'s Height (Width when lying flat).'), { when: (v) => v.gx_glshape === 'rect' || v.gx_glshape === 'mix' }),
          Object.assign(ch('gx_glbarsdir', 'Bars run', 'up', [['up', 'Upright'], ['flat', 'Lying flat']]), { when: (v) => (v.gx_glshape === 'rect' || v.gx_glshape === 'mix') && v.gx_glbarsn > 1.5 }),
          Object.assign(sl('gx_glbarsgap', 'Gap', 0, 2, 0.01, 0.5, pct), { when: () => false }),
          Object.assign(sl('gx_glbarw', 'Bar width', 4, 600, 1, 80, pxf), { when: (v) => isSh(v, 'rect') && v.gx_glbarsn > 1.5 }),
          Object.assign(sl('gx_glbargap', 'Gap', 0, 600, 1, 60, pxf, 'The space between bars. The bars keep their width: the gap spreads them apart.'), { when: (v) => isSh(v, 'rect') && v.gx_glbarsn > 1.5 }),
          Object.assign(sl('gx_glbarblink', 'Bars blink', 0, 0.9, 0.01, 0, offOr(pct), 'Bars switch off and on by themselves, on the beat. How many are off at a time.'), { when: (v) => isSh(v, 'rect') && v.gx_glbarsn > 1.5 }),
          Object.assign(ch('gx_glbarblinkr', 'Blink every', '0.5', [['0.25', '¼ beat'], ['0.5', '½ beat'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar']]), { when: (v) => isSh(v, 'rect') && v.gx_glbarsn > 1.5 && v.gx_glbarblink > 0 }),
          Object.assign(ch('gx_glbarblinkway', 'Blink way', 'rnd', [['rnd', 'Each its own'], ['chase', 'Chase'], ['alt', 'Odd and even']], 'Each its own: every bar on its own random rhythm. Chase: the lit bars walk along the row. Odd and even: they take turns.'), { when: (v) => isSh(v, 'rect') && v.gx_glbarsn > 1.5 && v.gx_glbarblink > 0 }),
          Object.assign(sl('gx_glcrossw', 'Arm width', 0.05, 1, 0.01, 0.34, pct), { when: () => false }),
          Object.assign(sl('gx_glturn', 'Turn', 0, 90, 1, 0, (v) => Math.round(v) + '°', 'The cross turned.'), { when: (v) => v.gx_glshape === 'cross' || v.gx_glshape === 'mix' }),
          Object.assign(sl('gx_glturnrnd', 'Random turn', 0, 1, 0.01, 0, offOr(pct), 'Each cut turns the cross a little more or less, up to 45° either way.'), { when: (v) => v.gx_glshape === 'cross' || v.gx_glshape === 'mix' }),
          sl('gx_glnoframe', 'No frame', 0, 1, 0.01, 0, offOr(pct), 'The chance a cut has no frame at all: the whole picture is the outside, with the outside\'s look and what is set to Outside the frame. No edge, no torn slices.'),   /* [gallery] */
          /* [gallery] what the inside shows */
          ch('gx_glinside', 'Inside shows', 'as', [['as', 'As it is'], ['zoom', 'Zoomed in'], ['whole', 'The whole picture'], ['mirror', 'Mirrored'], ['flip', 'Upside down'], ['tile', 'Tiled'], ['away', 'From elsewhere'], ['mix', 'Mixed']], 'What the picture inside the frame is, before its treatment. The whole picture: shrunk to fill the frame. Tiled: the whole picture repeated. From elsewhere: another part of the picture, a new one each cut. Mixed: each cut picks one.'),
          Object.assign(sl('gx_glzoom', 'Zoom', 1.2, 8, 0.1, 2, (v) => v.toFixed(1) + '×'), { when: (v) => v.gx_glinside === 'zoom' || v.gx_glinside === 'mix' }),
          Object.assign(sl('gx_gltiles', 'Tiles across', 2, 8, 1, 3, (v) => String(Math.round(v))), { when: (v) => v.gx_glinside === 'tile' || v.gx_glinside === 'mix' }),
          ch('gx_gloutside', 'Outside shows', 'as', [['as', 'As it is'], ['zoom', 'Zoomed in'], ['mirror', 'Mirrored'], ['flip', 'Upside down'], ['tile', 'Tiled'], ['away', 'From elsewhere'], ['mix', 'Mixed']], 'What the picture outside the frame is, before its treatment. Zoomed in: around the frame. Tiled: the whole picture repeated. From elsewhere: shifted, a new way each cut. Mixed: each cut picks one.'),   /* [gallery] */
          Object.assign(sl('gx_gloutzoom', 'Outside zoom', 1.2, 8, 0.1, 2, (v) => v.toFixed(1) + '×'), { when: (v) => v.gx_gloutside === 'zoom' || v.gx_gloutside === 'mix' }),
          Object.assign(sl('gx_glouttiles', 'Outside tiles', 2, 8, 1, 3, (v) => String(Math.round(v))), { when: (v) => v.gx_gloutside === 'tile' || v.gx_gloutside === 'mix' }),
        sl('gx_gljit', 'Jitter', 0, 1, 0.01, 0.3, offOr(pct), 'Each cut nudges the frame a little sideways and changes its size.'),
          ch('gx_glmove', 'Moves', 'cut', [['cut', 'Jumps'], ['slide', 'Slides'], ['land', 'Lands'], ['fly', 'Flies in'], ['mix', 'Mixed']], 'How a new frame gets to its place. Jumps: it is just there, as before. Slides: from where the last frame was. Lands: drops in from bigger. Flies in: from off the picture, a side each cut. Mixed: each cut picks.'),   /* [gallery] */
          Object.assign(sl('gx_glmovet', 'Move time', 0.05, 1.5, 0.01, 0.3, (v) => v.toFixed(2) + ' s', 'How long the move takes. When cuts come faster than this, each one starts from where the frame is.'), { when: (v) => v.gx_glmove !== 'cut' }),
          Object.assign(sl('gx_glmoveover', 'Overshoot', 0, 1, 0.01, 0.3, offOr(pct), 'Goes a little past its place and settles back. Off: eases in smoothly.'), { when: (v) => v.gx_glmove !== 'cut' }),
        sl('gx_gledge', 'Edge glow', 0, 3, 0.01, 0.45, offOr(times)), sl('gx_gledgew', 'Edge width', 0, 6, 0.1, 1.2, (v) => (v < 0.05 ? 'off' : v.toFixed(1) + ' px')),
        sl('gx_glbox', 'Letterbox', 0, 0.12, 0.001, 0.025, offOr(pct), 'A black bar across the top.'),
        sl('gx_glsplit', 'Torn slices', 0, 1, 0.01, 0.35, offOr(pct), 'The chance a cut tears narrow slices out of the frame.'),
        sl('gx_glslices', 'Slices, up to', 0, 8, 1, 5, (v) => (v < 0.5 ? 'None' : v.toFixed(0)), 'Each cut tears between one and this many slices.'),
        ch('gx_glslicemode', 'Slices show', 'mix', [['mix', 'Mixed'], ['through', 'The outside'], ['same', 'One crop, repeated'], ['elsewhere', 'Crops from elsewhere']], 'Mixed: each cut picks one. One crop, repeated: every slice is a copy of the same strip of the picture.'),
        ch('gx_glslicedir', 'Slices run', 'up', [['up', 'Upright'], ['flat', 'Lying flat'], ['mix', 'Mixed']], 'Upright: tall strips spread across the frame. Lying flat: wide strips spread up and down it. Mixed: some of each, in the same cut.'),   /* [gallery] */
        sl('gx_glslicew', 'Slice width', 0.003, 0.2, 0.001, 0.047, (v) => (v * 100).toFixed(1) + '%', 'How wide a slice is, against the picture\'s width.'),   /* [gallery] */
        sl('gx_glslicevar', 'Width variety', 0, 1, 0.01, 0.75, (v) => (v < 0.005 ? 'All the same' : pct(v)), 'All the same: every slice exactly Slice width. Up: some narrower, some wider.'),   /* [gallery] */
        ch('gx_glsliceonly', 'Frame with slices', 'stays', [['stays', 'Stays'], ['only', 'Only the slices']], 'Only the slices: when a cut tears slices, the frame itself disappears and just the slices show, with the inside\'s look.'),   /* [gallery] */
        sl('gx_glshift', 'Shifted copy', 0, 1, 0.01, 0.2, offOr(pct), 'The chance the picture inside the frame is shifted against the outside.')] },
      { name: 'Treatments', rows: [
        { type: 'note', text: 'How often each treatment is picked for the inside and the outside of the frame.', when: { gx_glon: 'on' } },
        sl('gx_glwsrc', 'Picture as it is', 0, 1, 0.01, 0.3, offOr(pct)), sl('gx_glwcrush', 'Crushed dark', 0, 1, 0.01, 0.9, offOr(pct)),
        sl('gx_glwneg', 'Negative', 0, 1, 0.01, 0.5, offOr(pct)), sl('gx_glwblue', 'Blue', 0, 1, 0.01, 0.5, offOr(pct)),
        sl('gx_glwblack', 'Black', 0, 1, 0.01, 0.8, offOr(pct)), sl('gx_glwwhite', 'White', 0, 1, 0.01, 0.15, offOr(pct)),
        sl('gx_glwheld', 'Held frame', 0, 1, 0.01, 0.2, offOr(pct), 'A frame caught at the start of the cut, frozen while the rest moves on.'),
        sl('gx_glwbars', 'Bars', 0, 1, 0.01, 0.25, offOr(pct)),
        sl('gx_gloutline', 'Outline only', 0, 1, 0.01, 0.12, offOr(pct), 'The chance a cut is all black but the frame’s glowing edge.'),
        sl('gx_glcrush', 'Crush depth', 0, 1, 0.01, 0.4, pct), sl('gx_glneg', 'Negative strength', 0, 1, 0.01, 0.3, pct)] },
      { name: 'Stretch bars', rows: [
        sl('gx_glstretch', 'Bars', 0, 1, 0.01, 0.65, offOr(pct), 'The chance a cut lays bars over part of the frame: one row of the picture stretched to its full height.'),
        ch('gx_glbandwhere', 'Where', 'mix', [['mix', 'Mixed'], ['outside', 'Outside the frame'], ['abovebelow', 'Above and below it'], ['all', 'Everywhere']]),
        sl('gx_glbandw', 'Band width', 0.1, 1, 0.01, 0.55, pct), sl('gx_glcolmin', 'Thinnest bar', 1, 12, 0.5, 1.5, (v) => v.toFixed(1) + ' px'), sl('gx_glcolmax', 'Widest bar', 2, 40, 0.5, 9, (v) => v.toFixed(1) + ' px'),
        sl('gx_glbarbright', 'Bar brightness', 0.2, 3, 0.01, 1.3, times, 'Bars take their colour from the row of the picture they are stretched from; this lifts them.'),
        sl('gx_glbartint', 'Blue tint', 0, 1, 0.01, 0, offOr(pct), 'Mixes the bars toward the blue ramp from the Colour group.'),
        sl('gx_glflick', 'Flicker', 0, 1, 0.01, 0.5, offOr(pct), 'Each bar blinks on and off on its own.'), sl('gx_glflickrate', 'Flicker rate', 0.5, 30, 0.1, 9, (v) => v.toFixed(1) + ' /s'),
        sl('gx_glstrobe', 'Band strobe', 0, 1, 0.01, 0.3, offOr(pct), 'How often a whole band of bars blinks out together.'), sl('gx_glstroberate', 'Strobe rate', 0.5, 20, 0.1, 6, (v) => v.toFixed(1) + ' /s', 'With Safe flashing on, bands strobe at most three times a second.'),
        sl('gx_glhlines', 'Sideways lines', 0, 1, 0.01, 0.2, offOr(pct), 'The chance a cut adds a few rows stretched sideways beside the frame.')] },
      { name: 'Warp and smear', rows: [
        { type: 'note', text: 'From the Pixel sort glitches. Each has its own chance per cut.', when: { gx_glon: 'on' } },
        sl('gx_glwarp', 'Warp', 0, 1, 0.01, 0.4, offOr(pct), 'The chance a cut pulls rows out sideways from a centre, past a line, harder the further they go.'),
        ch('gx_glwarpshape', 'Warp shape', 'mix', [['mix', 'Mixed'], ['rows', 'Rows pulled sideways'], ['pinch', 'Pinch / bulge'], ['wave', 'Wave']], 'Rows pulled sideways: the Pixel sort warp, subtle on a land already made of horizontal lines. Pinch / bulge: the picture sucked in or blown out round a point. Wave: a band of rows bent side to side. Mixed: each cut picks one.'),
        ch('gx_glwarpbuild', 'Warp comes', 'always', [['always', 'Any time'], ['build', 'Near the peak of the build']]),
        sl('gx_glwarpamt', 'Warp depth', 0, 1, 0.01, 0.7, pct), sl('gx_glwarpwob', 'Warp wobble', 0, 1.5, 0.01, 0.6, offOr(times)), sl('gx_glwarpin', 'Warp grows in', 0, 2, 0.01, 0, (v) => (v > 0 ? (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s') : 'off'), 'Each cut starts with no warp and you see it stretch to its depth over this time: quickly at first, then settling. Off: it is there at once, as before.'),   /* [gallery] */
          sl('gx_glwarpmove', 'Warp keeps moving', 0, 1, 0.01, 0, offOr(pct), 'After it has grown the warp goes on swaying: its depth breathes and its line and centre wander.'),
          sl('gx_glwarpbend', 'Warp bend', 0, 1, 0.01, 0.5, offOr(pct)),
          ch('gx_glwarpwhere', 'Warp where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the warp shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),   /* [gallery] */
        sl('gx_glsmear', 'Smear', 0, 1, 0.01, 0.3, offOr(pct), 'The chance a cut blurs the picture along its lines, with a ghost copy beside it.'),
        sl('gx_glsmearpx', 'Smear length', 2, 80, 1, 30, (v) => v.toFixed(0) + ' px'), sl('gx_glghost', 'Ghost', 0, 1, 0.01, 0.6, offOr(pct)), sl('gx_glghostd', 'Ghost distance', 0, 160, 1, 40, (v) => v.toFixed(0) + ' px'),
          sl('gx_glsmearin', 'Smear grows in', 0, 2, 0.01, 0, (v) => (v > 0 ? (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s') : 'off'), 'Each cut starts sharp: the smear stretches out and the ghost slides away from the picture over this time. Off: they are there at once, as before.'),   /* [gallery] */
          sl('gx_glsmearmove', 'Smear keeps moving', 0, 1, 0.01, 0, offOr(pct), 'After that the smear goes on swelling and shrinking, and the ghost keeps drifting further away.'),
          ch('gx_glsmearwhere', 'Smear where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the smear and its ghost shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),   /* [gallery] */
        sl('gx_glcsplit', 'Colour split', 0, 1, 0.01, 0.35, offOr(pct), 'The chance a cut pulls red and blue apart.'), sl('gx_glcsplitpx', 'Split distance', 0, 30, 0.5, 8, (v) => v.toFixed(1) + ' px'),
          ch('gx_glcsplitwhere', 'Split where', 'both', [['both', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the colour split shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),   /* [gallery] */
        sl('gx_glhsl', 'Sideways slices', 0, 1, 0.01, 0.3, offOr(pct), 'The chance a cut pushes strips of rows left and right.'),
        sl('gx_glhslh', 'Strip height', 2, 80, 1, 18, (v) => v.toFixed(0) + ' px'), sl('gx_glhslpx', 'Strip shift', 0, 300, 1, 90, (v) => v.toFixed(0) + ' px'),
          ch('gx_glhslwhere', 'Strips where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the sideways strips shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.')] },
      { name: 'Rainbow', rows: [
        { type: 'note', text: 'Shows only where the picture is glitched: bars, warps, smears, slices and strips.', when: { gx_glon: 'on' } },
        sl('gx_glrb', 'Rainbow', 0, 1, 0.01, 0.45, offOr(pct), 'The chance a cut turns its glitched parts to spectrum.'), sl('gx_glrbamt', 'Strength', 0, 1, 0.01, 0.8, pct),
        ch('gx_glrbwhere', 'Rainbow where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the rainbow shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),   /* [gallery] */
          sl('gx_glrbin', 'Rainbow grows in', 0, 2, 0.01, 0, (v) => (v > 0 ? (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s') : 'off'), 'Each cut starts without the rainbow and it floods in over this time. Off: it is there at once, as before.'),   /* [gallery] */
          ch('gx_glrbon', 'Rainbow on', 'glitched', [['glitched', 'Torn parts only'], ['inside', 'Inside the frame too']], 'Torn parts only: bars, warps, smears, slices and strips. Inside the frame too: the whole framed picture can turn to spectrum, even when nothing is torn.'),
        ch('gx_glrbbuild', 'Rainbow comes', 'always', [['always', 'Any time'], ['build', 'Near the peak of the build']], 'Near the peak: as in Confluence Glitch, it only opens in the top quarter of the build.'),
        sl('gx_glrbdark', 'Into the darks', 0, 1, 0.01, 0.6, pct, 'Lets the spectrum reach darker parts of the picture. The land is mostly dark, so the rainbow needs this to show.'),
        sl('gx_glrbbands', 'Bands', 0.5, 12, 0.1, 3, (v) => v.toFixed(1)), sl('gx_glrbdither', 'Dither', 0, 1, 0.01, 0.5, pct), sl('gx_glrbspeed', 'Drift', -5, 5, 0.05, 1, (v) => v.toFixed(2))] },
      { name: 'Texture', rows: [
        sl('gx_glstip', 'Stipple', 0, 1, 0.01, 0.35, offOr(pct), 'Breaks the picture into specks, like a point scan.'), sl('gx_glblocks', 'Blocks', 0, 1, 0.01, 0.15, offOr(pct), 'The chance a cut breaks parts of the picture into stuck blocks, like a damaged stream.'),
        sl('gx_glgrain', 'Grain', 0, 1, 0.01, 0.15, offOr(pct)),
          ch('gx_glstipwhere', 'Stipple where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the stipple shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),
          ch('gx_glblockswhere', 'Blocks where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the blocks shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),
          ch('gx_glgrainwhere', 'Grain where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the grain shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.')] },
      { name: 'Mosaic & panels', rows: [
        { type: 'note', text: 'Three effects on one uneven grid, rolled again on every cut. Switch each on or off in Effects above.', when: { gx_glon: 'on' } },
        sub('Grid'),
        sl('gx_mzcols', 'Columns', 2, 48, 1, 9, (v) => Math.round(v) + '', 'How many columns the grid has. Rows follow, so cells come out roughly square before Unevenness. Low: giant blocks.', { lfo: false }),
        sl('gx_mzuneven', 'Unevenness', 0, 1, 0.01, 0.7, pct, 'At 0 every column and row is the same size. Higher: some become wide slabs and others thin slivers.'),
        sl('gx_mzgrid', 'Grid lines', 0, 1, 0.01, 0.12, offOr(pct), 'The grid itself, drawn faintly over the picture while a mosaic or panels are showing.'),
        sl('gx_mzfollow', 'Follows the picture', 0, 1, 0.01, 0.5, pct, 'At 0% panels and finely divided cells land anywhere. At 100% they go where the picture is brightest: loud ridges, spray, columns.'),
        sub('Mosaic'),
        sl('gx_mzmos', 'Mosaic', 0, 1, 0.01, 0.35, offOr(pct), 'The chance a cut turns the picture into blocks, each filled with the average colour of the picture under it.'),
          Object.assign(ch('gx_mzlook', 'Looks like', 'blocks', [['blocks', 'Blocks'], ['lines', 'Outlines']], 'Blocks: each cell filled with the colour under it. Outlines: only the cells\' edges, a fine grid over the picture that draws itself in.'), { seg: true }),   /* [gallery] */
        sl('gx_mzcover', 'Coverage', 0, 1, 0.01, 1, pct, 'The share of the grid that becomes mosaic. Below 100% the rest of the picture shows through.'),
        sl('gx_mzsub', 'Cells that subdivide', 0, 1, 0.01, 0.3, offOr(pct), 'The share of cells that split into smaller ones. The rest stay giant, and the contrast is the look.'),
        sl('gx_mzdepth', 'Depth', 1, 4, 1, 2, (v) => Math.round(v) + (v > 1 ? ' levels' : ' level'), 'How many times a cell can split again. Each level multiplies the count.', { lfo: false }),
        sl('gx_mzsplit', 'Splits up to', 2, 32, 1, 10, (v) => Math.round(v) + '', 'A splitting cell is cut into between 2 and this many strips. High numbers with Depth give bundles of hairlines.', { lfo: false }),
        ch('gx_mzsubdir', 'Strips run', 'mixed', [['mixed', 'Mixed'], ['vertical', 'Upright'], ['horizontal', 'Flat']]),
        Object.assign(sl('gx_mzout', 'Outlines', 0, 1, 0.01, 0.4, offOr(pct), 'A thin light edge on the subdivided cells and on some of the big ones.'), { when: (v) => v.gx_mzlook !== 'lines' }),
        Object.assign(sl('gx_mzlift', 'Brightness', 0.5, 5, 0.01, 1.8, times, 'An average of mostly dark picture is dark. This lifts the blocks.'), { when: (v) => v.gx_mzlook !== 'lines' }),
          ch('gx_mzwhere', 'Mosaic where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the mosaic shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),   /* [gallery] */
          Object.assign(sl('gx_mzldraw', 'Draw time', 0.05, 8, 0.01, 1, beatsF, 'How long each outline takes to draw itself round.'), { when: (v) => v.gx_mzlook === 'lines' }),
          Object.assign(sl('gx_mzlstag', 'Stagger', 0, 8, 0.01, 0.5, (v) => (v < 0.005 ? 'all at once' : beatsF(v)), 'The cells start one after another over this long, not all together.'), { when: (v) => v.gx_mzlook === 'lines' }),
          Object.assign(ch('gx_mzlafter', 'After drawing', 'erase', [['erase', 'Erase'], ['hold', 'Hold'], ['fade', 'Fade']], 'Erase: the lines run off the way they came. Hold: they stay until the next grid. Fade: they fade away.'), { when: (v) => v.gx_mzlook === 'lines' }),
          Object.assign(sl('gx_mzlhold', 'Hold', 0, 16, 0.01, 1, beatsF, 'How long the drawn grid stays before it goes (Hold: before a new one may replace it).'), { when: (v) => v.gx_mzlook === 'lines' }),
          Object.assign(sl('gx_mzlout', 'Out time', 0.05, 8, 0.01, 1, beatsF, 'How long it takes to erase or fade.'), { when: (v) => v.gx_mzlook === 'lines' && v.gx_mzlafter !== 'hold' }),
          Object.assign(sl('gx_mzlw', 'Line width', 0.5, 6, 0.1, 1, (v) => v.toFixed(1) + ' px', 'In screen pixels. The colour is the Tracker tab\'s.'), { when: (v) => v.gx_mzlook === 'lines' }),
          Object.assign(sl('gx_mzlop', 'Line opacity', 0.05, 1, 0.01, 0.9, pct), { when: (v) => v.gx_mzlook === 'lines' }),
        sub('Negative panels'),
        sl('gx_mzpan', 'Negative panels', 0, 1, 0.01, 0.45, offOr(pct), 'The chance a cut shows slabs of the grid in negative.'),
        sl('gx_mzpn', 'How many', 1, 24, 1, 9, (v) => 'about ' + Math.round(v), '', { lfo: false }),
        ch('gx_mzbias', 'Bias', 'vertical', [['vertical', 'Vertical'], ['horizontal', 'Horizontal'], ['mixed', 'Mixed']], 'Which way the slabs run.'),
        sl('gx_mzplen', 'Up to', 1, 12, 1, 4, (v) => Math.round(v) + (v > 1 ? ' cells long' : ' cell long'), '', { lfo: false }),
        sl('gx_mzneg', 'Negative strength', 0, 1, 0.01, 1, pct),
        sl('gx_mzdim', 'Dim the rest', 0, 1, 0.01, 0.35, offOr(pct), 'How much the picture outside the panels is darkened.'),
          ch('gx_mzpanwhere', 'Panels where', 'all', [['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the negative panels (and the dimming) shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),   /* [gallery] */
          ch('gx_mzmove', 'Panels move', 'cut', [['cut', 'Jump'], ['wipe', 'Wipe open'], ['land', 'Land'], ['fly', 'Fly in'], ['mix', 'Mixed']], 'How each panel arrives. Jump: just there, as before. Wipe open: grows along its length. Land: drops in from bigger. Fly in: from off the picture, along its length. Mixed: each panel picks.'),
          Object.assign(sl('gx_mzmovet', 'Panel move time', 0.05, 1.5, 0.01, 0.35, (v) => v.toFixed(2) + ' s'), { when: (v) => v.gx_mzmove !== 'cut' }),
          Object.assign(sl('gx_mzstagger', 'Stagger', 0, 1, 0.01, 0.5, offOr(pct), 'Panels arrive one after another instead of all together.'), { when: (v) => v.gx_mzmove !== 'cut' }),
          Object.assign(sl('gx_mzmoveover', 'Panel overshoot', 0, 1, 0.01, 0.3, offOr(pct)), { when: (v) => v.gx_mzmove !== 'cut' }),
          sl('gx_mzdrift', 'Panels drift', 0, 2, 0.01, 0, offOr(times), 'Panels keep moving along their length, upright ones up or down, flat ones sideways, and come round the other side. The network moves with them.'),   /* [gallery] */
          Object.assign(sl('gx_mzdriftvar', 'Drift variety', 0, 1, 0.01, 0.6, offOr(pct), 'How different their speeds are. Off: all the same speed.'), { when: (v) => v.gx_mzdrift > 0 }),
          Object.assign(ch('gx_mzdriftway', 'Drift way', 'own', [['own', 'Each its own'], ['same', 'All one way']], 'Each its own: up or down (left or right) per panel. All one way: the same way for all, a new way each cut.'), { when: (v) => v.gx_mzdrift > 0 }),
        sub('Panel network'),
        sl('gx_mznet', 'Network', 0, 1, 0.01, 0.8, offOr(pct), 'The chance that a cut with panels also joins them with lines. Colour, width, opacity and line style come from the Tracker tab\'s lines, so they match.'),
        sl('gx_mzlk', 'Links each', 1, 4, 1, 2, (v) => Math.round(v) + '', 'Each panel is joined to this many of its nearest.', { lfo: false }),
        sl('gx_mzoff', 'Lines off the frame', 0, 1, 0.01, 0.25, offOr(pct), 'The share of panels that also send a line out past the top or bottom edge.'),
      ] },
      { name: 'Colour', rows: [{ type: 'color', colors: [{ k: 'gx_gldeep', label: 'Deep', value: '#03050e' }, { k: 'gx_glblue', label: 'Blue', value: '#1d35f2' }, { k: 'gx_glice', label: 'Ice', value: '#cfe2ff' }, { k: 'gx_gledgecol', label: 'Edge', value: '#dfeaff' }] }] },
    ] };


  /* ---- the Sound tab: where the sound comes from, the shape it takes, how it travels, and how it turns to dust ---- */
  /* the audio file: Load audio and Play / Stop are on the floating bar; here the panel only says what is loaded */
  const SND_INPUT = (() => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac'; inp.hidden = true;
    inp.addEventListener('change', () => { if (inp.files && inp.files[0]) sndLoad(inp.files[0]); inp.value = ''; }); (document.body || document.documentElement).appendChild(inp); return inp;   /* [gallery] the kit may load in <head>, before the body */ })();
  function sndPick() { SND.want = true; sndUnlock(); SND_INPUT.click(); }        // the audio is switched on here, inside the click, so it is allowed to sound
  const SOUND_FILE_ROW = { type: 'custom', build(d) {
    const name = document.createElement('div'); name.className = 'ctl-note'; d.appendChild(name);
    SND.ui = () => {
      const running = SND.playing && SND.ctx && SND.ctx.state === 'running';
      name.textContent = !SND.name ? 'No file yet. Drop one anywhere on the page, or Load audio on the bar. Until then the built-in sound plays.' : SND.buf && !running ? SND.name + ', stopped' : SND.name;
      try { panel.barLabel('play', running ? 'Stop' : 'Play'); } catch (e) { /* the panel is still being built */ }
    };
    SND.ui();
  } };
  const SOUND_TAB = { id: 'sound', name: 'Sound', groups: [
    { name: 'Source', rows: [
      ch('son', 'Spectrogram', 'on', [['on', 'On'], ['off', 'Off']], 'On: the land is built from sound. Off: the plain Confluence Terrain land.'),
      ch('ssrc', 'Listen to', 'gen', [['gen', 'Built-in sound'], ['file', 'Audio file']], 'Built-in sound: a silent, made-up track that plays in time with the tempo (kick, bass, clap, hats, notes, chord, sweeps). Audio file: a track you load or drop on the page; it plays out loud and loops.'),
      sl('svol', 'Volume', 0, 1, 0.01, 0.8, pct, 'How loud the audio file plays. It does not change the picture.', { lfo: false }),
      ch('skick', 'Kicks follow', 'tempo', [['tempo', 'The tempo'], ['sound', 'The bass']], 'The tempo: kicks land on the beat set in Time & motion. The bass: with an audio file playing, a kick fires whenever the low end hits.'),
      SOUND_FILE_ROW,
    ] },
    { name: 'Hearing', rows: [
      ch('sauto', 'Auto level', 'on', [['on', 'On'], ['off', 'Off']], 'Audio files: follows how loud the track is, so quiet and loud tracks both fill the land. Off: the land is as tall as the track is loud.'),
      sl('spick', 'Pick out notes', 0, 1, 0.01, 0.4, pct, 'Music is a wash of sound with notes standing out of it. This takes the wash away, so notes and hits rise as separate ridges instead of one broad swell.'),
      sl('sgain', 'Sensitivity', 0.2, 4, 0.01, 1, times, 'How strongly the sound registers. Raise it for quiet tracks.'),
      sl('sgate', 'Floor', 0, 0.7, 0.005, 0.1, f2, 'Anything quieter than this is left flat, so only what stands out makes land.'),
      sl('stilt', 'Treble lift', 0, 1, 0.01, 0.45, pct, 'High pitches are usually quieter than low ones. This lifts them so the whole width of the land is used.'),
      sl('ssmooth', 'Smoothing', 0, 0.95, 0.01, 0.4, pct, 'Low: every flicker shows. High: sounds swell and linger.'),
    ] },
    { name: 'Built-in sound', rows: [
      sl('gdrum', 'Drums', 0, 1.5, 0.01, 1, pct, 'Kick on every beat (far left), clap on 2 and 4 (middle), hats (far right). They drop out for four bars in every sixteen.'),
      sl('gbass', 'Bass', 0, 1.5, 0.01, 1, pct, 'One low note a beat with two overtones.'),
      sl('gmel', 'Notes', 0, 1.5, 0.01, 1, pct, 'A pattern of short notes in the middle, repeating every two bars.'),
      sl('gpad', 'Chord', 0, 1.5, 0.01, 1, pct, 'Three slow, drifting voices that leave long ridges.'),
      sl('gsweep', 'Sweeps', 0, 1.5, 0.01, 1, pct, 'A line that climbs across the land through the last two bars of every eight, then a splash.'),
    ] },
    { name: 'Shape', rows: [
      ch('form', 'Form', 'land', [['land', 'Land'], ['ring', 'Ring'], ['tunnel', 'Tunnel'], ['curtain', 'Curtain']], 'Land: pitch runs across, time runs into the distance. Ring: pitch wraps round a circle and time spreads outward like a record. Tunnel: pitch wraps round you and time runs down the tube. Curtain: a standing wall, new sound at the bottom, history rising. Each form wants its own camera: the looks of the same names set one.'),
      sl('fmr', 'Radius', 0.1, 6, 0.01, 1.2, f2, 'Ring: the size of the hole in the middle. Tunnel: how wide the tube is.'),
      sl('fmarc', 'How far round', 0.2, 1, 0.01, 1, pct, 'Ring and tunnel: 100% closes the circle. Less leaves a fan or an open arch.'),
      sl('fmscale', 'Time stretch', 0.1, 1.5, 0.01, 0.45, f2, 'Ring: how far the history spreads outward. Curtain: how tall the wall stands.'),
      ch('slay', 'Pitch runs', 'lowhigh', [['lowhigh', 'Low to high'], ['lowmid', 'Lows in the middle'], ['highmid', 'Highs in the middle']], 'Low to high: bass on the left, treble on the right. The other two mirror the sound about the centre, which also closes the seam on the ring and the tunnel.'),
      sl('sheightS', 'Loudness to height', 0, 6, 0.01, 2.0, f2, 'How tall a loud sound stands.'),
      sl('ssharp', 'Contrast', 0.4, 4, 0.01, 1.5, f2, 'Low: everything swells. High: only the loudest sounds rise, as thin ridges.'),
      sl('skeep', 'Land underneath', 0, 1, 0.01, 0.12, pct, 'How much of the Confluence Terrain land (Land tab) shows through under the sound.'),
      sl('swarp', 'Warp with age', 0, 2, 0.01, 0.5, f2, 'New sound is drawn true; as it ages it swirls and folds, the way the Terrain land does.'),
    ] },
    { name: 'Time', rows: [
      ch('sdir', 'Sound travels', 'away', [['away', 'Away from you'], ['toward', 'Toward you']], 'Away: sound is born in front of you and recedes. Toward: it is born at the horizon and arrives.'),
      sl('shist', 'History', 2, 60, 0.1, 10, (v) => v.toFixed(1) + ' s', 'How many seconds of sound the land holds, from the now line to its far edge. Shorter moves faster.'),
      sl('snow', 'Now line', 0, 0.5, 0.005, 0.33, pct, 'Where sound is born, measured in from the edge of the land. The ground before the line is flat and waiting.'),
      sl('sfut', 'Before the line', 0, 1, 0.01, 0.22, pct, 'How bright the flat, waiting ground before the now line is.'),
      sl('svoice', 'Voice stays near now', 0, 1, 0.01, 0.4, pct, 'Spray, streaks, columns on crests and peak glow all come off loud sound. This keeps them to sound that has just been made, so they read as its voice; at 0% old sound keeps throwing them too.'),
      sl('svspray', 'Loud sprays more', 0, 4, 0.01, 1.5, times, 'The louder the sound right now, the more spray flies (Time & motion → Spray sets the base amount).'),
    ] },
    { name: 'Memory', rows: [
      sl('ers', 'Erosion starts', 0, 1, 0.01, 0.28, pct, 'How old sound is (as a share of the History) before the land starts letting its dots go.'),
      sl('erspan', 'Erodes over', 0.02, 1, 0.01, 0.5, pct, 'How long the erosion takes. Short: the land crumbles along a line. Long: it thins out gradually.'),
      sl('erflat', 'Land sinks', 0, 1, 0.01, 0.75, pct, 'As it erodes, the land also settles back toward flat.'),
      sl('erlife', 'Free dust lasts', 0, 20, 0.05, 5, offOr(secs), 'How long a freed speck drifts before it has faded out. Off: dots simply stay on the land.'),
      sl('errest', 'Comes to rest', 0.05, 10, 0.05, 1.6, secs, 'A freed speck keeps moving with the land at first, then is left behind. Short: it stops almost at once and the land slides out from under it.'),
      sl('erlift', 'Lift', -1.5, 1.5, 0.01, 0.14, f2, 'Above 0 the dust rises like ash; below 0 it falls.'),
      sl('erwind', 'Wind', -1.5, 1.5, 0.01, 0.1, f2, 'Blows the dust sideways.'),
      sl('erturb', 'Turbulence', 0, 2, 0.01, 0.5, f2, 'How far the dust is stirred off its path.'),
      sl('erturbs', 'Swirl size', 0.1, 3, 0.01, 0.8, f2, 'Low: broad slow swirls. High: fine curls.'),
      sl('erbright', 'Dust brightness', 0, 4, 0.01, 2, times),
      sl('ercol', 'Colour by age', 0, 1, 0.01, 0.85, pct, 'A speck is the Fresh colour when it is let go, shifts to Mid-life, then to Old before it fades.'),
      { type: 'color', colors: [{ k: 'ec0', label: 'Fresh', value: '#f4efe6' }, { k: 'ec1', label: 'Mid-life', value: '#6f9dff' }, { k: 'ec2', label: 'Old', value: '#8a4bff' }] },
    ] },
  ] };
  const GRID_TAB = { id: 'cfx-grid', name: 'Grid', groups: [
    { name: 'Grid', rows: [
      { type: 'note', text: 'The finished picture cut into a grid of cells; each cell shows its own shifted, squeezed or turned piece of it. Every slider can be animated: tap ∿ beside it for an LFO.' },
      ch('gx_gron', 'Grid repeater', 'off', [['off', 'Off'], ['on', 'On']]),
      ch('gx_grwhen', 'Shows', 'always', [['always', 'All the time'], ['glitch', 'With glitch cuts'], ['kick', 'On kicks'], ['beat', 'On the beat'], ['random', 'At random'], ['hand', 'By hand (B)']], 'All the time, or as a glitch layer that comes in, holds and goes out. With glitch cuts: some glitch cuts bring the grid in (Glitch must be on). B brings it in by hand in any of these.'),
      sl('gx_grchance', 'Chance', 0, 1, 0.01, 0.5, pct, 'The chance each glitch cut, kick or beat brings the grid in.'),
      sl('gx_grevery', 'Every', 1, 16, 1, 4, (v) => '× ' + Math.round(v), 'Every how many kicks or beats it may come in.', { lfo: false }),
      sl('gx_grrate', 'How often', 0.02, 3, 0.01, 0.3, (v) => (1 / v).toFixed(1) + ' s', 'At random: about how long between appearances.'),
      ch('gx_grtrans', 'In and out', 'unfold', [['unfold', 'Unfold'], ['grow', 'Grow'], ['fade', 'Fade'], ['cut', 'Cut']], 'Unfold: the clean picture splits into cells and every shift, turn and squeeze grows out of nothing, then folds back. Grow: from one big cell to the full grid. Fade: the grid fades over the picture. Cut: on and off, no transition.'),
      sl('gx_grin', 'In', 0, 2, 0.01, 0.25, secs),
      sl('gx_grhold', 'Hold', 0, 8, 0.01, 0.6, secs, 'How long it stays fully in. Another trigger while it is in keeps it longer.'),
      sl('gx_grholdvar', 'Hold variety', 0, 1, 0.01, 0.3, offOr(pct)),
      sl('gx_grout2', 'Out', 0, 3, 0.01, 0.4, secs),
      ch('gx_grreshuf', 'Each time', 'each', [['each', 'A new layout'], ['same', 'The same layout']]),
      sl('gx_gramt', 'Mix', 0, 1, 0.01, 1, pct),
      sl('gx_grcols', 'Cells across', 1, 64, 1, 12, (v) => v.toFixed(0)),
      ch('gx_grrowsmode', 'Cells down', 'square', [['square', 'Follow the shape'], ['set', 'Set']]),
      sl('gx_grcellar', 'Cell shape', 0.2, 5, 0.01, 1, (v) => v.toFixed(2), 'Width over height of each cell: 1 square, above 1 wide, below 1 tall.'),
      sl('gx_grrows', 'Cells down', 1, 64, 1, 12, (v) => v.toFixed(0)),
      sl('gx_grstagger', 'Stagger', 0, 1, 0.01, 0, offOr(pct), 'Every other row slides along by up to half a cell, like brickwork.'),
      sl('gx_grgap', 'Gap', 0, 12, 0.1, 0, (v) => v ? v.toFixed(1) + ' px' : 'Off', 'A line of the Outside colour between cells.'),
    ] },
    { name: 'Shift & shape', rows: [
      sl('gx_grshx', 'Grid shift X', -1, 1, 0.01, 0.35, (v) => v.toFixed(2), 'Above 0: every cell is pulled toward the same piece across, so the picture repeats along each row. Below 0: cells push apart, with gaps.'),
      sl('gx_grshy', 'Grid shift Y', -1, 1, 0.01, 0, (v) => v.toFixed(2), 'The same, down the columns.'),
      sl('gx_grrepeat', 'Repeat one piece', 0, 1, 0.01, 0, offOr(pct), 'Pulls every cell to the centre of the picture, until every cell shows the same piece.'),
      sl('gx_grsqueeze', 'Squeeze', -1, 1, 0.01, 0.3, (v) => v.toFixed(2), 'Above 0: each cell squeezes more of the picture in across. Below 0: it zooms in.'),
      sl('gx_grsqspread', 'Squeeze spread', 0, 1, 0.01, 1, (v) => v < 0.005 ? 'Even' : pct(v), 'Even: every cell is squeezed the same. From the middle: no squeeze in the middle column, growing toward the sides, twice as strong at the edges.'),   /* [gallery] */
      sl('gx_grcompy', 'Compression Y', -1, 1, 0.01, 0, (v) => v.toFixed(2), 'The same, top to bottom.'),
      sl('gx_grrot', 'Rotation', -180, 180, 1, 0, (v) => v.toFixed(0) + '°', 'Turns the piece inside each cell. Where it turns past the picture, the cell shows the Outside colour in sharp triangles.'),
      ch('gx_grrotmode', 'Turn', 'all', [['all', 'All the same way'], ['checker', 'Checkerboard'], ['random', 'Each its own']]),
      ch('gx_grflip', 'Flip', 'none', [['none', 'None'], ['alt', 'Alternate'], ['random', 'Random']]),
      ch('gx_grout', 'Outside', 'black', [['black', 'Black'], ['white', 'White'], ['wrap', 'Repeat'], ['mirror', 'Mirror'], ['orig', 'Original']], 'What a cell shows where its piece runs past the picture\'s edge, and in gaps and empty cells.'),
    ] },
    { name: 'Randomness', rows: [
      sl('gx_grrshift', 'Random shift', 0, 1, 0.01, 0, offOr(pct), 'Each cell is shifted by its own fixed random amount.'),
      sl('gx_grrscale', 'Random size', 0, 1, 0.01, 0, offOr(pct), 'Each cell zooms by its own random amount.'),
      sl('gx_grempty', 'Empty cells', 0, 1, 0.01, 0, offOr(pct), 'The share of cells left as the Outside colour.'),
      ch('gx_grshuffle', 'Reshuffle on kicks', 'off', [['off', 'Off'], ['on', 'On']], 'Each kick deals out a new random layout.'),
      { type: 'buttons', when: { gx_gron: 'on' }, buttons: [{ label: 'Reshuffle', onClick: () => gridReshuffle() }] },
    ] },
    { name: 'Waves', rows: [
      { type: 'note', text: 'A wave travels across the grid, turning, shifting, squeezing or sizing each cell a moment after its neighbour.', when: { gx_gron: 'on' } },
      ch('gx_grwon', 'Waves', 'off', [['off', 'Off'], ['on', 'On']]),
      ch('gx_grwdir', 'Direction', 'across', [['across', 'Left to right'], ['down', 'Top to bottom'], ['diag', 'Diagonal'], ['centre', 'From the centre'], ['spiral', 'Spiral']]),
      ch('gx_grwshape', 'Shape', 'sine', [['sine', 'Smooth'], ['pulse', 'Pulse'], ['steps', 'Steps'], ['saw', 'Sweep']], 'Smooth: a rolling sine. Pulse: a narrow band runs through a still grid. Steps: cells snap between three positions. Sweep: a ramp that resets.'),
      sl('gx_grwlen', 'Waves across', 0.1, 6, 0.01, 1, (v) => v.toFixed(2), 'How many waves fit across the picture.'),
      sl('gx_grwrot', 'Turn', -180, 180, 1, 30, (v) => v.toFixed(0) + '°'),
      sl('gx_grwshift', 'Shift', -1, 1, 0.01, 0, (v) => v.toFixed(2)),
      sl('gx_grwsq', 'Squeeze', -1, 1, 0.01, 0, (v) => v.toFixed(2)),
      sl('gx_grwsize', 'Size', -1, 1, 0.01, 0, (v) => v.toFixed(2), 'Zooms each cell in and out as the wave passes.'),
      sl('gx_grwspeed', 'Speed', -3, 3, 0.01, 0.4, times, 'Below 0 the wave runs the other way.'),
      sl('gx_grwkick', 'Kick surge', 0, 4, 0.01, 0, offOr(times)),
    ] },
    { name: 'Scroll', rows: [
      ch('gx_grscroll', 'Scroll', 'off', [['off', 'Off'], ['rows', 'Rows sideways'], ['cols', 'Columns up & down'], ['both', 'Both']]),
      ch('gx_grscpat', 'Pattern', 'alt', [['same', 'All together'], ['alt', 'Alternate ways'], ['own', 'Each its own speed']]),
      sl('gx_grscspeed', 'Speed', -4, 4, 0.01, 0.6, (v) => v.toFixed(2) + ' cells/s'),
      ch('gx_grsccarry', 'Picture', 'off', [['off', 'Stays put'], ['on', 'Travels with the cells']], 'Stays put: the grid slides over a still picture, so the repeats and turns ride across it. Travels: each cell carries its piece, like a ticker, wrapping round.'),
      sl('gx_grsckick', 'Kick surge', 0, 4, 0.01, 0, offOr(times), 'Each kick throws the rows along faster for a moment.'),
    ] },
    { name: 'Uneven sizes', rows: [
      { type: 'note', text: 'Rows and columns of different sizes: a steady growth from one side to the other, and swells that roll through, so each row or column grows and shrinks on its own.', when: { gx_gron: 'on' } },
      sl('gx_grrowgrow', 'Rows grow', -1, 1, 0.01, 0, (v) => Math.abs(v) < 0.005 ? 'Even' : (v > 0 ? 'Thin at top ' : 'Thin at bottom ') + Math.round(Math.abs(v) * 100) + '%', 'Above 0: thin compressed rows at the top, taller and taller toward the bottom. Below 0: the other way up.'),
      sl('gx_grcolgrow', 'Columns grow', -1, 1, 0.01, 0, (v) => Math.abs(v) < 0.005 ? 'Even' : (v > 0 ? 'Thin at left ' : 'Thin at right ') + Math.round(Math.abs(v) * 100) + '%'),
      sl('gx_grwiden', 'Widen row by row', -2, 2, 0.01, 0, (v) => Math.abs(v) < 0.005 ? 'Off' : '×' + Math.pow(2, Math.abs(v) * 2).toFixed(1) + (v > 0 ? ' wider at bottom' : ' wider at top'), 'Each row has fewer, wider cells than the one above (or the other way), so the top is a fine grid of slivers and the bottom big blocks.'),
      ch('gx_grswell', 'Swells', 'off', [['off', 'Off'], ['rows', 'Rows'], ['cols', 'Columns'], ['both', 'Both']], 'Sizes roll through the grid: one row (or column) grows while its neighbours shrink, smoothly.'),
      sl('gx_grswamt', 'Swell depth', 0, 0.95, 0.01, 0.6, pct),
      sl('gx_grswn', 'Swells across', 0.3, 8, 0.01, 1.5, (v) => v.toFixed(2), 'How many big and small patches fit across the picture.'),
      sl('gx_grswspeed', 'Swell speed', -2, 2, 0.01, 0.2, times),
      sl('gx_grswkick', 'Kick surge', 0, 4, 0.01, 0, offOr(times)),
    ] },
    { name: 'Breathing', rows: [
      { type: 'note', text: 'The grid smoothly gets finer and coarser, growing from the centre.', when: { gx_gron: 'on' } },
      ch('gx_grbmode', 'Breathing', 'off', [['off', 'Off'], ['free', 'Steady breath'], ['beat', 'New size on the beat'], ['kick', 'New size on kicks']]),
      sl('gx_grbamt', 'Range', 0, 3, 0.01, 1, (v) => '×' + Math.pow(2, v).toFixed(1), 'How far it goes each way: ×2 means from half the cells to twice as many.'),
      sl('gx_grbrate', 'Rate', 0.01, 2, 0.01, 0.1, (v) => (1 / v).toFixed(1) + ' s', 'One breath in and out.'),
      sl('gx_grbevery', 'Every', 1, 16, 1, 4, (v) => Math.round(v) + ' beats', '', { lfo: false }),
      sl('gx_grbglide', 'Glide', 0.05, 4, 0.01, 0.8, secs, 'How long it takes to ease to each new size.'),
    ] },
    { name: 'Motion', rows: [
      sl('gx_grrand', 'Random motion', 0, 1, 0.01, 0.15, offOr(pct), 'Each cell drifts on its own path, so the pieces slide past each other.'),
      sl('gx_grspeed', 'Speed', 0, 3, 0.01, 0.4, times),
      sl('gx_grkick', 'Kick surge', 0, 4, 0.01, 0, offOr(times), 'Each kick speeds the drift up for a moment.'),
    ] },
  ] };
  // [gallery] the Slices style: a Style choice under the switch, its own group, and the Cells-only groups hidden while it is on
  {
    const S = { gx_grstyle: 'slices' }, Cc = { gx_grstyle: 'cells' };
    const rows0 = GRID_TAB.groups[0].rows, at = rows0.findIndex((r) => r.k === 'gx_gron') + 1;
    rows0.splice(at, 0, ch('gx_grstyle', 'Style', 'cells', [['cells', 'Cells'], ['slices', 'Slices']], 'Cells: the picture cut into a grid, each cell shifted, squeezed or turned (Spectrogram\'s grid). Slices: a few rows, each cut into vertical slices, fine at the sides and wide in the middle; each slice a crisp piece of the picture, nudged and squeezed, so it stutters and repeats.'));
    ['gx_grcols', 'gx_grrowsmode', 'gx_grcellar', 'gx_grrows', 'gx_grstagger', 'gx_grgap'].forEach((k) => { const r = rows0.find((x) => x.k === k); if (r) r.when = Object.assign({}, r.when, Cc); });
    rows0.forEach((r) => { if (r.k === 'gx_grcellar') r.when = Object.assign({}, r.when, { gx_grrowsmode: 'square' }); if (r.k === 'gx_grrows') r.when = Object.assign({}, r.when, { gx_grrowsmode: 'set' }); });   // [gallery] one Cells down at a time
    GRID_TAB.groups.forEach((g, i) => { if (i > 0) g.rows.forEach((r) => { r.when = Object.assign({}, r.when, Cc); }); });
    const pc = (v) => Math.round(v * 100) + '%', sh = (v) => (v * 100).toFixed(1) + '%', W = { when: S };
    GRID_TAB.groups.splice(1, 0, { name: 'Slices', rows: [
      { type: 'note', text: 'Rows of uneven height, each cut into its own vertical slices. Each slice shows a sharp piece of the picture, nudged and squeezed, so the picture stutters and repeats, most at the sides. Reshuffle (or Each time: A new layout) deals new slices.', when: S },
      sl('gx_slrows', 'Rows', 1, 8, 1, 4, (v) => Math.round(v) + '', 'How many horizontal bands the picture is cut into. Each has its own slices, so they don\'t line up.', { when: S, lfo: false }),
      sl('gx_slrowvar', 'Row variety', 0, 1, 0.01, 0.6, offOr(pc), 'Off: rows of equal height. Up: some tall, some short.', W),
      sl('gx_sln', 'Slices across', 2, 60, 1, 16, (v) => Math.round(v) + '', 'About how many slices in each row, before the thin slivers.', W),
      sl('gx_slsides', 'Finer at the sides', 0, 1, 0.01, 0.6, offOr(pc), 'Off: slices spread evenly. Up: wide slices in the middle, thinner and thinner toward the sides.', W),
      sl('gx_slvar', 'Width variety', 0, 1, 0.01, 0.5, offOr(pc), 'Off: even slices. Up: uneven widths, and some slices split into thin slivers.', W),
      sl('gx_slshare', 'Share affected', 0, 1, 0.01, 0.85, pc, 'How many slices are touched. The rest show the picture as it is.', W),
      sl('gx_sldx', 'Shift sideways', 0, 0.2, 0.001, 0.03, sh, 'How far each slice\'s piece moves sideways, as a share of the picture. Small amounts double the picture slightly out of step.', W),
      sl('gx_sldy', 'Shift up / down', 0, 0.2, 0.001, 0.01, sh, '', W),
      sl('gx_slsq', 'Squeeze', -1, 1, 0.01, 0.35, (v) => v.toFixed(2), 'Above 0: each slice holds more of the picture, squeezed in, so thin slices repeat it. Below 0: it zooms in.', W),
      sl('gx_slsqspread', 'Squeeze spread', 0, 1, 0.01, 1, (v) => v < 0.005 ? 'Even' : pc(v), 'Even: every slice is squeezed the same. From the middle: none in the middle, growing toward the sides.', W),
      Object.assign(sub('Extras'), W),
      sl('gx_slsmear', 'Smear', 0, 1, 0.01, 0, offOr(pc), 'Pixel stretch: in each slice one line of pixels is held and repeated to the slice\'s edge, so that part turns to hard streaks. Up: more slices smeared, and longer.', W),
      Object.assign(ch('gx_sldir', 'Smear way', 'up', [['side', 'Sideways'], ['up', 'Up and down'], ['mixed', 'Mixed']], 'Up and down: a row is held and stretched down (or up) the slice, vertical streaks. Sideways: a column is held and stretched across, horizontal streaks. Mixed: some of each.'), W),
      sl('gx_slblur', 'Blur', 0, 1, 0.01, 0, offOr(pc), 'Softens the streaks a little across their direction.', W),
      sl('gx_slalpha', 'Opacity', 0, 1, 0.01, 1, pc, 'Below 100%: slices are see-through over the picture, each a little different.', W),
      sl('gx_slsoft', 'Soft edges', 0, 1, 0.01, 0, offOr(pc), 'Fades each slice in from its edges instead of a hard cut.', W),
      sl('gx_slblocks', 'Blocks', 0, 8, 1, 0, (v) => (Math.round(v) ? Math.round(v) + '' : 'None'), 'Loose rectangles of different sizes laid on top, treated the same way.', { when: () => false, lfo: false }),
      sl('gx_sllines', 'Lines', 0, 1, 0.01, 0, offOr(pc), 'Fine streak lines across the whole effect, row by row.', { when: () => false }),
      sl('gx_sldrift', 'Drift', 0, 1, 0.01, 0.05, offOr(pc), 'The pieces slowly slide around their place, at the Motion speed.', W),
      sl('gx_sltravel', 'Travel', 0, 1, 0.01, 0, offOr(pc), 'The slices themselves run sideways, each row at its own speed and way, round and round; the picture stays put under them. Kicks and hits speed it up for a moment, as they do Slide.', W),
      sl('gx_slslide', 'Slide', 0, 1, 0.01, 0, offOr(pc), 'The pieces run sideways through their slices, like moving strips. Up: faster. Kicks speed it up with the Motion kick.', W),
      Object.assign(ch('gx_slslideway', 'Slide way', 'own', [['own', 'Each its own'], ['rows', 'Rows take turns'], ['same', 'All together']], 'Each its own: every slice its own speed, some left, some right. Rows take turns: one row left, the next right. All together: everything runs one way.'), { when: (v) => v.gx_grstyle === 'slices' && v.gx_slslide > 0.005 }),
    ] });
    GRID_TAB.groups.forEach((g) => g.rows.forEach((r) => { if (r.k === 'gx_grtrans') r.tip = 'Unfold: the clean picture splits and every shift, squeeze and slide grows out of nothing (Slices: slice by slice), then folds back. Grow: Cells go from one big cell to the full grid; Slices spread from the middle outward. Fade: it fades over the picture. Cut: on and off, no transition.'; }));
    const mo = GRID_TAB.groups.find((g) => g.name === 'Motion');
    // [gallery] trimmed: no rotation, no random motion. Motion's Speed and surge only move Slices now (Drift, Slide), so they live there
    const NO = () => false;
    GRID_TAB.groups.forEach((g) => g.rows.forEach((r) => { if (['gx_grrot', 'gx_grrotmode', 'gx_grwrot', 'gx_grrand'].includes(r.k)) r.when = NO; }));
    if (mo) {
      const sp = mo.rows.find((r) => r.k === 'gx_grspeed'), kk = mo.rows.find((r) => r.k === 'gx_grkick');
      GRID_TAB.groups.splice(GRID_TAB.groups.indexOf(mo), 1);
      const slg = GRID_TAB.groups.find((g) => g.name === 'Slices');
      if (sp) slg.rows.push(Object.assign({}, sp, { label: 'Motion speed', tip: 'How fast Drift moves.', when: S }));
      if (kk) slg.rows.push(Object.assign({}, kk, { tip: 'Each kick speeds Drift, Slide and Travel up for a moment.', when: S }));
    }
    const rnd = GRID_TAB.groups.find((g) => g.name === 'Randomness');   // reshuffling deals new slices too
    if (rnd) rnd.rows.forEach((r) => { if ((r.k === 'gx_grshuffle' || r.type === 'buttons') && r.when) { r.when = Object.assign({}, r.when); delete r.when.gx_grstyle; } });
  }

  /* ------------------------------------------------ the panel */
  const create = C.createPanel;
  function createPanel(opt) {
    opt = Object.assign({}, opt);
    if ((opt.tabs || []).some((t) => t && t.id === 'glitch')) return create(opt);     // Spectrogram: it has this glitch already
    const used = {}; Object.keys(opt.shortcuts || {}).forEach((k) => { used[k.toLowerCase()] = true; });
    MIX_KEY = used.g ? '0' : 'g';
    if (RND) RND.ignoreKeys(['1', '2', '3', '4', '5', '6', '7', '8', MIX_KEY]);       // played keys record themselves
    isPaused = typeof opt.isPaused === 'function' ? opt.isPaused : () => false;
    const PADS = { name: 'Pads', id: 'gx-pads', open: true, rows: [
      { type: 'note', text: 'Tap a pad for a burst of cuts, hold it to keep them coming. Each pad features one look; Cut is a plain cut. Keys 1–8, and ' + MIX_KEY.toUpperCase() + ' or Glitch on the bar for a cut.' },
      { type: 'custom', build: (el) => buildPads(el) },
      sl('gx_tap', 'A tap lasts', 0.05, 4, 0.01, 0.5, (v) => v.toFixed(2) + ' s', 'How long cuts keep coming after a tap. Cuts come as set under Cuts: at the Rate, on the beat or on kicks.', { lfo: false }),
    ] };
    GLITCH_TAB.groups.unshift(PADS);
    GRID = opt.grid === true;
    CHAIN = opt.chain === true;
    if (CHAIN && opt.chainQuiet) { CH_DEF.off = ['glitch']; CH_DEF.m.grid = 'off'; }
    if (CHAIN && Array.isArray(opt.chainOn)) opt.chainOn.forEach((id) => { if (LAYERS.includes(id)) { CH_DEF.m[id] = 'always'; CH_DEF.lv[id] = 3; } });   // [gallery] layers a page starts with switched on (Ribbons: 'lgrain'), Always at full   // [gallery] a page whose own picture should show clean at first: Glitch's layer starts switched off, Grid too (their patterns stay)
    // [gallery] Glow: a bloom laid over the finished picture (with the chain: a layer, on top until moved; without: drawn last)
    const GLOW_G = { name: 'Glow', id: 'gx-glow', open: true, rows: [
      { type: 'note', text: CHAIN ? 'A soft glow round the bright parts, added over the picture as it is at Glow\u2019s place in the Layers tab (on top of everything until you move it). Switch it on in Layers; Rhythm says when it plays (Always, at its level, is the usual).' : 'A soft glow round the bright parts, added over everything, the glitch included.' },
      ch('gx_gwon', 'Glow', 'off', [['off', 'Off'], ['on', 'On']], 'A bloom over the finished picture, drawn after the glitch.'),
      sl('gx_gwamt', 'Amount', 0, 4, 0.01, 0.5, pct, 'How bright the glow is. Over 100%: brighter than the parts it comes from.', { look: 'circle' }),
      sl('gx_gwrad', 'Radius', 2, 300, 1, 24, (v) => Math.round(v) + ' px', 'How far the glow spreads from the bright parts.', { look: 'circle' }),
      sl('gx_gwthr', 'Threshold', 0, 1, 0.01, 0.75, pct, 'How bright a part must be to glow. 0%: everything glows, a soft haze over the whole picture.', { look: 'circle' }),
      sl('gx_gwknee', 'Softness', 0, 1, 0.01, 0.5, pct, 'How gently the glow starts around the Threshold. 0%: a hard line, only what is over it glows.'),
      { type: 'color', colors: [{ k: 'gx_gwtint', label: 'Tint', value: '#ffffff' }] },
    ].concat(beatRows('gx_gw', 'the glow')) };
    // [gallery] Smear and Rays: the bright parts dragged out as light (with the chain: layers just under Prism until moved; without: drawn before Prism)
    const SMEAR_G = { name: 'Smear', id: 'gx-smear', open: true, rows: [
      { type: 'note', text: CHAIN ? 'Drags the bright parts of the picture out along a line, like a long exposure or light leaking onto film. The picture stays sharp underneath. Switch it on in Layers; Rhythm says when it plays.' : 'Drags the bright parts of the picture out along a line, like a long exposure or light leaking onto film.' },
      ch('gx_smon', 'Smear', 'off', [['off', 'Off'], ['on', 'On']], 'Drags the bright parts of the picture out along a line.'),
      sl('gx_smamt', 'Strength', 0, 2, 0.01, 1, pct, 'How bright the dragged light is.', { look: 'circle' }),
      sl('gx_smlen', 'Length', 0, 1600, 1, 240, (v) => Math.round(v) + ' px', 'How far the light is dragged.', { look: 'circle' }),
      sl('gx_smdir', 'Direction', -180, 180, 1, 90, (v) => Math.round(v) + '\u00b0', 'Which way it is dragged. 90\u00b0 is straight up, 0\u00b0 to the right.', { look: 'line' }),
      Object.assign(ch('gx_smway', 'Dragged', 'both', [['both', 'Both ways'], ['one', 'One way']], 'Both ways: a streak through each bright part. One way: a tail behind it.'), { seg: true }),
      sl('gx_smsoft', 'Fades', 0, 1, 0.01, 0.5, pct, 'Low: the streak keeps its strength to its end. High: it fades quickly away from its source.'),
      sl('gx_smthr', 'Only the bright', 0, 1, 0.01, 0.3, pct, 'How bright a part must be to be dragged. 0%: everything.'),
      sl('gx_smmove', 'Moves', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'off'), 'The streaks sway and grow and shrink slowly on their own.'),
      { type: 'color', colors: [{ k: 'gx_smtint', label: 'Tint', value: '#ffffff' }] },
    ].concat(beatRows('gx_sm', 'the streak')) };
    const RAYS_G = { name: 'Rays', id: 'gx-rays', open: true, rows: [
      { type: 'note', text: CHAIN ? 'Streaks the bright parts away from one point, like light through dusty air. Thin bright lines turn into sheets and beams. Switch it on in Layers; Rhythm says when it plays.' : 'Streaks the bright parts away from one point, like light through dusty air.' },
      ch('gx_ryon', 'Rays', 'off', [['off', 'Off'], ['on', 'On']], 'Streaks the bright parts away from one point.'),
      sl('gx_ryamt', 'Strength', 0, 2, 0.01, 1, pct, 'How bright the rays are.', { look: 'circle' }),
      sl('gx_rylen', 'Length', 0, 1, 0.01, 0.5, pct, 'How far the rays reach. 100%: all the way from the point.', { look: 'circle' }),
      Object.assign(ch('gx_ryway', 'Rays go', 'out', [['out', 'Outward'], ['in', 'Inward'], ['both', 'Both']], 'Outward: away from the point, so the inside of a ring stays dark. Inward: toward it.'), { seg: true }),
      sl('gx_rytwist', 'Twist', -180, 180, 1, 0, (v) => (v ? Math.round(v) + '\u00b0' : 'off'), 'Curls the rays round the point, like a whirlpool.', { look: 'line' }),
      sl('gx_rycx', 'Point across', -1, 1, 0.01, 0, f2, 'Where the rays come from, left to right. 0 is the middle.'),
      sl('gx_rycy', 'Point up', -1, 1, 0.01, 0, f2, 'Where the rays come from, down to up. 0 is the middle.'),
      sl('gx_rythr', 'Only the bright', 0, 1, 0.01, 0.3, pct, 'How bright a part must be to throw rays. 0%: everything.'),
      sl('gx_rymove', 'Moves', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'off'), 'The rays curl one way and the other, reach in and out, and their point wanders, slowly on their own.'),
      { type: 'color', colors: [{ k: 'gx_rytint', label: 'Tint', value: '#ffffff' }] },
    ].concat(beatRows('gx_ry', 'the rays')) };
    // [gallery] Prism: the finished picture split into its colours (with the chain: a layer under Glow and Grain until moved; without: drawn before Glow)
    const PRISM_G = { name: 'Prism', id: 'gx-prism', open: true, rows: [
      { type: 'note', text: CHAIN ? 'Splits the picture into its colours, like light through glass: edges fringe from red to violet. It works on the picture as it is at Prism\u2019s place in the Layers tab. Switch it on in Layers; Rhythm says when it plays.' : 'Splits the finished picture into its colours, like light through glass.' },
      ch('gx_pron', 'Prism', 'off', [['off', 'Off'], ['on', 'On']], 'Splits the finished picture into its colours.'),
      sl('gx_pramt', 'Spread', 0, 200, 1, 24, (v) => Math.round(v) + ' px', 'How far apart red and violet land.', { look: 'circle' }),
      Object.assign(ch('gx_prway', 'Splits', 'line', [['line', 'Along a line'], ['out', 'Outward']], 'Along a line: every edge fringes the same way. Outward: away from the middle, like a lens.'), { seg: true }),
      Object.assign(sl('gx_prdir', 'Direction', -180, 180, 1, 0, (v) => Math.round(v) + '\u00b0', 'Which way the colours spread.', { look: 'line' }), { when: { gx_prway: 'line' } }),
      sl('gx_predge', 'More at the edges', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'off'), 'Clean in the middle, splitting more toward the picture\u2019s edges, like a lens.'),
      sl('gx_prmove', 'Moves', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'off'), 'The spread widens and narrows and its direction swings, on its own.'),
    ].concat(beatRows('gx_pr', 'the spread')) };
    // [gallery] Grain: film grain over the finished picture (with the chain: the last layer until moved; without: drawn last, after Glow)
    const GRAIN_G = { name: 'Grain', id: 'gx-grain', open: true, rows: [
      { type: 'note', text: CHAIN ? 'Film grain over the picture as it is at Grain\u2019s place in the Layers tab (over everything until you move it). Switch it on in Layers; Rhythm says when it plays.' : 'Film grain over the finished picture, drawn after everything else.' },
      ch('gx_gnon', 'Grain', 'off', [['off', 'Off'], ['on', 'On']], 'Film grain over the finished picture.'),
      sl('gx_gnamt', 'Amount', 0, 1, 0.01, 0.35, pct, 'How strong the grain is.', { look: 'circle' }),
      sl('gx_gnsize', 'Grain size', 1, 8, 0.1, 1.5, (v) => v.toFixed(1) + ' px', 'How big one grain is. Larger grains are softer.', { look: 'circle' }),
      sl('gx_gndark', 'In the dark', 0, 1, 0.01, 0.5, pct, 'How much grain shows in the dark parts. 100%: the same everywhere, black too. 0%: black stays clean.'),
      Object.assign(ch('gx_gncol', 'Grains are', 'grey', [['grey', 'Grey'], ['colour', 'Coloured']], 'Coloured: each grain shifts red, green and blue on its own, like colour film.'), { seg: true }),
      Object.assign(ch('gx_gnmove', 'Changes', 'frame', [['frame', 'Every frame'], ['film', '24 a second'], ['still', 'Never']], 'How often the grain is dealt anew. Never: it sits still, like paper.'), { seg: true }),
    ] };
    // [gallery] Self displacement: the picture moved by its own brightness (a layer with the chain; else its own switch, drawn before Glow)
    const SD_G = { name: 'Self displacement', id: 'gx-sd', open: true, rows: [
      { type: 'note', text: CHAIN ? 'The picture pushes itself around by its own brightness, at its place in the Layers tab. Switch it on in Layers; Rhythm says when it plays.' : 'The picture pushes itself around by its own brightness, drawn over everything (before Glow).' },
      ch('gx_sdon', 'Self displacement', 'off', [['off', 'Off'], ['on', 'On']], 'The picture moved by its own brightness, drawn after the glitch.'),
      Object.assign(ch('gx_sdmode', 'Mode', 'bright', [['bright', 'Brightness'], ['melt', 'Melt'], ['smoke', 'Smoke'], ['glass', 'Glass']], 'Brightness: bright parts push one way, dark parts the other. Melt: each frame runs on from the last, so the picture drips and smears. Smoke: the light trails off in slow swirls, like smoke or ink in water. Glass: bent along its own edges, like looking through ribbed glass.'), { seg: true }),
      sl('gx_sdamt', 'Amount', 0, 200, 1, 24, (v) => Math.round(v) + ' px', 'How far the picture is pushed. Melt: how fast it runs.', { look: 'circle' }),
      Object.assign(sl('gx_sddir', 'Direction', 0, 360, 1, 90, (v) => Math.round(v) + '\u00b0', 'Which way it is pushed. 90\u00b0: down.', { look: 'line' }), { when: { gx_sdmode: ['bright', 'melt', 'smoke'] } }),
      sl('gx_sdscale', 'Scale', 1, 64, 1, 6, (v) => Math.round(v) + ' px', 'How far round each spot the brightness is read. Small: fine, grainy detail; large: broad, smooth bends.', { look: 'circle' }),
      Object.assign(sl('gx_sdtwist', 'Twist', 0, 1, 0.01, 0, pct, 'Turns the direction with the brightness, so the push swirls instead of going one way.'), { when: { gx_sdmode: ['bright', 'melt', 'smoke'] } }),
      Object.assign(sl('gx_sdspeed', 'Turning', -180, 180, 1, 0, (v) => Math.round(v) + '\u00b0/s', 'Turns the direction by itself, this many degrees a second.'), { when: { gx_sdmode: ['bright', 'melt', 'smoke'] } }),
      Object.assign(sl('gx_sdfeed', 'Trail', 0.5, 0.99, 0.01, 0.9, pct, 'How much of the last frame stays. Higher: longer drips and smears.'), { when: { gx_sdmode: ['melt', 'smoke'] } }),
      sl('gx_sdfringe', 'Fringe', 0, 1, 0.01, 0, pct, 'Splits red and blue along the push, a colour edge where the picture moves.'),
    ] };
    // [gallery] Pixel sort: runs of the picture put in order of brightness (a layer with the chain; else its own switch, drawn after Self displacement)
    const PS_G = { name: 'Pixel sort', id: 'gx-ps', open: true, rows: [
      { type: 'note', text: CHAIN ? 'Runs of pixels put in order, dark to bright, so the picture streaks. It works at its place in the Layers tab. Switch it on in Layers; Rhythm says when it plays.' : 'Runs of pixels put in order, dark to bright, so the picture streaks. Drawn over everything (before Glow).' },
      ch('gx_pson', 'Pixel sort', 'off', [['off', 'Off'], ['on', 'On']], 'Runs of pixels put in order of brightness, drawn after the glitch.'),
      Object.assign(ch('gx_psmode', 'Sorts', 'bright', [['bright', 'Bright parts'], ['dark', 'Dark parts'], ['all', 'Everything']], 'Which parts streak. Bright parts: everything brighter than the threshold. Dark parts: everything darker. Everything: the whole picture, in even runs.'), { seg: true }),
      Object.assign(sl('gx_psthr', 'Threshold', 0, 1, 0.01, 0.45, pct, 'Where bright and dark part. Lower it for more of the picture when sorting bright parts, raise it when sorting dark parts.', { look: 'circle' }), { when: { gx_psmode: ['bright', 'dark'] } }),
      sl('gx_pslen', 'Length', 8, 800, 1, 160, (v) => Math.round(v) + ' px', 'The longest a streak gets. A level in Layers scales it.', { look: 'circle' }),
      sl('gx_psvar', 'Length varies', 0, 1, 0.01, 0.5, pct, 'How much the length differs from line to line.'),
      sl('gx_psdir', 'Direction', 0, 360, 1, 90, (v) => Math.round(v) + '\u00b0', 'Which way the streaks run: the bright end points this way. 90\u00b0: down, 0\u00b0: right.', { look: 'line' }),
      Object.assign(ch('gx_psby', 'In order of', 'bright', [['bright', 'Brightness'], ['hue', 'Colour']], 'Brightness: each streak runs from dark to bright. Colour: round the colour wheel, so streaks turn into little rainbows of the colours they hold.'), { seg: true }),
      sl('gx_psrows', 'Lines sorted', 0, 1, 0.01, 1, pct, 'The share of lines that streak. Lower: some lines stay as they are.'),
      sl('gx_psrw', 'Line height', 1, 64, 1, 2, (v) => Math.round(v) + ' px', 'How thick the lines are that share a length and a starting point. 1 px: every line differs; higher: bands.'),
      sl('gx_psamt', 'Amount', 0, 1, 0.01, 1, pct, 'How much of the sorted picture is mixed in.'),
    ] };
    // [gallery] Grid lines: a graphic grid over the picture (a layer with the chain; else its own switch, drawn after Self displacement)
    const GG_G = { name: 'Grid lines', id: 'gx-gg', open: true, rows: [
      { type: 'note', text: CHAIN ? 'A grid drawn over the picture, like a drawing’s guides, at its place in the Layers tab. Switch it on in Layers; Rhythm says when it plays, and its hits jump and switch it.' : 'A grid drawn over the picture, like a drawing’s guides. Each beat can jump or switch it.' },
      ch('gx_ggon', 'Grid lines', 'off', [['off', 'Off'], ['on', 'On']], 'A grid over the finished picture.'),
      Object.assign(ch('gx_ggstyle', 'Drawn as', 'lines', [['lines', 'Lines'], ['dotted', 'Dotted lines'], ['dots', 'Dots'], ['crosses', 'Crosses']], 'Dots and Crosses: a mark where the lines cross, no lines.'), { seg: true }),
      sl('gx_ggsize', 'Cell size', 8, 400, 1, 80, (v) => Math.round(v) + ' px', 'The distance between lines.', { look: 'circle' }),
      Object.assign(ch('gx_ggfit', 'Cells', 'square', [['square', 'Square'], ['fit', 'Fill evenly']], 'Fill evenly: whole cells, stretched a little so lines run along the edges.'), { seg: true }),
      Object.assign(sl('gx_gglw', 'Line width', 0.5, 8, 0.1, 1, (v) => v.toFixed(1) + ' px', ''), { when: { gx_ggstyle: ['lines', 'dotted', 'crosses'] } }),
      Object.assign(sl('gx_gggap', 'Dot spacing', 1, 40, 1, 6, (v) => Math.round(v) + ' px', 'The gap between the dots of a dotted line.'), { when: { gx_ggstyle: 'dotted' } }),
      Object.assign(sl('gx_ggdot', 'Mark size', 0.5, 20, 0.1, 2.5, (v) => v.toFixed(1) + ' px', 'Dots: their radius. Crosses: their arms are 2.5× this.'), { when: { gx_ggstyle: ['dots', 'crosses'] } }),
      { type: 'color', colors: [{ k: 'gx_ggcol', label: 'Colour', value: '#ffffff' }] },
      sl('gx_ggop', 'Opacity', 0, 1, 0.01, 0.6, pct, ''),
      Object.assign(ch('gx_ggblend', 'Blend', 'over', [['over', 'Over'], ['invert', 'Invert']], 'Invert: the lines turn the picture under them to its opposite colour, so they show on light and dark parts alike.'), { seg: true }),
      Object.assign(ch('gx_ggarea', 'Area', 'full', [['full', 'Full'], ['inset', 'Inset']], 'Inset: the grid stops short of the edges by Margin.'), { seg: true }),
      Object.assign(sl('gx_gginset', 'Margin', 0, 400, 1, 48, (v) => Math.round(v) + ' px', ''), { when: (v) => v.gx_ggarea === 'inset' || /area|both/.test(v.gx_ggswitch) }),
      Object.assign(ch('gx_ggframe', 'Frame', 'off', [['off', 'Off'], ['on', 'On']], 'A line round the grid’s area.'), { seg: true }),
      Object.assign(ch('gx_ggticks', 'Edges', 'none', [['none', 'Plain'], ['ticks', 'Ticks'], ['numbers', 'Numbers'], ['both', 'Both']], 'Ticks and numbers at each line, along the edges: outside an inset grid, inside a full one.'), { seg: true }),
      Object.assign(sl('gx_ggnum', 'Number size', 6, 32, 1, 10, (v) => Math.round(v) + ' px', ''), { when: { gx_ggticks: ['numbers', 'both'] } }),
      sl('gx_ggdrift', 'Drift', 0, 300, 1, 0, (v) => (Math.round(v) ? Math.round(v) + ' px/s' : 'still'), 'The grid slides along by itself.'),
      Object.assign(sl('gx_ggdir', 'Direction', 0, 360, 1, 0, (v) => Math.round(v) + '°', '0°: to the right, 90°: down.', { look: 'line' }), { when: (v) => v.gx_ggdrift > 0 }),
      sl('gx_ggjump', 'Size jumps', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'off'), 'On a change the cell size jumps to a new size (up to half as big, or twice as big at 100%) and holds until the next.'),
      Object.assign(ch('gx_ggswitch', 'On a change', 'off', [['off', 'Stays'], ['style', 'Switches style'], ['area', 'Inset and full'], ['both', 'Both']], 'Switches style: to another of Lines, Dotted lines, Dots, Crosses. Inset and full: between the two.'), { seg: true }),
      Object.assign(ch('gx_ggevery', 'Changes every', '1', [['1', 'Hit'], ['2', '2 hits'], ['4', '4 hits'], ['8', '8 hits'], ['16', '16 hits']], 'How often the size jumps and the look switches. Playing Always, a hit is a beat: 4 hits = once a bar.'), { when: (v) => v.gx_ggjump > 0 || v.gx_ggswitch !== 'off' }),
      Object.assign(sl('gx_ggchance', 'Chance', 0, 1, 0.01, 1, (v) => pct(v), 'Of those, the share that really change: lower and the grid changes now and then.'), { when: (v) => v.gx_ggjump > 0 || v.gx_ggswitch !== 'off' }),
    ] };
    // its own tab, id post-glow: the rail puts it in the Post section (after the page's own Post tab), not with the glitch
    // [gallery] Type (2026-12-09): the layer's own settings, then Word Field's tabs as one group each (its first group's rows, then a
    // section line per further group), every key renamed gx_ty_<key> (C.words.prefixRows); TY.def = their defaults by Word Field's key
    const TYL_G = { name: 'Type', id: 'gx-ty', open: true, rows: [
      { type: 'note', text: CHAIN ? 'Words over the picture, the looks of the Word Field experiment. Switch it on in Layers; Rhythm says when it plays, and its hits bring a new look. It sits under the other layers until moved, so Datamosh, Grid and the glitch work on the words.' : 'Words over the picture, the looks of the Word Field experiment, under the glitch so the glitch works on the words.' },
      ch('gx_tyon', 'Type', 'off', [['off', 'Off'], ['on', 'On']], 'Words over the picture.'),
      Object.assign(ch('gx_tybg', 'Background', 'none', [['none', 'None'], ['page', 'Page colour']], 'None: only the words and their blocks, the picture shows round them. Page colour: the page\u2019s background covers the picture.'), { seg: true }),
      Object.assign(ch('gx_tyblend', 'Blend', 'over', [['over', 'Over'], ['invert', 'Invert']], 'Invert: the words flip the colours under them.'), { seg: true }),
      sl('gx_tyop', 'Opacity', 0, 1, 0.01, 1, pct, ''),
      Object.assign(ch('gx_tyevery', 'New look every', '4', [['1', 'Hit'], ['2', '2 hits'], ['4', '4 hits'], ['8', '8 hits'], ['16', '16 hits']], 'Its hits: its lit steps and hits in Rhythm, or each beat when it plays Always (4 hits = once a bar). Timing below can bring new looks on its own clock too.'), { when: () => CHAIN }),
    ] };
    const TY_GROUPS = (() => {
      const WD = C.words; if (!WD) return [];
      const H = { show: (id) => TY.eng && TY.eng.showLook(id), solo1: (p, id) => p.set('gx_ty_solo', id), switched: (id, v) => TY.eng && TY.eng.lookSwitched(id, v),
        all: (p, v) => TY.eng && TY.eng.allLooks(v), solo: () => TY.eng && TY.eng.soloChanged() };
      const gs = WD.tabs(H).filter((t) => t.groups.length).map((t) => ({ name: t.id === 'words' ? 'Words' : t.name, id: 'gx-ty-' + t.id, open: false,
        rows: t.groups.reduce((a, g, i) => a.concat(i ? [{ type: 'sub', text: g.name }] : [], g.rows), []) }));
      const def = {};
      gs.forEach((g) => g.rows.forEach((r) => { if (r.k) def[r.k] = r.value; (r.colors || []).forEach((c) => { def[c.k] = c.value; }); }));
      def.every = '0';                                 // the layer's new looks come with its hits (Timing can add a clock)
      TY.def = def;
      return WD.prefixRows(gs, 'gx_ty_').map((g) => Object.assign(g, { rows: g.rows.map((r) => (r.k === 'gx_ty_every' ? Object.assign({}, r, { value: '0' }) : r)) }));
    })();
    const TY_TAB = { id: 'cfx-gl-type', name: 'Type', groups: [TYL_G].concat(TY_GROUPS) };
    let FXTABS = (GRID ? [GRID_TAB, GLITCH_TAB] : [GLITCH_TAB]).concat([{ id: 'cfx-gl-disp', name: 'Displace', groups: [SD_G] }, { id: 'cfx-gl-sort', name: 'Pixel sort', groups: [PS_G] }, TY_TAB, { id: 'cfx-gl-gg', name: 'Grid lines', groups: [GG_G] }, { id: 'post-smear', name: 'Smear', groups: [SMEAR_G] }, { id: 'post-rays', name: 'Rays', groups: [RAYS_G] }, { id: 'post-prism', name: 'Prism', groups: [PRISM_G] }, { id: 'post-glow', name: 'Glow', groups: [GLOW_G] }, { id: 'post-grain', name: 'Grain', groups: [GRAIN_G] }]);
    if (CHAIN) {
      /* [gallery] the chain's pages: a tab for each part. Layers (the order, the switches and the patterns), Rhythm (when hits come, and the
         pads), Datamosh, Grid, a tab per family of glitch effects, and the Tracker. */
      const tabs0 = opt.tabs || [];
      TRK = tabs0.some((t) => t && t.id === 'track') ? 'trk' : tabs0.some((t) => t && t.id === 'tracker') ? 'tk_on' : null;
      const byName = (n) => GLITCH_TAB.groups.find((g) => g.name === n) || { rows: [] };
      const CHAIN_G = { name: 'Layers', id: 'gx-chain', open: true, rows: [
        { type: 'note', text: 'The picture goes through these layers from top to bottom, so a layer changes everything above it. Drag a layer by its name line to move it; its name opens its settings. Its switch turns it on or off; in Glitch, light the effects you want. When each one plays is set in the Rhythm tab. Save recipe keeps the whole glitch look under a name, for any page.' },
        { type: 'custom', build: (el) => buildChain(el) },
        { k: 'gx_chain', type: 'text', label: 'Order', value: CHAIN_DEF.concat(TRK ? ['tracker'] : []).join(','), when: { gx_chain: '\u0000' } },
        { k: 'gx_pat', type: 'text', label: 'Patterns', value: JSON.stringify(CH_DEF), maxLength: 6000, when: { gx_chain: '\u0000' } },
      ] };
      // Rhythm takes the place of Cuts and Build: the steps say when a cut comes. Their settings stay (hidden), for pages without the chain's values.
      const HIDE = { gx_chain: '\u0000' };
      const old = byName('Cuts').rows.concat(byName('Build').rows).filter((r) => r.k);
      const safe = old.find((r) => r.k === 'gx_glsafe');
      const amts = old.filter((r) => /^gx_gl(break|amt|showhow|disspx)$/.test(r.k)), amt = amts[0];   // Break, Show and how it shows
      const SEQ_G = { name: 'Sequencer', id: 'gx-seq', open: true, rows: [
        { type: 'note', text: 'Everything on in the Layers tab, in their order. Each plays one way. Always: all the time, at its level. Steps: its one-bar pattern (click a step for its height, or press and draw across the row; Alt or right-drag rubs out). Hits: when something happens: a sound hit (set in the Sound tab), the page\u2019s own events, the beat or the bar.' },
        { type: 'custom', build: (el) => buildSeq(el) },
      ] };
      const RHYTHM_G = { name: 'Timing', id: 'gx-rhythm', open: true, rows: [
        { type: 'note', text: 'The clock the steps play to, and how long a step or a hit stays on screen. Each lit step or hit makes a new cut with what plays then; Always effects change on their own beat.' },
        ch('gx_chsync', 'Steps follow', 'tempo', [['tempo', 'Tempo'], ['free', 'Free']], 'Tempo: a step is a sixteenth note, times Speed. Free: steps come at their own rate, so you can push it up and down by hand, with a macro or an LFO.'),
        Object.assign(sl('gx_chspeed', 'Speed', 0.25, 8, 0.01, 1, (v) => '×' + (v < 1 ? v.toFixed(2) : v.toFixed(1)), 'How fast the patterns play against the tempo. ×1: one bar per pattern.'), { when: { gx_chsync: 'tempo' } }),
        Object.assign(sl('gx_chrate', 'Rate', 0.5, 40, 0.1, 6, (v) => v.toFixed(1) + ' steps/s', 'Steps a second.'), { when: { gx_chsync: 'free' } }),
        sl('gx_chlen', 'Hit lasts', 1, 16, 1, 1, (v) => Math.round(v) + (v > 1.5 ? ' steps' : ' step'), 'How long a lit step or a hit stays on screen. Longer: hits run into each other and the picture is glitched more of the time.'),
        ch('gx_chreroll', 'Always changes', 'beat', [['step', 'Every step'], ['beat', 'Every beat'], ['bar', 'Every bar'], ['never', 'Never']], 'How often effects set to Always get a new cut (a new place and shape). Never: they hold still until something else cuts.'),
        sl('gx_chbuild', 'Build over', 0, 32, 1, 0, (v) => (v < 0.5 ? 'off' : Math.round(v) + (v > 1.5 ? ' bars' : ' bar')), 'Off: everything plays at its level. On: it starts quiet with only the first Glitch effect, the others come in one by one and everything grows, over this many bars (patterns); then it starts again.', { lfo: false }),
        { type: 'buttons', when: { gx_chbuild: '>0' }, buttons: [{ label: 'Restart build', onClick: () => chainAct('restart') }] },
      ].concat(amts, safe ? [safe] : [], old.filter((r) => r !== safe && !amts.includes(r)).map((r) => Object.assign({}, r, { when: HIDE }))) };
      PADS.rows[0] = { type: 'note', text: 'Pads play every glitch effect, lit in Layers or not. Tap for a burst of cuts, hold to keep them coming: a cut on every step. Each pad features one look; Cut is a plain cut. Keys 1–8, and ' + MIX_KEY.toUpperCase() + ' or Glitch on the bar for a cut.' };
      // the glitch's own settings shown whatever the old Glitch switch says (the layers say when it plays)
      // the old switches and 'when' settings are the layers' now: their rows hide, and rows that waited on them always show
      const GONE = ['gx_glon', 'gx_dmon', 'gx_dmwhen', 'gx_dmevery', 'gx_gron', 'gx_grwhen', 'gx_grchance', 'gx_grevery', 'gx_grrate'].concat(FLIP_LOOKS.map((x) => x[2]), ['gx_glwsrc', 'gx_glwbars', 'gx_gwon', 'gx_gnon', 'gx_pron', 'gx_smon', 'gx_ryon', 'gx_sdon', 'gx_pson', 'gx_ggon', 'gx_tyon']);
      const free = (g) => Object.assign({}, g, { rows: g.rows.map((r) => {
        if (r.k && GONE.includes(r.k)) return Object.assign({}, r, { when: HIDE });
        if (!r.when || !Object.keys(r.when).some((k) => GONE.includes(k))) return r;
        const w = Object.assign({}, r.when); GONE.forEach((k) => { delete w[k]; }); const r2 = Object.assign({}, r); if (Object.keys(w).length) r2.when = w; else delete r2.when; return r2; }).filter((r) => !(r.type === 'note' && /Kicks come from|switched off; its own settings|How often each treatment/.test(r.text || ''))) });
      const FAM_GROUPS = { Frame: ['Frame'], 'Colour flip': ['Treatments', 'Colour'], Bars: ['Stretch bars'], Warp: ['Warp and smear'], Rainbow: ['Rainbow'], Texture: ['Texture'], Mosaic: ['Mosaic & panels'] };
      const placed = new Set(['Pads', 'Cuts', 'Build', 'Datamosh', 'Effects', 'Glow', 'Grain', 'Prism', 'Self displacement', 'Grid lines']);
      const famTabs = FAMS.map(([fam]) => ({ id: famTab(fam), name: fam, groups: (FAM_GROUPS[fam] || []).map((n) => { placed.add(n); return byName(n); }).filter((g) => g.rows.length).map(free) }));
      famTabs.forEach((t) => { t.groups = t.groups.map((g) => (g.name === 'Treatments' ? Object.assign({}, g, { name: 'Colour flip', open: true, rows: [{ type: 'note', text: 'Colour flip turns the inside or the outside of the frame into one of its looks at each cut, picked at random from the looks lit here. Its level (in Rhythm): how much of the picture flips.' }, { type: 'custom', build: (el) => buildLooks(el) }].concat(g.rows) }) : g)); });
      const rest = GLITCH_TAB.groups.filter((g) => !placed.has(g.name) && g !== GFX_GROUP && g !== PADS);
      if (rest.length) famTabs[0].groups = famTabs[0].groups.concat(rest.map(free));         // anything new in Spectrogram's glitch lands somewhere
      HITS = [['beat', 'Beat'], ['bar', 'Bar']].concat((opt.events || []).filter((e) => Array.isArray(e) && e[0] !== 'gx-hit').map((e) => [e[0], e[1]]));
      const LAYERS_TAB = { id: 'cfx-layers', name: 'Layers', groups: [CHAIN_G] };
      const RHYTHM_TAB = { id: 'cfx-rhythm', name: 'Rhythm', groups: [SEQ_G, RHYTHM_G, PADS] };
      const MOSH_TAB = { id: 'cfx-mosh', name: 'Datamosh', groups: [free(DM_GROUP)] };
      MOSH_TAB.groups[0].rows.unshift({ type: 'note', text: 'The picture behaves like a video file with its keyframes torn out: the old picture sticks and gets dragged along by the new motion. Best with motion. It is switched on in Layers and when it plays is set in Rhythm; the Datamosh pad (8) moshes by hand.' });
      const whenSimple = (w, WV) => Object.keys(w).every((k) => {     // the kit's own test of a 'when' object (bundle.js whenOk)
        const want = w[k], v = WV[k], vs = String(v);
        if (Array.isArray(want)) return want.some((x) => String(x) === vs);
        if (typeof want === 'boolean') { const on = v === true || v === 'on' || v === 'yes' || (typeof v === 'number' && v !== 0) || vs === '1'; return want ? on : !on; }
        if (typeof want === 'string' && want[0] === '!') return vs !== want.slice(1);
        if (typeof want === 'string' && want[0] === '>') return Number(v) > Number(want.slice(1));
        if (typeof want === 'string' && want[0] === '<') return Number(v) < Number(want.slice(1));
        return String(want) === vs; });
      const gm = (v) => { try { const m = JSON.parse(v.gx_pat).m; return (m && m.grid) || 'steps'; } catch (e) { return 'steps'; } };
      const GRID_TAB2 = Object.assign({}, GRID_TAB, { groups: GRID_TAB.groups.map(free).map((g) => Object.assign({}, g, { rows: g.rows.map((r) => {
        const w0 = r.when, w = (f) => (v) => (typeof w0 === 'function' ? w0(v) : !w0 || whenSimple(w0, v)) && f(v);
        if (r.k === 'gx_gramt') return Object.assign({}, r, { when: HIDE });                          // the Level in Rhythm is its mix
        if (r.k === 'gx_grhold' || r.k === 'gx_grholdvar') return Object.assign({}, r, { when: w((v) => gm(v) === 'hits'), tip: r.k === 'gx_grhold' ? 'How long each hit stays fully in. Steps last Rhythm › Hit lasts.' : r.tip });
        if (r.k === 'gx_grreshuf') return Object.assign({}, r, { when: w((v) => gm(v) !== 'always') });
        if (r.label === 'Kick surge') return Object.assign({}, r, { label: 'Hit surge', tip: (r.tip || 'Speeds it up for a moment').replace(/Each kick/, 'Each hit') + ' Hits: its lit steps and hits in Rhythm, or every beat when it plays Always.' });
        if (r.k === 'gx_grshuffle') return Object.assign({}, r, { label: 'Reshuffle on hits', tip: 'Each of its lit steps or hits (Always: each beat) deals out a new random layout.' });
        if (r.k === 'gx_grbmode') return Object.assign({}, r, { options: r.options.map((o) => (o[0] === 'kick' ? [o[0], 'New size on hits'] : o)) });
        return r; }) })) });
      const GLOW_TAB = { id: 'post-glow', name: 'Glow', groups: [free(GLOW_G)] };
      FXTABS = [LAYERS_TAB, RHYTHM_TAB, MOSH_TAB].concat(GRID ? [GRID_TAB2] : [], famTabs.filter((t) => t.groups.length), [{ id: 'cfx-gl-disp', name: 'Displace', groups: [free(SD_G)] }, { id: 'cfx-gl-sort', name: 'Pixel sort', groups: [free(PS_G)] }, Object.assign({}, TY_TAB, { groups: [free(TYL_G)].concat(TY_GROUPS) }), { id: 'cfx-gl-gg', name: 'Grid lines', groups: [free(GG_G)] }, { id: 'post-smear', name: 'Smear', groups: [free(SMEAR_G)] }, { id: 'post-rays', name: 'Rays', groups: [free(RAYS_G)] }, { id: 'post-prism', name: 'Prism', groups: [free(PRISM_G)] }, GLOW_TAB, { id: 'post-grain', name: 'Grain', groups: [free(GRAIN_G)] }]);
      { const playG = (ids) => ({ name: 'Plays', flat: true, open: true, rows: [{ type: 'custom', build: (el) => buildPlay(el, ids) }] });   // [gallery] 2026-12-15
        const own = { 'cfx-mosh': ['mosh'], 'cfx-grid': ['grid'], 'cfx-gl-disp': ['ldisp'], 'cfx-gl-sort': ['lsort'], 'cfx-gl-type': ['ltype'], 'cfx-gl-gg': ['lgg'], 'post-glow': ['lglow'], 'post-grain': ['lgrain'], 'post-prism': ['lprism'], 'post-smear': ['lsmear'], 'post-rays': ['lrays'] };
        FAMS.forEach(([fam, ids]) => { own[famTab(fam)] = ids.filter((x) => CHIP_IDS.includes(x)).concat(fam === 'Rainbow' ? ['lrb'] : fam === 'Colour flip' ? ['lflip'] : []); });
        FXTABS.forEach((t) => { const ids = (own[t.id] || []).filter((x) => x !== 'grid' || GRID); if (ids.length) t.groups = [playG(ids)].concat(t.groups); }); }
      // the Tracker's tab (the kit's, added by tracker.js before this, or the page's own) moves to the end of the glitch's tabs
      const tkTab = TRK ? tabs0.find((t) => t && t.id === (TRK === 'trk' ? 'track' : 'tracker')) : null;
      if (Array.isArray(opt.tabs)) opt.tabs = tabs0.filter((t) => t !== tkTab).concat(FXTABS, tkTab ? [tkTab] : []);
    } else if (Array.isArray(opt.tabs)) opt.tabs = opt.tabs.concat(FXTABS);
    const KEYS = ['gx_tap'];
    [GLITCH_TAB, DM_GROUP].concat(GRID ? [GRID_TAB] : []).forEach((t) => (t.groups || [t]).forEach((g) => (g.rows || []).forEach((r) => { if (r.k && typeof r.value === 'number') DEFV[r.k] = r.value; })));
    const seenK = {};
    FXTABS.forEach((tb) => tb.groups.forEach((g) => g.rows.forEach((r) => { if (r.k && !seenK[r.k]) { seenK[r.k] = 1; KEYS.push(r.k); } if (r.colors) r.colors.forEach((c) => KEYS.push(c.k)); })));
    opt.keep = (opt.keep || []).concat(KEYS);
    RKEYS = KEYS.filter((k) => k !== 'gx_tap');             // presets leave the glitch settings alone
    opt.bar = (Array.isArray(opt.bar) ? opt.bar : []).concat([{ id: 'gx', label: 'Glitch', group: 'Pads', key: MIX_KEY.toUpperCase(), noRecord: true,
      run: () => { press('bar', 'cut', 'hand'); lift('bar', 'hand'); } }]);
    // the most played looks as pads on the canvas too (the panel's Rhythm › Pads has all eight); tap = a burst, hold = cuts keep coming
    const CANVAS_FEATS = ['slices', 'split', 'neg', 'mosh'], cvHeld = {};
    CANVAS_FEATS.forEach((f) => { const i = FEATS.findIndex((x) => x[0] === f);
      if (opt.bar.some((x) => x && x.label === FEATS[i][1])) return;   // the page has its own (Spectrogram's Datamosh)
      opt.bar.push({ id: 'gx-f-' + f, label: FEATS[i][1], group: 'Pads', key: String(i + 1), noRecord: true, pad: true,
        run: () => { if (cvHeld[f]) { cvHeld[f] = false; return; } press('cv' + f, f, 'hand'); lift('cv' + f, 'hand'); } }); });
    if (GRID) {
      const gk = used.b ? '' : 'B';
      opt.bar = opt.bar.concat([{ id: 'gx-grid', label: 'Grid', group: 'Grid', key: gk || undefined, on: () => (CHAIN ? mode(cst(), 'grid') !== 'off' : P.gx_gron === 'on'),
        run: () => gridToggle() }]);
      if (gk) opt.shortcuts = Object.assign({}, opt.shortcuts, { b: { label: 'Grid on / off', run: () => gridToggle() } });
    }
    opt.events = (opt.events || []).concat([['gx-hit', 'A glitch cut']]);
    opt.reactions = (opt.reactions || []).concat([
      ['gx-cut', 'Glitch cut', () => { G.feat = 'cut'; G.until = Math.max(G.until, G.now() + Math.max(0.05, +P.gx_tap || 0.5) * 1000); Glitch.fire(); }],
      ['gx-kick', 'Glitch kick', (a, sg) => glitchKick(sg)],
      ['gx-mosh', 'Datamosh', (a, sg) => dmTrigger(true, sg)],
    ].concat(GRID ? [['gx-gridin', 'Grid in', (a, sg) => { GS.kS = sg == null ? 1 : sg; withQ(() => gridIn()); }], ['gx-gridshuffle', 'Grid reshuffle', () => gridReshuffle()]] : []));
    panel = create(opt); P = panel.values;
    panel.on('change', (k) => { if (TY.eng && String(k).startsWith('gx_ty_')) TY.eng.changed(String(k).slice(6)); });   // [gallery] Type: a setting lays its page out again
    D.querySelectorAll('.ctl-pad').forEach((btn) => { const id = CANVAS_FEATS.find((f) => btn.title === FEATS.find((x) => x[0] === f)[1] + ' (' + (FEATS.findIndex((x) => x[0] === f) + 1) + ')'); if (!id) return;
      btn.addEventListener('pointerdown', (e) => { if (e.button) return; cvHeld[id] = true; press('cv' + id, id, 'hand'); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => btn.addEventListener(t, () => lift('cv' + id, 'hand'))); });
    if (CHAIN) { const tr = panel.trigger; panel.trigger = function (ev, sg) { hitEv(ev, sg); return tr.apply(this, arguments); }; }   // the panel's events are hits too
    { const tr = panel.trigger; panel.trigger = function (ev, sg) { if (TY.eng && /^snd-/.test(ev)) TY.eng.hit(ev, sg); return tr.apply(this, arguments); }; }   // [gallery] Type: Reacts to sound hears the sound's hits
    if (!(RND && RND.rendering)) { const st = D.createElement('style'); st.textContent = CSS; D.head.appendChild(st); }
    const tick = panel.tick;
    panel.tick = function () { ticked = true; return tick.apply(panel, arguments); };
    return panel;
  }

  // run straight after the experiment's frame (the frame callback that ticks the panel), in the same task
  let ticked = false;
  const rafPrev = W.requestAnimationFrame;
  W.requestAnimationFrame = function (cb) {
    return rafPrev.call(W, (ts) => {
      ticked = false;
      const r = cb(ts);
      if (ticked) { ticked = false; try { frame(); } catch (e) { console.error(e); } }
      return r;
    });
  };

  C.createPanel = createPanel; W.createPanel = createPanel;
  C.glitch = { hud: (cv) => { HUD = cv || null; }, order: () => chainOrder(), cut: () => press('test', 'cut', 'trigger') || lift('test', 'trigger'), hold: (on) => (on ? press('proj', 'cut', 'trigger') : lift('proj', 'trigger')),   // [gallery] a project's glitch cut: cuts keep coming while held
    state: () => ({ active: G.active(), cut: !!Glitch.state.cut, mosh: DM.active, live: Object.assign({}, LIVE), hits: Object.keys(chainHits), gridMix: chainQ && chainQ.gx_gramt, strength: Object.assign({}, hitS) }), pat: () => cst(), feats: FEATS.map((f) => f[0]),   // for tests
    // for pages with kicks of their own (Spectrogram). With the chain, its steps say when cuts come: a kick only moshes and kicks the grid, as their settings say
    // with the chain a kick is a hit like any other (the page triggers its event); here it only surges the grid's motion
    kick: (sg) => { if (!panel) return; const k = sg == null ? 1 : sg; if (CHAIN) { GS.kAge = 0; GS.kS = k; if (GRID) withQ(() => gridKick()); } else if (P.gx_glon !== 'on') { dmKick(k); if (GRID) { GS.kAge = 0; GS.kS = k; gridKick(); } } else glitchKick(k); },
    chain: () => CHAIN,
    mosh: () => { if (panel) dmTrigger(true); } };
})();

;
/* Tracker: boxes and frames that lock onto things in the picture and follow them, like a camera tracker.
   A layer of the gallery's kit, on every experiment, after Spectrogram's own Tracking (which follows the tops of its
   land and stays as it is there). Here the targets come from the finished picture itself: each frame a small copy of
   the experiment's canvas is read back, and its bright spots (or what moved since the last look) are the candidates.
   So it works on any experiment, WebGL or WebGPU, and in renders (the overlay is a full-window canvas, which the
   Render tab captures with the picture).
   Keys are prefixed tk_. A Tracker tab (before Glitch) and a Tracker switch on the bar (T). Spectrogram gets only the
   bar switch, for its own Tracking. */
(function () {
  'use strict';
  var C = window.Confluence;
  if (!C || C.__tracker || window.CFX_HOST) return;
  C.__tracker = true;
  if (C.clean) return;
  const W = window, D = document;

  const pct = (v) => Math.round(v * 100) + '%';
  const offOr = (f) => (v) => (v <= 0.001 ? 'off' : f(v));
  const times = (v) => v.toFixed(2) + '×';
  const sl = (k, label, min, max, step, value, format, tip, extra) => Object.assign({ k, label, min, max, step, value, format, tip }, extra || {});
  const ch = (k, label, value, options, tip) => ({ k, type: 'chips', label, value, options, tip });

  const TAB = { id: 'tracker', name: 'Tracker', groups: [
    { name: 'Targets', open: true, rows: [
      ch('tk_on', 'Tracking', 'off', [['off', 'Off'], ['on', 'On']], 'Boxes and frames lock onto things in the picture and follow them as they move, like a camera tracker. Drawn over the finished picture. T or Tracker on the bar.'),
      ch('tk_src', 'Lock onto', 'bright', [['bright', 'Bright spots'], ['move', 'Movement'], ['dark', 'Dark spots'], ['any', 'Anywhere']], 'Bright spots: the brightest points of the picture. Movement: whatever changed since the last look. Dark spots: holes and shadows. Anywhere: any spot, bright or dark.'),
      ch('tk_pick', 'Pick', 'strong', [['strong', 'Strongest first'], ['random', 'At random']], 'Strongest first: the brightest (or most moving) spots are locked first. At random: strong and weak alike, spread over the picture.'),
      sl('tk_count', 'Targets', 1, 64, 1, 8, (v) => Math.round(v) + '', 'How many things are tracked at once.', { lfo: false }),
      sl('tk_thr', 'Only above', 0, 1, 0.01, 0.25, pct, 'How strong a spot must be to be tracked: how bright, or how much it moved.'),
      sl('tk_space', 'Spacing', 1, 4, 1, 2, (v) => Math.round(v) + '', 'How far round a spot must be weaker for it to count, so the boxes spread out.', { lfo: false }),
      sl('tk_hold', 'Hold', 0, 20, 0.1, 0, (v) => (v < 0.05 ? 'until lost' : v.toFixed(1) + ' s'), 'How long a box stays locked before it lets go and finds something new. Until lost: it holds while its target stays in view.'),
      sl('tk_follow', 'Follow', 1, 40, 0.5, 14, (v) => v.toFixed(1), 'How tightly boxes follow their target. Low: they lag and glide behind it.'),
      sl('tk_reach', 'Search', 20, 300, 5, 80, (v) => Math.round(v) + ' px', 'How far a target may jump between looks and still be the same one.'),
    ] },
    { name: 'Look', rows: [
      ch('tk_style', 'Style', 'corners', [['corners', 'Corners'], ['box', 'Box'], ['boxcross', 'Box + cross'], ['cross', 'Cross'], ['labels', 'Labels only']], 'Labels only: no frames, just each target\'s label beside a small mark.'),
      ch('tk_shape', 'Shape', 'mixed', [['square', 'Squares'], ['rect', 'Rectangles'], ['mixed', 'Both']]),
      sl('tk_ratio', 'Longest rectangle', 1.3, 10, 0.1, 5, (v) => v.toFixed(1) + ' : 1', 'How long the longest rectangles get. Most stay moderate; a few stretch out to this, tall or wide.'),
      sl('tk_size', 'Size', 8, 220, 1, 46, (v) => Math.round(v) + ' px'),
      sl('tk_lw', 'Line width', 0.5, 4, 0.05, 1.2, (v) => v.toFixed(2) + ' px'),
      sl('tk_op', 'Opacity', 0.05, 1, 0.01, 0.85, pct),
      { type: 'color', colors: [{ k: 'tk_col', label: 'Tracking colour', value: '#ffffff' }] },
      ch('tk_label', 'Labels', 'data', [['none', 'None'], ['id', 'ID'], ['data', 'ID + data']], 'ID + data: each box shows its number, where it is and how strong its spot is.'),
      ch('tk_acquire', 'Lock-on', 'blink', [['none', 'Instant'], ['blink', 'Snap and blink']], 'Snap and blink: a new box closes in from wide and blinks as it locks.'),
      ch('tk_readout', 'Readout', 'on', [['off', 'Off'], ['on', 'On']], 'A small status line in the corner: how many are locked, and a frame counter.'),
      { type: 'sub', text: 'Network' },
      ch('tk_links', 'Lines', 'off', [['off', 'Off'], ['nearest', 'To nearest'], ['chain', 'Chain'], ['all', 'All in reach']], 'Lines join the targets on screen. To nearest: each to its closest few. Chain: one path through them all. All in reach: every pair within Reach.'),
      sl('tk_linkk', 'Links each', 1, 6, 1, 2, (v) => Math.round(v) + '', '', { lfo: false }),
      sl('tk_linkreach', 'Reach', 30, 2000, 5, 420, (v) => Math.round(v) + ' px', 'Targets further apart than this on screen are not joined.'),
      ch('tk_dash', 'Line style', 'solid', [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']]),
      sl('tk_linkw', 'Line width', 0.2, 3, 0.05, 1, times), sl('tk_linkop', 'Line opacity', 0.05, 1, 0.01, 0.75, pct),
    ] },
    { name: 'Outside the boxes', rows: [   /* [gallery] 2026-12-06: drawn by the glitch overlay (kit/glitch.js tkBlurPass) */
      sl('tk_blur', 'Blur', 0, 60, 0.5, 0, offOr((v) => Math.round(v) + ' px'), 'Everything outside the boxes goes out of focus; what is tracked stays sharp.'),
      sl('tk_blight', 'Light', -1, 1, 0.01, 0, (v) => (Math.abs(v) < 0.005 ? 'as is' : (v > 0 ? 'brighter ' : 'darker ') + Math.round(Math.abs(v) * 100) + '%'), 'Everything outside the boxes gets brighter (right) or darker (left).', { neutral: 0 }),
      Object.assign(sl('tk_bwin', 'Clear area', 0.5, 3, 0.01, 1, times, 'How big the sharp window is around each box: 1× = the box itself.'), { when: (v) => v.tk_blur > 0 || Math.abs(v.tk_blight) > 0.005 }),
      Object.assign(sl('tk_bsoft', 'Soft edge', 0, 120, 1, 0, offOr((v) => Math.round(v) + ' px'), 'Off: a hard edge right on the box. Higher: the sharp window fades into the blur.'), { when: (v) => v.tk_blur > 0 || Math.abs(v.tk_blight) > 0.005 }),
    ] },
  ] };

  /* ------------------------------------------------ reading a WebGPU picture on the GPU
     Drawing a WebGPU canvas into a 2D canvas (drawImage) makes Safari keep a snapshot of it, which it then shows now
     and then instead of the live picture: old frames (an earlier preset) blink in. So for WebGPU canvases the small copy
     is made on the GPU (a downsampling pass into a tiny texture, copied to a buffer and read back a frame later), and the
     canvas is never drawn anywhere. For that, every canvas context gets TEXTURE_BINDING and COPY_SRC usage when the
     page configures it, and the texture of the current frame is remembered. */
  let epoch = 0;
  const GPUX = (function () {
    const CC = window.GPUCanvasContext, TU = window.GPUTextureUsage;
    if (!CC || !TU || !CC.prototype.configure) return null;
    const conf = CC.prototype.configure, cur = CC.prototype.getCurrentTexture;
    CC.prototype.configure = function (c) {
      if (c && c.device && !(this.canvas && this.canvas.__gx)) {
        this.__cfxDev = c.device;
        c = Object.assign({}, c, { usage: (c.usage == null ? TU.RENDER_ATTACHMENT : c.usage) | TU.TEXTURE_BINDING | TU.COPY_SRC });
      }
      return conf.call(this, c);
    };
    CC.prototype.getCurrentTexture = function () {
      const t = cur.apply(this, arguments);
      this.__cfxTex = t; this.__cfxEp = epoch;
      return t;
    };
    return true;
  })();
  const GR = { dev: null, pipe: null, samp: null, tex: null, w: 0, h: 0, bufs: [], data: null, dw: 0, dh: 0, fail: false };
  const WGSL = 'struct O { @builtin(position) p: vec4f, @location(0) u: vec2f };\n' +
    '@vertex fn vs(@builtin(vertex_index) i: u32) -> O { var o: O; let x = f32((i << 1u) & 2u); let y = f32(i & 2u);\n' +
    '  o.p = vec4f(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0); o.u = vec2f(x, y); return o; }\n' +
    '@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var s: sampler;\n' +
    '@fragment fn fs(i: O) -> @location(0) vec4f { let d = vec2f(dpdx(i.u.x), dpdy(i.u.y)) * 0.25; var c = vec4f(0.0);\n' +
    '  c += textureSampleLevel(t, s, i.u + vec2f(-d.x, -d.y), 0.0); c += textureSampleLevel(t, s, i.u + vec2f(d.x, -d.y), 0.0);\n' +
    '  c += textureSampleLevel(t, s, i.u + vec2f(-d.x, d.y), 0.0); c += textureSampleLevel(t, s, i.u + vec2f(d.x, d.y), 0.0);\n' +
    '  return vec4f(clamp(c.rgb * 0.25, vec3f(0.0), vec3f(1.0)), 1.0); }';
  // returns 'gpu' when the canvas is WebGPU (pixels arrive in GR.data later), else null (use drawImage)
  function gpuLook(cv, w, h) {
    if (!GPUX || GR.fail) return null;
    let ctx = null;
    try { ctx = cv.getContext('webgpu'); } catch (e) { return null; }   // a WebGL canvas gives null here
    if (!ctx || !ctx.__cfxDev) return null;
    if (!ctx.__cfxTex || ctx.__cfxEp !== epoch) return 'gpu';           // nothing drawn this frame: keep the last copy
    const dev = ctx.__cfxDev, tex = ctx.__cfxTex;
    try {
      if (GR.dev !== dev) {
        GR.dev = dev; GR.tex = null; GR.bufs = [];
        const m = dev.createShaderModule({ code: WGSL });
        GR.pipe = dev.createRenderPipeline({ layout: 'auto', vertex: { module: m, entryPoint: 'vs' },
          fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] }, primitive: { topology: 'triangle-list' } });
        GR.samp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
      }
      if (!GR.tex || GR.w !== w || GR.h !== h) {
        GR.tex = dev.createTexture({ size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
        GR.w = w; GR.h = h; GR.bufs = [];
      }
      const bpr = Math.ceil(w * 4 / 256) * 256;
      let b = GR.bufs.find((x) => !x.busy);
      if (!b) {
        if (GR.bufs.length >= 3) return 'gpu';                          // all still on their way back
        b = { buf: dev.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), busy: false };
        GR.bufs.push(b);
      }
      dev.pushErrorScope('validation');
      const bg = dev.createBindGroup({ layout: GR.pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: tex.createView() }, { binding: 1, resource: GR.samp }] });
      const enc = dev.createCommandEncoder();
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: GR.tex.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
      pass.setPipeline(GR.pipe); pass.setBindGroup(0, bg); pass.draw(3); pass.end();
      enc.copyTextureToBuffer({ texture: GR.tex }, { buffer: b.buf, bytesPerRow: bpr }, [w, h]);
      dev.queue.submit([enc.finish()]);
      dev.popErrorScope().then((err) => { if (err) { GR.fail = true; console.warn('Tracker: reading the picture on the GPU failed, using a copy instead.', err.message); } });
      b.busy = true;
      const buf = b.buf;
      buf.mapAsync(GPUMapMode.READ).then(() => {
        const src8 = new Uint8Array(buf.getMappedRange()), out = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y++) out.set(src8.subarray(y * bpr, y * bpr + w * 4), y * w * 4);
        buf.unmap(); b.busy = false;
        if (GR.w === w && GR.h === h) { GR.data = out; GR.dw = w; GR.dh = h; }
      }, () => { b.busy = false; });
    } catch (e) { GR.fail = true; console.warn('Tracker: reading the picture on the GPU failed, using a copy instead.', e); return null; }
    return 'gpu';
  }

  /* ------------------------------------------------ reading the picture */
  const GW = 112;                                       // the small copy's width; its height follows the canvas
  let P = null, panel = null, src = null, hud = null, hctx = null, small = null, sctx = null, prev = null, frameN = 0, looks = 0;
  const TR = { tracks: [], cand: [], next: 1, shown: false, real: 0 };
  function findCanvas() {
    let best = null, area = 0;
    D.querySelectorAll('canvas').forEach((c) => {
      if (c.__gx || c.__tk || (c.closest && c.closest('.ctl-panel, .ctl-bar, .ctl-fab, .cfx-ui'))) return;
      const a = (c.width || 0) * (c.height || 0); if (a > area) { area = a; best = c; }
    });
    return best;
  }
  function ensure() {
    if (!src || !src.isConnected) src = findCanvas();
    if (!src) return false;
    if (!hud || !hud.isConnected) {
      hud = D.createElement('canvas'); hud.__tk = true; hud.setAttribute('aria-hidden', 'true');
      const z = parseInt(getComputedStyle(src).zIndex, 10);
      hud.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:' + ((isNaN(z) ? 0 : z) + 2);
      src.after(hud);
      hctx = hud.getContext('2d');
    }
    if (!small) { small = D.createElement('canvas'); sctx = small.getContext('2d', { willReadFrequently: true }); }
    return true;
  }
  // candidates: local peaks of a score over a small copy of the picture, in the canvas's own pixels
  function look() {
    const own = SRCS[P.tk_src];
    if (own) {                                           // [gallery] the page's own things: it says where they are in the picture
      let list = []; try { list = own.points() || []; } catch (e) { console.error(e); }
      const thr = +P.tk_thr, out = [];
      list.forEach((q, i) => {
        const w = q.w === undefined ? 1 : Math.min(1, Math.max(0, +q.w));
        if (w < thr || !(q.x >= 0 && q.x <= 1 && q.y >= 0 && q.y <= 1)) return;
        out.push({ x: q.x * src.width, y: q.y * src.height, w, l: q.l === undefined ? 1 : +q.l, r: Math.abs((Math.sin((q.id === undefined ? i : +q.id) * 78.233 + 1.7) * 43758.5453) % 1) });
      });
      TR.cand = out; looks++; prev = null;
      return;
    }
    const gh = Math.max(8, Math.round(GW * src.height / Math.max(1, src.width)));
    if (small.width !== GW || small.height !== gh) { small.width = GW; small.height = gh; prev = null; }
    let d;
    if (gpuLook(src, GW, gh) === 'gpu') {                // WebGPU: never drawImage the canvas (Safari blinks old frames)
      if (!GR.data || GR.dw !== GW || GR.dh !== gh) return;
      d = GR.data;
    } else {
      try { sctx.drawImage(src, 0, 0, GW, gh); } catch (e) { return; }
      d = sctx.getImageData(0, 0, GW, gh).data;
    }
    const n = GW * gh, L = new Float32Array(n);
    for (let i = 0; i < n; i++) L[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
    const S = new Float32Array(n), mode = P.tk_src;
    for (let i = 0; i < n; i++) {
      S[i] = mode === 'move' ? (prev ? Math.min(1, Math.abs(L[i] - prev[i]) * 4) : 0)
        : mode === 'dark' ? 1 - L[i]
        : mode === 'any' ? 0.5 + 0.5 * Math.abs((Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1)
        : L[i];
    }
    prev = L;
    const r = Math.max(1, Math.round(P.tk_space)), thr = +P.tk_thr, sx = src.width / GW, sy = src.height / gh, out = [];
    for (let y = r; y < gh - r; y++) for (let x = r; x < GW - r; x++) {
      const v = S[y * GW + x]; if (v < thr) continue;
      let peak = true;
      for (let j = -r; j <= r && peak; j++) for (let k = -r; k <= r; k++) { if ((j || k) && S[(y + j) * GW + x + k] > v) { peak = false; break; } }
      if (peak) out.push({ x: (x + 0.5) * sx, y: (y + 0.5) * sy, w: v, l: L[y * GW + x], r: Math.abs((Math.sin((y * GW + x) * 78.233 + 1.7) * 43758.5453) % 1) });
    }
    TR.cand = out; looks++;
  }

  function hexRGB(h) { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '')); const n = m ? parseInt(m[1], 16) : 0xffffff; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

  function frame(dtR) {
    if (!P) return;
    if (P.tk_on !== 'on') { if (TR.shown) { hctx.clearRect(0, 0, hud.width, hud.height); TR.shown = false; TR.tracks = []; } return; }
    if (!ensure()) return;
    TR.shown = true; frameN++; TR.real += dtR;
    if (hud.width !== src.width || hud.height !== src.height) { hud.width = src.width; hud.height = src.height; }
    const Wd = hud.width, Hd = hud.height, dpr = Wd / Math.max(1, W.innerWidth) / (C.render && C.render.view ? C.render.view() : 1);   // [gallery] sizes are on-screen px, also at a fixed canvas size
    if (frameN % 2 === 0 || !TR.cand.length || SRCS[P.tk_src]) look();     // every other frame: reading back costs
    const margin = 0.04 * Math.min(Wd, Hd);
    const pts = TR.cand.filter((q) => q.x > margin && q.x < Wd - margin && q.y > margin && q.y < Hd - margin).map((q) => Object.assign({}, q, { used: false }));
    if (P.tk_pick === 'random') pts.sort((a, b) => b.r - a.r); else pts.sort((a, b) => b.w - a.w);
    const now = TR.real, R = P.tk_reach * dpr;
    for (const t of TR.tracks) {                         // keep each box on the nearest spot to where it was
      let best = null, bd = R * R;
      for (const q of pts) { if (q.used) continue; const e = (q.x - t.tx) ** 2 + (q.y - t.ty) ** 2; if (e < bd) { bd = e; best = q; } }
      if (best && !t.release) { best.used = true; t.tx = best.x; t.ty = best.y; t.w = best.w; t.l = best.l; t.lost = 0; }
      else t.lost += dtR;
      if (P.tk_hold > 0.05 && now - t.born > P.tk_hold) t.release = true;
      if (t.release) t.lost = Math.max(t.lost, 0.01);
    }
    TR.tracks = TR.tracks.filter((t) => t.lost < 0.25 && !(t.release && t.lost > 0));
    const want = Math.round(P.tk_count), sep = Math.max(P.tk_size * 1.6, 70) * dpr;
    for (const q of pts) {                               // lock onto new spots, strongest first, spread apart
      if (TR.tracks.filter((t) => !t.release).length >= want) break;
      if (q.used || TR.tracks.some((t) => (t.tx - q.x) ** 2 + (t.ty - q.y) ** 2 < sep * sep)) continue;
      q.used = true;
      const ext = () => 1.25 + (Math.max(1.3, P.tk_ratio) - 1.25) * Math.pow(Math.random(), 1.6);
      const shape = P.tk_shape === 'square' ? 1 : P.tk_shape === 'rect' ? ext() : (Math.random() < 0.4 ? 1 : ext());
      TR.tracks.push({ id: TR.next++ % 100, x: q.x, y: q.y, tx: q.x, ty: q.y, w: q.w, l: q.l, born: now, lost: 0, release: false, ar: shape, tall: Math.random() < 0.35 });
    }
    draw(dtR, Wd, Hd, dpr, now);
  }

  function draw(dtR, Wd, Hd, dpr, now) {
    hctx.clearRect(0, 0, Wd, Hd);
    const rgb = 'rgb(' + hexRGB(P.tk_col).join(',') + ')';
    hctx.strokeStyle = rgb; hctx.fillStyle = rgb; hctx.lineWidth = P.tk_lw * dpr; hctx.lineCap = 'square';
    hctx.font = Math.round(9.5 * dpr) + 'px ui-monospace, Menlo, monospace'; hctx.textBaseline = 'bottom';
    const k = 1 - Math.exp(-dtR * P.tk_follow);
    let locked = 0; TR.boxes = [];
    const labels = [], vis = [];
    for (const t of TR.tracks) {
      t.x += (t.tx - t.x) * k; t.y += (t.ty - t.y) * k;
      const age = now - t.born, a = Math.min(1, age / 0.35);
      let alpha = P.tk_op, grow = 1;
      if (P.tk_acquire === 'blink' && a < 1) { grow = 1 + 1.6 * (1 - a) * (1 - a); alpha *= Math.floor(a * 7) % 2 ? 0.25 : 1; }
      if (a >= 1 && !t.release) locked++;
      let w = P.tk_size * dpr * grow, h = w;
      if (t.ar > 1) { if (t.tall) h = w * t.ar; else w = w * t.ar; }
      const x0 = t.x - w / 2, y0 = t.y - h / 2, onlyLabel = P.tk_style === 'labels';
      TR.boxes.push([t.x, t.y, w / 2, h / 2]);           // [gallery] the sharp windows for Outside the boxes
      vis.push({ t, w: onlyLabel ? 6 * dpr : w, h: onlyLabel ? 6 * dpr : h, alpha });
      hctx.globalAlpha = alpha;
      hctx.beginPath();
      if (P.tk_style === 'corners') {
        const c = Math.min(w, h) * 0.28;
        for (const [cx, cy, sx, sy] of [[x0, y0, 1, 1], [x0 + w, y0, -1, 1], [x0, y0 + h, 1, -1], [x0 + w, y0 + h, -1, -1]]) {
          hctx.moveTo(cx + sx * c, cy); hctx.lineTo(cx, cy); hctx.lineTo(cx, cy + sy * c);
        }
      }
      if (P.tk_style === 'box' || P.tk_style === 'boxcross') hctx.rect(x0, y0, w, h);
      if (P.tk_style === 'boxcross' || P.tk_style === 'cross') {
        const c = Math.min(w, h) * (P.tk_style === 'cross' ? 0.5 : 0.18);
        hctx.moveTo(t.x - c, t.y); hctx.lineTo(t.x + c, t.y); hctx.moveTo(t.x, t.y - c); hctx.lineTo(t.x, t.y + c);
      }
      hctx.stroke();
      if (onlyLabel) hctx.fillRect(t.x - 1.5 * dpr, t.y - 1.5 * dpr, 3 * dpr, 3 * dpr);
      if (P.tk_label !== 'none' || onlyLabel) {          // a label, unless it would land on one already drawn
        let txt = 'T' + String(t.id).padStart(2, '0');
        if (P.tk_label === 'data') txt += '  X' + Math.round(t.x / dpr) + ' Y' + Math.round(t.y / dpr) + '  L' + t.l.toFixed(2);
        const lw = hctx.measureText(txt).width, lh = 11 * dpr;
        const lx = onlyLabel ? t.x + 5 * dpr : x0, by = onlyLabel ? t.y - 4 * dpr : y0 - 3 * dpr, ly = by - lh;
        if (!labels.some((r) => lx < r[0] + r[2] && lx + lw > r[0] && ly < r[1] + r[3] && ly + lh > r[1])) { hctx.fillText(txt, lx, by); labels.push([lx, ly, lw, lh]); }
      }
    }
    if (P.tk_links !== 'off' && vis.length > 1) {        // the network: lines between the targets on screen
      const reach = P.tk_linkreach * dpr, K = Math.round(P.tk_linkk), pairs = new Set(), list = [];
      const add = (i, j) => { const key = i < j ? i + ',' + j : j + ',' + i; if (!pairs.has(key)) { pairs.add(key); list.push([i, j]); } };
      const dist2 = (i, j) => (vis[i].t.x - vis[j].t.x) ** 2 + (vis[i].t.y - vis[j].t.y) ** 2;
      if (P.tk_links === 'chain') {
        const left = vis.map((_, i) => i); let cur = left.shift();
        while (left.length) { let bi = 0; for (let n = 1; n < left.length; n++) if (dist2(cur, left[n]) < dist2(cur, left[bi])) bi = n; const nx = left.splice(bi, 1)[0]; if (dist2(cur, nx) <= reach * reach) add(cur, nx); cur = nx; }
      } else {
        for (let i = 0; i < vis.length; i++) {
          const o = vis.map((_, j) => j).filter((j) => j !== i && dist2(i, j) <= reach * reach).sort((a2, b2) => dist2(i, a2) - dist2(i, b2));
          for (const j of (P.tk_links === 'all' ? o : o.slice(0, K))) add(i, j);
        }
      }
      const exitT = (v, dx, dy) => { const hx = v.w / 2 + 2 * dpr, hy = v.h / 2 + 2 * dpr; return Math.min(dx ? hx / Math.abs(dx) : 1e9, dy ? hy / Math.abs(dy) : 1e9); };
      hctx.setLineDash(P.tk_dash === 'dashed' ? [6 * dpr, 4 * dpr] : P.tk_dash === 'dotted' ? [1 * dpr, 4 * dpr] : []);
      hctx.lineWidth = P.tk_lw * dpr * P.tk_linkw;
      for (const [i, j] of list) {
        const A = vis[i], B = vis[j], dx = B.t.x - A.t.x, dy = B.t.y - A.t.y;
        if (Math.hypot(dx, dy) < 1) continue;
        const ta = exitT(A, dx, dy), tb = exitT(B, dx, dy);
        if (ta + tb >= 1) continue;
        hctx.globalAlpha = Math.min(A.alpha, B.alpha) * P.tk_linkop;
        hctx.beginPath(); hctx.moveTo(A.t.x + dx * ta, A.t.y + dy * ta); hctx.lineTo(B.t.x - dx * tb, B.t.y - dy * tb); hctx.stroke();
      }
      hctx.setLineDash([]);
    }
    if (P.tk_readout === 'on') {                         // a small status line in the corner
      hctx.globalAlpha = P.tk_op * 0.9; hctx.textBaseline = 'bottom';   // bottom left: the bar is top left
      hctx.fillText('TRK ' + String(locked).padStart(2, '0') + '/' + String(Math.round(P.tk_count)).padStart(2, '0') + '  F' + String(frameN).padStart(6, '0'), 14 * dpr, Hd - 12 * dpr);
    }
    hctx.globalAlpha = 1;
  }

  /* ------------------------------------------------ the panel */
  const create = C.createPanel;
  function createPanel(opt) {
    opt = Object.assign({}, opt);
    const own = (opt.tabs || []).some((t) => t && (t.id === 'track' || t.id === 'tracker'));    // Spectrogram: its own Tracking
    const KEY = own ? 'trk' : 'tk_on';
    const used = {}; Object.keys(opt.shortcuts || {}).forEach((k) => { used[k.toLowerCase()] = true; });
    const hot = used.t ? null : 't';
    const flip = () => { if (panel) panel.set(KEY, panel.values[KEY] === 'on' ? 'off' : 'on'); };
    if (hot) opt.shortcuts = Object.assign({}, opt.shortcuts, { [hot]: { label: 'Tracker', run: flip } });
    opt.bar = (Array.isArray(opt.bar) ? opt.bar : []).concat([{ id: 'tk', label: 'Tracker', key: hot ? hot.toUpperCase() : undefined, group: own ? 'Track › Targets' : 'Tracker › Targets',
      on: () => !!panel && panel.values[KEY] === 'on', run: flip }]);
    if (!own) {
      // [gallery] `track: [{ id, name, tip, points() }]`: things of its own a page offers under Lock onto, beside the
      // picture's bright spots and movement. points() gives [{ x, y, w, id }]: place as shares of the picture (0..1 from
      // its top left), strength 0..1 (Only above applies), and a steady number per thing if it has one.
      SRCS = {};
      let tab = TAB;
      const mine = (Array.isArray(opt.track) ? opt.track : []).filter((s) => s && s.id && typeof s.points === 'function' && !/^(bright|move|dark|any)$/.test(s.id));
      if (mine.length) {
        mine.forEach((s) => { SRCS[s.id] = s; });
        tab = Object.assign({}, TAB, { groups: TAB.groups.map((g) => Object.assign({}, g, { rows: g.rows.map((r) => (r.k !== 'tk_src' ? r : Object.assign({}, r, {
          options: mine.map((s) => [s.id, s.name || s.id]).concat(r.options),
          tip: mine.map((s) => (s.name || s.id) + ': ' + (s.tip || 'this page\u2019s own.')).join(' ') + ' ' + r.tip }))) })) });
      }
      if (Array.isArray(opt.tabs)) opt.tabs = opt.tabs.concat([tab]);
      const KEYS = [];
      TAB.groups.forEach((g) => g.rows.forEach((r) => { if (r.k) KEYS.push(r.k); if (r.colors) r.colors.forEach((c) => KEYS.push(c.k)); }));
      opt.keep = (opt.keep || []).concat(KEYS);          // presets leave the tracker alone
      opt.reactions = (opt.reactions || []).concat([['tk-retarget', 'Tracker finds new targets', () => { TR.tracks.forEach((t) => { t.release = true; }); }]]);
    }
    panel = create(opt);
    if (own) return panel;
    P = panel.values;
    const tick = panel.tick;
    panel.tick = function (dt) { ticked = true; lastDt = Math.min(0.25, Math.max(0, +dt || 0)); return tick.apply(panel, arguments); };
    return panel;
  }

  // run straight after the experiment's frame (the frame callback that ticks the panel), in the same task, so the
  // picture can still be read
  let ticked = false, lastDt = 1 / 60, SRCS = {};
  const rafPrev = W.requestAnimationFrame;
  W.requestAnimationFrame = function (cb) {
    return rafPrev.call(W, (ts) => {
      ticked = false; epoch++;
      const r = cb(ts);
      if (ticked) { ticked = false; try { frame(lastDt); } catch (e) { console.error(e); } }
      return r;
    });
  };

  C.createPanel = createPanel; W.createPanel = createPanel;
  C.tracker = { blur: () => {                            // [gallery] for the glitch overlay: null unless Outside the boxes is in use
    if (!P || P.tk_on !== 'on' || !TR.shown) return null;
    const vw = C.render && C.render.view ? C.render.view() : 1, px = (+P.tk_blur || 0) / vw, light = +P.tk_blight || 0;
    return px > 0.001 || Math.abs(light) > 0.005 ? { boxes: TR.boxes || [], px, light, win: +P.tk_bwin || 1, soft: (+P.tk_bsoft || 0) / vw } : null;
  }, state: () => ({ on: !!P && P.tk_on === 'on', looks, cand: TR.cand.length, tracks: TR.tracks.length, gpu: !!GR.data, gpuFail: GR.fail }) };   // for tests
})();

;
/* Sound: an audio file the experiment listens to. A layer of the gallery's kit, on every experiment except Spectrogram
   (which has its own Sound tab). Drop a file anywhere on the page, or Load file in the Sound tab; it plays out loud and
   loops, and the page remembers it (IndexedDB) until it is removed.
   What it gives the panel:
     - four moments for Triggers and for an LFO's kick: Bass hit, Snare hit, Hi-hat, Loud moment (events snd-kick,
       snd-snare, snd-hat, snd-loud)
     - window.Confluence.sound.level(band), band 'bass' | 'mid' | 'high' | 'level', each 0..1, which an LFO set to
       Follows: Sound reads (kit/src/bundle.js, LFO_BANDS)
   Keys are prefixed snd_. The tab's id is 'audio', so it sits under the rail's Audio icon.
   Renders: a take records the levels and the hits as they were heard (C.render.note) and a render plays them back;
   the take also notes where in the file it was (render.js, C.render.sound), so the MP4 carries that stretch of the file.
   The tab: the file with a scrub bar (its waveform; click or drag to jump), a frequency view with the three hit bands
   on it (drag a band's edges for its frequencies, its line for its threshold; or the From / To / Threshold knobs), and
   the four levels LFOs follow. A hit: the band's level (its top 24 dB, auto-levelled) rises across its threshold.
   Browsers only start sound after a click or a key (Safari doesn't count a drop): when one is blocked the tab says so and
   the next click or key anywhere starts it. */
(function () {
  'use strict';
  var C = window.Confluence;
  if (!C || C.__audio) return;
  C.__audio = true;
  if (C.clean) return;
  const W = window, D = document;
  const RENDERING = /[?&]render=/.test(location.search);
  /* [project] the project page (CFX_HOST) holds one song for the whole project: it follows the timeline, and its hits and
     levels reach every scene. An experiment inside a project (?project) has no Sound of its own: it hears the project's. */
  const HOST = !!W.CFX_HOST, INPROJ = !HOST && /[?&]project\b/.test(location.search);
  const hostSound = () => { try { return W.parent !== W && W.parent.Confluence && W.parent.Confluence.sound; } catch (e) { return null; } };

  const pct = (v) => Math.round(v * 100) + '%';
  const times = (v) => v.toFixed(2) + '×';
  const sl = (k, label, min, max, step, value, format, tip, extra) => Object.assign({ k, label, min, max, step, value, format, tip }, extra || {});
  const ch = (k, label, value, options, tip) => ({ k, type: 'chips', label, value, options, tip });

  const EVENTS = [['snd-kick', 'Bass hit'], ['snd-snare', 'Snare hit'], ['snd-hat', 'Hi-hat'], ['snd-loud', 'Loud moment']];
  const BANDS = {                                       // Hz: what each level listens to
    bass: [25, 250], mid: [250, 2000], high: [2000, 16000], level: [25, 16000],
  };
  /* the hit bands: knobs hold a position 0..1 along a log scale of 20 Hz .. 16 kHz */
  const F0 = 20, FR = 800, hz = (v) => F0 * Math.pow(FR, Math.max(0, Math.min(1, v))), pos = (f) => Math.log(Math.max(F0, f) / F0) / Math.log(FR);
  const fmtHz = (v) => { const f = hz(v); return f >= 1000 ? (f / 1000).toFixed(f >= 10000 ? 0 : 1) + ' kHz' : Math.round(f) + ' Hz'; };
  const HB = [                                           // id, name, key prefix, default from / to (Hz), threshold
    ['kick', 'Bass hit', 'snd_k', 30, 120, 0.9],
    ['snare', 'Snare hit', 'snd_s', 1500, 4500, 0.85],
    ['hat', 'Hi-hat', 'snd_h', 7000, 15000, 0.9],
  ];
  const band = (h) => { const b = HB.find((x) => x[0] === h); let lo = hz(+P[b[2] + '_lo']), hi = hz(+P[b[2] + '_hi']); if (hi < lo) [lo, hi] = [hi, lo]; return { lo, hi, thr: +P[b[2] + '_thr'] }; };
  const GAP = { kick: 0, snare: 0.14, hat: 0.08, loud: 2.0 };   // seconds a hit waits before it can fire again (Bass hit: none, it only has to fall back under its threshold first)

  /* ------------------------------------------------ the sound */
  const S = {
    name: '', url: '', el: null, ctx: null, src: null, gain: null, an: null, buf: null,
    want: false,                                         // the person pressed Play (pause of the page stops it for a while)
    lv: { bass: 0, mid: 0, high: 0, level: 0 }, hit: { kick: 0, snare: 0, hat: 0, loud: 0 },
    peak: {}, top: {}, pend: {}, prev: {}, arm: {}, hv: { kick: 0, snare: 0, hat: 0 }, str: {}, solo: '', dragSolo: '', slow: 0, last: {}, count: {}, ui: null, replay: false, blocked: false, wave: null,
  };
  const playing = () => !!S.off || !!(S.el && !S.el.paused && !S.el.ended);   // S.off: an offline pass (analyse) is listening
  let panel = null, P = null, isPaused = () => false;
  let VID = false;                                       // a page that passes video: true: the file may be a video, played by a <video> the page draws (C.sound.el())

  function ensureCtx() {
    if (S.ctx) return S.ctx;
    const AC = W.AudioContext || W.webkitAudioContext; if (!AC) return null;
    S.ctx = new AC();
    S.gain = S.ctx.createGain();
    S.an = S.ctx.createAnalyser(); S.an.fftSize = 2048; S.an.smoothingTimeConstant = 0.35;
    S.an.minDecibels = -100; S.an.maxDecibels = -10;
    S.buf = new Float32Array(S.an.frequencyBinCount);
    S.gain.connect(S.ctx.destination);
    /* hits listen to three filtered copies of the sound, read as the audio itself (not a frame's snapshot), in 10 ms
       slices since the last look: so a slow frame rate misses nothing */
    S.hb = {};
    HB.forEach(([h]) => {                                // a band: high-pass at its From, low-pass at its To
      const flt = S.ctx.createBiquadFilter(), lp = S.ctx.createBiquadFilter();
      flt.type = 'highpass'; lp.type = 'lowpass'; flt.Q.value = lp.Q.value = 0.7;
      const an = S.ctx.createAnalyser(); an.fftSize = 8192; flt.connect(lp); lp.connect(an);
      const out = S.ctx.createGain(); out.gain.value = 0; lp.connect(out); out.connect(S.ctx.destination);   // Hear: the band alone, as the hit hears it
      S.hb[h] = { flt, lp, an, out, buf: new Float32Array(an.fftSize), lo: 0, hi: 0 };
    });
    return S.ctx;
  }
  function attach(file) {
    if (!file) return;
    if (S.url) { try { URL.revokeObjectURL(S.url); } catch (e) {} }
    S.name = file.name || 'Audio file';
    S.url = URL.createObjectURL(file);
    if (!S.el) {
      S.el = VID ? Object.assign(D.createElement('video'), { playsInline: true, preload: 'auto' }) : new Audio(); S.el.loop = !HOST; S.el.crossOrigin = 'anonymous';
      S.el.addEventListener('play', ui); S.el.addEventListener('pause', ui); S.el.addEventListener('ended', ui);
      S.el.addEventListener('playing', () => storeOn(true));
    }
    S.el.src = S.url;
    S.wave = null; wave(file);
    ui();
  }
  /* the scrub bar's waveform: the loudest point in each of 400 slices of the file */
  function wave(file) {
    const OC = W.OfflineAudioContext || W.webkitOfflineAudioContext; if (!OC || !file.arrayBuffer) return;
    if (VID && file.size > 4e8) return;                  // a long video: no waveform (decoding all its sound at once would take too much memory)
    const name = S.name;
    file.arrayBuffer().then((ab) => new Promise((ok, no) => { const r = new OC(1, 1, 44100).decodeAudioData(ab, ok, no); if (r && r.then) r.then(ok, no); })).then((buf) => {
      if (S.name !== name) return;
      const n = HOST ? 4000 : 400, out = new Float32Array(n), chs = [];
      for (let c = 0; c < buf.numberOfChannels; c++) chs.push(buf.getChannelData(c));
      const per = Math.max(1, Math.floor(buf.length / n));
      for (let i = 0; i < n; i++) {
        let m = 0; const a = i * per, b = Math.min(buf.length, a + per);
        for (const d of chs) for (let j = a; j < b; j += 4) { const v = Math.abs(d[j]); if (v > m) m = v; }
        out[i] = m;
      }
      let top = 0; out.forEach((v) => { if (v > top) top = v; });
      S.wave = out.map((v) => (top ? Math.sqrt(v / top) : 0)); ui();
    }).catch(() => {});
  }
  /* Hear: the whole sound, or one hit band alone (picked below the frequency view, or while dragging a band) */
  const soloNow = () => S.dragSolo || S.solo || '';
  function hear() {
    if (!S.ctx || !S.gain || S.ctx.state === "closed") return;
    const so = soloNow(), vol = +P.snd_vol, t = S.ctx.currentTime;
    const to = (g, v) => { if (Math.abs(g.value - v) > 1e-4) g.setTargetAtTime(v, t, 0.012); };
    to(S.gain.gain, so || S.muted ? 0 : vol);
    for (const h in S.hb) to(S.hb[h].out.gain, h === so && !S.muted ? vol * 1.6 : 0);   // a band alone is quieter than the whole: a little louder
  }
  function connect() {
    if (!ensureCtx()) return false;
    if (!S.src) { S.src = S.ctx.createMediaElementSource(S.el); S.src.connect(S.an); S.an.connect(S.gain); Object.values(S.hb).forEach((b) => S.src.connect(b.flt)); S.at = -1; }
    return true;
  }
  function play() {
    if (RENDERING) return;
    if (!S.el) { pick(); return; }
    S.want = true;
    if (!connect()) return;
    S.ctx.resume().catch(() => {});
    S.el.play().then(() => { S.blocked = false; ui(); }, (e) => { if (e && e.name === 'AbortError') return; S.blocked = true; ui(); });   // blocked: the next click or key starts it (a pause before it started is not a block)
  }
  /* any click or key on the page counts as permission to play: start a blocked sound then */
  ['pointerdown', 'keydown'].forEach((ev) => W.addEventListener(ev, () => {
    if (S.ctx && S.ctx.state === 'suspended') S.ctx.resume().catch(() => {});
    if (S.blocked && S.want && S.el && !playing() && !isPaused()) play();
  }, true));
  function stop() { if (S.want) storeOn(false); S.want = false; S.blocked = false; if (S.el) S.el.pause(); ui(); }
  function seek(f) {
    if (!(S.el && isFinite(S.el.duration))) return;
    const t = Math.max(0, Math.min(1, f)) * S.el.duration;
    if (HOST && C.sound && typeof C.sound.onseek === 'function') { try { C.sound.onseek(t); } catch (e) {} }   // [project] the song follows the timeline: move that
    S.el.currentTime = t; S.at = -1; ui();
  }
  function toggle() { if (playing()) stop(); else play(); }
  function pick() {
    if (S.pick) S.pick.remove();
    const i = S.pick = D.createElement('input'); i.type = 'file'; i.accept = (VID ? 'video/*,.mp4,.mov,.m4v,.mkv,' : '') + 'audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.aif,.aiff,.webm';
    i.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;opacity:0';
    D.body.appendChild(i);                               // kept in the page until a file comes (a lone input can be lost before it reports one)
    let done = false;
    const got = () => { if (done) return; const f = i.files && i.files[0]; if (!f) return; done = true; if (!take(f, true)) S.bad = f.name, ui(); };
    i.addEventListener('change', got); i.addEventListener('input', got);
    i.click();
  }
  function take(f, start) {
    if (!f || !/^audio\//.test(f.type || '') && !/\.(mp3|wav|ogg|m4a|aac|flac|aiff?|webm)$/i.test(f.name || '') && !(VID && (/^video\//.test(f.type || '') || /\.(mp4|mov|m4v|mkv)$/i.test(f.name || '')))) return false;
    S.bad = ''; attach(f); store(f);
    if (start && !HOST) play();                         // [project] the song waits for the project's play
    return true;
  }
  function remove() {
    stop();
    if (S.el) { S.el.removeAttribute('src'); S.el.load(); }
    if (S.url) { try { URL.revokeObjectURL(S.url); } catch (e) {} }
    S.name = ''; S.url = ''; S.el = null; S.src = null;
    if (S.ctx) { try { S.ctx.close(); } catch (e) {} S.ctx = null; }
    Object.keys(S.lv).forEach((b) => { S.lv[b] = 0; });
    unstore(); ui();
  }

  /* the file is kept (one for each page) so it is still there next time */
  const DB = 'cfx-audio', STORE = 'files', KEY = W.CFX_SOUND_KEY || location.pathname.replace(/index\.html$/, '');
  function db() {
    return new Promise((ok, no) => {
      if (!W.indexedDB) return no(new Error('no indexedDB'));
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
  }
  function store(f, on) { db().then((d) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put({ name: f.name, type: f.type, blob: f, on: !!on }, KEY); }).catch(() => {}); }
  function storeOn(on) { db().then((d) => { const os = d.transaction(STORE, 'readwrite').objectStore(STORE), r = os.get(KEY); r.onsuccess = () => { if (r.result && r.result.on !== on) { r.result.on = on; os.put(r.result, KEY); } }; }).catch(() => {}); }
  function unstore() { db().then((d) => { d.transaction(STORE, 'readwrite').objectStore(STORE).delete(KEY); }).catch(() => {}); }
  /* a render: the kept file, decoded, for the video's sound */
  function storedBuffer() {
    return db().then((d) => new Promise((ok) => { const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(KEY); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); }))
      .then((v) => (v && v.blob ? v.blob.arrayBuffer() : null))
      .then((ab) => { const OC = W.OfflineAudioContext || W.webkitOfflineAudioContext; if (!ab || !OC) return null; return new Promise((ok, no) => { const r = new OC(2, 1, 48000).decodeAudioData(ab, ok, no); if (r && r.then) r.then(ok, no); }); })
      .catch(() => null);
  }
  function restore() {
    db().then((d) => {
      const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
      r.onsuccess = () => {
        const v = r.result; if (!(v && v.blob && !S.el)) return;
        const f = v.blob; try { Object.defineProperty(f, 'name', { value: v.name }); } catch (e) {}
        attach(f);
        if (v.on) { S.want = true; S.blocked = true; ui(); }   // it was playing: starts on the first click or key
      };
    }).catch(() => {});
  }

  /* ------------------------------------------------ listening */
  function bandDb(lo, hi) {
    const nyq = S.ctx.sampleRate / 2, n = S.buf.length;
    const a = Math.max(1, Math.floor(lo / nyq * n)), b = Math.min(n - 1, Math.ceil(hi / nyq * n));
    let e = 0, c = 0;
    for (let i = a; i <= b; i++) { e += Math.pow(10, S.buf[i] / 10); c++; }
    return c ? 10 * Math.log10(e / c + 1e-12) : -100;
  }
  /* a band's loudness as 0..1. Auto level: against the loudest it has been lately (that ceiling sinks slowly), so quiet
     and loud tracks both use the whole range. Off: a fixed range */
  function norm(id, dbv, dt, range) {
    const auto = P.snd_auto !== 'off';
    let top = -10, floor = -75;
    if (auto) {
      const pk = S.peak[id] == null ? dbv : S.peak[id];
      S.peak[id] = Math.max(dbv, pk - dt * 3);           // sinks 3 dB a second
      top = Math.max(S.peak[id], -70); floor = top - (range || 40);
    }
    S.top[id] = top;
    const x = (dbv - floor) / (top - floor);
    return Math.max(0, Math.min(1, x * +P.snd_gain));
  }
  function listen(dt) {
    if (S.replay) return;                                // a render: the levels come from the take
    if (!playing() || !S.an) { S.pend = {}; decay(dt); Object.keys(S.hv).forEach((h) => { S.hv[h] *= Math.exp(-dt / 0.15); }); return; }
    S.an.getFloatFrequencyData(S.buf);
    ['bass', 'mid', 'high', 'level'].forEach((b) => { S.lv[b] = norm(b, bandDb(BANDS[b][0], BANDS[b][1]), dt); });
    hits();
    const L = S.lv.level;
    S.slow += (L - S.slow) * (1 - Math.exp(-dt / 3));
    if (L > 0.88 && L - S.slow > 0.28 && now() - (S.last.loud || -9) > GAP.loud) fire('loud');
    if (C.render && C.render.recording) C.render.note('snd', [S.lv.bass, S.lv.mid, S.lv.high, S.lv.level].map((x) => Math.round(x * 100) / 100));
  }
  /* hits: in each 10 ms slice since the last look, each band's level (its top 24 dB, against the loudest it has been
     lately). A hit: the level rises across the band's threshold, quickly (not a slow swell); it fires again once the
     level has fallen back under the line */
  function hits() {
    const sr = S.ctx.sampleRate, B = Math.round(sr * 0.01), t = S.ctx.currentTime;
    for (const h in S.hb) {                              // the bands follow their knobs
      const hb = S.hb[h], b = band(h);
      if (Math.abs(hb.lo - b.lo) > 0.5) { hb.lo = b.lo; hb.flt.frequency.value = b.lo <= F0 * 1.05 ? 5 : b.lo; }
      if (Math.abs(hb.hi - b.hi) > 0.5) { hb.hi = b.hi; hb.lp.frequency.value = Math.min(b.hi, sr / 2 - 10); }
    }
    if (S.at < 0 || t - S.at > 0.18 || t < S.at) { S.at = t; return; }   // just started, or came back after a gap
    const nb = Math.floor((t - S.at) * sr / B); if (nb < 1) return;
    S.at += nb * B / sr;
    const hc0 = S.hc || 0; S.hc = hc0 + nb * 0.01;
    for (const h in S.hb) {
      const hb = S.hb[h], thr = band(h).thr; hb.an.getFloatTimeDomainData(hb.buf);
      const N = hb.buf.length, start = N - nb * B;
      let shown = 0;
      for (let k = 0; k < nb; k++) {
        let e = 0; for (let i = start + k * B, end = i + B; i < end; i++) e += hb.buf[i] * hb.buf[i];
        const dbv = 10 * Math.log10(e / B + 1e-12), v = norm('h_' + h, dbv, 0.01, 24);
        const tk = hc0 + (k + 1) * 0.01;
        const pv = S.prev[h] || [v, v, v]; S.prev[h] = [v, pv[0], pv[1]];
        if (v < thr - 0.1) S.arm[h] = true;
        const pd = S.pend[h];
        if (pd) {                                        // a hit found: follow it up to its peak (30 ms at most), then fire, as strong as that peak
          pd.n++;
          if (dbv >= pd.db && pd.n < 3) pd.db = dbv; else { delete S.pend[h]; fire(h, pd.t, strength(h, pd.db)); }
        } else if (S.arm[h] !== false && v >= thr && v - Math.min(pv[0], pv[1], pv[2]) > 0.06 && tk - (S.last[h] || -9) > GAP[h]) { S.arm[h] = false; S.last[h] = tk; S.pend[h] = { t: tk, db: dbv, n: 0 }; }
        if (v > shown) shown = v;
      }
      S.hv[h] = shown;
    }
  }
  /* a hit's strength: how far its peak is under the band's loudest lately. Hit strength 100%: 12 dB under is the weakest
     (10%), 200%: 6 dB; 0: every hit full */
  function strength(h, db) {
    const amt = P.snd_vel == null ? 1 : +P.snd_vel, top = S.top['h_' + h];
    if (!(amt > 0) || top == null) return 1;
    return Math.max(0.1, Math.min(1, 1 - Math.max(0, top - db) * amt / 12));
  }
  function decay(dt) { const k = Math.exp(-dt / 0.15); Object.keys(S.lv).forEach((b) => { S.lv[b] *= k; if (S.lv[b] < 1e-3) S.lv[b] = 0; }); }
  let clock = 0; const now = () => clock;
  function fire(h, t, sg) {
    sg = sg == null ? 1 : Math.round(sg * 100) / 100;
    S.last[h] = t == null ? now() : t; S.hit[h] = Math.max(0.25, sg); S.count[h] = (S.count[h] || 0) + 1; S.str[h] = sg;
    const ev = h === 'kick' ? 'snd-kick' : h === 'snare' ? 'snd-snare' : h === 'hat' ? 'snd-hat' : 'snd-loud';
    if (S.cap) { S.cap.push([ev, sg]); return; }        // analyse(): kept for the render, not fired now
    if (C.render && C.render.recording) C.render.note('snd-hit', sg < 1 ? [ev, sg] : ev);
    try { panel.trigger(ev, sg); } catch (e) {}
  }

  /* [project] 2026-12-09 a render of the project: the song heard offline, frame by frame, by the same listening as live (the same
     filters, levels and hit rules: listen()), so the video's picture reacts as it does while playing. An OfflineAudioContext with a
     copy of the live graph is paused at each frame's time; the listening state is swapped in for that moment and out again.
     Returns [{ lv: [bass, mid, high, level], h: [[event, strength]] }] a frame, or null without a song */
  async function analyse(fps, dur) {
    const buf = await storedBuffer(); if (!buf) return null;
    const OC = W.OfflineAudioContext || W.webkitOfflineAudioContext; if (!OC) return null;
    const sr = buf.sampleRate, n = Math.max(128, Math.min(buf.length, Math.ceil(dur * sr))), oc = new OC(1, n, sr);
    const sink = oc.createGain(); sink.gain.value = 0; sink.connect(oc.destination);
    const an = oc.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.35; an.minDecibels = -100; an.maxDecibels = -10; an.connect(sink);
    const hb = {};
    HB.forEach(([h]) => { const flt = oc.createBiquadFilter(), lp = oc.createBiquadFilter(); flt.type = 'highpass'; lp.type = 'lowpass'; flt.Q.value = lp.Q.value = 0.7;
      const a = oc.createAnalyser(); a.fftSize = 8192; flt.connect(lp); lp.connect(a); a.connect(sink); hb[h] = { flt, lp, an: a, out: sink, buf: new Float32Array(a.fftSize), lo: 0, hi: 0 }; });
    const src = oc.createBufferSource(); src.buffer = buf; src.connect(an); Object.values(hb).forEach((b) => src.connect(b.flt)); src.start(0);
    const KEYS = ['lv', 'peak', 'top', 'pend', 'prev', 'arm', 'last', 'at', 'hc', 'slow', 'hit', 'count', 'str', 'hv', 'ctx', 'an', 'buf', 'hb'];
    const O = { lv: { bass: 0, mid: 0, high: 0, level: 0 }, peak: {}, top: {}, pend: {}, prev: {}, arm: {}, last: {}, at: -1, hc: 0, slow: 0, hit: {}, count: {}, str: {}, hv: { kick: 0, snare: 0, hat: 0 },
      ctx: oc, an, buf: new Float32Array(an.frequencyBinCount), hb };
    let oclock = 0;
    const swap = () => { KEYS.forEach((k) => { const v = S[k]; S[k] = O[k]; O[k] = v; }); const c = clock; clock = oclock; oclock = c; };
    const frames = Math.floor((n / sr) * fps), out = [];
    for (let f = 0; f < frames; f++) {
      const t = (f + 1) / fps;
      if (t * sr >= n - 128) break;
      oc.suspend(t).then(() => {
        const rp = S.replay; swap(); S.off = true; S.replay = false; S.cap = [];
        try { clock += 1 / fps; listen(1 / fps); out[f] = { lv: [S.lv.bass, S.lv.mid, S.lv.high, S.lv.level], h: S.cap }; }
        finally { S.cap = null; S.off = false; S.replay = rp; swap(); }
        oc.resume();
      });
    }
    await oc.startRendering();
    for (let f = 0; f < Math.ceil(dur * fps); f++) if (!out[f]) out[f] = { lv: [0, 0, 0, 0], h: [] };
    return { frames: out, buffer: buf };
  }

  /* ------------------------------------------------ the panel */
  const mmss = (t) => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), x = Math.floor(t % 60); return m + ':' + String(x).padStart(2, '0'); };
  const themed = (el) => {
    const cs = getComputedStyle(el), v = (n, d) => (cs.getPropertyValue(n) || '').trim() || d;
    return { tint: v('--qs-tint', v('--th-fill', '#cfd6e0')), track: v('--th-track', '#3a3c40'), ink: v('--th-ink', '#fff'), dim: v('--ctl-dim', '#8a8d93'), font: v('--ctl-font', 'sans-serif') };
  };
  const fit = (cv) => {
    const r = Math.min(W.devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
    if (!w) return null;
    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    const g = cv.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
    return { g, w, h };
  };
  function fileRow(d) {
    d.className = 'snd-file';
    // the file's name; once there is one, a bin on hover removes it (Load file and Remove are then gone: drop another file to replace it)
    d.innerHTML = '<div class="ctl-note snd-nrow" style="display:flex;align-items:flex-start;gap:6px"><span class="snd-name" style="flex:1;min-width:0"></span>' +
      '<button type="button" class="snd-x" title="Remove the file" aria-label="Remove the file"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg></button></div>' +
      '<div class="snd-scrub" style="position:relative;margin:2px 0 4px;touch-action:none;cursor:pointer">' +
      '<canvas style="display:block;width:100%;height:34px"></canvas>' +
      '<div class="snd-time" style="display:flex;justify-content:space-between;font-size:10.5px;opacity:.6;font-variant-numeric:tabular-nums;margin-top:3px"><span></span><span></span></div></div>' +
      '<div class="ctl-btns"><button class="snd-load">Load file</button><button class="snd-play">Play</button><button class="snd-del">Remove</button></div>';
    const name = d.querySelector('.snd-name'), pb = d.querySelector('.snd-play'), del = d.querySelector('.snd-del'), bx = d.querySelector('.snd-x'), lb = d.querySelector('.snd-load'), btns = lb.parentNode;
    bx.addEventListener('click', remove);
    const scrub = d.querySelector('.snd-scrub'), cv = scrub.querySelector('canvas'), tm = scrub.querySelectorAll('.snd-time span');
    d.querySelector('.snd-load').addEventListener('click', pick);
    pb.addEventListener('click', toggle);
    del.addEventListener('click', remove);
    scrub.setAttribute('role', 'slider'); scrub.setAttribute('aria-label', 'Position in the file'); scrub.tabIndex = 0;
    let drag = false;
    const at = (e) => { const r = cv.getBoundingClientRect(); seek((e.clientX - r.left) / Math.max(1, r.width)); };
    scrub.addEventListener('pointerdown', (e) => { if (!S.el) return; drag = true; scrub.setPointerCapture(e.pointerId); at(e); });
    scrub.addEventListener('pointermove', (e) => { if (drag) at(e); });
    scrub.addEventListener('pointerup', () => { drag = false; });
    scrub.addEventListener('keydown', (e) => {
      if (!S.el || !isFinite(S.el.duration)) return;
      const st = e.shiftKey ? 10 : 2;
      if (e.key === 'ArrowRight') { e.preventDefault(); seek((S.el.currentTime + st) / S.el.duration); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); seek((S.el.currentTime - st) / S.el.duration); }
    });
    S.drawScrub = () => {
      scrub.hidden = !S.name || RENDERING;
      if (scrub.hidden || !cv.offsetParent) return;
      const f = fit(cv); if (!f) return;
      const { g, w, h } = f, th = themed(cv), dur = S.el && isFinite(S.el.duration) ? S.el.duration : 0, cur = S.el ? S.el.currentTime : 0;
      const px = dur ? cur / dur * w : 0, n = Math.max(20, Math.floor(w / 3));
      for (let i = 0; i < n; i++) {                       // a column of the waveform every 3 px: lit up to the playhead
        const x = i * 3, a = S.wave ? S.wave[Math.min(S.wave.length - 1, Math.floor(i / n * S.wave.length))] : 0.15;
        const bh = Math.max(2, a * (h - 4));
        g.fillStyle = x < px ? th.tint : th.track; g.fillRect(x, (h - bh) / 2, 2, bh);
      }
      g.fillStyle = th.ink; g.fillRect(Math.min(w - 2, px), 0, 2, h);
      tm[0].textContent = mmss(cur); tm[1].textContent = mmss(dur);
      scrub.setAttribute('aria-valuetext', mmss(cur) + ' of ' + mmss(dur));
    };
    S.ui = () => {
      name.textContent = RENDERING ? 'Rendering: the levels and hits come from the take.'
        : !S.name && S.bad ? S.bad + ' isn\u2019t a sound file this browser can play. Try an mp3, wav or m4a.'
        : !S.name ? (HOST ? 'No song yet. Drop one anywhere on the page, or Load file. It plays with the project, from its start.' : 'No file yet. Drop one anywhere on the page, or Load file. It plays out loud and loops.')
        : S.blocked ? S.name + ': click anywhere or press a key to start it (the browser waits for one before it plays sound).'
        : S.name + (playing() ? ', playing' : HOST ? ', plays with the project' : ', stopped');
      pb.textContent = playing() ? 'Stop' : 'Play'; pb.disabled = !S.name || RENDERING; del.disabled = !S.name;
      const has = !!S.name && !RENDERING; lb.style.display = del.style.display = has ? 'none' : ''; bx.style.display = has ? '' : 'none';
      btns.style.display = has && getComputedStyle(pb).display === 'none' ? 'none' : '';
      S.drawScrub();
    };
    S.ui();
  }
  function ui() { if (S.ui) S.ui(); }

  /* the frequency view: what the sound has in it now (20 Hz at the left, 16 kHz at the right, columns of squares), and
     the three hit bands over it. Drag a band's edge to change its frequencies, its line to change its threshold, its
     middle to move it. The band's own level rises inside it; crossing the line is a hit */
  function specRow(d) {
    d.className = 'snd-spec';
    d.innerHTML = '<canvas style="display:block;width:100%;height:150px;margin:4px 0 2px;touch-action:none"></canvas>' +
      '<div class="snd-read" style="font-size:10.5px;opacity:.7;min-height:14px;font-variant-numeric:tabular-nums"></div>' +
      '<div class="snd-hear" role="radiogroup" aria-label="Hear" style="display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px;margin:8px 0 4px;font-size:13px">' +
      '<span style="opacity:.6">Hear</span>' + [['', 'All']].concat(HB.map((b) => [b[0], b[1]])).map(([h, n]) =>
        '<button type="button" role="radio" data-h="' + h + '" style="all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:7px">' +
        '<i style="width:7px;height:7px;border-radius:50%;background:currentColor;opacity:.35"></i>' + n + '</button>').join('') + '</div>';
    const cv = d.querySelector('canvas'), read = d.querySelector('.snd-read'), hearEl = d.querySelector('.snd-hear');
    const hearUi = () => hearEl.querySelectorAll('button').forEach((b) => {
      const on = (b.dataset.h || '') === (S.solo || ''), lit = (b.dataset.h || '') === soloNow();
      b.setAttribute('aria-checked', on); b.style.opacity = lit ? 1 : 0.55;
      const dot = b.querySelector('i'); dot.style.opacity = lit ? 1 : 0.35; dot.style.background = lit ? 'var(--qs-tint, var(--th-fill, currentColor))' : 'currentColor';
    });
    hearEl.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.solo = b.dataset.h || ''; hearUi(); if (S.ctx && S.gain) hear(); });
    hearEl.title = 'Hear one hit band alone, as its hit hears it, to place it. Dragging a band plays it alone while you drag.';
    hearUi(); S.hearUi = hearUi;
    const TOP = 16, BOT = 14;                            // room for the band names above and the Hz marks below
    const xOf = (f, w) => pos(f) * w, fOf = (x, w) => hz(x / w);
    const yOf = (v, h) => TOP + (1 - v) * (h - TOP - BOT), vOf = (y, h) => 1 - (y - TOP) / (h - TOP - BOT);
    let drag = null, hover = null;
    const say = (b) => { if (!b) { read.textContent = 'Drag a band’s edges for its frequencies, its line for its threshold.'; return; } const x = band(b[0]); read.textContent = b[1] + ': ' + fmtHz(pos(x.lo)) + ' – ' + fmtHz(pos(x.hi)) + ', threshold ' + pct(x.thr); };
    say(null);
    function grab(e) {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, w = r.width, h = r.height;
      let best = null, bd = 1e9;
      HB.forEach((b) => {                                // the nearest edge or line within reach; else the band the pointer is in
        const q = band(b[0]), x0 = xOf(q.lo, w), x1 = xOf(q.hi, w), ty = yOf(q.thr, h);
        const inside = x >= x0 - 2 && x <= x1 + 2;
        [['lo', Math.abs(x - x0)], ['hi', Math.abs(x - x1)]].forEach(([part, dd]) => { if (dd < 7 && dd < bd) { bd = dd; best = { b, part }; } });
        if (inside && Math.abs(y - ty) < 7 && Math.abs(y - ty) < bd) { bd = Math.abs(y - ty); best = { b, part: 'thr' }; }
        if (inside && !best && bd > 50) best = { b, part: 'move', x0: x, lo: pos(q.lo), hi: pos(q.hi) };
      });
      return best && Object.assign(best, { w, h });
    }
    const cursor = (g) => (!g ? 'default' : g.part === 'thr' ? 'ns-resize' : g.part === 'move' ? 'grab' : 'ew-resize');
    cv.addEventListener('pointermove', (e) => {
      if (!drag) { hover = grab(e); cv.style.cursor = cursor(hover); say(hover && hover.b); return; }
      const r = cv.getBoundingClientRect(), x = Math.max(0, Math.min(r.width, e.clientX - r.left)), y = e.clientY - r.top, k = drag.b[2];
      if (drag.part === 'lo') panel.set(k + '_lo', Math.min(pos(fOf(x, r.width)), +P[k + '_hi'] - 0.01));
      else if (drag.part === 'hi') panel.set(k + '_hi', Math.max(pos(fOf(x, r.width)), +P[k + '_lo'] + 0.01));
      else if (drag.part === 'thr') panel.set(k + '_thr', Math.max(0.05, Math.min(1, Math.round(vOf(y, r.height) * 100) / 100)));
      else { let dv = (x - drag.x0) / r.width; dv = Math.max(-drag.lo, Math.min(1 - drag.hi, dv)); panel.set(k + '_lo', drag.lo + dv); panel.set(k + '_hi', drag.hi + dv); }
      say(drag.b);
    });
    cv.addEventListener('pointerdown', (e) => { const g = grab(e); if (!g) return; drag = g; S.dragSolo = g.b[0]; hearUi(); if (S.ctx && S.gain) hear(); cv.setPointerCapture(e.pointerId); if (g.part === 'move') cv.style.cursor = 'grabbing'; e.preventDefault(); });
    const letGo = () => { drag = null; if (S.dragSolo) { S.dragSolo = ''; hearUi(); if (S.ctx && S.gain) hear(); } };
    cv.addEventListener('pointerup', () => { letGo(); cv.style.cursor = cursor(hover); });
    cv.addEventListener('pointercancel', letGo);
    cv.addEventListener('pointerleave', () => { if (!drag) { hover = null; say(null); } });
    S.drawSpec = (dt) => {
      if (!cv.isConnected || !cv.offsetParent) return;
      const f = fit(cv); if (!f) return;
      const { g, w, h } = f, th = themed(cv), on = playing() && S.an;
      if (on) S.an.getFloatFrequencyData(S.buf);
      /* the spectrum: a column of squares every 7 px */
      const Sq = 5, gap = 2, cols = Math.floor(w / (Sq + gap)), rows = Math.floor((h - TOP - BOT) / (Sq + gap));
      const nyq = S.ctx ? S.ctx.sampleRate / 2 : 24000, n = S.buf ? S.buf.length : 0;
      S.spec = S.spec && S.spec.length === cols ? S.spec : new Float32Array(cols);
      for (let i = 0; i < cols; i++) {
        let v = 0;
        if (on) {
          const f0 = hz(i / cols), f1 = hz((i + 1) / cols), a = Math.max(1, Math.floor(f0 / nyq * n)), b = Math.max(a, Math.min(n - 1, Math.ceil(f1 / nyq * n)));
          let m = -200; for (let j = a; j <= b; j++) if (S.buf[j] > m) m = S.buf[j];
          v = Math.max(0, Math.min(1, (m + 100) / 80));
        }
        S.spec[i] = v > S.spec[i] ? v : S.spec[i] * Math.exp(-dt / 0.12);
        const lit = Math.round(S.spec[i] * rows), x = i * (Sq + gap), xc = x + Sq / 2;
        const inb = HB.find((b) => { const q = band(b[0]); return xc >= xOf(q.lo, w) && xc <= xOf(q.hi, w); });
        const blit = inb ? Math.round((S.hv[inb[0]] || 0) * rows) : 0;   // inside a band: its own level, in its colour
        for (let j = 0; j < rows; j++) {
          if (j < blit) { g.fillStyle = th.tint; g.globalAlpha = 1; }
          else if (j < lit) { g.fillStyle = th.ink; g.globalAlpha = 0.32; }
          else { g.fillStyle = th.track; g.globalAlpha = 0.6; }
          g.fillRect(x, h - BOT - (j + 1) * (Sq + gap) + gap, Sq, Sq);
        }
      }
      g.globalAlpha = 1;
      /* the bands */
      g.font = '10px ' + th.font; g.textBaseline = 'top';
      HB.forEach((b) => {
        const q = band(b[0]), x0 = xOf(q.lo, w), x1 = Math.max(x0 + 2, xOf(q.hi, w)), ty = yOf(q.thr, h);
        const act = (hover && hover.b === b) || (drag && drag.b === b), flash = S.hit[b[0]] || 0;
        g.fillStyle = th.tint;
        g.globalAlpha = 0.06 + (act ? 0.06 : 0) + flash * 0.22; g.fillRect(x0, TOP, x1 - x0, h - TOP - BOT);
        g.globalAlpha = act ? 1 : 0.7; g.fillRect(x0, TOP, 1, h - TOP - BOT); g.fillRect(x1 - 1, TOP, 1, h - TOP - BOT);   // edges
        g.globalAlpha = 1; g.fillStyle = th.ink; g.fillRect(x0, ty - 0.75, x1 - x0, 1.5);   // the threshold
        g.fillRect(x0 - 2, ty - 2.5, 5, 5); g.fillRect(x1 - 3, ty - 2.5, 5, 5);
        g.globalAlpha = act ? 1 : 0.75 + flash * 0.25; g.fillText(b[1], Math.min(x0 + 1, w - g.measureText(b[1]).width), 1);
      });
      g.globalAlpha = 0.5; g.fillStyle = th.ink; g.textBaseline = 'bottom';
      [[50, '50'], [200, '200'], [1000, '1k'], [5000, '5k']].forEach(([fq, t]) => g.fillText(t, xOf(fq, w) - g.measureText(t).width / 2, h));
      g.globalAlpha = 1;
      if (!on && !S.name) { g.fillStyle = th.ink; g.globalAlpha = .6; g.textBaseline = 'middle'; g.fillText('No sound playing', 6, TOP + (h - TOP - BOT) / 2); g.globalAlpha = 1; }
    };
  }

  /* four columns of squares, like the LFO's: what each band hears now, and a hit lights its column's top */
  function meterRow(d) {
    d.className = 'snd-meter';
    const cv = D.createElement('canvas'); cv.className = 'snd-cv'; cv.style.cssText = 'display:block;width:100%;height:64px;margin:4px 0 6px';
    d.appendChild(cv);
    const cols = [['bass', 'Bass', 'kick'], ['mid', 'Mids', 'snare'], ['high', 'Highs', 'hat'], ['level', 'Loud', 'loud']];
    S.drawMeter = (dt) => {
      if (!cv.isConnected || !cv.offsetParent) return;
      const r = Math.min(W.devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
      if (!w) return;
      if (cv.width !== Math.round(w * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
      const g = cv.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
      const cs = getComputedStyle(cv), tint = (cs.getPropertyValue('--qs-tint') || cs.getPropertyValue('--th-fill') || '#ccc').trim();
      const track = (cs.getPropertyValue('--th-track') || '#444').trim(), ink = (cs.getPropertyValue('--th-ink') || '#fff').trim();
      const Sq = 6, gap = 3, rows = 5, cw = w / cols.length;
      g.font = '11px ' + (cs.getPropertyValue('--ctl-font') || 'sans-serif'); g.textBaseline = 'alphabetic';
      cols.forEach(([b, label, hk], i) => {
        const x0 = i * cw, lit = Math.round(S.lv[b] * rows);
        for (let j = 0; j < rows; j++) {
          g.globalAlpha = 1; g.fillStyle = j < lit ? tint : track;
          g.fillRect(x0, h - 18 - (j + 1) * (Sq + gap) + gap, Sq * 3, Sq);
        }
        if (S.hit[hk] > 0) { g.globalAlpha = S.hit[hk]; g.fillStyle = ink; g.fillRect(x0 + Sq * 3 + 5, h - 18 - rows * (Sq + gap) + gap, Sq, Sq); }
        g.globalAlpha = .6; g.fillStyle = ink; g.fillText(label, x0, h - 3);
      });
      g.globalAlpha = 1;
    };
  }

  const TAB = { id: 'audio', name: 'Sound', groups: [
    { name: 'Source', open: true, rows: [
      { type: 'custom', build: fileRow },
      sl('snd_vol', 'Volume', 0, 1, 0.01, 0.8, pct, 'How loud the file plays. It does not change what the picture hears.', { lfo: false }),
    ] },
    { name: 'Hits', open: true, rows: [
      { type: 'custom', build: specRow },
      sl('snd_vel', 'Hit strength', 0, 2, 0.01, 1, (v) => (v < 0.005 ? 'All full' : pct(v)), 'How much a hit\u2019s loudness sets how strongly it plays: kicks on knobs, triggers, and the glitch layers on Hits. All full: every hit the same. 100%: a hit 12 dB under the loudest lately plays at a tenth. 200%: 6 dB, so small differences show more.', { lfo: false }),
    ].concat(...HB.map(([h, name, k, lo, hi, thr]) => [   // each band's From / To / Threshold: set by dragging in the frequency view, rows kept hidden
      sl(k + '_lo', 'From', 0, 1, 0.001, Math.round(pos(lo) * 1000) / 1000, fmtHz, 'The lowest frequency this hit listens to.', { lfo: false, when: () => false }),
      sl(k + '_hi', 'To', 0, 1, 0.001, Math.round(pos(hi) * 1000) / 1000, fmtHz, 'The highest frequency this hit listens to.', { lfo: false, when: () => false }),
      sl(k + '_thr', 'Threshold', 0.05, 1, 0.01, thr, pct, 'How loud the band must get, against its loudest lately, to count as a hit. Lower: more hits.', { lfo: false, when: () => false }),
    ])).concat([
      { type: 'note', text: 'A hit fires when its band\u2019s level rises across the line. In Events, a trigger can start on a Bass hit, Snare hit, Hi-hat or Loud moment.' },
    ]) },
    { name: 'Levels', open: false, rows: [
      { type: 'custom', build: meterRow },
      sl('snd_gain', 'Sensitivity', 0.25, 3, 0.01, 1, times, 'How strongly the sound registers. Raise it for quiet tracks.', { lfo: false }),
      ch('snd_auto', 'Auto level', 'on', [['on', 'On'], ['off', 'Off']], 'On: follows how loud the track has been lately, so quiet and loud tracks both reach the top. Off: loud is loud.'),
      { type: 'note', text: 'What an LFO set to Follows: Sound hears. On any knob, open its LFO and set Follows to Sound.' },
    ] },
  ] };

  if (HOST) TAB.groups.forEach((g) => { g.flat = true; });   // [project] the project's Sound tab: separators, no accordions
  const create = C.createPanel;
  function createPanel(opt) {
    opt = Object.assign({}, opt);
    const own = (opt.tabs || []).some((t) => t && (t.id === 'sound' || t.id === 'audio'));   // Spectrogram: its own sound
    if (own) return create(opt);
    if (INPROJ) {                                        // [project] the project's song: its levels here, its hits sent in by the project
      opt.events = (opt.events || []).concat(EVENTS);
      const pn = create(opt);
      C.sound = { level: (b) => { const h = hostSound(); return h ? h.level(b) : 0; }, playing: () => { const h = hostSound(); return !!(h && h.playing()); }, get name() { const h = hostSound(); return h ? h.name : ''; }, hits: () => ({}), strength: () => ({}), load() {}, play() {}, stop() {} };
      return pn;
    }
    if (Array.isArray(opt.tabs)) opt.tabs = opt.tabs.concat([TAB]);
    const KEYS = []; TAB.groups.forEach((g) => g.rows.forEach((r) => { if (r.k) KEYS.push(r.k); }));
    opt.keep = (opt.keep || []).concat(KEYS);            // presets leave the sound alone
    opt.events = (opt.events || []).concat(EVENTS);
    if (!HOST) opt.bar = (Array.isArray(opt.bar) ? opt.bar : []).concat([{ id: 'snd', label: 'Sound', group: 'Sound › Source', on: () => playing(), run: toggle }]);
    if (opt.isPaused) isPaused = opt.isPaused;
    VID = !!opt.video;
    panel = create(opt);
    P = panel.values;
    C.sound = { level: (b) => S.lv[b] || 0, playing: () => playing() || S.replay, get name() { return S.name; }, hits: () => Object.assign({}, S.count), strength: () => Object.assign({}, S.str), load: (f) => take(f, true), play, stop, pick, el: () => S.el || S.rel || null,
      // [project] the project page: the song follows the timeline (t seconds; on: playing), Mute, the waveform for the timeline
      /* The song is the clock while it plays. A hitched frame (the timeline caps a frame at 0.1 s) used to leave the timeline
         behind, and the song was jumped back to it every few seconds: that was the choppy sound. Now the song is only moved
         when the playhead itself jumps (a click on the ruler, a restart: t moved unlike a frame's step); otherwise the drift
         is returned as where the timeline should be (eased 15% a frame, at once when far off), and the caller follows the
         song. Returns null when there is nothing to follow. */
      follow(t, on) {
        if (!S.el) return null;
        const lastT = S.flT; S.flT = null;
        if (!on) { S.want = false; if (playing()) S.el.pause(); return null; }
        if (!connect()) return null;
        const d = S.el.duration;
        if (isFinite(d) && t >= d - 0.02) { S.want = false; if (playing()) S.el.pause(); return null; }   // past its end: silent (want off, or the frame loop would start it again)
        S.want = true;
        const cur = S.el.currentTime, off = t - cur;
        if (!playing()) {
          if (Math.abs(off) > 0.03) { S.el.currentTime = Math.max(0, t); S.at = -1; }
          S.ctx.resume().catch(() => {}); S.el.play().then(() => { if (S.blocked) { S.blocked = false; ui(); } }, (e) => { if (e && e.name === 'AbortError') return; S.blocked = true; ui(); });
          return null;
        }
        const jumped = lastT == null || t - lastT < -0.05 || t - lastT > 0.25;   // a frame moves the playhead 0.1 s at most
        if (jumped) { if (Math.abs(off) > 0.03) { S.el.currentTime = Math.max(0, t); S.at = -1; } S.flT = t; return null; }
        if (S.el.seeking || S.el.readyState < 3) { S.flT = t; return null; }
        const st = Math.abs(off) > 0.35 ? cur : Math.abs(off) > 0.005 ? t - off * 0.15 : t;
        S.flT = st;
        return st === t ? null : st;
      },
      onseek: null,                                      // [project] the host sets it: the scrub bar moves the timeline (seconds)
      time: () => (S.el ? S.el.currentTime : 0), duration: () => (S.el && isFinite(S.el.duration) ? S.el.duration : 0), has: () => !!S.el,
      wave: () => S.wave, mute(on) { S.muted = !!on; hear(); }, buffer: storedBuffer,
      analyse, replay(fr) { S.replay = true; if (!fr) return; [S.lv.bass, S.lv.mid, S.lv.high, S.lv.level] = fr.lv; (fr.h || []).forEach(([ev, sg]) => { const h = { 'snd-kick': 'kick', 'snd-snare': 'snare', 'snd-hat': 'hat', 'snd-loud': 'loud' }[ev]; if (h) { S.hit[h] = Math.max(0.25, sg); S.count[h] = (S.count[h] || 0) + 1; } try { panel.trigger(ev, sg); } catch (e) {} }); },
      replayEnd() { S.replay = false; } };
    const tick = panel.tick;
    panel.tick = function (dt) { ticked = true; lastDt = Math.min(0.25, Math.max(0, +dt || 0)); return tick.apply(panel, arguments); };
    if (C.render && C.render.sound) C.render.sound({ state: () => (S.el ? { pos: S.el.currentTime, playing: playing(), dur: S.el.duration } : null), buffer: storedBuffer, untaken: () => VID });   // a video page: with no take, a render plays the file from its start
    if (C.render && C.render.action) {                   // a render plays back what the take heard
      C.render.action('snd', (p, a) => { if (!Array.isArray(a)) return; S.replay = true; [S.lv.bass, S.lv.mid, S.lv.high, S.lv.level] = a; });
      C.render.action('snd-hit', (p, ev) => { S.replay = true; let sg = 1; if (Array.isArray(ev)) [ev, sg] = ev; const h = { 'snd-kick': 'kick', 'snd-snare': 'snare', 'snd-hat': 'hat', 'snd-loud': 'loud' }[ev]; if (h) { S.hit[h] = Math.max(0.25, sg); S.count[h] = (S.count[h] || 0) + 1; } try { panel.trigger(ev, sg); } catch (e) {} });
    }
    if (RENDERING && VID && C.render && C.render.gate) {  // a render of a video page: the kept video, moved to its place before each frame
      const got = db().then((d) => new Promise((ok) => { const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(KEY); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); })).then((v) => {
        if (!(v && v.blob)) return null;
        const el = Object.assign(D.createElement('video'), { muted: true, playsInline: true, preload: 'auto' });
        el.src = URL.createObjectURL(v.blob);
        return new Promise((ok) => { el.addEventListener('loadeddata', () => { S.rel = el; ok(el); }, { once: true }); el.addEventListener('error', () => ok(null), { once: true }); setTimeout(() => ok(S.rel || null), 15000); });
      }).catch(() => null);
      C.render.gate(() => got.then((el) => {
        if (!el) return;
        const at = C.render.soundAt(), d = el.duration;
        let t = at && at.pos > 0 ? at.pos : 0; if (isFinite(d) && d > 0) t = Math.min(t % d, Math.max(0, d - 0.04));
        if (Math.abs(el.currentTime - t) < 1e-4 && !el.seeking) return;
        return new Promise((ok) => { let done = false; const fin = () => { if (!done) { done = true; ok(); } }; el.addEventListener('seeked', fin, { once: true }); setTimeout(fin, 3000); el.currentTime = t; });
      }));
    }
    if (!RENDERING) {
      restore();
      W.addEventListener('dragover', (e) => { if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) e.preventDefault(); });
      W.addEventListener('drop', (e) => {
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f && take(f, true)) e.preventDefault();
      });
    }
    return panel;
  }

  // each frame, before the experiment's own (so its LFOs read this frame's sound), and the meter after it
  let ticked = false, lastDt = 1 / 60, prevT = 0;
  const rafPrev = W.requestAnimationFrame;
  W.requestAnimationFrame = function (cb) {
    return rafPrev.call(W, (ts) => {
      const first = ts !== prevT;                        // many callbacks share a frame: listen once a frame
      const dt = prevT && first ? Math.min(0.1, Math.max(0, (ts - prevT) / 1000)) : first ? 1 / 60 : 0;
      if (first) prevT = ts;
      if (HOST && first) lastDt = dt || 1 / 60;         // [project] the host has no experiment ticking the panel: its views draw every frame
      if (P && first) {
        try {
          clock += dt;
          const hold = isPaused();                       // the page paused: the sound waits too
          if (S.el && S.want) { if (hold && playing()) S.el.pause(); else if (!hold && !playing() && S.ctx) S.el.play().catch(() => {}); }
          if (S.gain) hear();
          listen(dt);
          Object.keys(S.hit).forEach((k) => { S.hit[k] = Math.max(0, S.hit[k] - dt * 4); });   // a hit's flash fades
        } catch (e) { console.error(e); }
      }
      ticked = false;
      const r = cb(ts);
      if (ticked || (HOST && first && P)) { ticked = false; try { if (S.drawMeter) S.drawMeter(lastDt); if (S.drawSpec) S.drawSpec(lastDt); if (S.drawScrub) S.drawScrub(); } catch (e) { console.error(e); } }
      return r;
    });
  };

  C.createPanel = createPanel; W.createPanel = createPanel;
})();

;
/* [surface] Theme editor for the Control Surface trial. Add ?theme to an experiment's address:
   a small box at the top left changes the panel's colours, corners and drop shadow live, keeps them
   in this browser (localStorage 'cs-theme'), and "Copy for Claude" copies them as text to paste back.
   Without ?theme nothing here runs. The colours are the --th-* variables at the end of bundle.css. */
(function () {
  // ?theme may be on this page's address, or on the gallery's around it (also after its #/slug).
  var where = location.search + location.hash;
  try { if (window.top !== window) where += ' ' + window.top.location.search + window.top.location.hash; } catch (e) {}
  if (!/[?&]theme\b/.test(where) || /[?&](clean|render=)/.test(location.search)) return;
  var KEY = 'cs-theme-6';  // new key: the defaults changed, so old saved values are dropped
  var COLOURS = [
    ['Panel', [['th-panel-top', 'Top', '#161719'], ['th-panel-bottom', 'Bottom', '#161719'], ['th-tabs', 'Tab strip', '#161719']]],
    ['Text', [['th-ink', 'Main', '#ffffff'], ['th-ink2', 'Second', '#969696'], ['th-dim', 'Faint', '#ebebeb']]],
    ['Buttons', [['th-card', 'Ground', '#444444'], ['th-btn-ink', 'Text', '#ffffff'], ['th-sel', 'Chosen ground', '#c0c0c0'], ['th-sel-ink', 'Chosen text', '#1d1d1f']]],
    ['Controls', [['th-accent', 'Accent', '#d9d9d9'], ['th-fill', 'Fill', '#aaaaaa'], ['th-track', 'Track', '#444444'], ['th-rec', 'Record', '#e2453a']]],
    ['LFO', [['th-lfo', 'Colour', '#ffad66'], ['th-lfo-ed', 'Editor ground', '#222324'], ['th-lfo-scope', 'Wave box', '#1a1b1c'], ['th-lfo-handle', 'Dial handle', '#5c5d62']]],
    ['Black bar', [['th-rail-top', 'Top', '#161719'], ['th-rail-bottom', 'Bottom', '#141415'], ['th-rail-icon', 'Icons', '#b6b9bc'], ['th-rail-on', 'Icon on', '#ffffff']]],
    ['Floating bar', [['th-bar', 'Ground', '#1d1d1f'], ['th-bar-ink', 'Text', '#919191']]]
  ];
  var NUMS = [ // id, label, min, max, step, default, unit
    ['lfoband', 'Band strength', 0, 100, 1, 100, '%'],
    ['dring', 'Dial ring', 1, 12, 0.5, 2.5, ''], ['dvalue', 'Dial value', 1, 12, 0.5, 3, ''], ['slider', 'Slider', 1, 10, 0.5, 2.5, 'px'],
    ['radius', 'Corners', 0, 40, 1, 22, 'px'],
    ['sx', 'Across', -40, 40, 1, 0, 'px'], ['sy', 'Down', -40, 60, 1, 3, 'px'],
    ['sblur', 'Blur', 0, 120, 1, 54, 'px'], ['sspread', 'Spread', -30, 40, 1, -3, 'px'],
    ['sop', 'Opacity', 0, 100, 1, 45, '%'],
    ['stw', 'Width', 0, 3, 0.5, 1.5, 'px'], ['stt', 'Top', 0, 100, 1, 48, '%'], ['stb', 'Bottom', 0, 100, 1, 0, '%'],
    ['lsize', 'Size', 7, 14, 0.5, 8, 'px'], ['idle', 'Idle controls', 30, 100, 1, 75, '%']
  ];
  // control names: the style sets font, capitals, spacing and weight; Size is separate
  var SF = 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif', HV = '"Helvetica Neue", Helvetica, Arial, sans-serif';
  var LSTYLE = { mono: ['Mono capitals', 'var(--cs-mono)', 'uppercase', '1.2px', 400, 8.5], caps: ['Sans capitals', 'var(--ctl-font)', 'uppercase', '.7px', 600, 9],
    sans: ['Same as the panel', 'var(--ctl-font)', 'none', '0px', 500, 11],
    helv: ['Helvetica', HV, 'none', '0px', 400, 11.5], helvcaps: ['Helvetica capitals', HV, 'uppercase', '.8px', 500, 9],
    sf: ['SF', SF, 'none', '0px', 400, 11.5], sfcaps: ['SF capitals', SF, 'uppercase', '.6px', 500, 9],
    sfcond: ['SF condensed', SF, 'none', '0px', 450, 12.5, '75%'], sfcondcaps: ['SF condensed capitals', SF, 'uppercase', '.8px', 550, 10, '75%'] };
  // the panel's own font (names of groups, tabs, buttons, menus); the numbers keep theirs
  var UFONT = { inter: ['Inter', "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif", '100%'], sf: ['SF', SF, '100%'],
    sfsemi: ['SF semi-condensed', SF, '87.5%'], sfcond: ['SF condensed', SF, '75%'], helv: ['Helvetica', HV, '100%'] };
  var DEF = { scol: '#000000', stcol: '#444444', lstyle: 'sfcondcaps', ufont: 'sf' };
  COLOURS.forEach(function (g) { g[1].forEach(function (c) { DEF[c[0]] = c[2]; }); });
  NUMS.forEach(function (n) { DEF[n[0]] = n[5]; });
  var v = {};
  try { v = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
  for (var k in DEF) if (!(k in v)) v[k] = DEF[k];

  function rgba(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + (+a).toFixed(2) + ')';
  }
  function shadow() { return v.sx + 'px ' + v.sy + 'px ' + v.sblur + 'px ' + v.sspread + 'px ' + rgba(v.scol, v.sop / 100); }
  function apply() {
    var s = document.documentElement.style;
    COLOURS.forEach(function (g) { g[1].forEach(function (c) { s.setProperty('--' + c[0], v[c[0]]); }); });
    s.setProperty('--th-radius', v.radius + 'px');
    s.setProperty('--th-lfo-band', v.lfoband + '%');
    s.setProperty('--th-dial-ring', v.dring); s.setProperty('--th-dial-value', v.dvalue); s.setProperty('--th-slider', v.slider + 'px');
    s.setProperty('--th-shadow', shadow());
    s.setProperty('--th-stroke', v.stcol); s.setProperty('--th-stroke-w', v.stw + 'px'); s.setProperty('--th-stroke-top', v.stt + '%'); s.setProperty('--th-stroke-bottom', v.stb + '%');
    var L = LSTYLE[v.lstyle] || LSTYLE.mono;
    s.setProperty('--th-label-font', L[1]); s.setProperty('--th-label-case', L[2]); s.setProperty('--th-label-track', L[3]); s.setProperty('--th-label-weight', L[4]); s.setProperty('--th-label-size', v.lsize + 'px'); s.setProperty('--th-label-stretch', L[6] || '100%'); s.setProperty('--th-idle', v.idle + '%');
    var U = UFONT[v.ufont] || UFONT.inter; s.setProperty('--ctl-font', U[1]); s.setProperty('--th-ui-stretch', U[2]);
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {}
  }
  function text() {
    var out = ['Control surface theme'];
    COLOURS.forEach(function (g) {
      out.push(g[0] + ': ' + g[1].map(function (c) { return c[1] + ' ' + v[c[0]] + (v[c[0]].toLowerCase() !== c[2] ? ' *' : ''); }).join(', '));
    });
    out.push('LFO band strength: ' + v.lfoband + '%');
    out.push('Thickness: dial ring ' + v.dring + ', dial value ' + v.dvalue + ', slider ' + v.slider + 'px');
    out.push('Corners: ' + v.radius + 'px');
    out.push('Shadow: x ' + v.sx + 'px, y ' + v.sy + 'px, blur ' + v.sblur + 'px, spread ' + v.sspread + 'px, colour ' + v.scol + ', opacity ' + v.sop + '%');
    out.push('Highlight: colour ' + v.stcol + ', width ' + v.stw + 'px, top ' + v.stt + '%, bottom ' + v.stb + '%');
    out.push('Panel font: ' + (UFONT[v.ufont] || UFONT.inter)[0]);
    out.push('Control names: ' + (LSTYLE[v.lstyle] || LSTYLE.mono)[0] + ', ' + v.lsize + 'px');
    out.push('Idle controls: ' + v.idle + '%');
    out.push('(* = changed)');
    out.push('--th-shadow: ' + shadow());
    return out.join('\n');
  }

  var css = document.createElement('style');
  css.textContent =
    '.th-box{position:fixed;z-index:2147483000;top:12px;left:12px;width:264px;max-height:calc(100vh - 24px);max-height:calc(100vh - 12px - var(--th-top, 12px));overflow:auto;' +
    'background:#fff;color:#232527;border-radius:14px;box-shadow:0 10px 34px rgba(0,0,0,.28);font:12px/1.3 Inter,system-ui,sans-serif;}' +
    '.th-box *{box-sizing:border-box}' +
    '.th-hd{position:sticky;top:0;display:flex;align-items:center;gap:6px;padding:10px 12px;background:#fff;border-bottom:1px solid rgba(0,0,0,.07);font-weight:600;cursor:pointer}' +
    '.th-hd span{flex:1}.th-hd i{font-style:normal;color:#8f959b;font-weight:400}' +
    '.th-box.th-min .th-bd{display:none}.th-bd{padding:4px 12px 12px}' +
    '.th-g{margin:10px 0 4px;font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:#8f959b}' +
    '.th-r{display:flex;align-items:center;gap:8px;min-height:28px}.th-r label{flex:1;color:#3d4145}' +
    '.th-r input[type=color]{width:30px;height:22px;padding:0;border:1px solid rgba(0,0,0,.12);border-radius:6px;background:none;cursor:pointer}' +
    '.th-r input[type=range]{flex:1.4;accent-color:#2c2f33}.th-r code{width:44px;text-align:right;font:11px "JetBrains Mono",ui-monospace,monospace;color:#5f6b7c}' +
    '.th-r select{flex:1.4;height:24px;font:12px Inter,system-ui,sans-serif}' +
    '.th-hex{width:62px;font:11px "JetBrains Mono",ui-monospace,monospace;color:#5f6b7c;text-align:right}' +
    '.th-act{display:flex;gap:6px;margin-top:12px}.th-act button{flex:1;height:32px;border-radius:9px;border:1px solid rgba(0,0,0,.1);background:#f3f4f5;font:600 12px Inter,system-ui,sans-serif;color:#232527;cursor:pointer}' +
    '.th-act button.th-go{background:#232527;color:#fff;border-color:transparent}' +
    '.th-out{width:100%;height:120px;margin-top:8px;font:10.5px/1.4 "JetBrains Mono",ui-monospace,monospace;border:1px solid rgba(0,0,0,.1);border-radius:8px;padding:6px;resize:vertical}' +
    '@media (max-width:819px){.th-box{left:8px;right:8px;width:auto;max-height:46vh}}';
  document.head.appendChild(css);

  var box = document.createElement('div');
  box.className = 'th-box';
  if (window.top !== window) { box.style.top = '64px'; box.style.setProperty('--th-top', '64px'); }   // inside the gallery: clear of its Back and version buttons
  var h = '<div class="th-hd"><span>Theme</span><i>tap to fold</i></div><div class="th-bd">';
  COLOURS.forEach(function (g) {
    h += '<div class="th-g">' + g[0] + '</div>';
    g[1].forEach(function (c) {
      h += '<div class="th-r"><label for="th-' + c[0] + '">' + c[1] + '</label><span class="th-hex" data-hex="' + c[0] + '"></span>' +
        '<input type="color" id="th-' + c[0] + '" data-k="' + c[0] + '"></div>';
    });
  });
  h += '<div class="th-g">LFO band</div>';
  NUMS.forEach(function (n, i) {
    if (i === 1) h += '<div class="th-g">Thickness</div>';
    if (i === 4) h += '<div class="th-g">Panel shape</div>';
    if (i === 10) h += '<div class="th-g">Highlight</div><div class="th-r"><label for="th-stcol">Colour</label><span class="th-hex" data-hex="stcol"></span><input type="color" id="th-stcol" data-k="stcol"></div>';
    if (i === 14) h += '<div class="th-g">Hover</div>';
    if (i === 13) h += '<div class="th-g">Panel font</div><div class="th-r"><label for="th-ufont">Font</label><select id="th-ufont" data-k="ufont">' +
      Object.keys(UFONT).map(function (k) { return '<option value="' + k + '">' + UFONT[k][0] + '</option>'; }).join('') + '</select></div>' +
      '<div class="th-g">Control names</div><div class="th-r"><label for="th-lstyle">Style</label><select id="th-lstyle" data-k="lstyle">' +
      Object.keys(LSTYLE).map(function (k) { return '<option value="' + k + '">' + LSTYLE[k][0] + '</option>'; }).join('') + '</select></div>';
    if (i === 5) h += '<div class="th-g">Drop shadow</div><div class="th-r"><label for="th-scol">Colour</label><span class="th-hex" data-hex="scol"></span><input type="color" id="th-scol" data-k="scol"></div>';
    h += '<div class="th-r"><label for="th-' + n[0] + '">' + n[1] + '</label><input type="range" id="th-' + n[0] + '" data-k="' + n[0] + '" min="' + n[2] + '" max="' + n[3] + '" step="' + n[4] + '"><code data-out="' + n[0] + '"></code></div>';
  });
  h += '<div class="th-act"><button class="th-go" data-do="copy">Copy for Claude</button><button data-do="reset">Reset</button></div>' +
    '<textarea class="th-out" readonly hidden></textarea></div>';
  box.innerHTML = h;

  function sync() {
    box.querySelectorAll('[data-k]').forEach(function (el) { el.value = v[el.dataset.k]; });
    box.querySelectorAll('[data-hex]').forEach(function (el) { el.textContent = v[el.dataset.hex]; });
    NUMS.forEach(function (n) { box.querySelector('[data-out="' + n[0] + '"]').textContent = v[n[0]] + n[6]; });
  }
  box.addEventListener('input', function (e) {
    var k = e.target.dataset && e.target.dataset.k;
    if (!k) return;
    v[k] = e.target.type === 'range' ? +e.target.value : e.target.value;
    if (k === 'lstyle') v.lsize = (LSTYLE[v.lstyle] || LSTYLE.mono)[5];   // each style starts at its own size
    apply(); sync();
  });
  // Keep typing and key presses inside the box away from the experiment's shortcuts.
  ['keydown', 'keyup', 'pointerdown', 'wheel'].forEach(function (t) { box.addEventListener(t, function (e) { e.stopPropagation(); }); });
  box.querySelector('.th-hd').addEventListener('click', function () { box.classList.toggle('th-min'); });
  box.addEventListener('click', function (e) {
    var d = e.target.dataset && e.target.dataset.do;
    var out = box.querySelector('.th-out');
    if (d === 'reset') { for (var k in DEF) v[k] = DEF[k]; apply(); sync(); out.hidden = true; }
    if (d === 'copy') {
      out.value = text(); out.hidden = false;
      var done = function () { e.target.textContent = 'Copied'; setTimeout(function () { e.target.textContent = 'Copy for Claude'; }, 1400); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(out.value).then(done, function () { out.select(); });
      else { out.select(); try { document.execCommand('copy'); done(); } catch (er) {} }
    }
  });

  apply();
  var mount = function () { document.body.appendChild(box); sync(); };
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
