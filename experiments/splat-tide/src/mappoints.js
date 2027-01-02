/* Splat Tide: any part of the modern map made of points, beside the other parts drawn as lines and glass (mapview.js). Every point is found in the shader from its number alone, on the very thing
   that would otherwise be drawn: a street, a pane, a tube. So points and glass fit on each other exactly, both hang in the mirror, and both take the same colours, music and scan.

   The pieces lie in a texture, square by square (CHUNK), each with the sum of the lengths up to it: a point picks its piece by a place along that sum, so points lie equally dense everywhere.
   The nearer a square, the more of its points are asked for; a point that is not needed yet where it lies (`rate`) is left out, so that they come one by one and never all at once. */
'use strict';
(() => {
  const CHUNK = 3, TEX = 1020;      // squares a side in each square of the map; texels a row (a multiple of 3 and 4, so that no piece is torn)
  const head = (per, more) => `
precision highp sampler2D;
uniform sampler2D uItems; uniform vec4 uChunk, uPtA, uPtB;      // uChunk: first piece, how many, their sum, a number of its own. uPtA: points a unit one unit away, size in pixels, size in units, how far they stray. uPtB: brightness, -, houses: 0 with the towers, 1 left out, 2 only they
out vec3 vCol;
vec4 item(int i, int k){ int n = i * ${per} + k; return texelFetch(uItems, ivec2(n % ${TEX}, n / ${TEX}), 0); }
vec4 spread(int id){ uint s = uint(uChunk.w * 4e9), n = uint(id) + 1u; uvec4 u = uvec4(n, n * 3u + 7u, n * 5u + 11u, n * 7u + 13u) * 747796405u + s; u = ((u >> ((u >> 28u) + 4u)) ^ u) * 277803737u; u = (u >> 22u) ^ u; u.x = n * 2654435769u + s; return vec4(u >> 8u) / 16777216.0; }      // (evenly along the pieces, and by chance in every other way, or the one would show a pattern against the other)
int pick(float at, out float t){ int lo = int(uChunk.x), a = lo, n = int(uChunk.y), hi = lo + n - 1; for (int k = 0; k < 20 && lo < hi; k++) { int m = (lo + hi) >> 1; if (${more(0)} > at) hi = m; else lo = m + 1; } float from = 0.0; if (lo > a) { int m = lo - 1; from = ${more(0)}; } int m = lo; float to = ${more(0)}; t = clamp((at - from) / max(to - from, 1e-6), 0.0, 1.0); return lo; }
vec3 stray(vec3 p, vec4 r){ if (uPtA.w <= 0.0) return p; vec3 q = vec3(mh(r.x * 71.0 + 0.3), mh(r.y * 53.0 + 0.7), mh(r.z * 37.0 + 1.1)) - 0.5; return p + uPtA.w * (q * 1.6 + 0.5 * sin(uTime * (0.3 + 0.5 * q.zxy) + q * 40.0)); }
bool needed(vec3 p, int id){ return float(id) < uPtA.x / max(distance(p, uCam), 4.0) * uChunk.z; }
// place, colour; ground: pushed a little nearer, so that the slope it lies on does not swallow it
void put(vec3 p, vec3 c, float big, bool ground){
  p = pointerPush(p); gl_Position = uProj * (uView * vec4(p, 1.0)); float d = gl_Position.w; if (d < 0.2) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; } if (ground && uHill.w > 0.5) gl_Position.z = nearer(d, d);
  float s = max(uPtA.y * uPx, uPtA.z * uFocal / d) * big, b = 2.0 * cocPx(d), S = min(s + b, 0.05 * uViewport.y); gl_PointSize = max(S, 1.5) + 1.0; vCol = max(c, 0.0) * uPtB.x * min(1.0, s * s / (S * S) * (1.0 + 0.5 * b / S));
}
vec3 rich(vec3 c){ float l = dot(c, vec3(0.3, 0.59, 0.11)); return max(mix(vec3(l), c, 1.45), 0.0); }      // (many small lights on top of each other come out paler than one pane)
const vec4 OFF = vec4(0.0, 0.0, 2.0, 1.0);
`;
  const FS = `
in vec3 vCol; out vec4 o;
void main(){ float r = length(gl_PointCoord - 0.5) * 2.0, a = 1.0 - smoothstep(0.55, 1.0, r); if (a <= 0.0) discard; o = vec4(min(vCol, 1.0) * a * (0.75 + 0.25 * (1.0 - r)), 0.0); }`;

  // streets, rings, routes, small print, edges of towers, and the schematic: the pieces of map.segs
  const LINES = head(4, () => 'item(m, 3).z') + `
uniform vec4 uSk, uWide[9], uStreet; uniform float uLight[9]; uniform vec3 uCols[9], uRunC;
void main(){
  gl_Position = OFF; gl_PointSize = 1.0; vCol = vec3(0.0); vec4 r = spread(gl_VertexID); float t; int i = pick(r.x * uChunk.z, t); vec4 A = item(i, 0), B = item(i, 1), C = item(i, 2), D = item(i, 3); int k = int(C.x + 0.5); if (uWide[k].z < 0.0) return;
  float rise = C.w < 0.0 ? 1.0 : up(C.w), s = mix(A.w, B.w, t), lift = mix(D.x, D.y, t) * uHill.x, light = uLight[k] * C.y * (C.w < 0.0 ? 1.0 : smoothstep(0.02, 0.3, rise)); if (uUp.z > 0.5) rise = -rise;
  vec3 a = A.xyz + vec3(uAt.x, 0.0, uAt.y), b = B.xyz + vec3(uAt.x, 0.0, uAt.y), p = mix(a, b, t); p.y = p.y * rise + lift; if (!needed(p, gl_VertexID)) return; if (mh(C.z * 17.0 + 4.7) > uWide[k].z) light = 0.0; float id = C.z, d = distance(p, uCam);
  vec2 w = b.xz - a.xz; float l = length(w); if (l > 0.001 && k < 3) p.xz += vec2(-w.y, w.x) / l * (r.y - 0.5) * uWide[k].y * 1.3;
  if (uSk.w > 0.5) { float q = id - 1.0, T = uSk.y + (uSk.z > 0.5 ? floor(mh(q * 7.0) * 4.0) * 0.25 : mh(q * 7.0)), n = floor(T); if (mh(q * 3.0 + n * 0.37) > uSk.x) return; T -= n; float g = smoothstep(0.0, 1.0, T / 0.22) * 1.02; light *= step(s, g) * (1.0 - smoothstep(0.5, 0.98, T)) * (1.0 + 2.5 * exp(-abs(g - s) * 26.0) * (1.0 - smoothstep(0.2, 0.26, T))); } else if (uSk.x > 0.0 && mh(id * 3.0) > uSk.x) return;
  if (k < 3) light *= mix(uStreet.x, 1.0, smoothstep(6.0, 60.0, d)) * mix(1.0, uStreet.y, smoothstep(40.0, 170.0, d)); float see = seen(p), run = 0.0;
  if (uRun.x > 0.0 && id < 1.5 && k < 6 && k != 3 && k != 4 && mh(id + 9.4) < uRun.x) { float gap = 60.0 + 90.0 * mh(id + 0.7), way = mh(id + 3.1) > 0.5 ? 1.0 : -1.0, x = fract((s * way - uRun.y * (7.0 + 13.0 * mh(id + 1.9))) / gap + mh(id * 5.0)) * gap; run = exp(-(gap - x) / (uRun.z * 6.0)) + exp(-x / 0.6); }
  light *= see; if (light < 0.003 && run * see < 0.01) return; vec3 c = lightScene(p, vec3(0.0, 1.0, 0.0), 0.3, wave(vec3(p.x, p.y - lift, p.z), uCols[k], d) * light) + uRunC * run * see * (k == 0 || k == 5 ? 1.6 : 1.0);
  put(stray(p, r), c * (0.55 + 0.9 * r.z * r.z), (k == 0 ? 1.25 : 1.0) * (1.0 + 0.8 * min(run, 1.0)), C.w < 0.0);
}`;
  // glass boxes: the edge of the roof, the upright edges, and the floors between them
  const BOXES = head(3, () => 'item(m, 2).w') + `
uniform vec4 uGlass, uGlassB; uniform float uFlat; uniform vec3 uGlassC, uHouseC;
void main(){
  gl_Position = OFF; gl_PointSize = 1.0; vCol = vec3(0.0); vec4 r = spread(gl_VertexID); float t; int i = pick(r.x * uChunk.z, t); vec4 A = item(i, 0), B = item(i, 1), D = item(i, 2); float foot = D.z * uHill.x, rise = up(D.x), h = B.z * rise, low = step(0.5, D.y), w = A.w, e = B.x; if (uPtB.z > 0.5 && (uPtB.z > 1.5) != (low > 0.5)) return;
  float q = r.y, v, on; vec2 at; float way = r.z * 2.0 - 1.0; int side = int(r.w * 4.0); float roof = mix(0.24, 0.8, low); vec2 flat_ = fract(t * 97.0) < w / (w + e) ? vec2(way * w, side < 2 ? e : -e) : vec2(side < 2 ? w : -w, way * e);
  if (q < roof) { at = flat_; v = h; on = 1.15; } else if (q < roof + 0.5 * (1.0 - roof)) { at = vec2((side & 1) == 0 ? w : -w, side < 2 ? e : -e); v = h * r.z; on = 0.75 * uGlass.w + 0.25; } else { at = flat_; v = h * fract(q * 61.0); float n = floor(v / 0.9) * 0.9; v = mix(v, n, step(0.35, fract(q * 977.0))); float band = mh(floor((way + 1.0) * 6.0) * 1.37 + D.x * 13.0); on = 0.5 * mix(1.0, 0.2 + 1.6 * band * band, uGlass.y); }
  float C = cos(B.y), S = sin(B.y); vec3 p = vec3(A.x + uAt.x + C * at.x - S * at.y, foot + (A.y * rise + v) * (uUp.z > 0.5 ? -1.0 : 1.0), A.z + uAt.y + S * at.x + C * at.y); if (!needed(p, gl_VertexID)) return;
  float light = max(uGlass.x, 0.35 * uGlass.w) * mix(uFlat, 1.0, smoothstep(0.0, 0.25, rise)) * seen(p) * on * (0.3 + 0.9 * B.w) * (0.55 + 0.6 * v / max(h, 0.1)) + uGlassB.x * 0.4 * exp(-v / 2.0) * seen(p); if (light < 0.004) return;
  vec3 c = uMcA.w > 0.5 ? rich(hueOf(hueAt(vec3(A.x, 0.0, A.z), D.x, 0.9 * fract(r.w * 37.0)))) : low > 0.5 ? uHouseC : uGlassC; c = mix(c, vec3(1.0), 0.3 * r.w * r.w); vec3 P = vec3(p.x, p.y - foot, p.z); c = lightScene(p, vec3(0.0, 1.0, 0.0), 0.3, wave(P, c, distance(p, uCam)) * light) * (1.0 + scanAt(P)); put(stray(p, r), c, 1.0, false);
}`;
  // glass tubes: strings of light down their sides, the ring at the top, a thin skin between, and light that rises from them
  const TUBES = head(3, () => 'item(m, 2).x') + `
uniform vec4 uTube, uMusic; uniform float uTubeW;
void main(){
  gl_Position = OFF; gl_PointSize = 1.0; vCol = vec3(0.0); vec4 r = spread(gl_VertexID); float t; int i = pick(r.x * uChunk.z, t); vec4 A = item(i, 0), B = item(i, 1); float foot = B.y * uHill.x, rise = up(B.x), R = A.z * uTubeW, no = B.z; vec3 b = vec3(A.x + uAt.x, foot, A.y + uAt.y);
  float f = hueAt(b, no, 0.4), lev = mix(mix(uMusic.x, uMusic.y, clamp(f * 2.0, 0.0, 1.0)), uMusic.z, clamp(f * 2.0 - 1.0, 0.0, 1.0)), h = A.w * rise * max(0.12, 1.0 + uMusic.w * (lev * (0.5 + 1.3 * mh(no * 3.1)) - 0.45)), q = r.y, a = r.z * 6.28318, y = fract(t + mh(r.w * 83.0 + no)) * h, on, big = 1.0, white = 0.25; bool air = false;
  vec3 eye = uCam; if (uUp.z > 0.5) eye.y = 2.0 * foot - eye.y; vec2 to = normalize(eye.xz - b.xz);
  if (q < 0.5) { float n = 7.0, s = floor(r.z * n); a = (s + mh(no * 3.3)) / n * 6.28318; on = 0.5 + 0.7 * mh(s + no * 9.0); white = 0.45 * mh(s * 3.0 + no) * mh(s + no * 5.0); } else if (q < 0.54) { y = h; on = 0.7; white = 0.2; } else if (q < 0.84 || uTube.y <= 0.0) on = 0.45;
  else { air = true; float l = uTube.z * (8.0 + 26.0 * mh(no * 7.7) * mh(no * 7.7)) * (0.35 + h / 40.0), k = fract(mh(r.w * 91.0 + no) + uTime * (0.05 + 0.12 * mh(r.w * 17.0))); y = h + l * k; on = uTube.y * exp(-2.2 * k) * (1.0 - k) * smoothstep(0.0, 0.05, k) * 1.1; R *= 1.0 + 0.5 * k; big = 0.85; }
  vec2 n = vec2(cos(a), sin(a)); float face = dot(n, to); vec3 p = b + vec3(n.x * R, 0.0, n.y * R); p.y = foot + (uUp.z > 0.5 ? -y : y); if (!needed(p, gl_VertexID)) return; if (!air) on *= mix(1.5, 0.7, abs(face)) * (face < 0.0 ? 0.45 : 1.0);
  float v = clamp(y / max(h, 0.01), 0.0, 1.0), light = uTube.x * B.w * smoothstep(0.02, 0.2, rise) * seen(b) * on * (0.6 + 0.5 * v + 0.5 * exp(-y / (3.0 + 0.16 * h))); if (light < 0.004 || h < 0.05) return;
  vec3 c = mix(rich(hueOf(clamp(f + 0.3 * (v - 0.4) + 0.1 * (r.w - 0.5), 0.0, 1.0))), vec3(1.0), white * r.w), P = vec3(p.x, p.y - foot, p.z); c = lightScene(p, vec3(0.0, 1.0, 0.0), 0.3, wave(P, c, distance(p, uCam)) * light * 1.25) * (1.0 + scanAt(P)); put(stray(p, r), c * (0.35 + 1.1 * pow(fract(r.w * 53.0), 2.0)), big, false);
}`;

  /* the pieces of a kind, packed for the shaders. of(i): where piece i lies (x, z) and how many points it wants for its size; from: its numbers; per: texels a piece; at: where the sum goes among its numbers */
  function pack(gl, map, data, step, per, at, of, cols, zed) {
    const n = data.length / step, N = map.cells * CHUNK, C = map.size / N, mod = v => ((v % N) + N) % N, bins = Array.from({length: N * N}, () => []), W = new Float32Array(n); for (let i = 0; i < n; i++) { const [x, z, w] = of(data, i * step); if (!(w > 0)) continue; W[i] = w; bins[mod(Math.floor(x / C)) + N * mod(Math.floor(-z / C))].push(i); }
    // (what lies over the edge of the map is brought back into it)
    const S = map.size, home = (o, i) => { const [x, z] = of(data, i * step), a = Math.floor(x / S) * S, b = Math.floor(-z / S) * S; for (const c of cols) { out[o + c] -= a; out[o + c + zed] += b; } };
    const H = Math.max(1, Math.ceil(n * per / TEX)), out = new Float32Array(TEX * H * 4), chunks = []; let q = 0;
    bins.forEach((ids, k) => { const from = q; let sum = 0; for (const i of ids) { const o = q * per * 4; for (let j = 0; j < step; j++) out[o + j] = data[i * step + j]; home(o, i); sum += W[i]; out[o + at] = sum; q++; } if (ids.length) chunks.push({i: k % N, j: Math.floor(k / N), from, n: ids.length, sum, seed: (k * 0.61803398875) % 1}); });
    const tex = gl.createTexture(), vao = gl.createVertexArray(); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, TEX, H, 0, gl.RGBA, gl.FLOAT, out); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.bindTexture(gl.TEXTURE_2D, null);
    const grid = new Map(chunks.map(c => [c.i + N * c.j, c])); return {tex, vao, grid, N, C};
  }
  const LINE_W = [1.7, 1.15, 0.7, 0.25, 0.5, 1, 1.6, 0.6, 0.8], middle = (d, o) => [(d[o] + d[o + 4]) / 2, (d[o + 2] + d[o + 6]) / 2];
  const KINDS = {
    lines: m => [m.segs, 14, 4, 14, (d, o) => [...middle(d, o), Math.hypot(d[o + 4] - d[o], d[o + 5] - d[o + 1], d[o + 6] - d[o + 2]) * LINE_W[d[o + 8]]], [0, 4], 2],
    sketch: m => [SplatTide.MAPGLASS.sketchOf(m).data, 14, 4, 14, (d, o) => [...middle(d, o), Math.max(0.3, Math.hypot(d[o + 4] - d[o], d[o + 5] - d[o + 1], d[o + 6] - d[o + 2])) * 0.8], [0, 4], 2],
    boxes: m => [m.boxes, 11, 3, 11, (d, o) => [d[o], d[o + 2], d[o + 9] > 0.5 ? (d[o + 3] + d[o + 4]) * 2.2 : (d[o + 3] + d[o + 4]) * (2 + d[o + 6] * 0.9)], [0], 2],
    tubes: m => [SplatTide.MAPGLASS.tubesOf(m).data, 8, 3, 8, (d, o) => [d[o], d[o + 1], (1 + d[o + 3]) * (0.8 + 2.2 * Math.min(d[o + 2], 1.6))], [0], 1],
  };
  /* draws the points of one kind. put(chunk's repeat) has set everything else. v: {c, look f, wide (tangent to the corner of the picture), ends (how far to look), rate, high} */
  function draw(gl, U, d, v) {
    const {N, C} = d, {c, f, wide, ends} = v, mod = k => ((k % N) + N) % N, R = 0.71 * C + 8, high = v.high, size = N * C; gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, d.tex); gl.uniform1i(U.uItems, 5); gl.bindVertexArray(d.vao); let total = 0;
    for (let j = Math.floor((-c.z - ends) / C); j <= Math.floor((-c.z + ends) / C); j++) for (let i = Math.floor((c.x - ends) / C); i <= Math.floor((c.x + ends) / C); i++) {
      const q = d.grid.get(mod(i) + N * mod(j)); if (!q) continue; const x = (i + 0.5) * C - c.x, z = -(j + 0.5) * C - c.z, flat = Math.hypot(x, z); if (flat - R > ends) continue; const y = high / 2 - c.y, r = Math.hypot(R, high / 2), along = x * f[0] + y * f[1] + z * f[2], side = Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along)); if (along < -r || side > Math.max(0, along) * wide + r * Math.hypot(1, wide)) continue;
      const near = Math.max(4, Math.hypot(Math.max(0, flat - R), Math.max(0, c.y - high))), n = Math.min(400000, Math.ceil(v.rate / near * q.sum)); gl.uniform4f(U.uChunk, q.from, q.n, q.sum, q.seed); gl.uniform2f(U.uAt, Math.floor(i / N) * size, -Math.floor(j / N) * size); gl.drawArrays(gl.POINTS, 0, n); total += n;
    }
    gl.bindTexture(gl.TEXTURE_2D, null); return total;
  }
  globalThis.SplatTide = Object.assign(globalThis.SplatTide || {}, {MAPPTS: {LINES, BOXES, TUBES, FS, NAMES: ['uItems', 'uChunk', 'uPtA', 'uPtB'], draw, make: (gl, map, kind) => pack(gl, map, ...KINDS[kind](map))}});
})();
