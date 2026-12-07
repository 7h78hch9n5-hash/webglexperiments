/* Project: a timeline of scenes. Each scene is one experiment with all its settings (knobs, LFOs, the glitch and
   tracker layers), a length in bars and a transition in: Cut, Fade (a crossfade, from a second copy of the page loaded
   just before) or Morph (the knobs glide; same experiment only).
   The experiments run inside the page as they are (in iframes, with ?project: their own stored settings, no gallery
   links). Two slots: the one on screen, and the one getting ready for the next scene.
   Projects are kept in this browser (localStorage 'cfx-projects'), with Export / Import as a file.
   Time is counted in beats at the project's tempo; 4 beats to the bar. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), D = document;
  const KEY = 'cfx-projects';
  const ICON = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5v14l12-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>',
    start: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2v14H6zM19 5v14L9 12z"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 6l-6 6 6 6"/></svg>',
    right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 6l6 6-6 6"/></svg>',
  };
  const uid = () => Math.random().toString(36).slice(2, 9);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  let toastT = 0;
  function say(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 2200); }

  /* ------------------------------------------------ projects in this browser */
  const all = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  const putAll = (l) => { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch (e) { say('This browser could not keep the project. Export it as a file.'); } };
  const fresh = (name) => ({ id: uid(), name: name || 'Untitled project', tempo: 120, scenes: [], made: Date.now(), edited: Date.now() });
  let P = null, saveT = 0;
  function save(now) {
    clearTimeout(saveT);
    const go = () => { P.edited = Date.now(); const l = all().filter((x) => x.id !== P.id); l.unshift(P); putAll(l); };
    if (now) go(); else saveT = setTimeout(go, 400);
  }
  function open(id) {
    const l = all(); P = l.find((x) => x.id === id) || null;
    if (!P) { P = l[0] || fresh(); }
    P.scenes.forEach((s) => { s.tr = s.tr || 'fade'; s.trb = s.trb == null ? 4 : s.trb; s.bars = s.bars || 8; });
    history.replaceState(null, '', '?p=' + P.id);
    D.title = P.name + ' · Project';
    sel = P.scenes.length ? 0 : -1; pos = 0; playing = false;
    slots.forEach((s) => unload(s)); cur = 0; shown = -1;
    save(true); drawAll(); showAt(0);
  }

  /* ------------------------------------------------ experiments (the instruments) */
  let EXP = [];
  const expTitle = (slug) => { const e = EXP.find((x) => x.slug === slug); return e ? e.title.replace(/^Confluence\s+/, '') : slug; };

  /* ------------------------------------------------ time */
  const spb = () => 60 / Math.max(20, +P.tempo || 120);
  const startOf = (i) => { let b = 0; for (let j = 0; j < i; j++) b += P.scenes[j].bars * 4; return b; };
  const total = () => startOf(P.scenes.length);
  const sceneAt = (b) => { let s = 0; for (let i = 0; i < P.scenes.length; i++) { const e = s + P.scenes[i].bars * 4; if (b < e) return i; s = e; } return P.scenes.length - 1; };
  const fmtPos = (b) => { const bar = Math.floor(b / 4) + 1, bt = Math.floor(b % 4) + 1, s = b * spb(); return bar + '.' + bt + '  ' + Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
  const trOf = (i) => { const s = P.scenes[i]; if (!s || i === 0) return 'cut'; return s.tr === 'morph' && P.scenes[i - 1].slug !== s.slug ? 'fade' : s.tr; };   // morph needs the same experiment

  /* ------------------------------------------------ the two slots */
  const slots = [0, 1].map(() => { const fr = D.createElement('iframe'); fr.setAttribute('allow', 'autoplay; fullscreen'); $('stage').appendChild(fr); return { fr, slug: null, ready: false, want: null, scene: null }; });
  let cur = 0;                                   // the slot on screen
  const panelOf = (s) => { try { const C = s.fr.contentWindow.Confluence; return C && C.render && C.render.panel; } catch (e) { return null; } };
  function load(s, slug) {
    if (s.slug === slug) return;
    s.slug = slug; s.ready = false; s.scene = null;
    s.fr.src = '../experiments/' + slug + '/?project';
    const t0 = performance.now();
    const wait = () => {
      if (s.slug !== slug) return;
      const p = panelOf(s);
      if (p && p.values) { s.ready = true; if (s.want) { apply(s, s.want.state, s.want.id); s.want = null; } return; }
      if (performance.now() - t0 < 20000) setTimeout(wait, 60);
    };
    s.fr.onload = () => setTimeout(wait, 30);
  }
  function unload(s) { if (!s.slug) return; s.fr.src = 'about:blank'; s.slug = null; s.ready = false; s.scene = null; s.want = null; s.fr.style.opacity = 0; s.fr.classList.remove('on'); }
  // a scene's settings into a page (values that differ, its LFOs, the project's tempo)
  function apply(s, st, sceneId) {
    const p = panelOf(s); if (!p) return;
    s.scene = sceneId;
    if (!st) { if (p.reset) p.reset(); }                  // a new scene starts from the experiment's own defaults
    else {
      const v = st.values || {};
      Object.keys(v).forEach((k) => { if (k in p.values && p.values[k] !== v[k]) p.set(k, v[k]); });
      const want = st.lfos || {}, have = p.lfos() || {};
      Object.keys(have).forEach((k) => { if (!(k in want)) p.clearLfo(k); });
      Object.keys(want).forEach((k) => { if (JSON.stringify(have[k]) !== JSON.stringify(want[k])) p.setLfo(k, want[k]); });
    }
    if ('__tempo' in p.values && +p.values.__tempo !== +P.tempo) p.set('__tempo', +P.tempo);
  }
  function capture(s) { const p = panelOf(s); if (!p) return null; const v = clone(p.snapshot()); delete v.__tempo; return { values: v, lfos: clone(p.lfos() || {}) }; }
  // ask a slot to show a scene: loads the page if needed, applies the settings once it is ready
  function prepare(s, i) {
    const sc = P.scenes[i]; if (!sc) return;
    if (s.slug === sc.slug && s.ready) { if (s.scene !== sc.id) apply(s, sc.state, sc.id); return; }
    load(s, sc.slug); s.want = { state: sc.state, id: sc.id };
  }
  function front(i) {                            // put slot i on screen, the other off
    cur = i; slots.forEach((s, j) => { s.fr.style.opacity = j === i ? 1 : 0; s.fr.classList.toggle('on', j === i); });
  }

  /* ------------------------------------------------ playing */
  let pos = 0, playing = false, shown = -1, sel = -1, X = null, lastT = 0;   // X: a transition under way
  // show scene at beat b at once, fully (seeking, selecting, pausing)
  function showAt(b) {
    pos = Math.max(0, Math.min(b, Math.max(0, total() - 1e-6)));
    X = null; endMorph();
    $('empty').hidden = P.scenes.length > 0;
    if (!P.scenes.length) { slots.forEach(unload); shown = -1; drawHead(); return; }
    const i = sceneAt(pos), sc = P.scenes[i];
    if (slots[cur].slug !== sc.slug && slots[1 - cur].slug === sc.slug && slots[1 - cur].ready) cur = 1 - cur;   // already loaded in the other slot
    prepare(slots[cur], i); front(cur); unload(slots[1 - cur]);
    shown = i; drawHead();
  }
  // a new scene starts while playing
  function enter(i) {
    const sc = P.scenes[i], tr = trOf(i), len = (sc.trb || 0) * spb(), a = slots[cur], b = slots[1 - cur];
    endMorph(); X = null;
    if (tr === 'cut' || len <= 0.01) {
      if (a.slug === sc.slug) prepare(a, i);
      else if (b.slug === sc.slug && b.ready) { prepare(b, i); front(1 - cur); unload(slots[1 - cur]); }
      else prepare(a, i);
    } else if (tr === 'morph' && a.slug === sc.slug && a.ready) {
      startMorph(a, sc, len);
    } else {                                     // fade: the other slot comes in over the old one
      prepare(b, i);
      X = { kind: 'fade', t0: pos, len: sc.trb, to: 1 - cur, i };
      b.fr.style.opacity = 0;
    }
    shown = i;
  }
  // morph: numbers glide (knobs only), colours mix, the rest switches half-way
  let M = null;
  function startMorph(s, sc, secs) {
    const p = panelOf(s), to = (sc.state && sc.state.values) || {};
    const doc = s.fr.contentDocument, knob = (k) => { try { return !!doc.querySelector('.ctl-krow[data-k="' + CSS.escape(k) + '"]'); } catch (e) { return false; } };
    const keys = Object.keys(to).filter((k) => k in p.values && k !== '__tempo' && p.values[k] !== to[k]);
    M = { s, p, sc, t0: pos, len: secs / spb(), from: {}, to: {}, knob: {} };
    keys.forEach((k) => { M.from[k] = p.values[k]; M.to[k] = to[k]; M.knob[k] = typeof to[k] === 'number' && typeof p.values[k] === 'number' && knob(k); });
    const want = (sc.state && sc.state.lfos) || {}, have = p.lfos() || {};   // LFOs change at once
    Object.keys(have).forEach((k) => { if (!(k in want)) p.clearLfo(k); });
    Object.keys(want).forEach((k) => { if (JSON.stringify(have[k]) !== JSON.stringify(want[k])) p.setLfo(k, want[k]); });
    s.scene = sc.id;
  }
  const HEX = /^#[0-9a-f]{6}$/i;
  const mixHex = (a, b, t) => { const q = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), x = q(a), y = q(b); return '#' + x.map((c, i) => Math.round(c + (y[i] - c) * t).toString(16).padStart(2, '0')).join(''); };
  function stepMorph() {
    if (!M) return;
    const u = Math.min(1, Math.max(0, (pos - M.t0) / M.len)), e = u * u * (3 - 2 * u);
    Object.keys(M.to).forEach((k) => {
      const a = M.from[k], b = M.to[k];
      const v = M.knob[k] ? a + (b - a) * e : (typeof a === 'string' && HEX.test(a) && HEX.test(b)) ? (u >= 1 ? b : mixHex(a, b, e)) : (e >= 0.5 ? b : a);
      if (M.p.values[k] !== v) M.p.set(k, v);
    });
    if (u >= 1) M = null;
  }
  function endMorph() { if (M) { const m = M; m.len = 1e-9; stepMorph(); } M = null; }
  function stepFade() {
    if (!X) return;
    const b = slots[X.to];
    if (!b.ready || b.scene !== P.scenes[X.i].id) { X.t0 = pos; return; }     // still loading: the fade waits for it
    const u = Math.min(1, (pos - X.t0) / Math.max(1e-6, X.len));
    b.fr.style.opacity = u * u * (3 - 2 * u);
    if (u >= 1) { const old = cur; front(X.to); unload(slots[old]); X = null; }
  }
  // the next scene's page, loaded a few seconds early when it needs the other slot
  function preload() {
    const i = sceneAt(pos), j = i + 1; if (j >= P.scenes.length || X) return;
    const sc = P.scenes[j], tr = trOf(j), ahead = (startOf(j) - pos) * spb();
    if (ahead > 6) return;
    const needOther = tr === 'fade' ? true : slots[cur].slug !== sc.slug;
    if (needOther && !(tr === 'morph' && slots[cur].slug === sc.slug)) { const b = slots[1 - cur]; b.fr.style.opacity = 0; prepare(b, j); }
  }
  function loop(t) {
    const dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 0; lastT = t;
    if (playing && P.scenes.length) {
      pos += dt / spb();
      if (pos >= total()) { pos = total(); setPlay(false); showAt(0); }
      else {
        const i = sceneAt(pos);
        if (i !== shown) enter(i);
        stepMorph(); stepFade(); preload();
      }
      drawHead();
    }
    requestAnimationFrame(loop);
  }
  function setPlay(on) {
    if (on && !P.scenes.length) return;
    if (on) { keep(); if (pos >= total() - 1e-3) showAt(0); }
    playing = on;
    if (!on) showAt(pos);
    drawTop();
  }

  /* ------------------------------------------------ editing: while stopped, what you change in the page goes into its scene */
  function keep() {
    if (playing || X || M) return;
    const s = slots[cur], i = P.scenes.findIndex((x) => x.id === s.scene); if (i < 0 || !s.ready) return;
    const st = capture(s); if (!st) return;
    if (JSON.stringify(st) !== JSON.stringify(P.scenes[i].state)) { P.scenes[i].state = st; save(); }
  }
  setInterval(keep, 500);

  /* ------------------------------------------------ the timeline */
  let ppb = 8;                                   // pixels per beat
  function layout() {
    const w = $('track').clientWidth - 2, bars = Math.max(8, total() / 4 + 4);
    ppb = Math.max(4, Math.min(28, w / (bars * 4)));
    $('lane').style.width = Math.max(w, (bars * 4) * ppb) + 'px';
  }
  function drawRuler() {
    const bars = Math.ceil(parseFloat($('lane').style.width) / (ppb * 4)), every = ppb * 4 < 22 ? 4 : ppb * 4 < 40 ? 2 : 1;
    let h = '';
    for (let b = 0; b <= bars; b++) if (b % every === 0) h += '<i class="' + (b % (every * 4) === 0 ? 'b' : '') + '" style="left:' + (b * 4 * ppb) + 'px">' + (b + 1) + '</i>';
    $('ruler').innerHTML = h;
  }
  function drawBlocks() {
    const el = $('blocks'); el.innerHTML = '';
    P.scenes.forEach((s, i) => {
      const b = D.createElement('div'), tr = trOf(i), x = startOf(i) * ppb, w = s.bars * 4 * ppb;
      b.className = 'blk' + (i === sel ? ' sel' : ''); b.style.left = x + 'px'; b.style.width = (w - 3) + 'px';
      const tw = tr === 'cut' ? 0 : Math.min(w - 12, (s.trb || 0) * ppb);
      b.innerHTML = (i > 0 ? '<div class="t' + (tr === 'cut' ? ' cut' : '') + '" style="width:' + tw + 'px" title="Drag: how long the transition takes"></div>' : '') +
        '<div class="tx" style="left:' + (Math.max(8, tw + 6)) + 'px"><b>' + esc(s.name) + '</b><small>' + esc(expTitle(s.slug)) + ' · ' + s.bars + ' bars</small>' +
        (i > 0 ? '<br><em>' + ({ cut: 'Cut', fade: 'Fade', morph: 'Morph' })[tr] + (tr === 'cut' ? '' : ' ' + s.trb + ' beats') + '</em>' : '') + '</div><div class="r" title="Drag: length"></div>';
      b.addEventListener('pointerdown', (e) => blockDown(e, i, b));
      b.addEventListener('dblclick', () => { const n = prompt('Scene name', s.name); if (n && n.trim()) { s.name = n.trim().slice(0, 40); save(); drawAll(); } });
      el.appendChild(b);
    });
  }
  function drawHead() { $('head').style.left = (pos * ppb) + 'px'; const p = $('posv'); if (p) p.textContent = fmtPos(pos); }
  function blockDown(e, i, el) {
    e.preventDefault(); e.stopPropagation();
    const s = P.scenes[i], x0 = e.clientX, bars0 = s.bars, trb0 = s.trb, what = e.target.classList.contains('r') ? 'len' : e.target.classList.contains('t') ? 'tr' : 'pick';
    if (what === 'pick') { select(i); return; }
    if (sel !== i) select(i, true);
    const tgt = e.target; tgt.classList.add('drag');
    const mv = (ev) => {
      const d = (ev.clientX - x0) / ppb;
      if (what === 'len') s.bars = Math.max(1, Math.round(bars0 + d / 4));
      else s.trb = Math.max(0, Math.min(s.bars * 4, Math.round(trb0 + d)));
      if (s.tr === 'cut' && what === 'tr' && s.trb > 0) s.tr = 'fade';
      drawAll(true);
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); tgt.classList.remove('drag'); save(); drawAll(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }
  function select(i, keepPos) {
    keep();
    sel = i; if (!keepPos || playing) { if (playing) setPlay(false); showAt(startOf(i) + Math.min(P.scenes[i].bars * 4 - 0.01, (trOf(i) === 'cut' ? 0 : P.scenes[i].trb))); }
    drawAll();
  }
  function seekTo(e) {
    const r = $('lane').getBoundingClientRect(), b = Math.max(0, (e.clientX - r.left) / ppb);
    keep();
    if (playing) { pos = Math.min(b, total() - 1e-6); X = null; endMorph(); const i = sceneAt(pos); slots[1 - cur].fr.style.opacity = 0; prepare(slots[cur], i); shown = i; drawHead(); }
    else { showAt(b); sel = sceneAt(pos); drawAll(); }
  }
  $('ruler').addEventListener('pointerdown', seekTo);
  $('blocks').addEventListener('pointerdown', (e) => { if (e.target === $('blocks')) seekTo(e); });

  /* ------------------------------------------------ the bars above it */
  function btn(html, title, fn, cls) { const b = D.createElement('button'); b.className = 'btn' + (cls ? ' ' + cls : ''); b.innerHTML = html; if (title) { b.title = title; b.setAttribute('aria-label', title); } b.addEventListener('click', fn); return b; }
  function drawTop() {
    const top = $('top'); top.innerHTML = '';
    const back = D.createElement('a'); back.className = 'back'; back.href = '../'; back.innerHTML = ICON.back + 'Gallery'; top.appendChild(back);
    const nm = D.createElement('input'); nm.className = 'name'; nm.value = P.name; nm.setAttribute('aria-label', 'Project name');
    nm.addEventListener('change', () => { P.name = nm.value.trim().slice(0, 60) || 'Untitled project'; D.title = P.name + ' · Project'; save(); });
    nm.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') nm.blur(); });
    top.appendChild(nm);
    top.appendChild(btn('Projects', 'Projects: new, open, export, import', (e) => projMenu(e.currentTarget)));
    top.appendChild(sep());
    top.appendChild(btn(ICON.start, 'To the start', () => { keep(); if (playing) { pos = 0; X = null; endMorph(); shown = -1; } else { showAt(0); sel = P.scenes.length ? 0 : -1; drawAll(); } }, 'icon'));
    top.appendChild(btn(playing ? ICON.pause : ICON.play, playing ? 'Pause (Space)' : 'Play (Space)', () => setPlay(!playing), 'icon'));
    const pv = D.createElement('span'); pv.className = 'pos'; pv.id = 'posv'; pv.textContent = fmtPos(pos); top.appendChild(pv);
    top.appendChild(lab('Tempo')); top.appendChild(num(P.tempo, 20, 300, (v) => { P.tempo = v; slots.forEach((s) => { const p = panelOf(s); if (p && '__tempo' in p.values) p.set('__tempo', v); }); save(); drawAll(); }, 'Beats per minute: sets how long a bar is, and every experiment\'s tempo'));
    const sp = D.createElement('span'); sp.className = 'sp'; top.appendChild(sp);
    top.appendChild(btn('+ Scene', 'Add a scene: pick an experiment', (e) => addMenu(e.currentTarget)));
  }
  const sep = () => { const s = D.createElement('span'); s.className = 'sep'; return s; };
  const lab = (t) => { const s = D.createElement('span'); s.className = 'lab'; s.textContent = t; return s; };
  function num(v, min, max, fn, title) {
    const n = D.createElement('input'); n.type = 'number'; n.className = 'num'; n.value = v; n.min = min; n.max = max; if (title) n.title = title;
    n.addEventListener('change', () => { const x = Math.max(min, Math.min(max, Math.round(+n.value || min))); n.value = x; fn(x); });
    n.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') n.blur(); });
    return n;
  }
  function drawInsp() {
    const el = $('insp'); el.innerHTML = '';
    const s = P.scenes[sel];
    if (!s) { el.appendChild(lab(P.scenes.length ? 'Pick a scene to change it' : 'No scenes yet')); return; }
    el.appendChild(lab('Scene'));
    const nm = D.createElement('input'); nm.className = 'name'; nm.style.width = '150px'; nm.value = s.name; nm.setAttribute('aria-label', 'Scene name');
    nm.addEventListener('change', () => { s.name = nm.value.trim().slice(0, 40) || s.name; save(); drawBlocks(); });
    nm.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') nm.blur(); });
    el.appendChild(nm);
    const ex = D.createElement('span'); ex.style.color = 'var(--ink2)'; ex.textContent = expTitle(s.slug); el.appendChild(ex);
    el.appendChild(sep());
    el.appendChild(lab('Bars')); el.appendChild(num(s.bars, 1, 512, (v) => { s.bars = v; s.trb = Math.min(s.trb, v * 4); save(); drawAll(); }));
    if (sel > 0) {
      el.appendChild(sep()); el.appendChild(lab('In'));
      const seg = D.createElement('span'); seg.className = 'seg';
      const same = P.scenes[sel - 1].slug === s.slug;
      [['cut', 'Cut'], ['fade', 'Fade'], ['morph', 'Morph']].forEach(([k, t]) => {
        const b = D.createElement('button'); b.textContent = t; b.setAttribute('aria-pressed', String(trOf(sel) === k));
        if (k === 'morph' && !same) { b.disabled = true; b.title = 'Morph needs the same experiment as the scene before'; }
        b.addEventListener('click', () => { s.tr = k; if (k !== 'cut' && !s.trb) s.trb = 4; save(); drawAll(); });
        seg.appendChild(b);
      });
      el.appendChild(seg);
      if (trOf(sel) !== 'cut') { el.appendChild(num(s.trb, 1, s.bars * 4, (v) => { s.trb = v; save(); drawAll(); }, 'How long the transition takes, in beats')); el.appendChild(lab('beats')); }
    }
    const sp = D.createElement('span'); sp.className = 'sp'; el.appendChild(sp);
    el.appendChild(btn(ICON.left, 'Move earlier', () => moveScene(-1), 'icon'));
    el.appendChild(btn(ICON.right, 'Move later', () => moveScene(1), 'icon'));
    el.appendChild(btn('Duplicate', 'A copy of this scene, after it', () => { keep(); const c = clone(s); c.id = uid(); c.name = s.name.replace(/( copy)?$/, ' copy'); c.tr = 'morph'; P.scenes.splice(sel + 1, 0, c); save(); select(sel + 1); }));
    const del = btn('Delete', 'Delete this scene', () => {
      if (!del.classList.contains('arm')) { del.classList.add('arm'); del.textContent = 'Delete?'; setTimeout(() => { if (del.isConnected) { del.classList.remove('arm'); del.textContent = 'Delete'; } }, 2500); return; }
      P.scenes.splice(sel, 1); sel = Math.min(sel, P.scenes.length - 1); save(); showAt(sel >= 0 ? startOf(sel) : 0); drawAll();
    });
    el.appendChild(del);
  }
  function moveScene(d) {
    const j = sel + d; if (j < 0 || j >= P.scenes.length) return;
    keep(); const [s] = P.scenes.splice(sel, 1); P.scenes.splice(j, 0, s); save(); select(j);
  }
  function drawAll(quick) { layout(); drawRuler(); drawBlocks(); drawHead(); if (!quick) { drawTop(); drawInsp(); } }
  addEventListener('resize', () => drawAll(true));

  /* ------------------------------------------------ menus */
  const menu = $('menu');
  function showMenu(anchor, html, wire) {
    menu.innerHTML = html; menu.hidden = false;
    const r = anchor.getBoundingClientRect(), mh = menu.offsetHeight, mw = menu.offsetWidth;
    menu.style.left = Math.max(8, Math.min(innerWidth - mw - 8, r.left)) + 'px'; menu.style.top = Math.max(8, r.top - mh - 6) + 'px';
    wire(menu);
  }
  D.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target)) menu.hidden = true; }, true);
  function addMenu(anchor) {
    showMenu(anchor, EXP.map((x) => '<button data-s="' + esc(x.slug) + '">' + esc(x.title.replace(/^Confluence\s+/, '')) + '<small>' + esc((x.tags || []).join(', ')) + '</small></button>').join(''), (m) => {
      m.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        menu.hidden = true; keep();
        const slug = b.dataset.s, n = P.scenes.filter((x) => x.slug === slug).length + 1;
        const s = { id: uid(), name: expTitle(slug) + ' ' + n, slug, bars: 8, tr: 'fade', trb: 4, state: null };
        const at = sel >= 0 ? sel + 1 : P.scenes.length; P.scenes.splice(at, 0, s); save(); select(at);
        say('Change it in its panel: while stopped, what you change stays with the scene.');
      }));
    });
  }
  function projMenu(anchor) {
    const l = all();
    showMenu(anchor, '<button data-a="new">New project</button><button data-a="dup">Duplicate this one</button><button data-a="exp">Export as a file</button><button data-a="imp">Import a file…</button>' +
      (l.length > 1 ? '<hr>' + l.filter((x) => x.id !== P.id).map((x) => '<button data-o="' + esc(x.id) + '">' + esc(x.name) + '<small>' + x.scenes.length + ' scenes · ' + new Date(x.edited).toLocaleDateString() + '</small></button>').join('') : '') +
      '<hr><button data-a="del" style="color:var(--rec)">Delete this project…</button>', (m) => {
      m.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        menu.hidden = true; keep(); save(true);
        const a = b.dataset.a;
        if (b.dataset.o) open(b.dataset.o);
        else if (a === 'new') { const p = fresh(); putAll([p].concat(all())); open(p.id); }
        else if (a === 'dup') { const p = clone(P); p.id = uid(); p.name = P.name + ' copy'; putAll([p].concat(all())); open(p.id); }
        else if (a === 'exp') { const u = URL.createObjectURL(new Blob([JSON.stringify({ format: 'confluence-project', version: 1, project: P }, null, 1)], { type: 'application/json' })); const x = D.createElement('a'); x.href = u; x.download = P.name.replace(/[^\w\- ]+/g, '') + '.project.json'; x.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
        else if (a === 'imp') { const i = D.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.style.display = 'none'; D.body.appendChild(i);
          i.addEventListener('change', () => { const f = i.files[0]; i.remove(); if (!f) return; f.text().then((t) => { const j = JSON.parse(t), p = j.project || j; if (!p || !Array.isArray(p.scenes)) throw new Error('no'); p.id = uid(); putAll([p].concat(all())); open(p.id); say('Imported “' + p.name + '”'); }).catch(() => say('That file is not a project.')); });
          i.click(); }
        else if (a === 'del') { if (confirm('Delete “' + P.name + '”? This cannot be undone.')) { putAll(all().filter((x) => x.id !== P.id)); open(null); } }
      }));
    });
  }
  addEventListener('keydown', (e) => {
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); setPlay(!playing); }
  });

  window.__project = { get: () => P, pos: () => pos, playing: () => playing, slots, shown: () => shown, setPlay, showAt, select };   // for tests
  fetch('../experiments.json').then((r) => r.json()).then((l) => { EXP = l; }).catch(() => {}).then(() => {
    open(new URLSearchParams(location.search).get('p'));
    requestAnimationFrame(loop);
  });
})();
