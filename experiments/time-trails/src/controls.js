'use strict';
/* Time Trails: the panel and the presets. */
(() => {
const pct = v => Math.round(v * 100) + '%', off = f => v => (v ? f(v) : 'off'), f2 = v => v.toFixed(2), x2 = v => f2(v) + '×', deg = v => Math.round(v) + '°', sec = v => v.toFixed(2) + ' s';
const sl = (k, label, min, max, value, format, tip, more) => Object.assign({ k, label, min, max, step: max - min > 40 ? 1 : max - min <= .5 ? .001 : .01, value, format: format || pct, tip }, more || {});
const ch = (k, label, value, options, tip, more) => Object.assign({ k, label, type: 'chips', value, options, tip }, more || {});
const sub = (text, when) => Object.assign({ type: 'sub', text }, when ? { when } : {});
const BG = { bg: '!off' };

Trails.TABS = [
  { id: 'clip', name: 'Clip', groups: [
    { name: 'Video', open: true, rows: [
      ch('what', 'Shows', 'figure', [['figure', 'Made-up dancer'], ['clip', 'Your video']], 'Your video appears here once you have chosen one.', { seg: true }),
      { type: 'buttons', buttons: [{ label: 'Choose a video', onClick: () => Trails.pick() }] },
      { type: 'custom', build: d => Trails.card(d) },
      sl('from', 'Starts at', 0, 60, 0, sec, 'Where in the video to begin. Counts for the next video you choose, or press Read it again.', { step: .1 }),
      sl('secs', 'Length', 1, 10, 5, sec, 'How much of the video to read. A longer stretch takes longer to read and more memory.', { step: .1 }),
    ] },
    { name: 'Playing', open: true, rows: [
      sl('speed', 'Speed', 0, 3, .5, v => (v ? x2(v) : 'frozen'), 'How fast time passes in the video. At 0 the moment stands still and only the camera moves.'),
      ch('ends', 'At the end', 'swing', [['swing', 'There and back'], ['again', 'Starts again']], 'There and back: the trail never breaks.', { seg: true }),
      sl('at', 'Moment', 0, 1, 0, pct, 'Moves the moment on by hand, also while it is frozen. Good for a macro or an LFO.'),
    ] },
  ] },
  { id: 'trail', name: 'Trail', groups: [
    { name: 'Trail', open: true, rows: [
      sl('len', 'Length', 0, 4, 2, sec, 'How far back in time the trail reaches.'),
      sl('ahead', 'Shows what comes next', 0, 2, 0, off(sec), 'A trail in front as well: the moments that are still to come.'),
      sl('dens', 'Slices a frame', .25, 4, 3, v => (v < 1 ? '1 in ' + (1 / v).toFixed(1) : v.toFixed(1)), 'More slices close the gaps: the trail turns from separate pictures into cloth.', { step: .25 }),
      sub('Where it goes'),
      sl('gap', 'Spacing', 0, 6, 2, v => f2(v) + ' m/s', 'How far a slice moves on for every second of its age. At 0 the trail lies where the movement really was.'),
      sl('diry', 'Direction', -180, 180, 118, deg, '0° is toward where the video was filmed from, 90° to the right, 180° away from it.'),
      sl('dirp', 'Rises', -90, 90, 4, deg, 'Up or down.'),
      sl('walk', 'Follows their path', 0, 3, 0, pct, 'How much of the way they really went is in the trail. 0: they stay on one spot. 100%: true to life.'),
      sub('Shape'),
      sl('twist', 'Turns', -180, 180, 0, v => (v ? deg(v) + '/s' : 'off'), 'Older slices turn about the person\'s upright axis: the trail becomes a spiral.'),
      sl('roll2', 'Rolls', -180, 180, 0, v => (v ? deg(v) + '/s' : 'off'), 'Older slices roll about the way the trail goes.'),
      sl('grow', 'Grows', -.6, 1.5, 0, v => (v ? Math.round(v * 100) + '%/s' : 'off'), 'Older slices get larger, or smaller below zero.'),
      sl('wave', 'Waves', 0, .6, 0, off(v => Math.round(v * 100) + ' cm'), 'The trail sways like a ribbon in the wind.'),
      sl('wavef', 'Wave length', .5, 12, 4, v => v.toFixed(1), 'Higher: shorter waves.', { when: { wave: '>0' } }),
      sl('waves', 'Wave speed', -4, 4, .8, x2, '', { when: { wave: '>0' } }),
    ] },
    { name: 'How it fades', open: true, rows: [
      sl('hero', 'The moment now', 0, 3, 1.1, pct, 'Brightness of the newest slice.'),
      sl('tb', 'The trail', 0, 3, .85, pct, 'Brightness of all the older ones.'),
      sl('fade', 'Fades with age', 0, 5, .9, off(f2), ''),
      sl('wear', 'Wears away', 0, 1, .35, off(pct), 'Older slices fall apart into grains.'),
      sl('wearsz', 'Grain size', 1, 40, 9, v => v.toFixed(0), 'Higher: finer.', { when: { wear: '>0' } }),
    ] },
  ] },
  { id: 'look', name: 'Look', groups: [
    { name: 'Slices', open: true, rows: [
      ch('draw', 'Drawn as', 'cloth', [['cloth', 'Cloth'], ['threads', 'Threads'], ['points', 'Points']], '', { seg: true }),
      ch('threadway', 'Threads run', '1', [['1', 'Across'], ['2', 'Upright'], ['3', 'Slanted']], '', { seg: true, when: { draw: 'threads' } }),
      sl('thread', 'Thread spacing', 1, 20, 4, v => v.toFixed(1) + ' px', '', { when: { draw: 'threads' } }),
      sl('threadw', 'Thread width', .05, .95, .4, pct, '', { when: { draw: 'threads' } }),
      sl('ptsz', 'Point size', .5, 12, 3, v => v.toFixed(1), '', { when: { draw: 'points' } }),
      sl('mesh', 'Fineness', 32, 240, 110, v => Math.round(v) + ' across', 'Points across the person. Finer is slower.', { step: 2 }),
      sl('relief', 'Depth', 0, 3, 1, pct, 'How rounded each slice is. 0: flat, like cut paper.'),
      sl('trim', 'Trims the edge', .1, .95, .55, pct, 'Cuts the outline closer, if background shows round the person.'),
    ] },
    { name: 'Light', open: true, rows: [
      sl('ridge', 'Ridges', 0, 1, .55, off(pct), 'Darkens what lies between two frames, so each moment shows as a ridge.'),
      sl('rim', 'Bright edges', 0, 3, .25, off(pct), 'A line of light along the outline of every slice.'),
      sl('fold', 'Folds', 0, 1, .3, off(pct), 'Light from one side across the relief.'),
      sl('sunat', 'Light comes from', -180, 180, -50, deg, '', { when: { fold: '>0' } }),
    ] },
    { name: 'Background', open: true, rows: [
      ch('bg', 'Background', 'trail', [['off', 'Off'], ['still', 'Stands still'], ['trail', 'Trails too']], 'The place it was filmed in.', { seg: true }),
      sl('bgb', 'Brightness', 0, 2, .3, pct, '', { when: BG }),
      sl('bgk', 'Its spacing', 0, 2, .5, pct, 'How far it is drawn out, next to the person.', { when: { bg: 'trail' } }),
      sl('bgn', 'Its slices', 2, 60, 24, v => String(Math.round(v)), '', { step: 1, when: { bg: 'trail' } }),
      sl('sky', 'Sky', 0, 1, 0, off(pct), 'What is endlessly far away.', { when: BG }),
      sl('mist', 'Darkness in the distance', 0, 1, .16, off(f2), ''),
    ] },
    { name: 'Colour', open: true, rows: [
      { colors: [{ k: 'c_bg', label: 'Behind', value: '#030303' }, { k: 'c_a', label: 'Trail, new', value: '#ffb36b' }, { k: 'c_b', label: 'Trail, old', value: '#3a55ff' }] },
      sl('tint', 'Tints the trail', 0, 1, 0, off(pct), 'The trail takes on the two colours, by age.'),
      sl('tintnow', 'Spares the moment now', 0, 1, 1, pct, '', { when: { tint: '>0' } }),
      sl('grey', 'Without colour', 0, 1, 0, off(pct), 'Of the slices, before the tint.'),
      sub('The whole picture'),
      sl('expo', 'Exposure', .1, 5, 1.8, x2, ''),
      sl('con', 'Contrast', .5, 2, 1.18, x2, ''),
      sl('sat', 'Colour', 0, 2, .85, pct, ''),
      sl('vig', 'Dark corners', 0, 1, .55, off(pct), ''),
      sl('zoom', 'Zoom blur', 0, .6, .1, off(pct), 'Everything away from the middle streaks outward.'),
      sl('zoomr', 'Clear middle', 0, .8, .18, pct, '', { when: { zoom: '>0' } }),
    ] },
  ] },
  { id: 'camera', name: 'Camera', groups: [
    { name: 'View', open: true, rows: [
      sl('yaw', 'Round', -180, 180, -14, deg, '0° is where the video was filmed from. Only that side of the person exists: from the side and behind you see the slices edge on or from the back.'),
      sl('pitch', 'Height', -60, 80, 8, deg, ''),
      sl('dist', 'Distance', .25, 4, 1, x2, '1×: as far as the camera that filmed it.'),
      sl('fov', 'Lens', 15, 110, 54, deg, ''),
      sl('aimx', 'Aims sideways', -3, 3, 1.1, f2, ''),
      sl('aimy', 'Aims up', -3, 3, 0, f2, ''),
      sl('rollc', 'Tilt', -180, 180, 0, deg, ''),
      { type: 'buttons', buttons: [{ label: 'As filmed', onClick: () => Trails.asFilmed() }] },
      sub('Moves'),
      sl('sway', 'Sways round', 0, 60, 9, off(deg), 'Goes to and fro by itself.'),
      sl('swayt', 'One sway takes', 3, 60, 18, v => v.toFixed(0) + ' s', '', { when: { sway: '>0' } }),
      sl('orbit', 'Turns', -60, 60, 0, v => (v ? deg(v) + '/s' : 'off'), ''),
      sl('breath', 'In and out', 0, .5, .08, off(pct), ''),
      sl('hold', 'Follows calmly', 0, 1, .8, pct, 'How slowly the camera follows the person.'),
    ] },
    { name: 'Quality', open: true, rows: [
      ch('sharp', 'Sharpness', '1', [['.5', 'Quick'], ['.75', 'Good'], ['1', 'Full']], '', { seg: true }),
      sl('most', 'Slices at most', 20, 400, 200, v => String(Math.round(v)), 'Fewer is faster. A long trail with many slices a frame is thinned out to this.', { step: 10 }),
    ] },
  ] },
];
Trails.VIEW = ['yaw', 'pitch', 'dist', 'fov', 'aimx', 'aimy', 'rollc'];
Trails.QUIET = { hero: ['len', 'gap', 'diry', 'dirp', 'walk', 'dens', 'yaw', 'pitch', 'dist', 'fov', 'rollc', 'speed', 'at'], line: ['diry', 'dirp', 'yaw', 'pitch', 'rollc'] };

const P = (name, values) => ({ name, values });
Trails.PRESETS = [
  P('Ribbon', {}),
  P('Out of the dark', { diry: 156, dirp: 6, gap: 2.2, yaw: -30, aimx: .7, dist: 1.05, fade: 1.3, wear: .3, sway: 12 }),
  P('Pleats', { len: 1.4, dens: 1, gap: 2.4, diry: 74, dirp: 0, ridge: 0, rim: .8, fade: .5, wear: .1, yaw: 6, aimx: 1.1, dist: 1.35, bgb: .16, zoom: .05 }),
  P('Rushing past', { len: 2.6, gap: 2.6, diry: -58, dirp: 1, yaw: 10, pitch: 3, aimx: -1, dist: 1.05, fov: 72, bgb: .45, bgk: .9, bgn: 40, zoom: .24, fade: .8, sway: 6 }),
  P('Where they were', { len: 3, dens: .5, gap: 0, walk: 1.6, bg: 'still', bgb: .35, ridge: 0, rim: .2, fade: 1.1, wear: .1, yaw: 38, pitch: 14, dist: 1.5, aimx: -.6, zoom: 0 }),
  P('Spiral', { len: 2.2, gap: .5, diry: 180, dirp: 62, twist: 110, grow: .2, bg: 'off', fade: 1, yaw: -8, pitch: 10, dist: 1.25, aimx: 0, aimy: .3, rim: .5, expo: 2.6 }),
  P('Threads of light', { draw: 'threads', thread: 5, threadw: .32, dens: 1.5, gap: 1.6, diry: 130, wave: .14, bg: 'off', tint: .75, tb: 1.6, hero: 1.5, ridge: 0, rim: .6, expo: 2.2, yaw: -20, aimx: .8, c_a: '#ffd9a8', c_b: '#5a49ff' }),
  P('Dust', { draw: 'points', ptsz: 2.4, mesh: 150, len: 2.4, dens: 1, gap: 1.9, diry: 104, dirp: 12, wear: .75, wearsz: 22, bg: 'off', tb: 1.4, hero: 1.5, wave: .1, expo: 2.6, ridge: 0, yaw: -10, aimx: .9, zoom: .04 }),
  P('Paper cuts', { len: 2.6, dens: .5, gap: 1.5, diry: 140, relief: 0, ridge: 0, rim: .5, fade: .3, wear: 0, fold: 0, bg: 'off', yaw: -30, aimx: .8, dist: 1.1, zoom: 0 }),
  P('Before and after', { len: 1.5, ahead: 1.5, dens: 2, gap: 1.7, diry: 90, dirp: 0, yaw: 0, pitch: 4, dist: 1.4, aimx: 0, sway: 20, bg: 'off', fade: 1.3, tint: .55, c_a: '#ff8a5c', c_b: '#2f6bff' }),
  P('Frozen', { speed: 0, len: 2.6, gap: 1.8, diry: 124, yaw: -10, aimx: .8, dist: 1.2, sway: 38, swayt: 24, bgb: .22, fade: .7 }),
  P('Black and white', { grey: 1, sat: 0, con: 1.4, expo: 2.4, dens: 1, gap: 2, diry: 108, rim: .7, ridge: 0, bgb: .12, wear: .4 }),
];
})();
