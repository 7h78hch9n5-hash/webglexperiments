/* Emitters · network.js: the network of marks and links.
   One of nine plain scripts loaded in order by index.html (base, shaders, engine, sim, light, field, lines, network, app); they share one
   global scope, exactly as when they were one script. `npm run save` puts them back into one file for a saved version. */
'use strict';
/* ===================================================================== THE NETWORK
   Links between the particles themselves.

   NODES     K particles of the field, taken at even steps through it, are nodes. They are ordinary particles of whatever kind they
             happen to be (flowing, pinned, inside, on a line), so they sit on the shape, ride its relief and
             answer every force; the shade kernel only draws them larger. A share of them form an OUTER layer,
             held far out from the shape, whose links become the long rays.
   LINKS     each node is given a fixed set of partners (chosen from the seed, some nodes far more popular
             than others). A link can show always, or only while its two nodes are close. Every link is cut
             into pieces; a piece is one draw record, written by the link kernel below, which reads the two
             nodes' places straight from the particle layer's geometry buffer. Pulses, flashes, growth from a
             source and packets of signal are all brightness along the link.
   OVERLAY   labels and a tracking display for the first few nodes, drawn on a 2D canvas over the picture from
             positions read back from the GPU.

   Metal: one more kernel (geometry buffer -> draw records), two small buffers (partners, hops), a blit to read
   a few node positions back, one CoreGraphics layer.
   ============================================================================================ */
const NET_MAX_NODES = 262144, NET_MAX_EDGES = 524288;
/* the Marks slider steps through these counts, finely at the low end where every mark shows */
const MARKS = [0, 8, 12, 16, 20, 24, 32, 40, 48, 56, 64, 72, 80, 90, 100, 110, 120, 140, 160, 180, 200, 220, 260, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000, 1200,
  1400, 1600, 2000, 2500, 3000, 4000, 5000, 6000, 8000, 10000, 12000, 16000, 20000, 25000, 32000, 40000, 50000, 65536, 80000, 100000, 131072, 160000, 200000, 262144];
const markCount = (P) => MARKS[Math.max(0, Math.min(MARKS.length - 1, Math.round(P.nmarks || 0)))];
const markIndex = (n) => { let b = 0; MARKS.forEach((m, i) => { if (Math.abs(m - n) < Math.abs(MARKS[b] - n)) b = i; }); return b; };
/* NEAREST: the marks (up to 65536) are dropped into a coarse grid of cells at least a reach wide; each then looks only
   through the 27 cells round its own and keeps its few nearest within reach, each pair once. By kind does the same among
   the marks of one kind (or within / between the two layers). Writes the partner list the link kernel draws. */
const NEAR_G = 40, NEAR_CAP = 64, NEAR_MAX = 65536;
const WGSL_NEAR = WGSL_COMMON + `
@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var<storage, read> GS: array<GRec>;
@group(0) @binding(2) var<storage, read_write> EDGES: array<u32>;
@group(0) @binding(3) var<storage, read_write> CNT: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> SLOT: array<u32>;
const G = ${NEAR_G}u; const CAP = ${NEAR_CAP}u;
fn emitterOf(i: u32) -> u32 {                               // which group a node is in: over several emitters, its emitter (0 = Emitter 1); else outer layer or not
  if (U.eNet.x < 0.5) { return select(0u, 1u, rnd4(i + 0x68bc21ebu).w < U.nNode.y && floor(GS[i].d.z + 0.01) != 2.0); }
  return u32(GS[i].d.y + 0.5);                              // (the node set carries each node's emitter)
}
fn outerAt(i: u32) -> bool { return emitterOf(i) != 0u; }
fn kindOk(i: u32) -> bool {
  if (GS[i].d.z > 4.5) { return false; }
  if (U.lkK.x < 1.5 || U.lkK.y > 5.5) { return true; }
  let c = floor(GS[i].d.z + 0.01); let outer = outerAt(i); let k = U.lkK.y;
  if (k < 0.5) { return c == 1.0; } if (k < 1.5) { return c == 0.0; } if (k < 2.5) { return c == 2.0; } if (k < 3.5) { return c == 3.0; }
  if (k < 4.5) { return outer; } return !outer && c != 2.0;
}
fn cellOf(p: vec3f) -> vec3i { return clamp(vec3i(floor((p + vec3f(U.lkK.w)) / U.lkK.z)), vec3i(0), vec3i(i32(G) - 1)); }
fn cellIx(c: vec3i) -> u32 { return (u32(c.z) * G + u32(c.y)) * G + u32(c.x); }
fn count() -> u32 { return u32(U.lkN.x); }                  // how many marks take part (the JS side caps it)
@compute @workgroup_size(64)
fn clear(@builtin(global_invocation_id) gid: vec3u) { if (gid.x < G * G * G) { atomicStore(&CNT[gid.x], 0u); } }
@compute @workgroup_size(64)
fn insert(@builtin(global_invocation_id) gid: vec3u) {
  let a = gid.x; if (a >= count()) { return; }
  let ia = a * max(u32(U.nBr.w), 1u); if (!kindOk(ia)) { return; }
  let c = cellIx(cellOf(GS[ia].a.xyz)); let n = atomicAdd(&CNT[c], 1u);
  if (n < CAP) { SLOT[c * CAP + n] = a; }
}
@group(0) @binding(5) var<storage, read_write> MEM: array<u32>;   // per mark: its partners last frame (+1, 0 empty; top byte: frames held), the last slot its nearest rival
/* Partners are found from three sources: the ones it had last frame (so links hold steady), the grid cells around it
   (for near neighbours), and a few marks drawn at random each frame (so long reaches and crowded cells still find their
   way). Incumbents get a head start, so a link changes only when a clearly closer partner turns up. */
fn mix32(x: u32) -> u32 { var h = x * 0x9E3779B1u; h ^= h >> 15u; h *= 0x85EBCA77u; h ^= h >> 13u; return h; }
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let K = count(); let a = gid.x; if (a >= K) { return; }
  let st = max(u32(U.nBr.w), 1u); let kk = u32(U.mk.z); let ia = a * st;
  var bd = array<f32, 7>(1e9, 1e9, 1e9, 1e9, 1e9, 1e9, 1e9); var bi = array<u32, 7>(a, a, a, a, a, a, a); var bg = array<u32, 7>(0u, 0u, 0u, 0u, 0u, 0u, 0u);   // (bg: frames held)
  if (kindOk(ia)) {
    let pa = GS[ia].a.xyz; let r2 = U.mk.w * U.mk.w; let c0 = cellOf(pa); let oa = outerAt(ia);
    let glitch = U.lkN.z > 0.0 && f32(mix32(a * 2654435761u + u32(U.lkN.w) * 40503u) & 0xFFFFu) / 65536.0 < U.lkN.z;   // this mark picks again from scratch
    for (var t = 0u; t <= kk && !glitch; t++) {             // last frame's partners, each with a head start
      let m = MEM[a * 8u + t];
      if (m != 0u) { let b = (m & 0xFFFFFFu) - 1u; let bias = 0.7; let age = min((m >> 24u) + 1u, 255u);
        if (b > a && b < K) {
          let ib = b * st;
          if (kindOk(ib)) {
            let dv = GS[ib].a.xyz - pa; let dd = dot(dv, dv); let d2 = dd * bias;
            var ok = dd <= r2 && d2 < bd[kk];
            if (ok && U.lkK.x > 1.5 && U.lkK.y > 5.5) { let same = emitterOf(ia) == emitterOf(ib); ok = (U.lkK.y < 6.5) == same; }   // within each layer, or only between the two
            if (ok) { for (var q = 0u; q <= kk; q++) { if (bi[q] == b) { ok = false; } } }
            if (ok) {
              var j = kk;
              loop { if (j == 0u || bd[j - 1u] <= d2) { break; } bd[j] = bd[j - 1u]; bi[j] = bi[j - 1u]; bg[j] = bg[j - 1u]; j--; }
              bd[j] = d2; bi[j] = b; bg[j] = age;
            }
          }
        }
      }
    }
    for (var dz = -1; dz <= 1 && !glitch; dz++) { for (var dy = -1; dy <= 1; dy++) { for (var dx = -1; dx <= 1; dx++) {   // the grid round it (a glitching mark takes only random picks)
      let cc = c0 + vec3i(dx, dy, dz);
      if (any(cc < vec3i(0)) || any(cc >= vec3i(i32(G)))) { continue; }
      let ci = cellIx(cc); let n = min(atomicLoad(&CNT[ci]), CAP);
      for (var sl = 0u; sl < n; sl++) { let b = SLOT[ci * CAP + sl]; let bias = 1.0; let age = select(0u, 255u, glitch);
        if (b > a && b < K) {
          let ib = b * st;
          if (kindOk(ib)) {
            let dv = GS[ib].a.xyz - pa; let dd = dot(dv, dv); let d2 = dd * bias;
            var ok = dd <= r2 && d2 < bd[kk];
            if (ok && U.lkK.x > 1.5 && U.lkK.y > 5.5) { let same = emitterOf(ia) == emitterOf(ib); ok = (U.lkK.y < 6.5) == same; }   // within each layer, or only between the two
            if (ok) { for (var q = 0u; q <= kk; q++) { if (bi[q] == b) { ok = false; } } }
            if (ok) {
              var j = kk;
              loop { if (j == 0u || bd[j - 1u] <= d2) { break; } bd[j] = bd[j - 1u]; bi[j] = bi[j - 1u]; bg[j] = bg[j - 1u]; j--; }
              bd[j] = d2; bi[j] = b; bg[j] = age;
            }
          }
        }
      }
    } } }
    if (a + 1u < K) {                                         // a few drawn at random
      for (var t = 0u; t < 24u; t++) { let b = a + 1u + mix32(a * 977u + t * 131u + u32(U.lkN.y) * 7919u) % (K - a - 1u); let bias = 1.0; let age = select(0u, 255u, glitch);
        if (b > a && b < K) {
          let ib = b * st;
          if (kindOk(ib)) {
            let dv = GS[ib].a.xyz - pa; let dd = dot(dv, dv); let d2 = dd * bias;
            var ok = dd <= r2 && d2 < bd[kk];
            if (ok && U.lkK.x > 1.5 && U.lkK.y > 5.5) { let same = emitterOf(ia) == emitterOf(ib); ok = (U.lkK.y < 6.5) == same; }   // within each layer, or only between the two
            if (ok) { for (var q = 0u; q <= kk; q++) { if (bi[q] == b) { ok = false; } } }
            if (ok) {
              var j = kk;
              loop { if (j == 0u || bd[j - 1u] <= d2) { break; } bd[j] = bd[j - 1u]; bi[j] = bi[j - 1u]; bg[j] = bg[j - 1u]; j--; }
              bd[j] = d2; bi[j] = b; bg[j] = age;
            }
          }
        }
      }
    }
  }
  for (var q = 0u; q < 8u; q++) { MEM[a * 8u + q] = select(0u, ((bi[q] + 1u) & 0xFFFFFFu) | (bg[q] << 24u), q <= kk && bi[q] != a); }
  // each link carries a weight in its top byte (stored as 255 - weight, so links from the CPU read as full): it fades out
  // as its two ends near the reach, and as a rival comes close enough to take its place, so links hand over instead of popping
  let dn = sqrt(bd[kk]); let reach = U.mk.w;
  for (var s = 0u; s < kk; s++) {
    let d = sqrt(bd[s]);
    let w = clamp((dn - d) / max(0.3 * dn, 1e-6), 0.0, 1.0) * (1.0 - smoothstep(0.7 * reach, reach, d)) * smoothstep(0.0, 24.0, f32(bg[s]));   // a new link fades in
    let q = 255u - u32(round(clamp(w, 0.0, 1.0) * 255.0));
    EDGES[(a * kk + s) * 2u] = a; EDGES[(a * kk + s) * 2u + 1u] = (bi[s] & 0xFFFFFFu) | (q << 24u);
  }
}`;
/* (the kernel carries the field's shape, so it is built again whenever the shape's own code changes) */
const WGSL_LINKS = (shapeCode) => WGSL_COMMON + `
@group(0) @binding(0) var<uniform> U: Uni;
` + shapeCode + `
@group(0) @binding(1) var<storage, read> GS: array<GRec>;       // the particle layer's placed particles: the nodes are its first U.nNode.x
@group(0) @binding(2) var<storage, read> EDGES: array<u32>;     // two node indices per link
@group(0) @binding(3) var<storage, read> HOPS: array<f32>;      // per node: links from the source (< 0: not reached)
@group(0) @binding(4) var<storage, read_write> DS: array<DRec>;
fn hue(h: f32) -> vec3f { return clamp(abs(fract(h + vec3f(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, vec3f(0.0), vec3f(1.0)); }
fn nodeFade(dz: f32) -> f32 { let f = fract(dz); return clamp(1.0 - (f - select(0.0, 0.5, f >= 0.5)) / 0.24, 0.0, 1.0); }   // particle mode, packed by the sim
@group(0) @binding(5) var<storage, read> PD: array<DRec>;     // the particles as drawn: a link can take their colours
@group(0) @binding(6) var<storage, read> PS: array<PRec>;
struct HZ { n: atomic<u32>, p0: u32, p1: u32, p2: u32, L: array<vec4f, 96> };
@group(0) @binding(7) var<storage, read_write> HZB: HZ;
@group(0) @binding(8) var<storage, read> SPK: array<f32>;  // each particle's sparkle, to leave out of the links when asked   // flashing links that light the haze: each its two ends and its light     // the particles' state: their life, so links fade as their ends are born and die
fn emitterOf(i: u32) -> u32 {                               // which group a node is in: over several emitters, its emitter (0 = Emitter 1); else outer layer or not
  if (U.eNet.x < 0.5) { return select(0u, 1u, rnd4(i + 0x68bc21ebu).w < U.nNode.y && floor(GS[i].d.z + 0.01) != 2.0); }
  return u32(GS[i].d.y + 0.5);                              // (the node set carries each node's emitter)
}
fn isOuter(j: u32) -> f32 { return select(0.0, 1.0, emitterOf(j) != 0u); }   // the other group: the outer layer, or another emitter than the first   // the outer layer: the same draw the sim kernel makes
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let off = DRec(vec4f(0.0, 0.0, -1.0, 0.0), vec4f(0.0), vec4f(1.0, 0.0, 0.0, 0.0));
  let E = u32(U.nNet.x); let N = u32(U.nNet.y);
  if (i >= N) { return; }
  if (E == 0u) { DS[i] = off; return; }
  let S = max(N / E, 1u);                                     // pieces per link
  let e = i / S; let seg = f32(i % S);
  if (e >= E) { DS[i] = off; return; }
  let stride = max(u32(U.nBr.w), 1u);                         // node j is particle j * stride
  let rawB = EDGES[e * 2u + 1u]; let ew = 1.0 - f32(rawB >> 24u) / 255.0;   // (the weight nearest-links carry; partner links read 1)
  let ia = EDGES[e * 2u] * stride; let ib = (rawB & 0xFFFFFFu) * stride;
  if (ia == ib) { DS[i] = off; return; }
  let ga = GS[ia]; let gb = GS[ib];
  if (ga.d.z > 4.5 || gb.d.z > 4.5) { DS[i] = off; return; }
  // a flowing particle that dies and is born again elsewhere takes its links with it: fade them across the jump, as the particle itself fades
  let lfA = select(smoothstep(0.0, 0.12, PS[ia].b.w) * (1.0 - smoothstep(0.97, 1.0, PS[ia].b.w)), 1.0, ga.d.z > 0.75);
  let lfB = select(smoothstep(0.0, 0.12, PS[ib].b.w) * (1.0 - smoothstep(0.97, 1.0, PS[ib].b.w)), 1.0, gb.d.z > 0.75);
  var kind = isOuter(ia) + isOuter(ib);                           // 0 inner link, 1 inner to outer, 2 outer link
  if (U.eNet.x > 0.5) {                                           // [across 2026-12-15] over several emitters: 0 = inside one emitter (any of them), 1 = from one to another
    let same = emitterOf(ia) == emitterOf(ib); kind = select(1.0, 0.0, same);
    if (U.eNet.x > 1.5 && ((U.eNet.x < 2.5) != same)) { DS[i] = off; return; }   // Links run: only inside each emitter, or only between them
  }
  let rnd = rnd4(e * 7919u + 13u).x; let time = U.nNet2.z;
  var base = select(select(U.nBr.z, U.nBr.y, kind < 1.5), U.nBr.x, kind < 0.5);
  if (U.nNode.z > 0.5 && (kind < 0.5 || U.nNode.z > 1.5)) {   // only while close: the link fades out as its nodes part
    let reach = U.nNode.w * select(3.0, 1.0, kind < 0.5);
    base *= 1.0 - smoothstep(0.65 * reach, reach, length(ga.a.xyz - gb.a.xyz));
  }
  base *= min(nodeFade(ga.d.z), nodeFade(gb.d.z)) * ew * min(lfA, lfB);
  if (base < 0.0005) { DS[i] = off; return; }
  let inside = floor(ga.d.z + 0.01) == 2.0 || floor(gb.d.z + 0.01) == 2.0;   // a particle inside the shape links through it freely
  if (kind > 0.5 && !inside) {                                // otherwise only links between inner nodes may pass through the shape
    let oa = isOuter(ia) > 0.5 && kind < 1.5;                 // walk it from its inner end (or from either end, for two outer nodes)
    let p0 = select(ga.a.xyz, gb.a.xyz, oa); let p1 = select(gb.a.xyz, ga.a.xyz, oa);
    let len = length(p1 - p0); let dir = (p1 - p0) / max(len, 1e-5); let Rs = U.sShape.w;
    let s0 = select(0.0, min(0.12 * Rs, len), kind < 1.5);   // an inner node sits on the surface: start a little way along
    // evenly spaced samples (not a sphere trace, whose steps jump as the ends move) and a soft edge: a link dims as it grazes the shape
    var md = 1e9;
    for (var k = 0; k < 16; k++) { md = min(md, sdf(p0 + dir * mix(s0, len, (f32(k) + 0.5) / 16.0))); }
    base *= smoothstep(-0.04 * Rs, 0.04 * Rs, md);
    if (base < 0.0005) { DS[i] = off; return; }
  }
  let A = U.viewProj * (U.model * vec4f(ga.a.xyz, 1.0)); let B = U.viewProj * (U.model * vec4f(gb.a.xyz, 1.0));
  let nr = 0.08;                                              // links run past the camera: keep the part in front of it
  if (A.w < nr && B.w < nr) { DS[i] = off; return; }
  var tA = 0.0; var tB = 1.0;
  if (A.w < nr) { tA = (nr - A.w) / (B.w - A.w); }
  if (B.w < nr) { tB = (nr - A.w) / (B.w - A.w); }
  let Ac = mix(A, B, tA); let Bc = mix(A, B, tB);
  let a2 = Ac.xy / Ac.w; let b2 = Bc.xy / Bc.w;
  let PR = U.viewport.z;
  let dpx = (b2 - a2) * 0.5 * U.viewport.xy; let Lpx = length(dpx);
  if (Lpx < 0.5) { DS[i] = off; return; }
  let hl2 = Lpx / f32(S) * 0.5;                               // this piece: its middle and half its length, on screen
  let s = (seg + 0.5) / f32(S);
  let ndc = mix(a2, b2, s);
  let m = hl2 * 2.0 / U.viewport.xy + 0.02;
  if (abs(ndc.x) > 1.0 + m.x + m.y || abs(ndc.y) > 1.0 + m.x + m.y) { DS[i] = off; return; }
  let u = s * Ac.w / (Bc.w + s * (Ac.w - Bc.w));              // the same place, measured along the link in space
  let t = mix(tA, tB, u); let w = mix(Ac.w, Bc.w, u);
  let near = clamp(U.nNet2.y / w, 0.0, 1.8);
  var br = base * pow(near, U.nNet2.x);                       // far links are dimmer
  var grow = 0.0;                                             // how much wider than the line this piece glows
  if (U.nPulse.x > 0.001) {                                   // pulses: waves of brightness running along the links
    let pm = U.nPulse2.x; var pt = t; var po = 0.0;
    if (pm > 5.5) { pt = 0.0; po = rnd * 7.0; } else if (pm > 4.5) { po = rnd; }
    else if (pm > 3.5) { pt = length(mix(ga.a.xyz, gb.a.xyz, t)) / (3.0 * U.sShape.w); }
    else if (pm > 2.5) { pt = select(t, 1.0 - t, isOuter(ia) > isOuter(ib)); } else if (pm > 1.5) { pt = select(1.0 - t, t, isOuter(ia) > isOuter(ib)); }
    else if (pm > 0.5) { pt = 1.0 - t; }
    let wv = pow(0.5 + 0.5 * cos(6.2831853 * (pt * U.nPulse.z - U.nPulse.y + po)), 1.0 + U.nPulse.w * 12.0);
    br *= 1.0 + U.nPulse.x * 3.0 * wv - 0.6 * min(U.nPulse.x, 1.0) * (1.0 - wv);
  }
  let ha = HOPS[ia / stride]; let hb = HOPS[ib / stride]; let hop = mix(ha, hb, t);
  if (U.nSig2.z > 0.5) {                                      // growth: the network builds itself outward from its source, hop by hop
    if (ha < 0.0 || hb < 0.0) { DS[i] = off; return; }
    let g = U.nSig2.y - hop - rnd * U.nSig2.w;
    if (g < 0.0) { DS[i] = off; return; }
    br *= 1.0 + 3.0 * exp(-g * 5.0);                          // the growing tip is bright
  }
  if (U.nSig.x > 0.5 && abs(ha - hb) > 0.5 && ha >= 0.0 && hb >= 0.0) {   // signal: packets leave the source and branch at every node
    let d = abs(fract((hop - U.nSig.z) / U.nSig.y + 0.5) - 0.5) * U.nSig.y;
    let g = exp(-d * d / (U.nSig.w * U.nSig.w));
    br += U.nSig2.x * 0.15 * g; grow = max(grow, g * U.nColB.w * 0.5);
  }
  var flF = 0.0;
  if (U.nFlash.x > 0.001) {                                   // random flashes: now and then a whole link flares and dies away
    let tg = U.nPulse2.y;
    let ok = tg < 0.5 || (tg < 1.5 && kind < 0.5) || (tg > 1.5 && tg < 2.5 && kind > 0.5 && kind < 1.5) || (tg > 2.5 && tg < 3.5 && kind > 1.5) || (tg > 3.5 && kind > 0.5);
    if (ok) {
      let ft = time * U.nFlash.x + rnd * 17.0; let cyc = floor(ft);
      if (hash12(vec2f(f32(e % 4096u) + 0.5, cyc)) < U.nFlash.y) {
        let f = exp(-U.nFlash.w * (ft - cyc) / U.nFlash.x);
        br += U.nFlash.z * 0.2 * f; grow = max(grow, f * U.nColA.w * 0.5); flF = f;
      }
    }
  }
  var col = U.nColA.rgb; let cm = U.nPulse2.z;
  if (cm > 3.5) { col = hue(rnd); } else if (cm > 2.5) { col = hue(t + rnd); }
  else if (cm > 1.5) { col = mix(U.nColA.rgb, U.nColB.rgb, clamp((w - U.nNet2.y) / (1.2 * U.nNet2.y) + 0.5, 0.0, 1.0)); }
  else if (cm > 0.5) { col = mix(U.nColA.rgb, U.nColB.rgb, clamp(kind * 0.6, 0.0, 1.0)); }
  if (cm > 4.5) {                                             // from the particles: each end's colour as drawn, lit, sparkling, heated
    var pa = PD[ia].b; var pb = PD[ib].b;
    if (U.sparkB.w > 0.5 && U.spark.x > 0.001) {              // the links leave the particles' sparkle out
      let sk = U.sparkCol.rgb * 3.0 * U.sparkCol.w; let sa = SPK[ia]; let sb = SPK[ib];
      pa = vec4f(max(pa.rgb - sk * sa, vec3f(0.0)), pa.a); pb = vec4f(max(pb.rgb - sk * sb, vec3f(0.0)), pb.a);
      if (sa > 0.01 && sb <= 0.01) { pa = vec4f(pb.rgb, pa.a); } else if (sb > 0.01 && sa <= 0.01) { pb = vec4f(pa.rgb, pb.a); }   // a sparkling end takes the steady end's colour
      else if (sa > 0.01 && sb > 0.01) { let c = U.nColA.rgb * 0.5; pa = vec4f(min(pa.rgb, c), pa.a); pb = vec4f(min(pb.rgb, c), pb.a); }
    }
    let ka = select(pa.rgb, pb.rgb, pa.a < 0.002); let kb = select(pb.rgb, pa.rgb, pb.a < 0.002);
    col = mix(ka, kb, t); if (pa.a < 0.002 && pb.a < 0.002) { col = U.nColA.rgb; }
  }
  if (abs(U.nPulse2.w) > 1e-4) { col = hueTurn(col, U.nPulse2.w * 6.2831853); }
  if (U.nHaze.x > 0.001 && flF > 0.12 && u32(seg) == S / 2u) {   // a strong flash lights the haze round it (one record per link)
    let slot = atomicAdd(&HZB.n, 1u);
    if (slot < 32u) { HZB.L[slot * 3u] = vec4f(ga.a.xyz, flF * U.nHaze.x * 0.06); HZB.L[slot * 3u + 1u] = vec4f(gb.a.xyz, 0.0); HZB.L[slot * 3u + 2u] = vec4f(col, 0.0); }
  }
  br *= 1.0 - U.nNet2.w * smoothstep(U.fog.x, U.fog.y, w);
  var R = U.nNet.w * 0.5 * PR * clamp(sqrt(near), 0.35, 1.6) * (1.0 + grow);
  if (R < 0.6 * PR) { br *= (R / (0.6 * PR)) * (R / (0.6 * PR)); R = 0.6 * PR; }   // a thin line keeps its light instead of vanishing
  if (U.tDof.y * U.nDof.x > 0.001) {                          // depth of field: out of focus, this piece of the link widens and thins out
    let coc = max(abs(w - U.tDof.x) - U.tDof.z, 0.0) / w * U.tDof.y * U.nDof.x * 40.0 * PR;
    let Rb = min(max(R, coc), 22.0 * PR);
    br *= R / Rb; R = Rb;
  }
  if (br < 0.003) { DS[i] = off; return; }
  let period = U.nNet.z * PR;                                 // dots this far apart; under a pixel and a half it is a plain line
  let dots = period >= 1.5 * PR && R < 0.45 * period;         // (blurred wider than the gaps, the dots run together)
  // a.w carries where the row of dots stands at this piece's middle, so the rows of neighbouring pieces meet
  DS[i] = DRec(vec4f(ndc, R, select(0.0, fract((seg * 2.0 + 1.0) * hl2 / period), dots)), vec4f(col * max(br, 1.0), min(br, 1.0)), vec4f(dpx / Lpx, hl2, select(-0.5, -period, dots)));
}`;

const Net = (() => {
  const mulberry32 = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const N = { K: 0, E: 0, key: '', maxDepth: 1, t: 0, growT: 0, sigT: 0, pulseT: 0, hueT: 0, growPhase: 99, dirty: false,
    edges: new Uint32Array(NET_MAX_EDGES * 2), hops: new Float32Array(NET_MAX_NODES), deg: new Uint32Array(NET_MAX_NODES),
    track: [], trackT: 0, scanT: 0, last: [] };

  /* who is linked to whom. Node j gets `per` partners; low-numbered nodes are chosen far more often when Hub skew is up. */
  function build(P, K, cap) {
    const r = mulberry32(Math.round(P.nseed) * 7919 + 13), per = Math.round(P.nlpn), C = Math.max(1, Math.round(P.nclusters));
    const E = K < 2 ? 0 : Math.min(K * per, cap, NET_MAX_EDGES);
    N.K = K; N.E = E; N.deg.fill(0);
    const adj = Array.from({ length: K }, () => []);
    for (let e = 0; e < E; e++) {
      const a = e % K; let b = Math.min(K - 1, Math.floor(Math.pow(r(), 1 + P.nhub) * K));
      if (C > 1 && b % C !== a % C && r() > P.ncbridge) b = Math.min(K - 1, a % C + C * Math.floor(Math.pow(r(), 1 + P.nhub) * Math.floor(K / C)));   // clusters: most links stay within their own
      if (b === a) b = (a + 1 + Math.floor(r() * (K - 1))) % K;
      N.edges[e * 2] = a; N.edges[e * 2 + 1] = b; N.deg[a]++; N.deg[b]++; adj[a].push(b); adj[b].push(a);
    }
    /* hops from the source(s), for growth and signal */
    N.hops.fill(-1); N.maxDepth = 1;
    const q = [];
    for (let k = 0; k < Math.max(1, Math.round(P.nsources)) && k < K; k++) { const j = P.nsource === 'random' ? Math.floor(r() * K) : k; if (N.hops[j] < 0) { N.hops[j] = 0; q.push(j); } }
    for (let h = 0; h < q.length; h++) { const j = q[h]; for (const o of adj[j]) if (N.hops[o] < 0) { N.hops[o] = N.hops[j] + 1; N.maxDepth = Math.max(N.maxDepth, N.hops[o]); q.push(o); } }
    N.dirty = true; N.track = []; N.growT = 0;
    /* hubs: nodes with a large share of the most links any node has, for the rings */
    let md = 1; for (let j = 0; j < K; j++) md = Math.max(md, N.deg[j]);
    if (!N.tab || N.tab.length < K * 4) N.tab = new Float32Array(Math.max(4, K * 4)); else N.tab.fill(0);
    for (let j = 0; j < K; j++) N.tab[j * 4 + 3] = N.deg[j] / md > 0.35 ? 1 : 0;
    N.tabDirty = true; N.fx = null;
  }

  /* node layouts, as in Plexus: one target direction per node, for the core and the outer layer separately */
  const pcgJ = (v) => { const s = (Math.imul(v >>> 0, 747796405) + 2891336453) >>> 0; const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0; return ((w >>> 22) ^ w) >>> 0; };
  const outerOf = (i, share) => { const a = pcgJ(i + 0x68bc21eb); const b = pcgJ(a + 1); const c = pcgJ(b + 2); const d = pcgJ(c + 3); return (d >>> 8) / 16777216 < share; };   // the sim's own draw
  function layouts(env, K, stride = N.stride) {      // each mark's rank within its layer, so an arrangement lays the marks out exactly
    const P = env.P, key = [K, stride, P.nouter].join('|');
    if (key === N.layKey || K < 1) return; N.layKey = key;
    const tab = new Float32Array(K * 4);
    for (const outer of [false, true]) {
      const grp = []; for (let j = 0; j < K; j++) if (outerOf(j * stride, P.nouter) === outer) grp.push(j);
      grp.forEach((j, i) => { tab[j * 4] = i; tab[j * 4 + 1] = grp.length; tab[j * 4 + 3] = 1; });
    }
    env.engine.writeLanes(TABLE_LAYOUT, tab);
  }

  /* force-directed layout: nodes push each other apart and links pull like springs, round the place each node would have.
     Works on the first 512 nodes, whose places are read back from the GPU; the offsets go back through the shared table. */
  function forces(env, K) {
    const P = env.P, R = P.size, k = Math.min(K, 512), rd = env.read, dt = env.paused ? 0 : Math.min(env.rawDt, 0.05) * P.mspeed, useF = P.nforce === 'on';
    const cm = 'off', ray = null;                   // (the cursor now lives in the hover tools, for every particle)
    if (!N.fx || N.fx.length !== k * 3) { N.fx = new Float32Array(k * 3); N.fv = new Float32Array(k * 3); N.used = new Float32Array(k * 3); }
    const d = N.fx, v = N.fv;
    if (rd && rd.data && rd.n > 1 && dt > 0) {
      const n = Math.min(k, rd.n), used = rd.tag && rd.tag.length === k * 3 ? rd.tag : null, x = new Float32Array(n * 3), home = new Float32Array(n * 3), acc = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { home[i * 3 + c] = rd.data[i * 16 + c] - (used ? used[i * 3 + c] : 0); x[i * 3 + c] = home[i * 3 + c] + d[i * 3 + c]; }
      const rep = useF ? P.nfrep * 1.5 * R * R * R : 0;
      if (rep > 0) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const dx = x[j * 3] - x[i * 3], dy = x[j * 3 + 1] - x[i * 3 + 1], dz = x[j * 3 + 2] - x[i * 3 + 2];
        const r2 = dx * dx + dy * dy + dz * dz + 0.02 * R * R, f = rep / (r2 * Math.sqrt(r2));
        acc[i * 3] -= dx * f; acc[i * 3 + 1] -= dy * f; acc[i * 3 + 2] -= dz * f; acc[j * 3] += dx * f; acc[j * 3 + 1] += dy * f; acc[j * 3 + 2] += dz * f;
      }
      const ls = P.nfstr * 4, rest = P.nfrest * R * 0.6;
      if (useF) for (let e = 0; e < N.E; e++) {
        const a = N.edges[e * 2], b = N.edges[e * 2 + 1]; if (a >= n || b >= n) continue;
        const dx = x[b * 3] - x[a * 3], dy = x[b * 3 + 1] - x[a * 3 + 1], dz = x[b * 3 + 2] - x[a * 3 + 2], len = Math.hypot(dx, dy, dz) || 1e-3, f = ls * (len - rest) / len;
        acc[a * 3] += dx * f; acc[a * 3 + 1] += dy * f; acc[a * 3 + 2] += dz * f; acc[b * 3] -= dx * f; acc[b * 3 + 1] -= dy * f; acc[b * 3 + 2] -= dz * f;
      }
      if (ray) {                                      // the cursor: measured from the pointer's ray through the scene, so it reaches nodes at any depth
        const cR = P.ncrad * R, cS = P.ncstr * 12 * R;
        for (let i = 0; i < n; i++) {
          const vx = x[i * 3] - ray.o[0], vy = x[i * 3 + 1] - ray.o[1], vz = x[i * 3 + 2] - ray.o[2], t = vx * ray.d[0] + vy * ray.d[1] + vz * ray.d[2];
          if (t <= 0) continue;
          const ox = vx - ray.d[0] * t, oy = vy - ray.d[1] * t, oz = vz - ray.d[2] * t, dist = Math.hypot(ox, oy, oz);
          if (dist >= cR) continue;
          const f = cS * (1 - dist / cR) / Math.max(dist, 0.05 * R);
          let fx = ox * f, fy = oy * f, fz = oz * f;
          if (cm === 'attract') { fx = -fx; fy = -fy; fz = -fz; }
          else if (cm === 'swirl') { fx = (ray.d[1] * oz - ray.d[2] * oy) * f; fy = (ray.d[2] * ox - ray.d[0] * oz) * f; fz = (ray.d[0] * oy - ray.d[1] * ox) * f; }
          acc[i * 3] += fx; acc[i * 3 + 1] += fy; acc[i * 3 + 2] += fz;
        }
      }
      const hk = useF ? 6 * P.nfgrav : 4, damp = useF ? Math.exp(-4 * dt) : Math.exp(-2 * Math.sqrt(4) * 0.3 * dt);
      for (let i = 0; i < n * 3; i++) {
        v[i] = (v[i] + (acc[i] - hk * d[i]) * dt) * damp;
        const sp = 6 * R; if (v[i] > sp) v[i] = sp; else if (v[i] < -sp) v[i] = -sp;
        d[i] += v[i] * dt; if (d[i] > 3 * R) d[i] = 3 * R; else if (d[i] < -3 * R) d[i] = -3 * R;
      }
    }
    const tag = N.used.slice();                       // what the GPU is using right now: a read issued this frame shows places made with it
    for (let i = 0; i < k; i++) { N.tab[i * 4] = d[i * 3]; N.tab[i * 4 + 1] = d[i * 3 + 1]; N.tab[i * 4 + 2] = d[i * 3 + 2]; }
    N.used.set(d);
    env.engine.writeLanes(TABLE_NODE, N.tab.subarray(0, k * 4));
    return tag;
  }

  /* one frame: the uniforms the two kernels need, and the partner list when it has changed */
  function update(env) {
    const P = env.P, U = UNI, R = P.size, dt = env.paused ? 0 : Math.min(env.rawDt, 0.1) * P.mspeed;
    const K = Math.min(markCount(P), NET_MAX_NODES, env.count), cap = Math.min(Math.round(P.nmaxlinks), env.pieces);
    const mode = P.lkmode === 'nearest' ? 1 : P.lkmode === 'kind' ? 2 : 0;
    const key = [K, cap, P.nseed, P.nlpn, P.nhub, P.nsource, P.nsources, Math.round(P.nclusters), P.ncbridge, mode].join('|');
    if (key !== N.key) { N.key = key; build(P, K, cap); }
    const kk = Math.max(1, Math.min(6, Math.round(P.lkk))), KN = Math.min(K, NEAR_MAX, Math.floor(env.pieces / kk));   // nearest: up to 65536 marks, each with up to 6 neighbours
    if (mode > 0) { N.E = KN > 1 ? KN * kk : 0; }
    N.stride = Math.max(1, Math.floor(env.count / Math.max(K, 1))) | 1;      // odd, so pinned nodes do not all fall in one column of the grid
    if (N.stride * K > env.count) N.stride = Math.max(1, N.stride - 2);
    U.v4('nBr', P.nbrcc, P.nbrco, P.nbroo, N.stride);
    U.v4('nNode', K, P.nouter, P.nlinkmode === 'close' ? 1 : P.nlinkmode === 'closeall' ? 2 : 0, P.nreach * R);
    U.v4('nNode2', P.nomin, Math.max(P.nomin, P.nomax), P.npsize, P.npop); U.v4('nOuter', { same: 0, sphere: 1, box: 2, ring: 3, column: 4 }[P.noshape] || 0, 0, 0, 0); U.v3('nPointCol', hexRGB(P.nPointCol), P.npcolmix);
    const force = P.nforce === 'on' && mode === 0 && K > 1 && N.E > 0;
    N.frame = ((N.frame || 0) + 1) % 65536;
    // glitch: on each tick, this share of the marks forgets its partners and grabs new ones at once
    let gl = 0; if (P.lkglitch > 0.001 && !env.paused) { N.glT = (N.glT || 0) + Math.min(env.rawDt, 0.1); const per = 1 / Math.max(0.5, P.lkglrate); if (N.glT >= per) { N.glT %= per; gl = P.lkglitch; N.glSeed = ((N.glSeed || 0) + 1) % 65536; } }
    U.v4('lkN', mode > 0 ? KN : 0, N.frame, gl, N.glSeed || 0);
    { const B = R * (1.6 + Math.max(P.nomin, P.nomax) * (P.nouter > 0.001 ? 1 : 0) + (Math.round(P.nclusters) > 1 ? P.ncspread * 0.8 : 0)); U.v4('lkK', mode, +P.lkkind, Math.min(Math.max(P.lkreach * R, 2 * B / NEAR_G), 8 * B / NEAR_G), B); } U.v3('mk', [+P.nmshape, +P.pshape, kk], P.lkreach * R);
    N.cluA = (N.cluA || 0) + dt * P.ncorbit;
    if ((+P.nlaycore || +P.nlayouter) && !env.multi) layouts(env, K);   // (over several emitters Emitter 1 lays out just its own share: set after)
    U.v4('nLay', +P.nlaycore, +P.nlayouter, Math.max(1, Math.round(P.nlaydiv)), K > 0 ? 1 : 0);   // arrangements, for every pinned particle
    U.v4('nClu', Math.round(P.nclusters), +P.ncluslay, P.ncspread, N.cluA); U.v4('nOff', P.noffscreen === 'on' && P.npmode !== 'on' ? 1 : 0, P.noffmargin, 0, 0);
    U.v4('nLife', P.npmode === 'on' ? 1 : 0, P.npmcycle, P.npmfade, P.npmgap); U.v4('nLife2', P.npmfly, +P.npmorder, 0, 0);
    if (N.tabDirty && N.tab) { if (!force && N.fx) { N.fx.fill(0); N.fv.fill(0); } env.engine.writeLanes(TABLE_NODE, N.tab.subarray(0, Math.max(1, K) * 4)); N.tabDirty = false; }
    if (!force && N.wasForce) { if (N.fx) { N.fx.fill(0); N.fv.fill(0); } N.wasForce = false; }
    N.wasForce = force;
    N.tagOut = force ? forces(env, K) : null;
    N.clock = (N.clock || 0) + dt;
    U.v4('nForce', force ? 1 : 0, P.nrings === 'on' ? 1 : 0, P.npulsec, P.npulseo); U.v4('nForce2', P.npulsecs, P.npulseos, 1, N.clock);
    if (N.E === 0) { U.v4('nNet', 0, env.pieces, 3, 1); return { on: false }; }
    N.t += dt; N.pulseT += dt * P.npulsesp * 0.5; N.hueT += dt * P.nhuesp * 0.1; N.sigT += dt * P.nsigsp;
    /* growth: out from the source, hold, back in, pause, again */
    let g = N.maxDepth + 2;
    if (P.ngrow !== 'off') {
      N.growT += dt;
      const span = N.maxDepth + 1.5, tG = 1 / Math.max(0.01, P.ngrowsp), tH = P.ngrowhold, tD = P.ngrow === 'pulse' ? tG : 0, tP = P.ngrowgap, cyc = tG + tH + tD + tP;
      let tt = N.growT; if (P.ngrow !== 'once') tt %= cyc;
      g = tt < tG ? span * tt / tG : tt < tG + tH ? span : tt < tG + tH + tD ? span * (1 - (tt - tG - tH) / tD) : (P.ngrow === 'once' ? span : 0);
    }
    N.growPhase = P.ngrow !== 'off' ? g : 99;
    U.v4('nNet', N.E, env.pieces, P.ndotpx, P.nlinew);
    U.v4('nDof', P.nldof, 0, 0, 0);
    U.v4('nNet2', P.nldepth, V.len(Field.state.camPos), N.t, P.nlfogmode === 'own' ? P.nlfog : P.fog);   // links fade in the scene's fog unless given their own amount
    U.v4('nPulse', P.npulse, N.pulseT, P.npulsew, P.npulsesharp);
    U.v4('nPulse2', +P.npulseorder, +P.nflashon, +P.ncolmode, P.nhue + N.hueT);
    U.v4('nFlash', P.nflash, P.nflashprob, P.nflashgain, P.nflashdecay); U.v4('nHaze', P.nflash > 0.001 ? P.nflashair : 0, P.nflashairr, 0, 0);
    U.v4('nSig', P.nsignal > 0.001 && mode === 0 ? 1 : 0, Math.max(0.2, P.nsigsp / Math.max(0.05, P.nsigrate)), N.sigT, Math.max(0.02, P.nsigw));
    U.v4('nSig2', P.nsignal, g, P.ngrow !== 'off' && mode === 0 ? 1 : 0, P.ngrowjit);
    U.v3('nColA', hexRGB(P.nColA), P.nflashhalo); U.v3('nColB', hexRGB(P.nColB), P.nsighalo);
    const d = N.dirty; N.dirty = false;
    return { on: true, edges: d && mode === 0 ? N.edges : null, hops: d ? N.hops : null, blend: P.nblend === 'over' ? 'over' : 'add', near: mode > 0 ? KN : 0,
      wantNodes: force ? Math.min(K, 512) : P.nlabel !== 'off' || P.ntrack === 'on' ? Math.min(K, Math.round(P.nlabeln)) : 0, tag: N.tagOut };
  }

  /* ------------------------------------------------------------ the overlay: labels and tracking, on a 2D canvas.
     `data` is the geometry records of the first nodes as last read back from the GPU (16 floats each). */
  function overlay(ctx, env, data, count) {
    const P = env.P, W = env.W, H = env.H, S = Field.state;
    ctx.clearRect(0, 0, W, H);
    if (!data || !count || !S.proj || (P.nlabel === 'off' && P.ntrack !== 'on')) { N.last = []; return; }
    const viewProj = M4.mul(S.proj, S.view), dt = Math.min(env.rawDt, 0.1), nodes = [];
    for (let j = 0; j < Math.min(count, N.K, P.ntrack === 'on' ? 512 : Math.round(P.nlabeln)); j++) {
      if (data[j * 16 + 14] > 4.5 || N.hops[j] > N.growPhase || (N.growPhase < 90 && N.hops[j] < 0)) continue;
      const wp = M4.dir(S.model, [data[j * 16], data[j * 16 + 1], data[j * 16 + 2]]), cl = M4.clip(viewProj, wp);
      if (cl[3] < 0.08) continue;
      const x = (cl[0] / cl[3] * 0.5 + 0.5) * W, y = (0.5 - cl[1] / cl[3] * 0.5) * H;
      if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
      const prev = N.last[j]; nodes.push({ j, x, y, w: cl[3], p: wp, v: prev ? Math.hypot(x - prev.x, y - prev.y) / Math.max(dt, 1e-3) : 0 });
    }
    N.last = []; nodes.forEach((n) => { N.last[n.j] = n; });
    const mono = '"SF Mono", ui-monospace, Menlo, Consolas, monospace';
    const coords = (n) => `${n.p[0].toFixed(2)} ${n.p[1].toFixed(2)} ${n.p[2].toFixed(2)}`;
    if (P.nlabel !== 'off' && P.nlabelop > 0.01) {
      ctx.font = `${P.nlabelsize}px ${mono}`; ctx.textBaseline = 'middle'; ctx.fillStyle = P.nLabelCol; ctx.globalAlpha = P.nlabelop;
      // each label can come and go on its own clock: a fade or a hard cut, on for a share of its cycle
      const anim = P.nlabelanim || 'still'; if (anim !== 'still' && !env.paused) N.labT = (N.labT || 0) + dt;
      const on = P.nlabelon, cyc = Math.max(0.1, P.nlabelcyc), fw = Math.max(0.02, Math.min(on, 1 - on, 0.5) * 0.45);
      const hsh = (j, k) => { const v = Math.sin(j * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
      for (const n of nodes) {
        let a = 1;
        if (anim !== 'still') {
          const len = cyc * (0.6 + 0.8 * hsh(n.j, 1)), u = ((N.labT || 0) / len + hsh(n.j, 2)) % 1;
          if (anim === 'cut') a = u < on ? 1 : 0;
          else { const sm = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }; a = u < on ? Math.min(sm(u / fw), sm((on - u) / fw)) : 0; }
          if (a < 0.01) continue;
        }
        ctx.globalAlpha = P.nlabelop * a;
        ctx.fillText(P.nlabel === 'coords' ? coords(n) : P.nlabel === 'index' ? String(n.j).padStart(3, '0') : P.nlabel === 'links' ? 'L' + N.deg[n.j] : (N.hops[n.j] < 0 ? '--' : 'H' + N.hops[n.j]), n.x + P.nlabeloff, n.y);
      }
      ctx.globalAlpha = 1;
    }
    if (P.ntrack !== 'on') return;
    /* tracking: markers that lock onto nodes and follow them a little late, with readouts */
    const want = Math.round(P.ntrackn), inFrame = nodes.filter((n) => n.x > 30 && n.x < W - 30 && n.y > 30 && n.y < H - 30);
    const pickNew = () => { const free = inFrame.filter((n) => !N.track.some((t) => t.j === n.j)); if (!free.length) return null;
      if (P.ntrackpick === 'hubs') { free.sort((a, b) => N.deg[b.j] - N.deg[a.j]); return free[Math.random() * Math.min(free.length, want * 2) | 0]; } return free[Math.random() * free.length | 0]; };
    N.track.length = Math.min(N.track.length, want);
    const fresh = (n) => ({ j: n.j, x: n.x, y: n.y, age: 0, trail: [], tag: 'T' + String(Math.random() * 900 + 100 | 0) });
    while (N.track.length < want) { const n = pickNew(); if (!n) break; N.track.push(fresh(n)); }
    N.trackT += dt; N.scanT += dt;
    if (P.ntrackswap > 0.05 && N.trackT > P.ntrackswap && N.track.length) { N.trackT = 0; const n = pickNew(); if (n) N.track[Math.random() * N.track.length | 0] = fresh(n); }
    ctx.strokeStyle = ctx.fillStyle = P.nTrackCol; ctx.globalAlpha = P.ntrackop; ctx.lineWidth = 1; ctx.font = `10px ${mono}`; ctx.textBaseline = 'alphabetic';
    if (P.ntrackgrid === 'on') { ctx.globalAlpha = P.ntrackop * 0.12; ctx.beginPath(); for (let x = W / 2 % 80; x < W; x += 80) { ctx.moveTo(x, 0); ctx.lineTo(x, H); } for (let y = H / 2 % 80; y < H; y += 80) { ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke(); ctx.globalAlpha = P.ntrackop; }
    if (P.ntrackscan === 'on') { const y = (N.scanT * 0.18 % 1) * H; const gr = ctx.createLinearGradient(0, y - 60, 0, y); gr.addColorStop(0, 'transparent'); gr.addColorStop(1, P.nTrackCol); ctx.globalAlpha = P.ntrackop * 0.25; ctx.fillStyle = gr; ctx.fillRect(0, y - 60, W, 60); ctx.fillStyle = P.nTrackCol; ctx.globalAlpha = P.ntrackop * 0.6; ctx.fillRect(0, y, W, 1); ctx.globalAlpha = P.ntrackop; }
    if (P.ntrackframe === 'on') {
      const m = 18, l = 26; ctx.beginPath();
      [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]].forEach(([x, y, a, b]) => { ctx.moveTo(x + a * l, y); ctx.lineTo(x, y); ctx.lineTo(x, y + b * l); });
      ctx.moveTo(W / 2 - 10, H / 2); ctx.lineTo(W / 2 + 10, H / 2); ctx.moveTo(W / 2, H / 2 - 10); ctx.lineTo(W / 2, H / 2 + 10); ctx.stroke();
      ctx.fillText(`NODES ${N.K}  LINKS ${N.E}  TRK ${N.track.length}`, m + 6, H - m - 6);
    }
    if (P.ntrackbounds === 'on' && inFrame.length > 1) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const n of inFrame) { x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x); y0 = Math.min(y0, n.y); y1 = Math.max(y1, n.y); }
      ctx.setLineDash([4, 4]); ctx.globalAlpha = P.ntrackop * 0.6; ctx.strokeRect(x0 - 12, y0 - 12, x1 - x0 + 24, y1 - y0 + 24); ctx.setLineDash([]); ctx.fillText(`${Math.round(x1 - x0)} × ${Math.round(y1 - y0)}`, x0 - 12, y0 - 18); ctx.globalAlpha = P.ntrackop;
    }
    const follow = 1 - Math.exp(-dt * (2 + 28 * (1 - P.ntracklag)));
    for (const t of N.track) {
      const n = N.last[t.j]; if (!n) continue;
      t.age += dt; t.x += (n.x - t.x) * follow; t.y += (n.y - t.y) * follow;
      const s = P.ntracksize * 0.5 * (1 + 2.5 * Math.exp(-t.age * 7)), x = t.x, y = t.y;
      if (P.ntracktrail > 0.01) { t.trail.push([n.x, n.y]); const max = Math.round(P.ntracktrail * 60); while (t.trail.length > max) t.trail.shift();
        ctx.globalAlpha = P.ntrackop * 0.45; ctx.beginPath(); t.trail.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke(); ctx.globalAlpha = P.ntrackop; }
      ctx.beginPath();
      if (P.ntrackstyle === 'box') ctx.rect(x - s, y - s, 2 * s, 2 * s);
      else if (P.ntrackstyle === 'circle') { ctx.arc(x, y, s, 0, 6.2832); ctx.moveTo(x - s - 5, y); ctx.lineTo(x - s + 4, y); ctx.moveTo(x + s - 4, y); ctx.lineTo(x + s + 5, y); }
      else if (P.ntrackstyle === 'cross') { ctx.moveTo(x - s, y); ctx.lineTo(x - s * 0.3, y); ctx.moveTo(x + s * 0.3, y); ctx.lineTo(x + s, y); ctx.moveTo(x, y - s); ctx.lineTo(x, y - s * 0.3); ctx.moveTo(x, y + s * 0.3); ctx.lineTo(x, y + s); }
      else if (P.ntrackstyle === 'diamond') { ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y); ctx.closePath(); }
      else { const c = s * 0.45; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { ctx.moveTo(x + a * s, y + b * (s - c)); ctx.lineTo(x + a * s, y + b * s); ctx.lineTo(x + a * (s - c), y + b * s); }); }
      ctx.stroke();
      if (P.ntracklabel !== 'none') {
        const lx = x + s + 14, ly = y - s - 6;
        if (P.ntrackleader === 'on') { ctx.globalAlpha = P.ntrackop * 0.6; ctx.beginPath(); ctx.moveTo(x + s * 0.7, y - s * 0.7); ctx.lineTo(lx - 3, ly + 3); ctx.lineTo(lx + 40, ly + 3); ctx.stroke(); ctx.globalAlpha = P.ntrackop; }
        ctx.fillText(t.tag, lx, ly);
        const extra = P.ntracklabel === 'coords' ? coords(n) : P.ntracklabel === 'dist' ? 'D ' + n.w.toFixed(2) : P.ntracklabel === 'vel' ? 'V ' + Math.round(n.v) : '';
        if (extra) { ctx.globalAlpha = P.ntrackop * 0.7; ctx.fillText(extra, lx, ly + 15); ctx.globalAlpha = P.ntrackop; }
      }
    }
    ctx.globalAlpha = 1;
  }
  return { state: N, update, overlay, layouts, regrow() { N.growT = 0; } };
})();

