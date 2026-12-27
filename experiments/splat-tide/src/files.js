/* Splat Tide: opening scenes. Splat and point-cloud files (.ply, .spz) are read in the browser and never sent anywhere. Each gives a store for SplatTide.createScene. */
'use strict';
(() => {
  const {makeStore, byte} = SplatTide;
  const MAX_SPLATS = matchMedia('(pointer:coarse)').matches ? 2500000 : 6000000;                 // a larger file is thinned to this many, evenly
  // lets the page draw its message. Not a timer: while a video is made the page's timers only move with its frames, and the first frame waits for the file
  const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  const MAX_FLIGHT = matchMedia('(pointer:coarse)').matches ? 2500000 : 12000000;                // the same for a file with a way through it (flightOf): a kilometre of city needs all it has
  /* how the distance fades (Scene, Background: Fades with distance) for files that don't say so themselves: colour, from how many metres on, over how many, how much of it.
     A file says it with two lines in its header, which count for more than this list:  comment background R G B  (0..255)  and  comment fade START LENGTH AMOUNT */
  const FADES = [[/neon highway/i, {bg: [45, 60, 78], from: 70, len: 380, amt: 0.9}], [/fog city dusk/i, {bg: [71, 81, 99], from: 300, len: 1100, amt: 0.85}]];
  const PLY_SIZES = {char: 1, int8: 1, uchar: 1, uint8: 1, short: 2, int16: 2, ushort: 2, uint16: 2, int: 4, int32: 4, uint: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8};
  async function parsePly(file, progress) {
    const txt = new TextDecoder('latin1').decode(await file.slice(0, 1 << 20).arrayBuffer());      // (a long way through a scene takes a few thousand lines)
    const end = txt.indexOf('end_header\n');
    if (!txt.startsWith('ply') || end < 0) throw new Error("That doesn't look like a PLY file.");
    const headerLen = end + 11, lines = txt.slice(0, end).split('\n').map(l => l.trim());
    if (!lines.some(l => l.startsWith('format binary_little_endian'))) throw new Error('Only binary little-endian PLY files are supported.');
    let n = 0, stride = 0, inVertex = false, elements = 0, comment = ''; const props = {}, off = {};
    for (const l of lines) {
      const t = l.split(/\s+/);
      if (t[0] === 'comment') comment += ' ' + l + '\n';
      else if (t[0] === 'element') { elements++; inVertex = t[1] === 'vertex' && elements === 1; if (inVertex) n = +t[2]; }
      else if (t[0] === 'property' && inVertex) {
        const size = PLY_SIZES[t[1]];
        if (!size) throw new Error('This PLY has a property type that is not supported.');
        props[t[2]] = {off: stride, type: t[1]};
        if (t[1] === 'float' || t[1] === 'float32') off[t[2]] = stride;
        stride += size;
      }
    }
    const need = ['x', 'y', 'z', 'f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'];
    if (!n || off.x === undefined || off.y === undefined || off.z === undefined)
      throw new Error("This PLY has no readable points. Compressed splat PLYs aren't supported.");
    // no splat properties: it is a plain point cloud, so make a small round splat for every point
    if (need.some(k => off[k] === undefined)) return parsePointCloud(file, {n, stride, headerLen, props, comment}, progress);
    const room = Math.min(n, MAX_SPLATS), part = room / n, st = makeStore(room), t0 = st.t0, t1 = st.t1, t2 = st.t2;
    const o = need.map(k => off[k]), rows = Math.max(1, Math.floor((16 << 20) / stride)), tag = floorTag(props, st, room);
    let out = 0;
    for (let start = 0; start < n; start += rows) {
      const cnt = Math.min(rows, n - start);
      const dv = new DataView(await file.slice(headerLen + start * stride, headerLen + (start + cnt) * stride).arrayBuffer());
      if (dv.byteLength < cnt * stride) throw new Error('This PLY file is shorter than its header says.');
      for (let k = 0; k < cnt; k++) {
        if (Math.floor((start + k + 1) * part) === Math.floor((start + k) * part)) continue;
        const b = k * stride, x = dv.getFloat32(b + o[0], true), y = dv.getFloat32(b + o[1], true), z = dv.getFloat32(b + o[2], true);
        if (!isFinite(x) || !isFinite(y) || !isFinite(z)) continue;
        const i = out * 4;
        t0[i] = x; t0[i + 1] = y; t0[i + 2] = z;
        t0[i + 3] = byte((dv.getFloat32(b + o[7], true) + 10) * 16) + byte((dv.getFloat32(b + o[8], true) + 10) * 16) * 256;
        t1[i] = byte((dv.getFloat32(b + o[9], true) + 10) * 16);
        let qw = dv.getFloat32(b + o[10], true), qx = dv.getFloat32(b + o[11], true), qy = dv.getFloat32(b + o[12], true), qz = dv.getFloat32(b + o[13], true);
        const ql = (Math.hypot(qw, qx, qy, qz) || 1) * (qw < 0 ? -1 : 1);
        t1[i + 1] = byte(qx / ql * 127.5 + 127.5); t1[i + 2] = byte(qy / ql * 127.5 + 127.5); t1[i + 3] = byte(qz / ql * 127.5 + 127.5);
        t2[i] = byte((0.5 + 0.28209479 * dv.getFloat32(b + o[3], true)) * 255);
        t2[i + 1] = byte((0.5 + 0.28209479 * dv.getFloat32(b + o[4], true)) * 255);
        t2[i + 2] = byte((0.5 + 0.28209479 * dv.getFloat32(b + o[5], true)) * 255);
        if (tag) st.floor[out] = tag(dv, b);
        t2[i + 3] = byte(255 / (1 + Math.exp(-dv.getFloat32(b + o[6], true))));
        out++;
      }
      progress(Math.min(1, (start + cnt) / n));
      await breathe();
    }
    st.n = out;
    // a file can say where to stand: "comment camera x y z" in its header
    const cm = /camera\s+(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)/.exec(comment);
    if (cm) st.cam = [+cm[1], +cm[2], +cm[3]];
    told(st, comment, false, file.name); return st;
  }
  /* what a file says about its floor and its ends (see ground.js): the property "floor", and lines in the header */
  function floorTag(props, st, room) {
    const q = props.floor; if (!q) return null; st.floor = new Uint8Array(room);
    const get = {1: 'getUint8', 2: 'getUint16', 4: q.type.startsWith('float') ? 'getFloat32' : 'getInt32', 8: 'getFloat64'}[PLY_SIZES[q.type]];
    return (dv, b) => dv[get](b + q.off, true) > 0.5 ? 1 : 0;
  }
  function told(st, comment, zUp, name) {
    const nums = key => [...comment.matchAll(new RegExp('^\\s*comment\\s+' + key + '\\s+(.+)$', 'gm'))].map(m => m[1].trim().split(/[\s,]+/).map(Number)).filter(a => a.every(isFinite));
    const up = ([x, y, z]) => zUp ? [x, z, -y] : [x, y, z], gate = a => { if (!a || a.length < 6) return null; const p = up(a), d = up(a.slice(3)); return Math.hypot(d[0], d[2]) ? {x: p[0], y: p[1], z: p[2], yaw: Math.atan2(d[0], -d[2])} : null; };
    const f = nums('floor')[0], a = gate(nums('loop_start')[0]), b = gate(nums('loop_end')[0]), path = nums('path').filter(p => p.length >= 3).map(up);
    if (f && f.length === 1) st.floorY = f[0];
    const face = up(nums('forward')[0] || [0, 0, 0]); if (Math.hypot(face[0], face[2]) > 0.01) st.yaw = Math.atan2(face[0], -face[2]);
    // way: the same line with its height, for a camera that rides on it (ground.js)
    if (a && b) st.loop = {a, b, path: path.length > 1 ? path.map(p => [p[0], p[2]]) : null, way: path.length > 1 ? path : null, hilly: path.some(p => Math.abs(p[1] - path[0][1]) > 1e-6)};
    if (st.loop && st.loop.hilly) st.dry = true;                                                   // (a wet floor is one flat surface: not for a road that climbs)
    const bg = nums('background')[0], fade = nums('fade')[0], title = (/^\s*comment\s+(.*)$/m.exec(comment) || [])[1] || '', known = FADES.find(([re]) => re.test(title) || re.test(name || ''));
    if (known || bg && bg.length === 3 || fade && fade.length === 3) { st.fade = Object.assign({bg: [45, 60, 78], from: 70, len: 380, amt: 0}, known && known[1]); if (bg && bg.length === 3) st.fade.bg = bg; if (fade && fade.length === 3) [st.fade.from, st.fade.len, st.fade.amt] = fade; }
  }
  /* A point cloud with a way through it that also says how far apart its points are (comment spacing), how much coarser each one is (level: every step twice as far apart)
     and which way it faces: then every point is a small tile of just that size, lying in its surface. null for any other file: its sizes are guessed from the gaps */
  function flightOf({props, comment}) {
    const s = /comment\s+spacing\s+([\d.eE+-]+)/.exec(comment), small = k => props[k] && PLY_SIZES[props[k].type] === 1;
    return s && +s[1] > 0 && /comment\s+path\s/.test(comment) && small('level') && ['nx', 'ny', 'nz'].every(k => small(k) && !props[k].type.startsWith('u')) ? {spacing: +s[1], level: props.level.off, normal: ['nx', 'ny', 'nz'].map(k => props[k].off)} : null;
  }
  const TILE = 0.6;                                                                                // how wide a tile's soft spot is, in gaps between points
  const LIT = [6, 7, 10];                                                                          // the groups of points that are lights: beacons, lit windows and lamps, neon
  async function parsePointCloud(file, hd, progress) {
    const {n, stride, headerLen, props, comment} = hd, flight = flightOf(hd), group = /comment\s+(path|fade)\s/.test(comment) && props.group && PLY_SIZES[props.group.type] === 1 ? props.group.off : -1;
    const rgb = ['red', 'green', 'blue'].map(k => props[k]), hasRgb = rgb.every(q => q && PLY_SIZES[q.type] === 1);
    const room = Math.min(n, flight ? MAX_FLIGHT : MAX_SPLATS), part = room / n, st = makeStore(room), t0 = st.t0, t1 = st.t1, t2 = st.t2;
    const ox = props.x.off, oy = props.y.off, oz = props.z.off, rows = Math.max(1, Math.floor((16 << 20) / stride));
    const tag = floorTag(props, st, room), zUp = /up\s*\+Z/i.test(comment);                 // some exporters say so in a header comment; this page is y-up
    let out = 0;
    for (let start = 0; start < n; start += rows) {
      const cnt = Math.min(rows, n - start);
      const buf = await file.slice(headerLen + start * stride, headerLen + (start + cnt) * stride).arrayBuffer();
      if (buf.byteLength < cnt * stride) throw new Error('This PLY file is shorter than its header says.');
      const dv = new DataView(buf), u8 = new Uint8Array(buf);
      for (let k = 0; k < cnt; k++) {
        if (Math.floor((start + k + 1) * part) === Math.floor((start + k) * part)) continue;
        const b = k * stride, x = dv.getFloat32(b + ox, true), y = dv.getFloat32(b + oy, true), z = dv.getFloat32(b + oz, true);
        if (!isFinite(x) || !isFinite(y) || !isFinite(z)) continue;
        const i = out * 4;
        t0[i] = x; t0[i + 1] = zUp ? z : y; t0[i + 2] = zUp ? -y : z;
        t1[i + 1] = t1[i + 2] = t1[i + 3] = 128;
        if (tag) st.floor[out] = tag(dv, b);
        t2[i] = hasRgb ? u8[b + rgb[0].off] : 200; t2[i + 1] = hasRgb ? u8[b + rgb[1].off] : 200; t2[i + 2] = hasRgb ? u8[b + rgb[2].off] : 200; t2[i + 3] = 255;
        if (group >= 0 && LIT.includes(u8[b + group])) t2[i + 3] = 253;                             // (a lamp: seen farther through haze, see isLamp in engine.js)
        if (flight) {
          const g = flight.spacing * 2 ** u8[b + flight.level] / Math.sqrt(part), wide = byte((Math.log(TILE * g) + 10) * 16);
          t0[i + 3] = wide + wide * 256; t1[i] = byte((Math.log(0.1 * g) + 10) * 16);
          let nx = dv.getInt8(b + flight.normal[0]), ny = dv.getInt8(b + flight.normal[1]), nz = dv.getInt8(b + flight.normal[2]); if (zUp) [ny, nz] = [nz, -ny];
          const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; let w = 1 + nz, x = -ny, y = nx; if (w < 1e-3) { w = 0; x = 1; y = 0; }                  // its thin side, z, turned to where the surface faces
          const q = Math.hypot(w, x, y); t1[i + 1] = byte(x / q * 127.5 + 127.5); t1[i + 2] = byte(y / q * 127.5 + 127.5); t1[i + 3] = 128;
        }
        out++;
      }
      progress(Math.min(1, (start + cnt) / n));
      await breathe();
    }
    st.n = out;
    const cm = /camera\s+(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)/.exec(comment);
    if (cm) st.cam = zUp ? [+cm[1], +cm[3], -cm[2]] : [+cm[1], +cm[2], +cm[3]];
    told(st, comment, zUp, file.name);
    // (tiles: how much more surface a tile stands for than the size of its spot says. How large a person is: the file's own measure, or by how fine it is.
    // thin: full splats beyond this are drawn fewer and larger, as sorting every one of them for each copy would take too long)
    if (flight) { st.tiles = 1 / (TILE * TILE); st.thin = 1000 * flight.spacing; if (st.floorY != null) st.unit = +(/comment\s+unit\s+([\d.eE+-]+)/.exec(comment) || [])[1] || 18 * flight.spacing; return st; }

    // Size the splats from how far apart the points are. Measure the gap to the nearest neighbour for a
    // few hundred points within a thinned copy, then scale it up to the full set (surfaces: square root).
    const S = Math.min(out, 150000), sub = new Float32Array(S * 3), thin = Math.sqrt(S / out), ref = st.cam;
    for (let k = 0; k < S; k++) { const i = Math.floor(k * out / S) * 4; sub[k * 3] = t0[i]; sub[k * 3 + 1] = t0[i + 1]; sub[k * 3 + 2] = t0[i + 2]; }
    const gaps = [], ratios = [], Q = Math.min(S, 240);
    for (let q = 0; q < Q; q++) {
      const k = Math.floor(q * S / Q), px = sub[k * 3], py = sub[k * 3 + 1], pz = sub[k * 3 + 2];
      let best = Infinity;
      for (let j = 0; j < S; j++) {
        if (j === k) continue;
        const dx = sub[j * 3] - px, dy = sub[j * 3 + 1] - py, dz = sub[j * 3 + 2] - pz, d = dx * dx + dy * dy + dz * dz;
        if (d < best && d > 0) best = d;
      }
      if (!isFinite(best)) continue;
      const g = Math.sqrt(best) * thin;
      gaps.push(g);
      if (ref) ratios.push(g / Math.max(Math.hypot(px - ref[0], py - ref[1], pz - ref[2]), 1e-6));
    }
    const mid = a => a.sort((p, q) => p - q)[a.length >> 1] || 0.01;
    const gap = mid(gaps), perDist = ref ? mid(ratios) : 0;
    for (let k = 0; k < out; k++) {
      const i = k * 4;
      // clouds made from camera views get sparser with distance from that camera, so splats grow with it
      const g = ref ? Math.min(4 * gap, Math.max(0.3 * gap, perDist * Math.hypot(t0[i] - ref[0], t0[i + 1] - ref[1], t0[i + 2] - ref[2]))) : gap;
      const b = byte((Math.log(0.6 * g) + 10) * 16);
      t0[i + 3] = b + b * 256; t1[i] = b;
    }
    return st;
  }
  async function parseSpz(file) {
    if (typeof DecompressionStream === 'undefined') throw new Error("This browser can't unpack SPZ files. Export a PLY instead.");
    const buf = await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const dv = new DataView(buf);
    if (buf.byteLength < 16 || dv.getUint32(0, true) !== 0x5053474e) throw new Error("That doesn't look like an SPZ file.");
    const ver = dv.getUint32(4, true), n = dv.getUint32(8, true), frac = dv.getUint8(13);
    if (ver !== 2) throw new Error('SPZ version ' + ver + " isn't supported here. Export a PLY instead.");
    const b = new Uint8Array(buf, 16), A = n * 9, C = A + n, S = C + n * 3, R = S + n * 3;
    if (b.length < R + n * 3) throw new Error('This SPZ file is shorter than its header says.');
    const room = Math.min(n, MAX_SPLATS), part = room / n, st = makeStore(room), t0 = st.t0, t1 = st.t1, t2 = st.t2, q = 1 / (1 << frac);
    let out = 0;
    for (let k = 0; k < n; k++) {
      if (out >= room || Math.floor((k + 1) * part) === Math.floor(k * part)) continue;
      const i = out * 4, pb = k * 9;
      for (let a = 0; a < 3; a++) {
        let v = b[pb + a * 3] | (b[pb + a * 3 + 1] << 8) | (b[pb + a * 3 + 2] << 16);
        if (v & 0x800000) v -= 0x1000000;
        t0[i + a] = v * q;
      }
      t0[i + 3] = b[S + k * 3] + b[S + k * 3 + 1] * 256;
      t1[i] = b[S + k * 3 + 2]; t1[i + 1] = b[R + k * 3]; t1[i + 2] = b[R + k * 3 + 1]; t1[i + 3] = b[R + k * 3 + 2];
      for (let a = 0; a < 3; a++) t2[i + a] = byte((0.5 + 0.28209479 * ((b[C + k * 3 + a] / 255 - 0.5) / 0.15)) * 255);
      t2[i + 3] = b[A + k];
    }
    st.n = out;
    return st;
  }
  /* any file of your own */
  async function openFile(file, progress) {
    const st = /\.spz$/i.test(file.name) ? await parseSpz(file) : await parsePly(file, progress || (() => {}));
    if (!st.n) throw new Error('That file has no splats in it.');
    return st;
  }
  Object.assign(SplatTide, {openFile});
})();
