/* Tunnel (experiments/tunnel): a flight through a tube of specks. The gallery page itself, run by core/page.js. */
import { pageLayer } from '../core/page.js';
export default pageLayer({ slug: 'tunnel', kind: 'tunnel', name: 'Tunnel', warm: 2,
  // it leaves a frame out when the graphics card is behind: a render must not
  patch: [['inflight >= 2', 'false'], ['const why = {}; const off', 'const why = __page.why = {}; const off']],
  hide: (run, k) => !!(run.x.why && run.x.why[k]), pin: { rscale: 1, autores: 'off' } });
