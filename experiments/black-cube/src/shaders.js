'use strict';
/* Black Cube: the shaders. One unit is the cube's side, the floor is y = 0.
   The cube is convex and stands alone, so its light is worked out exactly instead of guessed from the picture:
   - ATLAS   the six faces' light, drawn into six small pictures with every blur level (what everything else asks "how bright is that face, seen this softly?")
   - LIGHTMAP the light the faces throw on the floor (each piece of a face is a polygon with a known share of the floor's sky)
   - VOLUME  the light arriving in the air, in a 3D picture that is finest near the cube
   - FLOOR   the wet floor: each spot follows its mirrored rays to the cube, more spread the rougher it is
   - CUBE    the body: black, faintly textured, with its lit faces drawn sharp
   - HAZE    the lit air between the camera and what it sees, with the cube's shadow in the back light
   Then the glow and the film curve.
   Three things change what the light meets, each compiled in only when it is used (Cube.variant puts the word in front of a shader):
   - OPEN   the cube is cut into a regular block of pieces (uN) that move apart; rays walk from piece to piece, faces that were inside shine (core), and what
            leaves the whole block is asked of six more pictures, its outer hull with the bright gaps drawn in (their alpha = the gaps alone, which beam() throws into the air)
   - FIELD  the cube stands in a grid without end; cell() says where each one is and how bright, rays walk from cell to cell, the haze is summed cube by cube
   - ROOM   tubes of light round the cube (uSa, uSb: from, to), seen directly, in the floor, in the air and in the cube, which can be a mirror (uMir)
   - XRAY  the cubes, or a part of them, are seen through: the body is left out there, and the XRAY shader measures it into a layer that is laid over the finished room
   And LAND: broken ground in place of the flat floor (its shapes: ground.js). EARTH lights it, FLOOR puts it in the picture and does the water between it. */
const Cube = {};

/* the broken ground's height, in metres on the land; LANDS.at in ground.js is the same sum: change both together */
Cube.LAND = `
uniform sampler2D uBig, uTile, uStuff; uniform vec4 uLandP; uniform vec2 uOff; uniform vec2 uHol; uniform float uUnder;    // uLandP: mounds, rubble, how much the land is lifted; uHol: the hollow under a cube, from cube to cube (0 = one)
vec2 toCube(vec2 p) { return uHol.y > 0.0 ? p - uHol.y * floor(p / uHol.y + 0.5) : p; }
vec4 bigAt(vec2 p) { vec2 q = (p + uOff) / 96.0 * 256.0 + .5, i = floor(q), f = q - i; f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return textureLod(uBig, (i + f - .5) / 256.0, 0.0); }
float heaped(vec4 B) { return .4 + .8 * smoothstep(-.35, .6, B.x); }
vec3 dug(vec2 p, vec4 B, vec3 t, float r) {
  vec3 h = vec3(uLandP.x * B.x + r * t.x + uLandP.z, uLandP.x * B.yz + r * t.yz); if (uHol.x <= 0.0) return h;
  vec2 q = toCube(p); float d = max(length(q), 1e-3), e = clamp((d / uHol.x - .6) / .5, 0.0, 1.0), m = 1.0 - e * e * (3.0 - 2.0 * e), low = -.12 - .03 * uHol.x + .45 * r * t.x;
  return vec3(mix(h.x, low, m), mix(h.yz, .45 * r * t.yz, m) - 12.0 * e * (1.0 - e) / uHol.x * (low - h.x) * q / d);
}
vec3 land(vec2 p, float lod, out vec4 stuff) {      // height and slope; stuff: how pale, hollow or proud, glossy, stone
  vec4 B = bigAt(p); vec2 a = (p + uOff) / 14.0, b = vec2(a.y, -a.x) + .37; float k = smoothstep(.44, .56, B.w), r = uLandP.y * heaped(B);
  vec4 A = textureLod(uTile, a, lod), C = textureLod(uTile, b, lod); stuff = mix(textureLod(uStuff, a, lod), textureLod(uStuff, b, lod), k); return dug(p, B, mix(A.xyz, vec3(C.x, -C.z, C.y), k), r);
}
vec3 landG(vec2 p, vec2 dx, vec2 dy, out vec4 stuff) {
  vec4 B = bigAt(p); vec2 a = (p + uOff) / 14.0, b = vec2(a.y, -a.x) + .37; dx /= 14.0; dy /= 14.0; vec2 ex = vec2(dx.y, -dx.x), ey = vec2(dy.y, -dy.x); float k = smoothstep(.44, .56, B.w), r = uLandP.y * heaped(B);
  vec4 A = textureGrad(uTile, a, dx, dy), C = textureGrad(uTile, b, ex, ey); stuff = mix(textureGrad(uStuff, a, dx, dy), textureGrad(uStuff, b, ex, ey), k); return dug(p, B, mix(A.xyz, vec3(C.x, -C.z, C.y), k), r);
}
`;
Cube.PACK = `
vec2 packN(vec3 n) { n /= abs(n.x) + abs(n.y) + abs(n.z); vec2 s = vec2(n.x < 0.0 ? -1.0 : 1.0, n.z < 0.0 ? -1.0 : 1.0); return n.y >= 0.0 ? n.xz : (1.0 - abs(n.zx)) * s; }
vec3 openN(vec2 e) { vec3 n = vec3(e.x, 1.0 - abs(e.x) - abs(e.y), e.y); if (n.y < 0.0) { vec2 s = vec2(n.x < 0.0 ? -1.0 : 1.0, n.z < 0.0 ? -1.0 : 1.0); n.xz = (1.0 - abs(n.zx)) * s; } return normalize(n); }`;

Cube.GLSL = (() => {
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp sampler3D;
#define PI 3.14159265
`;
const QUAD = HEAD + `out vec2 vUv; void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0); }`;

/* ---------------------------------------------------------------- numbers thrown the same way every time */
const HASH = `
#ifndef HASHED
#define HASHED
uniform vec3 uBox; uniform vec2 uWide;      // width, height, depth (a cube: 1, 1, 1); how far the light's pictures of floor and air are stretched, sideways and up, when it is larger
vec2 mapUv(vec2 r) { r /= uWide.x; return r / (1.0 + abs(r)) * 0.5 + 0.5; }       // where a spot this far from its middle lies in the picture of the floor's light
vec2 faceSize(int f) { return f < 2 ? uBox.zy : f < 4 ? uBox.xz : uBox.xy; }
uint pcg(uint v) { uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float h3(float a, float b, float c) { return float(pcg(uint(int(a) + 70000) + pcg(uint(int(b) + 70000) + pcg(uint(int(c) + 70000)))) >> 8u) / 16777216.0; }
float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  #define VH(A, B, C) h3(i.x + A + (i.y + B) * 131.0, i.z + C, 7.0)
  return mix(mix(mix(VH(0.0,0.0,0.0), VH(1.0,0.0,0.0), f.x), mix(VH(0.0,1.0,0.0), VH(1.0,1.0,0.0), f.x), f.y), mix(mix(VH(0.0,0.0,1.0), VH(1.0,0.0,1.0), f.x), mix(VH(0.0,1.0,1.0), VH(1.0,1.0,1.0), f.x), f.y), f.z); }
#endif
`;

/* ---------------------------------------------------------------- the faces' light: face 0..5 = +x -x +y -y +z -z, uv -1..1 on it */
const EMIT = HASH + `
uniform float uFace[6];              // how strongly each face shines
uniform vec4 uPat;                   // layout, cells across, gap, line width
uniform vec4 uPlay;                  // way it plays, its clock, waves at once, tail
uniform vec4 uLit;                   // share lit, rest glow, softness, seed
uniform vec4 uMix;                   // colour by, how much, cell shape, bars: way
uniform vec4 uPulse;                 // a band of light climbing the cube: how far, strength, width, inset of a whole face
uniform vec3 uC1, uC2;
uniform float uPower;
uniform sampler2D tVid;              // a video or picture on the faces
uniform vec4 uVid;                   // how much of it, how it is laid on, each piece one colour, in the light's colours
uniform vec4 uVidA, uVidB;           // its share of a face's width and height, shift; black point, gain, brightness sizes the pieces, black round it
uniform vec2 uVidT, uVidS, uVidE;           // that share for the top and underside; its size in pixels
uniform mat3 uVidM; uniform vec3 uVidO;   // the cube as the camera sees it, for the picture that looks flat from there
vec3 facePos(int f, vec2 u) { return f == 0 ? vec3(1.0, u.y, -u.x) : f == 1 ? vec3(-1.0, u.y, u.x) : f == 2 ? vec3(u.x, 1.0, -u.y) : f == 3 ? vec3(u.x, -1.0, u.y) : f == 4 ? vec3(u.x, u.y, 1.0) : vec3(-u.x, u.y, -1.0); }
vec2 faceUv(int f, vec3 p) { return f == 0 ? vec2(-p.z, p.y) : f == 1 ? vec2(p.z, p.y) : f == 2 ? vec2(p.x, -p.z) : f == 3 ? vec2(p.x, p.z) : f == 4 ? p.xy : vec2(-p.x, p.y); }
float gSeed, gT;                      // the seed and clock this cube goes by
float inside(float d, float px) { return clamp(0.5 - d / px, 0.0, 1.0); }
float sdB(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
vec2 vidUv(int f, vec2 u) {
  vec2 q = u * 0.5 + 0.5; float m = uVid.y; bool lid = f == 2 || f == 3;
  if (m > 3.5) { vec3 v = uVidM * (facePos(f, u) * 0.5 * uBox) + uVidO; q = (v.xy / max(v.z, 0.05) - uVidO.xy / uVidO.z) * uVidO.z / 1.5 + 0.5; lid = false; }
  else if (!lid) { float k = f == 4 ? 0.0 : f == 0 ? 1.0 : f == 5 ? 2.0 : 3.0, odd = mod(k, 2.0); if (m > 2.5) q.x = odd > 0.5 ? 1.0 - q.x : q.x; else if (m > 1.5) q.x = (odd + q.x) * 0.5; else if (m > 0.5) q.x = (k + q.x) * 0.25 + 0.375; }
  return (q - 0.5) * (lid ? uVidT : f < 2 ? uVidE : uVidA.xy) + 0.5 + uVidA.zw;
}
float vidLod(float piece) { return log2(max(piece * uVidS.y * uVidA.y * (uVid.y > 3.5 ? 0.6 : 1.0), 1.0)); }
vec3 vidTone(vec3 c, vec2 q) { vec2 e = abs(q - 0.5); c *= mix(1.0, step(max(e.x, e.y), 0.5), uVidB.w); return pow(clamp((c - uVidB.x) / (1.0 - uVidB.x), 0.0, 1.0), vec3(2.2)); }
// how brightly a spot is lit right now: c = where on the face it counts as being, id = its own number
float plays(int f, vec2 c, vec3 id) {
  float way = uPlay.x, T = gT, h = h3(id.x, id.y, id.z + gSeed * 17.0), on = step(h, uLit.x), L;
  if (way < 0.5) L = on;                                                                     // still
  else if (way < 1.5) {                                                                      // at random: each takes its own turns
    float k = T + h, n = floor(k), x = k - n, now = step(h3(id.x + n * 57.0, id.y, id.z + gSeed * 17.0), uLit.x), was = step(h3(id.x + (n - 1.0) * 57.0, id.y, id.z + gSeed * 17.0), uLit.x);
    L = now > 0.5 ? mix(was, 1.0, smoothstep(0.0, 0.12, x)) : was * exp(-x * uPlay.w);
  } else if (way < 2.5) {                                                                    // drifting: soft clouds of light
    float n = vn(facePos(f, c) * 1.6 * uPlay.z + vec3(0.0, -T * 0.35, T * 0.2) + 40.0);
    L = smoothstep(1.0 - uLit.x - 0.12, 1.0 - uLit.x + 0.22, n);
  } else {
    vec3 q = facePos(f, c); float a;
    if (way < 3.5) a = q.y * 0.5 + 0.5;                                                      // up
    else if (way < 4.5) a = atan(q.x, q.z) / (2.0 * PI) + 0.5;                               // round the cube
    else if (way < 5.5) a = max(abs(c.x), abs(c.y));                                         // out from the middle
    else if (way < 6.5) a = (q.x + q.y + q.z) / 6.0 + 0.5;                                   // corner to corner
    else a = atan(c.y, c.x) / (2.0 * PI) + 0.5 + max(abs(c.x), abs(c.y)) * 0.5;              // spiral
    float x = fract(T * 0.25 - a * uPlay.z);
    L = max(exp(-x * uPlay.w), smoothstep(0.93, 1.0, x)) * on;
  }
  return max(L, uLit.y);
}
vec3 emit(int f, vec2 uv, float px) {
  float lay = uPat.x, n = max(1.0, floor(uPat.y + 0.5)), m = 1.0, gap = uPat.z, w = uPat.w; vec2 c = uv, as = faceSize(f), gn = max(floor(n * as + 0.5), 1.0), uu = uv * as; float sm = min(as.x, as.y); vec3 id = vec3(float(f), 0.0, 0.0);        // pieces keep their size on a longer face: there are more of them
  px = max(px, 1e-4); float piece = 1.0 / n; vec2 vq = vidUv(f, uv), vx = dFdx(vq), vy = dFdy(vq);
  if (lay < 0.5) { float d = sdB(uu, max(as - uPulse.w, 0.0)); m = inside(d, px + uLit.z * 0.5) * (1.0 - uLit.z * 0.6 * dot(uv, uv) * 0.5); }
  else if (lay < 1.5 || (lay > 4.5 && lay < 5.5)) {                                          // tiles; bars are tiles one long
    vec2 g = gn;
    if (lay > 4.5) { float way = uMix.w; bool flat_ = way > 1.5 ? (f / 2) % 2 == 0 : way > 0.5; g = flat_ ? vec2(1.0, gn.y) : vec2(gn.x, 1.0); }
    vec2 k = min(floor((uv * 0.5 + 0.5) * g), g - 1.0), half_ = as / g; c = (k + 0.5) / g * 2.0 - 1.0;
    vec2 p = (uv - c) * as; float gg = gap / n, d; id = vec3(k.x + k.y * 64.0, float(f), 1.0);
    if (uVid.x > 0.0 && uVidB.z > 0.0) { vec2 cq = vidUv(f, c); float b = sqrt(dot(vidTone(textureLod(tVid, cq, vidLod(piece)).rgb, cq), vec3(0.3, 0.55, 0.15))); half_ *= mix(1.0, clamp(b * 1.3, 0.0, 1.0), uVidB.z); gg = min(gg, min(half_.x, half_.y)); }
    float r = min(half_.x, half_.y) - gg;
    if (uMix.z < 0.5 || lay > 4.5) d = sdB(p, half_ - gg) + (min(half_.x, half_.y) < 0.002 ? 1.0 : 0.0);
    else if (uMix.z < 1.5) d = length(p) - r;
    else if (uMix.z < 2.5) d = (abs(p.x) + abs(p.y) - r) * 0.7071;
    else if (uMix.z < 3.5) d = min(sdB(p, vec2(r, w * 0.5 / n + 0.004)), sdB(p, vec2(w * 0.5 / n + 0.004, r)));
    else d = abs(sdB(p, vec2(r - w * 0.5 / n))) - w * 0.5 / n;
    m = inside(d, px) * (1.0 - uLit.z * clamp(dot(p / max(half_, vec2(1e-3)), p / max(half_, vec2(1e-3))) * 0.5, 0.0, 1.0));
  } else if (lay < 2.5) {                                                                    // uneven: the face cut and cut again
    vec2 lo = -as, hi = as; float s = 1.0; float cuts = clamp(ceil(log2(n * n * as.x * as.y)), 1.0, 9.0);
    for (float i = 0.0; i < cuts; i++) {
      vec2 z = hi - lo; float a = h3(s, float(f) + i * 7.0, gSeed), b = h3(s, float(f) + i * 7.0, gSeed + 900.0);
      if (i > 1.5 && b > 0.86) break;
      float at = 0.3 + 0.4 * a;
      if (z.x > z.y * 1.05 || (z.x > z.y * 0.95 && b > 0.43)) { float x = mix(lo.x, hi.x, at); if (uu.x < x) { hi.x = x; s = s * 2.0; } else { lo.x = x; s = s * 2.0 + 1.0; } }
      else { float y = mix(lo.y, hi.y, at); if (uu.y < y) { hi.y = y; s = s * 2.0; } else { lo.y = y; s = s * 2.0 + 1.0; } }
    }
    c = (lo + hi) * 0.5; vec2 hf = (hi - lo) * 0.5; piece = min(hf.x, hf.y); float d = sdB(uu - c, max(hf - gap / n, 0.0)); id = vec3(s, float(f), 2.0);
    vec2 p = (uu - c) / hf; c /= as; m = inside(d, px) * (1.0 - uLit.z * dot(p, p) * 0.5);
  } else if (lay < 3.5) {                                                                    // seams: black tiles, light between them
    vec2 g = abs(fract((uv * 0.5 + 0.5) * gn + 0.5) - 0.5) / gn * 2.0 * as; float d = min(g.x, g.y) - w / n; m = max(inside(d, px), exp(-max(d, 0.0) * (n * 6.0 + 6.0)) * uLit.z * 0.4);
    vec2 e = g.x < g.y ? vec2(floor((uv.x * 0.5 + 0.5) * gn.x + 0.5), floor((uv.y * 0.5 + 0.5) * gn.y) + 70.0) : vec2(floor((uv.x * 0.5 + 0.5) * gn.x) + 140.0, floor((uv.y * 0.5 + 0.5) * gn.y + 0.5)); id = vec3(e.x + e.y * 256.0, float(f), 3.0);
  } else if (lay < 4.5) {                                                                    // squares inside squares
    vec2 in0 = as - abs(uu); float d0 = 1.0 - min(in0.x, in0.y) / sm, k = min(floor(d0 * n), n - 1.0), at = (k + 1.0) / n - w / n - gap * 0.5 / n; float d = abs(sdB(uu, as - (1.0 - at) * sm)) - w / n * sm; c = uv / max(d0, 1e-3) * ((k + 0.5) / n); id = vec3(k, float(f), 4.0);
    m = max(inside(d, px), exp(-max(d, 0.0) * (n * 5.0 + 8.0)) * uLit.z * 0.35);
    if (uPlay.x > 0.5 && uPlay.x < 2.5) c = vec2((k + 0.5) / n, 0.0);
  } else {                                                                                   // maze: quarter turns joined up
    vec2 q = (uv * 0.5 + 0.5) * gn, k = min(floor(q), gn - 1.0), p = q - k; id = vec3(k.x + k.y * 64.0, float(f), 6.0);
    if (h3(k.x + gSeed * 31.0, k.y, float(f) + 50.0) > 0.5) p.x = 1.0 - p.x;
    float d = min(abs(length(p) - 0.5), abs(length(p - 1.0) - 0.5)) - w * 0.5; d *= 2.0 * min(as.x / gn.x, as.y / gn.y);
    m = max(inside(d, px), exp(-max(d, 0.0) * (n * 5.0 + 8.0)) * uLit.z * 0.35); id = vec3(1.0, float(f), 6.0);
  }
  float L = plays(f, c, id), lv = uFace[f];
  float up = facePos(f, uv).y * 0.5 + 0.5, band = uPulse.y > 0.0 ? uPulse.y * exp(-pow((up - uPulse.x) / uPulse.z, 2.0)) : 0.0;
  float by = uMix.x, k = by < 0.5 ? 0.0 : by < 1.5 ? step(0.5, h3(id.x + 311.0, id.y, id.z + gSeed)) : by < 2.5 ? facePos(f, c).y * 0.5 + 0.5 : by < 3.5 ? 0.5 + 0.5 * sin(atan(facePos(f, c).x, facePos(f, c).z)) : by < 4.5 ? 1.0 - clamp(L, 0.0, 1.0) : float(f % 2);
  if (by < 0.5) k = 0.0; else k *= uMix.y;
  vec3 light = mix(uC1, uC2, k);
  if (uVid.x > 0.0) {
    vec2 cq = vidUv(f, c); vec3 v = uVid.z < 1.0 ? vidTone(textureGrad(tVid, vq, vx, vy).rgb, vq) : vec3(0.0); if (uVid.z > 0.0) v = mix(v, vidTone(textureLod(tVid, cq, vidLod(piece)).rgb, cq), uVid.z);
    float b = dot(v, vec3(0.3, 0.55, 0.15)); v = mix(v, mix(uC2, uC1, smoothstep(0.0, 0.7, b)) * b, uVid.w) * uVidB.y; light = mix(light, v, uVid.x);
  }
  return light * uPower * m * (L * lv + band * max(lv, 0.6));
}
`;

const ATLAS = HEAD + EMIT + `in vec2 vUv; out vec4 o; uniform int uF; uniform float uRes; uniform float uOther;
#ifdef OPEN
uniform vec3 uN, uPitch, uHull; uniform vec4 uCore; uniform float uAsHull;
#endif
void main() { gSeed = uLit.w + uOther * 131.0; gT = uPlay.y + uOther * 1.37; vec2 u = vUv * 2.0 - 1.0, as = faceSize(uF); float px = 2.0 * max(as.x, as.y) / uRes;
#ifdef OPEN
  if (uAsHull > 0.5) {                                          // the block from outside: each piece's own face, and the light between them
    int a = (uF / 2 + 1) % 3, b = (uF / 2 + 2) % 3; vec3 q = facePos(uF, u) * uHull, G = uN * uPitch * 0.5, c = clamp(floor((q + G) / uPitch), vec3(0.0), uN - 1.0), l = q + G - (c + 0.5) * uPitch, z = abs(l) - 0.5 * uBox / uN, cl = (c + 0.5) / uN - 0.5 + clamp(l / uBox, -0.5 / uN, 0.5 / uN);
    float w = 2.0 * max(uHull[a], uHull[b]) / uRes, g = max(uN[a] > 1.5 ? smoothstep(-w, w, z[a]) * min(1.0, (uPitch[a] - uBox[a] / uN[a]) / w) : 0.0, uN[b] > 1.5 ? smoothstep(-w, w, z[b]) * min(1.0, (uPitch[b] - uBox[b] / uN[b]) / w) : 0.0);       // a gap finer than a dot gives its share of light
    vec3 e = emit(uF, faceUv(uF, cl * 2.0), px); cl[uF / 2] *= 0.4; o = vec4(mix(e, uCore.rgb * (0.12 + 1.6 * exp(-dot(cl, cl) * uCore.w)) * 0.5 / (0.2 + dot(uPitch * uN / uBox, vec3(0.3334)) * 0.8), g), g); return;
  }
#endif
  o = vec4(emit(uF, u, px), 1.0); }`;

/* ---------------------------------------------------------------- where the cube is, and asking about its light */
const PLACE = HASH + `
uniform mat3 uM; uniform vec3 uO; uniform float uR;          // cube to world (its columns are the cube's axes), its middle, its bevel
uniform sampler2DArray tAtlas; uniform float uTop;           // the faces' light; its smallest level
#ifdef OPEN
uniform vec3 uHull, uN, uPitch; uniform vec4 uCore; uniform float uUnruly, uBeam;   // half the whole block, pieces each way, from piece to piece; the light inside and how fast it falls off
#define H uHull
#define LAY 6
vec3 nudge(vec3 c) { return (vec3(h3(c.x, c.y, c.z + 11.0), h3(c.x, c.y, c.z + 23.0), h3(c.x, c.y, c.z + 37.0)) - 0.5) * (uPitch - uBox / uN) * uUnruly; }
vec3 core(vec3 q) { return uCore.rgb * (0.12 + 1.6 * exp(-dot(q, q) * uCore.w)); }                   // q = the place in the closed cube
#else
#define H (uBox * 0.5)
#define LAY 0
#endif
struct Hit { int f; vec2 uv; vec4 in_; float lv, lay; vec3 n; };                                     // face, place on it; place in the closed cube and whether it was inside; how bright this cube is, which pictures; its normal
float big3(vec3 v) { return max(v.x, max(v.y, v.z)); } float small3(vec3 v) { return min(v.x, min(v.y, v.z)); }
vec3 facePos(int f, vec2 u) { return f == 0 ? vec3(1.0, u.y, -u.x) : f == 1 ? vec3(-1.0, u.y, u.x) : f == 2 ? vec3(u.x, 1.0, -u.y) : f == 3 ? vec3(u.x, -1.0, u.y) : f == 4 ? vec3(u.x, u.y, 1.0) : vec3(-u.x, u.y, -1.0); }
vec2 faceUv(int f, vec3 p) { return f == 0 ? vec2(-p.z, p.y) : f == 1 ? vec2(p.z, p.y) : f == 2 ? vec2(p.x, -p.z) : f == 3 ? vec2(p.x, p.z) : f == 4 ? p.xy : vec2(-p.x, p.y); }
#ifdef XRAY
uniform vec4 uXr, uXa; uniform vec3 uXn, uXc;                 // how far it has come, how many of a field, goes with the wave, seed; brightness, walls, edges, the faces' own light; which way it comes; its colour
float xrayed(vec2 id, float lv) { float a = uXr.x * step(h3(id.x, id.y, uXr.w + 33.0), uXr.y); a *= mix(1.0, smoothstep(0.02, 0.45, lv), uXr.z); return a <= 0.0 ? 0.0 : a >= 0.999 ? 1.01 : a; }
// rays that look (not those that ask for shadow) set gX: they go on through what is X-rayed, and gThru gathers roughly what it would show them
float gX = 0.0; vec3 gThru = vec3(0.0);
bool clear(vec3 o, vec3 d, float t, float x, float lay, inout Hit h) {
  if (gX < 0.5 || x <= 0.0 || dot(uXn, (o + d * t) / (H * 2.0)) + 0.5 >= x) return false;
  vec3 i = 1.0 / d; float e = small3(abs(i) * H - i * o); vec2 u = abs(h.uv); gThru += uXc * uXa.x * (0.12 + 1.2 * smoothstep(0.88, 1.0, max(u.x, u.y))) + textureLod(tAtlas, vec3(h.uv * 0.5 + 0.5, float(h.f + LAY) + lay), 3.0).rgb * h.lv * uXa.w;
  if (dot(uXn, (o + d * e) / (H * 2.0)) + 0.5 < x) return true; h.lv = 0.0; return false; }         // it ends in the solid part, which is dark inside
#endif
vec3 faceN(int f) { return (f % 2 == 0 ? 1.0 : -1.0) * uM[f / 2]; }
// a ray against the cube: where it goes in (or -1) and through which face; near = how close a ray that misses passes, for soft edges
float hitBox(vec3 ro, vec3 rd, out int f, out vec2 uv) {
  vec3 o = (ro - uO) * uM, d = rd * uM; d += vec3(equal(d, vec3(0.0))) * 1e-7; vec3 i = 1.0 / d, a = -i * o, k = abs(i) * H, t1 = a - k, t2 = a + k;
  float tn = max(max(t1.x, t1.y), t1.z), tf = min(min(t2.x, t2.y), t2.z); f = 0; uv = vec2(0.0);
  if (tn > tf || tn < 0.0) return -1.0;
  vec3 p = (o + d * tn) / H; f = tn == t1.x ? (d.x < 0.0 ? 0 : 1) : tn == t1.y ? (d.y < 0.0 ? 2 : 3) : (d.z < 0.0 ? 4 : 5); uv = faceUv(f, p); return tn;
}
#ifdef OPEN
float pieces(vec3 o, vec3 d, out Hit h) {                       // a ray through the block, in the cube's own space
  h = Hit(0, vec2(0.0), vec4(0.0), 1.0, 0.0, vec3(0.0)); d += vec3(equal(d, vec3(0.0))) * 1e-7; vec3 i = 1.0 / d, G = uN * uPitch * 0.5, a = -i * o, k = abs(i) * G; float tn = max(big3(a - k), 0.0), tf = small3(a + k); if (tn >= tf) return -1.0;
  vec3 c = clamp(floor((o + d * (tn + 1e-4) + G) / uPitch), vec3(0.0), uN - 1.0), st = sign(d), next = ((c + 0.5 + 0.5 * st) * uPitch - G - o) * i, dt = uPitch * abs(i), hf = 0.5 * uBox / uN;
  for (int s = 0; s < 10; s++) {
    vec3 m = (c + 0.5) * uPitch - G + nudge(c), A = (m - o) * i, K = abs(i) * hf, t1 = A - K; float t = big3(t1);
    if (t <= small3(A + K) && t >= 0.0) { h.f = t == t1.x ? (d.x < 0.0 ? 0 : 1) : t == t1.y ? (d.y < 0.0 ? 2 : 3) : (d.z < 0.0 ? 4 : 5); vec3 q = (o + d * t - m) / uBox + (c + 0.5) / uN - 0.5; h.uv = faceUv(h.f, q * 2.0); int x = h.f / 2; h.in_ = vec4(q, (h.f % 2 == 0 ? c[x] < uN[x] - 1.5 : c[x] > 0.5) ? 1.0 : 0.0); h.n = faceN(h.f);
#ifdef XRAY
      float xr = gX > 0.5 ? xrayed(vec2(0.0), 1.0) : 0.0; if (xr <= 0.0 || dot(uXn, h.in_.xyz) + 0.5 >= xr)
#endif
      return t; }
    if (next.x < next.y && next.x < next.z) { c.x += st.x; next.x += dt.x; } else if (next.y < next.z) { c.y += st.y; next.y += dt.y; } else { c.z += st.z; next.z += dt.z; }
    if (small3(c) < 0.0 || any(greaterThanEqual(c, uN))) return -1.0;
  } return -1.0;
}
// the light inside, thrown out through the gaps: what the hull shows in the direction from the middle
vec3 beam(vec3 p) { vec3 q = (p - uO) * uM, a = abs(q) / H; float m = big3(a); if (m < 1.0) return vec3(0.0); vec3 h = q / (m * H); int f = a.x == m ? (q.x > 0.0 ? 0 : 1) : a.y == m ? (q.y > 0.0 ? 2 : 3) : (q.z > 0.0 ? 4 : 5);
  return uCore.rgb * uBeam * textureLod(tAtlas, vec3(faceUv(f, h) * 0.5 + 0.5, float(LAY + f)), 1.0).a / (0.3 + dot(q, q) * 4.5); }
#endif
#ifdef FIELD
uniform vec4 uFd, uFe, uFf, uFg; uniform vec3 uFh;             // spacing, cubes each way, wave, clock | how deep, waves, tail, rise | share, uneven heights, turned, seed | the grid's shift (place, whole cells) | kinds of cube, highest top, how far the cube reaches
uniform vec4 uFi, uFj, uCv[65];                               // moves of its own? (0: the plain wave), light has a shape of its own, each a little late, which way the waves run | turn a wave, gathers or spreads, travelled, height has a course of its own | one wave: light, height, turn (motion.js)
struct Cell { vec2 at; float lv, lift, turn, lay; };
Cell cell(vec2 c) {
  vec2 id = c - uFg.zw; float h = h3(id.x, id.y, uFf.w), on = step(h3(id.x, id.y, uFf.w + 5.0), uFf.x), way = uFd.z, T = uFd.w, L = 1.0, up = 0.0;
  if (way > 0.5 && way < 1.5) { float k = T * 0.5 + h * 7.0, n = floor(k), x = k - n; float a = step(h3(id.x + n * 57.0, id.y, uFf.w + 9.0), 0.45), b = step(h3(id.x + (n - 1.0) * 57.0, id.y, uFf.w + 9.0), 0.45); L = a > 0.5 ? mix(b, 1.0, smoothstep(0.0, 0.15, x)) : b * exp(-x * uFe.z); up = mix(b, a, smoothstep(0.0, 1.0, x)); }
  else if (way > 1.5) { float a = way < 2.5 ? -id.y : way < 3.5 ? (id.x + id.y) * 0.7 : way < 4.5 ? length(c) : (mod(id.x + id.y, 2.0) * 4.0 / max(uFe.y, 0.25)); float x = fract(T * 0.25 - a * uFe.y / 8.0); L = max(exp(-x * uFe.z), smoothstep(0.86, 1.0, x)); up = 0.5 + 0.5 * cos(x * 2.0 * PI); }
  vec2 at = c * uFd.x + uFg.xy; float spun = 0.0;
  if (uFi.x > 0.5 && way > 0.5) {
    float late = h3(id.x, id.y, uFf.w + 21.0) * uFi.z, k; T *= uFi.w; bool dice = way < 1.5;
    if (dice) k = T * 0.5 + h * 7.0;
    else { vec2 p = at / uFd.x; float R = uFd.y + 0.5, a = way < 2.5 ? -p.y : way < 3.5 ? (p.x + p.y) * 0.7 : way < 4.5 ? length(p) : mod(id.x + id.y, 2.0) * 4.0 / max(uFe.y, 0.25);
      if (way < 3.5) a = 2.0 * R * pow(max(a + R, 0.0) / (2.0 * R), uFj.y) - R; else if (way < 4.5) a = R * pow(a / R, uFj.y);
      if (way < 3.5) a += uFj.z * (way < 2.5 ? 1.0 : -0.7);
      k = T * 0.25 - a * uFi.w * uFe.y / 8.0 - late; }
    float n = floor(k), x = k - n, a = dice ? step(h3(id.x + n * 57.0, id.y, uFf.w + 9.0), 0.45) : 1.0, s = x * 64.0, i = min(floor(s), 63.0); vec4 v = mix(uCv[int(i)], uCv[int(i) + 1], s - i);
    if (!dice) { L = max(exp(-x * uFe.z), smoothstep(0.86, 1.0, x)); up = 0.5 + 0.5 * cos(x * 2.0 * PI); }
    if (uFi.y > 0.5) L = v.x * a; if (uFj.w > 0.5) up = v.y * a;
    spun = (mod(n, 3600.0) + v.z) * uFj.x;
  }
  vec2 e = abs(at) / uFd.x; float edge = 1.0 - smoothstep(uFd.y - 0.6, uFd.y + 0.5, max(e.x, e.y));
  return Cell(at, pow(mix(1.0, L, uFe.x), 2.2) * on * (uFd.y > 0.5 ? edge : 1.0), up * uFe.w + uFf.y * h3(id.x, id.y, uFf.w + 3.0), (h - 0.5) * uFf.z + spun, floor(h * uFh.x * 0.999) * 6.0);
}
vec3 about(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x); }
float field(vec3 ro, vec3 rd, int most, out Hit h) {
  h = Hit(0, vec2(0.0), vec4(0.0), 1.0, 0.0, vec3(0.0)); vec2 p = (ro.xz - uFg.xy) / uFd.x, v = rd.xz / uFd.x; v += vec2(lessThan(abs(v), vec2(1e-6))) * 1e-6; vec2 c = floor(p + 0.5), st = sign(v), nx = (c + 0.5 * st - p) / v, dt = abs(1.0 / v);
  for (int s = 0; s < most; s++) {
    if (max(abs(c.x), abs(c.y)) <= uFd.y) { Cell k = cell(c); vec3 o = ro - vec3(k.at.x, uO.y + k.lift, k.at.y);
      { vec3 oo = about(o, -k.turn) * uM, d = about(rd, -k.turn) * uM; d += vec3(equal(d, vec3(0.0))) * 1e-7; vec3 i = 1.0 / d, a = -i * oo, K = abs(i) * H, t1 = a - K; float t = big3(t1);
        if (t <= small3(a + K) && t >= 0.0) { h.f = t == t1.x ? (d.x < 0.0 ? 0 : 1) : t == t1.y ? (d.y < 0.0 ? 2 : 3) : (d.z < 0.0 ? 4 : 5); h.uv = faceUv(h.f, (oo + d * t) / H); h.lv = k.lv; h.lay = k.lay; h.n = about(faceN(h.f), k.turn);
#ifdef XRAY
          if (!clear(oo, d, t, xrayed(c - uFg.zw, k.lv), k.lay, h))
#endif
          return t; } } }
    float t = min(nx.x, nx.y), y = ro.y + rd.y * t; if (t > 60.0 || y < 0.0 || (rd.y > 0.0 && y > uFh.y)) return -1.0;
    if (nx.x < nx.y) { c.x += st.x; nx.x += dt.x; if (c.x * st.x > uFd.y) return -1.0; } else { c.y += st.y; nx.y += dt.y; if (c.y * st.y > uFd.y) return -1.0; }
  } return -1.0;
}
#endif
// what a ray meets, and how bright that is, seen this softly
float meet(vec3 ro, vec3 rd, int most, out Hit h) {
#ifdef FIELD
  return field(ro, rd, most, h);
#elif defined(OPEN)
  return pieces((ro - uO) * uM, rd * uM, h);
#else
  h = Hit(0, vec2(0.0), vec4(0.0), 1.0, 0.0, vec3(0.0)); float t = hitBox(ro, rd, h.f, h.uv); h.n = faceN(h.f);
#ifdef XRAY
  if (t >= 0.0) { vec3 d = rd * uM; d += vec3(equal(d, vec3(0.0))) * 1e-7; if (clear((ro - uO) * uM, d, t, xrayed(vec2(0.0), 1.0), 0.0, h)) return -1.0; }
#endif
  return t;
#endif
}
vec3 shine(Hit h, float lod) {
  { vec2 as = faceSize(h.f); lod = max(lod - log2(sqrt(as.x * as.y)), 0.0); }
#ifdef FIELD
  return textureLod(tAtlas, vec3(h.uv * 0.5 + 0.5, float(h.f + LAY) + h.lay), lod).rgb * h.lv;
#else
#ifdef OPEN
  if (h.in_.w > 0.5) return core(h.in_.xyz);
#endif
  return textureLod(tAtlas, vec3(h.uv * 0.5 + 0.5, float(h.f)), lod).rgb * h.lv;
#endif
}
#ifdef ROOM
uniform vec4 uSa[ROOM], uSb[ROOM]; uniform vec3 uSc; uniform float uSw;                                // the tubes: from (and how bright), to; colour, thickness
// how near a ray passes each tube: seen softly, as a rough surface would
vec3 room(vec3 ro, vec3 rd, float soft, float far) { float sum = 0.0;
  for (int i = 0; i < ROOM; i++) { if (uSa[i].w <= 0.0) continue; vec3 u = uSb[i].xyz - uSa[i].xyz, r = ro - uSa[i].xyz; float a = dot(u, u), b = dot(u, rd), d = dot(u, r), e = dot(rd, r), s = clamp((d - b * e) / max(a - b * b, 1e-4), 0.0, 1.0), t = max(b * s - e, 0.0); s = clamp((b * t + d) / a, 0.0, 1.0); t = max(b * s - e, 0.0); if (t > far) continue;
    float D = length(r + rd * t - u * s), w = soft * t + 0.0015 * t; sum += uSa[i].w * uSw / (uSw + w) * (1.0 - smoothstep(max(uSw - w, 0.0), uSw + w * 2.0, D)); }
  return uSc * sum; }
#endif
// how much of a small light at lp a spot sees past the cube (after Inigo Quilez's box soft shadow)
#ifdef FIELD
Cell gNear; void nearCell(vec3 p) { vec2 c = floor((p.xz - uFg.xy) / uFd.x + 0.5); gNear = cell(c); if (max(abs(c.x), abs(c.y)) > uFd.y) gNear.lift = 1e3; }        // in a field: the cube over this spot; ask once, before shade()
#endif
float shade(vec3 ro, vec3 lp, float k) {
  vec3 L = lp - ro; float far = length(L); vec3 rd = L / far;
#ifdef FIELD
  vec3 o = about(ro - vec3(gNear.at.x, uO.y + gNear.lift, gNear.at.y), -gNear.turn) * uM, d = about(rd, -gNear.turn) * uM;
#else
  vec3 o = (ro - uO) * uM, d = rd * uM;
#endif
  d += vec3(lessThan(abs(d), vec3(1e-5))) * 1e-5;
  vec3 m = 1.0 / d, n = m * o, q = abs(m) * H, t1 = -n - q, t2 = -n + q; float tN = max(max(t1.x, t1.y), t1.z), tF = min(min(t2.x, t2.y), t2.z);
  if (tN > far || tF < 0.0) return 1.0;
  if (tN < tF) return 0.0;
  // it passes by: how close, against how far on
  float t = clamp(-dot(o, d), 0.0, far); vec3 c = o + d * t, e = max(abs(c) - H, 0.0); return smoothstep(0.0, 1.0, length(e) * k / max(t, 0.05));
}
#ifdef OPEN
#define shade(A, B, C) mix(1.0, shade(A, B, C), min(1.0, 1.3 / big3(uPitch * uN / uBox)))
#endif
`;

const LIGHTMAP = HEAD + PLACE + `
in vec2 vUv; out vec4 o; uniform float uOn[6];
float edge(vec3 a, vec3 b) { float c = clamp(dot(a, b), -0.99999, 0.99999); vec3 x = cross(a, b); return acos(c) * x.y / max(length(x), 1e-6); }
void main() {
  vec2 q = vUv * 2.0 - 1.0; vec2 xz = q / max(1.0 - abs(q), 1e-3); vec3 P = vec3(xz.x * uWide.x + uO.x, 0.0, xz.y * uWide.x + uO.z), sum = vec3(0.0);
  float far = max(abs(xz.x), abs(xz.y));
  for (int f = 0; f < 6; f++) {
    if (uOn[f] <= 0.0) continue; vec3 N = faceN(f), mid = uO + N * H[f / 2]; if (dot(P - mid, N) <= 0.0) continue;
    float n = far > 3.0 ? 2.0 : abs(N.y) > 0.5 && far < 1.6 ? 8.0 : 4.0, lod = uTop - log2(n);
    for (float y = 0.0; y < n; y++) for (float x = 0.0; x < n; x++) {
      vec2 a = vec2(x, y) / n * 2.0 - 1.0, b = a + 2.0 / n;
      vec3 v0 = normalize(uO + uM * (facePos(f, a) * H) - P), v1 = normalize(uO + uM * (facePos(f, vec2(b.x, a.y)) * H) - P), v2 = normalize(uO + uM * (facePos(f, b) * H) - P), v3 = normalize(uO + uM * (facePos(f, vec2(a.x, b.y)) * H) - P);
      float e = abs(edge(v0, v1) + edge(v1, v2) + edge(v2, v3) + edge(v3, v0)) / (2.0 * PI);
      sum += e * textureLod(tAtlas, vec3((a + b) * 0.25 + 0.5, float(f + LAY)), lod).rgb;
    }
  }
  o = vec4(sum, 1.0);
}`;

const VOLUME = HEAD + PLACE + `
in vec2 vUv; out vec4 o; uniform float uOn[6]; uniform float uY, uBounce;
vec3 arrive(vec3 P) {
  vec3 sum = vec3(0.0);
  for (int f = 0; f < 6; f++) {
    if (uOn[f] <= 0.0) continue; vec3 N = faceN(f); float h = dot(P - uO, N) - H[f / 2], A = 4.0 * H[(f / 2 + 1) % 3] * H[(f / 2 + 2) % 3]; if (h <= -0.02) continue; h = max(h, 0.004);
    for (float y = 0.0; y < 4.0; y++) for (float x = 0.0; x < 4.0; x++) {
      vec2 c = (vec2(x, y) + 0.5) * 0.5 - 1.0; vec3 d = P - uO - uM * (facePos(f, c) * H); float r2 = dot(d, d);
      sum += 0.0625 * A * h / sqrt(r2 + 1e-5) / (r2 + 0.0625 * A / (2.0 * PI)) * textureLod(tAtlas, vec3(c * 0.5 + 0.5, float(f + LAY)), uTop - 2.0).rgb;
    }
  }
  return sum;
}
void main() {
  vec2 q = vUv * 2.0 - 1.0, xz = q * 0.8 / max(1.0 - abs(q), 0.02); float y = uY * 0.6 / max(1.0 - uY, 0.02); vec3 P = vec3(xz.x * uWide.x + uO.x, y * uWide.y, xz.y * uWide.x + uO.z);
  o = vec4((arrive(P) + arrive(vec3(P.x, -P.y, P.z)) * uBounce) / (4.0 * PI), 1.0);
}`;

/* ---------------------------------------------------------------- the air */
const AIR = `
uniform float uGone;                                          // how far a field has come by: ground, haze and dust go with it
uniform sampler3D tVol, tNoise; uniform vec4 uHaze;            // thickness, patches, lies low, drift
uniform vec4 uBack; uniform vec3 uBackC; uniform float uFar; uniform vec3 uAirC;   // the back light: where, how strong; its colour
vec3 airOf(vec2 q, float y) { q /= 0.8 * uWide.x; y /= uWide.y; q = q / (1.0 + abs(q)) * 0.5 + 0.5; y = max(y, 0.0) / 0.6; return textureLod(tVol, vec3(q, y / (1.0 + y)), 0.0).rgb * uAirC; }
#ifdef FIELD
vec3 air(vec3 p) { vec2 c = floor((p.xz - uFg.xy) / uFd.x + 0.5); if (max(abs(c.x), abs(c.y)) > uFd.y) return vec3(0.0); Cell k = cell(c); vec2 q = p.xz - k.at; float e = max(abs(q.x), abs(q.y)) / uFd.x; return airOf(about(vec3(q.x, 0.0, q.y), -k.turn).xz, p.y - k.lift) * k.lv * (1.0 - smoothstep(0.35, 0.5, e)); }
#else
vec3 air(vec3 p) { return airOf(p.xz - uO.xz, p.y); }
#endif
float thick(vec3 p) { float high = p.y; p.z -= uGone;
  float n = textureLod(tNoise, p * 0.21 + vec3(uHaze.w, -uHaze.w * 0.3, uHaze.w * 0.6), 0.0).r * 0.65 + textureLod(tNoise, p * 0.57 - vec3(uHaze.w * 1.3, uHaze.w * 0.5, 0.0), 0.0).r * 0.35;
  return mix(1.0, smoothstep(0.28, 0.78, n) * 2.0, uHaze.y) * mix(1.0, exp(-high * 1.6) * 1.8, uHaze.z);
}
float toward(vec3 ro, vec3 rd, vec3 c, float t0, float t1, float u, float least, out float w) {   // a step along the ray, more of them where it passes c
  float m = dot(c - ro, rd), D = max(length(ro + rd * m - c), least), a = atan((t0 - m) / D), b = atan((t1 - m) / D), x = D * tan(mix(a, b, u)); w = (b - a) * (D * D + x * x) / D; return m + x;
}
#ifdef FIELD
// the lit air of the whole field along a ray: row by row across its main direction, the nearest few cubes of each row, every one summed exactly as a soft ball of light
vec3 fieldAir(vec3 ro, vec3 rd, float far, int rows, int wide) {
  vec3 all = vec3(0.0); for (int f = 0; f < 6; f++) all += textureLod(tAtlas, vec3(0.5, 0.5, float(f + LAY)), uTop).rgb * (f == 3 ? 0.6 : 1.0) * 4.0 * H[(f / 2 + 1) % 3] * H[(f / 2 + 2) % 3]; all *= uAirC / (16.0 * PI);
  bool x = abs(rd.x) > abs(rd.z); vec2 p = (ro.xz - uFg.xy) / uFd.x, v = rd.xz / uFd.x; if (x) { p = p.yx; v = v.yx; } v.y += abs(v.y) < 1e-4 ? 1e-4 : 0.0; float st = sign(v.y), r0 = floor(p.y + 0.5), reach = float(wide), sum = 0.0; vec2 dir = v / length(v);
  for (int j = 0; j < rows; j++) { float r = r0 + st * float(j - 1), t = clamp((r - p.y) / v.y, 0.0, far), x0 = floor(p.x + v.x * t) - reach + 1.0; if (r * st > uFd.y) break; float row = 0.0;
    for (int i = 0; i < wide * 2; i++) { vec2 c = vec2(x0 + float(i), r), g = c - p; float side = abs(g.x * dir.y - g.y * dir.x), w = 1.0 - smoothstep(0.3, 0.7, side / reach); if (x) c = c.yx; if (w <= 0.0 || max(abs(c.x), abs(c.y)) > uFd.y) continue;
      Cell k = cell(c); if (k.lv <= 0.0) continue; vec3 L = vec3(k.at.x, uO.y + k.lift, k.at.y) - ro; float m = dot(L, rd), D = sqrt(max(dot(L, L) - m * m, 0.0) + 0.2); row += w * k.lv * (atan((far - m) / D) + atan(m / D)) / D * exp(-uHaze.x * clamp(m, 0.0, far)); }
    if (row > 0.0) sum += row * thick(ro + rd * t); if (t >= far && j > 1) break; }
  return all * sum; }
#endif
#ifdef ROOM
vec3 roomAir(vec3 ro, vec3 rd, float far) { float sum = 0.0;
  for (int i = 0; i < ROOM; i++) { if (uSa[i].w <= 0.0) continue; vec3 u = uSb[i].xyz - uSa[i].xyz, r = ro - uSa[i].xyz; float a = dot(u, u), b = dot(u, rd), d = dot(u, r), e = dot(rd, r), s = clamp((d - b * e) / max(a - b * b, 1e-4), 0.0, 1.0), t = clamp(b * s - e, 0.0, far); s = clamp((b * t + d) / a, 0.0, 1.0); float m = b * s - e, l = sqrt(a) * 0.5, D = length(r + rd * clamp(m, 0.0, far) - u * s) + uSw, k = max(length(r + rd * m - u * s), 0.15);
    sum += uSa[i].w * uSw * log(1.0 + l / D) * (atan((far - m) / k) + atan(m / k)) * thick(ro + rd * clamp(m, 0.0, far)) * exp(-uHaze.x * clamp(m, 0.0, far)); }
  return uSc * uAirC * sum * 1.1; }
#endif
`;

const HAZE = HEAD + PLACE + AIR + '\n#ifdef CURT\n#define CU_DENS(p) (textureLod(tNoise, (p) * 0.3, 0.0).r * 2.0 - 0.5)\n' + CU_ASK.replace('#define CU_SHADE(p, q) 1.0', '#define CU_SHADE(p, q) 1.0') + '#endif\n' + `
in vec2 vUv; out vec4 o; uniform vec3 uEye; uniform mat3 uCam; uniform vec4 uLens; uniform int uSteps; uniform float uThin; uniform sampler2D tScene;
void main() {
  vec3 rd = normalize(uCam * vec3((vUv * 2.0 - 1.0 - uLens.zw) * uLens.xy, 1.0)); 
#if defined(FIELD) || defined(OPEN) || defined(LAND) || defined(XRAY)
  float t = texelFetch(tScene, min(ivec2(gl_FragCoord.xy) * 2, textureSize(tScene, 0) - 1), 0).a;
#ifdef FIELD
  if (uThin > 0.0 && t > 0.01) for (int i = 0; i < 4; i++) { float b = texelFetch(tScene, clamp(ivec2(gl_FragCoord.xy) * 2 + (i < 2 ? ivec2(i * 8 - 4, 0) : ivec2(0, i * 8 - 20)), ivec2(0), textureSize(tScene, 0) - 1), 0).a; if (b < 0.01) { t = 0.0; break; } t = max(t, b); }       // the air behind a frame's thin line, not only up to it
#endif
  if (t < 0.01) t = -1.0; else t = max(t, 0.02);
#else
  int f; vec2 uv; float t = hitBox(uEye, rd, f, uv);
#endif
  float g = rd.y < -1e-5 ? -uEye.y / rd.y : 1e6; if (t < 0.0) t = 1e6; float end = min(t, g); t = min(end, uFar);
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), n = float(uSteps), w; vec3 sum = vec3(0.0);
#ifdef FIELD
  sum += fieldAir(uEye, rd, t, FIELD, 3) * n;
  if (uBack.w > 0.0) { float m = dot(uBack.xyz - uEye, rd), D = max(length(uEye + rd * m - uBack.xyz), 0.5); sum += n * uBackC * uBack.w * 0.05 * (atan((t - m) / D) + atan(m / D)) / D; }
#else
  for (int i = 0; i < uSteps; i++) { float s = toward(uEye, rd, uO, 0.0, t, (float(i) + j) / n, 0.35, w); vec3 p = uEye + rd * s; sum += (air(p)
#ifdef OPEN
    + beam(p)
#endif
    ) * thick(p) * w * exp(-uHaze.x * s); }
  if (uBack.w > 0.0) { vec3 b = vec3(0.0); for (int i = 0; i < uSteps; i++) { float s = toward(uEye, rd, uBack.xyz, 0.0, t, (float(i) + j) / n, 0.5, w); vec3 p = uEye + rd * s, d = p - uBack.xyz; float mu = dot(d, -rd) / max(length(d), 1e-3);
    b += thick(p) * w * exp(-uHaze.x * s) / (dot(d, d) + 0.12) * shade(p, uBack.xyz, 9.0) * (0.55 + 0.75 * mu * mu); } sum += b * uBackC * uBack.w * 0.08; }
#endif
#ifdef ROOM
  sum += roomAir(uEye, rd, t) * n;
#endif
  sum *= uHaze.x / n;
#ifdef CURT
  sum += cuAir(uEye, rd, uCuFarK.x > 1.0 ? end : t);
#endif
  o = vec4(sum, t);
}`;

/* ---------------------------------------------------------------- the wet floor (and the dark beyond it) */
const FLOOR = HEAD + PLACE + AIR + '\n#ifdef CURT\n#define CU_DENS(p) (textureLod(tNoise, (p) * 0.3, 0.0).r * 2.0 - 0.5)\n' + CU_ASK.replace('#define CU_SHADE(p, q) 1.0', '#define CU_SHADE(p, q) shade(p, q, 5.0)') + '#endif\n' + `
in vec2 vUv; out vec4 o; uniform vec3 uEye; uniform mat3 uCam; uniform vec4 uLens;
uniform sampler2D tMap, tGround, tWire; uniform vec4 uWet;      // wetness, roughness, puddles, grain
uniform vec4 uWave;                                             // ripples, their clock, hum, drops
uniform vec4 uRing[4];                                          // rings on the water: where (x, z), age, strength
uniform vec2 uGr;                                               // how fine the grain is, how light the floor is
uniform int uTaps; uniform float uWires; uniform vec2 uPx; uniform float uAtlas, uTime;
uniform vec3 uTint; uniform vec4 uMir;
#ifdef LAND
uniform sampler2D tLand0, tLand1, tPool, tEarth; uniform vec4 uGk;     // metres a unit, how far the land has gone by, only rocks over the flat floor
float deepAt(vec3 rd, float t) { float z = max(t * dot(rd, uCam[2]), 0.021); return clamp((400.02 / 399.98 - 2.0 * 400.0 * 0.02 / 399.98 / z) * 0.5 + 0.5, 0.0, 1.0); }
#endif
float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 rd = normalize(uCam * vec3((vUv * 2.0 - 1.0 - uLens.zw) * uLens.xy, 1.0));
  float shore = 1.0, open0 = 1e6;
#ifdef LAND
  ivec2 px = ivec2(gl_FragCoord.xy); float tl = texelFetch(tLand0, px, 0).x / uGk.x, tw = rd.y < -1e-5 ? -uEye.y / rd.y : 1e6; vec3 soil = texelFetch(tEarth, px, 0).rgb; gl_FragDepth = 1.0;
  if (tl < min(tw, 390.0 / uGk.x)) { o = vec4(soil * uTint / (1.0 + max(soil.r, max(soil.g, soil.b))), min(tl, uFar)); gl_FragDepth = deepAt(rd, tl); return; }
  if (uGk.z < 0.5) shore = tl > 390.0 / uGk.x ? 1.0 : smoothstep(0.0, 0.05, -texelFetch(tLand1, px, 0).w);       // the mud shows through where the water is shallow
#endif
  if (rd.y > -1e-5) { o = vec4(0.0); return; }                 // distance 0: nothing there
  float t = -uEye.y / rd.y; vec3 P = uEye + rd * t; if (t > 400.0) { o = vec4(0.0); return; }
#ifdef LAND
  gl_FragDepth = deepAt(rd, t);
#endif
  vec2 q = P.xz - vec2(0.0, uGone); float fade = exp(-t * 0.09);
  // the ground: rough grain, and hollows where the water lies smooth
  vec4 a = texture(tGround, q * 0.9 * uGr.x), b = texture(tGround, mat2(0.8, 0.6, -0.6, 0.8) * q * 0.37 * uGr.x + 0.31), lo = texture(tGround, q * 0.083 + 0.17), lo2 = texture(tGround, mat2(0.6, 0.8, -0.8, 0.6) * q * 0.19);
  float hollow = lo.b * 0.65 + lo2.b * 0.35, pool = uWet.z <= 0.0 ? 0.0 : smoothstep(0.62 - uWet.z * 0.5, 0.72 - uWet.z * 0.5, hollow + (a.b - 0.5) * 0.05); pool *= uWet.x;
#ifdef LAND
  if (uGk.z < 0.5) pool = 1.0;
#endif
  vec2 grain = ((a.xy + b.xy) - 1.0) * uWet.w * 0.55, slope = grain * (1.0 - pool * 0.96);
  float rough = mix(uWet.y, 0.012, pool);
  // the water moves: slow ripples, a hum under the cube, rings
  float wet = mix(0.35, 1.0, pool) * uWet.x, k = 1.0 / (1.0 + t * 0.12);
  if (uWave.x > 0.0) { vec2 u1 = q * 0.45 + vec2(uWave.y * 0.05, uWave.y * 0.031), u2 = q * 0.71 - vec2(uWave.y * 0.043, -uWave.y * 0.052); slope += (vec2(texture(tNoise, vec3(u1, uWave.y * 0.03)).r, texture(tNoise, vec3(u1 + 0.5, uWave.y * 0.03)).r) + vec2(texture(tNoise, vec3(u2, 0.3)).r, texture(tNoise, vec3(u2 + 0.37, 0.7)).r) - 1.0) * uWave.x * 0.16 * wet * k; }
  q = P.xz;
#ifdef FIELD
  nearCell(P); vec2 r = q - gNear.at; float rl = max(length(r), 1e-3), own = gNear.lift < 100.0 ? 1.0 - smoothstep(0.35, 0.5, max(abs(r.x), abs(r.y)) / uFd.x) : 0.0;
#else
  vec2 r = q - uO.xz; float rl = max(length(r), 1e-3), own = 1.0;
#endif
  if (uWave.z > 0.0) slope += r / rl * sin(rl * 26.0 - uWave.y * 5.0) * exp(-rl * 0.75) * uWave.z * 0.05 * wet * smoothstep(0.05, 0.5, rl) * own;
#ifdef FIELD
  // every cube sends out its own rings
  if (uRing[0].w > 0.0) { vec2 c0 = floor((q - uFg.xy) / uFd.x + 0.5); for (float y = -1.0; y <= 1.0; y++) for (float x = -1.0; x <= 1.0; x++) { vec2 c = c0 + vec2(x, y), e = q - c * uFd.x - uFg.xy; if (max(abs(c.x), abs(c.y)) > uFd.y) continue; float d = max(length(e), 1e-3), w = 1.0 - smoothstep(0.9, 1.5, d / uFd.x); if (w <= 0.0) continue;
    for (int i = 0; i < 4; i++) if (uRing[i].w > 0.0) { float z = d - uRing[i].z * 1.1; slope += w * e / d * cos(z * 30.0) * exp(-z * z * 22.0) * uRing[i].w * 0.12 * exp(-uRing[i].z * 0.55) * wet; } } }
#else
  for (int i = 0; i < 4; i++) if (uRing[i].w > 0.0) { vec2 e = q - uRing[i].xy; float d = max(length(e), 1e-3), x = d - uRing[i].z * 1.1; slope += e / d * cos(x * 30.0) * exp(-x * x * 22.0) * uRing[i].w * 0.12 * exp(-uRing[i].z * 0.55) * wet; }
#endif
  if (uWave.w > 0.0) for (float i = 0.0; i < 3.0; i++) { vec2 g = (q - vec2(0.0, uGone)) * 1.7 + i * 7.3, c = floor(g); float T = uTime * 0.7 + h2(c + i * 3.1) * 9.0, n = floor(T), age = T - n; if (h2(c + n * 1.7) > uWave.w * 0.6) continue; vec2 e = g - c - 0.5 - (vec2(h2(c + n), h2(c - n)) - 0.5) * 0.4; float d = max(length(e), 1e-3), x = d - age * 0.42; slope += e / d * cos(x * 70.0) * exp(-x * x * 500.0) * (1.0 - age) * smoothstep(0.5, 0.35, d) * 0.22 * wet * k; }
  slope *= mix(1.0, k, 0.5); rough += length(uWet.w) * (1.0 - k) * 0.12 * (1.0 - pool * 0.8);
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y)), V = -rd;
#ifdef LAND
  vec2 bent = vec2(dot(slope, uCam[0].xz) * 0.2, dot(slope, normalize(uCam[2].xz + 1e-5)) * 0.45) / (1.0 + t * 0.7); open0 = max(texture(tPool, vUv + bent).x / uGk.x - t, 0.0); if (open0 > 300.0 / uGk.x) open0 = 1e6;      // how far a mirrored ray goes before it meets the land
#endif
  // what the ground itself shows of the light falling on it
#ifdef FIELD
  vec3 lit = vec3(0.0); vec2 to = vec2(0.0), c0 = floor((q - uFg.xy) / uFd.x + 0.5);
  for (float y = -1.0; y <= 1.0; y++) for (float x = -1.0; x <= 1.0; x++) { vec2 c = c0 + vec2(x, y); if (max(abs(c.x), abs(c.y)) > uFd.y) continue; Cell k = cell(c); vec2 e = q - k.at; float w = k.lv * (1.0 - smoothstep(0.6, 1.0, max(abs(e.x), abs(e.y)) / uFd.x)); if (w <= 0.0) continue; vec2 g = about(vec3(e.x, 0.0, e.y), -k.turn).xz; vec3 l = textureLod(tMap, mapUv(g), log2(1.0 + k.lift * 9.0) + log2(1.0 + t * 0.12)).rgb * w / (1.0 + k.lift * 1.6); lit += l; to -= e / max(length(e), 1e-3) * dot(l, vec3(0.33)); }
  to /= max(dot(lit, vec3(0.33)), 1e-4);
#else
  vec2 mq = mapUv(r); vec3 lit = texture(tMap, mq).rgb; vec2 to = -r / rl;
#endif
#ifdef OPEN
#ifndef FIELD
  { vec3 d = P - uO; lit += beam(P + vec3(0.0, 0.001, 0.0)) * 1.6 * max(uO.y, 0.1) / max(length(d), 0.1) * 2.0; }
#endif
#endif
#ifdef ROOM
  for (int i = 0; i < ROOM; i++) { if (uSa[i].w <= 0.0) continue; vec3 A = uSa[i].xyz, u = uSb[i].xyz - A; float s = clamp(dot(P - A, u) / dot(u, u), 0.0, 1.0), e = 0.0; for (float j = 0.0; j < 3.0; j++) { vec3 d = A + u * mix(s, (j + 0.5) / 3.0, 0.6) - P; float d2 = dot(d, d) + 0.02; e += max(d.y, 0.02) / (d2 * sqrt(d2)); }
    lit += uSc * uSa[i].w * uSw * length(u) * e * 0.7 * shade(P + vec3(0.0, 0.002, 0.0), A + u * s, 5.0); }
#endif
#ifdef CURT
  lit += cuLit(P + vec3(0.0, 0.002, 0.0), vec3(0.0, 1.0, 0.0)) * 1.2;
#endif
  float alb = uGr.y * mix(1.0, 0.45, uWet.x) * mix(1.0, 0.35, pool) * (0.55 + 0.9 * a.b); vec3 col = lit * alb * max(0.15, 1.0 + dot(-slope, to) * 2.2);
  // the back light on the ground
  vec3 bl = uBack.xyz - P; float bd = dot(bl, bl); vec3 L = bl / sqrt(bd); float sh = uBack.w > 0.0 ? shade(P + vec3(0.0, 0.002, 0.0), uBack.xyz, 7.0) : 0.0;
#ifdef FIELD
  if (sh > 0.0) { Hit k; float d = meet(P, L, 7, k); if (d > 0.0 && d * d < bd) sh = 0.0; }
#endif
  if (sh > 0.0) { vec3 Hh = normalize(L + V); float nh = max(dot(N, Hh), 0.0), al = max(rough + 0.09, 0.02), a2 = al * al, D = a2 / (PI * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0)); float F = 0.03 + 0.97 * pow(1.0 - max(dot(V, Hh), 0.0), 5.0);
    col += uBackC * uBack.w * sh / (bd + 0.3) * (alb * max(dot(N, L), 0.0) * 1.2 + min(D, 40.0) * F * 0.05 * uWet.x); }
#ifdef XRAY
  gX = 1.0; float xr = xrayed(vec2(0.0), 1.0);                  // from here on rays go through what is X-rayed: its image in the water is a picture of its own (tWire)
#endif
  // what it mirrors: rays spread round the mirrored one, each reading the faces as softly as its share of the spread
  float nv = max(dot(N, V), 0.0), F = 0.03 + 0.97 * pow(1.0 - nv, 5.0); F *= mix(0.12, 1.0, uWet.x) * mix(0.75, 1.0, pool);
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 2.0 * PI, n = float(uTaps), al = rough * 0.55; vec3 ref = vec3(0.0), under = vec3(0.0), cloth = vec3(0.0); float open = 0.0;
  // the underside is a thin sliver to those rays and would come out grainy, so while it lies level it is added up exactly: for a few sideways leans of the
  // ground, the share of forward leans (GGX slopes, summed in closed form) that turn the mirrored ray to each stretch of the face
  float level = uM[1].y > 0.0 ? smoothstep(0.985, 0.998, uM[1].y) : 0.0;
#ifdef FIELD
  level = 0.0;
#endif
  if (level > 0.0) {
    float hg = uO.y - H.y * uM[1].y, th = asin(clamp(V.y, 0.0, 1.0)), nf, ns; vec2 fw = normalize(rd.xz + 1e-6), sd = vec2(-fw.y, fw.x); nf = dot(N.xz, fw) / N.y; ns = dot(N.xz, sd) / N.y; vec3 o3 = (P - uO) * uM; float jt = turn / (2.0 * PI);
    for (float i = 0.0; i < 9.0; i++) {
      float c = ((i + jt) / 9.0) * 1.98 - 0.99, x = al * c / sqrt(1.0 - c * c), A = sqrt(al * al + x * x); vec2 u = normalize(fw * cos(th) + sd * 2.0 * sin(th) * (ns + x)); vec3 d3 = vec3(u.x, 0.0, u.y) * uM; vec2 dd = d3.xz + vec2(equal(d3.xz, vec2(0.0))) * 1e-6, t1 = (-H.xz - o3.xz) / dd, t2 = (H.xz - o3.xz) / dd; float a0 = max(max(min(t1.x, t2.x), min(t1.y, t2.y)), 0.0), a1 = min(max(t1.x, t2.x), max(t1.y, t2.y)); if (a1 <= a0) continue;
      float last = 0.0; for (float k = 0.0; k <= 4.0; k++) { float s = a0 + (a1 - a0) * k / 4.0, e = atan(hg, max(s, 1e-4)), z = -tan((e - th) * 0.5) - nf, G = (z * A / (A * A + z * z) + atan(z / A)) / PI;
        if (k > 0.0) { float mid = s - (a1 - a0) / 8.0; vec3 q3 = o3 + d3 * mid; float em = atan(hg, mid);
#ifdef XRAY
          if (dot(uXn, vec3(q3.x / H.x, -1.0, q3.z / H.z) * 0.5) + 0.5 >= xr)
#endif
          under += textureLod(tAtlas, vec3(vec2(q3.x, q3.z) / H.xz * 0.5 + 0.5, float(3 + LAY)), clamp(log2(max((a1 - a0) * 0.25, al * mid * 0.7) * uAtlas), 0.0, uTop)).rgb * abs(G - last) * (0.03 + 0.97 * pow(1.0 - sin(clamp((em + th) * 0.5, 0.0, 1.57)), 5.0)); } last = G; }
    } under *= level / 9.0;
  }
  for (int i = 0; i < uTaps; i++) {
    float u = (float(i) + 0.5) / n, s = al * sqrt(u / (1.05 - u)), g = float(i) * 2.399963 + turn; vec3 m = normalize(N + vec3(cos(g) * s, 0.0, sin(g) * s)), R = reflect(rd, m); R.y = abs(R.y) + 1e-4;
    Hit h; float d = meet(P, R, 9, h);
#ifdef ROOM
    if ((i & 1) == 0) ref += 2.0 * room(P, R, al * 2.6 / sqrt(n * 0.5), min(d < 0.0 ? 1e3 : d, open0));
#endif
#ifdef CURT
    cloth += cuSee(P, R, min(d < 0.0 ? 1e3 : d, open0), al * 1.3 / sqrt(n) + 0.001);
#endif
    if (d < 0.0 || d > open0) { open += 1.0; continue; }
#ifdef ROOM
    if (uMir.x > 0.0 && i % 3 == 0) ref += 3.0 * uMir.x * room(P + R * d, reflect(R, h.n), al * 2.6 / sqrt(n * 0.33) + uMir.y, 1e3);
#endif
    float cone = (al * d * 2.4 / sqrt(n) + (t + d) * uPx.y * 1.5) * uAtlas; ref += shine(h, clamp(log2(max(cone, 1.0)), 0.0, uTop)) * (h.f == 3 && h.in_.w < 0.5 ? 1.0 - level : 1.0);
  }
  ref /= n; open /= n;
#ifdef CURT
  ref += cloth / n * (uCuFarK.x > 1.0 ? min(exp(uHaze.x * min(t, uFar)), 40.0) : 1.0);        // on the horizon the air does not swallow it, so not its image in the far floor either
#endif
  // and the lit air above it
  vec3 R = reflect(rd, N); R.y = abs(R.y) + 1e-3; R = normalize(R); Hit h; float d = meet(P, R, 9, h);
  float te = min(d < 0.0 ? 14.0 : d, open0), w; vec3 hz = vec3(0.0); under *= smoothstep(-0.05, 0.05, open0 - (d < 0.0 || d > 1.0 ? max(rl - 0.7, 0.0) : d));
#ifdef ROOM
  hz += roomAir(P, R, te);
#endif
#ifdef FIELD
  hz += fieldAir(P, R, te, 4, 1);
#else
  for (float i = 0.0; i < 5.0; i++) { float s = toward(P, R, uO, 0.0, te, (i + 0.5) / 5.0, 0.35, w); hz += air(P + R * s) * w * 0.2; }
#endif
  if (uBack.w > 0.0) { float m = dot(uBack.xyz - P, R), D = max(length(P + R * m - uBack.xyz), 0.4); hz += uBackC * uBack.w * 0.08 * (atan((te - m) / D) + atan(m / D)) / D * 0.8; }
  ref += hz * uHaze.x;
#ifdef CURT
  ref += cuMist(P, R, d < 0.0 ? open0 : te) * (uCuFarK.x > 1.0 ? min(exp(uHaze.x * min(t, uFar)), 40.0) : 1.0);
#endif
  if (uWires > 0.0) { vec2 su = vUv + vec2(dot(slope, uCam[0].xz) * 0.2, dot(slope, normalize(uCam[2].xz + 1e-5)) * 0.45); vec4 l = vec4(0.0); float bw = rough * 0.05;
#ifdef XRAY
    for (float i = -4.0; i <= 4.0; i++) for (float j = -1.0; j <= 1.0; j++) l += texture(tWire, su + vec2(j * 0.3 * uLens.y / uLens.x, i) * bw) * exp(-i * i * 0.12 - j * j * 0.5) * 0.4533;        // drawn out along the view, as rough water does
#else
    for (float i = -2.0; i <= 2.0; i++) l += texture(tWire, su + vec2(0.0, i * bw));
#endif
#ifdef XRAY
    ref *= l.a * 0.2; under *= l.a * 0.2;                       // what the X-ray leaves of the light from behind
#endif
    ref += l.rgb * 0.2; }
#ifdef LAND
  { vec3 q = P + vec3(rd.x, -rd.y, rd.z) * open0 - uEye; float z = dot(q, uCam[2]); vec2 e = (vec2(dot(q, uCam[0]), dot(q, uCam[1])) / max(z, 0.02) / uLens.xy + uLens.zw) * 0.5 + 0.5 + bent, i2 = min(e, 1.0 - e);        // the land's own image, where the picture has it
    if (open0 < 40.0 && z > 0.02) ref += texture(tEarth, clamp(e, 0.002, 0.998)).rgb * exp(-uHaze.x * open0) * smoothstep(0.0, 0.04, min(i2.x, i2.y)); }
#endif
  col += ref * F + under * mix(0.12, 1.0, uWet.x) * mix(0.75, 1.0, pool);
#ifdef LAND
  col = mix(soil, col, shore);
#endif
  o = vec4(col * uTint / (1.0 + max(col.r, max(col.g, col.b))), min(t, uFar));
}`;

/* ---------------------------------------------------------------- the light on the broken ground */
const EARTH = HEAD + PLACE + AIR + Cube.PACK + '\n#ifdef CURT\n#define CU_DENS(p) (textureLod(tNoise, (p) * 0.3, 0.0).r * 2.0 - 0.5)\n' + CU_ASK.replace('#define CU_SHADE(p, q) 1.0', '#define CU_SHADE(p, q) shade(p, q, 5.0)') + '#endif\n' + `
in vec2 vUv; out vec4 o; uniform vec3 uEye; uniform mat3 uCam; uniform vec4 uLens; uniform float uOn[6];
uniform sampler2D tMap, tLand0, tLand1, tHorA, tHorB; uniform vec4 uMapAt, uGk, uSoil, uSkin;      // uGk: metres a unit, how far the land has gone by, only rocks, how much shadow; uSoil: wet mud, light on the ground, looks for the shine
vec4 HA; vec3 HB; float K, up;
float over(vec2 e) { return max(HA.x + dot(HA.yz, e) + HB.x * (e.x * e.x - e.y * e.y) + HB.y * 2.0 * e.x * e.y, 0.0); }        // how steeply the land rises toward e
float seen(vec3 to) { float l = max(length(to.xz), 1e-3), s = over(to.xz / l); return smoothstep(s - 0.05 - s * 0.15, s + 0.03 + s * 0.15, to.y / l + up / (l * K)); }        // whether a spot looks over it to a light there
void main() {
  o = vec4(0.0); vec4 a = texelFetch(tLand0, ivec2(gl_FragCoord.xy), 0), b = texelFetch(tLand1, ivec2(gl_FragCoord.xy), 0); K = uGk.x; float t = a.x / K; if (a.x > 390.0 || (uGk.z < 0.5 && b.w < -0.06) || exp(-uHaze.x * t) < 0.004) return;
  vec3 rd = normalize(uCam * vec3((vUv * 2.0 - 1.0 - uLens.zw) * uLens.xy, 1.0)), P = uEye + rd * t, V = -rd, n = openN(a.yz); vec2 pm = P.xz * K - vec2(0.0, uGk.y);
  float mud = clamp(uSoil.x, 0.0, 1.0), edge = uGk.z > 0.5 ? 0.0 : 1.0 - smoothstep(-0.02, 0.10, P.y * K), g = clamp(b.x * (0.35 + uSoil.x) + edge * 0.5, 0.0, 1.0), al = mix(0.62, 0.10, sqrt(g)); al = min(al + t * 0.02, 0.8); al *= al * 0.6 + 0.4;       // soaked where the water has been
  float hollow = clamp(b.y * 1.6, 0.12, 1.0), pale = (0.03 + 0.30 * a.w * a.w) * (1.0 - 0.55 * g * mud) * mix(1.0, 0.6, edge), f0 = b.z > 0.9 ? 0.25 : 0.045, nv = max(dot(n, V), 0.03);
  vec2 m = (pm + n.xz * 0.10 - uMapAt.xy) / uMapAt.zw; vec4 Q = texture(tHorB, m); float in1 = uGk.w * smoothstep(0.0, 0.06, min(min(m.x, m.y), min(1.0 - m.x, 1.0 - m.y))); HA = mix(vec4(0.0, 0.0, 0.0, 1.0), texture(tHorA, m), in1); HB = vec3(Q.xy * in1, Q.z); up = in1 > 0.0 ? max(P.y * K - Q.z, 0.0) : 100.0;
  vec3 dif = vec3(0.0), spec = vec3(0.0), r3 = P - uO; float rl = max(length(r3.xz), 1e-3); P += n * 0.004;
#ifdef FIELD
  nearCell(P);
#endif
#ifdef FIELD
  { vec2 q = P.xz, c0 = floor((q - uFg.xy) / uFd.x + 0.5); for (float y = -1.0; y <= 1.0; y++) for (float x = -1.0; x <= 1.0; x++) { vec2 c = c0 + vec2(x, y); if (max(abs(c.x), abs(c.y)) > uFd.y) continue; Cell k = cell(c); vec2 e = q - k.at; float w = k.lv * (1.0 - smoothstep(0.6, 1.0, max(abs(e.x), abs(e.y)) / uFd.x)); if (w <= 0.0) continue;
      vec2 z = about(vec3(e.x, 0.0, e.y), -k.turn).xz; vec3 l = textureLod(tMap, mapUv(z), log2(1.0 + k.lift * 9.0) + log2(1.0 + t * 0.12)).rgb * w / (1.0 + k.lift * 1.6), to = vec3(-e.x, max(uO.y - H.y, 0.05) + k.lift + 0.12, -e.y); float d = max(max(abs(e.x), abs(e.y)) - 0.5, 0.0); vec3 near = vec3(-e.x / max(length(e), 1e-3) * d, to.y, -e.y / max(length(e), 1e-3) * d);
      dif += l * max(dot(n, normalize(near + vec3(0.0, 0.1, 0.0))), 0.0) * 1.5 * mix(1.0, seen(near), smoothstep(0.0, 0.1, d)); } }
#else
  // each face is a flat lamp: the exact light of its pieces on a surface that may face any way, as far as they show over the land
  { float hh = dot(abs(vec3(uM[0].y, uM[1].y, uM[2].y)), H), low = uO.y - hh - P.y, far = max(rl - max(H.x, H.z), 0.0), le = max(far, 0.02); vec2 e = -r3.xz / rl; float s = over(e), y0 = max(s * le - up / K, -9.0), all = smoothstep(0.0, 0.06, far), sideV = mix(1.0, 1.0 - clamp((y0 - low) / (2.0 * hh), 0.0, 1.0), all), lowV = mix(1.0, smoothstep(s - 0.04 - s * 0.3, s + 0.04, max(low, 0.0) / le + up / (le * K)), all);
    for (int f = 0; f < 6; f++) { if (uOn[f] <= 0.0) continue; vec3 N = faceN(f), mid = uO + N * H[f / 2]; if (dot(P - mid, N) <= 0.0) continue; float vis = N.y < -0.5 ? lowV : sideV; if (vis <= 0.0) continue;
      float k = rl > 5.0 ? 1.0 : f == 3 && rl < 1.6 ? 4.0 : 2.0, lod = uTop - log2(k); for (float y = 0.0; y < k; y++) for (float x = 0.0; x < k; x++) { vec2 A = vec2(x, y) / k * 2.0 - 1.0, B = A + 2.0 / k; vec3 v[4]; v[0] = normalize(uO + uM * (facePos(f, A) * H) - P); v[1] = normalize(uO + uM * (facePos(f, vec2(B.x, A.y)) * H) - P); v[2] = normalize(uO + uM * (facePos(f, B) * H) - P); v[3] = normalize(uO + uM * (facePos(f, vec2(A.x, B.y)) * H) - P);
        vec3 F = vec3(0.0); for (int i = 0; i < 4; i++) { vec3 p = v[i], q = v[(i + 1) & 3], c = cross(p, q); float l = length(c); if (l > 1e-6) F += c * acos(clamp(dot(p, q), -0.99999, 0.99999)) / l; } F /= 2.0 * PI; if (dot(F, v[0] + v[2]) < 0.0) F = -F; float len = length(F);
        dif += max((len * len + dot(F, n)) / (len + 1.0), 0.0) * vis * textureLod(tAtlas, vec3((A + B) * 0.25 + 0.5, float(f + LAY)), lod).rgb; } } }
#ifdef OPEN
  { float d = max(length(r3), 0.1); dif += beam(P) * 3.2 * max(dot(n, -r3 / d), 0.0) * seen(-r3); }
#endif
#endif
#ifdef ROOM
  for (int i = 0; i < ROOM; i++) { if (uSa[i].w <= 0.0) continue; vec3 A = uSa[i].xyz, u = uSb[i].xyz - A; float s = clamp(dot(P - A, u) / dot(u, u), 0.0, 1.0), e = 0.0; for (float j = 0.0; j < 3.0; j++) { vec3 d = A + u * mix(s, (j + 0.5) / 3.0, 0.6) - P; float d2 = dot(d, d) + 0.02; e += max(dot(n, d), 0.0) / (d2 * sqrt(d2)) * seen(d); }
    if (e > 0.0) dif += uSc * uSa[i].w * uSw * length(u) * e * 0.7 * shade(P, A + u * s, 5.0); }
#endif
#ifdef CURT
  vec3 mid = uCuO + vec3(0.0, uCuS.y * 0.12, 0.0) - P; dif += cuLit(P, n) * 1.2 * seen(mid);
#endif
  // what glistens: a few looks round the mirrored one
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 2.0 * PI; vec3 T = normalize(cross(n, abs(n.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0))), Bt = cross(n, T);
#ifdef XRAY
  gX = 1.0;
#endif
  for (float i = 0.0; i < uSoil.z; i++) { float u = (i + 0.5) / uSoil.z, s = al * sqrt(u / (1.05 - u)), w = i * 2.399963 + jit; vec3 h = normalize(n + T * cos(w) * s + Bt * sin(w) * s), R = reflect(rd, h); float F = f0 + (1.0 - f0) * pow(1.0 - max(dot(h, V), 0.0), 5.0), nr = dot(n, R); if (nr <= 0.0) continue;
    Hit k; float d = meet(P, R, 7, k), v = smoothstep(0.0, 0.2, nr) * min(1.0, nr / (0.3 + nv) * 1.4); vec3 c = vec3(0.0); if (d > 0.0) c += shine(k, clamp(log2(max(al * d * 2.4 / sqrt(uSoil.z) * exp2(uTop), 1.0)), 0.0, uTop)) * seen(R * d);
#ifdef XRAY
    c += gThru * seen(R * max(d, 1.0)); gThru = vec3(0.0);
#endif
#ifdef ROOM
    c += room(P, R, al * 2.0 / sqrt(uSoil.z), d < 0.0 ? 1e3 : d) * smoothstep(-0.1, 0.15, R.y);
#endif
#ifdef CURT
    c += cuSee(P, R, d < 0.0 ? 1e3 : d, al * 1.6 / sqrt(uSoil.z)) * seen(R);
#endif
    c += air(P + R * 0.5) * uHaze.x; spec += c * F * v; }
  spec *= (0.15 + g) * 1.6 / uSoil.z;
#ifdef XRAY
  gX = 0.0;
#endif
  if (uBack.w > 0.0) { vec3 L = uBack.xyz - P; float bd = dot(L, L), sh = shade(P, uBack.xyz, 7.0) * seen(L); L /= sqrt(bd);
#ifdef FIELD
    if (sh > 0.0) { Hit k; float d = meet(P, L, 7, k); if (d > 0.0 && d * d < bd) sh = 0.0; }
#endif
    vec3 h = normalize(L + V); float nh = max(dot(n, h), 0.0), a2 = al * al + 0.006, D = a2 / (PI * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0)), F = f0 + (1.0 - f0) * pow(1.0 - max(dot(V, h), 0.0), 5.0), nl = max(dot(n, L), 0.0); vec3 c = uBackC * uBack.w * sh / (bd + 0.3); dif += c * nl * 1.2; spec += c * min(D, 40.0) * F * nl / (0.3 + nv) * 0.12 * (0.15 + g); }
  dif += air(P) * 0.5 * HA.w + uBackC * uBack.w * 0.012 * HA.w + vec3(0.82, 0.9, 1.0) * uSkin.z * 0.010 * HA.w * (0.5 + 0.5 * n.y);
  o = vec4(min((dif * pale * uSoil.y + spec * sqrt(uSoil.y)) * mix(1.0, hollow, 0.7), 60.0), 1.0);
}`;
/* takes the steps off slanting edges: the ground's shapes have them */
const EDGES = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D t; uniform vec2 uPx;
float lum(vec3 c) { return dot(c, vec3(0.3, 0.6, 0.1)); }
void main() { vec3 M = texture(t, vUv).rgb; float m = lum(M), a = lum(textureOffset(t, vUv, ivec2(-1, -1)).rgb), b = lum(textureOffset(t, vUv, ivec2(1, -1)).rgb), c = lum(textureOffset(t, vUv, ivec2(-1, 1)).rgb), d = lum(textureOffset(t, vUv, ivec2(1, 1)).rgb), lo = min(m, min(min(a, b), min(c, d))), hi = max(m, max(max(a, b), max(c, d))); vec3 r = M;
  if (hi - lo > max(0.02, hi * 0.1)) { vec2 g = vec2(c + d - a - b, a + c - b - d); g = clamp(g / (min(abs(g.x), abs(g.y)) + max((a + b + c + d) * 0.03, 0.008)), -8.0, 8.0) * uPx; vec3 A = 0.5 * (texture(t, vUv - g / 6.0).rgb + texture(t, vUv + g / 6.0).rgb), B = A * 0.5 + 0.25 * (texture(t, vUv - g * 0.5).rgb + texture(t, vUv + g * 0.5).rgb); float y = lum(B); r = y < lo || y > hi ? A : B; }
  o = vec4(r, 1.0); }`;

/* ---------------------------------------------------------------- the cube itself */
const CUBE_VS = HEAD + PLACE + `
layout(location = 0) in vec3 aSide; layout(location = 1) in vec3 aDir; layout(location = 2) in vec2 aCell; uniform mat4 uVP; uniform float uFlip;
centroid out vec3 vP, vN, vW; flat out vec3 vK, vC; flat out vec2 vAt;      // bright, turned, which pictures; which piece; where it stands
#ifdef XRAY
flat out float vX;
#endif
void main() { vN = aDir; vK = vec3(1.0, 0.0, 0.0); vC = vec3(0.0); vAt = uO.xz; vec3 p;
#ifdef OPEN
  ivec3 n = ivec3(uN); int i = gl_InstanceID % (n.x * n.y * n.z); vC = vec3(float(i % n.x), float((i / n.x) % n.y), float(i / (n.x * n.y))); vec3 hf = 0.5 / uN, cc = (vC + 0.5) / uN - 0.5; float r = min(uR, small3(hf * uBox) * 0.4) * smoothstep(0.0, 0.03, big3(uPitch * uN / uBox) - 1.0);
  vP = cc + aSide * (hf - r / uBox) + aDir * r / uBox; p = (vP - cc) * uBox + (vC + 0.5 - uN * 0.5) * uPitch + nudge(vC);
#else
  float r = min(uR, min(uBox.x, min(uBox.y, uBox.z)) * 0.45); p = aSide * (0.5 * uBox - r) + aDir * r; vP = p / uBox;
#endif
  vW = uO + uM * p;
#ifdef FIELD
  Cell k = cell(aCell); vK = vec3(k.lv, k.turn, k.lay); vAt = k.at; vW = vec3(k.at.x, uO.y + k.lift, k.at.y) + about(uM * p, k.turn);
#endif
#ifdef XRAY
  vX = xrayed(vec2(0.0), 1.0);
#ifdef FIELD
  vX = xrayed(aCell - uFg.zw, k.lv);
#endif
#endif
  gl_Position = uVP * vec4(vW.x, vW.y * uFlip, vW.z, 1.0); }`;
const CUBE = HEAD + EMIT + PLACE.replace(/vec3 facePos[^\n]*\nvec2 faceUv[^\n]*\n/, '') + AIR + '\n#ifdef CURT\n#define CU_DENS(p) (textureLod(tNoise, (p) * 0.3, 0.0).r * 2.0 - 0.5)\n' + CU_ASK.replace('#define CU_SHADE(p, q) 1.0', '#define CU_SHADE(p, q) 1.0') + '#endif\n' + `
centroid in vec3 vP, vN, vW; flat in vec3 vK, vC; flat in vec2 vAt; out vec4 o; uniform vec4 uMir; uniform vec3 uEye; uniform sampler2D tMap, tGround; uniform vec4 uSkin;     // texture, roughness, soft light, how black
uniform vec3 uFillP, uTint; uniform float uFlip, uGrFine, uAlb, uTime;
#ifdef XRAY
flat in float vX;
#endif
#ifdef LAND
` + Cube.LAND + `
uniform vec4 uGk, uSoil;
#endif
float ggx(vec3 N, vec3 V, vec3 L, float r) { vec3 h = normalize(V + L); float a = r * r, a2 = a * a, nh = max(dot(N, h), 0.0), d = nh * nh * (a2 - 1.0) + 1.0; float F = 0.04 + 0.96 * pow(1.0 - max(dot(V, h), 0.0), 5.0); return a2 / (PI * d * d) * F * max(dot(N, L), 0.0) * 0.6; }
void main() {
#ifdef XRAY
  if (vX > 0.0 && dot(uXn, vP) + 0.5 < vX) discard;            // the X-ray layer shows this part
  if (!gl_FrontFacing) { o = vec4(vec3(0.0015), length(vec3(uEye.x, uEye.y * uFlip, uEye.z) - vW)); return; }
#endif
  vec3 n = normalize(vN), an = abs(n); float px = length(fwidth(vP * uBox)) * 1.6; vec3 e = vec3(0.0);
  int f = an.x > an.y && an.x > an.z ? (n.x > 0.0 ? 0 : 1) : an.y > an.z ? (n.y > 0.0 ? 2 : 3) : (n.z > 0.0 ? 4 : 5);
  vec2 uv = faceUv(f, vP * 2.0), g = uv * faceSize(f) * 1.3 * uGrFine; float flat_ = smoothstep(0.93, 0.99, max(an.x, max(an.y, an.z)));
  vec2 b = (texture(tGround, g).xy + texture(tGround, g * 2.7 + 0.4).xy - 1.0) * uSkin.x * 0.35 * (1.0 - uMir.x * 0.97);
  if (uMir.x * uMir.z > 0.0) { vec2 w = uv * faceSize(f) * 1.7 + float(f) * 3.1; b += (vec2(textureLod(tNoise, vec3(w * 0.13, uTime * 0.02), 0.0).r, textureLod(tNoise, vec3(w * 0.13 + 0.5, uTime * 0.02), 0.0).r) - 0.5) * uMir.x * uMir.z * 0.35; }
  vec3 ua = facePos(f, vec2(1.0, 0.0)) - facePos(f, vec2(0.0)), va = facePos(f, vec2(0.0, 1.0)) - facePos(f, vec2(0.0));
  gSeed = uLit.w + vK.z / 6.0 * 131.0; gT = uPlay.y + vK.z / 6.0 * 1.37; e = emit(f, clamp(uv, -1.0, 1.0), px) * flat_ * vK.x;
#ifdef OPEN
  { int x = f / 2; if (f % 2 == 0 ? vC[x] < uN[x] - 1.5 : vC[x] > 0.5) e = core(vP) * mix(0.35, 1.0, flat_) * vK.x; }
#endif
  vec3 N = normalize(uM * normalize(n + (ua * b.x + va * b.y)));
#ifdef FIELD
  N = about(N, vK.y);
#endif
  vec3 V = normalize(uEye - vW), col = vec3(0.0); float r = uSkin.y;
  // a large soft lamp up in the dark, the back light round the edges, and what the lit floor gives back
  vec3 L = uFillP - vW + vec3(vAt.x - uO.x, 0.0, vAt.y - uO.z); float d2 = dot(L, L); L /= sqrt(d2); col += vec3(0.82, 0.9, 1.0) * uSkin.z * (ggx(N, V, L, max(r, 0.42)) * 1.4 + 0.012 * max(dot(N, L), 0.0)) * 9.0 / d2;
  if (uBack.w > 0.0) { vec3 B = uBack.xyz - vW; float bd = dot(B, B); B /= sqrt(bd); col += uBackC * uBack.w * (ggx(N, V, B, r) + 0.01 * max(dot(N, B), 0.0)) / (bd + 0.2); }
  vec3 R = reflect(-V, N); float F = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0) * (1.0 - r * 0.6);
  // a mirror: the tubes, the lit air, the lamp behind, the other cubes, and the wet floor with the tubes in it once more
  F = mix(F, 0.9, uMir.x); float soft = mix(r * r * 0.9, uMir.y, uMir.x); vec3 Q = vW + N * 0.004; float te = R.y < 0.0 ? vW.y / max(-R.y, 0.02) : 14.0; F *= mix(0.2, 1.0, flat_);
#ifdef FIELD
#ifdef XRAY
  gX = 1.0;
#endif
  { Hit h; float d = meet(vW + N * 0.02, R, 8, h); if (d > 0.0) { vec2 k = smoothstep(vec2(0.0), vec2(clamp(soft * d * 3.0, 0.001, 0.9)), 1.0 - abs(h.uv)); col += shine(h, clamp(log2(max((soft * d * 3.0 + d * px) * exp2(uTop), 1.0)), 0.0, uTop)) * F * k.x * k.y; te = min(te, d); } }
#ifdef XRAY
  col += gThru * F;
#endif
#endif
#ifdef ROOM
  col += room(Q, R, soft, te) * F; if (R.y < 0.0) { vec3 w = vW + R * te; col += room(w, vec3(R.x, -R.y, R.z), soft + 0.12, 1e3) * F * (0.06 + 0.9 * pow(1.0 + R.y, 5.0)); }
#endif
#ifdef CURT
  col += cuSee(Q, R, te < 14.0 ? te : 1e3, soft * 0.9 + px * 0.15 + 0.0006) * F + cuLit(vW, N) * 0.02;
  if (R.y < 0.0) { vec3 w = vW + R * te; col += cuSee(w, vec3(R.x, -R.y, R.z), 1e3, soft + 0.1) * F * (0.06 + 0.9 * pow(1.0 + R.y, 5.0)); }
#endif
  if (uMir.x > 0.0) { vec3 hz = vec3(0.0); float w;
#ifdef FIELD
    hz += fieldAir(Q, R, te, 4, 1);
#else
    for (float i = 0.0; i < 4.0; i++) { float s = toward(Q, R, uO, 0.0, te, (i + 0.5) / 4.0, 0.5, w); hz += air(Q + R * s) * w * 0.25; }
#endif
#ifdef ROOM
    hz += roomAir(Q, R, te);
#endif
    if (uBack.w > 0.0) { float m = dot(uBack.xyz - Q, R), D = max(length(Q + R * m - uBack.xyz), 0.4); hz += uBackC * uBack.w * 0.08 * (atan((te - m) / D) + atan(m / D)) / D; }
    col += hz * uHaze.x * F * uMir.x; }
#ifdef LAND
  if (R.y < 0.0 && uGk.z < 0.5) { float dn = max(-R.y, 0.02), s = vW.y / dn; vec4 z; vec3 h, w = vW; vec2 q; float lod = clamp(4.0 + log2(1.0 + s * 4.0) + soft * 6.0 - uMir.x * 2.0, 1.0, 9.0); for (int i = 0; i < 4; i++) { w = vW + R * s; h = land(w.xz * uGk.x - vec2(0.0, uGk.y), lod, z); s = mix(s, max((vW.y - max(h.x, 0.0) / uGk.x) / dn, 0.0), 0.7); }        // the ground it stands over
    q = w.xz - vAt; vec2 to = -q / max(length(q), 1e-3); q = mapUv(q); if (h.x > 0.0) col += textureLod(tMap, q, 1.0 + r * 3.0).rgb * (0.03 + 0.3 * z.x * z.x) * uSoil.y * F * 2.0 * vK.x * max(0.1, 1.0 - dot(h.yz, to) * 1.6) * clamp(z.y * 1.6, 0.2, 1.0) * exp(-uHaze.x * s); }
  else
#endif
  if (R.y < 0.0) { vec2 q = vW.xz + R.xz * (vW.y / max(-R.y, 0.05)) - vAt; q = mapUv(q); col += textureLod(tMap, q, 1.0 + r * 3.0).rgb * uAlb * F * 2.0 * vK.x; }
#ifdef XRAY
  if (vX > 0.0) e += uXc * uXa.x * exp(-(dot(uXn, vP) + 0.5 - vX) * 60.0) * 1.6;            // the line where it comes on, seen on the solid part too
#endif
  col += air(vW + uM * n * 0.03) * (0.03 + F * 0.6) * 0.5; col *= uSkin.w; col = col * uTint + e;
  o = vec4(col / (1.0 + max(col.r, max(col.g, col.b))), length(vec3(uEye.x, uEye.y * uFlip, uEye.z) - vW));
}`;

/* ---------------------------------------------------------------- the cube as an X-ray sees it: a layer of its own, laid over the finished room
   Nothing is drawn of the body where the X-ray is (vX, from one side to the other); instead every ray is measured through the hollow box: how far it runs through walls, edges and what is inside.
   All of it exact, from lengths of rays in boxes, so there is no grain. Colour adds up, alpha is what is left of the light from behind. uOnly: just how far away it is, for the lens and the slow shutter */
const XRAY_VS = HEAD + PLACE + `
layout(location = 0) in vec3 aSide; layout(location = 2) in vec2 aCell; uniform mat4 uVP; uniform float uFlip; uniform vec3 uFrom;
out vec3 vL; out vec3 vW; flat out vec3 vO, vC, vHf; flat out vec4 vK;      // place in the box, in the room; the eye seen from the box, which piece, half its size; bright, pictures, how much is X-ray, fades at the rim
void main() { vC = vec3(0.0); vHf = uBox * 0.5; vec3 c = vec3(0.0), at = uO; vK = vec4(1.0, 0.0, xrayed(vec2(0.0), 1.0), 1.0); float turn = 0.0;
#ifdef OPEN
  ivec3 n = ivec3(uN); int i = gl_InstanceID % (n.x * n.y * n.z); vC = vec3(float(i % n.x), float((i / n.x) % n.y), float(i / (n.x * n.y))); vHf = 0.5 * uBox / uN; c = (vC + 0.5 - uN * 0.5) * uPitch + nudge(vC);
#endif
#ifdef FIELD
  Cell k = cell(aCell); turn = k.turn; at = vec3(k.at.x, uO.y + k.lift, k.at.y); vec2 e = abs(k.at) / uFd.x; vK = vec4(k.lv, k.lay, xrayed(aCell - uFg.zw, k.lv), uFd.y > 0.5 ? 1.0 - smoothstep(uFd.y, uFd.y + 0.5, max(e.x, e.y)) : 1.0);
  vO = about(uFrom - at, -turn) * uM - c; vL = aSide * vHf; vW = at + about(uM * (vL + c), turn);
#else
  vO = (uFrom - at) * uM - c; vL = aSide * vHf; vW = at + uM * (vL + c);
#endif
  gl_Position = uVP * vec4(vW.x, vW.y * uFlip, vW.z, 1.0); if (vK.z <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`;
const XRAY = HEAD + PLACE + `
in vec3 vL; in vec3 vW; flat in vec3 vO, vC, vHf; flat in vec4 vK; out vec4 o; uniform sampler2D tScene; uniform sampler3D tNoise;
uniform vec3 uFrom; uniform vec4 uXb, uXd; uniform float uPix, uK, uThin, uMirrored, uOnly;      // uXb: what is inside, how many, each turned by, turning; uXd: darkens behind
vec3 O, D, I; float lo, hi;
float span(vec3 h) { vec3 a = -I * O, k = abs(I) * h; return max(min(small3(a + k), hi) - max(big3(a - k), lo), 0.0); }
float edges(vec3 h, float w) { vec3 n = max(h - w, 0.0); return max(span(h) - span(vec3(n.xy, h.z)) - span(vec3(n.x, h.y, n.z)) - span(vec3(h.x, n.yz)) + 2.0 * span(n), 0.0); }       // within reach of two sides at once
float plates(float a, float b, float len, float w) { vec2 y = vec2(a, b), F = floor(y) * w + clamp(fract(y) - 0.5 + w * 0.5, 0.0, w); float d = abs(b - a); return d < 1e-3 ? len * step(abs(fract(a) - 0.5), w * 0.5) : len * abs(F.y - F.x) / d; }
vec3 face(float t) {          // the light a side gives off where the ray goes through it
  vec3 p = O + D * t, a = abs(p) / vHf; int x = a.x > a.y && a.x > a.z ? 0 : a.y > a.z ? 1 : 2, f = x * 2 + (p[x] > 0.0 ? 0 : 1);
#ifdef OPEN
  if (f % 2 == 0 ? vC[x] < uN[x] - 1.5 : vC[x] > 0.5) return core(p / uBox + (vC + 0.5) / uN - 0.5) * 0.05;
  p += (vC + 0.5 - uN * 0.5) * uBox / uN;
#endif
  vec2 uv = faceUv(f, p / (uBox * 0.5)); float fw = t * uPix / max(abs(D[x]), 0.1) * exp2(uTop) / max(vHf.x, max(vHf.y, vHf.z));
  return textureLod(tAtlas, vec3(uv * 0.5 + 0.5, float(f + LAY) + vK.y), clamp(log2(max(fw, 1.0)), 0.0, uTop)).rgb * vK.x; }
void main() {
  O = vO; D = vL - vO; float far = length(D); D /= far; D += vec3(lessThan(abs(D), vec3(1e-6))) * 1e-6; I = 1.0 / D; lo = 0.0; hi = 1e4; float ry = (vW.y - uFrom.y) / far;
  if (uMirrored > 0.5) { if (ry <= 0.0) discard; lo = -uFrom.y / ry; float s = texelFetch(tScene, ivec2(gl_FragCoord.xy), 0).a; if (s > 0.01) hi = s + 0.01; }
  else { ivec2 q = ivec2(gl_FragCoord.xy); float s = texelFetch(tScene, q, 0).a; if (uThin > 0.0) for (int i = 0; i < 4; i++) { float b = texelFetch(tScene, clamp(q + (i < 2 ? ivec2(i * 14 - 7, 0) : ivec2(0, i * 14 - 35)), ivec2(0), textureSize(tScene, 0) - 1), 0).a; if (b < 0.01) { s = 0.0; break; } s = max(s, b); } if (s > 0.01) hi = s + 0.01; }       // up to what stands before it; a frame's thin line doesn't count
  // only the part the X-ray has reached
  vec3 cm = vec3(0.0);
#ifdef OPEN
  cm = (vC + 0.5) / uN - 0.5;
#endif
  if (vK.z < 1.0) { float a = dot(uXn, O / uBox + cm) + 0.5, b = dot(uXn, D / uBox); b += abs(b) < 1e-6 ? 1e-6 : 0.0; float t = (vK.z - a) / b; if (b > 0.0) hi = min(hi, t); else lo = max(lo, t); }
  vec3 a0 = -I * O, k0 = abs(I) * vHf; float t0 = big3(a0 - k0), t1 = small3(a0 + k0), from = max(t0, lo), to = min(t1, hi), whole = to - from; if (whole <= 0.0) discard;
  if (uOnly > 0.5) { o = vec4(0.0, 0.0, 0.0, max(from, 0.02)); return; }
  float m = small3(vHf), px = max(from, 0.05) * uPix, w0 = uXa.y * m, w = min(max(w0, px * 0.7), m), e0 = 0.022 * m + w0 * 0.25, ew = min(max(e0, px * 0.8), m);
  float body = whole * 0.035 + (whole - span(max(vHf - w, 0.0))) * min(w0 / w, 1.0) * 1.6, edge = edges(vHf, ew) * min(e0 / ew, 1.0) * 14.0, n = uXb.y;
  if (uXb.x > 0.5 && uXb.x < 1.5) {                              // walls inside, crossing
    vec3 g = max(floor(n * vHf / m + 0.5), 1.0), ya = ((O + D * from) / vHf * 0.5 + 0.5) * g + 0.5, yb = ((O + D * to) / vHf * 0.5 + 0.5) * g + 0.5, r0 = w0 * 0.6 * g / vHf * 0.5, r = min(max(vec3(w0 * 0.6), px * 0.7) * g / vHf * 0.5, 0.9), z = min(r0 / r, vec3(1.0));
    body += (plates(ya.x, yb.x, whole, r.x) * z.x + plates(ya.y, yb.y, whole, r.y) * z.y + plates(ya.z, yb.z, whole, r.z) * z.z) * 0.8;
  } else if (uXb.x > 1.5) {                                      // boxes in the box, each turned further; or something solid
    bool solid = uXb.x > 2.5; float most = solid ? 1.0 : n; vec3 o1 = O, d1 = D, i1 = I;
    for (float i = 1.0; i <= 5.0; i++) { if (i > most) break; float an = uXb.z * i + uXb.w * i, c = cos(an), s = sin(an); vec3 h = vHf * (solid ? 0.5 : 1.0 - i / (most + 1.0)); h.xz /= abs(c) + abs(s); O = vec3(c * o1.x + s * o1.z, o1.y, c * o1.z - s * o1.x); D = vec3(c * d1.x + s * d1.z, d1.y, c * d1.z - s * d1.x); D += vec3(lessThan(abs(D), vec3(1e-6))) * 1e-6; I = 1.0 / D;
      float v = min(w, small3(h)); if (solid) body += span(h) * 0.8; else body += (span(h) - span(max(h - v, 0.0))) * min(w0 / w, 1.0) * 1.6; edge += edges(h, min(ew, small3(h))) * min(e0 / ew, 1.0) * 9.0; }
    O = o1; D = d1; I = i1;
  }
  float grain = 0.9 + 0.2 * textureLod(tNoise, (O + D * (from + whole * 0.5)) * 0.9 / m, 0.0).r, dens = (body * grain * 1.5 + edge * uXa.z) / (2.0 * m), L = 1.0 - exp(-dens * 1.5);
  vec3 c = mix(uXc, vec3(dot(uXc, vec3(0.34))) + 0.5, L * L * 0.75) * (L + L * L) * uXa.x;
  if (uXa.w > 0.0) { if (t0 >= lo && t0 <= hi) c += face(t0) * uXa.w; if (t1 <= hi && t1 >= lo) c += face(t1) * uXa.w * 0.8; }
  if (vK.z < 1.0) { float s = dot(uXn, (O + D * to) / uBox + cm) + 0.5, z = dot(uXn, (O + D * from) / uBox + cm) + 0.5; c += uXc * uXa.x * (exp(-abs(vK.z - s) * 60.0) + exp(-abs(vK.z - z) * 60.0)) * 1.2; }        // the line where it comes on
  o = vec4(c * exp(-uK * from) * vK.w, mix(1.0, exp(-dens * uXd.x * 3.0), vK.w)); }`;

/* ---------------------------------------------------------------- thin frames round the cube, their corners, dust */
const FRAMED = `
#ifdef FIELD
layout(location = 2) in vec2 aCell; float gLv; vec3 placed(vec3 p) { Cell k = cell(aCell); gLv = k.lv; return vec3(k.at.x, uFO.y + k.lift, k.at.y) + about(uFM * (p * uFS), k.turn); }       // each cube of a field has its own, lit as it is
#else
float gLv = 1.0; vec3 placed(vec3 p) { return uFO + uFM * (p * uFS); }
#endif
`;
const WIRE_VS = HEAD + HASH + PLACE + `
uniform mat3 uFM; uniform vec3 uFO, uFS; uniform float uFlip, uW, uI; uniform mat4 uVP; uniform vec2 uRes; out vec2 vT; out vec3 vW; flat out float vK; out float vL;` + FRAMED + `
void main() { int id = gl_InstanceID % 12, ax = id / 4; vec3 aA = vec3(0.0), aB; aA[(ax + 1) % 3] = float((id >> 1) & 1) * 2.0 - 1.0; aA[(ax + 2) % 3] = float(id & 1) * 2.0 - 1.0; aB = aA; aA[ax] = -1.0; aB[ax] = 1.0; int v = gl_VertexID; vec2 q = vec2(float(v == 1 || v == 3 || v == 4), float(v == 2 || v == 4 || v == 5) * 2.0 - 1.0); if (v == 3) q = vec2(1.0, -1.0);
  vec3 A = placed(aA), B = placed(aB); vec4 a = uVP * vec4(A.x, A.y * uFlip, A.z, 1.0), b = uVP * vec4(B.x, B.y * uFlip, B.z, 1.0); float N = 0.05;
  if (a.w < N && b.w < N) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } if (a.w < N) { float k = (N - a.w) / (b.w - a.w); a = mix(a, b, k); A = mix(A, B, k); } if (b.w < N) { float k = (N - b.w) / (a.w - b.w); b = mix(b, a, k); B = mix(B, A, k); }
  vec2 d = normalize((b.xy / b.w - a.xy / a.w) * uRes + 1e-5), n = vec2(-d.y, d.x); vec4 p = mix(a, b, q.x); p.xy += n * q.y * (uW + 1.0) / uRes * p.w; gl_Position = p; vT = q; vW = mix(A, B, q.x); vK = h3(float(id), uI, 3.0); vL = gLv;
#ifdef FIELD
  vL *= pow(min(1.0, 7.0 / max(p.w, 0.1)), 1.5);
#endif
}`;
const WIRE = HEAD + `in vec2 vT; in vec3 vW; flat in float vK; in float vL; out vec4 o; uniform vec3 uC; uniform float uW, uT, uGl; void main() { if (vW.y < 0.0) discard; float e = clamp((1.0 - abs(vT.y)) * (uW + 1.0), 0.0, 1.0) * min(uW, 1.0);
  float x = fract(vT.x * (vK > 0.5 ? 1.0 : -1.0) - uT * (0.12 + vK * 0.2) + vK * 7.0), run = exp(-x * 26.0) + smoothstep(0.985, 1.0, x), end = exp(-min(vT.x, 1.0 - vT.x) * 42.0); vec3 c = uC * vL * e * (0.10 + uGl * run * 2.4 + end * 0.5); o = vec4(c / (1.0 + max(c.r, max(c.g, c.b))), 1.0 / gl_FragCoord.w); }`;
const DOT_VS = HEAD + HASH + PLACE + `uniform mat3 uFM; uniform vec3 uFO, uFS; uniform float uFlip, uSz; uniform mat4 uVP; out float vK;` + FRAMED + `void main() { int i = gl_VertexID; vec3 p = placed(vec3(float(i & 1), float((i >> 1) & 1), float((i >> 2) & 1)) * 2.0 - 1.0); vK = step(0.0, p.y) * gLv; gl_Position = uVP * vec4(p.x, p.y * uFlip, p.z, 1.0); gl_PointSize = uSz;
#ifdef FIELD
  { float s = uSz * min(1.0, 4.0 / max(gl_Position.w, 0.1)), z = max(s, 2.5); gl_PointSize = z; vK *= s * s / (z * z) * pow(min(1.0, 6.0 / max(gl_Position.w, 0.1)), 2.0); }
#endif
}`;
const DOT = HEAD + `in float vK; out vec4 o; uniform vec3 uC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; vec3 c = uC * vK * 2.4 * exp(-d * d * 5.0) * smoothstep(1.0, 0.7, d); if (d > 0.7) discard; o = vec4(c / (1.0 + max(c.r, max(c.g, c.b))), 1.0 / gl_FragCoord.w); }`;
const DUST_VS = HEAD + HASH + PLACE + AIR + `uniform mat4 uVP; uniform vec3 uEye; uniform float uTime, uSz; uniform vec2 uDustAt; out vec3 vC; void main() { float i = float(gl_VertexID); vec3 a = vec3(h3(i, 1.0, 0.0), h3(i, 2.0, 0.0), h3(i, 3.0, 0.0)), v = vec3(h3(i, 4.0, 0.0), h3(i, 5.0, 0.0), h3(i, 6.0, 0.0)) - 0.5;
#ifdef FIELD
  vec3 B = vec3(9.0, 3.0, 9.0), p = fract(a + v * uTime * vec3(0.012, 0.02, 0.012) + vec3(0.0, 0.0, uGone / B.z) - vec3(uDustAt.x, 0.0, uDustAt.y) / B); p = (p - vec3(0.5, 0.0, 0.5)) * B; vec2 rim = abs(p.xz) / B.xz; p.xz += uDustAt;       // it hangs in the field and comes by with it, around where you look
#else
  vec3 p = fract(a + v * uTime * vec3(0.012, 0.02, 0.012)); p = (p - vec3(0.5, 0.0, 0.5)) * vec3(5.0, 2.4, 5.0); p.xz += uO.xz;
#endif
  p += 0.05 * sin(uTime * 0.4 + a * 40.0); p.y = abs(p.y);
  float big = 0.5 + 1.8 * pow(h3(i, 7.0, 0.0), 6.0); vec3 l = air(p);
#ifdef FIELD
  nearCell(p); l *= 1.0 - smoothstep(0.38, 0.5, max(rim.x, rim.y));
#endif
  if (uBack.w > 0.0) { vec3 d = p - uBack.xyz; l += uBackC * uBack.w * 0.02 / (dot(d, d) + 0.3) * shade(p, uBack.xyz, 9.0); }
  
#ifdef ROOM
  for (int j = 0; j < ROOM; j++) { vec3 u = uSb[j].xyz - uSa[j].xyz, r = p - uSa[j].xyz; r -= u * clamp(dot(r, u) / max(dot(u, u), 1e-4), 0.0, 1.0); l += uSc * uSa[j].w * uSw * 0.2 / (length(r) + 0.05); }
#endif
  gl_Position = uVP * vec4(p, 1.0); float s = uSz * big / max(gl_Position.w, 0.1), z = max(s, 1.5); gl_PointSize = min(z, 14.0); vC = l * 3.0 * min(1.0, s * s / (z * z)) * smoothstep(0.1, 0.5, gl_Position.w) * (0.5 + 0.5 * sin(uTime * (0.6 + a.x) + i)); }`;
const DUST = HEAD + `in vec3 vC; out vec4 o; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; vec3 c = vC * exp(-d * d * 3.0) * smoothstep(1.0, 0.6, d); o = vec4(c / (1.0 + max(c.r, max(c.g, c.b))), 0.0); }`;

const TUBE_VS = HEAD + `
uniform vec4 uSa[ROOM], uSb[ROOM]; uniform float uSw; uniform vec3 uEye; uniform mat4 uVP; uniform vec2 uRes; out vec2 vT; flat out float vL, vS;
void main() { int v = gl_VertexID; vec2 q = vec2(float(v == 1 || v == 3 || v == 4), float(v == 2 || v == 4 || v == 5) * 2.0 - 1.0); if (v == 3) q = vec2(1.0, -1.0); vec3 A = uSa[gl_InstanceID].xyz, B = uSb[gl_InstanceID].xyz, d = normalize(B - A), P = mix(A, B, q.x), side = normalize(cross(d, P - uEye) + 1e-6);
  float px = 2.0 * length(P - uEye) / (uRes.y * length(vec3(uVP[0][1], uVP[1][1], uVP[2][1]))), w = max(uSw, px * 0.5) + px; P += side * q.y * w + d * (q.x * 2.0 - 1.0) * uSw; gl_Position = uVP * vec4(P, 1.0); vT = vec2(q.x, q.y); vL = uSa[gl_InstanceID].w * min(1.0, uSw / (px * 0.5)); vS = w / px; if (uSa[gl_InstanceID].w <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`;
const TUBE = HEAD + `in vec2 vT; flat in float vL, vS; out vec4 o; uniform vec3 uSc; void main() { vec3 c = uSc * vL * clamp((1.0 - abs(vT.y)) * vS, 0.0, 1.0); o = vec4(c / (1.0 + max(c.r, max(c.g, c.b))), 1.0 / gl_FragCoord.w); }`;

/* ---------------------------------------------------------------- putting it together */
const JOIN = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D tScene, tHaze, tOld, tXray; uniform vec2 uHr; uniform float uK, uKeep, uXon;
#ifdef CURT
uniform sampler2D tCurt;
#endif
void main() { vec4 s = texture(tScene, vUv); s.rgb = max(s.rgb, 0.0); s.rgb /= max(1.0 - max(s.r, max(s.g, s.b)), 0.004); vec3 h = vec3(0.0); float w = 0.0, a = s.a < 0.01 ? 60.0 : s.a;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec4 v = texture(tHaze, vUv + vec2(x, y) * uHr); float k = 1.0 / (0.02 + abs(v.a - a) / max(a, 0.1)) * (x == 0 && y == 0 ? 2.0 : 1.0); h += v.rgb * k; w += k; }
  vec3 c = s.rgb * exp(-uK * s.a) + h / w;
#ifdef CURT
  c += texture(tCurt, vUv).rgb;
#endif
  if (uXon > 0.0) { vec4 x = texture(tXray, vUv); c = c * clamp(x.a, 0.0, 1.0) + x.rgb / (1.0 + max(x.r, max(x.g, x.b)) * 0.12); } if (uKeep > 0.0) c = max(c, texture(tOld, vUv).rgb * uKeep - 0.0004); o = vec4(c, 1.0); }`;
/* ---------------------------------------------------------------- depth of field: at half size, each spot gathers what is blurred far enough to reach it */
const COC = `uniform vec4 uDof; float coc(float d) { d = d < 0.01 ? 60.0 : d; return clamp(uDof.x * (1.0 / uDof.y - 1.0 / d), -uDof.z, uDof.z); }`;   // strength in pixels, focus, largest; below 0 = nearer than the focus
const SOFTEN = HEAD + COC + `in vec2 vUv; out vec4 o; uniform sampler2D t, tScene; uniform vec2 uPx;
void main() { vec3 c = vec3(0.0); float w = 0.0, k = 0.0; for (int i = 0; i < 4; i++) { vec2 q = vUv + (vec2(i & 1, i >> 1) - 0.5) * uPx; float b = coc(texture(tScene, q).a); vec3 s = min(texture(t, q).rgb, 60.0); c += s; w += 1.0; if (i == 0 || b < k) k = b; } o = vec4(c / w, k); }`;
const BOKEH = HEAD + COC + `in vec2 vUv; out vec4 o; uniform sampler2D t; uniform vec2 uPx;
void main() { vec4 m = texture(t, vUv); vec3 c = m.rgb; float w = 1.0, turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853, R = uDof.z, part = R / 9.0;
  for (float i = 0.5; i < 80.0; i++) { float r = sqrt(i / 80.0) * R, a = i * 2.399963 + turn; vec4 s = texture(t, vUv + vec2(cos(a), sin(a)) * r * uPx * 0.5); float b = abs(s.a); if (s.a > m.a) b = min(b, abs(m.a) * 2.0); float k = smoothstep(r - part, r + part, b); c += s.rgb * k; w += k; }
  o = vec4(c / w, abs(m.a)); }`;
const FOCUS = HEAD + COC + `in vec2 vUv; out vec4 o; uniform sampler2D t, tScene, tBase; uniform vec2 uPx;
void main() { vec4 b = vec4(0.0); float w = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { float k = x == 0 && y == 0 ? 2.0 : 1.0; b += texture(t, vUv + vec2(x, y) * uPx) * k; w += k; } b /= w; float k = abs(coc(texture(tScene, vUv).a)); o = vec4(mix(texture(tBase, vUv).rgb, b.rgb, smoothstep(0.6, 2.4, max(k, b.a * 0.7))), 1.0); }`;
const DOWN = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D t; uniform vec2 uPx; uniform float uFirst; void main() { vec3 a = texture(t, vUv).rgb * 4.0; float w = 4.0; for (int i = 0; i < 4; i++) { vec2 d = vec2(i & 1, i >> 1) * 2.0 - 1.0; a += texture(t, vUv + d * uPx).rgb * 1.0; w += 1.0; } a /= w; if (uFirst > 0.5) a = min(a, 60.0); o = vec4(a, 1.0); }`;
const UP = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D t, tBase; uniform vec2 uPx; uniform float uMixUp; void main() { vec3 a = texture(t, vUv).rgb * 4.0; a += (texture(t, vUv + vec2(uPx.x, 0.0)).rgb + texture(t, vUv - vec2(uPx.x, 0.0)).rgb + texture(t, vUv + vec2(0.0, uPx.y)).rgb + texture(t, vUv - vec2(0.0, uPx.y)).rgb) * 2.0;
  for (int i = 0; i < 4; i++) a += texture(t, vUv + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * uPx).rgb; o = vec4(mix(texture(tBase, vUv).rgb, a / 16.0, uMixUp), 1.0); }`;
const LAST = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D t, tGlow; uniform vec4 uF; uniform vec3 uBg; void main() { vec3 c = texture(t, vUv).rgb, g = texture(tGlow, vUv).rgb; c = mix(c, g, uF.x * 0.55) + g * uF.x * 0.35 + uBg;
  vec2 q = vUv * 2.0 - 1.0; c *= mix(1.0, exp(-dot(q, q) * 0.7), uF.w); c *= uF.y; float m = max(c.r, max(c.g, c.b)); c = mix(c, vec3(dot(c, vec3(0.25, 0.6, 0.15))), smoothstep(1.0, 14.0, m) * 0.8);
  c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14); c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); c = mix(c, c * c * (3.0 - 2.0 * c), uF.z);
  float d = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); o = vec4(c + (d - 0.5) / 255.0, 1.0); }`;
return { QUAD, ATLAS, LIGHTMAP, VOLUME, HAZE, FLOOR, EARTH, EDGES, CUBE_VS, CUBE, XRAY_VS, XRAY, WIRE_VS, WIRE, DOT_VS, DOT, DUST_VS, DUST, TUBE_VS, TUBE, JOIN, SOFTEN, BOKEH, FOCUS, DOWN, UP, LAST };
})();
// a shader with some of OPEN, FIELD, ROOM, LAND switched on: { FIELD: rows of haze, ROOM: number of tubes }
Cube.variant = (src, on) => src.replace('#define PI', Object.keys(on).map(k => '#define ' + k + ' ' + on[k] + '\n').join('') + '#define PI');
