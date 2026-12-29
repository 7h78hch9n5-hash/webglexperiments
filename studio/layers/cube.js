/* Black Cube (experiments/black-cube): a black cube over a wet floor that gives off light. The gallery page itself, run by core/page.js on a canvas
   of its own. Left out: a video on its faces (the page plays it by the wall clock; here a Video layer does that). */
import { pageLayer } from '../core/page.js';
export default pageLayer({ slug: 'black-cube', kind: 'cube', name: 'Black Cube', web: true, warm: 4, draws: 20,
  patch: [[/\/\[\?&\]render=\/\.test\(location\.search\)/g, '(__page.rendering === true)'], ['S.inset = panel.inset();', 'S.inset = 0;'], [/panel\.views\(\)/g, '[]'], [/panel\.get\('__tempo'\)/g, '__page.tempo'],
    ['view.render(look(w, h), w, h);', 'if (!__page.skip) view.render(look(w, h), w, h);']],
  tail: `__page.seek = (t, b, seed) => {
    const own = V.sync === 'free' ? t : b, up = V.grav > 0 || V.float > 0 ? t * V.gravsp : 0;
    Object.assign(S, { t: t * V.speed, drift: t * V.speed * V.drift * .06, spin: t * V.spin, orbit: t * V.orbit, fspin: t * V.fspin, p: own * V.rate, mp: own * V.mrate, mt: t * V.mtravel, rp: own * V.rmrate, rs: t * V.rmspin,
      beats: b, move: t / V.movet, rollA: (t * V.rollsp) % 360, wall: t, fly: 40 + up, open: V.isopen === 'open' ? 1 : 0, seed: 1 + seed * 7 % 997, land: 1 + seed, cut: 0, dark: 0, burst: 0, punch: 0, shake: 0, leap: 0, hop: 0, pulses: [] });
    cam.restart(); if (view) view.restart();
  };`,
  pin: { vmix: 0 }, drop: ['sharp', 'vmap', 'vfit', 'vzoom', 'vx', 'vy', 'vpix', 'vsize', 'vgain', 'vblack', 'vtint', 'vspeed', 'vjump'], dropGroups: ['Video on the faces'], dropActions: ['vjump'], dropPreset: (p) => !!p.video });
