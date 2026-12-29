/* Captions: small print over the picture, as on packaging and in fashion films: tiny capital captions, hairlines, crosses, a frame round a
   detail, one or two very large words. Six layouts (LAY below); a layout only says what lies where, in pixels at 1080, and in what order
   it comes; ink() draws it. Lines draw themselves in, text types on. It can also show pieces of the picture (windows: a place on the frame
   and the place in the picture they show) and lay paper over the rest.
   Everything comes from the number of the change and how long ago it was, so a scrub or a render lands on the same picture.
   While the clock stands still the layout is shown finished, so it can be judged and worked on. */
import { program, draw, uploadCanvas, hexRGB } from '../core/gl.js';
import { HEAD, pct, offOr, sl, ch, seg, sub, secs, times, px, px0 } from './common.js';
import { hash } from './when.js';

const MOST = 8;
// uW: a window's middle and half size (px from the top left); uS: the spot of the picture in its middle, 1 / how much larger, blur (px)
const FS = HEAD + 'uniform sampler2D uB;\nuniform vec4 uW[' + MOST + '], uS[' + MOST + '], uPaper;\nuniform int uN;\nuniform float uM, uE;\n' +
  'vec4 pic(vec2 q, float b){ if(b<0.5) return texture(uTex,vec2(q.x,uRes.y-q.y)/uRes); vec4 c=vec4(0.); for(int i=0;i<40;i++){ float a=float(i)*2.39996, r=sqrt((float(i)+0.5)/40.)*b; c+=textureLod(uTex,vec2(q.x+cos(a)*r,uRes.y-q.y+sin(a)*r)/uRes,0.); } return c/40.; }\n' +
  'void main(){ vec2 p=gl_FragCoord.xy/uRes, y=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y); vec4 a=texture(uTex,p), b=texture(uB,p)*uE;\n' +
  '  float k=uPaper.a*uE; a=mix(a,vec4(uPaper.rgb,1.),k);\n' +
  '  for(int i=0;i<' + MOST + ';i++){ if(i>=uN) break; vec2 d=abs(y-uW[i].xy)-uW[i].zw; if(max(d.x,d.y)<0.) a=mix(a,pic(uS[i].xy+(y-uW[i].xy)*uS[i].z,uS[i].w),uE); }\n' +
  '  vec3 c=b.a>0.?b.rgb/b.a:vec3(0.);\n' +
  '  if(uM>1.5 && b.a>0.){ vec3 n=mix(a.rgb,mix(pic(y,14.*uRes.y/1080.).rgb,a.rgb,step(0.5,k)),0.7); c=mix(vec3(0.97),vec3(0.06),smoothstep(0.44,0.48,dot(n,vec3(0.299,0.587,0.114)))); b.rgb=c*b.a; }\n' +
  '  o=vec4(uM<0.5?a.rgb*(1.-b.a)+b.rgb:uM>1.5?a.rgb*(1.-b.a)+b.rgb:mix(a.rgb,abs(a.rgb-c),b.a),a.a+b.a*(1.-a.a)); }';

const FONTS = { sans: '"Helvetica Neue", Helvetica, "Liberation Sans", Arial, sans-serif', mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace', serif: '"Iowan Old Style", "Times New Roman", Georgia, serif' };
const ORDER = ['corners', 'words', 'cross', 'detail', 'title', 'grid'];
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (x) => { x = Math.max(0, Math.min(1, x)); return 1 - Math.pow(1 - x, 4); };
const list = (s) => String(s == null ? '' : s).split('\n').map((x) => x.trim()).filter(Boolean);
const two = (n) => String(Math.floor(n)).padStart(2, '0'), three = (n) => String(Math.floor(n)).padStart(3, '0');
const brk = (s) => (!s || /^[[(]/.test(s) ? s : '[ ' + s + ' ]');

/* one layout: L collects what to draw. d = when it comes, in steps of the stagger */
function layouts(L, S) {
  const { w, h, m, cs, r, cap, label, tall } = S, lh = cs * 1.12;
  // a caption with its little bar in front
  const bar = (s, x, y, d) => { if (!s) return; L.fill(x, y - cs * 0.15, cs * 0.28, cs * 1.1, d); L.text(s, x + cs * 2.2, y, { d: d + 0.5 }); };
  // the line along the foot of the picture: the name on the left, small print on the right
  const foot = (d) => {
    const legal = L.wrap(S.legal, Math.min(w * 0.42, cs * 26), cs), ns = cs * 2.2, y = h - m - Math.max(ns, legal.length * lh);
    L.line(m, y - cs * 1.3, w - m, y - cs * 1.3, d); L.text(S.name, m, y, { s: ns, w: 700, d: d + 1 }); L.text(legal, w - m, y, { a: 'r', d: d + 2 });
  };
  return {
    corners() {
      const st = [cap(0), cap(1), brk(cap(2))].filter(Boolean);
      L.text(st, m, m, { stair: cs * 1.6, d: 1 }); L.text(label(0), w - m, m, { a: 'r', d: 2 }); L.text(label(1), w / 2, m, { a: 'c', d: 2.5 });
      const y = m + cs * 1.3 + 2 * lh; L.line(m, y + lh, m, y + lh + h * 0.2, 0); L.fill(m - cs * 0.14, y + lh, cs * 0.28, cs * 1.1, 0);
      foot(2);
      if (S.paper) {                                              // the picture small on the paper, with marks at its corners
        const k = 0.52, a = w * k / 2, b = h * k / 2, q = cs * 0.9, t = cs * 0.3; L.win(w / 2, h / 2, a, b, w / 2, h / 2, 1 / k, 0, 0);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([i, j]) => L.fill(w / 2 + i * (a + t / 2) - t / 2, h / 2 + j * (b + q * 0.3) - q / 2, t, q, 1));
      } else [[0.25, 0.5], [0.5, 0.5], [0.75, 0.5]].forEach(([x, y2], i) => L.plus(w * x, h * y2, cs * 0.55, 1.5 + i * 0.5));
    },
    cross() {
      const x = w * (0.28 + 0.44 * r(1)), y = h * (S.paper ? 0.48 + 0.12 * r(2) : 0.3 + 0.3 * r(2));      // (on paper: the picture above the line, the words below)
      if (S.paper) L.win(w / 2, y / 2, w / 2, y / 2, w / 2, h / 2, 1, 0, 0);
      L.line(0, y, w, y, 0); L.line(x, S.paper ? y : 0, x, h, 0.6);
      L.ring(x, y, cs * 0.9, 2);
      const ty = S.paper ? y + cs * 0.9 : y - cs * 1.7; L.text(cap(0), m, ty, { d: 2 }); L.text(label(0), w - m, ty, { a: 'r', d: 3 });
      L.text(brk(cap(1)), x + (x < w / 2 ? 1 : -1) * cs * 1.4, ty, { a: x < w / 2 ? 'l' : 'r', d: 2.5 });
      L.text([cap(2), cap(3)].filter(Boolean), x + cs * 1.4, S.paper ? y + cs * 3.6 : m, { stair: cs * 1.6, d: 3 });
      foot(3);
    },
    detail() {
      const s = Math.min(w, h) * (0.3 + 0.12 * r(1)), left = r(2) < 0.5, cx = w * (left ? 0.3 : 0.7) + (r(3) - 0.5) * w * 0.06, cy = h * (0.34 + 0.2 * r(4));
      const sx = w * (0.4 + 0.2 * r(5)), sy = h * (0.42 + 0.2 * r(6)), a = s / 2;
      if (S.pieces || S.paper) L.win(cx, cy, a, a, sx, sy, 1 / S.zoom, S.pieces === 'blur' ? S.soft : 0, 1);
      L.box(cx - a, cy - a, s, s, 0);
      const t = cs * 0.8; L.line(cx, cy - a, cx, cy - a + t, 2); L.line(cx, cy + a, cx, cy + a - t, 2); L.line(cx - a, cy, cx - a + t, cy, 2); L.line(cx + a, cy, cx + a - t, cy, 2);
      // a line from the frame to its caption
      const dir = left ? 1 : -1, ex = cx + dir * (a + w * 0.12), ey = Math.min(h - m * 4, cy + a + h * 0.1);
      L.line(cx + dir * a, cy + a, cx + dir * a, ey, 2); L.line(cx + dir * a, ey, ex, ey, 3);
      L.fill(ex - (left ? 0 : cs * 0.28), ey - cs * 0.55, cs * 0.28, cs * 1.1, 4);
      L.text([cap(0), cap(1), label(1)].filter(Boolean), ex + dir * cs * 1.4, ey - cs * 0.4, { a: left ? 'l' : 'r', stair: dir * cs * 1.6, d: 4 });
      L.text(brk(cap(2)), cx - a, cy - a - cs * 1.8, { d: 3 }); L.text(times(S.zoom), cx + a, cy - a - cs * 1.8, { a: 'r', d: 3 });
      L.text(label(0), m, h - m - cs, { d: 5 }); L.text(S.name, w - m, h - m - cs * 2.2, { a: 'r', s: cs * 2.2, w: 700, d: 5 });
    },
    grid() {
      const nx = tall ? 3 : w > h * 1.2 ? 5 : 4, ny = tall ? 5 : w > h * 1.2 ? 3 : 4, gx = w / nx, gy = h / ny;
      for (let i = 1; i < nx; i++) L.line(i * gx, 0, i * gx, h, i * 0.5);
      for (let j = 1; j < ny; j++) L.line(0, j * gy, w, j * gy, j * 0.5 + 0.3);
      for (let i = 1; i < nx; i++) for (let j = 1; j < ny; j++) L.dot(i * gx, j * gy, cs * 0.17, 2 + (i + j) * 0.3);
      // cells in an order thrown for this change: first the pieces of the picture, then the captions
      const cells = []; for (let i = 0; i < nx * ny; i++) cells.push([r(40 + i), i % nx, Math.floor(i / nx)]); cells.sort((a, b) => a[0] - b[0]);
      let n = 0;
      if (S.pieces || S.paper) for (; n < 4; n++) {
        const [, i, j] = cells[n], cx = (i + 0.5) * gx, cy = (j + 0.5) * gy, whole = S.pieces === 'blur' || (S.pieces === 'both' && n % 2);
        if (whole) L.win(cx, cy, gx / 2, gy / 2, cx, cy, 1, S.soft, 1 + n * 0.5);
        else { const k = Math.min(gx, gy) * 0.24, q = r(60 + n) < 0.5 ? 0.8 : 1; L.win(cx, cy, k * q, k * 1.2, w * (0.25 + 0.5 * r(70 + n)), h * (0.25 + 0.5 * r(80 + n)), 1 / S.zoom, 0, 1 + n * 0.5); }
      }
      for (let k = 0; k < 5; k++) { const [, i, j] = cells[n + k], s = k === 0 ? label(0) : k === 3 ? label(1) : brk(cap(k - 1)); L.text(L.wrap(s, gx - cs * 2, cs), i * gx + cs * 1.1, j * gy + cs * 1.1, { d: 3 + k * 0.7 }); }
    },
    title() {
      const s = L.fit(S.name, w * (tall ? 0.62 : 0.4) * S.big, 700), W = L.width(S.name, s, 700), x = w / 2 - W / 2, H = s * 0.72, y = h / 2 - H / 2 - cs * 2, g = cs * 0.6;
      [x - g, x + g * 0.2, x + W - g * 0.2, x + W + g].forEach((q, i) => L.line(q, 0, q, h, i * 0.3, 1));
      const y2 = y + H + cs * 1.6, y3 = y2 + lh * 3.6;
      [y - g, y + H + g, y2 - g, y3 + g].forEach((q, i) => L.line(0, q, w, q, 0.4 + i * 0.3, 1));
      L.text(S.name, x, y, { s, w: 700, d: 1.5, caps: 1 });
      const col = Math.max(W * 0.5, cs * 15), one = [cap(0), cap(1)].filter(Boolean); L.text(one, x, y2, { stair: Math.max(0, Math.min(cs * 3, col - cs - Math.max(0, ...one.map((q) => L.width(S.up(q), cs, S.weight))))), d: 3 }); L.text(label(0), x, y3 - cs, { d: 4 });
      const leg = L.wrap(S.legal, Math.min(w - m - x - col, Math.max(cs * 15, W * 0.48)), cs); L.text(leg.slice(0, 4), x + col, y2, { d: 3.5 });
    },
    words() {
      const ls = S.words.length ? S.words : [S.name], n = ls.length, wt = 400, gap = 0.5;
      const need = Math.max(...ls.map((l, i) => L.width(l, 100, wt) + (i ? 0 : 100 * gap)));
      const s = Math.min((w - 2 * m) / need * 100, h / n * 0.48, h * 0.3) * Math.min(1, S.big), H = s * 0.72, step = n > 1 ? (h - 2 * m - H - cs * 5) / (tall ? n : n - 1) : 0, y0 = n > 1 ? m : h / 2 - H / 2;
      ls.forEach((l, i) => {
        const y = y0 + i * step, parts = l.split(/\s+/), Wl = L.width(l, s, wt); let x = m;
        if (i === 0 && parts.length > 1) { const a = parts.slice(0, -1).join(' '), b = parts[parts.length - 1]; L.text(a, m, y, { s, w: wt, d: 0, caps: 1 }); L.text(b, w - m, y, { a: 'r', s, w: wt, d: 1, caps: 1 }); L.text(cap(3), w - m, y + H + cs * 1.6, { a: 'r', d: 3 }); }
        else { x = i % 2 || n === 1 ? m : w - m - Wl; L.text(l, x, y, { s, w: wt, d: i * 1.4, caps: 1 }); }
        bar(cap(i), x + s * 0.06, y + H + cs * 1.6, 2 + i * 1.4);
      });
      const y = h - m - cs; if (tall || n < 3) { L.text(label(0), m, y, { d: 5 }); L.text(label(1), w - m, y, { a: 'r', d: 5.5 }); }
    },
  };
}

const lines = (v) => v.lop > 0;
const WORDS = { name: 'SIGNAL©', words: 'THE LIGHT\nMOVES\nTHE ROOM.', caps: 'MADE FOR MOTION\nLIGHT STUDY\nTEXTURE\nSELECTED FOR FUNCTION\nCONTROLLED\nFORM. CONTACT. RHYTHM.', legal: 'Every frame is made from sound and light. No unnecessary parts. No decorative layers. No excess.' };

export default {
  kind: 'captions', name: 'Captions', group: 'Graphics', timed: true,
  presets: [
    { name: 'Corners', values: { layout: 'corners' } }, { name: 'Crosshair', values: { layout: 'cross' } }, { name: 'Framed detail', values: { layout: 'detail' } },
    { name: 'Grid with labels', values: { layout: 'grid', pieces: 'both' } }, { name: 'Title with guides', values: { layout: 'title' } }, { name: 'Big words', values: { layout: 'words' } },
    { name: 'On paper', values: { layout: 'turns', tone: 'dark', paper: 1, every: '4' } }, { name: 'Dots and rings', values: { layout: 'corners', tone: 'dark', paper: 1, dots: 0.6, rings: 3, crosses: 3 } },
    { name: 'Fast cuts', values: { layout: 'turns', every: '2', stag: 0.02, din: 0.25, pieces: 'both' } },
  ],
  keep: ['name', 'words', 'caps', 'legal'],
  rows: [
    ch('layout', 'Layout', 'corners', [['corners', 'Corners'], ['cross', 'Crosshair'], ['detail', 'Framed detail'], ['grid', 'Grid with labels'], ['title', 'Title with guides'], ['words', 'Big words'], ['turns', 'Take turns']], 'Take turns: another of the six at each change.'),
    Object.assign(ch('every', 'Changes', '8', [['off', 'Never'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar'], ['8', '2 bars'], ['16', '4 bars']], 'At a change it draws itself in again, with other captions. On Steps and Hits every step or hit is a change.'), { when: (v) => !v.__play || v.__play === 'always' }),
    seg('vary', 'At a change', 'new', [['new', 'New places'], ['same', 'Stays put']], 'New places: the cross, the frame and the labels move somewhere else.'),
    sub('Words'),
    { k: 'name', type: 'text', label: 'Name', value: WORDS.name, maxLength: 40, tip: 'The short bold word: the title, and the mark in the corner.' },
    { k: 'words', type: 'text', label: 'Big words', value: WORDS.words, multiline: true, maxLength: 200, tip: 'For the Big words layout, one line each.' },
    { k: 'caps', type: 'text', label: 'Captions', value: WORDS.caps, multiline: true, maxLength: 800, tip: 'One caption a line. You can put {time}, {bpm}, {bar} or {no} (the number of the change) in them.' },
    { k: 'legal', type: 'text', label: 'Small print', value: WORDS.legal, multiline: true, maxLength: 400 },
    seg('live', 'Numbers', 'no', [['no', 'Count'], ['live', 'Time and tempo'], ['none', 'None']], 'The labels in brackets: a number that goes up at each change, or the time and tempo as they run.'),
    sub('Type'),
    seg('font', 'Typeface', 'sans', [['sans', 'Helvetica'], ['mono', 'Mono'], ['serif', 'Serif']]),
    sl('size', 'Caption size', 8, 40, 0.5, 15, px),
    seg('weight', 'Captions', '500', [['400', 'Regular'], ['500', 'Medium'], ['700', 'Bold']]),
    seg('case', 'Capitals', 'upper', [['upper', 'All capitals'], ['as', 'As typed']]),
    sl('track', 'Letter spacing', -50, 300, 5, 0, (v) => Math.round(v) + ' ‰'),
    sl('big', 'Big type', 0.3, 1.6, 0.01, 1, times, 'How large the title and the big words are.', (v) => /title|words|turns/.test(v.layout)),
    sl('margin', 'Margin', 10, 200, 1, 44, px0),
    sub('Lines and marks'),
    sl('lw', 'Line width', 0.5, 6, 0.1, 1, px), sl('lop', 'Line strength', 0, 1, 0.01, 0.55, pct),
    sl('rings', 'Rings', 0, 8, 1, 0, offOr((v) => String(Math.round(v)))), sl('ringsize', 'Ring size', 6, 500, 1, 14, px0, 'The smallest one; the others are up to three times as large.', (v) => v.rings > 0),
    sl('crosses', 'Small crosses', 0, 24, 1, 0, offOr((v) => String(Math.round(v)))),
    sl('dots', 'Dot field', 0, 1, 0.01, 0, offOr(pct), 'Loose clusters of small dots, as on a printed chart.'),
    sub('Picture'),
    seg('pieces', 'Pieces of it', 'detail', [['off', 'Off'], ['detail', 'Close-up'], ['blur', 'Blurred'], ['both', 'Both']], 'In the frame and in some cells of the grid: the picture closer up, or out of focus.'),
    sl('zoom', 'Closer', 1, 6, 0.05, 2.4, times, '', (v) => v.pieces !== 'off' || v.paper > 0), sl('soft', 'Blur', 4, 120, 1, 40, px0, '', (v) => v.pieces === 'blur' || v.pieces === 'both'),
    sl('paper', 'Paper', 0, 1, 0.01, 0, offOr(pct), 'Covers the picture with plain paper. Some layouts keep the picture small on it; the title and the big words stand on the paper alone.'),
    sub('Colour'),
    seg('tone', 'Ink', 'light', [['light', 'White'], ['dark', 'Black'], ['own', 'Own']], 'The paper is the opposite: dark under white ink, light under black.'),
    { type: 'color', colors: [{ k: 'ink', label: 'Ink', value: '#ffffff' }, { k: 'sheet', label: 'Paper', value: '#1c1c1c' }], when: (v) => v.tone === 'own' },
    seg('blend', 'Blend', 'over', [['over', 'Plain'], ['auto', 'Adapts'], ['invert', 'Invert']], 'Adapts: white over dark parts of the picture and black over light ones, so it can always be read. Invert: the opposite colour of what lies under it.'),
    sl('op', 'Opacity', 0, 1, 0.01, 1, pct),
    sub('Comes in'),
    seg('how', 'Text', 'type', [['type', 'Types on'], ['mix', 'Scrambles'], ['fade', 'Fades'], ['cut', 'At once']]),
    sl('din', 'Lines draw in', 0, 3, 0.01, 0.7, (v) => (v ? secs(v) : 'at once')),
    sl('rate', 'Typing speed', 5, 200, 1, 45, (v) => Math.round(v) + ' /s', 'Letters a second.', (v) => v.how === 'type' || v.how === 'mix'),
    sl('stag', 'One by one', 0, 0.5, 0.005, 0.09, (v) => (v ? secs(v) : 'together'), 'The time between one piece and the next.'),
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'captions'), tex = gl.createTexture(), cv = document.createElement('canvas'), g = cv.getContext('2d');
    const DW = new Float32Array(MOST * 4), DS = new Float32Array(MOST * 4);
    let was = '', fonts = 0, wins = [];
    const seen = () => { fonts++; }; if (document.fonts) document.fonts.addEventListener('loadingdone', seen);
    const inkOf = (v) => (v.tone === 'own' ? [v.ink, v.sheet] : v.tone === 'dark' ? ['#151515', '#eeeee9'] : ['#f6f6f2', '#1b1b1b']);

    function paint(W, H, f, v, id, turn, age, done) {
      const u = f.unit, w = W / u, h = H / u, cs = v.size, m = Math.min(v.margin, w * 0.2, h * 0.2), face = FONTS[v.font] || FONTS.sans, seed = v.vary === 'same' ? 1 : id + 1;
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.setTransform(u, 0, 0, u, 0, 0);
      g.strokeStyle = g.fillStyle = inkOf(v)[0]; g.lineWidth = v.lw; g.textBaseline = 'alphabetic'; wins = []; const boxes = [];                     // where text lies: the loose marks keep off it
      const lw = v.lw, odd = Math.round(lw * u) % 2 ? 0.5 : 0, snap = (p) => (Math.round(p * u - odd) + odd) / u;
      const at = (d, len) => (done || calm ? 1 : len > 0 ? Math.max(0, Math.min(1, (age - d * v.stag) / len)) : age >= d * v.stag ? 1 : 0);
      const set = (s, wt) => { g.font = wt + ' ' + s + 'px ' + face; if ('letterSpacing' in g) g.letterSpacing = (s > cs * 3 ? -0.02 : v.track / 1000) * s + 'px'; };
      const width = (t, s, wt) => { set(s, wt); return g.measureText(t).width; };
      const up = (t) => (v.case === 'upper' ? t.toUpperCase() : t);
      const live = { time: two(f.t / 60) + ':' + two(f.t % 60) + '.' + Math.floor(f.t * 10 % 10), bpm: String(Math.round(f.tempo)), bar: three(f.beats / 4 + 1 + 1e-4), no: three(((id % 999) + 999) % 999 + 1) };
      const fillIn = (t) => t.replace(/\{(time|bpm|bar|no)\}/g, (_, k) => live[k]);
      const L = {
        width, fit: (t, wd, wt) => Math.min(h * 0.5, wd / Math.max(1, width(t, 100, wt)) * 100),
        wrap(t, wd, s) { set(s, v.weight); const o = []; let l = ''; up(fillIn(list(t).join(' '))).split(/\s+/).forEach((x) => { const q = l ? l + ' ' + x : x; if (l && g.measureText(q).width > wd) { o.push(l); l = x; } else l = q; }); if (l) o.push(l); return o; },
        line(x1, y1, x2, y2, d, dash) {
          const k = ease(at(d, v.din)); if (!(k > 0) || !lines(v)) return; const X = x1 === x2, a = snap(X ? x1 : y1);
          g.globalAlpha = v.lop; if (dash) g.setLineDash([cs * 0.5, cs * 0.35]); g.beginPath();
          if (X) { g.moveTo(a, y1); g.lineTo(a, y1 + (y2 - y1) * k); } else { g.moveTo(x1, a); g.lineTo(x1 + (x2 - x1) * k, a); }
          g.stroke(); g.setLineDash([]);
        },
        box(x, y, a, b, d) {                                      // drawn round from its first corner
          const k = ease(at(d, v.din)) * 2 * (a + b); if (!(k > 0) || !lines(v)) return; const x0 = snap(x), y0 = snap(y), x1 = snap(x + a), y1 = snap(y + b);
          g.globalAlpha = Math.min(1, v.lop * 1.6); g.beginPath(); g.moveTo(x0, y0); let left = k;
          [[x1, y0, a], [x1, y1, b], [x0, y1, a], [x0, y0, b]].reduce((p, q) => { if (left <= 0) return q; const s = Math.min(1, left / q[2]); g.lineTo(p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s); left -= q[2]; return q; }, [x0, y0]);
          g.stroke();
        },
        fill(x, y, a, b, d) { const k = ease(at(d, v.din * 0.5)); if (k > 0) { g.globalAlpha = 1; g.fillRect(x, y, a, b * k); } },
        dot(x, y, q, d) { const k = ease(at(d, 0.2)); if (k > 0) { g.globalAlpha = 1; g.beginPath(); g.arc(x, y, q * k, 0, 6.2832); g.fill(); } },
        plus(x, y, q, d) { const k = ease(at(d, v.din * 0.6)) * q; if (k > 0) { x = snap(x); y = snap(y); g.globalAlpha = 0.9; g.beginPath(); g.moveTo(x - k, y); g.lineTo(x + k, y); g.moveTo(x, y - k); g.lineTo(x, y + k); g.stroke(); } },
        ring(x, y, q, d) { const k = ease(at(d, v.din)); if (k > 0) { g.globalAlpha = 0.9; g.beginPath(); g.arc(x, y, q, -1.5708, -1.5708 + 6.2832 * k); g.stroke(); } },
        /* text: one line or several, its top at y; stair = each line further in; caps: y is the top of the capitals (large type) */
        text(t, x, y, o = {}) {
          const ls = (Array.isArray(t) ? t : [t]).filter(Boolean).map((l) => up(fillIn(l))); if (!ls.length) return;
          const s = o.s || cs, wt = o.w ? (s > cs * 3 && v.font === 'serif' ? 400 : o.w) : v.weight, a = o.a || 'l', d = o.d || 0; let gone = 0;
          set(s, wt); g.textAlign = 'left';
          ls.forEach((l, i) => {
            const wd = g.measureText(l).width, X = x + (o.stair || 0) * i - (a === 'r' ? wd : a === 'c' ? wd / 2 : 0), Y = y + s * (o.caps ? 0.72 : 0.8) + i * s * 1.12; boxes.push([X - cs * 0.6, Y - s * 1.1, X + wd + cs * 0.6, Y + s * 0.6]);
            const rate = s > cs * 3 ? v.rate * 0.35 : v.rate * (ls.join('').length > 60 ? 2 : 1), typed = v.how === 'type' || v.how === 'mix'; let show = l; g.globalAlpha = 1;
            if (!done && !calm) {
              const q = age - d * v.stag; if (q < 0) return;
              if (v.how === 'fade') g.globalAlpha = Math.min(1, q / 0.4);
              else if (typed) { const n = Math.floor(q * rate) - gone; if (n < 0) return;
                if (v.how === 'type') show = l.slice(0, n + 1);
                else show = l.slice(0, n) + l.slice(n, n + 10).replace(/[^\s]/g, (_, j) => String.fromCharCode(65 + Math.floor(hash(j + i * 31 + d * 7, Math.floor(age * 24), id) * 26))); }
            }
            gone += l.length; g.fillText(show, X, Y);
          });
        },
        win(cx, cy, a, b, sx, sy, k, blur, d) { boxes.push([cx - a, cy - b, cx + a, cy + b]); const e = ease(at(d, v.din)); if (e > 0 && wins.length < MOST) wins.push([cx * u, cy * u, a * u, b * u * e, sx * u, sy * u, k, blur * u]); },
      };
      const r = (n) => hash(seed, n, 7), caps = list(v.caps), from = v.vary === 'same' ? 0 : id * 2;
      const S = {
        up, weight: v.weight, w, h, m, cs, r, tall: h > w * 1.1, paper: v.paper > 0.01, pieces: v.pieces === 'off' ? '' : v.pieces, zoom: v.zoom, soft: v.soft, big: v.big, name: up(v.name || ''), words: list(v.words).map((x) => up(fillIn(x))), legal: v.legal,
        cap: (i) => (caps.length ? caps[(((i + from) % caps.length) + caps.length) % caps.length] : ''),
        label: (i) => (v.live === 'none' ? '' : v.live === 'live' ? brk(i ? live.bpm + ' BPM' : live.time) : brk(i ? 'BAR ' + live.bar : live.no)),
      };
      const which = v.layout === 'turns' ? ORDER[((turn % 6) + 6) % 6] : v.layout, all = layouts(L, S); (all[which] || all.corners)();
      const free = (x, y, q) => !boxes.some((b) => x + q > b[0] && x - q < b[2] && y + q > b[1] && y - q < b[3]);
      const spot = (n, q) => { let x, y; for (let k = 0; k < 8; k++) { x = m + r(n + k * 300) * (w - 2 * m); y = m + r(n + 40 + k * 300) * (h - 2 * m); if (free(x, y, q)) break; } return [x, y]; };
      // the loose marks
      if (v.dots > 0) {
        const p = 24, nx = Math.ceil(w / p), ny = Math.ceil(h / p), n = 9, C = []; for (let i = 0; i < n; i++) C.push([r(100 + i) * nx, r(120 + i) * ny, (2 + 7 * r(140 + i)) * (0.4 + v.dots)]);
        g.beginPath();
        for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) {
          let k = v.dots * 0.012; C.forEach((c) => { const q = (Math.abs(i - c[0]) + Math.abs(j - c[1]) * 0.8 + Math.max(Math.abs(i - c[0]), Math.abs(j - c[1]))) / 2; k = Math.max(k, (1 - q / c[2]) * 1.9); });
          if (hash(i, j, seed) < k && free(i * p, j * p, 2) && at(1 + hash(j, i, seed) * 8, 0) >= 1) { g.moveTo(i * p + 1.9, j * p); g.arc(i * p, j * p, 1.9, 0, 6.2832); }
        }
        g.globalAlpha = 0.85; g.fill();
      }
      for (let i = 0; i < Math.round(v.rings); i++) { const q = v.ringsize * (i ? 1 + 2 * r(180 + i) : 1); L.ring(...spot(500 + i, Math.min(q, 60)), q, 2 + i); }
      for (let i = 0; i < Math.round(v.crosses); i++) L.plus(...spot(600 + i, cs), cs * 0.7, 2 + i * 0.5);
      g.globalAlpha = 1;
    }
    return {
      render(src, dst, f, v) {
        const P = f.play; let id = 0, turn = 0, age = Math.max(0, f.t), e = 1;
        if (P) { e = P.e; id = P.n; turn = P.m === 'hits' ? Math.floor(hash(P.n, 21) * 6) : P.turn; age = P.age; }
        else if (v.every !== 'off') { const n = +v.every || 8; id = turn = Math.floor(f.beats / n + 1e-4); age = Math.max(0, f.beats - id * n) * 60 / (f.tempo || 120); }
        if (!(e > 0)) { host.engine.blit(src, dst); return; }
        const done = !f.playing && !f.rendering, c = inkOf(v), tick = v.live === 'live' || /\{(time|bpm|bar)\}/.test(v.caps + v.words + v.legal);
        // drawn again only while something moves
        const long = v.how === 'cut' || v.how === 'fade' ? 0.5 : 0.3 + (String(v.legal).length + 60) / v.rate + String(v.words).length / (v.rate * 0.35), moving = !done && age < 12 * v.stag + v.din + long;
        const key = JSON.stringify([v, src.w, src.h, id, turn, fonts, done, moving ? age : -1, tick ? [Math.floor(f.t * 10), f.tempo] : 0, v.live === 'no' ? Math.floor(f.beats / 4 + 1e-4) : 0]);
        if (key !== was) { was = key; paint(src.w, src.h, f, v, id, turn, age, done); uploadCanvas(gl, tex, cv); }
        wins.forEach((q, i) => { DW.set(q.slice(0, 4), i * 4); DS.set(q.slice(4), i * 4); });
        draw(gl, prog, dst, { uTex: { tex: src.tex }, uB: { tex }, uRes: [src.w, src.h], uW: { v4: DW }, uS: { v4: DS }, uN: { i: wins.length }, uM: v.blend === 'auto' ? 2 : v.blend === 'invert' ? 1 : 0, uE: v.op * e, uPaper: [...hexRGB(c[1]), v.paper] });
      },
      dispose() { gl.deleteTexture(tex); if (document.fonts) document.fonts.removeEventListener('loadingdone', seen); },
    };
  },
};
