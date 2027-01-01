'use strict';
/* Star Tunnel, the shaders. Everything lives in a straight tunnel first: d = metres ahead of you, v = how far round the wall (0..1), or x, y across it. local() gives the wall's shape there:
   a closed ring, or (uCurl) a sheet that rolls up like a breaking wave; warp() then bends the whole straight space along the way ahead (uPath, worked out in app.js).
   The floor is flat in the straight space, so its mirror picture is the tunnel turned over at the floor (uMir) before it is bent, and fits however the tunnel bends.
   Nothing is stored: a star is its number, the clocks and how many times it has come round (see STAR). */
const ST_HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPath; uniform vec4 uTube;    // radius, length, how much narrower at the end, how much wider at the mouth
uniform vec4 uForm;                              // sway, uneven, metres flown (wraps at 4096), bulge where a ring of light passes
uniform vec2 uCurl; uniform vec4 uRings[8]; uniform float uRingW;   // curl here and at the far end; rings of light: where, how strong
uniform vec3 uCam, uFwd, uRight, uUp; uniform vec2 uLens; uniform float uFloorY, uMir, uFloorOn;
const float TAU = 6.2831853;
vec3 h3(int a, int b, int c){ uvec3 v = uvec3(a + 4096, b + 77777, c + 9) * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return vec3(v >> 8u) / 16777216.0; }
float ringAt(float d){ float s = 0.0; for (int i = 0; i < 8; i++) if (uRings[i].y > 0.0) { float x = (d - uRings[i].x) / uRingW; s += uRings[i].y * exp(-x * x); } return s; }
vec3 local(float d, float v){
  float e = clamp(d / uTube.y, 0.0, 1.0), a = mix(uCurl.x, uCurl.y, e), s = d + uForm.z;
  float ph = mix(-3.14159265 + TAU * v, -1.745 + 12.741 * v, a), r = uTube.x * mix(1.0, 2.8 * exp(-2.17 * v), a);
  r *= (1.0 + uTube.w * exp(-max(d, 0.0) / (2.2 * uTube.x))) * mix(1.0, uTube.z, e * e * (3.0 - 2.0 * e));
  r *= 1.0 + uForm.y * (0.10 * sin(ph * 2.0 + s * TAU / 128.0) + 0.07 * sin(ph * 3.0 - s * TAU / 64.0 + 1.0) + 0.03 * sin(ph * 5.0 + s * TAU / 32.0));
  if (uForm.w != 0.0) r *= 1.0 + uForm.w * min(ringAt(d), 2.0);
  float w = uForm.x * uTube.x * (0.22 * sin(ph + s * TAU / 256.0) + 0.12 * sin(ph * 2.0 + 1.3 - s * TAU / 128.0));
  return vec3(sin(ph) * r, cos(ph) * r, d + w); }
vec3 warp(vec3 p){ if (uMir > 0.5) p.y = 2.0 * uFloorY - p.y;
  float x = clamp((p.z + 2.0 * uTube.x) / (uTube.y + 2.0 * uTube.x), 0.0, 1.0) * 255.0; int i = min(int(x), 254); float f = x - float(i);
  vec3 P = mix(texelFetch(uPath, ivec2(i, 0), 0).xyz, texelFetch(uPath, ivec2(i + 1, 0), 0).xyz, f), A = mix(texelFetch(uPath, ivec2(i, 1), 0).xyz, texelFetch(uPath, ivec2(i + 1, 1), 0).xyz, f), B = mix(texelFetch(uPath, ivec2(i, 2), 0).xyz, texelFetch(uPath, ivec2(i + 1, 2), 0).xyz, f);
  return P + A * p.x + B * p.y; }
const float NEAR = 0.08, FAR = 3000.0;
vec4 proj(vec3 w){ vec3 q = w - uCam; float z = dot(q, uFwd); return vec4(dot(q, uRight) / uLens.x, dot(q, uUp) / uLens.y, z * (FAR + NEAR) / (FAR - NEAR) - 2.0 * FAR * NEAR / (FAR - NEAR), z); }
// the same spot of the picture, a little nearer: so that a star lies on its wall and not in it
vec4 proud(vec3 w){ vec4 c = proj(w), n = proj(mix(w, uCam, 0.008)); if (c.w > NEAR && n.w > NEAR * 0.5) c.z = n.z * c.w / n.w; return c; }
float edge(float v, float d){ float a = mix(uCurl.x, uCurl.y, clamp(d / uTube.y, 0.0, 1.0)); return mix(1.0, smoothstep(-0.01, 0.05, v) * smoothstep(1.0, 0.9, v), smoothstep(0.0, 0.12, a)); }
`;
const ST_LITV = `
uniform vec4 uEnd, uBand, uWall; uniform vec3 uEndC, uWallC, uMilkA, uMilkB, uRingC;   // uEnd: how strong, how far it reaches, threads, ground light; uBand: where, twist, how wide, how strong; uWall: lean (cos², sin²), loud low notes, grain of the band
float ivn(vec2 p, ivec2 m){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); ivec2 a = ((i % m) + m) % m, b = (a + 1) % m; return mix(mix(h3(a.x, a.y, m.x).x, h3(b.x, a.y, m.x).x, f.x), mix(h3(a.x, b.y, m.x).x, h3(b.x, b.y, m.x).x, f.x), f.y); }
uniform float uMist; vec3 mist(float d){ float e = clamp(d / uTube.y, 0.0, 1.0); return uEndC * uEnd.x * uMist * (0.04 * e * e + 0.3 * pow(e, 6.0) + 2.2 * pow(e, 16.0)); }
float endLight(float d){ float u = max(uTube.y - d, 0.0); return uEnd.x * (1.6 * exp(-u / (uTube.y * 0.035 + 2.0)) + 0.5 * exp(-u / (uTube.y * 0.11 * uEnd.y)) + 0.10 * exp(-u / (uTube.y * 0.32 * uEnd.y))); }
`;
const ST_LIT = ST_LITV + `uniform float uHalo; flat in vec2 vHot; uniform vec2 uPic;
// the light that hangs in the air round the end, as it is seen: vHot = where the end lies in the picture
vec3 halo(float d){ vec2 q = (gl_FragCoord.xy / uPic * 2.0 - 1.0 - vHot) * uLens; float a = dot(q, q) / pow(uTube.x * uTube.z * 1.5 / uTube.y, 2.0), e = clamp(d / uTube.y, 0.0, 1.0); return uEndC * uEnd.x * uMist * uHalo * e * (0.65 * exp(-a * 0.35) + 0.22 / (1.0 + a * 0.5) + 0.05 / (1.0 + a * 0.03)); }
`;
const ST_HOT = 'flat out vec2 vHot; void hot(){ vec4 c = proj(warp(vec3(0.0, 0.0, uTube.y))); vHot = c.w > 0.1 ? c.xy / c.w : vec2(99.0); }\n';
const ST_WALL_V = ST_HEAD + ST_HOT + `
uniform ivec2 uGridN; out vec2 vSV; out float vY;
void main(){ hot(); int q = gl_InstanceID, k = gl_VertexID; int row = q; ivec2 c = ivec2(k >> 1, row + (k & 1)); float t = float(c.y) / float(uGridN.y); float d = -1.6 * uTube.x + (uTube.y + 1.6 * uTube.x) * (0.25 * t + 0.75 * t * t);
  float v = float(c.x) / float(uGridN.x); vec3 p = local(d, v); vSV = vec2(d, v); vY = p.y; gl_Position = proj(warp(p)); }`;
const ST_WALL_F = ST_HEAD + ST_LIT + `
in vec2 vSV; in float vY; layout(location = 0) out vec4 o; uniform vec4 uNet, uNet2; uniform vec3 uNetC;   // uNet: how strong, metres between rings, lines round, width px; uNet2: fine lines, broken, px scale
float fw1(float x){ return length(vec2(dFdx(x), dFdy(x))); }
// lines every st, w px wide; where they get too close they become their own mean
float lines(float x, float st, float w, float fx){ float a = abs(fract(x / st - 0.5) - 0.5) * st / fx, one = clamp(w * 0.5 + 0.5 - a, 0.0, 1.0), crowd = fx * w / st; return mix(one, min(crowd, 1.0), smoothstep(0.2, 0.6, crowd / w)); }
float thread(float x, float y, int nx, int ny, float fx){ return mix(ivn(vec2(x, y), ivec2(nx, ny)), 0.5, smoothstep(0.35, 0.9, fx)); }
void main(){
  if (uFloorOn > 0.5 && vY < uFloorY - (uMir > 0.5 ? 0.0 : 0.05 * uTube.x)) discard; float d = vSV.x, v = vSV.y, s = d + uForm.z, fs = fw1(d) + 1e-6, fv = fw1(v) + 1e-7, ring = ringAt(d), E = endLight(d);
  float fib = 1.0;
  if (uEnd.z > 0.0) {
    float r = thread(s, v * 4.0, 4096, 4, fs) * 0.9 + thread(s * 4.0, v * 7.0 + 3.0, 16384, 7, fs * 4.0) + thread(s * 16.0, v * 11.0, 65536, 11, fs * 16.0) * 0.8;
    float l = thread(v * 96.0, s / 32.0, 96, 128, fv * 96.0) * 0.9 + thread(v * 480.0, s / 16.0, 480, 256, fv * 480.0) + thread(v * 1900.0, s / 16.0, 1900, 256, fv * 1900.0) * 0.8;
    float n = (r * uWall.x + l * uWall.y) / 2.7; fib = mix(1.0, pow(clamp(n * 1.55, 0.0, 1.6), 4.0) * 1.5, min(uEnd.z, 1.0)); }
  float ed = edge(v, d);
  vec3 c = uWallC * fib * (uEnd.w * (0.45 + 0.55 * smoothstep(0.0, uTube.y * 0.5, d)) + E * 0.55 + ring * 0.05 + uWall.z * 0.02) + uEndC * E * E * 0.35;
  if (uBand.w > 0.0) {                                                             // the milky way: a band of cloud along the wall
    float x = fract(v - uBand.x - uBand.y * d + 0.5) - 0.5; float w = uBand.z * (0.8 + 0.5 * ivn(vec2(s / 16.0, 3.0), ivec2(256, 8)));
    float n1 = ivn(vec2(s / 8.0, v * 24.0), ivec2(512, 24)), n2 = ivn(vec2(s / 2.0, v * 96.0), ivec2(2048, 96)), n3 = ivn(vec2(s * 2.0, v * 384.0), ivec2(8192, 384)), n = n1 * 0.5 + n2 * 0.3 + n3 * 0.2;
    float g = exp(-x * x / (w * w)), lane = smoothstep(0.35, 0.6, n1 * 0.6 + n2 * 0.4 + 0.25 * abs(x) / w), k = g * g * mix(0.06, 1.0, lane) * pow(n * 1.75, 4.5) * (0.55 + 0.9 * ivn(vec2(s * 8.0, v * 1536.0), ivec2(32768, 1536)));
    c += mix(uMilkA, uMilkB, smoothstep(0.48, 0.72, n2 * 0.5 + n1 * 0.5) * g) * k * uBand.w * (0.11 + 0.15 * ring + 0.25 * min(E, 1.0)) * (1.0 + uWall.z); }
  if (uNet.x > 0.0) {
    float px = uNet.w * uNet2.z, a = lines(s, uNet.y, px, fs) * (0.35 + 0.9 * h3(int(floor(s / uNet.y + 0.5)) & (int(4096.0 / uNet.y) - 1), 5, 1).x), b = lines(v, 1.0 / uNet.z, px, fv) * (0.35 + 0.9 * h3(int(floor(v * uNet.z + 0.5)) % int(uNet.z), 6, 2).x);
    float a2 = lines(s, uNet.y / 4.0, px * 0.7, fs) * 0.35, b2 = lines(v, 0.25 / uNet.z, px * 0.7, fv) * 0.35, br = mix(1.0, smoothstep(0.35, 0.75, ivn(vec2(s / 4.0, v * 20.0), ivec2(1024, 20))) * 1.4, uNet2.y);
    c += uNetC * uNet.x * br * (a + b * 0.7 + (a2 + b2) * uNet2.x) * (0.5 + 1.2 * min(E, 1.5) + ring * 1.6 + uWall.z * 0.4); }
  c += uRingC * ring * 0.03 * fib;
  o = vec4(c * ed + mist(d) + halo(d), 1.0); }`;
const ST_CAP_V = ST_HEAD + ST_HOT + `
void main(){ hot(); vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0; gl_Position = proj(warp(vec3(q * uTube.x * uTube.z * mix(1.15, 2.9, uCurl.y), uTube.y * 0.999))); }`;
const ST_CAP_F = ST_HEAD + ST_LIT + `layout(location = 0) out vec4 o; void main(){ o = vec4(uEndC * uEnd.x * 0.3 + mist(uTube.y) + halo(uTube.y), 1.0); }`;

/* the stars. TRAIL: strips along the way a star moves; else points. Each star belongs to one of eight groups that repeat after different lengths (uLen), so that there are plenty close by and the far end is
   not crowded; each time it comes round it is another star (uCame: how many times each group came round, and how far into it we are) */
const ST_STAR_V = ST_HEAD + ST_LITV + `
uniform float uLen[8]; uniform vec2 uCame[8]; uniform vec4 uStar, uTrail, uMove, uTint; uniform vec3 uCold, uWarm, uSpark; uniform float uPxH;
// uStar: size px, brightness, twinkle, clock; uTrail: length (share of a turn), metres along, gathers in rings, uneven lengths; uMove: turned, differs, high notes, share in the milky way; uTint: warm share, spark share, big stars, trail brightness
out vec4 vC; out vec3 vS; out float vY;
void main(){
#ifdef TRAIL
  int I = gl_InstanceID + 400000; float along = float(gl_VertexID >> 1) / 12.0, side = float(gl_VertexID & 1) * 2.0 - 1.0;
#else
  int I = gl_VertexID;
#endif
  int th = I >> 5, g = th & 7; float L = uLen[g]; vec3 a = h3(th, 1, 200), b = h3(I, 2, 201); float loose = (1.0 - uTrail.z) * (1.0 - uTrail.z);
  float at = fract(a.x + (b.x - 0.5) * (loose + 0.0006)), f = at - uCame[g].y; int k = int(uCame[g].x); if (f < 0.0) { f += 1.0; k++; }
  float d = f * L - 1.2 * uTube.x; vec3 c = h3(I, k, 202), e = h3(I, k, 203), q = h3(I, k, 204), tk = h3(th, k, 205);
  float v = c.x + uMove.x * (1.0 + uMove.y * (tk.x - 0.5)), lit = 1.0; bool milk = e.z < uMove.w;
  if (milk) { float gs = (q.x + q.y + e.x - 1.5) * 1.15; v = uBand.x + uBand.y * d + gs * uBand.z; lit = 0.8 + 0.5 * exp(-gs * gs * 4.0); }
  v = fract(v);
  float big = pow(c.y, 40.0 / max(uTint.z, 0.05)), mag = 0.3 + 0.4 * c.z * c.z + 2.0 * big;
  float tw = 1.0 + (uStar.z * 0.8 + 1.3 * uMove.z) * sin(uStar.w * (1.5 + 6.0 * e.x) + e.y * 40.0); lit *= max(tw, 0.05) * (0.10 + 0.9 * pow(c.z, 5.0) + 2.0 * big) * mix(0.35, 1.0, exp(-max(d, 0.0) / (uTube.y * 0.22)));
  lit *= smoothstep(1.0, 0.72, f) * smoothstep(0.0, 0.03, f);
  float ring = ringAt(d), E = min(endLight(d), 1.5); vec3 col = mix(uCold, vec3(1.0), 0.45 * q.z); if (q.x < uTint.x) col = mix(uWarm, vec3(1.0), 0.25 * q.z); if (e.y < uTint.y) { col = uSpark; }
  col = mix(col, uEndC * 1.1, 0.6 * smoothstep(0.1, 1.0, E)); lit *= 1.0 + 1.4 * E + 2.6 * ring + 0.9 * uWall.z;
  float near = 0.45 + 9.0 / (max(d, 0.0) + 5.0), px = uStar.x * mag * near;
#ifdef TRAIL
  px = uStar.x * (0.3 + 0.35 * c.z * c.z + 0.35 * big) * near;
  float len = uTrail.x * mix(1.0, 0.15 + 2.2 * q.y * q.y, uTrail.w), go = uTrail.y * mix(1.0, 0.2 + 1.6 * q.y, uTrail.w), vv = v - len * along, dd = d + go * along;
  vec3 lp = local(dd, vv), p = warp(lp), n = warp(local(dd - go * 0.02 + 1e-4, vv + len * 0.02 + 1e-5)), ray = p - uCam; float dist = max(length(ray), 0.05); vec3 t = normalize(n - p), s = cross(t, ray / dist); s /= max(length(s), 1e-4);
  float w = max(px * 0.5, 0.55), grow = w + 0.8, per = dist * uLens.y * 2.0 / uPxH; gl_Position = proud(p + s * side * grow * per);
  float dash = smoothstep(0.0, 0.08, along) * smoothstep(1.0, 0.85, along), tail = pow(1.0 - along, 1.5); vS = vec3(side * grow, w, 0.0); vY = lp.y;
  vC = vec4(col * lit * mix(tail, dash * 0.8, step(0.5, e.x)) * min(1.0, px * 0.5 / 0.55) * uTint.w * uStar.y * edge(vv, dd), 1.0);
#else
  vec3 lp = local(d, v); gl_Position = proud(warp(lp)); vY = lp.y; float core = max(px * 0.62, 0.6), halo = core * (2.2 + 7.0 * smoothstep(0.9, 2.4, mag)); halo = min(halo, 120.0);
  gl_PointSize = 2.0 * halo + 1.0; vS = vec3(core, halo, smoothstep(1.1, 2.4, mag)); vC = vec4(col * lit * min(1.0, px * px * 0.38 / 0.36) * uStar.y * edge(v, d), 1.0);
#endif
}`;
const ST_STAR_F = ST_HEAD + `in vec4 vC; in vec3 vS; in float vY; layout(location = 0) out vec4 o;
void main(){ if (uFloorOn > 0.5 && vY < uFloorY) discard;
#ifdef TRAIL
  o = vec4(vC.rgb * clamp(vS.y + 0.5 - abs(vS.x), 0.0, 1.0), 1.0);
#else
  vec2 q = (gl_PointCoord - 0.5) * (2.0 * vS.y + 1.0); float r = length(q), x = r / vS.x, end = clamp(1.0 - r / vS.y, 0.0, 1.0), k = exp(-x * x) * 1.5, h = end * end * 0.12 * vS.z / (1.0 + 0.25 * x);
  vec2 m = abs(q) / vS.x; float ray = vS.z * end * end * (exp(-m.y * 1.6) + exp(-m.x * 1.6)) * 0.35;
  o = vec4(vC.rgb * (k + h + ray), 1.0);
#endif
}`;
const ST_FLOOR_V = ST_HEAD + ST_HOT + `
uniform ivec2 uGridN; out vec3 vL; out vec3 vW;
void main(){ hot(); ivec2 c = ivec2(gl_VertexID >> 1, gl_InstanceID + (gl_VertexID & 1)); float t = float(c.y) / float(uGridN.y), d = -1.6 * uTube.x + (uTube.y * 1.0 + 1.6 * uTube.x) * (0.25 * t + 0.75 * t * t), x = (float(c.x) / float(uGridN.x) * 2.0 - 1.0) * uTube.x * 4.5;
  vL = vec3(x, uFloorY, d); vW = warp(vL); gl_Position = proj(vW); }`;
const ST_FLOOR_F = ST_HEAD + ST_LIT + `
in vec3 vL; in vec3 vW; layout(location = 0) out vec4 o; uniform sampler2D uMirror; uniform vec2 uRes; uniform vec4 uWet, uNet, uNet2, uFl; uniform vec3 uNetC;    // uWet: mirror, blur, ripples, their clock; uFl: grid on the floor, puddles
float fw1(float x){ return length(vec2(dFdx(x), dFdy(x))); }
float lines(float x, float st, float w, float fx){ float a = abs(fract(x / st - 0.5) - 0.5) * st / fx, one = clamp(w * 0.5 + 0.5 - a, 0.0, 1.0), crowd = fx * w / st; return mix(one, min(crowd, 1.0), smoothstep(0.2, 0.6, crowd / w)); }
void main(){ float s = vL.z + uForm.z, x = vL.x, dist = length(vW - uCam), fs = fw1(vL.z) + 1e-6, fx = fw1(x) + 1e-6, E = endLight(vL.z), ring = ringAt(vL.z);
  vec2 uv = gl_FragCoord.xy / uRes; float cosv = clamp(abs(uCam.y - uFloorY) / dist, 0.0, 1.0), fres = mix(0.45, 1.0, pow(1.0 - cosv, 3.5));
  float n1 = ivn(vec2(s * 2.0, x * 2.0 + 512.0), ivec2(8192, 1024)), n2 = ivn(vec2(s * 0.5 + uWet.w * 0.3, x * 0.5 + 256.0), ivec2(2048, 512)), n3 = ivn(vec2(s * 8.0, x * 8.0 + 2048.0), ivec2(32768, 4096)), calm = 1.0 / (1.0 + dist * 0.05);
  vec2 rip = (vec2(ivn(vec2(s * 1.0 + uWet.w, x + 300.0), ivec2(4096, 1024)), ivn(vec2(s * 1.0 - uWet.w * 0.7, x * 1.3 + 700.0), ivec2(4096, 2048))) - 0.5) * uWet.z * 0.05 * calm; rip += (vec2(n1, n3) - 0.5) * uWet.y * 0.02 * calm;
  float rough = uWet.y * mix(1.0, smoothstep(0.3, 0.7, n2), uFl.y); vec3 c = vec3(0.0); float sum = 0.0, j = h3(int(gl_FragCoord.x), int(gl_FragCoord.y), 7).x;
  for (int i = 0; i < 9; i++) { float t = (float(i) + j) / 9.0 * 2.0 - 1.0, w = exp(-t * t * 2.5); vec2 u = uv + rip + vec2(0.0, t * rough * 0.09 * (0.3 + calm)); c += min(texture(uMirror, clamp(u, 0.001, 0.999)).rgb, vec3(6.0)) * w; sum += w; }
  c = c / sum * uWet.x * fres * mix(1.0, 0.45 + 0.75 * smoothstep(0.35, 0.65, n2), uFl.y); c += uWallC * (0.012 * uEnd.w + 0.10 * E * pow(1.0 - cosv, 2.0)) * (0.7 + 0.6 * n1);
  if (uFl.x > 0.0) { float px = uNet.w * uNet2.z, st = uTube.x / 5.0, gx = lines(x, st, px, fx) * (0.3 + 0.9 * h3(int(floor(x / st + 0.5)), 8, 1).x), gs = lines(s, uNet.y, px, fs) * (0.3 + 0.7 * h3(int(floor(s / uNet.y + 0.5)) & (int(4096.0 / uNet.y) - 1), 5, 1).x);
    float g2 = (lines(x, st / 4.0, px * 0.7, fx) + lines(s, uNet.y / 4.0, px * 0.7, fs)) * 0.3 * uNet2.x; vec2 kn = vec2(abs(fract(x / st - 0.5) - 0.5) * st / fx, abs(fract(s / uNet.y - 0.5) - 0.5) * uNet.y / fs) / (px * 1.6); float knot = exp(-dot(kn, kn)) * step(0.6, h3(int(floor(x / st + 0.5)), int(floor(s / uNet.y + 0.5)) & (int(4096.0 / uNet.y) - 1), 3).x);
    c += uNetC * uFl.x * (gx + gs * 0.8 + g2 + knot * 3.0) * (0.4 + 0.9 * min(E, 1.2) + 1.6 * ring) * smoothstep(4.4, 2.0, abs(x) / uTube.x); }
  c += uEndC * E * E * 0.05 + mist(vL.z) * 0.8 + halo(vL.z); o = vec4(c, 1.0); }`;

const ST_VS = `#version 300 es
out vec2 vUv; void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const ST_DOWN = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 d){ vec3 c = texture(uTex, vUv + d * uPx).rgb; return uFirst > 0.5 ? c / (1.0 + 0.25 * max(c.r, max(c.g, c.b))) : c; }
void main(){ o = vec4((s(vec2(0)) * 4.0 + s(vec2(-1, -1)) + s(vec2(1, -1)) + s(vec2(-1, 1)) + s(vec2(1, 1))) / 8.0, 1.0); }`;
const ST_UP = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uTex, uMore; uniform vec2 uPx; uniform float uMix, uOwn;
vec3 s(vec2 d){ return texture(uTex, vUv + d * uPx).rgb; }
void main(){ vec3 c = (s(vec2(-2, 0)) + s(vec2(2, 0)) + s(vec2(0, -2)) + s(vec2(0, 2)) + 2.0 * (s(vec2(-1, -1)) + s(vec2(1, -1)) + s(vec2(-1, 1)) + s(vec2(1, 1)))) / 12.0; o = vec4(c * uMix + texture(uMore, vUv).rgb * uOwn, 1.0); }`;
const ST_FILM = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uTex, uGlow; uniform vec4 uFilm, uFilm2; uniform vec2 uRes;    // exposure, contrast, saturation, dark corners; glow, grain, clock
float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){ vec3 c = texture(uTex, vUv).rgb + texture(uGlow, vUv).rgb * uFilm2.x; c *= uFilm.x; vec2 q = (vUv - 0.5) * 2.0; c *= 1.0 - uFilm.w * smoothstep(0.35, 1.6, length(q));
  float top = max(c.r, max(c.g, c.b)); c = mix(c, vec3(top), smoothstep(0.8, 6.0, top) * 0.7); c = 1.0 - exp(-c); c = pow(c, vec3(0.75));
  c = mix(c, c * c * (3.0 - 2.0 * c), uFilm.y); float l = dot(c, vec3(0.3, 0.59, 0.11)); c = mix(vec3(l), c, uFilm.z);
  o = vec4(c + (h(gl_FragCoord.xy + fract(uFilm2.z) * 91.0) - 0.5) * (1.0 / 255.0 + uFilm2.y * 0.1), 1.0); }`;
