'use strict';
/* Star Tunnel, the page: controls, presets, clocks and the camera. shaders.js says how the picture is made, render.js draws it. */
const pct = (v) => Math.round(v * 100) + '%', off = (f) => (v) => (v ? f(v) : 'off'), met = (v) => { v *= 10; const a = Math.abs(v); return a >= 1000 ? (v / 1000).toFixed(1) + ' km' : (a < 10 ? v.toFixed(1) : Math.round(v)) + ' m'; }, deg = (v) => Math.round(v) + '°', x2 = (v) => v.toFixed(2) + '×', int = (v) => String(Math.round(v)), secs = (v) => v.toFixed(1) + ' s', speed = (v) => (v ? Math.round(v * 10) + ' m/s' : 'still');
const thousand = (v) => (v ? Math.round(v) + 'k' : 'none');
const WAVE = { shape: ['wave', 'change'] }, CHG = { shape: 'change' }, FLOOR = { floor: 'on' }, MILK = { milky: '>0' }, NET = (v) => v.net > 0 || v.floor === 'on' && v.fnet > 0;
const WHEN = [['', 'By hand'], ['beat', 'Each beat'], ['2', '2 beats'], ['bar', 'Each bar'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat']];
const BEAM = { beam: '>0' };
const TABS = [
  { id: 'tunnel', name: 'Tunnel', groups: [
    { name: 'Shape', open: true, pin: true, rows: [
      { k: 'shape', label: 'Shape', options: [['tunnel', 'Tunnel'], ['wave', 'Curling wave'], ['change', 'Changes slowly']], value: 'change', seg: true, tip: 'Curling wave: the wall opens and rolls up over itself like a breaking wave. Changes slowly: it goes from one to the other and back. The Curl button (key C) turns it over by hand.' },
      { type: 'sub', text: 'Curl', when: WAVE },
      { k: 'curl', label: 'Curls up', min: 0, max: 1, step: .01, value: 1, format: off(pct), when: WAVE, tip: 'How far the wall rolls up.' },
      { k: 'curlbend', label: 'Bends away with it', min: -180, max: 180, step: 1, value: 30, format: (v) => (v ? deg(v) : 'off'), when: WAVE, tip: 'The further it curls, the more the tunnel sweeps to the side. Below 0: to the left.' },
      { k: 'curlroll', label: 'Leans with it', min: -180, max: 180, step: 1, value: 30, format: (v) => (v ? deg(v) : 'off'), when: WAVE, tip: 'The view tilts as the wall curls up.' },
      { k: 'curltime', label: 'There and back takes', min: 8, max: 240, step: 1, value: 90, format: (v) => int(v) + ' s', when: CHG },
      { k: 'curlrest', label: 'Stays a while', min: 0, max: 1, step: .01, value: .3, format: off(pct), when: CHG, tip: 'How long it keeps each shape before it changes again.' },
      { k: 'curllag', label: 'Changes from you on', min: -1, max: 1, step: .01, value: .25, format: (v) => (v ? pct(v) : 'off'), when: CHG, tip: 'Above 0 the change begins with you and runs down the tunnel. Below 0 it comes toward you.' },
      { type: 'sub', text: 'Size' },
      { k: 'radius', label: 'Radius', min: 3, max: 30, step: .1, value: 10, format: met },
      { k: 'long', label: 'Length', min: 60, max: 1500, step: 5, value: 420, format: met, tip: 'How far off the light at the end stands. You never reach it.' },
      { k: 'narrow', label: 'Width at the end', min: .1, max: 2, step: .01, value: .8, format: pct, neutral: 1 },
      { k: 'mouth', label: 'Opens toward you', min: 0, max: 3, step: .01, value: .25, format: off(pct), tip: 'Like the mouth of a trumpet.' },
      { k: 'sway', label: 'Rings lean', min: 0, max: 2, step: .01, value: .5, format: off(pct), tip: 'The rings are tilted and wavy instead of dead straight.' },
      { k: 'uneven', label: 'Uneven walls', min: 0, max: 2, step: .01, value: .25, format: off(pct) },
    ] },
    { name: 'Bends', open: true, rows: [
      { k: 'bend', label: 'Bends', min: 0, max: 360, step: 1, value: 0, format: off(deg), tip: 'How far the tunnel turns over its whole length. At 90° and more the light hides round the corner.' },
      { k: 'bendway', label: 'Toward', min: 0, max: 360, step: 1, value: 0, format: deg, when: { bend: '>0' }, tip: '0°: to the right. 90°: up. 180°: to the left.' },
      { k: 'wander', label: 'Winds about', min: 0, max: 2, step: .01, value: .1, format: off(pct), tip: 'The tunnel snakes as you fly.' },
      { k: 'twist', label: 'Twists', min: -360, max: 360, step: 1, value: 0, format: (v) => (v ? deg(v) : 'off'), tip: 'The whole tunnel, its floor too, screws round on its way to the end.' },
    ] },
  ] },
  { id: 'stars', name: 'Stars', groups: [
    { name: 'Stars', open: true, rows: [
      { k: 'many', label: 'Stars', min: 0, max: 800, step: 2, value: 260, format: thousand },
      { k: 'size', label: 'Size', min: .3, max: 5, step: .02, value: 1, format: x2 },
      { k: 'lit', label: 'Brightness', min: 0, max: 4, step: .01, value: 1, format: off(pct) },
      { k: 'big', label: 'Large ones', min: 0, max: 4, step: .01, value: 1, format: off(pct), tip: 'How many large stars with rays there are.' },
      { k: 'twinkle', label: 'Twinkle', min: 0, max: 1, step: .01, value: .3, format: off(pct) },
      { k: 'warm', label: 'Warm stars', min: 0, max: 1, step: .01, value: .2, format: off(pct) },
      { k: 'sparks', label: 'Sparks', min: 0, max: 1, step: .005, value: .02, format: off(pct), tip: 'Small embers among the white.' },
      { k: 'natural', label: 'Natural colours', min: 0, max: 1, step: .01, value: .85, format: off(pct), tip: 'The colours stars really have, from amber through cream and white to blue. Off: the ones picked in Colour.' },
    ] },
    { name: 'Starlight', open: true, rows: [
      { k: 'beam', label: 'Brightest stars', min: 0, max: 12, step: 1, value: 10, format: off(int), tip: 'A few stars so bright that they glow in the lens and light up the clouds around them.' },
      { k: 'beamlit', label: 'How bright', min: 0, max: 4, step: .01, value: 1, format: off(pct), when: BEAM },
      { k: 'beamglow', label: 'Lens glow', min: 0, max: 4, step: .01, value: 1, format: off(pct), when: BEAM },
      { k: 'beamray', label: 'Rays', min: 0, max: 3, step: .01, value: .4, format: off(pct), when: BEAM },
      { k: 'beamcloud', label: 'Lights the clouds', min: 0, max: 4, step: .01, value: 1, format: off(pct), when: BEAM, tip: 'The clouds round a bright star glow from inside, in its colour.' },
      { k: 'beamreach', label: 'Its light reaches', min: .2, max: 3, step: .01, value: 1, format: pct, when: BEAM },
      { k: 'beamhear', label: 'Swells with the music', min: 0, max: 2, step: .01, value: .6, format: off(pct), when: BEAM },
    ] },
    { name: 'Trails', open: true, rows: [
      { k: 'trails', label: 'Trails', min: 0, max: 300, step: 1, value: 150, format: thousand },
      { k: 'arc', label: 'Length round the wall', min: 0, max: 240, step: .5, value: 7, format: off((v) => v.toFixed(1) + '°'), tip: 'As with an open shutter: the longer, the more they close into rings.' },
      { k: 'along', label: 'Length along the tunnel', min: -60, max: 60, step: .1, value: 0, format: (v) => (v ? met(v) : 'off'), tip: 'Draws the trails out toward the light. With both lengths they run in spirals.' },
      { k: 'rush', label: 'Longer with speed', min: 0, max: 2, step: .01, value: .05, format: off((v) => v.toFixed(2) + ' s'), tip: 'The faster you fly, the further the trails are drawn out, as if the shutter stood open this long.' },
      { k: 'arcvar', label: 'Uneven lengths', min: 0, max: 1, step: .01, value: .8, format: off(pct) },
      { k: 'gather', label: 'Gather in rings', min: 0, max: 1, step: .01, value: .86, format: off(pct), tip: 'The stars line up behind one another, so the trails become broken rings.' },
      { k: 'traillit', label: 'Brightness', min: 0, max: 6, step: .01, value: 2, format: off(pct) },
      { k: 'threads', label: 'Fine threads', min: 0, max: 1, step: .01, value: 0, format: off(pct), tip: 'Brushed lines on the edge of the tunnel. They close it in like a wall.' },
    ] },
    { name: 'Milky Way', open: true, rows: [
      { k: 'milky', label: 'Milky Way', min: 0, max: 4, step: .01, value: 1.2, format: off(pct), tip: 'A bright band of star cloud that runs along the tunnel, deep into the sky.' },
      { k: 'milkstars', label: 'Stars in it', min: 0, max: .8, step: .01, value: .2, format: off(pct), when: MILK },
      { k: 'milkwide', label: 'Width', min: .01, max: .25, step: .005, value: .05, format: (v) => deg(v * 360), when: MILK },
      { k: 'milkat', label: 'Lies at', min: -180, max: 180, step: 1, value: -75, format: deg, when: MILK, tip: '0°: overhead. -90°: on the left.' },
      { k: 'milktwist', label: 'Winds round', min: -2, max: 2, step: .01, value: .25, format: (v) => (v ? v.toFixed(2) + '×' : 'off'), when: MILK, tip: 'How many times it goes round on the way to the end.' },
    ] },
  ] },
  { id: 'deep', name: 'Depth', groups: [
    { name: 'Depth', open: true, rows: [
      { k: 'deep', label: 'Stars reach out', min: 0, max: 1, step: .01, value: .7, format: off(pct), tip: 'How far the stars lie spread out behind the edge of the tunnel. Off: all of them on its edge, like a wall.' },
      { k: 'close', label: 'Stars close by', min: 0, max: .5, step: .005, value: .05, format: off(pct), tip: 'Stars that float inside the tunnel and come past you.' },
      { k: 'cluster', label: 'In clusters', min: 0, max: 1, step: .01, value: .7, format: off(pct), tip: 'Crowded in some places, empty in others.' },
      { k: 'sky', label: 'Far sky', min: 0, max: 3, step: .01, value: 1, format: off(pct), tip: 'Tiny stars endlessly far off, behind everything. They do not come nearer as you fly.' },
    ] },
    { name: 'Clouds', open: true, rows: [
      { k: 'cloud', label: 'Clouds', min: 0, max: 2, step: .01, value: 1, format: off(pct), tip: 'Clouds of dust and light round the tunnel, with real depth. They hide the stars behind them.' },
      { k: 'clthick', label: 'Dense', min: 0, max: 4, step: .01, value: 1, format: off(pct), when: { cloud: '>0' } },
      { k: 'clfar', label: 'Reach out', min: 0, max: 1, step: .01, value: .5, format: pct, when: { cloud: '>0' } },
      { k: 'cltorn', label: 'Torn', min: 0, max: 2, step: .01, value: 1, format: off(pct), when: { cloud: '>0' } },
      { k: 'cllit', label: 'Lit', min: 0, max: 4, step: .01, value: 1, format: off(pct), when: { cloud: '>0' }, tip: 'Off: black clouds, seen only by the stars they cover.' },
      { k: 'clturn', label: 'Turn with the stars', min: 0, max: 1, step: .01, value: .45, format: off(pct), when: { cloud: '>0' } },
      { k: 'clfine', label: 'Worked out', options: [['32', 'Quick'], ['48', 'Good'], ['80', 'Fine']], value: '48', seg: true, when: { cloud: '>0' } },
    ] },
  ] },
  { id: 'net', name: 'Grid', groups: [
    { name: 'Grid', open: true, flat: true, rows: [
      { k: 'net', label: 'On the walls', min: 0, max: 3, step: .01, value: 0, format: off(pct), tip: 'Fine rings and lines laid over the stars.' },
      { k: 'fnet', label: 'On the floor', min: 0, max: 3, step: .01, value: 0, format: off(pct), when: FLOOR },
      { k: 'netgap', label: 'Rings apart', options: [['1', '10 m'], ['2', '20 m'], ['4', '40 m'], ['8', '80 m'], ['16', '160 m']], value: '4', when: NET },
      { k: 'netn', label: 'Lines round', min: 4, max: 96, step: 1, value: 28, format: int, when: NET },
      { k: 'netfine', label: 'Finer lines between', min: 0, max: 1, step: .01, value: .5, format: off(pct), when: NET },
      { k: 'netbreak', label: 'Broken up', min: 0, max: 1, step: .01, value: .5, format: off(pct), when: NET },
      { k: 'netw', label: 'Line width', min: .3, max: 5, step: .05, value: 1, format: (v) => v.toFixed(1) + ' px', when: NET },
    ] },
  ] },
  { id: 'light', name: 'Light', groups: [
    { name: 'The end', open: true, rows: [
      { k: 'end', label: 'Light at the end', min: 0, max: 5, step: .01, value: 1, format: off(pct) },
      { k: 'reach', label: 'Reaches', min: .1, max: 4, step: .01, value: 1, format: pct, tip: 'How far it comes up the walls toward you.' },
      { k: 'mist', label: 'Mist before it', min: 0, max: 4, step: .01, value: 1, format: off(pct), tip: 'The air lights up toward the end, so the light has no hard edge.' },
      { k: 'dusk', label: 'Light on the walls', min: 0, max: 3, step: .01, value: .5, format: off(pct), tip: 'A faint light everywhere, so the walls do not go black.' },
    ] },
    { name: 'Rings of light', open: true, rows: [
      { k: 'ringon', label: 'Sent', options: WHEN, value: 'bar', tip: 'A ring of light runs down the tunnel and lights up the stars it passes. The Ring button (key R) sends one. Hits need a file playing in the Sound tab.' },
      { k: 'ringpow', label: 'Strength', min: 0, max: 4, step: .01, value: .8, format: off(pct) },
      { k: 'ringway', label: 'They run', options: [['away', 'Away from you'], ['near', 'Toward you']], value: 'away', seg: true },
      { k: 'ringtime', label: 'Takes', min: .3, max: 12, step: .05, value: 3.2, format: secs, tip: 'From one end to the other.' },
      { k: 'ringwide', label: 'Width', min: .5, max: 60, step: .5, value: 7, format: met },
      { k: 'bulge', label: 'The wall swells', min: -.5, max: .8, step: .01, value: .05, format: (v) => (v ? pct(v) : 'off'), tip: 'The tunnel widens where a ring passes. Below 0 it tightens.' },
    ] },
  ] },
  { id: 'floor', name: 'Floor', groups: [
    { name: 'Floor', open: true, flat: true, rows: [
      { k: 'floor', label: 'Floor', options: [['', 'Off'], ['on', 'On']], value: 'on', seg: true, tip: 'Off: stars all the way round, and you float in the middle. Key F.' },
      { k: 'floorat', label: 'Lies', min: .05, max: .98, step: .01, value: .5, format: (v) => pct(v) + ' down', when: FLOOR, tip: '0%: through the middle of the tunnel. 100%: at the very bottom.' },
      { k: 'mirror', label: 'Mirrors', min: 0, max: 2, step: .01, value: 1.3, format: off(pct), when: FLOOR },
      { k: 'blur', label: 'Rough', min: 0, max: 1, step: .01, value: .2, format: off(pct), when: FLOOR, tip: '0%: black glass. More: long soft streaks.' },
      { k: 'ripple', label: 'Ripples', min: 0, max: 1, step: .01, value: .12, format: off(pct), when: FLOOR },
      { k: 'ripsp', label: 'Ripple speed', min: 0, max: 4, step: .01, value: .6, format: x2, when: { floor: 'on', ripple: '>0' } },
      { k: 'puddles', label: 'Puddles', min: 0, max: 1, step: .01, value: .4, format: off(pct), when: FLOOR },
    ] },
  ] },
  { id: 'motion', name: 'Motion', groups: [
    { name: 'Flight', open: true, rows: [
      { k: 'fly', label: 'Flying speed', min: -60, max: 120, step: .5, value: 7, format: speed },
      { k: 'turn', label: 'Stars turn', min: -20, max: 20, step: .05, value: 1, format: (v) => (v ? v.toFixed(2) + ' / min' : 'still'), tip: 'Whole turns a minute. Below 0: the other way.' },
      { k: 'turnvar', label: 'Each ring its own pace', min: 0, max: 2, step: .01, value: .8, format: off(pct) },
    ] },
    { name: 'With the music', open: true, rows: [
      { k: 'hear', label: 'Follows the sound', min: 0, max: 3, step: .01, value: 1, format: off(pct), tip: 'With a file playing in the Sound tab: bass turns the tunnel, drives it on and lights it up, high notes make the stars twinkle.' },
      { k: 'surgeon', label: 'Surge', options: WHEN, value: 'kick', tip: 'A push forward and round. The Surge button (key S) gives one.' },
      { k: 'surge', label: 'How strong', min: 0, max: 4, step: .01, value: 1, format: off(pct) },
    ] },
  ] },
  { id: 'camera', name: 'Camera', groups: [
    { name: 'View', open: true, flat: true, rows: [
      { k: 'fov', label: 'Field of view', min: 20, max: 130, step: 1, value: 74, format: deg },
      { k: 'eye', label: 'Eye height', min: .05, max: 12, step: .01, value: .35, format: met, when: FLOOR },
      { k: 'high', label: 'Up or down', min: -.9, max: .9, step: .01, value: 0, format: pct, when: { floor: '' } },
      { k: 'aside', label: 'To the side', min: -.9, max: .9, step: .01, value: 0, format: pct },
      { k: 'ahead', label: 'Looks into the bend', min: 0, max: 1, step: .01, value: .55, format: off(pct) },
      { k: 'pitch', label: 'Looks up or down', min: -80, max: 80, step: .5, value: 9, format: deg },
      { k: 'yaw', label: 'Looks aside', min: -180, max: 180, step: 1, value: 0, format: deg },
      { k: 'roll', label: 'Leans', min: -180, max: 180, step: 1, value: 0, format: deg },
      { k: 'rollsp', label: 'Constant roll', min: -60, max: 60, step: .5, value: 0, format: (v) => (v ? v.toFixed(1) + '°/s' : 'off') },
      { k: 'drift', label: 'Drifts', min: 0, max: 3, step: .01, value: .5, format: off(pct) },
      { k: 'follow', label: 'Follows the pointer', min: 0, max: 1, step: .01, value: .2, format: off(pct) },
    ] },
  ] },
  { id: 'colour', name: 'Colour', groups: [
    { name: 'Colours', open: true, flat: true, rows: [
      { colors: [{ k: 'c_cold', label: 'Stars', value: '#a9cdff' }, { k: 'c_warm', label: 'Warm stars', value: '#ffc890' }, { k: 'c_spark', label: 'Sparks', value: '#ff5a2a' }] },
      { colors: [{ k: 'c_end', label: 'Light at the end', value: '#dcebff' }, { k: 'c_wall', label: 'Walls', value: '#6f93bd' }, { k: 'c_ring', label: 'Rings of light', value: '#bcd8ff' }] },
      { colors: [{ k: 'c_milk', label: 'Milky Way', value: '#a9bfee' }, { k: 'c_milk2', label: 'Its warm heart', value: '#ffdcc4' }, { k: 'c_net', label: 'Grid', value: '#9cc4ff' }] },
    ] },
  ] },
  { id: 'finish', name: 'Finish', groups: [
    { name: 'Film', open: true, flat: true, rows: [
      { k: 'expo', label: 'Exposure', min: .1, max: 5, step: .01, value: 1.3, format: x2 },
      { k: 'glow', label: 'Glow', min: 0, max: 3, step: .01, value: .7, format: off(pct) },
      { k: 'glowwide', label: 'Spreads', min: .2, max: .9, step: .01, value: .66, format: pct },
      { k: 'contrast', label: 'Contrast', min: 0, max: 1, step: .01, value: .5, format: off(pct) },
      { k: 'sat', label: 'Saturation', min: 0, max: 2, step: .01, value: 1, format: pct, neutral: 1 },
      { k: 'vig', label: 'Dark corners', min: 0, max: 1, step: .01, value: .35, format: off(pct) },
      { k: 'sharp', label: 'Drawn at', options: [['1', 'Full size'], ['1.5', 'Two thirds'], ['2', 'Half']], value: '1', seg: true, tip: 'Smaller is quicker. A video is always drawn at full size.' },
    ] },
  ] },
];
const DARK = { reach: 2.4, end: 1.6, dusk: 1.4 };
const PRESETS = [
  { name: 'Star tunnel', desc: 'Rings of stars over a dark wet floor; slowly the walls roll up into a wave, and open again.', values: {} },
  { name: 'Ring of trails', desc: 'The tunnel alone: broken rings of stars, the Milky Way on the wall.', values: { shape: 'tunnel' } },
  { name: 'Starlight', desc: 'A handful of brilliant stars, amber and blue, each lighting the cloud it hangs in.', values: { shape: 'tunnel', beam: 12, beamlit: 1.4, beamcloud: 1.25, beamreach: 1.1, beamglow: 1.3, trails: 40, traillit: 1.4, many: 300, cloud: 1.3, milky: .6, end: .45, dusk: .3, arc: 4, fly: 5, turn: .6, ripple: .08, blur: .12 } },
  { name: 'Curling wave', desc: 'The sky rolls up over itself, with embers among the stars, and the light lies round the corner.', values: { ...DARK, shape: 'wave', floor: '', trails: 70, arc: 14, milky: .4, sparks: .05, turn: .7, fly: 4, traillit: 1.9, deep: .6 } },
  { name: 'Drawn in lines', desc: 'A fine grid of rings and lines, on the walls and the floor.', values: { shape: 'tunnel', net: 1.3, fnet: 1.3, trails: 30, milky: .5, mouth: .7, dusk: .7, ripple: .05, blur: .1, warm: .05, sparks: 0 } },
  { name: 'Into the light', desc: 'Fast: every star is drawn out toward the end.', values: { shape: 'tunnel', floor: '', fly: 60, turn: .4, arc: 0, along: 2, rush: .35, gather: 0, traillit: 2.4, trails: 160, many: 120, milky: 0, end: 1.5, reach: 1.6, pitch: 0, ringon: 'beat', ringtime: 1.6, warm: .1, sparks: 0 } },
  { name: 'Long exposure', desc: 'The shutter stays open: the trails close into thin, whole rings.', values: { shape: 'tunnel', arc: 130, gather: .97, trails: 60, many: 160, traillit: 3, milky: .5, turn: .5, fly: 3, arcvar: .5, blur: .1, ripple: .06 } },
  { name: 'Corkscrew', desc: 'Trails and Milky Way wind round in one long spiral.', values: { shape: 'tunnel', floor: '', arc: 26, along: 22, gather: .5, trails: 90, traillit: 2.6, milktwist: 1.4, milky: 2, milkstars: .35, turn: 1.6, fly: 12, pitch: 0, bend: 40, bendway: 60 } },
  { name: 'Embers', desc: 'A dark wave full of glowing sparks.', values: { ...DARK, shape: 'wave', floor: '', trails: 90, traillit: 2.4, arc: 6, warm: .7, sparks: .35, milky: 0, c_cold: '#ffdcc0', c_warm: '#ff9a4a', c_spark: '#ff3a12', c_end: '#ffd9a8', c_wall: '#8a5a44', c_ring: '#ff9a5a', natural: .3, turn: .8, fly: 4 } },
  { name: 'Violet night', desc: 'The colours of the violet sky over the dunes.', values: { dusk: 1.8, milky: 1.8, c_cold: '#a9b4ff', c_warm: '#ff9ad0', c_spark: '#ffb060', c_end: '#e4d4ff', c_wall: '#6a4ad0', c_milk: '#7a8cff', c_milk2: '#ffb4d8', c_ring: '#c8a8ff', natural: .25, warm: .35, arc: 14 } },
  { name: 'Over the top', desc: 'The tunnel loops up and back over your head, with its floor.', values: { shape: 'tunnel', bend: 200, bendway: 90, wander: 0, long: 340, ...DARK, ahead: .25, pitch: 14, fov: 84 } },
  { name: 'Still lake', desc: 'The floor is black glass through the middle: every ring closes in its mirror.', values: { shape: 'tunnel', floorat: .12, blur: 0, ripple: .03, puddles: 0, mirror: 1.5, pitch: 2, turn: .5, fly: 3, arc: 12 } },
  { name: 'Heartbeat', desc: 'Almost dark; each beat a ring of light runs down the tunnel and the walls swell.', values: { shape: 'tunnel', ringon: 'beat', ringpow: 2.2, ringtime: 2.4, ringwide: 5, bulge: .22, lit: .55, traillit: .9, milky: .3, dusk: .25, end: .7, net: .25, surgeon: 'beat', surge: .5 } },
];

// ---------------------------------------------------------------- actions
let paused = false;
const S = { t: 0, z: 0, turn: 0, band: 0, chg: .08, flip: 0, flipAt: 0, rip: 0, roll: 0, push: 0, rings: [], low: 0, high: 0 };
function togglePause() { paused = !paused; panel.barLabel('pause', paused ? 'Play' : 'Pause'); }
const strength = (a, s) => (typeof s === 'number' ? s : 1);
function doRing(a, s) { if (S.rings.length > 7) S.rings.shift(); S.rings.push({ t: 0, s: strength(a, s), near: V.ringway === 'near' }); }
function doSurge(a, s) { S.push = Math.min(6, S.push + V.surge * strength(a, s)); }
function doCurl() { S.flip = S.flip ? 0 : 1; }
function doFloor() { panel.set('floor', V.floor ? '' : 'on'); }

const panel = Confluence.createPanel({
  chain: true, grid: true, chainQuiet: true,
  quiet: {
    hero: ['curl', 'radius', 'long', 'narrow', 'mouth', 'many', 'size', 'lit', 'big', 'natural', 'beamlit', 'beamglow', 'beamray', 'beamcloud', 'beamreach', 'trails', 'arc', 'along', 'gather', 'threads', 'milky', 'milkwide', 'deep', 'close', 'cluster', 'cloud', 'clthick', 'cllit', 'net', 'fnet', 'netfine', 'netbreak', 'end', 'reach', 'mist', 'dusk', 'ringpow', 'ringwide', 'bulge', 'mirror', 'blur', 'ripple', 'fly', 'turn', 'hear', 'surge', 'fov', 'expo', 'glow', 'contrast'],
    line: ['bendway', 'twist', 'milkat', 'pitch', 'yaw', 'roll', 'curlbend', 'curlroll'], value: ['netn'],
    tint: (gid) => ({ tunnel: '#8fb7e6', stars: '#f0d88e', deep: '#b9a8ee', net: '#8fd3c1', light: '#e6c3a3', floor: '#8fc7e6', motion: '#8fd3c1', camera: '#aeb4ee', colour: '#e6b3c6', finish: '#eeb8cc' })[gid.split('/')[0]] || null },
  title: 'Star Tunnel', storageKey: 'star-tunnel-2', tempo: 90, tabs: TABS, presets: PRESETS, lfoTab: 'motion',
  shortcuts: { ' ': { label: 'Pause', run: togglePause }, r: { label: 'Ring of light', run: doRing }, s: { label: 'Surge', run: doSurge }, c: { label: 'Curl or uncurl', run: doCurl }, f: { label: 'Floor on or off', run: doFloor } },
  bar: [{ id: 'pause', label: 'Pause', icon: 'pause', run: togglePause, key: 'Space' }, '|', { label: 'Ring', run: doRing, key: 'R', group: 'Rings of light' }, { label: 'Surge', run: doSurge, key: 'S', group: 'With the music' }, { label: 'Curl', run: doCurl, key: 'C', group: 'Shape' }, { label: 'Floor', run: doFloor, key: 'F', group: 'Floor › Floor', pad: true }],
  reactions: [['ring', 'Ring of light', doRing], ['surge', 'Surge', doSurge], ['curl', 'Curl or uncurl', doCurl], ['floor', 'Floor on or off', doFloor]],
  isPaused: () => paused,
  onPreset: () => { Object.assign(S, { turn: 0, band: 0, chg: .08, flip: 0, flipAt: 0, roll: 0, push: 0, rings: [] }); },
});
const V = panel.values; panel.refresh();

// ---------------------------------------------------------------- the picture
const canvas = document.getElementById('c'), R = makeStarRenderer(canvas); if (!R) document.getElementById('no').hidden = false;
const RENDERING = /[?&]render=(?!drive)/.test(location.search), D = Math.PI / 180;
const mouse = [0, 0], lean = [0, 0], held = [0, 0]; let drag = null;
canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; try { canvas.setPointerCapture(e.pointerId); } catch {} });
addEventListener('pointermove', (e) => { mouse[0] = e.clientX / innerWidth - .5; mouse[1] = .5 - e.clientY / innerHeight; if (drag) { held[0] += (drag[0] - e.clientX) / innerHeight * 70; held[1] = Math.max(-85, Math.min(85, held[1] + (e.clientY - drag[1]) / innerHeight * 70)); drag = [e.clientX, e.clientY]; } });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { drag = null; });
const lin = (h) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2)), smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * x * (x * (x * 6 - 15) + 10); };

let last = performance.now(), fps = 60, beats0 = 0, hits0 = {};
function step(dt) {
  const b = panel.beats(), C = Confluence.sound, hs = C && C.hits ? C.hits() : {}, over = (n) => Math.floor(b / n) !== Math.floor(beats0 / n);
  const due = (on) => (on === 'beat' ? over(1) : on === '2' ? over(2) : on === 'bar' ? over(4) : !!on && hs[on] !== undefined && hits0[on] !== undefined && hs[on] !== hits0[on]);
  if (due(V.ringon)) doRing(); if (due(V.surgeon)) doSurge(); beats0 = b; hits0 = { ...hs };
  const ease = (was, k) => { const v = C && C.level && V.hear > 0 ? C.level(k) || 0 : 0; return was + (v - was) * Math.min(1, dt * (v > was ? 18 : 4)); }; S.low = ease(S.low, 'bass'); S.high = ease(S.high, 'high');
  S.push *= Math.exp(-dt * 2.2); const more = S.push * 2.2 + S.low * V.hear * 1.2, way = (v) => (v < 0 ? -1 : 1), dz = dt * (V.fly + way(V.fly) * more * 6), du = dt * (V.turn / 60 + way(V.turn) * more * .018);
  S.speed = dt > 0 ? dz / dt : 0; S.t += dt; S.z += dz; S.turn += du; S.band = (S.band + du + dz * V.milktwist / V.long) % 1; S.chg += dt / V.curltime; S.rip += dt * V.ripsp; S.roll = V.rollsp ? (S.roll + dt * V.rollsp) % 360 : S.roll * Math.exp(-dt * 2);
  S.flipAt += (S.flip - S.flipAt) * (1 - Math.exp(-dt * 1.1)); for (const r of S.rings) r.t += dt; S.rings = S.rings.filter((r) => r.t < V.ringtime * 1.15);
}
/** How far the wall is curled up, 0..1; x: 0 here, 1 at the far end. */
function curlAt(x) {
  let c = V.shape === 'wave' ? 1 : V.shape === 'change' ? smooth((.5 - .5 * Math.cos((S.chg - x * V.curllag * .25) * 2 * Math.PI) - .5) / (1 - .85 * V.curlrest) + .5) : 0; c += (1 - 2 * c) * S.flipAt; return c * (V.shape === 'tunnel' ? 1 : V.curl);
}
const path = new Float32Array(256 * 3 * 4), F = { path };
/** The way ahead: its place and its two directions across, at 256 spots from a little behind you to the end. Returns where it is `look` metres on. */
function wayAhead(curl) {
  const L = V.long, back = 2 * V.radius, ds = (L + back) / 255, a = V.bendway * D, bx = (V.bend * Math.cos(a) + (V.shape === 'tunnel' ? 0 : V.curlbend * curl)) * D / L, by = V.bend * Math.sin(a) * D / L, tw = V.twist * D / L, n0 = Math.round(back / ds), w = V.wander * 2.2 / L;
  const put = (i, p, r, u) => { const o = i * 4; path.set(p, o); path.set(r, 1024 + o); path.set(u, 2048 + o); }, mid = [];
  for (const dir of [1, -1]) {
    let p = [0, 0, 0], f = [0, 0, 1], r = [1, 0, 0], u = [0, 1, 0]; const turn = (x, y, k) => { const c = Math.cos(k), s = Math.sin(k); return [x.map((v, i) => v * c + y[i] * s), y.map((v, i) => v * c - x[i] * s)]; };
    for (let i = n0; i >= 0 && i < 256; i += dir) {
      const d = (i - n0) * ds, s = S.z + d, far = Math.min(1, Math.max(0, d) / (V.radius * 3));           // straight where you are, so you stay in its middle
      put(i, p, r, u); mid[i] = p; const kx = (bx + w * (Math.sin(s / 61) + .6 * Math.sin(s / 37 + 2))) * far, ky = (by + w * .6 * (Math.sin(s / 53 + 1) + .5 * Math.sin(s / 29))) * far, e = ds * dir;
      [f, r] = turn(f, r, kx * e); [f, u] = turn(f, u, ky * e); [r, u] = turn(r, u, tw * far * e); p = p.map((v, k) => v + f[k] * e);
    }
  }
  return (look) => mid[Math.max(0, Math.min(255, n0 + Math.round(look / ds)))];
}
/** The brightest stars, in the straight space (local() in the shaders, without its small unevenness): each comes toward you, passes, and is another one the next time. */
const LAMPS = [[1, .62], [.8, .1], [.66, .35], [.93, .88], [.72, .5], [1, .2], [.58, .75], [.86, .42], [.77, .02], [.97, .7], [.62, .27], [.9, .56]];
const HEAT = [[0, 1.25, .5, .14], [.4, 1.1, .8, .46], [.62, 1, .97, .94], [1, .42, .62, 1.3]], dice = (a, b) => { let x = Math.imul(a + 77, 374761393) ^ Math.imul(b + 1013, 668265263); x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
function heat(t) { let i = 0; while (i < 2 && t > HEAT[i + 1][0]) i++; const a = HEAT[i], b = HEAT[i + 1], k = (t - a[0]) / (b[0] - a[0]); return [1, 2, 3].map((n) => a[n] + (b[n] - a[n]) * k); }
function lamps(c0, c1, music) {
  const R = V.radius, L = V.long, at = new Float32Array(48), col = new Float32Array(48), mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, cold = lin(V.c_cold), warm = lin(V.c_warm);
  for (let i = 0; i < V.beam; i++) {
    const span = LAMPS[i][0] * (L * .8 + 1.2 * R), y = LAMPS[i][1] - (S.z + 250) / span, n = -Math.floor(y), f = y + n, h = (k) => dice(i * 31 + k, n), d = f * span - 1.2 * R, e = Math.max(0, Math.min(1, d / L)), a = mix(c0, c1, e), out = .12 + .95 * h(1);
    let v = h(2) + (S.turn + .7) * (1 + V.turnvar * (h(3) - .5) + (Math.exp(-out * .5) - 1) * .7); v -= Math.floor(v);
    const ph = mix(-Math.PI + 2 * Math.PI * v, -1.745 + 12.741 * v, a), r = R * mix(1, 2.8 * Math.exp(-2.17 * v), a) * (1 + V.mouth * Math.exp(-Math.max(d, 0) / (2.2 * R))) * mix(1, V.narrow, e * e * (3 - 2 * e)) * Math.exp(out * mix(1, .07 + .93 * (1 - ss(0, .3, v)), a));
    const shown = ss(0, .05, f) * (1 - ss(.8, 1, f)) * mix(1, ss(-.01, .05, v) * (1 - ss(.9, 1, v)), ss(0, .12, a));
    at.set([Math.sin(ph) * r, Math.cos(ph) * r, d, shown * V.beamlit * (.6 + 1.1 * h(4) * h(4)) * (1 + music * V.beamhear * 1.5)], i * 4);
    const isWarm = h(5) < .25 + V.warm * .8, own = isWarm ? warm : cold, real = heat(isWarm ? .12 + .3 * h(6) : .76 + .24 * h(6)); col.set([...own.map((x, k) => mix(x, real[k], V.natural)), h(7)], i * 4);
  }
  return [at, col];
}
const SPANS = [.1, .16, .24, .36, .5, .68, .84, 1];
function frame(now) {
  const dt = Math.min((now - last) / 1000, .1); last = now; fps += (1 / Math.max(dt, 1e-3) - fps) * .05; panel.tick(dt);
  if (!R) { requestAnimationFrame(frame); return; }
  if (!paused) step(dt);
  let k = Math.min(devicePixelRatio, 3) / (RENDERING ? 1 : +V.sharp); const cap = R.phone ? 1.3e6 : 3.7e6, px = innerWidth * innerHeight * k * k; if (!RENDERING && px > cap) k *= Math.sqrt(cap / px);
  const w = Math.max(2, Math.round(innerWidth * k)), h = Math.max(2, Math.round(innerHeight * k)), a = w / h; R.size(w, h);
  const r = V.radius, L = V.long, c0 = curlAt(0), c1 = curlAt(1), at = wayAhead((c0 + c1) / 2), on = V.floor === 'on', lead = smooth(c0 / .7), t = S.t, dr = V.drift, wob = (i, f) => Math.sin(t * f + i) * .6 + Math.sin(t * f * 2.3 + i * 2.1) * .3;
  F.uFloorOn = on ? 1 : 0; F.uFloorY = on ? -r * V.floorat : -1e4;
  // you stand in the middle, or, when the wall rolls up, between its coils
  const cx = r * (V.aside * .9 + .88 * lead) + dr * .25 * wob(1, .31), cy = on ? F.uFloorY + Math.min(V.eye, r * (V.floorat + .7)) + dr * .02 * wob(2, .43) : r * (V.high * .9 - .34 * lead) + dr * .25 * wob(2, .37);
  const ease = 1 - Math.exp(-dt * 3); lean[0] += (mouse[0] * V.follow * 50 - lean[0]) * ease; lean[1] += (mouse[1] * V.follow * 34 - lean[1]) * ease; if (!drag) { const e = Math.exp(-dt * 1.4); held[0] *= e; held[1] *= e; }
  const look = at(L * .45), ly = Math.atan2(look[0], look[2]) * V.ahead, lp = Math.atan2(look[1], Math.hypot(look[0], look[2])) * V.ahead;
  const yaw = ly + (V.yaw + lean[0] + held[0] + dr * 1.6 * wob(3, .23)) * D, pit = Math.max(-1.55, Math.min(1.55, lp + (V.pitch + (on ? 0 : 6 * lead) + lean[1] + held[1] + dr * 1.1 * wob(4, .29)) * D)), rl = (V.roll + S.roll + (V.shape === 'tunnel' ? 0 : V.curlroll * lead * (on ? .35 : 1)) + dr * 1.2 * wob(5, .19)) * D;
  const f = [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit)], x = [Math.cos(yaw), 0, -Math.sin(yaw)], u = [f[1] * x[2] - f[2] * x[1], f[2] * x[0] - f[0] * x[2], f[0] * x[1] - f[1] * x[0]], c = Math.cos(rl), s = Math.sin(rl), hh = Math.tan(Math.min(140, V.fov) * D / 2) * (a < 1 ? 1 + (1 - a) * .35 : 1);
  const up = u[1] < 0 ? u.map((v) => -v) : u; Object.assign(F, { uCam: [cx, cy, 0], uFwd: f, uRight: x.map((v, i) => v * c + up[i] * s), uUp: up.map((v, i) => v * c - x[i] * s), uLens: [hh * a, hh] });
  const wrap = (v, m) => v - Math.floor(v / m) * m, low = S.low * V.hear, lean2 = Math.atan2(Math.abs(V.along) + .001, V.arc / 360 * 2 * Math.PI * r + .002);
  F.uTube = [r, L, V.narrow, V.mouth]; F.uForm = [V.sway, V.uneven, wrap(S.z, 4096), V.bulge]; F.uCurl = [c0, c1]; F.uRingW = V.ringwide;
  F.uRings = new Float32Array(32); S.rings.forEach((g, i) => { const e = g.t / V.ringtime, d = (g.near ? 1 - e : e) * (L + 2 * V.ringwide) - V.ringwide; F.uRings[i * 4] = d; F.uRings[i * 4 + 1] = g.s * V.ringpow * Math.min(1, e * 12) * (1 - smooth((e - .8) / .3)); });
  F.uLen = SPANS.map((q) => q * (L + 1.2 * r)); F.uCame = F.uLen.flatMap((q) => [Math.floor(S.z / q), wrap(S.z, q) / q]);
  F.uStar = [V.size * 2.1 * h / 1080, V.lit, V.twinkle, S.t % 5000]; F.uTrail = [V.arc / 360, V.along + V.rush * S.speed * .5, V.gather, V.arcvar]; F.uMove = [S.turn, V.turnvar, S.high * V.hear, V.milky > 0 ? V.milkstars : 0]; F.uTint = [V.warm, V.sparks, V.big, V.traillit * Math.min(1, Math.pow(80 / Math.max(1, V.trails * (V.arc / 360 * 6.28 * r + Math.abs(F.uTrail[1]))), .7))];      // long trails share their light out, as on film
  { const e = at(L); F.uHalo = Math.pow(Math.min(1, Math.hypot(...e) / L), 14); } F.uMist = V.mist; F.uEnd = [V.end * (1 + low * .5), V.reach, V.threads, V.dusk * .1]; F.uBand = [wrap(S.band + V.milkat / 360 + .5, 1), V.milktwist / L, V.milkwide, V.milky]; F.uWall = [Math.cos(lean2) ** 2, Math.sin(lean2) ** 2, low, wrap(S.turn, 1)];
  { const k = S.turn * V.clturn * 2 * Math.PI; F.uCloud = [V.cloud, V.cloud > 0 ? V.clthick : 0, V.clfar, V.cltorn]; F.uCloud2 = [Math.cos(k), Math.sin(k), V.cllit, 1]; F.uDeep = [V.deep, V.close, V.cluster, V.sky]; F.steps = +V.clfine; F.sky = V.sky > 0 ? (on ? 120000 : 60000) : 0; { const n = Math.hypot(...look) || 1; F.uPole = look.map((v) => v / n); } }
  [F.uLamp, F.uLampC] = lamps(c0, c1, low); F.lamps = V.beamlit > 0 ? V.beam : 0; F.uBeam = [V.beamglow, V.beamray, V.beam && V.cloud ? V.beamcloud : 0, V.beamreach]; F.uNat = V.natural;
  F.uNet = [V.net, +V.netgap, V.netn, V.netw]; F.uNet2 = [V.netfine, V.netbreak, Math.max(.6, h / 1080), 0]; F.uWet = [V.mirror, V.blur, V.ripple, S.rip % 4096]; F.uFl = [V.fnet, V.puddles, 0, 0];
  for (const [q, n] of [['uCold', 'c_cold'], ['uWarm', 'c_warm'], ['uSpark', 'c_spark'], ['uEndC', 'c_end'], ['uWallC', 'c_wall'], ['uRingC', 'c_ring'], ['uMilkA', 'c_milk'], ['uMilkB', 'c_milk2'], ['uNetC', 'c_net']]) F[q] = lin(V[n]);
  F.uFilm = [V.expo, V.contrast, V.sat, V.vig]; F.uFilm2 = [V.glow, 0, S.t, 0]; F.wide = V.glowwide; F.dots = Math.round(V.many * 1000 * (R.phone ? .5 : 1)); F.trails = Math.round(V.trails * 1000 * (R.phone ? .5 : 1));
  R.draw(F); panel.status(paused ? 'Paused' : Math.round(fps) + ' fps'); requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
