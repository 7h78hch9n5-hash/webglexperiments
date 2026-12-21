/* Keyframes: a control's value along the timeline.

   comp.keys = { [layer or fx id]: { [key]: [ { b, v, e }, … ] } }   sorted by b (beats from the start)
     b  where the key sits, in beats
     v  its value (numbers glide, colours '#rrggbb' glide, anything else holds until the next key)
     e  how the value leaves this key for the next: 'smooth' (eases out and in), 'linear', 'hold' (jumps at the next key)
   A control with keys takes its value from them everywhere on the timeline: before the first key the first key's value,
   after the last the last's. What a layer has saved is then only the value it goes back to if its keys are removed. */

export const EASES = [['smooth', 'Smooth'], ['linear', 'Linear'], ['hold', 'Hold']];

const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const hexN = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const nHex = (a) => '#' + a.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');

export function shape(e, x) {
  if (e === 'hold') return 0;
  if (e === 'linear') return x;
  return x * x * (3 - 2 * x);
}

/* the value of a list of keys at beat b */
export function valueAt(list, b) {
  if (!list || !list.length) return undefined;
  if (b <= list[0].b) return list[0].v;
  const n = list.length;
  if (b >= list[n - 1].b) return list[n - 1].v;
  let i = 0;
  while (i < n - 2 && list[i + 1].b <= b) i++;
  const a = list[i], c = list[i + 1];
  const x = shape(a.e, (b - a.b) / Math.max(1e-9, c.b - a.b));
  if (typeof a.v === 'number' && typeof c.v === 'number') return a.v + (c.v - a.v) * x;
  if (isHex(a.v) && isHex(c.v)) { const p = hexN(a.v), q = hexN(c.v); return nHex(p.map((y, j) => y + (q[j] - y) * x)); }
  return x >= 1 ? c.v : a.v;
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
  else { key = { b, v, e: list.length ? (list[list.length - 1].e || 'smooth') : 'smooth' }; list.push(key); list.sort((p, q) => p.b - q.b); }
  return key;
}
export function removeKey(comp, id, k, key) {
  const l = keysOf(comp, id, k); if (!l) return;
  const i = l.indexOf(key); if (i >= 0) l.splice(i, 1);
  tidy(comp, id, k);
}
export function clearKeys(comp, id, k) {
  if (!comp.keys || !comp.keys[id]) return;
  if (k == null) delete comp.keys[id]; else { delete comp.keys[id][k]; tidy(comp, id); }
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
