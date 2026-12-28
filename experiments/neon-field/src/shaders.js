'use strict';
/* Neon Field, the picture. Nothing is a mesh or a point cloud: the room is a floor, a few boxes and a figure found by following each line of
 * sight (HIT), and every bar is a straight glowing line whose light is worked out exactly:
 *   air()   the haze a bar lights up along a line of sight (an asinh along the bar, an atan along the line)
 *   onto()  the light a bar throws on a surface
 *   shine() its image in the wet floor, for a floor that is rough or rippled
 * Order each frame: ROOM (how far each line of sight goes) -> HAZE (small; direct and mirrored) -> CORES (the tubes) -> LIGHT (all together) ->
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
const NF_HIT = `
uniform vec4 uBox[40]; uniform int uBoxN;    // pillars and beams: middle, half size
uniform vec4 uMan;                           // the figure: x, z, height, step (0 = none)
uniform float uGait;
float cap(vec2 p, vec2 a, vec2 b, float ra, float rb) { vec2 q = p - a, e = b - a; float h = clamp(dot(q, e) / dot(e, e), 0.0, 1.0); return length(q - e * h) - mix(ra, rb, h); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * .25; }
float man(vec2 p) {                          // seen from behind, 1 unit tall, feet at 0
  float s = sin(uGait), c = cos(uGait), sway = .006 * s; p.x -= sway; p.y -= .008 * abs(c);
  float d = length((p - vec2(0.0, .937)) * vec2(1.25, 1.0)) - .060;
  d = smin(d, cap(p, vec2(0.0, .80), vec2(0.0, .90), .034, .029), .035);
  d = smin(d, cap(p, vec2(-.070, .792), vec2(.070, .792), .034, .034), .07);
  d = smin(d, cap(p, vec2(0.0, .735), vec2(0.0, .50), .090, .078), .06);                    // the coat
  float lift = max(s, 0.0) * .05, rift = max(-s, 0.0) * .05;
  d = smin(d, cap(p, vec2(-.040, .49), vec2(-.044, .27), .046, .035), .03); d = smin(d, cap(p, vec2(-.044, .27), vec2(-.046 + .010 * s, .035 + lift), .034, .022), .02);
  d = smin(d, cap(p, vec2(.040, .49), vec2(.044, .27), .046, .035), .03);   d = smin(d, cap(p, vec2(.044, .27), vec2(.046 + .010 * s, .035 + rift), .034, .022), .02);
  d = smin(d, cap(p, vec2(-.048, .020 + lift), vec2(-.060, .014 + lift), .021, .017), .015); d = smin(d, cap(p, vec2(.048, .020 + rift), vec2(.060, .014 + rift), .021, .017), .015);
  float al = cap(p, vec2(-.098, .780), vec2(-.128, .630), .034, .029), ar = cap(p, vec2(.098, .780), vec2(.128, .630), .034, .029);
  al = smin(al, cap(p, vec2(-.128, .630), vec2(-.134 + .012 * s, .480), .028, .020), .03); ar = smin(ar, cap(p, vec2(.128, .630), vec2(.134 + .012 * s, .480), .028, .020), .03);
  al = smin(al, cap(p, vec2(-.134 + .012 * s, .475), vec2(-.130 + .012 * s, .440), .019, .015), .01); ar = smin(ar, cap(p, vec2(.134 + .012 * s, .475), vec2(.130 + .012 * s, .440), .019, .015), .01);
  d = smin(d, min(al, ar), .02);
  return d;
}
// how far a line of sight goes. kind: 0 nothing, 1 floor, 2 pillar or beam, 3 the figure; soft: how much of the figure this pixel holds
float hit(vec3 o, vec3 d, float px, out int kind, out vec3 n, out float cover) {
  float t = 400.0; kind = 0; n = vec3(0.0, 1.0, 0.0); cover = 0.0;
  if (d.y < -1e-5 && o.y > 1e-3) { t = min(-o.y / d.y, 400.0); if (t < 400.0) kind = 1; }
  vec3 inv = 1.0 / (abs(d) + 1e-7) * mix(vec3(-1.0), vec3(1.0), step(0.0, d));
  for (int i = 0; i < uBoxN; i++) {
    vec3 c = uBox[i * 2].xyz - o, h = uBox[i * 2 + 1].xyz, a = c * inv, b = h * abs(inv), t0 = a - b, t1 = a + b;
    float tn = max(max(t0.x, t0.y), t0.z), tf = min(min(t1.x, t1.y), t1.z);
    if (tn < tf && tn > 0.0 && tn < t) { t = tn; kind = 2; n = -sign(d) * step(t0.yzx, t0) * step(t0.zxy, t0); }
  }
  if (uMan.w > 0.0 && abs(d.z) > 1e-4) {
    float tm = (uMan.y - o.z) / d.z;
    if (tm > 0.0 && tm < t) { vec3 p = o + d * tm; vec2 q = vec2(p.x - uMan.x, p.y) / uMan.z;
      if (abs(q.x) < .3 && q.y < 1.05 && q.y > -.02) cover = clamp(.5 - man(q) * uMan.z / (px * tm), 0.0, 1.0); if (cover > .5) { t = tm; kind = 3; n = vec3(0.0, 0.0, -1.0); } }
  }
  return t;
}
`;
const NF_VS = `#version 300 es
in vec2 p; out vec2 vUv; void main() { vUv = p * .5 + .5; gl_Position = vec4(p, 0.0, 1.0); }`;

const NF_ROOM = NF_HEAD + NF_HIT + `
in vec2 vUv; out vec4 o;                    // how far, what, and its facing (packed: which of six ways)
void main() { int k; vec3 n; float c; vec3 d = look(vUv); float t = hit(uCam, d, 2.0 * uLens.y / uRes.y, k, n, c);
  o = vec4(t, float(k), dot(n, vec3(1.0, 2.0, 3.0)), c); }`;

const NF_HAZE = NF_HEAD + NF_BARS + NF_HIT + `
in vec2 vUv; uniform sampler2D uRoom; uniform float uWet;
layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;   // the haze before each spot, and the haze seen in the floor
void main() {
  vec3 d = look(vUv), p = uCam, m = d; vec4 R = texture(uRoom, vUv);
  bool wet = R.y > .5 && R.y < 1.5 && uWet > 0.0; float far = 400.0;
  if (wet) { p = uCam + d * R.x; p.y = .001; m = vec3(d.x, -d.y, d.z); int k; vec3 n; float c; far = hit(p, m, .002, k, n, c); }
  vec3 a = vec3(0.0), b = vec3(0.0);
  for (int i = 0; i < uN; i++) {
    vec4 A = texelFetch(uBars, ivec2(0, i), 0), B = texelFetch(uBars, ivec2(1, i), 0); vec3 C = texelFetch(uBars, ivec2(2, i), 0).rgb * A.w;
    a += C * air(uCam, d, R.x, A.xyz, B.xyz, B.w);
    if (wet) b += C * air(p, m, far, A.xyz, B.xyz, B.w);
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
uniform sampler2D uRoom; uniform float uFocus, uOpen, uThick, uWhite;
void main() {
  vec3 d = look(gl_FragCoord.xy / uRes), u = vB - vA; float L = max(length(u), 1e-3); u /= L;
  vec3 a = vA - uCam; float m = dot(a, d), n = dot(u, d), s = clamp((m * n - dot(a, u)) / max(1.0 - n * n, 1e-4), 0.0, L);
  vec3 P = a + u * s; float t = max(dot(P, d), .05), h = length(P - d * t) / t;
  if (t > texelFetch(uRoom, ivec2(gl_FragCoord.xy), 0).x) discard;
  float w = vR / t, z = max(dot(P, uFwd), .05), b = uLens.y / uRes.y * 1.2 + uOpen * abs(1.0 / z - 1.0 / uFocus);
  float c = (1.0 - smoothstep(max(w - b, 0.0), w + b, h)) * min(1.0, 1.3 * w / b);
  float mx = max(vC.r, max(vC.g, vC.b));
  vec3 col = mix(vC.rgb, vec3(mx) , uWhite * smoothstep(.1, .8, vC.a) * (1.0 - .55 * smoothstep(0.0, w + b, h)));
  o = vec4(col * vC.a * c * exp(-uThick * t * .8), 1.0);
}`;

const NF_LIGHT = NF_HEAD + NF_BARS + NF_HIT + `
in vec2 vUv; out vec4 o;
uniform sampler2D uRoom, uHazeA, uHazeB, uCores, uGround;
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
  vec4 R = texelFetch(uRoom, ivec2(gl_FragCoord.xy), 0); vec3 d = look(vUv), p = uCam + d * R.x, col = vec3(0.0);
  float t = R.x, far = exp(-uThick * t);
  if (R.y > .5 && R.y < 1.5 && far > .003) {                         // the floor
    p.y = .002;
    vec4 g1 = texture(uGround, p.xz * .19), g2 = texture(uGround, p.zx * .83 + .37), g3 = texture(uGround, p.xz * .031 + .11);
    float pud = smoothstep(.62 - uPud * .55, .74 - uPud * .55, g3.b * .75 + g1.b * .25) * step(.001, uPud);
    vec2 rip = (texture(uGround, p.xz * .33 + vec2(uRipT * .021, uRipT * .013)).rg + texture(uGround, p.zx * .27 - vec2(uRipT * .017, -uRipT * .019)).rg - 1.0);
    vec2 bump = ((g1.rg - .5) * .5 + (g2.rg - .5) * .7) * uRough * (1.0 - .9 * pud) + rip * uRip * mix(.15, .5, pud);
    vec3 n = normalize(vec3(bump.x, 1.0, bump.y));
    float al = mix(.03 + uRough * .13, .012 + uRip * .02, pud); al = sqrt(al * al + min(t * t * 4e-6, .01));
    vec3 v = -d; float nv = max(dot(n, v), .02), fr = .03 + .97 * pow(1.0 - max(d.y * -1.0, 0.0), 5.0); fr = mix(fr, .16 + .84 * fr, .6);
    vec3 r = reflect(d, n); r.y = abs(r.y); int k; vec3 kn; float kc, stop = uBoxN > 0 || uMan.w > 0.0 ? hit(p, normalize(vec3(d.x, -d.y, d.z)), .002, k, kn, kc) : 400.0;
    vec3 dif = vec3(0.0), spec = vec3(0.0);
    for (int i = 0; i < uN; i++) {
      vec4 A = texelFetch(uBars, ivec2(0, i), 0), B = texelFetch(uBars, ivec2(1, i), 0); if (length(A.xyz - p) * uThick > 4.5) continue; vec3 C = texelFetch(uBars, ivec2(2, i), 0).rgb * A.w;   // too far off in the haze to matter
      dif += C * onto(p, vec3(0.0, 1.0, 0.0), A.xyz, B.xyz);
      // the spot of the bar the mirrored line of sight passes nearest, and how far the floor would have to tilt to show it
      vec3 u = B.xyz - A.xyz, a = A.xyz - p; float L = max(length(u), 1e-3); u /= L;
      float m = dot(a, r), nn = dot(u, r), s = clamp((m * nn - dot(a, u)) / max(1.0 - nn * nn, 1e-4), 0.0, L);
      vec3 l = a + u * s; float D = length(l); if (D > stop) continue; l /= D;
      vec3 h = normalize(l + v); float ch = max(dot(n, h), 1e-3), tn = max(1.0 / (ch * ch) - 1.0, 0.0);
      float ang = B.w / D * .5, a2 = al * al + ang * ang, q = 1.0 / (1.0 + max(tn - ang * ang * .3, 0.0) / a2);
      spec += C * q * q * min(1.0, ang * 4.5 / sqrt(a2)) * exp(-uThick * D * .8);
    }
    vec3 mir = texture(uHazeB, vUv + bump * vec2(.10, .28) / (1.0 + t * .12)).rgb;
    float wet = uWet * mix(.55 + .45 * g3.a, 1.0, pud);
    col = dif * (.006 + .034 * g1.a * g2.a) * uFloor * (1.0 - .75 * wet) + (spec * uCore * 1.15 + mir * uAir) * fr * wet;
  } else if (R.y > 1.5 && far > .003) {
    float k = R.z; vec3 n = abs(k) < 1.5 ? vec3(sign(k), 0.0, 0.0) : abs(k) < 2.5 ? vec3(0.0, sign(k), 0.0) : vec3(0.0, 0.0, sign(k)), an = abs(n), dif = vec3(0.0);
    for (int i = 0; i < uN; i++) { vec4 A = texelFetch(uBars, ivec2(0, i), 0), B = texelFetch(uBars, ivec2(1, i), 0);
      dif += texelFetch(uBars, ivec2(2, i), 0).rgb * A.w * onto(p, n, A.xyz, B.xyz); }
    vec2 w = an.x > .5 ? p.zy : an.y > .5 ? p.xz : p.xy; vec4 g = texture(uGround, w * .22), g2 = texture(uGround, w * vec2(.9, .35));
    col = dif * (R.y > 2.5 ? .004 : .012 + .035 * g.a * g2.a);
  }
  vec3 hz = smooth4(uHazeA, vUv, t);
  col = col * far + hz * uAir + uAmb * (1.0 - far) + texelFetch(uCores, ivec2(gl_FragCoord.xy), 0).rgb * uCore;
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
