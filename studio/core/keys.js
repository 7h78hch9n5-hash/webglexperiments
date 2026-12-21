/* Keyframes: a control's value along the timeline.

   comp.keys = { [layer or fx id]: { [key]: [ { b, v, e, bz? }, … ] } }   sorted by b (beats from the start)
     b  where the key sits, in beats
     v  its value (numbers glide, colours '#rrggbb' glide, anything else holds until the next key)
     e  how the value leaves this key for the next (its ease, EASES): 'smooth', 'linear', 'in', 'out', 'in2', 'out2', 'back',
        'anticip', 'bounce', 'elastic', 'hold' (jumps at the next key) or 'curve' (its own curve: bz = [x1, y1, x2, y2], the two
        handles of a cubic Bezier from (0, 0) to (1, 1), as CSS's cubic-bezier)
   comp.kloop = { [id]: { [key]: { m: 'loop' | 'pingpong', n } } }   after its last key a control goes round again: over its
     last n keys (0 or fewer than 2 = all of them), from the first of those to the last and back to the first (loop), or there
     and back (pingpong). Exact: the value at any beat is worked out from the keys alone, so scrubbing and renders agree.
   A control with keys takes its value from them everywhere on the timeline: before the first key the first key's value,
   after the last the last's (unless it loops). What a layer has saved is then only the value it goes back to if its keys
   are removed. comp.ease = the ease a new key gets (else the one before it's). */

/* [id, name, bezier handles or null] */
export const EASES = [
  ['smooth', 'Smooth', [1 / 3, 0, 2 / 3, 1]], ['linear', 'Linear', [1 / 3, 1 / 3, 2 / 3, 2 / 3]],
  ['in', 'Ease in', [0.42, 0, 1, 1]], ['out', 'Ease out', [0, 0, 0.58, 1]],
  ['in2', 'Strong in', [0.7, 0, 0.84, 0]], ['out2', 'Strong out', [0.16, 1, 0.3, 1]],
  ['back', 'Overshoot', [0.34, 1.56, 0.64, 1]], ['anticip', 'Wind up', [0.36, 0, 0.66, -0.56]],
  ['bounce', 'Bounce', null], ['elastic', 'Elastic', null], ['hold', 'Hold', null],
];
export const EASE_NAME = Object.fromEntries(EASES.map((e) => [e[0], e[1]]).concat([['curve', 'Own curve']]));
export const bzOf = (key) => key.e === 'curve' && Array.isArray(key.bz) ? key.bz : ((EASES.find((x) => x[0] === (key.e || 'smooth')) || [])[2] || null);

/* a cubic Bezier from (0,0) to (1,1) with handles (x1, y1), (x2, y2): y at x */
export function bezier(bz, x) {
  const [x1, y1, x2, y2] = bz;
  const X1 = Math.max(0, Math.min(1, x1)), X2 = Math.max(0, Math.min(1, x2));
  const bx = (t) => 3 * (1 - t) * (1 - t) * t * X1 + 3 * (1 - t) * t * t * X2 + t * t * t;
  const dx = (t) => 3 * (1 - t) * (1 - t) * X1 + 6 * (1 - t) * t * (X2 - X1) + 3 * t * t * (1 - X2);
  let t = x;
  for (let i = 0; i < 8; i++) { const d = dx(t); if (Math.abs(d) < 1e-6) break; const e = bx(t) - x; if (Math.abs(e) < 1e-7) break; t = Math.max(0, Math.min(1, t - e / d)); }
  if (Math.abs(bx(t) - x) > 1e-4) { let a = 0, b = 1; t = x; for (let i = 0; i < 40; i++) { if (bx(t) < x) a = t; else b = t; t = (a + b) / 2; } }
  return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
}
function bounceOut(x) {
  const n = 7.5625, d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
  return n * (x -= 2.625 / d) * x + 0.984375;
}

const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const hexN = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const nHex = (a) => '#' + a.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');

/* how far along (0..1, may overshoot) a key's ease is at x (0..1 of the way to the next key) */
export function easeAt(key, x) {
  const e = typeof key === 'string' ? key : key.e;
  if (e === 'hold') return x >= 1 ? 1 : 0;
  if (e === 'linear') return x;
  if (e === 'bounce') return bounceOut(x);
  if (e === 'elastic') return x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * (2 * Math.PI / 3)) + 1;
  if (!e || e === 'smooth') return x * x * (3 - 2 * x);
  const bz = typeof key === 'string' ? (EASES.find((y) => y[0] === e) || [])[2] : bzOf(key);
  return bz ? bezier(bz, x) : x * x * (3 - 2 * x);
}
export const shape = (e, x) => easeAt(e, x);

/* where a looping control's keys are at beat b (b itself when it doesn't loop or hasn't reached its last key) */
export function loopBeat(list, b, lp) {
  if (!lp || !lp.m || lp.m === 'off' || !list || list.length < 2) return b;
  const n = list.length, last = list[n - 1];
  if (b <= last.b) return b;
  const first = lp.n >= 2 && lp.n < n ? list[n - lp.n] : list[0], span = last.b - first.b;
  if (!(span > 1e-6)) return b;
  const d = b - first.b, c = Math.floor(d / span + 1e-9);
  let f = d - c * span;
  if (lp.m === 'pingpong' && c % 2 === 1) f = span - f;
  return first.b + f;
}
export const loopOf = (comp, id, k) => (comp.kloop && comp.kloop[id] && comp.kloop[id][k]) || null;
export function setLoop(comp, id, k, lp) {
  comp.kloop = comp.kloop || {};
  if (!lp || !lp.m || lp.m === 'off') { if (comp.kloop[id]) { delete comp.kloop[id][k]; if (!Object.keys(comp.kloop[id]).length) delete comp.kloop[id]; } return; }
  (comp.kloop[id] = comp.kloop[id] || {})[k] = { m: lp.m, n: Math.max(0, Math.round(lp.n || 0)) };
}

/* the value of a list of keys at beat b */
export function valueAt(list, b, lp) {
  if (!list || !list.length) return undefined;
  if (lp) b = loopBeat(list, b, lp);
  if (b <= list[0].b) return list[0].v;
  const n = list.length;
  if (b >= list[n - 1].b) return list[n - 1].v;
  let i = 0;
  while (i < n - 2 && list[i + 1].b <= b) i++;
  const a = list[i], c = list[i + 1];
  const x = easeAt(a, (b - a.b) / Math.max(1e-9, c.b - a.b));
  if (typeof a.v === 'number' && typeof c.v === 'number') return a.v + (c.v - a.v) * x;
  if (isHex(a.v) && isHex(c.v)) { const p = hexN(a.v), q = hexN(c.v); return nHex(p.map((y, j) => y + (q[j] - y) * x)); }
  return a.v;                                   // a choice holds until the next key
}

export const keysOf = (comp, id, k) => (comp.keys && comp.keys[id] && comp.keys[id][k]) || null;
export const hasKeys = (comp, id, k) => { const l = keysOf(comp, id, k); return !!(l && l.length); };

/* put a key at b (replacing one within `near` beats of it); returns the key */
export function setKey(comp, id, k, b, v, near = 1 / 32) {
  comp.keys = comp.keys || {};
  const o = comp.keys[id] || (comp.keys[id] = {});
  const list = o[k] || (o[k] = []);
  let key = list.find((x) => Math.abs(x.b - b) <= near);
  if (key) key.v = v;
  else {
    const prev = list.filter((x) => x.b < b).pop() || list[0];
    key = { b, v, e: comp.ease || (prev && prev.e) || 'smooth' };
    if (key.e === 'curve') key.bz = (prev && prev.bz ? prev.bz : [1 / 3, 0, 2 / 3, 1]).slice();
    list.push(key); list.sort((p, q) => p.b - q.b);
  }
  return key;
}
export function removeKey(comp, id, k, key) {
  const l = keysOf(comp, id, k); if (!l) return;
  const i = l.indexOf(key); if (i >= 0) l.splice(i, 1);
  tidy(comp, id, k);
}
export function clearKeys(comp, id, k) {
  if (!comp.keys || !comp.keys[id]) return;
  if (k == null) { delete comp.keys[id]; if (comp.kloop) delete comp.kloop[id]; } else { delete comp.keys[id][k]; setLoop(comp, id, k, null); tidy(comp, id); }
}
export function tidy(comp, id, k) {
  const o = comp.keys && comp.keys[id]; if (!o) return;
  if (k != null && o[k]) { if (!o[k].length) delete o[k]; else o[k].sort((p, q) => p.b - q.b); }
  if (!Object.keys(o).length) delete comp.keys[id];
}
/* every keyed control of a layer and its effects: [{ id, k, list }] */
export function keyedOf(comp, layer) {
  const out = [], ks = comp.keys || {};
  const add = (id) => { const o = ks[id]; if (o) for (const k in o) if (o[k] && o[k].length) out.push({ id, k, list: o[k] }); };
  add(layer.id); (layer.fx || []).forEach((f) => add(f.id));
  return out;
}
