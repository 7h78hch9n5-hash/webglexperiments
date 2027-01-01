'use strict';
/* Neon Field, the page: controls, presets, clocks and the loop. bars.js makes the field, render.js draws it. */
const pct = (v) => Math.round(v * 100) + '%', off = (f) => (v) => (v ? f(v) : 'off'), m1 = (v) => (Math.abs(v) < 10 ? v.toFixed(1) : Math.round(v)) + ' m', m2 = (v) => v.toFixed(2) + ' m', deg = (v) => Math.round(v) + '°', x2 = (v) => v.toFixed(2) + '×', int = (v) => String(Math.round(v));
const pct1 = (v) => Math.round(v / 6 * 100) + '%';
const COLS = [['c_one', 'First'], ['c_two', 'Second'], ['c_three', 'Third']];
const PALS = [
  { name: 'Deep teal', colors: ['#12a6cc', '#1fd0d8', '#0f6fd6'] }, { name: 'Red room', colors: ['#ff1a16', '#ff3c12', '#c8102e'] }, { name: 'Ice and ember', colors: ['#27b4ff', '#ff5a1c', '#e9f4ff'] },
  { name: 'Magenta', colors: ['#ff1f8f', '#7a3cff', '#1fb6ff'] }, { name: 'Acid', colors: ['#a6ff1f', '#18e07a', '#f5ff6a'] }, { name: 'Tungsten', colors: ['#ff9a3c', '#ffc47a', '#ff6a1a'] }, { name: 'White', colors: ['#cfe2ff', '#ffffff', '#ffe6c8'] },
];
const pal = (i) => ({ c_one: PALS[i].colors[0], c_two: PALS[i].colors[1], c_three: PALS[i].colors[2] });
const SCAN = { scan: '>0' }, secs = (v) => v.toFixed(1) + ' s', rocks = (v) => v.grav > 0 || v.scan > 0 && v.wakerocks > 0;
const net = { net: 'on' }, LAYS = [['field', 'Scattered'], ['rows', 'Rows'], ['ring', 'Rings'], ['spiral', 'Spiral'], ['over', 'Overhead']];
/* a control that belongs to some layouts shows for the one picked and for those the field changes to */
const inLay = (...l) => () => { const v = Confluence.neon || {}; return l.includes(v.layout) || !!v.fmon && l.some((x) => v['fm_' + x]); }, notRing = inLay('field', 'rows', 'over'), isRing = inLay('ring', 'spiral');
const OPEN = { shutter: '>0' }, glass = (...l) => ({ prism: '>0', prismkind: l });
const paced = { pattern: ['away', 'near', 'side', 'out', 'round', 'swap', 'dice', 'all', 'build'] }, music = { pattern: 'music' };
const TABS = [
  { id: 'field', name: 'Field', groups: [
    { name: 'Layout', open: true, pin: true, rows: [
      { k: 'layout', label: 'Layout', options: LAYS, value: 'field', tip: 'Scattered: loose, on both sides of an open way. Rows: two clean lines or more. Rings: each row is a circle or a gate you fly through. Spiral: a coil that winds round you. Overhead: beams that lie across, above you. Pick another and the tubes glide there.' },
      { type: 'sub', text: 'Place' },
      { k: 'across', label: 'Bars in a row', min: 1, max: 24, step: 1, value: 2, format: int, tip: 'How many copies stand side by side, or round the ring. 3 or 4 in a ring make gates.' },
      { k: 'gap', label: 'Rows apart', min: .5, max: 12, step: .1, value: 2.4, format: m1 },
      { k: 'lane', label: 'Open way', min: .3, max: 10, step: .05, value: 1.7, format: m1, tip: 'How far the first bars stand from the middle. In rings: how wide the ring is.' },
      { k: 'side', label: 'Side by side', min: .3, max: 8, step: .05, value: 4.6, format: m1, when: notRing, tip: 'The distance from one bar to the next, going outward.' },
      { k: 'loose', label: 'Loose', min: 0, max: 1, step: .01, value: 0, format: off(pct), when: inLay('rows', 'ring', 'spiral', 'over'), tip: 'Moves each bar a little off its place.' },
      { k: 'vee', label: 'Swept back', min: -2, max: 2, step: .02, value: 0, format: (v) => v ? v.toFixed(2) : 'off', when: notRing, tip: 'Outer bars stand further back (or nearer), so a row becomes an arrow.' },
      { k: 'wind', label: 'Winding way', min: 0, max: 8, step: .1, value: 0, format: off(m1), tip: 'The way through the field bends left and right, and the camera with it.' },
      { k: 'far', label: 'Seen as far as', min: 10, max: 120, step: 1, value: 46, format: m1 },
    ] },
    { name: 'Changing formation', open: true, rows: [
      { k: 'fmon', label: 'Changes', options: [['', 'By hand'], ['1', 'Each beat'], ['2', '2 beats'], ['4', 'Each bar'], ['8', '2 bars'], ['16', '4 bars'], ['kick', 'Bass hit'], ['snare', 'Snare hit']], value: '', tip: 'The tubes leave their places and glide into the next formation; the links hold on and stretch. By hand: the Formation button, key F. Hits need a file playing in the Sound tab.' },
      { type: 'sub', text: 'Goes round' },
      ...LAYS.map(([k, label]) => ({ k: 'fm_' + k, label, options: [['', 'Off'], ['on', 'On']], value: k === 'over' ? '' : 'on', seg: true })),
      { type: 'sub', text: 'On the way' },
      { k: 'fmt', label: 'Takes', min: .1, max: 12, step: .05, value: 2.6, format: (v) => v.toFixed(1) + ' s' },
      { k: 'fmlag', label: 'Later, row by row', min: 0, max: .5, step: .005, value: .07, format: off((v) => v.toFixed(2) + ' s'), tip: 'The change begins with you and runs into the depth.' },
      { k: 'fmrnd', label: 'Each in its own time', min: 0, max: 1, step: .01, value: .25, format: off(pct) },
      { k: 'fmturn', label: 'Turns over', min: -3, max: 3, step: 1, value: 0, format: (v) => v ? int(v) + '×' : 'off', tip: 'Whole turns each tube makes on its way.' },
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
      { k: 'pattern', label: 'Pattern', options: [['still', 'All on'], ['away', 'Runs away'], ['near', 'Comes near'], ['side', 'Sideways'], ['out', 'Outward'], ['round', 'Round'], ['swap', 'In turns'], ['dice', 'At random'], ['all', 'Together'], ['build', 'Builds up'], ['music', 'The music']], value: 'still' },
      { type: 'sub', text: 'Rhythm', when: paced },
      { k: 'prate', label: 'Rounds a bar', min: 0, max: 16, step: .25, value: 1, format: (v) => v ? v.toFixed(2) : 'still', tip: 'Follows the tempo. 4 is once a beat.' },
      { k: 'psize', label: 'Size', min: 1, max: 40, step: .5, value: 8, format: (v) => v.toFixed(1) + ' rows', tip: 'How many rows one round covers.' },
      { k: 'pshare', label: 'Lit share', min: .02, max: .98, step: .01, value: .4, format: pct },
      { k: 'psoft', label: 'Softness', min: 0, max: 1, step: .01, value: .5, format: pct, tip: '0%: on and off. 100%: a slow swell.' },
      { type: 'sub', text: 'Music', when: music },
      { k: 'mshare', label: 'Each tube plays', options: [['own', 'Its own slice'], ['out', 'Low inside, high outside'], ['side', 'Low left, high right'], ['row', 'Row by row']], value: 'own', tip: 'The sound is cut into slices from the lowest bass to the highest cymbal. Play a file in the Sound tab; until then a made-up tune plays silently on the tempo.' },
      { k: 'mspeed', label: 'Travels at', min: 0, max: 80, step: .5, value: 16, format: (v) => v ? m1(v).replace(' m', ' m/s') : 'at once', tip: 'The sound starts at you and runs into the depth: tubes further off play what you heard a moment ago. 0: all together.' },
      { k: 'msens', label: 'Loudness', min: .2, max: 3, step: .01, value: 1.1, format: pct },
      { k: 'mhard', label: 'Only the loud parts', min: 0, max: 1, step: .01, value: .35, format: off(pct) },
      { k: 'mfall', label: 'Dies away in', min: .02, max: 2, step: .01, value: .22, format: (v) => v.toFixed(2) + ' s' },
      { k: 'mturn', label: 'Turns the tubes', min: -180, max: 180, step: 1, value: 0, format: (v) => v ? deg(v) : 'off' },
      { type: 'sub', text: 'Dimming', when: { pattern: '!still' } },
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
    { name: 'Pointer', open: true, rows: [
      { k: 'touch', label: 'Lights up', min: 0, max: 6, step: .05, value: 1.6, format: off(pct), tip: 'Tubes near the pointer, or your finger, light up.' },
      { k: 'touchlean', label: 'Leans away', min: -90, max: 90, step: 1, value: 14, format: (v) => v ? deg(v) : 'off', tip: 'Below 0 they lean toward it.' },
      { k: 'touchr', label: 'Reach', min: .05, max: 1, step: .01, value: .26, format: pct, tip: 'As a share of the height of the picture.' },
      { k: 'touchlast', label: 'Glows on for', min: 0, max: 5, step: .05, value: .9, format: (v) => v.toFixed(1) + ' s' },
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
    { name: 'Dust', open: true, rows: [
      { k: 'dust', label: 'Dust', min: 0, max: 8000, step: 50, value: 2500, format: off(int), tip: 'Specks that hang in the air and show where the light is.' },
      { k: 'dustsz', label: 'Size', min: .3, max: 5, step: .05, value: 1, format: x2, when: { dust: '>0' } },
      { k: 'dustpow', label: 'Brightness', min: 0, max: 4, step: .01, value: 1, format: pct, when: { dust: '>0' } },
      { k: 'duststir', label: 'Stirred', min: 0, max: 3, step: .01, value: 1, format: off(pct), when: { dust: '>0' }, tip: 'How far the specks wander about.' },
      { k: 'dustup', label: 'Rises', min: -2, max: 2, step: .01, value: 0, format: (v) => v ? v.toFixed(2) + ' m/s' : 'off', when: { dust: '>0' }, tip: 'Below 0 it sinks, like ash. With reversed gravity it is carried up as well.' },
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
  { id: 'ground', name: 'Ground', groups: [
    { name: 'Ground', open: true, pin: true, rows: [
      { k: 'land', label: 'Ground', options: [['', 'Flat'], ['on', 'Broken']], value: '', seg: true, tip: 'Broken: mud, rubble and pools in place of the smooth floor. It goes on without end and is new all the way; New field (key N) throws another.' },
      { type: 'sub', text: 'Land', when: { land: 'on' } },
      { k: 'mound', label: 'Mounds', min: 0, max: 2.5, step: .01, value: .8, format: off(pct), when: { land: 'on' }, tip: 'The large shapes: heaps, dips and ridges.' },
      { k: 'clods', label: 'Rugged', min: 0, max: 2.5, step: .01, value: 1, format: off(pct), when: { land: 'on' }, tip: 'Clods, craters and loose stones.' },
      { k: 'flood', label: 'Standing water', min: 0, max: 1, step: .01, value: .6, format: off(pct), when: { land: 'on' }, tip: 'Fills the hollows with pools that mirror the lights. At 100% only the heaps stand out.' },
      { k: 'mud', label: 'Wet mud', min: 0, max: 1, step: .01, value: .6, format: off(pct), when: { land: 'on' }, tip: 'How much the ground glistens.' },
      { k: 'climb', label: 'Camera follows', min: 0, max: 1, step: .01, value: .8, format: off(pct), when: { land: 'on' }, tip: 'The camera rises and dips with the ground.' },
      { type: 'sub', text: 'Lying about', when: { land: 'on' } },
      { k: 'debris', label: 'How much', min: 0, max: 3, step: .01, value: 1, format: off(pct), when: { land: 'on' } },
      { k: 'dstone', label: 'Concrete', min: 0, max: 1, step: .01, value: 1, format: off(pct), when: { land: 'on', debris: '>0' } },
      { k: 'dwood', label: 'Timber', min: 0, max: 1, step: .01, value: .7, format: off(pct), when: { land: 'on', debris: '>0' } },
      { k: 'diron', label: 'Iron', min: 0, max: 1, step: .01, value: .5, format: off(pct), when: { land: 'on', debris: '>0' } },
      { k: 'dbags', label: 'Sandbags', min: 0, max: 1, step: .01, value: .5, format: off(pct), when: { land: 'on' } },
      { k: 'dwire', label: 'Barricades', min: 0, max: 1, step: .01, value: .4, format: off(pct), when: { land: 'on' }, tip: 'Crossed beams with coils of wire.' },
      { k: 'shade', label: 'Shadows', min: 0, max: 1, step: .01, value: 1, format: off(pct), when: { land: 'on' }, tip: 'Heaps and rubble stand in the way of each tube\'s light.' },
    ] },
    { name: 'Reverse gravity', open: true, rows: [
      { k: 'grav', label: 'Rocks in the air', min: 0, max: 3, step: .01, value: 0, format: off(pct), tip: 'Small rocks work loose from the ground, tremble, lift off and fly away. Also works over the flat floor.' },
      { k: 'gravsp', label: 'Speed', min: -3, max: 4, step: .01, value: 1, format: (v) => v ? x2(v) : 'hangs still', when: { grav: '>0' }, tip: '0: everything hangs in the air. Below 0 the rocks come back down and sink into the ground.' },
      { k: 'gravh', label: 'Flies up to', min: .5, max: 25, step: .1, value: 8, format: m1, when: { grav: '>0' } },
      { k: 'gravsz', label: 'Size', min: .3, max: 4, step: .01, value: 1, format: x2, when: rocks },
      { k: 'gravturn', label: 'Tumbling', min: 0, max: 4, step: .01, value: 1, format: off(pct), when: rocks },
      { k: 'gravout', label: 'Strays', min: 0, max: 4, step: .01, value: 1, format: off(pct), when: rocks, tip: '0%: straight up.' },
      { k: 'gravlie', label: 'Lies first', min: 0, max: 20, step: .1, value: 1.5, format: (v) => v.toFixed(1) + ' s', when: { grav: '>0' }, tip: 'How long a rock lies on the ground before it lifts off.' },
      { type: 'sub', text: 'Large pieces', when: { land: 'on' } },
      { k: 'float', label: 'Rubble hovers', min: 0, max: 1, step: .01, value: 0, format: off(pct), when: { land: 'on', debris: '>0' }, tip: 'This share of the slabs, beams and iron rises off the ground and hangs there, turning slowly.' },
      { k: 'floath', label: 'How high', min: .2, max: 5, step: .05, value: 1, format: x2, when: { land: 'on', float: '>0' } },
      { type: 'sub', text: 'Leap' },
      { k: 'leapon', label: 'By itself', options: [['', 'Never'], ['beat', 'Each beat'], ['bar', 'Each bar'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat']], value: '', tip: 'The Leap button (key U), a beat or a hit makes everything in the air shoot up. Hits need a file playing in the Sound tab.' },
      { k: 'leap', label: 'Strength', min: 0, max: 20, step: .1, value: 6, format: pct1 },
    ] },
    { name: 'Pale sky', open: true, rows: [
      { k: 'sky', label: 'Pale sky', min: 0, max: 3, step: .01, value: 0, format: off(pct), tip: 'Daylight that comes through the haze from far off and skims over the ground.' },
      { k: 'skydir', label: 'Brightest at', min: -180, max: 180, step: 1, value: 14, format: deg, when: { sky: '>0' }, tip: '0°: straight ahead.' },
      { k: 'skyh', label: 'Height', min: 1, max: 70, step: 1, value: 13, format: deg, when: { sky: '>0' } },
      { colors: [{ k: 'c_sky', label: 'Sky', value: '#b4c4cf' }], when: { sky: '>0' } },
    ] },
  ] },
  CU.tab({ len: m1, width: 17, height: 24, big: 60, dist: 24, distName: 'How far ahead', distMin: 1, distTip: '', ringTip: 'you', deal: () => { S.curSeed = S.curSeed % 97 + 1; }, place: [
    { k: 'curturn', label: 'Turned', min: -90, max: 90, step: 1, value: 0, format: deg, when: { cur: 'on' } },
    { k: 'curgo', label: 'As you travel', type: 'chips', seg: true, value: 'far', options: [['far', 'On the horizon'], ['with', 'Near, stays ahead'], ['pass', 'You pass through']], tip: 'On the horizon it is endlessly far away: everything streams past, and it never comes closer. Passing through, the next curtain appears further on.', when: { cur: 'on' } } ] }),
  { id: 'scan', name: 'Scanner', groups: [
    { name: 'Scanner', open: true, pin: true, rows: [
      { k: 'scan', label: 'Scanner', min: 0, max: 4, step: .01, value: 0, format: off(pct), tip: 'A thin sheet of light that runs through the field, over the ground, the rocks and the dust. The Scan button (key C) sends one off.' },
      { type: 'sub', text: 'Way', when: SCAN },
      { k: 'scanway', label: 'Direction', options: [['away', 'Away from you'], ['near', 'Toward you'], ['right', 'Left to right'], ['left', 'Right to left'], ['up', 'Up'], ['down', 'Down'], ['out', 'Rings out'], ['in', 'Rings in'], ['round', 'Round you']], value: 'away', when: SCAN, tip: 'Rings: circles on the ground, from where you stood. Round you: turns like radar.' },
      { k: 'scanmove', label: 'The next one', options: [['loop', 'The same way'], ['back', 'Comes back']], value: 'loop', seg: true, when: SCAN },
      { k: 'scansecs', label: 'Takes', min: .3, max: 20, step: .1, value: 5, format: secs, when: SCAN, tip: 'How long it takes for its whole way.' },
      { k: 'scanreach', label: 'Reach', min: 4, max: 100, step: 1, value: 32, format: m1, when: { scan: '>0', scanway: ['away', 'near', 'left', 'right', 'up', 'down', 'out', 'in'] }, tip: 'How far it runs. Up and Down go a fifth as far.' },
      { k: 'scanon', label: 'Sent', options: [['auto', 'By itself'], ['4', 'Each bar'], ['8', '2 bars'], ['16', '4 bars'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['press', 'By hand']], value: 'auto', when: SCAN, tip: 'Hits need a file playing in the Sound tab.' },
      { k: 'scanrest', label: 'Waits between', min: 0, max: 15, step: .1, value: .5, format: off(secs), when: { scan: '>0', scanon: 'auto' } },
      { type: 'sub', text: 'Light', when: SCAN },
      { colors: [{ k: 'c_scan', label: 'Scanner', value: '#b3f2ff' }], when: SCAN },
      { k: 'scanw', label: 'Width', min: .5, max: 60, step: .5, value: 5, format: (v) => v.toFixed(1) + ' cm', when: SCAN },
      { k: 'scanfade', label: 'Fades out', min: 0, max: 1, step: .01, value: .35, format: off(pct), when: SCAN, tip: 'Over this last part of its way.' },
      { k: 'scanhaze', label: 'In the haze', min: 0, max: 4, step: .01, value: 1, format: off(pct), when: SCAN, tip: 'The sheet itself, as it shows in the air.' },
      { k: 'scanflare', label: 'Tubes flare up', min: 0, max: 6, step: .05, value: 1, format: off(pct), when: SCAN, tip: 'Each tube lights up as it passes, and dies away.' },
      { k: 'scandim', label: 'Darken the rest', min: 0, max: 1, step: .01, value: 0, format: off(pct), when: SCAN },
      { k: 'scandark', label: 'Dark', options: [['always', 'Always'], ['near', 'As it comes']], value: 'always', seg: true, when: { scan: '>0', scandim: '>0' }, tip: 'As it comes: the tubes go dark before the scanner reaches them, and shine again once it has passed.' },
      { k: 'scanahead', label: 'Darkens before', min: .1, max: 10, step: .1, value: 2, format: secs, when: { scan: '>0', scandim: '>0', scandark: 'near' } },
      { k: 'scanafter', label: 'Recovers after', min: .1, max: 10, step: .1, value: 2.5, format: secs, when: { scan: '>0', scandim: '>0', scandark: 'near' } },
    ] },
    { name: 'In its trail', open: true, rows: [
      { k: 'wakelen', label: 'Lasts', min: .5, max: 20, step: .1, value: 5, format: secs, when: SCAN, tip: 'How long it takes until everything lies still again.' },
      { type: 'sub', text: 'No gravity', when: SCAN },
      { k: 'wakerocks', label: 'Lifts rocks', min: 0, max: 3, step: .01, value: 1, format: off(pct), when: SCAN, tip: 'Small rocks lie on the ground, and lose their weight as the scanner passes. Also over the flat floor.' },
      { k: 'wakebits', label: 'Lifts rubble', min: 0, max: 1, step: .01, value: .5, format: off(pct), when: { scan: '>0', land: 'on', debris: '>0' }, tip: 'This share of the slabs, beams and iron.' },
      { k: 'wakethen', label: 'The rocks then', options: [['down', 'Fall back'], ['off', 'Fly off']], value: 'down', seg: true, when: { scan: '>0', wakerocks: '>0' } },
      { k: 'wakeh', label: 'How high', min: .1, max: 15, step: .05, value: 1.6, format: m1, when: SCAN },
      { type: 'sub', text: 'Glow', when: SCAN },
      { k: 'wakeglow', label: 'Glows on', min: 0, max: 4, step: .01, value: 0, format: off(pct), when: SCAN, tip: 'The ground it has passed shines for a while.' },
      { colors: [{ k: 'c_wake', label: 'Glow', value: '#ff8a4c' }], when: { scan: '>0', wakeglow: '>0' } },
    ] },
  ] },
  { id: 'water', name: 'Water', groups: [
    { name: 'Water overhead', open: true, rows: [
      { k: 'roof', label: 'Water overhead', min: 0, max: 1.3, step: .01, value: 0, format: off(pct), tip: 'A second mirror above you. Between the two the lights repeat up and down without end (Haze & floor › Wet at 100% shows it best).' },
      { k: 'roofh', label: 'Height', min: 1.5, max: 14, step: .05, value: 4, format: m1, when: { roof: '>0' } },
      { k: 'roofrip', label: 'Ripples', min: 0, max: 1.5, step: .01, value: .25, format: off(pct), when: { roof: '>0' } },
    ] },
    { name: 'Rain', open: true, rows: [
      { k: 'rain', label: 'Rain', min: 0, max: 1, step: .01, value: 0, format: off(pct) },
      { k: 'raindrop', label: 'Drops', min: 0, max: 4, step: .01, value: 1, format: off(pct), when: { rain: '>0' }, tip: 'How bright the falling drops are. The neons light them.' },
      { k: 'rainring', label: 'Rings on the floor', min: 0, max: 3, step: .01, value: 1, format: off(pct), when: { rain: '>0' } },
      { k: 'rainsp', label: 'Falls at', min: 0, max: 2, step: .01, value: 1, format: x2, when: { rain: '>0' }, tip: 'Below 1×: slow motion. 0: it hangs in the air.' },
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
  ] },
  { id: 'lens', name: 'Lens', groups: [
    { name: 'Lens', open: true, rows: [
      { k: 'fov', label: 'Field of view', min: 15, max: 120, step: 1, value: 52, format: deg },
      { k: 'blur', label: 'Depth of field', min: 0, max: 1, step: .01, value: 0, format: off(pct), tip: 'Bars nearer or further than the focus go soft.' },
      { k: 'focus', label: 'Focus', min: .5, max: 40, step: .1, value: 8, format: m1, when: { blur: '>0' } },
      { k: 'trails', label: 'Light trails', min: 0, max: 4, step: .01, value: 0, format: off((v) => v.toFixed(2) + ' s'), tip: 'As with a long exposure: whatever shines leaves its path behind.' },
    ] },
    { name: 'Slow shutter', open: true, rows: [
      { k: 'shutter', label: 'Shutter open', min: 0, max: 8, step: .05, value: 0, format: off((v) => v.toFixed(2) + ' s'), tip: 'All the light that falls in while the shutter is open is added up: what turns fast becomes a veil, what lingers burns in, and the haze, the floor and the camera\'s own movement smear with it. Light trails keep only the brightest line.' },
      { k: 'shutway', label: 'Pictures', options: [['flow', 'Flowing'], ['shots', 'Shot by shot'], ['build', 'Filling up']], value: 'flow', seg: true, when: OPEN, tip: 'Flowing: always the last moments, the older the fainter. Shot by shot: one finished photo after another. Filling up: you watch each photo fill with light.' },
      { k: 'shutlight', label: 'Lines burn in', min: 0, max: 1, step: .01, value: .35, format: off(pct), when: OPEN, tip: '0%: an even mix, as a real camera with little light. 100%: every tube that passes leaves a strong line.' },
      { k: 'shutflash', label: 'Flash', min: 0, max: 1, step: .01, value: 0, format: off(pct), when: OPEN, tip: 'This much of the picture of right now lies sharp over the smear.' },
      { k: 'shutgain', label: 'Exposure', min: .25, max: 4, step: .05, value: 1, format: x2, when: OPEN },
      { type: 'sub', text: 'The camera meanwhile', when: OPEN },
      { k: 'shuthand', label: 'Unsteady hand', min: 0, max: 6, step: .05, value: 0, format: off(x2), when: OPEN, tip: 'The camera wavers, so every light scribbles.' },
      { k: 'shutzoom', label: 'Zoom', min: -2, max: 2, step: .02, value: 0, format: (v) => v ? pct(v) : 'off', when: OPEN, tip: 'The lens zooms in (right) or out (left) during each picture.' },
      { k: 'shutturn', label: 'Turn', min: -180, max: 180, step: 1, value: 0, format: (v) => v ? deg(v) : 'off', when: OPEN, tip: 'The camera turns round the middle of the picture during each picture.' },
    ] },
    { name: 'Splitter lens', open: true, rows: [
      { k: 'prism', label: 'Splitter', min: 0, max: 1, step: .01, value: 0, format: off(pct), tip: 'A cut glass filter held in front of the lens. Choose the glass below.' },
      { k: 'prismkind', label: 'Glass', options: [['double', 'Double'], ['zoom', 'Zoom'], ['line', 'Streaks'], ['again', 'Repeats'], ['facets', 'Cut glass'], ['swirl', 'Swirl'], ['ring', 'Soft rainbow'], ['bubble', 'Bubble']], value: 'double', when: { prism: '>0' }, tip: 'Double: a second, softer picture over the first. The others keep the middle clear and bend, smear or repeat what lies round it.' },
      { k: 'prismbend', label: 'Bend', min: 0, max: 3, step: .01, value: 1, format: pct, when: glass('zoom', 'line', 'again', 'facets', 'ring', 'bubble'), tip: 'How far the glass shifts what you see. 100% is how this glass is meant to look.' },
      { k: 'prismswirl', label: 'Turns by', min: -360, max: 360, step: 1, value: 130, format: deg, when: glass('swirl') },
      { k: 'prismblur', label: 'Smear', min: 0, max: 3, step: .01, value: 1, format: off(pct), when: glass('zoom', 'line', 'again', 'facets', 'swirl', 'bubble') },
      { k: 'prismfocus', label: 'Out of focus', min: 0, max: 4, step: .01, value: 1, format: off(pct), when: glass('zoom', 'line', 'again', 'swirl', 'ring', 'bubble') },
      { k: 'prismrib', label: 'Uneven glass', min: 0, max: 1, step: .01, value: .5, format: off(pct), when: glass('zoom', 'line', 'again', 'swirl', 'ring', 'bubble'), tip: 'Leaves fine hairs in the streaks.' },
      { k: 'prismclear', label: 'Clear middle', min: 0, max: 1, step: .01, value: .3, format: off(pct), when: glass('zoom', 'line', 'again', 'facets', 'swirl', 'ring', 'bubble') },
      { k: 'prismedge', label: 'Edge of the middle', min: 0, max: 4, step: .01, value: 1, format: pct, when: glass('zoom', 'line', 'again', 'facets', 'swirl', 'ring', 'bubble') },
      { k: 'prismshape', label: 'Shape of the middle', options: [['own', 'Its own'], ['round', 'Round'], ['square', 'Box'], ['along', 'Strip'], ['across', 'Across']], value: 'own', seg: true, when: glass('zoom', 'line', 'again', 'swirl', 'ring', 'bubble') },
      { k: 'prismn2', label: 'Sides', min: 3, max: 12, step: 1, value: 4, format: int, when: glass('facets') },
      { k: 'prismrep', label: 'Repeats', min: 1, max: 6, step: 1, value: 1, format: int, when: glass('again') },
      { k: 'prismn', label: 'Copies', min: 1, max: 6, step: 1, value: 1, format: int, when: glass('double') },
      { k: 'prismoff', label: 'Apart', min: 0, max: .6, step: .005, value: .12, format: pct, when: glass('double') },
      { k: 'prismdir', label: 'Direction', min: 0, max: 360, step: 1, value: 20, format: deg, when: glass('double', 'line', 'again', 'facets', 'ring'), tip: '0°: to the right, 90°: up.' },
      { k: 'prismsoft', label: 'Softness', min: 0, max: 80, step: 1, value: 6, format: off((v) => int(v) + ' px'), when: glass('double') },
      { k: 'prismfringe', label: 'Colour fringe', min: 0, max: 4, step: .05, value: 1, format: off(x2), when: { prism: '>0' }, tip: 'The glass bends each colour a little differently, so streaks break into a rainbow.' },
      { k: 'prismturn', label: 'Twist', min: -45, max: 45, step: .5, value: 0, format: deg, when: glass('double') },
      { k: 'prismsize', label: 'Size of the double', min: .6, max: 1.8, step: .01, value: 1.04, format: pct, when: glass('double') },
      { k: 'prismwhere', label: 'Covers', options: [['all', 'Everything'], ['side', 'One side'], ['edges', 'The edges']], value: 'all', seg: true, when: glass('double') },
      { k: 'prismmove', label: 'Hand held', min: 0, max: 3, step: .05, value: .5, format: off(x2), when: { prism: '>0' }, tip: 'The glass is never quite still, so what it shows sways.' },
      { k: 'prismx', label: 'Middle across', min: -1, max: 1, step: .01, value: 0, format: pct, when: glass('zoom', 'line', 'again', 'facets', 'swirl', 'ring', 'bubble') },
      { k: 'prismy', label: 'Middle up', min: -1, max: 1, step: .01, value: 0, format: pct, when: glass('zoom', 'line', 'again', 'facets', 'swirl', 'ring', 'bubble') },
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
const LAND = { land: 'on', floorlit: 1.8, expo: 1.4, net: '', uneven: .3, faulty: .15, eye: 1.45, pitch: -5 };
/* only the curtain: no tubes, a low eye, a dark wet plain */
const CURTAIN = { ...HARD, cur: 'on', power: 0, across: 1, gap: 8, dust: 900, dustpow: .8, travel: 2.2, eye: 1.1, pitch: 7, fov: 46, thickair: .02, haze: .4, wet: 1, pud: 0, rough: 2, rip: .12, sway: .5, curw: 17, curh: 40, curd: 27, curgo: 'far' };
const PRESETS = [
  { name: 'Neon field', desc: 'Loose tubes in teal haze, joined by threads that carry signals.', values: {} },
  { name: 'Light curtain', desc: 'A wall of thin lines of light on a dark, wet plain.', values: { ...CURTAIN } },
  { name: 'Toward the horizon', desc: 'Tubes stream past; the curtain stays where sky and ground meet.', values: { net: '', cur: 'on', curgo: 'far', curp: 1.3, curw: 15, curh: 30, curmist: .9, across: 3, side: 3.4, lane: 1.8, gap: 5, power: .6, faulty: .1, travel: 5, thickair: .035, haze: .6, pud: .5, dust: 1600, eye: 1.2, ...pal(0) } },
  { name: 'Light rain', desc: 'The light falls down the lines and splashes on the ground.', values: { ...CURTAIN, curp: 1.2, currun: 1, cursp: .9, curcnt: 1.2, curlen: .5, curn: 500, curt: .8, curgap: .4, curw: 26, curh: 26, curmid: .3, curfoot: 1.2, curspk: 500, curspu: 1.6, curair: 1.4 } },
  { name: 'Light organ', desc: 'The curtain plays the music, and each beat blazes up from the ground.', values: { ...CURTAIN, curp: 1.05, curmus: 1, currun: .15, cursp: -.8, curon: 'beat', curfl: .8, curw: 30, curh: 24, curt: .8, curn: 900, curgap: .25, curmid: 0, curfade: .6, curair: 1.3, c_cur1: '#2b6bff', c_cur2: '#ff5fb0', c_curf: '#ffe3f2', c_curs: '#ffd08a' } },
  { name: 'Ring of light', desc: 'You stand inside a closed curtain.', values: { ...CURTAIN, curp: 1, curfoot: 1.5, curb: 360, curw: 60, curd: 9.5, curh: 20, curn: 1400, curgrp: 44, curmid: .5, curt: .5, currun: .6, cursp: -.5, curmist: .8, yaw: 0, fov: 74, pitch: 9 } },
  { name: 'Through the curtains', desc: 'Tubes again, and one curtain after another to pass through.', values: { net: '', cur: 'on', curgo: 'pass', curd: 16, curw: 40, curh: 9, curn: 900, curp: .9, curt: .8, curmid: 0, currun: .5, curmist: .6, travel: 1.6, across: 3, side: 3.4, power: .7, faulty: 0, ...pal(0) } },
  { name: 'No man\'s land', desc: 'A few tubes over mud, rubble and pools, under a pale sky.', values: { ...LAND, sky: .9, gap: 5.5, across: 2, lane: 2.2, side: 6, len: 1.9, hang: 1.5, power: .8, haze: .8, thickair: .05, travel: .7, ...pal(0) } },
  { name: 'Red trench', desc: 'Dark: only the tubes light the ground.', values: { ...LAND, floorlit: 3, mound: 1.1, clods: 1.2, flood: .55, dbags: 1, dwire: .8, across: 3, gap: 4, lane: 1.8, side: 4, len: 1.6, hang: 1.2, power: 1.2, travel: .8, ...pal(1), faulty: .2 } },
  { name: 'Flooded ruins', desc: 'Heaps of concrete stand out of still water.', values: { ...LAND, mound: 1.3, flood: .85, debris: 1.8, dbags: .2, dwire: .2, rip: .06, wet: 1.2, across: 4, gap: 4, lane: 2, side: 3, len: 2.6, hang: 1.9, travel: .9, ...pal(2), colway: 'any', haze: .8 } },
  { name: 'Signals over the field', desc: 'Dark tubes and wires; each signal lights up the ground below it.', values: { ...LAND, net: 'on', netk: 2, netreach: 7, netat: 'top', netline: 'hang', netsag: .14, netwait: .9, netflare: 3, netrate: .6, netbase: .15, across: 4, gap: 4, lane: 2, side: 3.4, len: 1.8, hang: 1.5, faulty: 0, sky: .12, ...pal(5), haze: .9 } },
  { name: 'Reverse gravity', desc: 'Small rocks come loose, lift off and fly away.', values: { ...LAND, grav: 1.5, float: .2, dust: 4500, dustpow: 1.4, sky: .5, mound: .9, flood: .55, gap: 4.5, across: 3, lane: 2.1, side: 4.5, len: 2, hang: 1.7, power: 1, travel: .5, pitch: 0, ...pal(0), haze: .8 } },
  { name: 'Weightless ruins', desc: 'Slabs and beams hang in the air; each beat makes the rocks leap.', values: { ...LAND, grav: 1.3, gravsp: .35, gravsz: 1.6, float: .75, floath: 1.5, debris: 1.6, dbags: .1, dwire: .1, leapon: 'bar', dust: 4500, dustpow: 1.4, mound: 1.1, flood: .75, across: 4, gap: 4, lane: 2.2, side: 3.2, len: 2.6, hang: 2, travel: .5, pitch: 1, ...pal(2), colway: 'any', haze: .8 } },
  { name: 'Scanner', desc: 'A line of light runs away from you. Behind it the rocks lose their weight, and fall back.', values: { ...LAND, scan: 1.6, scansecs: 6, scanreach: 34, scandim: .55, scandark: 'near', scanahead: 2.5, scanafter: 3, wakelen: 6, wakerocks: 2, wakebits: .7, wakeh: 1.8, dust: 4500, dustpow: 1.2, sky: .15, mound: .9, flood: .5, gap: 4.5, across: 3, lane: 2.1, side: 4.5, len: 2, hang: 1.7, travel: .5, pitch: -4, ...pal(0), haze: .8 } },
  { name: 'Radar', desc: 'A beam turns round you over a dark, wet floor. Only what it touches lights up.', values: { net: '', scan: 1.8, scanway: 'round', scansecs: 5, scanrest: 0, c_scan: '#8dffb0', scandim: .97, scanflare: 1.6, wakelen: 4, wakerocks: 1.6, wakeh: 1, wakeglow: .5, c_wake: '#1f9a4c', dust: 4000, across: 3, side: 3, gap: 2.4, travel: .5, pud: .5, faulty: 0, ...pal(4), c_one: '#35e07a' } },
  { name: 'Shockwave', desc: 'Each bar a ring runs out over the ground and throws the rocks into the air for good.', values: { ...LAND, scan: 2, scanway: 'out', scanon: '8', scansecs: 3, scanreach: 38, scanw: 9, c_scan: '#ffd0a0', wakelen: 4.5, wakerocks: 2.4, wakethen: 'off', wakeh: 5, wakebits: .8, wakeglow: 1, c_wake: '#ff4a1a', scandim: .5, scanflare: 2, dust: 4500, dustpow: 1.2, mound: 1, flood: .4, gap: 4.5, across: 3, lane: 2.1, side: 4.2, len: 1.8, hang: 1.6, travel: .5, ...pal(1), haze: .8 } },
  { name: 'Tubes only', desc: 'The same field without links.', values: { net: '' } },
  { name: 'Nervous system', desc: 'Dark tubes that light up when a signal reaches them.', values: { across: 5, side: 2.4, gap: 2.4, netk: 1, netreach: 5, netwait: .97, netflare: 2.6, netrate: .55, nettail: .7, netbase: .22, netat: 'any', faulty: 0, haze: 1.3, travel: .8, ...pal(3), colway: 'any' } },
  { name: 'String art', desc: 'Strings between turning tubes make curved surfaces.', values: { ...HARD, net: 'on', layout: 'rows', across: 2, gap: 2.2, lane: 1.9, side: 3, len: 2.8, hang: 1.9, spin: 2.5, lagrow: .045, lagside: .25, thick: 3, netk: 1, netreach: 7, netloose: 0, netpair: 'along', netstr: 18, netway: 'on', netw: 4, netnode: 0, netpow: 1.8, netglow: .6, travel: .8, haze: .4, pud: .8, rough: .15, ...pal(2), colway: 'sides' } },
  { name: 'Power lines', values: { ...HARD, net: 'on', layout: 'rows', across: 4, gap: 4.5, lane: 1.9, side: 2.6, len: 2.6, hang: 1.9, netk: 2, netreach: 5.5, netpair: 'along', netat: 'top', netline: 'hang', netsag: .12, netorder: 'row', netrate: 1.5, netbase: .35, nettail: .7, netflare: 2.5, netwait: .6, travel: 2.2, ...pal(5), pud: .8, rough: .25 } },
  { name: 'Circuit', values: { ...HARD, net: 'on', layout: 'rows', across: 6, gap: 2.6, lane: 1.5, side: 1.9, len: 1.2, hang: 1.6, hangvar: .7, netk: 2, netreach: 5, netloose: .6, netline: 'right', netway: 'draw', netrate: .7, netnode: 50, netpow: 1.1, travel: 1.3, ...pal(4), colway: 'any', thick: 3, haze: .4, pud: .7, rough: .2 } },
  { name: 'Woven tunnel', values: { ...HARD, net: 'on', layout: 'ring', across: 8, gap: 2.4, lane: 2.7, len: .9, hang: 2.5, eye: 2.1, pitch: 0, turn: 90, rowturn: 11, rowspin: .8, netk: 3, netreach: 4.5, netat: 'any', netway: 'signal', netorder: 'row', netrate: 1.4, netbase: .4, travel: 3, thick: 5, ...pal(3), colway: 'depth', colsize: 26, fov: 72, haze: .7, far: 50, pud: .8, rough: .15 } },
  { name: 'Shape shifter', desc: 'The tubes glide from formation to formation, and the links stretch with them.', values: { ...HARD, net: 'on', layout: 'rows', fmon: '8', fmt: 3, fmlag: .06, fmrnd: .3, across: 6, gap: 2.6, lane: 2, side: 1.9, len: 1.5, hang: 2, eye: 1.7, pitch: 0, netk: 2, netreach: 4.5, netat: 'mid', netbase: .4, netrate: 1, netnode: 40, travel: 1.6, thick: 4.5, ...pal(3), colway: 'depth', colsize: 30, haze: .7, pud: .8, rough: .2, fov: 64 } },
  { name: 'Neon organ', desc: 'Each tube plays its own slice of the music, and the sound runs away from you.', values: { ...HARD, layout: 'rows', across: 8, gap: 2.2, lane: 1.5, side: 1.35, len: 3.2, hang: 1.9, eye: 1.5, pattern: 'music', mshare: 'out', mspeed: 14, runs: 1, runway: 'up', mhard: .2, pdepth: .96, thick: 5, ...pal(1), c_two: '#ff8a2a', c_three: '#ff2f7a', colway: 'across', travel: 1.2, haze: 1.7, pud: .9, rough: .15 } },
  { name: 'Sound tunnel', values: { ...HARD, layout: 'ring', across: 12, gap: 2.4, lane: 2.8, len: 1.2, hang: 2.6, eye: 2.2, pitch: 0, rowturn: 4, pattern: 'music', mshare: 'own', mspeed: 22, mfall: .3, pdepth: .97, thick: 6, ...pal(3), colway: 'across', travel: 4, fov: 72, haze: 1.6, far: 40, pud: .8, rough: .15 } },
  { name: 'Between two waters', desc: 'A mirror below and one above: the tubes repeat without end.', values: { ...HARD, layout: 'rows', across: 4, gap: 3.2, lane: 1.7, side: 2.6, len: 1.5, hang: 1.6, eye: 1.6, pitch: 0, roof: 1, roofh: 3.2, roofrip: .12, wet: 1.2, pud: 1, rough: .1, rip: .12, spin: 1.5, lagrow: .03, travel: 1, thick: 4, ...pal(0), haze: .55, fov: 66 } },
  { name: 'Neon rain', desc: 'Rain in the light, rings on the ground.', values: { net: '', across: 3, side: 3, rain: .8, raindrop: 1.5, rainring: 1.2, pud: .85, rough: .25, travel: .6, eye: 1.1, ...pal(3), colway: 'any', haze: .9 } },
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
  { name: 'Slow shutter', desc: 'Turning tubes become discs of light.', values: { ...HARD, layout: 'rows', across: 4, gap: 3.4, lane: 2.2, side: 2.8, len: 2.3, hang: 1.75, spin: 30, lagrow: .06, travel: .8, sway: 0, shutter: .8, shutlight: .3, thick: 3, white: .2, ...pal(3), colway: 'turns', haze: .8, pud: .9, rough: .12 } },
  { name: 'Light painting', desc: 'One long photo after another while the camera wavers.', values: { ...HARD, layout: 'field', across: 3, side: 3, shutter: 1.2, shutway: 'shots', shutlight: .6, shuthand: 2, shutflash: .12, travel: .3, sway: 0, thick: 2.5, ...pal(3), colway: 'any', haze: .8, pud: .8, rough: .2 } },
  { name: 'Zoom burst', values: { ...HARD, layout: 'rows', across: 6, gap: 3, lane: 1.6, side: 1.9, len: 1.7, hang: 1.6, shutter: .6, shutway: 'shots', shutlight: .5, shutzoom: .6, shutflash: .2, travel: 1, sway: 0, thick: 3, ...pal(5), colway: 'depth', haze: .7, pud: .8, rough: .2 } },
  { name: 'Streak lens', values: { net: '', prism: 1, prismkind: 'line', prismdir: 52, across: 3, side: 3, ...pal(3), colway: 'any' } },
  { name: 'Cut glass', values: { ...HARD, layout: 'rows', across: 4, gap: 3, lane: 1.6, side: 2.2, len: 2.2, hang: 1.7, prism: 1, prismkind: 'facets', prismdir: 0, prismn2: 6, spin: 3, lagrow: .04, ...pal(2), colway: 'sides', pud: .8, rough: .15, haze: .8 } },
  { name: 'Close and soft', values: { net: '', blur: .6, focus: 6, gap: 1.7, lane: .9, side: 3, len: 2.4, travel: .6, fov: 34, ...pal(3), colway: 'any' } },
];

// ---------------------------------------------------------------- actions
let paused = false, waveCount = 0;
const S = { z: 0, spin: 0, tip: 0, row: 0, pat: 0, hue: 0, t: 0, heave: 0, rip: 0, drift: [0, 0, 0], roll: 0, seed: 1, dust: 20, dustup: 0, fly: 40, leap: 0, hop: 0, scans: [], scanNo: 0, scanGo: null, dim: 1, waves: [], strike: 99, turns: [], turned: 0, net: 0, netseed: 1, sends: [], base: '', forms: [], rain: 0, bps: 1.6, touch: { on: 0, dt: 0 }, hear: null, hearCu: null, ...CU.start() };
S.quarterAt = (d) => { let a = S.turned; for (const q of S.turns) a += 90 * NF.smooth((q.t - Math.max(d, 0) * .045) / .8); return a; };
function togglePause() { paused = !paused; panel.barLabel('pause', paused ? 'Play' : 'Pause'); }
const strength = (a, s) => (typeof s === 'number' ? s : 1);
function doWave(a, s) { if (S.waves.length > 12) S.waves.shift(); S.waves.push({ at: -4, s: strength(a, s) }); }
function doTurn() { S.turns.push({ t: 0 }); }
function doLeap(a, s) { S.leap = Math.min(40, S.leap + V.leap * strength(a, s)); }
function doScan(a, s) { if (F.uCam) NC.start(V, S, F, strength(a, s)); }
function doStrike() { S.strike = 0; }
function goTo(lay) { const at = S.forms.length ? S.forms[S.forms.length - 1].to : S.base; if (lay === at) return; if (S.forms.length > 5) { S.base = S.forms.shift().to; } S.forms.push({ t: 0, to: lay }); }
function doForm() { const all = LAYS.map((l) => l[0]), at = S.forms.length ? S.forms[S.forms.length - 1].to : S.base || V.layout, on = all.filter((k) => V['fm_' + k] || k === V.layout); goTo(on[(on.indexOf(at) + 1) % on.length] || V.layout); }
function doSignal() { if (S.sends.length > 6) S.sends.shift(); S.sends.push({ t: 0 }); }
function rewire() { S.netseed = (S.netseed * 31 + 17) % 9973; }
function doFlare(a, s) { CU.flare(S, strength(a, s)); }
function newField() { S.seed = (S.seed * 31 + 17) % 9973; }

const panel = Confluence.createPanel({
  onChange: () => { Confluence.neon = panel.values; },
  chain: true, grid: true, chainQuiet: true,
  quiet: {
    hero: [...CU.LOOKS.hero, 'scan', 'scanw', 'scanhaze', 'scanflare', 'scandim', 'wakerocks', 'wakebits', 'wakeh', 'wakeglow', 'dust', 'grav', 'float', 'mound', 'clods', 'flood', 'mud', 'debris', 'sky', 'gap', 'lane', 'side', 'len', 'hang', 'psize', 'pshare', 'psoft', 'power', 'core', 'white', 'netreach', 'netw', 'netpow', 'netglow', 'netflare', 'touch', 'touchr', 'msens', 'mhard', 'roof', 'rain', 'haze', 'thickair', 'wet', 'pud', 'rough', 'rip', 'travel', 'eye', 'fov', 'blur', 'trails', 'shutter', 'prism', 'expo', 'contrast'],
    line: ['curturn', 'turn', 'turnrow', 'turnside', 'rowturn', 'tip', 'tiprow', 'pitch', 'skydir', 'yaw', 'roll', 'touchlean', 'mturn'], value: ['across', 'prate', 'netk', 'netstr'],
    tint: (gid) => ({ curtain: '#9fc9ee', field: '#8fb7e6', turning: '#8fd3c1', light: '#f0d88e', links: '#c4b1ea', colour: '#e6b3c6', room: '#a9c4d6', ground: '#d6b894', scan: '#9fd8e0', water: '#8fc7e6', camera: '#aeb4ee', lens: '#b9a9ee', finish: '#eeb8cc' })[gid.split('/')[0]] || null },
  title: 'Neon Field', storageKey: 'neon-field-1', tempo: 100, tabs: TABS, presets: PRESETS, lfoTab: 'turning',
  shortcuts: { ' ': { label: 'Pause', run: togglePause }, w: { label: 'Wave of light', run: doWave }, f: { label: 'Next formation', run: doForm }, q: { label: 'Quarter turn', run: doTurn }, l: { label: 'Send a signal', run: doSignal }, r: { label: 'Rewire', run: rewire }, x: { label: 'Strike again', run: doStrike }, u: { label: 'Leap', run: doLeap }, c: { label: 'Scan', run: doScan }, n: { label: 'New field', run: newField }, j: { label: 'Flare', run: doFlare } },
  bar: [{ id: 'pause', label: 'Pause', icon: 'pause', run: togglePause, key: 'Space' }, '|',
    { label: 'Formation', run: doForm, key: 'F', group: 'Changing formation' }, { label: 'Signal', run: doSignal, key: 'L', group: 'Signals' }, { label: 'Rewire', run: rewire, key: 'R', group: 'Links › Links' }, { label: 'Wave', run: doWave, key: 'W', group: 'Wave of light' }, { label: 'Quarter turn', run: doTurn, key: 'Q', group: 'Movement' }, { label: 'Strike', run: doStrike, key: 'X', group: 'Tubes' }, { label: 'Leap', run: doLeap, key: 'U', group: 'Reverse gravity' }, { label: 'Scan', run: doScan, key: 'C', group: 'Scanner › Scanner' }, { label: 'Flare', run: doFlare, key: 'J', group: 'Curtain › Music and beat' }, { label: 'New field', run: newField, key: 'N', group: 'Layout' }],
  reactions: [['form', 'Next formation', doForm], ['signal', 'Send a signal', doSignal], ['rewire', 'Rewire the links', rewire], ['wave', 'Wave of light', doWave], ['quarter', 'Quarter turn', doTurn], ['strike', 'Strike again', doStrike], ['leap', 'Leap', doLeap], ['scan', 'Scan', doScan], ['flare', 'Flare of the curtain', doFlare], ['field', 'New field', newField]],
  isPaused: () => paused,
  onPreset: () => { for (const k of ['spin', 'tip', 'row', 'pat', 'hue', 'heave', 'roll', 'turned', 'net']) S[k] = 0; S.sends = []; S.forms = []; S.base = ''; S.turns = []; S.waves = []; S.scans = []; S.scanNo = 0; S.scanGo = null; S.curF = []; if (R) R.clearTrails(); cleared = true; },   // a look starts upright
});
const V = panel.values; Confluence.neon = V; panel.refresh();

// ---------------------------------------------------------------- the picture
const canvas = document.getElementById('c'), R = makeNeonRenderer(canvas);
if (!R) { document.getElementById('no').hidden = false; }
const RENDERING = /[?&]render=(?!drive)/.test(location.search);
const table = new Float32Array(160 * 12), cores = new Float32Array(160 * 12 * 6), lines = new Float32Array((R ? R.LINES : 1) * 20), flare = new Map();
const mouse = [0, 0], lean = [0, 0];
let drag = null; const held = [0, 0];                              // a drag looks round; let go and the view comes back
canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; try { canvas.setPointerCapture(e.pointerId); } catch {} });
const finger = (e) => { S.touch.want = e.target === canvas; S.touch.px = e.clientX / innerWidth - .5; S.touch.py = .5 - e.clientY / innerHeight; };
canvas.addEventListener('pointerdown', finger); document.documentElement.addEventListener('pointerleave', () => { S.touch.want = false; });
addEventListener('pointermove', (e) => { finger(e); mouse[0] = e.clientX / innerWidth - .5; mouse[1] = .5 - e.clientY / innerHeight; if (drag) { held[0] += (drag[0] - e.clientX) / innerHeight * 60; held[1] += (e.clientY - drag[1]) / innerHeight * 60; held[1] = Math.max(-80, Math.min(80, held[1])); drag = [e.clientX, e.clientY]; } });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => { drag = null; if (e.pointerType === 'touch') S.touch.want = false; });

let cleared = true, last = performance.now(), fps = 60, beats0 = 0, hits0 = {}, prev = null;
const CLOCKS = ['z', 'spin', 'tip', 'pat', 'hue', 'heave', 'row', 't', 'roll'];
function step(dt) {
  const b = panel.beats(), db = Math.max(0, Math.min(b - beats0, 1)), hs = Confluence.sound && Confluence.sound.hits ? Confluence.sound.hits() : {};
  CU.step(V, S, dt, beats0, b); const beat = Math.floor(b), due = (on) => (on === 'beat' ? beat !== Math.floor(beats0) : on === 'bar' ? Math.floor(b / 4) !== Math.floor(beats0 / 4) : on && hs[on] !== undefined && hits0[on] !== undefined && hs[on] !== hits0[on]);
  if (due(V.waveon)) doWave(); if (V.net && due(V.netwhen)) doSignal();
  if (S.base && V.layout !== S.home) goTo(V.layout);                                     // another layout was picked: glide there
  S.home = V.layout; if (!S.base) S.base = V.layout;
  if (+V.fmon ? Math.floor(b / +V.fmon) !== Math.floor(beats0 / +V.fmon) : due(V.fmon)) doForm();
  if (due(V.leapon)) doLeap();
  if (V.scan > 0 && (+V.scanon ? Math.floor(b / +V.scanon) !== Math.floor(beats0 / +V.scanon) : due(V.scanon))) doScan();
  if (+V.scanon && V.scan > 0 && !S.scanGo && F.uCam) doScan();                          // a look begins with one, and does not wait for its bar
  NC.step(V, S, F, dt); S.dim = V.scan > 0 && V.scandark === 'always' ? 1 - V.scandim : 1;
  { const g = V.grav > 0 || V.float > 0 ? V.gravsp : 0, was = S.leap; S.leap *= Math.exp(-dt * 2.4); const hop = (was - S.leap) / 2.4; S.hop += (S.leap - S.hop) * (1 - Math.exp(-dt * 6)); S.fly += dt * g + hop; S.dust += dt; S.dustup += dt * (V.dustup + (V.grav > 0 ? g * .3 : 0)) + (V.grav > 0 ? hop * .25 : 0); }
  for (const q of S.forms) q.t += dt; while (S.forms.length && S.forms[0].t > V.fmt * (1 + V.fmrnd) + V.far / Math.max(.4, V.gap) * V.fmlag + .1) S.base = S.forms.shift().to;
  if (db > 0 && dt > 0) S.bps += (db / dt - S.bps) * Math.min(1, dt * 4); S.rain += dt * V.rainsp;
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
/** The broken ground in numbers (ground.js): mounds, rubble, how far it is lifted out of the water, and which part of the land this field stands on. */
const GRAV = { flat: true, P: [0, 0, 0, 0, 0] };
const landOf = () => (V.land ? [V.mound, V.clods, (V.mound * .85 + V.clods * .4 + .05) * (1 - V.flood) - .05 * V.flood, NF.rnd(S.seed, 3, 8) * 96, NF.rnd(S.seed, 4, 8) * 96] : null);
/** The camera at a moment (the clocks in q), as it stands and looks; with the shutter open also what the hand, the zoom and the turn do meanwhile. a: the picture's width / height. */
function camera(q, a, open) {
  const D = Math.PI / 180, t = q.t, sw = V.sway, wob = (i, f) => Math.sin(t * f + i) * .6 + Math.sin(t * f * 2.3 + i * 2.1) * .3; let ey = 0, ep = 0, er = 0, zoom = 1;
  if (open && (V.shuthand || V.shutzoom || V.shutturn)) {              // ph: how far into the exposure, -0.5 to 0.5
    const e = t / V.shutter, ph = V.shutway === 'flow' ? .5 * Math.sin(Math.PI * e) : e + 1e-4 - Math.floor(e + 1e-4) - .5, k = V.shuthand, w = (x, y, z) => Math.sin(t * 5.3 + x) + .6 * Math.sin(t * 11.9 + y) + .35 * Math.sin(t * 23.7 + z);
    ey = k * w(0, 2.1, 4.4); ep = k * .8 * w(1.7, 5.2, .6); er = k * .5 * w(3.9, .8, 2.7) + V.shutturn * ph; zoom = Math.exp(-V.shutzoom * ph);
  }
  const cx = NF.wayX(V, q.z) + V.aside + sw * .05 * wob(1, .7), cy = Math.min(V.roof > 0 ? V.roofh - .12 : 1e3, Math.max(.06, (F.land && !F.land.flat ? S.lift * (1 - V.climb) + NG.road(cx, q.z, F.land.P) * V.climb : 0) + V.eye + sw * .035 * wob(2, .9))), road = Math.atan2(NF.wayX(V, q.z + 3) - NF.wayX(V, q.z), 3) / D;
  const yaw = (V.yaw + road + lean[0] + held[0] + sw * .7 * wob(3, .43) + ey) * D, pit = Math.max(-1.5, Math.min(1.5, (V.pitch + lean[1] + held[1] + sw * .5 * wob(4, .51) + ep) * D)), rl = (V.roll + q.roll + sw * .35 * wob(5, .37) + er) * D;
  const f = [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit)], r = [Math.cos(yaw), 0, -Math.sin(yaw)], u0 = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]], up = u0[1] < 0 ? u0.map((x) => -x) : u0;
  const c = Math.cos(rl), s = Math.sin(rl), hh = Math.tan(V.fov * D / 2) * (a < 1 ? 1 + (1 - a) * .7 : 1) * zoom;
  return { uCam: [cx, cy, q.z], uFwd: f, uRight: r.map((x, i) => x * c + up[i] * s), uUp: up.map((x, i) => x * c - r[i] * s), uLens: [hh * a, hh] };
}
/** The splitter lens now: what its shaders want (lens.js). The sliders say how much of each glass's own measure, 1 = as it is meant to look. */
function lens(a, h) {
  const t = S.t, mv = V.prismmove, g = NL_GLASSES[V.prismkind], fit = Math.min(1, a * 1.1), breathe = 1 + mv * .05 * Math.sin(t * .61 + 1), sway = mv * .012, o = { uAng: (V.prismdir + mv * (7 * Math.sin(t * .47) + 4 * Math.sin(t * 1.13 + 2))) * Math.PI / 180, uAsp: a, uAmt: V.prism };
  if (!g) return Object.assign(o, { uSides: V.prismn, uOff: V.prismoff * (1 + mv * (.22 * Math.sin(t * .61 + 1) + .1 * Math.sin(t * 1.37))), uFringe: V.prismfringe * .028, uTurn: V.prismturn * Math.PI / 180, uZoom: 1 / V.prismsize, uWhere: V.prismwhere === 'edges' ? 2 : V.prismwhere === 'side' ? 1 : 0, soft: V.prismsoft * h / 2160 });
  return Object.assign(o, { kind: g.kind, uKind: g.kind, uClear: V.prismclear * .6 * fit, uEdge: g.edge * V.prismedge * fit, uShape: { round: 0, square: 1, along: 2, across: 3 }[V.prismshape] ?? g.shape, uMid: [V.prismx * a / 2 + sway * Math.sin(t * .43), V.prismy / 2 + sway * Math.sin(t * .59 + 1)],
    uSides: g.kind === 3 ? V.prismrep : V.prismn2, uLen: g.bend * V.prismbend * breathe * fit, uBlur: g.blur * V.prismblur * fit, uSpec: V.prismfringe * g.spec, uTurn: V.prismswirl * Math.PI / 180 * breathe, uRib: V.prismrib, uR: g.soft * V.prismfocus * fit });
}
/** What the tubes hear: the file in the Sound tab where it is now (in a video: where the video has it), else the made-up tune. */
const playing = () => V.pattern === 'music' || V.cur === 'on' && V.curmus > 0;
function listen() {
  S.hear = S.hearCu = null; if (!playing()) return; const C = Confluence.sound; NM.look(C);
  const at = RENDERING ? Confluence.render.soundAt && Confluence.render.soundAt() : C && C.has && C.has() ? { pos: C.time() } : null, b = panel.beats();
  if (at && at.pos != null && at.on !== false && NM.song) S.hear = (s, lag) => NM.file(s, at.pos - lag, V.mfall); else S.hear = (s, lag) => NM.tune(s, b - lag * S.bps, V.mfall);
  S.hearCu = (s, lag) => at && at.pos != null && at.on !== false && NM.song ? NM.file(s, at.pos - lag, V.curfall) : NM.tune(s, b - lag * S.bps, V.curfall); if (V.pattern !== 'music') S.hear = null;
}
if (Confluence.render && Confluence.render.gate) Confluence.render.gate(() => playing() ? NM.look(Confluence.sound) : null);
if (Confluence.render && Confluence.render.sound && Confluence.sound && Confluence.sound.buffer) {   // a video made without a take still gets the file, from its start, when the tubes play it
  const C = Confluence.sound; Confluence.render.sound({ state: () => C.has() ? { pos: C.time(), playing: C.playing(), dur: C.duration() } : null, buffer: C.buffer, untaken: playing });
}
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
  const P = landOf(); F.land = P ? { V, P, seed: S.seed } : rocks(V) ? GRAV : null; S.lift = P ? Math.max(0, P[2]) : 0;
  const open = V.shutter > 0, cam = (q) => camera(q, a, open), now1 = cam(S); Object.assign(F, now1); const hh = Math.tan(V.fov * D / 2) * (a < 1 ? 1 + (1 - a) * .7 : 1);
  const T = S.touch, near = 1 - Math.exp(-dt * 14); T.dt = dt; if (T.want && T.on < .02) { T.x = T.px * a; T.y = T.py; } T.on += ((T.want ? 1 : 0) - T.on) * (1 - Math.exp(-dt * 6));
  if (T.px !== undefined) { T.x += (T.px * a - T.x) * near; T.y += (T.py - T.y) * near; } Object.assign(T, { c: F.uCam, f: F.uFwd, r: F.uRight, u: F.uUp, l: hh });
  listen();
  // the bars, now and (for unbroken trails) at a few moments since the last frame
  const n = NF.fieldAt(V, S, S.z, R.MOST, table, true), nl = NF.linksAt(V, S, R.LINES, lines, flare), many = (V.trails > 0 || open) && !paused && prev ? R.SUB : 1; let nc = 0;
  NF.flareUp(V, flare, table, n);
  F.moments = [];
  for (let i = 0; i < many; i++) {
    let q = S; if (many > 1) { q = { ...S }; const e = (i + 1) / many; for (const key of CLOCKS) q[key] = was[key] + (S[key] - was[key]) * e; }
    const part = cores.subarray(nc * 12), m = many === 1 ? (part.set(table.subarray(0, n * 12)), n) : NF.fieldAt(V, q, S.z, R.MOST, part); if (many > 1) NF.flareUp(V, flare, part, m);
    F.moments.push({ n: m, cam: many === 1 ? now1 : cam(q) }); nc += m;
  }
  F.shutter = open ? { open: V.shutter, way: V.shutway, clock: S.t, dt: paused ? 0 : dt, burn: V.shutlight * 1.5, flash: V.shutflash, gain: V.shutgain, fresh: cleared } : null; cleared = false; F.glass = V.prism > .001 ? lens(a, h) : null;
  prev = true;
  F.uT = S.t; F.uThick = V.thickair; F.uPatch = V.patch; F.uLow = V.low; F.uDrift = S.drift; F.uWet = V.wet; F.uPud = V.pud; F.uRough = V.rough; F.uRip = V.rip; F.uRipT = S.rip;
  F.uCore = V.core * 7; F.uAir = V.haze * .55 / Math.pow(Math.max(1, V.across * V.len / Math.max(.4, V.gap) / 1.46), .8);   // many bars light the same air: a full field must not drown in it
  F.uNetGlow = V.netglow * V.haze * 2.2; F.uFloor = V.floorlit; F.uAmb = [0, 0, 0]; F.uMud = V.mud; F.uShade = V.shade; F.uFlood = (P ? V.flood > 0 : rocks(V) && V.wet > 0) ? 1 : 0;
  F.uRocks = V.grav; F.uFly = [S.fly, V.gravh, V.gravsz, V.gravturn]; F.uFly2 = [V.gravlie, R.phone ? 14 : 20, V.gravout, 0]; F.uHover = [V.float, S.fly, V.floath, S.hop];
  NC.pack(V, S, F); if (F.uAir > 0) F.uScL[2] *= V.haze * .55 / F.uAir / V.thickair * .22; F.uScanRocks = V.scan > 0 ? V.wakerocks : 0; F.uWake = [V.wakeh, V.wakethen === 'off' ? 1 : 0, V.wakelen, V.land ? V.wakebits : 0];
  F.dust = V.dust; F.uDust = [S.dust, S.dustup, V.dustsz, V.dustpow * .55]; F.uDust2 = [P ? S.lift : 0, V.duststir];
  { const c = NF.toLin(V.c_sky), e = V.skydir * D, f = V.skyh * D; F.uSky = c.map((x) => x * V.sky * .5 * S.dim); F.uSunD = [Math.sin(e) * Math.cos(f), Math.sin(f), Math.cos(e) * Math.cos(f)]; }
  F.uWhite = V.white; F.uFocus = V.focus; F.uOpen = V.blur * V.blur * .16;
  F.curtain = null;
  if (V.cur === 'on') {                                                // it stands across the way, this far ahead; passing through, the next one waits further on
    if (V.curgo === 'far') { const K = 400, tu = V.curturn * D, d = V.curb >= 359 ? V.curw / Math.PI / 2 : 27, N = [Math.sin(tu), 0, Math.cos(tu)], A = [N[2], 0, -N[0]], e = F.uCam;      // endlessly far: it goes along with the eye, and its foot is where the floor ends
      F.uCore = Math.max(F.uCore, .05); F.uAir = Math.max(F.uAir, .03); F.curtain = CU.pack(V, S, { O: [e[0] + V.curx * K * A[0] + d * K * (V.curb >= 359 ? N[0] : 0), e[1] * (1 - d * K / 400), e[2] + d * K * (V.curb >= 359 ? N[2] : 1) + V.curx * K * A[2]], A, N, thick: .02, fog: V.thickair * .6, air: V.haze * V.thickair * 3, hear: S.hearCu, px: h / 1080 * Math.min(1, a < 1 ? .6 + .4 * a : 1), far: K, end: 399 });
      if (F.curtain) F.curtain.u.uCuTint = [1, 1, 1].map(() => 1 / (F.uAir * V.thickair));
    } else {
    const every = V.curd * 1.6, ahead = V.curb >= 359 ? V.curw / Math.PI / 2 : V.curgo === 'pass' ? (Math.floor(S.z / every + .4) + .6) * every - S.z : V.curd, z = S.z + ahead, seen = V.curgo === 'pass' && V.curb < 359 ? NF.smooth((every - ahead) / (every * .25)) : 1, tu = V.curturn * D;
    F.uCore = Math.max(F.uCore, .05); F.uAir = Math.max(F.uAir, .03);
    F.curtain = CU.pack(V, S, { O: [NF.wayX(V, z) + V.curx, 0, z], A: [Math.cos(tu), 0, -Math.sin(tu)], N: [Math.sin(tu), 0, Math.cos(tu)], thick: .02, fog: V.thickair * .6, air: V.haze * V.thickair * 3, hear: S.hearCu, px: h / 1080 * Math.min(1, a < 1 ? .6 + .4 * a : 1) });
    if (F.curtain) { F.curtain.u.uCuPow *= seen; F.curtain.u.uCuTint = [1, 1, 1].map(() => 1 / (F.uAir * V.thickair)); } }
  }
  F.uRoof = V.roof > 0 ? V.roofh : 0; F.uRoofWet = V.roof; F.uRoofRip = V.roofrip; F.uBoth = Math.sqrt(Math.min(1, V.wet) * Math.min(1, V.roof)); F.uRain = V.rain; F.uRainT = S.rain; F.uRainLen = .05 + .24 * Math.min(1, V.rainsp); F.uDrop = V.raindrop * .16; F.uRing = V.rainring;
  F.uKeep = V.trails > 0 ? (paused ? 1 : Math.exp(-dt * 3 / V.trails)) : 0;
  F.uExp = V.expo; F.uCon = V.contrast; F.uVig = V.vig; F.uSat = V.sat;
  R.draw(F, table, n, cores, nc, lines, nl);
  panel.status(paused ? 'Paused' : Math.round(fps) + ' fps');
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
