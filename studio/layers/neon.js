/* Neon Field (experiments/neon-field): neon tubes in fog over a wet floor, without end. The gallery page itself, run by core/page.js. */
import { pageLayer } from '../core/page.js';
export default pageLayer({ slug: 'neon-field', kind: 'neon', name: 'Neon Field', gl: true, dropActions: ['field'], keep: ['sharp'],
  patch: [
    ["RENDERING ? Confluence.render.soundAt && Confluence.render.soundAt() : C && C.has", 'C && C.has'],
    ['const RENDERING = /[?&]render=(?!drive)/.test(location.search);', ''], [/\bRENDERING\b/g, '__page.final'],
  ],
  tail: `
const START = JSON.stringify(Object.assign({}, S, { touch: null }));
const stand = () => { const P = landOf(); F.land = P ? { V, P, seed: S.seed } : rocks(V) ? GRAV : null; S.lift = P ? Math.max(0, P[2]) : 0; Object.assign(F, camera(S, innerWidth / innerHeight, false)); };
Object.assign(__page, {
  reset(n) { const touch = S.touch; Object.assign(S, JSON.parse(START)); S.touch = touch; S.seed = 1 + n; beats0 = 0; hits0 = {}; CU.forget(); lean[0] = lean[1] = held[0] = held[1] = 0; stand(); prev = null; cleared = true; if (R) R.clearTrails(); },
  walk(dt) { if (V.scan > 0) stand(); step(dt); },
  memory: () => Math.max(V.trails > 0 ? V.trails * 1.2 : 0, V.shutter > 0 ? V.shutter * 1.5 : 0),
  prepare: () => (playing() ? NM.look(Confluence.sound) : null),
});` });
