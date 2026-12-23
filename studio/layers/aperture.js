/* Aperture: the gallery's Aperture as a layer (from experiments/aperture): a room of light. A panel floats behind an opening; light
   pours round it, moving lights travel the gap, shapes and whole walls light up, all worked out exactly (polygon lights clipped by
   the opening), with blurred reflections, haze and a film finish.
   [studio]: everything that flashes, jumps or picks a colour follows from the clock and the step's number, so any moment always looks
   the same; Smoothing follows the clock instead of the frame rate, a jump of the clock starts with several samples at once, and while the clock
   stands still the picture goes on getting cleaner, then rests; the pointer moves the view in Interact mode; Pulse › Sound hears the
   studio's sound. Left out: its own grain (there is a Grain effect), its old Grid FX (the Grid effect) and Randomize. */
import { program, draw, target } from '../core/gl.js';
import { watch } from './util.js';

const SCENE_FS = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2  uRes;
uniform float uRef;
uniform float uTime, uFrame;
uniform vec3  uCam, uTarget;
uniform float uFov;
uniform vec3  uBox;        // half-width, half-height, wall length
uniform float uGap;        // wall end to floating panel
uniform float uOver;       // how far the panel overhangs the opening
uniform vec3  uSeg[16];    // radiance coming through each piece of the gap
uniform vec3  uSegE[16];   // the same for the light grazing round the panel's edge: leans toward the moving lights
uniform float uPanelBounce, uPanelEdge, uPanelNorm;
uniform vec3  uAvg, uFill, uWallCol, uPanelCol;
uniform float uBounce, uGloss, uRough, uDisp, uRS, uWallGloss, uHaze, uSteps, uRing, uRingAmt, uEdgeAmt;
uniform sampler2D uHist;
uniform sampler2D uPatch;
// floating light elements: centre, half-axes U and V, emitted light, shape (0 disc, 1 rectangle or line)
uniform float uElN, uElView;
uniform vec3  uElC[16], uElU[16], uElV[16], uElE[16];
uniform float uElT[16];
// whole walls that glow: 0 ceiling, 1 right, 2 floor, 3 left
uniform vec3  uWallE[5];   // 0 ceiling, 1 right, 2 floor, 3 left, 4 the back panel
uniform float uWallLit, uWallView, uWallHaze;
uniform float uBlend;
// a small light map of the walls and panel, used only by the blurred reflections
uniform sampler2D uLMap;
uniform vec3 uLMDim;
uniform vec2 uLMSize;
uniform float uZB;

#define PI 3.14159265

// the perimeter of the cavity behind the opening: the panel overhangs it by uOver on every side
vec2 sideP(float side, float f){
  float W = uBox.x + uOver, H = uBox.y + uOver;
  if (side < 0.5) return vec2(-W + 2.0*W*f,  H);
  if (side < 1.5) return vec2( W,  H - 2.0*H*f);
  if (side < 2.5) return vec2( W - 2.0*W*f, -H);
  return vec2(-W, -H + 2.0*H*f);
}
vec3 sideN(float side){
  if (side < 0.5) return vec3(0.,-1.,0.);
  if (side < 1.5) return vec3(-1.,0.,0.);
  if (side < 2.5) return vec3(0.,1.,0.);
  return vec3(1.,0.,0.);
}
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }

// one edge of Lambert's polygon formula, in the numerically stable form (theta / sin theta fitted, no division by
// the cross product's length): stays finite right up against a corner, where the plain form throws bright specks
float edgeFF(vec3 a, vec3 b, vec3 n){
  float x = dot(a, b), y = abs(x);
  float u = 0.8543985 + (0.4965155 + 0.0145206*y)*y;
  float v = 3.4175940 + (4.1616724 + y)*y;
  float r = u/v;
  float ts = x > 0.0 ? r : 0.5*inversesqrt(max(1.0 - x*x, 1e-7)) - r;
  return dot(cross(a, b), n)*ts*6.2831853;           // (the fit has 1/2pi folded in; the callers apply it)
}

/* Light reaches a point in the room only through the opening. For a receiver p, "the line from p to e crosses
   z = -L inside the opening" is four linear conditions on the emitter point e, so each piece of light is
   clipped to what p can see of it, exactly: that is what draws the hard wedges of light and shadow. */
vec4 PL[4];
void setPlanes(vec3 p){
  float W = uBox.x, H = uBox.y, K = p.z + uBox.z, sg = K < 0.0 ? -1.0 : 1.0;   // a receiver behind the opening looks the other way through it
  PL[0] = sg*vec4(-K, 0.0, -(W - p.x), (W - p.x)*p.z + p.x*K);
  PL[1] = sg*vec4( K, 0.0, -(W + p.x), (W + p.x)*p.z - p.x*K);
  PL[2] = sg*vec4(0.0, -K, -(H - p.y), (H - p.y)*p.z + p.y*K);
  PL[3] = sg*vec4(0.0,  K, -(H + p.y), (H + p.y)*p.z - p.y*K);
}
float pd(int j, vec3 e){ return dot(PL[j].xyz, e) + PL[j].w; }

// light from a polygon, clipped to the part that p can see through the opening when clip is on
float clipPolyFF(vec3 p, vec3 n, vec3 v[12], int cnt, bool clip){
  if (clip){
    for (int j = 0; j < 4; j++){
      float mx = -1e9, mn = 1e9;
      for (int i = 0; i < 12; i++){ if (i >= cnt) break; float d = pd(j, v[i]); mx = max(mx, d); mn = min(mn, d); }
      if (mx <= 0.0) return 0.0;                                 // hidden behind the frame
      if (mn < 0.0){
        vec3 w[12]; int m = 0;
        for (int i = 0; i < 12; i++){
          if (i >= cnt) break;
          vec3 a = v[i], b = v[i + 1 == cnt ? 0 : i + 1];
          float da = pd(j,a), db = pd(j,b);
          if (da >= 0.0 && m < 12){ w[m] = a; m++; }
          if ((da >= 0.0) != (db >= 0.0) && m < 12){ w[m] = mix(a, b, da/(da - db)); m++; }
        }
        cnt = m;
        for (int i = 0; i < 12; i++) v[i] = w[i];
        if (cnt < 3) return 0.0;
      }
    }
  }
  float f = 0.0;
  for (int i = 0; i < 12; i++){
    if (i >= cnt) break;
    int i2 = i + 1 == cnt ? 0 : i + 1;
    f += edgeFF(normalize(v[i]-p), normalize(v[i2]-p), n);
  }
  return abs(f);
}
float clippedFF(vec3 p, vec3 n, vec3 q0, vec3 q1, vec3 q2, vec3 q3, bool clip){
  vec3 v[12]; v[0]=q0; v[1]=q1; v[2]=q2; v[3]=q3;
  return clipPolyFF(p, n, v, 4, clip);
}
int elPoly(int k, out vec3 v[12]){
  vec3 c = uElC[k], U = uElU[k], V = uElV[k];
  if (uElT[k] < 0.5){
    for (int i = 0; i < 8; i++){ float a = float(i)*0.78539816; v[i] = c + U*cos(a) + V*sin(a); }
    return 8;
  }
  v[0] = c - U - V; v[1] = c + U - V; v[2] = c + U + V; v[3] = c - U + V;
  return 4;
}
bool elOn(int k){ vec3 e = uElE[k]; return max(e.r, max(e.g, e.b)) > 1e-4; }

// piece i of the ring of light behind the panel: in the panel's plane, from its edge out by uRing, facing the room
void ringQuad(int i, out vec3 q0, out vec3 q1, out vec3 q2, out vec3 q3){
  float fi = float(i), side = floor(fi*0.25), k = fi - side*4.0;
  float z1 = -uBox.z - uGap;
  vec2 A = sideP(side, k*0.25), B = sideP(side, (k+1.0)*0.25);
  vec2 grow = 1.0 + uRing/(uBox.xy + uOver);
  q0 = vec3(A, z1); q1 = vec3(B, z1); q2 = vec3(B*grow, z1); q3 = vec3(A*grow, z1);
}
// piece i of the light that spills round the panel's edge: the walls of the gap, from the panel back to the frame,
// facing inward. It grazes across the panel's face and, through the frame, throws sharp shadows into the room.
void edgeQuad(int i, out vec3 q0, out vec3 q1, out vec3 q2, out vec3 q3){
  float fi = float(i), side = floor(fi*0.25), k = fi - side*4.0;
  float z0 = -uBox.z, z1 = -uBox.z - uGap;
  vec2 A = sideP(side, k*0.25), B = sideP(side, (k+1.0)*0.25);
  q0 = vec3(A, z0); q1 = vec3(B, z0); q2 = vec3(B, z1); q3 = vec3(A, z1);
}
vec3 lightAt(vec3 p, vec3 n){
  vec3 E = vec3(0.0);
  bool inRoom = p.z > -uBox.z + 1e-4;
  setPlanes(p);
  for (int k = 0; k < 16; k++){                         // the floating elements: in the room, so only the panel sees them through the frame
    if (float(k) >= uElN) break;
    if (!elOn(k)) continue;
    vec3 v[12]; int c = elPoly(k, v);
    E += uElE[k]*clipPolyFF(p, n, v, c, !inRoom);
  }
  if (uWallLit > 0.5){                                  // glowing walls light the others, and the panel through the frame
    float W = uBox.x, H = uBox.y, z0 = -uBox.z, z1 = 1.0;
    for (int w = 0; w < 4; w++){
      vec3 e = uWallE[w];
      if (max(e.r, max(e.g, e.b)) < 1e-4) continue;
      if (dot(n, sideN(float(w))) > 0.5) continue;     // a wall doesn't light itself
      vec3 q0, q1, q2, q3;
      if (w == 0){ q0 = vec3(-W,H,z0); q1 = vec3(W,H,z0); q2 = vec3(W,H,z1); q3 = vec3(-W,H,z1); }
      else if (w == 1){ q0 = vec3(W,H,z0); q1 = vec3(W,-H,z0); q2 = vec3(W,-H,z1); q3 = vec3(W,H,z1); }
      else if (w == 2){ q0 = vec3(W,-H,z0); q1 = vec3(-W,-H,z0); q2 = vec3(-W,-H,z1); q3 = vec3(W,-H,z1); }
      else { q0 = vec3(-W,-H,z0); q1 = vec3(-W,H,z0); q2 = vec3(-W,H,z1); q3 = vec3(-W,-H,z1); }
      E += e*clippedFF(p, n, q0, q1, q2, q3, !inRoom);
    }
    vec3 eb = uWallE[4];                                // the back panel: reaches the room through the opening
    if (inRoom && max(eb.r, max(eb.g, eb.b)) > 1e-4){
      float Wo = W + uOver, Ho = H + uOver, zp = -uBox.z - uGap;
      E += eb*clippedFF(p, n, vec3(-Wo,-Ho,zp), vec3(Wo,-Ho,zp), vec3(Wo,Ho,zp), vec3(-Wo,Ho,zp), true);
    }
  }
  for (int i = 0; i < 16; i++){
    vec3 q0, q1, q2, q3;
    if (inRoom && uRingAmt > 0.0){ ringQuad(i, q0, q1, q2, q3); E += uSeg[i]*uRingAmt*clippedFF(p, n, q0, q1, q2, q3, true); }
    if (uEdgeAmt > 0.0){ edgeQuad(i, q0, q1, q2, q3); E += uSegE[i]*uEdgeAmt*(inRoom ? 1.0 : uPanelEdge)*clippedFF(p, n, q0, q1, q2, q3, inRoom); }
  }
  return E*(0.5/PI);
}
vec3 hazeAt(vec3 p){
  vec3 E = vec3(0.0);
  if (p.z < -uBox.z) return E;
  for (int w = 0; w < 4; w++){                          // a glowing wall lights the air in front of it
    vec3 e = uWallE[w];
    if (max(e.r, max(e.g, e.b)) < 1e-4) continue;
    float d = w == 0 ? uBox.y - p.y : w == 1 ? uBox.x - p.x : w == 2 ? p.y + uBox.y : p.x + uBox.x;
    E += e*uWallHaze*exp(-max(d, 0.0)*2.2);
  }
  {                                                     // the back panel lights the air in front of the opening
    vec3 eb = uWallE[4];
    if (max(eb.r, max(eb.g, eb.b)) > 1e-4){
      vec2 q = max(abs(p.xy) - uBox.xy*0.8, 0.0);
      E += eb*uWallHaze*0.8*exp(-(p.z + uBox.z)*0.9)*exp(-dot(q, q)*6.0);
    }
  }
  for (int k = 0; k < 16; k++){
    if (float(k) >= uElN) break;
    if (!elOn(k)) continue;
    vec3 nr = cross(uElU[k], uElV[k]);
    float area = (uElT[k] < 0.5 ? 2.828 : 4.0)*length(nr);
    vec3 d = p - uElC[k]; float r2 = dot(d,d);
    E += uElE[k]*area*abs(dot(normalize(nr), d))*inversesqrt(r2)/(r2 + 0.02)*0.5;
  }
  setPlanes(p);
  for (int i = 0; i < 16; i++){
    vec3 q0, q1, q2, q3; ringQuad(i, q0, q1, q2, q3);
    vec3 c = (q0+q1+q2+q3)*0.25;
    float area = length(cross(q1-q0, q3-q0));
    vec3 d = p - c; float r2 = dot(d,d);
    float ce = max(d.z*inversesqrt(r2), 0.0);
    if (min(min(pd(0,c),pd(1,c)),min(pd(2,c),pd(3,c))) >= 0.0) E += uSeg[i]*uRingAmt*(area*ce/(r2+0.03))*0.5;   // shafts: only where the light can reach
    edgeQuad(i, q0, q1, q2, q3);
    c = (q0+q1+q2+q3)*0.25;
    if (min(min(pd(0,c),pd(1,c)),min(pd(2,c),pd(3,c))) < 0.0) continue;
    float side = floor(float(i)*0.25);
    d = p - c; r2 = dot(d,d);
    ce = max(dot(sideN(side), d)*inversesqrt(r2), 0.0);
    E += uSegE[i]*uEdgeAmt*(length(cross(q1-q0, q3-q0))*ce/(r2+0.03));
  }
  return E;
}
vec3 sourceAt(float s){
  vec3 c = vec3(0.0); float ws = 0.0;
  for (int i = 0; i < 16; i++){
    float d = abs(s - (float(i)+0.5)*0.25); d = min(d, 4.0 - d);
    float w = exp(-d*d*28.0); c += uSeg[i]*w; ws += w;
  }
  return c/max(ws,1e-4);
}
float perimOf(vec2 q){
  float W = uBox.x, H = uBox.y;
  vec2 a = abs(q)/vec2(W,H);
  if (a.y >= a.x) return q.y > 0.0 ? clamp((q.x+W)/(2.0*W),0.,.999) : 2.0 + clamp((W-q.x)/(2.0*W),0.,.999);
  return q.x > 0.0 ? 1.0 + clamp((H-q.y)/(2.0*H),0.,.999) : 3.0 + clamp((q.y+H)/(2.0*H),0.,.999);
}

// faces: 0 top, 1 right, 2 floor, 3 left, 4 panel, 5 straight into the hidden light
float trace(vec3 ro, vec3 rd, out vec3 n, out float face){
  float W = uBox.x, H = uBox.y, Zw = -uBox.z, Zp = -uBox.z - uGap;
  float tx = abs(rd.x) > 1e-5 ? (sign(rd.x)*W - ro.x)/rd.x : 1e9;
  float ty = abs(rd.y) > 1e-5 ? (sign(rd.y)*H - ro.y)/rd.y : 1e9;
  if (tx < 1e8 && ro.z + rd.z*tx < Zw) tx = 1e9;      // walls stop at the opening: past it the ray carries on
  if (ty < 1e8 && ro.z + rd.z*ty < Zw) ty = 1e9;
  float tz = rd.z < -1e-5 ? (Zp - ro.z)/rd.z : 1e9;
  float t = tz; face = 4.0; n = vec3(0.,0.,1.);
  if (tx < t){ t = tx; face = rd.x > 0.0 ? 1.0 : 3.0; n = vec3(-sign(rd.x),0.,0.); }
  if (ty < t){ t = ty; face = rd.y > 0.0 ? 0.0 : 2.0; n = vec3(0.,-sign(rd.y),0.); }
  if (face > 3.5){
    vec3 p = ro + rd*t;
    if (t > 1e8 || abs(p.x) > W + uOver || abs(p.y) > H + uOver) face = 5.0;
  }
  for (int k = 0; k < 16; k++){                         // faces 6 and up: the floating elements
    if (float(k) >= uElN) break;
    if (!elOn(k)) continue;
    vec3 U = uElU[k], V = uElV[k], nr = cross(U, V);
    float dn = dot(rd, nr);
    if (abs(dn) < 1e-9) continue;
    float tt = dot(uElC[k] - ro, nr)/dn;
    if (tt <= 1e-4 || tt >= t) continue;
    vec3 q = ro + rd*tt - uElC[k];
    float a = dot(q, U)/dot(U, U), b = dot(q, V)/dot(V, V);
    bool hit = uElT[k] < 0.5 ? (a*a + b*b < 1.0) : (abs(a) < 1.0 && abs(b) < 1.0);
    if (hit){ t = tt; face = 6.0 + float(k); n = normalize(nr)*(dn > 0.0 ? -1.0 : 1.0); }
  }
  return t;
}

vec3 albedo(float face){ return face > 3.5 ? uPanelCol : uWallCol; }
// 32 patches of wall near the opening (4 walls x 4 depth bands x 2 halves): lit by the ring, they light everything else
void wallPatch(int j, out vec3 q0, out vec3 q1, out vec3 q2, out vec3 q3, out vec3 n){
  float W = uBox.x, H = uBox.y, L = uBox.z;
  int wall = j / 8, band = (j % 8) / 2, half_ = j % 2;
  float e0 = band == 0 ? 0.0 : band == 1 ? 0.06 : band == 2 ? 0.18 : 0.4;
  float e1 = band == 0 ? 0.06 : band == 1 ? 0.18 : band == 2 ? 0.4 : 0.8;
  float za = -L + L*e0, zb = -L + L*e1;
  float h = half_ == 0 ? -1.0 : 1.0;
  if (wall == 0 || wall == 2){
    float y = wall == 0 ? H : -H; n = vec3(0., wall == 0 ? -1. : 1., 0.);
    q0 = vec3(0., y, za); q1 = vec3(h*W, y, za); q2 = vec3(h*W, y, zb); q3 = vec3(0., y, zb);
  } else {
    float x = wall == 1 ? W : -W; n = vec3(wall == 1 ? -1. : 1., 0., 0.);
    q0 = vec3(x, 0., za); q1 = vec3(x, h*H, za); q2 = vec3(x, h*H, zb); q3 = vec3(x, 0., zb);
  }
}
vec3 bounceLight(vec3 p, vec3 n){
  if (uBounce <= 0.0) return vec3(0.0);
  bool behind = p.z < -uBox.z;
  if (behind) setPlanes(p);
  vec3 E = vec3(0.0);
  for (int j = 0; j < 32; j++){
    vec3 q0, q1, q2, q3, nn; wallPatch(j, q0, q1, q2, q3, nn);
    if (!behind && dot(nn, n) > -0.5) continue;       // a wall takes bounce only from the wall facing it: its own lights nothing of itself, and the patch steps of a neighbouring wall would flare along the seam
    vec3 rad = texelFetch(uPatch, ivec2(j, 0), 0).rgb;
    if (max(rad.r, max(rad.g, rad.b)) < 1e-5) continue;
    E += rad*clippedFF(p, n, q0, q1, q2, q3, behind);
  }
  return E*(0.5/PI)*uBounce;
}
vec3 surface(vec3 p, vec3 n, float face){
  if (face > 5.5){ int k = int(face - 5.5); return uElE[k]*uElView; }
  if (face > 4.5) return sourceAt(perimOf(p.xy))*1.5;
  vec3 q = p + n*0.001;
  if (face > 3.5) return albedo(face)*((lightAt(q, n) + bounceLight(q, n)*uPanelBounce)*uPanelNorm + uFill);   // the panel: same average brightness whatever the gradient
  vec3 glow = (face > 3.5 || p.z > -uBox.z) ? uWallE[int(face + 0.5)]*uWallView : vec3(0.0);   // a glowing wall or panel, seen directly
  return albedo(face)*(lightAt(q, n) + bounceLight(q, n) + uFill) + glow;
}
// where a point on a wall or the panel sits in the light map. Depth is warped so there is more detail near the opening.
vec2 lmUV(vec3 p, float face){
  float Z = uLMDim.x, X = uLMDim.y, Pn = uLMDim.z, W = uBox.x, H = uBox.y;
  if (face < 3.5){
    float sd = clamp((p.z + uBox.z)/(uBox.z + uZB), 0.0, 1.0);
    float u = pow(sd, 0.6);
    float v = (face < 0.5 || (face > 1.5 && face < 2.5)) ? (p.x + W)/(2.0*W) : (p.y + H)/(2.0*H);
    return vec2(clamp(u*Z, 0.5, Z - 0.5), face*X + clamp(v*X, 0.5, X - 0.5))/uLMSize;
  }
  float Wo = W + uOver, Ho = H + uOver;
  float a = (p.x + Wo)/(2.0*Wo), b = (p.y + Ho)/(2.0*Ho);
  return vec2(clamp(a*Pn, 0.5, Pn - 0.5), 4.0*X + clamp(b*Pn, 0.5, Pn - 0.5))/uLMSize;
}
vec3 surfaceR(vec3 p, vec3 n, float face){      // reflections: the same light, looked up from the map
  if (face > 5.5){ int k = int(face - 5.5); return uElE[k]*uElView; }
  if (face > 4.5) return sourceAt(perimOf(p.xy))*1.5;
  return texture(uLMap, lmUV(p, face)).rgb;
}
vec3 spectrum(float u){
  return clamp(vec3(1.5 - abs(u*4.0 - 0.5), 1.5 - abs(u*4.0 - 2.0), 1.5 - abs(u*4.0 - 3.5)), 0.0, 1.0);
}

// a blurred, optionally prismatic reflection
vec3 glossy(vec3 p, vec3 rd, vec3 n, float amount, vec2 seed){
  vec3 r = reflect(rd, n);
  vec3 tU = normalize(cross(r, abs(r.x) < 0.9 ? vec3(1.,0.,0.) : vec3(0.,0.,1.)));
  vec3 tV = cross(r, tU);
  vec3 acc = vec3(0.0), wsum = vec3(0.0);
  vec3 o = p + n*0.002;
  float N = uRS;
  for (int i = 0; i < 8; i++){
    if (float(i) >= N) break;
    float u = (float(i) + hash12(seed + float(i)*7.13))/N;
    float a = hash12(seed*1.7 + float(i)*3.1)*2.0*PI;
    float rr = sqrt(hash12(seed*2.3 + float(i)*5.7))*uRough;
    float spread = (u - 0.5)*uDisp;
    vec3 d = normalize(r + tU*(cos(a)*rr + spread) + tV*(sin(a)*rr + spread*0.4));
    if (dot(d, n) < 0.02) d = normalize(d + n*(0.02 - dot(d,n)));
    vec3 n2; float f2;
    float t2 = trace(o, d, n2, f2);
    vec3 c = surfaceR(o + d*t2, n2, f2);
    vec3 w = mix(vec3(1.0), spectrum(u), clamp(uDisp*5.0, 0.0, 1.0));
    acc += c*w; wsum += w;
  }
  return acc/max(wsum, vec3(1e-4));
}

void main(){
  vec2 jit = vec2(hash12(vec2(uFrame, 1.7)), hash12(vec2(2.9, uFrame))) - 0.5;   // sub-pixel jitter: accumulation antialiases
  vec2 uv = (gl_FragCoord.xy + jit*min(1.0, 1.0 - uBlend + 0.2) - 0.5*uRes)/uRef;
  vec3 fw = normalize(uTarget - uCam);
  vec3 rt = normalize(cross(fw, vec3(0.,1.,0.)));
  vec3 up = cross(rt, fw);
  vec3 rd = normalize(fw*(0.5/tan(uFov*0.5)) + uv.x*rt + uv.y*up);
  vec3 ro = uCam;
  vec2 seed = gl_FragCoord.xy + fract(uFrame*0.6180339)*vec2(173.0, 91.0);

  vec3 n; float face;
  float t = trace(ro, rd, n, face);
  vec3 p = ro + rd*t;
  vec3 col = surface(p, n, face);

  float fr = 0.04 + 0.96*pow(1.0 - max(dot(-rd,n),0.0), 5.0);
  if (face > 1.5 && face < 2.5 && uGloss > 0.0) col = mix(col, glossy(p, rd, n, uGloss, seed), uGloss*fr);
  else if (face < 3.5 && uWallGloss > 0.0) col = mix(col, glossy(p, rd, n, uWallGloss, seed + 31.0), uWallGloss*fr);

  if (uHaze > 0.0){
    float j = hash12(seed + 11.0);
    float tm = min(t, 24.0), dt = tm/uSteps;
    vec3 h = vec3(0.0);
    for (int i = 0; i < 12; i++){
      if (float(i) >= uSteps) break;
      h += hazeAt(ro + rd*(dt*(float(i)+j)));
    }
    col += h*dt*uHaze;
  }
  col = max(col, 0.0);
  vec3 hist = texture(uHist, gl_FragCoord.xy/uRes).rgb;
  o = vec4(mix(hist, col, uBlend), 1.0);
}`;

const LIB_MAIN = /void main\(\)\{[\s\S]*$/;
/* bake: one texel per point on a wall or the panel, lit in full */
const BAKE_FS = SCENE_FS.replace(LIB_MAIN, `void main(){
  vec2 f = gl_FragCoord.xy;
  float Z = uLMDim.x, X = uLMDim.y, Pn = uLMDim.z, W = uBox.x, H = uBox.y;
  vec3 p, n; float face;
  if (f.y < 4.0*X){
    if (f.x > Z){ o = vec4(0.0); return; }
    float w = floor(f.y/X), v = (f.y - w*X)/X;
    float z = -uBox.z + pow(f.x/Z, 1.0/0.6)*(uBox.z + uZB);
    if (w < 0.5){ p = vec3(-W + 2.0*W*v, H, z); n = vec3(0.,-1.,0.); face = 0.0; }
    else if (w < 1.5){ p = vec3(W, -H + 2.0*H*v, z); n = vec3(-1.,0.,0.); face = 1.0; }
    else if (w < 2.5){ p = vec3(-W + 2.0*W*v, -H, z); n = vec3(0.,1.,0.); face = 2.0; }
    else { p = vec3(-W, -H + 2.0*H*v, z); n = vec3(1.,0.,0.); face = 3.0; }
  } else {
    if (f.x > Pn){ o = vec4(0.0); return; }
    float Wo = W + uOver, Ho = H + uOver;
    p = vec3(-Wo + 2.0*Wo*f.x/Pn, -Ho + 2.0*Ho*(f.y - 4.0*X)/Pn, -uBox.z - uGap); n = vec3(0.,0.,1.); face = 4.0;
  }
  o = vec4(surface(p, n, face), 1.0);
}`);
const PATCH_FS = SCENE_FS.replace(/void main\(\)\{[\s\S]*$/, `void main(){
  int j = int(gl_FragCoord.x);
  vec3 q0, q1, q2, q3, n; wallPatch(j, q0, q1, q2, q3, n);
  vec3 c = (q0+q1+q2+q3)*0.25 + n*0.001;
  o = vec4(uWallCol*lightAt(c, n), 1.0);
}`);

/* ---- film look: bright pass, blur chain, final grade */
const BRIGHT_FS = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uRes;            // size of this (small) target
uniform float uExposure, uThresh;
void main(){
  vec2 uv = gl_FragCoord.xy/uRes, px = 0.5/uRes;
  vec3 c = (texture(uTex, uv + vec2(-px.x,-px.y)).rgb + texture(uTex, uv + vec2(px.x,-px.y)).rgb +
            texture(uTex, uv + vec2(-px.x, px.y)).rgb + texture(uTex, uv + vec2(px.x, px.y)).rgb)*0.25*uExposure;
  float l = max(c.r, max(c.g, c.b));
  float k = clamp(l - uThresh*0.5, 0.0, uThresh);         // soft knee
  float w = max(k*k/(4.0*uThresh + 1e-4), l - uThresh)/max(l, 1e-4);
  o = vec4(c*w, 1.0);
}`;
const BLUR_FS = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uRes, uDir;
void main(){
  vec2 uv = gl_FragCoord.xy/uRes, d = uDir/uRes;
  vec3 c = texture(uTex, uv).rgb*0.2270270;
  c += (texture(uTex, uv + d*1.3846154).rgb + texture(uTex, uv - d*1.3846154).rgb)*0.3162162;
  c += (texture(uTex, uv + d*3.2307692).rgb + texture(uTex, uv - d*3.2307692).rgb)*0.0702703;
  o = vec4(c, 1.0);
}`;
const POST_FS = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D uTex, uA, uB;
uniform vec2 uRes;
uniform float uExposure, uVignette, uTime, uBloom, uHal, uCA, uGradeAmt, uGrade, uFlash;
uniform vec3 uHalCol, uFlashCol;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(0.06711056,0.00583715)))); }
void main(){
  vec2 uv = gl_FragCoord.xy/uRes, dc = uv - 0.5;
  float r2 = dot(dc, dc);
  // colour fringing: red and blue land a touch apart, more toward the edges
  vec2 off = dc*uCA*(0.4 + 2.4*r2);
  vec3 c = vec3(texture(uTex, uv + off).r, texture(uTex, uv).g, texture(uTex, uv - off).b)*uExposure;
  vec3 a = texture(uA, uv).rgb, b = texture(uB, uv).rgb;
  vec3 aR = texture(uA, uv + off*3.0).rgb;
  c += aR*uHalCol*uHal;                                   // halation: a tight warm halo round highlights, as light scatters back off the film base
  c += (b*0.7 + a*0.3)*uBloom;                            // bloom: a wide soft glow
  c = aces(c);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  if (uGrade > 0.5 && uGrade < 1.5){                      // warm stock: teal shadows, warm highlights, gentle S-curve
    vec3 g = mix(c*vec3(0.88, 1.02, 1.1), c*vec3(1.1, 1.0, 0.86), smoothstep(0.1, 0.8, l));
    g = mix(g, g*g*(3.0 - 2.0*g), 0.45);
    c = mix(c, g, uGradeAmt);
  } else if (uGrade > 1.5 && uGrade < 2.5){               // cool stock: green-cyan shadows, magenta-leaning highlights, softer colour
    vec3 g = mix(c*vec3(0.9, 1.05, 1.0), c*vec3(1.04, 0.97, 1.05), smoothstep(0.1, 0.8, l));
    g = mix(vec3(dot(g, vec3(0.2126, 0.7152, 0.0722))), g, 0.82);
    c = mix(c, g, uGradeAmt);
  } else if (uGrade > 2.5){                               // bleach bypass: silver left in, so less colour and harder contrast
    vec3 g = mix(c, vec3(l), 0.55);
    g = mix(g, smoothstep(0.02, 0.98, g), 0.8);
    c = mix(c, g, uGradeAmt);
  }
  c *= 1.0 - uVignette*r2*1.6;
  c = pow(max(c, 0.0), vec3(1.0/2.2));
  c += (ign(gl_FragCoord.xy + fract(uTime*13.0)*vec2(113.0,71.0)) - 0.5)*1.5/255.0;
  c = mix(c, uFlashCol, uFlash);
  o = vec4(c, 1.0);
}`;

const PALETTES = {
  ganzfeld: ['#3a4dff', '#8c6cff', '#c7d2ff', '#2b7dff'],
  aten:     ['#ff4f8b', '#ffb347', '#9b5cff', '#ff7a3d'],
  skyspace: ['#4fd1ff', '#2b3cff', '#b8f1ff', '#6a5cff'],
  breathing:['#ff3355', '#ff9a5c', '#6b2cff', '#ff4fd8'],
  afrum:    ['#e8ecff', '#c8d0ff', '#ffffff', '#dfe6ff'],
  twilight: ['#ff8a3d', '#3b2cff', '#ff5fa2', '#1f9bff'],
};
const hex = h => [1,3,5].map(i => parseInt(h.slice(i,i+2),16)/255);
const lin = c => c <= 0.04045 ? c/12.92 : Math.pow((c+0.055)/1.055, 2.4);
function rgb2hsl([r,g,b]){
  const mx=Math.max(r,g,b), mn=Math.min(r,g,b), l=(mx+mn)/2; let h=0, s=0;
  if (mx!==mn){ const d=mx-mn; s = l>0.5 ? d/(2-mx-mn) : d/(mx+mn);
    h = mx===r ? (g-b)/d+(g<b?6:0) : mx===g ? (b-r)/d+2 : (r-g)/d+4; h/=6; }
  return [h,s,l];
}
function hsl2rgb([h,s,l]){
  if (!s) return [l,l,l];
  const q = l<0.5 ? l*(1+s) : l+s-l*s, p = 2*l-q;
  const f = t => { t=(t%1+1)%1; return t<1/6 ? p+(q-p)*6*t : t<1/2 ? q : t<2/3 ? p+(q-p)*(2/3-t)*6 : p; };
  return [f(h+1/3), f(h), f(h-1/3)];
}

const sl = (k, label, min, max, step, value, format, tip, extra) => Object.assign({ k, label, min, max, step, value, format, tip }, extra);
const ch = (k, label, value, options, tip) => ({ k, type: 'chips', label, value, options, tip });
const sub = (text) => ({ type: 'sub', text });
const note = (text) => ({ type: 'note', text });
const pct = v => Math.round(v * 100) + '%';
const f2 = v => v.toFixed(2);
const offOr = (fmt) => (v) => (v < 0.0005 ? 'off' : fmt(v));

const secs = (v) => v.toFixed(2) + ' s';
const times = (v) => '×' + v.toFixed(2);
const TABS = [
  { id: 'light', name: 'Light', groups: [
    { name: 'Gap light', rows: [
      sl('base', 'Glow', 0, 24, 0.01, 8, f2, 'The light that pours through the gap all round the floating panel, before the moving sources add to it.'),
      sl('ringamt', 'From behind', 0, 2, 0.01, 1, pct, 'Light from behind the panel that pours forward round it, past the frame, into the room. It never touches the panel’s face.'),
      sl('edgeamt', 'Round the edge', 0, 1, 0.005, 0.2, pct, 'Light spilling round the panel’s edge, inside the gap. It grazes across the panel, lighting its face in a gradient, and the frame cuts it into sharp shadows on the walls.'),
      sl('pgrad', 'Panel gradient', 0, 1, 0.01, 0.8, pct, 'How much the light grazing the panel comes from where the moving light is, instead of evenly from all round. Higher gives the panel a stronger fade from one side to the other, without making it brighter.'),
      sl('pgradk', 'Graze share', 0, 6, 0.05, 2.5, f2, 'With Panel gradient up, how much of the panel’s light is the grazing light (which fades across it) instead of the even bounced light.'),
    ] },
    { name: 'Glow colour', rows: [
      ch('bcol', 'Colour', 'palette', [['palette', 'Palette'], ['own', 'Own colour']], 'The colour of the glow round the panel: from the drifting palette, or your own swatch.'),
      { type: 'color', colors: [{ k: 'bc1', label: 'Glow', value: '#8c9cff' }, { k: 'bc2', label: 'Flash alt', value: '#ff3b6b' }] },
    ] },
    { name: 'Glow flash', rows: [
      ch('bstrobe', 'Flash', 'off', [['off', 'Off'], ['on', 'On']], 'The glow round the panel flashes on and off. The moving lights keep their own strobe (Strobe tab).'),
      ch('bsync', 'Clock', 'tempo', [['tempo', 'Tempo'], ['free', 'Free']]),
      sl('bdiv', 'Flashes per beat', 0.25, 8, 0.25, 1, v => (v < 1 ? '1/' + Math.round(1 / v) : String(v))),
      sl('brate', 'Free rate', 0.1, 30, 0.1, 4, v => v.toFixed(1) + ' Hz'),
      sl('bduty', 'On for', 0.02, 1, 0.01, 0.4, pct, 'How much of each step the glow stays lit.'),
      sl('bfloor', 'When off', 0, 1, 0.01, 0, pct, 'How much glow is left between flashes: 0 is fully dark.'),
      sl('balt', 'Alt chance', 0, 1, 0.01, 0, offOr(pct), 'How often a flash comes in the Flash alt colour above.'),
    ] },
    { name: 'Room', rows: [
      sl('bounce', 'Bounce', 0, 3, 0.01, 1.4, f2, 'Light thrown back off the lit walls, floor and ceiling. It is all that lights the panel’s face, which is why the panel reads darker than the walls round it.'),
      sl('fill', 'Fill', 0, 0.3, 0.001, 0.025, offOr(v => v.toFixed(3)), 'A faint even light everywhere, tinted from the palette.'),
      sl('haze', 'Haze', 0, 0.5, 0.001, 0.035, offOr(v => v.toFixed(3)), 'Air that the light from the gap shows up in.'),
    ] },
  ] },
  { id: 'sources', name: 'Sources', groups: [
    { name: 'Moving lights', rows: [
      sl('count', 'Count', 0, 4, 1, 1, v => String(Math.round(v)), 'Lights hidden behind the panel that travel round the gap.'),
      sl('strength', 'Strength', 0, 30, 0.01, 14, f2),
      sl('speed', 'Orbit speed', 0, 0.4, 0.001, 0.035, v => v.toFixed(3)),
      sl('spread', 'Spread', 0.08, 1.5, 0.01, 0.5, f2, 'How wide a stretch of the gap each light washes.'),
      sl('wobble', 'Wobble', 0, 1, 0.01, 0.3, pct, 'They drift back and forth as they go round.'),
      sl('breathe', 'Breathe', 0, 1, 0.01, 0, offOr(pct), 'Each light slowly swells and dims as it travels. Off keeps the light steady, so only its movement changes the room.'),
      sl('hops', 'Beat hops', 0, 1, 0.01, 0.25, offOr(pct), 'On each beat the lights jump on round the gap. Needs Pulse on (Time).'),
    ] },
    { name: 'Light colours', rows: [
      ch('lcol', 'Colours', 'palette', [['palette', 'From palette'], ['custom', 'Own colours']], 'Each moving light takes its colour from the palette, or from its own swatch below.'),
      { type: 'color', colors: [{ k: 'L1', label: 'Light 1', value: '#ff3b6b' }, { k: 'L2', label: 'Light 2', value: '#2fa8ff' }, { k: 'L3', label: 'Light 3', value: '#ffc23b' }, { k: 'L4', label: 'Light 4', value: '#8f5cff' }] },
      sl('lsat', 'Colour strength', 0, 1.5, 0.01, 1, pct, 'Turns the moving lights’ own colours up or down against the white of the glow.'),
    ] },
  ] },
  { id: 'elements', name: 'Elements', groups: [
    { name: 'Shapes', rows: [
      sl('ecount', 'Count', 0, 6, 1, 0, v => String(Math.round(v)), 'Discs, squares and thin lines of light floating in the room (Grid uses Cells instead). They light the walls, the panel and the haze, and show in the floor.'),
      ch('shapes', 'Shapes', 'mix', [['mix', 'Mix'], ['disc', 'Discs'], ['square', 'Squares'], ['line', 'Lines'], ['grid', 'Grid']], 'Grid splits an area into random rectangles and squares that light up on their own; its settings are under Grid below.'),
      ch('eface', 'Facing', 'camera', [['camera', 'Face camera'], ['free', 'Free']], 'Face camera keeps discs and squares flat to you, so they read as clean shapes. Free lets them turn in the room.'),
      ch('epos', 'Position', 'random', [['random', 'New spot each time'], ['layout', 'Fixed layout']], 'New spot each time: a shape lands somewhere random whenever it lights up. Fixed layout: Layout picks where they sit.'),
      sl('eseed', 'Layout', 1, 60, 1, 7, v => '#' + Math.round(v), 'Each number is a different arrangement (and grid split).'),
      sl('esize', 'Size', 0.2, 2.5, 0.01, 1, pct),
      sl('ethin', 'Line width', 0.002, 0.06, 0.001, 0.008, v => v.toFixed(3)),
      ch('ldir', 'Line direction', 'any', [['any', 'Any'], ['vertical', 'Vertical'], ['horizontal', 'Horizontal']], 'Vertical or Horizontal keeps every line straight that way: no spin or turn.'),
      ch('lspace', 'Line spacing', 'random', [['random', 'Random'], ['even', 'Even']], 'Even lines them up in a clean row, evenly spaced across the room (Spread sets how far), all at one distance.'),
      sl('lz', 'Line distance', 0.15, 0.9, 0.01, 0.5, pct, 'With Even spacing: how far into the room the row of lines sits.'),
      sl('espread', 'Spread', 0, 1, 0.01, 0.75, pct, 'How far from the middle of the room they can sit.'),
    ] },
    { name: 'Light', rows: [
      ch('ecol', 'Colour', 'palette', [['palette', 'Palette'], ['lights', 'Light colours'], ['white', 'White'], ['pair', 'Two colours']], 'Two colours: each shape lights in the main colour, or now and then in the alt, picked at random each time it appears.'),
      { type: 'color', colors: [{ k: 'ec1', label: 'Main', value: '#ffffff' }, { k: 'ec2', label: 'Alt', value: '#ff4a1c' }] },
      sl('ealt', 'Alt chance', 0, 1, 0.01, 0.25, offOr(pct), 'With Two colours: how often a shape comes up in the alt colour.'),
      sl('eglow', 'Brightness', 0, 60, 0.1, 14, v => v.toFixed(1)),
      sl('eview', 'Seen directly', 0.2, 3, 0.01, 1.2, pct, 'How bright the shapes look themselves, apart from the light they throw.'),
    ] },
    { name: 'Motion', rows: [
      sl('espin', 'Spin', 0, 2, 0.01, 0.15, offOr(f2)),
      sl('eturn', 'Turn', 0, 1.5, 0.01, 0.4, offOr(f2), 'They swing round to face the walls, throwing their light sideways.'),
      sl('edrift', 'Drift', 0, 1, 0.01, 0.4, offOr(pct)),
    ] },
    { name: 'Grid', rows: [
      sl('gcells', 'Cells', 2, 16, 1, 10, v => String(Math.round(v)), 'How many rectangles the area is split into. Layout picks a different split.'),
      sl('garea', 'Area', 0.15, 0.98, 0.01, 0.6, pct, 'How much of the room’s width and height the grid covers.'),
      sl('ggap', 'Gaps', 0, 0.1, 0.001, 0.02, offOr(v => v.toFixed(3)), 'Dark space between the cells.'),
      sl('gdepth', 'Distance', 0.15, 0.9, 0.01, 0.55, pct, 'How far into the room the grid sits.'),
      sl('gglow', 'Grid brightness', 0, 2, 0.01, 0.8, pct, 'Grid cells use the shapes’ Brightness, scaled by this. Cells are big, so a lot of them lit at once can flood the room: turn this down if it does.'),
      sl('gz', 'Depth spread', 0, 1, 0.01, 0, offOr(pct), 'At 0 the grid is flat. Higher pulls the cells apart in depth, scattering them through the room.'),
    ] },
    { name: 'Walls', rows: [
      ch('wmode', 'Walls', 'off', [['off', 'Off'], ['random', 'Random on beat'], ['pick', 'Pick']], 'A whole wall, the floor or the ceiling lights up. Random lights one at a time on the clock below; Pick lights the ones you choose.'),
      ch('wtop', 'Ceiling', 'off', [['off', 'Off'], ['on', 'On']]),
      ch('wleft', 'Left', 'off', [['off', 'Off'], ['on', 'On']]),
      ch('wright', 'Right', 'off', [['off', 'Off'], ['on', 'On']]),
      ch('wfloor', 'Floor', 'off', [['off', 'Off'], ['on', 'On']]),
      ch('wback', 'Back panel', 'off', [['off', 'Off'], ['on', 'On']], 'The floating panel at the end flashes too, lighting the room through the opening.'),
      ch('wrback', 'Random includes back', 'on', [['on', 'Yes'], ['off', 'No']], 'For Random on beat: whether the back panel is one of the surfaces it picks from.'),
      ch('wanim', 'Picked walls', 'steady', [['steady', 'Steady'], ['pulse', 'Pulse'], ['strobe', 'Strobe']], 'How the walls you picked behave.'),
      ch('wsync', 'Clock', 'tempo', [['tempo', 'Tempo'], ['free', 'Free']]),
      sl('wdiv', 'Steps per beat', 0.25, 8, 0.25, 1, v => (v < 1 ? '1/' + Math.round(1 / v) : String(v))),
      sl('wrate', 'Free rate', 0.1, 20, 0.1, 2, v => v.toFixed(1) + ' Hz'),
      sl('wduty', 'On for', 0.02, 1, 0.01, 0.4, pct),
      sl('wfade', 'Fade', 0, 1, 0.01, 0, offOr(pct)),
      sl('wglow', 'Brightness', 0, 6, 0.01, 1.2, f2),
      sl('wview', 'Seen directly', 0.5, 8, 0.01, 3.5, pct, 'How hot the wall itself looks, apart from the light it throws. High enough and it blooms like a light source.'),
      sl('whaze', 'Haze glow', 0, 3, 0.01, 1, offOr(pct), 'The glowing wall lights the haze in front of it. Needs some Haze (Light tab).'),
      ch('wcol', 'Colour', 'pair', [['pair', 'Two colours'], ['palette', 'Palette'], ['lights', 'Light colours'], ['white', 'White']], 'Two colours: each flash is the main colour, or now and then the alt. Palette follows the drifting palette. Light colours gives each wall one of the four swatches in Sources › Light colours.'),
      { type: 'color', colors: [{ k: 'wc1', label: 'Main', value: '#ffffff' }, { k: 'wc2', label: 'Alt', value: '#3a4dff' }] },
      sl('walt', 'Alt chance', 0, 1, 0.01, 0.3, offOr(pct), 'With Two colours: how often a flash comes in the alt colour.'),
      ch('wlight', 'Effect', 'room', [['room', 'Lights the room'], ['glow', 'Glow only']], 'Lights the room: the glowing wall lights the other walls and the panel too, which costs more. Glow only: just the wall itself.'),
    ] },
    { name: 'Appear', rows: [
      ch('epat', 'Pattern', 'pop', [['steady', 'Steady'], ['strobe', 'Strobe'], ['pop', 'Pop'], ['flicker', 'Flicker'], ['chase', 'Chase']], 'Strobe: all flash together. Pop: a random few each step. Flicker: each on its own beat. Chase: one after another.'),
      ch('esync', 'Clock', 'tempo', [['tempo', 'Tempo'], ['free', 'Free']], 'Follow the tempo, or run at their own rate.'),
      sl('ediv', 'Steps per beat', 0.25, 8, 0.25, 1, v => (v < 1 ? '1/' + Math.round(1 / v) : String(v))),
      sl('erate', 'Free rate', 0.1, 30, 0.1, 4, v => v.toFixed(1) + ' Hz'),
      sl('eduty', 'On for', 0.02, 1, 0.01, 0.5, pct, 'How much of each step a shape stays lit. Short is a hard strobe, long is a slow pop in and out.'),
      sl('edens', 'Density', 0, 1, 0.01, 0.5, pct, 'For Pop and Flicker: how many are lit at once.'),
      sl('esoft', 'Fade', 0, 1, 0.01, 0, offOr(pct), 'Ease in and out instead of hard cuts.'),
    ] },
  ] },
  { id: 'strobe', name: 'Strobe', groups: [
    { name: 'Moving lights', rows: [
      ch('lstrobe', 'Strobe', 'off', [['off', 'Off'], ['on', 'On']], 'The moving lights flash on and off, each in its own step unless Together is at 0.'),
      ch('lsync', 'Clock', 'tempo', [['tempo', 'Tempo'], ['free', 'Free']]),
      sl('ldiv', 'Flashes per beat', 0.25, 8, 0.25, 2, v => (v < 1 ? '1/' + Math.round(1 / v) : String(v))),
      sl('lrate', 'Free rate', 0.2, 30, 0.1, 8, v => v.toFixed(1) + ' Hz'),
      sl('lduty', 'On for', 0.02, 1, 0.01, 0.25, pct),
      sl('lscatter', 'Out of step', 0, 1, 0.01, 0.6, pct, 'At 0 they flash together; higher and each light keeps its own timing.'),
    ] },
    { name: 'Glitch', rows: [
      note('These work when Strobe above is on.'),
      sl('gstut', 'Stutter', 0, 1, 0.01, 0.4, offOr(pct), 'Some steps break into fast double and triple hits, others drop out, so the rhythm stumbles.'),
      sl('gjump', 'Jumps', 0, 1, 0.01, 0.3, offOr(pct), 'How often a flash lands somewhere else round the gap, so the light teleports.'),
      sl('gslice', 'Slices', 0, 1, 0.01, 0.3, offOr(pct), 'Each flash fires only some pieces of the gap, in broken segments.'),
      sl('galt', 'Alt colour', 0, 1, 0.01, 0.3, offOr(pct), 'How many flashes come in the light’s alternate colour, below.'),
      { type: 'color', colors: [{ k: 'A1', label: 'Alt 1', value: '#ff5a1f' }, { k: 'A2', label: 'Alt 2', value: '#ffffff' }, { k: 'A3', label: 'Alt 3', value: '#26ffb0' }, { k: 'A4', label: 'Alt 4', value: '#ff2bd6' }] },
    ] },
    { name: 'Flash', rows: [
      ch('fmode', 'Flash', 'off', [['off', 'Off'], ['beat', 'On beats'], ['random', 'Random']], 'Whole frames of colour (white by default, set below), like a club strobe.'),
      sl('flash', 'Strength', 0, 1, 0.01, 0.85, pct),
      { type: 'color', colors: [{ k: 'fcol', label: 'Flash', value: '#ffffff' }] },
      sl('fdiv', 'Chances per beat', 0.25, 4, 0.25, 1, v => (v < 1 ? '1/' + Math.round(1 / v) : String(v))),
      sl('fchance', 'Chance', 0, 1, 0.01, 0.35, pct, 'On beats: how likely each chance is to flash.'),
      sl('frate', 'Random rate', 0.05, 6, 0.05, 0.6, v => v.toFixed(2) + '/s'),
      sl('flen', 'Length', 16, 300, 1, 50, v => Math.round(v) + ' ms'),
      sl('froom', 'Lights the room', 0, 1, 0.01, 0.5, pct, 'The flash also floods the gap with white, so the room lights up with it, not just the screen.'),
    ] },
  ] },
  { id: 'color', name: 'Color', groups: [
    { name: 'Palette', rows: [
      ch('palette', 'Palette', 'ganzfeld', [['ganzfeld', 'Ganzfeld'], ['aten', 'Aten Reign'], ['skyspace', 'Skyspace'], ['breathing', 'Breathing'], ['afrum', 'Afrum'], ['twilight', 'Twilight'], ['custom', 'Custom']]),
      { type: 'color', colors: [{ k: 'c1', label: 'One', value: '#3a4dff' }, { k: 'c2', label: 'Two', value: '#8c6cff' }, { k: 'c3', label: 'Three', value: '#c7d2ff' }, { k: 'c4', label: 'Four', value: '#2b7dff' }] },
      note('The four colours are used when Palette is Custom.'),
    ] },
    { name: 'Drift', rows: [
      sl('drift', 'Drift', 0, 0.2, 0.001, 0.02, offOr(v => v.toFixed(3)), 'How fast the light cycles through the palette.'),
      sl('split', 'Gap offset', 0, 1, 0.01, 0.5, pct, 'How far round the palette the moving lights sit from the main glow.'),
      sl('hue', 'Hue shift', -180, 180, 1, 0, v => Math.round(v) + '°'),
      sl('sat', 'Saturation', 0, 1.6, 0.01, 0.45, pct),
    ] },
  ] },
  { id: 'space', name: 'Space', groups: [
    { name: 'Room', rows: [
      sl('depth', 'Depth', 1, 7, 0.01, 3, f2, 'How long the room is, from you to the opening.'),
      sl('gap', 'Gap', 0.02, 1, 0.005, 0.45, v => v.toFixed(3), 'How far behind the opening the panel floats. More gap lets more light in.'),
      sl('aspect', 'Aspect', 0.5, 1.8, 0.01, 1, f2, 'Width of the room against its height.'),
      sl('overx', 'Panel size', 0.05, 1, 0.005, 0.25, v => '+' + v.toFixed(2), 'How much bigger the floating panel is than the opening. The light comes round its edges, so a bigger panel throws narrower, sharper wedges of light into the room. It never gets smaller than it needs to fill the opening from wherever the view goes.'),
    ] },
    { name: 'Light ring', rows: [
      sl('ring', 'Ring width', 0.02, 2.5, 0.005, 1.2, f2, 'How wide the band of hidden light is behind the panel’s edge. Wider lets more light round the panel and throws softer wedges.'),
    ] },
    { name: 'Surfaces', rows: [
      sl('wall', 'Walls', 0, 1, 0.01, 0.82, pct, 'How much light the walls, floor and ceiling throw back.'),
      sl('panel', 'Panel', 0, 1, 0.01, 0.38, pct, 'How much light the floating panel throws back. Darker reads as deeper.'),
    ] },
  ] },
  { id: 'reflect', name: 'Reflect', groups: [
    { name: 'Floor', rows: [
      sl('gloss', 'Sheen', 0, 1, 0.01, 0.35, offOr(pct), 'How much the floor reflects, strongest at a glancing angle.'),
      sl('rough', 'Blur', 0, 0.8, 0.005, 0.22, f2, 'How far the reflection spreads out.'),
      sl('disp', 'Dispersion', 0, 0.3, 0.002, 0.04, offOr(v => v.toFixed(3)), 'Splits the reflection into colour fringes, like light through glass.'),
      sl('wgloss', 'Wall sheen', 0, 0.6, 0.01, 0, offOr(pct), 'The walls and ceiling reflect too, with the same blur.'),
    ] },
  ] },
  { id: 'camera', name: 'Camera', groups: [
    { name: 'View', rows: [
      sl('fov', 'Lens', 30, 110, 1, 72, v => Math.round(v) + '°'),
      sl('parallax', 'Parallax', 0, 0.8, 0.01, 0.3, pct, 'How far the view shifts with the pointer, in Interact mode.'),
      sl('idle', 'Idle drift', 0, 1, 0.01, 0.5, offOr(pct), 'When you leave it alone the view sways slowly by itself.'),
    ] },
  ] },
  { id: 'time', name: 'Time', groups: [
    { name: 'Pulse', rows: [
      ch('pulse', 'Pulse', 'off', [['off', 'Off'], ['beat', 'On the beat'], ['audio', 'Sound']], 'The light swells and fades on the beat, or with the bass of the sound (Signals).'),
      sl('react', 'Amount', 0, 2, 0.01, 0.8, pct),
      sl('decay', 'Decay', 1, 12, 0.1, 5, v => v.toFixed(1), 'How quickly each pulse dies away.'),
      sl('every', 'Every', 0.25, 4, 0.25, 1, v => (v === 1 ? 'beat' : v < 1 ? '1/' + Math.round(1 / v) + ' beat' : v + ' beats')),
    ] },
  ] },
  { id: 'quality', name: 'Quality', groups: [   // (was Render: the kit's own Render tab has that name now)
    { name: 'Quality', rows: [
      sl('scale', 'Resolution', 0.3, 1, 0.01, 0.85, pct),
      sl('rs', 'Reflection rays', 1, 8, 1, 4, v => String(Math.round(v)), 'Rays per pixel for the blurred reflections. They read the light from a small map, so more rays cost little.'),
      ch('lmq', 'Reflection detail', 'med', [['low', 'Low'], ['med', 'Medium'], ['high', 'High']], 'Size of the light map the reflections read. Everything you see directly is lit exactly, whatever this is.'),
      sl('steps', 'Haze steps', 1, 12, 1, 6, v => String(Math.round(v))),
      sl('accum', 'Smoothing', 0, 0.97, 0.01, 0.85, offOr(pct), 'Each frame is blended into the ones before it, which smooths the blur and haze. Too much leaves trails when things move fast.'),
    ] },
  ] },
  { id: 'film', name: 'Film', groups: [
    { name: 'Exposure', rows: [
      sl('exposure', 'Exposure', 0.2, 4, 0.01, 1.5, f2, 'Overall brightness of the image, like a camera’s exposure.'),
    ] },
    { name: 'Glow', rows: [
      sl('bloom', 'Bloom', 0, 2, 0.01, 0.2, offOr(pct), 'A wide soft glow round anything bright.'),
      sl('bspread', 'Bloom width', 0, 1, 0.01, 0.5, pct),
      sl('bthresh', 'From', 0.1, 3, 0.01, 1.4, f2, 'How bright something has to be before it glows.'),
      sl('hal', 'Halation', 0, 2, 0.01, 0.25, offOr(pct), 'The warm halo film puts round highlights, where light scatters back through the emulsion.'),
      { type: 'color', colors: [{ k: 'halcol', label: 'Halo', value: '#ff4a1c' }] },
    ] },
    { name: 'Lens and stock', rows: [
      sl('ca', 'Fringing', 0, 0.03, 0.0005, 0.004, offOr(v => (v * 1000).toFixed(1))),
      ch('grade', 'Stock', 'warm', [['none', 'None'], ['warm', 'Warm'], ['cool', 'Cool'], ['bleach', 'Bleach bypass']]),
      sl('gradeamt', 'Grade', 0, 1, 0.01, 0.5, pct),
      sl('vignette', 'Vignette', 0, 1, 0.01, 0.35, pct),
    ] },
  ] },
];

const BASE = {"base": 8, "ringamt": 0, "edgeamt": 0.2, "pgrad": 0.8, "pgradk": 2.5, "exposure": 1.5, "bounce": 1.4, "fill": 0.025, "haze": 0.035, "count": 1, "strength": 14, "speed": 0.043, "spread": 0.38, "wobble": 0, "breathe": 1, "hops": 0.19, "lcol": "palette", "L1": "#ff3b6b", "L2": "#2fa8ff", "L3": "#ffc23b", "L4": "#8f5cff", "lsat": 1, "ecount": 0, "shapes": "line", "eseed": 29, "esize": 1, "ethin": 0.008, "espread": 1, "ecol": "palette", "eglow": 16.3, "eview": 1.2, "espin": 0, "eturn": 0, "edrift": 1, "epat": "chase", "esync": "tempo", "ediv": 3.25, "erate": 4.4, "eduty": 0.5, "edens": 0.5, "esoft": 0, "lstrobe": "off", "lsync": "tempo", "ldiv": 3.5, "lrate": 7.5, "lduty": 0.5, "lscatter": 0.6, "fmode": "beat", "flash": 0.05, "fdiv": 1, "fchance": 0.35, "frate": 0.85, "flen": 117, "froom": 0.75, "palette": "ganzfeld", "c1": "#3a4dff", "c2": "#8c6cff", "c3": "#c7d2ff", "c4": "#2b7dff", "drift": 0.02, "split": 0.5, "hue": 0, "sat": 0.45, "depth": 3, "gap": 0.45, "aspect": 1, "overx": 0.25, "ring": 1.2, "wall": 0.82, "panel": 0.38, "gloss": 0.35, "rough": 0.22, "disp": 0.04, "wgloss": 0, "fov": 72, "parallax": 0, "idle": 0, "pulse": "off", "react": 0.8, "decay": 5, "every": 1, "scale": 0.85, "rs": 4, "lmq": "med", "steps": 6, "accum": 0.85, "bloom": 0.2, "bspread": 0.5, "bthresh": 1.4, "hal": 0.25, "halcol": "#ff4a1c", "ca": 0.004, "grade": "warm", "gradeamt": 0.5, "vignette": 0.35};
for (const t of TABS) for (const g of t.groups) for (const r of g.rows){
  if (r.k && r.k in BASE) r.value = BASE[r.k];
  if (r.colors) for (const c of r.colors) if (c.k in BASE) c.value = BASE[c.k];
}
const PRESETS = [
  { name: 'My base', values: {} },
  { name: 'Aten Reign', values: { palette: 'aten', sat: 0.85, haze: 0.05 } },
  { name: 'Twilight', values: { palette: 'twilight', sat: 0.9, count: 3, strength: 8, gloss: 0.55, rough: 0.12, disp: 0.08, drift: 0.035 } },
  { name: 'White room', values: { palette: 'afrum', sat: 0.3, base: 10, count: 1, strength: 4 } },
  { name: 'Club', values: { palette: 'breathing', sat: 1, pulse: 'beat', react: 1.2, hops: 0.5, count: 4, strength: 7, breathe: 0.5, speed: 0.08, haze: 0.08 } },
  { name: 'Strobe room', values: { lcol: 'custom', count: 3, strength: 10, ecount: 6, shapes: 'mix', epat: 'pop', ediv: 2, eduty: 0.35, edens: 0.4, lstrobe: 'on', ldiv: 4, lduty: 0.3, fmode: 'beat', fchance: 0.25, haze: 0.07, bloom: 0.6, hal: 0.5 } },
  { name: 'Lines', values: { base: 1.5, ecount: 6, shapes: 'line', ethin: 0.006, esize: 1.6, epat: 'chase', ediv: 4, eduty: 0.6, eglow: 30, ecol: 'white', espin: 0, eturn: 0.2, bloom: 0.8, hal: 0.6, haze: 0.06 } },
  { name: 'Moon discs', values: { ecount: 4, shapes: 'disc', epat: 'flicker', esync: 'free', erate: 0.15, eduty: 0.7, esoft: 0.8, eglow: 10, esize: 1.3, edrift: 0.8, grade: 'cool', gradeamt: 0.7 } },
];

const LM_DIMS = { low: [96, 32, 64], med: [144, 48, 96], high: [224, 72, 144] };   // reflections are blurred, so this can be small
const fract = (x) => x - Math.floor(x);
const hsh = (a, b, c) => fract(Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453);
const mulberry = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

export default {
  kind: 'aperture', name: 'Aperture',
  create(host) {
    const gl = host.gl, P = host.values;
    const SC = program(gl, SCENE_FS, 'aperture room'), PO = program(gl, POST_FS, 'aperture finish'), PA = program(gl, PATCH_FS, 'aperture walls'), BR = program(gl, BRIGHT_FS, 'aperture bright'),
      BL = program(gl, BLUR_FS, 'aperture blur'), BK = program(gl, BAKE_FS, 'aperture light map');
    const hf = { float: true }, tt = () => target(gl, 4, 4, hf);
    const RT = [tt(), tt()], BLM = [tt(), tt(), tt(), tt()], LM = tt(), PT = target(gl, 32, 1, hf);
    const edited = watch();
    let snap = true;                 // a jump of the clock: what fades is taken as it is now

    // ---- pulse and lights (on the CPU)
    let env = 0, lvl = 0, avgBass = 0, sinceHit = 1, beatsN = 0, hopOff = 0, flashNow = 0, flashT = -1e9, beatsNow = 0;
    function updatePulse(dt) {
      let to = 0; const snd = window.Confluence.sound, ease = (r) => (snap ? 1 : Math.min(1, dt * r));
      if (snap) beatsN = 0;
      if (P.pulse === 'audio' && snd && snd.level) {
        const bass = snd.level('bass'), all = snd.level('level');
        avgBass += (bass - avgBass) * ease(1.5); sinceHit += dt;
        to = Math.max(0, Math.min(1, (bass - avgBass) * 5));
        if (to > 0.45 && sinceHit > 0.22) { beatsN++; sinceHit = 0; }
        lvl += (all - lvl) * ease(4);
      } else if (P.pulse === 'beat') {
        const b = beatsNow / P.every; beatsN = Math.floor(b + 1e-6);
        to = Math.exp(-Math.max(0, b - beatsN) * P.decay); lvl += (0.3 - lvl) * ease(2);
      } else lvl += (0 - lvl) * ease(2);
      env = snap ? to : Math.max(to, env * Math.exp(-dt * P.decay));
      hopOff += (beatsN * P.hops * 0.5 - hopOff) * ease(6);
    }
    /* whole frames of colour: which chances flash, and when, follow from the clock */
    function updateFlash(t, bps) {
      const len = P.flen / 1000; let on = t - flashT >= 0 && t - flashT < len;
      if (P.fmode === 'beat') { const c = beatsNow * P.fdiv, b = Math.floor(c + 1e-6); on = on || (hsh(b, 5, 71) < P.fchance && (c - b) / P.fdiv / bps < len); }
      else if (P.fmode === 'random') { const k = Math.floor(t * P.frate), at = (k + hsh(k, 6, 72) * 0.9) / P.frate; on = on || (t >= at && t < at + len); }
      flashNow = on ? 1 : 0;
    }

    let palRGB = PALETTES.ganzfeld.map(hex), palKey = '';
    function pal(x){
      const key = P.palette === 'custom' ? [P.c1, P.c2, P.c3, P.c4].join() : P.palette;
      if (key !== palKey){ palKey = key; palRGB = (P.palette === 'custom' ? [P.c1, P.c2, P.c3, P.c4] : PALETTES[P.palette] || PALETTES.ganzfeld).map(hex); }
      const n = palRGB.length; x = ((x % 1) + 1) % 1 * n;
      const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f);
      const a = palRGB[i], b = palRGB[(i + 1) % n];
      const hs = rgb2hsl([a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s]);
      hs[0] += P.hue / 360; hs[1] = Math.min(1, hs[1] * P.sat);
      return hsl2rgb(hs).map(lin);
    }
    const seg = new Float32Array(48), segE = new Float32Array(48), avg = new Float32Array(3);
    /* a moving light's strobe: on or off this instant */
    /* a moving light's strobe this instant: on or off, which step it's in, and any glitch on that step */
    function lightState(j, t){
      if (P.lstrobe !== 'on') return { on: 1, step: 0, jump: 0, alt: false, sliced: false };
      const clock = (P.lsync === 'tempo' ? beatsNow * P.ldiv : t * P.lrate) + P.lscatter * hsh(j, 3, 9);
      let step = Math.floor(clock), fr = clock - step, on;
      if (hsh(step, j, 11) < P.gstut){                       // stutter: this step breaks into 2 to 4 fast hits, some missing
        const nSub = 2 + Math.floor(hsh(step, j, 12) * 3), x = fr * nSub, sb = Math.floor(x);
        step = step * 8 + sb + 1e5;
        on = (x - sb) < Math.max(P.lduty, 0.3) && hsh(step, j, 13) > 0.25 * P.gstut ? 1 : 0;
      } else on = fr < P.lduty ? 1 : 0;
      if (hsh(step, j, 14) < P.gstut * 0.3) on = 0;          // stutter also drops whole hits
      const jump = hsh(step, j, 15) < P.gjump ? hsh(step, j, 16) * 4 : 0;
      return { on, step, jump, alt: hsh(step, j, 17) < P.galt, sliced: P.gslice > 0 };
    }

    const MAXE = 16;
    const EC = new Float32Array(48), EU = new Float32Array(48), EV = new Float32Array(48), EE = new Float32Array(48), ET = new Float32Array(16);
    let elems = [], elemKey = '', grid = [], gridKey = '';
    function layoutElems(){
      const r = mulberry(Math.round(P.eseed) * 9973 + 17);
      elems = [];
      for (let j = 0; j < MAXE; j++){
        let type = P.shapes === 'mix' ? ['disc', 'square', 'line'][Math.floor(r() * 3)] : P.shapes;
        const ang = type === 'line' ? [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4][Math.floor(r() * 4)] + (r() - 0.5) * 0.3 : (type === 'square' ? (r() < 0.6 ? 0 : r() * Math.PI) : r() * Math.PI);
        elems.push({ type, fx: r() * 2 - 1, fy: r() * 2 - 1, fz: r(), size: 0.6 + r() * 0.8, ang, spin: (r() < 0.5 ? -1 : 1) * (0.3 + r()),
          ph: r(), bob: r() * 6.283, v: 0 });
      }
    }
    /* the grid: split a square into random rectangles, now and then cut so a piece comes out square */
    function layoutGrid(){
      const r = mulberry(Math.round(P.eseed) * 7919 + 3), n = Math.round(P.gcells);
      let rects = [{ x: -1, y: -1, w: 2, h: 2 }];
      while (rects.length < n){
        rects.sort((a, b) => b.w * b.h - a.w * a.h);
        const q = rects.splice(Math.floor(r() * Math.min(3, rects.length)), 1)[0];
        const alongX = q.w * (0.75 + r() * 0.5) > q.h;
        const len = alongX ? q.w : q.h, other = alongX ? q.h : q.w;
        let f = 0.3 + r() * 0.4;
        if (r() < 0.45 && other / len > 0.2 && other / len < 0.8) f = r() < 0.5 ? other / len : 1 - other / len;   // leave a square
        if (alongX) rects.push({ x: q.x, y: q.y, w: q.w * f, h: q.h }, { x: q.x + q.w * f, y: q.y, w: q.w * (1 - f), h: q.h });
        else rects.push({ x: q.x, y: q.y, w: q.w, h: q.h * f }, { x: q.x, y: q.y + q.h * f, w: q.w, h: q.h * (1 - f) });
      }
      grid = rects.map((q) => Object.assign(q, { z: r() * 2 - 1, ph: r(), v: 0 }));
    }
    /* the number of the step a shape is on (Flicker: each its own); a steady grid stays on one */
    const stepOf = (ph, clock, still) => (P.epat === 'steady' && still ? 0 : Math.floor(P.epat === 'flicker' ? clock + ph : clock));
    function onState(j, N, ph, clock){
      const step = Math.floor(clock), fr = clock - step;
      switch (P.epat){
        case 'steady': return 1;
        case 'strobe': return fr < P.eduty ? 1 : 0;
        case 'pop': return hsh(step, j, P.eseed) < P.edens && fr < P.eduty ? 1 : 0;
        case 'flicker': { const c = clock + ph, s2 = Math.floor(c); return fract(c) < P.eduty && hsh(s2, j, 5) < Math.max(P.edens, 0.15) * 1.6 ? 1 : 0; }
        case 'chase': return ((step % N) + N) % N === j && fr < P.eduty ? 1 : 0;
      }
      return 0;
    }
    function computeElems(t, dt, W, H, L, cam, tgt){
      const isGrid = P.shapes === 'grid';
      const clock = P.esync === 'tempo' ? beatsNow * P.ediv : t * P.erate;
      const ph = t * P.drift;
      // the camera's own axes, for shapes that face it
      let fw = [tgt[0] - cam[0], tgt[1] - cam[1], tgt[2] - cam[2]], fl = Math.hypot(...fw); fw = fw.map(v => v / fl);
      let rt = [-fw[2], 0, fw[0]], rl = Math.hypot(...rt); rt = rt.map(v => v / rl);           // cross(fw, up)
      const up = [rt[1] * fw[2] - rt[2] * fw[1], rt[2] * fw[0] - rt[0] * fw[2], rt[0] * fw[1] - rt[1] * fw[0]];
      const face = P.eface === 'camera';
      const fade = (E, on) => { if (P.esoft < 0.01 || snap) E.v = on; else E.v += (on - E.v) * Math.min(1, dt / (P.esoft * 0.35)); };
      const colOf = (j, E) => P.ecol === 'pair' ? hex(E && E.alt ? P.ec2 : P.ec1).map(lin) : P.ecol === 'white' ? [1, 1, 1] : P.ecol === 'lights' ? hex(P['L' + (j % 4 + 1)]).map(lin) : pal(ph + 0.5 + j * 0.13);
      let N;
      if (isGrid){
        const key = Math.round(P.eseed) + '|' + Math.round(P.gcells);
        if (key !== gridKey){ gridKey = key; layoutGrid(); }
        N = grid.length;
        const gw = W * P.garea, gh = H * P.garea, cz = -L * P.gdepth, g = P.ggap / 2;
        for (let j = 0; j < MAXE; j++){
          if (j >= N){ EE.fill(0, j * 3, j * 3 + 3); continue; }
          const q = grid[j];
          const on = onState(j, N, q.ph, clock);
          if (on) q.alt = hsh(stepOf(q.ph, clock, true), j, 41) < P.ealt;   // main or alt, picked by the step it lights on
          fade(q, on);
          const x = (q.x + q.w / 2) * gw, y = (q.y + q.h / 2) * gh;
          const hu = Math.max(0.002, q.w / 2 * gw - g), hv = Math.max(0.002, q.h / 2 * gh - g);
          let zc = Math.max(-L + 0.05, Math.min(-0.35, cz + q.z * P.gz * L * 0.4));
          let C, U, V;
          if (face){
            const d = zc - cz;   // depth spread runs along the view
            C = [0, 0, cz].map((v, i) => v + rt[i] * x + up[i] * y - fw[i] * d);
            U = rt.map(v => v * hu); V = up.map(v => v * hv);
          } else { C = [x, y, zc]; U = [hu, 0, 0]; V = [0, hv, 0]; }
          EC.set(C, j * 3); EU.set(U, j * 3); EV.set(V, j * 3); ET[j] = 1;
          const col = colOf(j, q), k = q.v * P.eglow * P.gglow;
          EE.set([col[0] * k, col[1] * k, col[2] * k], j * 3);
        }
      } else {
        const key = P.shapes + '|' + Math.round(P.eseed);
        if (key !== elemKey){ elemKey = key; layoutElems(); }
        N = Math.round(P.ecount);
        let lineN = 0; const lineSlot = [];
        for (let j = 0; j < MAXE; j++){ lineSlot[j] = lineN; if (j < N && elems[j].type === 'line') lineN++; }
        for (let j = 0; j < MAXE; j++){
          const E = elems[j];
          const on = j < N ? onState(j, N, E.ph, clock) : 0;
          const id = stepOf(E.ph, clock, false);
          if (on && id !== E.id){                            // it lights up: where, and in which colour, follow from the step
            if (P.epos === 'random'){
              E.fx = hsh(id, j, 42) * 2 - 1; E.fy = hsh(id, j, 43) * 2 - 1; E.fz = hsh(id, j, 44);
              if (E.type === 'line') E.ang = [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4][Math.floor(hsh(id, j, 45) * 4)] + (hsh(id, j, 46) - 0.5) * 0.3;
              if (E.v < 0.05) E.v = 0;                       // land cleanly, not faded in from the old spot
            }
            E.alt = hsh(id, j, 47) < P.ealt; E.id = id;
          }
          fade(E, on);
          const s = P.esize * E.size;
          let hu, hv, typ;
          if (E.type === 'disc'){ hu = hv = 0.2 * s; typ = 0; }
          else if (E.type === 'square'){ hu = hv = 0.16 * s; typ = 1; }
          else { hu = 0.6 * (P.lspace === 'even' ? P.esize : s); hv = P.ethin; typ = 1; }   // even rows: every line the same length
          const ext = Math.max(hu, hv);
          const isLine = E.type === 'line', fixedDir = isLine && P.ldir !== 'any', even = isLine && P.lspace === 'even';
          const a = E.type === 'square' ? 0 : fixedDir ? (P.ldir === 'vertical' ? Math.PI / 2 : 0) : E.ang + t * E.spin * P.espin;   // squares stay square to the view
          let U, V;
          if (face){
            const ca = Math.cos(a), sa = Math.sin(a);
            U = rt.map((v, i) => (v * ca + up[i] * sa) * hu); V = rt.map((v, i) => (-v * sa + up[i] * ca) * hv);
          } else {
            const yaw = (E.type === 'square' || fixedDir || even) ? 0 : P.eturn * Math.sin(t * 0.3 + E.ph * 6.283) * 1.1;
            const cy_ = Math.cos(yaw), sy_ = Math.sin(yaw);
            const rot = (x, y) => [x * cy_, y, -x * sy_];
            U = rot(Math.cos(a) * hu, Math.sin(a) * hu); V = rot(-Math.sin(a) * hv, Math.cos(a) * hv);
          }
          const mx = Math.max(0, W - ext - 0.06), my = Math.max(0, H - ext - 0.06);
          let cx = Math.max(-mx, Math.min(mx, E.fx * W * P.espread + Math.cos(t * 0.31 + E.bob) * 0.08 * P.edrift));
          let cyv = Math.max(-my, Math.min(my, E.fy * H * P.espread + Math.sin(t * 0.43 + E.bob) * 0.08 * P.edrift));
          let cz = -L * (0.22 + 0.62 * E.fz);
          if (even){                                        // evenly spaced: a clean row of bars across the room, at one distance
            const k = lineSlot[j], n = lineN, f = n > 1 ? (k + 0.5) / n * 2 - 1 : 0;
            const vert = P.ldir === 'vertical' || (P.ldir === 'any' && Math.abs(Math.sin(a)) > 0.7);
            if (vert){ cx = f * (W - P.ethin - 0.04) * P.espread; cyv = 0; } else { cyv = f * (H - P.ethin - 0.04) * P.espread; cx = 0; }
            cz = -L * P.lz;
          }
          EC.set([cx, cyv, cz], j * 3); EU.set(U, j * 3); EV.set(V, j * 3); ET[j] = typ;
          const col = colOf(j, E), k = E.v * P.eglow * (E.type === 'line' ? 1.6 : 1);
          EE.set([col[0] * k, col[1] * k, col[2] * k], j * 3);
        }
      }
      return Math.min(N, MAXE);
    }
    /* whole walls that glow */
    const WE = new Float32Array(15), wallV = [0, 0, 0, 0, 0], wallAlt = [false, false, false, false, false];
    const WALL_KEYS = ['wtop', 'wright', 'wfloor', 'wleft', 'wback'];
    function computeWalls(t, dt){
      const clock = P.wsync === 'tempo' ? beatsNow * P.wdiv : t * P.wrate;
      const step = Math.floor(clock), fr = clock - step;
      const pool = [0, 1, 2, 3].concat(P.wrback === 'on' ? [4] : []);
      const pick = pool[Math.floor(hsh(step, 7, 31) * pool.length)];
      for (let w = 0; w < 5; w++){
        let on = 0;
        if (P.wmode === 'random') on = w === pick && fr < P.wduty ? 1 : 0;
        else if (P.wmode === 'pick' && P[WALL_KEYS[w]] === 'on')
          on = P.wanim === 'steady' ? 1 : P.wanim === 'strobe' ? (fr < P.wduty ? 1 : 0) : Math.exp(-fr * 4.5);
        if (on > 0.5) wallAlt[w] = hsh(P.wanim === 'steady' && P.wmode === 'pick' ? 0 : step, w, 51) < P.walt;   // main or alt, picked by the step
        if (P.wfade < 0.01 || snap) wallV[w] = on; else wallV[w] += (on - wallV[w]) * Math.min(1, dt / (P.wfade * 0.35));
        const col = P.wcol === 'pair' ? hex(wallAlt[w] ? P.wc2 : P.wc1).map(lin) : P.wcol === 'white' ? [1, 1, 1] : P.wcol === 'lights' ? hex(P['L' + (w % 4 + 1)]).map(lin) : pal(t * P.drift + 0.35 + w * 0.17);
        const k = wallV[w] * P.wglow;
        WE.set([col[0] * k, col[1] * k, col[2] * k], w * 3);
      }
    }

    function computeLights(t){
      const ph = t * P.drift;
      const pulse = 1 + (P.pulse === 'off' ? 0 : P.react * (env * 1.3 + lvl * 0.5));
      // the glow round the panel: its colour, and its own flash
      let base = P.bcol === 'own' ? hex(P.bc1).map(lin) : pal(ph);
      if (P.bstrobe === 'on'){
        const clock = P.bsync === 'tempo' ? beatsNow * P.bdiv : t * P.brate, st = Math.floor(clock), on = clock - st < P.bduty;
        if (hsh(st, 3, 61) < P.balt) base = hex(P.bc2).map(lin);
        const k = on ? 1 : P.bfloor; base = base.map(v => v * k);
      }
      const src = [], N = Math.round(P.count);
      for (let j = 0; j < N; j++){
        const dir = j % 2 ? -1 : 1;
        let s = j * 4 / N + dir * t * P.speed * 4 * (1 + 0.27 * j) + hopOff * dir + P.wobble * 0.6 * Math.sin(t * 0.37 * (1 + j * 0.41) + j * 2.1);
        const st = lightState(j, t);
        s += st.jump;
        let c = st.alt ? hex(P['A' + (j + 1)]).map(lin) : P.lcol === 'custom' ? hex(P['L' + (j + 1)]).map(lin) : pal(ph + P.split + j * 0.21);
        if (P.lcol === 'custom' && P.lsat !== 1){ const l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722; c = c.map(v => Math.max(0, l + (v - l) * P.lsat)); }
        src.push({ s: ((s % 4) + 4) % 4, c, a: (1 - P.breathe * 0.5 + P.breathe * 0.5 * Math.sin(t * 0.6 + j * 1.7)) * st.on, step: st.step, sliced: st.sliced, j });
      }
      avg[0] = avg[1] = avg[2] = 0;
      const sig2 = 2 * P.spread * P.spread;
      const fc = hex(P.fcol).map(lin);
      for (let i = 0; i < 16; i++){
        const sc = (i + 0.5) * 0.25;
        let r = base[0] * P.base, g = base[1] * P.base, b = base[2] * P.base;
        let er = r * (1 - P.pgrad), eg = g * (1 - P.pgrad), eb = b * (1 - P.pgrad);
        for (const L of src){ let d = Math.abs(sc - L.s); d = Math.min(d, 4 - d); let w = Math.exp(-d * d / sig2) * P.strength * L.a;
          if (L.sliced && hsh(L.step, i, 19 + L.j) < P.gslice) w = 0;   /* sliced: this piece sits the flash out */ r += L.c[0] * w; g += L.c[1] * w; b += L.c[2] * w; er += L.c[0] * w; eg += L.c[1] * w; eb += L.c[2] * w; }
        segE[i * 3] = er * pulse; segE[i * 3 + 1] = eg * pulse; segE[i * 3 + 2] = eb * pulse;
        const fl = flashNow * P.froom * 30;
        r = r * pulse + fl * fc[0]; g = g * pulse + fl * fc[1]; b = b * pulse + fl * fc[2];
        seg[i * 3] = r; seg[i * 3 + 1] = g; seg[i * 3 + 2] = b;
        avg[0] += r / 16; avg[1] += g / 16; avg[2] += b / 16;
      }
      // the grazing light keeps the same total: Panel gradient only moves it toward the lights, it doesn't add any
      let sA = 0, sE = 0; for (let i = 0; i < 48; i++){ sA += seg[i]; sE += segE[i]; }
      const k = sE > 1e-6 ? sA / sE : 0;
      for (let i = 0; i < 48; i++) segE[i] *= k;
      return pal(ph + 0.25).map(v => v * P.fill);
    }

    // ---- the pointer moves the view; left alone, it sways
    let mT = [0, 0], idleT = 1e9, still = 0, prevCam = '', lastSig = 0; const m = [0, 0];
    return {
      tabs: TABS, presets: PRESETS, keep: ['scale', 'rs', 'lmq', 'steps', 'accum'],
      actions: [['flash', 'Flash', () => { flashT = NaN; }]],
      pointer(e) { if (!e || e.x == null) return; mT = [e.x * 2 - 1, 1 - e.y * 2]; idleT = 0; },
      render(out, f) {
        const dt = f.dt || 0, t = f.t, bps = (f.tempo || 120) / 60;
        const rw = Math.max(2, Math.round(f.W * P.scale)), rh = Math.max(2, Math.round(f.H * P.scale));
        const touched = edited(P) || idleT === 0, resized = RT[0].w !== rw || RT[0].h !== rh;
        snap = !!f.jumped || resized;
        if (flashT !== flashT) flashT = t; else if (f.jumped) flashT = -1e9;
        if (dt > 0 || snap || touched) still = 0; else still++;
        if (still < 12) {
          beatsNow = f.beats;
          updatePulse(dt); updateFlash(t, bps);
          const fill = computeLights(t);
          idleT += dt;
          const idleK = Math.min(1, Math.max(0, (idleT - 2.5) / 2.5)) * P.idle, go = snap ? 1 : Math.min(1, dt * 3);
          m[0] += (mT[0] * (1 - idleK) + Math.sin(t * 0.11) * 0.8 * idleK - m[0]) * go; m[1] += (mT[1] * (1 - idleK) + Math.sin(t * 0.083 + 1.3) * 0.6 * idleK - m[1]) * go;
          const W = P.aspect, H = 1, L = P.depth, D = P.gap;
          const cam = [m[0] * P.parallax * W, m[1] * P.parallax * 0.7 * H, 0], tgt = [-m[0] * P.parallax * 0.15, -m[1] * P.parallax * 0.1, -L - D];
          // the panel overhangs the opening by enough that no line of sight from anywhere the camera can go gets past it
          const reach = Math.max(W, H) + P.parallax * Math.max(W, H), over = Math.max(D * reach / L * 1.25 + 0.01, P.overx);
          const nEl = computeElems(t, dt, W, H, L, cam, tgt); computeWalls(t, dt);
          RT.forEach((r) => r.resize(rw, rh));
          const camKey = cam.map((v) => v.toFixed(4)).join() + '|' + [W, L, D, P.fov, over].join(), moving = camKey !== prevCam; prevCam = camKey;
          // each frame is blended into the last; a strobe or a pop changes the light at once and lets go of what was
          let sig = 0; for (let i = 0; i < 48; i++) sig += seg[i] + EE[i] * 0.5; for (let i = 0; i < 15; i++) sig += WE[i] * 4;
          const jump = Math.abs(sig - lastSig) > 0.12 * Math.max(lastSig, 1); lastSig = sig;
          let blend = 1 - Math.pow(P.accum, Math.max(dt, 1e-4) * 60);
          if (moving) blend = Math.max(blend, 0.35);
          if (jump) blend = Math.max(blend, 0.7);
          const d = LM_DIMS[P.lmq] || LM_DIMS.med; LM.resize(Math.max(d[0], d[2]), d[1] * 4 + d[2]);
          const n0 = Math.round(t * 60) % 4096, puls = P.pulse === 'off' ? 0 : P.react * env * 0.6;
          const U = { uTime: t, uFrame: n0, uCam: cam, uTarget: tgt, uFov: P.fov * Math.PI / 180, uBox: [W, H, L], uGap: D, uOver: over,
            uSeg: { v3: seg }, uSegE: { v3: segE }, uPanelBounce: 1 - 0.8 * P.pgrad, uPanelEdge: 1 + P.pgrad * P.pgradk, uPanelNorm: 1 / (1 + 0.24 * P.pgrad * P.pgradk), uAvg: avg, uFill: fill,
            uWallCol: [P.wall * 0.93, P.wall * 0.95, P.wall], uPanelCol: [P.panel * 0.78, P.panel * 0.87, P.panel], uBounce: P.bounce, uRing: P.ring, uRingAmt: P.ringamt, uEdgeAmt: P.edgeamt,
            uGloss: P.gloss, uRough: P.rough, uDisp: P.disp, uRS: Math.round(P.rs), uWallGloss: P.wgloss, uHaze: P.haze * (1 + puls), uSteps: Math.round(P.steps), uElN: nEl, uElView: P.eview,
            uElC: { v3: EC }, uElU: { v3: EU }, uElV: { v3: EV }, uElE: { v3: EE }, uElT: { f1: ET }, uWallE: { v3: WE }, uWallLit: P.wlight === 'room' ? 1 : 0, uWallView: P.wview, uWallHaze: P.whaze * 4,
            uLMDim: d, uLMSize: [LM.w, LM.h], uZB: 1.5 };
          draw(gl, PA, PT, Object.assign({}, U, { uRes: [32, 1] }));
          const patch = { tex: PT.tex };
          if (P.gloss > 0 || P.wgloss > 0) draw(gl, BK, LM, Object.assign({ uPatch: patch }, U, { uRes: [LM.w, LM.h] }));
          const room = (i, k) => { draw(gl, SC, RT[1], Object.assign({ uPatch: patch, uLMap: { tex: LM.tex }, uHist: { tex: RT[0].tex } }, U, { uRes: [rw, rh], uRef: Math.min(rh, rw * 9 / 16), uFrame: (n0 + i * 37) % 4096, uBlend: k })); RT.reverse(); };
          if (snap || (still === 0 && !(dt > 0))) { const many = P.accum > 0.01 && (P.haze > 0 || P.gloss > 0 || P.wgloss > 0) && snap ? 5 : 1; for (let i = 0; i < many; i++) room(i, 1 / (i + 1)); }
          else if (dt > 0) room(0, blend);
          else room(still + 5, 1 / (still + 5));          // (paused: cleaner and cleaner, then it rests)
        }
        // film look: bright pass to a quarter, blur; down to an eighth, blur wider; then the final grade
        const [A0, A1, B0, B1] = BLM, src = RT[0], glow = P.bloom > 0 || P.hal > 0;
        if (glow) {
          [A0, A1].forEach((b) => b.resize(Math.ceil(rw / 4), Math.ceil(rh / 4))); [B0, B1].forEach((b) => b.resize(Math.ceil(rw / 8), Math.ceil(rh / 8)));
          draw(gl, BR, A0, { uTex: { tex: src.tex }, uRes: [A0.w, A0.h], uExposure: P.exposure, uThresh: P.bthresh });
          const blur = (a, b, x, y) => draw(gl, BL, b, { uTex: { tex: a.tex }, uRes: [b.w, b.h], uDir: [x * wide, y * wide] }), wide = Math.min(rw, rh) / 1080, sp = 1 + P.bspread * 2.5;
          blur(A0, A1, 1, 0); blur(A1, A0, 0, 1); blur(A0, B0, 0, 0);
          blur(B0, B1, sp, 0); blur(B1, B0, 0, sp); blur(B0, B1, sp * 1.8, 0); blur(B1, B0, 0, sp * 1.8);
        }
        draw(gl, PO, out, { uTex: { tex: src.tex }, uA: { tex: A0.tex }, uB: { tex: B0.tex }, uRes: [f.W, f.H], uExposure: P.exposure, uVignette: P.vignette, uTime: t, uBloom: glow ? P.bloom : 0, uHal: glow ? P.hal : 0,
          uHalCol: hex(P.halcol).map(lin), uCA: P.ca, uGradeAmt: P.gradeamt, uGrade: { none: 0, warm: 1, cool: 2, bleach: 3 }[P.grade] || 0, uFlash: flashNow * P.flash, uFlashCol: hex(P.fcol) });
      },
      dispose() { RT.concat(BLM, LM, PT).forEach((x) => x.dispose()); },
    };
  },
};
