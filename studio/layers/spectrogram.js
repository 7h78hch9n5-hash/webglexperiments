/* Spectrogram: the gallery's Spectrogram as a layer (from experiments/spectrogram): sound as a land of dots. Pitch runs across, time runs
   into the distance; loud sound stands up as ridges, throws spray and columns while it is new, and crumbles into drifting dust as it ages.
   [studio]:
   - It hears the studio's own sound (Signals › Sound: the file, or the live input). Until there is one, its built-in, made-up sound plays
     in time with the tempo.
   - Any moment looks the same however you get there: kicks, new lands, flashes and camera cuts are counted from the start of the piece,
     and after a jump of the clock the last stretch is heard again first (as long as the land's History).
   - Left to the studio's effects, which do the same on any layer: glitch, mosaic, datamosh, grid, tracking, feedback (Echo), grain,
     halation (Glow), streaks (Smear), splits (Prism, Colour split). Long exposure and eye adaptation are left out.
   - Sizes in pixels are at 1080 high. In Interact, a drag turns the camera. */
import { target, bindTarget, program, draw, hexRGB } from '../core/gl.js';
import { lens } from './util.js';

/* ------------------------------------------------------------ GLSL --- */
const NOISE = `
vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
vec4 mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
vec4 permute(vec4 x){return mod289(((x*34.)+1.)*x);}
float snoise(vec3 v){
  const vec2 C=vec2(1./6.,1./3.); const vec4 D=vec4(0.,.5,1.,2.);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
  vec3 ns=0.142857142857*D.wyz-D.xzx;
  vec4 j=p-49.*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.+1.; vec4 s1=floor(b1)*2.+1.; vec4 sh=-step(h,vec4(0.));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 nr=1.79284291400159-0.85373472095314*vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3));
  p0*=nr.x; p1*=nr.y; p2*=nr.z; p3*=nr.w;
  vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.); m=m*m;
  return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

const HASH = `
uint pcg(uint v){ uint s=v*747796405u+2891336453u; uint w=((s>>((s>>28u)+4u))^s)*277803737u; return (w>>22u)^w; }
vec4 rnd4(uint i){ uint a=pcg(i); uint b=pcg(a+1u); uint c=pcg(b+2u); uint d=pcg(c+3u);
  return vec4(float(a>>8u),float(b>>8u),float(c>>8u),float(d>>8u))/16777216.; }`;

/* the land: ridged multifractal over warped simplex, two seeds blended while a new land grows */
const FS_HEIGHT = `#version 300 es
precision highp float;
uniform vec2 uRes, uExt;
uniform vec4 uA;   // scale, height, octaves, gain
uniform vec4 uB;   // warp, warp scale, ridge sharpness, valley
uniform vec4 uC;   // morph clock, drift clock, lacunarity, rise at the back
uniform vec4 uS0;  // seed A (xyz)
uniform vec4 uS1;  // seed B (xyz), w blend
uniform vec4 uD;   // x chop (fine grit in the height), y lift, z peak surge
uniform vec4 uP;   // PEAKS: height, cells per unit, sharpness, share of cells with a peak
uniform vec4 uP2;  // width (share of a cell), lean to edges, keep to crests, clock
uniform vec4 uP3;  // rise and fall, height variety, lean to back
uniform vec4 uP4;  // x style (0 scattered cones, 1 from the crests), y crest threshold, z jagged, w jag scale
uniform sampler2D uSpec;   // THE SOUND: loudness, pitch across (x), time as a tile fixed to the travelling land (y)
uniform vec4 uSq;  // x on, y loudness to height, z contrast, w how much of the noise land is kept underneath
uniform vec4 uSq2; // x how far the land has travelled (share of its depth, wrapped), y the now line (view z), z direction (+1 the sound travels away, -1 toward you), w warp with age
uniform vec4 uSq3; // x pitch layout (0 low to high, 1 lows in the middle, 2 highs in the middle), y erosion starts (age), z erodes over, w land sinks
uniform vec4 uSq4; // x voice stays near now
out vec4 o;
${NOISE}
${HASH}
// the ground itself pushed up into sharp cones, one chance per cell
float peaks(vec2 xz, vec3 sd){
  if(uP.x<=0.0001||uP.w<=0.0001) return 0.;
  vec2 g=vec2(xz.x,xz.y-uC.y)*uP.y;                 // world space: peaks travel with the land
  vec2 c0=floor(g);
  float best=0.;
  uint so=uint(sd.x*977.)+uint(sd.y*131.)*7919u;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec2 c=c0+vec2(float(x),float(y));
    vec4 r=rnd4(uint(int(c.x)+4096)*92821u+uint(int(c.y)+4096)*68917u+so);
    vec2 ctr=c+0.15+r.yz*0.7;
    vec2 w=ctr/uP.y+vec2(0.,uC.y);                    // where it stands now, in the view
    float ex=abs(w.x)/uExt.x, bz=clamp(-w.y/uExt.y*0.5+0.5,0.,1.);
    float share=uP.w*mix(1.,smoothstep(0.15,0.95,ex)*2.2,uP2.y)*mix(1.,bz*2.,uP3.z);
    if(r.x>share) continue;
    vec4 q=rnd4(uint(int(c.x)+4096)*15731u+uint(int(c.y)+4096)*789221u+so+3u);
    float rad=uP2.x*(0.55+0.9*q.x);
    vec2 dv=g-ctr;
    float d=length(dv);
    if(uP4.z>0.){ float an=atan(dv.y,dv.x); d*=1.+uP4.z*0.45*(snoise(vec3(cos(an)*2.,sin(an)*2.,q.w*20.+uC.x))+0.5*snoise(vec3(g*uP4.w*3.,q.z*9.))); }
    float t=max(0.,1.-d/rad);
    if(t<=0.) continue;
    float hh=pow(t,uP.z)*mix(1.,0.15+1.7*q.y*q.y,uP3.y);
    hh*=1.-uP3.x*smoothstep(0.,1.,0.5+0.6*snoise(vec3(uP2.w*(0.35+q.z*0.5),q.w*37.,5.3)));   // each its own slow, uneven breath
    best=max(best,hh);
  }
  return best;
}
vec2 land(vec2 xz, vec3 sd){
  vec3 p=vec3(xz.x*uA.x, uC.x, (xz.y-uC.y)*uA.x)+sd;
  vec3 q=p*uB.y;
  p+=uB.x*vec3(snoise(q), 0., snoise(q+vec3(5.2,1.3,2.8)));
  float f=1., amp=1., sum=0., norm=0., w=1.;
  int oct=int(uA.z);
  for(int k=0;k<8;k++){
    if(k>=oct) break;
    float n=1.-abs(snoise(p*f+float(k)*7.31));
    n=pow(n,uB.z);
    sum+=n*amp*w; norm+=amp;
    w=clamp(n*1.6,0.,1.);
    f*=uC.z; amp*=uA.w;
  }
  float r=sum/max(norm,1e-3);
  float ch=uD.x*snoise(p*9.7+3.1)*0.06;
  return vec2(r+ch, r);
}
// the land's own crests pulled up into fins and spires: they are the same ridges, only taller
float crestPeaks(vec2 xz, vec3 sd, float ridge){
  float t=smoothstep(uP4.y,uP4.y+0.22,ridge);
  if(t<=0.) return 0.;
  vec2 xw=vec2(xz.x,xz.y-uC.y);                    // world space: peaks travel with the land
  vec3 p=vec3(xw*uP.y*0.6,uC.x*1.5)+sd*1.7;        // the peaks' shape changes only as the land does (Morph speed)
  float tall=0.5+0.5*snoise(p);                                  // some stretches of ridge rise, others stay low
  tall=mix(1.,smoothstep(1.-uP.w*1.4,1.,tall+0.15)*1.6,uP3.y);
  float jag=1.;
  if(uP4.z>0.){
    vec3 q=vec3(xw*uP4.w*6.,uC.x*2.)+sd;
    float n=abs(snoise(q))*0.65+abs(snoise(q*2.3+4.1))*0.35;      // broken, spiky tops
    jag=mix(1.,pow(1.-n,2.)*1.8,min(uP4.z,1.));
  }
  float ex=abs(xz.x)/uExt.x, bz=clamp(-xz.y/uExt.y*0.5+0.5,0.,1.);
  float lean=mix(1.,smoothstep(0.15,0.95,ex)*2.,uP2.y)*mix(1.,bz*2.,uP3.z);
  float br=1.-uP3.x*smoothstep(0.,1.,0.5+0.6*snoise(vec3(xw*0.35,uP2.w*0.35)+sd.zxy));
  return pow(t,uP.z*0.6)*tall*jag*lean*br;
}
// how old the sound at this depth is: 0 at the now line, 1 at the far edge of its travel, below 0 before the line
float sndAge(float z){ float span=uSq2.z>0.?(uSq2.y+uExt.y):(uExt.y-uSq2.y); return uSq2.z*(uSq2.y-z)/max(span,0.01); }
// the sound here: loudness (0-1) and age
vec2 sound(vec2 xz){
  float age=sndAge(xz.y);
  vec2 q=xz;
  if(uSq2.w>0.){                                  // new sound is drawn true; as it ages it swirls
    vec3 w=vec3(xz.x*0.55,(xz.y-uC.y)*0.55,uC.x*0.6);
    q+=uSq2.w*smoothstep(0.02,0.6,age)*0.7*vec2(snoise(w),snoise(w+vec3(7.1,3.3,1.7)));
  }
  float u=clamp(q.x/uExt.x,-1.,1.);
  float f=uSq3.x<0.5?u*0.5+0.5:(uSq3.x<1.5?abs(u):1.-abs(u));
  float s=texture(uSpec,vec2(f,q.y/(2.*uExt.y)-uSq2.x)).r;
  float aw=sndAge(q.y);
  s*=smoothstep(0.,0.012,aw)*(1.-smoothstep(0.985,1.,aw));   // nothing before the line, nothing from past the far edge
  return vec2(pow(s,uSq.z),age);
}
void main(){
  vec2 uv=gl_FragCoord.xy/uRes;
  vec2 xz=(uv*2.-1.)*uExt;
  vec2 a=land(xz,uS0.xyz);
  if(uS1.w>0.0001) a=mix(a,land(xz,uS1.xyz),uS1.w);
  bool crest=uP4.x>0.5, snd=uSq.x>0.5;
  float sv=0., pre=1., old=0., voice=1., keep=1.;
  if(snd){
    vec2 s2=sound(xz); sv=s2.x;
    pre=smoothstep(-0.02,0.,s2.y);                                   // the ground before the now line lies flat
    old=smoothstep(uSq3.y,uSq3.y+uSq3.z,s2.y);                       // 0 fresh, 1 worn away
    voice=mix(1.,exp(-max(s2.y,0.)*4.),uSq4.x)*(1.-0.85*old)*pre;    // what spray, streaks and columns rise from
    keep=uSq.w;
  }
  float rr=snd?max(sv,a.y*keep):a.y;              // the crests: the loud sound (and whatever land is kept under it)
  float pk=crest?crestPeaks(xz,uS0.xyz,rr):peaks(xz,uS0.xyz);
  if(uS1.w>0.0001){ float pb=crest?crestPeaks(xz,uS1.xyz,rr):peaks(xz,uS1.xyz); pk=mix(pk,pb,uS1.w); }
  if(!crest) pk*=mix(1.,smoothstep(0.25,0.75,rr),uP2.z);              // keep to the crests
  if(uP.x<=0.0001) pk=0.;
  float sink=1.-uSq3.w*old;
  float h=(a.x-0.42)*uA.y*uD.y*keep*pre;
  h+=sv*uSq.y*uD.y*sink;
  h+=pk*uP.x*uD.z*sink*pre;
  float ex=abs(xz.x)/uExt.x;
  h+=uB.w*pow(ex,3.)*uA.y;                       // valley: the sides rise into walls
  float bz=clamp(-xz.y/uExt.y,0.,1.);
  h+=uC.w*bz*bz*uA.y;                             // rise toward the back
  o=vec4(h,max(rr,pk*0.9)*voice,pk*voice,1.);
}`;

const COLBASE = `
// where column s stands (the same in every program, so the land knows where a flashing column is)
vec2 colBaseUV(int s, float seed, out float ux){
  vec4 a=rnd4(uint(s)*7u+uint(seed)*7919u+3u);
  ux=a.x*2.-1.; ux=sign(ux)*pow(abs(ux),1./(1.+4.*uCB.x));
  float uz=1.-2.*pow(a.y,1./(1.+3.*uCB.y));
  vec2 uv=vec2(ux,uz)*0.5*0.98+0.5;
  if(uSh.y>0.5){                                       // travelling: columns ride the land; each lap round brings a new place across
    float v=uv.y+uSh.z, cyc=floor(v);
    uv.y=fract(v);
    if(cyc!=0.){ vec4 nx=rnd4(uint(s)*29u+uint(cyc+5000.)*2654435761u); float x2=nx.x*2.-1.; ux=sign(x2)*pow(abs(x2),1./(1.+4.*uCB.x)); uv.x=ux*0.49+0.5; }
  }
  return uv;
}
`;

/* shared by every point program: where the land is, how bright, its waves, its sparkle, and the depth of field */
const SHADE = `
uniform sampler2D uH;
uniform mat4 uVP;
uniform vec3 uCam;
uniform vec2 uExt;
uniform vec4 uL;   // light dir xyz, ambient
uniform vec4 uK;   // diffuse, ridge glow, ridge power, cam distance
uniform vec4 uF;   // fades: near start, near full, far start, far gone (x cam distance)
uniform vec4 uPx;  // px scale, brightness, size, grit
uniform vec4 uPG;  // x steep faces kept bright, y peak glow
uniform vec4 uW;   // ripple: height, speed, width, age (< 0 off)
uniform vec4 uW2;  // ripple origin xz, ripple glow, scan on
uniform vec4 uW3;  // scan: place along the land (z), width, lift, glow
uniform vec4 uW4;  // ripple size, ripple jitter, scan size, scan jitter
uniform vec4 uW5;  // ripple wake, scan wake, scan direction (+1 toward you, -1 away), steady frame (for jitter)
uniform vec4 uRA[4]; // rings: origin xz, how far the front has spread, width
uniform vec4 uRB[4]; // x strength (0 = none)
uniform vec4 uSB2[2];// bands: x where along the land, y strength
uniform vec4 uJ;   // shimmer, frame, real clock, land clock
uniform vec4 uSp;  // sparkle: amount, density, rate, flash length
uniform vec4 uSp2; // shade only, glow, size, kick boost
uniform vec4 uSpK; // sparkle per kind: land, peaks, columns, spray
uniform vec4 uLf;  // LIFE CYCLE: depth, life (s), hold share, clock (motion clock)
uniform vec4 uLf2; // life variety, wave share, wave speed, seconds (motion clock) since the kick (< 0 none)
uniform vec4 uLf3; // per kind: land, peaks & streaks, mesh lines, columns
uniform vec4 uLf4; // x spray, y seconds since the kick before (< 0 none)
uniform vec4 uLw;  // wave origins: this kick xz, the kick before xz
uniform vec4 uDf;  // depth of field: amount, focus distance, sharp band, blades
uniform vec4 uDf2; // rim, rotation, largest disc px
uniform vec4 uSh;  // TRAVEL: x how far the land has carried the dots (share of the land's depth), y 1 = fade the near and far edges
uniform vec3 uCamF;  // the way the camera faces (depth of field measures depth along it)
uniform vec2 uVp;    // the drawing size in px
uniform vec4 uMo;    // MOTION SMEAR: streak, colour split, split starts at (px a frame), on
uniform vec4 uMo2;   // x frame normalisation (motion counted per 1/60 s)
uniform sampler2D uHp;   // last frame's land, for where each dot was
uniform vec4 uPv;    // last frame: travel shift, land clock, peak flow clock, scatter age (< 0 none)
uniform vec4 uPv2;   // last frame: x motion clock step, y column flow clock, z frame time
uniform vec4 uRAp[4]; uniform vec4 uRBp[4]; uniform vec4 uSB2p[2];   // last frame's rings and bands
uniform vec4 uSpK2;  // sparkle on the land streaks
uniform vec4 uCB;    // COLUMNS, shared: lean to edges, lean to back, on crests (1), crest level
uniform vec4 uCLi[16];// flashing columns, brightest first: which column, how bright now, its seed (the first 8 light the land)
uniform vec4 uCLp;   // their colour, how far their light reaches
uniform vec4 uCLk;   // x how strongly their light falls on the land, y 1 = any flashing
uniform vec4 uFm;    // FORM: x which (0 land, 1 ring, 2 tunnel, 3 curtain), y radius, z how far round (share of a turn), w time stretch
uniform vec4 uSn;    // SOUND: x on, y the now line (view z), z direction, w seconds of history from the line to the far edge (0 = still)
uniform vec4 uEr;    // EROSION: starts (age), erodes over, free dust lasts (s), comes to rest (s)
uniform vec4 uEr2;   // lift, wind, turbulence, swirl size
uniform vec4 uEr3;   // x colour by age, y how fast the land moves through the view (units/s, signed), z brightness before the line, w dust brightness
uniform vec3 uEc0, uEc1, uEc2;   // dust colours: fresh, mid-life, old
out float vS;
out vec3 vC;         // the dot's colour (white unless a column tints it or lights it)
vec3 gCol=vec3(1.);
flat out vec4 vG;    // radius px, streak px, split px, mode (0 a plain dot, 1 a soft disc, 2 the lens aperture)
flat out vec2 vDir;
float gPk; float gWave; float gWsize; float gWjit;
vec2 gMv=vec2(0.);   // how far this dot moved on screen since the last frame, px (set before place)
vec3 gOff=vec3(0.), gOffP=vec3(0.);   // a push in the bent space, after the form (free dust: lift, wind, swirl), now and a frame ago
// the space the land is bent into. Everything is worked out on the flat land, then placed through this.
vec3 formP(vec3 p){
  int f=int(uFm.x+0.5);
  if(f==0) return p;
  float th=p.x/uExt.x*3.14159265*uFm.z;
  if(f==1){ float rho=uFm.y+(uExt.y-p.z)*uFm.w; return vec3(sin(th)*rho,p.y,cos(th)*rho); }       // ring: pitch round, time outward
  if(f==2){ float r=max(uFm.y-p.y,0.03); return vec3(sin(th)*r,uFm.y-cos(th)*r,p.z); }             // tunnel: pitch round you, heights point inward
  return vec3(p.x,(uExt.y-p.z)*uFm.w-uExt.y*uFm.w,p.y);                                            // curtain: a wall, heights toward you
}
float sndAge(float z){ float span=uSn.z>0.?(uSn.y+uExt.y):(uExt.y-uSn.y); return uSn.z*(uSn.y-z)/max(span,0.01); }
${COLBASE}
// the light flashing columns throw on the land around them
float colGlow(vec2 xz){
  if(uCLk.y<0.5) return 0.;
  float g=0.;
  for(int i=0;i<8;i++){
    vec4 L=uCLi[i];
    if(L.y<=0.001) continue;
    float ux; vec2 uvL=colBaseUV(int(L.x+0.5),L.z,ux);
    float gate=1.;
    if(uCB.z>0.5){ vec4 t=texture(uH,uvL); gate=smoothstep(uCB.w,uCB.w+0.25,max(t.g,t.b*1.2)); }
    vec2 d=xz-(uvL*2.-1.)*uExt;
    g+=L.y*gate*exp(-dot(d,d)/max(uCLp.w*uCLp.w,0.01));
  }
  return g;
}
// add flashing columns' light to a dot: brighter, and tinted toward the columns' colour
void glowOn(inout float b, vec2 xz, float facing){
  float g=colGlow(xz);
  if(g<=0.0005) return;
  float add=g*uCLk.x*facing;
  gCol=(gCol*b+uCLp.rgb*add)/max(b+add,1e-4);
  b+=add;
}
// the shape of a wave front. x: distance from the front in widths, positive ahead of it.
// Ahead it rises quickly out of the still land; behind, the land springs back and rings down (the wake).
// Returns lift (signed) and energy (for glow, swell and jitter), so every part follows the same front.
vec2 front(float x, float wake){
  float g=exp(-x*x*1.6);
  if(x>=0.||wake<=0.) return vec2(g,g);
  float damp=mix(3.,0.45,wake), k=exp(x*damp);
  vec2 w=vec2(k*cos(x*2.3), k*(0.5+0.5*cos(x*2.3)));
  return mix(vec2(g),w,min(wake*3.,1.));
}
// ripple and scan: each can lift the land, light it, swell its dots and shake them
vec4 wavesA(vec2 xz, vec4 RA[4], vec4 RB[4], vec4 SB[2]){
  vec4 o=vec4(0.);
  for(int i=0;i<4;i++){
    float e=RB[i].x;
    if(e<=0.) continue;
    float d=distance(xz,RA[i].xy);
    vec2 f=front((d-RA[i].z)/max(RA[i].w,0.02),uW5.x)*e/(1.+d*0.12);
    o+=vec4(uW.x*f.x,uW2.z*f.y,uW4.x*f.y,uW4.y*f.y);
  }
  for(int i=0;i<2;i++){
    float e=SB[i].y;
    if(e<=0.) continue;
    vec2 f=front(-uW5.z*(SB[i].x-xz.y)/max(uW3.y,0.02),uW5.y)*e;
    o+=vec4(uW3.z*f.x,uW3.w*f.y,uW4.z*f.y,uW4.w*f.y);
  }
  return o;
}
vec4 waves(vec2 xz){ return wavesA(xz,uRA,uRB,uSB2); }
vec3 landPrev(vec2 uv){                                  // where the land stood last frame (for the motion smear)
  vec2 xz=(uv*2.-1.)*uExt;
  return vec3(xz.x, texture(uHp,uv).r+wavesA(xz,uRAp,uRBp,uSB2p).x, xz.y);
}
vec3 landAt(vec2 uv, out float ridge, out vec3 n){
  vec4 t=texture(uH,uv);
  float e=1./float(textureSize(uH,0).x);
  float hx=texture(uH,uv+vec2(e,0.)).r-texture(uH,uv-vec2(e,0.)).r;
  float hz=texture(uH,uv+vec2(0.,e)).r-texture(uH,uv-vec2(0.,e)).r;
  vec2 d=2.*e*2.*uExt;
  n=normalize(vec3(-hx/d.x,1.,-hz/d.y));
  ridge=t.g; gPk=t.b;
  vec2 xz=(uv*2.-1.)*uExt;
  vec4 w=waves(xz); gWave=w.y; gWsize=w.z; gWjit=w.w;
  return vec3(xz.x, t.r+w.x, xz.y);
}
float fades(float dist){
  float k=dist/uK.w;
  return smoothstep(uF.x,uF.y,k)*(1.-smoothstep(uF.z,uF.w,k));
}
float lightAt(vec3 n, float ridge){
  float b=uL.w+uK.x*max(dot(n,uL.xyz),0.)+uK.y*pow(clamp(ridge,0.,1.),uK.z);
  b*=1.+uPG.x*min(1./max(n.y,0.05)-1.,8.);          // dots on steep faces are spread thin: brighten them so peaks still read
  return b+uPG.y*gPk*gPk+gWave;
}
// a dot's life: it fades in, holds, fades out, and is reborn in the same place; a kick's wave of births resyncs part of them
float lifeK(uint id, vec2 xz, float kind){
  float amt=uLf.x*kind;
  if(amt<=0.) return 1.;
  vec4 r=rnd4(id*41u+3u);
  float L=max(uLf.y,0.05)*mix(1.,0.4+1.2*r.x,uLf2.x);
  float ph=fract(uLf.w/L+r.y);
  if(uLf2.y>0.&&r.z<uLf2.y){
    float sp=max(uLf2.z,0.05);
    float tb=uLf2.w>=0.?uLf2.w-distance(xz,uLw.xy)/sp:-1.;
    if(tb>=0.) ph=fract(tb/L);
    else { float tp=uLf4.y>=0.?uLf4.y-distance(xz,uLw.zw)/sp:-1.; if(tp>=0.) ph=fract(tp/L); }
  }
  float a=max(0.02,(1.-uLf.z)*0.5);
  float e=smoothstep(0.,a,ph)*(1.-smoothstep(1.-a,1.,ph));
  return mix(1.,e,amt);
}
// a dot in shade flashes now and then with its own light
float sparkle(uint id, float lit, float kind){
  float amt=uSp.x*kind;
  if(amt<=0.) return 0.;
  vec4 r=rnd4(id*11u+5u);
  float c=uJ.z*uSp.z*(0.6+0.8*r.x)+r.y*10.;
  float cyc=floor(c), f=fract(c);
  vec4 q=rnd4(id*7u+uint(cyc)*2654435761u+9u);
  if(q.x>uSp.y*(1.+uSp2.w)) return 0.;
  float L=max(uSp.w,0.02);
  if(f>L) return 0.;
  float e=1.-f/L; e*=e;
  return amt*e*mix(1.,clamp(1.-lit*0.7,0.,1.),uSp2.x);
}
void place(vec3 p, float b, float sizeMul, float sp){
  if(gWjit>0.001){ vec4 q=rnd4(uint(gl_VertexID)*31u+uint(uW5.w)*2654435761u+77u); p+=(q.xyz-0.5)*gWjit*0.12; }
  float zf=p.z;                                          // its depth on the flat land
  p=formP(p)+gOff;
  gl_Position=uVP*vec4(p,1.);
  float dist=max(distance(p,uCam),0.01);
  float s=uPx.z*sizeMul*uPx.x*clamp(uK.w/dist,0.45,3.)*(1.+uSp2.z*sp*2.);
  s*=1.+gWsize*1.5;
  float bb=(b+sp*uSp2.y*3.)*fades(dist)*uPx.y;
  if(uSh.y>0.5){ float vz=(zf/uExt.y+1.)*0.5; bb*=smoothstep(0.,0.08,vz)*smoothstep(1.,0.92,vz); }   // dots wrap round from behind you to the horizon: hide the seam
  if(uSn.x>0.5) bb*=mix(uEr3.z,1.,smoothstep(-0.02,0.,sndAge(zf)));                                  // the waiting ground before the now line
  float E=bb*s*s;                                        // the light this dot carries: a blurred or smeared dot spreads it, never adds to it
  float R=s*0.5, mode=0.;
  if(uDf.x>0.){                                          // depth of field, as in Confluence: out of focus, a dot opens into a wider, fainter disc
    float depth=max(dot(p-uCam,uCamF),0.05);
    float coc=max(abs(depth-uDf.y)-uDf.z,0.)/depth*uDf.x*40.*uPx.x;
    float Rb=min(max(R,coc),uDf2.z*uPx.x);
    if(Rb>R+0.05){ mode=(uDf.w>0.5&&Rb>R*2.5)?2.:1.; R=Rb; }
  }
  float streak=0., split=0.; vec2 dir=vec2(1.,0.);
  if(uMo.w>0.5){                                         // smeared along its motion, as in Confluence
    float sl=length(gMv);
    if(sl>1e-3&&sl<400.*uPx.x){
      dir=gMv/sl;
      split=min(max(0.,sl-uMo.z*uPx.x)*uMo.y*0.45,12.*uPx.x);
      split*=smoothstep(0.,1.5*uPx.x,split);            // eases in as it speeds up, so a jolt doesn't flash a rainbow
      if(split<0.06) split=0.;
      streak=min(sl*uMo.x*0.9,26.*uPx.x);
      if(streak>0.05||split>0.) mode=max(mode,1.);
    }
  }
  if(mode<0.5){
    if(s<1.){ bb*=s*s; s=1.; }
    gl_PointSize=s; vS=sp>0.01?-s:s; vG=vec4(R,0.,0.,0.); vDir=vec2(1.,0.); vB=bb; vC=gCol;
    return;
  }
  R=max(R,0.75);
  float S=2.*(R+split*1.125+streak+1.);
  // spread the dot's light over the shape it is drawn as (soft disc, capsule, colour fan or aperture)
  float A=(mode>1.5&&streak<0.05&&split<0.05)?2.4*R*R:1.73*R*R+3.*R*streak+2.4*R*split;
  gl_PointSize=S; vS=S; vG=vec4(R,streak,split,mode); vDir=vec2(dir.x,-dir.y); vB=E/max(A,0.3); vC=gCol;
}
void hide(){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; vB=0.; vS=0.; vG=vec4(0.); vDir=vec2(1.,0.); vC=vec3(1.); }`;

/* the land's dots: on the surface, drifting like sand, blasted off by kicks, shimmering */
const VS_POINTS = `#version 300 es
precision highp float;
uniform int uN;
uniform float uJit;
uniform vec4 uM;   // blown sand: share, speed, life (s on its clock)
uniform vec4 uMd;  // blown sand: wind direction (xz), speed variety, wander
uniform vec4 uMg;  // gusts: strength, how often (per s), how fast they roll across the land, height effect
uniform vec4 uMg2; // kick gust: strength, time since the kick on the sand's clock (< 0 none), how long it lasts
uniform vec4 uM2;  // scatter: share, distance, out time, seconds since the kick (< 0 none)
uniform vec4 uM3;  // scatter: spring, up-ness, kick index, current turn
uniform vec4 uStk; // streaks: share, height, crest threshold, lean to edges
uniform vec4 uStk2;// streaks: top fade, thin out, surge, lean to back
uniform vec4 uStk3;// x 1 = this draw is the streaks, y brightness
uniform vec4 uSF;  // STREAK FLOW: share flowing, stream length, direction (0 both, 1 up, -1 down), flow clock
uniform vec4 uPF;  // PEAK FLOW: share of peak dots flowing, stream length, direction (0 both, 1 up, -1 down), flow clock
uniform vec4 uPF2; // x only on peaks above
out float vB;
${HASH}
${NOISE}
${SHADE}
// where on the land a dot sits, for a given moment (travel shift, land clock, flow clock): so the same dot can be found
// now and a frame ago, for the motion smear
vec2 dotUV(uint id, vec4 r, vec4 r2, bool streak, float shift, float landC, float flowC, out float fk, out bool ok){
  int i=gl_VertexID%uN, j=gl_VertexID/uN;
  vec2 uv=(vec2(float(i),float(j))+0.5+(r.xy-0.5)*uJit)/float(uN);
  uv.y=fract(uv.y+shift);                             // the dots travel with the land, wrapping from behind you to the horizon
  fk=1.; ok=true;
  if(streak){                                          // streak dots: look for a crest to rise from (first of 8 tries that passes)
    bool found=false;
    for(int k=0;k<8;k++){
      vec4 c=rnd4(id*53u+uint(k)*7919u+5u);
      c.y=fract(c.y+shift);
      vec4 t=texture(uH,c.xy);
      float ex=abs(c.x*2.-1.), bz=1.-c.y;
      float g=smoothstep(uStk.z,uStk.z+0.25,max(t.g,t.b*1.2))*mix(1.,smoothstep(0.2,1.,ex)*2.2,uStk.w)*mix(1.,bz*2.,uStk2.w);
      if(g>c.z){ uv=c.xy; found=true; break; }
    }
    ok=found;
    return uv;
  }
  if(r2.x<uM.x){                                     // drifting sand: a short life sliding along the currents, then reborn elsewhere
    float c=landC/max(uM.z,0.05)+r2.y, age=fract(c);
    vec4 q=rnd4(id*9u+uint(floor(c)+100.)*747796405u);
    vec2 u0=vec2(q.x,fract(q.y+shift));
    // every grain blows the same way, each at its own speed: Speed variety spreads them from crawling to racing
    float spd=uM.y*exp((r2.w*2.-1.)*uMd.z);
    if(uMg.w!=0.){ vec4 t0=texture(uH,u0); spd*=max(0.03,1.+uMg.w*(max(t0.g,t0.b)*2.-1.)*1.5); }   // height: faster on the crests (or in the valleys)
    vec2 dir=uMd.xy, side=vec2(-dir.y,dir.x);
    float L=max(uM.z,0.05), tNow=landC, tBorn=landC-age*L;
    float dist=age*L;                                  // how far it has blown, in seconds at its own speed
    vec2 x0=(u0*2.-1.)*uExt;
    float lag=dot(x0,dir)/max(uMg.z,0.05);             // gusts roll across the land with the wind, reaching far grains later
    if(uMg.x>0.){                                       // gusts: the wind rises and falls; each grain speeds and slows as a gust passes
      float w=6.2832*uMg.y;
      float t1=tNow-lag, t2=tBorn-lag;
      float H1=-0.5*cos(w*t1)/w-0.5*cos(1.73*w*t1+1.)/(1.73*w), H0=-0.5*cos(w*t2)/w-0.5*cos(1.73*w*t2+1.)/(1.73*w);
      dist+=uMg.x*(H1-H0);
    }
    if(uMg2.x>0.&&uMg2.y>=0.){                          // a kick sends a gust through
      float td=max(uMg2.z,0.05), a1=uMg2.y-lag, a0=uMg2.y-age*L-lag;
      float K1=a1>0.?td*(1.-exp(-a1/td)):0., K0=a0>0.?td*(1.-exp(-a0/td)):0.;
      dist+=uMg2.x*(K1-K0);
    }
    float sway=uMd.w*0.12*sin(age*6.2832*(0.6+q.z*1.2)+q.w*6.2832);
    uv=u0+(dir*dist*spd+side*sway)/(2.*uExt);
    fk=sin(3.14159*age);
    if(any(lessThan(uv,vec2(0.002)))||any(greaterThan(uv,vec2(0.998)))) fk=0.;
    return uv;
  }
  if(uPF.x>0.){                                        // peak flow: the peaks' own dots stream up and down their slopes
    float w=smoothstep(uPF2.x,uPF2.x+0.18,texture(uH,uv).b);
    vec4 rf=rnd4(id*61u+7u);
    if(w>0.01&&rf.x<uPF.x){
      float L=max(uPF.y,0.05);
      float age=fract(flowC/L+rf.y);                  // the flow clock already carries the speed
      float dirS=uPF.z==0.?(rf.z<0.5?1.:-1.):uPF.z;
      float stp=(age-0.5)*L*dirS*w/8.;                // each dot runs a stretch centred on its home, so the peak stays evenly covered
      float e=1./float(textureSize(uH,0).x);
      for(int k=0;k<8;k++){                           // follow the steepest line, a step at a time
        float hx=texture(uH,uv+vec2(e,0.)).r-texture(uH,uv-vec2(e,0.)).r;
        float hz=texture(uH,uv+vec2(0.,e)).r-texture(uH,uv-vec2(0.,e)).r;
        vec2 g=vec2(hx/(4.*e*uExt.x),hz/(4.*e*uExt.y));
        float gl=length(g);
        if(gl<1e-4) break;
        uv+=(g/gl)*stp/sqrt(1.+gl*gl)/(2.*uExt);      // an even pace along the surface, however steep
      }
      uv=clamp(uv,0.001,0.999);
      fk*=mix(1.,sin(3.14159*age),w);                 // born and gone softly at the ends of its run
    }
  }
  return uv;
}
vec3 scatterAt(uint id, vec4 r2, vec3 n, float age){  // kick scatter: off the surface and back
  if(age<0.||r2.z>=uM2.x) return vec3(0.);
  float t=age/max(uM2.z,0.02);
  float f=mix(t*exp(1.-t),exp(-0.35*t)*sin(1.5708*t)*1.3,uM3.x);
  vec4 q=rnd4(id*13u+uint(uM3.z)*2246822519u);
  vec3 dir=normalize(mix((q.xyz-0.5)*2.,n+vec3(0.,0.6,0.),uM3.y)+1e-4);
  return dir*uM2.y*f*(0.25+0.75*q.w);
}
void main(){
  bool streak=uStk3.x>0.5;
  uint id=uint(gl_VertexID)+(streak?50000000u:0u);
  vec4 r=rnd4(id*3u+17u), r2=rnd4(id*5u+101u);
  if(streak) r2.xz=vec2(2.);
  float fk; bool ok;
  vec2 uv=dotUV(id,r,r2,streak,uSh.x,uJ.w,uPF.w,fk,ok);
  if(!ok){ hide(); return; }
  float ridge; vec3 n;
  vec3 p=landAt(uv,ridge,n);
  p.y+=(r.z-0.5)*0.012;
  p+=scatterAt(id,r2,n,uM2.w);
  if(uJ.x>0.){ vec4 q=rnd4(id*17u+uint(uJ.y)*3266489917u); p+=(q.xyz-0.5)*uJ.x*0.03; }
  float lit=lightAt(n,ridge);
  float b=lit*mix(1.,r.w*2.,uPx.w)*fk;
  /* EROSION: past its own moment each dot is let go. It keeps the land's pace for a while, then is left behind;
     it lifts, blows and swirls, changes colour with its age as dust, and fades. */
  vec3 dOffP=vec3(0.); float dLagP=0.;
  if(uSn.x>0.5&&!streak&&uSn.w>0.&&uEr.z>0.){
    vec4 rd=rnd4(id*71u+37u);
    float aRel=uEr.x+rd.x*uEr.y, a=sndAge(p.z);
    if(a>aRel){
      float tr=(a-aRel)*uSn.w, life=uEr.z*(0.45+1.1*rd.y), k=tr/life;      // seconds since it was let go
      if(k>=1.){ hide(); return; }
      float tau=max(uEr.w,0.02), trP=max(tr-uPv2.z,0.);
      vec3 q=vec3(p.xz*uEr2.w,uJ.z*0.12)+rd.zwx*9.;
      vec3 turb=vec3(snoise(q),snoise(q+vec3(3.7,9.1,1.3))+0.3,snoise(q+vec3(8.3,2.9,5.1)))*uEr2.z;
      vec3 lin=vec3(uEr2.y*(0.4+1.2*rd.z),uEr2.x*(0.3+1.4*rd.w),0.);
      gOff=lin*tr+turb*(1.-exp(-tr*0.9));
      dOffP=lin*trP+turb*(1.-exp(-trP*0.9));
      p.z-=uEr3.y*(tr-tau*(1.-exp(-tr/tau)));                              // the land goes on without it
      dLagP=uEr3.y*(trP-tau*(1.-exp(-trP/tau)));
      float fd=pow(1.-k,1.5);
      b*=fd*mix(1.,uEr3.w,smoothstep(0.,0.15,k)); fk*=fd;
      float kc=pow(k,0.55); vec3 c=kc<0.5?mix(uEc0,uEc1,kc*2.):mix(uEc1,uEc2,kc*2.-1.);
      gCol=mix(vec3(1.),c,uEr3.x);
    }
  }
  vec4 r3=rnd4(id*23u+71u);
  vec3 lift=vec3(0.), liftPrev=vec3(0.);
  if(streak){                                         // dots of the land smeared upward off its crests and peaks
    float ex=abs(p.x)/uExt.x, bz=clamp(-p.z/uExt.y*0.5+0.5,0.,1.);
    float gate=smoothstep(uStk.z,uStk.z+0.25,max(ridge,gPk*1.2))*mix(1.,smoothstep(0.2,1.,ex)*2.2,uStk.w)*mix(1.,bz*2.,uStk2.w);
    if(r3.x>uStk.x){ hide(); return; }
    gate=max(gate,0.35);
    float t0=pow(r3.y,uStk2.y), t=t0, tPrev=t0;
    float hh=uStk.y*gate*(0.25+1.5*r3.z*r3.z)*uStk2.z*(1.+gPk*1.5);
    vec4 r4=rnd4(id*29u+13u);
    float flowFade=1.;
    vec4 rf=rnd4(id*67u+29u);
    if(uSF.x>0.&&rf.x<uSF.x&&hh>0.001){                 // streak flow: the rising dots run up and down their streak
      float L=max(uSF.y,0.05);
      float age=fract(uSF.w/L+rf.y), age2=fract(uPv2.w/L+rf.y);
      float dirS=uSF.z==0.?(rf.z<0.5?1.:-1.):uSF.z;
      t=t0+(age-0.5)*L*dirS/hh;                         // a stretch centred on its home, so the streak stays evenly filled
      tPrev=abs(age2-age)<0.5?clamp(t0+(age2-0.5)*L*dirS/hh,0.,1.):t;
      flowFade=sin(3.14159*age)*step(0.,t)*step(t,1.);
      t=clamp(t,0.,1.);
    }
    lift=vec3((r4.x-0.5)*uStk3.z*sqrt(t)*hh, t*hh, (r4.y-0.5)*uStk3.z*sqrt(t)*hh);
    liftPrev=vec3((r4.x-0.5)*uStk3.z*sqrt(tPrev)*hh, tPrev*hh, (r4.y-0.5)*uStk3.z*sqrt(tPrev)*hh);
    b*=flowFade;
    p+=lift;
    b*=pow(1.-t,uStk2.x)*uStk3.y;
  }
  float lf=lifeK(id,p.xz,streak?uLf3.y:mix(uLf3.x,uLf3.y,smoothstep(0.05,0.4,gPk)));
  b*=lf; fk*=lf;
  glowOn(b,p.xz,fk*(0.35+0.65*max(n.y,0.)));
  float sp=sparkle(id,lit,streak?uSpK2.x:mix(uSpK.x,uSpK.y,smoothstep(0.05,0.4,gPk)))*fk;
  if(b+sp<=0.) { hide(); return; }
  if(uMo.w>0.5){                                      // where this dot was a frame ago, for the smear
    float fk2; bool ok2;
    vec2 uv2=dotUV(id,r,r2,streak,uPv.x,uPv.y,uPv.z,fk2,ok2);
    if(ok2&&abs(uv2.y-uv.y)<0.5){
      vec3 p2=landPrev(uv2);
      p2.y+=(r.z-0.5)*0.012;
      p2+=scatterAt(id,r2,n,uPv.w)+liftPrev;
      p2.z-=dLagP; gOffP=dOffP;
      vec4 c0=uVP*vec4(formP(p)+gOff,1.), c1=uVP*vec4(formP(p2)+gOffP,1.);
      if(c0.w>0.02&&c1.w>0.02) gMv=(c0.xy/c0.w-c1.xy/c1.w)*0.5*uVp*uMo2.x;
    }
  }
  place(p,b,mix(1.,0.5+r.z,0.6),sp);
}`;

const VS_LINES = `#version 300 es
precision highp float;
uniform int uN;
out float vB;
${HASH}
${SHADE}
uniform float uLineA;
void main(){
  int i=gl_VertexID%(uN+1), j=gl_VertexID/(uN+1);
  vec2 uv=vec2(float(i),float(j)+fract(uSh.x*float(uN)))/float(uN);
  float ridge; vec3 n;
  vec3 p=landAt(uv,ridge,n);
  place(p,lightAt(n,ridge)*uLineA*lifeK(uint(gl_VertexID)+90000000u,p.xz,uLf3.z),1.,0.);
}`;

/* crest spray: dots thrown off the ridge tops and peaks, falling back; part of them launch together on each kick */
const VS_SPRAY = `#version 300 es
precision highp float;
uniform vec4 uR;   // launch speed, spread, gravity, life (s)
uniform vec4 uR2;  // share that bursts on kicks, seconds since the kick (< 0 none), kick power, kick index
uniform vec4 uR3;  // crest threshold, brightness, wind x, wind z
uniform vec4 uR4;  // x the spray's clock
out float vB;
${HASH}
${SHADE}
void main(){
  uint id=uint(gl_VertexID);
  vec4 r=rnd4(id*19u+31u);
  bool burst=r.x<uR2.x;
  float age, cyc, life=max(uR.w,0.05);
  if(burst){ if(uR2.y<0.){ hide(); return; } age=uR2.y*(0.6+0.8*r.y); cyc=uR2.w; }
  else { float c=uR4.x/life+r.y; age=fract(c)*life; cyc=floor(c); }
  if(age>life*(burst?1.6:1.)){ hide(); return; }
  // look for a crest to leave from: the first of 8 tries that passes, so nearly every spray dot is alive
  vec2 uv=vec2(-1.);
  for(int k=0;k<8;k++){
    vec4 c=rnd4(id*31u+uint(cyc+1000.)*2246822519u+uint(k)*7919u);
    c.y=fract(c.y+uSh.x);
    vec4 t=texture(uH,c.xy*0.98+0.01);
    if(smoothstep(uR3.x,uR3.x+0.2,max(t.g,t.b))>c.z){ uv=c.xy*0.98+0.01; break; }
  }
  if(uv.x<0.){ hide(); return; }
  float ridge; vec3 n;
  vec3 base=landAt(uv,ridge,n);
  float gate=0.6+0.4*smoothstep(uR3.x,uR3.x+0.2,max(ridge,gPk));
  vec4 w=rnd4(id*37u+uint(cyc+1000.)*374761393u);
  vec3 dir=normalize(n*0.6+vec3(0.,1.2,0.)+(w.xyz-0.5)*2.*uR.y);
  float spd=uR.x*(0.35+0.9*w.w)*(1.+gPk*1.5)*(burst?uR2.z:1.);
  vec3 v=dir*spd+vec3(uR3.z,0.,uR3.w);
  vec3 p=base+v*age+vec3(0.,-0.5*uR.z*age*age,0.);
  float fk=pow(max(0.,1.-age/(life*(burst?1.6:1.))),1.5)*smoothstep(0.,0.04,age);
  if(p.y<base.y-0.02) fk*=0.3;
  fk*=lifeK(id+60000000u,base.xz,uLf4.x);
  float b=uR3.y*gate*fk;
  if(uMo.w>0.5){                                      // where it was a frame ago: back along its flight
    float st=burst?uPv2.z:uPv2.x;
    vec3 p2=p-(v+vec3(0.,-uR.z*age,0.))*st;
    vec4 c0=uVP*vec4(formP(p)+gOff,1.), c1=uVP*vec4(formP(p2)+gOffP,1.);
    if(c0.w>0.02&&c1.w>0.02) gMv=(c0.xy/c0.w-c1.xy/c1.w)*0.5*uVp*uMo2.x;
  }
  place(p,b,1.0+0.8*r.z,sparkle(id+7777777u,0.,uSpK.w)*fk);
}`;

/* spikes: columns of points rising off the land, wide at the foot, thinning and fading to the top */
const VS_SPIKES = `#version 300 es
precision highp float;
uniform int uS;        // spikes
uniform float uSeed;
uniform vec4 uSA;      // height, width, lean to edges, edge height boost
uniform vec4 uSB;      // lean to the back, variety, density toward the foot, top fade
uniform vec4 uSC;      // taper, brightness, breath, jag
uniform vec4 uSD;      // clock, surge (multiplier), edge width, height mult (for crossfades)
uniform vec4 uSE;      // x place (0 scattered, 1 on crests), y crest level, z lit like the land (0-1), w colour amount
uniform vec4 uSF2;     // x halo on a flash, y 1 = hidden until they flash, z foot fade
uniform vec4 uCF;      // COLUMN FLOW: share flowing, stream length, direction (0 both, 1 up, -1 down), flow clock
out float vB;
${HASH}
${NOISE}
${SHADE}
void main(){
  int s=gl_VertexID%uS;
  vec4 a=rnd4(uint(s)*7u+uint(uSeed)*7919u+3u);
  vec4 b=rnd4(uint(s)*13u+uint(uSeed)*104729u+11u);
  vec4 r=rnd4(uint(gl_VertexID)*5u+977u);
  float ux; vec2 uv=colBaseUV(s,uSeed,ux);
  float ridge; vec3 n;
  vec3 base=landAt(uv,ridge,n);
  float ex=abs(ux);
  float onCrest=1.;
  if(uSE.x>0.5){ onCrest=smoothstep(uSE.y,uSE.y+0.25,max(ridge,gPk*1.2)); if(onCrest<0.01){ hide(); return; } }
  float H=uSA.x*mix(1.,pow(a.z,2.5)*2.2,uSB.y)*(1.+uSA.w*ex*ex);
  H*=1.-uSC.z*smoothstep(0.,1.,0.5+0.6*snoise(vec3(uSD.x*(0.3+a.w*0.5),b.x*41.,2.7)));
  H*=uSD.y*uSD.w*mix(1.,0.35+0.65*onCrest,uSE.x);   // on crests: they grow where the ridge is high, shrink as it falls away
  float W=uSA.y*(0.4+b.y*1.2)*(1.+uSD.z*pow(ex,4.));
  float t0=pow(r.x,uSB.z), t=t0, tPrev=t0;
  float flowFade=1.;
  vec4 rf=rnd4(uint(gl_VertexID)*61u+19u);
  if(uCF.x>0.&&rf.x<uCF.x&&H>0.001){                   // column flow: dots run up and down the column
    float L=max(uCF.y,0.05);
    float age=fract(uCF.w/L+rf.y), age2=fract(uPv2.y/L+rf.y);
    float dirS=uCF.z==0.?(rf.z<0.5?1.:-1.):uCF.z;
    t=t0+(age-0.5)*L*dirS/H;                            // a stretch centred on its home, so the column stays evenly filled
    tPrev=abs(age2-age)<0.5?clamp(t0+(age2-0.5)*L*dirS/H,0.,1.):-1.;
    flowFade=sin(3.14159*age)*step(0.,t)*step(t,1.);
    t=clamp(t,0.,1.);
  }
  float rad=W*pow(1.-t,uSC.x)*sqrt(r.y);
  float ang=r.z*6.2832;
  float jag=uSC.w*W*(sin(t*23.+b.z*40.)+0.6*sin(t*71.+b.w*30.));
  vec3 p=base+vec3(cos(ang)*rad+jag,t*H,sin(ang)*rad);
  if(uMo.w>0.5&&tPrev>=0.&&tPrev!=t){                  // where it was a frame ago, further down (or up) its column
    float rad2=W*pow(1.-tPrev,uSC.x)*sqrt(r.y), jag2=uSC.w*W*(sin(tPrev*23.+b.z*40.)+0.6*sin(tPrev*71.+b.w*30.));
    vec3 p2=base+vec3(cos(ang)*rad2+jag2,tPrev*H,sin(ang)*rad2);
    vec4 c0=uVP*vec4(formP(p)+gOff,1.), c1=uVP*vec4(formP(p2)+gOffP,1.);
    if(c0.w>0.02&&c1.w>0.02) gMv=(c0.xy/c0.w-c1.xy/c1.w)*0.5*uVp*uMo2.x;
  }
  float bri=uSC.y*pow(1.-t,uSB.w)*(0.55+0.9*r.w)*lifeK(uint(gl_VertexID)+70000000u,base.xz,uLf3.w)*flowFade*mix(1.,onCrest,uSE.x);
  if(uSE.z>0.){                                        // lit like the land: the foot takes the land's light, the sides catch the key light
    vec3 side=vec3(cos(ang),0.,sin(ang));
    float sideLit=uL.w+uK.x*max(dot(side,uL.xyz),0.)*1.2;
    float footLit=uL.w+uK.x*max(dot(n,uL.xyz),0.);      // the ground's own light at the foot: no ridge glow, no steep-face boost
    float lit=mix(footLit,sideLit,smoothstep(0.,0.15,t));
    bri*=mix(1.,lit,uSE.z);
  }
  float fl=0.;                                          // is this column flashing?
  for(int i=0;i<16;i++){ vec4 L=uCLi[i]; if(L.y>0.001&&int(L.x+0.5)==s&&abs(L.z-uSeed)<0.5) fl+=L.y; }
  if(uSF2.y>0.5){ if(fl<=0.002){ hide(); return; } bri*=fl; }   // only seen while it flashes
  else bri*=1.+fl;
  if(uSF2.z>0.001) bri*=mix(0.1,1.,smoothstep(0.,uSF2.z,t));   // the foot rises out of the land instead of pooling on it
  gCol=mix(vec3(1.),uCLp.rgb,clamp(uSE.w+min(fl,1.),0.,1.));
  place(p,bri,(0.8+0.5*r.w)*(1.+uSF2.x*min(fl,4.)*0.15),sparkle(uint(gl_VertexID)+3333333u,0.3,uSpK.z)*pow(1.-t,uSB.w*0.5));
}`;

/* a dot: a hard square, a soft disc, or (out of focus) a disc or lens-blade shape with a brighter rim */
const FS_POINT = `#version 300 es
precision highp float;
in float vB; in float vS; in vec3 vC;
flat in vec4 vG; flat in vec2 vDir;
uniform float uSoft;
uniform vec4 uDf; uniform vec4 uDf2;
uniform vec3 uTint;
out vec4 o;
float disc(vec2 q, float R, float edge){ return 1.-smoothstep(R*(1.-edge),R,length(q)); }
void main(){
  if(vG.w<0.5){                                          // a plain dot: a hard square or a soft round
    float a=1.;
    if(abs(vS)>2.5&&(uSoft>0.5||vS<0.)){
      float r=length(gl_PointCoord-0.5)*2.;
      if(r>1.) discard;
      a=max(0.,1.-r*r)*2.;
    }
    o=vec4(vB*a*uTint*vC,1.);
    return;
  }
  vec2 q=(gl_PointCoord-0.5)*vS;
  q=vec2(dot(q,vDir),dot(q,vec2(-vDir.y,vDir.x)));
  float R=vG.x, streak=vG.y, split=vG.z;
  if(vG.w>1.5&&streak<0.05&&split<0.05){                 // the lens aperture: the blades' shape, its rim a little brighter
    vec2 u=q/R; float r=length(u), aa=1.5/R, rb=1.;
    float nb=uDf.w;
    if(nb>2.5){ float sec=6.2831853/nb, an=atan(u.y,u.x)+uDf2.y, am=an-sec*floor(an/sec); rb=cos(3.14159265/nb)/cos(am-sec*0.5); }
    float a0=1.-smoothstep(rb*0.97-aa,rb*0.97+aa,r);
    if(a0<=0.002) discard;
    float rim=0.72+uDf2.x*smoothstep(0.55,0.97,r/rb);
    o=vec4(vB*a0*rim*uTint*vC,1.);
    return;
  }
  float edge=0.6;
  vec3 cov;
  if(split>0.05){                                        // a smooth smear from red through green to blue
    cov=vec3(0.); vec3 ws=vec3(0.);
    float gap=split*2./8., hl=streak+gap*0.5;
    for(int i=0;i<9;i++){
      float t=float(i)/8.;
      vec2 qq=q+vec2(split*(2.*t-1.),0.);
      qq.x-=clamp(qq.x,-hl,hl);
      vec3 w=max(vec3(0.),1.-abs(t-vec3(0.,0.5,1.))*2.);
      cov+=disc(qq,R,edge)*w; ws+=w;
    }
    cov/=ws;
  } else {
    if(streak>0.05) q.x-=clamp(q.x,-streak,streak);     // stretched into a capsule along its motion
    cov=vec3(disc(q,R,edge));
  }
  if(max(cov.r,max(cov.g,cov.b))<=0.002) discard;
  o=vec4(vB*cov*uTint*vC,1.);
}`;

const FS_AIR = `#version 300 es
precision highp float;
uniform mat4 uInvVP;
uniform vec3 uCam;
uniform vec2 uExt, uRes;
uniform sampler2D uH;
uniform vec4 uL;
uniform vec4 uAir;   // haze, low-lying, how deep the low-lying layer is, forwardness
uniform vec4 uAir2;  // key light in the air, column light in the air, how high a column's light sits, frame
uniform vec4 uSh; uniform vec4 uCB; uniform vec4 uCLi[8]; uniform vec4 uCLp;
uniform vec4 uFm;
out vec4 o;
vec3 formInv(vec3 w){                                    // from the bent space back to the flat land (see formP)
  int f=int(uFm.x+0.5);
  float ka=3.14159265*max(uFm.z,0.01);
  if(f==1){ return vec3(atan(w.x,w.z)/ka*uExt.x,w.y,uExt.y-(length(w.xz)-uFm.y)/max(uFm.w,0.01)); }
  if(f==2){ vec2 d=vec2(w.x,w.y-uFm.y); return vec3(atan(d.x,-d.y)/ka*uExt.x,uFm.y-length(d),w.z); }
  return vec3(w.x,w.z,uExt.y-(w.y+uExt.y*uFm.w)/max(uFm.w,0.01));
}
${HASH}
${COLBASE}
float hg(float c){ float g=uAir.w, b=1.+g*g-2.*g*c; return (1.-g*g)/max(b*sqrt(b),1e-4); }
void main(){
  vec2 ndc=gl_FragCoord.xy/uRes*2.-1.;
  vec4 far=uInvVP*vec4(ndc,1.,1.);
  vec3 ro=uCam, rd=normalize(far.xyz/far.w-ro);
  vec3 bmin=vec3(-uExt.x*1.3,-1.5,-uExt.y), bmax=vec3(uExt.x*1.3,6.,uExt.y);
  if(uFm.x>0.5){ float R=uFm.y+2.*uExt.y*max(uFm.w,0.5)+2.; bmin=vec3(-R,-R,-max(R,uExt.y)); bmax=vec3(R,R,max(R,uExt.y)); }
  vec3 iv=1./(rd+vec3(1e-6)), ta=(bmin-ro)*iv, tb=(bmax-ro)*iv, tn=min(ta,tb), tx=max(ta,tb);
  float t0=max(max(max(tn.x,tn.y),tn.z),0.), t1=min(min(tx.x,tx.y),tx.z);
  if(t1<=t0){ o=vec4(0.); return; }
  const int N=24;
  float st=(t1-t0)/float(N);
  float jit=fract(sin(dot(gl_FragCoord.xy+uAir2.w*7.13,vec2(12.9898,78.233)))*43758.55);
  vec4 PL[8]; int np=0;                                  // the flashing columns, as lights in the air
  if(uAir2.y>0.){
    for(int i=0;i<8;i++){
      vec4 L=uCLi[i]; if(L.y<=0.002) continue;
      float ux; vec2 uv=colBaseUV(int(L.x+0.5),L.z,ux);
      vec4 t=texture(uH,uv);
      float gate=uCB.z>0.5?smoothstep(uCB.w,uCB.w+0.25,max(t.g,t.b*1.2)):1.;
      vec2 xz=(uv*2.-1.)*uExt;
      PL[np]=vec4(xz.x,t.r+uAir2.z,xz.y,L.y*gate); np++;
    }
  }
  float keyP=hg(dot(uL.xyz,rd));
  float r2=uCLp.w*uCLp.w*4.;
  vec3 sum=vec3(0.); float tr=1.;
  for(int k=0;k<N;k++){
    vec3 x=ro+rd*(t0+(float(k)+jit)*st);
    if(uFm.x>0.5) x=formInv(x);
    vec2 uv=(x.xz/uExt)*0.5+0.5;
    float above=x.y-texture(uH,clamp(uv,0.,1.)).r;
    if(above<-0.05) continue;                           // inside the land
    float edge=smoothstep(1.,0.75,abs(uv.x*2.-1.))*smoothstep(1.,0.85,abs(uv.y*2.-1.));   // no hard edge where the land ends
    float dens=uAir.x*0.022*(1.+uAir.y*exp(-max(above,0.)/max(uAir.z,0.02)))*edge;
    if(dens<1e-5) continue;
    vec3 li=vec3(uAir2.x*0.15*keyP);
    for(int j=0;j<8;j++){
      if(j>=np) break;
      vec3 d=PL[j].xyz-x; float dd=dot(d,d);
      li+=uCLp.rgb*PL[j].w*uAir2.y*r2/(r2+6.*dd)*hg(dot(normalize(d+vec3(1e-6)),rd));
    }
    sum+=li*dens*st*tr; tr*=exp(-dens*st*0.5);
  }
  o=vec4(min(sum,vec3(24.)),1.);
}`;

const FS_DOWN = `#version 300 es
precision highp float;
uniform sampler2D uT; uniform vec2 uTexel; uniform vec2 uThr; out vec4 o;
void main(){
  vec2 uv=gl_FragCoord.xy*uTexel;
  vec2 d=uTexel*0.25;
  vec3 c=texture(uT,uv+vec2(-d.x,-d.y)).rgb+texture(uT,uv+vec2(d.x,-d.y)).rgb+texture(uT,uv+vec2(-d.x,d.y)).rgb+texture(uT,uv+vec2(d.x,d.y)).rgb;
  c*=0.25;
  if(uThr.y<0.5){ float l=max(c.r,max(c.g,c.b)); c*=max(l-uThr.x,0.)/max(l,1e-4); }
  o=vec4(c,1.);
}`;

const FS_BLUR = `#version 300 es
precision highp float;
uniform sampler2D uT; uniform vec2 uDir; uniform vec2 uRes; out vec4 o;
void main(){
  vec2 uv=gl_FragCoord.xy/uRes;
  vec3 c=texture(uT,uv).rgb*0.2270270270;
  c+=(texture(uT,uv+uDir*1.3846153846).rgb+texture(uT,uv-uDir*1.3846153846).rgb)*0.3162162162;
  c+=(texture(uT,uv+uDir*3.2307692308).rgb+texture(uT,uv-uDir*3.2307692308).rgb)*0.0702702703;
  o=vec4(c,1.);
}`;

const FS_FINAL = `#version 300 es
precision highp float;
uniform sampler2D uScene, uBloom;
uniform vec2 uRes;
uniform vec4 uT;   // exposure, black crush, contrast, bloom
uniform vec4 uG;   // specks, vignette, a number per moment, see-through (1)
uniform vec4 uLn;  // lens distortion, refraction, its size, its colour split
uniform vec4 uAb;  // gate weave px, its clock, filmic (1), mono (1)
uniform vec4 uLk;  // leak, angle
uniform vec4 uSt;  // stripes, width px, moire, bend
uniform vec4 uSt2; // patches, drift, clock, px
uniform vec3 uLeakC, uBg;
out vec4 o;
${HASH}
vec3 grab(vec2 uv){ return texture(uScene,uv).rgb+texture(uBloom,uv).rgb*uT.w; }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.,1.); }
void main(){
  vec2 uv=gl_FragCoord.xy/uRes, asp=vec2(uRes.x/uRes.y,1.);
  if(uAb.x>0.){ float t=uAb.y; uv+=vec2(sin(t*1.7)+sin(t*4.1)*0.5,sin(t*2.3+1.)+sin(t*5.3)*0.4)*uAb.x/uRes; }
  vec2 c=(uv-0.5)*asp;
  if(uLn.x!=0.){ float r2=dot(c,c); c*=1.+uLn.x*0.35*r2; }
  vec2 off=vec2(0.);
  if(uLn.y!=0.){
    float d=length(c)/max(uLn.z,0.02);
    if(d<1.){ float k=1.-d*d; c*=1.-uLn.y*0.45*k; off+=c*uLn.w*0.03*k*abs(uLn.y); }
  }
  uv=c/asp+0.5;
  vec3 col;
  if(dot(off,off)>1e-9){ col=vec3(grab(uv+off/asp).r,grab(uv).g,grab(uv-off/asp).b); }
  else col=grab(uv);
  if(uLk.x>0.){ float a=uLk.y*0.01745; float g=clamp(dot(uv-0.5,vec2(cos(a),sin(a)))+0.5,0.,1.); col+=uLeakC*uLk.x*pow(g,3.)*0.8; }
  col*=uT.x;
  col=uAb.z>0.5?aces(col*0.8):1.-exp(-col);
  col=max(col-uT.y,0.)/(1.-uT.y);
  col=pow(col,vec3(uT.z));
  col=mix(col,vec3(dot(col,vec3(0.299,0.587,0.114))),uAb.w);
  if(uG.x>0.){ vec2 cell=floor(gl_FragCoord.xy/max(uSt2.w,1.)); vec4 r=rnd4(uint(cell.x)*1973u+uint(cell.y)*9277u+uint(uG.z)*26699u); if(r.z>1.-uG.x*0.012) col+=r.w*0.55; }
  if(uSt.x>0.){
    float gx=gl_FragCoord.x/uSt2.w, gy=gl_FragCoord.y/uSt2.w;
    float x=gx+uSt.w*12.*sin(gy*0.013+uSt2.z*0.4)+uSt2.y*uSt2.z*20.;
    float s=0.5+0.5*cos(6.2832*x/uSt.y);
    float s2=0.5+0.5*cos(6.2832*x/(uSt.y*1.07));
    s=mix(s,s*s2*1.6,uSt.z);
    float pm=1.;
    if(uSt2.x>0.){ vec4 q=rnd4(uint(max(gy/37.+uSt2.z*0.7+1000.,0.))*911u+uint(gx/240.)*31u); pm=mix(1.,step(0.45,q.x),uSt2.x); }
    col*=mix(1.,0.45+0.75*s,uSt.x*pm);
  }
  float v=length((uv-0.5)*vec2(1.,1.15));
  col*=mix(1.,smoothstep(0.85,0.2,v),uG.y);
  col=clamp(col,0.,1.);
  float a=max(col.r,max(col.g,col.b));
  o=uG.w>0.5?vec4(col,a):vec4(min(col+uBg*(1.-a),1.),1.);
}`;

/* ------------------------------------------------------------ maths --- */
const V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};
function persp(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), o = new Float32Array(16);
  o[0] = f / aspect; o[5] = f; o[10] = (far + near) / (near - far); o[11] = -1; o[14] = 2 * far * near / (near - far);
  return o;
}
function lookAt(eye, at, up) {
  const z = V.norm(V.sub(eye, at)), x = V.norm(V.cross(up, z)), y = V.cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V.dot(x, eye), -V.dot(y, eye), -V.dot(z, eye), 1]);
}
function inv4(m) {
  const o = new Float32Array(16), [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06; if (!d) return o; d = 1 / d;
  o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d; o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
  o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d; o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
  o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d; o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
  o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d; o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
  return o;
}
function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
const D2R = Math.PI / 180;
const smooth01 = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const EASE = {
  snap: (u) => (u > 0 ? 1 : 0), linear: (u) => u, in: (u) => u * u * u,
  smooth: (u) => u * u * (3 - 2 * u), out: (u) => 1 - Math.pow(1 - u, 3),
  sine: (u) => 0.5 - 0.5 * Math.cos(Math.PI * u), burst: (u) => 1 - (1 - u) * (1 - u), outback: (u) => { const c = 1.4; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); },
};
const ease = (k, u) => (EASE[k] || EASE.out)(Math.max(0, Math.min(1, u)));
/* a chance 0..1 from up to three numbers, the same every time */
const hash = (a, b = 0, c = 0) => {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 16), 1911520717);
  return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
};

/* ------------------------------------------------------------ panel --- */
const pct = (v) => Math.round(v * 100) + '%';
const sub = (text) => ({ type: 'sub', text });
const sl = (k, label, min, max, step, value, format, tip, extra) => Object.assign({ k, label, min, max, step, value, format, tip }, extra);
const ch = (k, label, value, options, tip) => ({ k, type: 'chips', label, value, options, tip });
const f2 = (v) => v.toFixed(2), deg = (v) => Math.round(v) + '°', secs = (v) => v.toFixed(2) + ' s';
const offOr = (f) => (v) => (Math.abs(v) < 0.0005 ? 'off' : f(v)), times = (v) => v.toFixed(2) + '×';
const CLOCKS = [['steady', 'Steady'], ['land', 'Jumps with kicks']];
const CLOCKTIP = 'Steady: moves evenly all the time. Jumps with kicks: holds still between kicks (or creeps at Rest between kicks) and leaps forward with the land on each jump. Motion speed (Time & motion → Clock) scales both.';
const EASES = [['linear', 'Even'], ['smooth', 'Smooth'], ['sine', 'Gentle'], ['out', 'Ease out'], ['in', 'Ease in'], ['outback', 'Overshoot']];
const EVERY = [[0.5, '½ beat'], [1, 'Beat'], [2, '2 beats'], [4, 'Bar'], [8, '2 bars'], [16, '4 bars']];
/* camera shots to cut between: how far each stands from the view (r: a chance of its own) */
const SHOTS = [
  ['home', 'Home', () => ({})],
  ['low', 'Low & close', (P) => ({ pitch: 2 - P.cpitch, dist: 0.55, fov: 8, ay: -0.15 })],
  ['over', 'Overhead', (P) => ({ pitch: 72 - P.cpitch, dist: 1.15, az: -P.ctz })],
  ['far', 'Far side', () => ({ yaw: 180 })],
  ['side', 'Side', (P, r) => ({ yaw: r < 0.5 ? -75 : 75, pitch: 14 - P.cpitch })],
  ['wide', 'Wide', (P) => ({ dist: 1.7, fov: 14, pitch: 22 - P.cpitch })],
  ['tight', 'Tight', () => ({ dist: 0.38, fov: -18, ay: 0.25 })],
  ['dutch', 'Dutch tilt', (P, r) => ({ roll: r < 0.5 ? -20 : 20, pitch: 6 - P.cpitch, dist: 0.8 })],
];
const CUTS_GROUP = { name: 'Cuts', rows: [
  ch('ccut', 'Camera cuts', 'off', [['off', 'Off'], ['kick', 'On kicks'], ['tempo', 'On the tempo']], 'The camera jumps to a new shot, like an editor cutting between angles. On kicks: every few kicks (Time & motion → Kicks). On the tempo: every few beats.'),
  sl('ccutevery', 'Every', 1, 16, 1, 2, (v) => '× ' + Math.round(v), 'How many kicks (or beats, on the tempo) between cuts.', { lfo: false }),
  sl('ccutchance', 'Chance', 0, 1, 0.01, 1, pct, 'The chance a due cut happens, so the rhythm can skip.'),
  { type: 'sub', text: 'Shots to cut between' },
  ...SHOTS.map(([id, label]) => ch('cs' + id, label, 'on', [['on', 'On'], ['off', 'Off']])),
  ch('ccutorder', 'Order', 'random', [['random', 'At random'], ['order', 'In order']]),
  sl('ccuthome', 'Back home', 0, 1, 0.01, 0.25, offOr(pct), 'The chance a cut goes back to your own view (the View group) whatever shots are on.'),
  sl('ccutvar', 'Variety', 0, 1, 0.01, 0.4, offOr(pct), 'Each shot is nudged a little: turn, tilt, distance and roll.'),
  ch('ccutmove', 'Move', 'cut', [['cut', 'Hard cut'], ['whip', 'Quick whip']], 'Hard cut: the next frame is the new shot. Quick whip: a fast eased swing to it.'),
  sl('ccutwhip', 'Whip time', 0.05, 1.5, 0.01, 0.3, secs),
  sl('ccutdrift', 'Drift', 0, 1, 0.01, 0.3, offOr(pct), 'While a shot holds, the camera slowly pushes in and turns, so shots feel alive.'),
] };
const SOUND_TAB = { id: 'sound', name: 'Sound', groups: [
  { name: 'Source', rows: [
    ch('son', 'Spectrogram', 'on', [['on', 'On'], ['off', 'Off']], 'On: the land is built from sound. Off: a plain land of hills.'),
    ch('ssrc', 'Listen to', 'own', [['own', 'The studio’s sound'], ['gen', 'Built-in sound']], 'The studio’s sound: the file or the live input in Signals › Sound. While there is none, the built-in sound plays. Built-in sound: a silent, made-up track that plays in time with the tempo (kick, bass, clap, hats, notes, chord, sweeps).'),
    ch('skick', 'Kicks follow', 'tempo', [['tempo', 'The tempo'], ['sound', 'The bass']], 'The tempo: kicks land on the beat set in Time & motion. The bass: a kick comes with every Bass hit the studio hears (Signals › Hits sets how keenly).'),
    sl('skvel', 'Hit strength', 0, 2, 0.01, 1, (v) => (v < 0.005 ? 'All full' : pct(v)), 'Kicks from the bass: how much a hit’s size sets how strong the kick is. All full: every kick the same. 200%: small differences show more.', { lfo: false }),
  ] },
  { name: 'Hearing', rows: [
    ch('sauto', 'Auto level', 'on', [['on', 'On'], ['off', 'Off']], 'Audio files: follows how loud the track is, so quiet and loud tracks both fill the land. Off: the land is as tall as the track is loud.'),
    sl('spick', 'Pick out notes', 0, 1, 0.01, 0.4, pct, 'Music is a wash of sound with notes standing out of it. This takes the wash away, so notes and hits rise as separate ridges instead of one broad swell.'),
    sl('sgain', 'Sensitivity', 0.2, 4, 0.01, 1, times, 'How strongly the sound registers. Raise it for quiet tracks.'),
    sl('sgate', 'Floor', 0, 0.7, 0.005, 0.1, f2, 'Anything quieter than this is left flat, so only what stands out makes land.'),
    sl('stilt', 'Treble lift', 0, 1, 0.01, 0.45, pct, 'High pitches are usually quieter than low ones. This lifts them so the whole width of the land is used.'),
    sl('ssmooth', 'Smoothing', 0, 0.95, 0.01, 0.4, pct, 'Low: every flicker shows. High: sounds swell and linger.'),
  ] },
  { name: 'Built-in sound', rows: [
    sl('gdrum', 'Drums', 0, 1.5, 0.01, 1, pct, 'Kick on every beat (far left), clap on 2 and 4 (middle), hats (far right). They drop out for four bars in every sixteen.'),
    sl('gbass', 'Bass', 0, 1.5, 0.01, 1, pct, 'One low note a beat with two overtones.'),
    sl('gmel', 'Notes', 0, 1.5, 0.01, 1, pct, 'A pattern of short notes in the middle, repeating every two bars.'),
    sl('gpad', 'Chord', 0, 1.5, 0.01, 1, pct, 'Three slow, drifting voices that leave long ridges.'),
    sl('gsweep', 'Sweeps', 0, 1.5, 0.01, 1, pct, 'A line that climbs across the land through the last two bars of every eight, then a splash.'),
  ] },
  { name: 'Shape', rows: [
    ch('form', 'Form', 'land', [['land', 'Land'], ['ring', 'Ring'], ['tunnel', 'Tunnel'], ['curtain', 'Curtain']], 'Land: pitch runs across, time runs into the distance. Ring: pitch wraps round a circle and time spreads outward like a record. Tunnel: pitch wraps round you and time runs down the tube. Curtain: a standing wall, new sound at the bottom, history rising. Each form wants its own camera: the looks of the same names set one.'),
    sl('fmr', 'Radius', 0.1, 6, 0.01, 1.2, f2, 'Ring: the size of the hole in the middle. Tunnel: how wide the tube is.'),
    sl('fmarc', 'How far round', 0.2, 1, 0.01, 1, pct, 'Ring and tunnel: 100% closes the circle. Less leaves a fan or an open arch.'),
    sl('fmscale', 'Time stretch', 0.1, 1.5, 0.01, 0.45, f2, 'Ring: how far the history spreads outward. Curtain: how tall the wall stands.'),
    ch('slay', 'Pitch runs', 'lowhigh', [['lowhigh', 'Low to high'], ['lowmid', 'Lows in the middle'], ['highmid', 'Highs in the middle']], 'Low to high: bass on the left, treble on the right. The other two mirror the sound about the centre, which also closes the seam on the ring and the tunnel.'),
    sl('sheightS', 'Loudness to height', 0, 6, 0.01, 2.0, f2, 'How tall a loud sound stands.'),
    sl('ssharp', 'Contrast', 0.4, 4, 0.01, 1.5, f2, 'Low: everything swells. High: only the loudest sounds rise, as thin ridges.'),
    sl('skeep', 'Land underneath', 0, 1, 0.01, 0.12, pct, 'How much of the Confluence Terrain land (Land tab) shows through under the sound.'),
    sl('swarp', 'Warp with age', 0, 2, 0.01, 0.5, f2, 'New sound is drawn true; as it ages it swirls and folds, the way the Terrain land does.'),
  ] },
  { name: 'Time', rows: [
    ch('sdir', 'Sound travels', 'away', [['away', 'Away from you'], ['toward', 'Toward you']], 'Away: sound is born in front of you and recedes. Toward: it is born at the horizon and arrives.'),
    sl('shist', 'History', 2, 60, 0.1, 10, (v) => v.toFixed(1) + ' s', 'How many seconds of sound the land holds, from the now line to its far edge. Shorter moves faster.'),
    sl('snow', 'Now line', 0, 0.5, 0.005, 0.33, pct, 'Where sound is born, measured in from the edge of the land. The ground before the line is flat and waiting.'),
    sl('sfut', 'Before the line', 0, 1, 0.01, 0.22, pct, 'How bright the flat, waiting ground before the now line is.'),
    sl('svoice', 'Voice stays near now', 0, 1, 0.01, 0.4, pct, 'Spray, streaks, columns on crests and peak glow all come off loud sound. This keeps them to sound that has just been made, so they read as its voice; at 0% old sound keeps throwing them too.'),
    sl('svspray', 'Loud sprays more', 0, 4, 0.01, 1.5, times, 'The louder the sound right now, the more spray flies (Time & motion → Spray sets the base amount).'),
  ] },
  { name: 'Memory', rows: [
    sl('ers', 'Erosion starts', 0, 1, 0.01, 0.28, pct, 'How old sound is (as a share of the History) before the land starts letting its dots go.'),
    sl('erspan', 'Erodes over', 0.02, 1, 0.01, 0.5, pct, 'How long the erosion takes. Short: the land crumbles along a line. Long: it thins out gradually.'),
    sl('erflat', 'Land sinks', 0, 1, 0.01, 0.75, pct, 'As it erodes, the land also settles back toward flat.'),
    sub('Freed dust'),
    sl('erlife', 'Free dust lasts', 0, 20, 0.05, 5, offOr(secs), 'How long a freed speck drifts before it has faded out. Off: dots simply stay on the land.'),
    sl('errest', 'Comes to rest', 0.05, 10, 0.05, 1.6, secs, 'A freed speck keeps moving with the land at first, then is left behind. Short: it stops almost at once and the land slides out from under it.'),
    sl('erlift', 'Lift', -1.5, 1.5, 0.01, 0.14, f2, 'Above 0 the dust rises like ash; below 0 it falls.'),
    sl('erwind', 'Wind', -1.5, 1.5, 0.01, 0.1, f2, 'Blows the dust sideways.'),
    sl('erturb', 'Turbulence', 0, 2, 0.01, 0.5, f2, 'How far the dust is stirred off its path.'),
    sl('erturbs', 'Swirl size', 0.1, 3, 0.01, 0.8, f2, 'Low: broad slow swirls. High: fine curls.'),
    sl('erbright', 'Dust brightness', 0, 4, 0.01, 2, times),
    sl('ercol', 'Colour by age', 0, 1, 0.01, 0.85, pct, 'A speck is the Fresh colour when it is let go, shifts to Mid-life, then to Old before it fades.'),
    { type: 'color', colors: [{ k: 'ec0', label: 'Fresh', value: '#f4efe6' }, { k: 'ec1', label: 'Mid-life', value: '#6f9dff' }, { k: 'ec2', label: 'Old', value: '#8a4bff' }] },
  ] },
] };
const TABS = [
  SOUND_TAB,
  { id: 'land', name: 'Land', groups: [
    { name: 'Shape', rows: [
      sl('seed', 'Seed', 1, 999, 1, 1, (v) => Math.round(v) + '', 'Which land this is, and every land that grows after it. Changing it while the piece plays grows the new one in.', { lfo: false }),
      sl('lscale', 'Scale', 0.05, 2, 0.005, 0.8, f2, 'How large the hills are. Smaller numbers give broad swells, larger give busy chop.'),
      sl('lheight', 'Height', 0, 4, 0.01, 0.6, f2, 'How tall the land stands.'),
      sl('lsharp', 'Ridges', 1, 5, 0.01, 2.4, f2, 'How sharp the crests are. High values give thin, foamy ridge lines.'),
      sl('lwarp', 'Warp', 0, 2.5, 0.01, 0.8, f2, 'How much the land swirls and folds on itself.'),
      sl('lwscale', 'Warp size', 0.05, 1.5, 0.01, 0.45, f2, 'The size of the swirls the warp makes.'),
      sl('lchop', 'Grit', 0, 2, 0.01, 0.6, f2, 'Fine roughness in the surface.'),
    ] },
    { name: 'Detail', rows: [
      sl('loct', 'Layers', 1, 8, 1, 7, (v) => Math.round(v) + '', 'How many layers of detail are stacked.'),
      sl('lgain', 'Roughness', 0.2, 0.8, 0.01, 0.52, f2, 'How strong each finer layer is.'),
      sl('llac', 'Step', 1.6, 3, 0.01, 2.1, f2, 'How much finer each layer is than the last.'),
    ] },
    { name: 'Peaks', rows: [
      ch('pkstyle', 'Grow', 'crests', [['crests', 'From the crests'], ['cones', 'Scattered cones']], 'From the crests: the land\'s own ridges are pulled up into fins and spires, so the spikes are the same land, only taller. Scattered cones: separate peaks dotted over it.'),
      sl('pkh', 'Height', 0, 8, 0.01, 2.6, (v) => (v < 0.005 ? 'off' : f2(v)), 'The ground itself shoots up into sharp spikes. The land\'s dots and lines stretch up with them, so they streak like the reference.'),
      sl('pkn', 'How many', 0, 1, 0.01, 0.4, pct, 'How many places grow a spike (from the crests: how much of each ridge rises).'),
      sl('pkthr', 'Crest level', 0.3, 0.95, 0.005, 0.6, f2, 'From the crests: how high on a ridge the rise starts. Higher keeps it to the sharpest tops.'),
      sl('pkjag', 'Jagged', 0, 1.5, 0.01, 0.8, f2, 'Breaks the outlines up, so tops splinter into spires instead of smooth fins or cones.'),
      sl('pkjags', 'Jag size', 0.1, 3, 0.01, 1, f2, 'Small: many thin splinters. Large: broad broken chunks.'),
      sl('pkd', 'Spacing', 0.2, 4, 0.01, 1.1, f2, 'How close together the spikes stand. From the crests: how often a ridge rises and falls along its length.'),
      sl('pkw', 'Width', 0.05, 1.5, 0.01, 0.38, f2, 'How wide each spike is at its foot.'),
      sl('pks', 'Sharpness', 0.5, 8, 0.01, 2.6, f2, 'Low: rounded hills. High: needles.'),
      sl('pkv', 'Variety', 0, 1, 0.01, 0.75, pct, 'Mix of small and tall spikes.'),
      sub('Where'),
      sl('pke', 'Lean to edges', 0, 1, 0.01, 0.35, pct, 'Spikes gather toward the left and right sides.'),
      sl('pkb', 'Lean to back', 0, 1, 0.01, 0.2, pct, 'Spikes gather toward the horizon.'),
      sl('pkc', 'On crests', 0, 1, 0.01, 0.25, pct, 'Spikes only grow where the land is already high.'),
      sl('pkglow', 'Glow', 0, 4, 0.01, 1.2, f2, 'The spikes glow, brightest at their tips.'),
      sl('pksteep', 'Keep sides bright', 0, 1, 0.01, 0.5, pct, 'The land\'s dots spread thin up a steep spike. This brightens them so the spike still reads; at 0 the sides go to faint streaks.'),
      sub('Breath'),
      sl('pkr', 'Rise and fall', 0, 1, 0.01, 0.35, offOr(pct), 'Each spike slowly swells and sinks on its own uneven breath, resting a moment at the top and bottom. At 0 the peaks only change with the land itself or on kicks.'),
      sl('pkrrate', 'Breath pace', 0, 3, 0.01, 1, (v) => (v < 0.005 ? 'still' : times(v)), 'How fast the spikes and columns breathe.'),
      ch('pkrclock', 'Breath clock', 'steady', CLOCKS, 'Steadily: an even breath that never jumps (Motion speed scales it, Pause stops it). With the land\'s jumps: it holds still between kicks and races through each jump.'),
      sub('Flow'),
      sl('pkf', 'Flow', 0, 1, 0.01, 0.6, offOr(pct), 'The peaks\' own dots stream along their slopes, following the steepest line, so the peaks stay put while their surface moves like falling water or rising sparks. This is the share of a peak\'s dots that flow.'),
      ch('pkfdir', 'Direction', 'both', [['both', 'Both ways'], ['up', 'Climbing'], ['down', 'Pouring down']], 'Both ways: some climb while others slide down, so streams cross on every peak.'),
      sl('pkfspeed', 'Speed', 0, 3, 0.01, 0.45, (v) => (v < 0.005 ? 'still' : f2(v)), 'How fast they travel along the slope.'),
      sl('pkflen', 'Stream length', 0.05, 3, 0.01, 0.8, f2, 'How far each dot runs before it fades and starts again. Long: long continuous streams. Short: a fine shimmer of movement.'),
      sl('pkfmin', 'Only above', 0, 0.8, 0.01, 0.04, f2, 'How far up a peak the flow starts. Higher keeps it to the tall upper slopes.'),
      sl('pkfkick', 'Surge on kicks', 0, 5, 0.01, 1.5, offOr(f2), 'The streams rush on a kick and slow back (with Time & motion → Kicks → Strength).'),
      ch('pkfclock', 'Flow clock', 'steady', CLOCKS, 'Steadily: an even flow (Motion speed scales it, Pause stops it). With the land\'s jumps: it holds still between kicks and rushes through each jump.'),
    ] },
    { name: 'Form', rows: [
      sl('lvalley', 'Valley walls', 0, 6, 0.01, 2.2, f2, 'The left and right sides rise into walls, like a canyon.'),
      sl('lwidth', 'Width', 1, 8, 0.01, 3.4, f2, 'How wide the land is. The valley walls and edge columns sit at its sides. It widens on landscape screens.'),
      sl('ldepth', 'Depth', 3, 20, 0.1, 7, f2, 'How far back the land reaches. Deeper reaches further toward the horizon but spreads the dots thinner (raise Points → Count to match).', { lfo: false }),
      sl('lback', 'Rise at back', -1, 2, 0.01, 0.25, f2, 'The far side lifts up (or sinks) toward the horizon.'),
    ] },
  ] },
  { id: 'spikes', name: 'Spikes', groups: [
    { name: 'Land streaks', rows: [
      sl('stk', 'Streaks', 0, 1, 0.01, 0.6, offOr(pct), 'How much of the land\'s crests smear upward into the sky, as dots of the land itself.'),
      sl('stkbright', 'Brightness', 0, 4, 0.01, 1, f2),
      sl('stkspread', 'Spread', 0, 0.3, 0.001, 0.035, (v) => v.toFixed(3), 'Low: crisp vertical streaks. High: the rising dots fan out into haze.'),
      sl('stkpts', 'Points', 65536, 1048576, 65536, 524288, (v) => Math.round(v / 1024) + 'k', 'Dots set aside for the streaks.', { lfo: false }),
      sl('stkh', 'Height', 0, 12, 0.01, 2.6, f2),
      sl('stkthr', 'From crests above', 0, 1, 0.01, 0.42, f2, 'Only the land this high on a ridge streaks. Lower: more of the land rises.'),
      sl('stkedge', 'Lean to edges', 0, 1, 0.01, 0.65, pct, 'Streaks grow strongest at the sides, into curtains.'),
      sl('stkback', 'Lean to back', 0, 1, 0.01, 0.2, pct),
      sl('stkthin', 'Thin out', 1, 6, 0.01, 2.2, f2, 'How quickly the dots thin going up.'),
      sl('stkfade', 'Top fade', 0, 4, 0.01, 0.9, f2),
      sl('kstk', 'Surge on kicks', 0, 3, 0.01, 0.6, offOr(f2), 'Streaks shoot up on a kick.'),
      sub('Flow'),
      sl('sff', 'Flow', 0, 1, 0.01, 0.6, offOr(pct), 'The streaks\' dots run up and down them, so each streak rises like smoke or pours like a waterfall while it stands in place. This is the share of a streak\'s dots that flow.'),
      ch('sffdir', 'Direction', 'up', [['both', 'Both ways'], ['up', 'Rising'], ['down', 'Falling']]),
      sl('sffspeed', 'Speed', 0, 6, 0.01, 0.6, (v) => (v < 0.005 ? 'still' : f2(v))),
      sl('sfflen', 'Stream length', 0.05, 8, 0.01, 1.2, f2, 'How far each dot runs before it fades and starts again. Long: long continuous strands. Short: a fine shimmer.'),
      sl('sffkick', 'Surge on kicks', 0, 5, 0.01, 1.5, offOr(f2), 'The streams rush on a kick and slow back (with Time & motion → Kicks → Strength).'),
      ch('sffclock', 'Flow clock', 'steady', CLOCKS, CLOCKTIP),
    ] },
    { name: 'Columns', rows: [
      ch('splace', 'Place', 'scattered', [['scattered', 'Scattered'], ['crests', 'On crests']], 'On crests: columns only rise where the land is high, growing as a ridge rises and fading as it falls away. Columns that land off a crest stay hidden, so raise How many.'),
      sl('screst', 'Crest level', 0, 1, 0.01, 0.5, f2, 'On crests: how high on a ridge a column needs to stand.'),
      sl('scount', 'How many', 0, 600, 1, 0, offOr((v) => Math.round(v) + ''), 'Separate columns of points standing on the land. Off by default now that the land streaks and spikes on its own.'),
      sl('sheight', 'Height', 0, 14, 0.01, 6, f2, 'How tall they reach.'),
      sl('swidth', 'Width', 0.005, 0.5, 0.001, 0.045, (v) => v.toFixed(3), 'How wide they are at the foot.'),
      sl('svar', 'Variety', 0, 1, 0.01, 0.8, pct, 'Mix of short and tall columns.'),
      sl('spts', 'Points', 65536, 1048576, 65536, 524288, (v) => Math.round(v / 1024) + 'k', 'Points shared by all the columns.', { lfo: false }),
    ] },
    { name: 'Where', rows: [
      sl('sedge', 'Lean to edges', 0, 1, 0.01, 0.7, pct, 'Columns gather toward the left and right sides.'),
      sl('sedgeh', 'Taller at edges', 0, 4, 0.01, 1.6, f2, 'Columns near the sides grow taller.'),
      sl('sedgew', 'Wider at edges', 0, 10, 0.01, 6, f2, 'Columns near the sides grow wider, until they merge into curtains.'),
      sl('sback', 'Lean to back', 0, 1, 0.01, 0.35, pct, 'Columns gather toward the horizon.'),
    ] },
    { name: 'Look', rows: [
      sl('sfall', 'Thin out', 1, 5, 0.01, 1.6, f2, 'How quickly points thin out going up. Higher keeps them packed at the foot.'),
      sl('sfade', 'Top fade', 0, 4, 0.01, 0.8, f2, 'How quickly they fade going up.'),
      sl('staper', 'Taper', 0, 3, 0.01, 1.2, f2, 'How much they narrow going up.'),
      sl('sjag', 'Jagged', 0, 1.5, 0.01, 0.25, f2, 'Kinks and wobble along each column.'),
      sl('sbright', 'Brightness', 0, 10, 0.01, 3.5, f2),
      ch('slit', 'Lighting', 'on', [['on', 'Lit like the land'], ['off', 'Glow on their own']], 'Lit like the land: a column\'s foot takes the light of the ground it stands on, and its sides catch the key light (Light tab), so it sits in the scene. Glow on their own: an even glow, whatever the light.'),
      { type: 'color', colors: [{ k: 'scolor', label: 'Column colour', value: '#ffffff' }] },
      sl('scolamt', 'Colour', 0, 1, 0.01, 0, offOr(pct), 'How much the columns take on their colour. Flashing columns always show it, and so does the light they throw. Mono (Finish) strips it back.'),
      sub('Flashes'),
      sl('sflash', 'Flash rate', 0, 4, 0.01, 0, offOr((v) => v.toFixed(2) + ' /s'), 'How often each column rolls for a flash, as the network did.'),
      sl('sflashprob', 'Chance', 0, 1, 0.01, 0.15, pct),
      sl('sflashkick', 'Flash on kicks', 0, 8, 1, 0, (v) => (v < 0.5 ? 'off' : Math.round(v) + (v < 1.5 ? ' column' : ' columns')), 'How many columns flash on each kick (with Kicks → Strength).'),
      sl('sflashgain', 'Gain', 0, 10, 0.05, 3, f2), sl('sflashlen', 'Flash length', 0.05, 10, 0.01, 1.2, secs, 'How long a flash lasts, from its peak to gone. Up to 16 columns can be flashing at once.'),
      ch('sbetween', 'Between flashes', 'hidden', [['hidden', 'Hidden'], ['shown', 'Shown']], 'Hidden: with flashes on, a column only appears while it flashes. Shown: columns stand all the time and brighten as they flash.'),
      sl('sflashhalo', 'Halo', 0, 6, 0.05, 1.5, f2, 'A flashing column swells as it flashes.'),
      sl('slight', 'Light on the land', 0, 4, 0.01, 1, offOr(f2), 'A flashing column lights the land round its foot, in its colour.'),
      sl('slightr', 'Light reach', 0.1, 4, 0.01, 1, f2, 'How far that light spreads.'),
      sl('sfoot', 'Foot fade', 0, 0.6, 0.01, 0.15, offOr(pct), 'The foot of each column fades up out of the land instead of pooling bright on it, so it sits in the ground, in light or in shadow.'),
      sl('sbreath', 'Rise and fall', 0, 1, 0.01, 0.35, offOr(pct), 'Each column slowly grows and shrinks on its own. Pace and clock are shared with the peaks (Land → Peaks).'),
      sub('Flow'),
      sl('scf', 'Flow', 0, 1, 0.01, 0, offOr(pct), 'Dots run up and down each column, so it streams like a fountain or a falling jet while it stands in place. This is the share of each column\'s dots that flow.'),
      ch('scfdir', 'Direction', 'both', [['both', 'Both ways'], ['up', 'Rising'], ['down', 'Falling']]),
      sl('scfspeed', 'Speed', 0, 6, 0.01, 1, (v) => (v < 0.005 ? 'still' : f2(v))),
      sl('scflen', 'Stream length', 0.05, 8, 0.01, 1.5, f2, 'How far each dot runs before it fades and starts again.'),
      sl('scfkick', 'Surge on kicks', 0, 5, 0.01, 1.5, offOr(f2)),
      ch('scfclock', 'Flow clock', 'steady', CLOCKS, CLOCKTIP),
    ] },
  ] },
  { id: 'points', name: 'Points', groups: [
    { name: 'Dots', rows: [
      sl('psize', 'Size', 0.3, 4, 0.01, 1.0, f2, 'Dot size in pixels (they grow a little close up).'),
      sl('pbright', 'Brightness', 0, 6, 0.01, 2.6, f2),
      sl('pjit', 'Scatter', 0, 1, 0.01, 1, pct, 'Full: dots fall anywhere, like sand. None: a clean grid.'),
      sl('pgrit', 'Grit', 0, 1, 0.01, 0.7, pct, 'Dots vary in brightness, so the land looks grainy.'),
      ch('psoft', 'Dot shape', 'square', [['square', 'Hard'], ['soft', 'Soft']], 'Soft rounds larger dots off.'),
    ] },
    { name: 'Mesh lines', rows: [
      sl('mline', 'Lines', 0, 1, 0.01, 0.16, (v) => (v < 0.005 ? 'off' : pct(v)), 'Faint lines joining the land along rows and columns, like a wireframe.'),
      sl('mres', 'Line spacing', 48, 320, 8, 192, (v) => v + '', 'How many lines run each way.', { lfo: false }),
    ] },
  ] },
  { id: 'tm', name: 'Time & motion', groups: [
    { name: 'Clock', rows: [
      { type: 'note', text: 'Two speeds. Morph speed: how fast the land changes shape. Motion speed: everything else that moves on its own (each has a Clock choice beside it: Steady, or Jumps with kicks).' },
      sl('tspeed', 'Morph speed', 0, 0.5, 0.001, 0.05, (v) => v.toFixed(3), 'How fast the land changes shape.'),
      sl('mspeed', 'Motion speed', 0, 2, 0.01, 1, (v) => (v < 0.005 ? 'still' : times(v)), 'Speeds up or slows everything that moves on its own, whichever clock it follows. 0 freezes it all while the land still morphs.'),
    ] },
    { name: 'Kicks', rows: [
      { type: 'note', text: 'A kick is a beat. Set when they come, what they do to time, whether they grow new land, and how the picture reacts. A reaction (a note, a hit) can fire one too.' },
      { type: 'sub', text: 'When' },
      ch('kmode', 'Kicks', 'on', [['off', 'Off'], ['on', 'On the beat']], 'Kicks come on the tempo (set it in Tempo & LFOs, or tap it). '),
      ch('kevery', 'Every', 4, EVERY),
      { type: 'sub', text: 'What a kick does to time' },
      ch('ktime', 'Time', 'jump', [['jump', 'Jump'], ['surge', 'Surge'], ['steady', 'No change']], 'Jump: time stands nearly still, then leaps forward on each kick. Surge: time rushes on the kick and slows back down. Steady: time runs evenly; kicks only flash and lift.'),
      sl('ktravel', 'Land jump', 0.5, 60, 0.1, 8, (v) => v.toFixed(1) + ' s', 'How far each kick moves the land\'s time on (its shape), in seconds of normal morphing.'),
      sl('kmleap', 'Motion jump', 0, 8, 0.05, 1, (v) => (v < 0.01 ? 'none' : v.toFixed(2) + ' s'), 'How far everything on the Jumps with kicks clock (sparkle, spray, life cycle, shimmer, sand, flows, breath, fly) leaps on each kick, in seconds of its own motion. Kept apart from Jump size, which moves the land: 8 seconds of sparkle in a third of a second is a strobe.'),
      sl('kmove', 'Move time', 0.03, 2, 0.01, 0.35, secs, 'How long the jump takes. The same jump in less time is harder.'),
      ch('kease', 'Ease', 'out', [['snap', 'Snap'], ['out', 'Ease out'], ['smooth', 'Smooth'], ['in', 'Ease in'], ['linear', 'Even']]),
      sl('krest', 'Rest between kicks', 0, 1, 0.01, 0.12, (v) => (v < 0.005 ? 'still' : pct(v)), 'With Time → Jump: between kicks, the land and everything on the Jumps clock holds dead still, or creeps on slowly.'),
      { type: 'sub', text: 'New land' },
      ch('kseed', 'New seed', 4, [[0, 'Never'], [1, 'Every kick'], [2, 'Every 2nd'], [4, 'Every 4th'], [8, 'Every 8th']], 'Grow a whole new landscape on a kick.'),
      ch('kseedhow', 'How', 'morph', [['cut', 'Cut'], ['morph', 'Morph']], 'Cut: the new land appears at once. Morph: the old land melts into the new.'),
      sl('kmorph', 'Morph time', 0.05, 6, 0.01, 1.2, secs, 'How long the melt into the new land takes.'),
      ch('kspikeseed', 'Spikes move', 'on', [['on', 'With the land'], ['off', 'Stay put']], 'Whether the columns move to new places when the land changes.'),
      { type: 'sub', text: 'How the picture reacts' },
      sl('khits', 'Strength', 0, 2, 0.01, 1, (v) => (v < 0.005 ? 'off' : times(v)), 'One amount for every reaction below and elsewhere. 0: kicks only move time and grow new land.'),
      sl('kspike', 'Column surge', 0, 3, 0.01, 0.6, f2, 'Columns shoot up on a kick and settle back.'),
      sl('kpeak', 'Peak surge', 0, 3, 0.01, 0.8, f2, 'The land\'s spikes shoot up on a kick and settle back.'),
      sl('klift', 'Land lift', 0, 1, 0.01, 0.12, offOr(pct), 'The land swells on a kick.'),
      sl('kflash', 'Flash', 0, 2, 0.01, 0.25, f2, 'The picture brightens on a kick.'),
      sl('kshake', 'Shake', 0, 1, 0.01, 0.12, offOr(pct), 'The camera jolts on a kick.'),
      sl('kattack', 'Rise', 0.01, 1, 0.01, 0.12, secs, 'How long the surges that move the land (spikes, peaks, streaks, lift) take to rise to their peak. Short: a punch. Long: a swell.'),
      sl('kdecay', 'Settle', 0.05, 3, 0.01, 0.6, secs, 'How long the hits take to settle.'),
    ] },
    { name: 'Blown sand', rows: [
      sl('mdrift', 'Sand', 0, 1, 0.01, 0.25, offOr(pct), 'The share of the land\'s dots that blow across the surface like sand in a wind, all the same way. Each fades in, blows a while, fades out and is reborn somewhere else.'),
      sl('mddir', 'Direction', -180, 180, 1, 0, (v) => Math.round(v) + '°', 'Which way the wind blows, seen from where the camera starts: 0° away from you toward the horizon, 90° to the right, 180° toward you.'),
      sl('mdspeed', 'Speed', 0, 3, 0.01, 0.5, (v) => (v < 0.005 ? 'still' : f2(v)), 'How fast the grains blow, in land units a second.'),
      sl('mdvar', 'Speed variety', 0, 4, 0.01, 0.8, offOr(f2), 'Each grain has its own speed. 1: from about a third to three times the speed. 4: from barely moving to fifty times faster. 0: they all move together.'),
      sl('mdheight', 'Height', -1, 1, 0.01, 0, offOr(f2), 'Height changes speed: above 0 grains race over the crests and crawl in the valleys, below 0 the other way round.'),
      sub('Gusts'),
      sl('mdgust', 'Gusts', 0, 1, 0.01, 0, offOr(pct), 'The wind rises and falls: grains surge and slow as each gust passes. Full: they all but stop between gusts and double their speed in one.'),
      sl('mdgustrate', 'How often', 0.02, 2, 0.01, 0.25, (v) => v.toFixed(2) + ' /s'),
      sl('mdgustroll', 'Roll speed', 0.2, 30, 0.1, 4, f2, 'How fast a gust rolls across the land with the wind, so you see it sweep through rather than hit everywhere at once.'),
      sl('mdgustkick', 'Gust on kicks', 0, 6, 0.01, 0, offOr(f2), 'Each kick sends a gust through (with Kicks → Strength).'),
      sl('mdgustlen', 'Kick gust length', 0.05, 4, 0.01, 0.8, secs),
      sl('mdwander', 'Wander', 0, 1, 0.01, 0.2, offOr(pct), 'Grains sway gently across the wind as they go. 0: dead straight.'),
      sl('mdlife', 'Life', 0.3, 20, 0.05, 4, (v) => v.toFixed(1) + ' s', 'How long each grain blows before it fades and is reborn somewhere else.'),
      ch('mdclock', 'Clock', 'land', CLOCKS, CLOCKTIP),
    ] },
    { name: 'Crest spray', rows: [
      sl('spray', 'Spray', 0, 3, 0.01, 0.8, offOr(f2), 'Dots thrown off the ridge tops and peaks like foam, falling back.'),
      sl('sppts', 'Points', 16384, 524288, 16384, 131072, (v) => Math.round(v / 1024) + 'k', '', { lfo: false }),
      sl('spcrest', 'Only the highest', 0, 1, 0.01, 0.5, pct, 'Higher: spray comes only off the sharpest crests and the peaks.'),
      sl('spspeed', 'Launch', 0, 8, 0.01, 2.4, f2, 'How fast it leaves the crest, so how high it flies.'),
      sl('spspread', 'Spread', 0, 1.5, 0.01, 0.45, f2),
      sl('spgrav', 'Gravity', 0, 8, 0.01, 2.6, f2),
      sl('splife', 'Life', 0.1, 4, 0.01, 1.6, secs),
      sl('spwind', 'Wind', -2, 2, 0.01, 0.15, f2, 'Blows the spray sideways.'),
      ch('spclock', 'Clock', 'land', CLOCKS, CLOCKTIP),
      sl('spburst', 'Burst on kicks', 0, 1, 0.01, 0.4, pct, 'Share of the spray that waits for a kick and launches all at once.'),
      sl('spkickpow', 'Burst power', 0, 4, 0.01, 1.5, f2),
    ] },
    { name: 'Kick scatter', rows: [
      sl('mscat', 'Scatter', 0, 1, 0.01, 0, offOr(pct), 'Share of the land\'s dots blasted off the surface on each kick, springing back into place.'),
      sl('mscatdist', 'Distance', 0, 3, 0.01, 0.35, f2),
      sl('mscatout', 'Out time', 0.03, 2, 0.01, 0.18, secs, 'How long they take to reach their furthest point.'),
      sl('mscatspring', 'Spring', 0, 1, 0.01, 0.4, pct, 'Bouncy: they overshoot and wobble back. None: one smooth out and back.'),
      sl('mscatup', 'Upward', 0, 1, 0.01, 0.6, pct, 'Up off the surface, or flung any which way.'),
    ] },
    { name: 'Shimmer & waves', rows: [
      sl('mshim', 'Shimmer', 0, 1, 0.01, 0.08, offOr(pct), 'Every dot jitters a little each frame, like a noisy scan.'),
      sl('mshimkick', 'Shimmer on kicks', 0, 3, 0.01, 0.6, offOr(f2), 'The jitter flares on a kick.'),
      ch('mshimclock', 'Shimmer clock', 'land', CLOCKS, CLOCKTIP),
      sub('Ripple on kicks'),
      ch('wripon', 'Ripple', 'kick', [['off', 'Off'], ['kick', 'On kicks'], ['tempo', 'On the tempo'], ['free', 'Free']], 'Each kick sends a ring across the land. Mix what it does below: lift the dots, light them, swell them, shake them.'),
      sl('wrip', 'Lift', 0, 1.5, 0.01, 0.25, offOr(f2), 'How far the ring lifts the land as it passes. 0: the dots stay put and the ring only lights, swells or shakes them.'),
      ch('wripwhere', 'From', 'random', [['random', 'Anywhere'], ['centre', 'The middle']]),
      ch('wripevery', 'Every', 4, EVERY),
      sl('wriprate', 'Rate', 0, 4, 0.01, 1, (v) => (v < 0.005 ? 'never' : times(v)), 'How often rings go out. On the tempo: 1 is one every Every, 2 twice as often. Free: 1 is one every 4 seconds, steadily (Motion speed scales it; it never leaps with the land\'s jumps).'),
      sl('wripdur', 'Duration', 0.2, 8, 0.01, 2.5, secs, 'How long one ring lives, from its start to fading out.'),
      sl('wripspeed', 'Spread', 0.2, 12, 0.01, 4, f2, 'How fast it spreads: over its whole life it reaches Spread × Duration across the land.'),
      ch('wripease', 'Movement', 'burst', [['linear', 'Even'], ['burst', 'Burst'], ['sine', 'Soft']], 'Even: the ring travels at a steady pace, like a water ripple. Burst: it leaves fast and slows as it spreads, like a shockwave. Soft: it eases away and eases to a stop. Its strength fades the same way whichever you pick.'),
      sl('wripwidth', 'Width', 0.05, 2, 0.01, 0.35, f2, 'Width of the ring as it starts. It broadens as it travels.'),
      sl('wripwake', 'Wake', 0, 1, 0.01, 0.5, offOr(pct), 'Behind the ring the land springs back and rings down in smaller waves, like water. 0: one clean ring and nothing behind it. Glow, swell and jitter follow the wake too.'),
      sl('wripglow', 'Glow', 0, 4, 0.01, 1.2, offOr(f2), 'How brightly the ring lights the dots it passes.'),
      sl('wripsize', 'Swell', 0, 3, 0.01, 0, offOr(f2), 'Dots grow as the ring passes.'),
      sl('wripjit', 'Jitter', 0, 3, 0.01, 0, offOr(f2), 'Dots shake as the ring passes.'),
      sub('Scan'),
      ch('wscanon', 'Scan', 'off', [['off', 'Off'], ['kick', 'On kicks'], ['tempo', 'On the tempo'], ['free', 'Free']], 'A band sweeps along the land like a scanner. Mix what it does below: lift, light, swell, shake.'),
      ch('wscanevery', 'Every', 4, EVERY),
      sl('wscanspeed', 'Speed', 0, 4, 0.01, 1, (v) => (v < 0.005 ? 'still' : times(v)), 'How often the band sweeps. On the tempo: 1 is one sweep per Every, 0.5 one every two, 2 two. Free: 1 is a sweep every 4 seconds, steadily (Motion speed scales it; it never leaps with the land\'s jumps).'),
      sl('wscandur', 'Sweep time', 0.1, 8, 0.01, 1.5, secs, 'On kicks: how long one sweep takes.'),
      ch('wscanease', 'Movement', 'sine', [['linear', 'Even'], ['sine', 'Gentle'], ['smooth', 'Smooth']], 'Even: a steady sweep, like a scanner. Gentle and Smooth: it eases away from the start and into the end (Smooth more strongly). It fades in and out at the same points whichever you pick.'),
      ch('wscandir', 'Direction', 'away', [['away', 'Away from you'], ['toward', 'Toward you']]),
      sl('wscanwidth', 'Width', 0.05, 3, 0.01, 0.4, f2),
      sl('wscanwake', 'Wake', 0, 1, 0.01, 0.3, offOr(pct), 'Behind the band the land springs back and settles in a few smaller ripples. 0: a clean band with nothing behind it.'),
      sl('wscan', 'Lift', 0, 2, 0.01, 0.6, offOr(f2), 'How far the band lifts the land. 0: the dots stay put and the band only lights, swells or shakes them.'),
      sl('wscanglow', 'Glow', 0, 4, 0.01, 1.5, offOr(f2)),
      sl('wscansize', 'Swell', 0, 3, 0.01, 0, offOr(f2), 'Dots grow inside the band.'),
      sl('wscanjit', 'Jitter', 0, 3, 0.01, 0, offOr(f2), 'Dots shake inside the band.'),
    ] },
    { name: 'Life cycle', rows: [
      sl('lf', 'Life cycle', 0, 1, 0.01, 0, offOr(pct), 'Dots fade in, hold, fade out and are reborn in the same place, so the land breathes and flickers like a living scan. This sets how deep the fading goes: full, and a dot vanishes completely between lives.'),
      sl('lflen', 'Life', 0.1, 20, 0.05, 3, (v) => v.toFixed(2) + ' s', 'How long one life lasts, on its Clock (below): Jumps with kicks holds lives still between kicks and races them through a jump.'),
      sl('lfhold', 'Hold', 0, 0.95, 0.01, 0.4, pct, 'How much of a life is spent at full brightness. Low: dots pulse in and straight back out.'),
      sl('lfvar', 'Variety', 0, 1, 0.01, 0.6, pct, 'Some dots live short lives, others long, so the flicker never settles into a pattern.'),
      ch('lfclock', 'Clock', 'land', CLOCKS, CLOCKTIP),
      sub('Wave of births on kicks'),
      sl('lfwave', 'Wave', 0, 1, 0.01, 0.6, offOr(pct), 'Share of the dots a kick\'s wave catches: as the wave passes, they are all born together, so a front of fresh light sweeps across the land and fades behind it.'),
      sl('lfwspeed', 'Wave speed', 0.3, 40, 0.1, 8, f2, 'How fast the wave crosses the land (on the life cycle\'s Clock).'),
      ch('lfwhere', 'From', 'random', [['random', 'Anywhere'], ['centre', 'The middle'], ['near', 'Near you'], ['far', 'The horizon']]),
      sub('Which dots'),
      sl('lfland', 'The land', 0, 1, 0.01, 1, offOr(pct)), sl('lfpeak', 'Peaks & streaks', 0, 1, 0.01, 1, offOr(pct)),
      sl('lfline', 'Mesh lines', 0, 1, 0.01, 1, offOr(pct)), sl('lfcol', 'Columns', 0, 1, 0.01, 1, offOr(pct)),
      sl('lfspray', 'Spray', 0, 1, 0.01, 0, offOr(pct)),
    ] },
    { name: 'Sparkle', rows: [
      sl('spk', 'Sparkle', 0, 2, 0.01, 0.6, offOr(times), 'Dots in shade flash now and then with their own light, like frost or glitter.'),
      sl('spkdens', 'Density', 0, 1, 0.01, 0.12, pct), sl('spkrate', 'Rate', 0.1, 4, 0.01, 1, (v) => v.toFixed(2) + ' /s'),
      sl('spklen', 'Flash length', 0, 1, 0.01, 0.25, pct), sl('spkshade', 'Shade only', 0, 1, 0.01, 0.7, pct),
      sl('spkglow', 'Sparkle glow', 0.3, 8, 0.05, 3, times), sl('spksize', 'Sparkle size', 0, 2, 0.01, 0.5, offOr(times), 'A sparkling dot also grows for the length of its flash.'),
      sl('spkkick', 'More on kicks', 0, 3, 0.01, 1, offOr(f2), 'A burst of sparkle on each kick.'),
      ch('spkclock', 'Clock', 'land', CLOCKS, CLOCKTIP),
      sub('Where'),
      sl('spkland', 'On the land', 0, 2, 0.01, 1, times), sl('spkpeak', 'On peaks', 0, 2, 0.01, 1.4, times),
      sl('spkcol', 'On columns', 0, 2, 0.01, 1, times), sl('spkstk', 'On streaks', 0, 2, 0.01, 1, times), sl('spkspray', 'On spray', 0, 2, 0.01, 1.2, times),
    ] },
  ] },
  { id: 'light', name: 'Light', groups: [
    { name: 'Haze', rows: [
      sl('airhaze', 'Haze', 0, 3, 0.01, 0, offOr(times), 'A thin haze in the air over the land, as in Confluence: lit by the key light, brightest when you look toward it, and by flashing columns, which glow in it.'),
      sl('airground', 'Low-lying', 0, 6, 0.01, 1.5, f2, 'Extra haze close to the ground, so it pools in the valleys and wraps the land.'),
      sl('airhug', 'Low-lying depth', 0.05, 3, 0.01, 0.6, f2, 'How far the low-lying haze reaches up from the ground.'),
      sl('airkey', 'Key light in the air', 0, 3, 0.01, 0.8, offOr(times), 'How much the key light (Light, above) shows in the haze.'),
      sl('airg', 'Forwardness', 0, 0.9, 0.01, 0.5, f2, 'How much more the haze glows when you look toward a light. 0: evenly in every direction.'),
      sl('aircol', 'Column light in the air', 0, 6, 0.01, 1.5, offOr(times), 'Flashing columns (Spikes → Columns → Flashes) light the haze round them in their colour.'),
    ] },
    { name: 'Light', rows: [
      sl('laz', 'Direction', 0, 360, 1, 200, deg, 'Where the light comes from, around the land.'),
      sl('lel', 'Height', 2, 89, 1, 34, deg, 'How high the light stands.'),
      sl('lamb', 'Ambient', 0, 1, 0.01, 0.18, f2, 'Light everywhere, regardless of slope.'),
      sl('ldiff', 'Slopes', 0, 2, 0.01, 0.75, f2, 'How much the slopes facing the light brighten.'),
      sl('lridge', 'Ridge glow', 0, 4, 0.01, 1.5, f2, 'The crests glow white, like foam.'),
      sl('lrpow', 'Glow tightness', 1, 12, 0.1, 4, (v) => v.toFixed(1), 'Higher keeps the glow to the very tops of the crests.'),
    ] },
    { name: 'Depth', rows: [
      sl('fn0', 'Near dark', 0, 2, 0.01, 0.3, f2, 'Closer than this, the land is black. In camera distances.'),
      sl('fn1', 'Near full', 0, 3, 0.01, 0.95, f2, 'From here the land is at full brightness.'),
      sl('ff0', 'Far start', 0.5, 5, 0.01, 2.1, f2, 'From here it starts fading into the dark.'),
      sl('ff1', 'Far gone', 0.5, 8, 0.01, 3.2, f2, 'Beyond this, nothing.'),
    ] },
  ] },
  { id: 'camera', name: 'Camera', groups: [
    { name: 'Fly', rows: [
      ch('cfly', 'Fly forward', 'off', [['off', 'Off'], ['on', 'On']], 'The land goes on forever: the camera flies steadily over it, and everything on it (dots, peaks, columns, spray, streaks) comes toward you and passes beneath. The land fades out before its far edge, so it reads as running to the horizon.'),
      sl('cflyspeed', 'Speed', 0, 6, 0.01, 0.8, (v) => (v < 0.005 ? 'still' : f2(v)), 'How fast you fly, in land units a second.'),
      ch('cflyclock', 'Clock', 'steady', CLOCKS, 'Steadily: an even glide (Motion speed scales it, Pause stops it). With the land\'s jumps: you hover between kicks and rush forward on each jump.'),
      sl('cflykick', 'Surge on kicks', 0, 5, 0.01, 0.6, offOr(f2), 'You rush forward on a kick and ease back to speed.'),
      sl('cfroll', 'Roll', -120, 120, 0.5, 0, (v) => (Math.abs(v) < 0.25 ? 'off' : Math.round(v) + '°/s'), 'The camera turns steadily round the way it looks, in degrees a second; below 0 the other way. Turning off Fly forward eases it back level.'),
    ] },
    CUTS_GROUP,
    { name: 'View', rows: [
      sl('cpitch', 'Tilt', -5, 80, 0.1, 12, deg, 'How far the camera looks down onto the land.'),
      sl('cyaw', 'Turn', -180, 180, 0.1, 0, deg),
      sl('cdist', 'Distance', 1, 16, 0.01, 6.2, f2),
      sl('ctz', 'Look ahead', -6, 4, 0.01, -1.4, f2, 'Where along the land the camera aims.'),
      sl('ctx', 'Look sideways', -6, 6, 0.01, 0, f2, 'Moves what the camera looks at to the side. Camera mode pans it.'),
      sl('cty', 'Aim height', -2, 3, 0.01, 0.35, f2),
      sl('cfov', 'Lens', 20, 100, 0.5, 58, deg, 'Field of view. Wide makes the near columns tower.'),
      sl('csway', 'Sway', 0, 1, 0.01, 0.15, pct, 'The camera drifts slowly from side to side.'),
      ch('cswayclock', 'Clock', 'land', CLOCKS, 'What drives the sway. ' + CLOCKTIP),
    ] },
  ] },
  { id: 'post', name: 'Lens', groups: [
    { name: 'Depth of field', rows: [
      sl('dof', 'Depth of field', 0, 2, 0.01, 0, offOr(times), 'Dots nearer or further than the focus distance blur into soft discs. Costly with millions of dots: keep Largest disc modest.'),
      ch('dfauto', 'Focus', 'on', [['off', 'At a set distance'], ['on', 'On the subject']]),
      sl('dffocus', 'Focus distance', 0.5, 16, 0.01, 6, f2), sl('dfband', 'Sharp band', 0, 3, 0.01, 0.4, f2, 'How deep the zone that stays sharp is, in land units either side of the focus.'),
      sl('dfmax', 'Largest disc', 4, 60, 1, 22, (v) => v + ' px', 'The widest a blurred dot can open. Lower is faster with millions of dots.', { lfo: false }),
      sub('Aperture'),
      ch('dfbokeh', 'Out of focus', 'off', [['off', 'Soft discs'], ['on', 'Lens aperture']], 'Lens aperture: blurred highlights take the shape of the lens blades, with a brighter rim.'),
      sl('dfblades', 'Blades', 0, 9, 1, 6, (v) => (v < 3 ? 'round' : Math.round(v) + '')), sl('dfrim', 'Rim', 0, 1.5, 0.01, 0.5, pct), sl('dfrot', 'Rotation', 0, 60, 1, 0, deg),
    ] },
    { name: 'Moving dots', rows: [
      sl('msmear', 'Smear', 0, 2, 0.01, 0, offOr(times), 'Each dot is stretched into a streak along the way it is moving, longer the faster it goes.'),
      sl('msplit', 'Motion split', 0, 3, 0.01, 0, offOr(times), 'Fast dots fan out into colour along their motion: red at the back, blue at the front. Slow dots stay white. Mono (Finish) strips it back.'),
      sl('msplitfrom', 'Split from', 0, 60, 0.5, 22, (v) => v.toFixed(0) + ' px', 'How fast a dot must move (pixels a frame, at 60 fps) before it starts to split. Lower: more of the land splits.'),
    ] },
    { name: 'Film & lens', rows: [
      sl('flens', 'Lens distortion', -2, 2, 0.01, 0, offOr(f2), 'Bends the frame like a lens: barrel above 0, pincushion below.'),
      sub('Refraction'),
      sl('frefr', 'Refraction', -1, 1, 0.01, 0, offOr(f2), 'A glass lens in the middle of the frame: magnifies what lies under it (shrinks below 0) and splits its colours.'),
      sl('frefrrad', 'Lens size', 0.08, 1.5, 0.01, 0.45, f2), sl('frefrdisp', 'Colour split', 0, 4, 0.01, 1.2, times),
      sl('krefr', 'Punch on kicks', 0, 3, 0.01, 0, offOr(f2), 'The lens swells on each kick.'),
      sub('Gate & leak'),
      sl('fweave', 'Gate weave', 0, 4, 0.01, 0, offOr(f2), 'The whole frame floats a pixel or two, as film does in its gate.'),
      sl('fleak', 'Leak on kicks', 0, 3, 0.01, 0, offOr(f2), 'Light floods in from one side on a kick, and fades with it.'), sl('fleakbase', 'Constant leak', 0, 1.5, 0.01, 0, offOr(f2)),
      sl('fleakang', 'Leak angle', -180, 180, 1, 25, deg),
      { type: 'color', colors: [{ k: 'fleakCol', label: 'Leak', value: '#ff5a1f' }] },
    ] },
    { name: 'Stripes', rows: [
      sl('stripes', 'Stripes', 0, 1, 0.01, 0, offOr(pct), 'Fine vertical stripes over the picture, like a scan or an old screen.'),
      sl('stperiod', 'Stripe width', 1.5, 12, 0.1, 3.2, (v) => v.toFixed(1) + ' px'),
      sl('moire', 'Moiré', 0, 1, 0.01, 0.5, offOr(pct)), sl('stbend', 'Bend', 0, 1, 0.01, 0.35, offOr(pct)),
      sl('stpatch', 'Patches', 0, 1, 0.01, 0.6, offOr(pct)), sl('stspeed', 'Stripe drift', -3, 3, 0.01, 0.4, offOr(f2)),
    ] },
  ] },
  { id: 'finish', name: 'Finish', groups: [
    { name: 'Ground', rows: [
      ch('ground', 'Ground', 'own', [['own', 'Its colour'], ['clear', 'See-through']], 'See-through: only the light, over what lies under this layer.'),
      { type: 'color', colors: [{ k: 'bg', label: 'Ground', value: '#000000' }] },
    ] },
    { name: 'Tone', rows: [
      sl('fexp', 'Exposure', 0.1, 6, 0.01, 1.7, f2),
      sl('fblack', 'Crush', 0, 0.5, 0.005, 0.05, f2, 'Pushes the darks down to black.'),
      sl('fgamma', 'Contrast', 0.4, 2.5, 0.01, 1.2, f2),
      sl('fbloom', 'Bloom', 0, 3, 0.01, 0.4, f2, 'A soft glow round the brightest parts.'),
      ch('glowstyle', 'Bloom from', 'natural', [['threshold', 'Bright parts'], ['natural', 'Everything']], 'Everything: every light glows a little in proportion to its brightness. Bright parts: only what passes the threshold glows.'),
      sl('bthresh', 'Bloom threshold', 0, 3, 0.01, 0.4, f2),
      ch('tonecurve', 'Curve', 'shoulder', [['shoulder', 'Shoulder'], ['filmic', 'Filmic']], 'Filmic: bright light rolls off smoothly, as on film.'),
      ch('fmono', 'Colour', 'colour', [['colour', 'Allowed'], ['mono', 'Mono']], 'Mono strips every colour back to black and white.'),
    ] },
    { name: 'Quality', rows: [
      sl('fscale', 'Render scale', 0.5, 1, 0.25, 1, pct, 'Draw at a lower resolution for speed.', { lfo: false }),
      sl('pres', 'Dot count', 512, 1536, 128, 1024, (v) => ((v * v) / 1e6).toFixed(2) + 'M', 'How many dots make the land.', { lfo: false }),
      sl('lres', 'Land detail', 256, 1024, 256, 512, (v) => v + ' px', 'Resolution of the height map. Higher is crisper and costs more GPU.', { lfo: false }),
    ] },
    { name: 'Grit', rows: [
      ch('fgrainmove', 'Film clock', 'land', [['frame', 'Every frame'], ['steady', 'Steady'], ['land', 'Jumps with kicks'], ['still', 'Never']], 'What moves the specks, gate weave and stripes. Every frame: live, as on film. Steady: an even pace. Jumps with kicks: holds between kicks, changes as things move. Never: a fixed texture.'),
      sl('fspeck', 'Specks', 0, 1, 0.01, 0.25, pct, 'Stray bright pixels, like dust.'),
      sl('fvig', 'Vignette', 0, 1, 0.01, 0.35, pct),
    ] },
  ] },
];
const BASE = {
  lvalley: 0.35, lback: 0, lwarp: 0.5, pkh: 1.6, pkthr: 0.55, pkn: 0.55, pkglow: 1.6, kseed: 0, ktime: 'surge', ktravel: 1.5,
  fn0: 0.08, fn1: 0.32, fexp: 2.1, lridge: 2, msmear: 0.5, msplit: 0.6, dof: 0.55, airhaze: 0.6,
  stkthr: 0.5, spray: 1.1, spcrest: 0.45, splife: 1.4, spspeed: 2.0,
  scount: 90, splace: 'crests', screst: 0.6, sheight: 2.4, sedge: 0, sback: 0,
  mdrift: 0.1, cpitch: 22, cdist: 7, cty: 0.3, ctz: -1.5, stkedge: 0, stkback: 0, stkh: 1.4, dfauto: 'off', dffocus: 4.8,
};
TABS.forEach((t) => t.groups.forEach((g) => g.rows.forEach((r) => {
  if (r.k && r.k in BASE) r.value = BASE[r.k];
  if (r.colors) r.colors.forEach((c) => { if (c.k in BASE) c.value = BASE[c.k]; });
})));
/* a control that can do nothing with the current settings is hidden: each line, the controls and when they can do something */
const WHEN = {};
const showIf = (keys, fn) => keys.forEach((k) => (WHEN[k] = WHEN[k] || []).push(fn));
const sonW = (v) => v.son === 'on', colsW = (v) => v.scount > 0, flashW = (v) => v.scount > 0 && (v.sflash > 0 || v.sflashkick > 0);
showIf(['ssrc', 'spick', 'sgain', 'sgate', 'stilt', 'ssmooth', 'slay', 'sheightS', 'ssharp', 'skeep', 'swarp', 'sdir', 'shist', 'snow', 'sfut', 'svoice', 'svspray', 'ers', 'erspan', 'erflat', 'erlife'], sonW);
showIf(['skick', 'sauto'], (v) => sonW(v) && v.ssrc === 'own');
showIf(['skvel'], (v) => sonW(v) && v.ssrc === 'own' && v.skick === 'sound');
showIf(['gdrum', 'gbass', 'gmel', 'gpad', 'gsweep'], sonW);                       // while there is no sound in the studio, this one plays
showIf(['fmr', 'fmarc'], (v) => v.form === 'ring' || v.form === 'tunnel');
showIf(['fmscale'], (v) => v.form === 'ring' || v.form === 'curtain');
showIf(['errest', 'erlift', 'erwind', 'erturb', 'erbright', 'ercol'], (v) => sonW(v) && v.erlife > 0);
showIf(['erturbs'], (v) => sonW(v) && v.erlife > 0 && v.erturb > 0);
showIf(['ec0'], (v) => sonW(v) && v.erlife > 0 && v.ercol > 0);
showIf(['pkstyle', 'pkjag', 'pkjags', 'pkn', 'pkd', 'pks', 'pkv', 'pke', 'pkb', 'pkglow', 'pkr', 'pkf'], (v) => v.pkh > 0);
showIf(['pkthr'], (v) => v.pkh > 0 && v.pkstyle === 'crests');
showIf(['pkw', 'pkc'], (v) => v.pkh > 0 && v.pkstyle === 'cones');
showIf(['pkrrate', 'pkrclock'], (v) => (v.pkh > 0 && v.pkr > 0) || (colsW(v) && v.sbreath > 0));   // the columns breathe on the same pace and clock
showIf(['pkfdir', 'pkfspeed', 'pkflen', 'pkfmin', 'pkfkick', 'pkfclock'], (v) => v.pkh > 0 && v.pkf > 0);
showIf(['stkbright', 'stkspread', 'stkpts', 'stkh', 'stkthr', 'stkedge', 'stkback', 'stkthin', 'stkfade', 'kstk', 'sff'], (v) => v.stk > 0);
showIf(['sffdir', 'sffspeed', 'sfflen', 'sffkick', 'sffclock'], (v) => v.stk > 0 && v.sff > 0);
showIf(['splace', 'sheight', 'swidth', 'svar', 'spts', 'sedge', 'sedgeh', 'sedgew', 'sback', 'sfall', 'sfade', 'staper', 'sjag', 'sbright', 'slit', 'scolor', 'scolamt', 'sflash', 'sflashkick', 'sfoot', 'sbreath', 'scf'], colsW);
showIf(['screst'], (v) => colsW(v) && v.splace === 'crests');
showIf(['sflashprob'], (v) => colsW(v) && v.sflash > 0);
showIf(['sflashgain', 'sflashlen', 'sflashhalo', 'slight', 'sbetween'], flashW);
showIf(['slightr'], (v) => flashW(v) && (v.slight > 0 || (v.airhaze > 0 && v.aircol > 0)));   // also how far column light reaches in the haze
showIf(['scfdir', 'scfspeed', 'scflen', 'scfkick', 'scfclock'], (v) => colsW(v) && v.scf > 0);
showIf(['mres'], (v) => v.mline > 0.005);
showIf(['kevery'], (v) => v.kmode === 'on');
showIf(['ktravel', 'kmleap'], (v) => v.ktime !== 'steady');
showIf(['kmove', 'kease', 'krest'], (v) => v.ktime === 'jump');
showIf(['kmorph'], (v) => v.kseedhow === 'morph');
showIf(['kspike', 'kpeak', 'klift', 'kflash', 'kshake', 'kattack'], (v) => v.khits > 0);
showIf(['kdecay'], (v) => v.khits > 0 || v.ktime === 'surge');
showIf(['mddir', 'mdspeed', 'mdvar', 'mdwander', 'mdlife', 'mdclock', 'mdheight', 'mdgust', 'mdgustkick'], (v) => v.mdrift > 0);
showIf(['mdgustrate'], (v) => v.mdrift > 0 && v.mdgust > 0);
showIf(['mdgustroll'], (v) => v.mdrift > 0 && (v.mdgust > 0 || v.mdgustkick > 0));
showIf(['mdgustlen'], (v) => v.mdrift > 0 && v.mdgustkick > 0);
showIf(['sppts', 'spcrest', 'spspeed', 'spspread', 'spgrav', 'splife', 'spwind', 'spclock', 'spburst'], (v) => v.spray > 0);
showIf(['spkickpow'], (v) => v.spray > 0 && v.spburst > 0);
showIf(['mscatdist', 'mscatout', 'mscatspring', 'mscatup'], (v) => v.mscat > 0);
showIf(['mshimkick', 'mshimclock'], (v) => v.mshim > 0);
showIf(['wrip', 'wripwhere', 'wripdur', 'wripspeed', 'wripease', 'wripwidth', 'wripwake', 'wripglow', 'wripsize', 'wripjit'], (v) => v.wripon !== 'off');
showIf(['wripevery'], (v) => v.wripon === 'tempo');
showIf(['wriprate'], (v) => v.wripon === 'tempo' || v.wripon === 'free');
showIf(['wscanease', 'wscandir', 'wscanwidth', 'wscanwake', 'wscan', 'wscanglow', 'wscansize', 'wscanjit'], (v) => v.wscanon !== 'off');
showIf(['wscanevery'], (v) => v.wscanon === 'tempo');
showIf(['wscanspeed'], (v) => v.wscanon === 'tempo' || v.wscanon === 'free');
showIf(['wscandur'], (v) => v.wscanon === 'kick');
showIf(['lflen', 'lfhold', 'lfvar', 'lfclock', 'lfwave', 'lfland', 'lfpeak', 'lfline', 'lfcol', 'lfspray'], (v) => v.lf > 0);
showIf(['lfwspeed', 'lfwhere'], (v) => v.lf > 0 && v.lfwave > 0);
showIf(['spkdens', 'spkrate', 'spklen', 'spkshade', 'spkglow', 'spksize', 'spkkick', 'spkclock', 'spkland', 'spkpeak', 'spkcol', 'spkstk', 'spkspray'], (v) => v.spk > 0);
showIf(['airground', 'airhug', 'airkey', 'airg'], (v) => v.airhaze > 0);
showIf(['aircol'], (v) => v.airhaze > 0 && flashW(v));
showIf(['cflyspeed', 'cflyclock', 'cflykick', 'cfroll'], (v) => v.cfly === 'on');
showIf(['cswayclock'], (v) => v.csway > 0);
showIf(['ccutevery', 'ccutchance', 'ccutorder', 'ccuthome', 'ccutvar', 'ccutmove', 'ccutdrift'], (v) => v.ccut !== 'off');
showIf(['ccutwhip'], (v) => v.ccut !== 'off' && v.ccutmove === 'whip');
showIf(['msplitfrom'], (v) => v.msplit > 0);
showIf(['dfauto', 'dfband', 'dfmax', 'dfbokeh'], (v) => v.dof > 0);
showIf(['dffocus'], (v) => v.dof > 0 && v.dfauto === 'off');
showIf(['dfblades', 'dfrim', 'dfrot'], (v) => v.dof > 0 && v.dfbokeh === 'on');
showIf(['frefrrad', 'frefrdisp', 'krefr'], (v) => Math.abs(v.frefr) > 0.0005);
showIf(['fleakang', 'fleakCol'], (v) => v.fleak > 0 || v.fleakbase > 0);
showIf(['stperiod', 'moire', 'stbend', 'stpatch', 'stspeed'], (v) => v.stripes > 0);
showIf(['bthresh'], (v) => v.glowstyle === 'threshold');
showIf(['fgrainmove'], (v) => v.fgrain > 0 || v.fspeck > 0 || v.fweave > 0 || v.stripes > 0);
SHOTS.forEach(([id]) => showIf(['cs' + id], (v) => v.ccut !== 'off'));
showIf(['bg'], (v) => v.ground !== 'clear');
TABS.forEach((t) => t.groups.forEach((g) => g.rows.forEach((r) => {
  const k = r.k || (r.colors && r.colors[0].k), fns = k && WHEN[k];
  if (fns && !r.when) r.when = (v) => fns.every((f) => f(v));
})));
/* every motion, kick and lens at 0 or off: a plain, still land of dots, to build up from */
const CLEAN = {'lwarp': 0, 'lvalley': 0, 'lback': 0, 'lchop': 0, 'pkh': 0, 'pkglow': 0, 'stk': 0, 'scount': 0, 'mline': 0, 'pgrit': 0, 'lridge': 0, 'tspeed': 0, 'tdrift': 0, 'kmode': 'off', 'kseed': 0, 'khits': 0, 'krest': 0, 'kspike': 0, 'kpeak': 0, 'klift': 0, 'kflash': 0, 'kshake': 0, 'kstk': 0, 'krefr': 0, 'sbreath': 0, 'pkr': 0, 'csway': 0, 'mdrift': 0, 'pkf': 0, 'sff': 0, 'nnet': 'off', 'scf': 0, 'cfly': 'off', 'spray': 0, 'mscat': 0, 'mshim': 0, 'mshimkick': 0, 'wripon': 'off', 'wscanon': 'off', 'spk': 0, 'spkkick': 0, 'fb': 0, 'dof': 0, 'adapt': 0, 'flens': 0, 'frefr': 0, 'fhal': 0, 'fstreak': 0, 'fweave': 0, 'fleak': 0, 'fleakbase': 0, 'aberr': 0, 'fsplit': 0, 'fsplitmo': 0, 'stripes': 0, 'mblur': 'off', 'msmear': 0, 'msplit': 0, 'fbloom': 0, 'fblack': 0, 'fgamma': 1, 'fgrain': 0, 'fspeck': 0, 'fvig': 0, 'glon': 'off', 'ccut': 'off', 'dmon': 'off', 'gron': 'off'};
const PRESETS = [
  { name: 'Clean slate', desc: 'Everything at 0 or off: the sound as a plain, still-lit land of dots with no voice and no dust. Build up from here.', values: Object.assign({}, CLEAN, { swarp: 0, skeep: 0, svoice: 0, svspray: 0, erlife: 0, erflat: 0, ercol: 0, sfut: 0.2, msmear: 0, msplit: 0, airhaze: 0, dof: 0 }) },
  { name: 'Land', desc: 'Pitch across, time into the distance. Sound is born at the line in front of you, throws spray and columns while it is new, and erodes into drifting dust as it recedes.', values: {} },
  { name: 'Ring', desc: 'A record seen from above: pitch wraps round, new sound appears at the centre and spreads outward, the outer rings crumbling into dust.', values: { form: 'ring', slay: 'lowmid', dfauto: 'on', dof: 0.35, fmr: 0.7, fmscale: 0.4, snow: 0, cpitch: 52, cdist: 9.5, cty: 0, ctz: 0, cfov: 50, ff0: 2.4, ff1: 4, lvalley: 0, scount: 60, erlift: 0.3 } },
  { name: 'Tunnel', desc: 'Inside the sound: pitch wraps round you, time runs down the tube, loud notes reach inward and old sound sheds dust into the middle.', values: { form: 'tunnel', slay: 'lowmid', dfauto: 'on', fmr: 2.2, snow: 0.12, cpitch: 0, cdist: 4.5, cty: 2.2, ctz: 0.5, cfov: 78, lvalley: 0, sheightS: 1.3, pkh: 0.9, sheight: 1.4, stkh: 1.0, erlift: 0, erwind: 0, erturb: 0.8, airhaze: 0.35, fn0: 0.02, fn1: 0.12, ff0: 2, ff1: 3.4 } },
  { name: 'Curtain', desc: 'A standing wall, closest to a classic spectrogram: new sound enters along the bottom and climbs, loud notes push out toward you, and dust falls off the wall as it ages.', values: { form: 'curtain', fmscale: 0.42, dfauto: 'on', dof: 0.3, snow: 0.02, cpitch: 2, cdist: 8.2, cty: 0, ctz: 0, cfov: 50, lvalley: 0, sheightS: 1.2, pkh: 0.6, sheight: 1.2, stkh: 0.8, erlift: -0.45, erwind: 0.05, erturb: 0.35, ers: 0.35, fn0: 0, fn1: 0.1, ff0: 2.4, ff1: 4, airhaze: 0.3 } },
  { name: 'Ash', desc: 'Short memory: the land crumbles almost as soon as it is made, and long-lived violet dust fills the air.', values: { ers: 0.08, erspan: 0.3, erlife: 9, errest: 0.6, erlift: 0.3, erturb: 1.1, erbright: 2.2, shist: 14, svoice: 0.8 } },
  { name: 'Fossil', desc: 'Long memory: thirty seconds of sound stay standing as sharp ridges to the horizon; only the very oldest sheds a little dust.', values: { shist: 30, ers: 0.8, erspan: 0.2, erflat: 0.2, swarp: 0.15, ssharp: 2.2, svoice: 0.2, ldepth: 12, ff0: 2.6, ff1: 4.2, cpitch: 20 } },
  { name: 'Arriving', desc: 'The other way round: sound is born at the horizon and travels toward you, already dust by the time it arrives.', values: { sdir: 'toward', snow: 0.04, cpitch: 16, erlift: 0.25 } },
  { name: 'Terrain only', desc: 'Sound off: the Confluence Terrain land this is built on.', values: { son: 'off', lvalley: 2.2, lback: 0.25, pkh: 2.6, scount: 0, kseed: 4, ktime: 'jump', ktravel: 8, fn0: 0.3, fn1: 0.95 } },
];
/* only what this layer still has */
const KNOWN = new Set(TABS.flatMap((t) => t.groups.flatMap((g) => g.rows.flatMap((r) => (r.k ? [r.k] : (r.colors || []).map((c) => c.k))))));
PRESETS.forEach((p) => { for (const k in p.values) if (!KNOWN.has(k)) delete p.values[k]; });

/* ------------------------------------------------------------ sound --- */
/* The sound is kept as a strip of loudness: pitch across (BINS, low to high on a log scale), time in depth (ROWS). The strip is a tile
   fixed to the travelling land: each frame the newest spectrum is written into the row under the "now line", so sound is born there and
   carried off with the land. The height pass reads it as land. */
const BINS = 256, ROWS = 512;
const sndHash = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const OCT = BINS / Math.log2(16000 / 40);                     // bins per octave
/* the built-in sound: no audio at all, only a made-up spectrum that plays in time with the tempo.
   A kick on every beat, a bass line, a clap on the backbeat, hats off the beat, a pattern of notes, a slow chord,
   and a rising sweep before every 8th bar. Every 16 bars the drums drop out for four. */
function genSpectrum(beats, out, P) {
  out.fill(0);
  beats += 4112;                                              // so the moments before the page opened (used to pre-fill the history) count the same way
  const bump = (c, w, a) => { if (a <= 0.003) return; const lo = Math.max(0, Math.floor(c - w * 3)), hi = Math.min(BINS - 1, Math.ceil(c + w * 3)); for (let i = lo; i <= hi; i++) { const d = (i - c) / w; out[i] += a * Math.exp(-d * d); } };
  const noise = (lo, hi, a, seed) => { if (a <= 0.003) return; const fr = Math.floor(beats * 24); for (let i = lo; i <= hi; i++) { const e = Math.min(1, (i - lo) / 8) * Math.min(1, (hi - i) / 8); out[i] += a * e * (0.35 + 0.65 * sndHash(i + seed, fr)); } };
  const bar = Math.floor(beats / 4), beat = Math.floor(beats), ph = beats - beat;
  const sect = bar % 16, drums = P.gdrum * (sect >= 12 ? 0 : 1);
  // kick: a thump that falls in pitch
  bump(7 + 16 * Math.exp(-ph * 9), 5 + 6 * Math.exp(-ph * 6), drums * 1.15 * Math.exp(-ph * 6));
  // clap on beats 2 and 4
  if (beat % 2 === 1) noise(95, 205, drums * 0.75 * Math.exp(-ph * 8), 11);
  // hats: off the beat, with quieter 16ths
  { const p8 = beats * 2 - Math.floor(beats * 2), odd = Math.floor(beats * 2) % 2 === 1; noise(206, 252, drums * (odd ? 0.7 : 0.18) * Math.exp(-p8 * (odd ? 9 : 16)), 29);
    const p16 = beats * 4 - Math.floor(beats * 4); if (sndHash(Math.floor(beats * 4) % 32, 5) > 0.6) noise(225, 255, drums * 0.3 * Math.exp(-p16 * 14), 41); }
  // bass: one note a beat, with two overtones; it ducks under the kick
  { const line = [0, 0, 3, 5, 0, 0, 7, 10], semi = line[beat % 8] + (bar % 8 >= 4 ? -2 : 0), c = 21 + semi * OCT / 12, duck = 1 - 0.7 * Math.exp(-ph * 7) * (drums > 0 ? 1 : 0), e = P.gbass * duck * (0.55 + 0.45 * Math.exp(-ph * 2.2));
    bump(c, 2.2, e * 0.95); bump(c + OCT, 1.8, e * 0.5); bump(c + OCT * 1.585, 1.6, e * 0.28); }
  // notes: 16ths from a five-note scale, the pattern repeating every two bars
  { const st = Math.floor(beats * 4), p16 = beats * 4 - st, k = st % 32, scale = [0, 3, 5, 7, 10, 12, 15, 17];
    if (sndHash(k, 77 + (bar >> 3)) > 0.32) { const semi = scale[Math.floor(sndHash(k, 13 + (bar >> 3)) * scale.length)], c = 118 + semi * OCT / 12, e = P.gmel * 0.85 * Math.exp(-p16 * 3.2);
      bump(c, 1.5, e); bump(c + OCT, 1.3, e * 0.4); bump(c + OCT * 1.585, 1.2, e * 0.2); } }
  // chord: three slow voices that drift
  { const root = [0, -4, 3, -2][Math.floor(bar / 2) % 4];
    [0, 7, 15].forEach((s, i) => { const c = 78 + (root + s) * OCT / 12 + Math.sin(beats * 0.11 + i * 2.1) * 1.2, e = P.gpad * (0.34 + 0.16 * Math.sin(beats * 0.37 + i * 1.7)); bump(c, 2.6, e); bump(c + OCT, 2.2, e * 0.35); }); }
  // sweep: a line rising through the last two bars of every eight, then a splash
  { const b8 = (beats / 4) % 8;
    if (b8 >= 6) { const u = (b8 - 6) / 2; bump(60 + 185 * u * u, 3 + 5 * u, P.gsweep * (0.35 + 0.6 * u)); noise(Math.round(60 + 150 * u * u), Math.round(90 + 165 * u), P.gsweep * 0.22 * u, 53); }
    else if (b8 < 0.5) noise(40, 250, P.gsweep * 0.8 * Math.exp(-b8 * 9), 67); }
}

/* a file's spectrum at a moment, worked out from the file itself: 4096 samples before it, Blackman window, loudness from -88 to -14 dB */
const N = 4096;
function fftInPlace(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), h = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < h; k++) {
        const a = i + k, b = a + h, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
const F = { re: new Float32Array(N), im: new Float32Array(N), win: new Float32Array(N), d: new Uint8Array(N / 2) };
for (let i = 0; i < N; i++) { const x = i / N; F.win[i] = 0.42 - 0.5 * Math.cos(2 * Math.PI * x) + 0.08 * Math.cos(4 * Math.PI * x); }
function pitches(d, rate, out) {
  const hzBin = rate / N, top = d.length - 1;
  for (let i = 0; i < BINS; i++) {
    const f0 = 40 * Math.pow(400, i / BINS) / hzBin, f1 = 40 * Math.pow(400, (i + 1) / BINS) / hzBin;
    let v;
    if (f1 - f0 < 1) { const c = Math.min(top, (f0 + f1) * 0.5), a = Math.floor(c), fr = c - a; v = d[a] * (1 - fr) + d[Math.min(top, a + 1)] * fr; }
    else { v = 0; for (let k = Math.floor(f0); k < Math.min(top, Math.ceil(f1)); k++) if (d[k] > v) v = d[k]; }
    out[i] = v;
  }
}
/* 60 of them a second, kept, so scrubbing over a stretch again costs nothing */
const kept = new WeakMap();
function fileSpectrum(buf, t, out) {
  let m = kept.get(buf); if (!m) kept.set(buf, m = new Map());
  const n = Math.round(t * 60);
  let row = m.get(n);
  if (!row) {
    row = new Uint8Array(BINS);
    const end = Math.round(n / 60 * buf.sampleRate), L = buf.length;
    if (end > 0 && end - N < L) {
      const nc = Math.min(2, buf.numberOfChannels), ch0 = buf.getChannelData(0), ch1 = nc > 1 ? buf.getChannelData(1) : ch0;
      for (let i = 0; i < N; i++) { const k = end - N + i; F.re[i] = k >= 0 && k < L ? (ch0[k] + ch1[k]) * 0.5 * F.win[i] : 0; F.im[i] = 0; }
      fftInPlace(F.re, F.im);
      for (let k = 0; k < N / 2; k++) { const a = Math.hypot(F.re[k], F.im[k]) / N, db = a > 0 ? 20 * Math.log10(a) : -1000; F.d[k] = Math.max(0, Math.min(255, Math.floor(255 * (db + 88) / 74))); }
      pitches(F.d, buf.sampleRate, row);
    }
    if (m.size > 20000) m.clear();
    m.set(n, row);
  }
  for (let i = 0; i < BINS; i++) out[i] = row[i] / 255;
}

/* what the past of the land depends on: while the clock stands still, a change to one of these hears the last stretch again */
const PAST = /^(son|ssrc|skick|skvel|sauto|spick|sgain|sgate|stilt|ssmooth|gdrum|gbass|gmel|gpad|gsweep|sdir|shist|snow|l(scale|width|depth)|tspeed|mspeed|k[a-z]+|pkf(speed|clock|kick)|sff(speed|clock|kick)|scf(speed|clock|kick)|scount|sflash\w*|cfly\w*|cfroll|ccut\w*|cs(home|low|over|far|side|wide|tight|dutch)|lfwhere|wripwhere|seed)$/;
const PASTK = [];
for (const t of TABS) for (const g of t.groups) for (const r of g.rows) if (r.k && PAST.test(r.k)) PASTK.push(r.k);

const FORM_ID = { land: 0, ring: 1, tunnel: 2, curtain: 3 };
const SHOT0 = { yaw: 0, pitch: 0, dist: 1, fov: 0, ay: 0, az: 0, roll: 0 };
const TICK = 1 / 60;

function engine(host) {
  const gl = host.gl, P = host.values;
  const PR = {
    height: program(gl, FS_HEIGHT, 'spectrogram land'), points: program(gl, FS_POINT, 'spectrogram dots', VS_POINTS),
    lines: program(gl, FS_POINT, 'spectrogram lines', VS_LINES), spikes: program(gl, FS_POINT, 'spectrogram columns', VS_SPIKES),
    spray: program(gl, FS_POINT, 'spectrogram spray', VS_SPRAY), air: program(gl, FS_AIR, 'spectrogram haze'),
    down: program(gl, FS_DOWN, 'spectrogram bloom'), blur: program(gl, FS_BLUR, 'spectrogram blur'), final: program(gl, FS_FINAL, 'spectrogram finish'),
  };
  const vao = gl.createVertexArray(), lineBuf = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lineBuf); gl.bindVertexArray(null);
  let lineN = 0, lineCount = 0;
  function buildLines(L) {
    if (L === lineN) return;
    lineN = L;
    const n = L + 1, idx = new Uint32Array(L * n * 2 * 2);
    let k = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < L; i++) { idx[k++] = j * n + i; idx[k++] = j * n + i + 1; }
    for (let i = 0; i < n; i++) for (let j = 0; j < L; j++) { idx[k++] = j * n + i; idx[k++] = (j + 1) * n + i; }
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    lineCount = k;
  }
  const T = {}; const tg = (name, w, h) => (T[name] ? T[name].resize(w, h) : (T[name] = target(gl, w, h, { float: true })));

  /* the strip of sound */
  const SND = {
    cur: new Float32Array(BINS), prev: new Float32Array(BINS), raw: new Float32Array(BINS), acc: new Float32Array(BINS + 1),
    strip: new Uint8Array(BINS * ROWS), fresh: true, tex: gl.createTexture(), lastRow: null, level: 0, agc: 0.6, on: false, nowY: 0, dir: 1, span: 1, hist: 0, rate: 0,
  };
  function sendStrip() {
    if (!SND.fresh) return;
    SND.fresh = false;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, SND.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, BINS, ROWS, 0, gl.RED, gl.UNSIGNED_BYTE, SND.strip);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  }
  /* what there is to hear: the studio's file, its live input, or neither (the built-in sound) */
  function hearing() {
    const C = window.Confluence && window.Confluence.sound;
    if (P.ssrc === 'own' && C && C.buffer) { const b = C.buffer(); if (b) return { buf: b }; const e = C.ears(); if (e) return { ears: e }; }
    return {};
  }

  /* ------------------------------------------------------------ the state, moved on from moment to moment --- */
  const EXT = [3.4, 7];
  const S = { t: 0, asked: [], man: 0, flashes: [] };
  const CF = { u: new Float32Array(64), any: false, MAX: 16 };
  let ear = {}, hits = null;
  const every = () => Math.max(0.25, +P.kevery || 4);
  const kickMode = () => (P.kmode !== 'on' ? 'none' : P.skick === 'sound' && P.son === 'on' && (ear.buf || ear.ears) ? (ear.buf ? 'file' : 'live') : 'tempo');
  /* a land is a number: the same Seed gives the same lands in the same order */
  const landOf = (n) => { const s = +P.seed || 1, own = P.kspikeseed === 'off' ? 0 : n; return [hash(s, n, 1) * 60, hash(s, n, 2) * 60, hash(s, n, 3) * 60, Math.floor(hash(s, own, 4) * 9000)]; };
  function grow(to) {
    if (P.kseedhow === 'cut' || P.kmorph < 0.06) { S.seedA = to; S.seedB = null; S.oldSpike = null; }
    else { if (S.seedB) S.seedA = S.seedB; S.seedB = to; S.morphT = 0; S.oldSpike = S.seedA[3]; }
  }
  const spot = (id, k) => [(hash(id, k, 21) * 2 - 1) * EXT[0] * 0.8, (hash(id, k, 22) * 2 - 1) * EXT[1] * 0.6];
  function kick(id, sg, age) {                                       // id: which kick this is, counted from the start of the piece
    S.kAge = age; S.jAge = age; S.kS = sg; S.kid = id;
    S.prevKickM = S.kickM; S.kickM = S.mClock; S.prevKickF = S.kickF; S.kickF = S.fClock; S.lwP = S.lwO;
    const w = P.lfwhere, ez = EXT[1];
    S.lwO = w === 'centre' ? [0, -ez * 0.2] : w === 'near' ? [0, ez * 0.9] : w === 'far' ? [0, -ez * 0.9] : spot(id, 1);
    for (let i = 0; i < Math.round(P.sflashkick); i++) flash(P.sflashgain * P.khits * sg, hash(id, i, 5), S.t - age);
    S.log.unshift({ t: S.t - age, o: P.wripwhere === 'centre' ? [0, -ez * 0.2] : spot(id, 2) }); if (S.log.length > 4) S.log.length = 4;
    const a = hash(id, 6) * Math.PI * 2; S.shake = [Math.cos(a), Math.sin(a)];
  }
  function counted(n, sg, age) {                                     // a kick on the beat or from the sound, the n-th
    kick(n, sg, age);
    const lands = +P.kseed, cut = Math.max(1, Math.round(P.ccutevery));
    if (lands > 0 && ((n % lands) + lands) % lands === 0) grow(landOf(Math.floor(n / lands)));
    if (P.ccut === 'kick' && ((n % cut) + cut) % cut === 0) { const m = Math.floor(n / cut); if (hash(m, 7) < P.ccutchance) cutTo(shot(m), age); }
  }
  /* columns that flash: up to 16 at once, the brightest eight light the land */
  function flash(gain, h, t) {
    const n = Math.round(P.scount); if (n < 1) return;
    if (S.flashes.length >= CF.MAX) { let i = 0; S.flashes.forEach((x, j) => { if (x.t0 < S.flashes[i].t0) i = j; }); if (t - S.flashes[i].t0 < P.sflashlen * 0.6) return; S.flashes.splice(i, 1); }
    S.flashes.push({ idx: Math.floor(h * n), t0: t, gain, seed: (S.seedB || S.seedA)[3] });
  }
  function flashTick(dt) {
    const n = Math.round(P.scount), L = Math.max(0.05, P.sflashlen);
    S.flashes = S.flashes.filter((x) => S.t - x.t0 < L && x.idx < n);
    if (n > 0 && P.sflash > 0) {
      const each = TICK * P.sflash * P.sflashprob * n;
      for (let k = Math.floor((S.t - dt) * 60) + 1, e = Math.floor(S.t * 60); k <= e; k++) for (let i = 0; i < Math.ceil(each); i++) if (hash(k, i, 8) < each - i) flash(P.sflashgain, hash(k, i, 9), k / 60);
    }
    for (const x of S.flashes) { const age = Math.max(0, S.t - x.t0), u = age / L; x.e = u >= 1 ? 0 : x.gain * Math.min(1, age / 0.04) * (1 - u) * (1 - u); }
    CF.u.fill(0);
    const live = S.flashes.filter((x) => x.e > 0.002).sort((a, b) => b.e - a.e);
    live.forEach((x, i) => { CF.u[i * 4] = x.idx; CF.u[i * 4 + 1] = x.e; CF.u[i * 4 + 2] = x.seed; });
    CF.any = live.length > 0;
  }

  /* camera cuts: the m-th cut is always the same shot */
  const CUT = { from: null, to: null, t: 9 };
  function shotKind(m) {
    let list = SHOTS.filter(([id]) => P['cs' + id] !== 'off'); if (!list.length) list = [SHOTS[0]];
    if (P.ccutorder === 'order') return list[((m % list.length) + list.length) % list.length];
    let was = -1;                                                    // at random, but never the same shot twice running
    for (let j = m - 6; j <= m; j++) { let i = Math.floor(hash(j, 11) * list.length); if (i === was && list.length > 1) i = (i + 1 + Math.floor(hash(j, 12) * (list.length - 1))) % list.length; was = i; }
    return list[was];
  }
  function shot(m) {
    const pick = hash(m, 13) < P.ccuthome ? SHOTS[0] : shotKind(m), v = P.ccutvar, r = (k) => hash(m, 14, k) * 2 - 1;
    const s = Object.assign({}, SHOT0, pick[2](P, hash(m, 15)));
    s.yaw += r(1) * 25 * v; s.pitch += r(2) * 6 * v; s.dist *= 1 + r(3) * 0.25 * v; s.roll += r(4) * 5 * v; s.drift = hash(m, 16) < 0.5 ? -1 : 1;
    return s;
  }
  function cutTo(s, age) { CUT.from = shotNow(); CUT.to = s; CUT.t = age; }
  function shotNow() {
    if (!CUT.to) return Object.assign({}, SHOT0);
    const T = P.ccutmove === 'whip' ? Math.max(0.05, P.ccutwhip) : 0, u = T ? Math.min(1, CUT.t / T) : 1, e = u < 1 ? 1 - Math.pow(1 - u, 3) : 1;
    const a = CUT.from || SHOT0, b = CUT.to, o = {};
    for (const k of Object.keys(SHOT0)) o[k] = a[k] + (b[k] - a[k]) * e;
    const dr = P.ccutdrift * Math.min(CUT.t, 30);                    // a slow push in and turn while the shot holds
    o.dist *= Math.max(0.5, 1 - dr * 0.025); o.yaw += dr * 0.8 * (b.drift || 1);
    return o;
  }

  /* how far each clock moves over dt, when the last kick (strength s) was `age` seconds ago at the end of it.
     On a kick the land's time leaps by Land jump; everything on the Jumps clock leaps by its own, smaller Motion jump */
  const envL = (age, s) => (age < 0 ? 0 : smooth01(age / Math.max(0.03, P.kattack)) * Math.exp(-Math.max(0, age - P.kattack) / Math.max(0.05, P.kdecay)) * P.khits * s);
  const R = { land: 0, m: 0, flow: 0, col: 0, stk: 0, fly: 0 };      // the last step's moves
  const KEYS = Object.keys(R);
  function moves(o, dt, age, jt, s) {
    let adv = dt, m = dt;
    if (P.kmode === 'on' || age < 5) {
      if (P.ktime === 'jump') {
        const T = Math.max(0.02, P.kmove), e = ease(P.kease, jt / T) - ease(P.kease, (jt - dt) / T);
        adv = dt * P.krest + P.ktravel * e * s; m = dt * P.krest + P.kmleap * e * s;
      } else if (P.ktime === 'surge') {
        const k = Math.exp(-Math.max(0, age) / Math.max(0.05, P.kdecay)) * s;
        adv = dt * (1 + (P.ktravel / 2) * k); m = dt * (1 + (P.kmleap / 2) * k);
      }
    }
    const eL = envL(age, s), clk = (c) => (P[c] === 'land' ? m : dt) * P.mspeed;
    o.land = adv; o.m = m * P.mspeed;
    o.flow = P.pkfspeed * clk('pkfclock') * (1 + P.pkfkick * eL);
    o.col = P.scfspeed * clk('scfclock') * (1 + P.scfkick * eL);
    o.stk = P.sffspeed * clk('sffclock') * (1 + P.sffkick * eL);
    o.fly = P.cfly === 'on' ? P.cflyspeed * clk('cflyclock') * (1 + P.cflykick * eL) : 0;
    return o;
  }
  /* the same added up over a whole stretch after a kick, so the clocks can be set for any moment at once */
  function table(s) {
    const n = 600, a = {}, o = {}; KEYS.forEach((k) => { a[k] = new Float64Array(n + 1); });
    for (let i = 1; i <= n; i++) { moves(o, TICK, i * TICK, i * TICK, s); KEYS.forEach((k) => { a[k][i] = a[k][i - 1] + o[k]; }); }
    return (sec, out, g = 1) => { const x = sec * 60, i = Math.floor(Math.min(x, n)); KEYS.forEach((k) => { const A = a[k]; out[k] += g * (x < 0 ? x * (A[n] - A[n - 1]) : x >= n ? A[n] + (x - n) * (A[n] - A[n - 1]) : A[i] + (A[i + 1] - A[i]) * (x - i)); }); return out; };
  }

  /* where the now line is, and how fast the land carries the sound off (units a second) */
  function line() {
    SND.on = P.son === 'on'; SND.dir = P.sdir === 'toward' ? -1 : 1;
    SND.nowY = SND.dir * EXT[1] * (1 - 2 * P.snow);
    SND.span = SND.dir > 0 ? SND.nowY + EXT[1] : EXT[1] - SND.nowY;
    SND.hist = Math.max(0.5, P.shist);
    SND.rate = SND.on ? -SND.dir * SND.span / SND.hist : 0;
  }
  /* listen, shape the spectrum, and write it under the now line */
  function listen(dt, t, beats, back) {
    if (!SND.on || dt <= 0) return;
    const live = !!(ear.buf || ear.ears);
    if (ear.buf) fileSpectrum(ear.buf, t, SND.raw);
    else if (ear.ears) {
      if (back) SND.raw.fill(0);                                     // nobody was listening then
      else { ear.ears.getByteFrequencyData(ear.ears.bytes); pitches(ear.ears.bytes, ear.ears.context.sampleRate, SND.raw); for (let i = 0; i < BINS; i++) SND.raw[i] /= 255; }
    } else genSpectrum(beats, SND.raw, P);
    // sensitivity, treble lift, floor, then smoothing in time: quick to rise, slower to fall
    const up = 1 - Math.pow(P.ssmooth * 0.6, dt * 60), down = 1 - Math.pow(Math.min(0.995, 0.3 + P.ssmooth * 0.69), dt * 60);
    let sum = 0, mx = 0;
    SND.prev.set(SND.cur);
    // auto level: follow the loudest pitch, so a quiet track and a loud one both fill the land
    for (let i = 0; i < BINS; i++) if (SND.raw[i] > mx) mx = SND.raw[i];
    SND.agc += (mx - SND.agc) * Math.min(1, dt * (mx > SND.agc ? 6 : 0.25));
    const lv = live && P.sauto === 'on' ? 0.92 / Math.max(0.3, SND.agc) : 1;
    // pick out notes: take away the average of the pitches around each one, so tones stand up out of the general wash
    const pick = P.spick, acc = SND.acc; acc[0] = 0;
    for (let i = 0; i < BINS; i++) acc[i + 1] = acc[i] + SND.raw[i];
    for (let i = 0; i < BINS; i++) {
      const a0 = Math.max(0, i - 14), a1 = Math.min(BINS, i + 15), around = (acc[a1] - acc[a0]) / (a1 - a0);
      let v = (SND.raw[i] - pick * 0.85 * around) / (1 - pick * 0.45) * lv * P.sgain * (1 + P.stilt * 1.5 * (i / BINS));
      v = Math.min(1, Math.max(0, (v - P.sgate) / Math.max(0.05, 1 - P.sgate)));
      const c = SND.cur[i]; SND.cur[i] = c + (v - c) * (v > c ? up : down);
      sum += SND.cur[i];
    }
    SND.level = sum / BINS;
    // write the rows the now line has passed over since last time
    const rowF = (SND.nowY - S.flyZ) / (2 * EXT[1]) * ROWS;
    if (SND.lastRow == null || Math.abs(rowF - SND.lastRow) > ROWS) SND.lastRow = rowF;
    const a = Math.floor(SND.lastRow), b = Math.floor(rowF), n = Math.min(96, Math.abs(b - a)), sg = b >= a ? 1 : -1;
    const put = (row, k) => { const at = (((row % ROWS) + ROWS) % ROWS) * BINS; for (let i = 0; i < BINS; i++) SND.strip[at + i] = Math.round(255 * (SND.prev[i] + (SND.cur[i] - SND.prev[i]) * k)); };
    if (n === 0) put(b, 1); else for (let i = 1; i <= n; i++) put(b - sg * (n - i), i / n);
    SND.fresh = true; SND.lastRow = rowF;
  }

  /* one step on, to moment t */
  function step(dt, t, beats, spb, back) {
    S.t = t; S.beats = beats; S.kAge += dt; S.jAge += dt; CUT.t += dt; if (S.seedB) S.morphT += dt;
    const mode = kickMode();
    if (mode === 'tempo') {
      const n = Math.floor(beats / every() + 1e-6);
      if (S.kN !== n) { if (S.kN != null) counted(n, 1, Math.max(0, (beats - n * every()) * spb)); S.kN = n; }
    } else S.kN = null;
    if (mode === 'file') {
      const list = window.Confluence.sound.all('kick') || [];
      if (hits !== list) { hits = list; S.ev = 0; while (S.ev < list.length && list[S.ev][0] <= t - dt) S.ev++; }
      while (S.ev < list.length && list[S.ev][0] <= t) { counted(S.ev, strength(list[S.ev][1]), t - list[S.ev][0]); S.ev++; }
    } else hits = null;
    if (mode === 'live' && !back) { const n = window.Confluence.sound.hits().kick; if (S.liveN != null && n > S.liveN) counted(n, 1, 0); S.liveN = n; } else S.liveN = null;
    if (!back) { for (const [what, s] of S.asked) { if (what === 'kick') kick(100000 + (++S.man), s, 0); else if (what === 'cut') cutTo(shot(100000 + (++S.man)), 0); else cutTo(Object.assign({}, SHOT0), 0); } S.asked = []; }
    if (P.ccut === 'tempo') {
      const cut = Math.max(1, Math.round(P.ccutevery)), m = Math.floor(beats / cut + 1e-6);
      if (S.cutN != null && m !== S.cutN && hash(m, 7) < P.ccutchance) cutTo(shot(m), Math.max(0, (beats - m * cut) * spb));
      S.cutN = m;
    } else S.cutN = null;
    if (P.ccut === 'off' && !S.man) CUT.to = CUT.from = null;
    moves(R, dt, S.kAge, S.jAge, S.kS);
    S.landT += R.land; S.mClock += R.m; S.fClock += dt * P.mspeed; S.flowC += R.flow; S.colC += R.col; S.stkC += R.stk;
    line();
    R.fly += SND.rate * dt; S.flyZ += R.fly;
    S.roll = P.cfly === 'on' ? S.roll + dt * P.cfroll * P.mspeed * D2R : S.roll * Math.exp(-dt * 3);
    if (S.seedB && S.morphT >= P.kmorph) { S.seedA = S.seedB; S.seedB = null; S.oldSpike = null; }
    flashTick(dt);
    listen(dt, t, beats, back);
    S.dt = dt;
  }
  const strength = (s) => (P.skvel > 0 ? Math.max(0.1, Math.min(1, 1 - (1 - s) * P.skvel)) : 1);

  /* set everything for moment t: the clocks at once, then the last stretch step by step */
  function seek(t, beats, spb) {
    const back = Math.max(4, P.son === 'on' ? P.shist : 0, P.sflashlen), sum = {}; KEYS.forEach((k) => { sum[k] = 0; });
    let t0 = t - back; const mode = kickMode();
    Object.assign(S, { kAge: 99, jAge: 99, kS: 1, kN: null, liveN: null, cutN: null, ev: 0, log: [], kickM: null, prevKickM: null, kickF: null, prevKickF: null, lwO: [0, 0], lwP: [0, 0], shake: [0, 0], seedB: null, oldSpike: null, morphT: 0, flashes: [], man: 0 });
    CUT.from = CUT.to = null; CUT.t = 9;
    let n0 = 0, kickAt = null;                                       // the kick the stretch starts on
    const one = table(1), cutEvery = Math.max(1, Math.round(P.ccutevery));
    if (mode === 'tempo') {
      const len = every() * spb;
      n0 = Math.floor((beats - back / spb) / every()); t0 = t - (beats - n0 * every()) * spb; kickAt = t0;
      one(len, sum, n0); S.kN = n0 - 1;
    } else if (mode === 'file') {
      const list = window.Confluence.sound.all('kick') || [], none = table(0), tmp = {};
      let i = 0; while (i < list.length && list[i][0] <= t0) i++;
      if (i > 0) {
        t0 = list[i - 1][0]; kickAt = t0; n0 = i - 1; none(list[0][0], sum);
        for (let j = 0; j < i - 1; j++) { const s = strength(list[j][1]), len = list[j + 1][0] - list[j][0]; one(len, sum, s); none(len, sum, 1 - s); }
      } else none(t0, sum);
      hits = list; S.ev = n0;
    } else moves(tmp1, 1, 99, 99, 1), KEYS.forEach((k) => { sum[k] = tmp1[k] * t0; });
    line();
    S.landT = sum.land; S.mClock = sum.m; S.fClock = t0 * P.mspeed; S.flowC = sum.flow; S.colC = sum.col; S.stkC = sum.stk; S.flyZ = sum.fly + SND.rate * t0;
    S.roll = P.cfly === 'on' ? t0 * P.cfroll * P.mspeed * D2R : 0;
    S.seedA = landOf(+P.kseed > 0 && mode !== 'none' ? Math.floor((n0 - 1) / +P.kseed) : 0); S.seedWas = +P.seed || 1;
    if ((P.ccut === 'tempo') || (P.ccut === 'kick' && mode !== 'none')) {
      const b0 = beats - (t - t0) / spb; let m = P.ccut === 'tempo' ? Math.floor(b0 / cutEvery) : Math.floor((n0 - 1) / cutEvery);
      for (let j = 0; j < 32 && hash(m, 7) >= P.ccutchance; j++) m--;
      CUT.to = shot(m); CUT.t = P.ccut === 'tempo' ? (b0 - m * cutEvery) * spb : mode === 'tempo' ? (n0 - m * cutEvery) * every() * spb : 9;
      S.cutN = P.ccut === 'tempo' ? Math.floor(b0 / cutEvery) : null;
    }
    SND.cur.fill(0); SND.strip.fill(0); SND.lastRow = null; SND.agc = 0.6; SND.fresh = true;
    const n = Math.max(1, Math.ceil((t - t0) * 60 - 1e-6)), dt = (t - t0) / n;
    if (mode === 'file' && kickAt != null) { counted(n0, strength(hits[n0][1]), 0); S.ev = n0 + 1; }
    for (let i = 1; i <= n; i++) step(dt, t0 + i * dt, beats - (n - i) * dt / spb, spb, true);
  }
  const tmp1 = {};

  /* ------------------------------------------------------------ drawing --- */
  /* where rings and bands are at a moment (t on the clock, on the steady motion clock, in beats) */
  function wavesAt(t, fS, bS, spb) {
    const rings = [], bands = [];
    if (P.wripon !== 'off' && (P.wrip > 0 || P.wripglow > 0 || P.wripsize > 0 || P.wripjit > 0)) {
      const D = Math.max(0.05, P.wripdur);
      const add = (age, o) => {
        if (!(age >= 0 && age < D) || rings.length >= 4) return;
        const v = age / D, p = ease(P.wripease, v);
        rings.push([o[0], o[1], P.wripspeed * D * p, P.wripwidth * (1 + 0.9 * p), smooth01(v / 0.05) * Math.pow(1 - v, 1.3)]);
      };
      if (P.wripon === 'kick') for (const kk of S.log) add(t - kk.t, kk.o);
      else {
        const tempo = P.wripon === 'tempo', per = tempo ? Math.max(0.25, +P.wripevery) / Math.max(0.05, P.wriprate) : 4 / Math.max(0.01, P.wriprate);
        const x = (tempo ? bS : fS) / per, n = Math.floor(x);
        for (let j = 0; j < 4; j++) add((x - (n - j)) * per * (tempo ? spb : 1), P.wripwhere === 'centre' ? [0, -EXT[1] * 0.2] : spot(n - j, 3));
      }
    }
    if (P.wscanon !== 'off' && (P.wscan > 0 || P.wscanglow > 0 || P.wscansize > 0 || P.wscanjit > 0)) {
      const zOf = (ph) => (P.wscandir === 'away' ? EXT[1] * (1 - 2.4 * ph) + 0.2 * EXT[1] : -EXT[1] * (1 - 2.4 * ph) - 0.2 * EXT[1]);
      const add = (v) => { if (v >= 0 && v < 1 && bands.length < 2) bands.push([zOf(ease(P.wscanease, v)), smooth01(v / 0.1) * (1 - smooth01((v - 0.85) / 0.15))]); };
      if (P.wscanon === 'kick') { const D = Math.max(0.05, P.wscandur); for (const kk of S.log) add((t - kk.t) / D); }
      else if (P.wscanon === 'tempo') add(((bS / Math.max(0.25, +P.wscanevery)) * P.wscanspeed % 1 + 1) % 1);
      else add(((fS * P.wscanspeed * 0.25) % 1 + 1) % 1);
    }
    const RA = new Float32Array(16), RB = new Float32Array(16), SB = new Float32Array(8);
    rings.forEach((r, i) => { RA.set([r[0], r[1], r[2], r[3]], i * 4); RB[i * 4] = r[4]; });
    bands.forEach((b, i) => { SB[i * 4] = b[0]; SB[i * 4 + 1] = b[1]; });
    return { RA, RB, SB };
  }
  const wrap = (z) => ((z / (2 * EXT[1])) % 1 + 1) % 1;
  function land(to, back) {                                          // the land as it stands now, or one step ago
    const kA = S.kAge - back * S.dt, eL = envL(kA, S.kS), fly = S.flyZ - back * R.fly, mix = S.seedB ? ease('smooth', (S.morphT - back * S.dt) / P.kmorph) : 0;
    const breath = (P.pkrclock === 'land' ? S.mClock - back * R.m : S.fClock - back * S.dt * P.mspeed) * 0.5 * P.pkrrate, sB = S.seedB || S.seedA;
    draw(gl, PR.height, to, {
      uRes: [to.w, to.h], uExt: EXT, uA: [P.lscale, P.lheight, P.loct, P.lgain], uB: [P.lwarp, P.lwscale, P.lsharp, P.lvalley],
      uC: [(S.landT - back * R.land) * P.tspeed, fly, P.llac, P.lback], uS0: [S.seedA[0], S.seedA[1], S.seedA[2], 0], uS1: [sB[0], sB[1], sB[2], mix],
      uD: [P.lchop, 1 + P.klift * eL, 1 + P.kpeak * eL, 0], uP: [P.pkh, P.pkd, P.pks, P.pkn], uP2: [P.pkw, P.pke, P.pkc, breath], uP3: [P.pkr, P.pkv, P.pkb, 0],
      uP4: [P.pkstyle === 'crests' ? 1 : 0, P.pkthr, P.pkjag, P.pkjags], uSpec: { tex: SND.tex },
      uSq: [SND.on ? 1 : 0, P.sheightS, P.ssharp, P.skeep], uSq2: [wrap(fly), SND.nowY, SND.dir, P.swarp],
      uSq3: [P.slay === 'lowmid' ? 1 : P.slay === 'highmid' ? 2 : 0, P.ers, P.erspan, P.erflat], uSq4: [P.svoice, 0, 0, 0],
    });
  }

  let past = '', bufWas = null, going = false;
  function render(out, f) {
    const spb = 60 / (f.tempo || 120);
    EXT[0] = P.lwidth * Math.max(1, f.W / f.H / 0.8); EXT[1] = P.ldepth;
    ear = hearing();
    const heard = ear.buf && window.Confluence.sound.all('kick') ? ear.buf : ear.ears || null;
    let still = !(f.dt > 0), again = f.jumped || !S.ready || heard !== bufWas || Math.abs(f.t - S.t - (f.dt || 0)) > 0.25;
    bufWas = heard;
    if (still || again) { let k = ''; for (const n of PASTK) k += P[n] + ';'; k += EXT; if (k !== past) again = true; past = k; }
    if (again) { seek(f.t, f.beats, spb); S.ready = true; }
    else if (!still) {
      past = '';
      if ((+P.seed || 1) !== S.seedWas) { S.seedWas = +P.seed || 1; grow(landOf(+P.kseed > 0 && S.kid != null && kickMode() !== 'none' ? Math.floor(S.kid / +P.kseed) : 0)); }
      const n = Math.ceil(f.dt * 25), dt = f.dt / n;
      for (let i = 1; i <= n; i++) step(dt, f.t - (n - i) * dt, f.beats - (n - i) * dt / spb, spb, false);
    }
    const dt = S.dt || TICK, W = Math.max(1, Math.round(f.W * P.fscale)), H = Math.max(1, Math.round(f.H * P.fscale)), short = Math.min(W, H), unit = Math.min(short, W * 9 / 16) / 1080, px = unit * 1.2;
    const env = Math.exp(-S.kAge / Math.max(0.05, P.kdecay)) * P.khits * S.kS, eL = envL(S.kAge, S.kS);

    /* ---- the land, now and a moment ago (for the smear of moving dots) */
    const hr = +P.lres || 512, smear = P.msmear > 0.001 || P.msplit > 0.001;
    sendStrip();
    if (going && !again && !still) { const a = T.hA; T.hA = T.hB; T.hB = a; } else if (smear) land(tg('hB', hr, hr), 1);
    tg('hB', hr, hr); land(tg('hA', hr, hr), 0);
    going = !still;

    /* ---- the camera */
    const SH = shotNow(), yaw = (P.cyaw + SH.yaw) * D2R + Math.sin((P.cswayclock === 'steady' ? S.fClock : S.mClock) * 0.07) * 0.35 * P.csway;
    const pitch = Math.min(85, P.cpitch + SH.pitch) * D2R, dist = P.cdist * SH.dist, at = [P.ctx, P.cty + SH.ay, P.ctz + SH.az], sk = P.kshake * env * 0.08;
    const eye = [at[0] + Math.sin(yaw) * Math.cos(pitch) * dist + S.shake[0] * sk, at[1] + Math.sin(pitch) * dist + S.shake[1] * sk, at[2] + Math.cos(yaw) * Math.cos(pitch) * dist];
    const fwd = V.norm(V.sub(at, eye)), up0 = V.norm(V.sub([0, 1, 0], V.mul(fwd, fwd[1]))), roll = S.roll + SH.roll * D2R;
    const upR = V.add(V.mul(up0, Math.cos(roll)), V.mul(V.cross(fwd, up0), Math.sin(roll)));
    const vp = mul(persp(lens(Math.max(15, Math.min(110, P.cfov + SH.fov)), f.H, f.ref) * D2R, W / H, 0.03, 80), lookAt(eye, at, upR));

    /* ---- the dots, added up */
    const la = P.laz * D2R, le = P.lel * D2R, ldir = [Math.cos(le) * Math.sin(la), Math.sin(le), Math.cos(le) * Math.cos(la)];
    const fS = S.fClock, ripK = P.wripon === 'kick' ? P.khits * S.kS : 1;
    const WV = wavesAt(S.t, fS, S.beats, spb), WP = smear ? wavesAt(S.t - dt, fS - dt * P.mspeed, S.beats - dt / spb, spb) : WV;
    const clk = (k) => (P[k] === 'steady' ? S.fClock : S.mClock), sandC = clk('mdclock'), sandStep = P.mdclock === 'steady' ? dt * P.mspeed : R.m;
    const lifeC = clk('lfclock'), life0 = P.lfclock === 'steady' ? S.kickF : S.kickM, life1 = P.lfclock === 'steady' ? S.prevKickF : S.prevKickM;
    const kicked = S.kAge >= 0 && S.kAge < 30, moving = P.cfly === 'on' || SND.on, travel = S.flyZ;
    const uSh = [moving ? wrap(travel) : 0, moving ? 1 : 0, moving ? travel / (2 * EXT[1]) : 0, 0];
    // flying: fade out before the far edge of the land, so it reads as going on to the horizon
    const edgeK = P.cfly === 'on' ? Math.max(0.5, (eye[2] + EXT[1] * 0.92) / dist) : 99, ff1 = Math.min(Math.max(P.ff0 + 0.01, P.ff1), edgeK), ff0 = Math.min(P.ff0, ff1 - 0.2);
    const col = [...hexRGB(P.scolor), P.slightr], crest = P.splace === 'crests' ? 1 : 0;
    const same = {
      uVP: vp, uCam: eye, uExt: EXT, uL: [...ldir, P.lamb], uK: [P.ldiff, P.lridge, P.lrpow, dist], uF: [P.fn0, Math.max(P.fn0 + 0.01, P.fn1), ff0, ff1], uSh,
      uTint: [1, 1, 1], uPG: [P.pksteep, P.pkglow, 0, 0], uW: [P.wrip * ripK, 0, 0, 0], uW2: [0, 0, P.wripglow * ripK, 0], uW3: [0, P.wscanwidth, P.wscan * 0.4, P.wscanglow],
      uW4: [P.wripsize * ripK, P.wripjit * ripK, P.wscansize, P.wscanjit], uW5: [P.wripwake, P.wscanwake, P.wscandir === 'away' ? -1 : 1, Math.abs(Math.floor(fS * 30)) % 100000],
      uRA: { v4: WV.RA }, uRB: { v4: WV.RB }, uSB2: { v4: WV.SB }, uRAp: { v4: WP.RA }, uRBp: { v4: WP.RB }, uSB2p: { v4: WP.SB },
      uCamF: fwd, uVp: [W, H], uMo: [P.msmear, P.msplit, P.msplitfrom, smear ? 1 : 0], uMo2: [TICK / Math.max(dt, 1 / 240), 0, 0, 0],
      uPv: [moving ? wrap(travel - R.fly) : 0, sandC - sandStep, S.flowC - R.flow, P.mscat > 0 && kicked && S.kAge - dt >= 0 ? S.kAge - dt : -1],
      uPv2: [P.spclock === 'steady' ? dt * P.mspeed : R.m, S.colC - R.col, dt, S.stkC - R.stk],
      uJ: [P.mshim * (1 + P.mshimkick * env * 3), Math.abs(Math.floor(clk('mshimclock') * 30)) % 100000, clk('spkclock') + 1000, sandC], uR4: [clk('spclock'), 0, 0, 0],
      uSp: [P.spk, P.spkdens, P.spkrate, P.spklen], uSp2: [P.spkshade, P.spkglow, P.spksize, P.spkkick * env * 3], uSpK: [P.spkland, P.spkpeak, P.spkcol, P.spkspray], uSpK2: [P.spkstk, 0, 0, 0],
      uCB: [P.sedge, P.sback, crest, P.screst], uCLi: { v4: CF.u }, uCLp: col, uCLk: [P.slight, CF.any && P.scount > 0 ? 1 : 0, 0, 0],
      uLf: [P.lf, P.lflen, P.lfhold, lifeC], uLf2: [P.lfvar, P.lfwave, P.lfwspeed, life0 != null ? Math.max(-1, lifeC - life0) : -1], uLf3: [P.lfland, P.lfpeak, P.lfline, P.lfcol],
      uLf4: [P.lfspray, life1 != null ? lifeC - life1 : -1, 0, 0], uLw: [...S.lwO, ...S.lwP],
      uDf: [P.dof, P.dfauto === 'on' ? dist : P.dffocus, P.dfband, P.dfbokeh === 'on' ? Math.max(1, Math.round(P.dfblades)) : 0], uDf2: [P.dfrim, P.dfrot * D2R, P.dfmax, 0], uSoft: P.psoft === 'soft' ? 1 : 0,
      uFm: [FORM_ID[P.form] || 0, P.fmr, P.fmarc, P.fmscale], uSn: [SND.on ? 1 : 0, SND.nowY, SND.dir, SND.on ? SND.hist : 0], uEr: [P.ers, P.erspan, P.erlife, P.errest],
      uEr2: [P.erlift, P.erwind, P.erturb, P.erturbs], uEr3: [P.ercol, R.fly / dt, P.sfut, P.erbright], uEc0: hexRGB(P.ec0), uEc1: hexRGB(P.ec1), uEc2: hexRGB(P.ec2),
    };
    const shade = (pr, bright) => pr.use().setAll(same).setAll({ uH: { tex: T.hA.tex }, uHp: { tex: T.hB.tex }, uPx: [px, bright, P.psize, P.pgrit] });
    const scene = tg('scene', W, H);
    bindTarget(gl, scene, true); gl.bindVertexArray(vao);
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
    const way = (k) => (P[k] === 'up' ? 1 : P[k] === 'down' ? -1 : 0);
    const D = Math.round(P.pres), md = P.mddir * D2R, k0 = P.mdclock === 'steady' ? S.kickF : S.kickM;
    const dots = shade(PR.points, P.pbright * Math.pow(1048576 / (D * D), 0.75) * 0.06).setAll({      // the land keeps its brightness as the count changes
      uN: { i: D }, uJit: P.pjit, uM: [P.mdrift, P.mdspeed, P.mdlife, 0], uMd: [Math.sin(md), -Math.cos(md), P.mdvar, P.mdwander], uMg: [P.mdgust, P.mdgustrate, P.mdgustroll, P.mdheight],
      uMg2: [P.mdgustkick * P.khits * S.kS, k0 != null ? sandC - k0 : -1, P.mdgustlen, 0], uM2: [P.mscat, P.mscatdist * P.khits * S.kS, P.mscatout, P.mscat > 0 && kicked ? S.kAge : -1],
      uM3: [P.mscatspring, P.mscatup, Math.abs(S.kid || 0) % 100000, S.seedA[0]], uStk: [P.stk, P.stkh, P.stkthr, P.stkedge], uPF: [P.pkh > 0 ? P.pkf : 0, P.pkflen, way('pkfdir'), S.flowC], uPF2: [P.pkfmin, 0, 0, 0],
      uStk2: [P.stkfade, P.stkthin, 1 + P.kstk * eL, P.stkback], uSF: [P.sff, P.sfflen, way('sffdir'), S.stkC], uStk3: [0, 0, 0, 0],
    });
    gl.drawArrays(gl.POINTS, 0, D * D);
    if (P.stk > 0.001 && P.stkh > 0) {
      const n = Math.round(Math.sqrt(P.stkpts));
      dots.setAll({ uN: { i: n }, uStk3: [1, P.stkbright * 1.2 * Math.pow((D * D) / (n * n), 0.75), P.stkspread, 0] });
      gl.drawArrays(gl.POINTS, 0, n * n);
    }
    if (P.mline > 0.005) {
      buildLines(Math.round(P.mres));
      shade(PR.lines, 0.05 * P.pbright).setAll({ uN: { i: lineN }, uLineA: P.mline });
      gl.drawElements(gl.LINES, lineCount, gl.UNSIGNED_INT, 0);
    }
    if (P.spray > 0) {
      shade(PR.spray, 0.55 * Math.pow(131072 / P.sppts, 0.5)).setAll({ uR: [P.spspeed, P.spspread, P.spgrav, P.splife], uR2: [P.spburst, kicked ? S.kAge : -1, 1 + P.spkickpow, Math.abs(S.kid || 0) % 100000],
        uR3: [P.spcrest, P.spray * (SND.on ? 0.35 + P.svspray * SND.level * 4 : 1), P.spwind, 0] });
      gl.drawArrays(gl.POINTS, 0, Math.round(P.sppts));
    }
    const cols = Math.round(P.scount);
    if (cols > 0 && P.sheight > 0) {
      const breath = (P.pkrclock === 'land' ? S.mClock : S.fClock) * 0.6 * P.pkrrate, mix = S.seedB ? ease('smooth', S.morphT / P.kmorph) : 0;
      const c = shade(PR.spikes, P.sbright * 0.05 * Math.pow(524288 / P.spts, 0.6)).setAll({ uS: { i: cols }, uSA: [P.sheight, P.swidth, P.sedge, P.sedgeh], uSB: [P.sback, P.svar, P.sfall, P.sfade], uSC: [P.staper, 1, P.sbreath, P.sjag],
        uSE: [crest, P.screst, P.slit === 'on' ? 1 : 0, P.scolamt], uSF2: [P.sflashhalo, P.sbetween === 'hidden' && (P.sflash > 0 || P.sflashkick > 0) ? 1 : 0, P.sfoot, 0], uCF: [P.scf, P.scflen, way('scfdir'), S.colC] });
      const put = (seed, m) => { if (m > 0.002) { c.setAll({ uSeed: seed, uSD: [breath, 1 + P.kspike * eL, P.sedgew, m] }); gl.drawArrays(gl.POINTS, 0, Math.round(P.spts)); } };
      if (S.seedB && S.oldSpike != null && S.oldSpike !== S.seedB[3]) { put(S.oldSpike, 1 - mix); put(S.seedB[3], mix); } else put((S.seedB || S.seedA)[3], 1);
    }
    if (P.airhaze > 0.001) {                                         // the lit haze
      PR.air.use().setAll({ uInvVP: inv4(vp), uCam: eye, uExt: EXT, uRes: [W, H], uH: { tex: T.hA.tex }, uL: [...ldir, 0], uAir: [P.airhaze, P.airground, P.airhug, P.airg], uAir2: [P.airkey, P.aircol, P.sheight * 0.35, Math.floor(f.t * 60 + 1e-4) % 1000],
        uFm: same.uFm, uSh, uCB: same.uCB, uCLi: { v4: CF.u.subarray(0, 32) }, uCLp: col });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND); gl.bindVertexArray(null);

    /* ---- bloom, and the finish */
    const bw = Math.max(1, W >> 2), bh = Math.max(1, H >> 2), bA = tg('bA', bw, bh), bB = tg('bB', bw, bh);
    draw(gl, PR.down, bA, { uT: { tex: scene.tex }, uTexel: [1 / bw, 1 / bh], uThr: [P.bthresh, P.glowstyle === 'natural' ? 1 : 0] });
    for (let k = 1; k <= 2; k++) {
      const r = k * Math.max(0.6, unit);
      draw(gl, PR.blur, bB, { uT: { tex: bA.tex }, uRes: [bw, bh], uDir: [r / bw, 0] });
      draw(gl, PR.blur, bA, { uT: { tex: bB.tex }, uRes: [bw, bh], uDir: [0, r / bh] });
    }
    const film = P.fgrainmove === 'still' ? 0 : P.fgrainmove === 'land' ? S.mClock : P.fgrainmove === 'steady' ? S.fClock : f.t, u = f.unit;
    draw(gl, PR.final, out, {
      uScene: { tex: scene.tex }, uBloom: { tex: bA.tex }, uRes: [out.w, out.h], uT: [P.fexp * (1 + P.kflash * env), Math.min(0.9, P.fblack), P.fgamma, P.fbloom],
      uG: [P.fspeck, P.fvig, P.fgrainmove === 'still' ? 7 : Math.abs(Math.floor(film * (P.fgrainmove === 'frame' ? 60 : 30) + 1e-4)) % 1000, P.ground === 'clear' ? 1 : 0],
      uLn: [P.flens, P.frefr * (1 + P.krefr * env), P.frefrrad, P.frefrdisp], uAb: [P.fweave * u, film * 3, P.tonecurve === 'filmic' ? 1 : 0, P.fmono === 'mono' ? 1 : 0],
      uLk: [P.fleakbase + P.fleak * env, P.fleakang, 0, 0], uSt: [P.stripes, P.stperiod, P.moire, P.stbend], uSt2: [P.stpatch, P.stspeed, film, u], uLeakC: hexRGB(P.fleakCol), uBg: hexRGB(P.bg),
    });
  }
  return {
    render, ask: (what, s) => S.asked.push([what, typeof s === 'number' ? s : 1]),
    dispose() { for (const k in T) T[k].dispose(); gl.deleteTexture(SND.tex); gl.deleteVertexArray(vao); gl.deleteBuffer(lineBuf); for (const k in PR) gl.deleteProgram(PR[k].p); },
  };
}

export default {
  kind: 'spectrogram', name: 'Spectrogram',
  startFx: () => [['grain', { amt: 0.35, dark: 0.3 }]],
  create(host) {
    const E = engine(host);
    let grab = null;
    return {
      tabs: TABS, presets: PRESETS, keep: ['pres', 'lres', 'fscale', 'stkpts', 'spts', 'sppts', 'ssrc', 'skick', 'skvel', 'sauto'],
      heavyKeys: ['son', 'form', 'sdir', 'shist', 'snow', 'ldepth', 'lres', 'seed'],
      actions: [
        ['kick', 'Kick', (s) => E.ask('kick', s)],
        ['newland', 'New land', () => host.set('seed', 1 + Math.floor(hash(Math.round(+host.values.seed || 1), 31) * 998))],
        ['cut', 'Camera cut', () => E.ask('cut')], ['home', 'Back to the view', () => E.ask('home')],
      ],
      pointer(e) {
        if (!e || !e.buttons || e.x == null) { grab = null; return; }
        if (grab) {
          const v = host.values, w = ((+v.cyaw - (e.x - grab[0]) * 200 + 180) % 360 + 360) % 360 - 180;
          host.set('cyaw', Math.round(w * 10) / 10); host.set('cpitch', Math.max(-5, Math.min(80, Math.round((+v.cpitch + (e.y - grab[1]) * 120) * 10) / 10)));
        }
        grab = [e.x, e.y];
      },
      render: (out, f) => E.render(out, f),
      dispose: () => E.dispose(),
    };
  },
};
