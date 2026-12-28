'use strict';
/* Neon Field, the page: controls, presets, clocks and the loop. bars.js makes the field, render.js draws it. */
const pct = (v) => Math.round(v * 100) + '%', off = (f) => (v) => (v ? f(v) : 'off'), m1 = (v) => (Math.abs(v) < 10 ? v.toFixed(1) : Math.round(v)) + ' m', m2 = (v) => v.toFixed(2) + ' m', deg = (v) => Math.round(v) + '°', x2 = (v) => v.toFixed(2) + '×', int = (v) => String(Math.round(v));
const COLS = [['c_one', 'First'], ['c_two', 'Second'], ['c_three', 'Third']];
const PALS = [
  { name: 'Deep teal', colors: ['#12a6cc', '#1fd0d8', '#0f6fd6'] }, { name: 'Red room', colors: ['#ff1a16', '#ff3c12', '#c8102e'] }, { name: 'Ice and ember', colors: ['#27b4ff', '#ff5a1c', '#e9f4ff'] },
  { name: 'Magenta', colors: ['#ff1f8f', '#7a3cff', '#1fb6ff'] }, { name: 'Acid', colors: ['#a6ff1f', '#18e07a', '#f5ff6a'] }, { name: 'Tungsten', colors: ['#ff9a3c', '#ffc47a', '#ff6a1a'] }, { name: 'White', colors: ['#cfe2ff', '#ffffff', '#ffe6c8'] },
];
const pal = (i) => ({ c_one: PALS[i].colors[0], c_two: PALS[i].colors[1], c_three: PALS[i].colors[2] });
const net = { net: 'on' }, notRing = { layout: ['field', 'rows'] }, isRing = { layout: 'ring' };
const TABS = [
  { id: 'field', name: 'Field', groups: [
    { name: 'Layout', open: true, pin: true, rows: [
      { k: 'layout', label: 'Layout', options: [['field', 'Scattered'], ['rows', 'Rows'], ['ring', 'Rings']], value: 'field', seg: true, tip: 'Scattered: loose, on both sides of an open way. Rows: two clean lines or more. Rings: each row is a circle or a gate you fly through.' },
      { type: 'sub', text: 'Place' },
      { k: 'across', label: 'Bars in a row', min: 1, max: 24, step: 1, value: 2, format: int, tip: 'How many copies stand side by side, or round the ring. 3 or 4 in a ring make gates.' },
      { k: 'gap', label: 'Rows apart', min: .5, max: 12, step: .1, value: 2.4, format: m1 },
      { k: 'lane', label: 'Open way', min: .3, max: 10, step: .05, value: 1.7, format: m1, tip: 'How far the first bars stand from the middle. In rings: how wide the ring is.' },
      { k: 'side', label: 'Side by side', min: .3, max: 8, step: .05, value: 4.6, format: m1, when: notRing, tip: 'The distance from one bar to the next, going outward.' },
      { k: 'loose', label: 'Loose', min: 0, max: 1, step: .01, value: 0, format: off(pct), when: { layout: ['rows', 'ring'] }, tip: 'Moves each bar a little off its place.' },
      { k: 'vee', label: 'Swept back', min: -2, max: 2, step: .02, value: 0, format: (v) => v ? v.toFixed(2) : 'off', when: notRing, tip: 'Outer bars stand further back (or nearer), so a row becomes an arrow.' },
      { k: 'wind', label: 'Winding way', min: 0, max: 8, step: .1, value: 0, format: off(m1), tip: 'The way through the field bends left and right, and the camera with it.' },
      { k: 'far', label: 'Seen as far as', min: 10, max: 120, step: 1, value: 46, format: m1 },
    ] },
    { name: 'Bar', open: true, rows: [
      { k: 'len', label: 'Length', min: .1, max: 12, step: .05, value: 1.75, format: m1 },
      { k: 'lenvar', label: 'Uneven lengths', min: 0, max: 1, step: .01, value: .55, format: off(pct) },
      { k: 'thick', label: 'Thickness', min: 1, max: 40, step: .5, value: 5, format: (v) => v.toFixed(1) + ' cm' },
      { k: 'hang', label: 'Height', min: 0, max: 8, step: .05, value: 1.55, format: m1, tip: 'Where the middle of a bar hangs.' },
      { k: 'hangvar', label: 'Uneven heights', min: 0, max: 3, step: .02, value: .5, format: off(m1) },
      { k: 'heave', label: 'Rise and fall', min: 0, max: 3, step: .02, value: 0, format: off(m1), tip: 'Bars ride up and down in a wave that runs through the field.' },
      { k: 'heavelen', label: 'Wave length', min: 2, max: 40, step: 1, value: 12, format: (v) => int(v) + ' rows', when: { heave: '>0' } },
      { k: 'heavesp', label: 'Wave speed', min: -2, max: 2, step: .01, value: .3, format: x2, when: { heave: '>0' } },
    ] },
  ] },
  { id: 'turning', name: 'Turning', groups: [
    { name: 'Copies', open: true, rows: [
      { k: 'turn', label: 'Turned', min: -180, max: 180, step: 1, value: 0, format: deg, tip: 'All bars, like the hand of a clock.' },
      { k: 'turnrow', label: 'Each row further', min: -45, max: 45, step: .5, value: 0, format: (v) => v.toFixed(1) + '°', tip: 'Every row is turned this much more than the one before it: a twist through the field.' },
      { k: 'turnside', label: 'Each copy further', min: -90, max: 90, step: 1, value: 0, format: deg, tip: 'The same, from one bar to the next within a row.' },
      { k: 'rowturn', label: 'Ring twist', min: -45, max: 45, step: .5, value: 0, format: (v) => v.toFixed(1) + '°', when: isRing, tip: 'Each whole ring or gate is turned this much further than the one before.' },
      { k: 'turnrnd', label: 'At random', min: 0, max: 1, step: .01, value: 0, format: off(pct) },
      { k: 'mirror', label: 'Left and right', options: [['same', 'Alike'], ['mirror', 'Mirrored']], value: 'mirror', seg: true, when: notRing },
      { k: 'pivot', label: 'Turns round its', options: [['mid', 'Middle'], ['foot', 'Foot'], ['top', 'Top']], value: 'mid', seg: true },
      { k: 'tip', label: 'Tipped toward you', min: -90, max: 90, step: 1, value: 0, format: deg },
      { k: 'tiprow', label: 'Tip, each row further', min: -45, max: 45, step: .5, value: 0, format: (v) => v.toFixed(1) + '°' },
    ] },
    { name: 'Movement', open: true, rows: [
      { k: 'spinway', label: 'Moves', options: [['on', 'On and on'], ['steps', 'In steps'], ['swing', 'To and fro']], value: 'on', seg: true },
      { k: 'spin', label: 'Turn speed', min: -60, max: 60, step: .5, value: 0, format: (v) => v ? v.toFixed(1) + ' / min' : 'still', when: { spinway: 'on' }, tip: 'Whole turns a minute.' },
      { k: 'spinsize', label: 'How far', min: 0, max: 360, step: 5, value: 90, format: deg, when: { spinway: ['steps', 'swing'] } },
      { k: 'spinbeats', label: 'Every', options: [['0', 'Still'], ['1', '1 beat'], ['2', '2 beats'], ['4', '1 bar'], ['8', '2 bars'], ['16', '4 bars']], value: '4', when: { spinway: ['steps', 'swing'] } },
      { k: 'lagrow', label: 'Later, row by row', min: -.25, max: .25, step: .005, value: 0, format: (v) => v ? pct(v) : 'off', tip: 'Each row starts a little after the one before it, so the movement runs through the field like a wave.' },
      { k: 'lagside', label: 'Later, copy by copy', min: -.5, max: .5, step: .005, value: 0, format: (v) => v ? pct(v) : 'off' },
      { k: 'tipspin', label: 'Tips over as well', options: [['', 'Off'], ['on', 'On']], value: '', seg: true, tip: 'The same movement toward you, so the bars tumble.' },
      { k: 'rowspin', label: 'Rings turn', min: -30, max: 30, step: .25, value: 0, format: (v) => v ? v.toFixed(1) + ' / min' : 'still', when: isRing },
    ] },
  ] },
  { id: 'light', name: 'Light', groups: [
    { name: 'Pattern', open: true, pin: true, rows: [
      { k: 'pattern', label: 'Pattern', options: [['still', 'All on'], ['away', 'Runs away'], ['near', 'Comes near'], ['side', 'Sideways'], ['out', 'Outward'], ['round', 'Round'], ['swap', 'In turns'], ['dice', 'At random'], ['all', 'Together'], ['build', 'Builds up']], value: 'still' },
      { type: 'sub', text: 'Rhythm', when: { pattern: '!still' } },
      { k: 'prate', label: 'Rounds a bar', min: 0, max: 16, step: .25, value: 1, format: (v) => v ? v.toFixed(2) : 'still', tip: 'Follows the tempo. 4 is once a beat.' },
      { k: 'psize', label: 'Size', min: 1, max: 40, step: .5, value: 8, format: (v) => v.toFixed(1) + ' rows', tip: 'How many rows one round covers.' },
      { k: 'pshare', label: 'Lit share', min: .02, max: .98, step: .01, value: .4, format: pct },
      { k: 'psoft', label: 'Softness', min: 0, max: 1, step: .01, value: .5, format: pct, tip: '0%: on and off. 100%: a slow swell.' },
      { k: 'pdepth', label: 'Goes down to', min: 0, max: 1, step: .01, value: 1, format: (v) => pct(1 - v) },
      { k: 'runs', label: 'Runs along the bar', min: 0, max: 1, step: .01, value: 0, format: off(pct), tip: 'Instead of only dimming, the light fills and empties each tube.' },
      { k: 'runway', label: 'From', options: [['up', 'Below'], ['mid', 'The middle'], ['down', 'Above']], value: 'up', seg: true, when: { runs: '>0' } },
    ] },
    { name: 'Tubes', open: true, rows: [
      { k: 'power', label: 'Brightness', min: 0, max: 4, step: .01, value: 1, format: pct },
      { k: 'core', label: 'Tube', min: 0, max: 3, step: .01, value: 1, format: pct, tip: 'How bright the tube itself is, apart from the light it throws.' },
      { k: 'white', label: 'White heart', min: 0, max: 1, step: .01, value: .7, format: off(pct) },
      { k: 'uneven', label: 'Uneven brightness', min: 0, max: 1, step: .01, value: .25, format: off(pct) },
      { k: 'faulty', label: 'Flickering tubes', min: 0, max: 1, step: .01, value: .06, format: off(pct) },
    ] },
    { name: 'Wave of light', rows: [
      { k: 'wavesp', label: 'Speed', min: 5, max: 120, step: 1, value: 34, format: (v) => int(v) + ' m/s', tip: 'The Wave button (key W), a trigger or a kick sends a bright wave through the field.' },
      { k: 'wavelen', label: 'Length', min: 1, max: 30, step: .5, value: 7, format: m1 },
      { k: 'wavepow', label: 'Strength', min: 0, max: 8, step: .05, value: 2.5, format: pct },
      { k: 'waveon', label: 'By itself', options: [['', 'Never'], ['beat', 'Each beat'], ['bar', 'Each bar'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat']], value: '', tip: 'Hits need a file playing in the Sound tab.' },
    ] },
  ] },
  { id: 'links', name: 'Links', groups: [
    { name: 'Links', open: true, pin: true, rows: [
      { k: 'net', label: 'Links', options: [['', 'Off'], ['on', 'On']], value: 'on', seg: true, tip: 'Threads of light from tube to tube. They hold on to their tubes while those turn, rise and fall.' },
      { type: 'sub', text: 'Which', when: net },
      { k: 'netk', label: 'Links a tube', min: 1, max: 8, step: 1, value: 3, format: int },
      { k: 'netreach', label: 'Reach', min: .5, max: 16, step: .1, value: 7, format: m1, tip: 'Tubes further apart than this are never joined.' },
      { k: 'netloose', label: 'Not only the nearest', min: 0, max: 1, step: .01, value: .3, format: off(pct) },
      { k: 'netmany', label: 'How many of them', min: .02, max: 1, step: .01, value: 1, format: pct },
      { k: 'netpair', label: 'Join', options: [['any', 'Any'], ['across', 'Across the way'], ['along', 'Into the depth']], value: 'any', seg: true, tip: 'In rings, Across joins the bars of one ring.' },
      { type: 'sub', text: 'Shape', when: net },
      { k: 'netat', label: 'Tied to', options: [['ends', 'Both ends'], ['top', 'Top'], ['mid', 'Middle'], ['foot', 'Foot'], ['any', 'Anywhere']], value: 'ends', when: { netstr: 1 } },
      { k: 'netstr', label: 'Strings', min: 1, max: 24, step: 1, value: 1, format: int, tip: 'More than one: a whole row of strings, spread over the length of both tubes. Turn the tubes and they form curved surfaces.' },
      { k: 'netcross', label: 'Strings cross', options: [['', 'No'], ['on', 'Yes']], value: '', seg: true, when: { netstr: '>1' } },
      { k: 'netline', label: 'Line', options: [['straight', 'Straight'], ['hang', 'Hanging'], ['right', 'Right angles']], value: 'straight', seg: true },
      { k: 'netsag', label: 'Hangs through', min: -.6, max: .6, step: .01, value: .15, format: (v) => pct(v), when: { netline: 'hang' }, tip: 'Below 0 they arch upward.' },
      { k: 'netw', label: 'Thickness', min: 1, max: 60, step: .5, value: 8, format: (v) => v.toFixed(1) + ' mm' },
      { k: 'netnode', label: 'Dots at the ends', min: 0, max: 200, step: 1, value: 34, format: off((v) => int(v) + ' mm') },
    ] },
    { name: 'Signals', open: true, rows: [
      { k: 'netway', label: 'They', options: [['on', 'Stay lit'], ['signal', 'Carry signals'], ['draw', 'Draw across'], ['flash', 'Flash']], value: 'signal', when: net },
      { k: 'netrate', label: 'Rounds a bar', min: 0, max: 8, step: .05, value: .6, format: (v) => v ? v.toFixed(2) : 'still', when: { net: 'on', netway: ['signal', 'draw', 'flash'] }, tip: 'Follows the tempo. 4 is once a beat.' },
      { k: 'netorder', label: 'In what order', options: [['own', 'Each its own'], ['row', 'Row by row'], ['all', 'Together']], value: 'own', seg: true, when: { net: 'on', netway: ['signal', 'draw', 'flash'] }, tip: 'Row by row: a signal is handed on from tube to tube, away into the depth.' },
      { k: 'netbase', label: 'Between signals', min: 0, max: 1, step: .01, value: .3, format: off(pct), when: { net: 'on', netway: 'signal' } },
      { k: 'nettail', label: 'Tail', min: 0, max: 1, step: .01, value: .45, format: pct, when: net },
      { k: 'netflare', label: 'Tubes flare up', min: 0, max: 6, step: .05, value: 1.2, format: off(pct), when: net, tip: 'When a signal reaches a tube, the tube lights up.' },
      { k: 'netwait', label: 'Tubes wait in the dark', min: 0, max: 1, step: .01, value: 0, format: off(pct), when: net, tip: '100%: a tube shines only when a signal has just reached it.' },
      { k: 'netwhen', label: 'Sent', options: [['', 'By themselves'], ['beat', 'Each beat'], ['bar', 'Each bar'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat']], value: '', when: net, tip: 'The Signal button (key L), a beat or a hit sends signals through the whole field, from you into the depth. Hits need a file playing in the Sound tab.' },
    ] },
    { name: 'Light', open: true, rows: [
      { k: 'netpow', label: 'Brightness', min: 0, max: 4, step: .01, value: .8, format: pct, when: net },
      { k: 'netglow', label: 'Glow in the haze', min: 0, max: 4, step: .01, value: 1, format: off(pct), when: net },
      { k: 'netfollow', label: 'Dims with its tubes', min: 0, max: 1, step: .01, value: .6, format: off(pct), when: net },
      { k: 'netcol', label: 'Colour', options: [['tubes', 'As the tubes'], ['own', 'Its own']], value: 'tubes', seg: true, when: net },
      { colors: [{ k: 'c_net', label: 'Links', value: '#e9f4ff' }], when: { net: 'on', netcol: 'own' } },
    ] },
  ] },
  { id: 'colour', name: 'Colour', groups: [
    { name: 'Colours', open: true, flat: true, rows: [
      { colors: COLS.map(([k, label], i) => ({ k, label, value: PALS[0].colors[i] })), palette: { presets: PALS } },
      { k: 'colway', label: 'Shared out', options: [['one', 'One colour'], ['turns', 'Row by row'], ['sides', 'Left and right'], ['depth', 'Into the depth'], ['across', 'Across'], ['light', 'With the pattern'], ['any', 'At random'], ['spectrum', 'Rainbow']], value: 'one' },
      { k: 'colsize', label: 'Colour length', min: 2, max: 80, step: 1, value: 24, format: (v) => int(v) + ' rows', when: { colway: ['depth', 'spectrum'] } },
      { k: 'colsp', label: 'Colours move', min: -2, max: 2, step: .01, value: 0, format: (v) => v ? x2(v) : 'still', tip: '1×: once through all colours in 8 bars.' },
    ] },
  ] },
  { id: 'room', name: 'Haze & floor', groups: [
    { name: 'Haze', open: true, rows: [
      { k: 'haze', label: 'Haze', min: 0, max: 3, step: .01, value: 1, format: off(pct), tip: 'How much the air lights up round the bars.' },
      { k: 'thickair', label: 'Thickness', min: .01, max: .25, step: .001, value: .055, format: (v) => Math.round(3 / v) + ' m', tip: 'How far you can see before everything is lost in it.' },
      { k: 'patch', label: 'Drifting banks', min: 0, max: 1, step: .01, value: .45, format: off(pct) },
      { k: 'drift', label: 'Drift', min: 0, max: 4, step: .01, value: 1, format: x2, when: { patch: '>0' } },
      { k: 'low', label: 'Lies low', min: 0, max: 1, step: .01, value: .25, format: off(pct) },
    ] },
    { name: 'Wet floor', open: true, rows: [
      { k: 'wet', label: 'Wet', min: 0, max: 1.5, step: .01, value: 1, format: off(pct) },
      { k: 'pud', label: 'Puddles', min: 0, max: 1, step: .01, value: .4, format: off(pct), when: { wet: '>0' } },
      { k: 'rough', label: 'Rough ground', min: 0, max: 1, step: .01, value: .4, format: off(pct), tip: 'Breaks the mirror image into long, glittering streaks. 0%: black glass.' },
      { k: 'rip', label: 'Ripples', min: 0, max: 1, step: .01, value: .15, format: off(pct), when: { wet: '>0' } },
      { k: 'ripsp', label: 'Ripple speed', min: 0, max: 4, step: .01, value: 1, format: x2, when: { rip: '>0' } },
      { k: 'floorlit', label: 'Light on the ground', min: 0, max: 4, step: .01, value: 1, format: off(pct) },
    ] },
  ] },
  { id: 'camera', name: 'Camera', groups: [
    { name: 'Travel', open: true, rows: [
      { k: 'travel', label: 'Travel speed', min: -20, max: 40, step: .05, value: 1.1, format: (v) => v ? v.toFixed(1) + ' m/s' : 'still', tip: 'Forward through the field. It never ends.' },
      { k: 'eye', label: 'Eye height', min: .1, max: 8, step: .02, value: 1.25, format: m2 },
      { k: 'aside', label: 'To the side', min: -6, max: 6, step: .05, value: 0, format: m1 },
      { k: 'pitch', label: 'Looks up or down', min: -60, max: 60, step: .5, value: -1, format: deg },
      { k: 'yaw', label: 'Looks aside', min: -180, max: 180, step: 1, value: 0, format: deg },
      { k: 'roll', label: 'Leans', min: -180, max: 180, step: 1, value: 0, format: deg },
      { k: 'rollsp', label: 'Rolls over', min: -60, max: 60, step: .5, value: 0, format: (v) => v ? v.toFixed(1) + '°/s' : 'off' },
      { k: 'sway', label: 'Carried by hand', min: 0, max: 2, step: .01, value: .35, format: off(pct) },
      { k: 'follow', label: 'Follows the pointer', min: 0, max: 1, step: .01, value: .2, format: off(pct) },
    ] },
    { name: 'Lens', open: true, rows: [
      { k: 'fov', label: 'Field of view', min: 15, max: 120, step: 1, value: 52, format: deg },
      { k: 'blur', label: 'Depth of field', min: 0, max: 1, step: .01, value: 0, format: off(pct), tip: 'Bars nearer or further than the focus go soft.' },
      { k: 'focus', label: 'Focus', min: .5, max: 40, step: .1, value: 8, format: m1, when: { blur: '>0' } },
      { k: 'trails', label: 'Light trails', min: 0, max: 4, step: .01, value: 0, format: off((v) => v.toFixed(2) + ' s'), tip: 'As with a long exposure: whatever shines leaves its path behind.' },
    ] },
  ] },
  { id: 'finish', name: 'Finish', groups: [
    { name: 'Film', open: true, flat: true, rows: [
      { k: 'expo', label: 'Exposure', min: .1, max: 4, step: .01, value: 1.2, format: x2 },
      { k: 'contrast', label: 'Contrast', min: 0, max: 1, step: .01, value: .55, format: pct },
      { k: 'sat', label: 'Saturation', min: 0, max: 2, step: .01, value: 1, format: pct, neutral: 1 },
      { k: 'vig', label: 'Dark corners', min: 0, max: 1, step: .01, value: .45, format: off(pct) },
      { k: 'sharp', label: 'Drawn at', options: [['1', 'Full size'], ['1.5', 'Two thirds'], ['2', 'Half']], value: '1', seg: true, tip: 'Smaller is quicker. A video is always drawn at full size.' },
    ] },
  ] },
];
const HARD = { net: '', faulty: 0, uneven: 0, lenvar: 0, hangvar: 0 };
const PRESETS = [
  { name: 'Neon field', desc: 'Loose tubes in teal haze, joined by threads that carry signals.', values: {} },
  { name: 'Tubes only', desc: 'The same field without links.', values: { net: '' } },
  { name: 'Nervous system', desc: 'Dark tubes that light up when a signal reaches them.', values: { across: 5, side: 2.4, gap: 2.4, netk: 1, netreach: 5, netwait: .97, netflare: 2.6, netrate: .55, nettail: .7, netbase: .22, netat: 'any', faulty: 0, haze: 1.3, travel: .8, ...pal(3), colway: 'any' } },
  { name: 'String art', desc: 'Strings between turning tubes make curved surfaces.', values: { ...HARD, net: 'on', layout: 'rows', across: 2, gap: 2.2, lane: 1.9, side: 3, len: 2.8, hang: 1.9, spin: 2.5, lagrow: .045, lagside: .25, thick: 3, netk: 1, netreach: 7, netloose: 0, netpair: 'along', netstr: 18, netway: 'on', netw: 4, netnode: 0, netpow: 1.8, netglow: .6, travel: .8, haze: .4, pud: .8, rough: .15, ...pal(2), colway: 'sides' } },
  { name: 'Power lines', values: { ...HARD, net: 'on', layout: 'rows', across: 4, gap: 4.5, lane: 1.9, side: 2.6, len: 2.6, hang: 1.9, netk: 2, netreach: 5.5, netpair: 'along', netat: 'top', netline: 'hang', netsag: .12, netorder: 'row', netrate: 1.5, netbase: .35, nettail: .7, netflare: 2.5, netwait: .6, travel: 2.2, ...pal(5), pud: .8, rough: .25 } },
  { name: 'Circuit', values: { ...HARD, net: 'on', layout: 'rows', across: 6, gap: 2.6, lane: 1.5, side: 1.9, len: 1.2, hang: 1.6, hangvar: .7, netk: 2, netreach: 5, netloose: .6, netline: 'right', netway: 'draw', netrate: .7, netnode: 50, netpow: 1.1, travel: 1.3, ...pal(4), colway: 'any', thick: 3, haze: .4, pud: .7, rough: .2 } },
  { name: 'Woven tunnel', values: { ...HARD, net: 'on', layout: 'ring', across: 8, gap: 2.4, lane: 2.7, len: .9, hang: 2.5, eye: 2.1, pitch: 0, turn: 90, rowturn: 11, rowspin: .8, netk: 3, netreach: 4.5, netat: 'any', netway: 'signal', netorder: 'row', netrate: 1.4, netbase: .4, travel: 3, thick: 5, ...pal(3), colway: 'depth', colsize: 26, fov: 72, haze: .7, far: 50, pud: .8, rough: .15 } },
  { name: 'Avenue', values: { ...HARD, layout: 'rows', across: 4, gap: 3, lane: 2, side: 2.6, len: 3.4, hang: 2.1, pattern: 'near', psize: 9, prate: 1, pshare: .5, psoft: .9, pdepth: .92, travel: 2.5, pud: .8, rough: .2, ...pal(6) } },
  { name: 'Clock hands', desc: 'Every bar turns, each row a little after the one before.', values: { ...HARD, layout: 'rows', across: 2, gap: 1.5, lane: 2.3, side: 3, len: 2.6, hang: 1.7, spin: 5, lagrow: .035, travel: 1.2, thick: 4, far: 60, ...pal(1), colway: 'one', haze: .55 } },
  { name: 'Quarter turns', values: { ...HARD, layout: 'rows', across: 6, gap: 3, lane: 1.6, side: 1.9, len: 1.7, hang: 1.6, spinway: 'steps', spinsize: 90, spinbeats: '2', lagrow: .06, lagside: .05, travel: 1.6, colway: 'sides', ...pal(2), pud: .7, rough: .25, haze: .75 } },
  { name: 'Twisted gates', desc: 'Square gates, each turned a little further.', values: { ...HARD, layout: 'ring', across: 4, gap: 1.8, lane: 2.6, len: 3.7, hang: 2.1, eye: 1.9, pitch: 0, rowturn: 5, rowspin: 1.2, travel: 4, thick: 5, colway: 'depth', colsize: 30, ...pal(3), far: 70, fov: 70, haze: .7 } },
  { name: 'Ring of bars', values: { ...HARD, layout: 'ring', across: 14, gap: 5, lane: 3.1, len: 1.1, hang: 2.6, eye: 2, pitch: 1, turn: 90, pattern: 'round', prate: 2, psize: 6, pshare: .45, psoft: .8, pdepth: .95, travel: 5, thick: 6, ...pal(5), colway: 'across', fov: 66, haze: .7, pud: .8, rough: .2 } },
  { name: 'Fan', values: { ...HARD, layout: 'rows', across: 2, gap: .7, lane: 1.9, side: 2, len: 3, hang: .1, pivot: 'foot', spinway: 'swing', spinsize: 38, spinbeats: '8', lagrow: .03, turn: 0, travel: .9, thick: 2.5, far: 40, ...pal(4), colway: 'depth', colsize: 40, colsp: .5, haze: .6, pud: .8, rough: .15, rip: .25 } },
  { name: 'Rising light', values: { ...HARD, layout: 'rows', across: 6, gap: 2.8, lane: 1.8, side: 2.1, len: 4, hang: 2.2, pattern: 'away', runs: 1, runway: 'up', psize: 7, prate: 1, pshare: .55, psoft: 1, colway: 'light', ...pal(3), travel: 1.5, pud: .7 } },
  { name: 'Swell', values: { ...HARD, layout: 'rows', across: 8, gap: 2, lane: 1.3, side: 1.5, len: .9, hang: 1.7, heave: .8, heavelen: 14, heavesp: .5, travel: 1.4, thick: 6, colway: 'depth', colsize: 28, ...pal(0), eye: 1.5, pud: 1, rough: .05, rip: .3 } },
  { name: 'Broken tubes', values: { net: '', faulty: .55, layout: 'field', across: 3, side: 3, turnrnd: .12, ...pal(6), thickair: .075, travel: .7, haze: .9 } },
  { name: 'Long exposure', desc: 'The turning bars draw their own circles.', values: { ...HARD, layout: 'rows', across: 2, gap: 3.4, lane: 2.5, side: 3, len: 2.5, hang: 1.75, spin: 14, lagrow: .06, travel: .5, sway: 0, trails: 1, thick: 1.2, core: .7, white: .15, ...pal(2), colway: 'turns', haze: .5, pud: .9, rough: .12 } },
  { name: 'Close and soft', values: { net: '', blur: .6, focus: 6, gap: 1.7, lane: .9, side: 3, len: 2.4, travel: .6, fov: 34, ...pal(3), colway: 'any' } },
];

// ---------------------------------------------------------------- actions
let paused = false, waveCount = 0;
const S = { z: 0, spin: 0, tip: 0, row: 0, pat: 0, hue: 0, t: 0, heave: 0, rip: 0, drift: [0, 0, 0], roll: 0, seed: 1, waves: [], strike: 99, turns: [], turned: 0, net: 0, netseed: 1, sends: [] };
S.quarterAt = (d) => { let a = S.turned; for (const q of S.turns) a += 90 * NF.smooth((q.t - Math.max(d, 0) * .045) / .8); return a; };
function togglePause() { paused = !paused; panel.barLabel('pause', paused ? 'Play' : 'Pause'); }
const strength = (a, s) => (typeof s === 'number' ? s : 1);
function doWave(a, s) { if (S.waves.length > 12) S.waves.shift(); S.waves.push({ at: -4, s: strength(a, s) }); }
function doTurn() { S.turns.push({ t: 0 }); }
function doStrike() { S.strike = 0; }
function doSignal() { if (S.sends.length > 6) S.sends.shift(); S.sends.push({ t: 0 }); }
function rewire() { S.netseed = (S.netseed * 31 + 17) % 9973; }
function newField() { S.seed = (S.seed * 31 + 17) % 9973; }

const panel = Confluence.createPanel({
  chain: true, grid: true, chainQuiet: true,
  quiet: {
    hero: ['gap', 'lane', 'side', 'len', 'hang', 'psize', 'pshare', 'psoft', 'power', 'core', 'white', 'netreach', 'netw', 'netpow', 'netglow', 'netflare', 'haze', 'thickair', 'wet', 'pud', 'rough', 'rip', 'travel', 'eye', 'fov', 'blur', 'trails', 'expo', 'contrast'],
    line: ['turn', 'turnrow', 'turnside', 'rowturn', 'tip', 'tiprow', 'pitch', 'yaw', 'roll'], value: ['across', 'prate', 'netk', 'netstr'],
    tint: (gid) => ({ field: '#8fb7e6', turning: '#8fd3c1', light: '#f0d88e', links: '#c4b1ea', colour: '#e6b3c6', room: '#a9c4d6', camera: '#aeb4ee', finish: '#eeb8cc' })[gid.split('/')[0]] || null },
  title: 'Neon Field', storageKey: 'neon-field-1', tempo: 100, tabs: TABS, presets: PRESETS, lfoTab: 'turning',
  shortcuts: { ' ': { label: 'Pause', run: togglePause }, w: { label: 'Wave of light', run: doWave }, q: { label: 'Quarter turn', run: doTurn }, l: { label: 'Send a signal', run: doSignal }, r: { label: 'Rewire', run: rewire }, x: { label: 'Strike again', run: doStrike }, n: { label: 'New field', run: newField } },
  bar: [{ id: 'pause', label: 'Pause', icon: 'pause', run: togglePause, key: 'Space' }, '|',
    { label: 'Signal', run: doSignal, key: 'L', group: 'Signals' }, { label: 'Rewire', run: rewire, key: 'R', group: 'Links › Links' }, { label: 'Wave', run: doWave, key: 'W', group: 'Wave of light' }, { label: 'Quarter turn', run: doTurn, key: 'Q', group: 'Movement' }, { label: 'Strike', run: doStrike, key: 'X', group: 'Tubes' }, { label: 'New field', run: newField, key: 'N', group: 'Layout' }],
  reactions: [['signal', 'Send a signal', doSignal], ['rewire', 'Rewire the links', rewire], ['wave', 'Wave of light', doWave], ['quarter', 'Quarter turn', doTurn], ['strike', 'Strike again', doStrike], ['field', 'New field', newField]],
  isPaused: () => paused,
  onPreset: () => { for (const k of ['spin', 'tip', 'row', 'pat', 'hue', 'heave', 'roll', 'turned', 'net']) S[k] = 0; S.sends = []; S.turns = []; S.waves = []; if (R) R.clearTrails(); },   // a look starts upright
});
const V = panel.values;

// ---------------------------------------------------------------- the picture
const canvas = document.getElementById('c'), R = makeNeonRenderer(canvas);
if (!R) { document.getElementById('no').hidden = false; }
const RENDERING = /[?&]render=(?!drive)/.test(location.search);
const table = new Float32Array(160 * 12), cores = new Float32Array(160 * 12 * 6), lines = new Float32Array((R ? R.LINES : 1) * 20), flare = new Map();
const mouse = [0, 0], lean = [0, 0];
let drag = null; const held = [0, 0];                              // a drag looks round; let go and the view comes back
canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; try { canvas.setPointerCapture(e.pointerId); } catch {} });
addEventListener('pointermove', (e) => { mouse[0] = e.clientX / innerWidth - .5; mouse[1] = .5 - e.clientY / innerHeight; if (drag) { held[0] += (drag[0] - e.clientX) / innerHeight * 60; held[1] += (e.clientY - drag[1]) / innerHeight * 60; held[1] = Math.max(-80, Math.min(80, held[1])); drag = [e.clientX, e.clientY]; } });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { drag = null; });

let last = performance.now(), fps = 60, beats0 = 0, hits0 = {}, prev = null;
const CLOCKS = ['z', 'spin', 'tip', 'pat', 'hue', 'heave', 'row', 't'];
function step(dt) {
  const b = panel.beats(), db = Math.max(0, Math.min(b - beats0, 1)), hs = Confluence.sound && Confluence.sound.hits ? Confluence.sound.hits() : {};
  const beat = Math.floor(b), due = (on) => (on === 'beat' ? beat !== Math.floor(beats0) : on === 'bar' ? Math.floor(b / 4) !== Math.floor(beats0 / 4) : on && hs[on] !== undefined && hits0[on] !== undefined && hs[on] !== hits0[on]);
  if (due(V.waveon)) doWave(); if (V.net && due(V.netwhen)) doSignal();
  beats0 = b; hits0 = { ...hs };
  S.t += dt; S.z += dt * V.travel;
  const ds = V.spinway === 'on' ? dt * V.spin / 60 : +V.spinbeats ? db / +V.spinbeats : 0; S.spin += ds; S.tip += ds;
  S.pat += db / 4 * V.prate; S.hue += db / 32 * V.colsp; S.heave += dt * V.heavesp * Math.PI * 2; S.row += dt * V.rowspin * 6; S.rip += dt * V.ripsp; S.roll = V.rollsp ? (S.roll + dt * V.rollsp) % 360 : S.roll * Math.exp(-dt * 2);
  S.drift[0] += dt * V.drift * .011; S.drift[1] -= dt * V.drift * .004; S.drift[2] += dt * V.drift * .007;
  S.net += db / 4 * V.netrate; for (const s of S.sends) s.t += dt; S.sends = S.sends.filter((s) => s.t < V.far * .055 + 1.2);
  for (const w of S.waves) w.at += dt * V.wavesp; S.waves = S.waves.filter((w) => w.at < V.far + 40);
  for (const q of S.turns) q.t += dt; while (S.turns.length && S.turns[0].t > V.far * .045 + 1) { S.turns.shift(); S.turned = (S.turned + 90) % 360; }
  S.strike = Math.min(99, S.strike + dt);
}
const F = {};
function frame(now) {
  const dt = Math.min((now - last) / 1000, .1); last = now; fps += (1 / Math.max(dt, 1e-3) - fps) * .05;
  panel.tick(dt);
  if (!R) { requestAnimationFrame(frame); return; }
  const was = { ...S, quarterAt: S.quarterAt };
  if (!paused) step(dt);
  // the size: never more than the card can fill in time, unless a video is being made
  let k = Math.min(devicePixelRatio, 3) / (RENDERING ? 1 : +V.sharp); const cap = R.phone ? 1.1e6 : 3.1e6, px = innerWidth * innerHeight * k * k; if (!RENDERING && px > cap) k *= Math.sqrt(cap / px);
  const w = Math.max(2, Math.round(innerWidth * k)), h = Math.max(2, Math.round(innerHeight * k)); R.size(w, h, Math.max(2, Math.sqrt(w * h / (R.phone ? 6e4 : 2.6e5))));
  // the camera
  const ease = 1 - Math.exp(-dt * 3), D = Math.PI / 180, t = S.t, a = w / h;
  lean[0] += (mouse[0] * V.follow * 40 - lean[0]) * ease; lean[1] += (mouse[1] * V.follow * 24 - lean[1]) * ease;
  if (!drag) { const e = Math.exp(-dt * 1.6); held[0] *= e; held[1] *= e; }
  const sw = V.sway, wob = (i, f) => Math.sin(t * f + i) * .6 + Math.sin(t * f * 2.3 + i * 2.1) * .3;
  const cx = NF.wayX(V, S.z) + V.aside + sw * .05 * wob(1, .7), cy = Math.max(.06, V.eye + sw * .035 * wob(2, .9)), road = Math.atan2(NF.wayX(V, S.z + 3) - NF.wayX(V, S.z), 3) / D;
  const yaw = (V.yaw + road + lean[0] + held[0] + sw * .7 * wob(3, .43)) * D, pit = Math.max(-1.5, Math.min(1.5, (V.pitch + lean[1] + held[1] + sw * .5 * wob(4, .51)) * D)), rl = (V.roll + S.roll + sw * .35 * wob(5, .37)) * D;
  const f = [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit)], r0 = [Math.cos(yaw), 0, -Math.sin(yaw)], u0 = [f[1] * r0[2] - f[2] * r0[1], f[2] * r0[0] - f[0] * r0[2], f[0] * r0[1] - f[1] * r0[0]].map((x) => x);
  const c = Math.cos(rl), s = Math.sin(rl), up = u0[1] < 0 ? u0.map((x) => -x) : u0;
  F.uCam = [cx, cy, S.z]; F.uFwd = f; F.uRight = r0.map((x, i) => x * c + up[i] * s); F.uUp = up.map((x, i) => x * c - r0[i] * s);
  const hh = Math.tan(V.fov * D / 2) * (a < 1 ? 1 + (1 - a) * .7 : 1); F.uLens = [hh * a, hh];
  // the bars, now and (for unbroken trails) at a few moments since the last frame
  const n = NF.fieldAt(V, S, S.z, R.MOST, table, true), nl = NF.linksAt(V, S, R.LINES, lines, flare), many = V.trails > 0 && !paused && prev ? R.SUB : 1; let nc = 0;
  NF.flareUp(V, flare, table, n);
  for (let i = 0; i < many; i++) { let q = S; if (many > 1) { q = { ...S }; const e = (i + 1) / many; for (const key of CLOCKS) q[key] = was[key] + (S[key] - was[key]) * e; } const part = cores.subarray(nc * 12); nc += many === 1 ? (part.set(table.subarray(0, n * 12)), n) : NF.fieldAt(V, q, S.z, R.MOST, part); if (many > 1) NF.flareUp(V, flare, part, nc - (part.byteOffset - cores.byteOffset) / 48); }
  prev = true;
  F.uT = S.t; F.uThick = V.thickair; F.uPatch = V.patch; F.uLow = V.low; F.uDrift = S.drift; F.uWet = V.wet; F.uPud = V.pud; F.uRough = V.rough; F.uRip = V.rip; F.uRipT = S.rip;
  F.uCore = V.core * 7; F.uAir = V.haze * .55 / Math.pow(Math.max(1, V.across * V.len / Math.max(.4, V.gap) / 1.46), .8);   // many bars light the same air: a full field must not drown in it
  F.uNetGlow = V.netglow * V.haze * 2.2; F.uFloor = V.floorlit; F.uAmb = [0, 0, 0]; F.uWhite = V.white; F.uFocus = V.focus; F.uOpen = V.blur * V.blur * .16;
  F.uKeep = V.trails > 0 ? (paused ? 1 : Math.exp(-dt * 3 / V.trails)) : 0;
  F.uExp = V.expo; F.uCon = V.contrast; F.uVig = V.vig; F.uSat = V.sat;
  R.draw(F, table, n, cores, nc, lines, nl);
  panel.status(paused ? 'Paused' : Math.round(fps) + ' fps');
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
