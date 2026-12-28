/* The shaders. VOLUME, BAKE and TRACE are Cloud Lab's by Lovis Odin (MIT, see LICENSE-cloud-lab.txt), changed where marked [ours]: the sky repeats for ever,
   empty air is crossed in longer strides, and neon lights the cloud round it. NEON, SETTLE and FINISH are ours (the lens part of FINISH is Cloud Lab's). */
'use strict';
CloudFlight.GLSL = (() => {
const VOLUME = `// Shared by the volume builders and the camera pass.
precision highp float;
precision highp sampler3D;
precision highp sampler2D;
uniform sampler3D cells, form, field, lighting;
uniform vec3 span, origin, offset, sun;
uniform float extinction, erosion;
uniform int kind;
bool blanket(){return kind==5||kind==7;}
bool wide(){return blanket()||kind==4||kind==8;}                      // [ours] fills its copy to the edge
float textureStrength(){
  if(kind==3)return .132;
  if(kind==2)return .55;
  if(kind==4)return .305;
  return 1.;
}
const vec3 UP=vec3(0.,1.,0.);
float sat(float v){return clamp(v,0.,1.);}
vec4 noise3(vec3 p){return textureLod(cells,p+offset,0.);}
vec3 coord(vec3 p){return (p-origin)/span+.5;}
vec3 world(vec3 uv){return (uv-.5)*span+origin;}
vec3 fold(vec3 uv){return vec3(fract(uv.x),uv.y,fract(uv.z));}       // [ours] the place in its own copy: the sky repeats for ever
float mask(float d){return smoothstep(-.018,.181,d);}
// [ours] The clouds change shape: every scale of the noise wanders through the cloud on its own, the fine faster than the coarse, so lobes well up, split and melt.
// age is how far that has gone, in km. Which way depends on the kind: heaps rise, ice and wave clouds stream along, a canopy sags.
uniform float age, growth;
vec3 wander(float k,float side){
  if(kind==2)return age*k*vec3(1.1,.03*side,.12);
  if(kind==3)return age*k*vec3(.8,0.,.1*side);
  if(kind==4)return age*k*vec3(.3*side,-.5,.2);
  if(kind==5||kind==7)return age*k*vec3(.34*side,.62,-.3);
  return age*k*vec3(.26*side,.9,-.2*side);
}
// [ours] whole parts of the sky swell while others melt away
float swelling(vec3 p){return growth*2.6*(noise3(p*.043+age*vec3(.046,.031,-.038)).r-.5);}
float cell(vec4 a){return dot(a.gba,vec3(.64,.265,.095))-.485;}
float macro(vec3 p){
  return (textureLod(form,coord(p),0.).x-.5)*1.68;
}
float structure(vec3 p){
  float base=macro(p);
  if(base<-.61&&kind!=7&&kind!=6&&kind!=2&&kind!=3)return -.5;
  vec4 m=noise3((p-wander(.7,1.))*.077);
  vec4 a=noise3(.147*(p-wander(.85,-1.))+.064*(m.brg-.5));
  vec4 b=noise3(.359*(p-wander(1.,1.))+.046*(a.rab-.5));
  vec4 c=noise3(.782*(p-wander(1.15,-1.))+.041*(b.rga-.5));
  if(kind==2){
    float curve=.24*sin(.75*p.x+.48*p.z+offset.z*4.)+.27*sin(p.z*.8);
    vec3 pos=p-vec3(0.,curve+.13*p.x-.019*p.x*p.x,.21*p.x);
    pos-=wander(1.,1.);
    vec4 tails=noise3(pos*vec3(.052,.61,.239)+.069*(m.rga-.5));
    vec4 fibres=noise3(pos*vec3(.076,1.41,.61)+.041*(tails.rgb-.5));
    float lines=.48*(tails.r-.5)+.26*cell(tails)+.18*cell(fibres)+.16*(fibres.r-.5);
    return .44*macro(pos+.31*(m.brg-.5))+erosion*lines-.131;
  }
  if(kind==3){
    vec3 q=p;
    q.y+=.019*p.x*p.x+.01*p.z*p.z+.032*sin(p.x*1.72+offset.y*6.);
    float d=macro(q+.09*(a.rgb-.5));
    return d+erosion*(.079*(m.r-.5)+.049*cell(b)+.033*cell(c));
  }
  if(kind==4){
    return macro(p+.235*(m.gbr-.5)+.133*(a.rgb-.5))+
           .25*(m.r-.5)+erosion*(.106*cell(a)+.06*cell(b)+.053*cell(c));
  }
  vec3 q=p+.49*(a.rbg-.5)+.28*(m.gbr-.5);
  float d=macro(q);
  if(kind==6){
    vec2 axis=p.xz-vec2(-1.04+p.y*.24,-.23)+.44*(m.gb-.5);
    float radius=length(axis*vec2(.96,1.14));
    float spin=atan(axis.y,axis.x)+offset.x*6.28-age*.35;          // [ours] it turns
    float band=p.y+.17*radius+.39*sin(spin*2.+radius*.61)+.49*(m.r-.5);
    float shelf=.32-abs(fract(.81*band+.13*sin(spin))-.5);
    float wall=1.67+.96*p.y+.79*sin(band*4.9)+.63*sin(spin*3.-p.y)+.53*(a.g-.5)-radius;
    float lathe=min(min(wall,.65*shelf),min(p.y-1.27,6.2-p.y));
    d=max(d-.28,lathe*2.32);
    return d+.38*(a.r-.5)+erosion*(.28*cell(b)+.182*cell(c)+.21*(b.r-.5)-.018);
  }
  if(kind==7){
    float sea=1.26+1.22*(m.r-.5)+.91*cell(a)-p.y;
    d=max(d,min(sea,p.y+.6));
  }
  if(kind==1&&p.y>7.){
    vec4 ice=noise3(p*vec3(.038,.58,.21)+.044*(a.grb-.5));
    d+=smoothstep(7.,8.3,p.y)*(.53*(ice.r-.5)+.39*cell(ice));
  }
  d+=.58*(m.r-.5)+.52*cell(a)+.23*(a.r-.5);
  d+=erosion*(.43*cell(b)+.275*cell(c)+.24*(b.r-.5)-.045);
  if(kind!=0)return min(d,p.y+.08+.14*(m.g-.5)+.15*cell(b));
  // Dry air entrained between rising columns leaves irregular, connected
  // low-density pockets. They admit sunlight well inside the formation.
  vec3 axis=vec3(.48+.27*sin(1.8*p.z+offset.y*5.),
                 1.99+.24*sin(1.47*p.z+.3)+.15*p.x,0.);
  vec2 gap=(p.xy-axis.xy)+.57*(m.br-.5)+.33*(a.rb-.5);
  float ch=length(gap*vec2(.91,1.24))-.54-.18*sin(p.z*2.1+offset.x*6.);
  float cleft=length(vec2(p.y-axis.y+.26*(a.g-.5),p.z-.6*p.x+.34*(m.r-.5)))-.48;
  d=min(d,min(ch,cleft)+.56*(a.r-.5)+.31*cell(b)+.17*cell(c));
  // The condensation level flattens only the underside.
  d=min(d,p.y+.095+.18*(m.g-.5)+.11*cell(b));
  return d;
}
`;
const BAKE = `uniform vec3 texel;
uniform float slice;
layout(location=0) out vec4 a;
layout(location=1) out vec4 b;
layout(location=2) out vec4 c;
layout(location=3) out vec4 d;

#ifdef BUILD_FIELD
float shapeAt(vec3 uv){vec3 p=world(uv);float d=structure(p);return d>-.499&&growth>0.?d+swelling(p):d;}
vec4 sampleVolume(vec3 uv){
  // [ours] decks run on across the edge: near it the two ends are blended, so copies join without a seam. Single clouds end before it
  float f;
  vec3 edge=abs(uv-.5);
  if(wide()){
    const float B=.07;
    vec2 w=.5*smoothstep(.5-B,.5,edge.xz), s=-sign(uv.xz-.5);
    f=shapeAt(uv)*(1.-w.x)*(1.-w.y);
    if(w.x>0.)f+=shapeAt(uv+vec3(s.x,0.,0.))*w.x*(1.-w.y);
    if(w.y>0.)f+=shapeAt(uv+vec3(0.,0.,s.y))*(1.-w.x)*w.y;
    if(w.x>0.&&w.y>0.)f+=shapeAt(uv+vec3(s.x,0.,s.y))*w.x*w.y;
  }else f=shapeAt(uv);
  float wall=wide()?edge.y:max(max(edge.x,edge.z),edge.y);
  f=mix(f,-.5,smoothstep(.456,.498,wall));
  return vec4(sat(f+.5),mask(f),0.,1.);
}
#elif defined(BLEND_FIELD)
// [ours] between two moments of the cloud, and fuller or thinner as a whole
uniform sampler3D keyA, keyB;
uniform float between, fuller;
vec4 sampleVolume(vec3 uv){
  ivec3 i=ivec3(uv/texel);
  float r=mix(texelFetch(keyA,i,0).r,texelFetch(keyB,i,0).r,between);
  r=sat(r+fuller*smoothstep(0.,.2,r)*(1.-smoothstep(.456,.498,abs(uv.y-.5))));
  return vec4(r,mask(r-.5),0.,1.);
}
#else
float densityAt(vec3 uv,float lod){
  return textureLod(field,uv,lod).g;
}
vec4 sampleVolume(vec3 uv){
  // Exponentially expanding light cone, evaluated even in clear air. Its
  // shadow footprint is later integrated along the line of sight for shafts.
  vec3 v=uv, dir=sun/span;
  float tau=0., s=.063;
  for(int i=0;i<15;++i){
    tau+=s*densityAt(uv+dir*(.49*s),max(0.,float(i)*.28-.8));
    if(tau*extinction>85.)break;
    uv+=dir*s;
    s*=1.304;
  }
  tau*=extinction;
  // Elevation-dependent ambient occlusion from a widening sky cone.
  vec3 up=UP/span;
  float cover=.31*densityAt(v+up*.11,1.)+.30*densityAt(v+up*.32,2.)
             +.23*densityAt(v+up*.74,3.)+.16*densityAt(v+up*1.54,4.);
  float openSky=exp(-3.8*cover);
  float mass=densityAt(v,1.);
  float reflected=mass*(exp(-.21*tau)*.67+.33*exp(-.047*tau));
  // Side and lower hemisphere visibility keeps the underside modelled
  // when the upper cone is completely blocked by a thick cloud deck.
  vec3 side=normalize(vec3(sun.x,.001,sun.z))/span;
  float lower=.26*densityAt(v-up*.12,1.)+.28*densityAt(v-up*.29,2.)
      +.24*densityAt(v+side*.38-up*.16,2.)+.22*densityAt(v+side*.89-up*.3,3.);
  return vec4(1./(1.+.24*tau),openSky,reflected,exp(-4.15*lower));
}
#endif
void main(){
  vec3 v=vec3(gl_FragCoord.xy,slice+.5)*texel;
  a=sampleVolume(v);
  v.z+=texel.z;b=sampleVolume(v);
  v.z+=texel.z;c=sampleVolume(v);
  v.z+=texel.z;d=sampleVolume(v);
}
`;

/* Neon. Up to eight shapes, each a thin line in space: near() gives the way from a place to the nearest point of the line. From that come the light on the cloud, the
   tube itself and its glow. A shape can stand in a row of copies, one behind the other. */
const NEON = `
uniform int count;
uniform vec4 nA[8];   // where, and its size
uniform vec4 nB[8];   // colour with brightness, and the tube's thickness
uniform vec4 nQ[8];   // how it is turned (a quaternion)
uniform vec4 nC[8];   // kind, copies in a row, their distance, size of the whole
uniform vec4 nD[8];   // how far its light reaches, how far it glows, 0, 0
vec3 turn(vec4 q,vec3 v){vec3 t=2.*cross(q.xyz,v);return v+q.w*t+cross(q.xyz,t);}
vec3 lineOf(vec3 q,int i){
  float R=nA[i].w,kindOf=nC[i].x,n=nC[i].y,g=nC[i].z;
  if(n>1.)q.z-=g*(clamp(floor(q.z/g+n*.5),0.,n-1.)-(n-1.)*.5);
  if(kindOf<.5){float l=length(q.xy);vec2 e=l>1e-5?q.xy/l:vec2(1.,0.);return vec3(e*R-q.xy,-q.z);}          // ring
  if(kindOf<1.5)return vec3(-q.x,clamp(q.y,-R,R)-q.y,-q.z);                                              // bar
  if(kindOf<3.5){                                                                                       // triangle, square
    float m=kindOf<2.5?3.:4.,s=6.2831853/m,a=atan(q.x,-q.y);
    a=s*floor(a/s+.5);vec2 e=vec2(sin(a),-cos(a)),f=vec2(e.y,-e.x);
    vec2 to=e*R*cos(s*.5)+f*clamp(dot(q.xy,f),-R*sin(s*.5),R*sin(s*.5));
    return vec3(to-q.xy,-q.z);
  }
  if(kindOf<4.5){vec2 u=vec2(q.x+q.y,q.y-q.x)*.70710678;vec2 to=abs(u.x)>abs(u.y)?vec2(clamp(u.x,-R,R),0.):vec2(0.,clamp(u.y,-R,R));u=to-u;return vec3(vec2(u.x-u.y,u.x+u.y)*.70710678,-q.z);}   // cross
  float L=R*3.,k=2.1/R,z=clamp(q.x,-L,L);                                                                  // wave: a long tube that swings
  vec2 c=R*.32*vec2(sin(z*k),cos(z*k*.62)),dc=R*.32*k*vec2(cos(z*k),-.62*sin(z*k*.62));
  vec2 e=(c-q.yz)/sqrt(1.+dot(dc,dc));
  return vec3(z-q.x,e);
}
vec3 near(vec3 p,int i){vec4 q=nQ[i];return turn(q,lineOf(turn(vec4(-q.xyz,q.w),p-nA[i].xyz),i));}
vec2 ball(vec3 o,vec3 rd,float r){float b=dot(o,rd),c=dot(o,o)-r*r,h=b*b-c;if(h<0.)return vec2(1.,-1.);h=sqrt(h);return vec2(max(0.,-b-h),-b+h);}
// where along the view it comes closest to the line: how close, and how far off that is
vec2 closest(vec3 ro,vec3 rd,int i){
  vec2 b=ball(ro-nA[i].xyz,rd,nC[i].w+nD[i].y*5.);
  if(b.x>b.y)return vec2(1e3,1e6);
  float t=b.x,best=1e3,at=b.x,r=nB[i].w*.6;
  for(int s=0;s<36;s++){
    float d=length(near(ro+rd*t,i));
    if(d<best){best=d;at=t;}
    t+=max(d*.98,r);
    if(t>b.y||d<r*.5)break;
  }
  return vec2(best,at);
}
`;
const RAY = `
vec3 rayOf(vec2 uv){
  uv=mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*uv;
  vec3 front=vec3(sin(angles.x),0.,cos(angles.x));
  vec3 right=vec3(front.z,0.,-front.x);
  vec3 up=vec3(0.,1.,0.)*cos(angles.y)-front*sin(angles.y);
  return normalize(front*cos(angles.y)+vec3(0.,1.,0.)*sin(angles.y)+tan(fov*.5)*(uv.x*right+uv.y*up));
}
`;
const NEONLIGHT = `
uniform vec4 bolt[2];                     // lightning inside the cloud: where, and how bright now
uniform vec3 boltColor; uniform float boltReach;
struct Lamp{vec2 span;};
Lamp lampOnRay(int i,vec3 rd){return Lamp(ball(eye-nA[i].xyz,rd,nC[i].w+nD[i].x*4.));}
vec3 neonOn(vec3 pw,vec3 p,vec3 rd,float t,Lamp on[8]){
  vec3 sum=vec3(0.),uv=coord(p);
  for(int i=0;i<count;i++){
    if(t<on[i].span.x||t>on[i].span.y)continue;
    vec3 o=near(pw,i);
    float d=length(o),reach=nD[i].x;
    float e=reach/(d+.05+.28*reach)*exp(-d/reach);      // (soft at the tube, or everything close to it burns out)
    if(e<.004)continue;
    // cloud on the way: a thick part between here and the tube dims it, and the side turned to it is brighter than the side turned away
    float mid=textureLod(field,uv+o/span*.5,1.6).g, close=textureLod(field,uv+o/max(d,1e-4)*min(d,.085)/span,0.).g;
    float through=exp(-extinction*mid*d*.045)*(.28+.72*exp(-1.7*close));
    float ahead=max(0.,dot(rd,o)/max(d,1e-4));
    sum+=nB[i].rgb*(e*through*(.62+.75*ahead*ahead*ahead));
  }
  for(int i=0;i<2;i++)if(bolt[i].w>.001){
    vec3 o=bolt[i].xyz-pw;float d=length(o);
    float mid=textureLod(field,uv+o/span*.5,2.).g, close=textureLod(field,uv+o/max(d,1e-4)*.1/span,0.).g;
    sum+=boltColor*bolt[i].w*boltReach*boltReach/(d*d+.12*boltReach*boltReach)*exp(-d/boltReach-extinction*mid*d*.03)*(.4+.6*exp(-1.5*close));
  }
  return sum*gleam*2.6;
}
`;
// everything a place in the cloud needs to know: the sky, how the cloud sways, its fine edge, the light on it. For the lines of sight (TRACE) and for the points (DOTS)
const SCENE = `${NEON}
uniform vec2 resolution,angles,subpixel;
uniform vec3 eye, zenith,horizon,below,direct,sky,bounce;
uniform float fov, seconds, scattering, rays, haze, halo, sequence;
uniform int quality;
uniform float roll, gleam;
uniform vec3 flow; // horizontal shear, thermal lift, vorticity

${RAY}
// A soft horizon through the entire lower hemisphere. No surface intersection.
vec3 skyLight(vec3 ray,float mu,out vec3 air){
  float y=ray.y+.047;
  float fall=sqrt(.0009+y*y);
  vec3 high=mix(zenith,horizon,exp(-9.1*fall));
  vec3 low=mix(below,horizon,exp(-6.5*fall));
  vec3 color=mix(low,high,smoothstep(-.09,.06,y));
  float a=max(.0,1.-mu);
  vec3 haloColor=direct*halo;
  color+=haloColor*(.028*exp(-4.9*a)+.152*exp(-30.*a));
  // Wind-streaked vapour at the tropopause. Project a thin shell onto
  // the view sphere, with smooth coordinates even below the horizon.
  vec3 uv=ray*vec3(1.16,5.7,1.85)-vec3(seconds*.00027,0.,0.);
  vec4 a0=noise3(uv*.51);
  vec4 a1=noise3(uv*1.45+.23*(a0.rga-.5));
  vec4 a2=noise3(uv*4.7+.19*(a1.rbg-.5));
  float vapour=smoothstep(.52,.81,a0.r*.53+a1.r*.29+a2.r*.18);
  color+=vapour*(.028+halo*.018)*(direct*.33+sky)*(.43+.57*exp(-9.*abs(y)));
  air=color;
  color+=haloColor*(.34*exp(-170.*a)+1.5*exp(-1470.*a)+7.*exp(-14500.*a));
  float moon=1.-smoothstep(.38,.63,direct.r);
  float disk=smoothstep(.99997-moon*.000076,.999984-moon*.000076,mu);
  return color+direct*42.*disk;
}

// Keep advection bounded. Eddy phases, condensation and edge peel continue
// independently at three scales. The density and light cache move together.
vec3 advect(vec3 p){
  float h=coord(p).y;
  float t=seconds*.018;
  vec3 q=p;
  // Sample backwards along a sheared streamline. Open decks can advect
  // indefinitely, isolated towers taper to zero displacement at the walls.
  // [ours] decks drift on for ever as a whole, but lean only so far: left to run, the lean pulled them into streaks after some minutes
  q.x-=flow.x*(blanket()?t*.16+sin(t)*.84*h*h:sin(t)*.84*(.1+h*h));
  float spin=flow.z*(kind==6?.74:.23)*sin(t*.86)*(.4+.7*h);
  if(kind==6)spin+=.074*sin(.007*seconds+p.y*.25);
  // [ours] turning about one middle would tear a sky without end apart: many slow eddies instead
  q.xz+=spin*8.*vec2(-sin(q.z*.12566371),sin(q.x*.12566371));
  vec4 w=noise3(q*.126+seconds*vec3(-.0011,-.00053,.00034));
  float billow=sin(t*1.27+.54*q.x+.74980*q.z)-sin(.54*q.x+.74980*q.z);
  float layer=kind==3?.33:kind==4?-.52:1.;
  q.y-=layer*flow.y*(.22*sin(t*1.67)*(.5+w.r)+.142*billow)*smoothstep(.05,.52,h);
  q+=textureStrength()*(.174+.21*flow.z*sin(.68*t))*(w.rgb-.5);
  q.x+=.09*sin(.017*seconds+.8*p.y);
  if(blanket())q.y+=.34*sin(q.x*.43+q.z*.12985+seconds*.002);
  vec3 edge=abs(fold(coord(p))-.5);
  float wall=wide()?edge.y:max(max(edge.x,edge.y),edge.z);
  return mix(q,p,smoothstep(.396,.499,wall));
}
float boundary(vec3 p,float d,bool fine){
  vec3 scroll=seconds*vec3(-.0031,-.0018,.00048);
  if(kind==2){
    p=world(fold(coord(p)));
    p.y-=.24*sin(.75*p.x+.48*p.z+offset.z*4.)+.13*p.x-.019*p.x*p.x;
    p*=vec3(.082,1.73,.62);
  }
  vec4 a=noise3((p-wander(1.2,1.))*1.48+scroll);
  vec4 b=noise3((p-wander(1.3,-1.))*3.84+.047*(a.brg-.5)+scroll*1.72);
  float ripple=.207*cell(a)+.101*(a.r-.5)+.096*cell(b);
  if(fine){
    vec4 c=noise3((p-wander(1.4,1.))*9.5+.052*(b.rab-.5)+scroll*2.96);
    ripple+=.052*cell(c)+.029*(c.r-.5);
  }
  return d+erosion*ripple*textureStrength();
}

float forwardPhase(float mu,float g){
  float d=1.+g*g-2.*g*mu;
  return (1.-g*g)/(d*sqrt(d));
}
vec3 scatter(vec3 p,float mu,float k,float phase){
  vec3 uv=coord(p);
  vec3 dir=sun/span;
  // Resolve the first two hundred metres at the actual erosion frequency.
  vec3 nearP=p+.035*sun;
  float d=textureLod(field,coord(nearP),0.).r-.5;
  if(quality>0&&abs(d)<.28)d=boundary(nearP,d,false);
  float k1=mask(d);
  float k2=textureLod(field,uv+.128*dir,0.).g;
  vec4 cache=textureLod(lighting,uv+.205*dir,0.);
  float tau=(.014*k+.063*k1+.128*k2)*extinction
            +(1./max(.022,cache.r)-1.)/.24;
  float h=sat((p.y+.22)/(origin.y*2.2));
  vec4 aperture=textureLod(lighting,uv,0.);
  float openSky=aperture.g;
  // Successive orders have shorter effective optical paths and broader lobes.
  float beam=phase*exp(-tau);
  float multiple=(.406+.103*mu)*exp(-.32*tau)+(.221+.02*mu)*exp(-.094*tau)+.068*exp(-.034*tau);
  // Irradiance from illuminated neighbours at two radii. The B channel
  // contains the product of occupied fraction and outgoing radiance.
  vec4 local=textureLod(lighting,uv,2.);
  vec4 wide=textureLod(lighting,uv+UP*.042,3.6);
  float indirect=local.b*.31+wide.b*.52;
  vec3 fill=sky*(.038+.095*h+(.16+.34*h)*openSky)+bounce*(.245+.19*(1.-h));
  float baseLight=kind==4?1.06:kind==6?.73:.24;
  fill+=aperture.a*baseLight*(bounce*.76+direct*.041+sky*.092);
  vec3 reflected=direct*(multiple+indirect)+fill;
  // In frontal light, leave headroom for surface relief. Broadly occluded
  // pockets collect less diffuse light than the sun-facing ridges.
  float back=smoothstep(.03,.91,-mu);
  float relief=mix(.42,1.,openSky);
  float shoulder=mix(1.,.49*relief+.06,back);
  return (direct*beam+scattering*reflected)*shoulder;
}

vec2 intersect(vec3 p,vec3 rd){
  vec3 r=mix(vec3(-1.),vec3(1.),step(0.,rd))/max(abs(rd),vec3(1e-6));
  vec3 box=span;
  box.xz=vec2(1e6);
  vec3 a=(origin-.5*box-p)*r, b=(origin+.5*box-p)*r;
  vec3 lo=min(a,b),hi=max(a,b);
  return vec2(max(0.,max(lo.x,max(lo.y,lo.z))),min(hi.x,min(hi.y,hi.z)));
}

${NEONLIGHT}`;
const TRACE = `${SCENE}
layout(location=0) out vec4 frag;     // light, and how much of the sky comes through
layout(location=1) out vec4 deep;     // how far away what is seen here lies, on average
layout(location=2) out vec4 seen0;    // how much of each neon shape comes through the cloud before it
layout(location=3) out vec4 seen1;

vec3 integrate(vec3 rd,float mu,float jitter,vec3 background,vec3 air,out float transmittance){
  vec2 bounds=intersect(eye,rd);
  const float limit=42.;
  bounds.y=min(bounds.y,limit);
  Lamp lit[8]; for(int i=0;i<count;i++)lit[i]=lampOnRay(i,rd);
  vec4 at0=vec4(1e6),at1=vec4(1e6); seen0=seen1=vec4(1.);
  for(int i=0;i<count;i++){float c=closest(eye,rd,i).y; if(i<4)at0[i]=c; else at1[i-4]=c;}
  float phase=.22+.335*forwardPhase(mu,.64)+.043*forwardPhase(mu,.89)+.13*forwardPhase(mu,-.28);
  float T=1.;
  vec3 sum=vec3(0.);
  float t=bounds.x;
  float stepSize=quality==2?.023:quality==1?.045:.062;
  float first=0.;
  // At the finest step the longest diagonal takes ~930 intervals.
  // Preserve coverage even for a ray starting inside the volume.
  for(int i=0;i<1024;++i){
    if(t>=bounds.y||T<.004)break;
    float ds=stepSize*(.55+.45*smoothstep(.0,.72,t)+.04*t);
    ds+=max(.0,t-6.)*.019;
    float tp=t+jitter*ds;
    vec3 pw=eye+tp*rd, p=advect(pw);
    float d=textureLod(field,coord(p),0.).r-.5;
    float skirt=.15*textureStrength()*min(1.48,erosion*.74);
    if(d< -skirt-.016){
      // After erosion and advection d is not a safe distance. Skipping
      // ahead can cross a thin wisp and shift every subsequent sample.
      // [ours] but where a whole neighbourhood of about a kilometre is empty, a longer stride is safe
      if(d<-.49&&textureLod(field,coord(p),3.).r<.003)ds=max(ds,.36);
      t+=ds;
      continue;
    }
    if(d<.39)d=boundary(p,d,quality>0);
    float k=mask(d);
    if(k>.0002){
      vec3 light=scatter(p,mu,k,phase)+neonOn(pw,p,rd,tp,lit);
      // Resolve depth inside saturated fog with a short near-field fade.
      // It keeps eddies visible while flying a few metres from a dense lobe.
      float local=k;
      if(t<1.4){
        vec4 eddy=noise3(p*.93-seconds*.001);
        float wet=smoothstep(.12,.84,.62*eddy.r+.38*eddy.b);
        float nearFade=smoothstep(.16,1.4,t);
        local*=mix(.024+.14*wet,1.,nearFade);
        light*=mix(.54+wet*.87,1.,nearFade);
      }
      float w=T*(1.-exp(-local*extinction*ds));
      first+=w*t;
      sum+=w*light;
      T-=w;
      seen0=mix(seen0,vec4(T),lessThan(vec4(tp),at0)); seen1=mix(seen1,vec4(T),lessThan(vec4(tp),at1));
    }
    t+=ds;
  }
  T*=smoothstep(.004,.008,T);
  transmittance=T; deep=vec4(T>.7?limit:first/(1.-T),0.,0.,1.);
  float travel=first+T*limit;
  float fog=1.-exp(-.0062*haze*travel);
  fog=1.-(1.-fog)*(1.-smoothstep(7.,38.,travel));
  vec3 rad=mix(sum,air*(1.-T),fog)+T*background;
  // Sample actual sun visibility along the camera ray in unoccupied air.
  float len=min(23.,travel);
  if(len>.0&&rays>0.){
    float occluded=0.;
    int n=quality==2?28:quality==1?16:13;
    for(int i=0;i<28;++i){
      if(i>=n)break;
      vec3 q=eye+len*((float(i)+jitter)/float(n))*rd;
      vec2 interval=intersect(q,sun);
      if(interval.x>=interval.y)continue;
      vec3 uv=coord(advect(q+sun*interval.x));
      float visibility=textureLod(lighting,uv,.0).r;
      occluded+=(1.-visibility*visibility)*exp(-.093*interval.x);
    }
    float path=occluded*len/float(n);
    float strength=rays*haze*path;
    float forward=pow(max(0.,mu),8.);
    rad*=exp(-min(1.37,strength*(.079+forward*.103)*(.66+.34*T)));
    rad+=direct*rays*haze*(.0003+.0056*forward)
           *max(0.,len-path)*exp(-.086*path);
  }
  return rad;
}

void main(){
  vec2 uv=(2.*(gl_FragCoord.xy+subpixel)-resolution)/resolution.y;
  vec3 rd=rayOf(uv);
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+sequence);
  float mu=clamp(dot(rd,sun),-1.,1.);
  vec3 air;
  vec3 bg=skyLight(rd,mu,air);
  float transmittance=0.;
  vec3 rad=integrate(rd,mu,jitter,bg,air,transmittance);
  frag=vec4(min(rad,vec3(60.)),transmittance);
}
`;

/* [ours] The clouds as points. Every point belongs to a small box of the cloud and has its own place there; from that place it goes to the cloud's surface (or stays inside), sways
   with the cloud, and takes the light the cloud has there. So nothing is stored for a point, and as the cloud changes shape its points slide along. */
const DOTS = `${SCENE}
in vec4 box;                          // the middle of the box, and how many points it may have now
in float which;
uniform vec3 boxSize;
uniform float dotSize, skin, loose, dotLight, reach;
out vec3 tint; out float far; flat out float across;
uvec3 dice(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v;}
float rough(vec3 uv){return textureLod(field,uv,0.).r-.5;}
void main(){
  gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;tint=vec3(0.);far=0.;across=1.;
  uvec3 u=dice(uvec3(uint(gl_VertexID),uint(which),77u));
  vec3 r=vec3(u)/4294967295.,p=box.xyz+(r-.5)*boxSize;
  float own=smoothstep(0.,.12,1.-(float(gl_VertexID)+.5)/box.w);        // the last ones of a box come and go softly as you near it
  if(own<=0.)return;
  vec3 uv=coord(p);float d=rough(uv);
  if(abs(d)>.46)return;
  const float e=.09;
  vec3 g=vec3(rough(uv+vec3(e,0.,0.)/span)-rough(uv-vec3(e,0.,0.)/span),rough(uv+vec3(0.,e,0.)/span)-rough(uv-vec3(0.,e,0.)/span),rough(uv+vec3(0.,0.,e)/span)-rough(uv-vec3(0.,0.,e)/span))/(2.*e);
  float slope=dot(g,g);
  if(slope<.0025)return;
  float lies=float(u.x&1023u)/1023.,form=1.;vec3 n=-g/sqrt(slope);     // (which way the surface looks here)
  if(lies<skin){
    vec3 way=g/slope;
    p-=way*clamp(d-.04,-.42*sqrt(slope),.42*sqrt(slope));
    float d2=boundary(p,rough(coord(p)),true)-.05;
    p-=way*clamp(d2,-.2*sqrt(slope),.2*sqrt(slope));
    d=boundary(p,rough(coord(p)),true)-.05;
    if(abs(d)>.13)return;
    own*=1.-smoothstep(.06,.13,abs(d));
  }else{d=boundary(p,d,true);if(d<.03)return;}
  // where it is seen: the sway worked backwards
  vec3 pw=p;for(int i=0;i<3;i++)pw+=p-advect(pw);
  if(loose>0.){
    vec4 w=noise3(p*.21+vec3(0.,-seconds*.0015,0.)),v=noise3(p*1.1+vec3(seconds*.002,0.,0.));
    vec3 t=fract(vec3(u.yzx>>7u)/33554432.+.13)-.5;
    pw+=loose*loose*(t*(.25+2.2*smoothstep(.45,.75,w.r))+(v.gba-.5)*1.3+vec3(.3,.5,0.)*smoothstep(.5,.8,w.g));
  }
  vec3 o=pw-eye;float t=length(o);if(t<.03||t>reach)return;
  vec3 rd=o/t;
  if(lies<skin){if(dot(n,rd)>.3&&loose<.2)return;form=mix(.42,1.3,smoothstep(-.7,.9,dot(n,sun)));}      // the far side of a cloud would only show through the gaps
  vec3 front=vec3(sin(angles.x),0.,cos(angles.x)),right=vec3(front.z,0.,-front.x),up=vec3(0.,1.,0.)*cos(angles.y)-front*sin(angles.y),ahead=front*cos(angles.y)+vec3(0.,1.,0.)*sin(angles.y);
  float z=dot(o,ahead);if(z<.02)return;
  vec2 q=vec2(dot(o,right),dot(o,up))/tan(fov*.5);
  q=vec2(q.x*cos(roll)+q.y*sin(roll),q.y*cos(roll)-q.x*sin(roll));
  q.x*=resolution.y/resolution.x;
  if(abs(q.x)>z*1.03||abs(q.y)>z*1.03)return;
  float mu=clamp(dot(rd,sun),-1.,1.),phase=.22+.335*forwardPhase(mu,.64)+.043*forwardPhase(mu,.89)+.13*forwardPhase(mu,-.28);
  Lamp lit[8];for(int i=0;i<8;i++)lit[i]=Lamp(vec2(0.,1e6));
  vec3 light=scatter(p,mu,1.,phase)+neonOn(pw,p,rd,t,lit),air;
  skyLight(rd,mu,air);
  float fog=1.-exp(-.0062*haze*t);fog=1.-(1.-fog)*(1.-smoothstep(7.,min(38.,reach),t));
  tint=min(mix(light*dotLight*form*(.8+.4*r.y),air,fog),vec3(60.));
  far=t;across=dotSize*own*(.75+.5*r.z)*(1.+.35/(t+.15))*(1.-.35*smoothstep(4.,25.,t));
  if(across<.35)return;
  gl_PointSize=max(1.,across);
  const float N=.02,F=60.;
  gl_Position=vec4(q-2.*subpixel/resolution*z,(z*(F+N)-2.*F*N)/(F-N),z);
}`;
const DOT = `
precision highp float;
in vec3 tint; in float far; flat in float across;
layout(location=0) out vec4 frag; layout(location=1) out vec4 deep;
void main(){
  vec2 q=gl_PointCoord*2.-1.;
  if(across>2.2&&dot(q,q)>1.)discard;
  frag=vec4(tint,0.);deep=vec4(far,0.,0.,1.);
}`;
// what lies behind the points: the bare sky, or the cloud as it is drawn otherwise
const BEHIND = `${SCENE}
uniform sampler2D mist; uniform float misty; uniform vec2 small;
layout(location=0) out vec4 frag; layout(location=1) out vec4 deep;
void main(){
  deep=vec4(42.,0.,0.,1.);
  if(misty>0.){frag=textureLod(mist,(gl_FragCoord.xy+subpixel)/resolution-subpixel/small,0.);return;}
  vec3 rd=rayOf((2.*(gl_FragCoord.xy+subpixel)-resolution)/resolution.y),air;
  frag=vec4(min(skyLight(rd,clamp(dot(rd,sun),-1.,1.),air),vec3(60.)),1.);
}`;

/* Each frame is worked out for fewer pixels than are shown, a little differently every time. SETTLE lays it over the frames before, each moved to where the camera
   sees it now, so the picture gets fine and calm although you are flying. */
const SETTLE = `
precision highp float; precision highp sampler2D;
uniform sampler2D now, deepNow, old;
uniform vec2 resolution, small, subpixel, angles, oldAngles;
uniform vec3 step3;                       // how far the camera has moved since
uniform float fov, roll, oldFov, oldRoll, keep;
out vec4 frag;
${RAY}
vec4 squash(vec4 c){return vec4(c.rgb/(1.+max(c.r,max(c.g,c.b))),c.a);}
vec4 open(vec4 c){return vec4(c.rgb/max(1e-3,1.-max(c.r,max(c.g,c.b))),c.a);}
void main(){
  vec2 uv=gl_FragCoord.xy/resolution, at=uv-subpixel/small;
  vec4 c=squash(textureLod(now,at,0.)), lo=c, m1=vec4(0.), m2=vec4(0.);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec4 s=squash(textureLod(now,at+vec2(x,y)/small,0.));m1+=s;m2+=s*s;}
  m1/=9.;vec4 sd=sqrt(max(m2/9.-m1*m1,vec4(0.)));
  float t=textureLod(deepNow,at,0.).r;
  vec3 p=rayOf((2.*gl_FragCoord.xy-resolution)/resolution.y)*t+step3;
  vec3 f=vec3(sin(oldAngles.x),0.,cos(oldAngles.x)),r=vec3(f.z,0.,-f.x),u=vec3(0.,1.,0.)*cos(oldAngles.y)-f*sin(oldAngles.y),d=f*cos(oldAngles.y)+vec3(0.,1.,0.)*sin(oldAngles.y);
  float z=dot(p,d);
  vec2 q=vec2(dot(p,r),dot(p,u))/(max(z,1e-3)*tan(oldFov*.5));
  q=mat2(cos(oldRoll),-sin(oldRoll),sin(oldRoll),cos(oldRoll))*q;
  vec2 was=.5+.5*q*vec2(resolution.y/resolution.x,1.);
  float k=keep*step(1e-3,z)*step(0.,min(min(was.x,was.y),min(1.-was.x,1.-was.y)));
  if(k>0.){
    vec4 h=squash(textureLod(old,was,0.));
    h=clamp(h,m1-1.3*sd-.004,m1+1.3*sd+.004);
    c=mix(c,h,k);
  }
  frag=open(c);
}`;
const FINISH = `
precision highp float; precision highp sampler2D;
uniform sampler2D imageTex, seenA, seenB, deepTex;
uniform float dotted;                     // the clouds are points: a tube is hidden where a point lies before it
uniform vec2 resolution, emitter, small, angles;
uniform vec3 shaft, eye;
uniform float fov, roll, exposure, glow, sharpen, haze, white;
out vec4 frag;
${RAY}
${NEON}
vec3 film(vec3 x){
  x*=exp2(exposure);
  vec3 v=x*(1.32*x+.159)/(x*(1.32*x+.95)+.224);
  return pow(max(v,vec3(0.)),vec3(.48));
}
vec3 lightShafts(vec2 uv,float noise){
  vec2 ray=emitter-uv;
  float r=length(ray*vec2(resolution.x/resolution.y,1.));
  if(shaft.r<=.0||r>.96)return vec3(0.);
  float stop=min(.99,.41/max(r,.001)),flux=0.,lod=clamp(log2(resolution.y*.0018),.0,3.);
  for(int i=0;i<22;i++){
    float t=(float(i)+noise)/22.;
    vec2 p=uv+ray*(t*stop);
    float aperture=textureLod(imageTex,p,lod).a,base=textureLod(imageTex,p,lod+4.).a;
    flux+=max(0.,aperture-.83*base)*(.4+t);
  }
  return shaft*(flux/22.)*exp(-4.6*r)*(1.-smoothstep(.68,.96,r));
}
void main(){
  vec2 uv=gl_FragCoord.xy/resolution,e=uv-.5;
  float vig=1.-.47*dot(e,e),grain=fract(52.982*fract(dot(gl_FragCoord.yx,vec2(.06711056,.00583715))))-.5;
  vec3 rad=textureLod(imageTex,uv,0.).rgb;
  vec3 tubes=vec3(0.);
  if(count>0){
    vec4 a=vec4(0.),b=vec4(0.);
    for(int i=0;i<5;i++){vec2 o=(i==0?vec2(0.):i==1?vec2(1.,.4):i==2?vec2(-.4,1.):i==3?vec2(-1.,-.4):vec2(.4,-1.))*.9/small;a+=textureLod(seenA,uv+o,0.);b+=textureLod(seenB,uv+o,0.);}
    a/=5.;b/=5.;
    float dd[5];if(dotted>0.)for(int i=0;i<5;i++)dd[i]=textureLod(deepTex,uv+(i==0?vec2(0.):i==1?vec2(1.,.4):i==2?vec2(-.4,1.):i==3?vec2(-1.,-.4):vec2(.4,-1.))*1.2/resolution,0.).r;
    vec3 rd=rayOf((2.*gl_FragCoord.xy-resolution)/resolution.y);
    float px=2.*tan(fov*.5)/resolution.y;
    for(int i=0;i<count;i++){
      vec2 c=closest(eye,rd,i);
      if(c.y>1e5)continue;
      float s=i<4?a[i]:b[i-4];s*=smoothstep(.01,.06,s);
      if(dotted>0.){float f=0.;for(int k=0;k<5;k++)f+=step(c.y,dd[k]);s*=f*.2;}
      float r=nB[i].w,w=max(r,px*c.y*.8),soft=max(px*c.y,r*.35),far=nC[i].w+nD[i].y*5.;
      vec3 col=nB[i].rgb;
      float top=max(col.r,max(col.g,col.b));
      float core=(1.-smoothstep(w-soft*.6,w+soft*.9,c.x))*mix(1.,r/w,.7);
      float halo=1.5*(w+.02)/(c.x+w+.02)*exp(-c.x/nD[i].y);
      halo*=1.-smoothstep(.75,1.,length(cross(nA[i].xyz-eye,rd))/far);
      float hot=exp(-pow(c.x/w*1.9,2.))*white*clamp(top*1.4,0.,1.);
      tubes+=s*(mix(col*2.2,vec3(top*7.),hot)*core+col*halo);
    }
  }
  vec3 image=film(rad*vig+tubes),soft=film(textureLod(imageTex,uv,1.35).rgb*vig);
  vec3 bloom=film(textureLod(imageTex,uv,3.).rgb)*.64+film(textureLod(imageTex,uv,5.).rgb)*.36;
  vec3 more=max(bloom-.57,0.)*.21*glow;
  image+=sharpen*(film(rad*vig)-soft);
  frag=vec4(image+(more+lightShafts(uv,grain+.5))*(1.-image)+grain/255.,1.);
}`;
return {VOLUME, BAKE, TRACE, DOTS, DOT, BEHIND, SETTLE, FINISH};
})();
