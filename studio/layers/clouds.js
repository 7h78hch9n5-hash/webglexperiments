/* Cloud Flight (experiments/cloud-flight): a flight without end through clouds with neon hung in them. The gallery page itself, run by core/page.js.
   Clouds by Lovis Odin's Cloud Lab (MIT, see experiments/cloud-flight/LICENSE-cloud-lab.txt). */
import { pageLayer } from '../core/page.js';
export default pageLayer({ slug: 'cloud-flight', kind: 'clouds', name: 'Cloud Flight', gl: true, seed: false, still: 16, pin: { auto: 'off' },
  patch: [
    ["'cells.dat'", JSON.stringify(new URL('../../experiments/cloud-flight/cells.dat', import.meta.url).href)],
    [', RENDERING = /[?&]render=/.test(location.search)', ''], [/\bRENDERING\b/g, '__page.final'],
  ],
  tail: `
const START = JSON.stringify(flight.keep()); let walkP = null;
Object.assign(__page, {
  reset(n, t) {
    flight.put(JSON.parse(START)); S.sky = S.lampKey = S.keyA = S.keyB = ''; S.alone = undefined; steer.on = steer.drag = false; puff.at = 9; puff.s = 0;
    const p = P(); clock = t * V.wind; age = t * V.morph * .1; if (view) view.shape(Object.assign({}, p, { time: clock, age, fuller: 0, exact: true })); clock = age = 0; walkP = p;
  },
  walk(dt) { clock += dt * V.wind; age += dt * V.morph * .1; puff.at += dt; walkP.time = clock; walkP.age = age; flight.step(walkP, dt, panel.beats()); S.moved = 0; },
  memory: () => .5,
  landed() { flight.step(walkP, 0, panel.beats()); S.moved = 0; S.jump = false; if (view) view.cut(); },
});` });
