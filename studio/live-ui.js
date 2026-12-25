/* Live, in the timeline's place: a grid with a column per scene and a row per layer (core/live.js does the work).
   A scene's head launches it whole, a cell launches that layer alone; right-click (or the dots) for everything else. */
import { LANDS, NEXTS } from './core/live.js';
import { KINDS, DIRS } from './core/trans.js';
import { EASES } from './core/keys.js';
import { setLook } from './core/looks.js';
import { noteName } from './core/midi.js';

const DOTS = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18" cy="12" r="1.7"/></svg>';
const PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>';
const WAYS = [['cut', 'Cut'], ['morph', 'Morph']].concat(KINDS.map(([k, n]) => [k, n]));
const LENS = [[0.25, '¼ beat'], [0.5, '½ beat'], [1, '1 beat'], [2, '2 beats'], [4, '1 bar'], [8, '2 bars'], [16, '4 bars']];
const WLEN = { cut: 1, morph: 4, strobe: 2, glitch: 1, fade: 2, blocks: 2, wipe: 1, flash: 1, zoom: 1, push: 1 };

export function createLiveView(T, tintOf, popMenu, icons) {
  const V = T.live, C = () => T.comp, el = document.createElement('div');
  el.className = 'lv'; let sig = '', pop = null;
  const done = () => { sig = ''; T.save(); };
  const scenes = () => (C().scenes = C().scenes || []);
  const mk = (tag, cls, html) => { const d = document.createElement(tag); d.className = cls; if (tag === 'button') d.type = 'button'; if (html) d.innerHTML = html; return d; };

  /* ---- drawing */
  function build() {
    el.textContent = '';
    const l = scenes(), box = mk('div', 'lv-grid'); box.style.setProperty('--n', l.length); box.classList.toggle('none', !l.length); el.appendChild(box);
    const corner = mk('div', 'lv-corner'); corner.innerHTML = '<span>Layers</span>'; box.appendChild(corner);
    l.forEach((s, i) => {
      const h = mk('div', 'lv-head'); h.dataset.s = s.id;
      const b = mk('button', 'lv-go', PLAY + '<span></span>'); b.querySelector('span').textContent = s.name; b.title = 'Launch ' + s.name + (i < 10 ? ' (key ' + ((i + 1) % 10) + ')' : ''); b.onclick = () => go(s);
      const more = mk('button', 'lv-more', DOTS); more.setAttribute('aria-label', s.name + ': settings'); more.onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); sceneMenu(s, r.left, r.top); };
      const info = mk('div', 'lv-info'); info.textContent = [i < 10 ? 'Key ' + ((i + 1) % 10) : '', s.note ? noteName(s.note.n) : '', s.way.kind !== 'cut' ? (WAYS.find((w) => w[0] === s.way.kind) || [])[1] : '', s.next.do !== 'stay' ? (s.next.do === 'next' ? 'then next' : s.next.do === 'back' ? 'then back' : 'then random') + ' in ' + s.next.after : ''].filter(Boolean).join(' · ');
      h.append(b, more, info); h.addEventListener('contextmenu', (e) => { e.preventDefault(); sceneMenu(s, e.clientX, e.clientY); });
      box.appendChild(h);
    });
    const add = mk('button', 'lv-add', '+ Scene'); add.title = 'A new scene from what is showing now'; add.onclick = () => { const s = V.addScene(); done(); T.live.onland(s.id); }; box.appendChild(add);
    for (let i = C().layers.length - 1; i >= 0; i--) {
      const L = C().layers[i], n = mk('div', 'lv-name' + (C().sel === L.id ? ' on' : '')); n.style.setProperty('--tint', tintOf(L));
      const eye = mk('button', 'tl-eye', icons.eye); eye.title = 'Show or hide it in what plays now'; eye.onclick = () => { T.layerAct('vis', L.id); done(); }; eye.dataset.l = L.id;
      const nm = mk('button', 'lv-nm'); nm.textContent = L.name; nm.onclick = () => T.select(L.id); n.append(eye, nm); box.appendChild(n);
      l.forEach((s) => {
        const c = s.cells[L.id], b = mk('button', 'lv-cell' + (!c ? ' none' : c.off ? ' off' : '')); b.style.setProperty('--tint', tintOf(L)); b.dataset.s = s.id; b.dataset.l = L.id;
        b.textContent = !c ? 'As it is' : c.off ? 'Off' : c.name + (c.edited ? ' •' : ''); b.title = !c ? 'This scene leaves the layer as it is' : 'Launch this layer alone';
        b.onclick = () => { T.select(L.id); if (c) V.launch(s.id, { only: L.id }); if (!T.clock.playing) sig = ''; };
        b.addEventListener('contextmenu', (e) => { e.preventDefault(); cellMenu(s, L, e.clientX, e.clientY); }); box.appendChild(b);
      });
      box.appendChild(mk('div', 'lv-pad'));
    }
    if (!l.length) { const p = mk('div', 'lv-empty'); p.textContent = 'Make a scene from what is showing now, change the picture, and make another. Launch them with a click, the keys 1 to 0, or a note from Ableton.'; el.appendChild(p); }
  }
  const go = (s) => { V.launch(s.id); };

  /* ---- menus */
  function sceneMenu(s, x, y) {
    const l = scenes(), i = l.indexOf(s);
    popMenu(x, y, [[s.name], ['How it comes in, and what comes after…', () => openScene(s, x, y)], ['Rename', () => rename(s)],
      [s.note ? 'Another MIDI note… (now ' + noteName(s.note.n) + ')' : 'Launch it with a MIDI note…', () => T.learnNote((ev) => { s.note = { n: ev.note, ch: ev.ch || 0 }; T.say(s.name + ' is on ' + noteName(ev.note) + ' now.'); done(); })]]
      .concat(s.note ? [['No MIDI note', () => { delete s.note; done(); }]] : [], [null,
        ['Take over what is showing now', () => { C().layers.forEach((L) => { s.cells[L.id] = V.capture(L); }); V.adopt(s); done(); T.live.onland(s.id); }],
        ['Duplicate', () => { const d = JSON.parse(JSON.stringify(s)); C().n++; d.id = 's' + C().n; d.name = s.name + ' copy'; delete d.note; l.splice(i + 1, 0, d); done(); }]],
      i > 0 ? [['Move left', () => { l.splice(i - 1, 2, s, l[i - 1]); done(); }]] : [], i < l.length - 1 ? [['Move right', () => { l.splice(i, 2, l[i + 1], s); done(); }]] : [],
      [null, ['Delete', () => { l.splice(i, 1); V.relink(); done(); }]]));
  }
  function cellMenu(s, L, x, y) {
    const c = s.cells[L.id], { built, yours } = T.looksFor(L), playing = () => c && V.now(L).of === c;
    const put = (o) => { s.cells[L.id] = o; if (V.scene === s.id) V.relink(); done(); T.live.onland(V.scene); };
    const pick = (src) => { const part = T.lookPart(L, src); if (!part) return; const o = c || V.capture(L); setLook(o, Object.assign({ off: false }, part)); if (playing()) V.relink(); if (!c) put(o); else { done(); T.live.onland(V.scene); } };
    popMenu(x, y, [[L.name + ' in ' + s.name], ['What it is now', () => put(V.capture(L))], ['Off', () => { const o = c || V.capture(L); o.off = true; put(o); }, !!(c && c.off)], ['As it is (the scene leaves it alone)', () => { delete s.cells[L.id]; done(); }, !c]]
      .concat(c && c.off ? [['On again', () => { c.off = false; put(c); }]] : [])
      .concat(built.length ? [null, ['Presets']] : [], built.map(([id, n]) => [n, () => pick(id), !!c && c.src === id]))
      .concat(yours.length ? [null, ['Yours']] : [], yours.map(([id, n]) => [n, () => pick(id), !!c && c.src === id])));
  }
  function rename(s) {
    const h = el.querySelector('.lv-head[data-s="' + s.id + '"] .lv-go'); if (!h) return;
    const inp = document.createElement('input'); inp.className = 'tl-rename'; inp.value = s.name; inp.maxLength = 40; inp.setAttribute('aria-label', 'Name of the scene'); h.replaceWith(inp); inp.focus(); inp.select();
    let gone = false; const end = (ok) => { if (gone) return; gone = true; if (ok && inp.value.trim()) s.name = inp.value.trim(); inp.classList.remove('tl-rename'); done(); };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); }); inp.addEventListener('blur', () => end(true));
  }
  const closePop = () => { if (pop) { pop.remove(); pop = null; } };
  document.addEventListener('pointerdown', (e) => { if (pop && !pop.contains(e.target)) closePop(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pop) { e.preventDefault(); e.stopImmediatePropagation(); closePop(); } }, true);
  function openScene(s, x, y) {
    closePop(); const w = s.way, n = s.next, d = mk('div', 'tl-pop'); pop = d; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Scene');
    const opt = (list, cur) => list.map(([v, t]) => `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${t}</option>`).join('');
    d.innerHTML = `<div class="tl-ph"><b></b><span>comes in by</span></div><div class="tl-chips">${WAYS.map(([k, t]) => `<button type="button" class="tl-chip" data-k="${k}">${t}</button>`).join('')}</div>
      <label class="tl-plab" data-hide="cut">Takes <select data-f="len">${opt(LENS, w.len)}</select></label>
      <label class="tl-plab" data-show="morph">Ease <select data-f="e">${opt(EASES.filter((q) => q[0] !== 'hold'), w.e)}</select></label>
      <label class="tl-plab" data-show="strobe glitch">Each flip <select data-f="rate">${opt([[1 / 16, '1/64'], [0.125, '1/32'], [0.25, '1/16'], [0.5, '1/8'], [1, '1/4']], w.rate)}</select></label>
      <label class="tl-plab" data-show="wipe push">From <select data-f="dir">${opt(DIRS, w.dir)}</select></label>
      <label class="tl-plab">Lands <select data-f="lands">${opt([['', 'As set for all']].concat(LANDS), s.lands || '')}</select></label>
      <label class="tl-plab">After it <select data-f="do">${opt(NEXTS, n.do)}</select></label>
      <label class="tl-plab" data-next>After <select data-f="after">${opt([[1, '1 bar'], [2, '2 bars'], [4, '4 bars'], [8, '8 bars'], [16, '16 bars'], [32, '32 bars']], n.after)}</select></label>`;
    d.querySelector('b').textContent = s.name; document.body.appendChild(d);
    const sync = () => {
      d.querySelectorAll('[data-k]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === w.kind)));
      d.querySelectorAll('[data-show]').forEach((q) => { q.hidden = !q.dataset.show.split(' ').includes(w.kind); }); d.querySelectorAll('[data-hide]').forEach((q) => { q.hidden = q.dataset.hide === w.kind; });
      d.querySelector('[data-next]').hidden = n.do === 'stay'; d.querySelector('[data-f=len]').value = String(w.len);
      Object.assign(d.style, { left: Math.max(8, Math.min(x, innerWidth - d.offsetWidth - 8)) + 'px', top: Math.max(8, Math.min(y - d.offsetHeight - 8, innerHeight - d.offsetHeight - 8)) + 'px' });
    };
    sync();
    d.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (!b) return; w.kind = b.dataset.k; w.len = WLEN[w.kind]; if (w.kind === 'strobe') w.rate = 0.25; done(); sync(); });
    d.addEventListener('change', (e) => { const f = e.target.dataset.f, v = e.target.value; if (f === 'lands') { if (v) s.lands = v; else delete s.lands; } else if (f === 'do') n.do = v; else if (f === 'after') { n.after = +v; } else if (f === 'e' || f === 'dir') w[f] = v; else w[f] = +v; if (f === 'do' || f === 'after') V.replan(); done(); sync(); });
    d.addEventListener('keydown', (e) => e.stopPropagation());
  }

  /* ---- each frame: what plays, what is coming */
  const key = () => JSON.stringify([C().sel, C().layers.map((l) => [l.id, l.name]), scenes().map((s) => [s.id, s.name, s.note, s.way.kind, s.next, Object.keys(s.cells).map((k) => [k, s.cells[k].name, s.cells[k].off, s.cells[k].edited])])]);
  let keyT = 0;
  return {
    el, closePop, go: (i) => { const s = scenes()[i]; if (s) go(s); return !!s; },
    note(ev) { const s = scenes().find((q) => q.note && q.note.n === ev.note && (!q.note.ch || q.note.ch === ev.ch)); if (s) go(s); },
    tick() {
      const now = performance.now(); if (!sig || now - keyT > 200) { keyT = now; const k = key(); if (k !== sig) { if (!el.querySelector('.tl-rename')) { sig = k; build(); } } }
      const p = V.pend, on = V.on && T.clock.beats % 1 < 0.5;
      el.querySelectorAll('.lv-head').forEach((h) => { h.classList.toggle('play', h.dataset.s === V.scene); h.classList.toggle('next', !!p && p.id === h.dataset.s && !p.auto && on); h.classList.toggle('then', !!p && p.id === h.dataset.s && p.auto); });
      const cur = new Map(C().layers.map((L) => [L.id, [V.now(L), V.coming(L)]]));
      el.querySelectorAll('.lv-cell').forEach((b) => { const s = V.sceneOf(b.dataset.s), c = s && s.cells[b.dataset.l], q = cur.get(b.dataset.l); if (!q) return; b.classList.toggle('play', !!c && q[0].of === c); b.classList.toggle('next', !!c && !!q[1] && q[1].of === c && on && !(p && p.auto)); });
      el.querySelectorAll('.tl-eye').forEach((b) => { const q = cur.get(b.dataset.l), off = q && !!q[0].off; if (b._off !== off) { b._off = off; b.innerHTML = off ? icons.eyeOff : icons.eye; } });
    },
  };
}
