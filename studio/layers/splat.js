/* Splat Tide: a jungle path of points or splats, or a splat / point-cloud file of your own. Not a copy: the picture, the controls and the
   presets are the gallery page's own files (experiments/splat-tide/src), so a change there changes both. Here everything that moves is set
   from the clock on a jump, so any moment looks the same however it is reached; a render first runs a short stretch, for Trails, Depth
   echo and Datamosh. In Interact the pointer pushes the scene and a drag looks round. A file is kept in this browser under `file`. The page's walking by
   holding is Forward and Place on the path here, so it can have keyframes. */
import '../../experiments/splat-tide/src/engine.js';
import '../../experiments/splat-tide/src/ground.js';
import '../../experiments/splat-tide/src/files.js';
import '../../experiments/splat-tide/src/jungle.js';
import '../../experiments/splat-tide/src/controls.js';
import { bindTarget } from '../core/gl.js';
import { keep, fetchKept } from '../core/sound.js';

const ST = window.SplatTide; ST.jungleUrl = new URL('../../experiments/splat-tide/jungle.bin', import.meta.url).href;
const coarse = matchMedia('(pointer:coarse)').matches;
const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });

/* scenes are large, so layers (and a layer's two looks) that show the same one share it; one nobody uses any more is let go */
const SCENES = new Map();
function borrow(gl, key, make) {
  let e = SCENES.get(key);
  if (!e) { e = { users: 0, scene: null, ready: null }; SCENES.set(key, e); e.ready = make().then(([st, cfg]) => { e.scene = ST.createScene(gl, st, cfg); e.scene.name = key; return e; }); e.ready.catch(() => { if (SCENES.get(key) === e) SCENES.delete(key); }); }
  e.users++;
  let back = false;
  return { ready: e.ready, give() { if (back) return; back = true; if (--e.users > 0) return; setTimeout(() => { if (e.users > 0 || SCENES.get(key) !== e) return; SCENES.delete(key); e.ready.then(() => e.scene.dispose(), () => {}); }, 5000); } };
}

export default {
  kind: 'splat', name: 'Splat Tide', slug: 'splat-tide',
  create(host) {
    const gl = host.gl, V = host.values, view = ST.createView(gl), clock = ST.createClock(), S = clock.S;
    let has = null, loan = null, opening = null, dead = false, note = null, first = true, touched = false, given = null, grab = null, shares = 0;
    const aim = { x: 0, y: 0, on: false };
    const say = (t) => { if (note) note.textContent = t; };
    const told = () => say(!V.file ? 'The jungle path. Open a splat or point cloud (.ply or .spz) to use your own.' : view.scene && has ? V.fileName + ' · ' + (view.scene.n / 1e6).toFixed(2) + 'M' : '');
    const want = () => (V.file ? V.file + '|' + (((+V.turns || 0) % 4 + 4) % 4) : 'jungle');
    async function open(key) {
      const file = V.file, name = V.fileName, turns = +V.turns || 0, blob = given && given.key === file ? given.blob : null;
      has = key; say(file ? 'Opening ' + name + '…' : 'Loading the jungle…');
      const l = borrow(gl, key, async () => {
        await breathe();
        if (!file) return [await ST.loadJungle((k) => say('Loading the jungle… ' + Math.round(k * 100) + '%')), ST.JUNGLE];
        const b = blob || await fetchKept(file); if (!b) throw new Error('“' + name + '” is not kept in this browser. Open it again.');
        const st = await ST.openFile(new File([b], name), (k) => say('Reading ' + name + '… ' + Math.round(k * 100) + '%'));
        for (let i = 0; i < turns % 4; i++) ST.flipStore(st);
        return [st, null];
      });
      try {
        const e = await l.ready; if (dead || has !== key) { l.give(); return; }
        if (loan) loan.give(); loan = l; view.setScene(e.scene); first = true; told(); if (host.refresh) host.refresh();
      } catch (err) { l.give(); if (!dead && has === key) say(err.message || 'That file could not be read.'); }
    }
    const check = () => { const k = want(); if (k !== has) opening = open(k); };
    async function take(f) {
      const key = 'splat:' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
      say('Keeping ' + f.name + '…');
      let kept = true; try { await keep(key, f); } catch (e) { kept = false; }
      given = { key, blob: f };
      host.set('turns', 0); host.set('fileName', f.name); host.set('file', key);
      check(); await opening; if (!kept) say(f.name + ' is too large to keep: after a reload you will have to open it again.');
    }
    const choose = () => { const i = document.createElement('input'); i.type = 'file'; i.style.display = 'none'; document.body.appendChild(i); i.addEventListener('change', () => { if (i.files[0]) take(i.files[0]); i.remove(); }); i.addEventListener('cancel', () => i.remove()); i.click(); };
    const never = () => false;
    return {
      track: ST.trackOf(() => (view.scene ? view : null)),
      tabs: ST.tabs({ flash: () => clock.flash(), xray: () => clock.xray(), has: (k) => !!V[k], mine: () => !!V.file, on: (k) => V[k] === 'on', gate: (which) => { if (view.scene && view.pose) host.set('gates', ST.setGate(V.gates, view.scene.name, which, view.pose)); }, coarse, studio: true, sceneRows: [
        { type: 'custom', build(d) { d.className = 'st-read'; note = d; told(); } },
        { type: 'buttons', buttons: [{ label: 'Open a file…', onClick: choose }, { label: 'Turn it upright', onClick: () => { if (V.file) host.set('turns', ((+V.turns || 0) + 1) % 4); else say('This is for a file of your own.'); } }, { label: 'Jungle path', onClick: () => { host.set('file', ''); } }] },
        { k: 'file', type: 'text', label: 'File', value: '', when: never }, { k: 'fileName', type: 'text', label: 'Name', value: '', when: never }, { k: 'turns', type: 'text', label: 'Turns', value: 0, when: never },
      ] }),
      presets: ST.PRESETS, keep: ['file', 'fileName', 'turns', 'endless', 'gates'], heavyKeys: ['file', 'fileName', 'turns', 'endless', 'gates', 'nodes', 'partners', 'nreach'],
      actions: [['assemble', 'Assemble', () => clock.assemble()], ['surge', 'Surge', (s) => clock.surge(s)], ['scan', 'Scan', () => clock.sweep()], ['datamosh', 'Datamosh', (s) => clock.mosh(s)], ['laser', 'Laser flash', (s) => clock.flash(s)], ['xray', 'X-ray', (s) => clock.xray(s)]],
      open: take,
      change() { touched = true; },
      async prepare() { check(); if (opening) await opening; if (view.scene && V.mode !== 'splats') await view.scene.need(+V.dens); },
      pointer(e) {
        if (!e || e.x == null) { aim.on = false; grab = null; return; }
        aim.x = e.x * 2 - 1; aim.y = 1 - e.y * 2; if (!aim.on) { S.ptr.x = aim.x; S.ptr.y = aim.y; } aim.on = true;
        if (!e.buttons) { grab = null; return; }
        if (!grab && +V.ptrring > 0) clock.tap(aim.x, aim.y);
        if (grab) {
          host.set('yaw', Math.round(((+V.yaw - (e.x - grab[0]) * 120 + 540) % 360 - 180) * 10) / 10);
          host.set('pitch', Math.round(Math.max(-70, Math.min(70, +V.pitch + (e.y - grab[1]) * 80)) * 10) / 10);
        }
        grab = [e.x, e.y];
      },
      render(out, f) {
        check();
        if (!view.scene) { bindTarget(gl, out, true); return; }
        if (view.scene.more.length !== shares) { shares = view.scene.more.length; touched = true; }     // more points have come in
        if (touched) { touched = false; if (!f.dt) S.fresh = true; }                  // changed while stopped: no trail of how it was
        S.beats = f.beats; S.spb = 60 / (f.tempo || 120);
        S.ref = f.ref * out.h / f.H;                                                   // the view goes with the canvas
        const P = ST.numbers(V), q = S.ptr, fixed = V.ptrat === 'place';
        if (f.jumped || first) {
          clock.jump(P, f.t); if (fixed) q.amt = 1; else if (f.rendering) q.amt = 0;
          S.sync = true;
          if (f.rendering && (P.trail > 0.001 || P.echo > 0.001 || P.mosh > 0.001 || P.shutter > 0.001)) {                   // the moments before, for what trails, the echo and the datamosh remember
            // (a slow shutter: for as long as it has been open, and at least one whole picture before that)
            const open = !(P.shutter > 0.001) ? 0 : P.shutway === 'flow' ? 1.5 * P.shutter : P.shutter + f.t % P.shutter, dt = 1 / 30, n = Math.min(300, Math.max(24, Math.ceil(open / dt) + 1)); clock.jump(P, f.t - n * dt); if (fixed) { q.x = +V.ptrx; q.y = +V.ptry; }
            for (let i = 0; i < n; i++) { view.render(out.fb, out.w, out.h, P, S); S.fresh = false; clock.step(P, dt); }
          }
          first = false;
        } else { clock.step(P, f.dt || 0); S.sync = !!f.rendering; }
        const dt = f.dt || 0, on = fixed || (aim.on && !f.rendering), e = Math.min(1, dt / (0.1 + (+V.ptrlag || 0)));
        if (fixed) { q.x = +V.ptrx; q.y = +V.ptry; } else { q.x += (aim.x - q.x) * e; q.y += (aim.y - q.y) * e; }
        q.amt += ((on ? 1 : 0) - q.amt) * Math.min(1, dt * (on ? 8 : 2.5));
        view.render(out.fb, out.w, out.h, P, S);
        S.fresh = false;
      },
      dispose() { dead = true; if (loan) loan.give(); view.dispose(); },
    };
  },
};
