/* Words: the gallery's Word Field as a layer. The engine is the kit's (kit/words.js, copied to studio/lib/words.js by npm run kit), the
   same one Word Field and the gallery's Type layer run; edit the looks there.
   [studio]: every page is worked out from the beat (engine.at), so any moment always looks the same; it is laid out at 1080 high and
   drawn at the picture's size; Ground can be see-through; Variation deals everything differently. */
import '../lib/words.js';
import { uploadCanvas } from '../core/gl.js';

const W = window.Confluence.words, only = W.only;
const PRESETS = [
  { name: 'Word field', values: {} },
  { name: 'Red notes', values: Object.assign(only('scatter', 'fill'), { sc_dens: .45, sc_hl: .4, sc_fade: .05, fl_fade: .1, c0: '#000000', c1: '#ffffff', c2: '#ff2a12', c3: '#ff5a1e', c4: '#9a9a9a', every: '0.5' }) },
  { name: 'Highlighter', values: Object.assign(only('highlight'), { hi_hl: .3, c0: '#ffffff', c1: '#111111', c2: '#f6e21a', c3: '#ff2a12', c4: '#1d2cf2', size: 22, inv: 0 }) },
  { name: 'Big lines', values: Object.assign(only('big', 'caps'), { c0: '#000000', c1: '#ffffff', c2: '#1d2cf2', c3: '#ff6a00', c4: '#ffffff', every: '2', appear: 'type' }) },
  { name: 'Broken words', values: Object.assign(only('scatter', 'highlight'), { brk_words: .6, brk_letters: .3, hi_fade: .4, c0: '#000000', c1: '#ffffff', c2: '#1d2cf2', c3: '#ffffff', c4: '#8a8a8a', font: 'mono' }) },
  { name: 'Blue mosaic', values: Object.assign(only('fill'), { fl_cols: 9, fl_words: .8, fl_fade: .6, c0: '#000000', c1: '#ffffff', c2: '#1d2cf2', c3: '#e0241a', c4: '#c8c8c8', churn: .4 }) },
  { name: 'Moving columns', values: Object.assign(only('scatter'), { sc_speed: 40, sc_dir: 'opp', sc_var: .6, sc_net: .45, sc_netshape: 'curve', sc_netdash: 'dot', every: '4', sc_dens: .6, c0: '#000000', c1: '#ffffff', c2: '#ff2a12', c3: '#ff5a1e', c4: '#9a9a9a' }) },
  { name: 'Drifting lines', values: Object.assign(only('big'), { bg_speed: 120, bg_dir: 'opp', bg_var: .5, every: '4', c0: '#1d2cf2', c1: '#ffffff', c2: '#000000', c3: '#ff2a12', c4: '#c9c9c9' }) },
  { name: 'Live capitals', values: Object.assign(only('caps'), { cp_live: .12, cp_mjump: .35, cp_step: '0.5', every: '0', appear: 'cut', c0: '#000000', c1: '#ffffff', c2: '#ff2a12', c3: '#ff6a00', c4: '#9a9a9a' }) },
  { name: 'All palettes', values: { palmode: 'pick', every: '0.5', irreg: .4 } },
];
// what only moves (no new page when it changes)
const LIVE = /^(_|rs_|sc_speed|sc_dir|sc_var|bg_speed|bg_dir|bg_var|(sc|bg|cp)_net|outl|ol_w|tspeed|ground|seed)/;

/* the kit's tabs with the studio's words and the controls a layer needs on top */
function tabsFor(H) {
  const tabs = W.tabs(H).filter((t) => t.groups.length), rows = {};
  const note = tabs.find((t) => t.id === 'words').groups.find((g) => g.name === 'Reacts to sound').rows.find((r) => r.type === 'note');
  note.text = 'The page moves with the sound in Signals: a file or the live input. With no sound, nothing here does anything (and highlights from sound stay hidden).';
  tabs.forEach((t) => t.groups.forEach((g) => g.rows.forEach((r) => { if (r.k) rows[r.k] = r; if (r.tip) r.tip = r.tip.replace(/screen pixels/gi, (s) => (s[0] === 'S' ? 'Pixels at 1080 high' : 'pixels at 1080 high')); })));
  rows.every.options = rows.every.options.map((o) => (o[0] === '0' ? ['0', 'Never'] : o));
  rows.every.tip = 'On the tempo. A reaction can bring a new look too (New look, Deal again). Never: only those.';
  const by = (id) => tabs.find((t) => t.id === id).groups[0].rows;
  by('looks').find((r) => r.type === 'note').text = 'Which looks play. With every look off the page is empty.';
  by('timing').push({ k: 'seed', label: 'Variation', min: 1, max: 99, step: 1, value: 1, format: (v) => String(Math.round(v)), lfo: false, tip: 'Another number deals every page differently. The same number always gives the same pages.' });
  by('colour').push({ k: 'ground', type: 'chips', label: 'Ground', options: [['own', 'Its colour'], ['clear', 'See-through']], value: 'own', seg: true, tip: 'See-through: only the words and blocks, over what lies under this layer.' });
  return tabs;
}

export default {
  kind: 'words', name: 'Words',
  create(host) {
    const gl = host.gl, V = host.values, cv = document.createElement('canvas'), tex = gl.createTexture();
    let beat = 0, view = [1920, 1080, 1], shown = '';
    // Words › Reacts to sound: the file's hits all at once, or what the live sound does now
    const LV = { kick: 'bass', snare: 'mid', hat: 'high', loud: 'level' }, snd = () => window.Confluence.sound;
    let seen = null;
    const sound = {
      all: (b) => (snd() ? snd().all(b) : null), level: (b, t) => (snd() && snd().on() ? snd().at(LV[b], t) : 0),
      now() { const h = snd() ? snd().hits() : {}, out = []; if (seen) for (const b in h) if (h[b] > seen[b]) out.push([b, snd().strength(b)]); seen = h; return out; },
    };
    const redraw = () => { shown = ''; };
    const eng = W.engine({ canvas: cv, get: (k) => V[k], set: (k, v) => host.set(k, v), beats: () => beat, inset: () => 0, view: () => view, clear: () => V.ground === 'clear' });
    const hand = (id) => { eng.byHand(beat, id); redraw(); };
    const tabs = tabsFor({
      show: hand, solo1: (p, id) => { p.set('solo', id); }, switched() {}, solo() {},
      all: (p, v) => { W.LOOKS.forEach((l) => p.set('lk_' + l[0], v)); p.set('solo', 'none'); },
    });
    return {
      tabs, presets: PRESETS, keep: ['mine', 'src', 'ground', 'seed'],
      actions: [['newlook', 'New look', () => hand(eng.other())], ['deal', 'Deal the words again', () => hand('')]],
      render(out, f) {
        beat = f.beats;
        const W0 = f.W, H0 = f.H, k = f.unit;
        if (cv.width !== W0 || cv.height !== H0) { cv.width = W0; cv.height = H0; redraw(); }
        view = [W0 / k, H0 / k, k];
        let key = view[0].toFixed(1) + 'x' + view[1].toFixed(1), live = '';
        for (const n in V) { if (LIVE.test(n)) { if (n[0] !== '_') live += V[n] + ';'; } else key += ';' + V[n]; }
        const now = key + '|' + live + '|' + f.t + '|' + f.beats;
        if (now !== shown) {
          eng.at({ b: f.beats, t: f.t, dt: f.jumped ? 0 : f.dt || 0, bps: (f.tempo || 120) / 60, jumped: f.jumped, again: !f.dt, sound, seed: V.seed, key });
          uploadCanvas(gl, tex, cv); shown = now;
        }
        host.engine.blit(tex, out);
      },
      dispose() { gl.deleteTexture(tex); },
    };
  },
};
