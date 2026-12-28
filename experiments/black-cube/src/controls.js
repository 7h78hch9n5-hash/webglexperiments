'use strict';
/* Black Cube: the panel and the presets. */
(() => {
const pct = v => Math.round(v * 100) + '%', off = f => v => (v ? f(v) : 'off'), f2 = v => v.toFixed(2), x2 = v => f2(v) + '×', deg = v => Math.round(v) + '°';
const sl = (k, label, min, max, value, format, tip, more) => Object.assign({ k, label, min, max, step: max - min > 40 ? 1 : max - min <= .5 ? .001 : .01, value, format: format || pct, tip }, more || {});
const ch = (k, label, value, options, tip, more) => Object.assign({ k, label, type: 'chips', value, options, tip }, more || {});
const sub = (text, when) => Object.assign({ type: 'sub', text }, when ? { when } : {});
const LIT = v => v.under > 0 || v.sides > 0 || v.top > 0;

Cube.TABS = [
  { id: 'light', name: 'Light', groups: [
    { name: 'Faces', open: true, rows: [
      sl('under', 'Underside', 0, 2, 1, off(pct), 'The face the cube floats on: light pours out under it onto the floor.'),
      sl('sides', 'Sides', 0, 2, 0, off(pct), 'The four upright faces.'),
      sl('top', 'Top', 0, 2, 0, off(pct), 'The upper face. Seen only from above, or in the haze over the cube.'),
      ch('which', 'Sides lit', 'all', [['all', 'All four'], ['front', 'One'], ['pair', 'Two opposite'], ['turn', 'One after another']], 'Which of the upright faces shine. One after another goes round with the pattern\'s speed.', { when: { sides: '>0' } }),
      sl('power', 'Brightness', .1, 6, 1, x2, 'How strong the light is. High burns out to white and fills the haze.'),
    ] },
    { name: 'Pattern', open: true, rows: [
      ch('lay', 'Pattern', 'whole', [['whole', 'Whole face'], ['tiles', 'Tiles'], ['uneven', 'Uneven blocks'], ['seams', 'Seams'], ['squares', 'Squares'], ['bars', 'Bars'], ['maze', 'Maze']], 'How a face is divided. Seams: black tiles with light between them. Squares: outlines one inside the other.'),
      sl('cells', 'Pieces', 1, 64, 6, v => String(Math.round(v)), 'How many pieces across a face.', { step: 1, when: { lay: ['tiles', 'uneven', 'seams', 'squares', 'bars', 'maze'] } }),
      ch('cell', 'Piece shape', 'square', [['square', 'Square'], ['round', 'Round'], ['diamond', 'Diamond'], ['plus', 'Plus'], ['outline', 'Outline']], '', { when: { lay: 'tiles' } }),
      ch('barway', 'Bars run', 'up', [['up', 'Upright'], ['flat', 'Flat'], ['mix', 'Mixed']], '', { seg: true, when: { lay: 'bars' } }),
      sl('gap', 'Gap', 0, .9, .12, off(pct), 'The dark space between the pieces.', { when: { lay: ['tiles', 'uneven', 'bars', 'squares'] } }),
      sl('line', 'Line width', .01, .5, .06, pct, 'As a share of one piece.', { when: v => ['seams', 'squares', 'maze'].includes(v.lay) || (v.lay === 'tiles' && ['plus', 'outline'].includes(v.cell)) }),
      sl('inset', 'Dark border', 0, .45, .02, off(pct), 'A black edge round the lit face.', { when: { lay: 'whole' } }),
      sl('soft', 'Softness', 0, 1, .15, off(pct), 'Pieces fade toward their edges; lines get a halo on the face.'),
    ] },
    { name: 'Video on the faces', open: true, rows: [
      { type: 'buttons', buttons: [{ label: 'Load a video or picture', onClick: () => Cube.media.pick() }] },
      { type: 'custom', build: d => Cube.media.card(d) },
      sl('vmix', 'Shows', 0, 1, 0, off(pct), 'How much the video takes the place of the light\'s own colours. The faces, the wet floor and the haze are all lit by it.'),
      ch('vmap', 'Laid on', 'each', [['each', 'Every face'], ['round', 'Round all four'], ['corner', 'Across a corner'], ['mirror', 'Mirrored at the corners'], ['flat', 'Flat, as you see it']], 'Across a corner: one wide picture over two faces, best with the camera at 45°. Flat, as you see it: the cube becomes a window, the picture stays put wherever you look from.', { when: { vmix: '>0' } }),
      ch('vfit', 'Fits by', 'fill', [['fill', 'Filling'], ['whole', 'Showing all of it']], '', { seg: true, when: { vmix: '>0' } }),
      sl('vzoom', 'Zoom', .25, 6, 1, x2, '', { when: { vmix: '>0' } }),
      sl('vx', 'Move across', -1, 1, 0, f2, '', { when: { vmix: '>0' } }),
      sl('vy', 'Move up', -1, 1, 0, f2, '', { when: { vmix: '>0' } }),
      sub('As light', { vmix: '>0' }),
      sl('vpix', 'One colour a piece', 0, 1, 0, off(pct), 'Each piece of the Pattern takes a single colour from the video, as on an LED wall. Needs a pattern with pieces.', { when: { vmix: '>0' } }),
      sl('vsize', 'Bright pieces grow', 0, 1, 0, off(pct), 'With Tiles: the darker the video there, the smaller the piece.', { when: v => v.vmix > 0 && v.lay === 'tiles' }),
      sl('vgain', 'Video brightness', .2, 5, 1, x2, '', { when: { vmix: '>0' } }),
      sl('vblack', 'Dark parts go black', 0, .6, .04, off(pct), 'Keeps a dim video from filling the room with grey.', { when: { vmix: '>0' } }),
      sl('vtint', 'In the light\'s colours', 0, 1, 0, off(pct), 'Bright parts take the Light colour, dim ones the Second.', { when: { vmix: '>0' } }),
      sub('Playing', { vmix: '>0' }),
      sl('vspeed', 'Speed', 0, 4, 1, v => (v ? x2(v) : 'stopped'), '', { when: { vmix: '>0' } }),
      ch('vjump', 'Jumps', 'off', [['off', 'Never'], ['1', 'Each beat'], ['2', '2 beats'], ['4', 'Bar'], ['16', '4 bars']], 'Cuts to another moment of the video.', { when: { vmix: '>0' } }),
    ] },
    { name: 'Colour', open: true, rows: [
      { colors: [{ k: 'c1', label: 'Light', value: '#e8f1ff' }, { k: 'c2', label: 'Second', value: '#3b6dff' }], palette: { presets: [
        { name: 'Moonlight', colors: ['#e8f1ff', '#3b6dff'] }, { name: 'Red room', colors: ['#ff1c12', '#ff7a2a'] }, { name: 'Sodium', colors: ['#ff9a2e', '#ff3b1a'] }, { name: 'Cyan and pink', colors: ['#27d7ff', '#ff2e93'] }, { name: 'Acid', colors: ['#c8ff2e', '#18c98a'] }, { name: 'Violet', colors: ['#7a4bff', '#ff4fd0'] } ] } },
      ch('by', 'Second colour', 'none', [['none', 'Off'], ['some', 'Some pieces'], ['height', 'By height'], ['round', 'Round the cube'], ['tail', 'As it fades'], ['faces', 'Every other face']], 'Where the second colour shows.'),
      sl('mixc', 'How much', 0, 1, 1, pct, '', { when: { by: '!none' } }),
    ] },
  ] },
  { id: 'motion', name: 'Motion', groups: [
    { name: 'How the light plays', open: true, rows: [
      ch('way', 'Plays', 'still', [['still', 'Still'], ['random', 'At random'], ['clouds', 'Drifting'], ['up', 'Upward'], ['round', 'Round the cube'], ['out', 'From the middle'], ['corner', 'Corner to corner'], ['spiral', 'Spiral']], 'The pieces light up in this order. A pattern runs on over the edges from face to face.'),
      ch('sync', 'Speed goes by', 'tempo', [['tempo', 'Tempo'], ['free', 'Seconds']], '', { seg: true, when: { way: '!still' } }),
      sl('rate', 'Speed', -4, 4, 1, v => (v ? f2(v) + (Math.abs(v) === 1 ? ' step' : ' steps') : 'still'), 'Steps a beat (or a second). Four steps are one full pass. Below zero it runs the other way.', { when: { way: '!still' } }),
      sl('waves', 'Waves at once', .25, 5, 1, x2, '', { when: { way: ['clouds', 'up', 'round', 'out', 'corner', 'spiral'] } }),
      sl('tail', 'Fades fast', .5, 30, 5, v => v.toFixed(1), 'Low: a long afterglow. High: a short flash.', { when: { way: ['random', 'up', 'round', 'out', 'corner', 'spiral'] } }),
      sl('share', 'Share lit', 0, 1, 1, pct, 'How many of the pieces take part.'),
      sl('rest', 'Never fully dark', 0, 1, 0, off(pct), 'A glow the pieces keep while they wait.', { when: v => v.way !== 'still' || v.share < 1 }),
      sub('On the beat'),
      sl('beat', 'Pumps', 0, 1, 0, off(pct), 'The light jumps up on each beat and sinks until the next.'),
      sl('flick', 'Flickers', 0, 1, 0, off(pct), 'Like a tube with a loose contact.'),
      sl('pulsew', 'Pulse width', .03, .6, .12, pct, 'A Pulse (the pad, key S, or a trigger) sends a band of light up the cube. This is how tall the band is.'),
    ] },
    { name: 'The cube', open: true, rows: [
      sl('gapy', 'Floats at', .005, 1.5, .05, v => (v * 100).toFixed(1) + '%', 'The space between the floor and the cube\'s lowest point, as a share of its size.'),
      sl('bob', 'Rises and sinks', 0, .3, .008, off(v => (v * 100).toFixed(1) + '%'), 'How far it hovers up and down.'),
      sl('sway', 'Sways', 0, 12, 0, off(v => v.toFixed(1) + '°'), 'A slow, uneven lean.'),
      sl('spin', 'Turns', -60, 60, 0, v => (v ? Math.round(v) + '°/s' : 'still')),
      sl('turn', 'Turned to', -180, 180, 0, deg),
      sl('stand', 'Stands on its corner', 0, 1, 0, off(pct), 'Tips the cube until it balances on one corner.'),
      sl('speed', 'Overall speed', 0, 3, 1, v => (v ? x2(v) : 'still'), 'Hovering, haze, water and dust.'),
    ] },
  ] },
  { id: 'cube', name: 'Cube', groups: [
    { name: 'Surface', open: true, rows: [
      sl('bevel', 'Edge rounding', .001, .2, .01, v => (v * 100).toFixed(1) + '%'),
      sl('grit', 'Texture', 0, 1, .4, off(pct), 'A fine leathery grain that catches the light.'),
      sl('rough', 'Roughness', .12, .9, .42, pct, 'Low: polished like a piano. High: matte.'),
      sl('fill', 'Soft light on it', 0, 3, 1.8, off(x2), 'A large dim lamp high up, so the black faces still read.'),
      sl('fillat', 'Comes from', -180, 180, 38, deg, 'Round the cube, seen from the camera. 0° is straight ahead of it.', { when: { fill: '>0' } }),
    ] },
    { name: 'Frames', open: true, rows: [
      sl('frames', 'Frames', 0, 6, 0, off(v => String(Math.round(v))), 'Thin outlines of the cube around it, one larger than the next.', { step: 1 }),
      sl('fgap', 'Spacing', .03, 1, .28, pct, '', { when: { frames: '>0' } }),
      sl('ftwist', 'Each turned by', -45, 45, 0, deg, 'Every frame turns this much further than the one inside it.', { when: { frames: '>0' } }),
      sl('fspin', 'Turning', -30, 30, 0, v => (v ? Math.round(v) + '°/s' : 'still'), 'The outer frames turn further.', { when: { frames: '>0' } }),
      sl('fbright', 'Brightness', .1, 5, 1, x2, '', { when: { frames: '>0' } }),
      sl('fline', 'Line', .5, 4, 1, v => v.toFixed(1) + ' px', '', { when: { frames: '>0' } }),
      sl('fdot', 'Corner lights', 0, 30, 9, off(v => v.toFixed(0) + ' px'), '', { when: { frames: '>0' } }),
      sl('fglint', 'Sparks running along', 0, 2, 1, off(pct), '', { when: { frames: '>0' } }),
    ] },
  ] },
  { id: 'floor', name: 'Floor', groups: [
    { name: 'Wet floor', open: true, rows: [
      sl('wet', 'Wet', 0, 1, .9, off(pct), 'How much the floor mirrors.'),
      sl('pools', 'Puddles', 0, 1, .35, off(pct), 'How much of it lies under smooth water. The rest is wet, rough ground.'),
      sl('fr', 'Roughness', .02, .8, .36, pct, 'How far the rough ground smears what it mirrors.'),
      sl('grain', 'Grain', 0, 1.5, .3, off(pct), 'How uneven the ground is.'),
      sl('fine', 'Grain is', .4, 8, 2.4, x2, 'Finer grain makes the cube look larger.'),
      sl('pale', 'Floor is', .01, .5, .09, v => (v < .06 ? 'black' : v < .18 ? 'dark' : v < .32 ? 'grey' : 'pale'), 'How much light the ground gives back by itself.'),
    ] },
    { name: 'Water moves', open: true, rows: [
      sl('ripple', 'Ripples', 0, 1, .15, off(pct), 'Slow, wide, uneven.'),
      sl('hum', 'Hum', 0, 1, 0, off(pct), 'Fine rings running outward from under the cube, as if it hummed.'),
      sl('drops', 'Drops', 0, 1, 0, off(pct), 'Rain, or a dripping ceiling.'),
      sl('rings', 'Rings on a pulse', 0, 2, 1, off(pct), 'Each Pulse also sends a ring over the water.'),
    ] },
  ] },
  { id: 'air', name: 'Air', groups: [
    { name: 'Haze', open: true, rows: [
      sl('haze', 'Haze', 0, .6, .1, off(pct), 'How thick the air is. It is lit by the cube, and dims what is far off.'),
      sl('patch', 'Patchy', 0, 1, .45, off(pct), 'Drifting banks instead of even air.'),
      sl('low', 'Lies low', 0, 1, .3, off(pct), 'Gathers near the floor.'),
      { k: 'ca', type: 'color', label: 'Its colour', value: '#b4c6dc' },
      sl('drift', 'Drifts', 0, 3, 1, off(x2)),
    ] },
    { name: 'Back light', open: true, rows: [
      sl('back', 'Back light', 0, 4, 2.3, off(x2), 'A lamp in the haze behind the cube. The cube stands dark against it and throws its shadow toward you.'),
      sl('backy', 'Height', .02, 5, 1.0, x2, '', { when: { back: '>0' } }),
      sl('backd', 'Behind by', .6, 8, 1.15, x2, '', { when: { back: '>0' } }),
      sl('backa', 'To the side', -90, 90, 0, deg, '', { when: { back: '>0' } }),
      ch('backs', 'Stays', 'cam', [['cam', 'Behind it, seen from you'], ['room', 'In its place']], '', { when: { back: '>0' } }),
      { k: 'cb', type: 'color', label: 'Its colour', value: '#b6c4d4' },
    ] },
    { name: 'Dust', open: true, rows: [
      sl('dust', 'Dust', 0, 4000, 500, off(v => String(Math.round(v))), 'Specks that show where the light is.'),
      sl('dustsz', 'Size', .3, 4, 1, x2, '', { when: { dust: '>0' } }),
    ] },
  ] },
  { id: 'camera', name: 'Camera', groups: [
    { name: 'View', open: true, rows: [
      { type: 'buttons', buttons: Cube.SHOTS.map((x, i) => ({ label: x.name, onClick: () => Cube.goShot(i) })) },
      sl('yaw', 'Angle', -180, 180, 45, deg, '45° looks at an edge, 0° straight at a face. Or drag on the picture.'),
      sl('eye', 'Eye height', .02, 12, .42, x2, 'Low: the cube towers over you. In sizes of the cube.'),
      sl('dist', 'Distance', 0, 20, 3.7, x2, 'Along the floor. 0 is right over it. Or scroll on the picture.'),
      sl('fov', 'Lens', 6, 110, 30, deg, 'Wide lenses close up make it massive.'),
      sl('aim', 'Looks at', -1.5, 4, .5, x2, 'Height of the spot in the middle of the picture. Below 0 the reflection fills it.'),
      sl('aimx', 'Sideways', -4, 4, 0, f2, 'Puts the cube off the middle. Or drag with the right button.'),
      sl('roll', 'Tilts', -180, 180, 0, deg),
      sl('ease', 'Follows softly', 0, 4, .35, off(v => v.toFixed(2) + ' s'), 'The camera has weight: it takes this long to get where you put it.'),
    ] },
    { name: 'Shots', open: true, rows: [
      ch('shots', 'Changes shots', 'off', [['off', 'Off'], ['made', 'Ready-made'], ['own', 'Your views']], 'Changes the view by itself on the beat. Your views: those you saved with Save view in camera mode. Dragging on the picture takes over again.', { seg: true }),
      { type: 'buttons', buttons: [{ label: 'Next shot', onClick: () => Cube.nextShot() }] },
      ch('shotevery', 'Every', '8', [['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar'], ['8', '2 bars'], ['16', '4 bars'], ['32', '8 bars']], '', { when: { shots: '!off' } }),
      ch('shotway', 'Gets there by', 'cut', [['cut', 'Cutting'], ['glide', 'Gliding']], '', { seg: true, when: { shots: '!off' } }),
      sl('shotglide', 'Glide takes', .05, 1, .7, pct, 'As a share of the time until the next shot. 100% never rests.', { when: { shots: '!off', shotway: 'glide' } }),
      ch('shotord', 'Order', 'turn', [['turn', 'One by one'], ['random', 'At random']], '', { seg: true, when: { shots: '!off' } }),
      sl('creep', 'Creeps', 0, 1, .4, off(pct), 'A slow drift within each shot, so none stands still.', { when: { shots: '!off' } }),
    ] },
    { name: 'Moves', open: true, rows: [
      sl('orbit', 'Circles', -90, 90, 0, v => (v ? v.toFixed(0) + '°/s' : 'still'), 'Round and round the cube.'),
      sl('rollsp', 'Rolls over', -45, 45, 0, v => (v ? v.toFixed(0) + '°/s' : 'still'), 'The horizon turns.'),
      sub('To and fro'),
      sl('movet', 'One move takes', 2, 90, 25, v => Math.round(v) + ' s'),
      sl('swing', 'Swings', 0, 120, 0, off(deg), 'From side to side round the cube.'),
      sl('crane', 'Rises', 0, 6, 0, off(x2), 'Up like a crane and down again, always looking at the cube.'),
      sl('push', 'In and out', 0, .9, 0, off(pct), 'Comes closer and moves away again.'),
      sl('vertigo', 'Stretches the room', 0, 1.2, 0, off(pct), 'Moves in while the lens opens: the cube keeps its size, the space behind it changes.'),
      sub('By hand'),
      sl('hand', 'Unsteady hand', 0, 4, .12, off(pct)),
      sl('handsp', 'Its pace', .2, 5, 1, x2, '', { when: { hand: '>0' } }),
    ] },
    { name: 'On the beat', open: true, rows: [
      sl('kick', 'Punches in', 0, 1, 0, off(pct), 'The lens jumps closer on each beat and eases back.'),
      sl('shake', 'Shakes', 0, 1, 0, off(pct), 'A jolt on each beat.'),
      { type: 'note', text: 'Triggers can also fire Punch in, Shake and Next shot on a bass hit or snare.' },
    ] },
    { name: 'Depth of field', open: true, rows: [
      sl('dof', 'Out of focus', 0, 2, 0, off(pct), 'How blurred things get in front of and behind the focus.'),
      ch('focuson', 'Focus on', 'cube', [['cube', 'The cube'], ['near', 'The floor before it'], ['own', 'A distance']], '', { seg: true, when: { dof: '>0' } }),
      sl('focus', 'Distance', .1, 15, 2.5, x2, '', { when: { dof: '>0', focuson: 'own' } }),
    ] },
  ] },
  { id: 'finish', name: 'Finish', groups: [
    { name: 'Picture', open: true, rows: [
      sl('glow', 'Glow', 0, 1.5, .32, off(pct), 'Light spilling over in the lens.'),
      sl('spread', 'Glow reaches', .3, .9, .68, pct),
      sl('expo', 'Exposure', .2, 4, 1, x2),
      sl('contrast', 'Contrast', 0, 1, .25, off(pct)),
      sl('vig', 'Dark corners', 0, 1, .3, off(pct)),
      sl('trail', 'Light trails', 0, 4, 0, off(v => v.toFixed(2) + ' s'), 'A slow shutter: light burns in and takes this long to fade. Best with a moving camera, a turning cube or fast patterns.'),
      { k: 'c0', type: 'color', label: 'The dark', value: '#010204' },
      ch('sharp', 'Quality', '1', [['0.5', 'Fast'], ['0.75', 'Medium'], ['1', 'Full']], 'How many pixels are drawn.', { seg: true }),
    ] },
  ] },
];

const pal = (a, b, c) => ({ c1: a, c2: b, cb: c || a, ca: '#ffffff' });
Cube.PRESETS = [
  { name: 'Monolith', desc: 'Black, floating on a sheet of light.', values: {} },
  { name: 'Red room', values: { ...pal('#ff160c', '#ff6a1f', '#7a0d0a'), power: 1.9, pools: .4, haze: .16, back: .8, pale: .16 } },
  { name: 'Panels', desc: 'Every face a wall of tiles that switch at random.', values: { sides: .8, top: .5, under: .6, lay: 'tiles', cells: 6, gap: .16, way: 'random', share: .3, rate: .5, tail: 3, rest: .01, power: 1.1, pools: .6, back: .25, fill: .4, by: 'some', mixc: .7, yaw: 38 } },
  { name: 'Uneven', values: { ...pal('#dfeaff', '#ff3a1c', '#8aa0c0'), sides: .8, top: .4, under: .4, lay: 'uneven', cells: 9, gap: .1, way: 'random', share: .28, rate: .5, tail: 2, power: 1, by: 'some', mixc: 1, pools: .7, back: .3, yaw: 30, aim: .55 } },
  { name: 'Seams', desc: 'Light runs up through the cracks.', values: { ...pal('#8fe3ff', '#2456ff', '#3c5f86'), sides: 1, top: 1, under: 1, lay: 'seams', cells: 5, line: .025, soft: .5, way: 'up', rate: .5, tail: 3, rest: .06, power: 1.7, by: 'tail', pools: .65, back: .3 } },
  { name: 'Portal', desc: 'One square of light inside thin frames.', values: { ...pal('#e4f3ff', '#7fb6e6', '#5a7f9f'), under: 0, sides: 1, which: 'front', lay: 'squares', cells: 1, line: .035, gap: 0, soft: .4, power: 3, ca: '#7fa8d8', frames: 3, fgap: .3, fbright: 1.4, gapy: .62, yaw: 0, eye: 1.05, aim: 1.02, dist: 5, fov: 34, haze: .22, back: .5, backy: 1.1, pools: .8, ripple: .3, dust: 1500, fill: .1, glow: .45 } },
  { name: 'Tunnel of squares', values: { ...pal('#ff2e6e', '#4b5dff', '#40325f'), under: .7, sides: 1, top: .6, lay: 'squares', cells: 7, line: .05, gap: 0, way: 'out', rate: 1, tail: 4, power: 2, by: 'tail', pools: .8, back: .25, yaw: 45 } },
  { name: 'Scanner', values: { ...pal('#ffffff', '#5fa8ff', '#5a7390'), under: .5, sides: 1, top: 1, lay: 'bars', barway: 'flat', cells: 24, gap: .35, way: 'up', rate: 1, tail: 18, power: 1.6, pools: .5, back: .3, eye: .2, fov: 48, dist: 2.7, aim: .58 } },
  { name: 'Beacon', desc: 'Light turns round the cube and sweeps the haze.', values: { ...pal('#ffd9a0', '#ff5a1f', '#6a4a30'), under: 0, sides: 1, lay: 'bars', cells: 10, gap: .1, way: 'round', rate: 1, tail: 6, power: 1.7, by: 'tail', haze: .3, patch: .7, back: 0, pools: .7, eye: .5, dist: 5, fov: 34 } },
  { name: 'Lantern', desc: 'Soft clouds of light behind frosted faces.', values: { ...pal('#ffb067', '#ff4d5e', '#5c3a36'), under: .4, sides: .8, top: .8, lay: 'whole', soft: .5, inset: .0, way: 'clouds', rate: .5, share: .6, waves: .8, power: .9, by: 'height', haze: .16, back: .1, pools: .9, ripple: .3, gapy: .2, bob: .03, spin: 4 } },
  { name: 'On its corner', values: { ...pal('#e9f2ff', '#4a7dff', '#7f96b5'), stand: 1, spin: 14, under: .4, sides: 1, top: 1, lay: 'seams', cells: 1, line: .02, soft: .5, power: 2.6, ca: '#8fb4e0', gapy: .12, bob: .03, pools: .85, hum: .4, eye: .45, dist: 5, aim: .85, fov: 34, back: .8 } },
  { name: 'Hum', desc: 'The water shivers under it, on the beat.', values: { ...pal('#b9d8ff', '#3b6dff', '#7f9cc4'), beat: .7, hum: 1, pools: 1, ripple: .05, power: 1.35, gapy: .14, eye: .75, dist: 4.4, aim: .42 } },
  { name: 'Maze', values: { ...pal('#c9ff3a', '#14c98c', '#2e4a3c'), sides: 1, under: 1, top: 1, lay: 'maze', cells: 7, line: .1, soft: .3, way: 'corner', rate: .5, tail: 3, rest: .04, power: 1.6, by: 'tail', pools: .7, back: .3 } },
  { name: 'Under the giant', desc: 'Right in front of it, looking up.', values: { sides: .8, under: .5, lay: 'tiles', cells: 16, gap: .3, cell: 'round', way: 'clouds', share: .4, rate: .5, waves: 1.3, power: 1.2, eye: .07, dist: 1.45, fov: 78, aim: .5, yaw: 28, fine: 6, pools: .6, haze: .16, back: 1.6, backy: 1.6 } },
  { name: 'Rain', values: { ...pal('#ff2c1a', '#2f6bff', '#31507c'), drops: .9, ripple: .3, pools: 1, wet: 1, under: .5, sides: .7, by: 'faces', lay: 'squares', cells: 1, line: .015, power: 2.2, haze: .2, back: .5, flick: .25, eye: .5 } },
  { name: 'Long exposure', values: { ...pal('#ff3a24', '#3b6dff', '#2a3040'), sides: 1, under: .3, top: 1, lay: 'squares', cells: 1, line: .012, soft: .1, power: 3, spin: 30, trail: 1.8, stand: .35, gapy: .3, haze: .06, back: .1, pools: .9, by: 'faces', dist: 5, aim: .8, eye: .7, dust: 0 } },
  { name: 'Screen', desc: 'Your video on every face.', video: { vmix: 1, vmap: 'mirror' }, values: { sides: .9, top: .6, under: .7, lay: 'whole', soft: 0, inset: .015, power: 1.1, pools: .7, back: .25, fill: .5, cb: '#5a6880', ca: '#ffffff', haze: .14 } },
  { name: 'LED wall', desc: 'One wide video across a corner, a light for every pixel.', video: { vmix: 1, vmap: 'corner', vpix: 1, vgain: 1.6 }, values: { sides: 1, top: .5, under: .6, lay: 'tiles', cells: 48, gap: .28, cell: 'square', soft: .2, power: 1.6, pools: .75, back: .2, fill: .4, cb: '#5a6880', ca: '#ffffff', haze: .14, eye: .3, dist: 2.7, fov: 44 } },
  { name: 'Dots', desc: 'The video as dots that grow where it is bright.', video: { vmix: 1, vmap: 'mirror', vpix: 1, vsize: 1, vtint: 1, vgain: 2 }, values: { ...pal('#fff3df', '#ff3a1c', '#5b4038'), sides: 1, top: 1, under: .6, lay: 'tiles', cell: 'round', cells: 36, gap: .06, soft: 0, power: 1.7, pools: .8, back: .2, haze: .12, swing: 25, movet: 40, eye: 1.4, dist: 3.6 } },
  { name: 'Broken screen', video: { vmix: 1, vmap: 'round', vpix: .0, vjump: '4' }, values: { sides: 1, top: .6, under: .6, lay: 'uneven', cells: 11, gap: .06, soft: 0, way: 'random', share: .55, rate: .5, tail: 4, rest: .015, power: 1.6, pools: .7, back: .25, fill: .4, cb: '#5a6880', orbit: 6 } },
  { name: 'Directed', desc: 'The camera cuts from shot to shot on the beat.', values: { sides: .8, top: .5, under: .8, lay: 'seams', cells: 4, line: .03, soft: .5, way: 'up', rate: .5, tail: 4, rest: .05, power: 1.5, pools: .7, back: .8, shots: 'made', shotevery: '8', dof: .5, creep: .6 } },
  { name: 'Overhead', desc: 'Straight down, turning.', values: { ...pal('#ff3b1c', '#ffb36b', '#40201a'), under: 1.6, sides: .8, top: 1, lay: 'squares', cells: 6, line: .05, gap: 0, soft: .4, way: 'out', rate: -1, tail: 3, rest: .04, by: 'tail', power: 1.8, haze: .16, back: 0, pools: .6, gapy: .16, eye: 6, dist: 0, fov: 25, orbit: 6, fill: .8 } },
];
Cube.LIT = LIT;
Cube.QUIET = { hero: ['under', 'sides', 'top', 'power', 'gap', 'soft', 'mixc', 'share', 'beat', 'pulsew', 'gapy', 'stand', 'bevel', 'grit', 'rough', 'wet', 'pools', 'fr', 'ripple', 'hum', 'haze', 'patch', 'low', 'back', 'eye', 'dist', 'glow', 'spread', 'expo', 'vmix', 'vpix', 'vsize', 'dof', 'kick', 'shake', 'creep'], value: ['cells', 'frames'], line: ['turn', 'fillat', 'ftwist', 'yaw', 'roll', 'backa'],
  tint: gid => ({ light: '#f0d88e', motion: '#8fd3c1', cube: '#c4b5ea', floor: '#a3d2e3', air: '#9fd8b8', camera: '#abb9e6', finish: '#e6b3c6' })[gid.split('/')[0]] || null };
})();
