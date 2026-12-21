/* When an effect plays: all the time, on the steps of a pattern, or on hits.

   fx.play = none (always), or
     { m: 'always' | 'steps' | 'hits',
       in, out (s: how it comes and goes), chance (0..1), burst (cuts in one appearance, for effects that cut),
       steps:  slen (how many steps a lit step lasts),
               pats: [ { id: 'A', bars: 1 | 2 | 4, s: '3000…' } ]    a digit a sixteenth: 0 off, 1..3 how strong
               place: [ { b, p } ]    from beat b on pattern p goes round (p null: nothing plays, '*': all the time,
                                       '!': on its hits); the first starts at 0
       hits:   src: ['kick' | 'snare' | 'hat' | 'loud' | 'note' | 'beat' | 'tnote' | 'thit' (an Ableton track's notes or level: track, its name)], every (beats, for 'beat'), note, ch (null / 0: any),
               stay (s), lv (1..3), vel (0..1: how much a soft hit plays softer) }
   Kept beside the effect's values and outside its looks: a look says what an effect is like, this says when it is heard.

   Steps and beats are worked out from the clock alone, so a scrub or a render lands on the same moment. Sound hits and notes are
   remembered as they come (a jump of the clock forgets them).
   What an effect gets is f.play = { m, e (0..1: how far in × how strong), n (a whole number, new for each appearance), run (the same for steps that follow on),
   age, dur (s: since it began, how long it is fully in), burst, turn (counts appearances), prev { n, age } }, or null = always. */
import { hash } from '../effects/when.js';

export const LEVELS = [0, 0.4, 0.7, 1];
export const SRCS = [['kick', 'Bass'], ['snare', 'Snare'], ['hat', 'Hi-hat'], ['loud', 'Loud'], ['note', 'Note'], ['beat', 'Beat'], ['tnote', 'Track note'], ['thit', 'Track hit']];
const EPS = 1e-4, clone = (o) => JSON.parse(JSON.stringify(o));
const DEF = { m: 'always', in: 0, out: 0, chance: 1, burst: 1, slen: 1, src: ['kick'], every: 4, note: null, ch: 0, stay: 0.2, lv: 3, vel: 0 };
const FOUR = '3000300030003000';

/* the effect's play settings, whole; made the first time something is changed */
export const playOf = (fx) => fx.play || DEF;
export function ensurePlay(fx, from) {
  const p = fx.play || (fx.play = Object.assign(clone(DEF), clone(from || {})));
  for (const k in DEF) if (p[k] === undefined) p[k] = clone(DEF[k]);
  if (!p.pats || !p.pats.length) p.pats = [{ id: 'A', bars: 1, s: FOUR }];
  if (!p.place || !p.place.length) p.place = [{ b: 0, p: p.pats[0].id }];
  return p;
}
export const modeAt = (p, b) => { if (p.m !== 'steps') return p.m; const q = p.place[placeAt(p, b)].p; return q === '*' ? 'always' : q === '!' ? 'hits' : 'steps'; };
export const patOf = (p, id) => (p.pats || []).find((x) => x.id === id) || null;
export function placeAt(p, b) { let i = 0; while (i < p.place.length - 1 && p.place[i + 1].b <= b + EPS) i++; return i; }
/* the level (0..3) of the piece's sixteenth k, and where in which pattern it lies */
export function stepAt(p, k) {
  const pl = p.place[placeAt(p, k / 4)], pat = pl.p == null ? null : patOf(p, pl.p);
  if (!pat || k < 0) return { lv: 0, pat: null, i: 0 };
  const n = pat.bars * 16, i = (((k - Math.ceil(pl.b * 4 - EPS)) % n) + n) % n;
  return { lv: +pat.s[i] || 0, pat, i };
}
export function setStep(pat, i, lv) { const s = pat.s.padEnd(pat.bars * 16, '0'); pat.s = s.slice(0, i) + lv + s.slice(i + 1); }
/* longer: the bars there are go round to fill it; shorter: the rest is cut off */
export function setBars(pat, bars) { const s = pat.s.slice(0, pat.bars * 16).padEnd(pat.bars * 16, '0'); pat.s = s.repeat(4).slice(0, bars * 16); pat.bars = bars; }
export function addPat(p, from) {
  let c = 65; while (patOf(p, String.fromCharCode(c)) && c < 90) c++;
  const n = { id: String.fromCharCode(c), bars: from ? from.bars : 1, s: from ? from.s : '0'.repeat(16) };
  p.pats.push(n); return n;
}
export function removePat(p, id) {
  if (p.pats.length < 2) return;
  p.pats = p.pats.filter((x) => x.id !== id);
  p.place.forEach((q) => { if (q.p === id) q.p = p.pats[0].id; });
  joinPlaces(p);
}
/* from beat b on, pattern id (null: nothing) */
export function placePat(p, b, id) {
  const i = placeAt(p, b), at = p.place[i];
  if (Math.abs(at.b - b) < EPS) at.p = id; else p.place.splice(i + 1, 0, { b, p: id });
  joinPlaces(p);
}
/* the same pattern twice in a row, in step, is one stretch */
export function joinPlaces(p) {
  p.place.sort((x, y) => x.b - y.b); p.place[0].b = 0;
  for (let i = p.place.length - 1; i > 0; i--) {
    const a = p.place[i - 1], c = p.place[i], pat = patOf(p, a.p), n = pat ? pat.bars * 4 : 1;
    if (c.b - a.b < EPS) p.place.splice(i - 1, 1);
    else if (a.p === c.p && (a.p == null || Math.abs(((c.b - a.b) / n) - Math.round((c.b - a.b) / n)) < EPS)) p.place.splice(i, 1);
  }
  p.place[0].b = 0;
}

/* compositions from before patterns: 'Comes' and 'Cuts come on a hit' were settings of the effect itself */
export function upgradeFx(fx) {
  const v = fx.values || {}, hit = (x) => x === 'kick' || x === 'snare' || x === 'hat';
  if (!fx.play && v.when && v.when !== 'always') {
    ensurePlay(fx, { m: 'hits', src: [v.when], every: +v.every || 4, chance: v.chance == null ? 1 : v.chance, in: v.gin || 0, stay: v.ghold || 0, out: v.gout || 0 });
  } else if (!fx.play && hit(v.sync)) {
    const n = Math.max(1, Math.round(v.burst || 3)); ensurePlay(fx, { m: 'hits', src: [v.sync], burst: n, stay: n / Math.max(0.5, v.rate || 11) + (v.linger || 0) });
  }
  if (hit(v.sync)) { v.sync = 'beat'; v.every = '0.25'; }
  if ('gin' in v) { for (const k of ['when', 'chance', 'gin', 'ghold', 'gout']) delete v[k]; }
}

/* ---------------------------------------------------------------- while it runs (core/mod.js) */
export function createPlayer(clock) {
  const P = {}, H = new Map();                            // effect id → its hits, newest first: { t, x (paused time since), n, s }
  let count = 0;
  P.reset = () => { H.clear(); };
  /* an event of the bus: every effect that listens to it takes note */
  P.hit = (ev, fxs, over) => {
    const src = ev.type === 'hit' ? (ev.band.startsWith('track:') ? 'thit' : ev.band) : ev.type === 'note' && ev.on ? (String(ev.src).startsWith('track:') ? 'tnote' : 'note') : null; if (!src) return;
    for (const fx of fxs) {
      const o = over && over(fx), p = fx.play || (o && DEF); if (!p || (o ? o.m : modeAt(p, clock.beats)) !== 'hits' || !p.src.includes(src)) continue;
      if ((src === 'thit' && ev.band !== 'track:' + p.track) || (src === 'tnote' && ev.src !== 'track:' + p.track)) continue;
      if ((src === 'note' || src === 'tnote') && ((p.note != null && p.note !== ev.note) || (p.ch && p.ch !== ev.ch))) continue;
      const n = Math.round(clock.t * 30) + 1 + (clock.dt > 0 ? 0 : ++count * 7919);
      if (p.chance < 1 && hash(n, 5) >= p.chance) continue;
      const l = H.get(fx.id) || []; if (!H.has(fx.id)) H.set(fx.id, l);
      l.unshift({ t: clock.t, x: 0, n, s: ev.type === 'note' ? ev.vel : ev.strength == null ? 1 : ev.strength }); l.length = Math.min(l.length, 6);
    }
  };
  const env = (age, a, hold, out) => (age < 0 ? 0 : age < a ? age / a : age < Math.max(a, hold) ? 1 : out > 0 ? Math.max(0, 1 - (age - Math.max(a, hold)) / out) : 0);
  /* what the effect gets now */
  P.of = (fx, over) => {
    // over: { m, p, b }, how it plays in Live, from beat b on (core/live.js)
    const p = over ? Object.assign({}, fx.play || DEF, over.m === 'steps' && fx.play ? { place: [{ b: Math.max(0, Math.floor(over.b / 4 + EPS) * 4), p: over.p }] } : null) : fx.play;
    const m = !p ? 'always' : over ? (over.m === 'steps' && !fx.play ? 'always' : over.m) : modeAt(p, clock.beats); if (m === 'always') return null;
    const sec = 60 / (clock.tempo || 120), list = [];      // appearances, newest first
    let dur, turn = 0, run = 0;
    if (m === 'steps') {
      const lit = (k) => k >= 0 && stepAt(p, k).lv > 0 && (p.chance >= 1 || hash(k + 1, 5) < p.chance);
      // the lit step before k that lasts until it, if there is one: the two are then one run, and only its start comes in
      const lastLit = (k) => { for (let q = k - 1; q >= 0 && k - q <= p.slen + EPS; q--) if (lit(q)) return q; return -1; };
      dur = p.slen * 0.25 * sec;
      const k0 = Math.floor(clock.beats * 4 + EPS), live = Math.max(dur, p.in) + p.out;
      for (let k = k0; k >= 0 && k > k0 - 256 && list.length < 8; k--) {
        const age = Math.max(0, (clock.beats - k / 4) * sec); if (age > live && list.length > 1) break;
        if (lit(k)) list.push({ n: k + 1, age, lv: LEVELS[stepAt(p, k).lv], joined: lastLit(k) >= 0 });
      }
      if (list.length) { run = list[0].n - 1; for (let q = lastLit(run); q >= 0 && k0 - q < 1024; q = lastLit(q)) run = q; run++; }
      for (let k = Math.floor(k0 / 64) * 64; k <= k0; k++) if (stepAt(p, k).lv) turn++;
    } else {
      dur = p.stay;
      const top = LEVELS[p.lv] || 1, live = Math.max(dur, p.in) + p.out;
      const l = H.get(fx.id) || [];
      l.forEach((h) => { if (!(clock.dt > 0) && !clock.rendering) h.x += 1 / 60; list.push({ n: h.n, age: clock.t - h.t + h.x, lv: top * (1 - p.vel * (1 - h.s)) }); });
      if (p.src.includes('beat')) {
        const ev = p.every || 4, k0 = Math.floor(clock.beats / ev + EPS);
        for (let k = k0; k >= 0 && k > k0 - 24; k--) { const age = Math.max(0, (clock.beats - k * ev) * sec); if (age > live && k < k0 - 1) break; if (p.chance >= 1 || hash(k, 5) < p.chance) list.push({ n: Math.round(k * ev * 16) + 1, age, lv: top }); }
        list.sort((a, b) => a.age - b.age);
      }
      turn = list.length ? list[0].n : 0;
    }
    if (!list.length) return { m, e: 0, n: 0, run: 0, age: 1e9, dur, burst: 1, turn: 0, prev: null };
    let e = 0; for (const a of list) e = Math.max(e, a.lv * env(a.age, a.joined ? 0 : p.in, dur, p.out));
    return { m, e, n: list[0].n, run: run || list[0].n, age: list[0].age, dur: Math.max(dur, 1 / 120), burst: Math.max(1, Math.round(p.burst || 1)), turn, prev: list[1] ? { n: list[1].n, age: list[1].age } : null };
  };
  return P;
}
