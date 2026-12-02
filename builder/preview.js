/* The panel builder's preview: waits for a spec from the builder, draws that panel once, and tells the
   builder which tab is showing, where the panel is scrolled and what was clicked. */
(function () {
  'use strict';
  const PB = window.PanelSpec;
  const post = (m) => parent.postMessage(Object.assign({ pb: true }, m), location.origin);
  let panel = null, built = false, byId = {}, idOf = new Map();
  const isOn = {};

  /* a quiet picture behind the panel, so the glass reads as it does over an experiment */
  const canvas = document.getElementById('c'), ctx = canvas.getContext('2d');
  function paint() {
    const w = canvas.width = innerWidth * devicePixelRatio, h = canvas.height = innerHeight * devicePixelRatio;
    const g = ctx.createRadialGradient(w * 0.3, h * 0.42, 0, w * 0.3, h * 0.42, Math.max(w, h) * 0.75);
    g.addColorStop(0, '#2b3a66'); g.addColorStop(0.45, '#151a2c'); g.addColorStop(1, '#0a0a0c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  addEventListener('resize', paint); paint();

  function build(msg) {
    if (built) return; built = true;
    const spec = msg.spec || {};
    let opts;
    try {
      opts = PB.toKit(spec, {
        button: (b) => say('Pressed ' + (b.label || 'button')),
        bar: (b) => { if (b.switch) isOn[b._id || b.id] = !isOn[b._id || b.id]; say(b.label || 'Action'); },
        isOn: (b) => !!isOn[b._id || b.id],
      });
      if (!opts.tabs.length) opts.tabs = [{ id: 'scene', name: 'Scene', groups: [] }];
      panel = Confluence.createPanel(Object.assign(opts, { storageKey: null, start: 'open' }));
    } catch (e) {
      const d = document.createElement('div'); d.className = 'pb-err';
      d.textContent = 'This panel could not be drawn: ' + (e && e.message || e);
      document.body.appendChild(d);
      post({ type: 'built', error: String(e && e.message || e) });
      return;
    }
    mapElements(spec);
    const body = panel.element.querySelector('.ctl-body');
    if (msg.tab) panel.showTab(msg.tab);   // the kit ignores a tab it does not have
    if (body && msg.scroll) body.scrollTop = msg.scroll;
    panel.on('tab', (id) => post({ type: 'tab', tab: id }));
    if (body) {
      let q = 0;
      body.addEventListener('scroll', () => { if (!q) q = requestAnimationFrame(() => { q = 0; post({ type: 'scroll', top: body.scrollTop }); }); });
    }
    panel.element.addEventListener('pointerdown', (e) => {
      const n = e.target.closest('[data-rid], .ctl-group');
      if (!n) return;
      const row = e.target.closest('[data-rid]'), head = e.target.closest('.ctl-ghead');
      const id = row && idOf.get(row) || (head && idOf.get(head.closest('.ctl-group')));
      if (id) { mark(id, false); post({ type: 'picked', id }); }
    }, true);
    if (msg.pick) mark(msg.pick, true);
    post({ type: 'built' });
    requestAnimationFrame(frame);
  }

  /* which element of the drawn panel stands for which thing in the spec (by _id) */
  function mapElements(spec) {
    byId = {}; idOf = new Map();
    (spec.tabs || []).forEach((t) => {
      const pane = panel.element.querySelector('.ctl-pane[data-tab="' + CSS.escape(t.id) + '"]');
      if (!pane) return;
      const secs = [...pane.querySelectorAll('.ctl-group')], seen = {};
      (t.groups || []).forEach((g) => {
        if (g.builtIn) return;
        const name = g.name || 'Group', n = seen[name] = (seen[name] || 0) + 1;
        const sec = secs.filter((s) => s.__name === name)[n - 1];
        if (!sec) return;
        if (g._id) { byId[g._id] = { el: sec.querySelector('.ctl-ghead') || sec, sec, tab: t.id }; idOf.set(sec, g._id); }
        const items = [...sec.querySelectorAll('.ctl-inner [data-rid]')], rows = g.rows || [];
        rows.forEach((r, i) => {
          let el = items.length === rows.length ? items[i] : null;
          if (!el && r.k) el = sec.querySelector('[data-rid="' + CSS.escape(r.k) + '"]');
          if (!el || !r._id) return;
          idOf.set(el, r._id);
          if (getComputedStyle(el).display === 'contents' && el.firstElementChild) el = el.firstElementChild;   // knobs sit in a grid: outline the cell
          byId[r._id] = { el, sec, tab: t.id };
        });
      });
    });
  }

  function mark(id, reveal) {
    document.querySelectorAll('.pb-pick').forEach((n) => n.classList.remove('pb-pick'));
    const hit = byId[id];
    if (!hit) return;
    hit.el.classList.add('pb-pick');
    if (!reveal) return;
    const body = panel.element.querySelector('.ctl-body');
    const pane = hit.sec.closest('.ctl-pane');
    if (pane && pane.hidden) panel.showTab(hit.tab);
    if (hit.el !== hit.sec.querySelector('.ctl-ghead') && !hit.sec.classList.contains('ctl-open')) hit.sec.querySelector('.ctl-ghead').click();
    if (!panel.isOpen()) panel.show();
    setTimeout(() => {
      const r = hit.el.getBoundingClientRect(), b = body.getBoundingClientRect();
      if (r.top < b.top + 8 || r.bottom > b.bottom - 8) body.scrollTop += r.top - b.top - b.height / 3;
    }, 380);   // after a group has slid open
  }

  let sayUntil = 0, sayText = '';
  function say(t) { sayText = t; sayUntil = performance.now() + 1400; }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.1); last = now;
    panel.tick(dt);
    panel.status(now < sayUntil ? sayText : 'Preview');
    requestAnimationFrame(frame);
  }

  addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || !e.data.pb) return;
    if (e.data.type === 'build') build(e.data);
    if (e.data.type === 'pick' && panel) mark(e.data.id, true);
  });
  post({ type: 'ready' });
})();
