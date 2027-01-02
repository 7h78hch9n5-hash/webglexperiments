/* Splat Tide's engine: draws a Gaussian splat scene as millions of points or as full splats, with waves of colour, wind, tiles,
   lights and a network running through it. The gallery page and the studio's layer both use this one file, so a change here changes
   both. It holds no clock and no controls: whoever uses it hands over the numbers (P) and the moment (S) for each frame.

     const scene = SplatTide.createScene(gl, store, cfg)    a scene on the graphics card (store: from files.js or jungle.js)
     const view = SplatTide.createView(gl)                  a picture of it: view.setScene(scene); view.render(target, w, h, P, S)

   S: { dt, fresh (forget the last frames), sync (sort now, not in the background), glide, phase, clock, riseT, tileT, gustT, scanT, lightT,
   asm (0..1), moshed (0..1, a datamosh hit), shimT, camT, taps [{x, y}] (clicks to start a ripple at), rings, user {yaw, pitch, ox, oy, oz}, ptr {x, y, amt} }. Everything drawn follows from P and S alone, except trails and depth echo,
   which remember. */
'use strict';
(() => {
  const TW = 2048, byte = v => v < 0 ? 0 : v > 255 ? 255 : Math.round(v);

  /* ---------- shaders */
  const SH_WAVE = `uniform vec3 uCam, uBg;
uniform vec3 uPal[5];
uniform float uT, uLen, uSoft, uLag, uColor, uGlow, uFog, uGround, uReach, uContrast;
// fades with distance: into which colour, how much of it; from how far on, over how far, where all of it has gone (0: nowhere). How much of a thing is that colour, at this distance;
// lights are seen farther (but for the last bit, so that at 100% nothing is left). It is mixed in last, after everything else that changes a colour
uniform vec4 uAwayC, uAwayD;
float awayAt(float d, bool lamp){
  if (uAwayC.a <= 0.0) return 0.0;
  float f = (1.0 - exp(-pow(max(d - uAwayD.x, 0.0) / uAwayD.y, 1.3))) * uAwayC.a; if (lamp) f *= mix(0.6, 1.0, smoothstep(0.95, 1.0, uAwayC.a));
  return uAwayD.z > 0.0 ? max(f, smoothstep(0.7, 0.97, d / uAwayD.z)) : f;
}
vec3 pal(float k){ return uPal[int(mod(k, 5.0))]; }
// depth of field: blur radius in pixels for something at this depth, zero at the focus distance
uniform float uFocus, uAperture, uMaxCoc;
float cocPx(float depth){ return min(uAperture * uFocal * abs(1.0 / max(depth, 1e-4) - 1.0 / uFocus), uMaxCoc); }
// wave position: real distance from the camera, delayed by height so fronts climb the trees.
// Far distances are compressed so the sky and horizon settle into one band instead of rainbow rings.
float waveCoord(vec3 p, float dist){
  if (warped()) p = unbent(p);
  return (uReach * (1.0 - exp(-dist / uReach)) + (p.y - uGround) * uLag) / uLen - uT;
}
// 0 inside a band, 1 right on the moving edge between two colors
float frontAt(vec3 p, float dist){
  float w = waveCoord(p, dist);
  float m = smoothstep(1.0 - uSoft, 1.0, w - floor(w));
  return 4.0 * m * (1.0 - m);
}
// pointer force: points near the line from the eye through the pointer are pushed away from it (or pulled in)
uniform vec3 uPtrD;
uniform float uPtrF, uPtrR, uPtrTwist, uPtrCol, uPtrLamp;
uniform vec4 uRing[4];                        // ripples set off by a click: where, and how long ago (below 0: none)
uniform float uRingF;
// how near the line through the pointer: 1 on it, 0 well away. A cone: the same size on screen at any distance
float pointerNear(vec3 p, float wide){
  vec3 v = p - uCam;
  float t = dot(v, uPtrD);
  if (t <= 0.0) return 0.0;
  vec3 perp = v - uPtrD * t; float r = uPtrR * t * wide;
  return exp(-dot(perp, perp) / (r * r));
}
// a ripple's front at p: 1 on its crest, weaker as it spreads
float ringAt(vec3 p, vec4 ring){
  if (ring.w < 0.0) return 0.0;
  float d = (length(p - ring.xyz) / uUnit - ring.w * 9.0) / (0.9 + ring.w * 0.7);
  return exp(-d * d) * exp(-ring.w * 1.1) * smoothstep(0.0, 0.12, ring.w);
}
vec3 pointerPush(vec3 p){
  vec3 q = p;
  if (uPtrF != 0.0 || uPtrTwist != 0.0) {
    vec3 v = p - uCam;
    float t = dot(v, uPtrD);
    if (t > 0.0) {
      vec3 perp = v - uPtrD * t;
      float d = length(perp), r = uPtrR * t, near = exp(-d * d / (r * r));
      float a = uPtrTwist * near;
      q += perp * (cos(a) - 1.0) + cross(uPtrD, perp) * sin(a) + perp / max(d, 1e-5) * uPtrF * r * near;
    }
  }
  if (uRingF > 0.0) for (int i = 0; i < 4; i++) {
    float k = ringAt(p, uRing[i]);
    if (k > 0.001) q += (normalize(p - uRing[i].xyz + 1e-5) * 0.5 + vec3(0.0, 0.9, 0.0)) * k * uRingF * 0.6 * uUnit;
  }
  return q;
}
// scan: a thin plane of light sweeping through the scene, with a short afterglow behind it
uniform vec3 uScanN, uScanO;
uniform float uScan, uScanPos, uScanW, uScanDim, uScanF;      // uScanF: it comes up at the start of its way and fades out toward the end
uniform vec2 uScanK;                          // 0: a flat sheet, 1: a ring round you, 2: a sheet turning round you like radar; 1 or -1: which way it travels
uniform vec3 uScanC, uWakeC;                  // its colour; the colour of the glow it leaves
// what it does to the things it has passed. Where its way starts (along it), how long that is, 0: over and over, 1: there and back, 2: round; how many seconds it takes
uniform vec4 uWakeW, uWakeT, uWakeA, uWakeB;  // ...; how long it lasts (s, 0: nothing), 1: there was a pass before this one, over how much of its way it fades out, and comes up; lift, apart, swell, glow; tremble, gone, colours, the time
vec4 gFace = vec4(0.0); float gBlur = 1.0;    // (set before asking for the colour) which way the surface faces and how flat it is; how much of the blur is still to be done here
uniform vec2 uScanD;                          // darken the rest only around the scan: how many seconds ahead of it, how many after it (0, 0: everywhere, always)
// Up each building: which one stands where (uPlot, a map seen from above), and how far the scan has got on each: rise.js
uniform highp usampler2D uPlot; uniform highp sampler2D uClimbs; uniform vec4 uPlotA; uniform vec2 uPlotB;      // where the map begins, how many squares a unit, 1 if it repeats along z, 2 if sideways too; how many squares there are
int gPlot = -1; float gHot = -1.0; vec2 gPack = vec2(1.0);            // (the building, once it is known; how much of the scan's line falls here, if that is to be settled later)
vec3 homeOf(vec3 p){ if (uBent > 0.5) return transpose(uTurn[gCopy]) * (p - uShift[gCopy]); p -= vec3(uCopy.z, uCopyB.x, uCopy.w); return vec3(uCopy.x * p.x + uCopy.y * p.z, p.y, uCopy.x * p.z - uCopy.y * p.x); }
int plotAt(vec2 p){ vec2 q = floor((p - uPlotA.xy) * uPlotA.z); if (uPlotA.w > 0.5) q.y -= uPlotB.y * floor(q.y / uPlotB.y); if (uPlotA.w > 1.5) q.x -= uPlotB.x * floor(q.x / uPlotB.x); if (q.x < 0.0 || q.y < 0.0 || q.x >= uPlotB.x || q.y >= uPlotB.y) return 0; return int(texelFetch(uPlot, ivec2(q), 0).r); }
// how high up its building p is, and how the scan goes there: seconds for one unit, seconds since it set out, since the time before, until the next. False: no building here
bool riseUp(vec3 p, out float up, out vec4 go){
  vec3 q = homeOf(warped() ? unbent(p) : p); if (gPlot < 0) gPlot = plotAt(q.xz); if (gPlot == 0) return false;
  vec4 is = texelFetch(uClimbs, ivec2(gPlot, 0), 0); up = q.y - is.x; gPack = is.zw; go = texelFetch(uClimbs, ivec2(gPlot, 1), 0); return true;
}
// several lines climb one behind the other: d, how far p lies above the first, becomes how far it lies below the last one that passed it (or above the first)
float packed(float d){ return d < 0.0 ? d + gPack.x * min(gPack.y - 1.0, floor(-d / gPack.x)) : d; }
float nearest(float d){ float e = packed(d); return e < -0.5 * gPack.x && d > -gPack.x * (gPack.y - 1.0) ? e + gPack.x : e; }
bool rises(){ return uScan > 0.0 && uScanK.x > 2.5; }
float gWake = -1.0;                           // (and how strong the wake is there, if that is known)
// how far along its way p lies; to: the direction in which that grows
float scanWay(vec3 p, out vec3 to){
  bool bend = warped(); if (bend) p = unbent(p);      // (a street that is bent: the scan runs along it as if it were straight)
  vec3 v = p - uScanO; float l = max(length(v.xz), 1e-4), way;
  if (uScanK.x < 0.5) { to = uScanN; way = dot(v, uScanN); }
  else if (uScanK.x < 1.5) { to = vec3(v.x, 0.0, v.z) / l; way = l; }
  else { to = vec3(-v.z, 0.0, v.x) / l; way = atan(v.z, v.x); }
  if (bend) to = bentAt(p) * to; return way;
}
float scanAt(vec3 p){
  if (uScan <= 0.0) return 0.0; if (gHot >= 0.0) return gHot;
  vec3 to; float d;
  if (uScanK.x > 2.5) { float up; vec4 go; if (!riseUp(p, up, go)) return 0.0; d = nearest(up - go.y / go.x); float e = nearest(up - go.z / go.x); if (abs(e) < abs(d)) d = e; to = warped() ? bentAt(unbent(p)) * vec3(0.0, 1.0, 0.0) : vec3(0.0, 1.0, 0.0); }
  else d = scanWay(p, to) - uScanPos;
  if (uScanK.x > 1.5 && uScanK.x < 2.5) d = (d - 6.2831853 * floor(d / 6.2831853 + 0.5)) * max(length((warped() ? unbent(p) : p).xz - uScanO.xz), 1.5 * uUnit);
  d *= uScanK.y;
  if (uAperture <= 0.0 || gBlur <= 0.0) return uScanF * max(exp(-d * d / (uScanW * uScanW)), d < 0.0 ? exp(d / (uScanW * 8.0)) * 0.3 : 0.0);
  // out of focus the line is as wide and as faint as the lens makes it: the blur in pixels, turned into a length on the surface it runs over
  vec3 v = p - uCam; float far = max(length(v), 1e-4); v /= far;
  float nv = dot(gFace.xyz, v); vec3 g = to - v * dot(to, v);
  if (gFace.w > 0.0) g = mix(g, to - gFace.xyz * dot(to, v) / (nv < 0.0 ? min(nv, -0.08) : max(nv, 0.08)), gFace.w);
  float c = max(gBlur * cocPx(far) * far / uFocal * min(length(g), 12.0), 1e-5), w = sqrt(uScanW * uScanW + 0.5 * c * c);
  return uScanF * max(exp(-d * d / (w * w)) * uScanW / w, exp(min(d, 0.0) / (uScanW * 8.0)) * 0.3 * (1.0 - smoothstep(-c, c, d)));
}
// how strong the wake is at p: it sets in just behind the scan, and dies away. What the last pass left is still there when the next one starts. late: 0..1, some follow later
float wakeAt(vec3 p, float late){
  if (uWakeT.x <= 0.0 || uScan <= 0.0) return 0.0;
  if (uScanK.x > 2.5) { float up; vec4 go; if (!riseUp(p, up, go)) return 0.0; float since = go.y - up * go.x; if (since < 0.0) since = go.z - up * go.x; since -= gPack.x * go.x * min(gPack.y - 1.0, floor(max(since, 0.0) / (gPack.x * go.x))); since = since / uWakeT.x - 0.16 * late; return smoothstep(0.0, 0.14, since) * (1.0 - smoothstep(0.22, 0.84, since)); }
  vec3 to; float x = scanWay(p, to), u = (uScanPos - uWakeW.x) * uScanK.y / uWakeW.y, s = (x - uWakeW.x) * uScanK.y / uWakeW.y, on = 1.0;
  if (uWakeW.z > 1.5) s = fract(s);
  else { if (s < 0.0 || s > 1.0) return 0.0; on = smoothstep(0.0, max(uWakeT.z, 1e-4), 1.0 - s) * smoothstep(0.0, max(uWakeT.w, 1e-4), s); }
  float b = u - s;
  if (b < 0.0) { if (uWakeT.y < 0.5) return 0.0; b = uWakeW.z > 0.5 && uWakeW.z < 1.5 ? u + s : b + 1.0; }
  float t = b * uWakeW.w / uWakeT.x - 0.16 * late;
  return on * smoothstep(0.0, 0.14, t) * (1.0 - smoothstep(0.22, 0.84, t));
}
// how dark it is at p for the scan's sake (1: as dark as when all is dark always): it grows dark while the scan is on its way there, is wholly dark well before it comes
// and for a while after, and then grows light again
float duskAt(vec3 p){
  if (uScanD.x + uScanD.y <= 0.0) return 1.0;
  if (uScanK.x > 2.5) { float up; vec4 go; if (!riseUp(p, up, go)) return 0.0; float at = up * go.x, soon = go.y < at ? at - go.y : go.w + at, ago = go.y < at ? go.z - at : go.y - at, step = gPack.x * go.x, k = floor(max(ago, 0.0) / step); if (k < gPack.y - 1.0) soon = min(soon, (k + 1.0) * step - ago); ago -= step * min(k, gPack.y - 1.0); return max(1.0 - smoothstep(0.4, 1.0, soon / uScanD.x), 1.0 - smoothstep(0.3, 1.0, ago / uScanD.y)); }
  vec3 to; float x = scanWay(p, to), u = (uScanPos - uWakeW.x) * uScanK.y / uWakeW.y, s = (x - uWakeW.x) * uScanK.y / uWakeW.y, on = 1.0, next, last;
  if (uWakeW.z > 1.5) { next = fract(s - u); last = fract(u - s); }
  else {
    on = smoothstep(-0.06, 0.02, 1.0 - s) * smoothstep(-0.06, 0.0, s);      // (it is as light as ever where the scan never comes)
    next = s - u; last = u - s; bool back = uWakeW.z > 0.5;
    if (next < 0.0) next = back ? 2.0 - u - s : next + 1.0;
    if (last < 0.0) last = back ? u + s : last + 1.0;
    if (u < s && uWakeT.y < 0.5) last = 1e4;
  }
  return on * max(1.0 - smoothstep(0.4, 1.0, next * uWakeW.w / uScanD.x), 1.0 - smoothstep(0.3, 1.0, last * uWakeW.w / uScanD.y));
}
// where the wake takes a point or splat (h: its own numbers), how much larger it is there (x) and how much of it is left (y)
vec2 wakeMove(vec3 at, vec3 h, inout vec3 p){
  gWake = wakeAt(at, h.y); if (gWake <= 0.0) return vec2(1.0);
  vec3 dir = normalize(h * 2.0 - 1.0 + 1e-4);
  vec3 by = vec3(0.0, uWakeA.x * uUnit * gWake * (0.25 + 0.75 * h.z), 0.0);
  by += (dir * (0.25 + 1.6 * h.x * h.x) + vec3(0.0, 0.35 * h.y, 0.0) + 0.2 * sin(uWakeB.w * vec3(0.9, 0.7, 0.8) + h * 6.283)) * uWakeA.y * gWake * uUnit;
  by += sin(uWakeB.w * vec3(23.0, 29.0, 26.0) * (0.7 + 0.6 * h.y) + h.zxy * 40.0) * uWakeB.x * gWake * 0.09 * uUnit;
  p += uBent > 0.5 || warped() ? turned(by) : by;      // (up is away from the floor of the street it stands in)
  return vec2(1.0 + uWakeA.z * gWake * (0.4 + 0.6 * h.x), 1.0 - smoothstep(-0.12, 0.0, uWakeB.y * gWake * 1.12 - 0.12 - fract(h.x * 57.3)));
}
// lights and haze: travelling point lights and a headlamp shade each surface by the way it faces,
// and the air between the eye and the surface picks up the color of any light the view passes near
uniform vec3 uLPos[6];
uniform vec3 uLCol[6];
uniform vec3 uFwd;
uniform float uLit, uLRange, uAmbient, uHead, uHaze;
// lasers: straight beams that flash. Each lights what is near it along its whole length
uniform vec4 uBeamA[24], uBeamB[24];          // where it starts, how bright; which way it runs, how long
uniform vec4 uBeamC[24];                      // its colour, how far its light reaches
uniform float uBeamN;
vec3 beamLight(vec3 p, vec3 n, float flatness){
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 24; i++) {
    if (float(i) >= uBeamN) break;
    vec3 v = uBeamA[i].xyz - p, L = v + uBeamB[i].xyz * clamp(-dot(v, uBeamB[i].xyz), 0.0, uBeamB[i].w);
    float d = length(L), att = 1.0 / (1.0 + d * d / (uBeamC[i].w * uBeamC[i].w));
    sum += uBeamC[i].rgb * uBeamA[i].w * att * att * mix(0.55, max(dot(n, L / max(d, 1e-5)), 0.0) * 1.3, flatness);
  }
  return sum;
}
vec3 lampLight(vec3 p, vec3 n, float flatness, vec3 c){
  if (uLit < 0.5) return c;
  vec3 toCam = uCam - p;
  float dist = length(toCam);
  vec3 vdir = toCam / max(dist, 1e-5);
  if (dot(n, toCam) < 0.0) n = -n;                 // a splat has two faces: use the one toward the eye
  vec3 sum = vec3(uAmbient), air = vec3(0.0);
  float hr = 0.45 * uLRange;
  for (int i = 0; i < 6; i++) {
    vec3 L = uLPos[i] - p;
    float d = length(L), att = 1.0 / (1.0 + d * d / (uLRange * uLRange));
    // round blobs have no clear facing, so they are lit evenly; flat ones by the angle to the light
    sum += uLCol[i] * att * att * mix(0.55, max(dot(n, L / max(d, 1e-5)), 0.0) * 1.3, flatness);
    float t = clamp(dot(uLPos[i] - uCam, -vdir), 0.0, dist);
    vec3 q = uCam - vdir * t - uLPos[i];
    // a light right beside the eye shouldn't fog the whole view, so it counts only once it is some way ahead
    air += uLCol[i] * smoothstep(0.0, 2.0 * hr, t) / (1.0 + dot(q, q) / (hr * hr));
  }
  float cone = smoothstep(0.80, 0.96, dot(-vdir, uFwd));
  sum += vec3(1.0, 0.95, 0.85) * uHead * cone / (1.0 + dist * dist / (4.0 * uLRange * uLRange))
       * mix(0.6, max(dot(n, vdir), 0.0) * 1.3, flatness);
  if (uPtrLamp > 0.0) sum += vec3(1.0, 0.95, 0.85) * uPtrLamp * pointerNear(p, 2.6) / (1.0 + dist * dist / (6.0 * uLRange * uLRange))
       * mix(0.6, max(dot(n, vdir), 0.0) * 1.3, flatness);
  return c * sum + air * uHaze * 0.05 * (1.0 - exp(-dist / (2.0 * uLRange)));
}
vec3 lightScene(vec3 p, vec3 n, float flatness, vec3 c){
  if (uBeamN > 0.5) {      // (a flash is light on top of what there is: it leaves the rest as it was)
    vec3 las = (c * 5.0 + 0.22) * beamLight(p, dot(n, uCam - p) < 0.0 ? -n : n, flatness);
    return las + lampLight(p, n, flatness, c);
  }
  return lampLight(p, n, flatness, c);
}
vec3 wave(vec3 p, vec3 nat, float dist){
  float lum = dot(nat, vec3(0.3, 0.59, 0.11));
  float w = waveCoord(p, dist);
  float bnd = floor(w), f = w - bnd;
  float m = smoothstep(1.0 - uSoft, 1.0, f);
  vec3 tint = mix(pal(bnd), pal(bnd + 1.0), m);
  vec3 o = mix(tint * pow(lum, 0.9) * 1.5, vec3(1.0, 0.95, 0.84), smoothstep(0.62, 1.0, lum) * 0.6);
  o += tint * (4.0 * m * (1.0 - m)) * uGlow * (0.08 + lum * 0.7);
  float col = uColor, wk = gWake < 0.0 ? wakeAt(p, 0.4) : gWake;
  if (wk > 0.0) col = mix(col, 1.0, min(1.0, uWakeB.z * wk));
  if (uPtrCol != 0.0) { float near = pointerNear(p, 2.2); col *= uPtrCol > 0.0 ? 1.0 - uPtrCol * near : mix(1.0, near, -uPtrCol); }
  o = mix(nat, o, col);
  o = pow(max(o, 0.0), vec3(uContrast));
  if (uScan > 0.0) {
    float sc = scanAt(p);
    // the rest of the scene can be darkened so mostly the scanned slice shows, like a lidar pass
    float dim = mix(1.0, 0.12 + sc, uScanDim), dusk = duskAt(p);      // (in between by equal steps for the eye, not by equal amounts of light)
    o = o * (dusk < 1.0 ? pow(dim, dusk) : dim) + uScanC * sc * uScan * (0.25 + lum) + uWakeC * wk * uWakeA.w * (0.12 + 1.1 * lum);
  }
  if (uRingF > 0.0) for (int i = 0; i < 4; i++) o += (tint * 0.8 + 0.2) * ringAt(p, uRing[i]) * min(uRingF, 2.0) * (0.15 + lum);
  return mix(o, uBg, 1.0 - exp(-dist * uFog));
}`;
  /* The bending alley (store.bend.warp): a straight street, wound about a line along it and then curled up round a cylinder that lies on its back over it. Both are
     measured from where you stand, so there the ground is flat and up is up, and the street moves past like a belt. bentTo: a place in the straight street to where it is
     seen; unbent: back again; bentAt: how a small thing there is turned and stretched. The picture in the wet floor is the street turned over first (uWarpTo.w).
     A city (store.warps) also curves to the side: uWarpTurn is the way it curls in, seen along the street (1, 0: up). The same in JavaScript: warpOf. */
  const SH_WARP = `uniform vec4 uWarp, uWarpTo; uniform vec2 uWarpTurn; uniform float uWarpY;      // curl and winding (angle a metre), how high the line is that it winds about, where you stand; in use, how far it is drawn, how gradually it ends, turned over (about uWarpY)
vec2 turnIn(vec2 p){ return vec2(uWarpTurn.x * p.x - uWarpTurn.y * p.y, uWarpTurn.x * p.y + uWarpTurn.y * p.x); }
vec2 turnOut(vec2 p){ return vec2(uWarpTurn.x * p.x + uWarpTurn.y * p.y, uWarpTurn.x * p.y - uWarpTurn.y * p.x); }
vec3 bentBy(vec3 p, vec4 uWarp){      // (uWarp: as above, but it may be how it was bent a moment ago)
  if (uWarpTo.w > 0.5) p.y = 2.0 * uWarpY - p.y;
  float d = uWarp.w - p.z, a = uWarp.y * d, b = uWarp.x * d, c = cos(a), s = sin(a), y = p.y - uWarp.z, up = uWarp.z + s * p.x + c * y, h = sin(0.5 * b);
  vec2 q = turnIn(vec2(c * p.x - s * y, up));
  return vec3(turnOut(vec2(q.x, q.y * cos(b) + (abs(b) < 1e-3 ? 0.5 * b : 2.0 * h * h / b) * d)), uWarp.w - (abs(b) < 1e-3 ? 1.0 : sin(b) / b) * d + q.y * sin(b));
}
vec3 bentTo(vec3 p){ return bentBy(p, uWarp); }
vec3 curledWay(vec3 t, float k, float cb, float sb){ vec2 q = turnIn(t.xy); return vec3(turnOut(vec2(q.x, q.y * cb - k * sb * t.z)), q.y * sb + k * cb * t.z); }
mat3 bentAt(vec3 p){
  float m = uWarpTo.w > 0.5 ? -1.0 : 1.0; if (m < 0.0) p.y = 2.0 * uWarpY - p.y;
  float d = uWarp.w - p.z, a = uWarp.y * d, b = uWarp.x * d, c = cos(a), s = sin(a), y = p.y - uWarp.z, x1 = c * p.x - s * y, up = uWarp.z + s * p.x + c * y, k = 1.0 - uWarp.x * turnIn(vec2(x1, up)).y, cb = cos(b), sb = sin(b);
  return mat3(curledWay(vec3(c, s, 0.0), k, cb, sb), curledWay(vec3(m * -s, m * c, 0.0), k, cb, sb), curledWay(vec3(uWarp.y * (up - uWarp.z), -uWarp.y * x1, 1.0), k, cb, sb));
}
vec3 unbent(vec3 p){
  p.xy = turnIn(p.xy); float d = uWarp.w - p.z, y = p.y;
  if (abs(uWarp.x) < 2e-4) y -= 0.5 * d * d * uWarp.x;
  else { float R = 1.0 / uWarp.x, g = sign(R), v = R - p.y; d = atan(g * d, g * v) * R; y = R - g * length(vec2(v, uWarp.w - p.z)); }
  float a = uWarp.y * d, c = cos(a), s = sin(a); vec2 o = turnOut(vec2(p.x, y)); p.x = o.x; y = o.y - uWarp.z;
  vec3 q = vec3(c * p.x + s * y, uWarp.z - s * p.x + c * y, uWarp.w - d); if (uWarpTo.w > 0.5) q.y = 2.0 * uWarpY - q.y; return q;
}
// how much of it is still there: 1, and 0 where it ends
float bentEnds(float z){ return clamp((uWarpTo.y - abs(z - uWarp.w)) / max(uWarpTo.z, 1e-3), 0.0, 1.0); }
bool warped(){ return uWarpTo.x > 0.5; }
`;
  // an endless scene is drawn several times over, each copy turned and moved to where the last one ends; nothing beyond its two gates is drawn, and close to
  // them each copy thins out as the other comes in, so that no seam shows
  const SH_COPY = SH_WARP + `uniform vec4 uBare;      // what is left out: the towers (0 whole, 1 as lines, 2 gone; and 4 more: the boards of the signs), how many of the floating signs show, how far those bob, the clock
bool left(float w){ float k = floor(w / 262144.0); return k > 0.5 && (k < 1.5 ? mod(uBare.x, 4.0) > 0.5 : k < 2.5 ? mod(uBare.x, 4.0) > 1.5 : k < 3.5 ? mod(uBare.x, 4.0) < 0.5 : k < 5.5 ? uBare.x > 3.5 || k > 4.5 && uBare.x < 0.5 : k >= 8.0 + 56.0 * uBare.y); }
float bob(float w, float who){ return w < 2097152.0 ? 0.0 : uBare.z * (sin(uBare.w * 0.55 + who * 2.4) + 0.4 * sin(uBare.w * 0.93 + who * 4.1)); }
uniform vec4 uCopy, uGateA, uGateB, uGateC;   // cos, sin, x, z; the gates: which way is inside, where, in use; their middles
uniform vec4 uCopyB;                                              // up, how wide the seam is, how far from a gate it cuts
uniform vec4 uFloor;                                              // height; 1: only what is over it (the picture in the floor); 1: the floor's own splats are left out; how far the sky begins
uniform vec3 uFarAt; uniform float uFarOnly, uSkyOwn;                      // full splats: 1: only the sky, -1: all but the sky
uniform float uFallR;                                             // a metre
uniform vec4 uBlow;                                                // sand blown off a crest: in use, how far it is carried, how far the wind has gone, how much of it
uniform vec4 uFall;                                                // loose things in the air: how far they have come down, sway, how far the wind took them (all in metres of the scene), how high they start
bool isLoose(float w){ return (uint(w) & 131072u) != 0u; }
bool isGround(float w){ return (uint(w) & 65536u) != 0u; }
/* a loose splat comes down from uFall.w over its place, swaying, and begins again at the top once it is down: h, its own numbers. thin: 0 where it begins and ends */
/* sand that the wind takes off a crest: it leaves at p, streams off to the right (+x) and settles again behind it. Gusts run along the crest, and in between it is still */
vec3 blown(vec3 p, vec3 h, out float thin){
  float way = h.x + uBlow.z * (0.75 + 0.5 * h.y) / uBlow.y, k = fract(way), n = floor(way), t = uBlow.z / 9.0;
  float gust = 0.5 + 0.5 * sin(p.z * 0.11 + 1.6 * sin(p.z * 0.043 + t * 0.6) - t * 1.3), g2 = 0.5 + 0.5 * sin(p.z * 0.71 + t * 2.3 + 2.0 * sin(p.z * 0.23 - t));
  float reach = uBlow.y * (0.25 + 0.75 * h.z * h.z) * (0.45 + 0.75 * gust), far = k * reach; vec3 g = fract(h * 7.31 + n * vec3(0.618, 0.381, 0.754)) - 0.5;
  thin = step(g.x + 0.5, uBlow.w * (0.12 + 0.5 * gust * gust + 0.38 * gust * g2)) * smoothstep(0.0, 0.05, k) * pow(1.0 - k, 0.7) * (0.6 + 1.5 * k);
  float lift = (0.25 + 1.3 * h.y * h.y) * (1.0 - exp(-far * 0.35)) * (0.6 + 0.8 * gust) - 0.012 * far * far * (1.2 - h.y);
  return p + vec3(far, lift + 0.35 * k * sin(far * 0.6 - t * 3.0 + p.z * 0.4 + g.y * 2.0), g.z * 0.25 * far + 0.12 * far * sin(p.z * 0.31 + t));
}
vec3 fallen(vec3 p, vec3 h, out float thin){
  if (uBlow.x > 0.5) return blown(p, h, thin);
  float way = h.x + uFall.x * (0.7 + 0.6 * h.y) / uFall.w, k = fract(way), n = floor(way), up = uFall.w * (1.0 - k), t = way * uFall.w;
  vec3 g = fract(h * 7.31 + n * vec3(0.618, 0.381, 0.754));                      // (somewhere else each time)
  float w = 4.6 * uFallR, x = p.x + g.x * 2.0 * w + uFall.z * (0.6 + 0.8 * h.z); x = mod(x + w, 2.0 * w) - w;
  vec2 s = uFall.y * uFallR * vec2(sin(t / uFallR * (1.3 + h.z) + h.y * 6.28) + 0.4 * sin(t / uFallR * 3.1 + h.z * 6.28), 0.7 * cos(t / uFallR * (1.1 + h.y) + h.x * 6.28));
  thin = smoothstep(0.0, 0.06, k) * smoothstep(1.0, 0.985, k);
  return vec3(x + 0.32 * s.x, p.y + up, p.z + 0.32 * s.y);
}
// and turns over and over on the way
mat3 tumble(vec3 h){ if (uBlow.x > 0.5) return mat3(1.0); float a = uFall.x / uFallR * (1.6 + 2.2 * h.y) + h.x * 6.28, b = uFall.x / uFallR * (0.9 + 1.3 * h.z) + h.z * 6.28, c = cos(a), s = sin(a), d = cos(b), e = sin(b); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c) * mat3(1.0, 0.0, 0.0, 0.0, d, e, 0.0, -e, d); }
// a scene that bends (store.bend): each copy may be turned any way, and full splats say themselves which copy they belong to
uniform mat3 uTurn[12]; uniform vec3 uShift[12]; uniform float uBent; uniform vec4 uFloorB; int gCopy = 0;
uniform vec3 uPlateA[4], uPlateB[4]; uniform float uPlates;      // floors that are a picture now hide what lies behind them (full splats leave no depths)
bool behindFloor(vec3 p, vec3 eye){
  for (int i = 0; i < 4; i++) { if (float(i) >= uPlates) break; vec3 d = 1.0 / (p - eye + 1e-6), a = (uPlateA[i] - eye) * d, b = (uPlateB[i] - eye) * d, lo = min(a, b), hi = max(a, b); float n = max(max(lo.x, lo.y), lo.z), f = min(min(hi.x, hi.y), hi.z); if (n < f && n > 0.0 && n < 0.999) return true; }
  return false;
}
// laid: where it belongs, placed: where it is seen (the same, unless the street is warped; turned() then goes by the last thing placed)
mat3 gBent = mat3(1.0);
vec3 inCopy(vec3 v){ if (uBent > 0.5) return uTurn[gCopy] * v; return vec3(uCopy.x * v.x - uCopy.y * v.z, v.y, uCopy.y * v.x + uCopy.x * v.z); }
vec3 turned(vec3 v){ return warped() ? gBent * inCopy(v) : inCopy(v); }
vec3 laid(vec3 p){ return inCopy(p) + (uBent > 0.5 ? uShift[gCopy] : vec3(uCopy.z, uCopyB.x, uCopy.w)); }
vec3 placed(vec3 p){ if (warped()) { p = laid(p); gBent = bentAt(p); return bentTo(p); } return laid(p); }
// is this bit of ground part of a floor that is a picture now?
bool isPainted(vec3 at){ return uBent < 0.5 || abs(at.y) < 0.015 || uFloorB.w < 1e4 && abs(dot(at, uFloorB.xyz) - uFloorB.w) < 0.015; }
bool beyond(vec3 p, float h){
  if (warped()) return bentEnds(laid(p).z) <= h;
  if (uGateA.w < 0.5) return false;
  float e = (h * 2.0 - 1.0) * uCopyB.y;
  return dot(p.xz, uGateA.xy) - uGateA.z < e && distance(p.xz, uGateC.xy) < uCopyB.z
      || dot(p.xz, uGateB.xy) - uGateB.z < e && distance(p.xz, uGateC.zw) < uCopyB.z;
}
`;
  // a splat whose opacity is exactly 1 in a scene with a sun is a leaf: light comes through it, so it is brightest seen against the sun
  const SH_LEAF = `uniform vec4 uSunny;                      // where the sun is (store.sun), and how strongly this shows
vec3 throughLeaf(vec3 c, vec3 at){ float s = max(dot(normalize(at - uCam), uSunny.xyz), 0.0), k = 0.55 + 0.3 * s + 1.0 * pow(s, 10.0); return min(c * mix(vec3(1.0), k * vec3(1.03, 1.0, 0.86), uSunny.w), 1.0); }`;
  /* a scene whose sun can be moved (store.lit) keeps, for every splat, the light it has without the sun, and what decides how much of the sun reaches it (see keep() in dunes.js).
     Here the sun is added as it stands now: only where it is steep enough to clear the dunes and the next ripple, and as squarely as it falls on the sand */
  const SH_LIT = `uniform vec4 uSunA, uSunB, uSunD;          // the way to the sun, how steep its light is; its light, exposure; what else there is of light, in use
uniform vec3 uSand, uSandSun; uniform float uSandMost;
vec3 filmed(vec3 v){ v = max(v, 0.0); return pow(clamp(v * (2.51 * v + 0.03) / (v * (2.43 * v + 0.59) + 0.14), 0.0, 1.0), vec3(1.0 / 2.2)); }
vec3 relit(vec3 dull, uvec4 k, bool air){
  float hor = float(k.x & 1023u) / 1023.0 * 1.3 - 0.1, hw = float(k.x >> 10u) / 63.0, rh = float(k.y & 255u) / 255.0 * 1.6 - 0.3, rw = float(k.y >> 8u) / 255.0, ra = float(k.z & 15u) / 15.0, warm = 0.94 + 0.12 * float((k.z >> 4u) & 15u) / 15.0, tone = 0.6 + 0.8 * float(k.z >> 8u) / 255.0;
  hw = 0.004 + 0.4 * hw * hw; rw = 0.01 + 0.6 * rw * rw;
  float see = smoothstep(-1.0, 1.0, (uSunA.w - hor) / hw); vec3 all = dull * dull * uSandMost * uSunD.rgb;
  if (air) all += vec3(1.25, 0.8, 0.45) * 0.65 * see * uSunB.rgb / uSandSun;
  else {
    vec2 n = vec2(float(k.w & 255u), float(k.w >> 8u)) / 127.5 - 1.0; float past = 1.0 - ra * smoothstep(0.0, 1.0, 0.5 + (rh - uSunA.w) / rw), nl = max(0.0, n.x * uSunA.x + sqrt(max(0.0, 1.0 - dot(n, n))) * uSunA.y + n.y * uSunA.z);
    all += uSand * tone * vec3(1.0, 0.5 + 0.5 / warm, 1.0 / warm) * uSunB.rgb * (past * see * nl + 0.1 * (1.0 - past) * smoothstep(0.0, 0.25, nl) * uSand);
  }
  return filmed(all * uSunB.w);
}`;
  // a scene whose air is fog (store.air.mist): each splat or point is seen through what hangs before it, looked up in the fog as the camera has it (veilPass).
  // lamp: something that shines is seen farther through it than a wall
  const SH_VEIL = `uniform highp sampler3D uVeil; uniform vec2 uVeilK;      // in use, how far it reaches
vec3 veiled(vec3 c, vec3 at, vec4 clip, bool lamp){
  if (uVeilK.x < 0.5) return c;
  vec4 v = textureLod(uVeil, vec3(clip.xy / clip.w * 0.5 + 0.5, sqrt(min(length(at - uCam) / uVeilK.y, 1.0))), 0.0);
  return lamp ? c * pow(v.a, 0.36) * (1.0 - 0.35 * v.rgb) + v.rgb : c * v.a + v.rgb;
}
bool isLamp(float a){ return a > 0.990 && a < 0.9975; }`;
  /* how points move (Motion: drift, shimmer, rise, wind, gusts), for every kind of point there is: those of a scene and those of the map's streets, towers and schematic (mappoints.js) */
  const SH_MOVE = `
uniform float uDrift, uShimmer, uRise, uRiseH, uRiseT, uRiseGlow, uGust, uGustT, uGustFar; uniform vec2 uWind, uGustDir;
uniform vec4 uShimA, uShimB;              // where (0 on the wave fronts, 1 everywhere, 2 in patches), width of the front, its clock, share of the points; upward, tremble, sparkle, swell
vec3 hash3(float n){ return fract(sin(vec3(n, n + 17.13, n + 41.7)) * vec3(43758.5453, 22578.1459, 19642.349)); }
// how much a point shimmers now
float shimmerAt(vec3 p, float dist, vec3 h){
  float k;
  if (uShimA.x < 0.5) { float w = waveCoord(p, dist), s = clamp(uSoft * uShimA.y, 0.01, 1.0), m = smoothstep(1.0 - s, 1.0, w - floor(w)); k = 4.0 * m * (1.0 - m); }
  else if (uShimA.x < 1.5) { k = 0.5 + 0.5 * sin(uShimA.z * 1.6 * (0.6 + 0.8 * h.y) + h.z * 6.283); k *= k * k; }
  else { vec3 q = p / (4.0 * uUnit); float t = uShimA.z * 0.5; k = smoothstep(0.35, 0.95, 0.5 + 0.5 * sin(q.x + 1.7 * sin(q.z * 0.8 + t) + t * 0.7) * cos(q.z * 0.9 - q.y * 0.6 - t * 0.6)); }
  return k * step(fract(h.x * 37.7), uShimA.w);
}
// where a point of aPos is now. h: its own numbers, dir: a way of its own, fr: how much it shimmers. lift: how far it has risen, vis: how much is left of it, ember: how it glows
vec3 carried(vec3 aPos, vec3 h, vec3 dir, float dist, float fr, out float lift, out float vis, out float ember){
  // drift: a slow sway that neighbouring points share, so surfaces breathe instead of buzzing
  float k = 0.9 / uUnit;
  vec3 p = aPos + uDrift * 0.035 * uUnit * vec3(
    sin(aPos.y * k + uTime * 0.7 + h.x * 6.283),
    sin(aPos.z * k + uTime * 0.6 + h.y * 6.283) * 0.6,
    sin(aPos.x * k + uTime * 0.8 + h.z * 6.283));
  // shimmer: points are kicked off the surface, as the color front passes or wherever it is set to, then settle
  vec3 kick = mix(dir, vec3(0.0, 1.0, 0.0), uShimB.x) + uShimB.y * sin(uShimA.z * vec3(17.0, 21.0, 19.0) * (0.7 + 0.6 * h.y) + h * 40.0);
  p += kick * fr * uShimmer * 0.12 * uUnit * (0.3 + h.x) * (1.0 + dist / (12.0 * uUnit));
  // rise: on its own slow clock each point lifts off, floats up while thinning out, then reforms
  // where it started. Clocks are staggered, so some points are always leaving: a steady flow, not an ending.
  // the climb always takes the same time; a bigger share in the air just means a shorter rest between climbs
  float cyc = fract(uRiseT * max(uRise, 1e-3) / (2.6 * (0.6 + 0.8 * h.x)) + h.y);
  lift = uRise > 0.0 ? clamp((cyc - (1.0 - uRise)) / max(uRise, 1e-3), 0.0, 1.0) : 0.0;
  // with glow, a riser brightens and swells a little as it climbs and thins out later; without, it just fades
  float fadeOut = pow(1.0 - lift, mix(2.0, 1.1, min(uRiseGlow, 1.0)));
  vis = (uRise > 0.0 ? smoothstep(0.0, 0.06, cyc) : 1.0) * fadeOut;
  ember = uRiseGlow * smoothstep(0.0, 0.6, lift);
  p.y += uRiseH * uUnit * (0.4 + 0.6 * h.z) * pow(lift, 1.4);
  p.xz += 0.08 * uRiseH * uUnit * lift * vec2(sin(uRiseT * 0.5 + h.x * 6.283 + lift * 3.0), cos(uRiseT * 0.4 + h.y * 6.283 + lift * 2.0));
  // wind: risers are carried downwind in gusts, so they stream off surfaces like smoke
  p.xz += uWind * pow(lift, 1.3) * (0.5 + h.z) * (0.6 + 0.4 * sin(uTime * 0.7 + (aPos.x * 0.3 + aPos.z * 0.2) / uUnit));
  return p;
}
// gusts: fronts of wind cross the scene one after another. A front tears some of the points it reaches off their surfaces and carries
// them downwind, turning, until they have thinned out to nothing. They never travel back: each is born again where it belongs, in its own time.
vec3 blown(vec3 p, vec3 aPos, vec3 h, float a, float b, inout float vis, out float gone){
  gone = 0.0;
  vec3 rest = p;
    vec2 gd = uGustDir;
    float along = dot(aPos.xz, gd) / (uUnit * 16.0), across = dot(aPos.xz, vec2(-gd.y, gd.x)) / (uUnit * 9.0);
    float ph = uGustT * 0.2 - along - 0.5 * sin(across * 1.3);
    float age = fract(ph), id = floor(ph);                                                       // 0 as a front arrives, 1 as the next one does
    float patchy = smoothstep(0.15, 0.75, 0.5 + 0.5 * sin(across * 2.1 + id * 2.4));                // each gust comes through in patches
    vec3 g = hash3(a + mod(id, 64.0) * 7.7 + b);                            // other points each time
    if (g.x < uGust * 0.8 * patchy) {
      float fly = clamp((age - 0.1 * g.y) / (0.38 + 0.16 * g.z), 0.0, 1.0);
      float away = fly * fly / (fly + 0.25) * 1.25 * (0.35 + 1.4 * h.x * h.x + 0.3 * g.y) * uGustFar;     // off at a run, then carried steadily
      float sw = uGustT * 1.7 + h.z * 6.283;
      p += (vec3(gd.x * 4.2, 1.5 + 1.8 * h.z, gd.y * 4.2) * away + vec3(sin(sw), 0.4 * cos(sw * 1.3), cos(sw)) * min(away, 1.0) * 0.6) * uUnit;
      float born = 0.68 + 0.16 * g.y;
      if (fly >= 1.0) p = rest;
      gone = age < born ? smoothstep(0.3, 1.0, fly) : 1.0 - smoothstep(born, born + 0.15, age);
      vis *= 1.0 - gone;
    }
  return p;
}`;
  const SH_PVS = `#version 300 es
precision highp float;
// Points mode: the splats are resampled into many equal-sized dots, drawn with a depth test instead of sorting
#ifdef FOLLOW
// no stored points: each one is worked out here, at a chance spot inside its splat, as many of them as the place calls for from where the camera is
layout(location=0) in uvec2 aPick;        // two splats of this chunk ...
layout(location=1) in float aOdds;        // ... and how often it is the first
uniform highp sampler2D uT0, uT2;
uniform highp usampler2D uT1, uT3;
uniform vec4 uChunk;                      // first in the list, how many, their surface, rounds already drawn
uniform vec4 uDens;                       // points per square unit at 1 away, how near that stops rising, how far it fades, largest splat
vec3 aPos; vec4 aCol, aNrm;
uvec3 pcg3(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 unit3(uvec3 v){ return vec3(v >> 8u) / 16777216.0; }
#elif defined(DOTS)
// the edges of towers as points (drawDots): each finds its place on them from its number alone
uniform highp sampler2D uBits;            // the edges in pieces of at most uDotC.w metres: from where, its floor line's rank; to where, a number of the tower's own
//#include own
uniform vec4 uChunk;                      // the first piece, how many, in what steps they are gone through
uniform vec4 uDotA, uDotB, uDotC;         // points a metre at 1 away, how near that stops rising, how far they stray, their size in pixels; brightness, how much larger near by, colours of their own, how much the haze hides them; how much they fade with distance, from where, over how far, the longest piece
uniform vec3 uDotCol; uniform highp sampler2D uSoftDepth; uniform vec4 uLens;      // uLens: the picture is out of focus here and there: 1, near, far
out float vDeep;
vec3 aPos; vec4 aCol, aNrm;
uvec3 pcg3(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 unit3(uvec3 v){ return vec3(v >> 8u) / 16777216.0; }
#else
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aCol;          // rgb, random seed
layout(location=2) in vec4 aNrm;          // surface normal, flatness
#endif
uniform mat4 uView, uProj;
uniform float uFocal, uPt, uMaxPx, uUnit, uTime, uAsm, uPtBase, uMosaic, uTile, uTileFloat, uTileT, uEdge;
uniform vec2 uViewport;
uniform float uTileVar, uMore, uPtrLoose;
//#include copy
//#include wave
//#include leaf
//#include flick
//#include lit
//#include veil
//#include move
out vec3 vCol;
out vec3 vSF;
out float vSq, vAway;
#ifdef SOFT
uniform vec4 uSoftA;
out vec3 vSoft;                           // how much of its pixel a tiny point fills, how edge-on its surface lies, how far away it is
#endif
void main(){
  float ptBase = uPtBase, keep = 1.0, vid = float(gl_VertexID);
#ifdef FOLLOW
  uint slot = uint(gl_VertexID), round = uint(gl_InstanceID) + uint(uChunk.w);
  uvec3 s1 = pcg3(uvec3(slot, round, 7u)), s2 = pcg3(s1 + 11u), s3 = pcg3(s2 + 23u);
  vec3 r1 = unit3(s1), r2 = unit3(s2), r3 = unit3(s3);
  uint id = r1.x < aOdds ? aPick.x : aPick.y;
  ivec2 at = ivec2(int(id & 2047u), int(id >> 11u));
  vec4 a0 = texelFetch(uT0, at, 0);
  uvec4 a1 = texelFetch(uT1, at, 0);
  if (left(a0.w)) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); gl_PointSize = 1.0; return; } if (a0.w >= 2097152.0) a0.y += bob(a0.w, floor(texelFetch(uWho, at, 0).r * 255.0 + 0.5));
  vec4 mine = vec4(0.0); if (halled()) { mine = texelFetch(uWho, at, 0); if (!hallAt(a0.xyz, a0.w, mine)) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); gl_PointSize = 1.0; return; } }
  uint sxy = uint(a0.w); bool loose = isLoose(a0.w); float thin = 1.0; mat3 spun = mat3(1.0); vec3 lh = unit3(pcg3(uvec3(id, 5u, 9u)));
  vec3 sc = min(exp(vec3(float(sxy & 255u), float((sxy >> 8u) & 255u), float(a1.x)) / 16.0 - 10.0), vec3(uDens.w));
  vec3 qv = vec3(a1.yzw) / 127.5 - 1.0; float qw = sqrt(max(0.0, 1.0 - dot(qv, qv)));
  vec3 g3 = (r2 + r3 + fract(r2.yzx * 4096.0) + fract(r3.zxy * 4096.0) - 2.0) * 1.35 * sc;
  g3 += 2.0 * cross(qv, cross(qv, g3) + qw * g3); if (loose) { spun = tumble(lh); a0.xyz = fallen(a0.xyz, lh, thin); g3 = spun * g3 * thin; }
  aPos = a0.xyz + g3;
  // the points of a chunk come in a fixed order; from here only so many of them are wanted, and the last few shrink away
  float d = max(uDens.y, length(placed(aPos) - uCam)), dens = uDens.x / (d * d) * exp(-d / uDens.z);
  float rank = (float(round) * uChunk.y + vid - uChunk.x + 0.5) / uChunk.z;
  if (rank > dens) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
  keep = smoothstep(1.0, 0.85, rank / dens);
  ptBase *= inversesqrt(dens) * mix(0.4, 1.0, keep); if (thin < 0.02) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
  vec3 plain = texelFetch(uT2, at, 0).rgb; if (uSunD.w > 0.5) plain = relit(plain, texelFetch(uT3, at, 0), loose);
  if (halled()) { int part = hallPart(a0.w); ptBase *= part == 0 || part == 7 ? 1.0 : part == 2 ? 0.4 : part == 4 ? 0.42 : part == 6 ? 0.6 : 0.5; plain = hallLight(plain, aPos, a0.w, mine, fract(r1.yz * 61.7)); }
  aCol = vec4(plain * (0.88 + 0.24 * r1.y), r1.z); if (uFlick > 0.5) aCol.rgb *= burning(texelFetch(uWho, at, 0)); if (loose && uBlow.x > 0.5) { ptBase *= 0.3; aCol.rgb *= 0.8; }      // (sand in the air is single grains)
  float lo = min(sc.x, min(sc.y, sc.z)), hi = max(sc.x, max(sc.y, sc.z));
  vec3 ax = sc.x == lo ? vec3(1.0, 0.0, 0.0) : sc.y == lo ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
  aNrm = vec4(spun * (ax + 2.0 * cross(qv, cross(qv, ax) + qw * ax)), clamp(1.0 - lo / max(sc.x + sc.y + sc.z - lo - hi, 1e-9), 0.0, 1.0));
  vid = float(s3.y & 1048575u);
  bool isFloor = isGround(a0.w);
  if (uFloor.y > 0.5 && (isFloor || texelFetch(uT2, at, 0).a < 0.35)) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); gl_PointSize = 1.0; return; }      // (haze would only speckle the mirror image)
  if (beyond(aPos, fract(r3.x * 77.0))) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
  aPos = placed(aPos); aNrm.xyz = turned(aNrm.xyz);
  if (uSunny.w > 0.0 && texelFetch(uT2, at, 0).a > 0.998) aCol.rgb = throughLeaf(aCol.rgb, aPos);
#endif
#ifdef DOTS
  uint n = uint(uChunk.y), round = uint(gl_VertexID) / n, id = uint(uChunk.x) + (uint(gl_VertexID) % n) * uint(uChunk.z) % n;
  uvec3 s1 = pcg3(uvec3(id, round, 3u)), s2 = pcg3(s1 + 11u), s3 = pcg3(s2 + 23u); vec3 r1 = unit3(s1), r2 = unit3(s2), r3 = unit3(s3);
  vec4 A = texelFetch(uBits, ivec2(int(id * 2u & 2047u), int(id >> 10u)), 0), B = texelFetch(uBits, ivec2(int((id * 2u & 2047u) + 1u), int(id >> 10u)), 0); float ring = A.w > 0.0 ? 0.6 : 1.0;
  aPos = placed(mix(A.xyz, B.xyz, fract(unit3(pcg3(uvec3(id, 1u, 5u))).x + float(round) * 0.61803399)) + (r2 + r3 + fract(r2.yzx * 4096.0) + fract(r3.zxy * 4096.0) - 2.0) * 0.85 * uDotA.z);
  float d = length(aPos - uCam), dens = ring * uDotA.x / max(d, uDotA.y), rank = (float(gl_VertexID) + 0.5) / (uChunk.y * uDotC.w);
  if (rank > dens || r1.x > length(B.xyz - A.xyz) / uDotC.w) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
  keep = smoothstep(1.0, 0.85, rank / dens); ptBase = keep * uDotA.w * (1.0 + uDotB.y * 60.0 / (d + 25.0)) * d / uFocal / 1.6; vid = float(s3.y & 1048575u);
  aCol = vec4(mix(uDotCol, ownColour(B.w), uDotB.z), r1.z); aNrm = vec4(0.0, 1.0, 0.0, 0.0);
#endif
  vec3 h = hash3(vid * 0.61803 + aCol.a * 91.0);
  vec3 dir = normalize(h * 2.0 - 1.0 + 1e-4);
  float dist = length(aPos - uCam);
  float fr = shimmerAt(aPos, dist, h), lift, vis, ember;
  vec3 p = carried(aPos, h, dir, dist, fr, lift, vis, ember);
  // mosaic: the scene is remembered in pieces. A slow tide moves through space; where it is high the place
  // slips out of focus: some points swell into flat square tiles that come loose from their surface and hang
  // in the air toward the viewer, keeping the color of where they were, while the fine grain behind thins out.
  // Each tile breathes on its own long clock, so nothing pops: the place keeps resolving and letting go.
  float tide = 0.0, tileK = 0.0, life = 0.0;
  // edge dissolve: the scene only holds together where you are looking. Toward the borders of the view, and
  // right beside the camera, it comes apart, so as you travel things let go just as you pass them.
  float edge = 0.0;
  if (uEdge > 0.0) {
    vec4 c0 = uProj * (uView * vec4(aPos, 1.0));
    vec2 nd = c0.xy / max(c0.w, 1e-3);
    float rim = c0.w > 0.0 ? max(abs(nd.x), abs(nd.y)) * 0.6 + length(nd) * 0.42 : 2.0;
    edge = smoothstep(1.0 - 0.75 * uEdge, 1.2, rim + 0.12 * (h.x - 0.5));
    edge = max(edge, uEdge * (1.0 - smoothstep(0.7 * uUnit, 2.6 * uUnit, dist)));
  }
  if (uPtrLoose > 0.0) {      // under the pointer points lift off and hang about, thinned out
    float lo = uPtrLoose * pointerNear(aPos, 2.2); edge = max(edge, 0.6 * lo);
    p += (dir * (0.2 + 1.5 * h.y * h.y) + vec3(0.0, 0.9 * h.z, 0.0) + 0.25 * sin(uTime * vec3(0.9, 0.7, 0.8) + h * 6.283)) * lo * lo * uUnit * max(1.0, dist / (8.0 * uUnit));
  }
  if (uMosaic > 0.0) {
    vec3 q = aPos / (7.0 * uUnit);
    tide = 0.5 + 0.5 * sin(q.x * 1.3 + q.z * 0.9 + uTileT * 0.21 + 1.7 * sin(q.z * 0.7 - q.y * 1.1 + uTileT * 0.13));
    tide = smoothstep(0.25, 0.85, tide * (0.75 + 0.25 * sin(q.y * 2.1 + q.x * 0.6 - uTileT * 0.17)));
    vec3 g = hash3(vid * 0.7548 + 3.1);
    tide = max(tide, edge);
    float chosen = step(g.x, uMosaic * (0.008 + 0.07 * tide + 0.08 * edge) / uMore);           // (as many tiles however many points)
    float c2 = fract(uTileT * 0.055 * (0.6 + 0.8 * g.y) + g.z);
    life = keep * chosen * smoothstep(0.0, 0.35, c2) * (1.0 - smoothstep(0.6, 1.0, c2));
    // tile sizes: with no variety they are all alike; with full variety most are small chips and a few are huge
    float tr = fract(g.x * 61.7 + g.y * 13.1);
    tileK = tr * tr;
    vec3 toCam = normalize(uCam - aPos);
    float fl = uTileFloat * uUnit * (0.15 + 1.2 * tileK) * life;
    p += toCam * fl * min(1.0, dist / (3.0 * uUnit)) * 0.6
       + fl * 0.5 * vec3(sin(uTileT * 0.11 + g.z * 6.283), 0.35 * sin(uTileT * 0.09 + g.y * 6.283) + 0.25, cos(uTileT * 0.1 + g.x * 6.283));
  }
  float gone = 0.0;
  if (uGust > 0.0) p = blown(p, aPos, h, vid * 0.3819, aCol.a * 53.0, vis, gone);
  // loosened points scatter and sink a little behind where they were
  p += (dir * (0.25 + 0.5 * h.y) - normalize(uCam - aPos) * 0.35) * edge * edge * 0.9 * uUnit;
#ifdef FOLLOW
  // a wet floor is drawn as one surface (floorProg), so the points that lie on it are left out; those on their way up stay
  if (isFloor && uFloor.z > 0.5 && distance(p, aPos) < 0.15 * uUnit && isPainted(warped() ? unbent(aPos) : aPos)) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
#endif
  vec2 wake = wakeMove(aPos, h, p); vis *= wake.y;
  p = pointerPush(p);
  // assemble: each point flies in from scattered dust, on its own delay
  float e = clamp(uAsm * 1.5 - h.y * 0.5, 0.0, 1.0);
  e = 1.0 - pow(1.0 - e, 3.0);
  p = mix(aPos + dir * (8.0 + 30.0 * h.z) * uUnit + vec3(0.0, 6.0 * uUnit * h.x, 0.0), p, e);

  if (uFloor.y > 0.5 && (warped() ? unbent(p).y : p.y) < uFloor.x) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
  vec4 clip = uProj * (uView * vec4(p, 1.0));
  gl_Position = clip;
  gFace = aNrm; gBlur = 0.7;      // (each point is a disc of the blur's size already)
  float raw = wake.x * ptBase * uPt * (1.0 + fr * uShimmer * 0.8 * uShimB.w) * (1.0 - 0.5 * lift) * (1.0 - 0.5 * gone) * (1.0 + 0.3 * min(ember, 2.5)) * (1.0 + 0.7 * scanAt(aPos) * min(uScan, 1.0)) * uFocal / max(clip.w, 1e-4), base = clamp(raw, 1.0, uMaxPx);
  // out-of-focus points grow into flat discs and are thinned out by area, which reads as bokeh
  float size = min(base + cocPx(clip.w) * 2.0, uMaxPx * 2.5);
  float spread = base / size;
  // a tile's size is set in the world, so near ones are big blocks and far ones small chips
  float tilePx = life * uTile * uUnit * 0.1 * exp(uTileVar * (3.4 * tileK - 1.3)) * uFocal / max(clip.w, 1e-4);
  // the grain itself becomes small square chips, wide enough to close into a painted surface
  float chips = 1.0;
#ifdef SOFT
  if (uSoftA.x > 1.5) chips = 0.0;       // (as glow or x-ray the grain stays fine; only the loose tiles are squares)
#endif
  size *= 1.0 + 1.6 * chips * min(uMosaic, 1.0) * (0.5 + 0.5 * tide);
  size = max(size, min(tilePx, uViewport.y * (0.07 + 0.07 * uTileVar)));
  vSq = uMosaic > 0.0 ? 1.0 + life : 0.0; if (chips < 0.5 && life < 0.001) vSq = 0.0;
  vis *= mix(1.0, 1.0 - 0.5 * tide * min(uMosaic, 1.0), step(life, 0.001)) * (1.0 - 0.8 * edge * (1.0 - 0.6 * step(0.001, life)));
  gl_PointSize = size;
  vCol = lightScene(aPos, aNrm.xyz, aNrm.w, wave(aPos, aCol.rgb, dist)) * (0.35 + 0.65 * e) * (1.0 + 0.9 * ember);
#ifdef FOLLOW
  #ifdef SOFT
  if (uSoftA.x > 1.5) { if (uVeilK.x > 0.5) vCol *= sqrt(textureLod(uVeil, vec3(clip.xy / clip.w * 0.5 + 0.5, sqrt(min(length(p - uCam) / uVeilK.y, 1.0))), 0.0).a); } else      // (fog only takes light away here: each point would add it once more)
  #endif
  vCol = veiled(vCol, p, clip, isLamp(texelFetch(uT2, at, 0).a));
#endif
#ifdef DOTS
  vCol *= uDotB.x * mix(0.45, 1.0, step(0.9, ring)) * (0.75 + 0.5 * r1.y) * (1.0 - uDotC.x * smoothstep(uDotC.y, uDotC.y + uDotC.z, d));      // (they are light: haze takes from it, and adds nothing)
  vCol *= mix(1.0, (uVeilK.x > 0.5 ? pow(textureLod(uVeil, vec3(clip.xy / clip.w * 0.5 + 0.5, sqrt(min(length(p - uCam) / uVeilK.y, 1.0))), 0.0).a, HAZED) : 1.0) * (1.0 - awayAt(length(p - uCam), true)), uDotB.w);
  { vec4 nr = uProj * vec4((uView * vec4(p, 1.0)).xyz * (1.0 - min((0.3 + uDotA.z) * uUnit / max(d, 1e-3), 0.5)), 1.0); gl_Position.z = nr.z / nr.w * clip.w; vDeep = clip.w;
    // out of focus a point is a disc: whether it shows is decided at its middle, or whatever stands before it would cut its shape into the disc
    if (uLens.x > 0.5) { vec2 uv = clamp(clip.xy / clip.w * 0.5 + 0.5, 0.001, 0.999); if (clip.w > 0.0) { float z = textureLod(uSoftDepth, uv, 0.0).r * 2.0 - 1.0; if (2.0 * uLens.y * uLens.z / (uLens.z + uLens.y - z * (uLens.z - uLens.y)) < nr.w) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; } } } }      // (as if a little nearer, so the towers' own walls do not cut them in half)
#endif
  if (uShimB.z > 0.0) { float tw = 0.5 + 0.5 * sin(uShimA.z * 9.0 * (0.5 + h.x) + h.y * 6.283); tw *= tw; vCol += (vCol * 3.0 + 0.12) * fr * uShimB.z * tw * tw; }
  vAway = awayAt(length(p - uCam),
#ifdef FOLLOW
    isLamp(texelFetch(uT2, at, 0).a));
#else
    false);
#endif
#ifdef DOTS
  vAway = 0.0;
#endif
#ifdef SOFT
  vCol = mix(vCol, uAwayC.rgb, vAway);
  vSoft = vec3(min(1.0, raw * raw), mix(1.0, 0.2 + 3.2 * pow(1.0 - abs(dot(normalize(aNrm.xyz + 1e-5), normalize(uCam - aPos))), 2.4), aNrm.w), clip.w);
#endif
  vSF = vec3(aCol.a, smoothstep(0.5 * uUnit, 1.8 * uUnit, length(p - uCam)) * SPREAD * vis, 1.0 - spread);
}`;
  const SH_PFS = `#version 300 es
precision highp float;
uniform float uTime; uniform vec4 uAwayC;
in vec3 vCol;
in vec3 vSF;
in float vSq, vAway;
out vec4 o;
void main(){
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  // mosaic draws flat squares; otherwise points are soft round dots
  if (vSq > 0.0) r2 = 0.0;
  if (r2 > 1.0) discard;
  float a = mix(exp(-r2 * 1.6), 1.0, vSF.z) * vSF.y;
  // blurred discs re-roll their dither every frame, so the eye blends them into soft translucent bokeh
  float roll = vSF.z > 0.15 ? fract(uTime * 7.31) * 113.0 : 0.0;
  float n = fract(sin(dot(gl_FragCoord.xy + vSF.x * 71.0 + roll, vec2(12.9898, 78.233))) * 43758.5453);
  if (a < n * 0.7 + 0.02) discard;
  o = vec4(mix(vCol * (0.8 + 0.2 * a), uAwayC.rgb, vAway), 1.0);
}`;
  // points that are light: added to the picture. Out of focus each opens into a disc
  const SH_DFS = `#version 300 es
precision highp float;
in vec3 vCol;
in vec3 vSF;
in float vSq, vAway, vDeep;
uniform highp sampler2D uSoftDepth; uniform vec4 uLens; uniform float uFocal, uFocus, uAperture, uMaxCoc;
out vec4 o;
float coc(float d){ return min(uAperture * uFocal * abs(1.0 / max(d, 1e-4) - 1.0 / uFocus), uMaxCoc); }
void main(){
  vec2 c = gl_PointCoord * 2.0 - 1.0; float r2 = vSq > 0.0 ? 0.0 : dot(c, c); if (r2 > 1.0) discard;
  float a = mix(exp(-r2 * 1.6), smoothstep(1.0, 0.85, r2), vSF.z) * vSF.y; if (a < 0.002) discard;
  // (only what is nearer and sharp stands out against the disc)
  if (uLens.x > 0.5) { float z = texelFetch(uSoftDepth, ivec2(gl_FragCoord.xy), 0).r * 2.0 - 1.0, d = 2.0 * uLens.y * uLens.z / (uLens.z + uLens.y - z * (uLens.z - uLens.y)); if (d < vDeep * 0.97) a *= smoothstep(0.15, 0.6, coc(d) / max(coc(vDeep), 0.5)); }
  float m = max(vCol.r, max(vCol.g, max(vCol.b, 1e-3))); o = vec4(vCol / m * (1.0 - exp(-m * 1.6)) * a, a);      // (bright ones keep their colour)
}`;
  const OWN = `vec3 ownColour(float n){ return n < 0.3 ? vec3(0.1, 0.72, 1.0) : n < 0.5 ? vec3(1.0, 0.42, 0.1) : n < 0.68 ? vec3(1.0, 0.12, 0.42) : n < 0.84 ? vec3(0.62, 0.25, 1.0) : vec3(0.8, 0.9, 1.0); }
`;
  const SH_LVS = `#version 300 es
precision highp float;
// Network: links between marked points, and the marks themselves, drawn as light added on top
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aTS;           // position along the link (0 to 1), per-link random
layout(location=2) in vec3 aOther;        // the link's other end, to find its direction on screen
layout(location=3) in float aSide;        // which edge of the ribbon this corner is on
uniform mat4 uView, uProj;
uniform vec2 uViewport;
uniform float uFocal, uUnit, uAsm, uNetGain, uNetPulse, uIsPoint, uLineW;
//#include copy
//#include wave
out vec3 vCol;
out vec3 vTS;
void main(){
  if (beyond(aPos, 0.5) || uIsPoint < 0.5 && beyond(aOther, 0.5)) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  vec3 at = placed(aPos), other = placed(aOther);
  vec4 vp = uView * vec4(pointerPush(at), 1.0);
  vec4 clip = uProj * vp;
  float dist = length(at - uCam);
  if (uIsPoint < 0.5) {
    // a link is a thin ribbon: push each corner sideways on screen by half the line width
    vec4 co = uProj * (uView * vec4(pointerPush(other), 1.0));
    if (clip.w < 0.05 * uUnit || co.w < 0.05 * uUnit) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    vec2 dir = (co.xy / co.w - clip.xy / clip.w) * uViewport;
    dir = normalize(dir + 1e-6) * (aTS.x < 0.5 ? 1.0 : -1.0);
    clip.xy += vec2(-dir.y, dir.x) * aSide * uLineW / uViewport * clip.w;
  }
  // draw as if half a metre nearer, so links lying on a surface aren't swallowed by its points
  vec4 near = uProj * vec4(vp.xyz * (1.0 - min(0.5 * uUnit / max(dist, 1e-4), 0.5)), 1.0);
  clip.z = near.z / near.w * clip.w;
  gl_Position = clip;
  gl_PointSize = clamp(0.09 * uUnit * uFocal / max(clip.w, 1e-4), 2.0, 14.0);
  // each end takes the color of the band it sits in, and flares as the front crosses it
  vCol = wave(at, vec3(0.75), dist) * uNetGain * (0.3 + frontAt(at, dist) * uNetPulse)
       * smoothstep(0.75, 1.0, uAsm) / (1.0 + dist / (25.0 * uUnit));
  vCol *= 1.0 - awayAt(dist, false);
  vTS = vec3(aTS, aSide);
}`;
  const SH_LFS = `#version 300 es
precision highp float;
uniform float uTime, uNetSignal, uIsPoint;
in vec3 vCol;
in vec3 vTS;
out vec4 o;
void main(){
  float a = 1.0 - vTS.z * vTS.z;          // soft edges across the ribbon
  if (uIsPoint > 0.5) { vec2 c = gl_PointCoord * 2.0 - 1.0; a = exp(-dot(c, c) * 3.0) * 1.6; }
  // signals: now and then a packet of light runs the length of a link
  float t = uTime * 0.45 * (0.6 + vTS.y) + vTS.y * 13.7;
  float gate = step(0.72, fract(sin(floor(t) * 12.9898 + vTS.y * 78.233) * 43758.5453));
  float d = vTS.x - fract(t);
  o = vec4(vCol * a * (1.0 + gate * exp(-d * d * 160.0) * uNetSignal * 4.0), 1.0);
}`;
  /* The see-through ways of drawing points: nothing is sorted, all points of a pixel are added up and softPass makes the picture of the sums.
     uSoftA: which one (1 see-through, 2 glow, 3 x-ray), opacity, how far light from behind comes through, edges; uSoftB: brightness, how far x-rays reach, near, far */
  const SH_PFS_SOFT = `#version 300 es
precision highp float;
uniform highp sampler2D uSoftDepth;        // how far away the front-most points are
uniform vec4 uSoftA, uSoftB;
in vec3 vCol;
in vec3 vSF;
in float vSq;
in vec3 vSoft;
layout(location=0) out vec4 o;
layout(location=1) out vec4 oSum;
void main(){
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = vSq > 0.0 ? 0.0 : dot(c, c);
  if (r2 > 1.0) discard;
  float a = mix(exp(-r2 * 1.6), 1.0, vSF.z) * vSF.y * vSoft.x;
  float n = uSoftB.z, f = uSoftB.w, z = texelFetch(uSoftDepth, ivec2(gl_FragCoord.xy), 0).r, front = 2.0 * n * f / (f + n - (z * 2.0 - 1.0) * (f - n));
  float behind = max(0.0, vSoft.z / front - 1.02);
  vec3 lin = min(vCol * vCol, vec3(6.0));                    // (light adds up as light, not as screen values)
  if (uSoftA.x < 1.5) {
    float al = a * (1.0 - pow(1.0 - uSoftA.y, 0.6)), w = al * exp(-behind * mix(1.0, 30.0, uSoftA.y * uSoftA.y));
    o = vec4(vCol * w, al); oSum = vec4(w);
  } else if (uSoftA.x < 2.5) {
    // a small light: a bright core and a wide halo that has faded to nothing before the dot ends, so no disc shows. The wider, the fainter: it gives off the same light
    float r = sqrt(r2), wide = uSoftB.y, core = exp(-r2 * wide * wide * 2.2), halo = (1.0 - r) * (1.0 - r) * (1.0 - r) / (0.12 + r);
    float lamp = vSq > 0.0 ? 0.16 : core * 1.5 + halo * 0.7 / wide;
    float shine = dot(vCol, vec3(0.3, 0.59, 0.11));          // (what is bright in the scene shines far more than what is dim)
    o = vec4(lin * (0.35 + 2.6 * shine) * lamp * vSF.y * vSoft.x * exp(-behind * 14.0 * (1.0 - uSoftA.z)), 0.0); oSum = vec4(0.0);
  } else {
    float d = a * mix(1.0, vSoft.y, uSoftA.w) * (0.25 + 1.5 * sqrt(dot(vCol, vec3(0.3, 0.59, 0.11)))) * exp(-vSoft.z / uSoftB.y);
    o = vec4(lin * d, 0.0); oSum = vec4(d);
  }
}`;
  // signs that flicker: how bright a spot is now, by whose light it has (number, share, twice; a store's `who`) and how high each sign burns
  const SH_FLICK = `
uniform highp sampler2D uWho, uLevels, uFloorWho; uniform float uFlick;
float burning(vec4 w){
  w = floor(w * 255.0 + 0.5);
  float a = texelFetch(uLevels, ivec2(int(w.x), 0), 0).r, b = texelFetch(uLevels, ivec2(int(w.z), 0), 0).r;
  return sqrt(max(0.0, 1.0 - (w.y * (1.0 - a) + w.w * (1.0 - b)) / 255.0));      // (light is halved: the colour isn't)
}`;
  /* a scene of blocks that move (store.hall: corridor.js). Its who says of every splat: which block (10 bits) and which wall, a number of its own, and more. What each block does now stands
     in uLevels, row 0: how far it has moved out of its wall, how bright it flashes; row 1: the balls of light, where each is and how bright. Lines have a texture of points of their own kind */
  const SH_HALL = `
uniform vec4 uHall, uHallB, uHallC, uHallD;      // how bright: edges, grid, streaks, balls; length of the hallway (0: another scene), the streaks' clock, grain, light on the walls; the streaks' colour, and whether the flat floor lies there; the edges' colour, how long a streak's tail is
bool halled(){ return uHallB.x > 0.5; }
int hallPart(float w){ return int(w / 262144.0); }
// moves p to where it is now; false: it is not there (the floor's blocks, or the flat floor instead of them)
bool hallAt(inout vec3 p, float w, vec4 who){
  ivec4 k = ivec4(who * 255.0 + 0.5); int id = k.x + ((k.y & 63) << 8), wall = k.y >> 6, part = hallPart(w);
  if (part == 7) return uHallC.w > 0.5;
  if (wall == 2 && uHallC.w > 0.5) return false;
  if (part == 1 && uHall.x < 0.004 || part == 2 && uHall.y < 0.004 || part == 4 && uHall.z < 0.004 || part == 6 && uHall.w < 0.004) return false;
  if (part == 6) { p += texelFetch(uLevels, ivec2(k.z, 1), 0).xyz; return true; }
  float d = texelFetch(uLevels, ivec2(id, 0), 0).x; p += d * (wall == 0 ? vec3(1.0, 0.0, 0.0) : wall == 1 ? vec3(-1.0, 0.0, 0.0) : wall == 2 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, -1.0, 0.0)); return true;
}
// its light. at: where it belongs, roll: two chance numbers, for the grain (points only)
vec3 hallLight(vec3 col, vec3 at, float w, vec4 who, vec2 roll){
  ivec4 k = ivec4(who * 255.0 + 0.5); int part = hallPart(w); float flash = part == 7 ? 0.0 : texelFetch(uLevels, ivec2(k.x + ((k.y & 63) << 8), 0), 0).y, h = who.z, up = who.w;
  vec3 line = uHallD.rgb, run = uHallC.rgb;
  if (part == 1) return line * (uHall.x * (up > 0.0 ? 0.55 : 1.0) * (0.55 + 0.35 * h) + flash * 1.2);
  if (part == 2) return line * (uHall.y * 0.6 + flash * 0.3);
  if (part == 6) return line * uHall.w * 1.5 * texelFetch(uLevels, ivec2(k.z, 1), 0).w;
  if (part == 4) {      // light runs along every streak in a few long comets, each streak at a speed of its own
    float n = 1.0 + floor(fract(h * 37.3) * 4.0), way = fract(h * 91.7) < 0.75 ? 1.0 : -1.0, f = fract(way * at.z / uHallB.x * n + uHallB.y * n * (0.4 + fract(h * 53.1)) + h * 7.0), tail = mix(9.0, 1.6, uHallD.w), l = up * uHall.z * (0.5 + 2.1 * pow(f, tail) * smoothstep(1.0, 0.985, f));
    vec3 tint = mix(run, vec3(1.0), 0.18) + vec3(0.0, 0.22, 0.0) * step(0.8, fract(h * 17.9));      // (some lean toward green)
    return mix(mix(run, tint, 0.6) * l * 1.25, (tint * 0.4 + 0.75) * l, smoothstep(0.35, 1.3, l)) + run * flash * 0.4 * up;
  }
  vec3 c = col + run * up * uHall.z * uHallB.w * (roll.x > 0.9999 ? 0.13 : 0.1 + 0.9 * roll.y * roll.y * roll.y); float grain = uHallB.z; c *= 0.7 + 0.6 * h;
  c += line * step(roll.x, 0.22 * grain) * (0.05 + 0.6 * roll.y * roll.y) * min(1.0, grain * 1.5) + line * flash * (0.05 + 0.5 * step(roll.x, 0.35) * roll.y); return c;
}
`;
  const SH_VS = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
layout(location=0) in uint aIdx;          // sorted splat index, one per instance
uniform highp sampler2D uT0;               // xyz position, w = two log-scale bytes
uniform usampler2D uT3;                    // what the sun needs to know (relit)
uniform usampler2D uT1;                    // third log-scale byte, quaternion xyz bytes
uniform sampler2D uT2;                     // rgb, opacity
uniform mat4 uView, uProj;
uniform vec2 uViewport;
uniform float uFocal, uUnit, uFill, uMistFar, uThin, uUnder; uniform vec2 uFew, uPetals;      // (uFew: the least share kept however far, and how much further than uThin wires and other thin things are all kept, 0 = always)
                                                       // (uPetals: how much further than uThin they are all kept, and whether they have an edge)
uniform highp sampler3D uMistTex; uniform vec4 uMist, uMistTint; uniform vec3 uMistAlong, uMistLo, uMistSize;
const float SKYFOG = 15.0;                 // how far away the sky counts as, for the fog
//#include copy
//#include wave
//#include leaf
//#include flick
//#include lit
//#include veil
out vec4 vCol;
out vec2 vP;
out float vEdge;
out vec4 vRise; out float vAhead; out vec3 vHot;             // (Up each building) how far over the scan's line this corner lies, how wide the lens makes the line, in use; what the line adds here at its brightest
#ifdef WALLS
out float vBack;
#endif
void main(){
  vEdge = 0.0; vRise = vec4(0.0); vAhead = 0.0; vHot = vec3(0.0); gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  uint idx = aIdx; if (uBent > 0.5) { gCopy = int(aIdx >> 28u); idx &= 0x0fffffffu; }
  ivec2 tc = ivec2(int(idx & 2047u), int(idx >> 11u));
  vec4 a = texelFetch(uT0, tc, 0); if (left(a.w)) return; if (a.w >= 2097152.0) a.y += bob(a.w, floor(texelFetch(uWho, tc, 0).r * 255.0 + 0.5));
  if (uFarOnly != 0.0 && (distance(a.xyz, uFarAt) > uFloor.w) != (uFarOnly > 0.0)) return;
  if (uFarOnly <= 0.0 && beyond(a.xyz, fract(float(idx & 65535u) * 0.618034))) return;
  if (uFloor.z > 0.5 && isGround(a.w) && isPainted(laid(a.xyz))) return;
  vec4 mine = vec4(0.0); if (halled()) { mine = texelFetch(uWho, tc, 0); if (!hallAt(a.xyz, a.w, mine)) return; }
  float thin = 1.0; mat3 spun = mat3(1.0);
  if (isLoose(a.w)) { vec3 lh = fract(vec3(float(idx % 9973u), float(idx % 7919u), float(idx % 6007u)) * vec3(0.7548777, 0.5698403, 0.6180340)); spun = tumble(lh); a.xyz = fallen(a.xyz, lh, thin); }
  vec3 at = placed(a.xyz), p = at, wh = fract(vec3(float(idx % 9973u), float(idx % 7919u), float(idx % 6007u)) * vec3(0.7548777, 0.5698403, 0.6180340)); vec2 wake = wakeMove(at, wh, p); p = pointerPush(p);
  if (wake.y < 0.01) return;
  if (uFloor.z > 0.5 && uFarOnly <= 0.0 && (uBent > 0.5 ? behindFloor(at, uCam) : at.y < uFloor.x)) return;
  uint sw = uint(a.w);
  vec4 t = uView * vec4(p, 1.0);
  if (t.z > -0.15 * uUnit) return;
  vec4 clip = uProj * t;
  float lim = 1.3 * clip.w + (uPetals.y > 2.5 ? 2.0 * uProj[1][1] * exp(float(sw & 255u) / 16.0 - 10.0) : 0.0);
  if (abs(clip.x) > lim || abs(clip.y) > lim) return;

  uvec4 b = texelFetch(uT1, tc, 0);
  vec4 col = texelFetch(uT2, tc, 0); if (uSunD.w > 0.5) col.rgb = relit(col.rgb, texelFetch(uT3, tc, 0), isLoose(a.w)); if (uFlick > 0.5) col.rgb *= burning(texelFetch(uWho, tc, 0)); if (halled()) col.rgb = hallLight(col.rgb, a.xyz, a.w, mine, vec2(1.0));
  // leaves far away are smaller than a pixel: past uThin fewer and fewer of them are drawn, each a little larger for the ones that are missing
  float room = 1.0;
  bool petal = uPetals.x > 0.0 && col.a > 0.994 && col.a < 0.998;
  bool land = uUnder > 0.5 && col.a > 0.978 && col.a < 0.990;      // (open land: its wide splats thin out too, only much later)
  bool wire = uFew.y > 0.0 && !petal && !land && col.a < 0.998;
#ifdef WALLS
  // pieces smaller than a pixel or two (more, the deeper in the fog) are drawn fewer and larger, and none where the fog hides them. The same sum as in sortSeen
  { float l = length(t.xyz), g = 2.0 * exp((float(sw & 255u) + float((sw >> 8u) & 255u)) / 32.0 - 10.0) * uFocal / l / (1.1 + l / (45.0 * uUnit)), share = min(1.0, g * g), mine = fract(float(idx & 65535u) * 0.618034), all = share * (1.0 - smoothstep(0.8, 1.0, l / uFew.y));
    if (mine > all) return;
    room = mix(1.2, 1.0, smoothstep(0.6, 1.0, share)) / sqrt(max(share, 0.01)); if (all < 1.0) col.a *= smoothstep(0.0, 0.12, (all - mine) / all); }
#else
  if (uThin > 0.0 && (petal || land || wire || col.a > 0.998)) {
    float share = max(pow(min(1.0, uThin * (petal ? uPetals.x : land ? 8.0 : wire ? uFew.y : 1.0) / length(t.xyz)), 1.4), uUnder > 0.5 ? 0.03 : uFew.x), mine = fract(float(idx & 65535u) * 0.618034);
    if (mine > share) return;
    room = uPetals.y > 1.5 ? 1.0 : 1.0 / sqrt(share); if (!land) col.a *= share > 0.999 ? 1.0 : smoothstep(0.0, 0.12, (share - mine) / share);
  }
#endif
  if (uUnder > 0.5 && col.a > 0.986 && col.a < 0.990) { col.a = smoothstep(0.7, 1.5, length(t.xyz) / uThin); if (col.a < 0.01) return; }      // (a closed layer under the fine ones: only needed where those thin out)
  if (uSunny.w > 0.0 && texelFetch(uT2, tc, 0).a > 0.998) col.rgb = throughLeaf(col.rgb, at);
  vec3 sc = room * exp(vec3(float(sw & 255u), float((sw >> 8u) & 255u), float(b.x)) / 16.0 - 10.0) * uFill * wake.x; col.a *= wake.y;
  vec3 q = vec3(b.yzw) / 127.5 - 1.0;
  float qw = sqrt(max(0.0, 1.0 - dot(q, q)));
  mat3 R = mat3(
    1.0 - 2.0 * (q.y * q.y + q.z * q.z), 2.0 * (q.x * q.y + qw * q.z), 2.0 * (q.x * q.z - qw * q.y),
    2.0 * (q.x * q.y - qw * q.z), 1.0 - 2.0 * (q.x * q.x + q.z * q.z), 2.0 * (q.y * q.z + qw * q.x),
    2.0 * (q.x * q.z + qw * q.y), 2.0 * (q.y * q.z - qw * q.x), 1.0 - 2.0 * (q.x * q.x + q.y * q.y));
  R = spun * R; sc *= thin;
  R = mat3(turned(R[0]), turned(R[1]), turned(R[2]));
  mat3 N = mat3(uView) * R * mat3(sc.x, 0.0, 0.0, 0.0, sc.y, 0.0, 0.0, 0.0, sc.z);
  mat3 S = N * transpose(N);                 // covariance in camera space

  // project the 3D gaussian to a 2D one on screen (pixels)
  float iz = -1.0 / t.z;
  vec3 j0 = vec3(uFocal * iz, 0.0, uFocal * t.x * iz * iz);
  vec3 j1 = vec3(0.0, uFocal * iz, uFocal * t.y * iz * iz);
  float cr = cocPx(-t.z) * 0.5, lp = (uPetals.y > 2.5 && isLamp(col.a) ? 0.7 : 0.3) + cr * cr;     // 0.3 keeps sub-pixel splats visible; the rest is defocus
  float ca = dot(j0, S * j0) + lp, cb = dot(j0, S * j1), cc = dot(j1, S * j1) + lp;
  // widened splats are faded by the same factor, so thin needles don't glare and blur doesn't add light
  float comp = sqrt(clamp(((ca - lp) * (cc - lp) - cb * cb) / (ca * cc - cb * cb), 0.0, 1.0));
  if (uPetals.y > 2.5 && isLamp(texelFetch(uT2, tc, 0).a)) comp = pow(comp, 0.45);      // (a lamp too far off to have a size still shines)
  float mid = 0.5 * (ca + cc), rad = length(vec2(0.5 * (ca - cc), cb));
  float l1 = mid + rad, l2 = max(mid - rad, 0.1);
  vec2 dir = abs(cb) < 1e-6 ? (ca >= cc ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) : normalize(vec2(cb, l1 - ca));
  vec2 major = min(sqrt(2.0 * l1), 1024.0) * dir;
  vec2 minor = min(sqrt(2.0 * l2), 1024.0) * vec2(dir.y, -dir.x);
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 4.0 - 2.0;
  if (petal) vEdge = uPetals.y * smoothstep(1.2, 3.0, sqrt(l2)) * smoothstep(0.75, 0.97, comp);      // (a petal seen near and sharp has an edge; a blurred one is a soft blob)
  if (vEdge > 0.99) c *= 0.63;      // (nothing of it lies outside its edge)
  // a scene of flat walls and windows (store.crisp 2): seen near, every splat is the tile it stands for, with straight sides that lean as the wall does
  if (uPetals.y > 1.5) {
    float e = smoothstep(0.8, 2.2, sqrt(l2)) * smoothstep(0.7, 0.95, comp) * (uPetals.y > 2.5 ? 1.0 : smoothstep(0.5, 0.3, sc.x / uUnit * 2.0));
    if (uPetals.y > 3.2) e = l2 > 0.45 && comp > 0.3 ? 1.0 : 0.0;      // (store.crisp 3.5, a road seen along its length: a tile stays the exact piece it is until it is thinner than a pixel, or lines show between them)
    if (e > 0.0) { vec2 u = vec2(dot(j0, N[0]), dot(j1, N[0])), v = vec2(dot(j0, N[1]), dot(j1, N[1])); major = min(1.0, 1024.0 / max(length(u), 1.0)) * 1.4142 * u; minor = min(1.0, 1024.0 / max(length(v), 1.0)) * 1.4142 * v; if (e > 0.99) c *= 0.5; vEdge = -e; }
  }
  gl_Position = vec4(clip.xy / clip.w + (c.x * major + c.y * minor) * 2.0 / uViewport, 0.0, 1.0);
  // (store.crisp 3: tiles of any size, which hide what lies behind them as walls do. Seen near, each is drawn as the flat piece it is, its corners where they are; what is laid
  // over a wall, a sign's letters, counts as a little nearer)
  if (uPetals.y > 2.5) {
    if (uBare.x > 3.5 && abs(R[2].y) < 0.6 && abs(texelFetch(uT2, tc, 0).a * 255.0 - 254.0) < 0.5) { float m = max(max(col.r, col.g), max(col.b, 0.01)); col.rgb = m * pow(col.rgb / m, vec3(3.2)); }      // (letters without their board take its colour)
    if (vEdge < -0.99) { c *= min(vec2(1.0), 0.74 + 2.2 / max(vec2(length(vec2(dot(j0, N[0]), dot(j1, N[0]))), length(vec2(dot(j0, N[1]), dot(j1, N[1])))), 0.1)); gl_Position = uProj * vec4(t.xyz + 1.4142 * (c.x * N[0] + c.y * N[1]), 1.0); }
    vec4 q = uProj * vec4(0.0, 0.0, t.z + (vEdge < -0.99 ? 1.4142 * (c.x * N[0].z + c.y * N[1].z) : 0.0) + (abs(texelFetch(uT2, tc, 0).a * 255.0 - 254.0) < 0.5 ? 0.06 * uUnit : 0.004 * uUnit), 1.0); gl_Position.z = clamp(q.z / max(q.w, 1e-3), -1.0, 1.0) * gl_Position.w;
#ifdef WALLS
    vBack = -0.5 * uProj[3][2] * 0.03 * uUnit / (t.z * t.z);
#endif
  }
  // (a street that winds may pass before a part of itself: the wet floor's depths hide what lies behind it. A little nearer than it is, for what stands on it)
  if (warped() && uPetals.y < 2.5) { vec4 q = uProj * vec4(t.xyz * max(0.94 + 0.25 / t.z, 0.4), 1.0); gl_Position.z = clamp(q.z / q.w, -0.999, 0.999); }
  vP = c;

  // a splat is a flattened blob, so its thinnest axis is the surface normal
  vec3 nrm = sc.x < sc.y ? (sc.x < sc.z ? R[0] : R[2]) : (sc.y < sc.z ? R[1] : R[2]);
  float smin = min(sc.x, min(sc.y, sc.z)), smax = max(sc.x, max(sc.y, sc.z));
  float flatness = clamp(1.0 - smin / max(sc.x + sc.y + sc.z - smin - smax, 1e-9), 0.0, 1.0);
  // (full splats leave no depths behind, so in a scene with a sun each brings the haze that lies before it)
  if (uMist.x > 0.0) {
    vec3 to = p - uCam, sum = vec3(0.0); float far = length(to), T = 1.0; to /= far; float reach = min(far, uMistFar), s = max(dot(to, uSunny.xyz), 0.0), jit = fract(float(idx) * 0.618034);
    for (int i = 0; i < 6; i++) { float a = (float(i) + jit) / 6.0; vec3 m = uCam + to * reach * a * sqrt(a); vec4 e = textureLod(uMistTex, (m - uMistAlong * floor(m.z / uMistAlong.z) - uMistLo) / uMistSize, 0.0); e.rgb = uMistTint.rgb * (uMistTint.w > 0.5 ? vec3(max(e.r, max(e.g, e.b))) : e.rgb); float thick = e.a * uMist.x * reach * 1.5 * sqrt(a) / 6.0; sum += T * thick * uMist.z * e.rgb; T *= exp(-thick * uMist.w); }
    sum *= 0.12 + uMist.y + 0.35 * s * s + 1.0 * pow(s, 12.0) + 2.4 * pow(s, 90.0); col.rgb = 1.0 - (1.0 - col.rgb * pow(T, 1.0 / 2.2)) * (1.0 - pow(1.0 - exp(-sum), vec3(0.68)));
  }
  // the scene's own sky is no wall far away: it takes no lamplight and no waves, and only a little of the fog
  gFace = vec4(nrm, flatness); gBlur = 0.7;
  bool sky = uSkyOwn > 0.5 && uFloor.w > 0.0 && distance(a.xyz, uFarAt) > uFloor.w;
  // a scan that climbs the walls is drawn pixel by pixel, as the pieces of a wall are larger than its line: here only what the line would add
  float riseH; vec4 riseGo; bool climbs = rises() && !sky && riseUp(p, riseH, riseGo); if (climbs) gHot = 0.0;
  vCol = vec4(sky ? mix(uBg, col.rgb, exp(-SKYFOG * uUnit * uFog)) : veiled(lightScene(p, nrm, flatness, wave(p, col.rgb, length(p - uCam))), p, clip, isLamp(texelFetch(uT2, tc, 0).a)), col.a * comp);
  if (climbs) {
    // it is a light that runs up the wall, so it shows through fog as lamps do
    vec3 lit = uScanC * uScan * (0.5 + dot(col.rgb, vec3(0.3, 0.59, 0.11))) + 1.5 * uScanDim * col.rgb; vHot = veiled(lit, p, clip, true) - veiled(vec3(0.0), p, clip, true);
    vec3 to = warped() ? bentAt(unbent(p)) * vec3(0.0, 1.0, 0.0) : vec3(0.0, 1.0, 0.0), see = p - uCam; float far = max(length(see), 1e-4), nv = dot(nrm, see / far); see /= far;
    vec3 slope = mix(to - see * dot(to, see), to - nrm * dot(to, see) / (nv < 0.0 ? min(nv, -0.08) : max(nv, 0.08)), flatness);
    vAhead = min((riseGo.z - riseGo.y) / riseGo.x, 1e5 * uScanW); vRise = vec4(riseH - riseGo.y / riseGo.x + (vEdge < 0.0 ? 1.4142 * dot(to, c.x * R[0] * sc.x + c.y * R[1] * sc.y) : 0.0), uAperture > 0.0 ? 0.5 * cocPx(far) * far / uFocal * min(length(slope), 12.0) : 0.0, gPack.y, gPack.x);
    if (uAwayC.a > 0.0) vHot *= 1.0 - awayAt(length(p - uCam), isLamp(texelFetch(uT2, tc, 0).a));
  }
  if (uAwayC.a > 0.0) vCol = uFloor.w > 0.0 && distance(a.xyz, uFarAt) > uFloor.w ? vec4(0.0) : vec4(mix(vCol.rgb, uAwayC.rgb, awayAt(length(p - uCam), isLamp(texelFetch(uT2, tc, 0).a))), vCol.a);
}`;
  // the line of a scan that climbs, d over it; soft: how much the lens widens it. Never thinner than a pixel, or it would flicker far away
  const SH_LINE = `uniform float uScanW;
// at: how far above the first line, how soft the lens makes it, how many lines, how far apart
float climbed(float d, vec4 at, float px, float w){
  float c = max(at.y + px, 1e-5), below = 0.0;
  if (at.z > 1.5 && d < 0.0) { float k = min(at.z - 1.0, floor(-d / at.w)); d += k * at.w; if (k < at.z - 1.5) { float e = d + at.w; below = exp(-e * e / (w * w)) * uScanW / w; } }
  return below + exp(-d * d / (w * w)) * uScanW / w + exp(min(d, 0.0) / (uScanW * 8.0)) * 0.3 * (1.0 - smoothstep(-c, c, d));
}
// ahead: how much farther up the lines of the time before are
float climbing(vec4 at, float ahead){ float px = fwidth(at.x), w = sqrt(uScanW * uScanW + 0.5 * at.y * at.y + 0.4 * px * px); return max(climbed(at.x, at, px, w), climbed(at.x - ahead, at, px, w)); }`;
  const SH_FS = `#version 300 es
precision highp float;
in vec4 vCol;
in vec2 vP;
in float vEdge;
in vec4 vRise; in float vAhead; in vec3 vHot;
#ifdef WALLS
in float vBack;
#endif
out vec4 o;
//#include line
void main(){
  float A = -dot(vP, vP);
  if (A < -4.0) discard;
  float al = exp(A);
  if (vEdge > 0.0) { vec2 q = abs(vP); float r = max(max(q.x, q.y), (q.x + q.y) * 0.74), w = fwidth(r); al = mix(al, smoothstep(1.12 + w, 1.12 - w, r), vEdge); }
  else if (vEdge < 0.0) { vec2 q = abs(vP), w = fwidth(vP) * 0.7, m = vec2(0.72);
#ifdef WALLS
    m += w;
#endif
    al = mix(al, smoothstep(m.x + w.x, m.x - w.x, q.x) * smoothstep(m.y + w.y, m.y - w.y, q.y), -vEdge); }      // (walls: whole up to their edge, or a line of what is behind them shows between two pieces)
  al *= vCol.a;
#ifdef WALLS
  // the soft rim of a piece lies a little farther back, so that the piece beside it covers it and no line of what is behind shows between the two
  if (al < 0.1) discard;
  gl_FragDepth = gl_FragCoord.z + (al < 0.97 ? vBack : 0.0);
#endif
  o = vec4((vRise.z > 0.0 ? max(vCol.rgb + vHot * climbing(vRise, vAhead), 0.0) : vCol.rgb) * al, al);
}`;

  /* A floor that is wet: one smooth surface where the floor's splats were, painted with their colours, with the scene mirrored in it. Between the puddles the
     ground is only damp: the mirror image is dull there and drawn out toward you, as on wet asphalt. Drops of rain leave rings. */
  const SH_FVS = `#version 300 es
precision highp float;
uniform mat4 uView, uProj; uniform vec4 uBox; uniform float uUnit, uStrip;      // (uStrip: in how many pieces along the street, so that it can bend)
//#include copy
out vec3 vP, vL, vS;
void main(){
  vec2 k = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1) / uStrip);
  vL = vec3(mix(uBox.x, uBox.z, k.x), uFloor.x, mix(uBox.y, uBox.w, k.y)); vS = laid(vL); vP = placed(vL);
  gl_Position = uProj * (uView * vec4(vP, 1.0));
}`;
  // open land made in code brings its ground as one closed surface too (store.bed). In points it lies under them, so that the gaps between them show sand and never
  // what is behind the hill. Where the points fly in, it comes up from below with them
  const SH_BVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aAt;
layout(location=1) in vec4 aCol;
layout(location=2) in uvec4 aLit;
uniform mat4 uView, uProj; uniform float uUnit, uAsm;
//#include copy
//#include lit
out vec3 vP, vL, vC;
void main(){
  vL = aAt; vC = uSunD.w > 0.5 ? relit(aCol.rgb, aLit, false) : aCol.rgb; vP = placed(aAt); vP.y -= (1.0 - uAsm) * (1.0 - uAsm) * 60.0 * uUnit;
  gl_Position = uProj * (uView * vec4(vP, 1.0));
}`;
  const SH_BFS = `#version 300 es
precision highp float;
uniform mat4 uView; uniform vec2 uViewport; uniform float uFocal, uUnit, uTime;
//#include copy
//#include wave
in vec3 vP, vL, vC;
out vec4 o;
float grain(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
void main(){
  float dist = length(vP - uCam); vec3 n = normalize(cross(dFdx(vP), dFdy(vP))), c = vC;
  c *= 1.0 + 0.24 * (grain(floor(vL / uUnit * 90.0)) - 0.5) * smoothstep(14.0, 3.0, dist / uUnit);
  if (n.y < 0.0) n = -n; gFace = vec4(n, 1.0);
  o = vec4(mix(lightScene(vP, n, 0.9, wave(vP, c, dist)), uAwayC.rgb, awayAt(dist, false)), 1.0);
}`;
  const SH_RAIN_HEAD = `uniform float uTime; float h2(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
`;
  const SH_RAIN = `// rings from drops of rain: each square of ground has its own drop now and then. Gives the slope of the water, and how much light the rings catch
vec3 rain(vec2 p, float many){
  vec3 s = vec3(0.0);
  for (int k = 0; k < 4; k++) {
    vec2 q = p * (1.0 + 0.31 * float(k)) + float(k) * 13.7, c = floor(q); float t = uTime * (0.95 + 0.2 * float(k)) + h2(c + 5.0 * float(k)) * 9.0, n = floor(t); t -= n;
    if (h2(c + n * 1.7 + 31.0) > many) continue;
    vec2 at = c + 0.32 + 0.36 * vec2(h2(c + n * 3.1), h2(c + n * 5.3 + 9.0)), d = q - at; float r = length(d), w = r - t * 0.46, on = (1.0 - t) * (1.0 - t) * smoothstep(0.32, 0.22, r - 0.1);
    float ring = cos(w * 34.0) * exp(-w * w * 130.0) * on;
    s += vec3(d / max(r, 1e-3) * ring, max(ring, 0.0) + exp(-r * r * 900.0) * smoothstep(0.12, 0.0, t));      // (a splash where it lands)
  }
  return s;
}`;
  const SH_FFS = `#version 300 es
precision highp float;
uniform mat4 uView; uniform vec2 uViewport; uniform float uFocal, uUnit, uTime, uAsm;
uniform sampler2D uFloorTex, uMirror;
uniform vec4 uBox, uWetC;                 // ...; how high running water's waves are (0: it stands), how far it has run, which way
uniform float uDrop;                      // how wide the rings of rain grow
uniform vec4 uWetA, uWetB;          // wet, puddles, streaks, reflection; rain, water over the floor, painted floor there is, darker
//#include copy
//#include wave
//#include flick
in vec3 vP, vL, vS;                       // where it is seen, where in its own copy, where in the street
out vec4 o;
float h2(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float cloud(vec2 p){ return vn(p) * 0.52 + vn(p * 2.03 + 7.1) * 0.27 + vn(p * 4.1 + 3.7) * 0.14 + vn(p * 8.3 + 1.9) * 0.07; }
//#include rain
// running water: waves of several sizes carried along, long ones slowly and small ones faster, pulled out in the direction it runs
float swell(vec2 q, float t, float fine){
  q.y += 0.5 * sin(q.x * 0.42 - t * 0.3) + 0.22 * sin(q.x * 1.1 - t * 0.7 + q.y * 0.6);
  return vn(vec2(q.x * 0.5 - t * 0.7, q.y * 1.3)) * 0.9 + vn(vec2(q.x * 1.2 - t * 1.5 + 9.0, q.y * 3.1 + 4.0)) * 0.42
       + fine * (vn(vec2(q.x * 2.9 - t * 3.6 + 2.0, q.y * 6.7)) * 0.19 + vn(vec2(q.x * 6.5 - t * 8.6, q.y * 13.0 + 7.0)) * 0.085);
}
void main(){
  if (beyond(vL, 0.5)) discard;
  vec3 toCam = uCam - vP; float dist = length(toCam); vec3 V = toCam / max(dist, 1e-4), up = vec3(0.0, 1.0, 0.0); if (warped()) { gBent = bentAt(vS); up = normalize(gBent * up); }
  vec4 alb = vec4(0.012, 0.02, 0.024, 1.0);
  bool painted = uWetB.z > 0.5;
  if (painted) { alb = texture(uFloorTex, (vL.xz - uBox.xy) / (uBox.zw - uBox.xy)); if (alb.a < 0.5) discard; alb.rgb /= alb.a; if (uFlick > 0.5) alb.rgb *= burning(texture(uFloorWho, (vL.xz - uBox.xy) / (uBox.zw - uBox.xy))); }
  vec2 g = vS.xz / uUnit; float flood = painted ? smoothstep(0.0, 0.12, uWetB.y) : 1.0;
  // where water stands: the low places of an uneven ground
  float level = vn(g * 0.36 + 3.0) * 0.6 + vn(g * 0.83 + 9.0) * 0.3 + vn(g * 2.6) * 0.08 + vn(g * 9.0) * 0.02, cut = mix(0.86, 0.2, uWetA.y);
  float close = 1.0 / (1.0 + dist / (7.0 * uUnit)), run = min(1.0, uWetC.x), high = 0.0; vec2 waves = vec2(0.0);
  if (uWetC.x > 0.0) {
    vec2 q = vec2(dot(g, uWetC.zw), dot(g, vec2(-uWetC.w, uWetC.z))); float t = uWetC.y, fine = smoothstep(0.2, 0.6, close), e = 0.03 + 0.06 * (1.0 - fine);
    high = swell(q, t, fine); vec2 w = (vec2(swell(q + vec2(e, 0.0), t, fine), swell(q + vec2(0.0, e), t, fine)) - high) / e;
    waves = (uWetC.zw * w.x + vec2(-uWetC.w, uWetC.z) * w.y) * uWetC.x; level += run * 0.16 * (high - 0.8);
  }
  float pool = max(smoothstep(cut - 0.03, cut + 0.05, level) * step(0.001, uWetA.y), flood); pool = mix(pool, 1.0, 0.75 * run); float rim = 1.0 - pool;
  // the grain of the ground breaks the mirror up; water lies still but for the rain and a slow breath of wind
  vec2 slope = (vec2(vn(g * 38.0), vn(g * 38.0 + 57.0)) - 0.5) * 0.35 * rim * close;
  slope += pool * 0.02 * (vec2(cloud(g * 1.3 + uTime * 0.13), cloud(g * 1.3 - uTime * 0.11 + 40.0)) - 0.5);
  slope += waves * 0.13 * pool * (0.12 + 0.88 * close);
  float splash = 0.0;
  if (uWetB.x > 0.0) { vec3 d = rain(g * 0.75 / uDrop, 0.12 + 0.88 * uWetB.x) * mix(0.35, 1.0, pool) * pow(close, 0.35); slope += d.xy * 0.75; splash = d.z; }
  vec3 sv = vec3(slope.x, 0.0, slope.y); if (warped()) sv = gBent * sv; sv = mat3(uView) * sv;
  vec2 uv = gl_FragCoord.xy / uViewport, off = vec2(sv.x, -sv.z) * uFocal * 0.35 / uViewport.y * vec2(uViewport.y / uViewport.x, 1.0) * 0.28;
  // the mirror image, drawn out up and down where the ground is rough
  float rough = mix(uWetA.z, uWetA.z * 0.06, pool), span = rough * 0.16, lod = 0.6 + rough * 2.6, tilt = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))));
  vec3 mir = vec3(0.0); float sum = 0.0;
  for (int i = 0; i < 11; i++) {
    float k = (float(i) + tilt) / 11.0 * 2.0 - 1.0, w = exp(-2.2 * k * k); vec2 q = uv + off + vec2(k * fract(float(i) * 0.618) * 0.12 * span, k * span);
    vec3 m = textureLod(uMirror, clamp(q, 0.002, 0.998), lod).rgb; mir += m * (0.8 - 0.5 * min(1.0, rough * 1.3) + (0.45 + 1.7 * rough) * max(m.r, max(m.g, m.b))) * w; sum += w;      // lights stand out in it more than walls do
  }
  mir /= sum;
  float graze = pow(1.0 - max(warped() ? dot(V, up) : V.y, 0.0), 2.2), shine = mix(mix(0.35, 0.95, graze), mix(0.5, 1.0, graze), pool) * uWetA.w;
  gFace = vec4(up, 1.0);
  vec3 dry = lightScene(vP, up, 0.9, wave(vP, alb.rgb, dist)), wet = dry * mix(1.25, mix(0.12, 0.03, pool), uWetB.w);
  float top = max(mir.r, max(mir.g, mir.b)); mir *= mix(1.0, smoothstep(0.03, 0.42, top), 0.85 * uWetB.w);      // darker: only the lights are left in it
  wet *= 1.0 - 0.55 * smoothstep(0.0, 0.2, uWetB.y);
  vec3 glint = textureLod(uMirror, clamp(uv + off * 0.5, 0.002, 0.998), 5.5).rgb;
  vec3 col = mix(dry, wet, uWetA.x) + mir * shine * uWetA.x;
  col += (glint * 1.5 + 0.025) * (splash * 0.8 + run * pool * smoothstep(0.35, 1.5, waves.x * waves.x + waves.y * waves.y) * 0.45 * close) * uWetA.x;
  // a dark line where a puddle ends, and light caught on the rings
  float a = painted ? 1.0 : uWetA.x * mix(0.72, 0.97, graze) * smoothstep(1.0, 0.7, length(vL.xz - 0.5 * (uBox.xy + uBox.zw)) / (0.5 * (uBox.z - uBox.x)));
  col = mix(col, uAwayC.rgb, awayAt(dist, false));
  o = vec4(col * uAsm * a, a);
}`;

  // ---------- depth sort (same code runs in a worker, and inline) ----------
  const sortSrc = `
    function sortSplats(pos, count, fx, fy, fz) {
      const d = new Float32Array(count); let mn = Infinity, mx = -Infinity;
      for (let i = 0, j = 0; i < count; i++, j += 3) {
        const v = pos[j] * fx + pos[j + 1] * fy + pos[j + 2] * fz;
        d[i] = v; if (v < mn) mn = v; if (v > mx) mx = v;
      }
      const B = 65536, s = (B - 1) / ((mx - mn) || 1), counts = new Uint32Array(B), keys = new Uint16Array(count);
      for (let i = 0; i < count; i++) { const k = ((mx - d[i]) * s) | 0; keys[i] = k; counts[k]++; }   // farthest first
      let sum = 0; for (let k = 0; k < B; k++) { const c = counts[k]; counts[k] = sum; sum += c; }
      const out = new Uint32Array(count);
      for (let i = 0; i < count; i++) out[counts[keys[i]]++] = i;
      return out;
    }
    // one order after another, for each way the scene is seen (an endless one is drawn several times, each copy turned its own way)
    function sortAll(pos, count, dirs) {
      if (dirs.length === 1) return sortSplats(pos, count, ...dirs[0]);
      const out = new Uint32Array(count * dirs.length); dirs.forEach((d, i) => out.set(sortSplats(pos, count, ...d), i * count)); return out;
    }
    // for a scene that asks for it (store.thin): only what can be seen, a list for each way, one after another. pick: { leaf (1: a leaf, 2: a loose splat, which may be anywhere on its way down, 3: a petal, all kept petals times as far), eyes (the eye as each copy has it),
    // sky (which copies are the sky), cone (cosine of how far to the side is still kept), thin (the shader's uThin), home, farR }
    // back: an order that is no longer needed, to write in again. Nothing is made anew for each sort: a hundred megabytes of waste a second make the browser stop to clear up
    let room = {n: 0}; const B = 65536;
    function sortSeen(pos, count, dirs, pick, back) {
      if (room.n < count) room = {n: count, ids: new Uint32Array(count), d: new Float32Array(count), keys: new Uint16Array(count), counts: new Uint32Array(B)};
      const {leaf, face, eyes, sky, cone, thin, petals, home, farR} = pick, few = pick.few || (face ? 0.03 : 0.1), {ids, d, keys, counts} = room, all = back && back.length >= count * dirs.length ? back : new Uint32Array(count * dirs.length), parts = [], fine = pick.fine, grain = fine && Float64Array.from({length: 128}, (_, k) => 2 * Math.exp((k - 9) / 4 - 10) * fine.focal); let at = 0;      // (grain: how large pieces of each size look, walls only)
      dirs.forEach(([fx, fy, fz], q) => {
        const [ex, ey, ez] = eyes[q], far2 = farR * farR, {kinds, show} = pick; let n = 0, mn = Infinity, mx = -Infinity;
        for (let i = 0, j = 0; i < count; i++, j += 3) {
          if (kinds && !show[kinds[i]]) continue; const px = pos[j], py = pos[j + 1], pz = pos[j + 2]; if (farR > 0) { const a = px - home[0], b = py - home[1], c = pz - home[2]; if ((a * a + b * b + c * c > far2) !== sky[q]) continue; } else if (sky[q]) break;
          const x = px - ex, y = py - ey, z = pz - ez, v = x * fx + y * fy + z * fz, l2 = x * x + y * y + z * z;
          if (l2 > 16 && leaf[i] !== 2) { const l = Math.sqrt(l2), what = leaf[i]; if (v < cone * l) continue;
            if (face) { if (x * face[j] + y * face[j + 1] + z * face[j + 2] > 8 * l || what === 5 && l < 0.7 * thin) continue; }      // (open land: what faces away is never seen)
            if (what > 9) { const g = grain[what & 127] / l / (1.1 + l / fine.haze), k = l / fine.far, e = k <= 0.8 ? 1 : k >= 1 ? 0 : 1 - (k - 0.8) * (k - 0.8) * 25 * (3 - 10 * (k - 0.8)); if (((i & 65535) * 0.618034) % 1 > g * g * e + 0.02 && ((i & 65535) * 0.618034) % 1 > (g < 1 ? 0 : e)) continue; }
            const all1 = what === 3 ? thin * petals : what > 9 ? 1e9 : what > 3 ? thin * 8 : thin; if (l > all1 && what && ((i & 65535) * 0.618034) % 1 > Math.max(Math.pow(all1 / l, 1.4), few) + 0.02) continue; }
          const w = leaf[i] > 137 ? v - 0.3 : v; ids[n] = i; d[n++] = w; if (w < mn) mn = w; if (w > mx) mx = w;
        }
        const s = (B - 1) / ((mx - mn) || 1); counts.fill(0);
        for (let i = 0; i < n; i++) { const k = ((mx - d[i]) * s) | 0; keys[i] = k; counts[k]++; }
        let sum = at; for (let k = 0; k < B; k++) { const c = counts[k]; counts[k] = sum; sum += c; }
        for (let i = 0; i < n; i++) all[counts[keys[i]]++] = ids[i];
        parts.push([at, n]); at += n;
      });
      return {order: all.subarray(0, at), parts};
    }
    // the same for a city of walls that curves as it is drawn (warpOf), a list for each copy. How it curves at each place along it is looked up in a table
    function sortWound(pos, count, pick, back) {
      if (room.n < count) room = {n: count, ids: new Uint32Array(count), d: new Float32Array(count), keys: new Uint16Array(count), counts: new Uint32Array(B)};
      if (room.of !== pos) { room.of = pos; const b = room.box = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity]; for (let i = 0; i < pos.length; i++) { const k = i % 3 * 2, v = pos[i]; if (v < b[k]) b[k] = v; if (v > b[k + 1]) b[k + 1] = v; } room.mine = Float32Array.from({length: 65536}, (_, i) => (i * 0.618034) % 1); }
      const {leaf, face, cone, fine, wound} = pick, {curl, wind, high: H, up: tc, side: ts, reach, shifts, e: [ex, ey, ez], f: [fx, fy, fz]} = wound, {ids, d, keys, counts, box, mine} = room, all = back && back.length >= count * shifts.length ? back : new Uint32Array(count * shifts.length), parts = [];
      const {sin, cos, abs, sqrt, min, max, hypot, acos, asin, ceil} = Math, grain = Float64Array.from({length: 128}, (_, k) => 2 * Math.exp((k - 9) / 4 - 10) * fine.focal), STEP = 0.1, lo = box[4], steps = ceil((box[5] - lo) / STEP) + 1, T = new Float64Array(steps * 6), off = new Uint8Array(steps), rim = 8 + 127 * min(1, abs(wind) * 60), wide = acos(max(-1, cone)); let at = 0;
      const X0 = (box[0] + box[1]) / 2, Y0 = (box[2] + box[3]) / 2, R = hypot(box[1] - box[0], box[3] - box[2]) / 2 + 1;
      for (const shift of shifts) {
        let n = 0, mn = Infinity, mx = -Infinity, any = false; if (!shift) { parts.push([at, 0]); continue; } const [sx, sz] = shift;
        for (let i = 0; i < steps; i++) {
          const D = ez - (lo + (i + 0.5) * STEP + sz), a = wind * D, b = curl * D, s = sin(b / 2), o = i * 6, small = abs(b) < 1e-6; off[i] = 1; if (abs(D) > reach) continue;
          const ca = T[o] = cos(a), sa = T[o + 1] = sin(a), cb = T[o + 2] = cos(b), sb = T[o + 3] = sin(b), ty = T[o + 4] = small ? 0 : 2 * s * s / b * D, tz = T[o + 5] = (small ? 1 : sin(b) / b) * D;
          // the whole slice: a ball round it says whether it is off the picture, or too far off in the fog
          const x1 = ca * (X0 + sx) - sa * (Y0 - H), u1 = H + sa * (X0 + sx) + ca * (Y0 - H), p = tc * x1 - ts * u1, u = tc * u1 + ts * x1, q = u * cb + ty, x = tc * p + ts * q - ex, y = tc * q - ts * p - ey, z = u * sb - tz, l = hypot(x, y, z);
          if (l > R + 4 && (l - R > fine.far || cone > -1 && acos(max(-1, min(1, (x * fx + y * fy + z * fz) / l))) > wide + asin(R / l))) continue;
          off[i] = 0; any = true;
        }
        if (any) for (let i = 0, j = 0; i < count; i++, j += 3) {
          const k = (pos[j + 2] - lo) / STEP | 0; if (off[k]) continue; const o = k * 6, ca = T[o], sa = T[o + 1], cb = T[o + 2], sb = T[o + 3];
          const x0 = pos[j] + sx, y0 = pos[j + 1] - H, x1 = ca * x0 - sa * y0, u1 = H + sa * x0 + ca * y0, p = tc * x1 - ts * u1, u = tc * u1 + ts * x1, q = u * cb + T[o + 4], x = tc * p + ts * q - ex, y = tc * q - ts * p - ey, z = u * sb - T[o + 5], v = x * fx + y * fy + z * fz, l2 = x * x + y * y + z * z, what = leaf[i];
          if (l2 > 16) { const l = sqrt(l2); if (v < cone * l) continue;
            const g = grain[what & 127] / l / (1.1 + l / fine.haze), m = mine[i & 65535]; if (m > g * g + 0.02 && g < 1) continue;
            const far = l / fine.far, e = far <= 0.8 ? 1 : far >= 1 ? 0 : 1 - (far - 0.8) * (far - 0.8) * 25 * (3 - 10 * (far - 0.8)); if (e < 1 && m > min(1, g * g) * e + 0.02) continue;
            const a0 = face[j], b0 = face[j + 1], c0 = face[j + 2], a1 = ca * a0 - sa * b0, b1 = sa * a0 + ca * b0, p1 = tc * a1 - ts * b1, w1 = tc * b1 + ts * a1, q1 = w1 * cb - c0 * sb; if (x * (tc * p1 + ts * q1) + y * (tc * q1 - ts * p1) + z * (w1 * sb + c0 * cb) > rim * l) continue; }
          const w = what > 137 ? v - 0.3 : v; ids[n] = i; d[n++] = w; if (w < mn) mn = w; if (w > mx) mx = w;
        }
        const s = (B - 1) / ((mx - mn) || 1); counts.fill(0); for (let i = 0; i < n; i++) { const k = ((mx - d[i]) * s) | 0; keys[i] = k; counts[k]++; }
        let sum = at; for (let k = 0; k < B; k++) { const c = counts[k]; counts[k] = sum; sum += c; } for (let i = 0; i < n; i++) all[counts[keys[i]]++] = ids[i];
        parts.push([at, n]); at += n;
      }
      return {order: all.subarray(0, at), parts};
    }
    // for a scene that bends: all its copies in one order, since they pass before and behind each other. An entry: which splat, and in its top bits which copy.
    // pick.ways: for each copy the eye and the way it looks, as that copy has them; pick.streets: { from, end, c, r } the store's stretches and the balls round them
    function sortBent(pos, pick, share, back) {
      const {leaf, cone, wide, thin, ways, streets} = pick; let {ids, d} = room, n = 0, cap = room.bent ? ids.length : 0, mn = Infinity, mx = -Infinity;
      if (!cap) { cap = 1 << 21; ids = new Uint32Array(cap); d = new Float32Array(cap); }
      ways.forEach(({e, f}, q) => { const [ex, ey, ez] = e, [fx, fy, fz] = f, tag = q << 28;
        for (const s of streets) {
          const X = s.c[0] - ex, Y = s.c[1] - ey, Z = s.c[2] - ez, D = Math.hypot(X, Y, Z); if (cone > -1 && D > s.r && Math.acos(Math.max(-1, Math.min(1, (X * fx + Y * fy + Z * fz) / D))) > wide + Math.asin(s.r / D)) continue;
          for (let i = s.from, m = s.from + Math.floor((s.end - s.from) * share), j = i * 3; i < m; i++, j += 3) {
            const x = pos[j] - ex, y = pos[j + 1] - ey, z = pos[j + 2] - ez, v = x * fx + y * fy + z * fz, l2 = x * x + y * y + z * z;
            if (l2 > 16) { const l = Math.sqrt(l2); if (v < cone * l) continue; if (l > thin && leaf[i] && ((i & 65535) * 0.618034) % 1 > Math.max(Math.pow(thin / l, 1.4), 0.1) + 0.02) continue; }
            if (n === cap) { cap *= 2; const a = new Uint32Array(cap), b = new Float32Array(cap); a.set(ids); b.set(d); ids = a; d = b; }
            ids[n] = i | tag; d[n++] = v; if (v < mn) mn = v; if (v > mx) mx = v;
          } } });
      return {order: inOrder(ids, d, n, mn, mx, back), parts: [[0, n]]};
    }
    // the first n of ids, farthest first: d says how far each is
    function inOrder(ids, d, n, mn, mx, back) {
      room = {...room, n: 0, bent: true, ids, d, counts: room.counts || new Uint32Array(B)}; const counts = room.counts, s = (B - 1) / ((mx - mn) || 1), all = back && back.length >= n ? back : new Uint32Array(Math.ceil(n * 1.2)); counts.fill(0);
      for (let i = 0; i < n; i++) counts[((mx - d[i]) * s) | 0]++;
      let sum = 0; for (let k = 0; k < B; k++) { const c = counts[k]; counts[k] = sum; sum += c; }
      for (let i = 0; i < n; i++) all[counts[((mx - d[i]) * s) | 0]++] = ids[i];
      return all.subarray(0, n);
    }
    // the same for a street that is bent as it is drawn (warpOf). How it curls and winds at each place along it is looked up in a table, two centimetres a step
    function sortWarped(pos, pick, part, back) {
      const {leaf, cone, thin, wires, least, warp, shifts, e, f} = pick, [ex, ey, ez] = e, [fx, fy, fz] = f, STEP = 0.02, many = pos.length / 3; let {ids, d} = room, n = 0, cap = room.bent ? ids.length : 0, mn = Infinity, mx = -Infinity;
      if (!cap) { cap = 1 << 21; ids = new Uint32Array(cap); d = new Float32Array(cap); }
      if (room.of !== pos) { let lo = Infinity, hi = -Infinity; for (let i = 2; i < pos.length; i += 3) { if (pos[i] < lo) lo = pos[i]; if (pos[i] > hi) hi = pos[i]; } room.of = pos; room.span = [lo, hi];
        // how wide and high the street is at all, and each splat's number in the thinning (they come round every 65536)
        const box = room.box = [Infinity, -Infinity, Infinity, -Infinity]; for (let i = 0; i < pos.length; i += 3) { const x = pos[i], y = pos[i + 1]; if (x < box[0]) box[0] = x; if (x > box[1]) box[1] = x; if (y < box[2]) box[2] = y; if (y > box[3]) box[3] = y; }
        if (!room.mine) { room.mine = new Float32Array(65536); for (let i = 0; i < 65536; i++) room.mine[i] = (i * 0.618034) % 1; } }
      const [lo, hi] = room.span, steps = Math.ceil((hi - lo) / STEP) + 1, T = new Float32Array(steps * 8), H = warp.high, {box, mine} = room;
      const share = l => l > 0 ? Math.max(Math.pow(Math.min(1, thin / l), 1.4), least) + 0.02 : 9, shareW = l => l > wires ? Math.max(Math.pow(wires / l, 1.4), least) + 0.02 : 9;
      shifts.forEach(([aside, shift, from], q) => { const tag = q << 28; let any = false;
        for (let i = 0; i < steps; i++) { const D = ez - (lo + (i + 0.5) * STEP + shift), a = warp.wind * D, b = warp.curl * D, s = Math.sin(b / 2), o = i * 8; if (Math.abs(D) > warp.reach || Math.abs(D) < from) { T[o + 4] = 1e9; continue; }
          T[o] = Math.cos(a); T[o + 1] = Math.sin(a); T[o + 2] = Math.cos(b); T[o + 3] = Math.sin(b); T[o + 4] = (Math.abs(b) < 1e-6 ? 0 : 2 * s * s / b) * D; T[o + 5] = (Math.abs(b) < 1e-6 ? 1 : Math.sin(b) / b) * D;
          // the whole slice: a ball round it says whether it is off the picture, and how many of it are kept at the most
          const mx0 = (box[0] + box[1]) / 2 + aside, my0 = (box[2] + box[3]) / 2 - H, R = Math.hypot(box[1] - box[0], box[3] - box[2]) / 2 + 0.05, up = H + T[o + 1] * mx0 + T[o] * my0;
          const x = T[o] * mx0 - T[o + 1] * my0 - ex, y = up * T[o + 2] + T[o + 4] - ey, z = up * T[o + 3] - T[o + 5], l = Math.hypot(x, y, z);
          if (cone > -1 && l > R + 4 && Math.acos(Math.max(-1, Math.min(1, (x * fx + y * fy + z * fz) / l))) > Math.acos(cone) + Math.asin(R / l)) { T[o + 4] = 1e9; continue; }
          any = true; T[o + 6] = l - R > 4 ? share(l - R) : 9; T[o + 7] = l - R > 4 ? shareW(l - R) : 9; }
        if (!any) return; const m = Math.floor(many * part);
        for (let i = 0, j = 0; i < m; i++, j += 3) {
          const o = ((pos[j + 2] - lo) / STEP | 0) * 8; if (T[o + 4] === 1e9 || mine[i & 65535] > T[o + (leaf[i] ? 6 : 7)]) continue;
          const x0 = pos[j] + aside, y0 = pos[j + 1] - H, up = H + T[o + 1] * x0 + T[o] * y0, x = T[o] * x0 - T[o + 1] * y0 - ex, y = up * T[o + 2] + T[o + 4] - ey, z = up * T[o + 3] - T[o + 5], v = x * fx + y * fy + z * fz, l2 = x * x + y * y + z * z;
          if (l2 > 16) { const l = Math.sqrt(l2); if (v < cone * l) continue; const all = leaf[i] ? thin : wires; if (l > all && mine[i & 65535] > Math.max(Math.pow(all / l, 1.4), least) + 0.02) continue; }
          if (n === cap) { cap *= 2; const a = new Uint32Array(cap), b = new Float32Array(cap); a.set(ids); b.set(d); ids = a; d = b; }
          ids[n] = i | tag; d[n++] = v; if (v < mn) mn = v; if (v > mx) mx = v;
        } });
      return {order: inOrder(ids, d, n, mn, mx, back), parts: [[0, n]]};
    }`;
  const {sortAll, sortSeen, sortBent, sortWarped, sortWound} = new Function(sortSrc + '; return {sortAll, sortSeen, sortBent, sortWarped, sortWound};')();

  // ---------- a scene ----------
  // Every source (jungle, .ply, .spz) is turned into the same three textures:
  // t0 float xyz + two log-scale bytes, t1 third scale byte + quaternion xyz bytes, t2 rgb + opacity.
  function makeStore(n) {
    const h = Math.max(1, Math.ceil(n / TW));
    return {n, h, t0: new Float32Array(TW * h * 4), t1: new Uint8Array(TW * h * 4), t2: new Uint8Array(TW * h * 4)};
  }
  function dataTexture(gl, internal, format, type, data, h, w = TW) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    return t;
  }
  // one share of points: what 1 on the Points control stands for
  const POINTS = matchMedia('(pointer:coarse)').matches ? 2000000 : 4000000;
  // cfg (the jungle has one, a file of your own doesn't): { unit, ground, home, walk(t), dist(x, y, z), loop }
  function createScene(gl, st, cfg, opt = {}) {
    const pos = new Float32Array(st.n * 3);
    for (let i = 0; i < st.n; i++) { pos[i * 3] = st.t0[i * 4]; pos[i * 3 + 1] = st.t0[i * 4 + 1]; pos[i * 3 + 2] = st.t0[i * 4 + 2]; }
    const scene = {n: st.n, pos, store: st, cfg: cfg || null, unit: 1, ground: 0, fill: 1, home: {x: 0, y: 0, z: 0, yaw: 0, pitch: 0}, tex: null, pts: null, more: []};
    frameScene(scene);
    if (st.bend) {      // (streets every which way up: gravity.js)
      scene.bend = SplatTide.routeOf(st.bend); if (st.floor) for (let i = 0; i < st.n; i++) if (st.floor[i]) st.t0[i * 4 + 3] = (st.t0[i * 4 + 3] & 65535) + 65536;
      scene.streets = st.parts.map(([from, end]) => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = from * 3; i < end * 3; i++) { const k = i % 3; if (pos[i] < lo[k]) lo[k] = pos[i]; if (pos[i] > hi[k]) hi[k] = pos[i]; } return {from, end, c: lo.map((v, k) => (v + hi[k]) / 2), r: Math.hypot(...lo.map((v, k) => hi[k] - v)) / 2}; });
    } else if (!scene.cfg && SplatTide.findFloor && !st.hall && !(st.loop && (st.loop.hilly || st.tiles && !st.floor))) scene.floor = SplatTide.findFloor(scene);          // (it marks the floor's splats in the store)
    scene.tex = [dataTexture(gl, gl.RGBA32F, gl.RGBA, gl.FLOAT, st.t0, st.h), dataTexture(gl, gl.RGBA8UI, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, st.t1, st.h), dataTexture(gl, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, st.lit ? st.lit.dull : st.t2, st.h)]; if (st.lit) scene.tex.push(dataTexture(gl, gl.RGBA16UI, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, st.lit.data, st.h));
    if (st.who) scene.whoTex = dataTexture(gl, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, st.who, st.h);      // (which sign lights each splat)
    toneScene(scene); paintSky(gl, scene); if (st.bed) scene.bed = bedOf(gl, st.bed);
    const budget = opt.points || POINTS;
    if (!scene.cfg) {
      // a scene without a known path can be walked anywhere, so its points follow the camera; the few made here are for the network
      const few = scatter(weigh(scene, 400000), 0x9e3779b9);
      scene.pts = {n: few.n, pos: few.pos}; scene.follow = followPoints(gl, scene, budget);
      scene.need = () => null; scene.shown = d => budget * d;
      scene.dispose = () => { scene.tex.forEach(t => gl.deleteTexture(t)); if (scene.roadTex) gl.deleteTexture(scene.roadTex); if (scene.waysTex) gl.deleteTexture(scene.waysTex); if (scene.lanesTex) gl.deleteTexture(scene.lanesTex); if (scene.whoTex) gl.deleteTexture(scene.whoTex); if (scene.plotTex) gl.deleteTexture(scene.plotTex); if (scene.hull) scene.hull.dispose(); if (scene.bits) gl.deleteTexture(scene.bits.tex); if (scene.lines) { gl.deleteBuffer(scene.lines.buf); gl.deleteVertexArray(scene.lines.vao); if (scene.lines.rings) { gl.deleteBuffer(scene.lines.ringBuf); gl.deleteVertexArray(scene.lines.ringVao); }; } if (scene.skyPic) gl.deleteTexture(scene.skyPic); if (scene.skyParts) { gl.deleteTexture(scene.skyParts.tex); gl.deleteFramebuffer(scene.skyParts.fbo); } for (const p of [scene.floorPic, ...(scene.floorPics || [])]) if (p) { gl.deleteTexture(p.tex); gl.deleteTexture(p.who); } if (scene.bed) scene.bed.dispose(); scene.follow.dispose(); };
      return scene;
    }
    const first = scatter(weigh(scene, budget), 0x9e3779b9);
    scene.pts = pointCloud(gl); scene.pts.put(first); scene.pts.pos = first.pos; scene.more = [];
    const stop = morePoints(gl, scene, budget);
    scene.shown = d => scene.pts.n * Math.min(d, 1 + scene.more.length);
    scene.dispose = () => { stop(); scene.tex.forEach(t => gl.deleteTexture(t)); scene.pts.dispose(); };
    return scene;
  }
  function bedOf(gl, b) {
    const vao = gl.createVertexArray(), bufs = [b.pos, b.col, b.idx, ...(b.lit ? [b.lit] : [])].map(() => gl.createBuffer()); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs[0]); gl.bufferData(gl.ARRAY_BUFFER, b.pos, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs[1]); gl.bufferData(gl.ARRAY_BUFFER, b.col, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 0, 0);
    if (b.lit) { gl.bindBuffer(gl.ARRAY_BUFFER, bufs[3]); gl.bufferData(gl.ARRAY_BUFFER, b.lit, gl.STATIC_DRAW); gl.enableVertexAttribArray(2); gl.vertexAttribIPointer(2, 4, gl.UNSIGNED_SHORT, 0, 0); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs[2]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, b.idx, gl.STATIC_DRAW); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    return {vao, n: b.idx.length, dispose() { bufs.forEach(v => gl.deleteBuffer(v)); gl.deleteVertexArray(vao); }};
  }
  /* the edges of towers cut into short pieces, for drawing them as points: two texels each, those of a neighbourhood together, its floor lines last and by rank, so that a share of them can be
     left out. chunks: {lo, n (all), edges, ranks, box} */
  const BIT = 8;
  function bitsOf(gl, lines) {
    const cells = new Map(); for (let i = 0; i < lines.length; i += 8) {
      const a = lines.subarray(i, i + 3), b = lines.subarray(i + 4, i + 7), m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / BIT)), at = f => [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * f);
      for (let q = 0; q < m; q++) { const p = at(q / m), e = at((q + 1) / m), key = [0, 1, 2].map(k => Math.floor((p[k] + e[k]) / 128)).join(), l = cells.get(key) || []; if (!l.length) cells.set(key, l); l.push([...p, lines[i + 3], ...e, lines[i + 7]]); } }
    let n = 0; for (const l of cells.values()) n += l.length; const h = Math.ceil(n / 1024), data = new Float32Array(2048 * h * 4), chunks = []; let at = 0;
    for (const l of cells.values()) { l.sort((a, b) => a[3] - b[3]); const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; l.forEach((v, i) => { data.set(v, (at + i) * 8); for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k], v[k], v[4 + k]); box[k + 3] = Math.max(box[k + 3], v[k], v[4 + k]); } }); chunks.push({lo: at, ranks: Float32Array.from(l, v => v[3]), box}); at += l.length; }
    return {tex: dataTexture(gl, gl.RGBA32F, gl.RGBA, gl.FLOAT, data, h, 2048), chunks};
  }
  function frameScene(scene) {
    const HOME = scene.home, cfg = scene.cfg;
    if (cfg) { Object.assign(HOME, cfg.home); scene.unit = cfg.unit; scene.ground = cfg.ground; return; }
    // unknown scene: stand at its median point, and size movement and waves to its spread
    const n = scene.n, m = Math.min(n, 20000), xs = new Float32Array(m), ys = new Float32Array(m), zs = new Float32Array(m);
    for (let k = 0; k < m; k++) { const i = Math.floor(k * n / m) * 3; xs[k] = scene.pos[i]; ys[k] = scene.pos[i + 1]; zs[k] = scene.pos[i + 2]; }
    const mid = a => a.slice().sort()[a.length >> 1];
    const cx = mid(xs), cy = mid(ys), cz = mid(zs), rs = new Float32Array(m);
    for (let k = 0; k < m; k++) rs[k] = Math.hypot(xs[k] - cx, zs[k] - cz);
    scene.unit = Math.max(1e-4, mid(rs) / 16);
    scene.ground = ys.slice().sort()[Math.floor(m * 0.1)];
    const st = scene.store;
    Object.assign(HOME, {x: cx, y: cy, z: cz, yaw: st.yaw || 0, pitch: 0});
    scene.farR = 7 * mid(rs) + 60 * scene.unit;                                  // (what lies farther out is the sky: it goes with you)
    scene.spread = scene.unit;                                                   // (the size of the whole, whatever a person's is)
    if (!st || !st.cam) return;
    Object.assign(HOME, {x: st.cam[0], y: st.cam[1], z: st.cam[2], pitch: st.pitch || 0}); if (st.skyAt) scene.farR = st.skyAt;
    if (st.unit) { scene.unit = st.unit; scene.ground = st.floorY; return; }                       // (a scene made in code says itself how large a person is in it)
    // the file says where to stand: the eye's height over the ground there tells how large a person is in it. The spread alone says little: one far sky and
    // everything near the camera counts as too close
    const under = [], R = scene.spread;
    for (let i = 0; i < n * 3; i += 3) if (scene.pos[i + 1] < HOME.y && Math.abs(scene.pos[i] - HOME.x) < R && Math.abs(scene.pos[i + 2] - HOME.z) < R) under.push(scene.pos[i + 1]);
    if (under.length < 200) return;
    const floor = Float32Array.from(under).sort()[Math.floor(under.length * 0.1)], eye = HOME.y - floor;
    if (eye > 0) { scene.unit = Math.min(R, Math.max(R / 40, eye / 3.1)); scene.ground = floor; }
  }
  // Two things read off the scene once it is framed: its brightness, and its backdrop: the far sky cannot be drawn as points,
  // so Points paint the background with the sky's average color instead of leaving it black.
  function toneScene(scene) {
    const HOME = scene.home, st = scene.store, n = scene.n, m = Math.min(n, 60000), ds = new Float32Array(m), ix = new Int32Array(m);
    for (let k = 0; k < m; k++) { const i = Math.floor(k * n / m); ix[k] = i; ds[k] = Math.hypot(scene.pos[i * 3] - HOME.x, scene.pos[i * 3 + 1] - HOME.y, scene.pos[i * 3 + 2] - HOME.z); }
    const med = ds.slice().sort()[m >> 1], far = Math.min(8 * med, scene.farR || Infinity);
    let ls = 0, lw = 0, bw = 0, tw = 0; const bg = [0, 0, 0], top = [0, 0, 0];
    for (let k = 0; k < m; k++) {
      const o = ix[k] * 4, a = st.t2[o + 3] / 255, r = st.t2[o] / 255, g = st.t2[o + 1] / 255, b = st.t2[o + 2] / 255;
      if (ds[k] <= med) { ls += a * (0.3 * r + 0.59 * g + 0.11 * b); lw += a; }
      else if (ds[k] > far && scene.pos[ix[k] * 3 + 1] > HOME.y) {
        // the sky near the horizon and the sky overhead are kept apart, so the backdrop can be a gradient
        const el = Math.asin((scene.pos[ix[k] * 3 + 1] - HOME.y) / ds[k]);
        if (el > 0.07 && el < 0.25) { bg[0] += r * a; bg[1] += g * a; bg[2] += b * a; bw += a; }
        else if (el > 0.5) { top[0] += r * a; top[1] += g * a; top[2] += b * a; tw += a; }
      }
    }
    scene.lum = lw ? ls / lw : 0.2;
    // hills may hide all of the sky that is low: then the lowest third of what there is
    if (bw <= m * 0.002 && tw > m * 0.002) {
      const up = k => (scene.pos[ix[k] * 3 + 1] - HOME.y) / ds[k], seen = []; for (let k = 0; k < m; k++) if (ds[k] > far && up(k) > 0.07) seen.push(k);
      seen.sort((a, b) => up(a) - up(b)); bg.fill(0); bw = 0;
      for (const k of seen.slice(0, Math.ceil(seen.length / 3))) { const o = ix[k] * 4, a = st.t2[o + 3] / 255; for (let c = 0; c < 3; c++) bg[c] += st.t2[o + c] / 255 * a; bw += a; }
    }
    scene.bg = bw > m * 0.002 ? bg.map(v => v / bw) : null;
    scene.bgTop = scene.bg && tw > m * 0.002 ? top.map(v => v / tw) : scene.bg;
  }

  // The far sky as a picture all round (left to right: once round, top to bottom: from overhead to underfoot), laid behind the points.
  // Where the scene hides it (behind the hills, under the ground) the sky above is drawn on downward.
  function paintSky(gl, scene) {
    const own = scene.store.skyPic; if (own) {      // (a scene made in code may bring it: { w, h, data, low, top }, the last two its colours near the horizon and overhead)
      scene.bg = own.low; scene.bgTop = own.top; scene.skyPic = dataTexture(gl, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, own.parts ? null : own.data, own.h, own.w);
      if (own.parts) { const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, scene.skyPic, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);      // (only its clouds and hills: the colours come with the sun, see skyOf)
        scene.skyParts = {tex: dataTexture(gl, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, own.data, own.h, own.w), fbo, w: own.w, h: own.h, key: ''}; gl.bindTexture(gl.TEXTURE_2D, scene.skyPic); }
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return;
    }
    const HOME = scene.home, st = scene.store, far = scene.farR; if (!far || !scene.bg) return;
    const all = []; for (let i = 0; i < scene.n; i++) {
      const x = scene.pos[i * 3] - HOME.x, y = scene.pos[i * 3 + 1] - HOME.y, z = scene.pos[i * 3 + 2] - HOME.z, d = Math.hypot(x, y, z); if (d > far) all.push([d, i, x / d, y / d, z / d]);
    }
    if (all.length < 500) return;
    all.sort((a, b) => b[0] - a[0]);                                             // farthest first
    const W = 2048, H = 1024, pic = new Float32Array(W * H * 4), per = H / Math.PI, size = v => Math.exp((v & 255) / 16 - 10);
    for (const [d, i, x, y, z] of all) {
      const o = i * 4, v = st.t0[o + 3] | 0, s = [size(v), size(v >> 8), size(st.t1[o])].sort((a, b) => a - b), rad = Math.max(0.5, Math.min(40, Math.sqrt(s[1] * s[2]) / d * per));
      const cy = Math.max(0.05, Math.sqrt(1 - y * y)), u = (Math.atan2(x, -z) / (2 * Math.PI) + 0.5) * W, t = (0.5 - Math.asin(Math.max(-1, Math.min(1, y))) / Math.PI) * H, rx = Math.min(W / 5, rad / cy), al = st.t2[o + 3] / 255;
      for (let py = Math.max(0, Math.ceil(t - 0.5 - 2.5 * rad)), y1 = Math.min(H - 1, t - 0.5 + 2.5 * rad); py <= y1; py++) for (let px = Math.ceil(u - 0.5 - 2.5 * rx), x1 = u - 0.5 + 2.5 * rx; px <= x1; px++) {
        const ex = (px + 0.5 - u) / rx, ey = (py + 0.5 - t) / rad, a = al * Math.exp(-0.5 * (ex * ex + ey * ey)), k = (py * W + ((px % W) + W) % W) * 4;
        for (let c = 0; c < 3; c++) pic[k + c] += (st.t2[o + c] / 255 - pic[k + c]) * a;                 // (alpha follows separately: this keeps the colour times how much is covered)
        pic[k + 3] += (1 - pic[k + 3]) * a;
      }
    }
    const out = new Uint8Array(W * H * 4), row = new Float32Array(W * 3); for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) row[x * 3 + c] = scene.bgTop[c];
    for (let y = 0; y < H; y++) {
      const low = Math.max(0, Math.min(1, (y / H - 0.5) * 12)), lit = st.skyAt ? 1 : 1 - 0.8 * low * low * (3 - 2 * low);     // (dark under the horizon, so gaps in the ground don't shine; on a hill you do look down on what is far off)
      for (let x = 0; x < W; x++) { const k = (y * W + x) * 4, a = pic[k + 3]; for (let c = 0; c < 3; c++) { const v = pic[k + c] + row[x * 3 + c] * (1 - a); if (a > 0.5) row[x * 3 + c] += (v - row[x * 3 + c]) * 0.2; out[k + c] = Math.round(Math.min(1, v * lit) * 255); } out[k + 3] = 255; }
      const at = x => ((x + W) % W) * 3, was = row.slice(); for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) row[x * 3 + c] = 0.5 * was[x * 3 + c] + 0.25 * (was[at(x - 1) + c] + was[at(x + 1) + c]);      // (so what is drawn on has no streaks)
    }
    scene.skyPic = dataTexture(gl, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, out, H);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  }

  // ---------- resample splats into an even point cloud ----------
  // One dot per splat leaves flat surfaces sparse (a lawn is a few big splats) and foliage dense.
  // Instead, share a fixed budget of points between splats by footprint area, and scatter each
  // splat's points inside its own ellipsoid, so every surface gets the same fine grain.
  function weigh(scene, POINT_BUDGET) {
    const HOME = scene.home, st = scene.store, n = st.n, u = scene.unit, t0 = st.t0, t1 = st.t1, t2 = st.t2;
    const dfn = scene.cfg && scene.cfg.dist, maxR = 1.5 * (scene.spread || u), nearD = 3 * u, farD = dfn ? 34 * u : 60 * scene.spread, pw = dfn ? 0.6 : 1, sc = new Float32Array(n * 3), wgt = new Float32Array(n);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 4, v = t0[o + 3] | 0;
      // radii are capped so sky-sized splats don't swallow the budget
      const a = Math.min(maxR, Math.exp((v & 255) / 16 - 10)), b = Math.min(maxR, Math.exp((v >> 8 & 255) / 16 - 10)), c = Math.min(maxR, Math.exp(t1[o] / 16 - 10));
      sc[i * 3] = a; sc[i * 3 + 1] = b; sc[i * 3 + 2] = c;
      const area = a * b * c / Math.max(Math.min(a, b, c), 1e-12);        // product of the two largest radii
      const d = Math.max(nearD, dfn ? dfn(t0[o], t0[o + 1], t0[o + 2]) : Math.hypot(t0[o] - HOME.x, t0[o + 1] - HOME.y, t0[o + 2] - HOME.z));
      // even density on screen from where the camera starts: fewer per square metre far away, and the
      // distant backdrop fades out of the budget so it goes to the scene itself
      const w = area * (t2[o + 3] / 255) / Math.pow(d, pw) * Math.exp(-d / farD);
      wgt[i] = w; sum += w;
    }
    const per = POINT_BUDGET / (sum || 1);
    // dots are sized to the gaps between them: at the nearest distance, per points share each square unit of surface
    scene.ptBase = Math.min(0.08 * u, Math.max(0.002 * u, 1.3 * Math.pow(nearD, pw / 2) / Math.sqrt(per)));
    return {n, t0, t1, t2, sc, wgt, per, cap: POINT_BUDGET + 4096};
  }
  // (runs in the background too, so it uses nothing but what it is given)
  function scatter({n, t0, t1, t2, sc, wgt, per, cap}, seed) {
    const byte = v => Math.max(0, Math.min(255, Math.round(v)));
    const pos = new Float32Array(cap * 3), col = new Uint8Array(cap * 4), col32 = new Uint32Array(col.buffer);
    const nrm = new Int8Array(cap * 4), nrm32 = new Int32Array(nrm.buffer);
    let m = 0;
    const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
    const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.35;
    for (let i = 0; i < n && m < cap; i++) {
      const want = wgt[i] * per;
      let k = Math.floor(want); if (rnd() < want - k) k++;
      if (!k) continue;
      if (k > 600) k = 600;
      const o = i * 4, x = t1[o + 1] / 127.5 - 1, y = t1[o + 2] / 127.5 - 1, z = t1[o + 3] / 127.5 - 1, w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
      const r00 = 1 - 2 * (y * y + z * z), r01 = 2 * (x * y - w * z), r02 = 2 * (x * z + w * y);
      const r10 = 2 * (x * y + w * z), r11 = 1 - 2 * (x * x + z * z), r12 = 2 * (y * z - w * x);
      const r20 = 2 * (x * z - w * y), r21 = 2 * (y * z + w * x), r22 = 1 - 2 * (x * x + y * y);
      const a = sc[i * 3], b = sc[i * 3 + 1], c = sc[i * 3 + 2], px = t0[o], py = t0[o + 1], pz = t0[o + 2];
      const cr = t2[o], cg = t2[o + 1], cb = t2[o + 2];
      // the splat's thinnest axis is its surface normal; how flat it is says how much to trust that
      const lo = Math.min(a, b, c), hi = Math.max(a, b, c), flat = Math.max(0, Math.min(1, 1 - lo / Math.max(a + b + c - lo - hi, 1e-12))) * 127;
      const nx = (a === lo ? r00 : b === lo ? r01 : r02) * 127, ny = (a === lo ? r10 : b === lo ? r11 : r12) * 127, nz = (a === lo ? r20 : b === lo ? r21 : r22) * 127;
      for (let j = 0; j < k && m < cap; j++, m++) {
        const gx = gauss() * a, gy = gauss() * b, gz = gauss() * c, q = m * 3, e = m * 4;
        pos[q] = px + r00 * gx + r01 * gy + r02 * gz;
        pos[q + 1] = py + r10 * gx + r11 * gy + r12 * gz;
        pos[q + 2] = pz + r20 * gx + r21 * gy + r22 * gz;
        const jit = 0.88 + 0.24 * rnd();                                  // a little grain so one splat isn't a flat patch
        col[e] = byte(cr * jit); col[e + 1] = byte(cg * jit); col[e + 2] = byte(cb * jit); col[e + 3] = rnd() * 255;
        nrm[e] = nx; nrm[e + 1] = ny; nrm[e + 2] = nz; nrm[e + 3] = flat;
      }
    }
    // shuffle so the density slider can simply draw fewer of them
    for (let i = m - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1)), a = i * 3, b = j * 3;
      let t = pos[a]; pos[a] = pos[b]; pos[b] = t; t = pos[a + 1]; pos[a + 1] = pos[b + 1]; pos[b + 1] = t; t = pos[a + 2]; pos[a + 2] = pos[b + 2]; pos[b + 2] = t;
      t = col32[i]; col32[i] = col32[j]; col32[j] = t;
      t = nrm32[i]; nrm32[i] = nrm32[j]; nrm32[j] = t;
    }
    return {n: m, pos, col, nrm};
  }
  // Points that follow the camera, for scenes of your own. The splats are cut into chunks of neighbours. From wherever the camera is, every chunk gets as
  // many points as it needs to look equally dense on screen, and the points are worked out while drawing (FOLLOW in SH_PVS), so there is nothing to store or
  // make anew as you walk, whatever their number. The same place always gives the same points.
  const CHUNK = 4096, STEP = 8;
  const FALLS = 8;                                                               // metres that loose things fall before they begin again
  function followPoints(gl, scene, budget) {
    const {n, store: st, pos} = scene, {t0, t1, t2} = st, HEFT = [1, 12, 14, 1, 12, 1, 24, 1], maxR = 1.5 * scene.spread, near = 3 * scene.unit, fade = 60 * scene.spread;
    const ids = new Uint32Array(n), area = new Float32Array(n), reach = new Float32Array(n), chunks = [];
    for (let i = 0; i < n; i++) {
      const o = i * 4, v = t0[o + 3] | 0, a = Math.min(maxR, Math.exp((v & 255) / 16 - 10)), b = Math.min(maxR, Math.exp((v >> 8 & 255) / 16 - 10)), c = Math.min(maxR, Math.exp(t1[o] / 16 - 10));
      reach[i] = Math.max(a, b, c); area[i] = a * b * c / Math.max(Math.min(a, b, c), 1e-12) * Math.max(t2[o + 3], 1) / 255 * (st.hall ? HEFT[t0[o + 3] / 262144 & 7] : 1);     // its two largest radii (lines of light: more points, each finer)
    }
    // halve along the longest side (at the middle of a small sample) until the pieces are small
    const box = (lo, hi) => {
      const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = lo; i < hi; i++) { const p = ids[i] * 3; for (let k = 0; k < 3; k++) { const v = pos[p + k]; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; } }
      return b;
    };
    // (large and small splats are kept apart: one wide splat would stretch its chunk, and make every small one in it be drawn far too often)
    const HOME = scene.home, isFar = i => Math.hypot(pos[i * 3] - HOME.x, pos[i * 3 + 1] - HOME.y, pos[i * 3 + 2] - HOME.z) > scene.farR ? 12 : 0;
    const todo = [], sample = new Float32Array(65), size = i => Math.max(-6, Math.min(5, Math.floor(Math.log2(reach[i] / scene.unit) / 2))) + 6 + isFar(i), isLoose = i => (t0[i * 4 + 3] & 131072) > 0, kindAt = i => st.towers || st.hall || st.map ? Math.min(8, t0[i * 4 + 3] / 262144 | 0) : 0;      // (what may be left out lies in chunks of its own)
    const BINS = st.towers || st.hall || st.map ? 225 : 25, bin = i => 25 * kindAt(i) + (isLoose(i) ? 24 : size(i)), many = new Uint32Array(BINS + 1); for (let i = 0; i < n; i++) many[bin(i) + 1]++;
    for (let k = 0; k < BINS; k++) { many[k + 1] += many[k]; if (many[k + 1] > many[k]) todo.push([many[k], many[k + 1], null, 0]); }
    const next = many.slice(); for (let i = 0; i < n; i++) ids[next[bin(i)]++] = i;
    // A flight has thousands of small chunks far away, and each is a draw call of its own. So there the pieces are kept as a tree (every third cut a branch), and a branch
    // that is far enough away is drawn as one, from a handful of the splats in it (few). way: some spots on its line, as distance counts from there and not from the start
    const tree = st.tiles && st.loop && st.loop.way ? [] : null, FEW = 1024, way = tree && st.loop.way.filter((p, i, l) => i % Math.ceil(l.length / 60) === 0);
    const off = tree ? (x, y, z, wide) => { let d = Infinity; for (const p of way) d = Math.min(d, Math.hypot(p[0] - x, p[1] - y, p[2] - z)); return 0.35 * (d - wide / 2 - STEP * scene.unit); } : null;
    while (todo.length) {
      let [lo, hi, up, deep] = todo.pop(); const b = box(lo, hi);
      // small enough: few splats, and no wider than a step or two (wider only out where nobody walks)
      const mx = (b[0] + b[3]) / 2 - HOME.x, my = (b[1] + b[4]) / 2 - HOME.y, mz = (b[2] + b[5]) / 2 - HOME.z, wide = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
      if (hi - lo <= 64 || hi - lo <= CHUNK && wide < Math.max(STEP * scene.unit, tree ? off(mx + HOME.x, my + HOME.y, mz + HOME.z, wide) : 0.25 * (Math.hypot(mx, my, mz) - 64 * scene.spread))) { const c = {lo, n: hi - lo, box: b, area: 0}; chunks.push(c); if (tree) (up ? up.kids : tree).push(c); continue; }
      if (tree && deep % 3 === 0) { const c = {lo: 0, n: 0, box: null, area: 0, kids: []}; (up ? up.kids : tree).push(c); up = c; }
      const ext = [b[3] - b[0], b[4] - b[1], b[5] - b[2]], k = ext.indexOf(Math.max(...ext));
      for (let q = 0; q < 65; q++) sample[q] = pos[ids[lo + Math.floor((hi - lo) * (q + 0.5) / 65)] * 3 + k];
      const split = cut => { let i = lo, j = hi - 1; while (i <= j) { if (pos[ids[i] * 3 + k] < cut) i++; else { const t = ids[i]; ids[i] = ids[j]; ids[j] = t; j--; } } return i; };
      let i = split(sample.sort()[32]);
      if (i - lo < (hi - lo) / 20 || hi - i < (hi - lo) / 20) i = split((b[k] + b[k + 3]) / 2);         // many in one plane, as walls are: cut the box in the middle
      if (i === lo || i === hi) i = (lo + hi) >> 1;                                                     // all in one spot
      todo.push([lo, i, up, deep + 1], [i, hi, up, deep + 1]);
    }
    // a large splat needs more points than a small one: every entry of a chunk's list stands for the same surface, shared by at most two splats
    const pick = new Uint32Array(n * 2), odds = new Uint16Array(n); let seed = 0x2545f491;
    const share = new Float64Array(CHUNK), small = new Int32Array(CHUNK), large = new Int32Array(CHUNK);
    for (const c of chunks) {
      let sum = 0, big = 0, s = 0, l = 0;
      for (let i = c.lo + c.n - 1; i > c.lo; i--) { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; const j = c.lo + (seed >>> 0) % (i - c.lo + 1), t = ids[i]; ids[i] = ids[j]; ids[j] = t; }
      for (let i = 0; i < c.n; i++) { const id = ids[c.lo + i]; sum += area[id]; if (reach[id] > big) big = reach[id]; }
      for (let i = 0; i < c.n; i++) { share[i] = area[ids[c.lo + i]] * c.n / sum; if (share[i] < 1) small[s++] = i; else large[l++] = i; }
      const set = (i, k, p) => { const e = c.lo + i; pick[e * 2] = ids[e]; pick[e * 2 + 1] = ids[c.lo + k]; odds[e] = Math.round(p * 65535); };
      while (s && l) { const i = small[--s], k = large[l - 1]; set(i, k, share[i]); share[k] -= 1 - share[i]; if (share[k] < 1) { l--; small[s++] = k; } }
      while (l) { const i = large[--l]; set(i, i, 1); }
      while (s) { const i = small[--s]; set(i, i, 1); }
      c.area = sum; c.kind = kindAt(ids[c.lo]); c.far = isFar(ids[c.lo]) > 0; for (let k = 0; k < 3; k++) { c.box[k] -= 2 * big; c.box[k + 3] += 2 * big; }
      if (isLoose(ids[c.lo]) && st.blow) { c.box[0] -= 2; c.box[3] += st.blow.far * 1.2; c.box[1] -= 12; c.box[4] += 3; c.box[2] -= 6; c.box[5] += 6; }
      else if (isLoose(ids[c.lo])) { const m = 2 * scene.unit; c.box[0] = -5.2 * m; c.box[3] = 5.2 * m; c.box[1] -= m; c.box[4] += FALLS * m; c.box[2] -= m; c.box[5] += m; }      // (wherever they may be on their way down)
    }
    const few = []; if (tree) {      // every branch: how large it is, and splats out of it, each as likely as it is large (the chunks' own lists are made that way already)
      const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
      const grow = c => {
        if (!c.kids) return; c.box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; let many = 0;
        for (const q of c.kids) { grow(q); c.area += q.area; many += q.n; c.far = q.far; c.kind = q.kind; for (let k = 0; k < 3; k++) { c.box[k] = Math.min(c.box[k], q.box[k]); c.box[k + 3] = Math.max(c.box[k + 3], q.box[k + 3]); } }
        c.wide = Math.max(c.box[3] - c.box[0], c.box[4] - c.box[1], c.box[5] - c.box[2]); c.lo = n + few.length; c.n = Math.min(FEW, many);
        for (let i = 0; i < c.n; i++) { let a = rnd() * c.area, q = 0; while (q < c.kids.length - 1 && a >= c.kids[q].area) a -= c.kids[q++].area; const e = c.kids[q].lo + Math.floor(rnd() * c.kids[q].n); few.push(e < n ? pick[rnd() * 65535 < odds[e] ? e * 2 : e * 2 + 1] : few[e - n]); }
      };
      tree.forEach(grow);
    }
    const vao = gl.createVertexArray(), more = [new Uint32Array(few.length * 2).map((v, i) => few[i >> 1]), new Uint16Array(few.length).fill(65535)], bufs = [pick, odds].map((a, i) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a.byteLength + more[i].byteLength, gl.STATIC_DRAW); gl.bufferSubData(gl.ARRAY_BUFFER, 0, a); gl.bufferSubData(gl.ARRAY_BUFFER, a.byteLength, more[i]); return b; });
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs[0]); gl.enableVertexAttribArray(0); gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_INT, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs[1]); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.UNSIGNED_SHORT, true, 0, 0);
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    const wants = d => { d = Math.max(near, d); return Math.exp(-d / fade) / (d * d); }, base = 1.7 * Math.sqrt(st.tiles || 1);      // (wide enough to close a wall of one layer)
    const gap = (v, lo, hi) => v < lo ? lo - v : v > hi ? v - hi : 0;
    return {
      dispose() { bufs.forEach(b => gl.deleteBuffer(b)); gl.deleteVertexArray(vao); }, shows: () => true,      // (which kinds of tiles are there now)
      // end: beyond this everything has faded away (0: nothing has); given, the sky's splats are left out, as something else lies behind the points
      // m: projection x view; slack: how far points may stray from their place (Infinity: anywhere); copies: where the scene is drawn, use(copy): tells the shader
      draw(U, d, eye, m, slack, copies, use, warp, least, end) {
        if (warp) return this.drawBent(U, d, eye, m, slack, copies, use, warp, least);
        const all = copies.map(c => { const q = c.m; if (q.R) { const R = q.R, t = q.t, v = [eye.x - t[0], eye.y - t[1], eye.z - t[2]], [ex, ey, ez] = [0, 1, 2].map(k => R[k] * v[0] + R[3 + k] * v[1] + R[6 + k] * v[2]), M = new Float32Array(m);
            for (let i = 0; i < 4; i++) { for (let k = 0; k < 3; k++) M[k * 4 + i] = m[i] * R[k] + m[4 + i] * R[3 + k] + m[8 + i] * R[6 + k]; M[12 + i] = m[i] * t[0] + m[4 + i] * t[1] + m[8 + i] * t[2] + m[12 + i]; } return {c, e: {x: ex, y: ey, z: ez}, M}; }
          const x = eye.x - q.x, z = eye.z - q.z, e = {x: q.c * x + q.s * z, y: eye.y - q.y, z: -q.s * x + q.c * z}, M = new Float32Array(m);
          for (let i = 0; i < 4; i++) { M[i] = m[i] * q.c + m[8 + i] * q.s; M[8 + i] = -m[i] * q.s + m[8 + i] * q.c; M[12 + i] = m[i] * q.x + m[4 + i] * q.y + m[8 + i] * q.z + m[12 + i]; } return {c, e, M}; });
        const has = (c, h) => (c.kind === 0 || this.shows(c.kind)) && (end === undefined ? !h.c.part || (h.c.part === 'sky') === c.far : !c.far && h.c.part !== 'sky'); let sum = 0;
        // what each copy is drawn from: all its chunks, or with a tree the branches that are far enough away
        const parts = h => { if (!tree) return chunks; const out = [], todo = tree.slice(); while (todo.length) { const c = todo.pop(), b = c.box; if (!c.kids || Math.hypot(gap(h.e.x, b[0], b[3]), gap(h.e.y, b[1], b[4]), gap(h.e.z, b[2], b[5])) > 2.5 * c.wide) out.push(c); else todo.push(...c.kids); } return out; };
        for (const h of all) for (const c of h.parts = parts(h)) {
          if (!has(c, h)) continue;
          const b = c.box, x = (b[0] + b[3]) / 2 - h.e.x, y = (b[1] + b[4]) / 2 - h.e.y, z = (b[2] + b[5]) / 2 - h.e.z;
          sum += c.area * wants(Math.hypot(x, y, z));
        }
        const rate = budget * d / (sum || 1);
        gl.uniform4f(U.uDens, rate, near, fade, maxR); gl.uniform1f(U.uPtBase, base);
        gl.bindVertexArray(vao);
        for (const h of all) {
          use(h.c); const eye = h.e, m = h.M;
          for (const c of h.parts) {
            if (!has(c, h)) continue;
            const b = c.box;
            if (slack < Infinity) {
              // out of the picture: all eight corners beyond one of its sides
              let out = 31;
              for (let q = 0; q < 8 && out; q++) {
                const x = q & 1 ? b[3] + slack : b[0] - slack, y = q & 2 ? b[4] + slack : b[1] - slack, z = q & 4 ? b[5] + slack : b[2] - slack;
                const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
                out &= (cx < -cw ? 1 : 0) | (cx > cw ? 2 : 0) | (cy < -cw ? 4 : 0) | (cy > cw ? 8 : 0) | (cw < 0 ? 16 : 0);
              }
              if (out) continue;
            }
            const far = Math.hypot(gap(eye.x, b[0], b[3]), gap(eye.y, b[1], b[4]), gap(eye.z, b[2], b[5])); if (end && far > end) continue;
            const most = c.area * rate * wants(far);
            if (most < 0.5) continue;
            const rounds = Math.floor(most / c.n), rest = Math.ceil(most - rounds * c.n);
            if (rounds) { gl.uniform4f(U.uChunk, c.lo, c.n, c.area, 0); gl.drawArraysInstanced(gl.POINTS, c.lo, c.n, rounds); }
            if (rest) { gl.uniform4f(U.uChunk, c.lo, c.n, c.area, rounds); gl.drawArrays(gl.POINTS, c.lo, rest); }
          }
        }
        gl.bindVertexArray(null);
      },
      // the same in a street that is bent as it is drawn: here a chunk is a ball round where its middle is seen. least: chunks with fewer points than this are left out
      // (in the mirror picture two thirds of them, far away, bring a fifteenth of the points)
      drawBent(U, d, eye, m, slack, copies, use, warp, least) {
        const sides = [[1, 0], [-1, 0], [1, 1], [-1, 1]].map(([s, k]) => { const v = [0, 4, 8, 12].map(i => m[i + 3] + s * m[i + k]), l = Math.hypot(v[0], v[1], v[2]); return v.map(q => q / l); }), all = []; let sum = 0;
        for (const q of copies) if (q.part !== 'sky') for (const c of chunks) {
          const b = c.box, t = q.m.t || [q.m.x, q.m.y, q.m.z], z = (b[2] + b[5]) / 2 + t[2], r = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2; if (Math.abs(z - warp.z) > warp.reach + r || q.side && Math.abs(z - warp.z) < warp.beside) continue;
          const w = warp.to([(b[0] + b[3]) / 2 + t[0], (b[1] + b[4]) / 2, z]), far = Math.hypot(w[0] - eye.x, w[1] - eye.y, w[2] - eye.z); sum += c.area * wants(far);
          if (slack === Infinity || sides.every(s => s[0] * w[0] + s[1] * w[1] + s[2] * w[2] + s[3] > -1.6 * r - slack)) all.push([q, c, Math.max(0, far - 1.2 * r)]);
        }
        const rate = budget * d / (sum || 1); let now = null; gl.uniform4f(U.uDens, rate, near, fade, maxR); gl.uniform1f(U.uPtBase, base); gl.bindVertexArray(vao);
        for (const [q, c, far] of all) {
          const most = c.area * rate * wants(far); if (most < least) continue; if (q !== now) use(now = q);
          const rounds = Math.floor(most / c.n), rest = Math.ceil(most - rounds * c.n);
          if (rounds) { gl.uniform4f(U.uChunk, c.lo, c.n, c.area, 0); gl.drawArraysInstanced(gl.POINTS, c.lo, c.n, rounds); }
          if (rest) { gl.uniform4f(U.uChunk, c.lo, c.n, c.area, rounds); gl.drawArrays(gl.POINTS, c.lo, rest); }
        }
        gl.bindVertexArray(null);
      },
    };
  }
  function pointCloud(gl) {
    const pts = {n: 0, pos: null, vao: gl.createVertexArray(), bufs: [0, 1, 2].map(() => gl.createBuffer())};
    gl.bindVertexArray(pts.vao);
    [[3, gl.FLOAT, false], [4, gl.UNSIGNED_BYTE, true], [4, gl.BYTE, true]].forEach(([size, type, norm], i) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, pts.bufs[i]); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, type, norm, 0, 0); });
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    pts.put = r => {
      [r.pos.subarray(0, r.n * 3), r.col.subarray(0, r.n * 4), r.nrm.subarray(0, r.n * 4)].forEach((a, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, pts.bufs[i]); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); });
      gl.bindBuffer(gl.ARRAY_BUFFER, null); pts.n = r.n;
    };
    pts.dispose = () => { pts.bufs.forEach(b => gl.deleteBuffer(b)); gl.deleteVertexArray(pts.vao); };
    return pts;
  }
  // More points than the first share: further shares of the same size, each scattered anew over the same splats, made in the background the
  // first time they are asked for. need(d): d shares, please; gives a promise while some are still on their way, else null.
  function morePoints(gl, scene, budget) {
    let worker = null, waiting = null, dead = false, full = false, giveUp = null;
    const make = k => new Promise((done, fail) => {
      if (!worker) {
        const url = URL.createObjectURL(new Blob([scatter + ';let D; onmessage = e => { if (e.data.D) { D = e.data.D; return; } const r = scatter(D, e.data.seed); postMessage(r, [r.pos.buffer, r.col.buffer, r.nrm.buffer]); };'], {type: 'text/javascript'}));
        worker = new Worker(url); URL.revokeObjectURL(url); worker.postMessage({D: weigh(scene, budget)});
      }
      giveUp = fail; worker.onmessage = e => done(e.data); worker.onerror = fail;
      worker.postMessage({seed: (0x9e3779b9 + k * 0x1f123bb5) | 0 || 1});
    });
    let want = 1;
    async function fill() {
      try {
        while (!dead && scene.more.length + 1 < want) {
          const r = await make(scene.more.length + 1); if (dead) return;
          const p = pointCloud(gl); while (gl.getError()) {} p.put(r);
          if (gl.getError()) { p.dispose(); full = true; break; }                                    // the graphics card has no room for more: stay with what there is
          scene.more.push(p);
        }
      } catch (e) { if (dead) return; full = true; console.warn('Splat Tide: no more points', e); }
      waiting = null; if (worker) { worker.terminate(); worker = null; }                             // (gives its copy of the scene back)
    }
    scene.need = d => { const k = Math.ceil(d - 1e-6); if (k > want) want = k; if (!waiting && !full && !dead && scene.more.length + 1 < want) waiting = fill(); return waiting; };
    return () => { dead = true; if (worker) { worker.terminate(); giveUp(); } scene.more.forEach(p => p.dispose()); scene.more = []; };
  }

  // ---------- network ----------
  // Some of the points become marks; each mark is linked to its nearest few marks within reach.
  // The scene doesn't move, so the web is worked out once and only redrawn.
  const ENDS = [[0, -1], [0, 1], [1, 1], [0, -1], [1, 1], [1, -1]];
  function buildNetwork(gl, scene, net, P) {
    const HOME = scene.home, pts = scene.pts;
    net.links = net.marks = 0;
    const want = Math.round(P.nodes);
    if (!want || !pts.n) return;
    const u = scene.unit, far = scene.cfg && scene.cfg.dist ? 14 * u : 55 * scene.spread, dfn = scene.cfg && scene.cfg.dist, src = pts.pos, nodes = [];
    // the points are already shuffled, so the first ones that are near enough are an even sample
    for (let i = 0; i < pts.n && nodes.length < want * 3; i++) {
      const x = src[i * 3], y = src[i * 3 + 1], z = src[i * 3 + 2];
      if ((dfn ? dfn(x, y, z) : Math.hypot(x - HOME.x, y - HOME.y, z - HOME.z)) < far) nodes.push(x, y, z);
    }
    const n = nodes.length / 3, k = Math.max(1, Math.round(P.partners));
    const maxD = (P.nreach * (scene.spread ? Math.sqrt(scene.spread * u) : u)) ** 2, minD = maxD * 0.02, seen = new Set(), out = [], marks = [];
    let seed = 0x2545f491;
    const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
    const bd = new Float64Array(k), bj = new Int32Array(k);
    // the marks are put in boxes first, so that each has to look only at those round it, nearest boxes first: with twenty thousand of them, all against all would take seconds
    const R = Math.sqrt(maxD), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n * 3; i++) { const a = i % 3; if (nodes[i] < lo[a]) lo[a] = nodes[i]; if (nodes[i] > hi[a]) hi[a] = nodes[i]; }
    const span = lo.map((v, a) => Math.max(hi[a] - v, 1e-6)); let cell = Math.max(R / 8, Math.cbrt(span[0] * span[1] * span[2] / Math.max(n, 1)));
    let dim; while ((dim = span.map(v => Math.floor(v / cell) + 1))[0] * dim[1] * dim[2] > 262144) cell *= 1.25;
    const boxAt = (v, a) => Math.min(dim[a] - 1, Math.floor((v - lo[a]) / cell)), box = new Int32Array(n), first = new Int32Array(dim[0] * dim[1] * dim[2] + 1), list = new Int32Array(n);
    for (let i = 0; i < n; i++) first[(box[i] = boxAt(nodes[i * 3], 0) + dim[0] * (boxAt(nodes[i * 3 + 1], 1) + dim[1] * boxAt(nodes[i * 3 + 2], 2))) + 1]++;
    for (let i = 1; i < first.length; i++) first[i] += first[i - 1];
    { const at = first.slice(); for (let i = 0; i < n; i++) list[at[box[i]]++] = i; }
    const rings = Math.ceil(R / cell);
    for (let i = 0; i < n; i++) {
      const ax = nodes[i * 3], ay = nodes[i * 3 + 1], az = nodes[i * 3 + 2], cx = boxAt(ax, 0), cy = boxAt(ay, 1), cz = boxAt(az, 2);
      bd.fill(Infinity); bj.fill(-1);
      for (let g = 0; g <= rings && (g < 2 || bd[k - 1] > ((g - 1) * cell) ** 2); g++)
        for (let z = Math.max(0, cz - g); z <= Math.min(dim[2] - 1, cz + g); z++) for (let y = Math.max(0, cy - g); y <= Math.min(dim[1] - 1, cy + g); y++) {
          const whole = z === cz - g || z === cz + g || y === cy - g || y === cy + g;                  // (only the outside of this ring of boxes: the inside has been looked at)
          for (let x = cx - g; x <= cx + g; x += whole || !g ? 1 : 2 * g) {
            if (x < 0 || x >= dim[0]) continue;
            const b = x + dim[0] * (y + dim[1] * z);
            for (let e = first[b]; e < first[b + 1]; e++) {
              const j = list[e]; if (j === i) continue;
              const dx = nodes[j * 3] - ax, dy = nodes[j * 3 + 1] - ay, dz = nodes[j * 3 + 2] - az, d = dx * dx + dy * dy + dz * dz;
              if (d > maxD || d < minD || d >= bd[k - 1]) continue;
              let q = k - 1;
              while (q > 0 && bd[q - 1] > d) { bd[q] = bd[q - 1]; bj[q] = bj[q - 1]; q--; }
              bd[q] = d; bj[q] = j;
            }
          }
        }
      marks.push(ax, ay, az, -10, rnd());
      for (let q = 0; q < k; q++) {
        const j = bj[q]; if (j < 0) continue;
        const key = i < j ? i * n + j : j * n + i;
        if (seen.has(key)) continue;
        seen.add(key);
        const r = rnd();
        const bx = nodes[j * 3], by = nodes[j * 3 + 1], bz = nodes[j * 3 + 2];
        // two triangles: corners at end A (t = 0) and end B (t = 1), on either edge of the ribbon
        for (const [t, sd] of ENDS)
          t ? out.push(bx, by, bz, 1, r, ax, ay, az, sd) : out.push(ax, ay, az, 0, r, bx, by, bz, sd);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, net.lineBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, net.markBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(marks), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    net.links = out.length / 54; net.marks = n; net.pos = marks;
  }

  // Rotate the scene a quarter turn about x: one tap stands a z-up file upright, two turn it upside down.
  function flipStore(st) {
    const t0 = st.t0, t1 = st.t1, h = Math.SQRT1_2;
    for (let k = 0; k < st.n; k++) {
      const i = k * 4, y = t0[i + 1];
      t0[i + 1] = t0[i + 2]; t0[i + 2] = -y;
      const bx = t1[i + 1] / 127.5 - 1, by = t1[i + 2] / 127.5 - 1, bz = t1[i + 3] / 127.5 - 1;
      const bw = Math.sqrt(Math.max(0, 1 - bx * bx - by * by - bz * bz));
      let qx = h * (bx - bw), qy = h * (by + bz), qz = h * (bz - by);
      if (h * (bw + bx) < 0) { qx = -qx; qy = -qy; qz = -qz; }      // keep the stored quaternion's w positive
      t1[i + 1] = byte(qx * 127.5 + 127.5); t1[i + 2] = byte(qy * 127.5 + 127.5); t1[i + 3] = byte(qz * 127.5 + 127.5);
    }
    if (st.cam) st.cam = [st.cam[0], st.cam[2], -st.cam[1]];
    st.loop = st.floorY = null;
    return st;
  }


  // ---------- camera ----------
  // A walk (the jungle) follows its path; anything else is seen from a slow closed loop round the middle. P's view settings and the
  // viewer's own looking and travelling (user) are added on top.
  function pose(scene, P, S) {
    if (scene.bend) return bent(scene, P, S);
    const on = P.cam === 'path' && P.path && pathAt(P.path, S.camT, P);
    if (on) { const c = pose(scene, Object.assign({}, P, {cam: 'still'}), S); return aimed({...on, ...(P.hand ? {yaw: on.yaw + P.hand.yaw, pitch: on.pitch + P.hand.pitch} : null), ground: c.ground, roll: P.bank ? P.bank * Math.PI / 180 * bankOnPath(P, S.camT, scene.unit, on.yaw) : 0}); }
    const lp = loopOf(scene, P); if (lp) { const c = along(scene, lp, P, S); return scene.store.map && P.cam !== 'path' ? aimed(SplatTide.mapPose(scene, P, S, c)) : c; }
    const user = S.user, HOME = scene.home, u = scene.unit, cfg = scene.cfg, walk = cfg && cfg.walk;
    const t = S.glide + P.at * (walk ? cfg.loop : 40 * Math.PI), a = t * 0.05, w = walk ? cfg.walk(t) : null, sway = Math.sin(a * 0.7) * P.sway;
    const yaw = (w ? w.yaw + 0.12 * sway : HOME.yaw + 0.35 * sway) + P.yaw * Math.PI / 180 + user.yaw;
    const pitch = Math.max(-1.3, Math.min(1.3, (w ? w.pitch : HOME.pitch) + P.pitch * Math.PI / 180 + user.pitch));
    const c = w ? {x: w.x, y: w.y, z: w.z, ground: w.ground} : {x: HOME.x + 1.6 * u * Math.cos(a), y: HOME.y + 0.12 * u * Math.sin(a * 1.3), z: HOME.z + 1.0 * u * Math.sin(a), ground: scene.ground};
    c.x += user.ox + Math.sin(yaw) * P.fwd * u; c.z += user.oz - Math.cos(yaw) * P.fwd * u; c.y += user.oy + P.up * u;
    c.yaw = yaw; c.pitch = pitch;
    if (P.bank) { const bend = d => { const a = cfg.walk(t - d), b = cfg.walk(t + d); return (near(b.yaw, a.yaw) - a.yaw) / Math.max(1e-6, Math.hypot(b.x - a.x, b.z - a.z)); }; c.roll = banked(P, S, w ? (bend(2.5) + bend(5)) / 2 : 0, u, w ? yaw - w.yaw : 0); }
    if (P.tip && w) { const rise = d => { const a = cfg.walk(t - d), b = cfg.walk(t + d); return (b.y - a.y) / Math.max(1e-6, Math.hypot(b.x - a.x, b.z - a.z)); }; tipped(P, c, (rise(1.5) + rise(3.5)) / 2, yaw - w.yaw); }
    return aimed(c);
  }
  /* leaning into the turns, as a plane does: P.bank degrees in a tight one. bend: how much the way turns to the right for each unit of length. It goes by the place
     alone, so a moment looks the same each time; only the turning you do yourself while you walk (user.turn, a second) comes on top. Looking back along the way it leans the other way */
  // looking up a slope and down it, as far as it climbs where you are (rise: for each step along the way) and as far as you look along the way (off: how far you have turned from it)
  const tipped = (P, c, rise, off) => { c.pitch = Math.max(-1.3, Math.min(1.3, c.pitch + P.tip * Math.atan(rise) * Math.cos(off))); };
  const banked = (P, S, bend, u, off) => P.bank * Math.PI / 180 * Math.tanh(bend * u / 0.03 + (S.user.turn || 0) / 0.6) * Math.cos(off);
  function bankOnPath(P, t, u, yaw) {
    const v = P.path, all = pathTime(v, P), round = P.camround === 'on' && v.length > 1; if (v.length < 2 || !(all > 0)) return 0; if (round) t = ((t % all) + all) % all; else t = Math.max(0, Math.min(all, t));
    // (never across a cut)
    let lo = round ? -Infinity : 0, hi = round ? Infinity : all, at = 0; for (let i = 1; i <= v.length; i++) { const q = v[i % v.length]; if (i === v.length && !round) break; at += Math.max(0, q.s); if (!(q.s > 0)) { if (at <= t) lo = at + 1e-4; else { hi = Math.min(hi, at - 1e-4); } } }
    let sum = 0; for (const d of [0.4, 0.9]) { const h = Math.min(d, t - lo, hi - t); if (h < 0.05) continue; const [a, m, b] = [t - h, t, t + h].map(x => pathAt(v, x, P)), x0 = m.x - a.x, z0 = m.z - a.z, x1 = b.x - m.x, z1 = b.z - m.z, l = (Math.hypot(x0, z0) + Math.hypot(x1, z1)) / 2; if (l < 0.02 * u * h) continue;
      sum += Math.atan2(x0 * z1 - z0 * x1, x0 * x1 + z0 * z1) / l * Math.min(1, l / h / u) * Math.cos(yaw - Math.atan2(b.x - a.x, -(b.z - a.z))) / 2; }
    return Math.tanh(sum * u / 0.03);
  }
  // a scene that bends (gravity.js): the walk follows the street wherever it goes. spot: the same place as metres along it, height over the street, metres to the right
  // of its middle, and the look measured from the way ahead; that is what views and the person's own steps are kept as
  function bent(scene, P, S) {
    const g = scene.bend, user = S.user, u = scene.unit, on = P.cam === 'path' && P.path && pathAt(P.path, S.camT, P), sway = Math.sin(S.glide * 0.035) * P.sway;
    const v = on || {x: scene.store.bend.start + S.glide * 1.5 * u + P.at * g.len + (user.al || 0) + P.fwd * u, y: Math.max(0.42, scene.home.y + user.oy + P.up * u), z: user.sd || 0, yaw: 0.12 * sway + P.yaw * Math.PI / 180 + user.yaw, pitch: Math.max(-1.3, Math.min(1.3, P.pitch * Math.PI / 180 + user.pitch))};
    const q = g.at(v.x, v.y, v.z, P.tipping || 3.5), sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), sp = Math.sin(v.pitch), cp = Math.cos(v.pitch), {T, U, R} = q, sum = (a, b, c) => T.map((t, i) => a * t + b * U[i] + c * R[i]), turn = d => { const w = g.at(v.x + d * u, v.y, v.z, P.tipping || 3.5).turnX - g.at(v.x - d * u, v.y, v.z, P.tipping || 3.5).turnX; return Math.atan2(Math.sin(w), Math.cos(w)) / (2 * d * u); };
    return {x: q.eye[0], y: q.eye[1], z: q.eye[2], look: sum(cy * cp, sp, sy * cp), right: sum(-sy, 0, cy), up: sum(-cy * sp, cp, -sy * sp), yaw: q.face + v.yaw, pitch: v.pitch, turnX: q.turnX + v.yaw, turnY: q.turnY + v.pitch,
      ground: 0, face: q.face, level: q.level, other: q.other, gap: q.gap, axes: q, s: v.x, roll: P.bank ? banked(P, S, (turn(4) + turn(9)) / 2, u, v.yaw) : 0, spot: {x: v.x, y: v.y, z: v.z, yaw: v.yaw, pitch: v.pitch}, ...(on ? {fov: v.fov, focus: v.focus} : {})};
  }
  /* How the bending alley is bent now, seen from c (null for any other scene): P.curl -1..1, 1: up and all the way round, its two ends meet overhead; P.twist -1..1, 1: once
     round in 48 metres. The shaders do the same (SH_WARP). to / from: a place in the straight street to where it is seen and back, way: the same for a direction there.
     over: as in the picture in a floor of that height. beside: from how far off the streets next to it are drawn (nearer, this one's houses hide them) */
  function warpOf(scene, P, c) {
    const city = scene.store.warps, g = city || scene.bend; if (!city && (!g || !g.warp)) return null;
    const {sin, cos, abs, sign, hypot, atan2, min, PI} = Math, z0 = c.z; let curl, wind, high, up_ = 1, side_ = 0;
    if (!city) { curl = (P.curl == null ? 1 : P.curl) * PI / g.reach; wind = (P.twist || 0) * 2 * PI / 48; high = P.twisthigh == null ? 2 : P.twisthigh; }
    else {      // a whole city (store.warps: how far it is drawn, how far one twist is): up and to the side at once, turning about the height you fly at
      const a = P.cityup || 0, b = P.cityside || 0, l = hypot(a, b); if (!l && !P.citytwist) return null; curl = min(1, l) * PI / g.reach; if (l) { up_ = a / l; side_ = b / l; } wind = (P.citytwist || 0) * 2 * PI / g.turn; high = c.y;
    }
    const turnIn = (x, y) => [up_ * x - side_ * y, up_ * y + side_ * x], turnOut = (x, y) => [up_ * x + side_ * y, up_ * y - side_ * x];
    const to = ([x, y, z], over) => { if (over != null) y = 2 * over - y; const d = z0 - z, a = wind * d, b = curl * d, s = sin(a), k = cos(a), up = high + s * x + k * (y - high), h = sin(b / 2), small = abs(b) < 1e-6, [p, q] = turnIn(k * x - s * (y - high), up); return [...turnOut(p, q * cos(b) + (small ? 0 : 2 * h * h / b) * d), z0 - (small ? 1 : sin(b) / b) * d + q * sin(b)]; };
    const from = ([x, y, z]) => { [x, y] = turnIn(x, y); let d = z0 - z; if (abs(curl) > 1e-6) { const R = 1 / curl, s = sign(R), v = R - y; y = R - s * hypot(v, d); d = atan2(s * d, s * v) * R; } const a = wind * d, k = cos(a), s = sin(a); [x, y] = turnOut(x, y); y -= high; return [k * x + s * y, high - s * x + k * y, z0 - d]; };
    const way = (p, v, over) => { const e = 0.01, a = to(p.map((q, i) => q + v[i] * e), over), b = to(p.map((q, i) => q - v[i] * e), over), w = a.map((q, i) => q - b[i]), l = hypot(...w) || 1; return w.map(q => q / l); };
    return {curl, wind, high, up: up_, side: side_, z: z0, reach: g.reach, beside: !city && c.y < 6 ? 12 : 0, fade: Math.min(14, Math.max(0, 1 - abs(curl) * g.reach / PI) * 60), to, from, way};
  }
  // the ways a view looks, and what is right and up in it
  function axesOf(c) {
    const f = c.look; return {f, ...(c.right ? leaning(c.right, c.up, c.roll) : sides(f, c.roll))};
  }
  // an endless scene of your own (ground.js): how its end joins its start; null while that is off, or where none can be found
  function loopOf(scene, P) {
    if (scene.cfg || scene.bend || !(P.endless || scene.store.always) || !SplatTide.findLoop) return null;      // (always: a scene made to go on for ever)
    const by = P.gates && P.gates[scene.name] || {}, key = JSON.stringify(by);
    if (scene.loopKey !== key) { scene.loopKey = key; scene.loop = SplatTide.findLoop(scene, by); if (scene.loop && scene.store.width) scene.loop.width = scene.store.width; }
    return scene.loop;
  }
  /* the height of the land at a spot, for a scene you walk up and down in (store.land: a grid {x, cell, nx, nz, h}, rows along -z, that repeats) */
  function landAt(L, x, z) {
    const a = Math.max(0, Math.min(L.nx - 1.001, (x - L.x) / L.cell)), c = -z / L.cell, i = Math.floor(a), j = Math.floor(c), u = a - i, w = c - j, r = k => (((k % L.nz) + L.nz) % L.nz) * L.nx, p = r(j), q = r(j + 1);
    return (L.h[p + i] * (1 - u) + L.h[p + i + 1] * u) * (1 - w) + (L.h[q + i] * (1 - u) + L.h[q + i + 1] * u) * w;
  }
  /* the height of whatever ground there is at a spot (what: used where there is none), for lasers to stand on. A scene without a grid of its own land gets one here, made the
     first time it is asked for: in each square the splats known to be floor, or else the lowest there are, but for a few strays. lp, k: an endless scene, and which copy of it */
  function groundAt(scene, x, z, what, lp, k) {
    if (scene.store.land) return landAt(scene.store.land, x, z); if (scene.store.map) return SplatTide.mapLand(scene.store.map, x, z, scene.relief || 0);
    const g = scene.under || (scene.under = groundOf(scene)); let up = 0; if (lp) { const m = lp.copy(k); [x, z] = lp.take(m, x, z); up = m.y; }
    const i = Math.floor((x - g.x) / g.cell), j = Math.floor((z - g.z) / g.cell);
    for (let r = 0; r < 4; r++) { let sum = 0, n = 0; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r || i + a < 0 || i + a >= g.nx || j + b < 0 || j + b >= g.nz) continue; const v = g.h[(j + b) * g.nx + i + a]; if (v === v) { sum += v; n++; } } if (n) return sum / n + up; }
    return what;
  }
  function groundOf(scene) {
    const {pos, n, store: st, home: H, unit: u} = scene, by = Math.max(1, Math.floor(n / 1500000)), far = scene.farR || Infinity, xs = [], zs = [], ok = i => st.t2[i * 4 + 3] > 60 && Math.hypot(pos[i * 3] - H.x, pos[i * 3 + 1] - H.y, pos[i * 3 + 2] - H.z) < far;
    for (let i = 0, s = Math.max(1, Math.floor(n / 20000)); i < n; i += s) if (ok(i)) { xs.push(pos[i * 3]); zs.push(pos[i * 3 + 2]); } xs.sort((a, b) => a - b); zs.sort((a, b) => a - b);
    const m = xs.length, e = Math.floor(m * 0.005), x = xs[e], z = zs[e], w = xs[m - 1 - e] - x, d = zs[m - 1 - e] - z, cell = Math.max(0.7 * u, Math.max(w, d) / 700), nx = Math.floor(w / cell) + 1, nz = Math.floor(d / cell) + 1, h = new Float32Array(nx * nz).fill(NaN), at = i => { const a = Math.floor((pos[i * 3] - x) / cell), b = Math.floor((pos[i * 3 + 2] - z) / cell); return a < 0 || b < 0 || a >= nx || b >= nz || !ok(i) ? -1 : b * nx + a; };
    const from = new Uint32Array(nx * nz + 1), sum = new Float32Array(nx * nz), floor = new Uint32Array(nx * nz), where = new Int32Array(Math.ceil(n / by)); for (let i = 0, q = 0; i < n; i += by, q++) { const c = where[q] = at(i); if (c < 0) continue; from[c + 1]++; if (st.t0[i * 4 + 3] >= 65536 && st.t0[i * 4 + 3] < 131072) { sum[c] += pos[i * 3 + 1]; floor[c]++; } }
    for (let c = 0; c < nx * nz; c++) from[c + 1] += from[c]; const ys = new Float32Array(from[nx * nz]), next = from.slice(); for (let i = 0, q = 0; i < n; i += by, q++) if (where[q] >= 0) ys[next[where[q]]++] = pos[i * 3 + 1];
    for (let c = 0; c < nx * nz; c++) { const a = from[c], k = from[c + 1] - a; if (floor[c]) h[c] = sum[c] / floor[c]; else if (k > 1) h[c] = ys.subarray(a, a + k).sort()[Math.floor(k * 0.05)]; }
    return {x, z, cell, nx, nz, h};
  }
  // there the walk follows the street, round every corner: what you add by hand (user.al on along it, user.sd to its right) follows it as well
  function along(scene, lp, P, S) {
    const user = S.user, u = scene.unit, sway = Math.sin(S.glide * 0.035) * P.sway, s = lp.start + S.glide * (lp.pace || 1.5 * u) + P.at * lp.len + (user.al || 0) + P.fwd * u, p = lp.place(s), face = lp.facing(s), sd = (user.sd || 0) + (P.aside || 0) * u, rise = lp.height ? lp.height(s) : scene.store.slope ? (lp.b.y - lp.a.y) * (s - lp.start) / lp.len : lp.copy(p[2]).y;      // (a street on a slope climbs or falls all the way; any other is level, and a step may come where copies meet)
    const c = {x: p[0] + Math.cos(face) * sd + user.ox, y: scene.home.y + rise + user.oy + P.up * u, z: p[1] + Math.sin(face) * sd + user.oz, ground: (scene.floor ? scene.floor.y : scene.ground) + rise, k: p[2], face, rise};
    if (scene.store.land) { const y = landAt(scene.store.land, c.x, c.z); c.rise = y - scene.store.floorY; c.ground = y; c.y += c.rise; }
    c.yaw = face + 0.12 * sway + P.yaw * Math.PI / 180 + user.yaw; c.pitch = Math.max(-1.3, Math.min(1.3, scene.home.pitch + P.pitch * Math.PI / 180 + user.pitch));
    if (lp.tilt) c.pitch = Math.max(-1.3, Math.min(1.3, c.pitch + 0.5 * lp.tilt(s)));      // (half as steep as the way, so that hills are felt and the view doesn't nod)
    if (P.bank) { const bend = d => (near(lp.facing(s + d), lp.facing(s - d)) - lp.facing(s - d)) / (2 * d); c.roll = banked(P, S, (bend(4 * u) + bend(9 * u)) / 2, u, c.yaw - face); }
    if (P.tip && scene.store.land) { const h = v => { const q = lp.place(v), f = lp.facing(v); return landAt(scene.store.land, q[0] + Math.cos(f) * sd + user.ox, q[1] + Math.sin(f) * sd + user.oz); }; let sum = 0; for (const d of [2, 4, 7]) sum += (h(s + d * u) - h(s - d * u)) / (2 * d * u) / 3; tipped(P, c, sum, c.yaw - face); }
    return aimed(c);
  }
  /* a step of d the way you look (up included). On a street it goes along the street, and stays between its walls */
  function travel(scene, P, S, look, d, lim) {
    if (scene.bend) { const u = S.user, q = bent(scene, Object.assign({}, P, {cam: 'still'}), S), k = v => scene.bend.dot(look, v) * d, w = scene.bend.wide - 1.1 * scene.unit; u.al = (u.al || 0) + k(q.axes.T); u.sd = Math.max(-w, Math.min(w, (u.sd || 0) + k(q.axes.R))); u.oy = Math.max(0.42 - scene.home.y, Math.min(7, u.oy + k(q.axes.U))); return; }
    const u = S.user, lp = P.cam === 'path' ? null : loopOf(scene, P), c = v => Math.max(-lim, Math.min(lim, v));
    if (!lp) { u.ox = c(u.ox + look[0] * d); u.oy = c(u.oy + look[1] * d); u.oz = c(u.oz + look[2] * d); return; }
    if (scene.store.fly) {      // flying: level as long as you look the way the scene opens; look farther down or up and you go down or up
      const tilt = Math.asin(Math.max(-1, Math.min(1, look[1]))) - scene.home.pitch, flat = Math.hypot(look[0], look[2]) || 1, k = Math.cos(tilt) / flat; look = [look[0] * k, Math.sin(tilt), look[2] * k];
    }
    if (lp.tilt) {      // the same on a line in the air. On a road that climbs the height is the road's, however you look
      const o = along(scene, lp, P, S), tilt = Math.asin(Math.max(-1, Math.min(1, look[1]))) - (o.pitch - u.pitch - P.pitch * Math.PI / 180), flat = Math.hypot(look[0], look[2]) || 1, k = scene.store.loop.hilly ? 1 / flat : Math.cos(tilt) / flat; look = [look[0] * k, scene.store.loop.hilly ? 0 : Math.sin(tilt), look[2] * k];
    }
    const at = along(scene, lp, P, S), sx = Math.sin(at.face), cx = Math.cos(at.face), w = Math.max(0, lp.width / 2 - 1.1 * scene.unit), low = lp.flight ? -lim : 0.8 * scene.unit - (scene.home.y - at.ground + at.rise);
    u.al = (u.al || 0) + (look[0] * sx - look[2] * cx) * d; u.sd = Math.max(-w, Math.min(w, (u.sd || 0) + (look[0] * cx + look[2] * sx) * d)); if (!scene.store.land) u.oy = Math.max(low, c(u.oy + look[1] * d));
  }
  const aimed = c => { c.look = [Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), -Math.cos(c.yaw) * Math.cos(c.pitch)]; return c; };
  // stand exactly there: what the viewer's own looking and travelling has to be for it
  function stand(scene, P, S, to) {
    const u = S.user, Q = Object.assign({}, P, {cam: 'still'}); Object.assign(u, {yaw: 0, pitch: 0, ox: 0, oy: 0, oz: 0, al: 0, sd: 0});
    if (scene.bend) { const o = bent(scene, Q, S).spot; Object.assign(u, {al: to.x - o.x, oy: to.y - o.y, sd: to.z, yaw: near(to.yaw, o.yaw) - o.yaw, pitch: to.pitch - o.pitch}); return; }
    const lp = loopOf(scene, Q);
    if (lp) { const q = lp.nearest(to.x, to.z), w = lp.width / 2, o = along(scene, lp, Q, S); u.sd = Math.max(-w, Math.min(w, q.side)); u.al = q.s - lp.nearest(o.x, o.z, o.k).s; }
    let c = pose(scene, Q, S); u.yaw = near(to.yaw, c.yaw) - c.yaw; u.pitch = to.pitch - c.pitch;
    c = pose(scene, Q, S); u.ox = to.x - c.x; u.oz = to.z - c.z; if (scene.store.land) c = pose(scene, Q, S); u.oy = to.y - c.y;
  }
  const near = (a, b) => b + Math.atan2(Math.sin(a - b), Math.cos(a - b));                        // the same direction, reached the short way round

  /* A planned camera move: views, each {x, y, z, yaw, pitch, fov, focus, s}, s = the seconds it takes to get there from the one before (0: a cut;
     the first one's s is the way back to it, used when the path goes round). o.camway 'flow': straight through the views in one curve, 'stop': resting at each. */
  const pathTime = (views, o) => views.reduce((t, v, i) => t + (i || o.camround === 'on' ? v.s : 0), 0);
  const KEYS = ['x', 'y', 'z', 'yaw', 'pitch', 'fov', 'focus'];
  function pathAt(views, t, o) {
    const n = views.length; if (!n) return null;
    const round = o.camround === 'on' && n > 1, all = pathTime(views, o), one = i => views[(i % n + n) % n], segs = round ? n : n - 1;
    const plain = v => Object.fromEntries(KEYS.map(k => [k, v[k]]));
    if (n === 1 || all <= 0) return plain(views[0]);
    if (round) t = ((t % all) + all) % all; else if (t >= all) return plain(views[n - 1]);
    let i = 0; t = Math.max(0, t); while (i < segs - 1 && t >= one(i + 1).s) { t -= one(i + 1).s; i++; }
    const has = j => round || (j >= 0 && j < n), B = one(i), C = one(i + 1), T = C.s; if (T <= 0) return plain(C);
    const x = Math.min(1, t / T), out = {}, flow = o.camway !== 'stop';
    // the speed through a view: as the way before and the way after ask for, still at either end and at a cut
    const before = flow && has(i - 1) && B.s > 0 ? [one(i - 1), B.s] : null, after = flow && has(i + 2) && one(i + 2).s > 0 ? [one(i + 2), one(i + 2).s] : null;
    for (const k of KEYS) {
      const lens = k === 'fov' || k === 'focus', val = (v, by) => lens ? Math.log(v[k]) : k === 'yaw' && by != null ? near(v[k], by) : v[k];
      const b = val(B), c = val(C, b), v0 = before ? ((b - val(before[0], b)) / before[1] * T + (c - b) / T * before[1]) / (T + before[1]) : 0,
        v1 = after ? ((val(after[0], c) - c) / after[1] * T + (c - b) / T * after[1]) / (T + after[1]) : 0;
      const x2 = x * x, x3 = x2 * x, y = b * (2 * x3 - 3 * x2 + 1) + c * (3 * x2 - 2 * x3) + (v0 * (x3 - 2 * x2 + x) + v1 * (x3 - x2)) * T;
      out[k] = lens ? Math.exp(y) : y;
    }
    out.pitch = Math.max(-1.3, Math.min(1.3, out.pitch));
    return out;
  }
  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([f / aspect,0,0,0, 0,f,0,0, 0,0,(far + near) * nf,-1, 0,0,2 * far * near * nf,0]);
  }
  /* what lies to the right of the picture and what above, for a camera looking along f, leaning to its right by roll */
  function sides(f, roll) {
    const l = Math.hypot(f[2], f[0]) || 1, r = [-f[2] / l, 0, f[0] / l], u = [-r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1]]; return leaning(r, u, roll);
  }
  function leaning(r, u, roll) {
    if (!roll) return {r, u};
    const c = Math.cos(roll), s = Math.sin(roll); return {r: r.map((v, i) => v * c - u[i] * s), u: u.map((v, i) => v * c + r[i] * s)};
  }
  function viewMatrix(c) {
    const {f, r, u} = axesOf(c), at = v => v[0] * c.x + v[1] * c.y + v[2] * c.z;
    return new Float32Array([r[0],u[0],-f[0],0, r[1],u[1],-f[1],0, r[2],u[2],-f[2],0, -at(r), -at(u), at(f), 1]);
  }


  // ---------- programs ----------
  const UNIFORMS = ['uHall','uHallB','uHallC','uHallD','uBare','uT0','uT1','uT2','uView','uProj','uCam','uUnit','uBlow','uUnder','uBg','uViewport','uPal','uFocal','uT','uLen','uSoft','uLag','uColor','uGlow','uFog','uGround','uReach','uContrast','uPt','uMaxPx','uTime','uDrift','uShimmer','uAsm','uFocus','uAperture','uMaxCoc','uNetGain','uNetPulse','uNetSignal','uIsPoint','uLineW','uRise','uRiseH','uRiseT','uRiseGlow','uWind','uPtrD','uPtrF','uPtrR','uScanF','uScanN','uScanO','uScan','uScanPos','uScanW','uScanDim','uLPos','uLCol','uFwd','uLit','uLRange','uAmbient','uHead','uHaze','uPtBase','uFill','uMosaic','uTile','uTileFloat','uTileT','uEdge','uTileVar','uGust','uGustT','uGustDir','uGustFar','uMore','uPtrTwist','uPtrCol','uPtrLamp','uPtrLoose','uRing','uRingF','uShimA','uShimB','uChunk','uSunny','uPetals','uMistTex','uMist','uMistTint','uMistFar','uThin','uMistAlong','uMistLo','uMistSize','uDens','uCopy','uCopyB','uFall','uFallR','uGateA','uGateB','uGateC','uFloor','uFarAt','uFarOnly','uSkyOwn','uFloorTex','uMirror','uBox','uWetA','uWetB','uWetC','uDrop','uVeil','uVeilK','uScanK','uPlot','uClimbs','uPlotA','uPlotB','uScanD','uScanC','uWakeC','uWakeW','uWakeT','uWakeA','uWakeB','uBeamA','uBeamB','uBeamC','uBeamN','uBeamR','uSoftDepth','uT3','uSunA','uSunB','uSunD','uSand','uSandSun','uSandMost','uSoftA','uSoftB','uFew','uTurn','uShift','uBent','uFloorB','uPlateA','uPlateB','uPlates','uWarp','uWarpTo','uWarpY','uWarpTurn','uStrip','uWho','uLevels','uFloorWho','uFlick','uAwayC','uAwayD','uBits','uDotA','uDotB','uDotC','uDotCol','uLens'];
  const POST_VS = `#version 300 es
    out vec2 vUv;
    void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const POST_HEAD = `#version 300 es
    precision highp float; in vec2 vUv; out vec4 o;
`;
  // what a thermal camera shows, from cold to hot
  // each glass of the splitter lens in its own measure, as shares of the picture's height: how far it bends, how long it smears, how far it takes things out of focus, how wide the edge of the clear middle is
  const GLASSES = {
    zoom: {kind: 1, bend: 0.22, blur: 0.38, soft: 0.026, edge: 0.3, spec: 0.3, shape: 0},
    line: {kind: 2, bend: 0.06, blur: 0.26, soft: 0.003, edge: 0.16, spec: 0.55, shape: 2},
    again: {kind: 3, bend: 0.23, blur: 0.012, soft: 0.006, edge: 0.18, spec: 0.35, shape: 0},
    facets: {kind: 4, bend: 0.2, blur: 0.003, soft: 0, edge: 0.004, spec: 0.3, shape: 1},
    swirl: {kind: 5, bend: 0, blur: 0.17, soft: 0.002, edge: 0.34, spec: 0.5, shape: 0},
    ring: {kind: 6, bend: 0.042, blur: 0, soft: 0.003, edge: 0.14, spec: 0.95, shape: 0},
    bubble: {kind: 7, bend: 0.7, blur: 0.12, soft: 0.004, edge: 0.3, spec: 0.5, shape: 0}
  };
  const HEAT = {
    iron: [[0, 0, .05], [.16, .02, .42], [.6, .04, .55], [.93, .3, .12], [1, .7, .05], [1, 1, .88]],
    rainbow: [[.02, .02, .2], [.05, .2, .85], [0, .72, .75], [.2, .85, .15], [1, .85, 0], [1, .12, .05]],
    white: [[0, 0, 0], [.17, .17, .17], [.36, .36, .36], [.57, .57, .57], [.79, .79, .79], [1, 1, 1]],
    black: [[1, 1, 1], [.79, .79, .79], [.57, .57, .57], [.36, .36, .36], [.17, .17, .17], [0, 0, 0]],
    green: [[0, .02, .01], [.01, .14, .07], [.04, .36, .15], [.16, .64, .25], [.5, .9, .45], [.93, 1, .85]],
    red: [[.01, .01, .02], [.12, .13, .15], [.34, .35, .37], [.66, .66, .66], [1, .45, .1], [1, .08, .04]],
  };
  const TONES = [
    [[0.02, 0.01, 0.0], [0.72, 0.33, 0.06], [1.0, 0.86, 0.55]],      // amber
    [[0.03, 0.0, 0.08], [0.85, 0.1, 0.6], [0.4, 1.0, 1.0]],          // magenta to cyan
    [[0.0, 0.02, 0.05], [0.12, 0.4, 0.6], [0.9, 0.97, 1.0]],         // steel blue
    [[0.0, 0.0, 0.0], [0.45, 0.45, 0.45], [1.0, 1.0, 1.0]]           // silver
  ];

  function link(gl, vs, fs, names) {
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Splat Tide shader: ' + gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(prog, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('Splat Tide: ' + gl.getProgramInfoLog(prog));
    const U = {}; for (const k of names) U[k] = gl.getUniformLocation(prog, k);
    return {prog, U};
  }
  // the programs, made once for each WebGL context
  const PROGS = new WeakMap();
  function programs(gl) {
    if (PROGS.has(gl)) return PROGS.get(gl);
    const scenePass = (vs, fs) => link(gl, full(vs), full(fs), UNIFORMS), full = t => t.trim().replace('//#include wave', SH_WAVE).replace('//#include copy', SH_COPY).replace('//#include leaf', SH_LEAF).replace('//#include flick', SH_FLICK + SH_HALL).replace('//#include lit', SH_LIT).replace('//#include veil', SH_VEIL).replace('//#include move', SH_MOVE).replace('//#include rain', SH_RAIN).replace('//#include own', OWN).replace('//#include line', SH_LINE).replace('SPREAD * vis', t.includes('#define DOTS') ? 'pow(spread, 1.6) * mix(1.0, h.x < 0.12 ? 7.0 : 0.4, smoothstep(0.3, 0.8, 1.0 - spread)) * vis' : 'max(spread * spread, 0.04) * vis').replace('HAZED', '0.36');
    const makePass = (vs, fs, more) => link(gl, full(vs), full(fs), [...UNIFORMS, ...more]);
    const postProgram = (body, names) => link(gl, POST_VS, POST_HEAD + body, names);
    const walled = t => t.replace('#version 300 es', '#version 300 es\n#define WALLS'), splatProg = scenePass(SH_VS, SH_FS), wallProg = scenePass(walled(SH_VS), walled(SH_FS)), pointProg = scenePass(SH_PVS, SH_PFS), followProg = scenePass(SH_PVS.replace('#version 300 es', '#version 300 es\n#define FOLLOW'), SH_PFS), linkProg = scenePass(SH_LVS, SH_LFS), floorProg = scenePass(SH_FVS, SH_FFS), bedProg = scenePass(SH_BVS, SH_BFS);
  /* slow shutter: the light of many frames added up, as on film while the shutter is open. It is added up as light, not as screen colour, and what is white on the screen counts as far
     brighter than white (uHot), so a lamp that only passes still leaves its line. Between two frames things jump; how each spot moved is worked out from its depth and the camera's last
     place (velAt), and the frame is drawn out over that way first, so a line has no steps. swiftProg: the fastest movement in each small square; reachProg: ... and in the squares round it */
  const SH_VEL = SH_WARP + `uniform vec4 uWarpWas;      // (a street that is bent is bent from where you stand: as you go on, it moves past)
uniform highp sampler2D uDepth; uniform mat4 uWas; uniform vec3 uEye, uF, uR, uU; uniform vec4 uNF;      // uNF: near, far, the depths can be trusted, the height over the ground
    vec2 velAt(vec2 uv){
      float z = textureLod(uDepth, uv, 0.0).r, d = 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (z * 2.0 - 1.0) * (uNF.y - uNF.x)); vec3 way = uF + uR * (uv.x * 2.0 - 1.0) + uU * (uv.y * 2.0 - 1.0);
      if (uNF.z < 0.5) { d = min(d, uNF.x * 140.0); if (way.y < -1e-3) d = min(d, uNF.w / -way.y); }      // (full splats leave no depths: a guess then, at most the ground)
      vec3 at = uEye + way * d; if (warped() && d < uWarpTo.y * 1.3) at = bentBy(unbent(at), uWarpWas); vec4 was = uWas * vec4(at, 1.0); if (was.w < uNF.x * 0.5) return vec2(0.0);
      vec2 v = uv - (was.xy / was.w * 0.5 + 0.5); float l = length(v); return l > 0.3 ? v * 0.3 / l : v; }
`, VEL = ['uDepth', 'uWas', 'uEye', 'uF', 'uR', 'uU', 'uNF', 'uWarp', 'uWarpTo', 'uWarpTurn', 'uWarpY', 'uWarpWas'];
  const swiftProg = postProgram(SH_VEL + `uniform vec2 uCell;
    void main(){ vec2 best = vec2(0.0); for (int i = 0; i < 6; i++) for (int j = 0; j < 6; j++) { vec2 v = velAt(vUv + (vec2(float(i), float(j)) / 5.0 - 0.5) * uCell); if (dot(v, v) > dot(best, best)) best = v; } o = vec4(best, 0.0, 1.0); }`, [...VEL, 'uCell']);
  const reachProg = postProgram(`uniform sampler2D uTex; uniform vec2 uCell;
    void main(){ vec2 best = vec2(0.0); for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) { vec2 v = textureLod(uTex, vUv + vec2(float(i), float(j)) * uCell, 0.0).xy; if (dot(v, v) > dot(best, best)) best = v; } o = vec4(best, 0.0, 1.0); }`, ['uTex', 'uCell']);
  const SH_LIGHT = `uniform float uHot;
    vec4 lightOf(vec4 c){ vec3 l = pow(max(c.rgb, 0.0), vec3(2.2)); return vec4(l / (1.0 - uHot * min(max(l.r, max(l.g, l.b)), 1.0)), c.a); }
    vec4 seenOf(vec4 l){ return vec4(pow(l.rgb / (1.0 + uHot * max(l.r, max(l.g, l.b))), vec3(1.0 / 2.2)), l.a); }
`;
  const openProg = postProgram(SH_VEL + SH_LIGHT + `uniform sampler2D uTex, uPrev, uSwift; uniform float uK, uSeed, uGrit; uniform vec2 uRes;      // uK: how much this frame counts; uGrit: rounded by chance, where the sum is kept in few digits
    float grit(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
    void main(){
      vec4 sum = vec4(0.0); vec2 far = textureLod(uSwift, vUv, 0.0).xy; float len = length(far * uRes);
      if (len < 0.7) sum = lightOf(textureLod(uTex, vUv, 0.0));
      else { vec2 own = velAt(vUv); int N = int(clamp(len * 0.4, 3.0, 20.0)); float t0 = fract(grit(gl_FragCoord.xy) + uSeed * 0.61803399), l2 = dot(far, far);
        // something fast from near by may have swept over this spot; when it didn't, what lies here itself was seen
        for (int i = 0; i < N; i++) { float t = (float(i) + t0) / float(N); vec2 q = vUv + far * t; float over = smoothstep(0.5, 0.85, dot(velAt(q), far) / l2); sum += mix(lightOf(textureLod(uTex, vUv + own * t, 0.0)), lightOf(textureLod(uTex, q, 0.0)), over); }
        sum /= float(N); }
      if (uK < 1.0) sum = mix(texelFetch(uPrev, ivec2(gl_FragCoord.xy), 0), sum, uK);
      if (uGrit > 0.0) sum *= 1.0 + (grit(gl_FragCoord.yx + uSeed * 3.137) - 0.5) * uGrit; o = sum; }`, [...VEL, 'uHot', 'uTex', 'uPrev', 'uSwift', 'uK', 'uSeed', 'uGrit', 'uRes']);
  const shutProg = postProgram(SH_LIGHT + `uniform sampler2D uTex, uNow; uniform float uFlash, uGain;
    void main(){ vec4 l = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); if (uFlash > 0.0) l = mix(l, lightOf(texelFetch(uNow, ivec2(gl_FragCoord.xy), 0)), uFlash); l.rgb *= uGain; o = seenOf(l); }`, ['uHot', 'uTex', 'uNow', 'uFlash', 'uGain']);
  // trails: the scene over a fading, slightly expanding copy of the last frame. Depth echo: the far part of the picture is shown as it was a moment ago
  const trailProg = postProgram(`uniform sampler2D uScene, uPrev, uEchoTex, uDepth; uniform float uDecay, uShift, uEcho, uNear, uFar, uEchoA, uEchoB;
    void main(){
      vec4 s = texture(uScene, vUv);
      if (uEcho > 0.0) {
        float z = texture(uDepth, vUv).r * 2.0 - 1.0, lin = 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear));
        s = mix(s, texture(uEchoTex, vUv), uEcho * smoothstep(uEchoA, uEchoB, lin));
      }
      // the old frame is pulled slightly outward, with red and blue offset, so trails streak and fringe like TV feedback
      vec2 c = (vUv - 0.5) * (1.0 - uShift * 2.0) + 0.5, d = (vUv - 0.5) * uShift;
      vec2 m = texture(uPrev, c).ga;
      vec4 p = vec4(texture(uPrev, c + d).r, m.x, texture(uPrev, c - d).b, m.y) * uDecay;
      o = max(s, p); }`, ['uScene', 'uPrev', 'uEchoTex', 'uDepth', 'uDecay', 'uShift', 'uEcho', 'uNear', 'uFar', 'uEchoA', 'uEchoB']);
  // the lagging copy of the scene that the depth echo shows in the distance
  const lagProg = postProgram(`uniform sampler2D uTex, uPrev; uniform float uK;
    void main(){ o = mix(texture(uPrev, vUv), texture(uTex, vUv), uK); }`, ['uTex', 'uPrev', 'uK']);
  const depthProg = postProgram(`uniform sampler2D uDepth; uniform vec2 uAt, uStep;
    void main(){
      float z = 1.0;
      for (int i = -3; i <= 3; i++) for (int j = -3; j <= 3; j++) z = min(z, texture(uDepth, uAt + uStep * vec2(float(i), float(j))).r);
      vec3 e = fract(min(z, 0.999999) * vec3(1.0, 255.0, 65025.0)); e.xy -= e.yz / 255.0;
      o = vec4(e, 1.0); }`, ['uDepth', 'uAt', 'uStep']);
  // datamosh: while the camera moves, blocks of the last picture are carried along with the motion instead of being redrawn, like video
  // that has lost its keyframes. Each block refreshes at random, so it heals when you stop
  const moshProg = postProgram(`uniform sampler2D uTex, uPrev; uniform vec2 uRes, uShiftUv; uniform float uKeep, uZoom, uBlock, uSeed, uPull;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main(){
      vec2 px = vUv * uRes;
      float bs = uBlock * mix(1.0, 2.0, step(0.6, hash(floor(px / (uBlock * 4.0)) + 3.7)));      // blocks come in two sizes, mixed
      vec2 cell = floor(px / bs), mid = (cell + 0.5) * bs / uRes;
      float h = hash(cell + uSeed * 0.37), h2 = hash(cell * 1.7 + 9.1);
      float a = 6.283 * hash(floor(cell / 3.0) + 5.3);
      vec2 go = (uShiftUv + (mid - 0.5) * uZoom) * (0.6 + 0.9 * h2) + uPull * (0.3 + h2) * vec2(cos(a), sin(a) * uRes.x / uRes.y);     // how far this block's content moved since last frame
      go = floor(go * uRes + vec2(hash(cell * 1.3 + uSeed * 0.71), hash(cell * 2.1 + uSeed * 0.53))) / uRes;      // whole pixels, so that a slow drag stays crisp
      vec2 q = vUv - go;
      bool hold = h < uKeep && q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0;
      o = hold ? texture(uPrev, q) : texture(uTex, vUv); }`, ['uTex', 'uPrev', 'uRes', 'uShiftUv', 'uKeep', 'uZoom', 'uBlock', 'uSeed', 'uPull']);
  // pixel sort, approximated: every bright pixel drags a fading run of itself down the column below it, each column with its own run
  // length, which gives the combed, melted look of sorted pixels
  const sortProg = postProgram(`uniform sampler2D uTex; uniform float uAmt, uLo, uCols;
    float hash(float p){ return fract(sin(p * 91.17) * 43758.5453); }
    void main(){
      vec4 col = texture(uTex, vUv);
      float run = uAmt * (0.04 + 0.3 * pow(hash(floor(vUv.x * uCols)), 2.0));
      const int N = 22;
      for (int k = 1; k <= N; k++) {
        float t = float(k) / float(N);
        vec4 c = texture(uTex, vUv + vec2(0.0, t * run));
        col = max(col, c * smoothstep(uLo, uLo + 0.3, max(c.r, max(c.g, c.b))) * (1.0 - t) * (1.0 - t));
      }
      o = col; }`, ['uTex', 'uAmt', 'uLo', 'uCols']);
  // the beams themselves and the air they light: how much of a beam's glow lies along each line of sight, up to the first thing in its way, added up exactly
  const beamProg = postProgram(`uniform sampler2D uDepth; uniform float uHas, uNear, uFar, uUnit, uFog, uPx, uN, uAsm, uSeed; uniform vec3 uEye, uF, uR, uU;
    uniform vec4 uBeamA[24], uBeamB[24], uBeamC[24]; uniform vec2 uBeamD[24];      // (D: how wide, how much haze)
    void main(){
      vec3 dir = uF + uR * (vUv.x * 2.0 - 1.0) + uU * (vUv.y * 2.0 - 1.0); float len = length(dir); dir /= len;
      float far = 500.0 * uUnit;
      if (uHas > 0.5) { float z = texture(uDepth, vUv).r; if (z < 0.99999) far = min(far, 2.0 * uNear * uFar / (uFar + uNear - (z * 2.0 - 1.0) * (uFar - uNear)) * len); }
      vec3 sum = vec3(0.0), glow = vec3(0.0);
      for (int i = 0; i < 24; i++) {
        if (float(i) >= uN) break; float uW = uBeamD[i].x, uAir = uBeamD[i].y, uReach = uBeamC[i].w;
        vec3 v = uEye - uBeamA[i].xyz, ax = uBeamB[i].xyz; float a = dot(dir, ax), d0 = dot(v, dir), e0 = dot(v, ax), den = max(1.0 - a * a, 1e-4), t0 = (a * e0 - d0) / den;
        vec3 q = v + dir * t0 - ax * (e0 + a * t0); float d2 = dot(q, q);
        float ta = 0.0, tb = far;
        if (abs(a) > 1e-4) { float x = -e0 / a, y = (uBeamB[i].w - e0) / a; ta = max(ta, min(x, y)); tb = min(tb, max(x, y)); } else if (e0 < 0.0 || e0 > uBeamB[i].w) continue;
        if (tb <= ta) continue;
        float k = sqrt(den), hw = 0.9 * uUnit, m = sqrt(d2 + hw * hw), fog = exp(-max(t0, 0.0) * uFog);
        float air = (atan(k * (tb - t0) / m) - atan(k * (ta - t0) / m)) / k * hw / m * exp(-sqrt(d2) / (1.3 * uReach));
        float w = max(uW, uPx * max(t0, 0.0)), core = t0 > ta && t0 < tb ? (exp(-d2 / (w * w)) * 2.2 + exp(-d2 / (30.0 * w * w)) * 0.5) * uW / w : 0.0;
        air = 1.0 - exp(-air * 0.17 * uAir * min(uBeamA[i].w, 3.0)); glow = 1.0 - (1.0 - glow) * (1.0 - uBeamC[i].rgb * air * 0.62 * fog);
        sum += ( mix(uBeamC[i].rgb, vec3(1.0), 0.55) * core) * min(uBeamA[i].w, 3.0) * fog;
      }
      float n = fract(sin(dot(gl_FragCoord.xy + uSeed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      o = vec4((sum + glow) * uAsm * (1.0 + n * 0.08), 0.0); }`, ['uDepth', 'uHas', 'uNear', 'uFar', 'uUnit','uBlow','uUnder', 'uFog', 'uPx', 'uN', 'uAsm', 'uSeed', 'uEye', 'uF', 'uR', 'uU', 'uBeamA', 'uBeamB', 'uBeamC', 'uBeamD']);
  // the depth of the whole picture, small, to read back: is something in front of a spot?
  const peekProg = postProgram(`uniform sampler2D uDepth;
    void main(){ vec3 e = fract(min(texture(uDepth, vUv).r, 0.999999) * vec3(1.0, 255.0, 65025.0)); e.xy -= e.yz / 255.0; o = vec4(e, 1.0); }`, ['uDepth']);
  // the bright parts, small, and the blur that spreads them
  const brightProg = postProgram(`uniform sampler2D uTex; uniform vec2 uPx; uniform float uLo;
    void main(){
      vec3 c = 0.25 * (texture(uTex, vUv + uPx * vec2(-1.0, -1.0)).rgb + texture(uTex, vUv + uPx * vec2(1.0, -1.0)).rgb
                     + texture(uTex, vUv + uPx * vec2(-1.0, 1.0)).rgb + texture(uTex, vUv + uPx * vec2(1.0, 1.0)).rgb);
      o = vec4(c * smoothstep(uLo, uLo + 0.45, max(c.r, max(c.g, c.b))), 1.0); }`, ['uTex', 'uPx', 'uLo']);
  const blurProg = postProgram(`uniform sampler2D uTex; uniform vec2 uDir;
    void main(){
      vec4 c = texture(uTex, vUv) * 0.227;
      c += (texture(uTex, vUv + uDir) + texture(uTex, vUv - uDir)) * 0.1946;
      c += (texture(uTex, vUv + uDir * 2.0) + texture(uTex, vUv - uDir * 2.0)) * 0.1216;
      c += (texture(uTex, vUv + uDir * 3.0) + texture(uTex, vUv - uDir * 3.0)) * 0.054;
      c += (texture(uTex, vUv + uDir * 4.0) + texture(uTex, vUv - uDir * 4.0)) * 0.0162;
      o = c; }`, ['uTex', 'uDir']);
  // a splitter filter in front of the lens: ghostProg draws the second picture (or several, set round the first), each bent aside, and the colours
  // of its light bent by different amounts; splitProg lays it over the first
  const ghostProg = postProgram(`uniform sampler2D uTex; uniform float uN, uAng, uOff, uFringe, uTurn, uAsp, uZoom;
    void main(){
      vec4 sum = vec4(0.0);
      for (int k = 0; k < 6; k++) {
        if (float(k) >= uN) break;
        float a = uAng + 6.2831853 * float(k) / uN, tr = uTurn * (mod(float(k), 2.0) < 0.5 ? 1.0 : -1.0);
        vec2 d = vec2(cos(a), sin(a)), q = (vUv - 0.5) * vec2(uAsp, 1.0) * uZoom; q = mat2(cos(tr), sin(tr), -sin(tr), cos(tr)) * q;
        vec4 c = vec4(0.0), w = vec4(0.0);
        for (int i = 0; i < 14; i++) {
          float t = (float(i) + 0.5) / 14.0; vec4 m = vec4(max(vec3(0.0), 1.0 - abs(t - vec3(0.17, 0.5, 0.83)) * vec3(3.0)), 1.0);
          vec2 p = (q - d * (uOff + (t - 0.5) * uFringe)) / vec2(uAsp, 1.0) + 0.5; p = 1.0 - abs(1.0 - mod(p, 2.0));      // (past the edge of the picture it runs back in, as a mirror)
          c += texture(uTex, p) * m; w += m;
        }
        sum += c / w;
      }
      o = sum / pow(uN, 0.65); }`, ['uTex', 'uN', 'uAng', 'uOff', 'uFringe', 'uTurn', 'uAsp', 'uZoom']);
  // the other glasses: the middle stays clear and what lies round it is bent, drawn out or shown again. uKind: 1 pulled out of the middle, 2 streaks along a line, 3 the picture again and
  // again beside itself, 4 facets, 5 a swirl, 6 soft discs of split light, 7 a bubble. Each spot is made of 48 looks at the picture along a way of its own (uBlur: how long that way is, uSpec: how far
  // the colours are spread along it), and lensSoft then takes what lies outside the middle out of focus
  const LENS_MASK = `uniform float uClear, uEdge, uShape, uAng, uAsp; uniform vec2 uMid;
    float lensOut(vec2 q){      // how far outside the clear middle: round, square, a band along the streaks or a band across them
      vec2 d = vec2(cos(uAng), sin(uAng));
      return (uShape < 0.5 ? length(q) : uShape < 1.5 ? max(abs(q.x), abs(q.y)) : uShape < 2.5 ? abs(d.x * q.y - d.y * q.x) : abs(dot(q, d))) - uClear; }
    float lensMask(vec2 q){ return smoothstep(0.0, max(uEdge, 0.002), lensOut(q)); }
    float jitter(){ return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }      // (the looks lie a little differently for each spot, so no steps show)
    vec4 lensTap(sampler2D tex, vec2 p){ p = (p + uMid) / vec2(uAsp, 1.0) + 0.5; return texture(tex, 1.0 - abs(1.0 - mod(p, 2.0))); }
    float lit(vec3 c){ float l = dot(c, vec3(0.3, 0.59, 0.11)); return l * l; }`;
  const lensProg = postProgram(`uniform sampler2D uTex; uniform float uKind, uN, uLen, uBlur, uSpec, uTurn, uAmt, uRib; ${LENS_MASK}
    float rnd(float n){ return fract(sin(n * 91.345 + 4.7) * 47453.5453); }
    float wavy(float x){ float i = floor(x), f = x - i; return mix(rnd(i), rnd(i + 1.0), f * f * (3.0 - 2.0 * f)); }
    vec2 spin(vec2 q, float a){ return vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a)); }
    void main(){
      vec4 plain = texture(uTex, vUv); vec2 q = (vUv - 0.5) * vec2(uAsp, 1.0) - uMid, d = vec2(cos(uAng), sin(uAng));
      float r = length(q), m = lensMask(q), far = max(lensOut(q), 0.0), n = max(uN, 3.0), glint = 0.0; vec4 fw = vec4(0.0); vec2 fs[4];
      if (uKind > 3.5 && uKind < 4.5) {      // cut glass: a flat middle with n straight sides, and two rounds of facets, each showing what lies further in. At a seam the two sides run into each other over uEdge
        float s1 = -9.0, s2 = -9.0, i1 = 0.0, i2 = 0.0, W = max(uEdge, 1.5 / float(textureSize(uTex, 0).y));
        for (int i = 0; i < 12; i++) { if (float(i) >= n) break; float a = uAng + 6.2831853 * float(i) / n, s = dot(q, vec2(cos(a), sin(a)));
          if (s > s1) { s2 = s1; i2 = i1; s1 = s; i1 = float(i); } else if (s > s2) { s2 = s; i2 = float(i); } }
        float seam = (s1 - s2) / (2.0 * sin(3.14159265 / n)), k2 = 0.5 * (1.0 - smoothstep(0.0, W, seam)), R2 = uClear + 0.21, o2 = smoothstep(-W, W, s1 - R2);
        m = smoothstep(-W, W, s1 - uClear); fw = vec4((1.0 - k2) * (1.0 - o2), k2 * (1.0 - o2), (1.0 - k2) * o2, k2 * o2);
        for (int j = 0; j < 4; j++) { float i = (j & 1) == 0 ? i1 : i2, ring = j > 1 ? 1.0 : 0.0, a = uAng + 6.2831853 * i / n + (rnd(i * 2.0 + ring) - 0.5) * 0.3; fs[j] = vec2(cos(a), sin(a)) * uLen * (1.0 + 0.8 * ring) * (0.85 + 0.3 * rnd(i + 9.0 * ring)); }
        float px = 1.0 / float(textureSize(uTex, 0).y), near = min(min(abs(s1 - uClear), abs(s1 - R2)), s1 > uClear ? seam : 9.0); glint = 1.0 - smoothstep(0.4 * px, 2.0 * px, near);
      }
      if (m * uAmt < 0.002 && uKind < 6.5) { o = plain; return; }
      // no glass is even: from line to line it draws the light out more or less, which leaves fine hairs in the streaks
      float cross = uKind > 4.5 && uKind < 5.5 ? r * 90.0 : uKind > 1.5 && uKind < 3.5 ? (d.x * q.y - d.y * q.x) * 110.0 + 300.0 : (atan(q.y, q.x) + 4.0) * 45.0;
      float rib = mix(1.0, 0.25 + 0.9 * wavy(cross) + 0.6 * wavy(cross * 3.7 + 9.0), uRib), B = uBlur * m * rib, fringe = uSpec * 0.022 * m, share = min(uSpec, 1.0);
      float x = clamp(far / 0.75, 0.0, 1.5), jit = jitter(); vec4 sum = vec4(0.0), w = vec4(0.0);
      for (int i = 0; i < 48; i++) {
        float t = (float(i) + jit) / 48.0, u = t - 0.5, kw = 1.0; vec2 p; vec3 at = vec3(t);
        if (uKind < 1.5) { p = q * (1.0 - uLen * m) * (1.0 - t * min(B + fringe, 0.95)); kw = 1.0 - 0.75 * t; }
        else if (uKind < 2.5) { p = q - d * (uLen * m * rib + u * (B + fringe)); kw = 1.0 - 3.0 * u * u; }
        else if (uKind < 3.5) {      // copy after copy to both sides, fainter with each
          float all = 2.0 * max(uN, 1.0) + 1.0, k = floor(t * all) - max(uN, 1.0), in1 = fract(t * all); at = vec3(in1); kw = 1.0 / (1.0 + 0.6 * abs(k));
          p = q - d * (k * uLen + (in1 - 0.5) * (B + fringe) * min(abs(k), 1.5));
        } else if (uKind < 4.5) {
          int j = i & 3; if (fw[j] < 0.004) continue; float in1 = (floor(float(i) / 4.0) + jit) / 12.0 - 0.5; at = vec3(in1 + 0.5); kw = fw[j]; p = q - fs[j] * (1.0 + in1 * (B + fringe) / max(uLen, 0.02));
        } else if (uKind < 5.5) { p = spin(q, uTurn * x * mix(sqrt(x), 1.0, 0.4) + u * (B * (0.3 + x) + fringe / max(r, 0.1))); kw = 1.0 - 3.0 * u * u; }
        else if (uKind < 6.5) {      // a disc of looks, brighter toward its rim, its colours laid across it, and a faint second one beside it
          float a = float(i) * 2.39996 + jit * 6.2831853, g = sqrt(mix(0.12, 1.0, t)), two = (i & 3) == 0 ? 1.0 : 0.0; vec2 e = vec2(cos(a), sin(a)) * g; at = vec3(0.5 + 0.55 * dot(e, d));
          p = q - (e * (0.35 + 0.65 * rib) + d * two * 1.9) * uLen * m; kw = 1.0 - 0.45 * two;
        } else {      // a bubble: straight things bow round the middle and crowd together at the rim, where they also smear
          float rim = r / (0.5 * length(vec2(uAsp, 1.0))); vec2 e = q / max(r, 1e-4); p = q * mix(1.0 - 0.5 * uLen, 1.0 + 0.12 * uLen, rim * rim) + e * u * (B * x + fringe) + vec2(-e.y, e.x) * (fract(t * 7.0) - 0.5) * B * x * 0.35; kw = 1.0 - 2.0 * u * u;
        }
        vec4 c = lensTap(uTex, p); vec3 sp = exp(-(at - vec3(0.2, 0.5, 0.8)) * (at - vec3(0.2, 0.5, 0.8)) * 14.0) * 1.9;
        vec4 g = vec4(mix(vec3(1.0), sp, share), 1.0) * kw * (1.0 + 7.0 * lit(c.rgb));      // (lights leave stronger traces than walls)
        sum += c * g; w += g;
      }
      vec4 c = sum / max(w, 1e-4); c.rgb *= 1.0 + 0.45 * glint * (1.0 - smoothstep(0.006, 0.03, uEdge));
      o = mix(plain, c, (uKind > 2.5 && uKind < 4.5 ? m : uKind > 6.5 ? 1.0 : min(m * 20.0, 1.0)) * uAmt); }`, ['uTex', 'uKind', 'uN', 'uAng', 'uLen', 'uBlur', 'uSpec', 'uTurn', 'uAsp', 'uAmt', 'uRib', 'uClear', 'uEdge', 'uShape', 'uMid']);
  const lensSoft = postProgram(`uniform sampler2D uTex; uniform float uR, uAmt; ${LENS_MASK}
    void main(){
      vec2 q = (vUv - 0.5) * vec2(uAsp, 1.0) - uMid; float x = lensOut(q), R = uR * lensMask(q) * (0.55 + 0.75 * clamp(x / 0.6, 0.0, 1.0)) * uAmt; vec4 plain = texture(uTex, vUv);
      if (R * float(textureSize(uTex, 0).y) < 0.5) { o = plain; return; }
      vec4 sum = plain, w = vec4(1.0); float turn = jitter() * 6.2831853;
      for (int i = 0; i < 44; i++) { float a = float(i) * 2.39996 + turn, g = sqrt((float(i) + 0.5) / 44.0); vec4 c = lensTap(uTex, q + vec2(cos(a), sin(a)) * g * R); float k = (0.6 + 0.6 * g * g) * (1.0 + 9.0 * lit(c.rgb)); sum += c * k; w += k; }
      o = sum / w; }`, ['uTex', 'uR', 'uAmt', 'uAng', 'uAsp', 'uClear', 'uEdge', 'uShape', 'uMid']);
  const splitProg = postProgram(`uniform sampler2D uTex, uGhost; uniform float uAmt, uWhere, uAng, uAsp;
    void main(){
      vec2 q = (vUv - 0.5) * vec2(uAsp, 1.0); float m = 1.0;
      if (uWhere > 1.5) m = smoothstep(0.12, 0.5, length(vUv - 0.5));
      else if (uWhere > 0.5) m = smoothstep(-0.12, 0.2, dot(q, vec2(cos(uAng), sin(uAng))));
      m *= uAmt; vec4 a = texture(uTex, vUv), b = texture(uGhost, vUv);
      vec4 c = a * (1.0 - 0.45 * m) + b * 1.05 * m; o = vec4(max(c.rgb, 0.0), clamp(c.a, 0.0, 1.0)); }`, ['uTex', 'uGhost', 'uAmt', 'uWhere', 'uAng', 'uAsp']);
  /* Haze: where a scene brings its own air (store.air: how much light arrives in each bit of it, and how thick it is), every line of sight is followed through it as
     far as the first thing it meets, gathering what the air lights up. The street goes on for ever, so the air is looked up in one repeat of it. The answer: that
     light, and how much of what lies behind still comes through */
  /* Fog (store.air.mist). The room before the camera is cut into slices, nearer ones thinner. First how thick the fog is in every bit of each slice, and what colour
     it has there (the scene's own cells, broken up into banks and wisps that drift); then, for every slice, all the fog between it and the eye added up. That is
     looked up by everything drawn (SH_VEIL), and the last slice is what lies behind it all */
  const fogProg = postProgram(SH_WARP + `precision highp sampler3D; uniform sampler3D uAir; uniform vec3 uEye, uFwd, uRight, uUp, uAlong, uLo, uSize; uniform vec4 uHow, uLook;      // uHow: how thick, how patchy, its clock, how far it reaches; uLook: how thick it is near by, how much of its colour is its own (not turned teal and pale)
    uniform float uS; const float SEED = 31.0;
    float h3(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
    float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0);
      return mix(mix(mix(h3(i), h3(i + e.yxx), f.x), mix(h3(i + e.xyx), h3(i + e.yyx), f.x), f.y), mix(mix(h3(i + e.xxy), h3(i + e.yxy), f.x), mix(h3(i + e.xyy), h3(i + e.yyy), f.x), f.y), f.z); }
    void main(){
      vec2 q = vUv * 2.0 - 1.0; vec3 d = normalize(uFwd + uRight * q.x + uUp * q.y), p = uEye + d * uHow.w * uS * uS; if (warped()) p = unbent(p); vec3 l = p - uAlong * floor(p.z / uAlong.z); float t = uHow.z;
      vec4 a = texture(uAir, (l - uLo) / uSize);
            vec3 b = p * vec3(0.05, 0.075, 0.05) + vec3(t * 0.035, -t * 0.012, t * 0.02); vec3 w = vec3(vn(b + 3.1), vn(b + 17.7), vn(b + 41.3)) - 0.5;
      vec3 e = b + w * 1.5; float n = vn(e) * 0.44 + vn(e * 2.1 + 5.0 + t * 0.02) * 0.27 + vn(e * 4.4 + 11.0 - t * 0.05) * 0.18 + vn(e * 9.1 + 2.0) * 0.11;
      float bank = smoothstep(0.46, 0.68, n), dull = smoothstep(0.28, 0.68, vn(p * vec3(0.034, 0.04, 0.034) + SEED + t * 0.008 + w * 0.8) * 0.65 + 0.35 * vn(p * 0.09 + w * 2.0)); dull = max(dull, smoothstep(0.7, 0.92, a.g));
      o = vec4(a.rgb * mix(vec3(1.0), mix(mix(vec3(0.36, 0.52, 0.56), vec3(0.8), uLook.y), vec3(1.16, 1.13, 1.1), dull) * (0.9 + 0.2 * bank), uHow.y) + vec3(0.1, 0.04, 0.04) * bank * dull * uHow.y, a.a * uHow.x * mix(uLook.x, 1.0, smoothstep(34.0, 90.0, uHow.w * uS * uS)) * mix(1.0, 0.25 + 8.0 * bank * bank, uHow.y));
      // the brightest of it: in upright shafts between the towers, and rolled off to a pale, soft white instead of a flat blue
      float m = max(o.r, max(o.g, o.b)), hot = smoothstep(0.55, 0.95, m), shaft = vn(vec3(p.x * 0.42 + w.x, p.y * 0.022 + 7.0, p.z * 0.42)); m *= 1.0 - 0.3 * hot * uHow.y * (1.0 - shaft) * smoothstep(0.0, 26.0, p.y); o.rgb *= m / max(max(o.r, max(o.g, o.b)), 1e-4);
      float to = m < 0.7 ? m : 0.7 + 0.28 * (1.0 - exp((0.7 - m) / 0.24)); o.rgb = mix(o.rgb * to / max(m, 1e-4), vec3(0.8, 0.94, 0.98) * to, 0.75 * (1.0 - uLook.y) * smoothstep(0.62, 1.05, m)); }`, ['uAir', 'uEye', 'uFwd', 'uRight', 'uUp', 'uAlong', 'uLo', 'uSize', 'uHow', 'uLook', 'uS', 'uWarp', 'uWarpTo', 'uWarpY', 'uWarpTurn']);
  const fogSum = postProgram(`precision highp sampler3D; uniform sampler3D uAir; uniform float uK, uN, uReachM;
    void main(){ ivec2 q = ivec2(gl_FragCoord.xy); vec3 sum = vec3(0.0); float T = 1.0, was = 0.0;
      for (int i = 0; i <= int(uK); i++) { float s = (float(i) + 0.5) / uN, at = s * s * uReachM; vec4 v = texelFetch(uAir, ivec3(q, i), 0); float pass = exp(-v.a * (at - was)); sum += T * (1.0 - pass) * v.rgb; T *= pass; was = at; }
      o = vec4(sum, T); }`, ['uAir', 'uK', 'uN', 'uReachM']);
  const fogBack = postProgram(`precision highp sampler3D; uniform sampler3D uAir; uniform float uClock;
    void main(){ vec4 v = textureLod(uAir, vec3(vUv, 1.0), 0.0); float n = fract(sin(dot(gl_FragCoord.xy + uClock, vec2(12.9898, 78.233))) * 43758.5453); o = vec4(v.rgb / max(1.0 - v.a, 0.05) + (n - 0.5) / 160.0, 1.0); }`, ['uAir', 'uClock']);
  const airProg = postProgram(SH_WARP + `precision highp sampler3D; uniform sampler2D uDepth, uSky; uniform sampler3D uAir; uniform mat4 uCell[4]; uniform vec4 uOut; uniform vec3 uEye, uFwd, uRight, uUp, uAlong, uLo, uSize; uniform vec4 uHow, uSun; uniform vec2 uNF; uniform float uClock, uFloorY, uSolid, uReachM, uDay, uOpen; uniform vec4 uTint;
    const int N = 30;
    float cloud(vec3 p){ float t = uClock; p += 0.7 * sin(p.zxy * 0.8 + vec3(0.11, -0.2, 0.07) * t); return 0.5 + 0.5 * (0.6 * sin(p.x * 1.3 + t * 0.09) * sin(p.y * 1.7 - t * 0.3) * sin(p.z * 1.1 + 1.0) + 0.4 * sin(p.x * 2.9 + p.y * 1.3) * sin(p.y * 3.7 - t * 0.55 + p.z) * sin(p.z * 3.1 - t * 0.12)) * 1.6; }
    void main(){
      vec2 q = vUv * 2.0 - 1.0; vec3 d = uFwd + uRight * q.x + uUp * q.y; float far = uReachM, len = length(d);
      float lay = 1.0; if (uSolid > 0.5) { float z = texelFetch(uDepth, min(ivec2(gl_FragCoord.xy) * 2, textureSize(uDepth, 0) - 1), 0).r; if (uOpen > 0.5 && z > 0.999999) lay = 0.0;
        far = min(far, 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (z * 2.0 - 1.0) * (uNF.y - uNF.x)) * len); }
      else if (uOpen > 0.5) lay = 0.0;
      // (an open sky was painted with its own haze: only the desert going on far away, which is painted on it as well, lies behind this one too)
      d /= len; if (lay < 0.5) { lay = textureLod(uSky, vec2(atan(d.x, -d.z) / 6.2831853 + 0.5, 0.5 - asin(clamp(d.y, -1.0, 1.0)) / 3.1415927), 0.0).a * 0.55; if (lay < 0.004) { o = vec4(0.0, 0.0, 0.0, 1.0); return; } } vec3 r = fract(vec3(gl_FragCoord.xyx) * 0.1031 + fract(uClock * 7.13)); r += dot(r, r.yzx + 33.33); float jit = fract((r.x + r.y) * r.z), T = 1.0; vec3 sum = vec3(0.0);
      for (int i = 0; i < N; i++) {
        float a = (float(i) + jit) / float(N), t = far * a * sqrt(a), dt = far * 1.5 * sqrt(a) / float(N); vec3 p = uEye + d * t; if (warped()) { p = unbent(p); if (abs(p.z - uWarp.w) > uWarpTo.y) continue; if (uSolid < 0.5 && p.y < -0.2) break; } if (p.y < uFloorY) continue;
        vec4 s;
        if (warped()) { s = vec4(uOut.rgb, 0.45 * bentEnds(p.z)); vec3 c = (p - uAlong * floor(p.z / uAlong.z) - uLo) / uSize; if (!any(lessThan(c, vec3(0.0))) && !any(greaterThan(c, vec3(1.0)))) s = texture(uAir, c); if (p.y < -0.2) s.a = 0.0; }
        else if (uOut.w > 0.5) {      // (a scene that bends: each of its copies may have something to say about this place, a wall before a street, a street before the open)
          s = vec4(uOut.rgb, 0.45); for (int k = 0; k < 4; k++) { vec3 c = (uCell[k] * vec4(p, 1.0)).xyz; if (any(lessThan(c, vec3(0.0))) || any(greaterThan(c, vec3(1.0)))) continue; vec4 q = texture(uAir, c); if (q.a < 0.3) { s = q; break; } if (q.a > s.a) s = q; }
        } else { vec3 l = p - uAlong * floor(p.z / uAlong.z), c = (l - uLo) / uSize; if (c.y > 1.0) { if (d.y > 0.0) break; continue; } s = texture(uAir, c); } if (s.a < 0.3) { if (uSolid < 0.5) break; continue; } s.rgb = uTint.rgb * (uTint.w > 0.5 ? vec3(max(s.r, max(s.g, s.b))) : s.rgb);
        float thick = s.a * uHow.x * mix(1.0, 2.0 * smoothstep(0.1, 0.95, cloud(p)), uHow.y) * dt;
        float pass = exp(-thick * uHow.w); sum += uDay > 0.5 ? T * (1.0 - pass) * s.rgb : T * thick * uHow.z * s.rgb; T *= pass;
      }
      if (uDay > 0.5) { o = vec4(sum + (fract(jit * 91.7) - 0.5) / 255.0, T); return; }      // (by day the air is a veil of its own colour, not light on black)
      if (uSun.w > 0.5) { float s = max(dot(d, uSun.xyz), 0.0); sum *= uSun.w - 0.88 + 0.35 * s * s + 1.0 * pow(s, 12.0) + 2.4 * pow(s, 90.0); }      // (mist lit by the sun shines most round it)
      o = vec4(pow(1.0 - exp(-sum), vec3(0.68)) + (fract(jit * 91.7) - 0.5) / 255.0, pow(T, 1.0 / 2.2)); o = mix(vec4(0.0, 0.0, 0.0, 1.0), o, lay); }`, ['uDepth', 'uSky', 'uAir', 'uEye', 'uFwd', 'uRight', 'uUp', 'uAlong', 'uLo', 'uSize', 'uHow', 'uSun', 'uNF', 'uClock', 'uFloorY', 'uSolid', 'uReachM', 'uDay', 'uOpen', 'uTint', 'uCell', 'uOut', 'uWarp', 'uWarpTo', 'uWarpY', 'uWarpTurn']);
  /* The sun of a scene that has one (store.sun: the direction to it): a burning white middle, short rays and a wide glare, as much of it as peeps out between what
     stands before it, which is read off the picture's depths */
  const seeProg = postProgram(`uniform highp sampler2D uDepth; uniform vec3 uAt; uniform vec2 uHow, uNF;
    void main(){ ivec2 m = textureSize(uDepth, 0); float see = 0.0; for (int i = 0; i < 64; i++) { float r = sqrt((float(i) + 0.5) / 64.0), a = float(i) * 2.39996; ivec2 q = ivec2((uAt.xy + vec2(cos(a) / uHow.x, sin(a)) * r * uAt.z) * vec2(m));
      if (any(lessThan(q, ivec2(0))) || any(greaterThanEqual(q, m))) { see += 0.35; continue; } float z = texelFetch(uDepth, q, 0).r; if (2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (z * 2.0 - 1.0) * (uNF.y - uNF.x)) > 0.1 * uNF.y) see += 1.0; } o = vec4(see / 64.0 * uHow.y); }`, ['uDepth', 'uAt', 'uHow', 'uNF']);
  const sunProg = postProgram(`uniform sampler2D uTex; uniform vec3 uAt; uniform vec2 uHow;
    void main(){ vec2 q = (vUv - uAt.xy) * vec2(uHow.x, 1.0) / uAt.z; float r = length(q), a = atan(q.y, q.x), see = sqrt(texelFetch(uTex, ivec2(0), 0).r) * uHow.y;
      float ray = pow(0.5 + 0.5 * cos(a * 9.0 + 0.4), 14.0) + 0.6 * pow(0.5 + 0.5 * cos(a * 7.0 + 1.9), 18.0) + 0.35 * pow(0.5 + 0.5 * cos(a * 16.0), 8.0);
      float core = exp(-r * r * 1.1) * 2.2, star = ray * exp(-r * 0.62) * 0.8, halo = 0.5 * exp(-r * 0.34) + 0.16 * exp(-r * 0.09);
      vec3 c = see * (core * vec3(1.0, 0.99, 0.94) + star * vec3(1.0, 0.95, 0.74) + halo * vec3(1.0, 0.9, 0.52)); o = vec4(1.0 - exp(-c * 1.5), 0.0); }`, ['uTex', 'uAt', 'uHow']);
  // the haze, worked out for one pixel in four, laid over all of them. Where the depths are known each pixel takes it only from neighbours about as far away as itself,
  // or a hill would wear the haze of what lies behind it along its edge, and a grain of sand in the air a ring
  const veilProg = postProgram(`uniform sampler2D uTex; uniform highp sampler2D uDepth; uniform vec2 uNF;
    float away(ivec2 at){ float z = texelFetch(uDepth, at, 0).r; return log(2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (z * 2.0 - 1.0) * (uNF.y - uNF.x))); }
    void main(){ ivec2 at = ivec2(gl_FragCoord.xy), m = textureSize(uDepth, 0) - 1, n = m / 2, mid = min(at / 2, n); float z = away(at), all = 0.0; vec4 sum = vec4(0.0); vec2 off = gl_FragCoord.xy * 0.5 - 0.5;
      for (int k = 0; k < 9; k++) { ivec2 i = clamp(mid + ivec2(k % 3, k / 3) - 1, ivec2(0), n); vec2 e = vec2(i) - off; float by = (away(min(i * 2, m)) - z) * 12.0, w = exp(-dot(e, e) * 0.9) / (0.0004 + by * by * by * by); sum += w * texelFetch(uTex, i, 0); all += w; }
      o = sum / all; }`, ['uTex', 'uDepth', 'uNF']);
  // (these four are only made when a scene has such lights, or such a road)
  const neonProgs = () => out.neon = out.neon || (() => {
  /* light that shines out into the haze (store.glows: signs, tubes, lamps, each a line from a to b with a side it faces). For every one of them, along each line of sight and
     no farther than what stands there, how much of its light the air in between sends on to the eye. The looks lie closest together where the line of sight passes nearest */
  const glowProg = link(gl, `#version 300 es
precision highp float;
layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; layout(location=2) in vec4 aC; layout(location=3) in vec4 aN;
uniform mat4 uView, uProj; uniform vec3 uEye;
flat out vec4 vA, vB, vC, vN;
void main(){
  vA = aA; vB = aB; vC = aC; vN = aN; vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0; vec3 c = 0.5 * (aA.xyz + aB.xyz), w = c - uEye; float R = aB.w, d = length(w);
  if (d < R * 1.03) { gl_Position = vec4(q, 0.0, 1.0); return; }
  vec3 f = w / d, r = normalize(cross(f, abs(f.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), u = cross(r, f); gl_Position = uProj * (uView * vec4(c + (r * q.x + u * q.y) * R * d / sqrt(d * d - R * R), 1.0)); gl_Position.z = 0.0;
}`, `#version 300 es
precision highp float; precision highp sampler3D;
uniform sampler2D uDepth; uniform sampler3D uVeil; uniform vec3 uEye, uF, uR, uU; uniform vec2 uRes, uNF; uniform vec4 uHow;      // uHow: how far the fog reaches, how patchy, its clock, how fast the fog swallows the light on its way out
flat in vec4 vA, vB, vC, vN; out vec4 o;
float h3(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0);
  return mix(mix(mix(h3(i), h3(i + e.yxx), f.x), mix(h3(i + e.xyx), h3(i + e.yyx), f.x), f.y), mix(mix(h3(i + e.xxy), h3(i + e.yxy), f.x), mix(h3(i + e.xyy), h3(i + e.yyy), f.x), f.y), f.z); }
void main(){
  vec2 uv = gl_FragCoord.xy / uRes, q = uv * 2.0 - 1.0; vec3 d = uF + uR * q.x + uU * q.y; float len = length(d), z = textureLod(uDepth, uv, 0.0).r, far = 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (z * 2.0 - 1.0) * (uNF.y - uNF.x)) * len; d /= len;
  vec3 c = 0.5 * (vA.xyz + vB.xyz) - uEye, a = vA.xyz - uEye, e = vB.xyz - vA.xyz; float R = vB.w, b = dot(c, d), h = R * R - dot(c, c) + b * b; if (h <= 0.0) discard; h = sqrt(h);
  float t0 = max(0.0, b - h), t1 = min(far, b + h); if (t1 <= t0) discard;
  // where the line of sight comes nearest to the light
  float l = length(e), ed = dot(e, d), k = max(l * l - ed * ed, 1e-3), s = clamp((dot(a, d) * ed - dot(a, e)) / k, 0.0, 1.0); vec3 n = a + e * s, ax = e / max(l, 1e-3); float at = dot(n, d), r2 = vA.w * vA.w, D = sqrt(max(dot(n, n) - at * at, 0.0) + r2), a0 = atan((t0 - at) / D), a1 = atan((t1 - at) / D), sum = 0.0;
  const int N = 5;
  for (int i = 0; i < N; i++) {
    float t = at + D * tan(mix(a0, a1, (float(i) + 0.5) / float(N))); vec3 p = d * t, w = p - a; float along = dot(w, ax), g2 = max(dot(w, w) - along * along, 0.0) + r2, g = sqrt(g2), E = l < 0.3 ? 1.0 / (dot(p - c, p - c) + r2) : (atan((l - along) / g) + atan(along / g)) / (g * l);
    vec3 v = p - c; float m = length(v), face = vN.w < 0.5 ? 1.0 : dot(p - n, vN.xyz) / max(length(p - n), 1e-3); face = vN.w < 0.5 ? 1.0 : vN.w < 1.5 ? smoothstep(-0.25, 0.7, face) * (0.35 + 0.65 * max(face, 0.0)) : 2.2 * pow(max(face, 0.0), 3.0) + 0.05;
    float win = max(0.0, 1.0 - m * m / (R * R)), mist = 1.0; vec3 wp = p + uEye; if (uHow.y > 0.0) mist = mix(1.0, 0.25 + 1.5 * smoothstep(0.2, 0.8, vn(wp * vec3(0.14, 0.2, 0.14) + vec3(0.13, -0.05, 0.08) * uHow.z)), uHow.y);
    sum += E * face * win * win * mist * exp(-uHow.w * length(p - n)) * t / (t + 7.0) * textureLod(uVeil, vec3(uv, sqrt(min(t / uHow.x, 1.0))), 0.0).a * (D * D + (t - at) * (t - at)) / D;
  }
  o = vec4(vC.rgb * sum * (a1 - a0) / float(N), 1.0);
}`, ['uView', 'uProj', 'uEye', 'uDepth', 'uVeil', 'uF', 'uR', 'uU', 'uRes', 'uNF', 'uHow']);
  const glowOut = postProgram(`uniform sampler2D uTex; uniform highp sampler2D uDepth; uniform vec2 uNF; uniform float uGain;
    float away(vec2 uv){ float z = textureLod(uDepth, uv, 0.0).r; return log(2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (z * 2.0 - 1.0) * (uNF.y - uNF.x))); }
    void main(){ vec2 size = vec2(textureSize(uTex, 0)), at = vUv * size - 0.5, i = floor(at), f = at - i; float z = away(vUv), all = 0.0; vec3 sum = vec3(0.0);
      for (int k = 0; k < 4; k++) { vec2 e = vec2(float(k & 1), float(k >> 1)), uv = clamp((i + e + 0.5) / size, 0.5 / size, 1.0 - 0.5 / size), b = mix(1.0 - f, f, e); float by = (away(uv) - z) * 6.0, w = (b.x * b.y + 1e-3) / (0.02 + by * by); sum += w * textureLod(uTex, uv, 0.0).rgb; all += w; }
      sum *= uGain / all; float m = max(sum.r, max(sum.g, sum.b)); sum = mix(sum, vec3(m), 0.2 * smoothstep(0.8, 4.0, m));      // (very bright light turns pale)
      o = vec4(0.62 * (1.0 - exp(-sum / 0.62)), 0.0); }`, ['uTex', 'uDepth', 'uNF', 'uGain']);
  /* a wet road (store.road: its middle line, sideways and up, a metre apart). Every spot of the picture that lies on it looks along its own mirrored line of sight through the finished
     picture and its depths, for what that line meets. Where water stands the mirror is clear; between the puddles the grain of the asphalt spreads the looks, up and down far more than sideways */
  const hotProg = postProgram(`uniform sampler2D uTex; void main(){ vec3 c = texture(uTex, vUv).rgb; float m = max(c.r, max(c.g, c.b)); o = vec4(c * (0.5 + 0.5 * m) / (1.035 - 0.965 * m), 1.0); }`, ['uTex']);
  const roadProg = postProgram(SH_RAIN_HEAD + SH_RAIN + SH_WARP + `
    uniform sampler2D uTex, uHot; uniform highp sampler2D uDepth, uRoad; uniform mat4 uView, uProj; uniform vec3 uEye, uF, uR, uU; uniform vec2 uNF; uniform vec4 uWetA, uWetB, uSize; uniform vec3 uLevel;      // wet, puddles, streaks, reflection; rain, how wide its rings, darker, polished (no asphalt); how long the road is, half its width, how far the fog lets you see; uLevel: a second floor so far under the first (0: none), where the upper one ends to the right
   
    float lin(float z){ return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (z * 2.0 - 1.0) * (uNF.y - uNF.x)); }
    // noise that comes round with the road: q.y runs along it, in cells of which 'many' make one round
    float rn(vec2 q, float many){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); float a = mod(i.y, many), b = mod(i.y + 1.0, many); return mix(mix(h2(vec2(i.x, a)), h2(vec2(i.x + 1.0, a)), f.x), mix(h2(vec2(i.x, b)), h2(vec2(i.x + 1.0, b)), f.x), f.y); }
    void line(float y, out vec3 P, out vec3 S, out vec3 N){ float f = mod(y, uSize.x), i = floor(f); int a = int(i), b = (a + 1) % int(uSize.x); f -= i; P = mix(texelFetch(uRoad, ivec2(a, 0), 0).xyz, texelFetch(uRoad, ivec2(b, 0), 0).xyz, f); S = normalize(mix(texelFetch(uRoad, ivec2(a, 1), 0).xyz, texelFetch(uRoad, ivec2(b, 1), 0).xyz, f)); N = normalize(mix(texelFetch(uRoad, ivec2(a, 2), 0).xyz, texelFetch(uRoad, ivec2(b, 2), 0).xyz, f)); P.z = -y; }
    vec3 see(vec3 p){ vec4 c = uProj * (uView * vec4(p, 1.0)); return vec3(c.xy / c.w * 0.5 + 0.5, c.w); }
    void main(){
      vec4 was = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); o = was; float z = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r; if (z > 0.99999) return;
      vec2 q = vUv * 2.0 - 1.0; vec3 d = uF + uR * q.x + uU * q.y, seen = uEye + d * lin(z), p = warped() ? unbent(seen) : seen; float dist = length(seen - uEye), y = -p.z; d = normalize(d); vec3 P, S, N; line(y, P, S, N); float u = dot(p - P, S);      // (a road that is bent as it is drawn: found as it lies, mirrored as it is seen)
      y += u * S.z; line(y, P, S, N); u = dot(p - P, S); float v = dot(p - P, N);
      if (uLevel.x > 0.0) { if (texelFetch(uRoad, ivec2(int(mod(y, uSize.x)), 0), 0).w < 0.5 || u > uLevel.y) v += uLevel.x; if (abs(v) > 0.025 + 0.0006 * dist) return; }      // (walls stand on these floors: nothing of them may count as floor)
      if (abs(u) > uSize.y - 0.3 || abs(v) > 0.09 + 0.0012 * dist) return;
      if (warped()) { mat3 M = bentAt(p); S = normalize(M * S); N = normalize(M * N); p = seen; if (dot(N, d) > 0.0) return; }
      float cosN = max(dot(-d, N), 0.002), edge = smoothstep(uSize.y - 0.3, uSize.y - 0.7, abs(u)); vec3 T = normalize(cross(S, N));      // (T: along the road)
      // where water stands: long shallow hollows, most of all in the wheel tracks and along the edges
      float hollow = rn(vec2(u * 0.22 + 3.0, y * 0.0625), uSize.x * 0.0625) * 0.5 + rn(vec2(u * 0.7 + 9.0, y * 0.25), uSize.x * 0.25) * 0.3 + rn(vec2(u * 2.1, y), uSize.x) * 0.14 + rn(vec2(u * 7.0, y * 4.0), uSize.x * 4.0) * 0.06, track = 0.5 - 0.5 * cos(3.14159 * u);
      hollow += 0.07 * track + 0.1 * smoothstep(uSize.y - 2.4, uSize.y - 0.8, abs(u)); float cut = mix(0.93, 0.3, uWetA.y), pool = smoothstep(cut - 0.05, cut + 0.07, hollow) * step(0.001, uWetA.y), damp = smoothstep(cut - 0.4, cut, hollow); if (uWetB.w > 0.5) { pool = mix(0.94, 1.0, pool); damp = 1.0; }
      float close = 1.0 / (1.0 + dist / 9.0); vec2 g = vec2(u, mod(y, uSize.x)), fine = (vec2(h2(floor(g * 45.0)), h2(floor(g * 45.0) + 57.0)) - 0.5) * smoothstep(16.0, 3.0, dist);
      vec2 slope = fine * 0.1 * (1.0 - pool) * (1.0 - uWetB.w) * uWetA.z + (vec2(rn(vec2(u * 1.7, y * 2.0), uSize.x * 2.0), rn(vec2(u * 1.7 + 40.0, y * 2.0), uSize.x * 2.0)) - 0.5) * mix(0.016, 0.004, pool); float splash = 0.0;
      if (uWetB.x > 0.0) { vec3 k = rain(g * 1.4 / uWetB.y, 0.12 + 0.88 * uWetB.x) * mix(0.3, 1.0, pool) * pow(close, 0.5); slope += k.xy * 0.28; splash = k.z; }
      float rough = uWetA.z * mix(mix(0.42, 0.26, damp), 0.012, pool) * (1.0 - uWetB.w) + uWetA.z * 0.008 * uWetB.w + 0.0015, jit = h2(gl_FragCoord.xy + 0.5); vec3 sum = vec3(0.0); float all = 0.0; vec2 res = vec2(textureSize(uHot, 0)); int K = uWetB.w > 0.5 ? 5 : 9, M = uWetB.w > 0.5 ? 38 : 14;      // (a polished floor: fewer looks, each followed more closely)
      for (int i = 0; i < K; i++) {
        float a0 = (float(i) + jit) / float(K) * 2.0 - 1.0, a = a0 * (0.35 + 0.65 * a0 * a0) - 0.3 * (1.0 - pool), w = exp(-1.6 * a0 * a0), side = fract(float(i) * 0.618 + jit) - 0.5; vec3 n = normalize(N + T * (slope.y + a * rough) + S * (slope.x + side * rough * 0.5)), r = reflect(d, n); float up = dot(r, N); if (up < 0.012) r = normalize(r + N * (0.012 - up));
        // along it, in steps that grow, until it has gone behind something; then back and forth to where
        float t = 0.0, last = 0.0, grow = exp2(9.2 / float(M)), step = 0.9 * (0.7 + 0.6 * (uWetB.w > 0.5 ? fract(jit + float(i) * 0.618) : jit)); vec3 s = vec3(0.0); bool hit = false, front = true; int j = 0;
        for (j = 0; j < M; j++) { last = t; t += step; step *= grow * 0.985; s = see(p + r * t); if (s.z < 0.2 || s.y > 1.0 || s.x < 0.0 || s.x > 1.0) break; float at = lin(textureLod(uDepth, s.xy, 0.0).r); 
          if (uWetB.w > 0.5) { bool behind = at < s.z - 0.02; if (behind && front) { float lo = last, hi = t, gap = 0.0; for (int k = 0; k < 7; k++) { float m = 0.5 * (lo + hi); vec3 e = see(p + r * m); gap = e.z - lin(textureLod(uDepth, e.xy, 0.0).r); if (gap > 0.02) hi = m; else lo = m; } vec3 e = see(p + r * hi); if (e.z - lin(textureLod(uDepth, e.xy, 0.0).r) < 0.15 + 0.03 * e.z) { t = hi; s = e; hit = true; break; } } front = !behind; continue; }      // (into a surface, or only behind something that stands before it: then on)
          if (at < s.z - 0.02 && at > s.z - (t - last) * 1.3 - 0.6) { hit = true; break; } }
        if (hit && uWetB.w > 0.5) ; else if (hit) { float lo = last, hi = t; for (int j = 0; j < 4; j++) { float m = 0.5 * (lo + hi); vec3 e = see(p + r * m); if (lin(textureLod(uDepth, e.xy, 0.0).r) < e.z - 0.02) hi = m; else lo = m; } t = hi; s = see(p + r * t); }
        else if (s.z > 0.2 && uWetB.w < 0.5) { t = max(t, 400.0); s = see(p + r * 1500.0); }
        float lost = !hit && j == M && uWetB.w > 0.5 ? 1.0 : 0.0; w *= 1.0 - 0.95 * lost;      // (it went by behind something: what it met can't be seen)
        float wide = rough * 1.3 / float(K) * uProj[1][1] * res.y * t / (t + dist), lod = max(log2(max(1.0, wide * 3.4)), 1.3 * (1.0 - pool)) + 4.0 * lost; vec2 to = clamp(s.xy, 0.003, 0.997); w *= smoothstep(-0.25, 0.02, s.x) * smoothstep(1.25, 0.98, s.x) + 0.02;
        float f = 0.03 + 0.97 * pow(1.0 - clamp(dot(r, n), 0.0, 1.0), 3.6); f = mix(f, 1.0, uSize.w); sum += textureLod(uHot, to, lod).rgb * f * w * (1.0 - 0.7 * lost); all += w; }
      sum *= uWetA.w * mix(mix(1.05, 1.35, damp), 1.25, pool) * (1.0 - 0.6 * uWetB.w) * edge * uWetA.x / all;
      // the asphalt itself: chips of stone, darker where it is wet and nearly black under water
      float chips = 1.0 + (h2(floor(g * 60.0)) - 0.5) * 0.9 * smoothstep(12.0, 2.0, dist) * (1.0 - pool) + (rn(vec2(u * 9.0, y * 8.0), uSize.x * 8.0) - 0.5) * 0.35 * smoothstep(50.0, 8.0, dist);
      vec3 base = was.rgb * chips * mix(1.0, mix(1.0, mix(0.62, 0.3, pool), uWetB.z), uWetA.x * edge); base += textureLod(uHot, vUv, 6.0).rgb * splash * 0.35 * uWetA.x;
      float m = max(sum.r, max(sum.g, sum.b)); sum = mix(sum, vec3(m), 0.3 * (1.0 - 0.8 * uWetB.w) * smoothstep(0.8, 4.0, m)); o = vec4(base + (1.0 - min(base, 1.0)) * (1.0 - exp(-sum)), was.a);
    }`, ['uTex', 'uHot', 'uDepth', 'uRoad', 'uView', 'uProj', 'uEye', 'uF', 'uR', 'uU', 'uNF', 'uWetA', 'uWetB', 'uSize', 'uLevel', 'uTime', 'uWarp', 'uWarpTo', 'uWarpTurn', 'uWarpY']);
  /* traffic (store.traffic): each car a glowing bar. uPass 0: the bar itself, 1: the light round it, 2: the light it throws on the road. aA, aB: its two ends (w: how much of it there
     is), aT: the way it drives, aN: up from the road */
  const SH_AIR = `uniform highp sampler3D uVeil; uniform vec3 uVeilK; uniform vec3 uAway;      // uVeilK: in use, how far it reaches, how brightly all of it burns; uAway: the distance haze, how much, from where, how long
    float through(vec3 p, vec4 clip, out vec3 fog){ float d = length(p - uEye), k = 1.0 - uAway.x * 0.8 * smoothstep(uAway.y, uAway.y + uAway.z, d); fog = vec3(0.0); if (uVeilK.x < 0.5) return k;
      vec4 v = textureLod(uVeil, vec3(clip.xy / clip.w * 0.5 + 0.5, sqrt(min(d / uVeilK.y, 1.0))), 0.0); fog = v.rgb; return k * pow(v.a, 0.36) * (1.0 - 0.35 * max(v.r, max(v.g, v.b))); }`;
  const CAR_FS = `#version 300 es
precision highp float; precision highp sampler3D;
uniform vec3 uEye, uCol; uniform float uPass, uGlow, uPx, uDrawn; in vec3 vP; in vec2 vQ; flat in vec3 vA, vB, vFog; flat in vec2 vK; out vec4 o;
// for a slow shutter a car is brightest at its two ends, so that it leaves two lines with a paler band between them
vec3 drawn(float x){ float e = smoothstep(0.7, 0.88, abs(x)); return min(mix(uCol, vec3(1.0), 0.22 * e) * mix(0.5, 1.08, e), 1.0) * pow(vK.x, 0.3) * min(1.0, 0.45 + 0.55 * uGlow); }
void main(){
  float on = vK.x * vK.y; if (uPass > 2.5) { o = vec4(drawn(vQ.x) * vK.y, 0.0); return; } if (uPass > 1.5) { float x = max(abs(vQ.x) - 0.8, 0.0), y = vQ.y + 0.4; y *= y > 0.0 ? 1.8 : 0.75; float h = 0.55 / (0.55 + x * x + y * y), win = max(0.0, 1.0 - abs(vQ.x) / 5.0) * max(0.0, 1.0 - pow((vQ.y + 3.0) / 7.0, 2.0)); o = vec4(uCol * 0.42 * uGlow * h * h * win * on, 0.0); return; }
  // how near this line of sight comes to the bar
  vec3 d = normalize(vP - uEye), a = vA - uEye, e = vB - vA; float l2 = dot(e, e), ed = dot(e, d), s = clamp((dot(a, d) * ed - dot(a, e)) / max(l2 - ed * ed, 1e-4), 0.0, 1.0); vec3 n = a + e * s; float t = max(dot(n, d), 0.01), D = length(n - d * t), px = uPx * t;
  vec3 pale = mix(uCol, vec3(1.0), 0.4);
  if (uPass < 0.5) { float r = max(0.05, px * 0.75), k = smoothstep(r + px * 0.5, r - px * 0.5, D); if (k * vK.y < 0.5) discard; if (uDrawn > 0.0) { o = vec4(drawn(s * 2.0 - 1.0) + vFog * 0.35, 1.0); return; } o = vec4(mix(uCol * 0.86, pale * 0.95, smoothstep(r * 0.8, 0.0, D) * 0.55) * vK.x * min(1.0, 0.45 + 0.55 * uGlow) + vFog * 0.35, 1.0); return; }
  float win = max(0.0, 1.0 - D * D / 11.5), R = max(0.05, px * 0.6), h = R / (R + D * 0.9); o = vec4((uCol * (0.75 * h + 0.16 * exp(-D * 1.5)) + uCol * 0.3 * exp(-D * D / (R * R * 5.0))) * win * win * on * uGlow * (uDrawn > 0.0 ? 0.25 : 1.0), 0.0);
}`;
  const carProg = link(gl, `#version 300 es
precision highp float; precision highp sampler3D;
layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; layout(location=2) in vec4 aT; layout(location=3) in vec4 aN;
uniform mat4 uView, uProj; uniform vec3 uEye; uniform float uPass, uDrawn;      // uDrawn: seconds a bar is drawn out behind the car (pass 3, for a slow shutter)
${SH_AIR}
out vec3 vP; flat out vec3 vA, vB, vFog; flat out vec2 vK; out vec2 vQ;
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0; vec3 c = 0.5 * (aA.xyz + aB.xyz), w = c - uEye; float d = length(w); vA = aA.xyz; vB = aB.xyz; vQ = q; vK = vec2(0.0, aA.w);
  if (uPass > 2.5) { vP = (q.x < 0.0 ? aA.xyz : aB.xyz) - aT.xyz * (0.5 - 0.5 * q.y) * aT.w * uDrawn; }
  else if (uPass > 1.5) { vec3 S = normalize(aB.xyz - aA.xyz); vQ = vec2(q.x * 5.0, q.y * 7.0 - 3.0); vP = c - aN.xyz * 0.78 + S * vQ.x + aT.xyz * vQ.y; vP = mix(vP, uEye, 0.012); }
  else { vec3 f = w / d, r = normalize(cross(f, abs(f.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), u = cross(r, f); float R = uPass > 0.5 ? 3.6 : 0.95; vP = c + (r * q.x + u * q.y) * R - f * (uPass > 0.5 ? min(1.5, d * 0.4) : 0.0); }
  vec4 mid = uProj * (uView * vec4(c, 1.0)); vK.x = mid.w > 0.1 ? through(c, mid, vFog) : 0.0; gl_Position = uProj * (uView * vec4(vP, 1.0));
}`, CAR_FS, ['uView', 'uProj', 'uEye', 'uPass', 'uDrawn', 'uVeil', 'uVeilK', 'uAway', 'uCol', 'uGlow', 'uPx']);
  /* the same traffic for a whole city (store.traffic.lanes and .streams: thousands of cars on straight lanes, dusk.js), which may curve as it is drawn. Everything here is in metres; uMetre:
     how long one is in the scene. aC: lane, how far along, its number, which repeat; aD: how much of it there is, how far off, the number of its newest point, how far it is past it */
  const SH_LANE = `#version 300 es
precision highp float; precision highp sampler3D;
layout(location=0) in vec4 aC; layout(location=1) in vec4 aD;
uniform mat4 uView, uProj; uniform vec3 uEye, uCol, uCol2; uniform highp sampler2D uLanes; uniform float uMetre, uPx;
${SH_WARP}${SH_AIR}
vec4 L0, L1, L2;      // the lane (dusk.js, traffic)
vec3 bent(vec3 p){ return warped() ? bentTo(p * uMetre) / uMetre : p; }
void lane(){ int i = int(aC.x); L0 = texelFetch(uLanes, ivec2(0, i), 0); L1 = texelFetch(uLanes, ivec2(1, i), 0); L2 = texelFetch(uLanes, ivec2(2, i), 0); }
vec3 flatAt(float s, float u, float v){ return L0.xyz + L1.xyz * s + vec3(-L1.z, 0.0, L1.x) * u + vec3(0.0, v, aC.w); }
vec3 laneAt(float s, float u, float v){ return bent(flatAt(s, u, v)); }
vec4 seenAt(vec3 p){ return uProj * (uView * vec4(p * uMetre, 1.0)); }
// what drives away shows its tail lights, what comes toward you its head lights
vec3 colourOf(vec3 at, vec3 way){ return mix(uCol2, uCol, smoothstep(-0.12, 0.12, dot(normalize(at - uEye), way))); }
`, LANES = ['uView', 'uProj', 'uEye', 'uCol', 'uCol2', 'uLanes', 'uMetre', 'uPx', 'uVeil', 'uVeilK', 'uAway', 'uWarp', 'uWarpTo', 'uWarpTurn', 'uWarpY'];
  const streamProg = link(gl, SH_LANE + `uniform float uPass, uDrawn; out vec3 vP; flat out vec3 vA, vB, vFog, vTone; flat out vec2 vK; out vec2 vQ;
void main(){
  lane(); vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0; float s = aC.y, hw = L2.y; vec3 c = laneAt(s, 0.0, 0.82), w = c - uEye; float d = length(w); vA = laneAt(s, -hw, 0.82); vB = laneAt(s, hw, 0.82); vQ = q; vK = vec2(0.0, aD.x);
  vTone = colourOf(c, normalize(laneAt(s + 1.0, 0.0, 0.82) - c));
  if (uPass > 2.5) vP = laneAt(s - (0.55 - 0.55 * q.y) * L2.x * uDrawn, q.x * max(hw, uPx * d * 1.1), 0.82);      // (never so thin that its line breaks up)
  else if (uPass > 1.5) { vQ = vec2(q.x * 5.0, q.y * 7.0 - 3.0); vP = mix(laneAt(s + vQ.y, vQ.x, 0.04), uEye, 0.012); if (L2.w > 0.5) vK.y = 0.0; }
  else { vec3 f = w / d, r = normalize(cross(f, abs(f.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), u = cross(r, f); float R = uPass > 0.5 ? hw + 2.8 : hw + 0.15 + uPx * d * 1.5; vP = c + (r * q.x + u * q.y) * R - f * (uPass > 0.5 ? min(1.5, d * 0.4) : 0.0); }
  vec4 mid = seenAt(c); vK.x = mid.w > 0.1 * uMetre ? pow(through(c, mid, vFog), 1.6) : 0.0; if (uPass < 0.5 && uPx * d > 0.45) vK.y = 0.0;      // (far off the light round it is all there is to see)
  gl_Position = vK.y > 0.0 ? seenAt(vP) : vec4(0.0, 0.0, 2.0, 1.0);
}`, CAR_FS.replace('uniform vec3 uEye, uCol;', 'uniform vec3 uEye; flat in vec3 vTone;').replace(/uCol\b/g, 'vTone'), [...LANES, 'uPass', 'uGlow', 'uDrawn']);
  // the light a car draws out behind it: a band along its lane, brightest at its two edges, fading. It faces you, and is never thinner than a pixel
  const wakeProg = link(gl, SH_LANE + `uniform vec2 uTrail; out vec4 vX; out vec3 vCol;      // uTrail: how long, how brightly
void main(){
  lane(); float k = float(gl_VertexID >> 1) / 12.0, sd = float(gl_VertexID & 1) * 2.0 - 1.0, m = uTrail.x * k * k * (0.4 + 0.6 * k), hw = L2.y; if (L1.w < 0.5) m = min(m, aC.y); vec3 p = laneAt(aC.y - m, 0.0, 0.82), way = normalize(laneAt(aC.y - m + 1.0, 0.0, 0.82) - p), v = p - uEye; float d = length(v);
  float W = hw + max(0.5, uPx * d * 1.5); vec4 mid = seenAt(p); vec3 fog; float on = mid.w > 0.1 * uMetre ? pow(through(p, mid, fog), 1.6) : 0.0, q = m / uTrail.x; vX = vec4(sd * W, hw, max(0.16, uPx * d * 0.8), 0.0);
  vCol = mix(colourOf(p, way), vec3(1.0), 0.3 * exp(-m / 6.0)) * pow(1.0 - min(q, 1.0), 1.5) * uTrail.y * on * aD.x * min(1.0, 0.35 + 0.65 * hw / (uPx * d)) * smoothstep(1.0, 12.0, d); gl_Position = seenAt(p + normalize(cross(way, v)) * sd * W);
}`, `#version 300 es
precision highp float; in vec4 vX; in vec3 vCol; out vec4 o;
void main(){ float x = abs(vX.x), e = (x - vX.y * 0.8) / vX.z; o = vec4(vCol * (0.85 * exp(-e * e) + 0.3 * smoothstep(vX.y + vX.z, vX.y * 0.5, x)), 0.0); }`, [...LANES, 'uTrail']);
  // ... and near by its points, as on the highway: each belongs to a spot of the lane, so it stays behind
  const sparkProg = link(gl, SH_LANE + `uniform vec4 uTrail, uDot; out vec3 vCol; flat out float vSoft;      // uTrail: metres between two points, how long, swirl, clock; uDot: size, how brightly, pixels for a metre at 1 m, smallest dot
uvec3 pcg(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
void main(){
  lane(); uint id = uint(int(aD.z) - gl_VertexID + 1048576), num = uint(aC.z * 65535.0); vec3 h = vec3(pcg(uvec3(id, num, 3u)) >> 8u) / 16777216.0, g = vec3(pcg(uvec3(id, num, 11u)) >> 8u) / 16777216.0;
  float m = (float(gl_VertexID) + aD.w + h.z - 0.5) * uTrail.x, q = m / uTrail.y, s = aC.y - m; vCol = vec3(0.0); vSoft = 0.0; gl_PointSize = 1.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (q >= 1.0 || m < 0.05 || (L1.w < 0.5 && s < 0.0)) return;
  float e = h.x * 2.0 - 1.0, sd = sign(e), sw = uTrail.z, far = 1.0 - exp(-m / 9.0), a = h.y * 6.2832 + sd * m * (0.16 + 0.2 * g.x), r = (0.1 + 0.85 * sqrt(g.y)) * far * sw * (0.6 + 0.5 * q), x = s * 0.21 + aC.z * 6.5, c = uTrail.w;
  float u = mix(e, sd * (0.75 + 0.6 * q), far * min(sw, 1.0)) * L2.y + (cos(a) * r + sw * far * q * 0.9 * (sin(x + c * 0.7 + h.y * 1.5) + 0.6 * sin(x * 2.7 - c * 1.1 + g.x * 2.0))) * L2.z, v = ((g.z - 0.5) * 0.09 + sin(a) * r * 0.75 + q * q * 0.9 * sw) * L2.z; v = L2.w > 0.5 ? 0.82 + v : max(0.04, 0.82 + v);
  vec3 p = laneAt(s, u, v), way = normalize(laneAt(s + 1.0, u, v) - p); vec4 clip = seenAt(p); if (clip.w < 0.4 * uMetre) return; vec3 fog; float on = through(p, clip, fog), w = clip.w / uMetre, size = 0.036 * L2.z * uDot.x * (0.55 + 0.9 * h.z) * uDot.z / w, least = uDot.w, hot = exp(-m / 5.0), star = g.z > 0.93 ? 1.0 : 0.0;
  gl_Position = clip; gl_PointSize = clamp(size, least, 26.0); vSoft = smoothstep(2.0, 5.0, size); vCol = mix(colourOf(p, way), vec3(1.0), (0.22 * hot + 0.25 * star) * min(1.0, size / least)) * mix(0.55 + 0.6 * g.x, 2.2, star) * pow(1.0 - q, 1.6) * smoothstep(0.4, 2.0, w) * on * aD.x * uDot.y * min(1.0, pow(size / least, 1.45)) * (1.0 + 0.8 * hot);
}`, `#version 300 es
precision highp float; in vec3 vCol; flat in float vSoft; out vec4 o;
void main(){ vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard; o = vec4(vCol * mix(1.0, (1.0 - r) * (0.45 + 1.2 * exp(-r * 5.0)), vSoft), 0.0); }`, [...LANES, 'uTrail', 'uDot']);
  /* the points a car leaves behind. Each lies where the car passed it and belongs to that spot of the road (its number goes by the distance driven), so it stays behind as the car drives on:
     whirled up in two rolls behind the car's ends, blown about, rising a little, fading. aI: road, how far along the car is, how far aside, its number; aJ: which repeat, how much of it
     there is, the number of the newest point, how far the car is past it; aL: how long the road is, how long one repeat of the scene (0: it doesn't go round) */
  const dusty = (ring, more = []) => link(gl, `#version 300 es
${ring}precision highp float; precision highp sampler3D;
layout(location=1) in vec4 aB; layout(location=4) in vec4 aI; layout(location=5) in vec4 aJ; layout(location=6) in vec4 aL;
uniform mat4 uView, uProj; uniform vec3 uEye, uCol; uniform highp sampler2D uWays; uniform vec4 uTrail, uDot, uRing; uniform int uEvery;      // uEvery: of a car far off only one point in so many; uTrail: metres between two points, how long the trail is, swirl, clock; uDot: size, how brightly, pixels for a metre at 1 m, smallest dot
${SH_AIR}
out vec3 vCol; flat out float vSoft;
uvec3 pcg(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 way(float s, float k){ int y = int(aI.x) * 3 + int(k), i = int(s); return mix(texelFetch(uWays, ivec2(i, y), 0).xyz, texelFetch(uWays, ivec2(i + 1, y), 0).xyz, fract(s)); }
void main(){
  int nth = uEvery < 2 ? gl_VertexID : gl_VertexID * uEvery + int(aJ.z) % uEvery; uint id = uint(int(aJ.z) - nth + 1048576), num = uint(aI.w * 65535.0); vec3 h = vec3(pcg(uvec3(id, num, 3u)) >> 8u) / 16777216.0, g = vec3(pcg(uvec3(id, num, 11u)) >> 8u) / 16777216.0;
  float m = (float(nth) + aJ.w + h.z - 0.5) * uTrail.x, q = m / uTrail.y, s = aI.y - m, z = aJ.x; vCol = vec3(0.0); vSoft = 0.0; gl_PointSize = 1.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (q >= 1.0 || m < 0.05) return; if (aL.y > 0.0) { float r = floor(s / aL.x); s -= r * aL.x; z -= r * aL.y; } else if (s < 0.0) return;
  float e = h.x * 2.0 - 1.0, sd = sign(e), sw = uTrail.z, far = 1.0 - exp(-m / 9.0), a = (h.y * 6.2832) + sd * m * (0.16 + 0.2 * g.x), r = (0.1 + 0.85 * sqrt(g.y)) * far * sw * (0.6 + 0.5 * q);
  // from the bar into the roll behind its end
  float u = mix(e * 0.82, sd * (0.62 + 0.5 * q), far * min(sw, 1.0)) + cos(a) * r, v = 0.82 + (g.z - 0.5) * 0.09 - 0.28 * far * min(sw, 1.0) * (1.0 - q) + sin(a) * r * 0.75 + q * q * 0.9 * sw;
  float x = s * 0.21 + aI.w * 6.5, c = uTrail.w; u += sw * far * q * 0.9 * (sin(x + c * 0.7 + h.y * 1.5) + 0.6 * sin(x * 2.7 - c * 1.1 + g.x * 2.0)); v += sw * far * q * 0.45 * (sin(x * 1.6 + c * 0.9 + h.z * 1.8) + 0.5 * sin(x * 3.9 - c * 1.3)); v = 0.04 + abs(v - 0.04);
#ifdef RING
  // off a ring (uRing: how large, how high its middle, the floor under it): from all round it, wound up the farther behind it lies
  { float b = h.x * 6.2832 + sw * far * (0.5 * q * (g.x * 2.0 - 1.0) + 0.35 * q * sin(x * 1.3 + c * 0.6) + 0.12 * sin(x * 3.1 - c)), away = uRing.x + (g.z - 0.5) * 0.1 + cos(a) * r * 0.75 + sw * far * q * 0.45 * sin(x * 2.0 + c * 0.8 + h.x * 12.0); u = cos(b) * away; v = uRing.y + sin(b) * away; v = uRing.z + 0.05 + abs(v - uRing.z - 0.05); }
#endif
  vec3 p = way(s, 0.0) + normalize(way(s, 1.0)) * (aI.z + u) + normalize(way(s, 2.0)) * v; p.z += z; vec4 clip = uProj * (uView * vec4(p, 1.0)); if (clip.w < 0.4) return; vec3 fog; float on = through(p, clip, fog);
  float spark = g.z > 0.93 ? 2.2 : 0.55 + 0.6 * g.x, size = 0.036 * uDot.x * (0.55 + 0.9 * h.z) * uDot.z / clip.w, least = uDot.w, lone = id % 4u == 0u ? 1.0 : 0.0, thin = uEvery > 1 ? 1.0 : smoothstep(70.0, 115.0, aB.w), fade = (1.0 + thin * (lone * 2.2 - 1.0)) * pow(1.0 - q, 1.6) * smoothstep(0.4, 2.0, clip.w) * smoothstep(0.0, 25.0, aL.y > 0.0 ? 25.0 : s);
  gl_Position = clip; gl_PointSize = clamp(size, least, 26.0); vSoft = smoothstep(2.0, 5.0, size); float hot = exp(-m / 5.0);
  vCol = mix(uCol * (g.z > 0.93 ? 1.0 : 0.9), vec3(1.0), (0.22 * hot + (g.z > 0.93 ? 0.25 : 0.0)) * min(1.0, size / least)) * spark * fade * on * aJ.y * uDot.y * min(1.0, pow(size / least, 1.45)) * (1.0 + 0.8 * hot);
}`, `#version 300 es
precision highp float; in vec3 vCol; flat in float vSoft; out vec4 o;
void main(){ vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard; o = vec4(vCol * mix(1.0, (1.0 - r) * (0.45 + 1.2 * exp(-r * 5.0)), vSoft), 0.0); }`, ['uView', 'uProj', 'uEye', 'uCol', 'uWays', 'uTrail', 'uDot', 'uEvery', 'uVeil', 'uVeilK', 'uAway', ...more]), dustProg = dusty('');
  // a line of light between two places. aA: from where, which floor line it is (0: an edge, always there); aB: to where, a number of the tower's own
  const lineProg = link(gl, `#version 300 es
precision highp float; precision highp sampler3D;
layout(location=0) in vec4 aA; layout(location=1) in vec4 aB;
uniform mat4 uView, uProj; uniform vec3 uEye, uOff, uCol, uLens; uniform vec4 uHow, uFar; uniform vec3 uShape; uniform vec2 uRes;      // uHow: how bright, how many pixels wide, the share of the floor lines, colours of their own; uShape: how much wider near by, its glow, how much the haze hides it; uFar: how much it fades with distance, from where, over how far; uLens: the lens's blur, its focus, the widest
${OWN}${SH_AIR}
uniform highp usampler2D uPlot; uniform highp sampler2D uClimbs; uniform vec4 uPlotA, uClimb; uniform vec2 uPlotB; uniform vec3 uScanC; out vec4 vR; out float vAhead;      // (the scan that climbs each building: rise.js; uClimb: its strength, how dark the rest is, how wide it is, the lens in pixels; aA.w -1: the scan's own ring round a building)
out vec4 vC; out vec3 vFog; noperspective_ out vec4 vD;
void main(){
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vR = vec4(0.0); vAhead = 0.0; vC = vec4(0.0); vFog = vec3(0.0); vD = vec4(0.0, 1.0, 1.0, 0.0); if (aA.w > 0.0 && aA.w > uHow.z) return;
  vec3 a = aA.xyz + uOff, b = aB.xyz + uOff; vec4 p = uProj * (uView * vec4(a, 1.0)), q = uProj * (uView * vec4(b, 1.0)); const float N = 0.5; if (p.w < N && q.w < N) return;
  if (p.w < N) { float t = (N - p.w) / (q.w - p.w); p = mix(p, q, t); a = mix(a, b, t); } else if (q.w < N) { float t = (N - q.w) / (p.w - q.w); q = mix(q, p, t); b = mix(b, a, t); }
  float e = float(gl_VertexID >> 1), sd = float(gl_VertexID & 1) * 2.0 - 1.0; vec2 d = (q.xy / q.w - p.xy / p.w) * uRes; float l = length(d); d = l > 0.01 ? d / l : vec2(1.0, 0.0); vec4 g = e < 0.5 ? p : q; vec3 at = e < 0.5 ? a : b;
  float half_ = 0.5 * uHow.y * (aA.w > 0.0 ? 0.7 : 1.0) * (1.0 + 60.0 / (g.w + 25.0) * uShape.x); bool ring = aA.w < 0.0; if (ring) half_ = min(max(half_, 0.25 * uClimb.z * uClimb.w / max(g.w, N)), 40.0); float coc = 0.5 * min(uLens.x * abs(1.0 / max(g.w, 0.5) - 1.0 / uLens.y), uLens.z), halo = uShape.y * (6.0 + 5.0 * half_), pad = max(half_ + coc, halo) + 1.0; vD = vec4(sd * pad, half_, coc, halo); g.xy += vec2(-d.y, d.x) * sd * pad * 2.0 / uRes * g.w; g.z -= 0.0006 * g.w * 0.02 + 2e-5 * g.w; gl_Position = g;
  if (ring) vR.z = -1.0; else if (uClimb.x > 0.0) { vec2 q = floor((0.5 * (aA.xz + aB.xz) - uPlotA.xy) * uPlotA.z); q.y -= uPlotB.y * floor(q.y / uPlotB.y); if (q.x >= 0.0 && q.x < uPlotB.x) { int k = int(texelFetch(uPlot, ivec2(q), 0).r); if (k > 0) { vec4 go = texelFetch(uClimbs, ivec2(k, 1), 0); vec4 is = texelFetch(uClimbs, ivec2(k, 0), 0); vAhead = min((go.z - go.y) / go.x, 1e5); vR = vec4(at.y - uOff.y - is.x - go.y / go.x, coc * g.w / uClimb.w, is.w, is.z); } } }
  float on = mix(1.0, through(at, g, vFog), uShape.z) * (1.0 - uFar.x * smoothstep(uFar.y, uFar.y + uFar.z, length(at - uEye))); vC = vec4(ring ? uScanC * uClimb.x * 0.8 : mix(uCol, ownColour(aB.w), uHow.w) * uHow.x * (aA.w > 0.0 ? 0.45 : 1.0), on);
}`.replace('noperspective_ ', ''), `#version 300 es
precision highp float; in vec4 vC; in vec3 vFog; in vec4 vD; in vec4 vR; in float vAhead; uniform vec4 uClimb; uniform vec3 uScanC; out vec4 o;
${SH_LINE}
void main(){ float x = abs(vD.x), e = 0.5 + vD.z, k = (1.0 - smoothstep(vD.y - e, vD.y + e, x)) * min(1.0, vD.y * 2.0 / (1.0 + 2.0 * vD.z)); if (vD.z < 0.01) k = clamp(vD.y + 0.5 - x, 0.0, 1.0) * min(1.0, vD.y * 2.0);
  if (vD.w > 0.0) { float g = max(0.0, 1.0 - x / vD.w); k += (1.0 - k) * 0.4 * g * g * g; } k *= vC.a; if (k < 0.004) discard; vec3 c = vC.rgb; if (uClimb.x > 0.0 && vR.z > -0.5) { float s = vR.z > 0.5 ? climbing(vR, vAhead) : 0.0; c = c * mix(1.0, 0.12 + s, uClimb.y) + uScanC * s * uClimb.x * 1.2; } c = 1.0 - exp(-c * 1.6); o = vec4(c * k, k); }`, ['uView', 'uProj', 'uEye', 'uOff', 'uCol', 'uHow', 'uShape', 'uFar', 'uLens', 'uRes', 'uVeil', 'uVeilK', 'uAway', 'uPlot', 'uClimbs', 'uPlotA', 'uPlotB', 'uClimb', 'uScanC', 'uScanW']);
  /* a train that is a ring of light (store.traffic.ring), upright across its track. aA: its middle, how much of it there is; aB: sideways, how far off; aT: the way it goes, how fast; aN: up.
     ringProg draws the glass itself (uPass 3: drawn out behind it, for a slow shutter), ringGlow the light round it and what falls on the walls near it, both found from the picture's depths */
  let rings = null; const ringProgs = () => rings || (rings = {dust: dusty('#define RING\n', ['uRing']),
  body: link(gl, `#version 300 es
precision highp float; precision highp sampler3D;
layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; layout(location=2) in vec4 aT; layout(location=3) in vec4 aN;
uniform mat4 uView, uProj; uniform vec3 uEye; uniform vec4 uRing; uniform float uPass, uDrawn, uPx;
${SH_AIR}
out vec2 vQ; out vec3 vFog; flat out vec2 vK;
void main(){
  float a = float(gl_VertexID >> 1) / 128.0 * 6.2831853, sd = float(gl_VertexID & 1) * 2.0 - 1.0; vec3 e = aB.xyz * cos(a) + aN.xyz * sin(a), t = aN.xyz * cos(a) - aB.xyz * sin(a), p = aA.xyz + e * uRing.x, look = p - uEye; float far = length(look);
  if (uPass > 2.5) p -= aT.xyz * (0.5 - 0.5 * sd) * aT.w * uDrawn; else { vec3 w = cross(t, look / far); w = length(w) > 0.02 ? normalize(w) : e; p += w * sd * max(0.075, uPx * far * 0.8); }
  gl_Position = uProj * (uView * vec4(p, 1.0)); vQ = vec2(a, sd); vK = vec2(through(aA.xyz, uProj * (uView * vec4(aA.xyz + aT.xyz * 0.01, 1.0)), vFog), aA.w); if (aB.w < 3.0) { vK.x = 1.0; vFog = vec3(0.0); }
}`, `#version 300 es
precision highp float; in vec2 vQ; in vec3 vFog; flat in vec2 vK; uniform vec3 uCol; uniform float uPass, uGlow, uDrawn; out vec4 o;
void main(){ float burn = min(1.0, 0.45 + 0.55 * uGlow);
  if (uPass > 2.5 || uDrawn > 0.0) { float b = vQ.x * 4.0, k = 0.0; for (int i = 0; i < 2; i++) { float c = floor(b) + float(i), h = fract(sin(mod(c, 25.0) * 12.9898) * 43758.5453); k += h * h * h * (1.0 - abs(b - c)); } k = 0.48 + 0.66 * k; o = vec4(min(mix(uCol, vec3(1.0), 0.25 * k * k) * k, 1.0) * pow(vK.x, 0.3) * burn * vK.y + (uPass > 2.5 ? vec3(0.0) : vFog * 0.35), uPass > 2.5 ? 0.0 : 1.0); return; }
  if (vK.y < 0.3) discard; o = vec4(mix(uCol * 0.86, mix(uCol, vec3(1.0), 0.4) * 0.95, smoothstep(0.8, 0.0, abs(vQ.y)) * 0.6) * vK.x * burn + vFog * 0.35, 1.0); }`, ['uView', 'uProj', 'uEye', 'uRing', 'uPass', 'uDrawn', 'uPx', 'uVeil', 'uVeilK', 'uAway', 'uCol', 'uGlow']),
  glow: link(gl, `#version 300 es
precision highp float; precision highp sampler3D;
layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; layout(location=2) in vec4 aT; layout(location=3) in vec4 aN;
uniform mat4 uView, uProj; uniform vec3 uEye; uniform vec4 uRing;
${SH_AIR}
flat out vec3 vC, vS, vN, vT; flat out vec2 vK;
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0; vec3 w = aA.xyz - uEye, fog; float d = length(w), B = uRing.x + 6.0; vC = aA.xyz; vS = aB.xyz; vN = aN.xyz; vT = aT.xyz; vec4 mid = uProj * (uView * vec4(aA.xyz, 1.0)); vK = vec2(mid.w > 0.1 ? through(aA.xyz, mid, fog) : 1.0, aA.w);
  if (d < B * 1.05) { gl_Position = vec4(q, 0.0, 1.0); return; }
  vec3 f = w / d, r = normalize(cross(f, abs(f.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), u = cross(r, f); gl_Position = uProj * (uView * vec4(aA.xyz + (r * q.x + u * q.y) * B * d / sqrt(d * d - B * B), 1.0)); gl_Position.z = 0.0;
}`, `#version 300 es
precision highp float; uniform highp sampler2D uDepth; uniform vec3 uEye, uF, uR, uU, uCol; uniform vec2 uNF, uRes; uniform vec4 uRing; uniform float uGlow, uPx, uDrawn; flat in vec3 vC, vS, vN, vT; flat in vec2 vK; out vec4 o;
float off(vec3 p){ return length(vec2(length(p.xy) - uRing.x, p.z)); }
void main(){
  vec2 uv = gl_FragCoord.xy / uRes, q = uv * 2.0 - 1.0; float z = textureLod(uDepth, uv, 0.0).r; vec3 d = uF + uR * q.x + uU * q.y; float len = length(d), far = 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (z * 2.0 - 1.0) * (uNF.y - uNF.x)) * len; d /= len;
  vec3 w = uEye - vC, a = vec3(dot(w, vS), dot(w, vN), dot(w, vT)), e = vec3(dot(d, vS), dot(d, vN), dot(d, vT)), sum = vec3(0.0);
  // on a wall, a column, the floor
  float D = off(a + e * far); if (z < 0.99999) { float win = max(0.0, 1.0 - D * D / 36.0); sum += uCol * 0.2 * win * win / (0.45 + D * D * 0.8) * smoothstep(0.06, 0.5, D); }
  // how near this line of sight comes to the ring, before it meets something
  float b = dot(a, e), B = uRing.x + 1.8, h = B * B - dot(a, a) + b * b; if (h > 0.0) { h = sqrt(h); float t = max(0.0, -b - h), end = min(far, h - b), best = 1e3, at = t; for (int i = 0; i < 26 && t < end; i++) { float m = off(a + e * t); if (m < best) { best = m; at = t; } t += max(m * 0.85, 0.03); }
    if (best < 1.8) { float px = uPx * at, R = max(0.075, px * 0.6), k = R / (R + best * 0.9), win = max(0.0, 1.0 - best * best / 3.24); sum += (uCol * (0.75 * k + 0.16 * exp(-best * 1.5)) + uCol * 0.3 * exp(-best * best / (R * R * 5.0))) * win * win * (uDrawn > 0.0 ? 0.3 : 1.0) * smoothstep(0.0, 0.6, at); } }
  o = vec4(sum * uGlow * vK.x * vK.y, 0.0);
}`, ['uView', 'uProj', 'uEye', 'uRing', 'uVeil', 'uVeilK', 'uAway', 'uDepth', 'uF', 'uR', 'uU', 'uCol', 'uNF', 'uRes', 'uGlow', 'uPx', 'uDrawn'])});
  return {glowProg, glowOut, hotProg, roadProg, carProg, dustProg, lineProg, ringProgs, streamProg, wakeProg, sparkProg};
  })();
  /* depth of field for a scene whose ground is one solid surface under its points (store.bed): each of its points can't be softened alone, the surface would stay sharp between
     them. So all of it is drawn sharp and softened as a picture: every pixel gathers from round it whatever is out of focus enough to reach it, but nothing that lies behind a sharp one */
  const softProg = postProgram(`uniform sampler2D uTex; uniform highp sampler2D uDepth; uniform vec2 uNF; uniform vec3 uLens; uniform float uEven; const int N = 72;      // uEven: a pixel out of focus counts no more than any other it is mixed from
   
    vec2 at(vec2 uv){ float z = textureLod(uDepth, uv, 0.0).r, d = 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (z * 2.0 - 1.0) * (uNF.y - uNF.x)); return vec2(d, min(uLens.x * abs(1.0 / d - 1.0 / uLens.y), uLens.z)); }
    void main(){ vec2 px = 1.0 / vec2(textureSize(uTex, 0)), me = at(vUv); vec4 mid = textureLod(uTex, vUv, 0.0); float all = mix(1.0, min(1.0, uLens.z * uLens.z / float(N) / max(me.y * me.y, 0.7)), uEven), turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); vec3 sum = mid.rgb * all;
      for (int i = 0; i < N; i++) { float r = sqrt((float(i) + 0.5) / float(N)) * uLens.z, a = float(i) * 2.3999632 + turn; vec2 uv = vUv + vec2(cos(a), sin(a)) * r * px; if (uv != clamp(uv, 0.0, 1.0)) continue;
        vec2 q = at(uv); float c = q.x > me.x * 1.02 ? min(q.y, me.y) : q.y, w = smoothstep(r - 1.0, r + 1.0, c) * uLens.z * uLens.z / float(N) / max(c * c, 0.7); sum += textureLod(uTex, uv, 0.0).rgb * w; all += w; }
      o = vec4(sum / all, mid.a); }`, ['uTex', 'uDepth', 'uNF', 'uLens', 'uEven']);
  const layProg = postProgram(`uniform sampler2D uTex; uniform vec2 uPart; void main(){ vec2 e = 1.0 / vec2(textureSize(uTex, 0)), p = e, q = vUv * uPart, m = uPart - 0.5 * e; o = 0.25 * (texture(uTex, min(q + p, m)) + texture(uTex, q - p) + texture(uTex, min(q + vec2(p.x, -p.y), m)) + texture(uTex, min(q + vec2(-p.x, p.y), m))); }`, ['uTex', 'uPart']);
  const finalProg = postProgram(`uniform sampler2D uTex, uGlowTex, uStreakTex, uWideTex; uniform float uWide; uniform vec2 uRes;
    uniform float uAmt, uHal, uStreak, uChroma, uBend, uGrain, uGrade, uSeed, uDot; uniform vec3 uToneA, uToneB, uToneC;
    // a thermal camera: the picture's heat, shown in the colours such a camera gives it
    uniform sampler2D uDepth; uniform float uTherm, uHas, uNear, uFar, uUnit, uSoftPx; uniform vec4 uThermB; uniform vec2 uThermK; uniform vec3 uHeat[6];      // uThermB: sensitivity, level, outlines, steps; uThermK: where the heat comes from, how bright the scene is
    vec2 heatAt(vec2 uv){      // the heat of one spot, and how much there is there: the open sky and the gaps between points count for little, and are cold
      vec4 t = texture(uTex, uv); vec3 c = t.rgb; float l = dot(c, vec3(0.3, 0.59, 0.11)), w = 1.0, h = 1.0 - exp(-l / uThermK.y * 0.75);
      float z = uHas > 0.5 ? texture(uDepth, uv).r : 0.5;
      if (uThermK.x > 1.5) h = clamp(0.32 + (c.r - max(c.b, c.g * 0.92)) / (max(c.r, max(c.g, c.b)) + 0.04) * 0.6, 0.0, 1.0) * (0.35 + 0.65 * h) + 0.35 * h * h;
      else if (uThermK.x > 0.5 && uHas > 0.5) { float m = 2.0 * uNear * uFar / (uFar + uNear - (z * 2.0 - 1.0) * (uFar - uNear)) / uUnit; h = exp(-max(m - 1.0, 0.0) / 9.0) * (0.75 + 0.25 * h) + 0.3 * h * h; }
      if (z > 0.99999) { w = 0.12; h = 0.12 * h; }
      return vec2(h * w, w); }
    vec3 heatCol(float h){ h = clamp(h, 0.0, 1.0) * 5.0; int i = int(min(floor(h), 4.0)); return mix(uHeat[i], uHeat[i + 1], h - float(i)); }
    vec3 thermal(vec2 uv, vec3 glow){
      vec2 sum = heatAt(uv);
      for (int i = 1; i < 25; i++) { float a = float(i) * 2.39996, q = sqrt(float(i) / 24.0); sum += heatAt(uv + vec2(cos(a), sin(a)) * q * uSoftPx / uRes) * (1.0 - 0.7 * q); }
      float h = sum.x / max(sum.y, 1e-4) * smoothstep(0.0, 6.0, sum.y) + dot(glow, vec3(0.3, 0.59, 0.11)) * 0.5;
      h = (h - 0.45) * uThermB.x + 0.45 + uThermB.y;
      if (uThermB.w > 1.5) h = floor(clamp(h, 0.0, 0.999) * uThermB.w) / (uThermB.w - 1.0);
      vec3 c = heatCol(h);
      if (uThermB.z > 0.0) {      // the outlines of things, laid over the soft heat
        vec2 e = vec2(1.0, 0.0) * max(uDot, 1.0) * 1.5 / uRes.x, f = vec2(0.0, 1.0) * max(uDot, 1.0) * 1.5 / uRes.y;
        #define TL(q) dot(texture(uTex, q).rgb, vec3(0.3, 0.59, 0.11))
        float gx = TL(uv + e) - TL(uv - e), gy = TL(uv + f) - TL(uv - f);
        c *= 1.0 - min(length(vec2(gx, gy)) / (uThermK.y * 2.0 + 0.1), 1.0) * uThermB.z * 0.85;
      }
      return c; }
    float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }      // (a sine here draws faint diagonal lines on a Mac)
    // a tube looks almost white, but the light round it has the tube's colour
    vec3 deep(vec3 c){ float m = max(c.r, max(c.g, max(c.b, 1e-4))); return mix(c, m * pow(c / m, vec3(2.4)), min(uWide, 1.0)); }
    void main(){
      // lens bend: the middle of the picture bulges toward you
      vec2 c = vUv - 0.5; float asp = uRes.x / uRes.y, r2 = dot(c * vec2(asp, 1.0), c * vec2(asp, 1.0)) / (0.25 * (asp * asp + 1.0));
      vec2 uv = 0.5 + c * (1.0 - uBend * 0.22 * (1.0 - r2)), d = c * uChroma * 0.022 * r2;
      vec4 t = texture(uTex, uv);
      vec3 col = t.rgb;
      if (uChroma > 0.0) { col.r = texture(uTex, uv + d).r; col.b = texture(uTex, uv - d).b; }      // edge split: red and blue pull apart toward the borders
      if (uAmt + uHal > 0.0) col += deep(texture(uGlowTex, uv).rgb) * (uAmt + vec3(1.0, 0.28, 0.07) * uHal * 1.4);      // halation: film's red-orange glow
      if (uWide > 0.0) { vec3 g = deep(texture(uWideTex, uv).rgb) * uWide; col += g * (1.0 - clamp(col, 0.0, 1.0)); }      // the wide, soft part of a glow
      if (uStreak > 0.0) col += texture(uStreakTex, uv).rgb * vec3(0.45, 0.7, 1.0) * uStreak * 1.6;               // anamorphic streaks
      // grade: the picture is pressed toward three tones, by brightness
      float l = clamp(dot(col, vec3(0.3, 0.59, 0.11)), 0.0, 1.0), ls = pow(l, 0.8);
      vec3 tone = ls < 0.5 ? mix(uToneA, uToneB, ls * 2.0) : mix(uToneB, uToneC, ls * 2.0 - 1.0);
      col = mix(col, tone * (0.25 + 1.1 * ls) * t.a + col * 0.15, uGrade);
      if (uTherm > 0.0) col = mix(col, thermal(uv, uAmt > 0.0 ? texture(uGlowTex, uv).rgb * uAmt : vec3(0.0)) * t.a, uTherm);
      // grain: fine noise that moves, strongest in the shadows and midtones
      vec2 g = floor(gl_FragCoord.xy / uDot);
      col += (hash(g + uSeed * 61.0) + hash(g * 0.5 + uSeed * 17.0) - 1.0) * uGrain * 0.11 * (1.0 - 0.6 * l) * t.a;
      o = vec4(clamp(col, 0.0, 1.0), t.a); }`, ['uTex', 'uGlowTex', 'uStreakTex', 'uWideTex', 'uWide', 'uRes', 'uAmt', 'uHal', 'uStreak', 'uChroma', 'uBend', 'uGrain', 'uGrade', 'uSeed', 'uDot', 'uToneA', 'uToneB', 'uToneC', 'uDepth', 'uTherm', 'uHas', 'uNear', 'uFar', 'uUnit','uBlow','uUnder', 'uSoftPx', 'uThermB', 'uThermK', 'uHeat']);
  const skyProg = postProgram(`uniform vec3 uHor, uTop; uniform float uPitch, uFovy, uLean;
    void main(){ float el = uPitch + (vUv.y - 0.5) * uFovy; if (uLean != 0.0) el = uPitch + dot((vUv - 0.5) * vec2(length(dFdy(vUv)) / length(dFdx(vUv)), 1.0), vec2(-sin(uLean), cos(uLean))) * uFovy; o = vec4(mix(uHor, uTop, smoothstep(0.02, 0.75, el)), 1.0); }`, ['uHor', 'uTop', 'uPitch', 'uFovy', 'uLean']);
  // the same from a picture of the sky all round (paintSky)
  const panoProg = postProgram(`uniform sampler2D uSky; uniform vec3 uF, uR, uU, uHor; uniform float uFade;
    void main(){ vec2 q = vUv * 2.0 - 1.0; vec3 d = normalize(uF + uR * q.x + uU * q.y);
      o = vec4(mix(uHor, textureLod(uSky, vec2(atan(d.x, -d.z) / 6.2831853 + 0.5, 0.5 - asin(clamp(d.y, -1.0, 1.0)) / 3.1415927), 0.0).rgb, uFade), 1.0); }`, ['uSky', 'uF', 'uR', 'uU', 'uHor', 'uFade']);
  /* the sky of a scene whose sun can be moved, painted all round for where it stands now: pale to deep blue, a warm band low down as long as the sun is low, the glow round it, thin
     cloud, and the desert going on in the haze. uParts: how much cloud, whether there is desert, how dark it is; uWay: how low the sun is (1: evening), how near to setting, how bright the day, the haze picked */
  const skyMake = postProgram(`uniform sampler2D uParts; uniform vec3 uSunTo, uPick; uniform vec4 uWay;
    float st(float a, float b, float v){ return smoothstep(a, b, v); }
    void main(){ ivec2 at = ivec2(gl_FragCoord.xy); vec4 p = texelFetch(uParts, at, 0);
      float el = (0.5 - vUv.y) * 3.14159265, a = (vUv.x - 0.5) * 6.2831853, ce = cos(el); vec3 d = vec3(sin(a) * ce, sin(el), -cos(a) * ce);
      float t = degrees(acos(clamp(dot(d, uSunTo), -1.0, 1.0))), side = 0.5 + 0.5 * dot(vec2(sin(a), -cos(a)), normalize(uSunTo.xz)), W = uWay.x, R = uWay.y, near = exp(-t / 24.0);
      vec3 dusk = mix(vec3(1.0), vec3(1.0, 0.86, 0.82), R), hz = uWay.w > 0.5 ? uPick * (0.9 + 0.2 * near) : mix(vec3(0.76, 0.79, 0.81) + 0.12 * near, vec3(0.80 + 0.2 * near, 0.61 + 0.22 * near, 0.52 - 0.02 * near), W) * dusk, c;
      if (el > -0.06) { float e = max(el, 0.0), k = pow(e / 1.5707963, 0.52), low = exp(-e / 0.16), glow = exp(-t / 9.0), wide = exp(-t / 30.0);
        c = vec3(mix(0.60, 0.11, st(0.0, 0.85, k)), mix(0.66, 0.27, st(0.0, 0.9, k)), mix(0.72, 0.50, st(0.1, 1.0, k)));
        vec3 band = uWay.w > 0.5 ? hz : mix(vec3(0.76, 0.80, 0.83), vec3(mix(0.80, 0.98, side), mix(0.60, 0.68, side), mix(0.60, 0.44, side)), W) * dusk; c = mix(c, band, low * vec3(0.85, 0.8, 0.75));
        c += mix(vec3(0.22, 0.22, 0.2), vec3(0.34, 0.2, 0.02), W) * dusk * wide + mix(vec3(0.45, 0.44, 0.4), vec3(0.5, 0.42, 0.22), W) * dusk * glow;
        c = mix(c, mix(vec3(0.95, 0.96, 0.98), vec3(1.0, mix(0.83, 0.86, side) - 0.1 * low, mix(0.80, 0.70, side) - 0.12 * low), W) * dusk, p.r); }
      else c = hz;
      c = mix(c, mix(hz, uWay.w > 0.5 ? hz * vec3(0.8, 0.74, 0.7) : vec3(0.62, 0.42, 0.34), p.b), p.g);
      float n = fract(sin(dot(vec2(at), vec2(12.9898, 78.233))) * 43758.5453) - 0.5; o = vec4(clamp(c * uWay.z + n / 255.0, 0.0, 1.0), p.g); }`, ['uParts', 'uSunTo', 'uPick', 'uWay']);
  // each light's halo: a soft disc facing the camera, added on top
  const haloProg = (() => {
    const mk = (type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); return sh; };
    const prog = gl.createProgram();
    gl.attachShader(prog, mk(gl.VERTEX_SHADER, `#version 300 es
      uniform mat4 uView, uProj; uniform vec3 uHPos; uniform float uHSize; out vec2 vUv;
      void main(){ vUv = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
        vec4 vp = uView * vec4(uHPos, 1.0); vp.xy += vUv * uHSize; gl_Position = uProj * vp; }`));
    gl.attachShader(prog, mk(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; uniform vec3 uHCol; in vec2 vUv; out vec4 o;
      void main(){ float r2 = dot(vUv, vUv); if (r2 > 1.0) discard;
        o = vec4(uHCol * (exp(-r2 * 5.0) * 0.5 * (1.0 - r2) + exp(-r2 * 70.0) * 1.6), 1.0); }`));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const U = {}; for (const k of ['uView', 'uProj', 'uHPos', 'uHSize', 'uHCol']) U[k] = gl.getUniformLocation(prog, k);
    return {prog, U};
  })();
    const out = {makePass, splatProg, wallProg, pointProg, followProg, linkProg, floorProg, bedProg, trailProg, lagProg, depthProg, moshProg, sortProg, brightProg, blurProg, fogProg, fogSum, fogBack, airProg, seeProg, sunProg, layProg, veilProg, softProg, swiftProg, reachProg, openProg, shutProg, ghostProg, lensProg, lensSoft, splitProg, finalProg, skyProg, panoProg, skyMake, haloProg, beamProg, peekProg};
    // the see-through ways of drawing points, made when first asked for
    out.neonProgs = neonProgs;
    out.softProgs = (follow, dots) => { const k = dots ? 'softD' : follow ? 'softF' : 'softP'; return out[k] = out[k] || scenePass(SH_PVS.replace('#version 300 es', '#version 300 es\n#define SOFT' + (dots ? '\n#define DOTS' : follow ? '\n#define FOLLOW' : '')), SH_PFS_SOFT); };
    out.dotsProg = () => out.dots = out.dots || scenePass(SH_PVS.replace('#version 300 es', '#version 300 es\n#define DOTS'), SH_DFS);
    const xrayProg = () => out.sums = out.sums || postProgram(`uniform sampler2D uA, uB; uniform vec4 uSoftA, uSoftB; uniform vec3 uLook, uBack; uniform float uClear;
      // how much there is round about here: where that is very much (open sand in the sun) the exposure goes down, as an eye would, so nothing burns out
      vec4 about(sampler2D t){ float top = floor(log2(float(max(textureSize(t, 0).x, textureSize(t, 0).y)))); vec2 px = 0.5 / vec2(textureSize(t, int(top) - 2)); vec4 q = vec4(0.0);
        for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) q += textureLod(t, vUv + px * vec2(i, j), top - 2.0) * float((2 - i * i) * (2 - j * j)) / 16.0; return min(q, 1e4); }
      void main(){
        ivec2 at = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(uA, at, 0); float s = texelFetch(uB, at, 0).r;
        if (uSoftA.x < 1.5) { o = vec4(a.rgb / max(s, 1e-5), 1.0) * (1.0 - a.a); return; }
        if (uSoftA.x < 2.5) {
          // many points on one spot run into each other's light: it rises more and more slowly, and what is brightest goes white
          vec4 near = about(uA); float most = max(near.r, max(near.g, near.b)), k = most > 2.0 ? pow(2.0 / most, 1.7) : 1.0;
          vec3 q = a.rgb * uSoftB.x * k; float m = max(q.r, max(q.g, q.b)), v = 1.0 - exp(-0.75 * pow(m, 0.62)); vec3 c = q / max(m, 1e-5);
          c = pow(mix(c, vec3(1.0), 0.75 * smoothstep(0.72, 1.0, v)), vec3(0.6)) * pow(v, 0.8);
          o = vec4(c, max(c.r, max(c.g, c.b))); return;
        }
        float most = about(uB).r, k = most > 6.0 ? pow(6.0 / most, 1.3) : 1.0, v = min(1.0, log(1.0 + s * k * 2.5 * uSoftB.x) / 4.6); v = pow(v, 1.2);      // (as film: ten times as much in the way is only a step brighter)
        vec3 c;
        if (uLook.x < 0.5) c = mix(mix(vec3(0.004, 0.012, 0.028), vec3(0.07, 0.30, 0.52), smoothstep(0.0, 0.45, v)), vec3(0.88, 0.98, 1.0), smoothstep(0.3, 1.0, v));
        else if (uLook.x < 1.5) c = vec3(v);
        else { vec3 h = a.rgb / max(s, 1e-5); h = sqrt(h / max(max(h.r, max(h.g, h.b)), 1e-4)); c = mix(uBack, mix(h, vec3(1.0), smoothstep(0.6, 1.0, v) * 0.6), v); }
        if (uLook.y > 0.5) c = uLook.x < 0.5 ? mix(vec3(0.86, 0.92, 0.95), vec3(0.02, 0.07, 0.14), v) : uLook.x < 1.5 ? vec3(0.95 - 0.93 * v) : mix(vec3(0.95), a.rgb / max(s, 1e-5) * 0.5, v);
        float al = uClear > 0.5 ? v : 1.0; o = vec4(c * al, al); }`, ['uA', 'uB', 'uSoftA', 'uSoftB', 'uLook', 'uBack', 'uClear']);
    // parts of the picture swapped for another: torn bands and blocks, each pushed aside a little
    const cutProg = () => out.cut = out.cut || postProgram(`uniform sampler2D uTex; uniform vec4 uCut;      // seed, how much of it, the shape of the picture
      float h(vec2 p){ p = fract(p * vec2(0.1031, 0.1030) + uCut.x * 7.31); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      void main(){
        float y = vUv.y * 9.0, on = 0.0; float a = floor(y), k = fract(y); vec2 band = vec2(a, 1.0);
        float cut = 0.25 + 0.5 * h(vec2(a, 5.0)); band = vec2(a, k < cut ? 1.0 : 2.0); on = step(h(band + 11.0), uCut.y);                   // rows of uneven height
        float row = floor(y * 0.62 + h(vec2(3.0, 8.0))), wide = 1.5 + 5.5 * h(vec2(row, 70.0)) * h(vec2(row, 71.0)) * 2.0; vec2 g = vec2(floor(vUv.x * wide * uCut.z + h(vec2(row, 72.0))), row); if (h(g + 40.0) < 0.12 + uCut.y * 0.2) { on = step(h(g + 80.0), 0.35 + 0.4 * uCut.y); band = g + 90.0; }      // blocks of uneven width, each the one or the other
        if (on < 0.5) discard;
        float push = h(band + 60.0); push = (push < 0.4 ? 0.0 : (push - 0.7) * 0.16);
        o = texture(uTex, vec2(fract(vUv.x + push), vUv.y)); }`, ['uTex', 'uCut']);
    Object.defineProperty(out, 'cutProg', {get: cutProg});
    Object.defineProperty(out, 'sumsProg', {get: xrayProg});
    PROGS.set(gl, out); return out;
  }

  // ---------- signs that flicker, and x-ray that cuts in ----------
  /* Both are worked out from numbers of their own and the clock alone, so that a moment always looks the same. */
  const chance = (a, b, c = 0) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const toHalf = (() => { const f = new Float32Array(1), u = new Uint32Array(f.buffer); return v => { f[0] = v; const b = u[0], e = (b >>> 23 & 255) - 112, m = b & 0x7fffff; return e <= 0 ? e < -10 ? 0 : (m | 0x800000) >> 14 - e : e > 30 ? 0x7bff : e << 10 | m >> 13; }; })();
  // how high sign i burns, 0..1. Each has a character: a loose contact, nearly dead, one that switches on and off, or tired
  function burns(i, P, S) {
    const t = S.neonT + 97 * chance(i, 5), kind = chance(i, 2); let l = 1;
    if (chance(i, 1) < P.neon) {
      const fast = Math.floor(t * 18), buzz = p => chance(i, fast, 3) < p ? 0 : 0.7 + 0.3 * chance(i, fast, 4), often = P.neonoften;
      if (kind < 0.55) { const w = 1.8 + 3.4 * chance(i, 6), n = Math.floor(t / w), len = 0.25 + 1.1 * chance(i, n, 7), u = t - n * w - chance(i, n, 8) * (w - len); if (chance(i, n, 9) < 0.15 + 0.85 * often && u > 0 && u < len) l = buzz(0.55); }
      else if (kind < 0.7) { const w = 2.2 + 3 * chance(i, 6), n = Math.floor(t / w), u = t - n * w, on = chance(i, n, 7) < 0.75 - 0.5 * often; l = on ? u < 0.5 ? buzz(0.6) : 1 : chance(i, Math.floor(t * 14), 3) < 0.05 + 0.1 * often ? 0.6 : 0.03; }
      else if (kind < 0.82) { const w = 1.1 + 1.2 * chance(i, 6), u = t / w - Math.floor(t / w); l = u < 0.62 ? u < 0.06 ? 0.5 : 1 : 0; }
      else l = (0.72 + 0.28 * Math.sin(t * (0.7 + chance(i, 6)))) * (1 - 0.3 * often * chance(i, fast, 3));
    }
    // the current fails for a moment: nearly all of them at once
    for (const z of S.zaps) { const u = S.clock - z.t, len = 0.35 + 0.6 * chance(i, z.n, 11); if (u >= 0 && u < len && chance(i, z.n, 12) < 0.35 + 0.65 * z.s) l *= u < 0.08 || chance(i, Math.floor(u * 20) + z.n * 50, 13) < 0.5 ? 0 : 0.8; }
    return 1 - P.neondeep * (1 - l);
  }
  // does the x-ray show now? null, or { all: the whole picture, or only parts of it, seed: which }
  function xrayNow(P, S) {
    let u = -1, n = 0, len = P.xlen; const on = P.xcut;
    if (on === 'random') { const w = P.xevery; n = Math.floor(S.clock / w); len = Math.min(len, w); u = S.clock - n * w - chance(n, 21) * (w - len); }
    else if (on === 'beat' || on === 'bar') { const d = on === 'bar' ? 4 : 1; n = Math.floor(S.beats / d); u = (S.beats - n * d) * S.spb; }
    if (!(u >= 0 && u < len)) for (const q of S.cuts) { const v = S.clock - q.t, l = P.xlen * (0.4 + 0.6 * q.s); if (v >= 0 && v < l) { u = v; len = l; n = 5000 + q.n; } }
    if (!(u >= 0 && u < len)) return null;
    const step = Math.floor(u * 15); if (step > 0 && chance(n, step, 22) < P.xstut * 0.62) return null;      // (stutter: it drops out and comes back)
    return {all: P.xwhere === 'all' || P.xwhere === 'mix' && chance(n, P.xstut > 0.01 ? step : 0, 23) < 0.45, seed: chance(n, P.xstut > 0.01 ? Math.floor(step / 2) : 0, 24)};
  }

  // ---------- a view ----------
  function createView(gl) {
    const {splatProg, wallProg, pointProg, followProg, linkProg, floorProg, bedProg, trailProg, lagProg, depthProg, moshProg, sortProg, brightProg, blurProg, fogProg, fogSum, fogBack, airProg, seeProg, sunProg, layProg, veilProg, softProg, swiftProg, reachProg, openProg, shutProg, ghostProg, lensProg, lensSoft, splitProg, finalProg, skyProg, panoProg, skyMake, haloProg, beamProg, peekProg, softProgs, neonProgs} = programs(gl);
    const floats = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');      // (without it points stay solid)
    const sizeRange = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE), postVao = gl.createVertexArray(), splatVao = gl.createVertexArray();
    // the order the splats are drawn in, cut into pieces with a buffer each: the one being drawn, and the next one on its way to the graphics card
    const PIECE = 1 << 19; let nowBufs = [], nextBufs = [], coming = null;
    const bind = (unit, tx) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tx); };
    gl.bindVertexArray(splatVao); gl.bindBuffer(gl.ARRAY_BUFFER, nowBufs[0] = gl.createBuffer());
    gl.enableVertexAttribArray(0); gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, 0, 0); gl.vertexAttribDivisor(0, 1);
    const net = {links: 0, marks: 0, lineVao: gl.createVertexArray(), lineBuf: gl.createBuffer(), markVao: gl.createVertexArray(), markBuf: gl.createBuffer(), key: ''};
    for (const [vao, buf, stride] of [[net.lineVao, net.lineBuf, 36], [net.markVao, net.markBuf, 20]]) {
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 12);
      if (stride === 36) {
        gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 20);
        gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 32);
      }
    }
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);

    let beams = [], scan = null, last = null, scene = null, worker = null, busy = false, gen = 0, lastSort = null, drawn = 0, shownCopies = [], shownParts = [], ground = [0, 0, 0], ownSky = false;
    // the background sorter, started the first time full splats are drawn
    function startWorker() {
      if (worker !== null) return;
      try {
        const url = URL.createObjectURL(new Blob([sortSrc + `
          let pos, leaf, face, kinds, back; onmessage = e => { const m = e.data;
            if (m.pos) { pos = m.pos; leaf = m.leaf; face = m.face; kinds = m.kinds; back = null; return; }
            if (m.back) { back = m.back; return; }
            if (m.pick) { m.pick.leaf = leaf; m.pick.face = face; m.pick.kinds = kinds; const s = m.pick.warp ? sortWarped(pos, m.pick, m.share, back) : m.pick.ways ? sortBent(pos, m.pick, m.share, back) : m.pick.wound ? sortWound(pos, m.count, m.pick, back) : sortSeen(pos, m.count, m.dirs, m.pick, back); back = null; postMessage({order: s.order, parts: s.parts, gen: m.gen, copies: m.copies}, [s.order.buffer]); return; }
            const out = sortAll(pos, m.count, m.dirs); postMessage({order: out, gen: m.gen, copies: m.copies, count: m.count}, [out.buffer]); };`], {type: 'text/javascript'}));
        worker = new Worker(url); URL.revokeObjectURL(url);
        worker.onmessage = e => { if (e.data.gen !== gen) return; coming = {...e.data, at: 0}; };
        worker.postMessage({pos: scene.pos, leaf: leafOf(scene), face: faceOf(scene), kinds: kindsOf(scene)});
      } catch (e) { worker = false; }
    }
    // which splats are leaves, for a scene whose far leaves may be left out
    function fewOf(s) { return s.store.few || [0.1, 0]; }
    const sized = w => 10 + Math.min(117, ((w & 255) + (w >> 8 & 255)) >> 3);      // (walls: how large each piece is, in steps of a quarter of a power of e)
    function leafOf(s) { if (!s.store.thin) return null; if (!s.leaf) { const a = s.leaf = new Uint8Array(s.n), t = s.store.t2; for (let i = 0; i < s.n; i++) a[i] = s.store.loose && s.store.loose[i] ? 2 : s.store.crisp > 2 ? sized(s.store.t0[i * 4 + 3]) + (t[i * 4 + 3] === 254 ? 128 : 0) : t[i * 4 + 3] === 255 ? 1 : s.store.petals && t[i * 4 + 3] === 254 ? 3 : s.store.under ? t[i * 4 + 3] === 252 ? 5 : 4 : 0; } return s.leaf; }
    // what each tile belongs to, for a scene whose towers can be left out, and which of those kinds are there now (64 of them: dusk.js, tile)
    function kindsOf(s) { if (!s.store.towers) return null; if (!s.kinds) { s.kinds = new Uint8Array(s.n); for (let i = 0; i < s.n; i++) s.kinds[i] = s.store.t0[i * 4 + 3] / 262144; } return s.kinds; }
    const bareOf = P => !scene.store.towers ? null : {mode: P.bare === 'none' || P.bare === 'grid' ? 2 : P.bare === 'line' || P.bare === 'dots' ? 1 : 0, boards: P.boards !== 'off', share: P.floaty || 0}, showsKind = (b, k) => k === 1 ? b.mode < 1 : k === 2 ? b.mode < 2 : k === 3 ? b.mode > 0 : k === 4 ? b.boards : k === 5 ? b.boards && b.mode > 0 : k < 8 || k < 8 + 56 * b.share;
    // which way each splat of an open land faces, in hundred-and-twenty-sevenths
    function faceOf(s) { if (!s.store.under && !(s.store.crisp > 2)) return null; if (!s.face) { const a = s.face = new Int8Array(s.n * 3), q = s.store.t1; for (let i = 0, k = 0; i < s.n; i++, k += 4) { const x = q[k + 1] / 127.5 - 1, y = q[k + 2] / 127.5 - 1, z = q[k + 3] / 127.5 - 1, w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)); a[i * 3] = 127 * 2 * (x * z + w * y); a[i * 3 + 1] = 127 * 2 * (y * z - w * x); a[i * 3 + 2] = 127 * (1 - 2 * (x * x + y * y)); } } return s.face; }
    // parts: where each copy's own list begins and how long it is (none: each copy has all of them)
    // a new order goes over a piece a frame: tens of megabytes at once would hold the picture up for a second
    function putPiece(list, k, order) {
      const b = list[k] = list[k] || gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); if (!b.made) { b.made = true; gl.bufferData(gl.ARRAY_BUFFER, PIECE * 4, gl.DYNAMIC_DRAW); }
      const end = Math.min(order.length, (k + 1) * PIECE); for (let i = k * PIECE; i < end; i += 32768) gl.bufferSubData(gl.ARRAY_BUFFER, (i - k * PIECE) * 4, order.subarray(i, Math.min(end, i + 32768)));      // (in bits of 128 KB: larger ones made Chrome stop for a second every few sorts, on a Mac)
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }
    function bringOrder() {
      if (!coming) return; const m = coming; if (m.at * PIECE < m.order.length) putPiece(nextBufs, m.at++, m.order); if (m.at * PIECE < m.order.length) return;
      [nowBufs, nextBufs] = [nextBufs, nowBufs]; coming = null; busy = false; shown(m.order, m.copies, m.count, m.parts);
      if (m.parts && worker) { const back = new Uint32Array(m.order.buffer); worker.postMessage({back}, [back.buffer]); }
    }
    function setOrder(order, copies, count, parts) {
      coming = null; for (let k = 0; k * PIECE < order.length; k++) putPiece(nowBufs, k, order); shown(order, copies, count, parts);
    }
    function shown(order, copies, count, parts) {
      shownParts = parts || copies.map((q, i) => [i * count, count]); drawn = order.length; shownCopies = copies;
    }

    // the pictures in between: the scene with its depth, two for trails, and the ones an effect asks for: the echo's, the datamosh's, a spare, small ones for the glow
    const T = {w: 0, h: 0, i: 0, ei: 0, all: [], mi: 0, fresh: true, echo: null, mosh: null, tmp: null, small: null, move: {sx: 0, sy: 0, zoom: 0, last: null}};
    function target(w, h, depth) {
      const mk = (internal, format, type, filter) => { const tx = gl.createTexture(); bind(3, tx); gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        return tx; };
      const tx = mk(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR), fbo = gl.createFramebuffer(); let rb = null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tx, 0);
      if (depth) { rb = mk(gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, rb, 0); }
      const t = {tx, fbo, rb, w, h}; if (depth) { t.flat = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.flat); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tx, 0); }      // (without its depth, which can then be read while drawing)
      T.all.push(t); return t;
    }
    const drop = () => { for (const t of T.all) { gl.deleteTexture(t.tx); gl.deleteFramebuffer(t.fbo); if (t.flat) gl.deleteFramebuffer(t.flat); if (t.rb) gl.deleteTexture(t.rb); } if (T.soft) { T.soft.tx.forEach(t => gl.deleteTexture(t)); gl.deleteFramebuffer(T.soft.fbo); } T.all = []; T.cut = T.soft = T.echo = T.mosh = T.tmp = T.haze = T.wide = T.split = T.lens = T.small = T.one = T.peek = T.mirror = T.mirror2 = T.neon = T.hot = null; if (T.film) { for (const t of T.film.all) { gl.deleteTexture(t.tx); gl.deleteFramebuffer(t.fbo); } T.film = null; } };
    /* the signs that flicker (a scene whose store says whose light is whose): how high each of them burns now, 0..255 */
    const lamps = {on: false, levels: new Uint8Array(256).fill(255), tex: null};
    /* the hallway of blocks (store.hall): where every block and every ball of light is now, from the clock and the beat alone. Each block rests, glides to another place and rests again,
       in its own time; a ball runs round the front of its block, four edges, over and over */
    const hall = {tex: null, data: new Float32Array(1024 * 2 * 4)}, hallFloor = P => P.hlfloor === 'mirror', hallShows = P => k => k === 1 ? P.hledge > 0.004 : k === 2 ? P.hlwire > 0.004 : k === 4 ? P.hlrun > 0.004 : k === 6 ? P.hlball > 0.004 : k === 7 ? hallFloor(P) : true;
    function hallNow(P, S) {
      const H = scene.store.hall; if (!H) return; const D = hall.data, B = H.blocks, n = B.length / 6, ease = t => { t = Math.max(0, Math.min(1, t)); return t < 0.5 ? 16 * t ** 5 : 1 - (2 - 2 * t) ** 5 / 2; };
      const on = P.hlmoveon, bar = on === 'bar' ? 4 : 1, hit = P.hlflashon, spb = S.spb || 0.5;
      for (let i = 0; i < n; i++) {
        const own = !on || on === 'own', w = own ? 3 + 6 * chance(i, 41) : bar * (1 + Math.floor(chance(i, 41) * 3)), t = own ? S.hallT + 97 * chance(i, 42) : S.beats, k = Math.floor(t / w), u = (t / w - k) * w, to = q => chance(i, q, 43) * 2 - 1, long = own ? 0.55 * w : Math.min(0.8 * w, bar), out = B[i * 6 + 5], go = to(k - 1) + (to(k) - to(k - 1)) * ease(u / long);
        let glow = 0; if (P.hlflash > 0.001) { const free = !hit || hit === 'own', e = free ? 0.8 + 1.6 * chance(i, 44) : hit === 'bar' ? 4 : 1, v = free ? S.clock + 50 * chance(i, 45) : S.beats, q = Math.floor(v / e), a = (v - q * e) * (free ? 1 : spb); if (chance(i, q, 46) < P.hlflash * (free ? 0.35 : 0.6)) glow = (0.4 + 0.6 * chance(i, q, 47)) * Math.min(1, a * 30) * Math.exp(-a * 4.5); }
        D[(i + 1) * 4] = out * (P.hlstep - 1) + P.hlmove * go * (B[i * 6] === 2 ? 0.6 : 1); D[(i + 1) * 4 + 1] = glow;
      }
      const L = H.balls; for (let i = 0; i < L.length / 4; i++) {
        const b = L[i * 4] * 6, wall = B[b], a0 = B[b + 1], b0 = B[b + 2], z0 = B[b + 3], z1 = B[b + 4], A = b0 - a0, Z = z1 - z0, round = 2 * (A + Z), s = ((L[i * 4 + 2] * round + S.hallB * L[i * 4 + 1]) % round + round) % round;
        const at = s < A ? a0 + s : s < A + Z ? b0 : s < 2 * A + Z ? b0 - (s - A - Z) : a0, z = s < A ? z0 : s < A + Z ? z0 + s - A : s < 2 * A + Z ? z1 : z1 - (s - 2 * A - Z), into = B[b + 5] + D[(L[i * 4] + 1) * 4] + 0.2 * L[i * 4 + 3], o = (1024 + i) * 4;      // (they are built at the wall, in the middle of their block's length)
        D[o] = wall === 0 ? into : wall === 1 ? -into : at; D[o + 1] = wall < 2 ? at : wall === 2 ? into : -into; D[o + 2] = (z0 + z1) / 2 - z; D[o + 3] = 0.75 + 0.25 * Math.sin(S.hallB * 0.7 + i * 2.4);
      }
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); if (!hall.tex) { hall.tex = gl.createTexture(); bind(13, hall.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1024, 2, 0, gl.RGBA, gl.FLOAT, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
      bind(13, hall.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, 2, gl.RGBA, gl.FLOAT, D); bind(12, scene.whoTex);
    }
    function hallTo(U, P, S) { const H = scene.store.hall; gl.uniform4f(U.uHallB, H ? H.len : 0, S.hallR || 0, P.hlgrain || 0, P.hlwall || 0); if (!H) return; gl.uniform4f(U.uHall, P.hledge, P.hlwire, P.hlrun, P.hlball); gl.uniform4f(U.uHallC, ...P.hlrunrgb, hallFloor(P) ? 1 : 0); gl.uniform4f(U.uHallD, ...P.hledgergb, P.hltail); }
    function flicker(P, S) {
      if (scene.store.hall) { lamps.on = false; hallNow(P, S); return; }
      lamps.on = !!scene.whoTex && (P.neon > 0.001 || S.zaps.length > 0) && P.neondeep > 0.001; if (!lamps.on) { lamps.levels.fill(255); return; }
      for (let i = 1; i < 256; i++) lamps.levels[i] = Math.round(255 * burns(i, P, S));
      if (!lamps.tex) { lamps.tex = gl.createTexture(); bind(13, lamps.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 1, 0, gl.RED, gl.UNSIGNED_BYTE, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); bind(13, lamps.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RED, gl.UNSIGNED_BYTE, lamps.levels); bind(12, scene.whoTex);
    }
    // how the points are drawn: 0 solid, 1 see-through, 2 as glow, 3 as an x-ray
    const softOf = P => P.mode !== 1 || !floats ? 0 : P.ptlook === 'glow' ? 2 : P.ptlook === 'xray' ? 3 : P.ptop < 0.995 ? 1 : 0;
    // solid land under the points: then the picture is softened as a whole (softOver), not point by point
    // walls of tiles that hide each other (store.crisp 3) too: softened one by one they would show the gaps between them
    const softWalls = P => scene.store.crisp > 2 && P.mode !== 1 && !P.clear && P.aperture > 0.0005, softLand = P => softWalls(P) || scene.bed && P.mode === 1 && !softOf(P) && P.aperture > 0.0005;
    let later = null;      // (edges of towers as points, each of which is softened alone: they are laid over the softened picture)
    function softOver(P, w, h, S, fovy) {
      const un = scene.unit, U = softProg.U, t = T.scene; gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(postVao); for (let i = 0; i < 3; i++) bind(i, null);
      pass(softProg, T.tmp.fbo, w, h, t.tx, t.rb); gl.uniform1i(U.uTex, 3); gl.uniform1i(U.uDepth, 4); gl.uniform1f(U.uEven, softWalls(P) ? 1 : 0); gl.uniform2f(U.uNF, 0.1 * un, 3000 * un); gl.uniform3f(U.uLens, P.aperture * un * h / (2 * Math.tan(fovy / 2)), P.focus * un, (S.ref || h) * 0.03); draw3(); bind(3, null); bind(4, null);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.tmp.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.flat); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    // the towers as lines (store.towers): each a strip as many pixels wide as asked for, wider close by, fading into the fog
    function linesOver(P, S, c, w, h, fovy, copies) {
      const A = scene.store.towers; if (!A || P.bare !== 'line' || P.clear || !(P.linelit > 0)) return; const {lineProg} = neonProgs(), U = lineProg.U, t = T.scene;
      if (!scene.lines) { const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, A.lines, gl.STATIC_DRAW); for (let q = 0; q < 2; q++) { gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, 4, gl.FLOAT, false, 32, q * 16); gl.vertexAttribDivisor(q, 1); } gl.bindBuffer(gl.ARRAY_BUFFER, null); scene.lines = {vao, buf, n: A.lines.length / 8}; }
      gl.bindVertexArray(scene.lines.vao); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.viewport(0, 0, w, h); bind(3, null); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE, gl.ZERO, gl.ONE);      /* light, so never darker than the haze behind it */ gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindTexture(gl.TEXTURE_3D, veil.on ? veil.tx[1] : null);
      gl.useProgram(lineProg.prog); eyeTo(U, c, fovy, w / h); gl.uniform1i(U.uVeil, 4); gl.uniform3f(U.uVeilK, veil.on ? 1 : 0, veil.on ? scene.store.air.reach : 1, 1); gl.uniform3f(U.uAway, P.away > 0 ? P.away : 0, P.awayfrom, Math.max(P.awaylen, 0.01)); gl.uniform3fv(U.uCol, P.linergb); gl.uniform4f(U.uHow, P.linelit * S.asm, P.linew * Math.max(1, h / 1100), P.linefloor, P.linecol === 'many' ? 1 : 0); gl.uniform2f(U.uRes, w, h);
      gl.uniform3f(U.uShape, P.linenear, P.linesoft, P.linehaze); gl.uniform4f(U.uFar, P.linefar, P.linefrom, Math.max(P.lineover, 0.01), 0); { const un = scene.unit; gl.uniform3f(U.uLens, P.aperture * un * h / (2 * Math.tan(fovy / 2)), Math.max(P.focus * un, 0.01), (S.ref || h) * 0.03); }
      plotsTo(U); { const up = scan.kind === 3; gl.uniform4f(U.uClimb, up ? P.scan : 0, up && P.scandark !== 'near' ? P.scandim : 0, up ? wideOf(P) : 0, h / (2 * Math.tan(fovy / 2))); gl.uniform3fv(U.uScanC, P.scanrgb); gl.uniform1f(U.uScanW, wideOf(P)); }
      gl.depthMask(!(P.linesoft > 0 || P.aperture > 0));      // (a soft line would cut holes in the ones behind it)
      for (const q of copies) if (q.part !== 'sky') { gl.uniform3f(U.uOff, q.m.x, q.m.y || 0, q.m.z); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, scene.lines.n); }
      if (scan.kind === 3 && scene.plots.boxes) {      // the scan itself: a ring round each tower (there is no wall for it to shine on)
        const M = 12000, L = scene.lines; if (!L.rings) { L.rings = new Float32Array(M * 8); L.ringVao = gl.createVertexArray(); L.ringBuf = gl.createBuffer(); gl.bindVertexArray(L.ringVao); gl.bindBuffer(gl.ARRAY_BUFFER, L.ringBuf); gl.bufferData(gl.ARRAY_BUFFER, L.rings.byteLength, gl.DYNAMIC_DRAW); for (let q = 0; q < 2; q++) { gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, 4, gl.FLOAT, false, 32, q * 16); gl.vertexAttribDivisor(q, 1); } }
        const n = SplatTide.ringsOf(scene.plots, L.rings, M); gl.bindVertexArray(L.ringVao); gl.bindBuffer(gl.ARRAY_BUFFER, L.ringBuf); if (n) gl.bufferSubData(gl.ARRAY_BUFFER, 0, L.rings, 0, n * 8); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.depthMask(false);
        if (n) for (const q of copies) if (q.part !== 'sky') { gl.uniform3f(U.uOff, q.m.x, q.m.y || 0, q.m.z); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); }
      }
      gl.depthMask(true); gl.bindTexture(gl.TEXTURE_3D, null); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(postVao);
    }
    /* the traffic: where every car is now goes by the clock alone (S.carT), so a moment repeats. The bars burn, light the road under them and leave a trail of points behind; what they
       shine into the haze is handed on to neonOver (traffic.glow), and as they are in the picture and its depths before the wet road is drawn, it mirrors them */
    const traffic = {vao: null, buf: null, data: null, glow: null, m: 0};
    function trafficOver(P, S, c, w, h, fovy) {
      const A = scene.store.traffic; traffic.m = 0; if (!A || !A.cars.length) return; const F = 28, n = A.cars.length / 6, dense = P.cardens == null ? 1 : P.cardens, L = scene.store.road.n, col = P.carrgb, small = matchMedia('(pointer:coarse)').matches; if (!traffic.data || traffic.data.length < n * F * 2) { traffic.data = new Float32Array(n * F * 2); traffic.glow = new Float32Array(n * (A.ring ? 192 : 32)); }
      const O = A.ring, lift = O ? O.up : 0.82, D = traffic.data, G = traffic.glow, gap = 0.01 / P.cardust * (small ? 3 : 1) / (O ? 2.5 : 1), many = P.cartrail > 0 ? 4 * Math.min((small ? 700 : 5000) * (O ? 2.5 : 1), Math.ceil(P.cartrail / gap / 4)) : 0, step = many ? P.cartrail / many : 1, W = A.ways, list = [];
      const at = (road, s, k) => { const i = Math.floor(s), f = s - i, o = ((road * 3 + k) * A.wide + i) * 4; return [0, 1, 2].map(q => W[o + q] + (W[o + 4 + q] - W[o + q]) * f); }, unit = v => { const l = Math.hypot(...v) || 1; return v.map(q => q / l); };
      for (let i = 0; i < n; i++) {
        const [road, s0, u, v, num, rank] = A.cars.subarray(i * 6, i * 6 + 6); if (rank >= dense) continue; const {len, loop} = A.roads[road], gone = s0 + v * S.carT + 2 * Math.sin(S.carT * 0.5 + num * 40), s = gone - len * Math.floor(gone / len), ends = loop ? 1 : Math.min(1, s / 30, (len - s) / 30) * S.asm; if (ends * S.asm < 0.01) continue;
        const p = at(road, s, 0), S_ = unit(at(road, s, 1)), N = unit(at(road, s, 2)), T_ = [S_[2] * N[1] - S_[1] * N[2], S_[0] * N[2] - S_[2] * N[0], S_[1] * N[0] - S_[0] * N[1]], J = Math.floor(gone / step);
        const here = L * Math.round((c.z - p[2]) / L); for (const dz of [here, here + L * (c.z - p[2] < here ? -1 : 1)]) {
          const mid = [0, 1, 2].map(q => p[q] + S_[q] * u + N[q] * lift + (q === 2 ? dz : 0)), d = Math.hypot(mid[0] - c.x, mid[1] - c.y, mid[2] - c.z); if (d > 850) continue; list.push([d, mid, S_, N, T_, road, s, u, num, dz, ends * S.asm * Math.min(1, (850 - d) / 150), J, gone / step - J, len, loop, v]); }
      }
      if (!list.length) return; list.sort((a, b) => a[0] - b[0]); const near = list.filter(q => q[0] < 450 + P.cartrail * 0.5).length, full = list.filter(q => q[0] < 115).length, best = Math.max(...col, 0.01), I = 11 * P.carglow / Math.max(1, dense) ** 0.7;
      list.slice(0, n * 2).forEach(([d, m, S_, N, T_, road, s, u, num, dz, on, J, past, len, loop, v], i) => { const e = q => m.map((v, k) => v + S_[k] * q); D.set([...(O ? [...m, on, ...S_] : [...e(-0.82), on, ...e(0.82)]), d, ...T_, v * (P.carsp == null ? 1 : P.carsp), ...N, 0, road, s, u, num, dz, on, J % 1048576, past, len, loop, 0, 0], i * F);
        if (O) { if (d < 300 && I > 0) for (let q = 0; q < 6; q++) { const rim = b => m.map((v, k) => v + O.r * (S_[k] * Math.cos(b) + N[k] * Math.sin(b))); G.set([...rim(q * Math.PI / 3), 0.14, ...rim((q + 1) * Math.PI / 3), 9, ...col.map(v => v / best * I * on * 0.3), 0, 0, 0, 0, 0], traffic.m++ * 16); } }
        else if (d < 400 && I > 0) G.set([...e(-0.82), 0.14, ...e(0.82), 13, ...col.map(v => v / best * I * on), 1, -T_[0], -T_[1], -T_[2], 0], traffic.m++ * 16); });
      const progs = neonProgs(), {carProg} = progs, ring = O && progs.ringProgs(), dustProg = O ? ring.dust : progs.dustProg, t = T.scene, k = Math.min(list.length, n * 2), un = scene.unit;
      if (!scene.waysTex) { scene.waysTex = gl.createTexture(); bind(3, scene.waysTex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, A.wide, A.roads.length * 3, 0, gl.RGBA, gl.FLOAT, W); for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.NEAREST); for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE); }
      if (!traffic.vao || traffic.size !== D.byteLength) { if (!traffic.vao) { traffic.vao = gl.createVertexArray(); traffic.buf = gl.createBuffer(); } traffic.size = D.byteLength; gl.bindVertexArray(traffic.vao); gl.bindBuffer(gl.ARRAY_BUFFER, traffic.buf); gl.bufferData(gl.ARRAY_BUFFER, D.byteLength, gl.DYNAMIC_DRAW); for (let q = 0; q < 7; q++) { gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, 4, gl.FLOAT, false, F * 4, q * 16); gl.vertexAttribDivisor(q, 1); } }
      gl.bindVertexArray(traffic.vao); gl.bindBuffer(gl.ARRAY_BUFFER, traffic.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, k * F); gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.viewport(0, 0, w, h); bind(3, null); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindTexture(gl.TEXTURE_3D, veil.on ? veil.tx[1] : null);
      const px = 2 * Math.tan(fovy / 2) / h, air = U => { eyeTo(U, c, fovy, w / h); gl.uniform1i(U.uVeil, 4); gl.uniform3f(U.uVeilK, veil.on ? 1 : 0, veil.on ? scene.store.air.reach : 1, 1); gl.uniform3f(U.uAway, P.away > 0 && !P.clear ? P.away : 0, P.awayfrom, Math.max(P.awaylen, 0.01)); gl.uniform3fv(U.uCol, col); };
      const drawn = P.shutter > 0.001 ? Math.max(1 / 30, Math.min(0.12, S.dt || 0)) : 0;
      if (O) { const U = ring.body.U; gl.useProgram(ring.body.prog); air(U); gl.uniform4f(U.uRing, O.r, O.up, O.floor, 0); gl.uniform1f(U.uGlow, P.carglow); gl.uniform1f(U.uPx, px); gl.uniform1f(U.uDrawn, drawn); gl.disable(gl.BLEND); gl.depthMask(true); gl.uniform1f(U.uPass, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 258, k);
        gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE, gl.ZERO, gl.ONE); if (drawn) { gl.uniform1f(U.uPass, 3); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 258, k); } gl.depthMask(false); }
      else {
      gl.useProgram(carProg.prog); air(carProg.U); gl.uniform1f(carProg.U.uGlow, P.carglow); gl.uniform1f(carProg.U.uPx, px); gl.uniform1f(carProg.U.uDrawn, drawn); gl.disable(gl.BLEND); gl.depthMask(true); gl.uniform1f(carProg.U.uPass, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, k);
      gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE, gl.ZERO, gl.ONE); if (P.carglow > 0) for (const q of [2, 1]) { gl.uniform1f(carProg.U.uPass, q); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, k); }
      if (P.shutter > 0.001) { gl.uniform1f(carProg.U.uPass, 3); gl.depthMask(true); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, k); gl.depthMask(false); }      // (from one frame to the next a car leaps: this joins its places up. With its depth, or the wet road would take it for asphalt)
      }
      if (many && near) { const U = dustProg.U; gl.useProgram(dustProg.prog); air(U); if (O) gl.uniform4f(U.uRing, O.r, O.up, O.floor, 0); bind(6, scene.waysTex); gl.uniform1i(U.uWays, 6); gl.uniform4f(U.uTrail, step, P.cartrail, P.carwind, S.clock); gl.uniform4f(U.uDot, P.carsize, 0.55 + 0.45 * P.carglow, 1 / px, Math.max(1.4, h / 900)); gl.uniform1i(U.uEvery, 1); if (full) gl.drawArraysInstanced(gl.POINTS, 0, many, full);
        const from = f => { gl.bindBuffer(gl.ARRAY_BUFFER, traffic.buf); for (let q = 0; q < 7; q++) gl.vertexAttribPointer(q, 4, gl.FLOAT, false, F * 4, f * F * 4 + q * 16); gl.bindBuffer(gl.ARRAY_BUFFER, null); }; if (near > full) { from(full); gl.uniform1i(U.uEvery, 4); gl.drawArraysInstanced(gl.POINTS, 0, many / 4, near - full); from(0); } bind(6, null); }
      if (O && P.carglow > 0) { const U = ring.glow.U; gl.bindFramebuffer(gl.FRAMEBUFFER, t.flat); gl.disable(gl.DEPTH_TEST); gl.useProgram(ring.glow.prog); air(U); bind(3, t.rb); gl.uniform1i(U.uDepth, 3); gl.uniform4f(U.uRing, O.r, O.up, O.floor, 0); gl.uniform2f(U.uRes, w, h); gl.uniform1f(U.uGlow, P.carglow); gl.uniform1f(U.uPx, px); gl.uniform1f(U.uDrawn, drawn); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, k); bind(3, null); }
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, null); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(postVao);
    }
    /* the traffic of a whole city: which cars there are to see is found here, where each one is goes by the clock alone (S.carT) as above; the rest is the graphics card's work */
    const streams = {vao: null, buf: null, data: null};
    function streamsOver(P, S, c, w, h, fovy) {
      const A = scene.store.traffic; if (!A || !A.streams) return; const Q = A.streams, L = A.lanes, n = Q.length / 4, me = A.metre, small = matchMedia('(pointer:coarse)').matches, dense = P.cardens == null ? 1 : P.cardens, up = dense * (P.carair == null ? 1 : P.carair), warp = warpOf(scene, P, c);
      if (!streams.data || streams.data.length < 40 * n) { streams.data = new Float32Array(40 * n); streams.size = 0; } const D = streams.data, most = D.length / 8, reach = (warp ? warp.reach : Math.min(wallsEnd(P), scene.store.sight)) / me, X = c.x / me, Y = c.y / me, Z = c.z / me, near = small ? 90 : 220, gap = 0.012 / P.cardust * (small ? 3 : 1), many = P.cartrail > 0 ? Math.min(small ? 400 : 3000, Math.ceil(P.cartrail / gap)) : 0, step = many ? P.cartrail / many : 1, f = axesOf(c).f;
      // the near ones come first: only they leave points behind
      let k = 0, first = 0; const put = (o, lane, s, num, dz, on, d, J, past) => { D[o] = lane; D[o + 1] = s; D[o + 2] = num; D[o + 3] = dz; D[o + 4] = on; D[o + 5] = d; D[o + 6] = J; D[o + 7] = past; };
      for (let i = 0; i < n; i++) {
        const o = i * 4, l = Q[o] * 12, air = L[l + 11] > 0.5; if (Q[o + 3] >= (air ? up : dense)) continue;
        const len = L[l + 3], loop = L[l + 7] > 0.5, num = Q[o + 2], gone = Q[o + 1] + L[l + 8] * S.carT + 2 * Math.sin(S.carT * 0.5 + num * 40), s = gone - len * Math.floor(gone / len), ends = loop ? 1 : Math.min(1, s / 25, (len - s) / 25) * S.asm; if (ends < 0.01) continue;
        const x = L[l] + L[l + 4] * s - X, y = L[l + 1] - Y, z = L[l + 2] + L[l + 6] * s, a = Math.ceil((Z - reach - z) / A.long), b = Math.floor((Z + reach - z) / A.long);
        for (let j = a; j <= b && k < most; j++) {
          const dz = j * A.long, t = z + dz - Z, d = Math.hypot(x, y, t); if (!warp && (d > reach || x * f[0] + y * f[1] + t * f[2] < -20 - P.cartrail)) continue; const J = Math.floor(gone / step), on = ends * Math.min(1, (reach - Math.abs(t)) / 150);
          if (d < near && first < 160) { const p = first++ * 8; if (k * 8 > p) D.copyWithin(k * 8, p, p + 8); put(p, Q[o], s, num, dz, on, d, J % 1048576, gone / step - J); } else put(k * 8, Q[o], s, num, dz, on, d, 0, 0); k++; }
      }
      if (!k) return; const {streamProg, wakeProg, sparkProg} = neonProgs();
      if (!scene.lanesTex) { scene.lanesTex = gl.createTexture(); bind(3, scene.lanesTex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 3, L.length / 12, 0, gl.RGBA, gl.FLOAT, L); for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.NEAREST); for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE); }
      if (streams.size !== D.byteLength) { if (!streams.vao) { streams.vao = gl.createVertexArray(); streams.buf = gl.createBuffer(); } streams.size = D.byteLength; gl.bindVertexArray(streams.vao); gl.bindBuffer(gl.ARRAY_BUFFER, streams.buf); gl.bufferData(gl.ARRAY_BUFFER, D.byteLength, gl.DYNAMIC_DRAW); for (let q = 0; q < 2; q++) { gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, 4, gl.FLOAT, false, 32, q * 16); gl.vertexAttribDivisor(q, 1); } }
      gl.bindVertexArray(streams.vao); gl.bindBuffer(gl.ARRAY_BUFFER, streams.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, k * 8); gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.scene.fbo); gl.viewport(0, 0, w, h); bind(3, null); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindTexture(gl.TEXTURE_3D, veil.on ? veil.tx[1] : null); bind(6, scene.lanesTex);
      const px = 2 * Math.tan(fovy / 2) / h, slow = P.shutter > 0.001 ? Math.max(1 / 30, Math.min(0.12, S.dt || 0)) : 0;
      const use = p => { const U = p.U; gl.useProgram(p.prog); eyeTo(U, c, fovy, w / h); gl.uniform3f(U.uEye, X, Y, Z); warpTo(U, warp); gl.uniform1i(U.uVeil, 4); gl.uniform1i(U.uLanes, 6); gl.uniform1f(U.uMetre, me); gl.uniform1f(U.uPx, px); gl.uniform3f(U.uVeilK, veil.on ? 1 : 0, veil.on ? scene.store.air.reach / me : 1, 1); gl.uniform3f(U.uAway, P.away > 0 && !P.clear ? P.away : 0, P.awayfrom / me, Math.max(P.awaylen, 0.01) / me); gl.uniform3fv(U.uCol, P.carrgb); gl.uniform3fv(U.uCol2, P.carrgb2); return U; };
      const light = () => { gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE, gl.ZERO, gl.ONE); }, U = use(streamProg), one = q => { gl.uniform1f(U.uPass, q); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, k); };
      gl.uniform1f(U.uGlow, P.carglow); gl.uniform1f(U.uDrawn, slow); gl.disable(gl.BLEND); gl.depthMask(true); one(0); light(); if (P.carglow > 0) { one(2); one(1); } if (slow) { gl.depthMask(true); one(3); }
      if (P.cartrail > 0) { light(); const U = use(wakeProg); gl.uniform2f(U.uTrail, P.cartrail, Math.min(1.3, 0.45 + 0.45 * P.carglow)); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 26, k); }
      if (many && first) { light(); const U = use(sparkProg); gl.uniform4f(U.uTrail, step, P.cartrail, P.carwind, S.clock); gl.uniform4f(U.uDot, P.carsize, 0.55 + 0.45 * P.carglow, 1 / px, Math.max(1.4, h / 900)); gl.drawArraysInstanced(gl.POINTS, 0, many, first); }
      bind(6, null); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, null); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(postVao);
    }
    /* what shines, shining into the haze: of all the scene's lights the ones that matter most from here, those that flicker as they burn now. Worked out a quarter as large as the picture */
    const neon = {vao: null, buf: null, data: null, n: 0};
    function neonOver(P, S, c, w, h, fovy) {
      const G = scene.store.glows; if (!G || !(P.airneon > 0.001) || !veil.on || !floats || P.clear) return;
      const MAX = matchMedia('(pointer:coarse)').matches ? 60 : 130, bare = bareOf(P), L = scene.store.air.along[2], far = 400, wide = P.airglow == null ? 1 : P.airglow, list = [], f = c.look, th = Math.tan(fovy / 2), as = w / h, {r, u} = axesOf(c), side = Math.hypot(th, th * as), cone = 1 / Math.sqrt(1 + side * side), sine = side * cone;
      for (const [G, end] of [[scene.store.glows, scene.store.glows.length], [traffic.glow, traffic.m * 16]]) for (let i = 0; i < end; i += 16) {
        const kind = bare && G !== traffic.glow ? scene.store.kinds[i >> 4] : 0; if (kind && !showsKind(bare, kind)) continue;
        const mz = (G[i + 2] + G[i + 6]) / 2, dz = L * Math.round((c.z - mz) / L), x = (G[i] + G[i + 4]) / 2 - c.x, y = (G[i + 1] + G[i + 5]) / 2 - c.y, z = mz + dz - c.z, d = Math.hypot(x, y, z), R = G[i + 7] * wide + 0.5 * Math.hypot(G[i + 4] - G[i], G[i + 5] - G[i + 1], G[i + 6] - G[i + 2]); if (d > far) continue;
        const on = x * f[0] + y * f[1] + z * f[2], out = Math.sqrt(Math.max(0, d * d - on * on)); if (d > R && (on < -R || out * cone - on * sine > R)) continue;      // (outside the picture)
        const burn = lamps.levels[G[i + 15]] / 255, power = Math.max(G[i + 8], G[i + 9], G[i + 10]) * burn; if (power < 1e-4) continue; list.push([power / Math.max(d - 0.5 * R, 4), i, dz, burn * Math.min(1, (far - d) / 120), R, G]);
      }
      list.sort((a, b) => b[0] - a[0]); const least = list.length > MAX ? list[MAX][0] : 0, n = Math.min(MAX, list.length); if (!n) return; if (!neon.data) neon.data = new Float32Array(MAX * 16); const D = neon.data;
      for (let k = 0; k < n; k++) { const [e, i, dz, burn, R, G] = list[k], o = k * 16, g = burn * (least ? Math.min(1, (e / least - 1) * 2) : 1); D.set(G.subarray(i, i + 16), o); D[o + 2] += dz; D[o + 6] += dz; D[o + 7] = R; if (bare && G !== traffic.glow && scene.store.kinds[i >> 4] > 7) { const q = G[i + 15], y = (P.floatbob || 0) * (Math.sin(S.clock * 0.55 + q * 2.4) + 0.4 * Math.sin(S.clock * 0.93 + q * 4.1)); D[o + 1] += y; D[o + 5] += y; } for (let q = 8; q < 11; q++) D[o + q] *= g; D[o + 15] = G[i + 11]; [D[o + 3], D[o + 11]] = [G[i + 3], 0]; }      // (the last ones on the list fade, so that none pops in)
      if (!neon.vao) { neon.vao = gl.createVertexArray(); neon.buf = gl.createBuffer(); gl.bindVertexArray(neon.vao); gl.bindBuffer(gl.ARRAY_BUFFER, neon.buf); gl.bufferData(gl.ARRAY_BUFFER, D.byteLength, gl.DYNAMIC_DRAW); for (let k = 0; k < 4; k++) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 64, k * 16); gl.vertexAttribDivisor(k, 1); } }
      const {glowProg, glowOut} = neonProgs(), U = glowProg.U, X = glowOut.U, t = T.scene, un = scene.unit; if (!T.neon) T.neon = hotTarget(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 4)), false);
      gl.bindVertexArray(neon.vao); gl.bindBuffer(gl.ARRAY_BUFFER, neon.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, n * 16); gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.neon.fbo); gl.viewport(0, 0, T.neon.w, T.neon.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(glowProg.prog); bind(3, t.rb); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindTexture(gl.TEXTURE_3D, veil.tx[1]);
      eyeTo(U, c, fovy, as); gl.uniform1i(U.uDepth, 3); gl.uniform1i(U.uVeil, 4); gl.uniform2f(U.uRes, T.neon.w, T.neon.h); gl.uniform4f(U.uHow, scene.store.air.reach, P.airpatch, S.clock * P.airdrift, 0.06 / wide); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.bindTexture(gl.TEXTURE_3D, null);
      gl.bindVertexArray(postVao); gl.bindFramebuffer(gl.FRAMEBUFFER, t.flat); gl.viewport(0, 0, w, h); gl.useProgram(glowOut.prog); bind(3, T.neon.tx); bind(4, t.rb); gl.uniform1i(X.uTex, 3); gl.uniform1i(X.uDepth, 4); gl.uniform2f(X.uNF, 0.1 * un, 3000 * un); gl.uniform1f(X.uGain, P.airneon * Math.min(1.5, P.air) * 0.02);
      gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE, gl.ZERO, gl.ONE); draw3(); gl.disable(gl.BLEND); bind(3, null); bind(4, null);
    }
    // where the eye is and how it looks, for a program that follows each pixel's line of sight
    function eyeTo(U, c, fovy, as) {
      const un = scene.unit, th = Math.tan(fovy / 2), {f, r, u} = axesOf(c); gl.uniformMatrix4fv(U.uView, false, viewMatrix(c)); gl.uniformMatrix4fv(U.uProj, false, perspective(fovy, as, 0.1 * un, 3000 * un));
      gl.uniform3f(U.uEye, c.x, c.y, c.z); gl.uniform3fv(U.uF, f); gl.uniform3fv(U.uR, r.map(v => v * th * as)); gl.uniform3fv(U.uU, u.map(v => v * th)); gl.uniform2f(U.uNF, 0.1 * un, 3000 * un);
    }
    // a picture that holds light brighter than white; mips: smaller copies of it too
    function hotTarget(w, h, mips) {
      const tx = gl.createTexture(), fbo = gl.createFramebuffer(); bind(3, tx); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tx, 0); bind(3, null); const t = {tx, fbo, w, h}; T.all.push(t); return t;
    }
    // a grid of light under the road instead of the buildings (Buildings: Grid; grid.js)
    let mapOf = null; const theMap = () => mapOf = mapOf || SplatTide.mapView(gl, {makePass: programs(gl).makePass, draw3, eyeTo});
    let gridOf = null; const gridOn = P => P.bare === 'grid' && !!scene.store.towers && !!SplatTide.gridView && !P.clear, grid = () => gridOf = gridOf || SplatTide.gridView(gl, {makePass: programs(gl).makePass, draw3, bind, eyeTo});
    function gridOver(P, S, c, w, h, fovy) {
      if (!gridOn(P) || !(P.gfshine > 0.001) || !floats) return; const {hotProg} = neonProgs(), t = T.scene; if (!T.tmp) T.tmp = target(w, h); if (!T.hot) T.hot = hotTarget(Math.max(1, w >> 1), Math.max(1, h >> 1), true);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(postVao); for (let i = 0; i < 3; i++) bind(i, null); pass(hotProg, T.hot.fbo, T.hot.w, T.hot.h, t.tx); gl.uniform1i(hotProg.U.uTex, 3); draw3(); bind(5, T.hot.tx); gl.generateMipmap(gl.TEXTURE_2D);
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.tmp.fbo); gl.viewport(0, 0, w, h); bind(3, t.tx); bind(4, t.rb); grid().mirror({P, S, c, fovy, w, h}); for (let i = 3; i < 6; i++) bind(i, null);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.tmp.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.flat); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    /* the wet road: it mirrors the finished picture, haze and all, so whatever moves or flickers does so in it too */
    function roadOver(P, S, c, w, h, fovy) {
      const R = scene.store.road; if (!R || R.slab && !hallFloor(P) || !(P.wet > 0.001) || !floats || P.clear) return; const {hotProg, roadProg} = neonProgs(), t = T.scene, U = roadProg.U;
      if (!scene.roadTex) { scene.roadTex = gl.createTexture(); bind(3, scene.roadTex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, R.n, 3, 0, gl.RGBA, gl.FLOAT, R.data); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
      if (!T.tmp) T.tmp = target(w, h); if (!T.hot) T.hot = hotTarget(Math.max(1, w >> 1), Math.max(1, h >> 1), true);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(postVao); for (let i = 0; i < 3; i++) bind(i, null);
      pass(hotProg, T.hot.fbo, T.hot.w, T.hot.h, t.tx); gl.uniform1i(hotProg.U.uTex, 3); draw3(); bind(5, T.hot.tx); gl.generateMipmap(gl.TEXTURE_2D);
      pass(roadProg, T.tmp.fbo, w, h, t.tx, t.rb); bind(6, scene.roadTex); eyeTo(U, c, fovy, w / h); gl.uniform1i(U.uTex, 3); gl.uniform1i(U.uDepth, 4); gl.uniform1i(U.uHot, 5); gl.uniform1i(U.uRoad, 6);
      gl.uniform4f(U.uWetA, P.wet, P.puddles, P.wetstreak, P.wetshine); gl.uniform4f(U.uWetB, P.rain, P.rainsize, P.wetdark, R.smooth || 0); gl.uniform3f(U.uLevel, R.low || 0, R.edge || 0, 0); gl.uniform4f(U.uSize, R.n, R.half, scene.store.air.reach, R.clear || 0); gl.uniform1f(U.uTime, S.clock); warpTo(U, warpOf(scene, P, c)); draw3(); for (let i = 3; i < 7; i++) bind(i, null);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.tmp.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.flat); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    function ensureTargets(w, h, echo, P) {
      if (T.w !== w || T.h !== h) { drop(); T.w = w; T.h = h; T.i = T.ei = T.mi = 0; T.scene = target(w, h, true); T.acc = [target(w, h), target(w, h)]; T.fresh = true; }
      if (echo && !T.echo) { T.echo = [target(w, h), target(w, h)]; T.fresh = true; }
      if (P.mosh > 0.001 && !T.mosh) { T.mosh = [target(w, h), target(w, h)]; T.moshNew = true; }
      if (P.wet > 0.001 && !scene.store.road && !T.mirror) { T.mirror = target(Math.max(1, w >> 1), Math.max(1, h >> 1), true); bind(3, T.mirror.tx); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); bind(3, null); }
      if (softOf(P) && !T.soft) {      // two pictures to add points up in, with room for thousands on one spot
        const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        const tx = [0, 1].map(i => { const t = gl.createTexture(); bind(3, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
          for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); return t; });
        gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); bind(3, null); T.soft = {fbo, tx};
      }
      if ((P.sort > 0.001 || softLand(P)) && !T.tmp) T.tmp = target(w, h);
      if (P.air > 0.001 && scene.store.air && !scene.store.air.mist && !T.haze) T.haze = target(Math.max(1, w >> 1), Math.max(1, h >> 1));
      if (P.prism > 0.001 && !T.split) T.split = [target(w, h), target(Math.max(1, w >> 1), Math.max(1, h >> 1)), target(Math.max(1, w >> 1), Math.max(1, h >> 1))];
      // never more than 320 high, so a glow is as wide in a 4K render as on the screen
      if ((P.bloom > 0.001 || P.hal > 0.001 || P.streak > 0.001) && !T.small) { const k = Math.min(.25, 320 / Math.min(w, h)), a = Math.max(1, Math.round(w * k)), b = Math.max(1, Math.round(h * k)); T.small = [0, 1, 2, 3].map(() => target(a, b)); }
      if (P.glowwide > 0.001 && P.bloom > 0.001 && !T.wide) { const k = 90 / Math.min(w, h), a = Math.max(1, Math.round(w * k)), b = Math.max(1, Math.round(h * k)); T.wide = [0, 1].map(() => target(a, b)); }
    }
    // how the picture moved since the last frame, for the datamosh: sideways and up-down shift, and zoom from travel
    function trackCamera(c, focal, w, h, un) {
      const M = T.move, L = T.fresh ? null : M.last, f = c.look, lim = v => Math.max(-0.2, Math.min(0.2, v));
      M.sx = M.sy = M.zoom = 0;
      if (L) {
        const pitch = c.turnY == null ? c.pitch : c.turnY; let dy = (c.turnX == null ? c.yaw : c.turnX) - L.yaw; if (c.level !== L.level) { L.x = c.x; L.y = c.y; L.z = c.z; } dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        const x = c.x - L.x, y = c.y - L.y, z = c.z - L.z, fwd = x * f[0] + y * f[1] + z * f[2], side = c.right ? x * c.right[0] + y * c.right[1] + z * c.right[2] : -x * f[2] + z * f[0];
        M.sx = lim((-dy - side / (8 * un)) * focal / w); M.sy = lim(-(pitch - L.pitch) * focal / h); M.zoom = lim(fwd / (7 * un));
      }
      M.last = {x: c.x, y: c.y, z: c.z, level: c.level, yaw: c.turnX == null ? c.yaw : c.turnX, pitch: c.turnY == null ? c.pitch : c.turnY};
    }
    /* the slow shutter (P.shutter: seconds it stays open). Gives the picture to go on with: the one it was given (cur) while it is off. P.shutway: 'flow' = the last moments, the older the
       fainter; 'shots' = one finished picture after another; 'build' = each picture as it fills up */
    function exposed(cur, w, h, P, S) {
      const un = scene.unit, {c, V, PR} = last;
      if (!(P.shutter > 0.001) || !floats) { if (T.film) { for (const t of T.film.all) { gl.deleteTexture(t.tx); gl.deleteFramebuffer(t.fbo); } T.film = null; } return cur; }
      if (!T.film) {
        const film = T.film = {all: [], i: 0, sum: 0, was: null, no: null, key: '', fine: true, ready: false}, small = matchMedia('(pointer:coarse)').matches;
        const make = (w, h, kind) => { const tx = gl.createTexture(), fbo = gl.createFramebuffer(), [inner, type] = kind === 'fine' ? [gl.RGBA32F, gl.FLOAT] : kind === 'half' ? [gl.RGBA16F, gl.HALF_FLOAT] : [gl.RGBA8, gl.UNSIGNED_BYTE], smooth = kind === 'fine' ? gl.NEAREST : gl.LINEAR; bind(3, tx); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, gl.RGBA, type, null);
          for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, smooth], [gl.TEXTURE_MAG_FILTER, smooth], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tx, 0); bind(3, null); const t = {tx, fbo, w, h}; film.all.push(t); return t; };
        const sums = () => { const kind = film.fine ? 'fine' : 'half'; return [make(w, h, kind), make(w, h, kind), make(w, h, kind)]; };
        film.fine = !small; film.a = sums(); if (film.fine && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { for (const t of film.all) { gl.deleteTexture(t.tx); gl.deleteFramebuffer(t.fbo); } film.all = []; film.fine = false; film.a = sums(); }
        const cell = Math.max(8, Math.round(Math.min(w, h) / 40)); film.swift = [0, 1].map(() => make(Math.max(1, Math.ceil(w / cell)), Math.max(1, Math.ceil(h / cell)), 'half')); film.out = make(w, h, 'plain');
      }
      const film = T.film, hot = 1 - Math.pow(10, -2.6 * Math.pow(P.shutlight, 2.2)), rolling = P.shutway === 'flow', no = rolling ? 'flow' : Math.floor(S.clock / P.shutter + 1e-4); let dt = S.dt || 0, first = T.fresh;
      // while everything stands still (Pause) the picture stays as it was caught; a look round or a changed setting shows
      const still = film.clock === S.clock, seen = still ? Object.keys(P).map(k => String(P[k])).join('|') + V.join() : ''; const held = still && !first && (film.key === '' || film.key === seen); film.key = seen; film.clock = S.clock;
      if (still && !held) { film.sum = 0; dt = dt || 1 / 60; }
      if (hot !== film.hot) { first = true; film.hot = hot; }      // (the sums are kept in that measure)
      if (first) { film.sum = 0; film.ready = false; film.was = null; }
      else if (no !== film.no && !still) {      // the shutter closes on one picture and opens for the next
        if (!rolling && film.sum > 0 && film.no !== 'flow') { [film.a[2], film.a[film.i]] = [film.a[film.i], film.a[2]]; film.ready = true; } film.sum = 0; if (P.shutzoom || P.shutturn) film.was = null;
      }
      film.no = no; if (rolling) film.ready = false;
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(postVao); for (let i = 0; i < 7; i++) bind(i, null);
      if (!held) {
        const {f, r, u} = axesOf(c), th = Math.tan(last.fovy / 2), as = w / h, L = film.was, VP = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) VP[i * 4 + j] += PR[k * 4 + j] * V[i * 4 + k];
        // (gone round to the start again, or onto another street: that leap is no movement)
        const leap = !L || L.level !== c.level || Math.hypot(c.x - L.x, c.y - L.y, c.z - L.z) > 20 * un, was = leap ? VP : L.VP, deep = P.mode === 1 || scene.bed || scene.store.crisp > 2, over = c.ground != null && c.y > c.ground ? c.y - c.ground : 1.6 * un, warp = warpOf(scene, P, c), bow = warp && [warp.curl, warp.wind, warp.high, warp.z], bowWas = leap || !L.bow ? bow : L.bow;
        const vel = U => { warpTo(U, warp); if (bow) gl.uniform4fv(U.uWarpWas, bowWas); gl.uniform1i(U.uDepth, 5); gl.uniformMatrix4fv(U.uWas, false, was); gl.uniform3f(U.uEye, c.x, c.y, c.z); gl.uniform3fv(U.uF, f); gl.uniform3fv(U.uR, r.map(v => v * th * as)); gl.uniform3fv(U.uU, u.map(v => v * th)); gl.uniform4f(U.uNF, 0.1 * un, 3000 * un, deep ? 1 : 0, over); };
        const [a, b] = film.swift; pass(swiftProg, a.fbo, a.w, a.h, null); bind(5, T.scene.rb); vel(swiftProg.U); gl.uniform2f(swiftProg.U.uCell, 1 / a.w, 1 / a.h); draw3();
        pass(reachProg, b.fbo, b.w, b.h, a.tx); gl.uniform1i(reachProg.U.uTex, 3); gl.uniform2f(reachProg.U.uCell, 1 / a.w, 1 / a.h); draw3();
        // in 'flow' the past fades by half in about a third of the time the shutter is open
        dt = Math.max(dt, 1e-4); film.sum = (rolling ? film.sum * Math.exp(-dt * 2 / P.shutter) : film.sum) + dt;
        const U = openProg.U, to = film.a[1 - film.i], from = film.a[film.i]; pass(openProg, to.fbo, w, h, cur.tx, from.tx); bind(6, b.tx); vel(U); gl.uniform1i(U.uTex, 3); gl.uniform1i(U.uPrev, 4); gl.uniform1i(U.uSwift, 6); gl.uniform1f(U.uHot, hot);
        gl.uniform1f(U.uK, Math.min(1, dt / film.sum)); gl.uniform1f(U.uSeed, Math.round(S.clock * 60) % 64); gl.uniform1f(U.uGrit, film.fine ? 0 : 1 / 1024); gl.uniform2f(U.uRes, w, h); draw3(); film.i = 1 - film.i; bind(5, null); bind(6, null); bind(4, null);
        film.was = {VP, bow, x: c.x, y: c.y, z: c.z, level: c.level};
      }
      const U = shutProg.U; pass(shutProg, film.out.fbo, w, h, P.shutway === 'shots' && film.ready ? film.a[2].tx : film.a[film.i].tx, cur.tx);
      gl.uniform1i(U.uTex, 3); gl.uniform1i(U.uNow, 4); gl.uniform1f(U.uHot, hot); gl.uniform1f(U.uFlash, P.shutflash); gl.uniform1f(U.uGain, P.shutgain); draw3(); bind(3, null); bind(4, null);
      return film.out;
    }
    // what the camera does while the shutter is open: a hand that is not quite steady, a pull on the zoom, a turn. ph: how far into the exposure, from -0.5 to 0.5
    function openCamera(P, S) {
      const t = S.clock, q = t / P.shutter, ph = P.shutway === 'flow' ? 0.5 * Math.sin(Math.PI * q) : q + 1e-4 - Math.floor(q + 1e-4) - 0.5, k = P.shuthand * Math.PI / 180, w = (a, b, c) => Math.sin(t * 5.3 + a) + 0.6 * Math.sin(t * 11.9 + b) + 0.35 * Math.sin(t * 23.7 + c);
      return {yaw: k * w(0, 2.1, 4.4), pitch: k * 0.8 * w(1.7, 5.2, 0.6), roll: k * 0.5 * w(3.9, 0.8, 2.7) + P.shutturn * Math.PI / 180 * ph, zoom: Math.exp(-P.shutzoom * ph)};
    }
    function pass(p, dst, w, h, texA, texB) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst); gl.viewport(0, 0, w, h); gl.useProgram(p.prog);
      bind(3, texA); if (texB) bind(4, texB);
    }
    const draw3 = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
    function postProcess(out, w, h, P, S) {
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(postVao);
      const un = scene.unit, echo = P.mode === 1 && P.echo > 0.001 ? P.echo : 0, dt = S.dt || 1 / 60,      // only Points write depth
        hazy = P.away > 0 && !P.clear ? Math.min(0.98, Math.max(...P.awayrgb) + 0.02) : 0;      // (what everything fades into must never count as bright)
      for (let i = 0; i < 3; i++) bind(i, null);
      if (echo) {      // keep a copy of the scene that follows it with a delay
        const es = T.echo[T.ei], ed = T.echo[1 - T.ei]; T.ei = 1 - T.ei;
        pass(lagProg, ed.fbo, w, h, T.scene.tx, es.tx);
        gl.uniform1i(lagProg.U.uTex, 3); gl.uniform1i(lagProg.U.uPrev, 4); gl.uniform1f(lagProg.U.uK, T.fresh ? 1 : 1 - Math.exp(-S.dt / 0.9));
        draw3();
      }
      const src = T.acc[T.i], dst = T.acc[1 - T.i]; T.i = 1 - T.i;
      bind(5, null); bind(6, null);
      pass(trailProg, dst.fbo, w, h, T.scene.tx, src.tx);
      if (echo) { bind(5, T.echo[T.ei].tx); bind(6, T.scene.rb); }
      gl.uniform1i(trailProg.U.uScene, 3); gl.uniform1i(trailProg.U.uPrev, 4); gl.uniform1i(trailProg.U.uEchoTex, 5); gl.uniform1i(trailProg.U.uDepth, 6);
      gl.uniform1f(trailProg.U.uDecay, P.trail > 0.001 && !T.fresh ? Math.pow(P.trail, dt * 60) : 0);
      gl.uniform1f(trailProg.U.uShift, 0.0015 * dt * 60);
      gl.uniform1f(trailProg.U.uEcho, echo); gl.uniform1f(trailProg.U.uNear, 0.1 * un); gl.uniform1f(trailProg.U.uFar, 3000 * un);
      gl.uniform1f(trailProg.U.uEchoA, 5 * un); gl.uniform1f(trailProg.U.uEchoB, 22 * un);
      draw3();
      bind(4, null);
      const frameNo = Math.round(S.clock * 60), lum = scene.lum || 0.2, px = Math.max(1, Math.min(w, h) / 1400);      // (numbered by the clock, so a moment always looks the same)
      let cur = dst;
      // datamosh: how long a block is held before it is drawn afresh. It follows how fast the picture is moving, or stays on, or comes with a hit
      if (P.mosh > 0.001) {
        const ms = T.mosh[T.mi], md = T.mosh[1 - T.mi], M = T.move, U = moshProg.U; T.mi = 1 - T.mi;
        const mag = (Math.hypot(M.sx, M.sy) + Math.abs(M.zoom) * 2 / 3) / dt;
        const on = P.moshwhen === 'always' ? 1 : P.moshwhen === 'hit' ? S.moshed : Math.max(S.moshed, Math.min(1, mag * 1.6 * P.moshsens)), stay = P.mosh * P.mosh * 1.6 * on;      // seconds
        pass(moshProg, md.fbo, w, h, cur.tx, ms.tx);
        gl.uniform1i(U.uTex, 3); gl.uniform1i(U.uPrev, 4); gl.uniform2f(U.uRes, w, h); gl.uniform2f(U.uShiftUv, M.sx, M.sy); gl.uniform1f(U.uZoom, M.zoom);
        gl.uniform1f(U.uKeep, T.fresh || T.moshNew ? 0 : stay > 1e-3 ? Math.min(0.99, Math.exp(-dt / stay)) : 0); gl.uniform1f(U.uPull, 0.12 * P.moshpull * on * dt);
        gl.uniform1f(U.uBlock, Math.max(8, Math.round((S.ref || h) / 54))); gl.uniform1f(U.uSeed, frameNo % 1000);
        draw3(); bind(4, null); cur = md; T.moshNew = false;
      } else T.moshNew = true;
      cur = exposed(cur, w, h, P, S);
      if (P.sort > 0.001) {
        const U = sortProg.U; pass(sortProg, T.tmp.fbo, w, h, cur.tx);
        gl.uniform1i(U.uTex, 3); gl.uniform1f(U.uCols, w / 2 / px); gl.uniform1f(U.uAmt, P.sort); gl.uniform1f(U.uLo, Math.max(0.55, Math.min(0.97, 0.55 + (lum - 0.15) * 2), hazy));
        draw3(); cur = T.tmp;
      }
      if (P.prism > 0.001) {      // the splitter filter, before the glow, so that the doubled lights glow too
        const [whole, g1, g2] = T.split, G = ghostProg.U, asp = w / h, ref = S.ref || h, t = S.clock, mv = P.prismmove;
        const ang = (P.prismdir + mv * (7 * Math.sin(t * 0.47) + 4 * Math.sin(t * 1.13 + 2))) * Math.PI / 180, off = P.prismoff * ref / h * (1 + mv * (0.22 * Math.sin(t * 0.61 + 1) + 0.1 * Math.sin(t * 1.37)));
        const glass = GLASSES[P.prismkind];
        if (glass) {      // the sliders say how much of each glass's own measure: 1 = as it is meant to look
          const fit = Math.min(1, asp * 1.1), breathe = 1 + mv * 0.05 * Math.sin(t * 0.61 + 1), sway = mv * 0.012, shape = {round: 0, square: 1, along: 2, across: 3}[P.prismshape] ?? glass.shape;
          const common = U => { gl.uniform1i(U.uTex, 3); gl.uniform1f(U.uAng, ang); gl.uniform1f(U.uAsp, asp); gl.uniform1f(U.uAmt, P.prism); gl.uniform1f(U.uClear, P.prismclear * 0.6 * fit); gl.uniform1f(U.uEdge, glass.edge * P.prismedge * fit); gl.uniform1f(U.uShape, shape);
            gl.uniform2f(U.uMid, P.prismx * asp / 2 + sway * Math.sin(t * 0.43), P.prismy / 2 + sway * Math.sin(t * 0.59 + 1)); };
          const L = lensProg.U; pass(lensProg, whole.fbo, w, h, cur.tx); common(L);
          gl.uniform1f(L.uKind, glass.kind); gl.uniform1f(L.uN, glass.kind === 3 ? P.prismrep : P.prismn2); gl.uniform1f(L.uLen, glass.bend * P.prismbend * breathe * fit); gl.uniform1f(L.uBlur, glass.blur * P.prismblur * fit);
          gl.uniform1f(L.uSpec, P.prismfringe * glass.spec); gl.uniform1f(L.uTurn, P.prismswirl * Math.PI / 180 * breathe); gl.uniform1f(L.uRib, P.prismrib); draw3(); cur = whole;
          const R = glass.soft * P.prismfocus * fit;
          if (R > 0.0004) { if (!T.lens) T.lens = target(w, h); pass(lensSoft, T.lens.fbo, w, h, cur.tx); common(lensSoft.U); gl.uniform1f(lensSoft.U.uR, R); draw3(); cur = T.lens; }
        } else {
        pass(ghostProg, g1.fbo, g1.w, g1.h, cur.tx);
        gl.uniform1i(G.uTex, 3); gl.uniform1f(G.uN, P.prismn); gl.uniform1f(G.uAng, ang); gl.uniform1f(G.uOff, off); gl.uniform1f(G.uFringe, P.prismfringe * 0.028 * ref / h); gl.uniform1f(G.uTurn, P.prismturn * Math.PI / 180); gl.uniform1f(G.uAsp, asp); gl.uniform1f(G.uZoom, 1 / P.prismsize);
        draw3();
        const soft = P.prismsoft * ref / 1080 / 2;      // (this picture is half as large)
        if (soft > 0.05) for (const k of [0.42, 0.18]) for (const [from, to, x, y] of [[g1, g2, 1, 0], [g2, g1, 0, 1]]) {
          pass(blurProg, to.fbo, to.w, to.h, from.tx); gl.uniform1i(blurProg.U.uTex, 3); gl.uniform2f(blurProg.U.uDir, x * soft * k / to.w, y * soft * k / to.h); draw3();
        }
        const X = splitProg.U; pass(splitProg, whole.fbo, w, h, cur.tx, g1.tx);
        gl.uniform1i(X.uTex, 3); gl.uniform1i(X.uGhost, 4); gl.uniform1f(X.uAmt, P.prism); gl.uniform1f(X.uWhere, P.prismwhere === 'edges' ? 2 : P.prismwhere === 'side' ? 1 : 0); gl.uniform1f(X.uAng, ang); gl.uniform1f(X.uAsp, asp);
        draw3(); bind(4, null); cur = whole; }
      }
      const glow = P.bloom > 0.001 || P.hal > 0.001, streak = P.streak > 0.001, wide = P.bloom > 0.001 && P.glowwide > 0.001; let streaks = null;
      if (glow || streak) {
        const [b1, b2, s1, s2] = T.small, blur = (from, to, x, y) => { pass(blurProg, to.fbo, to.w, to.h, from.tx); gl.uniform1i(blurProg.U.uTex, 3); gl.uniform2f(blurProg.U.uDir, x / to.w, y / to.h); draw3(); };
        pass(brightProg, b1.fbo, b1.w, b1.h, cur.tx);
        gl.uniform1i(brightProg.U.uTex, 3); gl.uniform2f(brightProg.U.uPx, 0.25 / b1.w, 0.25 / b1.h);
        // what counts as bright enough to glow rises with the scene's own brightness: neon in the dark glows, a daylit sky does not
        gl.uniform1f(brightProg.U.uLo, Math.max(0.45, Math.min(0.95, 0.45 + (lum - 0.15) * 2.4), hazy));
        draw3();
        if (streak) { blur(b1, s1, 2, 0); blur(s1, s2, 6, 0); blur(s2, s1, 16, 0); streaks = s1; }      // smeared sideways only, wider each pass
        if (glow) for (const k of [1, 2.2]) { blur(b1, b2, k, 0); blur(b2, b1, 0, k); }
        if (wide) { const [w1, w2] = T.wide; blur(b1, w1, .5, .5); for (const k of [1, 2, 4]) { blur(w1, w2, k, 0); blur(w2, w1, 0, k); } }
      }
      pass(finalProg, out, w, h, cur.tx);
      bind(4, glow ? T.small[0].tx : null); bind(5, streaks ? streaks.tx : null); bind(6, wide ? T.wide[0].tx : null);
      const F = finalProg.U, tone = TONES[Math.max(0, Math.min(TONES.length - 1, P.tone | 0))], ease = Math.max(0.12, Math.min(1, Math.pow(0.2 / Math.max(lum, 0.01), 1.5)));      // bright scenes get less glow
      gl.uniform1i(F.uTex, 3); gl.uniform1i(F.uGlowTex, 4); gl.uniform1i(F.uStreakTex, 5); gl.uniform1i(F.uWideTex, 6); gl.uniform1f(F.uWide, wide ? P.glowwide * P.bloom * ease : 0); gl.uniform2f(F.uRes, w, h);
      gl.uniform1f(F.uAmt, glow ? P.bloom * ease : 0); gl.uniform1f(F.uHal, glow ? P.hal * ease : 0); gl.uniform1f(F.uStreak, streak ? P.streak * ease : 0);
      gl.uniform1f(F.uChroma, P.chroma); gl.uniform1f(F.uBend, P.bend); gl.uniform1f(F.uGrain, P.grain); gl.uniform1f(F.uGrade, P.grade); gl.uniform1f(F.uSeed, frameNo % 100); gl.uniform1f(F.uDot, px);
      gl.uniform3fv(F.uToneA, tone[0]); gl.uniform3fv(F.uToneB, tone[1]); gl.uniform3fv(F.uToneC, tone[2]);
      gl.uniform1i(F.uDepth, 6); gl.uniform1f(F.uTherm, P.therm);
      if (P.therm > 0) {
        const own = P.thermpal === 'own', H = own ? [[0, 0, 0], ...P.pal] : HEAT[P.thermpal] || HEAT.iron, deep = P.mode === 1;
        if (deep) bind(6, T.scene.rb);
        gl.uniform1f(F.uHas, deep ? 1 : 0); gl.uniform1f(F.uNear, 0.1 * un); gl.uniform1f(F.uFar, 3000 * un); gl.uniform1f(F.uUnit, un);
        gl.uniform1f(F.uSoftPx, P.thermsoft * (S.ref || h) / 1080); gl.uniform4f(F.uThermB, P.thermsens, P.thermlevel, P.thermedge, P.thermsteps); gl.uniform3fv(F.uHeat, H.flat());
        gl.uniform2f(F.uThermK, P.thermfrom === 'near' ? 1 : P.thermfrom === 'colour' ? 2 : 0, Math.max(0.06, Math.min(0.5, lum)));
      }
      draw3();
      for (let i = 3; i < 7; i++) bind(i, null);
      T.fresh = false;
    }
    /* the haze laid over a picture of the scene (t). In the floor's mirror the eye is under the floor, looking up */
    let airTex = null, airOf = null;
    function airUp(A) {
      if (airOf === A) { airFlicker(A); return; } airLit = null; if (!airTex) airTex = gl.createTexture(); airOf = A;
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, airTex); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, A.nx, A.ny, A.nz, 0, gl.RGBA, gl.FLOAT, A.data);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE);
    }
    /* the air each flickering sign lights goes dark and bright with it: only those cells are worked out anew, and only the slices they lie in are sent again */
    let airLit = null;
    function airFlicker(A) {
      if (!A.who || !lamps.on && !airLit) return; const {nx, ny, nz, data, who} = A;
      if (!airLit) { const cells = []; for (let i = 0; i < who.length; i += 4) if (who[i + 1] + who[i + 3] > 4) cells.push(i); airLit = {cells: Uint32Array.from(cells), half: Uint16Array.from(data, toHalf), was: new Uint8Array(256).fill(255)}; }
      const {cells, half, was} = airLit, now = lamps.levels, moved = new Uint8Array(256); let any = false, lo = Infinity, hi = -1;
      for (let i = 1; i < 256; i++) if (Math.abs(now[i] - was[i]) > (now[i] === 255 ? 0 : 9)) { moved[i] = 1; was[i] = now[i]; any = true; } if (!any) return;
      for (const i of cells) if (moved[who[i]] || moved[who[i + 2]]) { const k = Math.max(0, 1 - (who[i + 1] * (255 - was[who[i]]) + who[i + 3] * (255 - was[who[i + 2]])) / 65025); for (let c = 0; c < 3; c++) half[i + c] = toHalf(data[i + c] * k); if (i < lo) lo = i; hi = i; }
      if (hi < 0) return; const slice = nx * ny * 4, from = Math.floor(lo / slice), many = Math.floor(hi / slice) + 1 - from;
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, airTex); gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, from, nx, ny, many, gl.RGBA, gl.HALF_FLOAT, half, from * slice);
    }
    // the fog of a scene that has it, as it lies before the camera now
    const veil = {tx: null, fbos: null, w: 0, h: 0, n: 0, on: false};
    const wallsEnd = P => P.air > 0.4 ? scene.store.wallsEnd || 200 : 1e5;      // (how far a city of walls is drawn: as far as its fog lets anything through)
    const foggy = P => !!(scene.store.air && scene.store.air.mist && P.air > 0.001);
    function veilPass(P, S, c, fovy, aspect) {
      veil.on = foggy(P); if (!veil.on) return; const A = scene.store.air; airUp(A);
      const small = matchMedia('(pointer:coarse)').matches, area = small ? 8000 : 20000, n = small ? 40 : 60, w = Math.max(16, Math.round(Math.sqrt(area * aspect) / 8) * 8), h = Math.max(16, Math.round(Math.sqrt(area / aspect) / 8) * 8);
      if (veil.w !== w || veil.h !== h || !veil.tx) {
        veilDrop(); const half = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'); Object.assign(veil, {w, h, n});
        veil.tx = [0, 1].map(() => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, t); gl.texStorage3D(gl.TEXTURE_3D, 1, half ? gl.RGBA16F : gl.RGBA8, w, h, n);
          for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE); return t; });
        veil.fbos = veil.tx.map(t => Array.from({length: n}, (_, k) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, k); return f; }));
      }
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(postVao); gl.viewport(0, 0, w, h);
      const f = c.look, th = Math.tan(fovy / 2), {r, u} = axesOf(c), aw = th * aspect, U = fogProg.U, X = fogSum.U;
      gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_3D, null); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, airTex); gl.useProgram(fogProg.prog); gl.uniform1i(U.uAir, 4);
      gl.uniform3f(U.uEye, c.x, c.y, c.z); gl.uniform3f(U.uFwd, ...f); gl.uniform3fv(U.uRight, r.map(v => v * aw)); gl.uniform3fv(U.uUp, u.map(v => v * th));
      gl.uniform3f(U.uAlong, ...A.along); gl.uniform3f(U.uLo, A.x, A.y, A.z); gl.uniform3f(U.uSize, A.nx * A.sx, A.ny * A.sy, A.nz * A.sz); gl.uniform4f(U.uHow, P.air, P.airpatch, S.clock * P.airdrift, A.reach); gl.uniform4f(U.uLook, A.near == null ? 0.1 : A.near, A.own || 0, 0, 0); warpTo(U, warpOf(scene, P, c));
      for (let k = 0; k < n; k++) { gl.bindFramebuffer(gl.FRAMEBUFFER, veil.fbos[0][k]); gl.uniform1f(U.uS, k / n); draw3(); }
      gl.bindTexture(gl.TEXTURE_3D, veil.tx[0]); gl.useProgram(fogSum.prog); gl.uniform1i(X.uAir, 4); gl.uniform1f(X.uN, n); gl.uniform1f(X.uReachM, A.reach);
      for (let k = 0; k < n; k++) { gl.bindFramebuffer(gl.FRAMEBUFFER, veil.fbos[1][k]); gl.uniform1f(X.uK, k); draw3(); }
      gl.bindTexture(gl.TEXTURE_3D, null); gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_3D, veil.tx[1]);
    }
    function veilDrop() { if (veil.tx) { veil.tx.forEach(t => gl.deleteTexture(t)); veil.fbos.flat().forEach(f => gl.deleteFramebuffer(f)); veil.tx = null; } }
    // full splats in a scene with a sun carry the haze before them themselves (SH_VS)
    const misty = P => P.mode !== 1 && scene.store.sun && scene.store.air && P.air > 0.001;
    // the colour of the haze: what the scene's own is multiplied with (0), or one of your choice, as bright as the scene's own is there (1)
    const airTint = P => P.aircol === 'pick' ? [...P.airrgb.map(v => Math.pow(v, scene.store.air.day ? 1 : 1.47) * 1.15), 1] : [...(scene.sunCol || [1, 1, 1]), 0];
    /* where the sun stands and how it shines, for a scene that lets it be moved (sunh: degrees up, sunpow: how strong); for any other its own sun, as it was made. The lower it is, the
       longer its light's way through the air, which takes out the blue first and then the green. The picture's exposure follows the height, as an eye would, but not the strength */
    const within = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    function sunNow(P) {
      const L = scene.store.lit; if (!L) return {to: scene.store.sun, glare: 1};
      const deg = Math.max(0.5, P.sunh == null ? L.el : P.sunh), p = P.sunpow == null ? 1 : P.sunpow, el = deg * Math.PI / 180, az = L.az * Math.PI / 180, up = Math.sin(el), up0 = Math.sin(L.el * Math.PI / 180), air = e => Math.min(10, 1 / (Math.sin(e * Math.PI / 180) + 0.15 * Math.pow(e + 3.885, -1.253))), more = air(deg) - air(L.el);
      const W = 1 - within(L.el, 38, deg), R = within(L.el, 2, deg) , day = Math.min(1.35, 0.16 + 0.84 * Math.pow(p, 0.6)), tint = [0, 1, 2].map(i => (1 + ([0.88, 1.02, 1.25][i] - 1) * (1 - W)) * (1 + ([1, 0.9, 0.9][i] - 1) * R)), k = (0.2 + 0.8 * p) * Math.pow((up + 0.1) / (up0 + 0.1), up > up0 ? 0.35 : 0.5);
      scene.sunCol = [0.95, 1.4, 1.6].map((v, i) => (1 + (v - 1) * (1 - W)) * (1 + ([1, 0.85, 0.8][i] - 1) * R) * day);
      return {to: [Math.sin(az) * Math.cos(el), up, -Math.cos(az) * Math.cos(el)], steep: Math.tan(el), glare: Math.min(1.5, Math.sqrt(p)), light: L.sunny.map((v, i) => v * p * Math.exp(-[0.03, 0.16, 0.32][i] * more)), rest: tint.map(v => v * k), exp: L.expo * Math.pow((up0 + 0.35) / (up + 0.35), up > up0 ? 1 : 0.8), W, R, day};
    }
    let sun = null;
    // its sky, painted anew when the sun or the haze's colour has changed
    function skyOf(P) {
      const k = scene.skyParts; if (!k || !sun.light) return; const pick = P.aircol === 'pick', hz = pick ? P.airrgb : [0, 0, 0], key = [...sun.to, sun.day, pick, ...hz].join(); if (k.key === key) return; k.key = key;
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.colorMask(true, true, true, true); gl.bindVertexArray(postVao); for (let i = 0; i < 3; i++) bind(i, null); pass(skyMake, k.fbo, k.w, k.h, k.tex); const U = skyMake.U; gl.uniform1i(U.uParts, 3); gl.uniform3fv(U.uSunTo, sun.to); gl.uniform3fv(U.uPick, hz); gl.uniform4f(U.uWay, sun.W, sun.R, sun.day, pick ? 1 : 0); draw3(); bind(3, null);
      scene.bg = (pick ? hz : scene.store.skyPic.low.map((v, i) => ([0.76, 0.79, 0.81][i] * (1 - sun.W) + v * sun.W) * (1 + ([1, 0.86, 0.82][i] - 1) * sun.R))).map(v => Math.min(1, v * sun.day));
    }
    // the warp for the shaders. over: turned over at this height, for the picture in the floor
    function warpTo(U, w, over) {
      gl.uniform4f(U.uWarpTo, w ? 1 : 0, w ? w.reach : 0, w ? w.fade : 1, w && over != null ? 1 : 0); if (!w) return;
      gl.uniform4f(U.uWarp, w.curl, w.wind, w.high, w.z); gl.uniform2f(U.uWarpTurn, w.up, w.side); gl.uniform1f(U.uWarpY, over || 0);
    }
    function hazeOver(t, P, S, c, fovy, aspect, low) {
      const A = scene.store.air; if (!A || A.mist || !(P.air > 0.001)) return;
      airUp(A);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(postVao); for (let i = 0; i < 3; i++) bind(i, null);
      const {f, r, u} = axesOf(c), th = Math.tan(fovy / 2), warp = warpOf(scene, P, c), m = low === null || warp ? 1 : -1, U = airProg.U, aw = th * aspect, w = t.w >> 1 || 1, h = t.h >> 1 || 1, solid = P.mode === 1;
      pass(airProg, T.haze.fbo, w, h, solid ? t.rb : null); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, airTex); gl.uniform1i(U.uDepth, 3); gl.uniform1i(U.uAir, 4); bind(5, A.open ? scene.skyPic : null); gl.uniform1i(U.uSky, 5);
      gl.uniform3f(U.uEye, c.x, m > 0 ? c.y : 2 * low - c.y, c.z); gl.uniform3f(U.uFwd, f[0], m * f[1], f[2]); gl.uniform3f(U.uRight, r[0] * aw, m * r[1] * aw, r[2] * aw); gl.uniform3f(U.uUp, u[0] * th, m * u[1] * th, u[2] * th);
      gl.uniform4f(U.uOut, ...(A.out || [0, 0, 0]), A.out ? 1 : 0); warpTo(U, warp, low);
      if (A.out && !warp) { const at = [A.x, A.y, A.z], size = [A.nx * A.sx, A.ny * A.sy, A.nz * A.sz], M = new Float32Array(64); scene.bend.level(c.level).copies.forEach((q, k) => { const b = scene.bend.back(q.m); for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) M[k * 16 + j * 4 + i] = b.R[i * 3 + j] / size[i]; M[k * 16 + 12 + i] = (b.t[i] - at[i]) / size[i]; } M[k * 16 + 15] = 1; }); gl.uniformMatrix4fv(U.uCell, false, M); }
      else gl.uniform3f(U.uAlong, ...A.along); gl.uniform3f(U.uLo, A.x, A.y, A.z); gl.uniform3f(U.uSize, A.nx * A.sx, A.ny * A.sy, A.nz * A.sz); gl.uniform4f(U.uHow, P.air, P.airpatch, 0.042, 0.016);
      gl.uniform2f(U.uNF, 0.1 * scene.unit, 3000 * scene.unit); gl.uniform1f(U.uClock, S.clock * P.airdrift); gl.uniform1f(U.uFloorY, low === null ? -99 : low); gl.uniform1f(U.uSolid, solid ? 1 : 0); gl.uniform1f(U.uReachM, A.reach || 46); gl.uniform1f(U.uDay, A.day ? 1 : 0); gl.uniform1f(U.uOpen, A.open ? 1 : 0); gl.uniform4fv(U.uTint, airTint(P)); const sn = sun.to; gl.uniform4f(U.uSun, ...(sn || [0, 1, 0]), sn ? 1 + (A.even || 0) : 0); draw3();
      bind(5, null); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, null);
      gl.enable(gl.BLEND); gl.blendFuncSeparate(A.day || A.open ? gl.ONE : gl.ONE_MINUS_DST_COLOR, gl.SRC_ALPHA, gl.ZERO, gl.ONE); if (solid && t.flat) { pass(veilProg, t.flat, t.w, t.h, T.haze.tx, t.rb); gl.uniform1i(veilProg.U.uTex, 3); gl.uniform1i(veilProg.U.uDepth, 4); gl.uniform2f(veilProg.U.uNF, 0.1 * scene.unit, 3000 * scene.unit); }
      else { pass(layProg, t.fbo, t.w, t.h, T.haze.tx); gl.uniform1i(layProg.U.uTex, 3); gl.uniform2f(layProg.U.uPart, w / T.haze.w, h / T.haze.h); }
      draw3(); gl.disable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); bind(3, null);
    }
    // the sun over the picture (t)
    function sunOver(t, P, c, fovy, aspect) {
      const s = sun.to, k = (P.sunglare == null ? 1 : P.sunglare) * sun.glare; if (!s || !(k > 0.001)) return;
      const f = c.look, {r, u} = sides(f, c.roll), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], z = dot(s, f); if (z < 0.05) return;
      const th = Math.tan(fovy / 2), x = dot(s, r) / z / th / aspect * .5 + .5, y = dot(s, u) / z / th * .5 + .5, U = sunProg.U; if (Math.abs(x - .5) > 1.2 || Math.abs(y - .5) > 1.2) return;
      const V = seeProg.U, at = [x, y, 0.024 / th * .5 / (z * z)]; if (!T.one) T.one = target(1, 1); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(postVao); for (let i = 0; i < 3; i++) bind(i, null);
      if (P.mode === 1 || scene.bed) { pass(seeProg, T.one.fbo, 1, 1, t.rb); gl.uniform1i(V.uDepth, 3); gl.uniform3fv(V.uAt, at); gl.uniform2f(V.uHow, aspect, P.mode === 1 ? 1 : 0.45); gl.uniform2f(V.uNF, 0.1 * scene.unit, 3000 * scene.unit); draw3(); }
      else { gl.bindFramebuffer(gl.FRAMEBUFFER, T.one.fbo); gl.clearColor(.45, .45, .45, 1); gl.clear(gl.COLOR_BUFFER_BIT); }      // (full splats leave no depths to read)
      pass(sunProg, t.fbo, t.w, t.h, T.one.tx); gl.uniform1i(U.uTex, 3); gl.uniform3fv(U.uAt, at); gl.uniform2f(U.uHow, aspect, k);
      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE, gl.ZERO, gl.ONE); draw3(); gl.disable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); bind(3, null);
    }
    // how far the drawn points are at one spot of the picture (0..1 from the lower left); 0: nothing there
    function depthUnder(x, y, w, h) {
      if (!T.one) { T.one = target(1, 1); }
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(postVao);
      pass(depthProg, T.one.fbo, 1, 1, T.scene.rb); gl.uniform1i(depthProg.U.uDepth, 3); gl.uniform2f(depthProg.U.uAt, x, y); gl.uniform2f(depthProg.U.uStep, 2 / w, 2 / h); draw3();
      const b = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); bind(3, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.scene.fbo); gl.viewport(0, 0, w, h);
      const z = (b[0] / 255 + b[1] / 65025 + b[2] / 16581375); if (z >= 0.99999) return 0;
      const un = scene.unit, n = 0.1 * un, far = 3000 * un; return 2 * n * far / (far + n - (z * 2 - 1) * (far - n));
    }
    // the lens in degrees. In the studio (S.ref: the height a 16:9 picture as wide as this one would have) it opens up on a narrower canvas,
    // so the view shrinks with the canvas; on the page an upright window only gets a slightly wider one
    const lensOf = (deg, h, aspect, ref) => !ref ? Math.min(150, deg * (aspect < 1 ? 74 / 58 : 1)) : ref < h - 0.5 ? Math.min(Math.max(deg, 140), 2 * Math.atan(Math.tan(deg * Math.PI / 360) * h / ref) * 180 / Math.PI) : deg;
    // where the scene is drawn: once, or as the copies of an endless one near the camera, with the sky apart (it goes with you). part: which of it a copy is
    const WHOLE = {m: {c: 1, s: 0, x: 0, y: 0, z: 0, yaw: 0}};
    function copiesFor(P, c) {
      if (scene.bend) return scene.bend.level(c.level).copies;
      const lp = loopOf(scene, P); if (!lp) return [WHOLE];
      const k = c.k != null ? c.k : lp.nearest(c.x, c.z).k, H = scene.home;
      return [{part: 'sky', m: {c: 1, s: 0, x: c.x - H.x, y: scene.store.slope ? c.y - H.y : 0, z: c.z - H.z, yaw: 0}}, ...lp.around(k).map(q => ({part: 'near', k: q.k, m: q.m}))];
    }
    /* the wet floor: { y, painted (its own splats are a picture now), tex, box }, or null. The jungle's ground is uneven, so there water stands in its low places */
    function wetFloor(P, c) {
      if (!(P.wet > 0.001)) return null;
      const un = scene.unit, lift = P.water * un;
      if (scene.bend) {      // every street's floor is a picture of its own
        if (!SplatTide.paintFloor) return null; if (!scene.floorPics) scene.floorPics = streetFloors();
        return {y: lift, painted: true, tex: true, level: c.level};
      }
      if (scene.cfg) { const y = scene.cfg.water; if (y == null || P.mode !== 1 || c.y < y + lift + 0.1 * un) return null; return {y: y + lift, painted: false}; }
      if (!scene.floor || scene.store.dry || !SplatTide.paintFloor || c.y < scene.floor.y + lift + 0.1 * un) return null;
      let p = scene.floorPic; if (!p) p = scene.floorPic = floorPicture(scene, matchMedia('(pointer:coarse)').matches ? 1536 : 3072);
      return {y: scene.floor.y + lift, painted: true, tex: p.tex, who: p.who, box: p.box};
    }
    function floorPicture(of, side) {
        const d = SplatTide.paintFloor(of, side), tex = gl.createTexture(); bind(3, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, d.w, d.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, d.data); gl.generateMipmap(gl.TEXTURE_2D);
        const an = gl.getExtension('EXT_texture_filter_anisotropic');
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        if (an) gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        let who = null; if (d.who) { who = gl.createTexture(); bind(3, who); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, d.w, d.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, d.who); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
        bind(3, null); return {tex, who, box: [d.x0, d.z0, d.x0 + d.w * d.size, d.z0 + d.h * d.size]};
    }
    // the floors of a scene that bends, each painted as that street itself has it
    function streetFloors() {
      const g = scene.bend, {t0, t1, t2, who} = scene.store;
      return scene.store.bend.frames.map((m, k) => { const b = g.back(m), {from, end} = scene.streets[k], a = [], q = [], c = [], s = [];
        for (let i = from * 4; i < end * 4; i += 4) if (t0[i + 3] & 65536) { a.push(...g.spot(b, [t0[i], t0[i + 1], t0[i + 2]]), t0[i + 3]); q.push(t1[i], 0, 0, 0); c.push(t2[i], t2[i + 1], t2[i + 2], t2[i + 3]); if (who) s.push(who[i], who[i + 1], who[i + 2], who[i + 3]); }
        return floorPicture({store: {t0: a, t1: q, t2: c, who: who && s, always: true}, n: a.length / 4, unit: scene.unit, home: scene.home, plan: {}}, matchMedia('(pointer:coarse)').matches ? 1024 : 2048); });
    }
    // how: { mirror: the picture in the wet floor (points only, upside down), wet: the floor to draw }
    function drawScene(P, S, w, h, c, fovy, copies, how) {
    const asPts = P.mode === 1 || !!how.mirror, pts = scene.pts, clock = S.clock, ptr = S.ptr, HOME = scene.home, syncSort = S.sync, wet = how.wet;
    const {f, r: rt, u: ut} = axesOf(c), bend = scene.bend, warp = warpOf(scene, P, c), over = how.mirror && warp ? wet.y : null;
    const dense = scene.store.whole ? 1 : P.sdens;      // (whole: a scene so light that all of it is always drawn)
    const count = Math.min(scene.n, Math.max(1000, Math.floor(scene.n * dense))), un = scene.unit;
    if (how.floorOnly || !asPts && scene.store.map) {}      // (the map is drawn as lines and glass: mapview.js)
    else if (!asPts && bend && warp) {
      const E = [c.x, c.y, -c.s], s = lastSort, thin = (scene.store.thin || 0) * Math.max(0.5, h / 1500), wide = Math.atan(Math.tan(fovy / 2) * Math.hypot(1, w / h)) + 0.26, cone = S.asm < 1 || wide > 3 ? -2 : Math.round(Math.cos(wide) * 50) / 50, seen = [cone, thin, warp.curl.toFixed(4), warp.wind.toFixed(4), warp.high.toFixed(2)].join('/');
      bringOrder();
      const stale = !s || s.count !== count || s.seen !== seen || bend.dot(s.f, f) < 0.9995 || Math.hypot(...s.e.map((v, i) => v - E[i])) > 0.15 * un;
      if (stale && (syncSort || !worker || !drawn || !busy)) {
        const [least, spare] = fewOf(scene), pick = {cone, thin: thin || 1e9, wires: thin && spare ? thin * spare : 1e9, least, warp: {curl: warp.curl, wind: warp.wind, high: warp.high, reach: warp.reach}, shifts: copies.map(q => [q.m.t[0], q.m.t[2], q.side ? warp.beside : 0]), e: [c.x, c.y, c.z], f}; lastSort = {count, seen, f, e: E};
        if (syncSort || !worker || !drawn) { gen++; busy = false; pick.leaf = leafOf(scene); const o = sortWarped(scene.pos, pick, count / scene.n); setOrder(o.order, copies, count, o.parts); } else { busy = true; worker.postMessage({pick, share: count / scene.n, gen, copies: []}); }
      }
      if (!drawn) return;
    } else if (!asPts && bend) {
      // (which way it looks is kept as the whole has it: a level's own frame changes on the way)
      const l = bend.level(c.level), F = bend.way(l.from, f), E = bend.spot(l.from, [c.x, c.y, c.z]), s = lastSort, thin = (scene.store.thin || 0) * Math.max(0.5, h / 1500), wide = Math.atan(Math.tan(fovy / 2) * Math.hypot(1, w / h)) + 0.26, cone = S.asm < 1 || wide > 3 ? -2 : Math.round(Math.cos(wide) * 50) / 50, seen = cone + '/' + thin;
      bringOrder();
      const stale = !s || s.count !== count || s.seen !== seen || bend.dot(s.f, F) < 0.9995 || Math.hypot(...s.e.map((v, i) => v - E[i])) > 0.15 * un;
      if (stale && (syncSort || !worker || !drawn || !busy)) {
        const pick = {cone, wide, thin: thin || 1e9, streets: scene.streets, ways: scene.store.bend.rounds.map(m => { const b = bend.back(m); return {e: bend.spot(b, E), f: bend.way(b, F)}; })}; lastSort = {count, seen, f: F, e: E};
        if (syncSort || !worker || !drawn) { gen++; busy = false; pick.leaf = leafOf(scene); const o = sortBent(scene.pos, pick, count / scene.n); setOrder(o.order, copies, count, o.parts); } else { busy = true; worker.postMessage({pick, share: count / scene.n, gen, copies: []}); }
      }
      if (!drawn) return;
    } else if (!asPts) {
      // splats blend back to front: re-sort when the view has turned or moved enough, or the count changed. Of an endless scene only the two nearest copies
      // in view are drawn: each is the whole scene to sort
      const lp = copies.length > 1 ? loopOf(scene, P) : null, flat = Math.hypot(f[0], f[2]) || 1, spots = q => [0, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1].map(t => { const p = lp.place((q.k + t) * lp.len), x = p[0] - c.x, z = p[1] - c.z, d = Math.hypot(x, z); return {d, on: d < 12 * un || x * f[0] + z * f[2] > 0.3 * d * flat}; });
      const away = q => Math.abs(q.m.z - warp.reach / 4 - c.z);      // (a curved city: all its copies within reach, the farthest first)
      const need = !lp || warp ? copies.map(q => q).sort((a, b) => (b.part === 'sky') - (a.part === 'sky') || away(b) - away(a)) : [copies[0], ...copies.slice(1).map(q => ({q, s: spots(q)})).filter(e => e.s.some(p => p.on)).map(e => ({q: e.q, d: Math.min(...e.s.map(p => p.d))})).sort((a, b) => a.d - b.d).filter((e, i) => i < 2 || i < 3 && e.d < (scene.store.sight || 0)).slice(0, 3).reverse().map(e => e.q)];
      const s = lastSort, key = need.map(q => q.part ? q.part + q.k : '').join(), dirs = need.map(q => [f[0] * q.m.c + f[2] * q.m.s, f[1], -f[0] * q.m.s + f[2] * q.m.c]);
      const thin = (scene.store.thin || 0) * Math.max(0.5, h / 1500), wide = Math.atan(Math.tan(fovy / 2) * Math.hypot(1, w / h)) + 0.26, cone = S.asm < 1 || wide > 3 ? -2 : Math.round(Math.cos(wide) * 50) / 50;
      const bare = bareOf(P), show = bare && Uint8Array.from({length: 64}, (_, k) => +showsKind(bare, k)); const pick = !thin ? null : {show, cone, thin, petals: scene.store.petals || 1, few: scene.store.under ? 0.03 : fewOf(scene)[0], fine: scene.store.crisp > 2 ? {focal: h / (2 * Math.tan(fovy / 2)), haze: 45 * un, far: wallsEnd(P)} : null, eyes: need.map(({m}) => { const x = c.x - m.x, z = c.z - m.z; return [x * m.c + z * m.s, c.y - m.y, -x * m.s + z * m.c]; }), sky: need.map(q => q.part === 'sky'), home: [HOME.x, HOME.y, HOME.z], farR: scene.farR || 0, wound: warp && {curl: warp.curl, wind: warp.wind, high: warp.high, up: warp.up, side: warp.side, reach: warp.reach, e: [c.x, c.y, c.z], f, shifts: need.map(q => q.part === 'sky' ? null : [q.m.x, q.m.z])}}, seen = pick ? cone + '/' + thin + (bare ? '/' + bare.mode + bare.boards + '/' + Math.ceil(bare.share * 56) : '') + (pick.fine ? '/' + Math.round(pick.fine.focal / 20) + '/' + pick.fine.far : '') + (warp ? '/' + [warp.curl * warp.up, warp.curl * warp.side, warp.wind].map(v => v.toFixed(5)).join('/') : '') : '';
      bringOrder();
      const stale = !s || s.count !== count || s.key !== key || s.seen !== seen || s.f[0] * f[0] + s.f[1] * f[1] + s.f[2] * f[2] < 0.9995 ||
        Math.hypot(s.e[0] - c.x, s.e[1] - c.y, s.e[2] - c.z) > 0.15 * scene.unit;
      if (stale && (syncSort || !worker || !drawn)) { gen++; busy = false; lastSort = {count, key, seen, f, e: [c.x, c.y, c.z]};
        if (pick) { pick.leaf = leafOf(scene); pick.face = faceOf(scene); pick.kinds = kindsOf(scene); const o = pick.wound ? sortWound(scene.pos, count, pick) : sortSeen(scene.pos, count, dirs, pick); setOrder(o.order, need, count, o.parts); } else setOrder(sortAll(scene.pos, count, dirs), need, count); }
      else if (stale && !busy) { busy = true; worker.postMessage({count, dirs, copies: need, gen, pick}); lastSort = {count, key, seen, f, e: [c.x, c.y, c.z]}; }
      if (!drawn) return;
    }
    if (asPts && !how.floorOnly) scene.need(P.dens);
    const shares = how.mirror ? Math.min(P.dens, 1) * 0.35 : scene.follow ? P.dens : Math.min(P.dens, 1 + scene.more.length);                      // (further shares may still be on their way)
    const {prog, U} = asPts ? (scene.follow ? followProg : pointProg) : scene.store.crisp > 2 ? wallProg : splatProg;
    gl.useProgram(prog);
    if (asPts) { gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); } else { gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    const walls = !asPts && scene.store.crisp > 2;      // (splats that are walls: each hides what lies behind it)

    const aspect = w / h;
    // the line from the eye through the pointer, for the pointer force
    const th = Math.tan(fovy / 2);
    const px = ptr.x * aspect * th, py = ptr.y * th;
    const rayTo = (px, py) => { const r = f.map((v, i) => v + rt[i] * px + ut[i] * py), l = Math.hypot(r[0], r[1], r[2]); return r.map(v => v / l); }, ray = rayTo(px, py);
    // the ripples still running
    const rings = new Float32Array(16); S.rings = S.rings.filter(r => S.clock >= r.t && S.clock - r.t < 5).slice(-4);
    for (let i = 0; i < 4; i++) { const r = S.rings[i]; rings.set(r ? [...(warp ? warp.to(r.p, over) : r.p), S.clock - r.t] : [0, 0, 0, -1], i * 4); }
    const windA = P.winddir * Math.PI / 180;
    // lights wander on slow looping paths around the starting point, tinted from the current palette
    // on a walk, the lights, scan and ground level travel with the camera
    const ctr = c.ground !== undefined ? c : HOME, gy = c.ground !== undefined ? c.ground : scene.ground;
    const nL = Math.round(P.lights), lpos = new Float32Array(18), lcol = new Float32Array(18), pal = P.pal, lightT = S.lightT;
    for (let i = 0; i < nL; i++) {
      const a = lightT * (0.13 + 0.035 * i) * (i % 2 ? -1 : 1) + i * 1.7, rad = (4 + 2.2 * i) * un;
      lpos[i * 3] = ctr.x + rad * Math.cos(a);
      lpos[i * 3 + 1] = gy + (1.3 + 4.5 * (0.5 + 0.5 * Math.sin(lightT * 0.21 + i * 2.1))) * un;
      lpos[i * 3 + 2] = ctr.z + rad * Math.sin(a * 0.83 + i);
      for (let k = 0; k < 3; k++) lcol[i * 3 + k] = (pal[i % 5][k] * 0.55 + 0.45) * P.light;
    }
    if (how.lights) lpos.set(how.lights); if (warp) for (let i = 0; i < nL; i++) lpos.set(warp.to([...lpos.slice(i * 3, i * 3 + 3)], over), i * 3);
    const V = viewMatrix(c); if (!how.mirror && !how.floorOnly) last.lights = {pos: lpos, n: nL}; const yf = wet ? wet.y : 0; if (how.mirror && !warp) for (let i = 0; i < 4; i++) { V[12 + i] += V[4 + i] * 2 * yf; V[4 + i] = -V[4 + i]; }      // (seen in the floor)
    const PR = perspective(fovy, aspect, 0.1 * un, 3000 * un); if (!how.mirror && !how.floorOnly) { last.V = V; last.PR = PR; }
    const put = (U, q) => {
      gl.uniform1f(U.uBent, bend ? 1 : 0);
      if (bend) {      // (one copy; of full splats all four at once)
        const all = q.all || [q], R = new Float32Array(108), t = new Float32Array(36); all.forEach(({m}, k) => { for (let i = 0; i < 9; i++) R[k * 9 + i] = m.R[(i % 3) * 3 + Math.floor(i / 3)]; t.set(m.t, k * 3); });
        gl.uniformMatrix3fv(U.uTurn, false, R); gl.uniform3fv(U.uShift, t); gl.uniform4f(U.uGateA, 0, 0, 0, 0); gl.uniform4f(U.uGateB, 0, 0, 0, 0); gl.uniform4f(U.uFloorB, ...(how.second ? how.second.plane : [0, 1, 0, 1e5]));
        const pl = asPts || !wet ? [] : [...bend.level(c.level).plates, ...(how.second ? how.second.plates : [])].slice(0, 4), A = new Float32Array(12), B = new Float32Array(12); pl.forEach((p, i) => { A.set(p.lo, i * 3); B.set(p.hi, i * 3); }); gl.uniform1f(U.uPlates, pl.length); gl.uniform3fv(U.uPlateA, A); gl.uniform3fv(U.uPlateB, B); return;
      }
      const m = q.m, lp = q.part === 'near' ? loopOf(scene, P) : null, g = lp && !lp.flight ? lp : null, seam = 0.5 * un;
      gl.uniform4f(U.uCopy, m.c, m.s, m.x, m.z); gl.uniform4f(U.uCopyB, m.y, seam, g ? Math.max(0.5 * Math.hypot(g.b.x - g.a.x, g.b.z - g.a.z), 12 * un) : 0, 0);
      if (g) { const sa = Math.sin(g.a.yaw), ca = -Math.cos(g.a.yaw), sb = -Math.sin(g.b.yaw), cb = Math.cos(g.b.yaw); gl.uniform4f(U.uGateA, sa, ca, sa * g.a.x + ca * g.a.z, 1); gl.uniform4f(U.uGateB, sb, cb, sb * g.b.x + cb * g.b.z, 1); gl.uniform4f(U.uGateC, g.a.x, g.a.z, g.b.x, g.b.z); }
      else { gl.uniform4f(U.uGateA, 0, 0, 0, 0); gl.uniform4f(U.uGateB, 0, 0, 0, 0); gl.uniform4f(U.uGateC, 0, 0, 0, 0); }
    };
    const setU = U => {
    for (let i = 0; i < 3; i++) { bind(i, scene.tex[i]); gl.uniform1i(U['uT' + i], i); }
    bind(9, scene.tex[3] || null); gl.uniform1i(U.uT3, 9);
    if (sun.light) { const L = scene.store.lit; gl.uniform4f(U.uSunA, ...sun.to, sun.steep); gl.uniform4f(U.uSunB, ...sun.light, sun.exp); gl.uniform4f(U.uSunD, ...sun.rest, 1); gl.uniform3fv(U.uSand, L.sand); gl.uniform3fv(U.uSandSun, L.sunny); gl.uniform1f(U.uSandMost, L.most); } else gl.uniform4f(U.uSunD, 0, 0, 0, 0);
    gl.uniformMatrix4fv(U.uView, false, V);
    gl.uniformMatrix4fv(U.uProj, false, PR);
    gl.uniform3f(U.uCam, c.x, c.y, c.z);
    gl.uniform1f(U.uUnit, un); gl.uniform3fv(U.uBg, ground); warpTo(U, warp, over); gl.uniform1f(U.uStrip, 1);
    gl.uniform2f(U.uViewport, w, h);
    gl.uniform3fv(U.uPal, P.pal.flat());
    gl.uniform1f(U.uFocal, h / (2 * Math.tan(fovy / 2)));
    gl.uniform1f(U.uT, S.phase); gl.uniform1f(U.uLen, P.len * un); gl.uniform1f(U.uSoft, P.soft); gl.uniform1f(U.uLag, P.lag);
    gl.uniform1f(U.uColor, P.color); gl.uniform1f(U.uGlow, P.glow); gl.uniform1f(U.uFog, P.fog / un); gl.uniform1f(U.uGround, gy);
    { const lp = loopOf(scene, P), a = P.away > 0 && !P.clear ? P.away : 0; gl.uniform4f(U.uAwayC, ...P.awayrgb || [0, 0, 0], a); gl.uniform4f(U.uAwayD, P.awayfrom || 0, Math.max(P.awaylen || 1, 0.01), lp && lp.flight ? 3 * lp.chord : 0, 0); }
    gl.uniform1f(U.uReach, P.reach * un); gl.uniform1f(U.uContrast, P.contrast);
    gl.uniform1f(U.uEdge, P.edge); gl.uniform1f(U.uMosaic, P.mosaic); gl.uniform1f(U.uTile, P.tile); gl.uniform1f(U.uTileFloat, P.tilefloat); gl.uniform1f(U.uTileT, S.tileT);
    { const m = 2 * un; gl.uniform4f(U.uFall, S.fallT * m, P.fallsway, S.fallX * m, FALLS * m); gl.uniform1f(U.uFallR, m); const b = scene.store.blow; gl.uniform4f(U.uBlow, b ? 1 : 0, b ? b.far : 1, S.blowT || 0, b ? P.blow == null ? 1 : P.blow : 0); }
    gl.uniform1f(U.uTime, clock); gl.uniform1f(U.uDrift, P.drift); gl.uniform1f(U.uShimmer, P.shimmer); gl.uniform1f(U.uAsm, S.asm);
    gl.uniform1f(U.uFocus, P.focus * un); gl.uniform1f(U.uAperture, softLand(P) ? 0 : P.aperture * un); gl.uniform1f(U.uMaxCoc, (S.ref || h) * 0.03);
    // drawing fewer splats (the density slider, or a partly loaded scene) widens the rest to cover for them
    gl.uniform1f(U.uFill, Math.min(2.5, (scene.fill || 1) / Math.sqrt(Math.max(0.05, dense))));
    gl.uniform1f(U.uPtBase, (scene.ptBase || 0.05 * un) / Math.sqrt(Math.max(0.05, shares)));     // fewer dots drawn, each a little wider; more, each finer
    gl.uniform1f(U.uMore, Math.max(1, shares)); gl.uniform1f(U.uPt, P.pt * (how.mirror ? 1.25 : 1)); gl.uniform1f(U.uMaxPx, Math.min(sizeRange[1], h * 0.04));
    gl.uniform1f(U.uRise, P.rise); gl.uniform1f(U.uRiseH, P.riseh); gl.uniform1f(U.uRiseT, S.riseT); gl.uniform1f(U.uRiseGlow, P.riseglow);
    gl.uniform2f(U.uWind, Math.cos(windA) * P.wind * un, Math.sin(windA) * P.wind * un);
    gl.uniform2f(U.uGustDir, Math.cos(windA), Math.sin(windA)); gl.uniform1f(U.uGust, P.gust); gl.uniform1f(U.uGustFar, P.gustfar); gl.uniform1f(U.uGustT, S.gustT); gl.uniform1f(U.uTileVar, P.tilevar);
    gl.uniform3fv(U.uPtrD, ray); gl.uniform1f(U.uPtrF, P.ptr * ptr.amt); gl.uniform1f(U.uPtrTwist, P.ptrtwist * ptr.amt); gl.uniform1f(U.uPtrCol, P.ptrcol * ptr.amt); gl.uniform1f(U.uPtrLamp, P.ptrlamp * ptr.amt); gl.uniform1f(U.uPtrLoose, P.ptrloose * ptr.amt);
    gl.uniform4fv(U.uRing, rings); gl.uniform1f(U.uRingF, rings[3] < 0 && rings[7] < 0 && rings[11] < 0 && rings[15] < 0 ? 0 : P.ptrring);
    gl.uniform4f(U.uShimA, P.shimwhen, P.shimw, S.shimT, P.shimshare); gl.uniform4f(U.uShimB, P.shimup, P.shimbuzz, P.shimglow, P.shimswell); gl.uniform1f(U.uPtrR, P.ptrr * 0.06);
    gl.uniform3fv(U.uScanN, scan.n); gl.uniform3fv(U.uScanO, scan.o); gl.uniform2f(U.uScanK, scan.kind, scan.sign);
    plotsTo(U);
    gl.uniform1f(U.uBeamN, beams.length); if (beams.length) beamsTo(U, P, warp, over);
    gl.uniform1f(U.uScan, P.scan); gl.uniform1f(U.uScanPos, scan.pos); gl.uniform1f(U.uScanF, scan.fade); gl.uniform1f(U.uScanW, wideOf(P)); gl.uniform1f(U.uScanDim, P.scandim); gl.uniform2f(U.uScanD, ...(P.scandark === 'near' ? [Math.max(P.scanahead, 0.01), Math.max(P.scanafter, 0.01)] : [0, 0]));
    { const w = scan.way, any = P.wakelift || P.wakeloose || P.wakeswell || P.wakeglow || P.wakebuzz || P.wakegone || P.wakecol;
      gl.uniform3fv(U.uScanC, P.scanrgb); gl.uniform3fv(U.uWakeC, P.wakergb); gl.uniform4f(U.uWakeW, w.from, w.len, w.how, w.secs); gl.uniform4f(U.uWakeT, any ? P.wakelen : 0, w.again ? 1 : 0, w.out, w.up);
      gl.uniform4f(U.uWakeA, P.wakelift, P.wakeloose, P.wakeswell, P.wakeglow); gl.uniform4f(U.uWakeB, P.wakebuzz, P.wakegone, P.wakecol, clock); }
    gl.uniform3fv(U.uLPos, lpos); gl.uniform3fv(U.uLCol, lcol); gl.uniform3fv(U.uFwd, f);
    gl.uniform1f(U.uLit, nL > 0 || P.head > 0.001 || P.ptrlamp > 0.001 ? 1 : 0); gl.uniform1f(U.uLRange, P.lrange * un);
    { const b = bareOf(P); gl.uniform4f(U.uBare, b ? b.mode + (b.boards ? 0 : 4) : 0, b ? b.share : 0, b ? P.floatbob || 0 : 0, clock); }
    gl.uniform1i(U.uWho, 12); gl.uniform1i(U.uLevels, 13); gl.uniform1i(U.uFloorWho, 11); gl.uniform1f(U.uFlick, lamps.on ? 1 : 0); hallTo(U, P, S);
    gl.uniform1i(U.uVeil, 10); gl.uniform2f(U.uVeilK, veil.on && !how.mirror ? 1 : 0, veil.on ? scene.store.air.reach : 1);
    gl.uniform1i(U.uMistTex, 8); gl.uniform4f(U.uMist, 0, 0, 0, 0);
    if (!asPts) { gl.uniform1f(U.uUnder, scene.store.under ? 1 : 0); gl.uniform1f(U.uThin, (scene.store.thin || 0) * Math.max(0.5, h / 1500)); gl.uniform2f(U.uFew, ...(walls ? [0.1, wallsEnd(P)] : fewOf(scene))); gl.uniform2f(U.uPetals, scene.store.petals || 0, +scene.store.crisp || 0); }
    if (!asPts && misty(P)) { const A = scene.store.air; airUp(A); gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_3D, airTex); gl.uniform4f(U.uMist, P.air, A.even || 0, 0.042, 0.016); gl.uniform1f(U.uMistFar, A.reach || 46); gl.uniform4fv(U.uMistTint, airTint(P)); gl.uniform3f(U.uMistAlong, ...A.along); gl.uniform3f(U.uMistLo, A.x, A.y, A.z); gl.uniform3f(U.uMistSize, A.nx * A.sx, A.ny * A.sy, A.nz * A.sz); }
    gl.uniform4f(U.uSunny, ...(sun.to || [0, 0, 0]), scene.store.sun ? (P.backlit == null ? 1 : P.backlit) : 0);
    gl.uniform1f(U.uAmbient, P.ambient); gl.uniform1f(U.uHead, P.head); gl.uniform1f(U.uHaze, P.haze);
    gl.uniform4f(U.uFloor, yf, how.mirror ? 1 : 0, wet && wet.painted && !how.mirror ? 1 : 0, scene.farR || 0); gl.uniform3f(U.uFarAt, HOME.x, HOME.y, HOME.z); gl.uniform1f(U.uFarOnly, 0); gl.uniform1f(U.uSkyOwn, ownSky ? 1 : 0); put(U, copies[0]);
    gl.uniform1f(U.uNetGain, P.netgain); gl.uniform1f(U.uNetPulse, P.netpulse); gl.uniform1f(U.uNetSignal, P.netsignal);
    };
    if (how.floorOnly) { floorPass(); return; }
    setU(U);
    const soft = asPts ? softOf(P) : 0, drawPoints = U => {
    if (scene.follow) {
      const m = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) m[i * 4 + j] += PR[k * 4 + j] * V[i * 4 + k];
      const stray = S.asm < 1 ? Infinity : (scene.store.hall ? 2 + P.hlmove : 0) + un * (1.5 + P.drift + P.shimmer * (1 + P.shimbuzz) + (P.rise > 0 ? P.riseh * 1.5 + P.wind * 2 : 0) + (P.gust > 0 ? P.gustfar * 12 : 0) + P.ptrring + (P.mosaic > 0 ? P.tilefloat * 3 : 0) + (Math.abs(P.ptr) + Math.abs(P.ptrtwist)) * 2);
      { const b = bareOf(P); if (scene.store.map) scene.follow.shows = SplatTide.mapParts(P).old; else if (scene.store.hall) scene.follow.shows = hallShows(P); else if (b) scene.follow.shows = k => k === 8 ? b.share > 0 : showsKind(b, k); }
      scene.follow.draw(U, shares, c, m, stray, copies, q => put(U, q), warp, how.mirror ? 30 : 0.5, P.away > 0 && !P.clear ? (loopOf(scene, P) || {}).flight ? 2.95 * scene.loop.chord : 0 : ownSky && scene.store.tiles ? 0 : undefined);
    } else [pts, ...scene.more].forEach((p, i) => { const k = Math.floor(p.n * Math.min(1, shares - i)); if (k > 0) { gl.bindVertexArray(p.vao); gl.drawArrays(gl.POINTS, 0, k); } });
    };
    if (!how.mirror && soft !== 3 && gridOn(P)) { grid().under({P, S, c, fovy, w, h, setU, vao: postVao}); if (!asPts) { gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); } gl.useProgram(prog); }
    if (asPts && !soft && !how.mirror && scene.bed) { gl.useProgram(bedProg.prog); setU(bedProg.U); gl.bindVertexArray(scene.bed.vao); for (const q of copies) if (q.part !== 'sky') { put(bedProg.U, q); gl.drawElements(gl.TRIANGLES, scene.bed.n, gl.UNSIGNED_INT, 0); } gl.bindVertexArray(null); gl.useProgram(prog); }
    // full splats leave no depths behind. Open land has its bed for that: then lasers and the sun go down behind the hills
    if (!asPts && scene.bed) { gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.colorMask(false, false, false, false); gl.useProgram(bedProg.prog); setU(bedProg.U); gl.bindVertexArray(scene.bed.vao); for (const q of copies) if (q.part !== 'sky') { put(bedProg.U, q); gl.drawElements(gl.TRIANGLES, scene.bed.n, gl.UNSIGNED_INT, 0); }
      gl.bindVertexArray(null); gl.colorMask(true, true, true, true); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.useProgram(prog); }
    /* towers whose edges are points. Every point is found in the shader from its number, more of them the nearer the edge, so they lie about as dense everywhere on the picture. From there on
       they are points as all others are: waves, scan, wind, pointer, shimmer, depth of field work on them */
    const dotted = !how.mirror && scene.store.towers && P.bare === 'dots' && !P.clear && P.linelit > 0, drawDots = (U, lens) => {
      if (!scene.bits) scene.bits = bitsOf(gl, scene.store.towers.lines); bind(14, scene.bits.tex); gl.uniform1i(U.uBits, 14); gl.uniform1i(U.uSoftDepth, 5); gl.uniform4f(U.uLens, lens ? 1 : 0, 0.1 * un, 3000 * un, 0);
      const foc = h / (2 * Math.tan(fovy / 2)), big = Math.max(1, h / 1100), rate = foc / (3 * big) * P.dots, near = 6, slack = S.asm < 1 ? Infinity : un * (2 + 3 * P.dotwide + P.drift + P.shimmer * (1 + P.shimbuzz) + (P.rise > 0 ? P.riseh * 1.5 + P.wind * 2 : 0) + (P.gust > 0 ? P.gustfar * 12 : 0) + P.ptrring + (P.mosaic > 0 ? P.tilefloat * 3 : 0) + (Math.abs(P.ptr) + Math.abs(P.ptrtwist)) * 2);
      gl.uniform4f(U.uDotA, rate, near, P.dotwide, P.dotpx * big); gl.uniform4f(U.uDotB, P.linelit * 1.3, P.linenear, P.linecol === 'many' ? 1 : 0, P.linehaze); gl.uniform4f(U.uDotC, P.linefar, P.linefrom, Math.max(P.lineover, 0.01), BIT); gl.uniform3fv(U.uDotCol, P.linergb);
      const m = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) m[i * 4 + j] += PR[k * 4 + j] * V[i * 4 + k];
      gl.bindVertexArray(postVao); for (const q of copies) if (q.part !== 'sky') { put(U, q); const o = [q.m.x, q.m.y || 0, q.m.z, q.m.x, q.m.y || 0, q.m.z];
        for (const c_ of scene.bits.chunks) { const b = c_.box.map((v, i) => v + o[i]), gap = (v, k) => Math.max(0, b[k] - v, v - b[k + 3]), far = Math.hypot(gap(c.x, 0), gap(c.y, 1), gap(c.z, 2)); if (P.linefar >= 1 && far > P.linefrom + P.lineover) continue;
          if (slack < Infinity) { let out = 31; for (let e = 0; e < 8 && out; e++) { const x = e & 1 ? b[3] + slack : b[0] - slack, y = e & 2 ? b[4] + slack : b[1] - slack, z = e & 4 ? b[5] + slack : b[2] - slack, cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15]; out &= (cx < -cw ? 1 : 0) | (cx > cw ? 2 : 0) | (cy < -cw ? 4 : 0) | (cy > cw ? 8 : 0) | (cw < 0 ? 16 : 0); } if (out) continue; }
          let n = c_.ranks.length; if (P.linefloor < 1) { let lo = 0; while (lo < n) { const k = (lo + n) >> 1; if (c_.ranks[k] <= P.linefloor && (P.linefloor > 0 || c_.ranks[k] === 0)) lo = k + 1; else n = k; } } if (!n) continue;
          let step = Math.max(1, Math.round(n * 0.618034)); const gcd = (a, b) => b ? gcd(b, a % b) : a; while (gcd(n, step) > 1) step++; gl.uniform4f(U.uChunk, c_.lo, n, step, 0); gl.drawArrays(gl.POINTS, 0, Math.ceil(n * BIT * rate / Math.max(near, far))); } } bind(14, null);
    };
    // towers drawn as mere lines still hide what stands behind them: their bodies leave their depths, and no colour
    if (!soft && !how.mirror && scene.store.towers && (P.bare === 'line' || P.bare === 'dots') && P.linethru !== 'on') { if (!scene.hull) { const t = scene.store.towers; scene.hull = bedOf(gl, {pos: t.pos, col: new Uint8Array(t.pos.length / 3 * 4), lit: new Uint16Array(t.pos.length / 3 * 4), idx: t.idx}); }
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.colorMask(false, false, false, false); gl.useProgram(bedProg.prog); setU(bedProg.U); gl.bindVertexArray(scene.hull.vao); for (const q of copies) if (q.part !== 'sky') { put(bedProg.U, q); gl.drawElements(gl.TRIANGLES, scene.hull.n, gl.UNSIGNED_INT, 0); }
      gl.bindVertexArray(null); gl.colorMask(true, true, true, true); if (!asPts) { gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); } gl.useProgram(prog); }
    // the modern map in Points: the ground with its mirror lies under the points, and what is not one of them comes over (mapview.js)
    const mixed = scene.store.map && asPts && !how.mirror ? SplatTide.mapParts(P) : null, mapStage = k => { theMap().draw({scene, P, S, c, fovy, w, h, setU, vao: postVao, ground}, k); gl.useProgram(prog); }; if (mixed && mixed.under) mapStage(1);
    if (mixed && !mixed.old(1) && !mixed.old(2)) {} else if (soft) softPass(); else if (asPts) drawPoints(U);
    else if (scene.store.map) { theMap().draw({scene, P, S, c, fovy, w, h, setU, vao: postVao, ground}); }
    else {
      // the wet floor lies behind everything that stands on it, so it is painted first, over the sky alone
      const some = (q, at, far) => { const [from, many] = shownParts[at]; if (!many) return; gl.useProgram(prog); put(U, q); gl.uniform1f(U.uFarOnly, far); gl.bindVertexArray(splatVao); if (walls) gl.enable(gl.DEPTH_TEST);
        for (let a = from, end = from + many; a < end;) { const k = Math.floor(a / PIECE), b = Math.min(end, (k + 1) * PIECE);
          gl.bindBuffer(gl.ARRAY_BUFFER, nowBufs[k]); gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, 0, (a - k * PIECE) * 4); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b - a); a = b; } if (walls) gl.disable(gl.DEPTH_TEST); };
      if (bend) { if (wet) floorPass(); if (wet && warp) { gl.enable(gl.DEPTH_TEST); gl.depthMask(false); } some({all: copies}, 0, 0); if (wet && warp) { gl.disable(gl.DEPTH_TEST); gl.depthMask(true); } }
      else if (shownCopies.length < 2 && !wet) some(shownCopies[0], 0, 0);
      else { some(shownCopies[0], 0, 1); if (wet) floorPass(); shownCopies.forEach((q, i) => { if (q.part !== 'sky') some(q, i, -1); }); }
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }
    if (mixed && (mixed.spec || mixed.tow !== 'points' || P.mpsk > 0.001)) mapStage(2);
    if (scene.store.map && !how.mirror) { theMap().names({scene, P, S, c, fovy, w, h, setU}, asPts ? 'all' : 'up'); theMap().events({scene, P, S, c, h, setU}); if (!asPts) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } gl.useProgram(prog); }
    // see-through points: first only how far away the front ones are, then all of them added up (in T.soft), then the picture made of the sums
    function softPass() {
      if (soft === 2 && !P.clear && P.ptdark > 0 && !(mixed && mixed.under)) {      // light only reads as light against the dark, so the sky is dimmed (what this draws counts for nothing, only the share kept does)
        gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 - P.ptdark); gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA); gl.colorMask(true, true, true, false);
        gl.useProgram(programs(gl).sumsProg.prog); gl.bindVertexArray(postVao); draw3(); gl.colorMask(true, true, true, true); gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.useProgram(prog);
      }
      if (wet && !how.mirror) { floorPass(); gl.disable(gl.BLEND); gl.useProgram(prog); }
      gl.colorMask(false, false, false, false); drawPoints(U); gl.colorMask(true, true, true, true);
      const A = [soft, P.ptop, P.ptthru, P.xedge], B = [soft === 3 ? P.xpower : P.ptglow, soft === 2 ? P.pthalo : P.xreach * un];
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.soft.fbo); gl.viewport(0, 0, w, h); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 1]); gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      for (const dots of dotted ? [false, true] : [false]) { const s = programs(gl).softProgs(!!scene.follow, dots), G = s.U; gl.useProgram(s.prog); setU(G); if (soft === 3) gl.uniform1f(G.uPt, P.pt * 1.5); else if (soft === 2) { gl.uniform1f(G.uPt, P.pt * 0.55 * P.pthalo); gl.uniform1f(G.uMaxPx, Math.min(sizeRange[1], h * 0.04 * P.pthalo)); } if (soft > 1) { gl.uniform3f(G.uBg, 0, 0, 0); gl.uniform4f(G.uAwayC, 0, 0, 0, P.away > 0 && !P.clear ? P.away : 0); }      // (in fog light fades out, it doesn't take the fog's colour)
      bind(5, how.to.rb); gl.uniform1i(G.uSoftDepth, 5); gl.uniform4f(G.uSoftA, ...A); gl.uniform4f(G.uSoftB, ...B, 0.1 * un, 3000 * un); if (dots) drawDots(G); else drawPoints(G); bind(5, null); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, how.to.fbo); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(postVao);
      const c = programs(gl).sumsProg; gl.useProgram(c.prog); bind(3, T.soft.tx[0]); gl.generateMipmap(gl.TEXTURE_2D); bind(4, T.soft.tx[1]); gl.generateMipmap(gl.TEXTURE_2D);
      gl.uniform1i(c.U.uA, 3); gl.uniform1i(c.U.uB, 4);
      gl.uniform4f(c.U.uSoftA, ...A); gl.uniform4f(c.U.uSoftB, ...B, 0, 0); gl.uniform3f(c.U.uLook, P.xcol === 'white' ? 1 : P.xcol === 'scene' ? 2 : 0, P.xneg === 'on' ? 1 : 0, 0); gl.uniform3fv(c.U.uBack, P.bg); gl.uniform1f(c.U.uClear, P.clear ? 1 : 0);
      draw3(); bind(3, null); bind(4, null); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    }
    function floorPass() {
      gl.useProgram(floorProg.prog); const F = floorProg.U; setU(F);
      gl.uniform1i(F.uFloorTex, 3); gl.uniform1i(F.uMirror, 4); bind(3, wet.painted && !bend ? wet.tex : null); bind(11, wet.who || null); bind(4, (how.image || T.mirror).tx);
      gl.uniform4f(F.uWetA, P.wet, P.puddles, P.wetstreak, P.wetshine); gl.uniform4f(F.uWetB, P.rain, P.water, wet.painted ? 1 : 0, P.wetdark);
      const fd = scene.home.yaw + P.flowdir * Math.PI / 180; gl.uniform4f(F.uWetC, P.wetmode === 'flow' ? Math.max(0.001, P.waves) : 0, S.flowT, Math.sin(fd), -Math.cos(fd)); gl.uniform1f(F.uDrop, P.rainsize);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(postVao);
      const strip = warp ? 128 : 1, own = warp && !asPts; gl.uniform1f(F.uStrip, strip); if (own) gl.enable(gl.DEPTH_TEST);      // (a warped one leaves its depths, for the splats)
      if (bend) for (const q of bend.level(wet.level).floors) { const p = scene.floorPics[q.street]; bind(3, p.tex); bind(11, p.who); put(F, q); gl.uniform4f(F.uBox, ...p.box); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 2 + 2 * strip); }
      if (own) gl.disable(gl.DEPTH_TEST);
      const R = 90 * un, box = wet.painted ? wet.box : [c.x - R, c.z - R, c.x + R, c.z + R];
      if (!bend) for (const q of copies) { if (q.part === 'sky') continue; put(F, q); gl.uniform4f(F.uBox, ...box); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      bind(3, null); bind(4, null);
      if (how.second) { const a = [beams, scan], q = how.second; beams = q.beams; scan = q.scan; drawScene(q.P, q.S, w, h, q.c, fovy, q.copies, {wet: q.wet, floorOnly: true, image: q.image, lights: q.lights(lpos)}); [beams, scan] = a; }
    }
    if (!how.mirror && !how.floorOnly) later = null; if (dotted && !soft) { const lens = softWalls(P), lay = () => { const D = programs(gl).dotsProg(); gl.useProgram(D.prog); setU(D.U); gl.uniform1f(D.U.uAperture, P.aperture * un); if (lens) { bind(5, T.scene.rb); gl.disable(gl.DEPTH_TEST); } else gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE, gl.ZERO, gl.ONE); drawDots(D.U, lens); if (lens) bind(5, null); gl.depthMask(true); if (asPts) gl.disable(gl.BLEND); else { gl.disable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } gl.useProgram(prog); }; if (lens) later = lay; else lay(); }
    if (wet && asPts && !soft && !how.mirror) floorPass();
    if (net.links && P.netgain > 0.001) {
      // links add light; in points mode they are hidden by points in front of them, without hiding anything themselves
      gl.useProgram(linkProg.prog); setU(linkProg.U); const every = f => { for (const q of copies) if (q.part !== 'sky') { put(linkProg.U, q); f(); } };
      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); gl.depthMask(false);   // light adds to the colour and leaves see-through parts see-through

      const web = gain => {
      gl.uniform1f(linkProg.U.uNetGain, gain); gl.uniform1f(linkProg.U.uIsPoint, 0);
      gl.uniform1f(linkProg.U.uLineW, P.linew * Math.max(1, h / 720));
      gl.bindVertexArray(net.lineVao); every(() => gl.drawArrays(gl.TRIANGLES, 0, net.links * 6));
      gl.uniform1f(linkProg.U.uIsPoint, 1);
      gl.bindVertexArray(net.markVao); every(() => gl.drawArrays(gl.POINTS, 0, net.marks));
      };
      web(P.netgain);
      if (soft) { gl.depthFunc(gl.GREATER); web(P.netgain * (soft > 1 ? 0.7 : 1 - P.ptop)); gl.depthFunc(gl.LESS); }      // (through see-through points the web behind them shows)
      gl.depthMask(true); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    // a click: what is under it? A ripple starts there, from the next frame on
    if (!how.mirror) for (const t of S.taps.splice(0)) {
      const tx = t.x * aspect * th, ty = t.y * th, r = rayTo(tx, ty); let far = P.focus * un;
      if (asPts) far = depthUnder(t.x * .5 + .5, t.y * .5 + .5, w, h) || 30 * un;                    // (the sky: well away)
      const k = Math.min(far, 60 * un) * Math.hypot(1, tx, ty), p = [c.x + r[0] * k, c.y + r[1] * k, c.z + r[2] * k]; S.rings.push({p: warp ? warp.from(p) : p, t: S.clock});
    }
    if (nL > 0 && P.haze > 0.001) {
      gl.useProgram(haloProg.prog);
      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); gl.depthMask(false);   // light adds to the colour and leaves see-through parts see-through

      gl.bindVertexArray(postVao);
      gl.uniformMatrix4fv(haloProg.U.uView, false, V); gl.uniformMatrix4fv(haloProg.U.uProj, false, PR);
      gl.uniform1f(haloProg.U.uHSize, (0.7 + 0.5 * P.haze) * un);
      for (let i = 0; i < nL; i++) {
        gl.uniform3f(haloProg.U.uHPos, lpos[i * 3], lpos[i * 3 + 1], lpos[i * 3 + 2]);
        // halos keep the light's tint whatever its power, and fade out as a light comes close to the eye
        const near = Math.max(0, Math.min(1, (Math.hypot(lpos[i * 3] - c.x, lpos[i * 3 + 1] - c.y, lpos[i * 3 + 2] - c.z) - 1.5 * un) / (5 * un)));
        const hk = 0.45 * P.haze * near / Math.max(P.light, 1e-3);
        gl.uniform3f(haloProg.U.uHCol, lcol[i * 3] * hk, lcol[i * 3 + 1] * hk, lcol[i * 3 + 2] * hk);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.depthMask(true); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
  }


    /* a scan that climbs each building by itself: the map of the buildings, and how far it has got on each now (rise.js). They stay on units of their own */
    let risen = null; const wideOf = (P, each = scan.kind === 3) => P.scanw * (each ? scene.plots.usual / 20 / Math.max(1, P.riselines || 1) ** 0.6 : scene.unit);      // (as buildings go, not as people do)
    function plotsTo(U) {
      if (U.uPlot == null) return; const g = scan.kind === 3 ? scene.plots : null; gl.uniform1i(U.uPlot, 16); gl.uniform1i(U.uClimbs, 17); if (!g) return;
      gl.uniform4f(U.uPlotA, g.x, g.z, 1 / g.cell, g.sides ? 2 : g.wraps ? 1 : 0); gl.uniform2f(U.uPlotB, g.nx, g.nz);
    }
    function riseUp(P, S) {
      const g = scene.plots; if (!g.tex) { g.tex = dataTexture(gl, gl.R16UI, gl.RED_INTEGER, gl.UNSIGNED_SHORT, g.ids, g.nz, g.nx); scene.plotTex = g.tex; } if (!risen) risen = dataTexture(gl, gl.RGBA32F, gl.RGBA, gl.FLOAT, null, 2, 2048);
      const D = SplatTide.riseNow(g, P, S, wideOf(P, true)); bind(16, g.tex); bind(17, risen); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 2048, 2, gl.RGBA, gl.FLOAT, D); gl.activeTexture(gl.TEXTURE0);
    }
    /* the scan's sheet of light: which way it faces, how far it has come */
    function scanNow(P, S, c) {
      const un = scene.unit, H = scene.home, lp = c.face != null ? loopOf(scene, P) : null, face = c.face != null ? c.face : c.yaw - (P.cam === 'path' ? 0 : S.user.yaw + P.yaw * Math.PI / 180), far = P.scanreach, way = P.scanway;
      const t = S.scanT / 6, back = P.scanmove === 'back' && way !== 'round', u = back ? 1 - Math.abs(1 - (t % 2)) : t % 1, home = back && t % 2 > 1;
      const o = {n: [0, 1, 0], o: [c.ground !== undefined ? c.x : H.x, c.ground !== undefined ? c.ground : scene.ground, c.ground !== undefined ? c.z : H.z], kind: 0, sign: 1, pos: 0, fade: 1, way: {from: 0, len: 2 * Math.PI, how: 2, secs: 6 / Math.max(P.scansp, 1e-3), again: t >= 1, out: 0, up: 0}};      // (way: what its wake goes by)
      if (way === 'each' && P.scan > 0 && SplatTide.plotsOf && SplatTide.plotsOf(scene)) { o.kind = 3; riseUp(P, S); return o; }
      let lo = -28, hi = 28, turn = false;
      if (way === 'up' || way === 'down' || way === 'each') { lo = -1; turn = way === 'down'; }
      else if (way === 'right' || way === 'left') { o.n = [Math.cos(face), 0, Math.sin(face)]; if (lp) { hi = lp.width / un / 2 + 3; lo = -hi; } turn = way === 'left'; }
      else if (way === 'away' || way === 'near') { o.n = [Math.sin(face), 0, -Math.cos(face)]; lo = 0; hi = 36; turn = way === 'near'; }
      else if (way === 'out' || way === 'in') { o.kind = 1; lo = 0; hi = 36; turn = way === 'in'; }
      else if (way === 'round') { o.kind = 2; o.pos = u * 2 * Math.PI; return o; }
      else { const a = P.scantilt * Math.PI / 180, b = P.scanturn * Math.PI / 180, st = Math.sin(a); o.n = [Math.cos(a) * Math.cos(b), st, Math.cos(a) * Math.sin(b)]; lo = -28 + 27 * st; }
      // over the last part of its way it fades to nothing, and it comes up again more quickly; one that comes back fades at both ends alike
      const ramp = (x, len) => { const q = Math.max(0, Math.min(1, x / len)); return q * q * (3 - 2 * q); };
      if (P.scanfade > 0.001) o.fade = ramp(1 - u, P.scanfade) * ramp(u, back ? P.scanfade : P.scanfade * 0.25);
      if (lo < 0 && lo > -5) hi *= far; else { lo *= far; hi *= far; }
      o.pos = (turn ? hi + (lo - hi) * u : lo + (hi - lo) * u) * un; o.sign = turn !== home ? -1 : 1;
      Object.assign(o.way, {from: (o.sign < 0 ? hi : lo) * un, len: Math.max(1e-3, hi - lo) * un, how: back ? 1 : 0, out: P.scanfade, up: back ? P.scanfade : P.scanfade * 0.25}); return o;
    }
    const scanStrength = (s, x, y, z, w, q) => {
      if (s.kind === 3) { const g = scene.plots, i = SplatTide.plotAt(g, q[0], q[2]); if (!i) return 0; const D = g.now, d = Math.min(...[8193, 8194].map(k => { const d = q[1] - D[i * 4] - D[k + i * 4] / D[8192 + i * 4]; return Math.abs(d < 0 ? d + D[i * 4 + 2] * Math.min(D[i * 4 + 3] - 1, Math.round(-d / D[i * 4 + 2])) : d); })); w = Math.max(w * g.usual / 20 / scene.unit, w); return Math.exp(-d * d / (w * w)); }
      const a = x - s.o[0], b = y - s.o[1], e = z - s.o[2]; let d = s.kind === 0 ? a * s.n[0] + b * s.n[1] + e * s.n[2] - s.pos : Math.hypot(a, e) - s.pos;
      if (s.kind === 2) { d = Math.atan2(e, a) - s.pos; d = (d - 2 * Math.PI * Math.floor(d / 2 / Math.PI + 0.5)) * Math.max(Math.hypot(a, e), 1.5 * scene.unit); }
      return s.fade * Math.exp(-d * d / (w * w));
    };

    const movedBeam = (M, b) => { const g = scene.bend; b.p = g.spot(M, b.p); b.foot = g.spot(M, b.foot); b.ax = g.way(M, b.ax); return b; };

    /* The lasers that shine now. Each flash is worked out from its number, so the same moment has the same flashes; where it stands is settled when it
       is first seen (ahead of the camera then) and it stays planted there. S.beats, S.spb: the beat, and how long one lasts */
    const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
    function beamsNow(P, S, c) {
      if (!(P.laser > 0.001)) { S.beams.clear(); return []; }
      const un = scene.unit, on = P.lason, burst = Math.round(P.lasburst), due = [], longest = P.laslen * 1.3;
      if (on === 'auto') for (let n = Math.floor(S.lasT); n >= 0 && (S.lasT - n - 1) / P.lasrate < longest && due.length < 40; n--) due.push([n, (S.lasT - n - 0.8 * hash(n, 1)) / P.lasrate, 1]);
      else if (on === 'beat' || on === 'bar') { const div = on === 'bar' ? 4 : 1; for (let b = Math.floor(S.beats / div); b >= 0 && ((S.beats - b * div) * S.spb) < longest + 0.5 && due.length < 40; b--) for (let j = 0; j < burst; j++) due.push([1e5 + b * 16 + j, (S.beats - b * div) * S.spb - j * 0.035, 1]); }
      for (const q of S.struck) for (let j = 0; j < burst; j++) due.push([3e5 + q.n * 16 + j, S.clock - q.t - j * 0.035, q.s]);
      const out = [], live = new Set();
      due.sort((a, b) => a[1] - b[1]);
      for (const [n, age, s] of due) {
        const life = P.laslen * (0.7 + 0.6 * hash(n, 3)); if (age < 0 || age >= life || out.length >= 12) continue;
        live.add(n); let b = S.beams.get(n); if (!b) S.beams.set(n, b = plant(P, c, n));
        const env = Math.min(1, age / 0.03) * Math.pow(1 - age / life, 1.8);                                    // on at once, then a long fade
        const col = P.lascol === 'own' ? P.lasrgb : P.pal[Math.floor(hash(n, 9) * 5)], top = Math.max(...col, 0.05);
        out.push({n, p: b.p, foot: b.foot, ax: b.ax, len: b.len, w: P.laser * env * s * (0.65 + 0.35 * hash(n, 8)), col: col.map(v => v / top)});
      }
      for (const n of S.beams.keys()) if (!live.has(n)) S.beams.delete(n);
      return out;
    }
    function plant(P, c, n) {
      if (scene.bend) {      // it stands on the street, whichever way up that is there
        const un = scene.unit, ahead = scene.bend.dot(c.look, c.axes.T) < 0 ? -1 : 1, q = scene.bend.at(c.s + ahead * (3 + hash(n, 4) * (P.lasfar - 3)) * un, 0, 0, 3), M = scene.bend.over(q.level, c.level), w = Math.max(-1, Math.min(1, (hash(n, 5) * 2 - 1) * P.lasspread / 6)) * scene.bend.wide * 0.84;
        const lean = P.laslean * Math.PI / 180 * (P.laslean >= 89 ? 1 : 0.4 + 0.6 * hash(n, 6)), a = hash(n, 7) * 2 * Math.PI, k = Math.sin(lean), up = scene.bend.way(M, q.up), rt = scene.bend.way(M, q.right), fw = [up[1] * rt[2] - up[2] * rt[1], up[2] * rt[0] - up[0] * rt[2], up[0] * rt[1] - up[1] * rt[0]], ax = up.map((v, i) => v * Math.cos(lean) + rt[i] * k * Math.cos(a) + fw[i] * k * Math.sin(a)), len = 24, off = 0.5 * len * k * k;
        const foot = scene.bend.spot(M, q.foot).map((v, i) => v + rt[i] * w + up[i] * k * hash(n, 10) * 3 * un); return {ax, len, foot, p: foot.map((v, i) => v - ax[i] * (off + 0.3 * un))};
      }
      const un = scene.unit, lp = c.face != null ? loopOf(scene, P) : null, z = (3 + hash(n, 4) * (P.lasfar - 3)) * un, side = (hash(n, 5) * 2 - 1) * P.lasspread; let x, y, zz;
      if (lp) { const back = c.look[0] * Math.sin(c.face) - c.look[2] * Math.cos(c.face) < 0 ? -1 : 1, s = lp.nearest(c.x, c.z, c.k).s + z * back, p = lp.place(s), f = lp.facing(s), w = Math.max(-1, Math.min(1, side / 6)) * lp.width * 0.42;
        x = p[0] + Math.cos(f) * w; zz = p[1] + Math.sin(f) * w; y = groundAt(scene, x, zz, c.ground, lp, p[2]); }
      else { const f = c.yaw; x = c.x + Math.sin(f) * z + Math.cos(f) * side * un; zz = c.z - Math.cos(f) * z + Math.sin(f) * side * un; y = groundAt(scene, x, zz, c.ground !== undefined ? c.ground : scene.ground, null, 0); }
      // upright, or leaning over its own way: it stands on what is under it. One that lies flat crosses at some height, and runs both ways from there
      const lean = P.laslean * Math.PI / 180 * (P.laslean >= 89 ? 1 : 0.4 + 0.6 * hash(n, 6)), a = hash(n, 7) * 2 * Math.PI, k = Math.sin(lean), ax = [k * Math.cos(a), Math.cos(lean), k * Math.sin(a)], len = 90 * un, flat = k > 0.996, off = flat ? 0.5 * len : 0;
      const foot = [x, y + (flat ? hash(n, 10) * 3 * un : 0), zz]; return {ax, len, foot, p: foot.map((v, i) => v - ax[i] * (off + 0.3 * un))};
    }
    function beamsTo(U, P, warp, over) {
      const A = new Float32Array(96), B = new Float32Array(96), C = new Float32Array(96), D = new Float32Array(48), un = scene.unit;
      (warp ? beams.map(b => { const foot = warp.to(b.foot, over), ax = warp.way(b.foot, b.ax, over), off = Math.hypot(...b.foot.map((v, i) => v - b.p[i])); return {...b, ax, p: foot.map((v, i) => v - ax[i] * off)}; }) : beams).forEach((b, i) => { A.set([...b.p, b.w], i * 4); B.set([...b.ax, b.len], i * 4); C.set([...b.col, b.reach || P.lasreach * un], i * 4); D.set([b.wide || P.laswidth * 0.03 * un, b.haze === undefined ? P.lashaze : b.haze], i * 2); });
      gl.uniform4fv(U.uBeamA, A); gl.uniform4fv(U.uBeamB, B); gl.uniform4fv(U.uBeamC, C); if (U.uBeamD) gl.uniform2fv(U.uBeamD, D);
    }
    // the beams and the lit air over a picture of the scene. y: the wet floor's height, when it is the picture in the floor
    // up: -1 for the picture in the floor
    function skyPass(P, c, fovy, as, up) {
      const th = Math.tan(fovy / 2), f = [Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), -Math.cos(c.yaw) * Math.cos(c.pitch)], {r, u} = sides(f, c.roll), U = panoProg.U;
      gl.useProgram(panoProg.prog); bind(3, scene.skyPic); gl.uniform1i(U.uSky, 3);
      gl.uniform3f(U.uF, f[0], up * f[1], f[2]); gl.uniform3f(U.uR, r[0] * th * as, up * r[1] * th * as, r[2] * th * as); gl.uniform3f(U.uU, u[0] * th, up * u[1] * th, u[2] * th);
      gl.uniform3fv(U.uHor, scene.bg); gl.uniform1f(U.uFade, Math.exp(-15 * P.fog)); draw3(); bind(3, null);
    }
    function beamPass(to, P, S, c, fovy, y) {
      const un = scene.unit, th = Math.tan(fovy / 2), as = to.w / to.h, {f, r, u} = axesOf(c), warp = warpOf(scene, P, c), flip = y != null && !warp, m = v => flip ? [v[0], -v[1], v[2]] : v, U = beamProg.U;
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.flat); gl.viewport(0, 0, to.w, to.h); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
      gl.bindVertexArray(postVao); gl.useProgram(beamProg.prog); bind(3, to.rb); gl.uniform1i(U.uDepth, 3); gl.uniform1f(U.uHas, P.mode === 1 || y != null || scene.bed || scene.store.map ? 1 : 0);
      gl.uniform3f(U.uEye, c.x, flip ? 2 * y - c.y : c.y, c.z); gl.uniform3fv(U.uF, m(f)); gl.uniform3fv(U.uR, m(r).map(v => v * th * as)); gl.uniform3fv(U.uU, m(u).map(v => v * th));
      gl.uniform1f(U.uNear, 0.1 * un); gl.uniform1f(U.uFar, 3000 * un); gl.uniform1f(U.uUnit, un); gl.uniform1f(U.uFog, P.fog / un);
      gl.uniform1f(U.uPx, 1.1 * 2 * th / to.h); gl.uniform1f(U.uN, beams.length); gl.uniform1f(U.uAsm, S.asm); gl.uniform1f(U.uSeed, (S.clock * 7.31) % 1 * 90); beamsTo(U, P, warp, y); draw3();
      bind(3, null); gl.disable(gl.BLEND);
    }

    /* Things in the picture that something else may want to follow (a tracker): [{ x, y (0..1 from the top left), w (how strong, 0..1), id }].
       kind: 'lasers', 'lights', 'scan' (spots the scan is passing over) or 'marks' (of the network). In Points, what is hidden behind something is left out */
    function spots(kind) {
      const L = last; if (!L || !L.V || !scene) return [];
      const {V, PR, P, c} = L, un = scene.unit, out = [], warp = warpOf(scene, P, c);
      if (L.peekAt !== L && P.mode === 1) {
        const pw = 128, ph = 72; if (!T.peek) T.peek = target(pw, ph);
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(postVao); pass(peekProg, T.peek.fbo, pw, ph, T.scene.rb); gl.uniform1i(peekProg.U.uDepth, 3); draw3();
        const b = new Uint8Array(pw * ph * 4); gl.readPixels(0, 0, pw, ph, gl.RGBA, gl.UNSIGNED_BYTE, b); bind(3, null); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0);
        L.peek = {b, pw, ph}; L.peekAt = L;
      }
      const add = (x, y, z, w, id, slack = 1) => {
        const e = -(V[2] * x + V[6] * y + V[10] * z + V[14]); if (e < 0.3 * un || out.length >= 160) return;
        const u = (V[0] * x + V[4] * y + V[8] * z + V[12]) * PR[0] / e, v = (V[1] * x + V[5] * y + V[9] * z + V[13]) * PR[5] / e; if (Math.abs(u) > 0.98 || Math.abs(v) > 0.98) return;
        if (L.peek) { const {b, pw, ph} = L.peek, i = (Math.floor((v * 0.5 + 0.5) * ph) * pw + Math.floor((u * 0.5 + 0.5) * pw)) * 4, d = b[i] / 255 + b[i + 1] / 65025 + b[i + 2] / 16581375, n = 0.1 * un, f = 3000 * un;
          if (d < 0.9999 && 2 * n * f / (f + n - (d * 2 - 1) * (f - n)) < e * 0.94 - slack * un) return; }
        // the lens' bulge moves things outward
        const cx = u / 2, cy = v / 2, as = L.w / L.h; let q = 1; for (let i = 0; i < 4; i++) { const r2 = ((cx * q * as) ** 2 + (cy * q) ** 2) / (0.25 * (as * as + 1)); q = 1 / (1 - P.bend * 0.22 * (1 - r2)); }
        const X = 0.5 + cx * q, Y = 0.5 - cy * q; if (X > 0.01 && X < 0.99 && Y > 0.01 && Y < 0.99) out.push({x: X, y: Y, w: Math.max(0, Math.min(1, w)), id});
      };
      if (kind === 'lasers' && warp) for (const b of beams) add(...warp.to(b.foot), 0.3 + 0.7 * Math.min(1, b.w), b.n, 0.5);
      else if (kind === 'lasers') for (const b of beams.filter(b => !b.street)) add(b.foot[0], scene.bend ? b.foot[1] : Math.max(b.foot[1], c.y - 0.4 * un), b.foot[2], 0.3 + 0.7 * Math.min(1, b.w), b.n, 0.5);
      else if (kind === 'events') { const m = scene.store.map, up = m && P.mode !== 1 ? P.mprelief : 0; if (m) for (const e of [...(L.S.heads || []), ...(L.S.lit || [])]) { let hid = false; if (up > 0.001) for (let i = 1; i < 24 && !hid; i++) { const k = i / 25; hid = c.y + (e.y - c.y) * k < SplatTide.mapLand(m, c.x + (e.x - c.x) * k, c.z + (e.z - c.z) * k, up) - 0.5; } if (!hid && Math.hypot(e.x - c.x, e.z - c.z) < P.mpfar * 1.3) add(e.x, e.y, e.z, e.w, e.id, 1.5); } }
      else if (kind === 'lights') { for (let i = 0; i < L.lights.n; i++) add(...L.lights.pos.slice(i * 3, i * 3 + 3), 0.9, i, 0.3); }
      else {
        const marks = kind === 'marks', src = marks ? net.pos : scene.pts.pos, step = marks ? 5 : 3, n = !src ? 0 : Math.min(marks ? net.marks : scene.pts.n, 5000); if (!marks && !(P.scan > 0.001)) return out;
        L.copies.forEach((q, k) => { if (q.part === 'sky') return; const m = q.m, at = m.R ? (x, y, z) => scene.bend.spot(m, [x, y, z]) : (a, y, z) => { const p = [m.c * a - m.s * z + m.x, y + m.y, m.s * a + m.c * z + m.z]; if (scene.store.map && P.mode !== 1) p[1] += SplatTide.mapLand(scene.store.map, p[0], p[2], P.mprelief); return p; };
          for (let i = 0; i < n; i++) { const p = at(src[i * step], src[i * step + 1], src[i * step + 2]), [x, y, z] = warp ? warp.to(p) : p, d = Math.hypot(x - c.x, y - c.y, z - c.z); if (d > 40 * un || warp && Math.abs(p[2] - warp.z) > warp.reach) continue;
            const w = marks ? 0.35 + 0.65 * Math.exp(-d / (9 * un)) : scanStrength(scan, ...p, Math.max(P.scanw, 0.35) * un, src.subarray ? src.subarray(i * step, i * step + 3) : src.slice(i * step, i * step + 3)); if (w > 0.35) add(x, y, z, marks ? w : 0.4 + 0.6 * w * (0.5 + 0.5 * hash(i, 2)), (q.k || 0) * n + i); } });
      }
      return out;
    }

    return {
      get scene() { return scene; }, look: [0, 0, -1], pose: null, spots,
      setScene(s) { scene = s; gen++; busy = false; coming = null; lastSort = null; drawn = 0; net.key = ''; T.fresh = true; if (worker) worker.postMessage({pos: s.pos, leaf: leafOf(s), face: faceOf(s), kinds: kindsOf(s)}); },
      // P.clear: only the scene is drawn, on nothing, to lay over other pictures. P.bg: the colour behind it (P.sky: the scene's own sky instead, where it has one)
      render(out, w, h, P, S) {
        // x-ray that cuts in: the whole picture is drawn that way for this frame, or a second picture is, and parts of it are laid over
        const cut = floats ? xrayNow(P, S) : null, rays = cut && Object.assign({}, P, {mode: 1, ptlook: 'xray', wet: 0, mosaic: 0, dens: P.dens * 0.45, xpower: P.xpower * 0.4, bloom: P.bloom * 0.4, glowwide: P.glowwide * 0.3, streak: P.streak * 0.4});      // (with fewer points, so that the picture doesn't falter as it comes, and dimmer than when it stays: it comes out of the dark)
        if (cut && cut.all) P = rays; const parts = cut && !cut.all && softOf(P) !== 3;
        flicker(P, S); if (scene.store.map && P.mode === 1) theMap().dye(scene, P);
        if (softOf(P) === 2) P = Object.assign({}, P, {air: P.air * (1 - 0.8 * P.ptdark), fog: P.fog * (1 - 0.5 * P.ptdark)});      // (daylight haze would wash the lights out)
        const hand = P.shutter > 0.001 && floats && (P.shuthand > 0 || P.shutzoom || P.shutturn) ? openCamera(P, S) : null; if (hand) P = Object.assign({}, P, {yaw: P.yaw + hand.yaw * 180 / Math.PI, pitch: P.pitch + hand.pitch * 180 / Math.PI, hand});
        const c = pose(scene, P, S), aspect = w / h; if (hand) c.roll = (c.roll || 0) + hand.roll; if (S.rollT) c.roll = (c.roll || 0) + S.rollT % 360 * Math.PI / 180;      // (the constant roll, on top of leaning into turns)
        this.roll = c.roll || 0;
        this.look = c.look; this.pose = c.spot ? {...c.spot, fov: c.fov, focus: c.focus} : c;
        if (scene.bend) { if (S.level != null && S.level !== c.level && S.levelOf === scene) { const M = scene.bend.over(S.level, c.level); S.rings = S.rings.map(r => ({...r, p: scene.bend.spot(M, r.p)})); for (const b of S.beams.values()) movedBeam(M, b); } S.level = c.level; S.levelOf = scene; }      // (what stands about goes over into the next level's frame)
        if (c.over > 0) P = Object.assign({}, P, {focus: P.focus + (c.y / scene.unit - P.focus) * Math.min(1, c.over * 1.6), aperture: P.aperture * (1 - c.over)});      // (over the map: sharp all over from the top)
        if (c.fov && P.camlens !== 'own') P = Object.assign({}, P, {fov: c.fov, focus: c.focus});              // the views carry their own lens
        const key = [P.nodes, P.partners, P.nreach].join();
        if (key !== net.key) { net.key = key; buildNetwork(gl, scene, net, P); }
        if (P.mode !== 1) startWorker();
        if (S.fresh) T.fresh = true;
        ensureTargets(w, h, P.mode === 1 && P.echo > 0.001, P); if (parts) { ensureTargets(w, h, false, rays); if (!T.cut) T.cut = target(w, h, true); }
        // lens breathing: the field of view drifts slowly in and out, like a lens hunting for focus
        let fovy = lensOf(P.fov, h, aspect, S.ref) * Math.PI / 180 * (1 + P.breath * (0.022 * Math.sin(S.clock * 0.31) + 0.012 * Math.sin(S.clock * 0.83 + 1.3))); if (hand) fovy = Math.min(2.6, 2 * Math.atan(Math.tan(fovy / 2) * hand.zoom));
        sun = sunNow(P); skyOf(P);
        trackCamera(c, h / (2 * Math.tan(fovy / 2)), w, h, scene.unit);
        // the scene's own sky: a picture of it behind the points, or its splats themselves. The fog then fades to its colour
        const far = P.away > 0 && !P.clear;      // (what is far away fades into one colour: then that is what lies behind everything)
        ownSky = !!(P.sky && scene.bg && scene.skyPic) && !far;
        const sky = P.mode === 1 && P.sky && scene.bg && !far;
        ground = far ? P.awayrgb : sky || ownSky ? scene.bg : P.bg;
        gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST); gl.colorMask(true, true, true, true); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.blendEquation(gl.FUNC_ADD);
        for (let i = 3; i < 7; i++) bind(i, null);
        const copies = copiesFor(P, c), wet = softOf(P) === 3 ? null : wetFloor(P, c); scan = scanNow(P, S, c); beams = beamsNow(P, S, c); if (scene.store.map) beams = beams.concat(SplatTide.streetFlashes(scene, P, S, c, 24 - beams.length)); last = {P, S, c, w, h, copies, fovy};
        // near an upward or downward corner the floor on its other side is wet too, with a mirror image of its own; how wet, grows as you come nearer
        let second = null;
        if (wet && scene.bend && c.gap < 15) {
          const g = scene.bend, M = g.over(c.level, c.other), k = Math.min(1, (15 - c.gap) / 9), go = v => g.way(M, v), [x, y, z] = g.spot(M, [c.x, c.y, c.z]), l = g.level(c.other), b = g.over(c.other, c.level), n = g.way(b, [0, 1, 0]);
          if (y > 0.1) { if (!T.mirror2) { T.mirror2 = target(T.mirror.w, T.mirror.h, true); bind(3, T.mirror2.tx); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); bind(3, null); }
            second = {P: Object.assign({}, P, {wet: P.wet * k * k * (3 - 2 * k)}), S: Object.assign({}, S, {rings: S.rings.map(r => ({...r, p: g.spot(M, r.p)})), taps: []}), c: {...c, x, y, z, look: go(c.look), right: go(c.right), up: go(c.up), level: c.other}, copies: l.copies, wet: {...wet, level: c.other}, image: T.mirror2,
              plane: [...n, g.dot(n, b.t)], beams: beams.map(q => movedBeam(M, {...q})), scan: {...scan, n: go(scan.n), o: g.spot(M, scan.o)}, lights: p => [0, 3, 6, 9, 12, 15].flatMap(i => g.spot(M, [...p.slice(i, i + 3)])),
              plates: l.plates.map(p => { const a = g.spot(b, p.lo), e = g.spot(b, p.hi); return {lo: a.map((v, i) => Math.min(v, e[i])), hi: a.map((v, i) => Math.max(v, e[i]))}; })}; }
        }
        const start = (to, w, h, up) => {
          gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, w, h); gl.depthMask(true);
          if (P.clear) gl.clearColor(0, 0, 0, 0); else gl.clearColor(ground[0], ground[1], ground[2], 1);
          gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          if ((sky || ownSky) && !P.clear) {
            gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(false);
            gl.bindVertexArray(postVao); if (scene.skyPic) skyPass(P, c, fovy, w / h, up); else { gl.useProgram(skyProg.prog);
            gl.uniform3fv(skyProg.U.uHor, scene.bg); gl.uniform3fv(skyProg.U.uTop, scene.bgTop); gl.uniform1f(skyProg.U.uPitch, up * c.pitch); gl.uniform1f(skyProg.U.uFovy, up * fovy); gl.uniform1f(skyProg.U.uLean, up * (c.roll || 0));
            draw3(); } gl.depthMask(true);
          }
        };
        if (wet) {      // first the picture in the floor, half as large
          const m = T.mirror; start(m.fbo, m.w, m.h, -1); drawScene(P, S, m.w, m.h, c, fovy, copies, {mirror: true, wet, to: m}); hazeOver(m, P, S, c, fovy, aspect, wet.y); if (beams.length) beamPass(m, P, S, c, fovy, wet.y);
          bind(3, m.tx); gl.generateMipmap(gl.TEXTURE_2D); bind(3, null);
          if (second) { const a = [beams, scan], m = T.mirror2, q = second; beams = q.beams; scan = q.scan; start(m.fbo, m.w, m.h, -1); drawScene(P, q.S, m.w, m.h, q.c, fovy, q.copies, {mirror: true, wet: q.wet, to: m}); hazeOver(m, P, S, q.c, fovy, aspect, q.wet.y); if (beams.length) beamPass(m, P, S, q.c, fovy, q.wet.y);
            bind(3, m.tx); gl.generateMipmap(gl.TEXTURE_2D); bind(3, null); [beams, scan] = a; }
        }
        veilPass(P, S, c, fovy, aspect);
        start(T.scene.fbo, w, h, 1);
        if (veil.on && !P.clear) {      // what lies behind everything: fog as far as it goes
          gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(false); gl.bindVertexArray(postVao); gl.useProgram(fogBack.prog); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, veil.tx[1]);
          gl.uniform1i(fogBack.U.uAir, 4); gl.uniform1f(fogBack.U.uClock, S.clock % 10); draw3(); gl.bindTexture(gl.TEXTURE_3D, null); gl.depthMask(true);
        }
        const own = misty(P); if (own) { hazeOver(T.scene, P, S, c, fovy, aspect, null); gl.bindFramebuffer(gl.FRAMEBUFFER, T.scene.fbo); gl.viewport(0, 0, w, h); }      // (then only the sky needs it here)
        drawScene(P, S, w, h, c, fovy, copies, {wet, second, to: T.scene}); if (!own && softOf(P) !== 3) { hazeOver(T.scene, P, S, c, fovy, aspect, null); if (softLand(P) && !softWalls(P)) softOver(P, w, h, S, fovy); sunOver(T.scene, P, c, fovy, aspect); } else if (own) sunOver(T.scene, P, c, fovy, aspect); if (beams.length) beamPass(T.scene, P, S, c, fovy);
        const lens = softWalls(P); if (softOf(P) !== 3) { if (!lens) linesOver(P, S, c, w, h, fovy, copies); trafficOver(P, S, c, w, h, fovy); streamsOver(P, S, c, w, h, fovy); neonOver(P, S, c, w, h, fovy); gridOver(P, S, c, w, h, fovy); roadOver(P, S, c, w, h, fovy);
          if (lens) { softOver(P, w, h, S, fovy); linesOver(P, S, c, w, h, fovy, copies); if (later) { gl.bindFramebuffer(gl.FRAMEBUFFER, T.scene.flat); gl.viewport(0, 0, w, h); later(); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); } } }
        if (parts) {
          start(T.cut.fbo, w, h, 1); drawScene(rays, S, w, h, c, fovy, copies, {wet: null, to: T.cut});
          gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.BLEND); gl.bindVertexArray(postVao); const p = programs(gl).cutProg; pass(p, T.scene.fbo, w, h, T.cut.tx); gl.uniform1i(p.U.uTex, 3); gl.uniform4f(p.U.uCut, cut.seed, P.xpart, aspect, 0); draw3(); gl.depthMask(true); bind(3, null);
        }
        postProcess(out, w, h, P, S);
        gl.bindVertexArray(null); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0);
      },
      dispose() {
        drop(); veilDrop(); if (airTex) gl.deleteTexture(airTex); if (lamps.tex) gl.deleteTexture(lamps.tex); if (hall.tex) gl.deleteTexture(hall.tex); if (risen) gl.deleteTexture(risen); if (worker) worker.terminate();
        [...nowBufs, ...nextBufs, net.lineBuf, net.markBuf].forEach(b => gl.deleteBuffer(b)); [postVao, splatVao, net.lineVao, net.markVao].forEach(v => gl.deleteVertexArray(v));
      },
    };
  }

  globalThis.SplatTide = Object.assign(globalThis.SplatTide || {}, {createScene, createView, loopOf, travel, stand, pathAt, pathTime, makeStore, flipStore, landAt, byte, POINTS});
})();
