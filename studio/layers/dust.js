/* Dust (experiments/dust): unseen membranes that grow, press and die, shedding fine light dust. The gallery page itself, run by
   core/page.js. The controls the page puts away itself (they shape streaks that are not drawn there) are left out here too. */
import { pageLayer } from '../core/page.js';
const GONE = ['focus', 'disperse', 'hot', 'around', 'along', 'rough', 'iters', 'warp', 'seed', 'smear', 'soften', 'sharpBig', 'black', 'haze', 'edgeFall',
  'front', 'frontW', 'thinIn', 'frill', 'loopLen', 'evolve', 'breathe', 'lobes', 'sweep', 'sweepTurns', 'colours', 'mesh', 'mapRes', 'settle', 'dustFlare',
  'slowDeath', 'slowFrom', 'ageThin', 'squeeze', 'lensIn', 'skin', 'tearScale', 'tearGlow', 'burnW', 'burnRag'];
export default pageLayer({ slug: 'dust', kind: 'dust', name: 'Dust', warm: 8, rate: 20, drop: GONE, pin: { pixelRatio: 3 }, dropActions: ['New pattern'], dropButtons: ['New pattern'] });
