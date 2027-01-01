'use strict';
/* Star Tunnel, the shaders. There is no wall any more: the tunnel is a hollow in a deep sky. Stars lie at every depth round it (gK: how far outside the hollow's edge, as a logarithm), and the clouds are a real volume,
   walked through ray by ray (ST_CLOUD_F), which also says how much of a star at any distance still comes through (uVeil: after 1.5, 5, 15 radii, and all the way).
   1 unit = 10 m: you stand a few metres over the water in something two hundred metres across, which is where the size comes from. Everything lives in a straight tunnel first: d = metres ahead of you, v = how far round the wall (0..1), or x, y across it. local() gives the wall's shape there:
   a closed ring, or (uCurl) a sheet that rolls up like a breaking wave; warp() then bends the whole straight space along the way ahead (uPath, worked out in app.js).
   The floor is flat in the straight space, so its mirror picture is the tunnel turned over at the floor (uMir) before it is bent, and fits however the tunnel bends.
   Nothing is stored: a star is its number, the clocks and how many times it has come round (see STAR). */
const ST_HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPath; uniform vec4 uTube;    // radius, length, how much narrower at the end, how much wider at the mouth
uniform vec4 uForm;                              // sway, uneven, metres flown (wraps at 4096), bulge where a ring of light passes
uniform vec2 uCurl; uniform vec4 uRings[8]; uniform float uRingW;   // curl here and at the far end; rings of light: where, how strong
uniform vec3 uCam, uFwd, uRight, uUp; uniform vec2 uLens; uniform float uFloorY, uMir, uFloorOn;
const float TAU = 6.2831853; float gK = 0.0;
vec3 h3(int a, int b, int c){ uvec3 v = uvec3(a + 4096, b + 77777, c + 9) * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return vec3(v >> 8u) / 16777216.0; }
float ringAt(float d){ float s = 0.0; for (int i = 0; i < 8; i++) if (uRings[i].y > 0.0) { float x = (d - uRings[i].x) / uRingW; s += uRings[i].y * exp(-x * x); } return s; }
vec3 local(float d, float v){
  float e = clamp(d / uTube.y, 0.0, 1.0), a = mix(uCurl.x, uCurl.y, e), s = d + uForm.z;
  float ph = mix(-3.14159265 + TAU * v, -1.745 + 12.741 * v, a), r = uTube.x * mix(1.0, 2.8 * exp(-2.17 * v), a);
  r *= (1.0 + uTube.w * exp(-max(d, 0.0) / (2.2 * uTube.x))) * mix(1.0, uTube.z, e * e * (3.0 - 2.0 * e));
  r *= 1.0 + uForm.y * (0.10 * sin(ph * 2.0 + s * TAU / 128.0) + 0.07 * sin(ph * 3.0 - s * TAU / 64.0 + 1.0) + 0.03 * sin(ph * 5.0 + s * TAU / 32.0));
  r *= exp(gK * mix(1.0, 0.07 + 0.93 * smoothstep(0.30, 0.0, v), a));
  if (uForm.w != 0.0) r *= 1.0 + uForm.w * min(ringAt(d), 2.0);
  float w = uForm.x * uTube.x * (0.22 * sin(ph + s * TAU / 256.0) + 0.12 * sin(ph * 2.0 + 1.3 - s * TAU / 128.0));
  return vec3(sin(ph) * r, cos(ph) * r, d + w); }
vec3 warp(vec3 p){ if (uMir > 0.5) p.y = 2.0 * uFloorY - p.y;
  float x = clamp((p.z + 2.0 * uTube.x) / (uTube.y + 2.0 * uTube.x), 0.0, 1.0) * 255.0; int i = min(int(x), 254); float f = x - float(i);
  vec3 P = mix(texelFetch(uPath, ivec2(i, 0), 0).xyz, texelFetch(uPath, ivec2(i + 1, 0), 0).xyz, f), A = mix(texelFetch(uPath, ivec2(i, 1), 0).xyz, texelFetch(uPath, ivec2(i + 1, 1), 0).xyz, f), B = mix(texelFetch(uPath, ivec2(i, 2), 0).xyz, texelFetch(uPath, ivec2(i + 1, 2), 0).xyz, f);
  return P + A * p.x + B * p.y; }
const float NEAR = 0.05, FAR = 9000.0;
vec4 proj(vec3 w){ vec3 q = w - uCam; float z = dot(q, uFwd); return vec4(dot(q, uRight) / uLens.x, dot(q, uUp) / uLens.y, z * (FAR + NEAR) / (FAR - NEAR) - 2.0 * FAR * NEAR / (FAR - NEAR), z); }
// the same spot of the picture, a little nearer: so that a star lies on its wall and not in it
vec4 proud(vec3 w){ vec4 c = proj(w), n = proj(mix(w, uCam, 0.008)); if (c.w > NEAR && n.w > NEAR * 0.5) c.z = n.z * c.w / n.w; return c; }
float edge(float v, float d){ float a = mix(uCurl.x, uCurl.y, clamp(d / uTube.y, 0.0, 1.0)); return mix(1.0, smoothstep(-0.01, 0.05, v) * smoothstep(1.0, 0.9, v), smoothstep(0.0, 0.12, a)); }
`;
/* what the near wall hides. Where the tunnel bends, a line of sight leaves it and would run on into the tunnel further on, whose stars then shine right through the wall beside you. uNear holds how far ahead (metres along the
   tunnel) the wall is first met at each spot of the picture (ST_NEAR_F); a star further along than its own line of sight could reach in a straight tunnel (d over how far out it lies) belongs to that far stretch, and is left out. */
const ST_THRU = `
uniform sampler2D uNear; uniform float uThru;
float through(vec2 uv, float d, float g){ if (uThru > 0.999) return 1.0; float w = max(textureLod(uNear, uv, 0.0).r, 0.0), a = mix(uCurl.x, uCurl.y, clamp(d / uTube.y, 0.0, 1.0)), R = uTube.x;
  return mix(uThru, 1.0, smoothstep(2.1, 1.35, (max(d, 0.0) * exp(-max(g, 0.0) * (1.0 - 0.6 * a)) - 0.6 * R) / (w + 0.6 * R) / mix(1.0, 2.8, a))); }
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
/* the grid's lines, on the walls and on the floor. uNetX: uneven, lights where they cross, specks along them, clock. Uneven: a few lines are strong, most are faint, and none lies quite where an even grid would have it */
const ST_NET = `
uniform vec4 uNet, uNet2, uNetX; uniform vec3 uNetC;   // uNet: how strong, metres between rings, lines round, width px; uNet2: fine lines, broken, px scale
float fw1(float x){ return length(vec2(dFdx(x), dFdy(x))); }
struct Lane { float lit, off, own; int id; };   // how bright here; px to the nearest line; that line's own strength; its number
Lane lanes(float x, float st, int m, int seed, float w, float fx){
  int b = int(floor(x / st + 0.5)); Lane L = Lane(0.0, 1e5, 0.0, 0); float U = uNetX.x;
  for (int k = -1; k <= 1; k++) { int i = b + k, id = ((i % m) + m) % m; vec3 h = h3(id, seed, 1); float D = (x - (float(i) + (h.y - 0.5) * 0.7 * U) * st) / fx, hi = smoothstep(0.80, 0.98, h.z), own = mix(0.35 + 0.9 * h.x, 0.16 + 0.55 * h.x * h.x + 2.6 * hi, U), wd = w * (1.0 + 0.7 * hi * U);
    L.lit += own * (clamp(wd * 0.5 + 0.5 - abs(D), 0.0, 1.0) * min(wd, 1.0) + 0.05 * U * hi * exp(-abs(D) / (5.0 * w))); if (abs(D) < abs(L.off)) { L.off = D; L.own = own; L.id = id; } }
  float crowd = fx * w / st; L.lit = mix(L.lit, min(crowd, 1.0) * 0.8, smoothstep(0.2, 0.6, crowd / w)); return L; }
// a strong line is not equally bright all along
float swell(float y, int id, int m){ float f = floor(y), t = y - f; t = t * t * (3.0 - 2.0 * t); int i = int(f); return mix(1.0, 0.3 + 1.5 * mix(h3(((i % m) + m) % m, id, 21).x, h3((((i + 1) % m) + m) % m, id, 21).x, t), uNetX.x); }
// a light where two lines cross: a hot point, a little glow, and thin rays that run along both lines
// ga, gb: how a's and b's coordinate change over the picture, per its own pixel (so that the light is round however flat you look over the floor)
float crossing(Lane a, Lane b, vec2 ga, vec2 gb, float room){ if (uNetX.y <= 0.0) return 0.0; vec3 h = h3(a.id, b.id, 22); float s = pow(h.x, 5.0) * (0.25 + 0.75 * min(a.own * b.own, 2.5)) + 0.05 * step(0.5, h.y), p = uNet2.z * (1.0 + 1.6 * s), A = abs(a.off) / p, B = abs(b.off) / p, det = ga.x * gb.y - ga.y * gb.x; det = det < 0.0 ? min(det, -0.02) : max(det, 0.02); vec2 q = vec2(gb.y * a.off - ga.y * b.off, ga.x * b.off - gb.x * a.off) / det / p; float r = dot(q, q), l = sqrt(r);
  return uNetX.y * s * smoothstep(5.0, 16.0, room) * (0.75 + 0.25 * sin(uNetX.w * (1.0 + 2.0 * h.z) + h.y * 40.0)) * (9.0 * exp(-r * 0.45) + 0.9 / (1.0 + r * 0.16) * exp(-r * 0.004) + 1.1 * (exp(-B * B * 1.2) * exp(-l * 0.13) + exp(-A * A * 1.2) * exp(-l * 0.13))); }
// dust that has settled along a line: specks, y = the way along it
float specks(Lane a, vec2 ga, vec2 gy, float y, float st, int m, float fy, int seed){ if (uNetX.z <= 0.0) return 0.0; float c = y / st; int i = int(floor(c)); vec3 h = h3(((i % m) + m) % m, a.id, seed); float gap = st / fy, x = (fract(c) - 0.2 - 0.6 * h.x) * gap, o = a.off + (h.y - 0.5) * 9.0 * uNet2.z, p = uNet2.z * (0.6 + 0.6 * h.z), det = ga.x * gy.y - ga.y * gy.x; det = det < 0.0 ? min(det, -0.02) : max(det, 0.02); vec2 q = vec2(gy.y * o - ga.y * x, ga.x * x - gy.x * o) / det;
  return uNetX.z * pow(h.z, 4.0) * 2.6 * exp(-dot(q, q) / (p * p)) * smoothstep(3.0, 9.0, gap); }
`;
const ST_WALL_F = ST_HEAD + ST_LIT + ST_NET + `
in vec2 vSV; in float vY; layout(location = 0) out vec4 o;
float thread(float x, float y, int nx, int ny, float fx){ return mix(ivn(vec2(x, y), ivec2(nx, ny)), 0.5, smoothstep(0.35, 0.9, fx)); }
void main(){
  if (uFloorOn > 0.5 && vY < uFloorY - (uMir > 0.5 ? 0.0 : 0.05 * uTube.x)) discard; float d = vSV.x, v0 = vSV.y, v = v0 + 1.0 - uWall.w, s = d + uForm.z, fs = fw1(d) + 1e-6, fv = fw1(v0) + 1e-7,   // uWall.w: how far the stars have turned; the lines go with them
    ring = ringAt(d), E = endLight(d);
  float fib = 1.0;
  if (uEnd.z > 0.0) {
    float r = thread(s, v * 4.0, 4096, 4, fs) * 0.9 + thread(s * 4.0, v * 7.0 + 3.0, 16384, 7, fs * 4.0) + thread(s * 16.0, v * 11.0, 65536, 11, fs * 16.0) * 0.8;
    float l = thread(v * 96.0, s / 32.0, 96, 128, fv * 96.0) * 0.9 + thread(v * 480.0, s / 16.0, 480, 256, fv * 480.0) + thread(v * 1900.0, s / 16.0, 1900, 256, fv * 1900.0) * 0.8;
    float n = (r * uWall.x + l * uWall.y) / 2.7; fib = mix(1.0, pow(clamp(n * 1.55, 0.0, 1.6), 4.0) * 1.5, min(uEnd.z, 1.0)); }
  float ed = edge(v0, d); if (uNet.x > 0.0 && ed < 0.02) discard;
  vec3 c = uEnd.z * uWallC * fib * (uEnd.w * (0.45 + 0.55 * smoothstep(0.0, uTube.y * 0.5, d)) + E * 0.55 + ring * 0.05 + uWall.z * 0.02);
  if (uNet.x > 0.0) {
    float px = uNet.w * uNet2.z, st = uNet.y, sv = 1.0 / uNet.z; int ms = int(4096.0 / st), mv = int(uNet.z); Lane a = lanes(s, st, ms, 5, px, fs), b = lanes(v, sv, mv, 6, px, fv), a2 = lanes(s, st / 4.0, ms * 4, 15, px * 0.7, fs), b2 = lanes(v, sv / 4.0, mv * 4, 16, px * 0.7, fv);
    float br = mix(1.0, smoothstep(0.35, 0.75, ivn(vec2(s / 4.0, v * 20.0), ivec2(1024, 20))) * 1.4, uNet2.y), n = a.lit * swell(v * 12.0, a.id, 12) + b.lit * 0.7 * swell(s / 16.0, b.id, 256) + (a2.lit + b2.lit) * 0.4 * uNet2.x;
    vec2 gs = vec2(dFdx(d), dFdy(d)) / fs, gv = vec2(dFdx(v0), dFdy(v0)) / fv; float pt = crossing(a, b, gs, gv, min(st / fs, sv / fv)) + specks(a, gs, gv, v, sv / 6.0, mv * 6, fv, 23) + specks(b, gv, gs, s, st / 6.0, ms * 6, fs, 24);
    c += uNet.x * (uNetC * n * br + mix(uNetC, vec3(1.0), 0.6) * pt) * (0.5 + 1.2 * min(E, 1.5) + ring * 1.6 + uWall.z * 0.4); }
  c += uRingC * ring * 0.03 * fib;
  o = vec4(c * ed * min(uEnd.z * 1.4 + uNet.x, 1.0), 1.0); }`;
const ST_NEAR_F = ST_HEAD + `in vec2 vSV; in float vY; layout(location = 0) out vec4 o; void main(){ if (edge(vSV.y, vSV.x) < 0.3) discard; o = vec4(vSV.x, 0.0, 0.0, 1.0); }`;
/* the clouds: walked through from your eye, in strides that grow with the distance. Each place is first brought back into the straight space (straight()), so the clouds bend, curl and mirror with everything else. */
const ST_CLOUD_V = ST_HEAD + ST_HOT + ST_THRU + `
out vec2 vQ; flat out float vEnd; void main(){ hot(); vEnd = 0.0; for (int i = 0; i < 25; i++) vEnd += through(clamp(vHot * 0.5 + 0.5 + (vec2(float(i % 5), float(i / 5)) - 2.0) * 0.02, 0.002, 0.998), uTube.y, 0.0) / 25.0; vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0; vQ = p; gl_Position = vec4(p, 0.0, 1.0); }`;
const ST_CLOUD_F = ST_HEAD.replace('precision highp sampler2D;', 'precision highp sampler2D; precision highp sampler3D;') + ST_LIT + ST_THRU + `
in vec2 vQ; flat in float vEnd; layout(location = 0) out vec4 o; layout(location = 1) out vec4 oVeil; uniform sampler3D uNoise; uniform vec4 uCloud, uCloud2; uniform int uSteps; uniform vec4 uLamp[12], uLampC[12], uBeam;  // uLamp: the brightest stars: where (straight space), how strong; uBeam: lens glow, rays, light in the clouds, how far it reaches
// uCloud: how much, how dense, how far out, how torn; uCloud2: turned (cos, sin), lit, colour differs
float straight(vec3 w, float d, out vec2 q){ float b = clamp(d, -2.0 * uTube.x, uTube.y), x = clamp((b + 2.0 * uTube.x) / (uTube.y + 2.0 * uTube.x), 0.0, 1.0) * 255.0; int i = min(int(x), 254); float f = x - float(i);
  vec3 P = mix(texelFetch(uPath, ivec2(i, 0), 0).xyz, texelFetch(uPath, ivec2(i + 1, 0), 0).xyz, f), A = mix(texelFetch(uPath, ivec2(i, 1), 0).xyz, texelFetch(uPath, ivec2(i + 1, 1), 0).xyz, f), B = mix(texelFetch(uPath, ivec2(i, 2), 0).xyz, texelFetch(uPath, ivec2(i + 1, 2), 0).xyz, f);
  vec3 e = w - P; q = vec2(dot(e, A), dot(e, B)); return b + dot(e, cross(A, B)); }
// how far outside the hollow's edge (logarithm; below 0 = in the hollow), and where round it; with the wall rolled up: of the nearest coil
vec2 outside(vec3 p){ float e = clamp(p.z / uTube.y, 0.0, 1.0), a = mix(uCurl.x, uCurl.y, e), R = uTube.x * (1.0 + uTube.w * exp(-max(p.z, 0.0) / (2.2 * uTube.x))) * mix(1.0, uTube.z, e * e * (3.0 - 2.0 * e));
  float l = log(max(length(p.xy), 1e-3) / R), th = atan(p.x, p.y), v0 = (th - mix(-3.14159265, -1.745, a)) / mix(TAU, 12.741, a), st = TAU / mix(TAU, 12.741, a), best = 99.0, bv = 0.0; v0 -= floor(v0 / st) * st;
  for (int k = 0; k < 3; k++) { float v = v0 + float(k) * st; if (v > 1.0) break; float x = l - log(mix(1.0, 2.8 * exp(-2.17 * v), a)); if (abs(x) < abs(best)) { best = x; bv = v; } } return vec2(best, bv); }
vec3 turned(vec3 p){ return vec3(p.x * uCloud2.x - p.y * uCloud2.y, p.x * uCloud2.y + p.y * uCloud2.x, p.z + uForm.z); }
float big(vec3 q){ return texture(uNoise, q / 64.0).r * 0.62 + texture(uNoise, q.yxz / vec3(23.0, 23.0, 32.0) + 0.37).r * 0.38; }
void main(){
  vec3 ray = normalize(uFwd + uRight * vQ.x * uLens.x + uUp * vQ.y * uLens.y), c = vec3(0.0); float T = 1.0, R = uTube.x, t0 = 0.12 * R, far = uTube.y * 1.1, g = pow(far / t0, 1.0 / float(uSteps)), t = t0 * mix(1.0, g, h3(int(gl_FragCoord.x), int(gl_FragCoord.y), 31).x), d = 0.0; vec4 veil = vec4(1.0);
  for (int i = 0; i < uSteps; i++) { float ds = t * (g - 1.0); vec2 q; d = straight(uCam + ray * t, d, q); vec3 p = vec3(q, d); if (uMir > 0.5) p.y = 2.0 * uFloorY - p.y;
    if (uFloorOn > 0.5 && p.y < uFloorY) { if (uMir > 0.5) { t *= g; continue; } break; }
    float gone = through(vQ * 0.5 + 0.5, d, log(max(length(p.xy), 1e-3) / R));
    if (uFloorOn > 0.5 && uMist > 0.0) { float h = (p.y - uFloorY) / R; if (h > 0.0 && h < 0.8) { float al = 1.0 - exp(-ds / R * uMist * 0.030 * exp(-h / 0.11) * gone); c += T * al * (uWallC * uEnd.w * 3.0 + uEndC * (0.10 * uEnd.x + 0.8 * min(endLight(d), 1.2)) + uRingC * ringAt(d) * 0.25); T *= 1.0 - al; } }   // haze that lies on the water
    if (d < uTube.y * 1.02 && gone > 0.01) { vec2 w = outside(p); float l = w.x;
      if (l > -0.45 && l < 3.4) { vec3 n3 = turned(p); float n = big(n3), fine = 1.0 / (1.0 + t / (R * 5.0)), m = texture(uNoise, n3 / 8.0 + 0.11).g, k = texture(uNoise, n3 / 2.0).g;
        float x = fract(w.y - uBand.x - uBand.y * d + 0.5) - 0.5, wide = uBand.z * 1.5, band = uBand.w > 0.0 ? exp(-x * x / (wide * wide)) * min(uBand.w, 1.6) * smoothstep(-0.3, 0.0, l) : 0.0;
        float rolled = mix(uCurl.x, uCurl.y, clamp(d / uTube.y, 0.0, 1.0)), body = smoothstep(mix(-0.4, -0.10, rolled), mix(0.12, 0.05, rolled), l + (n - 0.5) * mix(1.1, 0.35, rolled)) * exp(-max(l, 0.0) / ((0.25 + 1.5 * uCloud.z) * mix(1.0, 0.3, rolled))), hold = mix(0.63, 0.40, clamp(uCloud.x * 0.5, 0.0, 1.0)) - 0.10 * band;
        vec3 S = vec3(0.0), to2 = vec3(0.0); float sum = 0.0, r0 = 0.34 * R * uBeam.w, r1 = 1.25 * R * uBeam.w;      // the brightest stars: cloud gathers round each, and is lit from inside, strongest close by and where it thins out toward the star
        if (uBeam.z > 0.0) { float more = 0.0, rag = exp((0.52 - n) * 7.0 + (0.5 - m) * 1.5); for (int j = 0; j < 12; j++) { if (uLamp[j].w <= 0.0) continue; vec3 v = uLamp[j].xyz - p; float q2 = dot(v, v); if (q2 > r1 * r1 * 12.0) continue; float r = sqrt(q2), e = uLamp[j].w * exp(-r / r1) / (1.0 + q2 / (r0 * r0)); S += uLampC[j].rgb * sqrt(uLampC[j].rgb) * e; to2 += v * (e / (r + 0.01)); sum += e; more = max(more, min(uLamp[j].w, 1.0) * exp(-q2 * rag / (r1 * r1 * 0.9)) - 1.3 * exp(-q2 / (r0 * r0 * 0.16))); } hold -= 0.15 * more * min(uBeam.z, 1.0); body = max(body, more * 0.5); }
        float dens = smoothstep(hold, hold + 0.15, n + (m - 0.5) * 0.34 * uCloud.w * (0.35 + 0.65 * fine) + (k - 0.5) * 0.16 * uCloud.w * fine) * body * gone;
        if (dens > 0.002) { float E = min(endLight(d), 1.6) / (1.0 + max(l, 0.0) * 1.2), ring = ringAt(d) * exp(-max(l, 0.0) * 0.5);
          vec3 to = normalize(vec3(-p.xy, max(uTube.y - d, R) * 0.35)); float sh = big(turned(p + to * R * 0.30)), shade = exp(-max(sh - hold + 0.06, 0.0) * 14.0);   // thinner toward the light = a lit edge
          float s = dens * uCloud.y * 2.6 / R / (1.0 + t / (R * 10.0)), al = 1.0 - exp(-s * ds);
          vec3 L = uWallC * uEnd.w * (0.18 + 3.6 * shade) * (1.0 + uWall.z) + uEndC * E * (0.06 + 1.5 * shade) + uRingC * ring * (0.05 + 0.6 * shade);
          L += mix(uMilkA, uMilkB, clamp(band * 0.35 - 0.05 + (n - 0.5) * 2.6 * uCloud2.w, 0.0, 0.85)) * band * (0.08 + 0.75 * shade) * (0.35 + 1.3 * m) * 0.8 * (1.0 + uWall.z);
          L *= uCloud2.z;
          if (uBeam.z > 0.0) { if (sum > 0.002) { float sh2 = big(turned(p + to2 / sum * R * 0.16)); L += S * uBeam.z * 5.5 * (0.05 + 0.95 * exp(-max(sh2 - hold + 0.02, 0.0) * 12.0)) * (0.15 + 1.9 * m * m + 0.5 * k); } }
          c += T * al * L; T *= 1.0 - al; } } }
    float a = t / R; veil = vec4(a < 1.5 ? T : veil.x, a < 5.0 ? T : veil.y, a < 15.0 ? T : veil.z, T); if (T < 0.01) { T = 0.0; break; } t *= g; if (t > far) break; }
  vec2 hq = (vQ - vHot) * uLens; float ha = dot(hq, hq) / pow(uTube.x * uTube.z * 1.1 / uTube.y, 2.0); bool up = true; 
  c += (T * 0.85 + 0.15) * vEnd * (halo(uTube.y) + uEndC * uEnd.x * 1.6 * exp(-ha * 2.2)); veil.w = T; o = vec4(c, T); oVeil = veil; }`;
const ST_LAY_F = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uVol; uniform vec2 uVolPx;
void main(){ vec3 c = vec3(0.0); for (int i = 0; i < 9; i++) { vec2 k = vec2(float(i % 3), float(i / 3)) - 1.0; c += texture(uVol, vUv + k * uVolPx * 0.85).rgb * (k.x == 0.0 ? 2.0 : 1.0) * (k.y == 0.0 ? 2.0 : 1.0); } o = vec4(c / 16.0, 1.0); }`;

/* the stars. TRAIL: strips along the way a star moves; else points. Each star belongs to one of eight groups that repeat after different lengths (uLen), so that there are plenty close by and the far end is
   not crowded; each time it comes round it is another star (uCame: how many times each group came round, and how far into it we are) */
const ST_STAR_V = ST_HEAD.replace('precision highp sampler2D;', 'precision highp sampler2D; precision highp sampler3D;') + ST_LITV + ST_THRU + `
uniform sampler3D uNoise; uniform vec3 uPole; uniform vec4 uDeep, uCloud2;   // uDeep: how far out, share close by, in clusters, far sky's brightness
uniform float uLen[8]; uniform vec2 uCame[8]; uniform vec4 uStar, uTrail, uMove, uTint; uniform vec3 uCold, uWarm, uSpark; uniform float uPxH, uBits;   // uBits: pieces a trail is made of
// uStar: size px, brightness, twinkle, clock; uTrail: length (share of a turn), metres along, gathers in rings, uneven lengths; uMove: turned, differs, high notes, share in the milky way; uTint: warm share, spark share, big stars, trail brightness
out vec4 vC; out vec3 vS; out float vY; out float vDist; uniform float uNat;
// the colours stars really have: 0 amber, through cream and white, 1 blue
vec3 heat(float t){ return t < 0.4 ? mix(vec3(1.25, 0.50, 0.14), vec3(1.10, 0.80, 0.46), t / 0.4) : t < 0.62 ? mix(vec3(1.10, 0.80, 0.46), vec3(1.0, 0.97, 0.94), (t - 0.4) / 0.22) : mix(vec3(1.0, 0.97, 0.94), vec3(0.42, 0.62, 1.30), (t - 0.62) / 0.38); }
float warmth(float pick, float u){ return pick < uTint.x ? 0.5 * u : 0.55 + 0.45 * u; }
void main(){
#ifdef TRAIL
  int I = gl_InstanceID + 400000; float along = float(gl_VertexID >> 1) / uBits, side = float(gl_VertexID & 1) * 2.0 - 1.0;
#else
  int I = gl_VertexID;
#endif
#ifdef SKY
  { vec3 a = h3(I, 3, 71), b = h3(I, 4, 72); float z = a.x * 2.0 - 1.0, w = (a.y + uMove.x * 0.45) * TAU; vec3 q = vec3(sqrt(1.0 - z * z) * vec2(sin(w), cos(w)), z);   // round the same axis and the same way as the tunnel's stars, only slower
    vec3 X = normalize(cross(vec3(0.0, 1.0, 0.0), uPole)), Y = cross(uPole, X); q = X * q.x + Y * q.y + uPole * q.z; float up = q.y; if (uMir > 0.5) q.y = -q.y;
    gl_Position = proj(uCam + q * 6000.0); float m = pow(a.z, 7.0), co = 0.55 + 0.35 * m; vS = vec3(co, co * 2.4, 0.0); gl_PointSize = 2.0 * vS.y + 1.0; vY = uFloorY + 1.0; if (uFloorOn > 0.5 && up < 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vDist = 1e5;
    vC = vec4(mix(mix(uCold, b.x < uTint.x ? uWarm : vec3(1.0), b.y * 0.7), heat(warmth(b.x, b.y)), uNat * (0.45 + 0.55 * m)) * (0.06 + 0.9 * m) * uDeep.w * uStar.y, 1.0); return; }
#endif
  int th = I >> 5, g = th & 7; float L = uLen[g]; vec3 a = h3(th, 1, 200), b = h3(I, 2, 201); float loose = (1.0 - uTrail.z) * (1.0 - uTrail.z);
  float at = fract(a.x + (b.x - 0.5) * (loose + 0.0006)), f = at - uCame[g].y; int k = int(uCame[g].x); if (f < 0.0) { f += 1.0; k++; }
  float d = f * L - 1.2 * uTube.x; vec3 c = h3(I, k, 202), e = h3(I, k, 203), q = h3(I, k, 204), tk = h3(th, k, 205);
  float v = c.x + uMove.x * (1.0 + uMove.y * (tk.x - 0.5)), lit = 1.0; bool milk = e.z < uMove.w;
  if (milk) { float gs = (q.x + q.y + e.x - 1.5) * 1.15; v = uBand.x + uBand.y * d + gs * uBand.z; lit = 0.8 + 0.5 * exp(-gs * gs * 4.0); }
  // how deep in the sky: most of them outside the hollow, more and more thinly; a few float in the hollow itself
  vec3 z3 = mix(h3(th, k, 206), h3(I, k, 207), vec3(0.25 + 0.5 * loose, 1.0, 1.0)); bool close = z3.y < uDeep.y;
#ifdef TRAIL
  close = false;
#endif
  gK = close ? -1.5 * z3.z - 0.05 : (pow(z3.x, 1.5) * log(1.0 + 15.0 * uDeep.x) + 0.10 * uDeep.x * (z3.z - 0.5)) * (milk ? 0.7 : 1.0); if (!milk) v += uMove.x * (exp(-max(gK, 0.0) * 0.5) - 1.0) * 0.7;
  v = fract(v);
  if (uDeep.z > 0.0) { vec3 h = local(d, v); h = vec3(h.x * uCloud2.x - h.y * uCloud2.y, h.x * uCloud2.y + h.y * uCloud2.x, h.z + uForm.z); float n = textureLod(uNoise, h / 32.0 + 0.2, 0.0).r; lit *= mix(1.0, 0.12 + 2.6 * smoothstep(0.42, 0.72, n), uDeep.z); }
  float big = pow(c.y, 40.0 / max(uTint.z, 0.05)), mag = 0.3 + 0.4 * c.z * c.z + 2.0 * big;
  float tw = 1.0 + (uStar.z * 0.8 + 1.3 * uMove.z) * sin(uStar.w * (1.5 + 6.0 * e.x) + e.y * 40.0); lit *= max(tw, 0.05) * (0.10 + 0.9 * pow(c.z, 5.0) + 2.0 * big) * mix(0.35, 1.0, exp(-max(d, 0.0) / (uTube.y * 0.22)));
  if (gl_VertexID > 800000) { mag *= 0.72; lit *= 0.5; }   // beyond the first 800,000: finer and fainter ones, so that more stars means a richer sky and not a white one
  lit *= smoothstep(1.0, 0.72, f) * smoothstep(0.0, 0.03, f);
  float away = 1.0 / (1.0 + max(gK, 0.0) * 0.9), ring = ringAt(d) * away, E = min(endLight(d), 1.5) * away; vec3 col = mix(uCold, vec3(1.0), 0.45 * q.z); if (q.x < uTint.x) col = mix(uWarm, vec3(1.0), 0.25 * q.z); col = mix(col, heat(warmth(q.x, q.z)), uNat * clamp(0.5 + 0.5 * c.z * c.z + big, 0.0, 1.0)); if (e.y < uTint.y) { col = uSpark; }
  col = mix(col, uEndC * 1.1, 0.6 * smoothstep(0.1, 1.0, E)); lit *= 1.0 + 1.4 * E + 2.6 * ring + 0.9 * uWall.z;
  vec3 lp = local(d, v), p = warp(lp); vDist = length(p - uCam); float m1 = vDist / uTube.x, near = min(0.27 + 1.0 / (m1 + 0.05), 6.0), px = uStar.x * mag * near; lit *= smoothstep(0.05, 0.3, m1);
#ifdef TRAIL
  px = uStar.x * (0.17 + 0.30 * pow(c.z, 4.0) + 0.5 * big) * min(near, 2.6); lit *= 0.75 + 0.5 * min(near, 1.6);
  float len = uTrail.x * mix(1.0, 0.15 + 2.2 * q.y * q.y, uTrail.w), go = uTrail.y * mix(1.0, 0.2 + 1.6 * q.y, uTrail.w), vv = v - len * along, dd = d + go * along;
  lp = local(dd, vv); p = warp(lp); vec3 n = warp(local(dd - go * 0.02 + 1e-4, vv + len * 0.02 + 1e-5)), ray = p - uCam; float dist = max(length(ray), 0.05); vDist = dist; vec3 t = normalize(n - p), s = cross(t, ray / dist); s /= max(length(s), 1e-4);
  float w = max(px * 0.5, 0.55), grow = w + 0.8, per = dist * uLens.y * 2.0 / uPxH; gl_Position = proud(p + s * side * grow * per);
  float dash = smoothstep(0.0, 0.08, along) * smoothstep(1.0, 0.85, along), tail = pow(1.0 - along, 1.5); vS = vec3(side * grow, w, 0.0); vY = lp.y;
  vC = vec4(col * lit * mix(tail, dash * 0.8, step(0.5, e.x)) * min(1.0, px * 0.5 / 0.55) * uTint.w * uStar.y * edge(vv, dd), 1.0); vC *= through(gl_Position.xy / max(gl_Position.w, 0.01) * 0.5 + 0.5, dd, gK);
#else
  gl_Position = proud(p); vY = lp.y; float core = max(px * 0.62, 0.6), halo = core * (2.2 + 7.0 * smoothstep(0.9, 2.4, mag)); halo = min(halo, 120.0);
  gl_PointSize = 2.0 * halo + 1.0; vS = vec3(core, halo, smoothstep(1.1, 2.4, mag)); vC = vec4(col * lit * min(1.0, px * px * 0.38 / 0.36) * uStar.y * edge(v, d), 1.0) * through(gl_Position.xy / max(gl_Position.w, 0.01) * 0.5 + 0.5, d, gK); if (max(vC.r, vC.b) < 1e-5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
#endif
}`;
const ST_STAR_F = ST_HEAD + `in vec4 vC; in vec3 vS; in float vY; in float vDist; layout(location = 0) out vec4 o; uniform sampler2D uVeil; uniform vec2 uPic;
// how much of a star this far away the clouds before it let through
float seen(){ vec4 v = texture(uVeil, gl_FragCoord.xy / uPic); float a = vDist / uTube.x; return a < 1.5 ? mix(1.0, v.x, a / 1.5) : a < 5.0 ? mix(v.x, v.y, (a - 1.5) / 3.5) : a < 15.0 ? mix(v.y, v.z, (a - 5.0) / 10.0) : mix(v.z, v.w, min((a - 15.0) / 25.0, 1.0)); }
void main(){ if (uFloorOn > 0.5 && vY < uFloorY) discard;
#ifdef TRAIL
  o = vec4(vC.rgb * seen() * clamp(vS.y + 0.5 - abs(vS.x), 0.0, 1.0), 1.0);
#else
  vec2 q = (gl_PointCoord - 0.5) * (2.0 * vS.y + 1.0); float r = length(q), x = r / vS.x, end = clamp(1.0 - r / vS.y, 0.0, 1.0), k = exp(-x * x) * 1.5, h = end * end * 0.12 * vS.z / (1.0 + 0.25 * x);
  vec2 m = abs(q) / vS.x; float ray = vS.z * end * end * (exp(-m.y * 1.6) + exp(-m.x * 1.6)) * 0.35;
  o = vec4(vC.rgb * seen() * (k + h + ray), 1.0);
#endif
}`;
/* the network: stars joined by threads of light. Its stars and links come from web.js, ready chosen: aA = metres, place round the wall, depth, a number of its own; aB = the same for the star it is tied to (metres and place as the way there).
   It turns with the other stars. LINE: a strip along each link; END: the flash where a signal arrives; else the stars themselves */
const ST_WEB_V = ST_HEAD + ST_LITV + ST_THRU + `
layout(location = 0) in vec4 aA; layout(location = 1) in vec4 aB; uniform vec4 uWeb, uWeb2, uWeb3, uSend[8]; uniform vec3 uWebC, uCold, uWarm; uniform float uTurn, uPxH, uNat, uWarmth, uWebOwn, uWebFar;
// uWeb: where its first stretch begins, line width px, size of its stars px, brightness; uWeb2: how it is lit (0 steady, 1 signals, 2 draws across, 3 flashes), clock, order (0 own, 1 into the depth, 2 together), bends with the wall; uWeb3: light between signals, tail, flare, width of a sent signal
out vec4 vC; out vec3 vS; out float vY; out float vDist;
vec3 heat(float t){ return t < 0.4 ? mix(vec3(1.25, 0.50, 0.14), vec3(1.10, 0.80, 0.46), t / 0.4) : t < 0.62 ? mix(vec3(1.10, 0.80, 0.46), vec3(1.0, 0.97, 0.94), (t - 0.4) / 0.22) : mix(vec3(1.0, 0.97, 0.94), vec3(0.42, 0.62, 1.30), (t - 0.62) / 0.38); }
vec3 tint(float n){ float pick = fract(n * 7.31), u = fract(n * 31.7); vec3 c = mix(mix(pick < uWarmth ? uWarm : uCold, vec3(1.0), 0.3), heat(pick < uWarmth ? 0.5 * u : 0.55 + 0.45 * u), uNat); return mix(c, uWebC, uWebOwn); }
float sent(float d){ float s = 0.0; for (int i = 0; i < 8; i++) if (uSend[i].y > 0.0) { float x = (uSend[i].x - d) / uWeb3.w; s += uSend[i].y * (x < 0.0 ? exp(-x * x * 60.0) : exp(-x * 2.2)); } return s; }
// a star sends when its own moment of the round has come
float turnOf(float n, float d){ return fract(uWeb2.y + (uWeb2.z < 0.5 ? n : uWeb2.z < 1.5 ? -(d + uForm.z) / 256.0 : 0.0)); }
float far(float d){ return smoothstep(-1.2 * uTube.x, -0.9 * uTube.x, d) * (1.0 - smoothstep(0.55, 1.0, d / uWebFar)) * mix(0.35, 1.0, exp(-max(d, 0.0) / (uWebFar * 0.35))); }
const float GO = 0.55;   // the share of a round a signal is on its way
void main(){ float d0 = aA.x + uWeb.x, v0 = fract(aA.y + uTurn); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vC = vec4(0.0); vS = vec3(1.0); vY = 0.0; vDist = 1.0; gl_PointSize = 1.0;
#ifdef LINE
  float along = float(gl_VertexID >> 1) / BITS, side = float(gl_VertexID & 1) * 2.0 - 1.0, d1 = d0 + aB.x, v1 = v0 + aB.y; if (d0 > uWebFar) return;
  float curl = mix(uCurl.x, uCurl.y, clamp(d0 / uTube.y, 0.0, 1.0)), ok = v1 < 0.0 || v1 > 1.0 ? 1.0 - smoothstep(0.0, 0.12, curl) : 1.0; ok *= 1.0 - 0.999 * smoothstep(0.16, 0.24, abs(aB.y)) * smoothstep(0.0, 0.3, curl); if (ok <= 0.0) return;   // rolled up, the two sides of the seam lie far apart
  vec3 p, n; { float e = along < 1.0 ? 0.02 : -0.02; vec3 P[2]; for (int i = 0; i < 2; i++) { float t = along + (i == 1 ? e : 0.0); vec3 b; gK = mix(aA.z, aB.z, t); b = local(mix(d0, d1, t), v0 + aB.y * t); if (uWeb2.w < 0.999) { gK = aA.z; vec3 x = local(d0, v0); gK = aB.z; vec3 y = local(d1, v1); b = mix(mix(x, y, t), b, uWeb2.w); } P[i] = b; } vY = P[0].y; p = warp(P[0]); n = (warp(P[1]) - p) * sign(e); }
  float d = mix(d0, d1, along); vec3 ray = p - uCam; float dist = max(length(ray), 0.05), m = dist / uTube.x; vDist = dist; vec3 s = cross(normalize(n), ray / dist); s /= max(length(s), 1e-4);
  float px = uWeb.y * min(0.55 + 0.45 / (m + 0.15), 1.9), w = max(px * 0.5, 0.55), grow = w + 0.8, per = dist * uLens.y * 2.0 / uPxH; gl_Position = proud(p + s * side * grow * per); vS = vec3(side * grow, w, 0.0);
  float u = turnOf(aA.w, d0), lit = 1.0, head = u / GO;
  if (uWeb2.x > 0.5 && uWeb2.x < 1.5) { float x = head * (1.0 + uWeb3.y) - along, t = uWeb3.y * 0.9 + 0.05; if (uWeb2.z > 0.5 && uWeb2.z < 1.5) { x = turnOf(0.0, d) * 2.2; t *= 0.6; }   /* into the depth: one wave, handed on from star to star */
    lit = uWeb3.x + 3.2 * (x < 0.0 ? exp(-x * x * 900.0) : exp(-x / t * 2.5)) * smoothstep(1.0, 0.9, u); }
  else if (uWeb2.x > 2.5) lit = uWeb3.x * 0.3 + 2.4 * exp(-u * 7.0) * smoothstep(0.0, 0.02, u);
  else if (uWeb2.x > 1.5) { float g = smoothstep(0.0, 1.0, min(u / 0.35, 1.0)) * 1.03, o = smoothstep(0.7, 1.0, u) * 1.03; lit = smoothstep(g, g - 0.03, along) * smoothstep(o - 0.03, o, along + 1e-3) + 2.5 * exp(-pow((along - g) * 14.0, 2.0)) * step(u, 0.36); }
  lit += sent(d) * 3.0; lit *= 1.0 + 2.2 * ringAt(d) + 0.7 * min(endLight(d), 1.5) + 0.8 * uWall.z;
  vec3 col = mix(tint(aA.w), tint(aB.w), along); vC = vec4(col * lit * ok * far(d) * uWeb.w * 0.6 * min(1.0, px * 0.5 / 0.55) * edge(fract(mix(v0, v1, along)), d) * smoothstep(0.04, 0.35, m) * (0.55 + 0.45 * abs(along * 2.0 - 1.0)), 1.0) * through(gl_Position.xy / max(gl_Position.w, 0.01) * 0.5 + 0.5, d, mix(aA.z, aB.z, along));
#else
  float me = aA.w, lit = 1.0, flash = 0.0; gK = aA.z; vec3 lp; float d = d0, v = v0;
#ifdef END
  float u = turnOf(aA.w, d0) - GO; d += aB.x; v += aB.y; gK = aB.z; me = aB.w; lit = 0.0; if (uWeb2.x > 0.5 && uWeb2.x < 1.5 && uWeb2.z != 1.0 && u > 0.0) flash = exp(-u * 11.0) * smoothstep(1.0 - GO, 0.3, u);
#else
  float u = turnOf(uWeb2.z > 0.5 && uWeb2.z < 1.5 ? 0.0 : aA.w, d0); if (uWeb2.x > 0.5) flash = exp(-u * 7.0) * smoothstep(0.0, 0.015, u); flash += sent(d) * 1.2;
#endif
  if (d > uWebFar) return; flash *= uWeb3.z; lit = lit + flash * 2.2; if (lit < 0.004) return;
  lp = local(d, v); vec3 p = warp(lp); vY = lp.y; vDist = length(p - uCam); float m = vDist / uTube.x, near = min(0.32 + 0.8 / (m + 0.12), 3.2), px = uWeb.z * near * (0.55 + 0.9 * pow(fract(me * 13.7), 3.0)) * (1.0 + 0.45 * min(flash, 2.0)); gl_Position = proud(p);
  float core = max(px * 0.5, 0.6), halo = min(core * 7.0, 140.0); gl_PointSize = 2.0 * halo + 1.0; vS = vec3(core, halo, 0.55 + 0.6 * min(flash, 1.5)); lit *= 1.0 + 2.2 * ringAt(d) + 0.6 * uWall.z;
  vC = vec4(mix(tint(me), vec3(1.0), 0.35) * lit * far(d) * uWeb.w * 1.5 * min(1.0, px * px * 0.25 / 0.36) * edge(fract(v), d) * smoothstep(0.04, 0.3, m), 1.0) * through(gl_Position.xy / max(gl_Position.w, 0.01) * 0.5 + 0.5, d, gK);
#endif
}`;
/* the few brightest stars, as a lens draws them: a burnt-out middle, a wide soft glow, thin rays. How much of one shows is asked of the clouds at its middle, so the glow is never cut by a cloud's edge */
const ST_LAMP_V = ST_HEAD + ST_THRU + `uniform vec4 uLamp[12], uLampC[12], uBeam, uStar; uniform sampler2D uVeil; uniform float uPxH; out vec2 vP; flat out vec4 vC; flat out vec3 vB;
float seenAt(vec2 uv, float a){ vec4 v = textureLod(uVeil, uv, 0.0); return a < 1.5 ? mix(1.0, v.x, a / 1.5) : a < 5.0 ? mix(v.x, v.y, (a - 1.5) / 3.5) : a < 15.0 ? mix(v.y, v.z, (a - 5.0) / 10.0) : mix(v.z, v.w, min((a - 15.0) / 25.0, 1.0)); }
void main(){ vec4 l = uLamp[gl_InstanceID]; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vP = vec2(0.0); vC = vec4(0.0); vB = vec3(1.0); if (l.w <= 0.0) return;
  float up = uFloorOn > 0.5 ? smoothstep(0.0, 0.05 * uTube.x, l.y - uFloorY) : 1.0; vec3 p = warp(l.xyz); vec4 c = proj(p); if (c.w < 0.3 || up <= 0.0) return; vec2 n = c.xy / c.w; float asp = uLens.x / uLens.y, a = length(p - uCam) / uTube.x;
  float s = 0.0; for (int i = 0; i < 13; i++) { float k = float(i) * 2.4, r = sqrt(float(i) / 13.0) * 0.018; vec2 at = clamp(n * 0.5 + 0.5 + vec2(cos(k) / asp, sin(k)) * r, 0.002, 0.998); s += seenAt(at, a) * through(at, l.z, log(max(length(l.xy), 0.01) / uTube.x)); } s /= 13.0;
  float near = 0.45 + 0.9 / (1.0 + a * 0.55), tw = 1.0 + uStar.z * 0.22 * (sin(uStar.w * 2.3 + uLampC[gl_InstanceID].w * 40.0) + 0.6 * sin(uStar.w * 5.9 + uLampC[gl_InstanceID].w * 90.0)), pow_ = l.w * up * near * tw;
  float size = uPxH * (0.05 + 0.22 * min(near, 1.3)) * (0.6 + 0.4 * min(uBeam.x + uBeam.y, 2.0)); vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0; vP = q * size; vB = vec3(max(uPxH / 1080.0 * 3.4 * near, 0.9), size, sqrt(s)); vC = vec4(uLampC[gl_InstanceID].rgb, pow_ * s);
  gl_Position = vec4(n + q * size * 2.0 / uPxH / vec2(asp, 1.0), 0.0, 1.0); }`;
const ST_LAMP_F = ST_HEAD + `in vec2 vP; flat in vec4 vC; flat in vec3 vB; uniform vec4 uBeam; layout(location = 0) out vec4 o;
void main(){ float r = length(vP), x = r / vB.x, e = max(1.0 - r / vB.y, 0.0); e *= e; vec2 m = abs(vP) / vB.x, d = abs(vec2(vP.x + vP.y, vP.x - vP.y)) * 0.7071 / vB.x;
  vec3 white = mix(vC.rgb, vec3(1.0), 0.75), c = white * 30.0 * exp(-x * x * 0.9) + mix(vC.rgb, white, 0.3) * 4.0 / (1.0 + x * x * 0.30);      // the burnt-out middle and its edge
  c += vC.rgb * uBeam.x * (1.1 / (1.0 + x * 0.35) + 0.10) * e;                                                                          // soft glow
  float ray = exp(-m.y * m.y * 1.6) / (1.0 + m.x * 0.10) + exp(-m.x * m.x * 1.6) / (1.0 + m.y * 0.10) + 0.35 * (exp(-d.y * d.y * 2.2) / (1.0 + d.x * 0.30) + exp(-d.x * d.x * 2.2) / (1.0 + d.y * 0.30));
  c += mix(vC.rgb, vec3(1.0), 0.25) * uBeam.y * ray * e * e * 4.0; o = vec4(c * vC.a, 1.0); }`;
const ST_FLOOR_V = ST_HEAD + ST_HOT + `
uniform ivec2 uGridN; out vec3 vL; out vec3 vW;
void main(){ hot(); ivec2 c = ivec2(gl_VertexID >> 1, gl_InstanceID + (gl_VertexID & 1)); float t = float(c.y) / float(uGridN.y), d = -1.6 * uTube.x + (uTube.y * 1.0 + 1.6 * uTube.x) * (0.25 * t + 0.75 * t * t), x = float(c.x) / float(uGridN.x) * 2.0 - 1.0; x *= (0.12 + 0.88 * x * x) * uTube.x * 40.0;
  vL = vec3(x, uFloorY, d); vW = warp(vL); gl_Position = proj(vW); }`;
const ST_FLOOR_F = ST_HEAD + ST_LIT + ST_NET + `
in vec3 vL; in vec3 vW; layout(location = 0) out vec4 o; uniform sampler2D uMirror, uVeil; uniform vec2 uRes; uniform vec4 uWet, uFl;    // uWet: mirror, blur, ripples, their clock; uFl: grid on the floor, puddles
void main(){ float s = vL.z + uForm.z, x = vL.x, dist = length(vW - uCam), fs = fw1(vL.z) + 1e-6, fx = fw1(x) + 1e-6, E = endLight(vL.z), ring = ringAt(vL.z);
  vec2 uv = gl_FragCoord.xy / uRes; float cosv = clamp(abs(uCam.y - uFloorY) / dist, 0.0, 1.0), fres = mix(0.45, 1.0, pow(1.0 - cosv, 3.5));
  float n1 = ivn(vec2(s * 2.0, x * 2.0 + 512.0), ivec2(8192, 1024)), n2 = ivn(vec2(s * 0.5 + uWet.w * 0.3, x * 0.5 + 256.0), ivec2(2048, 512)), n3 = ivn(vec2(s * 16.0, x * 16.0 + 4096.0), ivec2(65536, 8192)), calm = 1.0 / (1.0 + dist * 0.12);
  vec2 rip = (vec2(ivn(vec2(s * 1.0 + uWet.w, x + 300.0), ivec2(4096, 1024)), ivn(vec2(s * 1.0 - uWet.w * 0.7, x * 1.3 + 700.0), ivec2(4096, 2048))) - 0.5) * uWet.z * 0.05 * calm; rip += (vec2(n1, n3) - 0.5) * uWet.y * 0.02 * calm; { vec2 a = vec2(ivn(vec2(s * 8.0 + uWet.w * 3.0, x * 4.0 + 900.0), ivec2(32768, 4096)), ivn(vec2(s * 20.0 - uWet.w * 5.0, x * 9.0 + 900.0), ivec2(81920, 8192))) - 0.5; rip += vec2(a.y * 0.4, a.x + a.y * 0.6) * uWet.z * 0.07 / (1.0 + dist * 0.35); }
  float rough = uWet.y * mix(1.0, smoothstep(0.3, 0.7, n2), uFl.y); vec3 c = vec3(0.0); float sum = 0.0, j = h3(int(gl_FragCoord.x), int(gl_FragCoord.y), 7).x;
  for (int i = 0; i < 9; i++) { float t = (float(i) + j) / 9.0 * 2.0 - 1.0, w = exp(-t * t * 2.5); vec2 u = uv + rip + vec2(0.0, t * rough * 0.09 * (0.3 + calm)); c += min(texture(uMirror, clamp(u, 0.001, 0.999)).rgb, vec3(6.0)) * w; sum += w; }
  c = c / sum * uWet.x * fres * mix(1.0, 0.45 + 0.75 * smoothstep(0.35, 0.65, n2), uFl.y); c += uWallC * (0.012 * uEnd.w + 0.10 * E * pow(1.0 - cosv, 2.0)) * (0.7 + 0.6 * n1);
  if (uFl.x > 0.0) { float px = uNet.w * uNet2.z, sx = uTube.x / 5.0, st = uNet.y; int ms = int(4096.0 / st); Lane a = lanes(x, sx, 1024, 8, px, fx), b = lanes(s, st, ms, 5, px, fs), a2 = lanes(x, sx / 4.0, 4096, 18, px * 0.7, fx), b2 = lanes(s, st / 4.0, ms * 4, 15, px * 0.7, fs);
    vec2 gx = vec2(dFdx(x), dFdy(x)) / fx, gs = vec2(dFdx(s), dFdy(s)) / fs; float n = a.lit * swell(s / 16.0, a.id, 256) + b.lit * 0.8 * swell(x / sx / 3.0, b.id, 1024) + (a2.lit + b2.lit) * 0.35 * uNet2.x, pt = crossing(a, b, gx, gs, min(sx / fx, st / fs)) + specks(a, gx, gs, s, st / 6.0, ms * 6, fs, 25) + specks(b, gs, gx, x, sx / 6.0, 6144, fx, 26);
    c += uFl.x * (uNetC * n + mix(uNetC, vec3(1.0), 0.6) * pt) * (0.4 + 0.9 * min(E, 1.2) + 1.6 * ring) * smoothstep(4.4, 2.0, abs(x) / uTube.x) / (1.0 + dist / uTube.x * 0.12); }
  c += uEndC * E * E * 0.05 + halo(vL.z); o = vec4(c * texture(uVeil, uv).w, 1.0); }   /* added to the haze already drawn in front of it */`;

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
