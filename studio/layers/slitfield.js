/* Slitfield: the gallery's Slitfield as a layer (from experiments/slitfield): the frame cut into slits, each a stack of soft steps
   that drift, live and die; lights that flare, run, chase, ripple or wipe through them; warps, optics and a glass orb over it all.
   [studio]: GLSL 3; every chance is drawn from Variation, and after a jump of the clock the field is made again from it and the last
   seconds are run first, so a moment always comes up the same (played into from further back, the steps lie differently);
   Follows tempo reads the studio's tempo; the pointer works in Interact mode; Ground can be see-through. Left out: its own grain
   (there is a Grain effect) and the image / webcam source. */
import { program, draw, target, bindTarget } from '../core/gl.js';
import { watch } from './util.js';

const HEAD = '#version 300 es\nprecision highp float;\n';
const VS_BAND = '#version 300 es' + `
in vec2 aPos; in vec2 aUV; in vec3 aColA; in vec3 aColB; in vec4 aP;
out vec2 vUV; out vec3 vA; out vec3 vB; out vec4 vP;
void main(){ vUV=aUV; vA=aColA; vB=aColB; vP=aP; gl_Position=vec4(aPos,0.,1.); }`;
const FS_BAND = HEAD + `out vec4 oCol;
in vec2 vUV; in vec3 vA; in vec3 vB; in vec4 vP;   // P: intensity, softY, softX, kind (0 step, 1 glow, 2 shadow)
uniform float uOccl, uCapR, uCapBlur;
void main(){
  float sy=max(vP.y,.002), sx=max(vP.z,.002);
  float fy=smoothstep(0.,sy,vUV.y)*smoothstep(0.,sy,1.-vUV.y), fx=smoothstep(0.,sx,vUV.x)*smoothstep(0.,sx,1.-vUV.x);
  float k=vP.w; vec3 c=mix(vA,vB,vUV.y)*vP.x;
  if(k>.001 && k<.5){   // capsule: k encodes the step's width/height ratio
    float ratio=tan(k/.49*1.5707); vec2 p=(vUV-.5)*vec2(ratio,1.); vec2 h=vec2(ratio*.5,.5);
    float r=min(h.x,h.y)*uCapR; vec2 q=abs(p)-h+r; float d=length(max(q,0.))+min(max(q.x,q.y),0.)-r;
    float feather=max(uCapBlur*min(h.x,h.y)*1.6, .01);
    float a=1.-smoothstep(-feather,0.,d); a*=a;
    oCol=vec4(c*a, uOccl*a); return;
  }
  if(k>1.5){ oCol=vec4(0.,0.,0.,vP.x*fy*fx); return; }                 // shadow: covers what is behind
  if(k>.5){ vec2 d=(vUV-.5)*2.; float r=length(d*vec2(.6,1.)); fy=exp(-r*r*3.)*(1.-smoothstep(.6,1.,abs(d.x))); oCol=vec4(c*fy,0.); return; }  // glow: additive
  oCol=vec4(c*fy*fx, uOccl*fy*fx);                                       // step: premultiplied over (additive when occlusion is 0)
}`;
const FS_TRAIL = HEAD + `in vec2 vUv; out vec4 oCol; uniform sampler2D uNew, uPrev; uniform float uFb; uniform vec2 uShift;
void main(){ oCol=vec4(max(texture(uNew,vUv).rgb, texture(uPrev,vUv+uShift).rgb*uFb),1.); }`;
const FS_COPY = HEAD + 'in vec2 vUv; out vec4 oCol; uniform sampler2D uSrc; void main(){ oCol=vec4(texture(uSrc,vUv).rgb,1.); }';
const FS_POST = HEAD + `in vec2 vUv; out vec4 oCol;
uniform sampler2D uTex; uniform vec2 uRes; uniform float uChroma, uVignette, uExposure, uHot; uniform vec2 uChromaDir;
uniform float uOrb, uOrbIor, uOrbDisp, uOrbRim, uOrbGrid, uOrbGap, uOrbR, uHide, uNumOrbs;
uniform vec4 uOrbs[16];
uniform float uPrism, uBloom, uBloomThr, uBloomR; uniform vec2 uPrismDir;
uniform float uGmap, uGmapScale, uGmapPos, uGmapDark, uGmapHue, uHue, uSat; uniform vec4 uRamp[7];
uniform float uArch, uNSlits; uniform vec4 uSlits[64];
uniform float uBarrel, uTurb, uTurbScale, uTurbT, uKal, uKRot, uTile, uTileRot, uTW, uHead, uSmear, uSmearThr, uOrientId;
uniform sampler2D uHist; uniform float uSee;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); float a=hash(i), b=hash(i+vec2(1.,0.)), c=hash(i+vec2(0.,1.)), d=hash(i+vec2(1.,1.)); return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
vec2 fbm2(vec2 p){ vec2 o=vec2(0.); float a=.5; for(int i=0;i<3;i++){ o+=a*(vec2(vn(p),vn(p+vec2(31.7,17.3)))-.5); p=p*2.1+vec2(5.2,1.3); a*=.5; } return o; }
vec2 rot(vec2 p,float a){ float c=cos(a),s=sin(a); return vec2(c*p.x-s*p.y,s*p.x+c*p.y); }
// past frames: 8×4 atlas of downscaled frames, uHead is the newest slot
vec3 hist(vec2 uv, float delay){
  float idx=mod(uHead-floor(delay*31.)+32.,32.); float col=mod(idx,8.), row=floor(idx/8.);
  vec2 a=(vec2(col,row)+clamp(uv,.002,.998))/vec2(8.,4.); return texture(uHist,a).rgb;
}
// direction along the slit at this point (for smear)
vec2 alongSlit(vec2 uv, float aspect){
  if(uOrientId<.5) return vec2(0.,1.); if(uOrientId<1.5) return vec2(1.,0.);
  vec2 d=(uv-.5)*vec2(aspect,1.); d=normalize(d+vec2(1e-5)); if(uOrientId<2.5) return d/vec2(aspect,1.); return vec2(-d.y,d.x)/vec2(aspect,1.);
}

vec3 ramp(float t){ t=fract(t+uHue)*7.; int i=int(floor(t)); float f=smoothstep(0.,1.,fract(t)); vec3 a=uRamp[0].rgb, b=uRamp[1].rgb;
  for(int k=0;k<7;k++){ if(k==i){ a=uRamp[k].rgb; b=k==6?uRamp[0].rgb:uRamp[k+1].rgb; } }
  if(i==6) b=uRamp[0].rgb;
  vec3 c=mix(a,b,f); float l=dot(c,vec3(.3,.59,.11)); return mix(vec3(l),c,uSat); }
vec3 gmap(vec3 c){ if(uGmap<=0.) return c; float l=dot(c,vec3(.3,.59,.11));
  float i=.596*c.r-.274*c.g-.322*c.b, q=.211*c.r-.523*c.g+.312*c.b; float chroma=length(vec2(i,q));
  float hue=sin(atan(q,i))*.5*smoothstep(.0,.12,chroma/max(l,.02));   // the shape's own hue as a map offset; grey and near-black pixels get none
  vec3 g=ramp(l*uGmapScale+uGmapPos+hue*uGmapHue)*smoothstep(0.,.05+uGmapDark*.2,l); return mix(c,g*(.5+.5*min(l*1.4,1.)),uGmap); }
vec3 raw(vec2 uv){
  if(uTW<=0.) return texture(uTex,uv).rgb;
  float coord = uOrientId<.5 ? uv.x : uOrientId<1.5 ? uv.y : length((uv-.5)*vec2(uRes.x/uRes.y,1.))*1.3;
  return hist(uv, uTW*fract(coord));
}
vec3 tapM(vec2 uv){ return gmap(raw(uv)); }
vec3 tap(vec2 uv){ vec2 ca=uChromaDir*uChroma; if(uChroma<=0.) return tapM(uv); return vec3(tapM(uv+ca).r, tapM(uv).g, tapM(uv-ca).b); }
vec3 spectrum(float t){ return clamp(vec3(1.5-abs(t*4.-1.), 1.5-abs(t*4.-2.), 1.5-abs(t*4.-3.)),0.,1.); }
vec3 look(vec2 uv){
  if(uPrism<=0.) return tap(uv);
  vec3 acc=vec3(0.), wsum=vec3(0.);
  for(int i=0;i<7;i++){ float t=float(i)/6.; vec3 w=spectrum(t); acc+=tap(uv+uPrismDir*uPrism*.06*(t-.5))*w; wsum+=w; }
  return acc/max(wsum,vec3(.001));
}
vec2 warp(vec2 uv, float aspect){
  vec2 c=vec2(.5); vec2 d=(uv-c)*vec2(aspect,1.);
  if(uBarrel!=0.){ float r2=dot(d,d); d*=1.+uBarrel*.8*(r2-.3); }
  if(uTurb>0.) d+=fbm2(d*uTurbScale+vec2(uTurbT*.7,uTurbT*.4))*uTurb*.35;
  if(uKal>1.5){ float seg=6.28318/uKal; float a=atan(d.y,d.x)-uKRot; float r=length(d); a=mod(a,seg); if(a>seg*.5) a=seg-a; a+=uKRot; d=vec2(cos(a),sin(a))*r; }
  if(uTile>1.001){ d=rot(d,uTileRot)*uTile; d=abs(fract(d*.5+.5)*2.-1.)*2.-1.; d=rot(d,-uTileRot)*.5; }   // mirror-repeat, seamless
  uv=d/vec2(aspect,1.)+c;
  if(uArch>0. && uOrientId<1.5){   // arch: within each slit, push the sample along the slit by a dome profile across its width
    float ax = uOrientId<.5 ? uv.x : uv.y;
    for(int i=0;i<64;i++){ if(float(i)>=uNSlits) break; vec2 sl=uSlits[i].xy;
      if(ax>=sl.x && ax<sl.x+sl.y){ float t=(ax-sl.x)/sl.y*2.-1.; float hw = uOrientId<.5 ? sl.y*aspect*.5 : sl.y/aspect*.5;
        float shift=uArch*hw*(1.-sqrt(max(0.,1.-t*t))); if(uOrientId<.5) uv.y+=shift; else uv.x+=shift; break; } }
  }
  return uv;
}
vec3 smeared(vec2 uv, float aspect){
  vec3 c=look(uv); if(uSmear<=0.) return c;
  vec2 dir=alongSlit(uv,aspect)*uSmear*.35; vec3 best=c; float bl=dot(c,vec3(.3,.59,.11));
  for(int i=1;i<=14;i++){ vec3 s=look(uv-dir*float(i)/14.); float l=dot(s,vec3(.3,.59,.11)); if(l>uSmearThr && l>bl){ best=s; bl=l; } }
  return best;
}
void main(){
  float aspect=uRes.x/uRes.y;
  vec2 wuv=warp(vUv,aspect);
  vec3 c=smeared(wuv,aspect)*(1.-uHide*uOrb);
  if(uOrb>0.){
    vec2 q=vec2(0.); float R=uOrbR; bool inside=false;
    if(uOrbGrid>.5){ float cell=uOrbR*(2.+uOrbGap); vec2 w=vUv*vec2(aspect,1.); q=w-(floor(w/cell)+.5)*cell; inside=length(q)<R; }
    else { for(int i=0;i<16;i++){ if(float(i)>=uNumOrbs) break; vec2 qq=(vUv-uOrbs[i].xy)*vec2(aspect,1.); if(length(qq)<uOrbs[i].z){ q=qq; R=uOrbs[i].z; inside=true; break; } } }
    if(inside){
      float d=length(q)/R; float z=sqrt(max(0.,1.-d*d)); vec2 dir=q/max(length(q),1e-5);
      float base=(1.-z)*R*uOrbIor; vec2 asp=vec2(aspect,1.);
      vec3 r=vec3(look(wuv-dir*base*(1.-uOrbDisp*.35)/asp).r, look(wuv-dir*base/asp).g, look(wuv-dir*base*(1.+uOrbDisp*.35)/asp).b);
      float fres=pow(1.-z,3.);
      vec3 refl=look(wuv+dir*(1.-z)*R*1.4/asp);
      vec3 fringe=vec3(.55,.75,1.)*pow(1.-z,6.)*uOrbDisp*.6;
      vec3 o=mix(r,refl,fres*uOrbRim)+fringe*uOrbRim;
      c=mix(c,o,uOrb*(1.-smoothstep(.985,1.,d)));
    }
  }
  if(uBloom>0.){
    vec3 b=vec3(0.);
    vec2 P[12]; P[0]=vec2(-.33,-.94);P[1]=vec2(.85,-.52);P[2]=vec2(-.6,.8);P[3]=vec2(.2,.98);P[4]=vec2(-.95,-.3);P[5]=vec2(.5,.3);
    P[6]=vec2(-.15,.45);P[7]=vec2(.65,-.1);P[8]=vec2(-.7,-.6);P[9]=vec2(.1,-.4);P[10]=vec2(-.4,.15);P[11]=vec2(.9,.7);
    for(int i=0;i<12;i++){ b+=max(tap(wuv+P[i]*uBloomR*vec2(1./aspect,1.))-uBloomThr,0.); }
    c+=b/12.*uBloom*2.5;
  }
  c*=uExposure;
  float l=dot(c,vec3(.3,.59,.11));
  c=mix(c,vec3(1.,.97,.9)*l,smoothstep(1.-uHot*.9,1.4,l));
  c*=1.-uVignette*smoothstep(.35,.95,distance(vUv,vec2(.5)));
  c=c/(1.+c*.2);
  c=pow(max(c,0.),vec3(1./1.05));
  oCol=vec4(c,uSee>.5?clamp(max(c.r,max(c.g,c.b)),0.,1.):1.);
}`;

const SPEC = [
  ['Slits', [
    ['cols',     'Count',           3,   40,  1,    7,   'How many slits the frame is cut into. Re-cuts the layout.'],
    ['widthVar', 'Width variation', 0,   1,   .01,  .8,  'Zero gives equal slits; one gives a mix of very narrow and very wide ones. Re-cuts the layout.'],
    ['subdiv',   'Subdivision',     0,   1,   .01,  .25, 'Chance that a slit is split into two to four sub-slits, each with its own steps — the thin slivers inside wide columns. Re-cuts the layout.'],
    ['slitMove', 'Slit motion',     0,   1,   .01,  0,   'Amount of slit movement, in the style chosen under Modes › Slit motion. Steps stretch and travel with their slit.'],
    ['slitRate', 'Slit motion rate',.02, 3,   .01,  .3,  'Speed of the slit motion. Snaps to beat divisions when Sync is on.'],
    ['eqMax',    'Extent reach',    .05, 1,   .01,  .7,  'Equalizer extents: how far a slit can grow from the middle, as a fraction of the half-frame.'],
    ['eqRate',   'Extent rate',     .1,  8,   .05,  1.5, 'How often each slit picks a new random height. Snaps to beat divisions when Sync is on.'],
    ['eqEase',   'Extent ease',     0,   1,   .01,  .5,  'Zero snaps to the new height instantly; one drifts there slowly.'],
    ['litShare', 'Lit share',       0,   1,   .01,  .5,  'Fraction of slits that are lit at any moment. Unlit slits fall to the "Unlit glow" level.'],
    ['breath',   'Breathing',       0,   3,   .05,  .6,  'How fast slits fade between lit and unlit. Zero freezes the current arrangement.'],
    ['edgeX',    'Edge softness',   0,   .5,  .005, .04, 'Feather across each step\'s width, as a fraction of the slit width.'],
    ['ambient',  'Unlit glow',      0,   .5,  .005, .06, 'Brightness of steps inside an unlit slit.'],
  ]],
  ['Steps', [
    ['density',  'Steps per slit',  1,   60,  1,    26,  'Target number of live steps in each slit. Slits top themselves up as steps die.'],
    ['hMin',     'Min height',      .003,.3,  .001, .005,'Thinnest step, as a fraction of the frame.'],
    ['hMax',     'Max height',      .01, .8,  .005, .16, 'Tallest step. A quarter of steps roll a bonus and go taller than this.'],
    ['softY',    'Edge softness',   0,   1,   .01,  .35, 'Feather on the top and bottom edge of every step.'],
    ['life',     'Lifetime',        .3,  12,  .1,   4,   'Seconds a step lives, before its own ±50% variation.'],
    ['attack',   'Attack',          .02, 1,   .01,  .35, 'How much of the lifetime a step spends fading in.'],
    ['release',  'Release',         .02, 1,   .01,  .55, 'How much of the lifetime a step spends fading out.'],
    ['arch',     'Arch',            0,   1.5, .01,  0,   'Bends every band in a slit into a dome: the slit\'s edges lag its centre by this fraction of half the slit width. One gives perfect semicircles, so a stream of soft bands becomes nested arches.'],
    ['capR',     'Cap roundness',   0,   1,   .01,  1,   'Capsule shape: how round the ends are. One is a full semicircle (radius = half the slit width); zero is square.'],
    ['capBlur',  'Capsule blur',    0,   1,   .01,  .5,  'Capsule shape: how far the colour fades inward from the edge. One blurs almost to the core.'],
    ['occl',     'Occlusion',       0,   1,   .01,  0,   'Steps get a depth order. Zero: they add light where they overlap. One: the front step covers what is behind it.'],
    ['shadow',   'Cast shadow',     0,   1,   .01,  .5,  'With occlusion on, a step drops a soft shadow onto the steps behind it.'],
  ]],
  ['Motion', [
    ['speed',    'Drift speed',     0,   3,   .01,  .08, 'Speed of steps along the slit, in frame heights per second.'],
    ['bias',     'Direction',      -1,   1,   .05,  .2,  'Push every step one way (negative) or the other (positive) on top of its own motion.'],
    ['coherence','Slit coherence',  0,   1,   .01,  .7,  'Zero: every step drifts its own way. One: all steps in a slit stream together in that slit\'s direction.'],
    ['wobble',   'Wobble',          0,   1,   .01,  .15, 'A slow sine on each step\'s position, with its own rate and phase.'],
  ]],
  ['Light', [
    ['intensity','Intensity',       0,   3,   .05,  .9,  'Overall brightness of every step.'],
    ['flare',    'Flare chance',    0,   1,   .01,  .18, 'Probability that a step is a light (Flare and Propagate modes).'],
    ['maxLights','Lights at once',  0,   60,  1,    8,   'Cap on simultaneous lights: flaring steps, running slits, chasers or wiping slits, depending on the mode.'],
    ['lightSpd', 'Light speed',     .25, 12,  .05,  1,   'Time multiplier for lights: envelope speed for flares, hop rate for runners and chasers, sweep speed for wipes. Snaps to beat divisions when Sync is on.'],
    ['afterglow','Afterglow',       0,   8,   .05,  1.8, 'Seconds a light lingers in its own colour after the white flash, before releasing.'],
    ['propSpd',  'Propagation',     .1,  6,   .05,  1.2, 'Propagate mode: how fast a flash ripples to neighbouring steps, in frame heights per second.'],
    ['hot',      'Burn-out',        0,   1,   .01,  .5,  'How readily the brightest pixels clip to warm white.'],
    ['glow',     'Glow',            0,   2,   .05,  .5,  'Soft halo drawn behind each step in a lit slit.'],
    ['glowSize', 'Glow size',       1,   6,   .1,   2.4, 'Halo height relative to the step height.'],
  ]],
  ['Cursor', [
    ['curRadius','Reach',           .02, .6,  .01,  .14, 'Radius of the cursor\'s influence, as a fraction of the frame.'],
    ['curLight', 'Light',           0,   3,   .05,  1.2, 'How much the slit under the cursor lights up, and how much nearby steps brighten.'],
    ['curPull',  'Force',           0,   3,   .05,  .8,  'Strength of the cursor\'s effect on step motion — pull, push or braking, depending on the cursor mode.'],
  ]],
  ['Colour', [
    ['hue',      'Hue shift',       0,   1,   .005, 0,   'Rotates the whole palette (navy · blue · teal · cream · salmon · rose · lavender).'],
    ['hueSpread','Hue spread',      0,   .5,  .01,  .12, 'How far each step\'s hue may wander from its slit\'s base hue. Applies to steps as they are created.'],
    ['sat',      'Saturation',      0,   1.6, .01,  1.1, 'Below one drains colour toward grey; above one exaggerates it.'],
    ['exposure', 'Exposure',        .2,  3,   .02,  1.2, 'Final brightness multiplier before tone-mapping.'],
    ['gmap',     'Gradient map',    0,   1,   .01,  0,   'Re-colours the picture by its brightness through the palette, like a gradient map on a greyscale render. Soft shapes turn into nested colour bands; overlaps land on new stops.'],
    ['gmapScale','Map repeats',     .25, 4,   .05,  1,   'How many times the palette repeats across the brightness range. Higher gives more, thinner bands inside each shape.'],
    ['gmapFlow', 'Map flow',       -1,   1,   .01,  .06, 'Scrolls the map through the shapes over time, so colour moves through the pills without the pills moving. Negative flows the other way.'],
    ['gmapOff',  'Map offset',      0,   1,   .005, 0,   'Where on the palette black starts. Oscillate for a slow colour tide.'],
    ['gmapHue',  'Map by hue',      0,   1,   .01,  .5,  'Each shape\'s own hue shifts where it lands on the map, so pills differ from each other instead of all sharing one ramp.'],
    ['gmapDark', 'Map floor',       0,   1,   .01,  .7,  'How much the darkest brightness stays black rather than taking the palette\'s first colour.'],
  ]],
  ['Orb', [
    ['orb',      'Glass orb',       0,   1,   .01,  1,   'Opacity of the glass over the picture. Zero removes it.'],
    ['orbSize',  'Size',            .05, .6,  .005, .22, 'Radius of the orb(s), as a fraction of the frame height.'],
    ['orbIor',   'Refraction',      0,   1.5, .01,  .55, 'How strongly the sphere bends the picture behind it.'],
    ['orbDisp',  'Dispersion',      0,   1,   .01,  .35, 'Red, green and blue refract by different amounts, splitting colour toward the rim like a prism.'],
    ['orbRim',   'Reflection',      0,   1,   .01,  .5,  'How much the surface mirrors its surroundings toward the edge.'],
    ['orbGap',   'Grid gap',        0,   1,   .01,  .15, 'Space between orbs in grid mode, as a fraction of the radius.'],
    ['orbDrift', 'Drift',           0,   1,   .01,  .15, 'Single mode: how fast the orb floats. Physics mode: how lively the orbs are.'],
    ['orbCount', 'Orb count',       1,   16,  1,    5,   'Physics mode: how many orbs bounce around. Drag one to throw it.'],
  ]],
  ['Warp', [
    ['barrel',   'Lens',           -1,   1,   .01,  0,   'Barrel (positive) or pincushion (negative) lens distortion about the centre.'],
    ['turb',     'Turbulence',      0,   1,   .01,  0,   'Noise displacement of the whole picture — hot air, water, wobble. Oscillate the phase for a heat haze.'],
    ['turbScale','Turbulence scale',.5,  12,  .1,   3,   'Size of the turbulence cells: low is broad swells, high is fine shimmer.'],
    ['turbSpeed','Turbulence drift',0,   3,   .01,  .4,  'How fast the turbulence pattern moves.'],
    ['kaleido',  'Kaleidoscope',    1,   12,  1,    1,   'Number of mirrored segments about the centre. 1 is off, 2 is a single mirror, 6 and up are the classic kaleidoscope. Pairs well with Radial and Rings.'],
    ['kRot',     'Kaleido angle',   0,   360, 1,    0,   'Rotation of the mirror axes, in degrees. Oscillate it to spin the kaleidoscope.'],
    ['tile',     'Tile',            1,   4,   .05,  1,   'Zoom-repeat: the frame is scaled down and mirror-tiled across the viewport. 1 is off.'],
    ['tileRot',  'Tile angle',      0,   360, 1,    0,   'Rotation of the tiling grid, in degrees.'],
    ['timeWarp', 'Time warp',       0,   1,   .01,  0,   'Slit-scan in time: each position across the slits is drawn from a different past frame, shearing motion through time. One spans about half a second.'],
    ['smear',    'Pixel smear',     0,   1,   .01,  0,   'Bright pixels streak along the slit, the way sorted pixels drag in datamoshed video. Length of the streak.'],
    ['smearThr', 'Smear threshold', 0,   1,   .01,  .55, 'Only pixels brighter than this start a streak.'],
  ]],
  ['Optics', [
    ['prism',    'Prism',           0,   1,   .01,  0,   'A wedge across the whole frame smears the picture into a spectrum along the prism angle.'],
    ['prismAng', 'Prism angle',     0,   360, 1,    90,  'Direction of the spectral smear, in degrees.'],
    ['bloom',    'Bloom',           0,   2,   .05,  0,   'Light above the threshold bleeds outward.'],
    ['bloomThr', 'Bloom threshold', 0,   1.5, .01,  .6,  'Only pixels brighter than this bloom.'],
    ['bloomR',   'Bloom radius',    .005,.15, .005, .04, 'How far the bloom spreads, as a fraction of the frame.'],
    ['feedback', 'Feedback',        0,   .98, .01,  0,   'A fraction of the previous frame is kept, so light smears into trails. Near one, everything burns in.'],
    ['fbDrift',  'Feedback drift',  -1,  1,   .01,  0,   'The kept frame slides along the slits a little each frame, dragging trails with it.'],
  ]],
  ['Film', [
    ['chroma',   'Chroma split',    0,   .02, .0005,.0025,'Offset between the red and blue channels, across the bands.'],
    ['vignette', 'Vignette',        0,   1,   .01,  .45, 'Darkening toward the corners.'],
  ]],
];
const MODES = {
  layout: ['Layout', [['free','Free','Steps overlap freely.'],['stacked','Stacked','Steps push each other apart so none overlap; gaps are allowed.'],['packed','Packed','Steps sit edge to edge as one continuous stack that scrolls; a dying step is replaced in its slot.']]],
  lifem: ['Life', [['cycle','Cycling','Steps are born, fade, die and are replaced on their own clocks.'],['persist','Persistent','Slits and steps are created once and never die. Only the lighting changes.']]],
  light: ['Lights', [['flare','Flare','Lights are steps that surge to white at the peak of their envelope, anywhere in the frame.'],
                     ['runner','Runner','One light per slit climbs or falls through the stack one step at a time, at the slit\'s own pace and direction.'],
                     ['chase','Chase','Lights jump sideways from slit to slit, flashing the step nearest their height on each landing.'],
                     ['propagate','Propagate','Flares as usual, but each flash ripples outward to the steps above and below it — and faintly into the neighbouring slits — at the propagation speed.'],
                     ['wipe','Wipe','A slit lights all its steps in one sweep, end to end, then hands over to another slit.']]],
  cursor: ['Cursor', [['lamp','Lamp','The cursor is a light: it lights the slit it hovers and pulls nearby steps toward its height. Click for a burst.'],['repel','Repel','Pushes steps away from its height and dims the hovered slit. Click to scatter.'],['freeze','Freeze','Steps within reach slow to a stop and hold their light. Click to release.'],['ignite','Ignite','Every step the cursor sweeps across becomes a light. Click to ignite the whole slit.']]],
  orient: ['Orientation', [['v','Vertical','Slits are columns, steps are horizontal bands.'],['h','Horizontal','The whole system turned 90°: slits are rows, steps are vertical bands.'],['r','Radial','Slits are sectors around the centre and steps are rings. Drift moves steps in and out; slit motion Slide spins the whole wheel.'],['c','Rings','Slits are concentric rings and steps are arcs travelling around them. Drift orbits the steps; slit motion Slide pushes the rings outward.']]],
  shape: ['Shape', [['rect','Rectangle','Steps are sharp-cornered bands.'],['capsule','Capsule','Steps are pills: rounded ends and a soft, blurred body — scrolling gradient capsules.']]],
  extent: ['Extent', [['full','Full','Slits span the whole frame.'],['eq','Equalizer','Each slit grows from the middle up and down to its own random heights, re-rolled on the extent rate — like a bouncing spectrum display.'],['eqm','Equalizer, mirrored','As Equalizer, but each slit’s upper and lower halves are the same height.']]],
  smove: ['Slit motion', [['breathe','Breathe','Each slit swells and shrinks on its own slow sine; neighbours make room.'],
                          ['wave','Wave','A width wave travels across the slits, so a bulge rolls through the field.'],
                          ['slide','Slide','The whole layout scrolls sideways and wraps around the edge (spins, in radial).'],
                          ['shuffle','Shuffle','Every beat or so two slits swap places, easing past each other.'],
                          ['jitter','Jitter','Widths are re-rolled at random on each period and eased toward, sample-and-hold style.']]],
  orbm: ['Orb', [['single','Single','One glass orb floating slowly around the frame.'],['grid','Grid','A fixed lattice of orbs tiling the whole viewport. No drift.'],['physics','Physics','Orbs bounce off the walls and each other, keep clear of the cursor, and can be grabbed and thrown.']]],
  field: ['', [['shown','Field shown','The slits are visible behind and around the orbs.'],['hidden','Field hidden','The slits are not drawn; the orbs still refract and reflect them.']]],
};
const PRESETS = [
  ['Reference', {}, 41.2],
  ['Arches',    {orb:0, lifem_mode:'persist', arch:1, cols:10, widthVar:.6, subdiv:.2, litShare:.8, breath:.25, ambient:.15, edgeX:0, density:8, hMin:.05, hMax:.32, softY:1, speed:.09, bias:.8, coherence:1, wobble:.03, intensity:.85, flare:.08, maxLights:4, lightSpd:.4, afterglow:4, hot:0, glow:.3, glowSize:1.5, hue:.5, hueSpread:.45, sat:1.4, exposure:1, gmap:1, gmapScale:1.25, gmapFlow:.04, gmapHue:.6, gmapDark:.75, feedback:.4, fbDrift:-.1, bloom:.25, bloomThr:.55, bloomR:.06, chroma:.002, vignette:.45}, 12.5],
  ['Glass',     {orb:1, turb:.25, turbScale:2, turbSpeed:.3, orbm_mode:'single', orbSize:.32, orbIor:.8, orbDisp:.6, orbRim:.7, orbDrift:.1, cols:5, widthVar:.5, subdiv:0, litShare:.8, breath:.2, density:8, hMin:.05, hMax:.5, softY:1, life:9, attack:.8, release:.9, speed:.03, bias:.1, coherence:.9, wobble:.05, intensity:.9, flare:.1, maxLights:3, lightSpd:.5, afterglow:4, hot:.3, glow:1.2, glowSize:3.5, sat:.8, exposure:1.3, chroma:.001, vignette:.55}, 12.5],
  ['Neon rain', {orb:0, smear:.5, smearThr:.6, cols:18, widthVar:.9, litShare:.6, breath:1, density:18, hMin:.004, hMax:.05, softY:.05, life:2, attack:.05, release:.5, speed:.5, bias:-.9, coherence:.95, wobble:.02, intensity:1.6, flare:.25, maxLights:20, lightSpd:4, hot:.2, glow:.8, glowSize:2, hue:.42, sat:1.5, chroma:.004, vignette:.6, bloom:.8, bloomThr:.7}, 3.3],
  ['Ember',     {orb:0, light_mode:'propagate', cols:11, widthVar:.85, litShare:.4, breath:.5, density:14, hMin:.02, hMax:.2, softY:.5, life:6, attack:.6, release:.3, speed:.05, bias:-.5, coherence:.6, wobble:.2, intensity:1.5, flare:.2, maxLights:4, lightSpd:.7, afterglow:2.5, propSpd:.8, hot:.8, glow:1.4, glowSize:4, hue:.55, sat:1.3, vignette:.7, occl:.6, shadow:.7}, 66.1],
  ['Equalizer', {orb:0, extent_mode:'eq', cols:24, widthVar:.3, subdiv:0, eqMax:.9, eqRate:2, eqEase:.35, layout_mode:'packed', lifem_mode:'persist', density:30, hMin:.004, hMax:.05, softY:.2, speed:.15, coherence:1, light_mode:'wipe', maxLights:8, lightSpd:2, glow:.5, bloom:.6, bloomThr:.7, vignette:.4}, 21.2],
  ['Conveyor',  {orb:0, layout_mode:'packed', lifem_mode:'persist', light_mode:'runner', cols:9, widthVar:.7, litShare:.6, breath:.4, density:30, hMin:.004, hMax:.12, softY:.15, speed:.12, bias:.3, coherence:1, wobble:0, intensity:1, maxLights:6, lightSpd:1, hot:.5, glow:.4, glowSize:2}, 28.9],
  ['Lantern',   {orbm_mode:'grid', field_mode:'hidden', orbSize:.09, orbGap:.1, orbIor:.7, orbDisp:.5, orbRim:.6, lifem_mode:'persist', layout_mode:'stacked', light_mode:'wipe', cols:8, density:18, hMin:.01, hMax:.12, softY:.4, speed:.02, coherence:.8, wobble:.1, breath:.4, litShare:.55, intensity:.9, maxLights:3, lightSpd:.6, glow:.9, glowSize:3}, 55.5],
];

const NO_LFO = new Set(['cols', 'widthVar', 'subdiv', 'orbCount', 'seed']);
const dec = (st) => Math.max(0, -Math.floor(Math.log10(st)));
const DEG = new Set(['kRot', 'tileRot', 'prismAng']), INT = new Set(['cols', 'density', 'maxLights', 'orbCount', 'kaleido']);
const knob = ([k, label, min, max, step, value, tip]) => ({ k, label, min, max, step, value, tip, lfo: !NO_LFO.has(k),
  format: DEG.has(k) ? (v) => Math.round(v) + '°' : INT.has(k) ? (v) => String(Math.round(v)) : (v) => Number(v).toFixed(dec(step)) });
const rows = (name) => SPEC.find((g) => g[0] === name)[1].map(knob);
const mode = (m, label) => ({ k: m + '_mode', type: 'chips', label: label || MODES[m][0], value: MODES[m][1][0][0], options: MODES[m][1].map((o) => [o[0], o[1]]),
  tip: MODES[m][1].map((o) => o[1] + ': ' + o[2]).join(' ') });
const TABS = [
  { id: 'slits', name: 'Slits', groups: [
    { name: 'Layout', rows: [mode('orient'), mode('extent'), mode('smove')].concat(rows('Slits'), [
      { k: 'seed', label: 'Variation', min: 0, max: 100, step: .1, value: 41.2, lfo: false, format: (v) => v.toFixed(1), tip: 'Another number cuts and fills the field differently. The same number always gives the same field.' },
      { type: 'buttons', buttons: [{ label: 'Shuffle', onClick: (p) => p.set('seed', Math.round(Math.random() * 1000) / 10) }] },
    ]) },
  ] },
  { id: 'steps', name: 'Steps', groups: [
    { name: 'Steps', rows: [mode('layout'), mode('lifem'), mode('shape')].concat(rows('Steps')) },
    { name: 'Motion', rows: rows('Motion') },
  ] },
  { id: 'light', name: 'Light', groups: [
    { name: 'Lights', rows: [mode('light'),
      { k: 'sync_mode', type: 'chips', label: 'Follows tempo', value: 'off', options: [['off', 'Off'], ['on', 'On']], tip: 'On: runner, chase and wipe steps, extent and slit motion rates land on beat divisions of the tempo.' }].concat(rows('Light')) },
    { name: 'Colour', rows: rows('Colour').concat([
      { k: 'ground', type: 'chips', label: 'Ground', value: 'own', seg: true, options: [['own', 'Black'], ['clear', 'See-through']], tip: 'See-through: only the light, over what lies under this layer.' }]) },
  ] },
  { id: 'orb', name: 'Orb', groups: [
    { name: 'Glass orb', rows: [mode('orbm', 'Orbs'), mode('field', 'Field')].concat(rows('Orb')) },
  ] },
  { id: 'finish', name: 'Finish', groups: [
    { name: 'Warp', rows: rows('Warp') },
    { name: 'Optics', rows: rows('Optics').concat(rows('Film')) },
  ] },
  { id: 'pointer', name: 'Pointer', groups: [
    { name: 'Cursor', rows: [{ type: 'note', text: 'In Interact mode the pointer lights and pulls the steps under it. Click for a burst.' }, mode('cursor')].concat(rows('Cursor')) },
  ] },
];
const HEAVY = ['cols', 'widthVar', 'subdiv', 'seed'];       // these cut the field again
const RANGE = SPEC.flatMap(([, ps]) => ps.map((p) => p[0]));
const RAMP = [[.05, .13, .26], [.18, .5, .78], [.42, .8, .76], [.97, .92, .84], [.92, .55, .44], [.86, .36, .5], [.56, .56, .86]];
const h1 = x => { x = Math.sin(x * 12.9898) * 43758.5453; return x - Math.floor(x); };
const ease = t => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mulberry = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

export default {
  kind: 'slitfield', name: 'Slitfield',
  create(host) {
    const gl = host.gl, state = host.values;
    const bandP = program(gl, FS_BAND, 'slitfield bands', VS_BAND), trailP = program(gl, FS_TRAIL, 'slitfield trail'), copyP = program(gl, FS_COPY, 'slitfield copy'), postP = program(gl, FS_POST, 'slitfield post');
    const hf = { float: true }, field = target(gl, 4, 4, hf), trail = [target(gl, 4, 4, hf), target(gl, 4, 4, hf)], hist = target(gl, 32, 16, {});   // hist: 8 × 4 small past frames
    const STRIDE = 14, vbo = gl.createBuffer(), vao = gl.createVertexArray(); let verts = new Float32Array(STRIDE * 6 * 4096);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    [['aPos', 2, 0], ['aUV', 2, 8], ['aColA', 3, 16], ['aColB', 3, 28], ['aP', 4, 40]].forEach(([nm, size, off]) => { const l = gl.getAttribLocation(bandP.p, nm); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, STRIDE * 4, off); });
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);

    const P = {};            // the settings this frame, and what follows from them
    let aspect = 16 / 9, orbK = 1, bps = 2, now_ = 0, seed = 41.2, rng = mulberry(1), built = '', n = 0, head = 0, shots = 0;
    const onBeat = (hz) => (P.synced ? bps / Math.pow(2, Math.round(Math.log2(bps / hz))) : hz);
    function tick() {
      for (const k of RANGE) P[k] = state[k];
      for (const m in MODES) P[m] = state[m + '_mode'];
      P.synced = state.sync_mode === 'on'; P.persist = P.lifem === 'persist'; P.H = P.orient === 'h'; P.R = P.orient === 'r'; P.C = P.orient === 'c';
      P.eqRateQ = onBeat(P.eqRate); P.smRate = onBeat(P.slitRate);
      P.hopHz = P.synced ? bps * Math.pow(2, Math.round(Math.log2(P.lightSpd))) : P.lightSpd * 5;   // hops per second
    }
    const rnd = (a, b) => a + (b - a) * rng();
    const pal = (t) => { t = ((t + P.hue) % 1 + 1) % 1 * RAMP.length; const i = Math.floor(t), f = t - i, a = RAMP[i], b = RAMP[(i + 1) % RAMP.length];
      const c = [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
      const l = c[0] * .3 + c[1] * .59 + c[2] * .11; return [lerp(l, c[0], P.sat), lerp(l, c[1], P.sat), lerp(l, c[2], P.sat)]; };
    const cursor = { x: -9, y: -9, sx: -9, sy: -9, active: 0, in: false, grab: null, vx: 0, vy: 0 };
    // ═══════════════ scene model ═══════════════
    class Step {
      constructor(slit, initial, y) {
        this.slit = slit; this.hF = rng() * (rng() < .25 ? rnd(1, 2.2) : 1);
        this.y = y !== undefined ? y : initial ? rnd(-.1, 1.1) : (rng() < .5 ? rnd(-.1, 1.1) : (P.bias * slit.dir > 0 ? -.15 : 1.15));
        this.lifeF = rnd(.5, 1.5); this.age = initial ? rng() * P.life * this.lifeF : 0;
        this.attackF = rnd(.6, 1.4); this.releaseF = rnd(.6, 1.4);
        this.own = (rng() - .5) * 2; this.velF = rnd(.4, 1.6);
        this.wobF = rnd(.3, 1.4); this.wobP = rnd(0, 6.28);
        this.hueA = slit.hueBase + rnd(-1, 1) * P.hueSpread; this.hueB = this.hueA + rnd(-.08, .08) * (1 + P.hueSpread * 4);
        this.peak = rnd(.35, 1); this.flareRoll = rng(); this.prio = rng(); this.softF = rnd(.5, 1.5); this.z = rng();
        this.lit = false; this.forceLight = false; this.t = 0; this.hitT = -1e9; this.hitAmp = 1; this.emitted = false; this.dead = false;
      }
      get h()       { return lerp(P.hMin, P.hMax, Math.min(this.hF, 1)) * Math.max(this.hF, 1); }
      get wantsLight() { return this.forceLight || (this.flareRoll < P.flare && (!P.persist || this.pulse > .08)); }
      get pulse()   { return .5 + .5 * Math.sin(this.t * P.lightSpd * 1.6 + this.wobP * 3); }
      get life()    { return P.life * this.lifeF / (this.lit && P.light === 'flare' ? P.lightSpd : 1) + (this.lit ? P.afterglow * 3 : 0); }
      get attack()  { return P.attack * this.life * this.attackF; }
      get release() { return P.release * this.life * this.releaseF; }
      get softY()   { return P.softY * this.softF; }
      get vy()      { return P.speed * (lerp(this.own, this.slit.dir, P.coherence) + P.bias * .6) * this.velF; }
      update(dt, t) {
        this.t = t; let adt = dt;
        const dx = this.slit.cx - cursor.x, dy = cursor.y - this.y, near = cursor.active > 0 ? Math.exp(-(dx * dx + dy * dy) / (P.curRadius * P.curRadius)) * cursor.active : 0;
        if (P.cursor === 'freeze') adt *= 1 - Math.min(1, near * P.curPull);
        if (!P.persist) { this.age += adt; if (this.age > this.life) { this.dead = true; return; } }
        if (P.layout === 'packed') return;
        let vy = this.vy + Math.sin(t * this.wobF * 2 + this.wobP) * P.wobble * .35;
        if (near > 0) {
          if (P.cursor === 'lamp') vy += dy * P.curPull * near * 2.5;
          else if (P.cursor === 'repel') vy -= Math.sign(dy) * P.curPull * near * .06 / (Math.abs(dy) + .05);
          else if (P.cursor === 'freeze') vy *= 1 - Math.min(1, near * P.curPull);
          else if (P.cursor === 'ignite' && near > .35 && Math.abs(dx) < this.slit.w / 2 + .01) { if (!this.forceLight) this.hit(t, 1); this.forceLight = true; this.ignT = t; }
        }
        if (this.forceLight && this.ignT !== undefined && t - this.ignT > P.afterglow + .6) this.forceLight = false;
        this.y += vy * dt;
        if (P.C) { this.y = ((this.y % 1) + 1) % 1; }
        else if (P.persist) { if (this.y < -.4) this.y += 1.8; else if (this.y > 1.4) this.y -= 1.8; }
        else if (this.y < -.4 || this.y > 1.4) this.dead = true;
      }
      envelope() {
        if (P.persist) return this.peak * (this.lit && P.light === 'flare' ? Math.pow(this.pulse, 2) : 1);
        return sstep(0, this.attack, this.age) * sstep(0, this.release, this.life - this.age) * this.peak;
      }
      hit(t, amp) { this.hitT = t; this.hitAmp = amp; }
    }
    class Slit {
      constructor(x, w, i) {
        this.x0 = x; this.w0 = w; this.x = x; this.w = w; this.i = i;
        this.dir = rng() < .5 ? -1 : 1; this.hueBase = rng(); this.phase = rnd(0, 100); this.mvF = rnd(.5, 1.5);
        this.litv = 0; this.steps = []; this.scroll = 0; this.tx = x; this.tw = w; this.jw = w; this.jSlot = -1;
        this.ext = { up: .5, dn: .5, tu: .5, td: .5, slot: -1, rF: rnd(.6, 1.5) };
        this.run = { dir: rng() < .5 ? -1 : 1, speedF: rnd(.35, 1.5), acc: 0, prio: rng(), cur: null, flipT: rnd(4, 14) };
        this.wipe = { y: -.3, dir: 1, prio: rng(), speedF: rnd(.6, 1.4), rest: 0 };
        this.running = false;
      }
      get cx() { return this.x + this.w / 2; }
      get speedQ() { return P.synced ? Math.pow(2, Math.round(Math.log2(this.run.speedF))) : this.run.speedF; }
      update(dt, t) {
        const n = .5 + .5 * Math.sin(t * .35 * P.breath + this.phase) * .7 + .3 * Math.sin(t * .9 * P.breath + this.phase * 1.7) * .5;
        const target = sstep(1 - P.litShare - .15, 1 - P.litShare + .15, n);
        this.litv = lerp(this.litv, target, 1 - Math.pow(.02, dt));
        for (const s of this.steps) s.update(dt, t);
        const want = Math.round(P.density * lerp(.8, 1.2, .5 + .5 * Math.sin(this.phase)));
        if (P.layout === 'packed') this.updatePacked(dt, want);
        else {
          this.steps = this.steps.filter(s => !s.dead);
          if (P.persist) { while (this.steps.length < want) this.steps.push(new Step(this, true)); if (this.steps.length > want) this.steps.length = want; }
          else { const spawnP = clamp(dt * (want - this.steps.length) * 1.5, 0, 1);
            if (this.steps.length < want && rng() < spawnP) this.steps.push(new Step(this, false));
            while (this.steps.length < want * .4) this.steps.push(new Step(this, false)); }
          if (P.layout === 'stacked') this.separate();
        }
        if (P.extent !== 'full') {
          const e = this.ext, slot = Math.floor(t * P.eqRateQ * e.rF);
          if (e.slot !== slot) { e.slot = slot; e.tu = P.eqMax * .5 * h1(slot * 2.3 + this.i * 5.1 + seed); e.td = P.extent === 'eqm' ? e.tu : P.eqMax * .5 * h1(slot * 4.7 + this.i * 3.3 + seed + 9); if (h1(slot + this.i * 11.3) < .25) { e.tu *= .15; e.td *= .15; } }
          const k = 1 - Math.pow(.001 + P.eqEase * .3, dt * 4);
          e.up = lerp(e.up, e.tu, k); e.dn = lerp(e.dn, e.td, k);
        } else { this.ext.up = this.ext.dn = 1; }
        if (P.light === 'runner' && this.running) this.advance(dt, t);
        if (P.light === 'wipe' && this.running) this.sweep(dt, t);
      }
      sorted() { return this.steps.filter(s => !s.dead).sort((a, b) => a.y - b.y); }
      advance(dt, t) {
        const r = this.run; r.acc += dt * P.hopHz * this.speedQ;
        if ((r.flipT -= dt) < 0) { r.flipT = rnd(4, 14); if (rng() < .5) r.dir = -r.dir; }
        if (r.acc < 1) return;
        const st = this.sorted(); if (!st.length) { r.acc = 0; return; }
        let i = st.indexOf(r.cur); if (i < 0) i = Math.floor(rng() * st.length);
        while (r.acc >= 1) { r.acc -= 1; i = (i + r.dir + st.length) % st.length; }
        r.cur = st[i]; r.cur.hit(t, 1);
      }
      sweep(dt, t) {   // wipe: one pass end to end, then hand over to another slit
        const w = this.wipe;
        if (w.rest > 0) { w.rest -= dt; return; }
        const y0 = w.y; w.y += w.dir * dt * P.hopHz * .12 * w.speedF;
        for (const s of this.steps) if (!s.dead && (s.y - y0) * (s.y - w.y) <= 0) s.hit(t, 1);
        if (w.y > 1.3 || w.y < -.3) { w.dir = -w.dir; w.prio = rng(); w.rest = .4; }
      }
      separate() { const st = this.sorted(); for (let p = 0; p < 2; p++) for (let i = 0; i + 1 < st.length; i++) { const a = st[i], b = st[i + 1], g = (b.y - b.h / 2) - (a.y + a.h / 2); if (g < 0) { a.y += g / 2; b.y -= g / 2; } } }
      updatePacked(dt, want) {
        this.steps = this.steps.map(s => { if (!s.dead) return s; const r = new Step(this, false); r.hF = s.hF; return r; });
        const COVER = 1.7; let total = 0; for (const s of this.steps) total += s.h;
        while (this.steps.length < want || total < COVER) { const s = new Step(this, false); this.steps.push(s); total += s.h; }
        while (this.steps.length > want && total - this.steps[this.steps.length - 1].h > COVER) total -= this.steps.pop().h;
        this.scroll += P.speed * (this.dir * P.coherence + P.bias * .6) * dt;
        let cum = ((this.scroll % total) + total) % total;
        for (const s of this.steps) { let y = cum + s.h / 2; if (y >= total) y -= total; s.y = y - (COVER - 1) / 2; cum += s.h; if (cum >= total) cum -= total; }
      }
    }
    let slits = [], chasers = [];
    function build() {
      rng = mulberry(Math.floor(seed * 1000)); slits = [];
      const ws = []; let sum = 0;
      for (let i = 0; i < P.cols; i++) { const w = lerp(1 - P.widthVar, 1 + P.widthVar * 2.2, rng()); ws.push(w); sum += w; }
      const place = (x0, w, depth) => {   // hierarchy: a slit may split into slivers, each a full slit of its own
        if (depth < 2 && rng() < P.subdiv) { const k = 2 + Math.floor(rng() * 3), parts = []; let ps = 0;
          for (let j = 0; j < k; j++) { const pw = rnd(.3, 1.8); parts.push(pw); ps += pw; }
          let px = x0; parts.forEach(pw => { place(px, w * pw / ps, depth + 1); px += w * pw / ps; }); return; }
        const s = new Slit(x0, w, slits.length); s.litv = rng() < P.litShare ? 1 : 0;
        for (let k = 0; k < P.density; k++) s.steps.push(new Step(s, true)); slits.push(s);
      };
      let x = 0; ws.forEach(w => { place(x / sum, w / sum, 0); x += w; });
      chasers = []; orbs.length = 0;
    }
    let shufT = 0, shufPair = null, slideOff = 0;
    function moveSlits(t, dt) {   // slit motion, several styles; widths are renormalised so slits stay contiguous
      const a = P.slitMove, r = P.smRate;
      if (a <= 0) { for (const s of slits) { s.x = s.x0; s.w = s.w0; } slideOff = 0; return; }
      const m = P.smove;
      if (m === 'breathe' || m === 'wave' || m === 'jitter') {
        if (m === 'jitter') { const slot = Math.floor(t * r); for (const s of slits) if (s.jSlot !== slot) { s.jSlot = slot; s.jw = s.w0 * lerp(1 - a * .8, 1 + a * 1.6, h1(slot * 3.1 + s.i * 7.7 + seed)); } }
        let sum = 0;
        for (const s of slits) {
          if (m === 'breathe') s.w = s.w0 * (1 + a * .7 * Math.sin(t * r * 1.5 * s.mvF + s.phase));
          else if (m === 'wave') s.w = s.w0 * (1 + a * .9 * Math.sin(t * r * 3 - (s.x0 + s.w0 / 2) * 8));
          else s.w = lerp(s.w, s.jw, 1 - Math.pow(.05, dt * Math.max(r, .2) * 2));
          sum += s.w; }
        let x = 0; for (const s of slits) { s.w /= sum; s.x = x; x += s.w; }
      } else if (m === 'slide') {
        slideOff = (slideOff + dt * r * .12 * a) % 1;
        for (const s of slits) { s.w = s.w0; s.x = (s.x0 + slideOff) % 1; }
      } else if (m === 'shuffle') {
        shufT += dt * r;
        if (shufT >= 1 && slits.length > 1) { shufT = 0; const i = Math.floor(rng() * slits.length); let j = Math.floor(rng() * (slits.length - 1)); if (j >= i) j++;
          const A = slits[i], B = slits[j]; [A.x0, B.x0] = [B.x0, A.x0]; [A.w0, B.w0] = [B.w0, A.w0]; }
        const k = 1 - Math.pow(.02, dt * Math.max(r, .3) * 1.5 / a);
        for (const s of slits) { s.x = lerp(s.x, s.x0, k); s.w = lerp(s.w, s.w0, k); }
      }
    }
    function updateChase(dt, t) {   // lights hop sideways across slits
      while (chasers.length < P.maxLights) chasers.push({ i: Math.floor(rng() * slits.length), y: rng(), dir: rng() < .5 ? -1 : 1, acc: rng(), sp: rnd(.5, 1.5), flip: rnd(3, 9) });
      if (chasers.length > P.maxLights) chasers.length = P.maxLights;
      for (const c of chasers) {
        c.acc += dt * P.hopHz * (P.synced ? Math.pow(2, Math.round(Math.log2(c.sp))) : c.sp) * .6;
        if ((c.flip -= dt) < 0) { c.flip = rnd(3, 9); c.dir = -c.dir; }
        if (c.acc < 1) continue; c.acc -= 1;
        c.i = (c.i + c.dir + slits.length) % slits.length;
        const st = slits[c.i].sorted(); if (!st.length) continue;
        let best = st[0], bd = 9; for (const s of st) { const d = Math.abs(s.y - c.y); if (d < bd) { bd = d; best = s; } }
        best.hit(t, 1); c.y = best.y + rnd(-.03, .03);
      }
    }
    function emit(st, t) {   // propagate: a flash at its peak ripples to neighbours, faintly into adjacent slits
      const si = st.slit.i;
      for (const sl of slits) { const dsl = Math.abs(sl.i - si); if (dsl > 1) continue;
        for (const o of sl.steps) { if (o === st || o.dead) continue; const dist = Math.abs(o.y - st.y) + dsl * .18; if (dist > 1.2) continue;
          const amp = Math.exp(-dist * 2.2) * (dsl ? .55 : 1); if (amp < .04) continue;
          const at = t + dist / P.propSpd; if (o.hitT > t - .05 && o.hitAmp >= amp) continue; o.hitT = at; o.hitAmp = amp; } }
    }
    function burst() {
      const sl = slits.find(s => (cursor.x >= s.x && cursor.x < s.x + s.w) || (cursor.x + 1 >= s.x && cursor.x + 1 < s.x + s.w)); if (!sl) return;
      if (P.cursor === 'lamp') { for (let k = 0; k < 4; k++) { const s = new Step(sl, false, cursor.y + rnd(-.06, .06)); s.forceLight = true; s.peak = 1; s.hit(now_, 1); sl.steps.push(s); } }
      else if (P.cursor === 'repel') { if (P.layout !== 'packed') for (const s of sl.steps) s.y += Math.sign(s.y - cursor.y) * rnd(.05, .25) * Math.exp(-Math.abs(s.y - cursor.y) * 3); }
      else if (P.cursor === 'freeze') { for (const s of sl.steps) { s.age = Math.min(s.age, s.life * .3); s.forceLight = false; } }
      else if (P.cursor === 'ignite') { for (const s of sl.steps) { s.forceLight = true; s.ignT = now_; s.hit(now_, 1); } }
    }

    // ═══════════════ orbs ═══════════════
    const orbs = []; const orb1 = { ph: 0 };
    function updateOrbs(dt) {
      if (P.orbm === 'single') { orb1.ph += dt * P.orbDrift; orbs.length = 1; orbs[0] = { x: .5 + .34 * Math.sin(orb1.ph * .61 + .4), y: .5 + .3 * Math.sin(orb1.ph * .43 + 2.1), r: P.orbSize * orbK }; return; }
      if (P.orbm !== 'physics') return;
      while (orbs.length < P.orbCount) orbs.push({ x: .1 + rng() * .8, y: .1 + rng() * .8, vx: (rng() - .5) * .3, vy: (rng() - .5) * .3, rf: .6 + rng() * .6, held: false });
      if (orbs.length > P.orbCount) orbs.length = P.orbCount;
      const k = .3 + P.orbDrift * 2;
      for (const o of orbs) {
        o.r = P.orbSize * orbK * o.rf;
        if (o.held) { o.vx = cursor.vx; o.vy = cursor.vy; o.x = cursor.sx; o.y = cursor.sy; continue; }
        let ax = 0, ay = 0;
        for (const p of orbs) { if (p === o) continue; const dx = (o.x - p.x) * aspect, dy = o.y - p.y, d = Math.hypot(dx, dy) || 1e-4, min = o.r + p.r;
          if (d < min) { const f = (min - d) * 8; ax += dx / d * f / aspect; ay += dy / d * f; } }
        if (cursor.active > 0) { const dx = (o.x - cursor.sx) * aspect, dy = o.y - cursor.sy, d = Math.hypot(dx, dy) || 1e-4; if (d < o.r + .12) { const f = (o.r + .12 - d) * 5 * cursor.active; ax += dx / d * f / aspect; ay += dy / d * f; } }
        o.vx += ax * dt * k * 3; o.vy += ay * dt * k * 3; const damp = 1 - dt * .12; o.vx *= damp; o.vy *= damp;
        const idle = Math.hypot(o.vx, o.vy); if (idle < .02 * k) { o.vx += (rng() - .5) * dt * .3 * k; o.vy += (rng() - .5) * dt * .3 * k; }
        o.x += o.vx * dt; o.y += o.vy * dt;
        const rx = o.r / aspect;
        if (o.x < rx) { o.x = rx; o.vx = Math.abs(o.vx); } if (o.x > 1 - rx) { o.x = 1 - rx; o.vx = -Math.abs(o.vx); }
        if (o.y < o.r) { o.y = o.r; o.vy = Math.abs(o.vy); } if (o.y > 1 - o.r) { o.y = 1 - o.r; o.vy = -Math.abs(o.vy); }
      }
    }

    const RMAX = .78;   // radial: model y=1 maps to this radius (in frame heights)
    function quad(x0, y0, x1, y1, ca, cb, alpha, sy, sx, kind) {   // model space (x across slits, y along them) → screen
      const need = P.R || P.C ? 6 * 48 : 12;
      if ((n + need) * STRIDE > verts.length) { const v2 = new Float32Array(verts.length * 2); v2.set(verts); verts = v2; }
      const putRaw = (X, Y, u, v) => { const o = n * STRIDE;
        verts[o] = X; verts[o+1] = Y; verts[o+2] = u; verts[o+3] = v; verts[o+4] = ca[0]; verts[o+5] = ca[1]; verts[o+6] = ca[2]; verts[o+7] = cb[0]; verts[o+8] = cb[1]; verts[o+9] = cb[2];
        verts[o+10] = alpha; verts[o+11] = sy; verts[o+12] = sx; verts[o+13] = kind; n++; };
      if (P.C) {   // ring: x → radius, y → angle (wraps); tessellated into arc segments
        const r0 = Math.max(0, x0) * RMAX, r1 = Math.max(0, x1) * RMAX; if (r1 <= 0) return;
        const segs = Math.max(2, Math.min(48, Math.ceil((y1 - y0) * 6.2832 * r1 * 40)));
        const pt = (a, r) => [.5 + Math.cos(a) * r / aspect, .5 + Math.sin(a) * r];
        for (let i = 0; i < segs; i++) {
          const v0 = i / segs, v1 = (i + 1) / segs, a0 = (y0 + (y1 - y0) * v0) * 6.2832, a1 = (y0 + (y1 - y0) * v1) * 6.2832;
          const A = pt(a0, r0), B = pt(a0, r1), C = pt(a1, r1), D = pt(a1, r0);
          const V = (p, u, v) => putRaw(p[0] * 2 - 1, p[1] * 2 - 1, u, v);
          V(A, 0, v0); V(B, 1, v0); V(C, 1, v1); V(A, 0, v0); V(C, 1, v1); V(D, 0, v1);
        }
        return;
      }
      if (P.R) {   // sector: x → angle, y → radius; tessellated into arc segments
        const r0 = Math.max(0, y0) * RMAX, r1 = Math.max(0, y1) * RMAX; if (r1 <= 0) return;
        const segs = Math.max(2, Math.min(24, Math.ceil((x1 - x0) * 6.2832 * r1 * 40)));
        const pt = (a, r) => [.5 + Math.cos(a) * r / aspect, .5 + Math.sin(a) * r];
        for (let i = 0; i < segs; i++) {
          const u0 = i / segs, u1 = (i + 1) / segs, a0 = (x0 + (x1 - x0) * u0) * 6.2832, a1 = (x0 + (x1 - x0) * u1) * 6.2832;
          const A = pt(a0, r0), B = pt(a1, r0), C = pt(a1, r1), D = pt(a0, r1);
          const V = (p, u, v) => putRaw(p[0] * 2 - 1, p[1] * 2 - 1, u, v);
          V(A, u0, 0); V(B, u1, 0); V(C, u1, 1); V(A, u0, 0); V(C, u1, 1); V(D, u0, 1);
        }
        return;
      }
      const put = (mx, my, u, v) => putRaw((P.H ? my : mx) * 2 - 1, (P.H ? mx : my) * 2 - 1, u, v);
      const draw1 = (ox) => { put(x0 + ox, y0, 0, 0); put(x1 + ox, y0, 1, 0); put(x1 + ox, y1, 1, 1); put(x0 + ox, y0, 0, 0); put(x1 + ox, y1, 1, 1); put(x0 + ox, y1, 0, 1); };
      draw1(0); if (x1 > 1) draw1(-1);   // wrap for sliding layouts
    }
    const flareLike = () => P.light === 'flare' || P.light === 'propagate';
    function allocateLights(t) {
      if (flareLike()) {
        const cand = []; for (const sl of slits) for (const st of sl.steps) { if (st.wantsLight) cand.push(st); else st.lit = false; }
        cand.sort((a, b) => (b.lit - a.lit) || (a.prio - b.prio)); cand.forEach((st, i) => { st.lit = i < P.maxLights; });
        if (P.light === 'propagate') for (const st of cand) { if (!st.lit) continue; const since = P.persist ? (st.pulse > .97 ? 0 : -1) : st.age - st.attack;
          if (since >= 0 && !st.emitted) { st.emitted = true; emit(st, t); } if (since < 0) st.emitted = false; }
      } else {
        if (P.light === 'runner' || P.light === 'wipe') { const key = P.light === 'runner' ? s => s.run.prio : s => s.wipe.prio;
          slits.slice().sort((a, b) => key(a) - key(b)).forEach((sl, i) => { sl.running = i < P.maxLights; }); }
        for (const sl of slits) for (const st of sl.steps) st.lit = false;
      }
    }
    function bands(t) {
      n = 0; 
      const r2 = P.curRadius * P.curRadius, occl = P.occl, hitWin = Math.max(6 / (P.hopHz * .8), P.afterglow * 4);
      for (const sl of slits) {
        const dxs = Math.max(0, Math.abs(cursor.x - sl.cx) - sl.w / 2), curSlit = Math.exp(-dxs * dxs / r2 * 4) * cursor.active * P.curLight;
        const litMul = P.cursor === 'repel' ? lerp(P.ambient, 1, sl.litv) * (1 - Math.min(.9, curSlit)) : lerp(P.ambient, 1, Math.min(1, sl.litv + curSlit));
        const steps = occl > 0 ? sl.steps.slice().sort((a, b) => a.z - b.z) : sl.steps;
        for (const st of steps) {
          const e = st.envelope(); if (e < .002) continue;
          let I = e * P.intensity, lm = litMul, f = 0, g = 0, isLight = false;
          const since = t - st.hitT;   // hit-based light: runner, chase, wipe, ripple, ignite
          if (since >= 0 && since < hitWin) { const dec = P.hopHz * .8 * (P.light === 'runner' ? sl.speedQ : 1);
            f = st.hitAmp * Math.exp(-since * dec); g = st.hitAmp * Math.exp(-since / Math.max(P.afterglow, .05)); isLight = f > .02 || g > .02; }
          if (st.lit && flareLike()) {   // envelope-based light
            let ff, gg; const ag = Math.max(P.afterglow, .05);
            if (P.persist) { ff = Math.pow(st.pulse, 3); gg = Math.pow(st.pulse, .4); }
            else { const s2 = st.age - st.attack; ff = s2 < 0 ? Math.pow(e / st.peak, 3) : Math.exp(-s2 * 5); gg = s2 < 0 ? ff : Math.exp(-s2 / ag); I = Math.max(e, st.peak * gg) * P.intensity; }
            f = Math.max(f, ff); g = Math.max(g, gg); isLight = true;
          }
          let ca = pal(st.hueA), cb = pal(st.hueB);
          if (isLight) { const w = f * .8; ca = [lerp(ca[0],1,w), lerp(ca[1],1,w), lerp(ca[2],1,w)]; cb = [lerp(cb[0],1,w), lerp(cb[1],1,w), lerp(cb[2],1,w)]; I *= 1 + f * 1.6; lm = lerp(litMul, 1, Math.max(f, g)); }
          I *= lm;
          if (cursor.active > 0 && P.cursor === 'lamp') { const dy = st.y - cursor.y, dx = sl.cx - cursor.x; I *= 1 + Math.exp(-(dx * dx + dy * dy) / r2) * cursor.active * P.curLight * 1.5; }
          let y0 = st.y - st.h / 2, y1 = st.y + st.h / 2;
          if (P.extent !== 'full') { y0 = Math.max(y0, .5 - sl.ext.dn); y1 = Math.min(y1, .5 + sl.ext.up); if (y1 - y0 <= .0005) continue; }
          if (occl > 0 && P.shadow > 0) quad(sl.x, y0 - st.h * .35 - .004, sl.x + sl.w, y1 - st.h * .35 + .004, ca, cb, P.shadow * occl * .8, Math.max(st.softY, .3), P.edgeX, 2);
          let kind = 0;
          if (P.shape === 'capsule') { const pw = P.H ? sl.w : sl.w * aspect, ph = P.H ? (y1 - y0) * aspect : (y1 - y0); kind = Math.atan(pw / Math.max(ph, 1e-4)) / 1.5707 * .49; }
          quad(sl.x, y0, sl.x + sl.w, y1, ca, cb, I, st.softY, P.edgeX, kind);
          if (P.glow > 0 && lm > P.ambient + .05) { const gh = st.h * P.glowSize + .02, gw = sl.w * .12; let g0 = st.y - gh / 2, g1 = st.y + gh / 2;
            if (P.extent !== 'full') { g0 = Math.max(g0, .5 - sl.ext.dn - .01); g1 = Math.min(g1, .5 + sl.ext.up + .01); }
            if (g1 > g0) quad(sl.x - gw, g0, sl.x + sl.w + gw, g1, ca, cb, I * P.glow * .35 * (lm - P.ambient), 1, 1, 1); }
        }
      }
    }

    let turbT = 0, mapPos = 0; const slitArr = new Float32Array(256), orbArr = new Float32Array(64), ramp = new Float32Array(RAMP.flatMap((c) => c.concat(0)));
    function advance(t, dt) {
      now_ = t; turbT += dt * P.turbSpeed; mapPos = (mapPos + dt * P.gmapFlow * .25) % 1;
      cursor.active = lerp(cursor.active, cursor.in ? 1 : 0, 1 - Math.pow(.01, dt)); cursor.vx *= 1 - Math.min(1, dt * 3); cursor.vy *= 1 - Math.min(1, dt * 3);
      moveSlits(t, dt); for (const sl of slits) sl.update(dt, t); if (P.light === 'chase') updateChase(dt, t);
      updateOrbs(dt); allocateLights(t);
    }
    const setCursor = (u, v) => {     // the pointer, 0..1 from the top left: on the picture for the orbs, along and across the slits for the steps
      const nx = u, ny = 1 - v; cursor.vx = cursor.vx * .5 + (nx - cursor.sx) * 20; cursor.vy = cursor.vy * .5 + (ny - cursor.sy) * 20; cursor.sx = nx; cursor.sy = ny;
      if (P.R || P.C) { const dx = (nx - .5) * aspect, dy = ny - .5, ang = ((Math.atan2(dy, dx) / 6.2832) % 1 + 1) % 1, rad = Math.hypot(dx, dy) / RMAX;
        if (P.R) { cursor.x = ang; cursor.y = rad; } else { cursor.x = rad; cursor.y = ang; } }
      else { cursor.x = P.H ? ny : nx; cursor.y = P.H ? nx : ny; }
    };
    const drop = () => { if (cursor.grab) { cursor.grab.held = false; cursor.grab = null; } };
    const edited = watch();
    tick();
    return {
      tabs: TABS, keep: ['ground'], heavyKeys: HEAVY, heavy: (k) => HEAVY.includes(k),
      presets: PRESETS.map(([name, values, sd]) => ({ name, values: Object.assign({ seed: sd }, values) })),
      actions: [['burst', 'Burst', () => { shots++; }]],
      pointer(e) {
        if (!e || e.x == null || e.type === 'pointerleave' || e.type === 'pointercancel') { cursor.in = false; drop(); return; }
        if (!cursor.in) { cursor.sx = e.x; cursor.sy = 1 - e.y; }
        setCursor(e.x, e.y); cursor.in = true;
        if (e.type === 'pointerup') drop();
        if (e.type === 'pointerdown') {
          if (P.orbm === 'physics' && P.orb > 0) { const o = orbs.find((q) => Math.hypot((q.x - cursor.sx) * aspect, q.y - cursor.sy) < q.r); if (o) { o.held = true; cursor.grab = o; return; } }
          burst();
        }
      },
      render(out, f) {
        const W = f.W, H = f.H; aspect = W / H; orbK = f.ref / H; bps = (f.tempo || 120) / 60; tick();
        const key = [state.seed, P.cols, P.widthVar, P.subdiv, P.orbm].join();
        let dt = Math.min(f.dt || 0, .1), fresh = f.jumped; if (edited(state) && !dt) fresh = true;
        if (f.jumped || key !== built) {
          seed = state.seed; built = key; build();
          if (f.jumped) {           // the field made again and its last seconds run, so the lights and the steps are under way
            shufT = 0; slideOff = 0; orb1.ph = (f.t || 0) * P.orbDrift; cursor.active = 0;
            const run = Math.round(clamp(P.persist ? 3 : P.life * 1.5, 3, 8) * 30);
            turbT = f.t * P.turbSpeed; mapPos = (f.t * P.gmapFlow * .25) % 1;
            for (let i = run; i > 0; i--) { const keep = [turbT, mapPos, orb1.ph]; advance(f.t - i / 30, 1 / 30); [turbT, mapPos, orb1.ph] = keep; }
            dt = 0;
          }
        }
        now_ = f.t;
        // Burst by an action: at a place the moment decides (the pointer's own bursts are where it is)
        for (; shots > 0; shots--) { const was = [cursor.x, cursor.y], q = f.t * 7.3 + shots; cursor.x = h1(q); cursor.y = .15 + .7 * h1(q + 1.7); burst(); [cursor.x, cursor.y] = was; }
        if (dt > 0) advance(f.t, dt); else { updateOrbs(0); allocateLights(f.t); }
        bands(f.t);
        [field, trail[0], trail[1]].forEach((x) => { if (x.w !== W || x.h !== H) { x.resize(W, H); fresh = true; } });
        const hw = Math.min(480, W >> 2), hh = Math.max(1, Math.floor(hw * H / W)); hist.resize(hw * 8, hh * 4);
        bindTarget(gl, field); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        bandP.use().setAll({ uOccl: P.occl, uCapR: P.capR, uCapBlur: P.capBlur });
        gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, verts.subarray(0, n * STRIDE), gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.TRIANGLES, 0, n); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.disable(gl.BLEND);
        // trails: what is kept follows the clock, not the frame rate
        const k60 = dt * 60, shift = P.R || P.C ? 0 : P.fbDrift * .004 * k60;
        if (dt > 0 || fresh || !P.feedback) {
          draw(gl, trailP, trail[1], { uNew: { tex: field.tex }, uPrev: { tex: trail[0].tex }, uFb: fresh || !P.feedback ? 0 : Math.pow(P.feedback, k60), uShift: P.H ? [shift, 0] : [0, shift] });
          trail.reverse();
        }
        if (P.timeWarp > 0) {       // the last 32 sixtieths of a second, small
          const m = fresh ? 32 : Math.min(32, Math.round(f.t * 60) - Math.round((f.t - dt) * 60));
          for (let i = 0; i < m; i++) { head = (head + 1) % 32; draw(gl, copyP, hist, { uSrc: { tex: trail[0].tex } }, { viewport: [(head % 8) * hw, Math.floor(head / 8) * hh, hw, hh] }); }
        }
        orbArr.fill(0); orbs.slice(0, 16).forEach((o, i) => orbArr.set([o.x, o.y, o.r, 1], i * 4));
        slits.slice(0, 64).forEach((sl, i) => { slitArr[i * 4] = sl.x; slitArr[i * 4 + 1] = sl.w; });
        const a = P.prismAng * Math.PI / 180;
        draw(gl, postP, out, { uTex: { tex: trail[0].tex }, uHist: { tex: hist.tex }, uRes: [W, H], uChroma: P.chroma, uChromaDir: P.H ? [1, 0] : [0, 1], uVignette: P.vignette, uExposure: P.exposure, uHot: P.hot,
          uOrb: P.orb, uOrbIor: P.orbIor, uOrbDisp: P.orbDisp, uOrbRim: P.orbRim, uOrbGrid: P.orbm === 'grid' ? 1 : 0, uOrbGap: P.orbGap, uOrbR: P.orbSize * orbK, uHide: P.field === 'hidden' ? 1 : 0,
          uOrbs: { v4: orbArr }, uNumOrbs: Math.min(orbs.length, 16), uPrism: P.prism, uPrismDir: [Math.cos(a), Math.sin(a)], uBloom: P.bloom, uBloomThr: P.bloomThr, uBloomR: P.bloomR,
          uGmap: P.gmap, uGmapScale: P.gmapScale, uGmapPos: mapPos + P.gmapOff, uGmapDark: P.gmapDark, uGmapHue: P.gmapHue, uHue: P.hue, uSat: P.sat, uRamp: { v4: ramp },
          uBarrel: P.barrel, uTurb: P.turb, uTurbScale: P.turbScale, uTurbT: turbT, uKal: Math.round(P.kaleido), uKRot: P.kRot * Math.PI / 180, uTile: P.tile, uTileRot: P.tileRot * Math.PI / 180,
          uTW: P.timeWarp, uHead: head, uSmear: P.smear, uSmearThr: P.smearThr, uArch: P.arch, uNSlits: Math.min(slits.length, 64), uSlits: { v4: slitArr }, uOrientId: P.C ? 3 : P.R ? 2 : P.H ? 1 : 0, uSee: state.ground === 'clear' ? 1 : 0 });
      },
      dispose() { gl.deleteBuffer(vbo); gl.deleteVertexArray(vao); [field, hist].concat(trail).forEach((x) => x.dispose()); },
    };
  },
};
