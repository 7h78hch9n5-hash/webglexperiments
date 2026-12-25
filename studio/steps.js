/* An effect's Plays: the controls at the top of its tab. Off, always, on the steps of a pattern, or on hits (core/play.js).
   The patterns' places along the piece are on the timeline (timeline.js, the row under the layer); here is what is in them. */
import { ensurePlay, playOf, patOf, placeAt, stepAt, setStep, setBars, addPat, removePat, SRCS } from './core/play.js';
import { noteName } from './core/midi.js';

const KEY = /^p_(f\d+)_(\w+)$/;
const EVERY = [['0.25', '¼ beat'], ['0.5', '½ beat'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar'], ['8', '2 bars'], ['16', '4 bars']];
const pct = (v) => Math.round(v * 100) + '%', secs = (v) => v.toFixed(2) + ' s';
const shown = new Map();         // effect id → the pattern its grid shows, when that was picked by hand
let live = [];                   // the grids on screen, for the running step

/* the rows; H (main.js playHost): isOn, kind, view (how it plays now: its own settings, or in Live the scene's), setMode, playPat, changed, learnNote… */
export function playRows(fx, H) {
  const P = 'p_' + fx.id + '_', p = playOf(fx), m = () => H.view(fx).m, on = (...x) => () => H.isOn() && x.includes(m()), pl = () => playOf(fx);
  const num = (k, label, min, max, step, format, tip, when) => ({ k: P + k, label, min, max, step, value: p[k], format, tip, when, lfo: false });
  return [
    { k: P + 'm', type: 'chips', seg: true, label: 'Plays', value: H.isOn() ? m() : 'off', lfo: false, options: [['off', 'Off'], ['always', 'Always'], ['steps', 'Steps'], ['hits', 'Hits']],
      tip: 'Steps: a pattern of 16 steps a bar. Hits: on the hits of the sound, a note, or the beat.' },
    { type: 'custom', when: on('steps'), build(d) { grid(d, fx, H); } },
    { type: 'custom', when: on('hits'), build(d) { sources(d, fx, H); } },
    { k: P + 'every', type: 'chips', label: 'Beat every', value: String(p.every), options: EVERY, lfo: false, when: () => on('hits')() && pl().src.includes('beat') },
    { type: 'custom', when: () => on('hits')() && pl().src.some((x) => x === 'tnote' || x === 'thit'), build(d) { trackPick(d, fx, H); } },
    { type: 'custom', when: () => on('hits')() && pl().src.includes('tnote'), build(d) { trackNote(d, fx, H); } },
    { type: 'custom', when: () => on('hits')() && pl().src.includes('note') && !pl().src.includes('tnote'), build(d) { noteRow(d, fx, H); } },
    { k: P + 'lv', type: 'chips', seg: true, label: 'Strength', value: String(p.lv), options: [['1', 'Low'], ['2', 'Middle'], ['3', 'Full']], lfo: false, when: on('hits') },
    num('vel', 'Soft hits play softer', 0, 1, 0.01, (v) => (v ? pct(v) : 'off'), 'How much the strength of the hit, or how hard the note was played, counts.', on('hits')),
    num('slen', 'A step lasts', 0.25, 16, 0.25, (v) => (v === 1 ? '1 step' : v + ' steps'), '', on('steps')),
    num('stay', 'Stays', 0.01, 8, 0.01, secs, 'How long each hit keeps it in.', on('hits')),
    num('in', 'Comes in over', 0, 2, 0.01, (v) => (v ? secs(v) : 'at once'), '', on('steps', 'hits')),
    num('out', 'Goes over', 0, 3, 0.01, (v) => (v ? secs(v) : 'at once'), '', on('steps', 'hits')),
    num('burst', 'Cuts in each', 1, 8, 1, (v) => String(Math.round(v)), 'How many cuts one step or hit lets go, evenly spread over it.', () => !!H.kind.cuts && on('steps', 'hits')()),
    num('chance', 'Chance', 0, 1, 0.01, pct, 'Of those, the share that really play.', on('steps', 'hits')),
    { type: 'sub', text: 'Its settings' },
  ];
}
/* a change to one of those rows; false when the key is not one of them */
export function playChange(k, v, find, H) {
  const q = KEY.exec(k); if (!q) return false;
  const fx = find(q[1]); if (!fx) return true;
  const f = q[2];
  if (f === 'm') {
    const was = H.view(fx).m; H.setOn(fx, v !== 'off');
    if (v !== 'off' && !(v === 'always' && !fx.play)) H.setMode(fx, v);
    if (v === 'steps' && was !== 'steps') H.say('Its pattern is under the layer on the timeline too.');
    H.changed(fx); return true;
  }
  const val = f === 'every' || f === 'lv' ? +v : v;
  if (playOf(fx)[f] === val) return true;
  ensurePlay(fx)[f] = val; H.changed(fx);
  return true;
}

const button = (d, text, fn, title, cls) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls || 'st-sb'; b.textContent = text; if (title) b.title = title; b.addEventListener('click', fn); d.appendChild(b); return b; };

function grid(d, fx, H) {
  d.className = 'st-steps';
  const p = ensurePlay(fx);
  const here = () => { const w = H.view(fx); return w.place[placeAt(w, H.clock.beats)].p; };
  const g = { d, fx, H, here: here(), cells: [], at: -1, pat: null };
  function draw() {
    const id = patOf(p, shown.get(fx.id)) ? shown.get(fx.id) : patOf(p, here()) ? here() : p.pats[0].id, pat = patOf(p, id);
    g.pat = pat; g.cells = []; g.at = -1; d.textContent = '';
    const top = document.createElement('div'); top.className = 'st-pats'; d.appendChild(top);
    p.pats.forEach((x) => { const b = button(top, x.id, () => { shown.set(fx.id, x.id); draw(); }, 'Pattern ' + x.id, 'st-pat'); b.setAttribute('aria-pressed', String(x.id === id)); if (x.id === here()) b.classList.add('now'); });
    if (p.pats.length < 26) button(top, '+', () => { const n = addPat(p, pat); shown.set(fx.id, n.id); H.changed(fx); draw(); }, 'Another pattern, a copy of this one', 'st-pat').setAttribute('aria-label', 'Another pattern');
    const sel = document.createElement('select'); sel.setAttribute('aria-label', 'How long the pattern is');
    [[1, '1 bar'], [2, '2 bars'], [4, '4 bars']].forEach(([v, n]) => { const o = document.createElement('option'); o.value = v; o.textContent = n; sel.appendChild(o); });
    sel.value = String(pat.bars); sel.addEventListener('change', () => { setBars(pat, +sel.value); H.changed(fx); draw(); }); top.appendChild(sel);
    const box = document.createElement('div'); box.className = 'st-grid'; d.appendChild(box);
    for (let i = 0; i < pat.bars * 16; i++) {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.i = i; b.dataset.lv = pat.s[i] || '0';
      b.setAttribute('aria-label', 'Step ' + (i + 1) + ': ' + ['off', 'low', 'middle', 'full'][+pat.s[i] || 0]); if (i % 4 === 0) b.classList.add('q');
      box.appendChild(b); g.cells.push(b);
    }
    painter(box, (e) => { const c = document.elementFromPoint(e.clientX, e.clientY); return c && c.parentNode === box ? +c.dataset.i : -1; },
      (i) => +pat.s[i] || 0, (i, lv) => { setStep(pat, i, lv); const c = g.cells[i]; c.dataset.lv = lv; c.setAttribute('aria-label', 'Step ' + (i + 1) + ': ' + ['off', 'low', 'middle', 'full'][lv]); H.redraw(); }, () => H.changed(fx));
    box.addEventListener('keydown', (e) => { const i = +e.target.dataset.i; if (e.key !== 'Enter' && e.key !== ' ' || Number.isNaN(i)) return; e.preventDefault(); e.stopPropagation(); const n = nextLevel(+pat.s[i] || 0); setStep(pat, i, n); e.target.dataset.lv = n; H.changed(fx); });
    const foot = document.createElement('div'); foot.className = 'st-pats'; d.appendChild(foot);
    const turn = (n) => { const s = pat.s; pat.s = n > 0 ? s.slice(-1) + s.slice(0, -1) : s.slice(1) + s[0]; H.changed(fx); draw(); };
    button(foot, 'Earlier', () => turn(-1), 'Every step one place earlier'); button(foot, 'Later', () => turn(1), 'Every step one place later');
    button(foot, 'Clear', () => { pat.s = '0'.repeat(pat.bars * 16); H.changed(fx); draw(); });
    if (p.pats.length > 1) button(foot, 'Delete', () => { removePat(p, pat.id); H.patGone(fx, pat.id); shown.delete(fx.id); H.changed(fx); draw(); }, 'Delete this pattern');
    if (id !== here()) button(foot, H.live() ? 'Play it in this scene' : 'Play it from this bar', () => { H.playPat(fx, pat.id); H.changed(fx); draw(); }, H.live() ? '' : 'On the timeline, from the bar the playhead is in');
  }
  g.draw = draw; draw();
  live = live.filter((x) => x.fx !== fx); live.push(g);
}
export const nextLevel = (lv) => (lv ? lv - 1 : 3);
/* press on a step: off becomes full, a lit one goes down a level; keep the button down and draw: every step passed gets the level
   of the first. Alt, or the right button, rubs out */
export function painter(el, at, get, put, done) {
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointerdown', (e) => {
    const i0 = at(e); if (i0 < 0) return;
    e.preventDefault(); const rub = e.altKey || e.button === 2, was = get(i0); let last = i0, moved = false;
    const lv = rub ? 0 : was || 3; if (rub || !was) put(i0, lv);
    const mv = (ev) => { const i = at(ev); if (i < 0 || i === last) return; moved = true; const s = i > last ? 1 : -1; for (let q = last + s; q !== i + s; q += s) put(q, lv); last = i; };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (!moved && !rub && was) put(i0, nextLevel(was)); done(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
}

function sources(d, fx, H) {
  d.className = 'st-srcs';
  const p = ensurePlay(fx), lab = document.createElement('span'); lab.textContent = 'Plays on'; d.appendChild(lab);
  SRCS.forEach(([id, name]) => {
    const b = button(d, name, () => { const i = p.src.indexOf(id); if (i >= 0) p.src.splice(i, 1); else { p.src.push(id); if ((id === 'tnote' || id === 'thit') && !p.track) p.track = H.firstTrack(id === 'tnote' ? 'midi' : 'audio'); } b.setAttribute('aria-pressed', String(i < 0)); H.changed(fx); },
      { note: 'A note from Ableton, a keyboard or the .mid file', beat: 'The beat itself, no sound needed', tnote: 'The notes an Ableton track plays', thit: 'Each time an Ableton track gets loud', loud: 'A loud moment of the sound' }[id] || 'A hit of the sound (Signals, Sound)', 'st-sb');
    b.setAttribute('aria-pressed', String(p.src.includes(id)));
  });
}
/* which Ableton track; drawn again when the set's tracks change */
function trackPick(d, fx, H) {
  const p = ensurePlay(fx), lab = document.createElement('span'), sel = document.createElement('select'); d.className = 'st-pick'; lab.textContent = 'Track'; sel.setAttribute('aria-label', 'Ableton track');
  const l = H.tracks().filter((n, i, a) => a.indexOf(n) === i); if (p.track && !l.includes(p.track)) l.unshift(p.track); if (!p.track) l.unshift('');
  l.forEach((n) => { const o = document.createElement('option'); o.value = n; o.textContent = n || (H.tracks().length ? 'Pick a track' : 'Connect Ableton first (Signals)'); sel.appendChild(o); });
  sel.value = p.track || ''; sel.addEventListener('change', () => { if (sel.value) { p.track = sel.value; H.changed(fx); } }); d.append(lab, sel);
}
/* a note of the track (the kick of a drum rack), from the ones it plays: filled as it opens, they arrive a moment after the track is picked */
function trackNote(d, fx, H) {
  const p = ensurePlay(fx), lab = document.createElement('span'); d.className = 'st-pick'; lab.textContent = 'Note'; d.appendChild(lab);
  const sel = document.createElement('select'); sel.className = 'st-note'; sel.setAttribute('aria-label', 'Which note of the track');
  const list = () => { const l = H.pitches(p.track); if (p.note != null && !l.includes(p.note)) l.push(p.note); sel.textContent = ''; [['', 'Any note']].concat(l.map((n) => [n, noteName(n)])).forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); }); sel.value = p.note == null ? '' : String(p.note); };
  list(); sel.addEventListener('pointerdown', list); sel.addEventListener('focus', list);
  sel.addEventListener('change', () => { p.note = sel.value === '' ? null : +sel.value; p.ch = 0; H.changed(fx); }); d.appendChild(sel);
}
function noteRow(d, fx, H) {
  d.className = 'st-srcs';
  const p = ensurePlay(fx), lab = document.createElement('span'); d.appendChild(lab);
  const say = () => { lab.textContent = 'Note: ' + (p.note == null ? 'any' : noteName(p.note) + (p.ch ? ', channel ' + p.ch : '')); any.hidden = p.note == null; };
  button(d, 'Learn', () => H.learnNote((ev) => { p.note = ev.note; p.ch = ev.ch || 0; H.changed(fx); say(); }), 'Only the note you play next');
  const any = button(d, 'Any note', () => { p.note = null; p.ch = 0; H.changed(fx); say(); });
  say();
}

/* each frame: the running step, and the pattern under the playhead */
export function tickSteps() {
  for (const g of live) {
    if (!g.d.isConnected || !g.fx.play) continue;
    const p = g.H.view(g.fx); if (p.m !== 'steps') continue;
    const q = p.place[placeAt(p, g.H.clock.beats)];
    if (q.p !== g.here) { g.here = q.p; g.draw(); }
    const s = stepAt(p, Math.floor(g.H.clock.beats * 4 + 1e-4)), i = s.pat === g.pat ? s.i : -1;
    if (i !== g.at) { if (g.cells[g.at]) g.cells[g.at].classList.remove('now'); if (g.cells[i]) g.cells[i].classList.add('now'); g.at = i; }
  }
}
/* a pattern was changed on the timeline: its grid is drawn again */
export const redrawSteps = (fx) => live.forEach((g) => { if (g.fx === fx && g.d.isConnected) g.draw(); });
