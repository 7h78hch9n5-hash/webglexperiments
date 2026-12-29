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
  const fresh = (name) => ({ id: uid(), name: name || 'Untitled project', tempo: 120, scenes: [], gl: null, made: Date.now(), edited: Date.now(), songFit: '' });
  const recipes = () => { try { const r = JSON.parse(localStorage.getItem(RKEY) || '[]'); return Array.isArray(r) ? r.filter((x) => x && x.name && x.v) : []; } catch (e) { return []; } };
  let P = null, saveT = 0;
  function save(now) {
    clearTimeout(saveT);
    histNote();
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
    HIST.length = 0; hpos = -1; histCommit();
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
      if (p && p.values) { x.ready = true; if (p.reset) p.reset(); x.def = clone(p.snapshot()); macTo(x); if (!RND) { p.on('change', (k, v) => { if (!shaping && x === UI && /^cfx_(aspect|res|w|h)$/.test(k)) shapeFrom(x); const m = /^__mac([1-8])$/.exec(k); if (m) macTurn(+m[1], v, x); }); p.on('macros', (l) => macFrom(x, l)); shapeTo(x); evLearn(x); } if (!RND) { try { x.fr.contentWindow.Confluence.render.sim(playing); } catch (e) {} muteCopy(x); } if (x.want) { const w = x.want; x.want = null; apply(x, w); } drawTop(); return; }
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
  /* the picture's shape is one setting for the whole project: the left panel's Render tab and each experiment's Canvas
     (the bar's crop button, its Render tab) show and change the same thing, P.render. The copies draw at that shape */
  let shaping = false;
  function shapeTo(x) {
    if (RND || !x || !x.ready) return; const p = panelOf(x); if (!p || !('cfx_aspect' in p.values)) return;
    const o = vidOf(), z = vidSize(o), std = ['1080', '1440', '2160'].includes(String(o.res));
    const want = o.aspect === 'window' ? { cfx_aspect: 'window' } : std && o.aspect !== 'free' ? { cfx_aspect: o.aspect, cfx_res: String(o.res) } : { cfx_aspect: o.aspect, cfx_res: 'custom', cfx_w: z[0], cfx_h: z[1] };
    shaping = true;
    try { Object.keys(want).forEach((k) => { if (String(p.values[k]) !== String(want[k])) qset(x, p, k, want[k]); }); } catch (e) {}
    shaping = false;
  }
  /* the project's macros (left panel › Macro): P.macros [{ slot, name, maps: { slug: [{ k, from, to }] } }], P.macv { slot: 0..1 }.
     Each experiment keeps its own knobs in a macro (right-click a knob in its panel: the kit's own menu), the project keeps the
     names and where each macro is turned; turning one turns it in every experiment */
  let macBusy = false;
  const macList = () => (P.macros = Array.isArray(P.macros) ? P.macros : []);
  const macFor = (slug) => macList().map((m) => ({ slot: m.slot, name: m.name, maps: clone((m.maps && m.maps[slug]) || []) }));
  function macTo(x) {
    const p = panelOf(x); if (!p || !p.setMacros) return;
    macBusy = true;
    try { p.setMacros(macFor(x.slug)); macList().forEach((m) => { const k = '__mac' + m.slot, v = +((P.macv || {})[m.slot] || 0); if (k in p.values && +p.values[k] !== v) qset(x, p, k, v); }); } catch (e) {}
    macBusy = false;
  }
  function macFrom(x, list) {                     // a knob put in or taken out of a macro in an experiment's panel
    if (macBusy || !P) return;
    (list || []).forEach((m) => { let pm = macList().find((q) => q.slot === m.slot);
      if (!pm) { pm = { slot: m.slot, name: m.name, maps: {} }; macList().push(pm); macList().sort((a, b) => a.slot - b.slot); }
      if (m.name) pm.name = m.name; pm.maps = pm.maps || {}; pm.maps[x.slug] = clone(m.maps || []); });
    save(); INST.forEach((y) => { if (y !== x && y.ready) macTo(y); }); drawMacros();
  }
  function macTurn(slot, v, from) {               // turned in an experiment (its floating Macros) or in the left panel
    if (macBusy || !P) return;
    P.macv = P.macv || {}; if (P.macv[slot] === v) return; P.macv[slot] = v;
    macBusy = true;
    INST.forEach((y) => { if (y === from || !y.ready) return; const p = panelOf(y); const k = '__mac' + slot; if (p && k in p.values && +p.values[k] !== v) qset(y, p, k, v); });
    if (LP && from) LP.set('lp_mac' + slot, v, true);
    macBusy = false; saveSoonMac();
  }
  let macT = 0; const saveSoonMac = () => { clearTimeout(macT); macT = setTimeout(save, 600); };
  function macAct(a, slot) {
    if (a === 'new') { let s = 1; while (macList().some((m) => m.slot === s)) s++; if (s > 8) { say('Eight macros at most.'); return; }
      macList().push({ slot: s, name: 'Macro ' + s, maps: {} }); macList().sort((q, r) => q.slot - r.slot); }
    else if (a === 'ren') { const m = macList().find((q) => q.slot === +slot); if (!m) return; const n = prompt('Name of the macro', m.name); if (n == null || !n.trim()) return; m.name = n.trim().slice(0, 30); }
    else if (a === 'del') { const m = macList().find((q) => q.slot === +slot); if (!m || !confirm('Delete “' + m.name + '”? The knobs in it stay where they are.')) return; P.macros = macList().filter((q) => q !== m); if (P.macv) delete P.macv[m.slot]; }
    save(); INST.forEach((y) => { if (y.ready) macTo(y); }); drawMacros();
  }
  /* 2026-12-09 the project's Events (left panel › Events): P.events [{ w: when, d: a reaction id }], six at most. When: the song's hits
     (as audio.js names them), each beat or bar while it plays, a scene starting. Do: a reaction of the experiment on show (FRONT),
     run through its panel (panel.react); the list is every reaction of the copies loaded so far */
  const EV_WHEN = [['off', 'Off'], ['snd-kick', 'Bass hit'], ['snd-snare', 'Snare hit'], ['snd-hat', 'Hi-hat'], ['snd-loud', 'Loud moment'], ['beat', 'Each beat'], ['bar', 'Each bar'], ['scene', 'A scene starts']];
  const evList = () => { if (!P) return []; if (!Array.isArray(P.events)) P.events = []; while (P.events.length < 6) P.events.push({ w: 'off', d: '' }); return P.events; };
  const evOf = (i) => evList()[i - 1] || { w: 'off', d: '' };
  const evShown = (i) => i === 1 || evOf(i).w !== 'off' || evOf(i - 1).w !== 'off';
  const REACT_SEEN = new Map();                   // reaction id -> name, from every copy loaded
  function evFire(ev, sg) {
    if (!P || !Array.isArray(P.events)) return;
    const x = FRONT, p = x && x.ready ? panelOf(x) : null; if (!p || !p.react) return;
    P.events.forEach((e) => { if (e && e.w === ev && e.d) { try { p.react(e.d, sg); } catch (er) { console.error(er); } } });
  }
  function evLearn(x) { const p = panelOf(x); if (!p || !p.reactions) return; let n = 0; p.reactions().forEach(([id, name]) => { if (!REACT_SEEN.has(id)) { REACT_SEEN.set(id, name); n++; } }); if (n) drawEvents(); }
  function drawEvents() {
    if (!LP || !P) return;
    const was = lpBusy; lpBusy = true;
    const opts = [['', 'Pick one']].concat([...REACT_SEEN].map(([id, name]) => [id, name]));
    evList().forEach((e, j) => { const i = j + 1, o = opts.slice(); if (e.d && !REACT_SEEN.has(e.d)) o.push([e.d, e.d]);
      LP.options('lp_ev' + i + 'd', o); LP.set('lp_ev' + i + 'w', e.w, true); LP.set('lp_ev' + i + 'd', e.d, true); });
    LP.refresh(); lpBusy = was;
  }
  // 2026-12-09: a macro's ranges (each knob's value at 0% and at 100%) are the experiment's own: they open in its panel's Macros tab
  function macRanges(slot) {
    const x = UI, p = x && x.ready ? panelOf(x) : null;
    if (!p || !p.editMacro) { say('Open a scene first: the ranges open in its experiment\'s panel.'); return; }
    if (!p.editMacro(+slot)) say('Nothing of ' + expTitle(x.slug) + ' is in this macro yet: right-click a knob in its panel and add it.');
  }
  function openMacros(slot) { if (!LP) return; LP.show(); LP.showTab('macro'); }
  function drawMacros() {
    if (!LP || !P) return;
    lpBusy = true;
    const l = macList(), names = (sl) => { const out = []; const m = l.find((q) => q.slot === sl); if (!m) return '';
      Object.keys(m.maps || {}).forEach((slug) => { const ks = m.maps[slug] || []; if (!ks.length) return;
        const x = INST.get ? INST.get(slug) : null, p = x && x.ready ? panelOf(x) : null;
        out.push(expTitle(slug) + ': ' + ks.map((q) => { const sp = p && p.spec ? p.spec(q.k) : null; return sp ? sp.label : q.k; }).join(', ')); });
      return out.join('. '); };
    for (let i = 1; i <= 8; i++) { const m = l.find((q) => q.slot === i); if (m) { LP.label('lp_mac' + i, m.name); LP.set('lp_mac' + i, +((P.macv || {})[i] || 0), true); } }
    LP.options('lp_maclist', l.length ? l.map((m) => [String(m.slot), m.name, names(m.slot) || 'Nothing in it yet']) : [['', 'No macros yet']]);
    const n = LPEL && LPEL.querySelector('[data-k="lp_maclist"]'), g = n && n.closest('.ctl-group'), note = g && g.querySelector('.ctl-note');
    if (note) note.style.whiteSpace = 'pre-line'; if (note) note.textContent = l.length ? l.map((m) => m.name + ' — ' + (names(m.slot) || 'nothing in it yet')).join('\n') : 'A macro is one knob that turns many, across every experiment in the project. Make one here, then right-click any knob in an experiment\'s panel and add it. Each experiment keeps its own knobs in a macro.';
    LP.refresh(); lpBusy = false;
  }
  function shapeFrom(x) {
    const p = panelOf(x); if (!p) return; const v = p.values, o = vidOf();
    o.aspect = v.cfx_aspect;
    if (v.cfx_aspect !== 'window') {
      if (v.cfx_res === 'custom' || v.cfx_aspect === 'free') { o.res = 'custom'; o.w = +v.cfx_w; o.h = +v.cfx_h;
        const t = Object.assign({}, o, { res: 720 }), z = vidSize(t); if (ASPV[o.aspect] && z[0] === even(o.w) && z[1] === even(o.h)) o.res = 720; }
      else o.res = +v.cfx_res;
    }
    save(); drawLeft(); INST.forEach((y) => { if (y !== x) shapeTo(y); });
  }
  function apply(x, sc) {
    if (!x.ready) { x.want = sc; return; }
    const p = panelOf(x); if (!p) return;
    x.scene = sc.id;
    const st = sc.state;
    if (!st && p.reset) p.reset();                       // a new scene starts from the experiment's own defaults
    const v = valsOf(sc, x);
    Object.keys(v).forEach((k) => { if (!/^(cfx_|__mac)/.test(k) && k in p.values && p.values[k] !== v[k]) qset(x, p, k, v[k]); });   // the canvas's shape and the macros are the project's (shapeTo, macTo)
    shapeTo(x);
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
    GL = { slug: sc.slug, end: pos + beats, saved: null, held: false, applied: false, look: sc.gl !== undefined ? sc.gl : P.gl };   // each glitch cut its own look (older projects: the project's)
    stepGlitch();
  }
  function stepGlitch() {
    if (!GL) return;
    const x = INST.get(GL.slug); if (!x || !x.ready || x !== FRONT) { if (pos >= GL.end) GL = null; return; }
    const p = panelOf(x), g = glitchOf(x);
    if (!GL.applied) {
      GL.applied = true;
      const lk = GL.look;
      if (lk && lk.v) { GL.saved = {}; Object.keys(lk.v).forEach((k) => { if (k in p.values) { GL.saved[k] = p.values[k]; if (p.values[k] !== lk.v[k]) qset(x, p, k, lk.v[k]); } }); }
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
  let evBeat = null;
  function advance(b) {
    const was = pos; pos = b;
    const i = sceneAt(pos);
    if (playing || RND) { const bt = Math.floor(pos + 1e-6); if (evBeat != null && bt !== evBeat && pos > was) { evQ.push('beat'); if (bt % 4 === 0) evQ.push('bar'); } evBeat = bt; } else evBeat = null;
    if (i !== blockI) { enter(i); if (playing || RND) evQ.push('scene'); }
    else if (!M) { const s = sceneShownAt(pos); if (s && s !== shown) cut(s); }   // strobe steps
    if (pend) cut(pend);
    stepMorph(); stepGlitch();
    recTick();
    const off = pos - startOf(i); lanes(i, laneFrom, off); laneFrom = off;
    if (evQ.length) evQ.splice(0).forEach((e) => evFire(e, 1));   // after the cut, so the scene starting acts on its own experiment
  }
  const evQ = [];

  /* ------------------------------------------------ recording: what you do while it plays, into the block's lanes
     Each block's scene keeps its lanes: [beat in the block, type, ...] (the events a take records: 'v' a value, 'l' the
     LFOs, 'a' an action or pad, 'p' the pointer, 'k' a key). Recording again replaces, in the stretch recorded, only the
     controls touched this time (each value, each action, the pointer, keys); the rest stays. LFOs keep running on top. */
  let ARM = false, REC = null, laneFrom = -1e-9;
  const own = (e) => !(e[1] === 'a' && /^(gl:|cfx-snd|snd)/.test(String(e[2])));   // the page's own cuts, sound marks and the song's hits: made again as it plays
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
    save(); drawBlocks(); drawInsp(); drawAuto();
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
  function tempoFollow() {                        // the tempo in the panel in front (Tempo & LFOs) is the project's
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
    if (P && !RND) { placeLeft(); placeRight(); songFollow(); }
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
      const r = sz.on ? [sz.x, sz.y, sz.lw * sz.s, sz.lh * sz.s] : [0, 0, sz.dock && sz.dw > 0 ? sz.dw : iw, ih - (sz.bh || 0)];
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
    // the timeline is the project: one scene fills it; with more, a little room after the last; the song's whole length shows
    const w = $('track').clientWidth - 2, g = song(), sb = g && g.has() && g.duration() ? g.duration() / spb() / 4 : 0;
    const bars = Math.max(P.scenes.length > 1 ? 8 : 1, total() / 4 + (P.scenes.length > 1 ? 4 : 0), sb);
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
  function drawHead() { $('head').style.left = (pos * ppb) + 'px'; const ah = $('ahead'); if (ah) ah.style.left = (pos * ppb) + 'px'; const p = $('posv'); if (p) p.textContent = fmtPos(pos); }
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
  const MUTE_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
  const REC_IC = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6" fill="#E2453A"/></svg>';
  function drawTop() {                             // the timeline's header: play, record, mute, where, tempo, the experiment's own bar, what runs, + Scene, fold
    const top = $('top'); if (!P) return; top.innerHTML = '';
    top.appendChild(btn(ICON.start, 'To the start', () => { keep(); if (playing) { recStop(); pos = 0; endMorph(); endGlitch(); blockI = -1; advance(0); } else { showAt(0); sel = P.scenes.length ? 0 : -1; drawAll(); } }, 'icon'));
    top.appendChild(btn(playing ? ICON.pause : ICON.play, playing ? 'Pause (Space)' : 'Play (Space)', () => setPlay(!playing), 'icon'));
    const rb = btn(REC_IC, ARM ? 'Recording into the scenes: click to stop' : 'Record into the scenes: what you change while it plays is kept in them', () => toggleRec(), 'icon' + (ARM ? ' on' : '')); rb.setAttribute('aria-pressed', String(ARM)); top.appendChild(rb);
    const mb = btn(MUTE_IC, MUTED ? 'Sound off: click to hear it' : 'Mute the song and every experiment', () => { toggleMute(); drawTop(); }, 'icon' + (MUTED ? ' on' : '')); mb.setAttribute('aria-pressed', String(MUTED)); top.appendChild(mb);
    const pv = D.createElement('span'); pv.className = 'pos'; pv.id = 'posv'; pv.textContent = fmtPos(pos); top.appendChild(pv);
    if (ARM) { const rl = D.createElement('span'); rl.className = 'reclab'; rl.textContent = 'Recording'; top.appendChild(rl); }
    top.appendChild(tempoBtn());
    top.appendChild(sep()); top.appendChild(CB);
    const sp = D.createElement('span'); sp.className = 'sp'; top.appendChild(sp);
    const run = D.createElement('span'); run.className = 'lab'; const n = INST.size;
    run.textContent = n + ' running'; run.title = 'Experiments running right now (on screen, or hidden and ready for a cut or a strobe). Each one draws all the time.'; top.appendChild(run);
    const ab = btn('Automation', 'Show what Record put in the picked scene, as lanes you can edit', () => setAuto(!AUTO)); ab.setAttribute('aria-pressed', String(AUTO)); top.appendChild(ab);
    top.appendChild(btn('+ Scene', 'Add a scene: pick an experiment', (e) => addMenu(e.currentTarget)));
    top.appendChild(btn(MINI ? ICON.up : ICON.down, MINI ? 'Show the timeline' : 'Minimise the timeline', () => setMini(!MINI), 'icon'));
    drawLeft();
  }
  // the project's tempo: drag sideways, or click to type
  function setTempo(v) {
    v = Math.max(20, Math.min(300, Math.round(+v))); if (!isFinite(v) || v === +P.tempo) return;
    P.tempo = v; INST.forEach((x) => { const q = x.ready && panelOf(x); if (q && '__tempo' in q.values) qset(x, q, '__tempo', v); });
    save(); drawAll(true); drawLeft(); const t = $('tempov'); if (t && !t.querySelector('input')) t.textContent = v + ' BPM';
  }
  function tempoBtn() {
    const tb = D.createElement('button'); tb.className = 'tempo'; tb.id = 'tempov'; tb.textContent = P.tempo + ' BPM'; tb.title = 'Tempo: drag sideways, or click to type';
    let d0 = null, moved = false;
    tb.addEventListener('pointerdown', (e) => { if (tb.querySelector('input')) return; d0 = [e.clientX, +P.tempo]; moved = false; tb.setPointerCapture(e.pointerId); });
    tb.addEventListener('pointermove', (e) => { if (!d0) return; const dx = e.clientX - d0[0]; if (Math.abs(dx) > 3) moved = true; if (moved) setTempo(d0[1] + dx / 3); });
    tb.addEventListener('pointerup', () => {
      const was = d0; d0 = null; if (!was || moved) return;
      const i = D.createElement('input'); i.type = 'number'; i.min = 20; i.max = 300; i.value = P.tempo; tb.textContent = ''; tb.appendChild(i); i.focus(); i.select();
      const done = (ok) => { if (!i.isConnected) return; const v = i.value; i.remove(); tb.textContent = P.tempo + ' BPM'; if (ok) setTempo(v); };
      i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
      i.addEventListener('blur', () => done(true));
    });
    return tb;
  }
  /* the experiment's floating bar lives here now: its buttons are shown in the header and pressed in the experiment (its bar
     stays there, unseen, at the foot of its picture, so what a button opens appears just above this header) */
  const CB = D.createElement('span'); CB.id = 'cbar';
  let cbSig = '';
  const cbSkip = (n) => n.classList.contains('ctl-bar-tempo') || /^(pause|play|record)$/.test(n.dataset.icon || '') || n.getAttribute('aria-label') === 'Mute';
  function mirrorBar() {
    let row = null, win = null;
    try { if (UI && UI.ready) { win = UI.fr.contentWindow; row = UI.fr.contentDocument.querySelector('.ctl-bar .ctl-brow'); } } catch (e) {}
    if (!row) { if (cbSig) { CB.innerHTML = ''; cbSig = ''; } return; }
    const vis = [...row.children].filter((n) => !cbSkip(n) && !n.hidden && win.getComputedStyle(n).display !== 'none');
    const list = vis.filter((n, i) => n.tagName !== 'I' || (i > 0 && i < vis.length - 1 && vis[i - 1].tagName !== 'I'));
    const sig = UI.slug + '|' + list.map((n) => n.tagName + '.' + n.className + '.' + (n.classList.contains('ctl-bar-status') ? '' : n.innerHTML)).join('|');
    if (sig !== cbSig) {
      cbSig = sig; CB.innerHTML = '';
      list.forEach((n) => {
        if (n.tagName === 'I') { CB.appendChild(sep()); return; }
        const st = n.classList.contains('ctl-bar-status'), isB = n.tagName === 'BUTTON';
        const b = D.createElement(isB ? 'button' : 'span');
        b.className = st ? 'cbs' : n.classList.contains('ctl-bicon') ? 'btn icon' : 'btn cbt';
        b.innerHTML = n.innerHTML; if (n.title) b.title = n.title; const al = n.getAttribute('aria-label'); if (al) b.setAttribute('aria-label', al);
        if (isB) { b.addEventListener('click', () => press(n, b, 'click')); b.addEventListener('contextmenu', (e) => { e.preventDefault(); press(n, b, 'contextmenu'); }); }
        b.__src = n; CB.appendChild(b);
      });
    }
    [...CB.children].forEach((b) => {
      const n = b.__src; if (!n) return;
      ['aria-pressed', 'aria-expanded'].forEach((a) => { const v = n.getAttribute(a); if (v !== b.getAttribute(a)) { if (v == null) b.removeAttribute(a); else b.setAttribute(a, v); } });
      if (b.tagName === 'BUTTON' && b.disabled !== !!n.disabled) b.disabled = !!n.disabled;
      if (b.className === 'cbs' && b.textContent !== n.textContent) b.textContent = n.textContent;
      if (n.title && b.title !== n.title) b.title = n.title;
    });
  }
  function press(n, b, type) {                     // the experiment's own button, with its (unseen) bar moved under ours so its pop-up opens above it
    try {
      const fr = UI.fr, bar = n.closest('.ctl-bar'), f = fr.getBoundingClientRect(), r = b.getBoundingClientRect();
      bar.style.setProperty('left', Math.round(r.left + r.width / 2 - f.left - bar.offsetWidth / 2) + 'px', 'important');
      if (type === 'click') n.click();
      else n.dispatchEvent(new fr.contentWindow.MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
    } catch (e) { console.error(e); }
    setTimeout(mirrorBar, 30);
  }
  D.addEventListener('pointerdown', (e) => {         // a click anywhere here closes what the experiment's bar opened
    if (CB.contains(e.target) || !UI || !UI.ready) return;
    try { const w = UI.fr.contentWindow; if (!w.document.querySelector('.ctl-qpop:not([hidden])')) return; w.document.dispatchEvent(new w.PointerEvent('pointerdown', { bubbles: true, button: 0 })); w.document.dispatchEvent(new w.PointerEvent('pointerup', { bubbles: true, button: 0 })); } catch (x) {}
  }, true);
  setInterval(() => { if (P && !RND) { mirrorBar(); syncUI(); } }, 200);

  /* the experiment's panel: open or closed, wide or narrow, and its Macros and Pads (shown, where, how big) belong to the project,
     the same in every scene. What you change in the panel in front becomes the project's and goes to the others */
  function uiOf(x) { const p = x && x.ready && panelOf(x); if (!p || !p.dockState || !p.wide) return null; try { return { open: !!p.isOpen(), wide: !!p.wide(), dock: p.dockState() }; } catch (e) { return null; } }
  function uiPut(x, u) {
    const p = panelOf(x); if (!p) return;
    try { if (!!p.isOpen() !== u.open) { if (u.open) p.show(); else p.hide(); } if (!!p.wide() !== u.wide) p.wide(u.wide); if (JSON.stringify(p.dockState()) !== JSON.stringify(u.dock)) p.dockState(u.dock); } catch (e) {}
  }
  function syncUI() {
    if (innerWidth < 820) return;
    const cur = uiOf(UI);
    if (cur) { const k = JSON.stringify(cur); if (!P.ui || (UI.uiSeen !== undefined && k !== UI.uiSeen && k !== JSON.stringify(P.ui))) { P.ui = cur; save(); } }
    if (!P.ui) return; const want = JSON.stringify(P.ui);
    INST.forEach((x) => { const u = uiOf(x); if (!u) return; if (JSON.stringify(u) !== want) uiPut(x, P.ui); x.uiSeen = JSON.stringify(uiOf(x)); });
  }
  // the experiment's panel runs down to the bottom at the right: the timeline stops at its edge, and the picture stops above the timeline
  let rpw = -1;
  function placeRight() {
    let w = 0;
    if (UI && UI.ready && innerWidth >= 820) {
      // where the copy's panel and rail really are on screen (so the timeline follows them as they slide, and never runs under them)
      try { const cw = UI.fr.contentWindow, root = cw.document.querySelector('.ctl-panel:not(.ctl-qpop)'), rail = root && root.querySelector('.cs-rail'), R = cw.Element.prototype.getBoundingClientRect;
        if (root) { const l = Math.min(R.call(root).left, rail ? R.call(rail).left : Infinity); w = Math.max(0, Math.round(UI.fr.clientWidth - l)); } } catch (e) {}
      if (!w) { try { w = Math.round(UI.fr.contentWindow.Confluence.render.dockW()) || 0; } catch (e) {} } }
    if (w !== rpw) { rpw = w; D.documentElement.style.setProperty('--rp', w + 'px'); drawAll(true); }
    const h = $('tl').offsetHeight;
    INST.forEach((x) => { if (!x.ready || x.bh === h) return; try { x.fr.contentWindow.Confluence.render.bottom(h); x.bh = h; } catch (e) {} });
  }

  /* ------------------------------------------------ the project's panel, on the left: the kit's own panel, mirrored (side: 'left').
     Project (name, projects, the look of glitch cuts, effects over every scene), Sound (the project's song: audio.js on this page;
     its hits reach every scene) and Render. */
  let LP = null, LPEL = null; const LV = {};
  const FOLDER = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>';
  const ICO_DUP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
  const ICO_PEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';
  const ICO_DEL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';
  const ICO_RANGE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/></svg>';
  const song = () => { const C = window.Confluence; return C && C.sound && C.sound.follow ? C.sound : null; };
  function leftPanel() {
    const C = window.Confluence; if (!C || !C.createPanel || LP) return;
    // the design system's own rows; what they show comes from P (drawLeft), what they change goes back into it (lpChange)
    const projBtn = (label, a, tip) => ({ label, onClick: () => projAct(a), tip });
    LP = C.createPanel({
      title: 'Project', side: 'left', presets: false, lfo: false, scenes: false, storageKey: 'cfx-project-panel', start: 'open',
      railNames: { engine: 'Project' }, railIcons: { engine: FOLDER }, isPaused: () => !playing,
      tabs: [
        { id: 'project', name: 'Project', groups: [
          { name: 'Project', flat: true, rows: [
            { k: 'lp_name', type: 'text', title: true, value: '', placeholder: 'Project name', maxLength: 60 },
            { type: 'note', text: ' ' },
            { type: 'buttons', buttons: [projBtn('New', 'new'), projBtn('Export', 'exp'), projBtn('Import', 'imp')] },
          ] },
          { name: 'Projects', flat: true, rows: [{ type: 'sub', text: 'Projects' }, { k: 'lp_list', type: 'chips', list: true, label: 'Projects', value: '', options: [['', '…']], lfo: false,
            actions: [{ label: 'Duplicate', icon: ICO_DUP, run: (id) => projAct('dup', id) }, { label: 'Delete', icon: ICO_DEL, run: (id) => projAct('del', id) }] }] },
          { name: 'Effects', flat: true, rows: [{ k: 'lp_fx', type: 'chips', seg: true, label: 'Effects', value: '', options: [['', 'Each scene\'s own']], lfo: false,
            tip: 'Effects over the whole project: a glitch recipe (its layers, rhythm and settings) laid over every scene, so the look carries across experiments. A scene can keep its own (in the scene bar). Changing those settings in a scene changes them for the project. Recipes are saved in an experiment\'s Layers tab (FX).' }] },
        ] },
        { id: 'macro', name: 'Macro', groups: [
          { name: 'Macros', flat: true, rows: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ k: 'lp_mac' + i, label: 'Macro ' + i, min: 0, max: 1, step: 0.001, value: 0, lfo: false,
            format: (v) => Math.round(v * 100) + '%', when: () => !!(P && macList().some((m) => m.slot === i)) })).concat([
            { type: 'buttons', buttons: [{ label: 'New macro', onClick: () => macAct('new') }] },
          ]) },
          { name: 'In each macro', flat: true, rows: [{ type: 'sub', text: 'In each macro' },
            { k: 'lp_maclist', type: 'chips', list: true, label: 'Macros', value: '', options: [['', 'No macros yet']], lfo: false,
              actions: [{ label: 'Ranges in the experiment on show', icon: ICO_RANGE, run: (v) => v && macRanges(v) }, { label: 'Rename', icon: ICO_PEN, run: (v) => v && macAct('ren', v) }, { label: 'Delete', icon: ICO_DEL, run: (v) => v && macAct('del', v) }] },
            { type: 'note', text: ' ' }] },
        ] },
        { id: 'events', name: 'Events', groups: [
          { name: 'Events', flat: true, rows: [{ type: 'note', text: 'Something in the project makes the experiment on show do something: a hit in the song, each beat or bar, a scene starting. What it can do is what that experiment\'s own triggers can do; an experiment that can\'t, does nothing. Set When to Off to remove one.' }] },
        ].concat([1, 2, 3, 4, 5, 6].map((i) => ({ name: 'Event ' + i, flat: true, rows: [
          { k: 'lp_ev' + i + 'w', type: 'chips', label: 'Event ' + i + ' when', value: 'off', options: EV_WHEN, lfo: false, when: () => evShown(i) },
          { k: 'lp_ev' + i + 'd', type: 'chips', label: 'Do', value: '', options: [['', 'Pick one']], lfo: false, when: () => evShown(i) && evOf(i).w !== 'off' },
        ] }))) },
        { id: 'render', name: 'Render', groups: [{ name: 'Video', rows: [
          { k: 'lp_aspect', type: 'chips', shapes: true, label: 'Aspect', value: '16:9', options: ASP, lfo: false },
          { k: 'lp_res', type: 'chips', seg: true, label: 'Resolution', value: '1080', options: RES.map(([k, t]) => [String(k), t]).concat([['custom', 'Custom']]), lfo: false },
          { k: 'lp_w', label: 'Width', min: 256, max: 7680, step: 2, value: 1920, format: (v) => Math.round(v) + ' px', lfo: false, when: (v) => v.lp_res === 'custom' || v.lp_aspect === 'free' },
          { k: 'lp_h', label: 'Height', min: 256, max: 7680, step: 2, value: 1080, format: (v) => Math.round(v) + ' px', lfo: false, when: (v) => v.lp_res === 'custom' || v.lp_aspect === 'free' },
          { k: 'lp_fps', type: 'chips', seg: true, label: 'Frame rate', value: '30', options: [['24', '24'], ['30', '30'], ['60', '60']], lfo: false },
          { k: 'lp_quality', type: 'chips', seg: true, label: 'Quality', value: 'good', options: [['small', 'Small file'], ['good', 'Good'], ['high', 'High']], lfo: false },
          { type: 'note', text: ' ' },
          { type: 'buttons', buttons: [{ label: 'Render video', onClick: () => { if (!P.scenes.length) { say('Add a scene first.'); return; } renderProject(P.render).catch((e) => { console.error(e); endRender('The render stopped: ' + (e && e.message || e)); }); } }] },
        ] }] },
      ],
      onChange: (k, v) => lpChange(k, v),
    });
    LPEL = D.querySelector('.ctl-panel.cfx-left');
    LPEL.querySelectorAll('.ctl-gname').forEach((n) => { if (/^(Scenes|Setlist)$/.test(n.textContent)) n.closest('.ctl-group').style.display = 'none'; });   // the experiment's own scenes: the timeline does that here
    LPEL.querySelectorAll('.ctl-kline').forEach((n) => { if (n.textContent === 'Keyboard' || n.textContent === 'Settings') { n.style.display = 'none'; if (n.nextElementSibling) n.nextElementSibling.style.display = 'none'; } });
    if (!localStorage.getItem('cfx-lp-seen')) { localStorage.setItem('cfx-lp-seen', '1'); LP.showTab('project'); }
    if (MUTED) { const g = song(); if (g) g.mute(true); }
    { const sb = LPEL.querySelector('.cs-rb[data-sec="search"]'); if (sb) sb.hidden = true; }   // one search: the experiment's, on the right
    hookHist();
    drawLeft();
    if (C.sound) C.sound.onseek = (t) => { if (!playing) { showAt(t / spb()); drawHead(); } };   // the song's scrub bar moves the playhead too
    const tr = LP.trigger;                       // the song's hits reach every experiment
    LP.trigger = function (ev, sg) { const r = tr.apply(this, arguments); if (/^snd-/.test(ev)) { INST.forEach((x) => { const p = x.ready && panelOf(x); if (p) { try { p.trigger(ev, sg); } catch (e) {} } }); if (playing || RND) evFire(ev, sg); } return r; };
  }
  function leftW() {
    if (!LPEL || innerWidth < 820) return 0;
    const rail = LPEL.querySelector('.cs-rail');
    return (LP.isOpen() ? LPEL.offsetWidth : 0) + (rail && getComputedStyle(rail).position === 'absolute' ? rail.offsetWidth : 0);
  }
  let lpw = -1;
  function placeLeft() { const w = leftW(); if (w !== lpw) { lpw = w; D.documentElement.style.setProperty('--lp', w + 'px'); drawAll(true); } }
  let lpBusy = false;
  const lpNotes = () => { const near = (k) => { const r = LPEL && LPEL.querySelector('[data-k="' + k + '"]'); const g = r && r.closest('.ctl-group'); return g && g.querySelector('.ctl-note'); };
    return { proj: near('lp_name'), rend: near('lp_res') }; };
  function lpChange(k, v) {
    if (lpBusy || !P) return;
    if (k === 'lp_name') { P.name = String(v).trim().slice(0, 60) || 'Untitled project'; D.title = P.name + ' · Project'; save(); lpNameSync(); return; }
    if (k === 'lp_list') { if (v && v !== P.id) go(v); return; }
    { const m = /^lp_mac([1-8])$/.exec(k); if (m) { macTurn(+m[1], +v, null); return; } }
    if (k === 'lp_maclist') return;
    { const m = /^lp_ev([1-6])([wd])$/.exec(k); if (m) { const e = evOf(+m[1]); e[m[2]] = v; save(); drawEvents(); return; } }
    if (k === 'lp_fx') { keep(); const rs = recipes(), r = rs.find((x) => x.name === v); P.fx = v ? (r ? { name: r.name, v: clone(r.v) } : P.fx) : null; save(); reapply(); drawInsp(); drawLeft(); return; }
    const o = vidOf();
    const f = { lp_res: 'res', lp_aspect: 'aspect', lp_fps: 'fps', lp_quality: 'quality', lp_w: 'w', lp_h: 'h' }[k];
    if (!f) return;
    o[f] = /^\d+(\.\d+)?$/.test(String(v)) ? +v : v;
    const ar = ASPV[o.aspect];
    if ((k === 'lp_w' || k === 'lp_h') && o.res !== 'custom') o.res = 'custom';   // a size typed in: Custom
    if (ar && (k === 'lp_w' || k === 'lp_h')) { if (k === 'lp_w') o.h = even(o.w * ar[1] / ar[0]); else o.w = even(o.h * ar[0] / ar[1]); }   // the shape holds
    else if (o.res !== 'custom' && ar) { const z = vidSize(o); o.w = z[0]; o.h = z[1]; }
    save(); drawLeft(); INST.forEach((y) => shapeTo(y));
  }
  let lpNameT = 0;
  function lpNameSync() { clearTimeout(lpNameT); lpNameT = setTimeout(() => { const l = all(); if (LP) { lpBusy = true; LP.options('lp_list', l.map((x) => [x.id, x.name])); LP.set('lp_list', P.id, true); lpBusy = false; } }, 400); }
  function drawLeft() {
    if (!P || !LP) return;
    lpBusy = true;
    const mmss = (secs) => Math.floor(secs / 60) + ':' + String(Math.round(secs % 60)).padStart(2, '0');
    const nm = LPEL.querySelector('[data-k="lp_name"] .ctl-field');
    if (!(nm && D.activeElement === nm) && LP.values.lp_name !== P.name) LP.set('lp_name', P.name, true);
    const n = lpNotes(), secs = total() * spb();
    if (n.proj) n.proj.textContent = P.scenes.length + (P.scenes.length === 1 ? ' scene, ' : ' scenes, ') + mmss(secs) + ' at ' + P.tempo + ' BPM';
    LP.options('lp_list', all().map((x) => [x.id, x.name])); LP.set('lp_list', P.id, true);
    const rs = recipes(), fcur = P.fx ? P.fx.name : '', fopts = [['', 'Each scene\'s own']].concat(rs.map((r) => [r.name, r.name]));
    if (fcur && !rs.some((r) => r.name === fcur)) fopts.push([fcur, fcur + ' (kept)']);
    LP.options('lp_fx', fopts); LP.set('lp_fx', fcur, true);
    const o = vidOf(), z = vidSize(o);
    LP.set('lp_res', String(o.res), true); LP.set('lp_aspect', o.aspect, true); LP.set('lp_fps', String(o.fps), true); LP.set('lp_quality', o.quality, true); LP.set('lp_w', z[0], true); LP.set('lp_h', z[1], true);
    drawMacros(); drawEvents(); lpBusy = true;
    if (n.rend) n.rend.textContent = z[0] + ' \u00d7 ' + z[1] + ', the whole timeline, ' + mmss(secs) + '. Each experiment is drawn at the full size.';
    lpBusy = false;
  }
  // the timeline folds down to its top bar
  let MINI = localStorage.getItem('cfx-tl-mini') === '1';
  function setMini(on) { MINI = on; try { localStorage.setItem('cfx-tl-mini', on ? '1' : '0'); } catch (e) {} D.body.classList.toggle('mini', on); drawAll(); dispatchEvent(new Event('resize')); }

  /* ------------------------------------------------ automation: what Record put in the picked scene, as lanes under the timeline.
     A row per control that was recorded (its values as a stepped line with points), and a row each for pads, pointer and keys
     (each press or drag one bar, from down to up). Points: drag to move (Shift: snap to ¼ beat), double-click empty space to add,
     Alt-click to delete, drag on empty space to select several, Cmd/Ctrl-drag to draw. Delete removes, arrows nudge, Cmd/Ctrl-Z undoes. */
  let AUTO = localStorage.getItem('cfx-tl-auto') === '1';
  const SELA = new Set(), SPEC = {};
  let AROWS = [];
  const VH = 46, GH = 26, PAD = 6;
  function setAuto(on) { AUTO = on; try { localStorage.setItem('cfx-tl-auto', on ? '1' : '0'); } catch (e) {} D.body.classList.toggle('auto', on); SELA.clear(); drawAll(); dispatchEvent(new Event('resize')); }
  function specOf(slug, k) {
    const c = (SPEC[slug] = SPEC[slug] || {});
    if (!c[k]) { const x = INST.get(slug), p = x && x.ready && panelOf(x); if (p && p.spec) { const s = p.spec(k); if (s) c[k] = Object.assign(s, { txt: p.valText ? (v) => { try { return p.valText(k, v); } catch (e) { return String(v); } } : null }); } }
    return c[k] || null;
  }
  const undoPush = () => {};                     // every edit is a step of the project's history (save() notes it)
  function lanesChanged(sc, noSort) {
    if (sc.lanes) { if (!noSort) sc.lanes.sort((p, q) => p[0] - q[0]); if (!sc.lanes.length) delete sc.lanes; }
    save(); drawBlocks(); drawAuto(); drawInsp();
  }
  const NAMES_A = { gx: 'Glitch pads', 'snd-hit': 'Sound hits', snd: 'Sound levels' };
  function rowsOf(sc) {                          // the rows: values first (in the order first recorded), then actions, LFOs, pointer, keys
    const rows = [], by = {};
    (sc.lanes || []).forEach((L) => {
      const ch = L[1] === 'v' ? 'v:' + L[2] : L[1] === 'a' ? 'a:' + String(L[2]).split(':')[0] : L[1];
      if (!by[ch]) { by[ch] = { ch, type: L[1], k: L[1] === 'v' ? L[2] : null, items: [] }; rows.push(by[ch]); }
      by[ch].items.push(L);
    });
    const ord = { v: 0, a: 1, l: 2, p: 3, k: 4 };
    rows.sort((a, b) => ord[a.type] - ord[b.type]);
    rows.forEach((r) => {
      if (r.type === 'v') {
        const s = specOf(sc.slug, r.k); r.spec = s; r.label = s ? s.label : r.k;
        const vals = r.items.map((L) => L[3]);
        const num = vals.every((v) => typeof v === 'number');
        if (s && s.color || (!num && vals.every((v) => /^#[0-9a-f]{3,8}$/i.test(String(v))))) r.kind = 'color';
        else if (num && !(s && s.options)) {
          r.kind = 'num'; let lo = s && isFinite(s.min) ? +s.min : Math.min(...vals), hi = s && isFinite(s.max) ? +s.max : Math.max(...vals);
          if (!(s && isFinite(s.min) && isFinite(s.max))) { const d = (hi - lo) * 0.1 || 1; lo -= d; hi += d; }
          r.lo = lo; r.hi = hi;
        } else { r.kind = 'opt'; r.opts = s && s.options ? s.options.map((o) => o[0]) : [...new Set(vals)]; r.optName = s && s.options ? s.options.map((o) => o[1]) : r.opts.map(String); }
        r.h = VH;
      } else {
        r.h = GH; r.label = r.type === 'p' ? 'Pointer' : r.type === 'k' ? 'Keys' : r.type === 'l' ? 'LFOs' : (NAMES_A[r.ch.slice(2)] || r.ch.slice(2).replace(/^cfx-/, '').replace(/[-_]/g, ' '));
        r.groups = gestures(r);
      }
    });
    return rows;
  }
  function gestures(r) {                          // a press and its release (pointer, key, pad) belong together: one bar
    const out = [], open = {};
    r.items.forEach((L) => {
      let key = null, start = false, end = false;
      if (L[1] === 'p') { key = 'p' + (L[7] || 0); start = L[2] === 'pointerdown'; end = L[2] === 'pointerup' || L[2] === 'pointercancel'; }
      else if (L[1] === 'k') { key = 'k' + L[4]; start = L[2] === 'keydown'; end = L[2] === 'keyup'; }
      else if (L[1] === 'a' && /^gx:/.test(L[2])) { key = 'g' + (L[3] && L[3].key); start = L[2] === 'gx:down'; end = L[2] === 'gx:up'; }
      if (key && open[key] && !start) { open[key].items.push(L); open[key].t1 = L[0]; if (end) delete open[key]; return; }
      if (L[1] === 'p' && !start && !end) {            // hover moves: joined while they come close together
        const g = open.hover; if (g && L[0] - g.t1 < 0.25) { g.items.push(L); g.t1 = L[0]; return; }
        open.hover = { items: [L], t0: L[0], t1: L[0], soft: true }; out.push(open.hover); return;
      }
      const g = { items: [L], t0: L[0], t1: L[0] }; out.push(g);
      if (key && start) open[key] = g;
    });
    return out;
  }
  function drawAuto() {
    const lab = $('alab'), ain = $('ain'); if (!lab) return;
    D.body.classList.toggle('auto', AUTO);
    if (!AUTO || MINI) { D.documentElement.style.removeProperty('--tl'); return; }
    const sc = P && P.scenes[sel];
    lab.innerHTML = ''; ain.innerHTML = '';
    AROWS = sc ? rowsOf(sc) : [];
    if (!AROWS.length) {
      const n = D.createElement('div'); n.className = 'anote';
      n.textContent = !sc ? 'Pick a scene to see what was recorded in it.' : 'Nothing recorded in “' + sc.name + '” yet. Turn on Record (the red dot at the left of the timeline), play, and change things: each control you touch gets a lane here.';
      ain.appendChild(n); lab.appendChild(Object.assign(D.createElement('div'), { className: 'alr', style: 'height:40px' }));
    }
    const x0 = sc ? startOf(sel) * ppb : 0, w = sc ? Math.max(4, sc.bars * 4 * ppb) : 0, dpr = Math.min(2, devicePixelRatio || 1);
    let y = 0;
    AROWS.forEach((r, ri) => {
      const l = D.createElement('div'); l.className = 'alr'; l.style.height = r.h + 'px';
      const nm = D.createElement('span'); nm.textContent = r.label; nm.title = r.label + ': click to select all of it'; nm.addEventListener('click', () => { SELA.clear(); r.items.forEach((L) => SELA.add(L)); repaint(); });
      const x = D.createElement('button'); x.type = 'button'; x.className = 'ax'; x.innerHTML = '&times;'; x.title = 'Forget this lane';
      x.addEventListener('click', () => {
        if (!x.classList.contains('arm')) { x.classList.add('arm'); x.textContent = 'Clear?'; setTimeout(() => { if (x.isConnected) { x.classList.remove('arm'); x.innerHTML = '&times;'; } }, 2500); return; }
        undoPush(sc); const kill = new Set(r.items); sc.lanes = sc.lanes.filter((L) => !kill.has(L)); lanesChanged(sc, true);
      });
      l.appendChild(nm); l.appendChild(x); lab.appendChild(l);
      const cv = D.createElement('canvas'); cv.className = 'acv'; cv.style.left = x0 + 'px'; cv.style.top = y + 'px'; cv.style.width = w + 'px'; cv.style.height = (r.h - 4) + 'px';
      const s = Math.min(dpr, 16000 / Math.max(1, w)); cv.width = Math.max(1, Math.round(w * s)); cv.height = Math.round((r.h - 4) * s);
      r.cv = cv; r.s = s; r.top = y; r.w = w; r.sc = sc; ain.appendChild(cv);
      paintRow(r); hookRow(r);
      y += r.h;
    });
    const hd = D.createElement('div'); hd.id = 'ahead'; ain.appendChild(hd);
    ain.style.height = Math.max(40, y) + 'px'; ain.style.width = $('lane').style.width;
    syncAuto(); drawHead();
    // the timeline grows to show the lanes (up to about half the window; then they scroll)
    const want = $('top').offsetHeight + $('insp').offsetHeight + $('track').offsetHeight + 12 + Math.min(Math.max(44, y + 2), Math.max(140, innerHeight * 0.42));
    if (Math.abs((parseFloat(D.documentElement.style.getPropertyValue('--tl')) || 0) - want) > 1) { D.documentElement.style.setProperty('--tl', want + 'px'); dispatchEvent(new Event('resize')); }
  }
  function repaint() { AROWS.forEach((r) => { if (r.cv && r.cv.isConnected) paintRow(r); }); }
  function syncAuto() { const a = $('ain'); if (a) a.style.transform = 'translateX(' + (-$('track').scrollLeft) + 'px)'; }
  const ty = (r, v) => { const H = r.cv.height / r.s - 2 * PAD;
    if (r.kind === 'num') return PAD + (1 - (v - r.lo) / ((r.hi - r.lo) || 1)) * H;
    if (r.kind === 'opt') { const n = r.opts.length, i = r.opts.findIndex((o) => String(o) === String(v)); return PAD + (n < 2 ? 0.5 : 1 - Math.max(0, i) / (n - 1)) * H; }
    return PAD + H / 2; };
  const yv = (r, y) => { const H = r.cv.height / r.s - 2 * PAD, f = Math.max(0, Math.min(1, 1 - (y - PAD) / H));
    if (r.kind === 'num') { let v = r.lo + f * (r.hi - r.lo); const st = r.spec && +r.spec.step; if (st > 0) v = Math.round(v / st) * st; return +(+v).toFixed(5); }
    if (r.kind === 'opt') return r.opts[Math.round(f * (r.opts.length - 1))];
    return null; };
  function paintRow(r, hover) {
    const c = r.cv.getContext('2d'), s = r.s, W = r.w, H = r.cv.height / s;
    c.setTransform(s, 0, 0, s, 0, 0); c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,255,255,.035)'; c.beginPath(); c.roundRect ? c.roundRect(0, 0, W, H, 6) : c.rect(0, 0, W, H); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.06)'; c.lineWidth = 1;
    for (let b = 4; b < W / ppb; b += 4) { const x = Math.round(b * ppb) + 0.5; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
    if (r.type === 'v') {
      const pts = r.items, init = r.sc.state && r.sc.state.values ? r.sc.state.values[r.k] : undefined;
      if (r.kind === 'color') {
        pts.forEach((L, i) => { const x = L[0] * ppb, x2 = i + 1 < pts.length ? pts[i + 1][0] * ppb : W; c.fillStyle = String(L[3]); c.fillRect(x, PAD + 6, Math.max(1, x2 - x), H - 2 * PAD - 12); });
      } else {
        c.strokeStyle = '#ffad66'; c.lineWidth = 1.5; c.beginPath();
        let started = false;
        if (init !== undefined && pts.length && (r.kind !== 'num' || typeof init === 'number')) { c.save(); c.setLineDash([3, 3]); c.globalAlpha = 0.5; c.beginPath(); c.moveTo(0, ty(r, init)); c.lineTo(pts[0][0] * ppb, ty(r, init)); c.stroke(); c.restore(); c.beginPath(); }
        pts.forEach((L, i) => { const x = L[0] * ppb, yy = ty(r, L[3]); if (!started) { c.moveTo(x, yy); started = true; } else c.lineTo(x, yy); const x2 = i + 1 < pts.length ? pts[i + 1][0] * ppb : W; c.lineTo(x2, yy); });
        c.stroke();
        if (r.kind === 'opt') {                    // the choice's name where it changes, when there is room
          c.fillStyle = 'rgba(255,255,255,.55)'; c.font = '10px system-ui, sans-serif'; let lastX = -1e9;
          pts.forEach((L) => { const x = L[0] * ppb; if (x - lastX < 50) return; lastX = x; const i = r.opts.findIndex((o) => String(o) === String(L[3])); c.fillText(r.optName[i] || String(L[3]), x + 4, Math.min(H - 3, ty(r, L[3]) + (ty(r, L[3]) < H / 2 ? 12 : -4))); });
        }
      }
      let lastX = -9;
      pts.forEach((L) => { const x = L[0] * ppb, on = SELA.has(L); if (!on && x - lastX < 2.5) return; lastX = x;
        c.beginPath(); c.arc(x, r.kind === 'color' ? H / 2 : ty(r, L[3]), on ? 3.6 : 2.4, 0, Math.PI * 2); c.fillStyle = on ? '#fff' : r.kind === 'color' ? 'rgba(255,255,255,.8)' : '#ffad66'; c.fill();
        if (r.kind === 'color') { c.strokeStyle = '#000'; c.lineWidth = 1; c.stroke(); } });
      if (hover) { const t = r.spec && r.spec.txt ? r.spec.txt(hover[3]) : String(hover[3]); const x = hover[0] * ppb, yy = r.kind === 'color' ? H / 2 : ty(r, hover[3]);
        c.font = '11px system-ui, sans-serif'; const tw = c.measureText(t).width + 10, bx = Math.min(W - tw - 2, Math.max(2, x + 8)), by = Math.max(2, Math.min(H - 18, yy - 9));
        c.fillStyle = 'rgba(20,20,22,.92)'; c.fillRect(bx, by, tw, 18); c.fillStyle = '#fff'; c.fillText(t, bx + 5, by + 13); }
    } else {
      r.groups.forEach((g) => { const x = g.t0 * ppb, w = Math.max(3, (g.t1 - g.t0) * ppb), on = g.items.some((L) => SELA.has(L));
        c.fillStyle = on ? '#fff' : g.soft ? 'rgba(255,255,255,.18)' : r.type === 'a' ? '#ffad66' : 'rgba(255,255,255,.5)';
        c.beginPath(); c.roundRect ? c.roundRect(x, H / 2 - 5, w, 10, 3) : c.rect(x, H / 2 - 5, w, 10); c.fill(); });
    }
    if (r.box) { c.fillStyle = 'rgba(255,255,255,.08)'; c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1; const b = r.box; c.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); c.strokeRect(b[0] + .5, b[1] + .5, b[2] - b[0], b[3] - b[1]); }
    if (r.draw && r.draw.length > 1) { c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); r.draw.forEach((p, i) => (i ? c.lineTo(p[0] * ppb, ty(r, p[1])) : c.moveTo(p[0] * ppb, ty(r, p[1])))); c.stroke(); }
  }
  function hitRow(r, x, y) {                      // the point or bar under (x, y)
    if (r.type === 'v') { let best = null, bd = 64;
      r.items.forEach((L) => { const dx = L[0] * ppb - x, dy = (r.kind === 'color' ? r.cv.height / r.s / 2 : ty(r, L[3])) - y, d = dx * dx + dy * dy * 0.5; if (d < bd) { bd = d; best = L; } });
      return best ? [best] : null; }
    const g = r.groups.find((g) => x >= g.t0 * ppb - 4 && x <= Math.max(g.t0 * ppb + 3, g.t1 * ppb) + 4);
    return g ? g.items : null;
  }
  function hookRow(r) {
    const cv = r.cv, sc = r.sc, len = sc.bars * 4;
    const at = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    cv.addEventListener('mousemove', (e) => { if (r.drag) return; const [x, y] = at(e), h = hitRow(r, x, y); cv.style.cursor = h ? 'grab' : e.metaKey || e.ctrlKey ? 'crosshair' : 'default'; if (r.type === 'v') paintRow(r, h ? h[0] : null); });
    cv.addEventListener('mouseleave', () => { if (!r.drag) paintRow(r); });
    cv.addEventListener('dblclick', (e) => {
      if (r.type !== 'v') return; const [x, y] = at(e); if (hitRow(r, x, y)) return;
      const t = Math.max(0, Math.min(len, x / ppb));
      let v = yv(r, y); if (r.kind === 'color') { const prev = r.items.filter((L) => L[0] <= t).pop() || r.items[0]; v = prev[3]; }
      undoPush(sc); const L = [+t.toFixed(4), 'v', r.k, v]; sc.lanes.push(L); SELA.clear(); SELA.add(L); lanesChanged(sc);
    });
    cv.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return; e.preventDefault(); D.activeElement && D.activeElement.blur && D.activeElement.blur();
      const [x, y] = at(e), h = hitRow(r, x, y);
      if (h && e.altKey) { undoPush(sc); const kill = new Set(h); sc.lanes = sc.lanes.filter((L) => !kill.has(L)); h.forEach((L) => SELA.delete(L)); lanesChanged(sc, true); return; }
      cv.setPointerCapture(e.pointerId);
      if (h) {                                     // move what is picked
        if (!h.some((L) => SELA.has(L))) { if (!e.shiftKey) SELA.clear(); h.forEach((L) => SELA.add(L)); }
        const mine = [...SELA].filter((L) => sc.lanes.includes(L)), orig = new Map(mine.map((L) => [L, [L[0], L[3]]])), anchor = h[0], a0 = anchor[0];
        let moved = false; r.drag = true; undoPush(sc);
        const mv = (ev) => {
          const [x2, y2] = at(ev); let dt = (x2 - x) / ppb; if (Math.abs(x2 - x) + Math.abs(y2 - y) > 2) moved = true;
          if (ev.shiftKey) dt = Math.round((a0 + dt) * 4) / 4 - a0;
          const lo = Math.min(...mine.map((L) => orig.get(L)[0])), hi = Math.max(...mine.map((L) => orig.get(L)[0]));
          dt = Math.max(-lo, Math.min(len - hi, dt));
          const vertical = r.type === 'v' && (r.kind === 'num' || r.kind === 'opt');
          mine.forEach((L) => { const o = orig.get(L); L[0] = +(o[0] + dt).toFixed(4);
            if (vertical && L[1] === 'v' && L[2] === r.k) {
              if (r.kind === 'num') { const H = cv.height / r.s - 2 * PAD; let v = o[1] - (y2 - y) / H * (r.hi - r.lo); if (r.spec && isFinite(r.spec.min)) v = Math.max(r.spec.min, Math.min(r.spec.max, v)); const st = r.spec && +r.spec.step; if (st > 0) v = Math.round(v / st) * st; L[3] = +(+v).toFixed(5); }
              else { const n = r.opts.length, i0 = r.opts.findIndex((q) => String(q) === String(o[1])), H = cv.height / r.s - 2 * PAD, i = Math.max(0, Math.min(n - 1, Math.round(i0 - (y2 - y) / H * (n - 1)))); L[3] = r.opts[i]; }
            } });
          paintRow(r, r.type === 'v' ? anchor : null);
        };
        const up = () => { cv.removeEventListener('pointermove', mv); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); r.drag = false;
          if (!moved) { if (!e.shiftKey) { SELA.clear(); h.forEach((L) => SELA.add(L)); } repaint(); return; }
          lanesChanged(sc); };
        cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && r.type === 'v' && r.kind !== 'color') {     // draw
        r.draw = [[Math.max(0, Math.min(len, x / ppb)), yv(r, y)]]; r.drag = true;
        const mv = (ev) => { const [x2, y2] = at(ev); r.draw.push([Math.max(0, Math.min(len, x2 / ppb)), yv(r, y2)]); paintRow(r); };
        const up = () => { cv.removeEventListener('pointermove', mv); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); r.drag = false;
          const d = r.draw; r.draw = null; if (d.length < 2) { paintRow(r); return; }
          const t0 = Math.min(...d.map((p) => p[0])), t1 = Math.max(...d.map((p) => p[0]));
          undoPush(sc);
          const held = (r.items.filter((L) => L[0] <= t1).pop() || [])[3];
          const after = r.items.some((L) => L[0] > t1);
          sc.lanes = sc.lanes.filter((L) => !(L[1] === 'v' && L[2] === r.k && L[0] >= t0 && L[0] <= t1));
          const slot = {}; d.slice().sort((p, q) => p[0] - q[0]).forEach((p) => { slot[Math.round(p[0] * 16)] = p; });
          let last; Object.keys(slot).map(Number).sort((a, b) => a - b).forEach((k) => { const p = slot[k]; if (p[1] === last) return; last = p[1]; sc.lanes.push([+(k / 16).toFixed(4), 'v', r.k, p[1]]); });
          if (after && held !== undefined && held !== last && t1 + 1 / 32 < len) sc.lanes.push([+(t1 + 1 / 32).toFixed(4), 'v', r.k, held]);
          SELA.clear(); lanesChanged(sc); };
        cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
        return;
      }
      // empty space: drag a box to pick several (Shift adds)
      if (!e.shiftKey) { SELA.clear(); repaint(); }
      r.box = [x, y, x, y]; r.drag = true; paintRow(r);
      const mv = (ev) => { const [x2, y2] = at(ev); r.box = [Math.min(x, x2), Math.min(y, y2), Math.max(x, x2), Math.max(y, y2)]; paintRow(r); };
      const up = () => { cv.removeEventListener('pointermove', mv); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); r.drag = false;
        const b = r.box; r.box = null;
        if (r.type === 'v') r.items.forEach((L) => { const px = L[0] * ppb, py = r.kind === 'color' ? cv.height / r.s / 2 : ty(r, L[3]); if (px >= b[0] && px <= b[2] && (b[3] - b[1] < 4 || (py >= b[1] && py <= b[3]))) SELA.add(L); });
        else r.groups.forEach((g) => { if (g.t1 * ppb >= b[0] && g.t0 * ppb <= b[2]) g.items.forEach((L) => SELA.add(L)); });
        repaint(); };
      cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    });
  }
  $('track').addEventListener('scroll', syncAuto);
  D.body.classList.toggle('auto', AUTO);
  addEventListener('keydown', (e) => {
    if (!AUTO || MINI || (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) return;
    const sc = P && P.scenes[sel]; if (!sc) return;
    if (!SELA.size || !sc.lanes) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); undoPush(sc); sc.lanes = sc.lanes.filter((L) => !SELA.has(L)); SELA.clear(); lanesChanged(sc, true); }
    else if (e.key === 'Escape') { SELA.clear(); repaint(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault(); const d = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 0.25), mine = sc.lanes.filter((L) => SELA.has(L)), len = sc.bars * 4;
      if (!mine.length) return; const lo = Math.min(...mine.map((L) => L[0])), hi = Math.max(...mine.map((L) => L[0])), dd = Math.max(-lo, Math.min(len - hi, d));
      undoPush(sc); mine.forEach((L) => { L[0] = +(L[0] + dd).toFixed(4); }); lanesChanged(sc);
    }
  }, true);
  D.body.classList.toggle('mini', MINI);
  { let q = 0; new ResizeObserver(() => { if (q) return; q = requestAnimationFrame(() => { q = 0; if (P) drawAll(true); }); }).observe($('tl')); }   // the timeline slides (fold, the panels): redraw as its size changes
  // the project's Record and Mute (the timeline's header); the experiment's own Pause plays the project too
  let MUTED = false;
  function toggleRec() { ARM = !ARM; if (!ARM) recStop(); else if (playing && blockI >= 0) recStart(blockI); drawTop(); }
  function toggleMute() { MUTED = !MUTED; INST.forEach((x) => muteCopy(x)); const g = song(); if (g) g.mute(MUTED); }
  /* the project's song (left panel › Sound): it plays along with the timeline from its start, and its waveform lies under the scenes */
  let waveKey = '';
  const songBars = () => { const g = song(); return g && g.has() && g.duration() ? Math.ceil(g.duration() / spb()) / 4 : 0; };   // whole beats
  function songFollow() {
    const g = song(), has = !!(g && g.has() && g.duration());
    D.body.classList.toggle('song', has);
    if (!g) return;
    // a new song in a project of one scene: the scene runs the song's length
    if (has) { const k = (g.name || '') + ':' + g.duration().toFixed(2); if (P.songFit !== k) { const first = P.songFit === undefined; P.songFit = k;
      if (!first && P.scenes.length === 1) { P.scenes[0].bars = songBars(); P.scenes[0].trb = Math.min(P.scenes[0].trb, P.scenes[0].bars * 4); drawAll(); }
      save(); } }
    const st = g.follow(pos * spb(), playing); if (playing && st != null) pos = Math.max(0, st / spb());   // while the song plays, the timeline keeps to it (it never jumps the song)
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
      if (trOf(sel) === 'glitch') {               // the look of this glitch cut: a glitch recipe, or every effect as the pads play them
        const rs = recipes(), lk = s.gl !== undefined ? s.gl : P.gl, cur = lk ? lk.name : '';
        const opts = [['', 'Every effect']].concat(rs.map((r) => [r.name, r.name]));
        if (cur && !rs.some((r) => r.name === cur)) opts.push([cur, cur + ' (kept)']);
        el.appendChild(lab('look')); el.appendChild(pick(opts, cur, (v) => { const r = rs.find((x) => x.name === v); s.gl = v ? (r ? { name: r.name, v: clone(r.v) } : lk) : null; save(); drawInsp(); }, 'Glitch cut look'));
        el.lastChild.title = 'The look of this glitch cut: a glitch recipe (saved in an experiment\'s Layers tab, copied into the project), or every effect as the pads play them.';
      }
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
  function drawAll(quick) { if (!P) return; layout(); drawRuler(); drawBlocks(); if (!quick) { drawTop(); drawInsp(); } drawAuto(); drawHead(); }
  addEventListener('resize', () => drawAll(true));

  /* ------------------------------------------------ menus */
  const menu = $('menu');
  function showMenu(anchor, html, wire) {
    menu.innerHTML = html; menu.classList.toggle('gal', html.startsWith('<div class="galh">')); menu.hidden = false;
    const r = anchor.getBoundingClientRect(), mh = menu.offsetHeight, mw = menu.offsetWidth;
    menu.style.left = Math.max(8, Math.min(innerWidth - mw - 8, r.left)) + 'px'; menu.style.top = Math.max(8, r.top - mh - 6) + 'px';
    wire(menu);
  }
  D.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target)) menu.hidden = true; }, true);
  function addMenu(anchor) {
    // a gallery: each experiment's thumbnail, its name and tags (as the gallery page shows them)
    showMenu(anchor, '<div class="galh">Add a scene</div><div class="galg">' + EXP.map((x) => '<button data-s="' + esc(x.slug) + '"><span class="gi"><img src="../experiments/' + encodeURIComponent(x.slug) + '/thumb.jpg" alt="" loading="lazy" onload="this.classList.add(\'ok\')"></span><b>' +
      esc(x.title.replace(/^Confluence\s+/, '')) + '</b><small>' + esc((x.tags || []).join(', ')) + '</small></button>').join('') + '</div>', (m) => {
      m.querySelectorAll('.galg button').forEach((b) => b.addEventListener('click', () => {
        menu.hidden = true; keep();
        const slug = b.dataset.s, n = P.scenes.filter((x) => x.slug === slug).length + 1;
        // the first scene of a project takes the whole of it: the song's length if there is one, else 16 bars
        const s = { id: uid(), name: expTitle(slug) + ' ' + n, slug, bars: P.scenes.length ? 8 : songBars() || 16, tr: 'cut', trb: 2, rate: 0.25, state: null };
        const at = sel >= 0 ? sel + 1 : P.scenes.length; P.scenes.splice(at, 0, s); save(); select(at);
        say('Change it in its panel: while stopped, what you change stays with the scene.');
      }));
    });
  }
  function projAct(a, id) {                         // New, Export, Import (left panel › Project); Duplicate, Delete (icons on a project's line)
    keep(); save(true);
    const Q = id && id !== P.id ? all().find((x) => x.id === id) : P; if (!Q) return;
    if (a === 'new') { const p = fresh(); putAll([p].concat(all())); go(p.id); }
        else if (a === 'dup') { const p = clone(Q); p.id = uid(); p.name = Q.name + ' copy'; const l = all(), i = l.findIndex((x) => x.id === Q.id); l.splice(i + 1, 0, p); putAll(l); go(p.id); }
        else if (a === 'exp') { const u = URL.createObjectURL(new Blob([JSON.stringify({ format: 'confluence-project', version: 1, project: P }, null, 1)], { type: 'application/json' })); const x = D.createElement('a'); x.href = u; x.download = P.name.replace(/[^\w\- ]+/g, '') + '.project.json'; x.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
        else if (a === 'imp') { const i = D.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.style.display = 'none'; D.body.appendChild(i);
          i.addEventListener('change', () => { const f = i.files[0]; i.remove(); if (!f) return; f.text().then((t) => { const j = JSON.parse(t), p = j.project || j; if (!p || !Array.isArray(p.scenes)) throw new Error('no'); p.id = uid(); putAll([p].concat(all())); go(p.id); }).catch(() => say('That file is not a project.')); });
          i.click(); }
        else if (a === 'del') { if (confirm('Delete “' + Q.name + '”? This cannot be undone.')) { putAll(all().filter((x) => x.id !== Q.id)); if (Q === P) go((all()[0] || {}).id || ''); else drawLeft(); } }
  }
  addEventListener('keydown', (e) => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); setPlay(!playing); }
  });

  /* ------------------------------------------------ history: one for the whole project (left panel › History; Cmd/Ctrl-Z here or in
     any experiment). A step is the project as it was: scenes, their settings, lengths, ways in, automation, tempo, effects. */
  const HIST = []; let hpos = -1, hT = 0, hMute = false, hFold = 0;
  const snapOf = () => JSON.stringify(Object.assign({}, P, { edited: 0, ui: 0, render: 0, songFit: 0 }));
  function histNote() { if (hMute || RND || !P) return; clearTimeout(hT); hT = setTimeout(histCommit, 700); }
  function histCommit() {
    clearTimeout(hT); if (!P || RND) return;
    const s = snapOf(), cur = HIST[hpos];
    if (cur && cur.s === s) return;
    if (!cur) { HIST.push({ label: 'Opened ' + P.name, s }); hpos = 0; drawHist(); return; }
    if (performance.now() < hFold) { cur.s = s; return; }      // what settles by itself just after an undo is part of it
    let a = null, bb = null; try { a = JSON.parse(cur.s); bb = JSON.parse(s); } catch (e) {}
    if (a && bb) {                                             // a scene's settings taken in for the first time (as the experiment starts): not a step
      a.scenes.forEach((x) => { const y = bb.scenes.find((z) => z.id === x.id); if (y && !x.state && y.state) x.state = y.state; });
      if (JSON.stringify(a) === s) { cur.s = s; return; }
    }
    let label = 'Change'; try { label = histLabel(JSON.parse(cur.s), bb); } catch (e) {}
    HIST.splice(hpos + 1); HIST.push({ label, s }); if (HIST.length > 150) HIST.shift();
    hpos = HIST.length - 1; drawHist();
  }
  function histGo(i, tell) {
    keep(); histCommit();
    i = Math.max(0, Math.min(HIST.length - 1, i)); if (i === hpos) return;
    const was = hpos; hpos = i;
    const o = JSON.parse(HIST[i].s);
    recStop(); endMorph(); endGlitch(); SELA.clear();
    hMute = true;
    P = Object.assign(o, { id: P.id, ui: P.ui, render: P.render, edited: Date.now() });
    sel = P.scenes.length ? Math.max(0, Math.min(sel, P.scenes.length - 1)) : -1;
    INST.forEach((x) => { x.scene = null; });
    save(); D.title = P.name + ' · Project';
    if (playing) { blockI = -1; advance(Math.min(pos, Math.max(0, total() - 1e-6))); } else showAt(pos);
    drawAll(); hMute = false; hFold = performance.now() + 1500;
    drawHist();
    if (tell) say(i < was ? 'Undo: ' + HIST[was].label : 'Redo: ' + HIST[i].label);
  }
  const projUndo = () => histGo(hpos - 1, true), projRedo = () => histGo(hpos + 1, true);
  function histLabel(a, b) {
    const J = JSON.stringify, txt = (slug, k, v) => { const sp = specOf(slug, k); return [sp ? sp.label : k, sp && sp.txt ? sp.txt(v) : String(v)]; };
    if (a.name !== b.name) return 'Project name';
    if (+a.tempo !== +b.tempo) return 'Tempo ' + b.tempo + ' BPM';
    if (J(a.gl) !== J(b.gl)) return 'Glitch cuts: ' + (b.gl ? b.gl.name : 'every effect');
    if (J(a.fx) !== J(b.fx)) {
      if (a.fx && b.fx && a.fx.name === b.fx.name) { const ks = Object.keys(b.fx.v).filter((k) => J(a.fx.v[k]) !== J(b.fx.v[k])); const sl = (UI || FRONT || {}).slug;
        if (ks.length) { const t = txt(sl, ks[0], b.fx.v[ks[0]]); return 'Effects: ' + t[0] + (ks.length > 1 ? ' and ' + (ks.length - 1) + ' more' : ' ' + t[1]); } }
      return 'Effects: ' + (b.fx ? b.fx.name : 'each scene\'s own');
    }
    const ia = a.scenes.map((s) => s.id), ib = b.scenes.map((s) => s.id);
    if (ib.length > ia.length) { const s = b.scenes.find((x) => !ia.includes(x.id)); return 'Added ' + (s ? s.name : 'a scene'); }
    if (ib.length < ia.length) { const s = a.scenes.find((x) => !ib.includes(x.id)); return 'Deleted ' + (s ? s.name : 'a scene'); }
    if (J(ia) !== J(ib)) { const s = b.scenes.find((x, i) => ia[i] !== x.id); return 'Moved ' + (s ? s.name : 'a scene'); }
    for (const s of b.scenes) {
      const o = a.scenes.find((x) => x.id === s.id); if (!o || J(o) === J(s)) continue;
      const n = s.name;
      if (o.name !== s.name) return 'Renamed ' + o.name + ' to ' + s.name;
      if (o.bars !== s.bars) return n + ': length ' + fmtLen(s.bars);
      if (o.tr !== s.tr || o.trb !== s.trb || o.rate !== s.rate) return n + ': way in';
      if (J(o.gl) !== J(s.gl)) return n + ': glitch cut look ' + (s.gl ? s.gl.name : 'every effect');
      if (!!o.ownFx !== !!s.ownFx) return n + ': ' + (s.ownFx ? 'its own effects' : 'the project\'s effects');
      if (J(o.lanes) !== J(s.lanes)) return n + ': automation';
      const va = (o.state && o.state.values) || {}, vb = (s.state && s.state.values) || {};
      const ks = Object.keys(Object.assign({}, va, vb)).filter((k) => J(va[k]) !== J(vb[k]));
      if (ks.length) { const t = txt(s.slug, ks[0], vb[ks[0]]); return n + ': ' + t[0] + (ks.length > 1 ? ' and ' + (ks.length - 1) + ' more' : ' ' + t[1]); }
      if (J(o.state && o.state.lfos) !== J(s.state && s.state.lfos)) return n + ': LFOs';
      return n;
    }
    return 'Change';
  }
  // the left panel's History section shows these steps (its own list is the kit's, filled here)
  let HL = null;
  function hookHist() {
    if (!LPEL) return;
    HL = LPEL.querySelector('.ctl-hist');
    const u = LPEL.querySelector('.ctl-undo'), r = LPEL.querySelector('.ctl-redo');
    [[u, projUndo], [r, projRedo]].forEach(([b, fn]) => { if (b) b.addEventListener('click', (e) => { e.stopImmediatePropagation(); e.preventDefault(); fn(); }, true); });
    if (HL) new MutationObserver(() => { if (!HL.firstChild || !HL.firstChild.__mine) drawHist(); }).observe(HL, { childList: true });
    [u, r].forEach((b) => { if (b) new MutationObserver(() => histBtns()).observe(b, { attributes: true, attributeFilter: ['disabled'] }); });
    drawHist();
  }
  function histBtns() {
    const u = LPEL && LPEL.querySelector('.ctl-undo'), r = LPEL && LPEL.querySelector('.ctl-redo'); if (!u) return;
    const cu = hpos > 0, cr = hpos < HIST.length - 1;
    if (u.disabled === cu) u.disabled = !cu; if (r.disabled === cr) r.disabled = !cr;
    u.title = cu ? 'Undo ' + HIST[hpos].label : 'Nothing to undo'; r.title = cr ? 'Redo ' + HIST[hpos + 1].label : 'Nothing to redo';
  }
  function drawHist() {
    histBtns();
    if (!HL) return;
    const pop = HL.closest('.ctl-hist-pop'); if (pop && pop.hidden) { if (HL.firstChild && !HL.firstChild.__mine) return; }
    HL.innerHTML = '';
    if (!HIST.length) { const n = D.createElement('div'); n.className = 'ctl-note'; n.textContent = 'Nothing yet.'; n.__mine = true; HL.appendChild(n); return; }
    HIST.forEach((h, i) => {
      const b = D.createElement('button'); b.type = 'button'; b.className = 'ctl-hitem' + (i > hpos ? ' ctl-hfuture' : ''); b.textContent = h.label; b.title = h.label; b.__mine = true;
      if (i === hpos) b.setAttribute('aria-current', 'step');
      b.addEventListener('click', () => histGo(i));
      HL.appendChild(b);
    });
    const c = HL.children[hpos]; if (c) HL.scrollTop = c.offsetTop - HL.clientHeight / 2 + c.offsetHeight / 2;
  }
  addEventListener('keydown', (e) => {               // undo / redo are the project's here too; the search is the experiment's
    const t = e.target; if (t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'range'))) return;
    const z = String(e.key).toLowerCase();
    if ((e.metaKey || e.ctrlKey) && !e.altKey && (z === 'z' || (z === 'y' && e.ctrlKey))) { e.preventDefault(); e.stopImmediatePropagation(); if (z === 'y' || e.shiftKey) projRedo(); else projUndo(); return; }
    if ((z === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) || ((e.metaKey || e.ctrlKey) && z === 'k')) {
      const p = UI && UI.ready && panelOf(UI); if (!p) return;
      e.preventDefault(); e.stopImmediatePropagation(); try { UI.fr.focus(); p.show(); p.find(''); } catch (x) {}
    }
  }, true);

  /* ------------------------------------------------ render: the whole timeline to an MP4
     The copies are loaded driven (?render=drive&w&h&look=same&seed): their clocks only move when stepped from here, so
     every cut, strobe step and glitch lands on its frame, and loading a copy just waits (nothing is missed). */
  const RES = [[720, '720p'], [1080, '1080p'], [1440, '1440p'], [2160, '4K']];
  const ASP = [['window', 'Window'], ['16:9', '16:9'], ['9:16', '9:16'], ['1:1', '1:1'], ['4:5', '4:5'], ['4:3', '4:3'], ['21:9', '21:9'], ['free', 'Free']];
  const ASPV = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1], '4:5': [4, 5], '4:3': [4, 3], '21:9': [21, 9] };
  function vidOf() { return (P.render = Object.assign({ res: 1080, aspect: '16:9', fps: 30, quality: 'good', w: 1920, h: 1080 }, P.render || {})); }
  function vidSize(o) {                          // the video's width and height: a shape and its short side, or the size typed in (Custom, Free)
    const a = ASPV[o.aspect];
    if (o.aspect === 'window') {                 // the space the picture has on this screen, its short side at the resolution
      const st = $('stage'), ww = Math.max(1, (st ? st.clientWidth : innerWidth) - rpw), hh = Math.max(1, innerHeight - ($('tl') ? $('tl').offsetHeight : 0)), sh = o.res === 'custom' ? 1080 : +o.res || 1080;
      return ww >= hh ? [even(sh * ww / hh), even(sh)] : [even(sh), even(sh * hh / ww)]; }
    if (o.res === 'custom' || !a) return [even(+o.w || 1920), even(+o.h || 1080)];
    const short = +o.res || 1080;
    return [even(a[0] >= a[1] ? short * a[0] / a[1] : short), even(a[0] >= a[1] ? short : short * a[1] / a[0])];
  }
  function even(n) { return Math.max(2, Math.round(n / 2) * 2); }
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const driveOf = (x) => { try { return x.fr.contentWindow.Confluence.render.drive; } catch (e) { return null; } };
  let stopR = false;
  function rshow(t, frac) { $('rmsg').textContent = t; if (frac != null) $('rbar').style.width = (Math.max(0, Math.min(1, frac)) * 100).toFixed(1) + '%'; }
  function endRender(msg) {
    { const S_ = song(); if (S_ && S_.replayEnd) S_.replayEnd(); }   // the song listens live again
    RND = null; $('rendering').hidden = true;
    INST.forEach((x) => kill(x)); INST.clear(); front(null); setUI(null); shown = null; pend = null; M = null; GL = null;
    showAt(0); drawAll(); if (msg) say(msg);
  }
  $('rstop').addEventListener('click', () => { stopR = true; });
  // the song's sound for the video file (as kit/render.js does for an experiment): AAC, else Opus; from the timeline's start, as long as the video
  async function soundCodecP(sr, chs) {
    if (!window.AudioEncoder) return null;
    for (const t of [{ codec: 'mp4a.40.2', mux: 'aac', bitrate: 256000 }, { codec: 'opus', mux: 'opus', bitrate: 192000 }]) {
      const c = { codec: t.codec, sampleRate: sr, numberOfChannels: chs, bitrate: t.bitrate };
      try { const r = await AudioEncoder.isConfigSupported(c); if (r.supported) return { enc: c, mux: t.mux }; } catch (e) {}
    }
    return null;
  }
  async function soundEncodeP(muxer, cfg, buf, dur) {
    let err = null; const ae = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => { err = e; } });
    ae.configure(cfg.enc);
    const sr = buf.sampleRate, chs = cfg.enc.numberOfChannels, n = Math.min(buf.length, Math.round(dur * sr)), F = Math.round(sr * 0.01);
    const data = []; for (let c = 0; c < chs; c++) data.push(buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)));
    for (let a = 0; a < n; a += 4096) {
      const len = Math.min(4096, n - a), planar = new Float32Array(len * chs);
      for (let c = 0; c < chs; c++) { planar.set(data[c].subarray(a, a + len), c * len); if (a + len >= n) for (let j = 0; j < len; j++) planar[c * len + j] *= Math.min(1, (n - a - j) / F); }   // a short fade at the end
      const ad = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: len, numberOfChannels: chs, timestamp: Math.round(a * 1e6 / sr), data: planar });
      ae.encode(ad); ad.close(); if (err) throw err;
      await window.Confluence.encoderRoom(ae, 20, nap, () => err);
    }
    await ae.flush(); ae.close(); if (err) throw err;
  }
  async function renderProject(o) {
    keep(); save(true); if (playing) { playing = false; drawTop(); }
    const [W_, H_] = vidSize(o), fps = +o.fps || 30;
    INST.forEach((x) => kill(x)); INST.clear(); front(null); setUI(null); shown = null; pend = null; endMorph(); endGlitch();
    RND = { w: W_, h: H_, fps, seed: 1 + Math.floor(Math.random() * 1e6) }; stopR = false;
    $('rendering').hidden = false; rshow('Getting ready…', 0);
    if (!window.Mp4Muxer) await new Promise((res, rej) => { const sc = D.createElement('script'); sc.src = '../kit/lib/mp4-muxer.js'; sc.onload = res; sc.onerror = () => rej(new Error('the video library did not load')); D.head.appendChild(sc); });
    // the encoder (as the Render tab's)
    const bpp = { small: 0.09, good: 0.18, high: 0.35 }[o.quality] || 0.18, bitrate = Math.round(Math.min(W_ * H_ * fps * bpp, 240e6));
    const mbps = Math.ceil(W_ / 16) * Math.ceil(H_ / 16) * fps, tries = [];
    [[0x28, 245760], [0x2a, 522240], [0x32, 589824], [0x33, 983040], [0x34, 2073600], [0x3c, 4177920], [0x3d, 8355840], [0x3e, 16711680]].forEach((l) => { if (l[1] >= mbps) tries.push({ codec: 'avc1.6400' + l[0].toString(16).padStart(2, '0'), mux: 'avc' }); });
    tries.push({ codec: 'hvc1.1.6.L153.B0', mux: 'hevc' }, { codec: 'hvc1.1.6.L186.B0', mux: 'hevc' });
    let cfg = null;
    for (const t of tries) { const probe = { codec: t.codec, width: W_, height: H_, bitrate, framerate: fps, latencyMode: window.Confluence.encoderMode() }; if (t.mux === 'avc') probe.avc = { format: 'avc' };
      try { const sup = await VideoEncoder.isConfigSupported(probe); if (sup.supported) { cfg = { enc: probe, mux: t.mux }; break; } } catch (e) {} }
    if (!cfg) throw new Error('this browser cannot encode a ' + W_ + ' × ' + H_ + ' video');
    // 2026-12-09 the song: heard offline first (levels and hits a frame, by the song player's own listening), then its sound into the file
    const S_ = song(), dur = total() * spb();
    let SA = null, acfg = null;
    if (S_ && S_.analyse && S_.has && S_.has()) {
      rshow('Listening to the song…', 0);
      try { SA = await S_.analyse(fps, dur); } catch (e) { console.error(e); SA = null; }
      if (SA && SA.buffer) acfg = await soundCodecP(SA.buffer.sampleRate, Math.min(2, SA.buffer.numberOfChannels));
    }
    const mx = { target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: cfg.mux, width: W_, height: H_, frameRate: fps }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' };
    if (acfg) mx.audio = { codec: acfg.mux, sampleRate: acfg.enc.sampleRate, numberOfChannels: acfg.enc.numberOfChannels };
    const muxer = new Mp4Muxer.Muxer(mx);
    let encErr = null;
    const enc = new VideoEncoder({ output: (chunk, meta) => { try { muxer.addVideoChunk(chunk, meta); } catch (e) { encErr = encErr || e; } }, error: (e) => { encErr = e; } });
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
      if (SA) S_.replay(SA.frames[f]);                  // the song's levels and hits at this frame, to every copy (and the project's Events)
      for (const x of INST.values()) { const d = x.ready && driveOf(x); if (!d) continue; if (d.started()) await d.step(dt); else d.idle(dt); }
      comp.draw(layersOf(FRONT), W_, H_);
      const frame = new VideoFrame(out, { timestamp: Math.round(f * 1e6 / fps), duration: Math.round(1e6 / fps) });
      enc.encode(frame, { keyFrame: f % (fps * 2) === 0 }); frame.close();
      await window.Confluence.encoderRoom(enc, 6, nap, () => encErr, W_ * H_);
      if (f % 3 === 0 || f === N - 1) {
        const el = (performance.now() - t1) / 1000, left = el / (f + 1) * (N - f - 1);
        rshow('Rendering ' + W_ + ' × ' + H_ + ' · frame ' + (f + 1) + ' of ' + N + (f > 5 ? ' · ' + Math.floor(left / 60) + ':' + String(Math.round(left % 60)).padStart(2, '0') + ' left' : ''), (f + 1) / N);
        await nap(0);
      }
    }
    rshow('Finishing the file…', 1);
    await enc.flush(); if (encErr) throw encErr;
    if (acfg) await soundEncodeP(muxer, acfg, SA.buffer, dur);
    muxer.finalize();
    const blob = new Blob([muxer.target.buffer], { type: 'video/mp4' }), name = P.name.replace(/[^\w\- ]+/g, '').trim() + ' ' + W_ + 'x' + H_ + '.mp4';
    window.__lastRender = { size: blob.size, frames: N, w: W_, h: H_ };
    const u = URL.createObjectURL(blob), x = D.createElement('a'); x.href = u; x.download = name; x.click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
    endRender('Saved ' + name + ' (' + (blob.size / 1048576).toFixed(1) + ' MB, made in ' + Math.round((performance.now() - t1) / 1000) + ' s).');
  }

  window.__project = { undo: projUndo, redo: projRedo, history: () => HIST.map((h) => h.label), hpos: () => hpos, togglePlay: () => setPlay(!playing), openMacros, lp: () => LP, armed: () => ARM, toggleRec, muted: () => MUTED, toggleMute, get: () => P, pos: () => pos, playing: () => playing, inst: INST, front: () => FRONT, ui: () => UI, shown: () => shown, setPlay, showAt, select, glitch: () => GL };   // for tests
  fetch('../experiments.json').then((r) => r.json()).then((l) => { EXP = l; }).catch(() => {}).then(() => {
    const q = new URLSearchParams(location.search);
    if (q.has('new')) { const p = fresh(); putAll([p].concat(all())); location.replace('?p=' + p.id); return; }
    open(q.get('p'));
    leftPanel();
    requestAnimationFrame(loop);
  });
})();
