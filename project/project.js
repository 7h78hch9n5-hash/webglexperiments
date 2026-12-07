/* Project: a timeline of scenes. Each scene is one experiment with all its settings (knobs, LFOs, the glitch and
   tracker layers), a length in bars and a way in: Cut, Glitch cut (the project's glitch look for a few beats) or
   Morph (the knobs glide; same experiment only). A scene can strobe with another scene at a steady rate.
   The experiments run inside the page as they are (iframes with ?project: their own stored settings, no gallery links).
   One running copy per experiment: kept alive while it is showing, coming up within WARM seconds, or in a strobe, so a
   cut only brings it to the front (nothing loads, nothing restarts). Two scenes of the same experiment share its copy:
   a cut swaps the settings.
   Projects are kept in this browser (localStorage 'cfx-projects'), with Export / Import as a file.
   Time is counted in beats at the project's tempo; 4 beats to the bar. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), D = document;
  const KEY = 'cfx-projects', RKEY = 'cfx-glitch-recipes', WARM = 6;
  const ICON = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5v14l12-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>',
    start: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2v14H6zM19 5v14L9 12z"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 6l-6 6 6 6"/></svg>',
    right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 6l6 6-6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10l5 5 5-5"/></svg>',
    up: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 14l5-5 5 5"/></svg>',
  };
  const TR = [['cut', 'Cut'], ['glitch', 'Glitch cut'], ['morph', 'Morph'], ['strobe', 'Strobe']];
  const RATES = [[1 / 32, '1/32'], [1 / 16, '1/16'], [1 / 8, '1/8'], [0.25, '¼'], [0.5, '½'], [1, 'Beat']];   // a strobe's flips, in beats
  const uid = () => Math.random().toString(36).slice(2, 9);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  let toastT = 0;
  function say(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 2600); }

  /* ------------------------------------------------ projects in this browser */
  const all = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  const putAll = (l) => { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch (e) { say('This browser could not keep the project. Export it as a file.'); } };
  const fresh = (name) => ({ id: uid(), name: name || 'Untitled project', tempo: 120, scenes: [], gl: null, made: Date.now(), edited: Date.now() });
  const recipes = () => { try { const r = JSON.parse(localStorage.getItem(RKEY) || '[]'); return Array.isArray(r) ? r.filter((x) => x && x.name && x.v) : []; } catch (e) { return []; } };
  let P = null, saveT = 0;
  function save(now) {
    clearTimeout(saveT);
    const go = () => { P.edited = Date.now(); const l = all().filter((x) => x.id !== P.id); l.unshift(P); putAll(l); };
    if (now) go(); else saveT = setTimeout(go, 400);
  }
  function go(id) { save(true); location.href = id ? '?p=' + id : '?new'; }   // another project: the page reloads (its song comes with it)
  function open(id) {
    const l = all(); P = l.find((x) => x.id === id) || l[0] || fresh();
    P.scenes.forEach((s) => {
      s.bars = s.bars || 8; s.trb = s.trb == null ? 2 : s.trb;
      if (!TR.some((t) => t[0] === s.tr)) s.tr = 'cut';                    // Fade is gone: a cut
      s.rate = Math.min(1, s.rate || 0.25); delete s.alt;                   // strobe is a way in now, not the whole block
      s.bars = Math.max(1 / 16, Math.round(s.bars * 16) / 16);
    });
    if (P.gl === undefined) P.gl = null;
    if (P.fx === undefined) P.fx = null;
    history.replaceState(null, '', '?p=' + P.id);
    D.title = P.name + ' · Project';
    sel = P.scenes.length ? 0 : -1; pos = 0; playing = false;
    INST.forEach((x) => kill(x)); INST.clear(); front(null); setUI(null); shown = null;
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
  const byId = (id) => P.scenes.find((s) => s.id === id) || null;
  const fmtPos = (b) => { const bar = Math.floor(b / 4) + 1, bt = Math.floor(b % 4) + 1, s = b * spb(); return bar + '.' + bt + '  ' + Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
  const trOf = (i) => { const s = P.scenes[i]; if (!s || i === 0) return 'cut'; return s.tr === 'morph' && P.scenes[i - 1].slug !== s.slug ? 'cut' : s.tr; };   // morph needs the same experiment
  // which scene shows at beat b: the block's own, or its strobe partner on the odd steps (after its way in)
  function sceneShownAt(b) {                     // a strobe's way in flips between the scene before and this one, ending on this one
    const i = sceneAt(b), s = P.scenes[i]; if (!s) return null;
    if (trOf(i) !== 'strobe' || i < 1) return s;
    const into = b - startOf(i); if (into >= (s.trb || 0)) return s;
    return Math.floor(into / (s.rate || 0.25)) % 2 ? P.scenes[i - 1] : s;
  }
  const strobing = (i) => trOf(i) === 'strobe' && i > 0;
  function fmtLen(bars) {                          // 2 bars · 2 bars 1 beat · 1½ beats
    const q = Math.round(bars * 16), B = Math.floor(q / 16), r = (q % 16) / 4, fr = (x) => { const w = Math.floor(x), f = x - w; return (w || f === 0 ? w : '') + (f === 0.25 ? '¼' : f === 0.5 ? '½' : f === 0.75 ? '¾' : ''); };
    return [B ? B + (B > 1 ? ' bars' : ' bar') : '', r ? fr(r) + (r > 1 ? ' beats' : ' beat') : ''].filter(Boolean).join(' ');
  }

  /* ------------------------------------------------ running copies: one per experiment */
  const INST = new Map();                        // slug -> { fr, slug, ready, scene, want, used }
  let FRONT = null, UI = null;                   // FRONT: the copy whose picture shows; UI: the copy in front, for its panel (the block's own scene)
  let RND = null;                                // a render under way: { w, h, fps, seed }; copies are then driven (?render=drive)
  const panelOf = (x) => { try { const C = x.fr.contentWindow.Confluence; return C && C.render && C.render.panel; } catch (e) { return null; } };
  const recOf = (x) => { try { return x.fr.contentWindow.Confluence.render.rec || null; } catch (e) { return null; } };
  function qset(x, p, k, v) { p.set(k, v); const r = recOf(x); if (r && r.on) r.quiet(k, v); }   // the project's own change: never recorded as a person's
  function qlfo(x) { const r = recOf(x); if (r && r.on) r.quiet(null); }
  const glitchOf = (x) => { try { return x.fr.contentWindow.Confluence.glitch || null; } catch (e) { return null; } };
  function inst(slug) {
    let x = INST.get(slug); if (x) return x;
    const fr = D.createElement('iframe'); fr.setAttribute('allow', 'autoplay; fullscreen'); fr.style.opacity = 0; $('stage').appendChild(fr);
    x = { fr, slug, ready: false, scene: null, want: null, used: performance.now() };
    INST.set(slug, x);
    fr.src = '../experiments/' + slug + '/?project' + (RND ? '&render=drive&w=' + RND.w + '&h=' + RND.h + '&look=same&seed=' + (RND.seed + INST.size) : '');
    const t0 = performance.now();
    const wait = () => {
      if (INST.get(slug) !== x) return;
      const p = panelOf(x);
      if (p && p.values) { x.ready = true; if (p.reset) p.reset(); x.def = clone(p.snapshot()); if (!RND) { try { x.fr.contentWindow.Confluence.render.sim(playing); } catch (e) {} muteCopy(x); } if (x.want) { const w = x.want; x.want = null; apply(x, w); } drawTop(); return; }
      if (performance.now() - t0 < 30000) setTimeout(wait, 60);
    };
    fr.onload = () => setTimeout(wait, 30);
    drawTop();
    return x;
  }
  function kill(x) { x.fr.src = 'about:blank'; x.fr.remove(); if (FRONT === x) FRONT = null; if (UI === x) UI = null; INST.delete(x.slug); }
  // a scene's settings into its experiment's copy (values that differ, its LFOs, the project's tempo)
  /* the project's effects: a glitch recipe (its Layers, Rhythm, Grid and effect settings) laid over every scene that doesn't keep its own.
     Changing those settings in any such scene changes the project's effects. */
  const fxOn = (sc) => !!(P.fx && P.fx.v && sc && !sc.ownFx);
  function valsOf(sc, x) {
    const v = Object.assign({}, (sc.state && sc.state.values) || {});
    if (fxOn(sc)) Object.assign(v, P.fx.v);
    else if (P.fx && P.fx.v && x && x.def) Object.keys(P.fx.v).forEach((k) => { if (!(k in v) && k in x.def) v[k] = x.def[k]; });   // keeps its own: the experiment's defaults where it has none
    return v;
  }
  function apply(x, sc) {
    if (!x.ready) { x.want = sc; return; }
    const p = panelOf(x); if (!p) return;
    x.scene = sc.id;
    const st = sc.state;
    if (!st && p.reset) p.reset();                       // a new scene starts from the experiment's own defaults
    const v = valsOf(sc, x);
    Object.keys(v).forEach((k) => { if (k in p.values && p.values[k] !== v[k]) qset(x, p, k, v[k]); });
    if (st) {
      const want = st.lfos || {}, have = p.lfos() || {};
      Object.keys(have).forEach((k) => { if (!(k in want)) p.clearLfo(k); });
      Object.keys(want).forEach((k) => { if (JSON.stringify(have[k]) !== JSON.stringify(want[k])) p.setLfo(k, want[k]); });
      qlfo(x);
    }
    if ('__tempo' in p.values && +p.values.__tempo !== +P.tempo) qset(x, p, '__tempo', +P.tempo);
  }
  function reapply() { INST.forEach((x) => { x.scene = null; }); if (!playing) showAt(pos); }
  function capture(x) { const p = panelOf(x); if (!p) return null; const v = clone(p.snapshot()); delete v.__tempo; return { values: v, lfos: clone(p.lfos() || {}) }; }
  function front(x) { FRONT = x; }               // the picture comes from this copy (drawn by the compositor)
  function setUI(x) {                            // this copy's iframe in front: its panel, and its pointer
    if (UI === x) return; UI = x;
    INST.forEach((y) => { const on = y === x; y.fr.style.opacity = on ? 1 : 0; y.fr.style.zIndex = on ? 1 : 0; y.fr.classList.toggle('on', on); });
  }
  // get a scene ready (loaded, its settings in) without showing it; true once it could be shown right now
  function ready(sc) {
    const x = inst(sc.slug); x.used = performance.now();
    if (!x.ready) { x.want = sc; return false; }
    if (x.scene !== sc.id && x !== FRONT) apply(x, sc);     // a hidden copy takes its next settings early, so it is warm
    return true;
  }
  // show a scene now (a cut). Its copy keeps running; if it isn't loaded yet, the old picture stays until it is
  let shown = null, pend = null;
  function cut(sc) {
    const x = inst(sc.slug); x.used = performance.now();
    shown = sc;
    if (!x.ready) { x.want = sc; pend = sc; return false; }
    pend = null;
    if (x.scene !== sc.id) apply(x, sc);
    if (FRONT !== x) front(x);
    return true;
  }
  // copies nobody needs soon are closed (after a grace, so going back and forth doesn't reload them)
  function tidy(keep) {
    const now = performance.now();
    INST.forEach((x) => { if (!keep.has(x.slug) && x !== FRONT && x !== UI && now - x.used > 4000) { kill(x); drawTop(); } });
  }
  function needed() {
    const keep = new Set(); if (!P.scenes.length) return keep;
    const add = (s) => { if (s && !keep.has(s.slug)) { keep.add(s.slug); ready(s); } };   // the first scene that needs a copy gets its settings in early
    const i = sceneAt(pos), s = P.scenes[i];
    add(s); if (strobing(i) && pos - startOf(i) < (s.trb || 0)) add(P.scenes[i - 1]);
    if (playing || RND) for (let j = i + 1; j < P.scenes.length && (startOf(j) - pos) * spb() <= WARM; j++) add(P.scenes[j]);
    return keep;
  }

  /* ------------------------------------------------ playing */
  let pos = 0, playing = false, sel = -1, lastT = 0, blockI = -1;
  function showAt(b) {
    pos = Math.max(0, Math.min(b, Math.max(0, total() - 1e-6)));
    endMorph(); endGlitch();
    $('empty').hidden = P.scenes.length > 0;
    if (!P.scenes.length) { INST.forEach((x) => kill(x)); front(null); setUI(null); shown = null; drawHead(); drawTop(); return; }
    blockI = sceneAt(pos);
    cut(P.scenes[blockI]);          // stopped: always the block's own scene, so what you change is kept into it
    drawHead();
  }
  // a block starts while playing
  function enter(i) {
    const sc = P.scenes[i], tr = trOf(i), len = (sc.trb || 0), into = pos - startOf(i);
    recStop(); endMorph(); endGlitch();
    blockI = i;
    const x = INST.get(sc.slug);
    if (tr === 'morph' && x && x === FRONT && x.ready && len > 0 && into < 0.25) startMorph(x, sc, len), shown = sc;
    else { cut(sc); if (tr === 'glitch' && len > into + 0.05) startGlitch(sc, len - into); }
    if (into > 0.25) { chase(i, into); laneFrom = into; } else laneFrom = -1e-9;   // started mid-block: the lanes as they stand, no burst of old events
    recStart(i);
  }
  // glitch cut: the project's glitch look (a recipe) on the incoming copy for a few beats, then its own glitch again
  let GL = null;
  function startGlitch(sc, beats) {
    GL = { slug: sc.slug, end: pos + beats, saved: null, held: false, applied: false };
    stepGlitch();
  }
  function stepGlitch() {
    if (!GL) return;
    const x = INST.get(GL.slug); if (!x || !x.ready || x !== FRONT) { if (pos >= GL.end) GL = null; return; }
    const p = panelOf(x), g = glitchOf(x);
    if (!GL.applied) {
      GL.applied = true;
      if (P.gl && P.gl.v) { GL.saved = {}; Object.keys(P.gl.v).forEach((k) => { if (k in p.values) { GL.saved[k] = p.values[k]; if (p.values[k] !== P.gl.v[k]) qset(x, p, k, P.gl.v[k]); } }); }
      if (g && g.hold) { g.hold(true); GL.held = true; }
    }
    if (pos >= GL.end) endGlitch();
  }
  function endGlitch() {
    if (!GL) return;
    const x = INST.get(GL.slug), p = x && panelOf(x), g = x && glitchOf(x);
    if (GL.held && g && g.hold) g.hold(false);
    if (GL.saved && p) Object.keys(GL.saved).forEach((k) => { if (p.values[k] !== GL.saved[k]) qset(x, p, k, GL.saved[k]); });
    GL = null;
  }
  // morph: numbers glide (knobs only), colours mix, the rest switches half-way
  let M = null;
  function startMorph(x, sc, beats) {
    const p = panelOf(x), to = valsOf(sc, x);
    const doc = x.fr.contentDocument, knob = (k) => { try { return !!doc.querySelector('.ctl-krow[data-k="' + CSS.escape(k) + '"]'); } catch (e) { return false; } };
    M = { x, p, sc, t0: pos, len: beats, from: {}, to: {}, knob: {} };
    Object.keys(to).filter((k) => k in p.values && k !== '__tempo' && p.values[k] !== to[k]).forEach((k) => { M.from[k] = p.values[k]; M.to[k] = to[k]; M.knob[k] = typeof to[k] === 'number' && typeof p.values[k] === 'number' && knob(k); });
    const want = (sc.state && sc.state.lfos) || {}, have = p.lfos() || {};   // LFOs change at once
    Object.keys(have).forEach((k) => { if (!(k in want)) p.clearLfo(k); });
    Object.keys(want).forEach((k) => { if (JSON.stringify(have[k]) !== JSON.stringify(want[k])) p.setLfo(k, want[k]); });
    qlfo(x);
    x.scene = sc.id;
  }
  const HEX = /^#[0-9a-f]{6}$/i;
  const mixHex = (a, b, t) => { const q = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), u = q(a), v = q(b); return '#' + u.map((c, i) => Math.round(c + (v[i] - c) * t).toString(16).padStart(2, '0')).join(''); };
  function stepMorph() {
    if (!M) return;
    const u = Math.min(1, Math.max(0, (pos - M.t0) / M.len)), e = u * u * (3 - 2 * u);
    Object.keys(M.to).forEach((k) => {
      const a = M.from[k], b = M.to[k];
      const v = M.knob[k] ? a + (b - a) * e : (typeof a === 'string' && HEX.test(a) && HEX.test(b)) ? (u >= 1 ? b : mixHex(a, b, e)) : (e >= 0.5 ? b : a);
      if (M.p.values[k] !== v) qset(M.x, M.p, k, v);
    });
    if (u >= 1) M = null;
  }
  function endMorph() { if (M) { M.len = 1e-9; stepMorph(); } M = null; }
  // the timeline at beat b while playing (live, or a render's frame)
  function advance(b) {
    pos = b;
    const i = sceneAt(pos);
    if (i !== blockI) enter(i);
    else if (!M) { const s = sceneShownAt(pos); if (s && s !== shown) cut(s); }   // strobe steps
    if (pend) cut(pend);
    stepMorph(); stepGlitch();
    recTick();
    const off = pos - startOf(i); lanes(i, laneFrom, off); laneFrom = off;
  }

  /* ------------------------------------------------ recording: what you do while it plays, into the block's lanes
     Each block's scene keeps its lanes: [beat in the block, type, ...] (the events a take records: 'v' a value, 'l' the
     LFOs, 'a' an action or pad, 'p' the pointer, 'k' a key). Recording again replaces, in the stretch recorded, only the
     controls touched this time (each value, each action, the pointer, keys); the rest stays. LFOs keep running on top. */
  let ARM = false, REC = null, laneFrom = -1e-9;
  const own = (e) => !(e[1] === 'a' && /^(gl:|cfx-snd)/.test(String(e[2])));   // the page's own cuts and sound marks: it makes those again itself
  const chanOf = (e) => (e[1] === 'v' ? 'v:' + e[2] : e[1] === 'a' ? 'a:' + String(e[2]).split(':')[0] : e[1]);
  function recStart(i) {
    if (!ARM || !playing || RND) return;
    const sc = P.scenes[i]; REC = { sc, b0: startOf(i), r0: pos - startOf(i), x: null, seen: 0, touched: new Set() };
    recTick();
  }
  function recTick() {
    if (!REC) return;
    if (!REC.x) { const x = INST.get(REC.sc.slug), r = x && x.ready && recOf(x); if (r && r.start()) { REC.x = x; REC.r0 = pos - REC.b0; } return; }
    const r = recOf(REC.x), ev = r ? r.events : [];
    for (; REC.seen < ev.length; REC.seen++) if (own(ev[REC.seen])) REC.touched.add(chanOf(ev[REC.seen]));
  }
  function recStop() {
    if (!REC) return; const R0 = REC; REC = null;
    if (!R0.x) return;
    const r = recOf(R0.x), ev = (r ? r.stop() : []).filter(own);
    if (!ev.length) return;
    const sc = R0.sc, a = R0.r0, b = Math.min(sc.bars * 4, Math.max(a, pos - R0.b0)), sp = spb();
    const neu = ev.map((e) => [+Math.min(b, a + e[0] / sp).toFixed(4)].concat(e.slice(1)));
    const touched = new Set(neu.map(chanOf));
    sc.lanes = (sc.lanes || []).filter((L) => !(touched.has(chanOf(L)) && L[0] >= a && L[0] <= b)).concat(neu).sort((p, q) => p[0] - q[0]);
    save(); drawBlocks(); drawInsp();
  }
  function playEvent(x, p, r, L) {
    const e = [0].concat(L.slice(1));
    if (L[1] === 'v') { if (L[2] in p.values && p.values[L[2]] !== L[3]) qset(x, p, L[2], L[3]); }
    else { r.play(e); if (L[1] === 'l') qlfo(x); }
  }
  function lanes(i, from, to) {                  // the block's recorded events with from < beat <= to
    const sc = P.scenes[i]; if (!sc || !sc.lanes || !sc.lanes.length || to <= from) return;
    const x = INST.get(sc.slug), p = x && x.ready && panelOf(x), r = p && recOf(x); if (!r) return;
    for (const L of sc.lanes) {
      if (L[0] <= from) continue; if (L[0] > to) break;
      if (REC && REC.x === x && REC.touched.has(chanOf(L))) continue;   // being recorded over right now: yours wins
      playEvent(x, p, r, L);
    }
  }
  function chase(i, to) {                        // values and LFOs as the lanes have them at beat `to`
    const sc = P.scenes[i]; if (!sc || !sc.lanes || !sc.lanes.length) return;
    const x = INST.get(sc.slug), p = x && x.ready && panelOf(x), r = p && recOf(x); if (!r) return;
    const last = {};
    sc.lanes.forEach((L) => { if (L[0] <= to && (L[1] === 'v' || L[1] === 'l')) last[chanOf(L)] = L; });
    Object.values(last).forEach((L) => playEvent(x, p, r, L));
  }
  function tempoFollow() {                        // the tempo on the floating bar (the copy in front) is the project's
    const p = UI && UI.ready && panelOf(UI), t = p && +p.values.__tempo;
    if (!t || t === +P.tempo) return;
    P.tempo = t; INST.forEach((x) => { const q = panelOf(x); if (q && x !== UI && '__tempo' in q.values) qset(x, q, '__tempo', t); }); save(); drawAll(true);
  }
  function uiFollow() {                          // the panel in front is the block's own scene's, even while a strobe or a glitch cut shows another
    const b = P.scenes[blockI], x = b && INST.get(b.slug);
    if (x && x.ready) setUI(x); else if (!UI && FRONT) setUI(FRONT);
  }
  function loop(t) {
    const dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 0; lastT = t;
    if (P && P.scenes.length && !RND) {
      if (playing) {
        if (pos + dt / spb() >= total()) { setPlay(false); showAt(0); }
        else advance(pos + dt / spb());
        drawHead();
      } else if (pend) cut(pend);
      uiFollow(); tempoFollow();
      tidy(needed());
      placePic();
    }
    if (P && !RND) { placeLeft(); songFollow(); }
    requestAnimationFrame(loop);
  }

  /* ------------------------------------------------ the picture: drawn here from the copy that shows (its canvases, in order) */
  const VS = '#version 300 es\nuniform vec4 uF;\nout vec2 v;\nvoid main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); v=uF.xy+p*uF.zw; gl_Position=vec4(p*2.-1.,0.,1.); }';
  const FS = '#version 300 es\nprecision highp float;\nuniform sampler2D t;\nin vec2 v;\nout vec4 o;\nvoid main(){ o=texture(t,v); }';
  function Comp(cv) {
    const gl = cv.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false });
    const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    const uF = gl.getUniformLocation(pr, 'uF'), vao = gl.createVertexArray(), texs = [];
    const tex = (i) => { if (texs[i]) return texs[i]; const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((k) => gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR));
      [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((k) => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)); return (texs[i] = t); };
    return {
      cv, gl,
      draw(layers, w, h) {                       // each canvas filling w × h (cut to fit, never stretched), the next over it
        if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
        gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(pr); gl.bindVertexArray(vao); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        layers.forEach((L, i) => {
          if (!L.width || !L.height) return;
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex(i));
          try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, L); } catch (e) { return; }
          const la = L.width / L.height, oa = w / h;
          let sx = 1, sy = 1; if (la > oa) sx = oa / la; else sy = la / oa;
          gl.uniform4f(uF, (1 - sx) / 2, (1 - sy) / 2, sx, sy);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        });
        gl.disable(gl.BLEND);
      },
    };
  }
  const layersOf = (x) => { try { return x.fr.contentWindow.Confluence.render.layers(); } catch (e) { return []; } };
  /* The picture of another copy is drawn inside the panel copy's page: over its own picture, under its bar, pads and
     macros (z-index 8; the kit's UI is 9 and up), the same size and place as its picture. */
  function picOf(x) {
    if (x.pic && x.pic.cv.isConnected) return x.pic;
    try {
      const d = x.fr.contentDocument, cv = d.createElement('canvas');
      cv.className = 'cfx-ui'; cv.__gx = true; cv.__tk = true; cv.setAttribute('aria-hidden', 'true');
      cv.style.cssText = 'position:fixed;z-index:8;pointer-events:none;display:none';
      d.body.appendChild(cv); x.pic = { cv, comp: Comp(cv) };
    } catch (e) { console.error(e); x.pic = null; }
    return x.pic;
  }
  function placePic() {
    INST.forEach((y) => { if (y !== UI && y.pic) y.pic.cv.style.display = 'none'; });
    if (!UI || !UI.ready) return;
    const on = !!FRONT && FRONT !== UI && FRONT.ready;
    const pc = on ? picOf(UI) : UI.pic; if (!pc) return;
    pc.cv.style.display = on ? 'block' : 'none';
    if (!on) return;
    try {
      const w = UI.fr.contentWindow, sz = w.Confluence.render.size, iw = UI.fr.clientWidth, ih = UI.fr.clientHeight;
      const r = sz.on ? [sz.x, sz.y, sz.lw * sz.s, sz.lh * sz.s] : [0, 0, sz.dock && sz.dw > 0 ? sz.dw : iw, ih];
      Object.assign(pc.cv.style, { left: r[0] + 'px', top: r[1] + 'px', width: r[2] + 'px', height: r[3] + 'px' });
      pc.px = [Math.max(2, Math.round(r[2] * devicePixelRatio)), Math.max(2, Math.round(r[3] * devicePixelRatio))];
    } catch (e) {}
  }
  // each copy tells us when it has drawn a frame; when it is the one that shows (and not the panel copy itself), it is drawn now
  window.__cfxFrame = (win) => {
    if (RND || !FRONT || !UI || FRONT === UI || !UI.pic || !UI.pic.px) return;
    let w2 = null; try { w2 = FRONT.fr.contentWindow; } catch (e) {}
    if (win !== w2) return;
    UI.pic.comp.draw(layersOf(FRONT), UI.pic.px[0], UI.pic.px[1]);
  };

  function setPlay(on) {
    if (on && !P.scenes.length) return;
    if (on) { keep(); if (pos >= total() - 1e-3) showAt(0); blockI = -1; }
    if (!on) recStop();
    playing = on;
    if (!on) showAt(pos);
    simAll(); drawTop();
  }

  /* ------------------------------------------------ editing: while stopped, what you change in the page goes into its scene */
  function keep() {
    if (RND || playing || M || GL || !FRONT || !FRONT.ready) return;
    const sc = byId(FRONT.scene); if (!sc || sc.slug !== FRONT.slug) return;
    const st = capture(FRONT); if (!st) return;
    if (fxOn(sc)) {                              // the project's effects: what you change there goes to the project, the scene keeps its own
      let ch = false; const own = (sc.state && sc.state.values) || {};
      Object.keys(P.fx.v).forEach((k) => { if (!(k in st.values)) return; if (st.values[k] !== P.fx.v[k]) { P.fx.v[k] = st.values[k]; ch = true; } if (k in own) st.values[k] = own[k]; else delete st.values[k]; });
      if (ch) save();
    }
    if (JSON.stringify(st) !== JSON.stringify(sc.state)) { sc.state = st; save(); }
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
      let strobe = '';
      if (tr === 'strobe' && i > 0) {               // the strobe: its flips as a stripe along the way in
        const step = Math.max(2, (s.rate || 0.25) * ppb), n = Math.min(400, Math.floor(tw / step));
        for (let k = 1; k < n; k += 2) strobe += '<i style="position:absolute;bottom:0;height:5px;background:var(--accent);opacity:.55;left:' + (k * step) + 'px;width:' + Math.max(1, step - 1) + 'px"></i>';
      }
      let marks = '';
      if (s.lanes && s.lanes.length) {             // recorded events: a tick per moment (thinned to a pixel)
        const seen = new Set();
        s.lanes.forEach((L) => { const px = Math.round(L[0] * ppb); if (!seen.has(px)) { seen.add(px); marks += '<i style="position:absolute;top:0;height:6px;background:var(--rec);opacity:.9;left:' + px + 'px;width:1px"></i>'; } });
      }
      b.innerHTML = marks + (i > 0 && tr !== 'cut' ? '<div class="t ' + tr + '" style="width:' + tw + 'px" title="Drag: how long the ' + ({ glitch: 'glitch', morph: 'morph', strobe: 'strobe' })[tr] + ' lasts"></div>' : '') + strobe +
        '<div class="tx" style="left:' + (Math.max(8, tw + 6)) + 'px"><b>' + esc(s.name) + '</b><small>' + esc(expTitle(s.slug)) + ' · ' + fmtLen(s.bars) + '</small>' +
        (i > 0 ? '<br><em>' + TR.find((t) => t[0] === tr)[1] + (tr === 'cut' ? '' : ' ' + fmtLen(s.trb / 4) + (tr === 'strobe' ? ' · every ' + (RATES.find((r) => r[0] === s.rate) || [0, ''])[1] : '')) + '</em>' : '') + '</div><div class="r" title="Drag: length"></div>';
      b.addEventListener('pointerdown', (e) => blockDown(e, i));
      b.addEventListener('dblclick', () => { const n = prompt('Scene name', s.name); if (n && n.trim()) { s.name = n.trim().slice(0, 40); save(); drawAll(); } });
      el.appendChild(b);
    });
  }
  function drawHead() { $('head').style.left = (pos * ppb) + 'px'; const p = $('posv'); if (p) p.textContent = fmtPos(pos); }
  function blockDown(e, i) {
    e.preventDefault(); e.stopPropagation();
    const s = P.scenes[i], x0 = e.clientX, bars0 = s.bars, trb0 = s.trb, what = e.target.classList.contains('r') ? 'len' : e.target.classList.contains('t') ? 'tr' : 'pick';
    if (what === 'pick') { select(i); return; }
    if (sel !== i) select(i, true);
    const tgt = e.target; tgt.classList.add('drag');
    const mv = (ev) => {
      const d = (ev.clientX - x0) / ppb;
      const q = ev.shiftKey ? 4 : 1;                // beats (Shift: quarter beats)
      if (what === 'len') { s.bars = Math.max(1 / 16, Math.round((bars0 * 4 + d) * q) / q / 4); s.trb = Math.min(s.trb, s.bars * 4); }
      else s.trb = Math.max(0.25, Math.min(s.bars * 4, Math.round((trb0 + d) * q) / q));
      drawAll(true);
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); tgt.classList.remove('drag'); save(); drawAll(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }
  function select(i, keepPos) {
    keep();
    sel = i; if (!keepPos || playing) { if (playing) { playing = false; } showAt(startOf(i)); }
    drawAll();
  }
  function seekTo(e) {
    const r = $('lane').getBoundingClientRect(), b = Math.max(0, (e.clientX - r.left) / ppb);
    keep();
    if (playing) { recStop(); pos = Math.min(b, total() - 1e-6); endMorph(); endGlitch(); blockI = -1; advance(pos); drawHead(); }
    else { showAt(b); sel = sceneAt(pos); drawAll(); }
  }
  $('ruler').addEventListener('pointerdown', seekTo);
  $('blocks').addEventListener('pointerdown', (e) => { if (e.target === $('blocks')) seekTo(e); });

  /* ------------------------------------------------ the bars above it */
  function btn(html, title, fn, cls) { const b = D.createElement('button'); b.className = 'btn' + (cls ? ' ' + cls : ''); b.innerHTML = html; if (title) { b.title = title; b.setAttribute('aria-label', title); } b.addEventListener('click', fn); return b; }
  const sep = () => { const s = D.createElement('span'); s.className = 'sep'; return s; };
  const lab = (t) => { const s = D.createElement('span'); s.className = 'lab'; s.textContent = t; return s; };
  function num(v, min, max, fn, title, step) {
    const st = step || 1, n = D.createElement('input'); n.type = 'number'; n.className = 'num'; n.value = v; n.min = min; n.max = max; n.step = st; if (title) n.title = title;
    n.addEventListener('change', () => { const x = Math.max(min, Math.min(max, Math.round((+n.value || 0) / st) * st)); n.value = x; fn(x); });
    n.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') n.blur(); });
    return n;
  }
  function seg(opts, cur, fn, dis) {
    const g = D.createElement('span'); g.className = 'seg';
    opts.forEach(([k, t]) => { const b = D.createElement('button'); b.textContent = t; b.setAttribute('aria-pressed', String(cur === k)); const d = dis && dis(k); if (d) { b.disabled = true; b.title = d; } b.addEventListener('click', () => fn(k)); g.appendChild(b); });
    return g;
  }
  function pick(opts, cur, fn, label) {            // a choice as the kit draws one: the value, and a list of dots to pick from
    const b = D.createElement('button'); b.className = 'pk'; b.setAttribute('aria-label', label); b.setAttribute('aria-haspopup', 'menu');
    b.innerHTML = '<span>' + esc((opts.find((o) => o[0] === cur) || opts[0] || ['', ''])[1]) + '</span>' + ICON.down;
    b.addEventListener('click', () => showMenu(b, opts.map(([k, t]) => '<button class="dot' + (k === cur ? ' on' : '') + '" data-k="' + esc(k) + '">' + esc(t) + '</button>').join(''), (m) => {
      m.querySelectorAll('button').forEach((x) => x.addEventListener('click', () => { menu.hidden = true; fn(x.dataset.k); }));
    }));
    return b;
  }
  function drawTop() {                             // the timeline's bar: play, where, what runs, + Scene, fold. The project's own things are in the left panel
    const top = $('top'); if (!P) return; top.innerHTML = '';
    top.appendChild(btn(ICON.start, 'To the start', () => { keep(); if (playing) { recStop(); pos = 0; endMorph(); endGlitch(); blockI = -1; advance(0); } else { showAt(0); sel = P.scenes.length ? 0 : -1; drawAll(); } }, 'icon'));
    top.appendChild(btn(playing ? ICON.pause : ICON.play, playing ? 'Pause (Space)' : 'Play (Space)', () => setPlay(!playing), 'icon'));
    const pv = D.createElement('span'); pv.className = 'pos'; pv.id = 'posv'; pv.textContent = fmtPos(pos); top.appendChild(pv);
    if (ARM) { const rl = D.createElement('span'); rl.className = 'reclab'; rl.textContent = 'Recording'; rl.title = 'Record is on (the red dot on the floating bar): what you change while it plays goes into the scenes'; top.appendChild(rl); }
    const sp = D.createElement('span'); sp.className = 'sp'; top.appendChild(sp);
    const run = D.createElement('span'); run.className = 'lab'; const n = INST.size;
    run.textContent = n + ' running'; run.title = 'Experiments running right now (on screen, or hidden and ready for a cut or a strobe). Each one draws all the time.'; top.appendChild(run);
    top.appendChild(btn('+ Scene', 'Add a scene: pick an experiment', (e) => addMenu(e.currentTarget)));
    top.appendChild(btn(MINI ? ICON.up : ICON.down, MINI ? 'Show the timeline' : 'Minimise the timeline', () => setMini(!MINI), 'icon'));
    drawLeft();
  }

  /* ------------------------------------------------ the project's panel, on the left: the kit's own panel, mirrored (side: 'left').
     Project (name, projects, the look of glitch cuts, effects over every scene), Sound (the project's song: audio.js on this page;
     its hits reach every scene) and Render. */
  let LP = null, LPEL = null; const LV = {};
  const FOLDER = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>';
  const song = () => { const C = window.Confluence; return C && C.sound && C.sound.follow ? C.sound : null; };
  function leftPanel() {
    const C = window.Confluence; if (!C || !C.createPanel || LP) return;
    const box = (k) => ({ type: 'custom', build: (d) => { LV[k] = d; drawLeft(); } });
    LP = C.createPanel({
      title: 'Project', side: 'left', presets: false, lfo: false, storageKey: 'cfx-project-panel', start: 'open',
      railNames: { engine: 'Project' }, railIcons: { engine: FOLDER }, isPaused: () => !playing,
      tabs: [
        { id: 'project', name: 'Project', groups: [{ name: 'Project', open: true, rows: [box('proj')] }, { name: 'Projects', open: true, rows: [box('list')] }, { name: 'Look', open: true, rows: [box('look')] }] },
        { id: 'render', name: 'Render', groups: [{ name: 'Video', open: true, rows: [box('rend')] }] },
      ],
    });
    LPEL = D.querySelector('.ctl-panel.cfx-left');
    LPEL.querySelectorAll('.ctl-gname').forEach((n) => { if (/^(Scenes|Setlist)$/.test(n.textContent)) n.closest('.ctl-group').style.display = 'none'; });   // the experiment's own scenes: the timeline does that here
    LPEL.querySelectorAll('.ctl-kline').forEach((n) => { if (n.textContent === 'Keyboard' || n.textContent === 'Settings') { n.style.display = 'none'; if (n.nextElementSibling) n.nextElementSibling.style.display = 'none'; } });
    if (!localStorage.getItem('cfx-lp-seen')) { localStorage.setItem('cfx-lp-seen', '1'); LP.showTab('project'); }
    if (MUTED) { const g = song(); if (g) g.mute(true); }
    const tr = LP.trigger;                       // the song's hits reach every experiment
    LP.trigger = function (ev, sg) { const r = tr.apply(this, arguments); if (/^snd-/.test(ev)) INST.forEach((x) => { const p = x.ready && panelOf(x); if (p) { try { p.trigger(ev, sg); } catch (e) {} } }); return r; };
  }
  function leftW() {
    if (!LPEL || innerWidth < 820) return 0;
    const rail = LPEL.querySelector('.cs-rail');
    return (LP.isOpen() ? LPEL.offsetWidth : 0) + (rail && getComputedStyle(rail).position === 'absolute' ? rail.offsetWidth : 0);
  }
  let lpw = -1;
  function placeLeft() { const w = leftW(); if (w !== lpw) { lpw = w; D.documentElement.style.setProperty('--lp', w + 'px'); drawAll(true); } }
  function field(v, label, fn) {
    const i = D.createElement('input'); i.className = 'ctl-field'; i.value = v; i.setAttribute('aria-label', label); i.style.width = '100%';
    i.addEventListener('change', () => fn(i.value)); i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') i.blur(); });
    return i;
  }
  function kbtns(list) { const w = D.createElement('div'); w.className = 'ctl-btns'; list.forEach(([t, fn, tip]) => { const b = D.createElement('button'); b.type = 'button'; b.textContent = t; if (tip) b.title = tip; b.addEventListener('click', fn); w.appendChild(b); }); return w; }
  function dots(label, opts, cur, fn, tip) {        // the kit's choice: a name, then dots and words, the picked one lit
    const w = D.createElement('div'); w.className = 'ctl-kcell ctl-ksel ctl-kseg2 qs-many'; if (tip) w.title = tip;
    w.innerHTML = (label ? '<span class="ctl-klbl">' + esc(label) + '</span>' : '') + '<div class="ctl-segbox"><div class="ctl-seg" role="radiogroup">' +
      opts.map(([k, t]) => '<button type="button" role="radio" data-k="' + esc(k) + '" aria-checked="' + (String(k) === String(cur)) + '">' + esc(t) + '</button>').join('') + '</div></div>';
    w.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => fn(b.dataset.k)));
    return w;
  }
  function note(t) { const n = D.createElement('div'); n.className = 'ctl-note'; n.textContent = t; return n; }
  function drawLeft() {
    if (!P) return;
    if (LV.proj && !(D.activeElement && LV.proj.contains(D.activeElement))) {
      const d = LV.proj; d.innerHTML = '';
      d.appendChild(field(P.name, 'Project name', (v) => { P.name = v.trim().slice(0, 60) || 'Untitled project'; D.title = P.name + ' · Project'; save(); drawLeft(); }));
      const secs = total() * spb();
      d.appendChild(note(P.scenes.length + (P.scenes.length === 1 ? ' scene, ' : ' scenes, ') + Math.floor(secs / 60) + ':' + String(Math.round(secs % 60)).padStart(2, '0') + ' at ' + P.tempo + ' BPM'));
      d.appendChild(kbtns([['New', () => { const p = fresh(); putAll([p].concat(all())); go(p.id); }, 'A new, empty project'],
        ['Duplicate', () => { keep(); save(true); const p = clone(P); p.id = uid(); p.name = P.name + ' copy'; putAll([p].concat(all())); go(p.id); }, 'A copy of this project'],
        ['Export', () => projAct('exp'), 'Save this project as a file'], ['Import', () => projAct('imp'), 'Open a project file']]));
      const del = kbtns([['Delete project', () => { if (confirm('Delete “' + P.name + '”? This cannot be undone.')) { putAll(all().filter((x) => x.id !== P.id)); go((all()[0] || {}).id || ''); } }]]); d.appendChild(del);
    }
    if (LV.list) {
      const d = LV.list; d.innerHTML = ''; const l = all();
      d.appendChild(dots('', l.map((x) => [x.id, x.name]), P.id, (id) => { if (id !== P.id) go(id); }));
    }
    if (LV.look) {
      const d = LV.look; d.innerHTML = ''; const rs = recipes();
      const cur = P.gl ? P.gl.name : '', opts = [['', 'Every effect (pads)']].concat(rs.map((r) => [r.name, r.name]));
      if (cur && !rs.some((r) => r.name === cur)) opts.push([cur, cur + ' (kept)']);
      d.appendChild(dots('Glitch cuts', opts, cur, (v) => { const r = rs.find((x) => x.name === v); P.gl = v ? (r ? { name: r.name, v: clone(r.v) } : P.gl) : null; save(); drawLeft(); },
        'The look of every glitch cut: a glitch recipe (saved in an experiment\'s Layers tab), or every effect as the pads play them. The recipe is copied into the project.'));
      const fcur = P.fx ? P.fx.name : '', fopts = [['', 'Each scene\'s own']].concat(rs.map((r) => [r.name, r.name]));
      if (fcur && !rs.some((r) => r.name === fcur)) fopts.push([fcur, fcur + ' (kept)']);
      d.appendChild(dots('Effects', fopts, fcur, (v) => { keep(); const r = rs.find((x) => x.name === v); P.fx = v ? (r ? { name: r.name, v: clone(r.v) } : P.fx) : null; save(); reapply(); drawInsp(); drawLeft(); },
        'Effects over the whole project: a glitch recipe (its layers, rhythm and settings) laid over every scene, so the look carries across experiments. A scene can keep its own (in the scene bar). Changing those settings in a scene changes them for the project.'));
      if (!rs.length) d.appendChild(note('Save a recipe in an experiment\'s Layers tab (FX) to use it here.'));
    }
    if (LV.rend) {
      const d = LV.rend; d.innerHTML = '';
      const o = P.render = Object.assign({ res: 1080, aspect: '16:9', fps: 30, quality: 'good' }, P.render || {});
      const set = (k) => (v) => { o[k] = /^\d+$/.test(v) ? +v : v; save(); drawLeft(); };
      d.appendChild(dots('Size', RES, o.res, set('res'))); d.appendChild(dots('Aspect', ASP, o.aspect, set('aspect')));
      d.appendChild(dots('Frames', [[30, '30 fps'], [60, '60 fps']], o.fps, set('fps'))); d.appendChild(dots('Quality', [['good', 'Good'], ['high', 'High']], o.quality, set('quality')));
      const secs = total() * spb();
      d.appendChild(note('The whole timeline, ' + Math.floor(secs / 60) + ':' + String(Math.round(secs % 60)).padStart(2, '0') + '. Each experiment is drawn at the full size.'));
      d.appendChild(kbtns([['Render video', () => { if (!P.scenes.length) { say('Add a scene first.'); return; } renderProject(o).catch((e) => { console.error(e); endRender('The render stopped: ' + (e && e.message || e)); }); }]]));
    }
  }
  // the timeline folds down to its top bar
  let MINI = localStorage.getItem('cfx-tl-mini') === '1';
  function setMini(on) { MINI = on; try { localStorage.setItem('cfx-tl-mini', on ? '1' : '0'); } catch (e) {} D.body.classList.toggle('mini', on); drawAll(); dispatchEvent(new Event('resize')); }
  D.body.classList.toggle('mini', MINI);
  // the project's controls on the floating bar of the experiment in front: Pause plays the project, Record arms recording, Mute
  let MUTED = false;
  function toggleRec() { ARM = !ARM; if (!ARM) recStop(); else if (playing && blockI >= 0) recStart(blockI); drawTop(); }
  function toggleMute() { MUTED = !MUTED; INST.forEach((x) => muteCopy(x)); const g = song(); if (g) g.mute(MUTED); }
  /* the project's song (left panel › Sound): it plays along with the timeline from its start, and its waveform lies under the scenes */
  let waveKey = '';
  function songFollow() {
    const g = song(), has = !!(g && g.has() && g.duration());
    D.body.classList.toggle('song', has);
    if (!g) return;
    g.follow(pos * spb(), playing);
    if (!has) return;
    const cv = $('wave'), lane = $('lane'), wv = g.wave(), d = g.duration();
    const w = Math.min(parseFloat(lane.style.width) || lane.offsetWidth, Math.ceil(d / spb() * ppb)), dpr = Math.min(2, devicePixelRatio || 1);
    const key = w + ':' + d + ':' + ppb + ':' + (wv ? wv.length : 0) + ':' + dpr + ':' + spb();
    if (key === waveKey) return; waveKey = key;
    cv.style.width = w + 'px'; cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.round(30 * dpr);
    const c = cv.getContext('2d'); c.clearRect(0, 0, cv.width, cv.height); if (!wv || !wv.length) return;
    c.fillStyle = 'rgba(255,255,255,.32)'; const H = cv.height, full = d / spb() * ppb * dpr;
    for (let x = 0; x < cv.width; x++) {
      const a = Math.floor(x / full * wv.length), b = Math.max(a + 1, Math.floor((x + 1) / full * wv.length)); let m = 0;
      for (let i = a; i < b && i < wv.length; i++) m = Math.max(m, Math.abs(wv[i]));
      const h = Math.max(1, m * H); c.fillRect(x, (H - h) / 2, 1, h);
    }
  }
  function muteCopy(x) { try { const w = x.fr.contentWindow; w.document.querySelectorAll('audio,video').forEach((m) => { m.muted = MUTED; }); if (w.Confluence && w.Confluence.render && w.Confluence.render.mute) w.Confluence.render.mute(MUTED); } catch (e) {} }
  function simAll() { if (RND) return; INST.forEach((x) => { if (!x.ready) return; try { x.fr.contentWindow.Confluence.render.sim(playing); } catch (e) {} }); }
  function drawInsp() {
    const el = $('insp'); el.innerHTML = '';
    const s = P.scenes[sel];
    if (!s) { el.appendChild(lab(P.scenes.length ? 'Pick a scene to change it' : 'No scenes yet')); return; }
    el.appendChild(lab('Scene'));
    const nm = D.createElement('input'); nm.className = 'name'; nm.style.width = '140px'; nm.value = s.name; nm.setAttribute('aria-label', 'Scene name');
    nm.addEventListener('change', () => { s.name = nm.value.trim().slice(0, 40) || s.name; save(); drawAll(); });
    nm.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') nm.blur(); });
    el.appendChild(nm);
    const ex = D.createElement('span'); ex.style.color = 'var(--ink2)'; ex.textContent = expTitle(s.slug); el.appendChild(ex);
    el.appendChild(sep());
    const setLen = (bars) => { s.bars = Math.max(1 / 16, bars); s.trb = Math.min(s.trb, s.bars * 4); save(); drawAll(); };
    const wb = Math.floor(s.bars + 1e-9), rb = Math.round((s.bars - wb) * 16) / 4;
    el.appendChild(lab('Length')); el.appendChild(num(wb, 0, 512, (v) => setLen(v + rb / 4), 'Bars'));
    el.appendChild(lab('bars')); el.appendChild(num(rb, 0, 3.75, (v) => setLen(wb + v / 4), 'Beats (quarter beats allowed)', 0.25)); el.appendChild(lab('beats'));
    if (sel > 0) {
      el.appendChild(sep()); el.appendChild(lab('In'));
      const same = P.scenes[sel - 1].slug === s.slug;
      el.appendChild(seg(TR, trOf(sel), (k) => { s.tr = k; if (k !== 'cut' && !s.trb) s.trb = 2; save(); drawAll(); }, (k) => (k === 'morph' && !same ? 'Morph needs the same experiment as the scene before' : '')));
      if (trOf(sel) !== 'cut') { el.appendChild(num(s.trb, 0.25, s.bars * 4, (v) => { s.trb = v; save(); drawAll(); }, 'How long it lasts, in beats', 0.25)); el.appendChild(lab('beats')); }
      if (trOf(sel) === 'strobe') { el.appendChild(lab('every')); el.appendChild(seg(RATES, s.rate, (k) => { s.rate = k; save(); drawAll(); })); el.lastChild.title = 'How fast it flips between the scene before and this one (parts of a beat)'; }
    }
    if (P.fx) {
      el.appendChild(sep()); el.appendChild(lab('Effects'));
      el.appendChild(seg([['proj', 'Project'], ['own', 'Own']], s.ownFx ? 'own' : 'proj', (k) => { keep(); s.ownFx = k === 'own' || undefined; save(); reapply(); drawInsp(); }));
      el.lastChild.title = 'Project: the project\'s effects (' + P.fx.name + '). Own: this scene\'s own glitch and layers.';
    }
    if (s.lanes && s.lanes.length) {
      el.appendChild(sep());
      const cr = btn('Clear recording', 'Forget everything recorded in this scene (' + s.lanes.length + ' events)', () => {
        if (!cr.classList.contains('arm')) { cr.classList.add('arm'); cr.textContent = 'Clear?'; setTimeout(() => { if (cr.isConnected) { cr.classList.remove('arm'); cr.textContent = 'Clear recording'; } }, 2500); return; }
        delete s.lanes; save(); drawAll();
      });
      el.appendChild(cr);
    }
    const sp = D.createElement('span'); sp.className = 'sp'; el.appendChild(sp);
    el.appendChild(btn(ICON.left, 'Move earlier', () => moveScene(-1), 'icon'));
    el.appendChild(btn(ICON.right, 'Move later', () => moveScene(1), 'icon'));
    el.appendChild(btn('Duplicate', 'A copy of this scene, after it', () => { keep(); const c = clone(s); c.id = uid(); c.name = s.name.replace(/( copy)?$/, ' copy'); c.tr = 'cut'; P.scenes.splice(sel + 1, 0, c); save(); select(sel + 1); }));
    const del = btn('Delete', 'Delete this scene', () => {
      if (!del.classList.contains('arm')) { del.classList.add('arm'); del.textContent = 'Delete?'; setTimeout(() => { if (del.isConnected) { del.classList.remove('arm'); del.textContent = 'Delete'; } }, 2500); return; }
      const gone = P.scenes.splice(sel, 1)[0]; void gone;
      sel = Math.min(sel, P.scenes.length - 1); save(); showAt(sel >= 0 ? startOf(sel) : 0); drawAll();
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
        const s = { id: uid(), name: expTitle(slug) + ' ' + n, slug, bars: 8, tr: 'cut', trb: 2, rate: 0.25, state: null };
        const at = sel >= 0 ? sel + 1 : P.scenes.length; P.scenes.splice(at, 0, s); save(); select(at);
        say('Change it in its panel: while stopped, what you change stays with the scene.');
      }));
    });
  }
  function projAct(a) {                             // New, Duplicate, Export, Import, Delete (left panel › Project)
    keep(); save(true);
    if (a === 'new') { const p = fresh(); putAll([p].concat(all())); go(p.id); }
        else if (a === 'dup') { const p = clone(P); p.id = uid(); p.name = P.name + ' copy'; putAll([p].concat(all())); go(p.id); }
        else if (a === 'exp') { const u = URL.createObjectURL(new Blob([JSON.stringify({ format: 'confluence-project', version: 1, project: P }, null, 1)], { type: 'application/json' })); const x = D.createElement('a'); x.href = u; x.download = P.name.replace(/[^\w\- ]+/g, '') + '.project.json'; x.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
        else if (a === 'imp') { const i = D.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.style.display = 'none'; D.body.appendChild(i);
          i.addEventListener('change', () => { const f = i.files[0]; i.remove(); if (!f) return; f.text().then((t) => { const j = JSON.parse(t), p = j.project || j; if (!p || !Array.isArray(p.scenes)) throw new Error('no'); p.id = uid(); putAll([p].concat(all())); go(p.id); }).catch(() => say('That file is not a project.')); });
          i.click(); }
        else if (a === 'del') { if (confirm('Delete “' + P.name + '”? This cannot be undone.')) { putAll(all().filter((x) => x.id !== P.id)); go((all()[0] || {}).id || ''); } }
  }
  addEventListener('keydown', (e) => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); setPlay(!playing); }
  });

  /* ------------------------------------------------ render: the whole timeline to an MP4
     The copies are loaded driven (?render=drive&w&h&look=same&seed): their clocks only move when stepped from here, so
     every cut, strobe step and glitch lands on its frame, and loading a copy just waits (nothing is missed). */
  const RES = [[720, '720p'], [1080, '1080p'], [1440, '1440p'], [2160, '4K']];
  const ASP = [['16:9', '16:9'], ['9:16', '9:16'], ['1:1', '1:1'], ['4:5', '4:5'], ['21:9', '21:9']];
  const ASPV = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1], '4:5': [4, 5], '21:9': [21, 9] };
  function renderMenu(anchor) {
    if (!P.scenes.length) { say('Add a scene first.'); return; }
    const o = P.render = Object.assign({ res: 1080, aspect: '16:9', fps: 30, quality: 'good' }, P.render || {});
    const sel = (k, opts) => '<select data-k="' + k + '" class="num" style="width:auto;text-align:left">' + opts.map(([v, t]) => '<option value="' + v + '"' + (String(o[k]) === String(v) ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>';
    const secs = total() * spb();
    showMenu(anchor, '<div style="padding:6px 8px;display:grid;grid-template-columns:auto auto;gap:8px 12px;align-items:center">' +
      '<span class="lab">Size</span>' + sel('res', RES) + '<span class="lab">Aspect</span>' + sel('aspect', ASP) +
      '<span class="lab">Frames</span>' + sel('fps', [[30, '30 fps'], [60, '60 fps']]) + '<span class="lab">Quality</span>' + sel('quality', [['good', 'Good'], ['high', 'High']]) +
      '</div><hr><div style="padding:0 8px 6px;color:var(--ink2)">The whole timeline, ' + Math.floor(secs / 60) + ':' + String(Math.round(secs % 60)).padStart(2, '0') + '. Each experiment is drawn at the full size.</div><button data-go="1"><b>Render</b></button>', (m) => {
      m.querySelectorAll('select').forEach((x) => { x.addEventListener('change', () => { o[x.dataset.k] = /^\d+$/.test(x.value) ? +x.value : x.value; save(); }); x.addEventListener('keydown', (e) => e.stopPropagation()); });
      m.querySelector('[data-go]').addEventListener('click', () => { menu.hidden = true; renderProject(o).catch((e) => { console.error(e); endRender('The render stopped: ' + (e && e.message || e)); }); });
    });
  }
  const even = (n) => Math.max(2, Math.round(n / 2) * 2);
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const driveOf = (x) => { try { return x.fr.contentWindow.Confluence.render.drive; } catch (e) { return null; } };
  let stopR = false;
  function rshow(t, frac) { $('rmsg').textContent = t; if (frac != null) $('rbar').style.width = (Math.max(0, Math.min(1, frac)) * 100).toFixed(1) + '%'; }
  function endRender(msg) {
    RND = null; $('rendering').hidden = true;
    INST.forEach((x) => kill(x)); INST.clear(); front(null); setUI(null); shown = null; pend = null; M = null; GL = null;
    showAt(0); drawAll(); if (msg) say(msg);
  }
  $('rstop').addEventListener('click', () => { stopR = true; });
  async function renderProject(o) {
    keep(); save(true); if (playing) { playing = false; drawTop(); }
    const a = ASPV[o.aspect] || [16, 9], short = +o.res || 1080;
    const W_ = even(a[0] >= a[1] ? short * a[0] / a[1] : short), H_ = even(a[0] >= a[1] ? short : short * a[1] / a[0]), fps = +o.fps || 30;
    INST.forEach((x) => kill(x)); INST.clear(); front(null); setUI(null); shown = null; pend = null; endMorph(); endGlitch();
    RND = { w: W_, h: H_, fps, seed: 1 + Math.floor(Math.random() * 1e6) }; stopR = false;
    $('rendering').hidden = false; rshow('Getting ready…', 0);
    if (!window.Mp4Muxer) await new Promise((res, rej) => { const sc = D.createElement('script'); sc.src = '../kit/lib/mp4-muxer.js'; sc.onload = res; sc.onerror = () => rej(new Error('the video library did not load')); D.head.appendChild(sc); });
    // the encoder (as the Render tab's)
    const bpp = { good: 0.18, high: 0.35 }[o.quality] || 0.18, bitrate = Math.round(Math.min(W_ * H_ * fps * bpp, 240e6));
    const mbps = Math.ceil(W_ / 16) * Math.ceil(H_ / 16) * fps, tries = [];
    [[0x28, 245760], [0x2a, 522240], [0x32, 589824], [0x33, 983040], [0x34, 2073600], [0x3c, 4177920], [0x3d, 8355840], [0x3e, 16711680]].forEach((l) => { if (l[1] >= mbps) tries.push({ codec: 'avc1.6400' + l[0].toString(16).padStart(2, '0'), mux: 'avc' }); });
    tries.push({ codec: 'hvc1.1.6.L153.B0', mux: 'hevc' }, { codec: 'hvc1.1.6.L186.B0', mux: 'hevc' });
    let cfg = null;
    for (const t of tries) { const probe = { codec: t.codec, width: W_, height: H_, bitrate, framerate: fps, latencyMode: 'quality' }; if (t.mux === 'avc') probe.avc = { format: 'avc' };
      try { const sup = await VideoEncoder.isConfigSupported(probe); if (sup.supported) { cfg = { enc: probe, mux: t.mux }; break; } } catch (e) {} }
    if (!cfg) throw new Error('this browser cannot encode a ' + W_ + ' × ' + H_ + ' video');
    const muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: cfg.mux, width: W_, height: H_, frameRate: fps }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
    let encErr = null;
    const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { encErr = e; } });
    enc.configure(cfg.enc);
    const out = D.createElement('canvas'), comp = Comp(out);
    const N = Math.max(1, Math.round(total() * spb() * fps)), dt = 1000 / fps, t1 = performance.now();
    pos = 0; blockI = -1;
    for (let f = 0; f < N; f++) {
      if (stopR) { enc.close(); endRender('Render stopped.'); return; }
      if (encErr) throw encErr;
      advance(f / fps / spb());
      const want = needed(); tidy(want);
      // every copy needed now or soon must be loaded and drawing before this frame: a render can wait, so the next
      // scene is always warm (it has been running since WARM seconds before its cut, as when playing)
      const tw = performance.now();
      for (;;) {
        INST.forEach((x) => { const d = x.ready && driveOf(x); if (d && !d.started()) d.idle(30); });
        if (pend) cut(pend);
        const d = FRONT && FRONT.ready && driveOf(FRONT);
        const all = [...want].every((sl) => { const x = INST.get(sl), dx = x && x.ready && driveOf(x); return dx && dx.started(); });
        if (all && FRONT && shown && FRONT.slug === shown.slug && d && d.started()) break;
        if (performance.now() - tw > 60000) throw new Error((shown ? expTitle(shown.slug) : 'an experiment') + ' did not start');
        rshow('Loading ' + (shown ? expTitle(shown.slug) : '') + '…', f / N);
        await nap(30);
      }
      for (const x of INST.values()) { const d = x.ready && driveOf(x); if (!d) continue; if (d.started()) await d.step(dt); else d.idle(dt); }
      comp.draw(layersOf(FRONT), W_, H_);
      const frame = new VideoFrame(out, { timestamp: Math.round(f * 1e6 / fps), duration: Math.round(1e6 / fps) });
      enc.encode(frame, { keyFrame: f % (fps * 2) === 0 }); frame.close();
      while (enc.encodeQueueSize > 6) await nap(4);
      if (f % 3 === 0 || f === N - 1) {
        const el = (performance.now() - t1) / 1000, left = el / (f + 1) * (N - f - 1);
        rshow('Rendering ' + W_ + ' × ' + H_ + ' · frame ' + (f + 1) + ' of ' + N + (f > 5 ? ' · ' + Math.floor(left / 60) + ':' + String(Math.round(left % 60)).padStart(2, '0') + ' left' : ''), (f + 1) / N);
        await nap(0);
      }
    }
    rshow('Finishing the file…', 1);
    await enc.flush(); if (encErr) throw encErr;
    muxer.finalize();
    const blob = new Blob([muxer.target.buffer], { type: 'video/mp4' }), name = P.name.replace(/[^\w\- ]+/g, '').trim() + ' ' + W_ + 'x' + H_ + '.mp4';
    window.__lastRender = { size: blob.size, frames: N, w: W_, h: H_ };
    const u = URL.createObjectURL(blob), x = D.createElement('a'); x.href = u; x.download = name; x.click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
    endRender('Saved ' + name + ' (' + (blob.size / 1048576).toFixed(1) + ' MB, made in ' + Math.round((performance.now() - t1) / 1000) + ' s).');
  }

  window.__project = { togglePlay: () => setPlay(!playing), armed: () => ARM, toggleRec, muted: () => MUTED, toggleMute, get: () => P, pos: () => pos, playing: () => playing, inst: INST, front: () => FRONT, ui: () => UI, shown: () => shown, setPlay, showAt, select, glitch: () => GL };   // for tests
  fetch('../experiments.json').then((r) => r.json()).then((l) => { EXP = l; }).catch(() => {}).then(() => {
    const q = new URLSearchParams(location.search);
    if (q.has('new')) { const p = fresh(); putAll([p].concat(all())); location.replace('?p=' + p.id); return; }
    open(q.get('p'));
    leftPanel();
    requestAnimationFrame(loop);
  });
})();
