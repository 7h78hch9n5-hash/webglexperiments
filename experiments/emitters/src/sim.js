/* Emitters · sim.js: the shape (SDF, relief, columns, crust) and the simulation + place kernel (buildSim).
   Text builders only: each takes the feature flags F and returns WGSL; nothing here keeps state. Loaded before field.js,
   which compiles them per emitter. (Indented as when they sat inside makeField.) */
'use strict';
  /* ------------------------------------------------------------ WGSL: the shape ---------- */
  const SDF = (F) => `
fn segSD(p: vec3f, a: vec4f, b: vec4f) -> f32 { let pa = p - a.xyz; let ba = b.xyz - a.xyz; let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0); return length(pa - ba * h) - mix(a.w, b.w, h); }
fn smin(a: f32, b: f32, k: f32) -> f32 { let hh = max(k - abs(a - b), 0.0) / k; return min(a, b) - hh * hh * k * 0.25; }
fn sdBox(p: vec3f, b: vec3f, r: f32) -> f32 { let q = abs(p) - b; return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
fn breathAt(p: vec3f) -> f32 {
  let q = p * U.sBreath.y; let t = U.sBreath.z;
  let n = sin(q.x + t) * sin(q.y * 1.13 + t * 0.77) * sin(q.z * 0.91 - t * 1.09)
        + 0.5 * sin(dot(q, vec3f(1.7, -1.3, 0.6)) * 1.9 + t * 1.31)
        + 0.35 * sin(dot(q, vec3f(-0.8, 1.1, 1.9)) * 2.7 - t * 0.9);
  return U.sBreath.x * n * 0.55;
}
fn sheetSD(p: vec3f, e: f32, R: f32) -> f32 {              // a sheet with one face: what lies under it counts as inside, so every particle sits on top and faces up
  let lat = length(max(abs(p.xz) - vec2f(e), vec2f(0.0)));
  if (lat <= 0.0) { return max(p.y, -p.y - 3.0 * R); }
  return length(vec2f(lat, p.y));
}
fn prim(id: f32, p: vec3f, R: f32) -> f32 {
  if (id < 0.5) { return length(p) - R; }                                           // sphere
  if (id < 1.5) { return sheetSD(p, R * 1.35, R); }                                // plane: one face, looking up
  if (id < 2.5) { return sdBox(p, vec3f(R * 0.8) * U.sBox.xyz, 0.0); }                            // box: square edges and corners
  if (id < 3.5) { let q = vec2f(length(p.xy) - R * 0.85, p.z); return length(q) - R * U.sShape2.x; }   // donut
  ${on(F.blobs, `
  if (id < 4.5) {                                                                   // blobs: soft spheres that merge
    var d = 1e5; let nb = i32(U.sShape2.y);
    for (var k = 0; k < nb; k++) { let bl = U.sBlob[k]; d = smin(d, length(p - bl.xyz) - bl.w, 0.45 * R); }
    return d;
  }`)}
  ${on(F.disc, `
  if (id > 4.5 && id < 5.5) {                                                       // disc: a flat ring round a central hole, dipping toward it like a gravity well
    let ro = 1.3 * R; let ri = U.sDisc.x * ro; let r = length(p.xz);
    let q = 1.0 - clamp((r - ri) / max(ro - ri, 1e-3), 0.0, 1.0);
    let dq = abs(vec2f(r - 0.5 * (ri + ro), p.y + U.sDisc.w * q * q * R)) - vec2f(0.5 * (ro - ri), 0.02 * R);
    return length(max(dq, vec2f(0.0))) + min(max(dq.x, dq.y), 0.0);
  }`)}
  ${on(F.funnel, `
  if (id > 5.5 && id < 6.5) {                                                       // funnel: a horn along the view axis, from a narrow throat far away to a wide mouth
    let zm = U.sFun2.x * R; let dep = max(U.sFun.z * R, 1e-3);
    let t = clamp((p.z - zm) / dep + 1.0, 0.0, 1.0);
    let fr = mix(U.sFun.x, U.sFun.y, pow(t, U.sFun.w)) * R;
    return max(abs(length(p.xy) - fr) * 0.6, max(zm - dep - p.z, p.z - zm)) - 0.012 * R;
  }`)}
  ${on(F.ring, `
  if (id > 6.5 && id < 7.5) {                                                       // smoke ring: a wobbling torus lying flat
    let t = U.sShape2.z; let th = atan2(p.z, p.x);
    let Rm = R * (0.82 + 0.07 * sin(3.0 * th + t * 1.3));
    let q = vec2f(length(p.xz) - Rm, p.y - R * 0.08 * sin(2.0 * th - t));
    return (length(q) - R * 0.27 * (1.0 + 0.12 * sin(4.0 * th + t * 0.7))) * 0.8;
  }`)}
  if (id > 12.5) { return sdBox(p, U.fieldB.xyz, 0.0); }                           // none: an open field (smoke and swarms fill its box)
  return length(p) - R * 0.5;                                                       // ink plume: an unseen core
}
fn deform(p0: vec3f) -> vec3f {
  var p = p0; let R = U.sShape.w;
  ${on(F.melt, `{                                                                    // melt: the underside sags and narrows
    let dn = U.sDown.xyz; let dd = dot(p, dn); let s = dd / R; let k = smoothstep(-0.2, 1.2, s);
    p = dn * (dd - U.sWarp.w * 0.45 * R * k * k) + (p - dn * dd) * (1.0 + U.sWarp.w * 0.9 * max(s, 0.0));
  }`)}
  ${on(F.deform, `
  p.y = p.y / (1.0 + U.sDef.z);                                                     // stretch
  { let tp = max(0.15, 1.0 + U.sDef.w * p.y / R); p = vec3f(p.x / tp, p.y, p.z / tp); }   // taper
  if (abs(U.sDef.x) > 0.001) { let a = U.sDef.x * p.y / R; let c = cos(a); let s = sin(a); p = vec3f(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }   // twist
  if (abs(U.sDef.y) > 0.001) { let a = U.sDef.y * p.x / R; let c = cos(a); let s = sin(a); p = vec3f(c * p.x + s * p.y, -s * p.x + c * p.y, p.z); }   // bend`)}
  ${on(F.warp, `{                                                                    // warp: pulls the form out into curls and wisps
    let q = p * U.sWarp.y; let t = U.sWarp.z; let A = U.sWarp.x;
    p += A * sin(q.yzx + t);
    p += A * 0.5 * sin(q.zxy * 2.13 + vec3f(1.7, 0.3, 2.9) - t * 1.31);
    p += A * 0.25 * sin(q.yzx * 4.3 + t * 1.9);
  }`)}
  return p;
}
fn sdf(p0: vec3f) -> f32 {
  let p = deform(p0);
  var d = prim(U.sShape.x, p, U.sShape.w);
  if (U.sShape.z > 0.001) { d = mix(d, prim(U.sShape.y, p, U.sShape.w), U.sShape.z); }
  ${on(F.breath, `d -= breathAt(p0);`)}
  ${on(F.tendril, `for (var k = 0; k < i32(U.sTenP.x); k++) {         // tendrils growing out of the surface
    let ta = U.sTen[k * 3]; let tb = U.sTen[k * 3 + 1]; let tc = U.sTen[k * 3 + 2];
    d = smin(d, min(segSD(p0, ta, tb), segSD(p0, tb, tc)), 0.1 * U.sShape.w);
  }`)}
  ${on(F.inner, `{                                                // a shape inside the shape: everything flows round it
    let qi = p0 - U.sInner.xyz; var di = length(qi) - U.sInner.w;
    if (U.sInner2.x > 1.5) { di = sdBox(qi, vec3f(U.sInner.w * 0.82), U.sInner.w * 0.08); }
    d = max(d, -di);
  }`)}
  return d * U.sShape2.w;
}
fn sdfN(p: vec3f) -> vec3f {                       // tetrahedral gradient
  let e = 0.01;
  let g = vec3f(1.0, -1.0, -1.0) * sdf(p + vec3f(e, -e, -e)) + vec3f(-1.0, -1.0, 1.0) * sdf(p + vec3f(-e, -e, e))
        + vec3f(-1.0, 1.0, -1.0) * sdf(p + vec3f(-e, e, -e)) + vec3f(1.0, 1.0, 1.0) * sdf(p + vec3f(e, e, e));
  return normalize(g + vec3f(0.0, 1e-6, 0.0));
}
// where a pinned particle starts looking for its place: an even map from its grid slot onto each shape
fn pinStart(id: f32, g: vec2f, R: f32) -> vec3f {
  if (id > 0.5 && id < 1.5) { return vec3f(mix(-1.3, 1.3, g.x) * R, 0.02 * R, mix(1.3, -1.3, g.y) * R); }   // the top of the sheet
  if (id > 4.5 && id < 5.5) {                                                       // disc: along goes round, across runs from the hole out to the edge; with inflow it spirals in
    let ro = 1.3 * R; let ri = U.sDisc.x * ro; let rn = g.y - U.sDisc.y * g.x; let q = 1.0 - clamp(rn, 0.0, 1.0);
    let r = max(ri + rn * (ro - ri), 0.0); let th = g.x * 6.28318 + U.sDisc.z * q * q;
    return vec3f(r * cos(th), -U.sDisc.w * q * q * R, r * sin(th));
  }
  if (id > 5.5 && id < 6.5) {                                                       // funnel: along runs from the throat to the mouth, across goes round the axis
    let t = clamp(g.x, 0.0, 1.0); let th = g.y * 6.28318 + U.sFun3.x * (1.0 - t) * (1.0 - t);
    let r = mix(U.sFun.x, U.sFun.y, pow(t, U.sFun.w)) * R;
    return vec3f(r * cos(th), r * sin(th), (U.sFun2.x - U.sFun.z * (1.0 - t)) * R);
  }
  let lon = (g.x - 0.5) * 6.28318; let sl = clamp((2.0 * g.y - 1.0) * 0.9995, -1.0, 1.0); let cl = sqrt(1.0 - sl * sl);
  let d = vec3f(cl * sin(lon), sl, cl * cos(lon));                                  // equal area, so points stay evenly spread
  if (id < 0.5) { return d * R; }
  if (id < 2.5) { let a = abs(d); return d / max(a.x, max(a.y, a.z)) * 0.8 * R; }
  if (id < 3.5) { let u = g.x * 6.28318; let v = g.y * 6.28318; let rr = 0.85 * R + R * U.sShape2.x * cos(v); return vec3f(rr * cos(u), rr * sin(u), R * U.sShape2.x * sin(v)); }
  return d * R * 0.8;
}`;
  const PEASE = `
fn pease(u0: f32) -> f32 {
  if (u0 >= 1.0) { return u0; }                    // past the end of its route it carries on evenly
  let u = max(u0, 0.0); let m = U.sPulseZ.x;
  if (m < 0.5) { return u; }
  if (m < 1.5) { return 1.0 - (1.0 - u) * (1.0 - u) * (1.0 - u); }
  if (m < 2.5) { return u * u; }
  if (m < 3.5) { return u * u * (3.0 - 2.0 * u); }
  var q = 1.0 - u; q *= q; return 1.0 - q * q * (1.0 - u);
}`;
  const TN = `
fn tn(p: vec3f) -> f32 { return sin(p.x * 1.7 + 1.5 * sin(p.y * 1.3)) * sin(p.y * 1.9 + 1.5 * sin(p.z * 1.1)) * sin(p.z * 1.5 + 1.5 * sin(p.x * 2.1)); }
fn sHash(c: vec3f) -> f32 { return fract(sin(dot(c, vec3f(127.1, 311.7, 74.7))) * 43758.5453); }`;

  /* ------------------------------------------------------------ WGSL: relief ------------- */
  const RELIEF = (F) => `
// Relief is built in the shape's own 3D space, so it has no seams on any shape. dom() is that space, sliding with the drift.
fn dom(ps: vec3f) -> vec3f { return vec3f(ps.x - U.tMove.y * U.time.y, ps.z - U.tMove.z * U.time.y, ps.y); }
fn domInv(D: vec3f) -> vec3f { return vec3f(D.x + U.tMove.y * U.time.y, D.z, D.y + U.tMove.z * U.time.y); }
${on(F.relief, `
fn tLayers(Din: vec3f, t: f32) -> f32 {
  var D = Din;
  ${on(F.rwarp, `{                                  // fold: the ground is bent by a broad second noise before it is built
    let wq = D * 0.3;
    let wv = vec3f(snoise(vec3f(wq.xy, wq.z + t * 0.3 + 11.0)), snoise(vec3f(wq.xy + 5.2, wq.z + t * 0.3 + 23.0)), snoise(vec3f(wq.xy + 9.1, wq.z + t * 0.3 + 37.0)));
    D += wv * U.tVar1.w * 1.3 / max(U.tShape.x, 0.1);
  }`)}
  var ridge = U.tShape2.x;
  ${on(F.tmix, `ridge = mix(ridge, smoothstep(-0.25, 0.25, snoise(vec3f(D.xy * 0.11 + 77.0, D.z * 0.11 + t * 0.1))), U.tVar2.y);`)}
  var a = 0.5; var f = U.tShape.x; var s = 0.0; var w = 0.0;
  for (var i = 0; i < ${F.layers}; i++) {
    let fi = f32(i);
    var n = snoise(vec3f(D.xy * f, D.z * f + t * (1.0 + fi * 0.37) + fi * 7.1));
    n = mix(n, (1.0 - abs(n)) * 2.0 - 1.0, ridge);                 // ridged: sharp crests, soft valleys
    var keep = 1.0;                                                // erosion: fine detail survives on high ground only
    if (i > 0) { keep = mix(1.0, smoothstep(-0.55, 0.45, s / max(w, 1e-3)), U.tVar2.x); }
    s += n * a * keep; w += a;
    f *= 2.03; a *= U.tShape.w;
  }
  return s / max(w, 1e-3);
}
${on(F.landmarks, `
// landmarks: now and then a feature unlike the rest: a great peak, a flat-topped mesa or a canyon
fn landmark(q: vec2f, base: f32) -> f32 {
  let L = 3.2 * U.tVar2.w;
  let cell = floor(q / L);
  if (hash12(cell + 91.7) > U.tVar2.z) { return base; }
  let c = (cell + 0.3 + 0.4 * vec2f(hash12(cell + 3.3), hash12(cell + 8.8))) * L;
  let r = L * (0.16 + 0.14 * hash12(cell + 4.4)); let d = length(q - c);
  let kind = hash12(cell + 12.1); let A = U.tShape.y * (1.2 + 1.2 * hash12(cell + 6.6));
  if (kind < 0.45) { return base + A * 1.1 * exp(-pow(d / r, 1.6) * 2.2); }
  if (kind < 0.75) { return base + A * 0.45 * (1.0 - smoothstep(r * 0.55, r * 1.25, d)); }
  let ang = hash12(cell + 2.2) * 3.14159;
  let dir = vec2f(cos(ang), sin(ang));
  let off = dot(q - c, vec2f(-dir.y, dir.x)); let along = dot(q - c, dir);
  return base - A * 0.9 * exp(-off * off / (r * r * 0.05)) * (1.0 - smoothstep(r * 1.5, r * 2.6, abs(along)));
}`)}
// how far the new relief has taken over at this spot (0 old, 1 new)
fn newMix(ps: vec3f) -> f32 {
  if (U.tNew.x <= 0.0) { return 0.0; }
  if (U.tNew.y > 0.5 && U.tNew.y < 1.5) { return 1.0 - smoothstep(U.tNew.z - U.tNew.w, U.tNew.z, length(ps - U.tNewO.xyz)); }
  if (U.tNew.y < 0.5) { return 1.0; }
  return smoothstep(0.25, 0.75, U.tNew.x);
}`)}
// the height of the relief over a point of the surface
fn relH(ps: vec3f) -> f32 {
  ${on(F.relief, `
  let D = dom(ps); let mt = U.tMove.x; let nm = newMix(ps);
  var h = tLayers(D + vec3f(U.tSeed.xy, 0.0), mt);
  if (nm > 0.0) { h = mix(h, tLayers(D + vec3f(U.tSeed.zw, 0.0), mt), nm); }             // the next relief, wherever it has arrived
  ${on(F.peaky, `{ let e = 1.0 + 2.2 * U.tVar1.z; let hn = clamp(h * 0.5 + 0.5, 0.0, 1.0); h = (pow(hn, e) - pow(0.5, e)) * 2.0 / (1.0 - pow(0.5, e)) * 0.6; }`)}
  ${on(F.regions, `{                                 // regions: broad areas of flat plain and of high mountains
    let rq = (D + vec3f(U.tSeed.xy, 0.0)) * 0.07 / U.tVar1.y;
    let rg = smoothstep(-0.45, 0.55, snoise(vec3f(rq.xy, rq.z + mt * 0.05 + 3.0)));
    h *= mix(1.0, mix(0.15, 1.75, rg), U.tVar1.x);
  }`)}
  h *= U.tShape.y;
  ${on(F.landmarks, `h = landmark(D.xy + U.tSeed.xy, h);`)}
  if (U.tGrid.y > 0.001) { h = floor(h / U.tGrid.y + 0.5) * U.tGrid.y; }                 // terraces
  let zN = 1.35 * U.sShape.w; let back = clamp((zN - ps.z) / (2.0 * zN), 0.0, 1.0);
  h += U.tShape2.y * back * back;                                  // the far side rises into a skyline
  h += U.tShape2.z * sin(D.x * U.tShape2.w + U.tMove.w) * cos(D.y * U.tShape2.w * 0.8 - U.tMove.w * 0.7);   // a slow heave
  return h;`, `return 0.0;`)}
}`;
  const COLUMNS = `
// Columns: a stem standing on the surface. Returns how far up it this particle sits (x) and how visible it is (y).
fn colLocal(h: f32, cell: vec3f, cq: vec3f, burstX: f32, stem: f32, t: f32) -> vec2f {
  let peak = smoothstep(-0.2, 0.7, h / max(U.tShape.y, 1e-3));
  var tall = U.tSpike.y * mix(1.0, peak, U.tSpike.w * step(0.001, U.tShape.y)) * mix(1.0, 0.25 + 1.5 * pow(sHash(cell + 5.1), 2.0), U.tCol2.x);
  if (U.tCol2.y > 0.001) { tall *= 1.0 + U.tCol2.y * (0.4 + 1.2 * sHash(cell + 61.7)); }   // the kick: every stem jumps, some more than others
  if (U.tBurstS.x > 0.001) {                                       // a burst: stems shoot up, in a wave or all together
    var wv = 1.0;
    if (U.tBurstS.w < 0.5) { let bx = (burstX - U.tBurstS.y) / U.tBurstS.z; wv = exp(-bx * bx); }
    tall = max(tall, U.tSpike.y * 0.5) * (1.0 + U.tBurstS.x * wv * (2.0 + 4.0 * sHash(cell + 9.7)));
  }
  let own = sHash(cell + 2.3);
  let ph = mix(own * 6.2832, dot(cq, vec3f(1.3, 0.9, 1.1)), U.tSpkC.w);
  if (U.tSpkB.x > 0.001) { tall *= max(0.05, 1.0 + U.tSpkB.x * sin(t * U.tSpkB.y * (0.7 + 0.6 * own) + ph)); }   // growing and shrinking
  var f = stem; var fade = 1.0;
  if (abs(U.tSpkB.z) > 0.001) {                                    // streaming carries points up or down the stem
    f = fract(stem + t * U.tSpkB.z * (0.6 + 0.8 * own) / max(tall, 0.05) * 0.25);
    fade = smoothstep(0.0, 0.08, f) * (1.0 - smoothstep(0.85, 1.0, f));
  }
  return vec2f(tall * pow(f, 0.8), fade);
}
fn clusterKeeps(cell: vec3f, cq: vec3f) -> bool {
  if (U.tCol.w > 0.5 && sHash(cell + 53.1) > 0.6) { return false; }   // scattered: uneven gaps
  if (U.tVar3.x <= 0.001) { return true; }
  let grove = smoothstep(-0.35, 0.35, snoise(cq * 0.35 / U.tVar3.y + vec3f(U.tSeed.xy * 0.01, 1.7)));
  return sHash(cell + 41.3) <= mix(1.0, grove, U.tVar3.x);
}`;
  const CRUST = `
// Crust is raised where the particles are placed (not in the motion), so it can snap out on the beat.
struct CrustR { h: f32, ra: f32, rt: f32 }
fn crustH(p: vec3f, n: vec3f) -> CrustR {
  let style = U.sSpike.w; var hh = 0.0; var hs = 0.5; var hs2 = 0.5; var ra = 0.0; var rt = 0.0;
  let dr = U.sSpikeB.z * vec3f(0.3, 1.0, 0.2);
  if (style > 0.5 && style < 1.5) {                // ridges at three scales
    var q = p / U.sSpike.y * 0.9 + dr;
    q += U.sSpikeE.x * 0.6 * vec3f(tn(q * 0.5), tn(q * 0.5 + 7.3), tn(q * 0.5 + 13.1));
    let r1 = 1.0 - abs(sin(q.x + 1.3 * sin(q.y * 0.9)) * sin(q.y * 1.1 + 1.2 * sin(q.z)));
    let q2 = q * 2.3 + 5.1;
    let r2 = 1.0 - abs(sin(q2.x + 1.3 * sin(q2.z * 0.9)) * sin(q2.z * 1.1 + 1.2 * sin(q2.y)));
    let q3 = q * 4.7 + 11.3;
    let r3 = 1.0 - abs(sin(q3.y + sin(q3.x)) * sin(q3.z + sin(q3.y)));
    let t = 0.6 * r1 * r1 + 0.3 * r2 * r2 * r1 + 0.1 * r3 * r1;
    hh = pow(clamp((t - (1.0 - U.sSpikeB.y)) / max(U.sSpikeB.y, 0.05), 0.0, 1.0), U.sSpike.z);
    let cq = floor(q * 0.7);
    hs = sHash(cq); hs2 = sHash(cq + 17.3);
  } else {                                         // cones, crystals and needles on a body-centred cubic lattice
    let sc = select(1.0, 0.45, style > 2.5);
    var a = p / (U.sSpike.y * sc) + dr;
    a += U.sSpikeE.x * 0.55 * vec3f(tn(a * 0.55), tn(a * 0.55 + 7.3), tn(a * 0.55 + 13.1));
    let c1 = floor(a + 0.5); let c2 = floor(a) + 0.5;
    var d1 = a - c1; var d2 = a - c2;
    d1 -= n * dot(d1, n); d2 -= n * dot(d2, n);
    let near1 = dot(d1, d1) < dot(d2, d2);
    let d = select(d2, d1, near1); let c = select(c2, c1, near1);
    hs = sHash(c); hs2 = sHash(c + 17.3);
    var x = 0.0;
    if (style > 1.5 && style < 2.5) {              // crystals: three-sided shards, each turned its own way
      let t1 = normalize(cross(n, select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(n.y) < 0.9))); let t2 = cross(n, t1);
      let ang = hs2 * 6.2832; var m = -1.0;
      for (var k = 0; k < 3; k++) { let a2 = ang + f32(k) * 2.0944; m = max(m, dot(d, cos(a2) * t1 + sin(a2) * t2)); }
      x = max(0.0, 1.0 - m / 0.24);
    } else { x = max(0.0, 1.0 - length(d) / (select(0.42, 0.24, style > 2.5) * mix(1.0, 0.4 + 0.75 * sHash(c + 71.7), U.sSpikeE.w))); }
    ra = hs2 * 6.2832; rt = sHash(c + 29.9);
    hh = pow(x, U.sSpike.z);
    hh *= mix(1.0, 0.15 + 0.85 * hs, select(U.sSpikeB.x, max(U.sSpikeB.x, 0.5), style > 2.5));
    hh *= step(sHash(c + 41.1), U.sSpikeB.y);      // coverage: some lattice points stay flat
  }
  if (U.sSpikeE.y > 0.001) {                       // patches: clumps of tall crust with low or bare ground between
    let pm = smoothstep(-0.25, 0.45, tn(p / U.sSpike.y * 0.3 * U.sSpikeE.z + dr * 0.5 + 3.7) + 0.35 * tn(p / U.sSpike.y * 0.8 * U.sSpikeE.z + 9.1));
    hh *= mix(1.0, pm, U.sSpikeE.y);
  }
  if (U.sSpikeC.x > 1.5) {                         // wave: a crest sweeping across; pop: each one fires on its own clock
    var m = 0.0;
    if (U.sSpikeC.x < 2.5) { m = 0.5 + 0.5 * sin(dot(p, vec3f(0.6, 1.0, 0.3)) * 3.0 / U.sShape.w - U.sSpikeC.y); m *= m; }
    else { let fr = fract(U.sSpikeC.y * 0.12 + hs * 7.0); m = min(1.0, fr / 0.05) * exp(-max(0.0, fr - 0.05) * 4.0); }
    hh *= 1.0 - U.sSpikeC.z + U.sSpikeC.z * m;
  }
  if (U.sSpikeD.x > 0.001) {                       // magnet: crust rises under the pointer
    let dp = p - U.sSpikeP.xyz;
    hh *= mix(1.0, exp(-dot(dp, dp) / (U.sSpikeP.w * U.sSpikeP.w)) * U.sSpikeD.z, U.sSpikeD.x);
  }
  var sg = 1.0;
  if (U.sSpikeC.w > 1.5) { sg = select(-1.0, 1.0, hs2 > 0.5); } else if (U.sSpikeC.w > 0.5) { sg = -1.0; }
  return CrustR(hh * sg, ra, rt);
}`;

  /* ------------------------------------------------------------ WGSL: sim + place kernel -- */
  const kc = (F, ns, src) => (ns.some((n) => (F.nk >> n) & 1) ? src : '');   // a force kind's code goes in only while some force is of that kind
  const buildSim = (F) => WGSL_COMMON + WGSL_SIM_IO + SDF(F) + PEASE + TN + RELIEF(F) + on(F.columns, COLUMNS) + on(F.crust, CRUST) + `
fn curl(p: vec3f) -> vec3f {
  let g1 = snoiseG(p).g; let g2 = snoiseG(p + vec3f(31.4, 7.1, -12.3)).g; let g3 = snoiseG(p + vec3f(-9.2, 45.7, 18.6)).g;
  return vec3f(g3.y - g2.z, g1.z - g3.x, g2.x - g1.y);
}
${on(F.field, `
// THE OPEN FIELD: no shape, only a box of space whose edges wrap round
fn fieldWrap(p: vec3f) -> vec3f { let B = select(U.fieldB.xyz, vec3f(U.fieldB.xy, U.fieldB.z * 4.2), U.cld.x > 0.5); return p - 2.0 * B * floor((p + B) / (2.0 * B)); }
// THE CLOUD: an oval that fills the view, its density following warped gyroid sheets (veils, wisps and hollows),
// thin from front to back so a force punches clean through, with a sparse deep field far in front and behind
// that never comes into focus. Placed by rejection: up to 24 tries, each kept as often as the cloud is dense there.
fn cloudHome(i: u32, salt: u32) -> vec4f {
  let B = U.fieldB.xyz; let R = U.sShape.w;
  let h = pcg(i * 747796405u + salt * 2891336453u + 17u);
  let deep = rnd4(h + 3u).x < U.cld2.y;
  var x = 0.0; var y = 0.0; var z = 0.0;
  for (var k = 0u; k < 24u; k++) {
    let r = rnd4(h + k * 0x9E3779B9u); let r2 = rnd4(h + k * 0x85EBCA77u + 7u);
    let ang = r.x * 6.2831853; let rad = sqrt(r.y); x = cos(ang) * rad; y = sin(ang) * rad;
    if (deep) { z = (0.5 + 3.3 * (r.z + r2.z + r2.w) / 3.0) * select(-1.0, 1.0, r.w < 0.5) * B.z; }   // [cloud edge 2026-12-19] thickest round 2 x Depth, thinning out to nothing at 0.5 and 3.8: an even spread from 1.2 to 3.8 began and ended on flat planes, seen side-on as straight lines
    else { z = (r.z + r.w + r2.x - 1.5) / 1.5 * B.z; }
    let edge = sqrt(max(1.0 - rad * rad, 0.0));
    let dens = select(edge * (U.cld2.x + (1.0 - U.cld2.x) * cloudSheet(vec3f(x * B.x, y * B.y, z) / R)), edge, deep);
    if (r2.y < dens) { break; }
  }
  return vec4f(x * B.x, y * B.y, z, select(0.0, 1.0, deep));
}
fn fieldHome(i: u32, r: vec4f) -> vec3f {
  if (U.cld.x > 0.5) { return cloudHome(i, 1u).xyz; }
  let B = U.fieldB.xyz; let lay = U.fieldP.x;
  if (lay > 1.5) { let L = max(U.fieldP.y, 1.0); let k = f32(i % u32(L)); return vec3f((r.x * 2.0 - 1.0) * B.x, (r.y * 2.0 - 1.0) * B.y, select(0.0, (k / (L - 1.0) * 2.0 - 1.0) * B.z * 0.9, L > 1.5)); }
  if (lay > 0.5) {                                                // an even lattice through the box
    let m = pow(U.count.x / max(B.x * B.y * B.z, 1e-6), 1.0 / 3.0);
    let nx = max(1u, u32(m * B.x)); let ny = max(1u, u32(m * B.y)); let nz = max(1u, u32(m * B.z));
    let j = i % (nx * ny * nz);
    let c = vec3f(f32(j % nx), f32((j / nx) % ny), f32(j / (nx * ny))) + 0.5;
    return (c / vec3f(f32(nx), f32(ny), f32(nz)) * 2.0 - 1.0) * B;
  }
  return (r.xyz * 2.0 - 1.0) * B;
}
fn fieldSpawn(r: vec4f, r2: vec4f) -> vec3f {                     // where one is born: anywhere, or at a null or a floating light
  let z = r2.x * 2.0 - 1.0; let a = r2.y * 6.2831853; let dir = vec3f(sqrt(max(0.0, 1.0 - z * z)) * cos(a), z, sqrt(max(0.0, 1.0 - z * z)) * sin(a));
  if (U.fieldP.z > 0.5) {
    let nn = u32(U.fnN.x); let nl = u32(U.sFLP.x);
    if (nn > 0u) { let C = U.fnP[min(u32(r.x * f32(nn)), nn - 1u)]; return C.xyz + dir * C.w * 0.25 * r.z; }
    if (nl > 0u) { let C = U.sFLO[min(u32(r.x * f32(nl)), nl - 1u)]; return toLocal(C.xyz) + dir * U.sShape.w * 0.05 * r.z; }
  }
  if (U.cld.x > 0.5) { return cloudHome(u32(r.y * 16777216.0) ^ (u32(U.time.y * 61.0) * 2654435761u), 3u).xyz; }   // reborn somewhere the cloud is dense
  return (r.yzw * 2.0 - 1.0) * U.fieldB.xyz;
}`)}
${on(F.popsx, `
fn kindPush(p: vec3f, isB: bool) -> vec3f {   // Avoid: each kind leaves where the other is crowded; Are hunted: the first kind runs toward the second, which flees
  let u = p / U.vGrid2.z * 0.5 + 0.5; let e = U.vGrid.z;
  let dx = textureSampleLevel(gridD, gridSmp, u + vec3f(e, 0.0, 0.0), 0.0).xy - textureSampleLevel(gridD, gridSmp, u - vec3f(e, 0.0, 0.0), 0.0).xy;
  let dy = textureSampleLevel(gridD, gridSmp, u + vec3f(0.0, e, 0.0), 0.0).xy - textureSampleLevel(gridD, gridSmp, u - vec3f(0.0, e, 0.0), 0.0).xy;
  let dz = textureSampleLevel(gridD, gridSmp, u + vec3f(0.0, 0.0, e), 0.0).xy - textureSampleLevel(gridD, gridSmp, u - vec3f(0.0, 0.0, e), 0.0).xy;
  let g = select(vec3f(dx.y, dy.y, dz.y), vec3f(dx.x, dy.x, dz.x), isB);   // the other kind's crowding
  let rel = U.vPop.y; let rk = U.vPopCol.w;
  var k = 0.0;
  if (rel > 0.5 && rel < 1.5) { k = 1.5 * rk; } else if (rel > 1.5 && rel < 2.5) { k = select(-0.8, 1.5, isB) * rk; }
  let v = -g * k; let l = length(v);
  return select(v, v * 1.5 / l, l > 1.5);
}
fn kindSplat(p: vec3f, isB: bool) {
  let gc = vec3u(clamp((p / U.vGrid2.z * 0.5 + 0.5) * ${GRID_N}.0, vec3f(0.0), vec3f(${GRID_N - 0.001})));
  atomicAdd(&ACC[((gc.z * ${GRID_N}u + gc.y) * ${GRID_N}u + gc.x) * 16u + select(12u, 13u, isB)], 1);
}`)}
${on(F.crowd, `
fn crowdAt(u: vec3f) -> f32 { let d = textureSampleLevel(gridD, gridSmp, u, 0.0).xy; return max((d.x + d.y) * U.vCrowd.y - 1.0, 0.0); }   // how much fuller than evenly filled
fn crowdPush(p: vec3f) -> vec3f {   // crowding [2026-12-18]: grains leave where they are packed tighter than at rest, so a squeezed lump spreads and piles instead of passing through itself
  let u = p / U.vGrid2.z * 0.5 + 0.5; let e = U.vGrid.z;
  let g = vec3f(crowdAt(u + vec3f(e, 0.0, 0.0)) - crowdAt(u - vec3f(e, 0.0, 0.0)), crowdAt(u + vec3f(0.0, e, 0.0)) - crowdAt(u - vec3f(0.0, e, 0.0)), crowdAt(u + vec3f(0.0, 0.0, e)) - crowdAt(u - vec3f(0.0, 0.0, e)));
  let v = -g * U.vCrowd.x; let l = length(v);
  return select(v, v * 3.0 / l, l > 3.0);
}
fn crowdSplat(p: vec3f) {
  let gc = vec3u(clamp((p / U.vGrid2.z * 0.5 + 0.5) * ${GRID_N}.0, vec3f(0.0), vec3f(${GRID_N - 0.001})));
  atomicAdd(&ACC[((gc.z * ${GRID_N}u + gc.y) * ${GRID_N}u + gc.x) * 16u + 12u], 1);
}`)}
${on(F.vol || F.free || F.even, `
fn gradOf(t: texture_3d<f32>, uvw: vec3f) -> vec3f {   // which way the density of the grid rises
  let e = U.vGrid.z;
  return vec3f(textureSampleLevel(t, gridSmp, uvw + vec3f(e, 0.0, 0.0), 0.0).w - textureSampleLevel(t, gridSmp, uvw - vec3f(e, 0.0, 0.0), 0.0).w,
               textureSampleLevel(t, gridSmp, uvw + vec3f(0.0, e, 0.0), 0.0).w - textureSampleLevel(t, gridSmp, uvw - vec3f(0.0, e, 0.0), 0.0).w,
               textureSampleLevel(t, gridSmp, uvw + vec3f(0.0, 0.0, e), 0.0).w - textureSampleLevel(t, gridSmp, uvw - vec3f(0.0, 0.0, e), 0.0).w);
}`)}
${on(F.heat, `
// Heat: particles warm up near the floating lights and in the front of a pulse, and cool again
fn heatStep(h0: f32, p: vec3f, dt: f32) -> f32 {
  var gain = 0.0;
  let nl = i32(U.sFLP.x); let rr = U.sFLP.y * U.sFLP.y;
  for (var k = 0; k < nl; k++) { let Lo = U.sFLO[k]; let d = toLocal(Lo.xyz) - p; gain += Lo.w * exp(-dot(d, d) / rr); }
  gain *= U.vHeat.x;
  if (U.sPulseZ.z > 0.5 && U.vHeat2.x > 0.001) {
    for (var k = 0; k < 8; k++) {
      let O = U.sPulseO[k];
      if (O.w >= 0.0) {
        let b = (length(p - O.xyz) - U.sPulseV.y * min(pease(U.sPulseV.x * O.w / U.sPulseV.y), 1.0)) / (0.14 * U.sShape.w);
        gain += exp(-b * b) * exp(-O.w * 1.2) * U.vHeat2.x * 4.0;
      }
    }
  }
  return clamp((h0 + gain * dt * 2.0) * exp(-U.vHeat.y * dt), 0.0, 0.99);
}`)}
${on(F.lane, `
// A point on a lane. Lanes are laid over the shape by the same even map the pinned particles use, then bent:
// turbulence slides them along and toward the ridges of a noise field, voids open holes they part round,
// vortices wind them. Nothing is traced, so any particle can find its place on its line on its own.
struct LP { p: vec3f, n: vec3f, edge: f32, sink: f32, t: vec3f, u: f32, h: f32 }
var<private> gShell: f32 = 0.0;                              // how strongly a burst front is passing through the point just placed
fn vnoise1(x: f32) -> f32 { let i = floor(x); var f = x - i; f = f * f * (3.0 - 2.0 * f); return mix(sHash(vec3f(i, 17.3, 4.1)), sHash(vec3f(i + 1.0, 17.3, 4.1)), f); }
fn revealVis(lane: f32, ph: f32) -> vec2f {                  // the lines draw themselves in at the start: x what is visible yet, y the bright head of the stroke
  let lD = rnd4(u32(lane) * 2654435761u + 17u).w;
  let front = mix(0.12, 1.6, U.lRef.w) - lD * 0.45;
  return vec2f(1.0 - smoothstep(front - 0.05, front, ph), exp(-max(front - ph, 0.0) * 45.0) * (1.0 - U.lRef.w) * 3.0);
}
// Slipstream's pointer void, bursts and ripples: they act on the placed point. Returns the point and how much brighter it is.
fn lplace(p0: vec3f, n: vec3f, rOff: vec3f, rOffLen: f32, rAlpha: f32) -> vec4f {
  var pos = p0; var boost = 1.0; gShell = 0.0; let un = U.lRef.y;
  if (U.lPtr.w > 0.0005) {
    let d = pos - U.lPtr.xyz; let r = max(length(d), 1e-4);
    let r2 = pow(r * r * r + U.lPtr.w * U.lPtr.w * U.lPtr.w, 1.0 / 3.0);
    pos = U.lPtr.xyz + d / r * r2; boost += U.lLook2.y * 1.4 * (r2 - r) / U.lPtr.w;
  }
  for (var e = 0; e < 6; e++) {
    let ev = U.lEv[e]; let kind = U.lEvK[e].x; let age = U.lMisc.y - ev.w;
    if (kind < 0.5 || age < 0.0) { continue; }
    let dl = (pos - ev.xyz) / un; let r = length(dl);
    var tg = dl - n * dot(dl, n); tg /= max(length(tg), 1e-4);
    if (kind < 1.5) {
      if (age > U.lBurstP.z) { continue; }
      let k = age / U.lBurstP.z; let front = U.lBurstP.y * age; let wd = 0.16 + front * 0.13;
      var sh = (r - front) / wd; sh = exp(-sh * sh);
      let dec = (1.0 - k) * (1.0 - k); let amp = U.lBurstP.x * sh * dec;
      pos += (tg * amp * (0.55 + 0.9 * rOffLen) + n * rOff.z * amp * 1.4) * un;
      boost += U.lBurstP.w * sh * dec * (0.4 + rAlpha); gShell += sh * dec;
    } else {
      if (age > U.lRipP.w) { continue; }
      let k = age / U.lRipP.w; let x = r - U.lRipP.z * age; let lam = U.lRipP.y;
      var env = exp(-x * x / (lam * lam * 0.04)); if (x < 0.0) { env = exp(x / (lam * 1.6)); }
      let fall = env * pow(1.0 - k, 1.5) / (1.0 + r * 0.35);
      let wv = sin(6.2831853 * x / lam) * fall;
      pos += (n * U.lRipP.x * wv + tg * U.lRipP.x * 0.6 * cos(6.2831853 * x / lam) * fall) * un;
      boost += U.lMisc.x * max(wv, 0.0) * min(U.lRipP.x * 8.0, 1.5);
    }
  }
  return vec4f(pos, boost);
}
// FLOW LINES: the emitter's own surface current (as Flowing particles feel it), at a clock of the lines' own
fn surfFlow(p: vec3f, n: vec3f, T: f32) -> vec3f {
  let R = U.sShape.w; let turb = U.sFlow.y; let q = p * U.sFlow.z + U.sSeed.xyz;
  let g1 = snoiseG(q * 0.5 + vec3f(0.0, 0.0, T * 0.02)).g;
  let g2 = snoiseG(q * 1.25 + vec3f(T * 0.041, 13.1, 0.0)).g;
  var g3 = vec3f(0.0); let fineW = 0.22 * turb;
  if (fineW > 0.002) { g3 = snoiseG(q * 3.1 + vec3f(27.0, T * 0.09, 0.0)).g; }
  let g = g1 * 0.5 + g2 * 1.25 * (0.3 + 0.35 * turb) + g3 * 3.1 * fineW;
  var flow = cross(n, g) * 1.3;
  ${on(F.style > 0, `{
    let gt = g2 * 1.25 * (0.3 + 0.35 * turb) + g3 * 3.1 * fineW;
    let ax = vec3f(0.0, 1.0, 0.0);
    var ar = cross(ax, p); ar -= n * dot(ar, n);
    let al = length(ar); ar = select(vec3f(0.0), ar / max(al, 1e-6), al > 1e-4);
    var base = vec3f(0.0);
    ${F.style === 1 ? `base = ar * sin(p.y / R * 3.14159 * U.sFlow3.x) * 1.5;`
    : F.style === 2 ? `base = (ar + (ax - n * dot(ax, n)) * U.sFlow3.y) * 1.2;`
    : F.style === 3 ? `for (var k = 0; k < 6; k++) { let Sp = U.sFlowPts[k]; var d = p - Sp.xyz; d -= n * dot(d, n); base += d * Sp.w / (dot(d, d) + 0.04 * R * R); }
      base *= 0.35 * R; { let bl = length(base); if (bl > 2.0) { base *= 2.0 / bl; } }`
    : `{ let cn = snoiseG(q * 0.47 * U.sFlow3.x + vec3f(0.0, 0.0, T * 0.03)); base = -sign(cn.n) * (cn.g - n * dot(cn.g, n)) * 1.6; }`}
    flow = base * 1.3 + cross(n, gt) * 0.5;   // [styles 2026-12-15] the pattern leads; the swirls on top are calmer than in Swirl, so Bands, Spiral, Sources and Cells read (was base + swirls * 1.3)
  }`)}
  return flow;
}
// VOIDS on the lines: each opens the lines round it (or, a lens, magnifies them); returns the place and how squeezed it is
fn laneVoids(h0: vec3f, n: vec3f, snap: bool) -> vec4f {
  var hp = h0; var edge = 0.0;
  for (var k = 0; k < 8; k++) {                                            // voids: the lines open round each one and close behind it
    let Vd = U.lVoid[k];
    if (Vd.w > 0.0) {
      var vc = Vd.xyz; var d3 = hp - vc; var dn = 0.0;
      if (U.lVoid2.x > 0.5) {                                              // on the surface: the void is a circle on the skin, and the lines part along it
        vc -= sdfN(vc) * sdf(vc); vc -= sdfN(vc) * sdf(vc); d3 = hp - vc; dn = dot(d3, n);
        if (abs(dn) > Vd.w * 2.0) { continue; } d3 -= n * dn;
      }
      let d = length(d3) + 1e-5;
      if (U.lVoidP.x > 0.0) {                                              // a lens: the lines run through it, opened up in its middle and crowded at its rim
        let x = d / Vd.w;
        if (x < 1.0) { let m = U.lVoidP.x; let k = 1.0 + m * x; hp = vc + n * dn + d3 * ((1.0 + m) / k); edge = max(edge, max(0.0, 1.0 - (1.0 + m) / (k * k)) * 1.5); }
      } else {
        let r = Vd.w * U.lVoidP.y * (1.0 - smoothstep(3.0 * Vd.w, 6.0 * Vd.w, d));
        let d2 = sqrt(d * d + r * r);
        hp = vc + n * dn + d3 / d * d2; edge = max(edge, r * r / (d2 * d2));
      }
      if (U.lVoid2.x > 0.5 && snap) { hp -= sdfN(hp) * sdf(hp); }   // (back onto the skin)
    }
  }
  return vec4f(hp, edge);
}
fn lanePoint(lane: f32, ph: f32, delay: f32) -> LP {
  let R = U.sShape.w; let NL = U.lLine.y;
  let isFlat = U.sShape.x > 0.5 && U.sShape.x < 1.5 && U.sShape.z < 0.001;        // a flat sheet: nothing is folded back onto it
  // the disc and the funnel are sheets too: a point is laid on them exactly, so nothing is projected back
  let isOpen = U.sShape.x > 4.5 && U.sShape.x < 6.5 && U.sShape.z < 0.001;
  var hp = vec3f(0.0); var n = vec3f(0.0, 1.0, 0.0); var edge = 0.0; var sink = 1.0; var lift = 0.0; var tng = vec3f(0.0); var gq = vec2f(0.5); var uu = 0.5;
  let traced = ${F.ltrace ? 'U.lTrace.x > 0.5' : 'false'};
  ${on(F.ltrace, `if (traced) {
    // TRACED: look the line up in the tracer's table, as it stands at this moment (less the particle's own delay)
    let Lc = u32(U.lTrace.y); let Sc = u32(U.lTrace.z); let LS = Lc * Sc; let line = min(u32(lane), Lc - 1u);
    let fs = clamp(ph, 0.0, 1.0) * f32(Sc - 1u); let i0 = min(u32(fs), Sc - 1u); let i1 = min(i0 + 1u, Sc - 1u); let sf = fs - f32(i0);
    let o0 = line * Sc + i0; let o1 = line * Sc + i1;
    let mt = LN[4u * LS + line];
    let b0 = LN[LS + o0]; let b1 = LN[LS + o1];
    let pA = mix(LN[o0], LN[o1], sf); let pB = mix(b0, b1, sf);
    let pM = mix(LN[2u * LS + o0], LN[2u * LS + o1], sf); let pT = mix(LN[3u * LS + o0], LN[3u * LS + o1], sf);
    // the line's target slides from pT to pB over 1 / mt.y seconds and then holds; the line is a critically damped spring
    // (stiffness mt.w) chasing it, released with position pA and velocity pM
    var q: vec4f; let tl = U.lTrace.w - mt.x - delay;
    if (tl < 0.0) { q = vec4f(pA.xyz + pM.xyz * tl, pA.w); }
    else {
      let D = 1.0 / mt.y; let w = mt.w; let t1 = min(tl, D); let e1 = exp(-w * t1);
      let Vt = (pB - pT) / D; let lag = 2.0 * Vt / w; let y0 = pA - pT + lag; let yv = pM - Vt; let c = yv + w * y0;
      var x = (y0 + c * t1) * e1 - lag;
      if (tl > D) { let v = (yv - w * t1 * c) * e1 + Vt; let t2 = tl - D; x = (x + (v + w * x) * t2) * exp(-w * t2); }
      q = pT + Vt * t1 + x;
    }
    // the sheet, laid over the shape: x along the lanes, y across them, z off the surface
    var g = vec2f(0.5 + q.x / U.lTrace2.x, 0.5 + q.y / U.lTrace2.x);
    let dg = normalize(b1.xy - b0.xy + vec2f(1e-6, 0.0)) * 0.01;
    if (!isFlat && !isOpen) { g.y = clamp(g.y, 0.002, 0.998); }
    gq = g; uu = mt.z * 0.5 + 0.5;
    hp = pinStart(U.sShape.x, g, R); var h2 = pinStart(U.sShape.x, g + dg, R);
    if (U.sShape.z > 0.001) { hp = mix(hp, pinStart(U.sShape.y, g, R), U.sShape.z); h2 = mix(h2, pinStart(U.sShape.y, g + dg, R), U.sShape.z); }
    tng = normalize(h2 - hp + vec3f(1e-6, 0.0, 0.0));
    if (isOpen) { n = sdfN(hp); } else if (!isFlat) { n = sdfN(hp); hp -= n * sdf(hp); }
    lift = q.z * U.lTrace2.y * R;
    edge = max(q.w - 1.0, 0.0); sink = smoothstep(-0.6, -0.05, q.w);
  }`)}
  let fount = U.lFount.x > 0.5 && !traced;
  if (fount) {
    // FOUNTAIN: every line springs from one root at the base, rises, fans out by its plume and curls over at the tip
    let NP = max(U.lFount2.x, 1.0); let pl = lane % NP; let li = floor(lane / NP); let nIn = max(ceil(NL / NP), 1.0);
    let hP = sHash(vec3f(pl, 4.1, 9.3)); let hL = sHash(vec3f(lane, 1.7, 5.9));
    let pa = select((pl + 0.5) / NP - 0.5, 0.0, NP < 1.5) * 2.0 * U.lFount.z * 0.5 + (hP - 0.5) * 0.15;   // the plume's lean
    let la = ((li + 0.5) / nIn - 0.5) * U.lFount2.y + (hL - 0.5) * U.lFount2.y / nIn;                 // the line's place in its plume
    let a0 = pa + la; let sg = select(-1.0, 1.0, a0 >= 0.0);
    let Ht = U.lFount.y * R * (0.75 + 0.35 * hP) * (0.9 + 0.2 * hL);
    let az = (sHash(vec3f(lane, 8.3, 2.2)) - 0.5) * 3.14159 * U.lFount2.z + (hP - 0.5) * 1.2 * U.lFount2.z;   // round the stem, for depth
    let sw = U.lFount2.w * (0.15 * sin(U.lLineV.w * 0.7 + hP * 6.28) + 0.08 * sin(U.lLineV.w * 1.9 + hL * 6.28));
    var q = vec2f(0.0); var dir = vec2f(0.0, 1.0); let steps = 14.0; let sEnd = clamp(ph, 0.0, 1.0);
    for (var k = 0; k < 14; k++) {                                          // walk up the line: the angle opens with height, and curls over at the tip
      let s = (f32(k) + 0.5) / steps * sEnd;
      let th = a0 * (0.25 + 1.1 * s) + sg * U.lFount.w * s * s * s * 1.6 + sw * s * s;
      dir = vec2f(sin(th), cos(th)); q += dir * (sEnd / steps);
    }
    let ca = cos(az); let sa = sin(az);
    hp = vec3f(q.x * ca, q.y - 0.55, q.x * sa) * Ht + vec3f(0.0, -0.45 * U.lFount.y * R, 0.0);
    tng = normalize(vec3f(dir.x * ca, dir.y, dir.x * sa)); n = normalize(cross(tng, vec3f(-sa, 0.0, ca)) + vec3f(1e-5));
    gq = vec2f(ph, 0.5 + a0 / 6.2832); uu = lane / max(NL, 1.0);
    if (U.lTurb.x > 0.001) { let qn = hp * U.lTurb.y / R + vec3f(0.0, U.lTurb.w, 0.0) + U.sSeed.xyz * 0.1; hp += curl(qn * 0.6) * U.lTurb.x * 0.05 * R * ph; }
  } else if (!traced) {
    // BENT: a straight lane laid over the shape, then bent by turbulence
    let v = (lane + 0.5 + (sHash(vec3f(lane, 3.1, 7.7)) - 0.5) * (1.0 - U.lLine.z) * 40.0) / NL;
    let g = vec2f(0.5 + (ph - 0.5) * U.lFlow.w, clamp(0.5 + (v - 0.5) * U.lLag.w, 0.002, 0.998));
    gq = g; uu = v;
    hp = pinStart(U.sShape.x, g, R);
    if (U.sShape.z > 0.001) { hp = mix(hp, pinStart(U.sShape.y, g, R), U.sShape.z); }
    if (!isOpen) { let ca = cos(U.lFlow.z); let sa = sin(U.lFlow.z);          // which way the lines run
      if (U.sShape.x > 0.5 && U.sShape.x < 1.5) { let k = 1.0 / (abs(ca) + abs(sa)); hp = vec3f((ca * hp.x + sa * hp.z) * k, hp.y, (-sa * hp.x + ca * hp.z) * k); }
      else { hp = vec3f(ca * hp.x - sa * hp.y, sa * hp.x + ca * hp.y, hp.z); } }
    n = sdfN(hp); if (!isOpen) { hp -= n * sdf(hp); }
    if (U.lTurb.x > 0.001) {
      let q = hp * U.lTurb.y / R + vec3f(0.0, U.lTurb.w, 0.0) + U.sSeed.xyz * 0.1;
      let gs = snoiseG(q * 0.6).g; let gt = gs - n * dot(gs, n);
      hp += (cross(n, gt) + gt * U.lTurb.z) * U.lTurb.x * 0.09 * R / U.lTurb.y;
    }
  }
  if (gNoVoid < 0.5) { let vv = laneVoids(hp, n, !isFlat); hp = vv.xyz; edge = max(edge, vv.w); }   // voids: the lines open round each one and close behind it
  ${on(F.vort, `if (!traced) {
    let nv = i32(U.sVortP.x);
    for (var k = 0; k < nv; k++) {                                         // vortices wind the lines round them; with pull they swallow them
      { let grp = u32(U.sVortD[k].y + 0.5); if (grp > 0u && ((u32(U.eMask.x + 0.5) >> grp) & 1u) == 0u) { continue; } }   // (an emitter can ignore the force a vortex is)
      let Cv = U.sVort[k]; let A = U.sVortN[k];
      var d3 = toScene(hp) - Cv.xyz; let fall = exp(-dot(d3, d3) / (A.w * A.w));
      let ang = Cv.w * 1.5 * fall; let ca = cos(ang); let sa = sin(ang);
      d3 = d3 * ca + cross(A.xyz, d3) * sa + A.xyz * dot(A.xyz, d3) * (1.0 - ca);
      hp = toLocal(Cv.xyz + d3 * (1.0 - clamp(U.sVortD[k].x, -1.0, 1.0) * 0.7 * fall));
      if (U.sVortD[k].x > 0.05) { sink = min(sink, 1.0 - smoothstep(0.55, 0.95, fall)); }
    }
  }`)}
  // back onto the surface after the bending. A flat sheet is left as it is: its lines may run a little past its edge, and never fold round it.
  if (fount) { } else if (isOpen) { n = sdfN(hp); } else if (!isFlat) { n = sdfN(hp); hp -= n * sdf(hp); } else { n = vec3f(0.0, 1.0, 0.0); }   // (a fountain stands free of the shape)
  if (U.sShape.x > 4.5 && U.sShape.x < 5.5) { let rn = gq.y - U.sDisc.y * gq.x; sink *= smoothstep(0.0, 0.08, rn) * (1.0 - smoothstep(0.92, 1.0, rn)); }   // lost over the disc's inner rim, faded at its edge
  var hgtS = 0.0;                                           // height off the sheet, in sheet units (for colour by height)
  if (traced) { hp += n * lift; hgtS = lift / max(U.lRef.y, 1e-5); }
  else {
    var ho = (sHash(vec3f(lane, 9.2, 1.3)) - 0.5) * U.lLine.w * R;
    if (U.lTurb2.x > 0.001) { ho += U.lTurb2.x * 0.3 * R * snoise(hp * U.lTurb2.y / R + vec3f(31.7, U.lTurb.w * 0.7, -12.3)); }   // the slow wave, off the surface
    hp += n * ho; hgtS = ho / max(U.lRef.y, 1e-5);
  }
  return LP(hp, n, edge, sink, tng, uu, hgtS);
}`)}
struct CP { c: vec3f, psi: vec3f, g: vec3f }                 // a curl flow together with the potential it is the curl of
fn turnCap(v0: vec3f, v1: vec3f, m: f32) -> vec3f {   // a swarm turns no faster than m radians this step: it banks instead of snapping round
  let l0 = length(v0); let l1 = length(v1);
  if (l0 < 1e-4 || l1 < 1e-4) { return v1; }
  let a = v0 / l0; let b = v1 / l1; let c = clamp(dot(a, b), -1.0, 1.0); let ang = acos(c);
  if (ang <= m) { return v1; }
  var ax = b - a * c; let al = length(ax);
  if (al < 1e-5) { ax = normalize(cross(a, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(a.y) > 0.9))); } else { ax /= al; }
  return (a * cos(m) + ax * sin(m)) * l1;
}
fn curlP(p: vec3f) -> CP {
  let a = snoiseG(p); let b = snoiseG(p + vec3f(31.4, 7.1, -12.3)); let c = snoiseG(p + vec3f(-9.2, 45.7, 18.6));
  return CP(vec3f(c.g.y - b.g.z, a.g.z - c.g.x, b.g.x - a.g.y), vec3f(a.n, b.n, c.n), a.g);
}
// AIR: two octaves of curl flow, the whole field creeping along all three axes so it never stands still
fn airAt(p: vec3f) -> vec3f {
  let R = U.sShape.w; let dr = U.time.y * U.drift.y;
  let q = p / R * U.drift.z + vec3f(dr * 0.35, dr, dr * 0.7) + U.sSeed.xyz * 0.1;
  ${F.airsim ? `var a = vec3f(0.0);
  if (U.drift.x > 0.0) { a = (curlP(q).c + curlP(q * 2.63 + vec3f(13.1, 7.7, 3.3)).c * 0.42) * U.drift.x * R * 0.22; }
  // the simulated air [2026-12-19]: read where this particle is in the scene's box, turned into this emitter's own space
  return a + eRT(textureSampleLevel(fluidT, gridSmp, toScene(p) / U.flBox.x * 0.5 + 0.5, 0.0).xyz) * (2.0 * U.flBox.x) * U.eFl.x;` : `return (curlP(q).c + curlP(q * 2.63 + vec3f(13.1, 7.7, 3.3)).c * 0.42) * U.drift.x * R * 0.22;`}
}
fn airBand(p: vec3f, n: vec3f) -> vec3f { let a = airAt(p); return a - n * dot(a, n) * 0.85; }   // the air along a surface, so what lives on it stays on it
fn dirOf(po: f32, az: f32) -> vec3f { return vec3f(sin(po) * cos(az), cos(po), sin(po) * sin(az)); }
// ARRANGEMENTS (as in Plexus): the direction of point kk of m in a pattern. Wrapped onto the shape by projecting along it.
fn layoutDir(lay: f32, kk: f32, m: f32, dv: f32, seed: u32) -> vec3f {
  let PI = 3.14159265; let TAU = 6.2831853;
  if (lay < 1.5) { return dirOf(acos(clamp(1.0 - 2.0 * (kk + 0.5) / m, -1.0, 1.0)), fract(kk * 0.38196601) * TAU); }          // even (Fibonacci)
  if (lay < 2.5) { let rings = min(dv, m); let ring = floor(kk * rings / m); let first = ceil(ring * m / rings); let cnt = ceil((ring + 1.0) * m / rings) - first;
    return dirOf(PI * (ring + 1.0) / (rings + 1.0), (kk - first) / max(cnt, 1.0) * TAU + ring * 0.5); }                       // latitude rings
  if (lay < 3.5) { let mer = min(dv, m); let me = floor(kk * mer / m); let first = ceil(me * m / mer); let cnt = ceil((me + 1.0) * m / mer) - first;
    return dirOf(PI * ((kk - first) + 0.5) / max(cnt, 1.0), me / mer * TAU); }                                                // longitude meridians
  if (lay < 4.5) { let cols = max(2.0, ceil(sqrt(m * 2.0))); let rows = max(1.0, ceil(m / cols)); let r = floor(kk / cols); let c = kk - r * cols;
    return dirOf(PI * (r + 1.0) / (rows + 1.0), c / cols * TAU); }                                                            // lat-lon grid
  if (lay < 5.5) { let t = (kk + 0.5) / m; return dirOf(acos(clamp(1.0 - 2.0 * t, -1.0, 1.0)), fract(t * dv) * TAU); }      // spiral
  if (lay < 6.5) { return dirOf(PI * 0.5, kk / m * TAU); }                                                                    // equator ring
  if (lay < 7.5) { let h = rnd4(seed * 7u + 11u); return dirOf(acos(1.0 - 2.0 * h.x), h.y * TAU); }                           // random
  if (lay < 8.5) {                                                                                                            // box: face grid
    let per = ceil(m / 6.0); let cols = max(1.0, ceil(sqrt(per))); let rows = max(1.0, ceil(per / cols)); let face = u32(kk) % 6u; let j = floor(kk / 6.0);
    let u = ((j % cols) + 0.5) / cols * 2.0 - 1.0; let v = ((floor(j / cols) % rows) + 0.5) / rows * 2.0 - 1.0;
    var f = vec3f(1.0, u, v);
    if (face == 1u) { f = vec3f(-1.0, v, u); } else if (face == 2u) { f = vec3f(u, 1.0, v); } else if (face == 3u) { f = vec3f(v, -1.0, u); } else if (face == 4u) { f = vec3f(u, v, 1.0); } else if (face == 5u) { f = vec3f(v, u, -1.0); }
    return normalize(f);
  }
  if (lay < 9.5) {                                                                                                            // box: edges
    let e = u32(kk) % 12u; let per = ceil(m / 12.0); let t = (floor(kk / 12.0) + 0.5) / per; let pr = e / 4u;
    let sa = select(-1.0, 1.0, ((e >> 1u) & 1u) == 1u); let sb = select(-1.0, 1.0, (e & 1u) == 1u); let cv = mix(-1.0, 1.0, t);
    var f = vec3f(cv, sa, sb); if (pr == 0u) { f = vec3f(sa, sb, cv); } else if (pr == 1u) { f = vec3f(sa, cv, sb); }
    return normalize(f);
  }
  let ci = u32(kk);                                                                                                           // box: corners
  return normalize(vec3f(select(-1.0, 1.0, (ci & 1u) == 1u), select(-1.0, 1.0, (ci & 2u) == 2u), select(-1.0, 1.0, (ci & 4u) == 4u)));
}
fn spawnOn(origin: vec3f, hh: f32) -> vec3f {      // a fresh particle, projected straight onto the current surface
  var p = origin;
  ${on(F.ink, `if (U.sSeed.w > 0.5) { return vec3f(p.x * 0.1, -1.0 + 0.05 * hh, p.z * 0.1) * U.sShape.w; }   // the plume's source`)}
  let pid = select(U.sShape.x, U.sShape.y, U.sShape.z > 0.5);
  if (pid > 0.5 && pid < 1.5) {                     // plane: spread evenly over the whole square (a point on the sphere dropped straight down only covers a disc)
    let ln = length(p) + 1e-6; let ux = p.z / ln; let uz = atan2(p.y, p.x) / 3.14159265;   // (both even over -1..1)
    p = vec3f(ux * 1.349, 1.0, uz * 1.349);
  }
  p *= U.sShape.w * mix(1.0, 0.25 + 0.75 * hh, U.sFlow3.w);
  for (var k = 0; k < 6; k++) { p -= sdfN(p) * sdf(p); }
  ${on(F.veil, `for (var k = 0u; k < 8u; k++) {                    // veils: born where the cloud's sheets are dense
    let hs = pcg(bitcast<u32>(origin.x) ^ pcg(bitcast<u32>(origin.z) + k * 0x9E3779B9u + u32(U.time.y * 37.0)));
    if (f32(hs >> 8u) / 16777216.0 < veilD(p / U.sShape.w)) { break; }
    let rr = rnd4(hs + 11u); let z = rr.x * 2.0 - 1.0; let th = rr.y * 6.2831853; let sz = sqrt(max(0.0, 1.0 - z * z));
    p = vec3f(sz * cos(th), sz * sin(th), z) * 1.3 * U.sShape.w;
    for (var j = 0; j < 6; j++) { p -= sdfN(p) * sdf(p); }
  }`)}
  return p;
}
fn spawnInner(dir: vec3f) -> vec3f {                 // a fresh particle on the shape inside the shape
  var p = U.sInner.xyz + normalize(dir + vec3f(1e-4, 2e-4, 3e-4)) * U.sInner.w * 1.05;
  for (var k = 0; k < 6; k++) { p -= sdfN(p) * sdf(p); }
  return p;
}
fn rippleAt(p: vec3f) -> f32 {
  var disp = 0.0;
  for (var k = 0; k < 12; k++) {
    let rp = U.sRip[k];
    if (rp.w >= 0.0) {
      let front = rp.w * U.sRipP.y;
      let x = length(p - rp.xyz) - front;
      let env = exp(-rp.w * 0.45) * smoothstep(0.0, 0.15, front) * (1.0 - smoothstep(2.2, 3.4, front / max(U.sShape.w, 0.3)));
      disp += U.sRipP.x * U.sRipA[k / 4][k % 4] * env * exp(-x * x / (U.sRipP.z * U.sRipP.z)) * cos(x / U.sRipP.z * 2.2);
    }
  }
  return disp;
}
// Pushes that act on every particle, flowing or pinned: burst, collapse / spread, the pointer, pulse shock,
// shockwaves, a pull to the centre, churn, the kick's blast, jets, lines between lights, the hollow core.
var<private> gLineP: f32 = 0.0;
var<private> gNoVoid: f32 = 0.0;   // (a line particle meets the voids after its lag, so a moving void keeps its round shape)
var<private> gSpd: f32 = 1.0;                                // speed factor the forces ask for this step (drag, rush, the warps)
var<private> gPaint: f32 = 0.0;                              // how strongly this particle is painted, and by which force
var<private> gPaintK: f32 = 0.0;
var<private> gGripV: vec3f = vec3f(0.0);                    // grip: the motion the forces set outright, weighted,
var<private> gGripS: f32 = 0.0;                              // the sum of those weights,
var<private> gGripW: f32 = 0.0;                              // and how firmly they hold all together
fn gripApply(v: vec3f, dt: f32) -> vec3f {                   // a gripping force takes over the particle's motion instead of only adding to it
  if (gGripW < 1e-4) { return v; }
  return mix(v, eRT(gGripV / max(gGripS, 1e-4)), gGripW * (1.0 - exp(-20.0 * dt)));
}
var<private> gImpact: f32 = 0.0;                            // how hard the shield (or a Part force) struck this particle this step
var<private> gDith: f32 = 0.5;                               // a per-particle, per-frame dither, so slow fades never stall on the rounding
fn fallW(z: f32, x: f32) -> f32 {                            // how a force fades toward the edge of its reach
  if (z < 0.5) { let s1 = clamp(1.0 - x * x, 0.0, 1.0); return s1 * s1; }
  if (z < 1.5) { return clamp(1.0 - x, 0.0, 1.0); }
  if (z < 2.5) { return 1.0 - smoothstep(0.85, 1.0, x); }
  return 1.0 / (1.0 + 4.0 * x * x);
}
fn packHP(h: f32) -> f32 {                                   // heat, paint and the painting force in the fraction of the class
  return (min(floor(clamp(h * 0.5, 0.0, 1.0) * 255.0 + gDith), 255.0) + min(floor(clamp(gPaint, 0.0, 1.0) * 255.0 + fract(gDith * 7.31)), 255.0) * 256.0 + clamp(gPaintK, 0.0, 15.0) * 65536.0) / 1048576.0;
}                              // 1 while a line particle is being pushed: lines have their own burst
${on(F.pwall, `
// THE PARENT'S WALL: an emitter set Inside or Around another keeps its particles on the right side of that one's shape
// (its plain form: sphere, plane, box or donut; the rest count as a sphere). ePar xyz: where the parent sits, from here.
fn pwallD(q: vec3f) -> f32 {
  let x = q - U.ePar.xyz; let R = U.ePar2.y; let id = U.ePar2.x;
  if (id > 0.5 && id < 1.5) { return sheetSD(x, R * 1.35, R); }
  if (id > 1.5 && id < 2.5) { return sdBox(x, vec3f(R * 0.8) * U.ePar3.xyz, 0.0); }
  if (id > 2.5 && id < 3.5) { let t = vec2f(length(x.xy) - R * 0.85, x.z); return length(t) - R * U.ePar3.w; }
  return length(x) - R;
}
fn parentWall(pp: ptr<function, vec3f>, vv: ptr<function, vec3f>) {
  let side = U.ePar2.z;                                          // 1: stay inside it, 2: stay outside it
  let d = pwallD(*pp); let gap = 0.01 * U.ePar2.y;
  let bad = select((d < gap), (d > -gap), side < 1.5);
  if (!bad) { return; }
  let e = 0.002 * max(U.ePar2.y, 0.1);
  let g = normalize(vec3f(pwallD(*pp + vec3f(e, 0.0, 0.0)) - pwallD(*pp - vec3f(e, 0.0, 0.0)), pwallD(*pp + vec3f(0.0, e, 0.0)) - pwallD(*pp - vec3f(0.0, e, 0.0)), pwallD(*pp + vec3f(0.0, 0.0, e)) - pwallD(*pp - vec3f(0.0, 0.0, e))) + vec3f(1e-6));
  let nIn = select(-g, g, side > 1.5);                            // the way back to its side
  *pp = *pp + nIn * (abs(d) + gap);
  let vn = dot(*vv, nIn); if (vn < 0.0) { *vv = *vv - nIn * vn * (1.0 + U.ePar2.w); }   // off the wall, bouncing a little
}`)}
fn forces(p0: vec3f, n0: vec3f, v0: vec3f, dt: f32, r: vec4f) -> vec3f {
  let p = toScene(p0); let n = eR(n0);                                      // (forces, the pointer, bolts and shocks live in the scene's space, which is the first emitter's)
  var v = eR(v0); let R = U.sShape.w;
  ${on(F.nulls, `{                                              // FORCES: invisible points that act on what is round them, each in its own way
    let nn = i32(U.fnN.x);
    for (var k = 0; k < nn; k++) {
      { let grp = u32(U.fnD[k].w + 0.5); if (grp > 0u && ((u32(U.eMask.x + 0.5) >> grp) & 1u) == 0u) { continue; } }   // (an emitter can ignore any force)
      let C = U.fnP[k]; let A = U.fnA[k]; let B = U.fnB[k];
      var d = p - C.xyz;
      if (U.fnE[k].z > 0.5) {                                     // on the surface: its centre held on this emitter's skin, and it acts along the skin only
        var c0 = toLocal(C.xyz); c0 -= sdfN(c0) * sdf(c0); c0 -= sdfN(c0) * sdf(c0);
        d = p - toScene(c0); let dn = dot(d, n); if (abs(dn) > max(C.w, 1e-3)) { continue; } d -= n * dn;
      }
      let dl = length(d) + 1e-5; let rad = max(C.w, 1e-3); let x = dl / rad;
      ${on(F.fshield, `{ let H = U.fnH[k];                          // SHIELD: a ball round the force (or light) that nothing gets through, parted round like water
        if (H.w > 0.001) {
          let Rs = rad * H.w; let Vf = H.xyz; let a0 = C.xyz - Vf * dt;
          let sw2 = C.xyz - a0; let tA = clamp(dot(p - a0, sw2) / max(dot(sw2, sw2), 1e-8), 0.0, 1.0);   // tested along the stretch it moved this step, so it carves a tunnel
          let rl = p - (a0 + sw2 * tA); let r = max(length(rl), 1e-4); let nn = rl / r;
          if (r < Rs * 4.0) {
            let rc = max(r, Rs * 0.85); let dip = pow(Rs / rc, 3.0) * 0.5;
            v += (nn * dot(Vf, nn) * 3.0 - Vf) * dip * U.shld2.x * min(1.0, dt * 6.0);
            let pen = Rs - r;
            if (pen > 0.0) {
              let ap = dot(v - Vf, nn);
              v += nn * pen * U.shld.x * dt;
              v -= nn * ap * (1.0 - exp(-dt * select(U.shld.y * 0.55, U.shld.y, ap < 0.0)));
              gImpact = max(gImpact, max(-ap, 0.0) / Rs);
              if (r < Rs * U.shld.z) { v += nn * (Rs * U.shld.z - r) / max(dt, 1e-3); v -= nn * min(dot(v - Vf, nn), 0.0); }
            }
          }
        } }`)}
      let ty = i32(A.x + 0.5);
      var w = fallW(A.z, x);
      if (A.w > 0.001 && w > 0.002) {                           // breakup: inside its reach the force comes in drifting patches, tearing the form unevenly
        let bn = snoise(d * 2.6 / rad + vec3f(B.w * 5.0, U.time.y * 0.35, B.w * 2.0 - U.time.y * 0.2));
        w *= mix(1.0, smoothstep(-0.15, 0.45, bn) * 1.6, A.w);
      }
      let far = ty == 6 || ty == 7 || ty == 8 || ty == 19 || ty == 20 || ty == 23 || ty == 3 || ty == 24;    // these reach past their size
      if (w < 0.002 && !far) { continue; }
      if ((ty == 8 && x > 5.0) || ((ty == 19 || ty == 20) && fallW(A.z, x * 0.5) < 0.002) || (ty == 6 && abs(x - fract(B.w)) > 0.42) || (ty == 7 && x > 1.65) || (ty == 23 && x > 4.0 + length(B.xyz) * dt / rad) || ((ty == 3 || ty == 24) && (x > 2.6 || (w < 0.002 && abs(U.fnD[k].y) < 0.001)))) { continue; }   // past what even the far-reaching kinds touch
      let rd = d / dl; let s = A.y * R * dt; let ax = B.xyz; let D = U.fnD[k]; let spn = D.x; let drw = D.y; let vIn = v;
      switch ty {
        ${kc(F, [1], `case 1: { v += rd * w * s * 9.0; }                                                       // push: shoves outward`)}
        ${kc(F, [2], `case 2: {                                               // pull: drawn in toward it, or onto a perimeter round it (a shell or a ring)
          let G = U.fnG[k];
          if (G.x < 0.5) { v -= rd * w * s * 9.0 * smoothstep(0.0, 0.2, x); }
          else {
            let R0 = rad * G.y; var e = rd * (R0 - dl); var tg = cross(ax, rd);
            if (G.x > 1.5) { let hh = dot(d, ax); let pl = d - ax * hh; let pr = length(pl) + 1e-5; let pu = pl / pr; e = pu * R0 - d; tg = cross(ax, pu); }
            let el = length(e) + 1e-6; let ed = e / el; let th = G.z * rad * 0.35;
            let reach = max(0.0, el - th);                        // inside its thickness nothing pulls
            v += ed * min(reach, rad) / rad * w * s * 14.0;
            let near = 1.0 - smoothstep(th, th + rad * 0.45, el); // close to the perimeter: the speed toward it is eased off, so they land instead of overshooting
            let vr = dot(v, ed); v -= ed * vr * near * min(1.0, dt * 9.0);
            let tl = length(tg); if (abs(G.w) > 0.001 && tl > 1e-4) { v += tg / tl * G.w * (1.0 - near * 0.0) * (1.0 - smoothstep(th + rad * 0.3, th + rad * 0.8, el)) * rad * dt * 3.0; }   // drifting round it
          }
        }`)}
        ${kc(F, [3], `case 3: { let tg = cross(ax, d); v += tg / rad * w * s * 9.0 * spn - (d - ax * dot(d, ax)) / rad * w * s * (1.5 + 6.0 * drw);    // swirl round its axis
          let ow = (1.0 - w) * (1.0 - smoothstep(1.2, 2.6, x)) * drw;   // [2026-12-18] Draw in: a second, wider field round the swirl (out to 2.6 x its size), as round a real vortex: what is near drifts in toward the axis, turning slower the farther out it is
          if (abs(ow) > 0.001) { let pl = d - ax * dot(d, ax); let pr = length(pl) + 1e-5; let pu = pl / pr; v += (cross(ax, pu) * spn * 2.5 / max(pr / rad, 0.6) - pu * 3.0) * ow * s; }
        }`)}
        ${kc(F, [4], `case 4: { v += curl(p * 1.8 / rad + vec3f(B.w * 7.0, B.w * 3.0, 0.0)) * w * s * 7.0; }  // scatter: churned apart`)}
        ${kc(F, [5], `case 5: { v += (-rd * (x - 0.55 + 0.4 * drw) * 14.0 + cross(ax, rd) * 7.0 * spn) * w * s; }              // orbit: gathered onto a shell, circling`)}
        ${kc(F, [6], `case 6: { let ring = fract(B.w); let g = (x - ring) / 0.12; v += rd * exp(-g * g) * (1.0 - ring) * s * 24.0; }   // pulses: rings of push sent out from it`)}
        ${kc(F, [7], `case 7: {                                                // void: a ball nothing can be inside; what reaches it slides round its edge
          let soft = select(select(select(0.6, 0.02, A.z > 1.5), 0.15, A.z > 0.5), 0.3, A.z < 0.5);
          if (x < 1.0) { v += rd * (1.0 - x) * rad * min(1.0 / max(dt, 1e-4), 60.0) * (0.3 + 0.2 * min(A.y, 2.0)); gSpd *= 0.6; }
          else if (x < 1.0 + soft) { v += rd * (1.0 - (x - 1.0) / soft) * s * 3.0; }
        }`)}
        ${kc(F, [8], `case 8: {                                                // gravity: falls in harder the nearer it gets, and keeps its swing
          let x2 = max(x, 0.18); let wg = clamp(1.0 - x / 5.0, 0.0, 1.0);
          v -= rd * s * 1.4 * (1.0 + drw) / (x2 * x2) * wg * wg * smoothstep(0.0, 0.15, x);
          v += cross(ax, rd) * s * 0.9 * spn / max(x, 0.3) * wg * wg;
        }`)}
        ${kc(F, [9], `case 9: { v += ax * w * min(A.y * 5.0 * dt, 1.0); }                                    // wake: takes on the force's own motion (axis carries its velocity)`)}
        ${kc(F, [24], `case 24: {                                               // grab [2026-12-17]: what is inside is carried as one body: it takes the force's own motion, and turns with it round its axis
          let tgt = U.fnH[k].xyz + cross(ax, d) * spn * 2.5;
          v += (tgt - v) * w * (1.0 - exp(-A.y * 8.0 * dt));
          let ow = (1.0 - w) * (1.0 - smoothstep(1.2, 2.6, x)) * drw;   // [2026-12-18] Draw in: a second, wider field round the hold (out to 2.6 x its size) that slowly feeds what is near into it, turning the same way
          if (abs(ow) > 0.001) { v += (cross(ax, rd) * spn * 1.5 - rd * 2.5) * ow * s; }
        }`)}
        ${kc(F, [10], `case 10: { gSpd *= exp(-w * A.y * 5.0 * dt); }                                          // drag: everything slows inside`)}
        ${kc(F, [11], `case 11: { gSpd *= 1.0 + w * A.y * 3.0 * dt; }                                          // rush: everything speeds up inside`)}
        ${kc(F, [12], `case 12: {                                               // ring: gathered onto a circle round its axis, running along it
          let hh = dot(d, ax); let pl = d - ax * hh; let pr = length(pl) + 1e-5; let pu = pl / pr;
          v += (pu * (0.6 - 0.45 * drw) * rad - d) / rad * w * s * 12.0 + cross(ax, pu) * w * s * 7.0 * spn;
        }`)}
        ${kc(F, [13], `case 13: {                                               // disc: flattened onto a spinning plane
          let hh = dot(d, ax); let pl = d - ax * hh;
          v += (-ax * hh / rad * 14.0 + cross(ax, d) / rad * 6.0 * spn - pl / rad * (0.8 + 6.0 * drw)) * w * s;
        }`)}
        ${kc(F, [14], `case 14: {                                               // clump: beaded into droplets that hold together
          let cs = rad * 0.22; let cell = floor(p / cs);
          let hh = fract(sin(dot(cell, vec3f(12.9898, 78.233, 37.719))) * 43758.5453);
          let ctr = (cell + 0.5 + (vec3f(hh, fract(hh * 7.13), fract(hh * 13.7)) - 0.5) * 0.5) * cs;
          v += (ctr - p) / cs * w * s * 8.0; gSpd *= exp(-w * 2.0 * dt);
        }`)}
        ${kc(F, [15], `case 15: {                                               // shear: one side of a plane slides one way, the other side the other
          let hh = dot(d, ax); let t1 = normalize(cross(ax, normalize(vec3f(sin(B.w * 3.1), 0.37, cos(B.w * 2.3)))));
          v += t1 * sign(hh) * smoothstep(0.0, 0.04, abs(hh) / rad) * w * s * 9.0;
        }`)}
        ${kc(F, [16, 17], `case 16, 17: {                                           // bulge / pinch: the form swells or squeezes as it passes, nothing thrown
          let sg = select(-1.0, 1.0, ty == 16);
          v += rd * sg * (1.0 - x) * min(x * 4.0, 1.0) * s * 8.0 * step(x, 1.0); gSpd *= exp(-w * 5.0 * dt);
        }`)}
        ${kc(F, [18], `case 18: { v += cross(ax, d) * (dot(d, ax) / rad) * w * s * 10.0 * spn / rad; gSpd *= exp(-w * 3.0 * dt); }   // twist: wrung round its axis`)}
        ${kc(F, [19], `case 19: { let wl = fallW(A.z, x * 0.5); v -= rd * wl * s * 5.0 * smoothstep(0.0, 0.3, x); }          // bait: what is near is drawn to follow it`)}
        ${kc(F, [20], `case 20: {                                               // predator: what is near flees and scatters
          let wl = fallW(A.z, x * 0.5);
          v += rd * wl * s * 10.0 + curl(p * 2.4 / rad + vec3f(B.w * 5.0, U.time.y * 0.5, 0.0)) * wl * s * 3.0; gSpd *= 1.0 + wl * 2.0 * dt;
        }`)}
        ${kc(F, [21], `case 21: {                                               // paint: no push at all; what it passes through takes its colour, then fades
          let a = clamp(w * A.y * 2.0, 0.0, 1.0);
          if (a > gPaint) { gPaint = min(a, gPaint + 8.0 * dt); gPaintK = f32(k); }
        }`)}
        ${kc(F, [23], `case 23: {                                               // part: a ball the cloud parts round like water: pushed ahead, slipping round its sides, closing behind; a fast one carves a tunnel
          let Vf = ax; let a0 = C.xyz - Vf * dt;
          let sw2 = C.xyz - a0; let tA = clamp(dot(p - a0, sw2) / max(dot(sw2, sw2), 1e-8), 0.0, 1.0);
          let rl = p - (a0 + sw2 * tA); let r = max(length(rl), 1e-4); let nn = rl / r;
          let rc = max(r, rad * 0.85); let dip = pow(rad / rc, 3.0) * 0.5;
          v += (nn * dot(Vf, nn) * 3.0 - Vf) * dip * min(1.0, dt * 6.0) * min(A.y, 3.0);
          let pen = rad - r;
          if (pen > 0.0) { let ap = dot(v - Vf, nn); v += nn * pen * U.shld.x * dt; v -= nn * ap * (1.0 - exp(-dt * select(U.shld.y * 0.55, U.shld.y, ap < 0.0)));
            gImpact = max(gImpact, max(-ap, 0.0) / rad);
            if (r < rad * U.shld.z) { v += nn * (rad * U.shld.z - r) / max(dt, 1e-3); } }
        }`)}
        default: {}
      }
      if (D.z > 0.001 && ty != 7 && ty != 10 && ty != 11 && ty != 21) {   // grip: what this force does becomes the motion itself, not a slow push
        let wi = clamp(D.z * max(w, select(0.0, fallW(A.z, x * 0.5), ty == 19 || ty == 20)), 0.0, 1.0);
        if (wi > 0.002) { gGripV += (v - vIn) / max(dt, 1e-4) * 0.25 * wi; gGripS += wi; gGripW = 1.0 - (1.0 - gGripW) * (1.0 - wi); }
      }
    }
  }`)}
  if (U.sBurst2.z > 0.001) {                                   // collapse / spread
    let e = U.sBurst2.z * U.sBurst2.w;
    if (U.sBurst2.y < 1.5) { v += (-p * 2.8 + cross(vec3f(0.0, 1.0, 0.0), p) * 1.2) * e * dt; v *= 1.0 - min(0.9, 2.5 * U.sBurst2.z * dt); }
    else { v += normalize(n + (r.xyz - 0.5) * 1.2) * e * 1.6 * dt; }
  }
  if (U.sBurst.w > 0.001) { let d = p - U.sBurst.xyz; v += normalize(d + vec3f(1e-4)) * exp(-dot(d, d) * 0.6) * U.sBurst.w * U.sBurst2.x * 9.0 * dt * (1.0 - gLineP); }
  ${on(F.bolt, `if (U.bPull.x > 0.001 || U.bPull.w > 0.001) {          // a strike draws particles into its channel, or sweeps them along it
    let dc = p - U.bBound.xyz;
    if (dot(dc, dc) < U.bPull.z * U.bPull.z) {
      var bd = 1e9; var bv = vec3f(0.0); var bt = vec3f(0.0);
      for (var k = 0u; k < 48u; k++) {
        if (f32(k) >= U.bBolt.w) { break; }
        let A = LN[${TABLE_BOLT}u + k * 2u];
        if (A.w <= U.bBolt.z) {
          let B = LN[${TABLE_BOLT}u + k * 2u + 1u]; let ab = B.xyz - A.xyz;
          let dd3 = p - A.xyz - ab * clamp(dot(p - A.xyz, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0); let dd = dot(dd3, dd3);
          if (dd < bd) { bd = dd; bv = dd3; bt = ab; }
        }
      }
      let fall0 = exp(-bd / (U.bPull.y * U.bPull.y)); let fall = fall0 * smoothstep(0.0, 0.03, sqrt(bd));
      v -= bv * inverseSqrt(bd + 1e-6) * fall * U.bPull.x * dt * 14.0;
      v += normalize(bt + vec3f(0.0, 1e-6, 0.0)) * fall0 * U.bPull.w * dt * 22.0;
    }
  }
  if (U.bMisc.x > 0.001) {                                       // charge: everything trembles
    let px = r.xy * 97.0;
    v += (vec3f(hash12(px + U.time.y * 41.0), hash12(px + U.time.y * 59.0 + 1.3), hash12(px + U.time.y * 67.0 + 2.9)) - 0.5) * U.bMisc.x * 0.6 * 7.0 * dt * U.sShape.w;
  }`)}
  let pmode = U.sPtrN.w;
  if (U.sPtr.w > 0.001 && pmode > 0.5) {                       // pointer tools
    var d = p - U.sPtr.xyz; let prad = U.sPtrV.w;
    if (U.sRay.w > 0.5) {                                      // reaching through the scene: measured from the pointer's ray, so it moves particles at any depth
      var pe = p; if (r.w < U.nNode.y) { pe += n * U.sShape.w * mix(U.nNode2.x, U.nNode2.y, 0.5); }   // (the outer layer is drawn out on its shell)
      let rv = pe - U.sRay.xyz; d = rv - U.sRayD.xyz * max(dot(rv, U.sRayD.xyz), 0.0);
    }
    let fall = exp(-dot(d, d) / (prad * prad)) * U.sPtr.w;
    let dir = normalize(d + vec3f(1e-4));
    let k = 1.2 * max(U.sFlow2.z, 0.5) * dt;
    if (pmode < 1.5) { v += dir * fall * k; }                                                    // push
    else if (pmode < 2.5) { v -= dir * fall * k * smoothstep(0.02, 0.2, length(d)); }            // pull
    else if (pmode < 3.5) { v = mix(v, U.sPtrV.xyz, clamp(fall * dt * 5.0, 0.0, 1.0)); v += cross(n, d) * fall * 3.0 * dt; }   // stir
    else if (pmode < 4.5) { let ax = select(U.sPtrN.xyz, U.sRayD.xyz, U.sRay.w > 0.5); let dt3 = d - ax * dot(d, ax); v += (cross(ax, dt3) * 2.4 - dt3 * 1.5) * fall * dt * 3.0; }   // whirlpool
  }
  ${on(F.shield, `if (U.sPtr.w > 0.001 && pmode > 5.5) {        // SHIELD: an invisible ball under the cursor that nothing gets through
    let Rs = U.sPtrV.w; let a0 = select(U.sPtr.xyz, U.sPtrP.xyz, U.sPtrP.w > 0.5);
    // tested against the stretch the pointer travelled this frame, so a fast swipe carves a tunnel instead of jumping through
    let sw = U.sPtr.xyz - a0; let tA = clamp(dot(p - a0, sw) / max(dot(sw, sw), 1e-8), 0.0, 1.0);
    let rel = p - (a0 + sw * tA); let r = max(length(rel), 1e-4); let nn = rel / r;
    let st = min(U.sPtr.w, 1.5); let Vp = U.sPtrV.xyz;
    // the air it pushes aside (flow round a moving ball: ahead, round its sides, closing behind) and a slow dance round it
    let rc = max(r, Rs * 0.85); let dip = pow(Rs / rc, 3.0) * 0.5;
    var add = (nn * dot(Vp, nn) * 3.0 - Vp) * dip * U.shld2.x;
    let rn = r / Rs; let sax = normalize(vec3f(0.22 * sin(U.time.y * 0.11), 0.3 * cos(U.time.y * 0.07), 0.93));
    add += cross(sax, nn) * U.shld.w * Rs * min(rn, U.shld2.z * pow(max(rn, 1e-3), -1.5));
    v += add * st * min(1.0, dt * 6.0);
    let wob = sin(nn.x * 3.1 + U.time.y * 1.3) * sin(nn.y * 2.7 - U.time.y * 0.9) * sin(nn.z * 3.7 + U.time.y * 1.1);   // its skin breathes, like a soap film
    let shell = Rs * (1.0 + 0.04 * wob) * min(st, 1.0); let pen = shell - r;
    if (pen > 0.0) {
      let ap = dot(v - Vp, nn);
      v += nn * pen * U.shld.x * dt;                             // a stiff spring out
      v -= nn * ap * (1.0 - exp(-dt * select(U.shld.y * 0.55, U.shld.y, ap < 0.0)));   // close to critically damped: shoved along, not pinged off, so dust piles up on its leading side
      gImpact = max(gImpact, max(-ap, 0.0) / max(Rs, 1e-3));
      let core = shell * U.shld.z;                               // and a hard core nothing reaches
      if (r < core) { v += nn * (core - r) / max(dt, 1e-3); v -= nn * min(dot(v - Vp, nn), 0.0); }
    }
  }`)}
  if (U.sPulseZ.z > 0.5 && U.sPulseV.z > 0.001) {              // shock: the front of each pulse nudges particles outward as it passes
    for (var k = 0; k < 8; k++) {
      let O = U.sPulseO[k];
      if (O.w >= 0.0) {
        let d = p - O.xyz; let l = length(d) + 1e-4;
        let b = (l - U.sPulseV.y * min(pease(U.sPulseV.x * O.w / U.sPulseV.y), 1.0)) / (0.14 * R);
        v += d / l * exp(-b * b) * U.sPulseV.z * exp(-O.w * 1.2) * dt * 7.0;
      }
    }
  }
  for (var k = 0; k < 4; k++) {                                // shockwaves: rings spreading over the shape, shoving what they pass out and up
    let Sw = U.tShock[k];
    if (Sw.w >= 0.0) {
      var d = p - Sw.xyz; let x = length(d) - Sw.w;
      d -= n * dot(d, n);
      let prof = exp(-x * x / (U.tShockP.x * U.tShockP.x));
      v += normalize(d / max(length(d), 1e-3) + n * (U.tShockP.z + 0.05)) * prof * U.tShockA[k] * dt * 25.0;
    }
  }
  if (abs(U.tPull.w) > 0.001) { let dc = -p; let l = length(dc) + 1e-4; v += dc / l * min(l, 1.0) * U.tPull.w * dt * 6.0; }
  if (U.tTurb.x > 0.001) {
    let q = p * U.tTurb.y;
    v += vec3f(snoise(vec3f(q.xy, q.z + U.tTurb.z)), snoise(vec3f(q.yz + 17.1, q.x + U.tTurb.z)), snoise(vec3f(q.zx + 31.7, q.y + U.tTurb.z))) * U.tTurb.x * dt * 6.0;
  }
  if (U.tBlast.x > 0.0) {                                      // a blast: one kick of velocity, outward, off the surface, or every which way
    var dir = n;
    if (U.tBlast.y < 0.5) { dir = normalize(p + n * 0.4 + vec3f(1e-5)); }
    else if (U.tBlast.y > 2.5) { dir = normalize(U.vShake.xyz + (r.xzy - 0.5) * 0.5); }     // a shake: everything thrown the same way
    else if (U.tBlast.y > 1.5) { dir = normalize(r.xzy - 0.5 + 1e-4); }
    v += dir * U.tBlast.x * (0.35 + 1.3 * r.w);
  }
  ${on(F.jets, `{                                             // jets: a stream blown in from a mouth on the surface, widening as it goes
    let nj = i32(U.vJetP.x);
    for (var k = 0; k < nj; k++) {
      { let grp = (u32(U.vJetP.z + 0.5) >> (3u * u32(k))) & 7u; if (grp > 0u && ((u32(U.eMask.x + 0.5) >> grp) & 1u) == 0u) { continue; } }
      let J = U.vJet[k]; let D = U.vJetD[k];
      let d = p - J.xyz; let al = dot(d, D.xyz);
      if (al > -0.1 * D.w && al < U.vJetP.y) {
        let rad = d - D.xyz * al; let rr = D.w * (1.0 + 1.5 * max(al, 0.0) / U.vJetP.y);
        let w = exp(-dot(rad, rad) / (rr * rr)) * (1.0 - max(al, 0.0) / U.vJetP.y);
        v += (D.xyz - rad / rr * 0.25) * J.w * w * dt * 9.0;
      }
    }
  }`)}
  ${on(F.lines, `if (abs(U.vLineP.y) > 0.001) {               // lines between lights draw particles onto them
    let ns = i32(U.vLineP.x); let rr = U.vLineP.w;
    for (var k = 0; k < ns; k++) {
      let Sg = U.vLine[k]; let A = U.sFLO[i32(Sg.x)].xyz; let ab = U.sFLO[i32(Sg.y)].xyz - A;
      let d = A + ab * clamp(dot(p - A, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0) - p; let dd = dot(d, d);
      v += d * inverseSqrt(dd + 1e-5) * exp(-dd / (rr * rr)) * smoothstep(0.0, 0.08 * rr, sqrt(dd)) * U.vLineP.y * Sg.z * dt * 6.0;
    }
  }`)}
  ${on(F.hollow, `{ let hl = length(p); v += p / max(hl, 1e-4) * (1.0 - smoothstep(U.sVortQ.y * (1.0 - 0.7 * U.sVortQ.z), U.sVortQ.y * 1.05, hl)) * R * dt * 9.0; }`)}
  return eRT(v);                                                 // (back into the emitter's own space)
}
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u32(U.count.x)) { return; }
  let st = PS[i];
  let ra = rnd4(i); let rb = rnd4(i + 0x68bc21ebu); let rc = rnd4(i + 0x3c6ef372u);
  let h = ra.x; let h2 = ra.y; let h3 = ra.z;
  let R = U.sShape.w; var dt = U.time.x; let flowT = U.time.z; let turb = U.sFlow.y;
  let iw = ${F.wt ? 'inertiaOf(i)' : '1.0'};                     // its weight (1 unless Weight is on)
  // which class this particle is: 0 flowing, 1 pinned, 2 inside. Its warmth rides in the same number.
  let ocls = i32(floor(st.a.w)); let hpk = round(fract(st.a.w) * 1048576.0);
  var heat = (hpk % 256.0) / 255.0 * 2.0; gPaint = (floor(hpk / 256.0) % 256.0) / 255.0 * exp(-dt * U.fnN.y); gPaintK = floor(hpk / 65536.0); gSpd = 1.0; gImpact = 0.0; gGripV = vec3f(0.0); gGripS = 0.0; gGripW = 0.0; gDith = fract(sin(f32(i % 65521u) * 12.9898 + U.time.y * 78.233) * 43758.5453);
  // LAYERS: one draw per particle deals it to a layer. The first share of the draw is the outer layer, the last share
  // is Inside (so the two never overlap, and every other test of rb.w < U.nNode.y still finds the outer layer);
  // a second draw picks the inner shape's coat from the rest. Each layer has one mode: its class follows from it.
  let isOuterP = rb.w < U.nNode.y;
  let isInP = rb.w >= 1.0 - U.layI.x;
  let inCoat = ${F.incoat ? `!isOuterP && !isInP && rnd4(i + 0x51ed27u).x < U.inCoat.y` : 'false'};
  var cls = i32(U.layM.x);                                      // the shape: 0 flowing (or its smoke or swarm), 1 pinned, 3 on lines
  if (isOuterP) { cls = i32(U.layM.y); }
  if (inCoat) { cls = i32(U.layM.z); }
  if (isInP) { cls = i32(U.layM.w); }
  ${on(F.jump, `if (cls == 0 || cls == 2) { dt *= U.sJump.y * (1.0 + U.sJump.z * (ra.w - 0.5) * 1.2); }   // jump on the beat: flowing, smoke and swarms fast-forward through each kick, and rest between`)}                            // inside: 2 smoke or swarm, 1 pinned all through
  var lnB = 0.0; var lnT = 0.0; var lnPu = 0.0;
  ${on(F.lmote, `if (f32(i) >= U.count.x - U.lThread.z) {                      // depth motes: a sparse few drifting through the whole space, seen only out of focus
    let un = U.lRef.y; let box = vec3f(3.4, 2.6, 2.4); let tm = U.time.y; let dr = U.lMote.y;       // Slipstream's box, in sheet units
    var mp = (ra.xyz * 2.0 - 1.0) * box;
    mp += vec3f(cos(U.lFlow.z), sin(U.lFlow.z), 0.0) * tm * dr * (0.04 + 0.1 * ra.w);
    mp += vec3f(sin(tm * 0.13 + ra.w * 40.0), cos(tm * 0.11 + rb.x * 40.0), sin(tm * 0.09 + ra.w * 17.0)) * 0.12 * dr;
    mp = mp + box - 2.0 * box * floor((mp + box) / (2.0 * box)) - box;
    let me = (box - abs(mp)) / box; let medge = smoothstep(0.0, 0.18, min(me.x, min(me.y, me.z)));
    let mw = vec3f(mp.x, mp.z, -mp.y) * un;
    PS[i] = PRec(vec4f(mw, 5.0), vec4f(0.0, 0.0, 0.0, 1.0));
    GS[i] = GRec(vec4f(mw, 0.0), vec4f(0.0, 1.0, 0.0, 0.0), vec4f(0.0, 1.0, 0.0, medge * (0.35 + 0.65 * ra.w) * (0.75 + 0.25 * sin(tm * (0.3 + rb.x) + ra.w * 50.0))), vec4f(rb.x, 0.0, 5.0, 0.0));
    return;
  }`)}
  ${on(F.emit, `if (f32(i) >= U.sEmR.x && f32(i) < U.sEmR.y) {   // emitted: short-lived sparks thrown from a spot on the shape; where each is follows from its launch, drag and gravity
    let ei = u32(f32(i) - U.sEmR.x); let per = max(u32(U.sEmP2.w), 1u); let slot = min(ei / per, 7u);
    let Bo = U.sEm[slot]; let Bn = U.sEmN[slot]; let tE = U.sEmR.z - Bo.w; let life = U.sEmP2.x * (0.4 + 0.6 * ra.z);
    var ea = 0.0; var ep = Bo.xyz;
    if (Bo.w >= 0.0 && tE >= 0.0 && tE <= life) {
      let up = Bn.xyz; let z = ra.x * 2.0 - 1.0; let an = ra.y * 6.28318; let rr = sqrt(max(0.0, 1.0 - z * z));
      let dir = normalize(mix(up, vec3f(rr * cos(an), z, rr * sin(an)), U.sEmP.y) + up * 0.02);
      let spd = U.sEmP.x * (0.25 + 0.75 * fract(ra.w * 7.31 + Bn.w)); let kd = U.sEmP.w; let e = exp(-kd * tE);
      ep = Bo.xyz + dir * spd * select(tE, (1.0 - e) / kd, kd > 0.01);
      ep -= up * U.sEmP.z * select(0.5 * tE * tE, tE / kd - (1.0 - e) / (kd * kd), kd > 0.01);
      if (U.sEmP2.z > 0.001) { ep += vec3f(snoise(vec3f(ep.xz * 1.3 / R, tE * 0.5 + Bn.w)), snoise(vec3f(ep.zy * 1.3 / R + 5.0, tE * 0.5 + Bn.w)), snoise(vec3f(ep.xy * 1.3 / R + 9.0, tE * 0.5 + Bn.w))) * U.sEmP2.z * tE * 0.5 * R * 0.5; }
      let fE = tE / life;
      ea = pow(1.0 - fE, 1.5) * smoothstep(0.0, 0.03, tE);
      PS[i] = PRec(vec4f(ep, 6.0), vec4f(0.0, 0.0, 0.0, 1.0));
      GS[i] = GRec(vec4f(ep, 0.0), vec4f(0.0, 1.0, 0.0, 0.0), vec4f(up, ea), vec4f(smoothstep(0.0, 0.35, fE), 0.6 + 0.8 * ra.z, 6.0, 0.0));
      return;
    }
    PS[i] = PRec(vec4f(ep, 6.0), vec4f(0.0, 0.0, 0.0, 1.0));
    GS[i] = GRec(vec4f(ep, 0.0), vec4f(0.0, 1.0, 0.0, 0.0), vec4f(0.0, 1.0, 0.0, 0.0), vec4f(0.0, 1.0, 6.0, 0.0));
    return;
  }`)}
  let isB = ${F.pops ? 'rc.w < U.vPop.x' : 'false'};
  var volIn = false;
  var p = vec3f(0.0); var n = vec3f(0.0, 1.0, 0.0); var f = 0.0; var vel = vec3f(0.0); var volN = vec3f(0.0); var volD = 0.0;
  ${on(F.pinA, `if (cls == 1) {
    // PINNED: a fixed place on the shape, found from the particle's grid slot; an offset from it, on a spring
    let W = u32(U.count.y);
    let g = (vec2f(f32(i % W), f32(i / W)) + 0.5 + (ra.xy - 0.5) * U.pin.y) / U.count.yz;
    var hp = pinStart(U.sShape.x, g, R);
    if (U.sShape.z > 0.001) { hp = mix(hp, pinStart(U.sShape.y, g, R), U.sShape.z); }
    let lay = select(U.nLay.x, U.nLay.y, rb.w < U.nNode.y);
    if (lay > 0.5) {                                             // an arrangement: Fibonacci, rings, meridians, a box's edges... wrapped onto the shape
      let stA = max(u32(U.nBr.w), 1u); let jA = i / stA; var kk = f32(i); var mm = U.count.x;
      if (U.nLay.w > 1.5) { if (i % stA == 0u && f32(jA) < U.nNode.x) { kk = f32(jA); mm = U.nNode.x; } }   // [hubs 2026-12-15] another emitter's marks: all one layer, so a mark's rank is its number
      else if (U.nLay.w > 0.5 && i % stA == 0u && f32(jA) < U.nNode.x) { let t = LN[${TABLE_LAYOUT}u + jA]; if (t.w > 0.5) { kk = t.x; mm = t.y; } }   // marks: exactly, by their rank
      hp = layoutDir(lay, kk, max(mm, 1.0), U.nLay.z, i) * R * 1.6;
      for (var k = 0; k < 4; k++) { hp -= sdfN(hp) * sdf(hp); }
    }
    n = vec3f(0.0, 1.0, 0.0);
    for (var k = 0; k < 3; k++) { n = sdfN(hp); hp -= n * sdf(hp); }
    ${on(F.veil, `for (var k = 0u; k < 10u; k++) {                 // veils: a place is kept as often as the cloud's sheets are dense there; else another is tried
      if (rnd4(i * 0x27d4eb2du + k * 0x165667b1u).x < veilD(hp / R)) { break; }
      let g2 = rnd4(i * 0x9E3779B1u + k * 0x85EBCA77u + 5u).xy;
      hp = pinStart(U.sShape.x, g2, R); if (U.sShape.z > 0.001) { hp = mix(hp, pinStart(U.sShape.y, g2, R), U.sShape.z); }
      for (var j = 0; j < 3; j++) { n = sdfN(hp); hp -= n * sdf(hp); }
    }`)}
    ${on(F.incoat === 2, `if (inCoat) { hp = U.sInner.xyz + normalize(hp - U.sInner.xyz + vec3f(1e-4, 2e-4, 3e-4)) * U.sInner.w * 1.05; for (var k = 0; k < 4; k++) { hp -= sdfN(hp) * sdf(hp); } n = sdfN(hp); }   // a home on the inner shape`)}
    ${on(F.pinvol, `if (isInP) { volIn = true; let hs = hp; hp *= pow(max(rb.z, 1e-3), U.pinV.y);   // a home inside the volume, not on its skin
      ${on(F.veil, `for (var k = 0u; k < 10u; k++) { if (rnd4(i * 0x7feb352du + k * 0x2c1b3c6du).x < veilD(hp / R)) { break; } hp = hs * pow(max(rnd4(i * 0x846ca68bu + k * 0x9E3779B9u).x, 1e-3), U.pinV.y); }`)}
    }`)}
    ${on(F.field, `hp = fieldHome(i, rb); n = vec3f(0.0, 0.0, 1.0); volIn = true;   // the open field: a home somewhere in its space`)}
    var off = st.a.xyz; vel = st.b.xyz;
    if (ocls != 1 || U.count.w > 0.5) { off = vec3f(0.0); vel = vec3f(0.0); heat = 0.0; }
    ${on(F.heat, `heat = heatStep(heat, hp + off, dt); vel.y += heat * U.vHeat.z * R * dt * 3.0;`, F.shem ? `heat *= exp(-dt * 1.7);` : `heat = 0.0;`)}
    vel -= off * U.tSpr.x * (1.0 + U.tSpr.z * (ra.y - 0.5) * 1.6) * dt / iw;
    vel = wtF(vel, forces(hp + off, n, vel, dt, rb), iw);
    ${on(F.popsx, `{ var kp = kindPush(hp + off, isB); if (!volIn) { kp -= n * dot(kp, n) * 0.7; } vel += kp * R * 6.0 * dt / iw; }   // the two kinds lean apart (or chase), held by their springs`)}
    ${on(F.crowd, `vel += crowdPush(hp + off) * R * 6.0 * dt / iw;`)}
    ${on(F.shem, `heat = max(heat, min(gImpact * U.shld2.y * 0.12, 2.0));`)}
    ${on(F.wind, `vel += eRT(U.sWind.xyz) * U.sWind.w * (1.0 + U.sWindP.z * 1.5 * snoise(vec3f(hp.xz * 0.6, U.time.y * 0.4))) * dt * 3.0;   // wind bends pinned particles like grass`)}
    vel *= exp(-U.tSpr.y * dt / iw);
    ${on(F.air, `vel = mix(vel, airAt(hp + off), 1.0 - exp(-dt * U.drift.w / iw));   // carried by the air, held back by its weight`)}
    let sp = length(vel);
    if (sp > 25.0) { vel *= 25.0 / sp; }
    if (!(sp < 1e5)) { vel = vec3f(0.0); }
    vel = gripApply(vel * clamp(gSpd, 0.0, 3.0), dt); off += vel * dt;
    let l = length(off);
    if (l > U.tBlast.z) { off *= U.tBlast.z / l; }
    if (!(l < 1e5)) { off = vec3f(0.0); }
    PS[i] = PRec(vec4f(off, 1.0 + packHP(heat)), vec4f(vel, 0.5));
    p = hp + off;
    ${on(F.popsx, `kindSplat(p, isB);`)}
    ${on(F.crowd && !F.popsx, `crowdSplat(p);`)}
  }`)}
  // FREE: the surface or the outer layer moving as smoke or a swarm instead of the flow (each picks its own)
  let fstE = ${F.free ? (F.bAct > 0 ? `select(select(${F.fsS}.0, ${F.fsO}.0, rb.w < U.nNode.y), ${F.bAct}.0, isB)` : `select(${F.fsS}.0, ${F.fsO}.0, rb.w < U.nNode.y)`) : '0.0'};
  let freeNow = ${F.free ? `cls == 0 && fstE > 0.5` : 'false'};
  ${on(F.free, `if (freeNow) {
    let oL = rb.w < U.nNode.y; let fst = fstE;
    let lo = select(U.vFree.x, U.vFree.z, oL); let hi0 = select(U.vFree.y, U.vFree.w, oL);    // the band it lives in, as distance from the surface
    let hi = lo + (hi0 - lo) * select(0.65 + 0.35 * rb.z, 0.55 + 0.45 * rb.z, fst < 1.5);   // each its own ceiling, so the top of the band is soft
    let mid = 0.5 * (lo + hi); let hw = max(0.5 * (hi - lo), 0.02 * R);
    p = st.a.xyz; vel = st.b.xyz;
    if (U.count.w > 0.5 || ocls != 0) { p = spawnOn(vec3f(cos(rb.y * 6.2831853) * sqrt(max(0.0, 1.0 - (rb.x * 2.0 - 1.0) * (rb.x * 2.0 - 1.0))), sin(rb.y * 6.2831853) * sqrt(max(0.0, 1.0 - (rb.x * 2.0 - 1.0) * (rb.x * 2.0 - 1.0))), rb.x * 2.0 - 1.0) * 1.3, rb.w); vel = vec3f(0.0); heat = 0.0;
      p += sdfN(p) * (mid + (rb.z - 0.5) * 1.6 * hw); }
    n = sdfN(p); f = sdf(p);
    let uvw = p / U.vGrid2.x * 0.5 + 0.5 + (rb.xyz - 0.5) * U.vGrid.z;
    let gC = textureSampleLevel(gridC, gridSmp, uvw, 0.0); let gG = gradOf(gridC, uvw);
    let q = p * U.vSmoke2.x / R + U.sSeed.xyz; let vt = U.vSmoke2.w;
    let dv = forces(p, n, vec3f(0.0), dt, rb) * inverseSqrt(iw);
    ${on(F.shem, `heat = max(heat, min(gImpact * U.shld2.y * 0.12, 2.0));`)}
    ${on(F.heat, `heat = heatStep(heat, p, dt);`, F.shem ? `heat *= exp(-dt * 1.7);` : `heat = 0.0;`)}
    if (fst < 1.5) {
      // SMOKE in the band: a current that never bunches, turning to run along the band's two walls; pressure keeps it even
      let c1 = curlP(q * 0.6 + vec3f(0.0, 0.0, vt * 0.05)); let c2 = curlP(q * 1.5 + vec3f(vt * 0.09, 13.1, 0.0)); let k2 = 0.45 * U.vSmoke2.y;
      var fl = c1.c + c2.c * k2;
      let ed = clamp(1.0 - abs(f - mid) / hw, 0.0, 1.0);
      fl -= n * dot(fl, n) * (1.0 - smoothstep(0.0, 0.6, ed));
      let wisp = (c1.g - n * dot(c1.g, n)) * U.vSmoke2.z * 0.35;
      let soft = n * (max(lo + 0.04 * R - f, 0.0) - max(f - hi, 0.0)) * 6.0;   // soft walls: drawn back in rather than stopped
      let tgt = (fl + wisp) * U.vSmoke.x * 0.1 * R - gG * U.vSmoke.z * 0.6 * R + vec3f(0.0, U.vSmoke.w * 0.3 * R, 0.0) + n * heat * U.vHeat.z * R * 0.5 + soft;
      vel = mix(vel, tgt${on(F.air, ' + airBand(p, n)')}, 1.0 - exp(-U.vSmoke.y * dt / iw)) + dv;
    } else {
      // SWARM in the band: steers with its neighbours, keeps a cruising speed, wanders, and turns away from both walls
      let v0 = vel;
      let cr = U.vSwarm.x * R * (1.0 + U.vSwarm2.y * (h - 0.5));
      vel += (gC.xyz - vel) * U.vSwarm.y * min(gC.w, 1.5) * dt;
      vel += gG * (U.vSwarm.z - max(gC.w - 2.5, 0.0)) * R * dt * 2.0;
      vel += curl(q * 0.8 + vec3f(h3 * 3.0, 0.0, vt * 0.2)) * U.vSwarm.w * R * dt * 1.5;
      let wz = clamp(U.vSwarm2.x * R, 0.01 * R, hw);
      let wl = 1.0 - smoothstep(0.0, wz, f - lo); let wh = 1.0 - smoothstep(0.0, wz, hi - f);
      { let vn = dot(vel, n); let thin = 1.0 - smoothstep(0.12 * R, 0.45 * R, hw);   // in a thin band (a skin) the flock follows the curve of the shape;
        vel -= n * vn * min(1.0, (2.0 * thin + 6.0 * max(wl * step(vn, 0.0), wh * step(0.0, vn))) * dt);   // in a deep one it flies freely, turning only near its edges
        vel += n * clamp((mid - f) / hw, -1.0, 1.0) * cr * dt * 1.5 * thin;
        vel += n * (max(lo - f, 0.0) - max(f - hi, 0.0)) / hw * cr * dt * 3.0; }            // past its floor or its own ceiling: eased back in, never stopped dead
      vel = turnCap(v0, vel, U.vSwarm2.z * dt + 1.5 * length(v0) / R * dt);   // (the curve of the shape itself is allowed for)
      vel += dv${on(F.air, ' + airBand(p, n) * U.drift.w * dt / iw')};
      let sp = length(vel);
      if (sp < 1e-4) { vel = normalize(rnd4(i + 0x2d1b5u).xyz - 0.5 + vec3f(1e-4)) * cr; } else { vel *= mix(1.0, cr / sp, 1.0 - exp(-3.0 * dt)); }   // (a fresh one sets off any which way, not tied to where it was placed)
    }
    ${on(F.popsx, `{ let kp = kindPush(p, isB); vel += (kp - n * dot(kp, n) * 0.6) * R * 4.0 * dt / iw; }`)}
    vel = gripApply(vel * clamp(gSpd, 0.0, 3.0), dt);
    { let sp = length(vel); if (sp > 9.0 * R) { vel *= 9.0 * R / sp; } }
    p += vel * dt;
    { let fw = sdf(p); let nw = sdfN(p);                          // the band's walls: brought back in, softly from far off (as when a layer changes its style)
      let hard = select(0.5 * hw + 0.08 * R, 0.6 * hw, fst < 1.5);   // (smoke and swarms may stray past the top a little; their soft walls bring them back)
      let low = select(min(0.6 * lo, 0.4 * hw), 0.03 * R, fst < 1.5);
      if (fw < lo - low) { let gap = lo - low - fw; p += nw * select(gap, gap * min(1.0, dt * 4.0), gap > 0.3 * R); let vn = dot(vel, nw); if (vn < 0.0) { vel -= nw * vn * 1.3; } }
      else if (fw > hi + hard) { let gap = fw - hi - hard; p -= nw * select(gap, gap * min(1.0, dt * 4.0), gap > 0.3 * R); let vn = dot(vel, nw); if (vn > 0.0) { vel -= nw * vn * 1.3; } } }
    if (!(dot(p, p) < 1e6) || !(dot(vel, vel) < 1e6)) { p = vec3f(0.0, R, 0.0); vel = vec3f(0.0); }
    ${on(F.pwall, `parentWall(&p, &vel);`)}
    PS[i] = PRec(vec4f(p, packHP(heat)), vec4f(vel, 0.5));
    {                                                            // add itself to the free grid
      let gc = vec3u(clamp((p / U.vGrid2.x * 0.5 + 0.5) * ${GRID_N}.0, vec3f(0.0), vec3f(${GRID_N - 0.001})));
      let gi = ((gc.z * ${GRID_N}u + gc.y) * ${GRID_N}u + gc.x) * 16u + 8u;
      let iv = vec3i(round(clamp(vel, vec3f(-30.0), vec3f(30.0)) * 64.0));
      atomicAdd(&ACC[gi], iv.x); atomicAdd(&ACC[gi + 1u], iv.y); atomicAdd(&ACC[gi + 2u], iv.z); atomicAdd(&ACC[gi + 3u], 1);
    }
    ${on(F.popsx, `kindSplat(p, isB);`)}
    n = sdfN(p); f = sdf(p);
  }`)}
  ${on(F.flowA && !F.field, `if (cls == 0 && !freeNow) {
    // FLOWING: slides over the surface in a curl flow, held to a thin layer by a spring, and respawns
    let oz = rb.x * 2.0 - 1.0; let oth = rb.y * 6.2831853; let os = sqrt(max(0.0, 1.0 - oz * oz));
    let origin = vec3f(os * cos(oth), os * sin(oth), oz) * 1.3;
    let rate = mix(0.07, 0.16, rb.z);              // lives ~6-14 s, so particles keep redistributing
    p = st.a.xyz; vel = st.b.xyz; var life = st.b.w;
    if (U.count.w > 0.5 || ocls != 0) { p = select(spawnOn(origin, rb.w), spawnInner(origin), inCoat); vel = vec3f(0.0); life = ra.w; heat = 0.0; }
    n = sdfN(p); f = sdf(p);
    if (${F.emitM ? 'true' : 'false'}) {
      ${on(F.emitM, `// EMIT: born on the form, thrown off it, carried by a little turbulence, pulled by gravity, slowed by drag; then reborn somewhere else on it
      let Ep = U.sEmitM; let Eq = U.sEmitM2;
      let fresh = U.count.w > 0.5 || ocls != 0;
      if (fresh || life <= 0.0) {                                // born: somewhere new on the form, thrown off it (fresh ones start at any age, so the stream is even)
        let rr = rnd4(i * 0x9E3779B1u + u32(U.time.y * 240.0) * 0x85EBCA77u);
        let z = rr.x * 2.0 - 1.0; let th = rr.y * 6.2831853; let sz = sqrt(max(0.0, 1.0 - z * z));
        p = spawnOn(vec3f(sz * cos(th), sz * sin(th), z) * 1.3, rr.w); n = sdfN(p);
        let jr = rnd4(i * 0x2545F491u + u32(U.time.y * 240.0));
        vel = normalize(n + (jr.xyz - 0.5) * 2.0 * Ep.y + vec3f(1e-5)) * Ep.x * R * (0.55 + 0.45 * jr.w);
        life = select(1.0, max(ra.w, 0.02), fresh); heat = 0.0;
        ${on(F.emitPuff, `{                                       // born in puffs [2026-12-19]: inside a puff of air that is blowing now, thrown outward with it; with none, it waits unseen
          var found = -1; let k0 = i32(jr.x * 6.0);
          for (var kk = 0; kk < 6; kk++) { let k = (k0 + kk) % 6; if (U.flE1[k].w > 0.0) { found = k; break; } }
          if (found < 0 || jr.y > U.sEmitM3.z * dt) { life = 0.0; p = st.a.xyz; vel = vec3f(0.0); }
          else {
            let e = U.flE0[found]; let ext = U.flBox.x;
            let dir = normalize(vec3f(sz * cos(th), sz * sin(th), z) + vec3f(1e-5));
            // [soft puffs 2026-12-19] no hard round edge: most near the middle, thinning out with a long tail, and lumpy round the outside (Ragged)
            let lump = 1.0 + 0.45 * U.flQ.z * sin(dir.x * 3.1 + e.x * 17.0) * sin(dir.y * 2.7 + e.y * 13.0 + dir.z * 1.9);
            let rad = sqrt(-log(1.0 - 0.97 * rr.z)) * 0.75 * e.w * 2.0 * ext * lump;
            p = eRT((e.xyz * 2.0 - 1.0) * ext + dir * rad - U.eOff.xyz);
            vel = eRT(dir * Ep.x * R * (0.55 + 0.45 * jr.w) * (0.3 + rr.z) + U.flE1[found].xyz * 2.0 * ext);
            life = 1.0; n = sdfN(p);
          }
        }`)}
      } else {
        vel += curl(p * Eq.z / R + vec3f(0.0, U.time.y * 0.2, 0.0)) * Eq.x * R * dt * 2.0;
        vel.y -= Ep.z * R * dt;
        vel *= exp(-Ep.w * dt);
        ${on(F.emitAir, `{ let av = eRT(textureSampleLevel(fluidT, gridSmp, toScene(p) / U.flBox.x * 0.5 + 0.5, 0.0).xyz) * (2.0 * U.flBox.x);   // carried by the simulated air [2026-12-19]
          vel = mix(vel, av, 1.0 - exp(-U.eFl.x * 4.0 * dt)); }`)}
        vel = forces(p, n, vel, dt, rb);
        vel = gripApply(vel * clamp(gSpd, 0.0, 3.0), dt);
        let lv = rnd4(i * 0x7FEB352Du + 0x1234567u).x;            // its own lifetime: some live much shorter, some longer
        p += vel * dt; life -= dt / max(Eq.y * exp2((lv * 2.0 - 1.0) * Eq.w * 3.0), 0.02);   // spread evenly in ratio: at 1, from an eighth as long to eight times as long
      }
      if (!(dot(p, p) < 1e6) || !(dot(vel, vel) < 1e6)) { p = origin * R; vel = vec3f(0.0); life = 0.0; }
      n = sdfN(p); f = sdf(p);
      ${on(F.pwall, `parentWall(&p, &vel);`)}
      PS[i] = PRec(vec4f(p, packHP(heat)), vec4f(vel, clamp(life, 0.0, 1.0)));`)}
    } else {
    var layer = U.sFlow2.y * R * (h * h * 0.7 - 0.08);          // a thin skin, mostly just above the surface
    layer = mix(layer, -h2 * 0.85 * R, U.sFlow2.x);             // loosened: each particle rests at its own depth inside
    let q = p * U.sFlow.z + U.sSeed.xyz;
    // Surface flow: the noise gradient turned 90 degrees round the normal. It runs along the surface and never bunches into lines.
    let g1 = snoiseG(q * 0.5 + vec3f(0.0, 0.0, flowT * 0.02)).g;
    let g2 = snoiseG(q * 1.25 + vec3f(flowT * 0.041, 13.1, 0.0)).g;
    var g3 = vec3f(0.0); let fineW = 0.22 * turb;
    if (fineW > 0.002) { g3 = snoiseG(q * 3.1 + vec3f(27.0, flowT * 0.09, 0.0)).g; }
    let g = g1 * 0.5 + g2 * 1.25 * (0.3 + 0.35 * turb) + g3 * 3.1 * fineW;
    var flow = cross(n, g) * 1.3;
    ${on(F.style > 0, `{                                         // flow styles: a different large-scale pattern, swirls still riding on top
      let gt = g2 * 1.25 * (0.3 + 0.35 * turb) + g3 * 3.1 * fineW;
      let ax = vec3f(0.0, 1.0, 0.0);
      var ar = cross(ax, p); ar -= n * dot(ar, n);
      let al = length(ar); ar = select(vec3f(0.0), ar / max(al, 1e-6), al > 1e-4);
      var base = vec3f(0.0);
      ${F.style === 1 ? `base = ar * sin(p.y / R * 3.14159 * U.sFlow3.x) * 1.5;`
      : F.style === 2 ? `base = (ar + (ax - n * dot(ax, n)) * U.sFlow3.y) * 1.2;`
      : F.style === 3 ? `for (var k = 0; k < 6; k++) { let Sp = U.sFlowPts[k]; var d = p - Sp.xyz; d -= n * dot(d, n); base += d * Sp.w / (dot(d, d) + 0.04 * R * R); }
        base *= 0.35 * R; { let bl = length(base); if (bl > 2.0) { base *= 2.0 / bl; } }`
      : `{ let cn = snoiseG(q * 0.47 * U.sFlow3.x + vec3f(0.0, 0.0, flowT * 0.03)); base = -sign(cn.n) * (cn.g - n * dot(cn.g, n)) * 1.6; }`}
      flow = base * 1.3 + cross(n, gt) * 0.5;   // [styles 2026-12-15] the pattern leads; the swirls on top are calmer than in Swirl, so Bands, Spiral, Sources and Cells read (was base + swirls * 1.3)
    }`)}
    ${on(F.cling, `{                                             // low cling blends in the free 3D flow, so particles lift off and churn
      let cl = U.sFlow.w * (1.0 - 0.85 * U.sFlow2.x);
      let free = curl(q * 0.5 + vec3f(0.0, 0.0, flowT * 0.02)) + curl(q * 1.25 + vec3f(flowT * 0.041, 13.1, 0.0)) * (0.3 + 0.35 * turb);
      flow = mix(free, flow, cl);
    }`)}
    // the surface spring lets go during a burst or a collapse / spread, then pulls everything back
    var springK = 1.6 * (1.0 - 0.85 * U.sBurst.w) * (1.0 - 0.95 * U.sBurst2.z) * (1.0 - 0.55 * U.sFlow2.x);
    // An interior pulse first draws a share of the particles in off the skin, so its shell has something to travel through
    if (U.sPulseZ.z > 0.5 && U.sPulseV.w > 0.001 && h3 < U.sPulseV.w) {
      var lw = 0.0;
      for (var k = 0; k < 8; k++) {
        let O = U.sPulseO[k]; let dep = U.sPulseD[k / 4][k % 4];
        if (O.w > -50.0 && dep > 0.05) {
          let tArr = length(p - O.xyz) / max(U.sPulseV.x, 1e-3);
          lw = max(lw, dep * smoothstep(-U.sPulseE.y, -0.2 * U.sPulseE.y, O.w) * (1.0 - smoothstep(tArr, tArr + 0.35, O.w)));
        }
      }
      if (lw > 0.001) { layer = mix(layer, -rb.w * 0.85 * R, lw); springK *= 1.0 + 3.0 * lw; }
    }
    // Swarm: particles near the pointer lift off and orbit a point just above it
    let pmode = U.sPtrN.w; let prad = U.sPtrV.w;
    var swarmF = 0.0;
    if (pmode > 4.5 && pmode < 5.5 && U.sPtr.w > 0.001) { let d = p - U.sPtr.xyz; swarmF = exp(-dot(d, d) / (prad * prad * 1.8)) * min(U.sPtr.w, 1.0); }
    springK *= 1.0 - 0.95 * swarmF;
    ${on(F.flow3d, `{                                           // DEPTH (optional): the coat as a volume, not a moving skin
      // the coat's band: from its deepest resting depth to its highest, and where in it this particle is just now (-1 bottom, 1 top)
      let T = U.sFlow2.y * R; let lo = mix(-0.08 * T, -0.85 * R, U.sFlow2.x); let hi = mix(0.62 * T, 0.0, U.sFlow2.x);
      let hb = max(0.5 * (hi - lo), 0.015 * R); let mid = 0.5 * (lo + hi); let s = clamp((f - mid) / hb, -1.0, 1.0);
      ${on(F.flow3d & 2, `{                                    // shear: each depth flows its own way, turned and faster toward the top, so the coat shows parallax
        let a = U.sFlow3D.z * s * 1.2; let ft = flow - n * dot(flow, n);
        flow = (ft * cos(a) + cross(n, ft) * sin(a)) * (1.0 + 0.5 * U.sFlow3D.z * s) + n * dot(flow, n);
      }`)}
      ${on(F.flow3d & 1, `{                                    // rolling: currents rise through the coat in some places and sink in others, running out over the top
        let A = U.sFlow3D.x;                                     // and back underneath, so particles pass over and under one another
        let cn = snoiseG(q * 0.55 / U.sFlow3D.y + vec3f(41.0, flowT * 0.025, 7.0)); let gt = cn.g - n * dot(cn.g, n);
        let want = mid + hb * 0.95 * clamp(cn.n * 2.2, -1.0, 1.0);   // high in the coat where the field rises, deep where it sinks
        layer = mix(layer, want, min(A * 1.4, 1.0)); springK *= 1.0 + A * 1.5;   // (it is carried there as it travels, so it climbs and dives)
        flow += -gt * s * A * 1.3 * U.sFlow3D.y;                 // out from the rise along the top, back toward it below
      }`)}
    }`)}
    var tgt = flow * 0.12 * U.sFlow.x - n * (f - layer) * springK;
    ${on(F.ink, `if (U.sSeed.w > 0.001) {                        // ink plume: rises from a point, curling more the higher it gets
      let pr = p / R;
      let hN = clamp((pr.y + 1.0) / 2.4, 0.0, 1.0);
      let fv = vec3f(0.0, 0.42, 0.0) + curl(pr * 1.3 - vec3f(0.0, flowT * 0.25, 0.0)) * (0.03 + 0.14 * hN) * (0.5 + 0.5 * turb) + vec3f(pr.x, 0.0, pr.z) * 0.3 * hN;
      tgt = mix(tgt, fv * R * U.sFlow.x, U.sSeed.w);
    }`)}
    ${on(F.ring, `if (abs(U.sFlow3.z) > 0.001) { let rt = normalize(cross(vec3f(0.0, 1.0, 0.0), p) + vec3f(1e-5)); tgt += cross(rt, n) * U.sFlow3.z; }   // the smoke ring rolls through itself`)}
    ${on(F.obst, `for (var k = 0; k < i32(U.sObsP.x); k++) {       // voids where they meet the surface: the flow parts round them; behind each is slack water and a wavering wake
      let Ob = U.sObs[k]; var oc = toLocal(Ob.xyz);
      if (Ob.w < 0.0) { oc -= sdfN(oc) * sdf(oc); oc -= sdfN(oc) * sdf(oc); }   // (on the surface: a circle on the skin, its centre held on it)
      var d = p - oc; let dn = dot(d, n); d -= n * dn;
      let l = length(d) + 1e-5; var r = sqrt(max(Ob.w * Ob.w - dn * dn, 0.0));   // a void meets the surface in a circle (none, if it floats clear)
      if (Ob.w < 0.0) { r = select(-Ob.w, 0.0, abs(dn) > -Ob.w); }
      if (r > 1e-3 && l < 4.0 * r) {
        let rd = d / l; let tt = tgt - n * dot(tgt, n); let sp = length(tt); let vr = dot(tgt, rd);
        if (vr < 0.0) { tgt -= rd * vr * (1.0 - smoothstep(r, 1.8 * r, l)); }
        tgt += rd * max(0.0, r - l) * 4.0;
        if (sp > 1e-4) {
          let fd = tt / sp;
          let wk = smoothstep(0.4, 0.95, dot(rd, fd)) * (1.0 - smoothstep(1.5 * r, 4.0 * r, l)) * smoothstep(0.9 * r, 1.3 * r, l);
          tgt -= tt * 0.7 * wk;
          tgt += cross(n, fd) * sp * 0.9 * wk * sin(U.time.y * 4.0 + l / r * 3.0 + f32(k) * 2.1);
        }
      }
    }`)}
    ${on(F.rimcur, `{                                            // the rim current: a belt round the outline as you see it
      let s0 = dot(p, U.sCur.xyz); var t3 = cross(U.sCur.xyz, p); t3 -= n * dot(t3, n); let tl = length(t3);
      if (tl > 1e-4) { tgt += t3 / tl * U.sCur.w * 0.35 * R * exp(-s0 * s0 / (U.sCurP.x * U.sCurP.x)); }
    }`)}
    var tornV = vec3f(0.0); var tornW = 0.0;
    ${on(F.vort, `{                                              // vortices spin particles in the plane of the surface; with a height they are tornadoes
      let nv = i32(U.sVortP.x);
      for (var k = 0; k < nv; k++) {
        { let grp = u32(U.sVortD[k].y + 0.5); if (grp > 0u && ((u32(U.eMask.x + 0.5) >> grp) & 1u) == 0u) { continue; } }   // (an emitter can ignore the force a vortex is)
      let Cv = U.sVort[k]; let A = U.sVortN[k];
        let d = toScene(p) - Cv.xyz; let hh = dot(d, A.xyz); let dt3 = d - A.xyz * hh; let r = A.w;
        let fall = exp(-dot(d, d) / (r * r));
        if (fall > 0.004) {
          let inflow = U.sVortD[k].x + select(0.0, 0.7, U.sVortP.z > 0.001);
          let sw = eRT(cross(A.xyz, dt3) / r * Cv.w * 0.9 - dt3 / r * inflow * abs(Cv.w) * 0.5);
          tgt += (sw - n * dot(sw, n)) * fall;
        }
        ${on(F.tornado, `{
          let H = U.sVortP.z; let hn = clamp(hh / H, 0.0, 1.0); let l = length(dt3) + 1e-4;
          let rf = r * (0.16 + U.sVortP.w * 0.95 * hn);
          let x = l / (rf * 1.7);
          let w = exp(-x * x) * smoothstep(-0.2 * r, 0.02 * r, hh) * (1.0 - smoothstep(0.85 * H, 1.1 * H, hh));
          if (w > tornW) {
            let rad = dt3 / l;
            tornV = cross(A.xyz, rad) * Cv.w * (0.45 + 0.7 * hn) + rad * (rf - l) * 3.0
                  + A.xyz * U.sVortQ.x * 0.55 * (1.0 - 0.55 * hn) + rad * abs(Cv.w) * 0.7 * smoothstep(0.7, 1.0, hh / H);
            tornW = w;
          }
        }`)}
      }
      tgt += n * (f - layer) * springK * 0.95 * tornW;
    }`)}
    ${on(F.lightpull, `{                                         // floating lights draw the particles toward them along the surface
      let nl = i32(U.sFLP.x);
      for (var k = 0; k < nl; k++) {
        let Lo = U.sFLO[k]; var d = toLocal(Lo.xyz) - p; let dd = dot(d, d);
        d -= n * dot(d, n); let l = length(d);
        if (l > 1e-4) { tgt += d / l * exp(-dd / (U.sFLP.w * U.sFLP.w)) * smoothstep(0.0, 0.12 * U.sFLP.w, l) * U.sFLP.z * min(Lo.w, 1.5); }
      }
    }`)}
    var windGo = 0.0;
    ${on(F.wind, `{                                              // wind: the surface streams downwind; on the lee side some particles peel off into a tail
      let Wd = eRT(U.sWind.xyz);
      let lift = clamp((f - layer) / (0.25 * R), 0.0, 1.0);
      let peel = step(h2, U.sWindP.x) * smoothstep(-0.2, 0.5, dot(n, Wd));
      windGo = max(lift * step(h2, U.sWindP.x + 0.1), peel * min(U.sWind.w, 1.0));
      tgt += (Wd - n * dot(Wd, n)) * U.sWind.w * 0.15;
      tgt += n * (f - layer) * springK * 0.97 * windGo;
      tgt += (Wd * U.sWind.w * (0.3 + 1.6 * lift) + g * 0.05 * lift * U.sWind.w) * windGo;
    }`)}
    var dripGo = 0.0;
    ${on(F.melt, `{                                              // melt: everything creeps downward; the underside lets go and drips
      let dn = U.sDown.xyz; let mv = U.sDown.w;
      let lift = clamp((f - layer) / (0.25 * R), 0.0, 1.0);
      let share = 0.3 * mv;
      let under = step(h, share) * smoothstep(0.3, 0.85, dot(n, dn));
      dripGo = max(lift * step(h, share + 0.08), under);
      tgt += (dn - n * dot(dn, n)) * mv * 0.12;
      tgt += n * (f - layer) * springK * 0.97 * dripGo;
      tgt += dn * (0.15 + 1.5 * clamp(f / (1.2 * R), 0.0, 1.0)) * dripGo;
    }`)}
    if (swarmF > 0.001) {
      let Qp = U.sPtr.xyz + U.sPtrN.xyz * 0.42 * R;
      let dq = p - Qp; let lq = length(dq) + 1e-4;
      let ax = normalize(vec3f(h - 0.5, h2 - 0.5, h3 - 0.5) + U.sPtrN.xyz * 0.4);
      tgt = mix(tgt, cross(ax, dq) / lq * 1.1 - dq / lq * (lq - 0.26 * R) * 3.0, swarmF);
    }
    ${on(F.even, `{                                              // forever: crowded places push their particles toward emptier ones, along the surface
      let ug = p / U.vGrid2.x * 0.5 + 0.5 + (rb.xyz - 0.5) * U.vGrid.z; let gE = gradOf(gridC, ug);
      tgt -= (gE - n * dot(gE, n)) * U.sImm.x * 0.6 * R;
    }`)}
    ${on(F.popsx, `{ let kp = kindPush(p, isB); tgt += (kp - n * dot(kp, n)) * R * 0.7; }   // the two kinds part (or chase) along the surface`)}
    let resp = U.sFlow2.z;
    vel = mix(vel, tgt, 1.0 - exp(-dt * mix(resp, max(resp, 14.0), U.sSeed.w) / iw));
    ${on(F.air, `vel += airBand(p, n) * (1.0 - exp(-dt * U.drift.w * 0.3 / iw));   // the air, along the surface`)}
    if (tornW > 0.001) { vel = mix(vel, tornV, tornW * (1.0 - exp(-dt * 6.0))); }
    vel = wtF(vel, forces(p, n, vel, dt, rb), iw);
    ${on(F.shem, `heat = max(heat, min(gImpact * U.shld2.y * 0.12, 2.0));`)}
    ${on(F.heat, `heat = heatStep(heat, p, dt); vel.y += heat * U.vHeat.z * R * dt * 3.0;`, F.shem ? `heat *= exp(-dt * 1.7);` : `heat = 0.0;`)}
    var drain = 0.0;
    ${on(F.wind, `if (windGo > 0.0 && f > U.sWindP.y && dot(vel, eRT(U.sWind.xyz)) > 0.0) { drain = 1.0; }   // the end of the tail: respawn`)}
    ${on(F.melt, `if (dripGo > 0.0 && f > 1.2 * R) { drain = 1.0; }                                     // the drip has fallen away`)}
    ${on(F.ink, `if (U.sSeed.w > 0.5 && (dot(p, p) > 4.4 * R * R || p.y > 1.4 * R)) { drain = 1.0; }`)}
    if (U.sImm.y > 0.5) {                                         // forever: what is thrown far off is drawn home, or reborn if asked
      if (U.sImm.z > 0.5 && f > 0.8 * R) { drain = 1.0; }
      else if (f > 0.25 * R) { vel -= n * (f - 0.25 * R) * 3.0 * dt; }
    }
    if (pmode > 3.5 && pmode < 4.5 && U.sPtr.w > 0.3) {          // the whirlpool drains away at its eye
      let d = p - U.sPtr.xyz; let dt3 = d - U.sPtrN.xyz * dot(d, U.sPtrN.xyz);
      if (length(dt3) < 0.06 * R && dot(d, d) < prad * prad) { drain = 1.0; }
    }
    life -= dt * rate * U.sFlow2.w * abs(U.sFlow.x) * (1.0 - U.sBurst2.z) * select(1.0, 0.0, (i % max(u32(U.nBr.w), 1u) == 0u && f32(i / max(u32(U.nBr.w), 1u)) < U.nNode.x));   // (a node keeps its place: it does not respawn)   // lifetimes follow the flow: at 0 nothing respawns
    if (life <= 0.0 || drain > 0.5) { p = select(spawnOn(origin, rb.w), spawnInner(origin), inCoat); vel = vec3f(0.0); life = 1.0; heat = 0.0; }
    else { vel = gripApply(vel * clamp(gSpd, 0.0, 3.0), dt); p += vel * dt; }
    if (!(dot(p, p) < 1e6) || !(dot(vel, vel) < 1e6)) { p = origin * R; vel = vec3f(0.0); life = 0.0; }
    ${on(F.pwall, `parentWall(&p, &vel);`)}
    PS[i] = PRec(vec4f(p, packHP(heat)), vec4f(vel, life));
    ${on(F.popsx, `kindSplat(p, isB);`)}
    ${on(F.even, `{                                              // and counts itself into the free grid, so its crowding is felt
      let gc = vec3u(clamp((p / U.vGrid2.x * 0.5 + 0.5) * ${GRID_N}.0, vec3f(0.0), vec3f(${GRID_N - 0.001})));
      let gi = ((gc.z * ${GRID_N}u + gc.y) * ${GRID_N}u + gc.x) * 16u + 8u;
      let iv = vec3i(round(clamp(vel, vec3f(-30.0), vec3f(30.0)) * 64.0));
      atomicAdd(&ACC[gi], iv.x); atomicAdd(&ACC[gi + 1u], iv.y); atomicAdd(&ACC[gi + 2u], iv.z); atomicAdd(&ACC[gi + 3u], 1);
    }`)}
    }
  }`)}
  ${on(F.flowA && F.field, `if (cls == 0) {
    // DRIFTING through the open field on a wind, born (anywhere, or at the nulls and lights) and dying in turn
    p = st.a.xyz; vel = st.b.xyz; var life = st.b.w;
    let rate = mix(0.07, 0.16, rb.z);
    let z0 = ra.y * 2.0 - 1.0; let a0 = rc.z * 6.2831853; let dir0 = vec3f(sqrt(max(0.0, 1.0 - z0 * z0)) * cos(a0), z0, sqrt(max(0.0, 1.0 - z0 * z0)) * sin(a0));
    if (U.count.w > 0.5 || ocls != 0) { p = fieldSpawn(rb, rc); vel = dir0 * U.fieldP.w * R; life = ra.w; heat = 0.0; }
    let q = p * U.sFlow.z / R * 0.7 + U.sSeed.xyz;
    let wnd = curl(q * 0.5 + vec3f(0.0, 0.0, flowT * 0.02)) + curl(q * 1.25 + vec3f(flowT * 0.041, 13.1, 0.0)) * (0.3 + 0.35 * turb);
    var tgt = wnd * 0.12 * U.sFlow.x * R * U.fieldW.w + U.fieldW.xyz * R;
    ${on(F.air, `tgt += airAt(p);`)}
    vel = mix(vel, tgt, 1.0 - exp(-dt * U.sFlow2.z * 0.5 / iw));
    vel = wtF(vel, forces(p, vec3f(0.0, 1.0, 0.0), vel, dt, rb), iw);
    ${on(F.popsx, `vel += kindPush(p, isB) * R * 3.0 * dt / iw;`)}
    ${on(F.shem, `heat = max(heat, min(gImpact * U.shld2.y * 0.12, 2.0));`)}
    ${on(F.heat, `heat = heatStep(heat, p, dt); vel.y += heat * U.vHeat.z * R * dt * 3.0;`, F.shem ? `heat *= exp(-dt * 1.7);` : `heat = 0.0;`)}
    life -= dt * rate * U.sFlow2.w * (0.3 + abs(U.sFlow.x));
    if (life <= 0.0) { p = fieldSpawn(rb, rc); vel = dir0 * U.fieldP.w * R; life = 1.0; heat = 0.0; }
    else { vel = gripApply(vel * clamp(gSpd, 0.0, 3.0), dt); p += vel * dt; }
    if (U.cld.x > 0.5) {                                         // [cloud edge 2026-12-19] a cloud has no wrap: what drifts out of its box is reborn where it is dense (a wrapped cloud piled up on the box's wall and showed it as a flat, straight side)
      let Bc = vec3f(U.fieldB.xy, U.fieldB.z * 4.2);
      if (any(abs(p) > Bc)) { p = fieldSpawn(rb, rc); vel = dir0 * U.fieldP.w * R; life = 1.0; heat = 0.0; }
    } else { p = fieldWrap(p); }
    if (!(dot(p, p) < 1e6) || !(dot(vel, vel) < 1e6)) { p = vec3f(0.0); vel = vec3f(0.0); life = 0.0; }
    n = vec3f(0.0, 0.0, 1.0); f = 0.0;
    PS[i] = PRec(vec4f(p, packHP(heat)), vec4f(vel, life));
    ${on(F.popsx, `kindSplat(p, isB);`)}
  }`)}
  ${on(F.lane, `if (cls == 3) {
    // ON A LINE: rides its lane at its own pace, a little behind the lane's own movement
    let NL = U.lLine.y; let lane = f32(i % u32(NL));
    let lh = rnd4(u32(lane) * 2654435761u + 17u); let rd = rnd4(i + 0x9e3779b9u);
    let base = U.lFlow.x;
    ${on(F.lthread, `if (rc.y < U.lVoidP.z) {                      // a thread: joins the same place on two neighbouring lanes, lit only where they are squeezed together
      var la = floor(ra.z * NL); var lb = min(la + 1.0 + floor(rb.x * U.lThread.y), NL - 1.0);
      ${on(F.ltrace, `if (U.lTrace.x > 0.5) {                    // traced lines are numbered at random: neighbours come from the table's sorted list
        let ob = 4u * u32(U.lTrace.y) * u32(U.lTrace.z) + u32(U.lTrace.y);
        la = LN[ob + u32(la)].x; lb = LN[ob + u32(lb)].x;
      }`)}
      let pt = fract(ra.x + base);
      let dl = U.lTurb2.w * (0.5 + U.lLag.y * vnoise1(pt * 5.0 + la * 0.37));
      let A = lanePoint(la, pt, dl); let B = lanePoint(lb, pt, dl);
      let pA = lplace(A.p, A.n, vec3f(0.0), 0.5, 0.5); let pB = lplace(B.p, B.n, vec3f(0.0), 0.5, 0.5);
      let rvA = revealVis(la, pt); let rvB = revealVis(lb, pt);
      let near = 1.0 - smoothstep(U.lVoidP.w * 0.2, U.lVoidP.w, length(A.p - B.p));
      let a = near * smoothstep(0.0, 0.05, pt) * (1.0 - smoothstep(0.95, 1.0, pt)) * A.sink * B.sink * select(1.0, 0.0, la == lb) * rvA.x * rvB.x * min(pA.w + pB.w - 1.0, 3.0);
      PS[i] = PRec(vec4f(pA.xyz, 4.0), vec4f(0.0, 0.0, 0.0, pt));
      GS[i] = GRec(vec4f(pA.xyz, near), vec4f(pB.xyz, 0.0), vec4f(A.n, a), vec4f(0.0, 0.0, 4.0, 0.0));
      return;
    }`)}
    // its own pace: up to 1 Slipstream's spread (0.35x to 1.65x); beyond, the slow get slower and the fast faster, doubling each step
    let pace = mix(1.0, 0.35 + 1.3 * ra.y, min(U.lFlow.y, 1.0)) * pow(2.0, (ra.y * 2.0 - 1.0) * max(U.lFlow.y - 1.0, 0.0)) * pow(2.0, (lh.x * 2.0 - 1.0) * U.lLineV.x * 2.0);   // (and each line its own pace: at 100% from a quarter to four times as fast, at 150% an eighth to eight)
    var bs = base;
    if (U.lStop.y != 0.0) {                                       // stop and go: the line rushes, then waits (its time bent, so it covers the same ground on average)
      let t = U.lStop.x + lh.w * U.lStop.w; let u = fract(t); let g = max(U.lStop.z, 0.02);
      let q = clamp(u / g, 0.0, 1.0); bs += (q * q * (3.0 - 2.0 * q) - u) * U.lStop.y;
    }
    var ph = fract(ra.x + bs * pace);
    var emA = 1.0; var advP = vec3f(0.0); var flowL = false; var phRaw = ph; var ageF = 0.0; var emOn = false; var born = false;
    ${on(F.lemit, `{                                              // EMITTED onto the lines (and flow lines): each particle lives a while, born at its line's start or anywhere on it
      let Tl = max(U.lEmit.y, 0.05); let md = U.lEmit.x; let rB = rnd4(i ^ 0x7f4a7c15u);
      var age = 0.0; var alive = true; var cyc = 0.0;
      let useBurst = md > 1.5 && md < 3.5 && (md < 2.5 || rB.x < 0.5);
      if (useBurst) { age = U.lEmit3.y; cyc = U.lEmit3.z; alive = sHash(vec3f(f32(i % 65536u), cyc, 3.7)) < U.lEmit2.w && age < Tl; }
      else { let share = select(clamp(U.lEmit.z, 0.01, 1.0), 1.0, md > 3.5); let Pp = Tl / share; let tt = U.lEmit3.x / Pp + rB.y; cyc = floor(tt); let u = fract(tt); age = u * Pp; alive = u < share; }
      ageF = clamp(age / Tl, 0.0, 1.0);
      let prevF = (st.a.w - 3.0) / 0.45;
      born = U.count.w > 0.5 || ocls != 3 || ageF < prevF - 0.02;
      let fk = max(U.lEmit2.y, 0.001);
      emA = select(0.0, smoothstep(0.0, fk, ageF) * (1.0 - smoothstep(1.0 - fk, 1.0, ageF)), alive);
      if (U.lFlowM.x > 0.5) {                                     // flow lines: born at its line's seed, then carried by the current over the skin
        flowL = true;
        let sd = dirOf(acos(clamp(1.0 - 2.0 * (lane + 0.5) / max(NL, 1.0), -1.0, 1.0)), fract(lane * 0.38196601) * 6.2831853);
        if (born) { var s0 = sd * R * 1.6 + (rB.xyz - 0.5) * U.lLag.w * R * 0.08; for (var k = 0; k < 5; k++) { s0 -= sdfN(s0) * sdf(s0); } advP = s0; }
        else { var q = st.a.xyz; let acc = 1.0 + U.lEmit2.z * (ageF * 2.0 - 1.0); q += surfFlow(q, sdfN(q), U.lFlowM.z) * U.lFlowM.y * R * pace * acc * dt; q -= sdfN(q) * sdf(q); q -= sdfN(q) * sdf(q); advP = q; }
        ph = ageF;
      } else if (md > 4.5) {                                      // BUILD-UP: each wave adds to what is already on the lines; the oldest wave is recycled once all are out
        emOn = true; emA = 1.0;
        let M = max(u32(U.lEmit3.z), 1u); let K = U.lEmit3.y; let N = max(u32(U.count.x), 1u); let Bk = max(N / M, 1u); let b = min(i / Bk, M - 1u);
        if (K < 0.5 || f32(b) > K - 0.5) { emA = 0.0; phRaw = 0.0; }
        else {
          let Ku = u32(K); let kk = Ku - 1u - ((Ku - 1u - b) % M); let tk = U.lEmT[(kk % 64u) / 4u][kk % 4u];
          let age = U.lEmit3.x - tk;
          born = U.count.w > 0.5 || ocls != 3 || age < U.time.x * 1.5 || abs(st.a.w - 3.0 - 0.45 * f32((kk / M) % 2u)) > 0.2;   // (a new wave, or a block that has just been handed to one)
          let lv = 1.0 + U.lLineV.y * 0.9 * sin(U.lLineV.w * (0.4 + 0.5 * lh.y) + lh.z * 6.2832);   // this line's pace drifting over time
          let p0 = select(st.b.w, 0.0, born);
          let slow = 1.0 - U.lLineV.z * 0.8 * smoothstep(0.45, 1.0, p0);
          phRaw = select(p0 + U.lEmit2.x * pace * max(lv, 0.05) * slow, 0.0, born);
          if (U.lEmit.w > 0.5) { ph = min(phRaw, 0.955 + 0.04 * sqrt(rB.z)); }   // piles up at the tip: a little cluster at the end of its line, thickest at the very end
          else { ph = min(phRaw, 1.0); emA *= 1.0 - smoothstep(1.0 - max(U.lEmit2.y, 0.01), 1.0, phRaw); }   // fades at the tip
          emA *= smoothstep(0.0, 0.02, phRaw + 0.004);
          if (K >= f32(M)) { let dd = (b + M - (Ku % M)) % M; emA *= smoothstep(0.0, max(1.0, f32(M) * 0.2), f32(dd) + 0.25); }   // the oldest wave dims before it is recycled
          ageF = f32((kk / M) % 2u);                                // (remembers which round of the pool it is in, so a hand-over is noticed)
        }
      } else if (md > 0.5 && md < 3.5) {                          // emitted onto the lanes: from its birth place it rides the line, and is gone at its end
        emOn = true;
        let b0 = select(0.015 * rB.z, rnd4(i * 747796405u + u32(cyc) * 2891336453u).x, U.lEmit.w > 0.5);
        let acc = (1.0 + U.lEmit2.z * (ageF * 2.0 - 1.0)) * (1.0 + U.lLineV.y * 0.9 * sin(U.lLineV.w * (0.4 + 0.5 * lh.y) + lh.z * 6.2832)) * (1.0 - U.lLineV.z * 0.8 * smoothstep(0.45, 1.0, fract(st.b.w)));
        phRaw = select(st.b.w + U.lEmit2.x * pace * max(acc, 0.05), b0, born);
        if (phRaw >= 1.0 && U.lEmit.w < 0.5) { emA = 0.0; }
        ph = fract(phRaw);
      }
    }`)}
    if (U.lPeri.x > 0.001) {                                      // caterpillar: squeezes travel down the line, bunching its particles and letting them go
      let k = max(U.lPeri.y, 1.0); let w = 6.2831853 * (k * ph - U.lPeri.z + lh.z * U.lPeri.w);
      ph = fract(ph + U.lPeri.x * sin(w) / (6.2831853 * k));
    }
    let traced = ${F.ltrace ? 'U.lTrace.x > 0.5' : 'false'};
    // (a traced line can be asked where it was a moment ago, so there the lag is exact: each particle simply sees its line late)
    let lagT = U.lTurb2.w * (mix(1.0, 2.0 * rd.y * rd.y, U.lLag.x) + U.lLag.y * vnoise1(ph * 5.0 + lh.y * 189.07));
    var L: LP;
    if (flowL) { let fn0 = sdfN(advP); L = LP(advP, fn0, 0.0, 1.0, normalize(surfFlow(advP, fn0, U.lFlowM.z) + vec3f(1e-6)), lane / max(NL, 1.0), 0.0); }
    else { gNoVoid = 1.0; L = lanePoint(lane, ph, lagT); }
    let old = st.a.xyz; let dph = ph - select(st.b.w, fract(st.b.w), emOn);
    let fresh = U.count.w > 0.5 || ocls != 3 || abs(dph) > 0.2 || born || flowL;   // just placed, or starting its line again (flow lines: always where the current put them)
    // how far the line itself carried it this step: its place now, less the place it had a moment ago, both on the line as it is now
    var carry = vec3f(0.0); var tng = vec3f(0.0);
    if (traced) { tng = L.t; }
    ${on(F.ltan, `if (!fresh && !traced && !flowL) { carry = L.p - lanePoint(lane, select(st.b.w, fract(st.b.w), emOn), 0.0).p; let cl2 = length(carry); if (cl2 > 1e-6) { tng = carry / cl2; } }`)}
    var tp = L.p + normalize(rb.xyz - 0.5 + vec3f(1e-4)) * rb.w * rb.w * U.lLag.z * R;
    let pl = lplace(tp, L.n, rb.xyz - 0.5, rb.w, rd.x); tp = pl.xyz; let shell = gShell;
    var shedFade = 1.0; var shedNew = false;
    if (U.lShed.x > 0.0) {                                       // shedding: the tail of its own cycle is spent peeled off the line along the flow, drifting and fading
      let cyc = fract(U.time.y / mix(5.0, 11.0, rc.z) + rc.w); let fr = U.lShed.x * 0.6;
      let a = clamp((cyc - (1.0 - fr)) / max(fr, 1e-4), 0.0, 1.0);
      let wob = vec3f(sin(U.time.y * 0.7 * (1.0 + ra.w) + rc.w * 40.0), cos(U.time.y * 0.6 + rc.w * 25.0), sin(U.time.y * 0.5 + rc.w * 61.0));
      let sdir = normalize(tng * 0.7 + normalize(rb.xyz - 0.5 + vec3f(1e-4)) + L.n * (rb.z - 0.5));
      tp += (sdir * (1.0 - (1.0 - a) * (1.0 - a)) + wob * U.lShed.z * 0.25 * a) * U.lShed.y * R * (1.0 + U.lShed.w * (min(max(L.edge, laneVoids(L.p, L.n, false).w), 1.0) * 2.0 + shell * 3.0));
      shedFade = pow(1.0 - a, 1.5) * smoothstep(0.0, 0.05, cyc);
      shedNew = cyc < 0.03;                                      // back on its line, invisible: it is put there at once, not flown back
    }
    // Lag: it travels along the line with the line, but follows the line's own movement (and its shedding) late.
    // (traced lines carry their lag in the table, so there it is not applied again)
    let tau = select(U.lTurb2.w * (mix(1.0, 2.0 * rd.y * rd.y, U.lLag.x) + U.lLag.y * (0.5 + 0.5 * sin(lane * 0.37 + rd.z * 6.2832 + U.time.y * 0.6))), 0.0, traced);
    // Pushes (burst, the pointer's tools, a kick's blast, shockwaves, churn, jets, wind) knock it off its line with a velocity of
    // its own; it is drawn back to the line the way a pinned particle is drawn back to its place.
    let snap = fresh || shedNew;
    var pv = select(st.b.xyz, vec3f(0.0), snap);
    gLineP = 1.0; pv = forces(select(old, tp, snap), L.n, pv, dt, rb); gLineP = 0.0;
    ${on(F.wind, `pv += eRT(U.sWind.xyz) * U.sWind.w * (1.0 + U.sWindP.z * 1.5 * snoise(vec3f(tp.xz * 0.6, U.time.y * 0.4))) * dt * 2.0;`)}
    pv *= exp(-(U.tSpr.y + 1.0) * dt);
    { let sp = length(pv); if (sp > 25.0) { pv *= 25.0 / sp; } if (!(sp < 1e5)) { pv = vec3f(0.0); } }
    let q0 = select(old + carry, tp, snap) + pv * dt;
    var off = q0 - tp; off -= tng * dot(off, tng);              // (falling behind along the line is only travel, not a knock)
    let knocked = smoothstep(0.015 * R, 0.1 * R, length(off));
    let tauE = mix(tau, max(tau, 1.0 / sqrt(max(U.tSpr.x, 0.5))), knocked);
    if (snap || tauE < 0.003) { p = tp; } else { p = mix(q0, tp, 1.0 - exp(-dt / tauE)); }
    { let dv = p - tp; let dl = length(dv); if (dl > U.tBlast.z) { p = tp + dv * U.tBlast.z / dl; } }
    if (!(dot(p, p) < 1e6)) { p = tp; pv = vec3f(0.0); }
    vel = pv;
    PS[i] = PRec(vec4f(select(p, advP, flowL), 3.0 + 0.45 * ageF), vec4f(vel, select(ph, phRaw, emOn)));   // (flow lines keep the current's own place; emitted ones their run along the line and their age)
    gNoVoid = 0.0; var ledge = L.edge;
    { let vv = laneVoids(p, L.n, false); p = vv.xyz; ledge = max(ledge, vv.w); }   // the voids, now: where they are this moment, whatever the lag
    n = L.n; heat = 0.0;
    // how bright it is: unequal particles, unequal lines, clumps along the line, twinkle, squeezed places, pulses
    let aRaw = pow(rd.x, U.lLook.x); let lb = mix(1.0, lh.x * lh.x * lh.x * 3.0, U.lLook.y);
    var br = aRaw * lb;
    let cl = vnoise1((ph - base) * U.lLook.w + lh.y * 511.0);
    br *= mix(1.0, smoothstep(0.3, 0.75, cl) * 1.9, U.lLook.z);
    if (!(emOn && U.lEmit.x > 4.5)) { br *= smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.95, 1.0, ph)); }   // (building waves handle their own ends: piled particles must stay lit at the tip)
    br *= mix(1.0, 0.55 + 0.45 * sin(U.time.y * (1.0 + 3.0 * ra.w) + ra.w * 60.0), U.lLook2.x);
    br *= (1.0 + U.lLook2.y * ledge * 3.0) * L.sink * shedFade * pl.w * emA;
    { let rv = revealVis(lane, ph); br *= rv.x * (1.0 + rv.y); }
    let pw = fract(ph * U.lPulse.y - U.lPulse.z + lh.z * (1.0 - U.lPulse2.x));
    let pu = pow(max(0.0, 1.0 - abs(pw - 0.5) * 2.0), mix(14.0, 1.5, U.lPulse.w)) * step(0.001, U.lPulse.x);
    br *= 1.0 + U.lPulse.x * 4.0 * pu;
    if (U.lMote.z > 0.001) {                                     // a burst or the front of a shockwave flashes as it passes through
      for (var k = 0; k < 4; k++) { let Sw = U.tShock[k]; if (Sw.w >= 0.0) { let x = length(p - Sw.xyz) - Sw.w; br *= 1.0 + exp(-x * x / (U.tShockP.x * U.tShockP.x)) * min(U.tShockA[k], 2.0) * U.lMote.z; } }
    }
    var t = smoothstep(0.05, 0.8, clamp(aRaw * lb, 0.0, 1.0));
    let cm = U.lCol[0].w;
    if (cm > 5.5) { t = L.h / max(U.lMisc.z, 0.05) * 0.5 + 0.5; }
    else if (cm > 4.5) { let cpd = U.viewProj * (U.model * vec4f(p, 1.0)); t = (cpd.w - U.lRef2.x) / max(U.lRef.y, 1e-5) / 2.4 + 0.5; }
    else if (cm > 3.5) { t = L.u; } else if (cm > 2.5) { t = ledge; } else if (cm > 1.5) { t = lh.x; } else if (cm > 0.5) { t = ph; }
    t = (t - 0.5) * U.lCol[1].w + 0.5 + U.lCol[2].w + (lh.x - 0.5) * U.lSpark.w;
    t = 1.0 - abs(1.0 - (t - 2.0 * floor(t * 0.5)));
    lnB = br; lnT = t + select(0.0, 2.0, rd.x > 0.93); lnPu = pu;
  }`)}
  ${on(F.vol, `if (cls == 2) {
    // INSIDE: lives in the volume of the shape, as smoke carried by a current or as a swarm. The surface is its wall.
    p = st.a.xyz; vel = st.b.xyz; var free = st.b.w;
    if (U.count.w > 0.5 || ocls != 2) {                          // a fresh one: somewhere inside
      let oz = rb.x * 2.0 - 1.0; let oth = rb.y * 6.2831853; let os = sqrt(max(0.0, 1.0 - oz * oz));
      p = vec3f(os * cos(oth), os * sin(oth), oz) * R * 0.9 * pow(rb.z, 0.3333);
      for (var k = 0; k < 4; k++) { let d0 = sdf(p); if (d0 > -0.02 * R) { p -= sdfN(p) * (d0 + (0.03 + 0.15 * rb.w) * R); } }
      vel = vec3f(0.0); free = 0.0; heat = 0.0;
    }
    n = sdfN(p); f = sdf(p);
    // the grid of the last step: how crowded it is here, which way that rises, and how the neighbours are moving
    // (read a little off its own place, differently for each particle, so the cells of the grid never show)
    let uvw = p / U.vGrid.x * 0.5 + 0.5 + (rb.xyz - 0.5) * U.vGrid.z;
    let gA = textureSampleLevel(gridA, gridSmp, uvw, 0.0);
    let wallG = vec3f(0.0);
    let gRaw = gradOf(gridA, uvw);
    let gAll = gRaw + wallG * gA.w;
    var gOwn = gAll; var gOther = vec3f(0.0); var mv = gA.xyz; var dOwn = gA.w; var otherK = 0.0;
    ${on(F.pops, `{                                              // two kinds: each feels its own crowd, and the other as the relation says
      let gBv = textureSampleLevel(gridB, gridSmp, uvw, 0.0); let gB = gradOf(gridB, uvw);
      let dA = max(gA.w - gBv.w, 0.0); let gBc = gB + wallG * gBv.w;
      if (isB) { gOwn = gBc; gOther = gAll - gBc; mv = gBv.xyz; dOwn = gBv.w; }
      else { gOwn = gAll - gBc; gOther = gBc; mv = (gA.xyz * gA.w - gBv.xyz * gBv.w) / max(dA, 1e-2); dOwn = dA; }
      let rel = U.vPop.y; let rk = U.vPopCol.w;
      if (rel > 2.5) { gOwn = gAll; dOwn = gA.w; mv = gA.xyz; }                 // mix: one fluid in two colours
      else if (rel > 1.5) { otherK = select(-0.8, 1.5, isB) * rk; }            // the first kind hunts the second, which flees
      else if (rel > 0.5) { otherK = 1.5 * rk; }                              // they keep apart
    }`)}
    let kindV = select(1.0, U.vPop.z, isB);
    let q = p * U.vSmoke2.x / R + U.sSeed.xyz; let vt = U.vSmoke2.w;
    var field = vec3f(0.0);                                      // steady currents laid over the behaviour
    ${on(F.field, `field += U.fieldW.xyz * R;                                // the open field's wind carries smoke and swarms too`)}
    ${on(F.vort, `{                                              // whirlpools: columns of spin reaching in from the wall
      let nv = i32(U.sVortP.x);
      for (var k = 0; k < nv; k++) {
        { let grp = u32(U.sVortD[k].y + 0.5); if (grp > 0u && ((u32(U.eMask.x + 0.5) >> grp) & 1u) == 0u) { continue; } }   // (an emitter can ignore the force a vortex is)
      let Cv = U.sVort[k]; let A = U.sVortN[k];
        let d = toScene(p) - Cv.xyz; let dt3 = d - A.xyz * dot(d, A.xyz); let r = A.w;
        field += eRT(cross(A.xyz, dt3) / r * Cv.w * 1.1 - dt3 / r * (0.25 + U.sVortD[k].x) * abs(Cv.w) * 0.6 - A.xyz * U.sVortP.z * 0.3) * exp(-dot(dt3, dt3) / (r * r)) * R;
      }
    }`)}
    ${on(F.lightpull, `{                                         // floating lights draw the particles toward them
      let nl = i32(U.sFLP.x);
      for (var k = 0; k < nl; k++) {
        let Lo = U.sFLO[k]; let d = toLocal(Lo.xyz) - p; let dd = dot(d, d);
        field += d * inverseSqrt(dd + 1e-5) * exp(-dd / (U.sFLP.w * U.sFLP.w)) * smoothstep(0.0, 0.12 * U.sFLP.w, sqrt(dd)) * U.sFLP.z * min(Lo.w, 1.5) * 1.5;
      }
    }`)}
    ${on(F.heat, `heat = heatStep(heat, p, dt); field.y += heat * U.vHeat.z * R * 0.9;`, F.shem ? `heat *= exp(-dt * 1.7);` : `heat = 0.0;`)}
    let dv = forces(p, n, vec3f(0.0), dt, rb) * inverseSqrt(iw);
    ${on(F.shem, `heat = max(heat, min(gImpact * U.shld2.y * 0.12, 2.0));`)}
    free = max(free * exp(-1.6 * dt), clamp(length(dv) / max(dt, 1e-3) * 0.08, 0.0, 1.0));   // knocked loose by a push, it coasts before the behaviour takes over again
    ${F.vmode === 0 ? `
    // SMOKE: carried by a current that never bunches up; pressure from the grid keeps it evenly spread
    // The potential fades to nothing at the wall, so the current turns to run along it and still never bunches up.
    let c1 = curlP(q * 0.6 + vec3f(0.0, 0.0, vt * 0.05)); let c2 = curlP(q * 1.5 + vec3f(vt * 0.09, 13.1, 0.0)); let k2 = 0.45 * U.vSmoke2.y;
    let wz = 0.25 * R; let wt = clamp(-f / wz, 0.0, 1.0);
    let fb = c1.c + c2.c * k2; let fl = fb - n * dot(fb, n) * (1.0 - wt * wt * (3.0 - 2.0 * wt));   // near the wall the current slides along it (never into it, never stalling)
    let press = gOwn + gOther * otherK;
    // wisps: a little of a current that does gather, so the smoke draws into sheets and threads until its pressure answers
    let wisp = c1.g * U.vSmoke2.z * 0.35 * wt;
    let tgt = (fl + wisp) * U.vSmoke.x * 0.1 * R * kindV - press * U.vSmoke.z * 0.6 * R + vec3f(0.0, U.vSmoke.w * 0.3 * R, 0.0) + field
      - n * (1.0 - smoothstep(0.0, 0.07 * R, -f)) * 0.18 * R;   // a cushion off the wall, whatever the current's speed
    vel = mix(vel, tgt${on(F.air, ' + airAt(p)')}, 1.0 - exp(-U.vSmoke.y * (1.0 - 0.93 * free) * dt)) + dv;` : F.vmode === 1 ? `
    // SWARM: each one steers with its neighbours, keeps a cruising speed, wanders a little and turns away from the wall
    let v0 = vel;
    let cr = U.vSwarm.x * R * kindV * (1.0 + U.vSwarm2.y * (h - 0.5));
    vel += (mv - vel) * U.vSwarm.y * min(dOwn, 1.5) * dt * (1.0 - 0.8 * (1.0 - smoothstep(0.0, 0.4 * R, -f)));   // by the wall its own way out counts for more than the neighbours' heading along it (or the flock mills round the rim)
    vel += (gOwn * (U.vSwarm.z - max(dOwn - 2.5, 0.0)) - gOther * otherK) * R * dt * 2.0;
    vel += curl(q * 0.8 + vec3f(h3 * 3.0, 0.0, vt * 0.2)) * U.vSwarm.w * R * dt * 1.5; vel = turnCap(v0, vel, U.vSwarm2.z * dt);
    { let vn = dot(vel, n); let wz = 0.07 * R;
      if (U.vSwarm3.x < 0.5) {                                     // TURN SMOOTHLY: nearing the wall it banks round toward its own way back in, over several frames
        let near = 1.0 - smoothstep(0.0, 0.22 * R * (0.6 + 0.8 * h2), -f);   // (each feels the wall at its own distance, so no shell forms)
        let sp0 = max(length(vel), 1e-4);
        if (near > 0.0 && vn > -0.25 * sp0) {
          let jr = rnd4(i * 747796405u + u32(U.time.y * 0.6 + h * 7.0) * 2654435761u);   // its way back in changes only every second or two, so it never twitches
          let z = jr.x * 2.0 - 1.0; let ph = jr.y * 6.2831853; let s1 = sqrt(max(0.0, 1.0 - z * z));
          let lam = normalize(-n * 1.2 + vec3f(s1 * cos(ph), s1 * sin(ph), z) + vec3f(1e-5));   // into the open middle, spread every which way so the swarm stays even
          vel = mix(vel, lam * sp0, 1.0 - exp(-near * near * 9.0 * U.vSwarm3.y * dt));
        }
      } else if (vn > 0.0 && -f < wz * (0.3 + 0.7 * h2)) {           // BOUNCE: heading into the wall, it comes straight off, as a ball off a wall
        let sp0 = length(vel); let jr = rnd4(i * 747796405u + u32(U.time.y * 977.0));   // half bounce like a mirror, half come off as light off a matte wall
        let z = jr.x * 2.0 - 1.0; let ph = jr.y * 6.2831853; let s1 = sqrt(max(0.0, 1.0 - z * z));
        let lam = normalize(-n + vec3f(s1 * cos(ph), s1 * sin(ph), z) + vec3f(1e-5));
        vel = select(vel - n * vn * 2.0, lam * sp0, jr.z < 0.5); }
      vel -= n * (1.0 - smoothstep(0.0, 0.3 * R, -f)) * cr * 0.45 * dt; }   // and a gentle draw back toward the open middle
    vel += field * dt * 4.0 + dv${on(F.air, ' + airAt(p) * U.drift.w * dt / iw')};
    { let sp = length(vel);
      if (sp < 1e-4) { vel = normalize(rnd4(i + 0x2d1b5u).xyz - 0.5 + vec3f(1e-4)) * cr; } else { vel *= mix(1.0, cr / sp, (1.0 - exp(-3.0 * dt)) * (1.0 - free)); } }` : `   // (a fresh one sets off any which way, not tied to where it was placed)
    // TWO BEHAVIOURS: each kind acts as smoke or as a swarm
    if (select(U.vAct.x, U.vAct.y, isB) < 0.5) {
    // SMOKE: carried by a current that never bunches up; pressure from the grid keeps it evenly spread
    // The potential fades to nothing at the wall, so the current turns to run along it and still never bunches up.
    let c1 = curlP(q * 0.6 + vec3f(0.0, 0.0, vt * 0.05)); let c2 = curlP(q * 1.5 + vec3f(vt * 0.09, 13.1, 0.0)); let k2 = 0.45 * U.vSmoke2.y;
    let wz = 0.25 * R; let wt = clamp(-f / wz, 0.0, 1.0);
    let fb = c1.c + c2.c * k2; let fl = fb - n * dot(fb, n) * (1.0 - wt * wt * (3.0 - 2.0 * wt));   // near the wall the current slides along it (never into it, never stalling)
    let press = gOwn + gOther * otherK;
    // wisps: a little of a current that does gather, so the smoke draws into sheets and threads until its pressure answers
    let wisp = c1.g * U.vSmoke2.z * 0.35 * wt;
    let tgt = (fl + wisp) * U.vSmoke.x * 0.1 * R * kindV - press * U.vSmoke.z * 0.6 * R + vec3f(0.0, U.vSmoke.w * 0.3 * R, 0.0) + field
      - n * (1.0 - smoothstep(0.0, 0.07 * R, -f)) * 0.18 * R;   // a cushion off the wall, whatever the current's speed
    vel = mix(vel, tgt${on(F.air, ' + airAt(p)')}, 1.0 - exp(-U.vSmoke.y * (1.0 - 0.93 * free) * dt)) + dv;
    } else {
    // SWARM: each one steers with its neighbours, keeps a cruising speed, wanders a little and turns away from the wall
    let v0 = vel;
    let cr = U.vSwarm.x * R * kindV * (1.0 + U.vSwarm2.y * (h - 0.5));
    vel += (mv - vel) * U.vSwarm.y * min(dOwn, 1.5) * dt * (1.0 - 0.8 * (1.0 - smoothstep(0.0, 0.4 * R, -f)));   // by the wall its own way out counts for more than the neighbours' heading along it (or the flock mills round the rim)
    vel += (gOwn * (U.vSwarm.z - max(dOwn - 2.5, 0.0)) - gOther * otherK) * R * dt * 2.0;
    vel += curl(q * 0.8 + vec3f(h3 * 3.0, 0.0, vt * 0.2)) * U.vSwarm.w * R * dt * 1.5; vel = turnCap(v0, vel, U.vSwarm2.z * dt);
    { let vn = dot(vel, n); let wz = 0.07 * R;
      if (U.vSwarm3.x < 0.5) {                                     // TURN SMOOTHLY: nearing the wall it banks round toward its own way back in, over several frames
        let near = 1.0 - smoothstep(0.0, 0.22 * R * (0.6 + 0.8 * h2), -f);   // (each feels the wall at its own distance, so no shell forms)
        let sp0 = max(length(vel), 1e-4);
        if (near > 0.0 && vn > -0.25 * sp0) {
          let jr = rnd4(i * 747796405u + u32(U.time.y * 0.6 + h * 7.0) * 2654435761u);   // its way back in changes only every second or two, so it never twitches
          let z = jr.x * 2.0 - 1.0; let ph = jr.y * 6.2831853; let s1 = sqrt(max(0.0, 1.0 - z * z));
          let lam = normalize(-n * 1.2 + vec3f(s1 * cos(ph), s1 * sin(ph), z) + vec3f(1e-5));   // into the open middle, spread every which way so the swarm stays even
          vel = mix(vel, lam * sp0, 1.0 - exp(-near * near * 9.0 * U.vSwarm3.y * dt));
        }
      } else if (vn > 0.0 && -f < wz * (0.3 + 0.7 * h2)) {           // BOUNCE: heading into the wall, it comes straight off, as a ball off a wall
        let sp0 = length(vel); let jr = rnd4(i * 747796405u + u32(U.time.y * 977.0));   // half bounce like a mirror, half come off as light off a matte wall
        let z = jr.x * 2.0 - 1.0; let ph = jr.y * 6.2831853; let s1 = sqrt(max(0.0, 1.0 - z * z));
        let lam = normalize(-n + vec3f(s1 * cos(ph), s1 * sin(ph), z) + vec3f(1e-5));
        vel = select(vel - n * vn * 2.0, lam * sp0, jr.z < 0.5); }
      vel -= n * (1.0 - smoothstep(0.0, 0.3 * R, -f)) * cr * 0.45 * dt; }   // and a gentle draw back toward the open middle
    vel += field * dt * 4.0 + dv${on(F.air, ' + airAt(p) * U.drift.w * dt / iw')};
    { let sp = length(vel);
      if (sp < 1e-4) { vel = normalize(rnd4(i + 0x2d1b5u).xyz - 0.5 + vec3f(1e-4)) * cr; } else { vel *= mix(1.0, cr / sp, (1.0 - exp(-3.0 * dt)) * (1.0 - free)); } }   // (a fresh one sets off any which way, not tied to where it was placed)
    }`}
    vel = gripApply(vel * clamp(gSpd, 0.0, 3.0), dt);
    { let sp = length(vel); if (sp > 9.0 * R) { vel *= 9.0 * R / sp; } }
    p += vel * dt;
    let fw = sdf(p);
    if (fw > 0.0) {                                              // the wall: back inside, bouncing or sliding
      let nw = sdfN(p); p -= nw * fw * 1.02;
      let vn = dot(vel, nw); if (vn > 0.0) { vel -= nw * vn * (1.0 + U.vFill.y); }
      vel *= 1.0 - U.vFill.z;
    }
    if (!(dot(p, p) < 1e6) || !(dot(vel, vel) < 1e6)) { p = vec3f(0.0); vel = vec3f(0.0); }
    ${on(F.pwall, `parentWall(&p, &vel);`)}
    PS[i] = PRec(vec4f(p, 2.0 + packHP(heat)), vec4f(vel, free));
    {                                                            // add itself to this step's grid
      let gc = vec3u(clamp((p / U.vGrid.x * 0.5 + 0.5) * ${GRID_N}.0, vec3f(0.0), vec3f(${GRID_N - 0.001})));
      let gi = ((gc.z * ${GRID_N}u + gc.y) * ${GRID_N}u + gc.x) * 16u + select(0u, 4u, isB);
      let iv = vec3i(round(clamp(vel, vec3f(-30.0), vec3f(30.0)) * 64.0));
      atomicAdd(&ACC[gi], iv.x); atomicAdd(&ACC[gi + 1u], iv.y); atomicAdd(&ACC[gi + 2u], iv.z); atomicAdd(&ACC[gi + 3u], 1);
    }
    // lit as a cloud: its normal points out of the crowd, and counts for less where the crowd is even
    var gn = -(gRaw + wallG * gA.w * 0.5) * 1.4; let gl = length(gn);
    if (gl > 1.0) { gn /= gl; }
    volN = select(n * 1e-3, gn, gl > 1e-3); volD = dOwn - 1.0;
  }`)}

  /* ---------------- PLACE: surface deformers, on any shape, for flowing and pinned alike ---------------- */
  var ps = p; var nS = n; var hg = 0.0; var colK = 0.0; var crust = 0.0; var rip = 0.0; var nodeFade = 1.0;
  ${on(F.lens, `{                                               // LENS forces: a glass ball; what passes through is seen magnified in its middle and crowded at its rim
    var pq = toScene(ps); let nn = i32(U.fnN.x);
    for (var k = 0; k < nn; k++) {
      if (i32(U.fnA[k].x + 0.5) != 22) { continue; }
      { let grp = u32(U.fnD[k].w + 0.5); if (grp > 0u && ((u32(U.eMask.x + 0.5) >> grp) & 1u) == 0u) { continue; } }
      let C = U.fnP[k]; var cc = C.xyz; var d = pq - cc; let rad = max(C.w, 1e-3); var dn = 0.0;
      if (U.fnE[k].z > 0.5) {                                     // on the surface: it magnifies along the skin, never lifting anything off it
        var c0 = toLocal(cc); c0 -= sdfN(c0) * sdf(c0); c0 -= sdfN(c0) * sdf(c0); cc = toScene(c0); d = pq - cc;
        dn = dot(d, n); if (abs(dn) > rad) { continue; } d -= n * dn;
      }
      let x = length(d) / rad;
      if (x < 1.0 && x > 1e-5) { let m = U.fnA[k].y * 1.5; let y = x * (1.0 + m) / (1.0 + m * x); pq = cc + n * dn + d * (y / x); }   // (y(0)=0, y(1)=1: the middle opens up m+1 times, the rim squeezes as much)
    }
    ps = toLocal(pq);
  }`)}
  if (U.sRipP.w > 0.5 && cls != 3) { rip = rippleAt(ps); ps += n * rip; }
  if (cls == 2) { nS = volN; hg = volD; }
  ${on(F.relief || F.columns, `if (cls != 2 && !volIn && !(freeNow && rb.w < U.nNode.y)) {
    let t1 = normalize(cross(n, select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(n.y) < 0.9))); let t2 = cross(n, t1);
    var isCol = false;
    ${on(F.columns, `if (rc.y < U.tSpike.x) {                    // columns: particles share a stem, snapped to a loose lattice on the surface
      var rode = false;
      ${on(F.colride, `if (cls == 0 || cls == 3) {                // ...or standing on a particle that flows, so the stem travels with the current
        let S = max(U.tCol.x, 1.0); let k = floor(rnd4(i ^ 0x5bd1e995u).x * S);
        let a = min(u32((k + 0.5) / S * U.count.x), u32(U.count.x) - 1u);
        let A = PS[a]; let aw = A.a.w;
        if ((cls == 0 && aw < 1.0) || (cls == 3 && aw > 2.5 && aw < 3.5)) {
          rode = true;
          let cell = vec3f(k, 7.3, 1.9); let b = A.a.xyz;
          if (clusterKeeps(cell, b)) {
            let nb = sdfN(b); hg = relH(b);
            let loc = colLocal(hg, cell, b, b.x, rc.z, U.time.y);
            var fa = 1.0; if (cls == 3) { fa = smoothstep(0.0, 0.05, A.b.w) * (1.0 - smoothstep(0.95, 1.0, A.b.w)); }   // (a line's stem fades in and out with its rider)
            ps = b + nb * (hg + loc.x); colK = max(loc.y * fa, 0.001); isCol = true;
          }
        }
      }`)}
      if (!rode) {
      let cell = floor(dom(ps) / U.tSpike.z);
      let cq = (cell + 0.5 - 0.5 * U.tCol.z + U.tCol.z * vec3f(sHash(cell), sHash(cell + 17.3), sHash(cell + 31.1))) * U.tSpike.z;
      if (clusterKeeps(cell, cq)) {
        var b = domInv(cq); b = ps + (b - ps) - n * dot(b - ps, n);
        hg = relH(b);
        let loc = colLocal(hg, cell, cq, b.x, rc.z, U.time.y);
        ps = b + n * (hg + loc.x); colK = max(loc.y, 0.001); isCol = true;
      }
      }
    }`)}
    ${on(F.relief, `if (!isCol) {
      hg = relH(ps);
      let e = 0.02;                                               // the slope of the relief, exaggerated a little, for the light only
      let h1 = relH(ps + t1 * e); let h2r = relH(ps + t2 * e);
      nS = normalize(n - (t1 * (h1 - hg) + t2 * (h2r - hg)) / e * 2.2);
      ps += n * hg;
    }`)}
  }`)}
  ${on(F.crust, `if (colK <= 0.0 && cls != 2) {
    let t1 = normalize(cross(n, select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(n.y) < 0.9))); let t2 = cross(n, t1);
    let e = U.sSpike.y * 0.03;
    let ha = crustH(ps + t1 * e, n).h; let hb = crustH(ps + t2 * e, n).h;
    let s0 = crustH(ps, n);
    var sg = (t1 * (ha - s0.h) + t2 * (hb - s0.h)) / e;
    let gl = length(sg); let gmax = 6.0 / U.sSpike.y;
    if (gl > gmax) { sg *= gmax / gl; }
    crust = s0.h;
    let sv = normalize(n + cross(n, vec3f(0.0, 1.0, 0.0)) * U.sSpikeB.w + (cos(s0.ra) * t1 + sin(s0.ra) * t2) * s0.rt * U.sSpikeD.w);
    ps += sv * U.sSpike.x * crust;
    nS = normalize(nS - sg * U.sSpike.x);
  }`)}
  // kick: the whole form shudders with very fast fine noise, and every point is thrown off its place and snaps back
  if (U.tKick.x > 0.0005) {
    let kq = vec3f(ps.xz * U.tKick.y, ps.y * U.tKick.y + U.tKick.w * 37.0);
    ps += (n * snoise(kq) + vec3f(snoise(kq + 13.1), 0.0, snoise(kq + 27.4)) * 0.35) * U.tKick.x;
  }
  if (abs(U.tKick.z) > 0.0005) { ps += (rb.xzy - 0.5) * U.tKick.z * (0.4 + 0.9 * rb.w); }
  if (U.tNew.x > 0.0 && U.tNew.y > 1.5) {                          // new relief by burst: every point is thrown off and settles
    let k = sin(U.tNew.x * 3.14159);
    ps += (n * rb.z * 1.2 + (rb.xyz - 0.5) * 0.6) * k * k * 0.9;
  }
  // the outer layer of the network: node particles held far out from the shape, where their links become long rays
  {                                                              // LAYERS, CLUSTERS, LIFECYCLE: they act on every particle, marked or not
    let st2 = max(u32(U.nBr.w), 1u); let jn = i / st2; let isMk = i % st2 == 0u && f32(jn) < U.nNode.x;
    let outerN = rb.w < U.nNode.y && cls != 2;
    if (outerN && !freeNow && !volIn${F.field ? ' && false' : ''}) {                                                // the outer layer: lifted off the shape onto a far shell (arranged, all on one shell so the pattern reads)
      let dO = R * select(mix(U.nNode2.x, U.nNode2.y, ra.w), mix(U.nNode2.x, U.nNode2.y, 0.5), U.nLay.y > 0.5 && cls == 1);
      let ot = U.nOuter.x; let dir = normalize(ps + vec3f(1e-5, 2e-5, 3e-5));
      if (ot < 0.5) { ps += n * dO; }                                                             // the shape's own form, further out
      else if (ot < 1.5) { ps = dir * (R + dO); nS = dir; }                                       // a sphere   [lit 2026-12-15] each shell hands the light its own facing
      else if (ot < 2.5) { ps = dir / max(max(abs(dir.x), abs(dir.y)), abs(dir.z)) * (0.8 * R + dO);   // a box
        let ad = abs(dir); let mx = max(ad.x, max(ad.y, ad.z)); nS = normalize(sign(dir) * step(vec3f(mx - 1e-4), ad)); }
      else if (ot < 3.5) { let h = vec2f(dir.x, dir.z); let hl = max(length(h), 1e-3);            // a flat ring round the middle, like a planet's
        ps = vec3f(h.x / hl, 0.0, h.y / hl) * (R + dO * (0.3 + 0.7 * fract(ra.w * 7.13))) + vec3f(0.0, (ra.y - 0.5) * 0.08 * R, 0.0); nS = vec3f(h.x / hl, 0.0, h.y / hl); }
      else { let h = vec2f(dir.x, dir.z); let hl = max(length(h), 1e-3);                          // an upright column round it
        ps = vec3f(h.x / hl * (0.8 * R + dO), dir.y * R * 1.7, h.y / hl * (0.8 * R + dO)); nS = vec3f(h.x / hl, 0.0, h.y / hl); }
    }
    if (!outerN && U.nClu.x > 1.5) {                             // clusters: the form split into several knots
      let C = u32(U.nClu.x); let c = select(u32(rc.z * f32(C)) % C, jn % C, isMk); let hc = rnd4(c * 7919u + 101u); var b = vec3f(0.0);
      if (U.nClu.y < 0.5) { let a = f32(c) / f32(C) * 6.2831853 + hc.x * 0.3; b = vec3f(cos(a) * 0.5, (hc.y - 0.5) * 0.3, sin(a) * 0.5); }
      else if (U.nClu.y < 1.5) { b = vec3f(f32(c) - (f32(C) - 1.0) * 0.5, 0.0, 0.0); }
      else { b = vec3f(hc.x * 2.0 - 1.0, (hc.y * 2.0 - 1.0) * 0.5, hc.z * 2.0 - 1.0); }
      let ca = cos(U.nClu.w); let sa = sin(U.nClu.w);
      ps += vec3f(b.x * ca + b.z * sa, b.y, -b.x * sa + b.z * ca) * U.nClu.z * R * 1.43;
    }
    if (outerN && U.nOff.x > 0.5) {                              // held just outside the frame, so its rays always come in from the edges
      let wp = (U.model * vec4f(ps, 1.0)).xyz; let vv = (U.view * vec4f(wp, 1.0)).xyz;
      if (-vv.z > 0.05) {
        let c4 = U.viewProj * vec4f(wp, 1.0); let r = max(max(abs(c4.x / c4.w), abs(c4.y / c4.w)), 1e-3);
        if (r < U.nOff.y) {
          let sc = U.nOff.y / r; var dvx = vv.x * (sc - 1.0); let dvy = vv.y * (sc - 1.0);
          if (r < 2e-3) { dvx = U.nOff.y * (-vv.z) * 0.6; }
          let dw = vec3f(U.view[0].x, U.view[1].x, U.view[2].x) * dvx + vec3f(U.view[0].y, U.view[1].y, U.view[2].y) * dvy;
          ps += transpose(mat3x3f(U.model[0].xyz, U.model[1].xyz, U.model[2].xyz)) * dw;
        }
      }
    }
    if (U.nLife.x > 0.5) {                                       // lifecycle: each particle dies in its turn, stays dead a while, then returns
      let o = U.nLife2.y; let ext = R * max(1.0, U.nNode2.y + 1.0); let rnd = rnd4(i * 31u + 7u).x;
      var ph = select(f32(i) / max(U.count.x, 1.0), f32(jn) / max(U.nNode.x, 1.0), isMk);
      if (o > 7.5) { ph = select(0.5, 0.0, outerN) + rnd * 0.49; }
      else if (o > 6.5) { ph = select(0.0, 0.5, outerN) + rnd * 0.49; }
      else if (o > 5.5) { ph = 1.0 - clamp(length(ps) / ext, 0.0, 1.0); }
      else if (o > 4.5) { ph = clamp(length(ps) / ext, 0.0, 1.0); }
      else if (o > 3.5) { ph = atan2(ps.z, ps.x) / 6.2831853 + 0.5; }
      else if (o > 2.5) { ph = clamp(0.5 + ps.y / ext * 0.5, 0.0, 1.0); }
      else if (o > 1.5) { ph = clamp(0.5 - ps.y / ext * 0.5, 0.0, 1.0); }
      else if (o > 0.5) { ph = rnd; }
      let T = max(U.nLife.y, 0.1); let fo = U.nLife.z; let G = U.nLife.w; let fly = max(U.nLife2.x, 0.05);
      let tau = ((U.nForce2.w - ph * T) % T + T) % T;
      if (tau < fo) { nodeFade = 1.0 - tau / fo; }
      else if (tau < fo + G) { nodeFade = 0.0; }
      else {
        let ag = tau - fo - G; nodeFade = smoothstep(0.0, fly * 0.6, ag);
        if (ag < fly && outerN) { let t = ag / fly; ps = mix(ps * 2.5, ps, t * t * (3.0 - 2.0 * t)); }   // the outer layer flies back in from far out
      }
    }
    if (isMk && U.nForce.x > 0.5 && U.nLay.w < 1.5) { ps += LN[${TABLE_NODE}u + jn].xyz; }   // the force layout's offset, for the first marks
  }
  let isLn = cls == 3;
  GS[i] = GRec(vec4f(ps, select(f, lnPu, isLn)), vec4f(nS, colK), vec4f(n, select(hg, lnB, isLn)), vec4f(select(crust, lnT, isLn), rip, f32(cls) + select(0.0, 0.5, isB) + 0.24 * (1.0 - clamp(nodeFade, 0.0, 1.0)), min(heat, 3.99) + 4.0 * (round(clamp(gPaint, 0.0, 1.0) * 255.0) + 256.0 * gPaintK)));
}`;

