/* Emitters · base.js: helpers, vectors and the table of uniforms.
   One of nine plain scripts loaded in order by index.html (base, shaders, engine, sim, light, field, lines, network, app); they share one
   global scope, exactly as when they were one script. `npm run save` puts them back into one file for a saved version. */
/* ===================================================================== CONFLUENCE ENGINE
   One particle engine for the Surface, Terrain, Container, Slipstream and Plexus pieces.

   Written for WebGPU and shaped so the Swift / Metal port is a transliteration:

     this file                              Metal
     -------------------------------------  ------------------------------------------
     UNI (one schema, all vec4 / mat4)      one `struct Uniforms` of simd_float4 / float4x4
     layer.U / .P / .G / .D buffers         four MTLBuffers per particle layer (uniforms, state, geometry, draw records)
     sim kernel   (compute, 1 thread = 1    MTLComputePipelineState, one kernel function
                   particle, in place)
     shade kernel (compute, writes D)       second kernel; D is all the draw call reads
     draw         (instanced quad from D)   one MTLRenderPipelineState, drawPrimitives(.triangleStrip, instanceCount:)
     post passes  (fullscreen triangles)    render passes into rgba16Float MTLTextures
     kernel features (string switches)      #if blocks / function constants in MSL

   A frame is a fixed list of stages:
     sim+place [-> density grid] -> [shadow] -> shade [+ links] -> draw -> [shafts] -> [feedback] -> [bloom] -> final
   There is one field of particles and one feature set. A shape is only where a particle's home is;
   every other feature is a module that works on any shape and is compiled in only while it is on.
   ============================================================================================ */
'use strict';
const $ = (id) => document.getElementById(id);
const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function fail(msg) { const e = $('error'); e.textContent = msg; e.style.display = 'grid'; }
/* on-screen diagnostics: problems that would otherwise only reach the browser console */
const DIAG = { msgs: [], el: null, info: '', always: /[?&]diag\b/.test(location.search) };
function diag(msg) {
  msg = String(msg).slice(0, 300);
  if (!DIAG.msgs.includes(msg) && DIAG.msgs.length < 6) DIAG.msgs.push(msg);
}
function diagShow(status) {
  if (!DIAG.el) { const d = DIAG.el = document.createElement('div');
    d.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;max-width:min(560px,90vw);font:11px/1.35 ui-monospace,Menlo,monospace;color:#fff;background:rgba(0,0,0,.72);padding:6px 8px;border-radius:6px;pointer-events:none;white-space:pre-wrap';
    document.body.appendChild(d); }
  DIAG.el.textContent = status + (DIAG.info ? '\n' + DIAG.info : '') + (DIAG.msgs.length ? '\n' + DIAG.msgs.map((m) => '! ' + m).join('\n') : '');
  DIAG.el.style.color = DIAG.msgs.length ? '#ff8080' : '#cfe';
  DIAG.el.style.display = DIAG.msgs.length || DIAG.always ? 'block' : 'none';   // (only when something went wrong; ?diag in the address keeps it up)
}

/* ------------------------------------------------------------------ small maths ---------- */
const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  mad: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
  rand: () => { const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u); return [s * Math.cos(t), s * Math.sin(t), u]; },
  // turn v round a unit axis
  rot: (v, k, a) => { const c = Math.cos(a), s = Math.sin(a), d = V.dot(k, v), x = V.cross(k, v);
    return [v[0] * c + x[0] * s + k[0] * d * (1 - c), v[1] * c + x[1] * s + k[1] * d * (1 - c), v[2] * c + x[2] * s + k[2] * d * (1 - c)]; },
};
/* 4x4 matrices, column-major Float32Array(16): the layout WGSL, MSL and simd all share */
const M4 = {
  ident: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  inv(m) {                                              // a general 4x4 inverse (column-major), for turning screen points back into rays
    const o = new Float32Array(16), [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06; if (!d) return M4.ident(); d = 1 / d;
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d; o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d; o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d; o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d; o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
    return o;
  },
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  // clip z in 0..1, right-handed view looking down -z. ox, oy shift the picture (in NDC units)
  persp(fovy, aspect, near, far, ox, oy) {
    const f = 1 / Math.tan(fovy / 2), o = new Float32Array(16);
    o[0] = f / aspect; o[5] = f; o[8] = ox || 0; o[9] = oy || 0; o[10] = far / (near - far); o[11] = -1; o[14] = near * far / (near - far);
    return o;
  },
  lookAt(eye, at, up) {
    const z = V.norm(V.sub(eye, at)), x = V.norm(V.cross(up, z)), y = V.cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V.dot(x, eye), -V.dot(y, eye), -V.dot(z, eye), 1]);
  },
  rotX(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); },
  rotY(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); },
  rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
  dir: (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]],
  // for a pure rotation the inverse is the transpose
  dirT: (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[4] * v[0] + m[5] * v[1] + m[6] * v[2], m[8] * v[0] + m[9] * v[1] + m[10] * v[2]],
  euler: (x, y, z) => {                               // a turn: tilt (x), then turn (y), then roll (z), as a column-major 4x4
    const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
    const r00 = cy * cz + sy * sx * sz, r01 = -cy * sz + sy * sx * cz, r02 = sy * cx, r10 = cx * sz, r11 = cx * cz, r12 = -sx, r20 = -sy * cz + cy * sx * sz, r21 = sy * sz + cy * sx * cz, r22 = cy * cx;
    return new Float32Array([r00, r10, r20, 0, r01, r11, r21, 0, r02, r12, r22, 0, 0, 0, 0, 1]);
  },
  pt: (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]],
  clip: (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14], m[3] * v[0] + m[7] * v[1] + m[11] * v[2] + m[15]],
};
function hexRGB(h) { const n = parseInt(String(h).slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
function hsl(h, s, l) { const f = (n) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; }
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth01 = (x) => { x = clampN(x, 0, 1); return x * x * (3 - 2 * x); };

/* ------------------------------------------------------------------ uniform block --------
   One schema gives the WGSL struct, the JS writer and the offsets. Every field is a vec4 or
   a mat4 (or an array of them), so there is no padding to get wrong in any language. */
function defineBlock(fields) {
  let off = 0, wgsl = 'struct Uni {\n';
  const map = {};
  for (const [name, type, n] of fields) {
    const size = type === 'mat4' ? 16 : 4, t = type === 'mat4' ? 'mat4x4f' : 'vec4f';
    map[name] = off;
    wgsl += `  ${name}: ${n ? `array<${t}, ${n}>` : t},\n`;
    off += size * (n || 1);
  }
  const data = new Float32Array(off);
  return {
    wgsl: wgsl + '}\n', data, map, fields,
    v4(name, x, y, z, w) { const o = map[name]; data[o] = x; data[o + 1] = y || 0; data[o + 2] = z || 0; data[o + 3] = w || 0; },
    v3(name, v, w) { const o = map[name]; data[o] = v[0]; data[o + 1] = v[1]; data[o + 2] = v[2]; data[o + 3] = w || 0; },
    a4(name, i, x, y, z, w) { const o = map[name] + i * 4; data[o] = x; data[o + 1] = y || 0; data[o + 2] = z || 0; data[o + 3] = w || 0; },
    set1(name, c, v) { data[map[name] + c] = v; },
    get(name, c) { return data[map[name] + (c || 0)]; },
    m4(name, m) { data.set(m, map[name]); },
    span(name) { const f = fields.find((x) => x[0] === name); return [map[name], (f[1] === 'mat4' ? 16 : 4) * (f[2] || 1)]; },
  };
}

const UNI = defineBlock([
  /* ---- shared by every provider ---- */
  ['viewProj', 'mat4'], ['view', 'mat4'], ['model', 'mat4'],
  ['camPos', 'vec4'],        // xyz world position of the camera
  ['viewport', 'vec4'],      // x width px, y height px, z pixel ratio, w aspect
  ['time', 'vec4'],          // x step dt, y real time, z provider clock, w sparkle clock
  ['count', 'vec4'],         // x particles, y grid width, z grid height, w 1 = place every particle (first step)
  ['lightDir', 'vec4'],      // xyz toward the key light
  ['keyCol', 'vec4'],        // rgb colour x intensity, w ambient
  ['keySpot', 'vec4'],       // the key as a spotlight: xyz where it stands, w on
  ['keySpot2', 'vec4'],      // x cos of the cone's edge, y cos where the edge starts fading, z distance falloff, w distance to the subject
  ['lgBox', 'vec4'],         // LIGHT GRID: x half extent (shape space), y density scale, z cloud shadow strength, w occlusion strength
  ['lgP', 'vec4'],           // x bounce strength, y bounce scale, z key light through the grid (when it has no shadow map), w bounce sampling stride
  ['lScat', 'vec4'],         // x forward-ness (g), y backlit glow strength
  ['skyTop', 'vec4'],        // rgb sky colour, w amount
  ['skyBot', 'vec4'],        // rgb ground colour
  ['fieldB', 'vec4'],        // OPEN FIELD (no shape): xyz half extents, w how far in from its edges particles fade
  ['fieldP', 'vec4'],        // x home layout (0 scattered, 1 grid, 2 layers), y layers, z born at nulls and lights (1), w birth speed
  ['fieldW', 'vec4'],        // xyz the wind through it, w its curl
  ['pinV', 'vec4'],          // x share of pinned particles whose home is inside the volume, y how they spread through it (1/3 evenly)
  ['fnN', 'vec4'],           // FORCE NULLS: x how many
  ['fnP', 'vec4', 16],        // each: xyz place (shape space), w size
  ['fnA', 'vec4', 16],       // x kind (1 push, 2 pull, 3 swirl, 4 scatter, 5 orbit, 6 pulse), y strength, z falloff (0 smooth, 1 linear, 2 hard, 3 long), w breakup
  ['fnB', 'vec4', 16],        // xyz axis, w phase (pulse) or seed
  ['fnC', 'vec4', 16],        // rgb its colour, w embers round it
  ['fnD', 'vec4', 16],        // x spin speed, y draw in
  ['fnH', 'vec4', 16],        // a shield round it: xyz how it is moving, w the shield's size (share of its reach, 0 none)
  ['fnG', 'vec4', 16],        // pull with a perimeter: x 0 centre / 1 shell / 2 ring, y its radius (share of the size), z thickness, w drift round it
  ['fnE', 'vec4', 16],        // x brightens what it touches, y makes it sparkle, z acts on the surface (2D)
  ['invVP', 'mat4'],         // screen back to world, for rays through the air
  ['airLg', 'vec4'],         // x how much the light grid's coloured light (glowing solids, and what they light) shows in the haze
  ['air', 'vec4'],           // LIT AIR: x haze, y dust (the cloud itself scattering), z forwardness, w the key light's share
  ['bokeh', 'vec4'],         // x aperture blades (0 round), y rim brightness, z rotation, w on
  ['rimDir', 'vec4'],
  ['rimCol', 'vec4'],        // rgb colour x strength, w exponent
  ['size', 'vec4'],          // x size, y opacity, z size variation, w edge softness
  ['spark', 'vec4'],         // x amount, y chance per cycle, z cycles per second, w flash length
  ['sparkCol', 'vec4'],      // rgb, w glow
  ['sparkB', 'vec4'],        // x shade only, y on spikes
  ['motion', 'vec4'],        // x streak, y colour split, z split softness, w screen-velocity scale (0 = no history yet)
  /* ---- shape, flow and energy ---- */
  ['sShape', 'vec4'],        // x shape A, y shape B, z morph, w size
  ['sShape2', 'vec4'],       // x donut tube, y blob count, z shape time, w distance scale
  ['sDef', 'vec4'],          // twist, bend, stretch, taper
  ['sWarp', 'vec4'],         // x amount, y frequency, z time, w melt
  ['sDown', 'vec4'],         // xyz screen-down in shape space, w melt (velocity)
  ['sBreath', 'vec4'],       // amount, frequency, time
  ['sBlob', 'vec4', 6],
  ['sDisc', 'vec4'],         // disc: x inner radius (share of the outer), y inflow, z swirl, w well depth
  ['sFun', 'vec4'],          // funnel: x throat radius, y mouth radius, z depth, w flare
  ['sFun2', 'vec4'],         // x where the mouth sits along the axis, y iris band amount, z its place, w its width
  ['sFun3', 'vec4'],         // x swirl
  ['sFlow', 'vec4'],         // x flow speed, y turbulence, z swirl scale, w cling
  ['sFlow2', 'vec4'],        // x loose, y thickness, z response, w life scale
  ['sFlow3', 'vec4'],        // x style detail, y spiral pitch, z ring roll, w spawn inside
  ['sFlow3D', 'vec4'],       // depth in the flow: x rolling, y roll size, z depth shear
  ['sSeed', 'vec4'],         // xyz noise offset, w free-flow weight (ink plume)
  ['sFlowPts', 'vec4', 6],   // sources (+) and sinks (-)
  ['sBurst', 'vec4'],        // xyz centre, w envelope
  ['sBurst2', 'vec4'],       // x burst power, y gather type (1 collapse, 2 spread), z gather envelope, w gather power
  ['sPtr', 'vec4'],          // xyz pointer (shape space), w strength
  ['sPtrV', 'vec4'],         // xyz pointer velocity, w radius
  ['sPtrN', 'vec4'],         // xyz normal under the pointer, w mode
  ['sVort', 'vec4', 8], ['sVortN', 'vec4', 8], ['sVortD', 'vec4', 8],
  ['sVortP', 'vec4'],        // x count, y pull, z tornado height, w flare
  ['sVortQ', 'vec4'],        // x lift, y hollow radius, z hollow softness
  ['sWind', 'vec4'],         // xyz direction (shape space), w strength
  ['sWindP', 'vec4'],        // x peel share, y tail length
  ['sRip', 'vec4', 12],      // xyz origin, w age (< 0 off)
  ['sRipA', 'vec4', 3],      // 12 amplitudes
  ['sRipP', 'vec4'],         // height, speed, width, any alive
  ['sSpike', 'vec4'], ['sSpikeB', 'vec4'], ['sSpikeC', 'vec4'], ['sSpikeD', 'vec4'], ['sSpikeP', 'vec4'], ['sSpikeE', 'vec4'], ['sSpikeCol', 'vec4'],
  ['sPulseO', 'vec4', 8],    // xyz origin, w age (< 0 lead-in, -100 off)
  ['sPulseN', 'vec4', 8],    // xyz normal at the origin, w kind
  ['sPulseD', 'vec4', 2],    // 8 depths
  ['sPulseA', 'vec4'], ['sPulseB', 'vec4'], ['sPulseC', 'vec4'], ['sPulseCol', 'vec4'],
  ['sPulseE', 'vec4'],       // x glow-through, y lead-in, z shading, w follow surface
  ['sPulseT', 'vec4'], ['sPulseV', 'vec4'],
  ['sPulseZ', 'vec4'],       // x easing, y leading edge, z any pulse alive
  ['sLook', 'vec4'],         // x wrap, y shadow strength, z shadow density, w sheen
  ['sLook2', 'vec4'],        // x glass, y shadow radius, z shadow splat alpha, w wind / drip tail length
  ['sCol', 'vec4'],
  ['sIri', 'vec4'], ['sIriD', 'vec4'],
  ['sLightX', 'vec4'], ['sLightY', 'vec4'],   // the shadow map's axes (already divided by its half width)
  ['sFL', 'vec4', 8],        // floating lights: world position, intensity (negative = inside)
  ['sFLC', 'vec4', 8],       // their colours
  ['sFLO', 'vec4', 8],       // the same lights in shape space, for the pull
  ['sFLP', 'vec4'],          // x count, y reach, z pull, w pull reach
  ['sCore', 'vec4'],         // the core light: xyz its place (world), w intensity
  ['sCoreC', 'vec4'],        // rgb its colour, w reach
  ['sCoreP', 'vec4'],        // x how much shines through the skin, y size of the hot centre
  ['sEmb', 'vec4'],          // EMBERS: x share, y glow, z flicker, w flicker speed
  ['sEmb2', 'vec4'],         // x where (0 anywhere, 1 surface, 2 inside, 3 outer layer, 4 round a point), y region radius, z patches, w patch size
  ['sEmb3', 'vec4'],         // x light they cast, y its reach, z patch drift, w region softness
  ['sEmbP', 'vec4'],         // xyz the region's centre (world), w kick flare
  ['sEmbH', 'vec4'],         // hot colour
  ['sEmbK', 'vec4'],         // cool colour
  /* ---- modules that work on any shape ---- */
  ['pin', 'vec4'],           // x share of particles pinned to a fixed place, y grid scatter
  ['look', 'vec4'],          // x form shading, y height tint, z height colour spread, w hide far side
  ['fog', 'vec4'],           // x start, y end, z amount
  ['tShape', 'vec4'],        // relief: x scale, y height, z layers, w roughness
  ['tShape2', 'vec4'],       // x ridges, y rise toward the back, z swell height, w swell scale
  ['tMove', 'vec4'],         // x morph time, y drift x, z drift z, w swell time
  ['tSeed', 'vec4'], ['tNew', 'vec4'], ['tNewO', 'vec4'],
  ['tVar1', 'vec4'], ['tVar2', 'vec4'], ['tVar3', 'vec4'],
  ['tGrid', 'vec4'],         // y terrace step
  ['tSpike', 'vec4'],        // columns: x share of particles, y height, z spacing, w how much they keep to the peaks
  ['tCol', 'vec4'],          // columns riding the flow: x how many stems; squeeze glow off the lines: y its strength; columns on the grid: z how loosely placed, w scattered (gaps)
  ['lVoid2', 'vec4'],        // lines' voids: x on the surface (2D) rather than balls
  ['lEmit', 'vec4'],         // lines' particles emitted: x 0 off / 1 steady / 2 on the beat / 3 both / 4 flow lines always full, y lifetime s, z share alive (rate), w born anywhere
  ['lEmit2', 'vec4'],        // x how far the lanes' clock ran this frame, y fade share, z speed change with age, w share released by a burst
  ['lEmit3', 'vec4'],        // x the emission clock (s), y seconds since the last burst, z which burst
  ['lFlowM', 'vec4'],        // flow lines: x on, y speed, z the flow's own evolving clock
  ['lEmT', 'vec4', 16],       // build-up emission: when each of the last 64 waves was released (seconds on the emission clock)
  ['lLineV', 'vec4'],        // each line's pace: x variety, y drift, z slowing near the tip, w the drift clock
  ['lFount', 'vec4'],        // fountain lines: x on, y height (shape sizes), z spread (radians), w curl at the tips
  ['lFount2', 'vec4'],       // x plumes, y each plume's width (radians), z depth (0 a flat fan, 1 all round), w sway
  ['lStop', 'vec4'],         // lines stop and go: x the cycle clock, y how far a cycle carries them, z share of the cycle moving, w lines out of step
  ['lPeri', 'vec4'],         // lines' caterpillar waves: x strength, y waves per line, z the waves' clock, w lines out of step
  ['tCol2', 'vec4'],         // columns: x height variety, y the kick's jump right now
  ['tSpkB', 'vec4'], ['tSpkC', 'vec4'], ['tBurstS', 'vec4'],
  ['tKick', 'vec4'], ['tSlice', 'vec4'], ['tScan', 'vec4'], ['tScanCol', 'vec4'], ['tNewCol', 'vec4'],
  ['tLow', 'vec4'], ['tHigh', 'vec4'],
  ['tColCol', 'vec4'],       // column colour, w brightness
  ['tDof', 'vec4'],
  ['tRim', 'vec4'],          // z day/night, w dawn softness
  ['tAtmo', 'vec4'],         // rgb, w amount
  ['tAtmoK', 'vec4'],        // y close-up size cap, z sparkle size boost
  ['tSpr', 'vec4'],          // home spring: x pull, y drag, z variation
  ['tShock', 'vec4', 4],     // xyz origin (shape space), w radius (< 0 off)
  ['tShockA', 'vec4'],       // 4 strengths
  ['tShockP', 'vec4'], ['tPull', 'vec4'], ['tTurb', 'vec4'],
  ['tBlast', 'vec4'],        // x impulse, y direction mode, z max distance from home
  /* ---- inside the shape: smoke and swarms, the density grid, two kinds, heat, jets, lines between lights ---- */
  ['vFill', 'vec4'],         // x share of unpinned particles living inside, y wall bounce, z wall grip, w volume form shading
  ['sImm', 'vec4'],          // forever: x evenness, y on, z strays reborn
  ['eOff', 'vec4'],
  ['eMask', 'vec4'],
  ['eNet', 'vec4'],
  ['eLg', 'vec4'],           // this emitter in the shared light grid: x its weight (256 = the grid's unit), so it lights as it would alone; y its bounce stride          // the network over several emitters: x on, y z w where Emitters 2, 3, 4's nodes start in the node set         // what this emitter feels: x a bit per force (A-D = 1-4, the lights' force 5), y floating lights, z the core light
  ['ePar', 'vec4'], ['ePar2', 'vec4'], ['ePar3', 'vec4'],   // the parent's wall: xyz where it sits from here; shape, size, side (1 inside, 2 outside), bounce; box sizes, donut thickness
  ['sEmitM', 'vec4'], ['sEmitM2', 'vec4'], ['sEmitM3', 'vec4'],   // emit mode: speed, spread, gravity, drag; turbulence, lifetime, turbulence size          // EMITTERS: xyz where this emitter sits in the scene's shape space (the first emitter's), so shared things (forces, lights, the light grid) line up
  ['sJump', 'vec4'],         // jump on the beat: y how fast flowing, smoke and swarms run just now (0 at rest), z variation
  ['layM', 'vec4'],          // each layer's class: x the shape, y the outer layer, z the inner coat, w inside
  ['layI', 'vec4'],          // x the share of all particles that live inside
  ['inCoat', 'vec4'],        // the inner shape's coat: x 0 none, 1 flowing, 2 pinned; y share of the particles
  ['sparkW', 'vec4'],        // sparkle only on: x 0 all, 1 the shape, 2 the outer layer, 3 the inner shape
  ['vGrid2', 'vec4'],        // the free grid (surface and outer layer moving as smoke or a swarm): x half extent, y count -> density
  ['vFree', 'vec4'],         // the bands they move in, as distances from the surface: x,y the surface's, z,w the outer layer's
  ['vCrowd', 'vec4'],        // crowding [2026-12-18]: x how hard packed grains push apart, y grid count -> crowding (1 = evenly filled)
  ['vGrid', 'vec4'],         // x half extent of the grid (shape space), y count -> density, z one cell in texture units
  ['vSmoke', 'vec4'],        // x current speed, y follow, z evenness, w lift
  ['vSmoke2', 'vec4'],       // x swirl scale, y detail, z wisps, w clock
  ['vSwarm', 'vec4'],        // x cruise speed, y align, z gather, w wander
  ['vSwarm2', 'vec4'],       // x wall margin, y speed variety, z most turn (rad/s)
  ['vSwarm3', 'vec4'],       // x at the wall (0 turn smoothly, 1 bounce), y how hard it turns away
  ['vPop', 'vec4'],          // second kind: x share, y relation (0 ignore, 1 avoid, 2 hunted by the first, 3 mix), z speed, w size
  ['vPopCol', 'vec4'],
  ['vPop2', 'vec4'],         // [second kind light 2026-12-15] x glow (it shines in its own colour), y the light it casts on the rest, z the longest streak in px, w form from the mass       // rgb, w strength of the relation
  ['vThin', 'vec4'],         // [speed 2026-12-18] long faint streaks: x the most they are thinned (1 = never, 2 = every other drawn at twice the strength), y the opacity a thinned one is brought up to
  ['vHeat', 'vec4'],         // x warmth from lights, y cooling, z buoyancy, w glow
  ['vHeat2', 'vec4'],        // x warmth from pulses, y tint
  ['vHotCol', 'vec4'],
  ['vFast', 'vec4'],         // colour of fast particles, w amount
  ['vFastP', 'vec4'],        // x the speed that counts as fast
  ['vJet', 'vec4', 4],       // xyz mouth (shape space), w strength
  ['vJetD', 'vec4', 4],      // xyz direction, w width
  ['vJetP', 'vec4'],         // x count, y reach, z which force (1-4) each jet is, three bits a jet
  ['vLine', 'vec4', 8],      // lines between lights: x light a, y light b, z strength
  ['vLineP', 'vec4'],        // x count, y pull, z light, w reach
  /* ---- on lines: particles riding fixed lanes over the shape, parting round voids; threads between lanes; depth motes ---- */
  ['lLine', 'vec4'],         // x share of unpinned particles on lines, y number of lines, z order (0 loose, 1 even), w scatter off the surface
  ['lFlow', 'vec4'],         // x travel (phase), y speed variety, z direction (radians), w how far along the shape a line runs
  ['lTurb', 'vec4'],         // x turbulence, y scale, z bundling, w clock
  ['lTurb2', 'vec4'],        // x wave height, y wave scale, z -, w lag (seconds)
  ['lLag', 'vec4'],          // x lag variety, y whip, z scatter off the line, w width of the band of lines
  ['lLook', 'vec4'],         // x inequality, y line contrast, z clumping, w clump scale
  ['lLook2', 'vec4'],        // x twinkle, y glow where lines are squeezed, z highlights, w lit by the scene's lights
  ['lCol', 'vec4', 3],       // deep, mid, bright; w: colour mode, contrast, offset
  ['lSpark', 'vec4'],        // highlight colour, w colour variety from line to line
  ['lPulse', 'vec4'],        // x amount, y pulses on a line, z phase, w width
  ['lPulse2', 'vec4'],       // x in step, y tint
  ['lPulseCol', 'vec4'],
  ['lShed', 'vec4'],         // x share of the time adrift, y distance, z wobble, w more at void rims
  ['lVoid', 'vec4', 8],      // xyz centre (shape space), w radius (0 = off); the last is the pointer's
  ['lVoidP', 'vec4'],        // x -, y void push, z share of line particles that are threads, w thread reach
  ['lThread', 'vec4'],       // x thread opacity, y furthest neighbour, z number of motes, w mote opacity
  ['lMote', 'vec4'],         // x mote size, y mote drift, z flash of line particles in a burst or shockwave, w ripple glow
  ['lTrace', 'vec4'],        // traced lines: x 1 = on, y lines in the table, z samples per line, w the tracer's clock
  ['lRef', 'vec4'],          // Slipstream's own render for lines: x on, y world length of one sheet unit, z fog, w reveal 0..1
  ['lEv', 'vec4', 6],        // line events: xyz centre, w the line clock when it began
  ['lEvK', 'vec4', 6],       // x kind (0 none, 1 burst, 2 ripple)
  ['lBurstP', 'vec4'],       // strength, speed, life, flash
  ['lRipP', 'vec4'],         // height, length, speed, life
  ['lMisc', 'vec4'],         // x ripple glow, y the line clock, z highlights, w pulse tint
  ['lRef2', 'vec4'],         // x camera distance (world)
  ['lPtr', 'vec4'],          // the pointer's void, Slipstream's way: xyz, radius
  ['sBox', 'vec4'],          // the box's half sizes, as factors of the cube's
  ['sInner', 'vec4'],        // the shape inside the shape: xyz centre, w size
  ['sInner2', 'vec4'],       // x kind (0 none, 1 sphere, 2 box)
  ['vAct', 'vec4'],          // x 1 if the first kind swarms, y 1 if the second kind swarms
  ['sTen', 'vec4', 24],      // tendrils: three points each (xyz, radius)
  ['sTenP', 'vec4'],         // x count
  ['sObs', 'vec4', 6],       // obstacles: xyz on the surface, w radius
  ['sObsP', 'vec4'],         // x count
  ['sCur', 'vec4'],          // the rim current: xyz axis (toward the camera), w speed
  ['sCurP', 'vec4'],         // x width
  ['sEm', 'vec4', 8],        // emitter bursts: xyz origin, w when it fired (< 0 none)
  ['sEmN', 'vec4', 8],       // xyz the surface's normal there, w seed
  ['sEmP', 'vec4'],          // speed, spread, gravity, drag
  ['sEmP2', 'vec4'],         // life, size, swirl, particles per burst
  ['sEmR', 'vec4'],          // x first particle, y one past the last, z the emitters' clock, w brightness
  ['sEmCol', 'vec4'], ['sEmHot', 'vec4'],
  ['nForce', 'vec4'],        // x 1 if the nodes carry offsets from the force layout, y hub rings on, z size pulse core, w size pulse outer
  ['nForce2', 'vec4'],       // x core pulse speed, y outer pulse speed, z core flatten, w clock
  ['bBolt', 'vec4'],         // lightning: x brightness, y width, z leader progress, w segments
  ['bBound', 'vec4'],        // bounding sphere of the bolt; w also seeds the pick
  ['bBolt2', 'vec4'],        // x segments of the last bolt, y its afterglow, z this bolt's afterglow, w afterglow reach (in widths)
  ['bBound2', 'vec4'],
  ['bEmit', 'vec4'],         // x light strength, y light reach, z 1 while the leader spreads, w 1 if inside the shape
  ['bCol', 'vec4'],          // rgb colour x intensity, w afterglow falloff
  ['bPull', 'vec4'],         // x pull, y reach, z bounding radius incl. reach, w push
  ['bMisc', 'vec4'],
  ['nClu', 'vec4'],          // clusters: x count, y arrangement (0 ring, 1 line, 2 random), z spread, w orbit angle
  ['nOff', 'vec4'],          // x 1 keeps outer nodes off-screen, y margin
  ['nLife', 'vec4'],         // particle mode: x on, y cycle, z fade-out, w time dead
  ['nLay', 'vec4'],          // node layouts: x core on, y outer on, z how strongly nodes are pulled onto them
  ['nLife2', 'vec4'],
  ['mk', 'vec4'],            // x the marks' sprite, y every other particle's sprite (0 disc, 1 ring, 2 cross, 3 diamond, 4 square, 5 star), z links per mark (nearest), w how far a nearest link reaches
  ['lkK', 'vec4'],           // links: x how they join (0 partners, 1 nearest, 2 by kind), y the kind (0 pinned, 1 flowing, 2 inside, 3 on lines, 4 outer layer, 5 shape layer)
  ['pCol', 'vec4'],          // x what every particle is coloured by (0 its one colour; else the gradient: random, depth, height, distance, speed, relief)
  ['lkN', 'vec4'],           // x how many marks the nearest search uses
  ['sRay', 'vec4'], ['sRayD', 'vec4'],   // the hover tools reaching through the scene: the pointer's ray (w 1 when on)        // x flight-in time, y order         // x charge, y spark clock
  ['lTrace2', 'vec4'],       // x sheet units across one turn of the shape's map, y one sheet unit of height (in the shape's units)
  ['vShake', 'vec4'],
  /* ---- the network: links drawn as rows of dots ---- */
  ['nNode', 'vec4'],         // x how many particles are nodes (every nBr.w-th particle, so they are spread through every kind and place), y share of them in the outer layer, z links: 0 fixed, 1 inner only while close, 2 all only while close, w reach
  ['nOuter', 'vec4'],        // x the outer layer's form: 0 the shape's own, 1 sphere, 2 box, 3 ring, 4 column
  ['nNode2', 'vec4'],        // x, y how far out the outer layer sits (nearest, farthest), z node size, w node opacity
  ['nPointCol', 'vec4'],     // rgb, w how much of a node's own colour it replaces
  ['nNet', 'vec4'],          // x links, y link pieces, z pixels between dots, w line width
  ['nBr', 'vec4'],           // brightness of inner links, inner-to-outer links, outer links; w: every how many particles one is a node
  ['nDof', 'vec4'],          // x how much links follow the depth of field
  ['nNet2', 'vec4'],         // x how fast far links dim, y the distance that counts as normal, z clock, w fog
  ['nPulse', 'vec4'],        // x amount, y phase, z waves on a link, w sharpness
  ['nPulse2', 'vec4'],       // x pulse order, y which links flash, z colour mode, w hue turn
  ['nHaze', 'vec4'],         // x how strongly flashing links light the haze, y how far their light spreads
  ['nFlash', 'vec4'],        // x rolls per second, y chance, z gain, w decay
  ['nSig', 'vec4'],          // x signal on, y hops between packets, z how far the packets have gone, w packet length
  ['nSig2', 'vec4'],         // x signal gain, y growth front (hops), z growth on, w growth jitter
  ['nColA', 'vec4'], ['nColB', 'vec4'],   // w: flash halo, signal halo        // xyz the direction of a shake, w how evenly a light inside the shape glows through its skin
  /* ---- II: the cloud, weight and air, the shield, glints, solids ---- */
  ['eRot', 'mat4'],          // the emitter's own turn (rotation only)
  ['shC', 'vec4'],           // SHADOW MAP: xyz its centre (world), w its half width
  ['shQ', 'vec4'],           // x a particle's splat radius in the map (world), y depth layers (4 or 8), z filter taps, w 1 = solids cast real shadows
  ['shZ', 'vec4'],           // x the solid depth map's half depth (world), y one texel (uv), z -, w -
  ['cld', 'vec4'],           // CLOUD: x 1 = the open field is a cloud, y how tightly it gathers on its sheets, z sheet frequency (per shape size), w warp
  ['cld2', 'vec4'],          // x density left between the sheets, y share in the deep field, z -, w deep-field size
  ['cld3', 'vec4'],          // x veils on any other shape (amount), y variation (seed), z -, w -
  ['wt', 'vec4'],            // WEIGHT: x how much size sets a particle's weight, y size mix (0 even, 1 a few large)
  ['drift', 'vec4'],         // AIR: x strength, y how fast the current wanders, z scale, w grip
  ['shld', 'vec4'],          // SHIELD (pointer and Part): x firmness, y cushion, z hard core, w swirl
  ['shld2', 'vec4'],         // x wake, y embers, z swirl reach, w ember glow
  ['sPtrP', 'vec4'],         // xyz the pointer a frame ago (scene space), w 1 = known
  ['glint', 'vec4'],         // GLINTS: x amount, y sharpness, z spin, w dark against the light
  ['sol', 'vec4'],           // SOLIDS: x count, y size (shape sizes), z spread round the form, w share of heavy blocks
  ['sol2', 'vec4'],          // x material (0 mixed, 1 graphite, 2 chalk, 3 pearl, 4 metal), y gloss, z spin, w air grip
  ['sol3', 'vec4'],          // x home spring, y how many lie inside the form, z weight, w reflections
  ['sol4', 'vec4'],          // GLOW: x brightness, y share that can glow, z flashes per second, w how long each lasts
  ['sol5', 'vec4'],          // xyz glow colour, w light it casts into the scene
  ['sol7', 'vec4'],          // how they move: x 0 stay home, 1 ride the flow, 2 drifting homes, 3 own path; y speed, z range, w how closely they follow the flow
  ['sol6', 'vec4'],          // xyz solid colour (ceramic, velvet, glass), w -
  ['flBox', 'vec4'],         // SIMULATED AIR [2026-12-19]: x the box's half extent (scene space), y this frame's step, z time, w how hard moving particles drag the air
  ['flP', 'vec4'],           // x curl (swirls kept alive), y how fast it comes to rest, z turbulence, w turbulence detail
  ['flQ', 'vec4'],           // x particle count -> crowding (about 1 inside the mass), y turbulence drift, z how ragged a puff is, w -
  ['flE0', 'vec4', 6],       // PUFFS in the air [2026-12-19], six at once: xyz centre (in the box, 0..1), w radius (box widths)
  ['flE1', 'vec4', 6],       // xyz the throw (box widths a second), w the blast right now (0 = no puff in this slot)
  ['scM', 'mat4'],           // the scene's own frame (world from scene space), for what is drawn straight from the scene's box
  ['flE2', 'vec4', 6],       // x the smoke it gives off now (a second), y how wide its source is against the puff, z its own number for its lumps (0: from its place)
  ['smP', 'vec4'],           // SMOKE [2026-12-19]: x thickness, y how fast it fades (per second), z how fast it rises (box widths a second), w how much particles give off
  ['smQ', 'vec4'],           // rgb its colour, w the key light's share
  ['smL', 'vec4'],           // x how much it shadows itself, y ambient light, z forward glow (g), w how much a puff gives off
  ['eFl', 'vec4'],           // this emitter in the simulated air: x how strongly it is carried (0 = it does not feel it), y 1 = it gives off smoke, z 1 = it stirs the air, w smoke only from moving particles (0 all, 1 moving only)
  ['flR', 'vec4'],           // [smoke detail 2026-12-29] x how fine a puff's lobes are (0.6 x Lobes), y fresh smoke swells (the air goes on expanding where it is), z rounds of the fine wisps' pattern, w which of the two starts again now (1, 2)
  ['smO', 'vec4'],           // rgb the colour old smoke turns to, w how fast (per second)
  ['smT', 'vec4'],           // rgb the tint light takes on its way through, w how much
  ['smD', 'vec4'],           // x billows, y crisp detail (undoing the grid's blur), z lifetime in seconds (0 = no end), w the share of it spent fading
  ['smM', 'vec4'],           // x soot (light swallowed), y light bounced about inside, z dim the skin, w iridescence
  ['smI2', 'vec4'],          // x how wide a pixel of the smoke's picture is, a unit away, y how fresh smoke lifts the air, z the most smoke in one place
  ['smR', 'vec4'],           // x how much the point lights show in it, y bounced light (0 without the light grid), z smoke shades the particles, w the particles shade the smoke
  ['smE', 'vec4'],           // rgb the glow of fresh smoke, w how much
  ['smW', 'vec4'],           // rgb the colour of its thin edges, w how much
  ['smA', 'vec4'],           // rgb the colour of its shadows (times Ambient), w samples along each line of sight across the box
  ['smI', 'vec4'],           // x iridescence bands, y their shift, z fine wisps, w how fine they are
]);


/* Particles 3D's looks [2026-12-19]. That page was dust (or smoke) born inside puffs and carried by the air; here the same is
   Mode Emit + Born in puffs + Simulated air + Puffs (+ Smoke). Each look is kept as that page wrote it (its own names and numbers,
   over its own defaults) and turned into this page's settings by one rule, so the rule can be tuned in one place. */
const P3D = (() => {
  /* Particles 3D's own defaults (its panel, read 2026-12-19). Its light is set on screen: Comes from (0 right, 90 up) and Faces us
     (above 0 on our side of the cloud, below 0 behind it), which is this page's light in View space with Height = atan(Faces us). */
  const DEF = { every: 5, burstT: 0.5, size: 0.07, amount: 0.2, blast: 1.4, kick: 0.7, ragged: 0.8, spread: 0.15, wander: 0.06,
    smoke: 0, smThick: 3.2, pSize: 1.3, sizeVar: 0.5, pedge: 0.45, popac: 1, follow: 0.85, weight: 0, life: 9, lifeVar: 0.4, lifeSoft: 0.35,
    turb: 0.5, rise: 0, lightAngle: 115, lightZ: 0.45, lightB: 2, ambient: 0.1, rim: 0.5, aniso: 0.35, rgbsplit: 0.8, bloom: 0.3,
    lightCol: '#ffe7cf', skyCol: '#4a74b8', rimCol: '#7ea6e6', freshCol: '#fff4ea', oldCol: '#9a6a4a', bgCol: '#050507', vignette: 0.35, aberr: 0.3, zoom: 1.1,
    smBillow: 0.75, smSharp: 0.8, smThin: 0.05, cool: 0.25, swell: 0.5, ragScale: 2.4, soot: 0.08, multi: 0.5, edgeDark: 0.2, tint: 0.75, warmCol: '#ff8a3c', iriScale: 0.7, glow: 0.06, glowCol: '#ffb37a', shadow: 9, shadowLen: 0.4, aim: 180, aimVar: 0.4, ptaper: 0.5, turbScale: 6, swirl: 9, velFade: 1.1, lit: 1 };   // (lit: how much of its light a smoke look keeps here: this page's picture is exposed brighter)
  const cl = (v, a, b) => Math.max(a, Math.min(b, v)), r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000, BOX = 3.1;   // its box (1 across) is about 3.1 x Emitter 1's size here
  const turn = (v0) => {
    const v = Object.assign({}, DEF, v0), s = v.smoke, out = {};
    Object.assign(out, { lmode: 'emit', shape: 0, size: 1, fempuff: 'on', flair: r2(cl(v.follow / 0.85, 0.1, 3)),
      flprate: r2(cl(1 / v.every, 0.05, 6)), flplen: r2(cl(v.burstT, 0.05, 2)), flpsize: r2(cl(v.size * BOX * 1.3, 0.05, 1.5)), flpspread: r2(cl(v.wander * BOX, 0, 1.5)),
      flpblast: r2(cl(v.blast * 1.5, 0, 4)), flpthrow: r2(cl(v.kick * BOX * 0.5, 0, 3)), flprag: r2(v.ragged), flturb: r2(v.turb),
      fempuffrate: r2(cl(v.amount / v.burstT * 1.5, 0.2, 20)), femlife: r2(cl(v.life, 0.2, 30)), femlifevar: r2(v.lifeVar * 0.5), femfade: r2(cl(v.lifeSoft, 0.03, 0.9)),
      femspeed: r2(cl(v.spread * BOX, 0, 5)), femspread: 1.5, femturb: 0, femdrag: 0.5, femgrav: r2(v.weight * 2),
      psize: r2(cl(v.pSize * 1.5, 0.2, 4)), pvary: r2(v.sizeVar), pedge: r2(v.pedge), popac: r2(v.popac * cl((1 - s) * 2, 0, 1)),
      partCol: v.freshCol, emHot: v.freshCol, emCol: v.oldCol, bgCol: v.bgCol,
      lspace: 'view', light: Math.round(((v.lightAngle % 360) + 360) % 360), elev: Math.round(cl(Math.atan(v.lightZ) * 180 / Math.PI, -80, 85)),
      lightInt: r2(cl(v.lightB / 2 * (v.lightZ < 0 ? 0.55 : 1), 0.2, 3)), ambient: r2(cl(v.ambient, 0, 1)), rim: r2(cl(v.rim, 0, 3)), scatter: r2(cl(Math.max(0, v.aniso), 0, 3)),   // (light from behind came out burnt white at its full strength)
      shthru: 0.35, lightCol: v.lightCol, skyCol: v.skyCol, rimCol: v.rimCol,
      rgbsplit: r2(v.rgbsplit), bloom: r2(v.bloom), vignette: r2(v.vignette), aberr: r2(v.aberr), streak: 0 });
    if (s > 0.005) Object.assign(out, { smoke: r2(cl(s, 0, 1) * 1.5), smpuff: 2, smmove: 0, efsmoke: s > 0.6 ? 'off' : 'on', smthick: r2(v.smThick), smrise: r2(v.rise * 5), smcol: v.freshCol,
      /* its smoke's own detail, light and ageing [2026-12-29]: the same maths here now, so most go over as they are */
      flplobes: v.ragScale, flcurl: r2(v.swirl * 1.35), flrest: v.velFade, smswell: r2(v.swell * 0.25), smsharp: 0.9, smwisp: 0.7, smbillow: v.smBillow, smlife: r2(cl(v.life, 1, 59)), smsoft: v.lifeSoft, smfade: v.smThin, smcool: v.cool,
      smold: v.oldCol, smsoot: v.soot, sminner: s > 0.6 ? r2(v.multi * 1.8) : v.multi, smedge: v.edgeDark, smtint: s > 0.6 ? r2(cl(v.tint * 1.25, 0, 1)) : v.tint, smtintcol: v.warmCol, smg: r2(cl(v.aniso, -0.6, 0.9)), smamb: r2(cl(v.ambient * Math.min(v.lit, 1), 0, 1)), smshcol: v.skyCol, smrim: v.rim, smrimcol: v.rimCol,
      /* its puffs, blown exactly as it blows them [2026-12-29]: in a burst, thrown to the left give or take, from a narrow source. The air is moved by the puffs and the smoke alone */
      ...(s > 0.6 ? { flpkind: 'burst', flpblast: v.blast, flpsize: r3(v.size * BOX), flpthrow: r3(v.kick * 0.35 * BOX), flpaim: v.aim, flpvary: v.aimVar, flptaper: v.ptaper, flpirr: 1, smpuff: r2(v.amount / 0.0286), flstir: 0, flcurl: v.swirl, flturbscale: v.turbScale, smswell: v.swell, smrise: 0, smlift: v.rise, smwisp: 0.35 } : {}),
      smglow: r2(v.glow * v.lit), smlights: r2(0.6 * Math.min(v.lit, 1)), smglowcol: v.glowCol, smiri: v.iri || 0, smiriscale: v.iriScale, smshadow: r2(cl(v.shadow * v.shadowLen * 4 / v.smThick, 0, 8)), smkey: r2(cl(v.lightB / out.lightInt * v.lit * (s > 0.6 ? 0.5 : 1), 0, 6)), smtake: s > 0.6 ? 0 : 0.5 });
    ['dof', 'spin'].forEach((k) => { if (k in v0) out[k] = v0[k]; });
    /* keys both pages share (Emitters II and Particles 3D grew from one page): copied as they are */
    ['iri', 'fband', 'bokeh', 'airhaze', 'airkey', 'shafts', 'shaftkey', 'shaftlen', 'lstrobe', 'lsrand', 'lsduty', 'coreI', 'corefollow', 'wind',
      'flcount', 'flmove', 'flint', 'flforce', 'flfstr', 'flflicker', 'flstrobe', 'flsrand', 'flsize', 'flspeed', 'fl1', 'fl2',
      'fstreak', 'fhal', 'fn1str', 'fn1move', 'nlpn', 'streak'].forEach((k) => { if (k in v0) out[k] = v0[k]; });
    if (v0.pMode === 1) { out.blend = 'add'; out.popac = r2(cl(0.5 / v.pSize, 0.15, 1) * out.popac * (v.pSize > 1 ? 0.5 : 1)); if (v.pSize > 1) out.lightInt = r2(out.lightInt * 0.5); }   // its glowing particles: light that adds up (large ones burnt white at full strength)
    if ('flint' in v0 && (v0.pMode === 1 || s > 0.5)) out.flint = r2(v0.flint * 0.5);         // inside a glowing cloud or smoke its lights burnt it white
    if ('nbr' in v0) out.nbrcc = r2(cl(v0.nbr * 2, 0, 1.5));
    if ('nmarks' in v0) Object.assign(out, { npsize: r2(cl((v0.nnodesize || 3) * 0.8, 1, 12)), npop: 0.6, nlinew: 1.3, nlinkmode: 'fixed' });   // (While close showed only a few links: partners kept whatever the distance read as its web, stretching as the air moves)   // its marks stood out as bright nodes; here they showed as the dust does
    if ('flreach' in v0) out.flreach = r2(cl(v0.flreach * 0.4, 0.1, 4));      // its lights reached far further: Cinder web came out flooded red
    if (v0.fn1type) out.fn1type = v0.fn1type === 'tornado' ? 'swirl' : v0.fn1type;
    if (v0.fn1type === 'tornado') Object.assign(out, { fn1draw: 0.6, fn1spin: 2 });   // a tornado = Swirl with its outer field drawing in: a spinning column (Vortex here is a sheet's whirlpool)
    if ('fn1size' in v0) out.fn1size = r2(cl(v0.fn1size * BOX, 0.05, 3));     // sizes in its box -> in shape sizes
    if ('flfsize' in v0) out.flfsize = r2(cl(v0.flfsize * BOX, 0.05, 2));
    if ('nreach' in v0) out.nreach = r2(cl(v0.nreach * BOX, 0.02, 3));
    if ('nmarks' in v0) out.nmarks = { marks: v0.nmarks };                    // a count there, an index into MARKS here: made in presets (network.js loads later)
    return out;
  };
  const LOOKS = [
    ['Dust · Ember', 'Puffs of solid specks that swell into a lobed cloud with a lit side and a dark side.', {}, 5],
    ['Dust · Backlit', 'The light is behind the cloud: dark cores with glowing edges.', { lightZ: -0.9, lightB: 3, ambient: 0.2, rim: 1.2, lightAngle: 70 }, 5],
    ['Dust · Ash', 'No colour in the light or the particles: fine grey specks lit from behind.', { pSize: 0.2, rgbsplit: 2.33, lightAngle: 70, lightZ: -0.9, lightB: 3, ambient: 0.2, rim: 1.2, lightCol: '#ffffff', skyCol: '#ffffff', freshCol: '#ffffff', oldCol: '#7a7a7a', rimCol: '#a8a8a8', bgCol: '#050505' }, 7],
    ['Dust · Chalk', 'A clap of chalk dust: one hard, short blast of white powder that hangs in the air and thins.', { pSize: 0.22, sizeVar: 0.5, amount: 0.3, every: 4, burstT: 0.15, size: 0.04, blast: 3.2, kick: 0.3, ragged: 1, spread: 0.5, follow: 0.8, life: 6, lifeVar: 0.6, lifeSoft: 0.6, lightAngle: 125, lightZ: 0.5, lightB: 2.2, freshCol: '#ffffff', oldCol: '#c9ccd2', rimCol: '#ffffff', skyCol: '#8ea0c0', ambient: 0.12, rgbsplit: 1.2, aberr: 0.2 }, 6],
    ['Smoke · Ember', 'Pale puffs of smoke that swell into lobed clouds, lit from the upper left.', { smoke: 1, lit: 0.8, every: 6, turb: 0.4, swell: 0.7, cool: 0.22, edgeDark: 0.45, life: 10, lifeSoft: 0.5, rim: 0.7, vignette: 0.4, amount: 0.0572 }, 5],
    ['Dust · Glow', 'The same cloud drawn as light: the specks glow and add up where they overlap.', { pMode: 1, pSize: 1.6, bloom: 0.6, streak: 0.6 }, 5],
    ['Dust · Sparks', 'Heavy and loose: particles flung out of the air that fall and die young.', { pMode: 1, follow: 0.25, weight: 0.35, spread: 1.1, life: 3, lifeVar: 0.7, pSize: 1, blast: 2.4, every: 1.6, amount: 0.08, turb: 0.2, bloom: 0.9, streak: 1.4, rgbsplit: 1.2, fhal: 0.5, freshCol: '#ffb37a', oldCol: '#5a2414' }, 5],
    ['Dust · Nebula', 'Iridescent: colours slide through the cloud, lit from inside by floating lights that stir it.', { pMode: 1, pSize: 1.4, iri: 0.8, aniso: 0.5, lightB: 1.2, ambient: 0.12, airhaze: 0.894, flcount: 4, flmove: 'orbit', flint: 3, flforce: 'swirl', flfstr: 1.2, life: 14, every: 4, freshCol: '#ffffff', oldCol: '#b9a8d8', rimCol: '#b48cff', skyCol: '#5a4aa8' }, 5],
    ['Dust · Sand', 'Fine sand blown sideways by a gusting wind, each grain with a little weight.', { pSize: 0.28, sizeVar: 0.7, pedge: 0.2, amount: 0.12, every: 1.4, burstT: 1.6, size: 0.05, blast: 0.5, kick: 1.6, spread: 0.25, wander: 0.03, follow: 0.45, weight: 0.22, life: 7, lifeVar: 0.5, turb: 0.7, wind: 0.9, lightAngle: 150, lightZ: 0.25, lightB: 2.4, freshCol: '#f1d7ae', oldCol: '#b08a5a', rimCol: '#f6e3c2', rim: 0.8, skyCol: '#6a7fa8', rgbsplit: 0, aberr: 0.15, bloom: 0.15 }, 7],
    ['Dust · Devil', 'A column of dust spun up by a whirlwind, rising as it turns, lit from behind through a little haze.', { pSize: 0.25, sizeVar: 0.6, amount: 0.1, every: 1, burstT: 1.2, blast: 0.4, kick: 0, wander: 0.04, follow: 0.7, weight: -0.6, life: 4.5, lifeVar: 0.5, turb: 0.2, fn1type: 'tornado', fn1str: 2.5, fn1size: 0.065, fn1move: 'still', zoom: 0.55, lightAngle: 60, lightZ: -0.3, lightB: 2.6, aniso: 0.6, freshCol: '#ecd2a6', oldCol: '#9c7a52', rimCol: '#ffe9c4', rgbsplit: 0, airhaze: 0.707, airkey: 0.9 }, 7],
    ['Dust · Motes', 'Dust in a sunbeam: a few slow specks in warm backlight, sharp only in a thin slice.', { pSize: 0.45, sizeVar: 0.8, pedge: 0.7, amount: 0.03, every: 0.8, burstT: 2, size: 0.22, blast: 0.15, kick: 0.1, ragged: 0.3, spread: 0.2, wander: 0.25, follow: 0.9, life: 20, lifeVar: 0.5, turb: 0.9, lightAngle: 70, lightZ: -0.7, lightB: 3.2, aniso: 0.75, freshCol: '#fff3d6', oldCol: '#e0c79a', rim: 1.4, rimCol: '#fff0cf', dof: 1.2, fband: 0.08, bokeh: 'on', rgbsplit: 0, zoom: 1.6, airhaze: 0.775, airkey: 1.2, bloom: 0.4 }, 4],
    ['Dust · Stardust', 'Glowing blue-white specks drawn slowly round the middle, with long streaks of light.', { pMode: 1, pSize: 0.3, sizeVar: 0.8, amount: 0.08, every: 2.5, burstT: 1.5, blast: 1, kick: 0.4, follow: 1, life: 18, lifeVar: 0.4, turb: 0.6, fn1type: 'orbit', fn1str: 0.9, fn1size: 0.28, lightB: 1.6, aniso: 0.5, freshCol: '#dfeaff', oldCol: '#7f8fd0', rimCol: '#a9c4ff', skyCol: '#3a4aa0', rgbsplit: 0.6, streak: 0.25, bloom: 0.5, spin: 0.04, fstreak: 0.4 }, 6],
    ['Dust · Silt', 'Sediment stirred up under water: slow, green-blue, drifting and settling.', { pSize: 0.3, sizeVar: 0.7, amount: 0.15, every: 6, burstT: 2.5, size: 0.09, blast: 0.6, kick: 0.5, follow: 0.95, weight: 0.04, life: 25, lifeVar: 0.3, turb: 0.35, lightAngle: 95, lightZ: 0.2, lightB: 2.2, freshCol: '#d8efe6', oldCol: '#5f8f8a', rimCol: '#9fe0d6', skyCol: '#1f5a70', bgCol: '#03090c', rgbsplit: 0, airhaze: 0.837, airkey: 1, shaftkey: 0.5 }, 7],
    ['Dust · Haze', 'Soft see-through specks that only show where they crowd, so the cloud reads as smoke made of dust.', { pSize: 0.9, sizeVar: 0.5, pedge: 1, popac: 0.12, amount: 0.25, life: 12, follow: 1, blast: 1.6, lightB: 2.4, rgbsplit: 0 }, 6],
    ['Dust · Cinder', 'Dark sooty dust lit hard from behind by a light that flashes at random, with two red lights darting through it. This one flashes.', { every: 1.6, burstT: 0.88, size: 0.034, amount: 0.16, blast: 8.1, kick: 3.78, spread: 0.9, wander: 0.365, pSize: 0.2, streak: 0.03, rgbsplit: 1.25, fn1type: 'swirl', lightAngle: 70, lightZ: -1.41, lightB: 3.32, ambient: 0, lightCol: '#ffffff', skyCol: '#ffffff', lstrobe: 'free', lsrand: 0.57, lsduty: 0.56, flcount: 2, flmove: 'dart', flint: 3.93, flreach: 2.4, flflicker: 1, flstrobe: 'free', flsrand: 1, flforce: 'push', flfstr: 1.34, flfsize: 0.065, fl1: '#831100', fl2: '#b51a00', airkey: 0.71, shafts: 0.76, shaftkey: 1.38, aniso: 0.8, rim: 0.36, freshCol: '#919191', oldCol: '#919191', rimCol: '#a8a8a8', bgCol: '#050505', spin: 1 }, 7],
    ['Dust · Constellation', 'A web of glowing links strung between a few thousand marks in a slow cloud of fine dust.', { nmarks: 2500, nlpn: 5, nreach: 0.22, nbr: 0.7, pSize: 0.3, pMode: 1, amount: 0.1, every: 3, blast: 1, kick: 0.3, life: 16, lifeVar: 0.3, follow: 1, turb: 0.4, lightB: 1.6, freshCol: '#eaf2ff', oldCol: '#8fa3d8', skyCol: '#3a4aa0', rimCol: '#a9c4ff', rgbsplit: 0.4, bloom: 0.4, spin: 0.03 }, 6],
    ['Dust · Cinder web', 'Cinder with a web strung through it: twenty thousand marks joined by links. This one flashes.', { every: 1.6, burstT: 0.88, size: 0.034, amount: 0.16, blast: 8.1, kick: 3.78, spread: 0.9, wander: 0.365, pSize: 0.2, streak: 0.03, rgbsplit: 1.25, fn1type: 'swirl', nmarks: 20000, nbr: 0.605, lightAngle: 70, lightZ: -1.41, lightB: 3.32, ambient: 0, lightCol: '#ffffff', skyCol: '#ffffff', lstrobe: 'free', lsrand: 0.57, lsduty: 0.56, flcount: 2, flmove: 'dart', flint: 3.93, flreach: 2.4, flsize: 0.4, flflicker: 1, flsrand: 1, flforce: 'push', flfstr: 1.34, flfsize: 0.065, fl1: '#831100', fl2: '#b51a00', airhaze: 0.954, airkey: 0.71, shafts: 0.32, shaftkey: 0.4, shaftlen: 0.22, aniso: 0.8, rim: 0.36, freshCol: '#919191', oldCol: '#919191', rimCol: '#a8a8a8', bgCol: '#050505', spin: 1 }, 7],
    ['Smoke · Storm cell', 'Half smoke, half particles, with a network of marks through it; four pale lights dart inside and flash like lightning. This one flashes.', { smoke: 0.49, nmarks: 20000, nbr: 1, nreach: 1.475, lightAngle: 167, lightB: 1.4, ambient: 0, flcount: 4, flmove: 'dart', flspeed: 2.69, flreach: 2.29, flsize: 0.32, flstrobe: 'free', flsrand: 1, fl1: '#caf0fe', fl2: '#caf0fe', coreI: 4.93, corefollow: 'pointer', airhaze: 0.095, spin: 1 }, 6],
    ['Smoke · Backlit', 'The light is behind the smoke: dark cores with glowing warm edges.', { smoke: 1, lit: 0.2, every: 6, turb: 0.4, life: 10, lifeSoft: 0.5, rim: 1.2, vignette: 0.4, lightZ: -0.9, lightB: 3, aniso: 0.7, ambient: 0.2, lightAngle: 70, swell: 0.7, cool: 0.22, edgeDark: 0.45, shadow: 4, multi: 1.1, amount: 0.0572 }, 5],
    ['Smoke · Furnace', 'Hot and fast: frequent puffs that glow hard and burn off quickly.', { smoke: 1, lit: 0.5, aimVar: 1, every: 1.8, turb: 0.8, life: 4, lifeSoft: 0.5, rim: 0.7, vignette: 0.4, burstT: 0.3, blast: 2, kick: 1.2, rise: 0.08, bloom: 0.7, swell: 0.7, cool: 0.8, edgeDark: 0.45, swirl: 14, glow: 1.6, tint: 1, oldCol: '#4a2416', warmCol: '#ff4a10', glowCol: '#ff8a3a', amount: 0.0686 }, 5],
    ['Smoke · Steam', 'White and bright: throws light forward, no colour in its depths.', { smoke: 1, lit: 0.6, every: 6, turb: 0.4, life: 10, lifeSoft: 0.5, rim: 0.7, vignette: 0.4, aniso: 0.6, freshCol: '#ffffff', oldCol: '#dfe6ee', lightCol: '#ffffff', skyCol: '#6f8fc0', ambient: 0.22, swell: 0.7, cool: 0.1, soot: 0, multi: 1.4, tint: 0.1, glow: 0, shadow: 6, amount: 0.0572 }, 5],
    ['Smoke · Soot', 'Black oil smoke: it swallows the light and shows mostly by what it hides.', { smoke: 1, lit: 2.4, every: 6, turb: 0.4, life: 10, lifeSoft: 0.5, rim: 0.05, vignette: 0.4, aniso: 0.1, lightB: 4, ambient: 0.25, freshCol: '#ffe2c4', oldCol: '#3a3230', bgCol: '#0b0c10', swell: 0.7, cool: 0.7, edgeDark: 0.6, soot: 0.86, multi: 0.3, tint: 0.4, glow: 0.5, amount: 0.0572, smThick: 6 }, 5],
    ['Smoke · Nebula', 'Iridescent: colours slide through the smoke, lit from inside by floating lights that stir it.', { smoke: 1, lit: 0.35, every: 4, turb: 0.4, life: 12, lifeSoft: 0.5, rim: 0.7, vignette: 0.4, iri: 0.8, aniso: 0.5, lightB: 1.2, ambient: 0.12, airhaze: 0.894, flcount: 4, flmove: 'orbit', flint: 3, flforce: 'swirl', flfstr: 1.2, freshCol: '#ffffff', oldCol: '#b9a8d8', rimCol: '#b48cff', skyCol: '#5a4aa8', swell: 0.7, cool: 0.22, edgeDark: 0.45, iriScale: 0.9, multi: 1.2, tint: 0.2, amount: 0.0572 }, 5],
    ['Smoke · Slow giant', 'One large cloud that takes its time and hangs in the air.', { smoke: 1, lit: 0.9, every: 12, turb: 0.3, life: 24, lifeSoft: 0.5, rim: 0.7, vignette: 0.4, burstT: 1.2, size: 0.1, blast: 1.8, kick: 0.3, swell: 1, cool: 0.12, edgeDark: 0.45, ragScale: 1.8, turbScale: 4, swirl: 7, velFade: 0.5, shadowLen: 0.5, amount: 0.25 }, 5],
    ['Smoke · Ink', 'Cold and slow: grey-blue smoke with no warmth, like ink let into water.', { smoke: 1, lit: 0.5, aimVar: 1, every: 7, turb: 0.3, life: 20, lifeSoft: 0.5, rim: 1.2, vignette: 0.4, blast: 1, kick: 0.5, rise: -0.03, lightB: 2.2, ambient: 0.3, freshCol: '#e8f0ff', oldCol: '#5a6f96', lightCol: '#eef4ff', skyCol: '#35508a', rimCol: '#9cc0ff', swell: 0.6, cool: 0.12, edgeDark: 0.45, swirl: 12, velFade: 0.8, tint: 0, aniso: 0, glow: 0, shadow: 5, amount: 0.0572 }, 5],
  ];
  const presets = [], after = {};
  LOOKS.forEach(([name, desc, v, lc]) => { presets.push({ name, desc, values: turn(v) }); after[name] = { lcount: lc, pmode: 1, pstr: 1, prad: 0.45, zoom: r2((v.zoom || DEF.zoom) / 1.1 * (v.smoke > 0.6 ? 1.39 : 1.3)) }; });
  after['Dust · Devil'].cty = 1;                                          // the column rises from the middle: look up at it
  let done = false;                                                         // marks become MARKS indices once network.js is loaded (first use, in app.js)
  const fin = () => { if (done) return; done = true; presets.forEach((p) => { const m = p.values.nmarks; if (m && typeof m === 'object') p.values.nmarks = markIndex(m.marks); }); };
  return { get presets() { fin(); return presets; }, after, turn };
})();
