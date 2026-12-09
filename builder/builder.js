/* ======================================================================= builder.js
   The panel builder: an outline of a Confluence panel on the left, the real panel on the right.
   What it saves is a panel spec (see spec.js for the format), written for Claude to turn into code.

   - The spec lives in `spec`. Every tab, group, row and bar item carries an _id (the builder's own,
     left out of what it saves). `sel` is the _id that is selected; its fields open under its line.
   - Each change: the line redraws, the preview reloads (two iframes, swapped once the new one has drawn,
     so it never flashes), the spec is kept in this browser, and a step goes on the undo list.
   - "From an experiment" loads that page in a hidden frame, catches what it passes to createPanel and
     turns it into a spec (functions become words or are kept as code text).
   ======================================================================================= */
(function () {
  'use strict';
  const PB = window.PanelSpec;
  const $ = (s, r) => (r || document).querySelector(s);
  const STORE = 'panel-builder:doc';
  const FOR_CLAUDE =
    'Made in the panel builder (builder/ in the webglexperiments gallery). It describes a Confluence panel. ' +
    'If `from` names a page, rewrite that page\'s createPanel tabs and bar so they match this file: the same tabs, groups, ' +
    'section bands and rows, in this order, with these names. A row whose key (k) is already in the page keeps its code ' +
    '(format, onClick, custom build, anything in `code`) unless a field here says otherwise. Rows marked `new: true` are new: ' +
    'add them, use their value in the scene, and make them do what their `note` says. Controls the page had that are not here ' +
    'were removed: take them out and keep the scene working at their old default. A knob\'s unit, decimals and scale give its ' +
    'format: (value × scale) to that many decimals, then the unit (a unit starting with a letter gets a space first); a `format` ' +
    'string is the page\'s own code, kept as it is. A button\'s `does` says in words what it should do. `note` on anything, and ' +
    '`notes` at the top, are requests from the designer: act on each one and say which you could not. Bar items: icon pause/play/record ' +
    'or none (a word button), `switch: true` means it shows on or off (the kit\'s `on`), `group` is what a right-click opens. ' +
    'The panel uses the quiet look: a knob\'s `look` (circle, line or number) puts its key in createPanel\'s quiet.hero (and quiet.line ' +
    'or quiet.value); a tab\'s `tint` is its colour, given by quiet.tint (tabs without one keep the kit\'s colour for their place). ' +
    'A choice may carry `seg: true` (a segmented picker under its name), `shapes: true` (picture shapes as icons) or `list: true` (one ' +
    'name per line, like the presets); a group with `flat: true` has no heading. ' +
    'Presets, Sound, the FX tabs (Layers, Rhythm, Datamosh, Grid, the glitch families, Tracker), Glow and Render are added by the kit and are not listed. Change the page\'s storageKey when keys are ' +
    'renamed or removed. If `from` is empty, this is a new experiment: start from templates/experiment.html.';

  let spec = null, sel = null, mode = 'outline';
  let seq = 0;
  const nid = () => 'i' + (++seq).toString(36) + Math.random().toString(36).slice(2, 5);
  let experiments = [];

  /* ------------------------------------------------------------------ starting points */
  function example() {
    return {
      title: 'Untitled experiment', from: '', notes: '', lfoTab: 'motion',
      tabs: [
        { id: 'scene', name: 'Scene', new: true, groups: [
          { name: 'Look', open: true, new: true, rows: [
            { k: 'speed', label: 'Moves at', min: 0, max: 3, step: 0.01, value: 1, unit: '×', new: true },
            { k: 'hue', label: 'Hue', min: 0, max: 360, step: 1, value: 200, unit: '°', new: true },
            { k: 'grid', type: 'chips', label: 'Grid', options: [['on', 'On'], ['off', 'Off']], value: 'off', new: true },
          ] },
        ] },
        { id: 'motion', name: 'Motion', new: true, groups: [] },
      ],
      bar: [{ id: 'pause', label: 'Pause', icon: 'pause', key: 'Space', new: true }],
    };
  }
  function blank() {
    return {
      title: 'Untitled experiment', from: '', notes: '', lfoTab: 'motion',
      tabs: [{ id: 'scene', name: 'Scene', new: true, groups: [{ name: 'Look', open: true, new: true, rows: [] }] }, { id: 'motion', name: 'Motion', new: true, groups: [] }],
      bar: [{ id: 'pause', label: 'Pause', icon: 'pause', key: 'Space', new: true }],
    };
  }

  /* ------------------------------------------------------------------ the model */
  function prepare(s) {
    s = JSON.parse(JSON.stringify(s));
    delete s.format; delete s.version; delete s.forClaude;
    s.title = s.title || 'Untitled'; s.notes = s.notes || ''; s.from = s.from || '';
    s.tabs = Array.isArray(s.tabs) ? s.tabs : [];
    s.bar = (Array.isArray(s.bar) ? s.bar : []).map((b) => b === '|' ? { sep: true } : b).filter((b) => b && typeof b === 'object');
    s.tabs.forEach((t) => {
      t._id = t._id || nid(); t.groups = Array.isArray(t.groups) ? t.groups : [];
      t.groups.forEach((g) => {
        g._id = g._id || nid();
        if (g.builtIn) return;
        g.rows = Array.isArray(g.rows) ? g.rows : [];
        g.rows.forEach((r) => {
          r._id = r._id || nid();
          if (!r.new && Array.isArray(r.options) && !r._orig) r._orig = r.options.map((o) => String(o[0]));
        });
      });
    });
    s.bar.forEach((b) => { b._id = b._id || nid(); });
    return s;
  }
  function exported() {
    const o = PB.clean(spec);
    const out = { format: 'confluence-panel', version: 1, forClaude: FOR_CLAUDE, title: o.title, from: o.from || '', notes: o.notes || '' };
    if (o.lfoTab) out.lfoTab = o.lfoTab;
    out.tabs = o.tabs;
    out.bar = (o.bar || []).map((b) => b.sep ? '|' : b);
    if (o.presets) out.presets = o.presets;
    return out;
  }
  const exportText = () => JSON.stringify(exported(), null, 2);

  /* where something is: its object, the array that holds it and, for rows and groups, their tab and group */
  function find(id) {
    for (const t of spec.tabs) {
      if (t._id === id) return { kind: 'tab', obj: t, arr: spec.tabs, tab: t };
      for (const g of t.groups) {
        if (g._id === id) return { kind: 'group', obj: g, arr: t.groups, tab: t };
        if (g.rows) for (const r of g.rows) if (r._id === id) return { kind: 'row', obj: r, arr: g.rows, tab: t, group: g };
      }
    }
    for (const b of spec.bar) if (b._id === id) return { kind: 'bar', obj: b, arr: spec.bar };
    return null;
  }
  function allKeys(except) {
    const ks = [];
    spec.tabs.forEach((t) => t.groups.forEach((g) => (g.rows || []).forEach((r) => {
      if (r !== except && r.k) ks.push(r.k);
      (r.colors || []).forEach((c) => { if (c !== except && c.k) ks.push(c.k); });
    })));
    return ks;
  }
  const camel = (s, d) => {
    const w = String(s || '').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().split(/[\s_-]+/).filter(Boolean);
    const out = w.map((x, i) => i ? x[0].toUpperCase() + x.slice(1).toLowerCase() : x.toLowerCase()).join('').replace(/^\d+/, '');
    return out || d || 'k';
  };
  function uniqueKey(base, except) {
    const used = new Set(allKeys(except)); let k = base, n = 2;
    while (used.has(k)) k = base + n++;
    return k;
  }
  function uniqueTabId(base, except) {
    const used = new Set(spec.tabs.filter((t) => t !== except).map((t) => t.id).concat(['presets', 'render', 'glitch', 'tracker', '__scenes']));
    let k = base, n = 2; while (used.has(k)) k = base + n++;
    return k;
  }

  /* ------------------------------------------------------------------ changes, undo, keeping */
  const hist = []; let hi = -1, histT = 0, saveT = 0, pvT = 0;
  function changed(opts) {
    opts = opts || {};
    if (opts.full) render(); else if (opts.line) redrawLine(opts.line);
    clearTimeout(saveT); saveT = setTimeout(save, 300);
    clearTimeout(histT); histT = setTimeout(commit, 400);
    clearTimeout(pvT); pvT = setTimeout(rebuild, opts.now ? 0 : 220);
    if (mode === 'json' && !opts.fromJson) $('#jsonText').value = exportText();
    $('#docTitle').value = spec.title;
    showFrom();
  }
  function commit() {     // a step only when the panel itself changed, not the selection
    const s = JSON.stringify(spec);
    if (hist[hi] && hist[hi].s === s) { hist[hi].sel = sel; return; }
    hist.splice(hi + 1); hist.push({ s, sel }); if (hist.length > 200) hist.shift();
    hi = hist.length - 1; histButtons();
  }
  function travel(d) {
    clearTimeout(histT); commit();
    const to = hi + d; if (to < 0 || to >= hist.length) return;
    hi = to; spec = JSON.parse(hist[hi].s); sel = hist[hi].sel && find(hist[hi].sel) ? hist[hi].sel : null;
    histButtons(); render(); save(); rebuild();
    if (mode === 'json') $('#jsonText').value = exportText();
    $('#docTitle').value = spec.title; showFrom();
  }
  function histButtons() { $('#undoBtn').disabled = hi <= 0; $('#redoBtn').disabled = hi >= hist.length - 1; }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(spec)); } catch (e) {} }
  function load(s, why) {
    spec = prepare(s); sel = null;
    hist.length = 0; hi = -1; commit();
    $('#docTitle').value = spec.title; showFrom();
    render(); outline.scrollTop = 0; save();
    pv.tab = spec.tabs[0] ? spec.tabs[0].id : null; pv.scroll = 0; rebuild();
    if (mode === 'json') $('#jsonText').value = exportText();
    if (why) toast(why);
  }
  function showFrom() {
    const m = /experiments\/([^/]+)\//.exec(spec.from || ''), e = m && experiments.find((x) => x.slug === m[1]);
    $('#docFrom').textContent = spec.from ? 'from ' + (e ? e.title : spec.from) : 'new panel';
  }

  /* ------------------------------------------------------------------ pictures */
  const G = {
    knob: '<path d="M6.3 17.7a8 8 0 1 1 11.4 0"/><path d="M12 12l3.2-3.2"/>',
    chips: '<rect x="2.5" y="8" width="5.5" height="8" rx="2"/><rect x="9.25" y="8" width="5.5" height="8" rx="2"/><rect x="16" y="8" width="5.5" height="8" rx="2"/>',
    switch: '<rect x="3" y="7" width="18" height="10" rx="5"/><circle cx="16" cy="12" r="2.6"/>',
    color: '<circle cx="8.5" cy="12" r="4"/><circle cx="15.5" cy="12" r="4"/>',
    text: '<path d="M6 7h12M12 7v11"/>',
    sub: '<path d="M4 9h16M4 15h9"/>',
    note: '<path d="M5 7h14M5 11h14M5 15h9"/>',
    buttons: '<rect x="3.5" y="7.5" width="17" height="9" rx="3"/>',
    custom: '<path d="M9 6l-4 6 4 6M15 6l4 6-4 6"/>',
    builtin: '<path d="M3 12c2-5 4-5 6 0s4 5 6 0 4-5 6 0"/>',
    group: '<path d="M7 9l5 5 5-5"/>',
    bar: '<rect x="3" y="8" width="18" height="8" rx="4"/>',
    sep: '<path d="M12 6v12"/>',
    tab: '<path d="M4 18V8a2 2 0 0 1 2-2h4l2 3h6a2 2 0 0 1 2 2v7"/>',
  };
  const glyph = (k) => '<span class="glyph"><svg viewBox="0 0 24 24">' + (G[k] || G.knob) + '</svg></span>';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NAMES = { knob: 'Knob', chips: 'Choice', switch: 'Switch', color: 'Colours', text: 'Text field', sub: 'Section', note: 'Note', buttons: 'Buttons', custom: 'Custom block', builtin: 'Built-in group' };
  const BUILTINS = { lfo: 'Tempo & LFOs', triggers: 'Triggers', views: 'Views' };

  function rowName(r, kind) {
    if (kind === 'sub' || kind === 'note') return r.text || (kind === 'sub' ? 'Section' : 'Note');
    if (kind === 'buttons') return (r.buttons || [r]).map((b) => b.label).join(', ') || 'Buttons';
    if (kind === 'color') return (r.colors || [r]).map((c) => c.label || c.k).join(', ');
    return r.label || r.k || NAMES[kind];
  }
  function rowSum(r, kind) {
    if (kind === 'knob') { const f = PB.fmtOf(r); try { return f(+r.min || 0) + ' – ' + f(+r.max) + '  ·  ' + f(+r.value); } catch (e) { return ''; } }
    if (kind === 'chips') { const o = (r.options || []).map((p) => p[1]); return o.slice(0, 4).join(' / ') + (o.length > 4 ? ' …' : ''); }
    if (kind === 'switch') { const p = (r.options || []).find((o) => o[0] === r.value); return p ? 'starts ' + p[1] : ''; }
    if (kind === 'color') return (r.colors || [r]).map((c) => '<i style="display:inline-block;width:10px;height:10px;border-radius:50%;margin-left:3px;vertical-align:-1px;background:' + esc(c.value) + '"></i>').join('');
    if (kind === 'text') return r.value ? '“' + r.value + '”' : '';
    if (kind === 'custom') return 'from the page';
    return '';
  }

  /* ------------------------------------------------------------------ the outline */
  const outline = $('#outline');
  function line(id, kind, cls, name, sum, tags, glyphKind) {
    const d = document.createElement('div');
    d.className = 'line ' + cls + (sel === id ? ' sel' : '');
    d.dataset.id = id; d.dataset.kind = kind; d.tabIndex = 0;
    d.draggable = kind !== 'builtinrow';
    d.innerHTML = glyph(glyphKind) + '<span class="name">' + esc(name) + '</span>' + (tags || '') + '<span class="sum">' + (kind === 'row' ? sum : esc(sum)) + '</span>';
    return d;
  }
  function tagsOf(o) {
    let t = '';
    if (o.note) t += '<span class="flag" title="Has a note for Claude"></span>';
    if (o.new && spec.from) t += '<span class="tag">new</span>';
    return t;
  }
  function lineFor(id) {
    const f = find(id); if (!f) return null;
    const o = f.obj;
    if (f.kind === 'tab') return line(id, 'tab', 'tab-line', o.name || o.id, (o.id || '') + (spec.lfoTab === o.id ? '  ·  Tempo & LFOs at its end' : ''), tagsOf(o), 'tab');
    if (f.kind === 'group') {
      if (o.builtIn) return line(id, 'group', 'group-line builtin-line', BUILTINS[o.builtIn] || o.builtIn, 'built in', '<span class="tag muted">kit</span>', 'builtin');
      return line(id, 'group', 'group-line', o.name || 'Group', (o.rows || []).length + ' row' + ((o.rows || []).length === 1 ? '' : 's') + (o.open ? '  ·  open' : ''), tagsOf(o), 'group');
    }
    if (f.kind === 'bar') {
      if (o.sep) return line(id, 'bar', 'bar-line', 'Divider', '', '', 'sep');
      const ic = o.icon ? (typeof o.icon === 'string' && /^(pause|play|record)$/.test(o.icon) ? o.icon + ' icon' : 'icon from code') : 'word';
      return line(id, 'bar', 'bar-line', o.label || 'Action', [o.key, ic, o.switch ? 'on/off' : ''].filter(Boolean).join('  ·  '), tagsOf(o), 'bar');
    }
    const kind = PB.kind(o);
    return line(id, 'row', kind + '-line', rowName(o, kind), rowSum(o, kind), tagsOf(o), kind);
  }
  function redrawLine(id) {
    const old = outline.querySelector('.line[data-id="' + id + '"]'), n = lineFor(id);
    if (old && n) old.replaceWith(n);
  }

  function render() {
    const st = outline.scrollTop;
    outline.innerHTML = '';

    /* the floating bar */
    const bar = block('Floating bar', 'The actions under the picture: Pause first, then words with their keys.');
    const bl = document.createElement('div'); bl.className = 'group'; const blr = document.createElement('div'); blr.className = 'rows'; blr.dataset.list = 'bar';
    spec.bar.forEach((b) => { blr.appendChild(lineFor(b._id)); if (sel === b._id) blr.appendChild(inspector(b._id)); });
    bl.appendChild(blr);
    bl.appendChild(adder([['+ Action', () => addBar(false)], ['+ Divider', () => addBar(true)]]));
    bar.appendChild(bl); outline.appendChild(bar);

    /* the tabs */
    const tabs = block('Tabs', 'Presets comes first; Sound, the FX tabs (Layers, Rhythm, Datamosh, Grid, the glitch effects, Tracker), Glow and Render are added on every page by the kit.');
    spec.tabs.forEach((t) => {
      const tb = document.createElement('div'); tb.className = 'tab';
      tb.appendChild(lineFor(t._id));
      if (sel === t._id) tb.appendChild(wrapInsp(t._id));
      t.groups.forEach((g) => {
        const gb = document.createElement('div'); gb.className = 'group';
        gb.appendChild(lineFor(g._id));
        if (sel === g._id) gb.appendChild(wrapInsp(g._id));
        if (!g.builtIn) {
          const rows = document.createElement('div'); rows.className = 'rows'; rows.dataset.list = g._id;
          g.rows.forEach((r) => { rows.appendChild(lineFor(r._id)); if (sel === r._id) rows.appendChild(inspector(r._id)); });
          gb.appendChild(rows);
          gb.appendChild(adder([['+ Control', (btn) => rowMenu(btn, g)]]));
        }
        tb.appendChild(gb);
      });
      tb.appendChild(adder([['+ Group', (btn) => groupMenu(btn, t)]]));
      tabs.appendChild(tb);
    });
    tabs.appendChild(adder([['+ Tab', addTab]]));
    outline.appendChild(tabs);

    /* notes */
    const nb = block('Notes for Claude', 'Anything about the panel as a whole: what it is for, what to change, what to leave alone.');
    nb.classList.add('notes');
    const ta = document.createElement('textarea'); ta.value = spec.notes || ''; ta.placeholder = 'e.g. Put the colour controls on their own tab, and make Speed slower at the low end.';
    ta.addEventListener('input', () => { spec.notes = ta.value; changed(); });
    nb.appendChild(ta); outline.appendChild(nb);

    outline.scrollTop = st;
  }
  const wrapInsp = (id) => { const w = document.createElement('div'); w.style.padding = '0 4px'; w.appendChild(inspector(id)); return w; };
  function block(title, hint) {
    const b = document.createElement('section'); b.className = 'block';
    b.innerHTML = '<div class="block-head"><h2>' + esc(title) + '</h2></div>' + (hint ? '<p class="hint">' + esc(hint) + '</p>' : '');
    return b;
  }
  function adder(items) {
    const d = document.createElement('div'); d.className = 'add';
    items.forEach(([label, fn]) => { const b = document.createElement('button'); b.className = 'add-btn'; b.textContent = label; b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); }); d.appendChild(b); });
    return d;
  }

  /* ------------------------------------------------------------------ menus */
  let menuEl = null;
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
  function openMenu(anchor, items) {
    closeMenu();
    const m = document.createElement('div'); m.className = 'menu'; m.setAttribute('role', 'menu');
    items.forEach((it) => {
      if (it === '-') { m.appendChild(document.createElement('hr')); return; }
      if (it.label && !it.run) { const l = document.createElement('div'); l.className = 'menu-label'; l.textContent = it.label; m.appendChild(l); return; }
      const b = document.createElement('button'); b.setAttribute('role', 'menuitem');
      b.innerHTML = esc(it.name) + (it.desc ? '<small>' + esc(it.desc) + '</small>' : '');
      b.addEventListener('click', () => { closeMenu(); it.run(); });
      m.appendChild(b);
    });
    document.body.appendChild(m); menuEl = m;
    const r = anchor.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
    m.style.position = 'fixed';
    m.style.left = Math.max(8, Math.min(r.left, innerWidth - mw - 8)) + 'px';
    m.style.top = (r.bottom + mh + 8 < innerHeight ? r.bottom + 6 : Math.max(8, r.top - mh - 6)) + 'px';
    const first = m.querySelector('button'); if (first) first.focus();
  }
  document.addEventListener('pointerdown', (e) => { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }, true);

  /* ------------------------------------------------------------------ adding */
  function rowMenu(btn, g) {
    const add = (r) => { r.new = true; r._id = nid(); g.rows.push(r); sel = r._id; changed({ full: true, now: true }); scrollToSel(); };
    const key = (label) => uniqueKey(camel(label));
    openMenu(btn, [
      { name: 'Knob', desc: 'A number in a range', run: () => add({ k: key('Amount'), label: 'Amount', min: 0, max: 1, step: 0.01, value: 0.5, unit: '', _autoKey: true }) },
      { name: 'Choice', desc: 'One of a few named options', run: () => add({ k: key('Mode'), type: 'chips', label: 'Mode', options: [['soft', 'Soft'], ['hard', 'Hard']], value: 'soft', _autoKey: true }) },
      { name: 'Switch', desc: 'On or off', run: () => add({ k: key('Grid'), type: 'chips', label: 'Grid', options: [['on', 'On'], ['off', 'Off']], value: 'on', _autoKey: true }) },
      { name: 'Colours', desc: 'One or more swatches', run: () => add({ type: 'color', colors: [{ k: key('Colour'), label: 'Colour', value: '#5b8cff', _autoKey: true }] }) },
      { name: 'Text field', desc: 'A word or a line typed in', run: () => add({ k: key('Name'), type: 'text', label: 'Name', value: '', _autoKey: true }) },
      { name: 'Buttons', desc: 'One-off actions in a row', run: () => add({ type: 'buttons', buttons: [{ label: 'Reset', does: '' }] }) },
      '-',
      { name: 'Section', desc: 'A band that starts a new part of the group', run: () => add({ type: 'sub', text: 'Section' }) },
      { name: 'Note', desc: 'A line of small text. First in a group, it becomes the group’s (i)', run: () => add({ type: 'note', text: 'A short note.' }) },
    ]);
  }
  function groupMenu(btn, t) {
    const has = (b) => spec.tabs.some((x) => x.groups.some((g) => g.builtIn === b));
    const add = (g) => { g._id = nid(); t.groups.push(g); sel = g._id; changed({ full: true, now: true }); scrollToSel(); };
    const items = [{ name: 'Group', desc: 'A folding group of controls', run: () => add({ name: 'Group', open: true, new: true, rows: [] }) }];
    const bi = Object.keys(BUILTINS).filter((b) => !has(b));
    if (bi.length) { items.push('-', { label: 'Kit groups, placed here' }); bi.forEach((b) => items.push({ name: BUILTINS[b], run: () => add({ builtIn: b }) })); }
    openMenu(btn, items);
  }
  function addTab() {
    const t = { id: uniqueTabId('tab'), name: 'New tab', new: true, _autoId: true, _id: nid(), groups: [{ name: 'Group', open: true, new: true, rows: [], _id: nid() }] };
    spec.tabs.push(t); sel = t._id; changed({ full: true, now: true }); scrollToSel();
  }
  function addBar(sep) {
    const b = sep ? { sep: true, _id: nid() } : { id: 'action' + (spec.bar.length + 1), label: 'Action', key: '', new: true, _autoId: true, _id: nid() };
    spec.bar.push(b); sel = b._id; changed({ full: true, now: true }); scrollToSel();
  }
  function scrollToSel() {
    requestAnimationFrame(() => { const n = outline.querySelector('.line.sel'); if (n) n.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
  }

  /* ------------------------------------------------------------------ the inspector */
  function inspector(id) {
    const f = find(id), o = f.obj;
    const box = document.createElement('div'); box.className = 'insp';
    box.addEventListener('click', (e) => e.stopPropagation());
    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    const kind = f.kind === 'row' ? PB.kind(o) : f.kind === 'group' && o.builtIn ? 'builtin' : f.kind;
    const title = { tab: 'Tab', group: 'Group', bar: o.sep ? 'Divider' : 'Bar item', builtin: 'Kit group' }[kind] || NAMES[kind];
    box.innerHTML = '<div class="insp-title"><b>' + esc(title) + '</b>' + (o.new && spec.from ? '<span class="tag" style="font-size:10.5px;color:var(--pick)">new</span>' : '') + '<span class="spacer"></span></div>';
    const fields = document.createElement('div'); fields.className = 'fields'; box.appendChild(fields);
    const redraw = () => changed({ line: id });

    const F = {
      text(label, get, set, o2) {
        o2 = o2 || {};
        const w = document.createElement('label'); w.className = 'f' + (o2.span ? ' s' + o2.span : '') + (o2.cls ? ' ' + o2.cls : '');
        const big = o2.area;
        w.innerHTML = '<span>' + esc(label) + '</span>';
        const i = document.createElement(big ? 'textarea' : 'input');
        if (!big) i.type = o2.number ? 'number' : 'text';
        if (o2.number) { i.step = 'any'; i.inputMode = 'decimal'; }
        i.value = get() == null ? '' : get();
        if (o2.placeholder) i.placeholder = o2.placeholder;
        if (o2.readonly) i.readOnly = true;
        i.spellcheck = !o2.code;
        if (o2.code) i.style.fontFamily = 'var(--mono)';
        i.addEventListener('input', () => {
          if (o2.number) { if (i.value.trim() === '' || !isFinite(+i.value)) return; set(+i.value); } else set(i.value);
          (o2.after || redraw)();
        });
        w.appendChild(i);
        if (o2.warn) { const wn = document.createElement('span'); wn.className = 'warn'; w.appendChild(wn); o2.warn(wn); i.addEventListener('input', () => o2.warn(wn)); }
        fields.appendChild(w); return i;
      },
      check(label, get, set, after) {
        const w = document.createElement('label'); w.className = 'check';
        const i = document.createElement('input'); i.type = 'checkbox'; i.checked = !!get();
        i.addEventListener('change', () => { set(i.checked); (after || redraw)(); });
        w.appendChild(i); w.appendChild(document.createTextNode(label)); fields.appendChild(w); return i;
      },
      chips(label, list, get, set, span, after) {
        const w = document.createElement('div'); w.className = 'f' + (span ? ' s' + span : '');
        w.innerHTML = '<span>' + esc(label) + '</span>';
        const cs = document.createElement('div'); cs.className = 'chipset';
        list.forEach(([v, n]) => {
          const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.setAttribute('aria-pressed', String(get() === v));
          b.addEventListener('click', () => { set(v); cs.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); (after || redraw)(); });
          cs.appendChild(b);
        });
        w.appendChild(cs); fields.appendChild(w); return w;
      },
      note(target) {
        F.text('Note for Claude', () => target.note || '', (v) => { if (v) target.note = v; else delete target.note; }, { area: true, cls: 'note', placeholder: 'What should this do, or what should change?' });
      },
      info(html) { const p = document.createElement('p'); p.className = 'hint f'; p.style.margin = '0'; p.innerHTML = html; fields.appendChild(p); return p; },
      colour(label, target, auto) {   // a tab's tint: its own, or the kit's colour for its place
        const w = document.createElement('div'); w.className = 'f s6 tintf';
        w.innerHTML = '<span>' + esc(label) + '</span>';
        const r = document.createElement('div'); r.className = 'tintrow';
        const i = document.createElement('input'); i.type = 'color'; i.value = target.tint || auto();
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = 'Automatic';
        const t = document.createElement('small');
        const show = () => { b.hidden = !target.tint; t.textContent = target.tint ? '' : 'Automatic: the kit gives each tab a colour in turn.'; };
        i.addEventListener('input', () => { target.tint = i.value; show(); changed({ full: true }); });
        b.addEventListener('click', () => { delete target.tint; i.value = auto(); show(); changed({ full: true }); });
        r.append(i, b, t); w.appendChild(r); fields.appendChild(w); show(); return w;
      },
    };
    const keyWarn = (target) => (wn) => {
      const dup = target.k && allKeys(target).filter((k) => k === target.k).length;
      wn.textContent = !target.k ? 'Needs a key.' : dup ? 'Another control already uses this key.' : !/^[A-Za-z_$][\w$]*$/.test(target.k) ? 'Letters and digits only, not starting with a digit.' : '';
    };
    const keyField = (target, span) => {
      const locked = !o.new;
      return F.text(locked ? 'Key (from the code)' : 'Key (its name in the code)', () => target.k, (v) => { target.k = v.trim(); delete target._autoKey; },
        { span, readonly: locked, code: true, warn: locked ? null : keyWarn(target) });
    };
    const labelField = (target, span, keyInput) => F.text('Label', () => target.label, (v) => {
      target.label = v;
      if (target._autoKey && o.new) { target.k = uniqueKey(camel(v), target); if (keyInput()) keyInput().value = target.k; }
    }, { span });

    if (kind === 'tab') {
      let idIn = null;
      F.text('Name', () => o.name, (v) => {
        o.name = v;
        if (o._autoId) { const was = o.id; o.id = uniqueTabId(camel(v, 'tab').toLowerCase(), o); if (spec.lfoTab === was) spec.lfoTab = o.id; if (idIn) idIn.value = o.id; }
      }, { span: 3 });
      idIn = F.text(o.new ? 'Id (its name in the code)' : 'Id (from the code)', () => o.id, (v) => { const was = o.id; o.id = v.trim(); delete o._autoId; if (spec.lfoTab === was) spec.lfoTab = o.id; }, { span: 3, readonly: !o.new, code: true });
      F.check('Tempo & LFOs and Triggers go at the end of this tab', () => spec.lfoTab === o.id, (v) => { spec.lfoTab = v ? o.id : undefined; }, () => changed({ full: true }));
      F.colour('Colour (its group dots and LFOs)', o, () => PB.PAL[Math.max(0, spec.tabs.indexOf(o)) % PB.PAL.length]);
      F.note(o);
    } else if (kind === 'group') {
      F.text('Name', () => o.name, (v) => { o.name = v; }, { span: 4 });
      F.check('Open when the page loads', () => o.open, (v) => { o.open = v; });
      F.check('No heading (always open, a line between it and the next)', () => !!o.flat, (v) => { if (v) o.flat = true; else delete o.flat; }, () => changed({ full: true }));
      F.note(o);
    } else if (kind === 'builtin') {
      F.info('The kit draws this group itself (' + esc(BUILTINS[o.builtIn] || o.builtIn) + '). Here you only choose where it sits: drag it, or move it up or down.');
    } else if (kind === 'bar' && o.sep) {
      F.info('A thin line between families of actions on the bar.');
    } else if (kind === 'bar') {
      F.text('Label', () => o.label, (v) => { o.label = v; if (o._autoId) o.id = camel(v, 'action'); }, { span: 3 });
      F.text('Key', () => o.key, (v) => { if (v) o.key = v; else delete o.key; }, { span: 3, placeholder: 'e.g. Space, N, ⇧R' });
      const icons = [['', 'Word'], ['pause', 'Pause'], ['play', 'Play'], ['record', 'Record']];
      if (o.icon && !/^(pause|play|record)$/.test(o.icon)) icons.push([o.icon, 'From the code']);
      F.chips('Shows as', icons, () => o.icon || '', (v) => { if (v) o.icon = v; else delete o.icon; });
      F.check('Shows on or off (a switch)', () => o.switch, (v) => { if (v) o.switch = true; else delete o.switch; });
      const gi = F.text('Right-click opens', () => o.group, (v) => { if (v) o.group = v; else delete o.group; }, { placeholder: 'A group, or Group › Section' });
      gi.setAttribute('list', 'pbGroups');
      F.note(o);
    } else if (kind === 'knob') {
      let keyIn = null;
      labelField(o, 3, () => keyIn); keyIn = keyField(o, 3);
      const sum = () => redraw();
      F.text('From', () => o.min, (v) => { o.min = v; }, { span: 2, number: true, after: sum });
      F.text('To', () => o.max, (v) => { o.max = v; }, { span: 2, number: true, after: sum });
      F.text('Step', () => o.step, (v) => { o.step = v; }, { span: 2, number: true, after: sum });
      F.text('Starts at', () => o.value, (v) => { o.value = v; }, { span: 2, number: true, after: sum });
      F.chips('Shows as', [['', 'Bar'], ['circle', 'Circle'], ['line', 'Line'], ['number', 'Number']], () => o.look || '', (v) => { if (v) o.look = v; else delete o.look; }, 6, () => changed({ full: true }));
      if (typeof o.format === 'string') {
        const p = F.info('');
        const show = () => { const f2 = PB.fmtOf(o); let ex = ''; try { ex = f2(+o.value); } catch (e) {} p.innerHTML = 'Shown by the page’s own code, e.g. <b>' + esc(ex) + '</b>:'; };
        show();
        const c = document.createElement('div'); c.className = 'codebox f'; c.textContent = o.format; fields.appendChild(c);
        const b = document.createElement('button'); b.className = 'btn f s3'; b.textContent = 'Use a unit instead'; b.type = 'button';
        b.addEventListener('click', () => { delete o.format; changed({ full: true }); });
        fields.appendChild(b);
      } else {
        F.text('Unit', () => o.unit, (v) => { if (v) o.unit = v; else delete o.unit; }, { span: 2, placeholder: '%, °, ×, px, s' });
        F.text('Decimals', () => o.decimals, (v) => { o.decimals = v; }, { span: 2, number: true, placeholder: String(PB.decimalsOf(o.step)) });
        F.text('Scale', () => o.scale, (v) => { if (v === 1) delete o.scale; else o.scale = v; }, { span: 2, number: true, placeholder: '1 (100 for %)' });
      }
      F.text('Tip', () => o.tip, (v) => { if (v) o.tip = v; else delete o.tip; }, { placeholder: 'One sentence a person sees when they click the name' });
      F.check('Can have an LFO', () => o.lfo !== false, (v) => { if (v) delete o.lfo; else o.lfo = false; });
      F.note(o);
    } else if (kind === 'chips' || kind === 'switch') {
      let keyIn = null;
      labelField(o, 3, () => keyIn); keyIn = keyField(o, 3);
      if (kind === 'switch') {
        F.chips('Starts', o.options.map((p) => [p[0], p[1]]), () => o.value, (v) => { o.value = v; }, 3);
        F.check('Has more than two options (a choice)', () => false, () => { o.options = o.options.concat([[uniqueOpt(o, 'other'), 'Other']]); }, () => changed({ full: true }));
      } else {
        optionsEditor(o, fields);
        // how the kit draws a choice: on its own (dots, or squares for a scale), or as a segmented picker, picture shapes, a list
        const SHOW = { seg: 'seg', shapes: 'shapes', list: 'list' };
        F.chips('Shows as', [['', 'Auto'], ['steps', 'Slider with steps'], ['words', 'Words'], ['seg', 'Tabs'], ['shapes', 'Shapes'], ['list', 'List']],
          () => o.seg ? 'seg' : o.shapes ? 'shapes' : o.list ? 'list' : o.steps === true ? 'steps' : o.steps === false ? 'words' : '',
          (v) => { delete o.steps; delete o.seg; delete o.shapes; delete o.list; if (SHOW[v]) o[v] = true; else if (v) o.steps = v === 'steps'; }, 6, () => changed({ full: true }));
      }
      F.text('Tip', () => o.tip, (v) => { if (v) o.tip = v; else delete o.tip; }, { placeholder: 'One sentence a person sees when they click the name' });
      F.note(o);
    } else if (kind === 'color') {
      swatchEditor(o, fields);
      F.note(o);
    } else if (kind === 'text') {
      let keyIn = null;
      labelField(o, 3, () => keyIn); keyIn = keyField(o, 3);
      F.text('Starts as', () => o.value, (v) => { o.value = v; });
      F.note(o);
    } else if (kind === 'sub') {
      F.text('Section name', () => o.text, (v) => { o.text = v; });
      F.note(o);
    } else if (kind === 'note') {
      F.text('Text', () => o.text, (v) => { o.text = v; }, { area: true });
      F.note(o);
    } else if (kind === 'buttons') {
      buttonsEditor(o, fields);
      F.note(o);
    } else if (kind === 'custom') {
      F.info('Drawn by the page’s own code; the builder can move it but not change it. Ask for changes in the note.');
      F.note(o);
    }

    /* moving, copying, removing */
    const acts = document.createElement('div'); acts.className = 'actions';
    const act = (label, fn, cls) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn' + (cls ? ' ' + cls : ''); b.textContent = label; b.addEventListener('click', fn); acts.appendChild(b); return b; };
    const i = f.arr.indexOf(o);
    act(f.kind === 'tab' ? 'Move left' : 'Move up', () => { if (i > 0) { f.arr.splice(i, 1); f.arr.splice(i - 1, 0, o); changed({ full: true }); } }).disabled = i === 0;
    act(f.kind === 'tab' ? 'Move right' : 'Move down', () => { if (i < f.arr.length - 1) { f.arr.splice(i, 1); f.arr.splice(i + 1, 0, o); changed({ full: true }); } }).disabled = i === f.arr.length - 1;
    if (f.kind === 'row') {
      const s = document.createElement('select'); s.className = 'btn'; s.setAttribute('aria-label', 'Move to group');
      s.innerHTML = '<option value="">Move to…</option>' + spec.tabs.map((t) => t.groups.filter((g) => !g.builtIn && g !== f.group)
        .map((g) => '<option value="' + g._id + '">' + esc((t.name || t.id) + ' › ' + (g.name || 'Group')) + '</option>').join('')).join('');
      s.addEventListener('change', () => { const to = find(s.value); if (!to) return; f.arr.splice(f.arr.indexOf(o), 1); to.obj.rows.push(o); changed({ full: true }); scrollToSel(); });
      acts.appendChild(s);
    }
    if (!(f.kind === 'group' && o.builtIn) && !(f.kind === 'bar' && o.sep)) act('Duplicate', () => duplicate(f));
    const sp = document.createElement('span'); sp.className = 'spacer'; acts.appendChild(sp);
    act('Remove', () => remove(f), 'danger');
    box.appendChild(acts);
    return box;
  }

  function uniqueOpt(o, base) { const used = new Set((o.options || []).map((p) => p[0])); let v = base, n = 2; while (used.has(v)) v = base + n++; return v; }
  function optionsEditor(o, fields) {
    const w = document.createElement('div'); w.className = 'f';
    w.innerHTML = '<span>Options. The dot marks where it starts; the second column is its value in the code.</span>';
    const list = document.createElement('div'); list.className = 'opts'; w.appendChild(list);
    const grp = 'def' + o._id;
    o.options.forEach((p, i) => {
      const r = document.createElement('div'); r.className = 'opt three';
      const rd = document.createElement('input'); rd.type = 'radio'; rd.name = grp; rd.checked = o.value === p[0]; rd.title = 'Starts here';
      rd.addEventListener('change', () => { o.value = p[0]; changed({ line: o._id }); });
      const nm = document.createElement('input'); nm.type = 'text'; nm.value = p[1]; nm.setAttribute('aria-label', 'Option name');
      const locked = o._orig && o._orig.includes(p[0]);
      const vl = document.createElement('input'); vl.type = 'text'; vl.value = p[0]; vl.readOnly = !!locked; vl.style.fontFamily = 'var(--mono)'; vl.setAttribute('aria-label', 'Option value');
      nm.addEventListener('input', () => {
        const auto = !locked && p[0] === camel(p[1], '').toLowerCase();
        p[1] = nm.value;
        if (auto) { const was = p[0]; p[0] = uniqueOpt({ options: o.options.filter((q) => q !== p) }, camel(nm.value, 'option').toLowerCase()); vl.value = p[0]; if (o.value === was) o.value = p[0]; }
        changed({ line: o._id });
      });
      vl.addEventListener('input', () => { const was = p[0]; p[0] = vl.value; if (o.value === was) o.value = p[0]; changed({ line: o._id }); });
      const x = document.createElement('button'); x.type = 'button'; x.className = 'mini'; x.textContent = '×'; x.title = 'Remove option';
      x.disabled = o.options.length <= 1;
      x.addEventListener('click', () => { o.options.splice(i, 1); if (o.value === p[0]) o.value = o.options[0][0]; changed({ full: true }); });
      r.append(rd, nm, vl, x); list.appendChild(r);
    });
    const add = document.createElement('button'); add.type = 'button'; add.className = 'add-btn'; add.textContent = '+ Option'; add.style.alignSelf = 'flex-start';
    add.addEventListener('click', () => { const n = 'Option ' + (o.options.length + 1); o.options.push([uniqueOpt(o, camel(n).toLowerCase()), n]); changed({ full: true }); });
    w.appendChild(add); fields.appendChild(w);
  }
  function swatchEditor(o, fields) {
    if (!o.colors) { o.colors = [{ k: o.k, label: o.label, value: o.value }]; delete o.k; delete o.label; delete o.value; }
    const w = document.createElement('div'); w.className = 'f';
    w.innerHTML = '<span>Swatches: name, key in the code, colour</span>';
    const list = document.createElement('div'); list.className = 'opts'; w.appendChild(list);
    o.colors.forEach((c, i) => {
      const r = document.createElement('div'); r.className = 'opt'; r.style.gridTemplateColumns = '1fr 1fr 52px auto';
      const nm = document.createElement('input'); nm.type = 'text'; nm.value = c.label || ''; nm.setAttribute('aria-label', 'Swatch name');
      const locked = !o.new && !c.new;
      const k = document.createElement('input'); k.type = 'text'; k.value = c.k || ''; k.readOnly = locked; k.style.fontFamily = 'var(--mono)'; k.setAttribute('aria-label', 'Swatch key');
      const col = document.createElement('input'); col.type = 'color'; col.value = /^#[0-9a-f]{6}$/i.test(c.value) ? c.value : '#888888'; col.setAttribute('aria-label', 'Colour');
      nm.addEventListener('input', () => { c.label = nm.value; if (c._autoKey) { c.k = uniqueKey(camel(nm.value), c); k.value = c.k; } changed({ line: o._id }); });
      k.addEventListener('input', () => { c.k = k.value.trim(); delete c._autoKey; changed({ line: o._id }); });
      col.addEventListener('input', () => { c.value = col.value; changed({ line: o._id }); });
      const x = document.createElement('button'); x.type = 'button'; x.className = 'mini'; x.textContent = '×'; x.title = 'Remove swatch'; x.disabled = o.colors.length <= 1;
      x.addEventListener('click', () => { o.colors.splice(i, 1); changed({ full: true }); });
      r.append(nm, k, col, x); list.appendChild(r);
    });
    const add = document.createElement('button'); add.type = 'button'; add.className = 'add-btn'; add.textContent = '+ Swatch'; add.style.alignSelf = 'flex-start';
    add.addEventListener('click', () => { o.colors.push({ k: uniqueKey('colour'), label: 'Colour', value: '#ffb347', _autoKey: true, new: !o.new || undefined }); changed({ full: true }); });
    w.appendChild(add); fields.appendChild(w);
  }
  function buttonsEditor(o, fields) {
    if (!o.buttons) { o.buttons = [{ label: o.label || 'Button' }]; delete o.label; o.type = 'buttons'; }
    const w = document.createElement('div'); w.className = 'f';
    w.innerHTML = '<span>Buttons: label, and what it should do (in words, for Claude)</span>';
    const list = document.createElement('div'); list.className = 'opts'; w.appendChild(list);
    o.buttons.forEach((b, i) => {
      const r = document.createElement('div'); r.className = 'opt'; r.style.gridTemplateColumns = '0.8fr 1.4fr auto';
      const nm = document.createElement('input'); nm.type = 'text'; nm.value = b.label || ''; nm.setAttribute('aria-label', 'Button label');
      const does = document.createElement('input'); does.type = 'text'; does.value = b.does || ''; does.placeholder = o.new || b.new ? 'What it does' : 'Keeps what it does now'; does.setAttribute('aria-label', 'What it does');
      nm.addEventListener('input', () => { b.label = nm.value; changed({ line: o._id }); });
      does.addEventListener('input', () => { if (does.value) b.does = does.value; else delete b.does; changed(); });
      const x = document.createElement('button'); x.type = 'button'; x.className = 'mini'; x.textContent = '×'; x.title = 'Remove button'; x.disabled = o.buttons.length <= 1;
      x.addEventListener('click', () => { o.buttons.splice(i, 1); changed({ full: true }); });
      r.append(nm, does, x); list.appendChild(r);
    });
    const add = document.createElement('button'); add.type = 'button'; add.className = 'add-btn'; add.textContent = '+ Button'; add.style.alignSelf = 'flex-start';
    add.addEventListener('click', () => { o.buttons.push({ label: 'Button', does: '', new: !o.new || undefined }); changed({ full: true }); });
    w.appendChild(add); fields.appendChild(w);
  }

  function duplicate(f) {
    const c = JSON.parse(JSON.stringify(f.obj));
    const fresh = (x) => {
      x._id = nid(); x.new = true; delete x._orig;
      if (x.k) x.k = uniqueKey(x.k);
      (x.colors || []).forEach((s) => { s.k = uniqueKey(s.k); });
      (x.rows || []).forEach(fresh);
    };
    if (f.kind === 'tab') { c._id = nid(); c.new = true; c.id = uniqueTabId(c.id); c.name += ' copy'; c.groups.forEach((g) => { g._id = nid(); g.new = true; (g.rows || []).forEach(fresh); }); }
    else if (f.kind === 'group') { c._id = nid(); c.new = true; c.name += ' copy'; (c.rows || []).forEach(fresh); }
    else if (f.kind === 'bar') { c._id = nid(); c.new = true; c.id = (c.id || 'action') + '2'; }
    else fresh(c);
    f.arr.splice(f.arr.indexOf(f.obj) + 1, 0, c);
    sel = c._id; changed({ full: true }); scrollToSel();
  }
  function remove(f) {
    const n = f.kind === 'tab' ? f.obj.groups.length : f.kind === 'group' && !f.obj.builtIn ? f.obj.rows.length : 0;
    if (n && !confirm('Remove “' + (f.obj.name || '') + '” and everything in it?')) return;
    const i = f.arr.indexOf(f.obj); f.arr.splice(i, 1);
    if (f.kind === 'tab' && spec.lfoTab === f.obj.id) spec.lfoTab = undefined;
    const next = f.arr[i] || f.arr[i - 1];
    sel = next ? next._id : null;
    changed({ full: true });
  }

  /* ------------------------------------------------------------------ choosing and dragging */
  outline.addEventListener('click', (e) => {
    const l = e.target.closest('.line'); if (!l) return;
    select(sel === l.dataset.id ? null : l.dataset.id);
  });
  outline.addEventListener('keydown', (e) => {
    const l = e.target.closest('.line'); if (!l || e.target !== l) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(sel === l.dataset.id ? null : l.dataset.id); l.focus && setTimeout(() => { const n = outline.querySelector('.line[data-id="' + l.dataset.id + '"]'); if (n) n.focus(); }); }
  });
  function select(id, fromPreview) {
    sel = id; render();
    if (id && !fromPreview) sendPick(id);
    if (fromPreview) scrollToSel();
  }

  let drag = null;
  outline.addEventListener('dragstart', (e) => {
    const l = e.target.closest('.line'); if (!l) return;
    drag = { id: l.dataset.id, kind: l.dataset.kind };
    l.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', l.dataset.id); } catch (err) {}
  });
  outline.addEventListener('dragend', () => { drag = null; clearDrop(); outline.querySelectorAll('.dragging').forEach((n) => n.classList.remove('dragging')); });
  function clearDrop() { outline.querySelectorAll('.drop-before, .drop-after, .drop-into').forEach((n) => n.classList.remove('drop-before', 'drop-after', 'drop-into')); }
  function dropTarget(e) {
    if (!drag) return null;
    const l = e.target.closest('.line');
    if (l && l.dataset.id !== drag.id) {
      const tk = l.dataset.kind, r = l.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
      if (drag.kind === tk) return { el: l, id: l.dataset.id, where: after ? 'after' : 'before' };
      if (drag.kind === 'row' && tk === 'group' && !find(l.dataset.id).obj.builtIn) return { el: l, id: l.dataset.id, where: 'into' };
      if (drag.kind === 'group' && tk === 'tab') return { el: l, id: l.dataset.id, where: 'into' };
    }
    const rows = e.target.closest('.rows');
    if (rows && drag.kind === 'row' && rows.dataset.list !== 'bar' && !rows.querySelector('.line')) return { el: rows, id: rows.dataset.list, where: 'into' };
    return null;
  }
  outline.addEventListener('dragover', (e) => {
    const t = dropTarget(e); clearDrop(); if (!t) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    t.el.classList.add(t.where === 'into' ? (t.el.classList.contains('rows') ? 'drop-into' : 'drop-after') : 'drop-' + t.where);
  });
  outline.addEventListener('drop', (e) => {
    const t = dropTarget(e); clearDrop(); if (!t) return;
    e.preventDefault();
    const a = find(drag.id), b = find(t.id); if (!a || !b) return;
    a.arr.splice(a.arr.indexOf(a.obj), 1);
    if (t.where === 'into') (b.kind === 'tab' ? b.obj.groups : b.obj.rows).push(a.obj);
    else b.arr.splice(b.arr.indexOf(b.obj) + (t.where === 'after' ? 1 : 0), 0, a.obj);
    drag = null; changed({ full: true });
  });

  /* ------------------------------------------------------------------ the preview */
  const stage = $('#stage');
  const pv = { cur: null, next: null, tab: null, scroll: 0, size: 'desktop' };
  function rebuild() {
    if (pv.next) pv.next.remove();
    const f = document.createElement('iframe');
    f.className = 'pv-next'; f.title = 'Panel preview'; f.src = 'preview.html';
    stage.appendChild(f); place(f); pv.next = f;
    pvState('Updating…');
  }
  function place(f) {
    const cw = stage.clientWidth, ch = stage.clientHeight;
    if (!cw || !ch) return;
    let W, H, s, x = 0, y = 0;
    if (pv.size === 'phone') {
      W = 390; H = 844; s = Math.min(1, (cw - 32) / W, (ch - 32) / H); x = (cw - W * s) / 2; y = (ch - H * s) / 2;
    } else {
      W = Math.max(cw, 900); s = cw / W; H = ch / s;    // the kit lays the panel out at the side from 820px wide
    }
    f.style.width = W + 'px'; f.style.height = H + 'px';
    f.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')';
  }
  new ResizeObserver(() => stage.querySelectorAll('iframe').forEach(place)).observe(stage);
  function pvState(t, err) { const n = $('#pvState'); n.textContent = t || ''; n.classList.toggle('err', !!err); }
  function sendPick(id) { if (pv.cur && pv.cur.contentWindow) pv.cur.contentWindow.postMessage({ pb: true, type: 'pick', id }, location.origin); }
  addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || !e.data.pb) return;
    const m = e.data, from = (f) => f && f.contentWindow === e.source;
    if (from(pv.next)) {
      if (m.type === 'ready') pv.next.contentWindow.postMessage({ pb: true, type: 'build', spec: JSON.parse(JSON.stringify(spec)), tab: pv.tab, scroll: pv.scroll, pick: sel }, location.origin);
      if (m.type === 'built') {
        if (pv.cur) pv.cur.remove();
        pv.cur = pv.next; pv.next = null; pv.cur.classList.remove('pv-next');
        pvState(m.error ? 'Could not draw: ' + m.error : '', !!m.error);
      }
    } else if (from(pv.cur)) {
      if (m.type === 'tab') { pv.tab = m.tab; pv.scroll = 0; }
      if (m.type === 'scroll') pv.scroll = m.top;
      if (m.type === 'picked' && m.id !== sel) select(m.id, true);
    }
  });
  function setSize(sz, quiet) {
    pv.size = sz; stage.classList.toggle('phone', sz === 'phone');
    document.querySelectorAll('[data-size]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.size === sz)));
    if (!quiet) rebuild();
  }
  document.querySelectorAll('[data-size]').forEach((b) => b.addEventListener('click', () => setSize(b.dataset.size)));
  if (matchMedia('(max-width: 900px)').matches) setSize('phone', true);   // on a phone, show the panel as a phone shows it

  /* ------------------------------------------------------------------ reading a panel out of an experiment */
  function importExperiment(e) {
    return new Promise(async (resolve, reject) => {
      const url = new URL('../experiments/' + e.slug + '/index.html', location.href);
      let html;
      try { html = await (await fetch(url, { cache: 'no-store' })).text(); } catch (err) { reject(new Error('Could not load the page.')); return; }
      const tag = /<script[^>]*kit\/confluence\.js[^>]*><\/script>/;
      if (!tag.test(html)) { reject(new Error('That page does not use the shared kit yet.')); return; }
      const hook = '<script>(function(){var C=window.Confluence;if(!C)return;var cap=function(o){try{parent.__pbCapture(o)}catch(e){}' +
        'throw new Error("panel builder: panel read, page stopped")};C.createPanel=cap;window.createPanel=cap;})();<\/script>';
      html = html.replace(tag, (m) => m + hook).replace(/<head[^>]*>/i, (m) => m + '<base href="' + url.href + '">');
      const f = document.createElement('iframe');
      f.style.cssText = 'position:fixed;left:-12000px;top:0;width:1280px;height:800px;visibility:hidden;border:0';
      f.setAttribute('aria-hidden', 'true');
      const done = (fn, v) => { clearTimeout(timer); delete window.__pbCapture; setTimeout(() => f.remove(), 0); fn(v); };
      const timer = setTimeout(() => done(reject, new Error('The page did not make its panel in time.')), 15000);
      window.__pbCapture = (opts) => { try { done(resolve, fromKit(opts, e)); } catch (err) { done(reject, err); } };
      f.srcdoc = html;
      document.body.appendChild(f);
    });
  }
  const jsonable = (v) => { try { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); } catch (e) { return undefined; } };
  function inferUnit(r, f) {
    const st = r.step > 0 ? r.step : 0.01, snap = (x) => Math.round((x - r.min) / st) * st + r.min;   // values a knob can take
    const xs = [r.min, r.max, r.value, snap((r.min + r.max) / 2), snap(r.min + (r.max - r.min) * 0.37)].filter((x) => typeof x === 'number' && isFinite(x));
    let s0; try { s0 = String(f(r.value)); } catch (e) { return null; }
    const m = /^-?\d+(?:\.(\d+))?(.*)$/.exec(s0); if (!m) return null;
    const raw = m[2], unit = /^ [A-Za-z]/.test(raw) ? raw.slice(1) : raw;
    if (PB.unitText(unit) !== raw) return null;
    const d = (m[1] || '').length;
    for (const scale of [1, 100]) {
      const c = { unit, decimals: d, scale, step: r.step }, a = PB.autoFmt(c);
      if (xs.every((x) => { try { return String(f(x)) === a(x); } catch (e) { return false; } })) {
        const out = {}; if (unit) out.unit = unit; if (d !== PB.decimalsOf(r.step)) out.decimals = d; if (scale !== 1) out.scale = scale;
        return out;
      }
    }
    return null;
  }
  function fromKit(o, e) {
    const row = (r) => {
      const out = {}, code = {};
      for (const k of Object.keys(r)) {
        const v = r[k];
        if (typeof v === 'function') { if (k !== 'format' && k !== 'onClick' && k !== 'build') code[k] = String(v); continue; }
        if (k === 'buttons') { out.buttons = (v || []).map((b) => ({ label: b.label })); continue; }
        const j = jsonable(v); if (j !== undefined) out[k] = j;
      }
      if (r.type === 'button') { out.type = 'buttons'; out.buttons = [{ label: r.label }]; delete out.label; }
      if (typeof r.format === 'function' && PB.kind(r) === 'knob') {
        const u = inferUnit(r, r.format);
        if (u) Object.assign(out, u); else out.format = String(r.format);
      }
      if (r.type === 'custom') { out.type = 'custom'; if (!out.label) out.label = r.k || 'Custom block'; }
      if (Object.keys(code).length) out.code = code;
      const Q = o.quiet && typeof o.quiet === 'object' ? o.quiet : null;   // how the page's quiet panel draws it
      if (Q && r.k && (Q.hero || []).includes(r.k)) out.look = (Q.value || []).includes(r.k) ? 'number' : (Q.line || []).includes(r.k) ? 'line' : 'circle';
      return out;
    };
    const tintOf = (t) => {   // a tab's colour, when the page gives its own
      if (!o.quiet || typeof o.quiet.tint !== 'function') return undefined;
      const vals = {}; (t.groups || []).forEach((g) => (g.rows || []).forEach((r) => { if (r.k) vals[r.k] = r.value; }));
      try { const c = o.quiet.tint(t.id + '/', vals); return typeof c === 'string' && c ? c : undefined; } catch (e) { return undefined; }
    };
    const s = {
      title: o.title || e.title, from: 'experiments/' + e.slug + '/index.html', notes: '',
      lfoTab: o.lfoTab,
      tabs: (o.tabs || []).map((t) => ({ id: t.id, name: t.name, tint: tintOf(t), groups: (t.groups || []).map((g) => g.builtIn ? { builtIn: g.builtIn } : Object.assign({ name: g.name, open: !!g.open, rows: (g.rows || []).map(row) }, g.flat ? { flat: true } : {})) })),
      bar: (o.bar || []).map((b) => {
        if (b === '|') return '|';
        const x = { id: b.id, label: b.label };
        ['key', 'icon', 'group', 'pop', 'camera'].forEach((k) => { if (b[k] != null && typeof b[k] !== 'function') x[k] = jsonable(b[k]); });
        if (typeof b.on === 'function') x.switch = true;
        return x;
      }),
    };
    if (Array.isArray(o.presets)) s.presets = jsonable(o.presets);
    return s;
  }

  /* ------------------------------------------------------------------ top bar */
  $('#docTitle').addEventListener('input', (e) => { spec.title = e.target.value; changed(); });
  const isEmpty = () => !spec || spec.tabs.every((t) => t.groups.every((g) => !g.rows || !g.rows.length));
  const replaceOk = () => isEmpty() || hi <= 0 || confirm('Start over? The panel you have now will be replaced. Use Save first if you want to keep it.');
  $('#newBtn').addEventListener('click', (ev) => {
    ev.stopPropagation();
    const items = [
      { name: 'Example panel', desc: 'A Scene tab with two knobs and a switch', run: () => replaceOk() && load(example(), 'Started from the example.') },
      { name: 'Blank panel', desc: 'One empty group', run: () => replaceOk() && load(blank(), 'Started a blank panel.') },
    ];
    if (experiments.length) {
      items.push('-', { label: 'From an experiment' });
      experiments.forEach((x) => items.push({ name: x.title, desc: 'Its panel as it is now', run: () => {
        if (!replaceOk()) return;
        toast('Reading the panel of ' + x.title + '…');
        importExperiment(x).then((s) => load(s, 'Read ' + countRows(s) + ' controls from ' + x.title + '.')).catch((err) => toast(err.message || String(err)));
      } }));
    }
    openMenu(ev.currentTarget, items);
  });
  const countRows = (s) => s.tabs.reduce((n, t) => n + t.groups.reduce((m, g) => m + (g.rows ? g.rows.length : 0), 0), 0);
  $('#openBtn').addEventListener('click', () => $('#fileIn').click());
  $('#fileIn').addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    try {
      const j = JSON.parse(await file.text());
      if (j.format === 'ctl-layout') { toast('That is a layout from a panel’s edit mode. Give that one to Claude directly.'); return; }
      if (!Array.isArray(j.tabs)) throw new Error('no tabs');
      if (replaceOk()) load(j, 'Opened ' + file.name + '.');
    } catch (err) { toast('That file is not a panel from the builder.'); }
  });
  $('#saveBtn').addEventListener('click', () => {
    const name = (camel(spec.title, 'panel').replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()) + '.panel.json';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([exportText() + '\n'], { type: 'application/json' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Saved ' + name + ' to your downloads.');
  });
  $('#copyBtn').addEventListener('click', async () => {
    const text = exportText();
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste it to Claude, with anything you want to add.'); }
    catch (e) { setMode('json'); const t = $('#jsonText'); t.focus(); t.select(); toast('Select all here and copy it.'); }
  });
  $('#undoBtn').addEventListener('click', () => travel(-1));
  $('#redoBtn').addEventListener('click', () => travel(1));
  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest && e.target.closest('input, textarea, select');
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); travel(e.shiftKey ? 1 : -1); }
    if (e.key === 'Escape') { if (menuEl) closeMenu(); else if (sel && !typing) select(null); }
  });

  /* outline or JSON */
  function setMode(m) {
    mode = m;
    document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
    $('#outline').hidden = m !== 'outline'; $('#jsonView').hidden = m !== 'json';
    if (m === 'json') { $('#jsonText').value = exportText(); $('#jsonErr').hidden = true; } else render();
  }
  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $('#jsonText').addEventListener('input', () => {
    const err = $('#jsonErr');
    try {
      const j = JSON.parse($('#jsonText').value);
      if (!Array.isArray(j.tabs)) throw new Error('It needs a "tabs" list.');
      const keepSel = sel; spec = prepare(j); sel = keepSel && find(keepSel) ? keepSel : null;
      err.hidden = true; changed({ fromJson: true });
    } catch (e) { err.hidden = false; err.textContent = 'Not JSON yet: ' + e.message; }
  });

  /* phones: one half at a time */
  document.querySelectorAll('[data-show]').forEach((b) => b.addEventListener('click', () => {
    if (!b.matches('.switcher button')) return;
    $('.split').dataset.show = b.dataset.show;
    document.querySelectorAll('.switcher button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    stage.querySelectorAll('iframe').forEach(place);
  }));

  let toastT = 0;
  function toast(t) { const n = $('#toast'); n.textContent = t; n.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => n.classList.remove('on'), 3200); }

  /* the groups a bar item can open, offered as you type */
  const dl = document.createElement('datalist'); dl.id = 'pbGroups'; document.body.appendChild(dl);
  const fillGroups = () => { dl.innerHTML = spec.tabs.flatMap((t) => t.groups.filter((g) => !g.builtIn).map((g) => '<option value="' + esc(g.name) + '">')).join(''); };
  outline.addEventListener('focusin', (e) => { if (e.target.getAttribute && e.target.getAttribute('list') === 'pbGroups') fillGroups(); });

  /* ------------------------------------------------------------------ start */
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) {}
  load(saved && Array.isArray(saved.tabs) ? saved : example());
  fetch('../experiments.json', { cache: 'no-store' }).then((r) => r.json()).then((list) => { experiments = list.filter((x) => x.slug && x.title); showFrom(); }).catch(() => {});

  /* for tests */
  window.PanelBuilder = { get spec() { return spec; }, exported, load, select, importExperiment: (slug) => importExperiment(experiments.find((x) => x.slug === slug) || { slug, title: slug }) };
})();
