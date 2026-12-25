/* Modulation and reactions: what makes the picture move with the music.

   Every frame the engine draws from each layer's (and effect's) LIVE values, not its saved ones: the saved values, then what
   reactions have set, then every modulation route on top. Nothing here changes the saved composition.

   A route    { id, on, to: layer or effect id, k, src: 'lfo' | 'sound' | 'cc' | 'react',
                shape, rate (beats a cycle), sync ('beats' | 'free'), hz, phase, soft (glide 0..1), bend (ramps' slope -1..1),   (lfo)
                band ('bass' | 'mid' | 'high' | 'all'),                               (sound)
                ch (0 = any), cc,                                                     (cc)
                react (a reaction's id: its envelope),                                (react)
                amt (−1..1, a share of the control's range), centre ('up' | 'mid'), smooth (s) }
   A reaction { id, on, layer, when: 'note' | 'hit' | 'beat' | 'bar' | 'cc',
                from ('any' | 'live' | 'file' | 'track' + track, a name), ch (0 = any), lo, hi (notes),          (note)
                band ('kick' | 'snare' | 'hat' | 'loud'),                             (hit)
                every (beats or bars), cc, ch,                                        (beat, bar, cc: crossing the middle)
                chance (0..1),
                show ('none' | 'hold' | 'flash' | 'toggle'), len (beats), att, rel (s), vamt (how much velocity sets the level),
                sets: [{ to, k, by: 'pitch' | 'vel' | 'rand' | 'fixed', lo, hi }], glide (s), back (sets undo as it fades),
                act (one of the layer's actions) }
   Events on the bus: { type: 'note', on, ch, note, vel, src } · { type: 'cc', ch, cc, value } · { type: 'hit', band, strength }
                      { type: 'beat', n } · { type: 'bar', n }

   Knob LFOs (comp.knobs = { inspector id (a layer's id, or 'comp'): { panel key: the kit's LFO settings } }) are edited with
   the kit's own LFO editor, the one under each control in the gallery, and worked out here the same way the kit does
   (bundle.js tick: lfoWave, Follows: Sound, Kick on an event), so the knob's moving mark and the picture agree. Panel keys
   'fN.key' belong to that effect. Their wave is placed by T = beats × 60 / tempo, which the inspector's tick is given too. */
import { valueAt, loopOf } from './keys.js';
import { applyTrans } from './trans.js';
import { applyLooks, ghostId } from './looks.js';
import { createPlayer } from './play.js';

export const KNOB_EVENTS = [['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat'], ['loud', 'Loud moment'], ['note', 'A note']];
export const evId = (ev) => ev.type === 'hit' ? ev.band : ev.type === 'beat' || ev.type === 'bar' ? ev.type : ev.type === 'note' && ev.on && !onTrack(ev) ? 'note' : null;
/* a note of an Ableton track (core/ableton.js): only what asks for that track hears it */
export const onTrack = (ev) => String(ev.src).startsWith('track:');
export const KNOB_LOOP = 1e6;
function khash(x, y, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296;
}
function keyHash(k) { let h = 2166136261; for (let i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 16777619); return h | 0; }
/* one cycle of a wave, -1..1, f its place in it. g = Glide 0..1: what jumps takes a slope of g x half
   a cycle, what turns sharply turns round, a sine rests longer at its top and bottom. 0: the plain shape.
   The same as the kit's (bundle.js), so the knob's mark and the picture agree */
const smooth = (t) => t * t * (3 - 2 * t);
const clip = (v, a, b) => Math.max(a, Math.min(b, v));
/* Slope b -1..1 bends a saw's long ramp: above 0 it sets off slowly and ends fast, below 0 the other way round, 0 straight */
const bendRamp = (u, b) => b > 0 ? Math.pow(u, 1 + 4 * b) : b < 0 ? 1 - Math.pow(1 - u, 1 - 4 * b) : u;
function glideWave(shape, f, g, b) {
  const e = g / 2;
  switch (shape) {
    case 'tri': { const u = 1 - 2 * Math.abs(f - 0.5); return 2 * (u + (smooth(u) - u) * g) - 1; }
    case 'sawup': { if (f < e) return 1 - 2 * smooth(f / e); const u = (f - e) / (1 - e); return 2 * bendRamp(u + (smooth(u) - u) * g, b || 0) - 1; }
    case 'sawdown': return -glideWave('sawup', f, g, b);
    case 'square': { const h = f < 0.5 ? f : f - 0.5, v = h < e ? 2 * smooth(h / e) - 1 : 1; return f < 0.5 ? v : -v; }
    default: { const s = Math.sin(f * 6.2831853); return s + (Math.sin(s * 1.5707963) - s) * g; }
  }
}
/* how far a wave w (-1..1, 0..1 or -1..0 by its direction) moves a value: where its reach passes the end of the range, the whole
   wave is fitted into the room there is, instead of being cut flat at the end */
function fitWave(base, reach, w, pol, min, max) {
  const a = pol === 'up' ? 0 : -1, b = pol === 'down' ? 0 : 1;
  const lo = clip(base + reach * a, min, max), hi = clip(base + reach * b, min, max);
  return lo + (hi - lo) * (w - a) / (b - a) - base;
}
function kitWave(c, ph, k) {
  const f = ph - Math.floor(ph);
  switch (c.shape) {
    case 'sh': {
      const h = keyHash(k), n = Math.floor(ph), cur = khash(n, h, 3) * 2 - 1;
      if (!(c.glide > 0.001)) return cur;
      const prev = khash(n - 1, h, 3) * 2 - 1, t = Math.min(f / c.glide, 1);
      return prev + (cur - prev) * t * t * (3 - 2 * t);
    }
    default: return glideWave(c.shape, f, clip(+c.soft || 0, 0, 1), clip(+c.bend || 0, -1, 1));
  }
}

const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

export const LFO_SHAPES = [['sine', 'Sine'], ['tri', 'Triangle'], ['up', 'Ramp up'], ['down', 'Ramp down'], ['square', 'Pulse'], ['steps', 'Random steps'], ['drift', 'Smooth random']];

const AS_KIT = { up: 'sawup', down: 'sawdown' };
function lfo(shape, p, seed, g, b) {
  const f = p - Math.floor(p), n = Math.floor(p);
  switch (shape) {
    case 'steps': return g > 0.001 ? hash(n - 1, seed) + (hash(n, seed) - hash(n - 1, seed)) * smooth(Math.min(f / g, 1)) : hash(n, seed);
    case 'drift': return hash(n, seed) + (hash(n + 1, seed) - hash(n, seed)) * smooth(f);
    case 'tri': case 'up': case 'down': case 'square': return 0.5 + 0.5 * glideWave(AS_KIT[shape] || shape, f, g, b);
    default: return 0.5 + 0.5 * glideWave('sine', f - 0.25, g);   // from its lowest point
  }
}

export function createMod({ engine, clock, midi, sound }) {
  const M = {
    spec: () => null,          // (owner id, key) → { min, max, step } of that control; set by the studio
    actions: () => [],         // (layer id) → [[id, name, fn]]
    listeners: new Set(),
    last: null,                // the last event, for the panel
  };
  const RT = new Map();        // reaction id → its state now
  const RS = new Map();        // route id → its smoothed value
  const KS = new Map();        // knob LFO 'insp|key' → { n, age, pend, amp, se } (kicks, the sound envelope)
  M.live = null;             // core/live.js: scenes, when they lead instead of the timeline
  const play = createPlayer(clock);   // when each effect plays: patterns and hits
  let comp = null, lastBeat = null;

  const rtOf = (r) => {
    let s = RT.get(r.id);
    if (!s) { s = { env: 0, held: new Set(), until: -1, vis: false, vel: 1, over: {}, kick: false }; RT.set(r.id, s); }
    return s;
  };
  M.envOf = (id) => { const s = RT.get(id); return s ? s.env * s.lvl : 0; };
  M.reset = () => { RT.clear(); RS.clear(); KS.clear(); play.reset(); lastBeat = null; };
  // reactions' chances and random values come from a seeded random, started again from the time when the clock jumps
  let rs = 7;
  const rand = () => { rs = (rs + 0x6D2B79F5) | 0; let x = Math.imul(rs ^ (rs >>> 15), 1 | rs); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  M.reseed = (t) => { rs = (Math.imul(Math.round(t * 1000) + 7, 2246822519) ^ 0x27d4eb2f) | 0; };
  const over = (f) => (M.live && M.live.on && comp && !comp.master.fx.includes(f) ? M.live.playNow(f) : null);
  const kst = (id) => { let s = KS.get(id); if (!s) { s = { n: 0, age: 1e9, pend: [], amp: 1, se: 0 }; KS.set(id, s); } return s; };
  function kickKnobs(ev) {
    const id = evId(ev); if (!id || !comp || !comp.knobs) return;
    const sg = ev.type === 'hit' ? ev.strength : ev.type === 'note' ? ev.vel : 1;
    for (const o in comp.knobs) for (const k in comp.knobs[o]) {
      const c = comp.knobs[o][k]; if (!c || c.kev !== id) continue;
      const st = kst(o + '|' + k);
      if (++st.n % Math.max(1, Math.round(c.kevery || 1))) continue;
      if (c.kdelay > 0) st.pend.push([clock.t + c.kdelay, sg]); else { st.age = 0; st.amp = sg; }
    }
  }

  /* ---- events */
  function matches(r, ev) {
    if (!r.on) return false;
    if (r.when === 'note') {
      if (ev.type !== 'note') return false;
      if (r.from === 'track' ? ev.src !== 'track:' + r.track : onTrack(ev) || (r.from && r.from !== 'any' && r.from !== ev.src)) return false;
      if (r.ch && r.ch !== ev.ch) return false;
      return ev.note >= Math.min(r.lo, r.hi) && ev.note <= Math.max(r.lo, r.hi);
    }
    if (r.when === 'hit') return ev.type === 'hit' && ev.band === (r.band === 'track' ? 'track:' + r.track : r.band || 'kick');
    if (r.when === 'beat' || r.when === 'bar') return ev.type === r.when && ev.n % Math.max(1, Math.round(r.every || 1)) === 0;
    if (r.when === 'cc') return ev.type === 'cc' && ev.cc === r.cc && (!r.ch || r.ch === ev.ch) && ev.cross;
    return false;
  }
  function fire(r, ev) {
    const s = rtOf(r);
    const strength = ev.type === 'note' ? ev.vel : ev.type === 'hit' ? ev.strength : 1;
    const instant = ev.type !== 'note';
    // a note off only closes what it opened
    if (ev.type === 'note' && !ev.on) { s.held.delete(ev.src + ':' + ev.ch + ':' + ev.note); return; }
    if (r.chance != null && r.chance < 1 && rand() >= r.chance) return;
    s.vel = strength;
    s.lvl = 1 - (r.vamt || 0) * (1 - strength);
    if (r.show === 'toggle') s.vis = !s.vis;
    else if (r.show === 'flash' || (r.show === 'hold' && instant)) s.until = clock.beats + Math.max(0.01, r.len || 0.25);
    else if (r.show === 'hold') s.held.add(ev.src + ':' + ev.ch + ':' + ev.note);
    s.kick = true;
    if (!(r.att > 0)) s.env = r.show === 'toggle' ? (s.vis ? 1 : s.env) : 1;
    // set controls from the event
    for (const st of r.sets || []) {
      if (!st || !st.k) continue;
      let u;
      if (st.by === 'pitch') u = ev.type === 'note' ? (r.hi === r.lo ? 0 : (ev.note - Math.min(r.lo, r.hi)) / Math.abs(r.hi - r.lo)) : 0;
      else if (st.by === 'vel') u = strength;
      else if (st.by === 'rand') u = rand();
      else u = 0;
      const v = st.lo + (st.hi - st.lo) * u;
      const key = (st.to || r.layer) + '|' + st.k, o = s.over[key];
      if (o && r.glide > 0) o.goal = v; else s.over[key] = { to: st.to || r.layer, k: st.k, v, goal: v };
    }
    if (r.act) { const a = (M.actions(r.layer) || []).find((x) => x[0] === r.act); if (a) try { a[2](strength); } catch (e) { console.error(e); } }
  }
  const ccPrev = new Map();
  M.emit = (ev) => {
    if (ev.type === 'cc') { const k = ev.ch * 128 + ev.cc, p = ccPrev.get(k) || 0; ev.cross = p < 0.5 && ev.value >= 0.5; ccPrev.set(k, ev.value); }
    if (ev.type !== 'beat' && ev.type !== 'bar') M.last = ev;
    if (comp) for (const r of comp.reacts || []) if (matches(r, ev) || (ev.type === 'note' && !ev.on && r.when === 'note')) fire(r, ev);
    kickKnobs(ev);
    if (comp) play.hit(ev, [comp.master].concat(comp.layers).flatMap((o) => o.fx), over);
    for (const f of M.listeners) try { f(ev); } catch (e) { console.error(e); }
  };

  /* ---- once a frame, before drawing */
  M.frame = (c) => {
    comp = c;
    const dt = clock.dt;
    // beats and bars as events
    const b = Math.floor(clock.beats + 1e-6);
    if (clock.jumped) lastBeat = b - 1;
    if (clock.playing && lastBeat !== null && b > lastBeat) {
      for (let n = Math.max(lastBeat + 1, b - 4); n <= b; n++) { M.emit({ type: 'beat', n }); if (n % 4 === 0) M.emit({ type: 'bar', n: n / 4 }); }
    }
    lastBeat = b;
    // envelopes
    const live = new Set();
    for (const r of c.reacts || []) {
      live.add(r.id);
      const s = rtOf(r);
      let want = 0;
      if (!r.on || r.show === 'none') want = s.kick || s.held.size || clock.beats < s.until ? 1 : 0;
      else if (r.show === 'toggle') want = s.vis ? 1 : 0;
      else want = s.held.size || clock.beats < s.until || s.kick ? 1 : 0;
      s.kick = false;
      const step = (T) => (T > 0 ? (dt || 1 / 60) / T : 1);
      s.env = want > s.env ? Math.min(want, s.env + step(r.att)) : Math.max(want, s.env - step(r.rel));
      if (s.lvl == null) s.lvl = 1;
      for (const key in s.over) { const o = s.over[key]; o.v += (o.goal - o.v) * (r.glide > 0 ? 1 - Math.exp(-(dt || 1 / 60) / r.glide) : 1); }
    }
    for (const id of RT.keys()) if (!live.has(id)) RT.delete(id);
  };

  /* ---- a source's value now, 0..1 */
  function source(r) {
    if (r.src === 'lfo') {
      const p = r.sync === 'free' ? clock.t * (r.hz || 1) : clock.beats / Math.max(1 / 64, r.rate || 1);
      return lfo(r.shape || 'sine', p + (r.phase || 0), (parseInt(String(r.id).slice(1), 10) || 1) * 7.3, clip(+r.soft || 0, 0, 1), clip(+r.bend || 0, -1, 1));
    }
    if (r.src === 'sound') return sound ? sound.levels[r.band || 'bass'] || 0 : 0;
    if (r.src === 'track') return M.ableton ? M.ableton.level(r.track) : 0;
    if (r.src === 'cc') return midi ? midi.ccValue(r.ch || 0, r.cc || 1) : 0;
    if (r.src === 'react') return M.envOf(r.react);
    if (r.src === 'pointer') { const p = M.pointer || { x: 0.5, y: 0.5 }; return Math.max(0, Math.min(1, r.axis === 'y' ? 1 - p.y : r.axis === 'down' ? (p.down ? 1 : 0) : p.x)); }
    return 0;
  }
  M.source = source;

  /* ---- the live values of every layer and effect */
  M.apply = (c) => {
    const owners = [c.master].concat(c.layers);
    const all = [];
    for (const L of c.layers) { all.push(L); for (const f of L.fx) all.push(f); }
    for (const f of c.master.fx) all.push(f);
    const vals = new Map();
    for (const o of all) { const v = engine.liveOf(o); Object.assign(v, o.values); v.__hide = false; v.__tr = null; v.__mix = null; v.__flash = 0; v.__on = o.on; vals.set(o.id, v); }
    // looks: the preset a layer shows now, or the way from one to the next (its second instance, when there is one, gets values too)
    const live = M.live && M.live.on ? M.live : null;
    const crossing = applyLooks(live ? live.comp(c) : c, clock.beats, vals, engine, M.spec);
    const both = (id) => { const g = ghostId(id), v = vals.get(id); return !v ? [] : vals.has(g) ? [v, vals.get(g)] : [v]; };
    for (const o of all) if (o.fx === undefined) { const x = play.of(o, over(o)); for (const v of both(o.id)) v.__play = x; }
    // keyframes take the place of the saved value; a layer outside its stretch of the timeline is not drawn
    const ks = live ? {} : c.keys || {}, b = clock.beats;
    for (const o of all) {
      const kk = ks[o.id];
      if (kk) for (const k in kk) { const x = valueAt(kk[k], b, loopOf(c, o.id, k)); if (x !== undefined) for (const v of both(o.id)) v[k] = x; }
    }
    if (!live) for (const L of c.layers) if ((L.in > 0 && b < L.in) || (L.out != null && b >= L.out)) vals.get(L.id).__hide = true;
    // transitions: both layers draw through the hand-over, each its share of it
    if (!live) applyTrans(c, b, vals);
    crossing.forEach((fn) => fn());
    // what reactions set, and whether they show their layer
    const gate = new Map();
    for (const r of c.reacts || []) {
      const s = RT.get(r.id); if (!s) continue;
      if (r.on && r.show && r.show !== 'none') gate.set(r.layer, Math.max(gate.get(r.layer) || 0, s.env * (s.lvl == null ? 1 : s.lvl)));
      const w = r.back ? s.env : 1;
      for (const key in s.over) {
        const o = s.over[key];
        for (const v of both(o.to)) if (typeof v[o.k] === 'number') v[o.k] = v[o.k] + (o.v - v[o.k]) * w;
      }
    }
    // knob LFOs (the kit's editor)
    const kdt = clock.dt || 0, T = clock.beats * 60 / (clock.tempo || 120);
    for (const o in c.knobs || {}) for (const pk in c.knobs[o]) {
      const kc = c.knobs[o][pk]; if (!kc || !(kc.on || kc.kev)) continue;
      const m = /^(f\d+)\.(.+)$/.exec(pk), to = m ? m[1] : o, k = m ? m[2] : pk;
      const v = vals.get(to); if (!v || typeof v[k] !== 'number') continue;
      const sp = M.spec(to, k); if (!sp || !(sp.max > sp.min)) continue;
      const span = sp.max - sp.min, st = kst(o + '|' + pk);
      let off = 0, wave = null;
      if (kc.on && kc.src === 'sound') {
        const b = kc.band === 'level' || !kc.band ? (kc.band ? 'all' : 'bass') : kc.band;
        const raw = Math.max(0, Math.min(1, sound ? sound.levels[b] || 0 : 0));
        const tc = raw > st.se ? (kc.rise == null ? 0.03 : kc.rise) : (kc.fall == null ? 0.25 : kc.fall);
        st.se += (raw - st.se) * (tc <= 0.001 ? 1 : 1 - Math.exp(-kdt / tc));
        const w = kc.pol === 'down' ? -st.se : kc.pol === 'bi' ? st.se * 2 - 1 : st.se;
        off = kc.depth * span * w;
      } else if (kc.on) {
        const rate = kc.sync ? ((clock.tempo || 120) / 60) / kc.div : kc.hz;
        const cyc = rate > 0 ? Math.max(1, Math.round(rate * KNOB_LOOP)) : 0;
        let w = kitWave(kc, cyc * T / KNOB_LOOP + (kc.phase || 0) / 360, pk);
        if (kc.pol === 'up') w = (w + 1) * 0.5; else if (kc.pol === 'down') w = -(w + 1) * 0.5;
        wave = w;
      }
      if (kc.kev) {
        st.age += kdt;
        while (st.pend.length && st.pend[0][0] <= clock.t) { st.amp = st.pend.shift()[1]; st.age = 0; }
        const x = Math.max(0, 1 - st.age / Math.max(0.02, kc.ktime || 0.4));
        off += x * x * (st.amp == null ? 1 : st.amp) * (kc.kamt == null ? 0.25 : kc.kamt) * span;
      }
      for (const w of both(to)) {
        if (typeof w[k] !== 'number') continue;
        let x = Math.max(sp.min, Math.min(sp.max, w[k] + off + (wave === null ? 0 : fitWave(w[k], kc.depth * span, wave, kc.pol, sp.min, sp.max))));
        if (sp.step >= 1) x = Math.round(x);
        w[k] = x;
      }
    }
    for (const [id, g] of gate) for (const v of both(id)) { if (v) { v._op = (v._op ?? 1) * g; if (g <= 0.0005) v.__hide = true; } }
    // routes on top
    const dt = clock.dt || 1 / 60;
    for (const r of c.routes || []) {
      if (!r.on || !r.k) continue;
      const v = vals.get(r.to); if (!v || typeof v[r.k] !== 'number') continue;
      let s = source(r);
      if (r.smooth > 0) { const p = RS.has(r.id) ? RS.get(r.id) : s; s = p + (s - p) * (1 - Math.exp(-dt / r.smooth)); }
      RS.set(r.id, s);
      const sp = M.spec(r.to, r.k) || { min: 0, max: 1 };
      const u = r.centre === 'mid' ? s * 2 - 1 : s;
      for (const w of both(r.to)) {
        if (typeof w[r.k] !== 'number') continue;
        const reach = (r.amt || 0) * (sp.max - sp.min);
        let x = w[r.k] + (r.src === 'lfo' && sp.max > sp.min ? fitWave(w[r.k], reach, u, r.centre === 'mid' ? 'bi' : 'up', sp.min, sp.max) : reach * u);
        if (sp.max > sp.min) x = Math.max(sp.min, Math.min(sp.max, x));
        w[r.k] = x;
      }
    }
    void owners;
  };
  return M;
}
