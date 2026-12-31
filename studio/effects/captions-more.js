/* More of Captions (captions.js): five layouts (film credits, a spec sheet, a contact sheet, a running line, type round a ring), the little
   instruments that show the sound, and the graphics of packaging. L and S are the same helpers the first six layouts get; g is the ink's
   canvas for what L has no word for. A block (L.block) is a small thing that finds itself a free place, and now and then moves to another. */
import { hash } from './when.js';

const TAU = 6.2832, two = (n) => String(Math.max(0, Math.min(99, Math.round(n)))).padStart(2, '0');
/* "SOUND | NAME" lines; a line without a bar is a heading */
export const pairs = (s) => String(s || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const i = l.indexOf('|'); return i < 0 ? [l] : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; });

export function moreLayouts(L, S, g) {
  const { w, h, m, cs, r, cap, label, tall, mv, go, J, K, since, v, f } = S, lh = cs * 1.12;
  /* one line of type that runs on for ever from x0 to x1 along y; p = how far it has run (px) */
  const running = (t, s, wt, y, p, d) => {
    const k = L.come(d); if (!(k > 0) || !t) return; const q = L.width(t, s, wt), x = -((p % q) + q) % q; g.globalAlpha = 1;
    g.save(); g.beginPath(); g.rect(0, y - s, w * k, s * 3); g.clip(); L.set(s, wt); g.textAlign = 'left'; for (let a = x; a < w; a += q) g.fillText(t, a, y + s * 0.8); g.restore();
  };
  const line = () => S.all.map((x) => L.say(x)).join('   +   ') + '   +   ', run = f.beats * cs * 1.5 * v.tick * (S.calm ? 0 : 1);
  return {
    credits() {
      const P = pairs(v.cred), s = cs * 1.15 * v.bigrow, gap = s * 1.7, x = w * (tall ? 0.42 : 0.38 + 0.24 * mv(400, 1)), o = s * 0.9;
      const Y = []; let y = 0; P.forEach((p, i) => { if (p.length < 2 && i) y += gap; Y.push(y); y += p.length < 2 ? gap * 1.5 : gap; });
      // rolling: up past the picture and round again; standing: as many as fit, others at each change
      const roll = v.roll > 0 && !S.calm, total = y + h * 0.35, per = Math.max(3, Math.floor((h - 2 * m - cs * 6) / gap)), page = roll ? 0 : Math.abs(S.turn) % Math.max(1, Math.ceil(y / (per * gap)));
      const off = roll ? f.beats * v.roll * gap : 0; L.keep(x - w * 0.28, m, x + w * 0.28, h - m);
      P.forEach((p, i) => {
        let q = roll ? (((Y[i] - off + h * 0.3) % total) + total) % total - gap : Y[i] - page * per * gap; if (!roll && (q < 0 || q >= per * gap)) return; if (!roll) q += Math.max(m + cs * 3, (h - Math.min(per * gap, y)) / 2);
        if (q < -gap || q > h) return; const a = roll ? Math.max(0, Math.min(1, Math.min(q - m * 0.5, h - m * 0.5 - s - q) / (gap * 2))) : 1; if (!(a > 0)) return;
        const d = roll ? 0 : 1 + i * 0.35;
        if (p.length < 2) L.text(p[0], x, q, { a: 'c', s: s * 1.5, w: 700, d, al: a, sm: 1, now: roll }); else { L.text(p[0], x - o, q, { a: 'r', s, d, al: a * 0.72, now: roll }); L.text(p[1], x + o, q, { s, w: 700, d: d + 0.3, al: a, now: roll }); }
      });
      L.text(label(0), m, m, { d: 1 }); L.text(S.name, w - m, m, { a: 'r', s: cs * 2.2, w: 700, d: 1 }); L.text(cap(0), m, h - m - cs, { d: 2 }); L.text(label(1), w - m, h - m - cs, { a: 'r', d: 2.5 });
    },
    spec() {
      const R = pairs(v.spec).slice(0, 24), n = R.length, side = tall ? 0 : r(410) < 0.5 ? 0 : 1, W = tall ? w - 2 * m : Math.max(w * 0.36, Math.min(w - 2 * m, cs * 26)), x = m + (w - 2 * m - W) * side;
      const ns = L.fit(S.name, W * 0.72 * Math.min(1.35, S.big), 700), H = ns * 0.72, top = tall ? h * 0.34 : m, rowH = Math.max(cs * 1.5, Math.min(cs * 2.5, (h - top - m - H - cs * 4) / Math.max(1, n)));
      L.text(S.name, x, top, { s: ns, w: 700, d: 0, caps: 1 }); L.text(label(0), x + W, top, { a: 'r', d: 1 }); let y = top + H + cs * 1.8;
      const hot = n ? Math.floor(go(411, (q) => Math.floor(r(411, q) * n), 1) + 0.5) : -1, full = Math.max(1, Math.floor((h - m * 0.6 - y) / rowH));
      L.line(x, y, x + W, y, 1);
      R.slice(0, full).forEach((p, i) => {
        const Y = y + i * rowH, ty = Y + (rowH - cs) / 2, d = 1.5 + i * 0.35, on = i === hot && J >= 0, cut = on && L.come(d) >= 1;
        if (on) L.bar(x, Y, W, rowH, d);
        L.text(p[0], x + cs * (on ? 0.7 : 0), ty, { d, cut }); if (p[1]) L.text(p[1], tall || p[1].length > 26 ? x + W - (on ? cs * 0.7 : 0) : x + W * 0.52, ty, { a: tall || p[1].length > 26 ? 'r' : 'l', d: d + 0.4, w: 700, cut });
        L.line(x, Y + rowH, x + W, Y + rowH, d);
      });
      const px0 = side < 0.5 ? x + W + m : m, pw = w - W - 3 * m;                       // the picture beside it (on paper), or a close-up
      if (tall) { if (S.paper) L.win(w / 2, m + (top - 2.4 * m) / 2, (w - 2 * m) / 2, (top - 2.4 * m) / 2, w / 2, h / 2, 1, 0, 0); }
      else if (S.paper) { L.win(px0 + pw / 2, h / 2, pw / 2, h / 2 - m, w / 2, h / 2, h > 0 ? Math.min(1, w / pw) * 0.8 : 1, 0, 0, 0, 1); L.keep(px0, m, px0 + pw, h - m); }
      else if (S.pieces) { const a = Math.min(pw, h) * 0.17, cx = px0 + a + (pw - 2 * a) * mv(412, 1), cy = m + a + (h - 2 * m - 2 * a) * mv(413, 1); L.win(cx, cy, a, a, w * (0.3 + 0.4 * mv(414, 1)), h * (0.3 + 0.4 * mv(415, 1)), 1 / S.zoom, S.pieces === 'blur' ? S.soft : 0, 2, 1, 1); L.box(cx - a, cy - a, a * 2, a * 2, 2); L.text(brk(cap(0)), cx - a, cy + a + cs * 0.8, { d: 3, q: since }); }
    },
    sheet() {
      const N = S.stills, nx = tall ? 3 : 4, ny = N / nx, gx = cs * 0.9, gy = cs * 2.3, head = cs * 3.4, foot = cs * 1.2, ar = w / h;
      let cw = (w - 2 * m - (nx - 1) * gx) / nx, ch = cw / ar; const room = (h - 2 * m - head - foot - ny * gy) / ny; if (ch > room) { ch = Math.max(10, room); cw = ch * ar; }
      const left = h - m - (m + head + ny * (ch + gy) - gy + cs * 1.3), X = w / 2 - (nx * cw + (nx - 1) * gx) / 2, Y = m + head + Math.max(0, left - lh * 3) / 2, pick = J < 0 ? 5 : Math.floor(go(420, (q) => Math.floor(r(420, q) * N), 1) + 0.5);
      L.text(S.name, X, m, { s: cs * 2.2, w: 700, d: 0 }); L.text([cap(0), brk(cap(1))].filter(Boolean), w / 2, m, { a: 'c', d: 1 }); L.text(label(0), X + nx * cw + (nx - 1) * gx, m, { a: 'r', d: 1.5 });
      if (left > lh * 3) { const t = L.wrap(S.legal, w * 0.6, cs).slice(0, 2); L.text(t, X, h - m - t.length * lh, { d: 4 }); L.text(label(1), X + nx * cw + (nx - 1) * gx, h - m - lh, { a: 'r', d: 5 }); }
      for (let i = 0; i < N; i++) {
        const x = X + (i % nx) * (cw + gx), y = Y + Math.floor(i / nx) * (ch + gy), d = 0.5 + i * 0.35, t = S.stillNo(i);
        L.still(x, y, cw, ch, i, d); L.text(two((i + 1) % 100) + (i % 2 ? 'A' : ''), x, y + ch + cs * 0.4, { s: cs * 0.85, d: d + 0.5 }); L.text(t === S.newest ? '●' : '', x + cw, y + ch + cs * 0.4, { a: 'r', s: cs * 0.85, d: d + 0.5, now: 1 });
        if (i === pick) { L.box(x - cs * 0.35, y - cs * 0.35, cw + cs * 0.7, ch + cs * 0.7, d); if (L.come(d) >= 1 && v.lop > 0) { g.globalAlpha = 0.95; g.lineWidth = Math.max(2, v.lw * 2); g.beginPath(); for (let k = 0; k <= 64; k++) { const a = -2 + k / 64 * TAU * 1.06, z = 1 + 0.03 * Math.sin(a * 2.3 + pick) + k * 0.0006; g.lineTo(x + cw / 2 + Math.cos(a) * cw * 0.4 * z, y + ch / 2 + Math.sin(a) * ch * 0.4 * z); } g.stroke(); g.lineWidth = v.lw; } }
      }
    },
    ticker() {
      const t = line(), s = cs, y0 = m * 0.55, y1 = h - m * 0.55 - s, pad = s * 0.7;
      if (v.tickway === 'round') {                                // all the way round the frame, letter after letter
        const i0 = m * 0.75, R = s * 2.2, C = R * TAU / 4, A = w - 2 * i0 - 2 * R, B = h - 2 * i0 - 2 * R, P = 2 * (A + B) + 4 * C, q = L.width(t, s, v.weight), n = Math.max(1, Math.round(P / q));
        // side, corner, side, corner…: each corner a quarter of a circle
        const arc = (x, y, a, p) => { const z = a + p / R; return [x + Math.sin(z) * R, y - Math.cos(z) * R, z]; }, l = i0 + R, rr = w - i0 - R, b = h - i0 - R;
        L.round(t.repeat(n), P, run, (p) => {
          if (p < A) return [l + p, i0, 0]; p -= A; if (p < C) return arc(rr, l, 0, p); p -= C; if (p < B) return [w - i0, l + p, TAU / 4]; p -= B; if (p < C) return arc(rr, b, TAU / 4, p); p -= C;
          if (p < A) return [rr - p, h - i0, TAU / 2]; p -= A; if (p < C) return arc(l, b, TAU / 2, p); p -= C; if (p < B) return [i0, b - p, -TAU / 4]; p -= B; return arc(l, l, -TAU / 4, p);
        }, s, v.weight, 0);
        L.keep(0, 0, w, i0 + s); L.keep(0, h - i0 - s, w, h); L.keep(0, 0, i0 + s, h); L.keep(w - i0 - s, 0, w, h); L.box(i0 + s * 1.3, i0 + s * 1.3, w - 2 * i0 - s * 2.6, h - 2 * i0 - s * 2.6, 0);
        L.text([S.name], w / 2, h / 2 - cs * 1.1, { a: 'c', s: cs * 2.2, w: 700, d: 2 }); L.text(label(0), w / 2, h / 2 + cs * 1.8, { a: 'c', d: 3 }); return;
      }
      running(t, s, v.weight, y0, run, 0); running(t, s, v.weight, y1, -run, 0.5); L.keep(0, 0, w, y0 + s * 1.6); L.keep(0, y1 - s * 0.6, w, h);
      L.line(0, y0 + s + pad, w, y0 + s + pad, 0); L.line(0, y1 - pad, w, y1 - pad, 0.5);
      if (v.tickway === 'big') { const b = Math.min(h * 0.34, w * 0.3) * S.big, y = go(430, (q) => (q ? 0.22 + 0.4 * r(430, q) : 0.5 - b / h * 0.4), 1) * h; running((S.words.join(' ') || S.name) + ' — ', b, 700, y, run * 4, 1); L.keep(0, y, w, y + b); L.text(cap(0), m, y + b * 1.02 + cs, { d: 3, q: since }); L.text(label(0), w - m, y + b * 1.02 + cs, { a: 'r', d: 3 }); }
      else { const y = h * go(431, (q) => (q ? 0.3 + 0.35 * r(431, q) : 0.5), 1); L.text(brk(cap(0)), m, y, { d: 2, q: since }); L.text(label(0), w - m, y, { a: 'r', d: 3 }); [0.25, 0.5, 0.75].forEach((q, i) => L.plus(w * go(432 + i, (z) => (z ? 0.2 + 0.6 * r(432 + i, z) : q)), y + cs * 0.4, cs * 0.55, 2 + i * 0.5)); }
    },
    round() {
      const cx = w * (tall ? 0.5 : go(440, (q) => (q ? 0.34 + 0.32 * r(440, q) : 0.5), 1)), cy = h * 0.5, R = Math.min(w, h) * 0.33 * Math.min(1.4, S.big), t = line(), turn = run;
      const band = (txt, q, s, wt, p, d) => { const P = TAU * q, n = Math.max(1, Math.round(P / Math.max(1, L.width(txt, s, wt)))); L.round(txt.repeat(n), P, p, (u) => { const a = u / q - TAU / 4; return [cx + Math.cos(a) * q, cy + Math.sin(a) * q, a + TAU / 4]; }, s, wt, d); };
      band(t, R, cs * 1.1, v.weight, turn, 0.5); if (v.rounds > 1) band(L.say(S.name) + '  —  ', R * 0.8, cs * 2, 700, -turn * 0.7, 1); if (v.rounds > 2) band(L.say(v.legal.replace(/\s+/g, ' ').trim()) + '   ', R * 1.2, cs * 0.85, v.weight, -turn * 0.5, 1.5);
      const inner = R * (v.rounds > 1 ? 0.7 : 0.86), z = L.come(0); L.keep(cx - R * 1.28, cy - R * 1.28, cx + R * 1.28, cy + R * 1.28); L.ring(cx, cy, inner, 0); L.ring(cx, cy, R * (v.rounds > 2 ? 1.3 : 1.1), 0.5);
      if (z > 0 && v.lop > 0) { g.globalAlpha = v.lop; g.beginPath(); for (let i = 0; i < 60; i++) { const a = i / 60 * TAU + turn / R * 0.3, q = inner * (i % 5 ? 0.97 : 0.93); if (i / 60 > z) break; g.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner); g.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } g.stroke(); }
      L.text(S.name, cx, cy - cs * 1.3, { a: 'c', s: cs * 2.6, w: 700, d: 2 }); L.text(label(0), cx, cy + cs * 1.7, { a: 'c', d: 3 });
      L.line(0, cy, cx - R * 1.36, cy, 1); L.line(cx + R * 1.36, cy, w, cy, 1); if (!tall) { L.text(cap(0), m, cy - cs * 1.7, { d: 2.5, q: since }); L.text(cap(1), w - m, cy - cs * 1.7, { a: 'r', d: 3, q: since }); } L.text(label(1), m, h - m - cs, { d: 3.5 }); L.text(cap(2), w - m, h - m - cs, { a: 'r', d: 4 });
    },
  };
}
const brk = (s) => (!s || /^[[(]/.test(s) ? s : '[ ' + s + ' ]');

/* ---- what the sound does, drawn as small instruments ---- */
export function instruments(L, S, g, H) {
  const { w, h, m, cs, v, f } = S, z = cs * v.inssize, on = (k) => v[k] === 'on', wide = v.insway === 'wide', T = (t, x, y, o) => L.text(t, x, y, Object.assign({ s: z * 0.8, now: 1 }, o));
  // across the picture first: the small ones then keep off them
  const wave = (x, y, W, Hh, n) => { const c = H.shape(n, W > w * 0.6 ? 4 : 1.6), q = W / n, mid = y + Hh / 2; g.lineWidth = Math.max(v.lw, 1); [0, 1].forEach((later) => { g.globalAlpha = later ? 0.45 : 1; g.beginPath(); c.forEach((e, i) => { if ((i > n / 2) !== !!later) return; const X = x + (i + 0.5) * q; g.moveTo(X, mid - Math.max(0.6, Math.min(1, e[1]) * Hh / 2)); g.lineTo(X, mid + Math.max(0.6, Math.min(1, -e[0]) * Hh / 2)); }); g.stroke(); }); g.globalAlpha = 1; g.lineWidth = v.lw; g.fillRect(x + W / 2 - 0.75, y - z * 0.4, 1.5, Hh + z * 0.8); };
  const spec = (x, y, W, Hh, n) => { const c = H.tones(n), q = W / n; g.globalAlpha = 1; for (let i = 0; i < n; i++) g.fillRect(x + i * q, y + Hh - Math.max(1, c[i] * Hh), Math.max(1, q * (n > 40 ? 0.35 : 0.6)), Math.max(1, c[i] * Hh)); };
  if (on('iwave') && wide) { const Hh = z * 7; L.keep(0, h / 2 - Hh / 2, w, h / 2 + Hh / 2); L.open(0, h / 2 - Hh / 2, w, Hh, 1, () => wave(0, h / 2 - Hh / 2, w, Hh, Math.round(w / Math.max(3, v.lw * 3)))); }
  if (on('ispec') && wide) { const Hh = z * 9, y = (S.foot ? h - m - cs * 4.8 : h) - Hh; L.keep(0, y, w, y + Hh); L.open(0, y, w, Hh, 1.5, () => spec(0, y, w, Hh, 96)); }
  if (on('ibars')) L.block(901, z * 11, z * 4.4, 2, (x, y) => ['BASS', 'MID', 'HIGH'].forEach((n, i) => { const Y = y + i * z * 1.7, k = H.level(i), X = x + z * 3, W = z * 6; T(n, x, Y); T(two(k * 99), x + z * 11, Y, { a: 'r' }); g.globalAlpha = 0.45; g.fillRect(X, Y + z * 0.4, W, Math.max(1, v.lw)); g.globalAlpha = 1; g.fillRect(X, Y + z * 0.15, W * k, z * 0.5); }));
  if (on('ilamps')) L.block(902, z * 8.4, z * 2.6, 2.4, (x, y) => ['K', 'S', 'H', 'L'].forEach((n, i) => { const X = x + i * z * 2.3, k = H.flash(i); g.globalAlpha = 0.9; g.strokeRect(X, y, z * 1.4, z * 1.4); g.globalAlpha = k; g.fillRect(X, y, z * 1.4, z * 1.4); T(n, X + z * 0.7, y + z * 1.8, { a: 'c' }); }));
  if (on('iwave') && !wide) L.block(903, z * 15, z * 3.4, 2.8, (x, y) => wave(x, y, z * 15, z * 3.4, 76));
  if (on('ispec') && !wide) L.block(904, z * 12, z * 4.4, 3.2, (x, y) => { spec(x, y, z * 12, z * 3.4, 26); g.globalAlpha = 0.45; g.fillRect(x, y + z * 3.5, z * 12, Math.max(1, v.lw)); T('40', x, y + z * 3.8, { s: z * 0.65 }); T('14K', x + z * 12, y + z * 3.8, { a: 'r', s: z * 0.65 }); });
  if (on('iring')) L.block(905, z * 5.2, z * 5.2, 3.6, (x, y) => { const R = z * 2.3, cx = x + z * 2.6, cy = y + z * 2.6, p = f.beats / 4 + 1e-5, a = (p - Math.floor(p)) * TAU; g.globalAlpha = 0.45; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke(); g.beginPath(); for (let i = 0; i < 16; i++) { const q = i / 16 * TAU - TAU / 4, k = i % 4 ? 0.9 : 0.78; g.moveTo(cx + Math.cos(q) * R, cy + Math.sin(q) * R); g.lineTo(cx + Math.cos(q) * R * k, cy + Math.sin(q) * R * k); } g.stroke(); g.globalAlpha = 1; g.lineWidth = Math.max(2, z * 0.22); g.beginPath(); g.arc(cx, cy, R, -TAU / 4, a - TAU / 4); g.stroke(); g.lineWidth = v.lw; T(String(Math.floor(a / TAU * 4) + 1), cx, cy - z * 0.62, { a: 'c', s: z * 1.5, w: 700, sm: 1 }); });
  if (on('idial')) L.block(906, z * 7, z * 4.6, 4, (x, y) => { const R = z * 3.4, cx = x + z * 3.5, cy = y + R + z * 0.2, at = (k) => (-0.75 + k * 1.5) - TAU / 4; g.globalAlpha = 0.9; g.beginPath(); g.arc(cx, cy, R, at(0), at(1)); g.stroke(); g.beginPath(); for (let i = 0; i <= 20; i++) { const a = at(i / 20), q = i % 5 ? 0.94 : 0.87; g.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.lineTo(cx + Math.cos(a) * R * q, cy + Math.sin(a) * R * q); } g.stroke(); const a = at(H.level(3)); g.globalAlpha = 1; g.lineWidth = Math.max(1.5, v.lw * 1.6); g.beginPath(); g.moveTo(cx + Math.cos(a) * R * 0.2, cy + Math.sin(a) * R * 0.2); g.lineTo(cx + Math.cos(a) * R * 0.97, cy + Math.sin(a) * R * 0.97); g.stroke(); g.lineWidth = v.lw; T('LEVEL', cx, y + z * 3.9, { a: 'c', s: z * 0.65 }); });
}

/* ---- the graphics of packaging ---- */
const EA = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'], PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
/* a barcode of thirteen digits; it begins with 2, the range shops use for themselves, so it is never somebody's product */
function ean(r) {
  const d = [2]; for (let i = 1; i < 12; i++) d.push(Math.floor(r(820 + i) * 10)); d.push((10 - d.reduce((a, x, i) => a + x * (i % 2 ? 3 : 1), 0) % 10) % 10);
  const inv = (s) => s.replace(/./g, (c) => (c === '0' ? '1' : '0')), back = (s) => [...s].reverse().join(''); let b = '101';
  for (let i = 1; i < 7; i++) b += PAR[d[0]][i - 1] === 'L' ? EA[d[i]] : back(inv(EA[d[i]])); b += '01010'; for (let i = 7; i < 13; i++) b += inv(EA[d[i]]); return [b + '101', d.join('')];
}
export function packaging(L, S, g) {
  const { w, h, m, cs, r, v, J, seed } = S, z = cs * v.pksize, on = (k) => v[k] === 'on';
  if (v.rule !== 'off') {                                         // rulers along the edges, with a pointer that travels
    const k = L.come(0), ed = v.rule === 'all' ? [0, 1, 2, 3] : v.rule === 'two' ? [0, 3] : [2], t = cs * 0.45;
    if (k > 0) ed.forEach((e) => {
      const len = e % 2 ? h : w, P = (p, q) => (e === 0 ? [p, q] : e === 2 ? [p, h - q] : e === 1 ? [w - q, p] : [q, p]); g.globalAlpha = Math.max(0.35, v.lop); g.beginPath();
      for (let i = 1; i * 10 < len * k; i++) { const q = i % 10 ? (i % 5 ? t * 0.6 : t) : t * 1.7, a = P(i * 10, 0), b = P(i * 10, q); g.moveTo(...a); g.lineTo(...b); } g.stroke();
      if (cs >= 6) for (let i = 1; i * 100 < len * k - 20; i++) { const [x, y] = P(i * 100, t * 2.1); if (!L.free(x + cs, y, cs)) continue; L.text(String(i * 100), x + (e === 1 ? -2 : 3), y - (e === 2 ? cs * 0.7 : e % 2 ? cs * 0.35 : 0), { s: cs * 0.62, a: e === 1 ? 'r' : 'l', now: 1 }); }
      const p = S.go(800 + e, (q) => 0.1 + 0.8 * r(800 + e, q), 1) * len, a = P(p, t * 2.6), b = P(p - t * 0.8, t * 4), c = P(p + t * 0.8, t * 4); g.globalAlpha = 1; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...c); g.fill();
    });
  }
  if (on('regs')) {                                               // crop marks in the corners, register marks on the sides
    const q = m * 0.42, len = m * 0.62, k = L.come(0.5); if (k > 0) {
      g.globalAlpha = 0.95; g.beginPath(); [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([i, j]) => { const sx = i ? -1 : 1, sy = j ? -1 : 1, X = i * w, Y = j * h; g.moveTo(X + sx * m, Y); g.lineTo(X + sx * m, Y + sy * len * k); g.moveTo(X, Y + sy * m); g.lineTo(X + sx * len * k, Y + sy * m); }); g.stroke();
      [[w / 2, q], [w / 2, h - q], [q, h / 2], [w - q, h / 2]].forEach(([x, y]) => { const R = Math.min(cs * 0.6, q * 0.55); g.beginPath(); g.arc(x, y, R, 0, TAU); g.moveTo(x - R * 1.7 * k, y); g.lineTo(x + R * 1.7 * k, y); g.moveTo(x, y - R * 1.7 * k); g.lineTo(x, y + R * 1.7 * k); g.stroke(); g.beginPath(); g.moveTo(x, y); g.arc(x, y, R, 0, TAU / 4); g.lineTo(x, y); g.arc(x, y, R, TAU / 2, TAU * 0.75); g.fill(); });
    }
  }
  if (S.mark && v.logoway !== 'name') {
    const a = S.mark.width / S.mark.height, big = v.logoway === 'mid', k = Math.sqrt(Math.max(0.2, Math.min(5, a))), W = (big ? Math.min(w, h) * 0.32 : cs * 5) * v.logosize * k, Hh = W / a;
    if (big) { const x = w / 2 - W / 2, y = h / 2 - Hh / 2; L.keep(x, y, x + W, y + Hh); L.open(x, y, W, Hh, 1, () => { g.globalAlpha = 1; g.drawImage(S.mark, x, y, W, Hh); }); } else L.block(850, W, Hh, 1, (x, y) => { g.globalAlpha = 1; g.drawImage(S.mark, x, y, W, Hh); });
  }
  if (on('code')) { const [b, d] = ean((n) => r(n)), W = z * 9, q = W / 95, Hh = z * 4; L.block(851, W, Hh + z * 1.2, 2, (x, y) => { g.globalAlpha = 1; for (let i = 0; i < 95; i++) if (b[i] === '1') { let n = 1; while (b[i + n] === '1') n++; const long = i < 3 || i > 91 || (i > 44 && i < 50); g.fillRect(x + i * q, y, n * q, Hh + (long ? z * 0.5 : 0)); i += n; } L.text(d[0] + ' ' + d.slice(1, 7) + ' ' + d.slice(7), x + W / 2, y + Hh + z * 0.35, { a: 'c', s: z * 0.78, now: 1 }); }); }
  if (on('qr')) {                                                 // looks like a code, says nothing; a few of its squares turn over at each shuffle
    const n = 25, W = z * 6, q = W / n, eye = (i, j) => { for (const [a, b] of [[0, 0], [n - 7, 0], [0, n - 7]]) if (i >= a - 1 && i < a + 8 && j >= b - 1 && j < b + 8) { const x = i - a, y = j - b; if (x < 0 || y < 0 || x > 6 || y > 6) return 0; const e = Math.max(Math.abs(x - 3), Math.abs(y - 3)); return e === 2 ? 0 : 1; } return -1; };
    L.block(852, W, W, 2.4, (x, y) => { g.globalAlpha = 1; g.beginPath(); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let e = eye(i, j); if (e < 0) { const o = hash(i, j, 77); e = hash(i, j, seed) < 0.48 ? 1 : 0; if (J > 0 && hash(i + J * 31, j, seed) < 0.12) e = 1 - e; if (o < 0) e = 0; } if (e) g.rect(x + i * q, y + j * q, q + 0.15, q + 0.15); } g.fill(); });
  }
  if (on('care')) {                                               // how to treat it: wash, bleach, dry, iron, clean
    const q = z * 1.9, W = 5 * q + 4 * z * 0.7; L.block(853, W, q, 2.8, (x, y) => { g.globalAlpha = 1; g.lineWidth = Math.max(1.2, v.lw); g.lineJoin = 'round';
      for (let i = 0; i < 5; i++) { const X = x + i * (q + z * 0.7), a = (p, s) => [X + p * q, y + s * q], no = r(860 + i, S.last(861 + i)) < 0.35, t = (...P) => P.forEach((p, k) => (k ? g.lineTo(...a(...p)) : g.moveTo(...a(...p)))); g.beginPath();
        if (i === 0) { t([0, 0.2], [0.14, 0.95], [0.86, 0.95], [1, 0.2]); g.moveTo(...a(0.03, 0.35)); for (let k = 1; k <= 12; k++) g.lineTo(...a(0.03 + k / 12 * 0.94, 0.35 + 0.05 * Math.sin(k * 1.6))); }
        if (i === 1) { t([0.5, 0.05], [1, 0.95], [0, 0.95], [0.5, 0.05]); } if (i === 2) { g.rect(...a(0.03, 0.03), q * 0.94, q * 0.94); g.moveTo(...a(0.9, 0.5)); g.arc(...a(0.5, 0.5), q * 0.4, 0, TAU); }
        if (i === 3) { t([0, 0.85], [1, 0.85], [0.88, 0.25], [0.3, 0.25]); g.moveTo(...a(0, 0.85)); g.quadraticCurveTo(...a(0.05, 0.5), ...a(0.9, 0.5)); } if (i === 4) { g.moveTo(...a(0.95, 0.5)); g.arc(...a(0.5, 0.5), q * 0.45, 0, TAU); }
        if (no) t([0.05, 0.05], [0.95, 0.95]); if (no) t([0.95, 0.05], [0.05, 0.95]); g.stroke(); if (i > 1 && !no) { g.beginPath(); const n = 1 + Math.floor(r(870 + i) * 2.99); for (let k = 0; k < n; k++) { const c = a(0.5 + (k - (n - 1) / 2) * 0.17, i === 3 ? 0.68 : 0.5); g.moveTo(c[0] + q * 0.05, c[1]); g.arc(...c, q * 0.05, 0, TAU); } g.fill(); } }
      g.lineWidth = v.lw; });
  }
  if (v.swatch > 0) { const n = Math.round(v.swatch), q = z * 1.9; L.block(854, n * q, q, 3.2, (x, y, k) => { L.swatch(x, y, n * q * k, q); }); }
  for (let i = 0; i < Math.round(v.arrows); i++) { const q = z * (i % 3 ? 1.6 : 3); L.block(880 + i, q, q, 2 + i * 0.4, (x, y) => { const a = Math.floor(r(890 + i, S.last(880 + i)) * 8) * TAU / 8, X = x + q / 2, Y = y + q / 2, R = q * 0.46; g.save(); g.translate(X, Y); g.rotate(a); g.globalAlpha = 1; g.lineWidth = Math.max(v.lw * 1.2, q * 0.06); g.beginPath(); g.moveTo(-R, 0); g.lineTo(R, 0); g.moveTo(R * 0.25, -R * 0.75); g.lineTo(R, 0); g.lineTo(R * 0.25, R * 0.75); g.stroke(); g.restore(); g.lineWidth = v.lw; }); }
}
