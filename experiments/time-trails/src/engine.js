'use strict';
/* Time Trails: the drawing. The frames of a clip lie in two texture arrays: PIC (the picture, linear light) and GEO (nearness of the person, nearness of what is
   behind them, person?). A slice is one moment: a grid laid over the person (or the whole picture, for the background), each point pushed out to where it was in
   space. A trail is many slices at once, each moved on by its age. Between two frames a slice takes a bit of both, laid on each other by the person's middle.
   Opaque with 4 samples a pixel: soft edges and wear come out as coverage, so nothing has to be sorted. */
(() => {
const VERT = `#version 300 es
precision highp float; precision highp sampler2DArray;
layout(location=0) in vec2 aG; layout(location=1) in vec4 aS;        // aS: frame, age in seconds, brightness, wear
uniform sampler2DArray uGeo; uniform sampler2D uPose; uniform mat4 uVP; uniform vec4 uPic; uniform vec2 uHalf; uniform vec3 uNow, uUp, uDir, uSide; uniform vec4 uAct, uWave; uniform float uBack, uWalk, uRelief, uPt, uN, uLoops;
out vec2 vA, vB; flat out vec4 vS; flat out vec3 vL; out vec3 vP; out float vFar;
vec4 row(float f, int k) { return texelFetch(uPose, ivec2(k, int(f)), 0); }
vec3 middle(float f) { vec4 c = row(f, 3), t = row(f, 4); vec3 p = vec3((c.xy - uPic.xy * .5) / uPic.z, 1) * c.z * c.w; return vec3(dot(row(f, 0).xyz, p), dot(row(f, 1).xyz, p), dot(row(f, 2).xyz, p)) + t.xyz; }
vec3 place(float f, vec2 uv) {
  vec4 g = textureLod(uGeo, vec3(uv, f), 0.), c = row(f, 3); float z = c.w / max(uBack > .5 ? g.y : g.x, 1. / 60.), zc = c.z * c.w; if (uBack < .5) z = zc + clamp(z - zc, -1.2, 1.2) * uRelief;
  vec3 p = vec3((uv * uPic.xy - uPic.xy * .5) / uPic.z, 1) * z; return vec3(dot(row(f, 0).xyz, p), dot(row(f, 1).xyz, p), dot(row(f, 2).xyz, p)) + row(f, 4).xyz;
}
vec3 turnBy(vec3 v, vec3 k, float a) { return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1. - cos(a)); }
void main() {
  float f = clamp(aS.x, 0., uN - (uLoops > .5 ? .001 : 1.)), a = floor(f), b = a + 1. > uN - .5 ? (uLoops > .5 ? 0. : a) : a + 1., m = f - a; vec2 s = aG * 2. - 1.;
  if (uBack > .5) { m = 0.; b = a; vA = vB = aG; } else { vA = row(a, 3).xy / uPic.xy + s * uHalf; vB = row(b, 3).xy / uPic.xy + s * uHalf; }
  vS = aS; vL = vec3(a, b, m); vec3 p = place(a, vA); if (m > 0.) p = mix(p, place(b, vB), m); float u = aS.y, r = abs(u);
  if (uBack < .5) p += (uWalk - 1.) * (mix(middle(a), middle(b), m) - uNow);
  vec3 q = p - uNow; q = turnBy(q, uUp, uAct.y * u); q = turnBy(q, uDir, uAct.z * u); q *= max(.05, 1. + uAct.w * r); q += uDir * uAct.x * u;
  q += (uSide * sin(r * uWave.y - uWave.z + dot(q, uUp) * uWave.w) + uUp * cos(r * uWave.y * .8 - uWave.z * 1.1)) * uWave.x * smoothstep(0., .6, r);
  vP = q; gl_Position = uVP * vec4(q + uNow, 1); vFar = gl_Position.w;
  if (uPt > 0.) { float k = textureLod(uGeo, vec3(vA, a), 0.).z; if (uBack < .5 && mix(k, textureLod(uGeo, vec3(vB, b), 0.).z, m) < .5) gl_Position = vec4(2, 2, 2, 1); gl_PointSize = clamp(uPt / max(.1, gl_Position.w), 1., 64.); }
}`;
const FRAG = `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform sampler2DArray uPicT, uGeo; uniform float uBack, uPt, uTrim, uRim, uRidge, uFold, uSky, uMist, uGrey, uWearSize, uRelief; uniform vec4 uThread, uPic; uniform vec3 uTintA, uTintB, uBg, uSun; uniform vec2 uTint; uniform float uLen, uLod;
in vec2 vA, vB; flat in vec4 vS; flat in vec3 vL; in vec3 vP; in float vFar; out vec4 o;
float hash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 e = vec2(0, 1); return mix(mix(mix(hash(i), hash(i + e.yxx), f.x), mix(hash(i + e.xyx), hash(i + e.yyx), f.x), f.y), mix(mix(hash(i + e.xxy), hash(i + e.yxy), f.x), mix(hash(i + e.xyy), hash(i + 1.), f.x), f.y), f.z); }
void main() {
  if (any(lessThan(vA, vec2(0))) || any(greaterThan(vA, vec2(1)))) discard; vec4 g = texture(uGeo, vec3(vA, vL.x)); vec3 c = texture(uPicT, vec3(vA, vL.x), uLod).rgb; float m = g.z, al = 1.;
  if (vL.z > 0.) { m = mix(m, texture(uGeo, vec3(vB, vL.y)).z, vL.z); c = mix(c, texture(uPicT, vec3(vB, vL.y), uLod).rgb, vL.z); }
  if (uBack > .5) {
    if (m > .12) discard; if (g.y < .018) { if (uSky < .01) discard; c *= uSky; }
    vec2 q = min(vA, 1. - vA); c *= smoothstep(0., .1, min(q.x, q.y));        // no hard edge where the picture ended
    vec2 e = 1.5 / uPic.xy; float n = texture(uGeo, vec3(vA + vec2(e.x, 0), vL.x)).y - texture(uGeo, vec3(vA - vec2(e.x, 0), vL.x)).y, w = texture(uGeo, vec3(vA + vec2(0, e.y), vL.x)).y - texture(uGeo, vec3(vA - vec2(0, e.y), vL.x)).y; if (max(abs(n), abs(w)) > g.y * .35) discard;
  } else { vec2 e = 1.5 / uPic.xy; float n = abs(texture(uGeo, vec3(vA + vec2(e.x, 0), vL.x)).x - texture(uGeo, vec3(vA - vec2(e.x, 0), vL.x)).x), q = abs(texture(uGeo, vec3(vA + vec2(0, e.y), vL.x)).x - texture(uGeo, vec3(vA - vec2(0, e.y), vL.x)).x); if (max(n, q) > g.x * .07) discard; float w = max(fwidth(m), .02); al = smoothstep(uTrim - w, uTrim + w, m); if (al < .05) discard; }
  float r = abs(vS.y), k = clamp(r / max(uLen, .01), 0., 1.);
  if (uFold > 0. && uPt <= 0.) { vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); c *= mix(1., .25 + 1.35 * abs(dot(n, uSun)), uFold); }
  if (uBack < .5) { c += (c * 2.5 + .02) * uRim * (1. - smoothstep(uTrim, uTrim + .45, m)); c *= 1. - uRidge * (1. - abs(vL.z * 2. - 1.)) ; }
  if (uThread.x > .5) { vec2 s = vA * uPic.xy; float x = (uThread.x < 1.5 ? s.y : uThread.x < 2.5 ? s.x : (s.x + s.y) * .7071) / uThread.y, w = fwidth(x), d = abs(fract(x) - .5) * 2.; al *= mix(1. - smoothstep(uThread.z - w * 2., uThread.z + w * 2., d), uThread.z, clamp(w * 1.5 - .5, 0., 1.)); }
  if (uPt > 0.) { vec2 d = gl_PointCoord - .5; if (dot(d, d) > .25) discard; }
  al *= smoothstep(.12, .75, vFar);        // what comes right up to the camera dissolves
  if (vS.w > 0.) al *= smoothstep(vS.w - .12, vS.w + .12, .06 + .88 * (noise(vP * uWearSize) * .6 + hash(vec3(vA * 900., vS.x)) * .4)); if (al < .03) discard;
  float L = dot(c, vec3(.2126, .7152, .0722)); c = mix(c, vec3(L), uGrey); c = mix(c, mix(uTintA, uTintB, k) * L * 2.2, uTint.x * mix(1., smoothstep(0., .25, k), uTint.y)); c *= vS.z;
  c = mix(uBg, c, exp(-max(0., vFar - 2.2) * uMist)); o = vec4(c, al);
}`;
const QUAD = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0, 1); }`;
const LAST = `#version 300 es
precision highp float; uniform sampler2D uT; uniform vec2 uSize; uniform vec4 uF, uZoom; uniform float uTime; out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime) * 43758.5453); }
void main() {
  vec2 uv = gl_FragCoord.xy / uSize, d = uv - uZoom.xy; float far = smoothstep(uZoom.w, uZoom.w + .5, length(d * vec2(uSize.x / uSize.y, 1))); vec3 c = vec3(0);
  if (uZoom.z > 0. && far > 0.) { float j = hash(gl_FragCoord.xy), n = 0.; for (int i = 0; i < 24; i++) { float k = (float(i) + j) / 24.; vec2 q = uv - d * k * uZoom.z * far; c += textureLod(uT, q, clamp(log2(uZoom.z * far * length(d * uSize) / 24.), 0., 4.)).rgb; n += 1.; } c /= n; } else c = textureLod(uT, uv, 0.).rgb;
  c *= uF.x; c = pow(max(c, 0.) / .18, vec3(uF.y)) * .18; float L = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(L), c, uF.z), 0.);
  vec2 v = uv - .5; c *= 1. - uF.w * smoothstep(.15, 1.05, length(v) * 1.35); c = c * (1. + c / 9.) / (1. + c * .55);
  c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); o = vec4(c + (hash(gl_FragCoord.xy + 7.) - .5) / 255., 1);
}`;
Trails.createView = gl => {
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('This browser\'s graphics can\'t keep enough shades for this experiment.'); gl.getExtension('OES_texture_float_linear');
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const build = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = [gl.getUniformLocation(p, a.name), a.type]; } return { p, u }; };
  const set = (P, o) => { for (const k in o) { const q = P.u[k]; if (!q) continue; const v = o[k], [l, t] = q; if (t === gl.FLOAT) gl.uniform1f(l, v); else if (t === gl.FLOAT_VEC2) gl.uniform2fv(l, v); else if (t === gl.FLOAT_VEC3) gl.uniform3fv(l, v); else if (t === gl.FLOAT_VEC4) gl.uniform4fv(l, v); else if (t === gl.FLOAT_MAT4) gl.uniformMatrix4fv(l, false, v); else gl.uniform1i(l, v); } };
  const slice = build(VERT, FRAG), last = build(QUAD, LAST), empty = gl.createVertexArray(); let clip = null, T = null, rt = null; const grids = {};
  function grid(nx, ny) {
    const key = nx + 'x' + ny; if (grids[key]) return grids[key]; const ks = Object.keys(grids); if (ks.length > 5) { const g = grids[ks[0]]; gl.deleteBuffer(g.v); gl.deleteBuffer(g.i); gl.deleteVertexArray(g.a); delete grids[ks[0]]; }
    const v = new Float32Array((nx + 1) * (ny + 1) * 2), x = new Uint32Array(nx * ny * 6); let k = 0; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { v[k++] = i / nx; v[k++] = j / ny; } k = 0; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; x.set([a, a + 1, b, b, a + 1, b + 1], k); k += 6; }
    const g = { a: gl.createVertexArray(), v: gl.createBuffer(), i: gl.createBuffer(), n: x.length, dots: v.length / 2 }; gl.bindVertexArray(g.a); gl.bindBuffer(gl.ARRAY_BUFFER, g.v); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, x, gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, list); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1); gl.bindVertexArray(null); return grids[key] = g;
  }
  const list = gl.createBuffer();
  function stack(w, h, n, f, mips) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, f, w, h, n); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v); if (aniso && mips) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4); return t; }
  function drop() { if (T) for (const t of [T.pic, T.geo, T.pose]) gl.deleteTexture(t); T = null; clip = null; }
  function open(c) {
    drop(); T = { pic: stack(c.w, c.h, c.n, gl.SRGB8_ALPHA8, true), geo: stack(c.gw, c.gh, c.n, gl.RGBA16F, false), pose: gl.createTexture() };
    const P = new Float32Array(c.n * 20); c.frames.forEach((F, i) => { const R = F.R; P.set([R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, F.c[0], F.c[1], F.c[2], F.scale, F.T[0], F.T[1], F.T[2], 0], i * 20); });
    gl.bindTexture(gl.TEXTURE_2D, T.pose); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 5, c.n, 0, gl.RGBA, gl.FLOAT, P); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    const { turn, median } = Trails.m3; c.mid = c.frames.map(F => turn(F.R, [(F.c[0] - c.gw / 2) / c.f * F.c[2] * F.scale, (F.c[1] - c.gh / 2) / c.f * F.c[2] * F.scale, F.c[2] * F.scale]).map((v, i) => v + F.T[i]));
    const mid = c.frames[c.n >> 1].R; c.base = [0, 1, 2].map(i => [mid[i], mid[3 + i], mid[6 + i]]); c.away = median(c.frames.map(F => F.c[2] * F.scale)); return c;
  }
  let job = 0;
  return {
    get clip() { return clip; }, get ready() { return !!clip; },
    async load(c, say) { const me = ++job; let first = true; for (let i = 0; i < c.n; i++) { const b = await createImageBitmap(c.frames[i].jpg); if (me !== job) return false; if (first) { open(c); first = false; } gl.bindTexture(gl.TEXTURE_2D_ARRAY, T.pic); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, c.w, c.h, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); b.close(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, T.geo); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, c.gw, c.gh, 1, gl.RGBA, gl.HALF_FLOAT, c.frames[i].geo); if (say) say(i / c.n); }
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, T.pic); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); for (const F of c.frames) delete F.geo, delete F.jpg, delete F.bytes; clip = c; return true; },
    async figure(say) { const me = ++job, c = Trails.figure.clip(), P = build(QUAD, Trails.figure.FRAG), fb = gl.createFramebuffer(); open(c); const mine = T;
      for (let i = 0; i < c.n; i++) { for (const [t, w, h, geo] of [[T.pic, c.w, c.h, 0], [T.geo, c.gw, c.gh, 1]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, i); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.useProgram(P.p); set(P, { uSize: [w, h], uF: c.f, uT: i / c.n, uGeo: geo }); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.bindFramebuffer(gl.FRAMEBUFFER, null); if (say) say(i / c.n); if (i % 4 === 3) { gl.flush(); await Trails.breathe(); if (me !== job || mine !== T) { gl.deleteFramebuffer(fb); return false; } } }
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, T.pic); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.deleteFramebuffer(fb); gl.deleteProgram(P.p); clip = c; return true; },
    draw(L, w, h) {
      if (!rt || rt.w !== w || rt.h !== h) { if (rt) { gl.deleteFramebuffer(rt.a); gl.deleteFramebuffer(rt.b); gl.deleteRenderbuffer(rt.c); gl.deleteRenderbuffer(rt.d); gl.deleteTexture(rt.t); } const n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)); rt = { w, h, a: gl.createFramebuffer(), b: gl.createFramebuffer(), c: gl.createRenderbuffer(), d: gl.createRenderbuffer(), t: gl.createTexture() };
        gl.bindRenderbuffer(gl.RENDERBUFFER, rt.c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA16F, w, h); gl.bindRenderbuffer(gl.RENDERBUFFER, rt.d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, rt.a); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rt.c); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rt.d);
        gl.bindTexture(gl.TEXTURE_2D, rt.t); gl.texStorage2D(gl.TEXTURE_2D, 5, gl.RGBA16F, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.bindFramebuffer(gl.FRAMEBUFFER, rt.b); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, rt.t, 0); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, rt.a); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.clearColor(...L.u.uBg, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (clip && L.sets.length) {
        const c = clip; gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.useProgram(slice.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, T.pic); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, T.geo); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, T.pose);
        set(slice, { ...L.u, uPicT: 0, uGeo: 1, uPose: 2, uPic: [c.gw, c.gh, c.f, 0], uHalf: c.half, uN: c.n, uLoops: c.loops ? 1 : 0 });
        for (const s of L.sets) { if (!s.back) gl.clear(gl.DEPTH_BUFFER_BIT);        // the person always stands before the background
          if (!s.list.length) continue; const nx = s.cols, ny = Math.max(4, Math.round(nx * (s.back ? c.gh / c.gw : c.half[1] * c.gh / (c.half[0] * c.gw)))), g = grid(nx, ny); gl.bindBuffer(gl.ARRAY_BUFFER, list); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(s.list), gl.DYNAMIC_DRAW); set(slice, { uBack: s.back ? 1 : 0, ...s.u }); gl.bindVertexArray(g.a); if (s.u.uPt > 0) gl.drawArraysInstanced(gl.POINTS, 0, g.dots, s.list.length / 4); else gl.drawElementsInstanced(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0, s.list.length / 4); }
        gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rt.a); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rt.b); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rt.t); if (L.post.uZoom[2] > 0) gl.generateMipmap(gl.TEXTURE_2D);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.useProgram(last.p); set(last, { ...L.post, uT: 0, uSize: [w, h] }); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
    },
  };
};
})();
