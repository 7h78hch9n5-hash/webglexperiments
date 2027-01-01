/* Corridor: the gallery's Corridor as a layer (from experiments/corridor): an endless hallway of blocks drawn as lines of light, flown through.
   [studio]: three.js shares the studio's WebGL2 context. The hallway is built in stretches, each from numbers of its own (its place, the
   wall and the Variation), so any place in it always looks the same, however it was reached. Without sound everything set to audio follows
   the tempo; trails and feedback keep their length at any frame rate, and after a jump their last moments are drawn first. Ground can be
   see-through. Left out: its own track, the microphone, Randomise and the tempo (the studio's Signals do that).
   Level with the gallery's working copy of 2026-12-30 (light streaks and end wall too: experiments/corridor/src/streaks.js is shared by both). */
import { hash1, watch, lens } from './util.js';
import threshold from './threshold.js';

const clamp = (v,a,b)=> v<a?a:(v>b?b:v);
const lerp  = (a,b,t)=> a+(b-a)*t;

const DEFAULTS = {
  // motion
  speed:12, audioSpeed:0, beatSurge:0, sway:0, roll:0, rollSpeed:0, dir:0, eye:0, aside:0,
  // hallway
  width:15, height:11, blockLen:16, lenVar:0.45, bands:3,
  step:2.1, thickness:9, splitChance:0.4, gap:0,
  stepChance:0.55, openings:0, balance:0, organic:1, merge:0.45,
  bandsVar:1, heightVar:0.45, minH:1.4, seamDrift:3, recut:0.15, scatter:0.45,
  links:1, linkDensity:0.6, linkRate:2.2, linkAmt:0.25, linkHold:0.35,
  linkBase:0.1, linkPair:3, lkBeat:0,
  netK:2, netReach:26, netLoose:0.15, netStyle:0, netSag:0.5, netWay:1, netNodes:1.2, netCol:'#ffffff',
  bend:0, rise:0, bendPeriod:140, twist:0, flare:0, flarePeriod:90, follow:1,
  wallL:1, wallR:1, wallF:1, wallC:1,
  // block movement
  moveMode:1, moveAmp:0.8, moveSpeed:0.5, moveSet:0.3,
  moveAtk:0.25, moveDec:0.35, moveStag:0.55, moveBias:0,
  // edges
  edge:0.34, edgeAudio:0.36, shimmer:0.15, flash:0.16,
  edgeHue:0.58, edgeSat:0, edgeFall:1,
  pulse:0.5, pulseW:26,
  eFrame:1, eDepth:1, eBack:1,
  // face flashes
  flRate:1.6, flAmt:0.1, flHold:0.16, flBright:0.9, flBeat:0,
  flMode:0, flWhere:0, flWidth:16,
  flCol1:'#ffffff', flCol2:'#ffb066', flMix:0.25, flCells:0,
  colL:'#ffffff', colR:'#ffffff', colF:'#ffffff', colC:'#ffffff', wallMix:0,
  sheen:0, gloss:0, sheenTint:1, corner:0.35,
  flEdges:0, flColE:'#4de1ff', flEdgeBright:1,
  dotMode:3, dotSpeedVar:0.5, dotCol:'#ffffff',
  dots:1, dotDensity:0.25, dotSpeed:0.35, dotSize:2.2, dotBright:0.9, dotBounce:1,
  eStyle:0, eDash:1.6, verts:0, vxSize:2.4, vxBright:0.9, glowDepth:0, dotFade:0.35,
  // subdivision grid
  wire:1, wireCell:3, wireAmt:0.28,
  // feedback
  feedback:0, fbZoom:1.02, fbRot:0,
  // lens
  fov:72, fovPulse:0, fog:0.0115, trailLen:0.5, trails:1, invert:0,
  glow:0.75, glowThresh:0.28, glowRadius:2.2,
  halation:0.5, halHue:0.03, chroma:0.5, chromaMotion:1,
  streak:0, streakLen:2.5, streakAngle:0, streakCol:'#6ba8ff',
  star:0, starLen:2.5, starArms:1, starAngle:0,
  ghosts:0, ghostCount:3, ghostSpread:0.5, veil:0,
  distort:0.12, vignette:0.35,
  dof:0, dofFocus:40, dofBokeh:1,
  haze:0, hazeLit:1, hazeAmb:0.15, hazeDepth:120, hazePatch:0.3, hazeCol:'#8fa6c8',
  wet:0, wetRough:0.4, wetRipple:0.3, wetPuddle:0,
  // light streaks and the end wall
  stWhere:0, stAmt:1, stFine:1, stWidth:1, stRun:0.55, stFlow:1, stSound:0.6, stLag:0.6, stBeat:0.25,
  stRise:0, stUneven:0.8, stSwell:0, stGrow:0, stGrowSp:1, stGrowTall:0.6, stPush:0,
  stDeep:'#0626c8', stMain:'#1e8cff', stHot:'#d2f6ff', stAlt:'#7dffd2', stAltS:0.12,
  endOn:0, endDist:70, endSplit:0.45, endSecs:4, endGrain:0.7, endBright:1, endText:1,
  // sound and beat
  sens:1, beatFrom:0, seed:1, clear:0
};

/* the bare room the light streaks are shown in: flat walls, no edges, dots, network or flashes, a floor like a dark mirror */
const STREAK_ROOM = {width:26, height:12, step:0, stepChance:0, moveAmp:0, corner:0, aside:-0.62, eye:-0.12, speed:7, fov:76, fog:0.004,
  edge:0, edgeAudio:0, flash:0, shimmer:0, pulse:0, eFrame:0, eDepth:0, eBack:0, wire:0, dots:0, links:0, flAmt:0,
  wet:1.1, wetRough:0.12, wetRipple:0.05, wetPuddle:0, trails:0, chroma:0.12, distort:0, vignette:0.2, flBright:0,
  glow:0.55, glowThresh:0.4, glowRadius:1.8, halation:0.25, halHue:0.58};
const PRESETS = {
  'Cathedral':{width:34,height:26,blockLen:24,bands:2,step:3.4,thickness:16,fog:0.008,
               speed:14,fov:80,trailLen:0.6,eye:-0.4,glow:0.9,halation:0.7,moveAmp:0},
  'Duct':     {width:8,height:7,blockLen:9,bands:4,step:1.1,thickness:5,fog:0.022,
               speed:28,fov:92,lenVar:0.6,splitChance:0.6,distort:0.22,moveAmp:0.6,moveMode:3},
  'Rush':     {speed:46,audioSpeed:74,beatSurge:34,trailLen:0.18,fov:94,fovPulse:26,
               blockLen:11,sway:2.6,roll:0.3,edge:0.22,edgeAudio:0.6,chroma:1.1,
               chromaMotion:1.6,glow:1.1,flRate:5,flAmt:0.2},
  'Organ':    {moveMode:2,moveAmp:2.6,moveSpeed:1.1,width:18,height:13,bands:5,
               blockLen:9,step:1.4,thickness:11,speed:16,glow:0.9,flAmt:0.16,flBeat:1},
  'Ledge':    {wallC:0,height:16,width:22,eye:-0.55,step:4,blockLen:20,fog:0.01,speed:24},
  'Serpent':  {bend:9,rise:3,bendPeriod:150,width:17,height:12,blockLen:12,
               speed:26,fog:0.013,step:1.6,glow:0.9},
  'Helix':    {twist:52,width:16,height:16,bands:4,blockLen:9,step:1.2,thickness:8,
               speed:22,follow:0.35,glow:0.9,wireAmt:0.35},
  'Lungs':    {flare:0.32,flarePeriod:70,width:18,height:13,blockLen:8,bands:3,
               openings:0.15,speed:24,halation:0.8},
  'After rain':{wet:1, wetRough:0.5, wetRipple:0.35, wetPuddle:0.45, haze:0.6, hazeLit:1.4, hazeAmb:0.1,
               flAmt:0.18, flRate:1.2, flHold:0.35, flBright:1.1, flCol2:'#5aa8ff', flMix:0.4, edge:0.22, speed:9},
  'Blue room':Object.assign({}, STREAK_ROOM, {stWhere:1, endOn:1, endDist:27, endSplit:0.4, endSecs:3.5, stRise:0.5, stGrow:0.7, stSwell:0.3}),
  'Light tunnel':Object.assign({}, STREAK_ROOM, {width:16, height:11, aside:0, eye:-0.15, speed:16, fov:84, stWhere:6, stRun:0.8, stFlow:2, stFine:0.8,
               stLag:1.2, stSound:0.7, endDist:110, endOn:1, endSplit:0, wet:0, veil:0.3, stAmt:0.75, stRise:1.1, stSwell:0.5}),
  'Red shift':Object.assign({}, STREAK_ROOM, {width:20, height:12, aside:0, speed:9, stWhere:3, endOn:1, endDist:60, endSplit:0.3, stLag:1,
               stDeep:'#a3060a', stMain:'#ff4a1c', stHot:'#ffe6c4', stAlt:'#ff5fa8', stAltS:0.1,
               stRise:0.15, stGrow:1.1, stGrowSp:1.4, stGrowTall:0.9, stPush:0.5}),
  'Vortex':   {feedback:0.62,fbZoom:1.035,fbRot:0.004,trailLen:0.15,glow:1.1,halation:0.9,
               chroma:1.2,distort:0.28,speed:30,flAmt:0.18,flMode:2,wireAmt:0.4}
};

/* ready-made wall palettes: left, right, floor, ceiling */
const PALETTES = {
  Vapour: {colL:'#ff71ce', colR:'#01cdfe', colF:'#b967ff', colC:'#05ffa1'},
  Miami: {colL:'#ff4d9d', colR:'#21e6ff', colF:'#7a3cff', colC:'#ffb03a'},
  Arcade: {colL:'#ff2d2d', colR:'#39ff5b', colF:'#2f6bff', colC:'#ffe23a'},
  Phosphor: {colL:'#33ff66', colR:'#1f8f4a', colF:'#0d3b1e', colC:'#9dffb8'},
  Sunset: {colL:'#ff6b35', colR:'#ffd166', colF:'#7a2e5e', colC:'#ef476f'},
};

const GROUPS = [
  {name:'Motion', choices:[
    {k:'dir', l:'Travel', opts:['Forward','Reverse'], rebuild:true}
  ], items:[
    {k:'speed',      l:'Base speed',  min:0, max:90, s:1},
    {k:'audioSpeed', l:'Audio speed', min:0, max:90, s:1},
    {k:'beatSurge',  l:'Beat surge',  min:0, max:60, s:1},
    {k:'sway',       l:'Sway',        min:0, max:5,  s:0.1},
    {k:'roll',       l:'Roll sway',   min:0, max:0.6,s:0.01},
    {k:'rollSpeed',  l:'Constant roll', min:-90, max:90, s:1},
    {k:'eye',        l:'Eye level',   min:-0.8, max:0.8, s:0.05},
    {k:'aside',      l:'Stand aside', min:-0.9, max:0.9, s:0.02}
  ]},
  {name:'Hallway', rebuild:true, items:[
    {k:'seed',       l:'Variation',    min:1, max:999, s:1},
    {k:'width',      l:'Width',        min:6, max:140, s:0.5, rebuild:true},
    {k:'height',     l:'Height',       min:5, max:34, s:0.5, rebuild:true},
    {k:'blockLen',   l:'Block length', min:4, max:40, s:0.5},
    {k:'lenVar',     l:'Length varies',min:0, max:0.9,s:0.05},
    {k:'bands',      l:'Blocks across',min:1, max:16, s:1},
    {k:'bandsVar',   l:'Count varies', min:0, max:3,  s:1},
    {k:'heightVar',  l:'Height spread',min:0, max:1,  s:0.05},
    {k:'minH',       l:'Min height',   min:0.3, max:8, s:0.1},
    {k:'seamDrift',  l:'Seam drift',   min:0, max:8,  s:0.25},
    {k:'recut',      l:'Re-cut',       min:0, max:1,  s:0.05},
    {k:'scatter',    l:'Break up',     min:0, max:0.95, s:0.05},
    {k:'step',       l:'Step inward',  min:0, max:6,  s:0.1},
    {k:'thickness',  l:'Block depth',  min:2, max:24, s:0.5},
    {k:'splitChance',l:'Extra cuts',   min:0, max:1,  s:0.05},
    {k:'gap',        l:'Joint gap',    min:0, max:1.2,s:0.05},
    {k:'stepChance', l:'Step chance', min:0, max:1, s:0.05},
    {k:'openings',   l:'Openings',    min:0, max:0.5, s:0.02, rebuild:true},
    {k:'balance',    l:'Floor/ceiling', min:-0.6, max:0.6, s:0.05},
    {k:'corner',     l:'Corner gap',  min:0, max:1, s:0.05},
    {k:'merge',      l:'Wide blocks', min:0, max:0.95, s:0.05}
  ], toggles:[
    {k:'organic', l:'Organic'},
    {k:'wallL', l:'Left'}, {k:'wallR', l:'Right'},
    {k:'wallF', l:'Floor'}, {k:'wallC', l:'Ceiling'}
  ]},
  {name:'Hallway shape', rebuild:true, items:[
    {k:'bend',       l:'Bend',        min:0, max:16,  s:0.5, rebuild:true},
    {k:'rise',       l:'Rise',        min:0, max:10,  s:0.5, rebuild:true},
    {k:'bendPeriod', l:'Bend length', min:40, max:400, s:5,  rebuild:true},
    {k:'twist',      l:'Twist',       min:-90, max:90, s:1,  rebuild:true},
    {k:'flare',      l:'Flare',       min:0, max:0.45, s:0.01, rebuild:true},
    {k:'flarePeriod',l:'Flare length',min:20, max:300, s:5,  rebuild:true},
    {k:'follow',     l:'Camera follow',min:0, max:1,  s:0.05}
  ]},
  {name:'Block movement', choices:[
    {k:'moveMode', l:'Mode',
     opts:['Off','Ambient','Wave','Chaos','Instant','Relay','Cascade']}
  ], items:[
    {k:'moveAmp',   l:'Range', min:0, max:5, s:0.1, rebuild:true},
    {k:'moveSpeed', l:'Rate',  min:0.05, max:4, s:0.05},
    {k:'moveSet',   l:'How many move', min:0.02, max:1, s:0.02},
    {k:'moveAtk',   l:'Attack',  min:0.01, max:0.9, s:0.01},
    {k:'moveDec',   l:'Decay',   min:0.02, max:1.5, s:0.02},
    {k:'moveStag',  l:'Stagger', min:0, max:0.95, s:0.05},
    {k:'moveBias',  l:'Bias',    min:-1, max:1, s:0.05}
  ]},
  {name:'Edges', items:[
    {k:'edge',      l:'Brightness',  min:0, max:1,   s:0.02},
    {k:'sheen',     l:'Face sheen',  min:0, max:1,   s:0.02},
    {k:'gloss',     l:'Face gloss',  min:0, max:1,   s:0.02},
    {k:'sheenTint', l:'Flash on faces', min:0, max:1, s:0.05},
    {k:'edgeAudio', l:'On audio',    min:0, max:1,   s:0.02},
    {k:'shimmer',   l:'Shimmer',     min:0, max:0.6, s:0.02},
    {k:'flash',     l:'Beat lift',   min:0, max:0.6, s:0.02},
    {k:'edgeHue',   l:'Hue',         min:0, max:1,   s:0.01},
    {k:'edgeSat',   l:'Saturation',  min:0, max:1,   s:0.02},
    {k:'edgeFall',  l:'Depth falloff',min:0.2, max:3, s:0.05},
    {k:'pulse',     l:'Beat pulse',  min:0, max:1,   s:0.05},
    {k:'pulseW',    l:'Pulse width', min:4, max:90,  s:1},
    {k:'wireAmt',   l:'Grid opacity',min:0, max:1,   s:0.02},
    {k:'wireCell',  l:'Grid size',   min:0.5, max:8, s:0.25, rebuild:true},
    {k:'eDash',     l:'Dash size',   min:0.1, max:12, s:0.1},
    {k:'vxSize',    l:'Corner size', min:0.2, max:10, s:0.1},
    {k:'vxBright',  l:'Corner glow', min:0, max:1.5, s:0.05}
  ], choices:[
    {k:'eStyle', l:'Style', opts:['Solid','Dashed','Dotted','Comet','Runner']}
  ], toggles:[
    {k:'eFrame', l:'Front frame'}, {k:'eDepth', l:'Depth lines'},
    {k:'eBack', l:'Back frame'}, {k:'wire', l:'Grid'}, {k:'verts', l:'Corners'}
  ]},
  {name:'Face flashes', choices:[
    {k:'flMode',  l:'Mode',  opts:['Random','Staggered','Front to back','Back to front']},
    {k:'flWhere', l:'Where', opts:['All walls','Sides','Floor & ceiling']}
  ], items:[
    {k:'flAmt',    l:'How many',   min:0, max:1,    s:0.01},
    {k:'flRate',   l:'Frequency',  min:0.1, max:12, s:0.1},
    {k:'flHold',   l:'Hold',       min:0.02, max:1, s:0.02},
    {k:'flWidth',  l:'Sweep width',min:3, max:70,   s:1},
    {k:'flBright', l:'Brightness', min:0, max:1.5,  s:0.05},
    {k:'flCol1',   l:'Main colour',   type:'color'},
    {k:'flCol2',   l:'Second colour', type:'color'},
    {k:'flMix',    l:'Second share',  min:0, max:1, s:0.02},
    {k:'flColE',      l:'Edge colour',   type:'color'},
    {k:'flEdgeBright',l:'Edge brightness', min:0, max:1.5, s:0.05}
  ], toggles:[{k:'flBeat', l:'On beat'}, {k:'flCells', l:'Grid cells'},
              {k:'flEdges', l:'Edge flash'}]},
  {name:'Wet floor', items:[
    {k:'wet',       l:'Wet floor', min:0, max:1.5, s:0.01},
    {k:'wetRough',  l:'Streaks',   min:0, max:1, s:0.05},
    {k:'wetRipple', l:'Ripples',   min:0, max:1, s:0.05},
    {k:'wetPuddle', l:'Puddles',   min:0, max:1, s:0.05}
  ]},
  {name:'Light streaks', choices:[
    {k:'stWhere', l:'On', opts:['Off','Left','Right','Sides','Floor & ceiling','All but floor','All walls']}
  ], items:[
    {k:'stAmt',   l:'Brightness',  min:0, max:3, s:0.05},
    {k:'stFine',  l:'How many lines', min:0.3, max:3, s:0.05},
    {k:'stWidth', l:'Thickness',   min:0.3, max:3, s:0.05},
    {k:'stRun',   l:'Broken up',   min:0, max:1, s:0.05},
    {k:'stFlow',  l:'Flow',        min:-4, max:4, s:0.1},
    {k:'stSound', l:'Follows the sound', min:0, max:1, s:0.05},
    {k:'stLag',   l:'Sound runs along', min:0, max:3, s:0.05},
    {k:'stBeat',  l:'Beat lift',   min:0, max:2, s:0.05},
    {k:'stAltS',  l:'Accent share', min:0, max:0.5, s:0.01},
    {k:'stDeep',  l:'Deep',   type:'color'},
    {k:'stMain',  l:'Main',   type:'color'},
    {k:'stHot',   l:'Bright', type:'color'},
    {k:'stAlt',   l:'Accent', type:'color'}
  ]},
  {name:'Moving up', items:[
    {k:'stRise',     l:'Rise',        min:-4, max:4, s:0.05},
    {k:'stSwell',    l:'Swell',       min:0, max:1, s:0.05},
    {k:'stGrow',     l:'Growing bands', min:0, max:2, s:0.05},
    {k:'stGrowSp',   l:'Growing speed', min:-4, max:4, s:0.1},
    {k:'stGrowTall', l:'How tall',    min:0.1, max:1, s:0.05},
    {k:'stUneven',   l:'Different speeds', min:0, max:1, s:0.05},
    {k:'stPush',     l:'Moves with the beat', min:0, max:1, s:0.05}
  ]},
  {name:'End wall', items:[
    {k:'endDist',  l:'Distance',      min:12, max:250, s:1},
    {k:'endSplit', l:'Streaks run on for', min:0, max:1, s:0.01},
    {k:'endSecs',  l:'Seconds shown', min:0.5, max:6, s:0.1},
    {k:'endGrain', l:'Grain',         min:0, max:1, s:0.05},
    {k:'endBright',l:'Brightness',    min:0, max:2, s:0.05}
  ], toggles:[{k:'endOn', l:'End wall'}, {k:'endText', l:'Small print'}]},
  {name:'Wall colours', items:[
    {k:'wallMix', l:'Tint amount', min:0, max:1, s:0.02},
    {k:'colL', l:'Left',    type:'color'},
    {k:'colR', l:'Right',   type:'color'},
    {k:'colF', l:'Floor',   type:'color'},
    {k:'colC', l:'Ceiling', type:'color'}
  ]},
  {name:'Edge dots', choices:[
    {k:'dotMode', l:'Circuit', opts:['Front frame','Side faces','All faces','Mixed']}
  ], items:[
    {k:'dotDensity', l:'How many',   min:0, max:50, s:0.25, rebuild:true},
    {k:'dotSpeed',   l:'Speed',      min:0.02, max:2, s:0.02},
    {k:'dotSpeedVar',l:'Speed spread', min:0, max:1, s:0.02},
    {k:'dotFade',    l:'Speed fade',  min:0, max:1, s:0.05},
    {k:'dotCol',     l:'Colour',     type:'color'},
    {k:'dotSize',    l:'Size',       min:0.1, max:8, s:0.1},
    {k:'dotBright',  l:'Brightness', min:0, max:1.5, s:0.05}
  ], toggles:[{k:'dots', l:'Dots'}, {k:'dotBounce', l:'Bounce'}]},
  {name:'Network', choices:[
    {k:'linkPair', l:'Joins', opts:['Sides','Floor & ceiling','Opposite walls','Any wall','Along a wall'], rebuild:true},
    {k:'netStyle', l:'Lines', opts:['Straight','Right angles','Hanging'], rebuild:true},
    {k:'netWay',   l:'Lights up', opts:['Flash','Draws across','Pulse']}
  ], items:[
    {k:'linkDensity', l:'How many',   min:0.02, max:4, s:0.02, rebuild:true},
    {k:'netK',        l:'Links each', min:1, max:5, s:1, rebuild:true},
    {k:'netReach',    l:'Reach',      min:6, max:90, s:1, rebuild:true},
    {k:'netLoose',    l:'Loose',      min:0, max:1, s:0.05, rebuild:true},
    {k:'netSag',      l:'Sag',        min:0, max:1, s:0.05, rebuild:true},
    {k:'linkAmt',     l:'Lit at once', min:0, max:1, s:0.02},
    {k:'linkRate',    l:'Frequency',  min:0.1, max:10, s:0.1},
    {k:'linkHold',    l:'Time',       min:0.02, max:2, s:0.02},
    {k:'linkBase',    l:'Resting',    min:0, max:0.5, s:0.01},
    {k:'netNodes',    l:'Node size',  min:0, max:10, s:0.1},
    {k:'netCol',      l:'Colour',     type:'color'}
  ], toggles:[{k:'links', l:'Network'}, {k:'lkBeat', l:'On beat'}]},
  {name:'Flare', choices:[
    {k:'starArms', l:'Spikes', opts:['4','6','8']}
  ], items:[
    {k:'streak',      l:'Streaks',      min:0, max:2, s:0.05},
    {k:'streakLen',   l:'Streak length',min:0.5, max:10, s:0.1},
    {k:'streakAngle', l:'Streak angle', min:0, max:180, s:1},
    {k:'streakCol',   l:'Streak colour', type:'color'},
    {k:'star',        l:'Starburst',    min:0, max:2, s:0.05},
    {k:'starLen',     l:'Spike length', min:0.5, max:10, s:0.1},
    {k:'starAngle',   l:'Spike angle',  min:0, max:90, s:1},
    {k:'ghosts',      l:'Ghosts',       min:0, max:2, s:0.05},
    {k:'ghostCount',  l:'Ghost count',  min:1, max:6, s:1},
    {k:'ghostSpread', l:'Ghost spread', min:0.1, max:1.2, s:0.05},
    {k:'veil',        l:'Veiling glare',min:0, max:1.5, s:0.05}
  ]},
  {name:'Feedback', items:[
    {k:'feedback', l:'Amount', min:0, max:0.96, s:0.02},
    {k:'fbZoom',   l:'Zoom',   min:0.92, max:1.1, s:0.005},
    {k:'fbRot',    l:'Spin',   min:-0.03, max:0.03, s:0.001}
  ]},
  {name:'Lens', items:[
    {k:'glow',       l:'Glow',        min:0, max:2,    s:0.05},
    {k:'glowThresh', l:'Glow gate',   min:0, max:0.8,  s:0.02},
    {k:'glowRadius', l:'Glow spread', min:0.5, max:6,  s:0.1},
    {k:'glowDepth',  l:'Glow by depth', min:0, max:1, s:0.05},
    {k:'halation',   l:'Halation',    min:0, max:2,    s:0.05},
    {k:'halHue',     l:'Halation hue',min:0, max:1,    s:0.01},
    {k:'chroma',     l:'RGB split',   min:0, max:3,    s:0.05},
    {k:'chromaMotion',l:'Split from speed', min:0, max:3, s:0.05},
    {k:'distort',    l:'Lens warp',   min:-0.4, max:0.6, s:0.01},
    {k:'vignette',   l:'Vignette',    min:0, max:1,    s:0.05},
    {k:'fov',        l:'Field of view',min:40, max:115, s:1},
    {k:'fovPulse',   l:'Lens pulse',  min:0, max:40,   s:1},
    {k:'fog',        l:'Fog',         min:0.002, max:0.04, s:0.001},
    {k:'trailLen',   l:'Trail length',min:0, max:1,    s:0.05}
  ], toggles:[{k:'trails', l:'Trails'}, {k:'invert', l:'Invert'}, {k:'clear', l:'See-through'}]},
  {name:'Depth of field', items:[
    {k:'dof',      l:'Depth of field', min:0, max:2, s:0.01},
    {k:'dofFocus', l:'Focus distance', min:2, max:250, s:1},
    {k:'dofBokeh', l:'Bright discs',   min:0, max:3, s:0.05}
  ]},
  {name:'Haze', items:[
    {k:'haze',      l:'Haze',     min:0, max:1, s:0.01},
    {k:'hazeLit',   l:'Lit by flashes', min:0, max:3, s:0.05},
    {k:'hazeAmb',   l:'Own glow', min:0, max:1, s:0.01},
    {k:'hazeDepth', l:'Clear for', min:10, max:400, s:5},
    {k:'hazePatch', l:'Patchy',   min:0, max:1, s:0.05},
    {k:'hazeCol',   l:'Colour',   type:'color'}
  ]},
  {name:'Sound and beat', choices:[
    {k:'beatFrom', l:'A beat is', opts:['Auto','Beat','Bar','Bass hit','Snare hit','Hi-hat']}
  ], items:[
    {k:'sens', l:'Sound strength', min:0, max:3, s:0.05}
  ]}
];

const TIPS = {
  seed:"Another hallway built from the same settings.",
  beatFrom:"What counts as a beat for the surge, the pulse of light, the jolts and everything set to On beat. Auto: the bass hits of the sound that is playing, or the tempo when there is none.",
  sens:"How strongly the sound (or, without sound, the quiet pulse on the tempo) drives everything set to audio.",
  invert:"Black lines on white.",
  clear:"Only the light, over what lies under this layer.",
  speed:"Constant forward travel, in units per second.",
  audioSpeed:"Extra speed added in proportion to the overall loudness.",
  beatSurge:"A kick of speed on every detected beat, decaying quickly.",
  sway:"How far the camera drifts side to side. Clamped so you can't hit a wall.",
  roll:"How much the camera tilts from side to side as it goes, plus a jolt on each beat.",
  rollSpeed:"The camera keeps turning round its own line of sight at this speed. Negative turns the other way; 0 is off.",
  dir:"Reverse: you travel backwards and watch the hallway slide away from you. Changing it builds the hallway again.",
  netK:"How many lines leave each chosen corner.",
  netReach:"The longest a line may be. Short keeps the web tight on its neighbours; long lets it span the hallway.",
  netLoose:"0 joins each corner to its nearest neighbours only. Higher lets it reach for any corner within Reach.",
  netStyle:"Straight lines, lines that turn at right angles like the blocks, or cables that hang.",
  netSag:"How deep the hanging cables hang.",
  netWay:"How a line lights up: all at once, drawing itself from one end to the other, or as a pulse of light running along it.",
  netNodes:"Size of the point at each end of a line. 0 hides the points.",
  netCol:"Colour of the network.",
  dof:"A lens that is sharp at one distance only. Nearer and farther blur, and bright points open into soft discs. 0 turns it off. While it is on, lines are drawn a little harder.",
  dofFocus:"The distance that stays sharp. Put a slow LFO on it to pull focus down the hallway.",
  dofBokeh:"How much bright points stand out as discs when they are out of focus.",
  haze:"How much haze hangs in the hallway. It has no light of its own to speak of: it shows the light of the flashes and other bright things. 0 turns it off. While it is on, lines are drawn a little harder.",
  hazeLit:"How strongly the haze lights up round flashing faces and other bright things, in their own colour.",
  hazeAmb:"A faint even glow of the haze itself, in its colour, growing with distance. 0 leaves the air dark until something lights it.",
  wet:"The floor mirrors the hallway like wet ground: flashes, edges and the network show in it. 0 turns it off (it draws the hallway a second time).",
  wetRough:"Pulls the reflections into streaks up and down, as a rough wet floor does. 0 is a clean mirror.",
  wetRipple:"Moving ripples that bend the reflections.",
  wetPuddle:"0 wets the whole floor. Higher leaves dry patches between puddles.",
  hazeDepth:"How far you can see before the haze thickens.",
  hazePatch:"Uneven, slowly drifting haze instead of an even one.",
  hazeCol:"Colour of the haze's own glow.",
  aside:"Where you stand across the hallway: nearer the left wall below 0, nearer the right one above.",
  stWhere:"Which walls carry fine lines of light.",
  stAmt:"How bright the lines are.",
  stFine:"How many lines lie side by side.",
  stWidth:"How thick each line is.",
  stRun:"0 = every line is even along its length, 1 = they break up into stretches of light.",
  stFlow:"How fast the light slides along the lines, and which way.",
  stSound:"How much the lines follow the sound: low tones light the bottom of the wall, high ones the top.",
  stLag:"Seconds a sound takes to run along the wall, coming from the end of the hallway. 0 = everywhere at once.",
  stBeat:"How much brighter they get on a beat.",
  stRise:"The lines travel up the wall. Below 0 they sink.",
  stSwell:"Each line grows wide and thin again, at its own pace.",
  stGrow:"Tall bands of light that grow up the wall and then let go or fade. This is how bright they are.",
  stGrowSp:"How fast the bands grow. Below 0 they grow down from the top.",
  stGrowTall:"How far up the wall a band can reach.",
  stUneven:"0 = everything moves at one speed, 1 = some lines crawl while others race past.",
  stPush:"0 = an even movement, 1 = it surges on every beat and rests in between.",
  stAltS:"How many lines take the accent colour.",
  endOn:"Closes the hallway with a wall that plays the sound as a picture: low tones at the bottom, high ones at the top.",
  endDist:"How far ahead the end wall stands. It stays that far ahead.",
  endSplit:"How far the lines of the side wall run on across the end wall before the sound picture begins.",
  endSecs:"How many seconds of sound the picture shows.",
  endGrain:"Prints the sound picture in fine specks.",
  endBright:"How bright the end wall is.",
  endText:"A small caption at the top of the end wall: the file and where it is, or the running time and the tempo.",
  eye:"Height in the corridor: -0.8 skims the floor, 0.8 rides the ceiling.",
  width:"Clear width of the hallway between the side walls.",
  height:"Clear height between floor and ceiling.",
  blockLen:"Average depth of a block along the corridor.",
  lenVar:"How much block depth varies around that average.",
  bands:"How many lanes each wall is divided into across its face.",
  bandsVar:"Lets each wall pick its own lane count, so walls differ.",
  heightVar:"Unevenness of lane heights. 0 makes every lane equal.",
  minH:"Smallest allowed lane height. Raise it for a few big plates.",
  seamDrift:"How far a boundary between two lanes wanders as you travel.",
  recut:"Chance the wall is re-divided from scratch when its lanes line up.",
  scatter:"Chance a block is split into irregular pieces. The main cure for a grid look.",
  step:"How far a block can step into the hallway from the wall plane.",
  thickness:"How deep blocks extend back into the dark behind the wall.",
  splitChance:"In grid mode, chance a row is cut in two along its depth.",
  gap:"Shrinks every block slightly so the joints open up.",
  stepChance:"Fraction of blocks that step inward at all.",
  openings:"Chance a block is skipped entirely, leaving an alcove.",
  merge:"Chance a block spans several lanes at once, making wide slabs.",
  organic:"Staggered lanes with independent lengths. Off returns to aligned rows.",
  bend:"Sideways swing of the corridor's centre line.",
  rise:"Vertical swing of the centre line.",
  bendPeriod:"Distance covered by one full bend cycle.",
  twist:"Rotation of the cross-section, in degrees per 100 units travelled.",
  flare:"How much the whole section scales up and down along its length.",
  flarePeriod:"Distance covered by one flare cycle.",
  follow:"Whether the camera rides the path or holds straight while it swings past.",
  moveAmp:"How far blocks slide along their wall normal.",
  moveSpeed:"Rate of the movement, and the length of each turn in relay modes.",
  moveSet:"Share of blocks holding the turn at once, in relay and cascade.",
  moveAtk:"Fraction of the turn spent moving out.",
  moveDec:"How quickly a block settles back after its peak.",
  moveStag:"In cascade, how much each block's start is delayed within the turn.",
  moveBias:"Pushes movement outward or inward instead of both ways.",
  edge:"Base opacity of the block edges.",
  sheen:"Rim light on the solid faces at grazing angles. Reads as polished.",
  gloss:"Highlight on faces pointing straight at you.",
  edgeAudio:"Extra edge brightness in proportion to loudness.",
  shimmer:"Slow breathing of the edge brightness.",
  flash:"Extra edge brightness on each beat.",
  edgeHue:"Hue of the edges. Only visible once saturation is up.",
  edgeSat:"0 keeps edges white; 1 gives full colour.",
  edgeFall:"How fast edges fade with distance, on top of fog.",
  pulse:"Brightness of the band of light that races up the hallway on a beat.",
  pulseW:"Length of that band.",
  wireAmt:"Opacity of the subdivision grid, relative to the edges.",
  wireCell:"Size of one grid cell in world units. Also sets the flashing cells.",
  flAmt:"Share of faces lit at any one time.",
  flRate:"How often the flashing re-picks, or how fast the sweep moves.",
  flHold:"How long each flash takes to fade.",
  flWidth:"Thickness of the sweeping plane in the front-to-back modes.",
  flBright:"Peak brightness of a flash.",
  flCol1:"Colour most flashes take.",
  flCol2:"Colour the rest take.",
  flMix:"What share of flashes use the second colour.",
  flCells:"Flash single grid cells instead of whole block faces.",
  corner:"How much room the floor and ceiling leave at the corners. 0 closes the seam; at 1 blocks can never intersect.",
  sheenTint:"How much a flashing block carries the flash through its solid faces: the sheen and gloss turn the edge-flash colour and brighten, on that block alone.",
  wallMix:"How strongly each wall's own colour replaces the edge colour.",
  colL:"Colour for the left wall.", colR:"Colour for the right wall.",
  colF:"Colour for the floor.",     colC:"Colour for the ceiling.",
  dotDensity:"Share of edges that carry a travelling dot.",
  dotSpeed:"How fast dots run along their edge.",
  dotSpeedVar:"Spread of speeds between dots, so they drift apart.",
  eStyle:"How edges are drawn: solid, dashed, dotted, a fading comet, or a pulse that slides along.",
  eDash:"Length of one dash, dot or comet in world units.",
  verts:"A point at every corner of every block.",
  vxSize:"Size of the corner points.",
  vxBright:"Brightness of the corner points.",
  glowDepth:"Makes distant sources bloom less than near ones, using the real scene depth. Costs multisampling, so edges get slightly harder.",
  dotCol:"Colour of the dots.",
  dotFade:"Dims the faster dots and lifts the slower ones, the way a moving point smears.",
  dotMode:"Which loop each dot circles: the front frame, a side face, any face, or a mix.",
  flColE:"Colour of the edge flash, separate from the face colours.",
  flEdgeBright:"Brightness of the edge flash.",
  flEdges:"Flash the block's front frame along with its face, in its own colour.",
  dotSize:"Dot size in pixels at close range.",
  dotBright:"Dot brightness.",
  dotBounce:"Dots bounce back and forth instead of looping one way.",
  linkDensity:"How many corners along the hallway start lines.",
  linkPair:"Which walls a line may join: the two sides, floor and ceiling, any opposite pair, any wall at all, or corners along one wall.",
  linkAmt:"Share of links lit at once.",
  linkRate:"How often the link flashing re-picks.",
  linkHold:"How long a line takes to fade, to draw itself, or how long the pulse takes to cross it.",
  linkBase:"Opacity of links between flashes. 0 hides them until they fire.",
  feedback:"How much of the last frame is mixed back in.",
  fbZoom:"Scale applied to the fed-back frame. Above 1 pushes echoes outward.",
  fbRot:"Rotation applied to the fed-back frame each frame.",
  glow:"Strength of the bloom around bright pixels.",
  glowThresh:"How bright a pixel must be before it blooms.",
  glowRadius:"How far the bloom spreads.",
  halation:"A much wider, tinted bleed around highlights, like film.",
  streak:"Anamorphic streaks: the bar of light stretching out of every bright source along one axis.",
  streakLen:"How far the streaks reach.",
  streakAngle:"Which way the streaks lie. 0 is horizontal, like an anamorphic lens.",
  streakCol:"Tint of the streaks. Anamorphic streaks are usually blue.",
  star:"Starburst: the spokes an aperture throws from a point of light.",
  starLen:"How far the spikes reach.",
  starArms:"Number of spikes, following the number of aperture blades.",
  starAngle:"Rotates the whole star.",
  ghosts:"The chain of faint reflections that marches through the frame centre, opposite each bright source.",
  ghostCount:"How many ghosts are in the chain.",
  ghostSpread:"How far apart the ghosts sit along that line.",
  veil:"Veiling glare: a broad low-contrast wash that lifts the blacks around bright areas.",
  halHue:"Colour of that bleed.",
  chroma:"Red and blue channel separation, applied after the glow.",
  chromaMotion:"How much the separation opens up with speed.",
  distort:"Lens curvature: negative pinches, positive bulges.",
  vignette:"Darkening toward the corners.",
  fov:"Field of view. Wider exaggerates the speed.",
  fovPulse:"How much the field of view opens on low end.",
  fog:"How quickly everything fades into the distance.",
  trailLen:"How long the previous frames linger.",
};

/* ---- the panel, from the lists above ---- */
const TOG_REBUILD = {organic:1, flCells:1, flEdges:1, verts:1};
const PICK_REBUILD = {dotMode:1, linkPair:1, netStyle:1};       // (reverse needs none: the same hallway, seen the other way)
const KIND = {}, NEEDS = {};                     // per key: 'num' | 'col' | 'tog' | 'pick', and whether a change rebuilds the hallway
const DEG = {streakAngle:1, starAngle:1, fov:1, twist:1};
const UNIT = {rollSpeed:'°/s'};
const fmt = (v, s)=> s >= 1 ? String(Math.round(v)) : s >= 0.05 ? String(Math.round(v*100)/100) : v.toFixed(3);
/* rows that only show while the thing they belong to is on */
const on = k => ({[k]:'on'}), some = k => ({[k]:'>0'}), LIT = {stWhere:['o1','o2','o3','o4','o5','o6']}, WHEN = {
  moveSet:{moveMode:['o4','o5','o6']}, moveAtk:{moveMode:['o4','o5','o6']}, moveDec:{moveMode:['o4','o5','o6']}, moveStag:{moveMode:'o6'},
  splitChance:{organic:'off'}, merge:on('organic'), recut:on('organic'), seamDrift:on('organic'), flarePeriod:some('flare'),
  edgeHue:some('edgeSat'), pulseW:some('pulse'), eDash:{eStyle:['o1','o2','o3','o4']}, vxSize:on('verts'), vxBright:on('verts'), wireAmt:on('wire'),
  flWidth:{flMode:['o2','o3']}, flColE:on('flEdges'), flEdgeBright:on('flEdges'),
  dotMode:on('dots'), dotDensity:on('dots'), dotSpeed:on('dots'), dotSpeedVar:on('dots'), dotFade:on('dots'), dotSize:on('dots'), dotBright:on('dots'), dotBounce:on('dots'),
  linkPair:on('links'), linkDensity:on('links'), linkAmt:on('links'), linkRate:on('links'), linkHold:on('links'), linkBase:on('links'), lkBeat:on('links'),
  netStyle:on('links'), netWay:on('links'), netK:on('links'), netReach:on('links'), netLoose:on('links'), netNodes:on('links'), netSag:{links:'on', netStyle:'o2'},
  wetRough:some('wet'), wetRipple:some('wet'), wetPuddle:some('wet'), dofFocus:some('dof'), dofBokeh:some('dof'),
  hazeLit:some('haze'), hazeAmb:some('haze'), hazeDepth:some('haze'), hazePatch:some('haze'),
  streakLen:some('streak'), streakAngle:some('streak'), starArms:some('star'), starLen:some('star'), starAngle:some('star'), ghostCount:some('ghosts'), ghostSpread:some('ghosts'),
  fbZoom:some('feedback'), fbRot:some('feedback'), trailLen:on('trails'), halHue:some('halation'),
  ...Object.fromEntries(['stAmt','stFine','stWidth','stRun','stFlow','stSound','stLag','stBeat','stAltS','stRise','stSwell','stGrow','stUneven','stPush'].map(k => [k, LIT])),
  stGrowSp:{stWhere:LIT.stWhere, stGrow:'>0'}, stGrowTall:{stWhere:LIT.stWhere, stGrow:'>0'},
  endDist:on('endOn'), endSplit:on('endOn'), endSecs:on('endOn'), endGrain:on('endOn'), endBright:on('endOn'), endText:on('endOn')
};
const enc = (k, v) => KIND[k] === 'tog' ? (v ? 'on' : 'off') : KIND[k] === 'pick' ? 'o'+v : v;
const dec = (k, v) => KIND[k] === 'tog' ? (v === 'on' ? 1 : 0) : KIND[k] === 'pick' ? +String(v).slice(1) : v;
function rowsOf(name){
  const g = GROUPS.find(x => x.name === name), rows = [];
  if (g.toggles) for (const tg of g.toggles){ KIND[tg.k] = 'tog'; NEEDS[tg.k] = !!(g.rebuild || TOG_REBUILD[tg.k]);
    rows.push({k:tg.k, type:'chips', label:tg.l, value:DEFAULTS[tg.k] ? 'on' : 'off', options:[['off','Off'],['on','On']], tip:TIPS[tg.k]}); }
  if (g.choices) for (const ch of g.choices){ KIND[ch.k] = 'pick'; NEEDS[ch.k] = !!PICK_REBUILD[ch.k];
    rows.push({k:ch.k, type:'chips', label:ch.l, value:'o'+DEFAULTS[ch.k], options:ch.opts.map((o,i)=>['o'+i, o]), tip:TIPS[ch.k]}); }
  let cols = [];
  const flush = ()=>{ if (cols.length){ rows.push({type:'color', colors:cols}); cols = []; } };
  if (g.items) for (const it of g.items){ NEEDS[it.k] = !!(it.rebuild || g.rebuild) && it.k !== 'follow';
    if (it.type === 'color'){ KIND[it.k] = 'col'; cols.push({k:it.k, label:it.l, value:DEFAULTS[it.k]}); if (cols.length === 3) flush(); continue; }
    flush(); KIND[it.k] = 'num';
    rows.push({k:it.k, label:it.l, min:it.min, max:it.max, step:it.s, value:DEFAULTS[it.k], tip:TIPS[it.k],
               format: UNIT[it.k] ? (v=> Math.round(v)+UNIT[it.k]) : DEG[it.k] ? (v=> Math.round(v)+'°') : (v=> fmt(v, it.s)), lfo: !NEEDS[it.k]}); }
  flush();
  for (const r of rows) if (WHEN[r.k]) r.when = WHEN[r.k];
  return rows;
}
const grp = (name, as) => ({name: as || name, rows: rowsOf(name)});
const themes = {type:'buttons', buttons: Object.keys(PALETTES).map(n => ({label:n, onClick:p=>{
  for (const c in PALETTES[n]) p.set(c, PALETTES[n][c]);
  if (+p.values.wallMix < 0.05) p.set('wallMix', 0.75);
}}))};
const TABS = [
  {id:'motion', name:'Motion', groups:[grp('Motion'), grp('Block movement'), grp('Sound and beat')]},
  {id:'hallway', name:'Hallway', groups:[grp('Hallway'), grp('Hallway shape', 'Shape')]},
  {id:'edges', name:'Edges', groups:[grp('Edges'), grp('Edge dots'), grp('Network')]},
  {id:'faces', name:'Faces', groups:[grp('Face flashes'), grp('Wet floor'), {name:'Wall colours', rows:[{type:'note', text:'Ready-made colours for the four walls:'}, themes].concat(rowsOf('Wall colours'))}]},
  {id:'streaks', name:'Streaks', groups:[grp('Light streaks'), grp('Moving up'), grp('End wall')]},
  {id:'lens', name:'Lens', groups:[grp('Lens'), grp('Depth of field'), grp('Haze'), grp('Flare'), grp('Feedback')]}
];
const HEAVY = Object.keys(NEEDS).filter(k => NEEDS[k]).concat('moveAmp').filter((k, i, a) => a.indexOf(k) === i);
const presetVals = o => { const out = {}; for (const k in o) out[k] = enc(k, o[k]); return out; };

/* a run of numbers 0..1 from a start number, the same every time */
function seeded(a){
  a = a >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}

function engine(host){
const THREE = window.THREE;
const P = Object.assign({}, DEFAULTS);
let rng = seeded(1);
const rnd = (a,b)=> a + rng()*(b-a);

const renderer = new THREE.WebGLRenderer({canvas:host.gl.canvas, context:host.gl, antialias:false});
renderer.autoClear = false;
const scene  = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(P.fov, 1, 0.1, 700);

/* ---- render targets ---- */
let rtScene, rtBright, rtA, rtB, rtHA, rtHB, wantDepth = false;
let rtS1, rtS2, rtFl, rtV1, rtV2, rtDof = null, rtRefl = null;
const RT_OPT = {minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter,
                format:THREE.RGBAFormat, type:THREE.UnsignedByteType,
                wrapS:THREE.ClampToEdgeWrapping, wrapT:THREE.ClampToEdgeWrapping};
function makeTargets(w, h){
  [rtScene,rtBright,rtA,rtB,rtHA,rtHB,rtS1,rtS2,rtFl,rtV1,rtV2,rtDof,rtRefl]
    .forEach(rt=> rt && rt.dispose());
  const h2 = Math.max(2, w>>1), v2 = Math.max(2, h>>1);
  const h8 = Math.max(2, w>>3), v8 = Math.max(2, h>>3);
  const sceneOpt = Object.assign({depthBuffer:true, stencilBuffer:false}, RT_OPT);
  rtDof = rtRefl = null;                                       // (the wet floor's mirror picture is made when first needed)
  wantDepth = needDepth();
  if (wantDepth){
    // a depth texture costs us multisampling, but lets the glow fall off with distance
    rtScene = new THREE.WebGLRenderTarget(w, h, sceneOpt);
    rtScene.depthTexture = new THREE.DepthTexture(w, h);
    rtScene.depthTexture.type = THREE.UnsignedIntType;
    rtDof = new THREE.WebGLRenderTarget(w, h, RT_OPT);            // the picture after the lens and the haze
  } else if (renderer.capabilities.isWebGL2 && THREE.WebGLMultisampleRenderTarget){
    try {
      rtScene = new THREE.WebGLMultisampleRenderTarget(w, h, sceneOpt);
      rtScene.samples = 4;
    } catch(e){ rtScene = new THREE.WebGLRenderTarget(w, h, sceneOpt); }
  } else {
    rtScene = new THREE.WebGLRenderTarget(w, h, sceneOpt);
  }
  rtBright = new THREE.WebGLRenderTarget(h2, v2, RT_OPT);
  rtA      = new THREE.WebGLRenderTarget(h2, v2, RT_OPT);
  rtB      = new THREE.WebGLRenderTarget(h2, v2, RT_OPT);
  rtHA     = new THREE.WebGLRenderTarget(h8, v8, RT_OPT);
  rtHB     = new THREE.WebGLRenderTarget(h8, v8, RT_OPT);
  rtS1     = new THREE.WebGLRenderTarget(h2, v2, RT_OPT);   // anamorphic streaks
  rtS2     = new THREE.WebGLRenderTarget(h2, v2, RT_OPT);
  rtFl     = new THREE.WebGLRenderTarget(h8, v8, RT_OPT);   // starburst + ghosts
  rtV1     = new THREE.WebGLRenderTarget(h8, v8, RT_OPT);   // veiling glare
  rtV2     = new THREE.WebGLRenderTarget(h8, v8, RT_OPT);
}

/* the glow by depth, the depth of field and the haze all read how far each spot is */
function needDepth(){ return P.glowDepth > 0.001 || P.dof > 0.001 || P.haze > 0.001; }

/* ---- fullscreen quad plumbing ---- */
const quadScene = new THREE.Scene();
const quadCam   = new THREE.OrthographicCamera(-1,1,1,-1,0,1);
const quadGeo   = new THREE.PlaneGeometry(2,2);
const quadMesh  = new THREE.Mesh(quadGeo, null);
quadScene.add(quadMesh);
function pass(mat, target){
  quadMesh.material = mat;
  renderer.setRenderTarget(target || null);
  renderer.setClearColor(0x000000, 1);
  renderer.clear();
  renderer.render(quadScene, quadCam);
}
const QUAD_VS = `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const brightMat = new THREE.ShaderMaterial({
  uniforms:{tDiffuse:{value:null}, tDepth:{value:null}, uThresh:{value:0.28},
            uBg:{value:new THREE.Color(0,0,0)}, uGlowDepth:{value:0},
            uNear:{value:0.1}, uFar:{value:700}, uFogD:{value:0.012}},
  vertexShader:QUAD_VS,
  fragmentShader:`
    uniform sampler2D tDiffuse, tDepth;
    uniform float uThresh, uGlowDepth, uNear, uFar, uFogD;
    uniform vec3 uBg;
    varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec3 d = abs(c - uBg);
      float l = max(max(d.r, d.g), d.b);
      float f = smoothstep(uThresh, uThresh + 0.25, l);
      if (uGlowDepth > 0.001){
        // read the scene depth so distant sources bloom less than near ones
        float dz = texture2D(tDepth, vUv).x;
        float z = (2.0*uNear*uFar) / (uFar + uNear - (dz*2.0 - 1.0)*(uFar - uNear));
        float att = exp(-pow(z*uFogD, 2.0));
        f *= mix(1.0, att, uGlowDepth);
      }
      gl_FragColor = vec4(d * f, 1.0);
    }`
});

/* Depth of field, as a lens does it (the one Threshold has): each pixel gathers the picture from a disc whose size
   grows with how far that spot is from the focus distance, so bright points open into discs. The haze is laid in
   by the same pass: air that lights up with distance, drifting a little. */
const dofMat = new THREE.ShaderMaterial({
  uniforms:{tSrc:{value:null}, tDepth:{value:null}, uRes:{value:new THREE.Vector2()},
            uNF:{value:new THREE.Vector2(0.1, 700)}, uFocus:{value:40}, uAmt:{value:0}, uMax:{value:2},
            uHi:{value:1}, uJit:{value:0}, uHaze:{value:new THREE.Vector4(0,120,0.3,0)},
            uHazeCol:{value:new THREE.Color(0x8fa6c8)}},
  vertexShader:QUAD_VS,
  fragmentShader:`
    precision highp float;
    uniform sampler2D tSrc, tDepth; uniform vec2 uRes, uNF;
    uniform float uFocus, uAmt, uMax, uHi, uJit; uniform vec4 uHaze; uniform vec3 uHazeCol;
    varying vec2 vUv;
    float dist(vec2 uv){ float d = texture2D(tDepth, uv).x * 2.0 - 1.0; return 2.0*uNF.x*uNF.y / (uNF.y + uNF.x - d*(uNF.y - uNF.x)); }
    float coc(float z){ return min(abs(z - uFocus) / z * uAmt, uMax); }       // blur disc radius in pixels
    float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
      return mix(mix(h12(i), h12(i + vec2(1.0, 0.0)), f.x), mix(h12(i + vec2(0.0, 1.0)), h12(i + vec2(1.0, 1.0)), f.x), f.y); }
    void main(){
      float zc = dist(vUv);
      vec3 col = texture2D(tSrc, vUv).rgb;
      if (uAmt > 0.0){
        float cc = coc(zc);
        float w0 = 1.0 + uHi * dot(col, vec3(0.3333));
        vec3 sum = col * w0; float tot = w0;
        float a = h12(gl_FragCoord.xy + uJit * 61.0) * 6.2831853;
        // 64 taps on a golden-angle spiral out to the largest disc; a tap counts if its own disc reaches this pixel
        for (int i = 1; i <= 64; i++){
          float r = sqrt(float(i) / 64.0) * uMax;
          a += 2.3999632;
          vec2 uv = vUv + vec2(cos(a), sin(a)) * r / uRes;
          float zs = dist(uv), cs = coc(zs);
          if (zs > zc) cs = min(cs, cc * 2.0);                    // what lies behind never smears over a sharp edge in front
          float m = smoothstep(r - 1.0, r + 1.0, cs);
          vec3 c = texture2D(tSrc, uv).rgb;
          float w = m * (1.0 + uHi * dot(c, vec3(0.3333)));        // bright points keep their weight: they open into discs
          sum += c * w; tot += w;
        }
        col = sum / tot;
      }
      if (uHaze.x > 0.0){
        float k = 1.0 - exp(-pow(zc / max(uHaze.y, 1.0), 1.5));
        vec2 q = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
        float n = vn(q*2.2 + vec2(uHaze.w*0.11, uHaze.w*0.05))*0.6 + vn(q*5.1 - vec2(uHaze.w*0.17, uHaze.w*0.03))*0.4;
        k *= mix(1.0, smoothstep(0.15, 0.85, n)*1.5, uHaze.z);
        col = mix(col, uHazeCol, clamp(k * uHaze.x, 0.0, 1.0));          // the haze's own faint glow
      }
      gl_FragColor = vec4(col, 1.0);
    }`
});

const blurMat = new THREE.ShaderMaterial({
  uniforms:{tDiffuse:{value:null}, uDir:{value:new THREE.Vector2(1,0)}},
  vertexShader:QUAD_VS,
  fragmentShader:`
    uniform sampler2D tDiffuse; uniform vec2 uDir;
    varying vec2 vUv;
    void main(){
      vec3 s = texture2D(tDiffuse, vUv).rgb * 0.227027;
      s += texture2D(tDiffuse, vUv + uDir*1.3846).rgb * 0.316216;
      s += texture2D(tDiffuse, vUv - uDir*1.3846).rgb * 0.316216;
      s += texture2D(tDiffuse, vUv + uDir*3.2308).rgb * 0.070270;
      s += texture2D(tDiffuse, vUv - uDir*3.2308).rgb * 0.070270;
      gl_FragColor = vec4(s, 1.0);
    }`
});

/* aperture spikes radiating from bright points, and the chain of ghost
   reflections marching through the frame centre */
const flareMat = new THREE.ShaderMaterial({
  uniforms:{
    tBright:{value:null}, tSoft:{value:null},
    uStar:{value:0}, uStarLen:{value:0.025}, uStarAngle:{value:0}, uStarLines:{value:3},
    uGhost:{value:0}, uGhostCount:{value:3}, uGhostSpread:{value:0.5}
  },
  vertexShader:QUAD_VS,
  fragmentShader:`
    uniform sampler2D tBright, tSoft;
    uniform float uStar, uStarLen, uStarAngle, uStarLines;
    uniform float uGhost, uGhostCount, uGhostSpread;
    varying vec2 vUv;
    void main(){
      vec3 star = vec3(0.0);
      if (uStar > 0.001){
        for (int i = 0; i < 4; i++){
          if (float(i) >= uStarLines) break;
          float a = uStarAngle + 3.14159 * float(i) / max(uStarLines, 1.0);
          vec2 d = vec2(cos(a), sin(a)) * uStarLen;
          for (int k = 1; k <= 10; k++){
            float t = float(k)/10.0;
            float w = pow(1.0 - t, 2.0);
            star += (texture2D(tBright, vUv + d*t).rgb
                   + texture2D(tBright, vUv - d*t).rgb) * w;
          }
        }
        star /= 9.0;
      }
      vec3 gh = vec3(0.0);
      if (uGhost > 0.001){
        vec2 c = vUv - 0.5;
        for (int i = 1; i <= 6; i++){
          if (float(i) > uGhostCount) break;
          float sc = -1.0 + float(i)*uGhostSpread*0.6;
          vec2 uv = c*sc + 0.5;
          float m = 1.0 - clamp(length(uv - 0.5)*1.7, 0.0, 1.0);
          vec3 tint = 0.5 + 0.5*cos(6.2831*(float(i)*0.18 + vec3(0.0, 0.33, 0.67)));
          gh += texture2D(tSoft, uv).rgb * m * tint / float(i);
        }
      }
      gl_FragColor = vec4(star*uStar + gh*uGhost, 1.0);
    }`
});

const compMat = new THREE.ShaderMaterial({
  uniforms:{
    tScene:{value:null}, tGlow:{value:null}, tHal:{value:null}, tFeed:{value:null},
    tStreak:{value:null}, tFlare:{value:null}, tVeil:{value:null},
    uStreak:{value:0}, uStreakCol:{value:new THREE.Color(0x6ba8ff)}, uVeil:{value:0},
    uFbAmt:{value:0}, uFbZoom:{value:1.02}, uFbRot:{value:0},
    uGlow:{value:0.75}, uHal:{value:0.5}, uHalColor:{value:new THREE.Color(1,0.4,0.2)},
    uChroma:{value:0.5}, uDistort:{value:0.12}, uVig:{value:0.35},
    uBg:{value:new THREE.Color(0,0,0)}, uPol:{value:1},
    tDepth:{value:null}, uHazeLit:{value:new THREE.Vector4(0,120,0.1,700)}
  },
  vertexShader:QUAD_VS,
  fragmentShader:`
    uniform sampler2D tScene, tGlow, tHal;
    uniform sampler2D tFeed, tStreak, tFlare, tVeil, tDepth;
    uniform vec4 uHazeLit;                       // strength, how far the air is clear, near, far
    uniform float uStreak, uVeil;
    uniform vec3 uStreakCol;
    uniform float uGlow, uHal, uChroma, uDistort, uVig, uPol;
    uniform float uFbAmt, uFbZoom, uFbRot;
    uniform vec3 uHalColor, uBg;
    varying vec2 vUv;
    vec2 warp(vec2 uv, float k){
      vec2 p = uv * 2.0 - 1.0;
      float r2 = dot(p, p);
      p *= 1.0 + k*r2 + k*k*0.7*r2*r2;
      return p * 0.5 + 0.5;
    }
    bool outside(vec2 uv){
      return uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0;
    }
    /* scene, glow and halation are combined FIRST; the RGB split then samples
       that finished image per channel, so the split lands on the glow too */
    vec3 combined(vec2 uv){
      if (outside(uv)) return uBg;
      vec3 c = texture2D(tScene, uv).rgb;
      vec3 g = texture2D(tGlow, uv).rgb;
      vec3 h = texture2D(tHal, uv).rgb;
      vec3 st = texture2D(tStreak, uv).rgb;
      vec3 fl = texture2D(tFlare, uv).rgb;
      vec3 vg = texture2D(tVeil, uv).rgb;
      /* haze lit by the flashes: the light of every bright thing, spread wide, shows in the air in its own
         colour, and more of it the more air there is between the eye and the wall behind */
      vec3 hz = vec3(0.0);
      if (uHazeLit.x > 0.0){
        float d = texture2D(tDepth, uv).x * 2.0 - 1.0;
        float z = 2.0*uHazeLit.z*uHazeLit.w / (uHazeLit.w + uHazeLit.z - d*(uHazeLit.w - uHazeLit.z));
        float k = 1.0 - exp(-pow(z / max(uHazeLit.y, 1.0), 1.2));
        hz = (g*0.6 + h*2.0 + vg*4.0) * (0.3 + 0.7*k) * uHazeLit.x * 1.5;     // some air is always in front of a light
      }
      return c + uPol * (g*uGlow + h*uHal*uHalColor
                       + st*uStreak*uStreakCol + fl + vg*uVeil + hz);
    }
    void main(){
      vec2 p = vUv * 2.0 - 1.0;
      float r = length(p);
      vec2 dir = r > 0.0001 ? p / r : vec2(0.0);
      vec2 off = dir * uChroma * (0.0012 + r * 0.010);
      vec2 uvG = warp(vUv, uDistort);
      vec3 col;
      if (uChroma < 0.001){
        col = combined(uvG);
      } else {
        vec2 uvR = warp(vUv + off, uDistort);
        vec2 uvB = warp(vUv - off, uDistort);
        col = vec3(combined(uvR).r, combined(uvG).g, combined(uvB).b);
      }
      /* feedback: last frame, scaled and spun about the centre, mixed back in */
      if (uFbAmt > 0.001){
        vec2 q = vUv - 0.5;
        float cs = cos(uFbRot), sn = sin(uFbRot);
        q = mat2(cs, -sn, sn, cs) * q / max(uFbZoom, 0.01);
        vec2 fuv = q + 0.5;
        if (!outside(fuv)) col += uFbAmt * (texture2D(tFeed, fuv).rgb - uBg);
      }
      float vig = mix(1.0, smoothstep(1.55, 0.25, r), uVig);
      col = mix(uBg, col, vig);
      gl_FragColor = vec4(col, 1.0);
    }`
});

const copyMat = new THREE.ShaderMaterial({
  uniforms:{tDiffuse:{value:null}},
  vertexShader:QUAD_VS,
  fragmentShader:`
    uniform sampler2D tDiffuse; varying vec2 vUv;
    void main(){ gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb, 1.0); }`
});

/* ping-pong buffers holding the last composited frame, built on demand */
let fbA = null, fbB = null, fbW = 0, fbH = 0;
function ensureFeedback(w, h){
  if (fbA && fbW === w && fbH === h) return;
  if (fbA) fbA.dispose();
  if (fbB) fbB.dispose();
  fbA = new THREE.WebGLRenderTarget(w, h, RT_OPT);
  fbB = new THREE.WebGLRenderTarget(w, h, RT_OPT);
  fbW = w; fbH = h;
}

/* the finished picture handed to the studio: as it is, or only its light */
const outMat = new THREE.ShaderMaterial({
  uniforms:{tDiffuse:{value:null}, uClear:{value:0}},
  vertexShader:QUAD_VS, depthTest:false, depthWrite:false,
  fragmentShader:`
    uniform sampler2D tDiffuse; uniform float uClear; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      if (uClear > 1.5){ float a = 1.0 - min(c.r, min(c.g, c.b)); gl_FragColor = vec4(c - (1.0 - a), a); }
      else if (uClear > 0.5) gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));
      else gl_FragColor = vec4(c, 1.0);
    }`
});
let rtOut = null;

/* the flare layer is added at full strength, so when it is off we clear it once */
let flareDirty = true;
function flareBlank(){
  if (!flareDirty) return;
  renderer.setRenderTarget(rtFl);
  renderer.setClearColor(0x000000, 1);
  renderer.clear();
  renderer.setRenderTarget(null);
  flareDirty = false;
}

/* trail fade quad (drawn into the scene target, not the screen) */
const fadeMat = new THREE.MeshBasicMaterial({color:0x000000, transparent:true,
  opacity:0.4, depthTest:false, depthWrite:false});
const fadeScene = new THREE.Scene();
fadeScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2), fadeMat));

/* ================= shared uniforms ================= */
const STREAKS = CorridorStreaks, STMOVE = STREAKS.motion();         // [studio] the gallery page's own file (loaded by load below)
const U = {
  uTime:{value:0}, uMode:{value:1}, uAmp:{value:0}, uMSpeed:{value:0.6}, uBeat:{value:0},
  uColor:{value:new THREE.Color(0xffffff)}, uBg:{value:new THREE.Color(0x000000)},
  uOpacity:{value:0.5}, uFog:{value:0.0115}, uFall:{value:1},
  uPulseZ:{value:999}, uPulseW:{value:26}, uPulseAmt:{value:0.5},
  uFlRate:{value:1.6}, uFlAmt:{value:0.1}, uFlHold:{value:0.16},
  uFlBright:{value:0.9}, uFlBeat:{value:0}, uBeatT:{value:9},
  uFlMode:{value:0}, uFlWhere:{value:0}, uFlMix:{value:0.25},
  uSweep:{value:-999}, uSweepW:{value:16},
  uFlColA:{value:new THREE.Color(0xffffff)}, uFlColB:{value:new THREE.Color(0xffc48a)},
  uMoveSet:{value:0.3},
  uAtk:{value:0.25}, uDec:{value:0.35}, uStag:{value:0.55}, uBias:{value:0},
  uWallCol0:{value:new THREE.Color(0xffffff)}, uWallCol1:{value:new THREE.Color(0xffffff)},
  uWallCol2:{value:new THREE.Color(0xffffff)}, uWallCol3:{value:new THREE.Color(0xffffff)},
  uWallMix:{value:0}, uSheen:{value:0}, uGloss:{value:0}, uPolar:{value:1},
  uSheenTint:{value:1},
  uDotSpeed:{value:0.35}, uDotSize:{value:2.2}, uDotBright:{value:0.9}, uDotBounce:{value:1},
  uDotVar:{value:0.5}, uDotCol:{value:new THREE.Color(0xffffff)},
  uEStyle:{value:0}, uDash:{value:1.6}, uDotFade:{value:0.35},
  uVxSize:{value:2.4}, uVxBright:{value:0.9},
  uFlEdgeCol:{value:new THREE.Color(0x4de1ff)},
  uLkRate:{value:2.2}, uLkAmt:{value:0.25}, uLkHold:{value:0.12},
  uLkBase:{value:0.1}, uLkBeat:{value:0}, uLkWay:{value:1},
  uLkCol:{value:new THREE.Color(0xffffff)}, uNdSize:{value:1.2},
  uRefl:{value:null}, uWet:{value:new THREE.Vector4(0,0.4,0.3,0)}, uUp:{value:new THREE.Vector3(0,1,0)},
  uUpS:{value:new THREE.Vector2(0,1)}, uRes:{value:new THREE.Vector2(1,1)}, uTravel:{value:0},
  uStTex:{value:null}, uStA:{value:new THREE.Vector4(0,1,1,0)}, uStB:{value:new THREE.Vector4()}, uStHead:{value:new THREE.Vector2(0,40)},
  uStDeep:{value:new THREE.Color()}, uStMain:{value:new THREE.Color()}, uStHot:{value:new THREE.Color()}, uStAlt:{value:new THREE.Color()},
  uStOn:{value:new THREE.Vector4()}, uStBox:{value:new THREE.Vector4(1,1,1,1)}, uStEnd:{value:new THREE.Vector2(-70,1)},
  uStRise:{value:STMOVE.rise}, uStSwell:{value:STMOVE.swell}, uStBand:{value:STMOVE.band}, uStGrow:{value:0}
};

const MOTION = `
attribute float aSeed;
attribute vec3  aAxis;
attribute float aWall;
uniform float uTime, uMode, uAmp, uMSpeed, uBeat, uBeatT, uMoveSet;
uniform float uAtk, uDec, uStag, uBias;
uniform vec3  uWallCol0, uWallCol1, uWallCol2, uWallCol3;
uniform float uWallMix;
float hsh(float x){ return fract(sin(x*127.1)*43758.5453123); }
vec3 tintFor(vec3 base){
  vec3 wc = uWallCol0;
  if (aWall > 2.5) wc = uWallCol3;
  else if (aWall > 1.5) wc = uWallCol2;
  else if (aWall > 0.5) wc = uWallCol1;
  return mix(base, wc, uWallMix);
}
float envAD(float g){                       /* attack ramp, then decay */
  float a = max(uAtk, 0.001), d = max(uDec, 0.001);
  return g < a ? g/a : exp(-(g - a)/d);
}
float ease5(float x){ return x*x*x*(x*(x*6.0 - 15.0) + 10.0); }
vec3 movedBy(vec3 wp, float s, vec3 ax){
  if (uAmp <= 0.0 || uMode < 0.5) return wp;
  float o = 0.0;
  if (uMode < 1.5){
    /* ambient: a block rests, glides to a new place with a soft start and a soft stop, and rests again,
       each at its own pace (it used to swing like a pendulum, never still) */
    float sp = uTime*uMSpeed*(0.25 + 0.3*hsh(s*5.7)) + s*37.0;
    float slot = floor(sp), f = fract(sp);
    float a = hsh(slot*1.37 + s*91.0)*2.0 - 1.0, b = hsh((slot + 1.0)*1.37 + s*91.0)*2.0 - 1.0;
    o = mix(a, b, ease5(clamp((f - 0.3)/0.7, 0.0, 1.0)));
  }
  else if (uMode < 2.5) o = sin(uTime*uMSpeed*1.4 - wp.z*0.055 + s*2.0);
  else if (uMode < 3.5) o = sin(uTime*uMSpeed*2.3 + s*17.0)*0.6 + sin(uTime*uMSpeed*5.9 + s*41.0)*0.4;
  else if (uMode < 4.5) o = (hsh(floor(uBeat) + s*31.0)*2.0 - 1.0)
                            * step(hsh(floor(uBeat)*1.7 + s*23.0), uMoveSet)
                            * envAD(clamp(uBeatT*uMSpeed, 0.0, 1.0));
  else {
    /* relay: a share of the blocks hold the turn, then it passes to another set */
    float sp = uTime*uMSpeed*0.5;
    float slot = floor(sp), f = fract(sp);
    float on = step(hsh(slot*3.71 + s*19.3), uMoveSet);
    float dly = (uMode > 5.5) ? hsh(slot*5.3 + s*11.7)*uStag : 0.0;
    float g = clamp((f - dly)/max(0.0001, 1.0 - dly), 0.0, 1.0);
    o = on * envAD(g) * (hsh(s*7.1 + slot*2.3)*2.0 - 1.0);
  }
  o = mix(o, abs(o)*sign(uBias), abs(uBias));
  return wp + ax*(o*uAmp);
}
vec3 moved(vec3 wp){ return movedBy(wp, aSeed, aAxis); }`;

/* the flash envelope, shared by the faces, the edge flash and the solid fill */
const FLASH_FN = `
    attribute float aFlash;
    uniform float uFlRate, uFlAmt, uFlHold, uFlBeat;
    uniform float uFlMode, uFlWhere, uSweep, uSweepW;
    float flashAt(vec3 wp, out float slot){
      float side = step(0.5, abs(aAxis.x));
      float allow = 1.0;
      if (uFlWhere > 1.5) allow = 1.0 - side;
      else if (uFlWhere > 0.5) allow = side;

      float env = 0.0;
      slot = 0.0;
      if (uFlMode > 1.5){
        slot = floor(uTime * uFlRate * 0.3);
        float d = wp.z - uSweep;
        env = exp(-(d*d) / max(uSweepW*uSweepW, 0.001));
      } else if (uFlBeat > 0.5){
        slot = floor(uBeat);
        float delay = (uFlMode > 0.5) ? aFlash*0.3 : 0.0;
        float tt = uBeatT - delay;
        env = tt < 0.0 ? 0.0 : exp(-tt / max(uFlHold, 0.01));
      } else {
        float phase = (uFlMode > 0.5) ? aFlash : 0.0;
        float sp = uTime * uFlRate - phase;
        slot = floor(sp);
        env = exp(-(fract(sp) / max(uFlRate, 0.0001)) / max(uFlHold, 0.01));
      }
      return step(hsh(slot*13.37 + aFlash*57.3), uFlAmt) * step(0.001, uFlAmt) * env * allow;
    }`;

const EDGE_VS = MOTION + `
  attribute float aLen;
  uniform vec3 uColor;
  varying float vZ; varying float vD; varying vec3 vC; varying float vL;
  void main(){
    vec4 wp = modelMatrix * vec4(position, 1.0);
    wp.xyz = moved(wp.xyz);
    vZ = wp.z;
    vC = tintFor(uColor);
    vL = aLen;
    vec4 mv = viewMatrix * wp;
    vD = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const EDGE_FS = `
  uniform float uOpacity, uFog, uFall, uPulseZ, uPulseW, uPulseAmt;
  uniform float uEStyle, uDash, uTime;
  varying float vZ; varying float vD; varying vec3 vC; varying float vL;
  void main(){
    float f = exp(-pow(max(vD,0.0)*uFog, 2.0));
    f = pow(f, uFall);
    float band = exp(-pow((vZ - uPulseZ)/max(uPulseW, 0.001), 2.0));
    float a = clamp(uOpacity + band*uPulseAmt, 0.0, 1.0) * f;

    if (uEStyle > 0.5){
      float d = max(uDash, 0.05);
      if (uEStyle < 1.5){                      // dashed
        if (fract(vL/d) > 0.55) discard;
      } else if (uEStyle < 2.5){               // dotted
        if (fract(vL/d) > 0.22) discard;
      } else if (uEStyle < 3.5){               // comet: a ramp along each run
        a *= 1.0 - fract(vL/d);
      } else {                                 // runner: a pulse sliding along
        float g = fract(vL/d - uTime*0.5);
        a *= exp(-g*5.0) + 0.06;
      }
    }
    if (a < 0.003) discard;
    gl_FragColor = vec4(vC, a);
  }`;

const lineMat = new THREE.ShaderMaterial({
  uniforms:U, transparent:true, depthWrite:false,
  vertexShader:EDGE_VS, fragmentShader:EDGE_FS
});
/* the subdivision grid reuses the edge shader with its own opacity */
const UW = Object.assign({}, U);
UW.uOpacity  = {value:0.15};
UW.uPulseAmt = {value:0.1};
const wireMat = new THREE.ShaderMaterial({
  uniforms:UW, transparent:true, depthWrite:false,
  vertexShader:EDGE_VS, fragmentShader:EDGE_FS
});

/* solid faces. flat by default; sheen and gloss give them a polished surface,
   and a flashing block carries that highlight in the flash colour. */
const fillMat = new THREE.ShaderMaterial({
  uniforms:U, extensions:{derivatives:true},
  vertexShader: MOTION + FLASH_FN + `
    attribute vec3 aNorm;
    attribute vec3 aCross;             // the place in the cross-section (across, up), and how much of the streaks this face shows
    uniform vec4 uStOn;                // which walls carry light streaks: left, right, floor, ceiling
    varying vec4 vSt;
    uniform vec3 uFlEdgeCol;
    varying vec3 vN; varying vec3 vV; varying vec3 vC; varying vec3 vH;
    varying float vFl; varying vec3 vW; varying float vFloor;
    void main(){
      vec4 wp = modelMatrix * vec4(position, 1.0);
      wp.xyz = moved(wp.xyz);
      vW = wp.xyz; vFloor = (aWall > 1.5 && aWall < 2.5) ? 1.0 : 0.0;
      vSt = vec4(aCross, aWall < 0.5 ? uStOn.x : aWall < 1.5 ? uStOn.y : aWall < 2.5 ? -uStOn.z : -uStOn.w);
      vN = aNorm;
      vV = wp.xyz - cameraPosition;
      vC = tintFor(vec3(1.0));
      vH = tintFor(uFlEdgeCol);
      float slot;
      vFl = flashAt(wp.xyz, slot);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader:`
    uniform vec3 uBg; uniform float uSheen, uGloss, uPolar, uFog, uSheenTint;
    uniform sampler2D uRefl; uniform vec4 uWet; uniform vec3 uUp; uniform vec2 uUpS, uRes; uniform float uTravel, uTime;
    varying vec3 vN; varying vec3 vV; varying vec3 vC; varying vec3 vH;
    varying float vFl; varying vec3 vW; varying float vFloor;
    varying vec4 vSt; uniform vec4 uStBox; uniform vec2 uStEnd;
` + STREAKS.GLSL + `
    float wh(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
      return mix(mix(wh(i), wh(i + vec2(1.0, 0.0)), f.x), mix(wh(i + vec2(0.0, 1.0)), wh(i + vec2(1.0, 1.0)), f.x), f.y); }
    void main(){
      vec3 N = normalize(vN), V = normalize(vV);
      float ndv = abs(dot(N, V));
      float rim = pow(1.0 - ndv, 3.0);
      float gls = pow(ndv, 10.0);
      float fog = exp(-pow(length(vV)*uFog, 2.0));
      float hit = vFl * uSheenTint;
      vec3  col = mix(vC, vH, hit);
      float amt = (rim*uSheen + gls*uGloss) * (1.0 + hit*2.5);
      vec3 outc = uBg + uPolar*col*amt*fog;
      /* wet floor: the hallway seen in the floor's top faces. The mirror picture is the scene drawn once more from
         under the floor; here it is rippled, pulled into streaks up and down, and kept to the puddles. */
      if (uWet.x > 0.0 && vFloor > 0.5 && (abs(dot(N, uUp)) > 0.7 || (uStBox.w > 0.5 && abs(vSt.y + uStBox.y) < 0.03))){       // (or a block's end peeping through a joint, level with the floor)
        vec2 uv = gl_FragCoord.xy / uRes;
        vec2 fp = vec2(vW.x, vW.z - uTravel);
        float pud = mix(1.0, smoothstep(0.38, 0.62, wn(fp*0.07)*0.65 + wn(fp*0.21 + 9.0)*0.35), uWet.w);
        float far = 1.0 / (1.0 + length(vV)*0.04);
        vec2 rip = (vec2(wn(fp*0.8 + uTime*0.45), wn(fp*0.8 + 17.0 - uTime*0.38)) - 0.5) * uWet.z * 0.05 * far;
        vec3 r = vec3(0.0);
        for (int i = 0; i < 7; i++){
          float o = (float(i) - 3.0) * uWet.y * 0.014;
          r += texture2D(uRefl, uv + rip + uUpS*o).rgb;
        }
        r /= 7.0;
        float fr = mix(0.3, 1.0, pow(1.0 - ndv, 2.0));               // a floor mirrors more the flatter you look at it
        outc += (r - uBg) * uWet.x * fr * pud;
      }
      /* light streaks: by height on the side walls, by the distance from the corner on the floor and the ceiling */
      if (vSt.w != 0.0){
        bool sideW = vSt.w > 0.0;
        float y = sideW ? vSt.y : vSt.x;
        float n = sideW ? (vSt.y + uStBox.y)/(uStBox.y + uStBox.z) : 1.0 - abs(vSt.x)/uStBox.x;
        float px = max(fwidth(y), 1e-5);
        float ago = abs(vW.z - uStEnd.x)/60.0*uStB.z;                  // the sound comes from the end wall and runs along
        outc += uPolar*streaks(y, clamp(n, 0.0, 1.0), vW.z - uTravel, ago, px)*(sideW && abs(abs(vSt.x) - uStBox.x) < 0.03 ? 1.0 : vSt.z)*fog;
      }
      gl_FragColor = vec4(outc, 1.0);
    }`,
  side:THREE.DoubleSide,
  polygonOffset:true, polygonOffsetFactor:1.4, polygonOffsetUnits:1.4
});

/* the end wall: stays a set distance ahead. Next to a wall with streaks their lines run on across it; the rest plays the sound as a
   picture, newest at the upright line. Its corners are given in the cross-section, so it bends and leans with the hallway. */
const endU = {uPan:{value:new THREE.Vector4(0.45,4,0.7,1)}, uPanX:{value:new THREE.Vector4()}, uCap:{value:null}, uCapBox:{value:new THREE.Vector4(0,0,1,0)}};
const endMat = new THREE.ShaderMaterial({
  uniforms:Object.assign({}, U, endU), extensions:{derivatives:true}, side:THREE.DoubleSide,
  vertexShader:`
    varying vec2 vP; varying vec3 vW;
    void main(){ vP = position.xy; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
  fragmentShader:`
    uniform vec3 uBg; uniform float uPolar, uFog, uTravel; uniform vec4 uStBox;
    uniform vec4 uPan;                    // where the upright line stands, seconds shown, grain, brightness
    uniform vec4 uPanX;                   // which way is right on the screen, laid out from: 0 left, 1 right, 2 both sides; small print on; time
    uniform sampler2D uCap; uniform vec4 uCapBox;
    varying vec2 vP; varying vec3 vW;
` + STREAKS.GLSL + `
    void main(){
      float y = vP.y, n = (y + uStBox.y)/(uStBox.y + uStBox.z), x = vP.x/uStBox.x;
      vec3 c = vec3(0.0);
      float pyy = max(fwidth(y), 1e-5), pxx = max(fwidth(vP.x), 1e-5);
      if (abs(x) < 1.0 && n > 0.0 && n < 1.0){
        float q = uPanX.y > 1.5 ? 1.0 - abs(x) : uPanX.y > 0.5 ? 0.5 - 0.5*x : 0.5 + 0.5*x;
        float wide = uPanX.y > 1.5 ? uStBox.x : 2.0*uStBox.x;
        float dq = (q - uPan.x)*wide;                                    // from the upright line, in the hallway's measure
        c += uStDeep*0.035;                                              // a lit screen is never quite black
        if (dq < 0.0) c += streaks(y, n, vW.z - uTravel, 0.0, pyy);
        else {
          float m = n/0.88;
          if (m < 1.0){
            float ago = dq/max((1.0 - uPan.x)*wide, 0.01)*uPan.y;
            float v = heard(m, ago);
            // printed in fine specks: each is lit or dark by chance, more of them the louder it is there
            vec2 cell = vec2(ago*90.0, y*22.0), id = vec2(floor(cell.x - uPanX.w*90.0), floor(cell.y));
            float tiny = smoothstep(0.5, 1.4, max(fwidth(y)*22.0, pxx/max((1.0 - uPan.x)*wide, 0.01)*uPan.y*90.0));
            float h = sh(id + 7.0), sp = smoothstep(h - 0.12, h + 0.12, v*1.15)*(0.55 + 0.9*sh(id + 51.0));
            float s = mix(v, mix(sp, v, tiny*0.7)*(0.35 + 0.9*v), uPan.z);
            c += 1.0 - exp(-(uStDeep*s*1.3 + uStMain*smoothstep(0.25, 0.95, s)*1.1 + uStHot*smoothstep(0.7, 1.35, s + 0.35*exp(-n*9.0)*v) + uStAlt*uStB.w*3.0*smoothstep(0.85, 1.1, s))*1.2);
          }
        }
        if (uPan.x > 0.01) c += mix(uStHot, uStAlt, 0.25)*0.75*exp(-pow(dq/max(0.035, pxx*0.7), 2.0))*min(1.0, 0.05/pxx);
        if (uPanX.z > 0.5){
          vec2 t = (vec2(vP.x*uPanX.x, y) - uCapBox.xy)/uCapBox.z*vec2(1.0, 512.0/96.0);
          if (t.x > 0.0 && t.x < 1.0 && t.y > 0.0 && t.y < 1.0) c += uStHot*0.85*texture2D(uCap, t).r;
        }
        c *= uPan.w;
      }
      float fog = exp(-pow(length(vW - cameraPosition)*uFog, 2.0));
      gl_FragColor = vec4(uBg + uPolar*c*fog, 1.0);
    }`
});
const endWall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), endMat);
endWall.visible = false; endWall.frustumCulled = false; scene.add(endWall);
let endSize = '';
const SOUND = STREAKS.sound(), CAPTION = STREAKS.captions();
U.uStTex.value = SOUND.tex; endU.uCap.value = CAPTION.tex;

/* flashing surfaces: whole inner faces, or one cell of the grid at a time */
const FLASH_VS = colExpr => MOTION + FLASH_FN + `
    uniform float uFlMix;
    uniform vec3 uFlColA, uFlColB, uFlEdgeCol;
    varying float vF; varying float vD; varying vec3 vCol;
    void main(){
      vec4 wp = modelMatrix * vec4(position, 1.0);
      wp.xyz = moved(wp.xyz);
      vec4 mv = viewMatrix * wp;
      vD = -mv.z;
      gl_Position = projectionMatrix * mv;
      float slot;
      vF = flashAt(wp.xyz, slot);
      vCol = tintFor(${colExpr});
    }`;
const FLASH_FS = `
    uniform float uFlBright, uFog;
    varying float vF; varying float vD; varying vec3 vCol;
    void main(){
      float f = exp(-pow(max(vD,0.0)*uFog, 2.0));
      float a = vF * uFlBright * f;
      if (a < 0.004) discard;
      gl_FragColor = vec4(vCol, a);
    }`;
const faceMat = new THREE.ShaderMaterial({
  uniforms:U, transparent:true, depthWrite:false, side:THREE.DoubleSide,
  vertexShader:FLASH_VS('hsh(aFlash*91.7 + slot*3.1) < uFlMix ? uFlColB : uFlColA'),
  fragmentShader:FLASH_FS
});
/* the same flash, drawn on the block's edges in its own colour */
const UE = Object.assign({}, U);
UE.uFlBright = {value:1};
const flashEdgeMat = new THREE.ShaderMaterial({
  uniforms:UE, transparent:true, depthWrite:false,
  vertexShader:FLASH_VS('uFlEdgeCol'), fragmentShader:FLASH_FS
});

/* dots running along the edges */
const dotMat = new THREE.ShaderMaterial({
  uniforms:U, transparent:true, depthWrite:false,
  vertexShader: MOTION + `
    attribute vec3 aP1, aP2, aP3;      // with position, the four corners of a circuit
    attribute float aPhase;
    uniform vec3 uDotCol;
    uniform float uDotSpeed, uDotSize, uDotBounce, uDotVar;
    varying float vD; varying vec3 vC; varying float vRel;
    void main(){
      float rel = 1.0 + uDotVar*(aPhase*2.0 - 1.0);
      vRel = rel;
      float spd = uDotSpeed * rel;
      float sp = uTime*spd*0.25 + aPhase*9.17;
      float t = fract(sp);
      if (uDotBounce > 0.5) t = abs(fract(sp*0.5)*2.0 - 1.0);
      t *= 4.0;                                  // four edges, one after the next
      float leg = floor(t), k = fract(t);
      vec3 A, B;
      if (leg < 0.5)      { A = position; B = aP1; }
      else if (leg < 1.5) { A = aP1;      B = aP2; }
      else if (leg < 2.5) { A = aP2;      B = aP3; }
      else                { A = aP3;      B = position; }
      vec3 p = mix(A, B, k);
      vec4 wp = modelMatrix * vec4(p, 1.0);
      wp.xyz = moved(wp.xyz);
      vC = tintFor(uDotCol);
      vec4 mv = viewMatrix * wp;
      vD = -mv.z;
      gl_Position = projectionMatrix * mv;
      gl_PointSize = uDotSize * (260.0 / max(1.0, -mv.z));
    }`,
  fragmentShader:`
    uniform float uDotBright, uFog, uDotFade;
    varying float vD; varying vec3 vC; varying float vRel;
    void main(){
      vec2 q = gl_PointCoord - 0.5;
      float r = dot(q, q);
      if (r > 0.25) discard;
      float f = exp(-pow(max(vD,0.0)*uFog, 2.0));
      // a faster dot covers more ground per frame, so it reads fainter
      float fade = mix(1.0, 1.0/max(0.25, vRel), uDotFade);
      float a = smoothstep(0.25, 0.02, r) * uDotBright * f * fade;
      if (a < 0.004) discard;
      gl_FragColor = vec4(vC, a);
    }`
});

/* a point at every corner of every block */
const vertMat = new THREE.ShaderMaterial({
  uniforms:U, transparent:true, depthWrite:false,
  vertexShader: MOTION + `
    uniform vec3 uColor; uniform float uVxSize;
    varying float vD; varying vec3 vC;
    void main(){
      vec4 wp = modelMatrix * vec4(position, 1.0);
      wp.xyz = moved(wp.xyz);
      vC = tintFor(uColor);
      vec4 mv = viewMatrix * wp;
      vD = -mv.z;
      gl_Position = projectionMatrix * mv;
      gl_PointSize = uVxSize * (260.0 / max(1.0, -mv.z));
    }`,
  fragmentShader:`
    uniform float uVxBright, uFog;
    varying float vD; varying vec3 vC;
    void main(){
      vec2 q = gl_PointCoord - 0.5;
      float r = dot(q, q);
      if (r > 0.25) discard;
      float f = exp(-pow(max(vD,0.0)*uFog, 2.0));
      float a = smoothstep(0.25, 0.03, r) * uVxBright * f;
      if (a < 0.004) discard;
      gl_FragColor = vec4(vC, a);
    }`
});

/* the network: lines joining corners of blocks, and a point at each end.
   aT runs 0..1 along a whole link, so a link can draw itself across or carry a pulse of light. */
const LINK_ENV = `
    attribute float aLink;
    uniform float uLkRate, uLkAmt, uLkHold, uLkBeat;
    float lkLit(out float ts){
      float slot;
      if (uLkBeat > 0.5){ slot = floor(uBeat); ts = uBeatT; }
      else {
        float sp = uTime * uLkRate + hsh(aLink*3.3);      // each group on its own clock: they twinkle, they don't strobe together
        slot = floor(sp);
        ts = fract(sp) / max(uLkRate, 0.0001);
      }
      return step(hsh(slot*7.13 + aLink*53.1), uLkAmt);
    }`;
const linkMat = new THREE.ShaderMaterial({
  uniforms:U, transparent:true, depthWrite:false,
  vertexShader: MOTION + LINK_ENV + `
    attribute float aSeed2; attribute vec3 aAxis2; attribute float aT;
    uniform vec3 uLkCol;
    varying float vLit; varying float vTs; varying float vT; varying float vD; varying vec3 vC;
    void main(){
      vec4 wp = modelMatrix * vec4(position, 1.0);
      // each end rides its own block; the line between them follows both
      vec3 da = movedBy(wp.xyz, aSeed, aAxis) - wp.xyz, db = movedBy(wp.xyz, aSeed2, aAxis2) - wp.xyz;
      wp.xyz += mix(da, db, aT);
      vec4 mv = viewMatrix * wp;
      vD = -mv.z;
      gl_Position = projectionMatrix * mv;
      vLit = lkLit(vTs);
      vT = hsh(aLink*9.1) > 0.5 ? 1.0 - aT : aT;
      vC = tintFor(uLkCol);
    }`,
  fragmentShader:`
    uniform float uFog, uLkHold, uLkBase, uLkWay;
    varying float vLit; varying float vTs; varying float vT; varying float vD; varying vec3 vC;
    void main(){
      float h = max(uLkHold, 0.01), env;
      if (uLkWay < 0.5) env = exp(-vTs / h);                              // flash: all at once, then it fades
      else if (uLkWay < 1.5){                                            // draws across from one end, then fades
        float head = vTs / (h*0.5);
        env = smoothstep(head, head - 0.05, vT) * exp(-max(vTs - h*0.5, 0.0) / h);
      } else {                                                           // a pulse of light runs along it
        float d = vTs / h * 1.25 - vT;
        env = d < 0.0 ? exp(-d*d*900.0) : exp(-d*7.0);
      }
      float f = exp(-pow(max(vD,0.0)*uFog, 2.0));
      float a = min(uLkBase + vLit*env, 1.0) * f;
      if (a < 0.004) discard;
      gl_FragColor = vec4(vC, a);
    }`
});
const nodeMat = new THREE.ShaderMaterial({
  uniforms:U, transparent:true, depthWrite:false,
  vertexShader: MOTION + LINK_ENV + `
    uniform vec3 uLkCol; uniform float uNdSize, uLkBase;
    varying float vA; varying float vD; varying vec3 vC;
    void main(){
      vec4 wp = modelMatrix * vec4(position, 1.0);
      wp.xyz = moved(wp.xyz);
      vec4 mv = viewMatrix * wp;
      vD = -mv.z;
      gl_Position = projectionMatrix * mv;
      float ts, lit = lkLit(ts);
      float glow = lit*exp(-ts / max(uLkHold, 0.01));
      vA = min(1.0, uLkBase*1.5 + glow);
      gl_PointSize = uNdSize * (0.7 + 0.5*glow) * min(90.0 / max(1.0, -mv.z), 6.0);
      vC = tintFor(uLkCol);
    }`,
  fragmentShader:`
    uniform float uFog;
    varying float vA; varying float vD; varying vec3 vC;
    void main(){
      vec2 q = gl_PointCoord - 0.5;
      float r = dot(q, q);
      if (r > 0.25) discard;
      float f = exp(-pow(max(vD,0.0)*uFog, 2.0));
      float a = smoothstep(0.25, 0.03, r) * vA * f;
      if (a < 0.004) discard;
      gl_FragColor = vec4(vC, a);
    }`
});

/* ================= hallway geometry ================= */
const KILL_Z = 12, FAR_Z = -270;
/* Travelling in reverse: the hallway is built just behind the viewer's back, flows past and away, and the camera
   looks back down it. So the stretch that is kept runs the other way. */
const REV   = ()=> P.dir === 1;
const nearZ = ()=> REV() ? 290 : KILL_Z;       // where the hallway is let go (and where a rebuild starts)
const farZ  = ()=> REV() ? -30 : FAR_Z;        // how far ahead it is built

/* ---- the shape of the hallway along its length ----
   Everything below is a pure function of the path coordinate, so all four
   walls agree on the cross-section at any point and can never intersect. */
let travelled = 0;
function shapeAt(z){
  const kb = Math.PI*2 / Math.max(10, P.bendPeriod);
  const kf = Math.PI*2 / Math.max(10, P.flarePeriod);
  return {
    cx : P.bend * Math.sin(z*kb),
    cy : P.rise * Math.sin(z*kb*0.73 + 1.3),
    s  : 1 + P.flare * Math.sin(z*kf),
    rot: P.twist * z * Math.PI / 18000
  };
}
/* cross-section coordinates -> hallway coordinates */
function place(x, y, zLocal, zBase){
  const sh = shapeAt(zLocal + zBase);
  const c = Math.cos(sh.rot), sn = Math.sin(sh.rot);
  const X = x*sh.s, Y = y*sh.s;
  return [X*c - Y*sn + sh.cx, X*sn + Y*c + sh.cy, zLocal];
}

const WALLS = [
  {axis:'x', sign:-1, key:'wallL', lanes:[], verts:[], open:null},
  {axis:'x', sign: 1, key:'wallR', lanes:[], verts:[], open:null},
  {axis:'y', sign:-1, key:'wallF', lanes:[], verts:[], open:null},
  {axis:'y', sign: 1, key:'wallC', lanes:[], verts:[], open:null}
];
/* [studio] each wall is built in stretches of SEG along the path, staggered from wall to wall. A stretch starts from numbers of its own, so
   it is the same whether you flew up to it or jumped there. */
const SEG = 66, LSEG = 44;
WALLS.forEach((w, i) => { w.i = i; w.off = i*16.5; w.segs = new Map(); w.vc = new Map(); });
const kOf = (w, pz) => Math.floor((w.off - pz)/SEG);
const numbersFor = (i, k) => seeded(Math.floor(hash1(P.seed*3.17 + i*17.3 + k*0.731)*4294967296) ^ Math.imul(k + 4096, 2654435761));

function newS(){
  const g = ()=>({P:[],S:[],A:[],W:[]});
  const gf = ()=>{ const x = g(); x.F = []; return x; };   // carries flash timing
  const gl = ()=>{ const x = g(); x.L = []; return x; };   // carries distance along the run
  const f = g(); f.N = []; f.F = []; f.C = [];
  return {fill:f, inn:gl(), bk:gl(), dp:gl(), wr:gl(),
          fc:gf(), cell:gf(), fe:gf(), vx:g(),
          dot:{P:[],P1:[],P2:[],P3:[],S:[],A:[],W:[],Ph:[]}};
}
function geom(g){
  const b = new THREE.BufferGeometry();
  b.setAttribute('position', new THREE.Float32BufferAttribute(g.P, 3));
  b.setAttribute('aSeed',    new THREE.Float32BufferAttribute(g.S, 1));
  b.setAttribute('aAxis',    new THREE.Float32BufferAttribute(g.A, 3));
  b.setAttribute('aWall',    new THREE.Float32BufferAttribute(g.W, 1));
  if (g.N)  b.setAttribute('aNorm',  new THREE.Float32BufferAttribute(g.N, 3));
  if (g.C)  b.setAttribute('aCross', new THREE.Float32BufferAttribute(g.C, 3));
  if (g.P1){
    b.setAttribute('aP1', new THREE.Float32BufferAttribute(g.P1, 3));
    b.setAttribute('aP2', new THREE.Float32BufferAttribute(g.P2, 3));
    b.setAttribute('aP3', new THREE.Float32BufferAttribute(g.P3, 3));
  }
  if (g.F)  b.setAttribute('aFlash', new THREE.Float32BufferAttribute(g.F, 1));
  if (g.L)  b.setAttribute('aLen',   new THREE.Float32BufferAttribute(g.L, 1));
  if (g.Ph) b.setAttribute('aPhase', new THREE.Float32BufferAttribute(g.Ph, 1));
  return b;
}
function laneSpan(w){
  const HW = P.width/2, HH = P.height/2;
  // how much of the side walls' inward reach the floor and ceiling keep clear
  const margin = (P.step + P.moveAmp) * P.corner;
  const bTop = HH*(1 + P.balance), bBot = HH*(1 - P.balance);
  return w.axis === 'x' ? [-bBot, bTop]
                        : [-Math.max(1, HW - margin), Math.max(1, HW - margin)];
}
/* cut the wall into lanes of deliberately uneven height:
   random weights, scaled to the span, then a minimum enforced by taking the
   shortfall back from whichever lanes have height to spare */
function cutLanes(w, pz){
  const sp = laneSpan(w), total = sp[1] - sp[0];
  const minH = Math.min(Math.max(0.2, P.minH), total);
  let n = Math.max(1, Math.round(P.bands + rnd(-P.bandsVar, P.bandsVar)));
  n = Math.max(1, Math.min(n, Math.floor(total / minH) || 1));

  let hs = [];
  for (let i=0;i<n;i++) hs.push(lerp(1, rnd(0.12, 2.2), P.heightVar));
  const sum = hs.reduce((a,b)=>a+b, 0) || 1;
  hs = hs.map(v => v/sum*total);

  for (let k=0;k<4;k++){
    let deficit = 0;
    hs = hs.map(h => { if (h < minH){ deficit += minH - h; return minH; } return h; });
    if (deficit <= 1e-9) break;
    const spare = hs.reduce((a,h)=> a + Math.max(0, h - minH), 0);
    if (spare <= 1e-9) break;
    const take = Math.min(deficit, spare);
    hs = hs.map(h => h - Math.max(0, h - minH)/spare*take);
  }

  w.lanes = [];
  let y = sp[0];
  for (let i=0;i<n;i++){
    const b = (i === n-1) ? sp[1] : y + hs[i];
    w.lanes.push({a:y, b:b, pz:pz});
    y = b;
  }
}
const lanesNear = w => w.lanes.reduce((m,l)=> Math.max(m, l.pz), -Infinity);
const lanesFar  = w => w.lanes.reduce((m,l)=> Math.min(m, l.pz),  Infinity);

/* one block: two parallel quads, plus its edges, grid, flash faces and dots */
function emitBlock(S, Q0, Q1, axis, seed, wi){
  const pv = (g,p,fl)=>{ g.P.push(p[0],p[1],p[2]); g.S.push(seed);
                         g.A.push(axis[0],axis[1],axis[2]); g.W.push(wi);
                         if (g.F) g.F.push(fl === undefined ? seed : fl); };
  const sub = (p,q)=>[p[0]-q[0], p[1]-q[1], p[2]-q[2]];
  const nrm = (A,B,D)=>{
    const u = sub(B,A), v = sub(D,A);
    const n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
    const L = Math.hypot(n[0],n[1],n[2]) || 1;
    return [n[0]/L, n[1]/L, n[2]/L];
  };
  const quad = (A,B,C,D)=>{
    const n = nrm(A,B,D), c = wi < 2 ? 4 : 3;
    const lies = Math.abs(A[c]-B[c]) + Math.abs(A[c]-D[c]) > 1e-4 ? 1 : 0.1;      // a face along which nothing changes would be one flat band of light
    for (const p of [A,B,C, A,C,D]){ pv(S.fill,p); S.fill.N.push(n[0],n[1],n[2]); S.fill.C.push(p[3],p[4],lies); }
  };
  quad(Q0[0],Q0[1],Q0[2],Q0[3]);
  quad(Q1[3],Q1[2],Q1[1],Q1[0]);
  for (let i=0;i<4;i++){ const j=(i+1)%4; quad(Q0[i],Q0[j],Q1[j],Q1[i]); }

  const ed = (g,A,B)=>{
    const d = Math.hypot(B[0]-A[0], B[1]-A[1], B[2]-A[2]);
    pv(g,A); g.L.push(0);
    pv(g,B); g.L.push(d);
  };
  if (P.verts) for (const q of Q0.concat(Q1)) pv(S.vx, q);

  for (let i=0;i<4;i++){
    const j=(i+1)%4;
    ed(S.inn, Q0[i], Q0[j]);
    ed(S.bk,  Q1[i], Q1[j]);
    ed(S.dp,  Q0[i], Q1[i]);
    if (P.flEdges){                      // all twelve edges, not just the front frame
      pv(S.fe, Q0[i]); pv(S.fe, Q0[j]);
      pv(S.fe, Q1[i]); pv(S.fe, Q1[j]);
      pv(S.fe, Q0[i]); pv(S.fe, Q1[i]);
    }
  }

  /* dots run a closed circuit of four edges, turning at every corner.
     Each circuit is one face of the block, so between them the dots cover
     the front frame, the back frame and the depth lines. */
  const drng = seeded(seed*4294967296);          // [studio] its own numbers, so a wall can be laid out without them
  const circuits = [];
  const sides = [];
  for (let i=0;i<4;i++){ const j=(i+1)%4; sides.push([Q0[i], Q0[j], Q1[j], Q1[i]]); }
  if (P.dotMode === 0 || P.dotMode === 2 || P.dotMode === 3) circuits.push(Q0);
  if (P.dotMode === 2) circuits.push(Q1);
  if (P.dotMode !== 0) for (const q of sides) circuits.push(q);
  for (const c of circuits){
    // above 1 the density carries several dots round the same circuit
    let n = Math.min(50, Math.floor(P.dotDensity));
    if (drng() < P.dotDensity - Math.floor(P.dotDensity)) n++;
    for (let d=0; d<n; d++){
      S.dot.P.push (c[0][0],c[0][1],c[0][2]);
      S.dot.P1.push(c[1][0],c[1][1],c[1][2]);
      S.dot.P2.push(c[2][0],c[2][1],c[2][2]);
      S.dot.P3.push(c[3][0],c[3][1],c[3][2]);
      S.dot.S.push(seed);
      S.dot.Ph.push((d/Math.max(1,n) + drng()*0.35/Math.max(1,n)) % 1);
      S.dot.A.push(axis[0],axis[1],axis[2]);
      S.dot.W.push(wi);
    }
  }

  const mixp = (p,q,k)=>[p[0]+(q[0]-p[0])*k, p[1]+(q[1]-p[1])*k, p[2]+(q[2]-p[2])*k];
  const cell = Math.max(0.4, P.wireCell);
  const gq = (A,B,C,D)=>{
    const lu = Math.hypot(...sub(B,A)), lv = Math.hypot(...sub(D,A));
    const nu = clamp(Math.round(lu/cell), 1, 8), nv = clamp(Math.round(lv/cell), 1, 8);
    const pt = (u,v)=> mixp(mixp(A,B,u), mixp(D,C,u), v);
    for (let i=1;i<nu;i++) ed(S.wr, pt(i/nu,0), pt(i/nu,1));
    for (let j=1;j<nv;j++) ed(S.wr, pt(0,j/nv), pt(1,j/nv));
    return [nu, nv, pt];
  };

  // inner face, nudged a hair into the hallway so it never z-fights the fill
  const e = 0.02;
  const F = Q0.map(q => [q[0]-axis[0]*e, q[1]-axis[1]*e, q[2]-axis[2]*e]);
  for (const q of [F[0],F[1],F[2], F[0],F[2],F[3]]) pv(S.fc, q);

  const g0 = gq(F[0],F[1],F[2],F[3]);
  for (let i=0;i<4;i++){ const j=(i+1)%4; gq(Q0[i],Q0[j],Q1[j],Q1[i]); }

  // the same grid again as separate quads, so single cells can flash
  if (!P.flCells) return;
  const nu = g0[0], nv = g0[1], pt = g0[2];
  for (let i=0;i<nu;i++) for (let j=0;j<nv;j++){
    const A = pt(i/nu, j/nv),     B = pt((i+1)/nu, j/nv);
    const C = pt((i+1)/nu,(j+1)/nv), D = pt(i/nu, (j+1)/nv);
    const cs = (seed + i*0.137 + j*0.311) % 1;
    for (const q of [A,B,C, A,C,D]) pv(S.cell, q, cs);
  }
}

/* one block, spanning lanes [i0..i1] of the wall, from pzNear back to pzFar */
function addBlock(w, i0, i1, pzNear, pzFar){
  const o = w.open;
  const a = w.lanes[i0].a + P.gap*0.5, b = w.lanes[i1].b - P.gap*0.5;
  const z0 = (pzNear - o.basePz) - P.gap*0.5;
  const z1 = (pzFar  - o.basePz) + P.gap*0.5;
  if (b - a < 0.15 || z0 - z1 < 0.15) return;
  o.minZ = Math.min(o.minZ, z1);
  emitRegion(w, a, b, z0, z1, 0);
}

/* break a wall region into irregular pieces that still tile it exactly */
function emitRegion(w, a, b, z0, z1, depth){
  const minT = Math.max(0.5, P.minH*0.55), minZ = 2.0;
  const wide = (b - a) > minT*2.2, long = (z0 - z1) > minZ*2.2;
  if (depth < 3 && P.scatter > 0 && rng() < P.scatter && (wide || long)){
    const cutT = wide && (!long || rng() < 0.5);
    if (cutT){
      const m = lerp(a + minT, b - minT, rnd(0.2, 0.8));
      emitRegion(w, a, m, z0, z1, depth+1);
      emitRegion(w, m, b, z0, z1, depth+1);
    } else {
      const m = lerp(z0 - minZ, z1 + minZ, rnd(0.2, 0.8));
      emitRegion(w, a, b, z0, m, depth+1);
      emitRegion(w, a, b, m, z1, depth+1);
    }
    return;
  }
  emitPiece(w, a, b, z0, z1);
}

function emitPiece(w, a, b, z0, z1){
  const o = w.open;
  const isX = w.axis === 'x', s = w.sign;
  const HW = P.width/2, HH = P.height/2;
  const base = isX ? HW : (s > 0 ? HH*(1 + P.balance) : HH*(1 - P.balance));

  const protr = rng() < P.stepChance ? rnd(0, P.step) : 0;
  const out   = P.thickness * (0.5 + rng());
  const ci = s*(base - protr), co = s*(base + out);

  const shm = shapeAt((z0+z1)*0.5 + o.basePz);
  const cc = Math.cos(shm.rot), ss = Math.sin(shm.rot);
  const axis = isX ? [s*cc*shm.s, s*ss*shm.s, 0] : [-s*ss*shm.s, s*cc*shm.s, 0];
  const seed = rng();
  const wi = WALLS.indexOf(w);

  const pl = (u,v,z)=>{ const q = place(u, v, z, o.basePz); q.push(u, v); return q; };      // it keeps its place in the cross-section too
  let Q0, Q1;
  if (isX){
    Q0 = [pl(ci,a,z0), pl(ci,b,z0), pl(ci,b,z1), pl(ci,a,z1)];
    Q1 = [pl(co,a,z0), pl(co,b,z0), pl(co,b,z1), pl(co,a,z1)];
  } else {
    Q0 = [pl(a,ci,z0), pl(b,ci,z0), pl(b,ci,z1), pl(a,ci,z1)];
    Q1 = [pl(a,co,z0), pl(b,co,z0), pl(b,co,z1), pl(a,co,z1)];
  }
  if (o.S) emitBlock(o.S, Q0, Q1, axis, seed, wi);

  const pzN = z0 + o.basePz, pzF = z1 + o.basePz;
  const rec = (u,v,pz)=>{ const q = place(u, v, 0, pz);
    w.verts.push({u, v, pz, x:q[0], y:q[1], seed, ax:axis, wi, id:w.id + w.verts.length}); };
  if (isX){ rec(ci,a,pzN); rec(ci,b,pzN); rec(ci,b,pzF); rec(ci,a,pzF); }
  else    { rec(a,ci,pzN); rec(b,ci,pzN); rec(b,ci,pzF); rec(a,ci,pzF); }
}

function closeChunk(w, o){
  if (!o.S.fill.P.length) return null;
  const S = o.S;
  const gFill = geom(S.fill), gIn = geom(S.inn), gBk = geom(S.bk), gDp = geom(S.dp);
  const gFc = geom(S.fc), gWr = geom(S.wr), gCl = geom(S.cell), gDt = geom(S.dot);
  const gFe = geom(S.fe), gVx = geom(S.vx);
  const group = new THREE.Group();
  const mIn = new THREE.LineSegments(gIn, lineMat);
  const mBk = new THREE.LineSegments(gBk, lineMat);
  const mDp = new THREE.LineSegments(gDp, lineMat);
  const mWr = new THREE.LineSegments(gWr, wireMat);
  const mFc = new THREE.Mesh(gFc, faceMat);
  const mCl = new THREE.Mesh(gCl, faceMat);
  const mDt = new THREE.Points(gDt, dotMat);
  const mFe = new THREE.LineSegments(gFe, flashEdgeMat);
  const mVx = new THREE.Points(gVx, vertMat);
  group.add(new THREE.Mesh(gFill, fillMat), mIn, mBk, mDp, mFc, mCl, mWr, mDt, mFe, mVx);
    scene.add(group);
  return {group, basePz:o.basePz,
                 geos:[gFill,gIn,gBk,gDp,gFc,gWr,gCl,gDt,gFe,gVx],
                 edges:{f:mIn, b:mBk, d:mDp, w:mWr, fc:mFc, cl:mCl, dt:mDt, fe:mFe, vx:mVx}};
}

/* one generation step: a row across every lane, or a single staggered block */
function stepWall(w, E){                // [studio] E: where this stretch ends; every lane stops there
  const stop = z => z < E + 1.5 ? E : z;
  const depth = ()=> Math.max(1.5, P.blockLen * (1 + rnd(-P.lenVar, P.lenVar)));

  if (!P.organic){
    const pz = lanesNear(w), d = pz - stop(pz - depth());
    cutLanes(w, pz);
    if (rng() >= P.openings){
      for (let i=0;i<w.lanes.length;i++){
        if (rng() < P.splitChance){
          const m = pz - d*rnd(0.3, 0.7);
          addBlock(w, i, i, pz, m); addBlock(w, i, i, m, pz - d);
        } else addBlock(w, i, i, pz, pz - d);
      }
    }
    for (const l of w.lanes) l.pz = pz - d;
    return;
  }

  // when every lane meets on one plane, the whole wall can be re-cut for free
  if (P.recut > 0 && w.lanes.length > 0){
    const p0 = w.lanes[0].pz;
    let flush = true;
    for (const l of w.lanes) if (Math.abs(l.pz - p0) > 1e-6){ flush = false; break; }
    if (flush && rng() < P.recut) cutLanes(w, p0);
  }

  // extend whichever lane is furthest forward, on its own
  let i0 = 0, best = -Infinity;
  for (let i=0;i<w.lanes.length;i++){
    const v = w.lanes[i].pz + rng()*0.001;
    if (v > best){ best = v; i0 = i; }
  }
  const pz = w.lanes[i0].pz;
  let i1 = i0;
  while (i1 + 1 < w.lanes.length && Math.abs(w.lanes[i1+1].pz - pz) < 1e-6
         && rng() < P.merge) i1++;
  while (i0 - 1 >= 0 && Math.abs(w.lanes[i0-1].pz - pz) < 1e-6
         && rng() < P.merge) i0--;

  const end = stop(pz - depth());
  if (rng() >= P.openings) addBlock(w, i0, i1, pz, end);
  for (let i=i0;i<=i1;i++) w.lanes[i].pz = end;

  // draw a neighbouring lane down to the same back plane so lanes re-align
  for (const j of [i0-1, i1+1]){
    if (j < 0 || j >= w.lanes.length) continue;
    if (w.lanes[j].pz <= end + 1.0) continue;
    if (rng() > P.merge*0.9 + 0.15) continue;
    if (rng() >= P.openings) addBlock(w, j, j, w.lanes[j].pz, end);
    w.lanes[j].pz = end;
  }

  if (w.lanes.length > 1 && P.seamDrift > 0 && rng() < 0.4){
    const k = Math.floor(rnd(0, w.lanes.length-1));
    if (Math.abs(w.lanes[k].pz - w.lanes[k+1].pz) < 1e-6){
      const lo = w.lanes[k].a, hi = w.lanes[k+1].b, minW = Math.max(0.2, P.minH);
      if (hi - lo > minW*2.2){
        const nb = clamp(w.lanes[k].b + rnd(-P.seamDrift, P.seamDrift), lo + minW, hi - minW);
        w.lanes[k].b = nb; w.lanes[k+1].a = nb;
      }
    }
  }
}

/* one stretch of a wall; with geo = false only where its corners are (for the links) */
function genSeg(w, k, geo){
  const keep = rng, start = w.off - k*SEG;
  rng = numbersFor(w.i, k);
  w.verts = []; w.id = w.i + '.' + k + '.'; w.open = {basePz:start, S:geo ? newS() : null, minZ:0};
  cutLanes(w, start);
  let guard = 0;
  while (lanesNear(w) > start - SEG + 1e-6 && guard++ < 2000) stepWall(w, start - SEG);
  w.vc.set(k, w.verts);
  const c = geo ? closeChunk(w, w.open) : null;
  w.open = null; rng = keep;
  return c;
}
const vertsOf = (w, k) => w.vc.get(k) || (genSeg(w, k, false), w.vc.get(k));

/* ---- the network: corners of blocks joined to their nearest neighbours ---- */
/* pick a corner near this depth, chosen at random from the nearest handful so
   consecutive links don't keep landing on the same geometry */
function pickVert(w, pz){
  const cands = [];
  for (let k = kOf(w, pz + 34); k <= kOf(w, pz - 34); k++) for (const v of vertsOf(w, k)){
    const d = Math.abs(v.pz - pz);
    if (d < 34) cands.push([d, v]);
  }
  if (!cands.length) return null;
  cands.sort((a,b)=> a[0] - b[0]);
  return cands[Math.floor(rng() * Math.min(cands.length, 6))][1];
}
/* every corner of a wall within reach of A (not on A's own block), with its distance */
function vertsNear(w, A, reach, out){
  for (let k = kOf(w, A.pz + reach); k <= kOf(w, A.pz - reach); k++) for (const B of vertsOf(w, k)){
    if (B.seed === A.seed) continue;
    const dz = B.pz - A.pz;
    if (dz > reach || dz < -reach) continue;
    const d = Math.hypot(B.x - A.x, B.y - A.y, dz);
    if (d >= reach*0.3 && d <= reach) out.push([d, B]);       // nothing shorter than a third of the reach: stubs don't read as a web
  }
}
/* the way from A to B in cross-section coordinates: straight, by right angles, or hanging like a cable */
function linkPath(A, B){
  const a = [A.u, A.v, A.pz], b = [B.u, B.v, B.pz];
  if (P.netStyle === 1){
    const order = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]][Math.floor(rng()*6)];
    const pts = [a.slice()], c = a.slice();
    for (const ax of order){ if (Math.abs(b[ax] - c[ax]) < 0.05){ c[ax] = b[ax]; continue; } c[ax] = b[ax]; pts.push(c.slice()); }
    if (pts.length < 2) pts.push(b);
    return pts;
  }
  if (P.netStyle === 2 && P.netSag > 0.01){
    const len = Math.hypot(b[0]-a[0], b[1]-a[1], b[2]-a[2]);
    const c = [(a[0]+b[0])/2, (a[1]+b[1])/2 - len*0.45*P.netSag, (a[2]+b[2])/2], pts = [];
    for (let i = 0; i <= 12; i++){
      const t = i/12, u = 1 - t;
      pts.push([u*u*a[0] + 2*u*t*c[0] + t*t*b[0], u*u*a[1] + 2*u*t*c[1] + t*t*b[1], u*u*a[2] + 2*u*t*c[2] + t*t*b[2]]);
    }
    return pts;
  }
  return [a, b];
}
function addLink(o, pz){
  const live = WALLS.filter(w => P[w.key]);
  if (!live.length) return;
  const opp = w => WALLS[WALLS.indexOf(w) ^ 1];
  let from, to;
  if (P.linkPair === 0)      { from = WALLS[rng() < 0.5 ? 0 : 1]; to = [opp(from)]; }
  else if (P.linkPair === 1) { from = WALLS[rng() < 0.5 ? 2 : 3]; to = [opp(from)]; }
  else {
    from = live[Math.floor(rng()*live.length)];
    to = P.linkPair === 2 ? [opp(from)] : P.linkPair === 4 ? [from] : live.filter(w => w !== from);
  }
  if (live.indexOf(from) < 0) return;
  const A = pickVert(from, pz);
  if (!A) return;
  const cands = [];
  for (const w of to) if (P[w.key]) vertsNear(w, A, P.netReach, cands);
  if (!cands.length) return;
  cands.sort((x,y)=> x[0] - y[0]);

  // some links share a flash group, so they fire together
  const k = (o.lastK !== undefined && rng() < 0.4) ? o.lastK : rng();
  o.lastK = k;
  const want = Math.max(1, Math.round(P.netK));
  let next = 0;
  for (let n = 0; n < want && cands.length; n++){
    // the nearest ones first; Loose lets it reach for any corner within reach instead
    const i = rng() < P.netLoose ? Math.floor(rng()*cands.length) : Math.min(next++, cands.length - 1);
    const B = cands[i][1];
    const key = A.id < B.id ? A.id + '|' + B.id : B.id + '|' + A.id;
    if (o.seen.has(key)) continue;
    o.seen.add(key);
    const pts = linkPath(A, B).map(q => place(q[0], q[1], q[2] - o.basePz, o.basePz));
    let total = 0; const at = [0];
    for (let j = 1; j < pts.length; j++){
      total += Math.hypot(pts[j][0]-pts[j-1][0], pts[j][1]-pts[j-1][1], pts[j][2]-pts[j-1][2]);
      at.push(total);
    }
    if (total < 1) continue;
    const put = (j)=>{
      const q = pts[j];
      o.P.push(q[0], q[1], q[2]);
      o.D.push(A.seed); o.A.push(A.ax[0], A.ax[1], A.ax[2]);
      o.D2.push(B.seed); o.A2.push(B.ax[0], B.ax[1], B.ax[2]);
      o.W.push(A.wi); o.K.push(k); o.T.push(at[j]/total);
      o.minZ = Math.min(o.minZ, q[2]);
    };
    for (let j = 1; j < pts.length; j++){ put(j-1); put(j); }
    for (const [v, q] of [[A, pts[0]], [B, pts[pts.length-1]]]){
      o.nP.push(q[0], q[1], q[2]); o.nD.push(v.seed);
      o.nA.push(v.ax[0], v.ax[1], v.ax[2]); o.nW.push(v.wi); o.nK.push(k);
    }
  }
}
function closeLinkChunk(o){
  if (!o.P.length) return null;
  const F = (a, n)=> new THREE.Float32BufferAttribute(a, n);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', F(o.P, 3));
  g.setAttribute('aSeed',  F(o.D, 1));  g.setAttribute('aAxis',  F(o.A, 3));
  g.setAttribute('aSeed2', F(o.D2, 1)); g.setAttribute('aAxis2', F(o.A2, 3));
  g.setAttribute('aWall',  F(o.W, 1));  g.setAttribute('aLink',  F(o.K, 1));
  g.setAttribute('aT',     F(o.T, 1));
  const gn = new THREE.BufferGeometry();
  gn.setAttribute('position', F(o.nP, 3));
  gn.setAttribute('aSeed', F(o.nD, 1)); gn.setAttribute('aAxis', F(o.nA, 3));
  gn.setAttribute('aWall', F(o.nW, 1)); gn.setAttribute('aLink', F(o.nK, 1));
  const group = new THREE.Group(), nodes = new THREE.Points(gn, nodeMat);
  nodes.visible = P.netNodes > 0.05; nodes.frustumCulled = false;
  const lines = new THREE.LineSegments(g, linkMat); lines.frustumCulled = false;
  group.add(lines, nodes);
  return {group, nodes, basePz:o.basePz, geos:[g, gn]};
}
function genLinks(k){
  const o = {basePz:-k*LSEG, P:[], D:[], A:[], D2:[], A2:[], W:[], K:[], T:[], nP:[], nD:[], nA:[], nW:[], nK:[], seen:new Set(), minZ:0};
  rng = numbersFor(9, k);
  const gap = Math.max(1.5, 9 / Math.max(0.05, P.linkDensity));
  let pz = o.basePz;
  for (let n = 0; n < 200; n++){
    pz -= gap * (rng() < 0.28 ? rnd(0.04, 0.22) : rnd(0.5, 2.1));
    if (pz < o.basePz - LSEG) break;
    addLink(o, pz);
  }
  return closeLinkChunk(o);
}

/* ---- lifecycle: keep the stretches between just behind the camera and the far end ---- */
const LINKS = new Map();
function dropChunk(c){ if (!c) return; scene.remove(c.group); c.geos.forEach(g=>g.dispose()); }
function span(map, k0, k1, make){
  for (const [k, c] of map) if (k < k0 || k > k1){ dropChunk(c); map.delete(k); }
  for (let k = k0; k <= k1; k++) if (!map.has(k)){ const c = make(k); map.set(k, c); if (c){ c.group.frustumCulled = false; scene.add(c.group); } }
  for (const c of map.values()) if (c) c.group.position.z = c.basePz + travelled;
}
function clearAll(){
  for (const m of [LINKS, ...WALLS.map(w => w.segs)]){ m.forEach(dropChunk); m.clear(); }
  for (const w of WALLS) w.vc.clear();
}
let built = '';
function hallway(){
  const key = HEAVY.map(k => P[k]).join();
  if (key !== built){ clearAll(); built = key; }
  const near = nearZ() - travelled, far = farZ() - 24 - travelled;
  for (const w of WALLS){
    if (P[w.key]) span(w.segs, kOf(w, near), kOf(w, far), k => genSeg(w, k, true)); else span(w.segs, 1, 0);
    for (const k of w.vc.keys()) if (k < kOf(w, near) - 3 || k > kOf(w, far) + 3) w.vc.delete(k);
    for (const c of w.segs.values()) if (c){
      const e = c.edges;
      e.f.visible = !!P.eFrame; e.b.visible = !!P.eBack; e.d.visible = !!P.eDepth; e.w.visible = !!P.wire;
      e.fc.visible = !P.flCells; e.cl.visible = !!P.flCells; e.dt.visible = !!P.dots; e.fe.visible = !!P.flEdges; e.vx.visible = !!P.verts;
    }
  }
  const more = Math.ceil(P.netReach/LSEG);                  // a line can reach into view from a stretch that is not
  const a = Math.floor(-near/LSEG) - more, b = Math.floor(-(farZ() - travelled)/LSEG) + (REV() ? more : 0);
  if (P.links) span(LINKS, a, b, genLinks); else span(LINKS, 1, 0);
  for (const c of LINKS.values()) if (c) c.nodes.visible = P.netNodes > 0.05;
}

/* ================= sound and beat ================= */
const S = {};
let t = 0, unit = 1, tempo = 120, hitWas = null, push = 0;
const BANDS = [null, null, null, 'kick', 'snare', 'hat'];
const sound = ()=>{ const s = window.Confluence && window.Confluence.sound; return s && s.on && s.on() ? s : null; };
function rest(){
  Object.assign(S, {bass:0, low:0, mid:0, high:0, energy:0, flash:0, boost:0, roll:0, rollVel:0, spin:0, lastBeat:-9, beats:0, fov:P.fov, pulseZ:999, travel:P.speed, slot:null});
}
rest();
function beat(at, n){
  S.lastBeat = at; S.beats = n; S.flash = 1;
  S.boost += P.beatSurge * (1 + S.bass);
  S.rollVel += hash1(n*1.7 + 0.3) - 0.5;
  S.pulseZ = FAR_Z + 30;
}
/* everything that adds up over time, one step of dt on: at time tt, beat bb. live: listen to the sound that plays now */
function stepState(dt, tt, bb, live){
  const snd = live && sound(), n60 = dt*60, ease = k => 1 - Math.pow(1 - k, n60), G = P.sens;
  let b, l, m, h, slow = 0.2;
  if (snd){
    b = clamp(snd.level('bass')*G,0,1); m = clamp(snd.level('mid')*G,0,1); h = clamp(snd.level('high')*G,0,1); l = (b+m)/2; slow = 0.35;
  } else {
    const ph = bb - Math.floor(bb);                       // no sound: a quiet pulse on the tempo
    b = Math.pow(1-ph, 3.2)*0.85*G;
    l = (0.30 + 0.16*Math.sin(tt*0.9))*G;
    m = (0.26 + 0.12*Math.sin(tt*1.7+1.1))*G;
    h = (0.18 + 0.10*Math.sin(tt*2.6+2.3))*G;
  }
  S.bass = lerp(S.bass, b, ease(0.42)); S.low = lerp(S.low, l, ease(slow)); S.mid = lerp(S.mid, m, ease(slow)); S.high = lerp(S.high, h, ease(slow));
  S.energy = clamp(S.bass*0.45 + S.low*0.3 + S.mid*0.2 + S.high*0.15, 0, 1);

  const from = P.beatFrom || (sound() ? 3 : 1);
  if (from < 3){
    const len = from === 2 ? 4 : 1, slot = Math.floor(bb/len + 1e-4);
    if (S.slot !== null && slot !== S.slot) beat(tt - Math.max(0, bb - slot*len)*60/tempo, slot);
    S.slot = slot;
  } else if (live && window.Confluence.sound){
    const n = window.Confluence.sound.hits()[BANDS[from]];
    if (hitWas !== null && n > hitWas) beat(tt, Math.floor(tt*20));
    hitWas = n;
  }
  if (live && push){ beat(tt, Math.floor(tt*20)); push = 0; }
  S.flash = Math.max(0, S.flash - dt*3.2);
  S.boost *= Math.pow(0.16, dt);
  S.travel = P.speed + S.energy*P.audioSpeed + S.boost;
  S.pulseZ += (S.travel*1.4 + 130) * dt;
  if (S.pulseZ > 60) S.pulseZ = 999;
  S.rollVel += (-S.roll*2.4 - S.rollVel*2.0)*dt;
  S.roll += S.rollVel*dt;
  S.spin += P.rollSpeed*dt;                                  // the constant roll, added up
  S.fov = lerp(S.fov, P.fov + S.bass*P.fovPulse, 1-Math.pow(0.01, dt));
}
/* the speed the tempo's pulse adds on average, so a jump lands about where playing would have come to */
let avg = 0, avgKey = '';
function pace(){
  if (sound()) return P.speed;
  const key = [P.speed, P.audioSpeed, P.beatSurge, P.sens, P.beatFrom, tempo].join();
  if (key !== avgKey){
    avgKey = key; rest(); let sum = 0;
    for (let i = 0; i < 480; i++){ stepState(1/60, i/60, i/60*tempo/60, false); if (i >= 240) sum += S.travel; }
    avg = sum/240;
  }
  return avg;
}

/* ================= light streaks and the end wall ================= */
const ST_WALLS = [[0,0,0,0],[1,0,0,0],[0,1,0,0],[1,1,0,0],[0,0,1,1],[1,1,0,1],[1,1,1,1]];
const mmss = s => { s = Math.max(0, Math.floor(s)); return String(Math.floor(s/60)).padStart(2,'0') + ':' + String(s%60).padStart(2,'0'); };
let stFlow = 0, stBeat = 0, stHead = 0, stHeadAt = 0, ears = null, bytes = null;
/* the song as streaks.js wants it: known by its name and length */
const song = ()=>{ const C = window.Confluence && window.Confluence.sound, b = C && C.buffer && C.buffer(); return b ? {name:C.name + '|' + b.length, buffer:()=> b, label:C.name, dur:b.duration} : null; };
const usesSound = ()=> !!(P.stWhere || P.endOn);
function streakSource(b){
  const s = song(), o = {pos:null, live:null, beat:b, bps:tempo/60, name:'Corridor', dur:0}, C = window.Confluence && window.Confluence.sound;
  SOUND.look(s);
  if (s){ o.pos = t; o.name = String(s.label || 'Sound').replace(/\.[a-z0-9]+$/i, ''); o.dur = s.dur; return o; }
  ears = C && C.ears ? C.ears() : null;
  if (ears){
    if (!bytes || bytes.length !== ears.frequencyBinCount) bytes = new Uint8Array(ears.frequencyBinCount);
    ears.getByteFrequencyData(bytes);
    const nyq = ears.context.sampleRate/2, n = bytes.length;
    o.live = hz => { const x = hz/nyq*n, i = Math.min(n-2, Math.floor(x)), g = x-i; return Math.pow((bytes[i]*(1-g) + bytes[i+1]*g)/255, 2.2)*1.5*P.sens; };
  }
  return o;
}
/* the picture of the sound up to now; frames drawn just before it (after a jump) only look a little further back in it */
function streakSound(b){ if (usesSound()){ stHead = SOUND.step(t, streakSource(b)); stHeadAt = t; } }
/* how far the lines have come by beat b, in seconds: evenly, or in a push on every beat (the push summed exactly, so any moment repeats) */
const pushed = b => { const i = Math.floor(b); return (i*(1 - Math.exp(-4)) + 1 - Math.exp(-(b - i)*4))/4; };
const MEAN = 2.8*(1 - Math.exp(-4))/4;
/* dt null: be where t and b say, from the start */
function streakStep(dt, b){
  const heard = !!sound(), sec = 60/tempo, jump = dt === null;
  let go;
  if (jump){ STMOVE.reset(); stFlow = t*P.stFlow*0.35; go = heard ? t*(1 - P.stPush + P.stPush*MEAN) : (b*(1 - P.stPush) + P.stPush*2.8*pushed(b))*sec; }
  else { stFlow += dt*P.stFlow*0.35; go = heard ? dt*(1 - P.stPush + P.stPush*2.8*S.flash) : ((b - stBeat)*(1 - P.stPush) + P.stPush*2.8*(pushed(b) - pushed(stBeat)))*sec; }
  stBeat = b;
  STMOVE.step(0, {go, rise:P.stRise, uneven:P.stUneven, push:P.stPush, fine:P.stFine, swell:P.stSwell, grow:P.stGrow, growSpeed:P.stGrowSp, tall:P.stGrowTall});
}
function streakFrame(){
  const dir = REV() ? -1 : 1, on = ST_WALLS[P.stWhere] || ST_WALLS[0], end = !!P.endOn;
  U.uStOn.value.set(on[0], on[1], on[2], on[3]);
  endWall.visible = end;
  const HW = P.width/2, bBot = P.height/2*(1 - P.balance), bTop = P.height/2*(1 + P.balance);
  U.uStBox.value.set(HW, bBot, bTop, fillMat.polygonOffset ? 0 : 1);
  if (!P.stWhere && !end) return;
  U.uStGrow.value = P.stGrow;
  U.uStHead.value.set(stHead + (t - stHeadAt)*SOUND.RATE, SOUND.RATE);
  U.uStA.value.set(P.stAmt*(1 + P.stBeat*(S.flash - 0.2)), P.stFine, P.stWidth, P.stRun);
  U.uStB.value.set(stFlow, P.stSound, P.stLag, P.stAltS);
  U.uStDeep.value.set(P.stDeep); U.uStMain.value.set(P.stMain); U.uStHot.value.set(P.stHot); U.uStAlt.value.set(P.stAlt);
  const ez = -P.endDist*dir;
  U.uStEnd.value.set(end ? ez : -150*dir, 1);
  if (!end) return;
  const key = [HW, bBot, bTop, P.thickness].join();
  if (key !== endSize){ endSize = key; const m = P.thickness*1.6 + 2, a = endWall.geometry.attributes.position;
    [[-HW-m, bTop+m],[HW+m, bTop+m],[-HW-m, -bBot-m],[HW+m, -bBot-m]].forEach((q, i)=> a.setXYZ(i, q[0], q[1], 0)); a.needsUpdate = true; }
  const sh = shapeAt(ez - travelled);
  endWall.position.set(sh.cx, sh.cy, ez); endWall.rotation.set(0, 0, sh.rot); endWall.scale.set(sh.s, sh.s, 1);
  const both = on[0] === on[1] && P.stWhere;
  endU.uPan.value.set(P.endSplit, P.endSecs, P.endGrain, P.endBright);
  endU.uPanX.value.set(dir, both ? 2 : on[1] ? 1 : 0, P.endText, t % 512);
  const wide = Math.min(P.height*0.42, HW*0.7);
  endU.uCapBox.value.set(-HW + P.height*0.035, bTop - P.height*0.035 - wide*96/512, wide, 0);
  const s = song();
  if (P.endText) CAPTION.set(s ? String(s.label || 'Sound').replace(/\.[a-z0-9]+$/i, '') : 'Corridor', s ? mmss(t) + '/' + mmss(s.dur) : mmss(t) + '  ' + Math.round(tempo) + ' bpm');
}

/* ================= one frame ================= */
function camAndUniforms(){
  /* camera */
  const HW = P.width/2, HH = P.height/2, margin = P.step + P.moveAmp;
  const dir = REV() ? -1 : 1;                  // in reverse the camera looks back down the hallway
  const camSh   = shapeAt(-travelled);
  const aheadSh = shapeAt(-travelled - 26*dir);
  const sc = Math.max(0.2, camSh.s);
  const swayX = Math.min(P.sway, Math.max(0, HW*sc - margin - 1.5));
  const swayY = Math.min(P.sway*0.5, Math.max(0, HH*sc - margin - 1.2));

  // eye point in cross-section coordinates, then carried onto the path
  const ax = P.aside*Math.max(0, HW - margin - 1);             // standing nearer one wall, still looking straight ahead
  const ex = ax + Math.sin(t*0.31)*swayX*0.8 + Math.sin(t*0.13)*swayX*0.4;
  const ey = HH*P.balance + P.eye*Math.max(0, HH - margin - 1) + Math.cos(t*0.24)*swayY;
  const cc = Math.cos(camSh.rot), ss = Math.sin(camSh.rot);
  const wx = ex*camSh.s*cc - ey*camSh.s*ss + camSh.cx;
  const wy = ex*camSh.s*ss + ey*camSh.s*cc + camSh.cy;
  camera.position.set(lerp(ex, wx, P.follow), lerp(ey, wy, P.follow), 0);

  const tc = Math.cos(aheadSh.rot), ts = Math.sin(aheadSh.rot);
  const ty0 = HH*P.balance;
  const tx = ax*aheadSh.s*tc - ty0*aheadSh.s*ts + aheadSh.cx;
  const ty = ax*aheadSh.s*ts + ty0*aheadSh.s*tc + aheadSh.cy;
  camera.up.set(0,1,0);
  camera.lookAt(lerp(ax, tx, P.follow), lerp(ty0, ty, P.follow), -26*dir);
  camera.rotateY(Math.sin(t*0.19)*0.05);
  camera.rotateX(Math.sin(t*0.27)*0.025);
  camera.rotateZ(S.roll*P.roll + Math.sin(t*0.12)*P.roll*0.28 + S.spin*Math.PI/180 + dir*P.follow*camSh.rot);
  camera.fov = lens(S.fov, lastH, Math.min(lastH, lastW * 9 / 16)); camera.updateProjectionMatrix();

  /* uniforms */
  const dark = !P.invert;
  U.uTime.value = t;
  U.uMode.value = P.moveMode;
  U.uAmp.value = P.moveAmp;
  U.uMSpeed.value = P.moveSpeed;
  U.uMoveSet.value = P.moveSet;
  U.uBeat.value = S.beats;
  U.uBeatT.value = t - S.lastBeat;
  U.uFog.value = P.fog;
  U.uFall.value = P.edgeFall;
  U.uOpacity.value = clamp(P.edge + S.energy*P.edgeAudio + S.flash*P.flash, 0, 1);
  U.uPulseZ.value = S.pulseZ*dir;
  U.uPulseW.value = P.pulseW;
  U.uPulseAmt.value = P.pulse;
  U.uFlRate.value = P.flRate;
  U.uFlAmt.value = P.flAmt;
  U.uFlHold.value = P.flHold;
  U.uFlBright.value = P.flBright;
  U.uFlBeat.value = P.flBeat;
  const shim = 1 - P.shimmer + P.shimmer*Math.sin(t*1.9);
  U.uOpacity.value = clamp(U.uOpacity.value*shim, 0.01, 1);
  const L = dark ? 0.5 + 0.5*(1-P.edgeSat) : 0.5*P.edgeSat;
  U.uColor.value.setHSL(P.edgeHue, P.edgeSat, clamp(L, 0, 1));
  U.uBg.value.setHex(dark ? 0x000000 : 0xffffff);

  U.uFlMode.value  = P.flMode;
  U.uFlWhere.value = P.flWhere;
  U.uFlMix.value   = P.flMix;
  U.uSweepW.value  = P.flWidth;
  const sweep = (t * P.flRate * 0.3) % 1;
  U.uSweep.value = dir * ((P.flMode === 3) ? lerp(FAR_Z, KILL_Z, sweep) : lerp(KILL_Z, FAR_Z, sweep));
  U.uFlColA.value.set(P.flCol1);
  U.uFlColB.value.set(P.flCol2);
  U.uWallCol0.value.set(P.colL); U.uWallCol1.value.set(P.colR);
  U.uWallCol2.value.set(P.colF); U.uWallCol3.value.set(P.colC);
  U.uWallMix.value = P.wallMix;
  U.uSheen.value = P.sheen; U.uGloss.value = P.gloss;
  U.uSheenTint.value = P.sheenTint;
  U.uPolar.value = dark ? 1 : -1;
  U.uAtk.value = P.moveAtk; U.uDec.value = P.moveDec;
  U.uStag.value = P.moveStag; U.uBias.value = P.moveBias;
  U.uDotSpeed.value = P.dotSpeed; U.uDotSize.value = P.dotSize*unit;
  U.uDotBright.value = P.dotBright; U.uDotBounce.value = P.dotBounce;
  U.uDotVar.value = P.dotSpeedVar; U.uDotCol.value.set(P.dotCol);
  U.uEStyle.value = P.eStyle; U.uDash.value = P.eDash;
  U.uDotFade.value = P.dotFade;
  U.uVxSize.value = P.vxSize*unit; U.uVxBright.value = P.vxBright;
  U.uFlEdgeCol.value.set(P.flColE);
  UE.uFlBright.value = P.flEdgeBright;
  U.uLkRate.value = P.linkRate;
  U.uLkAmt.value  = P.linkAmt;
  U.uLkHold.value = P.linkHold;
  U.uLkBase.value = P.linkBase;
  U.uLkBeat.value = P.lkBeat;
  U.uLkWay.value = P.netWay; U.uLkCol.value.set(P.netCol); U.uNdSize.value = P.netNodes;
  UW.uOpacity.value  = U.uOpacity.value * P.wireAmt;
  UW.uPulseAmt.value = P.pulse * P.wireAmt;

  // the faces step back a little so the lines on them show; with no lines they stay put, or the blocks' ends would peep through the joints
  fillMat.polygonOffset = !!(P.eFrame || P.eDepth || P.eBack || P.wire || P.flEdges);
}

/* the wet floor needs the hallway drawn once more, from under the floor; needs the camera as it stands for this frame */
function mirror(){
  const HH = P.height/2, camSh = shapeAt(-travelled), cc = Math.cos(camSh.rot), ss = Math.sin(camSh.rot);
  /* ---- wet floor: the scene once more, seen from under the floor, for the floor's faces to show ---- */
  U.uTravel.value = travelled; U.uRes.value.set(rtScene.width, rtScene.height);
  U.uWet.value.set(0, P.wetRough, P.wetRipple, P.wetPuddle);
  if (P.wet > 0.001 && P.wallF){
    if (!rtRefl) rtRefl = new THREE.WebGLRenderTarget(Math.max(2, rtScene.width>>1), Math.max(2, rtScene.height>>1),
                                                      Object.assign({depthBuffer:true, stencilBuffer:false}, RT_OPT));
    // the floor's plane under the camera, in the hallway's own frame there (it leans with the twist)
    const n = new THREE.Vector3(lerp(0, -ss, P.follow), lerp(1, cc, P.follow), 0).normalize();
    const yF = -HH*(1 - P.balance);
    const fx = lerp(0, -yF*camSh.s*ss + camSh.cx, P.follow), fy = lerp(yF, yF*camSh.s*cc + camSh.cy, P.follow);
    const d = n.x*fx + n.y*fy;
    camera.updateMatrix();
    const keep = camera.matrix.clone();
    const R = new THREE.Matrix4().set(
      1 - 2*n.x*n.x,   -2*n.x*n.y,     0, 2*d*n.x,
        -2*n.x*n.y,  1 - 2*n.y*n.y,    0, 2*d*n.y,
            0,              0,         1,    0,
            0,              0,         0,    1);
    camera.matrix.copy(R).multiply(keep);
    camera.matrixAutoUpdate = false; camera.matrixWorldNeedsUpdate = true;
    U.uRefl.value = null;                                   // never read the picture being drawn
    for (const c of WALLS[2].segs.values()) if (c) c.group.visible = false;
    renderer.setRenderTarget(rtRefl);
    renderer.setClearColor(U.uBg.value, 1);
    renderer.clear();
    renderer.render(scene, camera);
    for (const c of WALLS[2].segs.values()) if (c) c.group.visible = true;
    camera.matrix.copy(keep);
    camera.matrixAutoUpdate = true; camera.matrixWorldNeedsUpdate = true;
    camera.updateMatrixWorld(true);
    const up = n.clone().transformDirection(camera.matrixWorldInverse);       // which way is up on the screen
    const ul = Math.hypot(up.x, up.y) || 1;
    U.uUpS.value.set(up.x/ul, up.y/ul * (rtScene.width/rtScene.height));
    U.uUp.value.copy(n);
    U.uRefl.value = rtRefl.texture;
    U.uWet.value.x = P.wet;
  }
}

function drawScene(dt, fresh){
  mirror();
  renderer.setRenderTarget(rtScene);
  if (P.trails && !fresh){
    fadeMat.color.copy(U.uBg.value);
    const op = clamp((1 - P.trailLen*0.92) * lerp(1, 0.6, S.energy), 0.04, 1);
    fadeMat.opacity = 1 - Math.pow(1 - op, dt*60);        // [studio] the same length at any frame rate
    renderer.clearDepth();
    renderer.render(fadeScene, quadCam);
    renderer.clearDepth();
  } else {
    renderer.setClearColor(U.uBg.value, 1);
    renderer.clear();
  }
  renderer.render(scene, camera);
}

let finished = null;
function finish(dt, fresh){
  const dark = !P.invert;
  /* ---- the lens and the air: depth of field and haze, where depth can be read ---- */
  let sceneTex = rtScene.texture;
  if ((P.dof > 0.001 || P.haze > 0.001) && rtScene.depthTexture && rtDof){
    const du = dofMat.uniforms, H = rtScene.height;
    du.tSrc.value = rtScene.texture; du.tDepth.value = rtScene.depthTexture;
    du.uRes.value.set(rtScene.width, H);
    du.uNF.value.set(camera.near, camera.far);
    du.uFocus.value = P.dofFocus;
    du.uAmt.value = P.dof > 0.001 ? P.dof * H * 0.03 : 0;
    du.uMax.value = Math.max(2, H * 0.022 * Math.min(P.dof, 1.5) + 2);
    du.uHi.value = P.dofBokeh * 2; du.uJit.value = (t*60) % 64;
    du.uHaze.value.set(P.haze*P.hazeAmb, P.hazeDepth, P.hazePatch, t);
    du.uHazeCol.value.set(P.hazeCol);
    pass(dofMat, rtDof);
    sceneTex = rtDof.texture;
  }

  /* ---- glow ---- */
  brightMat.uniforms.tDiffuse.value = sceneTex;
  brightMat.uniforms.tDepth.value = rtScene.depthTexture || rtHB.texture;
  brightMat.uniforms.uThresh.value = P.glowThresh;
  brightMat.uniforms.uGlowDepth.value = rtScene.depthTexture ? P.glowDepth : 0;
  brightMat.uniforms.uFogD.value = P.fog * 1.25;
  brightMat.uniforms.uBg.value.copy(U.uBg.value);
  pass(brightMat, rtBright);

  const rw = unit/rtBright.width, rh = unit/rtBright.height, R = P.glowRadius;
  blurMat.uniforms.tDiffuse.value = rtBright.texture;
  blurMat.uniforms.uDir.value.set(rw*R, 0); pass(blurMat, rtA);
  blurMat.uniforms.tDiffuse.value = rtA.texture;
  blurMat.uniforms.uDir.value.set(0, rh*R); pass(blurMat, rtB);
  blurMat.uniforms.tDiffuse.value = rtB.texture;
  blurMat.uniforms.uDir.value.set(rw*R*2.5, 0); pass(blurMat, rtA);
  blurMat.uniforms.tDiffuse.value = rtA.texture;
  blurMat.uniforms.uDir.value.set(0, rh*R*2.5); pass(blurMat, rtB);

  /* ---- halation: much wider, tinted, low res ---- */
  const hw = unit/rtHA.width, hh = unit/rtHA.height;
  blurMat.uniforms.tDiffuse.value = rtB.texture;
  blurMat.uniforms.uDir.value.set(hw*3, 0); pass(blurMat, rtHA);
  blurMat.uniforms.tDiffuse.value = rtHA.texture;
  blurMat.uniforms.uDir.value.set(0, hh*3); pass(blurMat, rtHB);
  blurMat.uniforms.tDiffuse.value = rtHB.texture;
  blurMat.uniforms.uDir.value.set(hw*6, 0); pass(blurMat, rtHA);
  blurMat.uniforms.tDiffuse.value = rtHA.texture;
  blurMat.uniforms.uDir.value.set(0, hh*6); pass(blurMat, rtHB);

  /* ---- anamorphic streaks: one axis only, widening each pass ---- */
  const doStreak = P.streak > 0.001;
  if (doStreak){
    const ang = P.streakAngle * Math.PI/180;
    const dx = Math.cos(ang)*rw, dy = Math.sin(ang)*rh;
    const L = P.streakLen;
    blurMat.uniforms.tDiffuse.value = rtBright.texture;
    blurMat.uniforms.uDir.value.set(dx*L, dy*L);        pass(blurMat, rtS1);
    blurMat.uniforms.tDiffuse.value = rtS1.texture;
    blurMat.uniforms.uDir.value.set(dx*L*3.5, dy*L*3.5); pass(blurMat, rtS2);
    blurMat.uniforms.tDiffuse.value = rtS2.texture;
    blurMat.uniforms.uDir.value.set(dx*L*12, dy*L*12);   pass(blurMat, rtS1);
  }

  /* ---- starburst spikes and ghost reflections ---- */
  const doFlare = P.star > 0.001 || P.ghosts > 0.001;
  if (doFlare){
    const fu = flareMat.uniforms;
    fu.tBright.value = rtBright.texture;
    fu.tSoft.value   = rtB.texture;
    fu.uStar.value   = P.star;
    fu.uStarLen.value = P.starLen * 0.012;
    fu.uStarAngle.value = P.starAngle * Math.PI/180;
    fu.uStarLines.value = [2,3,4][P.starArms] || 3;
    fu.uGhost.value  = P.ghosts;
    fu.uGhostCount.value = P.ghostCount;
    fu.uGhostSpread.value = P.ghostSpread;
    pass(flareMat, rtFl);
    flareDirty = true;
  }

  /* ---- veiling glare: the halation buffer taken much wider and flatter ---- */
  const hazeLit = rtScene.depthTexture ? P.haze*P.hazeLit : 0;       // the haze takes its light from the same wide blur
  const doVeil = P.veil > 0.001 || hazeLit > 0.001;
  if (doVeil){
    blurMat.uniforms.tDiffuse.value = rtHB.texture;
    blurMat.uniforms.uDir.value.set(hw*14, 0);  pass(blurMat, rtV1);
    blurMat.uniforms.tDiffuse.value = rtV1.texture;
    blurMat.uniforms.uDir.value.set(0, hh*14);  pass(blurMat, rtV2);
    blurMat.uniforms.tDiffuse.value = rtV2.texture;
    blurMat.uniforms.uDir.value.set(hw*26, 0);  pass(blurMat, rtV1);
    blurMat.uniforms.tDiffuse.value = rtV1.texture;
    blurMat.uniforms.uDir.value.set(0, hh*26);  pass(blurMat, rtV2);
  }

  /* ---- composite ---- */
  const cu = compMat.uniforms;
  cu.tStreak.value = doStreak ? rtS1.texture : rtHB.texture;
  cu.tFlare.value  = doFlare  ? rtFl.texture : rtHB.texture;
  cu.tVeil.value   = doVeil   ? rtV2.texture : rtHB.texture;
  cu.uStreak.value = doStreak ? P.streak : 0;
  cu.uVeil.value   = doVeil   ? P.veil : 0;
  cu.tDepth.value  = rtScene.depthTexture || rtHB.texture;
  cu.uHazeLit.value.set(hazeLit, P.hazeDepth, camera.near, camera.far);
  cu.uStreakCol.value.set(P.streakCol);
  if (!doFlare){ cu.tFlare.value = rtFl.texture; flareBlank(); }
  cu.tScene.value = sceneTex;
  cu.tGlow.value  = rtB.texture;
  cu.tHal.value   = rtHB.texture;
  cu.uGlow.value  = P.glow;
  cu.uHal.value   = P.halation;
  cu.uHalColor.value.setHSL(P.halHue, 0.85, 0.55);
  cu.uChroma.value = P.chroma * (0.35 + P.chromaMotion*(S.travel/90) + S.flash*0.45);
  cu.uDistort.value = P.distort;
  cu.uVig.value = P.vignette;
  cu.uBg.value.copy(U.uBg.value);
  cu.uPol.value = dark ? 1 : -1;
  cu.uFbZoom.value = P.fbZoom;
  cu.uFbRot.value  = P.fbRot;

  cu.uFbAmt.value = 0; cu.tFeed.value = rtHB.texture;
  if (P.feedback > 0.001){
    ensureFeedback(rtScene.width, rtScene.height);
    if (fresh){ renderer.setClearColor(U.uBg.value, 1); renderer.setRenderTarget(fbA); renderer.clear(); }
    cu.uFbAmt.value = P.feedback;
    for (let n = clamp(Math.round(dt*60), 1, 4); n > 0; n--){          // [studio] one round for each sixtieth of a second
      cu.tFeed.value = fbA.texture;
      pass(compMat, fbB);
      const sw = fbA; fbA = fbB; fbB = sw;
    }
    finished = fbA;
  } else { pass(compMat, rtComp); finished = rtComp; }
}

let rtComp = null, lastW = 0, lastH = 0;
function size(W, H){
  if (W === lastW && H === lastH && needDepth() === wantDepth) return false;
  if (W !== lastW || H !== lastH){
    [rtOut, rtComp].forEach(x => x && x.dispose());
    rtOut = new THREE.WebGLRenderTarget(W, H, Object.assign({depthBuffer:false}, RT_OPT));
    rtComp = new THREE.WebGLRenderTarget(W, H, Object.assign({depthBuffer:false}, RT_OPT));
  }
  lastW = W; lastH = H;
  camera.aspect = W/H;
  makeTargets(W, H); flareDirty = true;
  return true;
}

const edited = watch();
let have = false, heardFile = 0;
/* the picture at a time that was not played into: the last moments are run first, for the beat, the trails and the feedback */
function seek(at, b){
  const speed = pace();
  rest(); hitWas = null;
  const beatAt = x => b + (x - at)*tempo/60;
  const op = clamp((1 - P.trailLen*0.92) * 0.8, 0.04, 1);
  let n = P.trails ? Math.ceil(Math.log(0.03) / Math.log(1 - Math.min(0.999, op)) / 2) : 0;       // frames of a thirtieth
  if (P.feedback > 0.001) n = Math.max(n, Math.ceil(Math.log(0.04) / Math.log(P.feedback) / 2));
  n = clamp(n, 1, 20);
  const t0 = at - n/30;
  t = at; streakSound(b);
  for (let i = 150; i > 0; i--) stepState(1/60, t0 - (i-1)/60, beatAt(t0 - (i-1)/60), false);
  travelled = at*speed - n/30*S.travel;
  for (let i = 1; i <= n; i++){
    t = t0 + i/30;
    stepState(1/30, t, beatAt(t), i === n && !!sound());
    travelled += S.travel/30;
    if (i === n) travelled = at*speed;
    S.spin = (at + (i - n)/30)*P.rollSpeed;
    streakStep(null, beatAt(t));
    hallway(); camAndUniforms(); streakFrame(); drawScene(1/30, i === 1);
    if (P.feedback > 0.001 || i === n) finish(1/30, i === 1);
  }
}
function render(out, f){
  renderer.resetState();
  const V = host.values, dt = Math.min(f.dt || 0, 0.1);
  for (const k in KIND) if (V[k] !== undefined) P[k] = dec(k, V[k]);
  unit = f.unit; tempo = f.tempo || 120;
  const sized = size(f.W, f.H), touched = edited(V);
  if (f.jumped) SOUND.reset();
  if (usesSound()) SOUND.look(song());
  const fresh = SOUND.opened !== heardFile; heardFile = SOUND.opened;          // a file has just been read: a picture that stands still shows it
  if (!have || sized || f.jumped || (dt <= 0 && (touched || push || fresh))){
    const hit = push && dt <= 0; if (hit) push = 0;
    seek(f.t, f.beats); have = true;
    if (hit){ beat(f.t, S.beats + 1); camAndUniforms(); streakFrame(); drawScene(1/30, true); finish(1/30, true); }
  }
  else if (dt > 0){
    t = f.t;
    stepState(dt, t, f.beats, true);
    travelled += S.travel*dt;
    streakStep(dt, f.beats); streakSound(f.beats);
    hallway(); camAndUniforms(); streakFrame(); drawScene(dt, false); finish(dt, false);
  }
  outMat.uniforms.tDiffuse.value = finished.texture;
  outMat.uniforms.uClear.value = P.clear ? (P.invert ? 2 : 1) : 0;
  pass(outMat, rtOut);
  renderer.setRenderTarget(null);
  const tex = renderer.properties.get(rtOut.texture).__webglTexture;
  renderer.resetState();
  host.engine.blit(tex, out);
}
return {
  render, beat(){ push = 1; }, prepare: ()=> SOUND.look(song()),
  dispose(){
    clearAll(); SOUND.tex.dispose(); CAPTION.tex.dispose(); endWall.geometry.dispose(); endMat.dispose();
    [rtScene,rtBright,rtA,rtB,rtHA,rtHB,rtS1,rtS2,rtFl,rtV1,rtV2,rtDof,rtRefl,rtOut,rtComp,fbA,fbB].forEach(x => x && x.dispose());
    [brightMat,blurMat,flareMat,compMat,copyMat,outMat,fadeMat,lineMat,wireMat,fillMat,faceMat,flashEdgeMat,dotMat,vertMat,linkMat,nodeMat,dofMat].forEach(m => m.dispose());
    renderer.resetState();
  }
};
}

/* three.js, and the light streaks: the gallery page's own file, so both show the same */
let streaks = null;
const loadStreaks = () => streaks || (streaks = new Promise((res, rej) => {
  const s = document.createElement('script');
  s.src = new URL('../../experiments/corridor/src/streaks.js', import.meta.url).href;
  s.onload = () => res(); s.onerror = () => { streaks = null; s.remove(); rej(new Error('Corridor could not load its light streaks. Check the connection.')); };
  document.head.append(s);
}));

export default {
  kind: 'corridor', name: 'Corridor', load: () => Promise.all([threshold.load(), loadStreaks()]),
  create(host){
    const E = engine(host);
    let n = 0;
    return {
      tabs: TABS,
      presets: Object.keys(PRESETS).map(name => ({name, values: presetVals(PRESETS[name])})),
      heavyKeys: HEAVY, heavy: k => NEEDS[k] || k === 'moveAmp',
      actions: [
        ['turn', 'Turn round', ()=> host.set('dir', host.values.dir === 'o1' ? 'o0' : 'o1')],
        ['rebuild', 'New hallway', ()=> host.set('seed', 1 + Math.floor(hash1(++n*7.7 + (host.values.seed || 1)*3.1)*998))],
        ['beat', 'Beat', ()=> E.beat()]
      ],
      prepare: () => E.prepare(),                                  // a video waits until the sound file has been read
      render: (out, f) => E.render(out, f),
      dispose: () => E.dispose(),
    };
  },
};
