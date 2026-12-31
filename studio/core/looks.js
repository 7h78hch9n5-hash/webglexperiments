/* Looks: a layer changing from one preset to the next along the timeline.

   layer.looks = [ { id, b, name, src, edited, values: { … }, fx: { [fx id]: { on, values } }, way } ]   sorted by b; missing = none
     b       the beat the look starts; it runs until the next one starts (the first also covers everything before it)
     values  the layer's whole state in that look, its place, opacity and blend with it
     fx      its effects in that look: on or off, and their values (one that is missing plays as the layer has it).
             Left alone when layer.lookFx === false: the effects then belong to the layer, not to its looks
     off     the layer does not show in it
     src     where it came from: 'p:<preset name>' or 'u:<saved look id>'
     way     how the look before becomes this one (none on the first):
             { kind: 'cut' | 'morph' | a transition kind (core/trans.js), len (beats), pos: 'before' | 'across' | 'after' the cut,
               e, bz (the morph's ease, core/keys.js), sw (0..1: where in a morph the things that can't glide switch), rate, dir }
   What is shown is worked out from the beat alone. Keys lie over the look; reactions, LFOs and routes over both.

   Two instances. While a drawn way (wipe, glitch, …) runs, both looks are on screen, so the layer has a second instance, its
   ghost ('<layer id>~', its effects '<fx id>~'). Between ways the ghost waits, already set to the look that comes next, and at
   the change the two swap: the look on screen goes on undisturbed and nothing has to be built at that moment. A cut between
   looks that need rebuilding (Threshold's terrain, Splat Tide's scenes) uses it as well. A layer that takes long to build says when
   it is through (inst.ready()): until then the one on screen stays, and turns into the new look itself. A morph has one instance:
   inst.soon(values) tells it what comes, so it can have that ready. */
import { easeAt } from './keys.js';
import { applyOne } from './trans.js';

const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const hexN = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const nHex = (a) => '#' + a.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
const clone = (o) => JSON.parse(JSON.stringify(o));

export const ghostId = (id) => id + '~';
export const hasLooks = (L) => !!(L && L.looks && L.looks.length);
export const drawn = (w) => !!(w && w.kind !== 'cut' && w.kind !== 'morph');
/* which look is on at beat b */
export function lookAt(L, b) { let i = 0; while (i < L.looks.length - 1 && L.looks[i + 1].b <= b + 1e-9) i++; return i; }
/* a look's values, whole */
export const lookValues = (L, bl) => Object.assign({}, L.values, bl.values);
export function lookFx(L, bl, f) {
  const e = L.lookFx === false || !bl.fx ? null : bl.fx[f.id];
  return { on: e && e.on != null ? e.on : f.on, values: e && e.values ? Object.assign({}, f.values, e.values) : f.values };
}

/* the stretch [from, to] of look i's way in, kept inside the looks it joins (half of one that has another way at its far end) */
export function waySpan(L, i, end) {
  const l = L.looks, bl = l[i], w = bl && bl.way;
  if (!i || !w || w.kind === 'cut' || !(w.len > 0)) return null;
  if (w.free) return [bl.b, bl.b + w.len];              // Live: nothing is known yet of what comes after
  const busy = (j) => { const x = l[j] && l[j].way; return x && x.kind !== 'cut'; };
  const room0 = (bl.b - Math.max(i > 1 ? l[i - 1].b : L.in || 0, 0)) * (i > 1 && busy(i - 1) ? 0.5 : 1);
  const nx = l[i + 1] ? l[i + 1].b : Math.max(end, bl.b + 0.25), room1 = (nx - bl.b) * (busy(i + 1) ? 0.5 : 1);
  const k = w.pos === 'before' ? 1 : w.pos === 'after' ? 0 : 0.5;
  return [bl.b - Math.min(w.len * k, Math.max(0, room0)), bl.b + Math.min(w.len * (1 - k), Math.max(0, room1))];
}
/* at beat b: { cur } or, inside a way, { cur, from, to, p, way, span } (indexes) */
export function lookState(L, b, end) {
  const cur = lookAt(L, b);
  for (const i of [cur, cur + 1]) {
    const s = i < L.looks.length && waySpan(L, i, end);
    if (s && s[1] > s[0] && b >= s[0] && b < s[1]) return { cur, from: i - 1, to: i, p: (b - s[0]) / (s[1] - s[0]), way: L.looks[i].way, span: s };
  }
  return { cur };
}

/* between two sets of values: numbers and colours glide, anything else (and what `hard` names) switches at sw */
function mix(A, B, p, way, hard, spec) {
  const x = easeAt(way, p), late = p >= (way.sw == null ? 0.5 : way.sw), out = {};
  for (const k in B) {
    const a = A[k], b = B[k];
    if (a === b || a === undefined) { out[k] = b; continue; }
    if (hard && hard(k)) out[k] = late ? b : a;
    else if (typeof a === 'number' && typeof b === 'number') {
      let v = a + (b - a) * x; const s = spec && spec(k);
      if (s) { if (s.step >= 1 && s.max - s.min <= 64) v = Math.round(v); v = Math.max(s.min, Math.min(s.max, v)); }
      out[k] = v;
    } else if (isHex(a) && isHex(b)) { const q = hexN(a), r = hexN(b); out[k] = nHex(q.map((y, j) => y + (r[j] - y) * x)); }
    else out[k] = late ? b : a;
  }
  return out;
}
/* the keys two looks differ in that can't glide */
export function hardKeys(L, i, inst) {
  const A = lookValues(L, L.looks[i - 1]), B = lookValues(L, L.looks[i]);
  return Object.keys(B).filter((k) => A[k] !== undefined && A[k] !== B[k] && ((inst && inst.heavy && inst.heavy(k)) || typeof B[k] !== 'number' && !isHex(B[k])));
}

/* ---------------------------------------------------------------- editing */
const nid = (comp) => { comp.n = (comp.n || 0) + 1; return 'k' + comp.n; };
export const fxState = (L) => Object.fromEntries(L.fx.map((f) => [f.id, { on: f.on, values: clone(f.values) }]));
/* a look at beat b (or in place of the one that starts there): part = { name, src, values?, fx? } laid over what was showing */
export function addLook(comp, L, b, part) {
  if (!hasLooks(L)) L.looks = [{ id: nid(comp), b: L.in || 0, name: 'Start', values: clone(L.values), fx: fxState(L) }];
  const i = lookAt(L, b), at = L.looks[i];
  if (Math.abs(at.b - b) <= 1 / 32 || b < at.b) return setLook(at, part);
  const bl = { id: nid(comp), b, name: at.name, src: at.src, values: lookValues(L, at), fx: clone(at.fx || {}), way: { kind: 'cut', len: 2, pos: 'across', e: 'smooth', sw: 0.5, rate: 0.25, dir: 'left' } };
  L.looks.splice(i + 1, 0, bl);
  return setLook(bl, part);
}
export function setLook(bl, part) {
  bl.values = Object.assign(bl.values, clone(part.values || {}));
  if (part.fx) bl.fx = Object.assign(bl.fx || {}, clone(part.fx));
  bl.name = part.name || bl.name; bl.src = part.src; delete bl.edited; if (part.off != null || bl.off) bl.off = !!part.off;
  if (bl.of) { Object.assign(bl.of, { name: bl.name, src: bl.src, off: !!bl.off }); delete bl.of.edited; }
  return bl;
}
/* take a look out; the last one left becomes the layer itself again */
export function removeLook(L, bl) {
  const i = L.looks.indexOf(bl); if (i < 0) return;
  L.looks.splice(i, 1);
  if (L.looks.length) delete L.looks[0].way;
  if (L.looks.length <= 1) bakeLook(L, L.looks[0] || bl);
}
export function bakeLook(L, bl) {
  Object.assign(L.values, clone(bl.values));
  if (L.lookFx !== false) L.fx.forEach((f) => { const e = bl.fx && bl.fx[f.id]; if (e) { if (e.on != null) f.on = e.on; Object.assign(f.values, clone(e.values || {})); } });
  delete L.looks;
}
/* one value of a look */
export function setLookValue(bl, k, v) { bl.values[k] = v; touch(bl); return bl; }
const touch = (bl) => { bl.edited = true; if (bl.of) bl.of.edited = true; };                   // (of: in Live, the scene's cell it plays)
export function setLookFx(bl, f, k, v) {
  bl.fx = bl.fx || {};
  const e = bl.fx[f.id] || (bl.fx[f.id] = { on: f.on, values: {} });
  if (k === null) e.on = v; else (e.values = e.values || {})[k] = v;
  touch(bl); return bl;
}

/* ---------------------------------------------------------------- once a frame (core/mod.js), before keys and the rest.
   vals: id → live values (already the layers' own). Returns what to do once clips have hidden what they hide. */
export function applyLooks(c, b, vals, engine, specOf) {
  const after = [];
  for (const L of c.layers) {
    let m = engine.inst.get(L.id);
    if (!hasLooks(L)) {
      if (m && m.look) { settle(m, L.values); m.look = m.over = null; m.jump = true; }
      if (engine.ghosts.has(L.id)) engine.ghost(L, false);
      continue;
    }
    const l = L.looks, end = L.out == null ? c.len || 64 : L.out, S = lookState(L, b, end);
    const inst = m && m.inst, isDrawn = S.way && drawn(S.way), hard = inst && inst.heavy ? inst.heavy : null;
    const needs = (i) => i > 0 && (drawn(l[i].way) || (l[i].way || {}).kind !== 'morph' && !!(inst && inst.heavyKeys) && inst.heavyKeys.some((k) => l[i].values[k] !== l[i - 1].values[k]));
    const want = !(engine.kindOf(L) || {}).adjust && l.some((x, i) => needs(i));
    let g = engine.ghost(L, want);
    if (inst && inst.soon) { const n = l[S.cur + 1], o = l[S.cur]; inst.soon(n && !n.off && (n.way || {}).kind === 'morph' && inst.heavyKeys.some((k) => n.values[k] !== o.values[k]) ? lookValues(L, n) : null); if (g && g.inst) g.inst.soon(null); }
    const cur = l[isDrawn && g ? S.to : S.cur], out = isDrawn && g ? l[S.from] : null;
    if (m && m.inst && g && g.inst && (!g.inst.ready || g.inst.ready()) && m.look && m.look !== cur.id && (g.look === cur.id || (out && m.look === out.id))) { engine.swap(L); m = engine.inst.get(L.id); g = engine.inst.get(ghostId(L.id)); }
    const spec = specOf ? (id) => (k) => specOf(id, k) : () => null;
    const seen = (bl) => { const v = lookValues(L, bl); if (bl.off) v._op = 0; return v; };
    const put = (rec, id, bl, values, p) => {
      const v = engine.live.get(id) || {}; vals.set(id, v);
      Object.assign(v, L.values, values, rec && rec.look === bl.id ? rec.over : null, bl.off && !p ? { _op: 0 } : null, { __hide: !!bl.off && !S.way, __tr: null, __mix: null, __flash: 0 });
      for (const f of L.fx) {
        const fid = id === L.id ? f.id : ghostId(f.id), w = engine.live.get(fid); if (!w) continue;
        let x = lookFx(L, bl, f);
        if (p) { const A = lookFx(L, l[S.from], f), B = lookFx(L, l[S.to], f); x = { on: p.late ? B.on : A.on, values: mix(A.values, B.values, S.p, S.way, null, spec(f.id)) }; }
        Object.assign(w, f.values, x.values, { __on: x.on }); vals.set(fid, w);
      }
      if (rec && rec.inst) settle(rec, v);
    };
    if (m) {
      const i = l.indexOf(cur), soft = i > 0 && (l[i].way || {}).kind === 'morph' && m.look === l[i - 1].id;
      if (m.look !== cur.id) { if (m.look && !soft) m.jump = true; m.look = cur.id; m.over = {}; }
      if (m.shown === false) m.jump = true;
      m.shown = true;
    }
    if (S.way && !isDrawn) {
      const late = S.p >= (S.way.sw == null ? 0.5 : S.way.sw);
      put(m, L.id, cur, mix(seen(l[S.from]), seen(l[S.to]), S.p, S.way, hard, spec(L.id)), { late });
    } else put(m, L.id, cur, cur.values);
    if (g) {
      // the ghost: the look going out, or the next one that needs it, made ready
      let bl = out; if (!bl) for (let i = S.cur + 1; i < l.length && !bl; i++) if (needs(i)) bl = l[i];
      if (!bl) bl = l.find((x) => x.id === g.look) || cur;
      if (g.look !== bl.id) { g.look = bl.id; g.over = {}; }
      if (out && !g.shown) g.jump = true;
      g.shown = !!out;
      put(g, ghostId(L.id), bl, bl.values);
      vals.get(ghostId(L.id)).__hide = !out;
    }
    if (isDrawn) after.push(() => {
      const vb = vals.get(L.id), va = g ? vals.get(ghostId(L.id)) : null, num = parseInt(String(cur.id).slice(1), 10) || 1;
      if (va && vb.__hide) { va.__hide = true; return; }               // the layer itself is off here
      if (vb.__hide || !va) return;
      applyOne(Object.assign({}, S.way, { id: 'k' + num, at: (S.span[0] + S.span[1]) / 2, len: S.span[1] - S.span[0] }), b, vb, va, true, true);
    });
  }
  return after;
}
/* tell an instance about the values that need more than being read each frame (a choice, a text, what it must rebuild for) */
function settle(rec, v) {
  const inst = rec.inst; if (!inst) return;
  const seen = rec.seen || (rec.seen = {}), ch = [];
  for (const k in v) {
    if (k[0] === '_' || seen[k] === v[k]) continue;
    if (typeof v[k] === 'number' && !(inst.heavy && inst.heavy(k))) continue;
    seen[k] = v[k]; ch.push(k);
  }
  if (!ch.length) return;
  try { if (inst.settle) inst.settle(ch); else if (inst.change) ch.forEach((k) => inst.change(k, v[k])); } catch (e) { console.error(e); }
}
