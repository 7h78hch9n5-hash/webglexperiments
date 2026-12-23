/* Ember Blocks: the gallery's Ember Blocks as a layer (from experiments/ember-blocks): columns of glowing blocks cut into ever smaller
   cells that flicker, drop in, or come and go one by one; bands stretched into bars, a rainbow on the smears, a glow.
   [studio]: drawn at a size of its own (Resolution, in lines), so it looks the same whatever the size of the picture; every chance comes
   from Seed; Flow runs in fixed steps from the start, so any moment always looks the same (up to two minutes back); trails follow
   the clock instead of the frame rate, and after a jump their last stretch is run first; Ground can be see-through. Left out: its own
   grain (there is a Grain effect), Randomize, and loading a picture of your own (its painted sunset is there). */
import { program, draw, target } from '../core/gl.js';
import { phase, watch } from './util.js';

const EASES = ['Linear','Sine in-out','Cubic in-out','Quint in-out','Expo in-out','Cubic out','Expo out','Back out','Cubic in','Expo in','Back in'];
const EASE_FNS = [
  t => t,
  t => .5-.5*Math.cos(Math.PI*t),
  t => t<.5 ? 4*t*t*t : 1-Math.pow(-2*t+2,3)/2,
  t => t<.5 ? 16*Math.pow(t,5) : 1-Math.pow(-2*t+2,5)/2,
  t => t<=0?0:t>=1?1: t<.5 ? Math.pow(2,20*t-10)/2 : (2-Math.pow(2,-20*t+10))/2,
  t => 1-Math.pow(1-t,3),
  t => t>=1?1:1-Math.pow(2,-10*t),
  t => { const c1=1.70158,c3=c1+1,u=t-1; return 1+c3*u*u*u+c1*u*u; },
  t => t*t*t,
  t => t<=0?0:Math.pow(2,10*t-10),
  t => { const c1=1.70158,c3=c1+1; return c3*t*t*t-c1*t*t; },
];
const easeFn = (t, m) => (EASE_FNS[Math.round(m)] || EASE_FNS[0])(Math.min(1, Math.max(0, t)));
const EASE_OPTS = EASES.map((n,i) => [i, n]);

const F = {
  pct:  v => v <= 0.0005 ? 'off' : Math.round(v*100) + '%',
  pctA: v => Math.round(v*100) + '%',
  s:    v => (v < 1 ? v.toFixed(2) : v.toFixed(1)) + ' s',
  sOff: v => v <= 0.0005 ? 'off' : F.s(v),
  px:   v => v <= 0.0005 ? 'off' : (v < 10 ? v.toFixed(1) : v.toFixed(0)) + ' px',
  hz:   v => v <= 0.0005 ? 'off' : v.toFixed(2) + ' Hz',
  per:  v => v <= 0.0005 ? 'off' : v.toFixed(2) + ' /s',
  int:  v => Math.round(v).toString(),
  x:    v => v.toFixed(2) + '×',
  n:    v => v.toFixed(2),
  scr:  v => Math.round(v*100) + '% up',
};

const PALETTES = [
  {n:'Ember', bg:'#130e1c', c0:'#3b0b10', c1:'#d8231a', c2:'#ee6a17', c3:'#fcc332'},
  {n:'Infrared', bg:'#0d0612', c0:'#2a0636', c1:'#8a0f5c', c2:'#ff2a2a', c3:'#ffd23f'},
  {n:'Magenta dusk', bg:'#12091a', c0:'#2e0b33', c1:'#b0147a', c2:'#ff4fa0', c3:'#ffc2d9'},
  {n:'Ultraviolet', bg:'#0a0718', c0:'#1b0e40', c1:'#5b2bd6', c2:'#a44dff', c3:'#ffb3f5'},
  {n:'Cobalt', bg:'#070b1a', c0:'#0b1640', c1:'#1f3fd1', c2:'#3d8bff', c3:'#bfe3ff'},
  {n:'Sea glass', bg:'#06121a', c0:'#0b2e33', c1:'#138a8a', c2:'#39c9b0', c3:'#c8f7e6'},
  {n:'Acid', bg:'#0b0f0a', c0:'#132a0e', c1:'#3fa21a', c2:'#9be21c', c3:'#efff6a'},
  {n:'Toxic', bg:'#0a0a06', c0:'#1f1a05', c1:'#b8a000', c2:'#e8ff00', c3:'#ff3d7f'},
  {n:'Brass', bg:'#100d08', c0:'#2e2210', c1:'#8a5a1a', c2:'#c9922e', c3:'#f4dc9a'},
  {n:'Candy', bg:'#140a14', c0:'#3a1030', c1:'#ff5e7e', c2:'#ffb347', c3:'#7ef0ff'},
  {n:'Ice', bg:'#0a0e14', c0:'#1a2433', c1:'#5b7fa6', c2:'#a9cbe8', c3:'#ffffff'},
  {n:'Mono', bg:'#0c0c0e', c0:'#1e1e22', c1:'#5a5a62', c2:'#a8a8b0', c3:'#f2f2f4'},
];
const PAL_KEYS = ['bg','c0','c1','c2','c3'];
const colours = name => { const p = PALETTES.find(x => x.n === name); const o = {}; PAL_KEYS.forEach(k => o[k] = p[k]); return o; };

const TABS = [
  { id:'look', name:'Look', groups:[
    { name:'Layout', rows:[
      { k:'seed', label:'Seed', min:0, max:999, step:1, value:42, lfo:false, format:F.int, tip:'Picks a different random arrangement. Same seed, same layout.' },
      { type:'buttons', buttons:[{ label:'New seed', onClick: p => p.set('seed', Math.floor(Math.random()*1000)) }] },
      { k:'cols', label:'Columns', min:1, max:8, step:1, value:3, format:F.int, tip:'How many vertical columns the stack is split into.' },
      { k:'width', label:'Width', min:0.1, max:2.5, step:0.01, value:0.55, format:F.n, tip:'Width of the whole stack, relative to the short side of the picture.' },
      { k:'colSpread', label:'Col variety', min:0, max:0.9, step:0.01, value:0.45, format:F.pct, tip:'How different the column widths are. Off makes every column equal.' },
      { k:'topY', label:'Top', min:0.2, max:1.1, step:0.01, value:0.9, format:F.scr, tip:'Where the stack can reach, as a share of the picture\u2019s height from the bottom. Above 100% it runs off the top.' },
      { k:'bottomY', label:'Bottom', min:-0.4, max:0.5, step:0.01, value:-0.05, format:F.scr, tip:'Where the stack starts. Below 0% it bleeds off the bottom edge, as in the recording.' },
      { k:'minTop', label:'Skyline', min:0, max:1, step:0.01, value:0.45, format:F.pct, tip:'How ragged the tops of the columns are. Off keeps them level; high lets some columns be much shorter.' },
    ]},
    { name:'Subdivision', rows:[
      { k:'depth', label:'Depth', min:1, max:9, step:1, value:5, format:F.int, tip:'How many times each column is split into smaller rectangles. More depth, smaller cells.' },
      { k:'hBias', label:'Horizontal', min:0, max:1, step:0.01, value:0.58, format:F.pctA, tip:'Preference for horizontal cuts (stacked slabs) over vertical cuts (side-by-side cells).' },
      { k:'jitter', label:'Cut jitter', min:0, max:1, step:0.01, value:0.8, format:F.pct, tip:'How far cuts wander from the middle. Off splits every cell exactly in half.' },
      { k:'stop', label:'Early stop', min:0, max:0.8, step:0.01, value:0.28, format:F.pct, tip:'Chance a cell stops splitting early, leaving some large calm blocks among the small ones.' },
      { k:'minCell', label:'Min cell', min:1, max:40, step:1, value:5, format:F.px, tip:'Cells smaller than this are never split further.' },
    ]},
    { name:'Cells', rows:[
      { k:'empty', label:'Dark cells', min:0, max:1, step:0.01, value:0.24, format:F.pct, tip:'Share of cells drawn in the darkest palette colour instead of bright ones.' },
      { k:'stripe', label:'Stripes', min:0, max:1, step:0.01, value:0.16, format:F.pct, tip:'Share of cells filled with barcode-like horizontal stripes.' },
      { k:'stripeNarrow', label:'In narrow', min:0, max:1, step:0.01, value:0.8, format:F.pct, tip:'How strongly stripes prefer thin cells. Off spreads them evenly.' },
      { k:'pitch', label:'Stripe pitch', min:1, max:16, step:0.5, value:3, format:F.px, tip:'Spacing between stripe lines.' },
      { k:'border', label:'Outline', min:0, max:6, step:0.1, value:1.2, format:F.px, tip:'Thickness of the dark line around every cell.' },
      { k:'borderDark', label:'Outline ink', min:0, max:1, step:0.01, value:0.5, format:F.pct, tip:'How dark the outlines are. Off hides them.' },
      { k:'texture', label:'Scanlines', min:0, max:0.6, step:0.01, value:0.12, format:F.pct, tip:'Fine horizontal noise inside cells, like a video capture.' },
      { k:'shade', label:'Gradient', min:0, max:0.6, step:0.01, value:0.15, format:F.pct, tip:'Soft light-to-dark shading inside each cell.' },
      { k:'lowDim', label:'Dim bottom', min:0, max:1, step:0.01, value:0.55, format:F.pct, tip:'Darkens the lower part of each column so the stack glows from the top.' },
    ]},
    { name:'Colour', rows:[
      { type:'color', colors:[ { k:'bg', label:'Ground', value:'#130e1c' }, { k:'c0', label:'Dark', value:'#3b0b10' }, { k:'c1', label:'Low', value:'#d8231a' }, { k:'c2', label:'Mid', value:'#ee6a17' }, { k:'c3', label:'High', value:'#fcc332' } ], palette:{ presets: PALETTES.map(p => ({ name: p.n, colors: PAL_KEYS.map(k => p[k]) })) } },
      { k:'palBias', label:'Warmth', min:0.3, max:4, step:0.01, value:2.1, format:F.x, tip:'Balance between the Low and High colours. Higher keeps most cells near Low; lower lets High take over.' },
      { k:'brightVar', label:'Bright var', min:0, max:1, step:0.01, value:0.35, format:F.pct, tip:'How much brightness varies from cell to cell.' },
    ]},
    { name:'Glow & finish', rows:[
      { k:'bloom', label:'Glow', min:0, max:3, step:0.01, value:0.9, format:F.pct, tip:'Strength of the soft halo around bright blocks.' },
      { k:'bloomRadius', label:'Glow size', min:0.2, max:4, step:0.01, value:1.5, format:F.x, tip:'How far the halo spreads.' },
      { k:'vignette', label:'Vignette', min:0, max:1.5, step:0.01, value:0.35, format:F.pct, tip:'Darkens the corners of the screen.' },
      { k:'exposure', label:'Exposure', min:0.3, max:2.5, step:0.01, value:1, format:F.x, tip:'Overall brightness of the blocks and glow.' },
      { k:'ground', type:'chips', label:'Ground', value:'own', seg:true, options:[['own','Its colour'],['clear','See-through']], tip:'See-through: only the blocks and their glow, over what lies under this layer.' },
      { k:'scale', label:'Resolution', min:0.2, max:2, step:0.01, value:0.65, lfo:false, format:F.pctA, tip:'How finely the blocks are drawn, whatever the size of the picture: 100% is 1080 lines. Lower is softer, like the recording. Presets never change this.' },
    ]},
  ]},

  { id:'motion', name:'Motion', groups:[
    { name:'Block motion', rows:[
      { k:'motion', type:'chips', label:'Mode', value:2, options:[[0,'Still'],[1,'Drop-in'],[2,'Flow']],
        tip:'Still: blocks stay put and only flicker. Drop-in: whole columns fill block by block, then leave. Flow: single blocks come and go all the time.' },
      { k:'arriveEase', type:'chips', label:'Arrive ease', value:6, options:EASE_OPTS, tip:'Curve used when a block comes in. Out curves rush in and settle softly; Back out overshoots a little.' },
      { k:'leaveEase', type:'chips', label:'Leave ease', value:8, options:EASE_OPTS, tip:'Curve used when a block leaves. In curves start slow and accelerate away; Back in pulls back before shooting off.' },
      { k:'bounce', label:'Bounce', min:0, max:1, step:0.01, value:0.3, format:F.pct, tip:'Small bounce when a block lands.' },
      { k:'moveFlicker', label:'Move flicker', min:0, max:1, step:0.01, value:0.2, format:F.pct, tip:'How much a block keeps re-rolling while it travels. Off holds its look until it lands.' },
    ]},
    { name:'Flow', rows:[
      { k:'flowRate', label:'Leaving', min:0, max:4, step:0.01, value:0.6, format:F.per, tip:'Blocks leaving per second, in each column. Off freezes the flow.' },
      { k:'leaveTime', label:'Leave time', min:0.05, max:2, step:0.01, value:0.3, format:F.s, tip:'How long a block takes to leave the screen. Short is a quick snap.' },
      { k:'arriveTime', label:'Arrive time', min:0.1, max:3, step:0.01, value:0.7, format:F.s, tip:'How long a replacement takes to travel into place.' },
      { k:'refillDelay', label:'Refill wait', min:0, max:3, step:0.01, value:0.4, format:F.sOff, tip:'Pause between a block leaving and its replacement setting off.' },
      { k:'closeGap', label:'Close gaps', min:0, max:1, step:0.01, value:0.5, format:F.pctA, tip:'Odds that the column slides together after a block leaves. 0% always leaves a hole for the replacement; 100% always closes up.' },
      { k:'closeTime', label:'Close time', min:0.05, max:3, step:0.01, value:0.5, format:F.s, tip:'How long the column takes to slide together.' },
      { k:'closeEase', type:'chips', label:'Close ease', value:2, options:EASE_OPTS, tip:'Curve used when the column slides together or gets pushed along.' },
      { k:'innerChance', label:'Inner leave', min:0, max:1, step:0.01, value:0.2, format:F.pct, tip:'Chance the leaving block comes from the middle of the column (passing behind the others) instead of an end.' },
      { k:'blockSize', label:'Block size', min:0.03, max:0.5, step:0.005, value:0.14, format:F.pctA, tip:'Typical block height, as a share of the stack.' },
    ]},
    { name:'Drop-in', rows:[
      { k:'dir', type:'chips', label:'Direction', value:0, options:[[0,'Down'],[1,'Up'],[2,'Alternate'],[3,'Random']], tip:'Down enters from the top and stacks from the bottom; Up is the mirror. Alternate flips per column; Random re-rolls each cycle.' },
      { k:'blocks', label:'Blocks', min:2, max:12, step:1, value:6, format:F.int, tip:'Blocks in each column per cycle.' },
      { k:'dropInterval', label:'Between', min:0.05, max:2, step:0.01, value:0.35, format:F.s, tip:'Time between one block setting off and the next.' },
      { k:'fallTime', label:'Travel', min:0.1, max:3, step:0.01, value:0.6, format:F.s, tip:'How long each block takes to travel in.' },
      { k:'hold', label:'Hold', min:0, max:10, step:0.1, value:2.5, format:F.sOff, tip:'How long a full column stays before leaving.' },
      { k:'exitTime', label:'Exit', min:0.2, max:4, step:0.05, value:1, format:F.s, tip:'How long the full column takes to leave.' },
      { k:'exitMode', type:'chips', label:'Exit way', value:0, options:[[0,'Keep going'],[1,'Way they came']], tip:'Keep going carries on off the far edge; Way they came reverses back out.' },
      { k:'stagger', label:'Stagger', min:0, max:1, step:0.01, value:0.6, format:F.pct, tip:'How far out of step the columns are. Off makes every column fill and leave together.' },
    ]},
    { name:'Flicker & trails', rows:[
      { k:'speed', label:'Speed', min:0, max:3, step:0.01, value:1, format:F.x, tip:'Master speed for everything that moves.' },
      { k:'rate', label:'Re-rolls', min:0, max:12, step:0.1, value:2.2, format:F.per, tip:'How often cells change their split and colour. Off holds them still.' },
      { k:'layoutRate', label:'Reshuffle', min:0, max:3, step:0.01, value:0.35, format:F.per, tip:'How often column widths change. Still mode only.' },
      { k:'desync', label:'Desync', min:0, max:1, step:0.01, value:1, format:F.pct, tip:'Off makes all cells change at once; high lets each keep its own clock.' },
      { k:'glitch', label:'Row glitch', min:0, max:0.5, step:0.01, value:0.06, format:F.pct, tip:'Share of thin rows that jump sideways for a moment.' },
      { k:'glitchShift', label:'Glitch shift', min:0, max:0.2, step:0.005, value:0.04, format:F.n, tip:'How far glitched rows jump.' },
      { k:'persist', label:'Trails', min:0, max:0.97, step:0.01, value:0.55, format:F.pct, tip:'How long old frames linger. High values leave long ghosts behind moving blocks.' },
      { k:'smear', label:'Trail drift', min:-4, max:4, step:0.1, value:1, format:v => (v === 0 ? 'off' : v.toFixed(1) + ' px'), tip:'Moves the trails up (positive) or down (negative) each frame, so ghosts drip.' },
    ]},
  ]},

  { id:'stretch', name:'Stretch', groups:[
    { name:'Stretch', rows:[
      { k:'stretchDir', type:'chips', label:'Direction', value:1, options:[[0,'Rows'],[1,'Columns']], tip:'Rows pull colours sideways into horizontal bars; Columns pull them up and down.' },
      { k:'stretch', label:'Amount', min:0, max:0.6, step:0.01, value:0.08, format:F.pct, tip:'Share of bands that stretch at any moment. Off turns stretching off.' },
      { k:'stretchLen', label:'Length', min:0, max:1, step:0.01, value:0.55, format:F.pct, tip:'How far colours are pulled out.' },
      { k:'stretchFade', label:'Fade', min:0, max:1, step:0.01, value:0.45, format:F.pct, tip:'How quickly bars fade with distance. Off lets them run to the screen edge.' },
      { k:'stretchBand', label:'Thickness', min:1, max:40, step:1, value:3, format:F.px, tip:'Thickness of each stretched band.' },
      { k:'barRate', label:'New bars', min:0, max:12, step:0.05, value:1.2, format:F.per, tip:'How often each band rolls a new bar. Lower means longer-lived bars, so their motion reads better.' },
      { k:'hSmear', label:'Side smear', min:0, max:80, step:1, value:10, format:F.px, tip:'Drags colours off to the right, brightest colours winning.' },
    ]},
    { name:'Bar motion', rows:[
      { k:'slide', label:'Slide', min:0, max:1, step:0.01, value:0.3, format:F.pct, tip:'How far a bar travels along its band.' },
      { k:'slideMode', type:'chips', label:'Slide style', value:0, options:[[0,'Once per bar'],[1,'Back and forth']], tip:'Once per bar travels one way across the bar\u2019s life. Back and forth swings at the speed below.' },
      { k:'slideSpeed', label:'Swing speed', min:0, max:4, step:0.01, value:0.6, format:F.hz, tip:'Speed of the back-and-forth swing.' },
      { k:'grow', label:'Grow', min:0, max:1, step:0.01, value:0.6, format:F.pct, tip:'How much bars extend and retract.' },
      { k:'growSpeed', label:'Grow speed', min:0, max:4, step:0.01, value:0, format:v => v <= 0.0005 ? 'per bar' : v.toFixed(2) + ' Hz', tip:'At zero, each bar grows and shrinks once over its life. Above zero, it pulses at this rate.' },
    ]},
    { name:'Rainbow', rows:[
      { k:'rb', label:'Rainbow', min:0, max:1, step:0.01, value:0.85, format:F.pct, tip:'Turns brightness into bands of spectrum, broken up by a jittery dither.' },
      { k:'rbWhere', type:'chips', label:'Where', value:1, options:[[0,'Everywhere'],[1,'Stretch & smear']], tip:'Stretch & smear keeps the rainbow on stretched bars, smears and trails only.' },
      { k:'rbTrail', label:'On trails', min:0, max:1, step:0.01, value:0.7, format:F.pct, tip:'How much the ghost trails of changing cells count as smears.' },
      { k:'rbFreq', label:'Bands', min:0.5, max:12, step:0.1, value:3, format:F.n, tip:'How many times the spectrum repeats from dark to bright.' },
      { k:'rbDither', label:'Dither', min:0, max:1, step:0.01, value:0.5, format:F.pct, tip:'Fine jittery pattern that breaks up the bands.' },
      { k:'rbSpeed', label:'Drift', min:-5, max:5, step:0.05, value:0.8, format:v => v === 0 ? 'off' : v.toFixed(2), tip:'Cycles the colours over time. Negative runs the other way.' },
    ]},
  ]},

  { id:'image', name:'Picture', groups:[
    { name:'Source', rows:[
      { k:'source', type:'chips', label:'Picture', value:'sample', seg:true, options:[['none','None'],['sample','Sunset']], tip:'A picture the blocks take their colours and their detail from. Sunset: a small painted scene, sun over a dark sea.' },
    ]},
    { name:'Sampling', rows:[
      { k:'imgMix', label:'Image colour', min:0, max:1, step:0.01, value:1, format:F.pct, tip:'Blend between the image\u2019s own colours and the palette. Off ignores the image colours.' },
      { k:'remap', label:'Recolour', min:0, max:1, step:0.01, value:0.35, format:F.pct, tip:'Keeps the image\u2019s light and dark but paints it with the palette.' },
      { k:'detail', label:'Detail splits', min:0, max:1, step:0.01, value:0.45, format:F.pct, tip:'How strongly busy parts of the image get more, smaller cells. Off ignores the image when splitting.' },
      { k:'inside', label:'Inside cells', min:0, max:1, step:0.01, value:0, format:F.pct, tip:'Shows the actual picture inside each cell instead of one flat colour.' },
      { k:'mask', label:'Drop dark', min:0, max:0.6, step:0.01, value:0.04, format:F.pct, tip:'Cells over image areas darker than this become background, which makes silhouettes.' },
    ]},
  ]},
];

const PRESETS = [
  { name:'Recording', desc:'Closest to the original clip: still ember blocks flickering in three columns.',
    values:{ ...colours('Ember'), motion:0, imgMix:0, source:'none', stretch:0.04, rb:0.4 } },
  { name:'Conveyor', desc:'Cobalt blocks that always close up, so each column moves like a belt.',
    values:{ ...colours('Cobalt'), imgMix:0, source:'none', motion:2, closeGap:1, flowRate:1.2, closeTime:0.45, closeEase:3, arriveEase:6, leaveEase:9, innerChance:0 } },
  { name:'Holes', desc:'Gaps stay open and inner blocks slip out, so the stack is full of windows.',
    values:{ ...colours('Ultraviolet'), imgMix:0, source:'none', motion:2, closeGap:0, innerChance:0.6, refillDelay:1.2, blockSize:0.08, flowRate:1, lowDim:0.2 } },
  { name:'Rain', desc:'Sea-glass columns drop in fast from the top with a bounce, under sliding vertical bars.',
    values:{ ...colours('Sea glass'), imgMix:0, source:'none', motion:1, dir:0, dropInterval:0.12, fallTime:0.35, bounce:0.7, hold:1.2, stretchDir:1, stretch:0.15, slide:0.6, barRate:0.8 } },
  { name:'Rising tower', desc:'One tall infrared column that rises from below and leaves the way it came.',
    values:{ ...colours('Infrared'), imgMix:0, source:'none', motion:1, dir:1, cols:1, width:0.35, depth:7, exitMode:1, arriveEase:3, leaveEase:3, blocks:8, minTop:0.1 } },
  { name:'Spectrum', desc:'Grey blocks with rainbow everywhere and heavy sideways smears.',
    values:{ ...colours('Mono'), imgMix:0, source:'none', motion:2, rb:1, rbWhere:0, rbFreq:5, stretch:0.2, stretchDir:0, hSmear:34, persist:0.7 } },
  { name:'Glitch storm', desc:'Fast re-rolls, jumping rows and long stretch bars in toxic yellow.',
    values:{ ...colours('Toxic'), imgMix:0, source:'none', motion:0, rate:8, glitch:0.3, glitchShift:0.12, stretch:0.35, stretchLen:0.8, barRate:4, persist:0.3, depth:7 } },
  { name:'Slow brass', desc:'Calm, glowing brass blocks drifting in and out on long, soft curves.',
    values:{ ...colours('Brass'), imgMix:0, source:'none', motion:2, flowRate:0.2, leaveTime:1.4, arriveTime:2.2, closeTime:1.6, arriveEase:3, leaveEase:3, closeEase:3, rate:0.6, bloom:1.6, stretch:0.02, bounce:0 } },
  { name:'Picture', desc:'Lets the picture read through: fine detail splits, few dark cells, gentle flow.',
    values:{ imgMix:1, remap:0.15, detail:0.7, depth:8, stop:0.12, empty:0.05, lowDim:0, minTop:0.1, motion:2, flowRate:0.3, width:0.75, topY:0.93, bottomY:0.07, stretch:0.03 } },
];

const HASH = `
uint hu(uint x){ x^=x>>16; x*=0x7feb352dU; x^=x>>15; x*=0x846ca68bU; x^=x>>16; return x; }
float hash(vec3 p){ uvec3 u = floatBitsToUint(p); return float(hu(u.x ^ hu(u.y ^ hu(u.z)))) / 4294967295.0; }`;

const SCENE = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform vec2 uRes; uniform float uTime, uSeed;
uniform float uCols, uWidth, uColSpread, uTopY, uBottomY, uMinTop;
uniform float uDepth, uHBias, uJitter, uStop, uMinCell;
uniform float uStripeNarrow;
uniform sampler2D uFlow;
uniform float uArriveEase, uLeaveEase;
uniform float uMotion, uDir, uBlocks, uDropInterval, uFallTime, uBounce, uHold, uExitTime, uExitMode, uStagger, uMoveFlicker;
uniform float uEmpty, uStripe, uPitch, uBorder, uBorderDark, uTexture, uShade, uLowDim;
uniform float uRate, uLayoutRate, uDesync, uGlitch, uGlitchShift, uPersist, uSmear;
uniform float uPalBias, uBrightVar;
uniform vec3 uC0, uC1, uC2, uC3;
uniform sampler2D uPrev;
uniform sampler2D uImg; uniform vec2 uImgSize; uniform float uHasImg, uImgMix, uRemap, uDetail, uInside, uMask;
${HASH}
float lum(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
float ease(float t, float m){
  t = clamp(t, 0., 1.);
  if(m < .5) return t;
  if(m < 1.5) return .5 - .5*cos(3.14159265*t);
  if(m < 2.5) return t < .5 ? 4.*t*t*t : 1. - pow(-2.*t+2., 3.)/2.;
  if(m < 3.5) return t < .5 ? 16.*pow(t,5.) : 1. - pow(-2.*t+2., 5.)/2.;
  if(m < 4.5) return t <= 0. ? 0. : t >= 1. ? 1. : t < .5 ? pow(2., 20.*t-10.)/2. : (2. - pow(2., -20.*t+10.))/2.;
  if(m < 5.5) return 1. - pow(1.-t, 3.);
  if(m < 6.5) return t >= 1. ? 1. : 1. - pow(2., -10.*t);
  if(m < 7.5){ float c1 = 1.70158, c3 = c1+1., u = t-1.; return 1. + c3*u*u*u + c1*u*u; }
  if(m < 8.5) return t*t*t;
  if(m < 9.5) return t <= 0. ? 0. : pow(2., 10.*t-10.);
  float c1 = 1.70158, c3 = c1+1.; return c3*t*t*t - c1*t*t;
}
float imgVar(vec2 lo, vec2 hi){
  vec2 s = hi-lo; vec2 ps = s*uImgSize*.5;
  float l = log2(max(max(ps.x,ps.y),1.));
  vec3 a = textureLod(uImg, lo+s*vec2(.25,.25), l).rgb, b = textureLod(uImg, lo+s*vec2(.75,.25), l).rgb;
  vec3 c = textureLod(uImg, lo+s*vec2(.25,.75), l).rgb, d = textureLod(uImg, lo+s*vec2(.75,.75), l).rgb;
  vec3 m = (a+b+c+d)*.25;
  return (dot(a-m,a-m)+dot(b-m,b-m)+dot(c-m,c-m)+dot(d-m,d-m))*.25;
}
vec3 pal(float v){
  v = clamp(v,0.,1.)*3.;
  if(v<1.) return mix(uC0,uC1,v);
  if(v<2.) return mix(uC1,uC2,v-1.);
  return mix(uC2,uC3,v-2.);
}
void main(){
  float m = min(uRes.y, uRes.x*9./16.);
  vec2 uv = (gl_FragCoord.xy - .5*uRes)/m;
  float px = 1./m;
  float hh = .5*uRes.y/m;

  // row glitches: fine and coarse bands slide sideways for one tick
  float ge = floor(uTime*uRate*1.7);
  float rf = floor(uv.y*160.), rc = floor(uv.y*22.);
  if(hash(vec3(rf,ge,uSeed+5.)) < uGlitch) uv.x += (hash(vec3(rf,ge,uSeed+6.))-.5)*uGlitchShift;
  if(hash(vec3(rc,ge,uSeed+7.)) < uGlitch*.5) uv.x += (hash(vec3(rc,ge,uSeed+8.))-.5)*uGlitchShift*1.5;

  vec2 bmin = vec2(-uWidth*.5, -hh + uBottomY*2.*hh);
  vec2 bmax = vec2( uWidth*.5, -hh + uTopY*2.*hh);
  vec2 bsz = bmax-bmin;
  vec2 q = (uv-bmin)/bsz;

  vec3 col = vec3(0.);
  bool drop = uMotion > .5 && uMotion < 1.5;
  bool flw = uMotion > 1.5;
  float qTop = (hh - bmin.y)/bsz.y, qBot = (-hh - bmin.y)/bsz.y;   // screen edges in stack space
  bool inside = q.x>=0. && q.x<1. && (drop || flw || (q.y>=0. && q.y<1.));

  if(inside){
    // columns
    float le = (drop || flw) ? 0. : floor(uTime*uLayoutRate);
    int N = int(uCols);
    float ws[8]; float sum = 0.;
    for(int i=0;i<8;i++){
      ws[i] = 0.;
      if(i<N){ ws[i] = max(.15, 1. + (hash(vec3(float(i),le,uSeed))-.5)*2.*uColSpread); sum += ws[i]; }
    }
    float acc = 0., x0 = 0., x1 = 1.; int c = 0;
    for(int i=0;i<8;i++){
      if(i>=N) break;
      float a = acc/sum, b = (acc+ws[i])/sum;
      if(q.x>=a && q.x<b){ c=i; x0=a; x1=b; }
      acc += ws[i];
    }
    float fc = float(c);
    bool hit = false, moving = false;
    vec2 lo = vec2(0.), hi = vec2(1.), qr = q;
    float id = fc*37. + 1.;
    if(flw){
      // flow: block positions come from the JS simulation, one texel per block (y, height, id, moving)
      bool found = false; vec4 A = vec4(0.);
      for(int i=0;i<32;i++){
        vec4 a = texelFetch(uFlow, ivec2(i, c), 0);
        if(a.g <= 0.) continue;
        if(q.y >= a.r && q.y < a.r + a.g){
          if(a.a < .5){ A = a; found = true; break; }   // resting blocks draw in front
          if(!found){ A = a; found = true; }            // moving ones pass behind
        }
      }
      if(found){ hit = true; lo = vec2(x0, A.r); hi = vec2(x1, A.r + A.g); id = A.b*3. + 1.; moving = A.a > .5; }
    } else if(!drop){
      float ce = floor(uTime*uRate*.35 + hash(vec3(fc,3.,uSeed))*uDesync*5.);
      float top = mix(1.-uMinTop, 1., hash(vec3(fc,ce,uSeed+3.)));
      if(q.y < top){ hit = true; lo = vec2(x0,0.); hi = vec2(x1,top); }
    } else {
      // drop-in: each column fills block by block, holds, leaves, then restacks with a new layout
      int S = int(uBlocks);
      float T = float(S)*uDropInterval + uFallTime + uHold + uExitTime;
      float ph = hash(vec3(fc,5.,uSeed))*uStagger*T;
      float cyc = floor((uTime+ph)/T), lt = mod(uTime+ph, T);
      float dir = uDir < .5 ? 1. : uDir < 1.5 ? -1. : uDir < 2.5 ? (mod(fc,2.) < .5 ? 1. : -1.)
                : (hash(vec3(fc,cyc,uSeed+61.)) < .5 ? 1. : -1.);          // 1 = falls down, -1 = rises up
      float top = mix(1.-uMinTop, 1., hash(vec3(fc,cyc,uSeed+3.)));
      float hs[12]; float hsum = 0.;
      for(int i=0;i<12;i++){ hs[i] = 0.; if(i<S){ hs[i] = .35 + hash(vec3(fc, cyc*13.+float(i), uSeed+63.)); hsum += hs[i]; } }
      float exitStart = float(S-1)*uDropInterval + uFallTime + uHold;
      float exP = clamp((lt-exitStart)/uExitTime, 0., 1.);
      float exitOff = (uExitMode < .5 ? -dir : dir) * (qTop-qBot+1.2) * ease(exP, uLeaveEase);
      float acc2 = 0.;
      for(int i=0;i<12;i++){
        if(i>=S) break;
        float h = hs[i]/hsum*top;
        float y0 = dir > 0. ? acc2 : 1.-acc2-h, y1 = y0 + h;
        acc2 += h;
        float st = float(i)*uDropInterval;
        if(lt < st) break;
        float pr = clamp((lt-st)/uFallTime, 0., 1.);
        float D = max(0., dir > 0. ? qTop - y0 + .02 : y1 - qBot + .02);
        float rem = 1. - ease(pr, uArriveEase);
        float tl = lt - st - uFallTime;
        float bnc = tl > 0. ? uBounce*.05*exp(-tl*6.)*abs(sin(tl*14.)) : 0.;
        float off = dir*(D*rem + bnc) + exitOff;
        float yy = q.y - off;
        if(yy >= y0 && yy < y1){
          hit = true; lo = vec2(x0,y0); hi = vec2(x1,y1); qr = vec2(q.x, yy);
          id = (fc*16. + float(i))*7. + 3. + mod(cyc,13.)*1000.;
          moving = pr < 1. || exP > 0.;
          break;
        }
      }
    }
    float tt = moving ? uTime*uMoveFlicker : uTime;

    if(hit){
      for(int d=0; d<9; d++){
        if(float(d) >= uDepth) break;
        vec2 sz = (hi-lo)*bsz;
        float e = floor(tt*uRate + hash(vec3(id,1.,uSeed))*uDesync*8.);
        float r1 = hash(vec3(id,e,uSeed+11.)), r2 = hash(vec3(id,e,uSeed+13.)), r3 = hash(vec3(id,e,uSeed+17.));
        if(uHasImg>.5 && uDetail>0.){
          float vr = imgVar(lo,hi), thr = uDetail*uDetail*.004;
          if(d>2 && (vr < thr || (r3 < uStop && vr < thr*4.))) break;
        } else if(d>0 && r3 < uStop) break;
        float ph = clamp(uHBias + (sz.y/max(sz.x,1e-4) - 1.)*.2, .05, .95);
        float s = clamp(.5 + (r2-.5)*uJitter, .08, .92);
        if(r1 < ph){
          if(sz.y*s < uMinCell*px || sz.y*(1.-s) < uMinCell*px) break;
          float mid = mix(lo.y,hi.y,s);
          if(qr.y<mid){ hi.y=mid; id=id*2.+1.; } else { lo.y=mid; id=id*2.+2.; }
        } else {
          if(sz.x*s < uMinCell*px || sz.x*(1.-s) < uMinCell*px) break;
          float mid = mix(lo.x,hi.x,s);
          if(qr.x<mid){ hi.x=mid; id=id*2.+1.; } else { lo.x=mid; id=id*2.+2.; }
        }
      }
      // leaf
      float ee = floor(tt*uRate*1.3 + hash(vec3(id,2.,uSeed))*uDesync*8.);
      float k1 = hash(vec3(id,ee,uSeed+21.)), k2 = hash(vec3(id,ee,uSeed+23.));
      float k3 = hash(vec3(id,ee,uSeed+29.)), k4 = hash(vec3(id,ee,uSeed+31.));
      vec2 cl = (qr-lo)/(hi-lo);
      vec2 csz = (hi-lo)*bsz;
      float v = mix(.36, 1., pow(k2, uPalBias));
      vec3 base = pal(v) * mix(1., .55 + .45*k4, uBrightVar);
      bool masked = false;
      if(uHasImg>.5){
        vec2 sp = mix((lo+hi)*.5, qr, uInside);
        vec2 isz = (hi-lo)*uImgSize;
        float l = mix(log2(max(max(isz.x,isz.y),1.)), 0., uInside);
        vec3 ic = textureLod(uImg, sp, l).rgb;
        float L = lum(ic);
        vec3 icm = mix(ic, pal(mix(.15,1.,L)), uRemap) * mix(1., .8 + .4*k4, uBrightVar);
        base = mix(base, icm, uImgMix);
        masked = L < uMask;
      }
      if(k1 < uEmpty) base = mix(uC0 * (.35 + .65*k4), base*.3, uHasImg*uImgMix);
      col = base;
      float narrow = smoothstep(.1, .025, min(csz.x, csz.y*2.));
      float sp = uStripe*mix(1., mix(.25, 2., narrow), uStripeNarrow);
      if(k3 < sp){
        float row = floor(qr.y*bsz.y/(px*uPitch));
        float sh = hash(vec3(id,row,ee+uSeed));
        vec3 sc = sh < .45 ? uC0*.5 : (sh < .88 ? base*.85 : base*1.12);
        float gap = step(.72, fract(qr.y*bsz.y/(px*uPitch)));
        col = mix(sc, uC0*.3, gap*.6);
      }
      // texture + gradient
      col *= 1. + (hash(vec3(floor(qr.y*bsz.y/px), id, 0.))-.5)*uTexture;
      col *= 1. - uShade*(.5 - cl.y) - uShade*.4*abs(cl.x-.5);
      // outlines
      float dpx = min(min(cl.x,1.-cl.x)*csz.x, min(cl.y,1.-cl.y)*csz.y)/px;
      float edge = 1. - smoothstep(uBorder-.5, uBorder+.5, dpx);
      col *= 1. - edge*uBorderDark;
      if(masked) col = vec3(0.);
      // dim lower part of stack
      col *= mix(1.-uLowDim, 1., smoothstep(0., .6, qr.y));
    }
  }
  vec2 tuv = (gl_FragCoord.xy + vec2(0., uSmear))/uRes;
  vec3 prev = texture(uPrev, tuv).rgb;
  // never let an invalid value live on in the trail buffer
  if(any(isnan(prev)) || any(isinf(prev))) prev = vec3(0.);
  if(any(isnan(col)) || any(isinf(col))) col = vec3(0.);
  prev = clamp(prev, 0., 4.);
  float trail = smoothstep(.03, .3, length(prev-col)) * step(.001, uPersist);
  o = vec4(mix(col, prev, uPersist), trail);
}`;

// Stretch rows sideways, smear along the line, then rainbow where colors stretch and smear.
const FX = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uTex; uniform vec2 uSize; uniform float uTime, uSeed;
uniform float uStretchFade, uStretchDir;
uniform float uSlide, uSlideMode, uSlideSpeed, uGrow, uGrowSpeed;
uniform float uStretch, uStretchLen, uStretchBand, uStretchRate, uHSmear;
uniform float uRb, uRbTrail, uRbFreq, uRbDither, uRbSpeed, uRbWhere;
${HASH}
vec3 hsv(float h){ return clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.); }
float lum(vec3 c){ return dot(c, vec3(.299,.587,.114)); }
void main(){
  vec2 px = vUv*uSize;
  vec2 uv = vUv;
  // row stretch: in chosen rows, each line is magnified sideways from a random seam, so colors pull into long bars
  bool vert = uStretchDir > .5;
  float band = floor((vert ? px.x : px.y)/uStretchBand);
  float bph = hash(vec3(band, 1., uSeed+40.));
  float et = uTime*uStretchRate + bph;       // each band keeps its own clock
  float e = floor(et), life = fract(et);
  float sm = 0., fade = 1.;
  if(hash(vec3(band, e, uSeed+41.)) < uStretch){
    float seam = .3 + .4*hash(vec3(band, e, uSeed+43.));
    // slide: the bar's centre travels along its band
    float sdir = hash(vec3(band, e, uSeed+49.)) < .5 ? -1. : 1.;
    float sl = uSlideMode < .5 ? (life-.5)*2. : sin(uTime*uSlideSpeed*6.2832 + bph*6.2832);
    float seamVis = seam + sdir*uSlide*.5*sl;
    // grow and shrink: once over the bar's life, or pulsing at a set rate
    float g = uGrowSpeed > 0. ? .5 - .5*cos(uTime*uGrowSpeed*6.2832 + bph*6.2832) : sin(3.14159*life);
    float lenF = mix(1., g, uGrow);
    float L = uStretchLen*lenF;
    float k = 1./(1. + L*L*40.*(.4 + .6*hash(vec3(band, e, uSeed+47.))));
    if(vert){ uv.y = seam + (vUv.y-seamVis)*k; fade = exp(-abs(vUv.y-seamVis)*uStretchFade*uStretchFade*14.); }
    else    { uv.x = seam + (vUv.x-seamVis)*k; fade = exp(-abs(vUv.x-seamVis)*uStretchFade*uStretchFade*14.); }
    fade = mix(1., fade, lenF);
    sm = lenF;
  }
  vec4 base = texture(uTex, uv);
  vec3 c = base.rgb*fade;
  // sideways smear: one-sided trail to the right, brightest colors win
  float smearMask = 0.;
  if(uHSmear > 0.){
    vec3 acc = c; float ws = 1.;
    for(int i=1;i<=10;i++){
      float f = float(i)/10.;
      vec3 sc = texture(uTex, uv - vec2(f*uHSmear/uSize.x, 0.)).rgb;
      float w = (1.-f)*(1.-f);
      acc += max(sc, c*.9)*w; ws += w;
    }
    vec3 smeared = acc/ws;
    smearMask = smoothstep(.02, .2, length(smeared-c));
    c = smeared;
  }
  // rainbow: brightness turned into spectrum bands, broken up by a fine jittery dither
  float mask = clamp(max(max(sm, smearMask), base.a*uRbTrail), 0., 1.);
  float rw = uRb*(uRbWhere > .5 ? mask : 1.);
  if(rw > 0.){
    float l = lum(c);
    float dth = (sin(px.x*1.7+px.y*.9)*.5 + hash(vec3(floor(px/vec2(3.,1.)), floor(uTime*20.))) - .5)*uRbDither;
    vec3 rb = hsv(l*uRbFreq + dth*.35 + uTime*uRbSpeed*.1)*(.3+.95*l);
    rb = mix(rb, vec3(1.), smoothstep(.82, 1., l));
    c = mix(c, rb, rw*smoothstep(.08, .35, l));
  }
  if(any(isnan(c)) || any(isinf(c))) c = vec3(0.);
  o = vec4(c, 1.);
}`;

const BLUR = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uTex; uniform vec2 uDir;
void main(){
  float w[7] = float[7](.1964,.1747,.1209,.0651,.0272,.0088,.0022);
  vec3 c = texture(uTex,vUv).rgb*w[0];
  for(int i=1;i<7;i++){
    vec2 off = uDir*float(i);
    c += (texture(uTex,vUv+off).rgb + texture(uTex,vUv-off).rgb)*w[i];
  }
  o = vec4(c,1.);
}`;

const COMP = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uScene, uBloom;
uniform vec3 uBg; uniform float uBloomAmt, uVig, uExposure, uSee;
void main(){
  vec3 s = texture(uScene,vUv).rgb;
  vec3 b = texture(uBloom,vUv).rgb;
  vec3 c = (1. - (1.-s)*(1.-clamp(b*uBloomAmt,0.,1.)))*uExposure;
  c = c/(1.+max(vec3(0.), c-.85)*.6);
  vec2 d = vUv-.5;
  if(uSee < .5) c = uBg + c;
  c *= 1. - uVig*dot(d,d)*1.6;
  o = vec4(c, uSee < .5 ? 1. : clamp(max(c.r,max(c.g,c.b)),0.,1.));
}`;


/* the picture the blocks can take their colours from */
function sunset(){
  const w = 800, h = 1000, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  const sky = c.createLinearGradient(0,0,0,h*.62);
  sky.addColorStop(0,'#140c26'); sky.addColorStop(.45,'#4a1330'); sky.addColorStop(.8,'#c2361c'); sky.addColorStop(1,'#f6a12a');
  c.fillStyle = sky; c.fillRect(0,0,w,h*.62);
  const glow = c.createRadialGradient(w*.56,h*.5,0,w*.56,h*.5,w*.45);
  glow.addColorStop(0,'rgba(255,214,90,.9)'); glow.addColorStop(.25,'rgba(255,140,40,.45)'); glow.addColorStop(1,'rgba(255,80,20,0)');
  c.fillStyle = glow; c.fillRect(0,0,w,h);
  c.fillStyle = '#ffe07a'; c.beginPath(); c.arc(w*.56,h*.5,w*.11,0,Math.PI*2); c.fill();
  const ridge = (base, amp, col, seed) => { c.fillStyle = col; c.beginPath(); c.moveTo(0,h);
    for (let x=0;x<=w;x+=8){ const y = base - amp*(Math.sin(x*.011+seed)*.5 + Math.sin(x*.027+seed*2)*.3 + Math.sin(x*.063+seed)*.2); c.lineTo(x,y); }
    c.lineTo(w,h); c.fill(); };
  ridge(h*.6, h*.09, '#5a1422', 1.3);
  ridge(h*.64, h*.07, '#2a0a16', 4.1);
  const sea = c.createLinearGradient(0,h*.66,0,h);
  sea.addColorStop(0,'#3a0e18'); sea.addColorStop(1,'#0e0814');
  c.fillStyle = sea; c.fillRect(0,h*.66,w,h*.34);
  for (let y=h*.67;y<h;y+=6){ const t = (y-h*.67)/(h*.33), half = w*(.05+.12*t)*(.6+.4*Math.sin(y*.3));
    c.fillStyle = `rgba(255,${150-80*t|0},40,${.75*(1-t)})`; c.fillRect(w*.56-half, y, half*2, 3); }
  return cv;
}

const mulberry = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rgb = (h) => { const n = parseInt(String(h).slice(1), 16) || 0; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

export default {
  kind: 'ember', name: 'Ember Blocks',
  create(host) {
    const gl = host.gl, P = host.values;
    const pScene = program(gl, SCENE, 'ember blocks'), pFx = program(gl, FX, 'ember stretch'), pBlur = program(gl, BLUR, 'ember blur'), pComp = program(gl, COMP, 'ember finish');
    const hf = { float: true }, RT = [target(gl, 4, 4, hf), target(gl, 4, 4, hf)], FT = target(gl, 4, 4, hf), BL = [target(gl, 4, 4, hf), target(gl, 4, 4, hf)];
    const time = phase(), edited = watch();
    let rng = mulberry(1); const rnd = () => rng();

    // ---- Flow: single blocks that come and go
    const MAXB = 32, MAXC = 8, MINH = .045;
    const flowData = new Float32Array(MAXB*MAXC*4);
    let flow = null, blockCounter = 0;

    const needDraw = () => -Math.log(1-rnd()*.999);
    const newH = () => Math.min(.5, Math.max(MINH, P.blockSize*(.4 + 1.2*rnd())));
    const colTarget = () => Math.max(.3, 1 - P.minTop*.8*rnd());
    const mkBlock = h => { blockCounter = (blockCounter+1) % 1900; return {id:blockCounter+1, h, y:0, state:'rest', t0:0, from:0, landT:-1, edge:0, bo:0, goal:null, tFrom:0, tt0:-1e9}; };
    const slotH = sl => sl.kind === 'gap' ? sl.h : sl.b.h;

    function flowInit(now){
      rng = mulberry(P.seed*7919 + 17); blockCounter = 0; flow = [];
      for (let c=0;c<MAXC;c++){
        const col = {stack:[], flying:[], pending:[], acc: 0, need: needDraw()*rnd()*2, target: colTarget()};
        let y = 0;
        while (y < col.target - .02 && col.stack.length < MAXB-10){
          let h = newH(); if (y + h > col.target) h = Math.max(MINH, col.target - y);
          const b = mkBlock(h); b.y = y; col.stack.push({kind:'block', b, target:y}); y += h;
        }
        flow.push(col);
      }
    }
    function flowDepart(col, now, qTop, qBot){
      const n = col.stack.length;
      if (col.stack.length + col.flying.length >= MAXB-2) return false;
      const isRest = i => col.stack[i] && col.stack[i].kind === 'block' && col.stack[i].b.state === 'rest';
      const edges = [...new Set([0, n-1])].filter(isRest);
      const inner = []; for (let i=1;i<n-1;i++) if (isRest(i)) inner.push(i);
      if (edges.length + inner.length < 2) return false;
      let idx, dir;
      if (inner.length && rnd() < P.innerChance){ idx = inner[Math.floor(rnd()*inner.length)]; dir = rnd() < .5 ? 1 : -1; }
      else if (edges.length){ idx = edges[Math.floor(rnd()*edges.length)]; dir = idx === n-1 ? 1 : -1; }
      else return false;
      const b = col.stack[idx].b;
      const y = b.y + b.bo;
      const dist = dir > 0 ? Math.max(.05, qTop - y + .05) : Math.max(.05, y + b.h - qBot + .05);
      b.state = 'out';
      col.flying.push({b, from:y, dir, dist, t0:now});
      if (rnd() < P.closeGap){
        col.stack.splice(idx,1);
        col.pending.push({at: now + P.refillDelay, mode:'close'});
      } else {
        const gap = {kind:'gap', h:b.h, target: col.stack[idx].target};
        col.stack[idx] = gap;
        col.pending.push({at: now + P.refillDelay, mode:'gap', slot:gap});
      }
      return true;
    }
    function flowArrive(col, pd, now, qTop, qBot){
      const fromTop = rnd() < .5;
      if (pd.mode === 'gap'){
        const i = col.stack.indexOf(pd.slot); if (i < 0) return;
        const b = mkBlock(pd.slot.h);
        b.state = 'in'; b.t0 = now; b.edge = fromTop ? 1 : -1;
        b.from = b.y = fromTop ? qTop + .02 : qBot - b.h - .02;
        col.stack[i] = {kind:'block', b, target: pd.slot.target};
        return;
      }
      if (rnd() < .15) col.target = colTarget();          // let the skyline wander
      const total = col.stack.reduce((a,sl) => a + slotH(sl), 0);
      const room = col.target - total;
      if (room <= .03) return;
      if (col.stack.length + col.flying.length >= MAXB-1){ pd.at = now + .25; col.pending.push(pd); return; }
      const h = Math.max(MINH, Math.min(room, newH()*1.3));
      if (room - h > .05) col.pending.push({at: now + P.refillDelay*.5 + .05, mode:'close'});
      const b = mkBlock(h);
      b.state = 'in'; b.t0 = now; b.edge = fromTop ? 1 : -1;
      b.from = b.y = fromTop ? qTop + .02 : qBot - h - .02;
      const sl = {kind:'block', b, target:0};
      if (fromTop) col.stack.push(sl); else col.stack.unshift(sl);
    }
    function flowStep(now, dt){
      const span = Math.max(.01, P.topY - P.bottomY);
      const qTop = (1 - P.bottomY)/span, qBot = -P.bottomY/span;
      for (const col of flow){
        let y = 0; for (const sl of col.stack){ sl.target = y; y += slotH(sl); }
        // departures: a random clock that follows the rate slider immediately and retries until a block can leave
        col.acc += dt*P.flowRate;
        if (col.acc >= col.need && flowDepart(col, now, qTop, qBot)){ col.acc = 0; col.need = needDraw(); }
        // watchdog: if the column is short and nothing is on its way, send a block
        const committed = col.stack.reduce((a,sl) => a + slotH(sl), 0);
        if (committed < col.target - .05 && !col.pending.some(pd => pd.mode === 'close'))
          col.pending.push({at: now + P.refillDelay, mode:'close'});
        for (let i = col.pending.length-1; i >= 0; i--){
          if (now >= col.pending[i].at){ const pd = col.pending.splice(i,1)[0]; flowArrive(col, pd, now, qTop, qBot); }
        }
        for (const sl of col.stack){
          if (sl.kind !== 'block') continue;
          const b = sl.b;
          if (b.state === 'in'){
            const pr = (now - b.t0)/Math.max(P.arriveTime,.01);
            if (pr >= 1){ b.state = 'rest'; b.landT = now; b.y = sl.target; b.goal = sl.target; b.tt0 = -1e9; }
            else b.y = b.from + (sl.target - b.from)*easeFn(pr, P.arriveEase);
          } else {
            // closing gaps and conveyor pushes: tween to the new slot with the chosen easing
            if (b.goal === null){ b.goal = sl.target; b.y = sl.target; }
            if (Math.abs(sl.target - b.goal) > 1e-6){ b.tFrom = b.y; b.goal = sl.target; b.tt0 = now; }
            const pr = (now - b.tt0)/Math.max(P.closeTime,.01);
            b.y = pr >= 1 ? b.goal : b.tFrom + (b.goal - b.tFrom)*easeFn(pr, P.closeEase);
          }
          if (b.landT >= 0){
            const tl = now - b.landT;
            if (tl < 1.5) b.bo = P.bounce*.04*Math.exp(-tl*6)*Math.abs(Math.sin(tl*14))*b.edge;
            else { b.bo = 0; b.landT = -1; }
          }
        }
        col.flying = col.flying.filter(f => {
          const pr = (now - f.t0)/Math.max(P.leaveTime,.01);
          f.b.y = f.from + f.dir*f.dist*easeFn(pr, P.leaveEase);
          return pr < 1;
        });
      }
    }
    function flowPack(){
      flowData.fill(0);
      flow.forEach((col,c) => {
        let i = 0;
        const put = (b, mv) => { if (i >= MAXB) return; const o = (c*MAXB + i)*4;
          flowData[o] = b.y + b.bo; flowData[o+1] = b.h; flowData[o+2] = b.id; flowData[o+3] = mv ? 1 : 0; i++; };
        for (const sl of col.stack) if (sl.kind === 'block') put(sl.b, sl.b.state !== 'rest');
        for (const f of col.flying) put(f.b, true);
      });
    }
    const plain = () => { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); };
    const flowTex = gl.createTexture(); plain();
    gl.bindTexture(gl.TEXTURE_2D, flowTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, MAXB, MAXC, 0, gl.RGBA, gl.FLOAT, flowData);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const STEP = 1 / 120; let tick = 0, flowKey = '';
    /* the blocks at a moment of the layer's own time, in steps of 1/120 s counted from its start */
    function flowTo(t, again) {
      const at = Math.floor(t / STEP + 1e-4), key = P.seed + '';
      if (!flow || again || key !== flowKey || at < tick) { flowKey = key; tick = Math.max(0, at - 14400); flowInit(tick * STEP); flowStep(tick * STEP, 0); }
      while (tick < at) { tick++; flowStep(tick * STEP, STEP); }
      flowPack(); plain();
      gl.bindTexture(gl.TEXTURE_2D, flowTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAXB, MAXC, gl.RGBA, gl.FLOAT, flowData);
    }

    let img = null;
    function picture() {
      if (img) return img;
      const cv = sunset(); img = { tex: gl.createTexture(), w: cv.width, h: cv.height };
      plain(); gl.bindTexture(gl.TEXTURE_2D, img.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return img;
    }
    const keepOf = (dt) => (dt > 0 ? Math.pow(P.persist, dt * 60) : 0);
    return {
      tabs: TABS, keep: ['scale', 'ground'], heavyKeys: ['seed'], heavy: (k) => k === 'seed',
      presets: PRESETS.map((p) => ({ name: p.name, values: p.values })),
      actions: [],
      render(out, f) {
        const k = 1080 * P.scale / Math.min(f.W, f.H), SW = Math.max(16, Math.round(f.W * k)), SH = Math.max(16, Math.round(f.H * k));
        const touched = edited(P), fresh = f.jumped || (touched && !(f.dt > 0)) || RT[0].w !== SW || RT[0].h !== SH;
        RT[0].resize(SW, SH); RT[1].resize(SW, SH); FT.resize(SW, SH); BL.forEach((b) => b.resize(Math.max(8, SW >> 2), Math.max(8, SH >> 2)));
        const now = time.step(f, P.speed), im = P.source === 'sample' ? picture() : null;
        const blocks = (t, dt, again) => {
          if (P.motion === 2) flowTo(t, again); else flow = null;
          draw(gl, pScene, RT[1], { uPrev: { tex: RT[0].tex }, uRes: [SW, SH], uTime: t, uSeed: P.seed, uC0: rgb(P.c0), uC1: rgb(P.c1), uC2: rgb(P.c2), uC3: rgb(P.c3),
            uImg: { tex: im ? im.tex : flowTex }, uFlow: { tex: flowTex }, uImgSize: im ? [im.w, im.h] : [1, 1], uHasImg: im ? 1 : 0, uImgMix: P.imgMix, uRemap: P.remap, uDetail: P.detail, uInside: P.inside, uMask: P.mask,
            uCols: P.cols, uWidth: P.width, uColSpread: P.colSpread, uTopY: P.topY, uBottomY: P.bottomY, uMinTop: P.minTop, uDepth: P.depth, uHBias: P.hBias, uJitter: P.jitter, uStop: P.stop, uMinCell: P.minCell*P.scale, uMotion: P.motion, uDir: P.dir, uBlocks: P.blocks, uDropInterval: P.dropInterval, uFallTime: P.fallTime, uArriveEase: P.arriveEase, uLeaveEase: P.leaveEase, uBounce: P.bounce, uHold: P.hold, uExitTime: P.exitTime, uExitMode: P.exitMode, uStagger: P.stagger, uMoveFlicker: P.moveFlicker, uEmpty: P.empty, uStripeNarrow: P.stripeNarrow, uStripe: P.stripe, uPitch: Math.max(1,P.pitch*P.scale), uBorder: P.border*P.scale, uBorderDark: P.borderDark, uTexture: P.texture, uShade: P.shade, uLowDim: P.lowDim, uRate: P.rate, uLayoutRate: P.layoutRate, uDesync: P.desync, uGlitch: P.glitch, uGlitchShift: P.glitchShift, uPersist: keepOf(dt), uSmear: P.smear * P.scale * dt * 60, uPalBias: P.palBias, uBrightVar: P.brightVar });
          RT.reverse();
        };
        if (fresh) { const run = P.persist > 0.9 ? 40 : P.persist > 0.01 ? 14 : 0; for (let i = run; i >= 0; i--) blocks(Math.max(0, now - i / 30 * P.speed), i === run ? 0 : 1 / 30, i === run); }
        else if (f.dt > 0) blocks(now, f.dt, false);          // (paused, it stands still)
        else if (P.persist < 0.01) blocks(now, 0, false);
        draw(gl, pFx, FT, { uTex: { tex: RT[0].tex }, uSize: [SW, SH], uTime: now, uSeed: P.seed,
          uStretch: P.stretch, uSlide: P.slide, uSlideMode: P.slideMode, uSlideSpeed: P.slideSpeed, uGrow: P.grow, uGrowSpeed: P.growSpeed, uStretchFade: P.stretchFade, uStretchLen: P.stretchLen, uStretchBand: Math.max(1,P.stretchBand*P.scale), uStretchRate: P.barRate, uHSmear: P.hSmear*P.scale, uRb: P.rb, uRbTrail: P.rbTrail, uRbFreq: P.rbFreq, uRbDither: P.rbDither, uRbSpeed: P.rbSpeed, uRbWhere: P.rbWhere, uStretchDir: P.stretchDir });
        draw(gl, pBlur, BL[0], { uTex: { tex: FT.tex }, uDir: [P.bloomRadius / BL[0].w, 0] });
        draw(gl, pBlur, BL[1], { uTex: { tex: BL[0].tex }, uDir: [0, P.bloomRadius / BL[0].h] });
        draw(gl, pComp, out, { uScene: { tex: FT.tex }, uBloom: { tex: BL[1].tex }, uBg: rgb(P.bg), uBloomAmt: P.bloom, uVig: P.vignette, uExposure: P.exposure, uSee: P.ground === 'clear' ? 1 : 0 });
      },
      dispose() { gl.deleteTexture(flowTex); if (img) gl.deleteTexture(img.tex); RT.concat(BL, FT).forEach((t) => t.dispose()); },
    };
  },
};
