'use strict';
/* Neon Field, the picture. Nothing is a mesh or a point cloud: there is a floor, and every bar is a straight glowing line whose light is worked out exactly:
 *   air()   the haze a bar lights up along a line of sight (an asinh along the bar, an atan along the line)
 *   onto()  the light a bar throws on a surface
 *   shine() its image in the wet floor, for a floor that is rough or rippled
 * The links between the bars are too many for that: they are drawn as lines (LINK), once as seen and once upside down for the floor, and their
 * glow in the haze is a wide blur of a small copy (BLUR).
 * Order each frame: FLOOR (how far each line of sight goes) -> HAZE (small; direct and mirrored) -> CORES (the tubes) -> LINKS -> LIGHT (all together) ->
 * TRAILS -> FILM. All in linear light; metres; y is up and the camera looks along +z. */
const NF_HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2D;
uniform vec3 uCam, uRight, uUp, uFwd;   // the camera
uniform vec2 uLens;                     // half the picture's width and height at a distance of 1
uniform vec2 uRes; uniform float uT;
vec3 look(vec2 uv) { vec2 q = (uv * 2.0 - 1.0) * uLens; return normalize(uFwd + uRight * q.x + uUp * q.y); }
`;
const NF_BARS = `
uniform sampler2D uBars; uniform int uN;   // a row per bar: [one end, brightness] [other end, radius] [colour]
uniform sampler3D uNoise;
uniform float uThick, uPatch, uLow; uniform vec3 uDrift;
float dens(vec3 p) {                        // how thick the haze is there, 1 = even
  float n = texture(uNoise, p * vec3(.05, .09, .05) + uDrift).r * .65 + texture(uNoise, p * vec3(.16, .24, .16) + uDrift * 2.3).r * .35;
  float k = mix(1.0, smoothstep(.28, .72, n) * 2.0, uPatch);
  return k * mix(1.0, exp(-max(p.y, 0.0) * .55) * 1.9, uLow);
}
float ash(float x) { return sign(x) * log(abs(x) + sqrt(x * x + 1.0)); }
// the haze lit by one bar along the line of sight from o, as far as far
float air(vec3 o, vec3 d, float far, vec3 A, vec3 B, float r) {
  vec3 u = B - A; float L = max(length(u), 1e-3); u /= L;
  vec3 a = A - o; float m = dot(a, d), n = dot(u, d), qa = max(1.0 - n * n, 1e-4), qb = dot(a, u) - m * n, qc = dot(a, a) - m * m;
  float s0 = -qb / qa, h0 = sqrt(max(qc - qb * qb / qa, r * r)), k = sqrt(qa);
  float I = (ash((L - s0) * k / h0) + ash(s0 * k / h0)) / k;
  float s = clamp(s0, 0.0, L), tp = m + n * s; vec3 P = A + u * s;
  float h = sqrt(max(dot(P - o, P - o) - tp * tp, r * r));
  float w = atan((far - tp) / h) + atan(tp / h);
  float tc = clamp(tp, 0.0, far);
  float fwd = h / (tc + .5);                  // haze throws light mostly onward: brightest where you look almost at the bar
  return I * max(w, 0.0) * exp(-uThick * tc - (uThick * 1.2 + .10) * h) * (.52 + 1.5 * exp(-fwd * 16.0) + .45 * exp(-fwd * 5.0)) * dens(mix(o + d * tc, P, .35));
}
`;
const NF_VS = `#version 300 es
in vec2 p; out vec2 vUv; void main() { vUv = p * .5 + .5; gl_Position = vec4(p, 0.0, 1.0); }`;

const NF_FLOOR = NF_HEAD + `
in vec2 vUv; out vec4 o;                    // how far, and whether it is the floor
void main() { vec3 d = look(vUv); float t = d.y < -1e-5 ? min(-uCam.y / d.y, 400.0) : 400.0; o = vec4(t, t < 400.0 ? 1.0 : 0.0, 0.0, 1.0); }`;

const NF_HAZE = NF_HEAD + NF_BARS + `
in vec2 vUv; uniform sampler2D uFar; uniform float uWet;
layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;   // the haze before each spot, and the haze seen in the floor
void main() {
  vec3 d = look(vUv), p = uCam, m = d; vec4 R = texture(uFar, vUv);
  bool wet = R.y > .5 && uWet > 0.0;
  if (wet) { p = uCam + d * R.x; p.y = .001; m = vec3(d.x, -d.y, d.z); }
  vec3 a = vec3(0.0), b = vec3(0.0);
  for (int i = 0; i < uN; i++) {
    vec4 A = texelFetch(uBars, ivec2(0, i), 0), B = texelFetch(uBars, ivec2(1, i), 0); vec3 C = texelFetch(uBars, ivec2(2, i), 0).rgb * A.w;
    a += C * air(uCam, d, R.x, A.xyz, B.xyz, B.w);
    if (wet) b += C * air(p, m, 400.0, A.xyz, B.xyz, B.w);
  }
  o0 = vec4(a * uThick, R.x); o1 = vec4(b * uThick, 1.0);
}`;

// the tubes: a box round each on the picture; its exact outline, a blur for what is out of focus
const NF_CORE_V = NF_HEAD + `
in vec2 p; in vec4 iA, iB, iC; uniform float uFocus, uOpen;
flat out vec3 vA, vB; flat out vec4 vC; flat out float vR; out vec2 vUv;
vec3 seen(vec3 q) { q -= uCam; return vec3(dot(q, uRight), dot(q, uUp), dot(q, uFwd)); }
void main() {
  vA = iA.xyz; vB = iB.xyz; vR = iB.w; vC = vec4(iC.rgb, iA.w); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vUv = vec2(0.0);
  vec3 a = seen(iA.xyz), b = seen(iB.xyz); const float N = .06;
  if (a.z < N && b.z < N) return;
  if (a.z < N) a = mix(a, b, (N - a.z) / (b.z - a.z)); if (b.z < N) b = mix(b, a, (N - b.z) / (a.z - b.z));
  float ra = iB.w / a.z + uOpen * abs(1.0 / a.z - 1.0 / uFocus) + 3.0 * uLens.y / uRes.y, rb = iB.w / b.z + uOpen * abs(1.0 / b.z - 1.0 / uFocus) + 3.0 * uLens.y / uRes.y;
  vec2 A = a.xy / a.z, B = b.xy / b.z, e = B - A; float l = length(e); e = l > 1e-5 ? e / l : vec2(0.0, 1.0); vec2 s = vec2(-e.y, e.x);
  float r = (p.y < 0.0 ? ra : rb) * 1.15; vec2 q = (p.y < 0.0 ? A - e * r : B + e * r) + s * p.x * r;
  q /= uLens; vUv = q * .5 + .5; gl_Position = vec4(q, 0.0, 1.0);
}`;
const NF_CORE_F = NF_HEAD + `
flat in vec3 vA, vB; flat in vec4 vC; flat in float vR; in vec2 vUv; out vec4 o;
uniform sampler2D uFar; uniform float uFocus, uOpen, uThick, uWhite;
void main() {
  vec3 d = look(gl_FragCoord.xy / uRes), u = vB - vA; float L = max(length(u), 1e-3); u /= L;
  vec3 a = vA - uCam; float m = dot(a, d), n = dot(u, d), s = clamp((m * n - dot(a, u)) / max(1.0 - n * n, 1e-4), 0.0, L);
  vec3 P = a + u * s; float t = max(dot(P, d), .05), h = length(P - d * t) / t;
  if (t > texelFetch(uFar, ivec2(gl_FragCoord.xy), 0).x) discard;
  float w = vR / t, z = max(dot(P, uFwd), .05), b = uLens.y / uRes.y * 1.2 + uOpen * abs(1.0 / z - 1.0 / uFocus);
  float c = (1.0 - smoothstep(max(w - b, 0.0), w + b, h)) * min(1.0, 1.3 * w / b);
  float mx = max(vC.r, max(vC.g, vC.b));
  vec3 col = mix(vC.rgb, vec3(mx) , uWhite * smoothstep(.1, .8, vC.a) * (1.0 - .55 * smoothstep(0.0, w + b, h)));
  o = vec4(col * vC.a * c * exp(-uThick * t * .8), 1.0);
}`;

// the links: a line each, or a few for a bent one. iA, iB: its ends and how far along the whole link they lie; iC, iE: the colours there, brightness, radius;
// iD: the lit stretch from x to y, z 1 = with a tail, w = how bright the whole link is anyway
const NF_LINK_V = NF_HEAD + `
in vec2 p; in vec4 iA, iB, iC, iD, iE; uniform float uFocus, uOpen, uMir;
flat out vec4 vA, vB, vC, vD, vE;
vec3 seen(vec3 q) { q -= uCam; return vec3(dot(q, uRight), dot(q, uUp), dot(q, uFwd)); }
void main() {
  vA = iA; vB = iB; vC = iC; vD = iD; vE = iE; vA.y *= uMir; vB.y *= uMir; gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vec3 a = seen(vA.xyz), b = seen(vB.xyz); const float N = .06;
  if (a.z < N && b.z < N) return;
  if (a.z < N) a = mix(a, b, (N - a.z) / (b.z - a.z)); if (b.z < N) b = mix(b, a, (N - b.z) / (a.z - b.z));
  float px = 3.0 * uLens.y / uRes.y, ra = iE.w / a.z + uOpen * abs(1.0 / a.z - 1.0 / uFocus) + px, rb = iE.w / b.z + uOpen * abs(1.0 / b.z - 1.0 / uFocus) + px;
  vec2 A = a.xy / a.z, B = b.xy / b.z, e = B - A; float l = length(e); e = l > 1e-5 ? e / l : vec2(0.0, 1.0); vec2 s = vec2(-e.y, e.x);
  float r = (p.y < 0.0 ? ra : rb) * 1.15; vec2 q = (p.y < 0.0 ? A - e * r : B + e * r) + s * p.x * r;
  gl_Position = vec4(q / uLens, 0.0, 1.0);
}`;
const NF_LINK_F = NF_HEAD + `
flat in vec4 vA, vB, vC, vD, vE; out vec4 o; uniform float uFocus, uOpen, uThick, uPale;
void main() {
  vec3 d = look(gl_FragCoord.xy / uRes), u = vB.xyz - vA.xyz; float L = max(length(u), 1e-3); u /= L;
  vec3 a = vA.xyz - uCam; float m = dot(a, d), n = dot(u, d), s = clamp((m * n - dot(a, u)) / max(1.0 - n * n, 1e-4), 0.0, L);
  vec3 P = a + u * s; float t = max(dot(P, d), .05), h = length(P - d * t) / t, x = mix(vA.w, vB.w, s / L);
  float w = vE.w / t, z = max(dot(P, uFwd), .05), b = uLens.y / uRes.y * 1.2 + uOpen * abs(1.0 / z - 1.0 / uFocus);
  float c = (1.0 - smoothstep(max(w - b, 0.0), w + b, h)) * min(1.0, 1.3 * w / b);
  float g = vD.y - vD.x, q = (x - vD.x) / (abs(g) < 1e-3 ? 1e-3 : g), e = .01, l0 = min(vD.x, vD.y), l1 = max(vD.x, vD.y), on = smoothstep(l0 - e, l0 + e, x) * (1.0 - smoothstep(l1 - e, l1 + e, x));
  float lit = vD.w + on * (vD.z > .5 ? q * q * q * 5.0 : 1.0);
  vec3 col = mix(vC.rgb, vE.rgb, x); col = mix(col, vec3(max(col.r, max(col.g, col.b))), clamp(lit * .22 - .15, 0.0, .8) * uPale);
  o = vec4(col * vC.a * lit * c * exp(-uThick * t * .8) * smoothstep(.25, 1.8, t), 1.0);   // a link right in front of the lens fades away
}`;
const NF_BLUR = NF_HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uNow; uniform vec2 uStep;
void main() { vec3 c = vec3(0.0); float w = 0.0; for (int i = -7; i <= 7; i++) { float g = exp(-float(i * i) * .055); c += texture(uNow, vUv + uStep * float(i)).rgb * g; w += g; } o = vec4(c / w, 1.0); }`;

const NF_LIGHT = NF_HEAD + NF_BARS + `
in vec2 vUv; out vec4 o;
uniform sampler2D uFar, uHazeA, uHazeB, uCores, uGround, uLinks, uLinksB, uGlowA, uGlowB;
uniform float uNet, uNetGlow;
uniform float uWet, uPud, uRough, uRip, uCore, uAir, uFloor, uRipT; uniform vec2 uSmall; uniform vec3 uAmb;
vec3 onto(vec3 p, vec3 n, vec3 A, vec3 B) {                         // x: the light that lands here from this bar
  vec3 u = B - A, a = A - p; float L = max(length(u), 1e-3); u /= L;
  float au = dot(a, u); vec3 e = a - u * au; float q2 = max(dot(e, e), 2e-3), w0 = au, w1 = au + L;
  float i0 = 1.0 / sqrt(w0 * w0 + q2), i1 = 1.0 / sqrt(w1 * w1 + q2);
  return vec3(max(dot(n, e) / q2 * (w1 * i1 - w0 * i0) - dot(n, u) * (i1 - i0), 0.0));
}
vec3 smooth4(sampler2D s, vec2 uv, float t) {                        // the small haze picture, brought up without running over edges
  vec2 q = uv * uSmall - .5, f = fract(q); ivec2 i = ivec2(floor(q)), M = ivec2(uSmall) - 1; vec3 c = vec3(0.0); float w = 0.0;
  for (int k = 0; k < 4; k++) { ivec2 e = ivec2(k & 1, k >> 1); vec4 v = texelFetch(s, clamp(i + e, ivec2(0), M), 0); vec2 g = mix(1.0 - f, f, vec2(e));
    float l = g.x * g.y / (1e-3 + abs(v.w - t) / (t + 1.0)) + 1e-5; c += v.rgb * l; w += l; }
  return c / w;
}
void main() {
  vec4 R = texelFetch(uFar, ivec2(gl_FragCoord.xy), 0); vec3 d = look(vUv), p = uCam + d * R.x, col = vec3(0.0);
  float t = R.x, far = exp(-uThick * t);
  if (R.y > .5 && far > .003) {                         // the floor
    p.y = .002;
    vec4 g1 = texture(uGround, p.xz * .19), g2 = texture(uGround, p.zx * .83 + .37), g3 = texture(uGround, p.xz * .031 + .11);
    float pud = smoothstep(.62 - uPud * .55, .74 - uPud * .55, g3.b * .75 + g1.b * .25) * step(.001, uPud);
    vec2 rip = (texture(uGround, p.xz * .33 + vec2(uRipT * .021, uRipT * .013)).rg + texture(uGround, p.zx * .27 - vec2(uRipT * .017, -uRipT * .019)).rg - 1.0);
    vec2 bump = ((g1.rg - .5) * .5 + (g2.rg - .5) * .7) * uRough * (1.0 - .9 * pud) + rip * uRip * mix(.15, .5, pud);
    vec3 n = normalize(vec3(bump.x, 1.0, bump.y));
    float al = mix(.03 + uRough * .13, .012 + uRip * .02, pud); al = sqrt(al * al + min(t * t * 4e-6, .01));
    vec3 v = -d; float nv = max(dot(n, v), .02), fr = .03 + .97 * pow(1.0 - max(d.y * -1.0, 0.0), 5.0); fr = mix(fr, .16 + .84 * fr, .6);
    vec3 r = reflect(d, n); r.y = abs(r.y);
    vec3 dif = vec3(0.0), spec = vec3(0.0);
    for (int i = 0; i < uN; i++) {
      vec4 A = texelFetch(uBars, ivec2(0, i), 0), B = texelFetch(uBars, ivec2(1, i), 0); if (length(A.xyz - p) * uThick > 4.5) continue; vec3 C = texelFetch(uBars, ivec2(2, i), 0).rgb * A.w;   // too far off in the haze to matter
      dif += C * onto(p, vec3(0.0, 1.0, 0.0), A.xyz, B.xyz);
      // the spot of the bar the mirrored line of sight passes nearest, and how far the floor would have to tilt to show it
      vec3 u = B.xyz - A.xyz, a = A.xyz - p; float L = max(length(u), 1e-3); u /= L;
      float m = dot(a, r), nn = dot(u, r), s = clamp((m * nn - dot(a, u)) / max(1.0 - nn * nn, 1e-4), 0.0, L);
      vec3 l = a + u * s; float D = length(l); l /= D;
      vec3 h = normalize(l + v); float ch = max(dot(n, h), 1e-3), tn = max(1.0 / (ch * ch) - 1.0, 0.0);
      float ang = B.w / D * .5, a2 = al * al + ang * ang, q = 1.0 / (1.0 + max(tn - ang * ang * .3, 0.0) / a2);
      spec += C * q * q * min(1.0, ang * 4.5 / sqrt(a2)) * exp(-uThick * D * .8);
    }
    vec3 mir = texture(uHazeB, vUv + bump * vec2(.10, .28) / (1.0 + t * .12)).rgb;
    float wet = uWet * mix(.55 + .45 * g3.a, 1.0, pud);
    col = dif * (.006 + .034 * g1.a * g2.a) * uFloor * (1.0 - .75 * wet) + (spec * uCore * 1.15 + mir * uAir) * fr * wet;
    if (uNet > 0.0) {                                                // the links' image: the upside down picture, drawn out toward you by a rough floor
      vec3 q = vec3(0.0); float w = 0.0, st = (.012 + al * .55) / (1.0 + t * .1);
      for (int i = -6; i <= 6; i++) { float g = exp(-float(i * i) * .06); q += texture(uLinksB, vUv + bump * vec2(.05, .16) / (1.0 + t * .12) + vec2(0.0, st * float(i) / 6.0)).rgb * g; w += g; }
      col += q / w * uCore * fr * wet * 1.6;
    }
  }
  vec3 hz = smooth4(uHazeA, vUv, t);
  col = col * far + hz * uAir + uAmb * (1.0 - far) + texelFetch(uCores, ivec2(gl_FragCoord.xy), 0).rgb * uCore;
  if (uNet > 0.0) col += texelFetch(uLinks, ivec2(gl_FragCoord.xy), 0).rgb * uCore + (texture(uGlowA, vUv).rgb + texture(uGlowB, vUv).rgb * 2.6) * uNetGlow;
  o = vec4(min(col, 200.0), 1.0);
}`;

const NF_TRAIL = NF_HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uNow, uOld; uniform float uKeep;
void main() { vec3 a = texelFetch(uNow, ivec2(gl_FragCoord.xy), 0).rgb, b = texelFetch(uOld, ivec2(gl_FragCoord.xy), 0).rgb ; b *= uKeep / (1.0 + max(b.r, max(b.g, b.b)) * (1.0 - uKeep) * 2.5); if (uKeep > .9999) b = texelFetch(uOld, ivec2(gl_FragCoord.xy), 0).rgb; o = vec4(max(a, b), 1.0); }`;

const NF_FILM = NF_HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uNow; uniform float uExp, uCon, uVig, uSat;
void main() {
  vec3 c = texelFetch(uNow, ivec2(gl_FragCoord.xy), 0).rgb * uExp;
  vec2 q = vUv - .5; c *= 1.0 - uVig * smoothstep(.1, .75, dot(q, q) * 1.9);
  float l = max(c.r, max(c.g, c.b)); c += (l * .22) * smoothstep(.7, 5.0, l);                  // very bright light bleeds into white, as on film
  c = 1.0 - exp(-c); c = pow(c, vec3(1.0 / 2.2));
  c = mix(c, c * c * (3.0 - 2.0 * c), uCon); float y = dot(c, vec3(.25, .65, .1)); c = max(mix(vec3(y), c, uSat), 0.0);
  c += (fract(sin(dot(gl_FragCoord.xy + fract(uT) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.0;
  o = vec4(c, 1.0);
}`;
