'use strict';
/* Black Cube, the broken ground (Floor › Ground): the Neon Field's mud, craters, pools and rubble, laid round the cube. Taken over from experiments/neon-field/src/ground.js
   and fitted to this scene; a change that both should have goes into both.
   Here everything is in metres, the cube is uGk.x of them across (Floor › The cube is), and the ground stands still while a field of cubes flies over it: so a place in
   the scene times uGk.x, less uGk.y along z, is a place on the land.
     the land    a height for every spot: big mounds (a coarse picture, 96 m) + clods, craters and stones (a fine one, 14 m, laid two ways round), hollowed out under
                 every cube. The same sum is worked out in the shaders (LAND in shaders.js) and here (LANDS.at): change both together.
     the pieces  slabs, chunks, timber, sandbags, sheet iron, rods and wire: a few shapes drawn many times, thrown square by square from numbers
     the water   always lies at height 0, where the flat floor is; Standing water moves the land up or down instead
     gravity     rocks that come loose, lie a moment and fly off (FLY), each found from its number and a clock; larger pieces hover (BIT). Over the flat floor only the rocks are drawn.
   Each frame: the land (distance, normal, stuff) -> the same upside down for the pools; EARTH in shaders.js then lights it. Now and then: the land and its pieces from
   above -> HORIZON (how high the land stands in every direction), so that every light throws soft shadows. */
Cube.createGround = (() => {
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform vec3 uCam, uRight, uUp, uFwd, uLens;     // the camera, in metres on the land; half the picture's width and height at a distance of 1, and how far its middle is moved aside
`;
const LAND = Cube.LAND, PACK = Cube.PACK;
const VIEW = `
uniform int uWay; uniform vec4 uMapAt;              // the map's corner and size
vec4 seenAt(vec3 p) {
  if (uWay == 2) return vec4((p.xz - uMapAt.xy) / uMapAt.zw * 2.0 - 1.0, 0.0 - clamp(p.y * .1, -.99, .99), 1.0);
  vec3 q = vec3(p.x, uWay == 1 ? -p.y : p.y, p.z) - uCam; float z = dot(q, uFwd);
  return vec4(dot(q, uRight) / uLens.x + uLens.z * z, dot(q, uUp) / uLens.y, z * 1.0003 - .06, z);
}`;
const LAND_V = HEAD + LAND + VIEW + `
layout(location = 0) in vec2 p; uniform vec4 uRing4; uniform float uHalf, uLod; out vec3 vP; out vec2 vG;     // uRing4: middle x, z, size of a square
void main() {
  vec2 g = p; vG = p / uHalf; float m = clamp((max(abs(vG.x), abs(vG.y)) - .76) / .2, 0.0, 1.0); g -= mod(g, 2.0) * m;
  vec2 w = uRing4.xy + g * uRing4.z; vec4 s; vec3 h = land(w, max(uLod + m, 0.0), s); vP = vec3(w.x, h.x, w.y); gl_Position = seenAt(vP);
}`;
const LAND_F = HEAD + LAND + PACK + `
in vec3 vP; in vec2 vG; uniform vec4 uHole; uniform int uWay; uniform sampler2D tGround; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
void main() {
  if (all(lessThan(abs(vP.xz - uHole.xy), uHole.zw)) || (uWay == 1 && vP.y < -.01)) discard;
  float t = distance(vP, vec3(uCam.x, uCam.y, uCam.z)); if (uWay == 1) { o0 = vec4(distance(vec3(vP.x, -vP.y, vP.z), uCam), 0.0, 0.0, 1.0); o1 = vec4(0.0); return; }
  vec4 s; vec3 h = landG(vP.xz, dFdx(vP.xz), dFdy(vP.xz), s); vec4 g = texture(tGround, vP.xz * .83), f = texture(tGround, vP.zx * 2.9 + .2);
  vec2 e = h.yz + (g.rg - .5) * .5 + (f.rg - .5) * .7 * (1.0 - .5 * s.a);
  o0 = vec4(t, packN(normalize(vec3(-e.x, 1.0, -e.y))), s.r * (.65 + .7 * f.a * g.a)); o1 = vec4(s.b * (.75 + .5 * g.a), s.g, s.a * .5, vP.y);
}`;
const MAP_F = HEAD + LAND + `
in vec2 vUv; uniform vec4 uMapAt; out vec4 o; void main() { vec4 s; float h = land(uMapAt.xy + vUv * uMapAt.zw, 1.5, s).x; o = vec4(h, 0.0, 0.0, 1.0); gl_FragDepth = .5 - clamp(h * .1, -.99, .99) * .5; }`;
const TURN = `vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec4 mulQ(vec4 a, vec4 b) { return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
`;
// rocks that fall upward. Each comes out of the ground, lies, trembles, lifts off slowly, gathers speed and is gone; then it is another rock somewhere else.
const FLY_V = HEAD + LAND + VIEW + `
layout(location = 0) in vec3 p; layout(location = 6) in vec3 nrm; uniform vec3 uMid; uniform int uFrom; uniform vec4 uFly, uFly2; out vec3 vP, vN, vL, vM; flat out vec4 vQ; flat out vec2 vK;   // uFly: clock, how high, size, tumbling; uFly2: how long they lie, how far they are seen, how far they stray
` + TURN + `
vec3 dice(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return vec3(v) / 4294967295.0; }
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vP = vN = vL = vM = vec3(0.0); vQ = vec4(0.0, 0.0, 0.0, 1.0); vK = vec2(0.0);
  uint id = uint(gl_InstanceID + uFrom); vec3 h = dice(uvec3(id, 7, 11)); float fly = mix(5.0, 12.0, h.y), lie = 1.0 + uFly2.x * (.5 + h.z), q = uFly.x / (fly + lie) + h.x * 7.0, a = fract(q) * (fly + lie); uint n = uint(int(floor(q)) + 100000);
  vec3 g = dice(uvec3(id, n, 12)), k = dice(uvec3(id, n, 13)), m = dice(uvec3(id, n, 14)); float B = uFly2.y * 2.0; vec2 mid = uMid.xz, w = g.xy * B; w += B * floor((mid - w) / B + .5);
  float r = uFly.z * (.012 + .045 * k.x * k.x + .13 * pow(k.x, 12.0)), b = max(a - lie, 0.0) / fly; vec4 s; float base = max(land(w, 1.0, s).x, -r * .5);
  vec3 at = vec3(w.x, base + r * (-.7 + .95 * smoothstep(0.0, .9, a)), w.y);
  at += vec3(sin(a * 71.0 + g.z * 9.0), 0.0, cos(a * 63.0 + k.y * 9.0)) * r * .05 * smoothstep(lie - .7, lie, a) * (1.0 - smoothstep(0.0, .06, b));
  at.y += uFly.y * (.6 + .8 * k.y) * b * b * (.4 + .6 * b); float sw = b * b * uFly2.z; at.xz += (m.xy - .5) * 3.4 * sw + vec2(sin(b * 7.0 + m.z * 6.3), cos(b * 6.0 + k.z * 6.3)) * .3 * sw;
  float z = distance(at, uCam), big = r / z * .5 / uLens.y, e = smoothstep(.3, 1.0, z) * (1.0 - smoothstep(.045, .10, big)) * (1.0 - smoothstep(.9, 1.0, b)) * smoothstep(.0006, .0012, big) * smoothstep(uUnder, uUnder * 1.15, length(toCube(w))); e *= smoothstep(uFly2.y, uFly2.y * .9, max(abs(w.x - mid.x), abs(w.y - mid.y))); if (e <= 0.0) return;
  float an = g.z * 6.28 + uFly.w * (m.z - .5) * 9.0 * b * b * (1.0 + b) * fly * .2; vec3 ax = normalize(m - .5 + vec3(.001)); vQ = mulQ(vec4(ax * sin(an * .5), cos(an * .5)), normalize(vec4(g - .5, k.z)));
  vec3 z3 = r * 2.0 * vec3(1.0, .55 + .4 * m.x, .65 + .35 * m.y); vL = p * z3; vM = nrm; vK = vec2(.3 + .55 * k.z, 0.0); vP = at + turn(vQ, vL * e); vN = turn(vQ, normalize(nrm / z3)); gl_Position = seenAt(vP);
}`;
// the loose pieces. iA: place, how pale; iB: how it lies (a quaternion); iC: size, stuff (whole part: 0 stone, 1 timber, 2 cloth, 3 iron)
const BIT_V = HEAD + VIEW + `
layout(location = 0) in vec3 p; layout(location = 6) in vec3 nrm; layout(location = 1) in vec4 iA; layout(location = 2) in vec4 iB; layout(location = 3) in vec4 iC; uniform vec3 uMid; uniform float uReach; uniform vec4 uHover; out vec3 vP, vN, vL, vM; flat out vec4 vQ; flat out vec2 vK;   // uHover: how many pieces hover, the clock, how high, a leap
` + TURN + `
void main() {
  float d = distance(iA.xyz, uCam), big = max(iC.x, max(iC.y, iC.z)), k = smoothstep(uReach, uReach * .85, length(iA.xz - uMid.xz)) * smoothstep(.004, .008, big / d * .5 / uLens.y) * smoothstep(.5, 1.1, d / big); if (uWay == 2) k = 1.0;
  vec3 up = vec3(0.0); vec4 Q = iB; float kind = floor(iC.w + .01);
  if (uHover.x > 0.0 && kind != 2.0 && !(kind == 3.0 && abs(iC.y - .75) < .01)) {        // sandbags and wire stay where they are
    vec3 h = fract(vec3(iA.w * 413.7 + iA.x * 7.31, iA.w * 97.3 + iA.z * 3.17, iA.w * 711.9)); float e = smoothstep(h.x, h.x + .2, uHover.x * 1.2);
    if (e > 0.0) { if (uWay == 2) k = 0.0; up = vec3(.12 * sin(uHover.y * .31 + h.z * 40.0), (.25 + h.y * h.y * 1.6) * uHover.z * (1.0 + uHover.w * .18) + .10 * sin(uHover.y * (.4 + .3 * h.z) + h.x * 50.0) + big * .3, .12 * cos(uHover.y * .27 + h.y * 40.0)) * e;
      float w = e * ((h.z - .5) * 1.4 + (h.y - .5) * uHover.y * .22); vec3 ax = normalize(h - .5 + vec3(.01, .3, .02)); Q = mulQ(vec4(ax * sin(w * .5), cos(w * .5)), iB); }
  }
  vL = p * iC.xyz; vM = nrm; vQ = Q; vK = vec2(iA.w, iC.w); vP = iA.xyz + up + turn(Q, vL * k); vN = turn(Q, normalize(nrm / max(iC.xyz, 1e-3)));
  gl_Position = k > 0.0 ? seenAt(vP) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
const BIT_F = HEAD + LAND + PACK + `
in vec3 vP, vN, vL, vM; flat in vec4 vQ; flat in vec2 vK; uniform int uWay; uniform sampler2D tGround; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
` + TURN + `
void main() {
  if (uWay == 2) { o0 = vec4(vP.y, 0.0, 0.0, 1.0); o1 = vec4(0.0); return; }
  if (uWay == 1) { if (vP.y < -.01) discard; o0 = vec4(distance(vec3(vP.x, -vP.y, vP.z), uCam), 0.0, 0.0, 1.0); o1 = vec4(0.0); return; }
  vec3 N = normalize(vN), a = abs(vM), T, B; vec2 uv; if (a.y > a.x && a.y > a.z) { uv = vL.xz; T = vec3(1, 0, 0); B = vec3(0, 0, 1); } else if (a.z > a.x) { uv = vL.xy; T = vec3(1, 0, 0); B = vec3(0, 1, 0); } else { uv = vL.zy; T = vec3(0, 0, 1); B = vec3(0, 1, 0); }
  float kind = floor(vK.y + .01), at = vK.x * 17.0; vec4 g, f; float pale = vK.x, gloss = .5, rough = .6;
  if (kind == 1.0) { g = texture(tGround, vec2(uv.x * .09, uv.y * 1.7) + at); f = texture(tGround, vec2(uv.x * .5, uv.y * 6.0) + at); pale *= .5 + .9 * f.a; gloss = .45; g.r = .5; f.r = .5; }
  else if (kind == 2.0) { g = texture(tGround, uv * .8 + at); f = texture(tGround, uv * 3.5 + at); pale *= .8 + .4 * g.a; gloss = .55; rough = .9; }
  else if (kind == 3.0) { g = texture(tGround, uv * .5 + at); f = texture(tGround, uv * 2.0 + at); pale *= .4 + 1.0 * f.b; gloss = .85; rough = .3; }
  else { g = texture(tGround, uv * .55 + at); f = texture(tGround, uv * 2.6 + at); pale *= .6 + .8 * g.b; gloss = .35 + .3 * g.a; rough = .7; }
  N = normalize(N - (turn(vQ, T) * ((g.r - .5) * .6 + (f.r - .5) * .5) + turn(vQ, B) * ((g.g - .5) * .6 + (f.g - .5) * .5)) * rough);
  vec4 s; float over = vP.y - land(vP.xz, 2.0, s).x, mud = clamp(1.0 - over / (.05 + .22 * g.a), 0.0, 1.0); pale = mix(pale, s.r * .6, mud * .8);
  o0 = vec4(distance(vP, uCam), packN(N), pale); o1 = vec4(mix(gloss, .7, mud * .6), .5 - .35 * clamp(1.0 - over / .12, 0.0, 1.0), kind == 1.0 ? .8 : kind == 3.0 ? 1.0 : .5, vP.y);
}`;
// how high the land stands all round: the steepest slope in eight directions, kept as five numbers that give it for any direction
const HORIZON = HEAD + `
in vec2 vUv; uniform sampler2D uMap; uniform vec4 uMapAt; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
void main() {
  float h = texture(uMap, vUv).r; vec3 A = vec3(0.0); vec2 B = vec2(0.0); float ao = 0.0;
  for (int i = 0; i < 8; i++) { float w = float(i) * .7853982; vec2 d = vec2(cos(w), sin(w)); float s = 0.0, r = .07;
    for (int j = 0; j < 12; j++) { vec2 q = vUv + d * r / uMapAt.zw; if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) break; s = max(s, (texture(uMap, q).r - h - .012) / (r + .02)); r *= 1.44; }
    s = min(s, 3.0); ao += s * s / (1.0 + s * s); A += s * vec3(1.0, 2.0 * d) / 8.0; B += s * vec2(d.x * d.x - d.y * d.y, 2.0 * d.x * d.y) / 4.0; }
  o0 = vec4(A, 1.0 - ao / 8.0); o1 = vec4(B, h, 1.0);
}`;

/** The heights themselves, thrown once. at(x, z, P) = height, slope x, slope z, how heaped; P = [mounds, rubble, lift, off x, off z, the hollow under a cube, from cube to cube (0 = one)]; the same sum as LAND in shaders.js. */
const LANDS = {};
{
  const BN = 256, TN = 1024, BM = 96, TM = 14, st = (q) => q * q * (3 - 2 * q), wrap = (i, n) => ((i % n) + n) % n; let made = null;
  LANDS.make = function () {
    if (made) return made; let sd = 4711; const dice = () => { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return ((sd ^ (sd >>> 15)) >>> 0) % 1e6 / 1e6; };
    const lay = (N, cells, f) => { const L = Float32Array.from({ length: cells * cells }, dice), s = cells / N; for (let y = 0; y < N; y++) { const Y = y * s, j = Y | 0, fy = st(Y - j), j1 = (j + 1) % cells; for (let x = 0; x < N; x++) { const X = x * s, i = X | 0, fx = st(X - i), i1 = (i + 1) % cells; f(x + N * y, (L[i + cells * j] * (1 - fx) + L[i1 + cells * j] * fx) * (1 - fy) + (L[i + cells * j1] * (1 - fx) + L[i1 + cells * j1] * fx) * fy); } } };
    // the mounds
    const bh = new Float32Array(BN * BN), bw = new Float32Array(BN * BN), big = new Float32Array(BN * BN * 4);
    for (const [c, a] of [[7, .7], [17, .75], [33, .62], [59, .3]]) lay(BN, c, (i, v) => { bh[i] += (v - .5) * 1.5 * a; }); for (const [c, a] of [[19, .6], [43, .4]]) lay(BN, c, (i, v) => { bw[i] += v * a; });
    for (let y = 0; y < BN; y++) for (let x = 0; x < BN; x++) { const i = x + BN * y, k = BN / BM / 2; big[i * 4] = bh[i]; big[i * 4 + 1] = (bh[wrap(x + 1, BN) + BN * y] - bh[wrap(x - 1, BN) + BN * y]) * k; big[i * 4 + 2] = (bh[x + BN * wrap(y + 1, BN)] - bh[x + BN * wrap(y - 1, BN)]) * k; big[i * 4 + 3] = bw[i]; }
    // the fine ground: clods, craters, then stones laid into it, large ones first
    const h = new Float32Array(TN * TN), pale = new Float32Array(TN * TN).fill(.3), stone = new Float32Array(TN * TN), px = TN / TM;
    for (const [c, a] of [[7, .20], [13, .15]]) lay(TN, c, (i, v) => { h[i] += (v - .5) * a; }); for (const [c, a] of [[23, .11], [47, .075], [91, .045], [181, .022], [331, .010]]) lay(TN, c, (i, v) => { h[i] += (.5 - Math.abs(v - .5) * 2) * a; });
    lay(TN, 61, (i, v) => { pale[i] += (v - .5) * .3; });
    const over = (cx, cy, r, f) => { const n = Math.ceil(r * px), X = Math.round(cx * px), Y = Math.round(cy * px); for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) f(wrap(X + x, TN) + TN * wrap(Y + y, TN), x / px, y / px); };
    for (let i = 0; i < 9; i++) { const r = .5 + dice() * 1.1, dp = r * .32; over(dice() * TM, dice() * TM, r * 1.7, (q, x, y) => { const d = Math.hypot(x, y) / r; h[q] += d < 1 ? -dp * (1 - d * d) + dp * .3 * d * d : dp * .3 * Math.exp(-(d - 1) * (d - 1) * 9); }); }
    const put = (r, tall, light) => {
      const cx = dice() * TM, cy = dice() * TM, base = h[(Math.floor(cx * px) % TN) + TN * (Math.floor(cy * px) % TN)] - r * .1, n = 4 + Math.floor(dice() * 3), S = [], a0 = dice() * 6.28, sq = .6 + dice() * .4; for (let i = 0; i < n; i++) { const a = a0 + (i + (dice() - .5) * .6) / n * 6.283; S.push([Math.cos(a), Math.sin(a) / sq, .7 + dice() * .3, 1.2 + dice() * 2.6]); }
      const tx = (dice() - .5) * 1.1, ty = (dice() - .5) * 1.1, top = r * tall;
      over(cx, cy, r, (q, x, y) => { let v = top + tx * x + ty * y; for (const s of S) v = Math.min(v, (s[2] * r - x * s[0] - y * s[1]) * s[3]); if (v > 0 && base + v > h[q]) { h[q] = base + v; pale[q] = light; stone[q] = 1; } });
    };
    for (let i = 0; i < 90; i++) put(.16 + dice() * .22, .3 + dice() * .4, .35 + dice() * .5); for (let i = 0; i < 900; i++) put(.05 + dice() * dice() * .14, .35 + dice() * .5, .3 + dice() * .6); for (let i = 0; i < 9000; i++) put(.018 + dice() * .035, .7, .25 + dice() * .65);
    const blur = (s, r) => { const a = new Float32Array(TN * TN), b = new Float32Array(TN * TN), k = 1 / (2 * r + 1); for (let y = 0; y < TN; y++) { let v = 0; for (let x = -r; x <= r; x++) v += s[wrap(x, TN) + TN * y]; for (let x = 0; x < TN; x++) { a[x + TN * y] = v * k; v += s[wrap(x + r + 1, TN) + TN * y] - s[wrap(x - r, TN) + TN * y]; } } for (let x = 0; x < TN; x++) { let v = 0; for (let y = -r; y <= r; y++) v += a[x + TN * wrap(y, TN)]; for (let y = 0; y < TN; y++) { b[x + TN * y] = v * k; v += a[x + TN * wrap(y + r + 1, TN)] - a[x + TN * wrap(y - r, TN)]; } } return b; };
    const b1 = blur(h, 4), b2 = blur(h, 14), tile = new Float32Array(TN * TN * 4), stuff = new Uint8Array(TN * TN * 4);
    for (let y = 0; y < TN; y++) for (let x = 0; x < TN; x++) { const i = x + TN * y, g = px / 2, c = Math.min(1, Math.max(0, .55 + (h[i] - b1[i]) * 7 + (h[i] - b2[i]) * 4)); tile[i * 4] = h[i]; tile[i * 4 + 1] = (h[wrap(x + 1, TN) + TN * y] - h[wrap(x - 1, TN) + TN * y]) * g; tile[i * 4 + 2] = (h[x + TN * wrap(y + 1, TN)] - h[x + TN * wrap(y - 1, TN)]) * g; tile[i * 4 + 3] = 0;
      stuff[i * 4] = 255 * Math.min(1, Math.max(0, pale[i])); stuff[i * 4 + 1] = 255 * c; stuff[i * 4 + 2] = 255 * (stone[i] ? .42 : .95 - c * .35); stuff[i * 4 + 3] = 255 * stone[i]; }
    return (made = { big, tile, stuff, BN, TN });
  };
  const get = (a, N, u, v, c, s) => { u *= N; v *= N; u -= .5; v -= .5; const i = Math.floor(u), j = Math.floor(v); let x = u - i, y = v - j; if (s) { x = x * x * x * (x * (x * 6 - 15) + 10); y = y * y * y * (y * (y * 6 - 15) + 10); } const q = (e, f) => a[(wrap(i + e, N) + N * wrap(j + f, N)) * 4 + c]; return (q(0, 0) * (1 - x) + q(1, 0) * x) * (1 - y) + (q(0, 1) * (1 - x) + q(1, 1) * x) * y; };
  const ss = (a, b, x) => st(Math.min(1, Math.max(0, (x - a) / (b - a))));
  LANDS.at = function (x, z, P, slopes) {
    const { big, tile } = LANDS.make(), X = x + P[3], Z = z + P[4], u = X / BM, v = Z / BM, B = get(big, BN, u, v, 0, 1), k = ss(.44, .56, get(big, BN, u, v, 3, 1)), r = P[1] * (.4 + .8 * ss(-.35, .6, B)), a = X / TM, b = Z / TM;
    const t = (c) => (k < 1 ? get(tile, TN, a, b, c) * (1 - k) : 0), w = (c) => (k > 0 ? get(tile, TN, b + .37, -a + .37, c) * k : 0), o = [P[0] * B + r * (t(0) + w(0)) + P[2], 0, 0, B];
    if (slopes) { o[1] = P[0] * get(big, BN, u, v, 1, 1); o[2] = P[0] * get(big, BN, u, v, 2, 1); }
    if (P[5] > 0) { const s = P[6], q = s > 0 ? [x - s * Math.round(x / s), z - s * Math.round(z / s)] : [x, z], d = Math.max(Math.hypot(...q), 1e-3), e = Math.min(1, Math.max(0, (d / P[5] - .6) / .5)), m = 1 - st(e), low = -.12 - .03 * P[5] + .45 * r * (t(0) + w(0)), g = -6 * e * (1 - e) / (.5 * P[5]) * (low - o[0]) / d;
      if (slopes) { o[1] = o[1] * (1 - m) + g * q[0]; o[2] = o[2] * (1 - m) + g * q[1]; } o[0] += (low - o[0]) * m; }
    return o;     // the slopes of the mounds alone: pieces lie on those
  };
}

/** The shapes of the pieces: [positions and normals (6 numbers a corner)], all about 1 across. */
function groundShapes() {
  let sd = 99; const dice = () => { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return ((sd ^ (sd >>> 15)) >>> 0) % 1e6 / 1e6; };
  const sub = (a, b) => a.map((x, i) => x - b[i]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
  const flat = (o, a, b, c) => { const n = unit(cross(sub(b, a), sub(c, a))); for (const q of [a, b, c]) o.push(...q, ...n); }, quad = (o, a, b, c, d) => { flat(o, a, b, c); flat(o, a, c, d); };
  const ring = (o, A, B) => { for (let i = 0; i < A.length; i++) { const j = (i + 1) % A.length; quad(o, A[i], B[i], B[j], A[j]); } }, cap = (o, A, up) => { const m = A.reduce((s, q) => s.map((x, i) => x + q[i] / A.length), [0, 0, 0]); for (let i = 0; i < A.length; i++) { const j = (i + 1) % A.length; up ? flat(o, m, A[j], A[i]) : flat(o, m, A[i], A[j]); } };
  const slab = (n) => { const o = [], P = [], a0 = dice() * 6; for (let i = 0; i < n; i++) { const a = a0 + (i + (dice() - .5) * .7) / n * 6.283, r = .36 + dice() * .2; P.push([Math.cos(a) * r, Math.sin(a) * r]); if (dice() > .5) { const r2 = r * (.8 + dice() * .15), b = a + .25; P.push([Math.cos(b) * r2, Math.sin(b) * r2]); } }
    const at = (y, k, e) => P.map(([x, z]) => [x * k + (dice() - .5) * e, y + (dice() - .5) * e, z * k + (dice() - .5) * e]), a = at(-.5, .93, .03), b = at(-.2, 1, .04), c = at(.36, .98, .04), d = at(.5, .92, .02); ring(o, a, b); ring(o, b, c); ring(o, c, d); cap(o, d, true); cap(o, a, false); return o; };
  const chunk = (fine = 2) => { const t = (1 + Math.sqrt(5)) / 2, V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(unit), I = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
    const C = Array.from({ length: 9 }, () => [...unit([dice() - .5, dice() - .5, dice() - .5]), .26 + dice() * .16]), at = (q) => { let r = .5; for (const c of C) { const e = q[0] * c[0] + q[1] * c[1] + q[2] * c[2]; if (e > 0) r = Math.min(r, c[3] / e); } return q.map((x) => x * r); }, mid = (a, b) => unit(a.map((x, i) => x + b[i])), o = [];
    const cut = (a, b, c, n) => { if (!n) return flat(o, at(a), at(b), at(c)); const x = mid(a, b), y = mid(b, c), z = mid(c, a); cut(a, x, z, n - 1); cut(x, b, y, n - 1); cut(z, y, c, n - 1); cut(x, y, z, n - 1); }; for (let i = 0; i < 60; i += 3) cut(V[I[i]], V[I[i + 1]], V[I[i + 2]], fine); return o; };
  const plank = (o = [], c = [0, 0, 0], s = [1, 1, 1], torn = .06) => { const N = 6, R = []; for (let i = 0; i <= N; i++) { const x = i / N - .5, e = i === 0 || i === N ? torn : 0, b = Math.sin(i * 1.3) * .03; R.push([[-.5, -.5], [-.5, .5], [.5, .5], [.5, -.5]].map(([y, z]) => [c[0] + (x + (dice() - .5) * 2 * e) * s[0], c[1] + (y * (1 - e) + b) * s[1], c[2] + (z * (1 - e * 2 * dice())) * s[2]])); } for (let i = 0; i < N; i++) ring(o, R[i], R[i + 1]); cap(o, R[0], true); cap(o, R[N], false); return o; };
  const smooth = (nu, nv, f, wrapU) => { const o = [], P = [], e = .01; const at = (u, v) => { const n = unit(cross(sub(f(u, v + e), f(u, v - e)), sub(f(u + e, v), f(u - e, v)))); return [...f(u, v), ...n]; }; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) P.push(at(i / nu, j / nv)); const q = (i, j) => P[i * (nv + 1) + j]; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) o.push(...q(i, j), ...q(i, j + 1), ...q(i + 1, j + 1), ...q(i, j), ...q(i + 1, j + 1), ...q(i + 1, j)); return o; };
  const pw = (x, k) => Math.sign(x) * Math.pow(Math.abs(x), k), bag = () => smooth(18, 16, (u, v) => { const a = (u - .5) * Math.PI * .98, b = v * Math.PI * 2, c = pw(Math.cos(a), .42), tie = .16 * Math.exp(-Math.pow((Math.abs(u - .5) - .43) / .05, 2)), w = 1 + .05 * Math.sin(b * 3 + u * 9) * Math.cos(u * 14); return [pw(Math.sin(a), .8) * .5, pw(Math.sin(b), .8) * .5 * (c - tie) * w - .10 * Math.cos(u * 6.28) * .5, pw(Math.cos(b), .8) * .5 * (c - tie) * w]; });
  const tube = (n, k, r, f) => smooth(n, k, (u, v) => { const e = .004, a = f(u), t = unit(sub(f(u + e), f(u - e))), s = unit(cross(t, Math.abs(t[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), w = cross(s, t), c = Math.cos(v * 6.2832) * r, d = Math.sin(v * 6.2832) * r; return a.map((x, i) => x + s[i] * c + w[i] * d); });
  const sheet = () => { const f = (d) => (u, v) => [(u - .5) * (1 - .06 * Math.sin(v * 5)), .5 * Math.sin(u * 40) * .16 + .5 * Math.pow(v, 3) - .2 * u * u + d, v - .5], a = smooth(48, 6, f(.02)), b = smooth(48, 6, f(-.02)); for (let i = 0; i < b.length; i += 6) { b[i + 3] *= -1; b[i + 4] *= -1; b[i + 5] *= -1; } return a.concat(b); };
  const crate = () => { const o = []; plank(o, [0, -.4, 0], [1, .12, .9]); plank(o, [0, 0, .45], [1, .9, .07]); plank(o, [0, 0, -.45], [1, .9, .07]); const e = []; plank(e, [0, 0, .46], [.9, .9, .05]); plank(e, [0, 0, -.46], [.9, .8, .05]); for (let i = 0; i < e.length; i += 6) o.push(e[i + 2], e[i + 1], -e[i], e[i + 5], e[i + 4], -e[i + 3]); return o; };
  const L = [slab(5), slab(6), slab(7), chunk(), chunk(), plank(), bag(), tube(14, 5, .012, (u) => [u - .5, .16 * Math.sin(u * 4.2) + .05 * Math.sin(u * 13), .1 * Math.sin(u * 5.5)]), sheet(), crate(), tube(150, 4, .008, (u) => [u - .5, .5 * Math.sin(u * 44), .5 * Math.cos(u * 44)]), chunk(1), chunk(1), chunk(1)];                                       // the last three are the rocks that fly
  return L;
}
const SHAPE = { slab: [0, 1, 2], chunk: [3, 4], plank: [5], bag: [6], rod: [7], sheet: [8], crate: [9], wire: [10] };

/** Throws the pieces round (x, z). kept: the squares thrown before with the same settings, so going on costs only the new ones. V: the panel's values, P: the land's numbers, under: no pieces nearer than this to the middle of a cube. Returns { data (12 numbers each), runs: [[shape, first, how many]] }. */
function throwPieces(V, P, seed, x, z, reach, share, under, kept = new Map()) {
  const wide = reach, back = reach;
  const all = []; let L; const C = 3, amt = V.debris * share, at = (a, b, s) => LANDS.at(a, b, P, s);
  const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]], axis = (a, b, c, w) => { const l = Math.hypot(a, b, c) || 1, s = Math.sin(w / 2) / l; return [a * s, b * s, c * s, Math.cos(w / 2)]; };
  const way = (a, b) => { const s = P[6]; return s > 0 ? Math.hypot(a - s * Math.round(a / s), b - s * Math.round(b / s)) : Math.hypot(a, b); }, put = (kind, px, y, pz, q, s, pale, stuff) => { const f = SHAPE[kind], k = f[Math.floor(pale * 997) % f.length]; L[k].push(px, y, pz, pale, ...q, ...s, stuff); };
  /** laid on the ground: turned by yaw, leaning by tilt toward its own side */
  const lay = (kind, px, pz, yaw, tilt, s, pale, stuff, sink = .3) => {
    const r = Math.max(s[0], s[2]) * .5; if (way(px, pz) < under + r * .6) return; const g = at(px, pz, true), q = mul(axis(g[2], 0, -g[1], Math.atan(Math.hypot(g[1], g[2]))), mul(axis(0, 1, 0, yaw), axis(Math.cos(px * 9), 0, Math.sin(px * 9), tilt)));
    put(kind, px, g[0] + s[1] * (.5 - sink) + Math.sin(Math.abs(tilt)) * r * .55, pz, q, s, pale, stuff);
  };
  const x0 = Math.floor((x - wide) / C), x1 = Math.ceil((x + wide) / C), z0 = Math.floor((z - back) / C), z1 = Math.ceil((z + reach) / C);
  const square = (id, make) => { let q = kept.get(id); if (!q) { L = q = Array.from({ length: 11 }, () => []); make(); kept.set(id, q); } all.push(q); };
  for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) if (Math.hypot((i + .5) * C - x, (j + .5) * C - z) < reach) square(i + ',' + j, () => {
    const R = (n) => rnd(i * 131 + n, j, seed * 17 + 3), cx = (i + .5) * C, cz = (j + .5) * C, B = at(cx, cz)[3], heap = Math.min(1, Math.max(0, .35 + B * 1.1 + (R(1) - .5) * .7));
    const n = Math.round(amt * (4 + 26 * heap * heap)), hx = cx + (R(2) - .5) * C, hz = cz + (R(3) - .5) * C;
    for (let k = 0; k < n; k++) {
      const q = (m) => R(10 + k * 9 + m), a = q(0) * 6.283, d = Math.sqrt(q(1)) * C * (.35 + .5 * (1 - heap)), px = hx + Math.cos(a) * d, pz = hz + Math.sin(a) * d, w = q(2) * (V.dstone * 1.0 + V.dwood * .30 + V.diron * .22), size = q(4) * q(4), lean = (q(5) - .5) * (.4 + 1.5 * heap), pale = .25 + q(6) * .6;
      if (w < V.dstone * .52) lay('slab', px, pz, q(3) * 6.28, lean, [.35 + size * 1.2, .06 + q(7) * .12, .3 + size * .9], pale, 0);
      else if (w < V.dstone) lay('chunk', px, pz, q(3) * 6.28, lean, [.18 + size * .75, .15 + size * .5, .18 + size * .6], pale, 0, .5);
      else if (w < V.dstone + V.dwood * .30) lay(q(7) > .93 ? 'crate' : 'plank', px, pz, q(3) * 6.28, lean * .6, q(7) > .93 ? [.95, .34, .5] : [.8 + q(4) * 2.4, .035 + q(8) * .08, .10 + q(8) * .1], pale * .6, 1, .1);
      else lay(q(7) > .45 ? 'rod' : 'sheet', px, pz, q(3) * 6.28, lean * 1.2, q(7) > .45 ? [.7 + q(4) * 1.4, 1, 1] : [.8 + q(4) * .8, .3, 1 + q(8)], pale * .6, 3, q(7) > .45 ? .5 : .3);
    }
  });
  const D = 8; for (let i = Math.floor((x - wide) / D); i <= (x + wide) / D; i++) for (let j = Math.floor((z - back) / D); j <= (z + reach) / D; j++) square('b' + i + ',' + j, () => {   // what people built: walls of sandbags, barricades with wire
    const R = (n) => rnd(i * 57 + n, j * 3, seed * 29 + 11), cx = (i + .2 + R(1) * .6) * D, cz = (j + .2 + R(2) * .6) * D, yaw = (R(3) - .5) * 1.2;
    if (R(4) < V.dbags * .9) {
      const len = 4 + Math.floor(R(5) * 6), rows = 2 + Math.floor(R(6) * 2.6), bend = (R(7) - .5) * .25; for (let r = 0; r < rows; r++) for (let k = 0; k < len - r; k++) { const e = (k - (len - 1) / 2 + r * .5) * .56, a = yaw + bend * e, q = (m) => R(20 + r * 90 + k * 7 + m), px = cx + Math.cos(a) * e + (q(0) - .5) * .06, pz = cz - Math.sin(a) * e + (q(1) - .5) * .08; if (way(px, pz) < under + .4 || q(4) < .12 + r * .1) continue;
        const g = at(px, pz)[0]; put('bag', px, g + .075 + r * .155, pz, mul(axis(0, 1, 0, a + (q(2) - .5) * .3), axis(q(1) - .5, 0, q(3) - .5, (q(5) - .5) * .5)), [.64 + q(3) * .1, .22, .37], .45 + q(6) * .25, 2); }
    } else if (R(4) > 1 - V.dwire * .5 * (1 - V.dbags * .5)) {
      const n = 2 + Math.floor(R(5) * 3); for (let k = 0; k < n; k++) { const e = (k - (n - 1) / 2) * 1.9, px = cx + Math.cos(yaw) * e, pz = cz - Math.sin(yaw) * e, h = 1.0 + R(30 + k) * .7; if (way(px, pz) < under + 1) continue; const g = at(px, pz)[0];
        for (const s of [1, -1]) put('plank', px, g + h * .32, pz, mul(axis(0, 1, 0, yaw + 1.57 + (R(40 + k) - .5) * .5), axis(0, 0, 1, s * (.95 + R(50 + k) * .25))), [h * 1.25, .09, .1], .3 + R(60 + k) * .3, 1);
        if (k < n - 1) { const mx = px + Math.cos(yaw) * .95, mz = pz - Math.sin(yaw) * .95; if (way(mx, mz) < under + 1.2) continue; const m = at(mx, mz)[0]; put('wire', mx, m + .34, mz, axis(0, 1, 0, yaw), [2.1, .75, .75], .5, 3); if (R(70 + k) > .4) put('plank', mx, m + h * .45, mz, mul(axis(0, 1, 0, yaw), axis(0, 0, 1, (R(80 + k) - .5) * .4)), [2.3, .07, .09], .4, 1); } }
    }
  });
  let n = 0; const runs = [], total = all.reduce((s, q) => s + q.reduce((t, l) => t + l.length, 0), 0) / 12, data = new Float32Array(total * 12);
  for (let k = 0; k < 11; k++) { const from = n; for (const q of all) if (q[k].length) { data.set(q[k], n * 12); n += q[k].length / 12; } if (n > from) runs.push([k, from, n - from]); }
  if (kept.size > all.length * 3) kept.clear();
  return { data, runs, n: total };
}

const rnd = (a, b, c) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647 ^ 0x5bd1e995); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };

/** kit: { program, use, put, tex, quad, QUAD, sharp } of engine.js; it gives back draw() and the pictures EARTH and FLOOR read. */
function create(gl, kit, phone) {
  const { program, use, put, tex, quad } = kit, made = LANDS.make(), N = phone ? 112 : 256, LEV = phone ? 7 : 8, FINE = phone ? .06 : .03, MAP = phone ? 512 : 1024, HOR = phone ? 320 : 640, REACH = phone ? 28 : 44, MW = 60, MANY = phone ? 2700 : 12000;
  const G = { land: program(LAND_V, LAND_F), bit: program(BIT_V, BIT_F), fly: program(FLY_V, BIT_F), map: program(kit.QUAD, MAP_F), horizon: program(kit.QUAD, HORIZON) };
  const L = gl.LINEAR, LM = gl.LINEAR_MIPMAP_LINEAR;
  function picture(w, h, inF, type, data, min, wrap) { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, inF, w, h, 0, gl.RGBA, type, data); if (min === LM) { gl.generateMipmap(gl.TEXTURE_2D); kit.sharp(); }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, min === gl.NEAREST ? min : L); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); return t; }
  const big = picture(made.BN, made.BN, gl.RGBA16F, gl.FLOAT, made.big, L, gl.REPEAT), tile = picture(made.TN, made.TN, gl.RGBA16F, gl.FLOAT, made.tile, LM, gl.REPEAT), stuff = picture(made.TN, made.TN, gl.RGBA8, gl.UNSIGNED_BYTE, made.stuff, LM, gl.REPEAT);
  function target(w, h, n, filt, deep) { const f = gl.createFramebuffer(), t = []; for (let i = 0; i < n; i++) t.push(picture(w, h, gl.RGBA16F, gl.HALF_FLOAT, null, filt, gl.CLAMP_TO_EDGE)); gl.bindFramebuffer(gl.FRAMEBUFFER, f); t.forEach((x, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, x, 0)); gl.drawBuffers(t.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    let d = null; if (deep) { d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); } return { f, t, d, w, h }; }
  const drop = o => { if (!o) return; gl.deleteFramebuffer(o.f); o.t.forEach(t => gl.deleteTexture(t)); if (o.d) gl.deleteRenderbuffer(o.d); };
  // the squares of one ring of land
  const net = gl.createVertexArray(); gl.bindVertexArray(net); { const a = new Int16Array((N + 1) * (N + 1) * 2), I = new Uint32Array(N * N * 6); let k = 0; for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) { a[k++] = x - N / 2; a[k++] = y - N / 2; } k = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = x + (N + 1) * y; I[k++] = i; I[k++] = i + 1; I[k++] = i + N + 1; I[k++] = i + 1; I[k++] = i + N + 2; I[k++] = i + N + 1; }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.SHORT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); }
  const S = groundShapes(), first = [], many = []; let all = 0; for (const s of S) { first.push(all); many.push(s.length / 6); all += s.length / 6; } const sv = new Float32Array(all * 6); S.forEach((s, i) => sv.set(s, first[i] * 6));
  const bits = gl.createVertexArray(); gl.bindVertexArray(bits); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, sv, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 3, gl.FLOAT, false, 24, 12);
  const where = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, where); for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribDivisor(1 + i, 1); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 48, i * 16); } gl.bindVertexArray(null);
  const kept = new Map(), map = target(MAP, MAP, 1, L, true), hor = target(HOR, HOR, 2, L); let T = null, pieces = { runs: [] }, key = '', thrown = '', mapKey = '', at = [0, 0, 1, 1], later = false;
  const pics = () => { tex('uBig', big); tex('uTile', tile); tex('uStuff', stuff); }, onto = t => { gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.viewport(0, 0, t.w, t.h); };
  function scene(g, t, way, from) {          // way 0: as seen, 1: upside down for the pools, 2: from above, for the shadows
    const flat = !g.P, clear = () => { gl.clearColor(400, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); }, go = p => { use(p); pics(); kit.grain(); put(g.u); put({ uWay: way, uMapAt: at, uReach: REACH * .96 }); };
    onto(t); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); if (way < 2) clear();
    if (way < 2 && !flat) { go(G.land); gl.bindVertexArray(net); put({ uHalf: N / 2 }); let hole = [0, 0, -1, -1]; const f = g.u.uFwd, l = Math.hypot(f[0], f[2]), ax = l > .05 ? f[0] / l : 0, az = l > .05 ? f[2] / l : 0;
      for (let k = from; k < LEV; k++) { const c = FINE * 2 ** k, half = N / 2 * c, sn = v => Math.round(v / (c * 2)) * c * 2, x = sn(g.u.uCam[0] + ax * half * .4), z = sn(g.u.uCam[2] + az * half * .4); put({ uRing4: [x, z, c, 0], uLod: Math.log2(c / (14 / 1024)), uHole: hole }); gl.drawElements(gl.TRIANGLES, N * N * 6, gl.UNSIGNED_INT, 0); hole = [x, z, half, half]; } }
    if (pieces.n && !flat) { go(G.bit); gl.bindVertexArray(bits); gl.bindBuffer(gl.ARRAY_BUFFER, where); for (const [k, o, n] of pieces.runs) { if (way && (k === 7 || k === 10)) continue; for (let i = 0; i < 3; i++) gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 48, o * 48 + i * 16); gl.drawArraysInstanced(gl.TRIANGLES, first[k], many[k], n); } }
    if (way < 2 && g.rocks > 0) { go(G.fly); gl.bindVertexArray(bits); for (let i = 1; i < 4; i++) gl.disableVertexAttribArray(i); const n = Math.min(MANY, Math.round(g.rocks * (phone ? 900 : 4000) / (way ? 1.5 : 1)));        // fewer in the mirror: the last ones are missing there
      for (let i = 0; i < 3; i++) { put({ uFrom: i * MANY }); gl.drawArraysInstanced(gl.TRIANGLES, first[11 + i], many[11 + i], Math.ceil(n / 3)); } for (let i = 1; i < 4; i++) gl.enableVertexAttribArray(i); }
    gl.disable(gl.DEPTH_TEST);
  }
  return {
    /** g: { P (the land's numbers, null = only the rocks), V (the panel's values), seed, mid, under, rocks, u (what the shaders want) }, all in metres on the land */
    draw(g, w, h) {
      if (!T || T.w !== w || T.h !== h) { if (T) { drop(T.land); drop(T.mir); } T = { w, h, land: target(w, h, 2, gl.NEAREST, true), mir: target(w >> 1 || 1, h >> 1 || 1, 2, gl.NEAREST, true) }; }
      gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); for (const k of ['tLand0', 'tLand1', 'tPool', 'tHorA', 'tHorB', 'uMap']) tex(k, null);
      if (g.P) {
        const { V, P, seed, mid } = g, C = 3, cx = Math.round(mid[0] / C), cz = Math.round(mid[2] / C), same = [P, seed, g.under, V.debris, V.dstone, V.dwood, V.diron, V.dbags, V.dwire].join(), k = [same, cx, cz].join();
        if (k !== key) { key = k; if (same !== thrown) { thrown = same; kept.clear(); mapKey = ''; } else later = true; pieces = throwPieces(V, P, seed, cx * C, cz * C, REACH, phone ? .6 : 1, g.under, kept); if (pieces.n) { gl.bindBuffer(gl.ARRAY_BUFFER, where); gl.bufferData(gl.ARRAY_BUFFER, pieces.data, gl.DYNAMIC_DRAW); } }
        const q = MW / MAP * 32, mx = Math.round((g.lit[0] - MW / 2) / q) * q, mz = Math.round((g.lit[2] - MW / 2) / q) * q, mk = [mx, mz, V.float].join();
        if (later) later = false;                          // new pieces and new shadows never fall on the same frame
        else if (mapKey !== mk) {
          mapKey = mk; at = [mx, mz, MW, MW]; use(G.map); pics(); put(g.u); put({ uMapAt: at }); onto(map); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.ALWAYS); gl.clear(gl.DEPTH_BUFFER_BIT); quad(); scene(g, map, 2, 0);
          use(G.horizon); tex('uMap', map.t[0]); put({ uMapAt: at }); onto(hor); quad(); tex('uMap', null);
        }
      }
      scene(g, T.land, 0, 0); scene(g, T.mir, 1, 1);
    },
    read() { tex('tLand0', T.land.t[0]); tex('tLand1', T.land.t[1]); tex('tHorA', hor.t[0]); tex('tHorB', hor.t[1]); put({ uMapAt: at }); }, pool() { tex('tLand0', T.land.t[0]); tex('tLand1', T.land.t[1]); tex('tPool', T.mir.t[0]); }, land: pics, count: () => pieces.n || 0,
  };
}
return { create, at: LANDS.at };
})();
