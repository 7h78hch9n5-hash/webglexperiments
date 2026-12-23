/* Live: scenes launched by hand, a key or a MIDI note, instead of the timeline.

   comp.scenes = [ { id, name, note: { n, ch } | none, lands: none (as comp.lands) | 'now' | 'beat' | 'bar' | 'bars4',
     way:  how its layers come in, as a look's way (core/looks.js): { kind, len, e, bz, sw, rate, dir },
     next: { do: 'stay' | 'next' | 'random' | 'back', after (bars) },
     cells: { [layer id]: { off, name, src, edited, values, fx: { [fx id]: { on, values } }, play: { [fx id]: { m, p } } } } } ]
   A cell is a look plus whether the layer shows and which pattern its effects play. A layer without a cell stays as it is.

   While Live is on, each layer runs along a track: the looks launched so far and the ones about to land, each at its beat. The
   looks engine (core/looks.js) plays a track exactly as it plays looks on the timeline, so every way in works the same. The blocks
   hold the cells' own values, so a change in the inspector goes into the scene that is playing. Clips, keyframes and
   transitions of the timeline rest; LFOs, reactions and sound go on.
   Record: the tracks of the recorded stretch are written into the layers' looks and their effects' patterns. */
import { hasLooks, lookAt, lookValues, lookFx } from './looks.js';
import { placeAt, joinPlaces, ensurePlay } from './play.js';

const clone = (o) => JSON.parse(JSON.stringify(o)), J = JSON.stringify, EPS = 1e-6;
export const LANDS = [['now', 'At once'], ['beat', 'Next beat'], ['bar', 'Next bar'], ['bars4', 'Every 4 bars']];
export const NEXTS = [['stay', 'Stays'], ['next', 'Next scene'], ['random', 'A random scene'], ['back', 'Back to the one before']];
const UNIT = { now: 0, beat: 1, bar: 4, bars4: 16 };

export function createLive({ clock, engine, comp }) {
  const V = { on: false, scene: null, pend: null, since: 0, rec: null, onland: null, onrec: null };
  const tracks = new Map(), plays = new Map();            // layer id → blocks; effect id → [{ b, m, p }]
  let count = 1e6, last = 0, back = null, rnd = 1;
  const C = () => comp(), sceneOf = (id) => (C().scenes || []).find((s) => s.id === id) || null;
  V.sceneOf = sceneOf;

  /* ---- what a layer is now, on the timeline */
  const outside = (L, b) => (L.in > 0 && b < L.in) || (L.out != null && b >= L.out);
  function resting(L) {
    const b = clock.beats, bl = hasLooks(L) ? L.looks[lookAt(L, b)] : null, off = !L.on || outside(L, b) || !!(bl && bl.off);
    return { id: 'k' + ++count, b: -1, name: bl ? bl.name : L.name, src: bl && bl.src, off, of: bl || null, values: bl ? bl.values : L.values,
      fx: bl ? (bl.fx = bl.fx || {}) : Object.fromEntries(L.fx.map((f) => [f.id, f])) };     // (the layer's own objects: a change here is a change there)
  }
  function restingPlay(fx) {
    const p = fx.play; if (!p) return { b: 0, m: 'always', p: null };
    if (p.m !== 'steps') return { b: 0, m: p.m, p: p.pats ? p.pats[0].id : null };
    const q = p.place[placeAt(p, clock.beats)]; return q.p === '*' ? { b: 0, m: 'always', p: p.pats[0].id } : q.p === '!' ? { b: 0, m: 'hits', p: p.pats[0].id } : { b: q.b, m: 'steps', p: q.p };
  }
  const track = (L) => { let t = tracks.get(L.id); if (!t) tracks.set(L.id, t = [resting(L)]); return t; };
  const playList = (fx) => { let t = plays.get(fx.id); if (!t) plays.set(fx.id, t = [restingPlay(fx)]); return t; };
  const at = (list, b) => { let i = 0; while (i < list.length - 1 && list[i + 1].b <= b + 1e-9) i++; return list[i]; };

  V.start = () => { tracks.clear(); plays.clear(); V.on = true; V.scene = V.pend = null; back = null; V.since = last = clock.beats; engine.allOn = true; C().layers.forEach((L) => { track(L); L.fx.forEach(playList); }); };
  V.stop = () => { if (V.rec) V.record(false); V.on = false; engine.allOn = false; tracks.clear(); plays.clear(); V.scene = V.pend = null; };
  /* the composition as Live plays it, for the looks engine */
  V.view = (L) => { const o = Object.create(L); o.looks = track(L); o.in = 0; o.out = null; return o; };
  V.comp = (c) => ({ layers: c.layers.map(V.view), len: 1e9 });
  V.now = (L) => at(track(L), clock.beats);
  V.coming = (L) => { const t = track(L), x = t[t.length - 1]; return x.b > clock.beats + EPS ? x : null; };
  V.playNow = (fx) => at(playList(fx), clock.beats);

  /* ---- scenes */
  /* a layer as it is now, as a cell */
  V.capture = (L) => {
    const bl = V.on ? V.now(L) : resting(L), play = {}; let name = bl.name, src = bl.src;
    L.fx.forEach((f) => { const q = V.on ? V.playNow(f) : restingPlay(f); play[f.id] = { m: q.m, p: q.p }; });
    return { off: !!bl.off, name, src, values: clone(lookValues(L, bl)), fx: Object.fromEntries(L.fx.map((f) => { const x = lookFx(L, bl, f); return [f.id, { on: x.on, values: clone(x.values) }]; })), play };
  };
  V.addScene = (i) => {
    const c = C(); c.scenes = c.scenes || []; c.n = (c.n || 0) + 1;
    const s = { id: 's' + c.n, name: 'Scene ' + (c.scenes.length + 1), way: { kind: 'cut', len: 1, e: 'smooth', sw: 0.5, rate: 0.125, dir: 'left' }, next: { do: 'stay', after: 8 }, cells: {} };
    c.layers.forEach((L) => { s.cells[L.id] = V.capture(L); });
    c.scenes.splice(i == null ? c.scenes.length : i, 0, s);
    if (V.on) V.adopt(s);
    return s;
  };
  /* the scene now is what is playing: its cells take the place of the blocks that play, nothing changes on screen */
  V.adopt = (s) => {
    C().layers.forEach((L) => { const cell = s.cells[L.id], t = track(L), i = t.indexOf(V.now(L)); if (cell) { t.splice(i + 1); t[i] = Object.assign({}, t[i], block(cell, t[i].b), { id: t[i].id, way: t[i].way }); L.fx.forEach((f) => { V.playNow(f).of = (cell.play || {})[f.id]; }); } });
    V.scene = s.id; V.pend = null; V.since = clock.beats;
  };
  const block = (cell, b, way) => ({ id: 'k' + ++count, b, name: cell.name, src: cell.src, edited: cell.edited, off: cell.off, values: cell.values, fx: (cell.fx = cell.fx || {}), of: cell, cell: true, way });
  const landing = (lands) => {
    const u = clock.playing ? UNIT[lands] : 0, b = clock.beats; if (!u) return b;
    const f = Math.floor(b / u + EPS) * u; return b - f < 0.12 ? f : f + u;       // a hair late still counts as on it
  };
  /* a scene, or one of its cells (only: a layer id), lands. o.at: at that beat (what comes after a scene) */
  V.launch = (id, o = {}) => {
    const s = sceneOf(id), c = C(); if (!s || !V.on) return;
    const B = o.at != null ? o.at : landing(o.lands || s.lands || c.lands || 'bar'), way = Object.assign({ kind: 'cut' }, s.way, { pos: 'after', free: true });
    for (const L of c.layers) {
      if (o.only && o.only !== L.id) continue;
      const cell = s.cells[L.id], t = track(L);
      // whatever was about to land gives way, and so does what has only just landed on the same beat
      while (t.length > 1 && (t[t.length - 1].b > clock.beats + EPS || t[t.length - 1].b >= B - EPS)) t.pop();
      if (!cell) continue;
      const cur = t[t.length - 1];
      if (cur.of !== cell) {
        // the same in both scenes: it plays on untouched, and changes go to the new scene from now on
        const same = !!cur.off === !!cell.off && (cell.off || (J(lookValues(L, cur)) === J(lookValues(L, cell)) && L.fx.every((f) => J(pick(lookFx(L, cur, f))) === J(pick(lookFx(L, cell, f))))));
        t.push(same ? Object.assign(block(cell, B), { id: cur.id }) : block(cell, B, way));
      }
      if (!V.rec && t.length > 5) t.splice(0, Math.max(0, t.indexOf(V.now(L)) - 1));
      L.fx.forEach((f) => { const l = playList(f), q = (cell.play || {})[f.id]; while (l.length > 1 && (l[l.length - 1].b > clock.beats + EPS || l[l.length - 1].b >= B - EPS)) l.pop(); if (q) l.push({ b: B, m: q.m, p: q.p, of: q }); if (!V.rec && l.length > 5) l.splice(0, l.length - 3); });
    }
    if (!o.only) { V.pend = { id, at: B, auto: !!o.auto }; if (B <= clock.beats + EPS) land(); }
  };
  const pick = (x) => [x.on, x.values];
  function land() {
    const p = V.pend; V.pend = null; if (V.scene && V.scene !== p.id) back = V.scene;
    V.scene = p.id; V.since = p.at; if (V.onland) V.onland(p.id);
    follow();
  }
  /* what comes after the scene: put on its way as soon as the scene is there, so its pictures can be made ready */
  function follow() {
    const l = C().scenes || [], s = sceneOf(V.scene), n = s && s.next; if (!n || !n.do || n.do === 'stay' || V.pend || !clock.playing) return;
    const i = l.indexOf(s); let to = null;
    if (n.do === 'next') to = l[(i + 1) % l.length];
    else if (n.do === 'back') to = sceneOf(back);
    else { const o = l.filter((x) => x !== s); rnd = (rnd * 16807 + Math.round(V.since * 4) + 11) % 2147483647; to = o[rnd % o.length]; }
    if (to && to !== s) V.launch(to.id, { at: Math.max(V.since + Math.max(0.25, n.after || 8) * 4, clock.beats), auto: true });
  }
  /* what comes after was changed: planned again */
  V.replan = () => { if (V.pend && V.pend.auto) { const b = clock.beats; for (const m of [tracks, plays]) for (const t of m.values()) while (t.length > 1 && t[t.length - 1].b > b + EPS) t.pop(); V.pend = null; } };
  /* once a frame, before the live values are worked out */
  V.frame = () => {
    if (!V.on) return;
    if (clock.jumped) {
      if (V.rec) { V.rec.end = last; V.record(false); }
      // from the top (or wherever the clock went): what plays goes on from there
      const b = clock.beats;
      for (const t of tracks.values()) { const x = at(t, last); delete x.way; x.b = -1; t.splice(0, t.length, x); }
      for (const t of plays.values()) { const x = at(t, last); x.b = 0; t.splice(0, t.length, x); }
      V.pend = null; V.since = b;
    }
    last = clock.beats;
    if (V.pend && clock.beats >= V.pend.at - EPS) land(); else if (V.scene && !V.pend) follow();
  };
  /* show or hide a layer in what plays now */
  V.setOff = (L, off) => { const bl = V.now(L); bl.off = off; delete bl.way; if (bl.cell) bl.of.off = off; else L.on = !off; };
  /* how an effect plays in the scene that is on */
  V.setPlay = (fx, o) => { const q = V.playNow(fx); Object.assign(q, o); if (q.of) Object.assign(q.of, { m: q.m, p: q.p }); else if (o.m) ensurePlay(fx).m = o.m; };
  /* every cell of a layer (an effect added by a saved look is off in the others) */
  V.cellsOf = (L) => (C().scenes || []).map((s) => s.cells[L.id]).filter(Boolean);
  /* after an undo: the blocks that play hold on to the scenes' cells as they are now */
  V.relink = () => {
    if (!V.on) return; const s = sceneOf(V.scene);
    for (const id of [...tracks.keys()]) if (!C().layers.some((l) => l.id === id)) tracks.delete(id);
    C().layers.forEach((L) => { const t = track(L), x = V.now(L), cell = s && s.cells[L.id]; const n = cell ? block(cell, x.b) : resting(L); n.id = x.id; n.b = x.b; t.splice(0, t.length, n); L.fx.forEach((f) => plays.set(f.id, [cell && cell.play && cell.play[f.id] ? { b: 0, m: cell.play[f.id].m, p: cell.play[f.id].p, of: cell.play[f.id] } : restingPlay(f)])); });
    V.pend = null; if (!s) V.scene = null;
  };

  /* ---- recording */
  V.record = (on) => {
    if (on) { if (V.rec) return; V.rec = { b: clock.beats }; return; }
    const r = V.rec; if (!r) return; V.rec = null;
    const b0 = Math.round(r.b * 4) / 4, b1 = Math.round((r.end == null ? clock.beats : r.end) * 4) / 4; if (b1 - b0 < 0.25) return;
    const c = C(); if (b1 > (c.len || 64)) { c.len = Math.ceil(b1 / 4) * 4; c.lenSet = true; }
    c.layers.forEach((L) => { const wide = (L.in || 0) <= 0 && L.out == null && L.on; writeLooks(c, L, b0, b1, wide); L.fx.forEach((f) => writePlay(f, b0, b1)); });
    if (V.onrec) V.onrec(b0, b1);
  };
  const cut = (t, b0, b1) => { const i = t.indexOf(at(t, b0)); return t.slice(i).filter((x, j) => !j || x.b < b1 - EPS); };
  function writeLooks(c, L, b0, b1, wide) {
    const nid = () => { c.n = (c.n || 0) + 1; return 'k' + c.n; }, blocks = cut(track(L), b0, b1), had = hasLooks(L), a = L.in || 0, z = L.out == null ? Infinity : L.out;
    const state = (x) => ({ name: x.name, src: x.src, edited: x.edited, off: !!x.off, values: clone(lookValues(L, x)), fx: Object.fromEntries(L.fx.map((f) => { const y = lookFx(L, x, f); return [f.id, { on: y.on, values: clone(y.values) }]; })) });
    const own = { name: 'Start', values: L.values }, was = (b) => { const s = state(had ? L.looks[lookAt(L, b)] : own); if (!L.on || b < a || b >= z) s.off = true; return s; };
    const key = (s) => (s.off ? 'off' : J([s.values, s.fx])), put = (list, b, s, way) => { list.push(Object.assign(s, { id: nid(), b, way: way || { kind: 'cut', len: 2, pos: 'across', e: 'smooth', sw: 0.5, rate: 0.25, dir: 'left' } })); };
    const list = [], marks = (from, to) => [a, z].concat(had ? L.looks.map((x) => x.b) : []).filter((b) => b > from + EPS && b < to - EPS && b < Infinity).sort((x, y) => x - y);
    const old = (b) => { const x = had && L.looks.find((q) => Math.abs(q.b - b) < EPS); return x && x.way ? clone(x.way) : null; };
    if (b0 > EPS) { put(list, 0, was(0)); marks(0, b0).forEach((b) => put(list, b, was(b), old(b))); }
    blocks.forEach((x, i) => { const w = i && x.way && x.way.kind !== 'cut' ? Object.assign(clone(x.way), { pos: 'after' }) : null; if (w) delete w.free; put(list, i ? Math.max(b0, x.b) : b0, state(x), w); });
    // after the recording: what was there goes on; a layer that never had looks stays the way the recording left it
    if (b1 < (c.len || 64) - EPS && (had || !wide)) { put(list, b1, was(b1)); marks(b1, Infinity).forEach((b) => put(list, b, was(b), old(b))); }
    for (let i = list.length - 1; i > 0; i--) if (key(list[i]) === key(list[i - 1])) list.splice(i, 1);
    if (list.length === 1 && !had && !list[0].off && key(list[0]) === key(state(own))) return;     // nothing happened to it
    list[0].b = 0; delete list[0].way; L.looks = list; delete L.in; L.out = null; L.on = true;
  }
  function writePlay(fx, b0, b1) {
    const l = cut(playList(fx), b0, b1), code = (q) => (q.m === 'always' ? '*' : q.m === 'hits' ? '!' : q.p), now = fx.play || { m: 'always' };
    if (!fx.play && l.every((q) => q.m === 'always')) return;
    if (now.m !== 'steps' && l.every((q) => q.m === now.m)) return;
    const p = ensurePlay(fx), was = (b) => (now.m === 'always' ? '*' : p.m === 'hits' ? '!' : p.place[placeAt(p, b)].p), end = was(b1), before = p.m === 'steps' ? p.place.filter((q) => q.b < b0 - EPS) : b0 > 0 ? [{ b: 0, p: was(0) }] : [];
    const after = p.m === 'steps' ? p.place.filter((q) => q.b > b1 + EPS) : [];
    p.place = before.concat(l.map((q, i) => ({ b: i ? Math.max(b0, Math.floor(q.b / 4 + EPS) * 4) : b0, p: code(q) })), b1 < (C().len || 64) ? [{ b: b1, p: end }] : [], after);
    p.m = 'steps'; joinPlaces(p);
  }
  return V;
}
