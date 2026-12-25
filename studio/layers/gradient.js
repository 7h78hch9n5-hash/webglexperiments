/* Gradient (experiments/gradient): soft or glassy shapes that press on each other, filled with a slow run of colour. The gallery page
   itself, run by core/page.js. */
import { pageLayer } from '../core/page.js';
export default pageLayer({ slug: 'gradient', kind: 'gradient', name: 'Gradient', warm: 3, drop: ['rscale'], dropActions: ['Reset'] });
