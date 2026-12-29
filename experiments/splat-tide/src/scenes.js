/* Splat Tide: its places. The list behind the Scene pictures, what builds each, the controls only some of them have, and which presets belong to which.
   The gallery page and the studio's Splat Tide layer both use this, so a new place is one line in LIST (and its picture in presets/). */
'use strict';
(() => {
  /* id, name, picture, what makes it, what is said meanwhile, the look it opens with, that look's number (a link lays a new number on once more); soft: light enough to open as Splats on a phone too */
  const LIST = [
    {id: 'jungle', name: 'Jungle path', pic: 'daylight', look: 'Daylight'},
    {id: 'alley', name: 'Neon alley', pic: 'neon-alley', make: 'makeAlley', start: 'Building the alley…', look: 'Neon alley', no: '2'},
    {id: 'gravity', name: 'Gravity alley', pic: 'gravity-alley', make: 'makeGravity', start: 'Building the gravity alley…', look: 'Gravity alley', no: '1'},
    {id: 'bending', name: 'Bending alley', pic: 'curling-alley', make: 'makeBending', start: 'Building the bending alley…', look: 'Curling alley', no: '1', looks: ['Curling alley', 'Twisting alley', 'Faulty alley']},
    {id: 'sakura', name: 'Sakura hill', pic: 'sakura-hill', make: 'makeSakura', start: 'Planting the hill…', look: 'Sakura hill', no: '2'},
    {id: 'bamboo', name: 'Bamboo', pic: 'bamboo-forest', make: 'makeBamboo', start: 'Growing the forest…', look: 'Bamboo forest', no: '1'},
    {id: 'dunes', name: 'Dunes', pic: 'sand-dunes', make: 'makeDunes', start: 'Piling up the sand…', look: 'Sand dunes', no: '1'},
    {id: 'skyline', name: 'Skyline', pic: 'skyline', make: 'makeSkyline', start: 'Building the towers…', look: 'Skyline', no: '2', soft: true},
    {id: 'dusk', name: 'Fog City', pic: 'fog-city-dusk', make: 'makeDusk', start: 'Building Fog City…', look: 'Fog City Dusk', no: '3', soft: true, looks: ['Fog City Dusk', 'Fog City ring', 'Fog City wrung', 'Fog City slow shutter', 'Fog City light trails']},
    {id: 'highway', name: 'Neon Highway', pic: 'neon-highway', make: 'makeHighway', start: 'Building the highway…', look: 'Neon Highway', no: '2', soft: true, looks: ['Neon Highway', 'Highway on a grid', 'Minimal highway', 'Highway of points', 'Signs only', 'Slow shutter drive', 'Light trails']},
    {id: 'subway', name: 'Subway', pic: 'subway', make: 'makeSubway', start: 'Building the subway…', look: 'Subway', no: '1', soft: true, looks: ['Subway', 'Subway platform', 'Subway light trails']},
    {id: 'mine', name: 'Your file'},
  ].filter(s => !SplatTide.HELD.includes(s.id));      // (HELD: not on the live site yet, controls.js)
  const MADE = Object.fromEntries(LIST.filter(s => s.make).map(s => [s.id, s]));
  // the place a preset was made for, if it was made for one
  const homeOf = name => { const s = LIST.find(s => s.make && (s.looks || [s.look]).includes(name)); return s ? s.id : null; };

  /* the highway's own controls (highway.js): each change builds the road and the city again, a moment after you let go */
  const HIGHWAY = {seed: 'hwseed', hills: 'hwhills', bends: 'hwbends', tall: 'hwtall', dense: 'hwdense', signs: 'hwsigns', roads: 'hwroads', hall: 'hwhall', tunnel: 'hwtunnel', gates: 'hwgates', hue: 'hwhue'}, HW_KEYS = Object.values(HIGHWAY);
  const highwayHow = V => Object.fromEntries(Object.entries(HIGHWAY).map(([k, v]) => [k, V[v]]));
  const howBuilt = (id, V) => id === 'dusk' ? V.blocks : id === 'highway' ? JSON.stringify(highwayHow(V)) : '';      // a place is built again when this changes
  const build = (id, V, progress) => SplatTide[MADE[id].make](progress, ...(id === 'highway' ? [highwayHow(V)] : id === 'dusk' && V.blocks === 'even' ? [22, true] : []));
  const now = values => new Proxy({}, {get: (t, k) => values()[k]});      // the panel's values, which are there only once the panel is

  /* the first rows of the Scene group. base: where the experiment's folder is; more: what else the picture row should have (the studio) */
  function sceneRows({base, values, more}) {
    const V = now(values);
    return [
      {k: 'source', type: 'chips', label: 'Scene', options: LIST.map(s => [s.id, s.name]), pics: Object.fromEntries(LIST.map(s => [s.id, s.pic ? base + 'presets/' + s.pic + '.jpg' : ''])), value: 'jungle',
        tips: {jungle: 'A path through a jungle.', alley: 'A street of neon signs at night.', gravity: 'An alley where some corners turn up a wall or down over an edge.', bending: 'An alley that curls up over your head or rolls around you.', mine: 'A splat or point cloud of your own.'}, ...more},
      {type: 'note', text: 'All but the jungle and your own file are built in your browser when you open them, which takes from a few seconds to half a minute. They go on for ever.'},
      {k: 'blocks', type: 'chips', seg: true, label: 'City blocks', options: [['varied', 'Varied'], ['even', 'All alike']], value: 'varied', when: () => V.source === 'dusk', tip: 'Varied: small and large blocks, some built right across a street, with narrow and very wide towers. All alike: the city as it was made in Blender. A change builds the city again, which takes a moment.'},
    ];
  }

  /* what the place on show has, so that only controls that do something are there (controls.js asks) */
  function traits(of, values) {
    const V = now(values), st = f => () => { const s = of(); return !!s && !!f(s, s.store); };
    return {
      lamps: st((s, t) => t.who), bends: st(s => s.bend && !s.bend.warp), warps: st(s => s.bend && s.bend.warp), curves: st((s, t) => t.warps), has: k => !!V[k], on: k => V[k] === 'on',
      falls: st((s, t) => t.loose && !t.blow), blows: st((s, t) => t.blow), sunmoves: st((s, t) => t.lit), slopes: st((s, t) => (t.land || (s.cfg && s.cfg.walk)) && V.cam !== 'path'), dry: st((s, t) => t.dry && !t.road), road: st((s, t) => t.road),
      drives: st((s, t) => t.traffic), skies: st((s, t) => t.traffic && t.traffic.streams), shines: st((s, t) => t.glows), flies: st(flies), sun: st((s, t) => t.sun), air: st((s, t) => t.air), mine: st((s, t) => !s.cfg && !t.always),
    };
  }
  const flies = s => { const l = s.store.loop; return !!l && !!l.way && (l.hilly || !s.floor); };      // there is a line to fly along, so it goes on for ever

  function highwayRows(tabs, {values, set}) {
    const V = now(values);
    const when = () => V.source === 'highway', pct = v => Math.round(v * 100) + '%', knob = (k, label, min, max, step, format, tip) => ({k: HIGHWAY[k], label, min, max, step, value: SplatTide.HIGHWAY[k], format, tip, when, neutral: false, lfo: false}), pick = (k, label, options, tip) => ({k: HIGHWAY[k], type: 'chips', seg: true, label, options, value: SplatTide.HIGHWAY[k], tip, when}), ONOFF = [['on', 'On'], ['off', 'Off']];
    const live = (k, label, min, max, step, value, format, tip, w = when) => ({k, label, min, max, step, value, format, tip, when: w, neutral: false}), lined = () => when() && (V.bare === 'line' || V.bare === 'dots'), grid = () => when() && V.bare === 'grid', drawn = () => when() && V.bare === 'line', dotted = () => when() && V.bare === 'dots', metres = v => (v < 10 ? v.toFixed(v < 1 ? 2 : 1) : Math.round(v)) + ' m';
    tabs[0].groups.splice(1, 0, {name: 'Buildings and signs', open: true, rows: [      // (these change what is drawn, nothing is built again)
      {k: 'bare', type: 'chips', seg: true, label: 'Buildings', options: [['full', 'Full'], ['line', 'Lines'], ['dots', 'Points'], ['grid', 'Grid'], ['none', 'None']], value: 'full', tip: 'Lines: only the edges of the towers, as lines of light. Points: the same edges made of points, which everything in Motion, Light and Camera works on as on all other points. Grid: the towers are gone, and a grid of light lies under the road. None: only gone; in both their signs hang in the air.', when},
      {type: 'color', when: () => lined() && V.linecol !== 'many', colors: [{k: 'c_line', label: 'Line colour', value: '#7fd4ff'}]},
      {k: 'linecol', type: 'chips', seg: true, label: 'Colours', options: [['one', 'One'], ['many', 'Neon']], value: 'one', tip: 'Neon: every tower has a colour of its own.', when: lined},
      live('linelit', 'Brightness', 0, 2, .05, .6, pct, '', lined),
      live('linew', 'Thickness', .5, 30, .1, 1.2, v => v.toFixed(1) + ' px', '', drawn),
      live('linesoft', 'Glow', 0, 1, .01, 0, v => v ? pct(v) : 'off', 'Light round each line. The thicker the line, the wider.', drawn),
      live('dotwide', 'Thickness', 0, 5, .01, .12, metres, 'How far the points stray from the edge they belong to. 0: a string of points. Large: a loose cloud along each edge.', dotted),
      live('dots', 'Density', .1, 8, .1, 2, v => v.toFixed(1) + '×', 'How many points there are along the edges.', dotted),
      live('dotpx', 'Point size', .5, 10, .1, 1.8, v => v.toFixed(1) + ' px', 'Of these points alone. Point size for all of them works on it too.', dotted),
      live('linenear', 'Larger near by', 0, 4, .05, .6, v => v ? pct(v) : 'off', 'How much thicker lines get, and how much larger points, where a tower is close to you.', lined),
      live('linefloor', 'Floor lines', 0, 1, .01, .12, v => v ? pct(v) : 'none', 'Lines round the towers at some of their floors, besides their edges.', lined),
      {k: 'linethru', type: 'chips', seg: true, label: 'See through', options: ONOFF, value: 'off', tip: 'On: the towers hide nothing, so you see all the lines behind them too.', when: lined},
      {type: 'color', when: grid, colors: [{k: 'c_gf', label: 'Grid colour', value: '#38c6ff'}]},
      live('gflit', 'Brightness', 0, 3, .05, 1.8, pct, '', grid),
      live('gfcell', 'Square size', 4, 60, 1, 14, metres, 'How wide one square of the grid is.', grid),
      live('gfwide', 'Line width', .05, 2, .01, .35, metres, '', grid),
      live('gfglow', 'Glow', 0, 2, .05, .8, v => v ? pct(v) : 'off', 'Light on the floor beside each line.', grid),
      live('gffine', 'Fine lines', 0, 1, .01, .3, v => v ? pct(v) : 'none', 'Thin lines inside the squares.', grid),
      live('gflow', 'Below the road', 1, 46, .5, 10.5, metres, 'How far under the road the grid lies. Where the road dips lower than that, it runs through the grid.', grid),
      live('gfshine', 'Reflections', 0, 1.5, .05, .35, v => v ? pct(v) : 'off', 'How clearly the floor mirrors the road, the signs and the traffic.', grid),
      live('gfrun', 'Running lights', 0, 1, .01, 0, v => v ? pct(v) : 'none', 'On how many of the lines a light runs along.', grid),
      live('gfsp', 'Their speed', 0, 4, .05, 1, v => v.toFixed(2) + '×', '', () => grid() && V.gfrun > 0),
      {type: 'sub', text: 'Outlines with distance', when: lined},
      live('linefar', 'Fades', 0, 1, .01, 0, v => v ? pct(v) : 'off', 'How much of the outlines is gone far away. 100%: nothing is left beyond the distances below.', lined),
      live('linefrom', 'Begins at', 0, 400, 5, 40, metres, 'Up to here the outlines are whole.', () => lined() && V.linefar > 0),
      live('lineover', 'Over', 5, 800, 5, 260, metres, 'How long the way is on which they fade.', () => lined() && V.linefar > 0),
      live('linehaze', 'Hidden by haze', 0, 1, .01, 1, v => v ? pct(v) : 'off', '100%: the air covers them as it covers everything. 0: they shine through it as if it were not there.', lined),
      {type: 'sub', text: 'Signs', when},
      {k: 'boards', type: 'chips', seg: true, label: 'Boards', options: ONOFF, value: 'on', tip: 'Off: of the signs on the towers only the glowing letters are left, without the panel behind them. Video walls go too.', when},
      live('floaty', 'Floating signs', 0, 1, .01, 0, v => v ? String(Math.round(v * 420)) : 'none', 'Neon signs that hang in the air on both sides of the road and over it.'),
      live('floatbob', 'Bobbing', 0, 2, .05, .35, v => v ? v.toFixed(2) + ' m' : 'off', 'How far they float up and down.', () => when() && V.floaty > 0),
    ]}, {name: 'Road and city', open: true, rows: [
      {type: 'note', text: 'Each change here builds the road and the city again, which takes a few seconds.', when},
      {type: 'buttons', when, buttons: [{label: 'New city', onClick: () => set('hwseed', 1 + Math.floor(Math.random() * 999))}, {label: 'As in Blender', onClick: () => { for (const k in HIGHWAY) set(HIGHWAY[k], SplatTide.HIGHWAY[k]); }}]},
      knob('seed', 'City number', 1, 999, 1, v => v === 31 ? '31, yours' : String(v), 'Every number is another city by the same rules: other towers, other signs, other traffic. 31 is the one you made in Blender.'),
      {type: 'sub', text: 'Road', when},
      knob('hills', 'Hills', 0, 2, .05, pct, 'How high the road climbs and how deep it dips. 100%: as in Blender. 0: level.'),
      knob('bends', 'Bends', 0, 1.6, .05, pct, 'How far the road swings to either side. 0: dead straight.'),
      pick('roads', 'Other roads', [['all', 'All'], ['cross', 'Crossing'], ['beside', 'Beside'], ['none', 'None']], 'Crossing: the flyovers, the ramp and the exit. Beside: the two roads that keep pace on either side.'),
      pick('hall', 'Gallery', ONOFF, 'The stretch under a concrete roof, open to the city on the left.'),
      pick('tunnel', 'Tunnel', ONOFF, 'The round tunnel toward the end.'),
      knob('gates', 'Gates', 0, 2, .25, v => v ? pct(v) : 'none', 'How closely the black portals with their amber lines follow each other.'),
      {type: 'sub', text: 'City', when},
      knob('tall', 'Tower height', .4, 1.8, .05, pct, ''),
      knob('dense', 'How close', .4, 1.6, .05, pct, 'How closely the towers stand. Fewer let you see farther, more shut the road in.'),
      knob('signs', 'Signs', 0, 2, .05, v => v ? pct(v) : 'few', 'How many signs hang on the towers.'),
      pick('hue', 'Neon colours', [['own', 'Yours'], ['cold', 'Cold'], ['warm', 'Warm'], ['pink', 'Pink'], ['green', 'Green']], 'Yours: the mix you made in Blender. The signs light the road, the walls and the fog, so those change with them.'),
    ]});
  }

  Object.assign(SplatTide, {SCENES: LIST, MADE, homeOf, HW_KEYS, howBuilt, build, sceneRows, highwayRows, traits, flies});
})();
