/* Splat Tide: its controls, presets and clocks, shared by the gallery page and the studio's layer. Lengths are in the scene's own unit
   (half a metre in the jungle; measured from the spread of the points in a file of your own). */
'use strict';
(() => {
  const pct = v => Math.round(v * 100) + '%', f2 = v => v.toFixed(2), x2 = v => v.toFixed(2) + '×', deg = v => Math.round(v) + '°', off = f => v => v ? f(v) : 'off', still = v => v ? x2(v) : 'still', num = v => String(Math.round(v)), f1 = v => v.toFixed(1);
  const K = (k, label, min, max, step, value, format, tip, when) => { const r = {k, label, min, max, step, value, format}; if (tip) r.tip = tip; if (when) r.when = when; return r; };
  const seg = (k, label, options, value, tip, when) => { const r = {k, type: 'chips', seg: true, label, options, value}; if (tip) r.tip = tip; if (when) r.when = when; return r; };
  const sub = (text, when) => when ? {type: 'sub', text, when} : {type: 'sub', text};
  const hex = c => '#' + c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  const PALS = [
    {name: 'Spectrum', colors: [[0.78, 0.90, 0.15], [0.95, 0.15, 0.55], [1.00, 0.12, 0.10], [0.10, 0.35, 1.00], [1.00, 0.60, 0.10]].map(hex)},
    {name: 'Infrared', colors: [[1.00, 0.25, 0.50], [1.00, 0.85, 0.90], [0.60, 0.10, 0.50], [1.00, 0.40, 0.20], [0.90, 0.10, 0.30]].map(hex)},
    {name: 'Aurora', colors: [[0.10, 1.00, 0.60], [0.10, 0.60, 1.00], [0.50, 0.20, 1.00], [0.10, 0.90, 0.90], [0.70, 1.00, 0.30]].map(hex)},
    {name: 'Ember', colors: [[1.00, 0.30, 0.05], [1.00, 0.75, 0.20], [0.70, 0.05, 0.05], [1.00, 0.50, 0.10], [0.35, 0.10, 0.50]].map(hex)},
  ];
  const palOf = i => Object.fromEntries(PALS[i].colors.map((c, k) => ['c' + (k + 1), c]));
  const PTS = {mode: 'points'};

  /* o: { coarse (a phone or tablet), sceneRows (rows for choosing and turning the scene), studio (adds See-through) } */
  function tabs(o) {
    const c = o.coarse;
    return [
      {id: 'scene', name: 'Scene', groups: [
        {name: 'Scene', open: true, rows: [...(o.sceneRows || []),
          seg('mode', 'Drawn as', [['points', 'Points'], ['splats', 'Splats']], 'points', 'Points: millions of small dots, which can fly, rise and turn into tiles. Splats: the scene as it was captured, soft and solid.'),
          K('dens', 'Density', .1, 1, .01, c ? .6 : 1, pct, 'How many of the points are drawn. Fewer are drawn a little larger, and run faster.'),
          K('pt', 'Point size', .5, 4, .05, 1.9, x2, '', PTS),
          K('asm', 'Assembled', 0, 1, .01, 1, pct, 'Below 100% the points fly apart into dust. Move it, or press Assemble, to see the place put itself together.', PTS)]},
        {name: 'Background', rows: [
          ...(o.studio ? [seg('see', 'Ground', [['colour', 'Filled'], ['clear', 'See-through']], 'colour', 'See-through: only the scene is drawn, so the layers under it show between the points.')] : []),
          {...seg('sky', 'Sky', [['scene', 'The scene\'s'], ['colour', 'Its colour']], 'scene', 'The scene\'s own sky colour behind the points, or one you choose.', PTS)},
          {type: 'color', colors: [{k: 'c_bg', label: 'Background', value: '#050608'}]},
          K('fog', 'Fog', 0, .05, .001, .006, off(v => (v * 1000).toFixed(0)), 'Distance fades into the background.')]},
      ]},
      {id: 'waves', name: 'Colour', groups: [
        {name: 'Colours', open: true, rows: [
          {type: 'color', colors: PALS[0].colors.map((v, i) => ({k: 'c' + (i + 1), label: 'Colour ' + (i + 1), value: v})), palette: {loop: true, presets: PALS}},
          K('color', 'Wave colour', 0, 1, .01, 1, off(pct), 'How far the waves replace the scene\'s own colours. 0: the scene as it is.'),
          K('contrast', 'Contrast', .7, 2, .01, 1.25, x2)]},
        {name: 'Wave', open: true, rows: [
          K('len', 'Length', 1, 30, .5, 14, f1, 'The width of one band of colour.'),
          K('speed', 'Speed', 0, 1.5, .01, .3, still, 'How fast the bands roll away from you.'),
          K('soft', 'Soft edge', .02, 1, .01, .45, pct, 'A hard line between two colours, or a slow blend.'),
          K('lag', 'Climbs', -2, 3, .05, .5, f2, 'How much later a wave reaches the treetops than the ground.'),
          K('reach', 'Reach', 10, 150, 1, 45, num, 'Beyond this the bands grow wider, so the distance settles into one colour.'),
          K('glow', 'Front glow', 0, 2, .01, .4, off(pct), 'Light on the moving edge between two colours.')]},
      ]},
      {id: 'move', name: 'Movement', groups: [
        {name: 'Points', rows: [
          K('drift', 'Drift', 0, 3, .05, .5, off(x2), 'A slow sway, as if the surfaces breathe.', PTS),
          K('shimmer', 'Shimmer', 0, 3, .05, .6, off(x2), 'Points are kicked loose as a wave front passes.', PTS)]},
        {name: 'Rise', open: true, rows: [
          K('rise', 'Rise', 0, 1, .01, .12, off(pct), 'The share of points floating up like embers. They always come back.', PTS),
          K('riseh', 'Height', .2, 12, .1, 1.5, f1, '', {mode: 'points', rise: '>0'}),
          K('risesp', 'Speed', .1, 3, .05, 1, x2, '', {mode: 'points', rise: '>0'}),
          K('riseglow', 'Glow', 0, 4, .05, 1, off(x2), 'Rising points light up.', {mode: 'points', rise: '>0'})]},
        {name: 'Wind', open: true, rows: [
          K('wind', 'Wind', 0, 12, .1, 2, off(f1), 'Carries rising points along. Needs some Rise.', PTS),
          K('winddir', 'Direction', 0, 360, 5, 40, deg, '', PTS),
          K('gust', 'Gusts', 0, 1, .01, .5, off(pct), 'Fronts of wind that tear points off everything they cross.', PTS),
          K('gustsp', 'Gust speed', 0, 3, .05, 1, still, '', {mode: 'points', gust: '>0'})]},
        {name: 'Push', rows: [
          K('ptr', 'Force', -3, 3, .05, 1, off(f2), 'Right of the middle pushes the scene apart, left pulls it in.'),
          K('ptrr', 'Size', .3, 5, .05, 1.5, f2, '', {ptr: '!0'}),
          seg('ptrat', 'Where', [['pointer', 'At the pointer'], ['place', 'A fixed place']], 'pointer', 'A fixed place can be moved with an LFO.', {ptr: '!0'}),
          K('ptrx', 'Across', -1, 1, .01, 0, f2, '', {ptr: '!0', ptrat: 'place'}), K('ptry', 'Up', -1, 1, .01, 0, f2, '', {ptr: '!0', ptrat: 'place'})]},
      ]},
      {id: 'tiles', name: 'Tiles', groups: [
        {name: 'Tiles', open: true, rows: [
          K('mosaic', 'Tiles', 0, 1, .01, .7, off(pct), 'The place slips out of focus: points swell into flat squares that come loose and hang in the air.', PTS),
          K('tile', 'Size', .2, 4, .05, 1, x2, '', {mode: 'points', mosaic: '>0'}), K('tilevar', 'Variety', 0, 1, .01, .7, pct, 'All alike, or small chips and a few huge ones.', {mode: 'points', mosaic: '>0'}),
          K('tilefloat', 'Float', 0, 4, .05, 1, off(x2), 'How far they come toward you.', {mode: 'points', mosaic: '>0'}), K('tilesp', 'Speed', 0, 4, .05, 1, still, '', {mode: 'points', mosaic: '>0'})]},
        {name: 'Edges', open: true, rows: [
          K('edge', 'Dissolve at edges', 0, 1, .01, .6, off(pct), 'The scene only holds together where you look.', PTS)]},
      ]},
      {id: 'light', name: 'Light', groups: [
        {name: 'Lights', open: true, rows: [
          K('lights', 'Lights', 0, 6, 1, 4, off(num), 'Small lights wandering near you, in the waves\' colours.'),
          K('light', 'Brightness', 0, 4, .05, 2.5, x2, '', {lights: '>0'}), K('lrange', 'Reach', 1, 30, .5, 7, f1), K('lightsp', 'Speed', 0, 3, .05, 1, still, '', {lights: '>0'}),
          K('head', 'Headlamp', 0, 3, .05, .5, off(x2), 'A light from where you stand.'), K('ambient', 'Scene light', 0, 1, .01, .45, pct, 'The light left on everything while lights or the headlamp are on.'),
          K('haze', 'Haze', 0, 3, .05, 1, off(x2), 'Air that glows round the lights.', {lights: '>0'})]},
        {name: 'Scan', open: true, rows: [
          K('scan', 'Scan light', 0, 3, .05, 1, off(x2), 'A thin sheet of light sweeping through the scene.'),
          K('scansp', 'Speed', .1, 3, .05, 1, x2, '', {scan: '>0'}), K('scanw', 'Width', .05, 3, .05, .4, f2, '', {scan: '>0'}),
          K('scantilt', 'Tilt', 0, 90, 1, 90, deg, '90°: climbs from the ground up. 0°: sweeps sideways.', {scan: '>0'}), K('scandim', 'Darken the rest', 0, 1, .01, .2, off(pct), '', {scan: '>0'})]},
      ]},
      {id: 'net', name: 'Network', groups: [
        {name: 'Network', open: true, rows: [
          K('netgain', 'Brightness', 0, 3, .01, 1.2, off(x2)), {...K('nodes', 'Marks', 0, 3000, 10, c ? 350 : 600, off(num), 'Points picked out and joined up. They shine more where a wave passes.'), lfo: false},
          {...K('partners', 'Links each', 1, 6, 1, 3, num), lfo: false}, {...K('nreach', 'Longest link', .5, 20, .5, 5, f1), lfo: false},
          K('linew', 'Line width', .5, 5, .1, 1.6, v => f1(v) + ' px'), K('netpulse', 'Front flash', 0, 4, .05, 1.5, off(x2), 'Links flare as a wave front crosses them.'), K('netsignal', 'Signals', 0, 2, .01, .6, off(x2), 'Packets of light running along the links.')]},
      ]},
      {id: 'view', name: 'Camera', groups: [
        {name: 'Walk', open: true, rows: [
          K('glide', 'Walks at', 0, 3, .05, 1, still, 'The jungle\'s path is a loop, so the walk never ends. In a file of your own you circle slowly.'),
          K('at', 'Place on the path', 0, 1, .001, 0, pct, 'Moves you along by hand: 0 to 100% is once round.'),
          K('sway', 'Looks about', 0, 3, .05, 1, off(x2)),
          K('yaw', 'Look sideways', -180, 180, 1, 0, deg), K('pitch', 'Look up or down', -70, 70, 1, 0, deg), K('up', 'Higher', -3, 24, .05, 0, f2), K('fwd', 'Forward', -30, 30, .1, 0, f1)]},
        {name: 'Lens', open: true, rows: [
          K('fov', 'Field of view', 20, 110, 1, 58, deg), K('aperture', 'Blur out of focus', 0, .3, .005, .04, off(v => (v * 100).toFixed(1))), K('focus', 'Focus at', 1, 80, .5, 14, f1, '', {aperture: '>0'}),
          K('breath', 'Breathing', 0, 3, .05, 1, off(x2), 'The view drifts slowly in and out.'), K('bend', 'Bulge', 0, 1, .01, .3, off(pct), 'The middle of the picture bulges toward you.')]},
      ]},
      {id: 'finish', name: 'Finish', groups: [
        {name: 'Finish', open: true, rows: [
          K('trail', 'Trails', 0, .97, .01, .6, off(pct), 'Bright parts leave a fading trace.'),
          K('echo', 'Depth echo', 0, 1, .01, .4, off(pct), 'The distance lags a moment behind what is near.', PTS),
          K('grade', 'Tint', 0, 1, .01, .15, off(pct), 'Presses the picture toward three tones.'),
          {k: 'tone', type: 'chips', label: 'Tones', options: [['0', 'Amber'], ['1', 'Magenta and cyan'], ['2', 'Steel blue'], ['3', 'Silver']], value: '0', when: {grade: '>0'}}]},
      ]},
    ];
  }
  const QUIET = {mosaic: 0, edge: 0, scan: 0, lights: 0, head: 0, nodes: 0, rise: 0, gust: 0, shimmer: 0, echo: 0, trail: 0, grade: 0, bend: 0};
  const PRESETS = [
    {name: 'Tide', desc: 'As it was first made: everything moving.', values: {}},
    {name: 'Daylight', desc: 'The jungle as it is, in full splats.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, aperture: .015}},
    {name: 'Point cloud', values: {...QUIET, color: 0, contrast: 1.1, glow: 0, pt: 1.3, drift: .8, aperture: 0}},
    {name: 'Colour bands', values: {...QUIET, mode: 'splats', len: 7, speed: .5, soft: .12, glow: 1, lag: 1.2, ...palOf(2)}},
    {name: 'Embers', values: {...QUIET, ...palOf(3), rise: .55, riseh: 5, riseglow: 3, wind: 4, len: 20, lights: 3, ambient: .25, sky: 'colour', c_bg: '#070304', trail: .75, pt: 1.4}},
    {name: 'Storm', values: {...palOf(2), gust: 1, gustsp: 1.8, rise: .3, riseh: 4, wind: 10, mosaic: .25, edge: .3, scan: 0, trail: .8, sky: 'colour', c_bg: '#04070c', glide: 1.5}},
    {name: 'Loose tiles', values: {mosaic: 1, tile: 2.2, tilefloat: 2.5, tilevar: 1, edge: 1, rise: 0, gust: 0, scan: 0, nodes: 0, color: .55, trail: .3}},
    {name: 'Scanner', values: {...QUIET, color: 0, contrast: 1.4, scan: 3, scandim: 1, scansp: .7, scanw: .3, sky: 'colour', c_bg: '#010203', pt: 1.1, trail: .85, scantilt: 0}},
    {name: 'Night walk', values: {...QUIET, color: .25, lights: 6, light: 4, lrange: 5, haze: 2.4, head: .8, ambient: .06, sky: 'colour', c_bg: '#020308', fog: .02, trail: .5, ...palOf(1)}},
    {name: 'Web', values: {...QUIET, nodes: 1600, partners: 4, nreach: 4, netgain: 2.4, netpulse: 3, netsignal: 1.6, lights: 1, ambient: .15, sky: 'colour', c_bg: '#030408', dens: .5, pt: .9, trail: .7}},
  ];

  const rgbs = {}, rgb = h => rgbs[h] || (rgbs[h] = [1, 3, 5].map(i => (parseInt(String(h).slice(i, i + 2), 16) || 0) / 255));
  /* the panel's values as the engine reads them */
  function numbers(V) {
    return Object.assign({}, V, {mode: V.mode === 'splats' ? 0 : 1, sky: V.sky === 'scene' ? 1 : 0, tone: +V.tone, bg: rgb(V.c_bg), pal: [V.c1, V.c2, V.c3, V.c4, V.c5].map(rgb), clear: V.see === 'clear'});
  }

  /* everything that adds up over time. step(P, dt): on by dt; jump(P, t): to where time t would have brought it, at the speeds of now */
  const RATES = {glide: 'glide', phase: 'speed', clock: '', riseT: 'risesp', tileT: 'tilesp', gustT: 'gustsp', scanT: 'scansp', lightT: 'lightsp'};
  function createClock() {
    const S = {dt: 0, fresh: true, sync: false, asm: 1, user: {yaw: 0, pitch: 0, ox: 0, oy: 0, oz: 0}, ptr: {x: 0, y: 0, amt: 0}};
    let gather = 1, surge = 0;
    for (const k in RATES) S[k] = 0;
    const finish = P => { const e = Math.min(gather, P.asm); S.asm = e; };
    return {
      S,
      step(P, dt) {
        for (const k in RATES) S[k] += dt * (RATES[k] ? P[RATES[k]] : 1);
        const d = surge * Math.min(1, dt * 5); surge -= d; S.phase += d;
        gather = Math.min(1, gather + dt / 3.5); S.dt = dt; finish(P);
      },
      jump(P, t) { for (const k in RATES) S[k] = t * (RATES[k] ? P[RATES[k]] : 1); surge = 0; gather = 1; S.fresh = true; S.dt = 0; finish(P); },
      assemble() { gather = 0; },
      surge(s) { surge += .5 * (typeof s === 'number' ? s : 1); },                // the waves leap half a band on
      sweep() { S.scanT = 0; },                                                   // the scan starts again from the edge
    };
  }
  Object.assign(SplatTide, {tabs, PRESETS, numbers, createClock});
})();
