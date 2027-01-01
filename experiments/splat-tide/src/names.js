/* Splat Tide: the names on the modern map: districts, freeways, streets, water, parks, hills, the airfield, and the tallest towers. In three steps:
     namesOf    what is called what, and where it is written. The city is invented, and so are its names; the same map number always gives the same ones. Like a map-maker it puts the important names first and
                leaves out whatever would run into them, and it does so for eight sizes of lettering (SIZES): seen from higher up letters are written larger so that they stay readable, and there is room for fewer
     sheetOf    the letters that are needed, drawn once into a picture with the browser's own typefaces (red: the letter, green: a soft dark edge round it)
     lettersOf  every letter that is in the picture now, one by one along its street, lying on the land or turned to you. mapview.js draws them */
'use strict';
(() => {
  const STEP = 16, MOST = 6000, SIZES = [0.5, 0.7, 1, 1.3, 1.7, 2.3, 3.1, 4.2], clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, ease = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const hash = (n, k) => { const v = Math.sin(n * 12.9898 + k * 78.233 + 0.137) * 43758.5453; return v - Math.floor(v); };
  const list = s => s.split(',').map(v => v.trim().toUpperCase());
  const TOWNS = list('Old Harbour,Northgate,Silver Park,Millbrook,Eastmoor,Saltmarket,Linden Hill,Foundry Quarter,Little Lisbon,Kingsway,Mariner Flats,Orchard Row,West Arches,Copper Town,Sundale,Canal Side,Belmont,The Yards,Fairlight,Queens Field,Glass Market,Southbank,Ashbury,Lantern Hill,Port Selma,Verona Heights,Clearwater,The Narrows,Tanner Square,Halcyon,Bright Corner,Cedar Grove,Weaver Town,Lower Mission,Opal District,Signal Hill');
  const STREETS = list('Harbour,Market,Station,Orchard,Mill,Central,Western,Canal,Olive,Linden,Mercer,Alder,Juniper,Cassia,Hawthorn,Beacon,Foundry,Mariner,Chestnut,Sycamore,Violet,Amber,Copper,Garnet,Delano,Marlowe,Winslow,Ellery,Prospect,Union,Liberty,Empire,Commerce,Exchange,Laurel,Magnolia,Cypress,Pacific,Atlantic,Meridian,Solano,Alvarado,Serrano,Valencia,Monterey,Cordova,Hudson,Carlisle,Bristol,Camden,Aldine,Lombard');
  const TOWERS = list('Meridian Tower,One Harbour,Atlas House,The Prism,Union Bank,Halcyon,Solaris,North Star,The Needle,Exchange Place,Lumen,Empire Court,The Beacon,Opal Tower,Marlowe Building,Kestrel,Glasshouse,Two Market,Vega,The Spire,Civic Centre,Mirador,Aurora,Continental,The Ledger,Zenith,Commerce One,Cobalt,Lantern,The Arc');
  const ROADS = [['HARBOUR FREEWAY', '9'], ['COAST FREEWAY', '1'], ['CENTRAL FREEWAY', '40'], ['ORCHARD FREEWAY', '12'], ['FOUNDRY FREEWAY', '77']], PARKS = list('Mercer Park,Linden Park,Exposition Green,Lake Park,Union Gardens,Botanic Garden'), HILLS = list('Lantern Hills,Silver Heights,Mount Alder,Eagle Ridge,Verona Hills');
  const FACES = {clean: '600 84px "Helvetica Neue", Inter, Helvetica, Arial, sans-serif', narrow: '600 84px "Avenir Next Condensed", "Helvetica Neue Condensed", "Arial Narrow", "Roboto Condensed", "Liberation Sans Narrow", sans-serif', type: '500 84px "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace', book: '500 84px Georgia, "Times New Roman", "DejaVu Serif", serif'};
  /* the kinds. cap: how high a capital is, in units; gap: the space between letters, in capitals; grow: how much of the growing with height it takes part in; hue: 0 names, 1 water and parks, 2 towers; lean: slanted, as water is on maps */
  const KINDS = {centre: {cap: 6, gap: 0.55, grow: 0.55, hue: 0, on: 'mpntown'}, town: {cap: 3.7, gap: 0.5, grow: 0.6, hue: 0, on: 'mpntown'}, water: {cap: 4.2, gap: 0.7, grow: 0.6, hue: 1, lean: 0.25, on: 'mpnplace'}, place: {cap: 2, gap: 0.22, grow: 1, hue: 1, on: 'mpnplace'}, hills: {cap: 3, gap: 0.6, grow: 0.7, hue: 1, lean: 0.2, on: 'mpnplace'}, way: {cap: 2, gap: 0.16, grow: 1, hue: 0, on: 'mpnway'}, main: {cap: 1.2, gap: 0.12, grow: 1, hue: 0, on: 'mpnstreet'}, side: {cap: 0.85, gap: 0.08, grow: 1, hue: 0, on: 'mpnstreet'}};
  const sizeAt = (K, s) => K.cap * (1 + (s - 1) * (s > 1 ? K.grow : 1));

  // ---------------------------------------------------------------- the picture of the letters
  const CW = 136, CH = 128, BASE = 92;
  function sheetOf(texts, face) {
    const all = [...new Set(texts.join(''))].sort(), cols = 12, rows = Math.ceil((all.length + 1) / cols), W = cols * CW, H = rows * CH, two = [0, 1].map(() => { const c = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), {width: W, height: H}), g = c.getContext('2d', {willReadFrequently: true}); g.font = FACES[face] || FACES.clean; g.textAlign = 'center'; g.fillStyle = g.strokeStyle = '#fff'; g.lineJoin = g.lineCap = 'round'; return g; }), [a, b] = two;
    const m = a.measureText('H'), cap = m.actualBoundingBoxAscent || 60, at = {}, wide = {};
    all.forEach((ch, i) => { const x = (i % cols + 0.5) * CW, y = Math.floor(i / cols) * CH + BASE; if (ch === ' ') { b.globalAlpha = 0.2; for (let w = 44; w >= 12; w -= 4) { b.lineWidth = w; b.beginPath(); b.moveTo(x - 16, y - cap / 2); b.lineTo(x + 16, y - cap / 2); b.stroke(); } b.globalAlpha = 1; at[ch] = [(i % cols) * CW / W, Math.floor(i / cols) * CH / H]; wide[ch] = 0.42 * cap; return; }      /* (between two words only the dark) */ a.fillText(ch, x, y); b.globalAlpha = 0.2; for (let w = 40; w >= 8; w -= 4) { b.lineWidth = w; b.strokeText(ch, x, y); } b.globalAlpha = 1; b.fillText(ch, x, y); at[ch] = [(i % cols) * CW / W, Math.floor(i / cols) * CH / H]; wide[ch] = a.measureText(ch).width; });
    for (const ch in wide) wide[ch] /= cap;
    const i = all.length, sx = (i % cols) * CW, sy = Math.floor(i / cols) * CH, solid = [(sx + CW / 2) / W, (sy + CH / 2) / H]; a.fillRect(sx + 40, sy + 40, CW - 80, CH - 80); b.fillRect(sx + 40, sy + 40, CW - 80, CH - 80);      // (a full patch, for thin lines)
    const p = a.getImageData(0, 0, W, H).data, q = b.getImageData(0, 0, W, H).data, px = new Uint8Array(W * H * 2); for (let k = 0; k < W * H; k++) { px[k * 2] = p[k * 4 + 3]; px[k * 2 + 1] = q[k * 4 + 3]; }
    return {W, H, px, at, wide, solid, cell: [CW / W, CH / H], w: CW / cap, h: CH / cap, up: (BASE - cap / 2 - CH / 2) / cap};      // (up: how far the middle of a cell lies above the middle of a capital)
  }

  // ---------------------------------------------------------------- what is called what, and where
  function namesOf(map, how) {
    const S = map.size, near = v => v - S * Math.round(v / S), seed = how.seed || 0, all = [], shuffled = (l, k) => l.map((v, i) => [hash(seed * 31 + i, k), v]).sort((a, b) => a[0] - b[0]).map(e => e[1]);
    const own = String(how.own || '').split(/[,;\n]/).map(v => v.trim().toUpperCase().slice(0, 40)).filter(Boolean).slice(0, 60), towns = [...own, ...shuffled(TOWNS, 1)], streets = shuffled(STREETS, 2), places = map.places;
    const straight = (kind, text, x, z, k = 1, turn = 0) => all.push({kind, text, k, x, z, line: null, C: Math.cos(turn), S: Math.sin(turn), at: 0, long: 1e9});
    // along a line given as x, z, x, z…: pts are made continuous, at: how far along its middle is
    const along = (kind, text, pts, at, lens, k = 1) => { all.push({kind, text, k, line: pts, lens, at, long: 2 * Math.min(at, lens[lens.length - 1] - at)}); };
    const open = (from, n, get) => { const p = new Float32Array(n * 2), l = new Float32Array(n); for (let i = 0; i < n; i++) { const [x, z] = get(from + i); if (!i) { p[0] = x; p[1] = z; } else { p[i * 2] = p[i * 2 - 2] + near(x - p[i * 2 - 2]); p[i * 2 + 1] = p[i * 2 - 1] + near(z - p[i * 2 - 1]); l[i] = l[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]); } } return [p, l]; };
    const round = (w, n) => open(0, n * 2, i => { const k = i % (n - 1); return [w[k * 2], w[k * 2 + 1]]; });      // (a line that goes round the map, twice, so that a name may lie across the seam)
    let t = 0; const spots = places ? places.spots : Array.from({length: 22}, (_, i) => ({kind: i ? 'town' : 'centre', x: (i % 5 + 0.25 + 0.5 * hash(seed + i, 5)) * S / 5, z: -(Math.floor(i / 5) + 0.25 + 0.5 * hash(seed + i, 6)) * S / 5}));
    for (const s of spots) if (s.kind === 'centre') straight('centre', own.length ? towns[t++] : 'DOWNTOWN', s.x, s.z);
    let p = 0, h = 0; for (const s of spots) { if (s.kind === 'bay' || s.kind === 'sea' || s.kind === 'inlet') straight('water', {bay: 'HARBOUR BAY', sea: 'OUTER SOUND', inlet: p++ ? 'NORTH INLET' : 'MARINA'}[s.kind], s.x, s.z, s.size); }
    p = 0; for (const s of spots) { if (s.kind === 'hills') straight('hills', HILLS[h++ % HILLS.length], s.x, s.z, s.size); if (s.kind === 'airport') straight('place', 'CITY AIRPORT', s.x, s.z, 1.5, s.turn); if (s.kind === 'park') straight('place', PARKS[p++ % PARKS.length], s.x, s.z); }
    for (const s of spots) if (s.kind === 'town') straight('town', towns[t++ % towns.length], s.x, s.z);
    map.ways.forEach((w, i) => { const n = w.length / 2, [q, l] = round(w, n), L = l[n - 1], m = Math.max(2, Math.round(L / 170)); for (let k = 0; k < m; k++) along('way', k % 2 ? ROADS[i % 5][1] + '  ' + ROADS[i % 5][0] : ROADS[i % 5][0], q, L * (0.5 + (k + 0.3 + 0.15 * i) / m), l); });
    if (places && places.river) { const w = places.river, n = w.length / 2, [q, l] = round(w, n), L = l[n - 1]; for (let k = 0; k < 5; k++) along('water', 'ALDER RIVER', q, L * (0.5 + (k + 0.5) / 5), l, 0.45); }
    // streets: a name belongs to a street's number, so that all its stretches are called the same
    const R = map.roads, called = new Map(), big = [], small = []; let no = 0; for (let i = 0; i < R.main.length; i++) { if (!(R.id[i] >= 0)) continue; const a = R.from[i], n = R.from[i + 1] - a; if (n < 2) continue; (R.main[i] ? big : small).push([i, a, n]); }
    const nameOf = (id, main, dx, dz, L) => { let v = called.get(id); if (v) return v; const up = Math.abs(dz) > Math.abs(dx); if (main) { const e = no++; v = e < streets.length ? streets[e] + (L > 150 ? ' BOULEVARD' : up ? ' AVENUE' : ' STREET') : (up ? 'N ' : 'W ') + (e - streets.length + 2) + (up ? ' AV' : ' ST'); } else { const e = Math.floor(hash(id * 977, 3) * 260); v = e < 90 ? streets[e % streets.length] + [' LANE', ' ROW', ' PLACE', ' WAY'][e % 4] : (e - 60) + (up ? ' AV' : ' ST'); } called.set(id, v); return v; };
    for (const [l, kind, every] of [[big, 'main', 95], [small, 'side', 70]]) { const some = []; for (const [i, a, n] of l) { if (kind === 'side' && hash(i, 4) > 0.5) continue; const [q, len] = open(a, n, k => [R.at[k * 2], R.at[k * 2 + 1]]), L = len[n - 1]; if (L < (kind === 'main' ? 16 : 11)) continue; const text = nameOf(R.id[i], R.main[i], q[n * 2 - 2] - q[0], q[n * 2 - 1] - q[1], L), m = Math.max(1, Math.floor(L / every)); for (let k = 0; k < m; k++) some.push([hash(i * 7 + k, 6), text, q, L * (k + 0.5) / m, len]); } some.sort((a, b) => a[0] - b[0]); for (const e of some) along(kind, e[1], e[2], e[3], e[4]); }
    // the towers that stand out: the tallest, a good way apart
    const T = map.tops, tall = Array.from({length: T.length / 4}, (_, i) => i).filter(i => T[i * 4 + 2] > 17).sort((a, b) => T[b * 4 + 2] - T[a * 4 + 2]), marks = [], titles = shuffled(TOWERS, 7); for (const i of tall) { if (marks.length >= 70) break; if (marks.every(m => Math.hypot(near(m.x - T[i * 4]), near(m.z - T[i * 4 + 1])) > 32)) marks.push({x: T[i * 4], z: T[i * 4 + 1], h: T[i * 4 + 2], lift: T[i * 4 + 3], i, text: titles[marks.length] || 'TOWER ' + (marks.length + 1), sub: Math.round(T[i * 4 + 2] * 4) + ' M'}); }
    return {all, marks};
  }
  const placeOn = (e, d) => { const l = e.lens, p = e.line, n = l.length; let a = e.hint || 0; if (a > n - 2 || l[a] > d) a = 0; while (a < n - 2 && l[a + 1] < d) a++; e.hint = a; const k = (d - l[a]) / (l[a + 1] - l[a] || 1e-6), dx = p[a * 2 + 2] - p[a * 2], dz = p[a * 2 + 3] - p[a * 2 + 1], q = Math.hypot(dx, dz) || 1; return [p[a * 2] + dx * k, p[a * 2 + 1] + dz * k, dx / q, dz / q]; };
  // who has room, size by size: what comes first in the list stays
  function makeRoom(map, all, sheet) {
    const S = map.size, near = v => v - S * Math.round(v / S), N = 45, cell = S / N, grids = SIZES.map(() => new Map()), key = (x, z) => (((Math.floor(x / cell) % N) + N) % N) * N + ((Math.floor(z / cell) % N) + N) % N; const kept = [];
    for (const e of all) {
      const K = KINDS[e.kind], gap = K.gap; let w = 0; e.off = []; for (const ch of e.text) { const q = sheet.wide[ch] || 0.5; e.off.push(w + q / 2); w += q + gap; } w -= gap; e.w = w; e.off = e.off.map(v => v - w / 2); e.top = 0; if (e.line) { const m = placeOn(e, e.at); e.x = m[0]; e.z = m[1]; e.C = m[2]; e.S = m[3]; }
      for (let s = 0; s < SIZES.length; s++) { const cap = sizeAt(K, SIZES[s]) * e.k, half = w * cap / 2; if (half * 2 > e.long * 0.94) break; const r = cap * 0.95, n = Math.max(1, Math.ceil(half / r)), spots = []; for (let i = -n; i <= n; i++) { const d = half * i / n, p = e.line ? placeOn(e, e.at + d) : [e.x + e.C * d, e.z + e.S * d]; spots.push([p[0], p[1], r]); }
        // (the same name again close by says nothing new)
        const G = grids[s], reach = 1 + Math.ceil((r + 7) / cell); let hit = false; for (const [x, z] of spots) { for (let a = -reach; a <= reach && !hit; a++) for (let b = -reach; b <= reach && !hit; b++) { const l = G.get(key(x + a * cell, z + b * cell)); if (l) for (const q of l) if (Math.hypot(near(q[0] - x), near(q[1] - z)) < r + q[2]) { hit = true; break; } } if (hit) break; }
        if (hit) break; for (const q of spots) { const k = key(q[0], q[1]); if (!G.has(k)) G.set(k, []); G.get(k).push(q); } e.top = SIZES[s]; }
      if (e.top) kept.push(e);
    }
    return kept;
  }

  // ---------------------------------------------------------------- what the picture shows now. view: {W, H, fovy}; which: 'flat' what lies on the land, 'up' what is turned to you, or 'all'. Gives how many letters
  function lettersOf(names, scene, P, c, view, which, into) {
    const map = scene.store.map, S = map.size, R = P.mprelief, land = (x, z) => SplatTide.mapLand(map, x, z, R), th = Math.tan(view.fovy / 2), per = 2 * th / view.H, small = Math.max(1, view.H / 1100), f = c.look, yaw = c.yaw, right = [Math.cos(yaw), 0, Math.sin(yaw)], up = [-right[2] * f[1], right[2] * f[0] - right[0] * f[2], right[0] * f[1]], {all, marks, sheet} = names; let n = 0;
    const ends = Math.min(2200, P.mpfar * 2.2 + c.y * 0.9), wide = Math.hypot(th, th * view.W / view.H), many = P.mpnmany, over = c.over || 0, faces = P.mpnlay === 'face', lay = (ch, p, r, u, hue, light, halo) => { if (n >= MOST) return; const q = sheet.at[ch]; if (!q) return; into.set([...p, ...r, ...u, q[0], q[1], sheet.cell[0], sheet.cell[1], hue, light, halo], n++ * STEP); };
    const inView = (x, y, z, r) => { const dx = x - c.x, dy = y - c.y, dz = z - c.z, a = dx * f[0] + dy * f[1] + dz * f[2]; if (a < -r) return 0; const d2 = dx * dx + dy * dy + dz * dz, s = Math.sqrt(Math.max(0, d2 - a * a)); return s > Math.max(0, a) * wide + r * 1.5 ? 0 : Math.max(a, 1); };
    const turns = Math.ceil(ends / S), near = v => v - S * Math.round(v / S), SIZE = P.mpnsize;
    if (which !== 'up' || faces) for (let i = 0; i < all.length; i++) {
      const e = all[i], K = KINDS[e.kind], stands = faces && !e.line; if (P[K.on] === 'off' || which !== 'all' && (which === 'up') !== stands || hash(i, 9) > many) continue;
      const x0 = c.x + near(e.x - c.x), z0 = c.z + near(e.z - c.z);
      for (let a = -turns; a <= turns; a++) for (let b = -turns; b <= turns; b++) {
        const x = x0 + a * S, z = z0 + b * S, far = Math.hypot(x - c.x, z - c.z); if (far > ends) continue; const y = land(x, z), d = inView(x, y, z, e.w * K.cap * 0.6 + 4); if (!d) continue;
        // (a letter grows with the distance as soon as it would be too small to read)
        const px = d * per * small, s = SIZE * Math.max(1, 5 * px), cap = sizeAt(K, s) * e.k, shown = cap / (d * per), steep = Math.abs(c.y - y) / Math.hypot(far, c.y - y);
        let light = (1 - ease(e.top * 0.98, e.top * 1.16, s)) * ease(4.2, 6, shown / small) * (1 - ease(0.16, 0.3, shown / view.H)) * (stands ? 1 : ease(0.05, 0.15, steep)) * (1 - ease(ends * 0.7, ends, far)); if (light < 0.01) continue;
        const dot = e.C * (right[0] * 0.9 + Math.sin(yaw) * 0.44) + e.S * (right[2] * 0.9 - Math.cos(yaw) * 0.44), way = dot < 0 ? -1 : 1, ox = x - e.x, oz = z - e.z, W = sheet.w * cap, H = sheet.h * cap, lean = (K.lean || 0) * H, halo = e.line ? 1 : 0.8;
        if (stands) { const Y = y + cap * 1.2 + 9 * (1 - over); for (let k = 0; k < e.text.length; k++) { const o = e.off[k] * cap, v = -sheet.up * cap * -1; lay(e.text[k], [0, 1, 2].map(j => [x, Y, z][j] + right[j] * o + up[j] * v), right.map(q => q * W), up.map((q, j) => q * H + right[j] * lean), K.hue, light, halo); } continue; }
        for (let k = 0; k < e.text.length; k++) { if (e.text[k] === ' ' && !e.line) continue; const o = e.off[k] * cap * way, p = e.line ? placeOn(e, e.at + o) : [e.x + e.C * o, e.z + e.S * o, e.C, e.S], C = p[2] * way, D = p[3] * way, X = p[0] + ox, Z = p[1] + oz, q = cap * 0.5, v = sheet.up * cap, U = [D, -C];      // (U: up the page)
          const sx = (land(X + C * q, Z + D * q) - land(X - C * q, Z - D * q)) / (2 * q), su = (land(X + U[0] * q, Z + U[1] * q) - land(X - U[0] * q, Z - U[1] * q)) / (2 * q); lay(e.text[k], [X + U[0] * v, land(X, Z) + su * v + 0.12, Z + U[1] * v], [C * W, sx * W, D * W], [U[0] * H + C * lean, su * H + sx * lean, U[1] * H + D * lean], K.hue, light, halo); }
      }
    }
    // the towers: their name over the roof, on a thin line, and how high they are
    if (which !== 'flat' && P.mpntower !== 'off') { const come = P.mprise === 'fly' ? ease(0.1, 0.9, Math.min(1, (1 - over) / 0.55)) : 1, width = t => [...t].reduce((a, ch) => a + (sheet.wide[ch] || 0.5) + 0.1, 0);
      marks.forEach((m, i) => { if (hash(i, 19) > many || come < 0.02) return; const x = c.x + near(m.x - c.x), z = c.z + near(m.z - c.z), y = m.lift * R + m.h * come * P.mptall, d = inView(x, y, z, 12), far = Math.hypot(x - c.x, y - c.y, z - c.z); if (!d) return; const px = d * per, cap = Math.max(0.55, 8.5 * px * small) * SIZE, light = 1.6 * come * ease(10, 26, far) * (1 - ease(110, 175, far)) * (1 - ease(0.75, 1, over)); if (light < 0.01) return;
        const rise = cap * 3.4, thin = Math.max(0.03, 1.1 * px * small), at = (o, v) => [0, 1, 2].map(j => [x, y + rise, z][j] + right[j] * o + up[j] * v), word = (t, o, v, q, k) => { for (const ch of t) { const w = (sheet.wide[ch] || 0.5) * q; lay(ch, at(o + w / 2, v + sheet.up * q), right.map(e => e * sheet.w * q), up.map(e => e * sheet.h * q), 2, light * k, 1); o += w + 0.1 * q; } };
        const bar = (p, r, u) => { if (n < MOST) into.set([...p, ...r, ...u, sheet.solid[0], sheet.solid[1], 0, 0, 2, light * 0.8, 0], n++ * STEP); }; bar([x, y + rise / 2, z], right.map(e => e * thin), [0, rise, 0]); bar(at(width(m.text) * cap / 2, 0), right.map(e => e * width(m.text) * cap), up.map(e => e * thin)); word(m.text, 0, cap * 1.05, cap, 1); word(m.sub, 0, -cap * 0.85, cap * 0.72, 0.65); }); }
    return n;
  }
  const kept = new WeakMap();
  // the names of this scene, made when first asked for and again when the typeface or the words change
  function mapNames(scene, P) { const map = scene.store.map, key = [P.mpnface, P.mpnown, P.mpseed].join('|'); let q = kept.get(map); if (q && q.key === key) return q; const {all, marks} = namesOf(map, {seed: P.mpseed, own: P.mpnown}), sheet = sheetOf(['M0123456789', ...all.map(e => e.text), ...marks.map(e => e.text)], P.mpnface); q = {key, sheet, marks, all: makeRoom(map, all, sheet)}; kept.set(map, q); return q; }
  globalThis.SplatTide = Object.assign(globalThis.SplatTide || {}, {mapNames, lettersOf, NAMES: {STEP, MOST}});
})();
