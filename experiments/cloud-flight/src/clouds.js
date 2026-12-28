/* The clouds and their moods: which kinds there are, how each is put together from soft blobs, and the light and sky of each mood.
   From Cloud Lab by Lovis Odin (MIT, see LICENSE-cloud-lab.txt). Changed: every kind repeats for ever (spans that divide 1000 km), "towers" is new, and
   each kind says how high to fly (fly, in km) and how tall the way may be (room). Kinds that can also stand alone in the sky (One cloud) say where their middle is and
   how large they are against a single heap (one). */
'use strict';
const CloudFlight = {};
(() => {
// All distances are in kilometres.
const clouds = {
  towers: {kind:8, name:'Towers', span:[25,9,25], center:2.6, extinction:30, fly:1.9, room:1.3},
  sea: {kind:7, name:'Sea of clouds', span:[25,7,25], center:1.3, extinction:21, fly:2.2, room:.5},
  stratocumulus: {kind:5, name:'Broken deck', span:[20,6,20], center:1.1, extinction:20, fly:1.55, room:.5},
  cumulus: {kind:0, name:'Single clouds', span:[12.5,7.5,12.5], center:2, extinction:36, fly:1.9, room:1.1, one:[1.95,1]},
  cumulonimbus: {kind:1, name:'Thunderheads', span:[20,14,20], center:5, extinction:24, fly:4.6, room:2.2, one:[4.7,1.9]},
  supercell: {kind:6, name:'Supercell', span:[25,12,25], center:3.3, extinction:27, fly:2.4, room:1.4, one:[3.7,2]},
  mammatus: {kind:4, name:'Hanging canopy', span:[20,9,20], center:2.2, extinction:19, fly:1.35, room:.6},
  lenticular: {kind:3, name:'Wave clouds', span:[12.5,8,12.5], center:2, extinction:19, fly:2.1, room:.8, one:[2.1,1]},
  cirrus: {kind:2, name:'Ice streamers', span:[20,9,20], center:3, extinction:2.25, fly:2.6, room:1}
};
// Linear RGB. Separate sky, scattered skylight and key spectra let the cloud
// keep a cool fill even when the direct beam is strongly reddened.
const lighting = {
  alpine: {name:'High altitude', bearing:73, elevation:38,
    zenith:[.006,.062,.215], horizon:[.52,.89,1.32], below:[.076,.22,.47],
    direct:[2.68,2.53,2.32], sky:[.32,.52,.83], bounce:[.13,.16,.23], mist:.62, halo:.32},
  silver: {name:'Silver lining', bearing:-11, elevation:12.4,
    zenith:[.008,.029,.082], horizon:[.17,.26,.38], below:[.042,.076,.135],
    direct:[2.44,2.43,2.36], sky:[.29,.4,.6], bounce:[.072,.092,.14], mist:.77, halo:1.06},
  dawn: {name:'Pastel dawn', bearing:-54, elevation:7,
    zenith:[.049,.135,.38], horizon:[1.35,.77,.62], below:[.167,.137,.29],
    direct:[3.45,1.49,.93], sky:[.62,.52,.91], bounce:[.21,.147,.24], mist:.86, halo:.67},
  gold: {name:'Golden hour', bearing:56, elevation:13,
    zenith:[.009,.061,.185], horizon:[.96,.69,.49], below:[.047,.121,.248],
    direct:[4.84,2.27,.89], sky:[.24,.37,.65], bounce:[.089,.105,.152], mist:1.04, halo:.92},
  ember: {name:'Afterglow', bearing:-19, elevation:2,
    zenith:[.012,.015,.056], horizon:[1.17,.228,.071], below:[.061,.024,.064],
    direct:[5.85,1.04,.25], sky:[.255,.153,.34], bounce:[.112,.039,.056], mist:1.15, halo:1.14},
  storm: {name:'Storm light', bearing:32, elevation:9,
    zenith:[.01,.025,.041], horizon:[.257,.334,.34], below:[.022,.051,.077],
    direct:[1.71,1.64,1.29], sky:[.11,.19,.26], bounce:[.056,.076,.1], mist:1.32, halo:.745},
  moon: {name:'Moonlight', bearing:21, elevation:11.5,
    zenith:[.002,.004,.016], horizon:[.037,.08,.16], below:[.003,.009,.034],
    direct:[.292,.51,.84], sky:[.047,.093,.2], bounce:[.011,.021,.041], mist:.78, halo:.52}
};
function generator(seed) {
  let n=seed>>>0;
  return ()=>{
    n=(n+0x6D2B79F5)>>>0;
    let v=Math.imul(n^(n>>>15),1|n);
    v^=v+Math.imul(v^(v>>>7),61|v);
    return ((v^(v>>>14))>>>0)/4294967296;
  };
}

const grid=[112,80,112];
// Splat ellipsoidal distance fields into a coarse scaffold once per seed.
// The edge width is expressed in km so that tiny lobes can break into mist.
function scaffold({span,center}){
  const [nx,ny,nz]=grid;
  const data=new Uint8Array(nx*ny*nz), lobes=[];
  const [sx,sy,sz]=span.map((s,i)=>grid[i]/s);
  function puff(x,y,z,rx,ry,rz,k=.095){
    lobes.push(x,y,z,rx,ry,rz,k);
    const r=Math.min(rx,ry,rz);
    const gain=127.5/.84, rel=1+Math.min(.86,.49/r);
    const cx=x*sx+nx*.5-.5,cy=(y-center)*sy+ny*.5-.5,cz=z*sz+nz*.5-.5;
    const ax=rx*sx,ay=ry*sy,az=rz*sz;
    const x0=Math.max(0,Math.floor(cx-ax*rel)),x1=Math.min(nx,Math.ceil(cx+ax*rel)+1);
    const y0=Math.max(0,Math.floor(cy-ay*rel)),y1=Math.min(ny,Math.ceil(cy+ay*rel)+1);
    const z0=Math.max(0,Math.floor(cz-az*rel)),z1=Math.min(nz,Math.ceil(cz+az*rel)+1);
    const width=k*gain;
    for(let l=z0;l<z1;l++){
      const dz=((l-cz)/az)**2;
      for(let j=y0;j<y1;j++){
        const d=dz+((j-cy)/ay)**2;
        if(d>rel*rel)continue;
        let i=(l*ny+j)*nx+x0;
        for(let m=x0;m<x1;m++,i++){
          const dist=(d+((m-cx)/ax)**2);
          if(dist>rel*rel)continue;
          const v=127.5+gain*r*(1-Math.sqrt(dist));
          const b=data[i];
          const t=Math.max(0,width-Math.abs(b-v));
          data[i]=Math.min(255,Math.max(v,b)+.25*t*t/width+.5);
        }
      }
    }
  }
  return {data,puff,lobes};
}
function cumulus({puff,rand,jitter}){
  const tilt=jitter(.17);
  const crown=jitter(.42);
  function head(x,y,z,r,h,d,n){
    puff(x,y,z,r,h,d);
    for(let i=0;i<n;i++){
      const a=rand()*Math.PI*2, v=rand()*1.44-.52, u=Math.sqrt(1-v*v);
      const size=.19+rand()*.34;
      const spread=1-size*.67+rand()*.23;
      const b=r*size;
      puff(x+r*spread*u*Math.cos(a),y+h*v*spread,z+d*u*Math.sin(a)*spread,
            b,b*(.78+rand()*.51),b*(.84+rand()*.3),.063);
    }
  }
  // Low horizontal shelf, then a series of updrafts of unequal age.
  puff(0,.48,.05,2.9,.63,1.63);
  for(let i=0;i<23;i++){
    const x=jitter(3.12), r=.38+rand()*.65;
    const z=jitter(1.35)*Math.sqrt(1-(x/3.5)**2);
    puff(x,.32+rand()*.28,z,r*1.33,.36+r*.25,r*.96);
  }
  for(const [x,y,z,r,h,d,n] of [
    [-2.47,.84,.07,.83,.68,.83,13],[-1.84,1.27,.35,.85,.84,.89,12],
    [-1.25,1.18,-.61,.77,.90,.83,13],[-.72,1.87,.11,1.16,1.46,1.15,19],
    [-.58,3,.22,1.02,1.12,.97,18],[.47,1.85,.43,1.27,1.54,1.34,18],
    [.75,2.78,.53,.86,.91,.98,15],[.17,1.21,-1.03,1.03,1.14,.89,17],
    [1.51,1.5,-.44,1.06,1.11,.96,17],[2.3,1,.3,.88,.89,.72,14],
    [3.1,.6,.25,.62,.48,.57,8]
  ]){
    const s=1+jitter(.135);
    head(x+jitter(.23)+tilt*y,y+jitter(.15)+crown*Math.max(0,y-1)*.5,z+jitter(.26),r*s,h*s,d*s,n);
  }
  for(let i=0;i<26;i++){
    const a=rand()*Math.PI*2;
    const b=.16+.43*rand();
    puff(3.57*Math.cos(a)+jitter(.46),rand()*.76,1.92*Math.sin(a)+jitter(.32),b,.47*b,b*.7);
  }
}
function cumulonimbus({puff,rand,jitter}){
  // Plumes overshoot the stable layer while the ice cap spreads downwind.
  const shear=.86+jitter(.58);
  puff(-.72,.91,0,5.08,1.19,3.02);
  for(let i=0;i<34;i++){
    const x=jitter(4.6), z=jitter(1.96);
    const h=.75+rand()**2*3.57;
    puff(x,.61*h,z,.72+rand(),.63*h,.67+rand());
  }
  for(let i=0;i<17;i++){
    const a=i*2.399, w=rand()*2.37;
    const x=-1.9+w*Math.cos(a),z=w*Math.sin(a);
    const h=8.69-w*.84+jitter(1.26);
    const r=1.03+jitter(.34);
    puff(x+shear*.5,h*.51,z,r,h*.51,r);
    for(let j=0;j<14;j++){
      const y=1.06+rand()*(h-.72), b=.46+rand()*.69;
      puff(x+shear*y*.137+jitter(r),y,z+jitter(r),b,b*1.21,b,.17);
    }
  }
  puff(.67,8.3,.49,7.12,1.07,3.6,.2);
  for(let i=0;i<26;i++){
    const x=jitter(5.86)+.78;
    const r=rand()*.91+.53;
    puff(x,8.26+jitter(.42),jitter(2.18),r*2,r*.58,r,.14);
  }
  puff(-1.33,9.03,-.35,2.3,1.23,1.74);
}
function cirrus({puff,jitter,rand}){
  // Guides get drawn out into ice fibres by the shear field in the shader.
  for(let i=0;i<17;i++){
    const x=jitter(4.1),y=3+jitter(1.51),z=jitter(4.2);
    const l=2.24+rand()*3.7;
    puff(x,y,z,l,.27+rand()*.24,.57+rand()*1.51);
    puff(x-l*.64,y-.04,z,l*.62,.24,.6);
  }
}
function lenticular({puff,rand,jitter}){
  const layers=4+Math.floor(2*rand());
  const shift=jitter(.62);
  for(let i=0;i<layers;i++){
    const t=i/(layers-1);
    const r=4.2-t*1.17+.79*Math.sin(t*4.64)+jitter(.31);
    const y=1.02+2.41*t;
    const x=shift*(i-1)+jitter(.28);
    puff(x,y,jitter(.24),r,.25+(1-t)*.16,r*.67);
    puff(x+.12,y-.12,jitter(.15),r*.84,.21,r*.56);
  }
}
function mammatus({puff,jitter,rand}){
  puff(0,4.23,1.44,8.82,1.10,7.42);
  // A suspended cellular canopy with pendant lobes of varying depth.
  for(let j=-3;j<=6;j++)for(let i=-5;i<=5;i++){
    const x=1.57*(i+.5*(j&1))+jitter(.34);
    const z=j*1.42+jitter(.39);
    if(Math.hypot(x*.93,z-1.7)>7.95+jitter(.8))continue;
    const r=.70+rand()*.4;
    const h=1.17+rand()*1.09+.18*Math.sin(i*.9+j*.64);
    puff(x,3.29+jitter(.23),z,r,h,r*.96,.14);
    if(rand()<.32)puff(x+.57,3.18,z-.51,r*.58,h*.78,r*.52,.15);
  }
}
function stratocumulus({puff,rand,jitter}){
  // Rows of shallow cells alternate with clear slots.
  for(let i=-5;i<=5;i++)for(let j=-6;j<=6;j++){
    if(rand()<.21)continue;
    const x=i*2.12+jitter(.73);
    const z=j*1.86+.48*Math.sin(x*.92+j*.8)+jitter(.23);
    const r=.66+rand()*.84;
    puff(x,.83+jitter(.13),z,1.36*r,.54*r,.75*r,.14);
    puff(x-.63,.94+jitter(.24),z+.16,r,.47*r,.57*r);
  }
}
function supercell({puff,rand,jitter}){
  // A low wall cloud, flared mesocyclone and spiral bands of scud.
  puff(-.53,3.7,0,3.9,3,3.7);
  puff(.24,6.3,.34,8.64,1.45,6.23);
  puff(-1.21,1.23,-.6,2.07,1.14,1.86);
  for(let i=0;i<90;i++){
    const a=i*.37, h=.5+rand()*5.32;
    const w=1.19+h*.9+jitter(.43),b=.51+rand()*1.04;
    puff(-1+h*.22+Math.cos(a)*w,h,Math.sin(a)*w*.83,b*1.36,b*.53,b*1.23,.12);
  }
  for(let i=0;i<22;i++){
    const a=i*.22;
    puff(-.48+2.97*Math.cos(a),1.15+jitter(.43),2.67*Math.sin(a),.77,.46+rand()*.51,.81);
  }
}
function sea({puff,rand,jitter}){
  // Long swell is computed in the shader. These towers breach its surface.
  for(let i=0;i<138;i++){
    const x=jitter(12),z=jitter(12),r=.34+rand()*1.42;
    const h=.52+rand()**3*1.74;
    puff(x,1.05,z,r,h,r,.21);
    puff(x+.59,1.08+h*.35,z+.34,r*.61,h*.59,r*.6);
  }
}
// [ours] towers of every size in one stretch of sky, with low scraps between them; whatever crosses the edge comes in again on the other side
function towers({puff:lay,rand,jitter}){
  const W=clouds.towers.span[0],near=5;
  const puff=(x,y,z,rx,ry,rz,k)=>{for(const a of [-W,0,W])for(const b of [-W,0,W])if(Math.abs(x+a)<W/2+near&&Math.abs(z+b)<W/2+near)lay(x+a,y,z+b,rx,ry,rz,k)};
  const spots=[];
  for(let n=0;n<400&&spots.length<11;n++){
    const s=.55+rand()**1.6*1.05,x=jitter(W/2),z=jitter(W/2),away=(a,b)=>{const d=Math.abs(a-b);return Math.min(d,W-d)};
    if(spots.every(([a,b,r])=>Math.hypot(away(a,x),away(b,z))>1.9*(r+s)))spots.push([x,z,s]);
  }
  for(const [cx,cz,s] of spots){
    const tall=(1.5+rand()*2.6)*s,lean=jitter(.35),n=5+Math.floor(rand()*5);
    puff(cx,.42,cz,2.1*s,.5,1.9*s);
    for(let i=0;i<n;i++){
      const u=i/(n-1),a=rand()*Math.PI*2,w=(1-u*.75)*1.25*s*Math.sqrt(rand());
      const x=cx+Math.cos(a)*w+lean*u*tall,z=cz+Math.sin(a)*w,y=.5+u*tall,r=(1.05-.45*u)*s*(.8+rand()*.4);
      puff(x,y,z,r,r*(1+rand()*.4),r);
      for(let j=0;j<11;j++){
        const b=rand()*Math.PI*2,v=rand()*1.5-.5,q=Math.sqrt(Math.max(0,1-v*v)),k=r*(.22+rand()*.34);
        puff(x+r*q*Math.cos(b),y+r*v,z+r*q*Math.sin(b),k,k*(.8+rand()*.5),k,.063);
      }
    }
  }
  for(let i=0;i<70;i++){
    const r=.2+rand()**2*.8;
    puff(jitter(W/2),.3+rand()*.5,jitter(W/2),r*1.6,r*.5,r*1.3,.12);
  }
}
const recipes={towers,cumulus,cumulonimbus,cirrus,lenticular,mammatus,stratocumulus,supercell,sea};
function buildForm(id,seed){
  const rand=generator(seed);
  const jitter=amount=>(2*rand()-1)*amount;
  const {data,puff,lobes}=scaffold(clouds[id]);
  const offset=[rand(),rand(),rand()];
  recipes[id]({puff,rand,jitter});
  return {data,offset,lobes:Float32Array.from(lobes)};
}

Object.assign(CloudFlight,{clouds,lighting,buildForm,formGrid:grid,generator});
})();
