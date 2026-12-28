/* Splat Tide: the grid that can take the buildings' place on the Neon Highway (Scene > Buildings > Grid). A floor of dark glass under the road with lines of light on it. It is worked
   out for every pixel from where the camera is, so there is nothing to build, it goes on for ever, and everything about it can be changed while you drive.

   engine.js asks for two things (gridView): under(), drawn before the city: the floor, which leaves its depths, so haze, scan, lasers and focus take it as they take everything; and
   mirror(), once the picture is finished: what the floor mirrors. */
'use strict';
(() => {
  const NAMES = ['uF', 'uR', 'uU', 'uNF', 'uGA', 'uGB', 'uGridC', 'uTex', 'uHot', 'uDepth', 'uEye'];
  // uGA: the floor's height, how wide a square is, how thick its lines are, their glow; uGB: the fine lines, the running lights, their clock, brightness. uGridC: the colour; w: how much is mirrored
  const HEAD = `uniform vec4 uGA, uGB, uGridC; uniform vec3 uF, uR, uU;
float gh(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
`;
  const FLOOR = `
// how much of a pixel that is w wide a line covers whose middle is x away; far off, where a pixel holds several, the share of the ground they cover
float cover(float x, float half_, float w, float cell){ float k = clamp((half_ + 0.5 * w - x) / max(w, 1e-5), 0.0, 1.0) * min(1.0, 2.0 * half_ / max(w, 1e-5)); return mix(k, 2.0 * half_ / cell, smoothstep(0.25, 0.8, w / cell)); }
float halo(float x, float r, float w, float cell){ return mix(exp(-x / r), 2.0 * r / cell * (1.0 - exp(-0.5 * cell / r)), smoothstep(0.25, 0.9, w / cell)); }
// light that runs along the lines across 'a': where it is on each of them, a head with a tail
float runner(float a, float s, float cell, float t, float way){ float i = floor(a / cell + 0.5), h = gh(vec2(mod(i, 480.0) + way * 57.0, 3.0)), h2_ = gh(vec2(mod(i, 480.0) + way * 57.0, 11.0)), dir = h2_ > 0.5 ? 1.0 : -1.0, L = 240.0, x = fract((s * dir - t * (22.0 + 46.0 * h)) / L + h * 7.0) * L; return step(h2_ * 2.0 - floor(h2_ * 2.0), uGB.y) * (exp(-(L - x) / 16.0) + exp(-x / 0.5)); }
float gridFloor(vec2 g, vec2 w){
  float C = uGA.y, half_ = 0.5 * uGA.z; vec2 m = abs(fract(g / C - 0.5) - 0.5) * C;
  vec2 line = vec2(cover(m.x, half_, w.x, C), cover(m.y, half_, w.y, C)), glow = uGA.w * vec2(halo(m.x, C * 0.035, w.x, C), halo(m.y, C * 0.035, w.y, C));
  vec2 run = uGB.y > 0.0 ? vec2(runner(g.x, g.y, C, uGB.z, 0.0), runner(g.y, g.x, C, uGB.z, 1.0)) * smoothstep(0.9, 0.2, w / C) : vec2(0.0);
  float s = max(line.x, line.y) * 1.25 + (glow.x + glow.y) * 0.34; s += dot(run, line) * 2.2 + dot(run, exp(-m / (C * 0.05))) * 0.7;
  float F = C * 0.25; vec2 f = abs(fract(g / F - 0.5) - 0.5) * F; float fine = max(cover(f.x, 0.035 + half_ * 0.12, w.x, F), cover(f.y, 0.035 + half_ * 0.12, w.y, F));      // (four to a square)
  return s + uGB.x * (fine * 0.4 + 0.02); }
`;
  const VS = `#version 300 es
out vec2 vUv; void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const UNDER = `#version 300 es
precision highp float; precision highp int;
uniform mat4 uView, uProj; uniform vec2 uViewport; uniform float uFocal, uUnit, uTime, uAsm;
//#include copy
//#include wave
//#include veil
` + HEAD + FLOOR + `in vec2 vUv; out vec4 o;
void main(){
  vec2 q = vUv * 2.0 - 1.0; vec3 D = uF + uR * q.x + uU * q.y; float down = uGA.x - uCam.y, t = down / min(D.y, -1e-6);
  if (D.y > -1e-5 || down > -0.05 || t > 2900.0 * uUnit) discard;      // (over the horizon everything stays as it is)
  // how far one pixel to the side and one up move the spot on the floor
  vec3 p = uCam + D * t, ex = uR * 2.0 / uViewport.x, ey = uU * 2.0 / uViewport.y, jx = t * (ex - D * ex.y / D.y), jy = t * (ey - D * ey.y / D.y); vec2 w = abs(jx.xz) + abs(jy.xz); float dist = length(p - uCam);
  float f = gridFloor(p.xz + vec2(uGA.y * 0.5, 0.0), w) * uGB.w * uAsm;      // (so that at the start you look down the middle of a row of squares)
  vec4 clip = uProj * (uView * vec4(p, 1.0)); gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 0.9999999);
  vec3 c = uGridC.rgb * f + vec3(smoothstep(0.55, 1.5, f) * 0.75); c = vec3(0.002, 0.003, 0.005) + 1.0 - exp(-c * 1.35);      // (what is very bright turns white in the middle)
  gFace = vec4(0.0, 1.0, 0.0, 1.0); c = lightScene(p, vec3(0.0, 1.0, 0.0), 0.9, wave(p, c, dist));
  vec3 none = veiled(vec3(0.0), p, clip, true), through = clamp(veiled(vec3(1.0), p, clip, true) - none, 0.0, 1.0);      // (the haze, and how much of the floor comes through it: lines of light carry farther than walls do)
  o = vec4(mix(none + c * pow(through, vec3(0.5)) * exp(-dist / 380.0), uAwayC.rgb, awayAt(dist, false)) + (gh(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 200.0, 1.0);
}`;
  // what the floor mirrors: along each pixel's mirrored line of sight through the finished picture and its depths, for what that meets; where it leaves the picture, the blurred colour at its edge
  const MIRROR = `#version 300 es
precision highp float; uniform sampler2D uTex, uHot; uniform highp sampler2D uDepth; uniform mat4 uView, uProj; uniform vec3 uEye; uniform vec2 uNF;
` + HEAD + `in vec2 vUv; out vec4 o;
float lin(float z){ return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (z * 2.0 - 1.0) * (uNF.y - uNF.x)); }
vec3 see(vec3 p){ vec4 c = uProj * (uView * vec4(p, 1.0)); return vec3(c.xy / c.w * 0.5 + 0.5, c.w); }
void main(){
  vec4 was = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); o = was; float z = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r; if (z > 0.9999998) return;
  vec2 q = vUv * 2.0 - 1.0; vec3 D = uF + uR * q.x + uU * q.y; float t0 = lin(z); vec3 p = uEye + D * t0; float dist = length(p - uEye), t1 = (uGA.x - uEye.y) / min(D.y, -1e-6); if (abs(t0 - t1) > 0.03 + 0.004 * t0 + 0.00002 * t0 * t0) return; p = uEye + D * t1;
  vec3 d = normalize(D), sum = vec3(0.0); float jit = gh(gl_FragCoord.xy + 0.5), res = float(textureSize(uHot, 0).y), soft = 0.35; const int K = 3, M = 18;
  for (int i = 0; i < K; i++) { float a = (float(i) + jit) / float(K) * 2.0 - 1.0; vec3 n = normalize(vec3(a * soft * 0.004 * fract(jit * 7.0), 1.0, a * soft * 0.03)), r = reflect(d, n); r.y = max(r.y, 0.002); r = normalize(r);
    float t = 0.0, last = 0.0, step = (0.5 + 0.02 * dist) * (0.75 + 0.5 * jit); vec3 s = vec3(0.0); bool hit = false, out_ = false;
    for (int j = 0; j < M; j++) { last = t; t += step; step *= 1.42; s = see(p + r * t); if (s.z < 0.2 || s.y > 1.0 || s.x < 0.0 || s.x > 1.0) { out_ = true; break; } float at = lin(textureLod(uDepth, s.xy, 0.0).r); if (at < s.z - 0.02 && at > s.z - (t - last) * 1.3 - 0.8) { hit = true; break; } }
    vec3 c;
    if (hit) { float lo = last, hi = t; for (int j = 0; j < 5; j++) { float m = 0.5 * (lo + hi); vec3 e = see(p + r * m); if (lin(textureLod(uDepth, e.xy, 0.0).r) < e.z - 0.02) hi = m; else lo = m; } t = hi; s = see(p + r * t); }
    else { s = see(p + r * 2500.0); t = 900.0; }
    vec2 b = min(s.xy, 1.0 - s.xy); float in_ = s.z > 0.2 ? smoothstep(0.0, 0.05, min(b.x, b.y)) : 0.0, wide = (0.002 + soft * 0.012) * uProj[1][1] * res * t / (t + dist); vec2 at = clamp(s.z > 0.2 ? s.xy : vec2(0.5, 0.9), 0.002, 0.998); c = mix(textureLod(uHot, at, 5.0).rgb * 0.7, textureLod(uHot, at, log2(max(1.0, wide))).rgb, in_);
    sum += c * (0.035 + 0.965 * pow(1.0 - clamp(dot(r, n), 0.0, 1.0), 3.2)); }
  sum *= uGridC.w * 1.15 / float(K) * exp(-dist / 160.0); vec3 base = was.rgb; o = vec4(base + (1.0 - min(base, 1.0)) * (1.0 - exp(-sum)), was.a);
}`;

  function gridView(gl, {makePass, draw3, bind, eyeTo}) {
    let made = null; const progs = () => made = made || {under: makePass(VS, UNDER, NAMES), mirror: makePass(VS, MIRROR, NAMES)};
    const set = (U, P, S) => {
      gl.uniform4f(U.uGA, -1.6 - P.gflow, P.gfcell, P.gfwide, P.gfglow); gl.uniform4f(U.uGB, P.gffine, P.gfrun, S.gridT, P.gflit); gl.uniform4f(U.uGridC, ...P.gfrgb, P.gfshine);
    };
    return {
      // setU: the engine's own, for what its shaders share (scan, lasers, lamps, haze)
      under({P, S, c, fovy, w, h, setU, vao}) {
        const {under} = progs(); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.ALWAYS); gl.depthMask(true); gl.disable(gl.BLEND);
        gl.useProgram(under.prog); setU(under.U); eyeTo(under.U, c, fovy, w / h); set(under.U, P, S); gl.bindVertexArray(vao); draw3(); gl.bindVertexArray(null); gl.depthFunc(gl.LESS);
      },
      // drawn into the picture that is bound; the finished one, its bright copy and its depths are on units 3, 5 and 4
      mirror({P, S, c, fovy, w, h}) {
        const {mirror} = progs(), U = mirror.U; gl.useProgram(mirror.prog); eyeTo(U, c, fovy, w / h); set(U, P, S); gl.uniform1i(U.uTex, 3); gl.uniform1i(U.uDepth, 4); gl.uniform1i(U.uHot, 5); draw3();
      },
    };
  }
  globalThis.SplatTide = Object.assign(globalThis.SplatTide || {}, {gridView});
})();
