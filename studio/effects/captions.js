/* Captions: small print over the picture, as on packaging and in fashion films: tiny capital captions, hairlines, crosses, a frame round a
   detail, one or two very large words. Six layouts here, five more with the instruments and the packaging graphics in captions-more.js; a layout only says what lies where, in pixels at 1080, and in what order
   it comes; ink() draws it. Lines draw themselves in, text types on. It can also show pieces of the picture (windows: a place on the frame
   and the place in the picture they show) and lay paper over the rest.
   Everything comes from the number of the change and how long ago it was, so a scrub or a render lands on the same picture.
   Between two changes things keep moving (Movement): every so many beats the layout is shuffled inside (moves() below: a step number and how far
   along the glide to it is; deal() = which piece lies in which cell after so many steps), marks run along the lines, close-ups drift.
   When a change comes round faster than the drawing in takes, the drawing in is hurried so that it is finished in time.
   While the clock stands still the layout is shown finished, so it can be judged and worked on. */
import { program, draw, target, bindTarget, uploadCanvas, hexRGB } from '../core/gl.js';
import { HEAD, pct, offOr, sl, ch, seg, sub, secs, times, px, px0 } from './common.js';
import { hash } from './when.js';
import { moreLayouts, instruments, packaging } from './captions-more.js';
import { createEars } from './hear.js';
import { family, fonts as myFonts, addFont, addLogo, logo, onFiles, missing, arriving } from '../core/files.js';

const MOST = 16, STILLS = 12;
// uW: a window's middle and half size (px from the top left); uS: the spot of the picture in its middle, 1 / how much larger, blur (px).
// uS.w below 0: one of the stills kept in uH (-1 - which); below -99: a strip of colours found in the picture (-100 - how many)
const FS = HEAD + 'uniform sampler2D uB, uH;\nuniform vec4 uW[' + MOST + '], uS[' + MOST + '], uPaper;\nuniform int uN;\nuniform float uM, uE, uPart;\n' +
  'vec4 pic(vec2 q, float b){ if(b<0.5) return texture(uTex,vec2(q.x,uRes.y-q.y)/uRes); vec4 c=vec4(0.); for(int i=0;i<40;i++){ float a=float(i)*2.39996, r=sqrt((float(i)+0.5)/40.)*b; c+=textureLod(uTex,vec2(q.x+cos(a)*r,uRes.y-q.y+sin(a)*r)/uRes,0.); } return c/40.; }\n' +
  'vec4 piece(vec2 y, vec4 w, vec4 s){ if(s.w>-0.5) return pic(s.xy+(y-w.xy)*s.z,s.w);\n' +
  '  if(s.w<-99.){ float i=floor((y.x-w.x+w.z)/(2.*w.w)); vec2 h=fract(sin(vec2(i*12.9898+s.x*3.1,i*78.233+s.y*5.7)+1.3)*43758.5453); return vec4(pic((0.06+0.88*h)*uRes,0.035*uRes.y).rgb,1.); }\n' +
  '  float n=-1.-s.w; vec2 l=clamp((y-w.xy)/w.zw*vec2(0.5,-0.5)+0.5,vec2(0.004),vec2(0.996)); return texture(uH,(vec2(mod(n,4.),floor(n/4.))+l)/vec2(4.,3.)); }\n' +
  'void main(){ vec2 p=gl_FragCoord.xy/uRes, y=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y); vec4 a=texture(uTex,p), b=texture(uB,p)*uE;\n' +
  '  float k=uPaper.a*uE; a=mix(a,vec4(uPaper.rgb,1.),k);\n' +
  '  for(int i=0;i<' + MOST + ';i++){ if(i>=uN) break; vec2 d=abs(y-uW[i].xy)-uW[i].zw; if(max(d.x,d.y)<0.) a=mix(a,piece(y,uW[i],uS[i]),uE); }\n' +
  '  vec3 c=b.a>0.?b.rgb/b.a:vec3(0.);\n' +
  '  if(uM>1.5 && b.a>0.){ vec3 n=mix(a.rgb,mix(pic(y,14.*uRes.y/1080.).rgb,a.rgb,step(0.5,k)),0.7); c=mix(vec3(0.97),vec3(0.06),smoothstep(0.44,0.48,dot(n,vec3(0.299,0.587,0.114)))); b.rgb=c*b.a; }\n' +
  '  if(uPart>1.5){ o=vec4(uM>0.5&&uM<1.5?abs(a.rgb-c)*b.a:b.rgb,b.a); return; } if(uPart>0.5){ o=a; return; }\n' +
  '  o=vec4(uM<0.5?a.rgb*(1.-b.a)+b.rgb:uM>1.5?a.rgb*(1.-b.a)+b.rgb:mix(a.rgb,abs(a.rgb-c),b.a),a.a+b.a*(1.-a.a)); }';

const FONTS = { sans: '"Helvetica Neue", Helvetica, "Liberation Sans", Arial, sans-serif', mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace', serif: '"Iowan Old Style", "Times New Roman", Georgia, serif' };
const ORDER = ['corners', 'words', 'cross', 'detail', 'title', 'grid'], MORE = ['spec', 'round', 'sheet', 'ticker', 'credits'], ALL = ['corners', 'spec', 'words', 'round', 'cross', 'sheet', 'detail', 'ticker', 'title', 'credits', 'grid'];
const TOKEN = /\{(time|bpm|bar|no|bass|mid|high|level)\}/g;
const shows = (v, ...l) => l.includes(v.layout) || (v.layout === 'turns' && (v.turnset === 'all' || l.some((x) => ORDER.includes(x))));
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (x) => { x = Math.max(0, Math.min(1, x)); return 1 - Math.pow(1 - x, 4); };
const soft = (x) => { x = Math.max(0, Math.min(1, x)); return x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(2 - 2 * x, 4) / 2; };
/* n pieces on `cells` places, some of them moved to a free place at every step; worked out from the start of a run of 64 steps, so any
   moment can be looked up. → pos, was (place before), at (the step it moved last, 0 = never) */
function deal(first, n, cells, step, much, seed) {
  const run = Math.floor(step / 64) * 64, order = first.slice(); if (run) order.sort((a, b) => hash(seed, run, a) - hash(seed, run, b));
  const pos = order.slice(0, n), free = order.slice(n, cells), was = pos.slice(), at = pos.map(() => run), k = Math.max(1, Math.round(much * n));
  if (free.length) for (let q = run + 1; q <= step; q++) for (let i = 0, a = Math.floor(hash(seed, q, 1) * n); i < k; i++) {
    const s = (a + i * (n % 3 ? 3 : 2)) % n; if (at[s] === q) continue; const f = Math.floor(hash(seed, q, 10 + i) * free.length); was[s] = pos[s]; pos[s] = free[f]; free[f] = was[s]; at[s] = q;
  }
  return { pos, was, at };
}
const list = (s) => String(s == null ? '' : s).split('\n').map((x) => x.trim()).filter(Boolean);
const two = (n) => String(Math.floor(n)).padStart(2, '0'), three = (n) => String(Math.floor(n)).padStart(3, '0');
const brk = (s) => (!s || /^[[(]/.test(s) ? s : '[ ' + s + ' ]');

/* one layout: L collects what to draw. d = when it comes, in steps of the stagger */
function layouts(L, S) {
  const { w, h, m, cs, r, cap, label, tall, mv, go, J, K, since } = S, lh = cs * 1.12;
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
      const y = m + cs * 1.3 + 2 * lh; L.line(m, y + lh, m, y + lh + h * 0.2, 0); L.fill(m - cs * 0.14, y + lh + h * 0.2 * go(11, (q) => (q ? r(11, q) * 0.9 : 0), 1), cs * 0.28, cs * 1.1, 0);
      foot(2);
      if (S.paper) {                                              // the picture small on the paper, with marks at its corners
        const k = 0.52, a = w * k / 2, b = h * k / 2, q = cs * 0.9, t = cs * 0.3; L.win(w / 2, h / 2, a, b, w / 2, h / 2, 1 / k, 0, 0);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([i, j]) => L.fill(w / 2 + i * (a + t / 2) - t / 2, h / 2 + j * (b + q * 0.3) - q / 2, t, q, 1));
      } else {
        const P = [0.25, 0.5, 0.75].map((x, i) => [w * go(12 + i, (q) => (q ? 0.14 + 0.72 * r(12 + i, q) : x)), h * go(12 + i, (q) => (q ? 0.32 + 0.4 * r(15 + i, q) : 0.5))]);
        P.forEach(([x, y2], i) => L.plus(x, y2, cs * 0.55, 1.5 + i * 0.5));
      }
    },
    cross() {
      const x = w * (0.28 + 0.44 * mv(1, 1)), y = h * (S.paper ? 0.48 + 0.12 * mv(2, 1) : 0.3 + 0.3 * mv(2, 1)), side = 0.28 + 0.44 * r(1, J) < 0.5;      // (on paper: the picture above the line, the words below)
      if (S.paper) L.win(w / 2, y / 2, w / 2, y / 2, w / 2, h / 2, 1, 0, 0);
      L.line(0, y, w, y, 0); L.line(x, S.paper ? y : 0, x, h, 0.6);
      L.ring(x, y, cs * 0.9, 2);
      const ty = S.paper ? y + cs * 0.9 : y - cs * 1.7; L.text(cap(0), m, ty, { d: 2 }); L.text(label(0), w - m, ty, { a: 'r', d: 3 });
      L.text([brk(cap(1)), S.where(x, y)].filter(Boolean), x + (side ? 1 : -1) * cs * 1.4, S.paper ? ty : ty - (J < 0 ? 0 : lh), { a: side ? 'l' : 'r', d: 2.5, q: since });
      L.text([cap(2), cap(3)].filter(Boolean), x + cs * 1.4, S.paper ? y + cs * 3.6 : m, { stair: cs * 1.6, d: 3 });
      foot(3);
    },
    detail() {
      const s = Math.min(w, h) * (0.3 + 0.12 * mv(1, 1)), left = r(2, J) < 0.5, cx = go(2, (q) => w * (r(2, q) < 0.5 ? 0.3 : 0.7) + (r(3, q) - 0.5) * w * 0.06, 1), cy = h * (0.34 + 0.2 * mv(4, 1));
      const sx = w * (0.4 + 0.2 * mv(5, 1)), sy = h * (0.42 + 0.2 * mv(6, 1)), a = s / 2;
      if (S.pieces || S.paper) L.win(cx, cy, a, a, sx, sy, 1 / S.zoom, S.pieces === 'blur' ? S.soft : 0, 1, 1, 1);
      L.box(cx - a, cy - a, s, s, 0);
      const t = cs * 0.8; L.line(cx, cy - a, cx, cy - a + t, 2); L.line(cx, cy + a, cx, cy + a - t, 2); L.line(cx - a, cy, cx - a + t, cy, 2); L.line(cx + a, cy, cx + a - t, cy, 2);
      // a line from the frame to its caption
      const dir = left ? 1 : -1, ex = cx + dir * (a + w * 0.12), ey = Math.min(h - m * 4, cy + a + h * 0.1);
      L.line(cx + dir * a, cy + a, cx + dir * a, ey, 2); L.line(cx + dir * a, ey, ex, ey, 3);
      L.fill(ex - (left ? 0 : cs * 0.28), ey - cs * 0.55, cs * 0.28, cs * 1.1, 4);
      L.text([cap(0), cap(1), label(1)].filter(Boolean), ex + dir * cs * 1.4, ey - cs * 0.4, { a: left ? 'l' : 'r', stair: dir * cs * 1.6, d: 4, q: since });
      L.text(brk(cap(2)), cx - a, cy - a - cs * 1.8, { d: 3 }); L.text(J < 0 ? times(S.zoom) : S.where(cx, cy), cx + a, cy - a - cs * 1.8, { a: 'r', d: 3 });
      L.text(label(0), m, h - m - cs, { d: 5 }); L.text(S.name, w - m, h - m - cs * 2.2, { a: 'r', s: cs * 2.2, w: 700, d: 5 });
    },
    grid() {
      const nx = tall ? 3 : w > h * 1.2 ? 5 : 4, ny = tall ? 5 : w > h * 1.2 ? 3 : 4, N = nx * ny;
      // the lines: even, or each strip with a width of its own that changes at a step
      const cut = (n, len, k) => { const a = []; let t = 0; for (let i = 0; i < n; i++) t += a[i] = 1 + S.uneven * 1.5 * (mv(k + i) - 0.5); let x = 0; return [0].concat(a.map((q) => (x += q / t * len))); };
      const X = cut(nx, w, 200), Y = cut(ny, h, 220);
      for (let i = 1; i < nx; i++) L.line(X[i], 0, X[i], h, i * 0.5);
      for (let j = 1; j < ny; j++) L.line(0, Y[j], w, Y[j], j * 0.5 + 0.3);
      for (let i = 1; i < nx; i++) for (let j = 1; j < ny; j++) L.dot(X[i], Y[j], cs * 0.17, 2 + (i + j) * 0.3);
      const cell = (c) => { const i = c % nx, j = Math.floor(c / nx); return [X[i], Y[j], X[i + 1] - X[i], Y[j + 1] - Y[j]]; };
      // cells in an order thrown for this change: first the pieces of the picture, then the captions, then the filled ones
      const first = []; for (let i = 0; i < N; i++) first.push(i); first.sort((p, q) => r(40 + p) - r(40 + q));
      const nw = S.pieces || S.paper ? 4 : 0, nf = Math.max(0, Math.min(S.fills, N - nw - 6)), D = deal(first, nw + 5 + nf, N, Math.max(0, J), S.much, S.seed);
      for (let n = 0; n < nw; n++) {
        const now = D.at[n] === J && J > 0, k = now ? K : 1, A = cell(D.pos[n]), B = cell(D.was[n]), whole = S.pieces === 'blur' || (S.pieces === 'both' && n % 2);
        if (whole) {                                              // a cell out of focus: the old one shuts as the new one opens
          const one = (c, e, up) => { if (e > 0) L.win(c[0] + c[2] / 2, c[1] + c[3] * (up ? e / 2 : 1 - e / 2), c[2] / 2, c[3] / 2 * e, c[0] + c[2] / 2, c[1] + c[3] * (up ? e / 2 : 1 - e / 2), 1, S.soft, 1 + n * 0.5, 0, now); };
          one(A, k, 1); if (k < 1) one(B, 1 - k, 0);
        } else {                                                  // a close-up travels to its new cell
          const mid = (i) => B[i] + B[i + 2] / 2 + (A[i] + A[i + 2] / 2 - B[i] - B[i + 2] / 2) * k, z = (c) => Math.min(c[2], c[3]) * 0.3, u = z(B) + (z(A) - z(B)) * k, q = r(60 + n) < 0.5 ? 0.8 : 1;
          L.win(mid(0), mid(1), u * q, u * 1.2, w * (0.25 + 0.5 * mv(70 + n)), h * (0.25 + 0.5 * mv(80 + n)), 1 / S.zoom, 0, 1 + n * 0.5, 1);
        }
      }
      for (let k = 0; k < 5; k++) { const n = nw + k, c = cell(D.pos[n]), s = k === 0 ? label(0) : k === 3 ? label(1) : brk(cap(k - 1)); L.text(L.wrap(s, c[2] - cs * 2, cs), c[0] + cs * 1.1, c[1] + cs * 1.1, { d: 3 + k * 0.7, q: D.at[n] > 0 ? S.ago(D.at[n]) : null }); }
      for (let i = 0; i < nf; i++) {
        const n = nw + 5 + i, now = D.at[n] === J && J > 0, k = now ? K : 1, A = cell(D.pos[n]), B = cell(D.was[n]), kind = i % 3;
        L.patch(A, kind, k, 1, 2 + i); if (k < 1) L.patch(B, kind, 1 - k, 0, 2 + i);
      }
    },
    title() {
      const s = L.fit(S.name, w * (tall ? 0.62 : 0.4) * S.big, 700), W = L.width(S.name, s, 700), x = w / 2 - W / 2, H = s * 0.72, y = h / 2 - H / 2 - cs * 2, g = cs * 0.6;
      const far = (n, to) => go(n, (q) => (q ? r(n, q) * r(n, q) * to : 0));
      [x - g - far(301, x - g - m), x + g * 0.2, x + W - g * 0.2, x + W + g + far(302, w - m - x - W - g)].forEach((q, i) => L.line(q, 0, q, h, i * 0.3, 1));
      const y2 = y + H + cs * 1.6, y3 = y2 + lh * 3.6;
      [y - g - far(303, y - g - m), y + H + g, y2 - g, y3 + g + far(304, h - m - y3 - g)].forEach((q, i) => L.line(0, q, w, q, 0.4 + i * 0.3, 1));
      L.plus(w * go(305, (q) => (q ? 0.08 + 0.84 * r(305, q) : 0.5), 1), h * go(306, (q) => (q ? (r(306, q) < 0.5 ? 0.1 + 0.2 * r(307, q) : 0.74 + 0.18 * r(307, q)) : 0.16), 1), cs * 0.6, 2);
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
        else { x = m + (w - 2 * m - Wl) * go(320 + i, (q) => (q ? Math.floor(r(320 + i, q) * 3) / 2 : i % 2 || n === 1 ? 0 : 1), 1); L.text(l, x, y, { s, w: wt, d: i * 1.4, caps: 1 }); }
        bar(cap(i), x + s * 0.06, y + H + cs * 1.6, 2 + i * 1.4);
      });
      const y = h - m - cs; if (tall || n < 3) { L.text(label(0), m, y, { d: 5 }); L.text(label(1), w - m, y, { a: 'r', d: 5.5 }); }
    },
  };
}

const lines = (v) => v.lop > 0;
const WORDS = { name: 'SIGNAL©', words: 'THE LIGHT\nMOVES\nTHE ROOM.', caps: 'MADE FOR MOTION\nLIGHT STUDY\nTEXTURE\nSELECTED FOR FUNCTION\nCONTROLLED\nFORM. CONTACT. RHYTHM.', legal: 'Every frame is made from sound and light. No unnecessary parts. No decorative layers. No excess.',
  cred: 'SOUND AND LIGHT\nDIRECTION | SIGNAL\nPICTURE | THE MACHINE\nLIGHT | EVERY LAMP IN THE ROOM\nSOUND | {bpm} BEATS A MINUTE\nMOTION | THE CLOCK\nTHE ROOM\nWALLS | CONCRETE\nFLOOR | WET\nAIR | HAZE\nTHANK YOU | EVERYONE WHO STAYED',
  spec: 'MODEL | NO. {no}\nTEMPO | {bpm} BPM\nTIME | {time}\nBAR | {bar}\nBASS | {bass}\nMIDDLE | {mid}\nHIGH | {high}\nLIGHT | FROM THE SIDE, HARD\nSURFACE | WET\nWEIGHT | NONE\nMADE IN | REAL TIME' };

const INS = ['ibars', 'ilamps', 'iwave', 'ispec', 'iring', 'idial'], PACK = ['code', 'qr', 'care'];
/* a picker of typefaces: the three that are always there, your own, and a file to add */
function faceRow(d, a, k, label) {
  d.classList.add('st-pick'); const lab = document.createElement('span'), sel = document.createElement('select'); lab.textContent = label; sel.setAttribute('aria-label', label); d.append(lab, sel);
  const fill = () => {
    if (!d.isConnected && fill.once) return stop(); fill.once = 1; const now = a.get(k) || '', mine = myFonts(); sel.textContent = '';
    const add = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); };
    if (k === 'bigfont') add('', 'As the captions'); add('sans', 'Helvetica'); add('mono', 'Mono'); add('serif', 'Serif'); mine.forEach((f) => add('own:' + f.id, f.name + (missing(f.id) ? ' (not in this browser)' : '')));
    if (now.startsWith('own:') && !mine.some((f) => 'own:' + f.id === now)) add(now, 'A typeface that is not in this browser'); add('+', 'Add a typeface file…'); sel.value = now;
  };
  const stop = onFiles(fill); fill();
  sel.addEventListener('change', () => { if (sel.value !== '+') return a.set(k, sel.value); sel.value = a.get(k) || ''; pick('.ttf,.otf,.woff,.woff2', async (f) => { try { const id = await addFont(f); a.set(k, 'own:' + id); fill(); } catch (e) { a.say('That file could not be opened as a typeface.'); } }); });
}
function logoRow(d, a) {
  d.classList.add('st-pick'); const lab = document.createElement('span'), b = document.createElement('button'), x = document.createElement('button'); lab.textContent = 'Logo'; b.type = x.type = 'button'; b.className = x.className = 'st-file'; x.textContent = 'Remove'; d.append(lab, b, x);
  const fill = () => { if (!d.isConnected && fill.once) return stop(); fill.once = 1; const id = a.get('logofile'); b.textContent = !id ? 'Choose an SVG or picture…' : missing(id, 'logo') ? 'Not in this browser: choose again…' : a.get('logoname') || 'Another…'; x.style.display = id ? '' : 'none'; };
  const stop = onFiles(fill); fill();
  b.addEventListener('click', () => pick('.svg,image/*', async (f) => { try { const id = await addLogo(f); a.set('logoname', f.name); a.set('logofile', id); fill(); } catch (e) { a.say('That picture could not be opened.'); } }));
  x.addEventListener('click', () => { a.set('logofile', ''); a.set('logoname', ''); fill(); });
}
function pick(accept, fn) { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.style.display = 'none'; document.body.appendChild(i); i.addEventListener('change', () => { const f = i.files[0]; i.remove(); if (f) fn(f); }); i.click(); }
const ownId = (x) => (String(x || '').startsWith('own:') ? x.slice(4) : '');
const faceOf = (x) => { const id = ownId(x), n = id && family(id); return n ? '"' + n + '", ' + FONTS.sans : FONTS[x] || FONTS.sans; };

export default {
  kind: 'captions', apart: true, marks: true, name: 'Captions', group: 'Graphics', timed: true,
  presets: [
    { name: 'Corners', values: { layout: 'corners' } }, { name: 'Crosshair', values: { layout: 'cross' } }, { name: 'Framed detail', values: { layout: 'detail' } },
    { name: 'Grid with labels', values: { layout: 'grid', pieces: 'both' } }, { name: 'Title with guides', values: { layout: 'title' } }, { name: 'Big words', values: { layout: 'words' } },
    { name: 'On paper', values: { layout: 'turns', tone: 'dark', paper: 1, every: '4' } }, { name: 'Dots and rings', values: { layout: 'corners', tone: 'dark', paper: 1, dots: 0.6, rings: 3, crosses: 3 } },
    { name: 'Fast cuts', values: { layout: 'turns', every: '1', shuf: '0.25', stag: 0.02, din: 0.25, pieces: 'both' } },
    { name: 'Restless grid', values: { layout: 'grid', every: '16', shuf: '0.5', much: 0.5, uneven: 0.9, fills: 4, run: 8, pieces: 'both' } }, { name: 'Standing still', values: { layout: 'corners', shuf: 'off', run: 0, pan: 0 } },
    { name: 'Film credits', values: { layout: 'credits', every: 'off', run: 0 } }, { name: 'Spec sheet', values: { layout: 'spec', every: '16' } }, { name: 'Spec sheet on paper', values: { layout: 'spec', tone: 'dark', paper: 1, every: '16', code: 'on', care: 'on', regs: 'on' } },
    { name: 'Contact sheet', values: { layout: 'sheet', tone: 'dark', paper: 1, every: 'off', run: 0 } }, { name: 'Running line', values: { layout: 'ticker', every: 'off' } }, { name: 'Running line, huge', values: { layout: 'ticker', tickway: 'big', every: 'off' } }, { name: 'Round the ring', values: { layout: 'round', every: '16' } },
    { name: 'Instruments', values: { layout: 'corners', every: '16', ibars: 'on', ilamps: 'on', iwave: 'on', ispec: 'on', iring: 'on', idial: 'on' } }, { name: 'Wave across', values: { layout: 'corners', every: '16', iwave: 'on', ispec: 'on', insway: 'wide' } },
    { name: 'Packaging', values: { layout: 'corners', tone: 'dark', paper: 1, every: '16', code: 'on', qr: 'on', regs: 'on', care: 'on', swatch: 6, arrows: 2, rule: 'two' } },
  ],
  keep: ['name', 'words', 'caps', 'legal', 'cred', 'spec', 'font', 'bigfont', 'logofile', 'logoname'],
  rows: [
    ch('layout', 'Layout', 'corners', [['corners', 'Corners'], ['cross', 'Crosshair'], ['detail', 'Framed detail'], ['grid', 'Grid with labels'], ['title', 'Title with guides'], ['words', 'Big words'], ['credits', 'Film credits'], ['spec', 'Spec sheet'], ['sheet', 'Contact sheet'], ['ticker', 'Running line'], ['round', 'Round a ring'], ['turns', 'Take turns']], 'Contact sheet: stills of the last moments. Take turns: another one at each change.'),
    seg('turnset', 'Turns through', 'six', [['six', 'The first six'], ['all', 'All eleven']], '', (v) => v.layout === 'turns'),
    Object.assign(ch('every', 'Changes', '8', [['0.25', '¼ beat'], ['0.5', '½ beat'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar'], ['8', '2 bars'], ['16', '4 bars'], ['off', 'Never']], 'At a change it draws itself in again, with other captions. On Steps and Hits every step or hit is a change. When it is fast, the drawing in and the typing hurry along.'), { steps: true, when: (v) => !v.__play || v.__play === 'always' }),
    seg('vary', 'At a change', 'new', [['new', 'New places'], ['same', 'Stays put']], 'New places: the cross, the frame and the labels move somewhere else.'),
    sub('Movement'),
    Object.assign(ch('shuf', 'Shuffles inside', '1', [['0.25', '¼ beat'], ['0.5', '½ beat'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar'], ['8', '2 bars'], ['off', 'Never']], 'Between two changes the pieces keep moving: cells of the grid swap, lines shift, the cross and the frame travel, captions change.'), { steps: true }),
    sl('much', 'How much moves', 0.1, 1, 0.01, 0.35, pct, 'How many of the pieces move each time.', (v) => v.shuf !== 'off'),
    sl('glide', 'Glides', 0, 1, 0.01, 0.6, (v) => (v ? pct(v) : 'jumps'), 'How long a move takes, as a share of the time between two. All the way down: everything jumps.', (v) => v.shuf !== 'off'),
    sl('uneven', 'Uneven grid', 0, 1, 0.01, 0.5, (v) => (v ? pct(v) : 'even'), 'The strips of the grid get widths of their own, and these change with every shuffle.', (v) => /grid|turns/.test(v.layout)),
    sl('fills', 'Filled cells', 0, 6, 1, 2, offOr((v) => String(Math.round(v))), 'Cells that are solid, hatched or crossed out.', (v) => /grid|turns/.test(v.layout)),
    sl('run', 'Marks along the lines', 0, 16, 1, 3, offOr((v) => String(Math.round(v))), 'Short bright pieces that run along the lines.', (v) => v.lop > 0), sl('runsp', 'Their speed', 0.1, 4, 0.05, 1, times, '', (v) => v.run > 0 && v.lop > 0),
    sl('pan', 'Close-ups drift', 0, 1, 0.01, 0.4, offOr(pct), 'The close-ups wander over the picture and breathe in and out.', (v) => v.pieces !== 'off' || v.paper > 0),
    seg('tickway', 'Runs', 'edges', [['edges', 'Top and foot'], ['round', 'Round the frame'], ['big', 'Also huge']], 'Also huge: the big words run across the middle.', (v) => shows(v, 'ticker')),
    sl('tick', 'Running speed', -4, 4, 0.05, 1, (v) => (v ? times(v) : 'still'), 'How fast the running line goes and the ring turns, with the tempo. Below 0: the other way.', (v) => shows(v, 'ticker', 'round')),
    Object.assign(sl('rounds', 'Rings of type', 1, 3, 1, 2, (v) => String(Math.round(v)), 'The captions, the name, the small print.', (v) => shows(v, 'round')), { lfo: false }),
    sl('roll', 'Credits roll', 0, 3, 0.05, 0.75, (v) => (v ? v.toFixed(2) + ' lines a beat' : 'stand still'), 'Standing still, the next lines come at each change.', (v) => shows(v, 'credits')), sl('credsize', 'Credits size', 0.6, 4, 0.05, 1.4, times, '', (v) => shows(v, 'credits')),
    ch('stillgap', 'A still every', '0.5', [['0.25', '¼ beat'], ['0.5', '½ beat'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar']], 'The contact sheet keeps the last twelve; the newest has a dot. After a jump on the timeline it starts afresh.', (v) => shows(v, 'sheet')),
    sub('Words'),
    { k: 'name', type: 'text', label: 'Name', value: WORDS.name, maxLength: 40, tip: 'The short bold word: the title, and the mark in the corner.' },
    { k: 'words', type: 'text', label: 'Big words', value: WORDS.words, multiline: true, maxLength: 200, tip: 'For the Big words layout, one line each.' },
    { k: 'caps', type: 'text', label: 'Captions', value: WORDS.caps, multiline: true, maxLength: 800, tip: 'One caption a line. You can put {time}, {bpm}, {bar}, {no} (the number of the change), {bass}, {mid}, {high} or {level} in them.' },
    { k: 'legal', type: 'text', label: 'Small print', value: WORDS.legal, multiline: true, maxLength: 400 },
    { k: 'cred', type: 'text', label: 'Credits', value: WORDS.cred, multiline: true, maxLength: 3000, tip: 'One a line: what | who. A line without | is a heading.', when: (v) => shows(v, 'credits') },
    { k: 'spec', type: 'text', label: 'Spec sheet', value: WORDS.spec, multiline: true, maxLength: 2000, tip: 'One a line: what | how much. {time}, {bpm}, {bass} and the others work here too.', when: (v) => shows(v, 'spec') },
    seg('live', 'Numbers', 'no', [['no', 'Count'], ['live', 'Time and tempo'], ['none', 'None']], 'The labels in brackets: a number that goes up at each change, or the time and tempo as they run.'),
    sub('Type'),
    { own: (d, a) => faceRow(d, a, 'font', 'Typeface') }, { own: (d, a) => faceRow(d, a, 'bigfont', 'Big type in') },
    { k: 'font', type: 'text', label: 'Typeface', value: 'sans', when: () => false }, { k: 'bigfont', type: 'text', label: 'Big type in', value: '', when: () => false },
    sl('size', 'Caption size', 8, 40, 0.5, 15, px),
    seg('weight', 'Captions', '500', [['400', 'Regular'], ['500', 'Medium'], ['700', 'Bold']]),
    seg('case', 'Capitals', 'upper', [['upper', 'All capitals'], ['as', 'As typed']]),
    sl('track', 'Letter spacing', -50, 300, 5, 0, (v) => Math.round(v) + ' ‰'),
    sl('big', 'Big type', 0.3, 1.6, 0.01, 1, times, 'How large the title and the big words are.', (v) => shows(v, 'title', 'words', 'spec', 'ticker', 'round')),
    sl('margin', 'Margin', 10, 200, 1, 44, px0),
    sub('Lines and marks'),
    sl('lw', 'Line width', 0.5, 6, 0.1, 1, px), sl('lop', 'Line strength', 0, 1, 0.01, 0.55, pct),
    sl('rings', 'Rings', 0, 8, 1, 0, offOr((v) => String(Math.round(v)))), sl('ringsize', 'Ring size', 6, 500, 1, 14, px0, 'The smallest one; the others are up to three times as large.', (v) => v.rings > 0),
    sl('crosses', 'Small crosses', 0, 24, 1, 0, offOr((v) => String(Math.round(v)))),
    sl('dots', 'Dot field', 0, 1, 0.01, 0, offOr(pct), 'Loose clusters of small dots, as on a printed chart.'),
    sub('Instruments'),
    ...[['ibars', 'Levels', 'Bass, middle and high, as bars with a number.'], ['ilamps', 'Hit lights', 'Four squares that light up: K bass hit, S snare, H hi-hat, L loud moment.'], ['iwave', 'Waveform', 'The sound itself, running past.'], ['ispec', 'Spectrum', 'From low tones on the left to high ones on the right.'], ['iring', 'Bar ring', 'Fills once a bar, with the beat inside.'], ['idial', 'Dial', 'A needle for how loud it is.']].map(([k, n, t]) => ch(k, n, 'off', [['off', 'Off'], ['on', 'On']], t + ' It hears the sound in Signals; without any, a made-up beat on the tempo.')),
    seg('insway', 'Wave and spectrum', 'small', [['small', 'Small'], ['wide', 'Right across']], '', (v) => v.iwave === 'on' || v.ispec === 'on'),
    sl('inssize', 'Instrument size', 0.5, 5, 0.05, 1.2, times, '', (v) => INS.some((k) => v[k] === 'on')),
    sub('Packaging'),
    ch('code', 'Barcode', 'off', [['off', 'Off'], ['on', 'On']], 'Another number at each change. It belongs to no product.'), ch('qr', 'Square code', 'off', [['off', 'Off'], ['on', 'On']], 'It only looks like a QR code; there is nothing in it.'),
    ch('regs', 'Print marks', 'off', [['off', 'Off'], ['on', 'On']], 'Crop marks in the corners and register marks on the sides, in the margin.'), ch('care', 'Care symbols', 'off', [['off', 'Off'], ['on', 'On']]),
    seg('rule', 'Rulers', 'off', [['off', 'Off'], ['foot', 'Foot'], ['two', 'Two sides'], ['all', 'All round']]),
    sl('swatch', 'Colour strip', 0, 12, 1, 0, offOr((v) => String(Math.round(v))), 'Colours found in the picture as it is now.'), sl('arrows', 'Arrows', 0, 8, 1, 0, offOr((v) => String(Math.round(v)))),
    sl('pksize', 'Their size', 0.5, 5, 0.05, 1.2, times, '', (v) => v.code === 'on' || v.qr === 'on' || v.care === 'on' || v.swatch > 0 || v.arrows > 0),
    { own: logoRow }, { k: 'logofile', type: 'text', label: 'Logo', value: '', when: () => false }, { k: 'logoname', type: 'text', label: 'Logo name', value: '', when: () => false },
    seg('logoway', 'Logo goes', 'free', [['free', 'Finds a place'], ['name', 'For the name'], ['mid', 'Middle']], 'For the name: wherever the name would stand.', (v) => !!v.logofile), seg('logocol', 'Logo colour', 'ink', [['ink', 'As the ink'], ['own', 'Its own']], 'Its own shows with Blend on Plain.', (v) => !!v.logofile), sl('logosize', 'Logo size', 0.3, 4, 0.05, 1, times, '', (v) => !!v.logofile && v.logoway !== 'name'),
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
    let was = '', fonts = 0, wins = [], plan = null, planKey = '', atlas = null;
    const no = new Array(STILLS).fill(-1), ears = createEars(); let newest = -1;
    const seen = () => { fonts++; }; if (document.fonts) document.fonts.addEventListener('loadingdone', seen); const unhear = onFiles(seen);
    const inkOf = (v) => (v.tone === 'own' ? [v.ink, v.sheet] : v.tone === 'dark' ? ['#151515', '#eeeee9'] : ['#f6f6f2', '#1b1b1b']);

    function paint(W, H, f, v, id, turn, old, len, done) {
      const u = f.unit, w = W / u, h = H / u, cs = v.size, m = Math.min(v.margin, w * 0.2, h * 0.2), face = faceOf(v.font), bigFace = v.bigfont ? faceOf(v.bigfont) : face, BIG = Math.min(cs * 3, 99), serif = (v.bigfont || v.font) === 'serif', seed = v.vary === 'same' ? 1 : id + 1;
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.setTransform(u, 0, 0, u, 0, 0);
      g.strokeStyle = g.fillStyle = inkOf(v)[0]; g.lineWidth = v.lw; g.textBaseline = 'alphabetic'; wins = []; const boxes = [];                     // where text lies: the loose marks keep off it
      const bps = (f.tempo || 120) / 60, unit = v.shuf === 'off' ? 0 : Math.max(calm ? 2 : 0, +v.shuf || 1), inB = old * bps;
      // which step of the shuffle this is (-1: it never shuffles) and how far the glide to it has come
      const J = unit ? Math.floor(inB / unit + 1e-4) : -1, ago = (q) => Math.max(0, inB - q * unit) / bps; let dry = false, K = J < 1 || calm || !(v.glide > 0) ? 1 : soft((inB / unit - J) / v.glide);
      // hurried, when the next change would come before everything is there
      const need = v.din + 6 * v.stag + (v.how === 'cut' ? 0 : v.how === 'fade' ? 0.4 : Math.max(String(v.legal).length / v.rate / 2, 12 / v.rate / 0.35)), fast = len > 0 ? Math.max(1, need / (len * 0.6)) : 1, age = old * fast;
      const segs = [], fresh = new Map();
      const lw = v.lw, odd = Math.round(lw * u) % 2 ? 0.5 : 0, snap = (p) => (Math.round(p * u - odd) + odd) / u;
      const at = (d, len) => (done || calm || dry ? 1 : len > 0 ? Math.max(0, Math.min(1, (age - d * v.stag) / len)) : age >= d * v.stag ? 1 : 0);
      const set = (s, wt) => { g.font = wt + ' ' + s + 'px ' + (s > BIG ? bigFace : face); if ('letterSpacing' in g) g.letterSpacing = (s > BIG ? -0.02 : v.track / 1000) * s + 'px'; };
      const up = (t) => (v.case === 'upper' ? t.toUpperCase() : t), H2 = ears(f);
      const mark = logo(v.logofile, v.logocol === 'own' ? '' : inkOf(v)[0]), name = up(v.name || ''), isName = (t, wt) => mark && v.logoway === 'name' && wt === 700 && t === name;
      const width = (t, s, wt) => { if (isName(t, wt)) return s * 0.72 * mark.width / mark.height; set(s, wt); return g.measureText(t).width; };
      const live = { time: two(f.t / 60) + ':' + two(f.t % 60) + '.' + Math.floor(f.t * 10 % 10), bpm: String(Math.round(f.tempo)), bar: three(f.beats / 4 + 1 + 1e-4), no: three(((id % 999) + 999) % 999 + 1) };
      ['bass', 'mid', 'high', 'level'].forEach((n, i) => Object.defineProperty(live, n, { get: () => three(H2.level(i) * 100) }));
      const fillIn = (t) => t.replace(TOKEN, (_, k) => live[k]);
      const lastOf = (n, q) => { for (let e = Math.max(0, q - 300); q > e; q--) if (hash(seed, q, n) < v.much) return q; return 0; };
      const L = {
        set, say: (t) => up(fillIn(t)), come: (d) => ease(at(d, v.din)), keep: (...b) => boxes.push(b), free: (x, y, q) => !boxes.some((b) => x + q > b[0] && x - q < b[2] && y + q > b[1] && y - q < b[3]),
        /* draw fn uncovered from the left */
        open(x, y, a, b, d, fn, k = ease(at(d, v.din))) { if (!(k > 0) || dry) return; g.save(); g.beginPath(); g.rect(x - cs, y - cs, (a + 2 * cs) * k, b + 2 * cs); g.clip(); fn(x, y, k); g.restore(); g.lineWidth = v.lw; },
        /* a small thing (number n, a × b) in a place of its own: the emptiest of some thirty, in an order thrown for it; at some of the shuffles it moves */
        block(n, a, b, d, fn) {
          if (dry) return; const q = J > 0 ? lastOf(n, J) : 0, X = [m, w * 0.25, w / 2 - a / 2, w * 0.75 - a, w - m - a], Y = [0, 1, 2, 3, 4, 5, 6].map((i) => m + (h - 2 * m - b) * i / 6), e = cs * 0.8; let best = null, low = 1e9;
          X.forEach((x, i) => Y.forEach((y, j) => { x = Math.max(m * 0.5, Math.min(w - m * 0.5 - a, x)); let c = hash(seed + q * 613, n, i * 7 + j);
            for (const z of boxes) c += 60 * Math.max(0, Math.min(x + a + e, z[2]) - Math.max(x - e, z[0])) * Math.max(0, Math.min(y + b + e, z[3]) - Math.max(y - e, z[1])) / (a * b) + (x + a + e > z[0] && x - e < z[2] && y + b + e > z[1] && y - e < z[3] ? 8 : 0);
            for (const z of plan ? plan.segs : []) if (x + a + 3 > z[0] && x - 3 < z[2] && y + b + 3 > z[1] && y - 3 < z[3]) c += 2;
            if (c < low) { low = c; best = [x, y]; } }));
          boxes.push([best[0], best[1], best[0] + a, best[1] + b]); L.open(best[0], best[1], a, b, d, fn, q > 0 && !done && !calm ? ease(ago(q) / Math.max(0.05, Math.min(v.din, unit / bps * 0.6))) : undefined);
        },
        /* type along a path: at(u) = [x, y, how it is turned] at u along its length P; spread so that it closes */
        round(t, P, run, path, s, wt, d) {
          const k = L.come(d); if (!(k > 0) || dry) return; set(s, wt); g.textAlign = 'center'; const c = [...t], ws = c.map((x) => g.measureText(x).width), z = P / ws.reduce((x, y) => x + y, 0); let u = 0; g.globalAlpha = 1;
          c.forEach((x, i) => { const p = ((u + ws[i] / 2) * z + run) % P; u += ws[i]; if (x === ' ' || u * z > P * k) return; const [X, Y, a] = path(p < 0 ? p + P : p); g.save(); g.translate(X, Y); g.rotate(a); g.fillText(x, 0, s * 0.35); g.restore(); }); g.textAlign = 'left';
        },
        bar(x, y, a, b, d) { const k = ease(at(d, v.din)); if (k > 0) { g.globalAlpha = 1; g.fillRect(x, y, a * k, b); } },
        still(x, y, a, b, i, d) { boxes.push([x, y, x + a, y + b]); const e = ease(at(d, v.din * 0.6)); if (e > 0 && !dry && wins.length < MOST) wins.push([(x + a / 2) * u, (y + b / 2) * u, a / 2 * u, b / 2 * u * e, 0, 0, 1, -1 - i]); },
        swatch(x, y, a, b) { if (wins.length < MOST) wins.push([(x + a / 2) * u, (y + b / 2) * u, a / 2 * u, b / 2 * u, seed % 97, 1, 1, -101]); },
        width, fit: (t, wd, wt) => Math.min(h * 0.5, wd / Math.max(1, width(t, 100, wt)) * 100),
        wrap(t, wd, s) { set(s, v.weight); const o = []; let l = ''; up(fillIn(list(t).join(' '))).split(/\s+/).forEach((x) => { const q = l ? l + ' ' + x : x; if (l && g.measureText(q).width > wd) { o.push(l); l = x; } else l = q; }); if (l) o.push(l); return o; },
        line(x1, y1, x2, y2, d, dash) {
          const k = ease(at(d, v.din)); if (!(k > 0) || !lines(v)) return; const X = x1 === x2, a = snap(X ? x1 : y1);
          g.globalAlpha = v.lop; if (dash) g.setLineDash([cs * 0.5, cs * 0.35]); g.beginPath();
          if (X) { g.moveTo(a, y1); g.lineTo(a, y1 + (y2 - y1) * k); } else { g.moveTo(x1, a); g.lineTo(x1 + (x2 - x1) * k, a); }
          g.stroke(); g.setLineDash([]); if (k > 0.5) segs.push(X ? [a, y1, a, y2] : [x1, a, x2, a]);
        },
        box(x, y, a, b, d) {                                      // drawn round from its first corner
          const k = ease(at(d, v.din)) * 2 * (a + b); if (!(k > 0) || !lines(v)) return; const x0 = snap(x), y0 = snap(y), x1 = snap(x + a), y1 = snap(y + b);
          g.globalAlpha = Math.min(1, v.lop * 1.6); g.beginPath(); g.moveTo(x0, y0); let left = k;
          [[x1, y0, a], [x1, y1, b], [x0, y1, a], [x0, y0, b]].reduce((p, q) => { if (left <= 0) return q; const s = Math.min(1, left / q[2]); g.lineTo(p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s); left -= q[2]; return q; }, [x0, y0]);
          g.stroke();
        },
        /* a cell filled: 0 solid, 1 hatched, 2 crossed out; e = how far it is open, from the top or the foot */
        patch(c, kind, e, top, d) {
          e *= ease(at(d, v.din)); if (!(e > 0)) return; const [x, y0, a, b] = c, H = b * e, y = top ? y0 : y0 + b - H; boxes.push([x, y, x + a, y + H]);
          if (!kind) { g.globalAlpha = 1; g.fillRect(x, y, a, H); return; }
          g.save(); g.globalAlpha = 0.9; g.beginPath(); g.rect(x, y, a, H); g.clip(); g.beginPath();
          if (kind === 2) { g.moveTo(x, y0); g.lineTo(x + a, y0 + b); g.moveTo(x + a, y0); g.lineTo(x, y0 + b); } else { const p = cs * 0.7, o = calm ? 0 : (f.beats * p * 0.5) % p; for (let q = -b + o; q < a; q += p) { g.moveTo(x + q, y0 + b); g.lineTo(x + q + b, y0); } }
          g.stroke(); g.restore();
        },
        fill(x, y, a, b, d) { const k = ease(at(d, v.din * 0.5)); if (k > 0) { g.globalAlpha = 1; g.fillRect(x, y, a, b * k); } },
        dot(x, y, q, d) { const k = ease(at(d, 0.2)); if (k > 0) { g.globalAlpha = 1; g.beginPath(); g.arc(x, y, q * k, 0, 6.2832); g.fill(); } },
        plus(x, y, q, d) { const k = ease(at(d, v.din * 0.6)) * q; if (k > 0) { x = snap(x); y = snap(y); g.globalAlpha = 0.9; g.beginPath(); g.moveTo(x - k, y); g.lineTo(x + k, y); g.moveTo(x, y - k); g.lineTo(x, y + k); g.stroke(); } },
        ring(x, y, q, d) { const k = ease(at(d, v.din)); if (k > 0) { g.globalAlpha = 0.9; g.beginPath(); g.arc(x, y, q, -1.5708, -1.5708 + 6.2832 * k); g.stroke(); } },
        /* text: one line or several, its top at y; stair = each line further in; caps: y is the top of the capitals (large type) */
        text(t, x, y, o = {}) {
          const ls = (Array.isArray(t) ? t : [t]).filter(Boolean).map((l) => up(fillIn(l))); if (!ls.length) return;
          const s = o.s || cs, wt = o.w ? (s > BIG && serif ? 400 : o.w) : v.weight, a = o.a || 'l', d = o.d || 0; let gone = 0;
          if (o.w === 700 && isName(ls[0], 700)) {                   // the logo in place of the name, as high as its capitals (or half as high again when small)
            const big = s > BIG, Hh = s * (big ? 0.72 : 1.05), W = Hh * mark.width / mark.height, X = x - (a === 'r' ? W : a === 'c' ? W / 2 : 0), Y = y - (big ? 0 : s * 0.1); boxes.push([X - cs * 0.6, Y - cs * 0.4, X + W + cs * 0.6, Y + Hh + cs * 0.4]); L.open(X, Y, W, Hh, d, () => { g.globalAlpha = 1; g.drawImage(mark, X, Y, W, Hh); }); return;
          }
          set(s, wt); g.textAlign = 'left'; const huge = s > cs * 3 && !o.sm, alpha = o.al == null ? 1 : o.al;
          if (o.cut) g.globalCompositeOperation = 'destination-out';
          ls.forEach((l, i) => {
            const wd = g.measureText(l).width, X = x + (o.stair || 0) * i - (a === 'r' ? wd : a === 'c' ? wd / 2 : 0), Y = y + s * (o.caps ? 0.72 : 0.8) + i * s * 1.12; boxes.push([X - cs * 0.6, Y - s * 1.1, X + wd + cs * 0.6, Y + s * 0.6]);
            const rate = huge ? v.rate * 0.35 : v.rate * (ls.join('').length > 60 ? 2 : 1), typed = v.how === 'type' || v.how === 'mix'; let show = l; g.globalAlpha = alpha;
            if (!done && !calm && !dry && !o.now) {
              const again = o.q != null ? o.q : fresh.get(l), q = again != null ? again : age - d * v.stag; if (q < 0) return;
              if (v.how === 'fade') g.globalAlpha = alpha * Math.min(1, q / 0.4);
              else if (typed) { const n = again != null ? Math.floor(q * Math.max(rate, l.length / (0.5 * unit / bps))) : Math.floor(q * rate) - gone; if (n < 0) return;
                if (v.how === 'type') show = l.slice(0, n + 1);
                else show = l.slice(0, n) + l.slice(n, n + 10).replace(/[^\s]/g, (_, j) => String.fromCharCode(65 + Math.floor(hash(j + i * 31 + d * 7, Math.floor(age * 24), id) * 26))); }
            }
            gone += l.length; if (!dry) g.fillText(show, X, Y);
          });
          g.globalCompositeOperation = 'source-over';
        },
        win(cx, cy, a, b, sx, sy, k, blur, d, drift, now) { boxes.push([cx - a, cy - b, cx + a, cy + b]); const e = now ? 1 : ease(at(d, v.din));
          if (drift && v.pan > 0 && !calm) { const n = wins.length * 2.1 + seed; sx += w * 0.09 * v.pan * Math.sin(f.t * 0.7 + n); sy += h * 0.09 * v.pan * Math.sin(f.t * 0.53 + n * 1.7); k *= 1 - 0.35 * v.pan * (0.5 + 0.5 * Math.sin(f.t * 0.9 + n)); }
          if (e > 0 && wins.length < MOST) wins.push([cx * u, cy * u, a * u, b * u * e, sx * u, sy * u, k, blur * u]); },
      };
      const r = (n, q) => hash(seed + (q > 0 ? q * 613 : 0), n, 7), caps = list(v.caps), from = v.vary === 'same' ? 0 : id * 2;
      /* a number that moves with the shuffle: fn(step) = what it is after a step; unless `all`, it only moves at some of the steps */
      const go = (n, fn, all) => { if (J < 1) return fn(0); const b = all ? J : lastOf(n, J); if (b < J || K >= 1) return fn(b); const a = fn(all ? J - 1 : lastOf(n, J - 1)); return a + (fn(b) - a) * K; };
      const mv = (n, all) => go(n, (q) => r(n, q), all);
      // the captions that show, some of them changed for others at a step
      const nc = Math.min(4, caps.length), dealt = J > 0 && nc ? deal(caps.map((_, i) => (((i + from) % caps.length) + caps.length) % caps.length), nc, caps.length, J, v.much, seed + 77) : null;
      if (dealt) dealt.pos.forEach((c, i) => { if (dealt.at[i] > 0) { const t = up(fillIn(caps[c])); fresh.set(t, ago(dealt.at[i])); fresh.set(brk(t), ago(dealt.at[i])); } });
      const S = {
        mv, go, J, K, ago, since: J > 0 ? ago(J) : null, seed, much: v.much, uneven: v.uneven, fills: Math.round(v.fills), where: (x, y) => (J < 0 ? '' : 'X ' + String(Math.round(x)).padStart(4, '0') + '  Y ' + String(Math.round(y)).padStart(4, '0')),
        up, weight: v.weight, w, h, m, cs, r, tall: h > w * 1.1, paper: v.paper > 0.01, pieces: v.pieces === 'off' ? '' : v.pieces, zoom: v.zoom, soft: v.soft, big: v.big, name, v: Object.assign({}, v, { bigrow: v.credsize }), f, calm, turn, all: caps, mark, stills: STILLS, stillNo: (i) => no[i], newest, last: (n) => (J > 0 ? lastOf(n, J) : 0), words: list(v.words).map((x) => up(fillIn(x))), legal: v.legal,
        cap: (i) => (dealt && i < nc ? caps[dealt.pos[i]] : caps.length ? caps[(((i + from) % caps.length) + caps.length) % caps.length] : ''),
        label: (i) => (v.live === 'none' ? '' : v.live === 'live' ? brk(i ? live.bpm + ' BPM' : live.time) : brk(i ? 'BAR ' + live.bar : live.no + (J < 0 ? '' : '.' + two(J % 100)))),
      };
      const T = v.turnset === 'all' ? ALL : ORDER, which = v.layout === 'turns' ? T[((turn % T.length) + T.length) % T.length] : v.layout, all = Object.assign(layouts(L, S), moreLayouts(L, S, g)), lay = all[which] || all.corners;
      // where everything will lie once this step's glides are over: the loose things look for their places there, so they stand still while the rest moves
      if (v.rings > 0 || v.crosses > 0 || v.dots > 0 || v.swatch > 0 || v.arrows > 0 || mark || v.rule !== 'off' || INS.concat(PACK).some((k) => v[k] === 'on')) {
        const pk = JSON.stringify([id, turn, J, W, H, fonts, v]); if (pk !== planKey) { planKey = pk; const k = K; dry = true; K = S.K = 1; lay(); plan = { boxes: boxes.slice(), segs: segs.slice() }; K = S.K = k; dry = false; g.clearRect(0, 0, w, h); g.globalAlpha = 1; segs.length = 0; }
      } else { plan = null; planKey = ''; }
      wins = []; boxes.length = 0; lay(); if (plan) { boxes.length = 0; boxes.push(...plan.boxes); }
      S.foot = /corners|cross/.test(which); instruments(L, S, g, H2); packaging(L, S, g); g.lineWidth = v.lw;
      // the marks that run along the lines: each time round another line
      if (segs.length && !calm) for (let i = 0; i < Math.round(v.run); i++) {
        const p = f.beats * v.runsp * 0.25 * (0.6 + 0.8 * hash(i, 3)) + hash(i, 5), n = Math.floor(p), s = segs[Math.floor(hash(n, i, 9) * segs.length)], back = hash(n, i, 11) < 0.5, tail = 0.05 + 0.13 * hash(n, i, 13);
        let q = soft(p - n) * (1 + tail), a = Math.max(0, q - tail), b = Math.min(1, q); if (back) [a, b] = [1 - b, 1 - a]; if (b - a < 1e-3) continue;
        const X = (k) => s[0] + (s[2] - s[0]) * k, Y = (k) => s[1] + (s[3] - s[1]) * k; g.globalAlpha = 1; g.lineWidth = Math.max(v.lw * 2.5, 2); g.beginPath(); g.moveTo(X(a), Y(a)); g.lineTo(X(b), Y(b)); g.stroke(); g.lineWidth = v.lw;
      }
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
    /* the stills of the contact sheet: one every `gap` beats, by its number on the clock, small, side by side in one picture. After a jump they are all what is there now. */
    function take(src, f, gap) {
      const n = Math.floor(f.beats / gap + 1e-4), cw = Math.ceil(src.w / 4), ch = Math.ceil(src.h / 4); let all = !!f.jumped || n < newest || newest < 0;
      if (!atlas) atlas = target(gl, cw * 4, ch * 3, { float: true }); if (atlas.w !== cw * 4 || atlas.h !== ch * 3) { atlas.resize(cw * 4, ch * 3); all = true; }
      if (!all && n === newest) return; const slot = ((n % STILLS) + STILLS) % STILLS; if (all) no.fill(-1);
      gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, atlas.fb);
      for (let i = 0; i < STILLS; i++) if (all || i === slot) { const x = (i % 4) * cw, y = Math.floor(i / 4) * ch; gl.blitFramebuffer(0, 0, src.w, src.h, x, y, x + cw, y + ch, gl.COLOR_BUFFER_BIT, gl.LINEAR); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); no[slot] = newest = n;
    }
    /* ink: a second picture, which then gets what is drawn alone, and dst only the paper and the pieces of the picture */
    function show(src, dst, f, v, ink) {
      const sheet = shows(v, 'sheet'); if (sheet) take(src, f, +v.stillgap || 0.5);
      const P = f.play; let id = 0, turn = 0, age = Math.max(0, f.t), e = 1, len = 0;
      if (P) { e = P.e; id = P.n; turn = P.m === 'hits' ? Math.floor(hash(P.n, 21) * (v.turnset === 'all' ? 11 : 6)) : P.turn; age = P.age; len = P.dur > 0 && isFinite(P.dur) ? P.dur : 0; }
      else if (v.every !== 'off') { const n = Math.max(calm ? 1 : 0, +v.every || 8); len = n * 60 / (f.tempo || 120); id = turn = Math.floor(f.beats / n + 1e-4); age = Math.max(0, f.beats - id * n) * 60 / (f.tempo || 120); }
      if (!(e > 0)) { host.engine.blit(src, dst); if (ink) bindTarget(gl, ink, true); return false; }
      const done = !f.playing && !f.rendering, c = inkOf(v), tick = v.live === 'live' || /\{(time|bpm|bar|bass|mid|high|level)\}/.test(v.caps + v.words + v.legal + v.name + v.spec + v.cred);
      // drawn again only while something moves
      const long = v.how === 'cut' || v.how === 'fade' ? 0.5 : 0.3 + (String(v.legal).length + 60) / v.rate + String(v.words).length / (v.rate * 0.35), moving = !done && age < 12 * v.stag + v.din + long;
      const lively = v.shuf !== 'off' || v.pan > 0 || (v.run > 0 && v.lop > 0) || v.fills > 1 || INS.some((k) => v[k] === 'on') || MORE.includes(v.layout) || v.turnset === 'all' || /\{(bass|mid|high|level)\}/.test(v.caps + v.words + v.legal);
      const key = JSON.stringify([lively ? [f.beats, f.t] : 0, v, src.w, src.h, id, turn, fonts, done, moving ? age : -1, tick ? [Math.floor(f.t * 10), f.tempo] : 0, v.live === 'no' ? Math.floor(f.beats / 4 + 1e-4) : 0, sheet ? no : 0]);
      if (key !== was) { was = key; paint(src.w, src.h, f, v, id, turn, age, len, done); uploadCanvas(gl, tex, cv); }
      wins.forEach((q, i) => { DW.set(q.slice(0, 4), i * 4); DS.set(q.slice(4), i * 4); });
      const u = { uTex: { tex: src.tex }, uB: { tex }, uH: { tex: atlas ? atlas.tex : tex }, uRes: [src.w, src.h], uW: { v4: DW }, uS: { v4: DS }, uN: { i: wins.length }, uM: v.blend === 'auto' ? 2 : v.blend === 'invert' ? 1 : 0, uE: v.op * e, uPaper: [...hexRGB(c[1]), v.paper], uPart: ink ? 1 : 0 };
      draw(gl, prog, dst, u); if (ink) draw(gl, prog, ink, Object.assign(u, { uPart: 2 }));
      return true;
    }
    return {
      prepare: (f, v) => arriving([ownId(v.font), ownId(v.bigfont)], v.logofile),
      render(src, dst, f, v) { show(src, dst, f, v, null); },
      split(src, base, ink, f, v) { return show(src, base, f, v, ink); },
      dispose() { gl.deleteTexture(tex); if (document.fonts) document.fonts.removeEventListener('loadingdone', seen); unhear(); if (atlas) atlas.dispose(); },
    };
  },
};
