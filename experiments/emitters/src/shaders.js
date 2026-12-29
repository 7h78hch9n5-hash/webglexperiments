/* Emitters · shaders.js: the fixed WGSL: shared kernel code, grids, drawing, shadow, post, film, solids.
   One of nine plain scripts loaded in order by index.html (base, shaders, engine, sim, light, field, lines, network, app); they share one
   global scope, exactly as when they were one script. `npm run save` puts them back into one file for a saved version. */
'use strict';
/* ------------------------------------------------------------------ WGSL shared by kernels */
const WGSL_COMMON = `
${UNI.wgsl}
struct PRec { a: vec4f, b: vec4f }             // state: position or offset (+ memory), velocity (+ life)
struct GRec { a: vec4f, b: vec4f, c: vec4f, d: vec4f }   // placed particle: position + distance | shading normal + column k | base normal + relief height (density, inside) | crust, ripple, class (0 flowing, 1 pinned, 2 inside, 3 on a line, 4 thread, 5 mote; +0.5 second kind), heat
struct DRec { a: vec4f, b: vec4f, c: vec4f }   // draw record: ndc xy, radius px, edge | rgb, alpha | motion dir, streak px, split px

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
// four independent 0..1 numbers for particle i: no random buffers to allocate or port
fn rnd4(i: u32) -> vec4f {
  let a = pcg(i); let b = pcg(a + 1u); let c = pcg(b + 2u); let d = pcg(c + 3u);
  return vec4f(f32(a >> 8u), f32(b >> 8u), f32(c >> 8u), f32(d >> 8u)) / 16777216.0;
}
fn eR(v: vec3f) -> vec3f { return mat3x3f(U.eRot[0].xyz, U.eRot[1].xyz, U.eRot[2].xyz) * v; }               // this emitter's turn
fn eRT(v: vec3f) -> vec3f { return transpose(mat3x3f(U.eRot[0].xyz, U.eRot[1].xyz, U.eRot[2].xyz)) * v; }
fn toScene(p: vec3f) -> vec3f { return eR(p) + U.eOff.xyz; }     // from this emitter's own space to the scene's (where forces, lights and the pointer live)
fn toLocal(q: vec3f) -> vec3f { return eRT(q - U.eOff.xyz); }
// SIZE MIX: at 0 sizes spread evenly; toward 1 almost all are tiny and a few are large (as dust is)
fn szMix(a: f32) -> f32 { return mix(0.4 + 1.2 * a, 0.3 + 2.9 * pow(a, 3.4), U.wt.y); }
// WEIGHT: a particle's own inertia, from its size. Heavy ones answer the air, the spring and every push slowly.
fn inertiaOf(i: u32) -> f32 { return mix(1.0, 0.22 + 0.78 * pow(szMix(rnd4(i + 0x2545f491u).x), 1.7), U.wt.x); }
fn wtF(v0: vec3f, v1: vec3f, iw: f32) -> vec3f { return v0 + (v1 - v0) * inverseSqrt(iw); }   // a push, answered by its weight
// THE CLOUD's sheets: a warped gyroid. 1 on a sheet, falling to 0 between them. q in shape sizes.
fn cloudSheet(q: vec3f) -> f32 {
  let f = U.cld.z; let w = U.cld.w; let s = U.cld3.y;
  let ax = q.x * f + w * sin(q.y * 0.83 + 1.7 + s);
  let ay = q.y * f + w * sin(q.z * 0.71 + 4.1 + s * 1.3);
  let az = q.z * f + w * sin(q.x * 0.67 + 2.3 + s * 0.7);
  let g = sin(ax) * cos(ay) + sin(ay) * cos(az) + sin(az) * cos(ax);
  return exp(-g * g * U.cld.y);
}
fn cloudG(q: vec3f) -> f32 {                                     // the gyroid itself: 0 on a sheet
  let f = U.cld.z; let w = U.cld.w; let s = U.cld3.y;
  let ax = q.x * f + w * sin(q.y * 0.83 + 1.7 + s); let ay = q.y * f + w * sin(q.z * 0.71 + 4.1 + s * 1.3); let az = q.z * f + w * sin(q.x * 0.67 + 2.3 + s * 0.7);
  return sin(ax) * cos(ay) + sin(ay) * cos(az) + sin(az) * cos(ax);
}
fn cloudN(q: vec3f) -> vec3f {                                   // which way the nearest sheet faces: the cloud's veils are lit like surfaces
  let e = 0.04;
  return vec3f(cloudG(q + vec3f(e, 0.0, 0.0)) - cloudG(q - vec3f(e, 0.0, 0.0)), cloudG(q + vec3f(0.0, e, 0.0)) - cloudG(q - vec3f(0.0, e, 0.0)), cloudG(q + vec3f(0.0, 0.0, e)) - cloudG(q - vec3f(0.0, 0.0, e)));
}
fn veilD(q: vec3f) -> f32 { return mix(1.0, U.cld2.x + (1.0 - U.cld2.x) * cloudSheet(q), U.cld3.x); }
fn hash12(p: vec2f) -> f32 {
  var p3 = fract(vec3f(p.x, p.y, p.x) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }

// simplex noise in 3D with its exact gradient (Ashima Arts / Stefan Gustavson, MIT)
fn mod289v3(x: vec3f) -> vec3f { return x - floor(x * (1.0 / 289.0)) * 289.0; }
fn mod289v4(x: vec4f) -> vec4f { return x - floor(x * (1.0 / 289.0)) * 289.0; }
fn permute(x: vec4f) -> vec4f { return mod289v4(((x * 34.0) + 1.0) * x); }
struct NG { n: f32, g: vec3f }
fn snoiseG(v: vec3f) -> NG {
  let C = vec2f(1.0 / 6.0, 1.0 / 3.0);
  var i = floor(v + dot(v, C.yyy));
  let x0 = v - i + dot(i, C.xxx);
  let g = step(x0.yzx, x0.xyz);
  let l = 1.0 - g;
  let i1 = min(g.xyz, l.zxy);
  let i2 = max(g.xyz, l.zxy);
  let x1 = x0 - i1 + C.xxx;
  let x2 = x0 - i2 + C.yyy;
  let x3 = x0 - 0.5;
  i = mod289v3(i);
  let p = permute(permute(permute(i.z + vec4f(0.0, i1.z, i2.z, 1.0)) + i.y + vec4f(0.0, i1.y, i2.y, 1.0)) + i.x + vec4f(0.0, i1.x, i2.x, 1.0));
  let ns = vec3f(0.285714285714, -0.928571428571, 0.142857142857);
  let j = p - 49.0 * floor(p * ns.z * ns.z);
  let x_ = floor(j * ns.z);
  let y_ = floor(j - 7.0 * x_);
  let x = x_ * ns.x + ns.yyyy;
  let y = y_ * ns.x + ns.yyyy;
  let h = 1.0 - abs(x) - abs(y);
  let b0 = vec4f(x.xy, y.xy);
  let b1 = vec4f(x.zw, y.zw);
  let s0 = floor(b0) * 2.0 + 1.0;
  let s1 = floor(b1) * 2.0 + 1.0;
  let sh = -step(h, vec4f(0.0));
  let a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  let a1 = b1.xzyw + s1.xzyw * sh.zzww;
  var p0 = vec3f(a0.xy, h.x);
  var p1 = vec3f(a0.zw, h.y);
  var p2 = vec3f(a1.xy, h.z);
  var p3 = vec3f(a1.zw, h.w);
  let nrm = 1.79284291400159 - 0.85373472095314 * vec4f(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3));
  p0 *= nrm.x; p1 *= nrm.y; p2 *= nrm.z; p3 *= nrm.w;
  let m = max(0.6 - vec4f(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), vec4f(0.0));
  let m2 = m * m;
  let m4 = m2 * m2;
  let pdotx = vec4f(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3));
  let t = m2 * m * pdotx;
  var grad = -8.0 * (t.x * x0 + t.y * x1 + t.z * x2 + t.w * x3);
  grad += m4.x * p0 + m4.y * p1 + m4.z * p2 + m4.w * p3;
  return NG(42.0 * dot(m4, pdotx), grad * 42.0);
}
fn snoise(v: vec3f) -> f32 { return snoiseG(v).n; }
fn hueTurn(c: vec3f, a: f32) -> vec3f {       // rotate a colour's hue (in YIQ space)
  let y = dot(c, vec3f(0.299, 0.587, 0.114));
  let i = dot(c, vec3f(0.596, -0.274, -0.322));
  let q = dot(c, vec3f(0.211, -0.523, 0.312));
  let ca = cos(a); let sa = sin(a);
  let i2 = ca * i - sa * q; let q2 = sa * i + ca * q;
  return max(vec3f(y + 0.956 * i2 + 0.621 * q2, y - 0.272 * i2 - 0.647 * q2, y - 1.106 * i2 + 1.703 * q2), vec3f(0.0));
}
`;
const WGSL_SIM_IO = `
@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var<storage, read_write> PS: array<PRec>;
@group(0) @binding(2) var<storage, read_write> GS: array<GRec>;
@group(0) @binding(3) var<storage, read_write> ACC: array<atomic<i32>>;   // this step's density grid: 8 counters a cell
@group(0) @binding(4) var gridA: texture_3d<f32>;                        // last step's grid: mean velocity, density (everything inside)
@group(0) @binding(5) var gridB: texture_3d<f32>;                        // the same for the second kind alone
@group(0) @binding(6) var gridSmp: sampler;
@group(0) @binding(7) var<storage, read> LN: array<vec4f>;                // the table of traced lines (see the tracer)
@group(0) @binding(8) var gridC: texture_3d<f32>;                        // the free grid: the surface and outer layer when they move as smoke or a swarm
struct SRec { p: vec4f, v: vec4f, q: vec4f, w: vec4f, d: vec4f }          // a solid: place + ember | velocity + weight | orientation | spin + size | -, material pick, seed, alive
@group(0) @binding(9) var<storage, read_write> SOL: array<SRec>;         // this emitter's solids
@group(0) @binding(10) var gridD: texture_3d<f32>;                       // the two kinds on the surface, around it, pinned or drifting: x first, y second
@group(0) @binding(11) var fluidT: texture_3d<f32>;                      // the simulated air: its velocity through the scene's box, in box widths a second
`;
/* Density grid: particles inside the shape add themselves to 32^3 cells as they move (sim kernel, atomics).
   This pass smooths the counts over the 27 neighbours and stores mean velocity + density in two 3D textures.
   MASK says which cells are inside the shape (1) or outside (0); only cells inside count toward the average,
   so the density does not read thin next to a wall. */
const GRID_N = 32;
const WGSL_GRID = `
${UNI.wgsl}
@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var<storage, read> ACC: array<i32>;
@group(0) @binding(2) var outA: texture_storage_3d<rgba16float, write>;
@group(0) @binding(3) var outB: texture_storage_3d<rgba16float, write>;
@group(0) @binding(4) var<storage, read> MASK: array<f32>;
@group(0) @binding(5) var outC: texture_storage_3d<rgba16float, write>;
@group(0) @binding(6) var outD: texture_storage_3d<rgba16float, write>;   // the two kinds outside the volume: x first, y second
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  var sA = vec4f(0.0); var sB = vec4f(0.0); var sC = vec4f(0.0); var sD = vec2f(0.0); var sm = 0.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = clamp(vec3i(gid) + vec3i(x, y, z), vec3i(0), vec3i(${GRID_N - 1}));
    let w = f32((2 - abs(x)) * (2 - abs(y)) * (2 - abs(z))) / 64.0;
    let i = u32((c.z * ${GRID_N} + c.y) * ${GRID_N} + c.x) * 16u;
    let a = vec4f(f32(ACC[i]), f32(ACC[i + 1u]), f32(ACC[i + 2u]), f32(ACC[i + 3u]));
    let b = vec4f(f32(ACC[i + 4u]), f32(ACC[i + 5u]), f32(ACC[i + 6u]), f32(ACC[i + 7u]));
    let cc = vec4f(f32(ACC[i + 8u]), f32(ACC[i + 9u]), f32(ACC[i + 10u]), f32(ACC[i + 11u]));
    sA += (a + b) * w; sB += b * w; sC += cc * w; sD += vec2f(f32(ACC[i + 12u]), f32(ACC[i + 13u])) * w; sm += MASK[i / 16u] * w;
  } } }
  let k = U.vGrid.y / max(sm, 0.12);
  textureStore(outA, vec3i(gid), vec4f(sA.xyz / (64.0 * max(sA.w, 1e-3)), sA.w * k));
  textureStore(outB, vec3i(gid), vec4f(sB.xyz / (64.0 * max(sB.w, 1e-3)), sB.w * k));
  textureStore(outC, vec3i(gid), vec4f(sC.xyz / (64.0 * max(sC.w, 1e-3)), sC.w * U.vGrid2.y));
  textureStore(outD, vec3i(gid), vec4f(sD * U.vGrid2.w, 0.0, 0.0));
}`;
/* Simulated air [2026-12-19], from the owner's Confluence Particles 3D: one box of air for the whole scene (the light grid's box),
   FN cells a side. Each frame: every emitter that stirs it counts its particles and their velocities in (splat); the air is carried
   along by itself, comes to rest, keeps its swirls (curl + confinement), is dragged along by the particles, then a pressure solve
   (div, jacobi, grad) takes out what would pile up, which is what makes a push spread round and roll. Velocities are in box
   widths a second. The sim kernels read it in airAt (feature airsim). */
const FN = 64;
const WGSL_FLUID_SPLAT = `
${UNI.wgsl}
struct PRec { a: vec4f, b: vec4f }
struct GRec { a: vec4f, b: vec4f, c: vec4f, d: vec4f }
@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var<storage, read> GS: array<GRec>;
@group(0) @binding(2) var<storage, read> PS: array<PRec>;
@group(0) @binding(3) var<storage, read_write> FACC: array<atomic<i32>>;
@group(0) @binding(4) var<storage, read_write> SMACC: array<atomic<i32>>;   // how many smoke-giving particles are in each cell
fn eR(v: vec3f) -> vec3f { return mat3x3f(U.eRot[0].xyz, U.eRot[1].xyz, U.eRot[2].xyz) * v; }
@compute @workgroup_size(128)
fn splat(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= u32(U.count.x)) { return; }
  let g = GS[i]; if (g.d.z > 2.99 || fract(g.d.z) > 0.74) { return; }      // flowing, pinned and inside particles only: lines, threads, motes and faded ones stir nothing
  let c = vec3i(floor(((eR(g.a.xyz) + U.eOff.xyz) / U.flBox.x * 0.5 + 0.5) * ${FN}.0));
  if (any(c < vec3i(0)) || any(c >= vec3i(${FN}))) { return; }
  let k = u32((c.z * ${FN} + c.y) * ${FN} + c.x) * 4u;
  let v = eR(PS[i].b.xyz) / (2.0 * U.flBox.x);
  if (!(dot(v, v) < 1e6)) { return; }
  if (U.eFl.y > 0.5) { atomicAdd(&SMACC[k / 4u], i32(16.0 * mix(1.0, smoothstep(0.02, 0.25, length(v)), U.eFl.w))); }   // smoke, in sixteenths: all of it, or only as far as this particle is moving
  if (U.eFl.z < 0.5) { return; }
  let q = vec3i(clamp(v, vec3f(-8.0), vec3f(8.0)) * 256.0);
  atomicAdd(&FACC[k], q.x); atomicAdd(&FACC[k + 1u], q.y); atomicAdd(&FACC[k + 2u], q.z); atomicAdd(&FACC[k + 3u], 1);
}`;
const WGSL_FLUID = `
${UNI.wgsl}
@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var tA: texture_3d<f32>;
@group(0) @binding(2) var tB: texture_3d<f32>;
@group(0) @binding(3) var outT: texture_storage_3d<rgba16float, write>;
@group(0) @binding(4) var smp: sampler;
@group(0) @binding(5) var<storage, read> FACC: array<i32>;
@group(0) @binding(6) var tS: texture_3d<f32>;   // (vel only) the smoke, which the air moves and which stirs it
fn LA(i: vec3i) -> vec4f { return textureLoad(tA, clamp(i, vec3i(0), vec3i(${FN - 1})), 0); }
fn LB(i: vec3i) -> vec4f { return textureLoad(tB, clamp(i, vec3i(0), vec3i(${FN - 1})), 0); }
fn PA(i: vec3i) -> f32 { if (any(i < vec3i(0)) || any(i >= vec3i(${FN}))) { return 0.0; } return textureLoad(tA, i, 0).x; }   // pressure outside the box is zero: the walls are open
fn inside(p: vec3f) -> f32 { return f32(all(p >= vec3f(0.0)) && all(p <= vec3f(1.0))); }
fn hash3(p: vec3f) -> f32 { var q = fract(p * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.x + q.y) * q.z); }
fn vnoise(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let w = f * f * (3.0 - 2.0 * f); let e = vec2f(0.0, 1.0);
  return mix(mix(mix(hash3(i + e.xxx), hash3(i + e.yxx), w.x), mix(hash3(i + e.xyx), hash3(i + e.yyx), w.x), w.y),
             mix(mix(hash3(i + e.xxy), hash3(i + e.yxy), w.x), mix(hash3(i + e.xyy), hash3(i + e.yyy), w.x), w.y), w.z);
}
fn fbm(p0: vec3f) -> f32 { var p = p0; var a = 0.5; var s = 0.0; for (var i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.03 + vec3f(17.1, 9.2, 4.7); a *= 0.5; } return s / 0.875; }
const X = vec3i(1, 0, 0); const Y = vec3i(0, 1, 0); const Z = vec3i(0, 0, 1);
/* a puff [2026-12-19]: x how far inside its round cloud this place is (1 at the middle), y the same broken up into ragged lumps */
fn puff(k: i32, p: vec3f) -> vec2f {
  let e = U.flE0[k]; let d = p - e.xyz; let r = max(e.w, 1e-4); let g = exp(-dot(d, d) / (r * r));
  if (g < 0.002) { return vec2f(0.0); }
  let seed = select(f32(k) * 7.3 + e.x * 31.0, U.flE2[k].z, U.flE2[k].z > 0.0);
  let n = fbm(d / r * U.flR.x + vec3f(seed, seed * 1.7, -seed));
  return vec2f(g, g * max(0.0, 1.0 + U.flQ.z * (n * 2.0 - 1.0) * 2.2));
}
/* the swirl of the air ---- tA air */
@compute @workgroup_size(4, 4, 4) fn curl(@builtin(global_invocation_id) gid: vec3u) {
  let i = vec3i(gid);
  let dx = LA(i + X).xyz - LA(i - X).xyz; let dy = LA(i + Y).xyz - LA(i - Y).xyz; let dz = LA(i + Z).xyz - LA(i - Z).xyz;
  textureStore(outT, i, vec4f(0.5 * vec3f(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x) * ${FN / 64}, 1.0));
}
/* the air: carried along by itself, then pushed ---- tA air, tB swirl */
@compute @workgroup_size(4, 4, 4) fn vel(@builtin(global_invocation_id) gid: vec3u) {
  let i = vec3i(gid); let p = (vec3f(gid) + 0.5) / ${FN}.0; let dt = U.flBox.y;
  let back = p - LA(i).xyz * dt;
  var v = textureSampleLevel(tA, smp, back, 0.0).xyz * inside(back) * exp(-U.flP.y * dt);
  let w = LB(i).xyz;
  let eta = vec3f(length(LB(i + X).xyz) - length(LB(i - X).xyz), length(LB(i + Y).xyz) - length(LB(i - Y).xyz), length(LB(i + Z).xyz) - length(LB(i - Z).xyz));
  v += cross(eta / (length(eta) + 1e-5), w) * U.flP.x * dt;
  var s = vec4f(0.0);                                   // the particles here: their velocities added up, and how many (smoothed over the cells round this one)
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = clamp(i + vec3i(x, y, z), vec3i(0), vec3i(${FN - 1}));
    let k = u32((c.z * ${FN} + c.y) * ${FN} + c.x) * 4u;
    s += vec4f(f32(FACC[k]), f32(FACC[k + 1u]), f32(FACC[k + 2u]), f32(FACC[k + 3u])) * (f32((2 - abs(x)) * (2 - abs(y)) * (2 - abs(z))) / 64.0);
  } } }
  if (s.w > 1e-3) {
    let crowd = s.w * U.flQ.x;
    v += (s.xyz / (256.0 * s.w) - v) * (1.0 - exp(-crowd * U.flBox.w * dt * 6.0));   // moving particles drag the air with them
    if (U.flP.z > 0.0) {
      let q = p * U.flP.w + vec3f(0.0, U.flBox.z * U.flQ.y, U.flBox.z * U.flQ.y * 0.6);
      v += (vec3f(fbm(q), fbm(q + vec3f(31.4, 7.7, 13.1)), fbm(q + vec3f(5.3, 41.9, 23.6))) - 0.5) * U.flP.z * smoothstep(0.0, 0.25, crowd) * dt * 2.5;
    }
  }
  let sm = textureSampleLevel(tS, smp, p, 0.0);          // the smoke here [2026-12-29]: the shifting wind stirs it as it does particles, and while it is fresh it can lift the air
  if (sm.r > 0.002) {
    v.y += U.smI2.y * sm.g * dt * 4.0;
    if (U.flP.z > 0.0) {
      let q = p * U.flP.w + vec3f(0.0, U.flBox.z * U.flQ.y, U.flBox.z * U.flQ.y * 0.6);
      v += (vec3f(fbm(q), fbm(q + vec3f(31.4, 7.7, 13.1)), fbm(q + vec3f(5.3, 41.9, 23.6))) - 0.5) * U.flP.z * smoothstep(0.0, 0.25, sm.r) * dt * 2.5;
    }
  }
  for (var k = 0; k < 6; k++) {                          // puffs: the air inside one is thrown outward, and along the puff's own throw
    if (U.flE1[k].w <= 0.0) { continue; }
    let pf = puff(k, p); if (pf.x < 0.002) { continue; }
    let e = U.flE0[k]; let d = p - e.xyz;
    let want = d * U.flE1[k].w / 3.0 * pf.y / max(pf.x, 1e-3) + U.flE1[k].xyz;
    v += (want - v) * exp(-dot(d, d) / (e.w * e.w * 2.25)) * clamp(dt * 20.0, 0.0, 1.0);
  }
  if (!(dot(v, v) < 1e6)) { v = vec3f(0.0); }
  textureStore(outT, i, vec4f(clamp(v, vec3f(-6.0), vec3f(6.0)), 1.0));
}
/* how much the air is piling up ---- tA air */
@compute @workgroup_size(4, 4, 4) fn div(@builtin(global_invocation_id) gid: vec3u) {
  let i = vec3i(gid); let p = (vec3f(gid) + 0.5) / ${FN}.0;
  var dv = 0.5 * (LA(i + X).x - LA(i - X).x + LA(i + Y).y - LA(i - Y).y + LA(i + Z).z - LA(i - Z).z);
  for (var k = 0; k < 6; k++) { if (U.flE1[k].w > 0.0) { dv -= U.flE1[k].w * puff(k, p).y / ${FN}.0; } }   // a puff's blast: the air there swells
  if (U.flR.y > 0.0) { let s = textureSampleLevel(tB, smp, p, 0.0); dv -= U.flR.y * s.g / (1.0 + s.r) * 0.8 / ${FN}.0; }   // fresh smoke goes on swelling (tB: the smoke)
  textureStore(outT, i, vec4f(dv, 0.0, 0.0, 1.0));
}
/* pressure, one relaxation step ---- tA pressure, tB the piling up */
@compute @workgroup_size(4, 4, 4) fn jacobi(@builtin(global_invocation_id) gid: vec3u) {
  let i = vec3i(gid);
  let s = PA(i + X) + PA(i - X) + PA(i + Y) + PA(i - Y) + PA(i + Z) + PA(i - Z);
  textureStore(outT, i, vec4f((s - textureLoad(tB, i, 0).x) / 6.0, 0.0, 0.0, 1.0));
}
/* take the pressure's slope out of the air ---- tA pressure, tB air */
@compute @workgroup_size(4, 4, 4) fn grad(@builtin(global_invocation_id) gid: vec3u) {
  let i = vec3i(gid);
  let g = vec3f(PA(i + X) - PA(i - X), PA(i + Y) - PA(i - Y), PA(i + Z) - PA(i - Z));
  textureStore(outT, i, vec4f(textureLoad(tB, i, 0).xyz - 0.5 * g, 1.0));
}`;
const SLN = 64;
/* SMOKE [2026-12-19, its full detail 2026-12-29], from the owner's Particles 3D: a cloud in the air's box (r how much, g how fresh,
   b its grain, a its age; the last three weighted by how much there is), carried by the air, fed where smoke-giving particles are
   and by puffs. How fine its grid is: the size of the textures (engine.js smokeGrid). Three kernels a frame:
     adv     carried along, plainly
     adv2    the blur that carrying adds taken out again (MacCormack, held inside what was there), then thinned, aged and fed
     light   how much light reaches each place: the key and the point lights, through the smoke and the particles */
const WGSL_SMOKE_HEAD = `
${UNI.wgsl}
@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var tS: texture_3d<f32>;
@group(0) @binding(4) var smp: sampler;
fn inside(p: vec3f) -> f32 { return f32(all(p >= vec3f(0.0)) && all(p <= vec3f(1.0))); }
/* how thick the smoke is here: its grain, born with it and carried along, opens it into billows and holes */
fn sdens(s: vec4f) -> f32 { return s.r * max(0.0, 1.0 + U.smD.x * (clamp(s.b / (s.r + 1e-3), 0.0, 1.0) * 2.0 - 1.0) * 1.3); }
`;
const WGSL_SMOKE = WGSL_SMOKE_HEAD + `
@group(0) @binding(2) var tV: texture_3d<f32>;
@group(0) @binding(3) var outT: texture_storage_3d<rgba16float, write>;
@group(0) @binding(5) var<storage, read> SMACC: array<i32>;
@group(0) @binding(6) var tC: texture_3d<f32>;
fn hash3(p: vec3f) -> f32 { var q = fract(p * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.x + q.y) * q.z); }
fn vnoise(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let w = f * f * (3.0 - 2.0 * f); let e = vec2f(0.0, 1.0);
  return mix(mix(mix(hash3(i + e.xxx), hash3(i + e.yxx), w.x), mix(hash3(i + e.xyx), hash3(i + e.yyx), w.x), w.y),
             mix(mix(hash3(i + e.xxy), hash3(i + e.yxy), w.x), mix(hash3(i + e.xyy), hash3(i + e.yyy), w.x), w.y), w.z);
}
fn fbm(p0: vec3f) -> f32 { var p = p0; var a = 0.5; var s = 0.0; for (var i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.03 + vec3f(17.1, 9.2, 4.7); a *= 0.5; } return s / 0.875; }
fn puff(k: i32, p: vec3f) -> vec3f {                    // as the air's own (WGSL_FLUID), and z its finer grain
  let e = U.flE0[k]; let d = p - e.xyz; let r = max(e.w * U.flE2[k].y, 1e-4); let g = exp(-dot(d, d) / (r * r));
  if (g < 0.002) { return vec3f(0.0); }
  let seed = select(f32(k) * 7.3 + e.x * 31.0, U.flE2[k].z, U.flE2[k].z > 0.0);
  let n = fbm(d / r * U.flR.x + vec3f(seed, seed * 1.7, -seed));
  let fine = fbm(d / r * 4.0 * U.flR.x + vec3f(seed * 3.1, 5.0 - seed, seed));
  return vec3f(g, g * max(0.0, 1.0 + U.flQ.z * (n * 2.0 - 1.0) * 2.2), smoothstep(0.3, 0.7, fine));
}
fn cnt(c0: vec3i) -> f32 { let c = clamp(c0, vec3i(0), vec3i(${FN - 1})); return f32(SMACC[u32((c.z * ${FN} + c.y) * ${FN} + c.x)]); }
fn step3(p: vec3f) -> vec3f { return (textureSampleLevel(tV, smp, p, 0.0).xyz + vec3f(0.0, U.smP.z, 0.0)) * U.flBox.y; }   // how far the smoke here moves this frame
/* carried ---- tS the smoke before, tV the air */
@compute @workgroup_size(4, 4, 4) fn adv(@builtin(global_invocation_id) gid: vec3u) {
  let p = (vec3f(gid) + 0.5) / vec3f(textureDimensions(outT)); let back = p - step3(p);
  textureStore(outT, vec3i(gid), textureSampleLevel(tS, smp, back, 0.0) * inside(back));
}
/* made crisp again, thinned, aged and fed ---- tS the carried smoke, tV the air, tC the smoke before */
@compute @workgroup_size(4, 4, 4) fn adv2(@builtin(global_invocation_id) gid: vec3u) {
  let di = vec3i(textureDimensions(outT)); let dim = vec3f(di);
  let i = vec3i(gid); let p = (vec3f(gid) + 0.5) / dim; let dt = U.flBox.y; let off = step3(p);
  var s = textureLoad(tS, i, 0);
  if (U.smD.y > 0.001) {
    let corr = s + 0.5 * U.smD.y * (textureLoad(tC, i, 0) - textureSampleLevel(tS, smp, p + off, 0.0));
    let b0 = clamp(vec3i(floor((p - off) * dim - 0.5)), vec3i(0), di - 1); let b1 = min(b0 + 1, di - 1);
    var mn = vec4f(1e9); var mx = vec4f(-1e9);
    for (var c = 0; c < 8; c++) { let v = textureLoad(tC, select(b0, b1, vec3<bool>((c & 1) != 0, (c & 2) != 0, (c & 4) != 0)), 0); mn = min(mn, v); mx = max(mx, v); }
    s = clamp(corr, mn, mx) * inside(p - off);
  }
  let edge = min(min(min(p.x, 1.0 - p.x), min(p.y, 1.0 - p.y)), min(p.z, 1.0 - p.z));
  let ef = smoothstep(0.0, 0.1, edge);
  s *= exp(-U.smP.y * dt) * mix(exp(-dt * 6.0), 1.0, ef);   // it thins out, and is gone before it meets the box's wall
  s.g *= exp(-U.smO.w * dt);
  if (U.smD.z > 0.0) {                                  // the end of its life: gone over the last share of it
    let life = U.smD.z; let soft = max(U.smD.w, 0.02);
    s *= exp(-dt * smoothstep(life * (1.0 - soft), life, s.a / (s.r + 1e-4)) * 5.0 / max(life * soft, 0.25));
  }
  s.a += s.r * dt;
  if (U.smP.w > 0.0) {                                  // the particles that give it off, read smoothly between the count's cells
    let f = p * ${FN}.0 - 0.5; let b = vec3i(floor(f)); let w = fract(f);
    let n = mix(mix(mix(cnt(b), cnt(b + vec3i(1, 0, 0)), w.x), mix(cnt(b + vec3i(0, 1, 0)), cnt(b + vec3i(1, 1, 0)), w.x), w.y),
                mix(mix(cnt(b + vec3i(0, 0, 1)), cnt(b + vec3i(1, 0, 1)), w.x), mix(cnt(b + vec3i(0, 1, 1)), cnt(b + vec3i(1, 1, 1)), w.x), w.y), w.z);
    if (n > 0.0) {
      let a = min(n / 16.0 * U.flQ.x, 4.0) * U.smP.w * dt * 0.5 * ef;   // (none is given off at the box's wall: it would end there in a flat face)
      let q = p * 21.0 + vec3f(0.0, -U.flBox.z * 1.3, U.flBox.z * 0.7);      // its grain: lumps that drift through the source, so what leaves it is uneven
      s += vec4f(a, a, a * smoothstep(0.3, 0.7, fbm(q)), 0.0);
    }
  }
  { for (var k = 0; k < 6; k++) { if (U.flE1[k].w > 0.0 && U.flE2[k].x > 0.0) { let pf = puff(k, p); let a = U.flE2[k].x * pf.y * dt * ef; s += vec4f(a, a, a * pf.z, 0.0); } } }
  if (!(s.r < 1e6) || !(s.a < 1e6)) { s = vec4f(0.0); }
  s *= min(1.0, U.smI2.z / max(s.r, 1e-3));
  textureStore(outT, i, max(s, vec4f(0.0)));
}`;
/* [wisps 2026-12-29] detail smaller than the smoke's grid: a fine pattern that the air pulls along. Kept here is how far the air has carried each
   place since the pattern was laid out; so that it never winds up to threads, there are two, each laid out afresh every WISPT seconds while the
   other one shows (U.flR.z counts those rounds, U.flR.w says which starts again now: 1, 2) */
const WGSL_SMOKE_DRIFT = `
${UNI.wgsl}
@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var tA: texture_3d<f32>;
@group(0) @binding(2) var tB: texture_3d<f32>;
@group(0) @binding(3) var outA: texture_storage_3d<rgba16float, write>;
@group(0) @binding(4) var smp: sampler;
@group(0) @binding(5) var outB: texture_storage_3d<rgba16float, write>;
@group(0) @binding(6) var tV: texture_3d<f32>;
@compute @workgroup_size(4, 4, 4) fn drift(@builtin(global_invocation_id) gid: vec3u) {
  let p = (vec3f(gid) + 0.5) / vec3f(textureDimensions(outA));
  let off = (textureSampleLevel(tV, smp, p, 0.0).xyz + vec3f(0.0, U.smP.z, 0.0)) * U.flBox.y;
  let a = textureSampleLevel(tA, smp, p - off, 0.0).xyz + off; let b = textureSampleLevel(tB, smp, p - off, 0.0).xyz + off;
  textureStore(outA, vec3i(gid), vec4f(select(a, vec3f(0.0), U.flR.w == 1.0), 0.0));
  textureStore(outB, vec3i(gid), vec4f(select(b, vec3f(0.0), U.flR.w == 2.0), 0.0));
}`;
const WISPT = 1.6, WISPN = 64;
/* how large the smoke is drawn, by Forces, Smoke, Drawn at: about so many pixels (never under half the picture's width, but for Quick) */
/* how fine the smoke is [2026-12-29]: the Quality setting, or Ultra while a video is made (not in the stepped stills of preset-check: they
   open the page with ?clean). In the studio core/page.js sets C.render.final for a render's frames. */
const SMOKEQ = { draft: { n: 96, res: 'quick' }, good: { n: 128, res: 'fine' }, high: { n: 160, res: 'fine' }, ultra: { n: 256, res: 'full' } };
const inVideo = () => { const r = window.Confluence && Confluence.render; return !!r && (!!r.final || (!!r.rendering && !/[?&]clean\b/.test(location.search))); };
const smokeQ = (P) => (P.smrender !== 'off' && inVideo() ? (SMOKE_SMALL ? SMOKEQ.high : SMOKEQ.ultra) : SMOKEQ[P.smq] || { n: +P.smgrid || 160, res: P.smres });
const SMOKE_SMALL = Math.min(screen.width, screen.height) < 600;   // a phone: Ultra would not fit in its memory
/* saved before there was a Quality setting: what was picked by hand stays */
const ownSmoke = (v) => (v && !('smq' in v) && ('smgrid' in v || 'smres' in v) ? Object.assign({}, v, { smq: +v.smgrid === 160 && v.smres === 'fine' ? 'high' : +v.smgrid === 96 && v.smres === 'quick' ? 'draft' : 'own' }) : v);
const smokeSize = (w, h, res) => { const s = res === 'full' ? 1 : Math.min(1, Math.max(0.5, Math.sqrt((res === 'quick' ? 8e5 : 1.6e6) / (w * h)))); return [Math.max(2, Math.round(w * s)), Math.max(2, Math.round(h * s))]; };
/* the pattern itself: 64 cells that repeat, x soft lumps, y thin ridges; three sizes in each, the smallest two cells wide */
function wispNoise() {
  const N = WISPN, out = new Uint8Array(N * N * N * 4); let seed = 90210; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const sum = [new Float32Array(N * N * N), new Float32Array(N * N * N)];
  [[8, 1], [16, 0.62], [32, 0.4]].forEach(([L, amp]) => { for (let c = 0; c < 2; c++) {
    const g = new Float32Array(L * L * L * 3); for (let i = 0; i < L * L * L; i++) { const z = rnd() * 2 - 1, a = rnd() * 6.28318, r = Math.sqrt(1 - z * z); g[i * 3] = r * Math.cos(a); g[i * 3 + 1] = r * Math.sin(a); g[i * 3 + 2] = z; }
    const k = L / N, f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o++) {
      const X = (x + 0.5) * k, Y = (y + 0.5) * k, Z = (z + 0.5) * k, x0 = Math.floor(X), y0 = Math.floor(Y), z0 = Math.floor(Z), fx = X - x0, fy = Y - y0, fz = Z - z0, u = f(fx), v = f(fy), w = f(fz); let n = 0;
      for (let q = 0; q < 8; q++) { const i = q & 1, j = (q >> 1) & 1, l = q >> 2, h = (((z0 + l) % L) * L + ((y0 + j) % L)) * L + ((x0 + i) % L);
        n += (i ? u : 1 - u) * (j ? v : 1 - v) * (l ? w : 1 - w) * (g[h * 3] * (fx - i) + g[h * 3 + 1] * (fy - j) + g[h * 3 + 2] * (fz - l)); }
      sum[c][o] += amp * (c ? 0.42 - Math.abs(n) * 2.4 : n * 1.9);
    } } });
  for (let o = 0; o < N * N * N; o++) for (let c = 0; c < 2; c++) out[o * 4 + c] = Math.max(0, Math.min(255, Math.round((sum[c][o] * 0.5 + 0.5) * 255)));
  return out;
}
/* what light reaches each place ---- tS the smoke now, tG the light grid (how the particles crowd, and the light they bounce)
     outL   rgb the point lights and the bounced light, a the share of the key light left after smoke and particles
     outK   for the particles: x the key light left after the smoke alone, y the same for the point lights */
const WGSL_SMOKE_LIGHT = WGSL_SMOKE_HEAD + `
@group(0) @binding(2) var tG: texture_3d<f32>;
@group(0) @binding(3) var outL: texture_storage_3d<rgba16float, write>;
@group(0) @binding(5) var outK: texture_storage_3d<rgba16float, write>;
/* from p toward d (in the box), n looks: x smoke met, y particles met, each as thickness x length */
fn walk(p: vec3f, d: vec3f, n: i32, lead: f32) -> vec2f {
  var s = vec2f(0.0);
  for (var k = 0; k < n; k++) { let q = p + d * (lead + (1.0 - lead) * (f32(k) + 0.5) / f32(n)); let f = inside(q);
    s.x += sdens(textureSampleLevel(tS, smp, q, 0.0)) * f; if (U.smR.w > 0.0) { s.y += textureSampleLevel(tG, smp, q, 0.0).w * f; } }
  return s * (1.0 - lead) * length(d) / f32(n) * vec2f(U.smP.x * U.smL.x * 2.0, U.smR.w * 14.0);
}
@compute @workgroup_size(4, 4, 4) fn light(@builtin(global_invocation_id) gid: vec3u) {
  let p = (vec3f(gid) + 0.5) / ${SLN}.0; let ext = U.flBox.x;
  let m3 = mat3x3f(U.scM[0].xyz, U.scM[1].xyz, U.scM[2].xyz);
  let t = walk(p, normalize(transpose(m3) * U.lightDir.xyz) * 0.5, 16, 0.03);
  var pl = vec3f(0.0); var open = 0.0; var got = 0.0;
  if (U.smR.x > 0.0 || U.smR.z > 0.0) {
    let x = m3 * ((p * 2.0 - 1.0) * ext) + U.scM[3].xyz;
    let nl = i32(U.sFLP.x); let core = U.sCore.w > 0.001; let r2 = U.sFLP.y * U.sFLP.y;
    for (var j = 0; j < nl + select(0, 1, core); j++) {
      let isC = j == nl; let at = select(U.sFL[min(j, 7)].xyz, U.sCore.xyz, isC);
      let dl = at - x; let dd = dot(dl, dl); var c = vec3f(0.0);
      if (isC) { let rc = U.sCoreC.w * U.sCoreC.w; c = U.sCoreC.rgb * U.sCore.w * rc / (rc + 3.0 * dd) * (1.0 + U.sCoreP.y * exp(-dd / max(0.04 * rc, 1e-6))); }
      else { if (dd > 9.0 * r2) { continue; } c = U.sFLC[j].rgb * abs(U.sFL[j].w) * r2 / (r2 + 4.0 * dd) * (1.0 - dd / (9.0 * r2)); }
      let lum = dot(c, vec3f(0.333)); if (lum < 0.002) { continue; }
      let w = walk(p, transpose(m3) * (at - U.scM[3].xyz) / ext * 0.5 + 0.5 - p, 6, 0.05);
      pl += c * exp(-w.x - w.y); open += lum; got += lum * exp(-w.x);
    }
  }
  pl = pl * U.smR.x * 1.3;
  if (U.smR.y > 0.0) { pl += textureSampleLevel(tG, smp, p, 0.0).rgb * U.smR.y; }
  textureStore(outL, vec3i(gid), vec4f(min(pl, vec3f(60.0)), exp(-t.x - t.y)));
  textureStore(outK, vec3i(gid), vec4f(exp(-t.x), select(1.0, got / max(open, 1e-5), open > 1e-5), 0.0, 1.0));
}`;
/* the smoke drawn: a ray through the box for each pixel (at half size), stopping at the front of the particles where their depth is known */
const WGSL_SMOKE_DRAW = WGSL_SMOKE_HEAD + `
@group(0) @binding(2) var tL: texture_3d<f32>;
@group(0) @binding(3) var skin: texture_depth_2d;
@group(0) @binding(5) var tA: texture_3d<f32>;
@group(0) @binding(6) var tB: texture_3d<f32>;
@group(0) @binding(7) var tW: texture_3d<f32>;
@group(0) @binding(8) var rep: sampler;
/* the fine pattern here, about -1..1; far: how much of its smallest part a pixel can still show */
fn wisp1(q: vec3f, far: f32) -> f32 {
  let a = textureSampleLevel(tW, rep, q * 2.7, 0.0).xy * 2.0 - 1.0; var n = a.x * 0.55 + a.y * 0.6;
  if (far > 0.02) { let b = textureSampleLevel(tW, rep, q.yzx * 10.3 + 0.37, 0.0).xy * 2.0 - 1.0; n += (b.x * 0.28 + b.y * 0.46) * min(far, 1.0);
    let near = clamp(far * 2.9 - 3.05, 0.0, 1.0);        // far runs to 1.4: (right up close: one size finer still)
    if (near > 0.02) { let c = textureSampleLevel(tW, rep, q.zxy * 31.0 + 0.71, 0.0).xy * 2.0 - 1.0; n += (c.x * 0.16 + c.y * 0.26) * near; } }
  return n;
}
fn wisps(u: vec3f, far: f32) -> f32 {
  let ph = U.flR.z; let w = 1.0 - abs(fract(ph) * 2.0 - 1.0); let k = U.smI.w; var n = 0.0;
  if (w > 0.02) { n += w * wisp1((u - textureSampleLevel(tA, smp, u, 0.0).xyz) * k + floor(ph) * vec3f(0.317, 0.731, 0.543), far); }
  if (w < 0.98) { n += (1.0 - w) * wisp1((u - textureSampleLevel(tB, smp, u, 0.0).xyz) * k + floor(ph + 0.5) * vec3f(0.619, 0.283, 0.877) + 0.5, far); }
  return n / sqrt(w * w + (1.0 - w) * (1.0 - w));
}
/* it eats most into the thin parts, and leaves lumps and creases in the thick ones */
fn opened(b: f32, n: f32) -> f32 { return b * clamp(1.0 + U.smI.z * n * mix(3.2, 1.5, smoothstep(0.0, 1.6, b)), 0.0, 3.5); }
struct VO { @builtin(position) pos: vec4f, @location(0) ndc: vec2f }
@vertex fn vs(@builtin(vertex_index) vi: u32) -> VO { let p = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u)) * 2.0 - 1.0; return VO(vec4f(p, 0.0, 1.0), p); }
fn hg(c: f32, g: f32) -> f32 { return min((1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * c, 1e-3), 1.5), 12.0); }
/* the colour of light of which this share has got through: the tint survives longest, the others are eaten first */
fn tinted(t: f32) -> vec3f { return pow(vec3f(max(t, 1e-5)), mix(vec3f(1.0), 0.35 + 2.4 * (1.0 - U.smT.rgb), U.smT.w)); }
/* the smoke read along a smooth curve through its cells (a cubic B-spline, as eight ordinary lookups), so the grid does not show as facets */
fn smooth3(p: vec3f) -> vec4f {
  let dim = vec3f(textureDimensions(tS)); let c = p * dim - 0.5; let f = fract(c); let i0 = floor(c); let f2 = f * f; let f3 = f2 * f;
  let w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0; let w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0; let w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0; let w3 = f3 / 6.0;
  let g0 = w0 + w1; let g1 = w2 + w3; let h0 = (i0 + w1 / g0 - 0.5) / dim; let h1 = (i0 + w3 / g1 + 1.5) / dim;
  var o = vec4f(0.0);
  for (var k = 0; k < 8; k++) { let b = vec3<bool>((k & 1) != 0, (k & 2) != 0, (k & 4) != 0); let g = select(g0, g1, b); o += textureSampleLevel(tS, smp, select(h0, h1, b), 0.0) * g.x * g.y * g.z; }
  return o;
}
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let far = U.invVP * vec4f(in.ndc, 1.0, 1.0); let ro = U.camPos.xyz; let rd = normalize(far.xyz / far.w - ro);
  let m3 = mat3x3f(U.scM[0].xyz, U.scM[1].xyz, U.scM[2].xyz);
  let o = transpose(m3) * (ro - U.scM[3].xyz); let d = transpose(m3) * rd; let ext = U.flBox.x;
  let inv = 1.0 / (d + vec3f(1e-6) * (step(vec3f(0.0), d) * 2.0 - 1.0));
  let ta = (vec3f(-ext) - o) * inv; let tb = (vec3f(ext) - o) * inv; let lo = min(ta, tb); let hi = max(ta, tb);
  let t0 = max(max(max(lo.x, lo.y), lo.z), 0.0); var t1 = min(min(hi.x, hi.y), hi.z);
  let dim = vec2f(textureDimensions(skin)); let z = textureLoad(skin, vec2i(clamp(vec2f(in.ndc.x * 0.5 + 0.5, 0.5 - in.ndc.y * 0.5) * dim, vec2f(0.0), dim - 1.0)), 0);
  if (z < 0.99999) { let w = U.invVP * vec4f(in.ndc, z, 1.0); t1 = min(t1, length(w.xyz / w.w - ro)); }   // the particles' front: nothing behind it shows
  if (t1 <= t0) { return vec4f(0.0); }
  let st = 2.0 * ext * 1.7321 / U.smA.w; let fine = U.smI.z > 0.001; let n = min(i32(ceil((t1 - t0) / st)), 320) * select(1, 2, fine);   // (steps of one length, so nothing shifts as the front of the particles moves)
  let jit = fract(52.9829189 * fract(dot(in.pos.xy, vec2f(0.06711056, 0.00583715))));
  let cosT = dot(rd, U.lightDir.xyz); let g = U.smL.z; let clean = 1.0 - U.smM.x;
  let hgA = hg(cosT, g); let hgB = hg(cosT, g * 0.5);
  let ldir = normalize(transpose(m3) * U.lightDir.xyz) * 1.3 / U.smA.w;
  var acc = vec3f(0.0); var tr = 1.0; var deep = 0.0; var at = t0 + jit * st; var last = st;
  for (var k = 0; k < n; k++) {
    if (k > 0) { at += last; } if (at > t1) { break; } last = select(st, st * 0.5, fine);
    let u = (o + d * at) / ext * 0.5 + 0.5;
    var s = textureSampleLevel(tS, smp, u, 0.0); if (s.r < 1e-3) { continue; }      // (empty air costs one lookup)
    if (!fine) { s = smooth3(u); }                       // (the wisps hide the grid's facets by themselves, at an eighth of the cost)
    let eg = min(min(min(u.x, 1.0 - u.x), min(u.y, 1.0 - u.y)), min(u.z, 1.0 - u.z));
    let wall = smoothstep(0.0, 0.08, eg); var den = sdens(s) * wall; if (den < 0.002) { continue; }
    var relief = 1.0;
    if (fine) {                                          // finer than the grid: half steps here, and each lump lit and shaded by what lies just toward the light
      last = st * mix(1.0, 0.5, smoothstep(0.03, 0.2, tr)); let far = clamp(1.6 - at * U.smI2.x / (2.0 * ext) * 330.0 * U.smI.w, 0.0, 1.4) * smoothstep(0.03, 0.15, tr);   // (what lies deep behind other smoke needs less care)
      let b0 = den; den = opened(b0, wisps(u, far)); let q = u + ldir; let b1 = sdens(textureSampleLevel(tS, smp, q, 0.0)) * wall;
      relief = exp(-clamp((opened(b1, wisps(q, min(far, 1.0))) - den - (b1 - b0) * 0.8) * 0.9 + 0.12, -0.45, 2.2) * min(U.smI.z * 1.3, 1.0));
      if (den < 0.002) { continue; }
    }
    let od = den * U.smP.x * last / (2.0 * ext) * 6.0; let a = 1.0 - exp(-od);
    let l4 = textureSampleLevel(tL, smp, u, 0.0); let through = l4.a; let tau = -log(max(through, 1e-4));
    let fresh = clamp(s.g / (s.r + 0.02), 0.0, 1.0);
    /* the key light straight on, then the same light bounced about inside, softer and from every side */
    var lit = tinted(through) * hgA * relief + U.smM.y * clean * (0.55 * tinted(pow(through, 0.35)) * hgB + 0.3 * tinted(pow(through, 0.12))) * sqrt(relief);
    lit *= mix(1.0, (1.0 - exp(-tau * 4.0 - den * 1.5)) * 1.5, U.smM.z);           // its thin skin darker, so the bulges stand out
    var col = mix(U.smO.rgb, U.smQ.rgb, fresh) * clean * (lit * U.keyCol.rgb * U.smQ.w + l4.rgb * sqrt(relief) + U.smA.rgb * U.smL.y * (0.5 + 0.5 * pow(through, 0.3)) * sqrt(relief));
    if (U.smM.w > 0.001) { col *= mix(vec3f(1.0), (0.5 + 0.5 * cos(6.2832 * ((deep + tau * 0.5) * U.smI.x + cosT * 0.5 + U.smI.y + vec3f(0.0, 0.33, 0.67)))) * 1.8, U.smM.w); }
    deep += od;
    col += U.smE.rgb * U.smE.w * fresh * fresh * fresh * 4.0;
    if (U.smW.w > 0.0) { col += U.smW.rgb * U.smW.w * exp(-den * 10.0) * (through * dot(U.keyCol.rgb, vec3f(0.333)) * U.smQ.w * 0.9 + U.smL.y * 2.0 + dot(l4.rgb, vec3f(0.333))); }
    acc += tr * a * col; tr *= 1.0 - a;
    if (tr < 0.01) { break; }
  }
  return vec4f(min(acc, vec3f(24.0)), 1.0 - tr);
}`;
const LG = 48;
const WGSL_LGRID = `
${UNI.wgsl}
struct GRec { a: vec4f, b: vec4f, c: vec4f, d: vec4f }
@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var<storage, read> GS: array<GRec>;
@group(0) @binding(2) var<storage, read_write> LACC: array<atomic<i32>>;
fn eR(v: vec3f) -> vec3f { return mat3x3f(U.eRot[0].xyz, U.eRot[1].xyz, U.eRot[2].xyz) * v; }               // this emitter's turn
fn eRT(v: vec3f) -> vec3f { return transpose(mat3x3f(U.eRot[0].xyz, U.eRot[1].xyz, U.eRot[2].xyz)) * v; }
fn toScene(p: vec3f) -> vec3f { return eR(p) + U.eOff.xyz; }     // from this emitter's own space to the scene's (where forces, lights and the pointer live)
fn toLocal(q: vec3f) -> vec3f { return eRT(q - U.eOff.xyz); }

@group(0) @binding(3) var outL: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(128)
fn splat(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= u32(U.count.x)) { return; }
  let g = GS[i]; if (g.d.z > 4.5 || fract(g.d.z) > 0.74) { return; }      // motes, sparks and particles faded out by their lifecycle count for nothing
  if (U.nNode.y > 0.0 && floor(g.d.z + 0.01) != 2.0) {                     // the outer layer is open air to the grid: it neither crowds the shape nor darkens itself
    var h = i + 0x68bc21ebu; for (var k = 0u; k < 4u; k++) { let s0 = h * 747796405u + 2891336453u; let w = ((s0 >> ((s0 >> 28u) + 4u)) ^ s0) * 277803737u; h = ((w >> 22u) ^ w) + k + 1u; }
    if (f32((h - 4u) >> 8u) / 16777216.0 < U.nNode.y) { return; }
  }
  let c = vec3i(floor((toScene(g.a.xyz) / U.lgBox.x * 0.5 + 0.5) * ${LG}.0));
  if (any(c < vec3i(0)) || any(c >= vec3i(${LG}))) { return; }
  atomicAdd(&LACC[u32((c.z * ${LG} + c.y) * ${LG} + c.x) * 4u + 3u], i32(max(U.eLg.x, 1.0)));   // (weighted: each emitter counts as dense as it would be on its own grid)
}
@compute @workgroup_size(4, 4, 4)
fn resolve(@builtin(global_invocation_id) gid: vec3u) {
  var s = vec4f(0.0);
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = clamp(vec3i(gid) + vec3i(x, y, z), vec3i(0), vec3i(${LG - 1}));
    let w = f32((2 - abs(x)) * (2 - abs(y)) * (2 - abs(z))) / 64.0;
    let i = u32((c.z * ${LG} + c.y) * ${LG} + c.x) * 4u;
    s += vec4f(f32(atomicLoad(&LACC[i])), f32(atomicLoad(&LACC[i + 1u])), f32(atomicLoad(&LACC[i + 2u])), f32(atomicLoad(&LACC[i + 3u]))) * w;
  } } }
  textureStore(outL, vec3i(gid), vec4f(min(s.rgb / 256.0 * U.lgP.y, vec3f(60.0)), s.w * U.lgBox.y));
}`;
/* light in the air: rays from the eye through a thin haze (and through the cloud itself), lit by the floating lights,
   the core light and a little of the key, each scattered more toward the eye when it shines from behind */
const WGSL_AIR = `
${UNI.wgsl}
@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var lightGrid: texture_3d<f32>;
@group(0) @binding(2) var smp: sampler;
struct HZr { n: u32, p0: u32, p1: u32, p2: u32, L: array<vec4f, 96> };
@group(0) @binding(3) var<storage, read> HZB: HZr;   // flashing links, as lines of light
struct VO { @builtin(position) pos: vec4f, @location(0) ndc: vec2f }
@vertex fn vs(@builtin(vertex_index) vi: u32) -> VO { let p = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u)) * 2.0 - 1.0; return VO(vec4f(p, 0.0, 1.0), p); }
fn hgA(c: f32) -> f32 { let g = U.air.z; let b = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / max(b * sqrt(b), 1e-4); }
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let far = U.invVP * vec4f(in.ndc, 1.0, 1.0); let fw = far.xyz / far.w;
  let ro = U.camPos.xyz; let rd = normalize(fw - ro);
  let ext = U.lgBox.x * 2.2; let b = dot(ro, rd); let cc = dot(ro, ro) - ext * ext; let disc = b * b - cc;
  if (disc <= 0.0) { return vec4f(0.0); }
  let t0 = max(-b - sqrt(disc), 0.0); let t1 = -b + sqrt(disc); if (t1 <= t0) { return vec4f(0.0); }
  let n = 24; let st = (t1 - t0) / f32(n); let jit = fract(sin(dot(in.pos.xy, vec2f(12.9898, 78.233))) * 43758.55);
  var sum = vec3f(0.0); var tr = 1.0; let R = U.sShape.w;
  let m3 = mat3x3f(U.model[0].xyz, U.model[1].xyz, U.model[2].xyz);
  for (var k = 0; k < n; k++) {
    let x = ro + rd * (t0 + (f32(k) + jit) * st);
    let q = transpose(m3) * x;
    let fadeE = 1.0 - smoothstep(U.lgBox.x * 1.1, ext, length(x));   // the haze thins out to nothing, so it has no edge
    var dens = U.air.x * 0.15 / R * fadeE;
    if (U.air.y > 0.001 && U.lgBox.x > 0.0) { dens += textureSampleLevel(lightGrid, smp, q / U.lgBox.x * 0.5 + 0.5, 0.0).w * U.air.y * 0.6 / R; }
    if (dens < 1e-5) { continue; }
    var li = U.keyCol.rgb * U.air.w * 0.15 * hgA(dot(-U.lightDir.xyz, -rd));
    if (U.airLg.x > 0.001 && U.lgBox.x > 0.0) {                    // glowing solids: their light, gathered in the light grid, glows in the haze round them
      let ug = q / U.lgBox.x * 0.5 + 0.5;
      if (all(ug > vec3f(0.0)) && all(ug < vec3f(1.0))) { li += textureSampleLevel(lightGrid, smp, ug, 0.0).rgb * U.airLg.x * 0.6; }
    }
    let nl = i32(U.sFLP.x);
    for (var j = 0; j < nl; j++) { let Lp = U.sFL[j]; let d = Lp.xyz - x; let dd = dot(d, d); let r2 = U.sFLP.y * U.sFLP.y * 4.0;
      li += U.sFLC[j].rgb * abs(Lp.w) * r2 / (r2 + 6.0 * dd) * hgA(dot(-normalize(d), -rd)); }
    if (U.sCore.w > 0.001) { let d = U.sCore.xyz - x; let dd = dot(d, d); let r2 = U.sCoreC.w * U.sCoreC.w;
      li += U.sCoreC.rgb * U.sCore.w * r2 / (r2 + 4.0 * dd) * hgA(dot(-normalize(d), -rd)); }
    sum += li * dens * st * tr; tr *= exp(-dens * st * 0.5);
  }
  // flashing links: for each, find where this ray passes closest to it; a link too far from the ray is skipped at once,
  // and a near one is sampled only along the short stretch of the ray round that point
  let nh = min(HZB.n, 32u);
  if (nh > 0u && U.air.x > 0.001) {
    let rr = U.nHaze.y * R; let r2 = rr * rr; let cut = 3.0 * rr;
    for (var j = 0u; j < nh; j++) {
      let A4 = HZB.L[j * 3u]; let Aw = m3 * A4.xyz; let Bw = m3 * HZB.L[j * 3u + 1u].xyz; let ab = Bw - Aw; let la = length(ab);
      if (la < 1e-5) { continue; }
      let u = ab / la; let w0 = ro - Aw; let bb = dot(rd, u); let dd0 = dot(rd, w0); let ee = dot(u, w0); let den = 1.0 - bb * bb;
      var sl = clamp(select(ee, (ee - bb * dd0) / den, den > 1e-5), 0.0, la);   // along the link
      var tr0 = max(dot(Aw + u * sl - ro, rd), t0);                                // along the ray
      sl = clamp(dot(ro + rd * tr0 - Aw, u), 0.0, la);
      let D = length(ro + rd * tr0 - (Aw + u * sl));
      if (D > cut) { continue; }
      let sn = max(sqrt(max(den, 0.0)), 0.2); let span = min(cut / sn, 3.0 * R + la);
      let ta = max(tr0 - span, t0); let tb = min(tr0 + span, t1); if (tb <= ta) { continue; }
      let ns = 8; let st2 = (tb - ta) / f32(ns); let col = HZB.L[j * 3u + 2u].rgb * A4.w * min(la / R, 1.0);
      for (var k = 0; k < ns; k++) {
        let x = ro + rd * (ta + (f32(k) + jit) * st2);
        let c = Aw + u * clamp(dot(x - Aw, u), 0.0, la); let d = c - x; let dd = dot(d, d);
        let dens = U.air.x * 0.15 / R * (1.0 - smoothstep(U.lgBox.x * 1.1, ext, length(x)));
        sum += col * r2 / (r2 + 6.0 * dd) * hgA(dot(-normalize(d + vec3f(1e-6)), -rd)) * dens * st2;
      }
    }
  }
  return vec4f(min(sum, vec3f(24.0)), 0.0);
}`;
/* the lit part of the frame, averaged: 64 taps, only pixels with light in them count */
const WGSL_ADAPT = `
@group(0) @binding(0) var<uniform> Q: vec4f;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var t0: texture_2d<f32>;
@group(0) @binding(3) var t1: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { let p = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u)) * 2.0 - 1.0; return vec4f(p, 0.0, 1.0); }
@fragment fn fs() -> @location(0) vec4f {
  var s = 0.0; var n = 0.0;
  for (var y = 0; y < 8; y++) { for (var x = 0; x < 8; x++) {
    let c = textureSampleLevel(t0, smp, (vec2f(f32(x), f32(y)) + 0.5) / 8.0, 3.0).rgb; let l = dot(c, vec3f(0.2126, 0.7152, 0.0722));
    if (l > 0.02) { s += log(l + 1e-4); n += 1.0; } } }
  return vec4f(select(-1.0, exp(s / max(n, 1.0)), n > 0.5), n / 64.0, 0.0, 1.0);
}`;
const f16 = (h) => { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; return e === 0 ? s * Math.pow(2, -14) * (f / 1024) : e === 31 ? (f ? NaN : s * Infinity) : s * Math.pow(2, e - 15) * (1 + f / 1024); };
const WGSL_SHADE_IO = `
@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var<storage, read> PS: array<PRec>;
@group(0) @binding(2) var<storage, read> GS: array<GRec>;
@group(0) @binding(3) var<storage, read_write> DS: array<DRec>;
@group(0) @binding(4) var shadowTex: texture_2d<f32>;
@group(0) @binding(5) var shadowSmp: sampler;
@group(0) @binding(11) var shadowTex2: texture_2d<f32>;                  // the opacity map's layers 5 to 8
@group(0) @binding(12) var solidDepth: texture_depth_2d;                 // the solids' real shadow
@group(0) @binding(13) var shadowCmp: sampler_comparison;
@group(0) @binding(6) var<storage, read> LN: array<vec4f>;               // the shared table: lines, nodes, bolts
@group(0) @binding(7) var lightGrid: texture_3d<f32>;                   // the light grid: rgb light bounced last frame, a how crowded it is
@group(0) @binding(8) var<storage, read_write> LACC: array<atomic<i32>>; // where this frame's light is gathered for the next
@group(0) @binding(9) var<storage, read_write> SPK: array<f32>;           // each particle's sparkle this frame, so links can leave it out
@group(0) @binding(14) var smokeK: texture_3d<f32>;                      // how much light the smoke leaves: x of the key light, y of the point lights
@group(0) @binding(10) var<storage, read_write> DZ: array<f32>;           // each particle's depth, so a solid in front of it hides it
`;
/* `on(flag, code)`: a kernel is assembled only from the modules that are switched on */
const on = (flag, code, other) => (flag ? code : (other || ''));

/* ------------------------------------------------------------------ draw + shadow shaders */
const WGSL_DRAW = `
${UNI.wgsl}
struct DRec { a: vec4f, b: vec4f, c: vec4f }
@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var<storage, read> DS: array<DRec>;
@group(0) @binding(2) var<storage, read> DZ: array<f32>;                 // depths (one zero for sprites and links: always in front)
@group(1) @binding(0) var<uniform> SMP: vec4f;                            // [true depth 2026-12-17] x which sample of this frame, y how many, z a seed that changes every frame
fn pcgD(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn rndD(a: u32, b: u32) -> vec2f { let h = pcgD(a ^ pcgD(b + 0x9e3779b9u)); let g = pcgD(h + 1u); return vec2f(f32(h >> 8u), f32(g >> 8u)) / 16777216.0; }
struct VO {
  @builtin(position) pos: vec4f,
  @location(0) q: vec2f,
  @location(1) @interpolate(flat) col: vec4f,
  @location(2) @interpolate(flat) geo: vec4f,     // radius, edge, streak, split
}
fn vsMain(vi: u32, ii: u32) -> VO {
  let d = DS[ii];
  let corner = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0;
  var o: VO;
  let R = d.a.z;
  if (R <= 0.0 || d.b.a <= 0.002) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  let half2 = vec2f(R + max(d.c.w, 0.0) * 1.125 + d.c.z + 1.0, R + 1.0);
  let q = corner * half2;
  let dir = d.c.xy;
  let off = dir * q.x + vec2f(-dir.y, dir.x) * q.y;
  o.pos = vec4f(d.a.xy + off * 2.0 / U.viewport.xy, select(0.0, clamp(DZ[ii], 0.0, 1.0), ii < arrayLength(&DZ)), 1.0);
  o.q = q; o.col = d.b; o.geo = vec4f(R, d.a.w, d.c.z, d.c.w);
  return o;
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO { return vsMain(vi, ii); }
fn disc(q: vec2f, R: f32, edge: f32) -> f32 { return 1.0 - smoothstep(R * (1.0 - edge), R, length(q)); }
/* [true depth 2026-12-17] the particle as a camera with a shutter sees it: each sample of the frame draws it as a solid dot at one moment
   of its motion (so a streak is the average of many moments, not a drawn capsule), a hair off-centre (smooth edges), and it writes
   its depth, so what is in front hides what is behind whatever the order. How see-through it is decides how many samples it is in. */
@vertex fn vsT(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let d = DS[ii];
  let corner = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0;
  var o: VO;
  let R = d.a.z;
  if (R <= 0.0 || d.b.a <= 0.002) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  let si = u32(SMP.x) + u32(SMP.z) * 131u;
  let r1 = rndD(ii, si); let r2 = rndD(ii + 0x51ed27u, si);
  let streak = max(d.c.z, 0.0);
  // one moment of the shutter: spread evenly over the samples (each particle starting somewhere else), so few samples already cover the streak
  let tm = (fract((SMP.x + r1.x) / max(SMP.y, 1.0) + r1.y) * 2.0 - 1.0) * streak;
  let ctr = d.c.xy * tm + (r2 - 0.5) * select(0.0, 1.0, SMP.y > 1.5);
  let q = corner * (R + 1.0);
  o.pos = vec4f(d.a.xy + (ctr + q) * 2.0 / U.viewport.xy, select(0.0, clamp(DZ[ii], 0.0, 1.0), ii < arrayLength(&DZ)), 1.0);
  o.q = q; o.col = vec4f(d.b.rgb, min(1.0, d.b.a * (2.0 * R + 1.1 * streak) / (2.0 * R))); o.geo = vec4f(R, d.a.w, r1.y, r2.x);
  return o;
}
/* [true depth, one sample] the quick way, without grain: first everything as before (no order), then this pass marks how deep the front
   of the mass is at each pixel (pushed back by a thin skin, SMP.w), then the particles are drawn again and only those in that skin land,
   over the rest. So the front is always on top, and soft edges, tiny grains and streaks keep their smooth see-through drawing. */
fn vsSkin(vi: u32, ii: u32) -> VO {
  if (DS[ii].b.a < 0.05 || (DS[ii].c.z > 4.0 && DS[ii].b.a < 0.085)) { var c: VO; c.pos = vec4f(2.0, 2.0, 2.0, 1.0); return c; }   // [speed 2026-12-18] too faint ever to count as the front (fsP's test), or a faint streak (a thinned one was fainter still): no pixels at all
  var o = vsMain(vi, ii);
  let z = o.pos.z; o.pos.z = min(z + (1.0 - z) * (1.0 - z) * SMP.w, 0.99999);
  o.geo.w = f32(ii % 1024u) / 1024.0;
  return o;
}
@vertex fn vsP(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO { return vsSkin(vi, ii); }
fn skinCut(in: VO) {
  var q = in.q; let R = in.geo.x; var edge = in.geo.y; if (edge > 1.5) { edge = 0.35; }
  if (in.geo.z > 0.05) { q.x -= clamp(q.x, -in.geo.z, in.geo.z); }
  let a = disc(q, R, edge) * in.col.a;
  let n = fract(52.9829189 * fract(dot(in.pos.xy, vec2f(0.06711056, 0.00583715))) + in.geo.w);   // the more see-through, the less often it counts as the front
  if (a <= 0.02 || a < n * 0.9 + 0.05) { discard; }
}
@fragment fn fsP(in: VO) -> @location(0) vec4f { skinCut(in); return vec4f(0.0); }
@fragment fn fsP0(in: VO) { skinCut(in); }
/* [skin holes 2026-12-19] the skin picture is half size: a grain under 1.5 px across covered no pixel of it, so where grains are fine the
   skin had holes everywhere, every grain there counted as the front and was drawn over the rest in no order (dark grains from deep inside
   lay on top: black pockets). In the skin pass alone, each is drawn at least 1.5 px round, so the skin is whole. */
@vertex fn vsP0(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o = vsSkin(vi, ii); let R = o.geo.x;
  if (R > 0.0 && R < 1.5) { let c = DS[ii].a.xy; o.pos = vec4f(c + (o.pos.xy - c) * (1.5 / R), o.pos.z, o.pos.w); }
  return o;
}
/* [speed 2026-12-19] the front skin is drawn first, on its own, into a depth picture; each particle then looks up at its own middle
   whether it lies in the skin or behind it, and is only drawn in that pass. (Before, both passes drew every particle and the depth
   test threw half of each away pixel by pixel: on the Mac a particle that is drawn at all costs the same however few pixels land.) */
@group(2) @binding(0) var SKIN: texture_depth_2d;
fn inSkin(ii: u32) -> i32 {
  let d = DS[ii]; let sz = vec2f(textureDimensions(SKIN));
  let c = clamp(vec2i(vec2f(d.a.x * 0.5 + 0.5, 0.5 - d.a.y * 0.5) * sz), vec2i(0), vec2i(sz) - vec2i(1));
  let z = select(0.0, clamp(DZ[ii], 0.0, 1.0), ii < arrayLength(&DZ)); var n = 0;   // asked of the nine spots round its middle, the most of them deciding: the skin has pin holes
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { if (z <= textureLoad(SKIN, clamp(c + vec2i(x, y), vec2i(0), vec2i(sz) - vec2i(1)), 0)) { n++; } } }   // (where see-through particles did not count), and one spot alone let dark grains from behind through
  return n;
}
// all nine agree: drawn whole in one pass; otherwise in both, split pixel by pixel (geo.w pushed down by a million marks it; a link piece's split is negative, so a sign could not)
@vertex fn vsB(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO { let n = inSkin(ii); if (n == 9) { var c: VO; c.pos = vec4f(2.0, 2.0, 2.0, 1.0); return c; } var o = vsMain(vi, ii); if (n > 0) { o.geo.w -= 1e6; } return o; }
@vertex fn vsF(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO { let n = inSkin(ii); if (n == 0) { var c: VO; c.pos = vec4f(2.0, 2.0, 2.0, 1.0); return c; } var o = vsMain(vi, ii); if (n < 9) { o.geo.w -= 1e6; } return o; }
@fragment fn fsT(in: VO) -> @location(0) vec4f {
  let R = in.geo.x; var edge = in.geo.y; if (edge > 1.5) { edge = 0.35; }
  let a = disc(in.q, R, edge) * in.col.a;
  // its threshold steps evenly through the samples (each particle from its own start), so a half see-through particle is in exactly
  // half of them; a little per-pixel noise inside each step keeps soft edges from banding
  let ign = fract(52.9829189 * fract(dot(in.pos.xy + vec2f(SMP.z * 3.1, SMP.z * 1.7), vec2f(0.06711056, 0.00583715))));
  let n = fract(in.geo.z + (SMP.x + ign) / max(SMP.y, 1.0));
  if (a <= 0.002 || a < n) { discard; }
  return vec4f(in.col.rgb, 1.0);
}
fn fsDraw(in: VO) -> vec4f {
  var q = in.q;
  let R = in.geo.x; let edge = in.geo.y; let streak = in.geo.z; let split = in.geo.w;
  if (edge > 4.5) {                                                      // a sprite shape: 5 ring, 6 cross, 7 diamond, 8 square, 9 star
    let u = q / R; let r = length(u); let aa = 1.5 / R; var dd = 0.0;
    if (edge > 10.5) {                                                   // 11: a thin outline ring (markers)
      let a1 = 1.0 - smoothstep(0.0, 1.5 / R, abs(r - 0.96) - 0.8 / R);
      if (a1 <= 0.002) { discard; }
      return vec4f(in.col.rgb * in.col.a * a1, in.col.a * a1);
    }
    if (edge > 9.5) {                                                    // 10: the aperture, an out-of-focus highlight shaped by the lens blades, its rim a little brighter
      var rb = 1.0; let nb = U.bokeh.x;
      if (nb > 2.5) { let sec = 6.2831853 / nb; let an = atan2(u.y, u.x) + U.bokeh.z; let am = an - sec * floor(an / sec); rb = cos(3.14159265 / nb) / cos(am - sec * 0.5); }
      let a0 = 1.0 - smoothstep(rb * 0.97 - aa, rb * 0.97 + aa, r);
      if (a0 <= 0.002) { discard; }
      let rim = 0.72 + U.bokeh.y * smoothstep(0.55, 0.97, r / rb);
      return vec4f(in.col.rgb * in.col.a * a0 * rim, in.col.a * a0);
    }
    if (edge < 5.5) { dd = abs(r - 0.78) - 0.16; }
    else if (edge < 6.5) { let a = abs(u); dd = max(min(a.x, a.y) - 0.2, max(a.x, a.y) - 0.95); }
    else if (edge < 7.5) { dd = (abs(u.x) + abs(u.y) - 0.95) * 0.7071; }
    else if (edge < 8.5) { dd = max(abs(u.x), abs(u.y)) - 0.78; }
    else { let an = atan2(u.y, u.x); let k = 0.5 + 0.5 * cos(an * 5.0 - 1.5708 * 5.0 + 3.14159); dd = r - mix(0.42, 0.98, pow(k, 3.0)); }
    let a = 1.0 - smoothstep(-aa, aa, dd);
    if (a <= 0.002) { discard; }
    return vec4f(in.col.rgb * in.col.a * a, in.col.a * a);
  }
  if (edge > 3.5) {                                                      // a hub node: a small core with a ring round it (split = the core's share of the radius)
    let r = length(q) / R;
    if (r > 1.0) { discard; }
    let a = max(1.0 - smoothstep(split * 0.7, split, r), (1.0 - smoothstep(0.0, 0.07, abs(r - 0.86))) * 0.8);
    if (a <= 0.002) { discard; }
    return vec4f(in.col.rgb * in.col.a * a, in.col.a * a);
  }
  if (edge > 1.5) {                                                      // Slipstream's sprites: a very soft dot (2), or an out-of-focus disc with a faintly brighter rim (3)
    let r = length(q) / R;
    if (r > 1.0) { discard; }
    var pa = (1.0 - r * r) * (1.0 - r * r);
    if (edge > 2.5) { pa = smoothstep(1.0, 0.88, r) * (0.7 + 0.5 * smoothstep(0.55, 0.95, r)); }
    return vec4f(in.col.rgb * in.col.a * pa, in.col.a * pa);
  }
  if (split < 0.0) {                                                     // a piece of a link: a row of dots (or a plain line), cut square so pieces join without a seam
    if (abs(q.x) > streak) { discard; }
    let period = -split;
    var dx = 0.0;
    if (period >= 1.0) { dx = (fract(q.x / period + edge) - 0.5) * period; }
    let a = disc(vec2f(dx, q.y), R, 0.85) * in.col.a;
    if (a <= 0.002) { discard; }
    return vec4f(in.col.rgb * a, a);
  }
  var cov: vec3f;
  if (split > 0.05) {                                                    // a smooth smear from red through green to blue
    // each tap is its own capsule (streak plus half the gap to the next tap), so the taps join up into one even smear;
    // the split is applied before the streak, so a streak's body is white and only its ends take colour
    cov = vec3f(0.0); var wsum = vec3f(0.0);
    let gap = split * 2.0 / 8.0; let hl = streak + gap * 0.5;
    for (var i = 0; i < 9; i++) {
      let t = f32(i) / 8.0;
      var qq = q + vec2f(split * (2.0 * t - 1.0), 0.0);
      qq.x -= clamp(qq.x, -hl, hl);
      let w = max(vec3f(0.0), 1.0 - abs(t - vec3f(0.0, 0.5, 1.0)) * 2.0);
      cov += disc(qq, R, edge) * w; wsum += w;
    }
    cov /= wsum;
  } else {
    if (streak > 0.05) { q.x -= clamp(q.x, -streak, streak); }         // stretched into a capsule along its motion
    cov = vec3f(disc(q, R, edge));
  }
  let a = (cov.r + cov.g + cov.b) / 3.0 * in.col.a;
  if (a <= 0.002) { discard; }
  return vec4f(in.col.rgb * cov * in.col.a, a);                          // premultiplied
}
@fragment fn fs(in: VO) -> @location(0) vec4f { return fsDraw(in); }
/* [skin edge 2026-12-19] a grain the skin's nine spots do not all agree on is drawn in both passes, and each of its pixels lands in only
   one, by the skin at that pixel (as the old three passes did, pixel by pixel): a whole grain put on top by its middle alone left pockets */
fn skinPix(in: VO) -> bool { let sz = vec2i(textureDimensions(SKIN)); return in.pos.z <= textureLoad(SKIN, clamp(vec2i(in.pos.xy / 2.0), vec2i(0), sz - vec2i(1)), 0); }
@fragment fn fsB(in: VO) -> @location(0) vec4f { var v = in; if (v.geo.w < -5e5) { if (skinPix(v)) { discard; } v.geo.w += 1e6; } return fsDraw(v); }
@fragment fn fsF(in: VO) -> @location(0) vec4f { var v = in; if (v.geo.w < -5e5) { if (!skinPix(v)) { discard; } v.geo.w += 1e6; } return fsDraw(v); }
`;
/* Opacity map: cumulative density in 4 slices along the light (volumetric self-shadow) */
/* the network's node set, gathered from every emitter: each one's marks (every stride-th particle) copied into one run,
   moved into the scene's space, so the link kernels can join particles of different emitters */
const WGSL_GATHER = `
struct GRec { a: vec4f, b: vec4f, c: vec4f, d: vec4f }
struct PRec { a: vec4f, b: vec4f }
struct DRec { a: vec4f, b: vec4f, c: vec4f }
struct GQ { s: vec4f, o: vec4f, m: vec4f }                       // s: where its run starts, how many, the stride, which emitter; o: where it sits, the scatter step; m: the total
@group(0) @binding(0) var<uniform> Q: GQ;
@group(0) @binding(1) var<storage, read> SG: array<GRec>;
@group(0) @binding(2) var<storage, read> SP: array<PRec>;
@group(0) @binding(3) var<storage, read> SD: array<DRec>;
@group(0) @binding(4) var<storage, read> SS: array<f32>;
@group(0) @binding(5) var<storage, read_write> NG: array<GRec>;
@group(0) @binding(6) var<storage, read_write> NP: array<PRec>;
@group(0) @binding(7) var<storage, read_write> ND: array<DRec>;
@group(0) @binding(8) var<storage, read_write> NS: array<f32>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let j = gid.x; if (f32(j) >= Q.s.y) { return; }
  let src = u32(f32(j) * Q.s.z); let t = u32(Q.s.x) + j; let N = max(u32(Q.m.x), 1u); let P = u32(Q.o.w);
  // scattered through the set (t * P mod N, P a prime that does not divide N), so every emitter's nodes are spread all through it, as one population's are
  let dst = ((((t * (P >> 9u)) % N) * 512u) % N + (t * (P & 511u)) % N) % N;
  var g = SG[src]; g.a = vec4f(g.a.xyz + Q.o.xyz, g.a.w); g.d.y = Q.s.w;   // (d.y, unused by the links, says which emitter)
  NG[dst] = g; NP[dst] = SP[src]; ND[dst] = SD[src]; NS[dst] = SS[src];
}
`;

const WGSL_SHADOW = `
${UNI.wgsl}
struct PRec { a: vec4f, b: vec4f }
struct GRec { a: vec4f, b: vec4f, c: vec4f, d: vec4f }
@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var<storage, read> GS: array<GRec>;
@group(0) @binding(2) var<storage, read> PS: array<PRec>;
@group(0) @binding(3) var<uniform> T: Uni;                                 // the emitter whose map this is
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) k: vec2f }
struct FO { @location(0) a: vec4f, @location(1) b: vec4f }
fn pcgS(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let ha = pcgS(ii + 0x68bc21ebu); let hb = pcgS(ha + 1u); let hc = pcgS(hb + 2u); let hd = pcgS(hc + 3u);
  let outerS = U.nNode.y > 0.0 && f32(hd >> 8u) / 16777216.0 < U.nNode.y && floor(GS[ii].d.z + 0.01) != 2.0;   // the outer layer casts no shadow on the shape
  let corner = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0;
  let wp = (U.model * vec4f(GS[ii].a.xyz, 1.0)).xyz;
  let life = clamp(PS[ii].b.w, 0.0, 1.0);
  var o: VO;
  let wc = wp - T.shC.xyz;
  o.pos = vec4f(dot(wc, T.sLightX.xyz) + corner.x * U.shQ.x * length(T.sLightX.xyz), dot(wc, T.sLightY.xyz) + corner.y * U.shQ.x * length(T.sLightY.xyz), 0.5, 1.0);
  o.uv = corner;
  o.k = vec2f(-dot(wc, U.lightDir.xyz), select(smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.97, 1.0, life)), 1.0, GS[ii].d.z > 0.75) * select(1.0, 0.0, outerS));
  return o;
}
@fragment fn fs(in: VO) -> FO {
  let d2 = dot(in.uv, in.uv);
  if (d2 > 1.0) { discard; }
  let R = T.sLook2.y; let N = T.shQ.y; let w = 1.6 * R / N;     // the target's depth layers
  let a = U.sLook2.z * in.k.y * (1.0 - d2);
  let k1 = vec4f(1.0, 2.0, 3.0, 4.0); let k2 = vec4f(5.0, 6.0, 7.0, 8.0);
  return FO(a * clamp((-R + k1 * w - in.k.x) / w + 0.5, vec4f(0.0), vec4f(1.0)), a * clamp((-R + k2 * w - in.k.x) / w + 0.5, vec4f(0.0), vec4f(1.0)) * step(4.5, N));
}
`;

/* ------------------------------------------------------------------ post shaders ---------- */
const WGSL_POST_HEAD = `
struct PU { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f }
@group(0) @binding(0) var<uniform> Q: PU;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var t0: texture_2d<f32>;
@group(0) @binding(3) var t1: texture_2d<f32>;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) vi: u32) -> VO {
  let p = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u));
  return VO(vec4f(p * 2.0 - 1.0, 0.0, 1.0), p);            // uv with y up, as every formula below expects
}
fn S0(p: vec2f) -> vec3f { return textureSampleLevel(t0, smp, vec2f(p.x, 1.0 - p.y), 0.0).rgb; }
fn S1(p: vec2f) -> vec3f { return textureSampleLevel(t1, smp, vec2f(p.x, 1.0 - p.y), 0.0).rgb; }
fn safe3(c: vec3f) -> vec3f { return clamp(c, vec3f(0.0), vec3f(64.0)); }
fn shoulderK(x: vec3f, k: f32) -> vec3f {                  // leave everything below the knee alone, roll off above
  let over = max(x - k, vec3f(0.0));
  return min(x, vec3f(k)) + (1.0 - k) * (1.0 - exp(-over / (1.0 - k)));
}
fn hueShift(c: vec3f, a: f32) -> vec3f {
  let y = dot(c, vec3f(0.299, 0.587, 0.114));
  let i = dot(c, vec3f(0.596, -0.274, -0.322));
  let q = dot(c, vec3f(0.211, -0.523, 0.312));
  let ca = cos(a); let sa = sin(a);
  let i2 = ca * i - sa * q; let q2 = sa * i + ca * q;
  return max(vec3f(y + 0.956 * i2 + 0.621 * q2, y - 0.272 * i2 - 0.647 * q2, y - 1.106 * i2 + 1.703 * q2), vec3f(0.0));
}
fn hash12(p: vec2f) -> f32 {
  var p3 = fract(vec3f(p.x, p.y, p.x) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`;
const WGSL_SMOKE_UP = WGSL_POST_HEAD + `
fn S4(p: vec2f) -> vec4f { return textureSampleLevel(t0, smp, vec2f(p.x, 1.0 - p.y), 0.0); }
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let t = Q.a.zw * Q.a.x;                              // (a touch of softness to hide the steps' grain; less the finer it is drawn)
  return S4(in.uv) * 0.4 + (S4(in.uv + t * vec2f(1.0, 1.0)) + S4(in.uv + t * vec2f(-1.0, 1.0)) + S4(in.uv + t * vec2f(1.0, -1.0)) + S4(in.uv + t * vec2f(-1.0, -1.0))) * 0.15;
}`;
/* Feedback: the last frame, moved and faded, laid back under this one.
   Q.a: amount, zoom, turn, mode (0 lighten, 1 add, 2 screen, 3 echo)   Q.b: hue drift, shift x, shift y, colour spread
   Q.c: aspect, -, -, -                                                   Q.d: background rgb                         */
const WGSL_FEEDBACK = WGSL_POST_HEAD + `
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let cur = safe3(S0(in.uv));
  let asp = vec2f(Q.c.x, 1.0);
  var q = (in.uv - 0.5) * asp;
  let cs = cos(Q.a.z); let sn = sin(Q.a.z);
  if (Q.a.w > 2.5) {
    // echo: fades toward the background; whichever of the two stands out more wins the pixel whole
    q = vec2f(cs * q.x + sn * q.y, -sn * q.x + cs * q.y) * (1.0 - Q.a.y);
    var prev: vec3f;
    if (Q.b.w > 0.0001) { prev = vec3f(S1(q * (1.0 - Q.b.w) / asp + 0.5).r, S1(q / asp + 0.5).g, S1(q * (1.0 + Q.b.w) / asp + 0.5).b); }
    else { prev = S1(q / asp + 0.5); }
    prev = min(prev, vec3f(4.0));
    let ed = abs(in.uv - 0.5) * 2.0;
    let trail = mix(Q.d.rgb, prev, Q.a.x * (1.0 - 0.5 * smoothstep(0.45, 1.0, length(ed * ed))));
    let lc = dot(abs(cur - Q.d.rgb), vec3f(0.3333)); let lt = dot(abs(trail - Q.d.rgb), vec3f(0.3333));
    return vec4f(mix(trail, cur, smoothstep(-0.02, 0.02, lc - lt)), 1.0);
  }
  q = vec2f(cs * q.x - sn * q.y, sn * q.x + cs * q.y) / Q.a.y;
  let puv = q / asp + 0.5 - Q.b.yz;
  var pr = vec3f(0.0);
  if (puv.x > 0.0 && puv.x < 1.0 && puv.y > 0.0 && puv.y < 1.0) { pr = min(safe3(S1(puv)), vec3f(16.0)); }
  if (abs(Q.b.x) > 1e-4) { pr = hueShift(pr, Q.b.x); }
  pr *= Q.a.x;
  var c = cur;
  if (Q.a.w < 0.5) { c = max(c, pr); }
  else if (Q.a.w < 1.5) { c = max(c, shoulderK(min(c, vec3f(1.0)) + min(pr, vec3f(2.0)), 0.8)); }
  else { c = max(c, 1.0 - (1.0 - min(c, vec3f(1.0))) * (1.0 - min(pr, vec3f(1.0)))); }
  return vec4f(c, 1.0);
}`;
/* Light shafts: the picture smeared away from each light, at half size, then added back.
   Q.a: taps reach, aspect, count, threshold     Q.b .. Q.g: a light's place on screen (uv), its strength, 1 = far away */
const WGSL_SHAFTS = WGSL_POST_HEAD + `
@fragment fn fs(in: VO) -> @location(0) vec4f {
  var srcs = array<vec4f, 6>(Q.b, Q.c, Q.d, Q.e, Q.f, Q.g);
  var acc = vec3f(0.0); let j = hash12(in.pos.xy); let n = i32(Q.a.z);
  for (var s = 0; s < n; s++) {
    let L = srcs[s]; var d = L.xy - in.uv;
    var dist = length(d * vec2f(Q.a.y, 1.0));
    if (L.w > 0.5) { d = d / max(dist, 1e-4) * 0.7; dist = 0.0; }        // a light far away: parallel beams, the same everywhere
    var a = vec3f(0.0);
    for (var k = 0; k < 14; k++) {
      let t = (f32(k) + j) / 14.0;
      a += max(min(safe3(S0(in.uv + d * t * Q.a.x)), vec3f(8.0)) - Q.a.w, vec3f(0.0)) * (1.0 - t);
    }
    acc += a * (L.z / 7.0) / (1.0 + dist * dist * 5.0);
  }
  return vec4f(acc, 1.0);
}`;
/* Bloom: threshold, a chain of halvings, then back up adding each level. Q.a: threshold, clamp, texel x, texel y; Q.b.x spread */
const WGSL_BRIGHT = WGSL_POST_HEAD + `
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let c = min(safe3(S0(in.uv)), vec3f(Q.a.y));
  let l = max(c.r, max(c.g, c.b));
  return vec4f(c * smoothstep(Q.a.x, Q.a.x + 0.35, l), 1.0);
}`;
const WGSL_DOWN = WGSL_POST_HEAD + `
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let t = Q.a.zw;
  let c = S0(in.uv + t * vec2f(-1.0, -1.0)) + S0(in.uv + t * vec2f(1.0, -1.0)) + S0(in.uv + t * vec2f(-1.0, 1.0)) + S0(in.uv + t * vec2f(1.0, 1.0));
  return vec4f(c * 0.25, 1.0);
}`;
/* the lit air, drawn at half size, laid back over the frame: a soft tent filter hides its coarser pixels */
const WGSL_AIRUP = WGSL_POST_HEAD + `
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let t = Q.a.zw * 0.75;
  let u = S0(in.uv) * 0.4 + (S0(in.uv + t * vec2f(1.0, 1.0)) + S0(in.uv + t * vec2f(-1.0, 1.0)) + S0(in.uv + t * vec2f(1.0, -1.0)) + S0(in.uv + t * vec2f(-1.0, -1.0))) * 0.15;
  return vec4f(u, 0.0);
}`;
const WGSL_UP = WGSL_POST_HEAD + `
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let t = Q.a.zw;
  var u = S1(in.uv) * 4.0;
  u += (S1(in.uv + t * vec2f(-1.0, 0.0)) + S1(in.uv + t * vec2f(1.0, 0.0)) + S1(in.uv + t * vec2f(0.0, -1.0)) + S1(in.uv + t * vec2f(0.0, 1.0))) * 2.0;
  u += S1(in.uv + t * vec2f(-1.0, -1.0)) + S1(in.uv + t * vec2f(1.0, -1.0)) + S1(in.uv + t * vec2f(-1.0, 1.0)) + S1(in.uv + t * vec2f(1.0, 1.0));
  return vec4f(S0(in.uv) + u / 16.0 * Q.b.x, 1.0);
}`;
/* Final: lens, bloom, stripes, film, exposure.
   Q.a: bloom, aspect, lens aberration, highlight fringe     Q.b: split dir xy, radial split, exposure
   Q.c: grain, vignette, film clock, shoulder knee           Q.d: stripes, period px, moire, bend
   Q.e: stripe drift, stripe patches, stripe clock, pixel ratio   Q.f: background rgb, signal breakup
   Q.g: kick brightness, contrast, colour, breakup seed                                                        */
const WGSL_FINAL = WGSL_POST_HEAD + `
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let vUv = in.uv;
  var uv0 = vUv;
  if (Q.f.w > 0.001) {                                       // signal breakup: lines of the picture torn sideways
    let row = floor(vUv.y * 90.0);
    if (hash12(vec2f(row, Q.g.w)) < 0.3 * Q.f.w) { uv0.x += (hash12(vec2f(row + 1.7, Q.g.w)) - 0.5) * 0.12 * Q.f.w; }
  }
  let rd = vUv - 0.5;
  let rda = rd * vec2f(Q.a.y, 1.0);
  let r2 = dot(rda, rda);
  // Colour spread, as a lens makes it: nothing at the centre, growing toward the corners, a continuous spectrum
  let off = Q.b.xy + rd * (Q.b.z + Q.a.z * r2);
  var c: vec3f;
  if (dot(off, off) > 1e-9) {
    c = vec3f(0.0); var ws = vec3f(0.0);
    let dth = hash12(in.pos.xy);
    for (var i = 0; i < 7; i++) {
      let t = (f32(i) + dth) / 7.0;
      let w = max(vec3f(0.0), 1.0 - abs(t - vec3f(0.0, 0.5, 1.0)) * 2.0);
      c += safe3(S0(uv0 + off * (1.0 - 2.0 * t))) * w; ws += w;
    }
    c = c / max(ws, vec3f(1e-3));
  } else { c = safe3(S0(uv0)); }
  c += S1(vUv) * Q.a.x;
  if (Q.a.w > 0.001) {                                       // bright highlights bleed a purple edge outward, a faint green one inward
    let e = Q.a.w * smoothstep(0.02, 0.5, r2);
    c += S1(vUv - rd * 0.03) * vec3f(0.5, 0.08, 0.85) * e * Q.a.x + S1(vUv + rd * 0.02) * vec3f(0.04, 0.4, 0.2) * e * Q.a.x;
  }
  if (Q.d.x > 0.001) {                                       // stripes: a fine grating, bent by bright areas, beating against a second
    let fc = in.pos.xy / Q.e.w;
    let lum = dot(c, vec3f(0.3333));
    let ph = fc.x * 6.2832 / Q.d.y + lum * Q.d.w * 10.0 + Q.e.z * Q.e.x * 3.0;
    let s1 = 0.5 + 0.5 * cos(ph);
    let ph2 = (fc.x * (1.0 + 0.045 * Q.d.z) + fc.y * 0.02 * Q.d.z) * 6.2832 / Q.d.y + lum * Q.d.w * 7.0 - Q.e.z * Q.e.x * 1.7;
    let s2 = 0.5 + 0.5 * cos(ph2);
    let st = mix(s1, s1 * s2 * 2.0, Q.d.z);
    let pm = 0.5 + 0.5 * sin(vUv.x * 5.0 + Q.e.z * 0.17 + 2.0 * sin(vUv.y * 4.0 - Q.e.z * 0.11)) * sin(vUv.y * 3.3 + Q.e.z * 0.13 + 1.5 * cos(vUv.x * 2.7));
    let mask = mix(1.0, smoothstep(0.35, 0.7, pm), Q.e.y);
    c *= mix(1.0, st * 1.75, Q.d.x * mask);
  }
  if (Q.c.x > 0.001) {
    let n = hash12(in.pos.xy + fract(Q.c.z * 7.3) * 311.0) + hash12(in.pos.xy * 0.5 + fract(Q.c.z * 3.1) * 173.0) - 1.0;
    c *= 1.0 + Q.c.x * n * 0.9;
  }
  if (Q.c.y > 0.001) { c = mix(Q.f.rgb * 0.5, c, clamp(1.0 - Q.c.y * smoothstep(0.15, 0.75, r2), 0.0, 1.0)); }
  if (Q.g.x + Q.g.y + Q.g.z > 0.001) {                       // kick: brightness, contrast and colour spike and fall back
    c *= 1.0 + Q.g.x;
    c = max((c - 0.18) * (1.0 + Q.g.y) + 0.18, vec3f(0.0));
    let kl = dot(c, vec3f(0.2126, 0.7152, 0.0722));
    c = max(mix(vec3f(kl), c, 1.0 + Q.g.z), vec3f(0.0));
  }
  c *= Q.b.w;
  return vec4f(shoulderK(c, Q.c.w), 1.0);
}`;

/* ------------------------------------------------------------------ film response -----------
   Slipstream's lens and film, as it was: a glow of everything (no threshold), anamorphic streaks, halation,
   a colour split driven by a lens part and by whatever is moving, then an exposure curve, a vignette, gamma,
   the ground colour screened in, and grain. Colours arrive in linear light.
   FU.a: exposure, bloom, vignette, grain   b: clock, aspect, halation, halation threshold   c: ground rgb, lens distortion
   d: halation rgb   e: streak rgb, amount   f: split dir xy, radial, motion gain   g: camera motion x, y, zoom
   h: pointer void uv, radius   i: pointer velocity uv   j..o: rings (centre uv, radius, width)   p, q: ring strengths */
const WGSL_FILM_HEAD = `
struct FU { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f, i: vec4f, fx: array<vec4f, 6>, p: vec4f, q: vec4f, r: vec4f, s: vec4f,
  da: vec4f, db: vec4f, dc: vec4f, dd: vec4f, de: vec4f, df: vec4f, dg: vec4f, mo: vec4f, mt: vec4f }   // (da..dg: the digital finish; mo.x 1 for film; mo.yzw refraction amount, size, dispersion; mt.x 1 for the filmic curve)
@group(0) @binding(0) var<uniform> Q: FU;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var t0: texture_2d<f32>;
@group(0) @binding(3) var t1: texture_2d<f32>;
@group(0) @binding(4) var t2: texture_2d<f32>;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) vi: u32) -> VO {
  let p = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u));
  return VO(vec4f(p * 2.0 - 1.0, 0.0, 1.0), p);
}
fn T0(p: vec2f) -> vec3f { return textureSampleLevel(t0, smp, vec2f(p.x, 1.0 - p.y), 0.0).rgb; }
fn T1(p: vec2f) -> vec3f { return textureSampleLevel(t1, smp, vec2f(p.x, 1.0 - p.y), 0.0).rgb; }
fn T2(p: vec2f) -> vec3f { return textureSampleLevel(t2, smp, vec2f(p.x, 1.0 - p.y), 0.0).rgb; }
`;
/* four taps a little apart, times a gain: used going down the chain and, added, coming back up. Q.a: texel xy, gain */
const WGSL_FILM_DOWN = WGSL_FILM_HEAD + `
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let t = Q.a.xy;
  let c = T0(in.uv + t * vec2f(-1.0, -1.0)) + T0(in.uv + t * vec2f(1.0, -1.0)) + T0(in.uv + t * vec2f(-1.0, 1.0)) + T0(in.uv + t * vec2f(1.0, 1.0));
  return vec4f(min(c * 0.25, vec3f(1000.0)) * Q.a.z, 1.0);
}`;
/* anamorphic streaks: keep only the brightest light, then smear it along one axis. Q.a: step xy, threshold */
const WGSL_FILM_STREAK = WGSL_FILM_HEAD + `
fn tap(uv: vec2f) -> vec3f { let c = T0(uv); let l = max(c.r, max(c.g, c.b)); return c * max(l - Q.a.z, 0.0) / max(l, 1e-5); }
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let d = Q.a.xy;
  var c = tap(in.uv) * 0.16;
  c += (tap(in.uv + d) + tap(in.uv - d)) * 0.15;
  c += (tap(in.uv + d * 2.0) + tap(in.uv - d * 2.0)) * 0.12;
  c += (tap(in.uv + d * 3.0) + tap(in.uv - d * 3.0)) * 0.09;
  c += (tap(in.uv + d * 4.0) + tap(in.uv - d * 4.0)) * 0.06;
  return vec4f(c, 1.0);
}`;
/* ONE FINISH for both responses: the lens (weave, distortion, signal breakup), one colour split (lens, motion, rings,
   pointer, aberration), the glow, a highlight fringe, halation, anamorphic streaks, a light leak, stripes, a kick,
   then either the film curve (linear light, vignette, gamma, ground screened in, grain) or the digital shoulder. */
const WGSL_FILM_FINAL = WGSL_FILM_HEAD + `
fn hash3(p: vec3f) -> f32 { var p3 = fract(p * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
fn hash2(p: vec2f) -> f32 { return hash3(vec3f(p, 17.3)); }
fn shoulderK(x: vec3f, k: f32) -> vec3f { let over = max(x - k, vec3f(0.0)); return min(x, vec3f(k)) + (1.0 - k) * (1.0 - exp(-over / (1.0 - k))); }
fn gainB() -> f32 { return select(Q.da.x, Q.a.y, Q.mo.x > 0.5); }
fn scene(uv: vec2f) -> vec3f { return min(max(T0(uv), vec3f(0.0)), vec3f(64.0)) + T1(uv) * gainB(); }      // t0 the picture, t1 its glow, t2 the streaks
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let film = Q.mo.x > 0.5;
  let asp = vec2f(Q.b.y, 1.0); let scr = in.uv - 0.5;
  var ctr = scr * 0.994; let wr = Q.s.w;                     // gate weave: the whole frame floats a pixel or two
  ctr = vec2f(ctr.x - ctr.y * wr / Q.b.y, ctr.y + ctr.x * wr * Q.b.y) + Q.i.zw;
  { let an = asp / length(asp); let r2 = dot(ctr * an, ctr * an) * 4.0; let k = Q.c.w;      // a gentle lens distortion pinned at the corners
    if (k >= 0.0) { ctr *= 1.0 + k * (r2 - 1.0); } else { ctr *= 1.0 + k * r2; } }
  var uv = ctr + 0.5;
  // refraction: a glass lens in the middle of the frame. It magnifies (or, negative, shrinks) what lies under it and
  // splits the colours most strongly part-way out, the way the strongest aberration does at the frame's edge
  var refr = vec2f(0.0);
  if (abs(Q.mo.y) > 0.0005) {
    let rq = (uv - 0.5) * vec2f(Q.b.y, 1.0); let rr = length(rq) / max(Q.mo.z, 0.02); let g = exp(-rr * rr);
    let dirq = rq / max(length(rq), 1e-5) / vec2f(Q.b.y, 1.0);
    uv -= (uv - 0.5) * Q.mo.y * g * 0.8;
    uv += dirq * Q.mo.y * 0.03 * sin(rr * 9.0) * g;           // a little ripple in the glass
    refr = dirq * Q.mo.y * Q.mo.w * 0.07 * rr * g;
  }
  if (Q.df.w > 0.001) {                                       // signal breakup: lines of the picture torn sideways
    let row = floor(in.uv.y * 90.0);
    if (hash2(vec2f(row, Q.dg.w)) < 0.3 * Q.df.w) { uv.x += (hash2(vec2f(row + 1.7, Q.dg.w)) - 0.5) * 0.12 * Q.df.w; }
  }
  // one offset field drives the split: a lens / directional part, whatever is moving right now, and the lens's own aberration
  var off = Q.f.xy + ctr * 2.0 * (Q.f.z + Q.g.z) + Q.g.xy + refr;
  var sts = array<f32, 6>(Q.p.x, Q.p.y, Q.p.z, Q.p.w, Q.q.x, Q.q.y);
  for (var e = 0; e < 6; e++) {
    let st = sts[e];
    if (st > 0.0) {
      let dl = (uv - Q.fx[e].xy) * asp; let r = length(dl); let g = (r - Q.fx[e].z) / Q.fx[e].w;
      off += dl / max(r, 1e-4) / asp * exp(-g * g) * st * Q.f.w;
    }
  }
  { let dl = (uv - Q.h.xy) * asp; let g = length(dl) / max(Q.h.z * 2.2, 1e-4); off += Q.i.xy * exp(-g * g) * Q.f.w; }
  let rd = in.uv - 0.5; let rda = rd * vec2f(Q.b.y, 1.0); let r2d = dot(rda, rda);
  off += Q.db.xy + rd * (Q.db.z + Q.da.z * r2d);
  var c: vec3f;
  if (dot(off, off) > 1e-9) {
    if (film) {                                               // five taps keep the fringes smooth instead of showing three hard copies
      let a = scene(uv + off); let m = scene(uv); let b = scene(uv - off); let a2 = scene(uv + off * 0.5); let b2 = scene(uv - off * 0.5);
      c = vec3f(a.r * 0.6 + a2.r * 0.4, (a2.g + b2.g) * 0.2 + m.g * 0.6, b.b * 0.6 + b2.b * 0.4);
    } else {                                                  // a continuous spectrum, as a lens spreads it
      c = vec3f(0.0); var ws = vec3f(0.0); let dth = hash2(in.pos.xy);
      for (var i = 0; i < 7; i++) {
        let t = (f32(i) + dth) / 7.0; let w = max(vec3f(0.0), 1.0 - abs(t - vec3f(0.0, 0.5, 1.0)) * 2.0);
        c += scene(uv + off * (1.0 - 2.0 * t)) * w; ws += w;
      }
      c = c / max(ws, vec3f(1e-3));
    }
  } else { c = scene(uv); }
  if (Q.da.w > 0.001) {                                       // bright highlights bleed a purple edge outward, a faint green one inward
    let e = Q.da.w * smoothstep(0.02, 0.5, r2d); let gb = gainB();
    c += T1(in.uv - rd * 0.03) * vec3f(0.5, 0.08, 0.85) * e * gb + T1(in.uv + rd * 0.02) * vec3f(0.04, 0.4, 0.2) * e * gb;
  }
  // halation: only the brightest light bleeds, and it bleeds in the colour of a film base
  let bl = T1(uv); let lum = dot(bl, vec3f(0.3, 0.5, 0.2));
  c += Q.d.rgb * max(lum - Q.b.w * 0.4, 0.0) * Q.b.z * 2.5;
  c += T2(uv) * Q.e.rgb * Q.e.a;                              // anamorphic streaks ride on top of the glow
  if (Q.r.z > 0.0) {                                          // light leak: warm light flooding in from one edge
    let ld = Q.r.xy; let lp = scr * asp / max(Q.b.y, 1.0);
    let t = clamp(dot(lp, ld) + 0.5, 0.0, 1.0); let side = dot(lp, vec2f(-ld.y, ld.x));
    let g = pow(t, 3.4) * (0.6 + 0.4 * sin(side * 5.0 + Q.r.w * 0.35) * sin(side * 2.3 - Q.r.w * 0.21 + 1.7));
    c += mix(Q.s.rgb, mix(Q.s.rgb, vec3f(1.0, 0.8, 0.55), 0.65), smoothstep(0.6, 1.0, t)) * g * Q.r.z * 0.6;
  }
  if (Q.dd.x > 0.001) {                                       // stripes: a fine grating, bent by bright areas, beating against a second
    let fc = in.pos.xy / Q.de.w; let lm = dot(c, vec3f(0.3333));
    let ph = fc.x * 6.2832 / Q.dd.y + lm * Q.dd.w * 10.0 + Q.de.z * Q.de.x * 3.0; let s1 = 0.5 + 0.5 * cos(ph);
    let ph2 = (fc.x * (1.0 + 0.045 * Q.dd.z) + fc.y * 0.02 * Q.dd.z) * 6.2832 / Q.dd.y + lm * Q.dd.w * 7.0 - Q.de.z * Q.de.x * 1.7; let s2 = 0.5 + 0.5 * cos(ph2);
    let st = mix(s1, s1 * s2 * 2.0, Q.dd.z);
    let pm = 0.5 + 0.5 * sin(in.uv.x * 5.0 + Q.de.z * 0.17 + 2.0 * sin(in.uv.y * 4.0 - Q.de.z * 0.11)) * sin(in.uv.y * 3.3 + Q.de.z * 0.13 + 1.5 * cos(in.uv.x * 2.7));
    c *= mix(1.0, st * 1.75, Q.dd.x * mix(1.0, smoothstep(0.35, 0.7, pm), Q.de.y));
  }
  if (Q.dg.x + Q.dg.y + Q.dg.z > 0.001) {                     // kick: brightness, contrast and colour spike and fall back
    c *= 1.0 + Q.dg.x; c = max((c - 0.18) * (1.0 + Q.dg.y) + 0.18, vec3f(0.0));
    let kl = dot(c, vec3f(0.2126, 0.7152, 0.0722)); c = max(mix(vec3f(kl), c, 1.0 + Q.dg.z), vec3f(0.0));
  }
  if (film) {
    c = 1.0 - exp(-max(c, vec3f(0.0)) * Q.a.x);
    let q = scr * vec2f(min(Q.b.y, 1.6), 1.0);
    let v = 1.0 - Q.a.z * smoothstep(0.25, 0.95, length(q));
    c = pow(c * v, vec3f(1.0 / 2.2));
    c = 1.0 - (1.0 - Q.c.rgb * v) * (1.0 - c);
    c += (hash3(vec3f(in.pos.xy, floor(Q.b.x * 60.0) % 97.0)) - 0.5) * Q.a.w;
    return vec4f(c, 1.0);
  }
  if (Q.dc.x > 0.001) {
    let n = hash2(in.pos.xy + fract(Q.dc.z * 7.3) * 311.0) + hash2(in.pos.xy * 0.5 + fract(Q.dc.z * 3.1) * 173.0) - 1.0;
    c *= 1.0 + Q.dc.x * n * 0.9;
  }
  if (Q.dc.y > 0.001) { c = mix(Q.df.rgb * 0.5, c, clamp(1.0 - Q.dc.y * smoothstep(0.15, 0.75, r2d), 0.0, 1.0)); }
  c *= Q.db.w;
  if (Q.mt.x > 0.5) {                                         // filmic: brightness rolls off smoothly, and the brightest colours bleach toward white instead of clipping
    let lum = dot(max(c, vec3f(0.0)), vec3f(0.2126, 0.7152, 0.0722));
    let tl = (lum * (2.51 * lum + 0.03)) / (lum * (2.43 * lum + 0.59) + 0.14);
    var cf = max(c, vec3f(0.0)) * (tl / max(lum, 1e-4));
    let mx = max(cf.r, max(cf.g, cf.b));
    cf = mix(cf / max(mx, 1.0), vec3f(1.0), clamp((mx - 1.0) * 0.35, 0.0, 1.0));
    return vec4f(cf, 1.0);
  }
  return vec4f(shoulderK(c, Q.dc.w), 1.0);
}`;


/* SOLIDS: instanced meshes (cube, plate, shard, crystal, pebble), lit by the same lights as the particles, in the cloud's
   shadow, reflecting a small dark softbox set. A box's edges are rounded per pixel (the normal of a rounded box worked out
   on a plain one), so they catch the light while the silhouette stays crisp. */
const WGSL_SOLID_HEAD = `
${UNI.wgsl}
struct SRec { p: vec4f, v: vec4f, q: vec4f, w: vec4f, d: vec4f }
@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var<storage, read> SOL: array<SRec>;
fn qrot(v: vec3f, q: vec4f) -> vec3f { let t = cross(q.xyz, v) * 2.0; return v + t * q.w + cross(q.xyz, t); }
fn eR(v: vec3f) -> vec3f { return mat3x3f(U.eRot[0].xyz, U.eRot[1].xyz, U.eRot[2].xyz) * v; }               // this emitter's turn
fn eRT(v: vec3f) -> vec3f { return transpose(mat3x3f(U.eRot[0].xyz, U.eRot[1].xyz, U.eRot[2].xyz)) * v; }
fn toScene(p: vec3f) -> vec3f { return eR(p) + U.eOff.xyz; }     // from this emitter's own space to the scene's (where forces, lights and the pointer live)
fn toLocal(q: vec3f) -> vec3f { return eRT(q - U.eOff.xyz); }
fn solGlow(seed: f32, t: f32) -> f32 {                          // a glowing solid flashes now and then, at its own rhythm, like a sparkle that truly gives off light
  if (U.sol4.x < 0.001 || fract(seed * 7.77 + 0.13) > U.sol4.y) { return 0.0; }
  let ph = t * U.sol4.z * (0.6 + 0.8 * fract(seed * 3.31)) + seed * 13.0; let c = floor(ph); let f = fract(ph);
  let on = step(fract(sin(c * 12.9898 + seed * 78.233) * 43758.5453), 0.55);
  return on * smoothstep(0.0, 0.03, f) * exp(-f / max(U.sol4.w, 0.02));
}
fn kindScale(kind: f32) -> vec3f { return select(vec3f(1.0), vec3f(1.35, 0.16, 1.1), kind > 0.5 && kind < 1.5); }   // a plate: a thin slab that flashes like a mirror as it turns
`;
const WGSL_SOLID = WGSL_SOLID_HEAD + `
@group(0) @binding(2) var shadowTex: texture_2d<f32>;
@group(0) @binding(3) var shadowSmp: sampler;
@group(0) @binding(4) var lightGrid: texture_3d<f32>;
@group(0) @binding(5) var shadowTex2: texture_2d<f32>;
@group(0) @binding(6) var solidDepth: texture_depth_2d;
@group(0) @binding(7) var shadowCmp: sampler_comparison;
struct VO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) nw: vec3f, @location(2) lp: vec3f,
  @location(3) @interpolate(flat) info: vec4f, @location(4) @interpolate(flat) q: vec4f, @location(5) sp: vec3f }
@vertex fn vs(@location(0) pos: vec3f, @location(1) nrm: vec3f, @location(2) aux: vec2f, @builtin(instance_index) ii: u32) -> VO {
  var o: VO;
  let s = SOL[ii];
  if (s.d.w < 0.5 || f32(ii) >= U.sol.x) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  let sc = kindScale(aux.x);
  let m3 = mat3x3f(U.model[0].xyz, U.model[1].xyz, U.model[2].xyz);
  let wp = (U.model * vec4f(s.p.xyz + qrot(pos * sc * s.w.w, s.q), 1.0)).xyz;
  o.pos = U.viewProj * vec4f(wp, 1.0);
  o.wp = wp; o.nw = m3 * qrot(normalize(nrm / sc), s.q); o.lp = pos;
  o.info = vec4f(aux.x, aux.y, s.d.z, s.p.w); o.q = s.q; o.sp = toScene(s.p.xyz + qrot(pos * sc * s.w.w, s.q));
  return o;
}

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
fn brdf(N: vec3f, V: vec3f, L: vec3f, rad: vec3f, dif: vec3f, F0: vec3f, rough: f32) -> vec3f {
  let NL = dot(N, L); if (NL <= 0.0) { return vec3f(0.0); }
  let H = normalize(L + V); let NH = max(dot(N, H), 0.0); let NV = max(dot(N, V), 1e-3);
  let a = rough * rough; let a2 = a * a; let dd = NH * NH * (a2 - 1.0) + 1.0; let D = a2 / (3.14159 * dd * dd);
  let k = (rough + 1.0) * (rough + 1.0) / 8.0; let G = NL / (NL * (1.0 - k) + k) * NV / (NV * (1.0 - k) + k);
  let Fr = F0 + (vec3f(1.0) - F0) * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  return (dif / 3.14159 + D * G * Fr / (4.0 * NL * NV)) * rad * NL;
}
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let m3 = mat3x3f(U.model[0].xyz, U.model[1].xyz, U.model[2].xyz);
  var N = normalize(in.nw);
  if (in.info.y > 0.5) {                                         // bevelled
    let a = max(abs(in.lp) - vec3f(0.5 - 0.085), vec3f(0.0));
    let nb = sign(in.lp) * a;
    if (dot(nb, nb) > 1e-10) { N = normalize(m3 * qrot(normalize(nb / kindScale(in.info.x)), in.q)); }
  }
  let V = normalize(U.camPos.xyz - in.wp);
  let seed = in.info.z; let pick = fract(seed * 17.13); let tint = fract(seed * 5.71);
  var mat = U.sol2.x;
  if (mat < 0.5) { mat = select(select(select(4.0, 3.0, pick < 0.95), 2.0, pick < 0.86), 1.0, pick < 0.54); }   // mixed: mostly graphite, then chalk, a little pearl, a few champagne
  else if (mat > 8.5 && mat < 9.5) { mat = select(1.0 + floor(pick * 8.888), 10.0, pick > 0.889); }   // assorted: every material
  let facing = clamp(dot(N, V), 0.0, 1.0);
  let film = cos((facing * 1.45 + tint + vec3f(0.0, 0.33, 0.67)) * 6.28318) * 0.5 + 0.5;
  var albedo = vec3f(0.026, 0.026, 0.03); var metal = 1.0; var rough = mix(0.2, 0.44, tint);
  if (mat > 1.5 && mat < 2.5) { albedo = mix(vec3f(0.82, 0.8, 0.76), vec3f(0.6, 0.61, 0.66), tint); metal = 0.0; rough = 0.64; }
  else if (mat > 2.5 && mat < 3.5) { albedo = mix(vec3f(0.93), film, 0.46); rough = 0.2; }
  else if (mat > 3.5 && mat < 4.5) { albedo = vec3f(1.0, 0.79, 0.55); rough = 0.3; }
  else if (mat > 4.5 && mat < 5.5) { albedo = mix(vec3f(0.9), U.sol6.rgb, 0.35); metal = 0.0; rough = 0.04; }     // glass
  else if (mat > 5.5 && mat < 6.5) { albedo = vec3f(0.96, 0.96, 0.97); rough = 0.035; }                         // chrome
  else if (mat > 6.5 && mat < 7.5) { albedo = U.sol6.rgb * (0.85 + 0.3 * tint); metal = 0.0; rough = 0.55; }   // glazed ceramic (its clear coat below)
  else if (mat > 7.5 && mat < 8.5) { albedo = U.sol6.rgb * (0.7 + 0.3 * tint); metal = 0.0; rough = 0.9; }
  else if (mat > 9.5) { albedo = vec3f(0.008, 0.008, 0.009); metal = 0.0; rough = 0.08; }   // black gloss: lacquer over black, all its life in its reflections                   // velvet (its sheen below)
  let surf = sin(dot(in.lp, vec3f(3.1, 4.7, 2.3)) + seed * 37.0) * sin(dot(in.lp, vec3f(-2.3, 3.1, 4.7)) + seed * 11.0) * 0.5 + 0.5;   // a little surface life
  albedo *= 0.96 + 0.08 * surf;
  rough = clamp(rough * mix(1.6, 0.45, U.sol2.y) + (surf - 0.5) * 0.08, 0.06, 1.0);
  let F0 = mix(vec3f(0.04), albedo, metal); let dif = albedo * (1.0 - metal);
  var L = U.lightDir.xyz; var key = U.keyCol.rgb;
  if (U.keySpot.w > 0.5) { let dl = U.keySpot.xyz - in.wp; let dd = max(length(dl), 1e-3); L = dl / dd;
    key *= smoothstep(U.keySpot2.x, U.keySpot2.y, dot(L, U.lightDir.xyz)) * min(pow(U.keySpot2.w / dd, 2.0 * U.keySpot2.z), 4.0); }
  var lit = 1.0;
  if (U.sLook.y > 0.001) {                                        // in the cloud's shadow, and the other solids' (and its own)
    let wc = in.wp - U.shC.xyz;
    let suv = vec2f(dot(wc, U.sLightX.xyz) * 0.5 + 0.5, 0.5 - dot(wc, U.sLightY.xyz) * 0.5);
    if (all(suv > vec2f(0.0)) && all(suv < vec2f(1.0))) {
      let od = opAt(suv, -dot(wc, U.lightDir.xyz) - 0.15 * U.sLook2.y);
      lit = mix(1.0, exp(-od * U.sLook.z), U.sLook.y);
      if (U.shQ.w > 0.5) {
        let off = N * U.shC.w * 2.0 * U.shZ.y * 1.5;                // (lifted off its own face a texel or so, so it does not shadow itself in stripes)
        let wo = in.wp + off; let wco = wo - U.shC.xyz;
        lit *= mix(1.0, solidVis(wo, vec2f(dot(wco, U.sLightX.xyz) * 0.5 + 0.5, 0.5 - dot(wco, U.sLightY.xyz) * 0.5), in.pos.xy), U.sLook.y);
      }
    }
  }
  var col = brdf(N, V, L, key * lit, dif, F0, rough);
  for (var j = 0; j < i32(U.sFLP.x); j++) {                       // the floating lights
    let Lp = U.sFL[j]; let d = Lp.xyz - in.wp; let dd = dot(d, d); let r2 = U.sFLP.y * U.sFLP.y * 4.0;
    col += brdf(N, V, normalize(d), U.sFLC[j].rgb * abs(Lp.w) * r2 / (r2 + 6.0 * dd), dif, F0, rough);
  }
  if (U.sCore.w > 0.001) { let d = U.sCore.xyz - in.wp; let r2 = U.sCoreC.w * U.sCoreC.w; col += brdf(N, V, normalize(d), U.sCoreC.rgb * U.sCore.w * r2 / (r2 + 4.0 * dot(d, d)), dif, F0, rough); }
  // reflections of a small dark softbox set: the sky, a warm key, a magenta strip and a teal one
  let Rf = reflect(-V, N);
  let fres = F0 + (vec3f(1.0) - F0) * pow(1.0 - facing, 5.0);
  let sh = mix(4.0, 160.0, (1.0 - rough) * (1.0 - rough));
  var env = mix(U.skyBot.rgb, U.skyTop.rgb, Rf.y * 0.5 + 0.5) * 0.35;
  env += U.keyCol.rgb * 0.05 * pow(max(dot(Rf, U.lightDir.xyz), 0.0), sh) * (sh + 2.0) * 0.04;
  env += vec3f(1.0, 0.35, 0.66) * 0.1 * pow(max(dot(Rf, normalize(vec3f(-0.72, 0.52, 0.46))), 0.0), sh * 0.5);
  env += vec3f(0.27, 0.85, 0.81) * 0.1 * pow(max(dot(Rf, normalize(vec3f(0.7, -0.42, 0.58))), 0.0), sh * 0.5);
  var refl = env * fres * U.sol3.w;
  if (mat > 4.5 && mat < 5.5) {                                  // glass: almost all reflection, brightest at the rim, a dark clear middle with coloured edges
    let rim = pow(1.0 - facing, 3.0);
    refl = env * (0.06 + 0.94 * rim) * U.sol3.w * 2.2 + (cos((facing * 2.4 + vec3f(0.0, 0.33, 0.67)) * 6.28318) * 0.5 + 0.5) * rim * 0.35 * U.keyCol.rgb * 0.02;
    col *= 0.25;
  }
  if (mat > 5.5 && mat < 6.5) { refl *= 2.0; }                     // chrome: a pure mirror
  if (mat > 6.5 && mat < 7.5) {                                  // ceramic: a sharp clear coat over the colour
    let cf = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
    col += brdf(N, V, L, key * lit, vec3f(0.0), vec3f(0.04), 0.06) * 1.0;
    refl += env * cf * U.sol3.w * 1.2;
  }
  if (mat > 9.5) {                                               // black gloss: a hard lacquer that mirrors the lights and the softboxes, deepest black face-on
    let cf = 0.045 + 0.955 * pow(1.0 - facing, 5.0);
    col += brdf(N, V, L, key * lit, vec3f(0.0), vec3f(0.05), 0.035) * 1.4;
    for (var j = 0; j < i32(U.sFLP.x); j++) { let Lp = U.sFL[j]; let d = Lp.xyz - in.wp; let r2 = U.sFLP.y * U.sFLP.y * 4.0;
      col += brdf(N, V, normalize(d), U.sFLC[j].rgb * abs(Lp.w) * r2 / (r2 + 6.0 * dot(d, d)), vec3f(0.0), vec3f(0.05), 0.035); }
    let shB = 260.0;
    var envB = mix(U.skyBot.rgb, U.skyTop.rgb, Rf.y * 0.5 + 0.5) * 0.5;
    envB += U.keyCol.rgb * 0.06 * pow(max(dot(Rf, U.lightDir.xyz), 0.0), shB) * (shB + 2.0) * 0.04;
    envB += vec3f(1.0, 0.35, 0.66) * 0.16 * pow(max(dot(Rf, normalize(vec3f(-0.72, 0.52, 0.46))), 0.0), shB * 0.5);
    envB += vec3f(0.27, 0.85, 0.81) * 0.16 * pow(max(dot(Rf, normalize(vec3f(0.7, -0.42, 0.58))), 0.0), shB * 0.5);
    refl = envB * cf * U.sol3.w * 1.8;
  }
  if (mat > 7.5 && mat < 8.5) {                                               // velvet: a soft sheen where the surface turns away from the eye
    let sheen = pow(1.0 - facing, 2.5) * clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);
    col += albedo * key * lit * sheen * 0.5 + albedo * U.keyCol.w * sheen * 1.5;
    refl *= 0.1;
  }
  col += refl + dif * U.keyCol.w * 0.6;
  if (U.lgBox.x > 0.0) {                                         // the light grid: light bounced off the cloud, and the glow of other solids
    let u = in.sp / U.lgBox.x * 0.5 + 0.5;
    if (all(u > vec3f(0.0)) && all(u < vec3f(1.0))) { let lg = textureSampleLevel(lightGrid, shadowSmp, u, 0.0).rgb; col += dif * lg + F0 * lg * 0.3; }
  }
  col += U.vHotCol.rgb * in.info.w * in.info.w * 1.3;              // struck by the shield: an ember glow for a moment
  col += U.sol5.rgb * solGlow(seed, U.time.y) * U.sol4.x * 1.2;  // glowing
  return vec4f(min(col, vec3f(32.0)), 1.0);
}`;
/* a glowing solid pours its light into the light grid, so the dust and solids round it are truly lit by it */
const WGSL_SOLID_LIGHT = WGSL_SOLID_HEAD + `
@group(0) @binding(2) var<storage, read_write> LACC: array<atomic<i32>>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let j = gid.x; if (f32(j) >= U.sol.x) { return; }
  let s = SOL[j]; if (s.d.w < 0.5) { return; }
  let g = solGlow(s.d.z, U.time.y) * U.sol4.x * U.sol5.w; if (g < 0.002) { return; }
  let c = vec3i(floor((toScene(s.p.xyz) / U.lgBox.x * 0.5 + 0.5) * 48.0));
  if (any(c < vec3i(0)) || any(c >= vec3i(48))) { return; }
  let sz = clamp(s.w.w / max(U.sShape.w * 0.03, 1e-4), 0.5, 4.0);
  let e = vec3i(U.sol5.rgb * g * sz * 256.0 / max(U.lgP.y, 1e-5) * 0.04);
  let gi = u32((c.z * 48 + c.y) * 48 + c.x) * 4u;
  atomicAdd(&LACC[gi], e.x); atomicAdd(&LACC[gi + 1u], e.y); atomicAdd(&LACC[gi + 2u], e.z);
}`;
/* the solids as the key light sees them: their meshes into a depth map, in the frame of the emitter whose map it is (T) */
const WGSL_SOLID_DEPTH = WGSL_SOLID_HEAD + `
@group(0) @binding(2) var<uniform> T: Uni;
@vertex fn vs(@location(0) pos: vec3f, @location(1) nrm: vec3f, @location(2) aux: vec2f, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let s = SOL[ii];
  if (s.d.w < 0.5 || f32(ii) >= U.sol.x) { return vec4f(2.0, 2.0, 2.0, 1.0); }
  let wp = (U.model * vec4f(s.p.xyz + qrot(pos * kindScale(aux.x) * s.w.w, s.q), 1.0)).xyz; let wc = wp - T.shC.xyz;
  return vec4f(dot(wc, T.sLightX.xyz), dot(wc, T.sLightY.xyz), clamp(-dot(wc, U.lightDir.xyz) / (2.0 * T.shZ.x) + 0.5, 0.0, 1.0), 1.0);
}`;
const WGSL_SOLID_SHADOW = WGSL_SOLID_HEAD + `
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) k: vec2f }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO;
  let s = SOL[ii];
  if (s.d.w < 0.5 || f32(ii) >= U.sol.x) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  let corner = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0;
  let wp = (U.model * vec4f(s.p.xyz, 1.0)).xyz; let sz = s.w.w * 0.75;
  o.pos = vec4f(dot(wp, U.sLightX.xyz) + corner.x * sz * length(U.sLightX.xyz), dot(wp, U.sLightY.xyz) + corner.y * sz * length(U.sLightY.xyz), 0.5, 1.0);
  o.uv = corner; o.k = vec2f(-dot(wp, U.lightDir.xyz), 5.0);
  return o;
}
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let d2 = dot(in.uv, in.uv);
  if (d2 > 1.0) { discard; }
  let R = U.sLook2.y; let w = R * 0.4;
  let a = U.sLook2.z * in.k.y * (1.0 - d2 * d2);
  let b = vec4f(-R + w, -R + 2.0 * w, -R + 3.0 * w, -R + 4.0 * w);
  return a * clamp((b - in.k.x) / w + 0.5, vec4f(0.0), vec4f(1.0));
}`;
/* the meshes: position, normal, (kind, bevelled). Faceted ones get flat normals, turned outward. */
function solidMeshes() {
  const out = [];
  const tri = (arr, a, b, c, kind, bev, smooth) => {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n) || 1; n = n.map((x) => x / l);
    const cen = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    if (n[0] * cen[0] + n[1] * cen[1] + n[2] * cen[2] < 0) n = n.map((x) => -x);
    for (const v of [a, b, c]) { const nn = smooth ? smooth(v) : n; arr.push(v[0], v[1], v[2], nn[0], nn[1], nn[2], kind, bev); }
  };
  const box = (kind) => { const a = []; const c = [-0.5, 0.5];
    for (let ax = 0; ax < 3; ax++) for (const sgn of c) {
      const u = (ax + 1) % 3, w = (ax + 2) % 3, q = (s, t) => { const p = [0, 0, 0]; p[ax] = sgn; p[u] = s; p[w] = t; return p; };
      tri(a, q(-0.5, -0.5), q(0.5, -0.5), q(0.5, 0.5), kind, 1); tri(a, q(-0.5, -0.5), q(0.5, 0.5), q(-0.5, 0.5), kind, 1); }
    return a; };
  const octa = (kind, top, bot, ring) => { const a = []; for (let i = 0; i < 4; i++) { const p = ring[i], q = ring[(i + 1) % 4]; tri(a, top, p, q, kind, 0); tri(a, bot, q, p, kind, 0); } return a; };
  out.push(box(0)); out.push(box(1));
  out.push(octa(2, [0.02, 0.78, 0.03], [0.04, -0.62, 0], [[0.2, 0.06, 0], [-0.03, 0.0, 0.17], [-0.19, -0.07, -0.03], [0.05, 0.03, -0.16]]));   // shard: an irregular splinter
  out.push(octa(3, [0, 0.62, 0], [0, -0.62, 0], [[0.42, 0, 0], [0, 0, 0.42], [-0.42, 0, 0], [0, 0, -0.42]]));                                // crystal
  { const t = (1 + Math.sqrt(5)) / 2; let V0 = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((v) => { const l = Math.hypot(...v); return v.map((x) => x / l); });
    const F0 = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const mid = (a, b) => { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], l = Math.hypot(...m); return m.map((x) => x / l); };
    const S3 = [0.6, 0.42, 0.52], a = [], sc = (v) => [v[0] * S3[0], v[1] * S3[1], v[2] * S3[2]], sm = (v) => { const n = [v[0] / (S3[0] * S3[0]), v[1] / (S3[1] * S3[1]), v[2] / (S3[2] * S3[2])], l = Math.hypot(...n); return n.map((x) => x / l); };
    for (const [i, j, k] of F0) { const A = V0[i], B = V0[j], C = V0[k], ab = mid(A, B), bc = mid(B, C), ca = mid(C, A);
      for (const [x, y, z] of [[A, ab, ca], [ab, B, bc], [ca, bc, C], [ab, bc, ca]]) tri(a, sc(x), sc(y), sc(z), 4, 0, sm); }
    out.push(a);                                                                                                                          // pebble: a rounded stone
    let tris = F0.map(([i, j, k]) => [V0[i], V0[j], V0[k]]);                                                                              // sphere: twice-split icosahedron, smooth
    for (let lv = 0; lv < 2; lv++) tris = tris.flatMap(([A, B, C]) => { const ab = mid(A, B), bc = mid(B, C), ca = mid(C, A); return [[A, ab, ca], [ab, B, bc], [ca, bc, C], [ab, bc, ca]]; });
    const sphA = [], h = (v) => v.map((x) => x * 0.5); for (const [A, B, C] of tris) tri(sphA, h(A), h(B), h(C), 5, 0, (v) => V.norm(v));
    out.push(sphA); }
  return out.map((a) => new Float32Array(a));
}

