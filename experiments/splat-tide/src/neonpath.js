/* Splat Tide: a way marked out with neon over open land (Light > Neon path; so far only the dunes are such land). A small cousin of the Neon Field experiment: tubes that stand on both
   sides of the way, lie along it, or make gates to walk through. They are worked out for every frame from where the camera is, row by row (row k stands where the way crosses z = -k x spacing),
   so the path never ends, nothing is built, and a moment repeats.

   neonPathView(gl, tools) gives: rows() puts the rows round the camera into a small picture (three numbers' worth a tube); light() hands that to the scene's shaders, where every splat and
   point looks up the tubes of the five rows nearest to it (GLSL, pathLight); over() draws the tubes and their glow in the air over the picture, hidden by the land. */
'use strict';
(() => {
  const K = 96, M = 3;                                   // rows kept (half ahead, half behind), tubes to a row at most
  // uPathA: spacing, the first row kept, tubes to a row (0: no path), how far a tube lights the ground; uPathB: gain
  const GLSL = `uniform highp sampler2D uPathTex; uniform vec4 uPathA; uniform float uPathB;
vec3 pathLight(vec3 p, vec3 n, float flatness){
  float at = -p.z / uPathA.x - uPathA.y, mid = floor(at + 0.5); vec3 sum = vec3(0.0); if (mid < 0.0 || mid > ${K - 1}.0) return sum;
  if (abs(texelFetch(uPathTex, ivec2(int(mid) * ${M}, 0), 0).x - p.x) > 7.0 * uPathA.w + 34.0) return sum;
  for (int j = -2; j <= 2; j++) { int k = int(mid) + j; if (k < 0 || k > ${K - 1}) continue;
    for (int m = 0; m < ${M}; m++) { if (float(m) >= uPathA.z) break; ivec2 q = ivec2(k * ${M} + m, 0); vec4 a = texelFetch(uPathTex, q, 0); if (a.w <= 0.0) continue;
      vec4 b = texelFetch(uPathTex, q + ivec2(0, 1), 0), c = texelFetch(uPathTex, q + ivec2(0, 2), 0); vec3 v = a.xyz - p, L = v + b.xyz * clamp(-dot(v, b.xyz), 0.0, b.w);
      float d = length(L), att = 1.0 / (1.0 + d * d / (uPathA.w * uPathA.w)), by = abs(-(p.z + L.z) / uPathA.x - uPathA.y - at);
      sum += c.rgb * a.w * att * att * (1.0 - smoothstep(1.0, 1.95, by)) * mix(0.5, max(dot(n, (L + vec3(0.0, 0.1, 0.0)) / max(d, 0.1)), 0.0) * 1.3, flatness); } }
  return sum * uPathB;
}`;

  const HEAD = `#version 300 es
precision highp float; precision highp int;
`, ASK = `uniform highp sampler2D uPathTex; uniform mat4 uView, uProj; uniform vec3 uEye;
flat out vec4 vA, vB, vC;
void tube(){ ivec2 q = ivec2(gl_InstanceID, 0); vA = texelFetch(uPathTex, q, 0); vB = texelFetch(uPathTex, q + ivec2(0, 1), 0); vC = texelFetch(uPathTex, q + ivec2(0, 2), 0); }
`, LOOK = `uniform highp sampler2D uDepth; uniform vec3 uEye, uF, uR, uU; uniform vec2 uRes, uNF;
flat in vec4 vA, vB, vC; out vec4 o;
float away(vec2 uv){ float z = textureLod(uDepth, uv, 0.0).r; return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (z * 2.0 - 1.0) * (uNF.y - uNF.x)); }
`;
  // the tube itself: a strip along it, turned to the eye, as wide as its light reaches on the glass
  const TUBE_VS = HEAD + ASK + `uniform vec4 uLook, uBlur;      // how thick, a pixel at one metre, haze; out of focus: aperture, focus, focal length and most, in pixels
out float vW, vDim;
void main(){
  tube(); vec3 a = (uView * vec4(vA.xyz, 1.0)).xyz, b = (uView * vec4(vA.xyz + vB.xyz * vB.w, 1.0)).xyz; float near = -0.15; gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vW = 1.0; vDim = 0.0;
  if (vA.w <= 0.0 || a.z > near && b.z > near) return;
  if (a.z > near) a = mix(a, b, (near - a.z) / (b.z - a.z)); else if (b.z > near) b = mix(b, a, (near - b.z) / (a.z - b.z));
  float d = max(length(0.5 * (a + b)), 0.3), px = uLook.y * d, soft = min(uBlur.x * uBlur.z * abs(1.0 / d - 1.0 / uBlur.y), uBlur.w) * px, w = sqrt(uLook.x * uLook.x + 0.6 * px * px + soft * soft);
  vW = w; vDim = uLook.x / w;
  vec2 k = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)); vec3 ax = normalize(b - a + 1e-6), at = mix(a - ax * w * 6.0 * min(1.0, -a.z / (w * 12.0)), b + ax * w * 6.0 * min(1.0, -b.z / (w * 12.0)), k.y), s = normalize(cross(ax, at) + 1e-6);
  gl_Position = uProj * vec4(at + s * (k.x * 2.0 - 1.0) * w * 6.0, 1.0); gl_Position.z = 0.0;
}`, TUBE_FS = HEAD + LOOK + `uniform vec4 uLook; in float vW, vDim;
void main(){
  vec2 uv = gl_FragCoord.xy / uRes, q = uv * 2.0 - 1.0; vec3 D = uF + uR * q.x + uU * q.y; float len = length(D); vec3 d = D / len, a = vA.xyz - uEye, e = vB.xyz * vB.w;
  float ed = dot(e, d), k = max(vB.w * vB.w - ed * ed, 1e-4), s = clamp((dot(a, d) * ed - dot(a, e)) / k, 0.0, 1.0); vec3 n = a + e * s; float t = dot(n, d); if (t <= 0.0) discard;
  float x = length(n - d * t) / vW, z = t / len, seen = smoothstep(-0.12, 0.05, away(uv) - z + 0.02 * z), far = exp(-t * uLook.z), on = min(vA.w, 2.5) * far * seen;
  float core = (1.0 - smoothstep(0.75, 1.35, x)) * min(1.0, vDim * 1.3), skirt = exp(-x * 0.95) * vDim * (1.0 - smoothstep(4.0, 6.0, x)); vec3 pale = mix(vC.rgb, vec3(1.0), 0.75 * smoothstep(0.15, 1.5, vA.w));
  o = vec4(pale * core * min(on * 1.2, 1.0) + vC.rgb * skirt * on * 0.42, core * min(on, 1.0));
}`;
  // its light in the air: along each line of sight, as far as what stands there
  const GLOW_VS = HEAD + ASK + `uniform float uWide; flat out float vR;
void main(){
  tube(); vR = 0.5 * vB.w + uWide; gl_Position = vec4(0.0, 0.0, 2.0, 1.0); if (vA.w <= 0.0) return;
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0; vec3 c = vA.xyz + 0.5 * vB.xyz * vB.w, w = c - uEye; float d = length(w); if (d < vR * 1.03) { gl_Position = vec4(q, 0.0, 1.0); return; }
  vec3 f = w / d; if ((uView * vec4(c, 1.0)).z > vR) return; vec3 r = normalize(cross(f, abs(f.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), u = cross(r, f);
  gl_Position = uProj * (uView * vec4(c + (r * q.x + u * q.y) * vR * d / sqrt(d * d - vR * vR), 1.0)); gl_Position.z = 0.0;
}`, GLOW_FS = HEAD + LOOK + `flat in float vR;
void main(){
  vec2 uv = gl_FragCoord.xy / uRes, q = uv * 2.0 - 1.0; vec3 d = uF + uR * q.x + uU * q.y; float len = length(d), far = away(uv) * len; d /= len;
  vec3 a = vA.xyz - uEye, e = vB.xyz * vB.w, c = a + 0.5 * e; float b = dot(c, d), h = vR * vR - dot(c, c) + b * b; if (h <= 0.0) discard; h = sqrt(h); float t0 = max(0.0, b - h), t1 = min(far, b + h); if (t1 <= t0) discard;
  float ed = dot(e, d), k = max(vB.w * vB.w - ed * ed, 1e-3), s = clamp((dot(a, d) * ed - dot(a, e)) / k, 0.0, 1.0); vec3 n = a + e * s; const float r2 = 0.03; float at = dot(n, d), D = sqrt(max(dot(n, n) - at * at, 0.0) + r2), a0 = atan((t0 - at) / D), a1 = atan((t1 - at) / D), sum = 0.0;
  for (int i = 0; i < 5; i++) { float t = at + D * tan(mix(a0, a1, (float(i) + 0.5) / 5.0)); vec3 p = d * t, w = p - a; float along = dot(w, vB.xyz), g = sqrt(max(dot(w, w) - along * along, 0.0) + r2), m = length(p - c), win = max(0.0, 1.0 - m * m / (vR * vR));
    sum += (atan((vB.w - along) / g) + atan(along / g)) / g * win * win * exp(-0.006 * t) * t / (t + 3.0) * (D * D + (t - at) * (t - at)) / D; }
  o = vec4(vC.rgb * vA.w * sum * (a1 - a0) / 5.0, 1.0);
}`;
  const NAMES = ['uPathTex', 'uDepth', 'uEye', 'uF', 'uR', 'uU', 'uRes', 'uNF', 'uLook', 'uBlur', 'uWide'];
  const hash = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }, ease = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

  // how brightly row k burns. ahead: how many metres on it is (below 0: behind you)
  function burning(P, S, k, ahead) {
    const T = S.npT || 0, h = hash(k, 5);
    if (P.nppat === 'run') { const x = T * 0.5 - k / 12, f = x - Math.floor(x); return 0.22 + 1.35 * Math.exp(-4.5 * f) * ease(0, 0.03, f) + 1.35 * ease(0.95, 1, f) * 0.5; }
    if (P.nppat === 'near') { const d = ahead > 0 ? ahead / P.npnear : -ahead / (P.npnear * 0.6), lit = ease(1.08, 0.86, d + 0.12 * (h - 0.5)); return lit * (lit < 0.98 && hash(k, 100 + Math.floor(T * 16)) < 0.45 ? 0.15 : 1); }      // (it stutters as it comes on)
    if (P.nppat === 'flick') { const bad = h < 0.4, slow = hash(k, 200 + Math.floor(T * 1.3)); return bad && slow < 0.6 ? (hash(k, 300 + Math.floor(T * 17)) < 0.5 ? 0.06 : 0.75) : 1; }
    return 1;
  }

  function neonPathView(gl, {makePass, bind, eyeTo}) {
    const data = new Float32Array(K * M * 3 * 4), known = new Map(); let tex = null, tubes = null, glow = null, vao = null, knownAs = '', on = false, info = null;
    const tubeProg = () => tubes = tubes || makePass(TUBE_VS, TUBE_FS, NAMES), glowProg = () => glow = glow || makePass(GLOW_VS, GLOW_FS, NAMES);
    // where the tubes of row k are: [x, y, z, ax, ay, az, length] each
    function place(P, lp, land, k) {
      let r = known.get(k); if (r) return r; const g = P.npgap, SL = SplatTide, line = P.npath === 'line', one = line && P.npwide < 0.5, lone = one ? 1 : 2;
      const spot = z => { let s = lp.start - z; for (let i = 0; i < 6; i++) { const e = lp.place(s)[1] - z; s += e / Math.max(0.3, Math.cos(lp.facing(s))); } const p = lp.place(s), f = lp.facing(s); return [-1, 1].slice(0, lone).map(w => { const o = one ? 0 : w * P.npwide / 2, x = p[0] + Math.cos(f) * o, zz = p[1] + Math.sin(f) * o; return [x, SL.landAt(land, x, zz), zz]; }); };
      const tube = (a, b) => { const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.max(0.01, Math.hypot(...v)); return [...a, v[0] / l, v[1] / l, v[2] / l, l]; }, z = -k * g, A = spot(z); r = [];
      if (line) {
        const share = 0.94, B = spot(z - g * share); for (let i = 0; i < lone; i++) { const a = A[i], b = B[i]; let up = 0; for (const q of [0.25, 0.5, 0.75]) { const x = a[0] + (b[0] - a[0]) * q, zz = a[2] + (b[2] - a[2]) * q; up = Math.max(up, SL.landAt(land, x, zz) - a[1] - (b[1] - a[1]) * q); } up = Math.min(up, 1.5) + P.npup; r.push(tube([a[0], a[1] + up, a[2]], [b[0], b[1] + up, b[2]])); }
      } else if (P.npath === 'gates') {
        const top = Math.max((A[0][1] + A[1][1]) / 2 + P.nptall, Math.max(A[0][1], A[1][1]) + 0.6), [a, b] = A, at = [a[0], top, a[2]], bt = [b[0], top, b[2]]; r.push(tube([a[0], a[1] - 0.4, a[2]], at), tube([b[0], b[1] - 0.4, b[2]], bt), tube(at, bt));
      } else A.forEach((a, i) => { const t = P.nplean * Math.PI / 180 * hash(k, 20 + i), w = hash(k, 30 + i) * 6.283, ax = [Math.sin(t) * Math.cos(w), Math.cos(t), Math.sin(t) * Math.sin(w)], l = P.nptall * (1 + 0.25 * (hash(k, 40 + i) - 0.5)); r.push([a[0] - ax[0] * 0.4, a[1] - ax[1] * 0.4, a[2] - ax[2] * 0.4, ...ax, l + 0.4]); });
      known.set(k, r); return r;
    }
    return {
      get on() { return on; },
      // which tubes there are now, and how brightly they burn
      rows(P, S, scene, c, lp) {
        const land = scene.store.land; on = !!land && !!lp && ['posts', 'line', 'gates'].includes(P.npath) && P.nplit > 0.001 && !!P.nprgb; if (!on) return;
        const as = [scene.name, P.npath, P.npgap, P.npwide, P.nptall, P.npup, P.nplean].join(); if (as !== knownAs || known.size > 900) { known.clear(); knownAs = as; }
        const g = P.npgap, k0 = Math.round(-c.z / g) - K / 2, reach = g * (K / 2 - 2), end = Math.min(reach, 420), per = P.npath === 'gates' ? 3 : P.npath === 'line' && P.npwide < 0.5 ? 1 : 2; data.fill(0);
        for (let i = 0; i < K; i++) {
          const k = k0 + i, row = place(P, lp, land, k), ahead = c.z + k * g, w = P.nplit * burning(P, S, k, ahead) * (1 - ease(0.7 * end, end, Math.abs(ahead))) * S.asm, mix = 0.5 - 0.5 * Math.cos(k * g / Math.max(P.npturn, 5) * Math.PI);
          row.forEach((t, m) => { const o = (i * M + m) * 4, q = o + K * M * 4, u = q + K * M * 4; data.set(t.slice(0, 3), o); data[o + 3] = w; data.set(t.slice(3), q); for (let j = 0; j < 3; j++) data[u + j] = P.nprgb[j] + (P.nprgb2[j] - P.nprgb[j]) * mix; });
        }
        if (!tex) { tex = gl.createTexture(); bind(16, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, K * M, 3); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); }
        bind(16, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, K * M, 3, gl.RGBA, gl.FLOAT, data); gl.activeTexture(gl.TEXTURE0);
        info = {g, k0, per};
      },
      light(U, P) { gl.uniform1i(U.uPathTex, 16); if (!on) { gl.uniform4f(U.uPathA, 1, 0, 0, 1); return; } bind(16, tex); gl.uniform4f(U.uPathA, info.g, info.k0, info.per, P.npreach); gl.uniform1f(U.uPathB, 1.7); },
      /* o: {P, c, fovy, w, h, to (the picture, with its depths), small (a quarter-size one for the glow), lay() (lays that over the picture)} */
      over({P, c, fovy, w, h, to, small, lay}) {
        const n = K * M, as = w / h, th = Math.tan(fovy / 2); if (!vao) vao = gl.createVertexArray();
        const use = (p, w, h) => { gl.useProgram(p.prog); bind(16, tex); gl.uniform1i(p.U.uPathTex, 16); bind(3, to.rb); gl.uniform1i(p.U.uDepth, 3); eyeTo(p.U, c, fovy, as); gl.uniform2f(p.U.uRes, w, h); };
        gl.bindVertexArray(vao); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
        if (small && P.nphaze > 0.001) {
          const p = glowProg(); gl.bindFramebuffer(gl.FRAMEBUFFER, small.fbo); gl.viewport(0, 0, small.w, small.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.blendFunc(gl.ONE, gl.ONE); use(p, small.w, small.h); gl.uniform1f(p.U.uWide, 2.5 + 1.3 * P.npreach); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); lay(small); gl.bindVertexArray(vao); gl.enable(gl.BLEND);
        }
        const p = tubeProg(), foc = h / (2 * th); gl.bindFramebuffer(gl.FRAMEBUFFER, to.flat); gl.viewport(0, 0, w, h); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); use(p, w, h);
        gl.uniform4f(p.U.uLook, 0.028 * P.npthick, 1 / foc, 0.0012 * P.air, 0); gl.uniform4f(p.U.uBlur, P.aperture, P.focus, foc, h * 0.03); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
        gl.disable(gl.BLEND); gl.bindVertexArray(null); bind(3, null); gl.activeTexture(gl.TEXTURE0);
      },
      dispose() { if (tex) gl.deleteTexture(tex); if (vao) gl.deleteVertexArray(vao); tex = vao = null; },
    };
  }
  globalThis.SplatTide = Object.assign(globalThis.SplatTide || {}, {neonPathView, PATH_GLSL: GLSL});
})();
