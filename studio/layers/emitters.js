/* Emitters (experiments/emitters): particles on, in and round shapes. The gallery page itself, run by core/page.js. Left out: its own
   step sequencer and Quick tab (the studio has looks and scenes) and Auto resolution. */
import { pageLayer } from '../core/page.js';
export default pageLayer({ slug: 'emitters', kind: 'emitters', name: 'Emitters', warm: 3, rate: 30,
  // the page takes the sharpness of the screen once, when it starts; here the picture can change size
  // (and the view goes with the canvas: f.ref in core/engine.js)
  patch: [['fit = Math.max(1, 0.95 / env.aspect)', 'fit = Math.max(1, 16 / 9 / env.aspect)'], ['const DPR = Math.min(window.devicePixelRatio || 1, 2);', ''], [/\bDPR\b/g, 'Math.min(window.devicePixelRatio || 1, 4)']],
  over: (v) => v.nlabel !== 'off' || v.ntrack === 'on',
  pin: { autores: 'off', rscale: 1 }, dropTabs: ['quick'], dropGroups: ['Sequencer', 'Performance'], dropButtons: ['Reset everything', 'Move on the picture'] });
