/* Ribbon Light: the gallery's Ribbon Light as a layer (from experiments/ribbon-light on main). One fragment shader, two styles:
   Crescent (the lit edge of a dark disc) and Wave (sheets of light behind a rolling edge). Each adds up, over its rings or layers,
   body, rim, hot core and how much belongs to the Second light colour. [studio]: GLSL 3; Ground can be see-through (only the
   light, premultiplied, to lay over other layers); the four sound presets went (the studio's knob LFOs and reactions do that);
   time, the light's travel and the wave's drift are added up from the clock and set from it on a jump (scrubs, loops, renders);
   New variation takes its seed from the clock's time, so a render repeats it. */
import { program, draw, hexRGB } from '../core/gl.js';
import { hash1, follower, phase } from './util.js';

const pct = (v) => Math.round(v * 100) + '%', offOr = (f) => (v) => (v ? f(v) : 'off'), f2 = (v) => v.toFixed(2), deg = (v) => Math.round(v) + '°';
const STYLES = [['crescent', 'Crescent'], ['wave', 'Wave']];
const K = (style, k, label, min, max, value, format, tip, more) => Object.assign({ k, label, min, max, step: max - min > 20 ? 1 : .01, value, format: format || f2, tip, when: { style } }, more || {});
const C = (...a) => K('crescent', ...a), W = (...a) => K('wave', ...a);
const SUB = (style, text) => ({ type: 'sub', text, when: { style } });
const CRESCENT = [
  SUB('crescent', 'Edge'),
  C('cr_curve', 'Curve', 0, 1, .55, f2, 'Low: a wide, nearly flat horizon. High: a small tight disc.'),
  C('cr_glow', 'Rim glow', .03, 1.2, .32, f2, 'How far the light spills outward from the edge.'),
  C('cr_span', 'Arc', .1, 4, .85, f2, 'How much of the edge is lit. High on a small disc: a full ring.'),
  C('cr_inner', 'Inner light', 0, 1, 0, offOr(pct), 'Light bleeding inward over the dark disc, like air over a planet\'s edge.'),
  SUB('crescent', 'Light'),
  C('cr_at', 'Light at', -180, 180, 0, deg, 'Where on the edge the light sits. 0° is the top.'),
  C('cr_orbit', 'Travels', -60, 60, 0, (v) => (v ? Math.round(v) + '°/s' : 'still'), 'The light runs round the edge, at Speed 1×.'),
  C('cr_flare', 'Flare', 0, 1, 0, offOr(pct), 'A thin streak of light through the brightest point, along the edge.'),
  SUB('crescent', 'Streamers'),
  C('cr_corona', 'Streamers', 0, 1, 0, offOr(pct), 'Breaks the glow into rays of uneven length, like a corona.'),
  C('cr_rays', 'Streamer count', 3, 60, 14, (v) => String(Math.round(v)), 'How many rays round the edge.', { when: { style: 'crescent', cr_corona: '>0' } }),
  SUB('crescent', 'Rings'),
  C('cr_echo', 'Rings', 1, 5, 1, (v) => v.toFixed(1), 'More edges nested outside the first. In between, the next one fades in.'),
  C('cr_gap', 'Ring spacing', .02, 1, .22, f2, 'How far apart the rings sit.', { when: { style: 'crescent', cr_echo: '>1' } }),
  C('cr_lag', 'Rings trail', -90, 90, 20, deg, 'Each ring\'s light sits this much further round than the one inside it.', { when: { style: 'crescent', cr_echo: '>1' } }),
];
const WAVE = [
  SUB('wave', 'Edge'),
  W('wv_thick', 'Thickness', .03, 1.5, .4, f2, 'How deep the sheet of light is behind its edge.'),
  W('wv_wave', 'Wave', 0, 1.5, .6, f2, 'How much the edge rolls.'),
  W('wv_scale', 'Wavelength', .25, 4, 1, (v) => f2(v) + '×', 'Low: long slow swells. High: many short waves.'),
  W('wv_fold', 'Fold', 0, 1, 0, offOr(pct), 'Leans the waves over so their crests sharpen and fold.'),
  W('wv_ripple', 'Ripple', 0, 1, .3, offOr(pct), 'Small waves riding on the big ones.'),
  W('wv_flow', 'Drift', -2, 2, 0, (v) => (v ? f2(v) : 'still'), 'The whole wave slides sideways, at Speed 1×.'),
  SUB('wave', 'Curtain'),
  W('wv_fibre', 'Curtain', 0, 1, 0, offOr(pct), 'Splits the sheet into hanging strands of uneven length, like an aurora.'),
  W('wv_fine', 'Strand width', .2, 4, 1, (v) => f2(v) + '×', 'Low: fine threads. High: broad folds.', { when: { style: 'wave', wv_fibre: '>0' } }),
  SUB('wave', 'Layers'),
  W('wv_layers', 'Layers', 1, 6, 1, (v) => v.toFixed(1), 'Sheets behind one another. In between, the next one fades in.'),
  W('wv_spread', 'Layer spacing', 0, .8, .22, f2, 'How far apart the sheets sit.', { when: { style: 'wave', wv_layers: '>1' } }),
  W('wv_cover', 'Front covers back', 0, 1, .6, pct, '0%: the sheets add up like light. 100%: a sheet in front hides those behind it.', { when: { style: 'wave', wv_layers: '>1' } }),
  W('wv_depth', 'Back fades', 0, 1, .5, pct, 'How much dimmer the sheets further back are.', { when: { style: 'wave', wv_layers: '>1' } }),
];
const ownKeys = CRESCENT.concat(WAVE).filter((r) => r.k).map((r) => r.k);
const NIGHT = ['#000000', '#e8261c', '#5e0812', '#3d6bff', '#fff2e2', '#ff7a1e'];
const COLS = [['c_bg', 'Ground'], ['c_body', 'Light'], ['c_deep', 'Falls off to'], ['c_rim', 'Rim'], ['c_hot', 'Core'], ['c_alt', 'Second light']];
const pal = (a) => Object.fromEntries(COLS.map(([k], i) => [k, a[i]]));
const PALS = [
  { name: 'Red and blue', colors: NIGHT },
  { name: 'Amber', colors: ['#050302', '#ff8a1e', '#6a1602', '#ffe9a8', '#ffffff', '#ff3d6a'] },
  { name: 'Ice', colors: ['#00040a', '#2e7dff', '#0a1466', '#9ff3ff', '#ffffff', '#8a5cff'] },
  { name: 'Moss', colors: ['#010402', '#5fd06a', '#073d2a', '#f0ff7a', '#fbfff0', '#2ec9c0'] },
  { name: 'Orchid', colors: ['#06010a', '#c93cff', '#3a0a6e', '#ff7a5a', '#fff0fa', '#3d6bff'] },
  { name: 'Paper', colors: ['#efe9dd', '#141414', '#6b6b6b', '#ff3b1e', '#000000', '#1d2cf2'] },
];
const TABS = [
  { id: 'shape', name: 'Shape', groups: [
    { name: 'Style', open: true, rows: [
      { k: 'style', type: 'chips', label: 'Style', options: STYLES, value: 'crescent', seg: true, tip: 'Crescent: the lit edge of a dark disc. Wave: sheets of light behind a rolling edge.' },
      ...CRESCENT, ...WAVE,
    ] },
    { name: 'Placement', rows: [
      { k: 'size', label: 'Size', min: .3, max: 2.5, step: .01, value: 1, format: (v) => f2(v) + '×' },
      { k: 'angle', label: 'Turned', min: -180, max: 180, step: 1, value: 0, format: deg },
      { k: 'px', label: 'Across', min: -1, max: 1, step: .01, value: 0, format: f2, tip: 'Left to right. 0 is the middle.' },
      { k: 'py', label: 'Up', min: -1, max: 1, step: .01, value: 0, format: f2, tip: 'Down to up. 0 is the middle.' },
    ] },
  ] },
  { id: 'light', name: 'Light', groups: [
    { name: 'Body', open: true, rows: [
      { k: 'soft', label: 'Softness', min: 0, max: 1, step: .01, value: .6, format: pct, tip: 'How gently the light fades at its edges. 0%: a clear edge.' },
      { k: 'bright', label: 'Brightness', min: 0, max: 2.5, step: .01, value: 1, format: pct },
      { k: 'disp', label: 'Dispersion', min: 0, max: 1, step: .01, value: 0, format: offOr(pct), tip: 'Splits the light like glass does: red lands a little short and violet a little far, so the edge and the glow pick up colour fringes.' },
    ] },
    { name: 'Rim', open: true, rows: [
      { k: 'rim', label: 'Rim', min: 0, max: 2, step: .01, value: 1, format: offOr(pct), tip: 'The thin line of a second colour along the edge.' },
      { k: 'rimw', label: 'Rim width', min: 1, max: 40, step: .5, value: 5, format: (v) => v.toFixed(1) + ' px', when: { rim: '>0' } },
      { k: 'rimspec', label: 'Rim spectrum', min: 0, max: 1, step: .01, value: 0, format: offOr(pct), when: { rim: '>0' }, tip: 'Turns the rim from its one colour into a wider band running from red to violet.' },
      { k: 'rimside', type: 'chips', label: 'Rim on', options: [['a', 'One side'], ['b', 'The other']], value: 'a', seg: true, when: { rim: '>0' }, tip: 'Crescent: which end of the lit arc carries the rim. Wave: which way the sheet hangs from its edge.' },
    ] },
    { name: 'Core', open: true, rows: [
      { k: 'hot', label: 'Hot core', min: 0, max: 2, step: .01, value: 1, format: offOr(pct), tip: 'The white-hot part: the middle of a crescent\'s arc, the crests of a wave.' },
    ] },
  ] },
  { id: 'colour', name: 'Colour', groups: [
    { name: 'Colours', rows: [
      { k: 'see', type: 'chips', seg: true, label: 'Ground', value: 'colour', options: [['colour', 'Its colour'], ['clear', 'See-through']], tip: 'See-through: only the light is drawn, so it lays over the layers under it (try the Add or Screen blend).' },
      { type: 'color', colors: COLS.map(([k, label], i) => ({ k, label, value: NIGHT[i] })), palette: { presets: PALS } },
      { k: 'tint', label: 'Second light', min: 0, max: 1, step: .01, value: .6, format: offOr(pct), tip: 'How far the outer rings of a crescent, or the back sheets of a wave, turn to the Second light colour. Needs more than one ring or layer.' },
      { k: 'along', label: 'Colour along the shape', min: 0, max: 1, step: .01, value: 0, format: offOr(pct), tip: 'The light changes colour along the arc or along the wave: toward the Second light one way and the Rim colour the other.' },
    ] },
  ] },
  { id: 'motion', name: 'Motion', groups: [
    { name: 'Movement', open: true, rows: [
      { k: 'speed', label: 'Speed', min: 0, max: 6, step: .01, value: 1, format: (v) => (v ? f2(v) + '×' : 'still'), tip: '1× is very slow, as in a long exposure.' },
      { k: 'breath', label: 'Breathing', min: 0, max: 1, step: .01, value: .5, format: offOr(pct), tip: 'How much the shape swells and dims in a slow rhythm.' },
      { k: 'follow', label: 'Leans to the pointer', min: 0, max: 1, step: .01, value: .25, format: offOr(pct), tip: 'In Interact mode (key I) the light leans toward the pointer.' },
      { k: 'swell', label: 'Pulse size', min: 0, max: 1, step: .01, value: .5, format: pct, tip: 'How big a Pulse is (an action: a note or a sound hit can fire it in Reactions).' },
    ] },
  ] },
];
const cr = (v, p) => Object.assign({ style: 'crescent' }, p ? pal(PALS[p].colors) : {}, v), wv = (v, p) => Object.assign({ style: 'wave' }, pal(PALS[p].colors), v);
const PRESETS = [
  { name: 'First light', desc: 'A red crescent with a blue rim.', values: { angle: 24 } },
  { name: 'Horizon', values: cr({ cr_curve: .08, cr_glow: .6, cr_inner: .25, py: -.35, soft: .8 }, 1) },
  { name: 'Corona', values: cr({ cr_curve: .9, cr_span: 4, cr_glow: .5, cr_corona: .85, cr_rays: 22, cr_inner: .1, hot: .5, soft: .7 }, 2) },
  { name: 'Orbit', values: cr({ cr_curve: .8, cr_span: .5, cr_orbit: 24, cr_flare: .7, cr_glow: .25, rimw: 3 }, 4) },
  { name: 'Rings', values: cr({ cr_curve: .7, cr_echo: 5, cr_gap: .3, cr_lag: 35, cr_glow: .12, cr_span: .7, soft: .35, tint: 1, hot: .6 }, 0) },
  { name: 'Halo', values: cr({ cr_curve: .78, cr_span: 4, cr_echo: 3, cr_gap: .5, cr_lag: 0, cr_glow: .35, cr_inner: .5, cr_corona: .3, rim: .5, tint: .8 }, 3) },
  { name: 'Prism edge', desc: 'A white crescent whose rim and glow split into the spectrum.', values: cr({ cr_curve: .45, cr_glow: .3, cr_span: 1.2, cr_inner: .15, rimspec: 1, rimw: 9, disp: .8, soft: .5, c_body: '#e9eefc', c_deep: '#20304e', c_alt: '#bfe0ff' }, 2) },
  { name: 'Glass rings', values: cr({ cr_curve: .72, cr_span: 4, cr_echo: 4, cr_gap: .34, cr_lag: 0, cr_glow: .14, rimspec: 1, rimw: 6, disp: 1, soft: .3, hot: .3, tint: .4, along: .6, c_body: '#f1f1f1', c_deep: '#2a2a3a' }, 2) },
  { name: 'Sheet', values: wv({ angle: -8, py: .15 }, 1) },
  { name: 'Curtains', values: wv({ wv_fibre: .8, wv_thick: .9, wv_layers: 3, wv_spread: .12, wv_cover: .2, wv_wave: .5, wv_flow: .3, py: .45, rimside: 'a', soft: .75, tint: .7 }, 3) },
  { name: 'Silk', values: wv({ wv_layers: 6, wv_spread: .2, wv_cover: 1, wv_depth: .3, wv_thick: .3, wv_wave: .9, wv_scale: .7, wv_fold: .6, soft: .4, tint: 1, angle: -20, rimw: 2.5 }, 4) },
  { name: 'Deep fold', values: wv({ wv_fold: 1, wv_wave: 1.3, wv_scale: .6, wv_ripple: .7, wv_thick: .8, wv_layers: 2, wv_spread: .35, wv_cover: .8, angle: 15, tint: .5 }, 2) },
  { name: 'Tide lines', values: wv({ wv_layers: 6, wv_spread: .14, wv_thick: .06, wv_cover: 0, wv_depth: 0, wv_wave: .35, wv_scale: 1.6, wv_ripple: .8, soft: .2, rim: 1.4, rimw: 2, hot: .3, tint: 1 }, 0) },
  { name: 'Spectrum tide', values: wv({ wv_layers: 5, wv_spread: .17, wv_thick: .1, wv_cover: .3, wv_depth: .2, wv_wave: .5, wv_scale: 1.2, wv_ripple: .6, soft: .3, rimspec: 1, rimw: 5, disp: .9, hot: .3, along: 1, tint: .5, c_body: '#e8ecf4', c_deep: '#1b2236' }, 2) },
  { name: 'Two-tone silk', values: wv({ wv_layers: 4, wv_spread: .26, wv_cover: .9, wv_thick: .45, wv_wave: 1, wv_scale: .6, wv_fold: .5, soft: .5, along: 1, tint: .3, disp: .4, rimspec: .5, angle: -14 }, 0) },
  { name: 'Ink on paper', values: wv({ wv_thick: .7, wv_wave: .9, wv_layers: 2, wv_spread: .4, wv_cover: .5, angle: 70, soft: .45, hot: .4 }, 5) },
];


const FS = `#version 300 es
precision highp float;
uniform float uSee;
out vec4 oc;
uniform vec2 uCenter, uRot, uLean;
uniform float uUnit, uT, uStyle, uSoft, uBright, uRim, uRimW, uSide, uHot, uBreath, uPulse, uSeed, uTint, uSpec, uDisp, uAlong;
uniform vec4 uA, uB, uC, uD;       // the style's own controls (see the frame loop)
uniform vec3 cBg, cBody, cDeep, cRim, cHot, cAlt;

float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }
float fall(float d, float e) { return exp(-pow(abs(d), e)); }       // 1 in the middle, fading by d = 1; a higher e gives a clearer edge
vec3 spectrum(float t){ return clamp(vec3(1.5-abs(t*4.-1.), 1.5-abs(t*4.-2.), 1.5-abs(t*4.-3.)),0.,1.); }                                         // the kit's one spectrum (red 0 .. violet 1), shared with the Prism layer
// the rim: a thin line where d = 0, in the Rim colour, or (Rim spectrum) wider and spread from red to violet across its width
vec3 rimc(float d) { float x = d / uRimW; return mix(cRim * exp(-x * x), spectrum(clamp(0.5 + x / 6.0, 0.0, 1.0)) * exp(-x * x / 7.0) * 1.25, uSpec); }
// light spilling from an edge at d = 0: outward over w, inward over inl
float spill(float d, float w, float ex, float inl) { return d > 0.0 ? fall(d / w, ex) : exp(d / inl); }
// dispersion: red lands a little short and violet a little far (e), so the edge fringes; what each gains or loses against the middle
vec3 fringe(float d, float e, float w, float ex, float inl, float o) { return spectrum(0.06) * (spill(d - e, w, ex, inl) - o) + spectrum(0.94) * (spill(d + e, w, ex, inl) - o); }
float wrap(float a) { return mod(a + 3.14159265, 6.2831853) - 3.14159265; }

void main() {
  vec2 p = (gl_FragCoord.xy - uCenter) / uUnit;
  p = vec2(p.x * uRot.x - p.y * uRot.y, p.x * uRot.y + p.y * uRot.x) + uLean;
  float t = uT + uSeed;
  float br = 1.0 + uBreath * 0.16 * sin(uT * 0.37) + uPulse * 0.25;                 // the slow swell
  float lum = (1.0 + uBreath * 0.22 * sin(uT * 0.23 + 1.0)) * (1.0 + uPulse * 0.8); // and the slow dimming
  float body = 0.0, hot = 0.0, alt = 0.0, sAt = 0.0;   // sAt: where along the shape the light is, -1..1 (Colour along)
  vec3 rimC = vec3(0.0), fr = vec3(0.0);                  // the rim's light, and the dispersion's fringes
                                 // alt: how much of the body is the Second light's

  if (uStyle < 0.5) {
    // Crescent. uA: curve, glow, arc, inner. uB: light at (rad, with its travel), flare, streamers, streamer count. uC: rings, spacing, trail (rad)
    float R = mix(3.6, 0.32, uA.x), span = uA.z * br;
    vec2 q = p - vec2(0.0, 0.28 - R);
    float len = length(q), ang = atan(q.x, q.y), sway = 0.35 * sin(t * 0.13) / max(R, 1.0);
    for (int i = 0; i < 5; i++) {
      float k = float(i), w = i == 0 ? 1.0 : clamp(uC.x - k, 0.0, 1.0);
      if (w <= 0.0) break;
      float Ri = R * (1.0 + uC.y * k), d = len - Ri, fk = w * pow(0.62, k);
      float a = wrap(ang - uB.x - sway - uC.z * k), arc = a * Ri;
      float lit = fall(arc / span, 2.0);
      float ray = n1(a * uB.w + k * 7.3 + uSeed) * 0.65 + n1(a * uB.w * 2.7 - t * 0.07 + k) * 0.35;
      float gw = uA.y * br * mix(1.0, 0.25 + 2.2 * ray * ray, uB.z);                // streamers: the glow's reach changes round the edge
      float ex = mix(1.7, 0.75, uSoft), inl = 0.004 + 0.06 * uSoft * uA.y, sf = d > 0.0 ? mix(1.0, 0.55 + 0.75 * ray, uB.z) : 1.0;
      float o0 = spill(d, gw, ex, inl), o = o0 * sf + (d > 0.0 ? 0.0 : uA.w * 0.5 * exp(d / (0.05 + uA.w * Ri * 0.55)));
      float b = o * lit * fk;
      body += b; alt += b * k; sAt += b * clamp(arc / span * 0.8, -1.0, 1.0);
      if (uDisp > 0.0) fr += fringe(d, uDisp * (gw * 0.3 + 0.01), gw, ex, inl, o0) * sf * lit * fk;
      rimC += rimc(d) * fall((arc - uSide * 0.45 * span) / (span * 0.9), 2.0) * fk;
      hot += fall(d / (uA.y * 0.22 + 0.01), 2.0) * pow(lit, 5.0) * (d > 0.0 ? 1.0 : exp(d / 0.01)) * fk * fk;
    }
    alt /= max(body, 1e-4) * max(uC.x - 1.0, 1.0); sAt /= max(body, 1e-4);
    float fa = uB.x + sway;                                                          // flare: a streak through the brightest point, along the edge
    vec2 fn = vec2(sin(fa), cos(fa)), v = q - fn * R;
    hot += uB.y * exp(-pow(dot(v, fn) / 0.012, 2.0)) * exp(-abs(dot(v, vec2(fn.y, -fn.x))) / (0.06 + uB.y * 0.3)) * 0.9;
  } else {
    // Wave. uA: thickness, wave, wavelength, fold. uB: ripple, drift (a phase), curtain, strand width. uC: layers, spacing, cover, back fades
    float n = max(uC.x, 1.0);
    for (int i = 5; i >= 0; i--) {                                                   // from the back sheet to the front one
      float k = float(i), w = i == 0 ? 1.0 : clamp(uC.x - k, 0.0, 1.0);
      if (w <= 0.0) continue;
      float tt = t * (1.0 + 0.13 * k), x0 = p.x * uA.z + k * 1.9 + uB.y * (1.0 + 0.2 * k);
      float fo = uA.w * 0.38, x = x0 + fo * sin(x0 * 1.4 + tt * 0.23), dx = uA.z * (1.0 + fo * 1.4 * cos(x0 * 1.4 + tt * 0.23));
      float a1 = x * 1.4 + tt * 0.23, a2 = x * 2.9 - tt * 0.31, a3 = x * 7.1 + tt * 0.5, a4 = x * 13.3 - tt * 0.7;
      float y0 = uA.y * (0.28 * sin(a1) + 0.14 * sin(a2) + uB.x * (0.05 * sin(a3) + 0.022 * sin(a4))) + (k - (n - 1.0) * 0.5) * uC.y * uSide;
      float dy = uA.y * dx * (0.392 * cos(a1) + 0.406 * cos(a2) + uB.x * (0.355 * cos(a3) + 0.293 * cos(a4)));
      float d = (y0 - p.y) / sqrt(1.0 + dy * dy) * uSide;
      float s1 = n1(x0 * 9.0 / uB.w + k * 5.1 + uSeed), s2 = n1(x0 * 31.0 / uB.w - k * 3.3 + tt * 0.05);
      float th = uA.x * br * mix(1.0, 0.2 + 1.9 * s1 * s1, uB.z);                   // curtain: strands of uneven length …
      float strand = mix(1.0, (0.3 + 1.0 * s1) * (0.45 + 0.9 * s2), uB.z);          // … and uneven brightness
      float along = 0.6 + 0.4 * sin(x0 * 0.9 - tt * 0.15 + 1.0);
      float fk = w * mix(1.0, pow(0.6, k), uC.w);
      float ex = mix(2.2, 0.85, uSoft), inl = 0.004 + 0.05 * uSoft, o0 = spill(d, th, ex, inl), b = o0 * along * strand;
      float hide = 1.0 - uC.z * w * clamp((d > 0.0 ? fall(d / th, 2.0) : exp(d / 0.004)) * 1.3, 0.0, 1.0);   // a sheet in front hides what is behind it
      body *= hide; rimC *= hide; hot *= hide; alt *= hide; sAt *= hide; fr *= hide;
      body += b * fk; alt += b * fk * k; sAt += b * fk * sin(x0 * 0.8 + tt * 0.11 + k * 0.6);
      if (uDisp > 0.0) fr += fringe(d, uDisp * (th * 0.3 + 0.01), th, ex, inl, o0) * along * strand * fk;
      rimC += rimc(d) * (0.55 + 0.45 * sin(x0 * 1.7 + tt * 0.2)) * fk;
      hot += fall(d / (uA.x * 0.16 + 0.012), 2.0) * (d > 0.0 ? 1.0 : exp(d / 0.01)) * pow(0.5 + 0.5 * cos(x * 1.1 - tt * 0.19), 8.0) * fk * strand;
    }
    alt /= max(body, 1e-4) * max(uC.x - 1.0, 1.0); sAt /= max(body, 1e-4);
  }

  body *= uBright * lum;
  vec3 light = mix(cBody, cAlt, clamp(alt * uTint, 0.0, 1.0));
  light = mix(light, sAt > 0.0 ? cAlt : cRim, clamp(abs(sAt) * uAlong, 0.0, 1.0));      // Colour along: toward the Second light one way, the Rim colour the other
  vec3 fill = mix(cDeep, light, smoothstep(0.0, 0.7, body));
  vec3 g = fill * body + fr * uBright * lum + rimC * uRim * 1.5 * lum + cHot * hot * uHot * 1.6 * lum;
  g = 1.0 - exp(-max(g, 0.0) * 1.35);                                             // bright parts roll off softly instead of clipping
  vec3 col = cBg * (1.0 - max(g.r, max(g.g, g.b))) + g;
  if (dot(cBg, vec3(1.0)) > 1.5) {                                      // on a light ground the light is laid on as ink: it covers instead of adding
    col = mix(cBg, fill, 1.0 - exp(-body * 1.35));
    float ra = max(rimC.r, max(rimC.g, rimC.b));
    col = mix(col, rimC / max(ra, 1e-4), clamp(ra * uRim * lum, 0.0, 1.0));
    col = mix(col, cHot, clamp(hot * uHot * lum, 0.0, 1.0));
  }
  if (uSee > 0.5) { oc = vec4(g, clamp(max(g.r, max(g.g, g.b)), 0.0, 1.0)); return; }   // [studio] see-through ground: only the light, to lay over other layers
  oc = vec4(col, 1.0);
}`;

export default {
  kind: 'ribbon', name: 'Ribbon Light',
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'ribbon');
    const time = phase(), orbit = phase(), drift = phase(), lean = follower();
    let pulse = 0, seed = 0, wantSeed = false;
    const doPulse = (s) => { pulse = Math.max(pulse, typeof s === 'number' ? s : 1); };
    const nextStyle = () => { const V = host.values, i = STYLES.findIndex((x) => x[0] === V.style); host.set('style', STYLES[(i + 1) % STYLES.length][0]); };
    return {
      tabs: TABS, presets: PRESETS,
      actions: [['pulse', 'Pulse', doPulse], ['style', 'Other style', nextStyle], ['seed', 'New variation', () => { wantSeed = true; }]],
      pointer(e) { lean.pointer(e); },
      render(out, f) {
        const V = host.values, RAD = Math.PI / 180;
        if (f.jumped) pulse = 0;
        if (wantSeed) { seed = hash1(f.t * 3.17 + 5) * 40; wantSeed = false; }
        const t = time.step(f, V.speed), orb = orbit.step(f, V.speed * V.cr_orbit) % 360, dr = drift.step(f, V.speed * V.wv_flow);
        pulse = Math.max(0, pulse - (f.dt || 0) * 0.9);
        const m = lean.step(f, V.follow), ln = [-m[0] * 0.5, -m[1] * 0.5];
        const an = V.angle * RAD, W = f.W, H = f.H;
        const unit = Math.min(W, H) * 0.5 * V.size;
        const U = {
          uCenter: [W / 2 * (1 + V.px), H / 2 * (1 + V.py)], uRot: [Math.cos(an), -Math.sin(an)], uLean: ln, uUnit: unit, uT: t, uSeed: seed,
          uSoft: V.soft, uBright: V.bright, uRim: V.rim, uRimW: Math.max(0.5, V.rimw) * f.unit / unit, uSide: V.rimside === 'b' ? -1 : 1,
          uHot: V.hot, uTint: V.tint, uSpec: V.rimspec, uDisp: V.disp, uAlong: V.along, uBreath: V.breath, uPulse: pulse * pulse * V.swell * 2,
          uSee: V.see === 'clear' ? 1 : 0,
          cBg: hexRGB(V.c_bg), cBody: hexRGB(V.c_body), cDeep: hexRGB(V.c_deep), cRim: hexRGB(V.c_rim), cHot: hexRGB(V.c_hot), cAlt: hexRGB(V.c_alt),
        };
        if (V.style === 'wave') Object.assign(U, { uStyle: 1, uA: [V.wv_thick, V.wv_wave, V.wv_scale, V.wv_fold], uB: [V.wv_ripple, dr, V.wv_fibre, V.wv_fine], uC: [V.wv_layers, V.wv_spread, V.wv_cover, V.wv_depth] });
        else Object.assign(U, { uStyle: 0, uA: [V.cr_curve, V.cr_glow, V.cr_span, V.cr_inner], uB: [(V.cr_at + orb) * RAD, V.cr_flare, V.cr_corona, V.cr_rays], uC: [V.cr_echo, V.cr_gap, V.cr_lag * RAD, 0] });
        draw(gl, prog, out, U);
      },
    };
  },
};
