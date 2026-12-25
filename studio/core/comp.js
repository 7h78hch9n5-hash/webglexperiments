/* The composition: what the studio is making. Plain JSON, so it saves, exports and undoes as a whole.

   comp  = { v, id, name, w, h, bg, tempo, layers: [layer, …] (bottom first), master: { fx: [fx, …] }, sel }
   layer = { id, kind, name, on, values: { … }, fx: [fx, …] }      values hold the kind's own keys and the shared
                                                                     _x _y _scale _rot _op _blend (see TRANSFORM)
   fx    = { id, kind, on, values: { … } }
   sel   = 'comp' or a layer id: what the inspector shows
   The timeline (phase 3): len (beats, the piece's length; lenSet once set by hand, else a sound file sets it), loop, snap
   (beats), markers [{ id, b, name }], keys (core/keys.js), and on a layer in / out (beats; out null = to the end).
   render = { range all|marks, from, to (marker ids), fps, quality }
   kloop (key loops) and ease (the ease new keys get): core/keys.js. trans (transitions at cuts): core/trans.js.
   A layer of kind 'adjust' (Effects layer) draws nothing: its effects work on what is under it. */

export const TRANSFORM = { _x: 50, _y: 50, _scale: 1, _rot: 0, _op: 1, _blend: 'normal' };
export const BLENDS = [['normal', 'Normal'], ['add', 'Add'], ['screen', 'Screen'], ['multiply', 'Multiply'], ['overlay', 'Overlay'],
  ['difference', 'Difference'], ['lighten', 'Lighten'], ['darken', 'Darken']];

const LIST = 'studio-comps', CUR = 'studio-current';
const uid = (p) => p + Math.random().toString(36).slice(2, 8);

export function newComp(name) {
  return { v: 1, id: uid('c'), name: name || 'Untitled', w: 1920, h: 1080, bg: '#000000', tempo: 120, len: 64, loop: true, markers: [], keys: {}, layers: [], master: { fx: [] }, sel: 'comp', n: 0 };
}

export function newLayer(comp, kind, name, values) {
  comp.n = (comp.n || 0) + 1;
  return { id: 'l' + comp.n, kind, name: name || kind, on: true, values: Object.assign({}, values || {}), fx: [] };
}

export function newFx(comp, kind, values) {
  comp.n = (comp.n || 0) + 1;
  return { id: 'f' + comp.n, kind, on: true, values: Object.assign({}, values || {}) };
}

export const findLayer = (comp, id) => comp.layers.find((l) => l.id === id) || null;
export function findFx(comp, id) {
  for (const o of [comp.master].concat(comp.layers)) { const f = o.fx.find((x) => x.id === id); if (f) return { fx: f, owner: o }; }
  return null;
}

/* ---------------------------------------------------------------- saving (this browser) -- */
export const store = {
  list() { try { return JSON.parse(localStorage.getItem(LIST) || '[]'); } catch (e) { return []; } },
  load(id) { try { return JSON.parse(localStorage.getItem('studio-comp:' + id) || 'null'); } catch (e) { return null; } },
  save(comp) {
    try {
      localStorage.setItem('studio-comp:' + comp.id, JSON.stringify(comp));
      const l = store.list().filter((x) => x.id !== comp.id);
      l.unshift({ id: comp.id, name: comp.name, at: Date.now() });
      localStorage.setItem(LIST, JSON.stringify(l));
      localStorage.setItem(CUR, comp.id);
    } catch (e) { console.warn('The composition could not be saved here', e); }
  },
  remove(id) {
    try { localStorage.removeItem('studio-comp:' + id); localStorage.setItem(LIST, JSON.stringify(store.list().filter((x) => x.id !== id))); } catch (e) {}
  },
  current() { try { return localStorage.getItem(CUR); } catch (e) { return null; } },
};

export function exportJSON(comp) {
  return JSON.stringify({ format: 'confluence-studio', comp }, null, 1);
}
export function importJSON(text) {
  const o = JSON.parse(text);
  const c = o && o.format === 'confluence-studio' ? o.comp : o;
  if (!c || !Array.isArray(c.layers)) throw new Error('This file is not a studio composition.');
  c.id = uid('c');
  return c;
}
