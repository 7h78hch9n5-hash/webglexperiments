/* Emitters · field.js: makeField: one emitter (its shape, simulation kernel, shading kernel and per-frame update).
   One of seven plain scripts loaded in order by index.html (base, shaders, engine, field, lines, network, app); they share one
   global scope, exactly as when they were one script. `npm run save` puts them back into one file for a saved version. */
'use strict';
/* ===================================================================== THE FIELD
   One population of particles, one feature set.

   HOME      a shape: sphere, plane, cube, donut, blobs, smoke ring (signed-distance surfaces, morphing
             and deformed), or an ink plume with no surface at all. A planet is a sphere; land is a plane.
   MOTION    each particle is FLOWING (it roams the surface in a curl flow, held to a thin layer by a
             spring, and respawns), PINNED (it owns a fixed place on the shape and springs back to it
             when knocked) or INSIDE (it lives in the volume of the shape, as smoke in a current or as a
             swarm, with the surface as its wall) or ON A LINE (it rides a fixed lane across the shape;
             the lanes are bent by turbulence and part round voids and vortices). Sliders set the shares.
             A share of the line particles are THREADS, hair-thin links between neighbouring lanes.
   GRID      particles inside add themselves to a 32^3 density grid as they move. It gives them pressure
             (so smoke spreads evenly), neighbours to flock with, a second kind to avoid or hunt, and a
             gradient to be lit by.
   PLACE     surface deformers applied after the motion, on any shape:
               ripple   rings travelling over the surface
               relief   layered noise pushed out along the normal (hills, ridges, landmarks)
               columns  a share of the particles stand in thin stems rising off the surface
               crust    cones, ridges, crystals or needles raised out of the surface
   SHADE     one lighting model for all of it.
   ============================================================================================ */
const makeField = (FID) => (() => {   // one per emitter: its own shape, motion and particles (the first also runs what is shared)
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
    if (deep) { z = (1.2 + 2.6 * r.z) * select(-1.0, 1.0, r.w < 0.5) * B.z; }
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
  return (curlP(q).c + curlP(q * 2.63 + vec3f(13.1, 7.7, 3.3)).c * 0.42) * U.drift.x * R * 0.22;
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
      } else {
        vel += curl(p * Eq.z / R + vec3f(0.0, U.time.y * 0.2, 0.0)) * Eq.x * R * dt * 2.0;
        vel.y -= Ep.z * R * dt;
        vel *= exp(-Ep.w * dt);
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
    p = fieldWrap(p);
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
  var ao = 1.0; var lgHere = vec4f(0.0);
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
        var att = abs(Lp.w) * r2 / (r2 + 4.0 * dd) * (1.0 - dd / (9.0 * r2));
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
  var emb = 0.0; var popG = 0.0; var popE = vec3f(0.0);
  if (U.vPop.x > 0.001 && (U.vPop2.x > 0.001 || U.vPop2.y > 0.001)) {   // the second kind can shine by itself and light the others (a soft wash, as the embers' light is)
    if (isB) {                                                // [emissive 2026-12-16] a lamp, not a lit thing: its own shading fades out, the colour goes well past white-level so Bloom and Glow catch it, a hot core at high glow
      let g = U.vPop2.x * (0.7 + 0.6 * aRand); popG = g;
      popE = U.vPopCol.rgb * g * 2.4 + vec3f(g * g * 0.12);
      col = col * (1.0 - 0.7 * min(g, 1.0)) + popE;
    }                                                         // (the light it casts goes into the light grid below, so it falls on what is near it)
  }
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
    var att = U.sCore.w * U.eMask.z * r2 / (r2 + 3.0 * dd) * (1.0 + U.sCoreP.y * exp(-dd / max(0.04 * r2, 1e-6)));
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
    let wI = clamp(U.sIri.x * mix(0.35, 1.0, 1.0 - c), 0.0, 1.0);
    col *= mix(vec3f(1.0), film * 1.7, wI);
    col += film * key * max(spec, 0.15 * (1.0 - fib) * pow(max(dot(N, H), 0.0), 24.0)) * 0.6 * U.sIri.x * lit * facing;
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
      let gi = u32((c.z * ${LG} + c.y) * ${LG} + c.x) * 4u; let e = vec3i((min(max(col - popE, vec3f(0.0)) * min(alpha * 4.0, 1.0), vec3f(16.0)) * U.lgP.x + popE * U.vPop2.y * 0.8) * 256.0 * U.eLg.y * max(U.eLg.x, 1.0) / 256.0);   // (a glowing second kind gives its light whatever Bounce is)
      atomicAdd(&LACC[gi], e.x); atomicAdd(&LACC[gi + 1u], e.y); atomicAdd(&LACC[gi + 2u], e.z);
    }
  }`)}
  if (hubRing > 0.5) { DS[i] = DRec(vec4f(ndc, vR * 2.4, 4.0), vec4f(col, alpha), vec4f(1.0, 0.0, 0.0, 1.0 / 2.4)); return; }   // a hub: a ring round a smaller core
  // softness: at 0 a hard-edged disc (smoothed over a third of a pixel only); a dot a pixel or two across can't show a soft edge, so a small one grows a little halo instead
  let vS = vR * (1.0 + U.size.w * 1.2 * (1.0 - smoothstep(1.5, 4.0, vR)));
  DS[i] = DRec(vec4f(ndc, vS, select(clamp(max(U.size.w, 0.3 / vS), 0.0, 1.0), 4.0 + spr, spr > 0.5 && streak < 0.05 && split < 0.05)), vec4f(col, alpha), vec4f(dir, streak, split));
}`;

  /* ------------------------------------------------------------ JS: state ---------------- */
  const S = {
    box: [1, 1, 1], inner: [0, 0, 0, 0, 0], innerT: 0, ten: Array.from({ length: 8 }, () => [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), nTen: 0, noTen: false,
    tens: Array.from({ length: 8 }, () => ({ dir: V.rand(), axis: V.rand(), r: Math.random(), ph: Math.random() * 6.28, g: 0 })),
    obst: Array.from({ length: 6 }, () => ({ dir: V.rand(), axis: V.rand(), r: Math.random() })),
    em: { slot: 0, clock: 0, beat: null, data: Array.from({ length: 8 }, () => [0, 0, 0, -1, 0, 1, 0, 0]) },
    dartBeat: null, dartTurn: 0,
    shp: { a: 0, b: 0, t: 1 }, seed: [Math.random() * 50, Math.random() * 50, Math.random() * 50],
    flowT: 0, flowMul: 1, flowSign: 1, shT: 0, warpT: 0, breathT: 0, iriT: 0, energyT: 0, spikeT: 0, spikeDT: 0, spikePS: 0, sparkT: 0, strobeT: 0,
    rotY: 0, burst: [0, 0, 0, 0], burstAge: 99, burstScale: 1,
    ripples: Array.from({ length: 12 }, () => [0, 0, 0, -1]), rippleAmp: new Array(12).fill(1), rippleSlot: 0,
    gather: { t: -1, type: 1, lastBar: null, alt: 1, e: 0 },
    pulses: Array.from({ length: 8 }, () => ({ o: [0, 0, 0], w: -100, n: [0, 1, 0], k: 0, d: 0 })), pulseSlot: 0, pulseBeat: null,
    balls: Array.from({ length: 6 }, () => ({ f: [0.31 + 0.13 * Math.random(), 0.27 + 0.11 * Math.random(), 0.23 + 0.17 * Math.random()], ph: [Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28], r: Math.random() })),
    blob: Array.from({ length: 6 }, () => [0, 0, 0, 0]),
    fl: Array.from({ length: 8 }, () => ({ dir: V.rand(), axis: V.rand(), off: V.rand(), obj: [0, 0, 0], sp: [0, 0, 0], init: false, inside: false, occ: 1, I: 0, drop: 0, col: [1, 1, 1], r: [0, 0, 0, 0, 0].map(Math.random), hue: Math.random() })),
    cluster: { dir: V.rand(), axis: V.rand() },
    vx: Array.from({ length: 8 }, () => ({ dir: V.rand(), axis: V.rand(), pos: [0, 0, 0], init: false, sign: Math.random() < 0.5 ? -1 : 1, r: Math.random() })),
    flowPts: Array.from({ length: 6 }, (_, i) => ({ dir: V.rand(), axis: V.rand(), sign: i % 2 ? -1 : 1 })),
    ptr: [0, 0, 0, 0], ptrV: [0, 0, 0], ptrN: [0, 1, 0], lastPtr: null, hoverHit: null,
    model: M4.ident(), view: M4.ident(), proj: null, camPos: [0, 0, 6],
    sh: [0, 0, 0, 1], donut: 0.28, nB: 0, shapeT: 0, safe: 1, def: [0, 0, 0, 0], warp: [0, 1, 0, 0], down: [0, -1, 0], breath: [0, 1, 0], breathPulse: 0,
    // relief, columns, kick, glitches
    landT: 0, morphT: 0, swellT: 0, realT: 0, stT: 0, turbT: 0, physClock: 0, shown: { sim: 0, morph: 0, swell: 0 },
    G: { stutter: null, scrub: null, slice: null, terrace: null, burst: null, scan: null, brk: null }, gBeat: null,
    rseed: [0, 0, 0, 0], nl: null, nlBar: null, newO: [0, 0, 0], settleT0: null,
    kickT0: -99, pendingBlast: false, blastNow: 0,
    shocks: Array.from({ length: 4 }, () => ({ t0: -1, o: [0, 0, 0] })), shockSlot: 0, shBeat: null, motionLive: false,
    // inside the shape
    laneT: 0, laneNT: 0, lanePulse: 0, voids: Array.from({ length: 6 }, (_, i) => ({ dir: i ? V.rand() : V.norm([0.05, 1, 0.1]), axis: V.rand(), pos: [0, 0, 0], init: false, r: Math.random() })),
    disc: [0.3, 0, 0, 0], fun: [0.03, 1.3, 1.6, 2, 0.7],
    volT: 0, shakeDir: [1, 0, 0], mask: new Float32Array(GRID_N * GRID_N * GRID_N), maskAt: -1, maskBox: 0,
    jets: [[0, -1, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0]].map((d) => ({ dir: d, axis: V.rand() })),
  };

  /* ------------------------------------------------------------ JS: the shape on the CPU (mirrors the kernel), for picking */
  const box = (x, y, z, bx, by, bz, r) => { const qx = Math.abs(x) - bx, qy = Math.abs(y) - by, qz = Math.abs(z) - bz;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r; };
  const sminJS = (a, b, k) => { const hh = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - hh * hh * k * 0.25; };
  function primJS(id, x, y, z, R) {
    if (id > 12.5) return box(x, y, z, S.fieldB[0], S.fieldB[1], S.fieldB[2], 0);
    if (id < 0.5) return Math.hypot(x, y, z) - R;
    if (id < 1.5) { const e = R * 1.35, lx = Math.max(Math.abs(x) - e, 0), lz = Math.max(Math.abs(z) - e, 0), lat = Math.hypot(lx, lz); return lat <= 0 ? Math.max(y, -y - 3 * R) : Math.hypot(lat, y); }   // plane: one face
    if (id < 2.5) return box(x, y, z, R * 0.8 * S.box[0], R * 0.8 * S.box[1], R * 0.8 * S.box[2], 0);
    if (id < 3.5) return Math.hypot(Math.hypot(x, y) - R * 0.85, z) - R * S.donut;
    if (id > 4.5 && id < 5.5) { const ro = 1.3 * R, ri = S.disc[0] * ro, r = Math.hypot(x, z), q = 1 - clampN((r - ri) / Math.max(ro - ri, 1e-3), 0, 1);
      const qx = Math.abs(r - 0.5 * (ri + ro)) - 0.5 * (ro - ri), qy = Math.abs(y + S.disc[3] * q * q * R) - 0.02 * R;
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0); }
    if (id > 5.5 && id < 6.5) { const zm = S.fun[4] * R, dep = Math.max(S.fun[2] * R, 1e-3), t = clampN((z - zm) / dep + 1, 0, 1), fr = (S.fun[0] + (S.fun[1] - S.fun[0]) * Math.pow(t, S.fun[3])) * R;
      return Math.max(Math.abs(Math.hypot(x, y) - fr) * 0.6, zm - dep - z, z - zm) - 0.012 * R; }
    const t = S.shapeT, sin = Math.sin;
    if (id < 4.5) { let d = 1e5; for (let i = 0; i < S.nB; i++) { const b = S.blob[i]; d = sminJS(d, Math.hypot(x - b[0], y - b[1], z - b[2]) - b[3], 0.45 * R); } return d; }
    if (id > 6.5 && id < 7.5) { const th = Math.atan2(z, x), Rm = R * (0.82 + 0.07 * sin(3 * th + t * 1.3));
      return (Math.hypot(Math.hypot(x, z) - Rm, y - R * 0.08 * sin(2 * th - t)) - R * 0.27 * (1 + 0.12 * sin(4 * th + t * 0.7))) * 0.8; }
    return Math.hypot(x, y, z) - R * 0.5;
  }
  function sdfJS(v) {
    let x = v[0], y = v[1], z = v[2];
    const Rr = S.sh[3], D = S.def, W = S.warp, dn = S.down;
    if (W[3] > 0.001) {
      const dd = x * dn[0] + y * dn[1] + z * dn[2], s = dd / Rr; const k = smooth01((s + 0.2) / 1.4);
      const sc = 1 + W[3] * 0.9 * Math.max(s, 0), nd = dd - W[3] * 0.45 * Rr * k * k;
      const px = x - dn[0] * dd, py = y - dn[1] * dd, pz = z - dn[2] * dd;
      x = dn[0] * nd + px * sc; y = dn[1] * nd + py * sc; z = dn[2] * nd + pz * sc;
    }
    y /= (1 + D[2]);
    const tp = Math.max(0.15, 1 + D[3] * y / Rr); x /= tp; z /= tp;
    if (Math.abs(D[0]) > 0.001) { const a = D[0] * y / Rr, c = Math.cos(a), s = Math.sin(a), nx = c * x + s * z, nz = -s * x + c * z; x = nx; z = nz; }
    if (Math.abs(D[1]) > 0.001) { const a = D[1] * x / Rr, c = Math.cos(a), s = Math.sin(a), nx = c * x + s * y, ny = -s * x + c * y; x = nx; y = ny; }
    if (W[0] > 0.001) {
      const qx = x * W[1], qy = y * W[1], qz = z * W[1], t = W[2], A = W[0];
      const ax = A * Math.sin(qy + t), ay = A * Math.sin(qz + t), az = A * Math.sin(qx + t);
      x += ax + A * 0.5 * Math.sin(qz * 2.13 + 1.7 - t * 1.31) + A * 0.25 * Math.sin(qy * 4.3 + t * 1.9);
      y += ay + A * 0.5 * Math.sin(qx * 2.13 + 0.3 - t * 1.31) + A * 0.25 * Math.sin(qz * 4.3 + t * 1.9);
      z += az + A * 0.5 * Math.sin(qy * 2.13 + 2.9 - t * 1.31) + A * 0.25 * Math.sin(qx * 4.3 + t * 1.9);
    }
    let d = primJS(S.sh[0], x, y, z, Rr);
    if (S.sh[2] > 0.001) d += (primJS(S.sh[1], x, y, z, Rr) - d) * S.sh[2];
    const b = S.breath;
    if (b[0] > 1e-5) {
      const qx = v[0] * b[1], qy = v[1] * b[1], qz = v[2] * b[1], t = b[2];
      d -= b[0] * 0.55 * (Math.sin(qx + t) * Math.sin(qy * 1.13 + t * 0.77) * Math.sin(qz * 0.91 - t * 1.09)
        + 0.5 * Math.sin((qx * 1.7 - qy * 1.3 + qz * 0.6) * 1.9 + t * 1.31) + 0.35 * Math.sin((-qx * 0.8 + qy * 1.1 + qz * 1.9) * 2.7 - t * 0.9));
    }
    if (!S.noTen) for (let k = 0; k < S.nTen; k++) {
      const seg = (a, b) => { const pa = [v[0] - a[0], v[1] - a[1], v[2] - a[2]], ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const h = Math.max(0, Math.min(1, (pa[0] * ba[0] + pa[1] * ba[1] + pa[2] * ba[2]) / Math.max(1e-6, ba[0] * ba[0] + ba[1] * ba[1] + ba[2] * ba[2])));
        return Math.hypot(pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h) - (a[3] + (b[3] - a[3]) * h); };
      const T = S.ten[k]; d = sminJS(d, Math.min(seg(T[0], T[1]), seg(T[1], T[2])), 0.1 * Rr);
    }
    if (S.inner[3] > 0.5) {
      const qx = v[0] - S.inner[0], qy = v[1] - S.inner[1], qz = v[2] - S.inner[2], r = S.inner[4];
      const di = S.inner[3] > 1.5 ? box(qx, qy, qz, r * 0.82, r * 0.82, r * 0.82, r * 0.08) : Math.hypot(qx, qy, qz) - r;
      d = Math.max(d, -di);
    }
    return d * S.safe;
  }
  function normalAt(p) { const d = sdfJS(p), e = 0.005;
    return V.norm([sdfJS([p[0] + e, p[1], p[2]]) - d, sdfJS([p[0], p[1] + e, p[2]]) - d, sdfJS([p[0], p[1], p[2] + e]) - d]); }
  function project(p) { for (let i = 0; i < 6; i++) { const d = sdfJS(p), n = normalAt(p); p = V.mad(p, n, -d); } return p; }
  function inward(s, n, d) { let q = s; for (let k = 0; k < 6; k++) { q = V.mad(s, n, -d); if (sdfJS(q) < -0.5 * d) return q; d *= 0.5; } return q; }
  const camLocal = () => M4.dirT(S.model, S.camPos);
  // sphere-trace the pointer ray against the shape, in the shape's own space
  function rayOf(ndc) { if (!S.proj) return null; const v = S.view, x = (ndc[0] + S.proj[8]) / S.proj[0], y = (ndc[1] + S.proj[9]) / S.proj[5];
    const dw = V.norm([v[0] * x + v[1] * y - v[2], v[4] * x + v[5] * y - v[6], v[8] * x + v[9] * y - v[10]]); return { o: camLocal(), d: M4.dirT(S.model, dw) }; }
  function pick(ndc, requireHit) {
    if (!S.proj) return null;
    const v = S.view, x = (ndc[0] + S.proj[8]) / S.proj[0], y = (ndc[1] + S.proj[9]) / S.proj[5];
    const dw = V.norm([v[0] * x + v[1] * y - v[2], v[4] * x + v[5] * y - v[6], v[8] * x + v[9] * y - v[10]]);
    const ro = camLocal(), rd = M4.dirT(S.model, dw), o = S.eo || [0, 0, 0], Rm = S.eR || M4.ident();   // (scene space; the shape is Emitter 1's, wherever it sits and however it is turned)
    const rl = V.sub(ro, o);
    if (S.fieldOn) { const nc = V.norm(rl), dn = V.dot(rd, nc); if (Math.abs(dn) > 1e-4) { const tp = -V.dot(rl, nc) / dn; if (tp > 0) return V.mad(ro, rd, tp); } }
    const rol = M4.dirT(Rm, rl), rdl = M4.dirT(Rm, rd);
    let t = 0;
    for (let i = 0; i < 96; i++) { const rp = V.mad(rol, rdl, t), d = sdfJS(rp); if (d < 0.004) return V.add(M4.dir(Rm, rp), o); t += d; if (t > 40) break; }
    return requireHit ? null : V.mad(ro, rd, Math.max(0, -V.dot(rl, rd)));
  }
  function easeK(kind, u) {                      // the ease curves forces and lights travel by: snap, smooth, ease out, overshoot, bounce
    u = Math.max(0, Math.min(1, u)); if (kind === 'snap') return u > 0 ? 1 : 0; if (kind === 'out') return 1 - Math.pow(1 - u, 3);
    if (kind === 'over') { const c1 = 1.70158, c3 = c1 + 1, w = u - 1; return 1 + c3 * w * w * w + c1 * w * w; }
    if (kind === 'bounce') { const n1 = 7.5625, d1 = 2.75; if (u < 1 / d1) return n1 * u * u; if (u < 2 / d1) { u -= 1.5 / d1; return n1 * u * u + 0.75; } if (u < 2.5 / d1) { u -= 2.25 / d1; return n1 * u * u + 0.9375; } u -= 2.625 / d1; return n1 * u * u + 0.984375; }
    return u * u * (3 - 2 * u);
  }
  function glideTo(o, tg, gl, dt) {               // a heavy body on a spring, easing after its target with a little overshoot
    const w0 = 0.9 + 26 * Math.pow(1 - gl, 2.2), zeta = 0.62;
    if (!o.gp) { o.gp = tg.slice(); o.gv = [0, 0, 0]; }
    const nst = Math.max(1, Math.ceil(dt * w0 / 0.25)), h = dt / nst;
    for (let q = 0; q < nst; q++) for (let a = 0; a < 3; a++) { o.gv[a] += (w0 * w0 * (tg[a] - o.gp[a]) - 2 * zeta * w0 * o.gv[a]) * h; o.gp[a] += o.gv[a] * h; }
    return o.gp.slice();
  }
  function drift(o, speed, dt, wobble) {          // turn a direction round an axis that itself wanders
    if (wobble > 0) o.axis = V.mad(o.axis, [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5], dt * wobble);
    o.axis = V.mad(o.axis, o.dir, -V.dot(o.axis, o.dir));
    if (V.dot(o.axis, o.axis) < 1e-6) o.axis = V.rand();
    o.axis = V.norm(o.axis);
    o.dir = V.norm(V.rot(o.dir, o.axis, speed * dt));
  }

  /* ------------------------------------------------------------ JS: triggers ------------- */
  function visiblePoint(spread) {                 // a random point on the surface, on the side facing you
    const c = V.norm(camLocal());
    return project(V.mul(V.norm(V.mad(c, [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5], spread)), S.sh[3] * 1.5));
  }
  function triggerBurst(p, power) { const c = p || [0, 0, 0]; fireLine(1, c); S.burst = [c[0], c[1], c[2], 1]; S.burstAge = 0; S.burstScale = power == null ? 1 : power; }
  /* line events: Slipstream's bursts (1) and ripples (2), six at a time, timed on the lines' own clock */
  function fireLine(kind, p) {
    if (!S.linesOn) return;
    const E = S.lnEv || (S.lnEv = { p: Array.from({ length: 6 }, () => [0, 0, 0]), t0: new Float64Array(6), kind: new Float64Array(6), ang: new Float64Array(6), next: 0 });
    const k = E.next; E.next = (k + 1) % 6;
    E.p[k] = [p[0], p[1], p[2]]; E.t0[k] = S.lnClock || 0; E.kind[k] = kind; E.ang[k] = Math.atan2(-p[2], p[0] + 1e-6) + (Math.random() - 0.5) * 1.2;
  }
  function triggerRipple(p, amp) {
    if (!p) p = visiblePoint(1.2);
    fireLine(2, p);
    S.ripples[S.rippleSlot] = [p[0], p[1], p[2], 0]; S.rippleAmp[S.rippleSlot] = amp == null ? 1 : amp;
    S.rippleSlot = (S.rippleSlot + 1) % 12;
  }
  /* ---- lightning: a jagged, branching path walked over the surface; the particles along it are picked out and glow ---- */
  const BOLT_MAX = 48, boltData = new Float32Array(BOLT_MAX * 2 * 4 * 2);      // row 0 this bolt, row 1 the last one
  const bolt = { t: -1, lead: 0.1, end: 1, life: 1, segs: 0, center: [0, 0, 0], rad: 0, maxO: 0.01, re: [], start: [0, 0, 0], tip: [0, 0, 0], jolted: true, inside: false, dirty: false, lastBeat: null };
  const prevBolt = { t: -1, lead: 0.1, segs: 0, center: [0, 0, 0], rad: 0 };
  const spreadTime = (v) => 0.015 * Math.pow(133, v);
  const smooth01 = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  const afterAmt = (P, t, lead) => { if (P.bafter <= 0.001 || t < lead) return 0; const a = (t - lead) / P.bafter; return a >= 1 ? 0 : smooth01((t - lead) / 0.12) * Math.pow(1 - a, 1.5); };
  function triggerStrike(P, p0) {
    const R = P.size, segs = [];
    if (bolt.t >= 0 && afterAmt(P, bolt.t, bolt.lead) + (bolt.t < bolt.lead + 0.15 ? 1 : 0) > 0) {     // the bolt in flight keeps glowing as the last bolt
      boltData.copyWithin(BOLT_MAX * 8, 0, BOLT_MAX * 8);
      prevBolt.t = bolt.t; prevBolt.lead = bolt.lead; prevBolt.segs = bolt.segs; prevBolt.center = bolt.center; prevBolt.rad = bolt.rad;
    }
    const start = p0 || visiblePoint(1.1), n0 = normalAt(start);
    const N = 16, stepLen = (0.35 + 2.6 * P.blen) * R / N, jag = P.bjag;
    const walk = (p, n, head, steps, len, o0, w) => {
      const nodes = []; let cur = p, nrm = n, hd = head;
      for (let i = 0; i < steps && segs.length < BOLT_MAX; i++) {
        hd = V.norm(V.mad(hd, nrm, -V.dot(hd, nrm)));
        hd = V.rot(hd, nrm, (Math.random() - 0.5) * 0.6 * jag);                     // the channel wanders
        const dir = V.rot(hd, nrm, (Math.random() - 0.5) * 2.6 * jag);              // each step zigzags off it
        const nx = project(V.mad(cur, dir, len * (0.6 + 0.8 * Math.random()))), nn = normalAt(nx);
        segs.push({ a: cur, b: nx, na: nrm, nb: nn, o: o0 + i / N, w });
        nodes.push({ p: nx, n: nn, h: hd, o: o0 + (i + 1) / N });
        cur = nx; nrm = nn;
      }
      return nodes;
    };
    let head = V.rand(); head = V.mad(head, n0, -V.dot(head, n0)); head = V.dot(head, head) < 1e-4 ? [1, 0, 0] : V.norm(head);
    const main = walk(start, n0, head, N, stepLen, 0, 1);
    const nb = Math.round(P.bbranch * 6);
    for (let b = 0; b < nb && segs.length < BOLT_MAX - 1 && main.length > 3; b++) {
      const nd = main[1 + Math.floor(Math.random() * (main.length - 3))];
      walk(nd.p, nd.n, V.rot(nd.h, nd.n, (Math.random() < 0.5 ? -1 : 1) * (0.4 + 0.6 * Math.random())), 3 + Math.floor(Math.random() * 3), stepLen * 0.7, nd.o, 0.55);
    }
    let place = P.bplace; if (place === 'mixed') place = ['surface', 'inside', 'outside'][Math.floor(Math.random() * 3)];
    const dep = P.bdepth, put = (q, n) => place === 'inside' ? inward(q, n, R * (0.12 + 0.6 * dep)) : place === 'outside' ? V.mad(q, n, R * (0.04 + 0.5 * dep)) : q;
    segs.forEach((g) => { g.a = put(g.a, g.na); g.b = put(g.b, g.nb); });
    bolt.inside = place === 'inside';
    let c = [0, 0, 0]; segs.forEach((g) => { c = V.add(V.add(c, g.a), g.b); }); c = V.mul(c, 1 / Math.max(1, segs.length * 2));
    let rad = 0;
    boltData.fill(0, 0, BOLT_MAX * 8);
    segs.forEach((g, i) => { boltData.set([g.a[0], g.a[1], g.a[2], g.o, g.b[0], g.b[1], g.b[2], g.w], i * 8); rad = Math.max(rad, V.len(V.sub(c, g.a)), V.len(V.sub(c, g.b))); });
    bolt.segs = segs.length; bolt.center = c; bolt.rad = rad; bolt.dirty = true;
    bolt.maxO = segs.reduce((m, g) => Math.max(m, g.o + 1 / N), 0.01);
    bolt.t = 0; bolt.lead = spreadTime(P.bspread) * (0.8 + 0.4 * Math.random());
    bolt.re = []; const nr = Math.floor(Math.random() * 3.3);
    for (let i = 0; i < nr; i++) bolt.re.push({ t: bolt.lead + 0.07 + Math.random() * 0.4, a: 0.45 + 0.5 * Math.random() });
    bolt.end = bolt.lead + 0.8; bolt.life = Math.max(bolt.end, bolt.lead + P.bafter);
    bolt.start = start; bolt.tip = main.length ? main[main.length - 1].p : start; bolt.jolted = false;
  }
  function boltEnv(t) {
    if (t < bolt.lead) return 0.45;
    let e = Math.exp(-(t - bolt.lead) * 16) + 0.12 * Math.exp(-(t - bolt.lead) * 4);
    for (const q of bolt.re) if (t >= q.t) e += q.a * Math.exp(-(t - q.t) * 20);
    return e * (1 - smooth01((t - bolt.end + 0.25) / 0.25));
  }
  /* ---- emitters: bursts of short-lived particles thrown from a spot on the shape ---- */
  function emitBurst(P) {
    const R = P.size, E = S.em; let q, n;
    const src = P.emfrom === 'forces' ? (S.forcePos || []) : P.emfrom === 'lights' ? (S.lightPos || []) : [];
    if (src.length) { q = src[Math.floor(Math.random() * src.length)]; n = V.norm(V.dot(q, q) > 1e-6 ? V.mad(V.norm(q), V.rand(), 0.6) : V.rand()); }   // thrown out from a force or a light
    else { q = project(V.mul(V.rand(), R * 1.6)); n = normalAt(q); }
    E.data[E.slot] = [q[0], q[1], q[2], E.clock, n[0], n[1], n[2], Math.random() * 10]; E.slot = (E.slot + 1) % 8;
  }
  function triggerGather(type) { S.gather.type = type; S.gather.t = 0; }
  function triggerPulse(P) {
    const n = Math.round(P.plpatches), Rr = P.size;
    for (let i = 0; i < n; i++) {
      const pl = S.pulses[S.pulseSlot]; S.pulseSlot = (S.pulseSlot + 1) % 8;
      if (P.pltype === 'impact') {
        if (P.plifrom === 'core') { pl.n = V.rand(); pl.o = [0, 0, 0]; pl.k = P.plicore === 'stop' ? 3 : 2; }
        else { const hit = project(V.mul(V.rand(), Rr * 1.6)); pl.n = V.norm(hit); pl.o = hit; pl.k = 1; }
        pl.w = Math.random() * 0.06; pl.d = 0;
        continue;
      }
      pl.k = 0;
      let o = project(V.mul(V.rand(), Rr * 1.6));
      const nrm = normalAt(o); pl.n = nrm;
      let frac = P.pldepth * (P.pldmode === 'mixed' ? Math.random() : 1);
      if (frac > 0.02) {
        let best = 0, bestF = 0;
        for (let t = 0.03 * Rr; t < 1.6 * Rr; t += 0.03 * Rr) { const f = sdfJS(V.mad(o, nrm, -t)); if (f < bestF) { bestF = f; best = t; } else if (f > bestF + 0.05 * Rr) break; }
        o = V.mad(o, nrm, -best * frac);
      } else frac = 0;
      const pre = frac > 0.05 && P.pllift > 0.001 ? 0.45 : 0;
      pl.o = o; pl.w = -pre + Math.random() * 0.06; if (pre === 0) pl.w = Math.max(0, pl.w);
      pl.d = frac;
    }
  }
  const stepSeconds = (P) => +P.gevery * 60 / (P.__tempo || 90);
  function startGlitch(k, dur) { S.G[k] = { t0: S.realT, dur, seed: Math.random() * 100, a: Math.random(), snap: { sim: S.shown.sim, morph: S.shown.morph, swell: S.shown.swell } }; }
  function fireGlitches(P, force) {
    const dur = Math.max(0.06, stepSeconds(P) * P.glen), ch = force ? 1 : P.gchance;
    const list = [['stutter', P.gstutter], ['scrub', P.gscrub], ['slice', P.gslice], ['terrace', P.gterrace], ['burst', P.gburst], ['scan', P.gscan], ['brk', P.gbreak]];
    let any = false;
    for (const [k, w] of list) if (w > 0.001 && Math.random() < w * ch) { startGlitch(k, k === 'scan' ? dur * 2 : dur); any = true; }
    if (force && !any) { const on2 = list.filter((x) => x[1] > 0.001); startGlitch(on2.length ? on2[Math.floor(Math.random() * on2.length)][0] : 'slice', dur); }
  }
  const env01 = (g) => g ? Math.max(0, 1 - (S.realT - g.t0) / g.dur) : 0;
  const live = (g) => g && S.realT - g.t0 < g.dur;
  function shockwave(at) { const s = S.shocks[S.shockSlot]; S.shockSlot = (S.shockSlot + 1) % 4; s.o = at || visiblePoint(1.4); s.t0 = S.physClock; }
  function kick(P) { S.kickT0 = S.realT; if (P.emfire === 'kick' && P.emcount > 0.005) emitBurst(P); if (P.blast > 0.001) S.pendingBlast = true; if (P.shfire === 'kick') shockwave();
    S.shakeDir = V.norm([Math.random() - 0.5, 0.4 * (Math.random() - 0.5), Math.random() - 0.5]); }
  function kickEnv(P) {
    const t = S.realT - S.kickT0;
    if (t < 0 || t > P.kdecay * 7 + 0.05) return [0, 0];
    const att = Math.min(1, t / 0.012), dec = Math.exp(-t / P.kdecay), osc = Math.cos(t * P.kringhz * Math.PI * 2);
    return [att * dec * (1 - P.kring + P.kring * Math.abs(osc)), att * dec * (1 - P.kring + P.kring * osc)];
  }
  /* the lens punch has its own envelope, without the kick's ring: snap (hits and fades), swell (eases in and out), or hold (slams, holds, cuts) */
  function lensEnv(P) {
    const t = S.realT - S.kickT0, len = Math.max(0.03, P.klenslen);
    if (!(S.kickT0 > -1e8) || t < 0 || t > len * 8) return 0;
    const x = t / len, sm = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
    if (P.klensshape === 'swell') return x < 0.35 ? sm(x / 0.35) : Math.exp(-(x - 0.35) * 2.2);
    if (P.klensshape === 'hold') return Math.min(1, t / 0.008) * (x < 1 ? 1 : Math.max(0, 1 - (x - 1) / 0.06));
    return Math.min(1, t / 0.008) * Math.exp(-x * 1.6);
  }
  function newRelief(P, engine) {
    if (S.nl) { S.rseed[0] = S.rseed[2]; S.rseed[1] = S.rseed[3]; }           // finish any change in progress
    S.rseed[2] = Math.random() * 600 - 300; S.rseed[3] = Math.random() * 600 - 300;
    S.nl = { t0: S.realT, dur: P.nlmode === 'cut' ? 0.0001 : P.nltime, mode: P.nlmode };
    if (P.settle > 0.001) { S.settleT0 = S.realT; if (engine) engine.resetFeedback(); }   // wipe the echoes: the new relief arrives clean
    S.newO = visiblePoint(1.0);
  }

  /* the colour of a light at a temperature (kelvin), brightest channel 1 */
  const kelvinRGB = (K) => { const t = K / 100; const r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332); const g = t <= 66 ? 99.47 * Math.log(t) - 161.1 : 288.1 * Math.pow(t - 60, -0.0755);
    const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5 * Math.log(t - 10) - 305.0; const c = [r, g, b].map((v) => Math.max(0, Math.min(255, v)) / 255), m = Math.max(...c); return c.map((v) => v / m); };
  const NULL_KIND = { off: 0, push: 1, pull: 2, swirl: 3, scatter: 4, orbit: 5, pulse: 6, void: 7, gravity: 8, wake: 9, drag: 10, rush: 11, ring: 12, disc: 13, clump: 14, shear: 15, bulge: 16, pinch: 17, twist: 18, bait: 19, predator: 20, paint: 21, lens: 22, part: 23, grab: 24 };
  const nullKinds = (P) => { let m = 0; const add = (t) => { const n = NULL_KIND[t]; if (n) m |= 1 << n; };
    [1, 2, 3, 4].forEach((j) => add(P['fn' + j + 'type'])); if (Math.round(P.flcount) > 0) add(P.flforce); return m; };
  const nullsOn = (P) => [1, 2, 3, 4].some((j) => P['fn' + j + 'type'] && P['fn' + j + 'type'] !== 'off' && (!['vortex', 'jet'].includes(P['fn' + j + 'type']) || P['fn' + j + 'ember'] > 0.001 || P['fn' + j + 'boost'] > 0.001 || P['fn' + j + 'spark'] > 0.001)) || (P.flforce && P.flforce !== 'off' && Math.round(P.flcount) > 0) || fnShield(P);
  const nullLights = (P) => [1, 2, 3, 4].reduce((a, j) => a + (P['fn' + j + 'type'] && P['fn' + j + 'type'] !== 'off' && P['fn' + j + 'light'] > 0.001 ? Math.round(P['fn' + j + 'copies'] || 1) : 0), 0);
  const forceLights = [];                             // the lights the forces carry, this frame (for lines and shafts)
  const popCast = (P) => P.popb > 0.001 && P.popglow > 0.001 && P.popcast > 0.001;   // a glowing second kind that lights its neighbours (through the light grid)
  const lgOn = (P) => P.lgshadow > 0.001 || P.lgao > 0.001 || P.lgbounce > 0.001 || !!globalThis.__IIglow;   // (glowing solids need the grid too)
  /* ------------------------------------------------------------ feature keys ------------- */
  const fnShield = (P) => [1, 2, 3, 4].some((j) => !['off', 'part', 'vortex', 'jet', undefined].includes(P['fn' + j + 'type']) && P['fn' + j + 'shield'] > 0.001) || (Math.round(P.flcount) > 0 && P.flshield > 0.001 && P.flforce !== 'part');
  const II_shem = (P, FTs) => P.shember > 0.001 && (+P.pmode === 6 || FTs.includes('part') || P.flforce === 'part' || fnShield(P));
  function features(P) {
    const a = S.shp.t >= 1 ? S.shp.b : S.shp.a, b = S.shp.b, has = (id) => a === id || b === id || +P.shape === id;
    const nL = Math.round(P.flcount), FTs = [1, 2, 3, 4].map((j) => P['fn' + j + 'type']), nV = FTs.includes('vortex') ? 1 : 0;
    const fld = +P.shape === 13, lane = P.lines > 0.001 && P.pin < 0.999 && !fld;
    const vol = P.fill > 0.001 && P.pin < 0.999 && P.lines < 0.999, flow = P.pin < 0.999 && P.fill < 0.999 && P.lines < 0.999;
    const relief = !fld && (P.lheight > 0.001 || P.swell > 0.001 || Math.abs(P.rise) > 0.001);
    const boltOn = P.bmode !== 'off' || bolt.t >= 0 || prevBolt.t >= 0 || P.bcrackle > 0.001;
    const sim = {
      blobs: has(4), disc: has(5), funnel: has(6), ring: has(7), ink: has(12), melt: P.melt > 0.001,
      deform: Math.abs(P.twist) > 0.001 || Math.abs(P.bend) > 0.001 || Math.abs(P.stretch) > 0.001 || Math.abs(P.taper) > 0.001,
      warp: P.warp > 0.001, breath: P.breath > 0.001, wind: P.wind > 0.001, hollow: P.hollow > 0.001,
      outPart: P.nouter > 0.001 ? ({ pinned: 1, flowing: 2 }[P.noparts] || 0) : 0, incoat: +P.inner > 0 ? ({ flowing: 1, pinned: 2 }[P.incoat] || 0) : 0,
      pinA: P.pin > 0.001 || (P.nouter > 0.001 && P.noparts === 'pinned') || (+P.inner > 0 && P.incoat === 'pinned'),
      flowA: flow || (!fld && P.nouter > 0.001 && P.noparts === 'flowing') || (!fld && +P.inner > 0 && P.incoat === 'flowing'), pinvol: P.pin > 0.001 && P.pinvol > 0.001 && +P.shape !== 13, nulls: nullsOn(P), fshield: fnShield(P), nk: nullKinds(P), field: +P.shape === 13,
      style: flow && !fld ? +P.fstyle : 0, cling: flow && !fld && P.cling * (1 - 0.85 * P.loosen) < 0.999, vort: (flow || vol || lane) && nV > 0, tornado: flow && !fld && nV > 0 && P.fnvheight > 0.001,
      lightpull: false,
      lane, ltrace: lane && P.lnfrom === 'traced', ltan: lane && P.lnfrom !== 'traced', lemit: lane && ((P.lnemit && P.lnemit !== 'off') || P.lnfrom === 'flow'), lthread: lane && P.lnthread > 0.001, lmote: Math.round(P.lnmotes) > 0,
      free: flow && !fld && (P.surfmode !== 'flow' || (P.nouter > 0.001 && P.outmode !== 'flow') || (P.popb > 0.001 && P.popact !== 'same')),
      bAct: flow && !fld && P.popb > 0.001 ? ({ smoke: 1, swarm: 2 }[P.popact] || 0) : 0,
      popsx: P.popb > 0.001 && (P.poprel === 'avoid' || P.poprel === 'hunt') && (P.fill < 0.999 || P.pin > 0.001),
      crowd: P.pin > 0.001 && +P.crowd > 0.001,
      even: flow && !fld && P.surfmode === 'flow' && P.life > 3.0 && P.immeven > 0.001,
      fsS: flow ? ({ flow: 0, smoke: 1, swarm: 2 }[P.surfmode] || 0) : 0, fsO: flow && P.nouter > 0.001 ? ({ flow: 0, smoke: 1, swarm: 2 }[P.outmode] || 0) : 0,
      vol, vmode: vol ? ((P.popb > 0.001 && P.popact !== 'same' && P.popact !== P.inmode) ? 2 : P.inmode === 'swarm' ? 1 : 0) : 0, pops: P.popb > 0.001, heat: P.heat > 0.001 || P.heatpulse > 0.001,
      jets: FTs.includes('jet'), lines: P.flline !== 'off' && nL + nullLights(P) > 1 && Math.abs(P.fllinepull) > 0.001,
      relief, layers: relief ? Math.round(P.layers) : 1, rwarp: relief && P.lwarp > 0.001, tmix: relief && P.tmix > 0.001, peaky: relief && P.peaky > 0.001,
      regions: relief && P.regions > 0.001, landmarks: relief && P.landmarks > 0.001,
      columns: !fld && P.columns > 0.001, colride: !fld && P.columns > 0.001 && (P.colride || 'flow') === 'flow' && P.lmode !== 'pinned', crust: !fld && P.spike > 0.001,
      lens: FTs.includes('lens') || (P.flforce === 'lens' && Math.round(P.flcount) > 0), obst: flow && !fld && FTs.includes('void'), rimcur: flow && !fld && P.currim === 'on', emit: P.emcount > 0.005, bolt: boltOn,
      tendril: Math.round(P.tncount) > 0, inner: +P.inner > 0,
      cloud: fld, veil: !fld && P.cldveil > 0.001, wt: P.weight > 0.001, air: P.air > 0.001, shield: +P.pmode === 6, shem: II_shem(P, FTs),
      jump: P.ftmode === 'jump' && !reduceMotion, pwall: !!P.__pwall, emitM: flow && !fld && P.femit === 1, flow3d: flow && !fld ? ((P.f3roll > 0.001 ? 1 : 0) | (Math.abs(P.f3shear) > 0.001 ? 2 : 0)) : 0,
    };
    const shade = { ofree: P.nouter > 0.001 && P.outmode !== 'flow', sdepth: P.shadow > 0.001 && !!globalThis.__IIsolids, glint: P.glint > 0.001, shem: II_shem(P, FTs), emitM: flow && !fld && P.femit === 1, field: fld, lane: lane || Math.round(P.lnmotes) > 0 || P.emcount > 0.005, bolt: boltOn, tendril: Math.round(P.tncount) > 0, inner: +P.inner > 0, shadow: P.shadow > 0.001, lights: nL + nullLights(P) > 0, nullemb: nullsOn(P) && ([1, 2, 3, 4].some((j) => P['fn' + j + 'type'] !== 'off' && (P['fn' + j + 'ember'] > 0.001 || P['fn' + j + 'boost'] > 0.001 || P['fn' + j + 'spark'] > 0.001)) || (P.flforce !== 'off' && (P.flfember > 0.001 || P.flfboost > 0.001 || P.flfspark > 0.001))), lgrid: lgOn(P), sqz: P.lmode !== 'lines' && P.lnedge > 0.001 && [1, 2, 3, 4].some((j) => P['fn' + j + 'type'] === 'void'), bounce: lgOn(P) && (P.lgbounce > 0.001 || popCast(P)), scat: P.scatter > 0.001, sky: P.skyamt > 0.001, core: P.coreI > 0.001, embers: P.embers > 0.001 && P.embglow > 0.001, lines: P.flline !== 'off' && nL + nullLights(P) > 1 && P.fllineglow > 0.001, iri: P.iri > 0.001, spark: P.sparkle > 0.001,
      motion: P.rgbsplit > 0.001 || P.streak > 0.001 || live(S.G.brk) ? 1 : 0, hollow: P.hollow > 0.001 };
    return { sim, shade };
  }
  const keyOf = (o) => Object.keys(o).map((k) => k + ':' + (+o[k])).join(',');

  /* ------------------------------------------------------------ per-frame update --------- */
  function update(env) {
    const P = env.P, U = UNI, dt = env.dt, rawDt = env.rawDt, beats = env.beats;
    const R = P.size, ms = P.mspeed, sdt = env.paused ? 0 : Math.min(rawDt, 0.25) * ms;
    // JUMP on the beat: each kick fast-forwards the flowing, smoke and swarm particles through Travel seconds of their own
    // motion, packed into Move time along the Ease curve; between kicks their time stands (almost) still
    S.jumpJ = 1;
    if (P.ftmode === 'jump' && !reduceMotion) {
      const n = Math.floor(beats / +P.ftevery), T = Math.max(0.02, P.ftjtime), k = P.ftjease;
      const E = (u) => { u = Math.max(0, Math.min(1, u)); return k === 'snap' ? (u > 0 ? 1 : 0) : k === 'linear' ? u : k === 'in' ? u * u * u : k === 'smooth' ? u * u * (3 - 2 * u) : 1 - Math.pow(1 - u, 3); };
      let t0 = S.jumpT || 0;
      if (S.jumpK !== n) { if (P.ftjseed === 'on' && S.jumpK != null) S.seed = [Math.random() * 50, Math.random() * 50, Math.random() * 50]; S.jumpK = n; t0 = 0; }
      S.jumpT = t0 + sdt;
      S.jumpJ = sdt > 0 ? P.ftjtravel * (E(S.jumpT / T) - E(t0 / T)) / sdt + P.ftjrest * 0.5 : 0;
    } else S.jumpK = null;
    U.v4('sJump', 0, S.jumpJ, P.ftjvary || 0, 0);
    // one burst and one ripple for everything: lines read the same controls, in Slipstream's units
    const LB = { str: 0.35 * P.bpow, speed: 1.6, life: 2.2, rh: P.rh * 1.67, rlen: P.rw * 2.27, rsp: P.rs * 0.75, rlife: 5, rglow: P.rglow * 2.5 };
    const out = { steps: [], blend: P.blend === 'add' ? 'add' : 'over', splitRad: 0 };

    /* settling after a new relief: 0 just after it, 1 once settled. Until then things move faster and look crisper. */
    let st = 1;
    if (S.settleT0 !== null) { const u = Math.min(1, (S.realT - S.settleT0) / P.settletime); st = smooth01(u); if (u >= 1) S.settleT0 = null; }
    const unsettled = P.settle * (1 - st), calm = 1 - unsettled;

    /* one camera: it orbits the subject; the subject can also turn on its own axis */
    const fov = P.cfov * Math.PI / 180, fit = Math.max(1, 0.95 / env.aspect);
    const camDist0 = 6.82 * fit * env.viewZ * Math.tan(16 * Math.PI / 180) / Math.tan(fov / 2) / P.zoom;
    /* a scripted move from this pose to an end pose, a slow sway, and a lean toward the pointer */
    if (!env.paused) S.camT = (S.camT || 0) + Math.min(rawDt, 0.25);
    let mv = 0;
    if (P.cmove > 0.01) { let k = (S.camT || 0) / P.cmove; k = P.cmping === 'on' ? 1 - Math.abs(1 - (k % 2)) : Math.min(1, k); mv = k * k * k * (k * (k * 6 - 15) + 10); }
    const mixP = (a, b) => a + (b - a) * mv, rad = Math.PI / 180, ptrN = env.pointer && env.pointer.hover ? env.pointer.ndc : [0, 0];
    { const k = Math.min(1, Math.min(rawDt, 0.25) * 2.5); S.camX = (S.camX || 0) + (ptrN[0] * 0.5 - (S.camX || 0)) * k; S.camY = (S.camY || 0) + (-ptrN[1] * 0.5 - (S.camY || 0)) * k; }
    const cclk = S.camT || 0;
    const az = mixP(P.corbit, P.cmorbit) * rad + Math.sin(cclk * 0.11) * P.csway * 0.2 + S.camX * P.cpar * 0.7;
    const ce = Math.max(-1.55, Math.min(1.55, mixP(P.celev, P.cmelev) * rad + Math.sin(cclk * 0.077 + 1) * P.csway * 0.11 - S.camY * P.cpar * 0.5));
    const camDist = mixP(camDist0, camDist0 * P.zoom / P.cmzoom);
    const sheetCam = P.caxis === 'sheet';        // Slipstream's camera: it swings round the axis across the sheet, and the far edge of the sheet is up
    const pch = Math.max(-1.45, Math.min(1.45, ce - Math.PI / 2));
    const camDir = sheetCam ? [Math.sin(az) * Math.cos(pch), Math.cos(az) * Math.cos(pch), -Math.sin(pch)] : [Math.sin(az) * Math.cos(ce), Math.sin(ce), Math.cos(az) * Math.cos(ce)];
    const camRight = [Math.cos(az), 0, -Math.sin(az)], camUp = V.cross(camDir, camRight);
    const fwd = [-Math.sin(az), 0, -Math.cos(az)];
    const target = V.mad(V.mad(V.mad([+P.ctx || 0, +P.cty || 0, +P.ctz || 0], camRight, P.cpanx || 0), [0, 1, 0], P.cpany || 0), fwd, -(P.cpanz || 0));   // the target: a point in the scene the camera looks at and orbits round
    S.camBase = camDist0 * P.zoom; S.camFov = fov;   // (the distance at zoom 1, for the panel's camera position)
    S.camPos = V.mad(target, camDir, camDist);
    let view = M4.lookAt(S.camPos, target, sheetCam ? [0, 0, -1] : [0, 1, 0]);
    { const kf = 1 - Math.exp(-Math.min(rawDt, 0.25) * 6), C = S.camV || (S.camV = { ok: false, y: 0, p: 0, d: 0, vy: 0, vp: 0, vd: 0 }), du = camDist / (Tracer.ZK * P.size);
      if (C.ok && rawDt > 0) { C.vy += ((az - C.y) / rawDt - C.vy) * kf; C.vp += ((ce - C.p) / rawDt - C.vp) * kf; C.vd += ((du - C.d) / rawDt - C.vd) * kf; }
      C.y = az; C.p = ce; C.d = du; C.ok = true; }
    if (Math.abs(P.croll) > 0.01) view = M4.mul(M4.rotZ(-P.croll * Math.PI / 180), view);
    S.view = view;
    S.proj = M4.persp(fov, env.aspect, 0.05, 100, 2 * env.viewX / env.W, -2 * env.viewY / env.H);
    if (!env.paused) S.rotY += dt * 0.05 * P.spin * ms;
    if (env.master) { const MS = env.master; S.view = view = MS.view; S.proj = MS.proj; S.camPos = MS.camPos; S.rotY = MS.rotY;   // one camera and one turn for every emitter
      S.seed = MS.seed; if (!S.flowSync) { S.flowT = MS.flowT; S.volT = MS.volT; S.flowSync = true; } }   // and one flow: emitters with the same flow settings move as one current
    S.model = M4.rotY(S.rotY);
    { const o = env.off || [0, 0, 0], w = M4.dir(S.model, o); S.model[12] = w[0]; S.model[13] = w[1]; S.model[14] = w[2]; U.v4('eOff', o[0], o[1], o[2], env.master ? 1 : 0);   // where this emitter sits
      const rt = env.rot || [0, 0, 0]; S.eR = M4.euler(rt[0], rt[1], rt[2]); S.eo = o.slice(); S.modelE = M4.mul(S.model, S.eR); U.m4('eRot', S.eR); }   // and how it is turned (S.model stays the scene's frame)
    const viewUp = [view[1], view[5], view[9]], viewRight = [view[0], view[4], view[8]];

    if (!S.started) { S.started = true; S.shp = { a: +P.shape, b: +P.shape, t: 1 }; }      // the first frame starts on its shape, with no morph
    if (!env.paused) {
      /* shape morph (held until a kernel that knows both shapes is ready) */
      if (+P.shape !== S.shp.b) { S.shp.a = S.shp.t >= 0.5 ? S.shp.b : S.shp.a; S.shp.b = +P.shape; S.shp.t = 0; }
      else if (S.shp.t >= 1) S.shp.a = S.shp.b;
      if (S.shp.t < 1 && env.ready) S.shp.t = Math.min(1, S.shp.t + dt / Math.max(0.05, P.morph));
      /* events: burst, ripples, collapse / spread */
      const edt = dt * ms;
      S.burstAge += edt; S.burst[3] = S.burstAge < 3 ? Math.exp(-S.burstAge * 4) : 0;
      S.ripples.forEach((r) => { if (r[3] >= 0) { r[3] += edt; if (r[3] * P.rs > 3.6 * R) r[3] = -1; } });
      if (P.rauto > 0 && Math.random() < P.rauto * edt) triggerRipple();
      if (P.bauto > 0 && Math.random() < P.bauto * edt) { const at = visiblePoint(1.2); triggerBurst(at, 1); if (P.lines > 0.001) shockwave(at); }
      S.linesOn = P.lines > 0.001 && P.pin < 0.999;
      const G = S.gather, rate = +P.gauto;
      if (rate > 0) { const bar = Math.floor(beats / (4 * rate));
        if (G.lastBar !== null && bar !== G.lastBar) triggerGather(P.gtype === 'alt' ? (G.alt = 3 - G.alt) : (P.gtype === 'spread' ? 2 : 1));
        G.lastBar = bar; } else G.lastBar = null;
      G.e = 0;
      if (G.t >= 0) { G.t += edt; const A = 0.35, H = P.ghold, Rl = 0.8, t = G.t;
        if (t < A) G.e = smooth01(t / A); else if (t < A + H) G.e = 1; else if (t < A + H + Rl) G.e = 1 - smooth01((t - A - H) / Rl); else G.t = -1; }
    }
    S.sh = [S.shp.t >= 1 ? S.shp.b : S.shp.a, S.shp.b, S.shp.t >= 1 ? 0 : smooth01(S.shp.t), R + S.breathPulse];

    /* living shapes and deformers */
    S.shT += sdt * P.shspeed; S.warpT += sdt * P.warpspeed; S.shapeT = S.shT;
    S.nB = Math.round(P.mbcount); const br = Math.cbrt(4 / S.nB);
    for (let i = 0; i < 6; i++) { const b = S.balls[i], t = S.shT;
      S.blob[i] = [0.5 * R * Math.sin(t * b.f[0] + b.ph[0]), 0.5 * R * Math.sin(t * b.f[1] + b.ph[1]), 0.5 * R * Math.sin(t * b.f[2] + b.ph[2]), R * (0.42 + 0.16 * b.r) * br];
      U.a4('sBlob', i, ...S.blob[i]); }
    S.down = M4.dirT(S.eR, M4.dirT(S.model, V.mul(viewUp, -1)));
    S.def = [P.twist, P.bend, P.stretch, P.taper];
    /* the box's own sizes, and a shape inside the shape */
    S.box = [P.bw / 1.5, P.bh / 1.5, P.bd / 1.5]; U.v4('sBox', S.box[0], S.box[1], S.box[2], 0);
    { /* the open field is the Cloud (shape 13): an oval of veils, thin from front to back */
      S.fieldB = [P.cldw * R, P.cldh * R, P.cldd * R]; S.fieldOn = +P.shape === 13;
      U.v4('fieldB', S.fieldB[0], S.fieldB[1], S.fieldB[2], 0.18);
      U.v4('fieldP', 0, 1, 0, 0);
      S.fieldCurl = 1;                                // (the wind itself is the one wind: set below, once the view is known)
      U.v4('cld', S.fieldOn ? 1 : 0, P.cldsharp, P.cldscale, P.cldwarp); U.v4('cld2', P.cldfloor, P.clddeep, 0, P.clddeepsz); U.v4('cld3', P.cldveil, P.cldseed, 0, 0);
      U.v4('wt', P.weight, P.sizemix, 0, 0); U.v4('drift', P.air, P.airdrift, P.airscale, P.airdrag);
      U.v4('shld', P.shfirm, P.shcush, P.shcore, P.shswirl); U.v4('shld2', P.shwake, P.shember, P.shreach, P.shglow);
      U.v4('glint', P.glint, P.glintsharp, P.glintspin, P.glintdark);
      U.v4('sol', Math.min(16384, Math.round(+P.solcount || 0)), P.solsize, P.solspread, P.solbig);
      U.v4('sol2', { mixed: 0, graphite: 1, chalk: 2, pearl: 3, metal: 4, glass: 5, chrome: 6, ceramic: 7, velvet: 8, all: 9, black: 10 }[P.solmat] || 0, P.solgloss, P.solspin, P.solgrip); U.v4('sol3', P.solspring, P.solinside, P.solweight, P.solrefl);
      U.v4('sol4', P.solglow, P.solgshare, P.solgrate, P.solglen); U.v3('sol5', hexRGB(P.solgCol), P.solgcast); U.v3('sol6', hexRGB(P.solCol), 0); U.v4('sol7', { flow: 1, drift: 2, own: 3 }[P.solmove] || 0, P.solmspeed ?? 1, P.solmrange ?? 1, P.solfollow ?? 1);
    }
    { const kind = +P.inner; S.innerT += sdt * P.inspeed;
      const ip = P.inmove === 'orbit' ? [Math.cos(S.innerT) * 0.34 * R, 0, Math.sin(S.innerT) * 0.34 * R] : P.inmove === 'bob' ? [0, Math.sin(S.innerT) * 0.4 * R, 0] : [0, 0, 0];
      S.inner = [ip[0], ip[1], ip[2], kind, P.insize * R]; U.v4('sInner', ip[0], ip[1], ip[2], P.insize * R); U.v4('sInner2', kind, 0, 0, 0); U.v4('inCoat', kind > 0 ? ({ flowing: 1, pinned: 2 }[P.incoat] || 0) : 0, P.incoatn, 0, 0); }
    /* tendrils: each rooted at a slowly wandering point, reaching out along the normal and swaying */
    { const nT = Math.round(P.tncount), t = S.shT; S.noTen = true;
      for (let i = 0; i < nT; i++) {
        const T = S.tens[i];
        drift(T, 0.06 * P.shspeed * (0.5 + T.r), sdt, 0.6);
        const a = project(V.mul(T.dir, R * 1.6)), n = normalAt(a);
        let t1 = V.cross([0, 1, 0], n); if (V.dot(t1, t1) < 1e-4) t1 = V.cross([1, 0, 0], n); t1 = V.norm(t1); const t2 = V.cross(n, t1);
        T.g += (1 - T.g) * Math.min(1, sdt * 0.8);
        const L = P.tnlen * R * (0.6 + 0.4 * Math.sin(t * 0.4 + T.ph)) * T.g, w = P.tnthick * R, k = S.ten[i];
        k[0] = [...V.mad(a, n, -0.05 * R), w];
        k[1] = [...V.mad(V.mad(a, n, L * 0.5), t1, L * 0.18 * Math.sin(t * 0.9 + T.ph)), w * 0.7];
        k[2] = [...V.mad(V.mad(V.mad(a, n, L), t1, L * 0.3 * Math.sin(t * 0.7 + T.ph * 2)), t2, L * 0.25 * Math.cos(t * 0.6 + T.ph)), w * 0.3];
        for (let j = 0; j < 3; j++) U.a4('sTen', i * 3 + j, ...k[j]);
      }
      for (let i = nT; i < 8; i++) S.tens[i].g = 0;
      S.noTen = false; S.nTen = nT; U.v4('sTenP', nT, 0, 0, 0); }
    /* obstacles the flow parts round, and the rim current */
    { const c = V.norm(camLocal()); U.v4('sCur', c[0], c[1], c[2], P.currim === 'on' ? P.curspeed : 0); U.v4('sCurP', Math.max(0.02, P.curw * R), 0, 0, 0); }
    const wA = P.warp * 0.25 * R, wF = P.warpsize / Math.max(R, 0.3);
    S.warp = [wA, wF, S.warpT, P.melt];
    S.safe = Math.max(0.3, 1 / (1 + Math.abs(P.twist) * 0.9 + Math.abs(P.bend) * 0.9 + wA * wF * 2.6 + Math.abs(P.taper) * 0.8 + P.melt * 0.8 + Math.max(0, -P.stretch) * 1.2));
    S.donut = P.dthick;
    S.disc = [P.dinner, P.dinflow, P.dswirl, P.dwell]; S.fun = [P.fthroat, 1.3, P.flen, P.fflare, P.fpos];
    U.v4('sDisc', ...S.disc); U.v4('sFun', P.fthroat, 1.3, P.flen, P.fflare); U.v4('sFun2', P.fpos, P.firis, P.firispos, P.firisw); U.v4('sFun3', P.fswirl, 0, 0, 0);
    const s = S.sh, mor = s[2] > 0.001, fa = s[0] > 9.5, fb = s[1] > 9.5;
    const fw = mor ? (fa ? 1 - s[2] : 0) + (fb ? s[2] : 0) : (fa ? 1 : 0);
    const ringW = mor ? (s[0] === 7 ? 1 - s[2] : 0) + (s[1] === 7 ? s[2] : 0) : (s[0] === 7 ? 1 : 0);

    /* breathing, crust, iridescence, wind */
    S.breathT += sdt * P.brspeed;
    S.breathPulse = P.brpulse > 0.001 ? P.brpulse * 0.07 * R * (0.5 - 0.5 * Math.cos(Math.PI * 2 * beats / 4)) : 0;
    S.breath = [P.breath * 0.18 * R, P.brfreq / Math.max(R, 0.3), S.breathT];
    {
      const mo = P.spikemotion, pl = P.spikepulse; let H = P.spike * 0.45 * R;
      if (mo === 'pulse') { const fr = ((beats / +P.spikerate) % 1 + 1) % 1; H *= 1 - pl + pl * Math.min(1, fr / 0.04) * Math.exp(-Math.max(0, fr - 0.04) * 3.5); }
      S.spikeT += sdt * P.spikespeed * 3; S.spikeDT += sdt * P.spikedrift * 0.5;
      U.v4('sSpike', H, P.spikedens * R, P.spikesharp, +P.spikestyle);
      U.v4('sSpikeB', P.spikevar, P.spikecover, S.spikeDT, P.spikelean);
      U.v4('sSpikeC', mo === 'wave' ? 2 : mo === 'pop' ? 3 : 0, S.spikeT, pl, +P.spikedir);
      S.spikePS += ((S.hoverHit ? 1 : 0) - S.spikePS) * 0.12;
      if (S.hoverHit) { U.set1('sSpikeP', 0, S.hoverHit[0]); U.set1('sSpikeP', 1, S.hoverHit[1]); U.set1('sSpikeP', 2, S.hoverHit[2]); }
      U.set1('sSpikeP', 3, Math.max(0.05, P.prad * 1.6));
      U.v4('sSpikeD', P.spikemag, P.spike > 0.001 ? P.spikeglow : 0, S.spikePS, P.spiketilt * 1.1);
      U.v4('sSpikeE', P.spikescatter, P.spikepatch, P.spikepsize, P.spikesizev);
      U.v3('sSpikeCol', hexRGB(P.spikeCol));
    }
    S.iriT += sdt * P.irispeed; S.energyT += sdt;
    U.v4('sIri', P.iri, 0, P.iribands / Math.max(R, 0.3), P.irilight);
    U.v4('sIriD', 250 + 500 * P.irithick, 120 + 60 * P.irithick, S.iriT, 0);
    let tail = P.melt > 0.001 ? 1.2 * R : 0;
    if (P.wind > 0.001) {                           // a direction on screen, turned into the shape's own space
      const a = P.winddir * Math.PI / 180, wd = M4.dirT(S.model, V.norm(V.mad(V.mul(viewRight, Math.cos(a)), viewUp, Math.sin(a)))), t = S.energyT;
      const gust = Math.max(0.15, 1 + P.windgust * (0.6 * Math.sin(t * 1.3) + 0.35 * Math.sin(t * 3.7 + 1) + 0.25 * Math.sin(t * 0.53 + 2)));
      U.v3('sWind', wd, P.wind * gust); U.v4('sWindP', P.windpeel, P.windtail * R, P.windgust); tail = P.windtail * R;
      U.v4('fieldW', wd[0] * P.wind * gust * 0.3, wd[1] * P.wind * gust * 0.3, wd[2] * P.wind * gust * 0.3, S.fieldCurl);
    } else { U.v4('sWind', 0, 0, 0, 0); U.v4('fieldW', 0, 0, 0, S.fieldCurl); }

    /* floating lights */
    const nL = Math.round(P.flcount), vv = P.flvar;
    if (nL > 0) {
      if (P.flmove === 'cluster') drift(S.cluster, P.flspeed * 0.35, sdt, 2);
      const cam = camLocal();
      var dartGo = -2;                                // on the beat: -1 all of them go, i only light i
      if (P.flmove === 'dart' && P.fldart === 'beat') { const bt = Math.floor(beats / +P.fldevery); if (S.dartBeat !== null && bt !== S.dartBeat) dartGo = P.fldturn === 'turn' ? (S.dartTurn++ % Math.max(1, nL)) : -1; S.dartBeat = bt; }
      else S.dartBeat = null;
      for (let i = 0; i < nL; i++) {
        const L = S.fl[i], r = L.r, sp = P.flspeed * (1 + vv * (r[0] - 0.5) * 1.2);
        if (P.flmove === 'orbit') {                   // each round its own tipped orbit (tilt and squash from the panel)
          const tl = P.flptilt * Math.PI / 180, hd = r[3] * 6.2832, ax = [Math.sin(tl) * Math.cos(hd), Math.cos(tl), Math.sin(tl) * Math.sin(hd)];
          const e1 = V.norm(V.cross(ax, Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), e2 = V.cross(ax, e1);
          L.oang = (L.oang == null ? r[0] * 6.2832 : L.oang) + sp * 0.9 * sdt;
          L.dir = V.norm(V.add(V.mul(e1, Math.cos(L.oang)), V.mul(e2, Math.sin(L.oang) * (1 - P.flpell))));
        }
        else if (P.flmove === 'cluster') {
          L.off = V.mad(L.off, S.cluster.dir, -V.dot(L.off, S.cluster.dir));
          if (V.dot(L.off, L.off) < 1e-6) L.off = V.rand();
          L.off = V.rot(V.norm(L.off), S.cluster.dir, sp * 0.6 * sdt);
          L.dir = V.norm(V.mad(S.cluster.dir, L.off, 0.25 + 0.3 * r[1]));
        } else if (P.flmove === 'dart') {             // holds still, then darts somewhere new: after its own rest, or on the beat
          const go = () => { L.dFrom = (L.edir || L.dir).slice(); L.dir = V.norm(V.mad(L.dir, V.rand(), 1.2)); L.mt = 0; };
          if (P.fldart === 'beat') { if (dartGo === -1 || dartGo === i) go(); }
          else { L.dartT = (L.dartT || 0) - sdt * Math.max(sp, 0.05);
            if (L.dartT <= 0) { go(); L.dartT = 0.25 + 1.1 * Math.random(); } }
          if (!L.dFrom) { L.dFrom = L.dir.slice(); L.mt = 9; }
          L.mt += sdt; const e = easeK(P.flease, L.mt / Math.max(0.05, P.fletime));
          L.edir = V.norm(V.add(L.dFrom, V.mul(V.sub(L.dir, L.dFrom), e)));
        } else { drift(L, sp * 0.6 * (1 + P.flrough * 0.8), sdt, 3 + 30 * P.flrough);   // rough: the wandering axis jerks about, and the light with it
          if (P.flrough > 0.001) L.dir = V.norm(V.mad(L.dir, V.rand(), P.flrough * sdt * 1.8 * Math.max(sp, 0.2))); }
        let place = P.flplace; if (place === 'mixed') place = P.nouter > 0.001 ? (r[4] < 0.25 ? 'inside' : r[4] < 0.5 ? 'surface' : r[4] < 0.75 ? 'outside' : 'outer') : r[4] < 0.34 ? 'inside' : r[4] < 0.67 ? 'surface' : 'outside';
        const sfc = project(V.mul(P.flmove === 'dart' && L.edir ? L.edir : L.dir, R * 1.6)), nn = normalAt(sfc), jit = 0.5 + vv * (r[1] - 0.5);
        L.sp = sfc;
        const tg = place === 'inside' ? inward(sfc, nn, R * P.fldepth * (0.6 + 0.8 * jit)) : V.mad(sfc, nn, place === 'surface' ? R * (0.05 + 0.1 * jit) : place === 'outer' ? R * (P.nomin + (P.nomax - P.nomin) * jit) : R * (0.3 + 0.55 * jit));   // (outer: among the outer layer)
        if (!L.init) { L.obj = tg; L.init = true; L.gp = null; }
        else if (P.flglide > 0.001) L.obj = glideTo(L, tg, P.flglide, sdt);
        else { L.gp = null; L.obj = P.flmove === 'dart' ? tg : V.lerp(L.obj, tg, Math.min(1, sdt * 4)); }   // (a dart eases by its own curve)
        L.inside = sdfJS(L.obj) < 0;
        let I = P.flint * (1 + vv * (r[2] - 0.5) * 1.2);
        I *= 1 - P.fldrift * 0.85 * (0.5 + 0.5 * Math.sin(S.energyT * (0.3 + 0.5 * r[3]) + r[0] * 20));
        if (P.flflicker > 0.001) {
          if (Math.random() < P.flflicker * sdt * 4) L.drop = 1;
          L.drop *= Math.exp(-sdt * 14);
          const ph = r[3] * 30, n = 0.5 + 0.5 * (0.5 * Math.sin(S.energyT * 13.1 + ph) + 0.3 * Math.sin(S.energyT * 23.7 + ph * 2) + 0.2 * Math.sin(S.energyT * 7.3 + ph * 3));
          I *= Math.max(0, 1 - P.flflicker * (0.55 * (1 - n) + 0.45 * L.drop));
        }
        // strobe: each light flashes and dies away, at random or on the beat. Its own strobe first; else the main strobe, when it flashes these too
        const own = P.flstrobe && P.flstrobe !== 'off', smode = own ? P.flstrobe : (P.lstrobe !== 'off' && P.lstarget !== 'key' ? P.lstrobe : 'off');
        if (!reduceMotion && smode !== 'off') {
          const rate = own ? P.flsrate : P.lsrate, every = +(own ? P.flsevery : P.lsevery), dk = own ? 3.6 / Math.max(0.03, P.flslen) : 12, rz = (own ? P.flsrand : P.lsrand) || 0;
          if (smode === 'free') { L.sAge = (L.sAge == null ? 9 : L.sAge) + sdt;
            if (L.sAge > (L.sWait || 0)) { L.sAge = 0; L.sWait = -Math.log(1 - Math.random() * 0.999) / Math.max(0.05, rate); L.sAmp = 1 - rz * 0.7 * Math.random(); L.sLen = 1 + rz * (Math.random() * 2 - 1) * 0.6; }
            I *= Math.exp(-L.sAge * dk * 1.33 / (L.sLen || 1)) * (L.sAmp == null ? 1 : L.sAmp); }
          else {   // on the beat; randomness makes each light's flashes come late, vary in strength and length, and sometimes skip
            const x = beats / every + Math.floor(r[3] * 4) / 4 * P.flsstag, n = Math.floor(x), f = x - n, h = (k) => { const y = Math.sin(n * 12.9898 + i * 39.346 + k * 78.233) * 43758.5453; return y - Math.floor(y); };
            const d = rz * h(1) * 0.5, skip = h(2) < rz * 0.45, fa = skip ? f + 1 : f >= d ? f - d : f + 1;
            I *= Math.exp(-fa * dk * 0.75 * (own ? every : 1) / (1 + rz * (h(3) * 2 - 1) * 0.6)) * (1 - rz * 0.6 * h(4)); }
        }
        L.I = Math.max(0, I);
        let occ = L.inside; const toCam = V.sub(cam, L.obj), dist = V.len(toCam), dv = V.mul(toCam, 1 / dist);
        for (let k = 0, t = 0.03 * R; !occ && k < 40 && t < dist; k++) { const d = sdfJS(V.mad(L.obj, dv, t)); if (d < -0.002) occ = true; t += Math.max(Math.abs(d), 0.02 * R); }
        L.occ += ((occ ? Math.max(0.25, P.fill * (1 - P.pin)) : 1) - L.occ) * Math.min(1, sdt * 10);   // a shape filled from inside is see-through
        L.col = P.flcolmode === 'random' ? hsl(L.hue, 0.85, 0.6) : P.flcolmode === 'gradient' ? V.lerp(hexRGB(P.fl1), hexRGB(P.fl2), nL > 1 ? i / (nL - 1) : 0) : P.flcolmode === 'palette' ? V.lerp(hexRGB(P.fl1), hexRGB(P.fl2), (i % 2) * (1 - vv) + r[1] * vv) : hexRGB(P.fl1);
      }
    }
    for (let i = nL; i < 8; i++) S.fl[i].init = false;

    /* on lines: lanes, turbulence, voids, pulses, threads, motes */
    const laneK = P.lnspeed * (P.lnfrom === 'traced' ? 0.05 / (TRACE_W * P.lnlen) : 0.08);   // how far the lanes' clock runs in a second
    { const M = env.master || S, kt = M.realT - M.kickT0, fall = Math.max(0.03, +P.lnsurgefall || 0.4);   // tempo surge: the kick hurls the flow on, then it coasts back
      const surge = (+P.lnsurge || 0) > 0.001 && M.kickT0 > -1e8 && kt >= 0 && kt < fall * 8 && !reduceMotion ? P.lnsurge * (1 - Math.pow(1 - Math.min(1, kt / 0.03), 2)) * Math.exp(-Math.max(0, kt - 0.03) / fall) : 0;
      S.tideT = (S.tideT || 0) + sdt;                  // tide: the flow slows, turns and comes back
      const tide = (+P.lntide || 0) > 0.001 ? 1 - P.lntide + P.lntide * Math.cos(Math.PI * 2 * S.tideT / Math.max(0.5, +P.lntideper || 8)) : 1;
      const lt0 = S.laneT; S.laneT += sdt * laneK * tide * (1 + surge);
      { const em = P.lnemit || 'off', flowL = P.lnfrom === 'flow', every = Math.max(0.25, +P.lneevery || 1), bi = Math.floor(beats / every);   // emitted onto the lines, and flow lines
        S.lnET = (S.lnET || 0) + sdt; if (S.lnBI !== bi) { S.lnBI = bi; S.lnB0 = S.lnET; }
        const md = em === 'steady' ? 1 : em === 'beat' ? 2 : em === 'both' ? 3 : flowL ? 4 : 0;
        U.v4('lEmit', md, Math.max(0.05, +P.lnelife || 4), +P.lnerate || 0.6, P.lneborn === 'any' ? 1 : 0);
        U.v4('lEmit2', S.laneT - lt0, +P.lnefade || 0.15, +P.lneaccel || 0, +P.lneburst || 0.3);
        if (em === 'build') {                          // build-up: each wave is a block of the pool; the waves' release times kept for the GPU
          const M = Math.max(2, Math.min(64, Math.round(1 / Math.max(0.016, +P.lneburst || 0.1))));
          if (!S.emW || S.emW.M !== M || S.emW.n !== env.count) S.emW = { M, n: env.count, K: 0, T: new Float32Array(64), bi: null, tAcc: 0 };
          const W = S.emW; let fire = false;
          if (P.lnewhen === 'rate') { W.tAcc += sdt * Math.max(0.01, +P.lnewrate || 1); if (W.K === 0 || W.tAcc >= 1) { W.tAcc = W.K === 0 ? 0 : W.tAcc % 1; fire = true; } }
          else { if (W.bi !== bi) { W.bi = bi; fire = true; } }
          if (fire && !env.paused) { W.T[W.K % 64] = S.lnET; W.K++; if (W.K > 64 * 4096) W.K -= 64 * 2048; }
          for (let q = 0; q < 16; q++) U.a4('lEmT', q, W.T[q * 4], W.T[q * 4 + 1], W.T[q * 4 + 2], W.T[q * 4 + 3]);
          U.v4('lEmit', 5, Math.max(0.05, +P.lnelife || 4), 1, P.lnetip === 'fade' ? 0 : 1);
          U.v4('lEmit3', S.lnET, W.K, M, 0);
        } else U.v4('lEmit3', S.lnET, S.lnET - (S.lnB0 || 0), (S.lnBI || 0) % 4096, 0);
        S.lvT = (S.lvT || 0) + sdt;
        U.v4('lLineV', +P.lnlinevar || 0, +P.lnlinedrift || 0, +P.lnetipslow || 0, S.lvT);
        U.v4('lFount', P.lnfrom === 'fountain' ? 1 : 0, P.lnfh == null ? 1.6 : +P.lnfh, (P.lnfspread == null ? 70 : +P.lnfspread) * Math.PI / 180, P.lnfcurl == null ? 1 : +P.lnfcurl);
        U.v4('lFount2', Math.max(1, Math.round(P.lnfplumes == null ? 5 : +P.lnfplumes)), (P.lnfpw == null ? 30 : +P.lnfpw) * Math.PI / 180, P.lnfdepth == null ? 0.3 : +P.lnfdepth, P.lnfsway == null ? 0.5 : +P.lnfsway);
        S.lnEvoT = (S.lnEvoT || 0) + sdt * (P.lnevolve == null ? 1 : +P.lnevolve) * 6;
        U.v4('lFlowM', flowL ? 1 : 0, (+P.lnspeed || 1) * 0.35, S.lnEvoT, 0); }
      // stop and go: on the beat, or at its own rate (the beat's pace measured from the beat clock)
      if (S.lastBeats != null && sdt > 1e-4 && beats >= S.lastBeats) S.bps = (S.bps || 2) * 0.95 + Math.min(8, Math.max(0.2, (beats - S.lastBeats) / sdt)) * 0.05; S.bps = S.bps || 2; S.lastBeats = beats;
      const cyc = P.lnstopsync === 'beat' ? Math.max(0.25, +P.lnstopevery || 1) / S.bps : 1 / Math.max(0.05, +P.lnstoprate || 1);   // seconds a cycle lasts
      S.stopT = (S.stopT || 0) + sdt / cyc; const stT = P.lnstopsync === 'beat' ? beats / Math.max(0.25, +P.lnstopevery || 1) : S.stopT;
      U.v4('lStop', stT, (+P.lnstop || 0) > 0.001 && !reduceMotion ? laneK * tide * cyc : 0, 1 - 0.92 * (+P.lnstop || 0), +P.lnstopstag || 0);
      S.periT = (S.periT || 0) + sdt * (+P.lnperisp || 0) * 0.5;
      U.v4('lPeri', reduceMotion ? 0 : Math.min(0.95, +P.lnperi || 0), Math.round(+P.lnperin || 4), S.periT, +P.lnperistag || 0); } S.laneNT += sdt * P.lndrift * 0.12; S.lanePulse += sdt * P.lnpulsesp * 0.3;
    const traced = P.lnfrom === 'traced' && P.lines > 0.001 && P.pin < 0.999;
    if (traced) { const tr = Tracer.tick(P, sdt, env.engine); S.traceL = tr.L; U.v4('lTrace', 1, tr.L, tr.S, tr.clock); U.v4('lTrace2', TRACE_W, Tracer.ZK, 0, 0); }
    else U.v4('lTrace', 0, 1, 2, 0);
    U.v4('lLine', P.lines, traced ? S.traceL : Math.max(4, Math.round(P.lncount)), P.lnorder, P.lndepth);
    U.v4('lFlow', S.laneT, P.lnspeedv, P.lndir * Math.PI / 180, P.lnlen);
    U.v4('lTurb', P.lnturb, P.lnscale, P.lnbundle, S.laneNT); U.v4('lTurb2', P.lnwave, P.lnwscale, 0, P.lnlag);
    U.v4('lLag', P.lnlagv, P.lnwhip, P.lnscatter, P.lnwidth);
    U.v4('lLook', P.lnineq, P.lncontrast, P.lnclump, P.lnclumps); U.v4('lLook2', P.lntwinkle, P.lnedge, P.lnhi, P.lnlit);
    const lin = P.tone === 'film' ? (h) => hexRGB(h).map((v) => Math.pow(v, 2.2)) : hexRGB;      // film works in linear light
    U.a4('lCol', 0, ...lin(P.lnDeep), +P.lncolmode); U.a4('lCol', 1, ...lin(P.lnMid), P.lncon); U.a4('lCol', 2, ...lin(P.lnBright), P.lnoff + (S.lnClock || 0) * P.lncycle);
    U.v3('lSpark', lin(P.lnSpark), P.lnjit); U.v4('pCol', +P.pcolmode, 0, 0, 0);
    U.v4('lPulse', P.lnpulse, P.lnpulsen, S.lanePulse, P.lnpulsew); U.v4('lPulse2', P.lnpulsesync, P.lnpulsetint); U.v3('lPulseCol', lin(P.lnPulseCol));
    U.v4('lShed', P.lnshed, P.lnsheddist, P.lnshedwob, P.lnshedx);
    const nVd = Math.round(P.lvcount);
    for (let i = 0; i < 6; i++) {
      const X = S.voids[i];
      if (i >= nVd || traced) { X.init = false; U.a4('lVoid', i, 0, 0, 0, 0); continue; }     // (traced lines have their voids in the tracer's own field)
      drift(X, P.lvdrift * 0.25 * (0.6 + 0.8 * X.r), sdt, 1.5);
      const tg = +P.shape === 1 ? project([X.dir[0] * 1.1 * R, R, X.dir[2] * 1.1 * R]) : project(V.mul(X.dir, R * 1.6));   // on the sheet, voids keep to its top face
      if (!X.init) { X.pos = tg; X.init = true; } else X.pos = V.lerp(X.pos, tg, Math.min(1, sdt * 4));
      U.a4('lVoid', i, X.pos[0], X.pos[1], X.pos[2], P.lvsize * R * (1 + P.lvvar * (X.r - 0.5) * 1.4));
    }
    U.a4('lVoid', 6, 0, 0, 0, 0);
    S.lvPtr = (S.lvPtr || 0) + (((env.pointer.hover && !env.pointer.dragging) ? P.lvptr : 0) - (S.lvPtr || 0)) * (1 - Math.exp(-Math.min(rawDt, 0.25) * 4));   // the pointer's void opens and closes softly
    U.a4('lVoid', 7, 0, 0, 0, 0);
    U.v4('lPtr', S.ptr[0], S.ptr[1], S.ptr[2], S.lvPtr > 0.004 ? S.lvPtr * R : 0);
    { /* the lines' own clock, their drawing-in, and their bursts and ripples */
      const was = S.lnWas; S.lnWas = P.lines > 0.001;
      S.lnClock = (S.lnClock || 0) + sdt; if (S.lnWas && !was) S.lnT0 = S.lnClock;
      const since = S.lnClock - (S.lnT0 || 0), unit = Tracer.ZK * R;
      S.lnUnit = unit;
      U.v4('lRef', P.lnlit < 0.001 ? 1 : 0, unit, P.lnfog, P.lnintro > 0.01 ? 1 - Math.pow(1 - Math.min(1, since / P.lnintro), 1.6) : 1);
      U.v4('lRef2', camDist, P.psize, P.popac * 720000 / Math.max(1, env.count * (1 - P.pin) * P.lines), 0);
      U.v4('lBurstP', LB.str, LB.speed, LB.life, P.lnflash); U.v4('lRipP', LB.rh, LB.rlen, LB.rsp, LB.rlife); U.v4('lMisc', LB.rglow, S.lnClock, Math.max(0.05, (P.lnwave * 0.3 + P.lndepth) / Tracer.ZK + LB.rh), 0);
      const E = S.lnEv;
      for (let k = 0; k < 6; k++) {
        if (E && E.kind[k] && S.lnClock - E.t0[k] > (E.kind[k] === 1 ? Math.max(LB.life, LB.life * 1.6) : LB.rlife)) E.kind[k] = 0;
        if (E && E.kind[k]) { U.a4('lEv', k, E.p[k][0], E.p[k][1], E.p[k][2], E.t0[k]); U.a4('lEvK', k, E.kind[k], 0, 0, 0); } else U.a4('lEvK', k, 0, 0, 0, 0);
      }
    }
    const nOnLines = Math.max(1, env.count * (1 - P.pin) * P.lines);
    U.v4('lVoid2', P.lvplane === 'surface' ? 1 : 0, 0, 0, 0);
    U.v4('lVoidP', P.lvmode === 'lens' && P.lnfrom !== 'traced' ? Math.max(0.01, (+P.lvlens || 1) * 1.5) : 0, P.lvpush, P.lnthread > 0.001 ? Math.min(0.8, P.lnthreadn * 1000 / nOnLines) : 0, P.lnthreadreach * R);
    U.v4('lThread', P.lnthread, Math.round(P.lnthreadhop), Math.round(P.lnmotes), P.lnmoteop); U.v4('lMote', P.lnmotesize, P.lnmotedrift, P.lnflash, P.rglow);

    /* inside the shape: the grid, smoke, swarm, two kinds, heat */
    S.volT += sdt * (P.inmode === 'swarm' ? 1 : P.smkspeed) * S.jumpJ;
    const box = Math.max(1.45 * R * (1 + Math.max(0, P.stretch)) * Math.max(1, S.box[0], S.box[1], S.box[2]), S.fieldOn ? Math.max(...S.fieldB) * 1.03 : 0), nIn = Math.max(1, env.count * (1 - P.pin) * (1 - P.lines) * P.fill);
    U.v4('vGrid', box, GRID_N * GRID_N * GRID_N * 4.19 * R * R * R / (8 * box * box * box) / nIn, 1 / GRID_N, 3 * box / GRID_N);
    U.v4('vFill', P.fill, P.wallb, P.wallgrip, P.inform);
    { /* the free grid and bands: the surface and outer layer moving as smoke or a swarm */
      const bOv = P.popb > 0.001 && P.popact !== 'same', sFree = P.surfmode !== 'flow' || (P.life > 3.0 && P.immeven > 0.001) || bOv, oFree = P.nouter > 0.001 && (P.outmode !== 'flow' || bOv);
      const oLo = Math.min(P.nomin, P.nomax) * R, oHi0 = Math.max(P.nomin, P.nomax) * R, oMid = (oLo + oHi0) / 2, oHw = Math.max((oHi0 - oLo) / 2, 0.08 * R);
      const sHi = Math.max(0.03, P.fsthick) * R;
      U.v4('vFree', -0.03 * R, sHi, oMid - oHw, oMid + oHw);
      const box1 = 1.45 * R * (1 + Math.max(0, P.stretch)) * Math.max(1, S.box[0], S.box[1], S.box[2]) + (oFree ? oMid + oHw : sFree ? sHi : 0);
      const nBase = env.count * (1 - P.pin) * (1 - P.lines) * (1 - P.fill), nS = sFree ? nBase * (1 - P.nouter) : 0, nO = oFree ? nBase * P.nouter : 0;
      const cell = 2 * box1 / GRID_N, area = 4 * Math.PI * R * R;
      const vS = sFree ? area * Math.max(sHi + 0.03 * R, cell) : 0, vO = oFree ? 4 / 3 * Math.PI * (Math.pow(R + oMid + oHw, 3) - Math.pow(R + Math.max(0, oMid - oHw), 3)) : 0;
      const perCell = Math.max(1e-3, (nS + nO) / Math.max(1, (vS + vO) / (cell * cell * cell)));
      const kb = Math.max(box1, S.fieldOn ? Math.max(...S.fieldB) * 1.03 : 0, 1.45 * R * (1 + Math.max(0, P.stretch)) * Math.max(1, S.box[0], S.box[1], S.box[2]) + (P.nouter > 0.001 ? oMid + oHw : 0.15 * R));
      const cK = 2 * kb / GRID_N, nK = Math.max(1, env.count * (1 - (P.pin < 0.999 ? P.fill * (1 - P.pin) : 0)) * (1 - P.lines));
      const vK = S.fieldOn ? 8 * S.fieldB[0] * S.fieldB[1] * S.fieldB[2] * 0.35 : area * Math.max(1.5 * cK, P.nouter > 0.001 ? oMid + oHw : 0.06 * R);
      const crowdOn = P.pin > 0.001 && +P.crowd > 0.001, kb2 = crowdOn ? Math.max(kb, R * (1 + Math.min(+P.maxd || 0, 2)) * 1.05) : kb, cK2 = 2 * kb2 / GRID_N;   // (pushed grains travel up to Max distance: the grid reaches that far)
      const wK = 1 / Math.max(1e-3, nK / Math.max(1, vK / (cK2 * cK2 * cK2)));
      U.v4('vGrid2', box1, 1 / perCell, kb2, wK);
      { const nP = Math.max(1, env.count * P.pin), vP = P.pinvol > 0.001 ? 4.19 * R * R * R : area * 1.5 * cK2;
        U.v4('vCrowd', crowdOn ? +P.crowd : 0, 1 / (wK * Math.max(1e-3, nP / Math.max(1, vP / (cK2 * cK2 * cK2)))), 0, 0); }
    }
    if (P.fill > 0.001 && P.pin < 0.999) {            // which cells of the grid are inside the shape: all of them once, then an eighth a frame
      const N = GRID_N, all = S.maskAt < 0 || Math.abs(S.maskBox - box) > 1e-4, n0 = all ? 0 : S.maskAt, n1 = all ? N * N * N : n0 + N * N * N / 8, cell = 2 * box / N;
      for (let j = n0; j < n1; j++) { const c = j % (N * N * N), x = c % N, y = (c / N | 0) % N, z = c / (N * N) | 0;
        S.mask[c] = sdfJS([(x + 0.5) * cell - box, (y + 0.5) * cell - box, (z + 0.5) * cell - box]) < 0.4 * cell ? 1 : 0; }
      S.maskAt = n1 % (N * N * N); S.maskBox = box; out.mask = S.mask;
    } else S.maskAt = -1;
    U.v4('vSmoke', P.smkspeed, P.smkfollow, P.smkeven, P.smklift); U.v4('vSmoke2', P.smkscale, P.smkturb, P.smkwisp, S.volT);
    U.v4('vSwarm', P.fkspeed, P.fkalign, P.fkgather, P.fkwander); U.v4('vSwarm2', 0.3, P.fkvary, 0.3 + 9.7 * P.fkagile * P.fkagile); U.v4('vSwarm3', P.fkwall === 'bounce' ? 1 : 0, P.fkwallk ?? 1, 0, 0);
    U.v4('vAct', P.inmode === 'swarm' ? 1 : 0, (P.popact === 'same' ? P.inmode : P.popact) === 'swarm' ? 1 : 0, 0, 0);
    U.v4('vPop', P.popb, { ignore: 0, avoid: 1, hunt: 2, mix: 3 }[P.poprel] || 0, P.popspeed, P.popb > 0.001 ? P.popsize : 1); U.v3('vPopCol', hexRGB(P.popCol), P.poprelk); U.v4('vPop2', P.popb > 0.001 ? +P.popglow || 0 : 0, +P.popcast || 0, P.streakmax == null ? 26 : +P.streakmax, +P.formmass || 0); { const th = globalThis.__IIthin || [2, 0.08]; U.v4('vThin', th[0], th[1], 0, 0); }   // (a test can set __IIthin = [1, 0] to compare)
    U.v4('vHeat', P.heat, P.heatcool, P.heatlift, P.heatglow); U.v4('vHeat2', P.heatpulse, P.heattint); U.v3('vHotCol', hexRGB(P.embHot));
    U.v3('vFast', [1, 1, 1], 0); U.v4('vFastP', Math.max(0.02, P.fastat * R));
    U.v3('vShake', S.shakeDir, P.glowthru);

    /* flow extras: sources and sinks, the tempo */
    if (+P.fstyle === 3) for (let i = 0; i < 6; i++) { const Fp = S.flowPts[i]; drift(Fp, 0.05 * P.fwander, sdt, 0.8);
      const x = project(V.mul(Fp.dir, R * 1.6)); U.a4('sFlowPts', i, x[0], x[1], x[2], Fp.sign); }
    let m = 1;
    if (P.ftmode !== 'off') {
      const ph = beats / +P.ftevery, n = Math.floor(ph), fr = ph - n, a = P.ftamt;
      if (P.ftmode === 'reverse') { S.flowSign += ((n & 1 ? -1 : 1) - S.flowSign) * Math.min(1, sdt * 7); m = 1 + a * (S.flowSign - 1); }
      else if (P.ftmode === 'surge') m = 1 + a * 4 * Math.exp(-fr * +P.ftevery * 2.5);
      else if (P.ftmode === 'freeze') { S.flowSign += ((fr < 0.5 ? 1 : 0) - S.flowSign) * Math.min(1, sdt * 12); m = 1 - a * (1 - S.flowSign); }
    } else S.flowSign = 1;
    S.flowMul = m;


    /* pulses */
    if (!env.paused) {
      if (P.plmode === 'random') { if (Math.random() < P.plrate * sdt) triggerPulse(P); S.pulseBeat = null; }
      else if (P.plmode === 'beat') { const b = Math.floor(beats / +P.plevery); if (S.pulseBeat !== null && b !== S.pulseBeat) triggerPulse(P); S.pulseBeat = b; }
      else S.pulseBeat = null;
    }
    const plife = (Math.max(P.plfillt, P.plringt, P.plveint) * 4 + 0.5) + (P.pltype === 'impact' ? 4.2 / (P.plspeed * 2.5) : 0);
    let anyPulse = 0;
    S.pulses.forEach((pl, i) => {
      if (pl.w > -50) { pl.w += sdt; if (pl.w > plife) pl.w = -100; else anyPulse = 1; }
      U.a4('sPulseO', i, pl.o[0], pl.o[1], pl.o[2], pl.w); U.a4('sPulseN', i, pl.n[0], pl.n[1], pl.n[2], pl.k);
      U.data[U.map.sPulseD + i] = pl.d;
    });
    U.v4('sPulseV', P.plspeed * R * 2.5, P.plreach * R * 2.2, P.pltype === 'impact' ? 0 : P.plshock, P.pllift * 0.6);
    U.v4('sPulseZ', +P.please, P.pllead, anyPulse, 0);
    U.v4('sPulseE', P.plglow * P.plint, 0.45, P.plshade, P.plcrawl);
    U.v4('sPulseT', P.pltrail * P.plint, Math.max(0.02, P.pltlen * R), P.pltspan, P.pltsat);
    U.v4('sPulseA', P.plspeed * R * 2.5, Math.max(0.0005, P.plsoft * R * 0.6), P.plirr, P.plreach * R * 2.2);
    U.v4('sPulseB', P.plfillt, P.plringt, P.plveint, S.flowT);
    U.v4('sPulseC', P.plfill * P.plint, P.plring * P.plint, P.plvein * P.plint, P.pltint);
    U.v3('sPulseCol', hexRGB(P.pulseCol));

    /* pointer: hover tools, in real time */
    {
      const pdt = Math.min(rawDt, 0.25), ptr = env.pointer;
      const hoverActive = ptr.hover && !ptr.dragging, active = P.pmode > 0 && hoverActive;
      const hit = hoverActive ? pick(ptr.ndc, true) : null;
      S.hoverHit = hit;
      S.ptr[3] += ((active ? P.pstr : 0) - S.ptr[3]) * Math.min(1, pdt * 8);
      if (hoverActive) {
        const aim = hit || pick(ptr.ndc, false);
        // the pointer's place in the scene follows the cursor with a little ease, so holes and tools glide instead of snapping
        const p = S.lastPtr ? V.lerp(S.lastPtr, aim, 1 - Math.exp(-pdt * (2 + 58 * Math.pow(1 - P.pease, 2)))) : aim;
        if (S.lastPtr && pdt > 0) { let v = V.mul(V.sub(p, S.lastPtr), 1 / Math.max(pdt, 1 / 120)); const l = V.len(v); if (l > 4) v = V.mul(v, 4 / l); S.ptrV = V.lerp(S.ptrV, v, Math.min(1, pdt * 10)); }
        if (S.lastPtr) U.v4('sPtrP', S.lastPtr[0], S.lastPtr[1], S.lastPtr[2], 1); else U.v4('sPtrP', p[0], p[1], p[2], 0);   // (the shield sweeps from here)
        S.lastPtr = p; S.ptr[0] = p[0]; S.ptr[1] = p[1]; S.ptr[2] = p[2];
        S.ptrN = hit ? M4.dir(S.eR, normalAt(M4.dirT(S.eR, V.sub(hit, S.eo)))) : V.norm(p);
      } else { S.lastPtr = null; S.ptrV = V.mul(S.ptrV, 0.9); U.v4('sPtrP', 0, 0, 0, 0); }
      U.v4('sPtr', ...S.ptr); U.v3('sPtrV', S.ptrV, P.prad); U.v3('sPtrN', S.ptrN, Math.max(1, +P.pmode));
      { const ry = P.preach === 'ray' && hoverActive ? rayOf(ptr.ndc) : null; if (ry) { U.v4('sRay', ry.o[0], ry.o[1], ry.o[2], 1); U.v3('sRayD', ry.d, 0); } else U.v4('sRay', 0, 0, 0, 0); }
    }

    /* relief clocks, glitches, new relief, kick, shockwaves */
    S.landT += sdt * (1 + 1.5 * unsettled); S.morphT += sdt * P.lmorph * (1 + 3 * unsettled); S.swellT += sdt * P.swspeed;
    S.realT += env.paused ? 0 : rawDt;
    const G = S.G, sh = S.shown;
    if (P.gon === 'beat' && !env.paused && !reduceMotion) { const bt = Math.floor(beats / +P.gevery); if (S.gBeat !== null && bt !== S.gBeat) fireGlitches(P, false); S.gBeat = bt; } else S.gBeat = null;
    if (+P.nlevery > 0 && !env.paused) { const bb = Math.floor(beats / +P.nlevery); if (S.nlBar !== null && bb !== S.nlBar) newRelief(P, env.engine); S.nlBar = bb; } else S.nlBar = null;
    // the times the relief is drawn at: normally the real ones; a stutter holds them, a skip loops the last instant
    sh.sim = S.landT; sh.morph = S.morphT; sh.swell = S.swellT;
    if (live(G.stutter)) Object.assign(sh, G.stutter.snap);
    else if (live(G.scrub)) {
      const loop = Math.max(0.05, G.scrub.dur / 4), el = (S.realT - G.scrub.t0) % loop, back = loop - el;
      sh.sim = G.scrub.snap.sim - back * ms; sh.morph = G.scrub.snap.morph - back * ms * P.lmorph; sh.swell = G.scrub.snap.swell - back * ms * P.swspeed;
    }
    if (!env.paused) { S.stT += rawDt * ms; S.sparkT += Math.min(rawDt, 0.25) * ms; S.physClock += sdt; }
    const [kA, kS] = reduceMotion ? [0, 0] : kickEnv(P);
    U.v4('tKick', kA * P.kvib * 0.18, P.kdetail, kS * P.kjolt * 0.25, S.realT);
    const eb = env01(G.burst), ext = 1.35 * R;
    U.v4('tBurstS', eb > 0 ? Math.sqrt(eb) : 0, G.burst ? -ext * 1.3 + (1 - eb) * ext * 2.6 : 0, 0.3 * ext, G.burst && G.burst.a > 0.55 ? 1 : 0);
    const es = env01(G.slice);
    U.v4('tSlice', es > 0 ? (es > 0.25 ? 1 : es * 4) : 0, G.slice ? G.slice.seed + Math.floor((S.realT - G.slice.t0) * 18) * 0.37 : 0, P.gslicen, 0.35);
    const ec = env01(G.scan);
    U.v4('tScan', G.scan ? -1.3 + (1 - ec) * 2.6 : 0, 0.05, ec > 0 ? 1 : 0, 0.35);
    U.v3('tScanCol', hexRGB(P.scanCol)); U.v3('tNewCol', hexRGB(P.newCol));
    if (S.nl) {
      const u = Math.min(1, (S.realT - S.nl.t0) / S.nl.dur), mode = S.nl.mode === 'cut' ? 0 : S.nl.mode === 'spread' ? 1 : 2;
      const uu = Math.min(1, u / 0.85), rad = (1.9 * smooth01(uu) + Math.max(0, u - 0.85) / 0.15 * 4) * R;
      U.v4('tNew', u >= 1 ? 0 : Math.max(u, 1e-4), mode, rad, 0.28 * R);
      if (u >= 1) { S.rseed[0] = S.rseed[2]; S.rseed[1] = S.rseed[3]; S.nl = null; }
    } else U.v4('tNew', 0, 0, 0, 0.28 * R);
    U.v3('tNewO', S.newO); U.v4('tSeed', ...S.rseed);
    U.v4('tShape', P.lscale, P.lheight, Math.round(P.layers), P.rough);
    U.v4('tShape2', P.ridge, P.rise, P.swell, P.swscale);
    U.v4('tMove', sh.morph, P.driftx * 0.6, -P.driftz * 0.6, sh.swell);
    U.v4('tSpike', P.columns, P.colh, P.colsp, P.colpeak);
    { const A = 4 * Math.PI * R * R * Math.max(1, (+P.bw || 1.5) / 1.5, (+P.bh || 1.5) / 1.5, (+P.bd || 1.5) / 1.5), colN = env.count * P.columns;   // as many stems as the lattice would hold, each with a fair few points
      U.v4('tCol', Math.max(8, Math.min(Math.round(A / Math.max(P.colsp * P.colsp, 1e-4)), Math.max(8, Math.floor(colN / 8)))), P.lmode === 'lines' ? 0 : P.lnedge, P.colride === 'scatter' ? 1 : 0.6, P.colride === 'scatter' ? 1 : 0);
      const M = env.master || S, t = M.realT - M.kickT0, fall = Math.max(0.03, +P.colbease || 0.35);   // the kick's jump: up fast, eased back down
      const jump = !(M.kickT0 > -1e8) || t < 0 || t > fall * 8 || reduceMotion ? 0 : (1 - Math.pow(1 - Math.min(1, t / 0.035), 2)) * Math.exp(-Math.max(0, t - 0.035) / fall);
      U.v4('tCol2', P.colhvar == null ? 1 : +P.colhvar, (+P.colbeat || 0) * jump, 0, 0); }
    U.v4('tGrid', 0, live(G.terrace) ? P.gstep : 0);
    U.v4('tVar1', P.regions, P.regsize, P.peaky, P.lwarp); U.v4('tVar2', P.erosion, P.tmix, P.landmarks * 0.55, P.lmsize); U.v4('tVar3', P.colpatch, P.colpatchsize);
    U.v4('tSpkB', P.grow, P.growspeed, P.stream, 0); U.v4('tSpkC', 0, 0, 0, P.together);
    if (!env.paused && P.shfire === 'beat') { const bt = Math.floor(beats / +P.shevery); if (S.shBeat !== null && bt !== S.shBeat) shockwave(); S.shBeat = bt; } else if (P.shfire !== 'beat') S.shBeat = null;
    const R0 = 5 * R;
    S.shocks.forEach((sw, i) => { const r = sw.t0 < 0 ? -1 : (S.physClock - sw.t0) * P.shrsp; if (r > R0) sw.t0 = -1;
      U.a4('tShock', i, sw.o[0], sw.o[1], sw.o[2], sw.t0 < 0 ? -1 : r); U.data[U.map.tShockA + i] = sw.t0 < 0 ? 0 : (1 - r / R0) * P.shock; });
    U.v4('tShockP', P.shwidth, 1, P.shlift, 0);
    U.v4('tPull', 0, 0, 0, 0);
    U.v4('tTurb', 0, 1, 0, 0);
    U.v4('layM', ...(P.layM || [0, 1, 0, 2])); U.v4('layI', P.layI || 0, 0, 0, 0);   // which class each layer's particles take
    U.v4('tSpr', P.home, (1 - P.bounce) * 2 * Math.sqrt(Math.max(P.home, 0.5)) + 0.3, P.hvary, 0);
    S.blastNow = S.pendingBlast && sdt > 0 ? P.blast * 2.2 : 0; S.blastDir = +P.blastdir; S.maxD = P.maxd * R;
    if (sdt > 0) S.pendingBlast = false;

    /* light: defined round the view, round the shape, or in the world */
    if (!reduceMotion) S.lightTurn = ((S.lightTurn || 0) + sdt * (P.lrot || 0)) % 360;   // the key light can keep turning round
    const la = (P.light + (S.lightTurn || 0)) * Math.PI / 180, le = P.elev * Math.PI / 180;
    let Ld;
    if (P.lspace === 'world') Ld = [Math.sin(la) * Math.cos(le), Math.sin(le), Math.cos(la) * Math.cos(le)];
    else {
      const lv = [Math.cos(la) * Math.cos(le), Math.sin(la) * Math.cos(le), Math.sin(le)];
      Ld = M4.dirT(view, lv);
      if (P.lspace === 'shape') Ld = M4.dir(S.model, [lv[0], lv[1], lv[2]]);
    }
    Ld = V.norm(Ld);
    let rimDir;
    if (P.rimmode === 'own') { const ra = P.rimang * Math.PI / 180, re = P.rimelev * Math.PI / 180; rimDir = M4.dirT(view, [Math.sin(ra) * Math.cos(re), Math.sin(re), -Math.cos(ra) * Math.cos(re)]); }
    else { const lc = M4.dir(view, Ld); rimDir = M4.dirT(view, [-lc[0] * 0.9, -lc[1] * 0.3 + 0.25, -0.8]); }    // behind, opposite the key
    rimDir = V.norm(rimDir);
    // the shadow map is this emitter's own, fitted round it (its shape, its cloud or its shell), wherever it sits
    const shExt = S.fieldOn ? Math.max(...S.fieldB) * 1.05 : 1.55 * R * (1 + Math.max(0, +P.stretch || 0)) * Math.max(1, ...(S.box || [1, 1, 1])) * (P.ewhere === 'shell' ? Math.max(1, (1.1 + (+P.nomax || 1)) / 1.55) : 1);   // [lit 2026-12-15] the shell reaches to 1 + Farthest shape sizes: the map now holds all of it, so its far side falls in its own shadow
    /* [shadow fit 2026-12-19] the map holds the shape as the settings say (as before), and grows in steps of 15% to hold the mass
       where it has really gone (env.reach: 99.5% of the particles, measured on the GPU), up to 4 x; it comes back a step at a
       time once the mass is well inside again. (Before: a Pinned emitter with True depth took its Max distance, nothing else did.) */
    const shBase = Math.max(0.4, shExt * 1.15), shWant = (env.reach || 0) * 1.12;
    let shFit = Math.max(shBase, S.shFit || 0);
    if (shWant > shFit) shFit = shBase * Math.pow(1.15, Math.ceil(Math.log(shWant / shBase) / Math.log(1.15) - 1e-6));
    else if (shWant < shFit / 1.35) shFit = Math.max(shBase, shFit / 1.15);
    S.shFit = shFit = Math.min(shFit, shBase * 4);
    const half = shFit, SHQ = globalThis.__IIsh || { S: 1024, N: 8, taps: 8 };
    const lx = V.norm(V.cross(Math.abs(Ld[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0], Ld)), ly = V.cross(Ld, lx);
    U.v3('sLightX', V.mul(lx, 1 / half)); U.v3('sLightY', V.mul(ly, 1 / half));
    U.v4('shC', S.model[12], S.model[13], S.model[14], half);
    const shRw = 1.5 * Math.sqrt(SHQ.S / 256) * 2 * half / SHQ.S;   // a particle's splat in the map: in world units, so its darkness is the same in every emitter's map
    U.v4('shQ', shRw, SHQ.N, SHQ.taps, globalThis.__IIsolids ? 1 : 0); U.v4('shZ', half * 1.6, 1 / SHQ.S, (+P.shgap || 0) * 1.6 * 0.85 * half / SHQ.N, 0);   // z [light 2026-12-17] how far under the surface a grain's shadow starts (in depth layers)
    let I = P.lightInt, kc = P.keyK > 999 ? kelvinRGB(P.keyK) : hexRGB(P.lightCol);
    if (P.lstrobe !== 'off' && P.lstarget !== 'lights' && !reduceMotion) {
      let ph; if (P.lstrobe === 'tempo') ph = beats / +P.lsevery; else { if (!env.paused) S.strobeT += Math.min(rawDt, 0.25) * P.lsrate; ph = S.strobeT; }
      const n = Math.floor(ph), fr = ph - n, rz = P.lsrand || 0, h = (k) => { const x = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
      // randomness: flashes come late, run long or short, vary in brightness, and some never come
      const du = Math.min(0.95, P.lsduty * (1 + rz * (h(1) * 2 - 1) * 0.8)), off = rz * h(2) * (1 - du) * 0.8, on = h(3) >= rz * 0.45 && fr >= off && fr < off + du;
      if (P.lsalt === 'two' && (n & 1)) kc = hexRGB(P.lightCol2);
      I *= on ? 1 - rz * 0.6 * h(4) : 1 - P.lsdepth;
    }
    const splitRad = P.rgbsplit * 0.03 * S.burst[3];
    out.splitRad = splitRad > 0.0006 ? splitRad : 0;

    /* lights to world space, and their discs and halos as sprites */
    const viewProj = M4.mul(S.proj, view), spr = env.engine.sprites; spr.n = 0;
    const shaftSrc = [];
    const sprBack = [], sprFront = [];                // discs hidden by the shape are drawn before the particles, which then cover them
    const sprite = (x, y, rad, edge, col, k, a, dx, dy, half, back) => (back ? sprBack : sprFront).push([x, y, rad, edge, col[0] * k, col[1] * k, col[2] * k, a, dx, dy, half, 0]);
    for (let i = 0; i < 8; i++) {
      const L = S.fl[i]; L.scr = null;
      if (i < nL && L.init) {
        const wp = M4.dir(S.model, L.obj);
        U.a4('sFL', i, wp[0], wp[1], wp[2], L.inside ? -L.I : L.I); U.a4('sFLC', i, L.col[0], L.col[1], L.col[2], 0); U.a4('sFLO', i, L.obj[0], L.obj[1], L.obj[2], L.I);
        const c = M4.clip(viewProj, wp);
        if (c[3] > 0.1) { L.scr = [c[0] / c[3], c[1] / c[3], c[3]]; if (P.shafts > 0.001) shaftSrc.push([L.scr[0] * 0.5 + 0.5, L.scr[1] * 0.5 + 0.5, P.shafts * L.I * L.occ]); }
        if (c[3] > 0.1 && P.flsize > 0.001 && P.flshow !== 'off') {
          const size = P.flsize * 0.045 * Math.min(R, 1.2) * (1 + vv * (L.r[4] - 0.5) * 0.8), px = size * S.proj[5] / c[3] * env.H * env.PR * 0.5;
          // depth of field, as the particles have it: out of focus, the disc opens into a wider, fainter, softer one
          const dofK = P.dof * calm, coc = dofK > 0.001 ? Math.max(Math.abs(c[3] - (P.fauto === 'on' ? camDist : P.focus)) - P.fband, 0) / c[3] * dofK * 40 * env.PR : 0;
          const put = (rad, edge, k, a, back) => {
            if (coc > 0) { const Rb = Math.min(Math.max(rad, coc), Math.max(rad, 48 * env.PR)), f = rad / Rb; k *= f * f; edge = Math.min(1, edge + (1 - f) * (1 - edge)); rad = Rb; }
            sprite(c[0] / c[3], c[1] / c[3], rad, edge, L.col, k, a, 1, 0, 0, back); };
          if (P.flglow > 0.001) put(px * 7 * P.flglowsize, 1, L.I * L.occ * 0.3 * P.flglow / Math.max(0.35, P.flglowsize), 0.6);   // soft halo (bigger halos spread the same light thinner)
          put(Math.max(px, 1), 0.35, 0.05 + 2.2 * L.I, 1, L.occ < 0.6);   // the disc itself: always there, dimmer through the shape
        }
      } else { U.a4('sFL', i, 0, 0, 0, 0); U.a4('sFLO', i, 0, 0, 0, 0); }
    }
    U.v4('sFLP', nL, P.flreach * R, 0, Math.max(0.1, P.flreach * R * 2.2));
    { /* FORCE NULLS: up to four movers, each with copies, moving through the shape. Each may carry a light (with a disc and
         a glow, as the floating lights have) and leave embers; strobe and flicker beat its force and its light together.
         Floating lights can carry a force too: they join the same list. */
      const keyLS = P.lstrobe !== 'off' && P.lstarget !== 'key';
      const NS = S.nullS || (S.nullS = [0, 1, 2, 3].map((j) => ({ t: j * 17.3, beat: null, dbeat: null, turn: 0, cp: [] })));
      const forcePos = []; S.forcePos = forcePos;
      let k = 0, slot = nL, nVo = 0, nJe = 0, nRo = 0, jetG = 0; forceLights.length = 0; const ease = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
      const rot = (v, ax, ay) => { const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay); const y1 = v[1] * cx - v[2] * sx, z1 = v[1] * sx + v[2] * cx; return [v[0] * cy + z1 * sy, y1, -v[0] * sy + z1 * cy]; };
      const inBall = (rr) => { const a = Math.random() * 6.283, z = Math.random() * 2 - 1, q = Math.cbrt(Math.random()) * rr; return [Math.sqrt(1 - z * z) * Math.cos(a) * q, z * q, Math.sqrt(1 - z * z) * Math.sin(a) * q]; };
      const EZ = easeK;
      const hsh = (x) => { const v = Math.sin(x * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
      const dofK = P.dof * calm, focusD = P.fauto === 'on' ? camDist : P.focus;
      const lightSprite = (wp, col, I, disc, glow, glowSize) => {   // a light's disc and halo, as a floating light draws them (depth of field included)
        const c = M4.clip(viewProj, wp); if (c[3] <= 0.1 || I <= 0.001) return;
        const px = disc * 0.045 * Math.min(R, 1.2) * S.proj[5] / c[3] * env.H * env.PR * 0.5;
        const coc = dofK > 0.001 ? Math.max(Math.abs(c[3] - focusD) - P.fband, 0) / c[3] * dofK * 40 * env.PR : 0;
        const put = (rad, edge, kk, a) => { if (coc > 0) { const Rb = Math.min(Math.max(rad, coc), Math.max(rad, 48 * env.PR)), f = rad / Rb; kk *= f * f; edge = Math.min(1, edge + (1 - f) * (1 - edge)); rad = Rb; } sprite(c[0] / c[3], c[1] / c[3], rad, edge, col, kk, a, 1, 0, 0, false); };
        if (glow > 0.001) put(px * 7 * glowSize, 1, I * 0.3 * glow / Math.max(0.35, glowSize), 0.6);
        if (disc > 0.001) put(Math.max(px, 1), 0.35, 0.05 + 2.2 * I, 1);
      };
      for (let j = 1; j <= 4; j++) {
        const g = (s2) => P['fn' + j + s2], ty = g('type'), st = NS[j - 1];
        if (!ty || ty === 'off') continue;
        const sp = g('speed'), range = g('range') * R, copies = Math.max(1, Math.round(g('copies'))), seed = j * 2.17, mv = g('move'), vv = g('vary');
        if (!env.paused) st.t += sdt * sp;
        if (mv === 'beat') {                                           // a new spot each time, eased in quickly
          const every = sp >= 1.5 ? 0.5 : sp >= 0.75 ? 1 : sp >= 0.35 ? 2 : 4, b = Math.floor(beats / every);
          if (st.beat !== b) { st.beat = b; st.from = st.cur || [0, 0, 0]; st.to = inBall(range); st.jt = 0; }
          st.jt = (st.jt || 0) + rawDt;
        }
        let dartGo = -2;                                               // dart on the beat: all at once, or one at a time
        if (mv === 'dart' && g('dart') === 'beat') { const bt = Math.floor(beats / +g('devery')); if (st.dbeat !== null && bt !== st.dbeat) dartGo = g('dturn') === 'turn' ? (st.turn++ % copies) : -1; st.dbeat = bt; } else st.dbeat = null;
        const kick = 1 + (reduceMotion ? 0 : kA * g('kick') * 3);
        const tl = g('tilt') * Math.PI / 180, az = g('aim') * Math.PI / 180, axMode = g('axis');
        if (!env.paused) st.at = (st.at || 0) + sdt * g('tumble');
        const axis = axMode === 'tumble' ? V.norm([Math.sin(st.at * 0.62 + seed), Math.cos(st.at * 0.38), Math.sin(st.at * 0.48 + 1.7)]) : [Math.sin(tl) * Math.cos(az), Math.cos(tl), Math.sin(tl) * Math.sin(az)];
        const ptl = g('ptilt') * Math.PI / 180, ell = 1 - g('pell'), rough = g('rough'), ez = g('ease'), etm = Math.max(0.05, g('etime')), gl = g('glide');
        const surf = ty === 'vortex' || ty === 'jet';
        for (let c = 0; c < copies && (surf || k < 16); c++, surf || k++) {
          const ph = c / copies * Math.PI * 2, h1 = hsh(j * 13 + c), h2 = hsh(j * 29 + c * 7), h3 = hsh(j * 41 + c * 3);
          const t = st.t * (1 + vv * (h3 - 0.5) * 0.9) + vv * h1 * 6;   // variety: each copy runs at its own pace
          const cp = st.cp[c] || (st.cp[c] = { pos: inBall(range), tgt: inBall(range), dt: 0, age: 9, wait: 0, drop: 0 });
          let pos = [0, 0, 0];
          if (mv === 'still') pos = copies > 1 ? rot([Math.cos(ph) * range, 0, Math.sin(ph) * range * ell], ptl, seed) : [0, 0, 0];
          else if (mv === 'wander') { pos = [Math.sin(t * 0.71 + seed + ph) * 0.6 + Math.sin(t * 1.37 + seed * 2.3) * 0.4, Math.sin(t * 0.53 + seed * 1.7 + ph) * 0.6 + Math.sin(t * 1.11 + seed) * 0.4, Math.sin(t * 0.61 + seed * 0.7 + ph) * 0.6 + Math.sin(t * 1.23 + seed * 3.1) * 0.4];
            if (rough > 0.001) { const jt = [Math.sin(t * 3.7 + seed * 4.1 + ph) * 0.5 + Math.sin(t * 8.3 + seed * 1.3) * 0.3 + Math.sin(t * 17.9 + seed * 2.9) * 0.2, Math.sin(t * 4.3 + seed * 2.2) * 0.5 + Math.sin(t * 9.1 + seed * 3.7 + ph) * 0.3 + Math.sin(t * 15.7 + seed) * 0.2, Math.sin(t * 3.9 + seed * 0.9) * 0.5 + Math.sin(t * 7.7 + seed * 5.3) * 0.3 + Math.sin(t * 19.3 + seed * 1.9 + ph) * 0.2];
              pos = pos.map((v, q) => v * (1 - 0.45 * rough) + jt[q] * 0.75 * rough); }
            pos = pos.map((v) => v * range); }
          else if (mv === 'orbit') pos = rot([Math.cos(t + ph) * range, 0, Math.sin(t + ph) * range * ell], ptl, seed);
          else if (mv === 'figure8') pos = rot([Math.sin(t + ph) * range, Math.sin(2 * (t + ph)) * range * 0.45 * ell, Math.cos(t + ph) * range * 0.35], ptl, seed);
          else if (mv === 'sweep') { const dir = rot([1, 0, 0], 0, seed * 1.9); dir[1] = Math.sin(ptl); dir[0] *= Math.cos(ptl); dir[2] *= Math.cos(ptl); pos = V.mul(dir, Math.sin(t + ph) * range); }
          else if (mv === 'beat') { const e = EZ(ez, st.jt / etm); pos = st.from.map((v, q) => v + (st.to[q] - v) * e); if (copies > 1) pos = V.add(pos, rot([Math.cos(ph) * range * 0.35, 0, Math.sin(ph) * range * 0.35], seed, 0)); }
          else if (mv === 'dart') {                                     // holds still, then darts somewhere new: after its own rest, or on the beat
            const go = () => { cp.from = cp.pos.slice(); cp.tgt = inBall(range); cp.mt = 0; };
            if (g('dart') === 'beat') { if (dartGo === -1 || dartGo === c) go(); }
            else { cp.dt -= sdt * Math.max(sp, 0.05) * (1 + vv * (h1 - 0.5)); if (cp.dt <= 0) { go(); cp.dt = 0.25 + 1.1 * Math.random(); } }
            if (!cp.from) { cp.from = cp.pos.slice(); cp.mt = 9; }
            cp.mt = (cp.mt || 0) + sdt; const e = EZ(ez, cp.mt / etm); cp.pos = cp.from.map((v, q) => v + (cp.tgt[q] - v) * e); pos = cp.pos;
          }
          else if (mv === 'lights') pos = nL > 0 ? (S.fl[c % nL].obj || [0, 0, 0]) : [0, 0, 0];   // riding the floating lights
          else if (mv === 'poles') pos = [range * 0.25 * (c >> 1) * (h1 - 0.5), (c % 2 ? -1 : 1) * Math.max(range, 0.2 * R), range * 0.25 * (c >> 1) * (h2 - 0.5)];
          if (surf) {                                                  // vortices and jets sit on the surface: wander and orbit glide over it
            const X = cp.X || (cp.X = { dir: V.norm(V.rand()), axis: V.rand(), r: h1, sign: h2 < 0.5 ? -1 : 1, pos: null });
            let dir;
            if (mv === 'wander' || mv === 'orbit') { if (!env.paused) drift(X, sp * 0.5 * (0.7 + 0.6 * X.r) * (1 + vv * (h3 - 0.5)), sdt, mv === 'orbit' ? 0 : 2); dir = X.dir; }
            else if (mv === 'lights') dir = nL > 0 && S.fl[c % nL].sp ? S.fl[c % nL].sp : X.dir;
            else if (mv === 'poles') dir = V.norm([0.5 * (c >> 1) * (X.r - 0.5), c % 2 ? -1 : 1, 0.5 * (c >> 1) * (X.sign * 0.5)]);
            else if (mv === 'still') dir = copies > 1 ? V.norm([Math.cos(ph), 0.35 * (h1 - 0.5), Math.sin(ph)]) : X.dir;
            else dir = V.dot(pos, pos) > 1e-8 ? V.norm(pos) : X.dir;
            const tg = project(mv === 'lights' && nL > 0 && S.fl[c % nL].sp ? S.fl[c % nL].sp : V.mul(dir, R * 1.6));
            X.pos = X.pos ? project(V.lerp(X.pos, tg, Math.min(1, sdt * (5 - 4.6 * Math.sqrt(gl))))) : tg; pos = X.pos;
          }
          const wh = g('where') || 'any';
          if (!surf && wh !== 'any') {                                 // where it lives: held on the shape's surface, just under it, or just above it (its path, laid onto the shape)
            const dir = V.dot(pos, pos) > 1e-8 ? V.norm(pos) : V.norm([Math.cos(ph + seed), 0.3 * (h1 - 0.5), Math.sin(ph + seed)]);
            const base = project(V.mul(dir, R * 1.6)), nn2 = normalAt(base), dd = R * 0.6 * Math.max(0.02, g('wdepth') == null ? 0.3 : +g('wdepth'));
            pos = wh === 'surface' ? base : wh === 'inside' ? inward(base, nn2, dd) : V.mad(base, nn2, dd);
          }
          if (!surf && gl > 0.001) {                                  // glide: a heavy body on a spring, easing after where it is heading
            pos = glideTo(cp, pos, gl, sdt);
          } else if (cp.gp) cp.gp = null;
          if (c === 0) st.cur = pos;
          let cax = axis;
          if (axMode === 'follow') { const mvv = cp.vel || [0, 0, 0], ml = V.len(mvv); cax = ml > 1e-3 * R ? V.mul(mvv, 1 / ml) : (cp.lax || axis); cp.lax = cax; }
          forcePos.push(pos);
          // strobe and flicker: they beat the force and the light together
          let m = 1, mL = 1;
          if (!reduceMotion && g('strobe') !== 'off') {
            const dk = 3.6 / Math.max(0.03, g('slen'));
            if (g('strobe') === 'free') { cp.age += sdt; if (cp.age > cp.wait) { cp.age = 0; cp.wait = -Math.log(1 - Math.random() * 0.999) / Math.max(0.05, g('srate')); } m *= Math.exp(-cp.age * dk * 1.33); }
            else { const ev = +g('severy'), f = ((beats / ev + (copies > 1 ? c / copies * g('stagger') : 0)) % 1 + 1) % 1; m *= Math.exp(-f * dk * 0.75 * ev); }
          } else if (!reduceMotion && keyLS) {                          // no strobe of its own: the main strobe flashes its light
            if (P.lstrobe === 'free') { cp.age += sdt; if (cp.age > cp.wait) { cp.age = 0; cp.wait = -Math.log(1 - Math.random() * 0.999) / Math.max(0.05, P.lsrate); } mL = Math.exp(-cp.age * 16); }
            else { const f = ((beats / +P.lsevery + Math.floor(h3 * 4) / 4 * P.flsstag) % 1 + 1) % 1; mL = Math.exp(-f * 9); }
          }
          if (!reduceMotion && g('flicker') > 0.001) {
            if (Math.random() < g('flicker') * sdt * 4) cp.drop = 1; cp.drop = Math.max(0, cp.drop - sdt * 6);
            const n = 0.5 + 0.5 * (0.5 * Math.sin(S.energyT * 13.1 + h1 * 30) + 0.3 * Math.sin(S.energyT * 23.7 + h2 * 60) + 0.2 * Math.sin(S.energyT * 7.3 + h3 * 90));
            m *= Math.max(0, 1 - g('flicker') * (0.55 * (1 - n) + 0.45 * cp.drop));
          }
          const size = g('size') * R * (1 + vv * (h1 - 0.5) * 1.2), str = g('str') * kick * m * (1 + vv * (h2 - 0.5) * 1.2), col = hexRGB(g('col'));
          if (surf) {
            const nn = normalAt(pos);
            if (ty === 'vortex' && nVo < 8) { const sp2 = P.fnvspin, sgn = sp2 === 'cw' ? -1 : sp2 === 'ccw' ? 1 : sp2 === 'alt' ? (nVo & 1 ? -1 : 1) : cp.X.sign;
              U.a4('sVort', nVo, pos[0], pos[1], pos[2], str * sgn * g('spin')); U.a4('sVortD', nVo, g('draw'), j, 0, 0); U.a4('sVortN', nVo, nn[0], nn[1], nn[2], size); nVo++; }
            else if (ty === 'jet' && nJe < 4) { U.a4('vJet', nJe, pos[0], pos[1], pos[2], str); U.a4('vJetD', nJe, -nn[0], -nn[1], -nn[2], size); jetG += j * Math.pow(8, nJe); nJe++; }
          } else {
            const flat2 = (ty === 'void' || ty === 'lens' || ty === 'pull') && g('plane') === 'surface', fp = flat2 ? project(pos.slice()) : pos;   // (on the surface: held on the skin)
            U.a4('fnP', k, fp[0], fp[1], fp[2], size); U.a4('fnA', k, NULL_KIND[ty] || 0, str, { smooth: 0, linear: 1, hard: 2, long: 3 }[g('fall')] || 0, g('breakup'));
            const vw = cp.vel || [0, 0, 0];
            if (cp.last && sdt > 0) { const iv = V.mul(V.sub(pos, cp.last), 1 / sdt); cp.vel = V.lerp(vw, iv, Math.min(1, sdt * 8)); }   // how it is moving, for Wake
            cp.last = pos.slice();
            const ax2 = ty === 'wake' || ty === 'part' ? (cp.vel || [0, 0, 0]) : cax;
            U.a4('fnB', k, ax2[0], ax2[1], ax2[2], ty === 'pulse' ? (t * 0.6 + c / copies) % 1 : seed + c + (ty === 'scatter' ? S.energyT * 0.15 * sp : 0)); U.a4('fnD', k, g('spin'), g('draw'), g('grip'), j); U.a4('fnE', k, g('boost') * m, g('spark') * m, flat2 ? 1 : 0, 0); { const hv = cp.vel || [0, 0, 0]; U.a4('fnH', k, hv[0], hv[1], hv[2], ty !== 'part' ? (+g('shield') || 0) : 0); } U.a4('fnG', k, ty === 'pull' ? ({ shell: 1, ring: 2 }[g('gather')] || 0) : 0, g('perim') == null ? 0.5 : +g('perim'), g('pthick') == null ? 0.2 : +g('pthick'), +g('pdrift') || 0);
            if (ty === 'void' && nRo < 6) { U.a4('sObs', nRo, fp[0], fp[1], fp[2], flat2 ? -size : size); nRo++; } U.a4('fnC', k, col[0], col[1], col[2], g('ember') * m);
          }
          if (surf && (g('ember') > 0.001 || g('boost') > 0.001 || g('spark') > 0.001) && k < 16) {   // a surface force can still leave embers, glow and sparkle: a weightless point carries them
            U.a4('fnP', k, pos[0], pos[1], pos[2], size); U.a4('fnA', k, 0, 0, 0, 0); U.a4('fnB', k, 0, 1, 0, 0); U.a4('fnD', k, 1, 0, 0, j); U.a4('fnE', k, g('boost') * m, g('spark') * m, 0, 0); U.a4('fnG', k, 0, 0.5, 0.2, 0); U.a4('fnH', k, 0, 0, 0, 0); U.a4('fnC', k, col[0], col[1], col[2], g('ember') * m); k++;
          }
          const wp = M4.dir(S.model, pos), I = g('light') * kick * m * mL;
          if (g('light') > 0.001 && slot < 8) {
            const ins = sdfJS(pos) < 0, rec = { slot, obj: pos, I, col, scr: null, occ: ins ? 0.5 : 1 };
            U.a4('sFL', slot, wp[0], wp[1], wp[2], ins ? -I : I); U.a4('sFLC', slot, col[0], col[1], col[2], 0); U.a4('sFLO', slot, pos[0], pos[1], pos[2], I);
            const cl = M4.clip(viewProj, wp); if (cl[3] > 0.1) { rec.scr = [cl[0] / cl[3], cl[1] / cl[3], cl[3]]; if (P.shafts > 0.001) shaftSrc.push([rec.scr[0] * 0.5 + 0.5, rec.scr[1] * 0.5 + 0.5, P.shafts * I * rec.occ]); }
            forceLights.push(rec); slot++;
          }
          if (g('light') > 0.001) lightSprite(wp, col, I, g('disc'), g('glow'), g('glowsize'));
          if (P.fnshow === 'on') {                                     // a marker: a ring the size of its reach, a dot at its centre
            const cl = M4.clip(viewProj, wp);
            if (cl[3] > 0.1) { const px = size * S.proj[5] / cl[3] * env.H * env.PR * 0.5;
              sprite(cl[0] / cl[3], cl[1] / cl[3], Math.max(px, 4), 11, col, 0.9, 0.8, 1, 0, 0, false); sprite(cl[0] / cl[3], cl[1] / cl[3], 3 * env.PR, 0.3, col, 1.2, 1, 1, 0, 0, false); }
          }
        }
      }
      const flF = P.flforce && P.flforce !== 'off', flSh = P.flshield > 0.001 && P.flforce !== 'part' ? P.flshield : 0;
      if (flF || flSh > 0) {                          // floating lights carrying a force (it follows each light and beats with its strobe and flicker) and/or a shield
        const fv = P.flvar, ftl = P.flftilt * Math.PI / 180, faz = P.flfaim * Math.PI / 180;
        if (!env.paused) S.flat = (S.flat || 0) + sdt * P.flftumble;
        const axis = P.flfaxis === 'tumble' ? V.norm([Math.sin(S.flat * 0.62 + 2.1), Math.cos(S.flat * 0.38), Math.sin(S.flat * 0.48 + 0.4)]) : [Math.sin(ftl) * Math.cos(faz), Math.cos(ftl), Math.sin(ftl) * Math.sin(faz)];
        for (let i = 0; i < nL && k < 16; i++) {
          const L = S.fl[i]; if (!L.init) continue;
          const m = Math.min(2, L.I / Math.max(P.flint, 0.01)), r = L.r;
          U.a4('fnP', k, L.obj[0], L.obj[1], L.obj[2], P.flfsize * R * (1 + fv * (r[4] - 0.5) * 1.2));
          U.a4('fnA', k, flF ? NULL_KIND[P.flforce] || 0 : 0, flF ? P.flfstr * m * (1 + fv * (r[2] - 0.5) * 1.2) : 0, { smooth: 0, linear: 1, hard: 2, long: 3 }[P.flffall] || 0, flF ? P.flfbreak : 0);
          { const lv = L.wv || [0, 0, 0]; if (L.wl && sdt > 0) L.wv = V.lerp(lv, V.mul(V.sub(L.obj, L.wl), 1 / sdt), Math.min(1, sdt * 8)); L.wl = L.obj.slice(); }   // how the light is moving
          let lax = P.flforce === 'wake' || P.flforce === 'part' ? (L.wv || [0, 0, 0]) : axis;
          if (P.flforce !== 'wake' && P.flforce !== 'part' && P.flfaxis === 'follow') { const wl = V.len(L.wv || [0, 0, 0]); lax = wl > 1e-3 * R ? V.mul(L.wv, 1 / wl) : (L.lax || axis); L.lax = lax; }
          U.a4('fnB', k, lax[0], lax[1], lax[2], P.flforce === 'pulse' ? (S.energyT * 0.6 + r[0]) % 1 : 11 + i); U.a4('fnC', k, L.col[0], L.col[1], L.col[2], flF ? P.flfember * m : 0); U.a4('fnD', k, P.flfspin, P.flfdraw, flF ? P.flfgrip : 0, 5); U.a4('fnE', k, flF ? P.flfboost * m : 0, flF ? P.flfspark * m : 0, 0, 0); U.a4('fnG', k, 0, 0.5, 0.2, 0);
          { const wv = L.wv || [0, 0, 0]; U.a4('fnH', k, wv[0], wv[1], wv[2], flSh); } k++;
        }
      }
      U.v4('fnN', k, 1 / Math.max(0.1, P.fnpaintfade), P.fnpaintglow, 0);
      U.v4('sVortP', nVo, 0, P.fnvheight * R, P.fnvflare); U.v4('sVortQ', P.fnvlift, P.hollow * R, P.hollowsoft, 0);
      U.v4('vJetP', nJe, P.fnjreach * R, jetG); U.v4('sObsP', nRo, 0, 0, 0);
      if (slot > nL) U.v4('sFLP', slot, Math.max(P.flreach, 0.6) * R, 0, Math.max(0.1, P.flreach * R * 2.2));
      U.v4('pinV', P.pinvol, P.pinspread);
    }
    { /* the core light: at the heart of the shape (or wherever it is nudged to), pulsing on the beat or with kicks if asked */
      const pb = P.corepulse > 0.001 && !reduceMotion ? Math.exp(-((((beats / +P.coreevery) % 1) + 1) % 1) * 6) : 0;
      const kk = P.corekick > 0.001 && !reduceMotion ? kA : 0;
      const fl = P.coreflick > 0.001 && !reduceMotion ? 1 - P.coreflick * (0.5 + 0.5 * Math.sin(S.energyT * 17.3) * Math.sin(S.energyT * 5.1 + 1.7)) : 1;
      let ks = 1;
      if (!reduceMotion && P.lstrobe !== 'off' && P.lstarget !== 'key') {   // the main strobe can flash the core light too
        if (P.lstrobe === 'free') { S.coreSA = (S.coreSA == null ? 9 : S.coreSA) + sdt; if (S.coreSA > (S.coreSW || 0)) { S.coreSA = 0; S.coreSW = -Math.log(1 - Math.random() * 0.999) / Math.max(0.05, P.lsrate); } ks = Math.exp(-S.coreSA * 16); }
        else ks = Math.exp(-((((beats / +P.lsevery) % 1) + 1) % 1) * 9);
      }
      const I = (P.coreI * (1 - P.corepulse * 0.85 + P.corepulse * 0.85 * pb * 1.6) * fl + kk * P.corekick * 3) * ks;
      { const tgt = P.corefollow === 'pointer' && S.lastPtr ? [S.ptr[0], S.ptr[1], S.ptr[2]] : V.add(M4.dir(S.eR, [P.corex * R, P.corey * R, P.corez * R]), S.eo);   // it can ride under the cursor (scene space)
        S.coreAt = S.coreAt ? V.lerp(S.coreAt, tgt, 1 - Math.exp(-sdt * (S.lastPtr ? 30 : 3))) : tgt; }
      const cw = M4.dir(S.model, S.coreAt), cc = P.coreK > 999 ? kelvinRGB(P.coreK) : hexRGB(P.coreCol);
      U.v4('sCore', cw[0], cw[1], cw[2], Math.max(0, I)); U.v4('sCoreC', cc[0], cc[1], cc[2], Math.max(0.05, P.corereach * R)); U.v4('sCoreP', P.glowthru, P.corehot, 0, 0);
      { const ew = { anywhere: 0, surface: 1, inside: 2, outer: 3, core: 4 }[P.embwhere] || 0, ec = M4.dir(S.model, V.add(M4.dir(S.eR, [P.corex * R, P.corey * R, P.corez * R]), S.eo));
        U.v4('sEmb', P.embers, P.embglow, reduceMotion ? 0 : P.embflick, P.embflsp); U.v4('sEmb2', ew, P.embregion * R, P.embpatch, P.embpsize * R);
        U.v4('sEmb3', P.embcast, P.embreach, reduceMotion ? 0 : P.embdrift, P.embsoft); U.v4('sEmbP', ec[0], ec[1], ec[2], reduceMotion ? 0 : kA * P.embkick * 2);
        U.v3('sEmbH', hexRGB(P.embHot)); U.v3('sEmbK', hexRGB(P.embCool)); }
      if (P.coreI > 0.001 && P.shafts > 0.001) { const c = M4.clip(viewProj, cw); if (c[3] > 0.1) shaftSrc.push([c[0] / c[3] * 0.5 + 0.5, c[1] / c[3] * 0.5 + 0.5, P.shafts * Math.max(0, I) * 0.5]); }
      if (P.coreI > 0.001 && P.coreglow > 0.001) {                        // the core itself, seen through the particles
        const c = M4.clip(viewProj, cw);
        if (c[3] > 0.1) { const px = 0.06 * R * P.coresize * S.proj[5] / c[3] * env.H * env.PR * 0.5;
          sprite(c[0] / c[3], c[1] / c[3], px * 6, 1, cc, Math.max(0, I) * 0.25 * P.coreglow, 0.6, 1, 0, 0, true);
          sprite(c[0] / c[3], c[1] / c[3], Math.max(px, 1), 0.35, cc, 0.05 + 1.8 * Math.max(0, I) * P.coreglow, 1, 1, 0, 0, true); }
      }
    }
    /* lines between lights: they light particles like tubes, draw them in, and are drawn themselves */
    const segs = [], LL = [];
    for (let i = 0; i < nL; i++) if (S.fl[i].init) LL.push({ slot: i, obj: S.fl[i].obj, I: S.fl[i].I, col: S.fl[i].col, scr: S.fl[i].scr });
    forceLights.forEach((q) => LL.push(q));
    const nLL = LL.length;
    S.lightPos = LL.map((q) => q.obj).concat(P.coreI > 0.001 ? [[P.corex * R, P.corey * R, P.corez * R]] : []);
    if (P.flline !== 'off' && nLL > 1) {
      const add = (a, b) => { if (a !== b && segs.length < 8 && !segs.some((g) => (g[0] === a && g[1] === b) || (g[0] === b && g[1] === a))) segs.push([a, b]); };
      if (P.flline === 'chain') for (let i = 0; i < nLL - 1; i++) add(i, i + 1);
      else if (P.flline === 'ring') for (let i = 0; i < nLL; i++) add(i, (i + 1) % nLL);
      else if (P.flline === 'web') { for (let i = 0; i < nLL; i++) for (let j = i + 1; j < nLL; j++) add(i, j); }
      else for (let i = 0; i < nLL; i++) for (let j = i + 1; j < nLL; j++) {      // nearest: lights within range are joined, and the line fades as they drift apart
        const d = V.len(V.sub(LL[i].obj, LL[j].obj)), nr = P.fllnear * R, w = 1 - Math.min(1, Math.max(0, (d - nr * 0.6) / (nr * 0.4)));
        if (w > 0.003) { add(i, j); const g = segs.find((q) => q[0] === i && q[1] === j); if (g) g[2] = w; }
      }
    }
    segs.forEach((g, k) => {
      const A = LL[g[0]], B = LL[g[1]], str = (Math.abs(A.I) + Math.abs(B.I)) * 0.5 / Math.max(A.slot < nL ? P.flint : 1.5, 0.05) * (g[2] == null ? 1 : g[2]);
      U.a4('vLine', k, A.slot, B.slot, str, 0);
      if (A.scr && B.scr && P.fllinew > 0.001) {
        const px = (B.scr[0] - A.scr[0]) * 0.5 * env.W * env.PR, py = (B.scr[1] - A.scr[1]) * 0.5 * env.H * env.PR, len = Math.hypot(px, py);
        if (len > 1) sprite((A.scr[0] + B.scr[0]) / 2, (A.scr[1] + B.scr[1]) / 2, Math.max(1, P.fllinew * 1.3 * env.PR), 0.9, V.lerp(A.col, B.col, 0.5), 0.5 * str * (0.3 + P.fllineglow), 1, px / len, py / len, len / 2);
      }
    });
    sprBack.concat(sprFront).slice(0, env.engine.SPR_MAX).forEach((d, i) => spr.data.set(d, i * 12));
    spr.nBack = Math.min(sprBack.length, env.engine.SPR_MAX); spr.n = Math.min(sprBack.length + sprFront.length, env.engine.SPR_MAX);
    U.v4('vLineP', segs.length, P.fllinepull, P.fllineglow, Math.max(0.05, P.fllinereach * R));
    if (P.shaftkey > 0.001) {                         // the key light, as a point far away along its direction
      const c = M4.clip(viewProj, V.mad(target, Ld, 30));
      if (c[3] > 0.1) shaftSrc.push([c[0] / c[3] * 0.5 + 0.5, c[1] / c[3] * 0.5 + 0.5, P.shaftkey * Math.min(I, 2) * 0.6, 1]);
    }
    if (shaftSrc.length) {
      shaftSrc.sort((a, b) => b[2] - a[2]); shaftSrc.length = Math.min(6, shaftSrc.length);
      out.shafts = [P.shaftlen, env.aspect, shaftSrc.length, P.shaftcut];
      shaftSrc.forEach((q) => out.shafts.push(q[0], q[1], q[2], q[3] || 0));
    }

    /* uniforms */
    U.m4('viewProj', viewProj); U.m4('view', view); U.m4('model', S.modelE); U.v3('camPos', S.camPos);
    U.v3('lightDir', Ld); U.v3('keyCol', V.mul(kc, I), P.ambient);
    if (P.klmode === 'spot') { const dK = Math.max(0.2, +P.kldist || 4) * R, cA = Math.max(1, +P.klcone || 30) * Math.PI / 180, soft = Math.max(0.01, +P.kledge || 0.4);   // the key as a spotlight, aimed at Emitter 1's centre
      U.v4('keySpot', Ld[0] * dK, Ld[1] * dK, Ld[2] * dK, 1); U.v4('keySpot2', Math.cos(cA), Math.cos(cA * (1 - soft)), P.klfall == null ? 1 : +P.klfall, dK); }
    else { U.v4('keySpot', 0, 0, 0, 0); U.v4('keySpot2', 0, 1, 0, 1); }
    U.m4('invVP', M4.inv(viewProj)); U.v4('air', P.airhaze, P.airdust, P.airg, P.airkey); U.v4('airLg', globalThis.__IIglow ? P.airglow : 0, 0, 0, 0);
    U.v4('bokeh', Math.round(P.bokblades), P.bokrim, P.bokrot * Math.PI / 180, P.bokeh === 'on' ? 1 : 0); out.air = P.airhaze > 0.001 || P.airdust > 0.001;
    U.v3('rimDir', rimDir); U.v3('rimCol', V.mul(hexRGB(P.rimCol), P.rim), 8 - 6.5 * P.rimw);
    const lensK = Math.tan(17.5 * Math.PI / 180) / Math.tan(fov / 2), n = env.count;
    U.v4('size', P.psize * lensK, (1 + 0.6 * unsettled) * P.popac * (P.blend === 'add' ? 524288 / n : 1), P.pvary, P.pedge * calm);
    U.v4('spark', P.sparkle, P.sdens * 0.35, P.srate, P.slen); U.v3('sparkCol', hexRGB(P.sparkCol), P.sglow); U.v4('sparkB', P.sshade, P.scols, P.slines, P.slinks === 'no' ? 1 : 0); U.v4('sparkW', { all: 0, shape: 1, outer: 2, inner: 3 }[P.swhere] || 0, 0, 0, 0);
    const ekb = env01(G.brk), smear = P.streak > 0.001 || P.rgbsplit > 0.001 || ekb > 0.001;
    U.v4('motion', P.streak, P.rgbsplit + ekb * 2.0, 1, smear && S.motionLive && !env.paused ? 0.2 / Math.max(rawDt, 1 / 240) : 0);
    S.motionLive = smear;
    U.v4('pin', P.pin, P.grid); U.v4('look', P.formsh, 0, P.hspread, P.farside);
    U.v4('fog', P.fogstart, Math.max(P.fogend, P.fogstart + 0.2), P.fog, 0);
    U.v4('tDof', P.fauto === 'on' ? camDist : P.focus, P.dof * calm, P.fband, 0);     // (auto: focused on the point the camera looks at)
    U.v4('tRim', 0, 0, P.daynight, 0.03 + 0.6 * P.terminator); U.v3('tAtmo', hexRGB(P.atmoCol), P.atmo); U.v4('tAtmoK', 0, P.pnear, P.ssize);
    U.v3('tLow', [0, 0, 0]); U.v3('tHigh', [1, 1, 1]); U.v3('tColCol', hexRGB(P.colCol), P.colbright);
    U.v4('sShape', ...S.sh); U.v4('sShape2', S.donut, S.nB, S.shapeT, S.safe);
    U.v4('sDef', ...S.def); U.v4('sWarp', ...S.warp); U.v3('sDown', S.down, P.melt); U.v4('sBreath', ...S.breath, 0);
    U.v4('sFlow', P.speed * S.flowMul, P.turb, P.scale, P.cling);
    U.v4('sFlow2', P.loosen, P.thick, 6 * Math.pow(0.05, P.momentum), P.life > 3.0 ? 0 : 1 / P.life);   // (forever: they never die)
    U.v4('sImm', P.immeven, P.life > 3.0 ? 1 : 0, P.immstray === 'respawn' ? 1 : 0, 0);
    U.v4('sFlow3D', P.f3roll || 0, P.f3size || 1, P.f3shear || 0, 0);
    U.v4('sEmitM', P.femspeed ?? 1, P.femspread ?? 0.3, P.femgrav ?? 0, P.femdrag ?? 0); U.v4('sEmitM2', P.femturb ?? 0, P.femlife || 2, P.femscale || 1, P.femlifevar ?? 0); U.v4('sEmitM3', P.femfade ?? 0.12, P.femfadein ?? 0.03, 0, 0);   // (?? not ||: a 0 launch speed means none)
    U.v4('sFlow3', P.fdetail, P.fpitch, P.vrspin * 0.35 * ringW, S.shp.b === 4 || S.shp.b === 7 || S.shp.b === 12 ? 1 : 0);
    U.v3('sSeed', S.seed, fw);
    { /* lightning */
      const E = env.paused ? 0 : sdt;
      if (P.bmode === 'random') { if (Math.random() < P.brate * E) triggerStrike(P); bolt.lastBeat = null; }
      else if (P.bmode === 'beat' || P.bmode === 'bar') { const b = Math.floor(beats / (P.bmode === 'bar' ? 4 : 1)); if (bolt.lastBeat !== null && b !== bolt.lastBeat) triggerStrike(P); bolt.lastBeat = b; }
      else bolt.lastBeat = null;
      if (bolt.t >= 0) {
        bolt.t += E;
        if (!bolt.jolted && bolt.t >= bolt.lead) { bolt.jolted = true; if (P.bjolt > 0.001) { triggerRipple(bolt.start, P.bjolt * 1.3); triggerRipple(bolt.tip, P.bjolt * 0.7); } }
        if (bolt.t > bolt.life) bolt.t = -1;
      }
      const alive = bolt.t >= 0, ev = alive && bolt.t <= bolt.end ? boltEnv(bolt.t) : 0;
      const wid = Math.max(0.005, P.bwidth * R), aReach = Math.max(wid, P.breach * R), inLeader = alive && bolt.t < bolt.lead, eR = P.bemit > 0.001 ? P.bemitr * R : 0;
      U.v4('bBolt', ev * (P.bint > 0 ? 1 : 0), wid, alive ? (inLeader ? bolt.t / bolt.lead * bolt.maxO : 99) : 0, alive ? bolt.segs : 0);
      if (alive) U.v4('bBound', bolt.center[0], bolt.center[1], bolt.center[2], bolt.rad + Math.max(wid * 3, aReach, eR * 3));
      U.v4('bEmit', P.bemit * 1.5, Math.max(0.01, eR), inLeader ? 1 : 0, bolt.inside ? 1 : 0);
      const a0 = alive ? afterAmt(P, bolt.t, bolt.lead) : 0;
      if (prevBolt.t >= 0) { prevBolt.t += E; if (afterAmt(P, prevBolt.t, prevBolt.lead) <= 0 && prevBolt.t > prevBolt.lead) prevBolt.t = -1; }
      const a1 = prevBolt.t >= 0 ? (prevBolt.t < prevBolt.lead ? 0.6 : afterAmt(P, prevBolt.t, prevBolt.lead)) : 0;
      U.v4('bBolt2', a1 > 0 ? prevBolt.segs : 0, a1, a0, aReach / wid);
      U.v4('bBound2', prevBolt.center[0], prevBolt.center[1], prevBolt.center[2], prevBolt.rad + aReach);
      const pr = 0.35 * R;
      U.v4('bPull', ev > 0.001 ? P.bpull * Math.min(ev, 1.2) : 0, pr, alive ? bolt.rad + pr * 2.5 : 0, ev > 0.001 ? P.bpush * Math.min(ev, 1.2) : 0);
      U.v3('bCol', hexRGB(P.boltCol).map((v) => v * P.bint), 0.12 + 3.4 * P.bafall * P.bafall);
      S.boltT = (S.boltT || 0) + E; U.v4('bMisc', P.bcrackle, S.boltT, 0, 0);
      if (bolt.dirty) { env.engine.writeLanes(TABLE_BOLT, boltData); bolt.dirty = false; }
    }
    { /* emitters */
      const Em = S.em, per = Math.round(P.emcount * 4096), motes = Math.round(P.lnmotes);
      if (!env.paused) Em.clock += sdt;
      if (P.emcount > 0.005) {
        if (P.emfire === 'beat') { const bt = Math.floor(beats / +P.emevery); if (Em.beat !== null && bt !== Em.beat) emitBurst(P); Em.beat = bt; } else Em.beat = null;
        if (P.emfire === 'random' && Math.random() < P.emrate * sdt) emitBurst(P);
      }
      const end = env.count - motes, start = Math.max(0, end - per * 8);
      U.v4('sEmR', start, P.emcount > 0.005 ? end : start, Em.clock, 0); S.spark = [start, P.emcount > 0.005 ? end : start];
      Em.data.forEach((d, k) => { U.a4('sEm', k, d[0], d[1], d[2], d[3]); U.a4('sEmN', k, d[4], d[5], d[6], d[7]); });
      U.v4('sEmP', P.emspeed * R * 0.4, P.emspread, P.emgrav * R * 0.4, P.emdrag); U.v4('sEmP2', P.emlife, P.emsize, P.emturb, Math.max(1, per));
      const emK = P.emopac * 0.45 / Math.sqrt(Math.max(P.emcount, 0.05) / 0.3);
      U.v3('sEmCol', hexRGB(P.emCol).map((v) => v * emK)); U.v3('sEmHot', hexRGB(P.emHot).map((v) => v * emK * 1.3));
    }
    U.v4('sBurst', ...S.burst); U.v4('sBurst2', P.bpow * S.burstScale, S.gather.type, S.gather.e, P.gpow);
    let ripOn = 0;
    S.ripples.forEach((r, i) => { U.a4('sRip', i, ...r); U.data[U.map.sRipA + i] = S.rippleAmp[i]; if (r[3] >= 0) ripOn = 1; });
    U.v4('sRipP', P.rh, P.rs, P.rw, ripOn);
    const opR = 0.85 * half, opN = Math.min(env.shadowN || env.count, 1048576), shRw2 = 1.5 * Math.sqrt((globalThis.__IIsh || { S: 1024 }).S / 256) * 2 * half / (globalThis.__IIsh || { S: 1024 }).S;   // (depth spans every caster near Emitter 1; how dark each particle casts goes by this emitter's own footprint, so a bigger map doesn't darken it)
    U.v4('sLook', P.wrap, P.shadow, Math.pow(0.04, Math.max(0, Math.min(1, +P.shthru || 0))), P.sheen);   // z [light 2026-12-17] how fast the light dies inside the mass (1 = as before)
    U.v4('sLook2', P.glass, opR, 3 * (1.9 * R) * (1.9 * R) / (opN * shRw2 * shRw2), tail);
    U.v3('sCol', hexRGB(P.partCol));

    /* sim steps: always at least one, so the deformers stay live; fast-forward takes extra, smaller steps */
    if (env.paused) out.steps.push(0); else {   // (a jump's burst takes up to Quality smaller steps, so the fast-forward stays smooth)
      const sub = S.jumpJ > 1.0001 ? Math.max(Math.ceil(ms), Math.min(Math.round(P.ftjsteps || 4), Math.ceil(ms * S.jumpJ))) : Math.max(1, Math.ceil(ms));
      for (let i = 0; i < sub; i++) out.steps.push(dt * ms / sub); }
    {
      /* THE FINISH's film side (used by both responses): Slipstream's developing. Bloom from four halvings, halation, anamorphic streaks, a split that follows whatever moves, a light leak, gate weave. */
      const asp = env.aspect, un = S.lnUnit || Tracer.ZK * R, clk = S.lnClock || 0, cl = (v, m) => Math.max(-m, Math.min(m, v)), linC = (h) => hexRGB(h).map((v) => Math.pow(v, 2.2));
      const br = P.bradius * 2, w1 = Math.min(1.2, br * 0.6), w2 = Math.min(1.6, Math.max(0, br - 0.5) * 0.8), bn = 1 / (1 + w1 * (1 + w2));
      const f = new Float32Array(76), bg = hexRGB(P.bgCol), hc = linC(P.fhalCol), sc = linC(P.fstreakCol), lc = linC(P.fleakCol);
      const sm = P.fsplitmo, sa = 0, dirAmt = 0;   /* the frame split itself is the kit's Colour split now */
      const C = S.camV || { vy: 0, vp: 0, vd: 0 };
      const wv = P.fweave * env.PR, t = clk, Wd = env.W * env.PR, Hd = env.H * env.PR;
      const wx = (Math.sin(t * 5.3) + Math.sin(t * 8.7 + 1) * 0.7 + Math.sin(t * 13.1 + 2) * 0.4) / 2.1, wy = (Math.sin(t * 4.1 + 3) + Math.sin(t * 9.9 + 0.5) * 0.7 + Math.sin(t * 15.7 + 4) * 0.4) / 2.1;
      f.set([P.expo, P.bloom * bn * 1.6, P.vignette, P.film, clk, asp, P.fhal * bn, P.fhalthr, bg[0], bg[1], bg[2], Math.max(-3, Math.min(3, P.flens + (reduceMotion ? 0 : lensEnv(P)) * P.klens * 2.4)), hc[0], hc[1], hc[2], 0,
        sc[0], sc[1], sc[2], P.fstreak > 0 ? P.fstreak * 1.2 : 0, Math.cos(sa) * dirAmt / asp, Math.sin(sa) * dirAmt, 0, sm,
        cl(-C.vy * 0.02 * sm, 0.03) / asp, cl(C.vp * 0.02 * sm, 0.03), cl(-C.vd * 0.012 * sm, 0.02), 0, -9, -9, 0.01, 0, 0, 0, wx * wv / Wd, wy * wv / Hd]);
      const vp = M4.mul(S.proj, M4.mul(S.view, S.modelE)), scaleAt = (w) => 1 / Math.tan(fov / 2) / (2 * Math.max(w / un, 0.2));
      const uvOf = (q) => { const w = vp[3] * q[0] + vp[7] * q[1] + vp[11] * q[2] + vp[15]; return [(vp[0] * q[0] + vp[4] * q[1] + vp[8] * q[2] + vp[12]) / w * 0.5 + 0.5, (vp[1] * q[0] + vp[5] * q[1] + vp[9] * q[2] + vp[13]) / w * 0.5 + 0.5, w]; };
      let lk = P.fleakbase, la = P.fleakang * Math.PI / 180, best = 0;
      const E = S.lnEv;
      if (E) for (let k = 0; k < 6; k++) {
        const kind = E.kind[k], age = clk - E.t0[k]; if (!kind || age < 0) continue;
        if (kind === 1 && age <= LB.life * 1.6) { const kk = age / (LB.life * 1.6), en = Math.min(1, age / 0.12) * (1 - kk) * (1 - kk) * P.fleak; lk += en; if (en > best) { best = en; la = E.ang[k]; } }
        const life = kind === 1 ? LB.life : LB.rlife; if (age > life) continue;
        const u = uvOf(E.p[k]); if (u[2] < 0.1 * un) continue;
        const sc2 = scaleAt(u[2]), kk = age / life, o = 36 + k * 4;
        f[o] = u[0]; f[o + 1] = u[1];
        if (kind === 1) { const front = LB.speed * age; f[o + 2] = front * sc2; f[o + 3] = (0.16 + front * 0.13) * sc2 * 1.3; f[60 + k] = LB.str * (1 - kk) * (1 - kk) * 0.05; }
        else { f[o + 2] = (LB.rsp * age - LB.rlen * 0.4) * sc2; f[o + 3] = LB.rlen * 0.9 * sc2; f[60 + k] = LB.rh * Math.pow(1 - kk, 1.5) * 0.07; }
      }
      const PV = S.ptrUV || (S.ptrUV = { ok: false, x: 0, y: 0, vx: 0, vy: 0 });
      if (S.linesOn && S.lvPtr > 0.002) {
        const u = uvOf(S.ptr);
        if (u[2] > 0.1 * un) {
          if (PV.ok && rawDt > 0) { const kf = 1 - Math.exp(-rawDt * 10); PV.vx += ((u[0] - PV.x) / rawDt - PV.vx) * kf; PV.vy += ((u[1] - PV.y) / rawDt - PV.vy) * kf; }
          PV.x = u[0]; PV.y = u[1]; PV.ok = true;
          f[28] = u[0]; f[29] = u[1]; f[30] = S.lvPtr * R / un * scaleAt(u[2]); f[32] = cl(PV.vx * 0.02, 0.03); f[33] = cl(PV.vy * 0.02, 0.03);
        }
      } else { PV.ok = false; PV.vx = PV.vy = 0; }
      f[68] = Math.cos(la); f[69] = Math.sin(la); f[70] = lk; f[71] = clk; f[72] = lc[0]; f[73] = lc[1]; f[74] = lc[2]; f[75] = Math.sin(t * 3.3 + 1.3) * wv * 0.00025;
      out.film = { refr: [P.frefr + kA * P.krefr * 1.2, P.frefrrad, P.frefrdisp], streak: P.fstreak, sdir: [Math.cos(P.fstreakang * Math.PI / 180), Math.sin(P.fstreakang * Math.PI / 180)], slen: P.fstreaklen, sthr: P.fstreakthr, w1, w2, fin: f };
    }
    out.shadow = P.shadow > 0.001;
    { /* the light grid, backlit scattering, the sky */
      const on = lgOn(P); out.lgrid = on;
      // (the grid fits the shape, not the outer layer: stretching it out there would coarsen it and change how the shape itself is lit)
      const ext = Math.max(1.55 * R * (1 + Math.max(0, P.stretch)) * Math.max(1, S.box[0], S.box[1], S.box[2]), env.gridR || 0, S.fieldOn ? Math.max(...S.fieldB) * 1.05 : 0);   // (fitted to the emitters' own shapes, as one shape's is)
      const n = Math.max(1, (env.sceneCount || env.count) * (1 - Math.min(0.95, P.lines)) * (1 - 0.9 * Math.min(1, P.nouter) * (1 - Math.min(0.95, P.fill)))), occ = LG * LG * LG * 0.025;   // a surface fills about 2.5% of the grid's cells
      const stride = Math.max(1, Math.round(n / 131072));
      U.v4('lgBox', ext, occ / n, P.lgshadow * 14, P.lgao * 2.5);
      U.v4('lgP', P.lgbounce * 1.6, occ / n * 2.0, on && P.shadow < 0.001 && P.lgshadow > 0.001 ? 1 : 0, stride);
      U.v4('lScat', P.scatg, P.scatter, P.keysoft, 0);
      U.v4('skyTop', ...hexRGB(P.skyCol).map((v) => v * 0.6), P.skyamt); U.v3('skyBot', hexRGB(P.groundCol).map((v) => v * 0.6));
    }
    out.calm = calm; out.kick = [kA * P.ksat * 1.2, kA * P.ksat * 0.8, kA * P.ksat * 1.6];
    out.brk = ekb; out.brkSeed = G.brk ? G.brk.seed + Math.floor(S.realT * 24) * 0.13 : 0; out.stT = S.stT;
    return out;
  }
  function preStep(h, P, first, k) {
    S.flowT += h * P.speed * S.flowMul * (S.jumpJ == null ? 1 : S.jumpJ) * (P.fchange == null ? 1 : +P.fchange);   // (jump: the flow's own currents fast-forward too)
    UNI.v4('time', h, S.shown.sim, S.flowT, S.sparkT); UNI.set1('count', 3, first ? 1 : 0);
    UNI.v4('tBlast', k === 0 ? S.blastNow : 0, S.blastDir || 0, S.maxD || 2.5, 0);
  }

  return {
    state: S, geo: { project, normalAt, sdfJS }, shapeWGSL: SDF, features, keyOf, buildSim, buildSolid, buildShade, update, preStep, warm: 90,
    reseed() { S.seed = [Math.random() * 50, Math.random() * 50, Math.random() * 50]; S.flowT = 0; },
    ray(ndc) { if (!S.proj) return null; const v = S.view, x = (ndc[0] + S.proj[8]) / S.proj[0], y = (ndc[1] + S.proj[9]) / S.proj[5];
      const dw = V.norm([v[0] * x + v[1] * y - v[2], v[4] * x + v[5] * y - v[6], v[8] * x + v[9] * y - v[10]]); return { o: camLocal(), d: M4.dirT(S.model, dw) }; },
    tap(ndc) { const hit = pick(ndc, true); if (hit) triggerRipple(hit, 1); },
    dbl(ndc) { const at = pick(ndc, true) || undefined; triggerBurst(at); },
    actions: { burst: () => { triggerBurst(); }, intro: () => { S.lnT0 = S.lnClock || 0; }, strike: (P) => triggerStrike(P), emit: (P) => emitBurst(P),
      shuffleLights: () => { S.fl.forEach((L) => { L.dir = V.rand(); L.axis = V.rand(); L.off = V.rand(); L.r = L.r.map(() => Math.random()); L.hue = Math.random(); L.init = false; }); S.cluster.dir = V.rand(); }, ripple: () => triggerRipple(), collapse: () => triggerGather(1), spread: () => triggerGather(2), pulse: (P) => triggerPulse(P),
      kick, shockwave: () => shockwave(), glitch: (P) => fireGlitches(P, true), newRelief },
  };
})();
const Field = makeField(1);
