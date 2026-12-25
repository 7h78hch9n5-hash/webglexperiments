/* Eternal Recurrence: the gallery's Eternal Recurrence as a layer (from experiments/eternal-recurrence): thousands of circles packed
   against each other, their spacing set by a field (noise, cells, a growing pattern, an orb, soft bodies, waves, your own words), so they
   fall into rows like a fingerprint. Drawn as dots, shapes or letters, joined by threads, with trails, a colour split and a glow.
   [studio]: laid out at 1080 lines whatever the size of the picture; every chance comes from numbers; the drifts are read from the clock.
   The packing remembers, so after a jump it is settled and its last moments are run first: a moment always comes up the same way, though
   single circles may lie elsewhere than after playing into it. While you scrub a quick version shows. When playback loops, the packing
   flows on instead of starting over (a render always starts over). Ground can be see-through. Left out: the headline, loading a picture,
   the seamless loop; its Tiles are an effect of their own now (effects/tiles.js). */
import { program, draw, target, bindTarget } from '../core/gl.js';
import { hash1, watch } from './util.js';

const octF = v => v.toFixed(1), int = v => v.toFixed(0);
/* what the circles are packed against */
const TYPES = [
  { id:'noise',  name:'Noise',        desc:'Warped fractal noise. Soft, folded, organic forms.' },
  { id:'cells',  name:'Cellular',     desc:'Voronoi cells. Distinct pebbles with shared walls; rows pile up along the seams.' },
  { id:'rd',     name:'Reaction–diffusion', desc:'Gray–Scott chemistry simulated live. Grows fingerprints, mazes, coral and spots, and keeps evolving.' },
  { id:'ridged', name:'Ridged',       desc:'Ridged multifractal noise. Sharp creases and mountain-range spines with soft valleys.' },
  { id:'orb',    name:'Orb',          desc:'One turbulent circle wandering the canvas. Rows wrap its edge like contour lines, and the edge boils as it moves.' },
  { id:'meta',   name:'Metaballs',    desc:'Soft bodies drifting on slow orbits, merging and separating.' },
  { id:'waves',  name:'Interference', desc:'Circular waves from wandering sources. Rings, beats and moiré.' },
  { id:'shape',  name:'Text', desc:'Packs circles into your own text.' },
];
/* good starting points for the shared controls, field by field */
const TYPE_PRESETS = {
  noise:  { scale:3.4, warp:1.05, warpScale:.62, flat:1.9, thresh:-0.14, contrast:.95 },
  cells:  { scale:3.2, warp:.5,   warpScale:.5,  flat:1.3, thresh:-0.25, contrast:1.0 },
  rd:     { scale:3.4, warp:.35,  warpScale:.4,  flat:1.6, thresh:0.12,  contrast:1.1 },
  ridged: { scale:2.6, warp:.8,   warpScale:.5,  flat:1.4, thresh:-0.15, contrast:1.0 },
  orb:    { scale:3.4, warp:.2,   warpScale:.8,  flat:1.1, thresh:-0.3,  contrast:1.15 },
  meta:   { scale:3.4, warp:.45,  warpScale:.6,  flat:1.0, thresh:-0.1,  contrast:1.0 },
  waves:  { scale:3.4, warp:.3,   warpScale:.5,  flat:1.3, thresh:0.05,  contrast:.9 },
  shape:  { scale:3.4, warp:.18,  warpScale:.8,  flat:1.0, thresh:-0.2,  contrast:1.2 },
};
const TYPE_PARAMS = {
  noise: [
    { k:'oct', l:'Detail', min:1, max:6, step:.05, d:3.6, fmt:octF },
  ],
  cells: [
    { k:'cellJitter', l:'Irregularity',    min:0, max:1, step:.01, d:.9 },
    { k:'cellWall',   l:'Walls vs. cells', min:0, max:1, step:.01, d:.35 },
    { k:'cellSpeed',  l:'Cell drift',      min:0, max:2, step:.01, d:.35 },
  ],
  rd: [
    { k:'rdFeed',    l:'Feed',          min:.01,  max:.09, step:.0005, d:.037, fmt:v=>v.toFixed(4) },
    { k:'rdKill',    l:'Kill',          min:.045, max:.07, step:.0002, d:.060, fmt:v=>v.toFixed(4) },
    { k:'rdDensity', l:'Pattern scale', min:6,    max:60,  step:.5,    d:22,   fmt:v=>(22/v).toFixed(2)+'×' },
    { k:'rdSteps',   l:'Growth speed',  min:0,    max:24,  step:1,     d:8,    fmt:v=>v>0? v.toFixed(0)+' / frame':'frozen' },
  ],
  ridged: [
    { k:'ridgeOct',   l:'Detail',           min:1,  max:6,   step:.05, d:4, fmt:octF },
    { k:'ridgeSharp', l:'Crease sharpness', min:.5, max:5,   step:.05, d:2 },
    { k:'ridgeGain',  l:'Branching',        min:0,  max:2.5, step:.01, d:1.1 },
  ],
  orb: [
    { k:'orbSize',      l:'Radius',           min:.06, max:.7,  step:.005, d:.3 },
    { k:'orbRim',       l:'Rim width',        min:.03, max:1.2, step:.01,  d:.45 },
    { k:'orbTurb',      l:'Turbulence',       min:0,   max:.9,  step:.01,  d:.24 },
    { k:'orbTurbScale', l:'Turbulence scale', min:.3,  max:6,   step:.05,  d:1.7 },
    { k:'orbTurbSpeed', l:'Boil speed',       min:0,   max:2,   step:.01,  d:.4 },
    { k:'orbInner',     l:'Inner texture',    min:0,   max:1,   step:.01,  d:.2 },
    { k:'orbWander',    l:'Roam',             min:0,   max:1,   step:.01,  d:.65 },
    { k:'orbSpeed',     l:'Travel speed',     min:0,   max:1,   step:.005, d:.1 },
  ],
  meta: [
    { k:'metaCount', l:'Bodies',         min:1,   max:14,  step:1,    d:6, fmt:int },
    { k:'metaSize',  l:'Body size',      min:.04, max:.5,  step:.005, d:.17 },
    { k:'metaSpeed', l:'Orbit speed',    min:0,   max:1.5, step:.01,  d:.22 },
    { k:'metaSharp', l:'Edge sharpness', min:.2,  max:6,   step:.05,  d:1.4 },
  ],
  waves: [
    { k:'waveCount', l:'Sources',      min:1,   max:7,  step:1,    d:3, fmt:int },
    { k:'waveLen',   l:'Wavelength',   min:.03, max:.6, step:.005, d:.17 },
    { k:'waveSpeed', l:'Wave speed',   min:0,   max:1,  step:.01,  d:.12 },
    { k:'waveDrift', l:'Source drift', min:0,   max:1,  step:.01,  d:.15 },
  ],
  shape: [
    { k:'shapeSize', l:'Size',     min:.2, max:2.5, step:.01, d:.95 },
    { k:'shapeBlur', l:'Softness', min:0,  max:40,  step:.5,  d:9, fmt:v=>v.toFixed(1)+' px' },
  ],
};
const EXTRA = {
  shape: [
    { k:'stroke',     l:'Stroke',      min:.08, max:1,   step:.01, d:.35 },
    { k:'stretch',    l:'Stretch',     min:1,   max:5,   step:.05, d:1, fmt:v=>v.toFixed(2)+'×' },
    { k:'shapeAngle', l:'Angle',       min:0,   max:180, step:1,   d:0, fmt:v=>v.toFixed(0)+'°' },
    { k:'spin',       l:'Spin speed',  min:0,   max:3,   step:.01, d:.5 },
  ],
  sparkle: [
    { k:'sparkAmt',   l:'Amount',     min:0,   max:1,   step:.01, d:.75 },
    { k:'sparkRest',  l:'Rest level', min:.05, max:1,   step:.01, d:.5, fmt:v=>Math.round(v*100)+'%' },
    { k:'sparkSpeed', l:'Speed',      min:.02, max:4,   step:.01, d:.6, fmt:v=>v.toFixed(2)+' / s' },
    { k:'sparkSharp', l:'Sharpness',  min:0,   max:1,   step:.01, d:.6 },
    { k:'sparkGlow',  l:'Extra glow', min:0,   max:4,   step:.05, d:1.2, fmt:v=>'+'+Math.round(v*100)+'%' },
    { k:'sparkSwell', l:'Swell',      min:0,   max:1.5, step:.01, d:.35, fmt:v=>'+'+Math.round(v*100)+'%' },
    { k:'sparkShare', l:'Share',      min:.01, max:1,   step:.01, d:.35, fmt:v=>Math.round(v*100)+'%' },
    { k:'sparkWave',  l:'Wavelength', min:.03, max:1,   step:.01, d:.22 },
  ],
  letter: [
    { k:'letterRate', l:'Cycle speed', min:0, max:12, step:.1, d:2, fmt:v=>v>0?v.toFixed(1)+' / s':'still' },
  ],
  colour: [
    { k:'colSpread', l:'Spread',      min:0, max:3,  step:.01, d:1 },
    { k:'colShift',  l:'Offset',      min:-1, max:1, step:.005, d:0 },
    { k:'colCycle',  l:'Cycle speed', min:0, max:.5, step:.005, d:0, fmt:v=>v>0?(1/v).toFixed(1)+' s':'off' },
    { k:'colWhite',  l:'Whiten',      min:0, max:1,  step:.01, d:.12 },
  ],
  touch: [
    { k:'touchRadius',   l:'Radius',   min:30, max:320, step:1,   d:120, fmt:v=>v.toFixed(0)+' px' },
    { k:'touchStrength', l:'Strength', min:0,  max:3,   step:.01, d:1 },
    { k:'touchRelease',  l:'Release',  min:0,  max:3,   step:.02, d:.3, fmt:v=>v>0?v.toFixed(2)+' s':'instant' },
    { k:'touchSpring',   l:'Spring back', min:0, max:1, step:.01, d:.75, fmt:v=>v>0?v.toFixed(2):'off: marks stay' },
  ],
};
const GROUPS = [
  { name:'Field', items:[
    { k:'scale',     l:'Field scale', min:.5, max:14, step:.05, d:3.4 },
    { k:'warp',      l:'Swirl',       min:0,  max:2.5,step:.01, d:1.05 },
    { k:'warpScale', l:'Swirl size',  min:.1, max:2.5,step:.01, d:0.62 },
    { k:'flat',      l:'Flatten',     min:0,  max:5,  step:.05, d:1.9 },
    { k:'seed',      l:'Seed',        min:0,  max:100,step:.1,  d:21.5, fmt:v=>v.toFixed(1) },
  ]},
  { name:'Packing', items:[
    { k:'count',    l:'Circles',        min:600, max:16000, step:100, d:9000, fmt:int },
    { k:'contrast', l:'Size variation', min:0,   max:2.4,  step:.01, d:0.95 },
    { k:'tight',    l:'Tightness',      min:.35, max:1.05, step:.01, d:0.84 },
    { k:'iters',    l:'Relax passes',   min:1,   max:6,    step:1,   d:3, fmt:int },
    { k:'strength', l:'Relax force',    min:.05, max:1,    step:.01, d:0.55 },
  ]},
  { name:'Visibility', items:[
    { k:'thresh',    l:'Coverage',    min:-.9,  max:.9, step:.01,  d:-0.14, fmt:v=>(-v).toFixed(2) },
    { k:'falloff',   l:'Edge width',  min:.005, max:.8, step:.005, d:0.05 },
    { k:'ease',      l:'Ease in/out', min:0,    max:3,  step:.02,  d:0.7, fmt:v=>v>0?v.toFixed(2)+' s':'instant' },
    { k:'fadeOut',   l:'Fade out',    min:0,    max:1,  step:.01,  d:0.5 },
    { k:'shrinkOut', l:'Shrink out',  min:0,    max:1,  step:.01,  d:1.0 },
  ]},
  { name:'Circles', items:[
    { k:'fill',     l:'Fill',       min:.08, max:1,  step:.01, d:0.40 },
    { k:'uniform',  l:'Uniformity', min:0,   max:1,  step:.01, d:0.72 },
    { k:'minDot',   l:'Min size',   min:0,   max:3,  step:.01, d:0.10, fmt:v=>v.toFixed(2)+' px' },
    { k:'maxDot',   l:'Max size',   min:.5,  max:16, step:.1,  d:4.5,  fmt:v=>v.toFixed(1)+' px' },
    { k:'softF',    l:'Edge',       min:.02, max:1,  step:.01, d:0.30 },
    { k:'exposure', l:'Exposure',   min:.1,  max:3,  step:.01, d:1.0 },
  ]},
  { name:'Threads', items:[
    { k:'threads',          l:'Brightness',    min:0,   max:2,   step:.01, d:0.4, fmt:v=>v>0?v.toFixed(2):'off' },
    { k:'threadOpacity',    l:'Opacity',       min:0,   max:1,   step:.01, d:1, fmt:v=>Math.round(v*100)+'%' },
    { k:'threadColMix',     l:'Colour mix',    min:0,   max:1,   step:.01, d:0,
      fmt:v=>v<.01?'circle colours':(v>.99?'thread colour':Math.round(v*100)+'% thread') },
    { k:'threadWidth',      l:'Thickness',     min:.2,  max:4,   step:.05, d:0.6, fmt:v=>v.toFixed(2)+' px' },
    { k:'threadReach',      l:'Reach',         min:1,   max:2.6, step:.01, d:1.35, fmt:v=>v.toFixed(2)+'×' },
    { k:'threadMax',        l:'Links per dot', min:1,   max:6,   step:1,   d:3, fmt:int },
    { k:'threadBias',       l:'Direction',     min:-1,  max:1,   step:.01, d:0,
      fmt:v=>Math.abs(v)<.03?'any':(v>0?'along rows '+v.toFixed(2):'across rows '+(-v).toFixed(2)) },
    { k:'threadFade',       l:'Length fade',   min:0,   max:1,   step:.01, d:0.6 },
    { k:'threadGap',        l:'Gap at dots',   min:0,   max:2,   step:.01, d:0 , fmt:v=>v.toFixed(2)+'×' },
    { k:'threadPulse',      l:'Pulse',         min:0,   max:1,   step:.01, d:0 },
    { k:'threadPulseSpeed', l:'Pulse speed',   min:0,   max:2,   step:.01, d:0.35 },
    { k:'threadPulseLen',   l:'Pulse length',  min:.02, max:.6,  step:.01, d:0.14 },
  ]},
  { name:'Glow', items:[
    { k:'glow',       l:'Intensity', min:0,  max:3,  step:.01, d:0.7 },
    { k:'glowRadius', l:'Radius',    min:.3, max:3,  step:.01, d:1.4 },
    { k:'glowThresh', l:'Threshold', min:0,  max:.9, step:.01, d:0.15 },
  ]},
  { name:'RGB split', items:[
    { k:'split',    l:'Amount',      min:0, max:.8, step:.005, d:0.18, fmt:v=>v>0?v.toFixed(2)+' s':'off' },
    { k:'splitMax', l:'Max offset',  min:0, max:40, step:.5,   d:12,   fmt:v=>v.toFixed(1)+' px' },
  ]},
  { name:'Feedback', items:[
    { k:'fbAmount', l:'Persistence', min:0,   max:.985, step:.005, d:0.7 },
    { k:'fbZoom',   l:'Zoom',        min:-.3, max:.3,   step:.005, d:0,   fmt:v=>(v>=0?'+':'')+v.toFixed(3)+' /s' },
    { k:'fbRotate', l:'Rotate',      min:-45, max:45,   step:.5,   d:0,   fmt:v=>v.toFixed(1)+'° /s' },
    { k:'fbBlend',  l:'Blend',       min:0,   max:1,    step:.01,  d:0,   fmt:v=>v<.02?'lighten':(v>.98?'add':v.toFixed(2)) },
  ]},
  { name:'Motion', items:[
    { k:'speed',      l:'Flow speed',   min:0, max:1.2, step:.005, d:0.12 },
    { k:'morph',      l:'Morph',        min:0, max:1.2, step:.005, d:0.16 },
    { k:'breath',     l:'Breath depth', min:0, max:.35, step:.002, d:0.055 },
    { k:'breathRate', l:'Breath rate',  min:0, max:.5,  step:.005, d:0.05, fmt:v=>v>0?(1/v).toFixed(0)+'s':'off' },
  ]},
  { name:'Streaming', items:[
    { k:'stream',      l:'Speed',       min:-150, max:150, step:1,   d:0, fmt:v=>v===0?'off':v.toFixed(0)+' px/s' },
    { k:'streamAlong', l:'Follow rows', min:0,    max:1,   step:.01, d:.8 },
    { k:'streamScale', l:'Current size',min:.2,   max:6,   step:.05, d:1.5, fmt:v=>(1/v).toFixed(2) },
  ]},
];
const TIPS = {
  scale:"How many forms fit across the picture. Higher brings in more, smaller shapes; lower zooms in on a few large ones.",
  warp:"Folds the field back into itself. At 0 you get the raw field; higher values curl it into petal and fingerprint shapes.",
  warpScale:"Size of the swirl's own pattern. Low values give long, sweeping bends; high values give tight curls.",
  flat:"Pushes the field toward flat plateaus with quick transitions. Higher makes forms read as distinct shapes instead of soft cloud.",
  seed:"Moves to a different part of the pattern. Same settings, a new composition.",
  oct:"Layers of finer noise stacked on top. More detail wrinkles the form edges; less keeps shapes broad and smooth.",
  cellJitter:"How far each cell's centre strays from a regular grid. At 0 cells line up in squares; at 1 they're fully irregular.",
  cellWall:"Blend between filled cells and their walls. Low shows rounded pebbles; high traces the network of seams between them.",
  cellSpeed:"How fast cell centres wander, reshaping the whole mosaic.",
  rdFeed:"How fast the pattern is replenished. Small changes shift it between spots, stripes, mazes and coral. Try the presets first.",
  rdKill:"How fast the pattern decays. Works together with Feed; tiny changes matter a lot.",
  rdDensity:"How finely the simulation is laid across the field. Higher gives finer lines.",
  rdSteps:"Simulation steps per frame. Higher grows and evolves the pattern faster at some cost to frame rate. 0 freezes it.",
  ridgeOct:"Layers of finer creases on top of the main ridges.",
  ridgeSharp:"How knife-edged the ridge crests are. Higher gives thinner, sharper spines.",
  ridgeGain:"How much each ridge seeds finer ridges along itself. Higher gives branching, eroded detail.",
  orbSize:"Size of the circle relative to the picture's short side.",
  orbRim:"How far in from the edge the rows keep following the outline. Wide gives many concentric rings; narrow gives a crisp rim around an even interior.",
  orbTurb:"How much the edge wobbles and bulges away from a perfect circle.",
  orbTurbScale:"Size of the wobbles. Low gives a few broad lobes; high gives many small ripples.",
  orbTurbSpeed:"How fast the edge churns and reshapes.",
  orbInner:"Breaks up the interior with soft internal forms so it isn't a uniform disc.",
  orbWander:"How much of the canvas the circle roams across. At 0 it stays centred.",
  orbSpeed:"How fast the circle travels along its path.",
  metaCount:"Number of soft bodies drifting around.",
  metaSize:"Radius of each body relative to the picture.",
  metaSpeed:"How fast the bodies travel on their orbits.",
  metaSharp:"How abruptly bodies end. Low lets them melt into each other; high keeps crisp outlines.",
  waveCount:"Number of wave sources. One gives clean rings; several interfere into beats and moiré.",
  waveLen:"Distance between rings, relative to the picture.",
  waveSpeed:"How fast rings travel outward from each source.",
  waveDrift:"How fast the sources themselves wander.",
  shapeSize:"Size of your text relative to the picture.",
  shapeBlur:"How far the shape's edge spreads. Higher makes rows ripple outward from the outline like contour lines.",
  count:"Total number of circles. More gives finer dots and tighter rows but costs speed. Changing it packs them again.",
  contrast:"How strongly the field changes each circle's spacing. At 0 you get even honeycomb packing; higher creates dense rows next to open areas.",
  tight:"How much of the plane the circles try to cover. Higher squeezes them closer together.",
  iters:"The most relaxation passes per frame. Passes stop early once the packing has settled, so a higher ceiling mostly costs time while things are moving.",
  strength:"How far overlapping circles get pushed apart each pass. Higher settles faster but can shimmer.",
  thresh:"How much of the field is revealed. Higher shows more forms; lower leaves more black.",
  falloff:"Width of the band at a form's edge where circles are partway in. Small keeps edges crisp.",
  ease:"How long a circle takes to appear or vanish as the field moves past it. Smooths motion without softening edges.",
  fadeOut:"How much a leaving circle dims. At 0 it stays full brightness and only shrinks.",
  shrinkOut:"How much a leaving circle shrinks. At 0 it stays full size and only fades.",
  fill:"Drawn size as a share of the space each circle occupies. Around 0.4 reads as dots; near 1 they touch.",
  uniform:"Blends all drawn sizes toward one value. High values hide the field so only spacing carries the image.",
  minDot:"Smallest size a visible circle is drawn at, in pixels.",
  maxDot:"Largest size a circle is drawn at, in pixels. Keeps dots in sparse areas from ballooning.",
  softF:"Softness of each circle's edge. Low is crisp; high is a soft glow.",
  exposure:"Brightness of the circles themselves. Overlaps add up, so dense rows brighten first.",
  threads:"How bright the threads are. Above 1 they glow brighter than their colour. At 0 they're off and cost nothing.",
  threadOpacity:"How solid the threads are. Lower lets the ground and circles show through; on a light ground it also controls how dark the lines print.",
  threadColMix:"Blend between the colours of the circles each thread joins (0) and the thread colour you pick above (1).",
  threadWidth:"Line thickness in pixels. Below 1 px lines get fainter rather than thinner.",
  threadReach:"How far a thread can reach, as a multiple of the normal spacing between two circles. Higher links across gaps.",
  threadMax:"Most threads each circle will start. Low gives chains and sparse webs; high gives a dense mesh.",
  threadBias:"Which neighbours get linked. Along rows traces the fingerprint lines; across rows makes ladders between them; centre links any neighbour.",
  threadFade:"How much longer threads dim compared with short ones. Keeps long links from cluttering.",
  threadGap:"Leaves a gap between each thread and the circles it joins, as a multiple of the circle's radius.",
  threadPulse:"Sends sparks of light travelling along the threads. At 1 only the sparks show.",
  threadPulseSpeed:"How fast the sparks travel.",
  threadPulseLen:"Length of each spark along its thread.",
  stroke:"Line weight for rings, crosses, dashes and arrow shafts.",
  sparkAmt:"Overall strength of the effect, including how far circles dim to their rest level. At 0 it's off.",
  sparkSpeed:"Flashes or waves per second. In Twinkle each circle runs at its own rate around this.",
  sparkSharp:"Soft breathing at 0; brief, sharp glints at 1.",
  sparkRest:"Brightness of circles between flashes. Lower gives the flashes more room to show. In Darken this is ignored: circles rest at full brightness.",
  sparkGlow:"Pushes peaks past full brightness. The screen can't show brighter than white, so this appears as bloom around each flash (needs Glow on).",
  sparkSwell:"How much bigger a circle gets at the peak, or in Darken, how much smaller.",
  sparkShare:"In Twinkle, the share of circles that ever flash. Low values give a sparse starfield.",
  sparkWave:"In Ripple and Field wave, the distance between successive pulses. Small values give many fine rings.",
  letterRate:"How many times per second each letter changes in Cycle mode. Every circle starts at its own point in your text.",
  stretch:"Elongates every shape along its orientation. Dashes plus Along rows gives a hatched, engraved look.",
  shapeAngle:"Base rotation added to every shape, whatever the orientation mode.",
  spin:"How fast shapes turn in Spin mode. Each circle spins at its own slightly different rate.",
  colSpread:"How much of the palette the mapping covers. Higher runs through the colours more often across the same range.",
  colShift:"Slides the mapping along the palette.",
  colCycle:"Continuously rolls colours through the palette. Shown as time per full cycle.",
  colWhite:"Mixes every colour toward white, for pastel or near-mono looks.",
  touchRadius:"How far the pointer's influence reaches.",
  touchStrength:"How hard the pointer pushes, pulls, swirls or carves.",
  touchRelease:"How long the force lingers after you lift the pointer.",
  touchSpring:"How quickly touched circles return to where they were. At 0 nothing springs back, so you can sculpt the packing and your marks stay until the field moves them.",
  stream:"Moves circles through the packing. Positive and negative run in opposite directions; the packing keeps re-forming around them.",
  streamAlong:"At 1 circles travel along their rows, circulating around each form. At 0 they follow free-flowing currents instead.",
  streamScale:"Size of the free-flowing currents used when Follow rows is below 1.",
  glow:"Strength of the bloom around bright areas.",
  glowRadius:"How far the glow spreads.",
  glowThresh:"How bright something must be before it glows. Higher limits glow to the densest rows.",
  split:"Pulls red and blue apart along each circle's direction of travel. Still circles stay white; moving ones fringe. Measured as seconds of motion.",
  splitMax:"Cap on how far the channels can separate, in pixels.",
  fbAmount:"How much of the previous frame persists. Higher leaves longer trails behind moving circles.",
  fbZoom:"Scales each echo outward (positive) or inward (negative), turning trails into tunnels.",
  fbRotate:"Rotates each echo, turning trails into spirals.",
  fbBlend:"How echoes combine with the new frame. Lighten keeps the brighter of the two; add stacks them, which blooms quickly.",
  speed:"How fast the field slides across the picture.",
  morph:"How fast the field reshapes in place, separate from sliding.",
  breath:"How much the whole field swells and contracts on each breath.",
  breathRate:"Length of one breath.",
};

const DEFAULTS = { type: 'noise', shapeText: '∞', shapeInvert: false, colorMode: 'solid', palette: 'ember', dotCol: '#ffffff', dotCol2: '#5ad1ff', bgCol: '#000000', threadCol: '#ffffff', ground: 'own',
  letterText: 'ETERNAL RECURRENCE', letterMode: 'random', letterFont: 'sans', sparkMode: 'off', sparkDir: 'flash', shape: 'disc', rotMode: 'fixed', touchMode: 'push' };
const ITEM_BY_KEY = {};
[...GROUPS.map(g => g.items), ...Object.values(TYPE_PARAMS), ...Object.values(EXTRA)].forEach(list => list.forEach(i => { ITEM_BY_KEY[i.k] = i; DEFAULTS[i.k] = i.d; }));

const FONTS = {
  sans:  '"Instrument Sans", -apple-system, "Segoe UI", Helvetica, Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", Times, serif',
  mono:  'ui-monospace, "SF Mono", Menlo, Consolas, "Courier New", monospace',
};
const SHAPES = ['disc', 'ring', 'square', 'diamond', 'cross', 'triangle', 'spark', 'dash', 'arrow', 'letter'];
const PALETTES = {
  ember:  ['#ff3b1f', '#ff8a3d', '#ffd27a', '#fff4e0'],
  ice:    ['#1f6bff', '#4fc3ff', '#b8f1ff', '#ffffff'],
  aurora: ['#00ffa3', '#00c2ff', '#7b61ff', '#ff5ec8'],
  acid:   ['#d4ff00', '#00ff85', '#00e1ff', '#ffffff'],
  sunset: ['#6a5cff', '#ff4e8a', '#ff9e5b', '#ffe29a'],
  iris:   ['#ff6ad5', '#c774e8', '#ad8cff', '#8795e8', '#94d0ff'],
  gold:   ['#8a5a14', '#c9922e', '#f5d27a', '#fff6d8'],
  custom: null,
};

/* ---- the panel */
const setAll = (p, o) => { for (const k in o) p.set(k, o[k]); };
const knob = (k, extra) => { const it = ITEM_BY_KEY[k];
  return Object.assign({ k, label: it.l, min: it.min, max: it.max, step: it.step, value: DEFAULTS[k], tip: TIPS[k], format: it.fmt || (v => v.toFixed(2)) }, extra); };
const pick = (k, label, options, tip, extra) => Object.assign({ k, type: 'chips', label, value: DEFAULTS[k], options, tip }, extra);
const onOff = (k, label, tip, extra) => Object.assign({ k, type: 'chips', label, value: DEFAULTS[k] ? 'on' : 'off', options: [['off', 'Off'], ['on', 'On']], tip }, extra);
const textRow = (k, label, extra) => Object.assign({ type: 'text', k, label, value: DEFAULTS[k] }, extra);
const col = (k, label) => ({ k, label, value: DEFAULTS[k] });
const sub = text => ({ type: 'sub', text });
const note = (text, extra) => Object.assign({ type: 'note', text }, extra);
const said = map => Object.keys(map).map(k => map[k]).join(' ');

const COLOR_MODES = [['solid','Solid'], ['field','Field'], ['density','Density'], ['speed','Speed'],
                     ['direction','Direction'], ['radial','Radial'], ['random','Random']];
const COLOR_TIP = 'Solid: one colour for every circle. Field: colour follows the underlying field, so forms get a core-to-edge gradient. Density: tight rows and loose rows get different colours. Speed: by how fast each circle moves. Direction: by direction of travel (best with streaming or touch). Radial: by distance from the centre. Random: every circle keeps its own colour from the palette.';
const LETTER_TIP = 'Random: each circle keeps its own letter from your text. Field: the field picks the letter, edges get the first characters and cores the last (order your text from light to heavy for ASCII art). Cycle: letters flicker through your text, each circle starting at its own place.';
const SPARK_TIP = 'Off: circles hold steady. Twinkle: random circles glint on their own schedules, like a starfield. Pulse: every circle beats together. Ripple: rings of light spread out from the centre. Field wave: pulses travel through the forms along their contours.';
const TOUCH_TIP = 'In Interact mode (key I). Push: drag to shove circles aside. Pull: gather circles to the pointer. Swirl: stir the packing into a whirlpool. Carve: cut a moving void through the forms. Off: touch does nothing.';

const ORB_PRESETS = [
  { name:'Calm', p:{ orbSize:.3, orbRim:.45, orbTurb:.1, orbTurbScale:1.2, orbTurbSpeed:.15, orbInner:.08, orbWander:.4, orbSpeed:.05,
        warp:.1, flat:1.1, thresh:-0.3, contrast:1.15, glow:.6, split:.12, fbAmount:.6, fbZoom:0, fbRotate:0 } },
  { name:'Boiling', p:{ orbSize:.3, orbRim:.35, orbTurb:.45, orbTurbScale:2.2, orbTurbSpeed:1.1, orbInner:.2, orbWander:.6, orbSpeed:.12,
        warp:.25, flat:1.2, thresh:-0.3, contrast:1.15, glow:.8, split:.2, fbAmount:.7, fbZoom:0, fbRotate:0 } },
  { name:'Fingerprint', p:{ orbSize:.36, orbRim:1.1, orbTurb:.22, orbTurbScale:1.4, orbTurbSpeed:.3, orbInner:0, orbWander:.35, orbSpeed:.05,
        warp:.15, flat:.5, thresh:-0.6, contrast:1.6, glow:.5, split:.1, fbAmount:.6, fbZoom:0, fbRotate:0 } },
  { name:'Amoeba', p:{ orbSize:.28, orbRim:.3, orbTurb:.75, orbTurbScale:.8, orbTurbSpeed:.5, orbInner:.35, orbWander:.8, orbSpeed:.16,
        warp:.3, flat:1.3, thresh:-0.25, contrast:1.1, glow:.7, split:.18, fbAmount:.7, fbZoom:0, fbRotate:0 } },
  { name:'Sun', p:{ orbSize:.55, orbRim:.9, orbTurb:.07, orbTurbScale:4.5, orbTurbSpeed:.6, orbInner:0, orbWander:0, orbSpeed:0,
        warp:.08, flat:.8, thresh:-0.45, contrast:1.3, glow:1.1, split:.08, fbAmount:.6, fbZoom:0, fbRotate:0 } },
  { name:'Ember', p:{ orbSize:.13, orbRim:.3, orbTurb:.3, orbTurbScale:2.5, orbTurbSpeed:1.4, orbInner:.1, orbWander:1, orbSpeed:.38,
        warp:.2, flat:1.2, thresh:-0.3, contrast:1.2, glow:1.4, split:.35, fbAmount:.93, fbZoom:0, fbRotate:0 } },
  { name:'Nebula', p:{ orbSize:.38, orbRim:.6, orbTurb:.5, orbTurbScale:3, orbTurbSpeed:.35, orbInner:.8, orbWander:.45, orbSpeed:.06,
        warp:.6, flat:1.6, thresh:-0.2, contrast:1.1, glow:1.0, split:.12, fbAmount:.75, fbZoom:.02, fbRotate:0 } },
  { name:'Vortex', p:{ orbSize:.22, orbRim:.4, orbTurb:.35, orbTurbScale:1.8, orbTurbSpeed:.7, orbInner:.15, orbWander:.55, orbSpeed:.2,
        warp:.2, flat:1.2, thresh:-0.3, contrast:1.15, glow:.9, split:.22, fbAmount:.9, fbZoom:-.06, fbRotate:18 } },
];
const RD_PRESETS = [
  ['Fingerprint', .037, .060], ['Maze', .029, .057], ['Coral', .0545, .062], ['Mitosis', .0367, .0649], ['Worms', .078, .061],
];
const orbBtn = o => ({ label: o.name, onClick: p => setAll(p, o.p) });
const isType = id => ({ when: { type: id } });
const typeRows = id => TYPE_PARAMS[id].map(it => knob(it.k, isType(id)));
const TABS = [
  { id: 'field', name: 'Field', groups: [
    { name: 'Field type', rows: [
      pick('type', 'Field type', TYPES.map(t => [t.id, t.name]), TYPES.map(t => t.name + ': ' + t.desc).join(' ')),
      { type: 'buttons', buttons: [{ label: 'Start settings for this field', onClick: p => setAll(p, TYPE_PRESETS[p.values.type]) }] },
    ].concat(
      typeRows('noise'), typeRows('cells'),
      [Object.assign({ type: 'buttons', buttons: RD_PRESETS.map(([n, f, k]) => ({ label: n, onClick: p => { p.set('rdFeed', f); p.set('rdKill', k); } })) }, isType('rd'))],
      typeRows('rd'),
      typeRows('ridged'),
      [Object.assign({ type: 'buttons', buttons: ORB_PRESETS.slice(0, 4).map(orbBtn) }, isType('orb')),
       Object.assign({ type: 'buttons', buttons: ORB_PRESETS.slice(4).map(orbBtn) }, isType('orb'))],
      typeRows('orb'), typeRows('meta'), typeRows('waves'),
      [textRow('shapeText', 'Text', isType('shape')),
       onOff('shapeInvert', 'Invert', 'Swaps inside and outside: the circles fill everything except the shape.', isType('shape'))],
      typeRows('shape')) },
    { name: 'Field & motion', rows: ['scale', 'warp', 'warpScale', 'flat', 'seed'].map(k => knob(k)).concat([sub('Motion')], ['speed', 'morph', 'breath', 'breathRate'].map(k => knob(k)), [{ type: 'buttons', buttons: [{ label: 'New seed', onClick: p => p.set('seed', Math.round(Math.random() * 1000) / 10) }] }]) },
    { name: 'Streaming', rows: ['stream', 'streamAlong', 'streamScale'].map(k => knob(k)) },
  ] },
  { id: 'circles', name: 'Circles', groups: [
    { name: 'Packing & visibility', rows: ['count', 'contrast', 'tight', 'iters', 'strength'].map(k => knob(k)).concat([sub('Visibility')], ['thresh', 'falloff', 'ease', 'fadeOut', 'shrinkOut'].map(k => knob(k))) },
    { name: 'Size & shape', rows: ['fill', 'uniform', 'minDot', 'maxDot', 'softF', 'exposure'].map(k => knob(k)).concat([
      sub('Shape'),
      pick('shape', 'Drawn as', SHAPES.map(s => [s, s[0].toUpperCase() + s.slice(1)]), 'What each circle is drawn as. Letter draws a character from your own text in every circle.'),
      textRow('letterText', 'Letters', { when: { shape: 'letter' } }),
      pick('letterMode', 'Letter per circle', [['random','Random'], ['field','Field'], ['cycle','Cycle']], LETTER_TIP, { when: { shape: 'letter' } }),
      pick('letterFont', 'Letter font', [['sans','Sans'], ['serif','Serif'], ['mono','Mono']], null, { when: { shape: 'letter' } }),
      { type: 'buttons', when: { shape: 'letter' }, buttons: [['ASCII ramp', ' .:-=+*#%@'], ['Binary', '01'], ['Blocks', ' ░▒▓█']].map(([n, t]) => ({ label: n, onClick: p => {
        p.set('letterText', t); if (n !== 'Binary') { p.set('letterMode', 'field'); p.set('letterFont', 'mono'); } } })) },
      knob('letterRate', { when: { shape: 'letter', letterMode: 'cycle' } }),
      pick('rotMode', 'Orientation', [['fixed','Fixed'], ['rows','Along rows'], ['motion','Motion'], ['random','Random'], ['spin','Spin']], 'Which way each shape points.'),
      knob('stroke'), knob('stretch'), knob('shapeAngle'), knob('spin'),
    ]) },
    { name: 'Colour', rows: [
      pick('colorMode', 'Colour by', COLOR_MODES, COLOR_TIP),
      pick('palette', 'Palette', [['ember','Ember'], ['ice','Ice'], ['aurora','Aurora'], ['acid','Acid'], ['sunset','Sunset'], ['iris','Iris'], ['gold','Gold'], ['custom','A → B']], 'The colours the modes above draw from. A → B uses your two colours below.'),
      { type: 'color', colors: [col('dotCol', 'A'), col('dotCol2', 'B'), col('bgCol', 'Ground')] },
      pick('ground', 'Ground', [['own', 'Its colour'], ['clear', 'See-through']], 'See-through: only the circles, their threads and glow, over what lies under this layer.', { seg: true }),
      note('A is the solid colour. A → B uses both as a two-colour palette.'),
    ].concat(['colSpread', 'colShift', 'colCycle', 'colWhite'].map(k => knob(k))) },
    { name: 'Sparkle', rows: [
      pick('sparkMode', 'Sparkle', [['off','Off'], ['twinkle','Twinkle'], ['pulse','Pulse'], ['ripple','Ripple'], ['field','Field wave']], SPARK_TIP),
      pick('sparkDir', 'Direction', [['flash','Flash'], ['darken','Darken']], 'Flash: circles rest at the Rest level and light up at each peak. Darken: circles stay bright and dip darker and smaller.'),
    ].concat(['sparkAmt', 'sparkRest', 'sparkSpeed', 'sparkSharp', 'sparkGlow', 'sparkSwell', 'sparkShare', 'sparkWave'].map(k => knob(k))) },
    { name: 'Threads', rows: [
      { type: 'color', colors: [col('threadCol', 'Thread colour')] },
    ].concat(['threads', 'threadOpacity', 'threadColMix', 'threadWidth', 'threadReach', 'threadMax', 'threadBias', 'threadFade', 'threadGap', 'threadPulse', 'threadPulseSpeed', 'threadPulseLen'].map(k => knob(k))) },
  ] },
  { id: 'effects', name: 'Effects', groups: [
    { name: 'Glow & colour split', rows: ['glow', 'glowRadius', 'glowThresh'].map(k => knob(k)).concat([sub('RGB split')], ['split', 'splitMax'].map(k => knob(k))) },
    { name: 'Feedback', rows: ['fbAmount', 'fbZoom', 'fbRotate', 'fbBlend'].map(k => knob(k)) },
  ] },
  { id: 'touch', name: 'Touch', groups: [
    { name: 'Touch', rows: [pick('touchMode', 'Pointer', [['push','Push'], ['pull','Pull'], ['swirl','Swirl'], ['carve','Carve'], ['off','Off']], TOUCH_TIP)]
      .concat(['touchRadius', 'touchStrength', 'touchRelease', 'touchSpring'].map(k => knob(k))) },
  ] },
];
/* ---- whole looks */
const GLOBAL_PRESETS = [
  { name:'Reference', type:'noise', desc:'The original: folded fingerprint forms drifting in black.', p:{} },
  { name:'Dunes', type:'noise', desc:'Broad, slow sand-dune bands with long, even rows.',
    p:{ scale:2.1, warp:1.4, warpScale:.38, flat:2.8, contrast:1.3, uniform:.88, fill:.36, thresh:-0.35, falloff:.03, speed:.07, morph:.08, glow:.5 } },
  { name:'Fingerprint', type:'rd', desc:'Live reaction–diffusion whorls with rows running along every ridge.',
    p:{ rdFeed:.037, rdKill:.060, rdDensity:18, thresh:.12, contrast:1.2, flat:1.8, warp:.35, warpScale:.4, glow:.6 } },
  { name:'Pebbles', type:'cells', desc:'A mosaic of rounded stones, each ringed by its own rows.',
    p:{ cellJitter:.95, cellWall:.12, cellSpeed:.25, scale:3.6, warp:.4, warpScale:.5, flat:1.4, thresh:-0.3, falloff:.03, contrast:1.25 } },
  { name:'Seams', type:'cells', desc:'Only the walls between cells light up: a slowly shifting network.',
    p:{ cellJitter:.85, cellWall:.95, cellSpeed:.3, scale:3.0, warp:.6, warpScale:.55, flat:1.6, thresh:.2, falloff:.04, contrast:1.1, glow:.9 } },
  { name:'Ridgeline', type:'ridged', desc:'Knife-edged mountain spines with bright crests and dark valleys.',
    p:{ ridgeOct:4.5, ridgeSharp:3, ridgeGain:1.4, scale:2.4, warp:.7, warpScale:.45, flat:1.2, thresh:-0.05, contrast:1.1, glow:1.1, glowThresh:.25 } },
  { name:'Lava lamp', type:'meta', desc:'Warm bodies melting into each other with soft glowing trails.',
    p:{ metaCount:7, metaSize:.18, metaSpeed:.18, metaSharp:1.0, warp:.4, flat:1.0, thresh:-0.15, contrast:1.05,
        glow:1.3, glowRadius:1.8, fbAmount:.86, split:.1, dotCol:'#ffc08a' } },
  { name:'Ripple tank', type:'waves', desc:'Interfering rings from three drifting sources, fringed where they move.',
    p:{ waveCount:3, waveLen:.13, waveSpeed:.16, waveDrift:.12, warp:.2, flat:1.4, thresh:.05, contrast:.95, split:.32, splitMax:14, glow:.6 } },
  { name:'Solar', type:'orb', desc:'A large gold disc, fine ripples turning round its rim.',
    p:{ orbSize:.55, orbRim:.9, orbTurb:.07, orbTurbScale:4.5, orbTurbSpeed:.6, orbInner:0, orbWander:0, orbSpeed:0,
        warp:.08, flat:.8, thresh:-0.45, contrast:1.3, glow:1.4, glowRadius:2, split:.08, fbAmount:.6, dotCol:'#ffd9a0' } },
  { name:'Comet', type:'orb', desc:'A small, fast spark streaking across with long, colour-split trails.',
    p:{ orbSize:.13, orbRim:.3, orbTurb:.3, orbTurbScale:2.5, orbTurbSpeed:1.4, orbInner:.1, orbWander:1, orbSpeed:.38,
        warp:.2, flat:1.2, thresh:-0.3, contrast:1.2, glow:1.4, split:.35, fbAmount:.94 } },
  { name:'Infinity', type:'shape', desc:'An infinity sign with rows rippling outward from its outline.',
    p:{ shapeText:'∞', shapeInvert:false, shapeSize:1.05, shapeBlur:16, warp:.22, warpScale:.9,
        flat:.7, thresh:-0.55, contrast:1.5, glow:.8, breath:.08 } },
  { name:'Phosphor', type:'noise', desc:'Green CRT glow: persistent trails and heavy bloom.',
    p:{ scale:3.8, warp:1.2, flat:2.0, speed:.2, morph:.22, glow:1.5, glowRadius:1.6, glowThresh:.05,
        fbAmount:.92, split:0, dotCol:'#9dffb8', exposure:1.1 } },
  { name:'Tunnel', type:'waves', desc:'Echoes zoom outward and twist, pulling the rings into a tunnel.',
    p:{ waveCount:2, waveLen:.2, waveSpeed:.2, waveDrift:.1, thresh:.1, flat:1.3, fbAmount:.93, fbZoom:.16, fbRotate:8,
        fbBlend:0, glow:.9, split:.2 } },
  { name:'Constellation', type:'noise', desc:'Sparse glowing points joined by fine threads, with sparks running between them.',
    p:{ fill:.3, uniform:.9, contrast:.7, thresh:-0.05, falloff:.08, glow:1.1, glowThresh:.1,
        threads:.55, threadWidth:.5, threadReach:1.9, threadMax:2, threadFade:.8, threadPulse:.55, threadPulseSpeed:.25, threadPulseLen:.1 } },
  { name:'Weave', type:'rd', desc:'Threads trace every fingerprint ridge, turning dots into drawn lines.',
    p:{ rdFeed:.037, rdKill:.060, rdDensity:18, thresh:.12, contrast:1.2, flat:1.8, warp:.35, warpScale:.4, glow:.6,
        threads:.8, threadWidth:.8, threadReach:1.45, threadMax:2, threadBias:.8, threadFade:.3, fill:.28 } },
  { name:'Ladder', type:'waves', desc:'Rungs bridge each ring to the next, so the ripples read as woven bands.',
    p:{ waveCount:2, waveLen:.15, waveSpeed:.1, waveDrift:.08, thresh:.05, flat:1.3, glow:.5,
        threads:.6, threadWidth:.6, threadReach:1.6, threadMax:2, threadBias:-.75, threadFade:.5, threadGap:.6 } },
  { name:'Nerve', type:'cells', desc:'A network of cell walls wired together, pulses firing along it.',
    p:{ cellJitter:.85, cellWall:.95, cellSpeed:.2, scale:3.0, warp:.6, warpScale:.55, flat:1.6, thresh:.2, falloff:.04,
        contrast:1.1, glow:1.2, threads:.7, threadWidth:.7, threadReach:1.5, threadMax:3, threadBias:.5, threadPulse:.75,
        threadPulseSpeed:.5, threadPulseLen:.18 } },
  { name:'River', type:'noise', desc:'Circles stream along their own rows, circulating round every form.',
    p:{ stream:55, streamAlong:1, scale:2.8, warp:1.2, flat:1.0, contrast:1.2, uniform:.85, glow:.5, split:.04, fbAmount:.75 } },
  { name:'Currents', type:'noise', desc:'Free-flowing currents carry the whole packing, coloured by direction of travel.',
    p:{ stream:70, streamAlong:0, streamScale:1.2, colorMode:'direction', palette:'aurora', colWhite:.1, glow:.9,
        fbAmount:.85, split:.1, thresh:-0.3 } },
  { name:'Engraving', type:'noise', desc:'Short dashes laid along the rows, like a banknote engraving.',
    p:{ shape:'dash', rotMode:'rows', stretch:2.8, stroke:.4, fill:.5, uniform:.95, contrast:1.6, flat:.45,
        scale:2.2, warp:1.1, thresh:-0.45, falloff:.12, glow:.3, split:0, dotCol:'#f3ead7' } },
  { name:'Rings', type:'orb', desc:'Hollow rings packed into a drifting orb, tinted from core to edge.',
    p:{ shape:'ring', stroke:.3, fill:.62, colorMode:'density', palette:'ice', colSpread:.8, colWhite:0, glowThresh:.35, orbSize:.34, orbRim:.8,
        orbTurb:.22, orbTurbScale:1.6, orbTurbSpeed:.35, orbWander:.5, orbSpeed:.06, thresh:-0.45, contrast:1.3, glow:.8 } },
  { name:'Heatmap', type:'meta', desc:'Metaballs coloured by field strength, hot cores fading to cool rims.',
    p:{ colorMode:'field', palette:'ember', colSpread:1.5, colShift:-.5, colWhite:0, metaCount:6, metaSharp:1.1, thresh:-0.35,
        contrast:1.1, glow:.9, glowThresh:.3 } },
  { name:'Confetti', type:'cells', desc:'Random tiny shapes in a spinning, multicoloured mosaic.',
    p:{ shape:'triangle', rotMode:'spin', spin:.8, fill:.5, colorMode:'random', palette:'iris', colWhite:.05,
        cellWall:.2, thresh:-0.3, glow:.6 } },
  { name:'Compass', type:'noise', desc:'Arrows ride the currents, each pointing the way it travels: a live flow diagram.',
    p:{ shape:'arrow', rotMode:'motion', stroke:.34, stretch:1.2, fill:.78, maxDot:7, uniform:.95, stream:60, streamAlong:0,
        streamScale:1.1, colorMode:'direction', palette:'aurora', colWhite:.15, thresh:-0.5, contrast:.8, glow:.5, split:0, fbAmount:.5 } },
  { name:'Typeset', type:'noise', desc:'The title set in drifting letters, packed into the folded forms.',
    p:{ shape:'letter', letterText:'ETERNAL RECURRENCE', letterMode:'random', letterFont:'serif', fill:.95, maxDot:9, uniform:.92,
        contrast:.9, thresh:-0.25, glow:.4, split:0, dotCol:'#f3ead7' } },
  { name:'ASCII', type:'meta', desc:'Metaballs rendered as a terminal character ramp, dense cores in heavy glyphs.',
    p:{ shape:'letter', letterText:' .:-=+*#%@', letterMode:'field', letterFont:'mono', fill:1, maxDot:8, uniform:1,
        contrast:.6, thresh:-0.6, falloff:.3, glow:.6, split:0, dotCol:'#9dffb8', metaCount:5 } },
  { name:'Starfield', type:'noise', desc:'Sparse points glinting at random, each flash blooming into a star.',
    p:{ shape:'spark', fill:.5, maxDot:4, uniform:1, contrast:.6, thresh:-0.7, falloff:.2, sparkMode:'twinkle', sparkAmt:1, sparkRest:.35,
        sparkSpeed:.35, sparkSharp:.85, sparkGlow:2.2, sparkSwell:.9, sparkShare:.3, glow:1.3, glowThresh:.25, split:0, speed:.04, morph:.05 } },
  { name:'Sonar', type:'orb', desc:'Rings of light sweep outward through a slow, turbulent orb.',
    p:{ sparkMode:'ripple', sparkAmt:1, sparkRest:.3, sparkSpeed:.45, sparkSharp:.7, sparkGlow:1.6, sparkSwell:.3, sparkWave:.12,
        orbSize:.42, orbRim:.7, orbTurb:.18, orbSpeed:.03, orbWander:.2, dotCol:'#8fe9ff', glow:1.1, thresh:-0.4 } },
  { name:'Heartbeat', type:'meta', desc:'The whole field swells and flares together on a slow beat.',
    p:{ sparkMode:'pulse', sparkAmt:1, sparkRest:.45, sparkSpeed:.9, sparkSharp:.6, sparkGlow:1.2, sparkSwell:.45, metaCount:5,
        colorMode:'field', palette:'ember', colSpread:1.5, colShift:-.5, colWhite:0, glow:1.0, thresh:-0.35 } },
  { name:'Signal', type:'noise', desc:'Pulses race along every row, contour after contour.',
    p:{ sparkMode:'field', sparkAmt:1, sparkRest:.3, sparkSpeed:.5, sparkSharp:.55, sparkGlow:1.4, sparkSwell:.25, sparkWave:.18,
        flat:.6, contrast:1.4, thresh:-0.35, falloff:.1, glow:1.0, split:0 } },
  { name:'Negative', type:'cells', desc:'Black dots on paper, for print-like studies.',
    p:{ cellJitter:.9, cellWall:.3, scale:3.2, warp:.5, flat:1.3, thresh:-0.25, contrast:1.1,
        glow:0, split:0, fbAmount:0, dotCol:'#000000', bgCol:'#f1efe8', exposure:1.4, softF:.2 } },
];
/* a look sets everything but the number of circles and the pointer's settings */
const KEEP = ['count', 'touchMode', 'touchRadius', 'touchStrength', 'touchRelease', 'touchSpring'];
const enc = (v) => (typeof v === 'boolean' ? (v ? 'on' : 'off') : v);
const look = (g) => { const o = Object.assign({ threads: 0 }, TYPE_PRESETS[g.type], g.p, { type: g.type }); for (const k in o) o[k] = enc(o[k]); return o; };

/* ---- noise */
const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
const GRAD = new Float32Array([1,1, -1,1, 1,-1, -1,-1, 1,0, -1,0, 1,0, -1,0, 0,1, 0,-1, 0,1, 0,-1]);
const perm = new Uint8Array(512), permMod12 = new Uint8Array(512);
(function(){
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  let s = 1337;
  for (let i = 255; i > 0; i--) { s = (s * 1664525 + 1013904223) >>> 0; const j = s % (i + 1); const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; permMod12[i] = perm[i] % 12; }
})();

function snoise(xin, yin){
  const s = (xin + yin) * F2;
  const i = Math.floor(xin + s), j = Math.floor(yin + s);
  const t = (i + j) * G2;
  const x0 = xin - (i - t), y0 = yin - (j - t);
  let i1, j1;
  if (x0 > y0) { i1 = 1; j1 = 0; } else { i1 = 0; j1 = 1; }
  const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2*G2, y2 = y0 - 1 + 2*G2;
  const ii = i & 255, jj = j & 255;
  let n0 = 0, n1 = 0, n2 = 0, t0 = 0.5 - x0*x0 - y0*y0;
  if (t0 > 0) { const g = permMod12[ii + perm[jj]] * 2; t0 *= t0; n0 = t0*t0*(GRAD[g]*x0 + GRAD[g+1]*y0); }
  let t1 = 0.5 - x1*x1 - y1*y1;
  if (t1 > 0) { const g = permMod12[ii + i1 + perm[jj + j1]] * 2; t1 *= t1; n1 = t1*t1*(GRAD[g]*x1 + GRAD[g+1]*y1); }
  let t2 = 0.5 - x2*x2 - y2*y2;
  if (t2 > 0) { const g = permMod12[ii + 1 + perm[jj + 1]] * 2; t2 *= t2; n2 = t2*t2*(GRAD[g]*x2 + GRAD[g+1]*y2); }
  return 70 * (n0 + n1 + n2);
}

function fbm(x, y, oct){
  let s = 0, a = 0.5, tot = 0;
  for (let i = 0; i < 6; i++) {
    const w = oct - i < 1 ? (oct - i > 0 ? oct - i : 0) : 1;
    if (w <= 0) break;
    s += a * w * snoise(x, y); tot += a * w;
    const nx = 0.80*x + 0.60*y, ny = -0.60*x + 0.80*y;
    x = nx * 2.03 + 11.3; y = ny * 2.03 + 7.7; a *= 0.5;
  }
  return s / (tot > 1e-4 ? tot : 1e-4);
}

function hash2i(x, y, s){
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const rgb = (h) => { const n = parseInt(String(h).slice(1), 16) || 0; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

/* ---- drawing */
/* Colour is kept in rgb and coverage in alpha, so dark circles on a light ground still show: the last pass darkens the ground by coverage. */
const V_POINTS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos; layout(location=1) in float aSize; layout(location=2) in float aAlpha; layout(location=3) in vec2 aVel; layout(location=4) in vec3 aCol; layout(location=5) in float aRot; layout(location=6) in float aGlyph;
uniform vec2 uRes; uniform float uDpr, uMaxPt, uSplit, uSplitMax, uSign, uStretch;
out float vA, vPx, vGlyph; out vec3 vCol; out vec2 vCS;
void main(){
  // ignore the small jitter of relaxation; only real travel splits
  float sp = length(aVel);
  vec2 off = aVel * (max(sp - 12.0, 0.0) / max(sp, 1e-4)) * uSplit;
  float l = length(off);
  if (l > uSplitMax) off *= uSplitMax / max(l, 1e-4);
  vec2 p = aPos + off * uSign;
  gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);
  float d = aSize * 2.0 * uDpr;
  float s = min(d * uStretch, uMaxPt);
  gl_PointSize = max(s, 1.0);
  vPx = max(s, 1.0) * 0.5;
  vA = aAlpha * (d < 1.0 ? d * d : 1.0);
  vCol = aCol;
  vCS = vec2(cos(aRot), sin(aRot));
  vGlyph = aGlyph;
}`;
const F_POINTS = `#version 300 es
precision highp float;
out vec4 oc;
uniform vec3 uChan; uniform float uSoft, uExposure, uShape, uStroke, uStretchF, uAlphaScale;
uniform sampler2D uAtlas;
in float vA, vPx, vGlyph; in vec3 vCol; in vec2 vCS;
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float sdTri(vec2 p){
  const float k = 1.7320508;
  p.x = abs(p.x) - 1.0; p.y = p.y + 1.0 / k;
  if (p.x + k * p.y > 0.0) p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.0;
  p.x -= clamp(p.x, -2.0, 0.0);
  return -length(p) * sign(p.y);
}
void main(){
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  vec2 q = vec2(c.x * vCS.x + c.y * vCS.y, -c.x * vCS.y + c.y * vCS.x);
  q.y *= uStretchF;
  float sd;
  if (uShape < 0.5)      sd = length(q) - 1.0;
  else if (uShape < 1.5) sd = abs(length(q) - (1.0 - uStroke * 0.5)) - uStroke * 0.5;
  else if (uShape < 2.5) sd = sdBox(q, vec2(0.8));
  else if (uShape < 3.5) sd = (abs(q.x) + abs(q.y) - 1.0) * 0.7071;
  else if (uShape < 4.5) { float t = uStroke * 0.5; sd = min(sdBox(q, vec2(1.0, t)), sdBox(q, vec2(t, 1.0))); }
  else if (uShape < 5.5) sd = sdTri(vec2(-q.y, q.x) * 1.1547) / 1.1547;
  else if (uShape < 6.5) sd = (sqrt(abs(q.x)) + sqrt(abs(q.y)) - 1.0) * 0.5;
  else if (uShape < 7.5) sd = sdBox(q, vec2(1.0, uStroke * 0.5));
  else if (uShape < 8.5) {
    // arrow along +x: a shaft, then a head whose tip sits at the sprite edge
    float shaft = sdBox(q - vec2(-0.3, 0.0), vec2(0.7, max(uStroke * 0.28, 0.06)));
    vec2 h = (q - vec2(0.42, 0.0)) / 0.58;
    float head = sdTri(vec2(-h.y, h.x) * 1.1547) / 1.1547 * 0.58;
    sd = min(shaft, head);
  }
  float aa = 1.0 / vPx;
  float cov;
  if (uShape > 8.5) {
    // letter: sample this circle's cell of the glyph atlas
    vec2 t = q * 0.5 + 0.5;
    float inside = step(0.0, t.x) * step(t.x, 1.0) * step(0.0, t.y) * step(t.y, 1.0);
    float cell = floor(vGlyph + 0.5);
    vec2 uv = (vec2(mod(cell, 8.0), floor(cell / 8.0)) + clamp(t, 0.0, 1.0)) / 8.0;
    cov = texture(uAtlas, uv).a * inside;
    cov = smoothstep(0.08, 0.92 - min(uSoft, 0.6) * 0.5, cov);
  } else {
    cov = 1.0 - smoothstep(-max(uSoft * 0.5, aa), aa, sd);
  }
  float a = cov * vA * uExposure;
  oc = vec4(uChan * vCol * a, min(a, 1.0) * uAlphaScale);
}`;
const V_LINES = `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner;                       // x: 0 at p0, 1 at p1; y: side -1 / +1
layout(location=1) in vec4 aEnds; layout(location=2) in vec2 aMeta; layout(location=3) in vec4 aC0; layout(location=4) in vec4 aC1;
uniform vec2 uRes; uniform float uHw, uHwPx;
out float vSide, vAlong, vSeed, vA; out vec3 vCol;
void main(){
  vec2 p0 = aEnds.xy, p1 = aEnds.zw, dir = normalize(p1 - p0 + vec2(1e-6, 0.0));
  vec2 p = mix(p0, p1, aCorner.x) + vec2(-dir.y, dir.x) * aCorner.y * uHw;
  gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);
  vSide = aCorner.y * uHwPx; vAlong = aCorner.x; vA = aMeta.x; vSeed = aMeta.y;
  vCol = mix(aC0.rgb, aC1.rgb, aCorner.x);
}`;
const F_LINES = `#version 300 es
precision highp float;
out vec4 oc;
uniform float uThick, uExposure, uTime, uPulse, uPulseLen, uBright, uMix;
uniform vec3 uThreadCol;
in float vSide, vAlong, vSeed, vA; in vec3 vCol;
void main(){
  float w = max(uThick, 1.0) * 0.5;
  float cov = clamp(w + 0.5 - abs(vSide), 0.0, 1.0);
  float d = vAlong - fract(uTime + vSeed);
  d -= floor(d + 0.5);
  float bump = exp(-d * d / max(uPulseLen * uPulseLen, 1e-4));
  // vA carries opacity (coverage); brightness only lifts the colour
  float a = cov * vA * ((1.0 - uPulse) + uPulse * bump * 2.2);
  vec3 col = mix(vCol, uThreadCol, uMix) * uBright * uExposure;
  oc = vec4(col * a, min(a, 1.0));
}`;
const F_FEEDBACK = `#version 300 es
precision highp float;
out vec4 oc;
uniform sampler2D uScene, uPrev; uniform float uDecay, uZoom, uRot, uAspect, uBlend;
in vec2 vUv;
void main(){
  vec4 cur = texture(uScene, vUv);
  vec2 c = vUv - 0.5; c.x *= uAspect;
  float cs = cos(uRot), sn = sin(uRot);
  c = mat2(cs, -sn, sn, cs) * c / uZoom; c.x /= uAspect;
  vec2 p = c + 0.5;
  float inside = step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y) * step(p.y, 1.0);
  vec4 prev = max(texture(uPrev, p) * uDecay - 1.5 / 255.0, 0.0) * inside;
  oc = mix(max(cur, prev), min(cur + prev, 1.0), uBlend);
}`;
const F_EXTRACT = `#version 300 es
precision highp float;
out vec4 oc;
uniform sampler2D uTex; uniform float uThresh; in vec2 vUv;
void main(){
  vec3 c = texture(uTex, vUv).rgb;
  float l = max(c.r, max(c.g, c.b));
  oc = vec4(c * (max(l - uThresh, 0.0) / max(l, 1e-4)) / (1.0 - uThresh * 0.9), 1.0);
}`;
const F_BLUR = `#version 300 es
precision highp float;
out vec4 oc;
uniform sampler2D uTex; uniform vec2 uDir; in vec2 vUv;
void main(){
  vec3 c = texture(uTex, vUv).rgb * 0.2270270270;
  c += (texture(uTex, vUv + uDir * 1.3846153846).rgb + texture(uTex, vUv - uDir * 1.3846153846).rgb) * 0.3162162162;
  c += (texture(uTex, vUv + uDir * 3.2307692308).rgb + texture(uTex, vUv - uDir * 3.2307692308).rgb) * 0.0702702703;
  oc = vec4(c, 1.0);
}`;
const F_FINAL = `#version 300 es
precision highp float;
out vec4 oc;
uniform sampler2D uAcc, uB0, uB1, uB2; uniform float uGlow, uSee; uniform vec3 uBg;
in vec2 vUv;
void main(){
  vec4 acc = texture(uAcc, vUv);
  vec3 bl = (texture(uB0, vUv).rgb * 0.5 + texture(uB1, vUv).rgb * 0.45 + texture(uB2, vUv).rgb * 0.45) * uGlow;
  float cov = clamp(acc.a + max(bl.r, max(bl.g, bl.b)), 0.0, 1.0);
  vec3 col = (uSee > 0.5 ? vec3(0.0) : uBg * (1.0 - cov)) + acc.rgb + bl;
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  oc = vec4(min(col, 1.0) + (n - 0.5) / 255.0 * (uSee > 0.5 ? cov : 1.0), uSee > 0.5 ? cov : 1.0);
}`;

const WARM = 16, RUN = 24, H0 = 1 / 30;      // after a jump: passes to settle in, then steps to run (with their trails), each this long

function engine(gl) {
  const P = Object.assign({}, DEFAULTS);
  let seedInt = 0, OX = 0, OY = 0, rs = 1;
  const rnd = () => { rs = (rs + 0x6D2B79F5) | 0; let t = Math.imul(rs ^ (rs >>> 15), rs | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let tFlow = 0, tMorph = 0, tBreath = 0, tCells = 0, tMeta = 0, tWaves = 0, tWaveSrc = 0, tThread = 0, tColor = 0, tSpin = 0, tStreamN = 0, tGlyph = 0, tSpark = 0;
  /* the drifts: added up frame by frame, or (at given) read from the clock */
  function runTime(dt, at) {
    const go = (was, speed) => (at == null ? was + dt * speed : at * speed);
    tFlow = go(tFlow, P.speed); tMorph = go(tMorph, P.morph); tBreath = go(tBreath, P.breathRate); tCells = go(tCells, P.cellSpeed); tMeta = go(tMeta, P.metaSpeed);
    tWaves = go(tWaves, P.waveSpeed); tWaveSrc = go(tWaveSrc, P.waveDrift); tOrb = go(tOrb, P.orbSpeed); tOrbT = go(tOrbT, P.orbTurbSpeed); tThread = go(tThread, P.threadPulseSpeed);
    tColor = go(tColor, P.colCycle); tSpin = go(tSpin, P.spin); tStreamN = go(tStreamN, 0.05); tGlyph = go(tGlyph, P.letterRate); tSpark = go(tSpark, P.sparkSpeed);
  }

  /* cellular: F1 for pebbles, F2 - F1 for walls. Feature points are cached per frame. */
  const CC = 64, cStamp = new Int32Array(CC * CC).fill(-1), cKX = new Int32Array(CC * CC), cKY = new Int32Array(CC * CC);
  const cQX = new Float32Array(CC * CC), cQY = new Float32Array(CC * CC);
  let cFrame = 0;
  function fCells(x, y){
    const ix = Math.floor(x), iy = Math.floor(y), jit = P.cellJitter, tc = tCells;
    let F1 = 9, F2v = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = ix + i, cy = iy + j, slot = ((cx & 63) << 6) | (cy & 63);
      let qx, qy;
      if (cStamp[slot] === cFrame && cKX[slot] === cx && cKY[slot] === cy) { qx = cQX[slot]; qy = cQY[slot]; }
      else {
        const h1 = hash2i(cx, cy, seedInt), h2 = hash2i(cx, cy, seedInt + 7), h3 = hash2i(cx, cy, seedInt + 13);
        qx = cx + 0.5 + (h1 - 0.5) * jit + 0.22 * jit * Math.sin((tc * (0.6 + h3)) + h2 * 6.2832);
        qy = cy + 0.5 + (h2 - 0.5) * jit + 0.22 * jit * Math.cos((tc * (0.5 + h1)) + h3 * 6.2832);
        cStamp[slot] = cFrame; cKX[slot] = cx; cKY[slot] = cy; cQX[slot] = qx; cQY[slot] = qy;
      }
      const ddx = x - qx, ddy = y - qy, d = ddx*ddx + ddy*ddy;
      if (d < F1) { F2v = F1; F1 = d; } else if (d < F2v) F2v = d;
    }
    F1 = Math.sqrt(F1); F2v = Math.sqrt(F2v);
    const blob = clamp(1 - F1 / 0.65, 0, 1);
    const wall = clamp(1 - (F2v - F1) / 0.45, 0, 1);
    return (blob + (wall - blob) * P.cellWall) * 2 - 1;
  }

  /* ridged multifractal */
  function fRidged(x, y){
    let s = 0, a = 0.5, tot = 0, w = 1;
    const oct = P.ridgeOct, sharp = P.ridgeSharp, gain = P.ridgeGain;
    for (let i = 0; i < 6; i++) {
      const wt = clamp(oct - i, 0, 1);
      if (wt <= 0) break;
      let n = 1 - Math.abs(snoise(x, y));
      n = Math.pow(n, sharp) * w;
      s += a * wt * n; tot += a * wt;
      w = clamp(n * gain, 0, 1);
      const nx = 0.80*x + 0.60*y, ny = -0.60*x + 0.80*y;
      x = nx * 2.03 + 11.3; y = ny * 2.03 + 7.7; a *= 0.5;
    }
    return (s / Math.max(tot, 1e-4)) * 2.2 - 1;
  }


  /* metaballs */
  const balls = new Float32Array(14 * 3);
  let ballN = 0;
  function prepMeta(){
    const md = Math.min(W, H) || 1, zr = P.scale / 3.4;
    const ax = W / md * 0.5 * zr, ay = H / md * 0.5 * zr;
    ballN = Math.round(P.metaCount);
    for (let i = 0; i < ballN; i++) {
      const h = k => hash2i(i, k, seedInt);
      const x = (h(1) - 0.5) * ax * 1.1 + Math.sin((tMeta * (0.35 + h(3) * 0.6)) + h(4) * 6.2832) * ax * 0.6;
      const y = (h(2) - 0.5) * ay * 1.1 + Math.cos((tMeta * (0.28 + h(5) * 0.6)) + h(1) * 6.2832) * ay * 0.6;
      const r = P.metaSize * zr * (0.6 + 0.8 * h(6));
      balls[i*3] = x; balls[i*3+1] = y; balls[i*3+2] = r * r;
    }
  }
  function fMeta(x, y){
    const zr = P.scale / 3.4; x *= zr; y *= zr;
    let s = 0;
    for (let i = 0; i < ballN; i++) {
      const ddx = x - balls[i*3], ddy = y - balls[i*3+1];
      s += balls[i*3+2] / (ddx*ddx + ddy*ddy + 1e-5);
    }
    return Math.tanh((s - 1) * P.metaSharp);
  }

  /* orb: one turbulent circle on a wandering path */
  let tOrb = 0, tOrbT = 0, orbX = 0, orbY = 0, orbR = 0.3;
  function prepOrb(){
    const md = Math.min(W, H) || 1, zr = P.scale / 3.4;
    const ax = W / md * 0.5 * zr, ay = H / md * 0.5 * zr;
    orbR = P.orbSize * zr;
    const mx = Math.max(0, ax - orbR * 0.55) * P.orbWander, my = Math.max(0, ay - orbR * 0.55) * P.orbWander;
    const h = k => hash2i(k, 91, seedInt) * 6.2832, sp = P.orbSpeed;
    orbX = mx * (0.62 * Math.sin(tOrb * 0.61 + h(1)) + 0.38 * Math.sin(tOrb * 1.37 + h(2)));
    orbY = my * (0.62 * Math.cos(tOrb * 0.47 + h(3)) + 0.38 * Math.sin(tOrb * 1.13 + h(4)));
  }
  function fOrb(x, y){
    const zr = P.scale / 3.4; x *= zr; y *= zr;
    const qx = (x - orbX) / orbR, qy = (y - orbY) / orbR;
    const s = P.orbTurbScale, so = seedInt * 0.013;
    // turbulence rides with the orb, so the edge boils without sliding
    const edge = 1 + P.orbTurb * fbm(qx * s + so + tOrbT * 0.7, qy * s - so - tOrbT * 0.5, 3);
    let f = Math.tanh((edge - Math.sqrt(qx*qx + qy*qy)) / P.orbRim * 1.5);
    if (P.orbInner > 0 && f > 0) {
      const n = fbm(qx * 1.3 - tOrbT * 0.3 + 3.1, qy * 1.3 + tOrbT * 0.2 + 7.7, 3);
      f -= P.orbInner * f * (0.55 - 0.9 * n);
    }
    return f;
  }

  /* interference */
  const srcs = new Float32Array(7 * 3);
  let srcN = 0;
  function prepWaves(){
    const md = Math.min(W, H) || 1, zr = P.scale / 3.4;
    const ax = W / md * 0.5 * zr, ay = H / md * 0.5 * zr;
    srcN = Math.round(P.waveCount);
    for (let i = 0; i < srcN; i++) {
      const h = k => hash2i(i, k + 40, seedInt);
      srcs[i*3]   = (h(1) - 0.5) * ax * 1.4 + Math.sin((tWaveSrc * (0.3 + h(3))) + h(4) * 6.2832) * ax * 0.35;
      srcs[i*3+1] = (h(2) - 0.5) * ay * 1.4 + Math.cos((tWaveSrc * (0.25 + h(5))) + h(1) * 6.2832) * ay * 0.35;
      srcs[i*3+2] = h(6);
    }
  }
  function fWaves(x, y){
    const zr = P.scale / 3.4; x *= zr; y *= zr;
    let s = 0; const L = P.waveLen * zr;
    for (let i = 0; i < srcN; i++) {
      const ddx = x - srcs[i*3], ddy = y - srcs[i*3+1];
      s += Math.cos((Math.sqrt(ddx*ddx + ddy*ddy) / L - tWaves + srcs[i*3+2]) * 6.2832);
    }
    return clamp(s / Math.sqrt(Math.max(srcN, 1)) * 0.95, -1, 1);
  }

  /* reaction–diffusion (Gray–Scott), toroidal grid */
  const RDN = 128;
  let rdA = null, rdB = null, rdA2 = null, rdB2 = null, rdWarm = 0, rdMax = 0.3;
  const rdXm = new Int32Array(RDN), rdXp = new Int32Array(RDN);
  for (let i = 0; i < RDN; i++) { rdXm[i] = (i - 1 + RDN) % RDN; rdXp[i] = (i + 1) % RDN; }
  function rdSeed(){
    const n = RDN * RDN;
    rdA = new Float32Array(n).fill(1); rdB = new Float32Array(n);
    rdA2 = new Float32Array(n); rdB2 = new Float32Array(n);
    let s = (seedInt * 2654435761) >>> 0 || 1;
    const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let k = 0; k < 70; k++) {
      const cx = (rnd() * RDN) | 0, cy = (rnd() * RDN) | 0, r = 2 + (rnd() * 4) | 0;
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
        if (x*x + y*y > r*r) continue;
        const i = ((cy + y + RDN) % RDN) * RDN + ((cx + x + RDN) % RDN);
        rdB[i] = 1; rdA[i] = 0.5;
      }
    }
    rdWarm = 1800;
  }
  function rdStep(steps){
    const F = P.rdFeed, K = P.rdKill, N2 = RDN;
    for (let s = 0; s < steps; s++) {
      const A = rdA, B = rdB, A2 = rdA2, B2 = rdB2;
      for (let y = 0; y < N2; y++) {
        const y0 = y * N2, ym = rdXm[y] * N2, yp = rdXp[y] * N2;
        for (let x = 0; x < N2; x++) {
          const xm = rdXm[x], xp = rdXp[x], i = y0 + x;
          const a = A[i], b = B[i];
          const la = -a + 0.2 * (A[y0+xm] + A[y0+xp] + A[ym+x] + A[yp+x]) + 0.05 * (A[ym+xm] + A[ym+xp] + A[yp+xm] + A[yp+xp]);
          const lb = -b + 0.2 * (B[y0+xm] + B[y0+xp] + B[ym+x] + B[yp+x]) + 0.05 * (B[ym+xm] + B[ym+xp] + B[yp+xm] + B[yp+xp]);
          const abb = a * b * b;
          A2[i] = a + la - abb + F * (1 - a);
          B2[i] = b + 0.5 * lb + abb - (K + F) * b;
        }
      }
      rdA = A2; rdB = B2; rdA2 = A; rdB2 = B;
    }
    let mx = 0;
    for (let i = 0; i < RDN * RDN; i += 3) if (rdB[i] > mx) mx = rdB[i];
    rdMax += (Math.max(mx, 0.08) - rdMax) * 0.1;
  }
  function fRD(x, y){
    if (!rdB) return -1;
    let u = x * P.rdDensity, v = y * P.rdDensity;
    u -= Math.floor(u / RDN) * RDN; v -= Math.floor(v / RDN) * RDN;
    const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0;
    const x1 = rdXp[x0], y1 = rdXp[y0];
    const b = (rdB[y0*RDN+x0] * (1-fx) + rdB[y0*RDN+x1] * fx) * (1-fy) +
              (rdB[y1*RDN+x0] * (1-fx) + rdB[y1*RDN+x1] * fx) * fy;
    return clamp(b / rdMax * 2 - 1, -1, 1);
  }


  /* your own words as a field */
  const SHN = 256;
  let shapeData = new Float32Array(SHN * SHN);
  function boxBlur(src, r){
    if (r < 1) return src;
    const n = SHN, tmp = new Float32Array(n * n), inv = 1 / (2 * r + 1);
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < n; y++) {
        let acc = 0; const row = y * n;
        for (let x = -r; x <= r; x++) acc += src[row + clamp(x, 0, n - 1)];
        for (let x = 0; x < n; x++) {
          tmp[row + x] = acc * inv;
          acc += src[row + Math.min(x + r + 1, n - 1)] - src[row + Math.max(x - r, 0)];
        }
      }
      for (let x = 0; x < n; x++) {
        let acc = 0;
        for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, n - 1) * n + x];
        for (let y = 0; y < n; y++) {
          src[y * n + x] = acc * inv;
          acc += tmp[Math.min(y + r + 1, n - 1) * n + x] - tmp[Math.max(y - r, 0) * n + x];
        }
      }
    }
    return src;
  }
  function rebuildShape(){
    const c = document.createElement('canvas'); c.width = c.height = SHN;
    const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, SHN, SHN);
    const text = (P.shapeText || ' ').trim() || ' ';
    let size = SHN * 0.78;
    const font = sz => '700 ' + sz + 'px "Instrument Sans", -apple-system, "Segoe UI", Helvetica, Arial, sans-serif';
    g.font = font(size);
    const w = g.measureText(text).width;
    if (w > SHN * 0.9) { size *= SHN * 0.9 / w; g.font = font(size); }
    const m = g.measureText(text);
    const asc = m.actualBoundingBoxAscent || size * 0.7, desc = m.actualBoundingBoxDescent || 0;
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText(text, SHN / 2, SHN / 2 + (asc - desc) / 2);
    const d = g.getImageData(0, 0, SHN, SHN).data, arr = new Float32Array(SHN * SHN);
    for (let i = 0; i < SHN * SHN; i++) {
      let v = (d[i*4] * 0.299 + d[i*4+1] * 0.587 + d[i*4+2] * 0.114) / 255;
      arr[i] = P.shapeInvert ? 1 - v : v;
    }
    shapeData = boxBlur(arr, Math.round(P.shapeBlur));
  }
  function fShape(x, y){
    const s = P.shapeSize;
    const u = (x / s + 0.5) * SHN - 0.5, v = (y / s + 0.5) * SHN - 0.5;
    if (u < 0 || v < 0 || u >= SHN - 1 || v >= SHN - 1) return P.shapeInvert ? 1 : -1;
    const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, i = y0 * SHN + x0;
    const val = (shapeData[i] * (1-fx) + shapeData[i+1] * fx) * (1-fy) +
                (shapeData[i+SHN] * (1-fx) + shapeData[i+SHN+1] * fx) * fy;
    return val * 2 - 1;
  }


  /* rx, ry: screen-relative coords in units of the short side */
  function evalField(rx, ry){
    const sc = P.scale;
    let wx = rx * sc + OX, wy = ry * sc + OY;
    if (P.warp > 0) {
      const sx = wx * P.warpScale, sy = wy * P.warpScale;
      const dxw = P.warp * fbm(sx + tMorph, sy, 2.5);
      const dyw = P.warp * fbm(sx + 5.2, sy + 1.3 - tMorph, 2.5);
      wx += dxw; wy += dyw; rx += dxw / sc; ry += dyw / sc;
    }
    switch (P.type) {
      case 'cells':  return fCells(wx, wy);
      case 'rd':     return fRD(wx, wy);
      case 'ridged': return fRidged(wx, wy);
      case 'orb':    return fOrb(rx, ry);
      case 'meta':   return fMeta(rx, ry);
      case 'waves':  return fWaves(rx, ry);
      case 'shape':  return fShape(rx, ry);
      default:       return fbm(wx, wy, P.oct);
    }
  }


  const MARGIN = 70;
  let W = 320, H = 640, dpr = 1, N = 0;
  let px, py, ppx, ppy, vx, vy, pm, pr, pa, pt, pf, gradX, gradY, rot, cr, cg, cb;
  let dx, dy, nb, dr, hx, hy, hw, ht;
  let springUntil = 0;
  let sumM2 = 0, cursor = 0, settle = 0, snapVis = 0, meanR = 4;
  let cellSize = 8, gw = 1, gh = 1, cellStart, cellItems, cellCount;
  let verts = null;
  const STRIDE = 11;                   // x y size alpha vx vy r g b rot glyph

  function alloc(n){
    N = n;
    px = new Float32Array(n); py = new Float32Array(n);
    ppx = new Float32Array(n); ppy = new Float32Array(n);
    vx = new Float32Array(n); vy = new Float32Array(n);
    pm = new Float32Array(n); pr = new Float32Array(n);
    pa = new Float32Array(n); pt = new Float32Array(n); pf = new Float32Array(n);
    gradX = new Float32Array(n); gradY = new Float32Array(n); rot = new Float32Array(n);
    cr = new Float32Array(n); cg = new Float32Array(n); cb = new Float32Array(n);
    dx = new Float32Array(n); dy = new Float32Array(n); nb = new Uint8Array(n); dr = new Float32Array(n);
    hx = new Float32Array(n); hy = new Float32Array(n); hw = new Float32Array(n); ht = new Uint8Array(n);
    verts = new Float32Array(n * STRIDE);
    const bw = W + 2*MARGIN, bh = H + 2*MARGIN;
    const cols = Math.max(1, Math.round(Math.sqrt(n * bw / bh))), rows = Math.max(1, Math.ceil(n / cols));
    for (let i = 0; i < n; i++) {
      const c = i % cols, r = (i / cols) | 0;
      px[i] = ppx[i] = -MARGIN + bw * (c + 0.5 + (rnd()-0.5)*0.7) / cols;
      py[i] = ppy[i] = -MARGIN + bh * (r + 0.5 + (rnd()-0.5)*0.7) / rows;
      pm[i] = 1; pr[i] = 4; sumM2 += 1;
    }
  }

  function updateField(slice){
    const md = Math.min(W, H) || 1;
    const breathe = 1 + P.breath * Math.sin(tBreath * 6.2831853);
    const k = breathe / md, cx = W * 0.5, cy = H * 0.5;
    OX = P.seed * 13.37 + tFlow * 0.35;
    OY = P.seed * 7.91  - tFlow * 0.21;
    const thr = P.thresh, fall = P.falloff, flat = P.flat, tf = flat > 0 ? Math.tanh(flat) : 1;
    for (let s = 0; s < slice; s++) {
      const i = cursor; cursor = (cursor + 1) % N;
      let f = evalField((px[i] - cx) * k, (py[i] - cy) * k);
      if (flat > 0) f = Math.tanh(flat * f) / tf;
      pf[i] = f;
      const m = Math.exp(-P.contrast * f);
      sumM2 += m*m - pm[i]*pm[i];
      pm[i] = m;
      const a = (f - thr) / fall;
      pt[i] = a <= 0 ? 0 : (a >= 1 ? 1 : a*a*(3-2*a));
    }
  }

  function easeVis(dt, snap){
    if (snap || P.ease <= 0) { pa.set(pt); return; }
    const k = 1 - Math.exp(-dt / P.ease);
    for (let i = 0; i < N; i++) pa[i] += (pt[i] - pa[i]) * k;
  }

  function sizeRadii(){
    const area = Math.max((W + 2*MARGIN) * (H + 2*MARGIN), 1000);
    const kk = Math.sqrt(P.tight * area / (Math.PI * Math.max(sumM2, 1e-6)));
    let mn = 1e9, sum = 0;
    for (let i = 0; i < N; i++) { const r = kk * pm[i]; pr[i] = r; sum += r; if (r < mn) mn = r; }
    meanR = sum / Math.max(N, 1);
    cellSize = Math.max(2, mn * 2);
    const bw = W + 2*MARGIN, bh = H + 2*MARGIN;
    gw = Math.max(1, Math.ceil(bw / cellSize)); gh = Math.max(1, Math.ceil(bh / cellSize));
    if (gw * gh > 300000) { cellSize = Math.sqrt(bw*bh/300000); gw = Math.ceil(bw/cellSize); gh = Math.ceil(bh/cellSize); }
    if (!cellCount || cellCount.length < gw*gh + 1) { cellCount = new Int32Array(gw*gh + 1); cellStart = new Int32Array(gw*gh + 1); }
    if (!cellItems || cellItems.length < N) cellItems = new Int32Array(N);
  }

  function cellOf(i){
    let cx = ((px[i] + MARGIN) / cellSize) | 0, cy = ((py[i] + MARGIN) / cellSize) | 0;
    if (cx < 0) cx = 0; else if (cx >= gw) cx = gw - 1;
    if (cy < 0) cy = 0; else if (cy >= gh) cy = gh - 1;
    return cy * gw + cx;
  }
  /* Circles are re-sorted by grid cell every pass, and their position and
     radius copied into cell-ordered arrays. Neighbour scans then read memory
     that sits side by side instead of hopping around, which is most of the win. */
  let sX = null, sY = null, sR = null, cellKey = null;
  function buildGrid(){
    const nc = gw * gh;
    if (!sX || sX.length < N) { sX = new Float32Array(N); sY = new Float32Array(N); sR = new Float32Array(N); cellKey = new Int32Array(N); }
    cellCount.fill(0, 0, nc + 1);
    for (let i = 0; i < N; i++) { const c = cellOf(i); cellKey[i] = c; cellCount[c]++; }
    let acc = 0;
    for (let c = 0; c < nc; c++) { cellStart[c] = acc; acc += cellCount[c]; cellCount[c] = cellStart[c]; }
    cellStart[nc] = acc;
    for (let i = 0; i < N; i++) {
      const s = cellCount[cellKey[i]]++;
      cellItems[s] = i; sX[s] = px[i]; sY[s] = py[i]; sR[s] = pr[i];
    }
  }

  const CMAX = 16;
  let candJ = null, candD = null, candN = null;
  /* One relaxation pass. A "rich" pass also counts neighbours, measures the
     spacing gradient and gathers thread candidates. Returns the mean squared
     move, so the caller can stop once the packing has settled. */
  function relax(strength, rich){
    buildGrid();
    const lo = -MARGIN, hiX = W + MARGIN, hiY = H + MARGIN;
    const collect = rich && P.threads > 0.001 && P.threadOpacity > 0.001, lf = P.threadReach;
    if (collect && (!candJ || candN.length < N)) {
      candJ = new Int32Array(N * CMAX); candD = new Float32Array(N * CMAX); candN = new Uint8Array(N);
    }
    const cs = cellSize, ics = 1 / cellSize, gwm = gw - 1, ghm = gh - 1;
    let moved = 0;
    for (let k = 0; k < N; k++) {
      const i = cellItems[k], xi = sX[k], yi = sY[k], ri = sR[k];
      const reach = collect ? Math.max(ri * 3.05, 2 * ri * lf * 1.04) : (rich ? ri * 3.05 : ri * 2.35);
      let c0 = ((xi - reach + MARGIN) * ics) | 0, c1 = ((xi + reach + MARGIN) * ics) | 0;
      let r0 = ((yi - reach + MARGIN) * ics) | 0, r1 = ((yi + reach + MARGIN) * ics) | 0;
      if (c0 < 0) c0 = 0; if (c1 > gwm) c1 = gwm;
      if (r0 < 0) r0 = 0; if (r1 > ghm) r1 = ghm;
      let ax = 0, ay = 0, cnt = 0, gx = 0, gy = 0, cn = 0, far = -1, farD = -1;
      const cbase = i * CMAX;
      for (let cy = r0; cy <= r1; cy++) {
        const base = cy * gw;
        const st = cellStart[base + c0], en = cellStart[base + c1 + 1];   // a row of cells is one contiguous run
        for (let s = st; s < en; s++) {
          if (s === k) continue;
          const ux = xi - sX[s], uy = yi - sY[s], rj = sR[s], want = ri + rj, d2 = ux*ux + uy*uy;
          if (rich && d2 < want*want*1.69 && d2 > 1e-9) {
            cnt++;
            const inv = 1 / Math.sqrt(d2), dp = rj - ri;
            gx -= dp * ux * inv; gy -= dp * uy * inv;      // ux points j -> i, so flip for i -> j
          }
          if (collect && d2 > 1e-6) {
            const lw = want * lf;
            if (d2 < lw * lw) {
              const q = d2 / (want * want);
              if (cn < CMAX) {
                candJ[cbase + cn] = cellItems[s]; candD[cbase + cn] = q;
                if (q > farD) { farD = q; far = cn; }
                cn++;
              } else if (q < farD) {
                candJ[cbase + far] = cellItems[s]; candD[cbase + far] = q;
                farD = -1;
                for (let c = 0; c < CMAX; c++) if (candD[cbase + c] > farD) { farD = candD[cbase + c]; far = c; }
              }
            }
          }
          if (d2 >= want*want || d2 < 1e-9) continue;
          const d = Math.sqrt(d2), push = (want - d) * 0.5 / d;
          ax += ux * push; ay += uy * push;
        }
      }
      dx[i] = ax; dy[i] = ay;
      moved += ax*ax + ay*ay;
      if (rich) { nb[i] = cnt > 255 ? 255 : cnt; gradX[i] = gx; gradY[i] = gy; }
      if (collect) candN[i] = cn;
    }
    for (let i = 0; i < N; i++) {
      let x = px[i] + dx[i] * strength, y = py[i] + dy[i] * strength;
      px[i] = x < lo ? lo : (x > hiX ? hiX : x);
      py[i] = y < lo ? lo : (y > hiY ? hiY : y);
    }
    return moved / Math.max(N, 1) * strength * strength;
  }

  /* Relaxation only pushes; nothing pulls circles into gaps. So circles idling
     unseen in the void are quietly moved next to visible circles that lack
     neighbours, arriving invisible and easing in. */
  const donors = [], holes = [];
  function redistribute(fast){
    donors.length = 0; holes.length = 0;
    for (let i = 0; i < N; i++) {
      // donors: unseen and packed in; holes: visible with at most one near neighbour
      if (pt[i] === 0 && pa[i] < 0.02 && nb[i] >= 4) donors.push(i);
      else if (pt[i] > 0.5 && nb[i] <= 1) holes.push(i);
    }
    const cap = fast ? N * 0.03 : Math.min(N * 0.004, holes.length * 0.25);
    const moves = Math.min(donors.length, holes.length, Math.ceil(cap));
    for (let m = 0; m < moves; m++) {
      const di = (rnd() * donors.length) | 0, i = donors[di];
      donors[di] = donors[donors.length - 1]; donors.pop();
      const j = holes[(rnd() * holes.length) | 0];
      const a = rnd() * 6.2832, r = pr[j] * 2.05;
      px[i] = ppx[i] = px[j] + Math.cos(a) * r;
      py[i] = ppy[i] = py[j] + Math.sin(a) * r;
      vx[i] = vy[i] = 0; pa[i] = 0; pt[i] = 0;
    }
  }

  /* threads: link each visible circle to its nearest suitable neighbours */
  const LMAX = 30000;
  let linkCount = 0, linkTop = null, linkTopN = null;
  const cJ = new Int32Array(48), cD = new Float32Array(48), cU = new Float32Array(48), cV = new Float32Array(48);
  /* one 32-byte record per thread — p0, p1, alpha, seed as floats, then two RGBA8 colours */
  let instBuf = null, instF = null, instU8 = null;
  function ensureLinkBuffers(){
    if (!instBuf) { instBuf = new ArrayBuffer(LMAX * 32); instF = new Float32Array(instBuf); instU8 = new Uint8Array(instBuf); }
    if (!linkTop || linkTop.length < N * 6) { linkTop = new Int32Array(N * 6); linkTopN = new Uint8Array(N); }
  }
  /* Choosing which circles to link is the expensive part, so it happens on
     frames with fresh candidates. Every frame just redraws the chosen pairs
     at the circles' current positions. */
  let pairI = null, pairJ = null, pairQ = null, pairCount = 0;
  function chooseLinks(){
    pairCount = 0;
    if (P.threads <= 0.001 || P.threadOpacity <= 0.001 || !candN) return;
    ensureLinkBuffers();
    if (!pairI || pairI.length < LMAX) { pairI = new Int32Array(LMAX); pairJ = new Int32Array(LMAX); pairQ = new Float32Array(LMAX); }
    const reachF = P.threadReach, maxK = Math.round(P.threadMax), bias = P.threadBias, lim2 = reachF * reachF;
    linkTopN.fill(0);
    for (let i = 0; i < N; i++) {
      if (pa[i] < 0.25) continue;
      const xi = px[i], yi = py[i], ri = pr[i], cbase = i * CMAX, cnt0 = candN[i];
      let n = 0;
      for (let c = 0; c < cnt0; c++) {
        const j = candJ[cbase + c];
        if (j >= N || pa[j] < 0.25) continue;
        const ux = px[j] - xi, uy = py[j] - yi, d2 = ux*ux + uy*uy, want = ri + pr[j];
        const q = d2 / (want * want);
        if (q >= lim2 || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        cJ[n] = j; cD[n] = d / want; cU[n] = ux / d; cV[n] = uy / d; n++;
      }
      if (!n) continue;
      // rows run along iso-lines of spacing, i.e. perpendicular to its gradient
      const gx = gradX[i], gy = gradY[i], gl2 = Math.sqrt(gx*gx + gy*gy);
      const tx = gl2 > 1e-6 ? -gy / gl2 : 0, ty = gl2 > 1e-6 ? gx / gl2 : 0;
      let k = 0;
      while (k < maxK) {
        let best = -1, bd = 1e9;
        for (let c = 0; c < n; c++) {
          if (cJ[c] < 0 || cD[c] >= bd) continue;
          if (bias !== 0 && gl2 > 1e-6) {
            const along = Math.abs(cU[c] * tx + cV[c] * ty);
            if (bias > 0 ? along < bias * 0.92 : along > 1 + bias * 0.92) continue;
          }
          best = c; bd = cD[c];
        }
        if (best < 0) break;
        const j = cJ[best]; cJ[best] = -1;
        linkTop[i*6 + k] = j; k++;
        let dup = false;
        if (j < i) for (let q = 0; q < linkTopN[j]; q++) if (linkTop[j*6 + q] === i) { dup = true; break; }
        if (dup || pairCount >= LMAX) continue;
        pairI[pairCount] = i; pairJ[pairCount] = j; pairCount++;
      }
      linkTopN[i] = k;
    }
  }
  function buildLinks(){
    linkCount = 0;
    if (!pairCount || P.threads <= 0.001 || P.threadOpacity <= 0.001) return;
    const reachF = P.threadReach, fade = P.threadFade, opac = P.threadOpacity;
    const gap = P.threadGap, thickPx = P.threadWidth * dpr;
    const thin = Math.min(thickPx, 1), lenDen = 1 / Math.max(reachF - 0.9, 0.05);
    for (let p = 0; p < pairCount; p++) {
      const i = pairI[p], j = pairJ[p];
      const vis = pa[i] < pa[j] ? pa[i] : pa[j];
      if (vis < 0.02) continue;
      let ux = px[j] - px[i], uy = py[j] - py[i];
      const d = Math.sqrt(ux*ux + uy*uy), want = pr[i] + pr[j];
      if (d < 1e-3 || d > want * reachF * 1.15) continue;         // drifted apart since it was chosen
      ux /= d; uy /= d;
      const x0 = px[i] + ux * dr[i] * gap, y0 = py[i] + uy * dr[i] * gap;
      const x1 = px[j] - ux * dr[j] * gap, y1 = py[j] - uy * dr[j] * gap;
      if ((x1 - x0) * ux + (y1 - y0) * uy <= 0.5) continue;
      let lenF = (d / want - 0.9) * lenDen; lenF = lenF < 0 ? 0 : (lenF > 1 ? 1 : lenF);
      const a = opac * vis * (1 - fade * lenF) * thin;
      if (a <= 0.002) continue;
      const seed = ((i * 0.6180339 + j * 0.3819660) % 1 + 1) % 1;
      const f = linkCount * 8, b = linkCount * 32 + 24;
      instF[f] = x0; instF[f+1] = y0; instF[f+2] = x1; instF[f+3] = y1; instF[f+4] = a; instF[f+5] = seed;
      instU8[b]   = cr[i] * 255; instU8[b+1] = cg[i] * 255; instU8[b+2] = cb[i] * 255; instU8[b+3] = 255;
      instU8[b+4] = cr[j] * 255; instU8[b+5] = cg[j] * 255; instU8[b+6] = cb[j] * 255; instU8[b+7] = 255;
      linkCount++;
    }
  }

  /* smoothed per-circle velocity, px / s, drives the RGB split */
  function trackVelocity(dt){
    if (dt <= 0) return;
    const k = 1 - Math.exp(-dt / 0.18), inv = 1 / dt;
    for (let i = 0; i < N; i++) {
      vx[i] += ((px[i] - ppx[i]) * inv - vx[i]) * k;
      vy[i] += ((py[i] - ppy[i]) * inv - vy[i]) * k;
      ppx[i] = px[i]; ppy[i] = py[i];
    }
  }

  /* ------------------------------------------------------------- letters */
  /* Your text becomes a list of atlas cells (repeated characters share one).
     Each circle then picks a position in that list. */
  let letterSeq = [0], letterKey = '';
  function glyphSeqFor(text){
    const chars = Array.from(text || ' ');
    const uniq = [], seq = [];
    for (const ch of chars) {
      let k = uniq.indexOf(ch);
      if (k < 0) { if (uniq.length >= 64) continue; uniq.push(ch); k = uniq.length - 1; }
      seq.push(k);
    }
    return { uniq: uniq.length ? uniq : [' '], seq: seq.length ? seq : [0] };
  }
  function glyphOf(i){
    const seq = letterSeq, n = seq.length;
    if (n === 1) return seq[0];
    if (P.letterMode === 'field') {
      // map visible field values across the text: a ramp like " .:-=+*#%@" becomes ASCII art
      let t = (pf[i] - P.thresh) / Math.max(1 - P.thresh, 1e-3);
      t = t < 0 ? 0 : (t > 0.999 ? 0.999 : t);
      return seq[(t * n) | 0];
    }
    const h = hash2i(i, 17, 5);
    if (P.letterMode === 'cycle') return seq[(((h * n) | 0) + Math.floor(tGlyph)) % n];
    return seq[(h * n) | 0];
  }

  /* ------------------------------------------------------------- sparkle */
  /* Each circle gets a 0..1 flash signal. Sharpness raises it to a power, so
     the same wave goes from soft breathing to brief glints. */
  function sparkleOf(i, mode, expo, cx, cy, md){
    let ph;
    if (mode === 'twinkle') {
      if (hash2i(i, 23, 7) > P.sparkShare) return 0;
      ph = tSpark * (0.55 + 0.9 * hash2i(i, 29, 3)) + hash2i(i, 31, 9);
    } else if (mode === 'pulse') {
      ph = tSpark;
    } else if (mode === 'ripple') {
      const ddx = px[i] - cx, ddy = py[i] - cy;
      ph = tSpark - Math.sqrt(ddx*ddx + ddy*ddy) / (P.sparkWave * md);
    } else {
      // field wave: phase follows the field, so pulses run along the contours
      ph = tSpark - (pf[i] + 1) / (P.sparkWave * 4);
    }
    const w = 0.5 - 0.5 * Math.cos(ph * 6.2831853);
    return expo === 1 ? w : Math.pow(w, expo);
  }

  /* ------------------------------------------------------------ streaming */
  function wrapTo(i, x, y){
    px[i] = ppx[i] = x; py[i] = ppy[i] = y;
    vx[i] = vy[i] = 0; pa[i] = 0; pt[i] = 0; hw[i] = 0;
  }
  function stream(dt){
    const sp = P.stream;
    if (sp === 0 || dt <= 0) return;
    const along = P.streamAlong, md = Math.min(W, H) || 1, sc = P.streamScale / md, ref = meanR * 0.35;
    const lo = -MARGIN, bw = W + 2 * MARGIN, bh = H + 2 * MARGIN, e = 0.02;
    for (let i = 0; i < N; i++) {
      let ux = 0, uy = 0;
      if (along > 0) {
        // rows are iso-lines of spacing: move along the tangent, circulating round each form
        const gx = gradX[i], gy = gradY[i], g = Math.sqrt(gx*gx + gy*gy);
        if (g > 1e-6) { const w = Math.min(g / ref, 1) * along / g; ux += -gy * w; uy += gx * w; }
      }
      if (along < 1) {
        // divergence-free curl noise, so currents never bunch up or tear open
        const sx = px[i] * sc + tStreamN, sy = py[i] * sc - tStreamN * 0.7;
        const cx = (snoise(sx, sy + e) - snoise(sx, sy - e)) / (2 * e);
        const cy = -(snoise(sx + e, sy) - snoise(sx - e, sy)) / (2 * e);
        ux += cx * 0.45 * (1 - along); uy += cy * 0.45 * (1 - along);
      }
      let x = px[i] + ux * sp * dt, y = py[i] + uy * sp * dt;
      // leaving the padded box: re-enter on the far side, invisible, and ease back in
      if (x < lo) wrapTo(i, x + bw, y); else if (x > lo + bw) wrapTo(i, x - bw, y);
      else if (y < lo) wrapTo(i, x, y + bh); else if (y > lo + bh) wrapTo(i, x, y - bh);
      else { px[i] = x; py[i] = y; }
      if (hw[i] > 0) { hx[i] += ux * sp * dt; hy[i] += uy * sp * dt; }
    }
  }


  const touches = new Map();                 // pointerId -> { x, y, s, down }
  function touchVisibility(){
    if (P.touchMode !== 'carve' || !touches.size) return;
    for (const t of touches.values()) {
      const R = P.touchRadius, R2 = R * R, str = Math.min(P.touchStrength * t.s, 3);
      for (let i = 0; i < N; i++) {
        const ddx = px[i] - t.x, ddy = py[i] - t.y, d2 = ddx*ddx + ddy*ddy;
        if (d2 >= R2) continue;
        const f = 1 - Math.sqrt(d2) / R;
        pt[i] *= Math.max(0, 1 - f * f * str * 2.5);
      }
    }
  }
  /* circles remember where they were first touched and drift home after release */
  function touchSpring(dt, now){
    if (now > springUntil || P.touchSpring <= 0) { if (now > springUntil) ht.fill(0); return; }
    const tau = 0.1 + (1 - P.touchSpring) * 1.4, k = 1 - Math.exp(-dt / tau), fade = dt / 4;
    for (let i = 0; i < N; i++) {
      if (hw[i] <= 0) continue;
      if (ht[i]) { ht[i] = 0; continue; }          // still under a finger this frame
      const w = hw[i] * k;
      px[i] += (hx[i] - px[i]) * w; py[i] += (hy[i] - py[i]) * w;
      hw[i] = Math.max(0, hw[i] - fade);
    }
  }
  function touchForce(dt, now){
    if (!touches.size) return;
    springUntil = now + 4;
    const mode = P.touchMode, R = P.touchRadius, R2 = R * R;
    for (const [id, t] of touches) {
      if (!t.down) { t.s *= P.touchRelease > 0 ? Math.exp(-dt / P.touchRelease) : 0; if (t.s < 0.01) { touches.delete(id); continue; } }
      const str = P.touchStrength * t.s;
      for (let i = 0; i < N; i++) {
        const ddx = px[i] - t.x, ddy = py[i] - t.y, d2 = ddx*ddx + ddy*ddy;
        if (d2 >= R2 || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), nx = ddx / d, ny = ddy / d, f = (1 - d / R), ff = f * f * str;
        if (t.down) { if (hw[i] <= 0) { hx[i] = px[i]; hy[i] = py[i]; } hw[i] = 1; ht[i] = 1; }
        if (mode === 'push')       { px[i] += nx * ff * 520 * dt; py[i] += ny * ff * 520 * dt; }
        else if (mode === 'pull')  { const k = Math.min(ff * 380 * dt, d * 0.5); px[i] -= nx * k; py[i] -= ny * k; }
        else if (mode === 'swirl') { px[i] += (-ny * ff * 460 + nx * ff * 60) * dt; py[i] += (nx * ff * 460 + ny * ff * 60) * dt; }
        else if (mode === 'carve') { pr[i] *= 1 + f * f * Math.min(str, 3) * 1.6; px[i] += nx * ff * 140 * dt; py[i] += ny * ff * 140 * dt; }
      }
    }
  }


  let palStops = [], palKey = '';
  function currentPalette(){
    const key = P.palette + '|' + P.dotCol + '|' + P.dotCol2;
    if (key !== palKey) {
      palKey = key;
      const list = P.palette === 'custom' || !PALETTES[P.palette] ? [P.dotCol, P.dotCol2] : PALETTES[P.palette];
      palStops = list.map(rgb);
    }
    return palStops;
  }
  function assignColours(){
    const mode = P.colorMode, wh = P.colWhite;
    if (mode === 'solid') {
      const c = rgb(P.dotCol);
      cr.fill(c[0]); cg.fill(c[1]); cb.fill(c[2]);
      return;
    }
    const pal = currentPalette(), n = pal.length - 1, spread = P.colSpread, off = P.colShift + tColor;
    const cx = W * 0.5, cy = H * 0.5, rad = 0.5 * Math.sqrt(W*W + H*H) || 1, inv = 1 / 6.2831853;
    for (let i = 0; i < N; i++) {
      let t;
      switch (mode) {
        case 'field':     t = pf[i] * 0.5 + 0.5; break;
        case 'density':   t = clamp(1.4 - pr[i] / meanR * 0.8, 0, 1); break;
        case 'speed':     t = clamp(Math.sqrt(vx[i]*vx[i] + vy[i]*vy[i]) / 60, 0, 1); break;
        case 'direction': t = Math.atan2(vy[i], vx[i]) * inv + 0.5; break;
        case 'radial':    { const ddx = px[i] - cx, ddy = py[i] - cy; t = Math.sqrt(ddx*ddx + ddy*ddy) / rad; break; }
        default:          t = hash2i(i, 3, 77);
      }
      // mirrored wrap: the palette runs out and back, so there's never a seam
      let u = t * spread + off; u = u - 2 * Math.floor(u / 2); if (u > 1) u = 2 - u;
      const x = u * n, k = Math.min(n - 1, x | 0), f = x - k, a = pal[k], b = pal[k + 1];
      cr[i] = a[0] + (b[0] - a[0]) * f; cg[i] = a[1] + (b[1] - a[1]) * f; cb[i] = a[2] + (b[2] - a[2]) * f;
    }
    if (wh > 0) for (let i = 0; i < N; i++) { cr[i] += (1 - cr[i]) * wh; cg[i] += (1 - cg[i]) * wh; cb[i] += (1 - cb[i]) * wh; }
  }
  function assignRotation(dt){
    const mode = P.rotMode, base = P.shapeAngle * Math.PI / 180;
    if (P.shape === 'disc' && P.stretch === 1) return;
    if (mode === 'fixed') { rot.fill(base); return; }
    const k = 1 - Math.exp(-dt / 0.2);
    for (let i = 0; i < N; i++) {
      let a;
      if (mode === 'rows') { const gx = gradX[i], gy = gradY[i]; if (gx*gx + gy*gy < 1e-10) continue; a = Math.atan2(gx, -gy) + base; }
      else if (mode === 'motion') { const sx = vx[i], sy = vy[i]; if (sx*sx + sy*sy < 4) continue; a = Math.atan2(sy, sx) + base; }
      else if (mode === 'random') { rot[i] = hash2i(i, 5, 11) * 6.2832 + base; continue; }
      else { rot[i] = hash2i(i, 5, 11) * 6.2832 + (tSpin * (0.5 + hash2i(i, 9, 3))) + base; continue; }
      // ease toward the new heading along the shortest turn
      let d = a - rot[i]; d -= 6.2831853 * Math.round(d / 6.2831853);
      rot[i] += d * k;
    }
  }

  /* what a field needs before its circles can be measured against it */
  let rdSeeded = null, rdPart = 0, shapeKey = '';
  function prepareField(dt) {
    seedInt = Math.floor(P.seed * 977); cFrame++;
    if (P.type === 'orb') prepOrb();
    if (P.type === 'meta') prepMeta();
    if (P.type === 'waves') prepWaves();
    if (P.type === 'shape') { const k = [P.shapeText, P.shapeInvert, Math.round(P.shapeBlur)].join('|'); if (k !== shapeKey) { shapeKey = k; rebuildShape(); } }
    if (P.type === 'rd') {
      if (rdSeeded !== seedInt) growRD(0);
      rdPart += P.rdSteps * dt * 60; const n = Math.floor(rdPart); rdPart -= n;
      if (n > 0) rdStep(Math.min(n, 60));
    }
  }
  /* the grown pattern after t seconds: from its seeds, 1800 steps and what it grew since (half a minute at most: by then it has its shape) */
  function growRD(t) {
    rdSeed(); rdSeeded = seedInt; rdPart = 0; rdMax = 0.3;
    for (let n = 1800 + Math.round(Math.min(t * 60 * P.rdSteps, 1800)); n > 0; n -= 60) rdStep(Math.min(n, 60));
  }

  /* one step of the packing */
  let frameNo = 0;
  function step(dt, now, still) {
    prepareField(dt);
    const warm = settle > 0; frameNo++;
    // the field moves slowly: measuring a third of the circles each frame is invisible
    updateField(warm || still ? N : Math.ceil(N / 3));
    touchVisibility(); easeVis(dt, snapVis > 0 || still); sizeRadii(); touchForce(dt, now); stream(dt); touchSpring(dt, now);
    const iters = warm ? 4 : Math.round(P.iters), str = warm ? 0.85 : P.strength, rich = warm || still || (frameNo & 1) === 0;
    for (let k = 0; k < iters; k++) { const moved = relax(str, rich && k === 0); if (!warm && k >= 1 && moved < 0.0016) break; }     // already settled: 0.04 px a pass
    if (rich) { redistribute(warm); chooseLinks(); }
    if (settle > 0) settle--; if (snapVis > 0) snapVis--;
    trackVelocity(dt);
  }
  /* start over: the circles laid where the field wants them (as many to a place as their spacing there asks for), still to settle */
  function begin(n, passes) {
    if (n !== N) alloc(n);
    rs = 7919; touches.clear(); springUntil = 0; frameNo = 0; cursor = 0;
    prepareField(0); updateField(0);
    const bw = W + 2 * MARGIN, bh = H + 2 * MARGIN, gx = Math.round(Math.sqrt(8000 * bw / bh)), gy = Math.round(8000 / gx), sum = new Float32Array(gx * gy + 1);
    const k = 1 / Math.min(W, H), flat = P.flat, tf = flat > 0 ? Math.tanh(flat) : 1;
    for (let c = 0; c < gx * gy; c++) {
      const x = c % gx, y = (c / gx) | 0; let f = evalField((-MARGIN + bw * (x + 0.5) / gx - W / 2) * k, (-MARGIN + bh * (y + 0.5) / gy - H / 2) * k);
      if (flat > 0) f = Math.tanh(flat * f) / tf;
      sum[c + 1] = sum[c] + Math.exp(2 * P.contrast * f);
    }
    for (let i = 0, c = 0; i < n; i++) {
      const u = (i + 0.5) / n * sum[gx * gy]; while (c < gx * gy - 1 && sum[c + 1] < u) c++;
      px[i] = -MARGIN + bw * (c % gx + rnd()) / gx; py[i] = -MARGIN + bh * (((c / gx) | 0) + rnd()) / gy;
    }
    pm.fill(1); sumM2 = n; [pa, pt, nb, hw, ht, rot, gradX, gradY].forEach(a => a.fill(0));
    settle = snapVis = passes;
  }
  const calm = () => { ppx.set(px); ppy.set(py); vx.fill(0); vy.fill(0); };

  let atlasTex = null, atlasKey = '';
  function ensureAtlas(){
    const key = P.letterText + '|' + P.letterFont;
    if (key === atlasKey && atlasTex) return;
    atlasKey = key;
    const g = glyphSeqFor(P.letterText);
    letterSeq = g.seq;
    const C = 128, S = C * 8, cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const x = cv.getContext('2d');
    x.clearRect(0, 0, S, S);
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    const family = FONTS[P.letterFont] || FONTS.sans;
    g.uniq.forEach((ch, k) => {
      let size = 100;
      x.font = '600 ' + size + 'px ' + family;
      let m = x.measureText(ch);
      if (m.width > C * 0.84) { size *= C * 0.84 / m.width; x.font = '600 ' + size + 'px ' + family; m = x.measureText(ch); }
      const asc = m.actualBoundingBoxAscent || size * 0.7, desc = m.actualBoundingBoxDescent || 0;
      const cx = (k % 8) * C + C / 2, cy = Math.floor(k / 8) * C + C / 2 + (asc - desc) / 2;
      x.fillText(ch, cx, cy);
    });
    if (!atlasTex) atlasTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  function dress(dt) {
    assignColours(); assignRotation(dt);
    const fill = P.fill, mn = P.minDot, mx = P.maxDot, fade = P.fadeOut, shrink = P.shrinkOut, uni = P.uniform;
    const flatR = meanR * uni, letters = P.shape === 'letter';
    if (letters) ensureAtlas();
    const smode = P.sparkMode, sOn = smode !== 'off' && P.sparkAmt > 0;
    const sExp = 1 + P.sparkSharp * P.sparkSharp * 40, sAmt = P.sparkAmt, sSwell = P.sparkSwell * sAmt;
    const darken = P.sparkDir === 'darken';
    // flash: circles rest dimmer and rise to full (plus bloom) at the peak; darken: rest full, dip at the peak
    const sRest = darken ? 1 : 1 - sAmt * (1 - P.sparkRest);
    const sRise = darken ? -0.92 * sAmt : (1 - sRest) + P.sparkGlow * sAmt;
    const scx = W * 0.5, scy = H * 0.5, smd = Math.min(W, H) || 1;
    for (let i = 0, v = 0; i < N; i++, v += STRIDE) {
      const vis = pa[i], rs = 1 - shrink + shrink * vis;
      let r = (pr[i] * (1 - uni) + flatR) * fill * rs;
      const floor = mn * rs;
      if (r < floor) r = floor; else if (r > mx) r = mx;
      let al = 1 - fade + fade * vis;
      if (sOn) {
        const k = sparkleOf(i, smode, sExp, scx, scy, smd);
        r *= darken ? 1 - 0.7 * sSwell * k : 1 + sSwell * k;
        al *= sRest + sRise * k;
      }
      verts[v] = px[i]; verts[v+1] = py[i]; verts[v+2] = r; verts[v+3] = al;
      verts[v+4] = vx[i]; verts[v+5] = vy[i];
      verts[v+6] = cr[i]; verts[v+7] = cg[i]; verts[v+8] = cb[i]; verts[v+9] = rot[i];
      verts[v+10] = letters ? glyphOf(i) : 0;
      dr[i] = r;
    }
    buildLinks();
  }

  /* ---- drawing */
  const pPts = program(gl, F_POINTS, 'eternal circles', V_POINTS), pLines = program(gl, F_LINES, 'eternal threads', V_LINES), pFb = program(gl, F_FEEDBACK, 'eternal trails'),
    pEx = program(gl, F_EXTRACT, 'eternal bright'), pBlur = program(gl, F_BLUR, 'eternal blur'), pFinal = program(gl, F_FINAL, 'eternal ground');
  const maxPt = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) || [1, 64])[1] || 64;
  const T = () => target(gl, 4, 4), tScene = T(), bl = [[T(), T()], [T(), T()], [T(), T()]]; let tAcc = [T(), T()], acc = tScene;
  const ptBuf = gl.createBuffer(), linkBuf = gl.createBuffer(), corner = gl.createBuffer(), vaoP = gl.createVertexArray(), vaoL = gl.createVertexArray(), blank = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, blank); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.bindVertexArray(vaoP); gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf);
  [[2, 0], [1, 8], [1, 12], [2, 16], [3, 24], [1, 36], [1, 40]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, o); });
  gl.bindVertexArray(vaoL); gl.bindBuffer(gl.ARRAY_BUFFER, corner); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 1, 0, -1, 1, 1, 1, -1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, linkBuf);
  [[4, gl.FLOAT, 0], [2, gl.FLOAT, 16], [4, gl.UNSIGNED_BYTE, 24], [4, gl.UNSIGNED_BYTE, 28]].forEach(([n, t, o], i) => { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, n, t, t !== gl.FLOAT, 32, o); gl.vertexAttribDivisor(i + 1, 1); });
  gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);

  /* threads and circles, added up; then the trails under them (dt 0: none, only what is there now) */
  function paint(dt, first) {
    if (P.shape === 'letter') ensureAtlas();
    bindTarget(gl, tScene, true); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
    if (linkCount > 0) {
      const thick = P.threadWidth * dpr, half = Math.max(thick, 1) * 0.5 + 1;
      pLines.use().setAll({ uRes: [W, H], uHw: half / dpr, uHwPx: half, uThick: thick, uExposure: P.exposure, uTime: tThread % 1, uPulse: P.threadPulse, uPulseLen: P.threadPulseLen,
        uBright: P.threads, uMix: P.threadColMix, uThreadCol: rgb(P.threadCol) });
      gl.bindVertexArray(vaoL); gl.bindBuffer(gl.ARRAY_BUFFER, linkBuf); gl.bufferData(gl.ARRAY_BUFFER, instU8.subarray(0, linkCount * 32), gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, linkCount);
    }
    const split = P.split > 0.001 && P.splitMax > 0;
    pPts.use().setAll({ uAtlas: { tex: P.shape === 'letter' && atlasTex ? atlasTex : blank }, uRes: [W, H], uDpr: dpr, uMaxPt: maxPt, uSoft: P.softF, uExposure: P.exposure, uSplit: P.split, uSplitMax: P.splitMax,
      uShape: Math.max(0, SHAPES.indexOf(P.shape)), uStroke: P.stroke, uStretch: P.stretch, uStretchF: P.stretch, uAlphaScale: split ? 1 / 3 : 1 });
    gl.bindVertexArray(vaoP); gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
    for (const c of split ? [[1, 0, 0, -1], [0, 1, 0, 0], [0, 0, 1, 1]] : [[1, 1, 1, 0]]) { pPts.set('uChan', c.slice(0, 3)).set('uSign', c[3]); gl.drawArrays(gl.POINTS, 0, N); }
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.disable(gl.BLEND);
    acc = tScene;
    if (P.fbAmount > 0.001 && dt > 0) {
      draw(gl, pFb, tAcc[1], { uScene: { tex: tScene.tex }, uPrev: { tex: tAcc[0].tex }, uDecay: first ? 0 : Math.pow(P.fbAmount, dt * 60), uZoom: Math.exp(P.fbZoom * dt), uRot: P.fbRotate * Math.PI / 180 * dt, uAspect: W / H, uBlend: P.fbBlend });
      tAcc.reverse(); acc = tAcc[0];
    }
  }
  /* the glow and the ground */
  function finish(out) {
    if (P.glow > 0.001) {
      draw(gl, pEx, bl[0][0], { uTex: { tex: acc.tex }, uThresh: P.glowThresh }); let src = bl[0][0];
      for (const [main, tmp] of bl) {
        draw(gl, pBlur, tmp, { uTex: { tex: src.tex }, uDir: [P.glowRadius / src.w, 0] }); draw(gl, pBlur, main, { uTex: { tex: tmp.tex }, uDir: [0, P.glowRadius / tmp.h] }); src = main;
      }
    }
    draw(gl, pFinal, out, { uAcc: { tex: acc.tex }, uB0: { tex: bl[0][0].tex }, uB1: { tex: bl[1][0].tex }, uB2: { tex: bl[2][0].tex }, uGlow: P.glow > 0.001 ? P.glow : 0, uBg: rgb(P.bgCol), uSee: P.ground === 'clear' ? 1 : 0 });
  }

  /* settled at the moment t, its last steps run with their trails */
  function full(t) {
    const t0 = Math.max(0, t - RUN * H0); seedInt = Math.floor(P.seed * 977);
    if (P.type === 'rd') growRD(t0);
    runTime(0, t0); begin(Math.round(P.count), WARM); while (settle > 0) step(0, t0);
    calm();
    for (let i = RUN; i >= 0; i--) { const at = Math.max(0, t - i * H0); runTime(0, at); step(H0, at); dress(H0); paint(H0, i === RUN); }
  }
  /* the same, quicker and without trails: while you scrub or change something with the clock standing still */
  function quick(t, over) { if (over) { runTime(0, t); begin(Math.round(P.count), 10); while (settle > 1) step(0, t); } else settle = Math.max(settle, 1); step(0, t, true); calm(); dress(0); paint(0); }

  let wait = 0, extra = 0, burst = 0, last = null;
  const edited = watch();
  return {
    burst: (s) => { burst += typeof s === 'number' ? s : 1; }, reseed: () => { extra = -1; },
    pointer(e) {
      if (P.touchMode === 'off') return;
      const up = !e || e.type === 'pointerup' || e.type === 'pointercancel' || !e.buttons || e.x == null, t = touches.get('p');
      if (up) { if (t) t.down = false; } else touches.set('p', { x: e.x * W, y: e.y * H, s: 1, down: true });
    },
    render(out, f, V) {
      for (const k in DEFAULTS) P[k] = typeof DEFAULTS[k] === 'boolean' ? V[k] === 'on' : V[k];
      dpr = f.unit; const w = f.W / dpr, h = f.H / dpr, sized = Math.abs(w - W) > 0.5 || Math.abs(h - H) > 0.5 || !N; W = w; H = h;
      if (tScene.w !== f.W || tScene.h !== f.H) { [tScene, ...tAcc].forEach(t => t.resize(f.W, f.H)); bl.forEach((p, i) => p.forEach(t => t.resize(f.W >> (i + 1), f.H >> (i + 1)))); last = null; }
      if (extra < 0) extra = hash1(f.t * 5.13 + 3) * 100; if (f.jumped) extra = 0;
      P.seed += extra;
      const touched = edited(V), dt = Math.min(f.dt || 0, 0.1), made = N && !sized && last && Math.round(P.count) === N;
      if (f.jumped && made && f.playing && !f.rendering) { runTime(0, f.t); settle = Math.max(settle, 8); step(dt, f.t); dress(dt); paint(dt); wait = 0; }   // (playback looped: flow on)
      else if (!made || (f.jumped && (f.playing || f.rendering))) { full(f.t); wait = 0; }
      else if (f.jumped) { quick(f.t, true); wait = 8; }
      else if (dt > 0) {
        if (wait) { full(f.t); wait = 0; }
        else {
          if (burst) { shove(burst); burst = 0; }
          runTime(dt); step(dt, f.t); dress(dt); paint(dt);
        }
      } else if (touched) { runTime(0, f.t); quick(f.t); wait = 8; }
      else if (wait && !--wait) full(f.t);
      else if (last === out && !touches.size) { finish(out); return; }
      last = out; finish(out);
    },
    dispose() { [tScene, ...tAcc, ...bl.flat()].forEach(t => t.dispose()); [ptBuf, linkBuf, corner].forEach(b => gl.deleteBuffer(b)); [vaoP, vaoL].forEach(v => gl.deleteVertexArray(v)); [blank, atlasTex].forEach(t => t && gl.deleteTexture(t)); },
  };
  /* a one-off shove outward from the middle */
  function shove(s) {
    const cx = W * 0.5, cy = H * 0.5, R = Math.hypot(W, H) * 0.55;
    for (let i = 0; i < N; i++) {
      const ddx = px[i] - cx, ddy = py[i] - cy, d = Math.sqrt(ddx*ddx + ddy*ddy) || 1, f = Math.max(0, 1 - d / R), k = f * f * 90 * s;
      px[i] += ddx / d * k; py[i] += ddy / d * k; ppx[i] = px[i]; ppy[i] = py[i]; hw[i] = 0;
    }
    settle = Math.max(settle, 25);
  }
}

export default {
  kind: 'eternal', name: 'Eternal Recurrence',
  startFx: () => [['tiles', {}]],
  create(host) {
    const E = engine(host.gl);
    return {
      tabs: TABS, keep: KEEP, heavyKeys: ['count', 'seed'],
      presets: GLOBAL_PRESETS.map(g => ({ name: g.name, desc: g.desc, values: look(g) })),
      actions: [['burst', 'Burst', (s) => E.burst(s)], ['seed', 'New seed', () => E.reseed()]],
      pointer: (e) => E.pointer(e),
      render: (out, f) => E.render(out, f, host.values),
      dispose: () => E.dispose(),
    };
  },
};
