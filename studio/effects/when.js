/* Timing shared by the effects that come and go (Colour flip, Rainbow, Grid, Slices, Datamosh…) and the ones that cut (Glitch cut,
   Mosaic). Everything is worked out from the clock's beats and time, never added up, so a scrub or a render lands on the same moment. */
import { ch, sl, pct } from './common.js';

/* a number 0..1 from whole numbers, the same every time */
export const hash = (a, b = 0, c = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + 1.37) * 43758.5453; return x - Math.floor(x); };
/* a run of random numbers from a seed */
export function rng(seed) {
  let s = (Math.floor(hash(seed, 17, 3) * 4294967296) ^ (seed * 2654435761)) >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const BEATS = [['0.0625', '1/16'], ['0.125', '1/8'], ['0.25', '¼ beat'], ['0.5', '½ beat'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar'], ['8', '2 bars'], ['16', '4 bars']];
const EPS = 1e-4;

/* when an effect comes and goes is set for every effect alike (its Plays: core/play.js, given as f.play).
   gate() → (f) → { e: 0..1 how far in it is, n: a whole number, new for each appearance, age: seconds since it began } */
export const gate = () => (f) => f.play || { e: 1, n: 0, age: f.t };

/* rows for an effect that cuts: a new state each time. o: starting values. They are for Plays: Always; on steps and hits each
   appearance is a cut (or a few, evenly spread over it) */
export function cutRows(o = {}) {
  const on = (v) => !v.__play || v.__play === 'always', free = (v) => on(v) && v.sync === 'free', beat = (v) => on(v) && v.sync !== 'free';
  return [
    ch('sync', 'Cuts come', o.sync || 'beat', [['beat', 'On the beat'], ['free', 'At a rate']], '', on),
    ch('every', 'Every', o.every || '0.25', BEATS, '', beat),
    sl('rate', 'Rate', 0.5, 30, 0.1, o.rate || 11, (v) => v.toFixed(1) + ' /s', 'Cuts a second.', free),
    sl('hold', 'Hold', 0, 0.95, 0.01, o.hold == null ? 0.25 : o.hold, (v) => (v ? pct(v) : 'off'), 'The chance a cut runs on through the next step, so some states linger.', on),
    sl('clean', 'Clean cuts', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'none'), 'The share of steps that show the picture untouched.', on),
  ];
}
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/* cutter() → (f, v, everyMin?) → null while the picture is clean, else
   { id: the cut's number (its seed), age: seconds, beats: age in beats, start: when it began (s), prev: { id, start } of the cut before,
     turn: counts cuts, for taking turns, lv: 0..1 how strong } */
export function cutter() {
  return (f, v, everyMin) => {
    const bps = (f.tempo || 120) / 60, P = f.play;
    if (P) {
      // a step or a hit: its own cut, gone when it is (outlines, which need time to draw, stay for as long as they take)
      const stays = everyMin && P.age * bps < everyMin; if (!(P.e > 0) && !stays) return null;
      const n = calm || everyMin ? 1 : P.burst, per = P.dur / n, i = Math.max(0, Math.min(n - 1, Math.floor(P.age / per + EPS))), id = P.n * 17 + i, age = P.age - i * per, start = f.t - age;
      return { id, age, beats: age * bps, start, prev: i ? { id: id - 1, start: start - per } : P.prev ? { id: P.prev.n * 17 + n - 1, start: f.t - P.prev.age + (n - 1) * per } : null, turn: P.turn * n + i, lv: P.e > 0 ? P.e : 1 };
    }
    // steps on the beat or at a rate; a held step runs the cut before it on
    const beat = v.sync !== 'free' && !calm;
    let unit = beat ? +v.every || 0.25 : 1 / Math.min(calm ? 1.5 : 60, Math.max(0.5, v.rate));   // beats, or seconds
    if (everyMin) while (unit * (beat ? 1 : bps) < everyMin - EPS) unit *= 2;                    // (Mosaic's outlines need time to draw)
    const at = beat ? f.beats : f.t, k0 = Math.floor(at / unit + EPS), fresh = (k) => ((k % 64) + 64) % 64 === 0 || hash(k, 3) >= (v.hold || 0);
    const back = (k) => { while (!fresh(k)) k--; return k; };
    const k = back(k0); if (hash(k, 9) < (v.clean || 0)) return null;
    const p = back(k - 1), sec = (q) => (beat ? f.t - (f.beats - q * unit) / bps : q * unit);
    let turn = 0; for (let q = Math.floor(k / 64) * 64; q <= k; q++) if (fresh(q)) turn++;
    const start = sec(k), age = Math.max(0, f.t - start);
    return { id: k + 1000, age, beats: age * bps, start, prev: { id: p + 1000, start: sec(p) }, turn, lv: 1 };
  };
}
