/* Splat Tide: the Grid Highway. The road, its traffic and the terraces beside it are built by highway.js (place: 'grid'); this file draws what they stand in: an endless floor of
   black glass with a grid of light on it, the clouds and the glow on the horizon, and far off a skyline with a tower, which the road heads for. All of it is worked out for every pixel
   from where the camera is, so there is nothing to build, it goes on for ever, and everything about it can be changed while you drive.

   engine.js asks for three things (gridView): under(), drawn before anything else: the sky, the floor (which leaves its depths) and the dark bodies of the terraces; mirror(), drawn once
   the picture is finished: what the floor mirrors; and low(), how far below the road the floor lies. */
'use strict';
(() => {
  const NAMES = ['uF', 'uR', 'uU', 'uNF', 'uGA', 'uGB', 'uGC', 'uGD', 'uGridC', 'uSkyC', 'uGridHot', 'uTex', 'uHot', 'uDepth', 'uEye'];
  // uGA: the floor's height, how wide a cell is, how thick its lines are, their glow; uGB: how much there is of the fine lines, the circuits, the nodes, the pulses; uGC: the pulses' clock, the clouds' clock,
  // how bright the clouds are, the horizon; uGD: the tower, the skyline, how strongly the floor mirrors, how blurred
  const HEAD = `uniform vec4 uGA, uGB, uGC, uGD; uniform vec3 uGridC, uSkyC; uniform vec3 uF, uR, uU;
float gh(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }
float gfbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * gn(p); p = mat2(1.62, 1.18, -1.18, 1.62) * p + 7.3; a *= 0.5; } return s; }
vec3 gridHot(vec3 c, float m){ return c * m + vec3(1.0) * smoothstep(0.55, 1.5, m) * 0.75; }      // (what is very bright turns white in the middle)
float gbox(vec2 p, vec2 lo, vec2 hi, float px){ vec2 a = smoothstep(lo - px, lo + px, p) * smoothstep(hi + px, hi - px, p); return a.x * a.y; }
// clouds: a ceiling of them far overhead, lit from below by whatever glows on the horizon. x: how much light, y: how thick
vec2 clouds(vec3 d, float lean){
  vec2 q = d.xz / (max(d.y, 0.0) + 0.16) * 0.95; q += vec2(0.012, 0.03) * uGC.y; vec2 w = vec2(gfbm(q * 0.8 + 3.1), gfbm(q * 0.8 + 17.7)) - 0.5;
  float n = gfbm(q * vec2(0.75, 1.0) + w * 2.1), m = gfbm(q * vec2(0.75, 1.0) + w * 2.1 + vec2(0.0, 0.16)), thick = smoothstep(0.34, 0.72, n);
  return vec2(clamp(0.45 + (n - m) * 4.5, 0.0, 1.4) * thick, thick); }
// the sky in the direction d. px: how wide a pixel is there
vec3 gridSky(vec3 d, float px){
  float l = length(d.xz), e = d.y / max(l, 1e-4), az = atan(d.x, -d.z), up = max(e, 0.0), lean = exp(-az * az * 2.2), about = exp(-az * az * 22.0);      // (e: how high it is, az: how far from straight on)
  float near = exp(-up * 5.5) * (0.35 + 0.65 * lean) + 0.5 * about * exp(-up * 2.6); vec2 c = clouds(d, lean); float open = smoothstep(0.015, 0.2, up);
  vec3 col = uSkyC * (0.012 + 0.05 * exp(-up * 2.2) + 0.2 * exp(-up * 8.0) * uGC.w * (0.4 + 0.6 * lean));
  col = mix(col, col * 0.4 + uSkyC * c.x * (0.13 + 0.95 * near), clamp(uGC.z, 0.0, 1.0) * open * mix(0.55, 1.0, c.y)) + uSkyC * c.x * max(uGC.z - 1.0, 0.0) * 0.5 * near * open;
  float band = exp(-up * 38.0) * (0.25 + 0.75 * lean) + 0.9 * exp(-up * 110.0) + about * exp(-up * 11.0) * 0.75 * step(0.001, uGD.x); col += gridHot(uGridC, 1.0) * 0.6 * band * uGC.w;
  // a low skyline all round, two rows of it, the nearer one darker
  if (uGD.y > 0.0) for (int r = 0; r < 2; r++) {
    float k = float(r), wide = 0.026 - 0.009 * (1.0 - k), a = az / wide + k * 7.0, i = floor(a), f = fract(a), n = gh(vec2(i + 40.0, 3.0 + k)), h = (0.006 + 0.05 * n * n * n + 0.012 * gn(vec2(i * 0.21, 9.0 + k))) * (0.6 + 0.5 * k) * uGD.y, p = px / wide, in_ = smoothstep(0.02 - p, 0.02 + p, f) * smoothstep(0.98 + p, 0.98 - p, f), body = in_ * smoothstep(h + px, h - px, e);
    vec2 cell = vec2(f * 9.0, e / 0.0021), g = floor(cell); float win = step(0.72, gh(g + i * 13.0 + k * 91.0)) * smoothstep(0.0021, 0.0004, px * 0.7) * step(0.0, e) * step(e, h * 0.9), rim = in_ * smoothstep(px * 1.6, 0.0, abs(e - h));
    col = mix(col, uSkyC * 0.014 + uGridC * (win * 0.5 + 0.035 * exp(-up * 60.0)), body * 0.94) + uGridC * rim * (0.12 + 0.3 * step(0.8, n)); }
  // the tower: two blades that lean toward each other with light between them, a ring round the top, and stepped wings at its foot
  if (uGD.x > 0.0 && abs(az) < 0.75) {
    vec2 q = vec2(az, e) / uGD.x; float p = px / uGD.x, ax = abs(q.x), y = q.y, H = 0.43, t = clamp(y / H, 0.0, 1.0);
    for (int i = 5; i >= 0; i--) { float k = float(i), x0 = 0.055 + 0.046 * k, h = (0.092 - 0.013 * k) * (0.82 + 0.36 * gh(vec2(k, 5.0))), in_ = gbox(vec2(ax, y), vec2(x0, -1.0), vec2(x0 + 0.043, h), p), slit = smoothstep(0.35, 0.5, abs(fract((ax - x0) / 0.0086) - 0.5)) * smoothstep(0.004, 0.0012, p) * step(0.35, gh(vec2(floor((ax - x0) / 0.0086) + k * 9.0, floor(y / 0.013))));
      col = mix(col, uSkyC * 0.012 + uGridC * (slit * 0.42 * step(y, h - 0.005) + 0.06 * exp(-y * 30.0)), in_ * step(0.0, y)) + uGridC * 0.75 * in_ * smoothstep(p * 1.5, 0.0, abs(y - h + p)); }
    float outer = mix(0.062, 0.017, pow(t, 0.62)) - 0.008 * smoothstep(0.6, 0.62, t) , gap = mix(0.0075, 0.0024, t), in_ = smoothstep(outer + p, outer - p, ax) * smoothstep(H + p, H - p, y + ax * 2.6) * step(0.0, y), blade = in_ * smoothstep(gap - p, gap + p, ax);
    float ribs = smoothstep(0.3, 0.5, abs(fract(ax / outer * 5.0) - 0.5)) * step(0.45, gh(vec2(floor(ax / outer * 5.0) + step(0.0, q.x) * 7.0, floor(y / 0.021)))) * smoothstep(0.006, 0.0015, p), edge = smoothstep(p * 1.8, 0.0, abs(ax - outer)) * step(y, H) * step(0.0, y);
    col = mix(col, uSkyC * (0.012 + 0.05 * smoothstep(0.0, outer, ax)) + uGridC * (ribs * 0.3 * (1.0 - 0.6 * t) + 0.12 * exp(-y * 16.0)), blade) + uGridC * edge * 0.45;
    float seam = smoothstep(gap + p, gap - p, ax) * step(0.0, y) * step(y, H * 0.985), halo = exp(-max(ax - gap, 0.0) * 75.0) * step(0.0, y) * smoothstep(H * 1.02, H * 0.7, y); col += gridHot(uGridC, 1.15) * seam * (0.7 + 0.25 * sin(y * 90.0 - uGC.x * 5.0)) + uGridC * halo * 0.4;
    vec2 o = vec2(q.x / 0.052, (y - H * 0.84) / 0.0105); float ring = abs(length(o) - 1.0) / max(length(vec2(o.x / 0.052, o.y / 0.0105) / max(length(o), 1e-3)), 1e-3), hide = o.y > 0.0 ? 1.0 - blade : 1.0; col += gridHot(uGridC, 1.2) * smoothstep(0.0011 + p, 0.0011 - p, ring) * hide + uGridC * 0.25 * exp(-ring * 190.0) * hide;
  }
  return col; }
`;
  const FLOOR = `
// how much of a pixel that is w wide a line covers whose middle is x away; far off, where a pixel holds several, the share of the ground they cover
float cover(float x, float half_, float w, float cell){ float k = clamp((half_ + 0.5 * w - x) / max(w, 1e-5), 0.0, 1.0) * min(1.0, 2.0 * half_ / max(w, 1e-5)); return mix(k, 2.0 * half_ / cell, smoothstep(0.25, 0.8, w / cell)); }
float halo(float x, float r, float w, float cell){ return mix(exp(-x / r), 2.0 * r / cell * (1.0 - exp(-0.5 * cell / r)), smoothstep(0.25, 0.9, w / cell)); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 e = b - a, q = p - a; return length(q - e * clamp(dot(q, e) / max(dot(e, e), 1e-6), 0.0, 1.0)); }
// light that runs along the lines across 'a': where it is on each of them, a head with a tail
float runner(float a, float s, float cell, float t, float way){ float i = floor(a / cell + 0.5), h = gh(vec2(mod(i, 480.0) + way * 57.0, 3.0)), h2_ = gh(vec2(mod(i, 480.0) + way * 57.0, 11.0)), dir = h2_ > 0.5 ? 1.0 : -1.0, L = 240.0, x = fract((s * dir - t * (22.0 + 46.0 * h)) / L + h * 7.0) * L; return step(h2_ * 2.0 - floor(h2_ * 2.0), uGB.w) * (exp(-(L - x) / 16.0) + exp(-x / 0.5)); }
vec3 gridFloor(vec2 g, vec2 w, float far){
  float C = uGA.y, half_ = 0.5 * uGA.z, n = 960.0 / C; vec2 m = abs(fract(g / C - 0.5) - 0.5) * C, cell = floor(g / C), id = vec2(cell.x, mod(cell.y, n)); float px = max(w.x, w.y);
  // nodes: a ring where two lines cross
  float rad = min(C * 0.045, 1.4) + half_, r = length(m), ww = max(px, 1e-4), big = smoothstep(0.35, 0.12, ww / rad), node = uGB.z * big, keep = 1.0 - node * smoothstep(rad + ww, rad - ww, r), ring = node * (smoothstep(half_ * 0.55 + 0.7 * ww, half_ * 0.55 - 0.4 * ww, abs(r - rad)) + 0.7 * smoothstep(rad * 0.34 + ww, rad * 0.34 - ww, r));
  vec2 line = vec2(cover(m.x, half_, w.x, C), cover(m.y, half_, w.y, C)), glow = uGA.w * vec2(halo(m.x, C * 0.035, w.x, C), halo(m.y, C * 0.035, w.y, C));
  vec2 run = uGB.w > 0.0 ? vec2(runner(g.x, g.y, C, uGC.x, 0.0), runner(g.y, g.x, C, uGC.x, 1.0)) * smoothstep(0.9, 0.2, w / C) : vec2(0.0);
  float s = max(line.x, line.y) * 1.25 * keep + ring * 1.3 + (glow.x + glow.y) * 0.34; s += dot(run, line) * 2.2 * keep + dot(run, exp(-m / (C * 0.05))) * 0.7;
  // fine lines, four to a cell, and the circuits printed between them
  float F = C * 0.25; vec2 f = abs(fract(g / F - 0.5) - 0.5) * F; float fine = max(cover(f.x, 0.035 + half_ * 0.12, w.x, F), cover(f.y, 0.035 + half_ * 0.12, w.y, F)); s += uGB.x * (fine * 0.4 + 0.02);
  if (uGB.y > 0.0) { vec2 u = fract(g / C); float best = 9.0, dot_ = 9.0, fw = ww / C;
    for (int k = 0; k < 3; k++) { vec4 h = vec4(gh(id + float(k) * 17.0), gh(id.yx + 5.0 + float(k) * 11.0), gh(id + 41.0 + float(k) * 7.0), gh(id.yx + 71.0 + float(k) * 3.0)); if (h.w > uGB.y) continue; vec2 q = h.z > 0.5 ? u : u.yx; if (h.x > 0.5) q.x = 1.0 - q.x;
      float a = (1.0 + floor(h.y * 7.0)) / 8.0, b = (2.0 + floor(h.x * 97.0 - floor(h.x * 97.0) + h.z * 4.0)) / 8.0, c = (1.0 + floor(fract(h.z * 31.0) * 7.0)) / 8.0, sg = sign(c - a + 0.001), bev = min(0.0625, abs(c - a) * 0.5); vec2 A = vec2(0.0, a), B = vec2(b - bev, a), D = vec2(b, a + sg * bev), E = vec2(b, c);
      best = min(best, min(seg(q, A, B), min(seg(q, B, D), seg(q, D, E)))); dot_ = min(dot_, length(q - E)); }
    float t = 0.0022 + half_ / C * 0.12, on = clamp((t + 0.5 * fw - best) / max(fw, 1e-6), 0.0, 1.0) * min(1.0, 2.0 * t / fw), end = smoothstep(0.004 + 0.8 * fw, 0.004 - 0.4 * fw, abs(dot_ - 0.0135)); s += (max(on, end) * 0.62 + 0.05 * exp(-best * 60.0)) * smoothstep(0.09, 0.02, fw); }
  return vec3(s, max(line.x, line.y), px); }
`;
  const VS = `#version 300 es
out vec2 vUv; void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const UNDER = `#version 300 es
precision highp float; precision highp int;
uniform mat4 uView, uProj; uniform vec2 uViewport; uniform float uFocal, uUnit, uTime, uAsm; uniform float uGridHot;
//#include copy
//#include wave
//#include veil
` + HEAD + FLOOR + `in vec2 vUv; out vec4 o;
void main(){
  vec2 q = vUv * 2.0 - 1.0; vec3 D = uF + uR * q.x + uU * q.y, d = normalize(D); float px = 2.0 * length(uU) / uViewport.y, noise = (gh(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 200.0;
  vec4 back = vec4(0.0, 0.0, 0.0, 1.0); if (uVeilK.x > 0.5) back = textureLod(uVeil, vec3(vUv, 1.0), 0.0);
  float down = uGA.x - uCam.y, t = down / min(D.y, -1e-6); vec3 p = uCam + D * t;
  if (D.y > -1e-5 || down > -0.05 || t > 2900.0 * uUnit) { vec3 s = gridSky(d, px); gl_FragDepth = 1.0; s = s * pow(back.a, 0.4) + back.rgb; o = vec4(mix(s, uAwayC.rgb, uAwayC.a) + noise, 1.0); return; }
  // how far one pixel to the side and one up move the spot on the floor
  vec3 ex = uR * 2.0 / uViewport.x, ey = uU * 2.0 / uViewport.y, jx = t * (ex - D * ex.y / D.y), jy = t * (ey - D * ey.y / D.y); vec2 w = abs(jx.xz) + abs(jy.xz); float dist = length(p - uCam);
  vec3 f = gridFloor(p.xz + vec2(uGA.y > 13.0 ? uGA.y * 0.5 : 0.0, 0.0), w, dist);      // (so that you look down the middle of a row of cells)
  vec4 clip = uProj * (uView * vec4(p, 1.0)); gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 0.9999999);
  vec3 c = gridHot(uGridC, f.x * uGridHot * uAsm); gFace = vec4(0.0, 1.0, 0.0, 1.0); vec3 base = uSkyC * 0.006;
  c = 1.0 - exp(-c * 1.35); vec3 lit = lightScene(p, vec3(0.0, 1.0, 0.0), 0.9, wave(p, base + c, dist));
  vec3 v = veiled(lit, p, clip, true); o = vec4(mix(v, uAwayC.rgb, awayAt(dist, false)) + noise, 1.0);
}`;
  // the bodies of the terraces: black glass that shows a little of the horizon in its sides
  const BODY_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aAt;
uniform mat4 uView, uProj; uniform float uUnit, uAsm;
//#include copy
out vec3 vP; out float vH;
void main(){ vH = aAt.y; vP = placed(aAt); vP.y -= (1.0 - uAsm) * (1.0 - uAsm) * 60.0 * uUnit; gl_Position = uProj * (uView * vec4(vP, 1.0)); }`;
  const BODY = `#version 300 es
precision highp float; precision highp int;
uniform mat4 uView, uProj; uniform vec2 uViewport; uniform float uFocal, uUnit, uTime;
//#include copy
//#include wave
//#include veil
` + HEAD + `in vec3 vP; in float vH; out vec4 o;
void main(){
  vec3 n = normalize(cross(dFdx(vP), dFdy(vP))), to = vP - uCam; float dist = length(to); vec3 d = to / dist; if (dot(n, d) > 0.0) n = -n; vec3 r = reflect(d, n); float f = 0.04 + 0.96 * pow(1.0 - max(dot(-d, n), 0.0), 4.0), e = max(r.y, 0.0) / max(length(r.xz), 1e-3);
  vec3 c = uSkyC * (0.006 + f * (0.03 + 0.4 * exp(-e * 7.0) * uGC.w)) + uGridC * 0.05 * exp(-max(vP.y - uGA.x, 0.0) * 0.35) * (1.0 - abs(n.y)); if (n.y > 0.5) c += uSkyC * 0.012;
  gFace = vec4(n, 1.0); c = lightScene(vP, n, 0.9, wave(vP, c, dist)); vec4 clip = uProj * (uView * vec4(vP, 1.0)); o = vec4(mix(veiled(c, vP, clip, false), uAwayC.rgb, awayAt(dist, false)), 1.0);
}`;
  // what the floor mirrors: along each pixel's mirrored line of sight through the finished picture and its depths, for what that meets; where it leaves the picture, the sky itself
  const MIRROR = `#version 300 es
precision highp float; uniform sampler2D uTex, uHot; uniform highp sampler2D uDepth; uniform mat4 uView, uProj; uniform vec3 uEye; uniform vec2 uNF;
` + HEAD + `in vec2 vUv; out vec4 o;
float lin(float z){ return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (z * 2.0 - 1.0) * (uNF.y - uNF.x)); }
vec3 see(vec3 p){ vec4 c = uProj * (uView * vec4(p, 1.0)); return vec3(c.xy / c.w * 0.5 + 0.5, c.w); }
void main(){
  vec4 was = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); o = was; float z = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r; if (z > 0.9999998) return;
  vec2 q = vUv * 2.0 - 1.0; vec3 D = uF + uR * q.x + uU * q.y; float t0 = lin(z); vec3 p = uEye + D * t0; float dist = length(p - uEye), t1 = (uGA.x - uEye.y) / min(D.y, -1e-6); if (abs(t0 - t1) > 0.03 + 0.004 * t0 + 0.00002 * t0 * t0) return; p = uEye + D * t1;
  vec3 d = normalize(D), sum = vec3(0.0); float jit = gh(gl_FragCoord.xy + 0.5), res = float(textureSize(uHot, 0).y), soft = uGD.w; const int K = 3, M = 18;
  for (int i = 0; i < K; i++) { float a = (float(i) + jit) / float(K) * 2.0 - 1.0; vec3 n = normalize(vec3(a * soft * 0.004 * fract(jit * 7.0), 1.0, a * soft * 0.03)), r = reflect(d, n); r.y = max(r.y, 0.002); r = normalize(r);
    float t = 0.0, last = 0.0, step = (0.5 + 0.02 * dist) * (0.75 + 0.5 * jit); vec3 s = vec3(0.0); bool hit = false, out_ = false;
    for (int j = 0; j < M; j++) { last = t; t += step; step *= 1.42; s = see(p + r * t); if (s.z < 0.2 || s.y > 1.0 || s.x < 0.0 || s.x > 1.0) { out_ = true; break; } float at = lin(textureLod(uDepth, s.xy, 0.0).r); if (at < s.z - 0.02 && at > s.z - (t - last) * 1.3 - 0.8) { hit = true; break; } }
    vec3 c = gridSky(r, 0.004) * 0.8;
    if (hit) { float lo = last, hi = t; for (int j = 0; j < 5; j++) { float m = 0.5 * (lo + hi); vec3 e = see(p + r * m); if (lin(textureLod(uDepth, e.xy, 0.0).r) < e.z - 0.02) hi = m; else lo = m; } t = hi; s = see(p + r * t); }
    else { s = see(p + r * 2500.0); t = 900.0; }
    vec2 b = min(s.xy, 1.0 - s.xy); float in_ = s.z > 0.2 ? smoothstep(0.0, 0.05, min(b.x, b.y)) : 0.0, wide = (0.002 + soft * 0.012) * uProj[1][1] * res * t / (t + dist); c = mix(c, textureLod(uHot, clamp(s.xy, 0.002, 0.998), log2(max(1.0, wide))).rgb, in_);
    sum += c * (0.035 + 0.965 * pow(1.0 - clamp(dot(r, n), 0.0, 1.0), 3.2)); }
  sum *= uGD.z * 1.15 / float(K); vec3 base = was.rgb; o = vec4(base + (1.0 - min(base, 1.0)) * (1.0 - exp(-sum)), was.a);
}`;

  const PERIOD = 960;
  function gridView(gl, {makePass, draw3, bind, eyeTo}) {
    let made = null; const progs = () => made = made || {under: makePass(VS, UNDER, NAMES), body: makePass(BODY_VS, BODY, NAMES), mirror: makePass(VS, MIRROR, NAMES)};
    const low = (scene, P) => scene.store.grid.bare ? 0.03 : P.gridlow, high = (scene, P) => -1.6 - low(scene, P);
    const mood = (U, scene, P, S) => {
      gl.uniform4f(U.uGA, high(scene, P), P.gridcell, P.gridwide, P.gridglow); gl.uniform4f(U.uGB, P.gridfine, P.gridchip, P.gridnode, P.gridrun); gl.uniform4f(U.uGC, S.gridT, S.cloudT, P.gridcloud, P.gridhor);
      gl.uniform4f(U.uGD, P.gridtower, P.gridline, P.gridshine, P.gridsoft); gl.uniform3fv(U.uGridC, P.gridrgb); gl.uniform3fv(U.uSkyC, P.gridskyrgb); gl.uniform1f(U.uGridHot, P.gridlit);
    };
    return {
      low,
      // setU, put: the engine's own, for what its shaders share (scan, lasers, lamps, haze). copies: where the scene is repeated, already lowered to the floor
      under({scene, P, S, c, fovy, w, h, setU, put, copies, vao}) {
        const {under, body} = progs(); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.ALWAYS); gl.depthMask(true); gl.disable(gl.BLEND);
        gl.useProgram(under.prog); setU(under.U); eyeTo(under.U, c, fovy, w / h); mood(under.U, scene, P, S); gl.bindVertexArray(vao); draw3(); gl.depthFunc(gl.LESS);
        const A = scene.store.towers; if (P.gridas === 'none' || P.linethru === 'on' || !A.idx.length) return;
        if (!scene.bodies) { const v = gl.createVertexArray(), b = [gl.createBuffer(), gl.createBuffer()]; gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b[0]); gl.bufferData(gl.ARRAY_BUFFER, A.pos, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b[1]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, A.idx, gl.STATIC_DRAW); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); scene.bodies = {vao: v, n: A.idx.length, dispose() { b.forEach(q => gl.deleteBuffer(q)); gl.deleteVertexArray(v); }}; }
        gl.useProgram(body.prog); setU(body.U); mood(body.U, scene, P, S); gl.bindVertexArray(scene.bodies.vao); for (const q of copies) if (q.part !== 'sky') { put(body.U, q); gl.drawElements(gl.TRIANGLES, scene.bodies.n, gl.UNSIGNED_INT, 0); } gl.bindVertexArray(null);
      },
      // drawn into the picture that is bound; the finished one, its bright copy and its depths are on units 3, 5 and 4
      mirror({scene, P, S, c, fovy, w, h}) {
        const {mirror} = progs(), U = mirror.U; gl.useProgram(mirror.prog); eyeTo(U, c, fovy, w / h); mood(U, scene, P, S); gl.uniform1i(U.uTex, 3); gl.uniform1i(U.uDepth, 4); gl.uniform1i(U.uHot, 5); draw3();
      },
    };
  }
  globalThis.SplatTide = Object.assign(globalThis.SplatTide || {}, {gridView, GRID_LONG: PERIOD});
})();
