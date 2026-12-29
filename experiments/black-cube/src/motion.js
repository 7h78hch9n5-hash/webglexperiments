'use strict';
/* Black Cube: how things move in time. Used by the field of cubes (Room › How the field moves) and by the pattern on the faces.
   go() bends a clock that runs evenly: step by step with an ease and a rest, or back and forth.
   curves() writes down what one cube does while one wave passes over it (light, height, turn), as a table the shaders look up (uCv in FIELD).
   card() is the small drawing of that in the panel, with handles. */
Cube.motion = (() => {
  const { min, max, floor, abs, sin, cos, PI } = Math, clamp = v => max(0, min(1, v)), smooth = x => x * x * (3 - 2 * x);
  const EASE = {
    smooth: x => x * x * x * (x * (6 * x - 15) + 10),
    out: x => 1 - (1 - x) ** 4,
    in: x => x ** 3.5,
    over: x => 1 + 3.2 * (x - 1) ** 3 + 2.2 * (x - 1) ** 2,
    spring: x => (x >= 1 ? 1 : 1 - Math.exp(-6 * x) * cos(x * PI * 4.5) * (1 - x * x)),
    bounce(x) { for (const [a, b, c] of [[1 / 2.75, 0, 0], [2 / 2.75, 1.5 / 2.75, .75], [2.5 / 2.75, 2.25 / 2.75, .9375], [9, 2.625 / 2.75, .984375]]) if (x < a) return 7.5625 * (x - b) ** 2 + c; },
    line: x => x,
  };
  const EASES = [['smooth', 'Soft both ends'], ['out', 'Quick, then settles'], ['in', 'Slow, then quick'], ['over', 'Overshoots'], ['spring', 'Springs'], ['bounce', 'Bounces'], ['line', 'Even']];
  const one = (x, ease, rest) => { const w = 1 - rest; return x >= w ? 1 : EASE[ease](clamp(x / w)); };       // one move, then a rest
  // t = steps so far, dir = which way they are counted, so an ease is never played backward
  function go(t, dir, way, ease, rest, span) {
    if (way === 'steady') return t; const s = dir < 0 ? -1 : 1, T = t * s;
    if (way === 'step') return s * (floor(T) + one(T - floor(T), ease, rest));
    const u = T / span, k = floor(u), v = one(u - k, ease, rest); return s * span * (k % 2 ? 1 - v : v);
  }
  const bend = (x, b) => smooth(clamp(x)) ** (2 ** (-2.2 * b));
  // how far things have come at x (0..1) of one wave; every part is a share of the wave, squeezed if together they don't fit in it
  function light(V, x) { const k = 1 / max(1, V.mlup + V.mlhold + V.mldown), a = V.mlup * k, b = a + V.mlhold * k, c = b + V.mldown * k; return x < a ? bend(x / a, V.mlupb) : x <= b ? 1 : x < c ? bend((c - x) / (c - b), -V.mldownb) : 0; }
  function height(V, x0) { const x = x0 - V.mrlate - floor(x0 - V.mrlate), k = 1 / max(1, V.mrup + V.mrhold + V.mrdown), a = V.mrup * k, b = a + V.mrhold * k, c = b + V.mrdown * k; return x < a ? EASE[V.mrarr](x / a) : x <= b ? 1 : x < c ? 1 - EASE[V.mrland]((x - b) / (c - b)) : 0; }
  function turned(V, x0) { const x = x0 - V.mrlate, k = 1 / max(1, V.mrup + V.mrhold + V.mrdown), a = max(.02, min(V.mrup * k, 1 - V.mrlate)); return x < 0 ? 0 : x < a ? EASE[V.mrarr](x / a) : 1; }
  const N = 64, table = new Float32Array((N + 1) * 4); let key = '';
  const KEYS = ['mlup', 'mlhold', 'mldown', 'mlupb', 'mldownb', 'mrup', 'mrhold', 'mrdown', 'mrlate', 'mrarr', 'mrland', 'mrise', 'gapy'];
  function curves(V) {
    const now = KEYS.map(k => V[k]).join(); if (now === key) return table; key = now; const low = -V.gapy * .8 / max(.05, V.mrise);          // a swing below its place stops short of the floor
    for (let i = 0; i <= N; i++) { const x = min(i / N, .9999); table[i * 4] = light(V, x); table[i * 4 + 1] = max(low, height(V, x)); table[i * 4 + 2] = i === N ? 1 : turned(V, x); }
    return table;
  }
  /* ---------------------------------------------------------------- the drawing in the panel */
  const SHAPES = { Swell: [.45, .05, .5, 0, 0], Blink: [.04, .3, .06, 0, 0], Flash: [.03, 0, .3, .5, .7], Afterglow: [.05, .05, .9, .4, .7], 'Builds up': [.75, 0, .08, -.7, 0], Breathe: [.35, .2, .35, .1, -.1] };
  function card(d, api) {
    const V = api.values, c = document.createElement('canvas'), note = document.createElement('div'); c.style.cssText = 'display:block;width:100%;height:132px;touch-action:none;border-radius:6px'; c.setAttribute('aria-label', 'What one cube does while a wave passes. The sliders below set the same things.');
    note.style.cssText = 'font-size:11.5px;line-height:1.4;color:var(--th-ink2);padding:4px 0 8px'; d.append(c, note); let held = null, hover = null;
    const P = 10, X = x => P + x * (c.clientWidth - 2 * P), Y = v => 112 - v * 84, own = () => V.mlshape === 'own';
    function handles() { if (!own()) return []; const k = 1 / max(1, V.mlup + V.mlhold + V.mldown), a = V.mlup * k, b = a + V.mlhold * k, e = b + V.mldown * k; return [{ id: 'up', x: a, y: 1 }, { id: 'hold', x: b, y: 1 }, { id: 'down', x: e, y: 0 }, { id: 'upb', x: a / 2, y: light(V, a / 2), small: 1 }, { id: 'downb', x: (b + e) / 2, y: light(V, (b + e) / 2), small: 1 }]; }
    const at = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left), (e.clientY - r.top)]; }, near = (x, y) => { let best = null, m = 18; for (const h of handles()) { const l = Math.hypot(X(h.x) - x, Y(h.y) - y) + (h.small ? 3 : 0); if (l < m) { m = l; best = h.id; } } return best; };
    c.addEventListener('pointerdown', e => { held = near(...at(e)); if (held) { e.preventDefault(); c.setPointerCapture(e.pointerId); } });
    c.addEventListener('mousedown', e => e.preventDefault());        // or a drag selects the words around it
    c.addEventListener('pointermove', e => {
      const [px, py] = at(e); if (!held) { hover = near(px, py); c.style.cursor = !hover ? 'default' : hover.endsWith('b') ? 'ns-resize' : 'ew-resize'; return; }
      const x = clamp((px - P) / (c.clientWidth - 2 * P)), y = clamp((112 - py) / 84), a = V.mlup, b = a + V.mlhold, set = (k, v) => api.set(k, Math.round(v * 100) / 100);
      const fit = (up, hold) => { set('mlup', up); set('mlhold', hold); set('mldown', max(.01, min(V.mldown, 1 - up - hold))); };        // what comes later gives way
      if (held === 'up') { const v = max(.01, min(x, .98)); fit(v, min(V.mlhold, .99 - v)); }
      else if (held === 'hold') fit(a, max(0, min(x - a, .99 - a)));
      else if (held === 'down') set('mldown', max(.01, x - b));
      else { const p = Math.log(max(.02, min(.98, y))) / Math.log(.5), v = max(-1, min(1, Math.log2(p) / 2.2)); set(held === 'upb' ? 'mlupb' : 'mldownb', held === 'upb' ? -v : v); }
    });
    const end = () => { held = null; }; c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end); c.addEventListener('pointerleave', () => { hover = null; });
    let said = '';
    (function draw() {
      requestAnimationFrame(draw); const show = V.mon === 'on' && V.mway !== 'same'; d.style.display = show ? '' : 'none'; if (!show || !c.offsetParent) return;
      const r = devicePixelRatio, w = c.clientWidth, h = 132; if (c.width !== Math.round(w * r)) c.width = Math.round(w * r); if (c.height !== Math.round(h * r)) c.height = Math.round(h * r);
      const g = c.getContext('2d'), s = getComputedStyle(d), tint = s.getPropertyValue('--qs-tint').trim() || '#a8c8e8', ink = s.color; g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,.035)'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.1)'; for (let i = 0; i <= 4; i++) g.fillRect(Math.round(X(i / 4)), Y(1), 1, 84); g.fillRect(P, Y(0), w - 2 * P, 1);
      const L = x => (own() ? light(V, x) : V.mway === 'random' ? clamp(x / .15) * Math.exp(-max(0, x - .5) * 2 * V.mtail) : max(Math.exp(-x * V.mtail), smooth(clamp((x - .86) / .14)))), U = x => (V.mrshape === 'own' ? height(V, x) : .5 + .5 * cos(x * 2 * PI)), path = f => { g.beginPath(); for (let i = 0; i <= 160; i++) { const x = min(.9999, i / 160); g[i ? 'lineTo' : 'moveTo'](X(x), Y(f(x))); } };
      path(L); g.strokeStyle = tint; g.lineWidth = 2; g.stroke(); g.lineTo(X(1), Y(0)); g.lineTo(X(0), Y(0)); g.globalAlpha = .22; g.fillStyle = tint; g.fill(); g.globalAlpha = 1;
      if (V.mrise > 0) { path(U); g.strokeStyle = ink; g.setLineDash([4, 4]); g.lineWidth = 1.5; g.stroke(); g.setLineDash([]); }
      const now = Cube.wave ? Cube.wave() : 0; g.fillStyle = ink; g.fillRect(X(now) - .5, Y(1) - 6, 1, 90 + 6); g.beginPath(); g.arc(X(now), Y(L(now)), 3, 0, 7); g.fill();
      for (const q of handles()) { const on = held === q.id || (!held && hover === q.id); g.beginPath(); g.arc(X(q.x), Y(q.y), q.small ? 3.5 : 5.5, 0, 7); g.fillStyle = q.small && !on ? '#15181d' : tint; g.fill(); g.strokeStyle = on ? '#fff' : tint; g.lineWidth = 1.5; g.stroke(); }
      const t = `One wave passing one cube. Filled: its light.${V.mrise > 0 ? ' Dashed: its height.' : ''}${own() ? ' Drag the dots.' : ''}`; if (t !== said) note.textContent = said = t;
    })();
  }
  const shape = name => { const s = SHAPES[name], o = {}; ['mlup', 'mlhold', 'mldown', 'mlupb', 'mldownb'].forEach((k, i) => { o[k] = s[i]; }); return o; };
  return { EASE, EASES, go, curves, card, light, height, SHAPES, shape };
})();
