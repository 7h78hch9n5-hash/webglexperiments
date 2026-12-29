/* Emitters · light.js: the solids and the shade kernel (buildSolid, buildShade): one lighting model for every particle.
   Text builders only: each takes the feature flags F and returns WGSL; nothing here keeps state. Loaded before field.js,
   which compiles them per emitter. (Indented as when they sat inside makeField.) */
'use strict';
  /* ------------------------------------------------------------ WGSL: shade kernel -------- */

  /* ------------------------------------------------------------ WGSL: the solids ----------- */
  // Real 3D bodies among the particles: grit, a few mid-sized pieces and the odd heavy block. Each has a place in the form
  // (or the cloud) on a spring, rides the air held back by its weight, feels every force and the shield, and tumbles:
  // faster bodies spin faster, a strike kicks them off-axis, heavy ones turn lazily. Their spin is remembered, so a hit changes it.
  const SOLID_MAIN = (F) => `
fn qrotS(v: vec3f, q: vec4f) -> vec3f { let t = cross(q.xyz, v) * 2.0; return v + t * q.w + cross(q.xyz, t); }
fn solBase(j: u32) -> f32 {                                     // its size class, in tenths of the form's size
  let r = rnd4(j * 0x2c1b3c6du + 0x9u);
  if (r.x < U.sol.w) { return 1.3 + 1.8 * pow(r.y, 1.6); }        // a heavy block
  if (r.x < U.sol.w + 0.042) { return 0.6 + 0.6 * r.y; }          // mid-sized
  return 0.17 + 0.4 * pow(r.y, 2.4);                              // grit
}
fn solHome(j: u32, big: bool) -> vec3f {
  let R = U.sShape.w; let r = rnd4(j * 0x9E3779B1u + 0x51u);
  ${on(F.field, `if (U.cld.x > 0.5) {                            // in the cloud; half the heavy blocks drift far off the focal plane, where they read as big soft shapes
    var h = cloudHome(j + 0x01000000u, 5u).xyz;
    if (big && rnd4(j + 77u).x < 0.5) { h.z = (1.3 + 2.1 * r.w) * select(-1.0, 1.0, r.z < 0.5) * U.fieldB.z; }
    return h;
  }`)}
  let z = r.x * 2.0 - 1.0; let th = r.y * 6.2831853; let sz = sqrt(max(0.0, 1.0 - z * z));
  var p = vec3f(sz * cos(th), sz * sin(th), z) * 1.3 * R;
  for (var k = 0; k < 6; k++) { p -= sdfN(p) * sdf(p); }
  let n = sdfN(p);
  if (r.z < U.sol3.y) { p -= n * R * 0.55 * r.w; } else { p += n * R * U.sol.z * (0.06 + r.w * r.w); }   // inside the form, or floating round it
  return p;
}
@compute @workgroup_size(64)
fn solidMain(@builtin(global_invocation_id) gid: vec3u) {
  let j = gid.x; if (f32(j) >= U.sol.x) { return; }
  gImpact = 0.0; gSpd = 1.0; gGripV = vec3f(0.0); gGripS = 0.0; gGripW = 0.0; gLineP = 0.0; gPaint = 0.0; gPaintK = 0.0;
  let R = U.sShape.w; let dt = U.time.x;
  var s = SOL[j];
  let base = solBase(j); let big = base > 1.25;
  let size = base * 0.1 * R * U.sol.y;
  let iw = mix(1.0, min(0.55 + pow(base / 0.28, 1.12), 9.0), U.sol3.z);
  var home = solHome(j, big);
  let rr = rnd4(j * 0x7feb352du + 0x3u);
  let mvm = U.sol7.x; let inF = rnd4(j * 0x9E3779B1u + 0x51u).z < U.sol3.y;
  if (mvm > 1.5) {                                               // its place moves: a slow wander (drifting homes) or a path of its own (an orbit with a bob)
    let t = U.time.y * U.sol7.y; let sd = rnd4(j * 0x51ed27u + 9u);
    var off = vec3f(0.0);
    if (mvm < 2.5) { off = vec3f(snoise(vec3f(sd.x * 40.0, t * 0.09, 1.7)), snoise(vec3f(sd.y * 40.0, t * 0.09, 7.3)), snoise(vec3f(sd.z * 40.0, t * 0.09, 13.1))) * 1.4; }
    else { let ax = normalize(sd.xyz - 0.5 + vec3f(1e-3)); let b1 = normalize(cross(ax, vec3f(0.31, 0.83, 0.46))); let b2 = cross(ax, b1);
      let a = t * mix(0.25, 0.7, sd.w) * select(-1.0, 1.0, sd.x < 0.5) + sd.w * 6.2831853;
      off = b1 * cos(a) + b2 * sin(a) + ax * 0.35 * sin(t * 0.5 * mix(0.6, 1.4, sd.y) + sd.z * 6.2831853); }
    ${F.field ? `home += off * U.fieldB.xyz * 0.3 * U.sol7.z;` : `let f0 = sdf(home); home += off * R * 0.45 * U.sol7.z;
    if (mvm < 2.5 && !inF) { for (var k = 0; k < 4; k++) { home -= sdfN(home) * (sdf(home) - f0); } }   // (one floating round the form slides over it, at its own height)`}
  }
  if (U.count.w > 0.5 || s.d.w < 0.5) {                          // a new one: at its place, at rest, turned any which way
    let u1 = rr.x; let u2 = rr.y * 6.2831853; let u3 = rr.z * 6.2831853; let a = sqrt(1.0 - u1); let b = sqrt(u1);
    s = SRec(vec4f(home, 0.0), vec4f(0.0, 0.0, 0.0, iw), vec4f(a * sin(u2), a * cos(u2), b * sin(u3), b * cos(u3)), vec4f(0.0, 0.0, 0.0, size), vec4f(0.0, rr.w, fract(rr.w * 91.7 + rr.x * 3.1), 1.0));
  }
  var p = s.p.xyz; var v = s.v.xyz; var heat = s.p.w;
  ${on(F.air, `v = mix(v, airAt(p), 1.0 - exp(-dt * U.sol2.w / iw));   // the air carries it, held back by its weight`)}
  if (mvm > 0.5 && mvm < 1.5) {                                  // RIDE THE FLOW: carried by the current the particles move in, as its weight allows
    let q = p * U.sFlow.z / R * 0.7 + U.sSeed.xyz; let flowT = U.time.z;
    var tgt = (curl(q * 0.5 + vec3f(0.0, 0.0, flowT * 0.02)) + curl(q * 1.25 + vec3f(flowT * 0.041, 13.1, 0.0)) * 0.35 * U.sFlow.y) * 0.12 * U.sFlow.x * R;
    ${F.field ? `tgt = tgt * U.fieldW.w + U.fieldW.xyz * R;` : `{ let nS = sdfN(p); let fS = sdf(p); tgt -= nS * dot(tgt, nS) * (1.0 - smoothstep(0.1 * R, 0.6 * R, abs(fS))); }   // near the skin, along it`}
    ${on(F.vol, `{ let g = textureSampleLevel(gridA, gridSmp, p / U.vGrid.x * 0.5 + 0.5, 0.0); tgt = mix(tgt, g.xyz, clamp(g.w * 2.0, 0.0, 1.0)); }   // inside: the smoke or the swarm itself`)}
    ${on(F.free, `{ let g = textureSampleLevel(gridC, gridSmp, p / U.vGrid2.x * 0.5 + 0.5, 0.0); tgt = mix(tgt, g.xyz, clamp(g.w * 2.0, 0.0, 1.0)); }`)}
    v = mix(v, tgt * U.sol7.y, 1.0 - exp(-dt * U.sol7.w * 2.0 / iw));
    ${F.field ? `{ let ex = max(abs(p) - U.fieldB.xyz, vec3f(0.0)) * sign(p); v -= ex * 3.0 * dt; }   // kept within the cloud, softly` : `{ let f = sdf(p); let nn = sdfN(p);
      if (inF) { if (f > -0.05 * R) { v -= nn * (f + 0.05 * R) * 4.0 * dt; } }
      else { let hi = R * (U.sol.z * 1.1 + 0.15); if (f > hi) { v -= nn * (f - hi) * 3.0 * dt; } } }`}
  } else {
    v += (home - p) * U.sol3.x * dt / sqrt(iw);                  // the spring to its place
  }
  var n = vec3f(0.0, 1.0, 0.0);
  ${F.field ? '' : 'n = sdfN(p);'}
  v = wtF(v, forces(p, n, v, dt, rr), iw);
  v *= exp(-0.35 * dt);
  let sp = length(v); if (sp > 26.0 * R) { v *= 26.0 * R / sp; }
  if (!(sp < 1e5)) { v = vec3f(0.0); }
  p += v * dt;
  ${F.field ? '' : `if (rnd4(j * 0x9E3779B1u + 0x51u).z >= U.sol3.y) {   // one that floats round the form: its skin is a wall
    let f = sdf(p); let nn = sdfN(p);
    if (f < size * 0.6) { p += nn * (size * 0.6 - f); let vn = dot(v, nn); if (vn < 0.0) { v -= nn * vn * 1.3; } }
  }`}
  if (!(dot(p, p) < 1e8)) { p = home; v = vec3f(0.0); }
  var w = s.w.xyz; let sd = s.d.z;
  let sax = normalize(vec3f(fract(sd * 53.3), fract(sd * 71.9), fract(sd * 29.7)) - 0.5 + 1e-3);
  let cruise = sax * mix(0.35, 1.9, fract(sd * 11.3)) * U.sol2.z * (length(v) / max(R, 1e-3) * 0.85 + 0.3) / sqrt(iw);
  w = mix(w, cruise, 1.0 - exp(-dt * 1.4));
  w += cross(normalize(v + vec3f(1e-4, 2e-4, 0.0)), sax) * gImpact * 3.2 / iw;   // a strike from the shield or a Part force kicks it off-axis
  w *= min(1.0, 22.0 / max(length(w), 1e-4));
  var q = s.q; let hw = w * dt * 0.5;
  q = normalize(q + vec4f(hw * q.w + cross(hw, q.xyz), -dot(hw, q.xyz)));
  heat = max(heat * exp(-dt * 1.7), min(gImpact * U.shld2.y * 0.12, 1.0));
  SOL[j] = SRec(vec4f(p, heat), vec4f(v, iw), q, vec4f(w, size), vec4f(s.d.xyz, 1.0));
}`;
  const buildSolid = (F) => buildSim(F) + SOLID_MAIN(F);
  const buildShade = (F) => WGSL_COMMON + WGSL_SHADE_IO + PEASE + TN + `
// SHADOWS. The opacity map: how much the light has passed through, in up to 8 depth layers (two textures), round this emitter.
fn opacity8(A: vec4f, B: vec4f, dl: f32) -> f32 {
  let R = U.sLook2.y; let N = U.shQ.y; let w = 1.6 * R / N;
  var v = array<f32, 8>(A.x, A.y, A.z, A.w, B.x, B.y, B.z, B.w);
  let s = clamp((dl + R) / w, 0.0, N + 1.0);
  if (s < 1.0) { return v[0] * s; }
  let k = u32(s); if (f32(k) >= N) { return v[u32(N) - 1u]; }
  return mix(v[k - 1u], v[k], s - f32(k));
}
fn opAt(uv: vec2f, dl: f32) -> f32 { return opacity8(textureSampleLevel(shadowTex, shadowSmp, uv, 0.0), textureSampleLevel(shadowTex2, shadowSmp, uv, 0.0), dl); }
// The solids' depth map: their real shapes, seen from the key. Filtered over a disc of taps, turned per pixel, so the edge is soft but true.
fn solidVis(wp: vec3f, uv: vec2f, seed: vec2f) -> f32 {
  if (any(uv <= vec2f(0.0)) || any(uv >= vec2f(1.0))) { return 1.0; }
  let z = -dot(wp - U.shC.xyz, U.lightDir.xyz) / (2.0 * U.shZ.x) + 0.5 - 0.0015;
  let n = max(i32(U.shQ.z), 1); let r = U.shZ.y * (1.2 + U.lScat.z * 14.0);
  let phi = fract(52.9829189 * fract(dot(seed, vec2f(0.06711056, 0.00583715)))) * 6.2831853;
  var sum = 0.0;
  for (var k = 0; k < n; k++) {
    let rr = sqrt((f32(k) + 0.5) / f32(n)); let th = f32(k) * 2.39996323 + phi;
    sum += textureSampleCompareLevel(solidDepth, shadowCmp, uv + vec2f(cos(th), sin(th)) * rr * r, z);
  }
  return sum / f32(n);
}

${on(F.bolt, `var<private> gBoltRaw: vec3f = vec3f(0.0);
var<private> gBoltD2: f32 = 1e9;
// the nearest segment of a bolt: (distance² in widths, thinner for branches; branch weight; path order); the plain offset is kept for its light
fn boltNear(p: vec3f, row: u32, segs: f32, prog: f32, w2: f32) -> vec3f {
  var best = 1e9; var bw = 0.0; var bo = 0.0; gBoltD2 = 1e9;
  for (var k = 0u; k < 48u; k++) {
    if (f32(k) >= segs) { break; }
    let A = LN[${TABLE_BOLT}u + row + k * 2u];
    if (A.w <= prog) {
      let B = LN[${TABLE_BOLT}u + row + k * 2u + 1u]; let ab = B.xyz - A.xyz;
      let t = clamp(dot(p - A.xyz, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
      let d = p - A.xyz - ab * t; let dd = dot(d, d); let q = dd / (w2 * B.w * B.w);
      if (q < best) { best = q; bw = B.w; bo = A.w; }
      if (dd < gBoltD2) { gBoltD2 = dd; gBoltRaw = d; }
    }
  }
  return vec3f(best, bw, bo);
}
// afterglow: particles near a bolt's path stay charged and sparkle for a while after it has gone
fn afterglow(q: f32, amt: f32, salt: f32, r2: vec2f, rnd: f32) -> vec3f {
  let x = sqrt(q) / max(U.bBolt2.w, 1e-3);
  if (x >= 1.0) { return vec3f(0.0); }
  let nr = pow(1.0 - x, U.bCol.w) * smoothstep(1.0, 0.85, x);
  let t = U.bMisc.y * 7.0 * (0.7 + 0.6 * rnd) + rnd * 53.0 + salt * 11.0; let cyc = floor(t); let fr = t - cyc;
  let hit = step(hash12(r2 * 733.0 + cyc * 1.73 + salt), nr * amt * 0.45);
  return U.bCol.rgb * (hit * smoothstep(0.0, 0.05, fr) * exp(-fr * 9.0) * 2.5 + (1.0 - smoothstep(0.0, 1.0, q)) * amt * amt * 0.3);
}`)}
${on(F.lgrid, `
// THE LIGHT GRID: how crowded each place is (and the light bounced there), smoothed over its neighbours
fn lgAt(q: vec3f) -> vec4f {                                // outside the grid there is open air: nothing to block or bounce light
  let u = toScene(q) / U.lgBox.x * 0.5 + 0.5; let e = max(max(abs(u.x - 0.5), abs(u.y - 0.5)), abs(u.z - 0.5));
  return textureSampleLevel(lightGrid, shadowSmp, u, 0.0) * (1.0 - smoothstep(0.47, 0.5, e));
}
// how much light gets from q0 to q1 through the cloud (shape space), starting a cell out so a particle does not shadow itself
fn lgPass(q0: vec3f, q1: vec3f, jit: f32) -> f32 {
  let d = q1 - q0; let len = length(d); let cell = U.lgBox.x * 2.0 / ${LG}.0;
  if (len < cell * 1.5) { return 1.0; }
  let t0 = cell * 1.2 / len; var s = 0.0;
  for (var k = 0; k < 10; k++) { let t = t0 + (1.0 - t0) * (f32(k) + jit) / 10.0; s += lgAt(q0 + d * t).w; }
  return exp(-s * (1.0 - t0) * len / 10.0 / U.sShape.w * U.lgBox.z);
}`)}
${on(F.scat, `
// forward scattering (Henyey-Greenstein, against an even spread): dust and smoke blaze when the light is behind them
fn hgK(c: f32) -> f32 { let g = U.lScat.x; let b = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / max(b * sqrt(b), 1e-4); }`)}
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u32(U.count.x)) { return; }
  { let cz = U.viewProj * (U.model * vec4f(GS[i].a.xyz, 1.0)); DZ[i] = select(0.0, cz.z / cz.w, cz.w > 1e-4); }
  let st = PS[i]; let ge = GS[i];
  let cls = floor(ge.d.z + 0.01); let isPin = cls > 0.5 && cls < 1.5; let isVol = cls > 1.5 && cls < 2.5; let isLine = cls > 2.5 && cls < 3.5; let isB = fract(ge.d.z) > 0.25;
  ${on(F.lane, `if (cls > 3.5) {
    let PRt = U.viewport.z; let off = DRec(vec4f(0.0, 0.0, -1.0, 0.0), vec4f(0.0), vec4f(1.0, 0.0, 0.0, 0.0));
    if (cls < 4.5) {                                            // a thread: a hair-thin capsule from one lane to the next
      let A = U.viewProj * (U.model * vec4f(ge.a.xyz, 1.0)); let B = U.viewProj * (U.model * vec4f(ge.b.xyz, 1.0));
      let un = U.lRef.y; let dm = (A.w + B.w) * 0.5 / un;
      let cc = abs(dm - U.tDof.x / un) * U.tDof.y * 4.0;        // a line cannot blur, so out-of-focus threads just thin out
      let al = U.lThread.x * ge.c.w * 0.5 * exp(-U.lRef.z * abs(dm - U.lRef2.x / un)) / (1.0 + cc * cc * 0.6);
      if (A.w < 0.05 * un || B.w < 0.05 * un || al < 0.0005) { DS[i] = off; return; }
      let a2 = A.xy / A.w; let b2 = B.xy / B.w; let dv = (b2 - a2) * 0.5 * U.viewport.xy; let ln = length(dv);
      if (ln > 900.0 * PRt) { DS[i] = off; return; }
      DS[i] = DRec(vec4f((a2 + b2) * 0.5, 1.0, 1.0), vec4f(mix(U.lCol[1].rgb, U.lCol[2].rgb, ge.a.w), al), vec4f(select(vec2f(1.0, 0.0), dv / max(ln, 1e-4), ln > 1e-3), ln * 0.5, 0.0));
    } else if (cls > 5.5) {                                     // an emitted spark: a soft dot that fades from its birth colour as it dies
      let cpe = U.viewProj * (U.model * vec4f(ge.a.xyz, 1.0));
      if (cpe.w < 0.05 || ge.c.w < 0.003) { DS[i] = off; return; }
      let sz = U.size.x * PRt * U.sEmP2.y * ge.d.y * 4.0 / cpe.w;
      let al = ge.c.w * min(1.0, sz);
      DS[i] = DRec(vec4f(cpe.xy / cpe.w, max(sz, 1.5) * 0.5 + 0.5, 2.0), vec4f(mix(U.sEmHot.rgb, U.sEmCol.rgb, ge.d.x), al), vec4f(1.0, 0.0, 0.0, 0.0));
    } else {                                                    // a mote: invisible in focus, a flat disc far in front of it or behind
      let cpm = U.viewProj * (U.model * vec4f(ge.a.xyz, 1.0));
      let un = U.lRef.y; let dm = cpm.w / un; let uPx = U.viewport.y / 900.0;
      if (dm < 0.2) { DS[i] = off; return; }
      let coc = abs(dm - U.tDof.x / un) / max(dm, 0.2) * U.lMote.x * 55.0 * uPx;
      let msz = clamp(coc, 2.0, 220.0 * uPx);
      let al = U.lThread.w * 0.07 * smoothstep(7.0, 30.0, coc / uPx) * smoothstep(0.3, 0.8, dm) * ge.c.w * (msz / max(coc, 2.0));
      if (al < 0.0004) { DS[i] = off; return; }
      DS[i] = DRec(vec4f(cpm.xy / cpm.w, msz * 0.5, 3.0), vec4f(mix(U.lCol[1].rgb, U.lCol[2].rgb, ge.d.x), al), vec4f(1.0, 0.0, 0.0, 0.0));
    }
    return;
  }`)}
  let life = clamp(st.b.w, 0.0, 1.0);
  var fade = select(smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.97, 1.0, life)), 1.0, cls > 0.5);
  ${on(F.emitM, `if (cls < 0.5) { let E3 = U.sEmitM3; fade = select(1.0, smoothstep(0.0, E3.x, life), E3.x > 0.001) * select(1.0, 1.0 - smoothstep(1.0 - E3.y, 1.0, life), E3.y > 0.001); }   // emit: its own fade out on death (and fade in at birth)`)}
  let prev = DS[i].a;
  if (fade < 0.003) { DS[i] = DRec(vec4f(0.0, 0.0, -1.0, 0.0), vec4f(0.0), vec4f(1.0, 0.0, 0.0, 0.0)); return; }
  let ra = rnd4(i + 0x2545f491u);
  let aRand = ra.x;
  let aRef = vec2f(f32(i % 1024u) + 0.5, f32(i / 1024u) + 0.5) / 1024.0;
  let Rs = U.sShape.w;
  ${on(F.lane, `if (isLine && U.lRef.x > 0.5) {
    // a line particle drawn Slipstream's way: a soft additive dot, its size and focus worked out in sheet units
    let cpl = U.viewProj * (U.model * vec4f(ge.a.xyz, 1.0));
    let un = U.lRef.y; let depth = cpl.w / un; let uPx = U.viewport.y / 900.0; let cd = U.lRef2.x / un;
    let rA = rnd4(i + 0x9e3779b9u).x; let pu = ge.a.w;
    let sr = rnd4(i).z;
    let s1 = min(U.size.x * mix(1.0, 0.35 + 1.5 * sr * sr, U.size.z) * (1.0 + pu * U.lPulse.x * 0.35) * uPx * cd / max(depth, 0.05), max(U.size.x * U.viewport.z * U.tAtmoK.y, 1.0));   // (Close-up size: how big one near the lens may grow)
    let s0 = max(s1, 1.0);
    var al = U.size.y * ge.c.w * min(s1 * s1, 1.0) * exp(-U.lRef.z * abs(depth - cd));
    al *= 1.0 - U.fog.z * smoothstep(U.fog.x, U.fog.y, cpl.w);   // the scene's fog fades the currents too
    let coc = abs(depth - U.tDof.x / un) * U.tDof.y * 4.0 * uPx; let sF = min(s0 + coc, 64.0 * max(uPx, 1.0));
    al *= s0 * s0 / (sF * sF) * mix(1.0, 1.6, clamp(coc / 6.0, 0.0, 1.0));
    let tt = ge.d.x - 2.0 * step(1.5, ge.d.x);
    var lc = select(mix(U.lCol[1].rgb, U.lCol[2].rgb, tt * 2.0 - 1.0), mix(U.lCol[0].rgb, U.lCol[1].rgb, tt * 2.0), tt < 0.5);
    lc = mix(lc, U.lPulseCol.rgb, clamp(pu * U.lPulse2.y, 0.0, 1.0));
    lc = mix(lc, U.lSpark.rgb, U.lLook2.z * smoothstep(0.93, 1.0, rA));
    if (al < 0.0006 || depth < 0.05) { DS[i] = DRec(vec4f(0.0, 0.0, -1.0, 0.0), vec4f(0.0), vec4f(1.0, 0.0, 0.0, 0.0)); return; }
    // Softness: at 100% Slipstream's own very soft dot; lower, a disc whose edge hardens to a clean cut at 0 (as bright overall as the soft dot)
    let sw = U.size.w; let rL = sF * 0.5;
    if (sw > 0.995) { DS[i] = DRec(vec4f(cpl.xy / cpl.w, rL, 2.0), vec4f(lc, al), vec4f(1.0, 0.0, 0.0, 0.0)); }
    else { DS[i] = DRec(vec4f(cpl.xy / cpl.w, rL, clamp(max(sw, 0.3 / rL), 0.0, 1.0)), vec4f(lc, al * 0.333 / (1.0 - 0.6 * sw)), vec4f(1.0, 0.0, 0.0, 0.0)); }
    return;
  }`)}
  let p = ge.a.xyz; let hgt = ge.a.w; var nObj = ge.b.xyz; let colK = ge.b.w; let nBase = ge.c.xyz; let hg = ge.c.w;
  let crust = ge.d.x; let rip = ge.d.y; let hd = max(ge.d.w, 0.0); let heat = hd % 4.0; let pq = floor(hd / 4.0); let paint = (pq % 256.0) / 255.0; let paintK = i32(min(floor(pq / 256.0), 15.0)); let vel = st.b.xyz;
  var formK = select(1.0, clamp(length(nObj), 0.0, 1.0) * U.vFill.w, isVol);   // a cloud is only shaded where its density has a slope
  if (!isVol && !isLine) { formK *= 1.0 - smoothstep(0.25, 0.7, abs(hgt) / max(Rs, 1e-4)); }   // [one light 2026-12-19] thrown or dragged far off its shape (a quarter of its size and more), it is no longer a side of that shape
  if (U.nNode.y > 0.0 && !isVol && rnd4(i + 0x68bc21ebu).w < U.nNode.y) { formK = ${F.ofree ? '0.55' : '1.0'}; }   // [lit 2026-12-15] Around it: shaded by the shell they sit on (was flat: lit the same from every side); smoke and swarms a little softer
  ${on(F.field, `if (U.cld.x > 0.5) {                          // the Cloud: each particle takes the face of the veil it sits on, so key and rim model the veils
    let cn = cloudN(p / Rs); let cl = length(cn);
    if (cl > 1e-4) { nObj = cn / cl; formK = mix(0.3, 0.85, cloudSheet(p / Rs)); } else { formK = 0.0; }
  } else { formK = 0.0; }                                        // the open field without veils has no surface to face the light`)}
  ${on(F.emitM, `formK = 0.0;                                                    // emitted particles fly free of the form: lit as a cloud`)}   // the outer layer floats free of the surface: lit from whichever side the light is
  let m3 = mat3x3f(U.model[0].xyz, U.model[1].xyz, U.model[2].xyz);
  let wp = (U.model * vec4f(p, 1.0)).xyz;
  let vl = length(vel);
  let fib = select(0.0, 1.0, cls < 0.5);                         // flowing particles are lit as fibres along their travel; pinned ones as a surface
  let T = normalize(m3 * select(vec3f(0.0, 1.0, 0.0), vel / max(vl, 1e-9), vl > 1e-6));
  var N = normalize(m3 * nObj); let NB = normalize(m3 * nBase);
  let Vv = normalize(U.camPos.xyz - wp);
  ${on(F.field, `if (U.cld.x > 0.5 && dot(N, Vv) < 0.0) { N = -N; }   // a veil has two faces: the one toward the eye`)}
  var L = U.lightDir.xyz;
  var key = U.keyCol.rgb; let ambient = U.keyCol.w;
  if (U.keySpot.w > 0.5) {                                     // the key as a spotlight: from where it stands, a cone that fades at its edge, dimming with distance
    let dl = U.keySpot.xyz - wp; let dd = max(length(dl), 1e-3); L = dl / dd;
    let cone = smoothstep(U.keySpot2.x, U.keySpot2.y, dot(L, U.lightDir.xyz));
    let fallD = pow(U.keySpot2.w / dd, 2.0 * U.keySpot2.z);
    key *= cone * min(fallD, 4.0);
  }

  let outerP = U.nNode.y > 0.0 && !isVol && rnd4(i + 0x68bc21ebu).w < U.nNode.y;   // the outer layer
  var lit = 1.0;
  ${on(F.shadow, `{
    let wc = wp - U.shC.xyz; let dl = -dot(wc, L);              // (this emitter's own map, centred on it)
    let suv = vec2f(dot(wc, U.sLightX.xyz) * 0.5 + 0.5, 0.5 - dot(wc, U.sLightY.xyz) * 0.5);
    var od = opAt(suv, dl - U.shZ.z);
    if (U.lScat.z > 0.01) {                                   // a soft key light: its shadow edges blur, as from a bigger source
      let r = U.lScat.z * 0.025 * clamp(U.shZ.y * 512.0, 0.35, 1.0);
      let dg = dl - U.shZ.z; od = (od + opAt(suv + vec2f(r, 0.0), dg) + opAt(suv - vec2f(r, 0.0), dg) + opAt(suv + vec2f(0.0, r), dg) + opAt(suv - vec2f(0.0, r), dg)) / 5.0;
    }
    // beyond the map (as the outer layer is) nothing shadows it; the shadow fades out softly towards the map's edges so nothing pops as it crosses
    let edge = min(min(suv.x, 1.0 - suv.x), min(suv.y, 1.0 - suv.y));
    let inK = smoothstep(0.0, 0.08, edge) * (1.0 - smoothstep(0.85, 1.25, dl / max(U.sLook2.y, 1e-4)) * select(1.0, 0.0, outerP));   // behind the shape, its shadow reaches the outer layer however far
    lit = mix(1.0, mix(1.0, exp(-od * U.sLook.z), U.sLook.y), inK);
    ${on(F.sdepth, `if (U.shQ.w > 0.5) { lit *= mix(1.0, solidVis(wp, suv, vec2f(f32(i % 4096u), f32(i / 4096u))), U.sLook.y); }   // the solids' real shadows`)}
    lit = mix(1.0, lit, U.eMask.w);                             // (an emitter can be set not to take the shadow map's shadows)
  }`)}
  /* [one light 2026-12-19] ONE RULE for what a particle faces: its own surface as far as it has one (formK so far: 1 on a shape, less on
     a cloud's veils or round a shape, 0 flying free), and for the rest the mass round it, wherever that mass has a clear outside.
     Form from the mass raises the mass's share on shapes too (a sheet dragged far from the shape it started on). */
  let massK = max(U.vPop2.w, 1.0 - formK);
  ${on(F.lgrid, `if (massK > 0.001) {                        // [silk 2026-12-17] form from the mass: the particle faces the way the crowd round it thins out
    let h = U.lgBox.x * 2.0 / ${LG}.0 * 1.5; let c0 = lgAt(p).w;   // (the light grid's crowding, a cell and a half to each side), whatever shape it started on
    let g = vec3f(lgAt(p + vec3f(h, 0.0, 0.0)).w - lgAt(p - vec3f(h, 0.0, 0.0)).w, lgAt(p + vec3f(0.0, h, 0.0)).w - lgAt(p - vec3f(0.0, h, 0.0)).w, lgAt(p + vec3f(0.0, 0.0, h)).w - lgAt(p - vec3f(0.0, 0.0, h)).w);
    let gl = length(g);
    if (gl > 1e-6) { let wM = massK * smoothstep(0.08, 0.5, gl / (c0 + 0.15)); N = normalize(mix(N, normalize(m3 * (-g / gl)), wM)); formK = mix(formK, 1.0, wM); }   // (deep inside, where it is as crowded all round, it keeps its own) [2026-12-18] and where the mass gives the facing, the light models it fully: a Cloud, or anything else lit flat, was left at its even grey
  }`)}
  var facing = clamp((dot(N, L) + U.sLook.x) / (1.0 + U.sLook.x), 0.0, 1.0);
  facing *= facing;
  let TL = dot(T, L);
  let diff = mix(1.0, sqrt(max(0.0, 1.0 - TL * TL)), fib);
  let H = normalize(L + Vv);
  let TH = dot(T, H);
  let spec = pow(sqrt(max(0.0, 1.0 - TH * TH)), mix(48.0, 6.0, U.lScat.z)) * fib * mix(1.0, 0.35, U.lScat.z);   // a softer (bigger) light spreads its highlight
  let shade = mix(0.48, mix(diff, 1.0, 0.3) * facing, U.look.x * formK);

  // colour: one particle colour, tinted by the height of the relief where that is asked for
  let ht = smoothstep(-U.look.z, U.look.z, hg);
  var albedo = mix(select(U.sCol.rgb, U.vPopCol.rgb, isB), mix(U.tLow.rgb, U.tHigh.rgb, ht), U.look.y) * (0.85 + aRand * 0.3);
  if (U.pCol.x > 0.5 && !isB) {                               // colour by: the same gradient the lines use, for every particle
    let m = U.pCol.x; var tc = aRand;
    if (m > 5.5) { tc = ht; }
    else if (m > 4.5) { tc = clamp(vl / max(U.vFastP.x * 2.0, 1e-3), 0.0, 1.0); }
    else if (m > 3.5) { tc = clamp(length(p) / (Rs * 1.8), 0.0, 1.0); }
    else if (m > 2.5) { tc = p.y / (Rs * 2.0) + 0.5; }
    else if (m > 1.5) { let cpd = U.viewProj * (U.model * vec4f(p, 1.0)); tc = (cpd.w - U.tDof.x) / (2.0 * Rs) + 0.5; }
    tc = (tc - 0.5) * U.lCol[1].w + 0.5 + U.lCol[2].w + (aRand - 0.5) * U.lSpark.w;
    tc = 1.0 - abs(1.0 - (tc - 2.0 * floor(tc * 0.5)));
    albedo = select(mix(U.lCol[1].rgb, U.lCol[2].rgb, tc * 2.0 - 1.0), mix(U.lCol[0].rgb, U.lCol[1].rgb, tc * 2.0), tc < 0.5) * (0.85 + aRand * 0.3);
  }
  if (U.vFast.w > 0.001) { albedo = mix(albedo, U.vFast.rgb, U.vFast.w * smoothstep(0.0, U.vFastP.x, vl)); }   // fast particles take their own colour
  if (heat > 0.002) { albedo = mix(albedo, U.vHotCol.rgb, clamp(heat * U.vHeat2.y * 1.5, 0.0, 1.0)); }
  if (paint > 0.004) { albedo = mix(albedo, U.fnC[paintK].rgb, smoothstep(0.0, 0.45, paint)); }   // painted by a force: its colour, fading
  var ramp = vec3f(0.0); var lnA = 1.0;
  if (isLine) {                                               // a line particle has its own colours: deep to bright, the pulse's tint, bright highlights
    let hl = step(1.5, crust); let t = crust - 2.0 * hl;
    ramp = select(mix(U.lCol[1].rgb, U.lCol[2].rgb, t * 2.0 - 1.0), mix(U.lCol[0].rgb, U.lCol[1].rgb, t * 2.0), t < 0.5);
    ramp = mix(ramp, U.lPulseCol.rgb, clamp(hgt * U.lPulse2.y, 0.0, 1.0));
    ramp = mix(ramp, U.lSpark.rgb, U.lLook2.z * hl);
    albedo = ramp; lnA = clamp(hg, 0.0, 1.0);
  }
  let pO = p; let jit = fract(aRand * 7.31 + U.time.y * 0.61);   // (shape space; a little jitter so the steps through the grid never band)
  let soft = (rnd4(i + 0x7f4a7c15u).xyz - 0.5) * 2.0 * U.lScat.w * U.sShape.w;   // a point on a light of some size: soft shadows, particle by particle
  var ao = 1.0; var lgHere = vec4f(0.0);${on(F.smk, ' var smkP = 1.0;')}
  ${on(F.smk, `{ let u = toScene(pO) / U.flBox.x * 0.5 + 0.5;                 // the smoke between this particle and the lights
    if (all(u > vec3f(0.0)) && all(u < vec3f(1.0))) { let k = mix(vec2f(1.0), textureSampleLevel(smokeK, shadowSmp, u, 0.0).xy, min(U.smR.z, 1.0)); lit *= k.x; smkP = k.y; } }`)}
  ${on(F.lgrid, `lgHere = lgAt(pO);
  ao = 1.0 / (1.0 + max(lgHere.w - 0.35, 0.0) * U.lgBox.w);   // occlusion: deep in a crowd, less of the surroundings reaches it
  if (U.lgP.z > 0.5) { lit *= lgPass(pO, pO + transpose(m3) * L * U.sShape.w * 3.0, jit); }   // the key light through the cloud, where it has no shadow map`)}
  var col = albedo * (ambient * ao + 2.1 * shade * lit * key);
  ${on(F.lgrid, `col += albedo * lgHere.rgb * ao;              // light bounced off the cloud last frame`)}
  ${on(F.sky, `col += albedo * mix(U.skyBot.rgb, U.skyTop.rgb, clamp(mix(N.y, NB.y, 0.5) * 0.5 + 0.5, 0.0, 1.0)) * U.skyTop.w * ao;   // sky above, ground below`)}
  ${on(F.scat, `col += albedo * key * lit * hgK(dot(-L, Vv)) * U.lScat.y * 0.35;   // light passing through, scattered toward the eye`)}
  col += key * spec * 0.4 * U.sLook.w * lit * facing;
  if (colK > 0.0) { col = mix(col, U.tColCol.rgb * (ambient + dot(key, vec3f(0.333))), 0.6) * U.tColCol.w * (0.6 + 0.8 * aRand); }
  if (isLine) { col = mix(ramp, col, U.lLook2.w); }           // a line glows by itself unless Lit puts it under the key light; everything added below still lands on it
  // Globe light: the far side dimmed so the form reads as solid, and a day side and a night side
  if (U.look.w > 0.001) { col *= mix(1.0, smoothstep(-0.35, 0.15, dot(NB, Vv)), U.look.w); }
  if (U.tRim.z > 0.001) { col *= mix(1.0, 0.04 + 0.96 * smoothstep(-U.tRim.w, U.tRim.w, dot(NB, L)), U.tRim.z); }
  // Rim: a light behind the form that only catches its silhouette (and the columns best of all)
  {
    let Nr = normalize(mix(N, NB, 0.4));
    let rimF = pow(max(0.0, 1.0 - abs(dot(Nr, Vv))), U.rimCol.w) * smoothstep(-0.3, 0.7, dot(Nr, U.rimDir.xyz));
    let tr = dot(T, U.rimDir.xyz);
    col += U.rimCol.rgb * mix(vec3f(1.0), albedo, 0.5) * rimF * mix(1.0, 0.4 + 0.6 * sqrt(max(0.0, 1.0 - tr * tr)), fib) * select(1.0, 1.4, colK > 0.0);
  }
  ${on(F.lights, `{                                           // floating lights: point lights, fibre-shaded like the key
    let nl = select(0, i32(U.sFLP.x), U.eMask.y > 0.5); let r2 = U.sFLP.y * U.sFLP.y;   // (an emitter can be left unlit by the floating lights)
    for (var k = 0; k < nl; k++) {
      let Lp = U.sFL[k]; let dl = Lp.xyz - wp; let dd = dot(dl, dl);
      if (dd < 9.0 * r2 && abs(Lp.w) > 0.001) {
        var att = abs(Lp.w) * r2 / (r2 + 4.0 * dd) * (1.0 - dd / (9.0 * r2))${on(F.smk, ' * smkP')};
        let Ll = dl * inverseSqrt(dd + 1e-5);
        ${on(F.lgrid, `att *= lgPass(pO, transpose(m3) * Lp.xyz - eRT(U.eOff.xyz) + soft, jit);`)}
        ${on(F.scat, `col += U.sFLC[k].rgb * att * albedo * hgK(dot(-Ll, Vv)) * U.lScat.y * 0.35;`)}
        let tl = dot(T, Ll);
        let df = mix(0.65, sqrt(max(0.0, 1.0 - tl * tl)), fib);
        var fc = clamp((dot(N, Ll) + 0.35) / 1.35, 0.0, 1.0);
        if (Lp.w < 0.0) { fc = mix(clamp((0.35 - dot(N, Ll)) / 1.35, 0.0, 1.0), 1.0, U.vShake.w); }          // one inside the shape glows through the skin
        fc = mix(1.0, fc, formK);
        let Hl = normalize(Ll + Vv);
        let th = dot(T, Hl);
        let sp = pow(sqrt(max(0.0, 1.0 - th * th)), 32.0) * fib;
        col += U.sFLC[k].rgb * att * fc * (albedo * (0.35 + df) * 1.3 + sp * 0.6 * U.sLook.w);
      }
    }
  }`)}
  var emb = 0.0; var popG = 0.0; var popE = vec3f(0.0); var spdE = vec3f(0.0);
  ${on(F.spd, `let spdK = smoothstep(0.6, 1.6, vl / max(U.vFastP.x, 1e-4));   // [speed glow 2026-12-19] how far past Fast means this particle is`)}
  if (U.vPop.x > 0.001 && (U.vPop2.x > 0.001 || U.vPop2.y > 0.001)) {   // the second kind can shine by itself and light the others (a soft wash, as the embers' light is)
    if (isB) {                                                // [emissive 2026-12-16] a lamp, not a lit thing: its own shading fades out, the colour goes well past white-level so Bloom and Glow catch it, a hot core at high glow
      let g = U.vPop2.x * (0.7 + 0.6 * aRand); popG = g;
      popE = U.vPopCol.rgb * g * 2.4 + vec3f(g * g * 0.12);
      col = col * (1.0 - 0.7 * min(g, 1.0)) + popE;
    }                                                         // (the light it casts goes into the light grid below, so it falls on what is near it)
  }
  ${on(F.spd, `if (U.vFastP.y > 0.001 && !isLine) {         // a fast particle is a small lamp, as a glowing second kind is
    let g = U.vFastP.y * spdK * (0.7 + 0.6 * aRand);
    if (g > 0.0) { spdE = U.vFast.rgb * g * 0.6 + vec3f(g * g * 0.02); col = col * (1.0 - 0.4 * min(g, 1.0)) + spdE; popG = max(popG, g * 0.25); }   // gentler than the second kind's: here thousands may be fast at once
  }`)}
  ${on(F.embers, `{                                          // EMBERS: some particles burn by themselves, and light what is round them
    let er = rnd4(i + 0x51ed270bu); let wh = U.sEmb2.x;
    let isOut = U.nNode.y > 0.0 && !isVol && rnd4(i + 0x68bc21ebu).w < U.nNode.y;
    var inW = 1.0;
    if (wh > 3.5) { let dc = length(wp - U.sEmbP.xyz); inW = 1.0 - smoothstep(U.sEmb2.y * (1.0 - U.sEmb3.w), U.sEmb2.y, dc); }
    else if (wh > 2.5) { inW = select(0.0, 1.0, isOut); }
    else if (wh > 1.5) { inW = select(0.0, 1.0, isVol); }
    else if (wh > 0.5) { inW = select(0.0, 1.0, !isVol && !isOut); }
    // patches: only parts burn, and they drift and change. The same field, seen softer, is the light they give off
    let pq = wp / max(U.sEmb2.w, 0.05) + vec3f(0.0, U.sEmb3.z * U.time.y * 0.3, U.sEmb3.z * U.time.y * 0.13);
    var patchF = 1.0; var patchL = 1.0;
    if (U.sEmb2.z > 0.001) { let np = snoise(pq); patchF = mix(1.0, smoothstep(0.05, 0.45, np), U.sEmb2.z); patchL = mix(1.0, smoothstep(-0.35, 0.55, np), U.sEmb2.z); }
    let fl = 1.0 - U.sEmb.z * (0.5 + 0.5 * sin(U.time.y * U.sEmb.w * (2.0 + 6.0 * er.y) + er.z * 40.0) * sin(U.time.y * U.sEmb.w * (0.7 + 2.0 * er.w) + 1.3));
    let pick = step(er.x, U.sEmb.x);
    let flare = 1.0 + U.sEmbP.w;
    emb = pick * inW * patchF * fl * U.sEmb.y * flare * (0.5 + er.w);
    col += mix(U.sEmbK.rgb, U.sEmbH.rgb, er.y) * emb;
    if (U.sEmb3.x > 0.001) {                                   // the light they cast on their neighbours (and on the dark particles among them)
      var lw = patchL;
      if (wh > 3.5) { let dc = length(wp - U.sEmbP.xyz); lw *= U.sEmb2.y * U.sEmb2.y / (U.sEmb2.y * U.sEmb2.y + max(dc - U.sEmb2.y * 0.5, 0.0) * max(dc - U.sEmb2.y * 0.5, 0.0) / max(U.sEmb3.y * U.sEmb3.y, 1e-4) * 4.0); }
      else { lw *= select(mix(1.0, inW, 1.0 - min(U.sEmb3.y, 1.0)), 1.0, wh < 0.5); }
      col += albedo * mix(U.sEmbK.rgb, U.sEmbH.rgb, 0.5) * lw * U.sEmb.x * U.sEmb.y * U.sEmb3.x * flare * 0.9 * ao;
    }
  }`)}
  ${on(F.nullemb, `{                                         // a force's wake: particles round it burn
    let nn = i32(U.fnN.x);
    for (var k = 0; k < nn; k++) {
      let C = U.fnP[k]; let E = U.fnC[k];
      if (E.w > 0.001) {
        let x = length(p - C.xyz) / max(C.w, 1e-3); let w = 1.0 - smoothstep(0.35, 1.0, x);
        if (w > 0.001) { let er = rnd4(i + 0x2b3c4d5eu);           // in the Embers look: its hot and cool colours, its flicker
          let fl = 1.0 - max(U.sEmb.z, 0.25) * (0.5 + 0.5 * sin(U.time.y * max(U.sEmb.w, 0.3) * (2.0 + 6.0 * er.y) + er.z * 40.0) * sin(U.time.y * max(U.sEmb.w, 0.3) * (0.7 + 2.0 * er.w) + 1.3));
          let e = w * step(er.x, 0.3 + 0.5 * min(E.w, 1.0)) * fl * E.w * 2.2 * max(U.sEmb.y, 0.4); col += mix(U.sEmbK.rgb, U.sEmbH.rgb, er.y) * e; emb = max(emb, e); }
      }
      let G2 = U.fnE[k];
      if (G2.x > 0.001 || G2.y > 0.001) {
        let x = length(p - C.xyz) / max(C.w, 1e-3); let w = 1.0 - smoothstep(0.35, 1.0, x);
        if (w > 0.001) {
          if (G2.x > 0.001) { col = col * (1.0 + 1.1 * G2.x * w) + albedo * 0.2 * G2.x * w; }   // brighten: what it touches glows, shaded or not
          if (G2.y > 0.001 && !(isLine && U.sparkB.w > 0.5)) {   // sparkle: what it touches glitters, in the sparkle colour
            let t = U.time.y * (2.5 + 4.0 * aRand) + aRand * 53.0; let cyc = floor(t); let fr = t - cyc;
            let hit = step(hash12(aRef * 431.0 + vec2f(f32(k) * 7.0, cyc * 1.618)), 0.45 * min(G2.y * w, 1.5));
            let fs = hit * smoothstep(0.0, 0.04, fr) * exp(-fr * 11.0) * min(G2.y, 2.0);
            col += U.sparkCol.rgb * fs * 3.0 * max(U.sparkCol.w, 1.5);
          }
        }
      }
    }
  }`)}
  ${on(F.core, `{                                            // the core light: a light at the heart of the shape, glowing out through it
    let dl = U.sCore.xyz - wp; let d0 = length(dl); let dd = d0 * d0; let r2 = U.sCoreC.w * U.sCoreC.w;
    let Ll = dl / max(d0, 1e-4);
    var att = U.sCore.w * U.eMask.z * r2 / (r2 + 3.0 * dd) * (1.0 + U.sCoreP.y * exp(-dd / max(0.04 * r2, 1e-6)))${on(F.smk, ' * smkP')};
    ${on(F.lgrid, `att *= lgPass(pO, transpose(m3) * U.sCore.xyz - eRT(U.eOff.xyz) + soft, jit);`)}
    ${on(F.scat, `col += U.sCoreC.rgb * att * albedo * hgK(dot(-Ll, Vv)) * U.lScat.y * 0.35;`)}
    let tl = dot(T, Ll); let df = mix(0.65, sqrt(max(0.0, 1.0 - tl * tl)), fib);
    let facing = clamp((dot(N, Ll) + 0.35) / 1.35, 0.0, 1.0);                 // what faces it (the inner side of a shell, the outer layer)
    let through = clamp((0.35 - dot(N, Ll)) / 1.35, 0.0, 1.0) * U.sCoreP.x;     // what faces away is lit through the skin
    let fc = mix(1.0, max(facing, through), formK);
    col += U.sCoreC.rgb * att * fc * albedo * (0.35 + df) * 0.45;
  }`)}
  ${on(F.lines, `{                                            // lines between lights shine like tubes
    let ns = i32(U.vLineP.x); let r2 = U.sFLP.y * U.sFLP.y * 0.36;
    for (var k = 0; k < ns; k++) {
      let Sg = U.vLine[k]; let ia = i32(Sg.x); let ib = i32(Sg.y);
      let A = U.sFL[ia].xyz; let ab = U.sFL[ib].xyz - A;
      let t = clamp(dot(wp - A, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
      let dl = A + ab * t - wp; let dd = dot(dl, dl);
      if (dd < 9.0 * r2) {
        let att = Sg.z * U.vLineP.z * r2 / (r2 + 4.0 * dd) * (1.0 - dd / (9.0 * r2));
        let fc = mix(1.0, clamp((dot(N, dl * inverseSqrt(dd + 1e-5)) + 0.35) / 1.35, 0.0, 1.0), formK);
        col += mix(U.sFLC[ia].rgb, U.sFLC[ib].rgb, t) * att * fc * albedo * 1.6;
      }
    }
  }`)}
  if (heat > 0.002) { col += U.vHotCol.rgb * heat * heat * U.vHeat.w * 2.5; }                 // hot particles glow
  ${on(F.shem, `if (heat > 0.002) { col += U.vHotCol.rgb * heat * heat * U.shld2.w; }   // struck by the shield: it keeps a little of the light for a moment`)}
  if (paint > 0.004) { col += U.fnC[paintK].rgb * paint * paint * U.fnN.z; }                 // and glow in it, if asked
  if (U.sRipP.w > 0.5) { col *= 1.0 + U.lMote.w * clamp(rip / max(U.sRipP.x, 1e-3), -0.6, 1.0); }   // ripple crests catch light
  ${on(F.iri, `{                                              // iridescence: thin-film interference on a slowly drifting film
    let c = clamp(abs(mix(dot(N, Vv), dot(N, H), U.sIri.w)), 0.0, 1.0);
    let ct = sqrt(1.0 - (1.0 - c * c) / 1.77);
    let th = U.sIriD.x + U.sIriD.y * sin(dot(p, vec3f(2.1, 1.3, -1.7)) * U.sIri.z + U.sIriD.z) * cos(dot(p, vec3f(-1.1, 2.4, 0.7)) * U.sIri.z * 0.8 - U.sIriD.z * 0.7);
    let film = 0.5 + 0.5 * cos(6.2831853 * 2.66 * th * ct / vec3f(650.0, 510.0, 475.0));
    let wI = clamp(U.sIri.x * mix(0.35, 1.0, 1.0 - c), 0.0, 1.0)${F.spd ? ' * mix(1.0, spdK, U.vFastP.w)' : ''};
    col *= mix(vec3f(1.0), film * 1.7, wI);
    col += film * key * max(spec, 0.15 * (1.0 - fib) * pow(max(dot(N, H), 0.0), 24.0)) * 0.6 * U.sIri.x * lit * facing${F.spd ? ' * mix(1.0, spdK, U.vFastP.w)' : ''};
  }`)}
  if (U.sSpikeD.y > 0.001 && !isLine) { let sa = abs(crust); col += U.sSpikeCol.rgb * sa * sa * sa * U.sSpikeD.y * 3.0; }   // glowing crust tips
  var sparkF = 0.0;
  ${on(F.spark, `{                                            // sparkle: now and then a particle in shade flashes with its own light
    var sr = select(select(1.0, select(U.sparkB.z, 0.0, U.sparkB.w > 0.5), isLine), U.sparkB.y, colK > 0.0);
    if (U.sparkW.x > 0.5) {                                   // only the shape, only the outer layer, or only the inner shape
      let oP = rnd4(i + 0x68bc21ebu).w < U.nNode.y && !isVol;
      let iP = select(isVol, rnd4(i + 0x51ed27u).x < U.inCoat.y && !oP && !isVol && !isLine, U.inCoat.x > 0.5);
      let wh = U.sparkW.x;
      if ((wh < 1.5 && (oP || iP)) || (wh > 1.5 && wh < 2.5 && !oP) || (wh > 2.5 && !iP)) { sr = 0.0; }
    }   // (lines: none at all when they are told not to show it)
    let t = U.time.w * U.spark.z * (0.6 + 0.8 * aRand) + ra.y * 91.7;
    let cyc = floor(t); let fr = t - cyc;
    let hit = step(hash12(aRef * 977.0 + cyc * 1.618), U.spark.y * min(sr, 1.5));
    let flash = hit * smoothstep(0.0, 0.04, fr) * exp(-fr * mix(28.0, 3.0, U.spark.w));
    let litAmt = clamp(shade * lit * dot(key, vec3f(0.3333)) * 1.6 + ambient * 2.0, 0.0, 1.0);
    sparkF = flash * mix(1.0, 1.0 - litAmt, U.sparkB.x) * U.spark.x * max(sr, 0.0);
    col += U.sparkCol.rgb * sparkF * 3.0 * U.sparkCol.w; SPK[i] = sparkF;
  }`)}
  ${on(F.bolt, `{
    if (U.bMisc.x > 0.001) {                                   // charge: a crackle of tiny flashes in the lightning colour
      let t = U.bMisc.y * 9.0 * (0.7 + 0.6 * aRand) + aRand * 37.0; let cyc = floor(t); let fr = t - cyc;
      col += U.bCol.rgb * step(hash12(aRef * 613.0 + cyc * 2.71), 0.03 * U.bMisc.x) * exp(-fr * 14.0) * (1.0 + U.bMisc.x) * 2.0;
    }
    // lightning: the particles along the bolt's path are picked out and glow, each with its own cut-off, so the edge is ragged
    let w2b = U.bBolt.y * U.bBolt.y;
    if (U.bBolt.w > 0.5 && (U.bBolt.x > 0.001 || U.bBolt2.z > 0.001)) {
      let dc = p - U.bBound.xyz;
      if (dot(dc, dc) < U.bBound.w * U.bBound.w) {
        let nb = boltNear(p, 0u, U.bBolt.w, U.bBolt.z, w2b);
        if (U.bBolt.x > 0.001) {
          let hp = hash12(aRef * 457.0 + U.bBound.w * 13.0); let thr = 0.25 + 0.75 * hp;
          var pick = 1.0 - smoothstep(thr * 0.85, thr, nb.x);
          pick += 0.6 * step(hp, 0.12) * (1.0 - smoothstep(2.0, 6.0, nb.x));          // stray streamers
          let front = select(1.0, 1.0 + 2.5 * exp(-max(0.0, U.bBolt.z - nb.z) * 11.0), U.bEmit.z > 0.5);   // while it spreads, the tip burns brightest
          let flk = 0.55 + 0.9 * hash12(aRef * 311.0 + floor(U.bMisc.y * 40.0));
          let fb = min(U.bBolt.x, 1.2);
          col += U.bCol.rgb * min(pick, 1.0) * mix(0.7, 1.0, nb.y) * fb * front * flk * 4.0;
          if (U.bEmit.x > 0.001) {                             // the bolt as a light
            let r2 = U.bEmit.y * U.bEmit.y; let dd = gBoltD2;
            if (dd < 9.0 * r2) {
              let E = U.bEmit.x * fb * r2 / (r2 + 6.0 * dd) * (1.0 - dd / (9.0 * r2));
              let Ll = normalize(m3 * (-gBoltRaw) + vec3f(0.0, 1e-6, 0.0)); let tl = dot(T, Ll);
              var fc = clamp((dot(N, Ll) + 0.4) / 1.4, 0.0, 1.0); fc = mix(fc, 1.0, U.bEmit.w * 0.7);
              col += U.bCol.rgb * E * fc * albedo * (0.4 + sqrt(max(0.0, 1.0 - tl * tl))) * 1.5;
            }
          }
        }
        if (U.bBolt2.z > 0.001) { col += afterglow(nb.x, U.bBolt2.z, 1.0, aRef, aRand); }
      }
    }
    if (U.bBolt2.x > 0.5 && U.bBolt2.y > 0.001) {              // the last bolt, still charged
      let dc = p - U.bBound2.xyz;
      if (dot(dc, dc) < U.bBound2.w * U.bBound2.w) { let nb = boltNear(p, 96u, U.bBolt2.x, 99.0, w2b); col += afterglow(nb.x, U.bBolt2.y, 2.0, aRef, aRand); }
    }
  }`)}
  if (U.tAtmo.w > 0.001) {                                    // atmosphere: a thin glow round the edge of the form, brightest toward the light
    let limb = pow(max(0.0, 1.0 - abs(dot(NB, Vv))), 3.0);
    col += U.tAtmo.rgb * limb * (0.25 + 0.75 * smoothstep(-0.4, 0.6, dot(NB, L) + 0.5 * dot(NB, U.rimDir.xyz))) * U.tAtmo.w;
  }
  if (U.sLook2.x > 0.001) { col = mix(col, albedo * (0.3 + 0.7 * pow(max(0.0, 1.0 - abs(dot(N, Vv))), 2.5)), U.sLook2.x); }   // glass
  // Pulse: patches flood with colour, drain to bright fronts that sweep outward, and leave glowing veins
  var pulseA = 0.0;
  if (U.sPulseZ.z > 0.5) {
    var fill = 0.0; var ring = 0.0; var vein = 0.0; var glowT = 0.0; var trail = 0.0; var trailT = 0.0;
    let PA = U.sPulseA; let PB = U.sPulseB; let PT = U.sPulseT; let sharp = U.sPulseZ.y;
    for (var k = 0; k < 8; k++) {
      let O = U.sPulseO[k]; let Pn = U.sPulseN[k]; let dep = U.sPulseD[k / 4][k % 4]; let K = Pn.w;
      if (O.w < 0.0 && O.w > -50.0) {                         // the lead-in: a glow gathering under the skin
        let dd = length(p - O.xyz) / Rs;
        glowT = max(glowT, dep * (1.0 + O.w / max(U.sPulseE.y, 1e-3)) * 0.6 * exp(-dd * dd * 1.2));
      }
      if (K > 0.5) {
        // Impact pulses: every particle gets a place s on the route, 0 where the pulse starts, 1 where it ends
        if (O.w >= 0.0) {
          var t = O.w; var path = 0.0; var s = 0.0;
          let ca = clamp(dot(p, Pn.xyz) / max(length(p), 1e-4), -1.0, 1.0);
          if (K < 1.5) { s = acos(ca) / 3.14159; path = 3.14159 * Rs; }
          else {
            s = abs(asin(ca)) / 1.5708; path = 1.5708 * Rs;
            let t0 = Rs / PA.x; let w0 = PA.y / path + 0.05;   // the disc is still inside: the skin warms where it will break through
            glowT = max(glowT, exp(-s * s / (w0 * w0 * 3.0)) * pow(clamp(t / t0, 0.0, 1.0), 2.0) * exp(-max(t - t0, 0.0) / (0.5 * PB.y)));
            t -= t0;
          }
          s = clamp(s + PA.z * 0.14 * sin(3.14159 * s) * tn(p * 1.7 / Rs + f32(k) * 3.1), 0.0, 1.0);
          if (t >= 0.0) {
            let w = PA.y / path + 0.002;
            let wl = w * mix(1.0, 0.06, sharp) + 0.0008; let wt = w * mix(0.35, 0.9, sharp) + 0.0008;
            if (K > 2.5) {                                    // stays as a band on the equator and fades
              let band = exp(-s * s / (w * w * 2.5));
              fill = max(fill, band * exp(-t / PB.x));
              ring = max(ring, exp(-s * s / (w * w * 0.6)) * 1.4 * exp(-t / PB.y));
              vein = max(vein, exp(-s * s / (w * w * 9.0)) * smoothstep(0.0, 0.25, t) * exp(-t / PB.z));
            } else {
              let fpos = pease(PA.x * t / path);              // where the front is on the route
              let inside = 1.0 - smoothstep(fpos - wl, fpos, s);
              let behind = max(fpos - s, 0.0) * path;
              let age = behind / PA.x;
              fill = max(fill, inside * exp(-age / PB.x));
              let bx = (s - fpos + wl * 0.5) / select(wt, wl * 0.5, s > fpos - wl * 0.5);
              var rg = exp(-bx * bx);
              let e1 = (fpos - 1.0) / 0.1; let e2 = (1.0 - s) / 0.16;
              rg += 2.5 * exp(-e1 * e1) * exp(-e2 * e2);      // the front closes on the far point and flares
              if (K < 1.5) { let e3 = s / 0.1; rg += 2.0 * exp(-t / 0.12) * exp(-e3 * e3); }   // the hit itself
              ring = max(ring, rg);
              vein = max(vein, inside * smoothstep(0.0, 0.25, age) * exp(-age / PB.z));
              if (PT.x > 0.001) {
                let bn = behind / PT.y;
                let tw = inside * exp(-bn * 1.6) * smoothstep(0.0, 0.08, bn);
                if (tw > trail) { trail = tw; trailT = bn; }
              }
            }
          }
        }
      } else if (O.w >= 0.0) {
        // crawl: measure along the surface rather than straight through it
        let th = acos(clamp(dot(nBase, Pn.xyz), -1.0, 1.0)) * 0.5;
        let arc = mix(1.0, select(1.0, th / sin(th), th > 0.01), U.sPulseE.w * (1.0 - dep));
        let d = length(p - O.xyz) * arc * (1.0 + PA.z * (0.45 * tn(p * 1.7 / Rs + f32(k) * 3.1) + 0.25 * tn(p * 4.3 / Rs - f32(k) * 1.7)));
        let front = PA.w * min(pease(PA.x * O.w / PA.w), 1.0);
        let wl = PA.y * mix(1.0, 0.06, sharp) + 0.0015 * Rs;  // leading edge: hard
        let wt = PA.y * mix(0.35, 0.9, sharp) + 0.0015 * Rs;  // trailing edge: soft
        let inside = 1.0 - smoothstep(front - wl, front, d);
        let core = 1.0 - 0.6 * d / max(front, 1e-3);
        fill = max(fill, inside * core * exp(-O.w / PB.x));
        let bx = (d - front + wl * 0.5) / select(wt, wl * 0.5, d > front - wl * 0.5);
        ring = max(ring, exp(-bx * bx) * exp(-O.w / PB.y));
        vein = max(vein, inside * smoothstep(0.0, 0.25, O.w) * exp(-O.w / PB.z));
        if (PT.x > 0.001) {                                   // spectrum trail: a band following the front, its hue turning further behind
          let behind = max(front - d, 0.0) / PT.y;
          let tw = inside * exp(-behind * 1.6) * smoothstep(0.0, 0.08, behind) * exp(-O.w / (PB.y * 1.5));
          if (tw > trail) { trail = tw; trailT = behind; }
        }
        if (dep > 0.02) { glowT = max(glowT, dep * (1.0 - inside) * exp(-max(0.0, d - front) / (0.45 * Rs)) * exp(-O.w / PB.y)); }
      }
    }
    let PC = U.sPulseC; let pcol = U.sPulseCol.rgb;
    col += pcol * glowT * U.sPulseE.x;
    let psh = mix(1.0, 0.12 + 1.55 * facing * mix(1.0, lit, 0.7), U.sPulseE.z);   // the glow sits on the form
    if (trail > 0.002) {
      var sc = hueTurn(pcol, trailT * PT.z * 6.2832);
      sc = mix(vec3f(dot(sc, vec3f(0.3333))), sc, PT.w);
      let ta = clamp(trail * PT.x, 0.0, 1.0);
      col = mix(col, sc * (dot(col, vec3f(0.3333)) * 2.2 + 0.1), ta * PC.w);
      col += sc * trail * PT.x * 1.1 * psh;
    }
    if (fill + ring + vein > 0.002) {
      // veins: thin lines of a slowly drifting field, brightest where the particles move fastest
      let vq = p * 3.4 / Rs + vec3f(0.0, PB.w * 0.05, 0.0);
      let vm = 1.0 - smoothstep(0.0, 0.16, abs(tn(vq) + 0.5 * tn(vq * 2.1 + 4.0)));
      vein *= vm * (0.45 + 0.55 * mix(1.0, clamp(vl * 6.0, 0.0, 1.0), fib));
      let e = fill * PC.x + ring * PC.y + vein * PC.z;
      col = mix(col, pcol * (dot(col, vec3f(0.3333)) * 2.2 + 0.1), clamp(e, 0.0, 1.0) * PC.w);
      col += pcol * (fill * PC.x * 0.5 + ring * PC.y * 1.6 + vein * PC.z * 1.3) * psh;
      pulseA = clamp(fill * PC.x + 0.5 * ring * PC.y, 0.0, 1.0);
    }
  }
  if (U.tNew.x > 0.0) {                                       // new relief: a bright edge where it is arriving
    if (U.tNew.y > 0.5 && U.tNew.y < 1.5) {
      let dd = length(p - U.tNewO.xyz) - U.tNew.z;
      col += U.tNewCol.rgb * (exp(-dd * dd / (U.tNew.w * U.tNew.w * 0.06)) * 2.2 + 0.25 * step(dd, 0.0) * exp(min(dd, 0.0) * 2.0));
    } else if (U.tNew.y > 1.5) { col += U.tNewCol.rgb * sin(U.tNew.x * 3.14159) * 0.6; }
  }
  var cp = U.viewProj * vec4f(wp, 1.0);
  let scr = cp.xy / max(cp.w, 1e-3);
  if (U.tSlice.x > 0.001) {                                   // slices: horizontal bands of the picture jump sideways or up
    let band = floor((scr.y * 0.5 + 0.5) * U.tSlice.z);
    if (hash12(vec2f(band, U.tSlice.y)) < U.tSlice.w) {
      let act = hash12(vec2f(band + 3.1, U.tSlice.y)); let amt = hash12(vec2f(band, U.tSlice.y + 7.0));
      if (act < 0.4) { cp.x += (amt - 0.5) * 0.6 * U.tSlice.x * cp.w; }
      else if (act < 0.75) { cp.y += (amt - 0.35) * 0.22 * U.tSlice.x * cp.w; }
      else { col *= 1.0 - 0.85 * U.tSlice.x; }
      col *= 1.0 + 0.8 * U.tSlice.x * step(0.8, hash12(vec2f(band, U.tSlice.y + 2.0)));
    }
  }
  if (U.tScan.z > 0.001) {                                    // scan: a line sweeps across; the form lifts and lights up as it passes
    let sd = scr.x - U.tScan.x;
    let ln = exp(-sd * sd / (U.tScan.y * U.tScan.y));
    var wake = 0.0; if (sd < 0.0) { wake = exp(sd / max(U.tScan.w, 0.01)); }
    cp.y += ln * U.tScan.z * 0.04 * cp.w;
    col = mix(col, U.tScanCol.rgb * (dot(col, vec3f(0.333)) * 1.5 + 0.05), wake * 0.6 * U.tScan.z);
    col += U.tScanCol.rgb * ln * U.tScan.z * 1.4;
  }
  if (isLine) { col *= max(hg, 1.0); }
  ${on(F.glint, `if (!isLine && !isVol) {                     // GLINTS: every flake turns on its own axis (worked out from the clock: nothing stored);
    let gr = rnd4(i + 0x51f15e5u);                               // it flashes as its face catches the key, and seen against the light it goes dark
    let gax = normalize(gr.xyz - 0.5 + vec3f(1e-3));
    let gan = U.time.y * U.glint.z * mix(0.35, 1.9, gr.w) + gr.x * 6.2831853;
    let c0 = cos(gan); let s0 = sin(gan); let z0 = vec3f(0.0, 0.0, 1.0);
    let Nf = normalize(m3 * (z0 * c0 + cross(gax, z0) * s0 + gax * dot(gax, z0) * (1.0 - c0)));
    let same = step(0.0, dot(Nf, Vv) * dot(Nf, L));
    col *= mix(1.0, mix(0.12, 1.0, same), U.glint.w);
    col += key * lit * pow(abs(dot(Nf, normalize(L + Vv))), U.glint.y) * same * U.glint.x * mix(0.15, 1.0, fract(gr.y * 7.31));
  }`)}
  col = min(col, vec3f(24.0));                                // HDR: the bloom needs bright values to glow
  if (cp.w < 0.02) { DS[i] = DRec(vec4f(0.0, 0.0, -1.0, 0.0), vec4f(0.0), vec4f(1.0, 0.0, 0.0, 0.0)); return; }
  let PR = U.viewport.z;
  ${on(F.sqz, `if (!isLine) {                                // squeeze glow: what a Void force crowds against its rim brightens
    let pq = toScene(pO); var sq = 0.0; let nn = i32(U.fnN.x);
    for (var k = 0; k < nn; k++) {
      if (i32(U.fnA[k].x + 0.5) != 7) { continue; }
      { let grp = u32(U.fnD[k].w + 0.5); if (grp > 0u && ((u32(U.eMask.x + 0.5) >> grp) & 1u) == 0u) { continue; } }
      let C = U.fnP[k]; let g = (length(pq - C.xyz) / max(C.w, 1e-3) - 1.0) / 0.22; sq = max(sq, exp(-g * g));
    }
    col *= 1.0 + U.tCol.y * sq * 3.0;
  }`)}
  let depth = max(-(U.view * vec4f(wp, 1.0)).z, 0.05);
  // fog: far particles fade into the ground colour; anything right under the lens fades too
  let fog = U.fog.z * smoothstep(U.fog.x, U.fog.y, depth);
  let nearF = smoothstep(0.15, 0.6, depth);
  var szv = mix(1.0, szMix(aRand), U.size.z);
  ${on(F.field, `if (U.cld.x > 0.5 && abs(p.z) > U.fieldB.z * 1.1) { szv *= U.cld2.w; }   // the deep field: fewer, larger, pure bokeh`)}
  if (isLine) { szv = mix(1.0, 0.35 + 1.5 * ra.z * ra.z, U.size.z) * (1.0 + 0.35 * clamp(hgt, 0.0, 1.0)); }   // on a line most are small and a few large, and a pulse swells them
  var sz = U.size.x * PR * szv * 4.0 / depth * select(1.0, U.vPop.w, isB);
  var alpha = min(1.0, U.size.y * (1.0 + 1.2 * pulseA)) * U.motion.z * min(1.0, sz) * (1.0 - fog) * nearF * fade * lnA * select(1.0, colK, colK > 0.0);
  if (popG > 0.0) { sz *= 1.0 + 0.3 * min(popG, 2.0); }       // a glowing second kind is a little larger and solid, so dark particles in front don't dull it
  alpha = min(1.0, alpha + emb * 0.35 + min(popG, 1.5) * 0.6);   // embers read more solid
  sz = clamp(sz, 1.0, max(U.size.x * PR * U.tAtmoK.y, 1.0));
  // a sparkling point can stand out: a little bigger and much more solid for the length of its flash
  if (sparkF > 0.001 && U.tAtmoK.z > 0.001) { let sb = sparkF * U.tAtmoK.z; sz *= 1.0 + 0.8 * min(sb, 1.5); alpha = min(1.0, alpha * (1.0 + 5.0 * sb) + 0.25 * min(sb, 1.0)); }
  var vR = max(sz * 0.5, 1.0);
  alpha *= (sz * 0.5 / vR) * (sz * 0.5 / vR);
  var hubRing = 0.0; var spr = U.mk.y;
  if ((i % max(u32(U.nBr.w), 1u) == 0u && f32(i / max(u32(U.nBr.w), 1u)) < U.nNode.x)) {                                   // a node of the network: an ordinary particle, drawn larger and in the nodes' colour
    let rbS = rnd4(i + 0x68bc21ebu); let outerN = rbS.w < U.nNode.y && !isVol; if (U.mk.x > -0.5) { spr = U.mk.x; }   // (a mark keeps the particles' shape unless it has one of its own)
    let pa = select(U.nForce.z, U.nForce.w, outerN); let psp = select(U.nForce2.x, U.nForce2.y, outerN);
    vR *= U.nNode2.z * (1.0 + pa * 0.6 * sin(U.nForce2.w * psp * 2.0 + ra.w * 6.2832));     // a node's size can breathe, each on its own phase
    alpha = max(alpha, U.nNode2.w * (1.0 - fog) * nearF * fade * lnA);
    { let lu = dot(col, vec3f(0.299, 0.587, 0.114)); col = mix(col, U.nPointCol.rgb * lu * 2.0, U.nPointCol.w); }   // a tint keeps the light, the sparkle and the heat: only the hue changes
    if (U.nForce.y > 0.5 && U.nLay.w < 1.5 && LN[${TABLE_NODE}u + i / max(u32(U.nBr.w), 1u)].w > 0.5) { hubRing = 1.0; }
  }
  if (U.tDof.y > 0.001) {                                     // depth of field: out of focus, a point opens into a wider, fainter disc
    let offF = abs(depth - U.tDof.x) - U.tDof.z;
    let coc = max(offF, 0.0) / depth * U.tDof.y * 40.0 * PR;
    let Rb = min(max(vR, coc), 22.0 * PR);
    alpha *= (vR / Rb) * (vR / Rb);
    if (U.bokeh.w > 0.5 && Rb > vR * 2.5 && hubRing < 0.5) { spr = 6.0; }   // well out of focus: the lens's own aperture shape
    vR = Rb;
  }
  ${on(F.hollow, `alpha *= smoothstep(U.sVortQ.y * (1.0 - U.sVortQ.z), U.sVortQ.y * 1.02, length(p));`)}
  if (U.sSeed.w > 0.5) { alpha *= 1.0 - smoothstep(0.9, 1.4, p.y / Rs); }
  if (U.sShape.x > 5.5 && U.sShape.x < 6.5 && U.sFun2.y > 0.001) {    // the funnel's iris: a dark band part of the way down it
    let rg = (clamp((p.z - U.sFun2.x * Rs) / max(U.sFun.z * Rs, 1e-3) + 1.0, 0.0, 1.0) - U.sFun2.z) / max(U.sFun2.w, 1e-3);
    alpha *= 1.0 - U.sFun2.y * exp(-rg * rg);
  }
  if (U.sLook2.w > 0.0 && cls < 0.5) { alpha *= 1.0 - smoothstep(0.55 * U.sLook2.w, U.sLook2.w, hgt); }   // the wind tail fades out
  let ndc = cp.xy / cp.w;
  var dir = vec2f(1.0, 0.0); var split = 0.0; var streak = 0.0;
  ${on(F.motion, `if (U.motion.w > 0.0 && prev.z > 0.0) {      // smeared along its motion: where it is now against where it was last frame
    let sv = (ndc - prev.xy) * 0.5 * U.viewport.xy * U.motion.w;
    let slen = length(sv);
    if (slen > 1e-4 && slen < 400.0 * PR) {
      dir = sv / slen;
      // colour split: eases in as it speeds up and saturates smoothly (no sudden start, no hard cap), so a jolt doesn't flash a rainbow on and off
      split = min(max(0.0, slen - 22.0 * PR) * U.motion.y * 0.45, 12.0 * PR);
      split *= smoothstep(0.0, 1.5 * PR, split);
      streak = min(slen * U.motion.x * 0.9, max(U.vPop2.z, 4.0) * PR);   // [silk 2026-12-16] the longest streak is a control now (was always 26 px)
      if (split < 0.06) { split = 0.0; }
      alpha *= 2.0 * vR / (2.0 * vR + 1.1 * streak);
      // [speed 2026-12-18] with 400k particles or more, long faint streaks are drawn one in two (U.vThin), each twice as strong:
      // the same smear where they overlap (they do, at these counts), a fraction of the pixels to fill
      if (U.count.x > 4.0e5 && U.vThin.x > 1.01 && streak > 6.0 * PR && alpha < U.vThin.y) {
        let keep = clamp(alpha / U.vThin.y, 1.0 / U.vThin.x, 1.0);
        if (f32(pcg(i + 0x3c6ef372u) >> 8u) / 16777216.0 >= keep) { alpha = 0.0; } else { alpha /= keep; }
      }
    }
  }`)}
  { let fz = fract(ge.d.z); alpha *= clamp(1.0 - (fz - select(0.0, 0.5, fz >= 0.5)) / 0.24, 0.0, 1.0); }   // lifecycle: a dead particle is gone
  ${on(F.field, `if (U.cld.x > 0.5) { let e2 = length(p.xy / max(U.fieldB.xy, vec2f(1e-3))); alpha *= 1.0 - smoothstep(1.0 - U.fieldB.w, 1.08, e2); }   // the cloud thins out at its rim
  else { let eB = (U.fieldB.xyz - abs(p)) / max(U.fieldB.xyz, vec3f(1e-3)); alpha *= smoothstep(0.0, U.fieldB.w, min(eB.x, min(eB.y, eB.z))); }   // fading at the field's edges, so wrapping round never pops`)}
  if (alpha <= 0.002) { DS[i] = DRec(vec4f(ndc, -1.0, 0.0), vec4f(0.0), vec4f(1.0, 0.0, 0.0, 0.0)); return; }
  ${on(F.bounce, `if (i % u32(max(U.eLg.y, 1.0)) == 0u && !outerP) {                // gather this particle's light for the next frame's bounce (every few particles, weighted up)
    let c = vec3i(floor((toScene(pO) / U.lgBox.x * 0.5 + 0.5) * ${LG}.0));
    if (all(c >= vec3i(0)) && all(c < vec3i(${LG}))) {
      let gi = u32((c.z * ${LG} + c.y) * ${LG} + c.x) * 4u; let e = vec3i((min(max(col - popE - spdE, vec3f(0.0)) * min(alpha * 4.0, 1.0), vec3f(16.0)) * U.lgP.x + popE * U.vPop2.y * 0.8 + spdE * U.vFastP.z * 3.0) * 256.0 * U.eLg.y * max(U.eLg.x, 1.0) / 256.0);   // (a glowing second kind gives its light whatever Bounce is)
      atomicAdd(&LACC[gi], e.x); atomicAdd(&LACC[gi + 1u], e.y); atomicAdd(&LACC[gi + 2u], e.z);
    }
  }`)}
  if (hubRing > 0.5) { DS[i] = DRec(vec4f(ndc, vR * 2.4, 4.0), vec4f(col, alpha), vec4f(1.0, 0.0, 0.0, 1.0 / 2.4)); return; }   // a hub: a ring round a smaller core
  // softness: at 0 a hard-edged disc (smoothed over a third of a pixel only); a dot a pixel or two across can't show a soft edge, so a small one grows a little halo instead
  let vS = vR * (1.0 + U.size.w * 1.2 * (1.0 - smoothstep(1.5, 4.0, vR)));
  DS[i] = DRec(vec4f(ndc, vS, select(clamp(max(U.size.w, 0.3 / vS), 0.0, 1.0), 4.0 + spr, spr > 0.5 && streak < 0.05 && split < 0.05)), vec4f(col, alpha), vec4f(dir, streak, split));
}`;

