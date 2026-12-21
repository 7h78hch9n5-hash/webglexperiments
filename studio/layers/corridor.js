/* Corridor: the gallery's Corridor as a layer (from experiments/corridor): an endless hallway of blocks drawn as lines of light, flown through.
   [studio]: three.js shares the studio's WebGL2 context. The hallway is built in stretches, each from numbers of its own (its place, the
   wall and the Variation), so any place in it always looks the same, however it was reached. Without sound everything set to audio follows
   the tempo; trails and feedback keep their length at any frame rate, and after a jump their last moments are drawn first. Ground can be
   see-through. Left out: its own track, the microphone, Randomise and the tempo (the studio's Signals do that). */
import { hash1, watch } from './util.js';
import threshold from './threshold.js';

const clamp = (v,a,b)=> v<a?a:(v>b?b:v);
const lerp  = (a,b,t)=> a+(b-a)*t;

const DEFAULTS = {
  // motion
  speed:12, audioSpeed:0, beatSurge:0, sway:0, roll:0, eye:0,
  // hallway
  width:15, height:11, blockLen:16, lenVar:0.45, bands:3,
  step:2.1, thickness:9, splitChance:0.4, gap:0,
  stepChance:0.55, openings:0, balance:0, organic:1, merge:0.45,
  bandsVar:1, heightVar:0.45, minH:1.4, seamDrift:3, recut:0.15, scatter:0.45,
  links:1, linkDensity:0.35, linkRate:2.2, linkAmt:0.25, linkHold:0.12,
  linkBase:0.03, linkPair:3, lkBeat:0, linkSkew:14,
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
  neon:1, neonWhere:0, neonDrop:2.2, neonSpread:0, neonWidth:0.35, neonBright:0.85,
  neonCol:'#ff3b6b', neonAudio:0.5,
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
  // sound and beat
  sens:1, beatFrom:0, seed:1, clear:0
};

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
  {name:'Motion', items:[
    {k:'speed',      l:'Base speed',  min:0, max:90, s:1},
    {k:'audioSpeed', l:'Audio speed', min:0, max:90, s:1},
    {k:'beatSurge',  l:'Beat surge',  min:0, max:60, s:1},
    {k:'sway',       l:'Sway',        min:0, max:5,  s:0.1},
    {k:'roll',       l:'Roll',        min:0, max:0.6,s:0.01},
    {k:'eye',        l:'Eye level',   min:-0.8, max:0.8, s:0.05}
  ]},
  {name:'Hallway', rebuild:true, items:[
    {k:'seed',       l:'Variation',    min:1, max:999, s:1},
    {k:'width',      l:'Width',        min:6, max:44, s:0.5, rebuild:true},
    {k:'height',     l:'Height',       min:5, max:34, s:0.5, rebuild:true},
    {k:'blockLen',   l:'Block length', min:4, max:40, s:0.5},
    {k:'lenVar',     l:'Length varies',min:0, max:0.9,s:0.05},
    {k:'bands',      l:'Blocks across',min:1, max:9,  s:1},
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
  {name:'Wall colours', items:[
    {k:'wallMix', l:'Tint amount', min:0, max:1, s:0.02},
    {k:'colL', l:'Left',    type:'color'},
    {k:'colR', l:'Right',   type:'color'},
    {k:'colF', l:'Floor',   type:'color'},
    {k:'colC', l:'Ceiling', type:'color'}
  ]},
  {name:'Neon run', choices:[
    {k:'neonWhere', l:'Where', opts:['Ceiling','Floor','Both']}
  ], items:[
    {k:'neonDrop',   l:'Offset',     min:0, max:8, s:0.1, rebuild:true},
    {k:'neonSpread', l:'Split',      min:0, max:14, s:0.5, rebuild:true},
    {k:'neonWidth',  l:'Width',      min:0.05, max:4, s:0.05, rebuild:true},
    {k:'neonBright', l:'Brightness', min:0, max:1.5, s:0.05},
    {k:'neonAudio',  l:'On audio',   min:0, max:3, s:0.05},
    {k:'neonCol',    l:'Colour',     type:'color'}
  ], toggles:[{k:'neon', l:'Neon'}]},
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
  {name:'Links', choices:[
    {k:'linkPair', l:'Between', opts:['Sides','Floor & ceiling','Both','Any']}
  ], items:[
    {k:'linkDensity', l:'How many', min:0.02, max:1.5, s:0.02, rebuild:true},
    {k:'linkSkew',    l:'Skew',     min:0, max:60, s:1, rebuild:true},
    {k:'linkAmt',     l:'Lit at once', min:0, max:1, s:0.02},
    {k:'linkRate',    l:'Frequency',  min:0.1, max:10, s:0.1},
    {k:'linkHold',    l:'Hold',       min:0.02, max:1, s:0.02},
    {k:'linkBase',    l:'Resting',    min:0, max:0.5, s:0.01}
  ], toggles:[{k:'links', l:'Links'}, {k:'lkBeat', l:'On beat'}]},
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
  roll:"How much the camera tilts around its own axis, plus a jolt on each beat.",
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
  neonDrop:"Distance of the neon run from the surface it hangs on.",
  neonSpread:"Splits the run into two lines, this far either side of centre.",
  neonBright:"Brightness of the neon. Above ~0.6 it starts to bloom.",
  neonAudio:"How much the neon brightens with the sound.",
  neonCol:"Colour of the neon run.",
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
  neonWidth:"Thickness of the neon ribbon. It has a soft falloff across its width.",
  dotSize:"Dot size in pixels at close range.",
  dotBright:"Dot brightness.",
  dotBounce:"Dots bounce back and forth instead of looping one way.",
  linkDensity:"How many links are placed along the corridor.",
  linkSkew:"How far apart in depth the two ends of a link can sit.",
  linkAmt:"Share of links lit at once.",
  linkRate:"How often the link flashing re-picks.",
  linkHold:"How long a lit link takes to fade.",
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
const PICK_REBUILD = {dotMode:1, neonWhere:1, linkPair:1};
const KIND = {}, NEEDS = {};                     // per key: 'num' | 'col' | 'tog' | 'pick', and whether a change rebuilds the hallway
const DEG = {streakAngle:1, starAngle:1, fov:1, twist:1};
const fmt = (v, s)=> s >= 1 ? String(Math.round(v)) : s >= 0.05 ? String(Math.round(v*100)/100) : v.toFixed(3);
/* rows that only show while the thing they belong to is on */
const on = k => ({[k]:'on'}), some = k => ({[k]:'>0'}), WHEN = {
  moveSet:{moveMode:['o4','o5','o6']}, moveAtk:{moveMode:['o4','o5','o6']}, moveDec:{moveMode:['o4','o5','o6']}, moveStag:{moveMode:'o6'},
  splitChance:{organic:'off'}, merge:on('organic'), recut:on('organic'), seamDrift:on('organic'), flarePeriod:some('flare'),
  edgeHue:some('edgeSat'), pulseW:some('pulse'), eDash:{eStyle:['o1','o2','o3','o4']}, vxSize:on('verts'), vxBright:on('verts'), wireAmt:on('wire'),
  flWidth:{flMode:['o2','o3']}, flColE:on('flEdges'), flEdgeBright:on('flEdges'),
  neonWhere:on('neon'), neonDrop:on('neon'), neonSpread:on('neon'), neonWidth:on('neon'), neonBright:on('neon'), neonAudio:on('neon'),
  dotMode:on('dots'), dotDensity:on('dots'), dotSpeed:on('dots'), dotSpeedVar:on('dots'), dotFade:on('dots'), dotSize:on('dots'), dotBright:on('dots'), dotBounce:on('dots'),
  linkPair:on('links'), linkDensity:on('links'), linkSkew:on('links'), linkAmt:on('links'), linkRate:on('links'), linkHold:on('links'), linkBase:on('links'), lkBeat:on('links'),
  streakLen:some('streak'), streakAngle:some('streak'), starArms:some('star'), starLen:some('star'), starAngle:some('star'), ghostCount:some('ghosts'), ghostSpread:some('ghosts'),
  fbZoom:some('feedback'), fbRot:some('feedback'), trailLen:on('trails'), halHue:some('halation')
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
               format: DEG[it.k] ? (v=> Math.round(v)+'°') : (v=> fmt(v, it.s)), lfo: !NEEDS[it.k]}); }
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
  {id:'edges', name:'Edges', groups:[grp('Edges'), grp('Edge dots'), grp('Links'), grp('Neon run')]},
  {id:'faces', name:'Faces', groups:[grp('Face flashes'), {name:'Wall colours', rows:[{type:'note', text:'Ready-made colours for the four walls:'}, themes].concat(rowsOf('Wall colours'))}]},
  {id:'lens', name:'Lens', groups:[grp('Lens'), grp('Flare'), grp('Feedback')]}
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
let rtS1, rtS2, rtFl, rtV1, rtV2;
const RT_OPT = {minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter,
                format:THREE.RGBAFormat, type:THREE.UnsignedByteType,
                wrapS:THREE.ClampToEdgeWrapping, wrapT:THREE.ClampToEdgeWrapping};
function makeTargets(w, h){
  [rtScene,rtBright,rtA,rtB,rtHA,rtHB,rtS1,rtS2,rtFl,rtV1,rtV2]
    .forEach(rt=> rt && rt.dispose());
  const h2 = Math.max(2, w>>1), v2 = Math.max(2, h>>1);
  const h8 = Math.max(2, w>>3), v8 = Math.max(2, h>>3);
  const sceneOpt = Object.assign({depthBuffer:true, stencilBuffer:false}, RT_OPT);
  wantDepth = P.glowDepth > 0.001;
  if (wantDepth){
    // a depth texture costs us multisampling, but lets the glow fall off with distance
    rtScene = new THREE.WebGLRenderTarget(w, h, sceneOpt);
    rtScene.depthTexture = new THREE.DepthTexture(w, h);
    rtScene.depthTexture.type = THREE.UnsignedShortType;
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
    uBg:{value:new THREE.Color(0,0,0)}, uPol:{value:1}
  },
  vertexShader:QUAD_VS,
  fragmentShader:`
    uniform sampler2D tScene, tGlow, tHal;
    uniform sampler2D tFeed, tStreak, tFlare, tVeil;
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
      return c + uPol * (g*uGlow + h*uHal*uHalColor
                       + st*uStreak*uStreakCol + fl + vg*uVeil);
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
  uNeonCol:{value:new THREE.Color(0xff3b6b)}, uNeonBright:{value:0.85},
  uDotSpeed:{value:0.35}, uDotSize:{value:2.2}, uDotBright:{value:0.9}, uDotBounce:{value:1},
  uDotVar:{value:0.5}, uDotCol:{value:new THREE.Color(0xffffff)},
  uEStyle:{value:0}, uDash:{value:1.6}, uDotFade:{value:0.35},
  uVxSize:{value:2.4}, uVxBright:{value:0.9},
  uFlEdgeCol:{value:new THREE.Color(0x4de1ff)},
  uLkRate:{value:2.2}, uLkAmt:{value:0.25}, uLkHold:{value:0.12},
  uLkBase:{value:0.03}, uLkBeat:{value:0}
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
vec3 moved(vec3 wp){
  if (uAmp <= 0.0 || uMode < 0.5) return wp;
  float s = aSeed;
  float o = 0.0;
  if (uMode < 1.5)      o = sin(uTime*uMSpeed + s*6.2831);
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
  return wp + aAxis*(o*uAmp);
}`;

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
      return step(hsh(slot*13.37 + aFlash*57.3), uFlAmt) * env * allow;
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
  uniforms:U,
  vertexShader: MOTION + FLASH_FN + `
    attribute vec3 aNorm;
    uniform vec3 uFlEdgeCol;
    varying vec3 vN; varying vec3 vV; varying vec3 vC; varying vec3 vH;
    varying float vFl;
    void main(){
      vec4 wp = modelMatrix * vec4(position, 1.0);
      wp.xyz = moved(wp.xyz);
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
    varying vec3 vN; varying vec3 vV; varying vec3 vC; varying vec3 vH;
    varying float vFl;
    void main(){
      vec3 N = normalize(vN), V = normalize(vV);
      float ndv = abs(dot(N, V));
      float rim = pow(1.0 - ndv, 3.0);
      float gls = pow(ndv, 10.0);
      float fog = exp(-pow(length(vV)*uFog, 2.0));
      float hit = vFl * uSheenTint;
      vec3  col = mix(vC, vH, hit);
      float amt = (rim*uSheen + gls*uGloss) * (1.0 + hit*2.5);
      gl_FragColor = vec4(uBg + uPolar*col*amt*fog, 1.0);
    }`,
  side:THREE.DoubleSide,
  polygonOffset:true, polygonOffsetFactor:1.4, polygonOffsetUnits:1.4
});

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

/* a continuous line running the length of the hallway, like a neon tube */
const neonMat = new THREE.ShaderMaterial({
  uniforms:U, transparent:true, depthWrite:false, side:THREE.DoubleSide,
  vertexShader:`
    attribute float aU;
    varying float vD; varying float vU;
    void main(){
      vec4 mv = viewMatrix * modelMatrix * vec4(position, 1.0);
      vD = -mv.z; vU = aU;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader:`
    uniform vec3 uNeonCol; uniform float uNeonBright, uFog;
    varying float vD; varying float vU;
    void main(){
      float f = exp(-pow(max(vD,0.0)*uFog, 2.0));
      float a = uNeonBright * f;
      if (a < 0.004) discard;
      gl_FragColor = vec4(uNeonCol, min(a, 1.0));
    }`
});

/* lines tying a vertex on one wall to the facing vertex opposite */
const linkMat = new THREE.ShaderMaterial({
  uniforms:U, transparent:true, depthWrite:false,
  vertexShader: MOTION + `
    attribute float aLink;
    uniform float uLkRate, uLkAmt, uLkHold, uLkBase, uLkBeat;
    uniform vec3 uFlColA;
    varying float vA; varying float vD; varying vec3 vC;
    void main(){
      vec4 wp = modelMatrix * vec4(position, 1.0);
      wp.xyz = moved(wp.xyz);
      vec4 mv = viewMatrix * wp;
      vD = -mv.z;
      gl_Position = projectionMatrix * mv;
      float slot, since;
      if (uLkBeat > 0.5){ slot = floor(uBeat); since = uBeatT; }
      else {
        float sp = uTime * uLkRate;
        slot = floor(sp);
        since = fract(sp) / max(uLkRate, 0.0001);
      }
      float env = step(hsh(slot*7.13 + aLink*53.1), uLkAmt) * exp(-since / max(uLkHold, 0.01));
      vA = uLkBase + env;
      vC = tintFor(uFlColA);
    }`,
  fragmentShader:`
    uniform float uFog;
    varying float vA; varying float vD; varying vec3 vC;
    void main(){
      float f = exp(-pow(max(vD,0.0)*uFog, 2.0));
      float a = min(vA, 1.0) * f;
      if (a < 0.004) discard;
      gl_FragColor = vec4(vC, a);
    }`
});

/* ================= hallway geometry ================= */
const KILL_Z = 12, FAR_Z = -270;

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
  const f = g(); f.N = []; f.F = [];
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
    const n = nrm(A,B,D);
    for (const p of [A,B,C, A,C,D]){ pv(S.fill,p); S.fill.N.push(n[0],n[1],n[2]); }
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

  const pl = (u,v,z)=> place(u, v, z, o.basePz);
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
  const rec = (u,v,pz)=> w.verts.push({u, v, pz, seed, ax:axis, wi});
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
  w.verts = []; w.open = {basePz:start, S:geo ? newS() : null, minZ:0};
  cutLanes(w, start);
  let guard = 0;
  while (lanesNear(w) > start - SEG + 1e-6 && guard++ < 2000) stepWall(w, start - SEG);
  w.vc.set(k, w.verts);
  const c = geo ? closeChunk(w, w.open) : null;
  w.open = null; rng = keep;
  return c;
}
const vertsOf = (w, k) => w.vc.get(k) || (genSeg(w, k, false), w.vc.get(k));

/* ---- links: flashing lines tying opposite walls together ---- */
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
function addLink(o, pz){
  let pair;
  if (P.linkPair === 0) pair = [WALLS[0], WALLS[1]];
  else if (P.linkPair === 1) pair = [WALLS[2], WALLS[3]];
  else if (P.linkPair === 2) pair = rng() < 0.5 ? [WALLS[0], WALLS[1]] : [WALLS[2], WALLS[3]];
  else {
    const live = WALLS.filter(w => P[w.key]);
    if (!live.length) return;
    pair = [live[Math.floor(rng()*live.length)],
            live[Math.floor(rng()*live.length)]];
  }
  if (!P[pair[0].key] || !P[pair[1].key]) return;

  // the far end sits at its own depth, so links run diagonally down the hallway
  const A = pickVert(pair[0], pz);
  const B = pickVert(pair[1], pz + rnd(-P.linkSkew, P.linkSkew));
  if (!A || !B || A === B) return;
  const pa = place(A.u, A.v, A.pz - o.basePz, o.basePz);
  const pb = place(B.u, B.v, B.pz - o.basePz, o.basePz);
  const dx = pa[0]-pb[0], dy = pa[1]-pb[1], dz = pa[2]-pb[2];
  if (dx*dx + dy*dy + dz*dz < 4) return;          // skip near-zero-length links

  // some links share a flash group, so they fire together
  const k = (o.lastK !== undefined && rng() < 0.4) ? o.lastK : rng();
  o.lastK = k;
  for (const v of [A, B]){
    const p = place(v.u, v.v, v.pz - o.basePz, o.basePz);
    o.P.push(p[0], p[1], p[2]);
    o.D.push(v.seed);
    o.A.push(v.ax[0], v.ax[1], v.ax[2]);
    o.W.push(v.wi);
    o.K.push(k);
    o.minZ = Math.min(o.minZ, p[2]);
  }
}
function closeLinkChunk(o){
  if (!o.P.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.P, 3));
  g.setAttribute('aSeed',    new THREE.Float32BufferAttribute(o.D, 1));
  g.setAttribute('aAxis',    new THREE.Float32BufferAttribute(o.A, 3));
  g.setAttribute('aWall',    new THREE.Float32BufferAttribute(o.W, 1));
  g.setAttribute('aLink',    new THREE.Float32BufferAttribute(o.K, 1));
  const m = new THREE.LineSegments(g, linkMat);
  scene.add(m);
  return {group:m, basePz:o.basePz, geos:[g]};
}
function genLinks(k){
  const o = {basePz:-k*LSEG, P:[], D:[], A:[], W:[], K:[], minZ:0};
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

/* ---- neon: one continuous run following the path ---- */
function neonLines(){
  const HH = P.height/2, ys = [];
  if (P.neonWhere !== 1) ys.push( HH*(1 + P.balance) - P.neonDrop);
  if (P.neonWhere !== 0) ys.push(-HH*(1 - P.balance) + P.neonDrop);
  const xs = P.neonSpread > 0.01 ? [-P.neonSpread, P.neonSpread] : [0];
  const out = [];
  for (const y of ys) for (const x of xs) out.push([x, y]);
  return out;
}
function genNeon(k){
  const o = {basePz:-k*LSEG, P:[], U:[]}, n = 18, hw = Math.max(0.02, P.neonWidth)*0.5;
  for (let i = 0; i < n; i++){
    const z0 = -LSEG*i/n, z1 = -LSEG*(i+1)/n;
    for (const L of neonLines()){
      const A0 = place(L[0]-hw, L[1], z0, o.basePz), A1 = place(L[0]+hw, L[1], z0, o.basePz);
      const B0 = place(L[0]-hw, L[1], z1, o.basePz), B1 = place(L[0]+hw, L[1], z1, o.basePz);
      for (const q of [A0,A1,B1, A0,B1,B0]) o.P.push(q[0],q[1],q[2]);
      o.U.push(0,1,1, 0,1,0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.P, 3));
  g.setAttribute('aU',       new THREE.Float32BufferAttribute(o.U, 1));
  return {group:new THREE.Mesh(g, neonMat), basePz:o.basePz, geos:[g]};
}

/* ---- lifecycle: keep the stretches between just behind the camera and the far end ---- */
const LINKS = new Map(), NEON = new Map();
function dropChunk(c){ if (!c) return; scene.remove(c.group); c.geos.forEach(g=>g.dispose()); }
function span(map, k0, k1, make){
  for (const [k, c] of map) if (k < k0 || k > k1){ dropChunk(c); map.delete(k); }
  for (let k = k0; k <= k1; k++) if (!map.has(k)){ const c = make(k); map.set(k, c); if (c){ c.group.frustumCulled = false; scene.add(c.group); } }
  for (const c of map.values()) if (c) c.group.position.z = c.basePz + travelled;
}
function clearAll(){
  for (const m of [LINKS, NEON, ...WALLS.map(w => w.segs)]){ m.forEach(dropChunk); m.clear(); }
  for (const w of WALLS) w.vc.clear();
}
let built = '';
function hallway(){
  const key = HEAVY.map(k => P[k]).join();
  if (key !== built){ clearAll(); built = key; }
  const near = KILL_Z - travelled, far = FAR_Z - 24 - travelled;
  for (const w of WALLS){
    if (P[w.key]) span(w.segs, kOf(w, near), kOf(w, far), k => genSeg(w, k, true)); else span(w.segs, 1, 0);
    for (const k of w.vc.keys()) if (k < kOf(w, near) - 3 || k > kOf(w, far) + 3) w.vc.delete(k);
    for (const c of w.segs.values()) if (c){
      const e = c.edges;
      e.f.visible = !!P.eFrame; e.b.visible = !!P.eBack; e.d.visible = !!P.eDepth; e.w.visible = !!P.wire;
      e.fc.visible = !P.flCells; e.cl.visible = !!P.flCells; e.dt.visible = !!P.dots; e.fe.visible = !!P.flEdges; e.vx.visible = !!P.verts;
    }
  }
  const a = Math.floor(-near/LSEG), b = Math.floor(-(FAR_Z - travelled)/LSEG);
  if (P.links) span(LINKS, a, b, genLinks); else span(LINKS, 1, 0);
  if (P.neon) span(NEON, a, b, genNeon); else span(NEON, 1, 0);
}

/* ================= sound and beat ================= */
const S = {};
let t = 0, unit = 1, tempo = 120, hitWas = null, push = 0;
const BANDS = [null, null, null, 'kick', 'snare', 'hat'];
const sound = ()=>{ const s = window.Confluence && window.Confluence.sound; return s && s.on && s.on() ? s : null; };
function rest(){
  Object.assign(S, {bass:0, low:0, mid:0, high:0, energy:0, flash:0, boost:0, roll:0, rollVel:0, lastBeat:-9, beats:0, fov:P.fov, pulseZ:999, travel:P.speed, slot:null});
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

/* ================= one frame ================= */
function camAndUniforms(){
  /* camera */
  const HW = P.width/2, HH = P.height/2, margin = P.step + P.moveAmp;
  const camSh   = shapeAt(-travelled);
  const aheadSh = shapeAt(-travelled - 26);
  const sc = Math.max(0.2, camSh.s);
  const swayX = Math.min(P.sway, Math.max(0, HW*sc - margin - 1.5));
  const swayY = Math.min(P.sway*0.5, Math.max(0, HH*sc - margin - 1.2));

  // eye point in cross-section coordinates, then carried onto the path
  const ex = Math.sin(t*0.31)*swayX*0.8 + Math.sin(t*0.13)*swayX*0.4;
  const ey = HH*P.balance + P.eye*Math.max(0, HH - margin - 1) + Math.cos(t*0.24)*swayY;
  const cc = Math.cos(camSh.rot), ss = Math.sin(camSh.rot);
  const wx = ex*camSh.s*cc - ey*camSh.s*ss + camSh.cx;
  const wy = ex*camSh.s*ss + ey*camSh.s*cc + camSh.cy;
  camera.position.set(lerp(ex, wx, P.follow), lerp(ey, wy, P.follow), 0);

  const tc = Math.cos(aheadSh.rot), ts = Math.sin(aheadSh.rot);
  const ty0 = HH*P.balance;
  const tx = -ty0*aheadSh.s*ts + aheadSh.cx;
  const ty =  ty0*aheadSh.s*tc + aheadSh.cy;
  camera.up.set(0,1,0);
  camera.lookAt(lerp(0, tx, P.follow), lerp(ty0, ty, P.follow), -26);
  camera.rotateY(Math.sin(t*0.19)*0.05);
  camera.rotateX(Math.sin(t*0.27)*0.025);
  camera.rotateZ(S.roll*P.roll + Math.sin(t*0.12)*P.roll*0.28 + P.follow*camSh.rot);
  camera.fov = S.fov; camera.updateProjectionMatrix();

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
  U.uPulseZ.value = S.pulseZ;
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
  U.uSweep.value = (P.flMode === 3) ? lerp(FAR_Z, KILL_Z, sweep) : lerp(KILL_Z, FAR_Z, sweep);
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
  U.uNeonCol.value.set(P.neonCol);
  U.uNeonBright.value = P.neonBright * (1 + S.energy*P.neonAudio);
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
  UW.uOpacity.value  = U.uOpacity.value * P.wireAmt;
  UW.uPulseAmt.value = P.pulse * P.wireAmt;
}

function drawScene(dt, fresh){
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
  /* ---- glow ---- */
  brightMat.uniforms.tDiffuse.value = rtScene.texture;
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
  const doVeil = P.veil > 0.001;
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
  cu.uStreakCol.value.set(P.streakCol);
  if (!doFlare){ cu.tFlare.value = rtFl.texture; flareBlank(); }
  cu.tScene.value = rtScene.texture;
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
  if (W === lastW && H === lastH && (P.glowDepth > 0.001) === wantDepth) return false;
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
let have = false;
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
  for (let i = 150; i > 0; i--) stepState(1/60, t0 - (i-1)/60, beatAt(t0 - (i-1)/60), false);
  travelled = at*speed - n/30*S.travel;
  for (let i = 1; i <= n; i++){
    t = t0 + i/30;
    stepState(1/30, t, beatAt(t), i === n && !!sound());
    travelled += S.travel/30;
    if (i === n) travelled = at*speed;
    hallway(); camAndUniforms(); drawScene(1/30, i === 1);
    if (P.feedback > 0.001 || i === n) finish(1/30, i === 1);
  }
}
function render(out, f){
  renderer.resetState();
  const V = host.values, dt = Math.min(f.dt || 0, 0.1);
  for (const k in KIND) if (V[k] !== undefined) P[k] = dec(k, V[k]);
  unit = f.unit; tempo = f.tempo || 120;
  const sized = size(f.W, f.H), touched = edited(V);
  if (!have || sized || f.jumped || (dt <= 0 && (touched || push))){
    const hit = push && dt <= 0; if (hit) push = 0;
    seek(f.t, f.beats); have = true;
    if (hit){ beat(f.t, S.beats + 1); camAndUniforms(); drawScene(1/30, true); finish(1/30, true); }
  }
  else if (dt > 0){
    t = f.t;
    stepState(dt, t, f.beats, true);
    travelled += S.travel*dt;
    hallway(); camAndUniforms(); drawScene(dt, false); finish(dt, false);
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
  render, beat(){ push = 1; },
  dispose(){
    clearAll();
    [rtScene,rtBright,rtA,rtB,rtHA,rtHB,rtS1,rtS2,rtFl,rtV1,rtV2,rtOut,rtComp,fbA,fbB].forEach(x => x && x.dispose());
    [brightMat,blurMat,flareMat,compMat,copyMat,outMat,fadeMat,lineMat,wireMat,fillMat,faceMat,flashEdgeMat,dotMat,vertMat,neonMat,linkMat].forEach(m => m.dispose());
    renderer.resetState();
  }
};
}

export default {
  kind: 'corridor', name: 'Corridor', load: threshold.load,
  create(host){
    const E = engine(host);
    let n = 0;
    return {
      tabs: TABS,
      presets: Object.keys(PRESETS).map(name => ({name, values: presetVals(PRESETS[name])})),
      heavyKeys: HEAVY, heavy: k => NEEDS[k] || k === 'moveAmp',
      actions: [
        ['rebuild', 'New hallway', ()=> host.set('seed', 1 + Math.floor(hash1(++n*7.7 + (host.values.seed || 1)*3.1)*998))],
        ['beat', 'Beat', ()=> E.beat()]
      ],
      render: (out, f) => E.render(out, f),
      dispose: () => E.dispose(),
    };
  },
};
