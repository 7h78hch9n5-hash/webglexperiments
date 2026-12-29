/* Time Blocks: squares and rectangles of the picture stop while the rest plays on; after the hold a block runs fast until it has caught
   up, stays behind for good, plays backwards, loops or stutters, and a network of lines joins them. From the gallery (experiments/time-blocks,
   where it works on a video): here it works on whatever it is put on, a video layer, any other layer, or everything under an Effects layer.

   How: thirty times a second of the clock the picture coming in is kept in a ring of the last frames (an array texture). A block is a piece
   of one kept frame: the held one, or the one `delay` frames ago. It remembers, so after a jump of the clock the past is not there yet: the
   blocks of the last few seconds are worked out again (every chance from numbers), but show the first frame until the memory fills.
   Plays: Always, blocks come at their own rate or on the beat; on Steps and Hits each one makes blocks. Left out: drawing blocks by hand. */
import { program, target, draw, uploadCanvas, hexRGB } from '../core/gl.js';
import { HEAD, sl, ch, sub, pct, px } from './common.js';
import { rng, hash } from './when.js';
import { watch } from '../layers/util.js';

const offPct = v => (v ? pct(v) : 'off');
const sec = v => (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s');
const sw = (k, label, value, tip) => ch(k, label, value, [['off', 'Off'], ['on', 'On']], tip);
const seg = (k, label, value, options, tip) => Object.assign(ch(k, label, value, options, tip), { seg: true });
const when = (w, r) => Object.assign(r, { when: v => Object.keys(w).every(k => [].concat(w[k]).includes(v[k])) });
const own = r => Object.assign(r, { when: v => !v.__play || v.__play === 'always' });     // (on steps and hits, those make the blocks)

const ROWS = [
  sub('Placement'),
  ch('place', 'Placed', 'free', [['free', 'Free'], ['grid', 'Grid'], ['grow', 'Grow'], ['split', 'Split']], 'Free: anywhere, any size, overlapping. Grid: blocks snap to an unseen grid, so their edges line up. Grow: the first block lands in the middle and each new one joins the edge of one already there, so they spread outward like a town plan. Split: the picture is cut into halves and thirds again and again, and blocks fill the pieces, so they always fit together.', { seg: true }),
  when({ place: ['grid', 'grow'] }, sl('cols', 'Grid columns', 2, 40, 1, 12, v => Math.round(v) + '')),
  when({ place: 'grow' }, sl('sprawl', 'Sprawl', 0, 1, 0.01, 0.35, pct, 'Low: a tight clump round the middle. High: loose arms reaching out.')),
  when({ place: 'grow' }, sl('gfall', 'Size outward', -1, 1, 0.01, 0.5, v => (Math.abs(v) < 0.005 ? 'Even' : v > 0 ? 'Smaller ' + Math.round(v * 100) + '%' : 'Larger ' + Math.round(-v * 100) + '%'), 'How the blocks change away from the middle: smaller toward the edges, the same everywhere, or larger toward the edges.')),
  when({ place: 'split' }, sl('sfocus', 'Finer in the middle', 0, 1, 0.01, 0.6, pct, 'Split: how much smaller the pieces get toward the middle. Off: the same everywhere.')),
  when({ place: 'split' }, sl('sodd', 'Uneven cuts', 0, 1, 0.01, 0.35, pct, 'Split: how often a piece is cut in thirds instead of in half.')),
  ch('lands', 'Lands', 'any', [['any', 'Anywhere'], ['motion', 'Where it moves'], ['bright', 'On bright spots']], 'Where it moves: blocks land on the parts of the picture that are changing. On bright spots: on the lightest parts.'),
  ch('shape', 'Shape', 'both', [['square', 'Squares'], ['rect', 'Rectangles'], ['both', 'Both'], ['circle', 'Circles'], ['band', 'Bands'], ['strip', 'Strips'], ['any', 'All of them']], 'Bands run across the whole picture, strips from top to bottom: many thin ones, each a little late, give a slit-scan look.'),
  sl('smin', 'Smallest', 0.01, 1, 0.01, 0.08, pct, 'Of the picture’s short side. For bands and strips: how thick.'),
  sl('smax', 'Largest', 0.01, 1, 0.01, 0.35, pct, 'Of the picture’s short side. For bands and strips: how thick.'),
  sl('stretch', 'Stretch', 1, 6, 0.1, 2.5, v => v.toFixed(1) + '×', 'How long a rectangle can be for its width (or the other way round).'),
  sl('maxn', 'At most', 1, 120, 1, 40, v => Math.round(v) + ' blocks', 'When there are more, the oldest block that stayed behind catches up and goes.'),
  sub('Movement'),
  sl('drift', 'Drift', 0, 0.6, 0.005, 0, v => (v ? pct(v) + ' /s' : 'off'), 'Blocks slide slowly, each its own way (along the grid when placed on one), and turn back at the picture’s edge. Of the short side, each second.'),
  sw('carry', 'Carries its picture', 'off', 'Off: a drifting block is a window sliding over the past. On: it takes its piece of the picture along.'),
  sl('grow', 'Grows', 0, 1, 0.01, 0, offPct, 'A block starts smaller and grows to its size while it holds.'),
  sub('Shatter'),
  sl('shat', 'Cuts while held', 0, 12, 1, 0, v => (Math.round(v) ? Math.round(v) + '' : 'off'), 'A stopped block is cut in two, then again and again while it holds, each piece showing a slightly different moment. When it plays on, the pieces close up again. Not for circles.'),
  sl('shatoff', 'Pieces apart', 0, 1, 0.01, 0.15, sec, 'How far apart in time the pieces of a cut block are.'),
  sub('Echo'),
  sl('echo', 'Echoes', 0, 6, 1, 0, v => (Math.round(v) ? Math.round(v) + '' : 'off'), 'Faint copies of earlier moments laid over each block, a trail in time.'),
  sl('echogap', 'Apart', 1, 20, 1, 4, v => Math.round(v) + ' frames', 'How many remembered frames lie between one echo and the next.'),
  sl('echoop', 'Strength', 0, 1, 0.01, 0.5, pct, 'How strongly the echoes show. Each one is fainter than the one before.'),
  sub('Look'),
  sl('ow', 'Outline', 0, 8, 0.5, 1, px),
  ch('oshow', 'Outline shows', 'held', [['held', 'While held'], ['always', 'Always']]),
  sl('oop', 'Outline strength', 0, 1, 0.01, 0.9, pct),
  { type: 'color', colors: [{ k: 'ocol', label: 'Outline', value: '#ffffff' }] },
  sl('flash', 'Flash', 0, 1, 0.01, 0.25, offPct, 'A block lights up for a moment as it stops.'),
  sub('Late look'),
  ch('llook', 'Late blocks are', 'none', [['none', 'As the rest'], ['bw', 'Black and white'], ['tint', 'Tinted'], ['neg', 'Negative']], 'A different look inside the blocks, so the past reads at a glance.'),
  sl('lamt', 'Strength', 0, 1, 0.01, 1, pct),
  sl('lby', 'Follows how late', 0, 1, 0.01, 0, offPct, 'At 100% a block that is only just behind looks almost normal, and one two seconds behind gets the full look.'),
  { type: 'color', colors: [{ k: 'ltint', label: 'Tint', value: '#ff8a5c' }] },
  sl('lzoom', 'Zoom', 1, 3, 0.01, 1, v => v.toFixed(2) + '×', 'Blocks show their piece of the picture a little closer.'),
  sl('lmir', 'Mirrored', 0, 1, 0.01, 0, offPct, 'This share of the blocks show their piece of the picture flipped left to right.'),
  sub('New blocks'),
  own(sl('rate', 'On their own', 0, 12, 0.05, 1.2, v => (v ? v.toFixed(2) + ' /s' : 'off'), 'Blocks that stop by themselves, this many each second, at random moments.')),
  own(ch('beat', 'On the beat', 'off', [['off', 'Off'], ['bar', 'Bar'], ['beat', 'Beat'], ['half', '½ beat'], ['quarter', '¼ beat']], 'Blocks land on the tempo.', { steps: false })),
  own(sl('bchance', 'Beat chance', 0, 1, 0.01, 1, pct, 'How many of those beats really make blocks.')),
  sl('per', 'Blocks each time', 1, 12, 1, 1, v => Math.round(v) + ''),
  sub('Cascade'),
  sl('casc', 'Neighbours follow', 0, 16, 1, 0, v => (v ? Math.round(v) + '' : 'off'), 'A new block sets off the one next to it, which sets off the next, like dominoes in a line.'),
  sl('cascchance', 'Cascade chance', 0, 1, 0.01, 1, pct, 'How many new blocks start a cascade.'),
  sl('casct', 'Step time', 0.02, 0.6, 0.01, 0.08, sec, 'The wait between one block and the next in the line.'),
  sub('Hold'),
  sl('hold', 'Hold', 0.05, 8, 0.01, 0.8, sec, 'How long a block stays stopped. Never longer than Memory › Remembers.'),
  sl('holdvar', 'Hold variety', 0, 1, 0.01, 0.5, pct, 'At 0 every hold is the same length.'),
  sl('past', 'From the past', 0, 1, 0.01, 0, offPct, 'The share of blocks that stop on an earlier moment instead of the one showing now, so the picture becomes a collage of its own past.'),
  sl('pastlen', 'Up to', 0.1, 8, 0.05, 2, sec, 'How far back such a block can reach. Never further than Memory › Remembers.'),
  sub('Resume'),
  { type: 'note', text: 'What a block does when its hold ends. Each slider is how often that happens next to the others; at 0 it never does.' },
  sl('wcatch', 'Catches up', 0, 1, 0.01, 1, offPct, 'It runs fast until it shows the same as the rest, then it is gone.'),
  sl('wlag', 'Stays behind', 0, 1, 0.01, 1, offPct, 'It plays on at normal speed, late, until other blocks cover it.'),
  sl('wrev', 'Rewinds', 0, 1, 0.01, 0, offPct, 'It plays backwards for a moment, then runs forward and catches up.'),
  sl('wloop', 'Loops', 0, 1, 0.01, 0, offPct, 'It plays the same short stretch over and over, then catches up.'),
  sl('wstut', 'Stutters', 0, 1, 0.01, 0, offPct, 'It moves on in jerks, each frame repeated a few times, then catches up.'),
  sub('Catching up'),
  sl('catchf', 'Catch up over', 2, 120, 1, 18, v => Math.round(v) + ' frames', 'How many frames the fast run takes.'),
  sl('ease', 'Ease', 0, 1, 0.01, 0.8, offPct, 'A block starts moving again gently instead of at once, and a fast run speeds up, then slows down as it reaches the rest of the picture. Off: it starts and arrives abruptly.'),
  sub('Rewind'),
  sl('revlen', 'Rewinds for', 0.1, 2, 0.01, 0.5, sec),
  sub('Loop'),
  sl('looplen', 'Loop length', 0.05, 2, 0.01, 0.4, sec),
  sl('loopn', 'Times round', 1, 16, 1, 4, v => Math.round(v) + '×', 'Fewer when the memory runs out first.'),
  sub('Stutter'),
  sl('stutlen', 'Each frame stays', 2, 16, 1, 4, v => Math.round(v) + ' frames'),
  sl('stutn', 'Jerks', 1, 40, 1, 8, v => Math.round(v) + ''),
  sub('Network'),
  sl('net', 'Links per block', 0, 6, 1, 2, v => (v ? Math.round(v) + '' : 'off'), 'Each block is joined to this many of its nearest neighbours.'),
  ch('njoin', 'Joins', 'all', [['all', 'All blocks'], ['held', 'Held only']]),
  sl('reach', 'Reach', 0.05, 1.5, 0.01, 0.6, pct, 'How far apart two blocks can be and still be joined, of the picture’s short side.'),
  seg('nstyle', 'Lines run', 'elbow', [['straight', 'Straight'], ['elbow', 'Right angles'], ['curve', 'Curved']]),
  sl('nw', 'Line width', 0.5, 6, 0.5, 1, px),
  sl('nop', 'Line strength', 0, 1, 0.01, 0.85, pct),
  sl('nfade', 'Fades apart in time', 0, 1, 0.01, 0, offPct, 'A line gets fainter the further apart in time its two blocks are (gone at two seconds apart, at 100%).'),
  { type: 'color', colors: [{ k: 'ncol', label: 'Lines', value: '#ffffff' }] },
  ch('nends', 'Ends', 'dots', [['none', 'None'], ['dots', 'Dots'], ['squares', 'Squares']]),
  sl('nsize', 'End size', 1, 14, 0.5, 4, px),
  sub('Pulses'),
  sl('npulse', 'Pulses', 0, 12, 0.5, 3, px, 'A small light runs along a block’s lines each time it stops and each time it starts again.'),
  sl('nptime', 'Pulse takes', 0.1, 2, 0.01, 0.45, sec),
  sub('Labels'),
  ch('nlab', 'Labels', 'delay', [['none', 'None'], ['delay', 'How late'], ['frame', 'Frame number']], 'A small label on every block: how far behind the video it is, or which frame it shows.'),
  sl('ntxt', 'Label size', 7, 24, 1, 10, px),
  sub('Behind the blocks'),
  sl('bgamt', 'Picture behind', 0, 1, 0.01, 1, offPct, 'How much of the playing picture shows behind the blocks. Off: only the blocks are seen.'),
  { type: 'color', colors: [{ k: 'bgcol', label: 'Ground', value: '#000000' }] },
  seg('ground', 'Ground', 'own', [['own', 'Its colour'], ['clear', 'See-through']], 'What shows where the picture is faded out.'),
  sub('Memory'),
  ch('hq', 'Block sharpness', '720', [['540', '540p'], ['720', '720p'], ['1080', '1080p']], 'How sharp the remembered frames are. The picture behind is always at full quality; sharper blocks take more memory.'),
  ch('hs', 'Remembers', '4', [['2', '2 s'], ['4', '4 s'], ['8', '8 s']], 'How far back a block can be. A hold, and the delay of a block that stays behind, can never be longer than this (shorter when graphics memory runs out).'),
];

const only = k => Object.assign({ wcatch: 0, wlag: 0, wrev: 0, wloop: 0, wstut: 0 }, k);
const PRESETS = [
  { name: 'Default', values: {} },
  { name: 'Stutter', desc: 'Short stops on the quarter beat that snap back quickly.', values: only({ wcatch: 1, rate: 0, beat: 'quarter', bchance: 0.7, per: 2, hold: 0.25, holdvar: 0.3, catchf: 6, smin: 0.1, smax: 0.5, net: 0, nlab: 'none', flash: 0.4 }) },
  { name: 'Memory wall', desc: 'A grid of blocks that stay behind, each at its own delay.', values: only({ wlag: 1, place: 'grid', cols: 10, shape: 'square', smin: 0.1, smax: 0.3, rate: 3, hold: 1.2, holdvar: 0.8, maxn: 90, ow: 0, net: 0, nlab: 'delay', flash: 0 }) },
  { name: 'Wires', desc: 'Few blocks, many lines.', values: { rate: 0.8, hold: 1.5, smin: 0.06, smax: 0.2, net: 4, reach: 1.1, nstyle: 'elbow', nends: 'squares', maxn: 24, ow: 1.5, oshow: 'always', npulse: 4 } },
  { name: 'Slow windows', desc: 'Large rectangles held for a long time, then a slow run back.', values: only({ wcatch: 1, shape: 'rect', smin: 0.3, smax: 0.8, stretch: 3, rate: 0.35, hold: 2.5, holdvar: 0.3, catchf: 60, net: 1, nstyle: 'curve', maxn: 8 }) },
  { name: 'Slit scan', desc: 'Thin bands across the picture, each a little late.', values: only({ wlag: 1, shape: 'band', smin: 0.02, smax: 0.07, rate: 7, hold: 0.5, holdvar: 0.9, maxn: 100, ow: 0, flash: 0, net: 0, nlab: 'none' }) },
  { name: 'Dominoes', desc: 'One block stops and its neighbours follow down the line.', values: only({ wcatch: 1, place: 'grid', cols: 14, shape: 'square', smin: 0.1, smax: 0.1, rate: 0.7, casc: 9, casct: 0.06, hold: 0.5, holdvar: 0, catchf: 14, net: 0, nlab: 'none', flash: 0.5 }) },
  { name: 'Rewind', desc: 'Black and white windows that run backwards before they catch up.', values: only({ wrev: 1, revlen: 0.6, hold: 0.3, smin: 0.2, smax: 0.5, rate: 0.9, catchf: 24, llook: 'bw', maxn: 12, net: 1 }) },
  { name: 'Loops', desc: 'Tinted circles that repeat a moment.', values: only({ wloop: 1, looplen: 0.35, loopn: 5, shape: 'circle', smin: 0.12, smax: 0.4, hold: 0.4, rate: 0.8, llook: 'tint', lamt: 0.7, net: 2, nstyle: 'straight' }) },
  { name: 'Only blocks', desc: 'No video behind: only the stopped and late pieces show, on black.', values: { bgamt: 0, rate: 5, hold: 0.7, wlag: 1, wcatch: 0.4, smin: 0.08, smax: 0.3, maxn: 60, ow: 0, flash: 0, net: 2, nlab: 'none' } },
  { name: 'Follow', desc: 'Small blocks that land where the picture moves and drift off with their piece of it.', values: { lands: 'motion', smin: 0.05, smax: 0.16, rate: 4, hold: 0.6, drift: 0.08, carry: 'on', grow: 0.6, net: 3, reach: 0.5, nfade: 0.6, npulse: 4, maxn: 50 } },
  { name: 'Sprawl', desc: 'Blocks grow outward from the middle, each joined to the last, smaller toward the edges.', values: { place: 'grow', cols: 24, sprawl: 0.45, gfall: 0.7, shape: 'both', smin: 0.06, smax: 0.4, stretch: 2.2, rate: 5, hold: 1.2, wlag: 1, wcatch: 0.5, maxn: 70, net: 2, reach: 0.3, nstyle: 'elbow', oshow: 'always', ow: 1 } },
  { name: 'Cut up', desc: 'The picture split into pieces that fit together, finer in the middle; pieces stop and fall behind.', values: { place: 'split', smin: 0.06, smax: 0.45, sfocus: 0.85, sodd: 0.4, rate: 4, hold: 1, wlag: 1, wcatch: 0.6, wloop: 0.3, maxn: 60, net: 0, oshow: 'always', ow: 1 } },
  { name: 'Shatter', desc: 'Pieces of a cut-up picture stop and break into smaller pieces while they hold, then close up again.', values: { place: 'split', smin: 0.12, smax: 0.5, sfocus: 0.5, shat: 7, shatoff: 0.25, rate: 2.5, hold: 2.2, holdvar: 0.3, wcatch: 1, wlag: 0.3, maxn: 30, net: 0, oshow: 'always', ow: 1 } },
  { name: 'Collage', desc: 'Blocks stop on moments from the last few seconds, so the picture is patched together from its own past.', values: { place: 'grow', cols: 16, sprawl: 0.6, gfall: 0.3, past: 0.85, pastlen: 3, rate: 3, hold: 2.5, wlag: 1, wcatch: 0.3, smin: 0.1, smax: 0.4, maxn: 40, net: 0 } },
  { name: 'Echoes', desc: 'A few large blocks, each trailing faint copies of the moments before.', values: { echo: 5, echogap: 5, echoop: 0.6, smin: 0.2, smax: 0.5, rate: 1.2, hold: 1.5, wlag: 1, wcatch: 0.5, maxn: 12, net: 2 } },
];

const QUAD = `#version 300 es
uniform vec4 uR, uUV; out vec2 v, q;
void main() { q = vec2(gl_VertexID & 1, gl_VertexID >> 1); v = uUV.xy + q * uUV.zw; gl_Position = vec4(uR.xy + q * uR.zw, 0., 1.); }`;
const FS_BLOCK = `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform sampler2DArray uH; uniform float uL, uOW, uFlash, uCirc, uAmt, uPad, uA; uniform int uLook; uniform vec2 uSize; uniform vec4 uOC; uniform vec3 uTint;
in vec2 v, q; out vec4 o;
void main() {
  /* pixels to the nearest edge: of the rectangle, or of the circle inside it. The outline sits on the edge, half inside and half outside
     (the quad is uPad wider all round), so where two blocks touch their outlines fall on each other instead of side by side */
  vec2 pp = q * (uSize + 2. * uPad) - uPad;
  float d = min(min(pp.x, uSize.x - pp.x), min(pp.y, uSize.y - pp.y));
  if (uCirc > .5) d = min(uSize.x, uSize.y) * .5 - length(pp - .5 * uSize);
  if (d < -uPad) discard;
  vec4 s = texture(uH, vec3(v, uL)); vec3 c = s.rgb;
  float l = dot(c, vec3(.299, .587, .114));
  vec3 k = uLook == 1 ? vec3(l) : uLook == 2 ? l * uTint * 1.6 : uLook == 3 ? s.a - c : c;
  c = mix(c, k, uAmt);
  float e = uOW > 0. ? clamp(uOW * .5 - abs(d) + .5, 0., 1.) * uOC.a : 0.;
  if (d < 0. && e <= 0.) discard;
  o = mix(vec4(c + uFlash * s.a, s.a), vec4(uOC.rgb, 1.), e) * uA;
}`;
const FS_BACK = HEAD + 'uniform vec4 uG; uniform float uK;\nvoid main(){ o=mix(uG,texture(uTex,gl_FragCoord.xy/uRes),uK); }';
const AW = 32, AH = 18, RATE = 30;                       // the small copy the picture is read from (where it moves, where it is bright)

export default {
  kind: 'timeblocks', name: 'Time Blocks', marks: true, group: 'Time', timed: true,
  rows: ROWS, presets: PRESETS, keep: ['hq', 'hs'],
  create(host) {
    const gl = host.gl, pB = program(gl, FS_BLOCK, 'time blocks', QUAD), pBack = program(gl, FS_BACK, 'time blocks ground');
    const small = target(gl, AW, AH), fbo = gl.createFramebuffer(), netTex = gl.createTexture(), net = document.createElement('canvas'), nctx = net.getContext('2d'), edited = watch();
    let V = {}, W = 4, H2 = 4, unit = 1, rnd = rng(1), clock = 0, want = 0, uid = 0, rateAcc = 0, beatAt = null, playN = null;
    const H = { tex: null, w: 0, h: 0, n: 8, head: 0, first: 0, vw: 16, vh: 9, rate: RATE, key: '' };
    const A = { px: new Uint8Array(AW * AH * 4), lum: new Float32Array(AW * AH), mot: new Float32Array(AW * AH), ok: false };
    const picRect = () => ({ x: 0, y: 0, w: W, h: H2, cw: W }), visible = () => [0, 0, 1, 1];

    // ---- the remembered frames
    function memory(w0, h0) {
      const s = Math.min(1, +V.hq / Math.min(w0, h0)), w = Math.max(2, Math.round(w0 * s / 2) * 2), h = Math.max(2, Math.round(h0 * s / 2) * 2), key = w + 'x' + h + ':' + V.hs;
      H.vw = w0; H.vh = h0;
      if (key === H.key) return false;
      const small = Math.min(screen.width, screen.height) < 700 || (navigator.deviceMemory && navigator.deviceMemory <= 4), budget = (small ? 280 : 900) * 1048576;
      const n = Math.max(8, Math.min(Math.round(+V.hs * RATE), Math.floor(budget / (w * h * 4)), gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)));
      if (H.tex) gl.deleteTexture(H.tex);
      H.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, H.tex);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, w, h, n);
      [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v));
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      Object.assign(H, { w, h, n, key });
      return true;
    }
    function keep(src) {                                 // the picture coming in becomes the newest frame
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, H.tex, 0, slot(H.head));
      host.engine.blit(src, { fb: fbo, w: H.w, h: H.h });
      H.head++;
    }
    function look(src) {                                 // a tiny copy, read back: how bright each part is, and how much it changed
      if (V.lands === 'any') { A.ok = false; return; }
      host.engine.blit(src, small);
      gl.bindFramebuffer(gl.FRAMEBUFFER, small.fb); gl.readPixels(0, 0, AW, AH, gl.RGBA, gl.UNSIGNED_BYTE, A.px); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) {
        const i = ((AH - 1 - y) * AW + x) * 4, j = y * AW + x, l = (A.px[i] * 0.299 + A.px[i + 1] * 0.587 + A.px[i + 2] * 0.114) / 255;
        A.mot[j] = A.ok ? A.mot[j] * 0.6 + Math.abs(l - A.lum[j]) : 0; A.lum[j] = l;
      }
      A.ok = true;
    }
    const slot = f => ((f % H.n) + H.n) % H.n;

    /* ---- blocks: x, y, w, h as shares of the picture (from its top left), dx, dy how far it has drifted; state hold | catch | lag | rev |
       loop | stut; f0 the held frame's number; left: frames of hold to go; delay: frames behind the newest (after the hold) */
    const blocks = [], queue = [];
    function hotSpot(vis) {                                // a place to land, by where the picture moves or is bright: [x, y] as shares of the video
      if (!A.ok) return null;
      const src = V.lands === 'motion' ? A.mot : A.lum, x0 = Math.floor(vis[0] * AW), x1 = Math.min(AW, Math.ceil(vis[2] * AW)), y0 = Math.floor(vis[1] * AH), y1 = Math.min(AH, Math.ceil(vis[3] * AH));
      let sum = 0, top = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const w = src[y * AW + x]; if (w > top) top = w; }
      if (top < 0.02) return null;
      const wt = w => { const k = w / top; return k * k * k; };
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += wt(src[y * AW + x]);
      let r = rnd() * sum;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { r -= wt(src[y * AW + x]); if (r <= 0) return [(x + rnd()) / AW, (y + rnd()) / AH]; }
      return null;
    }

    const newest = () => H.head - 1, oldest = () => H.head - H.n + 2, cap = () => H.n - 3;
    const delayOf = b => (b.state === 'hold' ? newest() - b.f0 : b.delay);
    function rectOf(b) {                                   // where it is now, and which piece of the picture it shows
      let g = 1;
      if (b.grow > 0 && b.state === 'hold') { const p = b.manual ? 1 : 1 - Math.max(0, b.left) / b.left0; g = 1 - b.grow * (1 - p) * (1 - p); }
      const w = b.w * g, h = b.h * g, x = b.x + b.dx + (b.w - w) / 2, y = b.y + b.dy + (b.h - h) / 2;
      return { x, y, w, h, sx: V.carry === 'on' ? x - b.dx : x, sy: V.carry === 'on' ? y - b.dy : y };
    }
    function pickThen() {
      const ws = [['catch', V.wcatch], ['lag', V.wlag], ['rev', V.wrev], ['loop', V.wloop], ['stut', V.wstut]];
      let sum = 0; ws.forEach(w => { sum += Math.max(0, w[1]); });
      if (!(sum > 0)) return 'catch';
      let r = rnd() * sum; for (const [k, w] of ws) { r -= Math.max(0, w); if (r <= 0) return k; }
      return 'catch';
    }
    function release(b, mode) {
      const then = mode || b.then;
      b.delay = Math.min(newest() - b.f0, cap());
      b.ramp = b.rampN = 0; b.pulse = clock;
      b.healN = b.heal = Math.max(2, Math.round(0.45 * H.rate));   // a shattered block closes up over this many frames
      if (then === 'rev') { b.state = 'rev'; b.k = Math.max(2, Math.round(V.revlen * H.rate)); }
      else if (then === 'loop') { b.state = 'loop'; b.k = 0; b.L = Math.max(2, Math.round(V.looplen * H.rate)); b.reps = Math.round(V.loopn); }
      else if (then === 'stut') { b.state = 'stut'; b.k = 0; b.S = Math.max(2, Math.round(V.stutlen)); b.reps = Math.round(V.stutn); }
      else { b.rampN = b.ramp = Math.round(V.ease * 8); if (then === 'lag') b.state = 'lag'; else toCatch(b); }   // ramp: frames it takes to get moving again
    }
    function toCatch(b) { b.state = 'catch'; b.d0 = null; b.k = 0; b.cx = Math.max(2, Math.round(V.catchf)); }
    function stepBlocks() {                                // once for every remembered frame
      const short = Math.min(H.vw, H.vh), dv = V.drift * short / H.rate;
      for (let i = blocks.length - 1; i >= 0; i--) {
        const b = blocks[i];
        if (dv > 0 && !b.manual) {                          // drift, turning back at the picture's edge
          b.dx += b.ux * dv / H.vw; b.dy += b.uy * dv / H.vh;
          if (b.x + b.dx < 0 || b.x + b.dx + b.w > 1) { b.ux = -b.ux; b.dx = Math.max(-b.x, Math.min(1 - b.x - b.w, b.dx)); }
          if (b.y + b.dy < 0 || b.y + b.dy + b.h > 1) { b.uy = -b.uy; b.dy = Math.max(-b.y, Math.min(1 - b.y - b.h, b.dy)); }
        }
        if (b.state !== 'hold' && b.heal > 0) b.heal--;
        if (b.state === 'hold') { if (b.stages) { const n = b.stages.length - 1, pr = b.manual ? (clock - b.born) / 1.5 : 1 - b.left / b.left0; b.shk = Math.max(b.shk, Math.min(n, Math.floor(pr * 1.3 * (n + 1)))); } if (!b.manual) b.left--; if (b.left <= 0 || b.f0 <= oldest()) { b.manual = false; release(b); } }
        else if (b.ramp > 0) { b.delay = Math.min(cap(), b.delay + b.ramp / (b.rampN + 1)); b.ramp--; }   // from standing still up to normal speed
        else if (b.state === 'catch') {                      // the fast run: eased, so it speeds up, then slows into place
          if (b.d0 == null) b.d0 = b.delay;
          const q = ++b.k / b.cx, e = q * q * (3 - 2 * q);
          b.delay = b.d0 * (1 - (q + (e - q) * V.ease));
          if (q >= 1) blocks.splice(i, 1);
        }
        else if (b.state === 'rev') { b.delay = Math.min(cap(), b.delay + 2); if (--b.k <= 0 || b.delay >= cap()) toCatch(b); }   // one frame back for each frame forward
        else if (b.state === 'loop') { if (++b.k >= b.L) { b.k = 0; if (--b.reps <= 0 || b.delay + b.L > cap()) toCatch(b); else b.delay += b.L; } }
        else if (b.state === 'stut') { b.k++; if (b.k % b.S === 0) { b.delay -= b.S - 1; if (--b.reps <= 0) toCatch(b); } else b.delay = Math.min(cap(), b.delay + 1); }
        else if (b.delay > cap()) b.delay = cap();
      }
    }
    /* Split: the part on show cut in two (or three) again and again, down to pieces between Smallest and Largest; nearer the middle the
       cutting goes further. Kept until the settings or the window change, or every block has gone (then a new cut). */
    const SP = { key: '', list: [], used: false };
    function cutUp(vis) {
      const key = vis.map(v => v.toFixed(4)).join() + ':' + H.vw + 'x' + H.vh + ':' + V.smin + ':' + V.smax + ':' + V.sfocus + ':' + V.sodd;
      if (SP.key === key && SP.list.length && !(SP.used && !blocks.length)) { SP.used = SP.used || blocks.length > 0; return SP.list; }
      SP.key = key; SP.used = false; SP.list = [];
      const vw = H.vw, vh = H.vh, X = vis[0] * vw, Y = vis[1] * vh, W = (vis[2] - vis[0]) * vw, Hh = (vis[3] - vis[1]) * vh, short = Math.min(W, Hh), far = Math.hypot(W, Hh) / 2;
      const lo = Math.max(4, Math.min(V.smin, V.smax) * short), hi = Math.max(lo * 1.5, Math.max(V.smin, V.smax) * short);
      const cut = (x, y, w, h, n) => {
        const big = Math.max(w, h), mx = X + W / 2, my = Y + Hh / 2, t = 1 - Math.min(1, Math.hypot(Math.max(x - mx, 0, mx - x - w), Math.max(y - my, 0, my - y - h)) / far * 1.6);   // by its nearest point to the middle
        const can = big / 2 >= lo && n < 12, must = big > hi;
        /* the wanted size here: Largest at the edge, toward Smallest in the middle */
        const want = hi - (hi - lo) * V.sfocus * Math.pow(t, 1.5) * 0.9;
        if (!can || (!must && (big <= want || rnd() < 0.1))) { SP.list.push({ x: x / vw, y: y / vh, w: w / vw, h: h / vh }); return; }
        const wide = w > h * 1.15 ? true : h > w * 1.15 ? false : rnd() < 0.5, len = wide ? w : h;
        let parts = [0.5, 0.5];
        if (rnd() < V.sodd && len / 3 >= lo) parts = [[1 / 3, 2 / 3], [2 / 3, 1 / 3], [1 / 3, 1 / 3, 1 / 3]][Math.floor(rnd() * 3)];
        let o = 0; parts.forEach(f => { if (wide) cut(x + o * w, y, w * f, h, n + 1); else cut(x, y + o * h, w, h * f, n + 1); o += f; });
      };
      cut(X, Y, W, Hh, 0);
      return SP.list;
    }
    function makeRect(at) {                                // a new block's place, in video pixels turned to shares; at: its middle, if given
      const vis = visible(), vw = H.vw, vh = H.vh, vx = (vis[2] - vis[0]) * vw, vy = (vis[3] - vis[1]) * vh, short = Math.min(vx, vy);
      if (!(short > 4)) return null;
      const lo = Math.min(V.smin, V.smax), hi = Math.max(V.smin, V.smax);
      let kind = V.shape; if (kind === 'any') kind = ['square', 'rect', 'circle', 'band', 'strip'][Math.floor(rnd() * 5)]; else if (kind === 'both') kind = rnd() < 0.5 ? 'square' : 'rect';
      const s = (lo + (hi - lo) * Math.pow(rnd(), 1.5)) * short; let w = s, h = s;
      if (kind === 'rect') { const r = Math.sqrt(1 + rnd() * (V.stretch - 1)); if (rnd() < 0.5) { w = s * r; h = s / r; } else { w = s / r; h = s * r; } }
      if (kind === 'band') w = vx; if (kind === 'strip') h = vy;
      if (!at && V.lands !== 'any') at = hotSpot(vis);
      let x, y;
      if (V.place === 'split') {
        /* the picture cut into pieces (cutUp): a block takes a whole free piece, the one at the hot spot or any */
        const L = cutUp(vis), e = 1e-5, taken = blocks.map(rectOf);
        const ok = L.filter(c => !taken.some(q => c.x < q.x + q.w - e && c.x + c.w > q.x + e && c.y < q.y + q.h - e && c.y + c.h > q.y + e));
        if (!ok.length) { const k = blocks.find(z => z.state === 'lag'); if (k) toCatch(k); return null; }
        let c = ok[Math.floor(rnd() * ok.length)];
        if (at) c = ok.slice().sort((p, q) => Math.hypot(p.x + p.w / 2 - at[0], p.y + p.h / 2 - at[1]) - Math.hypot(q.x + q.w / 2 - at[0], q.y + q.h / 2 - at[1]))[0];
        return { x: c.x, y: c.y, w: c.w, h: c.h, circ: V.shape === 'circle', kind: 'rect' };
      }
      if (V.place === 'grid' || V.place === 'grow') {
        const cw = vw / Math.round(V.cols), chh = vh / Math.max(1, Math.round(vh / cw)), grow = V.place === 'grow';
        const gx0 = Math.ceil(vis[0] * vw / cw - 1e-6), gy0 = Math.ceil(vis[1] * vh / chh - 1e-6), gtaken = blocks.map(rectOf), ge = 1e-5;
        let anchor = null;
        if (grow) {
          /* grows from the middle: the free cell that touches a block and lies nearest the middle (Sprawl loosens that) is where the new
             block goes; how far out it is sets its size */
          const X1 = Math.max(gx0, Math.floor(vis[2] * vw / cw + 1e-6) - 1), Y1 = Math.max(gy0, Math.floor(vis[3] * vh / chh + 1e-6) - 1);
          const mx = at ? at[0] * vw : (vis[0] + vis[2]) / 2 * vw, my = at ? at[1] * vh : (vis[1] + vis[3]) / 2 * vh, far = Math.hypot(vx, vy) / 2;
          const aw = cw / vw, ah = chh / vh; let best = Infinity, any = null, anyD = Infinity;
          for (let iy = gy0; iy <= Y1; iy++) for (let ix = gx0; ix <= X1; ix++) {
            const ax = ix * aw, ay = iy * ah; let hit = false, touch = false;
            for (const q of gtaken) { const ox = Math.min(ax + aw, q.x + q.w) - Math.max(ax, q.x), oy = Math.min(ay + ah, q.y + q.h) - Math.max(ay, q.y); if (ox > ge && oy > ge) { hit = true; break; } if ((ox > ge && oy > -ge) || (oy > ge && ox > -ge)) touch = true; }
            if (hit) continue;
            const d = Math.hypot((ix + 0.5) * cw - mx, (iy + 0.5) * chh - my) / far, sc = d + rnd() * V.sprawl * 0.7;
            if (sc < anyD) { anyD = sc; any = [ix, iy, d]; }
            if ((touch || !gtaken.length) && sc < best) { best = sc; anchor = [ix, iy, d]; }
          }
          anchor = anchor || any;
          if (!anchor) { const k = blocks.find(z => z.state === 'lag'); if (k) toCatch(k); return null; }
          const t = Math.min(1, anchor[2]), k = V.gfall >= 0 ? 1 - V.gfall * 0.85 * t : 1 + V.gfall * 0.85 * (1 - t);
          if (kind !== 'band') w *= k; if (kind !== 'strip') h *= k;
        }
        w = Math.max(1, Math.round(w / cw)) * cw; h = Math.max(1, Math.round(h / chh)) * chh;
        w = Math.min(w, Math.max(cw, Math.floor(vx / cw) * cw)); h = Math.min(h, Math.max(chh, Math.floor(vy / chh) * chh));
        const x0 = Math.ceil(vis[0] * vw / cw - 1e-6), y0 = Math.ceil(vis[1] * vh / chh - 1e-6);
        /* on a grid blocks never overlap: a free place for this size, else a smaller size, else none */
        const taken = blocks.map(rectOf), e = 1e-5;
        const free = (px, py, pw, ph) => !taken.some(q => px / vw < q.x + q.w - e && px / vw + pw / vw > q.x + e && py / vh < q.y + q.h - e && py / vh + ph / vh > q.y + e);
        let found = null;
        for (let tries = 0; tries < 12 && !found; tries++) {
          const x1 = Math.max(x0, Math.floor((vis[2] * vw - w) / cw + 1e-6)), y1 = Math.max(y0, Math.floor((vis[3] * vh - h) / chh + 1e-6)), ok = [];
          const nw = Math.round(w / cw), nh = Math.round(h / chh);   // growing: only places that hold the chosen cell
          for (let iy = anchor ? Math.max(y0, anchor[1] - nh + 1) : y0; iy <= (anchor ? Math.min(y1, anchor[1]) : y1); iy++) for (let ix = anchor ? Math.max(x0, anchor[0] - nw + 1) : x0; ix <= (anchor ? Math.min(x1, anchor[0]) : x1); ix++) if (free(ix * cw, iy * chh, w, h)) ok.push([ix, iy]);
          if (ok.length) {
            if (at && !anchor) { const tx = (at[0] * vw - w / 2) / cw, ty = (at[1] * vh - h / 2) / chh; ok.sort((p, q) => Math.hypot(p[0] - tx, p[1] - ty) - Math.hypot(q[0] - tx, q[1] - ty)); found = ok[0]; }
            else found = ok[Math.floor(rnd() * ok.length)];
          } else {
            const sw_ = kind !== 'band' && w > cw + 1e-6, sh_ = kind !== 'strip' && h > chh + 1e-6;
            if (!sw_ && !sh_) break;
            if (sw_ && (!sh_ || w >= h)) w = Math.max(cw, Math.round(w / cw / 2) * cw); else h = Math.max(chh, Math.round(h / chh / 2) * chh);
          }
        }
        if (!found) { const k = blocks.find(z => z.state === 'lag'); if (k) toCatch(k); return null; }   // full: the oldest late block makes room
        x = found[0] * cw; y = found[1] * chh;
      } else {
        w = Math.min(w, vx); h = Math.min(h, vy);
        const xa = vis[0] * vw, ya = vis[1] * vh;
        x = at ? Math.max(xa, Math.min(xa + vx - w, at[0] * vw - w / 2)) : xa + rnd() * (vx - w);
        y = at ? Math.max(ya, Math.min(ya + vy - h, at[1] * vh - h / 2)) : ya + rnd() * (vy - h);
      }
      return { x: x / vw, y: y / vh, w: w / vw, h: h / vh, circ: kind === 'circle', kind };
    }
    function addBlock(r, o) {
      o = o || {};
      const b = { id: ++uid, x: r.x, y: r.y, w: r.w, h: r.h, circ: !!r.circ, kind: r.kind, dx: 0, dy: 0, state: 'hold', born: clock, pulse: clock, delay: 0, ramp: 0, manual: !!o.manual, grow: o.manual ? 0 : V.grow, mh: rnd() };   // mh: mirrored when under the Mirrored share
      /* which way it drifts: any way, or along the grid; bands only up and down, strips only sideways */
      let ang = rnd() * 6.2832; if (V.place !== 'free') ang = Math.floor(rnd() * 4) * 1.5708;
      b.ux = Math.cos(ang); b.uy = Math.sin(ang);
      if (r.kind === 'band') { b.ux = 0; b.uy = rnd() < 0.5 ? 1 : -1; } else if (r.kind === 'strip') { b.uy = 0; b.ux = rnd() < 0.5 ? 1 : -1; }
      /* it stops what is showing there: under a block that is behind, the new one starts that far behind too */
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      let under = 0;
      for (let i = blocks.length - 1; i >= 0; i--) { const q = rectOf(blocks[i]); if (cx >= q.x && cx <= q.x + q.w && cy >= q.y && cy <= q.y + q.h) { under = delayOf(blocks[i]); break; } }
      b.f0 = Math.max(oldest() + 1, newest() - Math.round(under));
      b.left0 = b.left = Math.max(1, Math.round(V.hold * (1 - V.holdvar * rnd()) * H.rate));
      if (!o.manual && rnd() < V.past) b.f0 = Math.max(Math.min(newest(), oldest() + 1 + b.left), newest() - Math.round(rnd() * V.pastlen * H.rate));   // from another moment
      b.then = pickThen();
      /* Shatter: the cuts it will get while it holds, one more piece each time; every piece a little off in time */
      const nc = Math.round(V.shat);
      if (nc > 0 && !b.circ) {
        let leaves = [[0, 0, 1, 1, 0]]; b.stages = [leaves]; b.shk = 0;
        for (let i = 0; i < nc; i++) {
          let bi = 0; leaves.forEach((l, j) => { if (l[2] * l[3] > leaves[bi][2] * leaves[bi][3] * (0.7 + rnd() * 0.6)) bi = j; });
          const l = leaves[bi], wide = l[2] * b.w * H.vw > l[3] * b.h * H.vh, f = [0.5, 0.5, 1 / 3, 2 / 3][Math.floor(rnd() * 4)], t = () => l[4] + rnd() * 2 - 1;
          const two = wide ? [[l[0], l[1], l[2] * f, l[3], t()], [l[0] + l[2] * f, l[1], l[2] * (1 - f), l[3], t()]] : [[l[0], l[1], l[2], l[3] * f, t()], [l[0], l[1] + l[3] * f, l[2], l[3] * (1 - f), t()]];
          leaves = leaves.slice(0, bi).concat(two, leaves.slice(bi + 1)); b.stages.push(leaves);
        }
      }
      /* a block that stayed behind and is now wholly covered is gone */
      if (!b.circ) for (let i = blocks.length - 1; i >= 0; i--) { const k = blocks[i]; if (k.state !== 'lag') continue; const q = rectOf(k); if (q.x >= b.x - 1e-6 && q.y >= b.y - 1e-6 && q.x + q.w <= b.x + b.w + 1e-6 && q.y + q.h <= b.y + b.h + 1e-6) blocks.splice(i, 1); }
      blocks.push(b);
      const most = Math.round(V.maxn);
      if (blocks.length > most) { const k = blocks.find(z => z.state === 'lag'); if (k) toCatch(k); else if (blocks.length > most * 1.5 + 4) blocks.shift(); }
      return b;
    }
    function spawn(at) {
      const r = makeRect(at); if (!r) return;
      addBlock(r);
      /* a cascade: the neighbour in one direction follows, then its neighbour, ... */
      if (Math.round(V.casc) > 0 && rnd() < V.cascchance) {
        let d = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(rnd() * 4)];
        if (r.kind === 'band') d = [0, rnd() < 0.5 ? 1 : -1]; else if (r.kind === 'strip') d = [rnd() < 0.5 ? 1 : -1, 0];
        queue.push({ at: clock + V.casct, r, d, left: Math.round(V.casc) });
      }
    }
    function runQueue() {
      for (let i = queue.length - 1; i >= 0; i--) {
        const q = queue[i]; if (clock < q.at) continue;
        queue.splice(i, 1);
        const r = Object.assign({}, q.r, { x: q.r.x + q.d[0] * q.r.w, y: q.r.y + q.d[1] * q.r.h }), vis = visible(), cx = r.x + r.w / 2, cy = r.y + r.h / 2;
        if (cx < vis[0] || cx > vis[2] || cy < vis[1] || cy > vis[3]) continue;   // off the picture: the line ends
        if (V.place !== 'free' && blocks.some(k => { const z = rectOf(k); return r.x < z.x + z.w - 1e-5 && r.x + r.w > z.x + 1e-5 && r.y < z.y + z.h - 1e-5 && r.y + r.h > z.y + 1e-5; })) continue;   // on a grid: a taken place ends it too
        addBlock(r);
        if (q.left > 1) queue.push({ at: q.at + V.casct, r, d: q.d, left: q.left - 1 });
      }
    }

    function exitPoint(r, tx, ty) {                        // where the line from r's middle toward (tx, ty) leaves r
      const dx = tx - r.cx, dy = ty - r.cy; if (!dx && !dy) return [r.cx, r.cy];
      if (r.b.circ) { const k = Math.min(r.w, r.h) / 2 / Math.hypot(dx, dy); return [r.cx + dx * Math.min(1, k), r.cy + dy * Math.min(1, k)]; }
      const k = Math.min(dx ? (r.w / 2) / Math.abs(dx) : Infinity, dy ? (r.h / 2) / Math.abs(dy) : Infinity);
      return [r.cx + dx * Math.min(1, k), r.cy + dy * Math.min(1, k)];
    }
    const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    function alongPoly(pts, t) {                           // the point a share t of the way along a bent line
      let tot = 0; const ls = []; for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); ls.push(l); tot += l; }
      let d = t * tot; for (let i = 0; i < ls.length; i++) { if (d <= ls[i] || i === ls.length - 1) return lerp2(pts[i], pts[i + 1], ls[i] ? Math.min(1, d / ls[i]) : 0); d -= ls[i]; }
      return pts[0];
    }
    function bez(p, t) { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; return [a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0], a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1]]; }
    function drawNet(R) {
      const g = nctx, K = Math.round(V.net), lab = V.nlab;
      if (net.width !== W || net.height !== H2) { net.width = W; net.height = H2; }
      g.clearRect(0, 0, net.width, net.height);
      const rs = blocks.map(b => { const q = rectOf(b), x = R.x + q.x * R.w, y = R.y + q.y * R.h, w = q.w * R.w, h = q.h * R.h; return { b, x, y, w, h, cx: x + w / 2, cy: y + h / 2 }; });
      if (!rs.length) return false;
      g.save(); g.beginPath(); g.rect(Math.max(0, R.x), Math.max(0, R.y), Math.min(R.cw, R.w), Math.min(net.height, R.h)); g.clip();
      const col = V.ncol, marks = [], pulses = [];
      if (K > 0) {
        const ns = V.njoin === 'held' ? rs.filter(r => r.b.state === 'hold') : rs;
        const reach = V.reach * Math.min(R.w, R.h, R.cw, net.height), seen = new Set();
        g.strokeStyle = col; g.lineWidth = V.nw * unit; g.lineJoin = 'round';
        ns.forEach((a) => {
          ns.map(o => [Math.hypot(o.cx - a.cx, o.cy - a.cy), o]).filter(e => e[1] !== a && e[0] <= reach).sort((p, q2) => p[0] - q2[0]).slice(0, K).forEach(([d, o]) => {
            const key = a.b.id < o.b.id ? a.b.id + '-' + o.b.id : o.b.id + '-' + a.b.id; if (seen.has(key)) return; seen.add(key);
            const apart = Math.abs(delayOf(a.b) - delayOf(o.b)) / (2 * H.rate), al = V.nop * (1 - V.nfade * Math.min(1, apart));
            if (al <= 0.004) return;
            const grow = Math.min(1, (clock - Math.max(a.b.born, o.b.born)) / 0.3);   // a new line draws itself in
            let p0, p1, len, at; g.beginPath();
            if (V.nstyle === 'straight') {
              p0 = exitPoint(a, o.cx, o.cy); p1 = exitPoint(o, a.cx, a.cy); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
              at = t => lerp2(p0, p1, t);
            } else {
              const side = Math.abs(o.cx - a.cx) - (a.w + o.w) / 2 >= Math.abs(o.cy - a.cy) - (a.h + o.h) / 2;   // leave by the sides, or by top and bottom
              if (side) { const sg = o.cx > a.cx ? 1 : -1; p0 = [a.cx + sg * a.w / 2, a.cy]; p1 = [o.cx - sg * o.w / 2, o.cy]; }
              else { const sg = o.cy > a.cy ? 1 : -1; p0 = [a.cx, a.cy + sg * a.h / 2]; p1 = [o.cx, o.cy - sg * o.h / 2]; }
              const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2, c1 = side ? [mx, p0[1]] : [p0[0], my], c2 = side ? [mx, p1[1]] : [p1[0], my], pts = [p0, c1, c2, p1];
              g.moveTo(p0[0], p0[1]);
              if (V.nstyle === 'elbow') { g.lineTo(c1[0], c1[1]); g.lineTo(c2[0], c2[1]); g.lineTo(p1[0], p1[1]); at = t => alongPoly(pts, t); }
              else { g.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], p1[0], p1[1]); at = t => bez(pts, t); }
              len = Math.abs(p1[0] - p0[0]) + Math.abs(p1[1] - p0[1]);
            }
            g.globalAlpha = al; g.setLineDash(grow < 1 ? [len * grow, 1e5] : []); g.stroke();
            [p0, grow >= 1 ? p1 : null].forEach(m => { if (m && !rs.some(r => m[0] > r.x + 1 && m[0] < r.x + r.w - 1 && m[1] > r.y + 1 && m[1] < r.y + r.h - 1)) marks.push(m); });   // no end marks under another block
            if (V.npulse > 0) {                              // a light runs out along the line from a block that has just stopped or started again
              const ta = (clock - a.b.pulse) / V.nptime, to = (clock - o.b.pulse) / V.nptime;
              if (ta >= 0 && ta < 1) pulses.push([at(ta), 1 - ta]); if (to >= 0 && to < 1) pulses.push([at(1 - to), 1 - to]);
            }
          });
        });
        g.setLineDash([]);
        /* lines pass behind the blocks */
        g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 1;
        rs.forEach(r => { if (r.b.circ) { g.beginPath(); g.arc(r.cx, r.cy, Math.min(r.w, r.h) / 2, 0, 7); g.fill(); } else g.fillRect(r.x, r.y, r.w, r.h); });
        g.globalCompositeOperation = 'source-over';
        if (V.nends !== 'none') { g.fillStyle = col; g.globalAlpha = Math.min(1, V.nop * 1.2); const s = V.nsize * unit; marks.forEach(p => { if (V.nends === 'dots') { g.beginPath(); g.arc(p[0], p[1], s / 2, 0, 7); g.fill(); } else g.fillRect(p[0] - s / 2, p[1] - s / 2, s, s); }); }
        g.fillStyle = col; pulses.forEach(([p, f]) => { const s = V.npulse * unit; g.globalAlpha = 0.25 * f; g.beginPath(); g.arc(p[0], p[1], s * 1.8, 0, 7); g.fill(); g.globalAlpha = Math.min(1, 0.4 + f); g.beginPath(); g.arc(p[0], p[1], s / 2, 0, 7); g.fill(); });
      }
      if (lab !== 'none') {
        const fs = V.ntxt * unit; g.font = '500 ' + fs + 'px ui-monospace, SFMono-Regular, Menlo, monospace'; g.textBaseline = 'top'; g.textAlign = 'left'; g.globalAlpha = 1;
        const tag = { hold: 'HOLD ', rev: 'REW ', loop: 'LOOP ', stut: 'STUT ' };
        rs.forEach(r => {
          const d = delayOf(r.b), t = lab === 'delay' ? (tag[r.b.state] || '') + '-' + (d / H.rate).toFixed(2) + ' s' : 'F ' + String(Math.max(0, Math.round(newest() - d))).padStart(5, '0');
          if (r.w < fs * 3 || r.h < fs * 1.5) return;
          const tw = g.measureText(t).width + fs * 0.6, lx = r.b.circ ? r.cx - tw / 2 : r.x, ly = r.b.circ ? r.cy - fs * 0.75 : r.y;
          g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(lx, ly, tw, fs * 1.5); g.fillStyle = col; g.fillText(t, lx + fs * 0.3, ly + fs * 0.28);
        });
      }
      g.restore();
      return true;
    }

    // ---- new blocks: on their own, on the beat; or one lot for each step or hit it plays on
    function arrivals(dt, beats, P) {
      const each = k => { want += Math.max(1, Math.round(V.per * k)); };
      if (P) { if (P.e > 0 && P.n !== playN) { playN = P.n; for (let i = 0; i < (P.burst || 1); i++) each(P.lv || P.e || 1); } if (!(P.e > 0) && P.n == null) playN = null; }
      else {
        playN = null;
        rateAcc += V.rate * dt; while (rateAcc >= 1) { rateAcc -= 1; each(1); }
        if (V.beat !== 'off') { const n = Math.floor(beats / { bar: 4, beat: 1, half: 0.5, quarter: 0.25 }[V.beat] + 1e-4); if (beatAt !== null && n !== beatAt && rnd() < V.bchance) each(1); beatAt = n; } else beatAt = null;
      }
      want = Math.min(want, 24); while (want > 0) { want--; spawn(); }
      runQueue();
    }
    /* a moment not played into: the last seconds of blocks are run on the one frame there is */
    function prime(src, f) {
      const back = Math.round((Math.max(3, Math.min(8, V.hold * 2 + 2))) * RATE), now = Math.floor(f.t * RATE + 1e-3), bps = (f.tempo || 120) / 60;
      rnd = rng(now + 7); blocks.length = queue.length = 0; want = 0; uid = 0; beatAt = null; playN = null; SP.key = ''; A.ok = false;
      rateAcc = hash(now, 5);
      look(src);
      for (let i = back; i > 0; i--) {
        const t = f.t - i / RATE; H.head = now - i + 1; clock = t;
        stepBlocks(); if (t >= 0) arrivals(1 / RATE, f.beats - i / RATE * bps, f.play ? { e: 0 } : null);
      }
      H.head = now; H.first = now; clock = f.t;
      keep(src); stepBlocks(); arrivals(0, f.beats, f.play);
    }

    return {
      render(src, dst, f, v) {
        V = v; W = src.w; H2 = src.h; unit = f.unit;
        const fresh = memory(W, H2), touched = edited(v);
        if (fresh || f.jumped || !H.head || (!(f.dt > 0) && touched)) prime(src, f);
        else if (f.dt > 0) {
          clock = f.t;
          const now = Math.floor(f.t * RATE + 1e-3);
          let n = Math.min(6, now - H.head + 1); if (n > 0) look(src);
          H.head = Math.max(H.head, now - 5);
          for (; n > 0; n--) { keep(src); stepBlocks(); }
          arrivals(f.dt, f.beats, f.play);
        }

        // the picture as it plays, as far as it shows behind the blocks
        const g = hexRGB(V.bgcol), a = V.ground === 'clear' ? 0 : 1;
        draw(gl, pBack, dst, { uTex: { tex: src.tex }, uRes: [W, H2], uG: [g[0] * a, g[1] * a, g[2] * a, a], uK: Math.max(0, Math.min(1, V.bgamt)) });
        if (blocks.length) {
          const clip = (x, y, w, h) => [x / W * 2 - 1, 1 - (y + h) / H2 * 2, w / W * 2, h / H2 * 2], ow0 = V.ow * unit;
          const oc = hexRGB(V.ocol), kind = { none: 0, bw: 1, tint: 2, neg: 3 }[V.llook] || 0, zoom = Math.max(1, V.lzoom);
          gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb); gl.viewport(0, 0, W, H2);
          pB.use().setAll({ uH: { i: 0 }, uLook: { i: kind }, uTint: hexRGB(V.ltint), uOC: [oc[0], oc[1], oc[2], V.oop] });
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, H.tex); gl.bindVertexArray(gl.emptyVAO);
          for (const b of blocks) {
            const d = delayOf(b), lim = x => Math.max(oldest(), H.first, Math.min(newest(), x)), fi = b.state === 'hold' ? b.f0 : newest() - Math.round(d);
            const q = rectOf(b), w = q.w * W, h = q.h * H2;
            /* the piece of the picture it shows: its own place (or where it came from), closer when zoomed, flipped when mirrored */
            let uw = q.w / zoom, uh = q.h / zoom, ux = q.sx + (q.w - uw) / 2, uy = q.sy + (q.h - uh) / 2;
            if (b.mh < V.lmir) { ux += uw; uw = -uw; }
            const ow = V.oshow === 'always' || b.state === 'hold' ? ow0 : 0, flash = V.flash * Math.max(0, 1 - (clock - b.born) / 0.18);
            pB.setAll({ uCirc: b.circ ? 1 : 0, uAmt: kind ? V.lamt * (1 - V.lby + V.lby * Math.min(1, d / (2 * RATE))) : 0 });
            /* one piece of the block (part: its share of it), showing remembered frame fr */
            const piece = (part, fr, lw, alpha, fl) => {
              const pw = w * part[2], ph = h * part[3], pad = lw / 2, kx = pad / pw, ky = pad / ph, sx = ux + uw * part[0], sw2 = uw * part[2], sy = uy + uh * part[1], sh = uh * part[3];
              pB.setAll({ uR: clip(q.x * W + w * part[0] - pad, q.y * H2 + h * part[1] - pad, pw + 2 * pad, ph + 2 * pad), uUV: [sx - sw2 * kx, 1 - sy - sh - sh * ky, sw2 * (1 + 2 * kx), sh * (1 + 2 * ky)], uPad: pad, uL: slot(fr), uSize: [pw, ph], uOW: lw, uFlash: fl, uA: alpha });
              gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            };
            /* Shatter: as many cuts as it has got so far; after the hold they close up again */
            const heal = b.state === 'hold' ? 1 : b.healN ? b.heal / b.healN : 0;
            const parts = b.stages && b.shk > 0 && heal > 0 ? b.stages[Math.min(b.stages.length - 1, Math.ceil(b.shk * heal))] : [[0, 0, 1, 1, 0]];
            const fOf = l => fi - Math.round(l[4] * V.shatoff * RATE * heal);
            parts.forEach(l => piece(l, lim(fOf(l)), ow, 1, flash));
            /* Echo: earlier moments laid over it, each fainter */
            const ne = Math.round(V.echo);
            if (ne > 0 && V.echoop > 0) {
              gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
              for (let k = 1; k <= ne; k++) parts.forEach(l => { const x = fOf(l) - k * Math.round(V.echogap); if (x > lim(x) - 1) piece(l, x, 0, V.echoop * (1 - (k - 1) / ne) * 0.6, 0); });
              gl.disable(gl.BLEND);
            }
          }
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); gl.bindVertexArray(null);
          if ((Math.round(V.net) > 0 || V.nlab !== 'none') && drawNet(picRect())) {
            uploadCanvas(gl, netTex, net);
            draw(gl, pBack, dst, { uTex: { tex: netTex }, uRes: [W, H2], uG: [0, 0, 0, 0], uK: 1 }, { blend: true });
          }
        }
      },
      dispose() { if (H.tex) gl.deleteTexture(H.tex); gl.deleteTexture(netTex); gl.deleteFramebuffer(fbo); small.dispose(); },
    };
  },
};
