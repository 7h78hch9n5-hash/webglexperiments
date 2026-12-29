'use strict';
/* Black Cube: the slow shutter. The light of many frames is added up (OPEN lets one more in, uK: its share; uBurn: how much more bright light counts than dim light, so that
   something passing leaves its line instead of vanishing in the average; SHUT turns the sum back into light), as in the neon field.
   Between two frames each spot is first drawn out over the way it came (SWIFT: the fastest movement in each patch of the picture, REACH: and in the patches round it, DRAWN: the smear),
   or a fast flight would leave rows of copies. That way follows from how far off a spot is and where the camera stood a frame ago; what a cube does by itself is not in it. */
Cube.createShutter = function (gl, kit) {
  const HEAD = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o;
`, WAY = `uniform sampler2D tScene; uniform vec3 uEye, uEye0; uniform mat3 uCam, uCam0; uniform vec4 uLens, uLens0; uniform float uCame, uAsp;
vec2 wayAt(vec2 uv) {      // in shares of the picture's height
  float d = textureLod(tScene, uv, 0.0).a; if (d < 0.01) d = 400.0; vec3 q = (uEye - uEye0 + normalize(uCam * vec3((uv * 2.0 - 1.0 - uLens.zw) * uLens.xy, 1.0)) * d - vec3(0.0, 0.0, uCame)) * uCam0;
  vec2 v = (uv - ((q.xy / max(q.z, 0.02) / uLens0.xy + uLens0.zw) * 0.5 + 0.5)) * vec2(uAsp, 1.0); float l = length(v); return v * min(1.0, 0.11 / max(l, 1e-6)); }`;
  const SWIFT = HEAD + WAY + `uniform vec2 uPatch; void main() { vec2 best = vec2(0.0); float most = -1.0; for (int y = 0; y < 7; y++) for (int x = 0; x < 7; x++) { vec2 v = wayAt(vUv + ((vec2(x, y) + 0.5) / 7.0 - 0.5) * uPatch); float l = dot(v, v); if (l > most) { most = l; best = v; } } o = vec4(best, 0.0, 1.0); }`;
  const REACH = HEAD + `uniform sampler2D t; void main() { ivec2 c = ivec2(gl_FragCoord.xy), m = textureSize(t, 0) - 1; vec2 best = vec2(0.0); float most = -1.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 v = texelFetch(t, clamp(c + ivec2(x, y), ivec2(0), m), 0).xy; float l = dot(v, v); if (l > most) { most = l; best = v; } } o = vec4(best, 0.0, 1.0); }`;
  const DRAWN = HEAD + WAY + `uniform sampler2D t, tBase; uniform float uPxH; void main() { vec3 c = textureLod(tBase, vUv, 0.0).rgb; vec2 v = textureLod(t, vUv, 0.0).xy; float l = length(v); if (l < uPxH * 0.6) { o = vec4(c, 1.0); return; }
  float mine = length(wayAt(vUv)) / l, j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); vec3 sum = vec3(0.0); const float N = 18.0;
  for (float i = 0.0; i < N; i++) { float s = (i + j) / N; vec2 q = vUv + v * s / vec2(uAsp, 1.0); if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) { sum += c; continue; }
    float k = max(smoothstep(s - 0.03, s + 0.03, length(wayAt(q)) / l), smoothstep(s - 0.03, s + 0.03, mine)); sum += mix(c, textureLod(tBase, q, 0.0).rgb, k); } o = vec4(sum / N, 1.0); }`;
  const OPEN = HEAD + `uniform sampler2D t, tOld; uniform float uK, uBurn;
void main() { ivec2 q = ivec2(gl_FragCoord.xy); vec3 c = min(texelFetch(t, q, 0).rgb, vec3(30.0)); float m = max(c.r, max(c.g, c.b)); c *= pow(max(m, 1e-4), uBurn); o = vec4(uK > 0.9999 ? c : mix(texelFetch(tOld, q, 0).rgb, c, uK), 1.0); }`;
  const SHUT = HEAD + `uniform sampler2D t, tOld; uniform float uFlash, uGain, uBurn;
void main() { ivec2 q = ivec2(gl_FragCoord.xy); vec3 c = texelFetch(t, q, 0).rgb; float m = max(c.r, max(c.g, c.b)); c *= pow(max(m, 1e-9), 1.0 / (1.0 + uBurn) - 1.0); if (uFlash > 0.0) c = mix(c, texelFetch(tOld, q, 0).rgb, uFlash); o = vec4(c * uGain, 1.0); }`;
  const { program, use, put, tex, free, quad, target, drop, onto, QUAD } = kit, P = {}; for (const [k, s] of Object.entries({ SWIFT, REACH, DRAWN, OPEN, SHUT })) P[k] = program(QUAD, s);
  let film = null; const close = () => { if (film) { [...film.a, film.out, film.lines, film.swift, film.reach].forEach(drop); film = null; } };
  return { close,
    /** sh: { open: seconds, way, clock, dt, burn, flash, gain, fresh, was: the camera a frame ago or null }; now: the picture; scene: its distances. Gives the picture to go on with. */
    take(q, now, scene, w, h) {
      const sh = q.shutter; if (film && (film.w !== w || film.h !== h)) close();
      if (!film) { const n = Math.max(8, Math.round(h / Math.max(20, h / 24))), m = Math.max(8, Math.round(n * w / h)); film = { w, h, a: [0, 1, 2].map(() => target(w, h, 1, true)), out: target(w, h), lines: target(w, h), swift: target(m, n), reach: target(m, n), sum: 0, no: null, done: false }; }
      const rolling = sh.way === 'flow', no = rolling ? 'flow' : Math.floor(sh.clock / sh.open + 1e-4), give = o => { free('t'); free('tOld'); free('tBase'); free('tHaze'); onto(o); };
      if (sh.fresh || (film.no === 'flow') !== rolling) { film.sum = 0; film.done = false; film.no = no; }
      else if (no !== film.no) { if (film.sum > 0) { [film.a[2], film.a[0]] = [film.a[0], film.a[2]]; film.done = true; } film.sum = 0; film.no = no; }        // it closes on one picture and opens for the next
      if (sh.dt > 0 && sh.was) {
        const way = { uEye: q.uEye, uCam: q.uCam, uLens: q.uLens, uEye0: sh.was.eye, uCam0: sh.was.cam, uLens0: sh.was.lens, uCame: sh.was.came, uAsp: w / h };
        use(P.SWIFT); give(film.swift); tex('tScene', scene.t); put(way); put({ uPatch: [1 / film.swift.w, 1 / film.swift.h] }); quad();
        use(P.REACH); give(film.reach); tex('t', film.swift.t); quad();
        use(P.DRAWN); give(film.lines); tex('t', film.reach.t); tex('tBase', now.t); tex('tScene', scene.t); put(way); put({ uPxH: 1 / h }); quad(); now = film.lines;
      }
      if (sh.dt > 0 || !film.sum) { const dt = Math.max(sh.dt, 1e-4); film.sum = (rolling ? film.sum * Math.exp(-dt * 2 / sh.open) : film.sum) + dt; use(P.OPEN); give(film.a[1]); tex('t', now.t); tex('tOld', film.a[0].t); put({ uK: dt / film.sum, uBurn: sh.burn }); quad(); film.a.unshift(film.a.splice(1, 1)[0]); }
      use(P.SHUT); give(film.out); tex('t', (sh.way === 'shots' && film.done ? film.a[2] : film.a[0]).t); tex('tOld', now.t); put({ uFlash: sh.flash, uGain: sh.gain, uBurn: sh.burn }); quad(); free('tOld'); return film.out;
    } };
};
