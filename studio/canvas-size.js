/* The canvas tool: a new shape or size for the composition's picture (the Canvas button over it, or C). Three things are kept apart here:

   the shape (16:9…), the pixels of the exported video (Export: they never depend on the window), and how large the picture is shown, which is whatever
   room the panels leave and is nobody's business but the screen's.

   Resize: every layer is fitted to the new shape. The picture itself takes the new shape while the tool is open, so what you see is what you get.
   Crop: a frame over the picture; exactly what is inside becomes the new picture, experiments included (they keep the canvas they were drawn on, layer.cv
   in core/engine.js). The frame may also be pulled outward; an experiment that filled the picture then fills the larger one.
   In both the short side in pixels stays what Export says. Enter or Apply does it, Escape or Cancel leaves everything as it was. One step in History. */

const SHAPES = [['free', 'Free'], ['16:9', '16:9'], ['9:16', '9:16'], ['1:1', '1:1'], ['4:5', '4:5'], ['4:3', '4:3'], ['21:9', '21:9']];
const ratio = (s) => { const [a, b] = s.split(':'); return a / b; };
const MIN = 64, MAX = 7680, RES = [[720, '720p'], [1080, '1080p'], [1440, '1440p'], [2160, '4K']];
const WORDS = { resize: 'Every layer is fitted to the new shape', crop: 'What is inside the frame stays, the rest goes' };
const even = (v) => Math.max(MIN, Math.min(MAX, Math.round(v / 2) * 2));
const pic = (s) => {
  if (s === 'free') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/></svg>';
  const r = ratio(s), w = r >= 1 ? 18 : 18 * r, h = r >= 1 ? 18 / r : 18;
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="' + (12 - w / 2) + '" y="' + (12 - h / 2) + '" width="' + w + '" height="' + h + '" rx="1.5"/></svg>';
};

/* the size of a shape (width / height) whose short side is s, never longer than MAX */
const sized = (k, s) => { const q = Math.min(1, MAX / (s * Math.max(k, 1 / k))); return (k >= 1 ? [s * k * q, s * q] : [s * q, s / k * q]).map(even); };

/* T = { comp, stageRect(), shapeOf(w, h) (its name, or 'free'), apply(w, h, crop) (crop: { x, y, w, h } in the old picture's px, or null),
   trying(w, h) (Resize: this shape is being looked at), changed(on) } */
export function createCanvasTool(T) {
  /* out: the pixels of the export; r: the frame, and v: the part of the plane to keep in view, both in px of the picture as it is */
  const S = { on: false, r: null, v: null, out: [0, 0], short: 1080, lock: 'free', mode: 'resize' };
  try { if (localStorage.getItem('studio-canvas-mode') === 'crop') S.mode = 'crop'; } catch (e) {}
  const el = document.createElement('div'); el.className = 'st-crop'; el.hidden = true;
  el.innerHTML = '<div class="cr-frame"><i class="cr-thirds"></i>' + ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se'].map((h) => '<b data-h="' + h + '"></b>').join('') + '</div>';
  const bar = document.createElement('div'); bar.className = 'st-cropbar'; bar.hidden = true; bar.setAttribute('role', 'dialog'); bar.setAttribute('aria-label', 'Resize or crop the canvas');
  bar.innerHTML = '<div class="cr-row"><span class="cr-seg" role="radiogroup" aria-label="What happens to the layers"><button type="button" role="radio" data-m="resize">Resize</button><button type="button" role="radio" data-m="crop">Crop</button></span><span class="cr-say"></span></div>' +
    '<div class="cr-row cr-shapes" role="radiogroup" aria-label="Shape">' + SHAPES.map(([v, n]) => '<button type="button" role="radio" data-s="' + v + '">' + pic(v) + '<span>' + n + '</span></button>').join('') + '</div>' +
    '<div class="cr-row cr-wrap"><span class="cr-lab" title="The pixels of the exported video. They do not depend on the window or the panels.">Export</span><span class="cr-seg cr-res" role="radiogroup" aria-label="Export size, on the shorter side">' + RES.map(([v, n]) => '<button type="button" role="radio" data-r="' + v + '">' + n + '</button>').join('') + '</span>' +
    '<span class="cr-n"><input type="number" data-d="w" min="64" max="7680" step="2" aria-label="Export width in pixels"><span class="cr-x">×</span><input type="number" data-d="h" min="64" max="7680" step="2" aria-label="Export height in pixels"><span class="cr-x">px</span></span>' +
    '<span class="cr-end"><button type="button" class="cr-b" data-a="cancel" title="Leave it as it was (Escape)">Cancel</button><button type="button" class="cr-b cr-ok" data-a="apply" title="Apply (Enter)">Apply</button></span></div>';
  document.body.append(el, bar);
  const fr = el.firstChild, wI = bar.querySelector('[data-d=w]'), hI = bar.querySelector('[data-d=h]');

  /* the largest frame of a shape inside the picture, round the middle of the frame as it is */
  function frame(k) {
    const c = T.comp, cx = S.r.x + S.r.w / 2, cy = S.r.y + S.r.h / 2;
    let w = c.w, h = w / k; if (h > c.h) { h = c.h; w = h * k; }
    if (Math.abs(w - c.w) < 1.5 && Math.abs(h - c.h) < 1.5) { w = c.w; h = c.h; }               // (the picture's own shape: all of it)
    S.r = { w, h, x: Math.max(0, Math.min(c.w - w, cx - w / 2)), y: Math.max(0, Math.min(c.h - h, cy - h / 2)) };
  }
  /* the picture and the frame are both kept in view (not while the frame is being dragged) */
  function look() {
    const c = T.comp, r = S.mode === 'crop' ? S.r : { x: 0, y: 0, w: c.w, h: c.h }, x = Math.min(0, r.x), y = Math.min(0, r.y);
    S.v = { x, y, w: Math.max(c.w, r.x + r.w) - x, h: Math.max(c.h, r.y + r.h) - y };
  }
  const now = () => S.out[0] / S.out[1];
  function shape(s) { S.lock = s; if (s === 'free') return; S.out = sized(ratio(s), S.short); frame(ratio(s)); }
  function typed(which, v) {
    v = even(v);
    if (S.lock !== 'free') { const k = ratio(S.lock); S.short = Math.min(MAX, which === 'w' ? (k >= 1 ? v / k : v) : (k >= 1 ? v : v * k)); S.out = sized(k, S.short); S.short = Math.min(...S.out); return; }
    S.out[which === 'w' ? 0 : 1] = v; S.short = Math.min(...S.out); frame(now());
  }
  const type = (i) => { const d = i.dataset.d === 'w' ? 0 : 1; if (+i.value && even(+i.value) !== S.out[d]) typed(i.dataset.d, +i.value); };
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.s) shape(b.dataset.s);
    else if (b.dataset.r) { const k = S.lock === 'free' ? now() : ratio(S.lock); S.short = +b.dataset.r; S.out = sized(k, S.short); }
    else if (b.dataset.m) { S.mode = b.dataset.m; try { localStorage.setItem('studio-canvas-mode', S.mode); } catch (e2) {} if (S.mode === 'crop') frame(S.lock === 'free' ? now() : ratio(S.lock)); }
    else if (b.dataset.a === 'cancel') return api.set(false);
    else if (b.dataset.a === 'apply') return apply();
    fields(true);
  });
  [wI, hI].forEach((i) => {
    i.addEventListener('change', () => { type(i); fields(true); });
    i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { type(i); apply(); } else if (e.key === 'Escape') api.set(false); });
  });
  function fields(rest) {
    const [w, h] = S.out;
    if (rest || document.activeElement !== wI) wI.value = w; if (rest || document.activeElement !== hI) hI.value = h;
    const on = (q, d, v) => bar.querySelectorAll('[data-' + q + ']').forEach((b) => b.setAttribute('aria-checked', String(b.dataset[d] === String(v))));
    on('s', 's', S.lock); on('m', 'm', S.mode); on('r', 'r', Math.min(w, h));
    bar.querySelector('.cr-say').textContent = S.lock === 'free' && S.mode === 'resize' ? 'Type any width and height below' : WORDS[S.mode];
    fr.hidden = S.mode !== 'crop';
    if (rest) { look(); T.trying(...(S.mode === 'resize' ? S.out : [0, 0])); }
  }

  /* the handles, and the frame itself (moves it). Shift keeps the proportions; the picture's own edges and middle hold it a little */
  fr.addEventListener('pointerdown', (e) => {
    if (e.button) return; e.preventDefault(); if (document.activeElement) document.activeElement.blur();
    const c = T.comp, h = e.target.dataset.h || '', R0 = T.stageRect(), k = R0.w / c.w, a = Object.assign({}, S.r), x0 = e.clientX, y0 = e.clientY, near = 8 / k, least = Math.min(c.w, c.h) * 0.06;
    // no farther out than what can be seen
    const L0 = Math.min(0, (R0.l + 8 - R0.x) / k), R1 = Math.max(c.w, (R0.r - 8 - R0.x) / k), T0 = Math.min(0, (api.room() - R0.y) / k), B1 = Math.max(c.h, (R0.b - 8 - R0.y) / k);
    fr.setPointerCapture(e.pointerId);
    const hold = (v, to) => { for (const t of to) if (Math.abs(v - t) < near) return t; return v; }, in2 = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const mv = (ev) => {
      const dx = (ev.clientX - x0) / k, dy = (ev.clientY - y0) / k, r = Object.assign({}, a);
      if (!h) {
        r.x = in2(hold(a.x + dx, [0, c.w - a.w, (c.w - a.w) / 2]), L0, R1 - a.w); r.y = in2(hold(a.y + dy, [0, c.h - a.h, (c.h - a.h) / 2]), T0, B1 - a.h);
      } else {
        const keep = S.lock !== 'free' ? ratio(S.lock) : ev.shiftKey ? a.w / a.h : 0;
        let l = a.x, t = a.y, R = a.x + a.w, B = a.y + a.h;
        if (h.includes('w')) l = Math.min(R - least, Math.max(L0, hold(l + dx, [0]))); if (h.includes('e')) R = Math.max(l + least, Math.min(R1, hold(R + dx, [c.w])));
        if (h.includes('n')) t = Math.min(B - least, Math.max(T0, hold(t + dy, [0]))); if (h.includes('s')) B = Math.max(t + least, Math.min(B1, hold(B + dy, [c.h])));
        if (keep) {
          let w = R - l, hh = B - t;
          if (h === 'e' || h === 'w') { hh = w / keep; t = a.y + (a.h - hh) / 2; } else if (h === 'n' || h === 's') { w = hh * keep; l = a.x + (a.w - w) / 2; }
          else { if (w / hh > keep) w = hh * keep; else hh = w / keep; if (h.includes('w')) l = R - w; if (h.includes('n')) t = B - hh; }
          R = l + w; B = t + hh;
        }
        Object.assign(r, { x: l, y: t, w: R - l, h: B - t });
        if (S.lock === 'free') S.out = sized(r.w / r.h, S.short);
      }
      S.r = r; fields();
    };
    const up = () => { fr.removeEventListener('pointermove', mv); fr.removeEventListener('pointerup', up); fr.removeEventListener('pointercancel', up); if (S.on) fields(true); };
    fr.addEventListener('pointermove', mv); fr.addEventListener('pointerup', up); fr.addEventListener('pointercancel', up);
  });
  fr.addEventListener('dblclick', () => apply());

  function apply() {
    const [w, h] = S.out, r = S.r, c = T.comp, crop = S.mode === 'crop' && !(Math.abs(r.x) < 0.5 && Math.abs(r.y) < 0.5 && Math.abs(r.w - c.w) < 0.5 && Math.abs(r.h - c.h) < 0.5); api.set(false);
    if (w === c.w && h === c.h && !crop) return;
    T.apply(w, h, crop ? r : null);
  }
  addEventListener('keydown', (e) => {
    if (!S.on || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); api.set(false); }
    else if (e.key === 'Enter' && !(e.target.closest && e.target.closest('button, input'))) { e.preventDefault(); e.stopImmediatePropagation(); apply(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName || '')) { e.preventDefault(); e.stopImmediatePropagation(); }   // (nothing is deleted behind the frame)
  }, true);

  const api = {
    get on() { return S.on; }, state: S,
    /* the part of the plane to show, in px of the picture (null: the picture) */
    get view() { return S.on && S.mode === 'crop' ? S.v : null; },
    set(on) {
      on = !!on; if (on === S.on) return; S.on = on;
      if (on) { const c = T.comp; Object.assign(S, { r: { x: 0, y: 0, w: c.w, h: c.h }, out: [c.w, c.h], short: Math.min(c.w, c.h), lock: T.shapeOf(c.w, c.h) }); fields(true); }
      else T.trying(0, 0);
      el.hidden = bar.hidden = !on; T.changed(on);
    },
    /* how much room the bar takes over the picture */
    room: () => (S.on ? bar.offsetHeight + 18 : 0),
    tick(R) {
      if (!S.on) return;
      const k = R.w / T.comp.w;
      Object.assign(el.style, { left: R.l + 'px', width: R.r - R.l + 'px', height: R.b + 'px', display: S.mode === 'crop' ? '' : 'none' });
      if (S.mode === 'crop') Object.assign(fr.style, { left: R.x - R.l + S.r.x * k + 'px', top: R.y + S.r.y * k + 'px', width: S.r.w * k + 'px', height: S.r.h * k + 'px' });
      bar.style.maxWidth = R.r - R.l - 16 + 'px';
    },
  };
  return api;
}

const REST = { _x: 50, _y: 50, _scale: 1, _rot: 0 };
/* every set of values that places a layer (its own, its looks', its scenes'), and its keyframes */
function placing(comp, L) {
  const keys = (comp.keys || {})[L.id] || {}, sets = [...new Set([L.values].concat((L.looks || []).map((b) => b.values), (comp.scenes || []).map((s) => (s.cells[L.id] || {}).values)).filter(Boolean))];
  const one = (q) => (keys[q] && keys[q].length ? null : sets.every((v) => !(q in v) || v[q] === (L.values[q] === undefined ? REST[q] : L.values[q])) ? (q in L.values ? L.values[q] : REST[q]) : null);
  // where it stands, when that is one place for the whole piece and it is neither scaled nor turned
  const x = one('_x'), y = one('_y');
  return { keys, sets, at: x != null && y != null && one('_scale') === 1 && one('_rot') === 0 ? [x, y] : null };
}
/* does a canvas of w × h px with its middle at x, y (% of the picture) cover the part r of a picture W × H? */
const covers = (at, w, h, W, H, r) => { const x = at[0] / 100 * W, y = at[1] / 100 * H, e = Math.min(W, H) * 0.004; return x - w / 2 <= r.x + e && y - h / 2 <= r.y + e && x + w / 2 >= r.x + r.w - e && y + h / 2 >= r.y + r.h - e; };
/* the layer fills the picture again, whatever its shape */
export function fillAgain(comp, L) {
  const p = placing(comp, L); delete L.cv;
  for (const q in REST) { p.sets.forEach((v) => { if (q in v) v[q] = REST[q]; }); L.values[q] = REST[q]; }
}

/* a new size: everything keeps its place in %. Returns the cropped layers that would no longer reach the edges, and fill the picture instead */
export function resizeLayers(comp, w, h, fills) {
  const s0 = Math.min(comp.w, comp.h), s1 = Math.min(w, h);
  return comp.layers.filter((L) => {
    if (!L.cv || !fills(L)) return false;
    const p = placing(comp, L);
    return p.at && covers(p.at, L.cv[0] * s0, L.cv[1] * s0, comp.w, comp.h, { x: 0, y: 0, w: comp.w, h: comp.h }) && !covers(p.at, L.cv[0] * s1, L.cv[1] * s1, w, h, { x: 0, y: 0, w, h });
  });
}

/* a crop to r: every layer stays where it is on the picture. Places are in % of the picture. Type, shapes and lights are sized by its short side, so their
   size is worked out again; an experiment keeps the canvas it is drawn on (L.cv, in short sides). Everything is worked out in every value, look, scene and
   keyframe that holds it. Effects count in the short side as well: fxk keeps them as large as they were. */
export function cropLayers(comp, r, fills) {
  const W = comp.w, H = comp.h, s0 = Math.min(W, H), s1 = Math.min(r.w, r.h), k = s0 / s1, round = (v) => Math.round(v * 1000) / 1000;
  const more = (o) => { const q = (o.fxk || 1) * k; if (Math.abs(q - 1) < 1e-3) delete o.fxk; else o.fxk = q; };
  more(comp.master);
  for (const L of comp.layers) {
    const own = !fills(L), { keys, sets, at } = placing(comp, L), cw = L.cv ? L.cv[0] * s0 : W, ch = L.cv ? L.cv[1] * s0 : H;
    if (L.kind === 'adjust') { more(L); continue; }
    if (!own && at && covers(at, cw, ch, W, H, { x: 0, y: 0, w: W, h: H }) && !covers(at, cw, ch, W, H, r)) { fillAgain(comp, L); continue; }     // it filled the picture: it fills the larger one
    const to = { _x: (v) => round((v / 100 * W - r.x) / r.w * 100), _y: (v) => round((v / 100 * H - r.y) / r.h * 100) };
    if (own) { to._scale = (v) => round(v * k); more(L); } else L.cv = [cw / s1, ch / s1];
    for (const q in to) {
      if (!(q in L.values)) L.values[q] = REST[q];
      sets.forEach((v) => { if (q in v) v[q] = to[q](v[q]); });
      (keys[q] || []).forEach((x) => { x.v = to[q](x.v); });
    }
  }
}
