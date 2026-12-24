/* Splat Tide: planning a camera move (the gallery page's Camera path). A list of views, each one a place, a direction and a lens, with the seconds it
   takes to get there; engine.js (pathAt) makes the move from it. The views are kept in the panel as text, a list for each scene file, so saving, undo and
   video exports carry them; the small pictures beside them are only kept in this browser.

   createPlan({ panel(), name(), here(), go(view), grab(), clock, say, busy }) → { rows, views(), held, step(), stop() } */
'use strict';
(() => {
  const CSS = `
.sp-plan { display: flex; flex-direction: column; gap: 10px; padding: 2px 0 8px; font: 12px/1.3 var(--ctl-font, inherit); color: var(--th-ink); }
.sp-line { position: relative; display: flex; gap: 2px; height: 28px; cursor: pointer; touch-action: none; }
.sp-line i { display: block; min-width: 3px; border-radius: 4px; background: color-mix(in srgb, var(--th-ink) 16%, transparent); }
.sp-line i.on { background: color-mix(in srgb, var(--qs-tint, var(--th-ink)) 60%, transparent); }
.sp-line b { position: absolute; top: -3px; bottom: -3px; width: 2px; margin-left: -1px; border-radius: 2px; background: var(--th-ink); pointer-events: none; }
.sp-time { display: flex; justify-content: space-between; color: var(--th-ink2); font-variant-numeric: tabular-nums; }
.sp-view { display: flex; align-items: center; gap: 8px; min-height: 48px; }
.ctl-panel .sp-plan .sp-pic { flex: none; width: 76px; height: 44px; padding: 0; border: 1px solid transparent; border-radius: 6px; cursor: pointer; background: color-mix(in srgb, var(--th-ink) 10%, transparent) center / cover; }
.ctl-panel .sp-plan .sp-view[aria-current="true"] .sp-pic { border-color: var(--qs-tint, var(--th-ink)); }
.sp-name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sp-sec { display: flex; align-items: center; gap: 4px; color: var(--th-ink2); }
.sp-sec input { width: 44px; height: 28px; border: 0; border-radius: 6px; padding: 0 6px; text-align: right; font: inherit; font-size: max(12px, var(--sp-fs, 12px)); color: var(--th-ink); background: color-mix(in srgb, var(--th-ink) 10%, transparent); font-variant-numeric: tabular-nums; }
.ctl-panel .sp-plan .sp-x { min-width: 0; min-height: 0; margin: 0; box-shadow: none; width: 26px; height: 32px; padding: 0; border: 0; border-radius: 6px; background: none; color: var(--th-ink2); cursor: pointer; display: grid; place-items: center; }
.ctl-panel .sp-plan .sp-x:hover { color: var(--th-ink); background: color-mix(in srgb, var(--th-ink) 10%, transparent); }
.ctl-panel .sp-plan .sp-x[disabled] { opacity: .25; pointer-events: none; }
.sp-x svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.sp-plan :focus-visible { outline: 2px solid var(--th-ink); outline-offset: 1px; }
.sp-none { color: var(--th-ink2); }
@media (pointer: coarse) { .sp-plan { --sp-fs: 16px; } .ctl-panel .sp-plan .sp-x { width: 32px; height: 40px; } }`;
  const ICON = {up: '<path d="M8 13V3M4 7l4-4 4 4"/>', set: '<path d="M2 5.5h2.5L6 3.5h4l1.5 2H14v7H2z"/><circle cx="8" cy="8.8" r="2.2"/>', cut: '<path d="M4 4l8 8M12 4l-8 8"/>'};
  const secs = v => (Math.round(v * 10) / 10).toFixed(1) + ' s';

  function createPlan(o) {
    const PICS = 'splat-tide-views'; let pics = {}; try { pics = JSON.parse(localStorage.getItem(PICS) || '{}'); } catch (e) {}
    const S = o.clock.S, val = k => o.panel().values[k]; let text = null, all = {}, box = null, drawn = '', head = null, time = null, line = null;
    const read = () => { const t = val('path') || '{}'; if (t !== text) { text = t; try { all = JSON.parse(t) || {}; } catch (e) { all = {}; } } return all; };
    const views = () => { const v = read()[o.name()]; return Array.isArray(v) ? v : []; };
    function write(list) { const next = Object.assign({}, read()); if (list.length) next[o.name()] = list; else delete next[o.name()]; o.panel().set('path', JSON.stringify(next)); fit(); draw(); }
    const total = () => SplatTide.pathTime(views(), {camround: val('camround')});
    const starts = () => { let t = 0; return views().map((v, i) => i ? (t += v.s) : 0); };                 // when each view is reached
    const fit = () => { const t = total(); if (t > 0) o.panel().set('cfx_secs', Math.max(1, Math.ceil(t - 1e-6))); };       // the Render tab makes the whole move
    const cam = c => { if (val('cam') !== c) o.panel().set('cam', c); };
    const plan = {held: false, views, total,
      stop() { plan.held = false; cam('still'); },
      play() {
        if (views().length < 2) { o.say('Add at least two views first.', 3500); return; }
        if (val('cam') === 'path' && !plan.held && !ended()) { o.go(null); plan.stop(); return; }               // playing: stop where it is
        if (!plan.held || ended()) S.camT = 0; plan.held = false; cam('path');
      },
      async add() {
        const v = o.here(); if (!v) return;
        const list = views().slice(); v.id = Math.random().toString(36).slice(2, 8); v.s = 4; list.push(v);
        o.go(v); plan.stop(); await shoot(v.id); write(list); S.camT = starts()[list.length - 1];
      },
      step() { if (box && box.isConnected && box.offsetParent) mark(); },
    };
    const ended = () => val('camround') !== 'on' && S.camT >= total();
    async function shoot(id) {
      const src = await o.grab(); if (!src) return; pics[id] = src;
      const used = JSON.stringify(read()); for (const k in pics) if (k !== id && !used.includes('"' + k + '"')) delete pics[k];
      try { localStorage.setItem(PICS, JSON.stringify(pics)); } catch (e) {}
    }
    function show(i) { const v = views()[i]; if (!v) return; S.camT = starts()[i]; o.go(v); plan.stop(); }
    async function change(i, what) {
      const list = views().slice(), v = list[i]; if (!v) return;
      if (what === 'cut') list.splice(i, 1);
      else if (what === 'up') { if (!i) return; const w = list[i - 1], s = v.s; list[i - 1] = Object.assign({}, v, {s: w.s}); list[i] = Object.assign({}, w, {s}); }      // (the times stay where they are)
      else { const h = o.here(); if (!h) return; list[i] = Object.assign(h, {id: v.id, s: v.s}); await shoot(v.id); drawn = ''; }
      write(list);
    }
    function draw() {
      if (!box) return;
      const list = views(), round = val('camround') === 'on', key = JSON.stringify([list.map(v => [v.id, v.s]), round]); if (key === drawn) return; drawn = key;
      line.innerHTML = ''; const t = total();
      list.forEach((v, i) => { const s = i < list.length - 1 ? list[i + 1].s : round ? list[0].s : 0; if (s > 0) { const e = document.createElement('i'); e.style.flex = s + ' 1 0'; line.appendChild(e); } });
      line.appendChild(head); line.style.display = time.style.display = t > 0 ? '' : 'none';
      const rows = box.querySelector('.sp-list'); rows.innerHTML = '';
      if (!list.length) { rows.innerHTML = '<div class="sp-none">No views yet. Move the camera where you want to begin and press Add this view, then move on and add the next.</div>'; return; }
      list.forEach((v, i) => {
        const r = document.createElement('div'), n = 'View ' + (i + 1), timed = i > 0 || round; r.className = 'sp-view';
        const b = (what, tip, off) => '<button type="button" class="sp-x" data-do="' + what + '" title="' + tip + '" aria-label="' + tip + ', ' + n + '"' + (off ? ' disabled' : '') + '><svg viewBox="0 0 16 16">' + ICON[what] + '</svg></button>';
        r.innerHTML = '<button type="button" class="sp-pic" title="Go there" aria-label="Go to ' + n + '"></button><span class="sp-name">' + n + '</span>' +
          (timed ? '<label class="sp-sec" title="Seconds it takes to get here' + (i ? '' : ' again') + '. 0 is a cut."><input type="number" min="0" max="120" step="0.5" inputmode="decimal" aria-label="Seconds to ' + n + '"> s</label>' : '<span class="sp-sec">Start</span>') +
          b('up', 'Earlier', !i) + b('set', 'Replace with what you see now') + b('cut', 'Remove');
        if (pics[v.id]) r.firstChild.style.backgroundImage = 'url(' + pics[v.id] + ')';
        r.firstChild.onclick = () => show(i);
        r.querySelectorAll('[data-do]').forEach(x => { x.onclick = () => change(i, x.dataset.do); });
        const f = r.querySelector('input'); if (f) { f.value = v.s; f.onchange = () => { const s = Math.max(0, Math.min(120, parseFloat(f.value) || 0)); f.value = s; const l = views().slice(); l[i] = Object.assign({}, l[i], {s}); write(l); }; }
        rows.appendChild(r);
      });
    }
    function mark() {
      draw(); const t = total(); if (!(t > 0)) return;
      const round = val('camround') === 'on', at = round ? S.camT % t : Math.min(S.camT, t), begin = starts(); head.style.left = at / t * 100 + '%';
      time.firstChild.textContent = secs(at); time.lastChild.textContent = secs(t);
      let cur = 0; begin.forEach((b, i) => { if (at >= b - 1e-3) cur = i; });
      box.querySelectorAll('.sp-view').forEach((r, i) => r.setAttribute('aria-current', String(i === cur)));
      const play = [...o.panel().__root.querySelectorAll('button')].find(b => /^(Play the path|Stop the path)$/.test(b.textContent)), want = val('cam') === 'path' && !plan.held && !ended() ? 'Stop the path' : 'Play the path';
      if (play && play.textContent !== want) play.textContent = want;
    }
    function build(d) {
      if (!document.getElementById('sp-css')) { const s = document.createElement('style'); s.id = 'sp-css'; s.textContent = CSS; document.head.appendChild(s); }
      box = d; d.className = 'sp-plan'; d.innerHTML = '<div class="sp-line" title="Drag to look at any moment"></div><div class="sp-time"><span></span><span></span></div><div class="sp-list"></div>';
      line = d.children[0]; time = d.children[1]; head = document.createElement('b'); drawn = '';
      const to = e => { const r = line.getBoundingClientRect(); S.camT = Math.max(0, Math.min(.9999, (e.clientX - r.left) / r.width)) * total(); plan.held = true; cam('path'); };
      line.onpointerdown = e => { line.setPointerCapture(e.pointerId); to(e); }; line.onpointermove = e => { if (e.buttons) to(e); };
      draw();
    }
    plan.rows = [
      {k: 'cam', type: 'chips', seg: true, label: 'Camera', options: [['walk', 'Walks by itself'], ['still', 'Stands still'], ['path', 'Your path']], value: 'walk', tip: 'Stands still is for finding views: look round and hold the picture to move. Your path plays the views below.'},
      {type: 'buttons', buttons: [{label: 'Add this view', onClick: () => plan.add()}, {label: 'Play the path', onClick: () => plan.play()}]},
      {type: 'custom', build},
      {k: 'camway', type: 'chips', seg: true, label: 'Through the views', options: [['flow', 'In one flow'], ['stop', 'Rests at each']], value: 'flow', tip: 'In one flow: a smooth curve that only slows down at the beginning and the end. Rests at each: it settles on every view, then sets off again.'},
      {k: 'camround', type: 'chips', seg: true, label: 'At the end', options: [['off', 'Stays'], ['on', 'Goes round']], value: 'off', tip: 'Goes round: back to the first view and on again, without a seam. The first view then has a time too: the way back.'},
      {k: 'camlens', type: 'chips', seg: true, label: 'Focus and field of view', options: [['views', 'From the views'], ['own', 'From the controls']], value: 'views', tip: 'From the views: each view remembers its focus distance and field of view, so the move can pull focus or zoom.'},
      {type: 'buttons', buttons: [{label: 'Export the path as a video', onClick: () => {
        if (views().length < 2) { o.say('Add at least two views first.', 3500); return; }
        plan.held = false; cam('path'); fit(); if (total() > 600) o.say('A video can be 10 minutes at most.', 4000); Confluence.render.start();
      }}]},
      {type: 'note', text: 'Size, frame rate and quality are in the Render tab.'},
      {k: 'path', type: 'text', label: 'Views', value: '{}', maxLength: 200000, when: () => false},
    ];
    return plan;
  }
  Object.assign(SplatTide, {createPlan});
})();
