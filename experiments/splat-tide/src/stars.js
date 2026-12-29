/* Splat Tide: the star trail sky (Scene > Background > Sky > Star trails), after a film of a night sky that pours down behind a field. It can stand behind every scene, and it lights
   what is under it. Nothing is stored: every star and every band of light follows from its number and the clock, so a moment repeats.

   The whole sky turns round one point, the pole, as the real one does, so everything in it lies on circles round that point: u is how far from the pole (radians), ph how far round.
   Bands of light (band()) are pieces of such circles in three sizes, each ring of them at a pace of its own. Most stars belong to a band and are strewn along it; the others lie anywhere.
   Because the stars and the bands ask the same band(), they always lie together. The circles are drawn a little out of true (sway), or they would look ruled.

   engine.js asks for: tone() (the night's colour now, for fog and haze), light() (a small picture of the sky all round, which lightScene in SH_WAVE lights the scene with), draw() (the sky
   itself, before anything else is drawn). */
'use strict';
(() => {
  const NAMES = ['uF', 'uR', 'uU', 'uPole', 'uPoleA', 'uPoleB', 'uNightA', 'uNightB', 'uBandA', 'uBandB', 'uSpark', 'uHow', 'uClk', 'uSee', 'uAll', 'uLand', 'uHasLand', 'uLandC', 'uTail'];
  // uHow: sway, how strong the bands are, twinkle, glow at the horizon; uClk: turning, time, how loud the low and the high notes are
  const HEAD = `precision highp float; precision highp int;
uniform vec3 uF, uR, uU, uPole, uPoleA, uPoleB, uNightA, uNightB, uBandA, uBandB, uSpark, uLandC; uniform vec4 uHow, uClk, uSee, uTail; uniform float uAll, uHasLand; uniform sampler2D uLand;
const float TAU = 6.2831853, PI = 3.14159265;
vec3 h3(int a, int b, int c){ uvec3 v = uvec3(a + 4096, b + 77, c + 9) * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return vec3(v >> 8u) / 16777216.0; }
float vn(vec2 p){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h3(i.x, i.y, 501).x, h3(i.x + 1, i.y, 501).x, f.x), mix(h3(i.x, i.y + 1, 501).x, h3(i.x + 1, i.y + 1, 501).x, f.x), f.y); }
// the three sizes of band: how wide a ring of them is, how many there are to a ring
float ringOf(int L){ return L == 0 ? 0.19 : L == 1 ? 0.078 : 0.03; }
int manyOf(int L){ return L == 0 ? 5 : L == 1 ? 8 : 11; }
float paceOf(int L, int i){ return 1.0 + 0.5 * (h3(i, L, 40).x - 0.5); }
struct Band { float u, w, from, len, lit, tint; };      // (its middle and half its width, where it begins and how far it goes, how bright, which of the colours)
Band band(int L, int i, int j){ vec3 a = h3(i, j, 10 + L), b = h3(i, j, 20 + L); float D = ringOf(L), S = TAU / float(manyOf(L)); Band o;
  o.u = (float(i) + 0.5 + 0.7 * (a.x - 0.5)) * D; o.w = D * mix(0.07, 0.42, a.y * a.y); o.from = (float(j) + 0.45 * a.z) * S; o.len = S * mix(0.4, 1.35, b.x); o.lit = smoothstep(0.3, 1.0, b.y) * (L == 0 ? 0.7 : 1.0); o.tint = b.z; return o; }
float sway(float ph){ return uHow.x * (0.075 * sin(2.0 * ph + 0.6 + 0.03 * uClk.y) + 0.045 * sin(3.0 * ph + 2.1 - 0.021 * uClk.y) + 0.018 * sin(7.0 * ph + 4.0)); }
float swayed(float u){ return smoothstep(0.0, 0.55, u); }
vec3 dirOf(float u, float ph){ u += sway(ph) * swayed(u); return uPole * cos(u) + (uPoleA * cos(ph) + uPoleB * sin(ph)) * sin(u); }
vec2 spotOf(vec3 d){ float ph = atan(dot(d, uPoleB), dot(d, uPoleA)), u = acos(clamp(dot(d, uPole), -1.0, 1.0)), s = sway(ph), v = u; for (int k = 0; k < 4; k++) v = u - s * swayed(v); return vec2(v, ph); }
vec3 bandCol(float t){ return t < 0.8 ? mix(uBandA, uBandB, smoothstep(0.1, 0.75, t)) : mix(uBandB, uSpark, 0.6); }
vec3 night(vec3 d){ float el = max(d.y, 0.0), low = exp(-el * 4.5);
  float m = clamp(uSee.w + 0.55 * (vn(d.xz * 1.7 + vec2(0.05 * uClk.y, 3.0) + d.y) - 0.5), 0.0, 1.0); vec3 c = mix(uNightA, uNightB, m);
  return c * (0.62 + 0.18 * vn(d.xz * 3.0 + d.y * 4.0 + 9.0)) + (c * 0.75 + vec3(0.02, 0.05, 0.06)) * low * uHow.w; }
// (their colour times how much of it, and how much)
vec4 bands(vec2 s){ vec4 sum = vec4(0.0);
  for (int L = 0; L < 3; L++) { float D = ringOf(L), S = TAU / float(manyOf(L)); int N = manyOf(L), i0 = int(floor(s.x / D));
    for (int di = -1; di <= 1; di++) { int i = i0 + di; float ph = mod(s.y - uClk.x * paceOf(L, i), TAU); int j0 = int(floor(ph / S));
      for (int k = 0; k < 2; k++) { Band b = band(L, i, (j0 - k + N) % N); float x = mod(ph - b.from + TAU, TAU) / b.len, w = b.w * mix(0.65, 1.35, x), y = (s.x - b.u) / w; if (x > 1.0 || abs(y) > 2.4 || b.lit <= 0.0) continue;
        float id = float(i * 7 + L * 300), f1 = vn(vec2(s.x * 170.0, ph * 5.0 + id)), f2 = vn(vec2(s.x * 620.0, ph * 9.0 + id)), thread = 0.45 + 0.75 * f1 * f1 + 0.5 * f2 * f2;
        float ends = smoothstep(0.0, 0.3, x + 0.12 * (f1 - 0.5)) * smoothstep(1.0, 0.8, x + 0.3 * (f1 - 0.5) + 0.12 * (f2 - 0.5));      // (one end frays, the other fades)
        sum += vec4(bandCol(b.tint), 1.0) * b.lit * ends * thread * (exp(-1.5 * y * y) + 0.25 * exp(-0.5 * y * y)) * (L == 0 ? 1.0 : L == 1 ? 1.25 : 0.8); } } }
  return sum * uHow.y * (1.0 + 0.9 * uClk.z); }
vec2 panoOf(vec3 d){ return vec2(atan(d.x, -d.z) / TAU + 0.5, 0.5 - asin(clamp(d.y, -1.0, 1.0)) / PI); }
`;
  const VS = `#version 300 es
out vec2 vUv; void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const FS = '#version 300 es\n' + HEAD + `in vec2 vUv; out vec4 o;
void main(){
  vec3 d; if (uAll > 0.5) { float a = (vUv.x - 0.5) * TAU, el = (0.5 - vUv.y) * PI; d = vec3(sin(a) * cos(el), sin(el), -cos(a) * cos(el)); } else { vec2 q = vUv * 2.0 - 1.0; d = normalize(uF + uR * q.x + uU * q.y); }
  vec3 c = night(d); vec4 b = bands(spotOf(d)); float a = 1.0 - exp(-b.w * 1.25); c = mix(c, b.rgb / max(b.w, 1e-4) + 0.3 * a * a, a * 0.9);
  if (uHasLand > 0.5) c = mix(c, uLandC, textureLod(uLand, panoOf(d), 0.0).a);      // (the land that goes on far away, painted on the sky)
  o = vec4(c + (h3(int(gl_FragCoord.x), int(gl_FragCoord.y), 3).x - 0.5) / 255.0, 1.0); }`;
  /* the stars, each a point: most are strewn along a band. tail: the same star as a line, drawn along the circle it moves on */
  const STAR = `out vec4 vC; out vec2 vS;
uniform vec4 uPx;      // half the height of the picture over the tangent of half its angle, how large, how bright, the share of sparks
int I;
vec4 show(vec3 d){ float z = dot(d, uF); if (z < 0.02) return vec4(2.0, 2.0, 2.0, 1.0); return vec4(dot(d, uR) / dot(uR, uR) / z, dot(d, uU) / dot(uU, uU) / z, 0.0, 1.0); }
void main(){
#ifdef TAIL
  I = gl_InstanceID; float along = float(gl_VertexID >> 1) / 12.0, side = float(gl_VertexID & 1) * 2.0 - 1.0;
#else
  I = gl_VertexID;
#endif
  vec3 a = h3(I, 1, 200), b = h3(I, 2, 201), c = h3(I, 3, 202), e = h3(I, 4, 203); float u = acos(1.0 - 2.0 * a.x), ph = a.y * TAU, tint = e.x < uPx.w ? 1.0 : 0.0, pace = 1.0, lit = 0.6; bool own = false;
  if (a.z < 0.74) { int L = b.x < 0.22 ? 0 : b.x < 0.62 ? 1 : 2, i = int(floor(u / ringOf(L))), j = int(b.y * float(manyOf(L))); Band q = band(L, i, j);
    if (q.lit > 0.02) { own = true; float x = b.z, g = (c.x + c.y + c.z - 1.5) * 1.3; u = q.u + g * q.w * (L == 2 ? 0.55 : 1.0) * mix(0.65, 1.35, x); ph = q.from + q.len * x; pace = paceOf(L, i); lit = 0.5 + 0.8 * q.lit; tint = q.tint > 0.8 ? 1.0 : mix(0.0, 0.75, smoothstep(0.45, 0.8, q.tint)) * step(0.35, e.x); } }
  ph += uClk.x * pace; vec3 h = h3(I, 5, 204); float big = pow(h.x, 34.0), size = 0.42 + 0.62 * h.y * h.y * h.y + 2.3 * big;
  float tw = 1.0 + (uHow.z + 0.9 * uClk.w) * sin(uClk.y * (1.5 + 6.0 * h.z) + h.y * 40.0); lit *= max(tw, 0.0) * (0.4 + 0.7 * h.y + 1.6 * big);
  vec3 cold = mix(vec3(0.72, 0.93, 1.0), mix(uBandA, vec3(1.0), 0.55), e.y), warm = mix(uSpark, vec3(1.0, 0.93, 0.8), 0.25 * e.y); vec3 d = dirOf(u, ph);
#ifdef TAIL
  float len = uTail.x * (0.3 + 1.1 * h.z * h.z), k = ph - len * along; vec3 p = dirOf(u, k), n = dirOf(u, k - 0.004); vec4 A = show(p), B = show(n);
  float asp = length(uU) / length(uR); vec2 w = (B.xy - A.xy) * vec2(1.0, asp); float l = length(w); w = l > 1e-7 ? w / l : vec2(0.0, 1.0); vec2 s = vec2(-w.y, w.x) * vec2(1.0, 1.0 / asp);
  float half_ = max(uPx.y * (0.35 + 0.35 * size), 0.6); A.xy += s * side * (half_ + 0.7) / uTail.z; gl_Position = A.x > 1.9 || p.y < -0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : A; vS = vec2(side * (half_ + 0.7), half_);
  float fade = pow(1.0 - along, 1.4) * min(1.0, uPx.y * (0.35 + 0.35 * size) / 0.6); vC = vec4(mix(cold, warm, tint) * lit * fade * uTail.y * uPx.z, 1.0); d = p;
#else
  float r = size * uPx.y, core = max(r, 0.62); gl_Position = show(d); if (d.y < 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); float halo = core * (2.6 + 5.0 * smoothstep(1.0, 3.2, size));
  gl_PointSize = 2.0 * halo + 1.0; vS = vec2(core, halo); vC = vec4(mix(cold, warm, tint) * lit * min(1.0, r * r / (core * core)) * uPx.z, smoothstep(0.95, 2.8, size));
#endif
  if (uHasLand > 0.5) vC.rgb *= 1.0 - textureLod(uLand, panoOf(d), 0.0).a; vC.rgb *= smoothstep(-0.005, 0.05, d.y);
}`;
  const STAR_FS = '#version 300 es\n' + `precision highp float; in vec4 vC; in vec2 vS; out vec4 o;
void main(){
#ifdef TAIL
  float k = clamp(vS.y + 0.5 - abs(vS.x), 0.0, 1.0); o = vec4(min(vC.rgb, 1.0) * k, 1.0);
#else
  float r = length(gl_PointCoord - 0.5) * (2.0 * vS.y + 1.0), q = r / vS.x, k = exp(-q * q * 1.1) * 1.35, end = clamp(1.0 - r / vS.y, 0.0, 1.0), h = end * end * (0.10 + 0.34 * vC.a) / (1.0 + 0.35 * q);
  o = vec4(min(mix(vC.rgb, vec3(dot(vC.rgb, vec3(0.34))) * 1.05, 0.55 * k * vC.a) * k + vC.rgb * h, 1.0), 1.0);
#endif
}`;
  const tail = t => t.replace('#version 300 es', '#version 300 es\n#define TAIL');

  function starView(gl, {makePass, draw3, bind, vao}) {
    let made = null, env = null; const more = [...NAMES, 'uPx'], starVS = '#version 300 es\n' + HEAD + STAR;
    const progs = () => made = made || {sky: makePass(VS, FS, more), dots: makePass(starVS, STAR_FS, more), tails: makePass(tail(starVS), tail(STAR_FS), more)};
    const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), turn = S => { const t = Math.max(0, Math.min(1, 0.5 - 0.75 * Math.cos(S.starC * 0.21))); return t * t * (3 - 2 * t); };      // (it stays a while with each)
    // where between the two night colours it is now
    const between = (P, S) => P.starshift > 0 ? turn(S) : 0;
    const tone = (P, S) => mix(P.starrgb[0], P.starrgb[1], between(P, S)).map(v => Math.min(1, v * (0.7 + 0.6 * P.starlow)));
    function set(U, P, S, land) {
      const a = P.starturn * Math.PI / 180, e = P.starup * Math.PI / 180, p = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)], A = [Math.cos(a), 0, Math.sin(a)], B = [p[1] * A[2] - p[2] * A[1], p[2] * A[0] - p[0] * A[2], p[0] * A[1] - p[1] * A[0]], loud = P.starhear || 0;
      gl.uniform3fv(U.uPole, p); gl.uniform3fv(U.uPoleA, A); gl.uniform3fv(U.uPoleB, B); ['uNightA', 'uNightB', 'uBandA', 'uBandB', 'uSpark'].forEach((k, i) => gl.uniform3fv(U[k], P.starrgb[i]));
      gl.uniform4f(U.uHow, P.starsway, P.starband, P.startwink, P.starlow); gl.uniform4f(U.uClk, S.starT * 0.02, S.clock, (S.low || 0) * loud, (S.high || 0) * loud); gl.uniform4f(U.uSee, 0, 0, 0, between(P, S));
      gl.uniform1f(U.uHasLand, land ? 1 : 0); gl.uniform1i(U.uLand, 3); bind(3, land || null); gl.uniform3fv(U.uLandC, tone(P, S).map(v => v * 0.42));
    }
    return {
      tone,
      // the sky all round, small, with every coarser size of it: what the scene is lit with. Gives the texture
      light(P, S) {
        const {sky} = progs();
        if (!env) { const tx = gl.createTexture(), fbo = gl.createFramebuffer(); bind(3, tx); gl.texStorage2D(gl.TEXTURE_2D, 7, gl.RGBA8, 64, 32); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tx, 0); env = {tx, fbo}; }
        gl.bindFramebuffer(gl.FRAMEBUFFER, env.fbo); gl.viewport(0, 0, 64, 32); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.colorMask(true, true, true, true); gl.bindVertexArray(vao);
        gl.useProgram(sky.prog); set(sky.U, P, S, null); gl.uniform1f(sky.U.uAll, 1); draw3(); bind(3, env.tx); gl.generateMipmap(gl.TEXTURE_2D); bind(3, null); return env.tx;
      },
      // into the picture that is bound. f, r, u: where the camera looks, and half the picture to the right and up; land: the scene's own painted sky, for the far land on it
      draw({P, S, f, r, u, w, h, land}) {
        const {sky, dots, tails} = progs(), use = p => { gl.useProgram(p.prog); set(p.U, P, S, land); gl.uniform3fv(p.U.uF, f); gl.uniform3fv(p.U.uR, r); gl.uniform3fv(p.U.uU, u); gl.uniform1f(p.U.uAll, 0); gl.uniform4f(p.U.uPx, 0, h / 1000 * P.starsize, P.starlit, P.starspark); };
        gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.BLEND); gl.bindVertexArray(vao); use(sky); draw3();
        const n = Math.round(200000 * P.starmany); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE, gl.ZERO, gl.ONE);
        if (P.startail > 0.001) { use(tails); gl.uniform4f(tails.U.uTail, P.startail * Math.PI / 180, 0.5, w / 2, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 26, Math.round(n * 0.2)); }
        if (n) { use(dots); gl.drawArrays(gl.POINTS, 0, n); }
        gl.disable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(true); bind(3, null);
      },
      drop() { if (env) { gl.deleteTexture(env.tx); gl.deleteFramebuffer(env.fbo); env = null; } },
    };
  }
  globalThis.SplatTide = Object.assign(globalThis.SplatTide || {}, {starView});
})();
