'use strict';
/* Black Cube: the camera. createCamera() → { step(dt, V, S, views), look(V, S, O), now(), restart() }.
   Where it stands comes from the panel (View), or, with Shots on, from a list that changes with the beat; it eases, glides or cuts there. The moves
   (circling, swinging, zooming…) and what the beat does are added on top, so they work with either. */
(() => {
const RAD = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = v => ((v + 180) % 360 + 360) % 360 - 180, mix = (a, b, k) => a + (b - a) * k;
const dice = n => { const v = Math.sin(n * 91.7 + 3.1) * 43758.5453; return v - Math.floor(v); }, wob = (t, n) => Math.sin(t * .37 + n * 2.1) * .5 + Math.sin(t * .83 + n * 4.7) * .32 + Math.sin(t * 1.9 + n) * .18;
const KEYS = ['yaw', 'eye', 'dist', 'fov', 'aim', 'aimx', 'roll'];
// heights count from where the cube hangs by itself; a cube that floats higher takes them along (up: how much of that)
const shot = (name, yaw, eye, dist, fov, aim, aimx, roll, up) => ({ name, up: up === undefined ? 1 : up, view: { yaw, eye, dist, fov, aim, aimx: aimx || 0, roll: roll || 0 } });
const SHOTS = [
  shot('Hero', 45, .14, 3, 36, .52, 0, 0, .5), shot('Face on', 0, .5, 4.6, 24, .48), shot('Overhead', 20, 5.6, 0, 32, .5), shot('On the water', 24, .045, 1.75, 50, .2, 0, 0, .3),
  shot('Looking up', 45, .06, 1.3, 84, .78, 0, 0, .4), shot('From above', 52, 2.7, 3.3, 30, .38), shot('Far away', 32, .5, 9.5, 28, .9, 0, 0, .5), shot('Tilted', 24, .3, 2.7, 44, .5, .1, 17),
  shot('Reflection', 60, .85, 3.2, 30, -.12, 0, 0, .3), shot('Close', 14, .85, 1.35, 42, .72, .22), shot('Off to the side', 40, .38, 4.2, 34, .6, .95), shot('Long lens', 45, 1.05, 9, 12, .82, .1)];
const lifted = (s, O) => { const v = Object.assign({}, s.view), d = Math.max(0, O[1] - .55) * s.up; v.eye += d; v.aim += Math.max(0, O[1] - .55) * Math.max(s.up, .5); return v; };

Cube.SHOTS = SHOTS; Cube.VIEW = KEYS; Cube.liftShot = lifted;
Cube.createCamera = function () {
  let cur = null, from = null, last = null, glide = 1, fresh = true;
  const toward = (a, b, k) => { const o = {}; for (const n of KEYS) o[n] = n === 'yaw' || n === 'roll' ? wrap(a[n] + wrap(b[n] - a[n]) * k) : n === 'dist' || n === 'fov' ? Math.exp(mix(Math.log(a[n] + .02), Math.log(b[n] + .02), k)) - .02 : mix(a[n], b[n], k); return o; };
  function step(dt, V, S, views, O) {
    const every = Number(V.shotevery), list = V.shots === 'off' ? [] : V.shots === 'own' ? views.filter(v => v.use !== false).map(v => ({ up: 0, view: v.view })) : SHOTS;
    let to = Object.fromEntries(KEYS.map(k => [k, V[k]])), n = null, b = 0;
    if (list.length) {
      const x = S.beats / every; n = Math.floor(x) + S.cut; b = x - Math.floor(x); let i = ((n % list.length) + list.length) % list.length;
      if (V.shotord === 'random' && list.length > 1) { const pick = m => Math.floor(dice(m * 1.37 + 11) * list.length); i = pick(n); if (i === pick(n - 1)) i = (i + 1) % list.length; }
      to = Object.assign({}, to, lifted(list[i], O)); const way = dice(n + 60) < .5 ? -1 : 1; to.yaw += V.creep * 26 * way * (b - .5); to.dist *= 1 - V.creep * .22 * b * (dice(n + 90) < .3 ? -1 : 1);
    }
    if (fresh || !cur) { cur = to; glide = 1; fresh = false; }
    else if (n !== null) {
      if (n !== last) { from = cur; glide = V.shotway === 'glide' && last !== null ? 0 : 1; if (last === null && V.shotway === 'glide') glide = 0; }
      if (glide < 1) { glide = Math.min(1, glide + dt / Math.max(.05, every * V.shotglide * 60 / (S.tempo || 90))); const k = glide * glide * glide * (glide * (glide * 6 - 15) + 10); cur = toward(from, to, k); } else cur = to;
    } else cur = V.ease > 0 ? toward(cur, to, 1 - Math.exp(-dt * 3 / V.ease)) : to;
    last = n;
  }
  function look(V, S, O, M, w, h) {
    // while the slow shutter is open the hand, the lens and the camera's roll may do something of their own (ph: how far into the picture, -.5 to .5)
    const open = V.shutter > 0 && (V.shuthand || V.shutzoom || V.shutturn), e0 = open ? S.shut / V.shutter + 1e-4 : 0, ph = !open ? 0 : V.shutway === 'flow' ? .5 * Math.sin(Math.PI * e0) : e0 - Math.floor(e0) - .5, sway = open ? V.shuthand * .02 : 0, scrawl = (a, b, c) => Math.sin(S.shut * 5.3 + a) + .6 * Math.sin(S.shut * 11.9 + b) + .35 * Math.sin(S.shut * 23.7 + c);
    const H = S.half || [.5, .5, .5], outside = e => Math.max(...[0, 1, 2].map(i => Math.abs((e[0] - O[0]) * M[i * 3] + (e[1] - O[1]) * M[i * 3 + 1] + (e[2] - O[2]) * M[i * 3 + 2]) - H[i]));
    const c = cur, m = S.move * 2 * Math.PI, hand = V.hand * .05, ht = S.t * V.handsp, fr = S.beats - Math.floor(S.beats), hit = Math.exp(-fr * 5), punch = V.kick * hit + S.punch, sh = (V.shake * hit + S.shake) * .06, st = S.wall * 21;
    const zoom = V.vertigo * Math.sin(m), yaw = (c.yaw + S.orbit + V.swing * Math.sin(m)) * RAD, dist = Math.max(0, c.dist * (1 + V.push * .5 * Math.sin(m)) * Math.exp(zoom)), r = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const sx = c.aimx + hand * wob(ht, 2) + sh * wob(st, 1), aim = c.aim + sh * wob(st, 4), eye = [Math.sin(yaw) * dist + r[0] * sx, Math.max(.02, c.eye + V.crane * (.5 - .5 * Math.cos(m * .5 + .6)) + hand * wob(ht, 3) * Math.min(1, c.eye * 3)), Math.cos(yaw) * dist + r[2] * sx];
    if (outside(eye) < .03) { let k = Math.max(dist, .1); for (let i = 0; i < 80; i++) { k += .03; const x = [Math.sin(yaw) * k + r[0] * sx, eye[1], Math.cos(yaw) * k + r[2] * sx]; if (outside(x) >= .03) { eye[0] = x[0]; eye[2] = x[2]; break; } } }      // never inside the cube
    const f = [r[0] * c.aimx - eye[0], aim - eye[1], r[2] * c.aimx - eye[2]]; if (sway) { const l = Math.hypot(...f), a = sway * l * scrawl(0, 2.1, 4.4); f[0] += r[0] * a; f[2] += r[2] * a; f[1] += sway * l * .8 * scrawl(1.7, 5.2, .6); }
    const fl = Math.hypot(...f) || 1; for (let i = 0; i < 3; i++) f[i] /= fl;
    const rf = r[0] * f[0] + r[2] * f[2]; let R = r.map((v, i) => v - f[i] * rf); const rl = Math.hypot(...R); R = R.map(v => v / rl); let U = [R[1] * f[2] - R[2] * f[1], R[2] * f[0] - R[0] * f[2], R[0] * f[1] - R[1] * f[0]];
    const ro = (c.roll + S.rollA + V.hand * .6 * wob(ht, 7) + sh * 40 * wob(st, 9) + (open ? V.shutturn * ph : 0)) * RAD, co = Math.cos(ro), si = Math.sin(ro), R2 = R.map((v, i) => v * co + U[i] * si); U = U.map((v, i) => v * co - R[i] * si); R = R2;
    const asp = w / h, ty = clamp(Math.tan(c.fov * RAD / 2) * Math.exp(-zoom - (open ? V.shutzoom * ph : 0)) * (1 - .3 * Math.min(1.6, punch)), .02, 2.2) * Math.max(1, 1.25 / asp), away = Math.hypot(eye[0] - O[0], eye[1] - O[1], eye[2] - O[2]);
    return { eye, yaw, R, U, f, tilt: (c.roll + S.rollA) * RAD, ty, tx: ty * asp, focus: V.focuson === 'own' ? V.focus : V.focuson === 'near' ? Math.max(.15, away * .4) : Math.max(.12, away - .58 * Math.max(1, (H[0] + H[1] + H[2]) / 1.5)) };
  }
  return { step, look, now: () => (cur ? Object.fromEntries(KEYS.map(k => [k, +cur[k].toFixed(3)])) : null), restart() { fresh = true; last = null; } };
};
})();
