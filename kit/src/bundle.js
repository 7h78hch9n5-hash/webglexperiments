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
