/* Splat Tide's places: the list to choose from, how each one made in code is built, and the controls that belong to a place. Shared by the
   gallery page and the studio's layer, so a new place added here turns up in both. */
'use strict';
(() => {
  /* the scenes made in code: what builds each, the look it opens with, and the number of that look: a new number lays it on once more when a link asks for it (?scene=sakura).
     soft: light enough to open as Splats on a phone too. base: the same place as another one, seen in another way (sets: what makes the difference) */
  const MADE = {alley: {make: 'makeAlley', start: 'Building the alley…', look: 'Neon alley', no: '2'}, gravity: {make: 'makeGravity', start: 'Building the gravity alley…', look: 'Gravity alley', no: '1'}, sakura: {make: 'makeSakura', start: 'Planting the hill…', look: 'Sakura hill', no: '2'}, bending: {make: 'makeBending', start: 'Building the bending alley…', look: 'Curling alley', no: '1'}, bamboo: {make: 'makeBamboo', start: 'Growing the forest…', look: 'Bamboo forest', no: '1'}, dunes: {make: 'makeDunes', start: 'Piling up the sand…', look: 'Sand dunes', no: '1'}, skyline: {make: 'makeSkyline', start: 'Building the towers…', look: 'Skyline', no: '2', soft: true}, dusk: {make: 'makeDusk', start: 'Building Fog City…', look: 'Fog City Dusk', no: '3', soft: true}, highway: {make: 'makeHighway', start: 'Building the highway…', look: 'Neon Highway', no: '2', soft: true, sets: {bare: 'full'}}, subway: {make: 'makeSubway', start: 'Building the subway…', look: 'Subway', no: '1', soft: true}, map: {make: 'makeMap', start: 'Drawing the map…', look: 'Modern map', no: '1', soft: true}, corridor: {make: 'makeCorridor', start: 'Building the corridor…', look: 'Point corridor', no: '1', soft: true}, grid: {base: 'highway', make: 'makeHighway', start: 'Building the highway…', look: 'Highway on a grid', no: '1', soft: true, sets: {bare: 'grid'}}};
  // more ways to ask for one of them in a link: the scene, and the look it opens with
  const LINKS = {mapblue: ['map', 'Blueprint'], mapglass: ['map', 'Glass spectrum'], mapbeads: ['map', 'Spectrum in points'], mapboth: ['map', 'Glass and points'], mapnames: ['map', 'Modern map with names'], mapflash: ['map', 'Modern map, streets flash'], maptracked: ['map', 'Modern map tracked'], maphills: ['map', 'Modern map in the hills'], mapscan: ['map', 'Modern map scans'], mapdive: ['map', 'Modern map, down and up'], mapabove: ['map', 'Modern map from above'], maptowers: ['map', 'Modern map among towers'], mappoints: ['map', 'Modern map of points'], skyscan: ['skyline', 'Skyline scans'], cityscan: ['dusk', 'Fog City scans'], roadscan: ['highway', 'Highway scans'], curl: ['bending', 'Curling alley'], twist: ['bending', 'Twisting alley'], minimal: ['highway', 'Minimal highway'], signs: ['highway', 'Signs only'], points: ['highway', 'Highway of points'], shutter: ['highway', 'Slow shutter drive'], trails: ['highway', 'Light trails'], platform: ['subway', 'Subway platform'], redline: ['subway', 'Subway light trails'], citytrails: ['dusk', 'Fog City light trails'], cityshutter: ['dusk', 'Fog City slow shutter'], bluecorridor: ['corridor', 'Blue corridor'], corridorturn: ['corridor', 'Turning corridor']};
  for (const id of SplatTide.HELD) delete MADE[id];      // (not on the live site yet: controls.js)
  const baseOf = id => MADE[id] && MADE[id].base || id;

  /* [id, name, a line about it, the heading it stands under, its picture] */
  const CODE = 'Made in code', SCENES = [
    ['jungle', 'Jungle path', 'Millions of points, walked in a loop', 'From a file', 'daylight'],
    ['mine', 'Your file', 'A splat or point cloud of your own', 'From a file', ''],
    ['subway', 'Subway', 'A ride through light rings and stations', CODE, 'subway'],
    ['corridor', 'Corridor', 'Blocks that slide, edges and running light', CODE, 'point-corridor'],
    ['highway', 'Neon Highway', 'A wet road through a city of signs', CODE, 'neon-highway'],
    ['grid', 'Highway on a grid', 'The same road over a grid of light', CODE, 'highway-on-a-grid'],
    ['map', 'Modern map', 'A drawn map with a city of glass on it', CODE, 'modern-map'],
    ['dusk', 'Fog City Dusk', 'High over an avenue of towers', CODE, 'fog-city-dusk'],
    ['skyline', 'Skyline', 'Towers in fog that glows from below', CODE, 'skyline'],
    ['alley', 'Neon alley', 'A narrow street of signs after rain', CODE, 'neon-alley'],
    ['bending', 'Bending alley', 'It curls up over your head', CODE, 'curling-alley'],
    ['gravity', 'Gravity alley', 'Some corners turn up a wall', CODE, 'gravity-alley'],
    ['sakura', 'Sakura hill', 'Cherry blossom in evening light', CODE, 'sakura-hill'],
    ['bamboo', 'Bamboo', 'Low sun through a forest', CODE, 'bamboo-forest'],
    ['dunes', 'Dunes', 'Sand blowing off the crests', CODE, 'sand-dunes'],
  ].filter(o => !SplatTide.HELD.includes(o[0]));
  /* the presets made for one place: choosing one goes there. All others (lenses, scans, X-ray…) work anywhere and leave you where you are */
  const FITS = {jungle: ['Tide', 'Daylight'], alley: ['Neon alley'], gravity: ['Gravity alley'], sakura: ['Sakura hill'], bending: ['Curling alley', 'Twisting alley', 'Faulty alley'], bamboo: ['Bamboo forest'], dunes: ['Sand dunes'], skyline: ['Skyline', 'Skyline scans'],
    dusk: ['Fog City Dusk', 'Fog City ring', 'Fog City wrung', 'Fog City slow shutter', 'Fog City light trails', 'Fog City scans'], grid: ['Highway on a grid'], highway: ['Neon Highway', 'Minimal highway', 'Highway of points', 'Signs only', 'Slow shutter drive', 'Light trails', 'Highway scans'],
    map: ['Modern map', 'Blueprint', 'Glass spectrum', 'Spectrum in points', 'Glass and points', 'Modern map with names', 'Modern map in the hills', 'Modern map tracked', 'Modern map, streets flash', 'Modern map scans', 'Modern map among towers', 'Modern map from above', 'Modern map, down and up', 'Modern map of points'],
    subway: ['Subway', 'Subway platform', 'Subway light trails'], corridor: ['Point corridor', 'Blue corridor', 'Turning corridor']};
  const placeOf = name => { const p = Object.keys(FITS).find(k => FITS[k].includes(name)); return p && SCENES.some(s => s[0] === p) ? p : null; };
  // where the page's files are (the studio says so itself)
  const pics = id => { const s = SCENES.find(o => o[0] === id); return s && s[4] ? (SplatTide.home || '') + 'presets/' + s[4] + '.jpg' : null; };

  /* the rows for choosing a place. o: { V (the panel's values), set(k, v), look(name) (lays a preset on), coarse, open() (choose a file), turn(), note (rows of the page's own under the picker) } */
  function sceneRows(o) {
    const V = o.V;
    return [
      {k: 'source', type: 'chips', gallery: true, label: 'Scene', change: 'Change scene', options: SCENES.map(s => s.slice(0, 4)), value: 'jungle', pics, lfo: false,
        onPick(id) {
          if (id === 'mine') { if (!o.has()) o.open(); return; }
          const m = MADE[id], keep = V.scenelook === 'keep';
          if (keep) { if (m && m.sets && (m.base || V.bare === 'grid')) for (const k in m.sets) o.set(k, m.sets[k]); return; }
          o.look(m ? m.look : 'Tide'); if (o.coarse && m && !m.soft) o.set('mode', 'points');
        }},
      {k: 'scenelook', type: 'chips', seg: true, label: 'Opens with', options: [['own', 'Its own look'], ['keep', 'Your settings']], value: 'own', tip: 'Its own look: a scene opens as in its picture, with the preset made for it. Your settings: only the place changes, and the colours, light, lens and effects you have now stay on.'},
      {k: 'blocks', type: 'chips', seg: true, label: 'City blocks', options: [['varied', 'Varied'], ['even', 'All alike']], value: 'varied', when: () => V.source === 'dusk', tip: 'Varied: small and large blocks, some built right across a street, with narrow and very wide towers. All alike: the city as it was made in Blender. A change builds the city again, which takes a moment.'},
      ...(o.note || []),
      {type: 'buttons', buttons: [{label: 'Open a file…', onClick: () => o.open()}, {label: 'Turn it upright', onClick: () => o.turn()}]},
      {type: 'note', text: 'Open or drop a Gaussian splat or point cloud (.ply or .spz). It stays in this browser. If it lies on its side, press Turn it upright. The scenes made in code are built and lit in your browser, which takes a few seconds, and go on for ever.'},
    ];
  }

  /* the highway's own controls (highway.js): each change builds the road and the city again, a moment after you let go */
  const HW = {seed: 'hwseed', hills: 'hwhills', bends: 'hwbends', tall: 'hwtall', dense: 'hwdense', signs: 'hwsigns', roads: 'hwroads', hall: 'hwhall', tunnel: 'hwtunnel', gates: 'hwgates', hue: 'hwhue'}, HL = {seed: 'hlseed', width: 'hlwidth', height: 'hlheight', lanes: 'hllanes', length: 'hllength', cuts: 'hlcuts'}, MP = {plan: 'mpplan', seed: 'mpseed', lines: 'mplines', towers: 'mptowers', blocks: 'mpblocks'}, HW_KEYS = [...Object.values(HW), ...Object.values(MP), ...Object.values(HL)];
  const highwayHow = V => Object.fromEntries(Object.entries(HW).map(([k, v]) => [k, V[v]]));
  const mapHow = V => ({...Object.fromEntries(Object.entries(MP).map(([k, v]) => [k, V[v]])), relief: V.mode === 'points' ? V.mprelief : 0});      // (points have their height built in; as lines and glass the city takes it live)
  // the modern map's own controls (mapview.js; those of the last group draw another map: map.js)
  function mapGroups(o) {
    const V = o.V, when = () => V.source === 'map', splats = () => when() && V.mode !== 'points', pct = v => Math.round(v * 100) + '%', off = v => v ? pct(v) : 'off', dive = () => when() && V.mpdive === 'on', hand = () => when() && V.mpdive !== 'on', ONOFF = [['on', 'On'], ['off', 'Off']];
    const TU = () => when() && V.mplook === 'spectrum', MADE_OF = [['same', 'As above'], ['solid', 'Solid'], ['points', 'Points'], ['both', 'Both']], pts = v => v === 'points' || v === 'both', DOT = () => when() && (pts(V.mptow) || pts(V.mpstr) || V.mpsk > 0 && pts(V.mpskas) || V.mode === 'points' && (V.mplook === 'spectrum' || V.mpsk > 0)), OWN = () => when() && (V.mode !== 'points' || V.mplook === 'spectrum' || V.mptow === 'solid' || V.mptow === 'both'), NM = () => when() && V.mpnames > 0, FL = () => when() && V.mpfl > 0, live = (k, label, min, max, step, value, format, tip, w = splats) => ({k, label, min, max, step, value, format, tip, when: w, neutral: false}), pick = (k, label, options, value, tip, w = splats) => ({k, type: 'chips', seg: true, label, options, value, tip, when: w}), knob = (k, label, min, max, step, format, tip) => ({k: MP[k], label, min, max, step, value: SplatTide.MAP[k], format, tip, when, neutral: false, lfo: false});
    return [{name: 'Over the map', open: true, rows: [
      pick('mpdive', 'Up and down by itself', ONOFF, 'off', 'On: the camera hangs over the map for a moment, comes down between the towers, flies through them and goes up again, over and over. Off: you set the height below.', when),
      live('mpdivet', 'Once takes', 10, 180, 1, 60, v => v + ' s', 'From the top, down, through the city and back to the top.', dive),
      live('mpover', 'From above', 0, 1, .001, .3, v => v ? pct(v) : 'between the towers', '100%: straight above, the map is a flat drawing. 0: down on the way between the towers.', hand),
      live('mpheight', 'Height at the top', .4, 2, .01, 1, pct, 'Lower: you see less of the map, larger.', when),
      {type: 'buttons', when: dive, buttons: [{label: 'Start at the top', onClick: () => o.top && o.top()}]},
    ]}, {name: 'Names', open: true, rows: [
      live('mpnames', 'Brightness', 0, 2, .01, .9, off, 'The names of districts, freeways, streets, water, parks and towers, written on the map. The city is invented, and so are its names.', when),
      live('mpnsize', 'Size', .5, 3, .05, 1, v => v.toFixed(2) + '×', 'Larger letters leave room for fewer names: the less important ones step aside.', NM),
      live('mpnmany', 'How many', 0, 1, .01, 1, pct, 'Lower: fewer names of every kind.', NM),
      live('mpnedge', 'Dark edge', 0, 1, .01, .95, off, 'Darkens the streets right round each letter, so that it can be read.', NM),
      {type: 'sub', text: 'What is named', when: NM},
      ...[['mpntown', 'Districts', ''], ['mpnway', 'Freeways', ''], ['mpnstreet', 'Streets', 'Side streets get theirs when you are close.'], ['mpnplace', 'Water, parks, hills', 'The airport too.'], ['mpntower', 'Towers', 'The name of a tall tower over its roof, and how high it is.']].map(([k, l, tip]) => pick(k, l, ONOFF, 'on', tip, NM)),
      {type: 'sub', text: 'How they look', when: NM},
      pick('mpnlay', 'Written', [['pin', 'On pins, facing you'], ['flat', 'Lying on the map']], 'pin', 'On pins: a thin line stands on the place, with the name at its top, always turned to you. Towers have theirs on the roof either way.', NM),
      live('mpnpin', 'Pin height', .3, 3, .05, 1, v => v.toFixed(2) + '×', 'Higher pins lift the names clear of the houses.', NM),
      pick('mpnface', 'Letters', [['clean', 'Clean'], ['narrow', 'Narrow'], ['type', 'Typewriter'], ['book', 'Book']], 'clean', '', NM),
      {type: 'color', when: NM, colors: [{k: 'c_mpname', label: 'Names', value: '#ffffff'}, {k: 'c_mpnwater', label: 'Water, parks, hills', value: '#7cc4ff'}, {k: 'c_mpntower', label: 'Towers', value: '#d8f2ff'}]},
      {k: 'mpnown', type: 'text', label: 'Your own district names', value: '', maxLength: 1200, placeholder: 'With commas between them', when: NM},
    ]}, {name: 'Solid and points', open: true, rows: [
      pick('mptow', 'Towers and houses', MADE_OF, 'same', 'Glass, points or both on top of each other, whatever Drawn as says. So points and solid things can stand in one picture.', when),
      pick('mpstr', 'Streets', MADE_OF, 'same', 'The streets, with the rings, routes and small print.', when),
      pick('mpskas', 'Schematic', MADE_OF, 'same', '', () => when() && V.mpsk > 0),
      live('mpptn', 'How many points', .1, 4, .05, 1, v => v.toFixed(2) + '×', 'For what is made of points here. With Drawn as Points and towers in one colour, streets and towers go by Points and Size above instead.', DOT),
      live('mppts', 'Point size', .4, 5, .05, 1, v => v.toFixed(2) + '×', '', DOT),
      live('mpptb', 'Point brightness', .1, 3, .05, 1, v => v.toFixed(2) + '×', '', DOT),
      live('mpptl', 'Loose', 0, 6, .05, 0, v => v ? v.toFixed(2) + '×' : 'off', 'The points let go of what they belong to and hover round it.', DOT),
      {type: 'note', text: 'How these points move is set under Motion: drift, rise, shimmer, wind and gusts.', when: DOT},
    ]}, {name: 'Mirror', open: true, rows: [
      live('mpmir', 'Reflections', 0, 2, .01, 0, off, 'The ground is polished like dark glass: towers and lights hang down into it. Strongest on level ground, and seen from low down.', when),
      live('mpmirr', 'Blurred', 0, 3, .05, 1, v => v.toFixed(2) + '×', '0: a perfect mirror. Higher: polished stone, the light draws out downward.', () => when() && V.mpmir > 0),
      live('mpmirp', 'Worn patches', 0, 1, .01, .6, off, 'Some parts of the ground are duller than others.', () => when() && V.mpmir > 0),
      live('mpmirw', 'Ripples', 0, 3, .05, .3, off, 'The reflection trembles sideways, as in water.', () => when() && V.mpmir > 0),
    ]}, {name: 'Schematic', open: true, rows: [
      live('mpsk', 'Brightness', 0, 2, .01, 0, off, 'Faint lines that go on past the edges of the towers, with small frames and marks in the air, as on an architect\'s drawing.', when),
      live('mpskn', 'How many', 0, 1, .01, .7, pct, '', () => when() && V.mpsk > 0),
      pick('mpskhow', 'They come', [['own', 'Draw themselves'], ['beat', 'On the beat'], ['still', 'Always there']], 'own', 'Draw themselves: each line runs out from its tower, stays a while and fades. On the beat: a new set each beat.', () => when() && V.mpsk > 0),
      live('mpsksp', 'Speed', .1, 4, .05, 1, v => v.toFixed(2) + '×', '', () => when() && V.mpsk > 0 && V.mpskhow === 'own'),
      live('mpskw', 'Thickness', .4, 4, .05, .9, v => v.toFixed(2) + '×', '', () => when() && V.mpsk > 0),
      {type: 'color', when: () => when() && V.mpsk > 0, colors: [{k: 'c_mpsk', label: 'Lines', value: '#dfe9f2'}]},
    ]}, {name: 'Relief', open: true, rows: [
      live('mprelief', 'Height of the land', 0, 3, .01, 1, off, 'Hills, ridges and valleys that streets, houses and towers follow. Off: the city lies flat. The coast, the airfield and the river valley stay low. In Points a change builds the city again, which takes a moment.', when),
      live('mpcont', 'Contour lines', 0, 2, .01, .6, off, 'Lines that join places of the same height, as on a map for walkers.', () => splats() && V.mprelief > 0),
      live('mpshade', 'Light on the slopes', 0, 2, .01, .3, off, 'The sides of the hills that face north-west catch some light.', () => splats() && V.mprelief > 0),
      {type: 'color', when: () => splats() && V.mprelief > 0, colors: [{k: 'c_mpland', label: 'Land', value: '#4f9fd0'}]},
    ]}, {name: 'Streets that flash', open: true, rows: [
      live('mpfl', 'Brightness', 0, 4, .05, 0, off, 'A street lights up and fades, and its light falls on the houses, towers and streets round it. Fast flashing can be uncomfortable, and can trigger seizures in people sensitive to it.', when),
      pick('mpfwhen', 'They come', [['own', 'On their own'], ['beat', 'Beat'], ['bar', 'Bar'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat'], ['press', 'Only when pressed']], 'own', 'Street flash (key N) always sets some off.', FL),
      live('mpfrate', 'Flashes a second', .1, 4, .05, 1, v => v.toFixed(2), '', () => FL() && V.mpfwhen === 'own'),
      live('mpfn', 'At a time', 1, 6, 1, 2, String, '', () => FL() && V.mpfwhen !== 'own'),
      live('mpflen', 'A flash lasts', .1, 6, .05, 1.6, v => v.toFixed(2) + ' s', '', FL),
      pick('mpfhow', 'It lights up', [['run', 'Spreads'], ['all', 'All at once']], 'run', 'Spreads: from one spot to both ends of the street, very fast.', FL),
      pick('mpfkind', 'Which streets', [['any', 'Any'], ['main', 'Main'], ['side', 'Side']], 'any', '', FL),
      live('mpflong', 'How long a stretch', 10, 200, 5, 70, v => Math.round(v * 4) + ' m', '', FL),
      live('mpfreach', 'Lights up', 1, 40, .5, 14, v => Math.round(v * 4) + ' m', 'How far from the street things still catch its light.', FL),
      live('mpfwide', 'Width', .3, 6, .05, 1, v => v.toFixed(2) + '×', '', FL),
      live('mpfhaze', 'Haze', 0, 4, .05, 1, off, 'How much the air over the street lights up.', FL),
      {type: 'color', when: FL, colors: [{k: 'c_mpfl', label: 'Flash', value: '#bfe4ff'}]},
      {type: 'buttons', when: FL, buttons: [{label: 'Flash now', onClick: () => o.street && o.street()}]},
    ]}, {name: 'Events in the city', open: true, rows: [
      live('mpev', 'Brightness', 0, 2, .01, 1, off, 'Cars that race by, planes, towers that flare up, lights that leap from tower to tower. The Tracker can follow them: Tracker, Lock onto, City events.', when),
      pick('mpevwhen', 'They come', [['own', 'On their own'], ['beat', 'Beat'], ['bar', 'Bar'], ['kick', 'Bass hit'], ['snare', 'Snare hit'], ['hat', 'Hi-hat'], ['press', 'Only when pressed']], 'own', 'Event (key D) always brings some.', () => when() && V.mpev > 0),
      live('mpevn', 'How many', 1, 16, 1, 6, String, 'On their own: about so many at a time. On a bar: so many each time. On a beat or a hit: a quarter of that.', () => when() && V.mpev > 0),
      live('mpevsp', 'Speed', .1, 3, .05, 1, v => v.toFixed(2) + '×', 'How fast one follows the other, and how fast they move.', () => when() && V.mpev > 0 && V.mpevwhen === 'own'),
      live('mpevsize', 'Size', .3, 3, .05, 1, v => v.toFixed(2) + '×', '', () => when() && V.mpev > 0),
      ...[['mpevcar', 'Cars', 'One bright car on a freeway, its light behind it.'], ['mpevplane', 'Planes', 'One crosses over the roofs, with a line down to the ground below it.'], ['mpevbeacon', 'Beacons', 'The top of a tower flares up, and rings spread from it.'], ['mpevarc', 'Arcs', 'A light leaps from one tower to another.']].map(([k, l, tip]) => pick(k, l, ONOFF, 'on', tip, () => when() && V.mpev > 0)),
      {type: 'color', when: () => when() && V.mpev > 0, colors: [{k: 'c_mpev', label: 'Events', value: '#ffb469'}]},
      {type: 'buttons', when: () => when() && V.mpev > 0, buttons: [{label: 'Event now', onClick: () => o.event && o.event()}]},
    ]}, {name: 'Colours of the map', open: true, rows: [
      {type: 'color', when, colors: [{k: 'c_mpglass', label: 'Towers', value: '#3fc3ee'}, {k: 'c_mphouse', label: 'Houses', value: '#3fc3ee'}, {k: 'c_mpmain', label: 'Main streets', value: '#ffffff'}, {k: 'c_mpline', label: 'Side streets', value: '#ffffff'}, {k: 'c_mpkerb', label: 'Kerbs', value: '#ffffff'}, {k: 'c_mptext', label: 'Small print', value: '#ffffff'}, {k: 'c_mproute', label: 'Routes', value: '#4a9dff'}]},
      {type: 'color', when: () => splats() && V.mprun > 0, colors: [{k: 'c_mprun', label: 'Lights', value: '#bfe6ff'}]},
    ]}, {name: 'Streets', open: true, rows: [
      live('mplit', 'All streets', 0, 2, .01, 1, off, 'How much you see of all the streets together. Over 100% they shine.'),
      live('mptrunk', 'Main streets', 0, 2, .01, 1, off, 'The few thick ones that run right through the map. You fly along one of them.'),
      live('mplink', 'Side streets', 0, 2, .01, 1, off, 'All other streets of the grid. In Wandering lines: the ones that join one hub to the next.'),
      live('mpfine', 'Kerbs and paths', 0, 2, .01, 1, off, 'The thin line round every block, the paths in the parks, the banks of the river. In Wandering lines: the many thin ones that spread out from every hub.'),
      live('mpw', 'Thickness', .2, 4, .05, 1, v => v.toFixed(2) + '×', ''),
      {type: 'sub', text: 'How many', when: splats},
      live('mplinkn', 'Side streets shown', 0, 1, .01, 1, off, 'Lower: some of them are left out, the rest stay as they are.'),
      live('mpfinen', 'Kerbs and paths shown', 0, 1, .01, 1, off, 'Lower: some of them are left out, the rest stay as they are.'),
      {type: 'sub', text: 'Where you see them', when: splats},
      live('mpnear', 'Close to you', 0, 2, .01, 1, off, 'How much you see of the streets right under and before you.'),
      live('mpaway', 'Far away', 0, 3, .01, 1, off, 'How much you see of the streets in the distance.'),
      live('mphide', 'Hidden by towers', 0, 1, .01, .6, off, 'Off: the streets show through the glass. 100%: a tower hides what lies behind it.'),
      live('mpfar', 'Map reaches', 60, 500, 5, 230, v => Math.round(v * 4) + ' m', 'How far everything goes on before it is lost in the dark, the towers too.'),
    ]}, {name: 'Stations', open: true, rows: [
      live('mpdot', 'White squares', 0, 1, .01, 0, off, 'Stations, as on a metro plan: one where two main streets cross. In Wandering lines also many small ones along the way.'),
      live('mpdots', 'Size', .3, 4, .05, 1, v => v.toFixed(2) + '×', ''),
      live('mpmany', 'Small ones', 0, 1, .01, .7, off, 'How many of the small ones there are.', () => splats() && V.mpplan === 'free'),
    ]}, {name: 'Lights and drawings', open: true, rows: [
      {type: 'sub', text: 'Lights on the streets', when: splats},
      live('mprun', 'Running lights', 0, 1, .01, .3, off, 'On how many of the streets a light runs along, like trains on a plan. They go on running when the streets themselves are off.'),
      live('mprunsp', 'Their speed', 0, 5, .05, 1, v => v.toFixed(2) + '×', '', () => splats() && V.mprun > 0),
      live('mprunlen', 'Their length', .1, 4, .05, 1, v => v.toFixed(2) + '×', '', () => splats() && V.mprun > 0),
      {type: 'sub', text: 'Drawn over it', when: splats},
      live('mproute', 'Routes', 0, 2, .01, .8, off, 'The blue lines from tower to tower, and the ring each one ends in.'),
      live('mpring', 'Rings', 0, 2, .01, .6, off, 'Large thin circles round some of the towers.'),
      live('mptext', 'Small print', 0, 2, .01, 1, off, 'Codes and small numbers at the towers and markers.'),
      live('mpgrid', 'Survey grid', 0, 3, .01, 0, off, 'Long thin lines that lie aslant under everything.'),
    ]}, {name: 'Towers', open: true, rows: [
      pick('mplook', 'Their glass', [['box', 'One colour'], ['spectrum', 'Spectrum']], 'box', 'Spectrum: the same towers in glass of many colours that is lit from inside. The colours drift over the city, and the houses glitter in them.', when),
      live('mpeq', 'Moves with the music', 0, 2, .01, 0, off, 'The towers rise and fall like the bars of an equaliser: the first colour follows the low sounds, the last one the high ones. With no sound playing they follow the tempo.', TU),
      live('mpspray', 'Light rising', 0, 3, .01, .8, off, 'Light that streams up from the edges of each roof.', TU),
      live('mpsprayl', 'How far it rises', .1, 4, .05, 1, v => v.toFixed(2) + '×', '', () => TU() && V.mpspray > 0),
      live('mpsolid', 'Hides what is behind', 0, 1, .01, .7, off, 'Off: clear glass, everything shines through. 100%: only the front panes show.', TU),
      live('mpcvar', 'Mixed colours', 0, 1, .01, .22, off, 'How much neighbours differ in colour.', TU),
      live('mpcdrift', 'Colours drift', 0, 5, .05, 1, v => v ? v.toFixed(2) + '×' : 'off', 'The colours wander slowly over the city.', TU),
      {type: 'color', when: TU, colors: [{k: 'c_mpca', label: 'First colour', value: '#ff8a35'}, {k: 'c_mpcb', label: 'Second', value: '#ff6d8a'}, {k: 'c_mpcc', label: 'Third', value: '#8d78ff'}, {k: 'c_mpcd', label: 'Fourth', value: '#38b6ff'}]},
      live('mpglass', 'Glass', 0, 3, .01, .85, off, 'How bright the see-through towers are. Off: only their edges are left.', OWN),
      live('mpedge', 'Edges', 0, 2, .01, 1, off, '', OWN),
      live('mptall', 'Height', 0, 3, .01, 1, pct, 'Of all towers and houses. 0: they lie flat on the map.', OWN),
      live('mpstreak', 'Streaks', 0, 1, .01, .8, off, 'Upright bands inside the glass, brighter and darker.', OWN),
      live('mpfloor', 'Floors', 0, 2, .01, .7, off, 'A thin line at every floor.', OWN),
      live('mpfoot', 'Light at the foot', 0, 3, .01, 0, off, 'Where a tower stands on the ground, light gathers in the glass.', OWN),
      live('mpflat', 'Flat on the map', 0, 3, .01, 1.3, off, 'From straight above, before they rise: how much you see of the houses as shapes on the map.', () => OWN() && V.mprise === 'fly'),
      pick('mplow', 'Low houses', ONOFF, 'on', 'The blocks of small houses between the towers.', OWN),
      pick('mprise', 'They rise', [['fly', 'As you come down'], ['stay', 'Always there']], 'fly', 'As you come down: from the top the map is flat, and each tower comes up out of it at its own moment.', OWN),
    ]}, {name: 'Another map', open: true, rows: [
      {type: 'note', text: 'Each change here draws the map again, which takes a second or two.', when},
      {type: 'buttons', when, buttons: [{label: 'New map', onClick: () => o.set('mpseed', 1 + Math.floor(Math.random() * 999))}, {label: 'As it was', onClick: () => { for (const k in MP) o.set(MP[k], SplatTide.MAP[k]); }}]},
      pick('mpplan', 'Streets', [['grown', 'Grown city'], ['grid', 'City grid'], ['free', 'Wandering lines']], 'grown', 'Grown city: many small grids at different angles that met over time, with curving freeways, hills, a coast, a railway and an airfield, as in Los Angeles. City grid: avenues and streets that cross, with houses in every block, a river, a boulevard and parks. Wandering lines: the first drawing, thin lines that spread out from hubs.', when),
      knob('seed', 'Map number', 1, 999, 1, String, 'Every number is another city by the same rules.'),
      knob('lines', 'How dense', .4, 2, .05, pct, 'Grown city and City grid: more and smaller blocks. Wandering lines: more fine lines.'),
      knob('towers', 'Towers', 0, 2, .05, v => v ? pct(v) : 'none', 'How many towers stand in the city.'),
      knob('blocks', 'Houses', 0, 2, .05, v => v ? pct(v) : 'none', 'Grown city and City grid: below 50% some lots stay empty. Wandering lines: how many quarters of low houses there are.'),
    ]}];
  }
  function highwayGroups(o) { const V = o.V; const when = () => baseOf(V.source) === 'highway', pct = v => Math.round(v * 100) + '%', knob = (k, label, min, max, step, format, tip) => ({k: HW[k], label, min, max, step, value: SplatTide.HIGHWAY[k], format, tip, when, neutral: false, lfo: false}), pick = (k, label, options, tip) => ({k: HW[k], type: 'chips', seg: true, label, options, value: SplatTide.HIGHWAY[k], tip, when}), ONOFF = [['on', 'On'], ['off', 'Off']];
    const live = (k, label, min, max, step, value, format, tip, w = when) => ({k, label, min, max, step, value, format, tip, when: w, neutral: false}), lined = () => when() && (V.bare === 'line' || V.bare === 'dots'), grid = () => when() && V.bare === 'grid', drawn = () => when() && V.bare === 'line', dotted = () => when() && V.bare === 'dots', metres = v => (v < 10 ? v.toFixed(v < 1 ? 2 : 1) : Math.round(v)) + ' m';
    return [{name: 'Buildings and signs', open: true, rows: [      // (these change what is drawn, nothing is built again)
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
      {type: 'buttons', when, buttons: [{label: 'New city', onClick: () => o.set('hwseed', 1 + Math.floor(Math.random() * 999))}, {label: 'As in Blender', onClick: () => { for (const k in HW) o.set(HW[k], SplatTide.HIGHWAY[k]); }}]},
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
    ]}]; }

  /* the corridor's controls (corridor.js). Only the last group builds it again */
  const hallHow = V => Object.fromEntries(Object.entries(HL).map(([k, v]) => [k, V[v]]));
  function hallGroups(o) {
    const V = o.V, when = () => V.source === 'corridor', pct = v => Math.round(v * 100) + '%', off = f => v => v ? f(v) : 'off', x2 = v => v.toFixed(2) + '×', m = v => v.toFixed(1) + ' m';
    const live = (k, label, max, step, value, format, tip, w = when, min = 0) => ({k, label, min, max, step, value, format, tip, when: w, neutral: false}), seg = (k, label, options, value, tip, w = when) => ({k, type: 'chips', seg: true, label, options, value, tip, when: w}), sub = (text, w = when) => ({type: 'sub', text, when: w}), knob = (k, label, min, max, step, format, tip) => ({k: HL[k], label, min, max, step, value: SplatTide.HALL[k], format, tip, when, neutral: false, lfo: false});
    const runs = () => when() && V.hlrun > 0, balls = () => when() && V.hlball > 0, moves = () => when() && V.hlmove > 0, flash = () => when() && V.hlflash > 0;
    return [{name: 'Corridor', open: true, rows: [
      sub('Blocks'),
      live('hlmove', 'They move', 2.5, .05, .7, off(m), 'How far each block slides out of its wall and back in.'),
      live('hlmovesp', 'Speed', 4, .05, 1, v => v ? x2(v) : 'still', '', () => moves() && V.hlmoveon === 'own'),
      seg('hlmoveon', 'When', [['own', 'In their own time'], ['beat', 'Beat'], ['bar', 'Bar']], 'own', 'Beat and Bar follow the tempo: each block takes a new place every one to three of them.', moves),
      live('hlstep', 'Steps', 1.6, .05, 1, pct, 'How unevenly the blocks stand. 0: flat walls.'),
      seg('hlfloor', 'Floor', [['blocks', 'Blocks'], ['mirror', 'Flat mirror']], 'blocks', 'Flat mirror: a black polished floor that shows the walls upside down. How clearly is set under Wet floor.'),
      sub('Light on them'),
      live('hledge', 'Edges', 2.5, .05, 1, off(pct), 'The outline of every block.'),
      live('hlwire', 'Grid', 2.5, .05, .7, off(pct), 'Thin lines across the blocks.'),
      live('hlgrain', 'Grain', 2, .05, .45, off(pct), 'Single points that catch the light on the dark sides of the blocks. Only when the scene is drawn as Points.'),
      {type: 'color', when, colors: [{k: 'c_hledge', label: 'Edges and grid', value: '#e8f0ff'}]},
      sub('Streaks of light'),
      live('hlrun', 'Brightness', 3, .05, 0, off(pct), 'Long thin lights that run along the walls, closest together and brightest near the floor.'),
      live('hlrunsp', 'Speed', 1, .005, .08, v => v ? v.toFixed(2) + '×' : 'still', '', runs),
      live('hltail', 'Tail', 1, .01, .5, pct, 'Short: a spark that runs by. Long: the whole line glows.', runs),
      live('hlwall', 'Lights the walls', 3, .05, 1, off(pct), 'How much of their light falls on the blocks behind them.', runs),
      {type: 'color', when: runs, colors: [{k: 'c_hlrun', label: 'Streaks', value: '#1a78ff'}]},
      sub('Balls of light'),
      live('hlball', 'Brightness', 3, .05, 1, off(pct), 'Each runs round the front of its block, over and over.'),
      live('hlballsp', 'Speed', 8, .05, 1.5, v => v ? x2(v) : 'still', '', balls),
      sub('Flashes'),
      live('hlflash', 'Blocks that flash', 1, .01, 0, off(pct), 'How many blocks light up each time. Fast flashing can be uncomfortable, and can trigger seizures in people with photosensitive epilepsy.'),
      seg('hlflashon', 'When', [['own', 'In their own time'], ['beat', 'Beat'], ['bar', 'Bar']], 'own', '', flash),
    ]}, {name: 'Its shape', open: true, rows: [
      {type: 'note', text: 'Each change here builds the corridor again, which takes a moment.', when},
      {type: 'buttons', when, buttons: [{label: 'New blocks', onClick: () => o.set('hlseed', 1 + Math.floor(Math.random() * 999))}, {label: 'As it was', onClick: () => { for (const k in HL) o.set(HL[k], SplatTide.HALL[k]); }}]},
      knob('seed', 'Number', 1, 999, 1, String, 'Every number is another set of blocks.'),
      knob('width', 'Width', 5, 30, .5, m, ''), knob('height', 'Height', 4, 24, .5, m, ''),
      knob('lanes', 'Blocks side by side', 1, 6, 1, String, 'On each wall.'),
      knob('length', 'Block length', 4, 40, 1, m, 'On average.'),
      knob('cuts', 'Uneven', 0, 1, .05, pct, 'How often a block is cut into smaller ones.'),
    ]}];
  }
  const placeGroups = o => [...mapGroups(o), ...highwayGroups(o), ...hallGroups(o)];

  /* how a place is to be built (another answer = build it again), and building it: say(text) tells how far it is */
  const asOf = (id, V) => baseOf(id) === 'dusk' ? V.blocks || 'varied' : baseOf(id) === 'highway' ? JSON.stringify(highwayHow(V)) : id === 'map' ? JSON.stringify(mapHow(V)) : id === 'corridor' ? JSON.stringify(hallHow(V)) : '';
  const build = (id, V, say) => SplatTide[MADE[id].make]((t, k) => say(t + ' ' + Math.round(k * 100) + '%'), ...(baseOf(id) === 'highway' ? [highwayHow(V)] : id === 'map' ? [mapHow(V)] : id === 'corridor' ? [hallHow(V)] : baseOf(id) === 'dusk' && V.blocks === 'even' ? [22, true] : []));

  /* what the controls ask about the place that is shown (controls.js tabs). get(): the scene, or null */
  function about(get, V) {
    const has = f => () => { const c = get(); return !!c && !!f(c, c.store); };
    return {
      lamps: has((c, s) => s.who), bends: has(c => c.bend && !c.bend.warp), warps: has(c => c.bend && c.bend.warp), curves: has((c, s) => s.warps), falls: has((c, s) => s.loose && !s.blow), blows: has((c, s) => s.blow), sunmoves: has((c, s) => s.lit),
      slopes: () => { const c = get(); return !!c && (!!c.store.land || !!(c.cfg && c.cfg.walk)) && V().cam !== 'path'; }, dry: has((c, s) => s.dry && !s.road), road: has((c, s) => s.road && (!s.road.slab || V().hlfloor === 'mirror')), drives: has((c, s) => s.traffic), skies: has((c, s) => s.traffic && s.traffic.streams), shines: has((c, s) => s.glows),
      flies: has((c, s) => s.loop && s.loop.way && (s.loop.hilly || !c.floor)), sun: has((c, s) => s.sun), air: has((c, s) => s.air), mine: has((c, s) => !c.cfg && !s.always),
    };
  }
  Object.assign(SplatTide, {MADE, LINKS, SCENES, HW_KEYS, placeOf, baseOf, sceneRows, placeGroups, asOf, build, about});
})();
