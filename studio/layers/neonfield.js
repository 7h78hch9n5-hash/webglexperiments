/* Neon Field (experiments/neon-field): a field of glowing tubes without end. The gallery page itself, run by core/page.js on a canvas of its own.
   Its tubes play the studio's sound file where the clock is (the Music pattern). */
import { pageLayer } from '../core/page.js';
export default pageLayer({ slug: 'neon-field', kind: 'neonfield', name: 'Neon Field', web: true, warm: 8, warmLive: 8, draws: 24, drop: ['sharp'],
  patch: [['(RENDERING ? 1 : +V.sharp)', '1'], ['if (!RENDERING && px > cap)', 'if (!__page.rendering && px > cap)'],
    // while it catches up only the clocks run (and the camera, which the scanner asks for)
    ['  const T = S.touch, near =', '  if (__page.skip) { prev = true; requestAnimationFrame(frame); return; }\n  const T = S.touch, near =']],
  tail: `__page.seek = (t, b, seed) => {
    const s = V.spinway === 'on' ? t * V.spin / 60 : +V.spinbeats ? b / +V.spinbeats : 0, g = V.grav > 0 || V.float > 0 ? V.gravsp : 0;
    Object.assign(S, { t, z: t * V.travel, spin: s, tip: s, pat: b / 4 * V.prate, hue: b / 32 * V.colsp, heave: t * V.heavesp * Math.PI * 2, row: t * V.rowspin * 6, rip: t * V.ripsp, roll: (t * V.rollsp) % 360,
      drift: [t * V.drift * .011, -t * V.drift * .004, t * V.drift * .007], net: b / 4 * V.netrate, dust: 20 + t, dustup: t * (V.dustup + (V.grav > 0 ? g * .3 : 0)), fly: 40 + t * g, rain: t * V.rainsp, leap: 0, hop: 0,
      sends: [], waves: [], turns: [], turned: 0, scans: [], scanNo: 0, scanGo: null, strike: 99, seed: 1 + seed * 31 % 9973, forms: [], base: V.layout, home: V.layout, bps: (__page.tempo || 100) / 60 });
    if (+V.fmon) { const n = Math.floor(b / +V.fmon) % 60; for (let i = 0; i < n; i++) { doForm(); S.base = S.forms[S.forms.length - 1] ? S.forms[S.forms.length - 1].to : S.base; S.forms = []; } }
    beats0 = b; hits0 = {}; flare.clear(); cleared = true; held[0] = held[1] = 0; if (R) R.clearTrails();
  };` });
