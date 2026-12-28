'use strict';
/* Neon Field, the scanner: thin sheets of light that run through the field (after Splat Tide's scan), and what they leave behind them.
 * A pass is planted where the camera stood when it began and runs its way from there; up to six at once, the oldest first. Everything a place does because
 * of the scanner (the line on it, the tubes that flare up, the rocks that rise) comes from how long ago each pass came by, so nothing is stored for any of it.
 * scRun() / NC.run() say how far along a pass's way a place lies: change both together. */
const NF_SCAN = `
uniform int uScN; uniform vec4 uScA[6], uScB[6], uScC[6]; uniform float uScF[6];   // A: where it began, kind (0 a sheet, 1 a ring, 2 turning like radar); B: which way it faces (radar: the angle it began at), 1 or -1: runs outward or inward; C: where its way begins, how long that is, how far it has come, how fast; F: brightness now
uniform vec4 uScL; uniform vec3 uScCol, uWkCol;                                    // L: width, how long a place takes to settle, in the haze, the soft light round it; the colour of what glows on
float scRun(int i, vec3 p, out float r) {
  vec3 v = p - uScA[i].xyz; float x; r = 1.0;
  if (uScA[i].w < .5) x = dot(v, uScB[i].xyz); else if (uScA[i].w < 1.5) x = length(v.xz); else { r = max(length(v.xz), .4); x = 6.2831853 * fract((atan(v.x, v.z) - uScB[i].x) / 6.2831853); }
  return uScB[i].w > 0.0 ? x - uScC[i].x : uScC[i].x + uScC[i].y - x;
}
float scLine(vec3 p, float px) {                    // the light of the sheets on a surface there; px: how long a pixel is on it
  float s = 0.0, r; for (int i = 0; i < uScN; i++) { float x = scRun(i, p, r); if (x < 0.0 || x > uScC[i].y) continue; float d = (uScC[i].z - x) * r, w = sqrt(uScL.x * uScL.x + px * px);
    s += uScF[i] * (exp(-d * d / (w * w)) * uScL.x / w + (d > 0.0 ? .3 * exp(-d / (uScL.x * 8.0)) : 0.0) + uScL.w * exp(-abs(d) * .9)); }
  return s;
}
float scAge(vec3 p, float late, float life) {       // how long ago it was lifted, -1: it lies. What is still in the air is not lifted again
  float loose = 1e9, on = -1.0, r; for (int i = 0; i < uScN; i++) { float x = scRun(i, p, r); if (x < 0.0 || x > uScC[i].y) continue; float a = (uScC[i].z - x) / uScC[i].w - late; if (a <= 0.0 || a > loose) continue; loose = a - life; on = a < life ? a : -1.0; }
  return on;
}
float scGlow(vec3 p) {                              // how much a place still glows
  float s = 0.0, r; for (int i = 0; i < uScN; i++) { float x = scRun(i, p, r); if (x < 0.0 || x > uScC[i].y) continue; float a = (uScC[i].z - x) / uScC[i].w / uScL.y; if (a > 0.0 && a < 1.0) s = max(s, smoothstep(0.0, .03, a) * (1.0 - a) * (1.0 - a) * smoothstep(0.0, .12, 1.0 - x / uScC[i].y)); }
  return s;
}
`;
const NF_SHEET = `
float scCut(vec3 q, float den, float t, float far) { return t > 0.0 && t < far ? (.10 + uScL.x * 4.0) / max(den, .10) * dens(q) * exp(-uThick * t - max(q.y, 0.0) * .28) * smoothstep(.15, 1.6, t) : 0.0; }
float scHaze(vec3 o, vec3 d, float far) {           // the sheets as they show in the haze along a line of sight
  float s = 0.0; for (int i = 0; i < uScN; i++) { vec4 A = uScA[i], C = uScC[i]; vec3 n = uScB[i].xyz, v = o - A.xyz; if (C.z > C.y) continue; float f = uScB[i].w > 0.0 ? C.x + C.z : C.x + C.y - C.z, k = 0.0;
    if (A.w < .5) { float e = dot(d, n), t = (f - dot(v, n)) / (abs(e) < 1e-4 ? 1e-4 : e); k = scCut(o + d * t, abs(e), t, far); }
    else if (A.w < 1.5) { float a = max(dot(d.xz, d.xz), 1e-5), b = dot(v.xz, d.xz), q = b * b - a * (dot(v.xz, v.xz) - f * f); if (q > 0.0) { q = sqrt(q); float t0 = (-b - q) / a, t1 = (-b + q) / a, e = q / max(f, .2); k = scCut(o + d * t0, e, t0, far) + scCut(o + d * t1, e, t1, far); } }
    else { float w = n.x + f; vec3 h = vec3(sin(w), 0.0, cos(w)); n = vec3(h.z, 0.0, -h.x); float l = max(length(d.xz), .05), e = dot(d, n) / l * uScB[i].w, w1 = .010 + uScL.x * .12, reach = (1.0 - exp(-uThick * far)) * .5 * (1.0 - exp(-far * .5));       // you stand in the sheet: it is a line, with what it leaves glowing behind it
      if (dot(d.xz, h.xz) > 0.0) k = (exp(-e * e / (w1 * w1)) * 1.6 + (e < 0.0 ? .30 * exp(e * 7.0) : 0.0)) * reach / uThick * .05 * dens(o + d * min(far, 5.0) * .7) * exp(-max(d.y, 0.0) * 1.5); }
    s += k * uScF[i]; }
  return s;
}
`;

const NC = { MOST: 6 };
{
  const TAU = Math.PI * 2, ss = (a, b, x) => { const q = Math.min(1, Math.max(0, (x - a) / (b - a))); return q * q * (3 - 2 * q); };
  /** Sends one off from the camera (F), late seconds after it should have begun. */
  NC.start = function (V, S, F, strength = 1, late = 0) {
    const l = Math.hypot(F.uFwd[0], F.uFwd[2]) || 1, f = [F.uFwd[0] / l, 0, F.uFwd[2] / l], q = { o: [F.uCam[0], S.lift || 0, F.uCam[2]], n: f, kind: 0, sign: 1, lo: 0, len: V.scanreach, secs: V.scansecs, t: late, s: strength, whole: false }, way = V.scanway;
    if (way === 'near' || way === 'in' || way === 'down' || way === 'left') q.sign = -1; if (V.scanmove === 'back' && S.scanNo & 1) q.sign = -q.sign;
    if (way === 'left' || way === 'right') { q.n = [f[2], 0, -f[0]]; q.lo = -q.len / 2; }
    else if (way === 'up' || way === 'down') { q.n = [0, 1, 0]; q.lo = -.5; q.len = V.roof > 0 ? V.roofh + .5 : Math.max(1.5, V.scanreach * .2); }
    else if (way === 'out' || way === 'in') q.kind = 1;
    else if (way === 'round') { q.kind = 2; q.n = [Math.atan2(f[0], f[2]) - Math.PI, 0, 0]; q.len = TAU; q.whole = V.scanon === 'auto' && !V.scanrest && V.scanmove !== 'back'; }
    S.scanNo++; if (S.scans.length >= NC.MOST) S.scans.shift(); S.scans.push(q); S.scanGo = { since: late, secs: q.secs };
  };
  NC.step = function (V, S, F, dt) {
    for (const q of S.scans) { q.t += dt; if (q.kind === 2) { q.o[0] = F.uCam[0]; q.o[2] = F.uCam[2]; } }         // radar turns round you
    if (S.scanGo) S.scanGo.since += dt;
    if (V.scan > 0 && V.scanon === 'auto' && F.uCam) { const g = S.scanGo, due = g ? g.since - g.secs - V.scanrest : 0; if (due >= 0) NC.start(V, S, F, 1, Math.min(due, .1)); }
    // one is forgotten when all it did is over, and what the next one did as well: a rock must not learn afterwards that it could have been lifted
    const over = (q) => q.t > q.secs + Math.max(V.wakelen * 1.3, V.scandark === 'near' ? V.scanafter : 0); while (S.scans.length && over(S.scans[0]) && (S.scans.length < 2 || over(S.scans[1]))) S.scans.shift();
  };
  const bright = (V, q) => { const u = q.t / q.secs; return u >= 1 ? 0 : q.s * (q.whole ? 1 : ss(0, Math.max(.02, V.scanfade * .25), u) * ss(0, Math.max(.02, V.scanfade), 1 - u)); };
  /** What the shaders want to know. */
  NC.pack = function (V, S, F) {
    const n = S.scans.length, A = F.uScA || (F.uScA = new Float32Array(24)), B = F.uScB || (F.uScB = new Float32Array(24)), C = F.uScC || (F.uScC = new Float32Array(24)), G = F.uScF || (F.uScF = new Float32Array(6));
    S.scans.forEach((q, i) => { A.set([...q.o, q.kind], i * 4); B.set([...q.n, q.sign], i * 4); C.set([q.lo, q.len, q.t / q.secs * q.len, q.len / q.secs], i * 4); G[i] = bright(V, q); });
    const c = NF.toLin(V.c_scan), w = NF.toLin(V.c_wake), on = V.scan > 0 ? V.scan : 1; F.uScN = n; F.uScL = [V.scanw * .01, V.wakelen, V.scanhaze, .03]; F.uScCol = c.map((x) => x * on); F.uWkCol = w.map((x) => x * V.wakeglow);
  };
  const run = NC.run = (q, x, y, z) => { const a = x - q.o[0], b = y - q.o[1], c = z - q.o[2]; q.r = 1; let e; if (q.kind === 0) e = a * q.n[0] + b * q.n[1] + c * q.n[2]; else if (q.kind === 1) e = Math.hypot(a, c); else { q.r = Math.max(Math.hypot(a, c), .4); e = NF.fract((Math.atan2(a, c) - q.n[0]) / TAU) * TAU; } return q.sign > 0 ? e - q.lo : q.lo + q.len - e; };
  const o = { flare: 0, dim: 1 };
  /** What a tube there does: how much it flares up, and what is left of its own light. */
  NC.tube = function (V, S, x, y, z) {
    let hot = 0, dusk = 0; const near = V.scandark === 'near', dim = V.scan > 0 ? V.scandim : 0;
    for (const q of S.scans) { const e = run(q, x, y, z); if (e < 0 || e > q.len) continue; const v = q.len / q.secs, age = q.t - e / v, d = age * v * q.r, f = q.s * ss(0, .12, 1 - e / q.len);
      hot = Math.max(hot, f * (age < 0 ? Math.exp(-d * d * 1.5) : Math.exp(-age * 4 / V.wakelen)));
      if (dim && near) dusk = Math.max(dusk, ss(0, .7, q.t) * (age < 0 ? 1 - ss(.4, 1, -age / V.scanahead) : 1 - ss(.3, 1, age / V.scanafter))); }
    o.flare = hot * V.scanflare; o.dim = 1 - dim * (near ? dusk : 1); return o;
  };
}
