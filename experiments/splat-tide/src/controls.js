/* Splat Tide: its controls, presets and clocks, shared by the gallery page and the studio's layer. Lengths are in the scene's own unit
   (half a metre in the jungle; measured from the spread of the points in a file of your own). */
'use strict';
(() => {
  const pct = v => Math.round(v * 100) + '%', f2 = v => v.toFixed(2), x2 = v => v.toFixed(2) + '×', deg = v => Math.round(v) + '°', off = f => v => v ? f(v) : 'off', still = v => v ? x2(v) : 'still', num = v => String(Math.round(v)), metres = v => Math.round(v) + ' m', f1 = v => v.toFixed(1);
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
  /* BEADS: parts of the modern map made of points whatever Drawn as says (mappoints.js); MOV: there are points that can move */
  const PTS = {mode: 'points'}, BEADS = v => v.source === 'map' && [v.mptow, v.mpstr, v.mpsk > 0 ? v.mpskas : ''].some(k => k === 'points' || k === 'both'), MOV = v => v.mode === 'points' || BEADS(v), MOVS = k => v => MOV(v) && v[k] > 0, XRAY = v => v.mode === 'points' && v.ptlook === 'xray' || v.xcut !== 'off', XCUT = v => v.xcut !== 'off', WAKE = ['wakeglow', 'wakelift', 'wakeloose', 'wakeswell', 'wakebuzz', 'wakegone', 'wakecol'], SCAN = {scan: '>0'}, EACH = v => v.scan > 0 && v.scanway === 'each', LAS = {laser: '>0'}, HOT = {therm: '>0'}, OPEN = {shutter: '>0'}, PRI = {prism: '>0', prismkind: 'double'}, GLASS = {prism: '>0', prismkind: ['zoom', 'line', 'again', 'facets', 'swirl', 'ring', 'bubble']};

  /* o: { flash() (lasers now), mine() (a file of the person's own is shown), on(key) (that switch is on), gate('a' | 'b' | nothing) (an endless scene begins or ends here, or is worked out),
     coarse (a phone or tablet), sceneRows (rows for choosing and turning the scene), studio (adds See-through) } */
  function tabs(o) {
    const c = o.coarse, LAMPS = () => !!o.lamps && o.lamps(), CARS = () => !!o.drives && o.drives();
    return [
      {id: 'scene', name: 'Scene', groups: [
        {name: 'Place', open: true, rows: [
          ...(o.sceneRows || []),
          ...(o.warps ? [
            K('curl', 'Curl', -1, 1, .01, 1, v => v ? pct(v) : 'flat', 'How far the street bends up ahead of you and behind you. At 100% it goes all the way round and hangs upside down over your head. Below 0 it bends down instead, and falls away behind a horizon.', () => o.warps()),
            K('twist', 'Twist', -1, 1, .01, 0, v => v ? pct(v) : 'off', 'How much the street rolls over ahead of you, like a corridor that is being wrung. At 100% it has rolled once round after 48 metres. Below 0 it rolls the other way.', () => o.warps()),
            {...K('twisthigh', 'Rolls about', 0, 8, .1, 2, v => v.toFixed(1) + ' m', 'How high over the ground the line is that the street rolls about. At eye height it turns round you; higher up it swings.', () => o.warps() && o.has('twist')), neutral: false},
          ] : []),
          ...(o.curves ? [
            K('cityup', 'Curve up', -1, 1, .01, 0, v => v ? pct(v) : 'flat', 'How far the whole city bends up ahead of you and behind you. At 100% it closes into a ring and hangs upside down in the fog over your head. Below 0 it falls away in front of you, like a small planet.', () => o.curves()),
            K('cityside', 'Curve sideways', -1, 1, .01, 0, v => v ? pct(v) : 'straight', 'How much the avenue bends to one side as it goes on: above 0 to the right, below 0 to the left. Together with Curve up it climbs as it turns.', () => o.curves()),
            K('citytwist', 'Twist', -1, 1, .01, 0, v => v ? pct(v) : 'off', 'How much the city rolls over ahead of you, like a corridor that is being wrung. At 100% it has rolled once round after 2.4 km. Below 0 it rolls the other way.', () => o.curves()),
          ] : []),
          seg('mode', 'Drawn as', [['points', 'Points'], ['splats', 'Splats']], 'points', 'Points: millions of small dots, which can fly, rise and turn into tiles. Splats: the scene as it was captured, soft and solid.'),
          K('dens', 'Points', .1, c ? 2 : 8, .05, c ? .6 : 1, v => (v * SplatTide.POINTS / 1e6).toFixed(1) + 'M', 'How many points the scene is made of. More give a finer grain and fuller surfaces, but run slower; fewer are drawn a little larger. New ones take a moment to appear.', PTS),
          K('sdens', 'Density', .1, 1, .01, c ? .6 : 1, pct, 'How many of the splats are drawn. Fewer are drawn a little larger, and run faster.', {mode: 'splats'}),
          K('pt', 'Point size', .5, 4, .05, 1.9, x2, '', PTS),
          seg('ptlook', 'Points are', [['solid', 'Solid'], ['glow', 'Glow'], ['xray', 'X-ray']], 'solid', 'Solid: each point hides what is behind it. Glow: points are specks of light, and where many lie together it gets brighter. X-ray: you see through everything; walls and edges seen from the side show brightest.', PTS),
          K('ptop', 'Opacity', .02, 1, .01, 1, pct, 'Below 100% you see through the points to what lies behind them.', {mode: 'points', ptlook: 'solid'}),
          K('ptglow', 'Brightness', .05, 4, .05, 1, x2, '', {mode: 'points', ptlook: 'glow'}),
          K('pthalo', 'Halo', 1, 10, .1, 4, x2, 'How far the light of each point spreads round it.', {mode: 'points', ptlook: 'glow'}),
          K('ptthru', 'Shines through', 0, 1, .01, .8, off(pct), 'How much light from further back comes through what is in front.', {mode: 'points', ptlook: 'glow'}),
          K('ptdark', 'Dark behind', 0, 1, .01, .85, off(pct), 'Dims the sky and the haze, so the lights stand out. In a bright scene they would hardly show.', {mode: 'points', ptlook: 'glow'}),
          K('xpower', 'Strength', .05, 4, .05, 1, x2, 'More rays: thin things show too, thick ones burn out.', XRAY),
          K('xreach', 'Reaches', 2, 120, 1, 20, f1, 'How far the rays go. Short: only what is near you. Far: the whole place at once, layer over layer.', XRAY),
          K('xedge', 'Edges', 0, 1, .01, .8, off(pct), 'Surfaces you look along shine brighter than those you look straight at, so things show as outlines.', XRAY),
          seg('xcol', 'Colour', [['blue', 'Blue'], ['white', 'White'], ['scene', 'Its own']], 'blue', 'Its own: the scene\'s colours, or those of the waves.', XRAY),
          seg('xneg', 'Negative', [['off', 'Off'], ['on', 'On']], 'off', 'Dark on light.', XRAY),
          K('asm', 'Assembled', 0, 1, .01, 1, pct, 'Below 100% the points fly apart into dust. Move it, or press Assemble, to see the place put itself together.', PTS)]},
        {name: 'Endless', open: true, rows: [
          {...seg('endless', 'Goes on for ever', [['off', 'Off'], ['on', 'On']], 'off', 'The far end of a street joins its beginning, so you never reach the end. The walk follows the street and its corners. For a file of your own; the jungle\'s path is a loop already.', () => o.mine()), lfo: false},
          {type: 'buttons', when: () => o.mine() && o.on('endless') && !(o.flies && o.flies()), buttons: [{label: 'Begins here', onClick: () => o.gate('a')}, {label: 'Ends here', onClick: () => o.gate('b')}, {label: 'Find them for me', onClick: () => o.gate()}]},
          {type: 'note', when: () => o.mine() && o.on('endless') && !!(o.flies && o.flies()), text: 'This file brings the line to fly along, up and down included, and says where it begins again.'},
          {type: 'note', when: () => o.mine() && o.on('endless') && !(o.flies && o.flies()), text: 'The two places should look alike: the same width, with walls on the same sides. To set one yourself, stand in the middle of the way, look along it, and press the button.'},
          {k: 'gates', type: 'text', label: 'Gates', value: '', when: () => false}]},
        {name: 'Wet floor', open: true, rows: [
          K('wet', 'Wet', 0, 1, .01, 0, off(pct), 'The floor becomes one smooth, wet surface instead of points, and mirrors everything over it. In the jungle water stands in the low places of the path (drawn as Points only).', () => !(o.dry && o.dry())),
          K('puddles', 'Puddles', 0, 1, .01, .6, off(pct), 'How much of the ground lies under water. In between it is only damp, and mirrors less clearly.', {wet: '>0'}),
          K('wetshine', 'Reflection', 0, 3, .05, 1, off(x2), '', {wet: '>0'}),
          K('wetstreak', 'Streaks', 0, 1, .01, .6, off(pct), 'How far the damp ground draws lights out toward you.', {wet: '>0'}),
          K('wetdark', 'Darkens', 0, 1, .01, .8, off(pct), 'The floor sinks into black, until only the lights are left in it.', {wet: '>0'}),
          seg('wetmode', 'Water', [['still', 'Stands'], ['flow', 'Flows']], 'still', 'Stands: puddles between damp ground. Flows: a sheet of water runs over the whole floor.', () => o.has('wet') && !(o.road && o.road())),
          K('waves', 'Waves', 0, 3, .05, 1, x2, 'How high the water ripples as it runs.', {wet: '>0', wetmode: 'flow'}),
          K('flowsp', 'Flow speed', 0, 4, .05, 1, still, '', {wet: '>0', wetmode: 'flow'}),
          K('flowdir', 'Flow direction', 0, 360, 5, 180, deg, '0°: away from where you start. 180°: toward you.', {wet: '>0', wetmode: 'flow'}),
          K('rain', 'Raindrops', 0, 1, .01, .35, off(pct), 'Rings where drops fall. How many of them.', {wet: '>0'}),
          K('rainsize', 'Ring size', .3, 4, .05, 1, x2, '', {wet: '>0', rain: '>0'}),
          K('water', 'Water level', -.5, 3, .01, 0, v => v ? f2(v) : 'ground', 'Raise it to flood the place.', () => o.has('wet') && !(o.road && o.road()))]},
        {name: 'Tiles', open: true, rows: [
          K('mosaic', 'Amount', 0, 1, .01, .7, off(pct), 'The place slips out of focus: points swell into flat squares that come loose and hang in the air.', PTS),
          K('tile', 'Size', .2, 4, .05, 1, x2, '', {mode: 'points', mosaic: '>0'}), K('tilevar', 'Variety', 0, 1, .01, .7, pct, 'All alike, or small chips and a few huge ones.', {mode: 'points', mosaic: '>0'}),
          K('tilefloat', 'Float', 0, 4, .05, 1, off(x2), 'How far they come toward you.', {mode: 'points', mosaic: '>0'}), K('tilesp', 'Speed', 0, 4, .05, 1, still, '', {mode: 'points', mosaic: '>0'}),
          K('edge', 'Dissolve at edges', 0, 1, .01, .6, off(pct), 'The scene only holds together where you look.', PTS)]},
        {name: 'Network', open: true, rows: [
          {...K('nodes', 'Marks', 0, 20000, 10, c ? 350 : 600, off(num), 'Points picked out and joined up. They shine more where a wave passes.'), lfo: false},
          K('netgain', 'Brightness', 0, 3, .01, 1.2, off(x2)),
          {...K('partners', 'Links each', 1, 6, 1, 3, num), lfo: false}, {...K('nreach', 'Longest link', .5, 20, .5, 5, f1), lfo: false},
          K('linew', 'Line width', .5, 5, .1, 1.6, v => f1(v) + ' px'), K('netpulse', 'Front flash', 0, 4, .05, 1.5, off(x2), 'Links flare as a wave front crosses them.'), K('netsignal', 'Signals', 0, 2, .01, .6, off(x2), 'Packets of light running along the links.')]},
        {name: 'Background', open: true, rows: [
          ...(o.studio ? [seg('see', 'Ground', [['colour', 'Filled'], ['clear', 'See-through']], 'colour', 'See-through: only the scene is drawn, so the layers under it show between the points.')] : []),
          {...seg('sky', 'Sky', [['scene', 'The scene\'s'], ['colour', 'Its colour']], 'scene', 'The scene\'s own sky behind everything, or a colour you choose.')},
          {type: 'color', colors: [{k: 'c_bg', label: 'Background', value: '#050608'}]},
          K('fog', 'Fog', 0, .05, .001, .006, off(v => (v * 1000).toFixed(0)), 'Distance fades into the background.', v => !(v.away > 0)),
          sub('Distance haze'),
          K('away', 'Amount', 0, 1, .01, 0, off(pct), 'What is far away fades into one colour, and that colour lies behind everything, in place of the sky and the fog. Lights stay visible farther than walls. A file can bring its own settings for this.'),
          {type: 'color', colors: [{k: 'c_away', label: 'Haze colour', value: '#2d3c4e'}]},
          K('awayfrom', 'Starts at', 0, 1000, 5, 70, metres, 'Nearer than this everything keeps its own colours.', {away: '>0'}),
          K('awaylen', 'Over', 1, 2000, 1, 380, metres, 'How gradually it thickens: this far behind the start about two thirds of a wall has gone.', {away: '>0'})]},
      ]},
      {id: 'waves', name: 'Colour', groups: [
        {name: 'Palette', open: true, rows: [
          {type: 'color', colors: PALS[0].colors.map((v, i) => ({k: 'c' + (i + 1), label: 'Colour ' + (i + 1), value: v})), palette: {loop: true, presets: PALS}},
          K('color', 'Wave colour', 0, 1, .01, 1, off(pct), 'How far the waves replace the scene\'s own colours. 0: the scene as it is.'),
          K('contrast', 'Contrast', .7, 2, .01, 1.25, x2)]},
        {name: 'Waves', open: true, rows: [
          K('len', 'Length', 1, 30, .5, 14, f1, 'The width of one band of colour.'),
          K('speed', 'Speed', 0, 1.5, .01, .3, still, 'How fast the bands roll away from you.'),
          K('soft', 'Soft edge', .02, 1, .01, .45, pct, 'A hard line between two colours, or a slow blend.'),
          K('lag', 'Climbs', -2, 3, .05, .5, f2, 'How much later a wave reaches the treetops than the ground.'),
          K('reach', 'Reach', 10, 150, 1, 45, num, 'Beyond this the bands grow wider, so the distance settles into one colour.'),
          K('glow', 'Front glow', 0, 2, .01, .4, off(pct), 'Light on the moving edge between two colours.')]},
      ]},
      {id: 'move', name: 'Motion', groups: [
        {name: 'X-ray cuts', open: true, rows: [
          {k: 'xcut', type: 'chips', label: 'X-ray cuts in', options: [['off', 'Off'], ['random', 'At random'], ['bar', 'Each bar'], ['beat', 'Each beat'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat']], value: 'off', tip: 'For a moment you see through everything, then the place is back. The hits come from the sound. How the X-ray itself looks (Strength, Edges, Colour, Negative) is set under Scene.'},
          K('xevery', 'About every', .5, 20, .5, 4, v => v.toFixed(1) + ' s', 'It comes once in each stretch this long, never at the same moment of it.', {xcut: 'random'}),
          K('xlen', 'Lasts', .05, 3, .05, .6, v => v.toFixed(2) + ' s', '', XCUT),
          K('xstut', 'Stutter', 0, 1, .01, .6, off(pct), 'It drops out and comes back in quick, uneven steps. Off: one clean cut.', XCUT),
          seg('xwhere', 'Where', [['all', 'Whole picture'], ['parts', 'Parts'], ['mix', 'Both']], 'mix', 'Parts: only torn bands and blocks of the picture turn to X-ray.', XCUT),
          K('xpart', 'How much of it', .05, .95, .01, .45, pct, 'How much of the picture the torn parts cover.', v => v.xcut !== 'off' && v.xwhere !== 'all'),
          {type: 'buttons', buttons: [{label: 'X-ray now', onClick: () => o.xray && o.xray()}]}]},
        {name: 'Neon', open: true, rows: [
          K('neon', 'Flickering', 0, 1, .01, .35, off(pct), 'How many of the signs, tubes and lamps flicker, each in its own way: a loose contact, one that is nearly dead, one that switches on and off, one that is tired. The light they cast on walls, street and haze goes with them.', LAMPS),
          K('neonoften', 'Restless', 0, 1, .01, .5, pct, 'How often a loose contact fails.', () => LAMPS() && o.has('neon')),
          K('neondeep', 'Goes down', 0, 1, .01, .92, off(pct), '100%: all the way to dark.', LAMPS),
          K('neonsp', 'Speed', 0, 3, .05, 1, still, '', () => LAMPS() && o.has('neon')),
          {type: 'buttons', when: LAMPS, buttons: [{label: 'Power dips now', onClick: () => o.dip && o.dip()}]}]},
        {name: 'Traffic', open: true, rows: [
          K('cardens', 'Density', 0, 4, .05, 1, v => v ? Math.round(v * 100) + '%' : 'none', 'How many cars there are. At 400% every lane is full.', CARS),
          K('carair', 'In the air', 0, 3, .05, 1, v => v ? Math.round(v * 100) + '%' : 'none', 'How many of them fly.', () => CARS() && o.skies()),
          K('carsp', 'Speed', 0, 3, .05, 1, still, 'How fast the traffic drives. At 100% you overtake the slow lane on the right and the others leave you behind.', CARS),
          K('carglow', 'Glow', 0, 3, .05, 1, off(x2), 'How brightly the bars burn: the light around them, on the road and in the haze.', CARS),
          {type: 'color', when: CARS, colors: [{k: 'c_car', label: 'Colour', value: '#ff1c12'}]},
          {type: 'color', when: () => CARS() && o.skies(), colors: [{k: 'c_car2', label: 'Coming toward you', value: '#ffdcae'}]},
          sub('Trail', CARS),
          K('cartrail', 'Length', 0, 200, 5, 60, off(metres), 'How far behind each car its trail of points reaches before it has faded.', CARS),
          K('cardust', 'Points', .1, 3, .05, 1, x2, 'How many points a trail is made of.', () => CARS() && o.has('cartrail')),
          K('carsize', 'Point size', .3, 3, .05, 1, x2, '', () => CARS() && o.has('cartrail')),
          K('carwind', 'Swirl', 0, 3, .05, 1, off(x2), 'How far the points are whirled up behind a car, as leaves and dust are. Off: they hang in one straight band.', () => CARS() && o.has('cartrail'))]},
        {name: 'Drift and rise', open: true, rows: [
          K('drift', 'Drift', 0, 3, .05, .5, off(x2), 'A slow sway, as if the surfaces breathe.', MOV),
          K('rise', 'Rise', 0, 1, .01, .12, off(pct), 'The share of points floating up like embers. They always come back.', MOV),
          K('riseh', 'Rise height', .2, 12, .1, 1.5, f1, '', MOVS('rise')),
          K('risesp', 'Rise speed', .1, 3, .05, 1, x2, '', MOVS('rise')),
          K('riseglow', 'Rise glow', 0, 4, .05, 1, off(x2), 'Rising points light up.', MOVS('rise'))]},
        {name: 'Shimmer', open: true, rows: [
          K('shimmer', 'Distance', 0, 3, .05, .6, off(x2), 'How far points are kicked loose from their surface before they settle again.', MOV),
          seg('shimwhen', 'Where', [['front', 'Wave fronts'], ['all', 'Everywhere'], ['patches', 'Patches']], 'front', 'Wave fronts: as the edge between two colours passes. Everywhere: every point in its own time. Patches: areas that wander through the scene.', MOV),
          K('shimw', 'Width', .1, 4, .05, 1, x2, 'How broad the strip round a wave front is that shimmers. It also grows with Soft edge.', v => MOV(v) && v.shimwhen === 'front'),
          K('shimshare', 'Share of points', .02, 1, .01, 1, pct, 'All of them, or only a few loose ones.', MOV),
          K('shimup', 'Upward', 0, 1, .01, 0, pct, '0%: out in every direction. 100%: straight up.', MOV),
          K('shimbuzz', 'Tremble', 0, 2, .01, 0, off(pct), 'Loose points quiver instead of gliding out and back.', MOV),
          K('shimglow', 'Sparkle', 0, 3, .05, 0, off(x2), 'Shimmering points twinkle, each at its own moment. Works with Distance off too.', MOV),
          K('shimswell', 'Swell', 0, 4, .05, 1, off(x2), 'Loose points grow.', MOV),
          K('shimsp', 'Speed', 0, 4, .05, 1, still, 'The pace of Tremble, Sparkle, Everywhere and Patches.', MOV)]},
        {name: 'Wind', open: true, rows: [
          K('wind', 'Strength', 0, 12, .1, 2, off(f1), 'Carries rising points along. Needs some Rise.', MOV),
          K('winddir', 'Direction', 0, 360, 5, 40, deg, '', MOV),
          K('gust', 'Gusts', 0, 1, .01, .5, off(pct), 'Fronts of wind that tear points off what they cross. They thin out as they are carried away, and are born again where they came from.', MOV),
          K('gustfar', 'Carried', .1, 4, .05, 1, x2, 'How far a gust takes them before they are gone.', MOVS('gust')),
          K('gustsp', 'Gust speed', 0, 3, .05, 1, still, '', MOVS('gust'))]},
        {name: 'Falling', open: true, rows: [
          K('fall', 'Falls at', 0, 4, .05, .7, v => v ? v.toFixed(2) + ' m/s' : 'still', 'How fast petals or leaves come down. Still: they hang in the air.', () => !!o.falls && o.falls()),
          K('fallsway', 'Sways', 0, 4, .05, 1, off(x2), 'How far they swing from side to side on the way.', () => !!o.falls && o.falls()),
          K('fallwind', 'Wind', -4, 4, .05, .25, v => v ? v.toFixed(2) + ' m/s' : 'none', 'Carries them across the street: to the right, or to the left.', () => !!o.falls && o.falls())]},
        {name: 'Blowing sand', open: true, rows: [
          K('blow', 'Amount', 0, 1, .01, .7, off(pct), 'Sand that the wind takes off the crests.', () => !!o.blows && o.blows()),
          K('blowsp', 'Wind', 0, 30, .5, 9, v => v ? v.toFixed(1) + ' m/s' : 'still', 'How fast it is carried off.', () => !!o.blows && o.blows())]},
        {name: 'Pointer', open: true, rows: [
          K('ptr', 'Push', -3, 3, .05, 1, off(f2), 'Right of the middle pushes the scene apart, left pulls it in.'),
          K('ptrtwist', 'Twist', -6, 6, .1, 0, off(f1), 'Turns the scene round the pointer, like water going down a drain.'),
          K('ptrloose', 'Loosen', 0, 1, .01, 0, off(pct), 'The place comes apart into dust and tiles under the pointer.', MOV),
          K('ptrcol', 'Colours', -1, 1, .01, 0, off(pct), 'Right: the scene\'s own colours show under the pointer. Left: the waves only show there.'),
          K('ptrlamp', 'Torch', 0, 4, .05, 0, off(x2), 'A beam of light that follows the pointer. Turn Scene light down to see more of it.'),
          K('ptrring', 'Ripple on click', 0, 3, .05, 0, off(x2), 'A click sends a wave of light through the ground from what you clicked. While this is on, a double click no longer takes you back to the path.'),
          K('ptrr', 'Size', .3, 5, .05, 1.5, f2, 'How large an area round the pointer feels it.'),
          K('ptrlag', 'Trails behind', 0, 3, .05, 0, off(v => v.toFixed(1) + ' s'), 'The effect follows the pointer slowly, as if through water.', {ptrat: 'pointer'}),
          seg('ptrat', 'Where', [['pointer', 'At the pointer'], ['place', 'A fixed place']], 'pointer', 'A fixed place can be moved with an LFO.'),
          K('ptrx', 'Across', -1, 1, .01, 0, f2, '', {ptrat: 'place'}), K('ptry', 'Up', -1, 1, .01, 0, f2, '', {ptrat: 'place'})]},
      ]},
      {id: 'light', name: 'Light', groups: [
        {name: 'Lights', open: true, rows: [
          K('lights', 'How many', 0, 6, 1, 4, off(num), 'Small lights wandering near you, in the waves\' colours.'),
          K('light', 'Brightness', 0, 4, .05, 2.5, x2, '', {lights: '>0'}),
          K('ambient', 'Scene light', 0, 1, .01, .45, pct, 'The light left on everything while lights or the headlamp are on.'),
          K('haze', 'Haze', 0, 3, .05, 1, off(x2), 'Air that glows round the lights.', {lights: '>0'}),
          K('lrange', 'Reach', 1, 30, .5, 7, f1),
          K('lightsp', 'Speed', 0, 3, .05, 1, still, '', {lights: '>0'}),
          K('head', 'Headlamp', 0, 3, .05, .5, off(x2), 'A light from where you stand.')]},
        {name: 'Sun', open: true, rows: [
          K('sunh', 'Height', 1, 75, .5, 11, v => (+v.toFixed(1)) + '°', 'How high the sun stands. Low: long shadows and red light. High: short ones, white light and a blue sky.', () => !!o.sunmoves && o.sunmoves()),
          K('sunpow', 'Strength', 0, 3, .05, 1, off(x2), 'How strong the sunlight is. Less leaves the soft light of the sky, more makes the lit sides glare against the shadows.', () => !!o.sunmoves && o.sunmoves()),
          K('sunglare', 'Glare', 0, 3, .05, 1, off(x2), 'The sun itself, with its rays. It flickers as you walk and stems pass before it.', () => !!o.sun && o.sun()),
          K('backlit', 'Light through leaves', 0, 1, .01, 1, off(pct), 'Leaves glow when you look toward the sun, and are darker when you look away from it.', () => !!o.sun && o.sun() && !(o.blows && o.blows()))]},
        {name: 'Air', open: true, rows: [
          K('air', 'Haze', 0, 4, .05, 1, off(x2), 'Mist in the air of the place, lit by its own lamps or its sun, and shaded by what stands in their way.', () => !!o.air && o.air()),
          K('airneon', 'Neon in the haze', 0, 3, .05, 1, off(x2), 'How brightly each sign, tube and lamp lights up the haze around it.', () => !!o.shines && o.shines()), K('airglow', 'Its reach', .3, 2.5, .05, 1, x2, 'How far that light carries.', () => !!o.shines && o.shines() && o.has('airneon')),
          K('airpatch', 'Patchiness', 0, 1, .01, .6, off(pct), 'How unevenly it hangs.', () => !!o.air && o.air()), K('airdrift', 'Drift', 0, 4, .05, 1, still, 'How fast it moves.', () => !!o.air && o.air()),
          seg('aircol', 'Haze colour', [['own', 'Its own'], ['pick', 'Pick one']], 'own', 'Its own: the colour of the light in it. Over open land the sky low down and the hills far off take the colour as well.', () => !!o.air && o.air()),
          {type: 'color', when: v => v.aircol === 'pick' && !!o.air && o.air(), colors: [{k: 'c_air', label: 'Haze', value: '#e08a5a'}]}]},
        {name: 'Scan', open: true, rows: [
          K('scan', 'Brightness', 0, 3, .05, 1, off(x2), 'A thin sheet of light sweeping through the scene.'),
          {type: 'color', when: SCAN, colors: [{k: 'c_scan', label: 'Scan', value: '#b3f2ff'}]},
          K('scansp', 'Speed', .05, 3, .05, 1, x2, '1× crosses its whole way in six seconds, or climbs a building of usual height in about four. With a long Reach it moves faster, so turn this down.', SCAN), K('scanw', 'Width', .05, 3, .05, .4, f2, '', {scan: '>0'}),
          {k: 'scanway', type: 'chips', label: 'Direction', options: [['up', 'Up'], ['down', 'Down'], ['right', 'Left to right'], ['left', 'Right to left'], ['away', 'Away from you'], ['near', 'Toward you'], ['out', 'Rings out'], ['in', 'Rings in'], ['round', 'Round you'], ['each', 'Up each building'], ['own', 'Your own']], value: 'own', tip: 'Away and Toward: a wall of light along the way ahead. Rings: circles on the ground, with you in the middle. Round you: turns like radar. Up each building: every building has a scan of its own that climbs it from the street to the roof. In a scene without a city it climbs whatever stands tall there. Your own: set with Tilt and Turn.', when: {scan: '>0'}},
          {k: 'risewhen', type: 'chips', label: 'They set out', options: [['own', 'On their own'], ['beat', 'On beats'], ['bar', 'On bars'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat'], ['press', 'Only when pressed']], value: 'own', tip: 'When the scans start up the buildings. On beats and On bars: each building waits for a beat of its own. The hits come from the sound: each sends some of the buildings that are at rest. Scan (L) sends them all, shortly after one another.', when: EACH},
          K('risemany', 'Buildings at a time', .02, 1, .01, .9, pct, 'How many of the buildings have a scan on them at once, or set out on each hit. 100%: every building all the time.', v => EACH(v) && v.risewhen !== 'press'),
          K('riselines', 'Lines on each', 1, 12, 1, 1, v => String(Math.round(v)), 'How many lines climb a building one behind the other. More of them fill tall towers that you see only a part of, as from the road.', EACH),
          K('risevar', 'Speeds differ', 0, 1, .01, .5, off(pct), 'Off: all climb equally fast. 100%: the quickest are sixteen times as fast as the slowest.', EACH),
          K('scantilt', 'Tilt', 0, 90, 1, 90, deg, '90°: climbs from the ground up. 0°: sweeps sideways.', {scan: '>0', scanway: 'own'}),
          K('scanturn', 'Turn', 0, 360, 5, 0, deg, 'Which way it sweeps when it is tilted.', v => v.scan > 0 && v.scanway === 'own' && v.scantilt < 90),
          seg('scanmove', 'Then', [['loop', 'Starts again'], ['back', 'Comes back']], 'loop', '', v => v.scan > 0 && v.scanway !== 'round' && v.scanway !== 'each'),
          K('scanreach', 'Reach', .1, 20, .1, 1, x2, 'How far it travels before it starts again. 1× is about 36 units along the way, 20× crosses even very large scenes.', v => v.scan > 0 && v.scanway !== 'round' && v.scanway !== 'each'), K('scanfade', 'Fades out', 0, 1, .01, .4, off(pct), 'Over how much of its way it fades away, before it starts again.', v => v.scan > 0 && v.scanway !== 'round' && v.scanway !== 'each'), K('scandim', 'Darken the rest', 0, 1, .01, .2, off(pct), '', SCAN),
          seg('scandark', 'Dark', [['always', 'Always'], ['near', 'As it comes']], 'always', 'Always: everything but the scan stays dark. As it comes: a place darkens while the scan is on its way there, and turns light again once it has passed.', v => v.scan > 0 && v.scandim > 0),
          K('scanahead', 'Darkens before', .1, 10, .1, 2.5, v => v.toFixed(1) + ' s', 'How long before the scan arrives a place starts to darken. It is fully dark well before the scan gets there.', v => v.scan > 0 && v.scandim > 0 && v.scandark === 'near'),
          K('scanafter', 'Recovers after', .1, 10, .1, 2.5, v => v.toFixed(1) + ' s', 'How long after the scan has passed it takes to be as light as before. It stays fully dark for the first third.', v => v.scan > 0 && v.scandim > 0 && v.scandark === 'near'),
          sub('In its wake', SCAN),
          K('wakelen', 'Lasts', .2, 15, .1, 2.5, v => v.toFixed(1) + ' s', 'How long a place takes to settle again after the scan has passed.', v => v.scan > 0 && WAKE.some(k => v[k] > 0)),
          K('wakeglow', 'Glow', 0, 4, .05, 0, off(x2), 'What it has passed shines on for a while.', SCAN),
          {type: 'color', when: {scan: '>0', wakeglow: '>0'}, colors: [{k: 'c_wake', label: 'Glow', value: '#ff8a4c'}]},
          K('wakelift', 'Lift', 0, 12, .05, 0, off(f1), 'Everything it passes rises off its place and comes down again. The number is how high.', SCAN),
          K('wakeloose', 'Comes apart', 0, 4, .05, 0, off(x2), 'The place falls to dust behind the scan, then puts itself together again.', SCAN),
          K('wakeswell', 'Swell', 0, 5, .05, 0, off(x2), 'Points or splats grow, then shrink back.', SCAN),
          K('wakebuzz', 'Tremble', 0, 4, .05, 0, off(x2), 'Things shake as if struck.', SCAN),
          K('wakegone', 'Wiped away', 0, 1, .01, 0, off(pct), 'This share of what it passes is gone, and comes back bit by bit.', SCAN),
          K('wakecol', 'Wave colours', 0, 1, .01, 0, off(pct), 'The colours of the waves show behind the scan, also where they are turned off.', SCAN)]},
        {name: 'Lasers', open: true, rows: [
          K('laser', 'Brightness', 0, 4, .05, 0, off(x2), 'Beams of light that flash up ahead of you and fade. Each lights the walls, the ground and the air round it. Fast flashing can be uncomfortable, and can trigger seizures in people with photosensitive epilepsy.'),
          {type: 'buttons', when: LAS, buttons: [{label: 'Flash now', onClick: () => o.flash()}]},
          {k: 'lason', type: 'chips', label: 'They come', options: [['auto', 'On their own'], ['bar', 'Each bar'], ['beat', 'Each beat'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat'], ['press', 'Only when pressed']], value: 'auto', tip: 'The hits come from the sound.', when: LAS},
          K('lasrate', 'Flashes a second', .1, 8, .1, 1.5, f1, '', {laser: '>0', lason: 'auto'}),
          {...K('lasburst', 'At a time', 1, 6, 1, 2, num, '', v => v.laser > 0 && v.lason !== 'auto'), lfo: false},
          K('laslen', 'A flash lasts', .1, 4, .05, .9, v => v.toFixed(2) + ' s', '', LAS),
          K('laswidth', 'Width', .3, 6, .05, 1, x2, '', LAS),
          K('lasreach', 'Lights up', .5, 20, .1, 7, f1, 'How far from a beam things still catch its light.', LAS),
          K('lashaze', 'Haze', 0, 4, .05, 1, off(x2), 'How much the air round a beam lights up.', LAS),
          K('laslean', 'Lean', 0, 90, 1, 0, deg, '0°: upright. In between each leans its own way. 90°: flat, across the scene.', LAS),
          K('lasfar', 'How far ahead', 5, 80, 1, 28, num, '', LAS), K('lasspread', 'Side to side', 0, 20, .5, 6, f1, 'On an endless street they stay between the walls.', LAS),
          seg('lascol', 'Colour', [['waves', 'The palette'], ['own', 'Its own']], 'waves', '', LAS),
          {type: 'color', when: {laser: '>0', lascol: 'own'}, colors: [{k: 'c_laser', label: 'Laser', value: '#ff3a1f'}]}]},
      ]},
      {id: 'view', name: 'Camera', groups: [
        ...(o.camRows ? [{name: 'Camera path', open: true, rows: o.camRows}] : []),
        {name: 'Walk', open: true, rows: [
          K('glide', 'Walks at', 0, 3, .05, 1, still, 'The jungle\'s path is a loop, so the walk never ends. In a file of your own you circle slowly, or follow the street if it goes on for ever.'),
          ...(o.studio ? [] : [{...K('holdspd', 'Speed when held', .1, 4, .05, 1, x2, 'How fast you walk while you hold the picture. It starts gently and doubles over the first three seconds.'), lfo: false},
            {...K('steer', 'Turns to the pointer', 0, 3, .05, 1, off(x2), 'While you hold, the camera turns toward where the pointer is, faster the farther it is from the middle. Off: drag to turn while you walk.'), lfo: false}]),
          K('at', 'Place along the walk', 0, 1, .001, 0, pct, 'Moves you along by hand: 0 to 100% is once round.'),
          K('tipping', 'Tips over in', .4, 14, .1, 3.5, v => v.toFixed(1) + ' m', 'Where the street goes up a wall or down over an edge, your view tips until that is your floor. This is how many metres of walking it takes. Short: all at once at the corner. Long: slowly, from well before it.', () => !!o.bends && o.bends()),
          K('bank', 'Leans into turns', 0, 60, 1, 0, off(deg), 'The picture tips over in the bends of the way, like a plane in a turn: this far in a tight one.'),
          K('roll', 'Constant roll', -90, 90, .5, 0, off(v => v + '°/s'), 'The camera keeps rolling round the way it looks: to its right above 0, to its left below. 6 is once round in a minute, 90 in four seconds. Off: it turns back level.'),
          K('tip', 'Follows the slope', 0, 2, .05, 0, off(pct), 'The view tips up where the way climbs and down where it falls. 100%: exactly as steep as the ground; more exaggerates it.', () => !!o.slopes && o.slopes()),
          K('sway', 'Looks about', 0, 3, .05, 1, off(x2)),
          K('yaw', 'Look sideways', -180, 180, 1, 0, deg), K('pitch', 'Look up or down', -70, 70, 1, 0, deg), K('up', 'Higher', -3, 24, .05, 0, f2), K('fwd', 'Forward', -30, 30, .1, 0, f1), K('aside', 'Aside', -8, 8, .05, 0, f2, 'A step to the left or right of the way, on a street or line that goes on for ever.', () => !!o.flies && o.flies())]},
        {name: 'Focus', open: true, rows: [
          K('focus', 'Focus distance', 1, 80, .1, 14, f1, 'How far away the picture is sharp. Small numbers are right in front of you; past about 40 it is all distance. Needs some blur below.'),
          K('aperture', 'Blur out of focus', 0, .3, .005, .04, off(v => (v * 100).toFixed(1)), 'How soft everything nearer and farther gets. 0: all sharp.')]},
        {name: 'Lens', open: true, rows: [
          K('fov', 'Field of view', 20, 110, 1, 58, deg),
          K('breath', 'Breathing', 0, 3, .05, 1, off(x2), 'The view drifts slowly in and out.'), K('bend', 'Bulge', 0, 1, .01, .3, off(pct), 'The middle of the picture bulges toward you.')]},
        {name: 'Splitter lens', open: true, rows: [
          K('prism', 'Splitter', 0, 1, .01, 0, off(pct), 'A cut glass filter held in front of the lens. Choose the glass below.'),
          {k: 'prismkind', type: 'chips', label: 'Glass', options: [['double', 'Double'], ['zoom', 'Zoom'], ['line', 'Streaks'], ['again', 'Repeats'], ['facets', 'Cut glass'], ['swirl', 'Swirl'], ['ring', 'Soft rainbow'], ['bubble', 'Bubble']], value: 'double', tip: 'Double: a second, softer picture over the first. The others keep the middle clear. Zoom: the edges are pulled out of the middle. Streaks: light drawn out along a line. Repeats: the picture again and again beside itself. Cut glass: hard-edged pieces, each showing a part further in. Swirl: the edges turn round the middle. Soft rainbow: lights open into discs of split colour. Bubble: everything bows round the middle and crowds together at the rim.', when: {prism: '>0'}},
          K('prismbend', 'Bend', 0, 3, .01, 1, pct, 'How far the glass shifts what you see. 100% is how this glass is meant to look.', {prism: '>0', prismkind: ['zoom', 'line', 'again', 'facets', 'ring', 'bubble']}),
          K('prismswirl', 'Turns by', -360, 360, 1, 130, deg, 'How far the edges are wound round the middle.', {prism: '>0', prismkind: 'swirl'}),
          K('prismblur', 'Smear', 0, 3, .01, 1, off(pct), 'How long the light is drawn out.', {prism: '>0', prismkind: ['zoom', 'line', 'again', 'facets', 'swirl', 'bubble']}),
          K('prismfocus', 'Out of focus', 0, 4, .01, 1, off(pct), 'How soft everything outside the clear middle gets. Lights open into discs.', {prism: '>0', prismkind: ['zoom', 'line', 'again', 'swirl', 'ring', 'bubble']}),
          K('prismrib', 'Uneven glass', 0, 1, .01, .5, off(pct), 'Real glass is never even: some lines are drawn out further than others, which leaves fine hairs in the streaks.', {prism: '>0', prismkind: ['zoom', 'line', 'again', 'swirl', 'ring', 'bubble']}),
          K('prismclear', 'Clear middle', 0, 1, .01, .3, off(pct), 'How much of the middle the glass leaves alone.', GLASS),
          K('prismedge', 'Edge of the middle', 0, 4, .01, 1, pct, 'From a hard line to a slow change.', GLASS),
          seg('prismshape', 'Shape of the middle', [['own', 'Its own'], ['round', 'Round'], ['square', 'Box'], ['along', 'Strip'], ['across', 'Across']], 'own', 'Its own: what suits the glass. Strip: a clear strip along the direction. Across: a clear strip the other way.', {prism: '>0', prismkind: ['zoom', 'line', 'again', 'swirl', 'ring', 'bubble']}),
          {...K('prismn2', 'Sides', 3, 12, 1, 4, num, 'How many sides the clear middle has, with a facet on each.', {prism: '>0', prismkind: 'facets'}), lfo: false},
          {...K('prismrep', 'Repeats', 1, 6, 1, 1, num, 'How many lie to each side.', {prism: '>0', prismkind: 'again'}), lfo: false},
          K('prismn', 'Copies', 1, 6, 1, 1, num, 'One double, or several set round the picture, as with a faceted filter.', PRI),
          K('prismoff', 'Apart', 0, .6, .005, .12, pct, 'How far the double is shifted, as a share of the picture\'s height.', PRI),
          K('prismdir', 'Direction', 0, 360, 1, 20, deg, '0°: to the right, 90°: up.', {prism: '>0', prismkind: ['double', 'line', 'again', 'facets', 'ring']}),
          K('prismsoft', 'Softness', 0, 80, 1, 6, v => v ? num(v) + ' px' : 'off', 'How soft the double is. The first picture stays sharp.', PRI),
          K('prismfringe', 'Colour fringe', 0, 4, .05, 1, off(x2), 'The glass bends each colour a little differently, so edges and streaks break into a rainbow.', {prism: '>0'}),
          K('prismturn', 'Twist', -45, 45, .5, 0, deg, 'The double is also turned a little.', PRI),
          K('prismsize', 'Size of the double', .6, 1.8, .01, 1.04, pct, '', PRI),
          seg('prismwhere', 'Covers', [['all', 'Everything'], ['side', 'One side'], ['edges', 'The edges']], 'all', 'One side: the glass covers only the side the double is shifted to. The edges: the middle stays clear.', PRI),
          K('prismmove', 'Hand held', 0, 3, .05, .5, off(x2), 'The glass is never quite still, so what it shows sways.', {prism: '>0'}),
          K('prismx', 'Middle across', -1, 1, .01, 0, pct, 'Where the clear middle lies.', GLASS), K('prismy', 'Middle up', -1, 1, .01, 0, pct, '', GLASS)]},
      ]},
      {id: 'effects', name: 'Effects', groups: [
        {name: 'Glow', open: true, rows: [
          K('bloom', 'Bloom', 0, 2, .01, .5, off(pct), 'Bright parts glow. A bright scene glows less.'), K('glowwide', 'Wide glow', 0, 2, .01, 0, off(pct), 'A second, much wider and softer glow, in the colour of the light: neon in damp air.', {bloom: '>0'}),
          K('hal', 'Halation', 0, 2, .01, .5, off(pct), 'Film\'s red-orange glow round bright lights.'),
          K('streak', 'Streaks', 0, 2, .01, .5, off(pct), 'Bright parts stretch sideways into blue lines, as in a cinema lens.')]},
        {name: 'Slow shutter', open: true, rows: [
          K('shutter', 'Shutter open', 0, 8, .05, 0, v => v ? v.toFixed(2) + ' s' : 'off', 'As with a camera whose shutter stays open: everything that moves in that time is drawn out, lights leave lines, and what stands still stays sharp.'),
          seg('shutway', 'Pictures', [['flow', 'Flowing'], ['shots', 'Shot by shot'], ['build', 'Filling up']], 'flow', 'Flowing: the picture always holds the last moments, the older the fainter. Shot by shot: one finished photo after another, each for as long as the shutter is open. Filling up: you watch each photo fill with light, then the next one starts.', OPEN),
          K('shutlight', 'Light trails', 0, 1, .01, .6, off(pct), 'How strongly bright things burn themselves in as they pass. Off: they are mixed in evenly with the rest and nearly vanish.', OPEN),
          K('shutflash', 'Flash', 0, 1, .01, 0, off(pct), 'A flash as the shutter closes: this much of the picture of right now lies sharp over the smear.', OPEN),
          K('shutgain', 'Exposure', .25, 4, .05, 1, x2, 'Brighter or darker, as a photo that got more or less light.', OPEN),
          sub('While it is open', OPEN),
          K('shuthand', 'Unsteady hand', 0, 6, .05, 0, off(x2), 'The camera wavers, so every light scribbles.', OPEN),
          K('shutzoom', 'Zoom', -2, 2, .02, 0, v => v ? pct(v) : 'off', 'The lens zooms in (right) or out (left) during each picture: everything streaks out of the middle.', OPEN),
          K('shutturn', 'Turn', -180, 180, 1, 0, v => v ? deg(v) : 'off', 'The camera turns round the middle of the picture during each picture.', OPEN)]},
        {name: 'Trails', open: true, rows: [
          K('trail', 'Trails', 0, .97, .01, .6, off(pct), 'Bright parts leave a fading trace.'),
          K('echo', 'Depth echo', 0, 1, .01, .4, off(pct), 'The distance lags a moment behind what is near.', PTS)]},
        {name: 'Break up', open: true, rows: [
          K('mosh', 'Datamosh', 0, 1, .01, .5, off(pct), 'Blocks of the last picture are dragged along instead of being redrawn. How long they last.'),
          seg('moshwhen', 'When', [['move', 'While you move'], ['always', 'Always'], ['hit', 'On a hit']], 'move', 'While you move: the faster the camera, the longer blocks last. On a hit: with the Datamosh now button, or a trigger (sound, beat) set to Datamosh.', {mosh: '>0'}),
          K('moshsens', 'Sensitivity', .2, 12, .1, 2.5, x2, 'How little movement is enough. At 12 the slowest walk sets it off.', {mosh: '>0', moshwhen: 'move'}),
          K('moshpull', 'Pull', 0, 4, .05, .5, off(x2), 'Blocks also slide off by themselves, so it shows while the camera stands still.', {mosh: '>0'}),
          K('moshlen', 'A hit lasts', .1, 6, .1, 1, v => v.toFixed(1) + ' s', '', {mosh: '>0'}),
          ...(o.moshRows || []),
          K('sort', 'Pixel sort', 0, 1, .01, .25, off(pct), 'Bright pixels melt down in combed lines.')]},
        {name: 'Film', open: true, rows: [
          K('chroma', 'Edge split', 0, 3, .05, .6, off(x2), 'Red and blue pull apart toward the borders.'),
          K('grain', 'Grain', 0, 1, .01, .35, off(pct), 'Fine moving noise, strongest in the dark.'),
          K('grade', 'Tint', 0, 1, .01, .15, off(pct), 'Presses the picture toward three tones.'),
          {k: 'tone', type: 'chips', label: 'Tint colours', options: [['0', 'Amber'], ['1', 'Magenta and cyan'], ['2', 'Steel blue'], ['3', 'Silver']], value: '0', when: {grade: '>0'}}]},
        {name: 'Thermal camera', open: true, rows: [
          K('therm', 'Thermal', 0, 1, .01, 0, off(pct), 'The scene as a thermal camera sees it: cold parts dark, hot parts bright. In between it lies over the picture\'s own colours.'),
          {k: 'thermpal', type: 'chips', label: 'Heat colours', options: [['iron', 'Ironbow'], ['rainbow', 'Rainbow'], ['white', 'White hot'], ['black', 'Black hot'], ['red', 'Red hot'], ['green', 'Night green'], ['own', 'The palette']], value: 'iron', tip: 'The palette: the five colours of the waves, from cold to hot.', when: HOT},
          seg('thermfrom', 'Heat from', [['light', 'Light'], ['near', 'Nearness'], ['colour', 'Colour']], 'light', 'Light: whatever is lit is hot, so lamps, lasers and the scan burn. Nearness: what is close to you is warm, the distance is cold (drawn as Points only). Colour: reds and yellows are hot, greens and blues are cold.', HOT),
          K('thermsens', 'Sensitivity', .2, 4, .05, 1.2, x2, 'Higher: small differences in heat show as big jumps in colour.', HOT),
          K('thermlevel', 'Level', -1, 1, .01, 0, pct, 'Makes everything warmer or colder.', HOT),
          K('thermsoft', 'Softness', 0, 40, .5, 9, v => v ? v.toFixed(1) + ' px' : 'off', 'Heat has no sharp edges. This also closes the gaps between points.', HOT),
          K('thermedge', 'Outlines', 0, 1, .01, .35, off(pct), 'The edges of things drawn over the soft heat.', HOT),
          K('thermsteps', 'Steps', 0, 16, 1, 0, v => v > 1 ? String(v) : 'off', 'Heat in flat bands, like lines on a map.', HOT)]},
      ]},
    ];
  }
  const QUIET = {shutter: 0, mosaic: 0, edge: 0, scan: 0, lights: 0, head: 0, nodes: 0, rise: 0, gust: 0, shimmer: 0, echo: 0, trail: 0, grade: 0, bend: 0, bloom: .25, glowwide: 0, hal: 0, streak: 0, mosh: 0, sort: 0, chroma: 0, grain: .15};
  const PRESETS = [
    {name: 'Tide', desc: 'As it was first made: everything moving.', values: {}},
    {name: 'Daylight', desc: 'The jungle as it is, in full splats.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, aperture: .015}},
    {name: 'Point cloud', values: {...QUIET, color: 0, contrast: 1.1, glow: 0, pt: 1.3, drift: .8, aperture: 0}},
    {name: 'Colour bands', values: {...QUIET, mode: 'splats', len: 7, speed: .5, soft: .12, glow: 1, lag: 1.2, ...palOf(2), bloom: .6, streak: .3}},
    {name: 'Embers', values: {...QUIET, ...palOf(3), rise: .55, riseh: 5, riseglow: 3, wind: 4, len: 20, lights: 3, ambient: .25, sky: 'colour', c_bg: '#070304', trail: .75, pt: 1.4, bloom: 1, hal: 1}},
    {name: 'Storm', values: {...palOf(2), gust: 1, gustsp: 1.8, rise: .3, riseh: 4, wind: 10, mosaic: .25, edge: .3, scan: 0, trail: .8, sky: 'colour', c_bg: '#04070c', glide: 1.5, mosh: .7, streak: .8}},
    {name: 'Loose tiles', values: {mosaic: 1, tile: 2.2, tilefloat: 2.5, tilevar: 1, edge: 1, rise: 0, gust: 0, scan: 0, nodes: 0, color: .55, trail: .3, mosh: .3, sort: 0}},
    {name: 'Scanner', values: {...QUIET, color: 0, contrast: 1.4, scan: 3, scandim: .85, scansp: .7, scanw: .3, sky: 'colour', c_bg: '#010203', pt: 1.1, trail: .85, scantilt: 0, bloom: .9, streak: .8, chroma: .8}},
    {name: 'Night walk', values: {...QUIET, color: .25, lights: 6, light: 4, lrange: 5, haze: 2.4, head: .8, ambient: .06, sky: 'colour', c_bg: '#020308', fog: .02, trail: .5, ...palOf(1), bloom: .8, hal: .8, streak: 1, grain: .4}},
    {name: 'Wet street', desc: 'For a street of your own at night: its own colours, on a wet floor in the rain.', values: {...QUIET, color: 0, contrast: 1.15, glow: 0, pt: 1.7, aperture: .015, wet: 1, bloom: .7, hal: .6, streak: .35, grain: .3, trail: .2, chroma: .4}},
    {name: 'Neon alley', desc: 'For the alley: haze lit by its signs, a wide glow round everything that shines, a wet floor.', values: {...QUIET, color: 0, contrast: 1.12, glow: 0, pt: 1.7, aperture: .015, wet: 1, wetshine: .7, air: 1, airpatch: .6, airdrift: 1, fog: 0, bloom: .9, glowwide: 1, hal: .3, streak: .15, grain: .35, trail: .15, chroma: .35}},
    ...[['Curling alley', 'For the bending alley: the street bends up ahead of you, goes all the way round and hangs over your head.', {curl: 1, twist: 0, pitch: 34, fov: 88, air: .5}], ['Twisting alley', 'For the bending alley: the street stays straight ahead but rolls around you.', {curl: 0, twist: 1, pitch: 0, fov: 70}]].map(([name, desc, v]) => ({name, desc, values: {...QUIET, mode: 'splats', color: 0, contrast: 1.12, glow: 0, pt: 1.7, aperture: .006, focus: 18, wet: 1, wetshine: .7, air: .7, airpatch: .6, airdrift: 1, fog: 0, bloom: .8, glowwide: .9, hal: .3, streak: .15, grain: .3, trail: .15, chroma: .3, sky: 'colour', c_bg: '#050308', ...v}})),
    {name: 'Gravity alley', desc: 'For the gravity alley: haze, neon and wet streets, with more to see far off, where other streets hang.', values: {...QUIET, mode: 'splats', pitch: 5, color: 0, contrast: 1.12, glow: 0, pt: 1.7, aperture: .006, focus: 18, wet: 1, wetshine: .7, air: .7, airpatch: .6, airdrift: 1, fog: 0, bloom: .8, glowwide: .9, hal: .3, streak: .15, grain: .3, trail: .15, chroma: .3, fov: 66, sky: 'colour', c_bg: '#050308'}},
    {name: 'Sakura hill', desc: 'For the hill: its own soft evening light, a little haze, petals coming down.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1.05, glow: 0, pt: 1.9, aperture: .004, wet: 0, air: .34, airpatch: .25, airdrift: .6, fog: .003, bloom: .35, glowwide: .5, hal: .1, grain: .12, chroma: .15, drift: .7, fall: .7, fallsway: 1, fallwind: .25}},
    {name: 'Running water', desc: 'For a street of your own at night, with a stream running over the floor.', values: {...QUIET, color: 0, contrast: 1.15, glow: 0, pt: 1.7, aperture: .015, wet: 1, wetmode: 'flow', waves: 1.2, rain: .1, wetdark: .85, bloom: .7, hal: .6, streak: .35, grain: .3, trail: .2, chroma: .4}},
    {name: 'City flight', desc: 'For a flight over a city of your own: its own colours, solid walls, lights that glow a little.', values: {...QUIET, color: 0, contrast: 1.08, glow: 0, pt: 1.5, aperture: 0, drift: 0, fog: 0, ptr: 0, bloom: .4, glowwide: .5, hal: .1, grain: .12, chroma: .1, breath: .3}},
    {name: 'Laser flashes', desc: 'Beams that flash up ahead and light the place. In a street of your own the floor is wet too.', values: {...QUIET, color: 0, contrast: 1.2, glow: 0, pt: 1.7, aperture: .015, wet: 1, laser: 2, lasrate: 2, lashaze: 1.4, ambient: .45, head: .15, sky: 'colour', c_bg: '#030406', trail: .4, bloom: .8, hal: .8, streak: .6, grain: .35, chroma: .5}},
    {name: 'Scan: afterglow', desc: 'A line of light runs away from you. Behind it the place rises, shines like embers and settles again.', values: {...QUIET, color: 0, contrast: 1.2, glow: 0, pt: 1.7, scan: 2.5, scanw: .3, scansp: .6, scandim: .5, scanway: 'away', scanreach: 1.5, c_scan: '#8fd8ff', c_wake: '#ff7a36', wakelen: 4, wakeglow: 1.6, wakelift: 1.2, wakeswell: .5, bloom: .7, trail: .4}},
    {name: 'Scan: undone', desc: 'Rings go out from where you stand. What they pass falls to dust, and puts itself together again.', values: {...QUIET, color: 0, contrast: 1.2, glow: 0, pt: 1.7, scan: 2, scanw: .35, scansp: .6, scandim: .2, scanway: 'out', scanreach: 1.5, c_scan: '#ffffff', wakelen: 5, wakeloose: 1.6, wakegone: .35, wakebuzz: .4, bloom: .6, trail: .5}},
    {name: 'Scan: dusk', desc: 'The place grows dark as the scan comes near, and light again behind it.', values: {...QUIET, color: 0, contrast: 1.15, glow: 0, pt: 1.7, scan: 2, scanw: .35, scansp: .6, scandim: .95, scandark: 'near', scanahead: 3, scanafter: 3, scanway: 'away', scanreach: 1.5, bloom: .5, trail: .3}},
    {name: 'Thermal', desc: 'Seen through a thermal camera, with the scan sweeping through as a wave of heat.', values: {...QUIET, color: 0, contrast: 1.1, glow: 0, pt: 1.9, aperture: 0, lights: 4, light: 2, ambient: .8, scan: 1, scansp: .7, scanw: .6, scandim: 0, scanway: 'away', therm: 1, trail: .5, bloom: .3, grain: .5}},
    {name: 'Splitter lens', desc: 'Through cut glass held in front of the lens: a soft double of everything, with rainbow edges.', values: {...QUIET, color: 0, contrast: 1.15, glow: 0, pt: 1.7, aperture: .03, lights: 4, prism: .8, prismoff: .13, prismsoft: 6, prismfringe: 1.2, bloom: .7, hal: .6, streak: .3, chroma: .6, grain: .3, trail: .2}},
    {name: 'Bamboo forest', desc: 'For the bamboo: the low sun, its light through the leaves and in the mist, the forest\'s own colours.', values: {...QUIET, color: 0, mode: 'splats', contrast: 1.2, glow: 0, pt: 1.5, aperture: 0, drift: 1, air: .6, airpatch: .5, airdrift: 1, sunglare: 1, backlit: 1, fog: 0, bloom: .5, glowwide: .5, hal: .1, grain: .1, chroma: .15, pitch: 7, up: 0, breath: .5}},
    {name: 'Sand dunes', desc: 'For the dunes: the last sun from the side, long shadows, dust in the air and sand blowing off the crests.', values: {...QUIET, color: 0, mode: 'splats', contrast: 1.1, glow: 0, pt: 1.5, aperture: 0, drift: 0, air: .5, airpatch: .3, airdrift: 1, sunglare: .75, backlit: 0, blow: .7, blowsp: 9, fog: 0, bloom: .3, glowwide: .4, hal: .1, grain: .1, chroma: .1, ptr: 0, breath: .5}},
    {name: 'Skyline', desc: 'For the city of towers: fog that glows from the streets, lit windows and signs shining through it.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1.1, glow: 0, pt: 1.6, aperture: 0, wet: 0, air: 1, airpatch: 1, airdrift: 1, fog: 0, fov: 38, breath: .5, drift: 0, bloom: .4, glowwide: .75, ptr: 0, hal: .1, grain: .15, chroma: .1}},
    {name: 'Skyline scans', desc: 'For the skyline: a band of light climbs every tower from the street to the roof, each at its own time and speed.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1.1, glow: 0, pt: 1.6, aperture: 0, wet: 0, air: 1, airpatch: 1, airdrift: 1, fog: 0, fov: 38, breath: .5, drift: 0, bloom: .4, glowwide: .75, ptr: 0, hal: .1, grain: .15, chroma: .1, scan: 2.6, scanw: .3, scansp: .7, scandim: .55, scanway: 'each', risemany: .9, riselines: 2, risevar: .5, c_scan: '#a6ecff'}},
    {name: 'Fog City Dusk', desc: 'For Fog City: high over the avenue at dusk, towers and signs in a warm haze, the lamps of the traffic far below.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, pt: 1.6, aperture: 0, wet: 0, air: .88, airpatch: .3, airdrift: 1, fog: 0, fov: 50, breath: .5, drift: 0, bloom: .45, glowwide: .5, ptr: 0, hal: .1, grain: .12, chroma: .05, neon: .15}},
    {name: 'Fog City scans', desc: 'For Fog City: bands of warm light climb the towers over the avenue, each at its own time and speed.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, pt: 1.6, aperture: 0, wet: 0, air: .88, airpatch: .3, airdrift: 1, fog: 0, fov: 50, breath: .5, drift: 0, bloom: .45, glowwide: .5, ptr: 0, hal: .1, grain: .12, chroma: .05, neon: .15, scan: 2.6, scanw: .3, scansp: .6, scandim: .5, scanway: 'each', risemany: .9, riselines: 2, risevar: .5, c_scan: '#ffd9a8'}},
    {name: 'Neon Highway', desc: 'For the Neon Highway: through the city of signs at night, after rain, just over the wet road.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, pt: 1.6, aperture: 0, wet: 1, puddles: .5, wetshine: 1, wetstreak: .6, wetdark: .8, rain: .15, air: 1, airpatch: .15, airdrift: 1, fog: 0, fov: 62, breath: .2, drift: 0, bloom: .4, glowwide: .45, ptr: 0, hal: .1, grain: .12, chroma: .05, neon: .08, bank: 4}},
    {name: 'Modern map', desc: 'For the modern map: a flight over a city drawn in light: streets that cross, blocks full of houses, a river, and see-through towers.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, fog: 0, drift: 0, ptr: 0, wet: 0, neon: 0, sky: 'colour', c_bg: '#050608', pt: 1.6, bend: 0, breath: .15, sway: .35, grain: .1, chroma: .05, fov: 58, aperture: .05, focus: 34, bloom: .32, glowwide: .35, hal: .06, glide: 1, bank: 8, mpover: .42}},
    {name: 'Blueprint', desc: 'For the modern map: black and white, low over a polished ground that mirrors the towers, with the faint lines of an architect\'s drawing round them.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, fog: 0, drift: 0, ptr: 0, wet: 0, neon: 0, sky: 'colour', pt: 1.6, bend: 0, breath: .15, sway: .35, fov: 66, c_bg: '#1b1e22', grain: .22, chroma: .04, aperture: .04, focus: 60, bloom: .5, glowwide: .7, hal: 0, glide: .6, bank: 5, mpover: 0, pitch: 6, mprelief: .25, mpcont: 0, mpshade: 0, mplit: 1.1, mpring: 0, mpglass: 1, mpedge: 1.3, mpmir: 1.8, mpsk: 1.6, mpskn: 1, mpev: .6, mpnames: 0.85, mpnstreet: 'off', mpnplace: 'off', c_mpglass: '#dfe7ee', c_mphouse: '#b9c4cd', c_mproute: '#ffffff', c_mpland: '#8b98a3', c_mpev: '#ffffff', c_mprun: '#ffffff', c_mpnwater: '#c9d3dc', c_mpntower: '#ffffff', mplow: 'off', mptall: 1.5, up: -5, mpfine: 0.3, mplink: 0.6, mpfoot: 1.5, mproute: 0.25, mptext: 0.5, mpnedge: 0.45}},
    {name: 'Glass spectrum', desc: 'For the modern map: towers of coloured glass over a glittering city, mirrored in the ground. They rise and fall with the music.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, fog: 0, drift: 0, ptr: 0, wet: 0, neon: 0, sky: 'colour', pt: 1.6, bend: 0, breath: .15, sway: .35, fov: 58, c_bg: '#030407', grain: .08, chroma: .05, aperture: .02, focus: 70, bloom: .45, glowwide: .5, hal: .05, glide: .7, bank: 6, mpover: .14, pitch: 4, mprelief: .25, mpcont: 0, mpshade: 0, mplit: .45, mpring: 0, mproute: 0, mptext: 0, mprun: .2, mpglass: 1, mpmir: .9, mplook: 'spectrum', mpcvar: .5, mpeq: .5, mpspray: 1, mpev: 0, mpnames: 0, mpfar: 320}},
    {name: 'Spectrum in points', desc: 'For the modern map: the coloured towers and the whole city as beads of light over a mirror, with points rising from everything.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, fog: 0, drift: 0, ptr: 0, wet: 0, neon: 0, sky: 'colour', pt: 1.6, bend: 0, breath: .15, sway: .35, fov: 58, c_bg: '#030407', grain: .08, chroma: .05, aperture: .02, focus: 70, bloom: .45, glowwide: .5, hal: .05, glide: .7, bank: 6, mpover: .14, pitch: 4, mprelief: .25, mpcont: 0, mpshade: 0, mplit: .45, mpring: 0, mproute: 0, mptext: 0, mprun: .2, mpglass: 1, mpmir: .9, mplook: 'spectrum', mpcvar: .5, mpeq: .5, mpspray: 1, mpev: 0, mpnames: 0, mpfar: 320, mode: 'points', ptlook: 'solid', pt: .9, dens: 1, mpsolid: .5, mpptn: 1.3, mpptl: 0.1, mpspray: 1.3, rise: .3, riseh: 12, riseglow: 1.2, wind: 4, gust: .3, gustfar: 2, shimmer: .6, shimwhen: 'patches', shimglow: .8, mplit: .32, mpmir: .55}},
    {name: 'Glass and points', desc: 'For the modern map: streets drawn as fine lines, towers of coloured glass with beads of light on them that shimmer, rise and blow away.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, fog: 0, drift: 0, ptr: 0, wet: 0, neon: 0, sky: 'colour', pt: 1.6, bend: 0, breath: .15, sway: .35, fov: 58, c_bg: '#030407', grain: .08, chroma: .05, aperture: .02, focus: 70, bloom: .45, glowwide: .5, hal: .05, glide: .7, bank: 6, mpover: .14, pitch: 4, mprelief: .25, mpcont: 0, mpshade: 0, mplit: .45, mpring: 0, mproute: 0, mptext: 0, mprun: .2, mpglass: 1, mpmir: .9, mplook: 'spectrum', mpcvar: .5, mpeq: .5, mpspray: 1, mpev: 0, mpnames: 0, mpfar: 320, mptow: 'both', mpglass: .7, mpsolid: .75, mpptn: .8, mpptl: .5, mppts: 1.2, rise: .4, riseh: 12, riseglow: 1.6, wind: 4, gust: .4, gustfar: 2, shimmer: .8, shimwhen: 'patches', shimglow: 1, mpptl: 0, mppts: 1.35}},
    {name: 'Modern map with names', desc: 'For the modern map: higher up, with the names of districts, streets, freeways and water in front and the city quiet behind them.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, fog: 0, drift: 0, ptr: 0, wet: 0, neon: 0, sky: 'colour', c_bg: '#050608', pt: 1.6, bend: 0, breath: .15, sway: .35, grain: .1, chroma: .05, fov: 58, aperture: 0, bloom: .2, glowwide: .15, hal: 0, glide: .8, bank: 6, mpover: .84, mplit: .5, mpglass: .6, mprun: .15, mpring: 0, mproute: 0, mptext: 0, mpev: 0, mpnames: 1.2, mpnsize: 1.15, mpnmany: .85}},
    {name: 'Modern map in the hills', desc: 'For the modern map: higher land, with contour lines, light on the slopes and streets that climb.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, fog: 0, drift: 0, ptr: 0, wet: 0, neon: 0, sky: 'colour', c_bg: '#050608', pt: 1.6, bend: 0, breath: .15, sway: .35, grain: .1, chroma: .05, fov: 58, aperture: .03, focus: 60, bloom: .32, glowwide: .35, hal: .06, glide: 1, bank: 8, pitch: 5, mpfar: 420, mpover: .3, mprelief: 1.7, mpcont: 1.3, mpshade: .35, mphide: .7, mpaway: 1.6}},
    {name: 'Modern map tracked', desc: 'For the modern map: more happens in the city, and the Tracker locks onto it: cars, planes, beacons and arcs.', tracker: {tk_on: 'on', tk_src: 'events', tk_count: 12, tk_thr: .2, tk_size: 40, tk_style: 'corners', tk_links: 'nearest', tk_linkop: .45, tk_follow: 24, tk_reach: 200, tk_space: 1}, values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, fog: 0, drift: 0, ptr: 0, wet: 0, neon: 0, sky: 'colour', c_bg: '#050608', pt: 1.6, bend: 0, breath: .15, sway: .35, grain: .1, chroma: .05, fov: 58, aperture: 0, bloom: .32, glowwide: .35, hal: .06, glide: 1, bank: 8, mpover: .48, mprun: .15, mpring: 0, mproute: 0, mpev: 1.3, mpevn: 12}},
    {name: 'Modern map, streets flash', desc: 'For the modern map: whole streets flash white and light up the houses, towers and streets round them.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, fog: 0, drift: 0, ptr: 0, wet: 0, neon: 0, sky: 'colour', c_bg: '#050608', pt: 1.6, bend: 0, breath: .15, sway: .35, grain: .1, chroma: .05, fov: 58, aperture: .03, focus: 40, bloom: .4, glowwide: .5, hal: .1, glide: 1, bank: 8, mpover: .27, mplit: .55, mpglass: .6, mprun: 0, mpring: 0, mproute: 0, mpev: 0, mpfl: 2.4, mpfrate: 1.6, mpflen: 2, mpflong: 110, mpfreach: 15}},
    {name: 'Modern map scans', desc: 'For the modern map: bright lines climb the glass towers, each at its own time and speed.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, fog: 0, drift: 0, ptr: 0, wet: 0, neon: 0, sky: 'colour', c_bg: '#050608', pt: 1.6, bend: 0, breath: .15, sway: .35, grain: .1, chroma: .05, fov: 58, aperture: .05, focus: 34, bloom: .32, glowwide: .35, hal: .06, glide: 1, bank: 8, scan: 2.4, scanw: .3, scansp: .6, scandim: .35, scanway: 'each', risemany: .9, riselines: 2, risevar: .5, c_scan: '#d8f6ff', mpover: .42}},
    {name: 'Modern map from above', desc: 'For the modern map: the flat drawing alone, seen from straight above and slowly passing.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, fog: 0, drift: 0, ptr: 0, wet: 0, neon: 0, sky: 'colour', c_bg: '#050608', pt: 1.6, bend: 0, breath: .15, sway: .35, grain: .1, chroma: .05, fov: 58, aperture: 0, bloom: .18, glowwide: .1, hal: 0, glide: .6, mpover: 1, mpheight: 1.6, mplit: 1.3, mproute: 0, mpring: 0, mptext: .6, mpflat: 1.3, mpnmany: .6}},
    {name: 'Modern map among towers', desc: 'For the modern map: low between the glass towers, most of them out of focus.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, fog: 0, drift: 0, ptr: 0, wet: 0, neon: 0, sky: 'colour', c_bg: '#050608', pt: 1.6, bend: 0, breath: .15, sway: .35, grain: .1, chroma: .05, fov: 46, aperture: .13, focus: 40, bloom: .4, glowwide: .5, hal: .1, glide: .6, bank: 6, mpover: 0, mpglass: 1.2, mplit: .8, mpfine: .8}},
    {name: 'Modern map, down and up', desc: 'For the modern map: the flat drawing from high above, then down between the towers as they rise, and up again.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, fog: 0, drift: 0, ptr: 0, wet: 0, neon: 0, sky: 'colour', c_bg: '#050608', pt: 1.6, bend: 0, breath: .15, sway: .35, grain: .1, chroma: .05, fov: 58, aperture: .05, focus: 34, bloom: .32, glowwide: .35, hal: .06, glide: 1, bank: 8, mpdive: 'on'}},
    {name: 'Modern map of points', desc: 'For the modern map: the same city made of glowing points.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, fog: 0, drift: 0, ptr: 0, wet: 0, neon: 0, sky: 'colour', c_bg: '#050608', pt: 1.6, bend: 0, breath: .15, sway: .35, grain: .1, chroma: .05, mode: 'points', ptlook: 'glow', pt: 1.2, ptglow: 1, pthalo: 2.5, ptthru: 1, fov: 58, aperture: 0, bloom: .3, glowwide: .3, glide: 1, bank: 8}},
    {name: 'Subway', desc: 'For the subway: a ride down the line, black and nearly empty. The trains are red rings that come from behind, pass round you and leave a trail of points.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1.04, glow: 0, pt: 1.6, aperture: 0, wet: 1, puddles: 1, wetshine: 1, wetstreak: .4, wetdark: .8, rain: 0, air: .8, airpatch: .3, airdrift: 1, fog: 0, drift: 0, ptr: 0, carwind: .7, cardust: 1.6, bloom: .45, glowwide: .5, hal: .1, grain: .12, chroma: .05, neon: .04, fov: 70, breath: .2, sway: .4, bank: 5}},
    {name: 'Subway platform', desc: 'For the subway: you stand on the platform and the red rings rush through the station.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1.04, glow: 0, pt: 1.6, aperture: 0, wet: 1, puddles: 1, wetshine: 1, wetstreak: .4, wetdark: .8, rain: 0, air: .8, airpatch: .3, airdrift: 1, fog: 0, drift: 0, ptr: 0, carwind: .7, cardust: 1.6, bloom: .45, glowwide: .5, hal: .1, grain: .12, chroma: .05, neon: .04, fov: 64, breath: .1, sway: 0, glide: 0, aside: -3.2, up: .35, yaw: 6, pitch: 0, cartrail: 80}},
    {name: 'Subway light trails', desc: 'For the subway: the shutter stays open and every ring draws a tube of red light through the station.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1.04, glow: 0, pt: 1.6, aperture: 0, wet: 1, puddles: 1, wetshine: 1, wetstreak: .4, wetdark: .8, rain: 0, air: .8, airpatch: .3, airdrift: 1, fog: 0, drift: 0, ptr: 0, carwind: .7, cardust: 1.6, bloom: .45, glowwide: .5, hal: .1, grain: .12, chroma: .05, neon: .04, fov: 64, breath: 0, sway: 0, glide: 0, aside: -3.2, up: .35, yaw: 6, pitch: 0, cartrail: 0, cardens: 3, shutter: 2.5, shutlight: 1, carglow: 1.4}},
    {name: 'Point corridor', desc: 'For the corridor: black blocks that slide in and out of the walls, white edges and balls of light, all in points.', values: {...QUIET, mode: 'points', color: 0, contrast: 1.05, glow: 0, pt: 1.5, aperture: .008, focus: 22, air: .5, airpatch: .3, airdrift: 1, fog: 0, fov: 74, breath: .3, sway: .5, drift: 0, ptr: 0, bloom: .6, glowwide: .5, hal: .15, grain: .12, chroma: .1, sky: 'colour', c_bg: '#000000', neon: 0, hledge: 1.35, bloom: .8}},
    {name: 'Blue corridor', desc: 'For the corridor: streaks of blue light run along dark walls, over a black polished floor.', values: {...QUIET, mode: 'points', color: 0, contrast: 1.05, glow: 0, pt: 1.5, aperture: .008, focus: 22, air: .5, airpatch: .3, airdrift: 1, fog: 0, fov: 74, breath: .3, sway: .5, drift: 0, ptr: 0, bloom: .6, glowwide: .5, hal: .15, grain: .12, chroma: .1, sky: 'colour', c_bg: '#000000', neon: 0, hlrun: 1.2, hledge: .1, hlwire: 0, hlball: 0, hlgrain: .25, hlfloor: 'mirror', hlstep: .3, hlmove: .25, c_hledge: '#6fb4ff', wet: 1, puddles: 1, wetshine: 1, wetstreak: .4, wetdark: .8, rain: 0, bloom: .8, glowwide: .8}},
    {name: 'Turning corridor', desc: 'For the corridor: the blue streaks wind round you like the thread of a screw as you go through.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1.05, glow: 0, pt: 1.5, aperture: .008, focus: 22, air: .5, airpatch: .3, airdrift: 1, fog: 0, fov: 74, breath: .3, sway: .5, drift: 0, ptr: 0, bloom: .6, glowwide: .5, hal: .15, grain: .12, chroma: .1, sky: 'colour', c_bg: '#000000', neon: 0, hlrun: 1.2, hledge: .1, hlwire: 0, hlball: 0, hlgrain: .25, hlfloor: 'mirror', hlstep: .3, hlmove: .25, c_hledge: '#6fb4ff', wet: 1, puddles: 1, wetshine: 1, wetstreak: .4, wetdark: .8, rain: 0, bloom: .8, glowwide: .8, citytwist: .6, cityup: .2, roll: 3}},
    {name: 'Highway on a grid', desc: 'For the Neon Highway: a grid of light under the road instead of the buildings, everything else as it was.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, pt: 1.6, aperture: 0, wet: 1, puddles: .5, wetshine: 1, wetstreak: .6, wetdark: .8, rain: .15, air: 1, airpatch: .15, airdrift: 1, fog: 0, fov: 62, breath: .2, drift: 0, bloom: .4, glowwide: .45, ptr: 0, hal: .1, grain: .12, chroma: .05, neon: .08, bank: 4, bare: 'grid'}},
    {name: 'Minimal highway', desc: 'For the Neon Highway: the towers are only outlines, with neon signs floating by the road.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, pt: 1.6, aperture: 0, wet: 1, puddles: .5, wetshine: 1, wetstreak: .6, wetdark: .8, rain: .15, air: .7, airpatch: .15, airdrift: 1, fog: 0, fov: 62, breath: .2, drift: 0, bloom: .4, glowwide: .45, ptr: 0, hal: .1, grain: .08, chroma: .05, neon: .05, bank: 4, bare: 'line', boards: 'off', floaty: .4}},
    {name: 'Highway scans', desc: 'For the Neon Highway: rings of light climb the outlined towers beside the road, each tower at its own time and speed.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, pt: 1.6, aperture: 0, wet: 1, puddles: .5, wetshine: 1, wetstreak: .6, wetdark: .8, rain: .15, air: .7, airpatch: .15, airdrift: 1, fog: 0, fov: 62, breath: .2, drift: 0, bloom: .4, glowwide: .45, ptr: 0, hal: .1, grain: .08, chroma: .05, neon: .05, bank: 4, bare: 'line', boards: 'off', floaty: .4, scan: 2.2, scanw: .35, scansp: .6, scandim: .75, scanway: 'each', risemany: .9, riselines: 9, risevar: .5, c_scan: '#6fdcff'}},
    {name: 'Highway of points', desc: 'For the Neon Highway: the edges of the towers are strings of points, the far ones out of focus.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, pt: 1.6, aperture: .12, focus: 22, wet: 1, puddles: .5, wetshine: 1, wetstreak: .6, wetdark: .8, rain: .15, air: .7, airpatch: .15, airdrift: 1, fog: 0, fov: 62, breath: .2, drift: 0, bloom: .4, glowwide: .45, ptr: 0, hal: .1, grain: .08, chroma: .05, neon: .05, bank: 4, bare: 'dots', dots: 2.5, boards: 'off', floaty: .4}},
    {name: 'Signs only', desc: 'For the Neon Highway: no buildings at all, only the road, the traffic and a drift of neon signs.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, pt: 1.6, aperture: 0, wet: 1, puddles: .5, wetshine: 1, wetstreak: .6, wetdark: .8, rain: .15, air: .6, airpatch: .15, airdrift: 1, fog: 0, fov: 62, breath: .2, drift: 0, bloom: .4, glowwide: .45, ptr: 0, hal: .1, grain: .08, chroma: .05, neon: .05, bank: 4, bare: 'none', boards: 'off', floaty: .7}},
    {name: 'Fog City ring', desc: 'For Fog City: the whole city bends up, closes into a ring and hangs upside down in the fog overhead.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, pt: 1.6, aperture: 0, wet: 0, air: .88, airpatch: .3, airdrift: 1, fog: 0, fov: 92, breath: .5, drift: 0, bloom: .45, glowwide: .5, ptr: 0, hal: .1, grain: .12, chroma: .05, neon: .15, cityup: 1, pitch: 55}},
    {name: 'Fog City wrung', desc: 'For Fog City: the avenue bends away to the right while the city rolls over around you.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, pt: 1.6, aperture: 0, wet: 0, air: .88, airpatch: .3, airdrift: 1, fog: 0, fov: 70, breath: .5, drift: 0, bloom: .45, glowwide: .5, ptr: 0, hal: .1, grain: .12, chroma: .05, neon: .15, cityup: 0.35, cityside: 0.4, citytwist: 0.45, pitch: 6}},
    {name: 'Fog City slow shutter', desc: 'For Fog City: half a second of flight in every picture, windows and traffic drawn out into streaks.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, pt: 1.6, aperture: 0, wet: 0, air: .88, airpatch: .3, airdrift: 1, fog: 0, fov: 62, breath: .3, drift: 0, bloom: .45, glowwide: .5, ptr: 0, hal: .1, grain: .12, chroma: .05, neon: .08, shutter: .5, shutlight: .7, shutflash: .1}},
    {name: 'Fog City light trails', desc: 'For Fog City: the camera hangs still over the avenue, the shutter stays open and the traffic becomes rivers of light.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, pt: 1.6, aperture: 0, wet: 0, air: .88, airpatch: .3, airdrift: 1, fog: 0, fov: 55, breath: 0, sway: 0, glide: 0, pitch: -12, drift: 0, bloom: .45, glowwide: .5, ptr: 0, hal: .1, grain: .12, chroma: .05, neon: .08, cartrail: 0, cardens: 2, shutter: 4, shutlight: 1}},
    {name: 'Slow shutter', desc: 'For any scene: half a second in every picture, as you move everything is drawn out into light.', values: {...QUIET, color: 0, contrast: 1.15, glow: 0, pt: 1.7, aperture: 0, bloom: .5, hal: .2, shutter: .5, shutlight: .7, shutflash: .12}},
    {name: 'Slow shutter drive', desc: 'For the Neon Highway: half a second of driving in every picture, signs and lamps drawn out into streaks.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, pt: 1.6, aperture: 0, wet: 1, puddles: .5, wetshine: 1, wetstreak: .6, wetdark: .8, rain: 0, air: 1, airpatch: .15, airdrift: 1, fog: 0, fov: 70, breath: .2, drift: 0, bloom: .45, glowwide: .5, ptr: 0, hal: .15, grain: .12, chroma: .05, neon: .05, bank: 4, cartrail: 0, shutter: .5, shutlight: .7, shutflash: .1}},
    {name: 'Light trails', desc: 'For the Neon Highway: the camera stands still over the road, the shutter stays open and the traffic draws lines of light.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1, glow: 0, pt: 1.6, aperture: 0, wet: 1, puddles: .5, wetshine: 1, wetstreak: .6, wetdark: .8, rain: 0, air: 1, airpatch: .15, airdrift: 1, fog: 0, fov: 62, breath: 0, sway: 0, drift: 0, glide: 0, up: 3.5, pitch: -7, bloom: .45, glowwide: .5, ptr: 0, hal: .15, grain: .12, chroma: .05, neon: .05, cartrail: 0, cardens: 4, shutter: 5, shutlight: 1}},
    {name: 'Zoom burst', desc: 'One photo after another, each with the lens pulled in while the shutter is open.', values: {...QUIET, color: 0, contrast: 1.15, glow: 0, pt: 1.7, aperture: 0, bloom: .6, hal: .3, shutter: .5, shutway: 'shots', shutlight: .7, shutzoom: .6, shutflash: .15}},
    {name: 'Light painting', desc: 'The shutter stays open while the camera wavers: every light scribbles.', values: {...QUIET, color: 0, contrast: 1.15, glow: 0, pt: 1.7, aperture: 0, bloom: .6, hal: .3, shutter: 1, shutway: 'shots', shutlight: .85, shuthand: 1.6, shutflash: .15}},
    {name: 'Zoom lens', desc: 'The middle is sharp, the edges are pulled out of it and go soft.', values: {...QUIET, color: 0, contrast: 1.15, glow: 0, pt: 1.7, aperture: .03, prism: 1, prismkind: 'zoom', bloom: .7, hal: .5, streak: .15, grain: .2, trail: 0}},
    {name: 'Streak lens', desc: 'Light drawn out along a slant beside a clear strip.', values: {...QUIET, color: 0, contrast: 1.15, glow: 0, pt: 1.7, aperture: .03, prism: 1, prismkind: 'line', prismdir: 52, bloom: .7, hal: .5, streak: .15, grain: .2, trail: 0}},
    {name: 'Repeat lens', desc: 'The picture stands beside itself, softer each time.', values: {...QUIET, color: 0, contrast: 1.15, glow: 0, pt: 1.7, aperture: .03, prism: 1, prismkind: 'again', prismdir: 0, bloom: .7, hal: .5, streak: .15, grain: .2, trail: 0}},
    {name: 'Cut glass', desc: 'A square of clear glass with facets round it: each shows a part further in.', values: {...QUIET, color: 0, contrast: 1.15, glow: 0, pt: 1.7, aperture: .03, prism: 1, prismkind: 'facets', prismdir: 0, bloom: .7, hal: .5, streak: .15, grain: .2, trail: 0}},
    {name: 'Swirl lens', desc: 'The edges are wound round a clear middle.', values: {...QUIET, color: 0, contrast: 1.15, glow: 0, pt: 1.7, aperture: .03, prism: 1, prismkind: 'swirl', bloom: .7, hal: .5, streak: .15, grain: .2, trail: 0}},
    {name: 'Soft rainbow', desc: 'Lights open into soft discs of split colour.', values: {...QUIET, color: 0, contrast: 1.15, glow: 0, pt: 1.7, aperture: .03, prism: 1, prismkind: 'ring', prismdir: 200, bloom: .7, hal: .5, streak: .15, grain: .2, trail: 0}},
    {name: 'Bubble lens', desc: 'Seen through a drop of glass: everything bows round the middle and crowds at the rim.', values: {...QUIET, color: 0, contrast: 1.15, glow: 0, pt: 1.7, aperture: .03, prism: 1, prismkind: 'bubble', bloom: .7, hal: .5, streak: .15, grain: .2, trail: 0}},
    {name: 'Faulty alley', desc: 'For the bending alley: bad wiring. Most signs flicker, and every few seconds X-ray tears through the picture.', values: {...QUIET, mode: 'splats', color: 0, contrast: 1.12, glow: 0, pt: 1.7, aperture: .006, focus: 18, wet: 1, wetshine: .7, air: .5, airpatch: .6, airdrift: 1, fog: 0, bloom: .8, glowwide: .9, hal: .3, streak: .15, grain: .35, trail: .15, chroma: .5, sky: 'colour', c_bg: '#050308', curl: 1, twist: 0, pitch: 34, fov: 88, neon: .7, neonoften: .7, xcut: 'random', xevery: 3, xlen: .7, xstut: .7, xwhere: 'mix', xpart: .45}},
    {name: 'X-ray', desc: 'You see through everything: walls and stems show as pale outlines, layer over layer.', values: {...QUIET, color: 0, contrast: 1.1, glow: 0, pt: 1.5, aperture: 0, fog: 0, ptlook: 'xray', bloom: .3, grain: .3}},
    {name: 'Made of light', desc: 'Points that glow instead of hiding each other.', values: {...QUIET, color: .35, contrast: 1.2, glow: .3, pt: 1.2, aperture: .01, sky: 'colour', c_bg: '#020306', ptlook: 'glow', pthalo: 6, ptglow: 1.8, bloom: .6, hal: .4, grain: .2, trail: .3}},
    {name: 'Web', values: {...QUIET, nodes: 1600, partners: 4, nreach: 4, netgain: 2.4, netpulse: 3, netsignal: 1.6, lights: 1, ambient: .15, sky: 'colour', c_bg: '#030408', dens: .5, pt: .9, trail: .7, bloom: .7, chroma: .8, sort: .2}},
  ];

  const rgbs = {}, rgb = h => rgbs[h] || (rgbs[h] = [1, 3, 5].map(i => (parseInt(String(h).slice(i, i + 2), 16) || 0) / 255));
  let gatesText = '', gatesNow = {}; const gatesOf = t => { if (t !== gatesText) { gatesText = t; try { gatesNow = JSON.parse(t || '{}') || {}; } catch (e) { gatesNow = {}; } } return gatesNow; };
  /* the panel's values as the engine reads them */
  function numbers(V) {
    return Object.assign({}, V, {endless: V.endless === 'on', gates: gatesOf(V.gates), mpflrgb: rgb(V.c_mpfl || '#bfe4ff'), awayrgb: rgb(V.c_away || '#2d3c4e'), fog: V.away > 0 ? 0 : V.fog, glide: !V.cam || V.cam === 'walk' ? V.glide : 0, campace: V.cam === 'path' ? 1 : 0, shimwhen: V.shimwhen === 'all' ? 1 : V.shimwhen === 'patches' ? 2 : 0, mode: V.mode === 'splats' ? 0 : 1, sky: V.sky === 'scene' ? 1 : 0, tone: +V.tone, bg: rgb(V.c_bg), pal: [V.c1, V.c2, V.c3, V.c4, V.c5].map(rgb), lasrgb: rgb(V.c_laser), carrgb2: rgb(V.c_car2 || '#ffdcae'), carrgb: rgb(V.c_car || '#ff1c12'), linergb: rgb(V.c_line || '#7fd4ff'), gfrgb: rgb(V.c_gf || '#38c6ff'), hlrunrgb: rgb(V.c_hlrun || '#1a78ff'), hledgergb: rgb(V.c_hledge || '#e8f0ff'), airrgb: rgb(V.c_air || '#e08a5a'), scanrgb: rgb(V.c_scan), wakergb: rgb(V.c_wake), clear: V.see === 'clear'});
  }

  /* everything that adds up over time. step(P, dt): on by dt; jump(P, t): to where time t would have brought it, at the speeds of now */
  const RATES = {shimT: 'shimsp', camT: 'campace', rollT: 'roll', glide: 'glide', phase: 'speed', clock: '', riseT: 'risesp', tileT: 'tilesp', gustT: 'gustsp', scanT: 'scansp', flowT: 'flowsp', lasT: 'lasrate', lightT: 'lightsp', fallT: 'fall', fallX: 'fallwind', blowT: 'blowsp', neonT: 'neonsp', carT: 'carsp', gridT: 'gfsp', mapT: 'mprunsp', evT: 'mpevsp', streetT: 'mpfrate', sketchT: 'mpsksp', hueT: 'mpcdrift', diveT: '', hallT: 'hlmovesp', hallR: 'hlrunsp', hallB: 'hlballsp'};
  function createClock() {
    const S = {dt: 0, fresh: true, sync: false, asm: 1, user: {yaw: 0, pitch: 0, ox: 0, oy: 0, oz: 0, al: 0, sd: 0}, ptr: {x: 0, y: 0, amt: 0}, taps: [], rings: [], moshed: 0, beats: 0, spb: .5, beams: new Map(), struck: [], cuts: [], zaps: [], sweeps: [], risen: null, called: [], events: new Map(), heads: [], streets: [], flashes: new Map(), lit: []};      // (called: events of the modern map that were asked for, events: where each takes place, heads: where they are now; cuts, zaps: x-ray and failing current that were called for)
    let gather = 1, surge = 0, hit = 0, strong = 1, heard = null, shots = 0, each = false;
    // the sound's hits since the last frame, for lasers that wait for them
    const listen = P => { const h = globalThis.Confluence && Confluence.sound && Confluence.sound.hits ? Confluence.sound.hits() : {}, fresh = k => !!heard && (h[k] || 0) > (heard[k] || 0); if (P.laser > 0 && fresh(P.lason)) shoot(1); if (fresh(P.xcut)) cut(1); if (P.mpev > 0 && fresh(P.mpevwhen)) call(1); if (P.mpfl > 0 && fresh(P.mpfwhen)) street(1); if (P.scan > 0 && P.scanway === 'each' && fresh(P.risewhen)) S.sweeps.push({n: shots++, t: S.clock, s: 1}); heard = Object.assign({}, h); };
    const shoot = s => { S.struck.push({n: shots++, t: S.clock, s}); };
    const street = s => { S.streets.push({n: shots++, t: S.clock, s}); };
    const call = s => { S.called.push({n: shots++, t: S.clock, s}); };
    const cut = s => { S.cuts.push({n: shots++, t: S.clock, s}); }, zap = s => { S.zaps.push({n: shots++, t: S.clock, s}); };
    for (const k in RATES) S[k] = 0;
    const finish = P => { const e = Math.min(gather, P.asm); S.asm = e; };
    return {
      S,
      step(P, dt) {
        for (const k in RATES) S[k] += dt * (RATES[k] ? P[RATES[k]] || 0 : 1);
        if (!P.roll) { const level = Math.round(S.rollT / 360) * 360; S.rollT += (level - S.rollT) * Math.min(1, dt * 2); if (Math.abs(S.rollT - level) < .01) S.rollT = 0; }      // (switched off: back to level, the short way)
        S.struck = S.struck.filter(q => S.clock - q.t < 6); S.cuts = S.cuts.filter(q => S.clock - q.t < 3); S.zaps = S.zaps.filter(q => S.clock - q.t < 1); S.sweeps = S.sweeps.filter(q => S.clock - q.t < 1); S.called = S.called.filter(q => S.clock - q.t < 10); S.streets = S.streets.filter(q => S.clock - q.t < 9); each = P.scanway === 'each'; listen(P);
        const d = surge * Math.min(1, dt * 5); surge -= d; S.phase += d;
        hit = Math.max(0, hit - dt / P.moshlen); S.moshed = strong * Math.min(1, hit * 3); gather = Math.min(1, gather + dt / 3.5); S.dt = dt; finish(P);
      },
      jump(P, t) { for (const k in RATES) S[k] = t * (RATES[k] ? P[RATES[k]] || 0 : 1); surge = hit = S.moshed = 0; S.taps = []; S.rings = []; S.beams.clear(); S.struck = []; S.cuts = []; S.zaps = []; S.sweeps = []; S.risen = null; S.called = []; S.events.clear(); S.heads = []; S.streets = []; S.flashes.clear(); S.lit = []; each = P.scanway === 'each'; heard = null; gather = 1; S.fresh = true; S.dt = 0; finish(P); },
      assemble() { gather = 0; },
      mosh(s) { hit = 1; strong = typeof s === 'number' ? s : 1; },
      flash(s) { shoot(typeof s === 'number' ? s : 1); },                         // lasers now
      xray(s) { cut(typeof s === 'number' ? s : 1); },                            // x-ray for a moment
      street(s) { street(typeof s === 'number' ? s : 1); },                       // a street of the modern map flashes
      event(s) { call(typeof s === 'number' ? s : 1); },                          // something happens in the modern map's city
      dip(s) { zap(typeof s === 'number' ? s : 1); },                             // the current fails for a moment
      tap(x, y) { S.taps.push({x, y}); },                                         // a click (-1..1 each way): a ripple from what is there
      keep: () => Object.fromEntries(Object.keys(RATES).map(k => [k, S[k]])),
      surge(s) { surge += .5 * (typeof s === 'number' ? s : 1); },                // the waves leap half a band on
      sweep() { if (each) S.sweeps.push({n: shots++, t: S.clock, s: 1e6}); else S.scanT = 0; },      // the scan starts again from the edge, or up every building
    };
  }
  /* one of the two gates of an endless scene set by hand (where the camera is, looking on along the way), or both given up again. Gives the new text for `gates` */
  function setGate(text, name, which, at) {
    let all = {}; try { all = JSON.parse(text || '{}') || {}; } catch (e) {} const g = Object.assign({}, all[name]), f = v => +v.toFixed(4);
    if (!which) delete all[name]; else { g[which] = {x: f(at.x), z: f(at.z), yaw: f(at.yaw)}; all[name] = g; }
    return JSON.stringify(all);
  }
  /* what in the picture a tracker can lock onto, for a view */
  const trackOf = view => [['events', 'City events', 'cars, planes, beacons, arcs and flashing streets in the modern map (Scene › Events in the city).'], ['lasers', 'Lasers', 'each beam as it flashes, where it stands.'], ['lights', 'Lights', 'the small wandering lights.'], ['scan', 'Scan', 'spots the scan is passing over.'], ['marks', 'Marks', 'the marks of the network.']]
    .map(([id, name, tip]) => ({id, name, tip, points: () => { const v = view(); return v ? v.spots(id) : []; }}));
  /* scenes that are finished enough for the previews but not published yet: on the live site they and their presets are left out. To hold one back, put it on this list (none at the moment) */
  const live = /\.github\.io$/.test(location.hostname) && !location.pathname.includes('/preview/');
  const HELD = live ? [] : [], LOOKS = {dusk: 'Fog City', subway: 'Subway'};      // (LOOKS: how the names of a scene's presets begin)
  for (let i = PRESETS.length; i--;) if (HELD.some(id => PRESETS[i].name.startsWith(LOOKS[id]))) PRESETS.splice(i, 1);
  Object.assign(SplatTide, {HELD, setGate, trackOf, tabs, PRESETS, numbers, createClock});
})();
