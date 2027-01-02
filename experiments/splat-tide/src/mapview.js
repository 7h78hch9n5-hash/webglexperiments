/* Splat Tide: draws the modern map (map.js) in Splats mode. Three kinds of things, each a few numbers on the graphics card: pieces of line, stations, and boxes of glass. All of it is
   light laid over black, so nothing has to be sorted. Every edge is worked out exactly, and so is how far out of focus it is: there is no noise and no jagged line at any size.

   What happens to a map happens here too: waves, scan and its wake, lasers, lamps, pointer and fading with distance are the engine's own functions. */
'use strict';
(() => {
  const G = SplatTide.MAPGLASS, D = SplatTide.MAPPTS, NAMES = [...G.NAMES, ...D.NAMES, 'uAt', 'uF', 'uR', 'uU', 'uEye', 'uNF', 'uPx', 'uFar', 'uUp', 'uRun', 'uWide', 'uLight', 'uCols', 'uRunC', 'uGlass', 'uGlassB', 'uGlassC', 'uHouseC', 'uDot', 'uPlane', 'uStreet', 'uHides', 'uFlat', 'uHill', 'uLandC', 'uGridN', 'uSheet', 'uHues', 'uNameK'];
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D;
uniform mat4 uView, uProj; uniform vec2 uViewport; uniform float uFocal, uUnit, uTime, uAsm;
//#include copy
//#include wave
uniform vec2 uAt;                     // where this repeat of the map lies
uniform float uPx;                    // how many pixels count as one (on a large canvas lines get as much thicker)
uniform vec2 uFar;                    // how far the map can be seen, how high the camera is
uniform vec4 uUp;                     // the towers: how far they have come up, how high; 1: everything hangs down from its foot, for the mirror
uniform vec4 uRun;                    // lights along the lines: how many, their clock, how long
uniform vec4 uHill;                   // the lie of the land: how much of its height is used; contour lines, light on the slopes; what it means for hiding: 1 hills hide what is behind them
// a corner at view depth d pushed b nearer in the depths only, so that a street is not swallowed by the slope it lies on
float nearer(float w, float d){ float b = min(0.5 + 0.02 * d, 0.3 * d), e = d - b; return w * (uProj[2][2] * -e + uProj[3][2]) / e; }
float mh(float n){ return fract(sin(n * 91.3458) * 47453.5453); }
// how much is left of a thing this far away
float seen(vec3 p){ float d = length(p.xz - uCam.xz), r = uFar.x * (1.0 + 0.5 * smoothstep(80.0, 300.0, uFar.y)); return exp(-pow(d / r, 1.7)) * (1.0 - awayAt(length(p - uCam), false)) * uAsm; }
// each tower comes up at its own moment
float up(float no){ float k = clamp(uUp.x * 1.7 - 0.7 * mh(no * 7.13 + 0.31), 0.0, 1.0); return k * k * (3.0 - 2.0 * k) * uUp.y; }
` + G.HEAD;
  const LINE_VS = HEAD + `
layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; layout(location=2) in vec4 aC; layout(location=3) in vec2 aD;      // aD: how high the land is at both ends
uniform vec4 uSk; uniform vec4 uWide[9]; uniform float uLight[9];      // uSk: the schematic: how many show, its clock, in time with the beat, draws itself
 uniform vec3 uCols[9]; uniform vec4 uStreet;      // uWide: at least so many pixels, so many units; how many of that kind are there. uStreet: how much is seen of the streets close by, and far off
out vec3 vP; out vec4 vL; out float vUp; out vec4 vEven; flat out vec3 vCol; flat out vec4 vHow;
void main(){
  int k = int(aC.x + 0.5); vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1) * 2.0 - 1.0);
  vec3 a = aA.xyz + vec3(uAt.x, 0.0, uAt.y), b = aB.xyz + vec3(uAt.x, 0.0, uAt.y); float rise = aC.w < 0.0 ? 1.0 : up(aC.w); vec2 lift = aD * uHill.x; if (uUp.z > 0.5) rise = -rise; a.y = a.y * rise + lift.x; b.y = b.y * rise + lift.y; rise = abs(rise); vUp = 0.0;
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vP = vec3(0.0); vL = vec4(0.0); vEven = vec4(0.0); vCol = vec3(0.0); vHow = vec4(0.0);
  float light = uLight[k] * aC.y * (aC.w < 0.0 ? 1.0 : smoothstep(0.02, 0.3, rise)); bool runs = uRun.x > 0.0 && k < 3 && aC.z < 1.5 && uLight[k] >= 0.0 && mh(aC.z + 9.4) < uRun.x;      /* (a street that is not seen can still have its light running along) */
  if (uSk.w > 0.5) { float id = aC.z - 1.0, t = uSk.y + (uSk.z > 0.5 ? floor(mh(id * 7.0) * 4.0) * 0.25 : mh(id * 7.0)), n = floor(t); if (mh(id * 3.0 + n * 0.37) > uSk.x) return; } else if (uSk.x > 0.0 && mh(aC.z * 3.0) > uSk.x) return;      /* (the schematic: which of its figures show now) */
  if (light < 0.003 && !runs || mh(aC.z * 17.0 + 4.7) > uWide[k].z) return;
  a = pointerPush(a); b = pointerPush(b);
  vec4 A = uView * vec4(a, 1.0), B = uView * vec4(b, 1.0); float n = -0.12 * uUnit; if (A.z > n && B.z > n) return;
  float s0 = aA.w, s1 = aB.w; if (A.z > n) { float t = (n - A.z) / (B.z - A.z); A = mix(A, B, t); a = mix(a, b, t); s0 = mix(s0, s1, t); lift.x = mix(lift.x, lift.y, t); } else if (B.z > n) { float t = (n - B.z) / (A.z - B.z); B = mix(B, A, t); b = mix(b, a, t); s1 = mix(s1, s0, t); lift.y = mix(lift.y, lift.x, t); }
  vec4 ca = uProj * A, cb = uProj * B; vec2 pa = ca.xy / ca.w * 0.5 * uViewport, pb = cb.xy / cb.w * 0.5 * uViewport, d = pb - pa; float l = length(d); d = l > 1e-4 ? d / l : vec2(1.0, 0.0);
  float depth = mix(-A.z, -B.z, q.x), w = max(uWide[k].x * uPx, uWide[k].y * uFocal / depth), blur = cocPx(depth); if (k == 8 && uSk.x <= 0.0) { if (aC.z < 50.0) w = min(w * aC.z, 9.0 * uPx); else { float r = max((aC.z - 50.0) * uFocal / depth, 1.5 * uPx); blur += r; w = r; } } float dim = min(1.0, w); w = max(w, 1.0);
  float half_ = 0.5 * w + 1.0 + blur, more = 0.5 + blur; vec4 c = mix(ca, cb, q.x); vec2 off = vec2(-d.y, d.x) * q.y * half_ + d * (q.x * 2.0 - 1.0) * more; c.xy += off / (0.5 * uViewport) * c.w;
  vP = mix(a, b, q.x); vUp = mix(lift.x, lift.y, q.x); light *= seen(vP) * dim; if (aC.w < 0.0 && k < 8) light *= mix(1.0, 0.3, smoothstep(50.0, 190.0, distance(vP.xz, uCam.xz)) * (1.0 - smoothstep(25.0, 110.0, uFar.y)));      /* (seen from low down the far lines lie on top of each other) */ if (k < 3) { float d = distance(vP, uCam); light *= mix(uStreet.x, 1.0, smoothstep(6.0, 60.0, d)) * mix(1.0, uStreet.y, smoothstep(40.0, 170.0, d)); } if (light < 0.002 && !(runs && seen(vP) > 0.004)) return; if (uHill.w > 0.5) c.z = nearer(c.w, depth); gl_Position = c;
  vL = vec4(q.y * half_, mix(-more, l + more, q.x), l, mix(s0, s1, q.x)); vCol = uCols[k]; vHow = vec4(w, blur, light, aC.z + float(k) * 10.0);
  vEven = vec4(vL.x, w, blur, vL.y) * c.w;      /* (times w here and back again in the other shader: even on the screen, or a line that gets wider toward you tears along its middle) */
}`;
  const LINE_FS = HEAD + `
in vec3 vP; in vec4 vL; in float vUp; in vec4 vEven; flat in vec3 vCol; flat in vec4 vHow; uniform vec3 uRunC; uniform vec4 uSk; out vec4 o;
// a stripe w wide, seen through a lens that spreads each spot over b pixels to either side
float stripe(float x, float w, float b){ float e = 0.5 + b; return clamp((0.5 * w - x) / (2.0 * e) + 0.5, 0.0, 1.0) * clamp((0.5 * w + x) / (2.0 * e) + 0.5, 0.0, 1.0) * mix(1.0, min(1.0, 4.0 * w / (2.0 * e)), smoothstep(0.0, 1.0, b)); }
void main(){
  vec4 ev = vEven * gl_FragCoord.w; float b = ev.z, k = floor(vHow.w / 10.0), id = vHow.w - k * 10.0, c = stripe(ev.x, ev.y, b); c = b > 0.7 ? c * c * (3.0 - 2.0 * c) : c; float e = 0.5 + b, j = k < 0.5 ? 0.7 : 0.5;      // (the thick ones overlap a little where two pieces meet, or a notch would show)
  c *= clamp(ev.w / (2.0 * e) + j, 0.0, 1.0) * clamp((vL.z - ev.w) / (2.0 * e) + j, 0.0, 1.0);
  float dist = length(vP - uCam); vec3 col = wave(vec3(vP.x, vP.y - vUp, vP.z), vCol, dist) * vHow.z;
  if (uRun.x > 0.0 && id < 1.5 && k < 5.5 && k != 3.0 && k != 4.0) {      // lights that run along: a head and a tail
    float gap = 60.0 + 90.0 * mh(id + 0.7), way = mh(id + 3.1) > 0.5 ? 1.0 : -1.0, x = fract((vL.w * way - uRun.y * (7.0 + 13.0 * mh(id + 1.9))) / gap + mh(id * 5.0)) * gap;
    if (mh(id + 9.4) < uRun.x) col += uRunC * (exp(-(gap - x) / (uRun.z * 6.0)) + exp(-x / 0.25)) * seen(vP) * (k < 0.5 || k > 4.5 ? 1.6 : 1.0);
  }
  if (uSk.w > 0.5) { float i = vHow.w - 81.0, t = fract(uSk.y + (uSk.z > 0.5 ? floor(mh(i * 7.0) * 4.0) * 0.25 : mh(i * 7.0))), g = smoothstep(0.0, 1.0, t / 0.22) * 1.02, head = exp(-abs(g - vL.w) * 26.0) * (1.0 - smoothstep(0.2, 0.26, t)); col *= (step(vL.w, g) + 2.5 * head * step(vL.w, g + 0.01)) * (1.0 - smoothstep(0.5, 0.98, t)); }
  o = vec4(clamp(lightScene(vP, vec3(0.0, 1.0, 0.0), 0.3, col), 0.0, 1.0) * c, 0.0);
}`;
  const DOT_VS = HEAD + `
layout(location=0) in vec4 aA; layout(location=1) in vec3 aB; uniform vec4 uDot;      // light, size, at least so many pixels, how many of the small ones
out vec3 vP; out vec2 vQ; flat out vec4 vHow;
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0; vec3 p = pointerPush(aA.xyz + vec3(uAt.x, 0.02 + aB.z * uHill.x, uAt.y)); gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vP = p; vQ = vec2(0.0); vHow = vec4(0.0);
  float depth = -(uView * vec4(p, 1.0)).z, big = aB.x, px = depth / uFocal; if (depth < 0.1 * uUnit || big < 0.5 && aB.y > uDot.w) return;
  float s = max(aA.w * uDot.y, uDot.z * (big > 0.5 ? 1.75 : 1.0) * uPx * px), light = uDot.x * seen(p); if (light < 0.004) return;
  float b = cocPx(depth) * px, pad = b + 1.5 * px; vec3 at = p + vec3(q.x, 0.0, q.y) * (0.5 * s + pad); gl_Position = uProj * (uView * vec4(at, 1.0)); if (uHill.w > 0.5) gl_Position.z = nearer(gl_Position.w, gl_Position.w); vP = at; vQ = q * (0.5 * s + pad); vHow = vec4(0.5 * s, b, light, (big > 0.5 ? 1.5 : 1.0) * uPx * px);
}`;
  const DOT_FS = HEAD + `
in vec3 vP; in vec2 vQ; flat in vec4 vHow; out vec4 o;
void main(){
  vec2 f = fwidth(vQ); vec2 e = 0.5 * f + vHow.y, a = abs(vQ), w = max(vec2(vHow.w), f); vec2 out_ = clamp((vHow.x - a) / (2.0 * e) + 0.5, 0.0, 1.0), in_ = clamp((vHow.x - w - a) / (2.0 * e) + 0.5, 0.0, 1.0);
  float full_ = out_.x * out_.y, hole = in_.x * in_.y, c = max(full_ - hole, 0.0); vec3 col = lightScene(vP, vec3(0.0, 1.0, 0.0), 0.5, wave(vP, vec3(1.0), length(vP - uCam)) * vHow.z);
  o = vec4(clamp(col, 0.0, 1.0) * c, full_ * 0.9 * min(1.0, vHow.z * 2.0)); }`;
  const BOX_VS = HEAD + `
layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; layout(location=2) in vec3 aC; uniform vec4 uGlass; uniform float uFlat; uniform vec3 uGlassC, uHouseC;      // light, streaks, floors, edges; how much is seen of a house that lies flat on the map
out vec3 vP; out vec3 vQ; flat out float vUp; flat out vec4 vHow; flat out vec3 vN; flat out vec4 vKind; flat out vec3 vTint; flat out vec4 vSpec;      // vSpec: the spectrum: its place in the colours, how far light rises over the roof, how high it starts over the ground; 1: a tower in it
void main(){
  int face = gl_VertexID / 6, c = gl_VertexID % 6; vec2 q = vec2(c == 1 || c == 2 || c == 4 ? 1.0 : -1.0, c == 2 || c == 4 || c == 5 ? 1.0 : -1.0);
  float C = cos(aB.y), S = sin(aB.y), no = aC.x, low = 1.0 - step(1.2, aB.z); vec3 X = vec3(C, 0.0, S), Z = vec3(-S, 0.0, C); float rise = up(no); bool spec = uMcA.w > 0.5 && aC.y < 0.5; float hue = uMcA.w > 0.5 ? hueAt(vec3(aA.x + uAt.x, 0.0, aA.z + uAt.y), no, 0.4) : 0.0, tall = spec ? dance(no, hue) : 1.0, h = aB.z * rise * tall, air = spec ? sprayOf(no, h) : 0.0; vSpec = vec4(hue, air, aA.y * rise * tall, spec ? 1.0 : 0.0);
  vUp = aC.z * uHill.x; vec3 mid = vec3(aA.x + uAt.x, aA.y * rise * tall + vUp, aA.z + uAt.y); gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vP = mid; vQ = vec3(0.0); vHow = vec4(0.0); vN = X; vKind = vec4(0.0); vTint = aC.y > 0.5 ? uHouseC : uGlassC;
  float light = uGlass.x * mix(uFlat, 1.0, smoothstep(0.0, 0.25, rise)) * seen(mid); if (light < 0.004) return;
  vec3 n, u, v = vec3(0.0, 1.0, 0.0), o; float hu, hv = 0.5 * h;
  if (face < 2) { float s = face == 0 ? 1.0 : -1.0; n = X * s; u = Z; hu = aB.x; o = mid + X * s * aA.w + v * hv; } else if (face < 4) { float s = face == 2 ? 1.0 : -1.0; n = Z * s; u = X; hu = aA.w; o = mid + Z * s * aB.x + v * hv; } else { n = v; u = X; v = Z; hu = aA.w; hv = aB.x; o = mid + vec3(0.0, h, 0.0); }
  vec3 eye = uCam - o; float turn = uUp.z > 0.5 ? 1.0 : 0.0; if (turn > 0.5) eye.y = 2.0 * vUp - uCam.y - o.y; if (uMcA.w > 0.5) vTint = mix(hueOf(hue), uHouseC, 0.3) * 0.85; float depth = max(-(uView * vec4(o, 1.0)).z, 0.5), px = depth / uFocal, b = min(cocPx(depth) * px, 6.0), face_ = abs(dot(n, eye)) / length(eye), pad = b + 1.5 * px;
  vec2 k = q * (vec2(hu, hv) + pad); if (face < 4 && q.y > 0.0) k.y += air; vec3 p = pointerPush(o + u * k.x + v * k.y); if (turn > 0.5) p.y = 2.0 * vUp - p.y; gl_Position = uProj * (uView * vec4(p, 1.0)); if (uHill.w > 0.5 && gl_Position.w > 0.3) gl_Position.z = nearer(gl_Position.w, gl_Position.w); vP = p; vQ = vec3(k, (k.y + hv) / max(2.0 * hv, 1e-3)); vHow = vec4(hu, hv, b, light); vN = n;
  // (glass you look along holds more of the light than glass you look straight through)
  vKind = vec4(aB.w * mix(1.0, 1.7, pow(1.0 - face_, 3.0)), no + float(face) * 3.7, face == 4 ? 1.0 : 0.0, aB.z);
}`;
  const BOX_FS = HEAD + `
in vec3 vP; in vec3 vQ; flat in float vUp; flat in vec4 vHow; flat in vec3 vN; flat in vec4 vKind; flat in vec3 vTint; flat in vec4 vSpec; uniform vec4 uGlass, uGlassB; uniform float uHides, uPart; out vec4 o;      // uHides: over 0, it draws nothing but how much of the streets behind it a tower hides. uPart: the towers of the spectrum: 0 only the depths, 1 the front panes, 2 what shines through from behind
float ln(float x, float at, float w, float f){ float s = w + f; return exp(-(x - at) * (x - at) / (s * s)) * w / s; }
float bars(float x, float cell, float w, float seed){ float k = x / cell, i = floor(k); float h = mh(i * 1.37 + seed), g = mh(i * 1.37 + 1.37 + seed), f = fract(k), e = clamp(w / cell, 0.02, 1.0); return mix(mix(h, g, smoothstep(1.0 - e, 1.0, f)), 0.5, smoothstep(0.4, 1.0, w / cell)); }
vec3 deep(vec3 c){ float l = dot(c, vec3(0.3, 0.59, 0.11)); return max(mix(vec3(l), c, 1.5), 0.0); }
// a pane of a tower in the spectrum: glass of two colours that is lit from inside, with threads of light in it, bright where it is cut, and light going up from the roof
void glow(vec2 f, vec2 e, vec2 a, float wide, float cov){
  if (uPart < 0.5) { if (cov < 0.5 || vHow.z > 0.25) discard; o = vec4(0.0); return; }
  float w = f.x + 2.0 * vHow.z, wy = f.y + 2.0 * vHow.z, top = vKind.z, y = vQ.y + vHow.y, H = 2.0 * vHow.y, v = clamp(y / max(H, 0.01), 0.0, 1.0), Y = top > 0.5 ? vSpec.z : vSpec.z + clamp(y, 0.0, H), no = vKind.y, u = vQ.x / max(vHow.x, 0.01), pu = w / max(vHow.x, 0.01);
  vec3 hue = deep(hueOf(hueUp(vSpec.x, Y))), other = deep(hueOf(clamp(hueUp(vSpec.x, Y) + 0.3 * (mh(no * 5.1) > 0.5 ? 1.0 : -1.0), 0.0, 1.0))), pale = mix(hue, vec3(1.0), 0.45), c; vec2 d = max(vHow.xy - a, 0.0);
  float s = bars(vQ.x + 40.0, 1.3, w, no * 13.0) * 0.55 + bars(vQ.x + 40.0, 0.37, w, no * 29.0) * 0.45; s = mix(1.0, 0.3 + 1.9 * s * s * (1.0 + s), uGlass.y);
  float fl = (1.0 - smoothstep(0.06, 0.06 + max(wy, 0.02), abs(fract(y / 0.9 - 0.5) - 0.5) * 0.9)) * (1.0 - smoothstep(0.2, 0.7, wy / 0.9)) * uGlass.z, rim = (exp(-d.x / (0.07 + 0.6 * w)) * 0.8 + exp(-d.x / (0.5 + w)) * 0.3) * uGlass.w, lid = exp(-max(H - y, 0.0) / (0.08 + 0.6 * wy)) * uGlass.w, milk = exp(-Y / 7.0) * (0.35 + uGlassB.x);
  if (top > 0.5) { float ring = exp(-min(d.x, d.y) / (0.1 + 0.6 * w)) * uGlass.w; c = hue * (0.34 + 0.2 * s) + pale * ring * 0.8; }
  else { float at1 = mh(no * 9.0) * 1.5 - 0.75, at2 = mh(no * 4.3) * 1.5 - 0.75, thread = ln(u, at1, 0.05, pu) * 1.3 + ln(u, at2, 0.03, pu) + ln(u, at1 + 0.2, 0.16, pu) * 0.4;
    c = hue * (0.16 + 0.26 * s) * (0.65 + 0.5 * v) + other * 0.32 * smoothstep(-0.3, 1.0, u * (mh(no * 2.7) > 0.5 ? 1.0 : -1.0)) * (0.5 + 0.5 * s) + pale * (thread * (0.35 + 0.5 * v) + rim * (0.4 + 0.5 * v) + lid * 0.75 + fl * 0.14) + mix(hue, vec3(1.0), 0.4) * milk * 0.5; }
  c *= mix(0.75, 1.15, clamp(vKind.x, 0.0, 1.5) / 1.5) * min(uGlass.x, 1.0) * max(uGlass.x, 1.0);
  float k = vSpec.y > 0.0 && top < 0.5 ? max(y - H, 0.0) / vSpec.y : 1.0; vec3 air = mix(hue, other, 0.4) * uSpec.x * exp(-3.4 * k) * (1.0 - min(k, 1.0)) * (0.2 + 0.8 * s * (0.5 + 0.5 * uGlass.y) + 0.5 * exp(-d.x / (0.07 + w))) * wide * 0.3 * (1.0 - cov) * step(0.0, y) * min(uGlass.x, 1.5);
  float dist = length(vP - uCam); vec3 P = vec3(vP.x, vP.y - vUp, vP.z); c = lightScene(vP, vN, 0.7, wave(P, c, dist)) * (1.0 + scanAt(P)) * mix(0.5, 1.0, smoothstep(5.0, 45.0, dist));
  float part = uPart > 1.5 ? (1.0 - uSpec.z) * 0.55 : 1.0; o = vec4(clamp((c * cov + air) * vHow.w / max(uGlass.x, 0.01), 0.0, 1.0) * part, uPart > 1.5 ? 0.0 : cov * uSpec.z * min(1.0, 1.3 * vHow.w / max(uGlass.x, 0.01)));
}
void main(){
  vec2 f = fwidth(vQ.xy), e = 0.5 * f + vHow.z, a = abs(vQ.xy), in_ = clamp((vHow.xy - a) / (2.0 * e) + 0.5, 0.0, 1.0); float cov = in_.x * in_.y; if (vSpec.w > 0.5) { glow(f, e, a, in_.x, cov); return; } if (cov < 0.002) discard; if (uHides > 0.0) { o = vec4(0.0, 0.0, 0.0, uHides * cov * smoothstep(0.0, 0.3, vHow.w) * smoothstep(0.0, 0.5, vKind.x)); return; }
  float w = f.x + 2.0 * vHow.z, top = vKind.z, tall = smoothstep(2.0, 6.0, vKind.w), v = clamp(vQ.z, 0.0, 1.0);
  float s = bars(vQ.x + 40.0, 1.3, w, vKind.y * 13.0) * 0.55 + bars(vQ.x + 40.0, 0.37, w, vKind.y * 29.0) * 0.45; s = mix(1.0, 0.25 + 2.1 * s * s * (1.0 + s), uGlass.y * (1.0 - top) * tall);
  float y = vQ.y + vHow.y, wy = f.y + 2.0 * vHow.z, fl = (1.0 - smoothstep(0.06, 0.06 + max(wy, 0.02), abs(fract(y / 0.9 - 0.5) - 0.5) * 0.9)) * (1.0 - smoothstep(0.2, 0.7, wy / 0.9)); fl *= uGlass.z * (1.0 - top) * tall;
  vec2 d = max(vHow.xy - a, 0.0); float rim = exp(-min(d.x, d.y) / (0.1 + w)) * uGlass.w;
  float g = vKind.x * (0.03 + 0.17 * vKind.x) * s * mix(mix(0.3, 1.25, v), 1.35, top) * mix(1.0, 0.55 + v, tall) + vKind.x * uGlassB.x * (exp(-y / 0.7) * 0.5 + exp(-y / 4.0) * 0.16) * (1.0 - top) + vKind.x * (fl * 0.05 + rim * mix(0.09, 0.16, 1.0 - tall));
  vec3 c = vTint * g + mix(vTint, vec3(1.0), 0.4) * g * g * 1.5;
  if (uMcA.w > 0.5) { vec2 g2 = vQ.xy / vec2(0.2, 0.14), i = floor(g2), q = fract(g2) - 0.5; float h = mh(dot(i, vec2(1.37, 7.91)) + vKind.y * 17.0), fine = clamp(w / 0.16, 0.0, 1.0), lit = step(0.87, h) * (1.0 - smoothstep(0.2, 0.3 + fine, max(abs(q.x), abs(q.y)))); c = c * 0.9 + hueOf(fract(h * 37.0)) * mix(lit * 0.8, 0.085, smoothstep(0.35, 1.0, fine)) * (0.5 + 0.5 * vKind.x); }      // (small lights in all the colours)
  float dist = length(vP - uCam), sc = scanAt(vec3(vP.x, vP.y - vUp, vP.z)); c *= mix(mix(0.55, 0.12, tall), 1.0, smoothstep(4.0, 60.0, dist)); c = wave(vec3(vP.x, vP.y - vUp, vP.z), c, dist); c = lightScene(vP, vN, 1.0, c) * (1.0 + sc);
  o = vec4(clamp(c * vHow.w, 0.0, 1.0) * cov, 0.0);
}`;
  // the ground: next to nothing to see, but the lasers and lamps light it, and it leaves its depths for all that is laid over the picture later
  const VS = `#version 300 es
out vec2 vUv; void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const LAND = HEAD + G.MIRROR + `
uniform vec3 uF, uR, uU; uniform vec4 uPlane; in vec2 vUv; out vec4 o;
void main(){ vec2 q = vUv * 2.0 - 1.0; vec3 D = uF + uR * q.x + uU * q.y; float t = -(uCam.y + uPlane.w) / min(D.y, -1e-6); if (D.y > -1e-5 || uCam.y < 0.05 || t > 2900.0 * uUnit) discard;
  vec3 p = uCam + D * t; vec4 clip = uProj * (uView * vec4(p, 1.0)); gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 0.9999999); float k = seen(p);
  vec3 c = lightScene(p, vec3(0.0, 1.0, 0.0), 1.0, uPlane.rgb * k); o = vec4(max(c - uPlane.rgb * k, 0.0) + uPlane.rgb * k * 0.5 + mirrored(p, vec3(0.0, 1.0, 0.0)) * k, 0.0); }`;

  // the hills: a net over the land. First only its depths, so that a hill hides what is behind it, then what is to be seen of it: contour lines, as on a map, and light on the slopes that face north-west
  const HILL_VS = HEAD + `invariant gl_Position;
layout(location=0) in vec3 aH; uniform vec2 uGridN; out vec3 vP; out vec3 vN; out float vH;      // aH: height, and how steep it is along x and z. uGridN: how many in a row, how far apart
void main(){ int n = int(uGridN.x); float i = float(gl_VertexID % n), j = float(gl_VertexID / n); vec3 p = vec3(uAt.x + i * uGridN.y, aH.x * uHill.x, uAt.y - j * uGridN.y); vH = p.y; vN = vec3(-aH.y * uHill.x, 1.0, -aH.z * uHill.x); vP = pointerPush(p); gl_Position = uProj * (uView * vec4(vP, 1.0)); }`;
  const HILL_FS = HEAD + G.MIRROR + `
in vec3 vP; in vec3 vN; in float vH; uniform vec3 uLandC; uniform vec4 uPlane; out vec4 o;
float level(float v, float px){ float w = max(fwidth(v), 1e-5), d = abs(fract(v) - 0.5); return (1.0 - smoothstep(0.35 * px, 0.35 * px + 1.0, (0.5 - d) / w)) * (1.0 - smoothstep(0.12, 0.45, w)); }      // (0.5 - d: how far off the next whole number)
void main(){ float k = seen(vP); if (k < 0.003) { o = vec4(0.0); return; } vec3 n = normalize(vN); const vec3 L = vec3(-0.61, 0.5, -0.61);
  float s = max(dot(n, L) - L.y, 0.0), b = cocPx(length(vP - uCam)), v = vH / 3.0 + 0.5, line = level(v, uPx) * 0.55 + level((v - 0.5) / 5.0 + 0.5, uPx * 1.6) * 0.6; line /= 1.0 + 0.7 * b;
  vec3 c = uLandC * (uHill.z * (s * 0.95 + 0.0035 * vH) + uHill.y * 0.42 * line), base = uPlane.rgb; c = wave(vec3(vP.x, 0.0, vP.z), c + base, length(vP - uCam)); c = lightScene(vP, n, 1.0, c * k); o = vec4(clamp(max(c - base * k * 0.5, 0.0) + mirrored(vP, n) * k, 0.0, 1.0), 0.0); }`;

  // the names (names.js): one tile a letter. Over what is there: a soft dark edge first, so that a name can be read on top of its street
  const NAME_VS = HEAD + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aR; layout(location=2) in vec3 aT; layout(location=3) in vec4 aG; layout(location=4) in vec3 aL;      // middle, across, up; where in the sheet; colour, light, edge
uniform vec3 uHues[3]; out vec3 vP; out vec2 vG; flat out vec3 vCol; flat out vec3 vHow;
void main(){ vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)); vec3 p = aP + aR * (q.x - 0.5) + aT * (q.y - 0.5); vP = p; vG = aG.xy + aG.zw * vec2(q.x, 1.0 - q.y); vCol = uHues[int(aL.x + 0.5)]; gl_Position = uProj * (uView * vec4(pointerPush(p), 1.0)); float d = gl_Position.w; if (d > 0.3) gl_Position.z = nearer(d, d);
  vHow = vec3(aL.y * seen(aP), aL.z, d > 0.3 ? min(cocPx(d), 1.2 * uPx) : 0.0); }      /* (hardly out of focus: it is there to be read) */`;
  const NAME_FS = HEAD + `
in vec3 vP; in vec2 vG; flat in vec3 vCol; flat in vec3 vHow; uniform sampler2D uSheet; uniform vec2 uNameK; out vec4 o;
void main(){ vec2 t = texture(uSheet, vG, min(log2(1.0 + 1.6 * vHow.z), 5.0) - 0.35).rg; float ink = min(t.r * 1.1, 1.0) * min(vHow.x, 1.0) * min(uNameK.x, 1.0), edge = min(t.g * 1.5, 1.0) * vHow.y * min(vHow.x, 1.0) * uNameK.y; if (max(ink, edge) < 0.003) discard;
  vec3 c = lightScene(vP, vec3(0.0, 1.0, 0.0), 0.6, wave(vP, vCol, length(vP - uCam))) * max(uNameK.x, 1.0); o = vec4(clamp(c, 0.0, 1.0) * ink, max(ink, edge)); }`;
  /* what each part is made of: solid, points or both. In Points mode streets and boxes are the scene's own points, which engine.js draws (`old`), so that gusts, tiles, glow and x-ray work on them; in the spectrum, and in every other case, they come from mappoints.js */
  function partsOf(P) { const pts = P.mode === 1, of = v => !v || v === 'same' ? pts ? 'points' : 'solid' : v, spec = P.mplook === 'spectrum', o = {pts, spec, tow: of(P.mptow), str: of(P.mpstr), sk: of(P.mpskas)}; o.own = pts && !spec; o.old = k => o.own && (k === 1 ? o.str : o.tow) !== 'solid'; o.under = pts && (spec || P.ptlook !== 'xray') && (P.mpmir > 0.001 || o.str !== 'points'); return o; }
  function mapView(gl, {makePass, draw3, eyeTo}) {
    let progs = null; const build = () => { progs = {line: makePass(LINE_VS, LINE_FS, NAMES), dot: makePass(DOT_VS, DOT_FS, NAMES), box: makePass(BOX_VS, BOX_FS, NAMES), land: makePass(VS, LAND, NAMES), hill: makePass(HILL_VS, HILL_FS, NAMES), name: makePass(NAME_VS, NAME_FS, NAMES), linesP: makePass(HEAD + D.LINES, HEAD + D.FS, NAMES), boxesP: makePass(HEAD + D.BOXES, HEAD + D.FS, NAMES)}; };
    const begin = (p, {P, S, c, h, setU}) => { gl.useProgram(p.prog); setU(p.U); const U = p.U, on = P.mprelief > 0.001; gl.uniform3f(U.uBg, 0, 0, 0); gl.uniform1f(U.uPx, Math.max(1, h / 1100)); gl.uniform2f(U.uFar, P.mpfar, c.y); gl.uniform4f(U.uUp, P.mprise === 'fly' && !built(P) ? Math.min(1, (1 - (c.over || 0)) / 0.55) : 1, built(P) ? 1 : P.mptall, flip ? 1 : 0, 0); gl.uniform4f(U.uRun, P.mprun, S.mapT, P.mprunlen, 0); gl.uniform4f(U.uHill, on ? P.mprelief : 0, P.mode === 1 ? 0 : P.mpcont, P.mode === 1 ? 0 : P.mpshade, on && !flip ? 1 : 0); gl.uniform4f(U.uSk, 0, 0, 0, 0); gl.uniform4f(U.uMirK, flip || !view.on ? 0 : P.mpmir, P.mpmirr, P.mpmirp, P.mpmirw); gl.uniform1i(U.uMir, 5);
      gl.uniform4f(U.uMcA, 2 * Math.PI / view.size, S.hueT * 0.12, P.mpcvar, P.mplook === 'spectrum' ? 1 : 0); gl.uniform4f(U.uSpec, P.mpspray, P.mpsprayl, P.mpsolid, 0); gl.uniform4f(U.uMusic, ...(P.mplook === 'spectrum' && P.mpeq > 0 ? G.musicNow(S) : [0, 0, 0]), P.mplook === 'spectrum' ? P.mpeq : 0); gl.uniform3fv(U.uMcC, ['a', 'b', 'c', 'd'].flatMap(k => rgb(P['c_mpc' + k]))); return U; }; let flip = false; const view = {on: false, size: 900};
    const built = P => { const p = partsOf(P); return P.mode === 1 && !p.spec && p.tow === 'points'; };      // (the towers are the ready-made points of Points mode, which always stand at full height)
    const kept = new WeakMap(), rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
    const buffers = scene => { let b = kept.get(scene); if (b) return b; const m = scene.store.map, L = m.land, make = (data, sizes) => { const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); sizes.forEach((s, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); }); const step = sizes.reduce((a, v) => a + v, 0) * 4;
        // (WebGL cannot start at the nth copy, so the pointers are moved there)
        return {vao, buf, draw(mode, verts, from, n) { if (n < 1) return; gl.bindBuffer(gl.ARRAY_BUFFER, buf); let o = from * step; sizes.forEach((s, i) => { gl.vertexAttribPointer(i, s, gl.FLOAT, false, step, o); o += s * 4; }); gl.drawArraysInstanced(mode, 0, verts, n); }}; };
      b = {make, segs: make(m.segs, [4, 4, 4, 2]), dots: make(m.dots, [4, 3]), boxes: make(m.boxes, [4, 4, 3]), now: make(new Float32Array(SplatTide.EVENTS.MOST * SplatTide.EVENTS.STEP), [4, 4, 4, 2])};
      { const N = L.n + 1, D = new Float32Array(N * N * 3), at = (i, j) => L.h[(i + L.n) % L.n + L.n * ((j + L.n) % L.n)]; for (let j = 0, q = 0; j < N; j++) for (let i = 0; i < N; i++) { D[q++] = at(i, j); D[q++] = (at(i + 1, j) - at(i - 1, j)) / 2 / L.cell; D[q++] = (at(i, j - 1) - at(i, j + 1)) / 2 / L.cell; }      // (rows go toward -z)
        const g = L.n / m.cells, idx = new Uint16Array(g * g * 6), vao = gl.createVertexArray(), buf = gl.createBuffer(), ib = gl.createBuffer(); let k = 0; for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) { const a = j * N + i; idx.set([a, a + 1, a + N, a + 1, a + N + 1, a + N], k); k += 6; }
        gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, D, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
        b.land = {vao, buf, ib, N, draw(i, j) { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, (j * g * N + i * g) * 12); gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0); }}; } gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); kept.set(scene, b); return b; };
    /* the same colours in Points mode, where every splat brings its own: written anew into the scene's colours when one was changed (DYES in the order of `of` in map.js; as picked at the start = as built) */
    const DYES = [['c_mpmain', '#ffffff'], ['c_mpline', '#ffffff'], ['c_mpkerb', '#ffffff'], ['c_mptext', '#ffffff'], ['c_mproute', '#4a9dff'], ['c_mpglass', '#3fc3ee'], ['c_mphouse', '#3fc3ee']], BUILT = [[0.92, 0.96, 1], [0.92, 0.96, 1], [0.92, 0.96, 1], [0.92, 0.96, 1], [0.36, 0.66, 1], [0.32, 0.8, 0.98], [0.32, 0.8, 0.98]];
    return {
      dye(scene, P) {
        const m = scene.store.map, now = DYES.map(([k, v]) => String(P[k] || v).toLowerCase()), key = now.join(); if ((m.dyed || DYES.map(d => d[1]).join()) === key) return; m.dyed = key;
        const c = now.map((v, i) => v === DYES[i][1] ? BUILT[i] : rgb(v)), t = scene.store.t2, d = m.dyes, n = scene.store.h; for (let i = 0, q = 0; i < d.length; i += 2, q += 4) { const e = c[d[i]], k = d[i + 1]; t[q] = e[0] * k + 0.5; t[q + 1] = e[1] * k + 0.5; t[q + 2] = e[2] * k + 0.5; }
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, scene.tex[2]); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, t.length / 4 / n, n, gl.RGBA, gl.UNSIGNED_BYTE, t);
      },
      // the names. which: 'flat' those on the land (drawn before the glass, which then shines over them), 'up' those turned to you, 'all'
      names({scene, P, S, c, fovy, w, h, setU}, which) {
        if (!(P.mpnames > 0.001)) return; if (!progs) build(); const q = SplatTide.mapNames(scene, P), {STEP, MOST} = SplatTide.NAMES, D = this.letters || (this.letters = new Float32Array(MOST * STEP)), n = SplatTide.lettersOf(q, scene, P, c, {W: w, H: h, fovy}, which, D, S.clock); if (!n) return;
        let b = this.sheet; if (!b) { b = this.sheet = {vao: gl.createVertexArray(), buf: gl.createBuffer(), tex: gl.createTexture(), of: null}; gl.bindVertexArray(b.vao); gl.bindBuffer(gl.ARRAY_BUFFER, b.buf); gl.bufferData(gl.ARRAY_BUFFER, D.byteLength, gl.DYNAMIC_DRAW); let o = 0; [3, 3, 3, 4, 3].forEach((s, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, STEP * 4, o); gl.vertexAttribDivisor(i, 1); o += s * 4; }); }
        gl.activeTexture(gl.TEXTURE5); const was = gl.getParameter(gl.TEXTURE_BINDING_2D); gl.bindTexture(gl.TEXTURE_2D, b.tex);
        if (b.of !== q.sheet) { b.of = q.sheet; const s = q.sheet, any = gl.getExtension('EXT_texture_filter_anisotropic'); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, s.W, s.H, 0, gl.RG, gl.UNSIGNED_BYTE, s.px); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); if (any) gl.texParameterf(gl.TEXTURE_2D, any.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
        const U = begin(progs.name, {P, S, c, h, setU}); gl.uniform1i(U.uSheet, 5); gl.uniform3fv(U.uHues, [rgb(P.c_mpname), rgb(P.c_mpnwater), rgb(P.c_mpntower)].flat()); gl.bindVertexArray(b.vao); gl.bindBuffer(gl.ARRAY_BUFFER, b.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, n * STEP);
        gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, P.clear ? gl.ONE : gl.ZERO, P.clear ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE); if (which === 'flat' || P.mpnlay === 'flat') gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.disable(gl.CULL_FACE); for (const ink of P.mpnedge > 0 ? [0, 1] : [1]) { gl.uniform2f(U.uNameK, ink * P.mpnames, (1 - ink) * P.mpnedge); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); }      // (all the dark first, or a letter would darken the one before it)
       
        gl.bindTexture(gl.TEXTURE_2D, was); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND); if (P.mode !== 1) gl.disable(gl.DEPTH_TEST);
      },
      /* what is happening in the city (events.js), over whatever is drawn already: also in Points. heads: where a tracker finds them */
      events({scene, P, S, c, h, setU}) {
        S.heads = []; if (!(P.mpev > 0.001)) return; if (!progs) build(); const b = buffers(scene), D = this.room || (this.room = new Float32Array(SplatTide.EVENTS.MOST * SplatTide.EVENTS.STEP)), {n, heads} = SplatTide.cityEvents(scene, P, S, c, D); S.heads = heads; if (!n) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, b.now.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, n * SplatTide.EVENTS.STEP); const U = begin(progs.line, {P, S, c, h, setU}); gl.uniform4f(U.uHill, 1, 0, 0, 1); gl.uniform2f(U.uAt, 0, 0); gl.uniform4f(U.uRun, 0, 0, 1, 0); gl.uniform4f(U.uStreet, 1, 1, 0, 0);
        const nine = (v, last) => [...Array(8).fill(v), last].flat(); gl.uniform4fv(U.uWide, nine([1, 0, 1, 0], [1.7, 0.13, 2, 0])); gl.uniform1fv(U.uLight, nine(1, 1)); gl.uniform3fv(U.uCols, nine([1, 1, 1], rgb(P.c_mpev)));
        gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE, P.clear ? gl.ONE : gl.ZERO, gl.ONE); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.bindVertexArray(b.now.vao); b.now.draw(gl.TRIANGLE_STRIP, 4, 0, n);
        gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND); if (P.mode !== 1) gl.disable(gl.DEPTH_TEST);
      },
      free(scene) { const b = kept.get(scene); if (b) for (const q of Object.values(b)) { if (!q || !q.vao) continue; if (q.tex) { gl.deleteTexture(q.tex); gl.deleteVertexArray(q.vao); continue; } gl.deleteBuffer(q.buf); if (q.ib) gl.deleteBuffer(q.ib); gl.deleteVertexArray(q.vao); } kept.delete(scene); },
      // stage (Points mode): 1 what lies under the scene's own points, 2 what comes over them; 0: all of it
      draw({scene, P, S, c, fovy, w, h, setU, vao, ground}, stage = 0) {
        if (!progs) build();
        const parts = partsOf(P), solid = v => v !== 'points', dotted = v => v !== 'solid', b = buffers(scene), make = b.make, m = scene.store.map, side = rgb(P.c_mpline), kerb = rgb(P.c_mpkerb), text = rgb(P.c_mptext), house = rgb(P.c_mphouse), route = rgb(P.c_mproute), glass = rgb(P.c_mpglass), far = P.mpfar, over = c.over || 0, start = p => begin(p, {P, S, c, h, setU});
        // the squares of ground that are in the picture, whichever repeat of the map they belong to
        const th = Math.tan(fovy / 2), as = w / h, {look: f} = c, fl = Math.hypot(f[0], f[2]) || 1e-6, rx = -f[2] / fl, rz = f[0] / fl, CELL = m.size / m.cells, hilly = P.mprelief > 0.001, peak = hilly ? P.mprelief * m.land.most : 0, R = 0.71 * CELL + 14, ends = far * 1.9 + c.y * 0.6, all = []; const wide = Math.hypot(th * as, th);
        const i0 = Math.floor((c.x - ends) / CELL), i1 = Math.floor((c.x + ends) / CELL), j0 = Math.floor((-c.z - ends) / CELL), j1 = Math.floor((-c.z + ends) / CELL), N = m.cells, mod = v => ((v % N) + N) % N;
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = m.index[mod(i) + N * mod(j)], x = (i + 0.5) * CELL, z = -(j + 0.5) * CELL, dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz); if (d - R > ends) continue;
          const y = 25 + peak / 2 - c.y, along = dx * f[0] + y * f[1] + dz * f[2], r = R + 32 + peak / 2, side = Math.sqrt(Math.max(0, dx * dx + y * y + dz * dz - along * along)); if (along < -r || side > Math.max(0, along) * wide + r * Math.hypot(1, wide)) continue; all.push({q, x: x - q.x, z: z - q.z, d, i: mod(i), j: mod(j), ox: i * CELL, oz: -j * CELL}); }
        gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); const light = () => gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE, P.clear ? gl.ONE : gl.ZERO, gl.ONE);
        const at = (U, e) => gl.uniform2f(U.uAt, e.x, e.z), tick = [[2.3, 0.26], [1.45, 0.12], [1, 0.07], [0.7, 0.04], [0.9, 0.06], [1.6, 0.12], [0.75, 0.04], [0.9, 0.06]], L = P.mplit;
        const lights = [L * P.mptrunk, 0.85 * L * P.mplink, (0.72 + 0.1 * over) * L * P.mpfine, 0.2 * P.mpgrid, 0.6 * P.mpring, 1.1 * P.mproute, 0.85 * P.mptext, parts.spec ? 0 : P.mpglass > 0.001 ? 0.75 * P.mpedge * Math.min(1, P.mpglass) : 0.9 * P.mpedge, 1], share = [1, P.mplinkn, P.mpfinen, 1, 1, 1, 1, 1];
        // (which: 0 all, 1 only what lies on the ground, 2 the rest. A kind with light -1 is left out)
        const ours = k => stage < 1 || flip ? k === 7 ? solid(parts.tow) : solid(parts.str) : k === 7 ? stage === 2 && solid(parts.tow) : stage === 1 && solid(parts.str);      // (the edges belong to the towers, all other lines to the streets)
        const lines = which => { if (![0, 7].some(ours)) return; light(); const U = start(progs.line); gl.uniform4fv(U.uWide, [...tick, [1, 0]].flatMap(([a, v], i) => [a * P.mpw, v * (i > 5 ? 1 : P.mpw), i < 8 && !ours(i) || which && (i < 4) !== (which === 1) ? -1 : i > 7 || share[i] >= 1 ? 2 : share[i] || -1, 0])); gl.uniform1fv(U.uLight, lights); gl.uniform4f(U.uStreet, P.mpnear, P.mpaway, 0, 0);
          gl.uniform3fv(U.uCols, [rgb(P.c_mpmain), side, kerb, text, text, route, text, glass.map(v => v * 0.75 + 0.25), text].flat()); gl.uniform3fv(U.uRunC, rgb(P.c_mprun)); gl.bindVertexArray(b.segs.vao); for (const e of all) { at(U, e); b.segs.draw(gl.TRIANGLE_STRIP, 4, e.q.s, which === 2 || e.d > far * 1.5 && c.y < 120 ? e.q.main : e.q.segs); } };
        const beads = (kind, prog, more, k = 1) => { const d = b['pts' + kind] || (b['pts' + kind] = D.make(gl, m, kind)), U = start(prog), big = Math.max(1, h / 1100), foc = h / (2 * Math.tan(fovy / 2)), few = (flip ? 0.25 : 1) * (matchMedia('(pointer:coarse)').matches ? 0.4 : 1) * {boxes: 3, towers: 15, houses: 3, lines: 3, sketch: 2}[kind]; gl.uniform4f(U.uPtA, foc / (4.2 * big) * P.mpptn * few, 1.25 * P.mppts * (flip ? 2 : 1), 0.03 * P.mppts, P.mpptl); gl.uniform4f(U.uPtB, 1.3 * k * P.mpptb, 0, 0, 0); more(U); light(); D.draw(gl, U, d, {c, f, wide, ends, rate: foc / (4.2 * big) * P.mpptn * few, high: 70 * Math.max(1, P.mptall) + peak}); };
        // streets and all other lines as points. air: only what stands up (for the mirror)
        const linesP = air => { const on = k => k === 7 ? !parts.spec && dotted(parts.tow) && !(flip && solid(parts.tow)) && (flip || !parts.old(2)) : dotted(parts.str) && (flip || !parts.own); if (![0, 7].some(on)) return;
          beads('lines', progs.linesP, U => { gl.uniform4fv(U.uWide, [...tick, [1, 0]].flatMap(([a, v], i) => [a, v * (i > 5 ? 1 : P.mpw), i > 7 || !on(i) || air && i < 4 ? -1 : share[i] >= 1 ? 2 : share[i] || -1, 0])); gl.uniform1fv(U.uLight, lights); gl.uniform4f(U.uStreet, P.mpnear, P.mpaway, 0, 0); gl.uniform3fv(U.uCols, [rgb(P.c_mpmain), side, kerb, text, text, route, text, glass.map(v => v * 0.75 + 0.25), text].flat()); gl.uniform3fv(U.uRunC, rgb(P.c_mprun)); }); };
        const boxesP = (low, only, k = 1) => { if (low && P.mplow === 'off') return;      /* low: only the houses; only: only the towers */ if (P.mpglass > 0.001 || P.mpedge > 0.001) beads(low ? 'houses' : only ? 'towers' : 'boxes', progs.boxesP, U => { gl.uniform4f(U.uPtB, (low ? 0.6 : 1.2) * k * P.mpptb, 0, low ? 2 : only || P.mplow === 'off' ? 1 : 0, 0); gl.uniform4f(U.uGlass, Math.max(P.mpglass, 0), P.mpstreak, P.mpfloor, P.mpedge); gl.uniform4f(U.uGlassB, P.mpfoot, 0, 0, 0); gl.uniform1f(U.uFlat, P.mpflat); gl.uniform3fv(U.uGlassC, glass); gl.uniform3fv(U.uHouseC, house); }); };
        const spec = parts.spec;
        const boxes = (veil, low) => { const U = start(progs.box); gl.uniform1f(U.uHides, veil); gl.uniform1f(U.uFlat, veil ? 0 : P.mpflat); gl.uniform4f(U.uGlass, veil ? 1 : P.mpglass, P.mpstreak, P.mpfloor, P.mpedge); gl.uniform4f(U.uGlassB, P.mpfoot, 0, 0, 0); gl.uniform3fv(U.uGlassC, glass); gl.uniform3fv(U.uHouseC, house); gl.bindVertexArray(b.boxes.vao); for (const e of all) { at(U, e); if (low) b.boxes.draw(gl.TRIANGLES, 30, e.q.b + e.q.boxes, P.mplow === 'off' ? 0 : e.q.all - e.q.boxes); else b.boxes.draw(gl.TRIANGLES, 30, e.q.b, P.mplow === 'off' ? e.q.boxes : e.q.all); } };
        // the towers of the spectrum: first how far away the front ones are, then what shines through from behind, then the front ones, which take away what lies behind them
        const glowing = () => { const sets = part => { const U = start(progs.box); gl.uniform1f(U.uHides, 0); gl.uniform1f(U.uPart, part); gl.uniform1f(U.uFlat, P.mpflat); gl.uniform4f(U.uGlass, P.mpglass, P.mpstreak, P.mpfloor, P.mpedge); gl.uniform4f(U.uGlassB, P.mpfoot, 0, 0, 0); gl.uniform3fv(U.uGlassC, glass); gl.uniform3fv(U.uHouseC, house); gl.bindVertexArray(b.boxes.vao); for (const e of all) { at(U, e); b.boxes.draw(gl.TRIANGLES, 30, e.q.b, e.q.boxes); } };
          gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.colorMask(false, false, false, false); sets(0); gl.colorMask(true, true, true, true); gl.depthMask(false);
          light(); gl.depthFunc(gl.GREATER); if (P.mpsolid < 0.99 && solid(parts.tow)) sets(2); gl.depthFunc(gl.LEQUAL); gl.blendFuncSeparate(solid(parts.tow) ? gl.ONE : gl.ZERO, gl.ONE_MINUS_SRC_ALPHA, P.clear ? gl.ONE : gl.ZERO, gl.ONE); sets(1);      // (of points only: it takes away what is behind and gives no light itself)
          if (dotted(parts.tow) && !(flip && solid(parts.tow))) { if (P.mpsolid < 0.99) { gl.depthFunc(gl.GREATER); boxesP(false, true, 0.5 * (1 - P.mpsolid)); } gl.depthFunc(gl.LEQUAL); boxesP(false, true); } light(); };
        // the schematic, in the same way as all other lines
        const sketch = () => { if (!(P.mpsk > 0.001)) return; if (dotted(parts.sk)) beads('sketch', progs.linesP, U => { gl.uniform4f(U.uRun, 0, 0, 1, 0); gl.uniform4f(U.uStreet, 1, 1, 0, 0); gl.uniform4f(U.uSk, Math.max(0.01, P.mpskn), P.mpskhow === 'beat' ? (S.beats || 0) / 4 : S.sketchT / 7, P.mpskhow === 'beat' ? 1 : 0, P.mpskhow === 'still' ? 0 : 1); gl.uniform4fv(U.uWide, Array(9).fill([1, 0, 2, 0]).flat()); gl.uniform1fv(U.uLight, Array(9).fill(0.6 * P.mpsk)); gl.uniform3fv(U.uCols, Array(9).fill(rgb(P.c_mpsk)).flat()); }); if (!solid(parts.sk)) return; const d = b.sketch || (b.sketch = (t => Object.assign(make(t.data, [4, 4, 4, 2]), {index: t.index}))(G.sketchOf(m))), U = start(progs.line), beat = P.mpskhow === 'beat'; light(); gl.uniform4f(U.uRun, 0, 0, 1, 0); gl.uniform4f(U.uStreet, 1, 1, 0, 0); gl.uniform4f(U.uSk, Math.max(0.01, P.mpskn), beat ? (S.beats || 0) / 4 : S.sketchT / 7, beat ? 1 : 0, P.mpskhow === 'still' ? 0 : 1);
          gl.uniform4fv(U.uWide, Array(9).fill([P.mpskw, 0.02 * P.mpskw, 2, 0]).flat()); gl.uniform1fv(U.uLight, Array(9).fill(0.5 * P.mpsk)); gl.uniform3fv(U.uCols, Array(9).fill(rgb(P.c_mpsk)).flat()); gl.bindVertexArray(d.vao); for (const e of all) { at(U, e); const [from, n] = d.index[e.i + N * e.j]; d.draw(gl.TRIANGLE_STRIP, 4, from, n); } };
        // everything that stands, hanging down from its foot, into a picture of half the size
        view.on = false; view.size = m.size; if (P.mpmir > 0.001 && stage < 2) {
          const W = Math.max(8, w >> 1), H = Math.max(8, h >> 1), was = gl.getParameter(gl.FRAMEBUFFER_BINDING), old = gl.getParameter(gl.VIEWPORT); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, null); let q = this.mirror; if (!q) q = this.mirror = {tx: gl.createTexture(), fbo: gl.createFramebuffer(), rb: gl.createRenderbuffer(), w: 0, h: 0};
          if (q.w !== W || q.h !== H) { const hot = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'); q.w = W; q.h = H; gl.bindTexture(gl.TEXTURE_2D, q.tx); gl.texImage2D(gl.TEXTURE_2D, 0, hot ? gl.RGBA16F : gl.RGBA8, W, H, 0, gl.RGBA, hot ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.bindRenderbuffer(gl.RENDERBUFFER, q.rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H); gl.bindFramebuffer(gl.FRAMEBUFFER, q.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, q.tx, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, q.rb); gl.bindRenderbuffer(gl.RENDERBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null); }
          gl.bindFramebuffer(gl.FRAMEBUFFER, q.fbo); gl.viewport(0, 0, W, H); gl.depthMask(true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); flip = true; gl.disable(gl.DEPTH_TEST); gl.depthMask(false); if (spec) glowing(); else gl.disable(gl.DEPTH_TEST); light(); if (P.mpglass > 0.001 && solid(parts.tow)) boxes(0, spec); if (dotted(parts.tow) && !solid(parts.tow)) boxesP(spec); lines(2); linesP(true);      /* (what is both is mirrored as glass alone: the mirror blurs the points away) */ sketch(); flip = false;
          gl.bindFramebuffer(gl.FRAMEBUFFER, was); gl.viewport(...old); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, q.tx); gl.generateMipmap(gl.TEXTURE_2D); view.on = true; }
        if (stage === 2) {      // over the points: whatever is not made of the scene's own ones
          gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.enable(gl.BLEND); linesP(); if (spec && P.mpglass > 0.001) { glowing(); gl.depthFunc(gl.LEQUAL); } light();
          lines(2); if (P.mpglass > 0.001 && solid(parts.tow)) boxes(0, spec); if (spec && dotted(parts.tow)) boxesP(true); sketch(); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND); return; }
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.ALWAYS); gl.depthMask(true); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
        const hills = hue => { const U = start(progs.hill), g = b.land; gl.uniform2f(U.uGridN, g.N, m.land.cell); gl.uniform4f(U.uPlane, ...(P.clear ? [0, 0, 0] : ground), 0); gl.uniform3fv(U.uLandC, hue); gl.bindVertexArray(g.vao); for (const e of all) { gl.uniform2f(U.uAt, e.ox, e.oz); g.draw(e.i, e.j); } };
        if (hilly) { gl.depthFunc(gl.LESS); gl.colorMask(false, false, false, false); hills([0, 0, 0]); gl.colorMask(true, true, true, true); }
        { const U = start(progs.land); eyeTo(U, c, fovy, as); gl.uniform4f(U.uPlane, ...(P.clear ? [0, 0, 0] : ground), hilly ? 0.4 : 0); gl.bindVertexArray(vao); draw3(); }
        if (hilly) { gl.depthFunc(gl.EQUAL); gl.depthMask(false); hills(rgb(P.c_mpland)); gl.depthFunc(gl.LEQUAL); } else gl.disable(gl.DEPTH_TEST); gl.depthMask(false); light();      // (light on light, never brighter than white)
        if (view.on) { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, null); }
        if (stage === 1) {      // the ground alone, with its mirror and the streets if they are lines: the points are laid over it and hide each other
          lines(0); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); return; }
        const hides = P.mphide > 0.001 && !spec; lines(hides ? 1 : 0); if (dotted(parts.str)) linesP();
        if (P.mpdot > 0.001) { gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); const U = start(progs.dot); gl.uniform4f(U.uDot, P.mpdot * (1 - 0.15 * over), P.mpdots, 4.2 * Math.sqrt(P.mpdots), P.mpmany); gl.bindVertexArray(b.dots.vao); for (const e of all) { at(U, e); b.dots.draw(gl.TRIANGLE_STRIP, 4, e.q.d, e.q.dots); } }
        // the towers take away what lies behind them (whatever is on the ground and seen through a tower is behind it), then the lines in the air come on top
        if (hides) { gl.blendFuncSeparate(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); boxes(P.mphide); lines(2); }
        this.names({scene, P, S, c, fovy, w, h, setU}, 'flat'); gl.enable(gl.BLEND); gl.depthMask(false); if (hilly) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); }
        if (spec && P.mpglass > 0.001) { glowing(); gl.depthFunc(gl.LEQUAL); } light();
        if (P.mpglass > 0.001 && solid(parts.tow)) boxes(0, spec); if (dotted(parts.tow)) boxesP(spec); if (!dotted(parts.str)) linesP(); sketch();
        gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND);
      },
    };
  }
  /* the camera over the map: over = 0 on its way between the towers, 1 straight above. By hand (P.mpover), or up and down by itself (S.diveT: seconds since the last start at the top) */
  const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * t * (t * (t * 6 - 15) + 10); };
  function mapOver(P, S) { if (P.mpdive !== 'on') return P.mpover; const t = ((S.diveT || 0) / Math.max(4, P.mpdivet) % 1 + 1) % 1; return 1 - smooth(0.08, 0.36, t) + smooth(0.8, 1, t); }
  function mapPose(scene, P, S, c) {
    // over the land: as high above it as before, by what lies under the camera and a little ahead, so that it climbs in time
    scene.relief = P.mprelief; if (P.mprelief > 0.001) { const f = c.face, at = d => SplatTide.mapLand(scene.store.map, c.x + Math.sin(f) * d, c.z - Math.cos(f) * d, P.mprelief), l = [-12, 0, 12, 24, 36].map(at), g = Math.max(l.reduce((a, b) => a + b, 0) / 5, l[1] - c.y * 0.5, l[2] - c.y * 0.6); c.ground = l[1]; c.y += g; }
    const k = mapOver(P, S), top = scene.store.map.top * (P.mpheight || 1); c.over = k; if (k <= 0) return c;
    const e = k * k * (3 - 2 * k), low = Math.max(c.y, 1); c.y = Math.exp(Math.log(low) * (1 - k) + Math.log(Math.max(top + c.y - low, low)) * k); c.pitch = Math.max(-1.5705, Math.min(1.3, c.pitch * (1 - e) - 1.5705 * smooth(0, 0.92, k) + e * (S.user.pitch || 0) * 0.6)); return c;
  }
  globalThis.SplatTide = Object.assign(globalThis.SplatTide || {}, {mapView, mapParts: partsOf, mapPose, mapOver});
})();
