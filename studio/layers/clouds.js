/* Cloud Flight (experiments/cloud-flight): neon among clouds. The gallery page itself, run by core/page.js on a canvas of its own. A jump flies the
   whole way again from the start, in long strides and unseen, so a beat is always at the same place in the sky: the way is chosen by a rough map of the
   clouds, read here at every moment they are worked out for (STEP in its engine.js), while playing and while flying again alike. */
import { pageLayer } from '../core/page.js';
export default pageLayer({ slug: 'cloud-flight', kind: 'clouds', name: 'Cloud Flight', web: true, warm: 1, draws: 20, rest: 24, pin: { auto: 'off' },
  patch: [['RENDERING = /[?&]render=/.test(location.search)', 'STARTED = 0'], [/\bRENDERING\b/g, '(__page.rendering === true)'], ["'cells.dat'", "__page.base + 'cells.dat'"], ['else if (step) askBack();', 'else if (step) readBack(c);'],
    ['view.draw(p, cam, neon, flight.bolts(p), w, h);', 'if (!__page.skip) view.draw(p, cam, neon, flight.bolts(p), w, h);']],
  tail: `{ let key = '', marks = [];      // (places already flown to with these settings, so dragging along the timeline doesn't fly it all again)
  const DT = .1, drop = () => { for (const k of ['sky', 'keyA', 'keyB', 'lampKey', 'alone']) delete S[k]; };
  __page.seek = (t, b, seed) => {
    if (!view) return; clock = t * V.wind; age = t * V.morph * .1; puff.at = 9;
    const p = P(), tempo = __page.tempo || 120, now = JSON.stringify([V, seed, tempo, b - t * tempo / 60]), n = Math.min(6000, Math.floor(t / DT + 1e-6)), rate = V.morph * .1, every = .05 * Math.max(1, Math.ceil(age / .05 / 60)); let at = -1, i = 0; p.fuller = .2 * V.cover;
    if (now !== key) { key = now; marks = []; }
    const from = marks.filter(m => m.i <= n && m.every === every).pop();
    if (from) { flight.put(from.S); i = from.i; } else { flight.put(__page.start); drop(); S.n0 = S.nextId = seed * 1000; }
    const go = (T, dt) => { const a = Math.floor(rate * T / every + 1e-6); if (a !== at) { at = a; p.age = a * every; p.time = T * V.wind; view.remake(); view.shape(p); } flight.step(p, dt, b - (t - T) * tempo / 60); S.moved = 0; };
    if (!from) go(0, 0);
    while (i < n) { i++; go(i * DT, DT); if (i % 20 === 0) { marks = marks.filter(m => m.i !== i || m.every !== every); marks.push({i, every, S: flight.keep()}); marks.sort((x, y) => x.i - y.i); if (marks.length > 240) marks.splice(1, 1); } }
    go(t, t - n * DT); S.jump = false; view.cut();
  }; __page.start = flight.keep(); }` });
