/* Splat Tide: the gravity alley, a spin on the neon alley (alley.js) in which some corners turn upward or downward: the street meets a wall and the wall is the
   next street, or it breaks off at an edge and goes on down the far side. It is made with the alley's own pieces and its light, entirely in code.

   Five streets, one after another, with a corner at the end of each: up, right, down, right, up. Those five are built and lit once. Where they end they begin
   again, turned, and after four times round the way has come back to where it started: twenty streets, one closed loop, no end. They lie so that over most of
   them another one hangs upside down, 24 m up.

   The same pieces also make one straight street (STRAIGHT), for the bending alley: it is built and lit flat, and only curls and winds when it is drawn (warpOf in
   engine.js), so how far it does can change while you walk.

   A street's own measure: x to the right, y up from its paving, z backward; it runs along -z from 0 to -L. Every piece is put up in that measure and only then
   set in its place. Where two streets meet at an upward or downward corner, what belongs to which is cut along the slant between them. */
'use strict';
(() => {
  /* runs in the workers (as alleyWorker's `other`) and on the page, so it uses nothing from outside */
  function gravityPlan({VOX, SKY, dice, step, mix, clamp}, STREETS = [{L: 24, end: 'U'}, {L: 20, end: 'R'}, {L: 24, end: 'D'}, {L: 20, end: 'R'}, {L: 20, end: 'U'}]) {
    const {abs, min, max, floor, round, hypot, exp, PI} = Math, {W = 2.1, HIGH = 10.5} = STREETS[0], LOW = HIGH < 9, DEEP = 5, N = STREETS.length, before = j => STREETS[(j + N - 1) % N].end;      // (how a street ends: up, down, to the right, or 'S': straight on into the next)
    // where each street lies: its right, up and back, and where it begins
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], neg = v => v.map(e => -e || 0), sets = []; let at = [0, 0, 0], f = [0, 0, -1], u = [0, 1, 0];
    for (let j = 0; j < 4 * N; j++) {
      const s = STREETS[j % N]; sets.push({r: cross(f, u), u, b: neg(f), p: at}); at = at.map((v, i) => v + f[i] * s.L);
      if (s.end === 'U') [f, u] = [u, neg(f)]; else if (s.end === 'D') [f, u] = [neg(u), f]; else if (s.end === 'R') f = cross(f, u);
    }
    // a move: rows of a turn, and a shift
    const moveOf = q => ({R: [q.r[0], q.u[0], q.b[0], q.r[1], q.u[1], q.b[1], q.r[2], q.u[2], q.b[2]], t: q.p}), moved = (T, x, y, z, w) => { const R = T.R, t = T.t; return [R[0] * x + R[1] * y + R[2] * z + t[0] * w, R[3] * x + R[4] * y + R[5] * z + t[1] * w, R[6] * x + R[7] * y + R[8] * z + t[2] * w]; };
    const back = T => { const R = T.R, t = T.t; return {R: [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]], t: [0, 1, 2].map(i => -(R[i] * t[0] + R[3 + i] * t[1] + R[6 + i] * t[2]))}; };
    const rounds = [0, 1, 2, 3].map(j => moveOf(sets[j * N])), frames = sets.slice(0, N).map(moveOf), ways = frames.map(back), one = rounds[1], copies = [one, back(one)];
    const joins = [[0, 0, 0], one.t], by = q => joins.some(j => hypot(q[0] - j[0], q[1] - j[1], q[2] - j[2]) < 15);

    let now = 0, L = 0, begins = '', ends = '', T = frames[0]; const parts = [];
    const onto = j => { now = j; L = STREETS[j].L; ends = STREETS[j].end; begins = before(j); T = frames[j]; };
    // is (s along, y up) this street's, or its neighbour's across the slant?
    const mine = (s, y) => (begins === 'U' ? s >= y : begins === 'D' ? -s <= y : true) && (ends === 'U' ? L - s >= y : ends === 'D' ? s - L <= y : true);
    function place(x, y, z, nx, ny, nz) {
      if (!mine(-z, y)) return null; const R = T.R, t = T.t;
      return [R[0] * x + R[1] * y + R[2] * z + t[0], R[3] * x + R[4] * y + R[5] * z + t[1], R[6] * x + R[7] * y + R[8] * z + t[2], R[0] * nx + R[1] * ny + R[2] * nz, R[3] * nx + R[4] * ny + R[5] * nz, R[6] * nx + R[7] * ny + R[8] * nz];
    }

    // ---------------------------------------------------------------- the streets
    function lay(kit) {
      const {some, one, rnd, m, paint, light, shade, noise, rough, flat, frame, front, box, bar, ball, cable, neon, neonWord, lit, blade, lantern, frameOf, hole, glass, awning, door, shutter, poster, room, shelf, aisles, plant, crate, bag, carton, stool, chair, vending, bicycle, board, house, meters, pole, rubbish, bin, MATS, plain, metal, dark, pale, rust, glows, C} = kit, UP = [0, 1, 0];
      const {RED, PINK, TEAL, BLUE, WARM, AMBER, WHITE, COOL, GREEN, VIOLET} = C, any = () => one([['concrete', C.GREY], ['tile', C.MINT], ['brick', C.RUSTY], ['plaster', C.SAND], ['ribbed', C.IRON], ['plaster', C.CREAM], ['wood', C.TIMBER], ['tile', [0.1, 0.13, 0.17]], ['ribbed', [0.16, 0.1, 0.08]], ['concrete', [0.16, 0.17, 0.18]], ['tile', C.OXIDE]]);
      let room4 = () => 9;                                                                          // how high something may reach at a place along the wall before the slant cuts it
      const signed = (H, w, text, bg, kb, fg, kf, y = 2.85, h = 0.7) => { front(H, 0.25, y, 0.18, w - 0.5, h, 0.014, lit(w - 0.5, h, text, false, bg, kb, fg, kf)); box(H, 0.25, y, 0, w - 0.5, h, 0.17, 0.02, metal, 'kf'); };
      const flag = (H, a, y, h, text, bg, k, fg) => { const top = room4(H.lies(a)); if (top > y + h) blade(H, a, y, 0.74, h, text, bg, k, fg, 6.5); else if (top > y + 1.5) blade(H, a, y, 0.6, 1.4, text.slice(0, 2), bg, k, fg, 6.5); };
      const pane = (H, a, y, w, h, c, k) => { front(H, a, y, -0.12, w, h, 0.016, glass(w, h, k, c, rnd() * 99 | 0)); hole(H, a, y, 0, w, h, 0.12, metal); frameOf(H, a, y, -0.02, w, h, 0.06, 0.06, one([pale, dark])); };
      /* what a house has on the street: [how wide, put it up]. deep: it has a room behind the wall */
      const FRONTS = {
        plain: (F, a, w, top) => { const has = w > 2.2; const H = F.put(a, w, top, 0, any(), has ? [[w * 0.3, 0.14, 0.92, 2.05]] : [], {lit: 0.6}); if (has) { door(H, w * 0.3, 0.14, 0, one([[0.07, 0.13, 0.12], [0.2, 0.05, 0.03], [0.12, 0.12, 0.12], [0.06, 0.1, 0.16]]), one([WARM, TEAL, AMBER, COOL])); if (w > 3.4) poster(H, w * 0.3 + 1.3, 1, 0, 0.6, 0.85); } },
        bar: (F, a, w, top) => { const H = F.put(a, w, top, 0, ['tile', C.MINT], [[0.4, 0.14, 0.92, 2.05], [1.7, 0.95, w - 2.3, 1.5]], {lit: 0.6}), k = w - 2.3; door(H, 0.4, 0.14, 0, [0.16, 0.03, 0.025], RED); room(H, 1.7, 0.95, 0, k, 1.5, 1.7, plain(0.2, 0.06, 0.05), plain(0.12, 0.06, 0.03), PINK, 5.5, 1); shelf(H, 1.8, 1, -1.62, k - 0.2, 1.1, 0.25); frameOf(H, 1.7, 0.95, -0.03, k, 1.5, 0.07, 0.08, dark); neonWord(H, 2, 1.3, 0.02, k - 0.6, 0.66, 'BAR', PINK, false, 34); awning(H, 1.5, 3.1, k + 0.4, 0.9, [0.28, 0.03, 0.03], [0.1, 0.02, 0.02]); neon(H, 0.15, 3.32, 0.06, [[0, 0], [w - 0.3, 0]], RED, 24, 0.017); flag(H, w - 0.4, 3.7, 2.8, 'バー', PINK, 1.2, WHITE); },
        noodles: (F, a, w, top) => { const k = w - 0.8, H = F.put(a, w, top, 0, ['wood', [0.17, 0.075, 0.035]], [[0.4, 0.75, k, 1.75]], {lit: 0.8, every: 1.5, ww: 0.9}); room(H, 0.4, 0.75, 0, k, 1.75, 2.3, MATS.wood([0.35, 0.18, 0.08]), pale, AMBER, 9, 2); shelf(H, 0.5, 0.95, -2.25, k - 0.2, 1.35, 0.3); box(H, 0.3, 0.66, -0.25, k + 0.2, 0.08, 0.75, 0.016, MATS.wood([0.4, 0.2, 0.08]), 'k'); for (let i = 0; i < k - 0.3; i++) stool(H.at(0.8 + i * 0.95, 0, 0.85), [0.12, 0.06, 0.03]); signed(H, w, 'ラーメン', [1, 0.62, 0.25], 1.7, RED, 5, 2.72, 0.85); for (let i = 0; i < k + 0.2; i++) lantern(H.at(0.5 + i * 0.9, 2.62, 0.5), 0.14, 0.38, one([RED, AMBER]), 4.4, '串');
          for (let i = 0; (i + 1) * 0.61 < k; i++) front(H, 0.42 + i * 0.61, 2.0, 0.05, 0.58, 0.48, 0.013, (x, y) => { paint(0.32, 0.03, 0.02); m.d = 0.02 * Math.sin(x * 15 + i); if (abs(x - 0.29) < 0.02 && abs(y - 0.24) < 0.14 || abs(y - 0.26) < 0.02 && abs(x - 0.29) < 0.12) paint(0.6, 0.55, 0.5); }); },
        store: (F, a, w, top) => { const k = w - 0.7, H = F.put(a, w, top, 0, ['tile', [0.3, 0.12, 0.09]], [[0.35, 0.06, k, 2.5]], {lit: 0.7, every: 1.55, ww: 0.95}); room(H, 0.35, 0.06, 0, k, 2.5, 2.6, plain(0.42, 0.42, 0.38), MATS.tile([0.4, 0.4, 0.38]), WHITE, 9, 3); shelf(H, 0.45, 0.1, -2.55, k - 0.2, 2.1, 0.35); aisles(H, 0.35, 0.06, k, 2.6, 2); shelf(H, k / 2 - 0.1, 0.08, -1.55, 0.95, 1.15, 0.4); signed(H, w, one(['酒ラーメン丼', '大光酒']), RED, 1.9, WHITE, 9, 2.78, 0.95); neon(H, 0.2, 2.7, 0.24, [[0, 0], [w - 0.4, 0]], AMBER, 26, 0.016); for (let i = 0; i < 2; i++) crate(H.sub(0.45 + i * 0.6, 0, 0.12), 0, [0.4, 0.28, 0.04]); },
        laundry: (F, a, w, top) => { const k = w - 1.4, H = F.put(a, w, top, 0, ['brick', C.RUSTY], [[0.7, 0.05, k, 2.45]], {lit: 0.55, every: 1.7}); room(H, 0.7, 0.05, 0, k, 2.45, 2.2, MATS.tile([0.36, 0.38, 0.34]), MATS.tile([0.3, 0.28, 0.28]), [0.62, 1, 0.72], 6, 2);
          for (let i = 0; (i + 1) * 0.9 < k; i++) for (let j = 0; j < 2; j++) box(H, 0.85 + i * 0.9, 0.05 + j * 0.95, -2.1, 0.75, 0.88, 0.65, 0.017, (x, y) => { paint(0.6, 0.6, 0.6); if (m.face === 0) { const r = hypot(x - 0.375, y - 0.4); if (r < 0.26) paint(0.02, 0.025, 0.04); else if (r < 0.31) paint(0.3, 0.3, 0.32); if (y > 0.76 && x > 0.5) light(GREEN, 1.6); } }); neonWord(H, 0.8, 2.62, 0.08, k - 0.2, 0.6, '24H', AMBER, false, 32); flag(H, 0.35, 3.5, 2.4, '日本', RED, 1.5, WHITE); },
        hotel: (F, a, w, top) => { const k = w - 2.6, H = F.put(a, w, top, 0, ['tile', [0.1, 0.13, 0.17]], [[0.6, 0.9, k, 1.6], [w - 1.5, 0.14, 0.92, 2.05]], {lit: 0.65}); room(H, 0.6, 0.9, 0, k, 1.6, 1.7, plain(0.1, 0.12, 0.25), dark, BLUE, 7, 1); shelf(H, 0.7, 0.95, -1.65, k - 0.2, 1.15, 0.25); frameOf(H, 0.6, 0.9, -0.03, k, 1.6, 0.07, 0.08, metal); door(H, w - 1.5, 0.14, 0, [0.04, 0.04, 0.05], BLUE); neonWord(H, 0.8, 1.35, 0.03, k - 0.4, 0.75, '水月', COOL, false, 26); signed(H, w - 1, 'HOTEL', BLUE, 1.3, WHITE, 6, 2.85, 0.55); flag(H, w - 0.4, 3.6, 3, 'ホテル', BLUE, 1.5, WHITE); },
        shut: (F, a, w, top) => { const k = min(3.4, w - 1), H = F.put(a, w, top, 0.12, any(), [[0.5, 0.12, k, 2.5]], {balcony: true, lit: 0.5}); shutter(H, 0.5, 0.12, 0, k, 2.5, one([[0.24, 0.25, 0.24], [0.1, 0.16, 0.2], [0.16, 0.09, 0.05], [0.2, 0.1, 0.09]]), true); signed(H, k + 0.8, one(['大光', '月光', '中本']), one([AMBER, TEAL, RED]), 1.2, WHITE, 5.5, 3.0, 0.62); if (w > k + 1.6) meters(H, k + 0.8, 1.5); },
        karaoke: (F, a, w, top) => { const k = w - 1.4, H = F.put(a, w, top, 0, ['brick', C.RUSTY], [[0.6, 0.02, k, 2.6]], {lit: 0.5, balcony: true}); shutter(H, 0.6, 0.02, 0, k, 2.6, [0.1, 0.16, 0.2], true); neonWord(H, 0.7, 3.05, 0.1, k - 0.2, 0.78, 'カラオケ', TEAL, false, 34); neon(H, 0.55, 2.98, 0.08, [[0, 0], [k + 0.1, 0], [k + 0.1, 0.95], [0, 0.95], [0, 0]], VIOLET, 20); flag(H, w - 0.35, 4.3, 3.2, 'カラオケ', TEAL, 1, WHITE); },
        vend: (F, a, w, top) => { const H = F.put(a, w, top, 0.15, ['ribbed', C.IRON], [[w - 1.5, 0.14, 0.92, 2.05]], {lit: 0.45, every: 2.4}); vending(H, 0.35, 0.03, [0.45, 0.04, 0.035], 3.2); if (w > 3.9) vending(H, 1.45, 0.03, [0.05, 0.12, 0.3], 3.2); door(H, w - 1.5, 0.14, 0, [0.12, 0.12, 0.12], COOL); neon(H, 0.3, 2.9, 0.06, [[0, 0], [w - 0.6, 0]], VIOLET, 28, 0.017); },
        word: (F, a, w, top) => { const H = F.put(a, w, top, 0, ['concrete', C.GREY], [], {lit: 0.6}), t = one(['水月', '光', '酒']), c = one([BLUE, PINK, TEAL]); neonWord(H, w / 2 - (t.length > 1 ? 1.3 : 0.75), 1.3, 0.07, t.length > 1 ? 2.6 : 1.5, 1.4, t, c, false, 38); },
        glow: (F, a, w, top) => { const H = F.put(a, w, top, 0, ['plaster', C.SAND], [[1.2, 0.14, 0.92, 2.05], [2.6, 0.9, w - 3.2, 1.4]], {lit: 0.6, balcony: true}); door(H, 1.2, 0.14, 0, [0.2, 0.13, 0.06], WARM); pane(H, 2.6, 0.9, w - 3.2, 1.4, one([WARM, TEAL]), 1.4); neon(H, 0.5, 0.7, 0.06, [[0, 0], [0, 2.6]], BLUE, 30, 0.018); neon(H, 0.65, 0.7, 0.06, [[0, 0], [0, 2.6]], PINK, 24, 0.018); flag(H, 0.3, 3.7, 2.2, '串丼', AMBER, 1.4, WHITE); },
      };
      const OPEN = new Set(['bar', 'noodles', 'store', 'laundry', 'hotel']);

      /* one side of the street, from s0 to s1 along it: closed houses where a corner takes the wall over, shops in between (names, in the order you pass them) */
      function wall(left, s0, s1, a0, a1, names) {
        const F0 = left ? frame(-W, 0, 0, 0, -1) : frame(W, 0, -L, 0, 1), from = left ? s => s : s => L - s, tops = [];
        const F = {put(a, w, top, d, mat, holes, o) {
          const H = house(F0, a, w, top, d, mat, holes, o); H.lies = x => from(a + x); const G = F0.sub(a, 0, 0); kit.kind(16);
          // what you only see from the other streets: the roof, the back and the sides
          // (where the roofs hang over you for good, they have more to show: windows in them, and tubes of light along their edges)
          const panes = LOW ? Array.from({length: 1 + round(w / 2.4)}, () => [some(0.4, w - 1.6), some(0.7, DEEP - 1.7), some(0.6, 1.3), some(0.7, 1.4), one([WARM, WARM, AMBER, TEAL, PINK, COOL]), some(0.5, 1.6)]) : [];
          flat(G.at(0, top - 0.02, 0), G.u, neg(G.n), w, DEEP, LOW ? 0.065 : 0.08, (x, y) => { paint(0.075, 0.075, 0.08); if (LOW) shade(1.8); shade(0.6 + 0.7 * rough(m.x, m.y, m.z, 0.8)); for (const p of panes) { const a = x - p[0], b = y - p[1]; if (a < -0.07 || b < -0.07 || a > p[2] + 0.07 || b > p[3] + 0.07) continue; if (a < 0 || b < 0 || a > p[2] || b > p[3] || abs(a - p[2] / 2) < 0.035) paint(0.05, 0.05, 0.05); else light(p[4], p[5]); } });
          if (LOW) { if (rnd() < 0.55) neon(G, 0.2, top + 0.2, -0.3, [[0, 0], [w - 0.4, 0]], one([RED, TEAL, PINK, BLUE, AMBER]), 16, 0.03); if (rnd() < 0.5) neon(G, 0.2, top + 0.2, 0.3 - DEEP, [[0, 0], [w - 0.4, 0]], one([RED, VIOLET, BLUE, AMBER]), 14, 0.03); }
          flat(G.at(w, -0.5, -DEEP), neg(G.u), UP, w, top + 0.5, 0.08, (x, y) => { const i = floor(x / 1.7), j = floor((y - 0.9) / 2.85), p = x - i * 1.7, q = y - 0.9 - j * 2.85; paint(0.1, 0.1, 0.105); shade(0.6 + 0.6 * rough(m.x, m.y, m.z, 1.2)); if (p > 0.4 && p < 1.35 && q > 0.3 && q < 1.55 && j >= 0) { if (kit.hash(i + (a * 7 | 0), j, now) < 0.34) light(kit.hash(i, j, 3 + now) < 0.3 ? TEAL : WARM, 0.45); else paint(0.02, 0.025, 0.03); } });
          for (const e of [0, 1]) flat(e ? G.at(w, 0, 0) : G.at(0, 0, -DEEP), e ? neg(G.n) : G.n, UP, DEEP, top, 0.11, plain(0.09, 0.088, 0.085));
          kit.kind(0);
          // on the roof: a tank, boxes that hum, a sign for those who live overhead
          if (w > 2.6 && rnd() < 0.8) { const x = some(0.3, w - 1.5), t = rnd(); if (t < 0.4) { const p = G.at(x + 0.6, top, -2.6); bar([p[0], p[1] + 0.5, p[2]], [p[0], p[1] + 1.9, p[2]], 0.62, 0.03, plain(0.16, 0.12, 0.09)); for (const [i, k] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) bar([p[0] + i, p[1], p[2] + k], [p[0] + i, p[1] + 0.55, p[2] + k], 0.04, 0.03, rust); } else for (let i = 0; i < 2; i++) box(G, x, top, -1.6 - i * 1.5, 1.1, 0.7, 0.8, 0.025, plain(0.22, 0.22, 0.21), 'b'); }
          if (w > 3.4 && rnd() < 0.55 && room4(from(a + w / 2)) > top + 1.6) { const c = one([RED, TEAL, PINK, AMBER, BLUE]), k = w - 1; front(G, 0.5, top + 0.35, -0.5, k, 1.1, 0.02, lit(k, 1.1, one(['大光', 'ホテル', '酒', 'カラオケ', '日本']), false, c, 1.3, WHITE, 5)); front(G.sub(w, 0, -0.62, PI), 0.5, top + 0.35, 0, k, 1.1, 0.03, dark); for (const x of [0.8, w - 0.8]) bar(G.at(x, top, -0.56), G.at(x, top + 0.4, -0.56), 0.035, 0.025, rust); }
          return H; }};
        const run = left ? [[s0, a0, true], [a0, a1, false], [a1, s1, true]] : [[s0, a0, true], [a0, a1, false], [a1, s1, true]];
        for (const [p, q, closed] of run) {
          let s = p; if (q - p < 0.3) continue;
          if (closed) { const k = max(1, round((q - p) / 4.6)), w = (q - p) / k; for (let i = 0; i < k; i++) FRONTS.plain(F, left ? p + i * w : L - p - (i + 1) * w, w, some(8.6, HIGH)); continue; }
          const k = max(1, round((q - p) / 5.1)), ws = Array.from({length: k}, () => some(0.88, 1.12)), sum = ws.reduce((a, b) => a + b); ws.forEach((v, i) => { const w = v / sum * (q - p); FRONTS[names[i % names.length]](F, left ? s : L - s - w, w, some(HIGH - 2.1, HIGH)); s += w; });
        }
        return F0;
      }

      const NAMES = [
        [['bar', 'store', 'karaoke', 'shut'], ['noodles', 'vend', 'laundry', 'glow']],
        [['karaoke', 'hotel', 'word'], ['glow', 'bar', 'shut']],
        [['store', 'word', 'hotel', 'vend', 'noodles'], ['shut', 'laundry', 'bar', 'karaoke']],
        [['vend', 'noodles', 'shut', 'bar'], ['laundry', 'karaoke', 'glow']],
        [['hotel', 'shut', 'store', 'word'], ['glow', 'noodles', 'vend']],
      ];
      if (N === 1) NAMES[0] = [['noodles', 'karaoke', 'store', 'shut', 'bar', 'word', 'hotel', 'vend', 'laundry'], ['glow', 'laundry', 'vend', 'bar', 'karaoke', 'noodles', 'shut', 'store', 'word']];
      for (let j = 0; j < N; j++) {
        onto(j); kit.aside(j * 41.7); const first = kit.count(), up0 = begins === 'U', up1 = ends === 'U', lots = max(1, round(L / 24));
        room4 = s => min(up0 ? s - 0.4 : 99, up1 ? L - s - 0.4 : 99);
        // the paving
        const g0 = begins === 'R' ? W : 0, g1 = ends === 'R' ? L + W : L; kit.kind(1);
        const lids = [[some(-0.6, 0.6), some(4, 9)], [some(-0.6, 0.6), some(12, L - 4)]], patches = Array.from({length: 7}, () => [some(-1.2, 1.2), some(g0 + 1, g1 - 1), some(0.4, 1.3), some(0.5, 1.8), some(0.55, 1.5)]);
        flat([-W, 0, -g0], [1, 0, 0], [0, 0, -1], 2 * W, g1 - g0, 0.02, () => {
          const {x, z} = m, s = -z, r = rough(x, 0, z, 1.1), g = noise(x * 45, 1, z * 45); paint(0.062, 0.064, 0.069); shade(0.6 + 0.5 * r + 0.5 * g);
          for (const p of patches) { const e = max(abs(x - p[0]) - p[2], abs(s - p[1]) - p[3]) + 0.05 * noise(x * 5, 4, z * 5); if (e < 0) shade(p[4]); else if (e < 0.03) shade(0.35); }
          if (abs(noise(x * 1.3, 7, z * 1.3) - 0.5) < 0.006 && r > 0.5) shade(0.45);
          // worn paint: a broken line down the middle, bars to cross by, a warning along an edge
          const worn = noise(x * 6, 9, z * 6) * 0.6 + noise(x * 23, 2, z * 23) * 0.5; if (worn > 0.42 && s > 3 && s < L - 3.2 && abs(x) < 0.05 && s % 2.4 < 1.3) paint(0.3, 0.29, 0.26);
          if (worn > 0.4 && abs(x) < 1.6 && (s > L - 2.6 && s < L - 1.1 && up1 || s > 1.1 && s < 2.6 && up0) && (x + 1.6) % 0.64 < 0.34) paint(0.32, 0.31, 0.28);
          if ((ends === 'D' && s > L - 0.22 || begins === 'D' && s < 0.22) && worn > 0.3) { paint(0.42, 0.29, 0.03); if (((x + s) / 0.16 | 0) % 2) paint(0.02, 0.02, 0.02); }
          for (const l of lids) { const e = hypot(x - l[0], s - l[1]); if (e < 0.34) { paint(0.1, 0.095, 0.09); shade(e > 0.31 ? 0.3 : (floor(x * 22) + floor(z * 22)) % 2 ? 0.6 : 1.2); } else if (e < 0.4) paint(0.13, 0.13, 0.13); }
          const side = abs(x), corner = ends === 'R' && s > L - W || begins === 'R' && s < W; if (!corner && side > W - 0.42 && side < W - 0.18) { paint(0.12, 0.12, 0.115); if (abs(s / 0.6 - round(s / 0.6)) < 0.02) shade(0.3); else if (abs(side - W + 0.3) < 0.06 && abs(s / 0.05 - round(s / 0.05)) < 0.25) shade(0.12); }
        });
        kit.kind(0);
        // what lies under it, seen from the streets below
        if (ends !== 'S') { kit.kind(16); const s0 = begins === 'R' ? -W - DEEP : 0, s1 = ends === 'R' ? L + W + DEEP : L, wide = W + DEEP; flat([-wide, -0.5, -s1], [1, 0, 0], [0, 0, 1], 2 * wide, s1 - s0, 0.1, (x, y) => { paint(0.085, 0.085, 0.09); shade(0.6 + 0.6 * rough(m.x, m.y, m.z, 0.7)); if (abs(x / 2.4 - round(x / 2.4)) < 0.03 || abs(y / 2.4 - round(y / 2.4)) < 0.03) shade(0.4); });
          for (let i = 0; i < 5; i++) { const x = some(-wide, wide), r = some(0.05, 0.14); bar([x, -0.5 - r, -s0], [x, -0.5 - r, -s1], r, 0.05, one([rust, metal, pale])); } } kit.kind(0);

        // the walls. Left and right end differently at a corner to the right
        const over = HIGH + 0.4, l0 = begins === 'R' ? -W : begins === 'D' ? -over : 0, l1 = ends === 'R' ? L + W : ends === 'D' ? L + over : L, r0 = begins === 'R' ? W : l0, r1 = ends === 'R' ? L - W : l1;
        const in0 = begins === 'U' ? 3 : 0, in1 = ends === 'U' ? L - 3 : L, A = wall(true, l0, l1, begins === 'R' ? -W : in0, ends === 'R' ? L + W : in1, NAMES[j][0]);
        const B = wall(false, r0, r1, begins === 'R' ? W + 4.6 : in0, ends === 'R' ? L - W - 4.6 : in1, NAMES[j][1]);

        // where the street turns up or down, a tube of light on both walls turns with it: each street has half of it, up to the slant
        for (const [e, near] of [[begins, true], [ends, false]]) if (e !== 'R' && e !== 'S') { const c = {U: near ? {3: PINK, 0: AMBER}[(j + 4) % 5] || BLUE : {3: PINK, 0: AMBER}[j] || BLUE, D: TEAL}[e], past = e === 'D' ? 3.4 : 0; for (const F of [A, B]) { const p = near ? -past : L - 5.5, q = near ? 5.5 : L + past, o = F === A ? p : L - q; neon(F, o, 3.35, 0.12, [[0, 0], [q - p, 0]], c, e === 'D' ? 15 : 24, 0.02); neon(F, o, 0.32, 0.05, [[0, 0], [q - p, 0]], c, e === 'D' ? 8 : 13, 0.014); } }

        // what stands about; a place along the street, on either side
        const s2 = up0 ? 2 : 1, s3 = (up1 ? 2 : 1), spot = (F, s) => F === A ? s : L - s, G = (F, s, d, yaw = 0) => F.sub(spot(F, s), 0, d, yaw), some2 = () => [one([A, B]), some(s2 + (begins === 'R' ? W : 0), L - s3 - (ends === 'R' ? W + 0.6 : 0))];
        for (let i = 0; i < 9 * lots; i++) { const [F, s] = some2(); for (let k = 0; k < 1 + rnd() * 2.4; k++) bag(G(F, s + k * 0.4, some(0.38, 0.6)).at(0, 0, 0), some(0.24, 0.4)); }
        for (let i = 0; i < 5 * lots; i++) { const [F, s] = some2(); plant(G(F, s, some(0.3, 0.5)).at(0, 0, 0), some(0.5, 0.8)); }
        for (let i = 0; i < 3 * lots; i++) { const [F, s] = some2(), c = one([[0.35, 0.05, 0.03], [0.05, 0.15, 0.35], [0.4, 0.28, 0.04], [0.05, 0.2, 0.1]]), y = some(-0.08, 0.08); for (let k = 0; k < 1 + rnd() * 2.5; k++) crate(G(F, s, 0.14, y + some(-0.05, 0.05)), k * 0.31, c); }
        for (let i = 0; i < 3 * lots; i++) { const [F, s] = some2(); carton(G(F, s, some(0.1, 0.35), some(-0.12, 0.12)), some(0.45, 0.6), some(0.35, 0.5), 0.4); }
        for (let i = 0; i < lots; i++) { { const [F, s] = some2(); bicycle(G(F, min(s, L - 3), 0.42, some(-0.05, 0.05))); } { const [F, s] = some2(); chair(G(F, s, 0.45, some(-0.5, 0.5)), [0.42, 0.4, 0.36]); } { const [F, s] = some2(); board(G(F, s, 0.8, some(-0.5, 0.5)), [0.7, 0.55, 0.35], one(['丼', '串', '酒'])); } { const [F, s] = some2(); bin(F, spot(F, s), one([[0.03, 0.08, 0.05], [0.04, 0.05, 0.08]])); } }
        for (const F of [A, B]) rubbish(F, L - 1);
        // poles where they have room to stand, wires between them and from wall to wall, lanterns
        const wires = (a, b) => { for (let i = 0; i < 7; i++) cable([a[0] + some(-0.3, 0.3), 7.6 + some(-1.7, 1), a[2] + some(-0.3, 0.3)], [b[0] + some(-0.3, 0.3), 7.6 + some(-1.7, 1), b[2] + some(-0.3, 0.3)], some(0.3, 1.1), some(0.008, 0.014)); };
        if (ends === 'S') { const n = round(L / 16), row = Array.from({length: n}, (_, i) => { const F = i % 2 ? B : A; return pole(F, spot(F, (i + 0.35) * L / n), 0.32); }); row.forEach((p, i) => { if (i) wires(row[i - 1], p); }); const [p, q] = [row[n - 1], row[0]]; wires(p, [0, 0, -L + 0.3]); wires([0, 0, -0.3], q); }
        const tall = 10, p0 = up0 ? tall : 2.5, p1 = up1 ? L - tall : L - (ends === 'R' ? 4 : 2), poles = ends === 'S' ? [] : p1 - p0 > 6 ? [pole(A, spot(A, p0 + 0.6), 0.32), pole(B, spot(B, p1 - 0.6), 0.32)] : [pole(one([A, B]), 0, 0) && null].filter(Boolean);
        if (poles.length > 1) wires(...poles);
        const across = (y0, y1) => { for (let t = 0; t < 20; t++) { const s = some(1, L - 1), y = some(y0, y1); if (room4(s) > y + 1.2 && !(begins === 'R' && s < W + 0.6) && !(ends === 'R' && s > L - W - 0.6)) return [s, y]; } return null; };
        for (let i = 0; i < L * 1.4; i++) { const q = across(3.9, LOW ? HIGH - 1 : 8.5); if (q) cable([-W, q[1], -q[0]], [W, q[1] + some(-0.8, 0.8), -clamp(q[0] + some(-0.8, 0.8), 0.6, L - 0.6)], some(0.15, 0.7), some(0.006, 0.011)); }
        for (let i = 0; i < 4 * lots; i++) { const q = across(4.1, 5); if (!q) continue; cable([-W, q[1] + 0.25, -q[0]], [W, q[1] + 0.25, -q[0]], 0.3, 0.009); for (let k = 0; k < 4; k++) { const t = (k + 0.5) / 4; lantern([-W + 2 * W * t, q[1] + 0.25 - 1.2 * t * (1 - t) - 0.1, -q[0]], 0.15, 0.36, k % 2 ? AMBER : RED, 3.6, k % 2 ? '月' : '大'); } }
        parts.push([first, kit.count()]);
      }
    }

    // ---------------------------------------------------------------- the air
    /* cells of half a metre over all five streets: how much light arrives in each, and how thick the air is; 0 inside the houses */
    const CELL = 0.5, ROOF = HIGH - 1.5, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    frames.forEach((T, j) => { for (const x of [-W - DEEP - 0.5, W + DEEP + 0.5]) for (const y of [-1, 14]) for (const s of [-3, STREETS[j].L + 3]) moved(T, x, y, -s, 1).forEach((v, i) => { lo[i] = min(lo[i], v); hi[i] = max(hi[i], v); }); });
    const AIR = {nx: Math.ceil((hi[0] - lo[0]) / CELL), ny: Math.ceil((hi[1] - lo[1]) / CELL), nz: Math.ceil((hi[2] - lo[2]) / CELL), x: lo[0], y: lo[1], z: lo[2], sx: CELL, sy: CELL, sz: CELL};
    // what is at a place: over a street's paving (then how high), 'house', or null: the open air between
    function what(x, y, z, r) {
      let solid = null;
      for (let j = 0; j < N; j++) { const q = moved(ways[j], x, y, z, 1), s = -q[2], len = STREETS[j].L, e = STREETS[j].end, b = before(j), a = abs(q[0]);
        const s0 = b === 'R' ? -W : b === 'D' ? -max(0, q[1]) : b === 'S' ? -9 : 0, s1 = e === 'R' ? len + W : e === 'D' ? len + max(0, q[1]) : e === 'S' ? len + 9 : len;
        if (a < W + r && q[1] > -r && q[1] < 14 && s > s0 - r && s < s1 + r) return max(0, q[1]);
        if (a < W + DEEP && q[1] > -0.5 && q[1] < ROOF && s > s0 && s < s1) solid = 'house'; }
      return solid;
    }
    function airSpots(each) {
      const at = [], spots = [], rnd = dice(41), {nx, ny, nz} = AIR;
      for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = AIR.x + (i + 0.5) * CELL, y = AIR.y + (j + 0.5) * CELL, z = AIR.z + (k + 0.5) * CELL; if (typeof what(x, y, z, 0.12) !== 'number') continue; at.push(i + nx * (j + ny * k));
        for (let e = 0; e < each; e++) { let q = [x, y, z]; for (let t = 0; t < 6; t++) { q = [x + (rnd() - 0.5) * CELL, y + (rnd() - 0.5) * CELL, z + (rnd() - 0.5) * CELL]; if (typeof what(...q, -0.16) === 'number') break; } spots.push(...q, 0, 0, 0, 0, 0, 0); } }
      return {at: Int32Array.from(at), spots: Float32Array.from(spots), each};
    }
    function airOf({at, each}, light) {
      const {nx, ny, nz} = AIR, k = nx * ny * nz, all = [0, 0, 0]; let a = new Float32Array(k * 4), w = new Uint8Array(k);
      for (let i = 0; i < at.length; i++) { const o = at[i] * 4; w[at[i]] = 1; for (let c = 0; c < 3; c++) { let v = 0; for (let e = 0; e < each; e++) v += light[(i * each + e) * 3 + c]; a[o + c] = v / each; all[c] += v / each / at.length; } }
      // softened, and carried a little way into the walls and up into the open
      for (let t = 0; t < 3; t++) { const b = a.slice(), v = w.slice(); for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) { const i = x + nx * (y + ny * z); if (t && w[i]) continue; let f = 0, R = 0, g = 0, B = 0;
          for (let c = -1; c <= 1; c++) for (let d = -1; d <= 1; d++) for (let e = -1; e <= 1; e++) { const j = i + e + nx * (d + ny * c); if (!w[j]) continue; const q = (e ? 1 : 2.4) * (d ? 1 : 2.4) * (c ? 1 : 2.4); f += q; R += a[j * 4] * q; g += a[j * 4 + 1] * q; B += a[j * 4 + 2] * q; }
          if (f) { v[i] = 1; b[i * 4] = R / f; b[i * 4 + 1] = g / f; b[i * 4 + 2] = B / f; } } a = b; w = v; }
      for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = (x + nx * (y + ny * z)) * 4, q = what(AIR.x + (x + 0.5) * CELL, AIR.y + (y + 0.5) * CELL, AIR.z + (z + 0.5) * CELL, 0.42);
        a[i + 3] = q === 'house' ? 0 : q === null ? 0.45 : 0.6 + 0.6 * exp(-q / 0.8); for (let c = 0; c < 3; c++) a[i + c] += 0.05 * all[c] + 0.3 * SKY[c]; }
      return {...AIR, data: a, open: [0, 1, 2].map(c => 0.05 * all[c] + 0.3 * SKY[c])};
    }
    return {lay, place, moved, by, copies, parts, airSpots, airOf, streets: STREETS, frames, rounds, W, HIGH, onto};
  }

  /* The way through it, on the page: where the eye is s metres along, and how it stands there. Everything is told in the frame of the level it is on: the streets
     that share one up. There the floor is flat and up is up, whichever way that is in the whole; at an upward or downward corner the next level takes over. */
  function routeOf(G) {
    if (G.warp) return straightOf(G);
    const {sin, cos, PI, floor, hypot, min, max, sqrt} = Math, W = G.W, EYE = 1.6, FIL = {U: 3.2, D: 0, R: 1.9}, ARC = {U: (3.2 - EYE) * PI / 2, D: EYE * PI / 2, R: 1.9 * PI / 2}, N = 20, S = j => G.streets[(j + 100) % 5], wrap = j => (j % N + N) % N;
    const add = (a, b, k) => a.map((v, i) => v + b[i] * k), mix2 = (a, b, k) => { const c = cos(k), s = sin(k); return a.map((v, i) => v * c + b[i] * s); }, neg = a => a.map(v => -v), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    // moves as { R, t }: one after another, and backward
    const then = (A, B) => { const R = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R.push(A.R[i * 3] * B.R[j] + A.R[i * 3 + 1] * B.R[3 + j] + A.R[i * 3 + 2] * B.R[6 + j]); return {R, t: spot(A, B.t)}; };
    const way = (A, v) => [0, 1, 2].map(i => A.R[i * 3] * v[0] + A.R[i * 3 + 1] * v[1] + A.R[i * 3 + 2] * v[2]), spot = (A, v) => way(A, v).map((x, i) => x + A.t[i]), back = A => { const R = [0, 3, 6, 1, 4, 7, 2, 5, 8].map(i => A.R[i]); return {R, t: way({R}, A.t).map(v => -v)}; };
    const sets = Array.from({length: N}, (_, j) => then(G.rounds[floor(j / 5)], G.frames[j % 5])), axes = sets.map(({R, t}) => ({r: [R[0], R[3], R[6]], u: [R[1], R[4], R[7]], f: [-R[2], -R[5], -R[8]], p: t}));
    const runs = []; let len = 0, ty = 0, tx = 0;
    for (let j = 0; j < N; j++) { const s = S(j), a = FIL[S(j - 1).end], n = s.L - a - FIL[s.end]; runs.push({j, from: len, a, n, end: s.end, mid: len + n + ARC[s.end] / 2, tx, ty}); len += n + ARC[s.end]; if (s.end === 'R') tx += PI / 2; else ty += s.end === 'U' ? PI / 2 : -PI / 2; }
    const levelOf = j => S(j - 1).end === 'R' ? wrap(j - 1) : wrap(j), levels = {};
    // a level: the four copies of the place as it sees them, and every street whose floor lies in its own floor's plane
    function level(j) {
      if (levels[j]) return levels[j]; const home = back(sets[j]), l = levels[j] = {j, from: sets[j], home, copies: G.rounds.map((m, k) => ({k, m: then(home, m)})), floors: [], plates: []};
      sets.forEach((q, i) => { const m = then(home, q); if (m.R[4] < 0.9 || Math.abs(m.t[1]) > 0.01) return; l.floors.push({m, street: i % 5}); if (levelOf(i) === j) l.plates.push(plate(m, i)); });
      return l;
    }
    const plate = (m, i) => { const a = spot(m, [-W, -0.05, S(i - 1).end === 'R' ? -W : 0]), b = spot(m, [W, -0.012, -S(i).L - (S(i).end === 'R' ? W : 0)]); return {lo: a.map((v, k) => min(v, b[k])), hi: a.map((v, k) => max(v, b[k]))}; };
    // h: the eye's height, side: how far to the right of the middle, tip: over how many metres the view tips
    function at(s, h, side, tip) {
      const all = floor(s / len); s -= all * len; let k = N - 1; while (k && runs[k].from > s) k--; const q = runs[k], x = axes[q.j], d = s - q.from, L = S(q.j).L; let p, n = x.u, r = x.r;
      if (d <= q.n) p = add(x.p, x.f, q.a + d);
      else { const a = (d - q.n) / ARC[q.end] * PI / 2;
        if (q.end === 'U') { n = mix2(x.u, neg(x.f), a); p = add(add(add(x.p, x.f, L - FIL.U), x.u, FIL.U), n, -FIL.U); }
        else if (q.end === 'D') { n = mix2(x.u, x.f, a); p = add(x.p, x.f, L); }
        else { r = mix2(x.r, neg(x.f), a); p = add(add(add(x.p, x.f, L - FIL.R), x.r, FIL.R), r, -FIL.R); } }
      const eye = add(add(p, n, h), r, side);
      // which way it looks: along the street, turning over a few metres round a corner's middle
      let T = x.f, U = x.u, R = x.r, X = q.tx, Y = q.ty; const prev = runs[wrap(k - 1)], e0 = s - prev.mid + (k ? 0 : len), e1 = s - q.mid, C = e0 < -e1 ? [prev, e0] : [q, e1], half = max(0.05, C[0].end === 'R' ? 3 : tip / 2);
      { const [c, e] = C, y = axes[c.j], t = min(1, max(0, (e + half) / (2 * half))), a = t * t * (3 - 2 * t) * PI / 2; X = c.tx; Y = c.ty; if (c === prev && !k) { X -= tx; Y -= ty; }
        if (c.end === 'R') { T = mix2(y.f, y.r, a); R = mix2(y.r, neg(y.f), a); U = y.u; X += a; } else { const g = c.end === 'U' ? 1 : -1; T = mix2(y.f, y.u.map(v => v * g), a); U = mix2(y.u, y.f.map(v => -v * g), a); R = y.r; Y += a * g; } }
      // the level, and the one on the other side of the nearest upward or downward corner, with how near that is
      const now = levelOf(e1 > 0 ? wrap(q.j + 1) : q.j), l = level(now); let other = null, gap = Infinity;
      for (const c of runs) if (c.end !== 'R') { let e = s - c.mid; if (e > len / 2) e -= len; else if (e < -len / 2) e += len; if (Math.abs(e) < gap) { gap = Math.abs(e); other = e < 0 ? levelOf(wrap(c.j + 1)) : levelOf(c.j); } }
      const to = v => way(l.home, v), f = to(axes[e1 > 0 ? wrap(q.j + 1) : q.j].f);
      return {level: now, other, gap, eye: spot(l.home, eye), foot: spot(l.home, p), up: to(n), right: to(r), T: to(T), U: to(U), R: to(R), face: Math.atan2(f[0], -f[2]), turnX: X + all * tx, turnY: Y + all * ty};
    }
    // from one level's frame into another's
    const over = (a, b) => then(level(b).home, level(a).from);
    return {len, at, level, over, way, spot, back, dot, wide: W};
  }

  /* The straight street's: nothing turns here, so all of it is one level. Its frame begins where the stretch you are in begins; of the four copies two or so lie
     ahead and the rest behind, and halfway through a stretch the last one goes round to the front, too far off to be seen doing it. Copy q always stands for
     every fourth stretch counted from q, so that an order of splats made a moment ago still holds. Copies 4 to 11 are the streets next to it, back to back with this
     one and half a stretch further on: what you see of them is their roofs and their lights, up where the street hangs over you. */
  function straightOf(G) {
    const L = G.streets[0].L, N = 4, len = N * L, I = [1, 0, 0, 0, 1, 0, 0, 0, 1], move = z => ({R: I, t: [0, 0, z]}), {floor} = Math, levels = {}, APART = 2 * (G.W + 5) + 0.6;
    const way = (A, v) => [0, 1, 2].map(i => A.R[i * 3] * v[0] + A.R[i * 3 + 1] * v[1] + A.R[i * 3 + 2] * v[2]), spot = (A, v) => way(A, v).map((x, i) => x + A.t[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const back = A => { const R = [0, 3, 6, 1, 4, 7, 2, 5, 8].map(i => A.R[i]); return {R, t: way({R}, A.t).map(v => -v)}; };
    function level(j) {      // (counted in halves of a stretch)
      if (levels[j]) return levels[j]; const own = j >> 1, copies = [];
      for (const side of [0, -1, 1]) for (let k = 0; k < N; k++) { const h = side ? j + 2 * N - 1 : j, at = h >> 1; let n = (k - at + 2 * N) % N; if (n >= (h & 1 ? 3 : 2)) n -= N; copies.push({k: copies.length, side, m: {R: I, t: [side * APART, 0, side ? -(at - N + n - own) * L - L / 2 : -n * L]}}); }
      return levels[j] = {j, from: move(-own * L), home: move(own * L), copies, floors: copies.map(q => ({m: q.m, street: 0})), plates: []};
    }
    function at(s, h, side) {
      s -= len * floor(s / len); const j = floor(s / (L / 2)) % (2 * N), z = (j >> 1) * L - s;
      return {level: j, other: null, gap: Infinity, eye: [side, h, z], foot: [0, 0, z], up: [0, 1, 0], right: [1, 0, 0], T: [0, 0, -1], U: [0, 1, 0], R: [1, 0, 0], face: 0, turnX: 0, turnY: 0};
    }
    const over = (a, b) => { let d = ((b >> 1) - (a >> 1) + N) % N; if (d > 2) d -= N; return move(d * L); };
    // reach: how far it is drawn either way: as far as it can be without the copies running out. Bent all the way round, both ends meet overhead
    return {len, at, level, over, way, spot, back, dot, wide: G.W, warp: true, reach: 1.5 * L};
  }

  // wider and lower than the others, so that you see what hangs over it
  const STRAIGHT = [{L: 48, end: 'S', W: 2.6, HIGH: 6.9}];
  const makeBending = (progress = () => {}) => SplatTide.raise(progress, `k => (${gravityPlan})(k, ${JSON.stringify(STRAIGHT)})`, [0.56, 0.82], (st, air) => {
    const G = gravityPlan({VOX: 0.08, SKY: [0, 0, 0]}, STRAIGHT), L = STRAIGHT[0].L;
    return Object.assign(st, {air: {...air, along: [0, 0, -L]}, cam: [0, 1.6, -4], yaw: 0, floorY: 0, unit: 0.52, skyAt: 1e5, thin: 10, few: [0.03, 1.6], always: true, bend: {warp: true, streets: G.streets, frames: G.frames, rounds: G.rounds, W: G.W, start: 8}});
  });
  const makeGravity = (progress = () => {}) => SplatTide.raise(progress, gravityPlan, [0.5, 0.74], (st, air) => {
    const G = gravityPlan({VOX: 0.08, SKY: [0, 0, 0]});
    return Object.assign(st, {air, cam: [0, 1.6, -4], yaw: 0, floorY: 0, unit: 0.52, skyAt: 1e5, thin: 10, always: true, bend: {streets: G.streets, frames: G.frames, rounds: G.rounds, W: G.W, start: 51}});
  });
  Object.assign(globalThis.SplatTide = globalThis.SplatTide || {}, {makeGravity, makeBending, gravityPlan, routeOf});
})();
