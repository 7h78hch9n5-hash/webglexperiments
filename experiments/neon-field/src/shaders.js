'use strict';
/* Neon Field, the picture. Nothing is a mesh or a point cloud: there is a floor, and every bar is a straight glowing line whose light is worked out exactly:
 *   air()   the haze a bar lights up along a line of sight (an asinh along the bar, an atan along the line)
 *   onto()  the light a bar throws on a surface
 *   shine() its image in the wet floor, for a floor that is rough or rippled
 * The water overhead is a second floor, turned over; what lies between two mirrors is seen again and again, so the tubes are also drawn as mirrored copies (uMir, uOrder).
 * The links between the bars are too many for that: they are drawn as lines (LINK), once as seen and once upside down for the floor, and their
 * glow in the haze is a wide blur of a small copy (BLUR).
 * Order each frame: FLOOR (how far each line of sight goes) -> HAZE (small; direct and mirrored) -> CORES (the tubes) -> LINKS -> LIGHT (all together) ->
 * TRAILS -> FILM. All in linear light; metres; y is up and the camera looks along +z. */
const NF_HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2D;
uniform vec3 uCam, uRight, uUp, uFwd;   // the camera
uniform vec2 uLens;                     // half the picture's width and height at a distance of 1
uniform vec2 uRes; uniform float uT;
uniform float uRoof;                    // how high the water overhead lies, 0 = there is none
float glint(float y) { float f = .03 + .97 * pow(1.0 - min(abs(y), 1.0), 5.0); return uRoof > 0.0 ? .42 + .58 * f : mix(f, .16 + .84 * f, .6); }   // how much of what it mirrors a level water shows, seen at this slant
vec3 look(vec2 uv) { vec2 q = (uv * 2.0 - 1.0) * uLens; return normalize(uFwd + uRight * q.x + uUp * q.y); }
`;
const NF_SKY = `
uniform vec3 uSky, uSunD;                           // the pale sky: how bright, and where it is brightest
vec3 sky(vec3 d) { float a = max(dot(d, uSunD), 0.0), a2 = a * a, a8 = a2 * a2; a8 *= a8; return uSky * (.30 * exp(-max(d.y, 0.0) * 2.2) + .38 * a8 * exp(-max(d.y - uSunD.y, 0.0) * 1.5) + .45 * pow(a, 40.0) + .5 * pow(a, 220.0)); }`;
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
in vec2 vUv; out vec4 o;                    // how far, and whether it is the floor (1) or the water overhead (2)
uniform sampler2D uLand0; uniform float uRug;   // broken ground: 3, or how deep the water over it is; below .5 there are only rocks in the air over the flat floor
void main() { vec3 d = look(vUv); float t = d.y < -1e-5 ? min(-uCam.y / d.y, 400.0) : 400.0, k = t < 400.0 ? 1.0 : 0.0, deep = 1.0; if (uRoof > 0.0 && d.y > 1e-5) { t = min((uRoof - uCam.y) / d.y, 400.0); k = t < 400.0 ? 2.0 : 0.0; }
  if (uRug > 0.0) { float l = texelFetch(uLand0, ivec2(gl_FragCoord.xy), 0).x; if (l < t) { t = l; k = 3.0; } else if (k == 1.0 && uRug > .5) { deep = (l - t) * -d.y; if (l > 399.0 && t > 90.0) k = 0.0; } }
  o = vec4(t, k, deep, 1.0); }`;

const NF_HAZE = NF_HEAD + NF_BARS + NF_SCAN + NF_SHEET + `
//CURTAIN
in vec2 vUv; uniform sampler2D uFar; uniform float uWet, uRoofWet;
layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;   // the haze before each spot, and the haze seen in the floor
void main() {
  vec3 d = look(vUv), p = uCam, m = d; vec4 R = texture(uFar, vUv);
  bool top = R.y > 1.5, wet = R.y > .5 && R.y < 2.5 && (top ? uRoofWet : uWet) > 0.0; float gap = uRoof > 0.0 ? min(uRoof / max(abs(d.y), 1e-3), 400.0) : 400.0, more = 0.0;   // gap: from one water to the other
  if (uRoof > 0.0) more = exp(-uThick * gap) * glint(d.y) * min(top ? uWet : uRoofWet, 1.0);
  if (wet) { p = uCam + d * R.x; p.y = top ? uRoof - .001 : .001; m = vec3(d.x, -d.y, d.z); }
  vec3 a = vec3(0.0), b = vec3(0.0), p2 = p + m * gap;
  for (int i = 0; i < uN; i++) {
    vec4 A = texelFetch(uBars, ivec2(0, i), 0), B = texelFetch(uBars, ivec2(1, i), 0); vec3 C = texelFetch(uBars, ivec2(2, i), 0).rgb * A.w;
    a += C * air(uCam, d, R.x, A.xyz, B.xyz, B.w);
    if (wet) { b += C * air(p, m, gap, A.xyz, B.xyz, B.w); if (more > .02) b += C * more * air(p2, d, gap, A.xyz, B.xyz, B.w); }
  }
  if (uScN > 0 && uScL.z > 0.0) { vec3 c = uScCol * uScL.z; a += c * scHaze(uCam, d, R.x); if (wet) b += c * scHaze(p, m, gap); }
#ifdef CURTAIN
  a += cuAir(uCam, d, R.x); if (wet) b += cuAir(p, m, gap);
#endif
  o0 = vec4(a * uThick, R.x); o1 = vec4(b * uThick, 1.0);
}`;

// the tubes: a box round each on the picture; its exact outline, a blur for what is out of focus
const NF_CORE_V = NF_HEAD + `
in vec2 p; in vec4 iA, iB, iC; uniform float uFocus, uOpen; uniform vec2 uMir;   // uMir: a mirrored copy lies at height x times the bar's + y
flat out vec3 vA, vB; flat out vec4 vC; flat out float vR; out vec2 vUv;
vec3 seen(vec3 q) { q -= uCam; return vec3(dot(q, uRight), dot(q, uUp), dot(q, uFwd)); }
void main() {
  vA = iA.xyz; vB = iB.xyz; vR = iB.w; vA.y = vA.y * uMir.x + uMir.y; vB.y = vB.y * uMir.x + uMir.y; vC = vec4(iC.rgb, iA.w); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vUv = vec2(0.0);
  vec3 a = seen(vA), b = seen(vB); const float N = .06;
  if (a.z < N && b.z < N) return;
  if (a.z < N) a = mix(a, b, (N - a.z) / (b.z - a.z)); if (b.z < N) b = mix(b, a, (N - b.z) / (a.z - b.z));
  float ra = iB.w / a.z + uOpen * abs(1.0 / a.z - 1.0 / uFocus) + 3.0 * uLens.y / uRes.y, rb = iB.w / b.z + uOpen * abs(1.0 / b.z - 1.0 / uFocus) + 3.0 * uLens.y / uRes.y;
  vec2 A = a.xy / a.z, B = b.xy / b.z, e = B - A; float l = length(e); e = l > 1e-5 ? e / l : vec2(0.0, 1.0); vec2 s = vec2(-e.y, e.x);
  float r = (p.y < 0.0 ? ra : rb) * 1.15; vec2 q = (p.y < 0.0 ? A - e * r : B + e * r) + s * p.x * r;
  q /= uLens; vUv = q * .5 + .5; gl_Position = vec4(q, 0.0, 1.0);
}`;
const NF_CORE_F = NF_HEAD + `
flat in vec3 vA, vB; flat in vec4 vC; flat in float vR; in vec2 vUv; out vec4 o;
uniform sampler2D uFar; uniform float uFocus, uOpen, uThick, uWhite, uOrder, uBoth, uShare;   // uOrder: how many times it has been mirrored
void main() {
  vec3 d = look(gl_FragCoord.xy / uRes), u = vB - vA; float L = max(length(u), 1e-3); u /= L;
  vec3 a = vA - uCam; float m = dot(a, d), n = dot(u, d), s = clamp((m * n - dot(a, u)) / max(1.0 - n * n, 1e-4), 0.0, L);
  vec3 P = a + u * s; float t = max(dot(P, d), .05), h = length(P - d * t) / t;
  if (uOrder < .5 && t > texelFetch(uFar, ivec2(gl_FragCoord.xy), 0).x) discard;
  float w = vR / t, z = max(dot(P, uFwd), .05), b = uLens.y / uRes.y * 1.2 + uOpen * abs(1.0 / z - 1.0 / uFocus);
  float c = (1.0 - smoothstep(max(w - b, 0.0), w + b, h)) * min(1.0, 1.3 * w / b);
  float mx = max(vC.r, max(vC.g, vC.b));
  vec3 col = mix(vC.rgb, vec3(mx) , (uOrder > .5 ? .25 : 1.0) * uWhite * smoothstep(.1, .8, vC.a) * (1.0 - .55 * smoothstep(0.0, w + b, h)));
  o = vec4(col * vC.a * c * exp(-uThick * t * .8) * (uOrder > 1.5 ? pow(glint(d.y) * uBoth, uOrder - 1.0) : 1.0) * uShare, 1.0);
}`;

// the links: a line each, or a few for a bent one. iA, iB: its ends and how far along the whole link they lie; iC, iE: the colours there, brightness, radius;
// iD: the lit stretch from x to y, z 1 = with a tail, w = how bright the whole link is anyway
const NF_LINK_V = NF_HEAD + `
in vec2 p; in vec4 iA, iB, iC, iD, iE; uniform float uFocus, uOpen; uniform vec2 uMir;
flat out vec4 vA, vB, vC, vD, vE;
vec3 seen(vec3 q) { q -= uCam; return vec3(dot(q, uRight), dot(q, uUp), dot(q, uFwd)); }
void main() {
  vA = iA; vB = iB; vC = iC; vD = iD; vE = iE; vA.y = vA.y * uMir.x + uMir.y; vB.y = vB.y * uMir.x + uMir.y; gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vec3 a = seen(vA.xyz), b = seen(vB.xyz); const float N = .06;
  if (a.z < N && b.z < N) return;
  if (a.z < N) a = mix(a, b, (N - a.z) / (b.z - a.z)); if (b.z < N) b = mix(b, a, (N - b.z) / (a.z - b.z));
  float px = 3.0 * uLens.y / uRes.y, ra = iE.w / a.z + uOpen * abs(1.0 / a.z - 1.0 / uFocus) + px, rb = iE.w / b.z + uOpen * abs(1.0 / b.z - 1.0 / uFocus) + px;
  vec2 A = a.xy / a.z, B = b.xy / b.z, e = B - A; float l = length(e); e = l > 1e-5 ? e / l : vec2(0.0, 1.0); vec2 s = vec2(-e.y, e.x);
  float r = (p.y < 0.0 ? ra : rb) * 1.15; vec2 q = (p.y < 0.0 ? A - e * r : B + e * r) + s * p.x * r;
  gl_Position = vec4(q / uLens, 0.0, 1.0);
}`;
const NF_LINK_F = NF_HEAD + `
flat in vec4 vA, vB, vC, vD, vE; out vec4 o; uniform float uFocus, uOpen, uThick, uPale, uOrder, uBoth, uHide; uniform sampler2D uFar;
void main() {
  vec3 d = look(gl_FragCoord.xy / uRes), u = vB.xyz - vA.xyz; float L = max(length(u), 1e-3); u /= L;
  vec3 a = vA.xyz - uCam; float m = dot(a, d), n = dot(u, d), s = clamp((m * n - dot(a, u)) / max(1.0 - n * n, 1e-4), 0.0, L);
  vec3 P = a + u * s; float t = max(dot(P, d), .05), h = length(P - d * t) / t, x = mix(vA.w, vB.w, s / L);
  if (uHide > .5 && t > texture(uFar, gl_FragCoord.xy / uRes).x) discard;                       // behind broken ground
  float w = vE.w / t, z = max(dot(P, uFwd), .05), b = uLens.y / uRes.y * 1.2 + uOpen * abs(1.0 / z - 1.0 / uFocus);
  float c = (1.0 - smoothstep(max(w - b, 0.0), w + b, h)) * min(1.0, 1.3 * w / b);
  float g = vD.y - vD.x, q = (x - vD.x) / (abs(g) < 1e-3 ? 1e-3 : g), e = .01, l0 = min(vD.x, vD.y), l1 = max(vD.x, vD.y), on = smoothstep(l0 - e, l0 + e, x) * (1.0 - smoothstep(l1 - e, l1 + e, x));
  float lit = vD.w + on * (vD.z > .5 ? q * q * q * 5.0 : 1.0);
  vec3 col = mix(vC.rgb, vE.rgb, x); col = mix(col, vec3(max(col.r, max(col.g, col.b))), clamp(lit * .22 - .15, 0.0, .8) * uPale);
  o = vec4(col * vC.a * lit * c * exp(-uThick * t * .8) * smoothstep(.25, 1.8, t) * (uOrder > 1.5 ? pow(glint(d.y) * uBoth, uOrder - 1.0) : 1.0), 1.0);   // a link right in front of the lens fades away
}`;
// the rain: every drop is found from its number and the clock, in a box that goes along with the camera; it is lit by the bars round it, most of all by those behind it
const NF_RAIN_V = NF_HEAD + `
in vec2 p; uniform sampler2D uBars; uniform int uN; uniform float uThick, uRainT, uRainLen; out vec2 vP; flat out vec3 vC; flat out float vD;
vec3 dice(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return vec3(v) / 4294967295.0; }
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vP = p; vC = vec3(0.0); vD = 1.0;
  float top = uRoof > 0.0 ? uRoof : 7.0, q = float(gl_InstanceID) * .61803 + uRainT * 7.0 / top; vec3 h = dice(uvec3(gl_InstanceID, int(floor(q)), 5)); vec2 B = vec2(11.0, 15.0), at = uCam.xz + uFwd.xz * 6.5;
  vec3 w = vec3(h.x * B.x, top * (1.0 - fract(q)), h.y * B.y); w.xz += B * floor((at - w.xz) / B + .5);
  vec3 a = w - uCam; float z = dot(a, uFwd); if (z < .35) return;
  vec3 e = a / length(a), c = vec3(0.0);
  for (int i = 0; i < uN; i++) { vec4 A = texelFetch(uBars, ivec2(0, i), 0), E = texelFetch(uBars, ivec2(1, i), 0); vec3 u = E.xyz - A.xyz, s = w - A.xyz; float L = max(length(u), 1e-3); vec3 l = A.xyz + u * clamp(dot(s, u) / (L * L), 0.0, 1.0) - w; float d = length(l) + .05;
    float on = max(dot(l / d, e), 0.0); on *= on; on *= on; c += texelFetch(uBars, ivec2(2, i), 0).rgb * A.w * L / (d * sqrt(d * d + L * L * .25)) * (.25 + 3.0 * on * on) * exp(-uThick * d); }
  float px = 2.0 * uLens.y / uRes.y * z, r = max(.0011, px * .75); vC = c * (.0011 / r) * exp(-uThick * z) * smoothstep(.35, 1.2, z) * (1.0 - smoothstep(10.0, 13.5, z)); vD = length(a);
  vec3 up = vec3(0.0, uRainLen * .5, 0.0), sd = normalize(cross(up, e)); vec3 P = a + up * p.y + sd * r * p.x;
  gl_Position = vec4(vec2(dot(P, uRight), dot(P, uUp)) / uLens, 0.0, dot(P, uFwd));
}`;
const NF_RAIN_F = NF_HEAD + `
in vec2 vP; flat in vec3 vC; flat in float vD; out vec4 o; uniform sampler2D uFar; uniform float uDrop;
void main() { if (vD > texelFetch(uFar, ivec2(gl_FragCoord.xy), 0).x) discard; o = vec4(vC * uDrop * (1.0 - vP.x * vP.x) * smoothstep(1.0, .2, abs(vP.y)), 1.0); }`;
// the dust: specks that hang in the air, found from their numbers and the clock in a box that goes along with the camera; only the light shows them
const NF_DUST_V = NF_HEAD + NF_SKY + NF_SCAN + `
uniform sampler2D uBars; uniform int uN; uniform float uThick, uFocus, uOpen; uniform vec4 uDust; uniform vec2 uDust2; flat out vec3 vC; flat out float vD, vR;   // uDust: clock, how far it has risen, size, brightness; uDust2: the ground there, stirred
vec3 dice(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return vec3(v) / 4294967295.0; }
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vC = vec3(0.0); vD = vR = 1.0; uint id = uint(gl_VertexID); vec3 h = dice(uvec3(id, 3, 21)), v = dice(uvec3(id, 3, 22)) - .5, B = vec3(9.0, 4.2, 11.0); float t = uDust.x;
  if (id % 3u == 0u) B *= vec3(.4, .6, .4);                              // a third of it close by
  vec3 w = h * B + v * t * vec3(.16, .10, .16) + vec3(0.0, uDust.y * (.6 + .8 * h.x), 0.0), mid = uCam + uFwd * B.z * .45; mid.y = max(uDust2.x + B.y * .5 - .05, uCam.y); w += B * floor((mid - w) / B + .5);
  vec3 edge = abs(w - mid) / B * 2.0; w += uDust2.y * vec3(sin(t * .7 + h.y * 40.0 + w.y), .6 * sin(t * .5 + h.z * 40.0), cos(t * .6 + h.x * 40.0 + w.y * 1.3)) * .16;
  vec3 a = w - uCam; float z = dot(a, uFwd); if (z < .12) return; vec3 e = a / length(a), c = vec3(0.0);
  for (int i = 0; i < uN; i++) { vec4 A = texelFetch(uBars, ivec2(0, i), 0), E = texelFetch(uBars, ivec2(1, i), 0); vec3 u = E.xyz - A.xyz, s = w - A.xyz; float L = max(length(u), 1e-3); vec3 l = A.xyz + u * clamp(dot(s, u) / (L * L), 0.0, 1.0) - w; float d = length(l) + .06;
    float on = max(dot(l / d, e), 0.0); on *= on; on *= on; c += texelFetch(uBars, ivec2(2, i), 0).rgb * A.w * L / (d * sqrt(d * d + L * L * .25)) * (.35 + 2.0 * on * on) * exp(-uThick * d); }
  c += sky(e) * 1.2; if (uScN > 0) c += uScCol * scLine(w, .05) * 5.0 + uWkCol * scGlow(w) * .8;      // the scanner shows every speck it meets
  float px = 2.0 * uLens.y / uRes.y, big = (.5 + 2.2 * pow(h.z, 7.0)) * uDust.z * .0024 / z / px, r = max(sqrt(big * big + pow(uOpen * abs(1.0 / z - 1.0 / uFocus) / px, 2.0)), .8), top = min(r, 28.0);
  vR = top; gl_PointSize = top * 2.0 + 1.0; vD = length(a); vC = c * uDust.w * min(big * big / (r * r), 1.0) * exp(-uThick * z) * smoothstep(.12, .6, z) * smoothstep(1.0, .8, max(edge.x, max(edge.y, edge.z))) * (.55 + .45 * sin(t * (.6 + h.x * 1.4) + h.y * 40.0));
  gl_Position = vec4(vec2(dot(a, uRight), dot(a, uUp)) / uLens, 0.0, z);
}`;
const NF_DUST_F = NF_HEAD + `
flat in vec3 vC; flat in float vD, vR; out vec4 o; uniform sampler2D uFar;
void main() { if (vD > texelFetch(uFar, ivec2(gl_FragCoord.xy), 0).x) discard; float d = length(gl_PointCoord - .5) * 2.0; o = vec4(vC * mix(exp(-d * d * 3.0) * 1.7, 1.0, smoothstep(5.0, 11.0, vR)) * smoothstep(1.0, .75, d), 1.0); }`;
const NF_BLUR = NF_HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uNow; uniform vec2 uStep;
void main() { vec3 c = vec3(0.0); float w = 0.0; for (int i = -7; i <= 7; i++) { float g = exp(-float(i * i) * .055); c += texture(uNow, vUv + uStep * float(i)).rgb * g; w += g; } o = vec4(c / w, 1.0); }`;

const NF_LIGHT = NF_HEAD + NF_BARS + NF_SKY + NF_SCAN + `
//CURTAIN
in vec2 vUv; out vec4 o;
uniform sampler2D uFar, uHazeA, uHazeB, uCores, uGround, uLinks, uLinksB, uGlowA, uGlowB, uPool, uEarth;
uniform float uRug;
uniform float uNet, uNetGlow, uBack, uRoofWet, uRoofRip, uRain, uRainT, uRing;
uniform float uWet, uPud, uRough, uRip, uCore, uAir, uFloor, uRipT; uniform vec2 uSmall; uniform vec3 uAmb;
vec3 onto(vec3 p, vec3 n, vec3 A, vec3 B) {                         // x: the light that lands here from this bar
  vec3 u = B - A, a = A - p; float L = max(length(u), 1e-3); u /= L;
  float au = dot(a, u); vec3 e = a - u * au; float q2 = max(dot(e, e), 2e-3), w0 = au, w1 = au + L;
  float i0 = 1.0 / sqrt(w0 * w0 + q2), i1 = 1.0 / sqrt(w1 * w1 + q2);
  return vec3(max(dot(n, e) / q2 * (w1 * i1 - w0 * i0) - dot(n, u) * (i1 - i0), 0.0));
}
vec3 dice(vec3 v) { v = fract(v * vec3(.1031, .1030, .0973)); v += dot(v, v.yxz + 33.33); return fract((v.xxy + v.yxx) * v.zyx); }
vec2 rings(vec2 p) {                                                 // the slope of the rings that drops leave: a few layers of cells, one drop at a time in each
  vec2 g = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    float k = float(i), size = .75 + k * .37; vec2 q = p / size + k * 7.31, c = floor(q); vec3 h = dice(vec3(c + 300.0, k + 1.0)); float per = .9 + k * .23, t = uRainT / per + h.x * 9.0, n = floor(t), age = (t - n) * per;
    vec3 a = dice(vec3(c + 300.0, n * .37 + k * 3.1)); if (a.z > uRain * 1.05) continue;
    vec2 e = (q - c - .5 - (a.xy - .5) * .34) * size; float r = length(e), w = r - age * size * .36 / per, s = .018 + age * .02;
    g += e / max(r, 1e-3) * sin(w * 2.2 / s) * exp(-w * w / (s * s)) * exp(-age * 2.2) * smoothstep(1.0, .8, age / per);
  }
  return g;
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
  bool top = R.y > 1.5, soil = R.y > 2.5; float skyOn = uSky.x + uSky.y + uSky.z;
  if (soil) { top = false; col = texelFetch(uEarth, ivec2(gl_FragCoord.xy), 0).rgb; }
#ifdef CURTAIN
  float clear = uCuFarK.x > 1.0 ? 1.0 / max(far, 1e-12) : 1.0;     // on the horizon: the air does not swallow it, so not its image in the far floor either
#else
  const float clear = 1.0;
#endif
  if (!soil && R.y > .5 && (far > .003 || clear > 1.0)) {                         // the floor; the water overhead is the same turned over
    if (top) d.y = -d.y; p.y = .002;
    vec4 g1 = texture(uGround, p.xz * .19), g2 = texture(uGround, p.zx * .83 + .37), g3 = texture(uGround, p.xz * .031 + .11);
    float pud = smoothstep(.62 - uPud * .55, .74 - uPud * .55, g3.b * .75 + g1.b * .25) * step(.001, uPud); if (top || uRug > .5) pud = 1.0;
    vec2 rip = (texture(uGround, p.xz * .33 + vec2(uRipT * .021, uRipT * .013)).rg + texture(uGround, p.zx * .27 - vec2(uRipT * .017, -uRipT * .019)).rg - 1.0);
    vec2 bump = ((g1.rg - .5) * .5 + (g2.rg - .5) * .7) * uRough * (1.0 - .9 * pud) + rip * (top ? uRoofRip : uRip) * mix(.15, .5, pud);
    if (uRain > 0.0 && !top) { float px = t * 2.0 * uLens.y / uRes.y / max(-d.y, .02) / .03; bump += rings(p.xz) * uRing * mix(.35, 1.0, pud) / (1.0 + px * px); }
    vec3 n = normalize(vec3(bump.x, 1.0, bump.y));
    float al = mix(.03 + uRough * .13, .012 + (top ? uRoofRip : uRip) * .02, pud); al = sqrt(al * al + min(t * t * 4e-6, .01));
    vec3 v = -d; float nv = max(dot(n, v), .02), fr = glint(d.y);
    vec3 r = reflect(d, n); r.y = abs(r.y);
    vec3 dif = vec3(0.0), spec = vec3(0.0); float open = 400.0;          // in a pool: how far the mirrored line of sight goes before it meets the land
    if (uRug > 0.0 && !top) open = max(texture(uPool, vUv + bump * vec2(.05, .16) / (1.0 + t * .12)).x - t, 0.0);
    for (int i = 0; i < uN; i++) {
      vec4 A = texelFetch(uBars, ivec2(0, i), 0), B = texelFetch(uBars, ivec2(1, i), 0); if (top) { A.y = uRoof - A.y; B.y = uRoof - B.y; } if (length(A.xyz - p) * uThick > 4.5) continue; vec3 C = texelFetch(uBars, ivec2(2, i), 0).rgb * A.w;   // too far off in the haze to matter
      dif += C * onto(p, vec3(0.0, 1.0, 0.0), A.xyz, B.xyz);
      // the spot of the bar the mirrored line of sight passes nearest, and how far the floor would have to tilt to show it
      vec3 u = B.xyz - A.xyz, a = A.xyz - p; float L = max(length(u), 1e-3); u /= L;
      float m = dot(a, r), nn = dot(u, r), s = clamp((m * nn - dot(a, u)) / max(1.0 - nn * nn, 1e-4), 0.0, L);
      vec3 l = a + u * s; float D = length(l); l /= D;
      vec3 h = normalize(l + v); float ch = max(dot(n, h), 1e-3), tn = max(1.0 / (ch * ch) - 1.0, 0.0);
      float ang = B.w / D * .5, a2 = al * al + ang * ang, q = 1.0 / (1.0 + max(tn - ang * ang * .3, 0.0) / a2);
      spec += C * q * q * min(1.0, ang * 4.5 / sqrt(a2)) * exp(-uThick * D * .8) * smoothstep(D - .5, D + .1, open);
    }
    vec3 cloth = vec3(0.0);
#ifdef CURTAIN
    dif += cuLit(vec3(p.x, top ? uRoof : p.y, p.z), vec3(0.0, top ? -1.0 : 1.0, 0.0)) * 3.0;
    { float w = 0.0, slant = max(-d.y, .03); vec2 away = normalize(d.xz + 1e-5); vec3 o1 = p, r1;      // its image: the ground tilts a little to and fro along the line of sight, which draws the lines out toward you
      for (int i = -4; i <= 4; i++) { float q = float(i) / 4.5, k = q * al * 1.5, g = exp(-q * q * 2.0); vec3 n1 = normalize(n + vec3(away.x, 0.0, away.y) * k); r1 = reflect(d, n1); w += g; if (r1.y <= .002) continue; if (top) { o1.y = uRoof; r1.y = -r1.y; } cloth += cuSee(o1, r1, open, al * slant * .8 + .0015) * g; }
      cloth *= 2.0 / w; }
#endif
    vec3 mir = texture(uHazeB, vUv + bump * vec2(.10, .28) / (1.0 + t * .12) - (clear > 1.0 ? vec2(0.0, 1.5 / uSmall.y) : vec2(0.0))).rgb * (1.0 - exp(-open * .25));
    float wet = (top ? uRoofWet : uWet) * mix(.55 + .45 * g3.a, 1.0, pud);
    col = (top ? 0.0 : 1.0) * dif * (.006 + .034 * g1.a * g2.a) * uFloor * (1.0 - .75 * wet) + (spec * uCore * 1.15 + cloth * clear + mir * clear * uAir) * fr * wet;
    if (uBack > 0.0) {                                               // the links' image, and with water overhead the tubes mirrored more than once: the upside down picture, drawn out toward you by a rough floor
      vec3 q = vec3(0.0); float w = 0.0, st = (.012 + al * .55) / (1.0 + t * .1);
      for (int i = -6; i <= 6; i++) { float g = exp(-float(i * i) * .06); q += texture(uLinksB, vUv + bump * vec2(.05, .16) / (1.0 + t * .12) + vec2(0.0, st * float(i) / 6.0)).rgb * g; w += g; }
      col += q / w * uCore * fr * wet * 1.6 * smoothstep(.5, 5.0, open);
    }
    if (uScN > 0 && !top) {                                          // the scanner's line: bright on dry ground, faint where water lies
      float px = t * 2.0 * uLens.y / uRes.y / max(-d.y, .02), k = (.30 + 2.2 * g1.a * g2.a) * mix(1.0, .35, pud * min(uWet, 1.0)) * (1.0 - .6 * min(uRug, .5) * 2.0 * step(.5, uRug));
      col += (uScCol * scLine(p, px) * 5.0 + uWkCol * scGlow(p) * .5) * k;
    }
    if (skyOn > 0.0 && !top) col += sky(r) * (1.0 - exp(-uThick * min(open, 60.0))) * fr * wet;
    if (uRug > 0.0 && !top) {                                         // the land's own image, where the picture has it, and the mud showing through at the edge
      vec3 q = uCam + look(vUv) * (t + open) ; q.y = abs(q.y); q -= uCam; float z = dot(q, uFwd); vec2 e = vec2(dot(q, uRight), dot(q, uUp)) / max(z, .05) / uLens * .5 + .5 + bump * vec2(.05, .16) / (1.0 + t * .12);
      if (open < 60.0 && z > .1) { vec4 E = texture(uEarth, clamp(e, .002, .998)); col += E.rgb * fr * wet * exp(-uThick * open) * smoothstep(0.0, .04, min(min(e.x, e.y), min(1.0 - e.x, 1.0 - e.y))); }
      if (uRug > .5) col = mix(texelFetch(uEarth, ivec2(gl_FragCoord.xy), 0).rgb, col, smoothstep(.0, .05, R.z));
    }
  }
  vec3 hz = smooth4(uHazeA, vUv, t);
  if (top) d.y = -d.y;
  col = col * far + hz * uAir + (uAmb + (skyOn > 0.0 ? sky(d) : vec3(0.0))) * (1.0 - far) + texelFetch(uCores, ivec2(gl_FragCoord.xy), 0).rgb * uCore;
  if (uNet > 0.0) col += texelFetch(uLinks, ivec2(gl_FragCoord.xy), 0).rgb * uCore + (texture(uGlowA, vUv).rgb + texture(uGlowB, vUv).rgb * 2.6) * uNetGlow;
  o = vec4(min(col, 200.0), 1.0);
}`;

const NF_TRAIL = NF_HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uNow, uOld; uniform float uKeep;
void main() { vec3 a = texelFetch(uNow, ivec2(gl_FragCoord.xy), 0).rgb, b = texelFetch(uOld, ivec2(gl_FragCoord.xy), 0).rgb ; b *= uKeep / (1.0 + max(b.r, max(b.g, b.b)) * (1.0 - uKeep) * 2.5); if (uKeep > .9999) b = texelFetch(uOld, ivec2(gl_FragCoord.xy), 0).rgb; o = vec4(max(a, b), 1.0); }`;

const NF_FILM = NF_HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uNow; uniform float uExp, uCon, uVig, uSat, uGrit;
void main() {
  vec3 c = texelFetch(uNow, ivec2(gl_FragCoord.xy), 0).rgb * uExp;
  vec2 q = vUv - .5; c *= 1.0 - uVig * smoothstep(.1, .75, dot(q, q) * 1.9);
  float l = max(c.r, max(c.g, c.b)); c += (l * .22) * smoothstep(.7, 5.0, l);                  // very bright light bleeds into white, as on film
  c = 1.0 - exp(-c); c = pow(c, vec3(1.0 / 2.2));
  c = mix(c, c * c * (3.0 - 2.0 * c), uCon); float y = dot(c, vec3(.25, .65, .1)); c = max(mix(vec3(y), c, uSat), 0.0);
  c += (fract(sin(dot(gl_FragCoord.xy + fract(uT) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.0 * uGrit;
  o = vec4(c, 1.0);
}`;

const NF_SHOW = NF_HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uNow;
void main() { o = vec4(texelFetch(uNow, ivec2(gl_FragCoord.xy), 0).rgb + (fract(sin(dot(gl_FragCoord.xy + fract(uT) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.0, 1.0); }`;
