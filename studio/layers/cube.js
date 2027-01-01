/* Black Cube (experiments/black-cube): a black cube over a wet floor, lit from its own faces. The gallery page itself, run by core/page.js.
   Its video or picture on the faces is the one file the gallery page keeps in this browser, so all cubes show the same one. */
import { pageLayer } from '../core/page.js';
export default pageLayer({ slug: 'black-cube', kind: 'cube', name: 'Black Cube', gl: true, dropActions: ['deal'], dropButtons: ['Deal again'],
  patch: [
    ['/[?&]render=/.test(location.search) ? devicePixelRatio : pr', '__page.final ? devicePixelRatio : pr'],
    ['media.run(!paused && V.vmix > 0', 'media.run(!!__page.running && V.vmix > 0'],
    ['function heard() { return !!(', 'function heard() { return !!(!__page && '],
    ["Confluence.sound && Confluence.sound.load(new File([media.file], media.name, { type: 'audio/mp4' }))", '__page.useSound(media.file)'],
    ["FILM ? Confluence.render.soundAt && Confluence.render.soundAt() : C && C.has", 'C && C.has'], [", FILM = /[?&]render=(?!drive)/.test(location.search)", ''],
  ],
  tail: `
const START = JSON.stringify(S);
Object.assign(__page, {
  reset(n) { Object.assign(S, JSON.parse(START)); S.seed = 1 + n; S.vj = undefined; CU.forget(); S.was = undefined; S.way = S.dir = V.mtdir === 'rev' ? -1 : 1; S.open = V.isopen === 'open' ? 1 : 0; S.xr = V.xr === 'on' ? 1 : 0; S.leap = S.hop = 0; S.fly = 40; cam.restart(); cam.step(0, V, S, [], O); if (view) view.restart(); },
  walk(dt) { S.dt = dt; step(dt); cam.step(dt, V, S, [], O); },
  memory: () => Math.max(V.trail > 0 ? V.trail * 1.2 : 0, V.shutter > 0 ? V.shutter * 1.5 : 0),
  landed() { const d = media.length(); if (d && V.vmix > 0) media.seek(S.vt % d); },
  async prepare(dt) { await media.ready; if (playing()) await NM.look(Confluence.sound); if (V.vmix > 0) await media.at(S.vt + dt * V.vspeed); },
});` });
