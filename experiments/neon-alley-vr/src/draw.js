/* Neon Alley for a headset: draws one eye at a time, straight into the picture the headset gives us (no passes over the finished picture: those are what a
   headset can't afford). For each eye: the street once more upside down and small, for the wet ground; then the street, the sky, the ground, the glow round
   the lamps, the loose points, and the dark edge while you move. The haze is worked out where each spot is drawn. */
'use strict';
const makeDrawer = (gl, A) => {
  const {street: ST, air: AIR} = A, AL = [ST.JOG, 0, -ST.LEN];
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp sampler2DArray; precision highp usampler2DArray;
uniform mat4 uVP; uniform vec3 uEye, uMove; uniform float uTime; uniform vec4 uShow;      // uShow: how far round you it is solid, are there points at all, contrast, brightness
`;
  // whose light a spot has (number, share, twice), and how high each sign burns
  const BURN = `uniform sampler2D uLevels;
float burning(vec4 w){ w = floor(w * 255.0 + 0.5); float a = texelFetch(uLevels, ivec2(int(w.x), 0), 0).r, b = texelFetch(uLevels, ivec2(int(w.z), 0), 0).r; return sqrt(max(0.0, 1.0 - (w.y * (1.0 - a) + w.w * (1.0 - b)) / 255.0)); }
`;
  // the light in the air between the eye and a spot
  const HAZE = `uniform sampler3D uAir; uniform vec4 uHow; uniform vec3 uLo, uSize, uAlong; uniform vec2 uMost; uniform int uSteps;
float cloud(vec3 p){ float t = uTime; return 0.5 + 0.55 * sin(p.x * 1.3 + p.y * 0.7 + t * 0.09) * sin(p.y * 1.7 - t * 0.3 + p.z * 0.5) + 0.3 * sin(p.x * 2.9 + p.z * 2.1 - t * 0.12) * sin(p.y * 3.1 - t * 0.5 + p.x); }
vec3 inAir(vec3 col, vec3 to, float far){
  if (uHow.x <= 0.001 || uSteps == 0) return col; vec3 d = to - uEye; float len = length(d); d /= max(len, 1e-4); far = min(far, min(len, 46.0)); float T = 1.0, n = float(uSteps); vec3 sum = vec3(0.0);
  for (int i = 0; i < uSteps; i++) { float a = (float(i) + 0.5) / n, s = sqrt(a), t = far * a * s, dt = far * 1.5 * s / n; vec3 p = uEye + d * t; p.y = abs(p.y);
    vec3 c = (p - uAlong * floor(p.z / uAlong.z) - uLo) / uSize; if (c.y > 1.0) continue; vec4 q = textureLod(uAir, c, 0.0); q.rgb *= q.rgb * uMost.x; q.a *= uMost.y; float in_ = smoothstep(0.1, 0.5, q.a);
    float thick = in_ * q.a * uHow.x * mix(1.0, 2.0 * smoothstep(0.1, 0.95, cloud(p)), uHow.y) * dt; sum += T * thick * uHow.z * q.rgb; T *= exp(-thick * uHow.w); }
  vec3 h = pow(1.0 - exp(-sum), vec3(0.68)); return h * (1.0 - col) + col * pow(T, 0.4545);
}
vec3 last(vec3 c){ c = max(vec3(0.0), (c - 0.12) * uShow.z + 0.12) * uShow.w; return c + (fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) - 0.5) / 255.0; }
`;
  const WALL_V = HEAD + `layout(location=0) in vec3 aP; layout(location=1) in vec2 aUv; layout(location=2) in vec4 aBox; layout(location=3) in float aPage;
out vec3 vP; out vec2 vUv; flat out vec4 vBox; flat out float vPage; void main(){ vP = aP + uMove; vUv = aUv; vBox = vec4(aBox.xy + 0.5, aBox.zw - 0.5); vPage = aPage; gl_Position = uVP * vec4(vP, 1.0); }`;
  const LOOKUP = `uniform sampler2DArray uColour, uWhose; uniform usampler2DArray uHoles; uniform sampler2D uGrain; in vec3 vP; in vec2 vUv; flat in vec4 vBox; flat in float vPage; out vec4 o;
vec3 paint(){ vec2 q = clamp(vUv, vBox.xy, vBox.zw); vec3 c = textureGrad(uColour, vec3(q / PAGE, vPage), dFdx(vUv) / PAGE, dFdy(vUv) / PAGE).rgb; float g = texture(uGrain, vUv * 0.0105).r - 0.5; c *= 1.0 + g * 0.75 * exp(-0.35 * distance(vP, uEye)); return c * burning(texelFetch(uWhose, ivec3(ivec2(q) >> 2, int(vPage)), 0)); }
`.replace(/PAGE/g, A.head.page.toFixed(1));
  // holes: pieces with gaps; melt: while the street turns into points or back, it ends some way round you
  const wall = (holes, melt) => HEAD + BURN + HAZE + LOOKUP + `void main(){
  ${holes ? 'ivec2 t = ivec2(clamp(vUv, vBox.xy, vBox.zw)); if ((texelFetch(uHoles, ivec3(t >> 2, int(vPage)), 0).r >> uint((t.y & 3) * 4 + (t.x & 3)) & 1u) == 1u) discard;' : ''}
  ${melt ? 'vec3 k = floor(vP * 14.0); if (distance(vP, uEye) + 1.6 * fract(sin(dot(k, vec3(12.99, 78.23, 37.72))) * 43758.5) > uShow.x) discard;' : ''}
  o = vec4(last(inAir(paint(), vP, 99.0)), 1.0); }`;
  const SKY_V = HEAD + `uniform mat4 uBack; out vec3 vD; void main(){ vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0; gl_Position = vec4(p, 1.0, 1.0); vec4 q = uBack * vec4(p, 1.0, 1.0); vD = q.xyz / q.w - uEye; }`;
  const SKY_F = HEAD + HAZE + `uniform sampler2D uSky; uniform float uTall; in vec3 vD; out vec4 o; void main(){ vec3 d = normalize(vD); float show = smoothstep(-0.12, 0.02, d.y) * smoothstep(2.0, 30.0, uShow.x); d.y = abs(d.y); if (show <= 0.0) { o = vec4(0.004, 0.005, 0.008, 1.0); return; } vec2 q = vec2(atan(d.x, -d.z) / 6.2831853 + 0.5, (0.5 - asin(d.y) / 3.1415927) / uTall); o = vec4(mix(vec3(0.004, 0.005, 0.008), last(inAir(textureLod(uSky, q, 0.0).rgb, uEye + d * 46.0, 46.0)), show), 1.0); }`;
  /* the ground: puddles stand in its low places and mirror sharply, the asphalt round them smears the mirror image up and down */
  const FLOOR_F = HEAD + BURN + HAZE + LOOKUP + `uniform sampler2D uMirror; uniform vec4 uPort, uWet; uniform mat3 uTurn; uniform vec2 uUp;      // uWet: how wet, puddles, shine, points only
float h2(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float low(vec2 g){ return vn(g * 0.36 + 53.0) * 0.6 + vn(g * 0.83 + 59.0) * 0.3 + vn(g * 2.6 + 50.0) * 0.08 + vn(g * 9.0 + 300.0) * 0.02; }
void main(){
  vec3 dry = paint(); float bare = uShow.y * smoothstep(uShow.x, uShow.x + 2.0, distance(vP, uEye)); dry *= 1.0 - 0.9 * bare; vec3 V = uEye - vP; float dist = length(V); V /= dist; vec2 g = vP.xz - uMove.xz;
  float level = low(g); if (g.y < -45.0) level = mix(level, low(g + vec2(${(-ST.JOG).toFixed(2)}, ${ST.LEN.toFixed(1)})), smoothstep(-45.0, -48.0, g.y));      // (so the puddles go on where the street begins anew)
  float cut = mix(0.86, 0.2, uWet.y), pool = smoothstep(cut - 0.03, cut + 0.05, level) * step(0.001, uWet.y), rim = 1.0 - pool, close = 1.0 / (1.0 + dist / 7.0);
  vec2 w = vP.xz, slope = (vec2(vn(w * 38.0 + 500.0), vn(w * 38.0 + 557.0)) - 0.5) * 0.35 * rim * close; slope += pool * 0.018 * (vec2(vn(w * 1.7 + 90.0 + uTime * 0.13), vn(w * 1.7 + 130.0 - uTime * 0.11)) - 0.5);
  vec3 s = uTurn * vec3(slope.x, 0.0, slope.y); vec2 uv = (gl_FragCoord.xy - uPort.xy) / uPort.zw + vec2(s.x, -s.z) * 0.12; float span = mix(0.1, 0.006, pool), lod = mix(2.4, 0.4, pool);
  vec3 mir = vec3(0.0); float sum = 0.0; for (int i = 0; i < 5; i++) { float k = float(i) * 0.5 - 1.0, e = exp(-1.6 * k * k); vec3 m = textureLod(uMirror, clamp(uv + uUp * k * span, 0.003, 0.997), lod).rgb; mir += m * (0.75 + mix(0.9, 0.45, pool) * max(m.r, max(m.g, m.b))) * e; sum += e; } mir /= sum;
  float graze = pow(1.0 - max(V.y, 0.0), 2.2), shine = mix(mix(0.35, 0.95, graze), mix(0.5, 1.0, graze), pool) * uWet.z; vec3 wet = dry * mix(1.0, 0.45, pool);
  vec3 c = mix(dry, wet, uWet.x) + mir * shine * uWet.x; o = vec4(last(mix(inAir(c, vP, 99.0), c, 0.85 * bare)), 1.0); }`;
  const GLOW_V = HEAD + BURN + `layout(location=0) in vec4 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aC; uniform vec2 uGlow; out vec2 vQ; flat out vec3 vC;
void main(){ vec3 p = aP.xyz + uMove, to = uEye - p; float d = length(to); to /= d; float on = texelFetch(uLevels, ivec2(int(aP.w + 0.5), 0), 0).r, f = dot(aC.rgb, vec3(0.4)), face = mix(1.0, smoothstep(-0.15, 0.5, dot(aN.xyz, to)), min(1.0, length(aN.xyz) * 1.2));
  float r = (0.28 + 0.5 * sqrt(sqrt(f))) * uGlow.y * (1.0 + 0.02 * d); vC = aC.rgb / max(f, 1e-4) * 0.3 * uGlow.x * on * face * min(1.0, 0.25 + 0.5 * sqrt(f)) * smoothstep(0.25, 1.4, d) * exp(-d * 0.022); vQ = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  if (max(vC.r, max(vC.g, vC.b)) < 0.004 || d > 45.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } vec3 x = normalize(cross(vec3(0.0, 1.0, 0.001), to)), y = cross(to, x); gl_Position = uVP * vec4(p + to * min(0.22, d * 0.3) + (x * vQ.x + y * vQ.y) * r, 1.0); }`;
  const GLOW_F = HEAD + `in vec2 vQ; flat in vec3 vC; out vec4 o; void main(){ float r = dot(vQ, vQ), a = max(0.0, 1.0 - r); o = vec4(vC * (a * a * (0.35 + 0.65 * exp(-7.0 * r))), 0.0); }`;
  /* the loose points: each knows its spot on a wall; when the street comes apart they float about it */
  const DOT_V = HEAD + BURN + HAZE.replace('gl_FragCoord.xy', 'vec2(0.0)') + `layout(location=0) in vec3 aP; layout(location=1) in vec2 aUv; layout(location=2) in vec4 aH; uniform sampler2DArray uColour, uWhose; uniform vec4 uDot; flat out vec3 vC;      // uDot: size, pixels for a metre at a metre, drift, still to gather
void main(){ vec3 p = aP + uMove, h = aH.yzw / 255.0; float d0 = distance(p, uEye); if (d0 < uShow.x - 1.8) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
  float t = uTime * 0.35; vec3 sway = sin(t * (0.6 + h) + h.yzx * 6.283 + p.zxy * 0.6); p += sway * (uDot.z * (0.012 + 0.09 * h.x * h.x * h.x) * min(1.0, d0)); float g = uDot.w * (0.4 + 0.6 * h.y); g *= g; p += (h - 0.5) * vec3(1.6, 2.2, 1.6) * g + vec3(0.0, 0.5, 0.0) * g * sin(h.z * 6.28 + t);
  ivec3 q = ivec3(ivec2(aUv), int(aH.x)); vec3 c = texelFetch(uColour, ivec3(q.xy >> 1, q.z), 1).rgb * burning(texelFetch(uWhose, ivec3(q.xy >> 2, q.z), 0)) * 1.12; c = c * (0.8 + 0.4 * h.z) + 0.012; float d = distance(p, uEye);
  vC = max(vec3(0.0), (inAir(c, p, 99.0) - 0.12) * uShow.z + 0.12) * uShow.w * (1.0 - g * 0.6); gl_Position = uVP * vec4(p, 1.0); gl_PointSize = clamp(uDot.x * (0.6 + 0.8 * h.z) * uDot.y / d * (1.0 + 0.035 * d), 1.5, 26.0); if (d < 0.12) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`;
  const DOT_F = HEAD + `flat in vec3 vC; out vec4 o; void main(){ vec2 q = gl_PointCoord * 2.0 - 1.0; if (dot(q, q) > 1.0) discard; o = vec4(vC, 1.0); }`;
  const EDGE_V = HEAD + `out vec2 vN; void main(){ vN = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0; gl_Position = vec4(vN, 0.0, 1.0); }`;
  const EDGE_F = HEAD + `uniform vec4 uLens; uniform vec2 uEdge; in vec2 vN; out vec4 o; void main(){ float r = length((vN + uLens.zw) / uLens.xy); o = vec4(0.0, 0.0, 0.0, max(uEdge.y, uEdge.x * smoothstep(0.42, 1.0, r))); }`;

  const link = (vs, fs) => { const p = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(k); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); p.parts = (p.parts || []).concat(h); } gl.linkProgram(p); return p; };
  const UNITS = {uColour: 0, uWhose: 1, uHoles: 2, uAir: 3, uLevels: 4, uSky: 5, uMirror: 6, uGrain: 7};
  const ready = p => { if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('A shader did not compile: ' + (p.parts.map(h => gl.getShaderInfoLog(h)).join(' ') || gl.getProgramInfoLog(p))); const U = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name; U[n] = gl.getUniformLocation(p, n); } gl.useProgram(p); for (const n in UNITS) if (U[n]) gl.uniform1i(U[n], UNITS[n]); return {p, U}; };
  const made = {solid: link(WALL_V, wall(false, false)), holes: link(WALL_V, wall(true, false)), solidMelt: link(WALL_V, wall(false, true)), holesMelt: link(WALL_V, wall(true, true)), floor: link(WALL_V, FLOOR_F), sky: link(SKY_V, SKY_F), glow: link(GLOW_V, GLOW_F), dot: link(DOT_V, DOT_F), edge: link(EDGE_V, EDGE_F)};
  const PR = {}; for (const k in made) PR[k] = ready(made[k]);
  const plain = gl.createVertexArray();

  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
  const inverse = m => { const o = new Float32Array(16), a = m, b = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const s = []; for (let r = 0; r < 4; r++) if (r !== j) for (let c = 0; c < 4; c++) if (c !== i) s.push(a[r * 4 + c]); const d = s[0] * (s[4] * s[8] - s[5] * s[7]) - s[1] * (s[3] * s[8] - s[5] * s[6]) + s[2] * (s[3] * s[7] - s[4] * s[6]); b[i * 4 + j] = ((i + j) % 2 ? -1 : 1) * d; } const det = a[0] * b[0] + a[1] * b[4] + a[2] * b[8] + a[3] * b[12]; for (let i = 0; i < 16; i++) o[i] = b[i] / det; return o; };
  // the four sides of what is in sight; is any of this part in there?
  const sides = m => { const l = []; for (const [a, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) l.push([m[3] + s * m[a], m[7] + s * m[4 + a], m[11] + s * m[8 + a], m[15] + s * m[12 + a]]); return l; };
  const seen = (S, q, mv) => { for (const p of S) if (p[0] * ((p[0] > 0 ? q.hi[0] : q.lo[0]) + mv[0]) + p[1] * (p[1] > 0 ? q.hi[1] : q.lo[1]) + p[2] * ((p[2] > 0 ? q.hi[2] : q.lo[2]) + mv[2]) + p[3] < 0) return false; return true; };
  const away = (q, mv, e) => Math.hypot(...[0, 1, 2].map(k => Math.max(q.lo[k] + mv[k] - e[k], 0, e[k] - q.hi[k] - mv[k])));

  // the pictures of the street upside down, one for each eye
  const mirrors = [];
  const mirrorFor = (i, w, h) => { let m = mirrors[i]; if (m && m.w === w && m.h === h) return m; if (m) { gl.deleteTexture(m.tx); gl.deleteRenderbuffer(m.rb); gl.deleteFramebuffer(m.fbo); }
    m = mirrors[i] = {w, h, tx: gl.createTexture(), rb: gl.createRenderbuffer(), fbo: gl.createFramebuffer()}; gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, m.tx); gl.texStorage2D(gl.TEXTURE_2D, 5, gl.RGBA8, w, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindRenderbuffer(gl.RENDERBUFFER, m.rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, m.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, m.tx, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, m.rb); return m; };

  /* one picture. L: {look values}; e: {vp, eye, port: [x, y, w, h], mirror: is it the one upside down} */
  let calls = 0;
  function street(L, e, steps) {
    const S = sides(e.vp), use = q => { const {p, U} = PR[q]; gl.useProgram(p); gl.uniformMatrix4fv(U.uVP, false, e.vp); if (U.uEye) gl.uniform3fv(U.uEye, e.eye); if (U.uTime) gl.uniform1f(U.uTime, L.time); if (U.uShow) gl.uniform4f(U.uShow, L.solid, L.solid < 60 ? 1 : 0, e.mirror ? 1 : L.contrast, e.mirror ? 1 : L.bright);
      if (U.uAir) { gl.uniform4f(U.uHow, L.haze, L.patch, 0.042, 0.016); gl.uniform3fv(U.uLo, AIR.at); gl.uniform3f(U.uSize, AIR.nx * AIR.cell[0], AIR.ny * AIR.cell[1], AIR.nz * AIR.cell[2]); gl.uniform3fv(U.uAlong, AL); gl.uniform2f(U.uMost, AIR.most, AIR.thick); gl.uniform1i(U.uSteps, steps); } return U; };
    // the repeats of the street that can be seen from here, nearest first
    const here = Math.floor(e.eye[2] / -ST.LEN), moves = [0, 1, -1].map(k => [AL[0] * (here + k), 0, AL[2] * (here + k)]), far = e.mirror ? 34 : 75;
    const parts = (kind, U) => { for (const mv of moves) { let set = false; for (const q of A.parts) { if (q.kind !== kind || !seen(S, q, mv)) continue; const d = away(q, mv, e.eye); if (d > far || L.solid < 60 && kind !== 2 && d > L.solid) continue; if (!set) { gl.uniform3fv(U.uMove, mv); set = true; } gl.drawElements(gl.TRIANGLES, q.n, gl.UNSIGNED_INT, q.from * 4); calls++; } } };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.bindVertexArray(A.vao);
    if (L.solid > 0) { const melt = L.solid < 60 ? 'Melt' : ''; parts(0, use('solid' + melt)); parts(1, use('holes' + melt)); }
    if (!e.mirror) { const U = use('floor'); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, e.wet ? e.wet.tx : A.tex.sky); gl.uniform4fv(U.uPort, e.port); gl.uniform4f(U.uWet, e.wet ? L.wet : 0, L.puddles, L.shine, 0); const v = e.view; gl.uniformMatrix3fv(U.uTurn, false, [v[0], v[1], v[2], v[4], v[5], v[6], v[8], v[9], v[10]]); const l = Math.hypot(v[4], v[5]) || 1; gl.uniform2f(U.uUp, v[4] / l, v[5] / l); parts(2, U); }
    if (L.solid < 60) { gl.bindVertexArray(A.dotVao); const U = use('dot'); gl.uniform4f(U.uDot, L.dot * 0.001, e.port[3] * 0.5 * e.proj[5], L.drift, L.gather); for (const mv of moves) { let set = false; for (const q of A.parts) { if (!q.dotn || !seen(S, q, mv)) continue; const d = away(q, mv, e.eye), k = Math.ceil(q.dotn * Math.min(1, L.dots * (e.mirror ? 0.3 : 1) * Math.min(1, (9 / Math.max(d, 1)) ** 1.6))); if (d > far) continue; if (!set) { gl.uniform3fv(U.uMove, mv); set = true; } gl.drawArrays(gl.POINTS, q.dots, k); calls++; } } }
    { gl.bindVertexArray(plain); const U = use('sky'); gl.uniformMatrix4fv(U.uBack, false, inverse(e.vp)); gl.uniform1f(U.uTall, A.head.sky); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    if (L.glow > 0) { gl.bindVertexArray(A.glowVao); const U = use('glow'); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE_MINUS_DST_COLOR, gl.ONE); gl.uniform2f(U.uGlow, L.glow, L.glowsize); for (const mv of moves) { gl.uniform3fv(U.uMove, mv); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, A.glows); calls++; } gl.disable(gl.BLEND); }
    gl.depthMask(true);
  }
  // L: the look; eyes: [{view, proj, port}]; to: where the finished picture goes; clear: the whole of it is ours
  function draw(L, eyes, to) {
    calls = 0; const t = A.tex; [[0, gl.TEXTURE_2D_ARRAY, t.colour], [1, gl.TEXTURE_2D_ARRAY, t.whose], [2, gl.TEXTURE_2D_ARRAY, t.holes], [3, gl.TEXTURE_3D, t.haze], [4, gl.TEXTURE_2D, t.levels], [5, gl.TEXTURE_2D, t.sky], [7, gl.TEXTURE_2D, t.grain]].forEach(([i, k, x]) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(k, x); });
    gl.activeTexture(gl.TEXTURE4); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RED, gl.UNSIGNED_BYTE, L.levels); gl.colorMask(true, true, true, true); gl.disable(gl.SCISSOR_TEST);
    eyes.forEach((e, i) => { const v = e.view; e.vp = mul(e.proj, v); e.eye = [0, 1, 2].map(k => -(v[k * 4] * v[12] + v[k * 4 + 1] * v[13] + v[k * 4 + 2] * v[14])); e.wet = null;
      if (L.wet > 0.001 && L.mirror > 0) { const w = Math.max(16, Math.round(e.port[2] * L.mirror)), h = Math.max(16, Math.round(e.port[3] * L.mirror)), m = mirrorFor(i, w, h), up = Float32Array.from(e.vp); for (let r = 4; r < 8; r++) up[r] = -up[r];      // (the world turned over at the ground)
        gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, m.fbo); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); street(L, {vp: up, eye: [e.eye[0], -e.eye[1], e.eye[2]], port: [0, 0, w, h], proj: e.proj, mirror: true}, Math.min(4, L.steps)); gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
        gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, m.tx); gl.generateMipmap(gl.TEXTURE_2D); e.wet = m; } });
    gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.clearColor(0, 0, 0, 1); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const e of eyes) { gl.viewport(...e.port); street(L, e, L.steps);
      if (L.edge > 0.003 || L.black > 0.003) { const {p, U} = PR.edge, m = e.proj; gl.bindVertexArray(plain); gl.useProgram(p); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniform4f(U.uLens, m[0], m[5], m[8], m[9]); gl.uniform2f(U.uEdge, L.edge, L.black); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); } }
    gl.bindVertexArray(null); return calls;
  }
  return {draw, mul, inverse};
};
