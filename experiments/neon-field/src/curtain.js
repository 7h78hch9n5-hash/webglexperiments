'use strict';
/* The light curtain: hundreds of thin upright lines of light that stand on the floor, fade upward and burn white where they touch the ground.
 * The same file lies in neon-field/src and black-cube/src: change both together (everything that differs is handed to CU.tab, CU.step and CU.pack).
 *
 * Nothing is stored: a line, a point at its foot and a spark come from their number and the clock (CU_V). Each frame they are drawn twice:
 *   the CARD     the whole curtain flat on a picture (across: from one end to the other, up: from the floor to the top), with every softer copy of it
 *   as seen      thin ribbons in the room, never thinner than a pixel (fainter instead)
 * Everything else asks the card (CU_ASK): a mirrored line of sight (cuSee), the light on a surface (cuLit), the lit air (cuAir) and the mist at its foot
 * (cuMist). So water, haze and walls always show what the lines do right now.
 * On the horizon (pack's p.far): the same curtain, that many times as large and as far away, and it goes along with the eye, so nothing you travel changes how it looks.
 * In the curtain's own space x runs along it, y up, z away from you; bent, it is a piece of a round wall that comes toward you at its ends. */
const CU_HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`;
const CU_SHAPE = `
uniform vec3 uCuO, uCuA, uCuN; uniform vec4 uCuS;      // its middle on the floor, which way it runs, which way is away from you; width, height, bend, how deep the lines stand one behind the other
vec2 cuAt(float u) { float x = (u - .5) * uCuS.x; if (uCuS.z < .01) return vec2(x, 0.0); float R = uCuS.x / uCuS.z, a = (u - .5) * uCuS.z; return R * vec2(sin(a), cos(a) - 1.0); }
vec3 cuIn(vec2 q, float y) { return uCuO + uCuA * q.x + uCuN * q.y + vec3(0.0, y, 0.0); }
`;
const CU_V = CU_HEAD + CU_SHAPE + `
uniform vec3 uCuC, uCuR, uCuU, uCuF; uniform vec4 uCuL; uniform vec2 uCuRes;     // the camera: place, right, up, ahead; half the picture's size at a distance of 1, shifted; the picture in pixels
uniform int uCuWhat, uCuCard;                                                    // 0 lines, 1 points at the foot, 2 sparks; 1: onto the card
uniform float uCuCount, uCuTime, uCuRun, uCuSeed, uCuFogK, uCuSize; uniform vec2 uCuFocus;    // how many; clocks; how fast the air swallows it; a pixel of a picture 1080 high; focus and aperture
uniform vec3 uCuMid;                                                             // brighter in one place: how much, where, how wide
uniform vec4 uCuA1, uCuA2, uCuA3;                                                // how uneven, groups, dark between them, uneven heights | thickness, glow in px, restless, sways | points, sparks rise, size of a spark, slices shared out
out vec2 vQ; out float vH; flat out vec4 vA, vB; flat out vec3 vW;               // across in px, height; brightness, number, slice, own height; half width, blur, glow, energy; for the clock
uint pcg(uint v) { uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float rn(float a, float b) { return float(pcg(uint(int(a) + 7000) + pcg(uint(int(b * 7.0) + 900) + pcg(uint(int(uCuSeed) + 40)))) >> 8u) / 16777216.0; }
float sway(float t, float n) { float i = floor(t), f = t - i; f = f * f * (3.0 - 2.0 * f); return mix(rn(n, i + 100.0), rn(n, i + 101.0), f); }
vec4 clipOf(vec3 p) { p -= uCuC; float z = dot(p, uCuF); return vec4(dot(p, uCuR) / uCuL.x + z * uCuL.z, dot(p, uCuU) / uCuL.y, min(z * (400.02 / 399.98) - 16.0 / 399.98, z * .999999), z); }
void main() {
  float id = float(gl_InstanceID), n = uCuWhat == 2 ? floor(rn(id, 41.0) * uCuCount) : id, a = rn(n, 1.0), b = rn(n, 2.0), c = rn(n, 3.0), e = rn(n, 4.0);
  int v = gl_VertexID; vec2 q = vec2(float(v == 1 || v == 3 || v == 4), float(v == 2 || v == 4 || v == 5)); if (v == 3) q = vec2(1.0, 0.0);
  // where it stands: evenly thrown, drawn together in groups with dark between them
  float u = (n + a) / uCuCount, wu = u * uCuA1.y + .9 * sin(u * uCuA1.y * 1.3 + uCuSeed) + .6 * sin(u * uCuA1.y * .47 + uCuSeed * 2.0), g = floor(wu); u = clamp(u - (wu - g - .25 - .5 * rn(g, 11.0)) * uCuA1.z * .4 / uCuA1.y, 0.0, 1.0);
  float G = mix(1.0, .06 + 1.5 * pow(rn(g, 12.0), 1.6), uCuA1.z), L = G * mix(.5, .05 + .45 * e * e + 5.0 * pow(e, 18.0), uCuA1.x);
  { float m = (u - uCuMid.y) / uCuMid.z; L *= mix(1.0, .22 + 2.6 * exp(-m * m * 2.0) + .5 * exp(-m * m * .25), uCuMid.x); }
  L *= mix(1.0, .25 + 1.5 * sway(uCuTime * (.5 + b * 1.3) + b * 50.0, n), uCuA2.z);
  float tall = uCuS.y * mix(1.0, .3 + .9 * c, uCuA1.w), s = uCuA3.w < .5 ? u : uCuA3.w < 1.5 ? abs(u - .5) * 2.0 : rn(n, 5.0);
  vA = vec4(L, n, clamp(s, 0.0, 1.0), tall); vW = vec3(b, c, 1.0);
  vec2 at = cuAt(u); float deep = (rn(n, 6.0) - .5) * uCuS.w + uCuA2.w * (sin(u * 17.0 + uCuTime * .7) * .6 + sin(u * 41.0 - uCuTime * 1.1) * .4); { vec2 mid = uCuS.z < .01 ? vec2(0.0, 1.0) : normalize(at + vec2(0.0, uCuS.x / uCuS.z) + 1e-5); at += mid * deep; }
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vQ = vec2(0.0); vH = 0.0; vB = vec4(0.0);
  if (uCuCard == 1) {                                                            // flat on the card; a line is as wide as its light needs
    float w = uCuA2.x / uCuS.x * uCuRes.x * .5, k = max(w, .5); if (uCuWhat > 0) return;
    vH = q.y * tall; vQ = vec2((q.x * 2.0 - 1.0) * (k + 1.0), 0.0); vB = vec4(k, .6, 0.0, min(1.0, w / .5)); gl_Position = vec4((u * uCuRes.x + vQ.x) / uCuRes.x * 2.0 - 1.0, q.y * tall / uCuS.y * 2.0 - 1.0, 0.0, 1.0); return;
  }
  if (uCuWhat == 0) {
    vec4 A = clipOf(cuIn(at, 0.0)), B = clipOf(cuIn(at, tall)); float N = .05, hA = 0.0, hB = tall; if (A.w < N && B.w < N) return;
    if (A.w < N) { float k = (N - A.w) / (B.w - A.w); A = mix(A, B, k); hA = mix(hA, hB, k); } if (B.w < N) { float k = (N - B.w) / (A.w - B.w); B = mix(B, A, k); hB = mix(hB, hA, k); }
    vec2 d = normalize((B.xy / B.w - A.xy / A.w) * uCuRes + 1e-5), m = vec2(-d.y, d.x); vec4 p = mix(A, B, q.y); float near = max(min(A.w, B.w), .05), w = uCuA2.x / near * uCuRes.y / uCuL.y * .25, z = .75 + uCuFocus.y * abs(1.0 / near - 1.0 / uCuFocus.x) * uCuRes.y / uCuL.y * .5, k = max(w, .5), gl = uCuA2.y * uCuSize;
    vB = vec4(k, z, gl, min(1.0, w / .5) * (2.0 * k) / (2.0 * max(k, z * .75))); vQ = vec2((q.x * 2.0 - 1.0) * (k + z + gl * 3.0), 0.0); vH = mix(hA, hB, q.y); p.xy += m * vQ.x * 2.0 / uCuRes * p.w; gl_Position = p; vW.z = exp(-uCuFogK * near); return;
  }
  // a point of light: where a line meets the floor, or a spark that came off it
  float y = .004 * uCuS.y, r = uCuSize * (1.3 + 2.6 * min(L, 1.5)), on = 1.0;
  if (uCuWhat == 1) { on = step(rn(n, 7.0), .35 + .5 * min(L, 1.0)) * (.35 + .65 * step(.3, rn(n, floor(uCuTime * (2.0 + b * 7.0)) + 200.0))) * uCuA3.x; }
  else { float life = 1.2 + 3.5 * rn(id, 42.0), k = uCuTime / life + rn(id, 43.0) * 9.0, no = floor(k), f = k - no, h1 = rn(id, 50.0 + mod(no, 900.0)), h2 = rn(id + 9000.0, 50.0 + mod(no, 900.0)); float far = uCuA3.y * (.15 + h1 * h1) * life;
    y += far * (f - .35 * f * f); at += (vec2(h2, rn(id + 20000.0, 50.0 + mod(no, 900.0))) - .5) * uCuS.y * .05 * (.3 + 2.0 * f); r = uCuSize * uCuA3.z * (.6 + 1.1 * h2); on = (1.0 - f) * (1.0 - f) * smoothstep(0.0, .04, f) * (.5 + .5 * sin(uCuTime * (9.0 + 20.0 * h1) + id)) * 1.6; vA.x = .5 + L; vW.x = h2; }
  vec3 P = cuIn(at, y); vec4 p = clipOf(P); if (p.w < .05 || on <= 0.0) return; float z = uCuFocus.y * abs(1.0 / p.w - 1.0 / uCuFocus.x) * uCuRes.y / uCuL.y * .5, R = r + z, wide = uCuWhat == 1 ? 2.2 : 1.0;
  vQ = (q * 2.0 - 1.0) * vec2(wide, 1.0) * 1.6; p.xy += (q * 2.0 - 1.0) * R * 1.6 * vec2(wide, 1.0) * 2.0 / uCuRes * p.w; gl_Position = p; vH = y; vB = vec4(wide, 0.0, 0.0, on * r * r / (R * R)); vW.z = exp(-uCuFogK * p.w);
}`;
const CU_F = CU_HEAD + `
in vec2 vQ; in float vH; flat in vec4 vA, vB; flat in vec3 vW; out vec4 o;
uniform int uCuWhat, uCuCard, uCuHide; uniform sampler2D uCuHear, uCuFar; uniform float uCuRun, uCuPow, uCuTall;
uniform vec3 uCuC, uCuR, uCuU, uCuF; uniform vec4 uCuL; uniform vec2 uCuRes;
uniform float uCuEnd; uniform vec4 uCuB1, uCuB2, uCuB3, uCuFl[4]; uniform vec3 uCuC1, uCuC2, uCuC3, uCuC4;      // fades upward, drops, how many on a line, how short | music, its way up (1 / height of the picture of the music), the foot, how high it burns | falls or rises, flare, runs up at, its length; flares: age, strength
float flares(float y, out float foot) { float s = 0.0; foot = 0.0; for (int i = 0; i < 4; i++) { float a = uCuFl[i].x, k = uCuFl[i].y * uCuB3.y; if (k <= 0.0) continue; foot += k * exp(-a * 4.0); float d = y - a * uCuB3.z * (.8 + .4 * vW.x), w = uCuB3.w; s += k * exp(-a * 1.1) * (d > 0.0 ? exp(-d * d / (w * w * .02)) : exp(d / w)); } return s; }
void main() {
  if (uCuHide == 1) { vec2 f = gl_FragCoord.xy / uCuRes * 2.0 - 1.0; float t = texelFetch(uCuFar, ivec2(gl_FragCoord.xy), 0).x, z = 1.0 / gl_FragCoord.w; if (t < uCuEnd && z * length(vec3(f * uCuL.xy, 1.0)) > t + .02) discard; }          // behind something
  float foot, F = flares(vH, foot), tone = fract(vA.y * .618 + vW.x); vec3 own = mix(uCuC1, uCuC2, tone * tone);
  if (uCuWhat > 0) { float d2 = dot(vQ / vec2(vB.x, 1.0), vQ / vec2(vB.x, 1.0)); float warm = step(.72, vW.x); o = vec4(mix(uCuC3, uCuC4, warm) * (exp(-d2 * 5.0) * 2.5 + exp(-d2 * 30.0) * 3.0) * smoothstep(1.6, .8, sqrt(d2)) * vB.w * (1.0 + foot) * (.4 + vA.x) * vW.z * uCuPow, 0.0); return; }
  float h = vH / vA.w, m = 1.0, m0 = 1.0;
  if (uCuB2.x > 0.0) { m = texture(uCuHear, vec2(vA.z * 31.0 / 32.0 + .5 / 32.0, min(vH * uCuB2.y, .98))).r; m0 = texture(uCuHear, vec2(vA.z * 31.0 / 32.0 + .5 / 32.0, .02)).r; m = mix(1.0, .02 + m * m * 2.6, uCuB2.x); m0 = mix(1.0, .05 + m0 * 2.0, uCuB2.x); }
  float body = mix(1.0, .10 + .9 * exp(-h * 2.6), uCuB1.x) * smoothstep(1.0, .55, h);
  // drops of light: they come down (or go up) the line, each line at a pace and place of its own, and splash where they land
  float pace = .55 + .9 * vW.y, x = fract(uCuB3.x * (vH / uCuTall * uCuB1.z * (.7 + .6 * vW.x) + uCuRun * pace) + vW.x * 7.3), e = max(fwidth(x), 1e-4); e = e > .5 ? .01 : e;
  float run = exp(-x * uCuB1.w) + smoothstep(1.0 - max(e * 1.5, .006), 1.0, x), x0 = fract(uCuB3.x * uCuRun * pace + vW.x * 7.3), land = exp(-x0 * uCuB1.w * .6) + smoothstep(.97, 1.0, x0);
  float L = vA.x * (body * mix(1.0, .18, min(uCuB1.y, 1.0)) + run * uCuB1.y * 1.5 * smoothstep(1.0, .7, h) * (.35 + .65 * body)) * m + vA.x * F * body * 2.0;
  float burn = uCuB2.z * (.25 + .75 * vA.x) * (exp(-vH / uCuB2.w) * .9 + exp(-vH / (uCuB2.w * .18)) * 2.2) * (m0 + foot * 1.6) * mix(1.0, .45 + land * 1.5, min(uCuB1.y, 1.0));
  float d = abs(vQ.x), c = (1.0 - smoothstep(max(vB.x - vB.y, 0.0), vB.x + vB.y, d)) * vB.w; if (vB.z > 0.0) c += .05 * exp(-d / vB.z) * vB.w * min(1.0, vA.x) * smoothstep(3.0, 2.0, (d - vB.x) / vB.z);
  float hot = smoothstep(.5, 3.0, L); vec3 col = own * L * (1.0 - .6 * hot) + vec3(dot(own, vec3(.3, .5, .2)) * .9 + .1) * L * hot * .6 + mix(own, uCuC3, .75) * burn;
  o = vec4(col * c * vW.z * uCuPow, 0.0);
}`;
/* what other shaders ask the curtain; they say beforehand what the air is like: #define CU_DENS(p) */
const CU_ASK = CU_SHAPE + `
uniform sampler2D uCard; uniform vec4 uCuM, uCuM2; uniform vec3 uCuTint; uniform float uCuMir; uniform vec2 uCuFarK;      // mist: how much, how high, how far it reaches, drift | light on things, light in the air, the card's width in dots, how fast the air swallows it | on the horizon: how many times as far, and from where on a line of sight counts as open
vec3 cuCard(vec2 uv, float spread) { if (uv.x < -spread || uv.x > 1.0 + spread || uv.y < 0.0 || uv.y > 1.0) return vec3(0.0); return textureLod(uCard, uv, log2(max(spread * uCuM2.z, 1.0))).rgb * smoothstep(-spread, spread + 1e-4, min(uv.x, 1.0 - uv.x)); }
// where a line of sight goes through the curtain's wall: how far off, and where along it (0..1 from end to end) and how high
int cuHits(vec3 o, vec3 d, out vec3 h0, out vec3 h1) {
  vec3 v = o - uCuO; vec2 a = vec2(dot(v, uCuA), dot(v, uCuN)), b = vec2(dot(d, uCuA), dot(d, uCuN)); h0 = h1 = vec3(-1.0);
  if (uCuS.z < .01) { if (abs(b.y) < 1e-5) return 0; float t = -a.y / b.y; h0 = vec3(t, (a.x + b.x * t) / uCuS.x + .5, v.y + d.y * t); return t > 0.0 ? 1 : 0; }
  float R = uCuS.x / uCuS.z; a.y += R; float A = max(dot(b, b), 1e-6), B = dot(a, b), q = B * B - A * (dot(a, a) - R * R); if (q <= 0.0) return 0; q = sqrt(q);
  float t = (-B + q) / A; if (t <= 0.0) return 0; vec2 p = a + b * t; h0 = vec3(t, atan(p.x, p.y) / uCuS.z + .5, v.y + d.y * t); t = (-B - q) / A; if (t <= 0.0) return 1; p = a + b * t; h1 = vec3(t, atan(p.x, p.y) / uCuS.z + .5, v.y + d.y * t); return 2;
}
vec3 cuSee(vec3 o, vec3 d, float far, float spread) {      // the lines as a mirrored ray sees them, this far spread out
  if (far > uCuFarK.y) far = 1e9; vec3 a, b, s = vec3(0.0); int n = cuHits(o, d, a, b); if (n > 0 && a.x < far) s += cuCard(vec2(a.y, a.z / uCuS.y), spread * a.x / uCuS.x) * exp(-uCuM2.w * a.x); if (n > 1 && b.x < far) s += cuCard(vec2(b.y, b.z / uCuS.y), spread * b.x / uCuS.x) * exp(-uCuM2.w * b.x); return s * uCuMir;
}
float cuAsh(float x) { return sign(x) * log(abs(x) + sqrt(x * x + 1.0)); }
#define CU_COLS 12
vec3 cuCol(int i, float y, float l) { return textureLod(uCard, vec2((float(i) + .5) / float(CU_COLS), y), l).rgb; }
// the light it throws on a surface: twelve upright strips, each a long part and a bright foot
#ifndef CU_SHADE
#define CU_SHADE(p, q) 1.0
#endif
vec3 cuLit(vec3 p, vec3 n) {
  vec3 s = vec3(0.0); float dw = uCuS.x / float(CU_COLS), lod = log2(uCuM2.z / 16.0);
  for (int i = 0; i < CU_COLS; i++) { vec3 A = cuIn(cuAt((float(i) + .5) / float(CU_COLS)), 0.0), a = A - p; vec2 w = vec2(a.y, a.y + uCuS.y * .6), f = vec2(a.y, a.y + uCuS.y * .06); float q2 = dot(a.xz, a.xz) + dw * dw * .12, e = dot(a.xz, n.xz); w = vec2(w.x / sqrt(w.x * w.x + q2), w.y / sqrt(w.y * w.y + q2)); vec2 c = vec2(1.0 / sqrt(a.y * a.y + q2), 0.0);
    float wy = a.y + uCuS.y * .6, fy = a.y + uCuS.y * .06; float lng = e / q2 * (w.y - w.x) + n.y * (c.x - 1.0 / sqrt(wy * wy + q2)), sht = e / q2 * (fy / sqrt(fy * fy + q2) - w.x) + n.y * (c.x - 1.0 / sqrt(fy * fy + q2));
    s += (cuCol(i, .25, lod) * max(lng, 0.0) + cuCol(i, .03, lod - 3.0) * max(sht, 0.0)) * CU_SHADE(p, A + vec3(0.0, uCuS.y * .12, 0.0)); }
  return s * dw / 3.1416 * uCuM2.x;
}
float cuSeg(vec3 a, vec3 d, float far, float L, float r) {      // the air one upright strip lights along a line of sight
  float m = dot(a, d), n = d.y, qa = max(1.0 - n * n, 1e-4), qb = a.y - m * n, qc = dot(a, a) - m * m, s0 = -qb / qa, h0 = sqrt(max(qc - qb * qb / qa, 0.0) + r * r), k = sqrt(qa), I = (cuAsh((L - s0) * k / h0) + cuAsh(s0 * k / h0)) / k, s = clamp(s0, 0.0, L), t = m + n * s;
  vec3 P = a + vec3(0.0, s, 0.0); float h = sqrt(max(dot(P, P) - t * t, 0.0) + r * r), tc = clamp(t, 0.0, far), w = atan((far - t) / h) + atan(t / h), f = h / (tc + .05 * uCuS.x); return I * max(w, 0.0) * exp(-uCuM2.w * (tc + h)) * (.5 + 1.4 * exp(-f * 9.0));
}
#ifdef CU_DENS
vec3 cuMist(vec3 o, vec3 d, float far) {                     // the low bank of mist it stands in, which goes on to both sides
  vec3 a, b, s = vec3(0.0); int n = cuHits(o, d, a, b); for (int i = 0; i < n; i++) { vec3 h = i == 0 ? a : b; float x = uCuS.z > 4.0 ? 0.0 : max(abs(h.y - .5) - .5, 0.0) * uCuS.x / uCuM.z, y = max(h.z, 0.0), u = clamp(h.y, .04, .96); vec3 p = o + d * h.x; if (uCuFarK.x > 1.0) p = (p - uCuO) / uCuFarK.x;
    float bank = .6 + .8 * CU_DENS(p * vec3(.7, 1.3, .7) + vec3(uCuM.w, 0.0, 0.0)); float rise = uCuM.y * (.6 + .5 * bank);
    s += mix(textureLod(uCard, vec2(u, .12), log2(uCuM2.z / 8.0)).rgb, textureLod(uCard, vec2(.5, .5), 12.0).rgb * 2.0, .6) * (exp(-y / rise) + .12 * exp(-y / (rise * 3.5))) * bank / (1.0 + x * x) * exp(-max(h.x - far, 0.0) / (uCuS.x * .06)) * exp(-uCuM2.w * h.x); }
  return s * uCuM.x;
}
vec3 cuAir(vec3 o, vec3 d, float far) {
  if (far > uCuFarK.y) far = 1e9; vec3 s = vec3(0.0); float dw = uCuS.x / float(CU_COLS), lod = log2(uCuM2.z / 16.0);
  if (uCuM2.y > 0.0) for (int i = 0; i < CU_COLS; i++) { vec3 a = cuIn(cuAt((float(i) + .5) / float(CU_COLS)), 0.0) - o; s += cuCol(i, .25, lod) * cuSeg(a, d, far, uCuS.y * .65, dw * .7) + cuCol(i, .03, lod - 3.0) * cuSeg(a, d, far, uCuS.y * .06, dw * .7); }
  return (s * dw / 12.566 * uCuM2.y + (uCuM.x > 0.0 ? cuMist(o, d, far) : vec3(0.0))) * uCuTint;
}
#endif
`;

const CU = (() => {
  const pct = (v) => Math.round(v * 100) + '%', off = (f) => (v) => (v ? f(v) : 'off'), x2 = (v) => v.toFixed(2) + '×', int = (v) => String(Math.round(v));
  const ON = { cur: 'on' }, sub = (text, when) => ({ type: 'sub', text, when: when || ON });
  const r = (k, label, min, max, value, format, tip, more) => ({ k, label, min, max, step: max - min > 60 ? 1 : max - min > 1.5 ? .01 : .005, value, format, tip, when: ON, ...(more || {}) });
  const ch = (k, label, value, options, tip, more) => ({ k, label, type: 'chips', value, options, tip, when: ON, ...(more || {}) });
  const col = (k, label, value) => ({ k, type: 'color', label, value, when: ON });
  /** The panel's tab. o: { len: how a length is written, width, height, dist, thick, far: the defaults in the page's own measure, big: the longest, place: more rows for where it stands } */
  function tab(o) {
    return { id: 'curtain', name: 'Curtain', groups: [
      { name: 'Light curtain', open: true, pin: true, rows: [
        ch('cur', 'Light curtain', 'off', [['off', 'Off'], ['on', 'On']], 'A wall of thin upright lines of light, burning white where they stand on the floor. Water, haze and mist are lit by them.', { seg: true, when: undefined }),
        r('curp', 'Brightness', 0, 4, .8, pct, ''),
      ] },
      { name: 'Lines', open: true, rows: [
        r('curn', 'How many', 20, 1600, 900, int, '', { step: 10 }),
        r('curt', 'Thickness', .2, 8, .6, x2, 'Far off a line is never thinner than a dot of the screen; it gets fainter instead.'),
        r('curvar', 'Uneven brightness', 0, 1, .85, off(pct), 'A few lines stand out and most stay faint.'),
        r('curgap', 'Dark gaps', 0, 1, .7, off(pct), 'The lines gather in groups with darkness between them.'),
        r('curgrp', 'Groups', 2, 60, 22, int, '', { step: 1, when: { cur: 'on', curgap: '>0' } }),
        r('curmid', 'One bright beam', 0, 1, .8, off(pct), 'The lines are brightest in one place and dimmer to both sides.'),
        r('curmx', 'Where', -.5, .5, .08, (v) => (Math.abs(v) < .005 ? 'middle' : Math.round(Math.abs(v) * 200) + '% ' + (v < 0 ? 'left' : 'right')), '', { when: { cur: 'on', curmid: '>0' } }),
        r('curmw', 'How wide', .02, .6, .1, pct, '', { when: { cur: 'on', curmid: '>0' } }),
        r('curhv', 'Uneven heights', 0, 1, .25, off(pct), ''),
        r('curfade', 'Fades upward', 0, 1, .6, off(pct), ''),
        r('curglow', 'Glow round a line', 0, 30, 3, off((v) => int(v) + ' px'), ''),
        { type: 'buttons', buttons: [{ label: 'Other lines', onClick: () => o.deal() }], when: ON },
        sub('Colours'),
        col('c_cur1', 'Lines', '#149cc4'), col('c_cur2', 'Some of them', '#86daf0'), col('c_curf', 'At the foot', '#d4f3ff'), col('c_curs', 'Warm sparks', '#ffb27a'),
      ] },
      { name: 'Where it stands', open: true, rows: [
        r('curd', o.distName, o.distMin, o.big, o.dist, o.len, o.distTip, { step: .05, when: { cur: 'on', curgo: '!far' } }),
        r('curw', 'Width', o.width * .1, o.big * 4, o.width, o.len, '', { step: .05 }),
        r('curh', 'Height', o.height * .05, o.big * 3, o.height, o.len, '', { step: .05 }),
        r('curx', 'Sideways', -o.big, o.big, 0, o.len, '', { step: .05 }),
        r('curb', 'Bends round', 0, 360, 0, off((v) => int(v) + '°'), 'The ends come toward you. 360°: a closed ring round ' + o.ringTip + ', as wide as Width makes it.', { step: 1 }),
        r('curdp', 'Depth', 0, o.width * .5, o.width * .06, off(o.len), 'The lines stand one behind the other, so they pass each other as the camera moves.'),
        ...o.place,
      ] },
      { name: 'Drops of light', open: true, rows: [
        r('currun', 'Drops', 0, 1.5, .35, off(pct), 'Light runs along the lines. At 100% only the drops are left.'),
        r('cursp', 'Falls or rises', -3, 3, .35, (v) => (v ? (v > 0 ? 'falls ' : 'rises ') + x2(Math.abs(v)) : 'still'), 'To the right the light rains down and splashes on the floor. To the left it goes up.', { when: { cur: 'on', currun: '>0' } }),
        r('curcnt', 'On each line', .2, 8, 1, x2, '', { when: { cur: 'on', currun: '>0' } }),
        r('curlen', 'Long tails', 0, 1, .55, pct, '', { when: { cur: 'on', currun: '>0' } }),
        r('curlive', 'Restless', 0, 1, .35, off(pct), 'Each line swells and sinks at a pace of its own.'),
        r('cursway', 'Sways', 0, 1, 0, off(pct), 'Like cloth in a draught.'),
      ] },
      { name: 'Music and beat', open: true, rows: [
        r('curmus', 'Plays the music', 0, 1, 0, off(pct), 'Each line plays its own slice of the sound, and the sound climbs up the line. It listens to the file in the Sound tab; without one a made-up tune plays along with the tempo.'),
        ch('cursort', 'Low to high', 'out', [['side', 'Left to right'], ['out', 'From the middle'], ['any', 'Mixed']], '', { seg: true, when: { cur: 'on', curmus: '>0' } }),
        r('curclimb', 'Sound climbs', .1, 2, .6, (v) => v.toFixed(2) + ' s', 'How long a sound takes to reach the top.', { when: { cur: 'on', curmus: '>0' } }),
        r('curfall', 'Dies away in', .05, 1, .2, (v) => v.toFixed(2) + ' s', '', { when: { cur: 'on', curmus: '>0' } }),
        sub('Flare'),
        ch('curon', 'Flares up', 'off', [['off', 'By hand'], ['beat', 'Each beat'], ['bar', 'Each bar'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat']], 'The foot blazes up and a wave of light climbs the lines. Also the Flare pad (key J).'),
        r('curfl', 'Strength', 0, 3, 1, off(pct), ''),
        r('curup', 'Climbs', .1, 4, 1, x2, '1×: to the top in a second.'),
        r('curfll', 'Length of the wave', .02, 1, .18, pct, ''),
      ] },
      { name: 'Foot, sparks and mist', open: true, rows: [
        r('curfoot', 'Burns at the foot', 0, 4, 1, off(pct), ''),
        r('curfh', 'How high', .005, .4, .02, (v) => (v * 100).toFixed(1) + '%', 'As a share of the curtain\'s height.'),
        r('curdot', 'Points of light', 0, 3, 1, off(pct), 'Where the lines meet the floor.'),
        r('curspk', 'Sparks', 0, 1500, 220, off(int), 'Specks that come off the foot and float up.', { step: 10 }),
        r('curspu', 'They rise', .05, 4, 1, x2, '', { when: { cur: 'on', curspk: '>0' } }),
        r('cursps', 'Size', .3, 5, 1, x2, '', { when: { cur: 'on', curspk: '>0' } }),
        sub('Mist'),
        r('curmist', 'Mist', 0, 3, 1, off(pct), 'A low bank on the horizon that goes on to both sides of the curtain.'),
        r('curmh', 'How high', .01, 1, .05, pct, 'As a share of the curtain\'s height.', { when: { cur: 'on', curmist: '>0' } }),
        r('curmr', 'Reaches out', .05, 3, .8, pct, 'To both sides, as a share of its width.', { when: { cur: 'on', curmist: '>0' } }),
        sub('Its light'),
        r('curlit', 'On the floor and things', 0, 4, 1, off(pct), ''),
        r('curmir', 'Mirrored', 0, 4, 1, off(pct), 'How strongly wet and polished things mirror it.'),
        r('curair', 'In the haze', 0, 4, 1, off(pct), ''),
      ] },
    ] };
  }
  const LOOKS = { hero: ['curp', 'curn', 'curfoot', 'curmist', 'currun', 'curfl', 'curmus'], line: [], value: [] };
  let hits0 = {};
  const start = () => ({ curT: 30, curR: 0, curSeed: 1, curF: [] });            // its clocks, in the page's S
  function flare(S, s) { S.curF.unshift({ age: 0, s: typeof s === 'number' ? s : 1 }); S.curF.length = Math.min(4, S.curF.length); }
  /** b0, b1: the beat before and now. */
  function step(V, S, dt, b0, b1) {
    const hs = window.Confluence && Confluence.sound && Confluence.sound.hits ? Confluence.sound.hits() : {}, on = V.curon; if (V.cur !== 'on') { hits0 = { ...hs }; return; }
    S.curT += dt; S.curR += dt * V.cursp * .5; for (const f of S.curF) f.age += dt; S.curF = S.curF.filter((f) => f.age < 6);
    if (on === 'beat' ? Math.floor(b1) !== Math.floor(b0) : on === 'bar' ? Math.floor(b1 / 4) !== Math.floor(b0 / 4) : hs[on] !== undefined && hits0[on] !== undefined && hs[on] !== hits0[on]) flare(S, 1);
    hits0 = { ...hs };
  }
  const lin = (h) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2)), HEAR = new Float32Array(32 * 32);
  /** What a frame needs. p: { O, A, N: where it stands (see CU_SHAPE), thick: a line at 1x, fog: how fast the air swallows it, air: how much haze there is, hear(slice, seconds ago) or null, px: picture height / 1080, far: how many times as large and as far, for the horizon (O is then already that far off), end: how far away a line of sight counts as open } */
  function pack(V, S, p) {
    if (V.cur !== 'on' || V.curp <= 0) return null; const K = p.far || 1, W = V.curw * K, H = V.curh * K, fl = []; for (let i = 0; i < 4; i++) fl.push(S.curF[i] ? S.curF[i].age : 99, S.curF[i] ? S.curF[i].s : 0, 0, 0);
    const play = V.curmus > 0 && p.hear; if (play) for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) HEAR[i + 32 * j] = p.hear(i / 31, j / 31 * V.curclimb);
    return { n: Math.round(V.curn), dots: V.curdot > 0, sparks: Math.round(V.curspk), hear: play ? HEAR : null, u: {
      uCuO: p.O, uCuA: p.A, uCuN: p.N, uCuS: [W, H, V.curb * Math.PI / 180, V.curdp * K], uCuCount: Math.round(V.curn), uCuTime: S.curT, uCuRun: S.curR, uCuSeed: S.curSeed, uCuFogK: p.fog / K, uCuFarK: [K, K > 1 ? p.end : 1e8], uCuEnd: K > 1 ? p.end : 1e8, uCuSize: p.px, uCuPow: V.curp * V.curp * 1.5, uCuTall: H,
      uCuMid: [V.curmid, V.curmx + .5, V.curmw], uCuA1: [V.curvar, Math.round(V.curgrp), V.curgap, V.curhv], uCuA2: [V.curt * p.thick * K, V.curglow, V.curlive, V.cursway * W * .03], uCuA3: [V.curdot, V.curspu * H * .09, V.cursps * 1.3, ['side', 'out', 'any'].indexOf(V.cursort)],
      uCuB1: [V.curfade, V.currun, V.curcnt, 3 + 40 * Math.pow(1 - V.curlen, 2)], uCuB2: [play ? V.curmus : 0, 1 / H, V.curfoot, V.curfh * H], uCuB3: [V.cursp < 0 ? -1 : 1, V.curfl, V.curup * H, V.curfll * H], uCuFl: fl, uCuC1: lin(V.c_cur1), uCuC2: lin(V.c_cur2), uCuC3: lin(V.c_curf), uCuC4: lin(V.c_curs),
      uCuM: [V.curmist * 6, V.curmh * H, V.curmr * W, S.curT * V.curw * .002], uCuM2: [V.curlit, V.curair * p.air * .3 / K, 1, p.fog / K], uCuMir: V.curmir * 2, uCuTint: [1, 1, 1] } };
  }
  /** The drawing. units: texture units nobody else uses meanwhile { hear, far }. */
  function create(gl, units, phone) {
    const CW = phone ? 1024 : 2048, CH = phone ? 128 : 256, make = (t, s) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error('curtain: ' + gl.getShaderInfoLog(h)); return h; };
    const p = gl.createProgram(); gl.attachShader(p, make(gl.VERTEX_SHADER, CU_V)); gl.attachShader(p, make(gl.FRAGMENT_SHADER, CU_F)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('curtain: ' + gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i), name = a.name.replace('[0]', ''); u[name] = { l: gl.getUniformLocation(p, a.name), t: a.type }; }
    const set = (o) => { for (const k in o) { const q = u[k], v = o[k]; if (!q || v === undefined) continue; if (q.t === gl.FLOAT) gl.uniform1f(q.l, v); else if (q.t === gl.FLOAT_VEC2) gl.uniform2fv(q.l, v); else if (q.t === gl.FLOAT_VEC3) gl.uniform3fv(q.l, v); else if (q.t === gl.FLOAT_VEC4) gl.uniform4fv(q.l, v); else gl.uniform1i(q.l, v); } };
    const none = gl.createVertexArray(), tex = gl.createTexture(), fb = gl.createFramebuffer(), ear = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + units.hear);
    const par = (min, mag) => { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); };
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, Math.log2(CW) + 1, gl.RGBA16F, CW, CH); par(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindTexture(gl.TEXTURE_2D, ear); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, 32, 32); par(gl.LINEAR, gl.LINEAR); gl.bindTexture(gl.TEXTURE_2D, null); const bytes = new Uint8Array(1024);
    const begin = (c) => { gl.useProgram(p); gl.bindVertexArray(none); gl.activeTexture(gl.TEXTURE0 + units.hear); gl.bindTexture(gl.TEXTURE_2D, ear); set(c.u); set({ uCuHear: units.hear, uCuFar: units.far }); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); }, end = () => { gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0 + units.hear); gl.bindTexture(gl.TEXTURE_2D, null); };
    return {
      tex,
      /** Draws the card; before anything asks it. */
      card(c) {
        c.u.uCuM2[2] = CW; if (c.hear) { for (let i = 0; i < 1024; i++) bytes[i] = Math.max(0, Math.min(255, c.hear[i] * 210)); gl.activeTexture(gl.TEXTURE0 + units.hear); gl.bindTexture(gl.TEXTURE_2D, ear); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 32, 32, gl.RED, gl.UNSIGNED_BYTE, bytes); }
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, CW, CH); gl.disable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); begin(c); set({ uCuCard: 1, uCuWhat: 0, uCuHide: 0, uCuRes: [CW, CH], uCuFogK: 0, uCuFocus: [1, 0] }); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, c.n); end();
        gl.activeTexture(gl.TEXTURE0 + units.hear); gl.bindTexture(gl.TEXTURE_2D, tex); gl.generateMipmap(gl.TEXTURE_2D); gl.bindTexture(gl.TEXTURE_2D, null);
      },
      /** Draws it as seen, into what is bound now. cam: { uCuC, uCuR, uCuU, uCuF, uCuL, uCuRes, uCuFocus, uCuHide }; k: a factor on its light. */
      draw(c, cam, k) { begin(c); set(cam); set({ uCuCard: 0, uCuPow: c.u.uCuPow * (k || 1) }); set({ uCuWhat: 0 }); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, c.n); if (c.dots) { set({ uCuWhat: 1 }); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, c.n); } if (c.sparks) { set({ uCuWhat: 2 }); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, c.sparks); } end(); },
    };
  }
  return { tab, LOOKS, start, forget: () => { hits0 = {}; }, flare, step, pack, create };
})();
