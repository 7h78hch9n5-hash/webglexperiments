/* The canvas tool: crop or resize the composition's picture, on the picture itself (the Canvas button over it, or C).

   Crop: a frame with handles over the picture; what is inside becomes the new picture. Type, shapes and lights stay where they
   are; a layer that fills the picture (an experiment, a video) fills the new one. The frame may also be made larger than the
   picture. Resize: the picture takes the new size and every layer keeps its place in it, in %.
   A shape (16:9…) locks the frame's proportions and keeps the picture's short side in pixels, so a tall crop of a full HD piece
   is a full 1080 × 1920. Enter or Apply does it, Escape or Cancel leaves everything as it was. One step in History. */

const SHAPES = [['free', 'Free'], ['16:9', '16:9'], ['9:16', '9:16'], ['1:1', '1:1'], ['4:5', '4:5'], ['4:3', '4:3'], ['21:9', '21:9']];
const ratio = (s) => { const [a, b] = s.split(':'); return a / b; };
const MIN = 64, MAX = 7680;
const even = (v) => Math.max(MIN, Math.min(MAX, Math.round(v / 2) * 2));
const pic = (s) => {
  if (s === 'free') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/></svg>';
  const r = ratio(s), w = r >= 1 ? 18 : 18 * r, h = r >= 1 ? 18 / r : 18;
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="' + (12 - w / 2) + '" y="' + (12 - h / 2) + '" width="' + w + '" height="' + h + '" rx="1.5"/></svg>';
};

/* T = { comp, stageRect(), apply(w, h, crop) (crop: { x, y, w, h } in the old picture's px, or null), changed(on) } */
export function createCanvasTool(T) {
  const S = { on: false, r: null, m: 1, lock: 'free', mode: 'crop' };
  const el = document.createElement('div'); el.className = 'st-crop'; el.hidden = true;
  el.innerHTML = '<div class="cr-frame"><i class="cr-thirds"></i>' + ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se'].map((h) => '<b data-h="' + h + '"></b>').join('') + '<span class="cr-size"></span></div>';
  const bar = document.createElement('div'); bar.className = 'st-cropbar'; bar.hidden = true; bar.setAttribute('role', 'dialog'); bar.setAttribute('aria-label', 'Crop or resize the canvas');
  bar.innerHTML = '<div class="cr-row cr-shapes" role="radiogroup" aria-label="Shape">' + SHAPES.map(([v, n]) => '<button type="button" role="radio" data-s="' + v + '">' + pic(v) + '<span>' + n + '</span></button>').join('') + '</div>' +
    '<div class="cr-row"><span class="cr-seg" role="radiogroup" aria-label="What happens to the layers"><button type="button" role="radio" data-m="crop" title="Cut the picture: type, shapes and lights stay where they are">Crop</button>' +
    '<button type="button" role="radio" data-m="resize" title="Change the size: every layer moves along to fit">Resize</button></span>' +
    '<label><input type="number" data-d="w" min="64" max="7680" step="2" aria-label="Width in pixels"></label><span class="cr-x">×</span><label><input type="number" data-d="h" min="64" max="7680" step="2" aria-label="Height in pixels"></label>' +
    '<button type="button" class="cr-b" data-a="cancel" title="Leave it as it was (Escape)">Cancel</button><button type="button" class="cr-b cr-ok" data-a="apply" title="Apply (Enter)">Apply</button></div>';
  document.body.append(el, bar);
  const fr = el.firstChild, size = el.querySelector('.cr-size'), wI = bar.querySelector('[data-d=w]'), hI = bar.querySelector('[data-d=h]');

  const out = () => [even(S.r.w * S.m), even(S.r.h * S.m)];
  /* the largest frame of a shape inside the picture, round the middle of the frame as it is */
  function shape(s) {
    S.lock = s; if (s === 'free') return;
    const c = T.comp, k = ratio(s), cx = S.r.x + S.r.w / 2, cy = S.r.y + S.r.h / 2;
    let w = c.w, h = w / k; if (h > c.h) { h = c.h; w = h * k; }
    S.r = { w, h, x: Math.max(0, Math.min(c.w - w, cx - w / 2)), y: Math.max(0, Math.min(c.h - h, cy - h / 2)) };
    S.m = Math.min(c.w, c.h) / Math.min(w, h);
  }
  function typed(which, v) {
    v = even(v);
    if (S.lock !== 'free') { S.m = which === 'w' ? v / S.r.w : v / S.r.h; return; }
    const w = which === 'w' ? v / S.m : S.r.w, h = which === 'h' ? v / S.m : S.r.h;
    S.r = { x: S.r.x + (S.r.w - w) / 2, y: S.r.y + (S.r.h - h) / 2, w, h };
  }
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.s) shape(b.dataset.s);
    else if (b.dataset.m) S.mode = b.dataset.m;
    else if (b.dataset.a === 'cancel') return api.set(false);
    else if (b.dataset.a === 'apply') return apply();
    fields(true);
  });
  [wI, hI].forEach((i) => {
    i.addEventListener('change', () => { if (+i.value) typed(i.dataset.d, +i.value); fields(true); });
    i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { if (+i.value) typed(i.dataset.d, +i.value); apply(); } else if (e.key === 'Escape') api.set(false); });
  });
  function fields(all) {
    const [w, h] = out();
    if (all || document.activeElement !== wI) wI.value = w; if (all || document.activeElement !== hI) hI.value = h;
    size.textContent = w + ' × ' + h;
    bar.querySelectorAll('[data-s]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.s === S.lock)));
    bar.querySelectorAll('[data-m]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.m === S.mode)));
    fr.classList.toggle('resize', S.mode === 'resize');
  }

  /* the handles, and the frame itself (moves it). Shift keeps the proportions; the picture's own edges and middle hold it a little */
  fr.addEventListener('pointerdown', (e) => {
    if (e.button) return; e.preventDefault(); if (document.activeElement) document.activeElement.blur();
    const c = T.comp, h = e.target.dataset.h || '', k = T.stageRect().w / c.w, a = Object.assign({}, S.r), x0 = e.clientX, y0 = e.clientY, near = 8 / k, least = MIN / S.m;
    fr.setPointerCapture(e.pointerId);
    const hold = (v, to) => { for (const t of to) if (Math.abs(v - t) < near) return t; return v; };
    const mv = (ev) => {
      const dx = (ev.clientX - x0) / k, dy = (ev.clientY - y0) / k, r = Object.assign({}, a);
      if (!h) {
        r.x = a.x + dx; r.y = a.y + dy;
        r.x = hold(r.x, [0, c.w - a.w, (c.w - a.w) / 2]); r.y = hold(r.y, [0, c.h - a.h, (c.h - a.h) / 2]);
      } else {
        const keep = S.lock !== 'free' ? ratio(S.lock) : ev.shiftKey ? a.w / a.h : 0;
        let l = a.x, t = a.y, R = a.x + a.w, B = a.y + a.h;
        if (h.includes('w')) l = Math.min(R - least, hold(l + dx, [0])); if (h.includes('e')) R = Math.max(l + least, hold(R + dx, [c.w]));
        if (h.includes('n')) t = Math.min(B - least, hold(t + dy, [0])); if (h.includes('s')) B = Math.max(t + least, hold(B + dy, [c.h]));
        if (keep) {
          let w = R - l, hh = B - t;
          if (h === 'e' || h === 'w') { hh = w / keep; t = a.y + (a.h - hh) / 2; } else if (h === 'n' || h === 's') { w = hh * keep; l = a.x + (a.w - w) / 2; }
          else { if (w / hh > keep) hh = w / keep; else w = hh * keep; if (h.includes('w')) l = R - w; if (h.includes('n')) t = B - hh; }
          R = l + w; B = t + hh;
        }
        Object.assign(r, { x: l, y: t, w: R - l, h: B - t });
      }
      S.r = r; fields();
    };
    const up = () => { fr.removeEventListener('pointermove', mv); fr.removeEventListener('pointerup', up); fr.removeEventListener('pointercancel', up); };
    fr.addEventListener('pointermove', mv); fr.addEventListener('pointerup', up); fr.addEventListener('pointercancel', up);
  });
  fr.addEventListener('dblclick', () => apply());

  function apply() {
    const [w, h] = out(), r = S.r, mode = S.mode; api.set(false);
    if (w === T.comp.w && h === T.comp.h && (mode === 'resize' || (Math.abs(r.x) < 0.5 && Math.abs(r.y) < 0.5))) return;
    T.apply(w, h, mode === 'crop' ? r : null);
  }
  addEventListener('keydown', (e) => {
    if (!S.on || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); api.set(false); }
    else if (e.key === 'Enter' && !(e.target.closest && e.target.closest('button, input'))) { e.preventDefault(); e.stopImmediatePropagation(); apply(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName || '')) { e.preventDefault(); e.stopImmediatePropagation(); }   // (nothing is deleted behind the frame)
  }, true);

  const api = {
    get on() { return S.on; }, state: S,
    set(on) {
      on = !!on; if (on === S.on) return; S.on = on;
      if (on) { const c = T.comp; Object.assign(S, { r: { x: 0, y: 0, w: c.w, h: c.h }, m: 1, lock: 'free' }); fields(true); }
      el.hidden = bar.hidden = !on; T.changed(on);
    },
    /* how much room the bar takes over the picture */
    room: () => (S.on ? bar.offsetHeight + 22 : 0),
    tick(R, bottom) {
      if (!S.on) return;
      const k = R.w / T.comp.w;
      Object.assign(el.style, { left: R.l + 'px', width: R.r - R.l + 'px', height: bottom + 'px' });
      Object.assign(fr.style, { left: R.x - R.l + S.r.x * k + 'px', top: R.y + S.r.y * k + 'px', width: S.r.w * k + 'px', height: S.r.h * k + 'px' });
      bar.style.maxWidth = R.r - R.l - 16 + 'px';
    },
  };
  return api;
}

/* a crop: the layers with a place of their own stay where they are on the picture. Their place is in % of the picture and their
   size goes with its short side, so both are worked out again, in every value, look, scene and keyframe that holds them */
export function cropLayers(comp, r, fills) {
  const W = comp.w, H = comp.h, k = Math.min(W, H) / Math.min(r.w, r.h), round = (v) => Math.round(v * 1000) / 1000;
  const to = { _x: (v) => round((v / 100 * W - r.x) / r.w * 100), _y: (v) => round((v / 100 * H - r.y) / r.h * 100), _scale: (v) => round(v * k) };
  for (const L of comp.layers) {
    const keys = (comp.keys || {})[L.id] || {}, sets = [L.values].concat((L.looks || []).map((b) => b.values), (comp.scenes || []).map((s) => (s.cells[L.id] || {}).values)).filter(Boolean);
    const rest = { _x: 50, _y: 50, _scale: 1 };
    if (fills(L) && !Object.keys(to).some((q) => keys[q] || sets.some((v) => q in v && v[q] !== rest[q]))) continue;      // it fills the picture: it fills the new one
    for (const q in to) {
      if (!(q in L.values)) L.values[q] = rest[q];
      new Set(sets).forEach((v) => { if (q in v) v[q] = to[q](v[q]); });
      (keys[q] || []).forEach((x) => { x.v = to[q](x.v); });
    }
  }
}
