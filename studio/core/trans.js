/* Transitions: the way one layer hands over to another at a cut on the timeline.

   comp.trans = [ { id, at, len, kind, a, b, rate, dir } ]
     at    the cut, in beats: where the outgoing layer's clip ends and the incoming one's starts (moving a transition moves both)
     len   how long the hand-over lasts, in beats, centred on the cut
     a, b  the outgoing and the incoming layer's ids (a may be null: the incoming layer comes in over whatever is under it)
     kind  one of KINDS; rate = beats a strobe or glitch step lasts; dir = left | right | up | down (wipe, push)
   While it runs both layers draw, whatever their clips say; outside it the clips decide as before. Everything is worked out
   from the clock's beat alone (strobe and glitch steps are numbered from the transition's start and hashed), so scrubbing,
   looping and renders always show the same moment the same way. */

export const KINDS = [
  ['strobe', 'Strobe cut', 'Flips between the two layers, faster than the eye, then lands on the new one.'],
  ['glitch', 'Glitch', 'Torn, shifted bands and split colour; the new layer wins more of the steps as it goes.'],
  ['fade', 'Crossfade', 'One melts into the other.'],
  ['blocks', 'Blocks', 'The new layer arrives a block at a time.'],
  ['wipe', 'Wipe', 'A soft edge sweeps the new layer in.'],
  ['flash', 'Flash', 'A white flash hides the cut.'],
  ['zoom', 'Zoom', 'The new layer punches in from close up, the old one pushes away.'],
  ['push', 'Push', 'The new layer slides in and pushes the old one out.'],
];
export const KIND_NAME = Object.fromEntries(KINDS.map((k) => [k[0], k[1]]));
export const SHADER_KIND = { glitch: 1, blocks: 2, wipe: 3 };
export const DIRS = [['left', 'From the left'], ['right', 'From the right'], ['up', 'From below'], ['down', 'From above']];

const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const smooth = (x) => x * x * (3 - 2 * x);
export const spanOf = (t) => [t.at - t.len / 2, t.at + t.len / 2];
const idNum = (t) => parseInt(String(t.id).replace(/\D/g, ''), 10) || 1;

/* the transition into layer id (its b), or out of it (its a) */
export const intoOf = (comp, id) => (comp.trans || []).find((t) => t.b === id) || null;
export const outOf = (comp, id) => (comp.trans || []).filter((t) => t.a === id);

/* which layer hands over to `L` at its start: the one whose clip ends nearest L's start (within a beat), else null */
export function outgoingFor(comp, L) {
  const at = L.in || 0; let best = null, d = 1.001;
  for (const o of comp.layers) {
    if (o === L || o.out == null || (comp.trans || []).some((t) => t.a === o.id && t.b !== L.id)) continue;
    const e = Math.abs(o.out - at); if (e < d) { d = e; best = o; }
  }
  return best;
}

/* once a frame: the live values of the layers in a transition (vals: id → live values; layer order from comp.layers) */
export function applyTrans(comp, beats, vals) {
  const order = new Map(comp.layers.map((l, i) => [l.id, i]));
  for (const t of comp.trans || []) {
    const vb = vals.get(t.b), va = t.a ? vals.get(t.a) : null;
    if (vb) applyOne(t, beats, vb, va, !va || (order.get(t.b) ?? 0) > (order.get(t.a) ?? 0), false);
  }
}
/* one transition on two sets of live values. bTop: the incoming one is drawn over the outgoing. same: they are two looks of one
   layer (core/looks.js), which cross over within the layer's own place in the stack: fade, wipe and blocks then mix the picture
   without either look and with it (__mix), so a see-through layer hands over cleanly too */
export function applyOne(t, beats, vb, va, bTop, same) {
  const [s, e] = spanOf(t);
  if (!(t.len > 0) || beats < s || beats >= e) return;
  const p = (beats - s) / t.len, ep = smooth(p), rate = Math.max(1 / 64, t.rate || 0.25);
  const step = Math.floor((beats - s) / rate + 1e-6), seed = idNum(t) * 101;
  vb.__hide = false; if (va) va.__hide = false;
  const way = ['left', 'right', 'up', 'down'].indexOf(t.dir || 'left');
  const tr = (v, k, q, d) => { if (v) v.__tr = [SHADER_KIND[k] || 0, q, step + seed, d || 0]; };
  if (same && (t.kind === 'fade' || t.kind === 'wipe' || t.kind === 'blocks')) { vb.__mix = [{ fade: 1, blocks: 2, wipe: 3 }[t.kind], t.kind === 'blocks' ? p : ep, seed, way]; return; }
  switch (t.kind) {
    case 'strobe': {
      // alternate, the new layer on odd steps; the last step always the new one
      const last = Math.floor((t.len - 1e-6) / rate), showB = step % 2 === 1 || step >= last;
      if (va) { if (showB) va.__hide = true; else vb.__hide = true; }
      else if (!showB) vb.__hide = true;
      break;
    }
    case 'glitch': {
      const amt = Math.sin(Math.PI * p), showB = hash(step, seed) < p;
      if (va) { if (showB) va.__hide = true; else vb.__hide = true; } else if (!showB) vb._op *= 0.25 + 0.75 * p;
      tr(vb, 'glitch', amt); tr(va, 'glitch', amt);
      break;
    }
    case 'blocks': tr(vb, 'blocks', p); break;
    case 'wipe': tr(vb, 'wipe', ep, way); break;
    case 'flash': {
      if (bTop) vb._op *= p < 0.5 ? 0 : 1; else if (va) va._op *= p < 0.5 ? 1 : 0;
      if (p >= 0.5 && va && bTop) va.__hide = true;
      if (p < 0.5 && va && !bTop) vb.__hide = true;
      vb.__flash = Math.pow(1 - Math.abs(2 * p - 1), 2.2);
      break;
    }
    case 'zoom': {
      vb._scale *= 1 + 0.5 * (1 - ep) * (1 - ep);
      if (va) va._scale *= 1 + 0.25 * ep;
      if (bTop) vb._op *= Math.min(1, p * 2.5); else if (va) va._op *= Math.min(1, (1 - p) * 2.5);
      if (same && va) va._op *= Math.min(1, (1 - p) * 2.5);                 // (it is gone by the end, also behind a see-through look)
      break;
    }
    case 'push': {
      const d = t.dir || 'left', ax = d === 'left' || d === 'right' ? '_x' : '_y', sg = d === 'left' || d === 'down' ? -1 : 1;
      vb[ax] += sg * (1 - ep) * 100; if (va) va[ax] -= sg * ep * 100;
      break;
    }
    default: {                                      // fade
      if (bTop) vb._op *= ep; else if (va) va._op *= 1 - ep;
    }
  }
}
