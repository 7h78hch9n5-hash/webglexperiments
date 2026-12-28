/* The flight: a way through the sky that never ends, the neon hung along it, and lightning. The way is a smooth line through points STEP km apart, each chosen from a
   few by how thick the cloud is there. Everything random comes from a number of its own, so a flight started from the same place goes the same way again. */
'use strict';
CloudFlight.WRAP = 1000;      // after so many km everything moves back by as many: all the copies and noises fit into it, so nothing shows
CloudFlight.createFlight = function (depthAt) {
  const STEP = 3, AHEAD = 42, {clouds, WRAP} = CloudFlight, mod = (a, n) => ((a % n) + n) % n;
  const hash = (n, k) => { let v = Math.imul((n | 0) + 0x6D2B79F5 + Math.imul(k | 0, 0x9E3779B1), 0x85EBCA6B); v ^= v >>> 13; v = Math.imul(v, 0xC2B2AE35); v ^= v >>> 16; v = Math.imul(v, 0x27D4EB2F); v ^= v >>> 15; return (v >>> 0) / 4294967296; };
  const S = {z: 0, first: 0, nodes: [], items: [], nextZ: 0, nextId: 0, n0: 0, t: 0, spin: 0, roll: 0, ox: 0, oy: 0, vx: 0, vy: 0, yaw: 0, pitch: 0, bank: 0, boost: 0, surge: 0, shift: 0, shiftTo: 0, cx: 0, cy: 0, bolts: [], boltN: 0, boltT: 0, run: 0, turn: 0, tilt: 0, lamps: []};
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  let look = '';      // what the way was made for

  // nodes[i] stands at z = first + i * STEP; n0 = the number of the first
  function grow(P, to) {
    const c = clouds[P.cloud] || clouds.towers, mid = c.fly + P.height, room = c.room * (.35 + .65 * P.weave);
    if (!S.nodes.length) S.nodes.push({x: 0, y: mid}, {x: 0, y: mid}, {x: 0, y: mid});
    while (S.first + (S.nodes.length - 1) * STEP < to) {
      const i = S.nodes.length, z = S.first + i * STEP, a = S.nodes[i - 1], b = S.nodes[i - 2], id = S.n0 + i; let best = null, low = 1e9;
      // how much of the last stretches was in cloud, against how much of it is wanted: that says whether to look for the next cloud or for the way out
      const was = S.nodes.slice(-3).reduce((v, n) => v + (n.m || 0), 0) / 3, pull = smooth(.3, 1, P.thru) * .85 - was, avoid = pull > .02 ? 0 : 1, seek = pull > .02 ? .4 + pull : 0;
      for (let k = 0; k < 40; k++) {
        const x = a.x + (a.x - b.x) * .5 + (k ? (hash(id, k * 2) * 2 - 1) * (.6 + 2.2 * P.weave) : 0), y = clamp(a.y + (a.y - b.y) * .3 + (hash(id, k * 2 + 1) * 2 - 1) * room, mid - room, mid + room);
        let thick = 0, in_ = 0, close = 0, share = 0;      // in the way, on this stretch and the next one if it went straight on; how deep it goes; and how much cloud it passes near by
        for (let q = 1; q <= 12; q++) {
          const f = q / 6, X = a.x + (x - a.x) * f, Y = a.y + (y - a.y) * Math.min(1, f), Z = z - STEP * (1 - f), m = depthAt(X, Y, Z), w = q > 6 ? .45 : 1;
          thick += w * Math.max(0, m + .3); in_ += w * clamp(m + .1, -.2, .35);
          if (q <= 6 && m > -.06) share += 1 / 6;
          if (q <= 6) close += Math.max(depthAt(X - .9, Y, Z), depthAt(X + .9, Y, Z), depthAt(X, Y - .6, Z)) > -.2 ? 1 : 0;
        }
        const cost = thick * avoid * 1.6 - in_ * seek * .9 - close * .22 + ((x - a.x - (a.x - b.x) * .5) ** 2 + 2 * (y - a.y) ** 2) * .03 + (y - mid) ** 2 * .05;
        if (cost < low) { low = cost; best = {x, y, m: share}; }
      }
      S.nodes.push(best);
    }
  }
  function at(z) {
    const f = clamp((z - S.first) / STEP, 1, Math.max(1, S.nodes.length - 2.001)), i = Math.floor(f), t = f - i, [a, b, c, d] = [S.nodes[i - 1], S.nodes[i], S.nodes[i + 1], S.nodes[Math.min(i + 2, S.nodes.length - 1)]];
    const v = (a, b, c, d) => b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    return [v(a.x, b.x, c.x, d.x), v(a.y, b.y, c.y, d.y)];
  }
  const slope = z => { const [a, b] = at(z - .15), [c, d] = at(z + .15); return [(c - a) / .3, (d - b) / .3]; };

  const euler = (yaw, pitch, roll) => {      // turned: first round the line of sight, then up, then aside
    const h = [yaw / 2, -pitch / 2, roll / 2], [sy, sx, sz] = h.map(Math.sin), [cy, cx, cz] = h.map(Math.cos);
    const q = [cy * sx, sy * cx, -sy * sx, cy * cx];      // yaw * pitch
    return [q[0] * cz + q[1] * sz, q[1] * cz - q[0] * sz, q[2] * cz + q[3] * sz, q[3] * cz - q[2] * sz];
  };
  const KINDS = {ring: 0, bar: 1, tri: 2, square: 3, cross: 4, wave: 5}, NAMES = Object.keys(KINDS);

  // neon number id at z: on the way, or hung in a cloud beside it
  function item(P, id, z) {
    const r = k => hash(id, 100 + k), [px, py] = at(z), [sx, sy] = slope(z), size = P.nsize * (1 + (r(0) * 2 - 1) * P.nvary), way = P.nplace === 'way' || (P.nplace === 'both' && id % 2 === 0);
    let x = px, y = py, zz = z;
    if (!way) {
      const want = -.4 + P.inside * .72; let low = 1e9;
      for (let k = 0; k < 26; k++) {
        const side = r(200 + k) < .5 ? -1 : 1, a = side * (.35 + size * .5 + r(300 + k) * P.spread), b = (r(400 + k) * 2 - 1) * Math.min(1.6, .5 + P.spread * .4), cz = z + (r(500 + k) - .5) * P.every * .7, X = px + a, Y = Math.max(.35, py + b), m = depthAt(X, Y, cz), cost = Math.abs(m - want) + Math.abs(a) * .03;
        if (cost < low) { low = cost; x = X; y = Y; zz = cz; }
      }
    }
    const kind = KINDS[P.nshape] !== undefined ? KINDS[P.nshape] : KINDS[NAMES[Math.floor(r(1) * 6)]];
    return {id, x, y, z: zz, size, kind, way, yaw: Math.atan(sx), pitch: Math.atan(sy), ty: (r(2) * 2 - 1), tp: (r(3) * 2 - 1), tr: (r(4) * 2 - 1), dir: r(5) < .5 ? -1 : 1, col: P.ncolor === 'mix' ? r(6) * 4 : id % 4, r: r(7), born: S.t};
  }

  const behind = P => Math.min(1.5, P.nreach * 2.5) + P.nsize * (P.nshape === 'wave' || P.nshape === 'mix' ? 3 : 1) + (P.nrow - 1) * P.nrowgap * .5;      // how far behind you a shape still matters

  /* another sky: start where there is clear air to look through and cloud close by. Every copy of the sky is the same, so any place in one will do */
  function begin(P) {
    const c = clouds[P.cloud] || clouds.towers, mid = c.fly + P.height, room = c.room * P.weave, near = (x, y, z) => depthAt(x, y, z) > -.12; let low = 1e9, best = [0, mid, S.z];
    for (let k = 0; k < 420; k++) {
      const x = (hash(k, 1) - .5) * c.span[0], y = mid + (hash(k, 2) * 2 - 1) * room * .8, z = S.z + (hash(k, 3) - .5) * c.span[2]; let clear = 0, seen = 0;
      for (let q = 0; q < 7; q++) if (near(x, y, z + q * .45)) clear += 7 - q;                                       // blocked, the closer the worse
      for (let q = 0; q < 14; q++) { const d = 1.6 + (q % 5) * 1.1, a = (q / 13 - .5) * 1.5; if (near(x + Math.sin(a) * d, y + ((q * 7) % 5 - 2) * .2 * d * .5, z + Math.cos(a) * d)) seen++; }
      const cost = clear * 2 + Math.abs(seen - 7) * .5; if (cost < low) { low = cost; best = [x, y, z]; }
    }
    S.nodes = [0, 1, 2].map(() => ({x: best[0], y: best[1]})); S.z = best[2]; S.first = S.z - STEP; S.n0 += 7; S.items = []; S.bolts = []; S.nextZ = S.z + Math.min(1.6, P.every * .6);
    S.ox = S.oy = S.vx = S.vy = S.yaw = S.pitch = 0; S.jump = true;
  }

  /* One cloud: nothing flies; the camera goes round it, and the neon comes on at places of its own round it, stays a while and goes out. */
  const middle = P => { const c = clouds[P.cloud], [y, big] = c.one || [c.fly, 1]; return {y, big}; };
  function view(P, wide) {      // where the camera stands, looking at the middle
    const {y, big} = middle(P), d = P.dist * big * (1 - .5 * S.boost), a = S.turn * CloudFlight.rad, e = clamp(P.above + S.tilt, -80, 85) * CloudFlight.rad;
    return {x: -Math.sin(a) * Math.cos(e) * d, y: y + Math.sin(e) * d, z: -Math.cos(a) * Math.cos(e) * d, yaw: a, pitch: -e, d};
  }
  function lamp(P, id, first) {      // one light: of many places thrown round the cloud, the one farthest from the others that are lit
    const {y, big} = middle(P), r = k => hash(id, 100 + k), want = -.1; let best = null, high = -1;
    for (let k = 0; k < 14; k++) {
      // most of them on the side you see, some behind it
      const a = S.turn * CloudFlight.rad + Math.PI + (r(200 + k) - .5) * Math.PI * (r(300 + k) < .72 ? 1.15 : 2), u = r(400 + k) * 1.75 - .8, q = Math.sqrt(1 - u * u), dir = [Math.sin(a) * q, u * .8, Math.cos(a) * q]; let t = 5.6 * big;
      const c = clouds[P.cloud], top = Math.min(c.span[0] * .47 / Math.max(.05, Math.abs(dir[0]), Math.abs(dir[2])), t);
      for (t = top; t > .3; t -= .12) if (depthAt(dir[0] * t, y + dir[1] * t, dir[2] * t) > want) break;
      t += P.stand * (.6 + .8 * r(500 + k)); const x = dir[0] * t, Y = y + dir[1] * t, z = dir[2] * t; let free = 9;
      for (const l of S.lamps) if (l) free = Math.min(free, Math.hypot(l.x - x, l.y - Y, l.z - z)); free *= .7 + .6 * r(600 + k);
      if (free > high) { high = free; best = {x, y: Y, z, yaw: a + Math.PI}; }
    }
    const life = P.nstay * (.5 + r(8)), kind = KINDS[P.nshape] !== undefined ? KINDS[P.nshape] : KINDS[NAMES[Math.floor(r(1) * 6)]];
    return {id, ...best, size: P.nsize * (1 + (r(0) * 2 - 1) * P.nvary), kind, pitch: 0, ty: r(2) * 2 - 1, tp: r(3) * 2 - 1, tr: r(4) * 2 - 1, dir: r(5) < .5 ? -1 : 1, col: P.ncolor === 'mix' ? r(6) * 4 : id % 4, r: r(7), born: S.t - (first ? life * (.15 + .6 * r(9)) : 0), life};
  }
  function stepAlone(P, dt) {
    S.turn = mod(S.turn + dt * P.circle, 360); S.boost += (P.holding - S.boost) * Math.min(1, dt * 1.6);
    const key = [P.cloud, P.seed, P.nshape, P.nsize, P.nvary, P.stand, P.ncolor].join(), first = key !== S.lampKey; if (first) { S.lampKey = key; S.lamps = []; }
    S.lamps.length = Math.min(S.lamps.length, P.ncount);
    for (let i = 0; i < P.ncount; i++) { const l = S.lamps[i]; if (!l || S.t > l.born + l.life) { S.lamps[i] = null; S.lamps[i] = lamp(P, S.nextId++, first); } }
  }

  const api = {
    S, at,
    // what decides where the way goes, and where the neon hangs: a change keeps what is close by and lays the rest anew
    settle(P) {
      const sky = P.cloud + ',' + P.seed; if (sky !== S.sky) { S.sky = sky; begin(P); S.keyA = ''; }
      const a = [P.cloud, P.seed, P.height, P.weave, P.thru, P.erosion].join(), b = [a, P.nshape, P.nplace, P.nsize, P.nvary, P.inside, P.spread, P.every, P.ncolor].join();
      if (a !== S.keyA) { const keep = Math.ceil((S.z - S.first) / STEP) + 2; if (S.keyA) S.nodes.length = Math.min(S.nodes.length, Math.max(3, keep)); S.keyA = a; S.keyB = ''; }
      if (b !== S.keyB) { S.keyB = b; S.items = []; S.nextZ = S.z + Math.min(1.6, P.every * .6); }
    },
    step(P, dt, beats) {
      S.t += dt;
      if (!!P.alone !== !!S.alone) { S.alone = !!P.alone; S.jump = true; S.lampKey = ''; S.sky = ''; S.boost = 0; }
      if (P.alone) { stepAlone(P, dt); return api.pass(P, dt); }
      api.settle(P);
      // on along the way
      S.boost += (P.holding - S.boost) * Math.min(1, dt * 1.6);
      grow(P, S.z + AHEAD + 3 * STEP);
      const [sx, sy] = slope(S.z), v = P.speed * (1 + S.boost * P.holdspd);
      S.z += v * dt / Math.sqrt(1 + sx * sx + sy * sy); S.run += v * dt;
      // by hand: hold to steer off the way; let go and you drift back
      const k = Math.min(1, dt * 1.8), tx = P.steerX * Math.max(.35, v) * 1.1, ty = P.steerY * Math.max(.35, v) * .8;
      S.vx += (tx - S.vx) * k; S.vy += (ty - S.vy) * k; S.ox += S.vx * dt; S.oy += S.vy * dt;
      if (!P.holding && P.home > 0) { const f = Math.exp(-dt / P.home); S.ox *= f; S.oy *= f; }
      if (!P.dragging && P.home > 0) { const f = Math.exp(-dt / (P.home * .6)); S.yaw *= f; S.pitch *= f; }
      if (S.z > WRAP * 1.5) api.shift(WRAP);
      while (S.first < S.z - 4 * STEP) { S.nodes.shift(); S.first += STEP; S.n0++; }
      // neon ahead
      while (S.nextZ < S.z + AHEAD - 2 && S.items.length < 40) { S.items.push(item(P, S.nextId++, S.nextZ)); S.nextZ += P.every; }
      const back = behind(P); S.items = S.items.filter(i => i.z > S.z - back);
      api.pass(P, dt);
    },
    pass(P, dt) {      // what goes on by itself
      S.spin += dt * P.nspin; S.roll += dt * P.roll; if (!P.roll) { S.roll = mod(S.roll + 180, 360) - 180; S.roll *= Math.exp(-dt * .8); }
      S.surge *= Math.exp(-dt * 2.6); S.shift += (S.shiftTo - S.shift) * Math.min(1, dt * 5); S.cx += dt * P.ncycle;
      // lightning: each strike flares up two or three times and dies away
      S.boltT += dt * P.boltrate / 60; if (S.boltT >= 1) { S.boltT -= 1; api.flash(P, 1); S.boltT -= hash(S.boltN, 9) * .6; }
      S.bolts = S.bolts.filter(b => (b.age += dt) < 1.6);
    },
    shift(d) { S.z -= d; S.first -= d; S.items.forEach(i => { i.z -= d; }); S.bolts.forEach(b => { b.z -= d; }); S.nextZ -= d; S.moved = d; },
    flash(P, s) {
      const id = ++S.boltN, r = k => hash(id, k + 40); let low = 1e9, best = null;
      if (P.alone) {
        const {y, big} = middle(P);
        for (let k = 0; k < 40; k++) { const x = (r(k) - .5) * 5 * big, Y = y + (r(k + 60) - .5) * 3 * big, z = (r(k + 120) - .5) * 3 * big, c = Math.abs(depthAt(x, Y, z) - .2); if (c < low) { low = c; best = {x, y: Y, z}; } }
        S.bolts.unshift({...best, age: 0, s: typeof s === 'number' ? s : 1, r: r(7)}); S.bolts.length = Math.min(2, S.bolts.length); return;
      }
      const [ex, ey] = at(S.z);      // inside a cloud, not far behind the side you see
      for (let k = 0; k < 60; k++) {
        const far = 2 + r(k) * r(k + 300) * 13, [x, y] = at(S.z + Math.min(far, 6)), X = x + (r(k + 60) - .5) * far * .9, Y = y + (r(k + 120) * .7 - .25) * far * .6, z = S.z + far; let hid = 0;
        for (let q = 1; q < 9; q++) { const f = q / 9 * Math.max(.5, 1 - .7 / far); if (depthAt(ex + (X - ex) * f, ey + (Y - ey) * f, S.z + far * f) > -.05) hid++; }
        const c = Math.abs(depthAt(X, Y, z) - .16) + hid * .12; if (c < low) { low = c; best = {x: X, y: Y, z}; }
      }
      S.bolts.unshift({...best, age: 0, s: typeof s === 'number' ? s : 1, r: r(7)}); S.bolts.length = Math.min(2, S.bolts.length);
    },
    surge(s) { S.surge = Math.max(S.surge, typeof s === 'number' ? s : 1); },
    colour() { S.shiftTo += 1; },
    elsewhere(P) { S.lamps.forEach((l, i) => { if (l) l.life = Math.min(l.life, S.t - l.born + P.nfade + .15 * i); }); },      // every light goes out and comes on somewhere else
    home() { S.tilt = 0; S.ox = S.oy = S.vx = S.vy = S.yaw = S.pitch = 0; },

    camera(P, wide) {
      if (P.alone) {
        const v = view(P); let fov = P.fov; if (wide < 1.4) fov = Math.min(105, 2 * Math.atan(Math.tan(fov * CloudFlight.rad / 2) * Math.pow(1.4 / wide, .85)) / CloudFlight.rad);
        return {x: v.x, y: v.y, z: v.z, yaw: v.yaw, pitch: v.pitch, roll: S.roll * CloudFlight.rad, fov};
      }
      const [x, y] = at(S.z), [ax, ay] = at(S.z + 1.3), v = Math.max(.35, P.speed), px = x + S.ox, py = Math.max(.12, y + S.oy);
      const yaw = Math.atan2(ax - x, 1.3) + Math.atan(S.vx / v) * .55, pitch = Math.atan2(ay - y, 1.3) + Math.atan(S.vy / v) * .5;
      const [s0] = slope(S.z), [s1] = slope(S.z + 1.2), lean = clamp(-(s1 - s0) * 1.1 - S.vx / v * .5, -1, 1) * P.bank * CloudFlight.rad;
      // on a canvas narrower than 16:9 the view opens upward instead of being cut at the sides
      let fov = P.fov; if (wide < 1.4) fov = Math.min(105, 2 * Math.atan(Math.tan(fov * CloudFlight.rad / 2) * Math.pow(1.4 / wide, .62)) / CloudFlight.rad);
      return {x: px, y: py, z: S.z, yaw: yaw + S.yaw, pitch: clamp(pitch + S.pitch, -1.45, 1.45), roll: lean + S.roll * CloudFlight.rad, fov};
    },

    // the eight nearest, as the picture wants them
    neon(P, cam, beats) {
      const out = [], pal = P.colors, mix = i => { const f = mod(i, 4), a = pal[Math.floor(f)], b = pal[(Math.floor(f) + 1) % 4], t = smooth(.25, .75, f % 1); return a.map((v, k) => v + (b[k] - v) * t); };
      if (P.nlight <= 0) return out;
      for (const i of P.alone ? S.lamps : S.items) {
        if (out.length >= P.ncount) break;
        const d = Math.hypot(i.x - cam.x, i.y - cam.y, i.z - cam.z), end = Math.max(P.every * 1.5, Math.min(34, P.every * (P.ncount - 1) - behind(P))), far = 1 - smooth(end * .6, end, i.z - cam.z), age = smooth(0, .8, S.t - i.born);
        let on = P.alone ? smooth(0, P.nfade, S.t - i.born) * (1 - smooth(i.life - P.nfade, i.life, S.t - i.born)) : far * age; if (!(on > .001)) { continue; }
        if (i.r < P.nflick) {      // a loose contact: every one in its own way
          const q = S.t * (5 + i.r * 40), a = hash(Math.floor(q), i.id), b = hash(Math.floor(S.t * .8 + i.r * 9), i.id + 7);
          on *= b < .45 ? (a < .5 ? .06 : 1) : 1;
        }
        const ph = beats - (P.nchase ? mod(i.id, 4) * .25 * 4 * P.nchase : 0), env = Math.exp(-mod(ph, 1) * 3.2);
        on *= Math.max(0, 1 + P.npulse * (env * 1.6 - .55)) * (1 + S.surge * 2.5);
        const col = mix(i.col + S.shift + S.cx).map(v => v * v * on * P.nlight), t = P.ntilt, turn = S.spin * (P.nspinvar ? i.dir * (.5 + i.r) : 1);
        const wave = i.kind === 5, bob = P.nbob * Math.sin(S.t * .5 + i.r * 20) * .25;
        const q = euler(i.yaw + i.ty * t * 1.4 + (wave ? 1.2 * i.dir : 0), i.pitch + i.tp * t * 1.2, i.tr * (i.kind === 0 ? 0 : t * 1.6) + turn * CloudFlight.rad);
        const row = Math.round(P.nrow), size = i.size, half = (row - 1) * P.nrowgap * .5;
        out.push({x: i.x, y: i.y + bob, z: i.z, size, color: col, tube: P.ntube / 1000, q, kind: i.kind, row, gap: P.nrowgap, bound: Math.hypot(wave ? size * 3.1 : size * 1.02, half) + .02, reach: P.nreach, glow: P.nglow, d});
      }
      return out;
    },
    bolts(P) { return S.bolts.map(b => { const a = b.age, f = (t, k) => a < t ? 0 : Math.exp(-(a - t) * k); return {x: b.x, y: b.y, z: b.z, w: P.boltpow * b.s * (f(0, 9) + .7 * f(.12 + b.r * .1, 14) + .9 * f(.3 + b.r * .2, 4)) * (1 - smooth(1.2, 1.6, a))}; }); },
    keep() { return JSON.parse(JSON.stringify(S)); },
    put(d) { Object.assign(S, JSON.parse(JSON.stringify(d))); },
  };
  return api;
};
