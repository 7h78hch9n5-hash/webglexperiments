/* When an effect comes and goes, shared by the effects that can play in hits (Colour flip, Rainbow, Grid, Slices, Datamosh…)
   and by the ones that cut (Glitch cut, Mosaic).
   Everything is worked out from the clock's beats and time, never added up, so a scrub or a render lands on the same moment.
   Only sound hits are remembered as they come; a jump of the clock forgets them. */
import { ch, sl, pct, secs } from './common.js';

/* a number 0..1 from whole numbers, the same every time */
export const hash = (a, b = 0, c = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + 1.37) * 43758.5453; return x - Math.floor(x); };
/* a run of random numbers from a seed */
export function rng(seed) {
  let s = (Math.floor(hash(seed, 17, 3) * 4294967296) ^ (seed * 2654435761)) >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const BEATS = [['0.0625', '1/16'], ['0.125', '1/8'], ['0.25', '¼ beat'], ['0.5', '½ beat'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar'], ['8', '2 bars'], ['16', '4 bars']];
const isHit = (w) => w === 'kick' || w === 'snare' || w === 'hat';
const EPS = 1e-4;

/* the sound's hits of one band, as they come: [{ t, n }] newest first */
function hitList() {
  let count = null, band = null, list = [];
  return (f, b) => {
    const C = window.Confluence, now = C && C.sound && C.sound.hits ? C.sound.hits()[b] || 0 : 0;
    if (f.jumped || band !== b || count == null) { if (f.jumped || band !== b) list = []; band = b; count = now; }
    if (now > count && f.dt > 0) { list.unshift({ t: f.t, n: Math.round(f.t * 30) + 1 }); list.length = Math.min(list.length, 6); }
    count = now;
    return list;
  };
}

/* rows for an effect that is either on all the time or comes in on the beat or a hit. o: starting values */
export function gateRows(o = {}) {
  const some = (v) => v.when !== 'always', beat = (v) => v.when === 'beat';
  return [
    ch('when', 'Comes', o.when || 'always', [['always', 'Always'], ['beat', 'On the beat'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat']], 'Always, or in short appearances: on the beat, or on the hits of the sound (Signals, Sound).'),
    ch('every', 'Every', o.every || '4', BEATS.slice(2), 'How often it may come.', beat),
    sl('chance', 'Chance', 0, 1, 0.01, 1, pct, 'Of those, the share it really comes on.', some),
    sl('gin', 'In', 0, 2, 0.01, o.gin == null ? 0 : o.gin, secs, 'How long it takes to come in.', some),
    sl('ghold', 'Stays', 0, 8, 0.01, o.ghold == null ? 0.25 : o.ghold, secs, 'How long it stays fully in.', some),
    sl('gout', 'Out', 0, 3, 0.01, o.gout == null ? 0.2 : o.gout, secs, 'How long it takes to go.', some),
  ];
}
/* gate() → (f, v) → { e: 0..1 how far in it is, n: a whole number, new for each appearance, age: seconds since it began } */
export function gate() {
  const hits = hitList(), none = { e: 0, n: 0, age: 1e9 };
  const env = (age, v) => { const a = v.gin, h = a + v.ghold, o = h + v.gout; return age < 0 || age >= Math.max(o, 1 / 120) ? 0 : age < a ? age / a : age < h ? 1 : o > h ? 1 - (age - h) / (o - h) : 1; };
  return (f, v) => {
    if (v.when === 'always') return { e: 1, n: 0, age: f.t };
    let best = null, first = null;
    const see = (age, n) => { const e = env(age, v); if (e > 0 && !first) first = { n, age }; if (e > 0 && (!best || e > best)) best = e; };
    if (v.when === 'beat') {
      const ev = +v.every || 4, k0 = Math.floor(f.beats / ev + EPS), sec = 60 / (f.tempo || 120);
      for (let i = 0; i < 24; i++) { const k = k0 - i, age = Math.max(0, (f.beats - k * ev) * sec); if (age > v.gin + v.ghold + v.gout + 0.01 && i) break; if (hash(k, 5) < v.chance) see(age, k); }
    } else hits(f, v.when).forEach((h) => { if (hash(h.n, 5) < v.chance) see(f.t - h.t, h.n); });
    return first ? { e: best, n: first.n, age: first.age } : none;
  };
}

/* rows for an effect that cuts: a new state each time. o: starting values */
export function cutRows(o = {}) {
  const free = (v) => v.sync === 'free', beat = (v) => v.sync === 'beat', hit = (v) => isHit(v.sync);
  return [
    ch('sync', 'Cuts come', o.sync || 'beat', [['beat', 'On the beat'], ['free', 'At a rate'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat']], 'On a hit: each hit of the sound (Signals, Sound) lets go a burst of cuts at the Rate; between them the picture is clean.'),
    ch('every', 'Every', o.every || '0.25', BEATS, '', beat),
    sl('rate', 'Rate', 0.5, 30, 0.1, o.rate || 11, (v) => v.toFixed(1) + ' /s', 'Cuts a second.', (v) => !beat(v)),
    sl('burst', 'Cuts per hit', 1, 16, 1, 3, (v) => String(Math.round(v)), 'How many cuts each hit lets go, one after another at the Rate.', hit),
    sl('linger', 'Linger', 0, 2, 0.01, 0.1, secs, 'How long the last cut stays before the picture is clean again.', hit),
    sl('hold', 'Hold', 0, 0.95, 0.01, o.hold == null ? 0.25 : o.hold, (v) => (v ? pct(v) : 'off'), 'The chance a cut runs on through the next step, so some states linger.', (v) => !hit(v)),
  ].concat(o.gap === false ? [] : [sl('clean', 'Clean cuts', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'none'), 'The share of steps that show the picture untouched.')]);
}
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/* cutter() → (f, v, every?) → null while the picture is clean, else
   { id: the cut's number (its seed), age: seconds, beats: age in beats, start: when it began (s), prev: { id, start } of the cut before, turn: counts cuts, for taking turns } */
export function cutter() {
  const hits = hitList();
  return (f, v, everyMin) => {
    const bps = (f.tempo || 120) / 60;
    if (isHit(v.sync)) {
      const h = hits(f, v.sync)[0]; if (!h) return null;
      const per = 1 / Math.min(calm ? 1.5 : 60, Math.max(0.5, v.rate)), n = Math.max(1, Math.round(v.burst)), age = f.t - h.t;
      if (age < 0 || age >= n * per + v.linger) return null;
      const i = Math.min(n - 1, Math.floor(age / per + EPS)), id = h.n * 17 + i;
      if (hash(id, 9) < (v.clean || 0)) return null;
      return { id, age: age - i * per, beats: (age - i * per) * bps, start: h.t + i * per, prev: i ? { id: id - 1, start: h.t + (i - 1) * per } : null, turn: i };
    }
    // steps on the beat or at a rate; a held step runs the cut before it on
    const beat = v.sync === 'beat' && !calm;
    let unit = beat ? +v.every || 0.25 : 1 / Math.min(calm ? 1.5 : 60, Math.max(0.5, v.rate));   // beats, or seconds
    if (everyMin) while (unit * (beat ? 1 : bps) < everyMin - EPS) unit *= 2;                    // (Mosaic's outlines need time to draw)
    const at = beat ? f.beats : f.t, k0 = Math.floor(at / unit + EPS), fresh = (k) => ((k % 64) + 64) % 64 === 0 || hash(k, 3) >= (v.hold || 0);
    const back = (k) => { while (!fresh(k)) k--; return k; };
    const k = back(k0); if (hash(k, 9) < (v.clean || 0)) return null;
    const p = back(k - 1), sec = (q) => (beat ? f.t - (f.beats - q * unit) / bps : q * unit);
    let turn = 0; for (let q = Math.floor(k / 64) * 64; q <= k; q++) if (fresh(q)) turn++;
    const start = sec(k), age = Math.max(0, f.t - start);
    return { id: k + 1000, age, beats: age * bps, start, prev: { id: p + 1000, start: sec(p) }, turn };
  };
}
