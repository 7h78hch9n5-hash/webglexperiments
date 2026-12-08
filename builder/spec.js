/* ======================================================================= spec.js
   The panel builder's file format, shared by the builder (index.html) and its preview.

   A panel spec is plain JSON, written so a person can read it and Claude can turn it into a
   page's createPanel({ tabs, bar, ... }). It mirrors the kit's own spec, with code swapped for words:
     knob     { k, label, min, max, step, value, unit, decimals, scale, tip, lfo, look }   unit + decimals + scale
              stand in for format (shown = (value × scale) to decimals places, then the unit; a unit that
              starts with a letter gets a space before it). A knob read from a page keeps its code in
              `format` (a string), used until someone sets a unit. `look` is how the quiet panel draws it:
              none (a name and a short bar), 'circle' (a circle that grows), 'line' (a line that tilts) or
              'number' (the number itself, large); these become the kit's quiet.hero / line / value.
     choice   { k, type: 'chips', label, options: [[value, name]], value, steps, seg | shapes | list }  (seg: a segmented picker; shapes: picture shapes; list: a list)   On/Off or Yes/No draws a switch. A scale
              (numbers going up named like ¼ beat … Bar, Low … High) is drawn as a row of squares, one per step; steps: true or false forces it
     colours  { type: 'color', colors: [{ k, label, value }] }
     text     { type: 'text', k, label, value }
     section  { type: 'sub', text }        note { type: 'note', text }
     buttons  { type: 'buttons', buttons: [{ label, does }] }   `does` says in words what it should do
     custom   { type: 'custom', label }    a block the page draws itself; kept as it is
   Tabs are { id, name, tint, groups }: tint is the tab's colour (its group dots and LFOs); without one the
   kit gives each tab a pastel in turn. Groups are { name, open, flat, rows } or { builtIn: 'lfo' | 'triggers' | 'views' }. Bar items are
   { id, label, key, icon, switch, group } or '|'. Anything can carry `note` (a request for Claude),
   and things made in the builder carry `new: true`. Keys that start with _ are the builder's own and
   are left out of what it saves.
   ======================================================================================= */
(function (global) {
  'use strict';
  const PB = {};

  /* the kit's own tab colours, in turn (kit/src/bundle.js, QPAL) */
  PB.PAL = ['#a3d2e3', '#c4b5ea', '#f0a8a0', '#dccb9f', '#f0d88e', '#abb9e6', '#e6b3c6', '#9fd8b8', '#9fc5e8', '#cdb89a'];
  PB.unitText = (u) => !u ? '' : /^[A-Za-z]/.test(u) ? ' ' + u : u;
  PB.decimalsOf = (step) => {
    const s = String(step == null ? 1 : step);
    const e = /e-(\d+)$/.exec(s); if (e) return +e[1];
    const i = s.indexOf('.'); return i < 0 ? 0 : s.length - i - 1;
  };
  PB.autoFmt = (r) => {
    const d = r.decimals != null && r.decimals !== '' ? Math.max(0, Math.min(6, +r.decimals | 0)) : PB.decimalsOf(r.step);
    const sc = +r.scale || 1, u = PB.unitText(r.unit);
    return (v) => (v * sc).toFixed(d) + u;
  };
  PB.compile = (src) => {
    try { const f = new Function('"use strict"; return (' + src + ');')(); return typeof f === 'function' ? f : null; } catch (e) { return null; }
  };
  /* how a knob shows its value: the page's own code when it has some (and it still runs here), else unit/decimals */
  PB.fmtOf = (r) => {
    const auto = PB.autoFmt(r);
    if (typeof r.format === 'string') {
      const f = PB.compile(r.format);
      if (f) return (v) => { try { const s = f(v); return s == null ? auto(v) : String(s); } catch (e) { return auto(v); } };
    }
    return auto;
  };

  const SWITCHES = ['off|on', 'no|yes'];
  PB.isSwitch = (r) => Array.isArray(r.options) && r.options.length === 2 &&
    SWITCHES.includes(r.options.map((o) => String(o[1]).toLowerCase()).sort().join('|'));
  PB.kind = (r) => {
    if (!r || typeof r !== 'object') return 'unknown';
    if (r.builtIn) return 'builtin';
    if (r.type === 'sub') return 'sub';
    if (r.type === 'note') return 'note';
    if (r.type === 'buttons' || r.type === 'button') return 'buttons';
    if (r.type === 'text') return 'text';
    if (r.type === 'custom') return 'custom';
    if (r.type === 'color' || r.colors) return 'color';
    if (r.type === 'chips' || r.options) return PB.isSwitch(r) ? 'switch' : 'chips';
    return 'knob';
  };

  /* a copy without the builder's own keys (_id and the like) */
  PB.clean = (x) => {
    if (Array.isArray(x)) return x.map(PB.clean);
    if (x && typeof x === 'object') {
      const o = {};
      for (const k of Object.keys(x)) if (k[0] !== '_' && x[k] !== undefined) o[k] = PB.clean(x[k]);
      return o;
    }
    return x;
  };

  /* the spec as createPanel options. hooks: { button(label), bar(item) } */
  PB.toKit = (spec, hooks) => {
    hooks = hooks || {};
    const row = (r) => {
      const kind = PB.kind(r);
      const o = {};
      for (const k of Object.keys(r)) if (k[0] !== '_' && !['note', 'new', 'code', 'unit', 'decimals', 'scale', 'format', 'does', 'look'].includes(k)) o[k] = r[k];
      if (kind === 'knob') {
        o.min = +r.min || 0; o.max = r.max != null && r.max !== '' ? +r.max : 1;
        if (o.max <= o.min) o.max = o.min + 1;
        o.step = +r.step > 0 ? +r.step : 0.01;
        o.value = Math.min(o.max, Math.max(o.min, r.value != null && r.value !== '' ? +r.value : o.min));
        o.format = PB.fmtOf(r);
      }
      if (kind === 'chips' || kind === 'switch') {
        o.type = 'chips';
        o.options = (r.options || []).filter((p) => Array.isArray(p)).map((p) => [String(p[0]), String(p[1] == null ? p[0] : p[1])]);
        if (!o.options.length) o.options = [['a', 'A']];
        if (!o.options.some((p) => p[0] === String(r.value))) o.value = o.options[0][0];
        ['seg', 'shapes', 'list'].forEach((f) => { if (r[f]) o[f] = true; });
      }
      if (kind === 'color') { o.type = 'color'; o.colors = (r.colors || [{ k: r.k, label: r.label, value: r.value }]).map((c) => ({ k: c.k, label: c.label, value: c.value || '#888888' })); delete o.k; delete o.label; delete o.value; }
      if (kind === 'buttons') o.buttons = (r.buttons || [r]).map((b) => ({ label: b.label || 'Button', onClick: () => hooks.button && hooks.button(b) }));
      if (kind === 'custom') return { type: 'note', text: (r.label ? r.label + ': ' : '') + 'drawn by the page’s own code.' };
      if ((kind === 'knob' || kind === 'chips' || kind === 'switch' || kind === 'text') && !o.k) o.k = r._id || 'k';
      return o;
    };
    const tabs = (spec.tabs || []).map((t) => ({
      id: t.id, name: t.name,
      groups: (t.groups || []).map((g) => g.builtIn ? { builtIn: g.builtIn } : Object.assign({ name: g.name || 'Group', open: !!g.open, rows: (g.rows || []).map(row) }, g.flat ? { flat: true } : {})),
    }));
    const bar = (spec.bar || []).map((b) => {
      if (b === '|' || (b && b.sep)) return '|';
      const o = { id: b.id || b._id, label: b.label || 'Action', run: () => hooks.bar && hooks.bar(b) };
      if (b.key) o.key = b.key;
      if (b.icon) o.icon = b.icon;
      if (b.group) o.group = b.group;
      if (b.pop) o.pop = b.pop;
      if (b.switch) o.on = () => !!(hooks.isOn && hooks.isOn(b));
      return o;
    });
    const tabIds = tabs.map((t) => t.id);
    const out = { title: spec.title || 'Untitled', tabs, bar };
    /* the quiet look: knobs drawn as marks, and the tabs' own colours */
    const quiet = { hero: [], line: [], value: [] }, tints = {};
    (spec.tabs || []).forEach((t) => {
      if (t.tint) tints[t.id] = t.tint;
      (t.groups || []).forEach((g) => (g.rows || []).forEach((r) => {
        if (!r.look || !r.k || PB.kind(r) !== 'knob') return;
        quiet.hero.push(r.k);
        if (r.look === 'line') quiet.line.push(r.k);
        if (r.look === 'number') quiet.value.push(r.k);
      }));
    });
    if (Object.keys(tints).length) quiet.tint = (gid) => { const t = String(gid).split('/')[0], i = tabIds.indexOf(t); return tints[t] || (i < 0 ? null : PB.PAL[i % PB.PAL.length]); };
    out.quiet = quiet;
    if (spec.lfoTab && tabIds.includes(spec.lfoTab)) out.lfoTab = spec.lfoTab;
    if (Array.isArray(spec.presets) && spec.presets.length) out.presets = spec.presets;
    else out.presets = [{ name: 'Default', values: {} }];
    return out;
  };

  global.PanelSpec = PB;
})(window);
