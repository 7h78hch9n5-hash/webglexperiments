'use strict';
/* Neon Field, the glass in front of the lens and the slow shutter. The splitter lens is Splat Tide's (experiments/splat-tide/src/engine.js: ghostProg, lensProg,
 * lensSoft, splitProg, GLASSES), copied as it is: a change to the look of a glass belongs in both. It works on the finished picture. */
const NL_HEAD = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o;
`;
// each glass in its own measure, as shares of the picture's height: how far it bends, how long it smears, how far it takes things out of focus, how wide the edge of the clear middle is
const NL_GLASSES = {
zoom: {kind: 1, bend: 0.22, blur: 0.38, soft: 0.026, edge: 0.3, spec: 0.3, shape: 0},
line: {kind: 2, bend: 0.06, blur: 0.26, soft: 0.003, edge: 0.16, spec: 0.55, shape: 2},
again: {kind: 3, bend: 0.23, blur: 0.012, soft: 0.006, edge: 0.18, spec: 0.35, shape: 0},
facets: {kind: 4, bend: 0.2, blur: 0.003, soft: 0, edge: 0.004, spec: 0.3, shape: 1},
swirl: {kind: 5, bend: 0, blur: 0.17, soft: 0.002, edge: 0.34, spec: 0.5, shape: 0},
ring: {kind: 6, bend: 0.042, blur: 0, soft: 0.003, edge: 0.14, spec: 0.95, shape: 0},
bubble: {kind: 7, bend: 0.7, blur: 0.12, soft: 0.004, edge: 0.3, spec: 0.5, shape: 0}
};
const NL_MASK = `uniform float uClear, uEdge, uShape, uAng, uAsp; uniform vec2 uMid;
float lensOut(vec2 q){      // how far outside the clear middle: round, square, a band along the streaks or a band across them
  vec2 d = vec2(cos(uAng), sin(uAng));
  return (uShape < 0.5 ? length(q) : uShape < 1.5 ? max(abs(q.x), abs(q.y)) : uShape < 2.5 ? abs(d.x * q.y - d.y * q.x) : abs(dot(q, d))) - uClear; }
float lensMask(vec2 q){ return smoothstep(0.0, max(uEdge, 0.002), lensOut(q)); }
float jitter(){ return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }      // (the looks lie a little differently for each spot, so no steps show)
vec4 lensTap(sampler2D tex, vec2 p){ p = (p + uMid) / vec2(uAsp, 1.0) + 0.5; return texture(tex, 1.0 - abs(1.0 - mod(p, 2.0))); }
float lit(vec3 c){ float l = dot(c, vec3(0.3, 0.59, 0.11)); return l * l; }`;
const NL_GHOST = NL_HEAD + `uniform sampler2D uTex; uniform float uSides, uAng, uOff, uFringe, uTurn, uAsp, uZoom;
void main(){
  vec4 sum = vec4(0.0);
  for (int k = 0; k < 6; k++) {
    if (float(k) >= uSides) break;
    float a = uAng + 6.2831853 * float(k) / uSides, tr = uTurn * (mod(float(k), 2.0) < 0.5 ? 1.0 : -1.0);
    vec2 d = vec2(cos(a), sin(a)), q = (vUv - 0.5) * vec2(uAsp, 1.0) * uZoom; q = mat2(cos(tr), sin(tr), -sin(tr), cos(tr)) * q;
    vec4 c = vec4(0.0), w = vec4(0.0);
    for (int i = 0; i < 14; i++) {
      float t = (float(i) + 0.5) / 14.0; vec4 m = vec4(max(vec3(0.0), 1.0 - abs(t - vec3(0.17, 0.5, 0.83)) * vec3(3.0)), 1.0);
      vec2 p = (q - d * (uOff + (t - 0.5) * uFringe)) / vec2(uAsp, 1.0) + 0.5; p = 1.0 - abs(1.0 - mod(p, 2.0));      // (past the edge of the picture it runs back in, as a mirror)
      c += texture(uTex, p) * m; w += m;
    }
    sum += c / w;
  }
  o = sum / pow(uSides, 0.65); }`;
const NL_LENS = NL_HEAD + `uniform sampler2D uTex; uniform float uKind, uSides, uLen, uBlur, uSpec, uTurn, uAmt, uRib; ${NL_MASK}
float rnd(float n){ return fract(sin(n * 91.345 + 4.7) * 47453.5453); }
float wavy(float x){ float i = floor(x), f = x - i; return mix(rnd(i), rnd(i + 1.0), f * f * (3.0 - 2.0 * f)); }
vec2 spin(vec2 q, float a){ return vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a)); }
void main(){
  vec4 plain = texture(uTex, vUv); vec2 q = (vUv - 0.5) * vec2(uAsp, 1.0) - uMid, d = vec2(cos(uAng), sin(uAng));
  float r = length(q), m = lensMask(q), far = max(lensOut(q), 0.0), n = max(uSides, 3.0), glint = 0.0; vec4 fw = vec4(0.0); vec2 fs[4];
  if (uKind > 3.5 && uKind < 4.5) {      // cut glass: a flat middle with n straight sides, and two rounds of facets, each showing what lies further in. At a seam the two sides run into each other over uEdge
    float s1 = -9.0, s2 = -9.0, i1 = 0.0, i2 = 0.0, W = max(uEdge, 1.5 / float(textureSize(uTex, 0).y));
    for (int i = 0; i < 12; i++) { if (float(i) >= n) break; float a = uAng + 6.2831853 * float(i) / n, s = dot(q, vec2(cos(a), sin(a)));
      if (s > s1) { s2 = s1; i2 = i1; s1 = s; i1 = float(i); } else if (s > s2) { s2 = s; i2 = float(i); } }
    float seam = (s1 - s2) / (2.0 * sin(3.14159265 / n)), k2 = 0.5 * (1.0 - smoothstep(0.0, W, seam)), R2 = uClear + 0.21, o2 = smoothstep(-W, W, s1 - R2);
    m = smoothstep(-W, W, s1 - uClear); fw = vec4((1.0 - k2) * (1.0 - o2), k2 * (1.0 - o2), (1.0 - k2) * o2, k2 * o2);
    for (int j = 0; j < 4; j++) { float i = (j & 1) == 0 ? i1 : i2, ring = j > 1 ? 1.0 : 0.0, a = uAng + 6.2831853 * i / n + (rnd(i * 2.0 + ring) - 0.5) * 0.3; fs[j] = vec2(cos(a), sin(a)) * uLen * (1.0 + 0.8 * ring) * (0.85 + 0.3 * rnd(i + 9.0 * ring)); }
    float px = 1.0 / float(textureSize(uTex, 0).y), near = min(min(abs(s1 - uClear), abs(s1 - R2)), s1 > uClear ? seam : 9.0); glint = 1.0 - smoothstep(0.4 * px, 2.0 * px, near);
  }
  if (m * uAmt < 0.002 && uKind < 6.5) { o = plain; return; }
  // no glass is even: from line to line it draws the light out more or less, which leaves fine hairs in the streaks
  float cross = uKind > 4.5 && uKind < 5.5 ? r * 90.0 : uKind > 1.5 && uKind < 3.5 ? (d.x * q.y - d.y * q.x) * 110.0 + 300.0 : (atan(q.y, q.x) + 4.0) * 45.0;
  float rib = mix(1.0, 0.25 + 0.9 * wavy(cross) + 0.6 * wavy(cross * 3.7 + 9.0), uRib), B = uBlur * m * rib, fringe = uSpec * 0.022 * m, share = min(uSpec, 1.0);
  float x = clamp(far / 0.75, 0.0, 1.5), jit = jitter(); vec4 sum = vec4(0.0), w = vec4(0.0);
  for (int i = 0; i < 48; i++) {
    float t = (float(i) + jit) / 48.0, u = t - 0.5, kw = 1.0; vec2 p; vec3 at = vec3(t);
    if (uKind < 1.5) { p = q * (1.0 - uLen * m) * (1.0 - t * min(B + fringe, 0.95)); kw = 1.0 - 0.75 * t; }
    else if (uKind < 2.5) { p = q - d * (uLen * m * rib + u * (B + fringe)); kw = 1.0 - 3.0 * u * u; }
    else if (uKind < 3.5) {      // copy after copy to both sides, fainter with each
      float all = 2.0 * max(uSides, 1.0) + 1.0, k = floor(t * all) - max(uSides, 1.0), in1 = fract(t * all); at = vec3(in1); kw = 1.0 / (1.0 + 0.6 * abs(k));
      p = q - d * (k * uLen + (in1 - 0.5) * (B + fringe) * min(abs(k), 1.5));
    } else if (uKind < 4.5) {
      int j = i & 3; if (fw[j] < 0.004) continue; float in1 = (floor(float(i) / 4.0) + jit) / 12.0 - 0.5; at = vec3(in1 + 0.5); kw = fw[j]; p = q - fs[j] * (1.0 + in1 * (B + fringe) / max(uLen, 0.02));
    } else if (uKind < 5.5) { p = spin(q, uTurn * x * mix(sqrt(x), 1.0, 0.4) + u * (B * (0.3 + x) + fringe / max(r, 0.1))); kw = 1.0 - 3.0 * u * u; }
    else if (uKind < 6.5) {      // a disc of looks, brighter toward its rim, its colours laid across it, and a faint second one beside it
      float a = float(i) * 2.39996 + jit * 6.2831853, g = sqrt(mix(0.12, 1.0, t)), two = (i & 3) == 0 ? 1.0 : 0.0; vec2 e = vec2(cos(a), sin(a)) * g; at = vec3(0.5 + 0.55 * dot(e, d));
      p = q - (e * (0.35 + 0.65 * rib) + d * two * 1.9) * uLen * m; kw = 1.0 - 0.45 * two;
    } else {      // a bubble: straight things bow round the middle and crowd together at the rim, where they also smear
      float rim = r / (0.5 * length(vec2(uAsp, 1.0))); vec2 e = q / max(r, 1e-4); p = q * mix(1.0 - 0.5 * uLen, 1.0 + 0.12 * uLen, rim * rim) + e * u * (B * x + fringe) + vec2(-e.y, e.x) * (fract(t * 7.0) - 0.5) * B * x * 0.35; kw = 1.0 - 2.0 * u * u;
    }
    vec4 c = lensTap(uTex, p); vec3 sp = exp(-(at - vec3(0.2, 0.5, 0.8)) * (at - vec3(0.2, 0.5, 0.8)) * 14.0) * 1.9;
    vec4 g = vec4(mix(vec3(1.0), sp, share), 1.0) * kw * (1.0 + 7.0 * lit(c.rgb));      // (lights leave stronger traces than walls)
    sum += c * g; w += g;
  }
  vec4 c = sum / max(w, 1e-4); c.rgb *= 1.0 + 0.45 * glint * (1.0 - smoothstep(0.006, 0.03, uEdge));
  o = mix(plain, c, (uKind > 2.5 && uKind < 4.5 ? m : uKind > 6.5 ? 1.0 : min(m * 20.0, 1.0)) * uAmt); }`;
const NL_SOFT = NL_HEAD + `uniform sampler2D uTex; uniform float uR, uAmt; ${NL_MASK}
void main(){
  vec2 q = (vUv - 0.5) * vec2(uAsp, 1.0) - uMid; float x = lensOut(q), R = uR * lensMask(q) * (0.55 + 0.75 * clamp(x / 0.6, 0.0, 1.0)) * uAmt; vec4 plain = texture(uTex, vUv);
  if (R * float(textureSize(uTex, 0).y) < 0.5) { o = plain; return; }
  vec4 sum = plain, w = vec4(1.0); float turn = jitter() * 6.2831853;
  for (int i = 0; i < 44; i++) { float a = float(i) * 2.39996 + turn, g = sqrt((float(i) + 0.5) / 44.0); vec4 c = lensTap(uTex, q + vec2(cos(a), sin(a)) * g * R); float k = (0.6 + 0.6 * g * g) * (1.0 + 9.0 * lit(c.rgb)); sum += c * k; w += k; }
  o = sum / w; }`;
const NL_SPLIT = NL_HEAD + `uniform sampler2D uTex, uGhost; uniform float uAmt, uWhere, uAng, uAsp;
void main(){
  vec2 q = (vUv - 0.5) * vec2(uAsp, 1.0); float m = 1.0;
  if (uWhere > 1.5) m = smoothstep(0.12, 0.5, length(vUv - 0.5));
  else if (uWhere > 0.5) m = smoothstep(-0.12, 0.2, dot(q, vec2(cos(uAng), sin(uAng))));
  m *= uAmt; vec4 a = texture(uTex, vUv), b = texture(uGhost, vUv);
  vec4 c = a * (1.0 - 0.45 * m) + b * 1.05 * m; o = vec4(max(c.rgb, 0.0), clamp(c.a, 0.0, 1.0)); }`;
const NL_BLUR = NL_HEAD + `uniform sampler2D uTex; uniform vec2 uDir;
void main() { vec4 c = texture(uTex, vUv) * .227; for (int i = 1; i < 5; i++) { float w = i == 1 ? .1946 : i == 2 ? .1216 : i == 3 ? .054 : .0162; c += (texture(uTex, vUv + uDir * float(i)) + texture(uTex, vUv - uDir * float(i))) * w; } o = c; }`;

/* The slow shutter: the light of many frames added up. NL_OPEN lets one more frame in (uK: its share); uBurn: how much more bright light counts than dim light, so
 * that a tube passing by leaves its line instead of vanishing in the average. NL_SHUT turns the sum back into light, with this moment's picture over it (uFlash). */
const NL_OPEN = NL_HEAD + `uniform sampler2D uTex, uPrev; uniform float uK, uBurn;
void main() { ivec2 q = ivec2(gl_FragCoord.xy); vec3 c = min(texelFetch(uTex, q, 0).rgb, vec3(30.0)); float m = max(c.r, max(c.g, c.b)); c *= pow(max(m, 1e-4), uBurn); o = vec4(uK > .9999 ? c : mix(texelFetch(uPrev, q, 0).rgb, c, uK), 1.0); }`;
const NL_SHUT = NL_HEAD + `uniform sampler2D uTex, uPrev; uniform float uFlash, uGain, uBurn;
void main() { ivec2 q = ivec2(gl_FragCoord.xy); vec3 c = texelFetch(uTex, q, 0).rgb; float m = max(c.r, max(c.g, c.b)); c *= pow(max(m, 1e-9), 1.0 / (1.0 + uBurn) - 1.0); if (uFlash > 0.0) c = mix(c, texelFetch(uPrev, q, 0).rgb, uFlash); o = vec4(c * uGain, 1.0); }`;
