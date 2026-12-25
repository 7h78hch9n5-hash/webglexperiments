/* Light Leaks: the gallery's Light Leaks as a layer (from experiments/light-leaks on main). It draws only the SOURCES, plain bright
   shapes (Leak: bars, a block, a frame, streaks) or rings of fine line (Paths), plus stars and dust. What makes them look like light
   is effects: a new Light Leaks layer comes with Smear (or Rays), Prism, Glow and Grain on it, set as the gallery's styles had them.
   [studio]: GLSL 3; Ground can be see-through; cuts take their variation from the cut's number and the beat's jolt from the beat's
   number, so any moment always looks the same (scrubs, loops, renders); New variation takes its seed from the clock's time. While a
   Nested / Touching variation is still gliding to its new place (Change takes), a jump snaps it there. */
import { program, draw, hexRGB } from '../core/gl.js';
import { follower, phase } from './util.js';

const pct = (v) => Math.round(v * 100) + '%', offOr = (f) => (v) => (v ? f(v) : 'off'), f2 = (v) => v.toFixed(2), deg = (v) => Math.round(v) + '°', px1 = (v) => v.toFixed(1) + ' px';
const STYLES = [['leak', 'Leak'], ['paths', 'Paths']];
const SHAPES = [['bars', 'Bars'], ['block', 'Block'], ['frame', 'Frame'], ['streaks', 'Streaks']];
const K = (style, k, label, min, max, value, format, tip, more) => Object.assign({ k, label, min, max, step: max - min > 20 ? 1 : .01, value, format: format || f2, tip, when: { style } }, more || {});
const L = (...a) => K('leak', ...a), P = (...a) => K('paths', ...a);
const SUB = (style, text) => ({ type: 'sub', text, when: { style } });
const isIn = (...s) => (v) => v.style === 'leak' && s.includes(v.lk_shape);
const LEAK = [
  SUB('leak', 'Shape'),
  { k: 'lk_shape', type: 'chips', label: 'Shape', options: SHAPES, value: 'bars', seg: true, when: { style: 'leak' }, tip: 'Bars: short bright slabs. Block: a filled rectangle. Frame: only its outline, like a lit doorway. Streaks: thin upright lines of uneven height.' },
  L('lk_w', 'Width', .05, 1.6, .55, f2, 'How wide the shape is. Streaks: how far apart they spread.'),
  L('lk_h', 'Height', .05, 1.6, .8, f2, 'How tall the block, the frame or the streaks are.', { when: isIn('block', 'frame', 'streaks') }),
  L('lk_n', 'How many', 1, 12, 2, (v) => String(Math.round(v)), 'Bars: up to 4, stacked. Streaks: up to 12.', { step: 1, when: isIn('bars', 'streaks') }),
  L('lk_gap', 'Spacing', .02, .8, .14, f2, 'How far apart the bars sit.', { when: (v) => v.style === 'leak' && v.lk_shape === 'bars' && v.lk_n > 1 }),
  L('lk_t', 'Thickness', 1, 80, 30, px1, 'How thick a bar, a streak or the frame\'s line is.', { step: .5, when: isIn('bars', 'frame', 'streaks') }),
  L('lk_edge', 'Soft edge', 0, 1, .25, pct, 'How gently the shape\'s own edge fades. 0%: cut clean.'),
  L('lk_lean', 'Lean', -1, 1, .12, f2, 'Slants the shape sideways, as if seen at an angle.'),
  SUB('leak', 'Movement'),
  L('lk_travel', 'Travels', -2, 2, 0, (v) => (v ? f2(v) : 'still'), 'The shape slides steadily up or down through the picture and comes back in at the other side, at Speed 1×.'),
];
const PATHS = [
  SUB('paths', 'Rings'),
  P('pa_n', 'Rings', 1, 8, 4, (v) => String(Math.round(v)), 'How many rings of line. The first sits in the middle; the others lie round it.', { step: 1 }),
  { k: 'pa_lay', type: 'chips', label: 'Laid out', options: [['nest', 'Nested'], ['chain', 'Touching'], ['scatter', 'Scattered']], value: 'nest', seg: true, when: { style: 'paths' }, tip: 'Nested: each ring lies inside the one before and touches it at one point, rolling round inside it. Touching: rings in a row, each touching the next from outside. Scattered: each its own place round the middle.' },
  P('pa_size', 'Ring size', .1, 1.4, .42, f2, 'The middle ring\'s size. The others are smaller and larger than it.'),
  P('pa_scatter', 'Scatter', 0, 1.5, .55, f2, 'How far from the middle the other rings lie.', { when: (v) => v.style === 'paths' && v.pa_n > 1 && v.pa_lay !== 'nest' }),
  P('pa_w', 'Line', .5, 12, 1.6, px1, 'How thick the line is.', { step: .1 }),
  P('pa_wmix', 'Line mix', 0, 1, .6, offOr(pct), 'How unlike the rings\' lines are: some hair thin, some heavy.'),
  P('pa_arc', 'Arc', .05, 1, 1, pct, 'How much of each ring is drawn. Under 100% they are open arcs, each turned its own way.'),
  P('pa_wob', 'Wobble', 0, 1, .15, offOr(pct), 'Bends the rings out of round.'),
  SUB('paths', 'Discs & light'),
  P('pa_solid', 'Solid discs', 0, 1, .5, offOr(pct), 'The share of rings that are dark discs: they hide whatever lies behind them, like the moon in an eclipse.'),
  P('pa_cres', 'Crescent', 0, 1, .7, offOr(pct), 'Each ring is lit from one side: heavy and bright there, thinning to almost nothing opposite. Nested and Touching: the bright side is where two rings meet.'),
  P('pa_glint', 'Glints', 0, 2, .7, offOr(f2), 'A hot point with a thin flare across it, on each ring\'s bright side.'),
  SUB('paths', 'Movement'),
  P('pa_pace', 'Pace', 0, 2, .3, (v) => (v ? v.toFixed(2) + '\u00d7' : 'by hand'), 'How fast the rings move, on top of Speed. Low: slow motion. 0: they only move when Position is turned.'),
  P('pa_pos', 'Position', 0, 1, 0, pct, 'Moves the rings by hand: turning it rolls them and sinks the view into them (when Dive is on). Put an LFO, a macro or the sound on it to drive the motion yourself.'),
  P('pa_dive', 'Dive', -2, 2, .25, (v) => (v ? f2(v) : 'still'), 'Scattered: the rings fly outward from the middle, each fading in small and out large, like falling into them (below 0: inward). Nested and Touching: the view sinks slowly into the rings and comes back out.'),
  P('pa_draw', 'Draws in', 0, 6, 1.5, (v) => (v ? v.toFixed(1) + ' s' : 'at once'), 'After each new variation the rings draw themselves round, over this long. (Nested and Touching: only when Change takes is a cut.)'),
  P('pa_drift', 'Roll', 0, 2, .5, (v) => (v ? f2(v) : 'still'), 'The rings wander round their places (Nested: roll round inside each other), at Speed 1×.'),
  P('pa_same', 'In step', 0, 1, .3, pct, 'How alike the rings roll. 0%: each its own speed and way. 100%: all together, like one machine.', { when: (v) => v.style === 'paths' && v.pa_lay !== 'scatter' }),
  P('pa_turn', 'Turn', -2, 2, 0, (v) => (v ? f2(v) : 'still'), 'The whole arrangement turns slowly round.', { when: (v) => v.style === 'paths' && v.pa_lay !== 'scatter' }),
  P('pa_swell', 'Swell', 0, 1, .3, offOr(pct), 'The rings slowly grow and shrink against each other.', { when: (v) => v.style === 'paths' && v.pa_lay !== 'scatter' }),
  P('pa_morph', 'Change takes', 0, 8, 3, (v) => (v ? v.toFixed(1) + ' s' : 'a cut'), 'A new variation does not jump: the rings glide to their new sizes and places over this long. 0: a hard cut.', { step: .1, when: (v) => v.style === 'paths' && v.pa_lay !== 'scatter' }),
  P('pa_glide', 'Soft jolts', 0, 1, .7, pct, 'How softly the rings take the beat\'s jolts (Motion › Jolts). 0%: they snap.', { when: (v) => v.style === 'paths' && v.pa_lay !== 'scatter' }),
  P('pa_spin', 'Arcs turn', -2, 2, .4, (v) => (v ? f2(v) : 'still'), 'Open arcs turn round their rings.', { when: (v) => v.style === 'paths' && v.pa_arc < 1 }),
];
const NIGHT = ['#020103', '#ff4a1c', '#7a0a14', '#fff4e6', '#2b6bff'];
const COLS = [['c_bg', 'Ground'], ['c_light', 'Light'], ['c_deep', 'Falls off to'], ['c_hot', 'Core'], ['c_alt', 'Second light']];
const pal = (a) => Object.fromEntries(COLS.map(([k], i) => [k, a[i]]));
const PALS = [
  { name: 'Ember', colors: NIGHT },
  { name: 'White light', colors: ['#000000', '#f2f4ff', '#3a4a6a', '#ffffff', '#9fc4ff'] },
  { name: 'Rose and blue', colors: ['#030108', '#ff3a6a', '#5a0a3a', '#fff0f4', '#3d8bff'] },
  { name: 'Amber', colors: ['#040201', '#ff9a2e', '#6a2002', '#fff6d8', '#ff3d5a'] },
  { name: 'Ice', colors: ['#00030a', '#5fa8ff', '#0a1a66', '#ffffff', '#b06cff'] },
  { name: 'Acid', colors: ['#010301', '#b8ff3a', '#0a4a2a', '#fbfff0', '#2ee0d0'] },
];
const TABS = [
  { id: 'shape', name: 'Shape', groups: [
    { name: 'Style', open: true, rows: [
      { k: 'style', type: 'chips', label: 'Style', options: STYLES, value: 'leak', seg: true, tip: 'Leak: a few plain bright shapes, dragged out like light leaking onto film. Paths: rings of fine line, streaked into rays round the middle. A new Light Leaks layer comes with the effects that make it look like light (Smear or Rays, Prism, Glow, Grain); change or remove them in its Layer tab.' },
      ...LEAK, ...PATHS,
    ] },
    { name: 'Placement', rows: [
      { k: 'size', label: 'Size', min: .3, max: 2.5, step: .01, value: 1, format: (v) => f2(v) + '×' },
      { k: 'angle', label: 'Turned', min: -180, max: 180, step: 1, value: 0, format: deg },
      { k: 'px', label: 'Across', min: -1, max: 1, step: .01, value: 0, format: f2, tip: 'Left to right. 0 is the middle.' },
      { k: 'py', label: 'Up', min: -1, max: 1, step: .01, value: 0, format: f2, tip: 'Down to up. 0 is the middle.' },
      { k: 'vary', label: 'Variation', min: 0, max: 1, step: .01, value: .5, format: offOr(pct), tip: 'How much each new variation moves, resizes and leans the shape (the New variation action, or Motion › New variation every).' },
    ] },
  ] },
  { id: 'light', name: 'Light', groups: [
    { name: 'Light', open: true, rows: [
      { k: 'bright', label: 'Brightness', min: 0, max: 3, step: .01, value: 1, format: pct },
      { k: 'halo', label: 'Halo', min: 0, max: 1, step: .01, value: .3, format: offOr(pct), tip: 'A soft fall of light round the shape, in the Falls off to colour. The wide glow is Post › Glow.' },
      { k: 'hot', label: 'Hot core', min: 0, max: 2, step: .01, value: 1, format: offOr(pct), tip: 'How white-hot the middle of the shape burns.' },
      { k: 'flick', label: 'Flicker', min: 0, max: 1, step: .01, value: .15, format: offOr(pct), tip: 'The light wavers unevenly, like a bulb or a flame.' },
    ] },
    { name: 'Stars and dust', open: true, rows: [
      { k: 'stars', label: 'Stars', min: 0, max: 1, step: .01, value: .45, format: offOr(pct), tip: 'Fine points of light over the dark ground.' },
      { k: 'dust', label: 'Dust', min: 0, max: 1, step: .01, value: .3, format: offOr(pct), tip: 'A few larger, softer specks, like dust on film.' },
      { k: 'twinkle', label: 'Twinkle', min: 0, max: 1, step: .01, value: .4, format: offOr(pct), when: (v) => v.stars > 0 },
      { k: 'sdrift', label: 'Drift', min: -40, max: 40, step: 1, value: 4, format: (v) => (v ? Math.round(v) + ' px/s' : 'still'), tip: 'The stars and dust slide slowly up or down, at Speed 1×.', when: (v) => v.stars > 0 || v.dust > 0 },
    ] },
  ] },
  { id: 'colour', name: 'Colour', groups: [
    { name: 'Colours', rows: [
      { k: 'see', type: 'chips', seg: true, label: 'Ground', value: 'colour', options: [['colour', 'Its colour'], ['clear', 'See-through']], tip: 'See-through: only the light is drawn, so it lays over the layers under it (try the Add or Screen blend).' },
      { type: 'color', colors: COLS.map(([k, label], i) => ({ k, label, value: NIGHT[i] })), palette: { presets: PALS } },
      { k: 'tint', label: 'Second light', min: 0, max: 1, step: .01, value: .5, format: offOr(pct), tip: 'How far every other bar, streak or ring turns to the Second light colour.' },
    ] },
  ] },
  { id: 'motion', name: 'Motion', groups: [
    { name: 'Movement', open: true, rows: [
      { k: 'speed', label: 'Speed', min: 0, max: 6, step: .01, value: 2, format: (v) => (v ? f2(v) + '×' : 'still') },
      { k: 'live', label: 'Restless', min: 0, max: 1, step: .01, value: .6, format: offOr(pct), tip: 'The parts move on their own: bars slide against each other, streaks grow, shrink and waver one by one, a block or frame stretches, rings swell.' },
      { k: 'sway', label: 'Sway', min: 0, max: 1, step: .01, value: .6, format: offOr(pct), tip: 'The shape slides, stretches and leans slowly on its own.' },
      { k: 'breath', label: 'Breathing', min: 0, max: 1, step: .01, value: .4, format: offOr(pct), tip: 'How much the light swells and dims in a slow rhythm.' },
      { k: 'beat', label: 'Beats', min: 0, max: 1, step: .01, value: .6, format: offOr(pct), tip: 'The light pumps on every beat of the Tempo.' },
      { k: 'jolt', label: 'Jolts', min: 0, max: 1, step: .01, value: .5, format: offOr(pct), tip: 'On every beat the shape snaps to a slightly different place and size (Leak), or the rings lurch forward (Paths).' },
      { k: 'follow', label: 'Leans to the pointer', min: 0, max: 1, step: .01, value: .2, format: offOr(pct), tip: 'In Interact mode (key I) the light leans toward the pointer.' },
      { k: 'swell', label: 'Pulse size', min: 0, max: 1, step: .01, value: .5, format: pct, tip: 'How big a Pulse is (an action: a note or a sound hit can fire it in Reactions).' },
    ] },
    { name: 'Cuts', open: true, rows: [
      { k: 'cutevery', type: 'chips', label: 'New variation every', options: [['off', 'Off'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar'], ['8', '2 bars'], ['16', '4 bars']], value: '4', steps: false, tip: 'Cuts to a new variation in time with the Tempo, like an edit.' },
      { k: 'cutshape', type: 'chips', label: 'Also a new shape', options: [['off', 'Off'], ['on', 'On']], value: 'off', when: (v) => v.cutevery !== 'off' && v.style === 'leak', tip: 'Each cut also moves on to the next shape.' },
      { k: 'ignite', label: 'Ignites', min: 0, max: 1, step: .01, value: .6, format: offOr(pct), tip: 'Each new variation flares up: it starts small and far too bright, then settles.' },
    ] },
  ] },
];

const lk = (v, p) => ({ values: Object.assign({ style: 'leak' }, p != null ? pal(PALS[p].colors) : {}, v) });
const pa = (v, p) => ({ values: Object.assign({ style: 'paths' }, pal(PALS[p == null ? 1 : p].colors), v) });
const SC = { pa_lay: 'scatter', pa_solid: 0, pa_cres: 0, pa_glint: 0 };   // the first build's plain scattered rings
const PRESETS = [
  { name: 'Dive', desc: 'Two red bars dragged up and down, cutting to a new shape every two bars.', ...lk({ cutevery: '8', cutshape: 'on', ignite: .8 }) },
  { name: 'Sweep', desc: 'Bars travelling up through the picture, the light dragged behind them.', ...lk({ lk_shape: 'bars', lk_n: 3, lk_travel: .5, lk_gap: .3, cutevery: '16' }, 0, { gx_smway: 'one', gx_smdir: -90, gx_smlen: 700 }) },
  { name: 'Bars', ...lk({ lk_shape: 'bars', lk_n: 2, lk_w: .55 }) },
  { name: 'Flame', desc: 'One upright block of white heat.', ...lk({ lk_shape: 'block', lk_w: .16, lk_h: .7, lk_edge: .7, lk_lean: -.1, hot: 1.5 }, 0, { gx_smlen: 700, gx_pramt: 30 }) },
  { name: 'Doorway', desc: 'A lit frame, its edges split into colours.', ...lk({ lk_shape: 'frame', lk_w: .5, lk_h: .8, lk_t: 10, lk_lean: .05, halo: .5 }, 3, { gx_smlen: 200, gx_smamt: 1, gx_pramt: 90, gx_prdir: 20, gx_smtint: '#ffb060' }) },
  { name: 'Streaks', desc: 'Thin upright lines in two colours.', ...lk({ lk_shape: 'streaks', lk_n: 9, lk_w: .9, lk_h: .8, lk_t: 5, tint: .7, live: 1, cutevery: '8' }, 2, { gx_smlen: 320, gx_smway: 'one', gx_pramt: 40, gx_smtint: '#ffffff' }) },
  { name: 'Sideways', desc: 'The same light dragged across instead of up.', ...lk({ lk_shape: 'streaks', lk_n: 5, lk_w: .5, lk_h: .5, lk_t: 8, angle: 90 }, 4, { gx_smdir: 0, gx_prdir: 90, gx_smlen: 600, gx_smtint: '#9fc0ff' }) },
  { name: 'White block', ...lk({ lk_shape: 'block', lk_w: .45, lk_h: .6, lk_edge: .5, hot: .6 }, 1, { gx_pramt: 110, gx_smlen: 260, gx_smtint: '#ffffff' }) },
  { name: 'Paths', desc: 'Rings inside rings, touching and rolling, some of them dark discs; their light trails off as smoke and blue rays.', ...pa({ cutevery: '16', jolt: .3 }) },
  { name: 'Slow machine', desc: 'Slow motion: the rings roll together like one mechanism, the whole thing turning, no cuts.', ...pa({ pa_n: 5, pa_pace: .12, pa_same: 1, pa_turn: .5, pa_swell: .5, pa_dive: .3, pa_drift: 1, cutevery: 'off', jolt: 0, beat: .2, live: .3 }, 1, { gx_rykick: 0, gx_ryjump: 0, gx_prkick: .2, gx_gwkick: .2, gx_rymove: .3, gx_sdamt: 50 }) },
  { name: 'By hand', desc: 'Nothing moves by itself: turn Style \u203a Position (or put an LFO, a macro or the sound on it).', ...pa({ pa_n: 5, pa_pace: 0, pa_dive: .5, pa_drift: 1, pa_swell: 0, cutevery: 'off', jolt: 0, beat: 0, live: 0, sway: 0 }, 1, { gx_rykick: 0, gx_ryjump: 0, gx_prkick: 0, gx_gwkick: 0, gx_rymove: 0 }) },
  { name: 'Two moons', desc: 'Two discs, one resting on the other, lit where they meet.', ...pa({ pa_lay: 'chain', pa_n: 2, pa_size: .55, pa_scatter: 0, pa_solid: 1, pa_cres: .9, pa_glint: 1, pa_w: 2.2, pa_dive: .15, cutevery: 'off' }, 1, { gx_rytwist: 0, gx_rylen: .4, gx_sdamt: 50 }) },
  { name: 'Eclipse', desc: 'One dark disc with a burning edge, smoke running off it.', ...pa({ pa_lay: 'scatter', pa_n: 1, pa_size: .5, pa_w: 2.4, pa_wob: 0, pa_solid: 1, pa_cres: .6, pa_glint: 1.2, halo: .4, pa_dive: 0, live: .6, cutevery: 'off' }, 1, { gx_rytwist: 0, gx_rylen: .45, gx_ryamt: .5, gx_sdamt: 90, gx_sdfeed: .96 }) },
  { name: 'Inside the rings', desc: 'Sinking through ring after ring, only lines, no discs.', ...pa({ pa_n: 7, pa_solid: 0, pa_cres: .5, pa_dive: .6, pa_drift: 1, pa_wmix: 1 }, 1, { gx_rytwist: 80, gx_rylen: .6, gx_sdamt: 40 }) },
  { name: 'Smoke', desc: 'Mostly smoke: the rings melt as fast as they are drawn.', ...pa({ pa_n: 5, pa_solid: .3, pa_drift: 1.2, bright: 1.3 }, 1, { gx_sdamt: 130, gx_sdfeed: .97, gx_sdtwist: .6, gx_sdscale: 14, gx_ryamt: .5, gx_gwamt: 1.2 }) },
  { name: 'Whirlpool', desc: 'Open arcs turning, the rays curled round.', ...pa({ ...SC, pa_n: 6, pa_arc: .45, pa_spin: 1, pa_scatter: .9, pa_size: .5, pa_dive: .5 }, 4, { gx_rytwist: 120, gx_rymove: 1, gx_rylen: .85, gx_ryamt: 1.5, gx_rytint: '#9fb8ff', gx_sdamt: 30 }) },
  { name: 'Falling in', desc: 'Many rings flying past, cut on the beat.', ...pa({ ...SC, pa_n: 8, pa_dive: 1.2, pa_scatter: .5, pa_size: .5, pa_draw: 0, cutevery: '4', ignite: 1, jolt: 1 }, 2, { gx_rytint: '#ff9ab0', gx_rylen: .5, gx_ryamt: 1.5, gx_rytwist: 20, gx_sdamt: 30 }) },
  { name: 'Ember rings', ...pa({ ...SC, pa_n: 5, pa_scatter: .7, pa_w: 2.4, tint: .8 }, 0, { gx_rytint: '#ffb070', gx_rytwist: -40, gx_ryway: 'both', gx_rylen: .4, gx_ryamt: 1.5 }) },
  { name: 'Only the paths', desc: 'The bare lines (switch the layer\'s effects off to see what the light is made from).', ...pa({ pa_n: 6 }) },
];


const FS = `#version 300 es
precision highp float;
uniform float uSee;
out vec4 oc;
uniform vec2 uCenter, uRot, uLean;
uniform float uUnit, uT, uStyle, uSeed, uBright, uHalo, uHot, uBreath, uPulse, uFlick, uPx, uTint, uVary, uSway, uDpr, uLive, uIgn, uCut;
uniform vec3 uJ;                    // this beat's jolt: across, up, size (each -1..1 x Jolts)
uniform vec4 uR[8], uQ[8], uC;     // Paths: each ring as laid out by the page (x, y, radius, how much it shows; uQ: the angle of its bright side, how solid a disc it is, its line's weight, its brightness). uC: laid out by the page (1) or here (0), solid discs, crescent, glints
uniform float uWmix;
uniform vec4 uA, uB, uM, uS;           // the style's own controls (see the frame loop); uM: how far the leak has travelled, the rings' dive (a phase), dive on, draws in (s); uS: stars, dust, twinkle, their drift (px)
uniform vec3 cBg, cLight, cDeep, cHot, cAlt;

float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }
float sdBox(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
// what a shape gives off at distance d from its edge (inside: d < 0). x: the shape itself, y: its halo, z: its white-hot middle
vec3 emit(float d, float edge, float core) {
  float e = max(edge, uPx);
  return vec3(1.0 - smoothstep(-e, e, d), exp(-max(d, 0.0) / (0.02 + uHalo * 0.5)) * uHalo * 0.4, 1.0 - smoothstep(-core, 0.0, d + core * 0.3));
}
// stars and dust: one point in some of the cells of a grid
float specks(vec2 fc, float cell, float share, float rad, float tw) {
  vec2 g = fc / cell, i = floor(g), f = fract(g);
  float h = h2(i + 3.1);
  if (h > share) return 0.0;
  vec2 c = vec2(h2(i + 17.7), h2(i + 9.3)) * 0.8 + 0.1;
  float b = h2(i + 41.3), d = length(f - c) * cell, r = rad * (0.5 + b);
  return exp(-d * d / (r * r)) * (0.22 + 0.5 * b * b) * (1.0 - tw * (0.5 + 0.5 * sin(uT * (1.0 + 5.0 * b) + h * 60.0)));
}

void main() {
  vec2 p = (gl_FragCoord.xy - uCenter) / uUnit;
  p = vec2(p.x * uRot.x - p.y * uRot.y, p.x * uRot.y + p.y * uRot.x) + uLean;
  float t = uT;
  float lum = (1.0 + uBreath * 0.3 * sin(t * 0.43 + 1.0)) * (1.0 + uPulse) * (1.0 - uFlick * 0.6 * n1(t * 9.0 + uSeed) * n1(t * 2.3));
  // this variation's own offsets (-0.5 .. 0.5), and a slow sway
  vec4 v = (vec4(h1(uSeed + 1.0), h1(uSeed + 2.0), h1(uSeed + 3.0), h1(uSeed + 4.0)) - 0.5) * uVary;
  vec2 sw = uSway * vec2(sin(t * 0.31 + uSeed) + 0.4 * sin(t * 0.83 + 1.0), sin(t * 0.27 + 2.0 + uSeed) + 0.4 * sin(t * 0.71));
  float ig = uIgn * exp(-uCut * 3.0);                  // a new variation flares up: small and far too bright, then settles
  lum *= 1.0 + ig * 3.0;
  vec3 acc = vec3(0.0);     // x: shape, y: halo, z: hot
  float alt = 0.0;          // how much of it belongs to the Second light
  float vis = 1.0;          // how much of the ground (stars, dust) the discs leave on show

  if (uStyle < 0.5) {
    // Leak. uA: shape (0 bars, 1 block, 2 frame, 3 streaks), width, height, how many. uB: spacing, lean, soft edge, thickness
    vec2 q = p - vec2(v.x * 0.9 + sw.x * 0.22 + uJ.x * 0.3, v.y * 0.7 + sw.y * 0.16 + uM.x + uJ.y * 0.22);
    q.x -= q.y * (uB.y + v.w * 0.8 + sw.y * 0.14);
    float lv = uLive, grow = (1.0 - 0.55 * ig) * (1.0 + uJ.z * 0.35);
    float W = uA.y * (1.0 + v.z * 0.8 + sw.x * 0.18) * grow, H = uA.z * (1.0 - v.z * 0.6 + sw.y * 0.18) * grow, T = uB.w;
    float edge = uB.z * 0.12;
    if (uA.x < 0.5) {
      float n = min(uA.w, 4.0);
      for (int i = 0; i < 4; i++) {
        float k = float(i); if (k >= n) break;
        float ha = h1(uSeed + k * 3.1), hb = h1(uSeed + k * 5.7);
        float y = (k - (n - 1.0) * 0.5) * uB.x * (1.0 + lv * 0.45 * sin(t * 0.53 + uSeed));
        float w = W * (0.75 + 0.5 * ha) * (1.0 + lv * 0.4 * sin(t * (0.6 + ha) + k * 2.0));
        float x = (hb - 0.5) * W * 0.3 * uVary + lv * W * 0.45 * sin(t * (0.35 + 0.5 * hb) + k * 2.4 + uSeed);
        float d = sdBox(q - vec2(x, y), vec2(w, T * 0.5)) - T * 0.5;
        vec3 e = emit(d, edge * 0.5, T);
        acc += e; alt += e.x * mod(k, 2.0);
      }
    } else if (uA.x < 1.5) {
      W *= 1.0 + lv * 0.35 * sin(t * 0.61 + uSeed); H *= 1.0 + lv * 0.35 * sin(t * 0.47 + 1.0);
      float d = sdBox(q, vec2(W, H));
      acc += emit(d, edge, min(W, H) * 0.8) * vec3(1.0, 1.0, 0.7);
    } else if (uA.x < 2.5) {
      W *= 1.0 + lv * 0.3 * sin(t * 0.57 + uSeed); H *= 1.0 + lv * 0.3 * sin(t * 0.43 + 1.0); T *= 1.0 + lv * 0.5 * sin(t * 0.9);
      float d = abs(sdBox(q, vec2(W, H))) - T;
      acc += emit(d, edge * 0.4, T);
      alt += emit(d, edge * 0.4, T).x * step(0.0, q.x * q.y);            // opposite corners take the Second light
    } else {
      for (int i = 0; i < 12; i++) {
        float k = float(i); if (k >= uA.w) break;
        float a = h1(uSeed + k * 1.7), b = h1(uSeed + k * 4.3 + 9.0), c = h1(uSeed + k * 7.9 + 3.0);
        float x = (a - 0.5) * 2.0 * W + lv * 0.18 * sin(t * (0.2 + 0.5 * b) + c * 9.0);
        float hh = H * (0.25 + 0.75 * b) * (1.0 - lv * 0.75 * (0.5 + 0.5 * sin(t * (0.5 + 1.3 * c) + a * 6.28))), th = T * (0.4 + c);
        float d = sdSeg(q, vec2(x, -H), vec2(x + (c - 0.5) * 0.08, -H + 2.0 * hh)) - th;
        vec3 e = emit(d, edge * 0.3, th) * (0.35 + 0.65 * h1(uSeed + k * 2.9 + 5.0)) * (1.0 - lv * 0.7 * n1(t * (1.0 + 3.0 * a) + k * 13.0));
        acc += e; alt += e.x * step(0.6, h1(uSeed + k * 6.1));
      }
    }
  } else {
    // Paths. uA: rings, ring size, scatter, line (in units). uB: arc, wobble, drift (a phase), arcs turn (a phase)
    float arcNow = uB.x * (uM.w > 0.0 ? smoothstep(0.0, 1.0, uCut / uM.w) : 1.0);
    for (int i = 0; i < 8; i++) {
      float k = float(i); if (k >= uA.x) break;
      float sd = uC.x < 0.5 ? uSeed : 7.0;              // laid out by the page: a variation changes nothing here by itself, the page glides there
      float a = h1(sd + k * 1.3 + 0.5), b = h1(sd + k * 2.9 + 7.0), c = h1(sd + k * 5.1 + 2.0);
      vec2 ctr; float r, fade, la;                     // la: the angle of the ring's bright side
      if (uC.x < 0.5) {
        float s = i == 0 ? 0.41 : fract(c + uM.y);     // s: how far out the ring has flown
        fade = i == 0 ? 1.0 : mix(1.0, smoothstep(0.0, 0.12, s) * (1.0 - smoothstep(0.75, 1.0, s)), uM.z);
        ctr = i == 0 ? vec2(0.0) : uA.z * (vec2(a, b) - 0.5) * 1.6 * mix(1.0, 0.25 + 1.5 * s, uM.z);
        ctr += (0.03 + 0.1 * float(i > 0)) * vec2(sin(uB.z * (0.5 + c) + a * 6.0), cos(uB.z * (0.4 + a) + b * 6.0)) + v.xy * 0.2 * float(i == 0) + uJ.xy * 0.07 * (1.0 + k * 0.3);
        r = uA.y * (0.3 + 1.7 * s) * (1.0 + uLive * 0.14 * sin(t * (0.5 + a) + b * 6.0)) * (1.0 - 0.4 * ig);
        la = a * 6.2832 + uB.z * (c - 0.5) * 0.8;
      } else {
        ctr = uR[i].xy; fade = uR[i].w; la = uQ[i].x;
        r = uR[i].z * (1.0 + uLive * 0.05 * sin(t * (0.5 + a) + b * 6.0));
      }
      vec2 q = p - ctr;
      float ang = atan(q.y, q.x), len = length(q);
      r *= 1.0 + uB.y * 0.12 * (sin(ang * 2.0 + t * 0.3 + a * 6.0) + 0.5 * sin(ang * 5.0 - t * 0.2 + b * 6.0));
      // a solid disc hides what was drawn before it
      float cov = (uC.x < 0.5 ? step(h1(uSeed + k * 9.7 + 4.0), uC.y) : uQ[i].y) * (1.0 - smoothstep(-uPx, uPx, len - r)) * fade;
      acc *= 1.0 - cov; alt *= 1.0 - cov; vis *= 1.0 - cov;
      float lit = 0.5 + 0.5 * cos(ang - la);
      float w = uA.w * (uC.x < 0.5 ? mix(1.0, 0.35 + 2.6 * b * b, uWmix) : uQ[i].z) * (1.0 + uC.z * 2.5 * pow(lit, 6.0));
      float d = abs(len - r) - w;
      float open = cos(ang - a * 6.2832 - uB.w * (c - 0.3) * 2.0), lim = cos(3.14159 * arcNow);
      float m = arcNow >= 0.999 ? 1.0 : smoothstep(lim, lim + 0.05, open) * step(0.001, arcNow);
      vec3 e = emit(d, uPx * 0.7, w) * m * (uC.x < 0.5 ? 0.5 + 0.5 * a : uQ[i].w) * fade * mix(1.0, 0.05 + 1.5 * lit * lit * lit, uC.z);
      vec2 gq = q - r * vec2(cos(la), sin(la));           // the glint: a hot point and a thin flare across it
      float gli = uC.w * fade * m * (exp(-dot(gq, gq) / (r * r * 0.003 + uPx * uPx * 6.0)) + 0.5 * exp(-abs(gq.y) / (uPx * 1.5 + r * 0.004)) * exp(-abs(gq.x) / (r * 0.4 + 0.02)));
      e.xz += gli;
      acc += e; alt += e.x * mod(k, 2.0);
    }
  }

  float body = acc.x + acc.y;
  vec3 light = mix(cLight, cAlt, clamp(alt / max(acc.x, 1e-4) * uTint, 0.0, 1.0));
  vec3 fill = mix(cDeep, light, smoothstep(0.0, 0.8, body));
  vec3 g = (fill * body * uBright + cHot * min(acc.z, 1.5) * acc.x * uHot * 1.4) * lum;
  // stars and dust lie on the ground, behind the light
  vec2 fc = gl_FragCoord.xy / uDpr + vec2(0.0, uS.w);
  float st = specks(fc, 23.0, uS.x * 0.5, 0.9, uS.z) + specks(fc + 71.0, 61.0, uS.x * 0.6, 1.5, uS.z);
  float du = specks(fc * 0.97 + 13.0, 190.0, uS.y * 0.7, 3.2, 0.0) * 0.35;
  g += vec3(0.9, 0.93, 1.0) * (st + du) * vis;
  g = 1.0 - exp(-max(g, 0.0) * 1.35);                                   // bright parts roll off softly instead of clipping
  vec3 col = cBg * (1.0 - max(g.r, max(g.g, g.b))) + g;
  if (uSee > 0.5) { oc = vec4(g, clamp(max(g.r, max(g.g, g.b)), 0.0, 1.0)); return; }   // [studio] see-through ground
  oc = vec4(col, 1.0);
}`;

/* the effects a new layer starts with, by style (the gallery's STYLE_FX, in the studio's effect keys) */
const START_FX = {
  leak: [['smear', { amt: 1.2, len: 560, dir: 90, way: 'both', soft: 0.65, thr: 0.35, tint: '#ff6a3a', move: 0.6 }],
    ['prism', { amt: 40, way: 'line', dir: 0, edge: 0.4, move: 0.5 }],
    ['glow', { amt: 1.5, rad: 170, thr: 0.3, knee: 0.8, tint: '#ffffff' }],
    ['grain', { amt: 0.22, size: 1.5, dark: 0.5 }]],
  paths: [['rays', { amt: 0.6, len: 0.45, way: 'out', twist: 50, cx: 0, cy: 0, thr: 0.2, tint: '#8fc0ff', move: 0.6 }],
    ['prism', { amt: 14, way: 'out', edge: 0.6, move: 0 }],
    ['glow', { amt: 0.8, rad: 60, thr: 0.5, knee: 0.6, tint: '#ffffff' }],
    ['grain', { amt: 0.2, size: 1.5, dark: 0.5 }]],
};
const hj = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

export default {
  kind: 'leaks', name: 'Light Leaks',
  startFx: (v) => START_FX[v && v.style === 'paths' ? 'paths' : 'leak'],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'leaks');
    const time = phase(), travel = phase(), drift = phase(), spin = phase(), sdrift = phase(), lean = follower();
    let pulse = 0, seed = 1, cutAt = -1, cutStart = 0, dive = 0, prevG = 0, turn = 0, swph = 0, manual = null;
    const jolt = [0, 0, 0], JS = [0, 0, 0];
    const RG = new Float32Array(32), RQ = new Float32Array(32);
    const RS = []; for (let i = 0; i < 8; i++) RS.push({ ang: i * 2.4, at: 0, off: 0, rat: 0.6, sol: 0, w: 1, br: 1, ph: 0, fresh: true });
    const V = host.values;

    /* Paths, Nested and Touching: where each ring lies, once a frame (the gallery's layRings). Each ring eases toward what the
       variation asks; a jump of the clock snaps them there and sets the rolling from the clock. */
    function layRings(f, dt, rd, jumped, ringT) {
      const n = Math.min(8, Math.round(V.pa_n)), nest = V.pa_lay === 'nest', C = [];
      const k = V.pa_morph > 0 ? 1 - Math.exp(-dt * 3 / V.pa_morph) : 1, hand = V.pa_pos * 6;
      if (jumped) { turn = ringT * V.pa_turn * 0.5; swph = ringT; } else { turn += rd * V.pa_turn * 0.5; swph += rd; }
      // the beat's jolt, taken softly (Soft jolts); after a jump, eased from the last beat's as playing would have
      const bt = f.beats, bn = Math.floor(bt), since = (bt - bn) * 60 / (f.tempo || 120);
      for (let i = 0; i < 3; i++) {
        if (jumped) { const pv = (hj((bn - 1) * 3.1 + i * 7.7 + 0.5) * 2 - 1) * V.jolt; JS[i] = jolt[i] * V.jolt + (pv - jolt[i] * V.jolt) * (V.pa_glide > 0 ? Math.exp(-since * 6 / V.pa_glide) : 0); }
        else JS[i] += (jolt[i] * V.jolt - JS[i]) * (V.pa_glide > 0 ? 1 - Math.exp(-dt * 6 / V.pa_glide) : 1);
      }
      let x = 0, y = 0, pr = 0;
      for (let i = 0; i < 8; i++) {
        const a = hj(seed + i * 1.3 + 0.5), b = hj(seed + i * 2.9 + 7), c = hj(seed + i * 5.1 + 2), q = RS[i], e = q.fresh || jumped ? 1 : k;
        const sp = (0.25 + 0.5 * b) * (c > 0.5 ? 1 : -1), same = V.pa_same, roll = V.pa_drift * (sp * (1 - same) + 0.5 * same);
        if (jumped) { q.ang = i * 2.4 + ringT * roll; q.ph = ringT * V.pa_drift * (0.3 + 0.4 * b); }
        else { q.ang += rd * roll; q.ph += rd * V.pa_drift * (0.3 + 0.4 * b); }
        q.at += ((a - 0.5) * 2.6 - q.at) * e;
        q.off += ((a - 0.5) * 2.4 - q.off) * e;
        q.rat += (b - q.rat) * e;
        q.sol += ((hj(seed + i * 9.7 + 4) < V.pa_solid ? 1 : 0) - q.sol) * e;
        q.w += ((1 + (0.35 + 2.6 * b * b - 1) * V.pa_wmix) - q.w) * e;
        q.br += (0.5 + 0.5 * a - q.br) * e;
        q.fresh = false;
        if (i >= n) continue;
        const sw = 1 + V.pa_swell * 0.22 * Math.sin(swph * (0.25 + 0.2 * hj(i * 3.7 + 1)) + i * 2.1);
        let r, ang = q.ang + q.at + hand * (sp * (1 - same) + 0.5 * same);
        if (i === 0) r = V.pa_size * (nest ? 1.9 : 0.6) * (nest ? 1 : sw);
        else if (nest) { r = pr * Math.min(0.9, (0.5 + 0.28 * q.rat) * sw); x += (pr - r) * Math.cos(ang); y += (pr - r) * Math.sin(ang); }
        else {
          r = V.pa_size * (0.3 + 0.6 * q.rat) * sw;
          const ca = Math.PI / 2 + q.off * V.pa_scatter + 0.5 * Math.sin(q.ph + hand * (0.3 + 0.4 * b) + i * 2.3);
          x += (pr + r) * Math.cos(ca); y += (pr + r) * Math.sin(ca); ang = ca + Math.PI;
        }
        C.push([x, y, r, ang, q]); pr = r;
      }
      const ph = V.pa_dive ? 0.5 - 0.5 * Math.cos(dive * 5 + V.pa_pos * Math.PI) : 0, L = C[n - 1];
      let fx = 0, fy = 0, z = 1;
      if (nest) { z = Math.pow(Math.min(7, Math.max(1, C[0][2] / L[2] * 0.7)), ph); fx = L[0] * ph; fy = L[1] * ph; }
      else { C.forEach((q) => { fx += q[0] / n; fy += q[1] / n; }); z = Math.pow(1.9, ph); }
      const ct = Math.cos(turn), st = Math.sin(turn);
      RG.fill(0); RQ.fill(0);
      C.forEach((q, i) => {
        const px = (q[0] - fx) * z, py = (q[1] - fy) * z, jk = 0.07 * (1 + i * 0.3);
        RG[i * 4] = px * ct - py * st + JS[0] * jk; RG[i * 4 + 1] = px * st + py * ct + JS[1] * jk;
        RG[i * 4 + 2] = q[2] * z * (1 + JS[2] * 0.05); RG[i * 4 + 3] = 1;
        RQ[i * 4] = q[3] + turn; RQ[i * 4 + 1] = q[4].sol; RQ[i * 4 + 2] = q[4].w; RQ[i * 4 + 3] = q[4].br;
      });
    }

    const nextShape = () => { if (V.style !== 'leak') { manual = 'seed'; return; } const i = SHAPES.findIndex((x) => x[0] === V.lk_shape); host.set('lk_shape', SHAPES[(i + 1) % SHAPES.length][0]); };
    return {
      tabs: TABS, presets: PRESETS,
      actions: [['pulse', 'Pulse', (s) => { pulse = Math.max(pulse, typeof s === 'number' ? s : 1); }], ['shape', 'Next shape', nextShape],
        ['seed', 'New variation', () => { manual = 'seed'; }], ['style', 'Other style', () => host.set('style', V.style === 'leak' ? 'paths' : 'leak')]],
      pointer(e) { lean.pointer(e); },
      render(out, f) {
        const J = f.jumped, sp = V.speed, dt = f.dt || 0, tempo = f.tempo || 120;
        if (J) { pulse = 0; manual = null; }
        const t = time.step(f, sp);
        // cuts in time with the tempo: the variation is the cut's number, so any moment shows its own (a render repeats it)
        if (V.cutevery !== 'off') {
          const every = +V.cutevery, n = Math.floor(f.beats / every);
          if (n !== cutAt) {
            if (cutAt >= 0 && !J && V.cutshape === 'on' && V.style === 'leak') nextShape();
            cutAt = n; seed = 1 + hj(n * 1.618 + 0.37) * 40; cutStart = n * every * 60 / tempo;
          }
        } else if (J) { cutAt = -1; cutStart = f.t - 1000; }
        else cutAt = -1;
        if (manual) { seed = 1 + hj(f.t * 2.71 + 9.1) * 40; cutStart = f.t; manual = null; }
        const cutT = Math.max(0, f.t - cutStart) * sp;
        const bts = f.beats, bn = Math.floor(bts), beatK = Math.exp(-(bts - bn) * 4.5);
        for (let i = 0; i < 3; i++) jolt[i] = hj(bn * 3.1 + i * 7.7 + 0.5) * 2 - 1;     // each beat its own jolt, the same every time
        const rd = dt * sp * V.pa_pace, ringT = f.t * sp * V.pa_pace;
        // the dive: the rings' own pace, plus a lurch forward on every beat that falls away. Added up as exact steps of its sum
        // (G: the beat kicks summed from the start), so playing into a moment and jumping there land on the same place.
        const G = ((n0) => (n0 * (1 - Math.exp(-4.5)) + 1 - Math.exp(-4.5 * (bts - n0))) / 4.5)(Math.floor(bts));
        const dc = sp * V.pa_pace * V.pa_dive * 0.12;
        if (J) dive = dc * (f.t + 6 * V.jolt * G * 60 / tempo);
        else dive += dc * (dt + 6 * V.jolt * (G - prevG) * 60 / tempo);
        prevG = G;
        const tr = V.lk_travel ? travel.step(f, sp * V.lk_travel * 0.5) : (travel.step(f, 0), 0);
        const dr = drift.step(f, sp * V.pa_pace * V.pa_drift), spn = spin.step(f, sp * V.pa_spin), sd = sdrift.step(f, sp * V.sdrift);
        pulse = Math.max(0, pulse - dt * 0.9);
        const m = lean.step(f, V.follow);

        const W = f.W, H = f.H, an = V.angle * Math.PI / 180, unit = f.ref * 0.5 * V.size, px = f.ref / 1080 / unit;
        const span = Math.max(W, H) / unit / 2 + 0.7;
        const U = {
          uCenter: [W / 2 * (1 + V.px), H / 2 * (1 + V.py)], uRot: [Math.cos(an), -Math.sin(an)], uLean: [-m[0] * 0.5, -m[1] * 0.5],
          uUnit: unit, uPx: px, uDpr: f.ref / 1080, uT: t, uSeed: seed, uSee: V.see === 'clear' ? 1 : 0,
          uLive: V.live, uIgn: V.ignite, uCut: cutT, uS: [V.stars, V.dust, V.twinkle, sd], uBright: V.bright, uHalo: V.halo, uHot: V.hot,
          uFlick: V.flick, uTint: V.tint, uVary: V.vary, uSway: V.sway, uBreath: V.breath, uPulse: pulse * pulse * V.swell * 2 + beatK * V.beat * 0.9,
          uJ: [jolt[0] * V.jolt, jolt[1] * V.jolt, jolt[2] * V.jolt],
          uM: [((tr + span) % (2 * span) + 2 * span) % (2 * span) - span, dive, V.pa_dive ? 1 : 0, V.style === 'paths' && V.pa_lay !== 'scatter' && V.pa_morph > 0 ? 0 : V.pa_draw],
          cBg: hexRGB(V.c_bg), cLight: hexRGB(V.c_light), cDeep: hexRGB(V.c_deep), cHot: hexRGB(V.c_hot), cAlt: hexRGB(V.c_alt),
        };
        if (V.style === 'paths') {
          const laid = V.pa_lay !== 'scatter';
          if (laid) layRings(f, dt, rd, J, ringT);
          Object.assign(U, { uStyle: 1, uA: [V.pa_n, V.pa_size, V.pa_scatter, V.pa_w * 0.5 * px], uB: [V.pa_arc, V.pa_wob, dr, spn], uC: [laid ? 1 : 0, V.pa_solid, V.pa_cres, V.pa_glint], uWmix: V.pa_wmix });
        } else Object.assign(U, { uStyle: 0, uA: [SHAPES.findIndex((x) => x[0] === V.lk_shape), V.lk_w, V.lk_h, V.lk_n], uB: [V.lk_gap, V.lk_lean, V.lk_edge, V.lk_t * 0.5 * px] });
        if (V.style === 'paths') { U['uR[0]'] = { v4: RG }; U['uQ[0]'] = { v4: RQ }; }
        draw(gl, prog, out, U);
      },
    };
  },
};
